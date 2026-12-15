import type { ReactNode } from "react";
import { TypedAnswer } from "./agent/AgentUI";
import type { ComponentProps } from "react";
import type { OutputRenderer } from "./OutputRenderer";

/** `animate` is false when the text already appeared live while streaming. */
export function StreamingOutput({ output, blocks, onVerify, actions, animate = true }: {
  output: string; blocks: ComponentProps<typeof OutputRenderer>["blocks"]; actions?: ReactNode; onVerify?: (share?: boolean) => unknown; animate?: boolean;
}) {
  return <div className="response-reveal" aria-live="polite" aria-label="Kortexa response">
    <TypedAnswer output={output} blocks={blocks} actions={actions} onVerify={onVerify} animate={animate} />
  </div>;
}
