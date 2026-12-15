import { parseAnswerBlocks } from "../lib/answerBlocks";
import { CopyButton } from "./ui/craft";
import type { CSSProperties, ReactNode } from "react";
import { kortiEvent } from "./ui/kortiEvents";
import { AnswerCard, GhostButton } from "./ui/Glass";
import { LiquidGlassSlider, LiquidGlassToggle } from "./ui/LiquidGlassSlider";
/**
 * Output Renderer Component - Clean Super LLM response rendering
 * Redesigned for Claude × Gemini × Copilot × Grok inspired workspace
 */

import { useState } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";

interface PipeBlock {
  type: "AIM" | "ALGO" | "CODE" | "VIVA" | "SLIDE" | "DEF" | "RULE" | "EX";
  content: string;
}

interface OutputRendererProps {
  output: string;
  blocks?: PipeBlock[];
  onVerify?: (share?: boolean) => unknown;
  actions?: ReactNode;
  reveal?: boolean;
}

export function OutputRenderer({ output, blocks = [], onVerify, actions, reveal }: OutputRendererProps) {
  const sequence = reveal ? { index: 0 } : undefined;
  const [verified, setVerified] = useState(false);
  const [share, setShare] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState("");

  const normalizedBlocks = parseAnswerBlocks(output);
  const parsedBlocks: PipeBlock[] = normalizedBlocks.length ? normalizedBlocks : blocks;


  // Verify and cache
  const handleVerify = async () => {
    if (!onVerify || verifying || verified) return;
    setVerifying(true);
    setVerifyError("");
    try {
      await onVerify(share);
      setVerified(true);
      kortiEvent("reaction", "success");
    } catch (error) {
      console.error("Cache verification failed:", error);
      setVerifyError(error instanceof Error ? error.message : "Could not verify this response.");
    } finally {
      setVerifying(false);
    }
  };

  // Get output type color
  const getOutputTypeClasses = (type: PipeBlock["type"]) => {
    const colors = {
      AIM: "text-blue-400 bg-blue-500/10 border-blue-500/20",
      ALGO: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
      CODE: "text-indigo-400 bg-indigo-500/10 border-indigo-500/20",
      VIVA: "text-pink-400 bg-pink-500/10 border-pink-500/20",
      SLIDE: "text-amber-400 bg-amber-500/10 border-amber-500/20",
      DEF: "text-cyan-300 bg-cyan-500/10 border-cyan-500/20",
      RULE: "text-violet-300 bg-violet-500/10 border-violet-500/20",
      EX: "text-teal-300 bg-teal-500/10 border-teal-500/20",
    };
    return colors[type];
  };

  // Render a single block
  const renderBlock = (block: PipeBlock, index: number) => {
    const typeClasses = getOutputTypeClasses(block.type);
    const iconPaths: Record<PipeBlock["type"], string> = {
      AIM: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z",
      ALGO: "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01",
      CODE: "m8 8-4 4 4 4m8-8 4 4-4 4",
      VIVA: "M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0",
      SLIDE: "M4 4h16v12H4zM8 20h8m-4-4v4",
      DEF: "M5 4.5A2.5 2.5 0 0 1 7.5 2H20v17H7.5A2.5 2.5 0 0 0 5 21.5zm0 0v17",
      RULE: "M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z",
      EX: "M10 3h4v3a2 2 0 1 0 4 0V3h3v7h-3a2 2 0 1 0 0 4h3v7h-7v-3a2 2 0 1 0-4 0v3H3v-7h3a2 2 0 1 0 0-4H3V3h7z",
    };
    const icons = Object.fromEntries(Object.entries(iconPaths).map(([key, d]) => [key,
      <svg key={key} viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>])) as Record<PipeBlock["type"], JSX.Element>;
    const titles: Record<PipeBlock["type"], string> = {
      AIM: "Answer",
      ALGO: "Steps",
      CODE: "Code",
      VIVA: "Viva Practice",
      SLIDE: "Slides",
      DEF: "Definition",
      RULE: "Key Rule / Constraint",
      EX: "Worked Example",
    };

    return (
      <AnswerCard
        key={index}
        className={`output-card ${typeClasses}`}
      >
        <div className="output-card-header">
          <h3 className="output-card-title">
            <span className="output-icon">{icons[block.type]}</span>
            {titles[block.type]}
          </h3>
          {block.type === "CODE" && (
            <CopyButton text={block.content} label="Copy code" className="copy-button" />
          )}
        </div>

        {/* Rich content rendering based on type */}
        {block.type === "AIM" && (
          <div className="output-content prose">
            {renderAIMContent(block.content, sequence)}
          </div>
        )}

        {block.type === "ALGO" && (
          <div className="output-code">
            {renderAlgoContent(block.content)}
          </div>
        )}

        {block.type === "CODE" && (
          <CodeBlock
            code={block.content}
            language={detectLanguage(block.content)}
            onVerify={handleVerify}
            verified={verified}
          />
        )}

        {block.type === "VIVA" && (
          <FlashcardDeck key={block.content} content={block.content} />
        )}

        {block.type === "SLIDE" && (
          <div className="output-slide">
            {renderSlideContent(block.content)}
          </div>
        )}

        {(block.type === "DEF" || block.type === "RULE" || block.type === "EX") && (
          <div className={`output-content prose output-study-card output-study-card-${block.type.toLowerCase()}`}>
            {renderAIMContent(block.content, sequence)}
          </div>
        )}
      </AnswerCard>
    );
  };

  // Show raw output if no blocks
  if (parsedBlocks.length === 0) {
    return (
      <AnswerCard className="output-card">
        {!actions && <div className="output-actions">
          <CopyButton text={output} className="copy-button" />
        </div>}
        <div className="output-content answer-markdown">{renderAIMContent(output, sequence)}</div>
        {(onVerify || actions) && (
          <AnswerActions actions={actions} canVerify={Boolean(onVerify)} share={share} onShareChange={setShare}
            verified={verified}
            verifying={verifying}
            error={verifyError}
            onClick={handleVerify}
          />
        )}
      </AnswerCard>
    );
  }

  return (
    <div className="output-container">
      {parsedBlocks.map(renderBlock)}

      {/* Verify button for overall response */}
      {(onVerify || actions) && (
        <AnswerActions actions={actions} canVerify={Boolean(onVerify)} share={share} onShareChange={setShare}
          verified={verified}
          verifying={verifying}
          error={verifyError}
          onClick={handleVerify}
        />
      )}
    </div>
  );
}

interface VerifyButtonProps {
  share: boolean;
  onShareChange: (share: boolean) => void;
  verified: boolean;
  verifying: boolean;
  error: string;
  onClick: () => void;
}

function AnswerActions({ share, onShareChange, verified, verifying, error, onClick, actions, canVerify }: VerifyButtonProps & { actions?: ReactNode; canVerify: boolean }) {
  return (
    <div className="verify-action">
      {canVerify && !verified && <div><label className="glass-switch"><input type="checkbox" role="switch" checked={share} disabled={verifying} onChange={event => onShareChange(event.currentTarget.checked)} /><span aria-hidden="true" />Share this answer if it is eligible</label></div>}
      {canVerify && <GhostButton
        onClick={onClick}
        disabled={verified}
        loading={verifying}
        data-success={verified || undefined}
        className={`verify-button ${verified ? "verified" : ""}`}
      >
        {verifying ? "Verifying..." : verified ? "✅ Verified & Cached" : "👍 Verify & Cache"}
      </GhostButton>}
      {actions}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}

// Helper functions

type RevealSequence = { index: number };

function renderAIMContent(content: string, sequence?: RevealSequence): JSX.Element {
  const lines = content.split("\n");
  const result: ReactNode[] = [];
  const cells = (line: string) => line.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map(cell => cell.trim().replace(/\\\|/g, "|"));
  const list = /^\s*(?:([-*+])|(\d+)[.)])\s+(.+)$/;
  const tableRule = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/;
  const fence = /^\s*(`{3,}|~{3,})\s*([\w+-]*)\s*$/;
  const render = (line: string) => renderLine(line, sequence);

  for (let index = 0; index < lines.length;) {
    const key = index;
    const line = lines[index++];
    if (!line.trim()) continue;
    const fenced = fence.exec(line);
    if (fenced) {
      const code: string[] = [];
      while (index < lines.length && !lines[index].trim().startsWith(fenced[1])) code.push(lines[index++]);
      if (index < lines.length) index++;
      result.push(<CodeFence key={key} code={code.join("\n")} language={fenced[2]} />);
    } else if (line.includes("|") && tableRule.test(lines[index] ?? "")) {
      index++;
      const headers = cells(line);
      const rows: string[][] = [];
      while (lines[index]?.includes("|") && lines[index].trim()) rows.push(cells(lines[index++]));
      result.push(<div className="answer-table-scroll" key={key}><table><thead><tr>{headers.map((cell, i) => <th key={i} scope="col">{render(cell)}</th>)}</tr></thead>
        <tbody>{rows.map((row, i) => <tr key={i}>{headers.map((_, j) => <td key={j}>{render(row[j] ?? "")}</td>)}</tr>)}</tbody></table></div>);
    } else if (list.test(line)) {
      const first = list.exec(line)!;
      const ordered = Boolean(first[2]);
      const items = [first[3]];
      let next = list.exec(lines[index] ?? "");
      while (next && Boolean(next[2]) === ordered) {
        items.push(next[3]);
        next = list.exec(lines[++index] ?? "");
      }
      const children = items.map((item, i) => <li key={i}>{render(item)}</li>);
      result.push(ordered ? <ol key={key} start={Number(first[2])}>{children}</ol> : <ul key={key}>{children}</ul>);
    } else if (/^\s*#{1,6}\s/.test(line)) {
      result.push(<h4 key={key}>{render(line.replace(/^\s*#{1,6}\s+/, ""))}</h4>);
    } else if (!line.includes("`") && ((line.match(/\|/g)?.length ?? 0) >= 2 || /\S\s+\|\s+\S/.test(line))) {
      result.push(<ul key={key} className="answer-delimited">{cells(line).filter(Boolean).map((item, i) => <li key={i}>{render(item)}</li>)}</ul>);
    } else {
      result.push(<p key={key} className="output-paragraph">{render(line)}</p>);
    }
  }
  return <>{result}</>;
}

function CodeFence({ code, language }: { code: string; language: string }) {
  return <div className="output-code-wrap">
    <div className="output-code-bar"><span>{language || "code"}</span><CopyButton text={code} label="Copy code" className="copy-button" /></div>
    <pre className="output-code-block"><code>{code}</code></pre>
  </div>;
}

function renderLine(line: string, sequence?: RevealSequence): JSX.Element {
  const pieces = line.split(/(`[^`]+`|\$\$[^$]+\$\$|\\\([\s\S]+?\\\)|\$[^$]+\$)/g);
  return <>{pieces.map((piece, index) => {
    const display = piece.startsWith("$$") && piece.endsWith("$$");
    const latex = display || (piece.startsWith("\\(") && piece.endsWith("\\)"))
      ? piece.slice(2, -2)
      : piece.length > 2 && piece.startsWith("$") && piece.endsWith("$") && /[a-z\\^_=]/i.test(piece)
        ? piece.slice(1, -1) : null;
    return latex === null
      ? <span key={index}>{renderLineText(piece, sequence)}</span>
      : <span key={index} dangerouslySetInnerHTML={{ __html: katex.renderToString(latex, { displayMode: display, throwOnError: false, trust: false, maxExpand: 100 }) }} />;
  })}</>;
}

function renderLineText(line: string, sequence?: RevealSequence): JSX.Element {
  // Escape source text before adding the small, supported formatting subset.
  const escaped = line
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
  // Links: only [text](https://…) — the URL is already escaped, kept out of the formatting passes below.
  const links: string[] = [];
  const linked = escaped.replace(/\[([^\]]{1,200})\]\((https:\/\/[^\s)]{1,500})\)/g, (_, text: string, url: string) => {
    links.push(`<a href="${url}" target="_blank" rel="noopener noreferrer">${text}</a>`);
    return `\u0000${links.length - 1}\u0000`;
  });
  const html = linked
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/__(.+?)__/g, "<u>$1</u>")
    .replace(/\*\*/g, "")
    .replace(/\u0000(\d+)\u0000/g, (_, index: string) => links[Number(index)] ?? "");

  return <span dangerouslySetInnerHTML={{ __html: sequence
    ? html.split(/(<a [^>]*>|<\/?(?:strong|em|code|u|a)>)/g).map((part, index) => index % 2
      ? part : part.replace(/\S+/g, word => `<span class="glass-reveal-word" style="--word-index:${Math.min(sequence.index++, 100)}">${word}</span>`)).join("")
    : html }} />;
}

function renderAlgoContent(content: string): JSX.Element {
  const lines = content.split("\n").filter(line => line.trim());
  const numbered = lines.filter(line => /^\s*\d+[.)]\s/.test(line));
  if (lines.length && numbered.length >= Math.ceil(lines.length * .6)) {
    // Numbered steps: render as an ordered list with inline maths support.
    const steps: string[] = [];
    for (const line of lines) {
      if (/^\s*\d+[.)]\s/.test(line)) steps.push(line.replace(/^\s*\d+[.)]\s+/, ""));
      else if (steps.length) steps[steps.length - 1] += `\n${line}`;
    }
    return <ol className="answer-steps">{steps.map((step, index) => <li key={index} style={{ "--i": index } as CSSProperties}><div className="answer-step-body">{renderAIMContent(step)}</div></li>)}</ol>;
  }
  return <pre className="output-code-block">{content.split("\n").map((line, index) => <span key={index}>{index > 0 && "\n"}{renderLine(line)}</span>)}</pre>;
}

interface Flashcard {
  question: string;
  answer: string;
}

function FlashcardDeck({ content }: { content: string }) {
  const cards = parseFlashcards(content);
  const [activeCard, setActiveCard] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [ratings, setRatings] = useState<Array<"again" | "remembered" | null>>(
    () => cards.map(() => null),
  );
  const card = cards[activeCard];

  return (
    <div className="flashcard-deck">
      <div className="flashcard-toolbar">
        <span className="flashcard-index">
          Card {activeCard + 1} of {cards.length}
        </span>
        <span className="flashcard-ratings">
          Again: {ratings.filter(r => r === "again").length} · Remembered: {ratings.filter(r => r === "remembered").length}
        </span>
      </div>
      <LiquidGlassSlider label="Card face" value={flipped} onChange={setFlipped}
        options={[{ value: false, label: "Question" }, { value: true, label: "Answer" }]} />
      <div className={`flashcard ${flipped ? "flipped" : ""}`} aria-live="polite">
        <span className="flashcard-content">{flipped ? card.answer : card.question}</span>
      </div>
      <div className="flashcard-controls">
        <LiquidGlassSlider<"unrated" | "again" | "remembered"> label="Rate this card" value={ratings[activeCard] ?? "unrated"}
          options={[{ value: "unrated", label: "Unrated" }, { value: "again", label: "Again" }, { value: "remembered", label: "Got it" }]}
          onChange={value => setRatings(current => current.map((rating, index) => index === activeCard ? value === "unrated" ? null : value : rating))} />
        <div className="flashcard-navigation">
          <button
            type="button"
            className="navigation-button"
            disabled={activeCard === 0}
            onClick={() => {
              setActiveCard(index => index - 1);
              setFlipped(false);
            }}
          >
            Previous
          </button>
          <button
            type="button"
            className="navigation-button"
            disabled={activeCard === cards.length - 1}
            onClick={() => {
              setActiveCard(index => index + 1);
              setFlipped(false);
            }}
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}

function parseFlashcards(content: string): Flashcard[] {
  const cards: Flashcard[] = [];

  for (const rawLine of content.split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;

    const answerMatch = line.match(/^(?:A|Answer)\s*\d*[:.)-]\s*(.+)$/i);
    if (answerMatch && cards.length > 0) {
      cards[cards.length - 1].answer = answerMatch[1];
      continue;
    }

    const questionMatch = line.match(/^(?:Q|Question)\s*\d*[:.)-]\s*(.+)$/i);
    cards.push({
      question: questionMatch ? questionMatch[1] : line,
      answer: "No separate answer was included. Try recalling the response before moving on.",
    });
  }

  return cards.length > 0
    ? cards
    : [{ question: content, answer: "No separate answer was included in this response." }];
}

function renderSlideContent(content: string): JSX.Element {
  // Parse slide configuration
  try {
    const slideData = JSON.parse(content);
    return (
      <div className="slide-content">
        <h3 className="slide-title">{slideData.title || "Slide"}</h3>
        {slideData.points && (
          <ul className="slide-points">
            {(Array.isArray(slideData.points) ? slideData.points : [slideData.points]).map((point: string, i: number) => (
              <li key={i}>{point}</li>
            ))}
          </ul>
        )}
      </div>
    );
  } catch {
    return <pre className="output-code-block">{content}</pre>;
  }
}

function detectLanguage(code: string): string {
  if (code.includes("function") || code.includes("=>") || code.includes("const ")) {
    return "javascript";
  }
  if (code.includes("def ") || code.includes("import ") || code.includes(":") && !code.includes("{")) {
    return "python";
  }
  if (code.includes("public class") || code.includes("System.out")) {
    return "java";
  }
  if (code.includes("SELECT") || code.includes("INSERT") || code.includes("CREATE TABLE")) {
    return "sql";
  }
  if (code.match(/^\s*[-+]?\d*\.?\d+\s*[-+*/]\s*[-+]?\d*\.?\d+/)) {
    return "math";
  }
  return "text";
}

interface CodeBlockProps {
  code: string;
  language: string;
  onVerify: () => void;
  verified: boolean;
}

function CodeBlock({ code, language, onVerify, verified }: CodeBlockProps) {
  return (
    <div className="code-block-container">
      <pre className="code-block">
        <code className={`language-${language}`}>{code}</code>
      </pre>
      <button
        onClick={onVerify}
        className={`cache-button ${verified ? "cached" : ""}`}
        aria-label={verified ? "Response cached" : "Verify and cache response"}
      >
        {verified ? "✅ Cached" : "Cache"}
      </button>
    </div>
  );
}
