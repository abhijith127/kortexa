/**
 * Kortexa zero-token math engine (Layer 2: deterministic execution).
 *
 * Exact rational arithmetic (bigint) with a float fallback, a small expression
 * parser, linear / quadratic equations, linear systems and common word
 * problems. Returns null for anything it cannot fully parse so the caller can
 * route to the symbolic service or an LLM instead of guessing.
 */

// ---------- Rational numbers ----------
const gcdBig = (a: bigint, b: bigint): bigint => {
  a = a < 0n ? -a : a; b = b < 0n ? -b : b;
  while (b) [a, b] = [b, a % b];
  return a;
};

export class Rational {
  readonly n: bigint;
  readonly d: bigint;
  constructor(n: bigint, d: bigint = 1n) {
    if (d === 0n) throw new MathError("Division by zero is undefined.");
    if (d < 0n) { n = -n; d = -d; }
    const g = gcdBig(n, d) || 1n;
    this.n = n / g; this.d = d / g;
  }
  static of(value: string | number | bigint): Rational {
    if (typeof value === "bigint") return new Rational(value);
    const text = String(value);
    const [whole, frac = ""] = text.split(".");
    return new Rational(BigInt((whole || "0") + frac), 10n ** BigInt(frac.length));
  }
  add(o: Rational) { return new Rational(this.n * o.d + o.n * this.d, this.d * o.d); }
  sub(o: Rational) { return new Rational(this.n * o.d - o.n * this.d, this.d * o.d); }
  mul(o: Rational) { return new Rational(this.n * o.n, this.d * o.d); }
  div(o: Rational) { return new Rational(this.n * o.d, this.d * o.n); }
  neg() { return new Rational(-this.n, this.d); }
  isZero() { return this.n === 0n; }
  isInt() { return this.d === 1n; }
  pow(e: bigint): Rational {
    if (e < 0n) return new Rational(1n).div(this.pow(-e));
    if (e > 4096n) throw new MathError("Exponent is too large to compute exactly.");
    return new Rational(this.n ** e, this.d ** e);
  }
  toNumber() { return Number(this.n) / Number(this.d); }
}

export class MathError extends Error {}

// A value is exact when every step stayed rational.
type Value = { exact: Rational | null; approx: number };
const exact = (r: Rational): Value => ({ exact: r, approx: r.toNumber() });
const approx = (x: number): Value => {
  if (!Number.isFinite(x)) throw new MathError("The result is undefined or too large.");
  return { exact: null, approx: x };
};

// ---------- Tokenizer ----------
type Token = { kind: "num"; text: string } | { kind: "id"; text: string } | { kind: "op"; text: string };
const functions = new Set(["sqrt", "cbrt", "log", "ln", "sin", "cos", "tan", "asin", "acos", "atan", "abs", "floor", "ceil", "round", "exp"]);
const constants = new Set(["pi", "e"]);

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  const re = /\s*(?:(\d+(?:\.\d+)?|\.\d+)|([a-z]+)|(\*\*|[-+*/^(),!%=]))/giy;
  let match: RegExpExecArray | null;
  let index = 0;
  while (index < source.length) {
    re.lastIndex = index;
    match = re.exec(source);
    if (!match || match[0].length === 0) {
      if (/^\s*$/.test(source.slice(index))) break;
      throw new MathError("Unrecognised symbol.");
    }
    index = re.lastIndex;
    if (match[1]) tokens.push({ kind: "num", text: match[1] });
    else if (match[2]) {
      const word = match[2].toLowerCase();
      if (functions.has(word) || constants.has(word)) tokens.push({ kind: "id", text: word });
      else for (const letter of word) tokens.push({ kind: "id", text: letter }); // xy → x*y
    } else tokens.push({ kind: "op", text: match[3] === "**" ? "^" : match[3] });
  }
  // Implicit multiplication: 2x, 2(…), )(, x(…), )x, x y
  const out: Token[] = [];
  for (const token of tokens) {
    const prev = out.at(-1);
    const prevEnds = prev && (prev.kind === "num" || (prev.kind === "id" && !functions.has(prev.text)) || (prev.kind === "op" && (prev.text === ")" || prev.text === "!" || prev.text === "%")));
    const curStarts = token.kind === "num" || token.kind === "id" || (token.kind === "op" && token.text === "(");
    if (prevEnds && curStarts) out.push({ kind: "op", text: "*" });
    out.push(token);
  }
  return out;
}

// ---------- AST ----------
type Node =
  | { t: "num"; v: Rational }
  | { t: "const"; name: string }
  | { t: "var"; name: string }
  | { t: "neg"; a: Node }
  | { t: "bin"; op: "+" | "-" | "*" | "/" | "^"; a: Node; b: Node }
  | { t: "fn"; name: string; a: Node }
  | { t: "fact"; a: Node }
  | { t: "pct"; a: Node };

function parse(tokens: Token[]): Node {
  let i = 0;
  const peek = () => tokens[i];
  const isOp = (text: string) => peek()?.kind === "op" && peek()!.text === text;
  const expect = (text: string) => { if (!isOp(text)) throw new MathError(`Expected "${text}".`); i++; };

  const expr = (): Node => {
    let node = term();
    while (isOp("+") || isOp("-")) { const op = tokens[i++].text as "+" | "-"; node = { t: "bin", op, a: node, b: term() }; }
    return node;
  };
  const term = (): Node => {
    let node = unary();
    while (isOp("*") || isOp("/")) { const op = tokens[i++].text as "*" | "/"; node = { t: "bin", op, a: node, b: unary() }; }
    return node;
  };
  const unary = (): Node => {
    if (isOp("-")) { i++; return { t: "neg", a: unary() }; }
    if (isOp("+")) { i++; return unary(); }
    return power();
  };
  const power = (): Node => {
    const base = postfix();
    if (isOp("^")) { i++; return { t: "bin", op: "^", a: base, b: unary() }; } // right-assoc
    return base;
  };
  const postfix = (): Node => {
    let node = primary();
    while (isOp("!") || isOp("%")) node = tokens[i++].text === "!" ? { t: "fact", a: node } : { t: "pct", a: node };
    return node;
  };
  const primary = (): Node => {
    const token = peek();
    if (!token) throw new MathError("The expression ended early.");
    if (token.kind === "num") { i++; return { t: "num", v: Rational.of(token.text) }; }
    if (token.kind === "id") {
      i++;
      if (functions.has(token.text)) {
        if (isOp("(")) { i++; const a = expr(); expect(")"); return { t: "fn", name: token.text, a }; }
        return { t: "fn", name: token.text, a: postfix() }; // sqrt 16, sin 30
      }
      if (constants.has(token.text)) return { t: "const", name: token.text };
      return { t: "var", name: token.text };
    }
    if (token.text === "(") { i++; const node = expr(); expect(")"); return node; }
    throw new MathError(`Unexpected "${token.text}".`);
  };
  const node = expr();
  if (i !== tokens.length) throw new MathError(`Unexpected "${tokens[i].text}".`);
  return node;
}

// ---------- Numeric evaluation ----------
const toRadians = (x: number, degrees: boolean) => degrees ? x * Math.PI / 180 : x;
const exactTrig: Record<string, Record<number, Rational>> = {
  sin: { 0: new Rational(0n), 30: new Rational(1n, 2n), 90: new Rational(1n), 150: new Rational(1n, 2n), 180: new Rational(0n), 270: new Rational(-1n), 360: new Rational(0n) },
  cos: { 0: new Rational(1n), 60: new Rational(1n, 2n), 90: new Rational(0n), 120: new Rational(-1n, 2n), 180: new Rational(-1n), 270: new Rational(0n), 360: new Rational(1n) },
  tan: { 0: new Rational(0n), 45: new Rational(1n), 135: new Rational(-1n), 180: new Rational(0n) },
};

function evaluate(node: Node, degrees: boolean): Value {
  switch (node.t) {
    case "num": return exact(node.v);
    case "const": return approx(node.name === "pi" ? Math.PI : Math.E);
    case "var": throw new MathError(`"${node.name}" has no value.`);
    case "neg": { const a = evaluate(node.a, degrees); return a.exact ? exact(a.exact.neg()) : approx(-a.approx); }
    case "pct": { const a = evaluate(node.a, degrees); return a.exact ? exact(a.exact.div(new Rational(100n))) : approx(a.approx / 100); }
    case "fact": {
      const a = evaluate(node.a, degrees);
      if (!a.exact?.isInt() || a.exact.n < 0n || a.exact.n > 500n) throw new MathError("Factorial needs a whole number from 0 to 500.");
      let r = 1n; for (let k = 2n; k <= a.exact.n; k++) r *= k;
      return exact(new Rational(r));
    }
    case "bin": {
      const a = evaluate(node.a, degrees), b = evaluate(node.b, degrees);
      if (a.exact && b.exact) {
        if (node.op === "+") return exact(a.exact.add(b.exact));
        if (node.op === "-") return exact(a.exact.sub(b.exact));
        if (node.op === "*") return exact(a.exact.mul(b.exact));
        if (node.op === "/") return exact(a.exact.div(b.exact));
        if (b.exact.isInt()) return exact(a.exact.pow(b.exact.n));
        // Exact roots like 8^(1/3) or 4^(1/2)
        const root = exactRoot(a.exact, b.exact);
        if (root) return exact(root);
      }
      if (node.op === "/" && b.approx === 0) throw new MathError("Division by zero is undefined.");
      const x = a.approx, y = b.approx;
      return approx(node.op === "+" ? x + y : node.op === "-" ? x - y : node.op === "*" ? x * y : node.op === "/" ? x / y : Math.pow(x, y));
    }
    case "fn": {
      const a = evaluate(node.a, degrees);
      const x = a.approx;
      switch (node.name) {
        case "sqrt": {
          if (x < 0) throw new MathError("The square root of a negative number is not real.");
          const r = a.exact && exactRoot(a.exact, new Rational(1n, 2n));
          return r ? exact(r) : approx(Math.sqrt(x));
        }
        case "cbrt": { const r = a.exact && exactRoot(a.exact, new Rational(1n, 3n)); return r ? exact(r) : approx(Math.cbrt(x)); }
        case "abs": return a.exact ? exact(a.exact.n < 0n ? a.exact.neg() : a.exact) : approx(Math.abs(x));
        case "floor": return exact(Rational.of(Math.floor(x)));
        case "ceil": return exact(Rational.of(Math.ceil(x)));
        case "round": return exact(Rational.of(Math.round(x)));
        case "exp": return approx(Math.exp(x));
        case "ln": if (x <= 0) throw new MathError("ln needs a positive number."); return approx(Math.log(x));
        case "log": {
          if (x <= 0) throw new MathError("log needs a positive number.");
          const l = Math.log10(x);
          return Number.isInteger(Math.round(l * 1e12) / 1e12) ? exact(Rational.of(Math.round(l))) : approx(l);
        }
        case "sin": case "cos": case "tan": {
          if (degrees && a.exact?.isInt()) {
            const deg = Number(((a.exact.n % 360n) + 360n) % 360n);
            const hit = exactTrig[node.name][deg];
            if (hit) return exact(hit);
            if (node.name === "tan" && (deg === 90 || deg === 270)) throw new MathError("tan is undefined at 90° and 270°.");
          }
          const fn = node.name === "sin" ? Math.sin : node.name === "cos" ? Math.cos : Math.tan;
          return approx(fn(toRadians(x, degrees)));
        }
        case "asin": case "acos": case "atan": {
          const fn = node.name === "asin" ? Math.asin : node.name === "acos" ? Math.acos : Math.atan;
          const r = fn(x);
          return approx(degrees ? r * 180 / Math.PI : r);
        }
      }
      throw new MathError(`Unknown function ${node.name}.`);
    }
  }
}

function exactRoot(base: Rational, exponent: Rational): Rational | null {
  if (exponent.n !== 1n || exponent.d > 12n || base.n < 0n) return null;
  const root = (v: bigint): bigint | null => {
    const guess = BigInt(Math.round(Math.pow(Number(v), 1 / Number(exponent.d))));
    for (const g of [guess - 1n, guess, guess + 1n]) if (g >= 0n && g ** exponent.d === v) return g;
    return null;
  };
  const n = root(base.n), d = root(base.d);
  return n !== null && d !== null ? new Rational(n, d) : null;
}

// ---------- Polynomials (for equations) ----------
// Monomial key: "" for constants, "x" , "x^2", "x*y".
type Poly = Map<string, Rational>;
const polyConst = (r: Rational): Poly => new Map([["", r]]);
const keyOf = (powers: Record<string, number>) => Object.keys(powers).filter(v => powers[v]).sort().map(v => powers[v] === 1 ? v : `${v}^${powers[v]}`).join("*");
const powersOf = (key: string): Record<string, number> => {
  const out: Record<string, number> = {};
  if (!key) return out;
  for (const part of key.split("*")) { const [v, p = "1"] = part.split("^"); out[v] = (out[v] || 0) + Number(p); }
  return out;
};
const polyAdd = (a: Poly, b: Poly, sign = 1): Poly => {
  const out = new Map(a);
  for (const [k, v] of b) {
    const next = (out.get(k) ?? new Rational(0n)).add(sign < 0 ? v.neg() : v);
    if (next.isZero()) out.delete(k); else out.set(k, next);
  }
  return out;
};
const polyMul = (a: Poly, b: Poly): Poly => {
  let out: Poly = new Map();
  for (const [ka, va] of a) for (const [kb, vb] of b) {
    const pa = powersOf(ka), pb = powersOf(kb);
    for (const v in pb) pa[v] = (pa[v] || 0) + pb[v];
    out = polyAdd(out, new Map([[keyOf(pa), va.mul(vb)]]));
  }
  return out;
};
const polyIsConst = (p: Poly) => [...p.keys()].every(k => k === "");
const polyConstValue = (p: Poly) => p.get("") ?? new Rational(0n);

function toPoly(node: Node): Poly {
  switch (node.t) {
    case "num": return polyConst(node.v);
    case "var": return new Map([[node.name, new Rational(1n)]]);
    case "neg": return polyMul(toPoly(node.a), polyConst(new Rational(-1n)));
    case "pct": return polyMul(toPoly(node.a), polyConst(new Rational(1n, 100n)));
    case "bin": {
      const a = toPoly(node.a), b = toPoly(node.b);
      if (node.op === "+") return polyAdd(a, b);
      if (node.op === "-") return polyAdd(a, b, -1);
      if (node.op === "*") return polyMul(a, b);
      if (node.op === "/") {
        if (!polyIsConst(b)) throw new MathError("Variables in a denominator need the symbolic solver.");
        return polyMul(a, polyConst(new Rational(1n).div(polyConstValue(b))));
      }
      if (!polyIsConst(b) || !polyConstValue(b).isInt() || polyConstValue(b).n < 0n || polyConstValue(b).n > 4n) {
        if (polyIsConst(a) && polyIsConst(b)) { const v = evaluate(node, true); if (v.exact) return polyConst(v.exact); }
        throw new MathError("Only whole-number powers up to 4 are supported here.");
      }
      let out = polyConst(new Rational(1n));
      for (let k = 0n; k < polyConstValue(b).n; k++) out = polyMul(out, a);
      return out;
    }
    default: {
      const v = evaluate(node, true);
      if (!v.exact) throw new MathError("Irrational coefficients need the symbolic solver.");
      return polyConst(v.exact);
    }
  }
}

// ---------- Formatting ----------
export function formatNumber(x: number): string {
  if (Number.isInteger(x) && Math.abs(x) < 1e15) return x.toLocaleString("en-US").replace(/,/g, ",");
  const rounded = Number(x.toPrecision(12));
  if (Math.abs(rounded) >= 1e15 || (Math.abs(rounded) < 1e-6 && rounded !== 0)) return rounded.toExponential(6).replace(/\.?0+e/, "e");
  return String(rounded);
}
const big = (n: bigint) => n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
export function formatValue(v: Value): string {
  if (v.exact) {
    if (v.exact.isInt()) return big(v.exact.n);
    const decimal = formatNumber(v.exact.toNumber());
    return v.exact.d <= 10_000n ? `${v.exact.n}/${v.exact.d} = ${decimal}` : decimal;
  }
  return formatNumber(v.approx);
}
const fmtR = (r: Rational) => r.isInt() ? big(r.n) : `${r.n}/${r.d}`;
const fmtPoly = (p: Poly): string => {
  const terms = [...p.entries()].sort((a, b) => (b[0].length - a[0].length) || a[0].localeCompare(b[0]));
  if (!terms.length) return "0";
  return terms.map(([k, v], idx) => {
    const neg = v.n < 0n; const abs = neg ? v.neg() : v;
    const coef = k && abs.n === 1n && abs.d === 1n ? "" : fmtR(abs);
    const body = `${coef}${k.replace(/\*/g, "")}`;
    return idx === 0 ? `${neg ? "-" : ""}${body}` : ` ${neg ? "-" : "+"} ${body}`;
  }).join("");
};

// ---------- Equation solving ----------
function solveLinearSystem(polys: Poly[], vars: string[]): Rational[] | "none" | "infinite" {
  const rows = polys.map(p => [...vars.map(v => p.get(v) ?? new Rational(0n)), polyConstValue(p).neg()]);
  const n = vars.length;
  let r = 0;
  for (let c = 0; c < n && r < rows.length; c++) {
    const pivot = rows.findIndex((row, idx) => idx >= r && !row[c].isZero());
    if (pivot < 0) continue;
    [rows[r], rows[pivot]] = [rows[pivot], rows[r]];
    const pv = rows[r][c];
    rows[r] = rows[r].map(x => x.div(pv));
    for (let k = 0; k < rows.length; k++) if (k !== r && !rows[k][c].isZero()) {
      const f = rows[k][c];
      rows[k] = rows[k].map((x, j) => x.sub(f.mul(rows[r][j])));
    }
    r++;
  }
  if (rows.some(row => row.slice(0, n).every(x => x.isZero()) && !row[n].isZero())) return "none";
  if (r < n) return "infinite";
  return vars.map((_, c) => rows.find(row => !row[c].isZero())![n]);
}

export type MathSolution = { answer: string; steps: string[]; kind: string };

function solveEquations(sources: string[]): MathSolution {
  const polys = sources.map(source => {
    const [lhs, rhs, extra] = source.split("=");
    if (extra !== undefined || rhs === undefined || !lhs.trim() || !rhs.trim()) throw new MathError("Each equation needs exactly one '='.");
    return polyAdd(toPoly(parse(tokenize(lhs))), toPoly(parse(tokenize(rhs))), -1);
  });
  const vars = [...new Set(polys.flatMap(p => [...p.keys()].flatMap(k => Object.keys(powersOf(k)))))].sort();
  if (!vars.length) throw new MathError("No variable to solve for.");
  const degree = Math.max(...polys.flatMap(p => [...p.keys()].map(k => Object.values(powersOf(k)).reduce((s, x) => s + x, 0))));
  const steps: string[] = [];

  if (degree <= 1) {
    if (polys.length === 1 && vars.length === 1) {
      const v = vars[0], p = polys[0];
      const a = p.get(v) ?? new Rational(0n), b = polyConstValue(p);
      steps.push(`Move every term to one side: ${fmtPoly(p)} = 0`);
      steps.push(`Isolate ${v}: ${fmtR(a)}${v} = ${fmtR(b.neg())}`);
      const x = b.neg().div(a);
      steps.push(`Divide both sides by ${fmtR(a)}: ${v} = ${formatValue(exact(x))}`);
      steps.push(`Check: substituting ${v} = ${fmtR(x)} makes both sides equal.`);
      return { answer: `${v} = ${formatValue(exact(x))}`, steps, kind: "linear equation" };
    }
    if (polys.length < vars.length) throw new MathError(`Need ${vars.length} equations for ${vars.length} unknowns.`);
    steps.push(`Write the system in standard form:\n${polys.map(p => `   ${fmtPoly(p)} = 0`).join("\n")}`);
    steps.push("Eliminate variables one at a time (Gaussian elimination with exact fractions).");
    const result = solveLinearSystem(polys, vars);
    if (result === "none") return { answer: "No solution: the equations contradict each other.", steps, kind: "linear system" };
    if (result === "infinite") return { answer: "Infinitely many solutions: the equations are dependent.", steps, kind: "linear system" };
    const answer = vars.map((v, i) => `${v} = ${formatValue(exact(result[i]))}`).join(", ");
    steps.push(`Back-substitute to read off ${answer}.`);
    return { answer, steps, kind: "linear system" };
  }

  if (degree === 2 && polys.length === 1 && vars.length === 1) {
    const v = vars[0], p = polys[0];
    const a = p.get(`${v}^2`) ?? new Rational(0n), b = p.get(v) ?? new Rational(0n), c = polyConstValue(p);
    steps.push(`Standard form: ${fmtPoly(p)} = 0, so a = ${fmtR(a)}, b = ${fmtR(b)}, c = ${fmtR(c)}`);
    const disc = b.mul(b).sub(new Rational(4n).mul(a).mul(c));
    steps.push(`Discriminant: D = b² − 4ac = ${fmtR(disc)}`);
    steps.push("Quadratic formula: $$x = \\frac{-b \\pm \\sqrt{D}}{2a}$$");
    const twoA = new Rational(2n).mul(a);
    if (disc.n < 0n) {
      const re = b.neg().div(twoA).toNumber();
      const im = Math.sqrt(-disc.toNumber()) / Math.abs(twoA.toNumber());
      steps.push("D < 0, so the roots are complex conjugates.");
      return { answer: `${v} = ${formatNumber(re)} ± ${formatNumber(im)}i`, steps, kind: "quadratic equation" };
    }
    const rootD = exactRoot(disc, new Rational(1n, 2n));
    if (disc.isZero()) {
      const x = b.neg().div(twoA);
      steps.push("D = 0, so there is one repeated root.");
      return { answer: `${v} = ${formatValue(exact(x))}`, steps, kind: "quadratic equation" };
    }
    if (rootD) {
      const x1 = b.neg().add(rootD).div(twoA), x2 = b.neg().sub(rootD).div(twoA);
      steps.push(`√D = ${fmtR(rootD)}, giving two rational roots.`);
      const [lo, hi] = x1.toNumber() <= x2.toNumber() ? [x1, x2] : [x2, x1];
      return { answer: `${v} = ${formatValue(exact(lo))} or ${v} = ${formatValue(exact(hi))}`, steps, kind: "quadratic equation" };
    }
    const s = Math.sqrt(disc.toNumber()), A = twoA.toNumber(), B = -b.toNumber();
    const r1 = (B - s) / A, r2 = (B + s) / A;
    steps.push(`√D = √${fmtR(disc)} ≈ ${formatNumber(s)} (irrational).`);
    return { answer: `${v} ≈ ${formatNumber(Math.min(r1, r2))} or ${v} ≈ ${formatNumber(Math.max(r1, r2))}`, steps, kind: "quadratic equation" };
  }
  throw new MathError("Higher-degree equations need the symbolic solver.");
}

// ---------- Word problems ----------
const num = String.raw`(-?\d+(?:,\d{3})*(?:\.\d+)?)`;
const n = (s: string) => Number(s.replace(/,/g, ""));
const r = (s: string) => Rational.of(s.replace(/,/g, ""));

function wordProblem(text: string): MathSolution | null {
  let m: RegExpMatchArray | null;
  if ((m = text.match(new RegExp(`^${num}\\s*%\\s*of\\s*${num}$`, "i")))) {
    const v = r(m[1]).div(new Rational(100n)).mul(r(m[2]));
    return { kind: "percentage", answer: formatValue(exact(v)), steps: [`${m[1]}% = ${m[1]}/100`, `${m[1]}/100 × ${m[2]} = ${formatValue(exact(v))}`] };
  }
  if ((m = text.match(new RegExp(`^(?:what\\s+percent(?:age)?\\s+(?:is|of)\\s+)?${num}\\s+(?:is\\s+what\\s+percent(?:age)?\\s+)?of\\s+${num}$`, "i"))) && /percent/i.test(text)) {
    const v = r(m[1]).div(r(m[2])).mul(new Rational(100n));
    return { kind: "percentage", answer: `${formatNumber(v.toNumber())}%`, steps: [`Divide the part by the whole: ${m[1]} ÷ ${m[2]}`, `Multiply by 100: ${formatNumber(v.toNumber())}%`] };
  }
  if ((m = text.match(new RegExp(`^(increase|decrease|raise|reduce)\\s+${num}\\s+by\\s+${num}\\s*%$`, "i")))) {
    const up = /increase|raise/i.test(m[1]);
    const change = r(m[2]).mul(r(m[3])).div(new Rational(100n));
    const v = up ? r(m[2]).add(change) : r(m[2]).sub(change);
    return { kind: "percentage change", answer: formatValue(exact(v)), steps: [`${m[3]}% of ${m[2]} = ${formatValue(exact(change))}`, `${m[2]} ${up ? "+" : "−"} ${formatValue(exact(change))} = ${formatValue(exact(v))}`] };
  }
  if ((m = text.match(new RegExp(`^(?:percent(?:age)?\\s+change\\s+from|change\\s+from)\\s+${num}\\s+to\\s+${num}$`, "i")))) {
    const pct = (n(m[2]) - n(m[1])) / n(m[1]) * 100;
    return { kind: "percentage change", answer: `${pct >= 0 ? "+" : ""}${formatNumber(pct)}%`, steps: [`Change = ${m[2]} − ${m[1]} = ${formatNumber(n(m[2]) - n(m[1]))}`, `Divide by the original and × 100 = ${formatNumber(pct)}%`] };
  }
  const interest = text.match(new RegExp(`^(simple|compound)\\s+interest\\s+(?:on|for)\\s+(?:rs\\.?|₹|\\$)?\\s*${num}\\s+at\\s+${num}\\s*%(?:\\s*(?:per\\s+annum|p\\.?a\\.?|a\\s+year|per\\s+year))?\\s+for\\s+${num}\\s+years?(?:\\s+compounded\\s+(annually|yearly|half-?yearly|semi-?annually|quarterly|monthly))?$`, "i"));
  if (interest) {
    const P = n(interest[2]), R = n(interest[3]), T = n(interest[4]);
    if (/simple/i.test(interest[1])) {
      const si = P * R * T / 100;
      return { kind: "simple interest", answer: `Interest = ${formatNumber(si)}, amount = ${formatNumber(P + si)}`, steps: ["SI = P × R × T / 100", `= ${P} × ${R} × ${T} / 100 = ${formatNumber(si)}`, `Amount = P + SI = ${formatNumber(P + si)}`] };
    }
    const per = { monthly: 12, quarterly: 4 }[String(interest[5]).toLowerCase() as "monthly"] ?? (/half|semi/i.test(interest[5] ?? "") ? 2 : 1);
    const A = P * Math.pow(1 + R / 100 / per, per * T);
    return { kind: "compound interest", answer: `Interest = ${formatNumber(Number((A - P).toFixed(2)))}, amount = ${formatNumber(Number(A.toFixed(2)))}`, steps: ["A = P(1 + r/n)^(nt)", `= ${P}(1 + ${R / 100}/${per})^(${per}×${T})`, `A ≈ ${formatNumber(Number(A.toFixed(2)))}`, `CI = A − P ≈ ${formatNumber(Number((A - P).toFixed(2)))}`] };
  }
  const list = (s: string) => s.split(/\s*(?:,|\band\b|\s)\s*/i).filter(Boolean).map(x => x.replace(/,/g, ""));
  if ((m = text.match(/^(average|mean|median|mode|sum|range)\s+of\s+([-\d.,\sand]+)$/i))) {
    const values = list(m[2]); if (values.length < 2 || values.some(x => !/^-?\d+(?:\.\d+)?$/.test(x))) return null;
    const rs = values.map(x => Rational.of(x)); const sum = rs.reduce((a, b) => a.add(b), new Rational(0n));
    const kind = m[1].toLowerCase();
    if (kind === "sum") return { kind, answer: formatValue(exact(sum)), steps: [`Add: ${values.join(" + ")} = ${formatValue(exact(sum))}`] };
    if (kind === "average" || kind === "mean") {
      const mean = sum.div(new Rational(BigInt(rs.length)));
      return { kind: "mean", answer: formatValue(exact(mean)), steps: [`Sum = ${formatValue(exact(sum))}`, `Count = ${rs.length}`, `Mean = ${formatValue(exact(sum))} ÷ ${rs.length} = ${formatValue(exact(mean))}`] };
    }
    const sorted = rs.slice().sort((a, b) => a.sub(b).toNumber());
    if (kind === "range") return { kind, answer: formatValue(exact(sorted.at(-1)!.sub(sorted[0]))), steps: [`Largest − smallest = ${fmtR(sorted.at(-1)!)} − ${fmtR(sorted[0])}`] };
    if (kind === "median") {
      const mid = Math.floor(sorted.length / 2);
      const med = sorted.length % 2 ? sorted[mid] : sorted[mid - 1].add(sorted[mid]).div(new Rational(2n));
      return { kind, answer: formatValue(exact(med)), steps: [`Sort: ${sorted.map(fmtR).join(", ")}`, sorted.length % 2 ? `Middle value = ${fmtR(med)}` : `Mean of the two middle values = ${formatValue(exact(med))}`] };
    }
    const counts = new Map<string, number>(); sorted.forEach(x => counts.set(fmtR(x), (counts.get(fmtR(x)) ?? 0) + 1));
    const top = Math.max(...counts.values());
    const modes = [...counts].filter(([, c]) => c === top).map(([k]) => k);
    return { kind, answer: top === 1 ? "No mode: every value appears once." : modes.join(", "), steps: [`Count each value; the most frequent appears ${top} times.`] };
  }
  if ((m = text.match(/^(gcd|hcf|lcm)\s+of\s+([\d,\sand]+)$/i))) {
    const values = list(m[2]).map(x => BigInt(x)); if (values.length < 2) return null;
    const g = values.reduce(gcdBig);
    const l = values.reduce((a, b) => a / gcdBig(a, b) * b);
    const isL = /lcm/i.test(m[1]);
    return { kind: m[1].toUpperCase(), answer: big(isL ? l : g), steps: [isL ? `LCM(a, b) = a × b / GCD(a, b), applied pairwise` : "Euclid's algorithm: repeatedly replace (a, b) with (b, a mod b)", `${m[1].toUpperCase()}(${values.join(", ")}) = ${big(isL ? l : g)}`] };
  }
  const comb = text.match(/^(?:(\d+)\s*c\s*(\d+)|c\((\d+),\s*(\d+)\)|(\d+)\s+choose\s+(\d+))$/i);
  const perm = text.match(/^(?:(\d+)\s*p\s*(\d+)|p\((\d+),\s*(\d+)\))$/i);
  if (comb || perm) {
    const g = (comb ?? perm)!.slice(1).filter(Boolean).map(x => BigInt(x));
    const [N, K] = g; if (K > N || N > 1000n) return null;
    let p = 1n; for (let k = 0n; k < K; k++) p *= N - k;
    let f = 1n; for (let k = 2n; k <= K; k++) f *= k;
    return comb
      ? { kind: "combinations", answer: big(p / f), steps: ["nCr = n! / (r!(n − r)!)", `${N}C${K} = ${big(p)} / ${big(f)} = ${big(p / f)}`] }
      : { kind: "permutations", answer: big(p), steps: ["nPr = n! / (n − r)!", `${N}P${K} = ${big(p)}`] };
  }
  if ((m = text.match(/^(?:is\s+)?(\d+)\s+(?:a\s+)?prime\??$/i)) || (m = text.match(/^prime\s+factors?\s+of\s+(\d+)$/i))) {
    let v = BigInt(m[1]); if (v > 10n ** 12n) return null;
    const factors: bigint[] = [];
    for (let d = 2n; d * d <= v; d++) while (v % d === 0n) { factors.push(d); v /= d; }
    if (v > 1n) factors.push(v);
    const prime = factors.length === 1;
    return { kind: "prime factorisation", answer: /factor/i.test(text) ? factors.join(" × ") : `${m[1]} is ${prime ? "" : "not "}prime${prime ? "" : ` (${factors.join(" × ")})`}`, steps: ["Divide by primes up to √n", `Factors: ${factors.join(" × ")}`] };
  }
  return null;
}

// ---------- Prompt normalisation ----------
function normalise(prompt: string): string {
  return prompt.trim()
    .replace(/^(?:please\s+)?(?:can you\s+)?(?:use the math solver feature to help me with|solve this mathematical problem step by step|math solver|calculate|compute|evaluate|simplify|find|work out|what(?:'s| is)|whats|tell me)\s*:?\s*/i, "")
    .replace(/^the\s+value\s+of\s+/i, "")
    .replace(/[?.]+$/, "").replace(/(?<![\d)])!+$/, "")
    .replace(/[×·]/g, "*").replace(/[÷∕]/g, "/").replace(/[−–]/g, "-").replace(/π/g, "pi").replace(/√\s*/g, "sqrt ").replace(/²/g, "^2").replace(/³/g, "^3")
    .replace(/(\d)\s*°/g, "$1")
    .replace(/\bsquare root of\s+/gi, "sqrt ").replace(/\bcube root of\s+/gi, "cbrt ")
    .replace(/\bfactorial of\s+(\d+)/gi, "$1!")
    .replace(/(\w|\))\s+squared\b/gi, "$1^2").replace(/(\w|\))\s+cubed\b/gi, "$1^3")
    .replace(/\bto the power of\b|\braised to(?: the power)?\b/gi, "^")
    .replace(/\b(?:plus|added to)\b/gi, "+").replace(/\bminus\b/gi, "-").replace(/\b(?:times|multiplied by|into)\b/gi, "*").replace(/\b(?:divided by|over)\b/gi, "/")
    .replace(/\s+/g, " ").trim();
}

/**
 * Solve a prompt fully on the edge, or return null when it is not a math
 * prompt this engine can answer exactly.
 */
export function solveMath(prompt: string): MathSolution | null {
  if (!prompt || prompt.length > 400 || /\b(?:derivative|differentiate|integra|limit|d\/d[a-z]|matrix|determinant|prove|graph|plot)\b/i.test(prompt)) return null;
  const text = normalise(prompt);
  if (!text || !/\d/.test(text) && !/=/.test(text)) return null;
  try {
    const word = wordProblem(text);
    if (word) return word;

    const body = text.replace(/^solve\s*(?:for\s+[a-z]\s*)?:?\s*/i, "");
    if (body.includes("=")) {
      const equations = body.split(/\s*(?:,|;|\band\b)\s*/i).filter(Boolean);
      if (equations.every(eq => /^[a-z0-9+\-*/^().= %]+$/i.test(eq))) return solveEquations(equations);
      return null;
    }
    if (!/^[a-z0-9+\-*/^().,!% ]+$/i.test(body)) return null;
    // Reject plain words that tokenize into single-letter variables ("hello" → h*e*l*l*o)
    const words = body.match(/[a-z]+/gi) ?? [];
    if (words.some(w => !functions.has(w.toLowerCase()) && !constants.has(w.toLowerCase()) && !/^(?:deg|rad)$/i.test(w))) return null;
    const radians = /\brad\b|pi/i.test(body);
    const expression = body.replace(/\b(?:deg|rad)\b/gi, "").trim();
    const tree = parse(tokenize(expression));
    const value = evaluate(tree, !radians);
    const usesTrig = /\b(?:sin|cos|tan|asin|acos|atan)\b/i.test(expression);
    const steps = [`Expression: ${expression}`, "Apply the order of operations (brackets, powers, × ÷, + −)."];
    if (usesTrig) steps.push(`Angles are read in ${radians ? "radians" : "degrees"}.`);
    if (value.exact && !value.exact.isInt()) steps.push(`Kept as an exact fraction: ${fmtR(value.exact)}`);
    steps.push(`Result: ${formatValue(value)}`);
    return { kind: "arithmetic", answer: formatValue(value), steps };
  } catch (error) {
    if (error instanceof MathError && /zero|undefined|negative|not real|Factorial|positive/.test(error.message)) {
      return { kind: "error", answer: error.message, steps: ["The expression parsed, but the operation has no real value."] };
    }
    return null;
  }
}

/** Render a solution in Kortexa's AIM/ALGO answer-block format. */
export function formatMathAnswer(prompt: string, solution: MathSolution): string {
  return `AIM|**${solution.answer}**\n\n_${solution.kind} · solved on the edge · 0 tokens_\nALGO|${solution.steps.map((step, i) => `${i + 1}. ${step}`).join("\n")}`;
}
