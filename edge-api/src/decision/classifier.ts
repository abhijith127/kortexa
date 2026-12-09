const skillTags = ["attendance", "cgpa", "math", "study-cards", "vault", "scaffold", "ast-slice", "auto-repair", "from-resume", "from-notes", "send-to-studio"] as const;
type Skill = typeof skillTags[number];

export type ForgeIntent = "SCAFFOLD" | "VAULT_HIT" | "AST_SLICE" | "PLAN_GRAPH" | "SURGICAL_CODE" | "AUTO_REPAIR" | "VERIFY";

export function classifyDecision(input: { prompt: string; mode: "chat" | "studio"; image?: boolean; intent?: ForgeIntent; compound?: boolean }) {
  const tag = [...input.prompt.matchAll(/(?:^|\s)@([a-z-]+)(?=\s|$)/gi)].find(match => skillTags.includes(match[1].toLowerCase() as Skill));
  const skill = tag?.[1].toLowerCase() as Skill | undefined;
  const prompt = tag ? (input.prompt.slice(0, tag.index) + " " + input.prompt.slice((tag.index ?? 0) + tag[0].length)).trim() : input.prompt;
  if (input.mode === "studio") {
    const tagged = skill === "scaffold" ? "SCAFFOLD" : skill === "vault" ? "VAULT_HIT" : skill === "ast-slice" ? "AST_SLICE" : skill === "auto-repair" ? "AUTO_REPAIR" : undefined;
    const intent = tagged ?? input.intent ?? (/\bscaffold\b/i.test(prompt) ? "SCAFFOLD" : "PLAN_GRAPH");
    return { intent, skill, prompt } as const;
  }
  const code = /\b(?:debug|algorithm|typescript|javascript|stack trace|code)\b|```/i.test(prompt);
  const route = input.image ? { alias: "kortexa-vision", maxTokens: undefined } as const
    : input.compound ? undefined
    : code ? { alias: "kortexa-coder", maxTokens: 450 } as const
    : prompt.length < 120 && /^(?:what|who|when|where|define|rewrite|summari[sz]e|explain|list)\b/i.test(prompt)
      ? { alias: "kortexa-fast", maxTokens: 150 } as const : undefined;
  return { skill, prompt, route } as const;
}
