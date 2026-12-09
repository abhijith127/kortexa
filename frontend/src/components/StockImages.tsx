import { useState } from "react";
import { readApiJson } from "../auth/supabase";

interface StockImagesProps {
  onClose: () => void;
}

interface CommonsMetadataValue {
  value?: unknown;
}

interface CommonsImageInfo {
  thumburl?: unknown;
  url?: unknown;
  descriptionurl?: unknown;
  extmetadata?: Record<string, CommonsMetadataValue | undefined>;
}

interface CommonsPage {
  title?: unknown;
  imageinfo?: unknown;
}

interface CommonsSearchResponse {
  batchcomplete?: unknown;
  error?: {
    info?: unknown;
  };
  query?: {
    pages?: Record<string, CommonsPage>;
  };
}

interface StockImageResult {
  title: string;
  thumbnailUrl: string;
  originalUrl: string;
  descriptionUrl: string;
  description: string;
  artist: string;
  license: string;
  licenseUrl: string;
}

const resultLimit = 12;

export function StockImages({ onClose }: StockImagesProps) {
  const [query, setQuery] = useState("");
  const [searchedQuery, setSearchedQuery] = useState("");
  const [results, setResults] = useState<StockImageResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  const search = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedQuery = query.trim();
    if (trimmedQuery.length < 2) {
      setError("Enter at least 2 characters to search.");
      return;
    }

    setIsSearching(true);
    setError("");
    setStatus("");
    setResults([]);
    setSearchedQuery(trimmedQuery);

    try {
      const searchUrl = new URL("https://commons.wikimedia.org/w/api.php");
      searchUrl.search = new URLSearchParams({
        action: "query",
        generator: "search",
        gsrsearch: trimmedQuery,
        gsrnamespace: "6",
        gsrlimit: String(resultLimit),
        prop: "imageinfo",
        iiprop: "url|extmetadata",
        iiurlwidth: "700",
        format: "json",
        origin: "*",
      }).toString();

      const response = await fetch(searchUrl, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) {
        throw new Error("Wikimedia Commons search is temporarily unavailable. Please try again.");
      }

      const data = await readApiJson<CommonsSearchResponse>(response);
      if (data.error) {
        throw new Error(
          typeof data.error.info === "string"
            ? `Wikimedia Commons search failed: ${data.error.info}`
            : "Wikimedia Commons search failed. Please try again.",
        );
      }
      if (!data.query && typeof data.batchcomplete !== "string") {
        throw new Error("The stock image search response was incomplete. Please try again.");
      }

      const pages = Object.values(data.query?.pages ?? {});
      setResults(pages.flatMap(toStockImageResult));
    } catch (searchError) {
      console.error("Stock image search failed:", searchError);
      setError(searchError instanceof Error ? searchError.message : "Stock image search failed. Please try again.");
    } finally {
      setIsSearching(false);
    }
  };

  const copyAttribution = async (image: StockImageResult) => {
    const attribution = [
      image.title,
      image.artist ? `Creator: ${image.artist}` : "",
      image.license ? `License: ${image.license}${image.licenseUrl ? ` (${image.licenseUrl})` : ""}` : "Check the file page for reuse terms.",
      `Source: ${image.descriptionUrl}`,
    ].filter(Boolean).join("\n");

    try {
      await navigator.clipboard.writeText(attribution);
      setError("");
      setStatus(`Attribution copied for “${image.title}”.`);
    } catch (copyError) {
      console.error("Could not copy image attribution:", copyError);
      setError("Could not access the clipboard. Open the Wikimedia file page for attribution details.");
      setStatus("");
    }
  };

  return (
    <div
      className="stock-images-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="stock-images-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="stock-images-title"
      >
        <header className="stock-images-header">
          <div>
            <span className="eyebrow">MEDIA &amp; CREATION</span>
            <h2 id="stock-images-title">Stock Images</h2>
            <p>Search free media on Wikimedia Commons and review each image’s reuse terms.</p>
          </div>
          <button type="button" className="profile-close" onClick={onClose} aria-label="Close Stock Images">×</button>
        </header>

        <form className="stock-images-form" onSubmit={event => void search(event)}>
          <label htmlFor="stock-images-query">What image are you looking for?</label>
          <div className="stock-images-query-row">
            <input
              id="stock-images-query"
              type="search"
              value={query}
              onChange={event => setQuery(event.target.value)}
              maxLength={160}
              minLength={2}
              placeholder="Try: forest landscape, solar panels, or coffee"
              autoFocus
              required
            />
            <button type="submit" className="attendance-save-button" disabled={isSearching}>
              {isSearching ? "Searching…" : "Search images"}
            </button>
          </div>
        </form>

        {error && <p className="stock-images-error" role="alert">{error}</p>}
        {isSearching && <p className="stock-images-status" role="status">Searching Wikimedia Commons…</p>}
        {!isSearching && searchedQuery && !error && results.length === 0 && (
          <p className="stock-images-status" role="status">
            No usable image results found for “{searchedQuery}”. Try a broader search.
          </p>
        )}
        {status && <p className="stock-images-status" role="status">{status}</p>}

        {results.length > 0 && (
          <section className="stock-images-results" aria-label="Stock image results">
            <div className="stock-images-results-heading">
              <h3>Results for “{searchedQuery}”</h3>
              <span>{results.length} image{results.length === 1 ? "" : "s"}</span>
            </div>
            <div className="stock-images-grid">
              {results.map(image => (
                <article className="stock-images-card" key={image.descriptionUrl}>
                  <a
                    className="stock-images-preview"
                    href={image.descriptionUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`View ${image.title} on Wikimedia Commons`}
                  >
                    <img src={image.thumbnailUrl} alt={image.description || image.title} loading="lazy" />
                  </a>
                  <div className="stock-images-card-content">
                    <h4>
                      <a href={image.descriptionUrl} target="_blank" rel="noopener noreferrer">{image.title}</a>
                    </h4>
                    {image.description && <p>{image.description}</p>}
                    <dl>
                      <div><dt>Creator</dt><dd>{image.artist || "See file page"}</dd></div>
                      <div>
                        <dt>License</dt>
                        <dd>
                          {image.licenseUrl
                            ? <a href={image.licenseUrl} target="_blank" rel="noopener noreferrer">{image.license || "License details"}</a>
                            : image.license || "See file page for reuse terms"}
                        </dd>
                      </div>
                    </dl>
                    <div className="stock-images-card-actions">
                      <a href={image.originalUrl} target="_blank" rel="noopener noreferrer">Open original</a>
                      <button type="button" onClick={() => void copyAttribution(image)}>Copy attribution</button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        <p className="stock-images-note">
          Search terms are sent to Wikimedia Commons. Check the linked file page and license before reusing an image; terms and attribution requirements vary by file.
        </p>
      </section>
    </div>
  );
}

function toStockImageResult(page: CommonsPage): StockImageResult[] {
  if (typeof page.title !== "string" || !Array.isArray(page.imageinfo)) return [];
  const imageInfo = page.imageinfo[0] as CommonsImageInfo | undefined;
  if (!imageInfo) return [];

  const thumbnailUrl = safeCommonsUrl(imageInfo.thumburl, ["upload.wikimedia.org", "thumb.wikimedia.org"]);
  const originalUrl = safeCommonsUrl(imageInfo.url, ["upload.wikimedia.org"]);
  const descriptionUrl = safeCommonsUrl(imageInfo.descriptionurl, ["commons.wikimedia.org"]);
  if (!thumbnailUrl || !originalUrl || !descriptionUrl) return [];

  const metadata = imageInfo.extmetadata ?? {};
  const licenseUrl = safeCommonsUrl(metadata.LicenseUrl?.value, ["creativecommons.org"]);
  return [{
    title: page.title.replace(/^File:/, ""),
    thumbnailUrl,
    originalUrl,
    descriptionUrl,
    description: metadataText(metadata.ImageDescription?.value),
    artist: metadataText(metadata.Artist?.value),
    license: metadataText(metadata.LicenseShortName?.value || metadata.UsageTerms?.value),
    licenseUrl,
  }];
}

function safeCommonsUrl(value: unknown, allowedHosts: string[]): string {
  if (typeof value !== "string") return "";
  try {
    const url = new URL(value);
    return url.protocol === "https:" && allowedHosts.includes(url.hostname) ? url.href : "";
  } catch {
    return "";
  }
}

function metadataText(value: unknown): string {
  if (typeof value !== "string") return "";
  return new DOMParser()
    .parseFromString(value, "text/html")
    .body.textContent?.replace(/\s+/g, " ")
    .trim() ?? "";
}
