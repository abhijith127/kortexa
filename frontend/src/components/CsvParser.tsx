import { LiquidGlassToggle } from "./ui/LiquidGlassSlider";
import { useMemo, useState } from "react";

type CsvDelimiter = "," | ";" | "\t";
type DelimiterChoice = "auto" | CsvDelimiter;

interface ParsedCsv {
  rows: string[][];
  delimiter: CsvDelimiter;
}

interface CsvParserProps {
  onClose: () => void;
}

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_ROWS = 50_000;
const MAX_COLUMNS = 200;
const delimiterChoices: Array<{ value: DelimiterChoice; label: string }> = [
  { value: "auto", label: "Detect automatically" },
  { value: ",", label: "Comma (,)" },
  { value: ";", label: "Semicolon (;)" },
  { value: "\t", label: "Tab" },
];

function detectDelimiter(text: string): CsvDelimiter {
  const counts: Record<CsvDelimiter, number> = { ",": 0, ";": 0, "\t": 0 };
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (character === '"') {
      if (inQuotes && text[index + 1] === '"') {
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes && (character === "\n" || character === "\r")) {
      break;
    } else if (!inQuotes && (character === "," || character === ";" || character === "\t")) {
      counts[character] += 1;
    }
  }

  return ([",", ";", "\t"] as const).reduce((best, candidate) =>
    counts[candidate] > counts[best] ? candidate : best,
  ",");
}

function parseCsv(text: string, choice: DelimiterChoice): ParsedCsv {
  const input = text.replace(/^\uFEFF/, "");
  const delimiter = choice === "auto" ? detectDelimiter(input) : choice;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let afterClosingQuote = false;

  const pushRow = () => {
    row.push(field);
    if (row.length > MAX_COLUMNS) {
      throw new Error(`CSV has more than ${MAX_COLUMNS} columns.`);
    }
    if (row.some(value => value.trim() !== "")) {
      rows.push(row);
      if (rows.length > MAX_ROWS) {
        throw new Error(`CSV has more than ${MAX_ROWS.toLocaleString()} non-empty rows.`);
      }
    }
    row = [];
    field = "";
    afterClosingQuote = false;
  };

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];

    if (inQuotes) {
      if (character === '"' && input[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        inQuotes = false;
        afterClosingQuote = true;
      } else if (character === "\r") {
        field += "\n";
        if (input[index + 1] === "\n") index += 1;
      } else {
        field += character;
      }
      continue;
    }

    if (afterClosingQuote) {
      if (character === delimiter) {
        row.push(field);
        if (row.length >= MAX_COLUMNS) throw new Error(`CSV has more than ${MAX_COLUMNS} columns.`);
        field = "";
        afterClosingQuote = false;
      } else if (character === "\n" || character === "\r") {
        pushRow();
        if (character === "\r" && input[index + 1] === "\n") index += 1;
      } else if (character === " " || character === "\t") {
        continue;
      } else {
        throw new Error(`Unexpected character after a quoted field at character ${index + 1}.`);
      }
      continue;
    }

    if (character === delimiter) {
      row.push(field);
      if (row.length >= MAX_COLUMNS) throw new Error(`CSV has more than ${MAX_COLUMNS} columns.`);
      field = "";
    } else if (character === "\n" || character === "\r") {
      pushRow();
      if (character === "\r" && input[index + 1] === "\n") index += 1;
    } else if (character === '"') {
      if (field.length > 0) {
        throw new Error(`Unexpected quote in an unquoted field at character ${index + 1}.`);
      }
      inQuotes = true;
    } else {
      field += character;
    }
  }

  if (inQuotes) throw new Error("CSV contains a quoted field that was never closed.");
  if (row.length > 0 || field.length > 0 || afterClosingQuote) pushRow();
  if (rows.length === 0) throw new Error("No non-empty CSV rows were found.");
  return { rows, delimiter };
}

function makeUniqueHeaders(values: string[], columnCount: number): string[] {
  const seen = new Map<string, number>();
  return Array.from({ length: columnCount }, (_, index) => {
    const base = values[index]?.trim() || `Column ${index + 1}`;
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return count === 1 ? base : `${base} (${count})`;
  });
}

function csvToJson(rows: string[][], hasHeader: boolean): Record<string, string>[] {
  const dataRows = hasHeader ? rows.slice(1) : rows;
  const columnCount = Math.max(0, ...rows.map(row => row.length));
  const headers = makeUniqueHeaders(hasHeader ? rows[0] ?? [] : [], columnCount);
  return dataRows.map(row => Object.fromEntries(
    headers.map((header, index) => [header, row[index] ?? ""]),
  ));
}

function downloadJson(data: Record<string, string>[], filename: string) {
  const baseName = filename.replace(/\.csv$/i, "").replace(/[^a-zA-Z0-9._-]+/g, "-") || "parsed-data";
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${baseName}.json`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function CsvParser({ onClose }: CsvParserProps) {
  const [rawCsv, setRawCsv] = useState("");
  const [filename, setFilename] = useState("pasted-data.csv");
  const [delimiterChoice, setDelimiterChoice] = useState<DelimiterChoice>("auto");
  const [hasHeader, setHasHeader] = useState(true);
  const [parsed, setParsed] = useState<ParsedCsv | null>(null);
  const [filter, setFilter] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  const headers = parsed
    ? makeUniqueHeaders(hasHeader ? parsed.rows[0] ?? [] : [], Math.max(0, ...parsed.rows.map(row => row.length)))
    : [];
  const records = parsed ? (hasHeader ? parsed.rows.slice(1) : parsed.rows) : [];
  const filteredRecords = useMemo(() => {
    const normalizedFilter = filter.trim().toLowerCase();
    return normalizedFilter
      ? records.filter(row => row.some(value => value.toLowerCase().includes(normalizedFilter)))
      : records;
  }, [filter, parsed, hasHeader]);
  const irregularRows = records.reduce<number[]>((indices, row, index) => {
    if (row.length !== headers.length) indices.push(index + 1);
    return indices;
  }, []);
  const blankCells = records.reduce((total, row) =>
    total + headers.length - row.filter(value => value.trim() !== "").length,
  0);

  const setSource = (value: string, sourceName: string) => {
    setRawCsv(value);
    setFilename(sourceName);
    setParsed(null);
    setFilter("");
    setError("");
    setStatus("");
  };

  const parseSource = (value: string) => {
    if (!value.trim()) {
      setError("Choose a CSV file or paste CSV text before parsing.");
      setStatus("");
      setParsed(null);
      return;
    }
    if (new Blob([value]).size > MAX_FILE_BYTES) {
      setError("CSV content exceeds the 10 MB limit.");
      setStatus("");
      setParsed(null);
      return;
    }
    try {
      const result = parseCsv(value, delimiterChoice);
      setParsed(result);
      setError("");
      setStatus(`Parsed ${result.rows.length.toLocaleString()} rows using ${result.delimiter === "\t" ? "tab" : result.delimiter} delimiter.`);
    } catch (parseError) {
      setParsed(null);
      setStatus("");
      setError(parseError instanceof Error ? parseError.message : "Could not parse this CSV.");
    }
  };

  const loadFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv") && !["text/csv", "text/plain", "application/vnd.ms-excel"].includes(file.type)) {
      setError("Choose a CSV file.");
      setStatus("");
      setParsed(null);
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError("Choose a CSV file smaller than 10 MB.");
      setStatus("");
      setParsed(null);
      return;
    }
    try {
      const text = await file.text();
      setRawCsv(text);
      setFilename(file.name);
      setFilter("");
      parseSource(text);
    } catch (fileError) {
      console.error("Could not read CSV file:", fileError);
      setError(fileError instanceof Error ? fileError.message : "Could not read this CSV file.");
      setStatus("");
      setParsed(null);
    }
  };

  const handleParse = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    parseSource(rawCsv);
  };

  const exportJson = () => {
    if (!parsed) return;
    try {
      downloadJson(csvToJson(parsed.rows, hasHeader), filename);
      setError("");
      setStatus("Parsed JSON export prepared.");
    } catch (exportError) {
      console.error("Could not export parsed CSV as JSON:", exportError);
      setError(exportError instanceof Error ? exportError.message : "Could not export parsed data.");
      setStatus("");
    }
  };

  return (
    <div
      className="csv-parser-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="csv-parser-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="csv-parser-title"
      >
        <header className="csv-parser-header">
          <div>
            <span className="eyebrow">AUTOMATION &amp; TOOLS</span>
            <h2 id="csv-parser-title">CSV Parser</h2>
            <p>Inspect a CSV locally, check its rows, and export the parsed data as JSON.</p>
          </div>
          <button type="button" className="profile-close" onClick={onClose} aria-label="Close CSV Parser">×</button>
        </header>

        <div className="csv-parser-content">
          <label className="csv-parser-file">
            <span>Choose a CSV file</span>
            <input type="file" accept=".csv,text/csv,text/plain" onChange={event => void loadFile(event)} />
            <small>Files are parsed in this browser and are not uploaded. Maximum size: 10 MB.</small>
          </label>

          <form className="csv-parser-source" onSubmit={handleParse}>
            <label>
              <span>Or paste CSV text</span>
              <textarea
                value={rawCsv}
                onChange={event => setSource(event.target.value, "pasted-data.csv")}
                maxLength={10 * 1024 * 1024}
                rows={7}
                placeholder={'Name,Amount,Note\nAlex,12.50,"Lunch, shared"'}
              />
            </label>
            <div className="csv-parser-controls">
              <label>
                <span>Delimiter</span>
                <select value={delimiterChoice} onChange={event => {
                  const value = event.target.value;
                  if (value === "auto" || value === "," || value === ";" || value === "\t") {
                    setDelimiterChoice(value);
                    setParsed(null);
                    setStatus("");
                  }
                }}>
                  {delimiterChoices.map(choice => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
                </select>
              </label>
              <label className="csv-parser-checkbox">
                <LiquidGlassToggle value={hasHeader} onChange={setHasHeader} label="CSV header row" />
                <span>First row contains headers</span>
              </label>
              <button type="submit" className="attendance-save-button">Parse CSV</button>
            </div>
          </form>

          {error && <p className="csv-parser-error" role="alert">{error}</p>}
          {status && <p className="csv-parser-status" role="status">{status}</p>}

          {parsed && (
            <section className="csv-parser-results" aria-label="Parsed CSV results">
              <div className="csv-parser-summary">
                <div><strong>{records.length.toLocaleString()}</strong><span>data rows</span></div>
                <div><strong>{headers.length}</strong><span>columns</span></div>
                <div><strong>{blankCells.toLocaleString()}</strong><span>blank cells</span></div>
                <div><strong>{irregularRows.length}</strong><span>uneven rows</span></div>
              </div>

              {irregularRows.length > 0 && (
                <p className="csv-parser-warning" role="status">
                  Some rows have a different number of cells than the header. First affected data rows: {irregularRows.slice(0, 8).join(", ")}{irregularRows.length > 8 ? "…" : ""}.
                </p>
              )}

              <div className="csv-parser-results-heading">
                <label>
                  <span>Filter preview rows</span>
                  <input value={filter} onChange={event => setFilter(event.target.value)} placeholder="Search any cell" />
                </label>
                <button type="button" className="csv-parser-secondary" onClick={exportJson}>Download JSON</button>
              </div>

              {filteredRecords.length === 0 ? (
                <p className="csv-parser-muted">No rows match this filter.</p>
              ) : (
                <div className="csv-parser-table-wrap">
                  <table className="csv-parser-table">
                    <thead>
                      <tr>{headers.map((header, index) => <th key={`${header}-${index}`}>{header}</th>)}</tr>
                    </thead>
                    <tbody>
                      {filteredRecords.slice(0, 100).map((row, rowIndex) => (
                        <tr key={`${rowIndex}-${row.length}`}>
                          {headers.map((_, columnIndex) => <td key={columnIndex}>{row[columnIndex] ?? ""}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {filteredRecords.length > 100 && <p className="csv-parser-muted">Showing the first 100 of {filteredRecords.length.toLocaleString()} matching rows.</p>}
            </section>
          )}

          <p className="csv-parser-note">Parsing stays on this device. The preview is limited to 100 rows; full JSON export includes every parsed data row.</p>
        </div>
      </section>
    </div>
  );
}
