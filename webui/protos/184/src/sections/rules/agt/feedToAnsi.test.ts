import { describe, expect, it } from "vitest";
import { feedToOrcaAnsi, type OrcaAnsiLabels } from "./feedToAnsi";

const LABELS: OrcaAnsiLabels = {
  awaitingDecision: "awaiting decision",
  waitingOutput: "waiting for model output",
  runningProgress: "running",
  noOutput: "(no terminal output)",
};

describe("feedToOrcaAnsi", () => {
  it("renders full history with header, prompt, tools, thinking, and agent output", () => {
    const ansi = feedToOrcaAnsi(
      {
        id: "w-10",
        name: "Bug diagnose",
        engine: "codex",
        source_label: "openai · gpt-6.3-astra",
        feed: [
          { id: "1", t: "user", text: "Check archive creation" },
          { id: "2", t: "think", text: "Reading unit_create.go" },
          { id: "3", t: "tool", name: "command_execution", arg: "go test ./...", ok: true, out: "PASS" },
          { id: "4", t: "tool", name: "command_execution", arg: "validate.py", run: true },
          { id: "5", t: "agent", text: "Root cause found." },
        ],
      },
      true,
      LABELS,
    );

    expect(ansi).toContain("=== Bug diagnose · openai · gpt-6.3-astra · w-10 ===");
    expect(ansi).toContain("❯ ");
    expect(ansi).toContain("Check archive creation");
    expect(ansi).toContain("⋯ ");
    expect(ansi).toContain("✓ ");
    expect(ansi).toContain("$ command_execution go test ./...");
    expect(ansi).toContain("PASS");
    expect(ansi).toContain("⟳ ");
    expect(ansi).toContain("Root cause found.");
    expect(ansi).toContain("● running");
  });

  it("shows waiting indicator when running with empty feed", () => {
    const ansi = feedToOrcaAnsi(
      {
        id: "w-11",
        name: "Step 1",
        engine: "codex",
        feed: [],
      },
      true,
      LABELS,
    );
    expect(ansi).toContain("waiting for model output");
  });
});
