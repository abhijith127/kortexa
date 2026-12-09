import { useEffect, useRef, useState } from "react";
import initSqlJs, {
  type Database as SqlDatabase,
  type QueryExecResult,
  type SqlJsStatic,
  type SqlValue,
} from "sql.js";
import sqlWasmUrl from "sql.js/dist/sql-wasm.wasm?url";
import { createSampleDatabase, readSchema, starterQuery, type TableSchema } from "./sqlSandboxDatabase";

interface SqlSandboxProps {
  onClose: () => void;
}

export function SqlSandbox({ onClose }: SqlSandboxProps) {
  const databaseRef = useRef<SqlDatabase | null>(null);
  const engineRef = useRef<SqlJsStatic | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [query, setQuery] = useState(starterQuery);
  const [results, setResults] = useState<QueryExecResult[]>([]);
  const [schema, setSchema] = useState<TableSchema[]>([]);
  const [queryError, setQueryError] = useState("");
  const [status, setStatus] = useState("");

  useEffect(() => {
    let active = true;
    void initSqlJs({ locateFile: () => sqlWasmUrl })
      .then(engine => {
        if (!active) return;
        engineRef.current = engine;
        const database = createSampleDatabase(engine);
        databaseRef.current = database;
        setSchema(readSchema(database));
        setIsReady(true);
      })
      .catch((error: unknown) => {
        if (active) {
          setQueryError(error instanceof Error
            ? `The in-browser SQL engine could not start: ${error.message}`
            : "The in-browser SQL engine could not start.");
        }
      });

    return () => {
      active = false;
      databaseRef.current?.close();
      databaseRef.current = null;
    };
  }, []);

  const runQuery = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const database = databaseRef.current;
    if (!database || !query.trim()) return;

    setQueryError("");
    setStatus("");
    setResults([]);
    try {
      const nextResults = database.exec(query);
      setResults(nextResults);
      setSchema(readSchema(database));
      setStatus(nextResults.length > 0
        ? `Query returned ${nextResults.length} result set${nextResults.length === 1 ? "" : "s"}.`
        : "Query executed. No result set was returned.");
    } catch (error) {
      setQueryError(error instanceof Error ? error.message : "The SQL query could not be executed.");
    }
  };

  const resetDatabase = () => {
    const engine = engineRef.current;
    if (!engine) return;
    databaseRef.current?.close();
    const database = createSampleDatabase(engine);
    databaseRef.current = database;
    setSchema(readSchema(database));
    setQuery(starterQuery);
    setResults([]);
    setQueryError("");
    setStatus("The temporary database has been reset to the sample data.");
  };

  return (
    <div
      className="sql-sandbox-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="sql-sandbox-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sql-sandbox-title"
      >
        <header className="sql-sandbox-header">
          <div>
            <span className="eyebrow">STUDENT TOOL · PRIVATE IN-MEMORY DATABASE</span>
            <h2 id="sql-sandbox-title">SQL Sandbox</h2>
            <p>Run real SQLite queries against sample data. Your queries stay in this browser session.</p>
          </div>
          <button
            type="button"
            className="profile-close"
            onClick={onClose}
            aria-label="Close SQL Sandbox"
          >
            ×
          </button>
        </header>

        <div className="sql-sandbox-workspace">
          <aside className="sql-sandbox-schema" aria-label="Database schema">
            <div className="sql-sandbox-schema-heading">
              <span className="eyebrow">SCHEMA</span>
              <button type="button" className="sql-sandbox-text-button" onClick={resetDatabase} disabled={!isReady}>
                Reset data
              </button>
            </div>
            {!isReady && !queryError && <p className="sql-sandbox-muted">Starting SQLite…</p>}
            {schema.map(table => (
              <section className="sql-sandbox-table" key={table.name}>
                <h3>{table.name}</h3>
                <ul>
                  {table.columns.map(column => <li key={column}>{column}</li>)}
                </ul>
              </section>
            ))}
          </aside>

          <div className="sql-sandbox-main">
            <form className="sql-sandbox-editor" onSubmit={runQuery}>
              <label htmlFor="sql-sandbox-query">Query editor</label>
              <textarea
                id="sql-sandbox-query"
                value={query}
                onChange={event => {
                  setQuery(event.target.value);
                  setQueryError("");
                  setStatus("");
                }}
                maxLength={5000}
                spellCheck={false}
                aria-describedby="sql-sandbox-help"
              />
              <div className="sql-sandbox-editor-footer">
                <small id="sql-sandbox-help">SQLite · multiple statements supported · {query.length}/5,000</small>
                <button type="submit" className="attendance-save-button" disabled={!isReady || !query.trim()}>
                  {isReady ? "Run query" : "Loading…"}
                </button>
              </div>
            </form>

            {queryError && <p className="sql-sandbox-error" role="alert">{queryError}</p>}
            {status && <p className="sql-sandbox-status" role="status">{status}</p>}

            <section className="sql-sandbox-results" aria-label="Query results">
              <div className="sql-sandbox-results-heading">
                <span className="eyebrow">RESULTS</span>
                <button
                  type="button"
                  className="sql-sandbox-text-button"
                  onClick={() => setQuery(starterQuery)}
                >
                  Load join example
                </button>
              </div>
              {results.length === 0 && !queryError ? (
                <p className="sql-sandbox-muted">Run the example query or write your own SQL.</p>
              ) : (
                results.map((result, resultIndex) => (
                  <div className="sql-sandbox-result-table" key={`${result.columns.join(",")}-${resultIndex}`}>
                    <div className="sql-sandbox-result-scroll">
                      <table>
                        <thead>
                          <tr>{result.columns.map((column, index) => <th key={`${column}-${index}`}>{column}</th>)}</tr>
                        </thead>
                        <tbody>
                          {result.values.map((row, rowIndex) => (
                            <tr key={rowIndex}>
                              {row.map((value, columnIndex) => (
                                <td key={`${rowIndex}-${columnIndex}`}>{formatSqlValue(value)}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <small>{result.values.length} row{result.values.length === 1 ? "" : "s"}</small>
                  </div>
                ))
              )}
            </section>
          </div>
        </div>

        <footer className="sql-sandbox-footer">
          <span>Changes are temporary and disappear when you close this tool.</span>
          <button type="button" className="quiet-button" onClick={onClose}>Close</button>
        </footer>
      </section>
    </div>
  );
}

function formatSqlValue(value: SqlValue): string {
  if (value === null) return "NULL";
  if (value instanceof Uint8Array) return `[binary: ${value.length} bytes]`;
  return String(value);
}
