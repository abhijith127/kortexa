export interface SharedExpense {
  id: string;
  description: string;
  amountCents: number;
  paidBy: string;
  sharedWith: string[];
}

export interface Settlement {
  from: string;
  to: string;
  amountCents: number;
}

export interface PersonBalance {
  person: string;
  balanceCents: number;
}

export interface SettlementPlan {
  settlements: Settlement[];
  balances: PersonBalance[];
  totalCents: number;
}

export function calculateSettlementPlan(expenses: SharedExpense[]): SettlementPlan {
  const balances = new Map<string, number>();
  let totalCents = 0;
  const addBalance = (person: string, changeCents: number) => {
    const balanceCents = (balances.get(person) ?? 0) + changeCents;
    if (!Number.isSafeInteger(balanceCents)) {
      throw new Error("Group balances exceed the safe calculation range.");
    }
    balances.set(person, balanceCents);
  };

  for (const expense of expenses) {
    if (!Number.isSafeInteger(expense.amountCents) || expense.amountCents <= 0) {
      throw new Error("Every expense must have a positive amount in cents.");
    }
    const sharedWith = [...new Set(expense.sharedWith)];
    if (sharedWith.length === 0 || !expense.paidBy.trim()) {
      throw new Error("Every expense needs a payer and at least one participant.");
    }

    totalCents += expense.amountCents;
    if (!Number.isSafeInteger(totalCents)) throw new Error("Group total exceeds the safe calculation range.");
    addBalance(expense.paidBy, expense.amountCents);

    const baseShare = Math.floor(expense.amountCents / sharedWith.length);
    const extraCents = expense.amountCents % sharedWith.length;
    sharedWith.forEach((person, index) => {
      const share = baseShare + (index < extraCents ? 1 : 0);
      addBalance(person, -share);
    });
  }

  const unsettled = [...balances.entries()]
    .filter(([, balanceCents]) => balanceCents !== 0)
    .map(([person, balanceCents]) => ({ person, balanceCents }))
    .sort((a, b) => a.person.localeCompare(b.person));
  if (unsettled.length > 12) {
    throw new Error("Exact minimum-transfer calculation supports up to 12 unsettled people.");
  }

  const subsetCount = 1 << unsettled.length;
  const subsetSums = new Array<number>(subsetCount).fill(0);
  for (let mask = 1; mask < subsetCount; mask++) {
    const leastBit = mask & -mask;
    subsetSums[mask] = subsetSums[mask ^ leastBit] + unsettled[Math.log2(leastBit)].balanceCents;
  }

  const maxGroupsMemo = new Map<number, number>([[0, 0]]);
  const chosenGroup = new Map<number, number>();
  const maxZeroSumGroups = (mask: number): number => {
    const cached = maxGroupsMemo.get(mask);
    if (cached !== undefined) return cached;
    const firstBit = mask & -mask;
    let best = Number.NEGATIVE_INFINITY;
    for (let subset = mask; subset > 0; subset = (subset - 1) & mask) {
      if ((subset & firstBit) === 0 || subsetSums[subset] !== 0) continue;
      const groups = 1 + maxZeroSumGroups(mask ^ subset);
      if (groups > best) {
        best = groups;
        chosenGroup.set(mask, subset);
      }
    }
    if (!Number.isFinite(best)) throw new Error("Could not partition the group balances.");
    maxGroupsMemo.set(mask, best);
    return best;
  };

  const fullMask = subsetCount - 1;
  maxZeroSumGroups(fullMask);
  const groups: typeof unsettled[] = [];
  for (let mask = fullMask; mask !== 0;) {
    const groupMask = chosenGroup.get(mask);
    if (groupMask === undefined) throw new Error("Could not reconstruct the settlement plan.");
    groups.push(unsettled.filter((_, index) => (groupMask & (1 << index)) !== 0));
    mask ^= groupMask;
  }

  const settlements: Settlement[] = [];
  for (const group of groups) {
    const creditors = group
      .filter(person => person.balanceCents > 0)
      .map(person => ({ person: person.person, balanceCents: person.balanceCents }))
      .sort((a, b) => b.balanceCents - a.balanceCents || a.person.localeCompare(b.person));
    const debtors = group
      .filter(person => person.balanceCents < 0)
      .map(person => ({ person: person.person, balanceCents: -person.balanceCents }))
      .sort((a, b) => b.balanceCents - a.balanceCents || a.person.localeCompare(b.person));
    let creditorIndex = 0;
    let debtorIndex = 0;
    while (creditorIndex < creditors.length && debtorIndex < debtors.length) {
      const creditor = creditors[creditorIndex];
      const debtor = debtors[debtorIndex];
      const amountCents = Math.min(creditor.balanceCents, debtor.balanceCents);
      settlements.push({ from: debtor.person, to: creditor.person, amountCents });
      creditor.balanceCents -= amountCents;
      debtor.balanceCents -= amountCents;
      if (creditor.balanceCents === 0) creditorIndex++;
      if (debtor.balanceCents === 0) debtorIndex++;
    }
  }

  return {
    settlements,
    balances: [...balances.entries()]
      .map(([person, balanceCents]) => ({ person, balanceCents }))
      .sort((a, b) => a.person.localeCompare(b.person)),
    totalCents,
  };
}
