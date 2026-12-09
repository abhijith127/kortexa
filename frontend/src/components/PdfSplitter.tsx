import { useState } from "react";
import { PDFDocument } from "pdf-lib";

interface PdfSplitterProps {
  onClose: () => void;
}

function parsePageRanges(value: string, pageCount: number): number[] {
  const trimmed = value.trim();
  if (!trimmed) throw new Error("Enter pages or ranges, for example 1-3, 5.");
  const pages = new Set<number>();
  for (const part of trimmed.split(",")) {
    const range = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!range) throw new Error(`Invalid page range "${part.trim()}". Use numbers such as 1, 3-5.`);
    const start = Number(range[1]);
    const end = Number(range[2] ?? range[1]);
    if (start < 1 || end < start || end > pageCount) {
      throw new Error(`Page range "${part.trim()}" is outside this PDF. Choose pages from 1 to ${pageCount}.`);
    }
    for (let page = start; page <= end; page += 1) {
      if (pages.has(page)) throw new Error(`Page ${page} is included more than once.`);
      pages.add(page);
    }
  }
  return [...pages].map(page => page - 1);
}

export function PdfSplitter({ onClose }: PdfSplitterProps) {
  const [file, setFile] = useState<File | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [ranges, setRanges] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  const selectFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = event.currentTarget.files?.[0] ?? null;
    event.currentTarget.value = "";
    setFile(null);
    setPageCount(null);
    setRanges("");
    setError("");
    setStatus("");
    if (!selected) return;
    if (selected.type !== "application/pdf" && !/\.pdf$/i.test(selected.name)) {
      setError("Choose a PDF file.");
      return;
    }
    if (selected.size > 50 * 1024 * 1024) {
      setError("The PDF must be 50 MB or smaller.");
      return;
    }
    try {
      const source = await PDFDocument.load(await selected.arrayBuffer());
      const count = source.getPageCount();
      if (count < 1) throw new Error("This PDF has no pages.");
      setFile(selected);
      setPageCount(count);
      setStatus(`Loaded ${count} page${count === 1 ? "" : "s"}.`);
    } catch (loadError) {
      console.error("Could not inspect PDF:", loadError);
      setError(loadError instanceof Error ? loadError.message : "Could not read this PDF. Check that it is valid and not encrypted.");
    }
  };

  const splitPdf = async () => {
    if (!file || pageCount === null || isProcessing) return;
    setIsProcessing(true);
    setError("");
    setStatus("Extracting selected pages locally…");
    try {
      const pageIndices = parsePageRanges(ranges, pageCount);
      const source = await PDFDocument.load(await file.arrayBuffer());
      const result = await PDFDocument.create();
      const pages = await result.copyPages(source, pageIndices);
      pages.forEach(page => result.addPage(page));
      const bytes = await result.save();
      const buffer = new ArrayBuffer(bytes.byteLength);
      new Uint8Array(buffer).set(bytes);
      const url = URL.createObjectURL(new Blob([buffer], { type: "application/pdf" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `${file.name.replace(/\.pdf$/i, "")}-pages.pdf`;
      document.body.appendChild(link);
      link.click();
      window.setTimeout(() => {
        URL.revokeObjectURL(url);
        link.remove();
      }, 1000);
      setStatus(`Extracted ${pages.length} page${pages.length === 1 ? "" : "s"}. Download started.`);
    } catch (splitError) {
      console.error("PDF split failed:", splitError);
      setError(splitError instanceof Error ? splitError.message : "Could not extract those pages.");
      setStatus("");
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="pdf-splitter-backdrop" onMouseDown={event => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="pdf-splitter-panel" role="dialog" aria-modal="true" aria-labelledby="pdf-splitter-title">
        <header className="pdf-splitter-header">
          <div>
            <span className="eyebrow">STUDY &amp; PRODUCTIVITY</span>
            <h2 id="pdf-splitter-title">PDF Splitter</h2>
            <p>Extract selected pages into a new PDF. Files stay on your device.</p>
          </div>
          <button type="button" className="profile-close" onClick={onClose} aria-label="Close PDF Splitter">×</button>
        </header>
        <div className="pdf-splitter-content">
          <label className="pdf-splitter-picker">
            <span>Choose a PDF (up to 50 MB)</span>
            <input type="file" accept="application/pdf,.pdf" onChange={event => void selectFile(event)} disabled={isProcessing} />
          </label>
          {file && pageCount !== null && (
            <>
              <div className="pdf-splitter-file"><strong>{file.name}</strong><span>{pageCount} pages</span></div>
              <label className="pdf-splitter-range">
                <span>Pages to extract</span>
                <input value={ranges} onChange={event => setRanges(event.target.value)} placeholder="1-3, 5" disabled={isProcessing} />
                <small>Use commas and ranges. Page numbers must be unique and between 1 and {pageCount}.</small>
              </label>
              <button type="button" className="pdf-splitter-primary" onClick={() => void splitPdf()} disabled={isProcessing || !ranges.trim()}>
                {isProcessing ? "Extracting…" : "Extract and download"}
              </button>
            </>
          )}
          {error && <p className="pdf-splitter-error" role="alert">{error}</p>}
          {status && <p className="pdf-splitter-status" role="status">{status}</p>}
          <p className="pdf-splitter-note">Encrypted, damaged, or unusually large PDFs may not open. No files are uploaded or retained by Kortexa.</p>
        </div>
      </section>
    </div>
  );
}
