import { useMemo, useState } from "react";

type DiffType = "same" | "added" | "removed";

interface DiffRow {
  type: DiffType;
  left: string | null;
  right: string | null;
  leftNumber: number | null;
  rightNumber: number | null;
}

interface DiffResult {
  rows: DiffRow[];
  error: string;
}

const MAX_DIFF_CELLS = 500_000;

function createDiff(leftText: string, rightText: string): DiffResult {
  const leftLines = leftText ? leftText.replace(/\r\n/g, "\n").split("\n") : [];
  const rightLines = rightText ? rightText.replace(/\r\n/g, "\n").split("\n") : [];
  const columns = rightLines.length + 1;
  const cells = (leftLines.length + 1) * columns;
  if (cells > MAX_DIFF_CELLS) {
    return { rows: [], error: "This comparison is too large for line-by-line diffing. Try inputs with fewer lines." };
  }

  const table = new Uint32Array(cells);
  for (let left = leftLines.length - 1; left >= 0; left -= 1) {
    for (let right = rightLines.length - 1; right >= 0; right -= 1) {
      const index = left * columns + right;
      table[index] = leftLines[left] === rightLines[right]
        ? table[(left + 1) * columns + right + 1] + 1
        : Math.max(table[(left + 1) * columns + right], table[index + 1]);
    }
  }

  const rows: DiffRow[] = [];
  let left = 0;
  let right = 0;
  while (left < leftLines.length || right < rightLines.length) {
    if (left < leftLines.length && right < rightLines.length && leftLines[left] === rightLines[right]) {
      rows.push({ type: "same", left: leftLines[left], right: rightLines[right], leftNumber: left + 1, rightNumber: right + 1 });
      left += 1;
      right += 1;
    } else if (
      left < leftLines.length &&
      (right >= rightLines.length || table[(left + 1) * columns + right] >= table[left * columns + right + 1])
    ) {
      rows.push({ type: "removed", left: leftLines[left], right: null, leftNumber: left + 1, rightNumber: null });
      left += 1;
    } else {
      rows.push({ type: "added", left: null, right: rightLines[right], leftNumber: null, rightNumber: right + 1 });
      right += 1;
    }
  }
  return { rows, error: "" };
}

export function TextCompare({ onClose }: { onClose: () => void }) {
  const [leftText, setLeftText] = useState("");
  const [rightText, setRightText] = useState("");
  const diff = useMemo(() => createDiff(leftText, rightText), [leftText, rightText]);
  const added = diff.rows.filter(row => row.type === "added").length;
  const removed = diff.rows.filter(row => row.type === "removed").length;

  return (
    <div className="text-compare-backdrop" onMouseDown={event => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="text-compare-panel" role="dialog" aria-modal="true" aria-labelledby="text-compare-title">
        <header className="text-compare-header">
          <div>
            <span className="eyebrow">STUDY &amp; PRODUCTIVITY</span>
            <h2 id="text-compare-title">Text Compare</h2>
            <p>Compare two versions locally with a line-by-line diff.</p>
          </div>
          <button type="button" className="profile-close" onClick={onClose} aria-label="Close Text Compare">×</button>
        </header>
        <div className="text-compare-content">
          <div className="text-compare-inputs">
            <label><span>Original text</span><textarea value={leftText} onChange={event => setLeftText(event.target.value)} placeholder="Paste the original version…" /></label>
            <label><span>Changed text</span><textarea value={rightText} onChange={event => setRightText(event.target.value)} placeholder="Paste the updated version…" /></label>
          </div>
          {diff.error ? (
            <p className="text-compare-error" role="alert">{diff.error}</p>
          ) : (
            <section className="text-compare-result" aria-label="Text differences">
              <div className="text-compare-summary">
                <strong>{added} added</strong><strong>{removed} removed</strong>
              </div>
              {diff.rows.length === 0 ? (
                <p className="text-compare-empty">Enter text in both panes to see the differences.</p>
              ) : (
                <div className="text-compare-table-wrap">
                  <table className="text-compare-table">
                    <thead><tr><th colSpan={2}>Original</th><th colSpan={2}>Changed</th></tr></thead>
                    <tbody>
                      {diff.rows.map((row, index) => (
                        <tr key={`${row.type}-${index}`} className={`diff-${row.type}`}>
                          <td className="diff-number">{row.leftNumber ?? ""}</td>
                          <td className="diff-text">{row.left ?? ""}</td>
                          <td className="diff-number">{row.rightNumber ?? ""}</td>
                          <td className="diff-text">{row.right ?? ""}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
          <p className="text-compare-note">Inputs are processed only in this browser. Large comparisons are limited to keep the page responsive.</p>
        </div>
      </section>
    </div>
  );
}
