import type { ReactNode } from "react";
import { OutputRenderer } from "./OutputRenderer";

type PipeBlock = { type: "AIM" | "ALGO" | "CODE" | "VIVA" | "SLIDE" | "DEF" | "RULE" | "EX"; content: string };

export function StreamingOutput({ output, blocks, onVerify, actions }: { output: string; blocks: PipeBlock[]; actions?: ReactNode; onVerify?: (share?: boolean) => unknown }) {
  return <div className="response-reveal" aria-live="polite" aria-label="Kortexa response">
    <OutputRenderer output={output} blocks={blocks} onVerify={onVerify} actions={actions} reveal />
  </div>;
}
