/**
 * Gate 2: Deterministic Gate - Deterministic calculators and parsers
 * 0 tokens (deterministic computation)
 *
 * Implements: 75% Attendance Guard, CGPA/SGPA Predictor, UPI/SMS Parser,
 * Hostel Split-Bill Minimizer, Calendar Generator, Contact Resolver
 */

/**
 * Simple hash function for cache key generation
 * Replaces the missing crypto module import
 */
function simpleHash(input: string): string {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    const char = input.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
  }
  return `0x${Math.abs(hash).toString(16).padStart(64, "0")}`;
}

// Export hashInput as alias for use in other modules
export const hashInput = simpleHash;

export interface DeterministicGateConfig {
  algorithm?: "sha256" | "blake3";
}

export interface AttendanceRecord {
  subject: string;
  attended: number;
  total: number;
  target?: number;
}

export interface CGPAPrediction {
  current_sgpa: number;
  target_sgpa: number;
  remaining_subjects: number;
  required_sgpa_per_subject: number;
  minimum_marks_needed: number;
}

export interface ExpenseSplit {
  payer: string;
  amount: number;
  participants: string[];
  owed_by?: Record<string, number>;
}

export interface CalendarEvent {
  title: string;
  start: string;
  end: string;
  location?: string;
  attendees?: string[];
}

export class DeterministicGate {
  private config: DeterministicGateConfig;

  constructor(config: DeterministicGateConfig = {}) {
    this.config = {
      algorithm: "sha256",
      ...config,
    };
  }

  // ==========================================================================
  // 75% Attendance Guard Calculator
  // ==========================================================================

  /**
   * Calculate attendance status and predict if target can be achieved
   */
  calculateAttendance(record: AttendanceRecord[]): {
    current_attendance: number;
    would_meet_75: boolean;
    classes_needed_to_attend: number;
    safe_bunk_days: number;
    recovery_days_needed: number;
  } {
    const totalAttended = record.reduce((sum, r) => sum + r.attended, 0);
    const totalClasses = record.reduce((sum, r) => sum + r.total, 0);
    const currentAtt = totalClasses > 0 ? (totalAttended / totalClasses) * 100 : 0;

    const classesNeeded = totalClasses > 0 && currentAtt < 75
      ? Math.ceil((totalClasses * 0.75 - totalAttended) / 0.25)
      : 0;
    const safeBunks = Math.max(
      0,
      Math.floor(totalAttended / 0.75 - totalClasses),
    );

    return {
      current_attendance: Number(currentAtt.toFixed(2)),
      would_meet_75: currentAtt >= 75,
      classes_needed_to_attend: classesNeeded,
      safe_bunk_days: safeBunks,
      recovery_days_needed: classesNeeded,
    };
  }

  /**
   * Predict CGPA based on current scores and target
   */
  predictCGPA(
    currentScores: number[],
    credits: number[],
    targetSGPA: number,
    remainingCredits: number
  ): CGPAPrediction {
    if (currentScores.length === 0) {
      return {
        current_sgpa: 0,
        target_sgpa: targetSGPA,
        remaining_subjects: 0,
        required_sgpa_per_subject: targetSGPA,
        minimum_marks_needed: targetSGPA * 10,
      };
    }

    const totalGrades = currentScores.reduce((sum, score, i) => sum + score * (credits[i] || 1), 0);
    const totalCredits = credits.reduce((sum, c) => sum + c, 0);
    const currentSGPA = totalCredits > 0 ? totalGrades / totalCredits : 0;

    const remainingSubjectCount = Math.ceil(remainingCredits / 4); // Assume 4 credits per subject
    const requiredTotalGrades = targetSGPA * (totalCredits + remainingCredits);
    const gradesNeededFromRemaining = requiredTotalGrades - totalGrades;
    const requiredSGPAForRemaining = remainingCredits > 0 ? gradesNeededFromRemaining / remainingCredits : 0;

    return {
      current_sgpa: Number(currentSGPA.toFixed(2)),
      target_sgpa: targetSGPA,
      remaining_subjects: remainingSubjectCount,
      required_sgpa_per_subject: Number(requiredSGPAForRemaining.toFixed(2)),
      minimum_marks_needed: Math.ceil(requiredSGPAForRemaining * 10),
    };
  }

  // ==========================================================================
  // UPI/SMS Expense Parser
  // ==========================================================================

  /**
   * Parse UPI payment SMS and extract transaction details
   */
  parseExpenseSMS(sms: string): {
    amount: number;
    currency: string;
    payer: string;
    payee: string;
    timestamp: string;
    reference: string;
  } | null {
    // UPI payment patterns
    const upiPatterns = [
      // Google Pay style
      /Rs\.?\s*(\d+(?:\.\d{1,2})?)\s*credited\s*to\s*your\s*account\s*via\s*UPI\s*from\s*(\S+)/i,
      // PhonePe style
      /(\d+(?:\.\d{1,2})?)\s*rupees\s*received\s*from\s*(\S+)\s*on\s*UPI/i,
      // Paytm style
      /Rs\s*(\d+(?:\.\d{1,2})?)\s*received\s*via\s*Paytm/i,
      // Generic UPI
      /([A-Z]{2,})\s*:\s*INR\s*(\d+(?:\.\d{1,2})?)/i,
    ];

    for (const pattern of upiPatterns) {
      const match = sms.match(pattern);
      if (match) {
        const amount = parseFloat(match[2] || match[1]);
        return {
          amount,
          currency: "INR",
          payer: match[1] || "",
          payee: match[2] || "",
          timestamp: "",
          reference: `UPI_${Date.now()}`,
        };
      }
    }

    // Amount extraction from any SMS
    const amountPattern = /(?:Rs\.?|INR|R\s?(\d+(?:\.\d{1,2})?))/i;
    const amountMatch = sms.match(amountPattern);

    if (amountMatch) {
      const amount = parseFloat(amountMatch[1] || amountMatch[0].replace(/\D/g, ""));
      return {
        amount,
        currency: "INR",
        payer: "",
        payee: "",
        timestamp: "",
        reference: `SMS_${Date.now()}`,
      };
    }

    return null;
  }

  /**
   * Parse expense line from any format
   */
  parseExpenseText(text: string): {
    amount: number;
    category: string;
    merchant: string;
    date: string;
  } | null {
    // Category keywords
    const categories = ["food", "fuel", "travel", "shop", "bill", "rent", "mobile", "netflix", "swiggy", "zomato", "amazon", "flipkart"];

    // Date patterns
    const datePattern = /(\d{1,2}[\/\-]\d{1,2}(?:[\/]\d{2,4})?)/;
    const amountPattern = /(?:Rs\.?|INR|\b)\s?(\d{3,}(?:\.\d{2})?)/;
    const merchantPattern = /(?:at\s+|from\s+|paid\s+to\s+|for\s+)([a-zA-Z0-9\s]+?)(?:,|\.|$)/i;

    const dateMatch = text.match(datePattern);
    const amountMatch = text.match(amountPattern);
    const merchantMatch = text.match(merchantPattern);

    const category = categories.find((cat) =>
      text.toLowerCase().includes(cat)
    ) || "misc";

    return {
      amount: amountMatch ? parseFloat(amountMatch[1]) : 0,
      category,
      merchant: merchantMatch ? merchantMatch[1].trim() : "unknown",
      date: dateMatch ? dateMatch[1] : new Date().toISOString().split("T")[0],
    };
  }

  // ==========================================================================
  // Hostel Split-Bill Minimizer
  // ==========================================================================

  /**
   * Minimize debts for group expense settlement
   * Uses cycle elimination algorithm
   */
  minimizeDebts(expenses: ExpenseSplit[]): Record<string, number> {
    // Net balance for each person
    const netBalances: Record<string, number> = {};

    for (const expense of expenses) {
      const share = expense.amount / expense.participants.length;

      if (!expense.owed_by) {
        // Payer paid for everyone
        for (const participant of expense.participants) {
          if (participant !== expense.payer) {
            netBalances[participant] = (netBalances[participant] || 0) + share;
            netBalances[expense.payer] = (netBalances[expense.payer] || 0) - share;
          }
        }
      } else {
        // Partial settlement
        for (const [person, amount] of Object.entries(expense.owed_by || {})) {
          netBalances[person] = (netBalances[person] || 0) - Number(amount);
        }
      }
    }

    // Collect positive (debtors) and negative (creditors) balances
    const creditors: [string, number][] = [];
    const debtors: [string, number][] = [];

    for (const [person, balance] of Object.entries(netBalances)) {
      if (balance > 0) {
        creditors.push([person, balance]);
      } else if (balance < 0) {
        debtors.push([person, -balance]);
      }
    }

    // Minimize transactions
    const settlements: Record<string, number> = {};
    creditors.sort((a, b) => b[1] - a[1]);
    debtors.sort((a, b) => b[1] - a[1]);

    let ci = 0, di = 0;
    while (ci < creditors.length && di < debtors.length) {
      const creditor = creditors[ci];
      const debtor = debtors[di];

      const amount = Math.min(creditor[1], debtor[1]);
      const key = `${debtor[0]}->${creditor[0]}`;
      settlements[key] = (settlements[key] || 0) + amount;

      creditor[1] -= amount;
      debtor[1] -= amount;

      if (creditor[1] < 0.01) ci++;
      if (debtor[1] < 0.01) di++;
    }

    return settlements;
  }

  // ==========================================================================
  // .ics Calendar Generator
  // ==========================================================================

  /**
   * Generate ICS calendar file content
   */
  generateICS(events: CalendarEvent[]): string {
    const header = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Kortexa//AI Calendar//EN
CALSCALE:GREGORIAN
`;

    let body = "";
    for (const event of events) {
      body += `BEGIN:VEVENT
SUMMARY:${event.title}
DTSTART:${this.toICSDateTime(event.start)}
DTEND:${this.toICSDateTime(event.end)}
`;
      if (event.location) {
        body += `LOCATION:${event.location}\n`;
      }
      if (event.attendees && event.attendees.length > 0) {
        body += `ATTENDEE:${event.attendees.join(";")}\n`;
      }
      body += `END:VEVENT\n`;
    }

    return header + body + "END:VCALENDAR";
  }

  private toICSDateTime(dateStr: string): string {
    const date = new Date(dateStr);
    return date.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  }

  // ==========================================================================
  // Contact Action Link Resolver
  // ==========================================================================

  /**
   * Generate action links for contacts
   */
  generateContactLinks(contact: {
    name: string;
    email?: string;
    phone?: string;
    whatsapp?: string;
    upi?: string;
  }): {
    gmail: string;
    whatsapp: string;
    upi: string;
    call: string;
    sms: string;
  } {
    const name = encodeURIComponent(contact.name);
    const email = contact.email ? encodeURIComponent(contact.email) : "";
    const phone = contact.phone ? contact.phone.replace(/\D/g, "") : "";
    const wp = contact.whatsapp ? contact.whatsapp.replace(/\D/g, "") : "";
    const upiId = contact.upi || "";

    return {
      gmail: email ? `https://mail.google.com/mail/?view=cm&fs=1&to=${email}&su=${name}&body=` : "",
      whatsapp: phone ? `https://wa.me/${phone}` : wp ? `https://wa.me/${wp}` : "",
      upi: upiId ? `upi://pay?pa=${upiId}&pn=${name}` : "",
      call: phone ? `tel:${phone}` : "",
      sms: phone ? `sms:${phone}` : "",
    };
  }

  // ==========================================================================
  // Hash Functions (for caching)
  // ==========================================================================

  /**
   * Generate SHA-256 hash for cache key
   */
  generateHash(input: string): string {
    // Simple hash implementation for Cloudflare Workers
    let hash = 0;
    for (let i = 0; i < input.length; i++) {
      const char = input.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32bit integer
    }
    return `0x${Math.abs(hash).toString(16).padStart(8, "0")}`;
  }

  /**
   * Normalize question for cache lookup
   */
  normalizeQuestion(question: string): string {
    return question
      .toLowerCase()
      .replace(/[.,!?;:]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }
}

function normalizeArithmeticExpression(prompt: string): string | null {
  const source = extractMathExpression(prompt);
  if (!source || source.length > 256) return null;

  const normalized = source
    .replace(/\b(?:plus|added to)\b/gi, "+")
    .replace(/\bminus\b/gi, "-")
    .replace(/\b(?:times|multiplied by)\b/gi, "*")
    .replace(/\b(?:divided by|over)\b/gi, "/")
    .replace(/\b(?:the\s+)?square root of\s+(\d+(?:\.\d+)?)/gi, "sqrt($1)")
    .replace(/\bsqrt\s+(\d+(?:\.\d+)?)/gi, "sqrt($1)")
    .replace(/[×·]/g, "*")
    .replace(/[÷∕]/g, "/")
    .replace(/[−–]/g, "-")
    .replace(/π/gi, "pi")
    .replace(/([0-9)])\s*(?=[a-zA-Z(])/g, "$1*")
    .replace(/\)\s*(?=[0-9])/g, ")*")
    .replace(/\s+/g, "");
  if (!/^[0-9a-zA-Z.+\-*/%^(),]*$/.test(normalized)) return null;

  return normalized;
}

export function solveArithmeticPrompt(prompt: string): string | null {
  const normalized = normalizeArithmeticExpression(prompt);
  // Fast path only for exact integer operations. SymPy handles fractions,
  // constants, powers and expressions outside the safe integer range.
  if (!normalized || !/^[0-9()+*-]+$/.test(normalized) || normalized.includes("**")) return null;

  const tokens = normalized.match(/\d+(?:\.\d*)?|\.\d+|[a-zA-Z]+|\*\*|[()+\-*/%^,]/g);
  if (!tokens || tokens.join("") !== normalized.replace(/\s+/g, "") || tokens.length > 128) {
    return null;
  }

  let position = 0;
  const parseExpression = (): number => {
    let value = parseTerm();
    while (tokens[position] === "+" || tokens[position] === "-") {
      const operator = tokens[position++];
      const right = parseTerm();
      value = operator === "+" ? value + right : value - right;
      if (!Number.isSafeInteger(value)) throw new Error("Integer exceeds the safe range");
    }
    return value;
  };
  const parseTerm = (): number => {
    let value = parseUnary();
    while (tokens[position] === "*") {
      position++;
      value *= parseUnary();
      if (!Number.isSafeInteger(value)) throw new Error("Integer exceeds the safe range");
    }
    return value;
  };
  const parseUnary = (): number => {
    if (tokens[position] === "+") {
      position++;
      return parseUnary();
    }
    if (tokens[position] === "-") {
      position++;
      return -parseUnary();
    }
    return parsePrimary();
  };
  const parsePrimary = (): number => {
    const token = tokens[position++];
    if (token === "(") {
      const value = parseExpression();
      if (tokens[position++] !== ")") throw new Error("Unbalanced parentheses");
      return value;
    }
    if (!token || !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(token)) {
      throw new Error("Invalid arithmetic expression");
    }
    const value = Number(token);
    if (!Number.isSafeInteger(value)) throw new Error("Integer exceeds the safe range");
    return value;
  };

  try {
    const value = parseExpression();
    if (position !== tokens.length || !Number.isFinite(value)) return null;
    return String(value);
  } catch {
    return null;
  }
}

export interface MathRequest {
  operation: "simplify" | "solve" | "diff" | "integrate";
  expression: string;
  variable: string;
}

export function parseMathRequest(prompt: string): MathRequest | null {
  let text = prompt.trim();
  if (!text || text.length > 512 || solveArithmeticPrompt(text) !== null) return null;

  text = text
    .replace(/^use the math solver feature to help me with:\s*/i, "")
    .replace(/^solve this mathematical problem step by step:\s*/i, "")
    .replace(/^math solver:\s*/i, "")
    .trim()
    .replace(/[×·]/g, "*")
    .replace(/[÷∕]/g, "/")
    .replace(/[−–]/g, "-")
    .replace(/π/gi, "pi")
    .replace(/[?;]+$/, "")
    .trim();

  const arithmetic = normalizeArithmeticExpression(text);
  if (arithmetic && /^[0-9a-zA-Z.+%*/^(),-]+$/.test(arithmetic) && /\d/.test(arithmetic) &&
      !/^[a-z]+\d+$/i.test(arithmetic) &&
      /^(?:(?:pi|sqrt|log|ln|sin|cos|tan|exp|abs|floor|ceil|round)(?=\b|\()|[0-9e.+%*/^(),-])+$/i.test(arithmetic)) {
    return { operation: "simplify", expression: arithmetic, variable: "x" };
  }

  let operation: MathRequest["operation"] = "simplify";
  let variable = "x";
  let expression = text;

  const derivative = text.match(/^(?:(?:what\s+is\s+)?(?:the\s+)?(?:differentiate|derivative\s+of)|find\s+the\s+derivative\s+of|d\/d([a-z]))\s*:?\s*(.+?)(?:\s+with\s+respect\s+to\s+([a-z]))?$/i);
  const integral = text.match(/^(?:(?:what\s+is\s+)?(?:the\s+)?(?:integrate|integral\s+of)|find\s+the\s+integral\s+of)\s*:?\s*(.+?)(?:\s+with\s+respect\s+to\s+([a-z]))?$/i);
  const equation = text.match(/^(?:please\s+)?(?:solve|find\s+the\s+roots?\s+of)\s*(?:for\s+([a-z])\s*)?:?\s*(.+)$/i);

  if (derivative) {
    operation = "diff";
    variable = (derivative[1] || derivative[3] || "x").toLowerCase();
    expression = derivative[2];
  } else if (integral) {
    operation = "integrate";
    variable = (integral[2] || "x").toLowerCase();
    expression = integral[1];
  } else if (equation) {
    operation = "solve";
    variable = (equation[1] || "x").toLowerCase();
    expression = equation[2];
  } else {
    const simplify = text.match(/^(?:simplify|evaluate)\s*:?\s*(.+)$/i);
    const whatIs = text.match(/^(?:what\s+is|compute)\s+(.+)$/i);
    if (simplify) expression = simplify[1];
    else if (whatIs) expression = whatIs[1];
    else if (text.includes("=")) operation = "solve";
    else if (!/[=^%*/+\-]|\d\s*[a-z]\b|\b(?:sqrt|sin|cos|tan|log|ln|integral|derivative)\b/i.test(text)) return null;
  }

  expression = expression.replace(/^solve\s*:\s*/i, "");
  expression = expression.trim().replace(/[?;]+$/, "").trim();
  if (!expression || expression.length > 256) return null;
  if (!/[0-9=+%*^/(){}\\-]/.test(expression) && !/^[a-z]$/i.test(expression)) return null;
  if (!/^[a-zA-Z0-9_+%\-*/^().=,{}\\\s]+$/.test(expression)) return null;
  if (operation === "solve" && !expression.includes("=")) expression = `${expression}=0`;

  return { operation, expression, variable };
}

function extractMathExpression(prompt: string): string | null {
  const text = prompt.trim().replace(/[?;]+$/, "").trim();
  const match = text.match(/^(?:(?:please\s+)?(?:solve|calculate|evaluate|compute)\s*:?\s*|what\s+is\s+|what's\s+)/i);
  const expression = (match ? text.slice(match[0].length) : text).trim();
  return /^[0-9a-zA-Z.+\-*/%^×·÷∕−–π()\s,]+$/.test(expression)
    ? expression
    : null;
}

const UNIT_ALIASES: Record<string, { category: string; factor?: number; symbol: string }> = {
  mm: { category: "length", factor: 0.001, symbol: "mm" },
  millimeter: { category: "length", factor: 0.001, symbol: "mm" },
  millimeters: { category: "length", factor: 0.001, symbol: "mm" },
  cm: { category: "length", factor: 0.01, symbol: "cm" },
  centimeter: { category: "length", factor: 0.01, symbol: "cm" },
  centimeters: { category: "length", factor: 0.01, symbol: "cm" },
  m: { category: "length", factor: 1, symbol: "m" },
  meter: { category: "length", factor: 1, symbol: "m" },
  meters: { category: "length", factor: 1, symbol: "m" },
  km: { category: "length", factor: 1000, symbol: "km" },
  kilometer: { category: "length", factor: 1000, symbol: "km" },
  kilometers: { category: "length", factor: 1000, symbol: "km" },
  in: { category: "length", factor: 0.0254, symbol: "in" },
  inch: { category: "length", factor: 0.0254, symbol: "in" },
  inches: { category: "length", factor: 0.0254, symbol: "in" },
  ft: { category: "length", factor: 0.3048, symbol: "ft" },
  foot: { category: "length", factor: 0.3048, symbol: "ft" },
  feet: { category: "length", factor: 0.3048, symbol: "ft" },
  mi: { category: "length", factor: 1609.344, symbol: "mi" },
  mile: { category: "length", factor: 1609.344, symbol: "mi" },
  miles: { category: "length", factor: 1609.344, symbol: "mi" },
  mg: { category: "mass", factor: 0.001, symbol: "mg" },
  milligram: { category: "mass", factor: 0.001, symbol: "mg" },
  milligrams: { category: "mass", factor: 0.001, symbol: "mg" },
  g: { category: "mass", factor: 1, symbol: "g" },
  gram: { category: "mass", factor: 1, symbol: "g" },
  grams: { category: "mass", factor: 1, symbol: "g" },
  kg: { category: "mass", factor: 1000, symbol: "kg" },
  kilogram: { category: "mass", factor: 1000, symbol: "kg" },
  kilograms: { category: "mass", factor: 1000, symbol: "kg" },
  lb: { category: "mass", factor: 453.59237, symbol: "lb" },
  lbs: { category: "mass", factor: 453.59237, symbol: "lb" },
  pound: { category: "mass", factor: 453.59237, symbol: "lb" },
  pounds: { category: "mass", factor: 453.59237, symbol: "lb" },
  s: { category: "time", factor: 1, symbol: "s" },
  sec: { category: "time", factor: 1, symbol: "s" },
  second: { category: "time", factor: 1, symbol: "s" },
  seconds: { category: "time", factor: 1, symbol: "s" },
  min: { category: "time", factor: 60, symbol: "min" },
  minute: { category: "time", factor: 60, symbol: "min" },
  minutes: { category: "time", factor: 60, symbol: "min" },
  h: { category: "time", factor: 3600, symbol: "h" },
  hr: { category: "time", factor: 3600, symbol: "h" },
  hour: { category: "time", factor: 3600, symbol: "h" },
  hours: { category: "time", factor: 3600, symbol: "h" },
  day: { category: "time", factor: 86400, symbol: "day" },
  days: { category: "time", factor: 86400, symbol: "day" },
  ml: { category: "volume", factor: 0.001, symbol: "ml" },
  milliliter: { category: "volume", factor: 0.001, symbol: "ml" },
  milliliters: { category: "volume", factor: 0.001, symbol: "ml" },
  l: { category: "volume", factor: 1, symbol: "l" },
  liter: { category: "volume", factor: 1, symbol: "l" },
  liters: { category: "volume", factor: 1, symbol: "l" },
  c: { category: "temperature", symbol: "°C" },
  "°c": { category: "temperature", symbol: "°C" },
  celsius: { category: "temperature", symbol: "°C" },
  f: { category: "temperature", symbol: "°F" },
  "°f": { category: "temperature", symbol: "°F" },
  fahrenheit: { category: "temperature", symbol: "°F" },
  k: { category: "temperature", symbol: "K" },
  kelvin: { category: "temperature", symbol: "K" },
};

export function convertUnitPrompt(prompt: string): string | null {
  const text = prompt
    .trim()
    .replace(/^(?:please\s+)?(?:convert|what\s+is|how\s+many)\s+/i, "")
    .replace(/[?.!]+$/, "");
  const match = text.match(/^(-?(?:\d+(?:\.\d+)?|\.\d+))\s*([a-z°]+)\s+(?:to|into|in)\s+([a-z°]+)$/i);
  if (!match) return null;

  const value = Number(match[1]);
  const source = UNIT_ALIASES[match[2].toLowerCase()];
  const target = UNIT_ALIASES[match[3].toLowerCase()];
  if (!Number.isFinite(value) || !source || !target || source.category !== target.category) {
    return null;
  }

  let converted: number;
  if (source.category === "temperature") {
    const celsius = source.symbol === "°F"
      ? (value - 32) * 5 / 9
      : source.symbol === "K"
        ? value - 273.15
        : value;
    converted = target.symbol === "°F"
      ? celsius * 9 / 5 + 32
      : target.symbol === "K"
        ? celsius + 273.15
        : celsius;
  } else {
    converted = value * (source.factor || 1) / (target.factor || 1);
  }

  return `${value} ${source.symbol} = ${Number(converted.toPrecision(10))} ${target.symbol}`;
}

export function lookupFormulaPrompt(prompt: string): string | null {
  if (!/\b(?:formula|equation)\b/i.test(prompt)) return null;
  const text = prompt.toLowerCase();
  const formulas: Array<[RegExp, string]> = [
    [/\barea\b.*\bcircle\b|\bcircle\b.*\barea\b/, "Area of a circle: A = πr²"],
    [/\b(?:circumference|perimeter)\b.*\bcircle\b|\bcircle\b.*\b(?:circumference|perimeter)\b/, "Circumference of a circle: C = 2πr"],
    [/\barea\b.*\brectangle\b|\brectangle\b.*\barea\b/, "Area of a rectangle: A = length × width"],
    [/\bperimeter\b.*\brectangle\b|\brectangle\b.*\bperimeter\b/, "Perimeter of a rectangle: P = 2(length + width)"],
    [/\barea\b.*\bsquare\b|\bsquare\b.*\barea\b/, "Area of a square: A = side²"],
    [/\bperimeter\b.*\bsquare\b|\bsquare\b.*\bperimeter\b/, "Perimeter of a square: P = 4 × side"],
    [/\barea\b.*\btriangle\b|\btriangle\b.*\barea\b/, "Area of a triangle: A = ½ × base × height"],
    [/\bpythagorean\b|\bright triangle\b/, "Pythagorean theorem: a² + b² = c²"],
    [/\bsimple interest\b/, "Simple interest: SI = (principal × rate × time) / 100"],
    [/\bcompound interest\b/, "Compound amount: A = P(1 + r/n)^(nt); compound interest: CI = A - P"],
    [/\bspeed\b.*\bdistance\b|\bdistance\b.*\bspeed\b/, "Speed = distance / time"],
  ];
  return formulas.find(([pattern]) => pattern.test(text))?.[1] || null;
}

export function formatJsonPrompt(prompt: string): string | null {
  const match = prompt.match(
    /^\s*(?:please\s+)?(?:format|pretty[- ]print|beautify)\s+(?:this\s+)?json\s*:\s*([\s\S]+?)\s*$/i,
  );
  if (!match) return null;

  const json = match[1]
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  try {
    return JSON.stringify(JSON.parse(json), null, 2);
  } catch {
    return null;
  }
}

function parseIsoDateUtc(value: string): Date | null {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

export function solveDatePrompt(prompt: string, now: Date = new Date()): string | null {
  const text = prompt
    .trim()
    .replace(/^(?:please\s+)?(?:calculate|compute|find|what(?:'s|\s+is|\s+date\s+is))\s+/i, "")
    .replace(/[?.!]+$/, "")
    .trim();

  const betweenMatch = text.match(
    /^(?:how\s+many\s+)?days\s+(?:between|from)\s+(\d{4}-\d{2}-\d{2})\s+(?:and|to)\s+(\d{4}-\d{2}-\d{2})$/i,
  );
  if (betweenMatch) {
    const start = parseIsoDateUtc(betweenMatch[1]);
    const end = parseIsoDateUtc(betweenMatch[2]);
    if (!start || !end) return null;
    const diffDays = Math.round((end.getTime() - start.getTime()) / 86_400_000);
    return `${Math.abs(diffDays)} day(s) between ${betweenMatch[1]} and ${betweenMatch[2]}${diffDays < 0 ? " (reverse order)" : ""}`;
  }

  const offsetMatch = text.match(
    /^(\d{1,5})\s+days?\s+(after|before|from)\s+(\d{4}-\d{2}-\d{2})$/i,
  );
  if (offsetMatch) {
    const days = Number(offsetMatch[1]);
    const direction = offsetMatch[2].toLowerCase() === "before" ? -1 : 1;
    const base = parseIsoDateUtc(offsetMatch[3]);
    if (!base || !Number.isSafeInteger(days)) return null;
    const target = new Date(base.getTime() + direction * days * 86_400_000);
    return `${target.toISOString().slice(0, 10)} (${target.toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" })})`;
  }

  const untilMatch = text.match(/^(?:how\s+many\s+)?days\s+(?:until|till|to)\s+(\d{4}-\d{2}-\d{2})$/i);
  if (untilMatch) {
    const target = parseIsoDateUtc(untilMatch[1]);
    if (!target) return null;
    const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const diffDays = Math.round((target.getTime() - todayUtc) / 86_400_000);
    const todayStr = new Date(todayUtc).toISOString().slice(0, 10);
    if (diffDays === 0) return `${untilMatch[1]} is today (${todayStr}).`;
    return diffDays > 0
      ? `${diffDays} day(s) from ${todayStr} until ${untilMatch[1]}.`
      : `${Math.abs(diffDays)} day(s) since ${untilMatch[1]} (today is ${todayStr}).`;
  }

  return null;
}

export function testRegexPrompt(prompt: string): string | null {
  const match = prompt.match(
    /^\s*(?:please\s+)?(?:test|match|check)\s+regex\s*:\s*\/(.+?)\/([gimsuy]*)\s+(?:on|against)\s+([\s\S]+?)\s*$/i,
  );
  if (!match) return null;

  const pattern = match[1];
  const flags = [...new Set(match[2].replace(/y/g, ""))].join("");
  let sample = match[3].trim();
  if ((sample.startsWith('"') && sample.endsWith('"')) || (sample.startsWith("'") && sample.endsWith("'"))) {
    sample = sample.slice(1, -1);
  }
  if (!pattern || pattern.length > 120 || sample.length > 1000) return null;
  if (/\((?:[^()\\]|\\.)*[+*](?:[^()\\]|\\.)*\)[+*{]/.test(pattern)) return null;

  try {
    const regex = new RegExp(pattern, flags);
    if (flags.includes("g")) {
      const matches = Array.from(sample.matchAll(regex)).slice(0, 20).map(item => item[0]);
      return matches.length > 0
        ? `Matched (${matches.length}): ${matches.map(item => JSON.stringify(item)).join(", ")}`
        : "No matches found.";
    }
    const found = regex.exec(sample);
    return found ? `Matched: ${JSON.stringify(found[0])}` : "No matches found.";
  } catch (error) {
    return `Invalid regex: ${error instanceof Error ? error.message : "syntax error"}`;
  }
}
export function parseCGPAContext(prompt: string): {
  currentGpa: number;
  completedCredits: number;
  target: number;
  remainingCredits: number;
} | null {
  const scorePattern = "(10(?:\\.0+)?|[0-9](?:\\.\\d+)?)";
  const currentGpa = prompt.match(new RegExp(
    `\\b(?:current|latest)\\s+(?:cgpa|sgpa|gpa)\\s*[:=]?\\s*${scorePattern}`,
    "i",
  ));
  const completedCredits = prompt.match(
    /\b(?:completed|current|earned)\s+credits?\s*[:=]?\s*(\d+(?:\.\d+)?)/i,
  );
  const target = prompt.match(new RegExp(
    `\\b(?:target|goal)\\s*(?:cgpa|sgpa|gpa)?\\s*[:=]?\\s*${scorePattern}`,
    "i",
  ));
  const remainingCredits = prompt.match(
    /\b(?:remaining|upcoming)\s+credits?\s*[:=]?\s*(\d+(?:\.\d+)?)/i,
  );
  if (!currentGpa || !completedCredits || !target || !remainingCredits) return null;

  const parsed = {
    currentGpa: Number(currentGpa[1]),
    completedCredits: Number(completedCredits[1]),
    target: Number(target[1]),
    remainingCredits: Number(remainingCredits[1]),
  };
  if (
    !Object.values(parsed).every(Number.isFinite) ||
    parsed.currentGpa < 0 || parsed.currentGpa > 10 ||
    parsed.target < 0 || parsed.target > 10 ||
    parsed.completedCredits <= 0 || parsed.completedCredits > 2000 ||
    parsed.remainingCredits < 0 || parsed.remainingCredits > 2000
  ) {
    return null;
  }
  return parsed;
}

export function resolveDeterministicClause(
  clause: string,
  mode: "student" | "family",
  deterministic = new DeterministicGate(),
): string | null {
  if (/^(?:please )?(?:split|settle) (?:the |a |our |my )?(?:bill|expenses|balances)\b/i.test(clause)) {
    return "AIM|Open Split Bill Settler and enter each expense, payer, and participant for an exact settlement.";
  }
  if (/\b(?:build|create|generate|export|download)\b[^.!?]*\.ics\b/i.test(clause)) {
    return "AIM|Open .ics Calendar and enter the event title and times to generate the calendar file.";
  }
  const attendanceMatch = clause.match(/\b(\d{1,4})\s*(?:\/|(?:out\s+of)|of)\s*(\d{1,4})\b/);
  if (mode === "student" && attendanceMatch && /\b(?:attendance|attended|classes?|bunk)\b/i.test(clause)) {
    const attended = Number(attendanceMatch[1]);
    const total = Number(attendanceMatch[2]);
    if (total > 0 && attended <= total) {
      const attendance = deterministic.calculateAttendance([{ subject: "inline", attended, total, target: 75 }]);
      return [
        `AIM|Current attendance: ${attendance.current_attendance}% (${attended}/${total} classes).`,
        `ALGO|${attendance.would_meet_75
          ? `At the 75% target, up to ${attendance.safe_bunk_days} additional absences are safe.`
          : `Attend ${attendance.classes_needed_to_attend} consecutive classes to reach 75%.`}`,
      ].join("\n");
    }
    return "AIM|Enter valid class counts. Classes attended must be between zero and the total.";
  }

  if (mode === "student" && /\b(?:cgpa|sgpa|gpa)\b/i.test(clause)) {
    const input = parseCGPAContext(clause);
    if (input) {
      const prediction = deterministic.predictCGPA(
        [input.currentGpa], [input.completedCredits], input.target, input.remainingCredits,
      );
      return [
        `AIM|Current GPA: ${prediction.current_sgpa}; target GPA: ${prediction.target_sgpa}.`,
        `ALGO|Required GPA across the remaining ${input.remainingCredits} credits: ${prediction.required_sgpa_per_subject}. Approximate minimum marks: ${prediction.minimum_marks_needed}.`,
      ].join("\n");
    }
  }

  if (/^(?:please )?(?:predict|calculate|compute) (?:my |the )?(?:cgpa|sgpa|gpa)\b/i.test(clause)) {
    return "AIM|Enter your current GPA, completed credits, target GPA, and remaining credits to calculate the required GPA.";
  }
  const arithmetic = solveArithmeticPrompt(clause);
  if (arithmetic !== null) return `AIM|${clause.trim()} = ${arithmetic}`;
  const conversion = convertUnitPrompt(clause);
  if (conversion !== null) return `AIM|${conversion}`;
  const json = formatJsonPrompt(clause);
  if (json !== null) return `AIM|${json}`;
  const formula = lookupFormulaPrompt(clause);
  if (formula !== null) return `AIM|${formula}`;
  const date = solveDatePrompt(clause);
  if (date !== null) return `AIM|${date}`;
  const regex = testRegexPrompt(clause);
  if (regex !== null) return `AIM|${regex}`;
  return null;
}


export function formatStudyCards(text: string): string | null {
  const cards = text.trim().replace(
    /^(?:[-*]\s+)?\s*(DEF(?:INITION)?|RULE|EX(?:AMPLE)?)\s*[:|]\s*/gim,
    (_, label: string) => `${({ definition: "DEF", example: "EX" } as Record<string, string>)[label.toLowerCase()] ?? label.toUpperCase()}|`,
  );
  const start = cards.search(/^(?:DEF|RULE|EX)\|\S/m);
  return start >= 0 ? cards.slice(start) : null;
}
