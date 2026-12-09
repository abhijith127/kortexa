import { LiquidGlassToggle } from "./ui/LiquidGlassSlider";
import { useMemo, useState } from "react";
import {
  calculateSettlementPlan,
  type SharedExpense,
} from "./splitBill";

interface SplitBillSettlerProps {
  onClose: () => void;
}

const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

export function SplitBillSettler({ onClose }: SplitBillSettlerProps) {
  const [members, setMembers] = useState<string[]>([]);
  const [newMember, setNewMember] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [paidBy, setPaidBy] = useState("");
  const [sharedWith, setSharedWith] = useState<string[]>([]);
  const [expenses, setExpenses] = useState<SharedExpense[]>([]);
  const [error, setError] = useState("");

  const plan = useMemo(() => calculateSettlementPlan(expenses), [expenses]);

  const addMember = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = newMember.trim();
    if (!name) return;
    if (members.some(member => member.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      setError("That person is already in the group.");
      return;
    }
    if (members.length >= 12) {
      setError("Exact minimum-transfer calculation supports groups of up to 12 people.");
      return;
    }
    setMembers(current => [...current, name]);
    setSharedWith(current => [...current, name]);
    setPaidBy(current => current || name);
    setNewMember("");
    setError("");
  };

  const removeMember = (name: string) => {
    if (expenses.some(expense => expense.paidBy === name || expense.sharedWith.includes(name))) {
      setError("Remove this person's expenses before removing them from the group.");
      return;
    }
    setMembers(current => current.filter(member => member !== name));
    setSharedWith(current => current.filter(member => member !== name));
    if (paidBy === name) setPaidBy(members.find(member => member !== name) ?? "");
    setError("");
  };

  const toggleSharedWith = (name: string) => {
    setSharedWith(current => current.includes(name)
      ? current.filter(member => member !== name)
      : [...current, name]);
  };

  const addExpense = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const amountCents = Math.round(Number(amount) * 100);
    if (members.length < 2) {
      setError("Add at least two people before adding a shared expense.");
      return;
    }
    if (!description.trim() || !Number.isSafeInteger(amountCents) || amountCents <= 0) {
      setError("Enter a description and a positive amount.");
      return;
    }
    if (!members.includes(paidBy) || sharedWith.length === 0) {
      setError("Choose who paid and at least one person to share this expense.");
      return;
    }

    setExpenses(current => [...current, {
      id: crypto.randomUUID(),
      description: description.trim(),
      amountCents,
      paidBy,
      sharedWith,
    }]);
    setDescription("");
    setAmount("");
    setError("");
  };

  const removeExpense = (id: string) => {
    setExpenses(current => current.filter(expense => expense.id !== id));
    setError("");
  };

  return (
    <div
      className="split-bill-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="split-bill-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="split-bill-title"
      >
        <header className="split-bill-header">
          <div>
            <span className="eyebrow">FAMILY FINANCE</span>
            <h2 id="split-bill-title">Split-Bill Settler</h2>
            <p>Add shared expenses and calculate the fewest transfers needed to settle up.</p>
          </div>
          <button type="button" className="profile-close" onClick={onClose} aria-label="Close Split-Bill Settler">×</button>
        </header>

        <div className="split-bill-content">
          <section className="split-bill-section" aria-labelledby="split-people-title">
            <div className="split-bill-section-heading">
              <h3 id="split-people-title">Group members</h3>
              <span>{members.length} added</span>
            </div>
            <form className="split-bill-add-person" onSubmit={addMember}>
              <input
                value={newMember}
                onChange={event => setNewMember(event.target.value)}
                maxLength={50}
                placeholder="Person's name"
                aria-label="Person's name"
              />
              <button type="submit" className="quiet-button" disabled={!newMember.trim()}>Add person</button>
            </form>
            {members.length > 0 && (
              <ul className="split-bill-members">
                {members.map(member => (
                  <li key={member}>
                    <span>{member}</span>
                    <button type="button" onClick={() => removeMember(member)} aria-label={`Remove ${member}`}>×</button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <form className="split-bill-section split-bill-expense-form" onSubmit={addExpense}>
            <h3>Add an expense</h3>
            <div className="split-bill-expense-fields">
              <label>
                <span>Description</span>
                <input
                  value={description}
                  onChange={event => setDescription(event.target.value)}
                  maxLength={100}
                  placeholder="Dinner, taxi, groceries…"
                  required
                />
              </label>
              <label>
                <span>Amount (INR)</span>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={amount}
                  onChange={event => setAmount(event.target.value)}
                  placeholder="0.00"
                  required
                />
              </label>
              <label>
                <span>Paid by</span>
                <select value={paidBy} onChange={event => setPaidBy(event.target.value)} required>
                  <option value="">Select payer</option>
                  {members.map(member => <option key={member}>{member}</option>)}
                </select>
              </label>
            </div>
            <fieldset className="split-bill-share-list" disabled={members.length === 0}>
              <legend>Split equally among</legend>
              {members.length === 0 ? (
                <p>Add group members first.</p>
              ) : (
                <div>
                  {members.map(member => (
                    <label key={member}>
                      <LiquidGlassToggle value={sharedWith.includes(member)} onChange={() => toggleSharedWith(member)} label={`Share with ${member}`} />
                      <span>{member}</span>
                    </label>
                  ))}
                </div>
              )}
            </fieldset>
            <button type="submit" className="attendance-save-button" disabled={members.length < 2}>
              Add expense
            </button>
          </form>

          {error && <p className="split-bill-error" role="alert">{error}</p>}

          {expenses.length > 0 && (
            <section className="split-bill-section" aria-labelledby="split-expenses-title">
              <div className="split-bill-section-heading">
                <h3 id="split-expenses-title">Expenses</h3>
                <strong>{currency.format(plan.totalCents / 100)}</strong>
              </div>
              <ul className="split-bill-expenses">
                {expenses.map(expense => (
                  <li key={expense.id}>
                    <span><strong>{expense.description}</strong><small>Paid by {expense.paidBy} · Split {expense.sharedWith.length} ways</small></span>
                    <span>{currency.format(expense.amountCents / 100)}
                      <button type="button" onClick={() => removeExpense(expense.id)} aria-label={`Remove ${expense.description}`}>×</button>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="split-bill-section split-bill-plan" aria-labelledby="settlement-plan-title">
            <div className="split-bill-section-heading">
              <h3 id="settlement-plan-title">Settlement plan</h3>
              <span>{plan.settlements.length} transfer{plan.settlements.length === 1 ? "" : "s"}</span>
            </div>
            {expenses.length === 0 ? (
              <p>Add expenses to see who owes whom.</p>
            ) : plan.settlements.length === 0 ? (
              <p>The group is already settled.</p>
            ) : (
              <ul className="split-bill-transfers">
                {plan.settlements.map((settlement, index) => (
                  <li key={`${settlement.from}-${settlement.to}-${index}`}>
                    <span><strong>{settlement.from}</strong> pays <strong>{settlement.to}</strong></span>
                    <strong>{currency.format(settlement.amountCents / 100)}</strong>
                  </li>
                ))}
              </ul>
            )}
            {plan.balances.length > 0 && (
              <div className="split-bill-balances">
                {plan.balances.map(balance => (
                  <span key={balance.person}>
                    {balance.person}: {balance.balanceCents > 0 ? "gets back " : balance.balanceCents < 0 ? "owes " : "settled"}
                    {balance.balanceCents !== 0 && currency.format(Math.abs(balance.balanceCents) / 100)}
                  </span>
                ))}
              </div>
            )}
          </section>
          <p className="split-bill-note">Calculations stay in this browser session. Shares are equal among selected people; remaining paise are distributed one at a time.</p>
        </div>
      </section>
    </div>
  );
}
