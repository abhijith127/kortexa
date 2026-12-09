import { classifyDecision } from "../../../edge-api/src/decision/classifier";
import { formatStudyCards, resolveDeterministicClause } from "../../../edge-api/src/gates/deterministic";

export function offlineSkill(text: string, mode: "student" | "family") {
  const { skill, prompt } = classifyDecision({ prompt: text, mode: "chat" });
  if (skill === "study-cards") {
    return formatStudyCards(prompt) ?? "AIM|Paste a definition, rule, or example using DEF|, RULE|, or EX|.";
  }
  if (skill === "attendance" || skill === "cgpa") {
    return resolveDeterministicClause(`${skill} ${prompt}`, "student");
  }
  if (skill && skill !== "math") return null;
  const clauses = prompt.split(/\s+(?:and also|and (?=calculate|convert|compute)|then (?=calculate|convert|compute))\s*/i);
  const responses = clauses.map(clause => resolveDeterministicClause(clause, mode));
  return responses.every(response => response !== null) ? responses.join("\n\n") : null;
}
