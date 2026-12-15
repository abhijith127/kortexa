/**
 * Client-side guess of which layer will answer a prompt, shown under the
 * composer before sending. The edge API makes the real decision.
 */
export type RoutePreview = { zero: boolean; label: string };

const mathWords = /\b(?:percent|percentage|%\s*of|solve|equation|average|mean|median|gcd|hcf|lcm|factorial|sqrt|square root|cube root|interest|choose|prime|sin|cos|tan|log)\b/i;

export function previewRoute(prompt: string, depth: "brief" | "balanced" | "deep", alias: string): RoutePreview | null {
  const text = prompt.trim();
  if (!text) return null;
  if (/\b(?:derivative|differentiate|integra|explain|why|how|write|code|essay|summar)\b/i.test(text)) return ai(text, depth, alias);
  if (/\b(?:attendance|attended|bunk)\b/i.test(text) && /\d+\s*(?:\/|out of|of)\s*\d+/i.test(text)) return { zero: true, label: "0t · Attendance skill" };
  if (/\b(?:cgpa|sgpa)\b/i.test(text) && /\d/.test(text)) return { zero: true, label: "0t · CGPA skill" };
  if (/\bconvert\b|\b\d+(?:\.\d+)?\s*(?:km|mi|miles|kg|lb|°?[cf]|cm|inch|inches|ft|m)\s+(?:to|in)\b/i.test(text)) return { zero: true, label: "0t · Unit converter" };
  const mathy = /\d/.test(text) && (/^[\d\s+\-*/^().,=%!xyz√π×÷]+$/i.test(text.replace(/^(?:what(?:'s| is)|calculate|compute|evaluate|solve|find)\s+/i, "").replace(/[?]$/, "")) || mathWords.test(text));
  if (mathy) return { zero: true, label: "0t · Math engine" };
  return ai(text, depth, alias);
}

function ai(text: string, depth: "brief" | "balanced" | "deep", alias: string): RoutePreview {
  const input = Math.ceil(text.length / 4) + 60;
  const output = depth === "brief" ? 120 : depth === "deep" ? 900 : 380;
  const estimate = Math.round((input + output) / 10) * 10;
  return { zero: false, label: `≈ ${estimate.toLocaleString()}t · ${alias === "AUTO" ? "auto-routed model" : alias}` };
}
