import { GhostButton } from "../ui/Glass";

export function ForgeDiff({ before, after, path, onReject, disabled, accepted, onAccept }: {
  before: string; after: string; path: string; accepted: readonly string[]; onAccept: (id: string) => void; onReject: (next: string) => void; disabled: boolean;
}) {
  const oldLines = before.split("\n");
  const newLines = after.split("\n");
  const regions: { old: number; next: number; removed: string[]; added: string[]; common: string[] }[] = [];
  let old = 0;
  let next = 0;
  while (old < oldLines.length || next < newLines.length) {
    const start = { old, next };
    if (old < oldLines.length && next < newLines.length && oldLines[old] === newLines[next]) {
      const common: string[] = [];
      while (old < oldLines.length && next < newLines.length && oldLines[old] === newLines[next]) {
        common.push(oldLines[old++]);
        next++;
      }
      regions.push({ ...start, common, removed: [], added: [] });
      continue;
    }
    let match: [number, number] | undefined;
    for (let delta = 1; delta <= 48 && !match; delta++) {
      for (let shift = 0; shift <= delta; shift++) {
        const left = old + shift;
        const right = next + delta - shift;
        if (left < oldLines.length && right < newLines.length && oldLines[left] === newLines[right]) {
          match = [left, right];
          break;
        }
      }
    }
    const [left, right] = match ?? [oldLines.length, newLines.length];
    regions.push({ ...start, common: [], removed: oldLines.slice(old, left), added: newLines.slice(next, right) });
    old = left;
    next = right;
  }
  return <section className="forge-inline-diff" aria-label={`Patch for ${path}`}>
    <strong>{path}</strong>
    {regions.map((region, index) => {
      if (region.common.length) return <details key={index}><summary>{region.common.length} unchanged lines</summary>
        {region.common.map((line, i) => <code key={i}>{region.old + i + 1}  {line}</code>)}
      </details>;
      const identity = JSON.stringify([path, region.old, region.removed, region.added]);
      const approved = accepted.includes(identity);
      return <section key={identity} className="forge-diff-hunk">
        <div className="forge-command-actions">
          <strong>Hunk {index + 1}</strong>
          <GhostButton disabled={disabled || approved} onClick={() => onAccept(identity)}>{approved ? "Accepted" : "Accept hunk"}</GhostButton>
          <GhostButton disabled={disabled || approved} onClick={() => {
            onReject([
              ...newLines.slice(0, region.next),
              ...region.removed,
              ...newLines.slice(region.next + region.added.length),
            ].join("\n"));
          }}>Reject hunk</GhostButton>
        </div>
        {region.removed.map((line, i) => <code key={`removed-${i}`} data-line="remove">{region.old + i + 1} − {line}</code>)}
        {region.added.map((line, i) => <code key={`added-${i}`} data-line="add">{region.next + i + 1} + {line}</code>)}
      </section>;
    })}
  </section>;
}
