import { routeAudio, routeVision } from "../router/mediaFailover";
import { compactConversationHistory } from "../context/conversation";
/**
 * FreeLLMRouter - Gate 5: Task classification and per-task model pools
 *
 * Classifies tasks into: fast, coder, vision, audio, image
 * Rotates across available models/providers with rate-limit/cooldown handling
 * Outputs pipe-delimited blocks: AIM|, ALGO|, CODE|, VIVA|, SLIDE|, DEF|, RULE|, EX|
 */

import type { Context } from "hono";
import type { RateLimitGate } from "./rateLimit";
import { getConfigValue, getToken, getTokenPool, normalizeProviderUrl, PROVIDER_DEFAULT_MODELS, PROVIDER_ENDPOINTS, PROVIDER_TOKEN_NAMES } from "../config/tokens";
import { canStream, readChatStream, readGeminiStream } from "./providerStream";

export const KORTEXA_SYSTEM_PROMPT = "Reply in compact pipe tags: DEF|RULE|EX|CODE|VIVA|AIM|ALGO|SLIDE. No greetings, filler, or markdown fluff.";

const QUICK_MAX_OUTPUT_TOKENS = 140;
const EXPLANATION_MAX_OUTPUT_TOKENS = 140;
const CODE_MAX_OUTPUT_TOKENS = 280;
const VISION_MAX_OUTPUT_TOKENS = 120;
export const MAX_TOOL_LOOP_STEPS = 3;
export const MAX_TOOL_OUTPUT_TOKENS = 500;
const VERBATIM_HISTORY_WINDOW = 2;

export type WorkspaceTab = "Study" | "Code" | "Money" | "Career" | "Life";

export interface HistoryMessage {
  role: "user" | "assistant";
  content: string;
}

export interface OnDemandToolSchema {
  name: string;
  tab: WorkspaceTab;
  purpose: string;
  parameters: Record<string, string>;
}

const WORKSPACE_TOOL_CATALOG: OnDemandToolSchema[] = [
  { name: "attendance_guard", tab: "Study", purpose: "Check 75% attendance & safe bunks", parameters: { attended: "number", total: "number", target: "number" } },
  { name: "cgpa_predictor", tab: "Study", purpose: "Compute required SGPA for target CGPA", parameters: { scores: "number[]", credits: "number[]", target: "number" } },
  { name: "exam_sniper", tab: "Study", purpose: "Rank past exam questions by priority", parameters: { subject: "string", notes: "string" } },
  { name: "flashcards_sm2", tab: "Study", purpose: "Generate Q/A cards for SM-2 review", parameters: { topic: "string", count: "number" } },
  { name: "code_generator", tab: "Code", purpose: "Generate minimal code or diff", parameters: { language: "string", task: "string" } },
  { name: "error_debugger", tab: "Code", purpose: "Diagnose stack trace and minimal fix", parameters: { error: "string", code: "string" } },
  { name: "dsa_visualizer", tab: "Code", purpose: "Step through sorting/search algorithms", parameters: { algorithm: "string", input: "number[]" } },
  { name: "sql_sandbox", tab: "Code", purpose: "Test SQLite queries on sample tables", parameters: { query: "string" } },
  { name: "expense_parser", tab: "Money", purpose: "Extract amount, merchant, category from UPI/SMS", parameters: { text: "string" } },
  { name: "split_bill_settler", tab: "Money", purpose: "Minimize group expense transfers", parameters: { expenses: "object[]" } },
  { name: "group_settler", tab: "Money", purpose: "Manage multi-trip expense ledgers", parameters: { group: "string" } },
  { name: "resume_ats", tab: "Career", purpose: "Score resume alignment against role", parameters: { role: "string", resume: "string" } },
  { name: "viva_builder", tab: "Career", purpose: "Generate oral exam Q&A and rubric", parameters: { topic: "string", level: "string" } },
  { name: "calendar_ics", tab: "Life", purpose: "Create .ics calendar schedule", parameters: { title: "string", start: "iso", end: "iso" } },
  { name: "gmail_draft", tab: "Life", purpose: "Draft email or triage message", parameters: { recipient: "string", intent: "string" } },
  { name: "whatsapp_draft", tab: "Life", purpose: "Draft WhatsApp reminder/message", parameters: { recipient: "string", message: "string" } },
  { name: "reminders", tab: "Life", purpose: "Schedule browser reminder", parameters: { title: "string", dueAt: "iso" } },
];

export function inferWorkspaceTab(mode: "student" | "family", prompt: string, explicitTab?: string): WorkspaceTab {
  if (explicitTab === "Study" || explicitTab === "Code" || explicitTab === "Money" || explicitTab === "Career" || explicitTab === "Life") {
    return explicitTab;
  }
  const lower = prompt.toLowerCase();
  if (/\b(code|debug|error|stack trace|function|sql|query|algorithm|dsa|regex|json|typescript|python|java|javascript)\b/.test(lower)) {
    return "Code";
  }
  if (/\b(expense|upi|bill|split|settle|money|budget|rupee|inr)\b/.test(lower)) {
    return "Money";
  }
  if (/\b(resume|ats|cv|interview|career|viva|job|internship)\b/.test(lower)) {
    return "Career";
  }
  if (mode === "family" || /\b(calendar|ics|gmail|email|whatsapp|reminder|workflow|schedule|meeting)\b/.test(lower)) {
    return "Life";
  }
  return "Study";
}

export function selectRelevantTools(
  mode: "student" | "family",
  prompt: string,
  explicitTab?: string,
): OnDemandToolSchema[] {
  const lower = prompt.toLowerCase();
  const needsToolContext = /\b(attendance|bunk|cgpa|sgpa|exam|pyq|flashcard|code|debug|error|sql|algorithm|expense|upi|split|bill|resume|ats|viva|calendar|ics|email|gmail|whatsapp|reminder)\b/.test(lower);
  if (!needsToolContext && !explicitTab) {
    return [];
  }

  const tab = inferWorkspaceTab(mode, prompt, explicitTab);
  const tabTools = WORKSPACE_TOOL_CATALOG.filter(tool => tool.tab === tab);
  const terms = new Set(lower.match(/[a-z0-9_]+/g) || []);
  return tabTools
    .map(tool => {
      const text = `${tool.name} ${tool.purpose}`.toLowerCase();
      const score = [...terms].filter(term => term.length > 2 && text.includes(term)).length;
      return { tool, score };
    })
    .sort((left, right) => right.score - left.score)
    .slice(0, 4)
    .map(item => item.tool);
}

export function buildSlidingHistoryWindow(
  history: HistoryMessage[] = [],
  existingSummary?: string,
): { recentMessages: HistoryMessage[]; rollingSummary: string } {
  const cleanHistory = history
    .filter((item): item is HistoryMessage =>
      (item.role === "user" || item.role === "assistant") &&
      typeof item.content === "string" &&
      item.content.trim().length > 0,
    )
    .map(item => ({
      role: item.role,
      content: item.content.trim().slice(0, 120),
    }));

  // Older turns and persisted summaries can leak unrelated topics. Callers
  // already gate history on anaphoric prompts, so retain only the last pair.
  void existingSummary;
  return {
    recentMessages: cleanHistory.slice(-VERBATIM_HISTORY_WINDOW),
    rollingSummary: "",
  };
}

export function truncateToolOutput(output: string, maxTokens: number = MAX_TOOL_OUTPUT_TOKENS): string {
  const maxChars = Math.max(1, maxTokens * 4);
  if (output.length <= maxChars) return output;
  const suffix = "\n[truncated <=500t]";
  return `${output.slice(0, Math.max(0, maxChars - suffix.length))}${suffix}`;
}

export async function runBoundedToolLoop<TState>(
  initialState: TState,
  executeStep: (step: number, state: TState) => Promise<{
    done: boolean;
    state: TState;
    toolOutput?: string;
  }>,
  maxSteps: number = MAX_TOOL_LOOP_STEPS,
): Promise<{ state: TState; stepsUsed: number; outputs: string[] }> {
  const cappedSteps = Math.max(1, Math.min(maxSteps, MAX_TOOL_LOOP_STEPS));
  let current = initialState;
  const outputs: string[] = [];

  for (let step = 1; step <= cappedSteps; step += 1) {
    const outcome = await executeStep(step, current);
    current = outcome.state;
    if (typeof outcome.toolOutput === "string") {
      outputs.push(truncateToolOutput(outcome.toolOutput, MAX_TOOL_OUTPUT_TOKENS));
    }
    if (outcome.done) {
      return { state: current, stepsUsed: step, outputs };
    }
  }

  return { state: current, stepsUsed: cappedSteps, outputs };
}

export interface ModelProvider {
  id: string;
  name: string;
  type: "openai" | "anthropic" | "google" | "groq" | "openrouter" | "cloudflare" | "custom";
  baseUrl?: string;
  apiKey: string;
  models: string[];
  complexModel?: string;
  supportsReasoningEffort?: boolean;
  rpmLimit?: number;
  tpmLimit?: number;
  isBYOK: boolean;
}

export interface TaskDefinition {
  type: "fast" | "explain" | "coder" | "vision" | "audio" | "image";
  priority: "high" | "medium" | "low";
  maxTokens?: number;
  temperature?: number;
}

export const VIRTUAL_TASK_ALIASES = {
  "kortexa-fast": "fast",
  "kortexa-coder": "coder",
  "kortexa-vision": "vision",
  "kortexa-audio": "audio",
  "kortexa-image": "image",
} as const;

export interface ModelSelection {
  provider: ModelProvider;
  model: string;
}

export interface LLMResponse {
  success: boolean;
  output: string;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
  headers?: Record<string, string>;
  error?: string;
  status?: number;
}

// Module-level circuit breakers persist across per-request router instantiations in the worker isolate.
const sharedProviderIndex = new Map<string, number>();
const sharedDisabledProviders = new Set<string>();
const sharedCircuitOpenUntil = new Map<string, number>();

export class FreeLLMRouter {
  private c: Context;
  private rateLimit: RateLimitGate;

  // Available providers (populated from environment)
  private providers: ModelProvider[] = [];

  // Task type to model pool mapping
  private taskPools: Map<string, ModelProvider[]> = new Map();

  // Shared provider rotation & circuit-breaker state
  private providerIndex: Map<string, number> = sharedProviderIndex;
  private disabledProviders = sharedDisabledProviders;
  private circuitOpenUntil = sharedCircuitOpenUntil;

  constructor(c: Context, rateLimit: RateLimitGate) {
    this.c = c;
    this.rateLimit = rateLimit;

    this.initializeProviders();
    this.expandProviderTokenPools();
    this.initializeTaskPools();
  }

  /**
   * Initialize available providers from environment secrets
   */
  private initializeProviders(): void {
    const env = this.getWorkerEnvironment() || {};
    const groqKey = getToken(env, PROVIDER_TOKEN_NAMES.groq);
    const googleKey = getToken(env, PROVIDER_TOKEN_NAMES.google);
    const openrouterKey = getToken(env, PROVIDER_TOKEN_NAMES.openrouter);
    const nvidiaKey = getToken(env, PROVIDER_TOKEN_NAMES.nvidia);
    const mistralKey = getToken(env, PROVIDER_TOKEN_NAMES.mistral);
    const cerebrasKey = getToken(env, PROVIDER_TOKEN_NAMES.cerebras);
    const EXTRA_BASE = this.getEnvironmentVariable("EXTRA_OPENAI_BASE_URL");
    const EXTRA_KEY = this.getEnvironmentVariable("EXTRA_OPENAI_API_KEY");
    const allowPaidGoogle = this.getEnvironmentVariable("KORTEXA_ALLOW_PAID_GOOGLE_MODELS") === "true";
    const allowPaidGroq = this.getEnvironmentVariable("KORTEXA_ALLOW_PAID_GROQ_MODELS") === "true";

    // Cloudflare Workers AI
    if (
      this.getWorkerEnvironment()?.AI &&
      this.getEnvironmentVariable("KORTEXA_ENABLE_CLOUDFLARE_AI") === "true"
    ) {
      this.providers.push({
        id: "cloudflare",
        name: "Cloudflare Workers AI",
        type: "cloudflare",
        apiKey: "(internal)",
        models: ["@cf/black-forest-labs/flux-1-schnell", "@cf/meta/llama-3.1-8b-instruct-fast"],
        isBYOK: false,
      });
    }

    // Groq
    if (groqKey) {
      this.providers.push({
        id: "groq",
        name: "Groq",
        type: "groq",
        baseUrl: PROVIDER_ENDPOINTS.groq,
        apiKey: groqKey,
        models: [
          this.getEnvironmentVariable("GROQ_FAST_MODEL") || PROVIDER_DEFAULT_MODELS.groq,
          "whisper-large-v3-turbo",
        ],
        complexModel: allowPaidGroq ? this.getEnvironmentVariable("GROQ_COMPLEX_MODEL") : undefined,
        rpmLimit: 6000,
        tpmLimit: 400000,
        isBYOK: false,
      });
    }

    // Google AI Studio
    if (googleKey) {
      this.providers.push({
        id: "google",
        name: "Google AI Studio",
        type: "google",
        baseUrl: PROVIDER_ENDPOINTS.google,
        apiKey: googleKey,
        models: [
          allowPaidGoogle
            ? this.getEnvironmentVariable("GOOGLE_AI_FAST_MODEL") || "gemini-3.1-flash-lite"
            : PROVIDER_DEFAULT_MODELS.google,
        ],
        complexModel: allowPaidGoogle
          ? this.getEnvironmentVariable("GOOGLE_AI_COMPLEX_MODEL") || "gemini-3.1-pro-preview"
          : undefined,
        rpmLimit: 60,
        tpmLimit: 600000,
        isBYOK: false,
      });
    }

    // OpenRouter
    if (openrouterKey) {
      this.providers.push({
        id: "openrouter",
        name: "OpenRouter",
        type: "openrouter",
        baseUrl: PROVIDER_ENDPOINTS.openrouter,
        apiKey: openrouterKey,
        models: [PROVIDER_DEFAULT_MODELS.openrouter],
        complexModel: PROVIDER_DEFAULT_MODELS.openrouter,
        rpmLimit: 300,
        tpmLimit: 600000,
        isBYOK: false,
      });
    }

    if (nvidiaKey) {
      this.providers.push({
        id: "nvidia",
        name: "NVIDIA NIM",
        type: "openai",
        baseUrl: normalizeProviderUrl(this.getEnvironmentVariable("NVIDIA_NIM_BASE_URL"), PROVIDER_ENDPOINTS.nvidia),
        apiKey: nvidiaKey,
        models: [this.getEnvironmentVariable("NVIDIA_NIM_FAST_MODEL") || PROVIDER_DEFAULT_MODELS.nvidia],
        complexModel: this.getEnvironmentVariable("NVIDIA_NIM_COMPLEX_MODEL"),
        isBYOK: false,
      });
    }

    if (mistralKey && this.getEnvironmentVariable("KORTEXA_ALLOW_PAID_MISTRAL") === "true") {
      this.providers.push({
        id: "mistral",
        name: "Mistral (explicitly enabled)",
        type: "openai",
        baseUrl: PROVIDER_ENDPOINTS.mistral,
        apiKey: mistralKey,
        models: [this.getEnvironmentVariable("MISTRAL_MODEL") || "mistral-small-latest"],
        isBYOK: false,
      });
    }

    if (cerebrasKey) {
      const model = this.getEnvironmentVariable("CEREBRAS_MODEL") || PROVIDER_DEFAULT_MODELS.cerebras;
      this.providers.push({
        id: "cerebras",
        name: "Cerebras",
        type: "openai",
        baseUrl: PROVIDER_ENDPOINTS.cerebras,
        apiKey: cerebrasKey,
        models: [model],
        complexModel: model,
        isBYOK: false,
      });
    }

    // Custom OpenAI-compatible endpoints
    if (
      EXTRA_BASE &&
      EXTRA_KEY &&
      this.getEnvironmentVariable("KORTEXA_ENABLE_CUSTOM_PROVIDER") === "true"
    ) {
      const EXTRA_MODELS = JSON.parse(this.getEnvironmentVariable("EXTRA_MODELS_JSON") || "[]");
      this.providers.push({
        id: "custom",
        name: "Custom OpenAI",
        type: "openai",
        baseUrl: EXTRA_BASE,
        apiKey: EXTRA_KEY,
        models: EXTRA_MODELS,
        rpmLimit: 100,
        tpmLimit: 100000,
        isBYOK: false,
      });
    }

    const compatibleProviders = [
      { id: "sambanova", name: "SambaNova", token: PROVIDER_TOKEN_NAMES.sambanova, endpoint: PROVIDER_ENDPOINTS.sambanova, model: PROVIDER_DEFAULT_MODELS.sambanova },
      { id: "github-models", name: "GitHub Models", token: PROVIDER_TOKEN_NAMES.githubModels, endpoint: PROVIDER_ENDPOINTS.githubModels, model: PROVIDER_DEFAULT_MODELS.githubModels },
      { id: "cohere", name: "Cohere", token: PROVIDER_TOKEN_NAMES.cohere, endpoint: PROVIDER_ENDPOINTS.cohere, model: PROVIDER_DEFAULT_MODELS.cohere },
      { id: "huggingface", name: "Hugging Face", token: PROVIDER_TOKEN_NAMES.huggingFace, endpoint: PROVIDER_ENDPOINTS.huggingFace, model: PROVIDER_DEFAULT_MODELS.huggingFace },
      { id: "requesty", name: "Requesty", token: PROVIDER_TOKEN_NAMES.requesty, endpoint: PROVIDER_ENDPOINTS.requesty, model: PROVIDER_DEFAULT_MODELS.requesty },
      { id: "freellm-proxy", name: "FreeLLMAPI proxy", token: PROVIDER_TOKEN_NAMES.freeLlmProxy, endpoint: PROVIDER_ENDPOINTS.freeLlmProxy, model: "openai/gpt-4o-mini" },
    ];
    for (const spec of compatibleProviders) {
      const prefix = spec.id.toUpperCase().replace(/[^A-Z0-9]+/g, "_");
      const baseUrl = normalizeProviderUrl(getConfigValue(env, `${prefix}_BASE_URL`), spec.endpoint);
      const keys = getTokenPool(env, spec.token);
      keys.forEach((apiKey, index) => this.providers.push({
        id: `${spec.id}-${index + 1}`,
        name: spec.name,
        type: "openai",
        baseUrl,
        apiKey,
        models: [getConfigValue(env, `${prefix}_MODEL`) || spec.model],
        isBYOK: false,
      }));
    }
  }

  private getEnvironmentVariable(name: string): string | undefined {
    return getConfigValue(this.getWorkerEnvironment() || {}, name);
  }

  private expandProviderTokenPools(): void {
    const env = this.getWorkerEnvironment() || {};
    const secretByProvider: Record<string, string> = {
      groq: PROVIDER_TOKEN_NAMES.groq, google: PROVIDER_TOKEN_NAMES.google,
      openrouter: PROVIDER_TOKEN_NAMES.openrouter, nvidia: PROVIDER_TOKEN_NAMES.nvidia,
      mistral: PROVIDER_TOKEN_NAMES.mistral, cerebras: PROVIDER_TOKEN_NAMES.cerebras,
    };
    const expanded: ModelProvider[] = [];
    for (const provider of this.providers) {
      expanded.push(provider);
      const secretName = secretByProvider[provider.id];
      if (!secretName) continue;
      getTokenPool(env, secretName).slice(1).forEach((apiKey, index) => expanded.push({
        ...provider, id: `${provider.id}-${index + 2}`, apiKey,
      }));
    }
    this.providers = expanded;
  }

  private getWorkerEnvironment(): Record<string, unknown> | undefined {
    return this.c.env as Record<string, unknown> | undefined;
  }

  /**
   * Initialize task pools with model assignments
   */
  private initializeTaskPools(): void {
    const textProviders = this.providers.filter(provider =>
      provider.type !== "anthropic" &&
      provider.models.length > 0,
    );
    this.taskPools.set("fast", textProviders);
    this.taskPools.set("explain", textProviders);
    this.taskPools.set("coder", textProviders);

    // Vision - use vision models
    this.taskPools.set("vision", this.providers.filter(p =>
      p.models.some(m => /vision|gpt-4v|gemini/i.test(m)) || p.type === "google",
    ));

    // Audio - use Whisper and audio models
    this.taskPools.set("audio", [
      ...this.providers.filter(p => p.models.some(model => /whisper|audio/i.test(model))),
    ]);

    // Image generation - use image models
    this.taskPools.set("image", [
      ...this.providers.filter(p => p.models.some(model => model.includes("@cf/black-forest-labs/flux"))),
      ...this.providers.filter(p => p.type === "openai" && p.models.includes("dall-e")),
    ]);
  }

  /**
   * Classify task type from prompt
   */
  classifyTask(prompt: string): TaskDefinition {
    const lowerPrompt = prompt.toLowerCase();
    const complexRequest = /\b(multi[- ]file|system design|architecture|deep dive|comprehensive|derive|prove|step[- ]by[- ]step)\b/.test(lowerPrompt);

    // Check for code-related prompts
    if (/```(?:tsx?|jsx?|python|sql)\b|\b(function|class|def|return|import|print|console\.log|public class|debug|code|program|implement)\b/.test(lowerPrompt)) {
      return {
        type: "coder",
        priority: complexRequest ? "high" : "medium",
        maxTokens: CODE_MAX_OUTPUT_TOKENS,
      };
    }

    // Check for vision-related (image analysis)
    if (/\b(analy[sz]e|describe|read|interpret|extract|solve)\b.{0,40}\b(image|photo|picture|diagram|figure)\b/.test(lowerPrompt)) {
      return { type: "vision", priority: "high", maxTokens: VISION_MAX_OUTPUT_TOKENS };
    }

    // Check for audio-related
    if (lowerPrompt.match(/\b(transcribe|whisper|audio|speech|voice|recording)\b/)) {
      return { type: "audio", priority: "medium" };
    }

    // Check for image generation without classifying ordinary text requests as images.
    if (/\b(?:draw|generate|create)\s+(?:me\s+)?(?:an?\s+)?(?:image|picture|illustration|logo|artwork|mockup)\b/.test(lowerPrompt)) {
      return { type: "image", priority: "medium" };
    }

    if (complexRequest || /\b(explain|why|compare|difference|summari[sz]e|briefing|in detail|teach me)\b/.test(lowerPrompt)) {
      return {
        type: "explain",
        priority: complexRequest ? "high" : "medium",
        maxTokens: EXPLANATION_MAX_OUTPUT_TOKENS,
      };
    }

    // Default to fast response
    return { type: "fast", priority: "low", maxTokens: QUICK_MAX_OUTPUT_TOKENS };
  }

  /**
   * Select best model for task
   */
  selectModel(task: TaskDefinition, userId: number): ModelSelection {
    const pool = this.taskPools.get(task.type) || this.taskPools.get("fast") || [];

    if (pool.length === 0) {
      // Fallback to fast pool
      const fastPool = this.taskPools.get("fast") || [];
      if (fastPool.length > 0) {
        const provider = fastPool[0];
        return { provider, model: provider.models[0] };
      }
      throw new Error("No available providers");
    }

    // Rotate through providers
    const poolKey = `${task.type}:${userId}`;
    const currentIndex = this.providerIndex.get(poolKey) || 0;
    const provider = pool[currentIndex % pool.length];
    const model = this.selectModelForTask(provider, task);
    if (!model) {
      throw new Error(`No model is configured for ${task.type}`);
    }

    // Increment for next time
    this.providerIndex.set(poolKey, currentIndex + 1);

    return { provider, model };
  }

  async transcribeAudio(file: File) {
    const result = await routeAudio(this.c.env, file);
    return { text: result.output, provider: result.provider, model: result.model, attempts: result.attempts };
  }

  async analyzeMedia(mediaDataUrl: string, prompt: string, history: HistoryMessage[] = [], byokProvider?: ModelProvider) {
    const result = await routeVision(this.c.env, mediaDataUrl, prompt, history, byokProvider && { apiKey: byokProvider.apiKey, model: byokProvider.models[0] });
    return { output: result.output, provider: byokProvider?.id ?? result.provider, model: result.model, attempts: result.attempts,
      usage: result.tokens === undefined ? undefined : { total_tokens: result.tokens } };
  }

  /**
   * Query an LLM provider
   */
  async queryProvider(
    provider: ModelProvider,
    model: string,
    prompt: string,
    options: {
      maxTokens?: number;
      temperature?: number;
      history?: HistoryMessage[];
      suppressThinking?: boolean;
      /** Replaces the chat answer-format prompt, e.g. for code that must come back as plain source. */
      systemPrompt?: string;
      /** Receives text as it arrives, from providers that can stream it. */
      onText?: (text: string) => void;
    } = {}
  ): Promise<LLMResponse> {
    const systemPrompt = options.systemPrompt ?? KORTEXA_SYSTEM_PROMPT;
    try {
      const headers: Record<string, string> = {
        "Authorization": `Bearer ${provider.apiKey}`,
        "Content-Type": "application/json",
        "Accept": "application/json",
        "User-Agent": "Kortexa-Edge/1.0",
      };
      const historyMessages = options.history || [];
      const suppressThinking = options.suppressThinking ?? true;
      const supportsOpenAiReasoningEffort = provider.supportsReasoningEffort ||
        /(?:qwen3|deepseek-r1|gpt-oss|\bo[134]\b)/i.test(model);

      let response: Response | undefined;
      const onText = options.onText && canStream(provider.id) ? options.onText : undefined;
      const streamFields = onText ? { stream: true, stream_options: { include_usage: true } } : {};

      switch (provider.type) {
        case "groq":
        case "openai":
        case "custom":
          response = await fetch(`${provider.baseUrl}/chat/completions`, {
            method: "POST",
            headers,
            body: JSON.stringify({
              model,
              messages: [
                { role: "system", content: systemPrompt },
                ...historyMessages,
                { role: "user", content: prompt },
              ],
              max_tokens: options.maxTokens ?? QUICK_MAX_OUTPUT_TOKENS,
              temperature: options.temperature ?? 0.2,
              ...streamFields,
              ...(model === PROVIDER_DEFAULT_MODELS.nvidia
                ? { chat_template_kwargs: { enable_thinking: false } }
                : suppressThinking && supportsOpenAiReasoningEffort ? { reasoning_effort: "low" } : {}),
            }),
          });

          if (response.ok && onText) {
            const streamed = await readChatStream(response, onText);
            return { success: true, ...streamed, headers: Object.fromEntries(response.headers.entries()) };
          }
          if (response.ok) {
            const data: any = await response.json();
            return {
              success: true,
              output: data.choices[0]?.message?.content || "",
              usage: data.usage,
              headers: Object.fromEntries(response.headers.entries()),
            };
          }
          break;

        case "google": {
          delete headers.Authorization;
          headers["x-goog-api-key"] = provider.apiKey;
          const thinkingConfig = model.startsWith("gemini-2.5")
            ? { thinkingBudget: !suppressThinking && model.includes("pro") ? 256 : 0 }
            : /^gemini-(3|4)\./.test(model) && suppressThinking
              ? { thinkingLevel: "low" }
              : undefined;
          const geminiContents = [
            ...historyMessages.map(msg => ({
              role: msg.role === "assistant" ? "model" : "user",
              parts: [{ text: msg.content }],
            })),
            { role: "user", parts: [{ text: prompt }] },
          ];
          response = await fetch(
            `${provider.baseUrl}/models/${model}:${onText ? "streamGenerateContent?alt=sse" : "generateContent"}`,
            {
              method: "POST",
              headers,
              body: JSON.stringify({
                systemInstruction: { parts: [{ text: systemPrompt }] },
                contents: geminiContents,
                generationConfig: {
                  maxOutputTokens: options.maxTokens ?? QUICK_MAX_OUTPUT_TOKENS,
                  temperature: options.temperature ?? 0.2,
                  ...(thinkingConfig ? { thinkingConfig } : {}),
                },
              }),
            }
          );

          if (response.ok && onText) {
            const streamed = await readGeminiStream(response, onText);
            return { success: true, ...streamed, headers: Object.fromEntries(response.headers.entries()) };
          }
          if (response.ok) {
            const data: any = await response.json();
            const text = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
            const usageMetadata = data.usageMetadata || {};
            const totalTokens = usageMetadata.totalTokenCount;
            return {
              success: true,
              output: text,
              ...(Number.isSafeInteger(totalTokens) && totalTokens >= 0 ? { usage: {
                prompt_tokens: usageMetadata.promptTokenCount,
                completion_tokens: usageMetadata.candidatesTokenCount,
                total_tokens: totalTokens,
              } } : {}),
              headers: Object.fromEntries(response.headers.entries()),
            };
          }
          break;
        }

        case "openrouter":
          response = await fetch(`${provider.baseUrl}/chat/completions`, {
            method: "POST",
            headers,
            body: JSON.stringify({
              model,
              messages: [
                { role: "system", content: systemPrompt },
                ...historyMessages,
                { role: "user", content: prompt },
              ],
              max_tokens: options.maxTokens ?? QUICK_MAX_OUTPUT_TOKENS,
              temperature: options.temperature ?? 0.2,
              ...streamFields,
              ...(suppressThinking && supportsOpenAiReasoningEffort ? { reasoning_effort: "low" } : {}),
            }),
          });

          if (response.ok && onText) {
            const streamed = await readChatStream(response, onText);
            return { success: true, ...streamed, headers: Object.fromEntries(response.headers.entries()) };
          }
          if (response.ok) {
            const data: any = await response.json();
            return {
              success: true,
              output: data.choices[0]?.message?.content || "",
              usage: data.usage,
              headers: Object.fromEntries(response.headers.entries()),
            };
          }
          break;

        case "anthropic": {
          delete headers.Authorization;
          headers["x-api-key"] = provider.apiKey;
          headers["anthropic-version"] = "2023-06-01";
          response = await fetch(`${provider.baseUrl}/messages`, {
            method: "POST",
            headers,
            body: JSON.stringify({ model, system: systemPrompt, max_tokens: options.maxTokens ?? QUICK_MAX_OUTPUT_TOKENS,
              messages: [...historyMessages, { role: "user", content: prompt }] }),
          });
          if (response.ok) {
            const data = await response.json() as { content: { type: string; text?: string }[]; usage?: { input_tokens: number; output_tokens: number } };
            return { success: true, output: data.content.filter(part => part.type === "text").map(part => part.text).join(""),
              usage: data.usage && { prompt_tokens: data.usage.input_tokens, total_tokens: data.usage.input_tokens + data.usage.output_tokens, completion_tokens: data.usage.output_tokens } };
          }
          break;
        }
        case "cloudflare":
          const workerAi = this.getWorkerEnvironment()?.AI;
          if (!workerAi || typeof workerAi !== "object" || !("run" in workerAi) || typeof workerAi.run !== "function") {
            return { success: false, output: "", error: "Cloudflare Workers AI binding is unavailable" };
          }
          const workerResult = await workerAi.run(model, {
            messages: [
              { role: "system", content: systemPrompt },
              ...historyMessages,
              { role: "user", content: prompt },
            ],
            max_tokens: options.maxTokens ?? QUICK_MAX_OUTPUT_TOKENS,
            temperature: options.temperature ?? 0.2,
          }) as {
            response?: unknown;
            usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
            choices?: Array<{ message?: { content?: unknown } }>;
          };
          const workerOutput = workerResult.choices?.[0]?.message?.content ?? workerResult.response;
          return typeof workerOutput === "string"
            ? {
              success: true,
              output: workerOutput,
              usage: workerResult.usage,
            }
            : {
              success: false,
              output: "",
              error: "Cloudflare Workers AI returned an empty response",
            };
      }

      // Handle errors
      if (!response || !response.ok) {
        return {
          success: false,
          output: "",
          error: response
            ? `HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ""}`
            : "Network request failed",
          status: response?.status,
        };
      }

      return { success: false, output: "", error: "Provider type not supported" };
    } catch (e) {
      console.error("Provider query error:", e);
      return {
        success: false,
        output: "",
        error: e instanceof Error ? e.message : "Unknown error",
      };
    }
  }

  /**
   * Route request to appropriate provider
   */
  async route(
    userId: number,
    prompt: string,
    options: {
      maxTokens?: number;
      cooldownReserved?: boolean;
      temperature?: number;
      isBYOK?: boolean;
      byokProvider?: ModelProvider;
      forcedAlias?: "kortexa-fast" | "kortexa-coder" | "kortexa-vision";
      mode?: "student" | "family";
      workspaceTab?: string;
      history?: HistoryMessage[];
      summary?: string;
      defaultAlias?: "kortexa-fast" | "kortexa-coder" | "kortexa-vision" | "kortexa-audio" | "kortexa-image";
      systemPrompt?: string;
      /** Streams the answer. `null` means a provider failed part-way: discard the text so far. */
      onDelta?: (text: string | null) => void;
    } = {}
  ): Promise<{
    output: string;
    usage?: any;
    headers?: Record<string, string>;
    provider: string;
    model: string;
    alias: keyof typeof VIRTUAL_TASK_ALIASES;
    tokensUsed?: number;
    usageReported: boolean;
    quotaUpdated: boolean;
    rollingSummary?: string;
    activeTools?: string[];
    attempts: number;
  }> {
    let task = this.classifyTask(prompt);
    let reserved = options.cooldownReserved;
    const ambiguous = task.type === "explain" && task.priority === "high"
      && /\b(?:then|afterwards|followed by|first)\b/i.test(prompt);
    const scout = !options.byokProvider && !options.forcedAlias && !options.defaultAlias && ambiguous
      ? this.providers.find(provider => /^(?:cerebras|groq)(?:-|$)/.test(provider.id)
        && !this.disabledProviders.has(provider.id) && (this.circuitOpenUntil.get(provider.id) ?? 0) <= Date.now()
        && provider.models.some(model => /llama/i.test(model))) : undefined;
    if (scout) {
      if (!reserved && !await this.rateLimit.markNovelLLMRequest(userId)) throw new Error("Novel LLM request cooldown active; retry in a moment.");
      reserved = true;
      const model = scout.models.find(candidate => /llama/i.test(candidate))!;
      const verdict = await this.queryProvider(scout, model, `Classify intent. Return only JSON {"route":"fast"} or {"route":"coder"}.\n${prompt.slice(0, 1800)}`, { maxTokens: 32, suppressThinking: true });
      if (verdict.status === 429 || verdict.status === 404) this.circuitOpenUntil.set(scout.id, Date.now() + 20_000);
      if (verdict.success) {
        const usage = verdict.usage?.total_tokens;
        if (typeof usage === "number" && Number.isSafeInteger(usage) && usage >= 0) await this.rateLimit.recordReportedUsage(userId, usage);
        try {
          const route = JSON.parse(verdict.output).route;
          if (route === "coder") task = { type: "coder", priority: "high", maxTokens: CODE_MAX_OUTPUT_TOKENS };
          if (route === "fast") task = { type: "fast", priority: "low", maxTokens: QUICK_MAX_OUTPUT_TOKENS };
        } catch { /* Keep the heuristic route. */ }
      }
    }
    // Audio and image aliases are modality-specific; don't force a text prompt onto their media-only model pools.
    const preferredAlias = options.forcedAlias ?? options.defaultAlias;
    if (preferredAlias && preferredAlias !== "kortexa-audio" && preferredAlias !== "kortexa-image" && (options.forcedAlias || task.type === "fast" || task.type === "explain")) {
      const defaultTask: Record<"kortexa-fast" | "kortexa-coder" | "kortexa-vision", TaskDefinition> = {
        "kortexa-fast": { type: "fast", priority: "low", maxTokens: QUICK_MAX_OUTPUT_TOKENS },
        "kortexa-coder": { type: "coder", priority: "medium", maxTokens: CODE_MAX_OUTPUT_TOKENS },
        "kortexa-vision": { type: "vision", priority: "medium", maxTokens: VISION_MAX_OUTPUT_TOKENS },
      };
      task = defaultTask[preferredAlias];
    }
    const taskMaxTokens = (options.forcedAlias && options.maxTokens) || task.maxTokens || QUICK_MAX_OUTPUT_TOKENS;
    const maxTokens = Math.max(
      1,
      Math.min(Math.floor(options.maxTokens ?? task.maxTokens ?? taskMaxTokens), taskMaxTokens),
    );
    const mode = options.mode || "student";
    const activeTools = selectRelevantTools(mode, prompt, options.workspaceTab);
    const { recentMessages, rollingSummary } = buildSlidingHistoryWindow(options.history, options.summary);
    const history = options.history ?? [];
    const compacted = options.summary?.startsWith("COMPACTED_SESSION_STATE\n") ? options.summary.slice(0, 1600) : history.reduce((size, turn) => size + turn.content.length, 0) > 0.7 * 8192 * 4
      ? compactConversationHistory(history.slice(0, -VERBATIM_HISTORY_WINDOW)) : "";

    const suppressThinking = task.priority !== "high";

    const configuredPool = this.taskPools.get(task.type) || [];
    const pool = configuredPool.length > 0 ? configuredPool : this.taskPools.get("fast") || [];
    const uniquePool = options.byokProvider ? [options.byokProvider] : [...new Map(pool.map(provider => [provider.id, provider])).values()];
    if (uniquePool.length === 0) {
      throw new Error(
        "No LLM provider is configured. Add a provider token pool in Worker bindings for Groq, Google AI Studio, Mistral, Cerebras, NVIDIA NIM, OpenRouter, Requesty, or FreeLLMAPI.",
      );
    }

    const now = Date.now();
    const eligiblePool = options.byokProvider ? uniquePool : uniquePool.filter(provider =>
      !this.disabledProviders.has(provider.id) &&
      (this.circuitOpenUntil.get(provider.id) || 0) <= now,
    );
    if (eligiblePool.length === 0) {
      throw new Error("All configured LLM providers are temporarily unavailable.");
    }

    const providerPriority: Record<string, number> = {
      groq: 0, google: 1, openrouter: 2, cloudflare: 3, sambanova: 4, cohere: 5,
      huggingface: 6, cerebras: 7, "github-models": 8,
      nvidia: 9, mistral: 10, requesty: 11, "freellm-proxy": 12,
    };
    const db = this.c.env?.DB;
    const verified: { provider: string; score: number }[] = task.type === "coder" && !options.byokProvider && typeof db?.query === "function"
      ? await db.query("SELECT provider, AVG(verify_passed) AS score FROM (SELECT provider, verify_passed FROM router_telemetry WHERE task_type = 'SURGICAL_CODE' ORDER BY id DESC LIMIT 100) GROUP BY provider HAVING COUNT(*) >= 3").then((result: { rows: { provider: string; score: number }[] }) => result.rows).catch(() => [])
      : [];
    const scores = new Map(verified.map(row => [row.provider, row.score]));
    eligiblePool.sort((a, b) => {
      const verification = (scores.get(b.id) ?? .5) - (scores.get(a.id) ?? .5);
      if (verification) return verification;
      const root = (id: string) => id.replace(/-\d+$/, "");
      const priorityDiff = (providerPriority[root(a.id)] ?? 99) - (providerPriority[root(b.id)] ?? 99);
      if (priorityDiff !== 0) return priorityDiff;
      return a.id.localeCompare(b.id, undefined, { numeric: true });
    });
    const errors: string[] = [];
    const isBYOK = Boolean(options.byokProvider || options.isBYOK);
    if (!options.byokProvider && !reserved && !await this.rateLimit.markNovelLLMRequest(userId)) {
      throw new Error("Novel LLM request cooldown active; retry in a moment.");
    }

    let attempts = 0;
    for (const provider of eligiblePool) {
        const model = options.byokProvider ? provider.models[0] : this.selectModelForTask(provider, task);
        if (!model) {
          errors.push(`${provider.name}: no model is configured for ${task.type}`);
          continue;
        }

        attempts++;
        if (attempts > 1) options.onDelta?.(null);
        const response = await this.queryProvider(provider, model, prompt, {
          onText: options.onDelta,
          maxTokens,
          temperature: options.temperature,
          history: compacted ? [{ role: "user", content: compacted }, ...recentMessages] : recentMessages,
          suppressThinking,
          systemPrompt: options.systemPrompt,
        });

        if (response.success) {
          const reportedUsage = response.usage?.total_tokens;
          const usageReported = typeof reportedUsage === "number" && Number.isSafeInteger(reportedUsage) && reportedUsage >= 0;
          const quotaUpdated = usageReported && !isBYOK
            ? await this.rateLimit.recordReportedUsage(userId, reportedUsage as number)
            : false;
          if (!response.output?.trim()) {
            errors.push(`${provider.name}: empty completion`);
            continue;
          }
          const reportedCompletionTokens = response.usage?.completion_tokens;
          if (typeof reportedCompletionTokens === "number" && Number.isSafeInteger(reportedCompletionTokens) && reportedCompletionTokens > maxTokens) {
            errors.push(`${provider.name}: provider exceeded the ${maxTokens}-token output cap`);
            if (!options.byokProvider) this.circuitOpenUntil.set(provider.id, Date.now() + 20_000);
            continue;
          }
          const lowRemainingLimit = Object.entries(response.headers || {}).some(([name, value]) => {
            const match = /^(x-ratelimit|ratelimit)-remaining-(tokens|requests)$/i.exec(name);
            if (!match || !value.trim()) return false;
            const remaining = Number(value);
            const limit = Number(response.headers?.[`${match[1]}-limit-${match[2]}`]);
            if (!Number.isFinite(remaining) || remaining < 0) return false;
            return Number.isFinite(limit) && limit > 0
              ? remaining / limit < 0.15
              : remaining <= (match[2] === "tokens" ? 512 : 1);
          });
          if (!options.byokProvider && lowRemainingLimit) this.circuitOpenUntil.set(provider.id, Date.now() + 20_000);
          return {
            output: response.output,
            attempts,
            usage: response.usage,
            // Only rate-limit hints leave the server: provider cookies, request ids and
            // infrastructure headers stay here.
            headers: publicRateHeaders(response.headers),
            provider: provider.id,
            model,
            alias: task.type === "explain" ? "kortexa-fast" : `kortexa-${task.type}` as keyof typeof VIRTUAL_TASK_ALIASES,
            ...(usageReported ? { tokensUsed: reportedUsage } : {}),
            usageReported,
            quotaUpdated,
            rollingSummary: compacted || rollingSummary || undefined,
            activeTools: activeTools.map(tool => tool.name),
          };
        }

        const status = response.status;
        errors.push(`${provider.name}: ${response.error || "request failed"}`);
        if (!options.byokProvider && (status === 401 || status === 403)) {
          this.disabledProviders.add(provider.id);
          console.error(`${provider.name} token disabled after HTTP ${status}.`);
        }
        if (status === 404 || status === 429 || status === 408 || (status !== undefined && status >= 500 && status <= 599)) {
          const cooldown = status === 404 || status === 429 ? 20_000 : 30_000;
          if (!options.byokProvider) this.circuitOpenUntil.set(provider.id, Date.now() + cooldown);
        }
      }

    throw new Error(`LLM provider request failed. ${errors.join(" | ")}`);
  }

  private selectModelForTask(provider: ModelProvider, task: TaskDefinition): string | undefined {
    if (task.type === "image") {
      return provider.models.find(model => /(flux|image|dall-e)/i.test(model));
    }
    if (task.type === "audio") {
      return provider.models.find(model => /whisper|audio/i.test(model));
    }
    if (task.type === "vision") {
      return provider.models.find(model => /vision|gpt-4v/i.test(model)) ||
        provider.models.find(model => !/(flux|whisper|audio|image)/i.test(model));
    }
    if (task.priority === "high" && provider.complexModel) {
      return provider.complexModel;
    }
    return provider.models.find(model => !/(flux|whisper|audio|image)/i.test(model));
  }

  /**
   * Format output with pipe-delimited blocks
   */
  formatOutput(blocks: { type: "AIM" | "ALGO" | "CODE" | "VIVA" | "SLIDE" | "DEF" | "RULE" | "EX"; content: string }[]): string {
    return blocks.map(b => `${b.type}|${b.content}`).join("\n\n");
  }

  /**
   * Parse pipe-delimited output
   */
  parseOutput(output: string): { type: string; content: string }[] {
    return output.split("\n\n").map(block => {
      const [type, ...contentParts] = block.split("|");
      return {
        type: (type as any) || "AIM",
        content: contentParts.join("|"),
      };
    });
  }
}

export function publicRateHeaders(headers?: Record<string, string>): Record<string, string> | undefined {
  if (!headers) return undefined;
  const kept = Object.entries(headers).filter(([name]) => /^x-ratelimit-(?:limit|remaining|reset)-(?:requests|tokens)$/i.test(name));
  return kept.length ? Object.fromEntries(kept) : undefined;
}
