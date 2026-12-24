import type { useT } from "../../../core/i18n/I18n";
import type { Change } from "../changes";
import type { Document, DocumentColumn, DocumentTable, DocumentView } from "./types";

type Translate = ReturnType<typeof useT>;

function columnEqual(a: DocumentColumn, b: DocumentColumn): boolean {
  return a.key === b.key && a.label === b.label && a.type === b.type && (a.unit ?? "") === (b.unit ?? "");
}

function tableEditableEqual(a: DocumentTable, b: DocumentTable): boolean {
  if (a.id !== b.id || a.name !== b.name || (a.description ?? "") !== (b.description ?? "")) return false;
  if (a.columns.length !== b.columns.length) return false;
  return a.columns.every((col, idx) => {
    const other = b.columns[idx];
    return other !== undefined && columnEqual(col, other);
  });
}

function strArrayEqual(a: readonly string[] | undefined, b: readonly string[] | undefined): boolean {
  const la = a ?? [];
  const lb = b ?? [];
  if (la.length !== lb.length) return false;
  return la.every((v, i) => v === lb[i]);
}

function viewEqual(a: DocumentView, b: DocumentView): boolean {
  return (
    a.id === b.id &&
    a.title === b.title &&
    a.table_id === b.table_id &&
    a.kind === b.kind &&
    strArrayEqual(a.columns, b.columns) &&
    (a.x_column ?? "") === (b.x_column ?? "") &&
    strArrayEqual(a.y_columns, b.y_columns) &&
    (a.sort_by ?? "") === (b.sort_by ?? "") &&
    (a.sort_dir ?? "") === (b.sort_dir ?? "") &&
    (a.limit ?? 0) === (b.limit ?? 0)
  );
}

export function documentsEditableEqual(a: Document, b: Document): boolean {
  if (a.name !== b.name || a.description !== b.description || a.markdown !== b.markdown) return false;
  if (a.tables.length !== b.tables.length) return false;
  if (
    !a.tables.every((tbl, i) => {
      const other = b.tables[i];
      return other !== undefined && tableEditableEqual(tbl, other);
    })
  ) {
    return false;
  }
  if (a.views.length !== b.views.length) return false;
  return a.views.every((v, i) => {
    const other = b.views[i];
    return other !== undefined && viewEqual(v, other);
  });
}

export function cleanDocumentForSave(saved: Document, draft: Document): Document {
  const savedRowsById = new Map(saved.tables.map((tbl) => [tbl.id, tbl.rows]));
  const tables: DocumentTable[] = draft.tables.map((tbl) => {
    const columns = tbl.columns
      .map((c) => {
        const key = c.key.trim();
        if (!key) return null;
        const unit = c.unit?.trim();
        const item: DocumentColumn = {
          key,
          label: c.label.trim() || key,
          type: c.type,
          ...(unit ? { unit } : {}),
        };
        return item;
      })
      .filter((c): c is DocumentColumn => c !== null);
    const desc = tbl.description?.trim();
    return {
      id: tbl.id,
      name: tbl.name.trim() || tbl.id,
      ...(desc ? { description: desc } : {}),
      columns,
      rows: savedRowsById.get(tbl.id) ?? tbl.rows,
    };
  });

  const views: DocumentView[] = draft.views.map((v) => ({
    ...v,
    title: v.title.trim() || v.id,
  }));

  return {
    ...draft,
    name: draft.name.trim(),
    description: draft.description.trim(),
    markdown: draft.markdown,
    tables,
    views,
  };
}

function summarizeMarkdown(t: Translate, md: string): string {
  if (!md) return "—";
  const lines = md.split("\n").length;
  return t("agt.doc.planMdLines", { lines, chars: md.length });
}

function firstDiffSnippet(a: string, b: string): [string, string] | null {
  const al = a.split("\n");
  const bl = b.split("\n");
  const max = Math.max(al.length, bl.length);
  for (let i = 0; i < max; i += 1) {
    const x = al[i] ?? "";
    const y = bl[i] ?? "";
    if (x !== y) {
      const clip = (s: string) => {
        const trimmed = s.trim();
        if (!trimmed) return "∅";
        return trimmed.length > 36 ? `${trimmed.slice(0, 35)}…` : trimmed;
      };
      return [clip(x), clip(y)];
    }
  }
  return null;
}

function formatTableSchema(t: Translate, tbl: DocumentTable, withKeys: boolean, includeMeta: boolean): string {
  const colsText =
    tbl.columns
      .map((c) => {
        const label = c.label || c.key || "—";
        const typeText = `${t(`agt.doc.type.${c.type}`)}${c.unit ? `, ${c.unit}` : ""}`;
        return withKeys ? `${label} [${c.key}: ${typeText}]` : `${label} (${typeText})`;
      })
      .join(", ") || "—";
  if (!includeMeta) return colsText;
  const meta = tbl.description ? `${tbl.name} (${tbl.description})` : tbl.name;
  return `${meta}: ${colsText}`;
}

function formatViewSummary(t: Translate, view: DocumentView, tables: readonly DocumentTable[]): string {
  const tableName = tables.find((tbl) => tbl.id === view.table_id)?.name ?? view.table_id;
  const parts: string[] = [t(`agt.doc.kind.${view.kind}`), tableName];
  const isChart = view.kind === "bar" || view.kind === "line";
  if (isChart) {
    if (view.x_column) parts.push(`X: ${view.x_column}`);
    if (view.y_columns && view.y_columns.length > 0) parts.push(`Y: ${view.y_columns.join(", ")}`);
  } else if (view.columns && view.columns.length > 0) {
    parts.push(view.columns.join(", "));
  }
  if (view.sort_by) {
    parts.push(`${t("agt.doc.viewSortBy")}: ${view.sort_by}${view.sort_dir === "desc" ? " ↓" : ""}`);
  }
  if (view.limit && view.limit > 0) {
    parts.push(`≤ ${view.limit}`);
  }
  return parts.join(" · ");
}

export function buildDocumentChanges(t: Translate, saved: Document, draft: Document | null): Change[] {
  if (!draft) return [];
  const changes: Change[] = [];

  if (draft.name.trim() !== saved.name.trim()) {
    changes.push({
      label: t("agt.doc.fieldName"),
      before: saved.name || "—",
      after: draft.name.trim() || "—",
    });
  }

  if (draft.description.trim() !== saved.description.trim()) {
    changes.push({
      label: t("agt.doc.fieldDesc"),
      before: saved.description.trim() || "—",
      after: draft.description.trim() || "—",
    });
  }

  if (draft.markdown !== saved.markdown) {
    let before = summarizeMarkdown(t, saved.markdown);
    let after = summarizeMarkdown(t, draft.markdown);
    if (before === after) {
      const diff = firstDiffSnippet(saved.markdown, draft.markdown);
      if (diff) {
        before = `${before} (${diff[0]})`;
        after = `${after} (${diff[1]})`;
      }
    }
    changes.push({
      label: t("agt.doc.fieldMarkdown"),
      before,
      after,
    });
  }

  const savedTables = new Map(saved.tables.map((tbl) => [tbl.id, tbl]));
  const draftTables = new Map(draft.tables.map((tbl) => [tbl.id, tbl]));

  for (const tbl of draft.tables) {
    const prev = savedTables.get(tbl.id);
    const displayName = tbl.name.trim() || tbl.id;
    if (!prev) {
      changes.push({
        label: t("agt.doc.planTableLabel", { name: displayName }),
        before: "—",
        after: t("agt.doc.planTableSummary", { name: displayName, n: tbl.columns.length }),
      });
    } else if (!tableEditableEqual(prev, tbl)) {
      const metaChanged = prev.name !== tbl.name || (prev.description ?? "") !== (tbl.description ?? "");
      let before = formatTableSchema(t, prev, false, metaChanged);
      let after = formatTableSchema(t, tbl, false, metaChanged);
      if (before === after) {
        before = formatTableSchema(t, prev, true, metaChanged);
        after = formatTableSchema(t, tbl, true, metaChanged);
      }
      changes.push({
        label: t("agt.doc.planTableLabel", { name: displayName }),
        before,
        after,
      });
    }
  }

  for (const tbl of saved.tables) {
    if (!draftTables.has(tbl.id)) {
      const displayName = tbl.name.trim() || tbl.id;
      changes.push({
        label: t("agt.doc.planTableLabel", { name: displayName }),
        before: displayName,
        after: t("agt.doc.planDeleted"),
      });
    }
  }

  const savedViews = new Map(saved.views.map((v) => [v.id, v]));
  const draftViews = new Map(draft.views.map((v) => [v.id, v]));

  for (const view of draft.views) {
    const prev = savedViews.get(view.id);
    const displayTitle = view.title.trim() || view.id;
    if (!prev) {
      changes.push({
        label: t("agt.doc.planViewLabel", { title: displayTitle }),
        before: "—",
        after: formatViewSummary(t, view, draft.tables),
      });
    } else if (!viewEqual(prev, view)) {
      const titleChanged = prev.title !== view.title;
      const prevSum = formatViewSummary(t, prev, saved.tables);
      const nextSum = formatViewSummary(t, view, draft.tables);
      changes.push({
        label: t("agt.doc.planViewLabel", { title: displayTitle }),
        before: titleChanged ? `${prev.title || "—"} · ${prevSum}` : prevSum,
        after: titleChanged ? `${view.title.trim() || "—"} · ${nextSum}` : nextSum,
      });
    }
  }

  for (const view of saved.views) {
    if (!draftViews.has(view.id)) {
      const displayTitle = view.title.trim() || view.id;
      changes.push({
        label: t("agt.doc.planViewLabel", { title: displayTitle }),
        before: formatViewSummary(t, view, saved.tables),
        after: t("agt.doc.planViewDeleted"),
      });
    }
  }

  return changes;
}
