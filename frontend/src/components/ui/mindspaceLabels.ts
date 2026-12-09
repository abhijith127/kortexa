const labels: Record<string, string> = {
  "CGPA Predictor": "CGPA Engine",
  "3NF / Concept Card": "Concept Cards",
  "Exam Sniper": "PYQ Ranker",
  "Exam Sniper / PYQ Ranker": "PYQ Ranker",
  "Code Debugger": "Syntax Fixer",
  "Error Debugger": "Syntax Fixer",
};

export function mindspaceLabel(label: string) {
  return labels[label] ?? label;
}
