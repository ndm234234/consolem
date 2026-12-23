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
  appendDocumentRow,
  buildTemplateInput,
  createDocument,
  deleteDocument,
  deleteDocumentRow,
  isDemoMode,
  slugifyId,
  updateDocument,
  useDocument,
} from "./api";
import { DocumentMarkdown } from "./DocumentMarkdown";
import { DocumentViewBlock } from "./DocumentViews";
import "./documents.css";
import type {
  Document,
  DocumentColumn,
  DocumentColumnType,
  DocumentRowInput,
  DocumentTable,
  DocumentTemplateKind,
  DocumentView,
  DocumentViewKind,
} from "./types";

type DashTab = "doc" | "tables" | "views";

const COL_TYPES: readonly DocumentColumnType[] = ["text", "number", "currency", "date", "status", "boolean"];
const VIEW_KINDS: readonly DocumentViewKind[] = ["table", "kpi", "bar", "line", "cards"];
const DOC_ID_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;

function autoDocSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

function formatTimestamp(ts: number): string {
  if (!ts) return "—";
  try {
    return new Date(ts * 1000).toLocaleString();
  } catch {
    return String(ts);
  }
}

export function DocumentPage({ id }: { id: string | null }) {
  if (id === null) return <NewDocumentPage />;
  return <ExistingDocumentPage key={id} id={id} />;
}

function NewDocumentPage() {
  const t = useT();
  const problemText = useProblemText();
  const queryClient = useQueryClient();
  const { open } = usePage();

  const [name, setName] = useState("");
  const [docId, setDocId] = useState("");
  const [idTouched, setIdTouched] = useState(false);
  const [description, setDescription] = useState("");
  const [template, setTemplate] = useState<DocumentTemplateKind>("finance");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError(t("agt.doc.errName"));
      return;
    }
    const finalId = docId.trim().toLowerCase();
    if (finalId && !DOC_ID_RE.test(finalId)) {
      setError(t("agt.doc.errId"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const input = buildTemplateInput(template, trimmed, description);
      const created = await createDocument({ ...input, ...(finalId ? { id: finalId } : {}) });
      if (!isDemoMode()) {
        await queryClient.invalidateQueries({ queryKey: ["agt", "documents"] });
      }
      open({ type: "document", id: created.id });
    } catch (err) {
      setError(t("agt.doc.errSave", { reason: problemText(err) }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHead under={t("agt.doc.navGroup")} title={t("agt.doc.newTitle")} sub={t("agt.doc.newSub")} />
      <div className="sc">
        <div className="dash-doc-canvas">
          <Card title={t("agt.doc.newTitle")} error={error ?? undefined}>
            <div className="agt-stack">
              <div className="agt-field">
                <label htmlFor="dash-new-name">{t("agt.doc.fieldName")}</label>
                <input
                  id="dash-new-name"
                  type="text"
                  value={name}
                  placeholder={t("agt.doc.fieldNamePlaceholder")}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    setName(nextName);
                    if (!idTouched) {
                      setDocId(autoDocSlug(nextName));
                    }
                  }}
                />
              </div>

              <div className="agt-field">
                <label htmlFor="dash-new-id">{t("agt.doc.fieldId")}</label>
                <input
                  id="dash-new-id"
                  type="text"
                  className="agt-mono"
                  value={docId}
                  placeholder={t("agt.doc.fieldIdPlaceholder")}
                  onChange={(e) => {
                    setIdTouched(true);
                    setDocId(e.target.value);
                  }}
                />
                <span className="agt-meta">{t("agt.doc.fieldIdHint")}</span>
              </div>

              <div className="agt-field">
                <label htmlFor="dash-new-desc">{t("agt.doc.fieldDesc")}</label>
                <textarea
                  id="dash-new-desc"
                  value={description}
                  placeholder={t("agt.doc.fieldDescPlaceholder")}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>

              <div className="agt-field">
                <label>{t("agt.doc.template")}</label>
                <div className="dash-tpl-grid">
                  {(["blank", "finance"] as const).map((tpl) => (
                    <button
                      key={tpl}
                      type="button"
                      className={`dash-tpl-card ${template === tpl ? "active" : ""}`.trim()}
                      onClick={() => setTemplate(tpl)}
                    >
                      <strong>{t(tpl === "blank" ? "agt.doc.tplBlank" : "agt.doc.tplFinance")}</strong>
                      <span className="agt-meta">
                        {t(tpl === "blank" ? "agt.doc.tplBlankHint" : "agt.doc.tplFinanceHint")}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="agt-row">
                <Button primary busy={busy} onClick={() => void handleCreate()}>
                  <Icon name="plus" size={14} /> {t("agt.doc.createBtn")}
                </Button>
                <Button onClick={() => open({ type: "documents" })}>{t("agt.doc.cancel")}</Button>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

function ExistingDocumentPage({ id }: { id: string }) {
  const t = useT();
  const problemText = useProblemText();
  const queryClient = useQueryClient();
  const { open } = usePage();
  const demo = isDemoMode();
  const { data: document, isLoading, error, refetch } = useDocument(id);

  const [tab, setTab] = useState<DashTab>("doc");
  const [editing, setEditing] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState("");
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
      await queryClient.invalidateQueries({ queryKey: ["agt", "documents"] });
    }
  };

  const persistDocument = async (next: Document, feedback?: string): Promise<boolean> => {
    setSaving(true);
    setSaveErr(null);
    try {
      const updated = await updateDocument(id, next);
      if (!demo) {
        queryClient.setQueryData(["agt", "documents", id], updated);
      }
      await invalidate();
      if (feedback) setNotice(feedback);
      return true;
    } catch (err) {
      setSaveErr(t("agt.doc.errSave", { reason: problemText(err) }));
      return false;
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) {
    return (
      <>
        <PageHead under={t("agt.doc.navGroup")} title={t("agt.doc.loading")} />
        <div className="sc" aria-busy="true" />
      </>
    );
  }

  if (!document) {
    return (
      <>
        <PageHead under={t("agt.doc.navGroup")} title={t("agt.doc.navGroup")} />
        <div className="sc">
          <div className="nt err" role="alert">
            {error ? t("agt.doc.loadError", { reason: problemText(error) }) : t("agt.doc.notFound")}
          </div>
        </div>
      </>
    );
  }

  const startEditing = () => {
    setDraftName(document.name);
    setDraftDesc(document.description);
    setDraftMd(document.markdown);
    setNotice(null);
    setSaveErr(null);
    setEditing(true);
  };

  const handleSaveDoc = async () => {
    const trimmed = draftName.trim();
    if (!trimmed) {
      setSaveErr(t("agt.doc.errName"));
      return;
    }
    const ok = await persistDocument(
      {
        ...document,
        name: trimmed,
        description: draftDesc.trim(),
        markdown: draftMd,
      },
      t("agt.doc.saved"),
    );
    if (ok) setEditing(false);
  };

  const startRenaming = () => {
    setRenameValue(document.name);
    setSaveErr(null);
    setNotice(null);
    setRenaming(true);
  };

  const handleSaveRename = async () => {
    const trimmed = renameValue.trim();
    if (!trimmed) {
      setSaveErr(t("agt.doc.errName"));
      return;
    }
    if (trimmed === document.name) {
      setRenaming(false);
      return;
    }
    const ok = await persistDocument({ ...document, name: trimmed }, t("agt.doc.saved"));
    if (ok) {
      setDraftName(trimmed);
      setRenaming(false);
    }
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

  const handleAppendRow = async (tableId: string, input: DocumentRowInput) => {
    setSaveErr(null);
    try {
      await appendDocumentRow(document.id, tableId, input);
      await invalidate();
    } catch (err) {
      setSaveErr(t("agt.doc.errSave", { reason: problemText(err) }));
    }
  };

  const handleDeleteRow = async (tableId: string, rowId: string) => {
    setSaveErr(null);
    try {
      await deleteDocumentRow(document.id, tableId, rowId);
      await invalidate();
    } catch (err) {
      setSaveErr(t("agt.doc.errSave", { reason: problemText(err) }));
    }
  };

  const handleDeleteDocument = async () => {
    await deleteDocument(document.id);
    await invalidate();
    open({ type: "documents" });
  };

  const tabs: { id: DashTab; label: string }[] = [
    { id: "doc", label: t("agt.doc.tab.doc") },
    { id: "tables", label: `${t("agt.doc.tab.tables")} (${document.tables.length})` },
    { id: "views", label: `${t("agt.doc.tab.views")} (${document.views.length})` },
  ];

  const previewDocument: Document = editing
    ? { ...document, name: draftName || document.name, description: draftDesc, markdown: draftMd }
    : document;

  return (
    <>
      <PageHead
        under={t("agt.doc.navGroup")}
        title={
          renaming ? (
            <span className="agt-row" style={{ gap: 6, flexWrap: "nowrap" }}>
              <input
                type="text"
                style={{ fontSize: 16, fontWeight: 600, minWidth: 220, padding: "4px 8px" }}
                value={renameValue}
                aria-label={t("agt.doc.fieldName")}
                autoFocus
                disabled={saving}
                onChange={(e) => setRenameValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleSaveRename();
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    setRenaming(false);
                  }
                }}
              />
              <Button small primary busy={saving} onClick={() => void handleSaveRename()}>
                {t("agt.doc.save")}
              </Button>
              <Button small disabled={saving} onClick={() => setRenaming(false)}>
                {t("agt.doc.cancel")}
              </Button>
            </span>
          ) : (
            <span className="rl-h1">
              <span className="rl-ic">
                <Icon name="book-open" size={14} />
              </span>{" "}
              {document.name}
              <Button
                small
                style={{ marginInlineStart: 8 }}
                title={t("agt.doc.rename")}
                aria-label={t("agt.doc.rename")}
                onClick={startRenaming}
              >
                <Icon name="pencil" size={13} />
              </Button>
            </span>
          )
        }
        sub={
          <>
            <span>
              {`${t("agt.doc.idLabel")}: `}
              <code className="agt-mono">{document.id}</code>
            </span>
            {" · "}
            {document.description ? (
              <>
                <span>{document.description}</span>
                {" · "}
              </>
            ) : null}
            <span>
              {t("agt.doc.updatedMeta", {
                time: formatTimestamp(document.updated_at),
                by: document.updated_by || t("agt.common.none"),
              })}
            </span>
          </>
        }
        actions={
          <div className="agt-row">
            {tab === "doc" && !editing && (
              <Button small primary onClick={startEditing}>
                {t("agt.doc.editDoc")}
              </Button>
            )}
            {!demo && (
              <Button small onClick={() => void refetch()}>
                <Icon name="refresh-cw" size={14} /> {t("agt.overview.refresh")}
              </Button>
            )}
            <Button small danger onClick={() => setConfirmDelete(true)}>
              <Icon name="trash" size={14} /> {t("agt.doc.delete")}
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
                      aria-label={t("agt.doc.insertView")}
                      defaultValue=""
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val) insertTagAtCursor(val);
                        e.target.value = "";
                      }}
                    >
                      <option value="">{`+ ${t("agt.doc.insertView")}`}</option>
                      {document.views.map((v) => (
                        <option key={`v-${v.id}`} value={`{{view:${v.id}}}`}>
                          {t("agt.doc.insertViewItem", { title: v.title, kind: t(`agt.doc.kind.${v.kind}`) })}
                        </option>
                      ))}
                      {document.tables.map((tbl) => (
                        <option key={`t-${tbl.id}`} value={`{{table:${tbl.id}}}`}>
                          {t("agt.doc.insertTable", { name: tbl.name })}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="agt-row">
                    <Button small primary busy={saving} onClick={() => void handleSaveDoc()}>
                      {saving ? t("agt.doc.saving") : t("agt.doc.save")}
                    </Button>
                    <Button small onClick={() => setEditing(false)}>
                      {t("agt.doc.cancel")}
                    </Button>
                  </div>
                </div>

                <div className="dash-editor-split">
                  <div className="dash-editor-pane">
                    <div className="agt-field">
                      <label htmlFor="dash-edit-name">{t("agt.doc.fieldName")}</label>
                      <input
                        id="dash-edit-name"
                        type="text"
                        value={draftName}
                        onChange={(e) => setDraftName(e.target.value)}
                      />
                    </div>
                    <div className="agt-field">
                      <label htmlFor="dash-edit-desc">{t("agt.doc.fieldDesc")}</label>
                      <input
                        id="dash-edit-desc"
                        type="text"
                        value={draftDesc}
                        onChange={(e) => setDraftDesc(e.target.value)}
                      />
                    </div>
                    <div className="agt-field">
                      <label htmlFor="dash-edit-md">{t("agt.doc.fieldMarkdown")}</label>
                      <textarea
                        ref={textareaRef}
                        id="dash-edit-md"
                        className="dash-md-textarea"
                        value={draftMd}
                        onChange={(e) => setDraftMd(e.target.value)}
                      />
                      <span className="agt-meta">{t("agt.doc.markdownHint")}</span>
                    </div>
                  </div>

                  <div className="dash-preview-pane">
                    <div className="agt-meta">{t("agt.doc.preview")}</div>
                    <DocumentMarkdown document={previewDocument} />
                  </div>
                </div>
              </div>
            ) : (
              <DocumentMarkdown document={document} onAppendRow={handleAppendRow} onDeleteRow={handleDeleteRow} />
            )}
          </div>
        )}

        {tab === "tables" && (
          <TablesTab
            document={document}
            saving={saving}
            onSaveDocument={(next) => void persistDocument(next, t("agt.doc.saved"))}
            onAppendRow={handleAppendRow}
            onDeleteRow={handleDeleteRow}
          />
        )}

        {tab === "views" && (
          <ViewsTab
            document={document}
            saving={saving}
            onSaveDocument={(next, msg) => void persistDocument(next, msg ?? t("agt.doc.saved"))}
          />
        )}
      </div>

      {confirmDelete && (
        <Confirm
          title={t("agt.doc.delete")}
          action={t("rules.delete")}
          cancel={t("agt.doc.cancel")}
          safe
          onConfirm={() => void handleDeleteDocument()}
          onClose={() => setConfirmDelete(false)}
        >
          <p>{t("agt.doc.deleteConfirm", { name: document.name })}</p>
        </Confirm>
      )}
    </>
  );
}

function TablesTab({
  document,
  saving,
  onSaveDocument,
  onAppendRow,
  onDeleteRow,
}: {
  document: Document;
  saving: boolean;
  onSaveDocument: (next: Document) => void;
  onAppendRow: (tableId: string, input: DocumentRowInput) => Promise<void>;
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
    while (document.tables.some((tbl) => tbl.id === uniqueId)) {
      uniqueId = `${baseId}_${idx}`;
      idx += 1;
    }
    const created: DocumentTable = {
      id: uniqueId,
      name: trimmed,
      ...(newDesc.trim() ? { description: newDesc.trim() } : {}),
      columns: [
        { key: "title", label: t("agt.doc.fieldName"), type: "text" },
        { key: "value", label: t("agt.doc.type.number"), type: "number" },
        { key: "status", label: t("agt.doc.type.status"), type: "status" },
      ],
      rows: [],
    };
    onSaveDocument({ ...document, tables: [...document.tables, created] });
    setCreating(false);
    setNewName("");
    setNewId("");
    setNewDesc("");
  };

  return (
    <div className="agt-stack">
      <div className="agt-row">
        <Button small primary onClick={() => setCreating((v) => !v)}>
          <Icon name="plus" size={14} /> {t("agt.doc.newTable")}
        </Button>
      </div>

      {creating && (
        <Card title={t("agt.doc.newTable")}>
          <div className="agt-form-grid">
            <div className="agt-field">
              <label>{t("agt.doc.tableName")}</label>
              <input type="text" value={newName} onChange={(e) => setNewName(e.target.value)} />
            </div>
            <div className="agt-field">
              <label>{t("agt.doc.tableId")}</label>
              <input
                type="text"
                value={newId}
                placeholder={slugifyId(newName || "metrics", "table")}
                onChange={(e) => setNewId(e.target.value)}
              />
            </div>
            <div className="agt-field wide">
              <label>{t("agt.doc.tableDesc")}</label>
              <input type="text" value={newDesc} onChange={(e) => setNewDesc(e.target.value)} />
            </div>
          </div>
          <div className="agt-row" style={{ marginBlockStart: 12 }}>
            <Button small primary disabled={!newName.trim()} busy={saving} onClick={handleCreateTable}>
              {t("agt.doc.save")}
            </Button>
            <Button small onClick={() => setCreating(false)}>
              {t("agt.doc.cancel")}
            </Button>
          </div>
        </Card>
      )}

      {document.tables.length === 0 ? (
        <p className="sub">{t("agt.doc.noTables")}</p>
      ) : (
        document.tables.map((tbl) => (
          <TableEditorCard
            key={`${tbl.id}:${JSON.stringify(tbl.columns)}`}
            table={tbl}
            saving={saving}
            onUpdateTable={(updated) =>
              onSaveDocument({
                ...document,
                tables: document.tables.map((x) => (x.id === tbl.id ? updated : x)),
              })
            }
            onDeleteTable={() =>
              onSaveDocument({
                ...document,
                tables: document.tables.filter((x) => x.id !== tbl.id),
                views: document.views.filter((v) => v.table_id !== tbl.id),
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
  table: DocumentTable;
  saving: boolean;
  onUpdateTable: (next: DocumentTable) => void;
  onDeleteTable: () => void;
  onAppendRow: (tableId: string, input: DocumentRowInput) => Promise<void>;
  onDeleteRow: (tableId: string, rowId: string) => Promise<void>;
}) {
  const t = useT();
  const [cols, setCols] = useState<DocumentColumn[]>(() => structuredClone(table.columns));
  const [schemaDirty, setSchemaDirty] = useState(false);

  const updateCol = (idx: number, patch: Partial<DocumentColumn>) => {
    setCols((prev) =>
      prev.map((c, i) => {
        if (i !== idx) return c;
        const next: DocumentColumn = {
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
        const item: DocumentColumn = {
          key,
          label: c.label.trim() || key,
          type: c.type,
          ...(c.unit?.trim() ? { unit: c.unit.trim() } : {}),
        };
        return item;
      })
      .filter((c): c is DocumentColumn => c !== null);
    onUpdateTable({ ...table, columns: cleaned });
    setSchemaDirty(false);
  };

  const fullView: DocumentView = {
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
          <Icon name="trash" size={14} /> {t("agt.doc.deleteTable")}
        </Button>
      }
    >
      <div className="agt-stack">
        {table.description && <p className="sub">{table.description}</p>}

        <details className="agt-details">
          <summary>{`${t("agt.doc.schemaTitle")} (${cols.length})`}</summary>
          <div className="agt-details-body agt-stack">
            <div className="agt-table-wrap">
              <table className="agt-table dash-schema-table">
                <thead>
                  <tr>
                    <th>{t("agt.doc.colLabel")}</th>
                    <th>{t("agt.doc.colKey")}</th>
                    <th>{t("agt.doc.colType")}</th>
                    <th>{t("agt.doc.colUnit")}</th>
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
                          onChange={(e) => updateCol(idx, { type: e.target.value as DocumentColumnType })}
                        >
                          {COL_TYPES.map((ct) => (
                            <option key={ct} value={ct}>
                              {t(`agt.doc.type.${ct}`)}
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
                          aria-label={t("agt.doc.removeColumn")}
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
                <Icon name="plus" size={14} /> {t("agt.doc.addColumn")}
              </Button>
              {schemaDirty && (
                <Button small primary busy={saving} onClick={saveSchema}>
                  {t("agt.doc.saveSchema")}
                </Button>
              )}
            </div>
          </div>
        </details>

        <DocumentViewBlock view={fullView} table={table} onAppendRow={onAppendRow} onDeleteRow={onDeleteRow} compact />
      </div>
    </Card>
  );
}

function ViewsTab({
  document,
  saving,
  onSaveDocument,
}: {
  document: Document;
  saving: boolean;
  onSaveDocument: (next: Document, notice?: string) => void;
}) {
  const t = useT();
  const [creating, setCreating] = useState(false);

  const firstTable = document.tables[0];
  const makeDefaultDraft = (): DocumentView => ({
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

  const [newView, setNewView] = useState<DocumentView>(makeDefaultDraft);

  const handleCreateView = () => {
    if (!newView.title.trim() || !newView.table_id) return;
    const baseId = slugifyId(newView.id.trim() || newView.title, "view");
    let uniqueId = baseId;
    let idx = 2;
    while (document.views.some((v) => v.id === uniqueId)) {
      uniqueId = `${baseId}-${idx}`;
      idx += 1;
    }
    const created: DocumentView = {
      ...newView,
      id: uniqueId,
      title: newView.title.trim(),
    };
    onSaveDocument({ ...document, views: [...document.views, created] });
    setCreating(false);
    setNewView(makeDefaultDraft());
  };

  const handleInsertIntoDoc = (viewId: string) => {
    const tag = `{{view:${viewId}}}`;
    const nextMd = `${document.markdown.trimEnd()}\n\n${tag}\n`;
    onSaveDocument({ ...document, markdown: nextMd }, t("agt.doc.insertedToDoc", { tag }));
  };

  return (
    <div className="agt-stack">
      <div className="agt-row">
        <Button
          small
          primary
          disabled={document.tables.length === 0}
          onClick={() => {
            setNewView(makeDefaultDraft());
            setCreating((v) => !v);
          }}
        >
          <Icon name="plus" size={14} /> {t("agt.doc.newView")}
        </Button>
      </div>

      {creating && (
        <ViewEditorCard
          view={newView}
          tables={document.tables}
          isNew
          saving={saving}
          onChange={setNewView}
          onSave={handleCreateView}
          onCancel={() => setCreating(false)}
        />
      )}

      {document.views.length === 0 ? (
        <p className="sub">{t("agt.doc.noViews")}</p>
      ) : (
        document.views.map((view) => (
          <SavedViewCard
            key={`${view.id}:${JSON.stringify(view)}`}
            view={view}
            tables={document.tables}
            saving={saving}
            onSave={(updated) =>
              onSaveDocument({
                ...document,
                views: document.views.map((x) => (x.id === view.id ? updated : x)),
              })
            }
            onDelete={() =>
              onSaveDocument({
                ...document,
                views: document.views.filter((x) => x.id !== view.id),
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
  view: DocumentView;
  tables: readonly DocumentTable[];
  saving: boolean;
  onSave: (next: DocumentView) => void;
  onDelete: () => void;
  onInsert: () => void;
}) {
  const [draft, setDraft] = useState<DocumentView>(() => structuredClone(view));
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
  view: DocumentView;
  tables: readonly DocumentTable[];
  isNew: boolean;
  saving: boolean;
  onChange: (next: DocumentView) => void;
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
      title={isNew ? t("agt.doc.newView") : `${view.title} · {{view:${view.id}}}`}
      actions={
        !isNew ? (
          <div className="agt-row">
            {onInsert && (
              <Button small onClick={onInsert}>
                <Icon name="plus" size={14} /> {t("agt.doc.insertIntoDoc")}
              </Button>
            )}
            {onDelete && (
              <Button small danger onClick={onDelete}>
                <Icon name="trash" size={14} /> {t("agt.doc.deleteView")}
              </Button>
            )}
          </div>
        ) : undefined
      }
    >
      <div className="agt-stack">
        <div className="agt-form-grid">
          <div className="agt-field">
            <label>{t("agt.doc.viewTitle")}</label>
            <input type="text" value={view.title} onChange={(e) => onChange({ ...view, title: e.target.value })} />
          </div>

          {isNew && (
            <div className="agt-field">
              <label>{t("agt.doc.viewId")}</label>
              <input
                type="text"
                value={view.id}
                placeholder={slugifyId(view.title || "view", "view")}
                onChange={(e) => onChange({ ...view, id: e.target.value })}
              />
            </div>
          )}

          <div className="agt-field">
            <label>{t("agt.doc.viewTable")}</label>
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
            <label>{t("agt.doc.viewKind")}</label>
            <select value={view.kind} onChange={(e) => onChange({ ...view, kind: e.target.value as DocumentViewKind })}>
              {VIEW_KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(`agt.doc.kind.${k}`)}
                </option>
              ))}
            </select>
          </div>

          {table && isChart && (
            <>
              <div className="agt-field">
                <label>{t("agt.doc.viewXCol")}</label>
                <select value={view.x_column ?? ""} onChange={(e) => onChange({ ...view, x_column: e.target.value })}>
                  {table.columns.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="agt-field wide">
                <label>{t("agt.doc.viewYCols")}</label>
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
              <label>{t("agt.doc.viewCols")}</label>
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
                <label>{t("agt.doc.viewSortBy")}</label>
                <select
                  value={view.sort_by ?? ""}
                  onChange={(e) => {
                    const next: DocumentView = { ...view };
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
                  <option value="">{t("agt.doc.viewSortNone")}</option>
                  {table.columns.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="agt-field">
                <label>{t("agt.doc.viewLimit")}</label>
                <input
                  type="number"
                  min={0}
                  value={view.limit ?? 0}
                  onChange={(e) => {
                    const n = Math.max(0, Math.floor(Number(e.target.value) || 0));
                    const next: DocumentView = { ...view };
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
            {t("agt.doc.save")}
          </Button>
          {onCancel && (
            <Button small onClick={onCancel}>
              {t("agt.doc.cancel")}
            </Button>
          )}
          {!isNew && (
            <span className="agt-meta">
              {`${t("agt.doc.embedCode")}: `}
              <code className="agt-mono">{`{{view:${view.id}}}`}</code>
            </span>
          )}
        </div>

        {table && (
          <div className="agt-stack">
            <span className="agt-meta">{t("agt.doc.preview")}</span>
            <DocumentViewBlock view={view} table={table} compact />
          </div>
        )}
      </div>
    </Card>
  );
}
