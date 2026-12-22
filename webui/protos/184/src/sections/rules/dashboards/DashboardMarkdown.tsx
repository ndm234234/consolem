import { useMemo } from "react";
import { MarkdownText } from "../../../assistant/MarkdownText";
import { useT } from "../../../core/i18n/I18n";
import { DashboardViewBlock } from "./DashboardViews";
import type { Dashboard, DashboardRowInput, DashboardView } from "./types";

export type MarkdownSegment =
  | { readonly type: "markdown"; readonly text: string }
  | { readonly type: "view"; readonly id: string }
  | { readonly type: "table"; readonly id: string };

const FENCE_RE = /^\s{0,3}(`{3,}|~{3,})/;
const DIRECTIVE_RE = /\{\{\s*(view|table):([a-zA-Z0-9_.-]+)\s*\}\}/g;

/**
 * Splits Notion-style dashboard markdown on `{{view:<id>}}` and `{{table:<id>}}` directives
 * (both standalone lines and inline occurrences), while preserving fenced code blocks intact.
 */
export function splitDashboardMarkdown(markdown: string): MarkdownSegment[] {
  if (!markdown) return [];
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const segments: MarkdownSegment[] = [];
  let mdBuf: string[] = [];
  let activeFence: { char: string; len: number } | null = null;

  const flushMarkdown = () => {
    const joined = mdBuf.join("\n");
    mdBuf = [];
    if (joined.trim() !== "") {
      segments.push({ type: "markdown", text: joined });
    }
  };

  for (const line of lines) {
    if (activeFence) {
      mdBuf.push(line);
      const closeRe = new RegExp(`^\\s{0,3}${activeFence.char === "`" ? "`" : "~"}{${activeFence.len},}\\s*$`);
      if (closeRe.test(line)) activeFence = null;
      continue;
    }

    const fenceMatch = FENCE_RE.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[1] ?? "```";
      activeFence = { char: marker[0] ?? "`", len: marker.length };
      mdBuf.push(line);
      continue;
    }

    DIRECTIVE_RE.lastIndex = 0;
    if (!DIRECTIVE_RE.test(line)) {
      mdBuf.push(line);
      continue;
    }

    DIRECTIVE_RE.lastIndex = 0;
    let cursor = 0;
    let match: RegExpExecArray | null;
    while ((match = DIRECTIVE_RE.exec(line)) !== null) {
      const before = line.slice(cursor, match.index);
      if (before.trim() !== "") {
        mdBuf.push(before);
      }
      flushMarkdown();
      const kind = match[1] === "table" ? "table" : "view";
      const id = match[2] ?? "";
      if (id) {
        segments.push({ type: kind, id });
      }
      cursor = match.index + match[0].length;
    }
    const after = line.slice(cursor);
    if (after.trim() !== "") {
      mdBuf.push(after);
    }
  }

  flushMarkdown();
  return segments;
}

export interface DashboardMarkdownProps {
  dashboard: Dashboard;
  onAppendRow?: (tableId: string, input: DashboardRowInput) => Promise<void> | void;
  onDeleteRow?: (tableId: string, rowId: string) => Promise<void> | void;
}

export function DashboardMarkdown({ dashboard, onAppendRow, onDeleteRow }: DashboardMarkdownProps) {
  const t = useT();
  const segments = useMemo(() => splitDashboardMarkdown(dashboard.markdown), [dashboard.markdown]);

  if (segments.length === 0) {
    return <p className="sub">{t("agt.dash.emptyDoc")}</p>;
  }

  return (
    <div className="dash-doc-content">
      {segments.map((seg, idx) => {
        if (seg.type === "markdown") {
          return (
            <div key={`md-${idx}`} className="dash-md-chunk">
              <MarkdownText text={seg.text} />
            </div>
          );
        }

        if (seg.type === "view") {
          const view = dashboard.views.find((v) => v.id === seg.id);
          const table = view ? dashboard.tables.find((tbl) => tbl.id === view.table_id) : undefined;
          if (!view || !table) {
            return (
              <div key={`view-${seg.id}-${idx}`} className="nt warn dash-embed-missing" role="status">
                {t("agt.dash.missingView", { id: seg.id })}
              </div>
            );
          }
          return (
            <DashboardViewBlock
              key={`view-${seg.id}-${idx}`}
              view={view}
              table={table}
              {...(onAppendRow ? { onAppendRow } : {})}
              {...(onDeleteRow ? { onDeleteRow } : {})}
            />
          );
        }

        const table = dashboard.tables.find((tbl) => tbl.id === seg.id);
        if (!table) {
          return (
            <div key={`table-${seg.id}-${idx}`} className="nt warn dash-embed-missing" role="status">
              {t("agt.dash.missingTable", { id: seg.id })}
            </div>
          );
        }
        const syntheticView: DashboardView = {
          id: `table-${table.id}`,
          title: table.name,
          table_id: table.id,
          kind: "table",
        };
        return (
          <DashboardViewBlock
            key={`table-${seg.id}-${idx}`}
            view={syntheticView}
            table={table}
            {...(onAppendRow ? { onAppendRow } : {})}
            {...(onDeleteRow ? { onDeleteRow } : {})}
          />
        );
      })}
    </div>
  );
}
