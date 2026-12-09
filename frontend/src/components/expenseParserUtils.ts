export const expenseCategories = [
  "Food",
  "Groceries",
  "Transport",
  "Fuel",
  "Shopping",
  "Bills",
  "Rent",
  "Subscriptions",
  "Health",
  "Education",
  "Other",
] as const;

export type ExpenseCategory = (typeof expenseCategories)[number];

export interface ParsedExpense {
  amount: number;
  category: ExpenseCategory;
  merchant: string;
  date: string;
}

function localDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseTransactionDate(text: string, fallbackDate: Date): string {
  const isoMatch = text.match(/\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/);
  const localMatch = text.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b/);
  const yearFirst = isoMatch !== null;
  const match = isoMatch ?? localMatch;
  if (!match) return localDateString(fallbackDate);

  const year = Number(yearFirst ? match[1] : match[3]);
  const month = Number(match[2]);
  const day = Number(yearFirst ? match[3] : match[1]);
  const fullYear = year < 100 ? 2000 + year : year;
  const date = new Date(Date.UTC(fullYear, month - 1, day));
  if (
    date.getUTCFullYear() !== fullYear ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return localDateString(fallbackDate);
  }
  return `${fullYear}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function inferCategory(text: string): ExpenseCategory {
  const normalized = text.toLowerCase();
  if (/\b(grocery|groceries|supermarket|vegetables|produce)\b/.test(normalized)) return "Groceries";
  if (/\b(fuel|petrol|diesel|gas station)\b/.test(normalized)) return "Fuel";
  if (/\b(uber|ola|taxi|cab|flight|airline|train|metro|bus|travel)\b/.test(normalized)) return "Transport";
  if (/\b(rent|landlord)\b/.test(normalized)) return "Rent";
  if (/\b(electricity|water bill|internet|broadband|utility|bill payment)\b/.test(normalized)) return "Bills";
  if (/\b(netflix|subscription|spotify|prime video)\b/.test(normalized)) return "Subscriptions";
  if (/\b(pharmacy|hospital|clinic|doctor|medical|health)\b/.test(normalized)) return "Health";
  if (/\b(course|tuition|school|college|education|books)\b/.test(normalized)) return "Education";
  if (/\b(swiggy|zomato|restaurant|cafe|coffee|food|dining|lunch|dinner)\b/.test(normalized)) return "Food";
  if (/\b(shop|shopping|amazon|flipkart|retail|store|purchase)\b/.test(normalized)) return "Shopping";
  return "Other";
}

function extractMerchant(text: string): string {
  const labeled = text.match(/\bmerchant\s*[:=]\s*([^\n,;.]+)/i);
  const named = text.match(
    /\b(?:paid\s+to|sent\s+to|transferred\s+to|at|to)\s+([A-Za-z0-9][A-Za-z0-9 &'().-]{0,39}?)(?=\s+(?:via|using|on|ref(?:erence)?|txn|transaction|upi|for|from|account|by)\b|[,;.\n]|$)/i,
  );
  const value = (labeled?.[1] ?? named?.[1])?.trim();
  if (value) return value;

  const knownMerchant = text.match(/\b(Swiggy|Zomato|Amazon|Flipkart|Netflix|Spotify|Uber|Ola|Paytm|PhonePe|Google Pay)\b/i);
  return knownMerchant?.[1] ?? "";
}

export function parseExpenseText(text: string, now = new Date()): ParsedExpense | null {
  const normalized = text.trim();
  if (!normalized) return null;

  const amountMatch =
    normalized.match(/(?:₹|INR\b|Rs\.?)\s*([0-9][0-9,]*(?:\.\d{1,2})?)/i) ??
    normalized.match(/\b(?:amount|paid|spent|debited|withdrawn)\b\s*(?:(?:is|of|was|:|=)\s*)?(?:₹|INR\b|Rs\.?)?\s*([0-9][0-9,]*(?:\.\d{1,2})?)/i);
  const amount = amountMatch ? Number(amountMatch[1].replace(/,/g, "")) : Number.NaN;
  if (!Number.isFinite(amount) || amount <= 0) return null;

  return {
    amount,
    category: inferCategory(normalized),
    merchant: extractMerchant(normalized),
    date: parseTransactionDate(normalized, now),
  };
}
