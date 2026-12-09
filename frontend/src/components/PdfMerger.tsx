import { useRef, useState } from "react";
import { PDFDocument } from "pdf-lib";

interface PdfEntry {
  id: number;
  file: File;
}

interface PdfMergerProps {
  onClose: () => void;
}

const maxFiles = 20;
const maxFileSize = 25 * 1024 * 1024;
const maxTotalSize = 100 * 1024 * 1024;

export function PdfMerger({ onClose }: PdfMergerProps) {
  const [files, setFiles] = useState<PdfEntry[]>([]);
  const [isMerging, setIsMerging] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const nextId = useRef(0);

  const addFiles = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    setError("");
    setStatus("");
    if (selected.length === 0) return;

    const messages: string[] = [];
    const accepted = selected.filter(file =>
      file.type === "application/pdf" || /\.pdf$/i.test(file.name),
    );
    const rejectedNames = selected.filter(file => !accepted.includes(file)).map(file => file.name);
    if (rejectedNames.length > 0) {
      messages.push(`Only PDF files are accepted. Rejected: ${rejectedNames.join(", ")}`);
    }

    const oversized = accepted.filter(file => file.size > maxFileSize);
    const usable = accepted.filter(file => file.size <= maxFileSize);
    if (oversized.length > 0) {
      messages.push(`Each PDF must be 25 MB or smaller. Rejected: ${oversized.map(file => file.name).join(", ")}`);
    }
    if (files.length + usable.length > maxFiles) {
      messages.push(`You can merge up to ${maxFiles} PDFs at a time.`);
      setError(messages.join(" "));
      return;
    }
    const totalSize = [...files.map(entry => entry.file), ...usable].reduce((sum, file) => sum + file.size, 0);
    if (totalSize > maxTotalSize) {
      messages.push("The combined file size must be 100 MB or less.");
      setError(messages.join(" "));
      return;
    }

    if (usable.length > 0) {
      const additions = usable.map(file => ({ id: nextId.current++, file }));
      setFiles(current => [...current, ...additions]);
    }
    if (messages.length > 0) setError(messages.join(" "));
  };

  const moveFile = (index: number, direction: -1 | 1) => {
    setFiles(current => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const reordered = [...current];
      [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
      return reordered;
    });
    setError("");
    setStatus("");
  };

  const removeFile = (id: number) => {
    setFiles(current => current.filter(entry => entry.id !== id));
    setError("");
    setStatus("");
  };

  const mergeFiles = async () => {
    if (isMerging) return;
    if (files.length < 2) {
      setError("Choose at least two PDFs to merge.");
      return;
    }

    setIsMerging(true);
    setError("");
    setStatus("Merging PDFs locally…");
    try {
      const merged = await PDFDocument.create();
      let totalPages = 0;

      for (const entry of files) {
        let source: PDFDocument;
        try {
          source = await PDFDocument.load(await entry.file.arrayBuffer());
        } catch (loadError) {
          console.error(`Could not read PDF "${entry.file.name}":`, loadError);
          throw new Error(`Could not read "${entry.file.name}". Check that it is a valid, unencrypted PDF.`);
        }

        const pageCount = source.getPageCount();
        if (pageCount === 0) {
          throw new Error(`"${entry.file.name}" has no pages to merge.`);
        }
        const pageIndices = Array.from({ length: pageCount }, (_value, pageIndex) => pageIndex);
        const pages = await merged.copyPages(source, pageIndices);
        pages.forEach(page => merged.addPage(page));
        totalPages += pageCount;
      }

      const bytes = await merged.save();
      const arrayBuffer = new ArrayBuffer(bytes.byteLength);
      new Uint8Array(arrayBuffer).set(bytes);
      const blob = new Blob([arrayBuffer], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "kortexa-merged.pdf";
      document.body.appendChild(link);
      link.click();
      window.setTimeout(() => {
        URL.revokeObjectURL(url);
        link.remove();
      }, 1000);
      setStatus(`Merged ${files.length} PDFs into ${totalPages} pages. Download started.`);
    } catch (mergeError) {
      console.error("PDF merge failed:", mergeError);
      setError(mergeError instanceof Error ? mergeError.message : "PDF merge failed. Please try again.");
      setStatus("");
    } finally {
      setIsMerging(false);
    }
  };

  return (
    <div
      className="pdf-merger-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="pdf-merger-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pdf-merger-title"
      >
        <header className="pdf-merger-header">
          <div>
            <span className="eyebrow">STUDENT TOOL</span>
            <h2 id="pdf-merger-title">PDF Merger</h2>
            <p>Combine PDFs in the order you choose. Your files stay in this browser.</p>
          </div>
          <button type="button" className="profile-close" onClick={onClose} aria-label="Close PDF Merger">×</button>
        </header>

        <div className="pdf-merger-content">
          <label className="pdf-merger-picker">
            <span>Add PDF files</span>
            <input
              type="file"
              accept="application/pdf,.pdf"
              multiple
              onChange={addFiles}
              disabled={isMerging}
            />
            <small>Up to {maxFiles} files, {maxFileSize / (1024 * 1024)} MB each, and 100 MB combined.</small>
          </label>

          {files.length > 0 && (
            <section className="pdf-merger-file-section" aria-label="PDF merge order">
              <div className="pdf-merger-list-heading">
                <h3>Merge order</h3>
                <span>{files.length} file{files.length === 1 ? "" : "s"} · {formatBytes(files.reduce((sum, entry) => sum + entry.file.size, 0))}</span>
              </div>
              <ol className="pdf-merger-list">
                {files.map((entry, index) => (
                  <li key={entry.id}>
                    <span className="pdf-merger-index">{index + 1}</span>
                    <span className="pdf-merger-file-copy">
                      <strong>{entry.file.name}</strong>
                      <small>{formatBytes(entry.file.size)}</small>
                    </span>
                    <div className="pdf-merger-file-actions">
                      <button
                        type="button"
                        aria-label={`Move ${entry.file.name} up`}
                        onClick={() => moveFile(index, -1)}
                        disabled={isMerging || index === 0}
                      >↑</button>
                      <button
                        type="button"
                        aria-label={`Move ${entry.file.name} down`}
                        onClick={() => moveFile(index, 1)}
                        disabled={isMerging || index === files.length - 1}
                      >↓</button>
                      <button
                        type="button"
                        aria-label={`Remove ${entry.file.name}`}
                        onClick={() => removeFile(entry.id)}
                        disabled={isMerging}
                      >×</button>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {error && <p className="pdf-merger-error" role="alert">{error}</p>}
          {status && <p className="pdf-merger-status" role="status">{status}</p>}

          <footer className="pdf-merger-actions">
            <button type="button" className="quiet-button" onClick={onClose}>Close</button>
            <button
              type="button"
              className="attendance-save-button"
              onClick={() => void mergeFiles()}
              disabled={isMerging || files.length < 2}
            >
              {isMerging ? "Merging…" : "Merge and download"}
            </button>
          </footer>

          <p className="pdf-merger-note">Encrypted or damaged PDFs cannot be merged. Nothing is uploaded or stored by Kortexa.</p>
        </div>
      </section>
    </div>
  );
}

function formatBytes(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
