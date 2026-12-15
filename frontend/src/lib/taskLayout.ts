import { useSyncExternalStore } from "react";

/**
 * Adaptive workspace: picks the layout that suits the current task.
 * Mirrors edge-api/src/cortex/taskRouter.ts classifyTask (keep the rules in step).
 *
 *   explain / study / writing / quick → "notch"   (Quiet Focus: one calm reading column)
 *   code / research / planning        → "cockpit" (Agent Cockpit: skills rail + context panel)
 *   deck / doc / image / video        → "split"   (Studio Split: chat + live artifact)
 *   no conversation yet               → bento home (Study OS)
 */
export type TaskKind =
  | "quick" | "explain" | "study" | "code" | "research" | "writing" | "planning"
  | "image" | "video" | "deck" | "doc";

const rules: [TaskKind, RegExp][] = [
  ["image", /\b(?:draw|image|picture|photo|illustration|poster|logo|wallpaper)\b.*\b(?:of|for|showing)?\b|\bgenerate (?:an? )?image\b/i],
  ["video", /\b(?:video|reel|animation|explainer clip|short film)\b/i],
  ["deck", /\b(?:ppt|pptx|slides?|deck|presentation|seminar slides)\b/i],
  ["doc", /\b(?:report|docx|document|lab record|assignment|essay|letter|resume|cv)\b/i],
  ["code", /```|\b(?:code|debug|bug|error|stack ?trace|function|algorithm|python|java(?:script)?|typescript|c\+\+|sql|react|api|compile)\b/i],
  ["research", /\b(?:research|compare|latest|sources?|cite|news|statistics|market|survey of)\b/i],
  ["planning", /\b(?:plan|schedule|timetable|roadmap|study plan|routine)\b/i],
  ["study", /\b(?:viva|exam|pyq|question paper|flashcards?|revise|revision|notes|syllabus|unit \d|semester)\b/i],
  ["writing", /\b(?:write|rewrite|email|caption|story|poem|paraphrase|translate)\b/i],
  ["explain", /\b(?:explain|why|how does|how do|what is|what are|difference between|define|meaning of)\b/i],
];

export function classifyTask(prompt: string): TaskKind {
  const text = prompt.slice(0, 600);
  for (const [kind, pattern] of rules) if (pattern.test(text)) return kind;
  return text.length < 140 ? "quick" : "explain";
}

export type ConcreteLayout = "notch" | "split" | "cockpit";

/** Side panels need room: below this width Adaptive stays in Focus. */
export const WIDE_QUERY = "(min-width: 1100px)";

export function layoutForTask(task: TaskKind, hasArtifact: boolean, wide = true): ConcreteLayout {
  if (!wide) return "notch";
  if (task === "code" || task === "research" || task === "planning") return "cockpit";
  if ((task === "deck" || task === "doc" || task === "image" || task === "video") && hasArtifact) return "split";
  return "notch";
}

export const layoutName: Record<ConcreteLayout, string> = { notch: "Focus", split: "Studio", cockpit: "Cockpit" };


export function useWideWorkspace(): boolean {
  return useSyncExternalStore(
    notify => { const query = matchMedia(WIDE_QUERY); query.addEventListener("change", notify); return () => query.removeEventListener("change", notify); },
    () => matchMedia(WIDE_QUERY).matches,
    () => true,
  );
}

const PHONE_QUERY = "(max-width: 768px)";
/** Phones get chat and creation only; Studio (the coding workspace) is laptop-only. */
export function usePhone(): boolean {
  return useSyncExternalStore(
    notify => { const query = matchMedia(PHONE_QUERY); query.addEventListener("change", notify); return () => query.removeEventListener("change", notify); },
    () => matchMedia(PHONE_QUERY).matches,
    () => false,
  );
}
