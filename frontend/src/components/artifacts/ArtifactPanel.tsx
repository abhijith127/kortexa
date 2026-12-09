import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { GhostButton, GlassPanel, Pill, PrimaryButton } from "../ui/Glass";
import { OutputRenderer } from "../OutputRenderer";
import { creationKinds, type Creation, type CreationKind, type VideoMode } from "./creations";
import { creationFile, cropImage, downloadCreation } from "./creationExport";
import type { CreationJob, useCreations } from "./useCreations";
import "./artifacts.css";

const icons = { image: "▧", deck: "▤", doc: "≡", video: "▶" };
export function CreationProgress({ job }: { job: CreationJob }) {
  return <details className="creation-progress" open>
    <summary>{icons[job.kind]} {job.title}</summary>
    <ol aria-live="polite">{job.steps.map((step, index) => <li key={index}>{index === job.steps.length - 1 ? "◌" : "✓"} {step}</li>)}</ol>
  </details>;
}

export function ArtifactPanel({ library, mode, session }: { library: ReturnType<typeof useCreations>; mode: "student" | "family"; session: string }) {
  const { selected, job, draft } = library;
  const [brief, setBrief] = useState("");
  const [videoMode, setVideoMode] = useState<VideoMode>("ai");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<CreationKind | "all">("all");
  const [showLibrary, setShowLibrary] = useState(false);
  const close = useRef<HTMLButtonElement>(null);
  const [compact, setCompact] = useState(() => matchMedia("(max-width: 1259px)").matches);
  useEffect(() => {
    const media = matchMedia("(max-width: 1259px)");
    const update = () => setCompact(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (!library.open) return;
    const previous = document.activeElement;
    close.current?.focus({ preventScroll: true });
    return () => { if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true }); };
  }, [library.open]);
  useEffect(() => {
    if (draft || selected || job) setShowLibrary(false);
  }, [draft, selected, job?.kind]);
  useEffect(() => {
    setBrief("");
    setVideoMode("ai");
  }, [draft]);
  useEffect(() => {
    if (!leaving) return;
    const timeout = window.setTimeout(() => { library.setOpen(false); setLeaving(false); }, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 300);
    return () => window.clearTimeout(timeout);
  }, [leaving, library.setOpen]);
  if (!library.open) return null;
  const filtered = library.items.filter(item => (filter === "all" || item.kind === filter) && `${item.title} ${item.prompt}`.toLowerCase().includes(query.toLowerCase()))
    .sort((a,b) => b.time - a.time);
  return createPortal(<GlassPanel as="aside" className="creation-panel" data-closing={leaving || undefined}
    role={compact ? "dialog" : undefined} aria-modal={compact || undefined} aria-label="My Creations" onKeyDown={event => {
      if (event.key === "Escape") { event.stopPropagation(); setLeaving(true); }
      if (compact && event.key === "Tab") {
        const controls = [...event.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),summary,video[controls]")].filter(el => el.getClientRects().length);
        const first = controls[0];
        const last = controls.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    }}>
    <header className="creation-header">
      <div><h2>{selected?.title ?? (draft ? `New ${creationKinds[draft]}` : "My Creations")}</h2>
        {selected && <small>{icons[selected.kind]} {[creationKinds[selected.kind], selected.provider, selected.model, selected.session, new Date(selected.time).toLocaleString()].filter(Boolean).join(" · ")}</small>}</div>
      <div><GhostButton onClick={() => { library.setDraft(undefined); setShowLibrary(true); }}>Library</GhostButton>
        <GhostButton ref={close} aria-label="Close creations" onClick={() => setLeaving(true)}>×</GhostButton></div>
    </header>
    {library.error && <p className="creation-error" role="alert">{library.error}</p>}
    {draft && !showLibrary && !job && <form className="creation-form" onSubmit={event => { event.preventDefault(); void library.generate(draft, brief, mode, session, undefined, videoMode); }}>
      <label>Describe your {creationKinds[draft].toLowerCase()}<textarea required maxLength={draft === "image" ? 2048 : 6000} value={brief} onChange={event => setBrief(event.target.value)} /></label>
      {draft === "video" && <>
        <label>Video type<select value={videoMode} onChange={event => setVideoMode(event.target.value === "explainer" ? "explainer" : "ai")}>
          <option value="ai">AI-generated clip</option>
          <option value="explainer">Animated explainer</option>
        </select></label>
        <small>{videoMode === "ai" ? "May take several minutes and use OpenRouter credits." : "Drafts a scene outline and renders animated text in this browser."}</small>
      </>}
      <PrimaryButton type="submit" disabled={Boolean(job) || !brief.trim()}>Generate</PrimaryButton>
    </form>}
    {job && !showLibrary && <div className="creation-generating">
      <div className="creation-skeleton" data-kind={job.kind} aria-hidden="true">
        {job.preview && <img src={job.preview} alt="" />}
        {!job.preview && job.kind === "doc" && <><span /><span /><span /></>}
      </div>
      <CreationProgress job={job} /><GhostButton onClick={library.cancel}>{job.kind === "video" && job.videoMode === "ai" ? "Stop waiting" : "Cancel generation"}</GhostButton>
    </div>}
    {selected && !job && !showLibrary && !draft && <ArtifactPreview key={selected.id} record={selected} versions={library.items.filter(item => item.family === selected.family).sort((a,b) => a.time - b.time)}
      onVersion={library.setSelected} onRevise={changes => library.revise(selected, changes)}
      onRegenerate={() => void library.generate(selected.kind, selected.kind === "image" ? `${selected.prompt}\nCreate a distinct visual variation of this brief.` : selected.prompt, mode, session, selected)} />}
    {(showLibrary || (!selected && !job && !draft)) && <div className="creation-library">
      <div className="creation-toolbar">{Object.keys(creationKinds).map(kind => <Pill key={kind} onClick={() => library.setDraft(kind as CreationKind)}>New {kind[0].toUpperCase() + kind.slice(1)}</Pill>)}</div>
      <label>Search creations<input type="search" value={query} onChange={event => setQuery(event.target.value)} /></label>
      <label>Filter<select value={filter} onChange={event => setFilter(event.target.value as typeof filter)}>
        <option value="all">All types</option>{Object.entries(creationKinds).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
      </select></label>
      {filtered.length ? <ul>{filtered.map(item => <li key={item.id}><GhostButton onClick={() => { library.setSelected(item); setShowLibrary(false); }}>{icons[item.kind]} {item.title}</GhostButton></li>)}</ul>
        : <p>No creations match this view.</p>}
    </div>}
  </GlassPanel>, document.body);
}

function ArtifactPreview({ record, versions, onVersion, onRegenerate, onRevise }: {
  record: Creation; versions: Creation[]; onVersion: (creation: Creation) => void; onRegenerate: () => void;
  onRevise: (changes: Partial<Pick<Creation, "slides" | "markdown">>) => Promise<void>;
}) {
  const [url, setUrl] = useState("");
  const [zoom, setZoom] = useState(1);
  const [ratio, setRatio] = useState("original");
  const [slide, setSlide] = useState(0);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!record.media) return;
    const next = URL.createObjectURL(record.media);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [record.media]);

  async function exportFile(format?: "word" | "markdown", share = false) {
    try {
      const file = await creationFile(record, format);
      if (share && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: record.title });
      else {
        downloadCreation(file);
        if (share) setMessage("Downloaded a copy you can share.");
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setMessage("Could not export this creation.");
    }
  }

  const pages = record.slides ?? [];
  const current = pages[slide];
  return <div className="creation-preview">
    <div className="creation-toolbar">
      <GhostButton onClick={() => void exportFile(undefined, true)}>Share</GhostButton>
      <GhostButton onClick={() => void exportFile()}>{record.kind === "deck" ? "Download PPTX" : record.kind === "doc" ? "Download Word" : "Download"}</GhostButton>
      <GhostButton onClick={onRegenerate}>{record.kind === "image" ? "Regenerate variation" : "Regenerate"}</GhostButton>
      {versions.length > 1 && <label>Version <select value={record.id} onChange={event => {
        const version = versions.find(item => item.id === event.target.value);
        if (version) onVersion(version);
      }}>{versions.map((item, index) => <option key={item.id} value={item.id}>v{index + 1}</option>)}</select></label>}
    </div>
    {message && <p role="status">{message}</p>}
    {record.kind === "image" && <>
      {record.media && <GhostButton onClick={() => {
        if (record.media) void cropImage(record.media, ratio, zoom).then(downloadCreation).catch(() => setMessage("Could not export this crop."));
      }}>Download crop</GhostButton>}
      <div className="creation-toolbar"><label>Zoom <input type="range" min="1" max="3" step=".1" value={zoom} onChange={event => setZoom(Number(event.target.value))} /></label>
        <label>Crop preview <select value={ratio} onChange={event => setRatio(event.target.value)}><option value="original">Original</option><option value="1 / 1">Square</option><option value="16 / 9">Wide</option><option value="4 / 5">Portrait</option></select></label></div>
      <div className="creation-image" style={{ aspectRatio: ratio === "original" ? "auto" : ratio }}>
        {url && <img src={url} alt={record.title} style={{ transform: `scale(${zoom})`, objectFit: ratio === "original" ? "contain" : "cover" }} />}
      </div>
    </>}
    {record.kind === "video" && url && <video className="creation-video" src={url} controls playsInline preload="metadata" aria-label={record.title} />}
    {record.kind === "doc" && <div className="creation-document" data-print-content>
      <div className="creation-toolbar"><GhostButton onClick={() => void exportFile("markdown")}>Download Markdown</GhostButton>
        <GhostButton onClick={() => window.print()}>Save as PDF</GhostButton></div>
      <OutputRenderer output={record.markdown ?? ""} />
    </div>}
    {record.kind === "deck" && current && <>
      <div className="creation-toolbar">
        <GhostButton disabled={slide === 0} onClick={() => { setEditing(false); setSlide(value => value - 1); }}>Previous</GhostButton>
        <span>{slide + 1} / {pages.length}</span>
        <GhostButton disabled={slide === pages.length - 1} onClick={() => { setEditing(false); setSlide(value => value + 1); }}>Next</GhostButton>
        <GhostButton onClick={() => { setTitle(current.title); setBody(current.bullets.join("\n")); setEditing(true); }}>Edit this slide</GhostButton>
        <GhostButton onClick={() => window.print()}>Save as PDF</GhostButton>
      </div>
      {editing ? <form className="creation-form" onSubmit={event => {
        event.preventDefault();
        void onRevise({ slides: pages.map((page, index) => index === slide ? { title: title.trim(), bullets: body.split("\n").map(line => line.trim()).filter(Boolean) } : page) });
      }}>
        <label>Slide title<input required maxLength={120} value={title} onChange={event => setTitle(event.target.value)} /></label>
        <label>One bullet per line<textarea maxLength={1500} value={body} onChange={event => setBody(event.target.value)} /></label>
        <PrimaryButton type="submit" disabled={!title.trim() || !body.trim()}>Save new version</PrimaryButton>
      </form> : <article className="creation-slide"><h3>{current.title}</h3><ul>{current.bullets.map((item, index) => <li key={index}>{item}</li>)}</ul></article>}
      <div className="creation-thumbnails" aria-label="Slide thumbnails">{pages.map((page, index) => <GhostButton key={index} aria-pressed={slide === index} onClick={() => { setEditing(false); setSlide(index); }}>
        <small>{index + 1}</small>{page.title}</GhostButton>)}</div>
      <div className="creation-print" data-print-content>{pages.map((page, index) => <article key={index} className="creation-slide">
        <h3>{page.title}</h3><ul>{page.bullets.map((line, lineIndex) => <li key={lineIndex}>{line}</li>)}</ul>
      </article>)}</div>
    </>}
  </div>;
}
