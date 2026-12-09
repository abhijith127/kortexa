import { LiquidGlassToggle } from "./ui/LiquidGlassSlider";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  parseStoredGroupLedgers,
  type GroupLedger,
} from "./groupLedger";
import {
  calculateSettlementPlan,
  type SharedExpense,
} from "./splitBill";

interface GroupSettlerProps {
  storageKey: string;
  onClose: () => void;
}

const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

export function GroupSettler({ storageKey, onClose }: GroupSettlerProps) {
  const [ledgers, setLedgers] = useState<GroupLedger[]>([]);
  const [activeGroupId, setActiveGroupId] = useState("");
  const [loadedStorageKey, setLoadedStorageKey] = useState<string | null>(null);
  const [storageError, setStorageError] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [showCreateForm, setShowCreateForm] = useState(true);
  const [groupName, setGroupName] = useState("");
  const [memberNames, setMemberNames] = useState("");
  const [newMember, setNewMember] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [paidBy, setPaidBy] = useState("");
  const [sharedWith, setSharedWith] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    try {
      const saved = parseStoredGroupLedgers(localStorage.getItem(storageKey));
      setLedgers(saved);
      setActiveGroupId(saved[0]?.id ?? "");
      setStorageError("");
    } catch (loadError) {
      setStorageError(loadError instanceof Error ? loadError.message : "Could not read saved group data.");
    }
    setLoadedStorageKey(storageKey);
  }, [storageKey]);

  useEffect(() => {
    if (loadedStorageKey !== storageKey || storageError) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(ledgers));
    } catch (saveError) {
      setStorageError(saveError instanceof Error ? saveError.message : "Could not save group data in this browser.");
    }
  }, [ledgers, loadedStorageKey, storageError, storageKey]);

  const activeGroup = ledgers.find(group => group.id === activeGroupId);
  const plan = useMemo(
    () => activeGroup
      ? calculateSettlementPlan(activeGroup.expenses)
      : { settlements: [], balances: [], totalCents: 0 },
    [activeGroup],
  );

  useEffect(() => {
    setPaidBy(activeGroup?.members[0] ?? "");
    setSharedWith(activeGroup?.members ?? []);
    setError("");
    setStatus("");
    setConfirmDelete(false);
  }, [activeGroupId]);

  const updateActiveGroup = useCallback((update: (group: GroupLedger) => GroupLedger) => {
    setLedgers(current => current.map(group =>
      group.id === activeGroupId ? update(group) : group
    ));
  }, [activeGroupId]);

  const createGroup = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = groupName.trim();
    const members = memberNames.split(/[,\n]/).map(member => member.trim()).filter(Boolean);
    const uniqueMembers = new Set(members.map(member => member.toLocaleLowerCase()));
    if (!name || members.length < 2) {
      setError("Enter a group name and at least two people.");
      return;
    }
    if (members.length > 12) {
      setError("A ledger can have up to 12 members for exact minimum-transfer calculation.");
      return;
    }
    if (uniqueMembers.size !== members.length) {
      setError("Remove duplicate member names before creating the ledger.");
      return;
    }
    if (ledgers.some(group => group.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      setError("A ledger with this name already exists.");
      return;
    }

    const group: GroupLedger = {
      id: crypto.randomUUID(),
      name,
      members,
      expenses: [],
      createdAt: new Date().toISOString(),
    };
    setLedgers(current => [...current, group]);
    setActiveGroupId(group.id);
    setGroupName("");
    setMemberNames("");
    setShowCreateForm(false);
    setError("");
    setStatus(`Created "${name}".`);
  };

  const addMember = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = newMember.trim();
    if (!activeGroup || !name) return;
    if (activeGroup.members.some(member => member.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      setError("That person is already in this ledger.");
      return;
    }
    if (activeGroup.members.length >= 12) {
      setError("A ledger can have up to 12 members for exact minimum-transfer calculation.");
      return;
    }
    updateActiveGroup(group => ({ ...group, members: [...group.members, name] }));
    setSharedWith(current => [...current, name]);
    setNewMember("");
    setError("");
    setStatus("");
  };

  const removeMember = (name: string) => {
    if (!activeGroup) return;
    if (activeGroup.members.length <= 2) {
      setError("A ledger must keep at least two members.");
      return;
    }
    if (activeGroup.expenses.some(expense => expense.paidBy === name || expense.sharedWith.includes(name))) {
      setError("Remove expenses involving this person before removing them from the ledger.");
      return;
    }
    updateActiveGroup(group => ({
      ...group,
      members: group.members.filter(member => member !== name),
    }));
    setSharedWith(current => current.filter(member => member !== name));
    if (paidBy === name) setPaidBy(activeGroup.members.find(member => member !== name) ?? "");
    setError("");
    setStatus("");
  };

  const addExpense = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const amountCents = Math.round(Number(amount) * 100);
    if (!activeGroup) return;
    if (!description.trim() || !Number.isSafeInteger(amountCents) || amountCents <= 0) {
      setError("Enter a description and a positive amount.");
      return;
    }
    if (!activeGroup.members.includes(paidBy) || sharedWith.length === 0) {
      setError("Choose who paid and at least one person to share this expense.");
      return;
    }
    const expense: SharedExpense = {
      id: crypto.randomUUID(),
      description: description.trim(),
      amountCents,
      paidBy,
      sharedWith,
    };
    updateActiveGroup(group => ({ ...group, expenses: [...group.expenses, expense] }));
    setDescription("");
    setAmount("");
    setError("");
    setStatus("Expense added to this ledger.");
  };

  const removeExpense = (expenseId: string) => {
    updateActiveGroup(group => ({
      ...group,
      expenses: group.expenses.filter(expense => expense.id !== expenseId),
    }));
    setError("");
    setStatus("Expense removed.");
  };

  const deleteActiveGroup = () => {
    if (!activeGroup) return;
    const nextGroups = ledgers.filter(group => group.id !== activeGroup.id);
    setLedgers(nextGroups);
    setActiveGroupId(nextGroups[0]?.id ?? "");
    setShowCreateForm(nextGroups.length === 0);
    setConfirmDelete(false);
    setError("");
    setStatus("Ledger deleted from this browser.");
  };

  const toggleSharedWith = (name: string) => {
    setSharedWith(current => current.includes(name)
      ? current.filter(member => member !== name)
      : [...current, name]);
  };

  return (
    <div
      className="group-settler-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="group-settler-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="group-settler-title"
      >
        <header className="group-settler-header">
          <div>
            <span className="eyebrow">FAMILY FINANCE</span>
            <h2 id="group-settler-title">Group Settler</h2>
            <p>Keep separate trip or household ledgers and settle each with the fewest transfers.</p>
          </div>
          <button type="button" className="profile-close" onClick={onClose} aria-label="Close Group Settler">×</button>
        </header>

        <div className="group-settler-content">
          {storageError && <p className="group-settler-error" role="alert">Local ledger storage is unavailable or invalid: {storageError} Existing data was not overwritten.</p>}

          <div className="group-settler-toolbar">
            {ledgers.length > 0 && (
              <label>
                <span>Choose ledger</span>
                <select value={activeGroupId} onChange={event => setActiveGroupId(event.target.value)}>
                  {ledgers.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
                </select>
              </label>
            )}
            <button type="button" className="quiet-button" onClick={() => setShowCreateForm(current => !current)}>
              {showCreateForm ? "Cancel new ledger" : "New ledger"}
            </button>
          </div>

          {showCreateForm && (
            <form className="group-settler-section" onSubmit={createGroup}>
              <h3>Create a ledger</h3>
              <div className="group-settler-fields">
                <label>
                  <span>Ledger name</span>
                  <input value={groupName} onChange={event => setGroupName(event.target.value)} maxLength={70} placeholder="Goa trip, shared home…" required />
                </label>
                <label>
                  <span>Members (comma-separated)</span>
                  <input value={memberNames} onChange={event => setMemberNames(event.target.value)} maxLength={600} placeholder="Alex, Blair, Casey" required />
                </label>
              </div>
              <button type="submit" className="attendance-save-button" disabled={Boolean(storageError)}>Create ledger</button>
            </form>
          )}

          {activeGroup && (
            <>
              <section className="group-settler-section" aria-labelledby="ledger-members-title">
                <div className="group-settler-section-heading">
                  <h3 id="ledger-members-title">{activeGroup.name} · Members</h3>
                  <span>{activeGroup.members.length}/12</span>
                </div>
                <ul className="group-settler-members">
                  {activeGroup.members.map(member => (
                    <li key={member}>
                      <span>{member}</span>
                      <button type="button" onClick={() => removeMember(member)} aria-label={`Remove ${member}`}>×</button>
                    </li>
                  ))}
                </ul>
                <form className="group-settler-add-member" onSubmit={addMember}>
                  <input value={newMember} onChange={event => setNewMember(event.target.value)} maxLength={50} placeholder="Add a member" aria-label="Add a member" />
                  <button type="submit" className="quiet-button" disabled={!newMember.trim() || activeGroup.members.length >= 12}>Add</button>
                </form>
              </section>

              <form className="group-settler-section" onSubmit={addExpense}>
                <h3>Add expense</h3>
                <div className="group-settler-fields">
                  <label>
                    <span>Description</span>
                    <input value={description} onChange={event => setDescription(event.target.value)} maxLength={100} placeholder="Dinner, tickets, taxi…" required />
                  </label>
                  <label>
                    <span>Amount (INR)</span>
                    <input type="number" min="0.01" step="0.01" value={amount} onChange={event => setAmount(event.target.value)} placeholder="0.00" required />
                  </label>
                  <label>
                    <span>Paid by</span>
                    <select value={paidBy} onChange={event => setPaidBy(event.target.value)} required>
                      <option value="">Select payer</option>
                      {activeGroup.members.map(member => <option key={member}>{member}</option>)}
                    </select>
                  </label>
                </div>
                <fieldset className="group-settler-share-list">
                  <legend>Split equally among</legend>
                  <div>
                    {activeGroup.members.map(member => (
                      <label key={member}>
                        <LiquidGlassToggle value={sharedWith.includes(member)} onChange={() => toggleSharedWith(member)} label={`Share with ${member}`} />
                        <span>{member}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <button type="submit" className="attendance-save-button">Add to ledger</button>
              </form>

              <section className="group-settler-section" aria-labelledby="group-ledger-expenses">
                <div className="group-settler-section-heading">
                  <h3 id="group-ledger-expenses">Expenses</h3>
                  <strong>{currency.format(plan.totalCents / 100)}</strong>
                </div>
                {activeGroup.expenses.length === 0 ? (
                  <p className="group-settler-muted">No expenses in this ledger yet.</p>
                ) : (
                  <ul className="group-settler-expenses">
                    {activeGroup.expenses.map(expense => (
                      <li key={expense.id}>
                        <span><strong>{expense.description}</strong><small>Paid by {expense.paidBy} · Split {expense.sharedWith.length} ways</small></span>
                        <span>{currency.format(expense.amountCents / 100)}<button type="button" onClick={() => removeExpense(expense.id)} aria-label={`Remove ${expense.description}`}>×</button></span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="group-settler-section group-settler-plan" aria-labelledby="group-settlement-plan">
                <div className="group-settler-section-heading">
                  <h3 id="group-settlement-plan">Minimum settlement</h3>
                  <span>{plan.settlements.length} transfer{plan.settlements.length === 1 ? "" : "s"}</span>
                </div>
                {plan.settlements.length === 0 ? (
                  <p className="group-settler-muted">Add expenses to calculate who owes whom.</p>
                ) : (
                  <ul className="group-settler-transfers">
                    {plan.settlements.map((settlement, index) => (
                      <li key={`${settlement.from}-${settlement.to}-${index}`}>
                        <span><strong>{settlement.from}</strong> pays <strong>{settlement.to}</strong></span>
                        <strong>{currency.format(settlement.amountCents / 100)}</strong>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}

          {(error || status) && <p className={error ? "group-settler-error" : "group-settler-status"} role={error ? "alert" : "status"}>{error || status}</p>}

          {activeGroup && (
            <div className="group-settler-delete">
              {confirmDelete ? (
                <>
                  <span>Delete “{activeGroup.name}” and its local entries?</span>
                  <button type="button" className="quiet-button" onClick={() => setConfirmDelete(false)}>Keep ledger</button>
                  <button type="button" className="group-settler-delete-button" onClick={deleteActiveGroup}>Delete ledger</button>
                </>
              ) : (
                <button type="button" className="group-settler-delete-button" onClick={() => setConfirmDelete(true)}>Delete ledger</button>
              )}
            </div>
          )}
          <p className="group-settler-note">Ledgers are saved in this browser profile under your account and do not sync across devices. Shares are equal; leftover paise are assigned one at a time.</p>
        </div>
      </section>
    </div>
  );
}
