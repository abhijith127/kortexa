import { describe, expect, it } from "vitest";
import { solveMath } from "./mathEngine";

const answer = (prompt: string) => solveMath(prompt)?.answer;

describe("zero-token math engine", () => {
  it.each([
    ["What is 15% of 240?", "36"],
    ["2 + 3 * 4", "14"],
    ["(2+3)*4", "20"],
    ["2^10", "1,024"],
    ["2 ** 3 ** 2", "512"],
    ["-3^2", "-9"],
    ["7/4", "7/4 = 1.75"],
    ["1/3 + 1/6", "1/2 = 0.5"],
    ["0.1 + 0.2", "3/10 = 0.3"],
    ["sqrt(144)", "12"],
    ["square root of 81", "9"],
    ["√49", "7"],
    ["sqrt 2", "1.41421356237"],
    ["cube root of 27", "3"],
    ["5!", "120"],
    ["factorial of 6", "720"],
    ["sin 30", "1/2 = 0.5"],
    ["cos(60)", "1/2 = 0.5"],
    ["tan 45°", "1"],
    ["log(1000)", "3"],
    ["12 times 12", "144"],
    ["100 divided by 8", "25/2 = 12.5"],
    ["5 squared", "25"],
    ["2(3+4)", "14"],
    ["calculate 18% of 1,250", "225"],
    ["increase 80 by 12%", "448/5 = 89.6"],
    ["decrease 500 by 20%", "400"],
    ["what percent is 45 of 180", "25%"],
    ["30 is what percent of 120", "25%"],
    ["percentage change from 50 to 65", "+30%"],
    ["average of 4, 8, 15, 16, 23, 42", "18"],
    ["mean of 1 2 3 4", "5/2 = 2.5"],
    ["median of 7, 1, 3, 9", "5"],
    ["sum of 10, 20, 30", "60"],
    ["gcd of 48, 180", "12"],
    ["lcm of 4, 6, 10", "60"],
    ["10C3", "120"],
    ["10 choose 2", "45"],
    ["5P2", "20"],
    ["is 97 prime", "97 is prime"],
    ["prime factors of 360", "2 × 2 × 2 × 3 × 3 × 5"],
    ["simple interest on 10000 at 8% for 3 years", "Interest = 2,400, amount = 12,400"],
    ["compound interest on 10000 at 10% for 2 years", "Interest = 2,100, amount = 12,100"],
    ["solve 2x + 3 = 11", "x = 4"],
    ["3x - 7 = x + 5", "x = 6"],
    ["x/2 + 1 = 4", "x = 6"],
    ["solve x^2 - 5x + 6 = 0", "x = 2 or x = 3"],
    ["x^2 = 16", "x = -4 or x = 4"],
    ["x^2 + 2x + 1 = 0", "x = -1"],
    ["2x^2 + 3x - 2 = 0", "x = -2 or x = 1/2 = 0.5"],
    ["2x + 3y = 7, x - y = 1", "x = 2, y = 1"],
    ["x + y + z = 6, 2x - y + z = 3, x + 2y - z = 2", "x = 1, y = 2, z = 3"],
    ["1/0", "Division by zero is undefined."],
  ])("%s → %s", (prompt, expected) => {
    expect(answer(prompt)).toBe(expected);
  });

  it("handles irrational and complex quadratic roots", () => {
    expect(answer("x^2 - 2 = 0")).toBe("x ≈ -1.41421356237 or x ≈ 1.41421356237");
    expect(answer("x^2 + 1 = 0")).toBe("x = 0 ± 1i");
  });

  it("detects contradictory and dependent systems", () => {
    expect(answer("x + y = 2, x + y = 3")).toMatch(/No solution/);
    expect(answer("x + y = 2, 2x + 2y = 4")).toMatch(/Infinitely many/);
  });

  it.each([
    "hello there",
    "explain photosynthesis",
    "write a python function for 2 + 2",
    "what is 3NF in DBMS",
    "derivative of x^2",
    "integrate sin x",
    "I attended 28 out of 35 classes",
    "convert 5 km to miles",
    "",
  ])("leaves non-math or symbolic prompts alone: %s", prompt => {
    expect(solveMath(prompt)).toBeNull();
  });
});
