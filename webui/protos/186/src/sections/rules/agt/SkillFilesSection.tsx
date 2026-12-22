import { useId, useRef, useState } from "react";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { Icon } from "../../../ui/Icon";
import { Card } from "../parts";
import { useDeletions } from "../../../core/deletion/deletion";
import { DeleteItem } from "./DeleteItem";
import { isSkillName, uploadSkills } from "./skillUpload";
import type { SkillFile } from "./types";
import { ChangedMeanwhile, type Rights } from "./units";

interface Props {
  files: readonly SkillFile[];
  /** Почему список не прочитан */
  unread: unknown;
  canCreate: boolean;
  rights: (uid: string) => Rights;
  onCreate: (name: string, content: string) => Promise<void>;
  onUpdate: (file: SkillFile, content: string) => Promise<void>;
  onDelete: (uid: string, name: string) => Promise<void>;
}

export function SkillFilesSection(props: Props) {
  const { files, unread, canCreate, rights, onCreate, onUpdate, onDelete } = props;
  const t = useT();
  const leaving = useDeletions().flatMap((d) => d.ids);
  const problemText = useProblemText();
  const id = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [uploading, setUploading] = useState(false);
  const [refused, setRefused] = useState<readonly string[]>([]);
  const [deleting, setDeleting] = useState<SkillFile | null>(null);

  const [dialog, setDialog] = useState<{ open: boolean; editing: SkillFile | null }>({ open: false, editing: null });
  const [formName, setFormName] = useState("");
  const [formContent, setFormContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [dialogError, setDialogError] = useState("");

  const formatBytes = (n: number | undefined): string => {
    const val = Math.max(0, n ?? 0);
    if (val < 1024) return t("agt.skills.sizeBytes", { n: val });
    return t("agt.skills.sizeKb", { n: (val / 1024).toFixed(1) });
  };

  const openCreate = () => {
    setDialog({ open: true, editing: null });
    setFormName("");
    setFormContent("");
    setDialogError("");
  };

  const openEdit = (file: SkillFile) => {
    setDialog({ open: true, editing: file });
    setFormName(file.name);
    setFormContent(file.content);
    setDialogError("");
  };

  const handleUploadFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setRefused([]);
    setUploading(true);
    const { failed } = await uploadSkills([...fileList], onCreate);
    setRefused(
      failed.map(({ name, error }) =>
        t("agt.skills.fileRefused", { name, reason: error === null ? t("agt.skills.badName") : problemText(error) }),
      ),
    );
    setUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const submitDialog = async () => {
    const cleanName = formName.trim();
    if (dialog.editing === null && !isSkillName(cleanName)) {
      setDialogError(t("agt.skills.errName"));
      return;
    }
    setDialogError("");
    setSaving(true);
    try {
      if (dialog.editing === null) {
        await onCreate(cleanName, formContent);
      } else {
        await onUpdate(dialog.editing, formContent);
      }
      setDialog({ open: false, editing: null });
    } catch (e) {
      setDialogError(e instanceof ChangedMeanwhile ? t("agt.skills.changed") : problemText(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card
      title={t("agt.skills.cardTitle")}
      actions={
        canCreate && (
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
        )
      }
    >
      <div className="agt-stack">
        <p className="sub">{t("agt.skills.cardSub")}</p>
        {refused.length > 0 && (
          <div className="nt err" role="alert">
            {refused.map((line) => (
              <div key={line}>{line}</div>
            ))}
          </div>
        )}

        {unread !== null && (
          <div className="nt err" role="alert">
            {t("agt.settings.unread", { reason: problemText(unread) })}
          </div>
        )}
        {unread !== null ? null : files.length === 0 ? (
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
                  <tr key={f.uid}>
                    <td>
                      <div>
                        <strong className="agt-mono">{f.name}</strong>
                      </div>
                      <div className="agt-meta agt-mono">{f.path}</div>
                    </td>
                    <td className="num">{formatBytes(f.bytes)}</td>
                    <td>
                      <div className="agt-actions-cell">
                        {rights(f.uid).edit && (
                          <Button small disabled={leaving.includes(f.uid)} onClick={() => openEdit(f)}>
                            {t("agt.skills.actionEdit")}
                          </Button>
                        )}
                        {rights(f.uid).remove && (
                          <Button small danger disabled={leaving.includes(f.uid)} onClick={() => setDeleting(f)}>
                            {t("agt.skills.actionDelete")}
                          </Button>
                        )}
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
            dialog.editing === null
              ? t("agt.skills.dialogNew")
              : t("agt.skills.dialogEdit", { name: dialog.editing.name })
          }
          onClose={() => setDialog({ open: false, editing: null })}
          foot={
            <>
              <Button onClick={() => setDialog({ open: false, editing: null })}>{t("agt.common.cancel")}</Button>
              <Button primary busy={saving} onClick={() => void submitDialog()}>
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
                disabled={dialog.editing !== null}
                value={formName}
                placeholder="code-review.md"
                onChange={(e) => setFormName(e.target.value)}
              />
              {dialog.editing === null && <span className="agt-meta">{t("agt.skills.fieldNameHint")}</span>}
            </div>
            <div className="agt-field">
              <label htmlFor={`${id}-scontent`}>{t("agt.skills.fieldContent")}</label>
              <textarea
                id={`${id}-scontent`}
                rows={12}
                value={formContent}
                onChange={(e) => setFormContent(e.target.value)}
              />
            </div>
          </div>
        </Dialog>
      )}

      {deleting !== null && (
        <DeleteItem
          title={t("agt.skills.deleteTitle")}
          item={deleting}
          onDelete={onDelete}
          onClose={() => setDeleting(null)}
        >
          {t("agt.skills.deleteConfirm", { name: deleting.name })}
        </DeleteItem>
      )}
    </Card>
  );
}
