import { useId, useRef, useState } from "react";
import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import { Confirm } from "../../../ui/Confirm";
import { Dialog } from "../../../ui/Dialog";
import { Icon } from "../../../ui/Icon";
import { Card } from "../parts";
import { fetchSkillFile, type SkillFileItem } from "./api";

interface Props {
  files: readonly SkillFileItem[];
  onCreate: (name: string, content: string) => Promise<void>;
  onUpdate: (name: string, content: string) => Promise<void>;
  onDelete: (name: string) => Promise<void>;
}

const SKILL_NAME_RE = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

function isValidName(raw: string): boolean {
  const s = raw.trim();
  return SKILL_NAME_RE.test(s) && !s.includes("..");
}

export function SkillFilesSection({ files, onCreate, onUpdate, onDelete }: Props) {
  const t = useT();
  const id = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [uploading, setUploading] = useState(false);
  const [bannerError, setBannerError] = useState("");
  const [deleting, setDeleting] = useState<string | null>(null);

  const [dialog, setDialog] = useState<{ open: boolean; editingName: string | null }>({
    open: false,
    editingName: null,
  });
  const [formName, setFormName] = useState("");
  const [formContent, setFormContent] = useState("");
  const [loadingContent, setLoadingContent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dialogError, setDialogError] = useState("");

  const formatBytes = (n: number | undefined): string => {
    const val = Math.max(0, n ?? 0);
    if (val < 1024) return t("agt.skills.sizeBytes", { n: val });
    return t("agt.skills.sizeKb", { n: (val / 1024).toFixed(1) });
  };

  const openCreate = () => {
    setDialog({ open: true, editingName: null });
    setFormName("");
    setFormContent("");
    setDialogError("");
    setLoadingContent(false);
  };

  const openEdit = async (name: string) => {
    setDialog({ open: true, editingName: name });
    setFormName(name);
    setFormContent("");
    setDialogError("");
    setLoadingContent(true);
    try {
      const detail = await fetchSkillFile(name);
      setFormContent(detail.content);
    } catch (e) {
      setDialogError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoadingContent(false);
    }
  };

  const handleUploadFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setBannerError("");
    setUploading(true);
    try {
      for (const file of Array.from(fileList)) {
        const cleanName = file.name.trim();
        if (!isValidName(cleanName)) {
          setBannerError(t("agt.skills.errName"));
          continue;
        }
        const content = await file.text();
        await onCreate(cleanName, content);
      }
    } catch (e) {
      setBannerError(e instanceof Error ? e.message : String(e));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const submitDialog = async () => {
    const cleanName = formName.trim();
    if (!isValidName(cleanName)) {
      setDialogError(t("agt.skills.errName"));
      return;
    }
    setDialogError("");
    setSaving(true);
    try {
      if (dialog.editingName === null) {
        await onCreate(cleanName, formContent);
      } else {
        await onUpdate(dialog.editingName, formContent);
      }
      setDialog({ open: false, editingName: null });
    } catch (e) {
      setDialogError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card
      title={t("agt.skills.cardTitle")}
      actions={
        <div className="agt-row">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".md,.txt,.mdc"
            className="agt-file-input"
            onChange={(e) => {
              void handleUploadFiles(e.target.files);
            }}
          />
          <Button
            small
            busy={uploading}
            onClick={() => {
              fileInputRef.current?.click();
            }}
          >
            <Icon name="file-text" size={14} /> {uploading ? t("agt.skills.uploading") : t("agt.skills.upload")}
          </Button>
          <Button small primary onClick={openCreate}>
            <Icon name="plus" size={14} /> {t("agt.skills.create")}
          </Button>
        </div>
      }
    >
      <div className="agt-stack">
        <p className="sub">{t("agt.skills.cardSub")}</p>
        {bannerError && (
          <div className="nt err" role="alert">
            {bannerError}
          </div>
        )}

        {files.length === 0 ? (
          <p className="sub">{t("agt.skills.empty")}</p>
        ) : (
          <div className="agt-table-wrap">
            <table className="agt-table">
              <thead>
                <tr>
                  <th>{t("agt.skills.colName")}</th>
                  <th className="num">{t("agt.skills.colSize")}</th>
                  <th>{t("agt.skills.colActions")}</th>
                </tr>
              </thead>
              <tbody>
                {files.map((f) => (
                  <tr key={f.name}>
                    <td>
                      <div>
                        <strong className="agt-mono">{f.name}</strong>
                      </div>
                      <div className="agt-meta agt-mono">{f.path}</div>
                    </td>
                    <td className="num">{formatBytes(f.bytes)}</td>
                    <td>
                      <div className="agt-actions-cell">
                        <Button small onClick={() => void openEdit(f.name)}>
                          {t("agt.skills.actionEdit")}
                        </Button>
                        <Button small danger onClick={() => setDeleting(f.name)}>
                          {t("agt.skills.actionDelete")}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {dialog.open && (
        <Dialog
          wide
          firm
          title={
            dialog.editingName === null
              ? t("agt.skills.dialogNew")
              : t("agt.skills.dialogEdit", { name: dialog.editingName })
          }
          onClose={() => setDialog({ open: false, editingName: null })}
          foot={
            <>
              <Button onClick={() => setDialog({ open: false, editingName: null })}>{t("agt.common.cancel")}</Button>
              <Button primary busy={saving} disabled={loadingContent} onClick={() => void submitDialog()}>
                {t("agt.common.save")}
              </Button>
            </>
          }
        >
          <div className="agt-stack">
            {dialogError && (
              <div className="nt err" role="alert">
                {dialogError}
              </div>
            )}
            <div className="agt-field">
              <label htmlFor={`${id}-sname`}>{t("agt.skills.fieldName")}</label>
              <input
                id={`${id}-sname`}
                type="text"
                disabled={dialog.editingName !== null}
                value={formName}
                placeholder="code-review.md"
                onChange={(e) => setFormName(e.target.value)}
              />
              {dialog.editingName === null && <span className="agt-meta">{t("agt.skills.fieldNameHint")}</span>}
            </div>
            <div className="agt-field">
              <label htmlFor={`${id}-scontent`}>{t("agt.skills.fieldContent")}</label>
              <textarea
                id={`${id}-scontent`}
                rows={12}
                disabled={loadingContent}
                value={loadingContent ? t("agt.skills.loadingContent") : formContent}
                onChange={(e) => setFormContent(e.target.value)}
              />
            </div>
          </div>
        </Dialog>
      )}

      {deleting !== null && (
        <Confirm
          title={t("agt.skills.actionDelete")}
          action={t("agt.skills.actionDelete")}
          safe
          onClose={() => setDeleting(null)}
          onConfirm={() => {
            const target = deleting;
            setDeleting(null);
            void onDelete(target);
          }}
        >
          {t("agt.skills.deleteConfirm", { name: deleting })}
        </Confirm>
      )}
    </Card>
  );
}
