import { useState } from "react";

type CitationStyle = "apa" | "mla" | "chicago";
type SourceType = "book" | "article" | "website";

interface CitationFields {
  authors: string;
  title: string;
  source: string;
  year: string;
  date: string;
  url: string;
}

const initialFields: CitationFields = {
  authors: "",
  title: "",
  source: "",
  year: "",
  date: "",
  url: "",
};

function formatApaAuthor(name: string): string {
  const parts = name.split(",").map(part => part.trim());
  const family = parts.length > 1 ? parts[0] : name.trim().split(/\s+/).at(-1) ?? "";
  const given = parts.length > 1 ? parts.slice(1).join(" ") : name.trim().split(/\s+/).slice(0, -1).join(" ");
  const initials = given.split(/\s+/).filter(Boolean).map(part => `${part[0].toUpperCase()}.`).join(" ");
  return initials ? `${family}, ${initials}` : family;
}

function formatCitation(fields: CitationFields, sourceType: SourceType, style: CitationStyle): string {
  const authors = fields.authors.split("\n").map(author => author.trim()).filter(Boolean);
  const year = fields.year.trim() || "n.d.";
  const title = fields.title.trim();
  const source = fields.source.trim();
  const rawUrl = fields.url.trim();
  const url = /^10\.\d{4,9}\//.test(rawUrl) ? `https://doi.org/${rawUrl}` : rawUrl;

  if (style === "apa") {
    const formattedAuthors = authors.slice(0, 20).map(formatApaAuthor);
    const apaAuthors = formattedAuthors.length > 1
      ? `${formattedAuthors.slice(0, -1).join(", ")}, & ${formattedAuthors.at(-1)}`
      : formattedAuthors[0];
    const authorText = apaAuthors ? `${apaAuthors}${apaAuthors.endsWith(".") ? " " : ". "}` : "";
    if (sourceType === "book") return `${authorText}(${year}). ${title}.${source ? ` ${source}.` : ""}`;
    if (sourceType === "article") return `${authorText}(${year}). ${title}.${source ? ` ${source}.` : ""}${url ? ` ${url}` : ""}`;
    return `${authorText}(${fields.date.trim() || year}). ${title}.${source ? ` ${source}.` : ""}${url ? ` ${url}` : ""}`;
  }

  const mlaAuthors = authors.length > 0 ? `${authors[0]}. ` : "";
  if (style === "mla") {
    if (sourceType === "book") return `${mlaAuthors}${title}.${source ? ` ${source},` : ""}${year !== "n.d." ? ` ${year}.` : ""}`;
    return `${mlaAuthors}"${title}."${source ? ` ${source},` : ""}${fields.date.trim() ? ` ${fields.date.trim()},` : year !== "n.d." ? ` ${year},` : ""}${url ? ` ${url}.` : ""}`;
  }

  if (sourceType === "book") return `${authors[0] ? `${authors[0]}. ` : ""}${title}.${source ? ` ${source},` : ""} ${year}.`;
  return `${authors[0] ? `${authors[0]}. ` : ""}"${title}."${source ? ` ${source}` : ""}${fields.date.trim() ? ` (${fields.date.trim()})` : year !== "n.d." ? ` (${year})` : ""}.${url ? ` ${url}.` : ""}`;
}

export function CitationGenerator({ onClose }: { onClose: () => void }) {
  const [fields, setFields] = useState<CitationFields>(initialFields);
  const [sourceType, setSourceType] = useState<SourceType>("website");
  const [style, setStyle] = useState<CitationStyle>("apa");
  const [citation, setCitation] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  const updateField = (field: keyof CitationFields, value: string) => {
    setFields(current => ({ ...current, [field]: value }));
    setStatus("");
  };

  const generateCitation = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!fields.title.trim()) {
      setError("Add the source title before generating a citation.");
      return;
    }
    if (fields.year && !/^\d{4}$/.test(fields.year.trim())) {
      setError("Enter a four-digit publication year.");
      return;
    }
    if (fields.url && !/^https?:\/\//i.test(fields.url.trim()) && !/^10\.\d{4,9}\//.test(fields.url.trim())) {
      setError("Enter a full URL beginning with http:// or https://, or a DOI beginning with 10.");
      return;
    }
    setCitation(formatCitation(fields, sourceType, style));
    setError("");
    setStatus("Citation generated. Check punctuation and source details against your required style guide.");
  };

  const copyCitation = async () => {
    try {
      await navigator.clipboard.writeText(citation);
      setStatus("Citation copied to clipboard.");
    } catch (copyError) {
      console.error("Could not copy citation:", copyError);
      setError("Could not access the clipboard. Select and copy the citation manually.");
    }
  };

  return (
    <div className="citation-gen-backdrop" onMouseDown={event => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="citation-gen-panel" role="dialog" aria-modal="true" aria-labelledby="citation-gen-title">
        <header className="citation-gen-header">
          <div>
            <span className="eyebrow">STUDY &amp; PRODUCTIVITY</span>
            <h2 id="citation-gen-title">Citation Generator</h2>
            <p>Create a draft citation from source details. Always verify against your institution’s guide.</p>
          </div>
          <button type="button" className="profile-close" onClick={onClose} aria-label="Close Citation Generator">×</button>
        </header>

        <div className="citation-gen-content">
          <form className="citation-gen-form" onSubmit={generateCitation}>
            <label>
              <span>Source type</span>
              <select value={sourceType} onChange={event => setSourceType(event.target.value as SourceType)}>
                <option value="website">Website</option>
                <option value="article">Journal or article</option>
                <option value="book">Book</option>
              </select>
            </label>
            <label>
              <span>Citation style</span>
              <select value={style} onChange={event => setStyle(event.target.value as CitationStyle)}>
                <option value="apa">APA 7</option>
                <option value="mla">MLA 9</option>
                <option value="chicago">Chicago</option>
              </select>
            </label>
            <label className="citation-gen-wide">
              <span>Author(s), one per line (optional)</span>
              <textarea value={fields.authors} onChange={event => updateField("authors", event.target.value)} rows={2} placeholder={"Ada Lovelace\nSurname, Given"} />
            </label>
            <label className="citation-gen-wide">
              <span>Title</span>
              <input value={fields.title} onChange={event => updateField("title", event.target.value)} maxLength={240} placeholder="Title of the source" required />
            </label>
            <label>
              <span>{sourceType === "book" ? "Publisher" : sourceType === "article" ? "Journal or publication" : "Website name"} (optional)</span>
              <input value={fields.source} onChange={event => updateField("source", event.target.value)} maxLength={160} />
            </label>
            <label>
              <span>Year (optional)</span>
              <input inputMode="numeric" value={fields.year} onChange={event => updateField("year", event.target.value)} maxLength={4} placeholder="2025" />
            </label>
            {sourceType === "website" && (
              <label>
                <span>Full publication date (optional)</span>
                <input value={fields.date} onChange={event => updateField("date", event.target.value)} maxLength={50} placeholder="January 15, 2025" />
              </label>
            )}
            {sourceType !== "book" && (
              <label className="citation-gen-wide">
                <span>URL or DOI (optional)</span>
                <input value={fields.url} onChange={event => updateField("url", event.target.value)} maxLength={500} placeholder="https://example.com/article" />
              </label>
            )}
            <button type="submit" className="citation-gen-primary">Generate citation</button>
          </form>

          {error && <p className="citation-gen-error" role="alert">{error}</p>}
          {status && <p className="citation-gen-status" role="status">{status}</p>}
          {citation && (
            <section className="citation-gen-result" aria-label="Generated citation">
              <div><h3>Your citation</h3><button type="button" className="citation-gen-secondary" onClick={() => void copyCitation()}>Copy</button></div>
              <p>{citation}</p>
            </section>
          )}
          <p className="citation-gen-note">This is an offline formatter, not a source lookup service. Confirm author order, italics, page numbers, and punctuation with your required style guide.</p>
        </div>
      </section>
    </div>
  );
}
