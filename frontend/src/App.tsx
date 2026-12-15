import { ArtifactPanel, CreationProgress } from "./components/artifacts/ArtifactPanel";
import { useCreations } from "./components/artifacts/useCreations";
import { creationIntent, creationKinds } from "./components/artifacts/creations";
import { searchHistory } from "./lib/historySearch";
import { ShortcutSheet } from "./components/ui/WorkspaceFeedback";
import { parseAnswerBlocks } from "./lib/answerBlocks";
import { LivingBackground } from "./components/ui/LivingBackground";
import { AnswerCard, GlassPanel, GhostButton, GradientHeading, PrimaryButton, Pill, SegmentedControl, StatusChip } from "./components/ui/Glass";
import { transitionGlass, morphTransition, morphIntoDialog, morphBack } from "./components/ui/glassMotion";
import type { CSSProperties } from "react";
import { Mascot } from "./components/ui/KortiCompanion";
import { kortiEvent } from "./components/ui/kortiEvents";
import { mindspaceLabel } from "./components/ui/mindspaceLabels";
import { ActionGate, useActionGate } from "./components/ui/ActionGate";
import { byokProviderName } from "./components/BYOKModal";
import { BootSequence } from "./components/ui/KortexaOsBootTransition";
import { HeaderSlider, TopBar } from "./components/layout/TopBar";
import { isLocalTextTask, runLocalTextTask } from "./localAi";
import { Fragment, lazy, Suspense, useEffect, useCallback, useMemo, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { apiFetch, readApiError, readApiJson, supabase } from "./auth/supabase";
import { useQuotas } from "./hooks/useQuotas";
import { useCache } from "./hooks/useCache";
import { PromptBar } from "./components/PromptBar";
import { OutputRenderer } from "./components/OutputRenderer";
import { StreamingOutput } from "./components/StreamingOutput";
import type { BYOKSettings } from "./components/BYOKModal";
import { getAgentTemplates } from "./agentTemplates";
import { MemoryChips } from "./components/MemoryChips";
import { ProactiveNudgeCard } from "./components/ProactiveNudgeCard";
import { StepsPanel } from "./components/StepsPanel";
import { answerKey, AnswerFeedback, CountUp, DoneMark, JumpToLatest, SourcesRow, WorkingState } from "./components/agent/AgentUI";
import { readProcessStream } from "./lib/processStream";
import { previewRoute } from "./lib/routePreview";
import { SourceTag } from "./components/SourceTag";
import { WeeklyRecapCard } from "./components/WeeklyRecapCard";
import { StudyStreakIndicator } from "./components/StudyStreakIndicator";
import { CommandPalette } from "./components/CommandPalette";
import { UndoToast } from "./components/UndoToast";
import { WorkspaceIcon } from "./components/WorkspaceIcon";
import { useStudentMemories } from "./hooks/useStudentMemories";
import { useStudyActivity } from "./hooks/useStudyActivity";
import { useTiltHover } from "./hooks/useTiltHover";
import Chat, { ChatLayoutSwitcher } from "./pages/Chat";
import { classifyTask, layoutForTask, layoutName, useWideWorkspace, usePhone } from "./lib/taskLayout";
import { NextSteps } from "./components/NextSteps";
import { SelectionAsk } from "./components/SelectionAsk";
import { TodayCards, type TodayData } from "./components/v2/TodayCards";
import { HomeHero, MobileTabBar, UsageCard, type MobileTab } from "./components/v2/V2Shell";
import { ToolGroups } from "./components/v2/ToolGroups";
import { addTombstone, applySettings, mergeConversations, pullSync, pushSync, readSettings, readTombstones, removeTombstone } from "./lib/accountSync";
import type { ChatLayout } from "./pages/Chat";
import { useEdgeHealth } from "./components/ui/EdgeHealth";
import { offlineSkill } from "./lib/offlineSkill";
import { KortexaPulseCursor, pulseZeroToken } from "./components/ui/KortexaPulseCursor";
import Login from "./pages/Login";
import { KortexaMark } from "./components/brand/KortexaMark";
import { CopyButton, CraftIcon } from "./components/ui/craft";
import { offerUndo } from "./lib/undo";
import { usePlan, requestUpgrade } from "./billing/usePlan";
import { UpgradeDialog, ProBadge } from "./billing/Pricing";
import { CapabilitiesHub } from "./components/hub/CapabilitiesHub";
import Studio from "./pages/Studio";
import type { StudioDesign } from "./pages/Studio";

type Mode = "student" | "family";

function promptNeedsConversationContext(prompt: string): boolean {
  return /\b(?:it|that|those|these|them|above|previous|earlier|continue|elaborate|expand|same as before|more about)\b|\b(?:fix|update|change|use) this\b|\bwhat about\b|\bwhy is that\b|\bhow about that\b|\b(?:explain|rewrite|shorten|compare) (?:it|that|this)\b/i.test(prompt);
}

function describeAgentAction(prompt: string): string {
  if (/\b(attendance|attended|classes|bunk)\b/i.test(prompt)) return "Checking attendance records…";
  if (/\b(cgpa|sgpa|credits)\b/i.test(prompt)) return "Calculating CGPA…";
  if (/\b(exam|pyq|past paper|questions)\b/i.test(prompt)) return "Reviewing supplied exam material…";
  if (/\b(debug|bug|stack trace|error|code)\b/i.test(prompt)) return "Reviewing your code…";
  return "";
}

type WorkspacePreferences = {
  glassIntensity?: "soft" | "standard" | "rich";
  reducedMotion?: boolean;
  defaultWorkspace?: Mode;
  defaultAlias?: "AUTO" | "kortexa-fast" | "kortexa-coder" | "kortexa-vision" | "kortexa-audio" | "kortexa-image";
  localHistory?: boolean;
};
function readWorkspacePreferences(): WorkspacePreferences {
  try { return JSON.parse(localStorage.getItem("kortexa-preferences") || "{}"); }
  catch { return {}; }
}
type PipeBlock = { type: "AIM" | "ALGO" | "CODE" | "VIVA" | "SLIDE" | "DEF" | "RULE" | "EX"; content: string };
const stoppedNote = "Stopped.";

type ChatTurn = {
  prompt: string;
  output: string;
  stopped?: boolean;
  cacheKey: string | null;
  provider?: string;
  model?: string;
  alias?: string;
  tokensUsed?: number;
  tokensSaved?: number;
  usageReported?: boolean;
  steps?: string[];
  sourceLabel?: string;
  /** Output cap Kortexa Cortex applied (tokens). */
  cap?: number;
};
export type Conversation = { id: string; title: string; mode: Mode; turns: ChatTurn[]; rollingSummary?: string };

const MAX_SAVED_CONVERSATIONS = 30;
/** Cost hints the smart cursor shows on hover (see KortexaPulseCursor data-cost). */
const creationCost = { image: "1 image credit", deck: "≈ 1.4k t", doc: "≈ 1.6k t", video: "1 video credit" } as const;
const zeroTokenTemplates = new Set(["attendance", "cgpa", "expense", "split-bill"]);

function parseSavedConversations(raw: string | null): Conversation[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Conversation => {
        if (!item || typeof item !== "object" || Array.isArray(item)) return false;
        const conv = item as Record<string, unknown>;
        return (
          typeof conv.id === "string" &&
          typeof conv.title === "string" &&
          (conv.mode === "student" || conv.mode === "family") &&
          Array.isArray(conv.turns)
        );
      })
      .slice(0, MAX_SAVED_CONVERSATIONS)
      .map(conv => ({
        id: conv.id,
        title: conv.title,
        mode: conv.mode,
        rollingSummary: typeof conv.rollingSummary === "string" ? conv.rollingSummary : undefined,
        turns: conv.turns.filter((turn): turn is ChatTurn =>
          Boolean(turn) &&
          typeof turn === "object" &&
          typeof turn.prompt === "string" &&
          typeof turn.output === "string" &&
          turn.output.trim().length > 0,
        ),
      }))
      .filter(conv => conv.turns.length > 0);
  } catch {
    return [];
  }
}

interface KortexaResponse {
  /** Set on this device when the text was already shown as it arrived. */
  streamed?: boolean;
  result: string;
  /** Kortexa Cortex routing decision (task, lane, output cap, reviewed). */
  cortex?: { task: string; lane: string; cap: number; reviewed: boolean; plan: string; label: string };
  blocks?: PipeBlock[];
  cacheKey?: string | null;
  rollingSummary?: string;
  tokensUsed?: number;
  tokens_saved?: number;
  usageReported?: boolean;
  provider?: string;
  model?: string;
  alias?: string;
  headers?: Record<string, string>;
  steps?: string[];
  sourceLabel?: string;
  trace?: { requestId: string; layer: number | "error"; tokenCost: number | null; usageReported: boolean };
}

const starterSlides = [
  [
    { icon: "✳", tone: "starter-violet", title: "Study & learn", description: "Make a difficult topic click", prompt: "Help me understand a difficult topic step by step." },
    { icon: "⌁", tone: "starter-blue", title: "Plan & focus", description: "Turn a busy week into a plan", prompt: "Help me plan my week and decide what to focus on first." },
  ],
  [
    { icon: "✧", tone: "starter-amber", title: "Create something", description: "Shape an idea into something real", prompt: "I have an idea. Help me shape it into something real." },
    { icon: "◎", tone: "starter-mint", title: "Talk it through", description: "Get unstuck without judgment", prompt: "I feel stuck. Ask me a few questions and help me work through it." },
  ],
];


const PptBuilder = lazy(() => import("./components/PptBuilder").then(module => ({ default: module.PptBuilder })));
const FeatureHub = lazy(() => import("./components/FeatureHub").then(module => ({ default: module.FeatureHub })));
const DailyBriefBanner = lazy(() => import("./components/DailyBriefBanner").then(module => ({ default: module.DailyBriefBanner })));
const BYOKModal = lazy(() => import("./components/BYOKModal").then(module => ({ default: module.BYOKModal })));
const ProfileModal = lazy(() => import("./components/ProfileModal").then(module => ({ default: module.ProfileModal })));
const AttendanceGuard = lazy(() => import("./components/AttendanceGuard").then(module => ({ default: module.AttendanceGuard })));
const CGPAPredictor = lazy(() => import("./components/CGPAPredictor").then(module => ({ default: module.CGPAPredictor })));
const ExamSniper = lazy(() => import("./components/ExamSniper").then(module => ({ default: module.ExamSniper })));
const LabBuilder = lazy(() => import("./components/LabBuilder").then(module => ({ default: module.LabBuilder })));
const VivaBuilder = lazy(() => import("./components/VivaBuilder").then(module => ({ default: module.VivaBuilder })));
const CodeGenerator = lazy(() => import("./components/CodeGenerator").then(module => ({ default: module.CodeGenerator })));
const ErrorDebugger = lazy(() => import("./components/ErrorDebugger").then(module => ({ default: module.ErrorDebugger })));
const DSAVisualizer = lazy(() => import("./components/DSAVisualizer").then(module => ({ default: module.DSAVisualizer })));
const SM2Flashcards = lazy(() => import("./components/SM2Flashcards").then(module => ({ default: module.SM2Flashcards })));
const NoteSummarizer = lazy(() => import("./components/NoteSummarizer").then(module => ({ default: module.NoteSummarizer })));
const NoteTranslator = lazy(() => import("./components/NoteTranslator").then(module => ({ default: module.NoteTranslator })));
const ResumeATS = lazy(() => import("./components/ResumeATS").then(module => ({ default: module.ResumeATS })));

const SqlSandbox = lazy(() =>
  import("./components/SqlSandbox").then(module => ({ default: module.SqlSandbox })),
);
const ExpenseParser = lazy(() =>
  import("./components/ExpenseParser").then(module => ({ default: module.ExpenseParser })),
);
const SplitBillSettler = lazy(() =>
  import("./components/SplitBillSettler").then(module => ({ default: module.SplitBillSettler })),
);
const GroupSettler = lazy(() =>
  import("./components/GroupSettler").then(module => ({ default: module.GroupSettler })),
);
const CalendarBuilder = lazy(() =>
  import("./components/CalendarBuilder").then(module => ({ default: module.CalendarBuilder })),
);
const SearchWeb = lazy(() =>
  import("./components/SearchWeb").then(module => ({ default: module.SearchWeb })),
);
const GmailAutomator = lazy(() =>
  import("./components/GmailAutomator").then(module => ({ default: module.GmailAutomator })),
);
const WhatsAppAutomator = lazy(() =>
  import("./components/WhatsAppAutomator").then(module => ({ default: module.WhatsAppAutomator })),
);
const ImageGenerator = lazy(() =>
  import("./components/ImageGenerator").then(module => ({ default: module.ImageGenerator })),
);
const ExplainerVideo = lazy(() =>
  import("./components/ExplainerVideo").then(module => ({ default: module.ExplainerVideo })),
);
const StockImages = lazy(() =>
  import("./components/StockImages").then(module => ({ default: module.StockImages })),
);
const PdfMerger = lazy(() =>
  import("./components/PdfMerger").then(module => ({ default: module.PdfMerger })),
);
const AudioReader = lazy(() =>
  import("./components/AudioReader").then(module => ({ default: module.AudioReader })),
);
const LabRecordExporter = lazy(() =>
  import("./components/LabRecordExporter").then(module => ({ default: module.LabRecordExporter })),
);
const WorkflowBuilder = lazy(() =>
  import("./components/WorkflowBuilder").then(module => ({ default: module.WorkflowBuilder })),
);
const ActionLinks = lazy(() =>
  import("./components/ActionLinks").then(module => ({ default: module.ActionLinks })),
);
const CsvParser = lazy(() =>
  import("./components/CsvParser").then(module => ({ default: module.CsvParser })),
);
const Reminders = lazy(() =>
  import("./components/Reminders").then(module => ({ default: module.Reminders })),
);
const PomodoroTimer = lazy(() =>
  import("./components/PomodoroTimer").then(module => ({ default: module.PomodoroTimer })),
);
const StudyPlanner = lazy(() =>
  import("./components/StudyPlanner").then(module => ({ default: module.StudyPlanner })),
);
const CitationGenerator = lazy(() =>
  import("./components/CitationGenerator").then(module => ({ default: module.CitationGenerator })),
);
const PdfSplitter = lazy(() =>
  import("./components/PdfSplitter").then(module => ({ default: module.PdfSplitter })),
);
const TextCompare = lazy(() =>
  import("./components/TextCompare").then(module => ({ default: module.TextCompare })),
);
const HabitTracker = lazy(() =>
  import("./components/HabitTracker").then(module => ({ default: module.HabitTracker })),
);

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const plan = usePlan(Boolean(session));
  const actionGate = useActionGate(plan.plan);
  const isPhone = usePhone();
  const [responseDepth, setResponseDepth] = useState<"brief" | "balanced" | "deep">("balanced");
  const [sessionRail, setSessionRail] = useState<"active" | "pinned">("active");
  const [pins, setPins] = useState<string[]>([]);
  const accountId = session?.user.id;
  useEffect(() => {
    actionGate.reset();
    setSessionRail("active");
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(`kortexa-pinned-threads:${accountId}`) ?? "[]");
      setPins(Array.isArray(saved) ? saved.filter((item): item is string => typeof item === "string") : []);
    } catch { setPins([]); }
  }, [accountId]);

  function togglePin(id: string) {
    const next = pins.includes(id) ? pins.filter(item => item !== id) : [...pins, id];
    setPins(next);
    if (accountId) {
      try { localStorage.setItem(`kortexa-pinned-threads:${accountId}`, JSON.stringify(next)); } catch { /* In-memory pins still work. */ }
    }
  }
  const edgeHealth = useEdgeHealth(Boolean(session));
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState("");
  const [preferences, setPreferences] = useState<WorkspacePreferences>(readWorkspacePreferences);
  const [mode, setMode] = useState<Mode>(() => readWorkspacePreferences().defaultWorkspace === "family" ? "family" : "student");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [response, setResponse] = useState<KortexaResponse | null>(null);
  const [showBYOK, setShowBYOK] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [agentActionLabel, setAgentActionLabel] = useState("");
  const [byokSettings, setBYOKSettings] = useState<BYOKSettings>();
  const [byokEnabled, setBYOKEnabled] = useState(true);
  const changeEngine = (enabled: boolean) => { setBYOKEnabled(enabled); if (enabled && !byokSettings) setShowBYOK(true); };
  const byokHeaders = useMemo(() => byokEnabled && byokSettings ? { "X-BYOK-Key": byokSettings.key, "X-BYOK-Provider": byokSettings.provider } : undefined, [byokEnabled, byokSettings]);
  const [showPptBuilder, setShowPptBuilder] = useState(false);
  const [showFeatureHub, setShowFeatureHub] = useState(false);
  const [workbenchAction, setWorkbenchAction] = useState<{ target: string; nonce: number }>();
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [featureHubFilter, setFeatureHubFilter] = useState("All");
  const [showOsIntro, setShowOsIntro] = useState(false);
  const closeOsIntro = useCallback(() => setShowOsIntro(false), []);
  const [kortiArtifact, setKortiArtifact] = useState("");
  const queuedActions = useRef<string[]>([]);
  const forgeMemory = useRef("");
  const actionReceipts = useRef<string[]>([]);
  useEffect(() => {
    forgeMemory.current = "";
    actionReceipts.current = [];
    queuedActions.current = [];
    setKortiArtifact("");
    const remember = (event: Event) => { if (accountId) forgeMemory.current = (event as CustomEvent<string>).detail.slice(0, 6000); };
    const receipt = (event: Event) => {
      if (accountId) actionReceipts.current = [...actionReceipts.current.slice(-9), `Action Gate approval · ${(event as CustomEvent<string>).detail}`];
    };
    window.addEventListener("korti:forge-memory", remember);
    window.addEventListener("korti:action-checkpoint", receipt);
    return () => {
      window.removeEventListener("korti:forge-memory", remember);
      window.removeEventListener("korti:action-checkpoint", receipt);
    };
  }, [accountId]);
  const [showStudio, setShowStudio] = useState(false);
  // The intro plays once per account, on the first arrival in the workspace. It is remembered on this
  // device, so later sign-ins and refreshes skip it; Replay in the top bar still shows it.
  const introChecked = useRef<string | null>(null);
  useEffect(() => {
    if (authLoading || !accountId || introChecked.current === accountId) return;
    introChecked.current = accountId;
    const key = `kortexa-intro-seen:${accountId}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, "1");
    } catch { /* Without storage it plays once per page load. */ }
    setShowOsIntro(true);
  }, [accountId, authLoading]);
  const [chatLayout, setChatLayout] = useState<ChatLayout>("auto");
  const wideWorkspace = useWideWorkspace();
  const [studioArtifact, setStudioArtifact] = useState("");
  const [studioSeed, setStudioSeed] = useState("");
  const [studioTelemetry, setStudioTelemetry] = useState<string>();
  const [forgeFileIndex, setForgeFileIndex] = useState<string[]>([]);
  const studioDesign: StudioDesign = "A";
  // Studio is a laptop workspace: on a phone, fall back to chat (also when a link or command tries to open it).
  useEffect(() => { if (isPhone && showStudio) setShowStudio(false); }, [isPhone, showStudio]);

  const [globalSearch, setGlobalSearch] = useState("");
  const [showAttendanceGuard, setShowAttendanceGuard] = useState(false);
  const [showCGPAPredictor, setShowCGPAPredictor] = useState(false);
  const [showExamSniper, setShowExamSniper] = useState(false);
  const [showLabBuilder, setShowLabBuilder] = useState(false);
  const [showVivaBuilder, setShowVivaBuilder] = useState(false);
  const [showCodeGenerator, setShowCodeGenerator] = useState(false);
  const [showErrorDebugger, setShowErrorDebugger] = useState(false);
  const [showDSAVisualizer, setShowDSAVisualizer] = useState(false);
  const [showSqlSandbox, setShowSqlSandbox] = useState(false);
  const [showSM2Flashcards, setShowSM2Flashcards] = useState(false);
  const [showNoteSummarizer, setShowNoteSummarizer] = useState(false);
  const [showNoteTranslator, setShowNoteTranslator] = useState(false);
  const [showPdfMerger, setShowPdfMerger] = useState(false);
  const [showAudioReader, setShowAudioReader] = useState(false);
  const [showLabRecordExporter, setShowLabRecordExporter] = useState(false);
  const [showResumeATS, setShowResumeATS] = useState(false);
  const [showExpenseParser, setShowExpenseParser] = useState(false);
  const [showSplitBillSettler, setShowSplitBillSettler] = useState(false);
  const [showGroupSettler, setShowGroupSettler] = useState(false);
  const [showCalendarBuilder, setShowCalendarBuilder] = useState(false);
  const [showSearchWeb, setShowSearchWeb] = useState(false);
  const [showGmailAutomator, setShowGmailAutomator] = useState(false);
  const [showWhatsAppAutomator, setShowWhatsAppAutomator] = useState(false);
  const [showImageGenerator, setShowImageGenerator] = useState(false);
  const [showExplainerVideo, setShowExplainerVideo] = useState(false);
  const [showStockImages, setShowStockImages] = useState(false);
  const [showWorkflowBuilder, setShowWorkflowBuilder] = useState(false);
  const [showActionLinks, setShowActionLinks] = useState(false);
  const [showCsvParser, setShowCsvParser] = useState(false);
  const [showReminders, setShowReminders] = useState(false);
  const [showPomodoroTimer, setShowPomodoroTimer] = useState(false);
  const [showStudyPlanner, setShowStudyPlanner] = useState(false);
  const [showCitationGenerator, setShowCitationGenerator] = useState(false);
  const [showPdfSplitter, setShowPdfSplitter] = useState(false);
  const [showTextCompare, setShowTextCompare] = useState(false);
  const [showHabitTracker, setShowHabitTracker] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [historySearch, setHistorySearch] = useState("");
  const [conversationsHydrated, setConversationsHydrated] = useState(false);
  const syncReadyRef = useRef(false);
  const syncTimerRef = useRef(0);
  const [signingOut, setSigningOut] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileTab>("chat");
  const activeAuthUserIdRef = useRef<string | null>(null);
  const requestSequenceRef = useRef(0);
  const requestAbortRef = useRef<AbortController | null>(null);
  const [streamText, setStreamText] = useState("");
  const streamTextRef = useRef("");
  const streamTimerRef = useRef(0);
  const showStreamText = useCallback((text: string) => {
    streamTextRef.current = text;
    if (!text) { window.clearTimeout(streamTimerRef.current); streamTimerRef.current = 0; setStreamText(""); return; }
    // One paint per 60ms keeps a fast stream from re-rendering the workspace for every token.
    streamTimerRef.current ||= window.setTimeout(() => { streamTimerRef.current = 0; setStreamText(streamTextRef.current); }, 60);
  }, []);
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const tiltHover = useTiltHover();

  const { tokensUsed, tokensRemaining, status, refreshStatus } = useQuotas(Boolean(session), session?.user.id);
  const [showHub, setShowHub] = useState(false);
  const { memories, nudges, dismiss: dismissMemory, refresh: refreshStudentContext, attendancePercent } = useStudentMemories(session?.user.id, mode === "student" && Boolean(session));
  const { streak, topics, trend, recordActivity } = useStudyActivity(session?.user.id, mode === "student" && Boolean(session), attendancePercent);
  const { verifyCache } = useCache();

  useEffect(() => {
    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let pointerX = 0;
    let pointerY = 0;
    let pointerTarget: EventTarget | null = null;
    const applyTilt = () => {
      frame = 0;
      if (!motionPreference.matches && !document.documentElement.classList.contains("reduce-motion")) {
        tiltHover.applyPointer(pointerX, pointerY, pointerTarget);
      }
    };
    const handlePointerMove = (event: MouseEvent) => {
      if (motionPreference.matches || document.documentElement.classList.contains("reduce-motion")) {
        tiltHover.reset();
        return;
      }
      pointerX = event.clientX;
      pointerY = event.clientY;
      pointerTarget = event.target;
      if (!frame) frame = window.requestAnimationFrame(applyTilt);
    };
    const handleMotionChange = () => tiltHover.reset();
    window.addEventListener("mousemove", handlePointerMove, { passive: true });
    motionPreference.addEventListener("change", handleMotionChange);
    return () => {
      window.removeEventListener("mousemove", handlePointerMove);
      motionPreference.removeEventListener("change", handleMotionChange);
      window.cancelAnimationFrame(frame);
      tiltHover.reset();
    };
  }, [tiltHover.applyPointer, tiltHover.reset]);

  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return;
    }

    let active = true;
    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) setAuthError(error.message);
      activeAuthUserIdRef.current = data.session?.user.id || null;
      setSession(data.session);
      setAuthLoading(false);
    }).catch((error: unknown) => {
      if (!active) return;
      console.error("Could not restore sign-in session:", error);
      setAuthError(error instanceof Error ? error.message : "Could not restore your sign-in session.");
      setAuthLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      const nextUserId = nextSession?.user.id || null;
      const accountChanged = activeAuthUserIdRef.current !== nextUserId;
      if (accountChanged) {
        requestSequenceRef.current += 1;
        requestAbortRef.current?.abort();
        requestAbortRef.current = null;
        activeAuthUserIdRef.current = nextUserId;
        setConversations([]);
        setConversationsHydrated(false);
        setActiveConversationId(null);
        setResponse(null);
        setShowFeatureHub(false);
        setShowCommandPalette(false);
        setShowStudio(false);
        setForgeFileIndex([]);
        setShowProfile(false);
        setShowBYOK(false);
        setShowPptBuilder(false);
        setShowImageGenerator(false);
        setShowSearchWeb(false);
        setShowAttendanceGuard(false);
        setShowCGPAPredictor(false);
        setShowExamSniper(false);
        setShowLabBuilder(false);
        setShowVivaBuilder(false);
        setShowCodeGenerator(false);
        setShowErrorDebugger(false);
        setShowDSAVisualizer(false);
        setShowSqlSandbox(false);
        setShowSM2Flashcards(false);
        setShowNoteSummarizer(false);
        setShowNoteTranslator(false);
        setShowPdfMerger(false);
        setShowAudioReader(false);
        setShowLabRecordExporter(false);
        setShowResumeATS(false);
        setShowExpenseParser(false);
        setShowSplitBillSettler(false);
        setShowGroupSettler(false);
        setShowCalendarBuilder(false);
        setShowGmailAutomator(false);
        setShowWhatsAppAutomator(false);
        setShowExplainerVideo(false);
        setShowStockImages(false);
        setShowWorkflowBuilder(false);
        setShowActionLinks(false);
        setShowCsvParser(false);
        setShowReminders(false);
        setShowPomodoroTimer(false);
        setShowStudyPlanner(false);
        setShowCitationGenerator(false);
        setShowPdfSplitter(false);
        setShowTextCompare(false);
        setShowHabitTracker(false);
        setBYOKSettings(undefined);
        setBYOKEnabled(true);
        setStudioSeed("");
        setStudioArtifact("");
        setStudioTelemetry(undefined);
        setIsProcessing(false);
        setHistorySearch("");
        setSidebarOpen(false);
        const nextPreferences = readWorkspacePreferences();
        setPreferences(nextPreferences);
        setMode(nextPreferences.defaultWorkspace === "family" ? "family" : "student");
      }
      setSession(nextSession);
      setAuthError("");
      setAuthLoading(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.glass = preferences.glassIntensity || "standard";
    document.documentElement.dataset.motionIntensity = preferences.glassIntensity || "standard";
    document.documentElement.classList.toggle("reduce-motion", preferences.reducedMotion === true);
  }, [preferences.glassIntensity, preferences.reducedMotion]);

  useEffect(() => {
    const handlePreferencesChanged = (event: Event) => {
      const next = (event as CustomEvent<WorkspacePreferences>).detail;
      if (!next) return;
      setPreferences(next);
      if (next.defaultWorkspace && next.defaultWorkspace !== mode) {
        setMode(next.defaultWorkspace);
        setActiveConversationId(null);
        setResponse(null);
      }
    };
    window.addEventListener("kortexa-preferences-changed", handlePreferencesChanged);
    return () => window.removeEventListener("kortexa-preferences-changed", handlePreferencesChanged);
  }, [mode]);


  useEffect(() => {
    const handleOpenAttendanceGuard = () => setShowAttendanceGuard(true);
    const handleOpenCGPAPredictor = () => setShowCGPAPredictor(true);
    const handleOpenExamSniper = () => setShowExamSniper(true);
    const handleOpenCodeDebugger = () => setShowErrorDebugger(true);
    const handleOpenNoteTranslator = () => setShowNoteTranslator(true);
    const handleOpenAudioReader = () => setShowAudioReader(true);
    const handleOpenLabRecordExporter = () => setShowLabRecordExporter(true);
    const handleOpenExpenseParser = () => setShowExpenseParser(true);
    const handleOpenSplitBillSettler = () => setShowSplitBillSettler(true);
    const handleOpenCalendarBuilder = () => setShowCalendarBuilder(true);
    const handleOpenSearchWeb = () => setShowSearchWeb(true);
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setShowCommandPalette(value => !value);
      } else if ((event.metaKey || event.ctrlKey) && event.key === "/") {
        event.preventDefault();
        setShowShortcuts(value => !value);
      } else if (event.key === "Escape") {
        setShowShortcuts(false);
        setSidebarOpen(false);
        setShowFeatureHub(false);
        setShowCommandPalette(false);
        setShowBYOK(false);
        setShowProfile(false);
        setShowPptBuilder(false);
        setShowAttendanceGuard(false);
        setShowCGPAPredictor(false);
        setShowExamSniper(false);
        setShowLabBuilder(false);
        setShowVivaBuilder(false);
        setShowCodeGenerator(false);
        setShowErrorDebugger(false);
        setShowDSAVisualizer(false);
        setShowSqlSandbox(false);
        setShowSM2Flashcards(false);
        setShowNoteSummarizer(false);
        setShowNoteTranslator(false);
        setShowPdfMerger(false);
        setShowAudioReader(false);
        setShowLabRecordExporter(false);
        setShowResumeATS(false);
        setShowExpenseParser(false);
        setShowSplitBillSettler(false);
        setShowGroupSettler(false);
        setShowCalendarBuilder(false);
        setShowSearchWeb(false);
        setShowGmailAutomator(false);
        setShowWhatsAppAutomator(false);
        setShowImageGenerator(false);
        setShowExplainerVideo(false);
        setShowStockImages(false);
        setShowWorkflowBuilder(false);
        setShowActionLinks(false);
        setShowCsvParser(false);
        setShowReminders(false);
        setShowPomodoroTimer(false);
        setShowStudyPlanner(false);
        setShowCitationGenerator(false);
        setShowPdfSplitter(false);
        setShowTextCompare(false);
        setShowHabitTracker(false);
      }
    };

    window.addEventListener("open-attendance-guard", handleOpenAttendanceGuard);
    window.addEventListener("open-cgpa-predictor", handleOpenCGPAPredictor);
    window.addEventListener("open-exam-sniper", handleOpenExamSniper);
    window.addEventListener("open-code-debugger", handleOpenCodeDebugger);
    window.addEventListener("open-note-translator", handleOpenNoteTranslator);
    window.addEventListener("open-audio-reader", handleOpenAudioReader);
    window.addEventListener("open-lab-record-exporter", handleOpenLabRecordExporter);
    window.addEventListener("open-expense-parser", handleOpenExpenseParser);
    window.addEventListener("open-split-bill-settler", handleOpenSplitBillSettler);
    window.addEventListener("open-calendar-builder", handleOpenCalendarBuilder);
    window.addEventListener("open-search-web", handleOpenSearchWeb);
    window.addEventListener("keydown", handleShortcut);
    return () => {
      window.removeEventListener("open-attendance-guard", handleOpenAttendanceGuard);
      window.removeEventListener("open-cgpa-predictor", handleOpenCGPAPredictor);
      window.removeEventListener("open-exam-sniper", handleOpenExamSniper);
      window.removeEventListener("open-code-debugger", handleOpenCodeDebugger);
      window.removeEventListener("open-note-translator", handleOpenNoteTranslator);
      window.removeEventListener("open-audio-reader", handleOpenAudioReader);
      window.removeEventListener("open-lab-record-exporter", handleOpenLabRecordExporter);
      window.removeEventListener("open-expense-parser", handleOpenExpenseParser);
      window.removeEventListener("open-split-bill-settler", handleOpenSplitBillSettler);
      window.removeEventListener("open-calendar-builder", handleOpenCalendarBuilder);
      window.removeEventListener("open-search-web", handleOpenSearchWeb);
      window.removeEventListener("keydown", handleShortcut);
    };
  }, []);

  const conversationStorageKey = session?.user.id ? `kortexa-conversations-${session.user.id}` : null;

  useEffect(() => {
    if (!conversationStorageKey) {
      setConversations([]);
      setActiveConversationId(null);
      setConversationsHydrated(false);
      return;
    }
    setActiveConversationId(null);
    setResponse(null);
    const local = parseSavedConversations(localStorage.getItem(conversationStorageKey));
    setConversations(local);
    setConversationsHydrated(true);
    // Account sync: bring in chats and settings saved from the user's other devices.
    const userId = session!.user.id;
    let cancelled = false;
    void (async () => {
      const [remoteChats, remoteSettings] = await Promise.all([
        pullSync<{ items: Conversation[]; deleted: string[] }>("conversations"),
        pullSync<Record<string, string>>("preferences"),
      ]);
      if (cancelled) return;
      if (remoteSettings?.payload) applySettings(remoteSettings.payload);
      else void pushSync("preferences", readSettings());
      const remote = remoteChats?.payload;
      const remoteItems = remote && Array.isArray(remote.items) ? parseSavedConversations(JSON.stringify(remote.items)) : [];
      const remoteDeleted = remote && Array.isArray(remote.deleted) ? remote.deleted.filter(id => typeof id === "string") : [];
      const merged = mergeConversations(
        { items: local, deleted: readTombstones(userId) },
        { items: remoteItems, deleted: remoteDeleted },
        MAX_SAVED_CONVERSATIONS,
      ).items;
      if (remoteItems.length) {
        setConversations(current => mergeConversations(
          { items: current, deleted: readTombstones(userId) },
          { items: remoteItems, deleted: remoteDeleted },
          MAX_SAVED_CONVERSATIONS,
        ).items);
      }
      // Upload what only this device has (e.g. chats from before sync existed), so other devices see them.
      const remoteIds = new Set(remoteItems.map(item => item.id));
      if (merged.some(item => !remoteIds.has(item.id) && item.turns.some(turn => turn.output.trim()))) {
        void pushSync("conversations", { items: merged.filter(item => item.turns.some(turn => turn.output.trim())), deleted: readTombstones(userId) });
      }
      syncReadyRef.current = true;
    })();
    return () => { cancelled = true; syncReadyRef.current = false; };
  }, [conversationStorageKey]);

  useEffect(() => {
    if (!conversationStorageKey || !conversationsHydrated) return;
    try {
      const preferences = JSON.parse(localStorage.getItem("kortexa-preferences") || "{}") as { localHistory?: boolean };
      if (preferences.localHistory === false) {
        localStorage.removeItem(conversationStorageKey);
        return;
      }
      const completed = conversations
        .map(conv => ({
          ...conv,
          turns: conv.turns.filter(turn => turn.output.trim().length > 0),
        }))
        .filter(conv => conv.turns.length > 0)
        .slice(0, MAX_SAVED_CONVERSATIONS);
      localStorage.setItem(conversationStorageKey, JSON.stringify(completed));
      // Save to the account a moment after the last change (one request per burst).
      if (syncReadyRef.current && session?.user.id) {
        const userId = session.user.id;
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = window.setTimeout(() => {
          void pushSync("conversations", { items: completed, deleted: readTombstones(userId) });
        }, 1500);
      }
    } catch (storageError) {
      console.error("Could not persist conversation history:", storageError);
    }
  }, [conversationStorageKey, conversations, conversationsHydrated]);

  // Settings follow the account: push theme, mascot look and preferences after any change.
  useEffect(() => {
    if (!session?.user.id) return;
    let timer = 0;
    const push = () => {
      if (!syncReadyRef.current) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => { void pushSync("preferences", readSettings()); }, 800);
    };
    const events = ["kortexa-preferences-changed", "kortexa-settings-changed", "kortexa-mascot-look"];
    events.forEach(name => window.addEventListener(name, push));
    return () => { window.clearTimeout(timer); events.forEach(name => window.removeEventListener(name, push)); };
  }, [session?.user.id]);

  const activeConversation = useMemo(
    () => conversations.find(conversation => conversation.id === activeConversationId) || null,
    [conversations, activeConversationId],
  );

  // Sessions are grouped by when they were last written to on this device.
  const [activity, setActivity] = useState<Record<string, number>>(() => { try { return JSON.parse(localStorage.getItem("kortexa-activity") || "{}"); } catch { return {}; } });
  const turnCounts = useRef<Record<string, number>>({});
  const loaded = useRef(false);
  useEffect(() => { const timer = window.setTimeout(() => { loaded.current = true; }, 4000); return () => window.clearTimeout(timer); }, []);
  useEffect(() => {
    let changed = false;
    const next = { ...activity };
    for (const conversation of conversations) {
      const count = conversation.turns.length;
      if ((turnCounts.current[conversation.id] !== undefined || loaded.current) && turnCounts.current[conversation.id] !== count) { next[conversation.id] = Date.now(); changed = true; }
      turnCounts.current[conversation.id] = count;
    }
    if (changed) { setActivity(next); try { localStorage.setItem("kortexa-activity", JSON.stringify(next)); } catch { /* optional */ } }
  }, [conversations, activity]);
  const dayLabel = (id: string) => {
    const at = activity[id];
    if (!at) return "Earlier";
    const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86400000);
    return days <= 0 ? "Today" : days === 1 ? "Yesterday" : days < 7 ? "This week" : "Earlier";
  };
  const filteredConversations = useMemo(() => searchHistory(conversations, historySearch), [conversations, historySearch]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [activeConversation?.id, activeConversation?.turns.length, isProcessing]);

  const metadataName = session?.user.user_metadata?.full_name ?? session?.user.user_metadata?.name;
  const profileName = typeof metadataName === "string"
    ? metadataName
    : session?.user.email || "Your account";
  const profileInitials = profileName
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0].toUpperCase())
    .join("");

  const agentState = isProcessing ? "thinking" : response ? "complete" : "ready";
  const activeAlias = response?.alias || (activeConversation?.turns.at(-1)?.alias || (activeConversation?.turns.at(-1)?.prompt
    ? (/\b(code|debug|sql|function|python|typescript)\b/i.test(activeConversation.turns.at(-1)!.prompt) ? "kortexa-coder" : "kortexa-fast")
    : (preferences.defaultAlias && preferences.defaultAlias !== "AUTO" ? preferences.defaultAlias : "AUTO")));

  const setDefaultAlias = (alias: "AUTO" | "kortexa-fast" | "kortexa-coder" | "kortexa-vision" | "kortexa-audio" | "kortexa-image") => {
    const next = { ...preferences, defaultAlias: alias };
    setPreferences(next);
    try { localStorage.setItem("kortexa-preferences", JSON.stringify(next)); } catch { /* Preference applies for this session. */ }
    window.dispatchEvent(new CustomEvent("kortexa-preferences-changed", { detail: next }));
  };

  const openToolHub = (filter = "All") => {
    setFeatureHubFilter(filter);
    setShowFeatureHub(true);
    setSidebarOpen(false);
  };

  const setGlassIntensity = (glassIntensity: "soft" | "standard" | "rich") => {
    const next = { ...preferences, glassIntensity };
    setPreferences(next);
    try { localStorage.setItem("kortexa-preferences", JSON.stringify(next)); } catch { /* Preference applies for this session. */ }
    window.dispatchEvent(new CustomEvent("kortexa-preferences-changed", { detail: next }));
  };

  const switchMode = (nextMode: Mode) => {
    if (nextMode === mode) return;
    requestSequenceRef.current += 1;
    requestAbortRef.current?.abort();
    requestAbortRef.current = null;
    setIsProcessing(false);
    setActiveConversationId(null);
    setResponse(null);
    setMode(nextMode);
    setSidebarOpen(false);
  };

  const creations = useCreations(session?.user.id);
  const creationSession = activeConversation?.title || (showStudio ? "Forge" : mode === "student" ? "Student" : "Personal");
  const routeCreation = (prompt: string) => {
    const intent = creationIntent(prompt);
    if (!intent) return false;
    void creations.generate(intent.kind, intent.brief, mode, creationSession);
    return true;
  };

  const processPrompt = async (
    prompt: string,
    onComplete?: (result: { output: string } | { error: string }) => void,
    media?: { dataUrl: string; name: string; type: string },
  ): Promise<void> => {
    if (!onComplete && !media && routeCreation(prompt)) return;
    const requestId = ++requestSequenceRef.current;
    requestAbortRef.current?.abort();
    const requestAbort = new AbortController();
    requestAbortRef.current = requestAbort;
    setShowStudio(false);
    setKortiArtifact("");
    const requestUserId = session?.user.id || null;
    const conversationId = activeConversationId || crypto.randomUUID();
    setActiveConversationId(conversationId);
    setSidebarOpen(false);
    setIsProcessing(true);
    showStreamText("");
    setAgentActionLabel(/(?:^|\s)@attendance(?:\s|$)/.test(prompt) ? "Attendance Guard · 0t" : /(?:^|\s)@cgpa(?:\s|$)/.test(prompt) ? "CGPA Calculator · 0t" : /(?:^|\s)@(?:math|study-cards)(?:\s|$)/.test(prompt) ? "Deterministic skill · 0t" : describeAgentAction(prompt));
    setResponse(null);
    setConversations(current => {
      const savedPrompt = media ? `${prompt}\n[Attachment: ${media.name}]` : prompt;
      const existing = current.find(conversation => conversation.id === conversationId);
      if (existing) {
        return current.map(conversation => conversation.id === conversationId
          ? { ...conversation, mode, turns: [...conversation.turns, { prompt: savedPrompt, output: "", cacheKey: null }] }
          : conversation);
      }
      return [{
        id: conversationId,
        title: prompt.slice(0, 52) || "New conversation",
        mode,
        turns: [{ prompt: savedPrompt, output: "", cacheKey: null }],
      }, ...current];
    });

    const priorConversation = conversations.find(conversation => conversation.id === conversationId);
    const contextDependent = promptNeedsConversationContext(prompt);
    const historyPayload = (contextDependent || prompt.trim() === "/compact") && priorConversation
      ? priorConversation.turns.flatMap(turn => [
        { role: "user" as const, content: turn.prompt },
        ...(turn.output ? [{ role: "assistant" as const, content: turn.output }] : []),
      ]).slice(-42).map(turn => ({ ...turn, content: turn.content.slice(0, 2200) }))
      : [];

    const saveTurnOutput = (
      output: string,
      key: string | null,
      meta?: { rollingSummary?: string; provider?: string; model?: string; alias?: string; tokensUsed?: number; tokensSaved?: number; usageReported?: boolean; steps?: string[]; sourceLabel?: string; cap?: number },
    ) => {
      setConversations(current => current.map(conversation => conversation.id === conversationId
        ? {
          ...conversation,
          rollingSummary: meta?.rollingSummary ?? conversation.rollingSummary,
          turns: conversation.turns.map((turn, index) => index === conversation.turns.length - 1
            ? {
              ...turn,
              output,
              cacheKey: key,
              provider: meta?.provider,
              model: meta?.model,
              alias: meta?.alias,
              tokensUsed: meta?.tokensUsed,
              tokensSaved: meta?.tokensSaved,
              usageReported: meta?.usageReported,
              steps: meta?.steps,
              sourceLabel: meta?.sourceLabel,
              cap: meta?.cap,
            }
            : turn),
        }
        : conversation));
    };

    const localTextTask = !media && isLocalTextTask(prompt);
    const localTool = media || /\b(?:and also|also tell|plus explain)\b/i.test(prompt) ? null
      : /^(?:please )?(?:split|settle) (?:the |a |our |my )?(?:bill|expenses|balances)\b/i.test(prompt)
        ? { open: setShowSplitBillSettler, output: "AIM|Enter each expense, payer, and participant in Split Bill Settler." }
        : /\b(?:build|create|generate|export|download)\b[^.!?]*\.ics\b/i.test(prompt)
          ? { open: setShowCalendarBuilder, output: "AIM|Enter the event title and times in .ics Calendar." }
          : null;
    try {
      if (localTool) {
        localTool.open(true);
        pulseZeroToken();
        saveTurnOutput(localTool.output, null, { provider: "deterministic", tokensUsed: 0, usageReported: true });
        onComplete?.({ output: localTool.output });
        return;
      }
      if (localTextTask) {
        setAgentActionLabel("Running the browser model…");
        const { output, model } = await runLocalTextTask(prompt, requestAbort.signal);
        if (requestId !== requestSequenceRef.current || requestUserId !== activeAuthUserIdRef.current) return;
        saveTurnOutput(output, null, { provider: "browser", model, tokensUsed: 0, usageReported: true });
        if (mode === "student") recordActivity(prompt);
        onComplete?.({ output });
        return;
      }
      const compressed = prompt;
      const callTextProcessor = async (text: string, documentText?: string, deterministicMath?: boolean) => {
        let defaultAlias: string | undefined;
        try {
          if (preferences.defaultAlias && preferences.defaultAlias !== "AUTO") defaultAlias = preferences.defaultAlias;
        } catch { /* Keep AUTO routing when local preferences cannot be read. */ }
        const response = await apiFetch("/api/process", {
          method: "POST",
          signal: requestAbort.signal,
          headers: { "Content-Type": "application/json", Accept: "text/event-stream", ...byokHeaders },
          body: JSON.stringify({ prompt: text, mode, responseDepth, history: historyPayload, defaultAlias, documentText, deterministicMath,
            ...(import.meta.env.DEV && localStorage.getItem("kortexa-dev-trace") === "1" ? { debugTrace: true } : {}) }),
        });
        const answer = await readProcessStream(response, partial => {
          if (requestId === requestSequenceRef.current) showStreamText(partial);
        });
        if (!answer.ok) throw new Error(await readApiError(answer, "Request failed"));
        return readApiJson<KortexaResponse>(answer);
      };

      let data: KortexaResponse;
      const greeting = !media && /^(?:hi|hello|hey|hiya)[.!?]*$/i.test(prompt.trim());
      const localAnswer = greeting ? "Hi! What can I help you with?" : !media && !contextDependent && edgeHealth.state === "offline"
        ? /^@council(?:\s|$)/i.test(prompt)
          ? offlineSkill(prompt.replace(/^@council\s*/i, ""), mode) ?? "AIM|Council needs Edge online for model reviews.\nALGO|Save the problem in a local note and record the constraints, alternatives, and evidence to compare when Edge returns."
          : offlineSkill(prompt, mode)
        : null;
      if (localAnswer) data = { result: localAnswer, model: "local-skill", provider: "deterministic", tokensUsed: 0, sourceLabel: greeting ? "Local reply" : "Calculated on this device" };
      else if (media?.type === "application/pdf") {
        const form = new FormData();
        const blob = await (await fetch(media.dataUrl)).blob();
        form.set("file", blob, media.name);
        const extraction = await apiFetch("/api/pdf/extract", { method: "POST", body: form, signal: requestAbort.signal });
        if (!extraction.ok) throw new Error(await readApiError(extraction, "Local PDF extraction unavailable"));
        const extracted = await readApiJson<{ text?: string }>(extraction);
        data = await callTextProcessor(compressed, extracted.text);
      } else if (media) {
        const isEquation = /\b(?:equation|math solver|solve|derivative|integral|factorize)\b/i.test(prompt);
        if (isEquation) {
          const ocr = await apiFetch("/api/ocr", {
            method: "POST",
            signal: requestAbort.signal,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ image: media.dataUrl, type: "equation" }),
          });
          if (!ocr.ok) throw new Error(await readApiError(ocr, "Local equation recognition unavailable"));
          const extracted = await readApiJson<{ result: string }>(ocr);
          data = /\b(?:solve|calculate|differentiate|derivative|integrate|integral|simplify|evaluate)\b/i.test(prompt)
            ? await callTextProcessor(`${/\b(?:differentiate|derivative)\b/i.test(prompt) ? "Differentiate" : /\b(?:integrate|integral)\b/i.test(prompt) ? "Integrate" : extracted.result.includes("=") ? "Solve" : "Simplify"}: ${extracted.result}`, undefined, true)
            : { result: `AIM|$$${extracted.result}$$`, provider: "deterministic", model: "equation-ocr", tokensUsed: 0 };
        } else {
          const visionResponse = await apiFetch("/api/vision/analyze", {
            method: "POST",
            signal: requestAbort.signal,
            headers: { "Content-Type": "application/json", ...byokHeaders },
            body: JSON.stringify({ mediaDataUrl: media.dataUrl, prompt: compressed, history: historyPayload }),
          });
          if (!visionResponse.ok) throw new Error(await readApiError(visionResponse, "Cloud vision unavailable"));
          data = await readApiJson<KortexaResponse>(visionResponse);
        }
      } else if (/^\/research\s+\S/i.test(compressed)) {
        // Research mode: searches, reads sources and answers with numbered citations (Pro: 10/day, Max: unlimited).
        const researchResponse = await apiFetch("/api/research", {
          method: "POST", signal: requestAbort.signal, headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ question: compressed.replace(/^\/research\s+/i, "") }),
        });
        if (!researchResponse.ok) throw new Error(await readApiError(researchResponse, "Research is unavailable"));
        const research = await readApiJson<KortexaResponse & { sources?: { n: number; title: string; url: string }[] }>(researchResponse);
        const list = (research.sources ?? []).map(source => `${source.n}. [${source.title}](${source.url})`).join("\n");
        data = { ...research, result: list ? `${research.result}\n\n**Sources**\n${list}` : research.result };
      } else {
        data = await callTextProcessor(compressed);
      }
      if (typeof data.result !== "string" || !data.result.trim()) {
        throw new Error("The processing response did not include a result.");
      }
      if (data.trace && import.meta.env.DEV) console.info("[Kortexa trace]", data.trace);
      if (requestId !== requestSequenceRef.current || requestUserId !== activeAuthUserIdRef.current) return;

      data.streamed = Boolean(streamTextRef.current);
      if (data.tokensUsed === 0 && (data.provider === "deterministic" || data.provider === "cache")) pulseZeroToken();
      setResponse(data);
      const resolvedCacheKey = data.provider === "deterministic"
        ? null
        : (data.cacheKey ?? null);
      saveTurnOutput(data.result, resolvedCacheKey, {
        rollingSummary: data.rollingSummary,
        provider: data.provider,
        model: data.model,
        alias: data.alias,
        tokensUsed: data.tokensUsed,
        tokensSaved: data.tokens_saved,
        usageReported: data.usageReported,
        steps: data.steps,
        sourceLabel: data.sourceLabel ?? data.cortex?.label,
        cap: data.cortex?.cap,
      });
      onComplete?.({ output: data.result });
      if (mode === "student") recordActivity(prompt);
      if (mode === "student" && data.model === "attendance") refreshStudentContext();
      if (!localAnswer) await refreshStatus();
    } catch (error) {
      if (requestId !== requestSequenceRef.current || requestUserId !== activeAuthUserIdRef.current) return;
      if (!media && !contextDependent && (edgeHealth.state === "offline" || error instanceof TypeError || error instanceof Error && /edge api is unavailable|sign-in service is temporarily unreachable/i.test(error.message))) {
        const output = offlineSkill(prompt, mode);
        if (output) {
          pulseZeroToken();
          saveTurnOutput(output, null, { provider: "deterministic", tokensUsed: 0, sourceLabel: "Calculated on this device" });
          onComplete?.({ output });
          return;
        }
      }
      kortiEvent("reaction", "alert");
      console.error("Processing error:", error);
      const message = error instanceof TypeError ? "Kortexa could not be reached. Check your connection, then try again."
        : error instanceof Error && error.message ? error.message : "Something went wrong on our side. Try again in a moment.";
      saveTurnOutput(`I couldn't complete that request. ${message}`, null);
      onComplete?.({ error: message });
      if (!localTextTask) await refreshStatus();
    } finally {
      if (requestId === requestSequenceRef.current) {
        setIsProcessing(false);
        requestAbortRef.current = null;
      }
    }
  };

  useEffect(() => {
    const prefill = (event: Event) => {
      const text = (event as CustomEvent<string>).detail;
      if (!session) return;
      if (showStudio) setStudioSeed(text);
      else window.dispatchEvent(new CustomEvent("prompt-prefill", { detail: text }));
    };
    const handoff = (event: Event) => {
      if (!session) return;
      const request = (event as CustomEvent<{ target: string; text?: string }>).detail;
      const content = request.text?.trim() || activeConversation?.turns.at(-1)?.output || "";
      if (!content) return;
      if (request.target === "forge") { setStudioArtifact(content); setShowStudio(true); }
      else { setKortiArtifact(content); setChatLayout("split"); setShowStudio(false); }
    };
    const note = (event: Event) => {
      if (!session || showStudio) return;
      const { kind, text } = (event as CustomEvent<{ kind: string; text?: string }>).detail;
      if (!text) return;
      if (kind === "note") {
        const lines = text.split(/\n+/).filter(Boolean).slice(0, 3);
        setKortiArtifact(lines.map((line, index) => `${["DEF","RULE","EX"][index]}|${line}`).join("\n"));
        setChatLayout("split");
        pulseZeroToken();
      } else window.dispatchEvent(new CustomEvent("prompt-prefill", { detail: `Review this code for syntax issues:\n${text}` }));
    };
    const workflows = () => { if (session) setShowWorkflowBuilder(true); };
    window.addEventListener("korti:workflows", workflows);
    window.addEventListener("korti:prefill", prefill);
    window.addEventListener("korti:handoff", handoff);
    window.addEventListener("korti:drop-text", note);
    return () => {
      window.removeEventListener("korti:workflows", workflows);
      window.removeEventListener("korti:prefill", prefill);
      window.removeEventListener("korti:handoff", handoff);
      window.removeEventListener("korti:drop-text", note);
    };
  }, [session, showStudio, activeConversation]);

  useEffect(() => {
    const turn = activeConversation?.turns.at(-1);
    let macros: string[] = [];
    try { if (session) macros = Object.keys(JSON.parse(localStorage.getItem(`kortexa-macros:${session.user.id}`) ?? "{}")).slice(0, 6); } catch { /* Macros are optional. */ }
    kortiEvent("snapshot", session ? { bank: status.rollover_tokens, saved: status.tokens_saved_total,
      engine: byokHeaders ? "BYOK" : "10k Pool", macros, alias: activeAlias, offline: edgeHealth.state === "offline",
      receipt: turn?.provider ? `${turn.provider} · ${turn.tokensUsed ?? "unreported"}t` : undefined } : {});
  }, [session, status, byokHeaders, activeAlias, edgeHealth.state, activeConversation, kortiArtifact]);
  useEffect(() => {
    if (actionGate.action) kortiEvent("reaction", "gate");
  }, [actionGate.action]);
  useEffect(() => {
    if (/vision|image/.test(activeAlias) && isProcessing) kortiEvent("reaction", "prism");
    if (studioTelemetry) kortiEvent("reaction", "scan");
  }, [activeAlias, isProcessing, studioTelemetry]);
  const previousHealth = useRef(edgeHealth.state);
  useEffect(() => {
    if (previousHealth.current === "offline" && edgeHealth.state === "online") kortiEvent("reaction", "win");
    if (edgeHealth.state !== "checking") previousHealth.current = edgeHealth.state;
  }, [edgeHealth.state]);

  const startNewConversation = () => {
    requestSequenceRef.current += 1;
    requestAbortRef.current?.abort();
    requestAbortRef.current = null;
    setIsProcessing(false);
    setShowStudio(false);
    setActiveConversationId(null);
    setResponse(null);
    setShowPptBuilder(false);
    window.dispatchEvent(new CustomEvent("new-conversation"));
    setSidebarOpen(false);
  };

  const stopProcessing = () => {
    requestSequenceRef.current += 1;
    requestAbortRef.current?.abort();
    requestAbortRef.current = null;
    setIsProcessing(false);
    // Keep whatever had already arrived, so stopping never throws work away.
    const partial = streamTextRef.current.trim();
    showStreamText("");
    if (activeConversationId) {
      setConversations(current => current.map(conversation => conversation.id === activeConversationId
        ? { ...conversation, turns: conversation.turns.map((turn, index) => index === conversation.turns.length - 1 && !turn.output
          ? { ...turn, stopped: true, output: partial ? `${partial}\n\n${stoppedNote}` : stoppedNote } : turn) }
        : conversation));
    }
  };

  // Esc stops a running answer (unless a dialog has the focus), and the tab title says how it is going.
  const stopRef = useRef(stopProcessing);
  stopRef.current = stopProcessing;
  useEffect(() => {
    if (!isProcessing) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector('[role="dialog"]')) stopRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isProcessing]);
  const wasProcessing = useRef(false);
  useEffect(() => {
    const base = "Kortexa — Agent workspace";
    if (isProcessing) { wasProcessing.current = true; document.title = `Writing… · ${base}`; return; }
    if (wasProcessing.current && document.hidden) {
      document.title = `Answer ready · ${base}`;
      const restore = () => { if (!document.hidden) { document.title = base; document.removeEventListener("visibilitychange", restore); } };
      document.addEventListener("visibilitychange", restore);
      wasProcessing.current = false;
      return () => document.removeEventListener("visibilitychange", restore);
    }
    wasProcessing.current = false;
    document.title = base;
  }, [isProcessing]);
  // Arrow-up in an empty composer brings back the last thing you asked.
  useEffect(() => {
    const recall = () => {
      const last = activeConversation?.turns.at(-1)?.prompt?.replace(/\n\[Attachment: .*\]$/, "");
      if (last) window.dispatchEvent(new CustomEvent("prompt-prefill", { detail: last }));
    };
    window.addEventListener("prompt-recall", recall);
    return () => window.removeEventListener("prompt-recall", recall);
  }, [activeConversation]);

  const selectConversation = (conversation: Conversation) => {
    setMobileTab("chat");
    requestSequenceRef.current += 1;
    requestAbortRef.current?.abort();
    requestAbortRef.current = null;
    setIsProcessing(false);
    setShowStudio(false);
    setActiveConversationId(conversation.id);
    setMode(conversation.mode);
    setResponse(null);
    setSidebarOpen(false);
  };

  const deleteConversation = (id: string) => {
    const index = conversations.findIndex(conversation => conversation.id === id);
    const item = conversations[index];
    if (session?.user.id) addTombstone(session.user.id, id);
    setConversations(current => current.filter(conversation => conversation.id !== id));
    const wasActive = activeConversationId === id;
    if (wasActive) {
      setActiveConversationId(null);
      setResponse(null);
    }
    if (!item) return;
    offerUndo(`Deleted "${item.title.length > 40 ? `${item.title.slice(0, 40)}…` : item.title}"`, () => {
      if (session?.user.id) removeTombstone(session.user.id, item.id);
      setConversations(current => current.some(conversation => conversation.id === item.id)
        ? current : [...current.slice(0, index), item, ...current.slice(index)]);
      if (wasActive) setActiveConversationId(item.id);
    });
  };

  const signOut = async () => {
    if (!supabase || signingOut) return;
    setSigningOut(true);
    setAuthError("");
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      setConversations([]);
      setActiveConversationId(null);
      setResponse(null);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Could not sign out. Try again.");
    } finally {
      setSigningOut(false);
    }
  };

  const saveProfile = async (name: string) => {
    if (!supabase) throw new Error("Profile editing is unavailable until sign-in is configured.");
    const { data, error } = await supabase.auth.updateUser({ data: { full_name: name } });
    if (error) throw error;
    if (data.user) {
      setSession(current => current ? { ...current, user: data.user } : current);
    }
  };

  const launchTemplate = (id: string, prompt: string) => {
    const actions: Record<string, () => void> = {
      attendance: () => setShowAttendanceGuard(true),
      cgpa: () => setShowCGPAPredictor(true),
      concept: () => setShowSM2Flashcards(true),
      "exam-ranker": () => setShowExamSniper(true),
      debugger: () => setShowErrorDebugger(true),
      expense: () => setShowExpenseParser(true),
      "split-bill": () => setShowSplitBillSettler(true),
      "daily-brief": () => window.dispatchEvent(new Event("open-daily-brief")),
    };
    const launch = actions[id];
    if (launch) launch();
    else window.dispatchEvent(new CustomEvent("prompt-prefill", { detail: prompt }));
  };

  const handleFeatureSelect = (featureName: string, prompt: string) => {
            if (featureName === "Attendance Guard") {
              setShowAttendanceGuard(true);
              return;
            }
            if (featureName === "CGPA Predictor") {
              setShowCGPAPredictor(true);
              return;
            }
            if (featureName === "Exam Sniper") {
              setShowExamSniper(true);
              return;
            }
            if (featureName === "Lab Builder") {
              setShowLabBuilder(true);
              return;
            }
            if (featureName === "Viva Builder") {
              setShowVivaBuilder(true);
              return;
            }
            if (featureName === "Code Generator") {
              setShowCodeGenerator(true);
              return;
            }
            if (featureName === "Error Debugger") {
              setShowErrorDebugger(true);
              return;
            }
            if (featureName === "DSA Visualizer") {
              setShowDSAVisualizer(true);
              return;
            }
            if (featureName === "SQL Sandbox") {
              setShowSqlSandbox(true);
              return;
            }
            if (featureName === "SM-2 Flashcards") {
              setShowSM2Flashcards(true);
              return;
            }
            if (featureName === "Note Summarizer") {
              setShowNoteSummarizer(true);
              return;
            }
            if (featureName === "Note Translator") {
              setShowNoteTranslator(true);
              return;
            }
            if (featureName === "PDF Merger") {
              setShowPdfMerger(true);
              return;
            }
            if (featureName === "Audio Reader") {
              setShowAudioReader(true);
              return;
            }
            if (featureName === "Lab Record Exporter") {
              setShowLabRecordExporter(true);
              return;
            }
            if (featureName === "Voice-to-PPT") {
              setShowPptBuilder(true);
              return;
            }
            if (featureName === "Expense Parser") {
              setShowExpenseParser(true);
              return;
            }
            if (featureName === "Split-Bill Settler") {
              setShowSplitBillSettler(true);
              return;
            }
            if (featureName === "Group Settler") {
              setShowGroupSettler(true);
              return;
            }
            if (featureName === ".ics Calendar") {
              setShowCalendarBuilder(true);
              return;
            }
            if (featureName === "Search & Web") {
              setShowSearchWeb(true);
              return;
            }
            if (featureName === "Gmail Automator") {
              setShowGmailAutomator(true);
              return;
            }
            if (featureName === "WhatsApp Automator") {
              setShowWhatsAppAutomator(true);
              return;
            }
            if (featureName === "Image Generator") {
              setShowImageGenerator(true);
              return;
            }
            if (featureName === "Explainer Video") {
              setShowExplainerVideo(true);
              return;
            }
            if (featureName === "Stock Images") {
              setShowStockImages(true);
              return;
            }
            if (featureName === "Workflows") {
              setShowWorkflowBuilder(true);
              return;
            }
            if (featureName === "Action Links") {
              setShowActionLinks(true);
              return;
            }
            if (featureName === "CSV Parser") {
              setShowCsvParser(true);
              return;
            }
            if (featureName === "Reminders") {
              setShowReminders(true);
              return;
            }
            if (featureName === "Pomodoro Focus Timer") {
              setShowPomodoroTimer(true);
              return;
            }
            if (featureName === "Study Planner") {
              setShowStudyPlanner(true);
              return;
            }
            if (featureName === "Citation Generator") {
              setShowCitationGenerator(true);
              return;
            }
            if (featureName === "PDF Splitter") {
              setShowPdfSplitter(true);
              return;
            }
            if (featureName === "Text Compare") {
              setShowTextCompare(true);
              return;
            }
            if (featureName === "Habit Tracker") {
              setShowHabitTracker(true);
              return;
            }
            if (featureName === "Resume ATS") {
              setShowResumeATS(true);
              return;
            }
            window.dispatchEvent(new CustomEvent("prompt-prefill", { detail: prompt }));
  };

  const background = <LivingBackground
    scene={authLoading ? "loading" : !session ? "landing" : showStudio ? "studio" : mode}
    thinking={Boolean(session && (showStudio ? studioTelemetry : isProcessing))}
  />;

  if (authLoading) {
    return <>
      {background}
      <main className="auth-loading" role="status" aria-label="Restoring your session">
        <KortexaMark size={44} />
        <span className="auth-spinner" />
      </main>
    </>;
  }

  if (!session) {
    return <>
      {background}
      {showOsIntro && <BootSequence onClose={closeOsIntro} />}
      <div {...(showOsIntro ? { inert: "" } : {})}><KortexaPulseCursor /><Login initialError={authError} /></div>
    </>;
  }

  const contextSources = [];
  if (showStudio) {
    const turns = conversations.flatMap(thread => thread.turns);
    const resume = turns.find(turn => /\b(?:resume|résumé|curriculum vitae)\b/i.test(turn.prompt) && turn.output)?.output;
    contextSources.push({ label: "Resume / profile", content: `# Profile\n${profileName}\n${resume ?? ""}` });
    const notes = turns.find(turn => turn.output && /\b(?:dbms|ai|database)\b.*\b(?:lab|notes)\b/i.test(turn.prompt))?.output;
    if (notes) contextSources.push({ label: "Lab notes", content: notes });
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(`kortexa-sm2-${session.user.id}`) ?? "[]");
      if (Array.isArray(stored)) {
        const cards = stored.filter(card => typeof card?.question === "string" && typeof card.answer === "string").slice(0, 24);
        if (cards.length) contextSources.push({ label: "Saved study cards", content: cards.map(card => `## ${card.question}\n${card.answer}`).join("\n\n") });
      }
    } catch { /* The conversation history can still provide cards. */ }
    const recentCards = turns.find(turn => /(?:^|\n)(?:DEF|RULE|EX)\|/.test(turn.output))?.output;
    if (recentCards) contextSources.push({ label: "Chat study cards", content: recentCards });
  }
  let forgeFiles = forgeFileIndex;
  if (showCommandPalette) {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(`kortexa-forge:${session.user.id}`) || "[]");
      if (Array.isArray(saved)) forgeFiles = [...new Set([...forgeFileIndex, ...saved.flatMap(project => project?.files ? Object.keys(project.files) : [])])];
    } catch { /* A workspace without a local snapshot still has its built-in file tree. */ }
  }
  const artifactContent = kortiArtifact || activeConversation?.turns.slice().reverse().find(turn =>
    /(?:^|\n)(?:DEF|RULE|EX|ATTENDANCE|CGPA|TABLE|CODE)\||```|\n\|.*\|/i.test(turn.output)
      || turn.model === "attendance" || turn.model === "cgpa")?.output;
  const todayData: TodayData = {
    attendancePercent,
    exams: nudges.filter(nudge => nudge.kind === "exam"),
    attendanceAlerts: nudges.filter(nudge => nudge.kind === "attendance"),
    streak, tokensLeft: tokensRemaining, storageUserId: session?.user.id,
  };
  const todayActions = {
    onAttendance: (from?: HTMLElement) => morphIntoDialog(from, "today-attendance", () => setShowAttendanceGuard(true)),
    onFlashcards: (from?: HTMLElement) => morphIntoDialog(from, "today-cards", () => setShowSM2Flashcards(true)),
    onExams: (from?: HTMLElement) => morphIntoDialog(from, "today-exam", () => setShowReminders(true)),
    onAsk: (prompt: string) => { setMobileTab("chat"); void processPrompt(prompt); },
  };
  // Adaptive layout (templates B/D/E): follow the latest prompt's task kind.
  const lastPrompt = activeConversation?.turns[activeConversation.turns.length - 1]?.prompt ?? "";
  const resolvedLayout = (() => {
    if (chatLayout !== "auto") return { layout: chatLayout, note: undefined };
    if (!lastPrompt) return { layout: "notch" as const, note: undefined };
    const task = classifyTask(lastPrompt);
    const layout = layoutForTask(task, Boolean(artifactContent), wideWorkspace);
    return { layout, note: `${layoutName[layout]} layout · ${task} task` };
  })();

  return (
    <>
      {background}
      {actionGate.action && <ActionGate action={actionGate.action} decide={actionGate.decide} />}
      {showOsIntro && <BootSequence onClose={closeOsIntro} />}
      <KortexaPulseCursor studio={showStudio} telemetry={showStudio ? studioTelemetry : isProcessing ? agentActionLabel || undefined : undefined} />
      <div
        ref={tiltHover.rootRef}
        {...(showOsIntro || actionGate.action ? { inert: "" } : {})}
        onMouseLeave={tiltHover.reset}
        className={`app-shell mode-${mode} workspace-shell v2 ${sidebarCollapsed ? "sidebar-collapsed" : ""} ${showStudio ? "is-studio-view" : ""}`}
        data-home={!showStudio && !activeConversation && mobileTab === "chat" ? "" : undefined}
      >
        {/* Mobile Scrim */}
        <button
          className={sidebarOpen ? "sidebar-scrim is-visible" : "sidebar-scrim"}
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
        />

        {/* Persistent Sidebar */}
        <GlassPanel as="aside" className={`workspace-sidebar ${sidebarCollapsed ? "is-collapsed" : ""} ${sidebarOpen ? "open" : ""}`}>
          <div className="sidebar-header-row">
            <a className="brand-link" href="/" aria-label="Kortexa home">
              <span className="brand-icon">k</span>
              <span>kortexa</span>
            </a>
            <button
              type="button"
              className="sidebar-collapse-btn"
              aria-label="Close sidebar"
              title="Close sidebar"
              onClick={() => window.innerWidth < 1024 ? setSidebarOpen(false) : setSidebarCollapsed(true)}
            >
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect width="18" height="18" x="3" y="3" rx="2" />
                <path d="M9 3v18" />
                <path d="m16 15-3-3 3-3" />
              </svg>
            </button>
          </div>

          <div className="sidebar-actions-stack">
            <PrimaryButton className="new-chat-btn is-primary" onClick={() => { setMobileTab("chat"); startNewConversation(); }}>
              <CraftIcon name="plus" /> New chat<kbd className="v2-kbd">⌘K</kbd>
            </PrimaryButton>
            <nav className="v2-sidenav" aria-label="Workspace">
              <button type="button" onClick={() => { setShowStudio(false); setMobileTab("today"); startNewConversation(); setSidebarOpen(false); }}><CraftIcon name="calendar" /> Today</button>
              {!isPhone && <button type="button" aria-current={showStudio ? "page" : undefined} onClick={event => { morphTransition(event.currentTarget, () => { setShowStudio(true); setSidebarOpen(false); }, () => document.querySelector(".forge-header")); }}><CraftIcon name="folder" /> Studio</button>}
              <button type="button" onClick={() => openToolHub()}><CraftIcon name="bolt" /> Skills</button>
              <button type="button" onClick={() => {
                creations.setSelected(undefined); creations.setDraft(undefined); creations.setOpen(true);
              }}><CraftIcon name="library" /> Library</button>
              <button type="button" onClick={() => { setShowHub(true); setSidebarOpen(false); }}><CraftIcon name="puzzle" /> Customize</button>
            </nav>
          </div>

          <div className="sidebar-search-wrap">
              <input
                type="search"
                className="sidebar-search-input"
                placeholder="Filter threads or @skills…"
                aria-label="Search conversations"
                value={historySearch}
                onChange={event => setHistorySearch(event.target.value)}
                onKeyDown={event => {
                  if (event.key === "Enter" && historySearch.startsWith("@")) { setGlobalSearch(historySearch.slice(1)); openToolHub(); }
                }}
              />
          </div>

          <div className="sidebar-nav">
            <div className="history-section">
              <SegmentedControl size="sm" label="Session rail" value={sessionRail} onChange={setSessionRail}
                options={[{ value: "active", label: "Active Sessions" }, { value: "pinned", label: "Pinned Blueprints" }]} />
              {(sessionRail === "active" ? filteredConversations : filteredConversations.filter(item => pins.includes(item.id))).length === 0 ? (
                <div className="empty-state craft-empty">
                  <p>{conversations.length === 0
                    ? "No sessions yet. Your conversations will appear here."
                    : sessionRail === "pinned" && !historySearch ? "Nothing pinned yet. Star a session to keep it here." : "No matching conversations."}</p>
                  {conversations.length === 0
                    ? <button type="button" onClick={startNewConversation}><CraftIcon name="plus" size={14} /> Start a session</button>
                    : historySearch ? <button type="button" onClick={() => setHistorySearch("")}><CraftIcon name="close" size={14} /> Clear filter</button> : null}
                </div>
              ) : (sessionRail === "active" ? filteredConversations : filteredConversations.filter(item => pins.includes(item.id))).map((conversation, index, list) => (
                <Fragment key={conversation.id}>
                {(index === 0 || dayLabel(list[index - 1].id) !== dayLabel(conversation.id)) && <div className="history-day" role="presentation">{dayLabel(conversation.id)}</div>}
                <div className="history-item-row" style={{ "--motion-index": Math.min(index, 8) } as CSSProperties}>
                  <button
                    className={activeConversationId === conversation.id ? "history-item active" : "history-item"}
                    onClick={() => selectConversation(conversation)}
                    title={conversation.title}
                  >
                    <span className="history-item-title">{conversation.title}</span>
                    <StatusChip className={`history-mode-pill ${conversation.mode === "family" ? "is-personal" : conversation.turns.some(turn => turn.alias === "kortexa-coder") ? "is-code" : "is-study"}`}>
                      {conversation.mode === "family" ? "PERSONAL" : conversation.turns.some(turn => turn.alias === "kortexa-coder") ? "CODE" : "STUDY"}
                    </StatusChip>
                  </button>
                  <GhostButton ripple className="history-pin-btn" aria-pressed={pins.includes(conversation.id)} onClick={() => togglePin(conversation.id)}
                    aria-label={`${pins.includes(conversation.id) ? "Unpin" : "Pin"} ${conversation.title}`}><CraftIcon name="star" size={14} filled={pins.includes(conversation.id)} /></GhostButton>
                  <button
                    type="button"
                    className="history-delete-btn"
                    aria-label={`Delete conversation ${conversation.title}`}
                    title="Remove from history"
                    onClick={() => deleteConversation(conversation.id)}
                  >
                    <CraftIcon name="close" size={14} />
                  </button>
                </div>
                </Fragment>
              ))}
            </div>
          </div>

          <span className="app-bridge-status"><i data-online={actionGate.bridgeState === "online"} />App Bridge · {actionGate.bridgeState === "idle" ? "on demand" : actionGate.bridgeState}</span>
          <UsageCard plan={plan.plan} remaining={tokensRemaining} limit={Math.max(1, tokensUsed + tokensRemaining)} onUpgrade={() => requestUpgrade()} />
          <div className="sidebar-footer">
            <div className="avatar-small">{profileInitials || "AS"}</div>
            <div className="user-info">
              <strong className="user-name">{profileName}</strong>
              <span className="user-email">{session.user.email}</span>
            </div>
            <button type="button" className="plan-chip" data-plan={plan.plan} onClick={() => requestUpgrade()}
              aria-label={plan.plan === "free" ? "Free plan. See upgrade options" : `${plan.name} plan. Manage plan`}>
              {plan.plan === "free" ? <><CraftIcon name="sparkle" size={13} /><b>Upgrade</b></> : <ProBadge plan={plan.plan} />}
            </button>
            <button className="profile-btn" onClick={() => { setShowProfile(true); setSidebarOpen(false); }}>
              Edit
            </button>
            <button className="sign-out-btn" title="Sign out" aria-label="Sign out" onClick={() => void signOut()}>
              <CraftIcon name="signout" size={15} />
            </button>
          </div>
        </GlassPanel>

        {/* Main Area */}
        <main className="workspace-main">
          {/* Top Bar */}
          <TopBar
            primary={<>
              <button
                type="button"
                className="sidebar-toggle-btn"
                aria-label={window.innerWidth < 1024 ? (sidebarOpen ? "Close sidebar" : "Open sidebar") : (sidebarCollapsed ? "Open sidebar" : "Close sidebar")}
                aria-expanded={window.innerWidth < 1024 ? sidebarOpen : !sidebarCollapsed}
                onClick={() => window.innerWidth < 1024 ? setSidebarOpen(value => !value) : setSidebarCollapsed(value => !value)}
              >
                <span /><span /><span />
              </button>
              <SegmentedControl<Mode | "studio"> label="Workspace" value={showStudio ? "studio" : mode}
                onChange={next => transitionGlass(() => {
                  setShowStudio(next === "studio");
                  if (next === "studio") return;
                  setStudioSeed("");
                  setStudioArtifact("");
                  if (next !== mode) switchMode(next);
                })}
                options={[{ value: "student", label: "Student" }, { value: "family", label: "Personal" }, ...(isPhone ? [] : [{ value: "studio" as const, label: "Studio" }])]} />
            </>}
            layout={showStudio ? undefined : <ChatLayoutSwitcher layout={chatLayout} onChange={setChatLayout} />}
            motion={<HeaderSlider label="Glass intensity" value={preferences.glassIntensity || "standard"} onChange={setGlassIntensity}
              options={[{ value: "soft", label: "Soft" }, { value: "standard", label: "Standard" }, { value: "rich", label: "Rich" }]} />}
            model={!showStudio ? { value: preferences.defaultAlias || "AUTO", activeAlias, onChange: setDefaultAlias } : undefined}
            engine={{ value: Boolean(byokHeaders), onChange: changeEngine }}
            health={edgeHealth} bank={status.rollover_tokens ?? 0} available={status.available}
            budget={{ remaining: tokensRemaining, limit: Math.max(1, tokensUsed + tokensRemaining) }}
            provider={byokHeaders ? byokProviderName(byokSettings?.provider) : undefined} onProvider={() => setShowBYOK(true)}
            replay={() => setShowOsIntro(true)}
            search={!showStudio && <button type="button" className="command-center-button" aria-label="Open Command Center search" onClick={() => setShowCommandPalette(true)}><WorkspaceIcon name="search" /></button>}
          />

          {/* Content Area */}
          <div className="workspace-content glass-workspace-content">
            {creations.job && <CreationProgress job={creations.job} />}
            {actionGate.notice && <div className="edge-health action-notice" data-tone={actionGate.noticeTone} role="status">{actionGate.noticeTone === "ok" && <span aria-hidden="true">✓ </span>}{actionGate.notice}</div>}
            {!showStudio && mode === "student" && nudges[0] && <ProactiveNudgeCard nudge={nudges[0]} onDismiss={dismissMemory} />}
            {!showStudio && mobileTab === "today" ? (
              <TodayCards data={todayData} variant="full" actions={todayActions} />
            ) : showStudio ? (
              <Studio key={session.user.id} workbenchAction={workbenchAction} onLocalAction={actionGate.request} onCouncil={prompt => void processPrompt(prompt)} health={edgeHealth} design={studioDesign} seed={studioSeed} artifact={studioArtifact} onTelemetry={setStudioTelemetry} onFilesChange={setForgeFileIndex} onCreate={routeCreation} onEngineChange={changeEngine}
                accountId={session.user.id} byokHeaders={byokHeaders} remaining={tokensRemaining} tokenLimit={Math.max(1, tokensUsed + tokensRemaining)} bank={status.rollover_tokens ?? 0} savedTotal={status.tokens_saved_total ?? 0} onUsageChange={refreshStatus} context={contextSources} />
            ) : (
            <Chat key={session.user.id} pins={pins} onPin={togglePin} layout={resolvedLayout.layout} adaptiveNote={resolvedLayout.note} persona={mode === "student" ? "Student" : "Personal"} remaining={tokensRemaining} bank={status.rollover_tokens ?? 0}
              artifact={artifactContent ? { content: artifactContent, render: <OutputRenderer output={artifactContent} blocks={parseAnswerBlocks(artifactContent)} /> } : undefined}
              threads={conversations.filter(thread => thread.mode === mode)} activeThread={activeConversation?.id}
              onThread={id => { const thread = conversations.find(item => item.id === id); if (thread) selectConversation(thread); }}
              onOpenStudio={content => transitionGlass(() => { setStudioSeed(""); setStudioArtifact(content); setShowStudio(true); })}
              onSkill={skill => window.dispatchEvent(new CustomEvent("prompt-prefill", { detail: skill }))}>
            <section key={`workspace-${mode}-${activeConversationId || "home"}`} className={activeConversation ? "conversation-stage has-conversation" : "conversation-stage is-welcome"}>
              {!activeConversation ? (
                <div className="welcome-panel v2-welcome">
                  <HomeHero name={profileName.split(/\s+/)[0]}>
                    {mode === "student" && <TodayCards data={todayData} variant="strip" actions={todayActions} />}
                  </HomeHero>
                </div>
              ) : (
                <div className="chat-thread" role="log" aria-label="Conversation messages">
                  {activeConversation.turns.map((turn, index) => {
                    const cacheKey = turn.cacheKey;
                    const isZeroToken = turn.provider === "deterministic" || turn.provider === "cache" || (turn.usageReported === true && turn.tokensUsed === 0);
                    const providerLabel = turn.provider?.replace(/-\d+$/, "");
                    const modelLabel = providerLabel === "nvidia"
                      ? "NVIDIA NIM"
                      : providerLabel === "requesty" ? "Requesty" : turn.model || turn.provider;
                    const engineName: Record<string, string> = { "math-engine": "Math engine", arithmetic: "Arithmetic", attendance: "Attendance", cgpa: "CGPA", "local-math": "Symbolic solver", deterministic: "Skill" };
                    const metaLabel = turn.provider === "browser"
                      ? "Layer 1 · On-device · 0t"
                      : turn.provider === "deterministic"
                      ? `Layer 2 · ${engineName[turn.model || "deterministic"] ?? turn.model} · 0t`
                      : turn.provider === "cache"
                        ? "Layer 3 · Cache · 0t"
                        : typeof turn.tokensUsed === "number"
                          ? `Layer 5 · ${modelLabel || "AI"} · ${turn.tokensUsed.toLocaleString()}t`
                          : turn.provider && turn.provider !== "deterministic" && turn.provider !== "cache"
                            ? `${modelLabel} · usage not reported`
                            : null;

                    const isLast = index === activeConversation.turns.length - 1;
                    const isFailed = turn.output.startsWith("I couldn't complete that request.");
                    const isFresh = !isFailed && !turn.stopped && response?.result === turn.output && isLast;
                    const answerActions = <div className="message-actions">
                      <CopyButton text={turn.output} className="glass-button glass-ghost" />
                      {turn.stopped && <GhostButton onClick={() => window.dispatchEvent(new CustomEvent("prompt-prefill", { detail: turn.prompt }))}>Edit prompt</GhostButton>}
                      {!isFailed && !turn.stopped && <AnswerFeedback userId={session.user.id} answerKey={answerKey(activeConversation.id, index, turn.output)} />}
                      {isLast && !isFailed && !turn.stopped && <span className="rewrite-row" role="group" aria-label="Rewrite this answer">
                        {[["Shorter", "Make that shorter"], ["Simpler", "Explain that more simply"], ["More detail", "Go into more detail on that"]].map(([label, ask]) =>
                          <GhostButton key={label} disabled={isProcessing} onClick={() => void processPrompt(ask)}>{label}</GhostButton>)}
                      </span>}
                      <GhostButton disabled={isProcessing} onClick={() => void processPrompt(turn.prompt)}>{turn.output.startsWith("I couldn't complete that request.") ? "Retry" : "Regenerate"}</GhostButton>
                    </div>;
                    return (
                      <article className="chat-turn" key={`${activeConversation.id}-${index}`}>
                        <div className="message-group is-user">
                          <div className="message-group-meta">
                            <span className="message-role-label">You</span>
                          </div>
                          <div className="user-message">
                            <p>{turn.prompt}</p>
                            {!isProcessing && <button type="button" className="user-edit" aria-label="Edit this message" title="Edit and resend"
                              onClick={() => window.dispatchEvent(new CustomEvent("prompt-prefill", { detail: turn.prompt }))}><CraftIcon name="edit" size={14} /></button>}
                            <div className="message-avatar">{profileInitials || "K"}</div>
                          </div>
                        </div>
                        <div className="message-group is-assistant">
                          <div className="message-group-meta">
                            <span className="message-role-label">Kortexa</span>
                            {resolvedLayout.layout === "cockpit" && turn.tokensUsed !== undefined && <span className="message-meta-badge">Tokens Used: {turn.tokensUsed}</span>}
                            {turn.tokensSaved !== undefined && turn.tokensSaved > 0 && <span className="message-meta-badge is-zero token-receipt" data-fresh={response?.result === turn.output || undefined}>⚡ 0t · Saved +<CountUp value={turn.tokensSaved} active={isFresh} />t</span>}
                            {isFresh && <DoneMark />}
                            {metaLabel && (
                              <StatusChip className={`message-meta-badge route-chip ${isZeroToken ? "is-zero" : ""}`} title={isZeroToken ? "Answered without spending AI tokens" : `Answered by an AI model: ${metaLabel}`}>
                                {isZeroToken ? metaLabel : metaLabel.split(" · ").slice(-1)[0]}
                              </StatusChip>
                            )}
                          </div>
                          {turn.output ? (
                            <AnswerCard className={turn.output.startsWith("I couldn't complete that request.") ? "assistant-message is-error" : `assistant-message${isFresh && response?.streamed ? " was-streamed" : ""}`}>
                              <div className="assistant-mark">k</div>
                              <StepsPanel steps={turn.steps || (response?.result === turn.output ? response.steps || [] : [])} />
                              {turn.output.startsWith("I couldn't complete that request.") ? <><p role="alert">{turn.output}</p>{answerActions}</> : response?.result === turn.output
                                ? <StreamingOutput animate={!response.streamed} output={turn.output} blocks={response.blocks || parseAnswerBlocks(turn.output)} actions={answerActions} onVerify={cacheKey ? share => verifyCache(cacheKey, share) : undefined} />
                                : <OutputRenderer output={turn.output} blocks={parseAnswerBlocks(turn.output)} actions={answerActions} onVerify={cacheKey ? share => verifyCache(cacheKey, share) : undefined} />}
                              {!isFailed && <SourcesRow text={turn.output} />}
                              {(turn.sourceLabel || (response?.result === turn.output ? response.sourceLabel : undefined)) && <SourceTag source={turn.sourceLabel || response!.sourceLabel!} />}
                            </AnswerCard>
                          ) : null}
                          {turn.output && !turn.stopped && isLast && !isProcessing && !isFailed ? (
                            <NextSteps key={turn.prompt} prompt={turn.prompt} plan={plan.plan} tokensUsed={turn.tokensUsed} cap={turn.cap} onAsk={next => void processPrompt(next)} />
                          ) : null}
                          {!turn.output && (isProcessing && isLast
                            ? <WorkingState label={agentActionLabel} route={previewRoute(turn.prompt, responseDepth, activeAlias)} partial={streamText} />
                            : <div className="message-actions"><span role="status">No answer was saved.</span><GhostButton disabled={isProcessing} onClick={() => void processPrompt(turn.prompt)}>Retry</GhostButton></div>)}
                        </div>
                      </article>
                    );
                  })}
                  {activeConversation.turns.length > 1 && (() => {
                    const answered = activeConversation.turns.filter(turn => turn.output && !turn.stopped);
                    const zero = answered.filter(turn => turn.provider === "deterministic" || turn.provider === "cache" || turn.provider === "browser" || turn.tokensUsed === 0).length;
                    const spent = answered.reduce((sum, turn) => sum + (turn.tokensUsed ?? 0), 0);
                    const saved = answered.reduce((sum, turn) => sum + (turn.tokensSaved ?? 0), 0);
                    return <p className="session-receipt" aria-label="Session token receipt">
                      <span><b>{answered.length}</b> answers</span>
                      <span><b>{zero}</b> at 0 tokens</span>
                      <span><b>{spent.toLocaleString()}</b> tokens spent</span>
                      {saved > 0 && <span><b>{saved.toLocaleString()}</b> saved</span>}
                    </p>;
                  })()}
                  <div className="thread-end" ref={threadEndRef} />
                  <JumpToLatest active={isProcessing} target={threadEndRef} />
                  <SelectionAsk onAsk={next => void processPrompt(next)} />
                </div>
              )}

              {showPptBuilder && (
                <section className="ppt-builder-section">
                  <div className="ppt-section-heading">
                    <div><span className="eyebrow">PRESENTATION</span><h2>Presentation Studio</h2></div>
                    <button className="quiet-button" onClick={() => setShowPptBuilder(false)}>Close <span>×</span></button>
                  </div>
                  <Suspense fallback={<div className="glass-loading" role="status">Loading presentation studio…</div>}>
                    <PptBuilder
                      content={activeConversation?.turns.at(-1)?.output || undefined}
                      onGenerate={processPrompt}
                    />
                  </Suspense>
                </section>
              )}
            </section>
            </Chat>
            )}

            {!showStudio && mobileTab !== "today" && <div className="composer-dock">
              <ToolGroups studyLabel={mode === "student" ? "Study" : "Everyday"} items={[
                ...Object.keys(creationKinds).map(kind => ({
                  id: `new-${kind}`, group: "create" as const, label: `New ${kind[0].toUpperCase() + kind.slice(1)}`, cost: creationCost[kind as keyof typeof creationKinds],
                  run: () => { creations.setDraft(kind as keyof typeof creationKinds); creations.setOpen(true); },
                })),
                { id: "research", group: "research" as const, label: "Research", cost: plan.plan === "free" ? "Pro" : "≈ 1.5k t", hint: "Search, read sources and answer with citations", fly: "/research",
                  run: () => window.dispatchEvent(new CustomEvent("prompt-prefill", { detail: "/research " })) },
                ...getAgentTemplates(mode).map(template => ({
                  id: template.id, group: (template.id === "debugger" ? "code" : "study") as "code" | "study", label: mindspaceLabel(template.title), hint: template.description,
                  cost: zeroTokenTemplates.has(template.id) ? "0t" : "≈ 500t", icon: <WorkspaceIcon name={template.title} />,
                  run: () => launchTemplate(template.id, template.prompt),
                })),
              ]} />
              <PromptBar key={session.user.id} draftKey={`${session.user.id}:${activeConversationId || "new"}`} zeroToken={agentActionLabel.includes("0t")} mode={mode} activeAlias={activeAlias} depth={responseDepth}
                status={agentActionLabel} onDepth={next => {
                  if (next === "deep" && plan.plan === "free") { requestUpgrade({ feature: "deep_trace" }); return; }
                  setResponseDepth(next);
                }}
                poolLabel={byokHeaders ? "BYOK Unlimited" : `${tokensRemaining.toLocaleString()}t left`}
                onStop={stopProcessing} isProcessing={isProcessing} onProcess={async (prompt, media) => {
                prompt = prompt.replace(/(^|;\s*|\bthen\s+)at (app|system)\s+/gi, "$1@$2 ");
                if (!media && /^@recall(?:\s|$)/i.test(prompt)) {
                  const query = prompt.replace(/^@recall/i, "").trim().toLowerCase();
                  let projectNotes: string[] = [];
                  try {
                    const projects = JSON.parse(localStorage.getItem(`kortexa-forge:${session.user.id}`) || "[]");
                    if (Array.isArray(projects)) projectNotes = projects.flatMap(project => typeof project.files?.["KORTEXA.md"] === "string" ? [project.files["KORTEXA.md"]] : []);
                  } catch { /* Search remains available for session receipts. */ }
                  const matches = [...projectNotes, forgeMemory.current, ...actionReceipts.current, ...conversations.flatMap(thread => thread.turns.map(turn =>
                    `${pins.includes(thread.id) ? "Pinned · " : ""}${thread.title} · ${turn.prompt} · ${turn.provider ?? "Session"} · ${turn.tokensUsed ?? "—"}t`))]
                    .filter(item => item && item.toLowerCase().includes(query)).slice(0, 8);
                  setKortiArtifact(`AIM|Memory Vault · 0t\n${matches.join("\n") || "No matching local records."}`);
                  setChatLayout("split"); pulseZeroToken(); return;
                }
                const macroKey = `kortexa-macros:${session.user.id}`;
                const macro = !media ? /^@macro\s+(save|run|next)(?:\s+([\w-]+))?(?:\s*=\s*([\s\S]+))?$/i.exec(prompt.trim()) : null;
                if (macro) {
                  try {
                    const saved: Record<string, string[]> = JSON.parse(localStorage.getItem(macroKey) || "{}");
                    const name = macro[2]?.toLowerCase();
                    if (macro[1] === "save" && name && macro[3]) {
                      const steps = macro[3].split(";").map(step => step.trim()).filter(Boolean).slice(0, 8);
                      localStorage.setItem(macroKey, JSON.stringify({ ...saved, [name]: steps }));
                    }
                    if (macro[1] === "run" && name && Object.hasOwn(saved, name)) queuedActions.current = [...saved[name]];
                    if (macro[1] === "run" || macro[1] === "next") {
                      const next = queuedActions.current.shift();
                      if (next) window.dispatchEvent(new CustomEvent("prompt-prefill", { detail: next }));
                    }
                    setKortiArtifact(`AIM|Macro deck · 0t\n${Object.keys(saved).join(", ") || "Save a macro with @macro save name = step 1; step 2."}\n${queuedActions.current.length} queued steps. Use @macro next to review the next step.`);
                    setChatLayout("split"); pulseZeroToken(); return;
                  } catch { setKortiArtifact("AIM|Could not read the local macro deck."); setChatLayout("split"); return; }
                }
                const parts = !media ? prompt.split(/\s*(?:;|\band then\b|\bthen\b)\s*(?=@(?:app|system)\b)/i) : [prompt];
                if (parts.length > 1) {
                  const [first, ...next] = parts;
                  queuedActions.current = next;
                  if (!actionGate.request(first)) await processPrompt(first, undefined);
                  window.dispatchEvent(new CustomEvent("prompt-prefill", { detail: queuedActions.current.shift() }));
                  return;
                }
                if (actionGate.request(prompt)) return;
                if (/(?:^|\s)@send-to-studio(?:\s|$)/.test(prompt)) { setStudioArtifact(""); setStudioSeed(prompt.replace("@send-to-studio", "").trim()); setShowStudio(true); return; }
                if (/(?:^|\s)@(?:scaffold|vault|ast-slice|auto-repair|from-notes|from-resume)(?:\s|$)/.test(prompt)) {
                  setStudioArtifact(""); setStudioSeed(prompt); setShowStudio(true); return;
                }
                if (!activeConversation) { transitionGlass(() => { void processPrompt(prompt, undefined, media); }); return; }
                await processPrompt(prompt, undefined, media);
              }} disabled={isProcessing} />
              <p className="composer-note">Kortexa can make mistakes. Check anything that matters.</p>
            </div>}
          </div>
          <MobileTabBar active={mobileTab} onSelect={tab => {
            if (tab === "create") { creations.setSelected(undefined); creations.setDraft(undefined); creations.setOpen(true); return; }
            if (tab === "me") { setShowProfile(true); return; }
            transitionGlass(() => setMobileTab(tab));
            if (tab === "chat" && mobileTab === "chat") startNewConversation();
          }} />
        </main>
      </div>
      <UndoToast key={session.user.id} />
      <CapabilitiesHub open={showHub} onClose={() => setShowHub(false)} plan={plan.plan} />
      <UpgradeDialog current={plan.plan} onChanged={() => { void plan.refresh(); refreshStatus(); }} />
      <ArtifactPanel library={creations} mode={mode} session={creationSession} />

      {/* Modals */}
      <Suspense fallback={<div className="glass-loading" role="status">Preparing workspace…</div>}>
      {authError && <div className="global-auth-error" role="alert">{authError}</div>}
      {showBYOK && (
        <BYOKModal
          onClose={() => setShowBYOK(false)}
          initialSettings={byokSettings}
          onSave={settings => {
            setBYOKSettings(settings);
            setBYOKEnabled(Boolean(settings));
            setShowBYOK(false);
          }}
        />
      )}
      {showCommandPalette && <CommandPalette onAsk={prompt => { setShowStudio(false); void processPrompt(prompt); }}
        conversations={conversations}
        actions={[
          { label: "New chat", run: () => { setShowStudio(false); startNewConversation(); } },
          ...(conversations[0] ? [{ label: `Open last session: ${conversations[0].title.slice(0, 40)}`, run: () => { setShowStudio(false); selectConversation(conversations[0]); } }] : []),
          { label: "Replay the intro", run: () => setShowOsIntro(true) },
          { label: "Open Mindspace", run: () => setShowStudio(false) },
          { label: "Open Forge", run: () => setShowStudio(true) },
          { label: "Keyboard shortcuts", run: () => setShowShortcuts(true) },
          ...forgeFiles.map(path => ({ label: path, run: () => {
            setShowStudio(true);
            setWorkbenchAction({ target: `file:${path}`, nonce: Date.now() });
          } })),
          ...[["Plan Mode", "plan"], ["Agent Mode", "agent"], ["/compact", "compact"], ["Open Extensions", "extensions"], ["Audit Trace", "audit"], ["Checkpoints", "checkpoints"]].map(([label, target]) => ({
            label, run: () => { setShowStudio(true); setWorkbenchAction({ target, nonce: Date.now() }); },
          })),
        ]}
        onClose={() => setShowCommandPalette(false)}
        onConversation={selectConversation}
        onConcept={() => setShowSM2Flashcards(true)}
      />}
      {showShortcuts && <ShortcutSheet onClose={() => setShowShortcuts(false)} />}
      {showProfile && (
        <ProfileModal
          name={profileName}
          email={session.user.email || ""}
          userId={session.user.id}
          onClose={() => setShowProfile(false)}
          onSave={saveProfile}
        />
      )}
      {showFeatureHub && (
        <FeatureHub
          mode={mode}
          initialSearch={globalSearch}
          initialFilter={featureHubFilter}
          onSearchChange={setGlobalSearch}
          onClose={() => setShowFeatureHub(false)}
          onSelectFeature={handleFeatureSelect}
        />
      )}
      {showWorkflowBuilder && (
        <Suspense fallback={<div className="sql-sandbox-loading" role="status">Loading Workflows…</div>}>
          <WorkflowBuilder
            storageKey={`kortexa-workflows-${session?.user.id ?? "guest"}`}
            onClose={() => setShowWorkflowBuilder(false)}
            onOpenTool={action => {
              if (action === "calendar") setShowCalendarBuilder(true);
              if (action === "email") setShowGmailAutomator(true);
              if (action === "whatsapp") setShowWhatsAppAutomator(true);
            }}
          />
        </Suspense>
      )}
      {showActionLinks && (
        <Suspense fallback={<div className="sql-sandbox-loading" role="status">Loading Action Links…</div>}>
          <ActionLinks onClose={() => setShowActionLinks(false)} />
        </Suspense>
      )}
      {showCsvParser && (
        <Suspense fallback={<div className="sql-sandbox-loading" role="status">Loading CSV Parser…</div>}>
          <CsvParser onClose={() => setShowCsvParser(false)} />
        </Suspense>
      )}
      {showReminders && (
        <Suspense fallback={<div className="sql-sandbox-loading" role="status">Loading Reminders…</div>}>
          <Reminders
            storageKey={`kortexa-reminders-${session?.user.id ?? "guest"}`}
            onClose={() => morphBack(() => setShowReminders(false))}
          />
        </Suspense>
      )}
      {showPomodoroTimer && (
        <Suspense fallback={<div className="sql-sandbox-loading" role="status">Loading Pomodoro Timer…</div>}>
          <PomodoroTimer
            key={session?.user.id ?? "guest"}
            storageKey={`kortexa-pomodoro-${session?.user.id ?? "guest"}`}
            onClose={() => setShowPomodoroTimer(false)}
          />
        </Suspense>
      )}
      {showStudyPlanner && (
        <Suspense fallback={<div className="sql-sandbox-loading" role="status">Loading Study Planner…</div>}>
          <StudyPlanner
            key={session?.user.id ?? "guest"}
            storageKey={`kortexa-study-plan-${session?.user.id ?? "guest"}`}
            onClose={() => setShowStudyPlanner(false)}
          />
        </Suspense>
      )}
      {showCitationGenerator && (
        <Suspense fallback={<div className="sql-sandbox-loading" role="status">Loading Citation Generator…</div>}>
          <CitationGenerator onClose={() => setShowCitationGenerator(false)} />
        </Suspense>
      )}
      {showPdfSplitter && (
        <Suspense fallback={<div className="sql-sandbox-loading" role="status">Loading PDF Splitter…</div>}>
          <PdfSplitter onClose={() => setShowPdfSplitter(false)} />
        </Suspense>
      )}
      {showTextCompare && (
        <Suspense fallback={<div className="sql-sandbox-loading" role="status">Loading Text Compare…</div>}>
          <TextCompare onClose={() => setShowTextCompare(false)} />
        </Suspense>
      )}
      {showHabitTracker && (
        <Suspense fallback={<div className="sql-sandbox-loading" role="status">Loading Habit Tracker…</div>}>
          <HabitTracker
            key={session?.user.id ?? "guest"}
            storageKey={`kortexa-habits-${session?.user.id ?? "guest"}`}
            onClose={() => setShowHabitTracker(false)}
          />
        </Suspense>
      )}
      {showExpenseParser && (
        <Suspense fallback={<div className="sql-sandbox-loading" role="status">Loading Expense Parser…</div>}>
          <ExpenseParser onClose={() => setShowExpenseParser(false)} />
        </Suspense>
      )}
      {showSplitBillSettler && (
        <Suspense fallback={<div className="sql-sandbox-loading" role="status">Loading Split-Bill Settler…</div>}>
          <SplitBillSettler onClose={() => setShowSplitBillSettler(false)} />
        </Suspense>
      )}
      {showGroupSettler && (
        <Suspense fallback={<div className="sql-sandbox-loading" role="status">Loading Group Settler…</div>}>
          <GroupSettler
            storageKey={`kortexa-group-ledgers-${session?.user.id ?? "guest"}`}
            onClose={() => setShowGroupSettler(false)}
          />
        </Suspense>
      )}
      {showCalendarBuilder && (
        <Suspense fallback={<div className="sql-sandbox-loading" role="status">Loading Calendar Builder…</div>}>
          <CalendarBuilder onClose={() => setShowCalendarBuilder(false)} />
        </Suspense>
      )}
      {showSearchWeb && (
        <Suspense fallback={<div className="sql-sandbox-loading" role="status">Loading Search &amp; Web…</div>}>
          <SearchWeb onClose={() => setShowSearchWeb(false)} />
        </Suspense>
      )}
      {showGmailAutomator && (
        <Suspense fallback={<div className="sql-sandbox-loading" role="status">Loading Gmail Automator…</div>}>
          <GmailAutomator onClose={() => setShowGmailAutomator(false)} />
        </Suspense>
      )}
      {showWhatsAppAutomator && (
        <Suspense fallback={<div className="sql-sandbox-loading" role="status">Loading WhatsApp Automator…</div>}>
          <WhatsAppAutomator onClose={() => setShowWhatsAppAutomator(false)} />
        </Suspense>
      )}
      {showImageGenerator && (
        <Suspense fallback={<div className="sql-sandbox-loading" role="status">Loading Image Generator…</div>}>
          <ImageGenerator onClose={() => setShowImageGenerator(false)} onCreated={(media, prompt, source) => { setShowImageGenerator(false); void creations.adoptImage(media, prompt, creationSession, source); }} />
        </Suspense>
      )}
      {showExplainerVideo && (
        <Suspense fallback={<div className="sql-sandbox-loading" role="status">Loading Explainer Video…</div>}>
          <ExplainerVideo onClose={() => setShowExplainerVideo(false)} />
        </Suspense>
      )}
      {showStockImages && (
        <Suspense fallback={<div className="sql-sandbox-loading" role="status">Loading Stock Images…</div>}>
          <StockImages onClose={() => setShowStockImages(false)} />
        </Suspense>
      )}
      {showAttendanceGuard && (
        <AttendanceGuard onClose={() => morphBack(() => setShowAttendanceGuard(false))} />
      )}
      {showCGPAPredictor && (
        <CGPAPredictor onClose={() => setShowCGPAPredictor(false)} />
      )}
      {showExamSniper && (
        <ExamSniper
          onAnalyze={processPrompt}
          onClose={() => setShowExamSniper(false)}
        />
      )}
      {showLabBuilder && (
        <LabBuilder
          onGenerate={processPrompt}
          onClose={() => setShowLabBuilder(false)}
        />
      )}
      {showVivaBuilder && (
        <VivaBuilder
          onGenerate={processPrompt}
          onClose={() => setShowVivaBuilder(false)}
        />
      )}
      {showCodeGenerator && (
        <CodeGenerator
          onGenerate={processPrompt}
          onClose={() => setShowCodeGenerator(false)}
        />
      )}
      {showErrorDebugger && (
        <ErrorDebugger
          onAnalyze={processPrompt}
          onClose={() => setShowErrorDebugger(false)}
        />
      )}
      {showDSAVisualizer && (
        <DSAVisualizer onClose={() => setShowDSAVisualizer(false)} />
      )}
      {showSqlSandbox && (
        <Suspense fallback={<div className="sql-sandbox-loading" role="status">Loading SQL Sandbox…</div>}>
          <SqlSandbox onClose={() => setShowSqlSandbox(false)} />
        </Suspense>
      )}
      {showSM2Flashcards && (
        <SM2Flashcards
          storageKey={`kortexa-sm2-${session?.user.id ?? "guest"}`}
          onGenerate={processPrompt}
          onClose={() => morphBack(() => setShowSM2Flashcards(false))}
        />
      )}
      {showNoteSummarizer && (
        <NoteSummarizer
          onSummarize={processPrompt}
          onClose={() => setShowNoteSummarizer(false)}
        />
      )}
      {showNoteTranslator && (
        <NoteTranslator onClose={() => setShowNoteTranslator(false)} />
      )}
      {showPdfMerger && (
        <Suspense fallback={<div className="sql-sandbox-loading" role="status">Loading PDF Merger…</div>}>
          <PdfMerger onClose={() => setShowPdfMerger(false)} />
        </Suspense>
      )}
      {showAudioReader && (
        <Suspense fallback={<div className="sql-sandbox-loading" role="status">Loading Audio Reader…</div>}>
          <AudioReader onClose={() => setShowAudioReader(false)} />
        </Suspense>
      )}
      {showLabRecordExporter && (
        <Suspense fallback={<div className="sql-sandbox-loading" role="status">Loading Lab Record Exporter…</div>}>
          <LabRecordExporter onClose={() => setShowLabRecordExporter(false)} />
        </Suspense>
      )}
      {showResumeATS && (
        <ResumeATS
          onAnalyze={processPrompt}
          onClose={() => setShowResumeATS(false)}
        />
      )}
      </Suspense>
    </>
  );
}

