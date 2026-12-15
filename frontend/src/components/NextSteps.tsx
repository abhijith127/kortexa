import { useState } from "react";
import { classifyTask, type TaskKind } from "../lib/taskLayout";
import { requestUpgrade } from "../billing/usePlan";
import type { PlanId } from "../billing/plans";

/**
 * Under the latest answer: three follow-ups chosen locally from the task kind
 * (no tokens spent), plus — for Free users, at most once a day — an honest upgrade
 * moment when Pro would really change the answer (review pass, longer output).
 */
const followUps: Record<TaskKind, string[]> = {
  quick: ["Tell me more", "Give an example", "Explain simply"],
  explain: ["Show a worked example", "Quiz me on this", "Make flashcards from this"],
  study: ["Make a viva sheet from this", "Quiz me with 5 questions", "Make a 2-day revision plan"],
  code: ["Add tests for this code", "Explain it line by line", "Make it faster"],
  research: ["Summarise in 5 points", "Show both sides", "Make a comparison table"],
  writing: ["Make it shorter", "Make it more formal", "Give another version"],
  planning: ["Add reminders for this plan", "Make it lighter", "Turn it into a checklist"],
  image: ["Make another style", "Make it a poster", "Describe it for a caption"],
  video: ["Write the voiceover script", "Make it 30 seconds", "Turn it into slides"],
  deck: ["Add speaker notes", "Add a quiz slide", "Make it 5 slides"],
  doc: ["Add a conclusion", "Shorten to one page", "Add references"],
};

const hardTasks = new Set<TaskKind>(["explain", "study", "code", "research", "doc"]);
const nudgeKey = "kortexa-upgrade-moment";

function nudgedToday(): boolean {
  try { return localStorage.getItem(nudgeKey) === new Date().toISOString().slice(0, 10); } catch { return true; }
}

export function NextSteps({ prompt, plan, tokensUsed, cap, onAsk }: {
  prompt: string;
  plan: PlanId;
  tokensUsed?: number;
  /** Output cap Cortex applied to this answer, when known. */
  cap?: number;
  onAsk: (prompt: string) => void;
}) {
  const task = classifyTask(prompt);
  // tokensUsed counts prompt + answer, so this is a "long answer" signal, not proof of truncation.
  const hitCap = cap !== undefined && tokensUsed !== undefined && tokensUsed >= cap * 0.8;
  const [showNudge, setShowNudge] = useState(() => plan === "free" && hardTasks.has(task) && hitCap && !nudgedToday());
  const dismiss = () => {
    try { localStorage.setItem(nudgeKey, new Date().toISOString().slice(0, 10)); } catch { /* optional */ }
    setShowNudge(false);
  };
  return (
    <div className="next-steps">
      <div className="next-steps-chips" role="group" aria-label="Suggested follow-ups">
        {(task === "research" || task === "explain" || task === "study") && !prompt.startsWith("/research") && (
          <button type="button" className="next-step-chip" data-cost={plan === "free" ? "Pro" : "≈ 1.5k t"} onClick={() => onAsk(`/research ${prompt}`)}>Research this with sources</button>
        )}
        {followUps[task].slice(0, (task === "research" || task === "explain" || task === "study") && !prompt.startsWith("/research") ? 2 : 3).map(item => (
          <button key={item} type="button" className="next-step-chip" data-cost={plan === "free" ? "≈ 600t" : "≈ 900t"} onClick={() => onAsk(item)}>{item}</button>
        ))}
      </div>
      {showNudge && (
        <aside className="upgrade-moment" aria-label="Kortexa Pro suggestion">
          <p><b>Want a deeper, double-checked answer?</b> On Pro, a second model checks hard answers like this one and fixes mistakes, with room for about 2× more detail.</p>
          <div className="upgrade-moment-actions">
            <button type="button" className="upgrade-moment-cta" onClick={() => { dismiss(); requestUpgrade({ plan: "pro", message: "Reviewed, longer answers are included with Kortexa Pro." }); }}>See Pro · ₹199/mo</button>
            <button type="button" className="upgrade-moment-dismiss" onClick={dismiss}>Not now</button>
          </div>
        </aside>
      )}
    </div>
  );
}
