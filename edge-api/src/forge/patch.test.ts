import { describe, expect, it } from "vitest";
import { applySearchReplace } from "./patch";

const source = `export function Card() {\n  const ready = true;\n  return <h2>{ready ? "Ready" : "Wait"}</h2>;\n}\n`;
const block = (search: string, replace: string) => `<<<<<<< SEARCH\n${search}\n=======\n${replace}\n>>>>>>> REPLACE`;

describe("applySearchReplace", () => {
  it("applies an exact block", () => {
    const { content } = applySearchReplace(source, block("  const ready = true;", "  const ready = false;"));
    expect(content).toContain("const ready = false;");
  });

  it("ignores prose and code fences around the blocks", () => {
    const reply = `Here is the change:\n\`\`\`tsx\n${block("  const ready = true;", "  const ready = false;")}\n\`\`\`\nDone.`;
    expect(applySearchReplace(source, reply).content).toContain("const ready = false;");
  });

  it("matches when the model drops the indentation, and keeps the file's indentation", () => {
    const { content } = applySearchReplace(source, block("const ready = true;", "const ready = false;"));
    expect(content).toContain("\n  const ready = false;\n");
  });

  it("refuses a search that matches more than one place", () => {
    const twice = "a();\na();\n";
    expect(() => applySearchReplace(twice, block("a();", "b();"))).toThrow();
  });

  it("refuses a search that matches nothing", () => {
    expect(() => applySearchReplace(source, block("missing();", "b();"))).toThrow();
  });
});
