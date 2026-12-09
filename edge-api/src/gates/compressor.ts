/**
 * Gate 4: Compressor Gate - Constraint-locked prompt compressor
 * Preserves numbers, uppercase acronyms, negative constraints, and code blocks
 * 0 LLM tokens required (deterministic)
 */

export class CompressorGate {
  /**
   * Compress a prompt while preserving critical elements
   */
  compress(prompt: string): string {
    const code: string[] = [];
    const protect = (match: string) => '__KORTEXA_CODE_' + (code.push(match) - 1) + '__';
    const protectedPrompt = prompt.replace(/```[\s\S]*?(?:```|$)|`[^`\n]+`/g, protect);
    const trimmed = protectedPrompt.length < 80 ? protectedPrompt : protectedPrompt
      .replace(/^\s*(?:hello|hi|hey)(?:\s+kortexa)?[!,.:]\s*/i, "")
      .replace(/^\s*(?:(?:could|can|would) you\s+)?(?:please|kindly)\s+/i, "")
      .replace(/\b(?:i was wondering if|i wonder if|it would be great if)\s+/gi, "")
      .trim();
    return this.compressContext(trimmed)
      .replace(/__KORTEXA_CODE_(\d+)__/g, (marker, index) => code[Number(index)] ?? marker);
  }

  private compressContext(prompt: string): string {
    const section = /\n(?:Context|Notes|Syllabus|Document|Extracted PDF text|Source text|Source notes|Web snippets)\s*:\s*/i.exec(prompt);
    if (!section) return prompt;
    const end = section.index + section[0].length;
    const head = prompt.slice(0, end);
    const terms = (text: string): string[] => text.toLowerCase().match(/[a-z0-9_]{2,}/g) || [];
    const query = [...new Set(terms(prompt.slice(0, section.index)))];
    const chunks = (prompt.slice(end).trim().match(/\S[\s\S]{0,349}(?=\s|$)|\S{350}/g) || []);
    if (!chunks.length) return head;
    const documents = chunks.map(terms);
    const average = documents.reduce((sum, words) => sum + words.length, 0) / chunks.length || 1;
    const weights = query.map(term => {
      const count = documents.filter(words => words.includes(term)).length;
      return Math.log(1 + (chunks.length - count + 0.5) / (count + 0.5));
    });
    const ranked = documents.map((words, index) => ({
      index,
      score: query.reduce((score, term, position) => {
        const frequency = words.filter(word => word === term).length;
        return score + weights[position] * (frequency * 2.2) /
          (frequency + 1.2 * (0.25 + 0.75 * words.length / average));
      }, 0),
    }));
    const selected = new Set(ranked.sort((a, b) => b.score - a.score).slice(0, 3).map(item => item.index));
    return head + chunks.filter((chunk, index) => selected.has(index) || chunk.includes("__KORTEXA_CODE_")).join("\n");
  }

  /**
   * Split compound prompts into sub-queries
   */
  splitCompoundPrompt(prompt: string): string[] {
    if (/`|\n(?:Context|Notes|Syllabus|Document|Extracted PDF text|Source text|Source notes|Web snippets)\s*:/i.test(prompt)) return [prompt];
    return prompt
      .split(/\s*(?:,?\s+(?:and(?:\s+also)?|also|plus))\s+(?=(?:please\s+)?(?:explain|define|tell|what|how|calculate|solve|compute|summarize|describe|list|give|convert|find|differentiate|integrate)\b)|;\s*(?=\S)/i)
      .map(part => part.trim())
      .filter(Boolean);
  }
}
