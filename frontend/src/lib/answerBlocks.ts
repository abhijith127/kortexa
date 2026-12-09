const marker = /^\s*(?:[-*]\s+)?(?:\*\*)?(AIM|ALGO|CODE|VIVA|SLIDE|DEF|RULE|EX)\|\s?(.*)$/;
export type AnswerBlock = { type: "AIM" | "ALGO" | "CODE" | "VIVA" | "SLIDE" | "DEF" | "RULE" | "EX"; content: string };

export function parseAnswerBlocks(output: string): AnswerBlock[] {
  const blocks: AnswerBlock[] = [];
  let active: AnswerBlock | undefined;
  let fence = "";
  let preamble = "";
  for (const line of output.split("\n")) {
    const delimiter = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    const match = !fence && !/^(?:\s*\|?\s*(?:AIM|ALGO|CODE|VIVA|SLIDE|DEF|RULE|EX)\s*\|){2,}\s*(?:[A-Z]+)?\s*$/i.test(line)
      ? marker.exec(line) : null;
    if (match) {
      if (!blocks.length && preamble.trim()) blocks.push({ type: "AIM", content: preamble.trim() });
      active = { type: match[1] as AnswerBlock["type"], content: /^\s*(?:[-*]\s+)?\*\*/.test(line) ? match[2].replace(/\*\*$/, "") : match[2] };
      blocks.push(active);
    } else if (active) active.content += `\n${line}`;
    else preamble += `\n${line}`;
    if (delimiter && (!fence || fence[0] === delimiter[0])) fence = fence ? "" : delimiter;
  }
  return blocks;
}
