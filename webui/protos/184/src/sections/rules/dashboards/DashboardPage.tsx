import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { Button } from "../../../ui/Button";
import { Confirm } from "../../../ui/Confirm";
import { Icon } from "../../../ui/Icon";
import "../agt/agt.css";
import { Card, PageHead, PageTabs } from "../parts";
import { usePage } from "../view";
import {
  appendDashboardRow,
  buildTemplateInput,
  createDashboard,
  deleteDashboard,
  deleteDashboardRow,
  isDemoMode,
  slugifyId,
  updateDashboard,
  useDashboard,
} from "./api";
import { DashboardMarkdown } from "./DashboardMarkdown";
import { DashboardViewBlock } from "./DashboardViews";
import "./dashboards.css";
import type {
  Dashboard,
  DashboardColumn,
  DashboardColumnType,
  DashboardRowInput,
  DashboardTable,
  DashboardTemplateKind,
  DashboardView,
  DashboardViewKind,
} from "./types";

type DashTab = "doc" | "tables" | "views";

const COL_TYPES: readonly DashboardColumnType[] = ["text", "number", "currency", "date", "status", "boolean"];
const VIEW_KINDS: readonly DashboardViewKind[] = ["table", "kpi", "bar", "line", "cards"];

function formatTimestamp(ts: number): string {
  if (!ts) return "—";
  try {
    return new Date(ts * 1000).toLocaleString();
  } catch {
    return String(ts);
  }
}

export function DashboardPage({ id }: { id: string | null }) {
  if (id === null) return <NewDashboardPage />;
  return <ExistingDashboardPage key={id} id={id} />;
}

function NewDashboardPage() {
  const t = useT();
  const problemText = useProblemText();
  const queryClient = useQueryClient();
  const { open } = usePage();

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [template, setTemplate] = useState<DashboardTemplateKind>("finance");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError(t("agt.dash.errName"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const input = buildTemplateInput(template, trimmed, description);
      const created = await createDashboard(input);
      if (!isDemoMode()) {
        await queryClient.invalidateQueries({ queryKey: ["agt", "dashboards"] });
      }
      open({ type: "dashboard", id: created.id });
    } catch (err) {
      setError(t("agt.dash.errSave", { reason: problemText(err) }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHead under={t("agt.dash.navGroup")} title={t("agt.dash.newTitle")} sub={t("agt.dash.newSub")} />
      <div className="sc">
        <div className="dash-doc-canvas">
          <Card title={t("agt.dash.newTitle")} error={error ?? undefined}>
            <div className="agt-stack">
              <div className="agt-field">
                <label htmlFor="dash-new-name">{t("agt.dash.fieldName")}</label>
                <input
                  id="dash-new-name"
                  type="text"
                  value={name}
                  placeholder={t("agt.dash.fieldNamePlaceholder")}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              <div className="agt-field">
                <label htmlFor="dash-new-desc">{t("agt.dash.fieldDesc")}</label>
                <textarea
                  id="dash-new-desc"
                  value={description}
                  placeholder={t("agt.dash.fieldDescPlaceholder")}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>

              <div className="agt-field">
                <label>{t("agt.dash.template")}</label>
                <div className="dash-tpl-grid">
                  {(["blank", "finance"] as const).map((tpl) => (
                    <button
                      key={tpl}
                      type="button"
                      className={`dash-tpl-card ${template === tpl ? "active" : ""}`.trim()}
                      onClick={() => setTemplate(tpl)}
                    >
                      <strong>{t(tpl === "blank" ? "agt.dash.tplBlank" : "agt.dash.tplFinance")}</strong>
                      <span className="agt-meta">
                        {t(tpl === "blank" ? "agt.dash.tplBlankHint" : "agt.dash.tplFinanceHint")}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="agt-row">
                <Button primary busy={busy} onClick={() => void handleCreate()}>
                  <Icon name="plus" size={14} /> {t("agt.dash.createBtn")}
                </Button>
                <Button onClick={() => open({ type: "overview" })}>{t("agt.dash.cancel")}</Button>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

function ExistingDashboardPage({ id }: { id: string }) {
  const t = useT();
  const problemText = useProblemText();
  const queryClient = useQueryClient();
  const { open } = usePage();
  const demo = isDemoMode();
  const { data: dashboard, isLoading, error, refetch } = useDashboard(id);

  const [tab, setTab] = useState<DashTab>("doc");
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [draftDesc, setDraftDesc] = useState("");
  const [draftMd, setDraftMd] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const invalidate = async () => {
    if (!demo) {
      await queryClient.invalidateQueries({ queryKey: ["agt", "dashboards"] });
    }
  };

  const persistDashboard = async (next: Dashboard, feedback?: string) => {
    setSaving(true);
    setSaveErr(null);
    try {
      await updateDashboard(id, next);
      await invalidate();
      if (feedback) setNotice(feedback);
    } catch (err) {
      setSaveErr(t("agt.dash.errSave", { reason: problemText(err) }));
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) {
    return (
      <>
        <PageHead under={t("agt.dash.navGroup")} title={t("agt.dash.loading")} />
        <div className="sc" aria-busy="true" />
      </>
    );
  }

  if (!dashboard) {
    return (
      <>
        <PageHead under={t("agt.dash.navGroup")} title={t("agt.dash.navGroup")} />
        <div className="sc">
          <div className="nt err" role="alert">
            {error ? t("agt.dash.loadError", { reason: problemText(error) }) : t("agt.dash.notFound")}
          </div>
        </div>
      </>
    );
  }

  const startEditing = () => {
    setDraftName(dashboard.name);
    setDraftDesc(dashboard.description);
    setDraftMd(dashboard.markdown);
    setNotice(null);
    setSaveErr(null);
    setEditing(true);
  };

  const handleSaveDoc = async () => {
    const trimmed = draftName.trim();
    if (!trimmed) {
      setSaveErr(t("agt.dash.errName"));
      return;
    }
    await persistDashboard(
      {
        ...dashboard,
        name: trimmed,
        description: draftDesc.trim(),
        markdown: draftMd,
      },
      t("agt.dash.saved"),
    );
    setEditing(false);
  };

  const insertTagAtCursor = (tag: string) => {
    const el = textareaRef.current;
    if (!el) {
      setDraftMd((prev) => `${prev.trimEnd()}\n\n${tag}\n`);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const snippet = `\n${tag}\n`;
    setDraftMd((prev) => `${prev.slice(0, start)}${snippet}${prev.slice(end)}`);
  };

  const handleAppendRow = async (tableId: string, input: DashboardRowInput) => {
    setSaveErr(null);
    try {
      await appendDashboardRow(dashboard.id, tableId, input);
      await invalidate();
    } catch (err) {
      setSaveErr(t("agt.dash.errSave", { reason: problemText(err) }));
    }
  };

  const handleDeleteRow = async (tableId: string, rowId: string) => {
    setSaveErr(null);
    try {
      await deleteDashboardRow(dashboard.id, tableId, rowId);
      await invalidate();
    } catch (err) {
      setSaveErr(t("agt.dash.errSave", { reason: problemText(err) }));
    }
  };

  const handleDeleteDashboard = async () => {
    await deleteDashboard(dashboard.id);
    await invalidate();
    open({ type: "dashboards" });
  };

  const tabs: { id: DashTab; label: string }[] = [
    { id: "doc", label: t("agt.dash.tab.doc") },
    { id: "tables", label: `${t("agt.dash.tab.tables")} (${dashboard.tables.length})` },
    { id: "views", label: `${t("agt.dash.tab.views")} (${dashboard.views.length})` },
  ];

  const previewDashboard: Dashboard = editing
    ? { ...dashboard, name: draftName || dashboard.name, description: draftDesc, markdown: draftMd }
    : dashboard;

  return (
    <>
      <PageHead
        under={t("agt.dash.navGroup")}
        title={
          <span className="rl-h1">
            <span className="rl-ic">
              <Icon name="layout-grid" size={14} />
            </span>{" "}
            {dashboard.name}
          </span>
        }
        sub={
          <>
            {dashboard.description ? <span>{dashboard.description}</span> : null}
            {dashboard.description ? " · " : null}
            <span>
              {t("agt.dash.updatedMeta", {
                time: formatTimestamp(dashboard.updated_at),
                by: dashboard.updated_by || t("agt.common.none"),
              })}
            </span>
          </>
        }
        actions={
          <div className="agt-row">
            {tab === "doc" && !editing && (
              <Button small primary onClick={startEditing}>
                {t("agt.dash.editDoc")}
              </Button>
            )}
            {!demo && (
              <Button small onClick={() => void refetch()}>
                <Icon name="refresh-cw" size={14} /> {t("agt.overview.refresh")}
              </Button>
            )}
            <Button small danger onClick={() => setConfirmDelete(true)}>
              <Icon name="trash" size={14} /> {t("agt.dash.delete")}
            </Button>
          </div>
        }
      >
        <PageTabs tabs={tabs} value={tab} onChange={setTab} />
      </PageHead>

      <div className="sc">
        {saveErr && (
          <div className="nt err" role="alert" style={{ marginBlockEnd: 12 }}>
            {saveErr}
          </div>
        )}
        {notice && (
          <div className="nt ok" role="status" style={{ marginBlockEnd: 12 }}>
            {notice}
          </div>
        )}

        {tab === "doc" && (
          <div className={editing ? "agt-stack" : "dash-doc-canvas"}>
            {editing ? (
              <div className="agt-stack">
                <div className="dash-doc-toolbar">
                  <div className="agt-row">
                    <select
                      className="dash-insert-select"
                      aria-label={t("agt.dash.insertView")}
                      defaultValue=""
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val) insertTagAtCursor(val);
                        e.target.value = "";
                      }}
                    >
                      <option value="">{`+ ${t("agt.dash.insertView")}`}</option>
                      {dashboard.views.map((v) => (
                        <option key={`v-${v.id}`} value={`{{view:${v.id}}}`}>
                          {t("agt.dash.insertViewItem", { title: v.title, kind: t(`agt.dash.kind.${v.kind}`) })}
                        </option>
                      ))}
                      {dashboard.tables.map((tbl) => (
                        <option key={`t-${tbl.id}`} value={`{{table:${tbl.id}}}`}>
                          {t("agt.dash.insertTable", { name: tbl.name })}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="agt-row">
                    <Button small primary busy={saving} onClick={() => void handleSaveDoc()}>
                      {saving ? t("agt.dash.saving") : t("agt.dash.save")}
                    </Button>
                    <Button small onClick={() => setEditing(false)}>
                      {t("agt.dash.cancel")}
                    </Button>
                  </div>
                </div>

                <div className="dash-editor-split">
                  <div className="dash-editor-pane">
                    <div className="agt-field">
                      <label htmlFor="dash-edit-name">{t("agt.dash.fieldName")}</label>
                      <input
                        id="dash-edit-name"
                        type="text"
                        value={draftName}
                        onChange={(e) => setDraftName(e.target.value)}
                      />
                    </div>
                    <div className="agt-field">
                      <label htmlFor="dash-edit-desc">{t("agt.dash.fieldDesc")}</label>
                      <input
                        id="dash-edit-desc"
                        type="text"
                        value={draftDesc}
                        onChange={(e) => setDraftDesc(e.target.value)}
                      />
                    </div>
                    <div className="agt-field">
                      <label htmlFor="dash-edit-md">{t("agt.dash.fieldMarkdown")}</label>
                      <textarea
                        ref={textareaRef}
                        id="dash-edit-md"
                        className="dash-md-textarea"
                        value={draftMd}
                        onChange={(e) => setDraftMd(e.target.value)}
                      />
                      <span className="agt-meta">{t("agt.dash.markdownHint")}</span>
                    </div>
                  </div>

                  <div className="dash-preview-pane">
                    <div className="agt-meta">{t("agt.dash.preview")}</div>
                    <DashboardMarkdown dashboard={previewDashboard} />
                  </div>
                </div>
              </div>
            ) : (
              <DashboardMarkdown dashboard={dashboard} onAppendRow={handleAppendRow} onDeleteRow={handleDeleteRow} />
            )}
          </div>
        )}

        {tab === "tables" && (
          <TablesTab
            dashboard={dashboard}
            saving={saving}
            onSaveDashboard={(next) => void persistDashboard(next, t("agt.dash.saved"))}
            onAppendRow={handleAppendRow}
            onDeleteRow={handleDeleteRow}
          />
        )}

        {tab === "views" && (
          <ViewsTab
            dashboard={dashboard}
            saving={saving}
            onSaveDashboard={(next, msg) => void persistDashboard(next, msg ?? t("agt.dash.saved"))}
          />
        )}
      </div>

      {confirmDelete && (
        <Confirm
          title={t("agt.dash.delete")}
          action={t("rules.delete")}
          cancel={t("agt.dash.cancel")}
          safe
          onConfirm={() => void handleDeleteDashboard()}
          onClose={() => setConfirmDelete(false)}
        >
          <p>{t("agt.dash.deleteConfirm", { name: dashboard.name })}</p>
        </Confirm>
      )}
    </>
  );
}

function TablesTab({
  dashboard,
  saving,
  onSaveDashboard,
  onAppendRow,
  onDeleteRow,
}: {
  dashboard: Dashboard;
  saving: boolean;
  onSaveDashboard: (next: Dashboard) => void;
  onAppendRow: (tableId: string, input: DashboardRowInput) => Promise<void>;
  onDeleteRow: (tableId: string, rowId: string) => Promise<void>;
}) {
  const t = useT();
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newId, setNewId] = useState("");
  const [newDesc, setNewDesc] = useState("");

  const handleCreateTable = () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    const baseId = slugifyId(newId.trim() || trimmed, "table");
    let uniqueId = baseId;
    let idx = 2;
    while (dashboard.tables.some((tbl) => tbl.id === uniqueId)) {
      uniqueId = `${baseId}_${idx}`;
      idx += 1;
    }
    const created: DashboardTable = {
      id: uniqueId,
      name: trimmed,
      ...(newDesc.trim() ? { description: newDesc.trim() } : {}),
      columns: [
        { key: "title", label: t("agt.dash.fieldName"), type: "text" },
        { key: "value", label: t("agt.dash.type.number"), type: "number" },
        { key: "status", label: t("agt.dash.type.status"), type: "status" },
      ],
      rows: [],
    };
    onSaveDashboard({ ...dashboard, tables: [...dashboard.tables, created] });
    setCreating(false);
    setNewName("");
    setNewId("");
    setNewDesc("");
  };

  return (
    <div className="agt-stack">
      <div className="agt-row">
        <Button small primary onClick={() => setCreating((v) => !v)}>
          <Icon name="plus" size={14} /> {t("agt.dash.newTable")}
        </Button>
      </div>

      {creating && (
        <Card title={t("agt.dash.newTable")}>
          <div className="agt-form-grid">
            <div className="agt-field">
              <label>{t("agt.dash.tableName")}</label>
              <input type="text" value={newName} onChange={(e) => setNewName(e.target.value)} />
            </div>
            <div className="agt-field">
              <label>{t("agt.dash.tableId")}</label>
              <input
                type="text"
                value={newId}
                placeholder={slugifyId(newName || "metrics", "table")}
                onChange={(e) => setNewId(e.target.value)}
              />
            </div>
            <div className="agt-field wide">
              <label>{t("agt.dash.tableDesc")}</label>
              <input type="text" value={newDesc} onChange={(e) => setNewDesc(e.target.value)} />
            </div>
          </div>
          <div className="agt-row" style={{ marginBlockStart: 12 }}>
            <Button small primary disabled={!newName.trim()} busy={saving} onClick={handleCreateTable}>
              {t("agt.dash.save")}
            </Button>
            <Button small onClick={() => setCreating(false)}>
              {t("agt.dash.cancel")}
            </Button>
          </div>
        </Card>
      )}

      {dashboard.tables.length === 0 ? (
        <p className="sub">{t("agt.dash.noTables")}</p>
      ) : (
        dashboard.tables.map((tbl) => (
          <TableEditorCard
            key={`${tbl.id}:${JSON.stringify(tbl.columns)}`}
            table={tbl}
            saving={saving}
            onUpdateTable={(updated) =>
              onSaveDashboard({
                ...dashboard,
                tables: dashboard.tables.map((x) => (x.id === tbl.id ? updated : x)),
              })
            }
            onDeleteTable={() =>
              onSaveDashboard({
                ...dashboard,
                tables: dashboard.tables.filter((x) => x.id !== tbl.id),
                views: dashboard.views.filter((v) => v.table_id !== tbl.id),
              })
            }
            onAppendRow={onAppendRow}
            onDeleteRow={onDeleteRow}
          />
        ))
      )}
    </div>
  );
}

function TableEditorCard({
  table,
  saving,
  onUpdateTable,
  onDeleteTable,
  onAppendRow,
  onDeleteRow,
}: {
  table: DashboardTable;
  saving: boolean;
  onUpdateTable: (next: DashboardTable) => void;
  onDeleteTable: () => void;
  onAppendRow: (tableId: string, input: DashboardRowInput) => Promise<void>;
  onDeleteRow: (tableId: string, rowId: string) => Promise<void>;
}) {
  const t = useT();
  const [cols, setCols] = useState<DashboardColumn[]>(() => structuredClone(table.columns));
  const [schemaDirty, setSchemaDirty] = useState(false);

  const updateCol = (idx: number, patch: Partial<DashboardColumn>) => {
    setCols((prev) =>
      prev.map((c, i) => {
        if (i !== idx) return c;
        const next: DashboardColumn = {
          key: patch.key !== undefined ? patch.key : c.key,
          label: patch.label !== undefined ? patch.label : c.label,
          type: patch.type !== undefined ? patch.type : c.type,
        };
        const unit = patch.unit !== undefined ? patch.unit : c.unit;
        if (unit) next.unit = unit;
        return next;
      }),
    );
    setSchemaDirty(true);
  };

  const addColumn = () => {
    const nextIdx = cols.length + 1;
    setCols((prev) => [...prev, { key: `col_${nextIdx}`, label: `col_${nextIdx}`, type: "text" }]);
    setSchemaDirty(true);
  };

  const removeColumn = (idx: number) => {
    setCols((prev) => prev.filter((_, i) => i !== idx));
    setSchemaDirty(true);
  };

  const saveSchema = () => {
    const cleaned = cols
      .map((c) => {
        const key = c.key.trim();
        if (!key) return null;
        const item: DashboardColumn = {
          key,
          label: c.label.trim() || key,
          type: c.type,
          ...(c.unit?.trim() ? { unit: c.unit.trim() } : {}),
        };
        return item;
      })
      .filter((c): c is DashboardColumn => c !== null);
    onUpdateTable({ ...table, columns: cleaned });
    setSchemaDirty(false);
  };

  const fullView: DashboardView = {
    id: `grid-${table.id}`,
    title: table.name,
    table_id: table.id,
    kind: "table",
  };

  return (
    <Card
      title={`${table.name} · ${table.id}`}
      actions={
        <Button small danger onClick={onDeleteTable}>
          <Icon name="trash" size={14} /> {t("agt.dash.deleteTable")}
        </Button>
      }
    >
      <div className="agt-stack">
        {table.description && <p className="sub">{table.description}</p>}

        <details className="agt-details">
          <summary>{`${t("agt.dash.schemaTitle")} (${cols.length})`}</summary>
          <div className="agt-details-body agt-stack">
            <div className="agt-table-wrap">
              <table className="agt-table dash-schema-table">
                <thead>
                  <tr>
                    <th>{t("agt.dash.colLabel")}</th>
                    <th>{t("agt.dash.colKey")}</th>
                    <th>{t("agt.dash.colType")}</th>
                    <th>{t("agt.dash.colUnit")}</th>
                    <th className="num">{t("agt.ai.colActions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {cols.map((col, idx) => (
                    <tr key={`${idx}-${col.key}`}>
                      <td>
                        <input
                          type="text"
                          value={col.label}
                          onChange={(e) => updateCol(idx, { label: e.target.value })}
                        />
                      </td>
                      <td>
                        <input type="text" value={col.key} onChange={(e) => updateCol(idx, { key: e.target.value })} />
                      </td>
                      <td>
                        <select
                          value={col.type}
                          onChange={(e) => updateCol(idx, { type: e.target.value as DashboardColumnType })}
                        >
                          {COL_TYPES.map((ct) => (
                            <option key={ct} value={ct}>
                              {t(`agt.dash.type.${ct}`)}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <input
                          type="text"
                          value={col.unit ?? ""}
                          onChange={(e) => updateCol(idx, { unit: e.target.value })}
                        />
                      </td>
                      <td className="num">
                        <Button
                          small
                          className="btn-icon"
                          aria-label={t("agt.dash.removeColumn")}
                          onClick={() => removeColumn(idx)}
                        >
                          <Icon name="trash" size={14} />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="agt-row">
              <Button small onClick={addColumn}>
                <Icon name="plus" size={14} /> {t("agt.dash.addColumn")}
              </Button>
              {schemaDirty && (
                <Button small primary busy={saving} onClick={saveSchema}>
                  {t("agt.dash.saveSchema")}
                </Button>
              )}
            </div>
          </div>
        </details>

        <DashboardViewBlock view={fullView} table={table} onAppendRow={onAppendRow} onDeleteRow={onDeleteRow} compact />
      </div>
    </Card>
  );
}

function ViewsTab({
  dashboard,
  saving,
  onSaveDashboard,
}: {
  dashboard: Dashboard;
  saving: boolean;
  onSaveDashboard: (next: Dashboard, notice?: string) => void;
}) {
  const t = useT();
  const [creating, setCreating] = useState(false);

  const firstTable = dashboard.tables[0];
  const makeDefaultDraft = (): DashboardView => ({
    id: "",
    title: "",
    table_id: firstTable?.id ?? "",
    kind: "table",
    columns: firstTable ? firstTable.columns.map((c) => c.key) : [],
    ...(firstTable?.columns[0] ? { x_column: firstTable.columns[0].key } : {}),
    y_columns: firstTable
      ? firstTable.columns.filter((c) => c.type === "currency" || c.type === "number").map((c) => c.key)
      : [],
  });

  const [newView, setNewView] = useState<DashboardView>(makeDefaultDraft);

  const handleCreateView = () => {
    if (!newView.title.trim() || !newView.table_id) return;
    const baseId = slugifyId(newView.id.trim() || newView.title, "view");
    let uniqueId = baseId;
    let idx = 2;
    while (dashboard.views.some((v) => v.id === uniqueId)) {
      uniqueId = `${baseId}-${idx}`;
      idx += 1;
    }
    const created: DashboardView = {
      ...newView,
      id: uniqueId,
      title: newView.title.trim(),
    };
    onSaveDashboard({ ...dashboard, views: [...dashboard.views, created] });
    setCreating(false);
    setNewView(makeDefaultDraft());
  };

  const handleInsertIntoDoc = (viewId: string) => {
    const tag = `{{view:${viewId}}}`;
    const nextMd = `${dashboard.markdown.trimEnd()}\n\n${tag}\n`;
    onSaveDashboard({ ...dashboard, markdown: nextMd }, t("agt.dash.insertedToDoc", { tag }));
  };

  return (
    <div className="agt-stack">
      <div className="agt-row">
        <Button
          small
          primary
          disabled={dashboard.tables.length === 0}
          onClick={() => {
            setNewView(makeDefaultDraft());
            setCreating((v) => !v);
          }}
        >
          <Icon name="plus" size={14} /> {t("agt.dash.newView")}
        </Button>
      </div>

      {creating && (
        <ViewEditorCard
          view={newView}
          tables={dashboard.tables}
          isNew
          saving={saving}
          onChange={setNewView}
          onSave={handleCreateView}
          onCancel={() => setCreating(false)}
        />
      )}

      {dashboard.views.length === 0 ? (
        <p className="sub">{t("agt.dash.noViews")}</p>
      ) : (
        dashboard.views.map((view) => (
          <SavedViewCard
            key={`${view.id}:${JSON.stringify(view)}`}
            view={view}
            tables={dashboard.tables}
            saving={saving}
            onSave={(updated) =>
              onSaveDashboard({
                ...dashboard,
                views: dashboard.views.map((x) => (x.id === view.id ? updated : x)),
              })
            }
            onDelete={() =>
              onSaveDashboard({
                ...dashboard,
                views: dashboard.views.filter((x) => x.id !== view.id),
              })
            }
            onInsert={() => handleInsertIntoDoc(view.id)}
          />
        ))
      )}
    </div>
  );
}

function SavedViewCard({
  view,
  tables,
  saving,
  onSave,
  onDelete,
  onInsert,
}: {
  view: DashboardView;
  tables: readonly DashboardTable[];
  saving: boolean;
  onSave: (next: DashboardView) => void;
  onDelete: () => void;
  onInsert: () => void;
}) {
  const [draft, setDraft] = useState<DashboardView>(() => structuredClone(view));
  return (
    <ViewEditorCard
      view={draft}
      tables={tables}
      isNew={false}
      saving={saving}
      onChange={setDraft}
      onSave={() => onSave(draft)}
      onDelete={onDelete}
      onInsert={onInsert}
    />
  );
}

function ViewEditorCard({
  view,
  tables,
  isNew,
  saving,
  onChange,
  onSave,
  onCancel,
  onDelete,
  onInsert,
}: {
  view: DashboardView;
  tables: readonly DashboardTable[];
  isNew: boolean;
  saving: boolean;
  onChange: (next: DashboardView) => void;
  onSave: () => void;
  onCancel?: () => void;
  onDelete?: () => void;
  onInsert?: () => void;
}) {
  const t = useT();
  const table = tables.find((x) => x.id === view.table_id) ?? tables[0];
  const isChart = view.kind === "bar" || view.kind === "line";

  const toggleInList = (current: readonly string[] | undefined, key: string): string[] => {
    const list = current ?? [];
    return list.includes(key) ? list.filter((x) => x !== key) : [...list, key];
  };

  return (
    <Card
      title={isNew ? t("agt.dash.newView") : `${view.title} · {{view:${view.id}}}`}
      actions={
        !isNew ? (
          <div className="agt-row">
            {onInsert && (
              <Button small onClick={onInsert}>
                <Icon name="plus" size={14} /> {t("agt.dash.insertIntoDoc")}
              </Button>
            )}
            {onDelete && (
              <Button small danger onClick={onDelete}>
                <Icon name="trash" size={14} /> {t("agt.dash.deleteView")}
              </Button>
            )}
          </div>
        ) : undefined
      }
    >
      <div className="agt-stack">
        <div className="agt-form-grid">
          <div className="agt-field">
            <label>{t("agt.dash.viewTitle")}</label>
            <input type="text" value={view.title} onChange={(e) => onChange({ ...view, title: e.target.value })} />
          </div>

          {isNew && (
            <div className="agt-field">
              <label>{t("agt.dash.viewId")}</label>
              <input
                type="text"
                value={view.id}
                placeholder={slugifyId(view.title || "view", "view")}
                onChange={(e) => onChange({ ...view, id: e.target.value })}
              />
            </div>
          )}

          <div className="agt-field">
            <label>{t("agt.dash.viewTable")}</label>
            <select
              value={view.table_id}
              onChange={(e) => {
                const nextTable = tables.find((x) => x.id === e.target.value);
                onChange({
                  ...view,
                  table_id: e.target.value,
                  columns: nextTable ? nextTable.columns.map((c) => c.key) : [],
                  ...(nextTable?.columns[0] ? { x_column: nextTable.columns[0].key } : {}),
                  y_columns: nextTable
                    ? nextTable.columns.filter((c) => c.type === "currency" || c.type === "number").map((c) => c.key)
                    : [],
                });
              }}
            >
              {tables.map((tbl) => (
                <option key={tbl.id} value={tbl.id}>
                  {tbl.name}
                </option>
              ))}
            </select>
          </div>

          <div className="agt-field">
            <label>{t("agt.dash.viewKind")}</label>
            <select
              value={view.kind}
              onChange={(e) => onChange({ ...view, kind: e.target.value as DashboardViewKind })}
            >
              {VIEW_KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(`agt.dash.kind.${k}`)}
                </option>
              ))}
            </select>
          </div>

          {table && isChart && (
            <>
              <div className="agt-field">
                <label>{t("agt.dash.viewXCol")}</label>
                <select value={view.x_column ?? ""} onChange={(e) => onChange({ ...view, x_column: e.target.value })}>
                  {table.columns.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="agt-field wide">
                <label>{t("agt.dash.viewYCols")}</label>
                <div className="agt-model-chips">
                  {table.columns.map((c) => {
                    const active = (view.y_columns ?? []).includes(c.key);
                    return (
                      <button
                        key={c.key}
                        type="button"
                        className={`agt-chip ${active ? "active" : ""}`.trim()}
                        onClick={() => onChange({ ...view, y_columns: toggleInList(view.y_columns, c.key) })}
                      >
                        {c.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {table && !isChart && (
            <div className="agt-field wide">
              <label>{t("agt.dash.viewCols")}</label>
              <div className="agt-model-chips">
                {table.columns.map((c) => {
                  const active = (view.columns ?? []).includes(c.key);
                  return (
                    <button
                      key={c.key}
                      type="button"
                      className={`agt-chip ${active ? "active" : ""}`.trim()}
                      onClick={() => onChange({ ...view, columns: toggleInList(view.columns, c.key) })}
                    >
                      {c.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {table && (
            <>
              <div className="agt-field">
                <label>{t("agt.dash.viewSortBy")}</label>
                <select
                  value={view.sort_by ?? ""}
                  onChange={(e) => {
                    const next: DashboardView = { ...view };
                    if (e.target.value) {
                      next.sort_by = e.target.value;
                      next.sort_dir = next.sort_dir ?? "asc";
                    } else {
                      delete next.sort_by;
                      delete next.sort_dir;
                    }
                    onChange(next);
                  }}
                >
                  <option value="">{t("agt.dash.viewSortNone")}</option>
                  {table.columns.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="agt-field">
                <label>{t("agt.dash.viewLimit")}</label>
                <input
                  type="number"
                  min={0}
                  value={view.limit ?? 0}
                  onChange={(e) => {
                    const n = Math.max(0, Math.floor(Number(e.target.value) || 0));
                    const next: DashboardView = { ...view };
                    if (n > 0) next.limit = n;
                    else delete next.limit;
                    onChange(next);
                  }}
                />
              </div>
            </>
          )}
        </div>

        <div className="agt-row">
          <Button small primary disabled={!view.title.trim() || !view.table_id} busy={saving} onClick={onSave}>
            {t("agt.dash.save")}
          </Button>
          {onCancel && (
            <Button small onClick={onCancel}>
              {t("agt.dash.cancel")}
            </Button>
          )}
          {!isNew && (
            <span className="agt-meta">
              {`${t("agt.dash.embedCode")}: `}
              <code className="agt-mono">{`{{view:${view.id}}}`}</code>
            </span>
          )}
        </div>

        {table && (
          <div className="agt-stack">
            <span className="agt-meta">{t("agt.dash.preview")}</span>
            <DashboardViewBlock view={view} table={table} compact />
          </div>
        )}
      </div>
    </Card>
  );
}
