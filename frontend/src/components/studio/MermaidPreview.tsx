import { useEffect, useId, useState } from "react";

export default function MermaidPreview({ source, onSelect }: {
  source: string; onSelect?: (kind: "node" | "edge", id: string, label: string) => void;
}) {
  const diagramId = "mermaid-" + useId().replace(/[^\w-]/g, "");
  const [svg, setSvg] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    setError("");
    setSvg("");
    void import("mermaid").then(async ({ default: mermaid }) => {
      mermaid.initialize({ startOnLoad: false, securityLevel: "strict", maxTextSize: 40000, htmlLabels: false, theme: "dark" });
      const result = await mermaid.render(diagramId, source);
      if (!cancelled) setSvg(result.svg);
    }).catch(() => { if (!cancelled) setError("Mermaid could not render this source. Check the diagram syntax."); });
    return () => { cancelled = true; };
  }, [diagramId, source]);
  if (error) return <p role="alert">{error}</p>;
  return <div className="forge-mermaid" aria-label="Mermaid preview" data-selecting={Boolean(onSelect)} onClick={event => {
    if (!onSelect || !(event.target instanceof Element)) return;
    const node = event.target.closest("svg[id^='mermaid-'] g.node");
    if (node) {
      const id = node.getAttribute("data-id") ?? /^flowchart-(.+)-\d+$/.exec(node.id)?.[1];
      if (id) onSelect("node", id, node.querySelector(".label")?.textContent?.trim() ?? id);
      return;
    }
    const edge = event.target.closest("svg[id^='mermaid-'] g.edgeLabel, svg[id^='mermaid-'] path.flowchart-link");
    const id = edge?.getAttribute("data-id") ?? edge?.querySelector("[data-id]")?.getAttribute("data-id") ?? edge?.id;
    if (id) onSelect("edge", id, edge?.textContent?.trim() ?? id);
  }} dangerouslySetInnerHTML={{ __html: svg }} />;
}
