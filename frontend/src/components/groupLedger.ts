import type { SharedExpense } from "./splitBill";

export interface GroupLedger {
  id: string;
  name: string;
  members: string[];
  expenses: SharedExpense[];
  createdAt: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSharedExpense(value: unknown, members: string[]): value is SharedExpense {
  if (!isRecord(value)) return false;
  return typeof value.id === "string" &&
  typeof value.description === "string" &&
  Boolean(value.description.trim()) &&
    Number.isSafeInteger(value.amountCents) &&
    Number(value.amountCents) > 0 &&
    typeof value.paidBy === "string" &&
    members.includes(value.paidBy) &&
    Array.isArray(value.sharedWith) &&
    value.sharedWith.length > 0 &&
    value.sharedWith.every(member => typeof member === "string" && members.includes(member));
}

function isGroupLedger(value: unknown): value is GroupLedger {
  if (!isRecord(value)) return false;
  if (
    typeof value.id !== "string" ||
    typeof value.name !== "string" ||
    !value.name.trim() ||
    typeof value.createdAt !== "string" ||
    !Array.isArray(value.members) ||
    value.members.length < 2 ||
    value.members.length > 12 ||
    !value.members.every(member => typeof member === "string" && Boolean(member.trim())) ||
    new Set(value.members).size !== value.members.length ||
    !Array.isArray(value.expenses)
  ) {
    return false;
  }
  const expenses = value.expenses;
  return expenses.every(expense => isSharedExpense(expense, value.members as string[]));
}

export function parseStoredGroupLedgers(raw: string | null): GroupLedger[] {
  if (raw === null) return [];

  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error("Saved group data is not valid JSON.");
  }
  if (!Array.isArray(value) || !value.every(isGroupLedger)) {
    throw new Error("Saved group data has an invalid structure.");
  }
  const ids = value.map(group => group.id);
  if (new Set(ids).size !== ids.length) {
    throw new Error("Saved group data contains duplicate ledger IDs.");
  }
  return value;
}
