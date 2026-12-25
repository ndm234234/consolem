import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vitest";
import type { Reference, RuleContent } from "../../../core/api/gen/contract.schemas";
import agtRu from "../../../core/i18n/agt184.ru.json";
import { SystemPart } from "../../../core/kinds/SystemProvider";
import { buildSystem } from "../../../core/kinds/system";
import ru from "../../../../lang/ru.json";
import { emptyRule } from "../model";
import type { RuleWords } from "../words";
import { SchemeBody } from "./SchemeCard";

vi.mock("../../../core/nav/nav", () => ({
  nav: { getState: () => ({ place: { app: "rules" }, go: () => undefined }) },
  useNav: () => () => undefined,
}));
vi.mock("../view", () => ({
  usePage: () => ({ open: () => undefined }),
  useView: () => null,
}));

function makeWords(ready: boolean): RuleWords {
  return {
    ready,
    gone: () => false,
    unit: (id: string) => (ready ? "Написание ADR" : id),
    step: () => (ready ? "Написание ADR" : "ai.adr-write"),
    hasRule: () => false,
    trigger: () => "",
    condition: () => "",
    action: () => "",
    branchName: (_s: unknown, k: string) => k,
    stepWithBranches: () => "",
    summary: () => "",
    days: () => "",
    runAt: () => "",
    target: () => "",
    targetKind: () => "",
    targetGone: () => false,
    targetWhere: () => "",
    targetParts: () => [],
    rule: () => "",
    mode: () => "",
    schedule: () => "",
    list: () => "",
    role: () => "",
    event: () => "",
    kind: () => "",
    unitKind: () => "",
    unitParent: () => null,
    unitDomain: () => null,
    unitProperties: () => undefined,
    partial: false,
  } as unknown as RuleWords;
}

const content: RuleContent = {
  ...emptyRule("work", ""),
  steps: [{ control: "runWork", kind: "ai.adr-write" }],
};

const ref: Pick<Reference, "capabilities" | "limits" | "ruleControls" | "ruleFields"> = {
  capabilities: { operations: [], sections: [], features: [] },
  limits: { watchMax: 50, idsMax: 50, pageMax: 200, selectMax: 50, scanPartsMax: 50 },
  ruleControls: [],
  ruleFields: [],
};

function renderHtml(ui: ReactNode): string {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const system = buildSystem(ref, { items: [], layouts: [] });
  return renderToStaticMarkup(
    <QueryClientProvider client={qc}>
      <IntlProvider locale="ru" messages={{ ...ru, ...agtRu }}>
        <SystemPart system={system}>{ui}</SystemPart>
      </IntlProvider>
    </QueryClientProvider>,
  );
}

describe("SchemeBody skeleton before words.ready", () => {
  it("shows skeleton instead of raw English task IDs while words.ready is false, then renders names when ready", () => {
    const loadingHtml = renderHtml(<SchemeBody content={content} rule={null} words={makeWords(false)} errors={[]} />);
    expect(loadingHtml).toContain("rch-skel");
    expect(loadingHtml).toContain(`aria-busy="true"`);
    expect(loadingHtml).not.toContain("ai.adr-write");

    const readyHtml = renderHtml(<SchemeBody content={content} rule={null} words={makeWords(true)} errors={[]} />);
    expect(readyHtml).not.toContain("rch-skel");
    expect(readyHtml).toContain("Написание ADR");
  });
});
