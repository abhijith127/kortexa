import { useCallback, useEffect, useMemo, useState } from "react";
import { offerUndo } from "../lib/undo";
import { apiFetch, readApiError, readApiJson } from "../auth/supabase";
import {
  expenseCategories,
  parseExpenseText,
  type ExpenseCategory,
  type ParsedExpense,
} from "./expenseParserUtils";

interface ExpenseRow {
  id: number | string;
  amount: number | string;
  category: string;
  merchant: string | null;
  note: string | null;
  tx_date: string;
}

interface ExpenseParserProps {
  onClose: () => void;
}

const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

function isExpenseCategory(value: string): value is ExpenseCategory {
  return expenseCategories.some(category => category === value);
}

export function ExpenseParser({ onClose }: ExpenseParserProps) {
  const [rawText, setRawText] = useState("");
  const [draft, setDraft] = useState<ParsedExpense | null>(null);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [status, setStatus] = useState("");

  const refreshExpenses = useCallback(async () => {
    setIsLoading(true);
    setLoadError("");
    try {
      const response = await apiFetch("/api/expenses");
      if (!response.ok) throw new Error(await readApiError(response, "Could not load expenses"));
      const data = await readApiJson<{ expenses?: ExpenseRow[] }>(response);
      if (!Array.isArray(data.expenses)) throw new Error("The expenses response did not contain a valid list.");
      setExpenses(data.expenses);
    } catch (loadError) {
      setLoadError(loadError instanceof Error ? loadError.message : "Could not load expenses.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshExpenses();
  }, [refreshExpenses]);

  const monthTotal = useMemo(() => {
    const now = new Date();
    const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    return expenses.reduce((total, expense) => {
      if (!expense.tx_date?.startsWith(currentMonth)) return total;
      return total + Number(expense.amount);
    }, 0);
  }, [expenses]);

  const parseText = () => {
    const result = parseExpenseText(rawText);
    setStatus("");
    if (!result) {
      setError("Could not find a valid amount. Include a currency amount, such as ₹450.50 or INR 450.");
      setDraft(null);
      return;
    }
    setError("");
    setDraft(result);
  };

  const updateDraft = <K extends keyof ParsedExpense>(key: K, value: ParsedExpense[K]) => {
    setDraft(current => current ? { ...current, [key]: value } : current);
    setError("");
    setStatus("");
  };

  const saveExpense = async () => {
    if (!draft || !Number.isFinite(draft.amount) || draft.amount <= 0 || !draft.date) {
      setError("Enter a positive amount and a valid transaction date before saving.");
      return;
    }
    setIsSaving(true);
    setError("");
    setStatus("");
    try {
      const response = await apiFetch("/api/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: draft.amount,
          category: draft.category,
          merchant: draft.merchant.trim() || "Unknown merchant",
          note: rawText.trim(),
          txDate: draft.date,
        }),
      });
      if (!response.ok) throw new Error(await readApiError(response, "Could not save expense"));
      const data = await readApiJson<{ expense?: ExpenseRow }>(response);
      const savedExpense = data.expense;
      if (!savedExpense) throw new Error("The server saved no expense record.");
      setExpenses(current => [savedExpense, ...current]);
      offerUndo("Expense saved", async () => {
        const undoResponse = await apiFetch(`/api/expenses/${savedExpense.id}`, { method: "DELETE" });
        if (!undoResponse.ok) throw new Error(await readApiError(undoResponse, "Could not undo saved expense"));
        setExpenses(current => current.filter(expense => String(expense.id) !== String(savedExpense.id)));
        await refreshExpenses();
      });
      setDraft(null);
      setRawText("");
      setStatus("Expense saved.");
      await refreshExpenses();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save expense.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="expense-parser-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="expense-parser-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="expense-parser-title"
      >
        <header className="expense-parser-header">
          <div>
            <span className="eyebrow">FAMILY FINANCE</span>
            <h2 id="expense-parser-title">Expense Parser</h2>
            <p>Extract transaction details from UPI messages or copied receipt text, review them, and save.</p>
          </div>
          <button type="button" className="profile-close" onClick={onClose} aria-label="Close Expense Parser">×</button>
        </header>

        <div className="expense-parser-content">
          <label className="expense-parser-field">
            <span>UPI message or receipt text</span>
            <textarea
              value={rawText}
              onChange={event => {
                setRawText(event.target.value);
                setError("");
                setStatus("");
              }}
              maxLength={5000}
              rows={5}
              placeholder="Example: INR 450.50 paid to Swiggy on 05/12/2026"
            />
          </label>
          <button type="button" className="attendance-save-button" onClick={parseText} disabled={!rawText.trim()}>
            Parse transaction
          </button>

          {draft && (
            <section className="expense-parser-review" aria-label="Review parsed expense">
              <h3>Review before saving</h3>
              <div className="expense-parser-fields">
                <label className="expense-parser-field">
                  <span>Amount (INR)</span>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={draft.amount}
                    onChange={event => updateDraft("amount", Number(event.target.value))}
                  />
                </label>
                <label className="expense-parser-field">
                  <span>Category</span>
                  <select
                    value={draft.category}
                    onChange={event => {
                      const category = event.target.value;
                      if (isExpenseCategory(category)) updateDraft("category", category);
                    }}
                  >
                    {expenseCategories.map(category => <option key={category}>{category}</option>)}
                  </select>
                </label>
                <label className="expense-parser-field">
                  <span>Merchant</span>
                  <input
                    value={draft.merchant}
                    maxLength={80}
                    onChange={event => updateDraft("merchant", event.target.value)}
                    placeholder="Unknown merchant"
                  />
                </label>
                <label className="expense-parser-field">
                  <span>Transaction date</span>
                  <input
                    type="date"
                    value={draft.date}
                    onChange={event => updateDraft("date", event.target.value)}
                  />
                </label>
              </div>
              <button type="button" className="attendance-save-button" onClick={() => void saveExpense()} disabled={isSaving}>
                {isSaving ? "Saving…" : "Save expense"}
              </button>
            </section>
          )}

          {error && <p className="expense-parser-error" role="alert">{error}</p>}
          {status && <p className="expense-parser-status" role="status">{status}</p>}

          <section className="expense-parser-history" aria-labelledby="expense-history-title">
            <div className="expense-parser-history-heading">
              <div>
                <h3 id="expense-history-title">Saved expenses</h3>
                <span>This month: {currency.format(monthTotal)}</span>
              </div>
              <button type="button" className="quiet-button" onClick={() => void refreshExpenses()} disabled={isLoading}>
                {isLoading ? "Loading…" : "Refresh"}
              </button>
            </div>
            {isLoading ? (
              <p className="expense-parser-muted" role="status">Loading saved expenses…</p>
            ) : loadError ? (
              <p className="expense-parser-error" role="alert">{loadError}</p>
            ) : expenses.length === 0 ? (
              <p className="expense-parser-muted">No saved expenses yet.</p>
            ) : (
              <ul className="expense-parser-list">
                {expenses.map((expense, index) => (
                  <li key={`${expense.id}-${index}`}>
                    <span><strong>{expense.merchant || "Unknown merchant"}</strong><small>{expense.category} · {expense.tx_date}</small></span>
                    <strong>{currency.format(Number(expense.amount))}</strong>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <p className="expense-parser-note">Parsing runs locally in your browser. Check the extracted fields before saving.</p>
        </div>
      </section>
    </div>
  );
}
