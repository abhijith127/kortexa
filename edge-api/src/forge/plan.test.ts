import { describe, expect, it } from "vitest";
import { parsePlan } from "./router";

describe("parsePlan", () => {
  it("reads a plan wrapped in prose and a code fence", () => {
    const tasks = parsePlan('Here is the plan:\n```json\n[{"id":"a","filePath":"src/App.tsx","exports":["App"],"imports":[],"taskSummary":"Add toggle"}]\n```\nDone.');
    expect(tasks.map(task => task.filePath)).toEqual(["src/App.tsx"]);
  });

  it("fills missing ids and lists instead of failing", () => {
    const [task] = parsePlan('[{"filePath":"src/components/StatusCard.tsx","taskSummary":"Add a toggle button"}]');
    expect(task).toMatchObject({ id: "task-1", exports: [], imports: [] });
  });

  it("orders files so imports are built first", () => {
    const tasks = parsePlan(JSON.stringify([
      { id: "1", filePath: "src/App.tsx", exports: [], imports: ["src/Card.tsx"], taskSummary: "Use card" },
      { id: "2", filePath: "src/Card.tsx", exports: ["Card"], imports: [], taskSummary: "Make card" },
    ]));
    expect(tasks.map(task => task.filePath)).toEqual(["src/Card.tsx", "src/App.tsx"]);
  });

  it("rejects replies with no task list", () => {
    expect(() => parsePlan("Sorry, I can't help with that.")).toThrow();
  });
});

describe("parsePlan duplicates", () => {
  it("merges two steps on the same file into one task", () => {
    const tasks = parsePlan(JSON.stringify([
      { id: "1", filePath: "src/components/StatusCard.tsx", exports: ["StatusCard"], imports: [], taskSummary: "Add toggle state" },
      { id: "1", filePath: "src/components/StatusCard.tsx", exports: [], imports: ["src/components/StatusCard.tsx"], taskSummary: "Add button" },
    ]));
    expect(tasks).toHaveLength(1);
    expect(tasks[0].taskSummary).toBe("Add toggle state; Add button");
    expect(tasks[0].imports).toEqual([]);
  });
});

import { stripAnswerMarkers } from "./router";
describe("stripAnswerMarkers", () => {
  it("removes tag lines and CODE| prefixes but keeps real code", () => {
    const out = stripAnswerMarkers('DEF|RULE|EX|CODE|VIVA|AIM|ALGO|SLIDE\nCODE|import { useState } from "react";\nconst a = b | c;');
    expect(out).toBe('import { useState } from "react";\nconst a = b | c;');
  });
});
