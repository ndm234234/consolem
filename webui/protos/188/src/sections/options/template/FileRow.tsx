import { useId, useState } from "react";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import type { FileField } from "./model";
import { type FieldProps } from "./TemplateForm";

const TYPES: Record<FileField, string[]> = {
  backgroundFileId: ["image/png"],
  watermarkFileId: ["image/png", "image/jpeg", "image/bmp"],
};
const EXT: Record<FileField, string> = { backgroundFileId: "PNG", watermarkFileId: "PNG, JPEG, BMP" };
const MAX_SIZE = 1024 * 1024;

export function FileRow({ editing, readOnly, field }: Omit<FieldProps, "label"> & { field: FileField }) {
  const t = useT();
  const { can } = useSystem();
  const id = useId();
  const [error, setError] = useState("");
  const { now, saved, files } = editing;
  const chosen = files[field]?.file;
  const removed = saved[field] !== null && now[field] === null;
  const off = readOnly || !can("uploadFile");
  const pick = (file: File | undefined) => {
    if (!file) return;
    if (!TYPES[field].includes(file.type)) setError(t("tpl.wrongType", { x: file.name, types: EXT[field] }));
    else if (file.size > MAX_SIZE) setError(t("tpl.tooLarge", { x: file.name }));
    else {
      setError("");
      editing.setFiles({ ...files, [field]: { file, url: URL.createObjectURL(file) } });
    }
  };
  /** Без нового файла: прежний или никакого */
  const without = (value: string | null) => {
    setError("");
    const rest = Object.fromEntries(Object.entries(files).filter(([f]) => f !== field));
    editing.setFiles(rest, { ...now, [field]: value });
  };
  return (
    <div className="xp-file">
      <label htmlFor={id}>{t(`tpl.${field}`)}</label>
      <div className="xp-frow">
        {chosen ? (
          <>
            <span className="xp-fn" title={chosen.name}>
              {chosen.name}
            </span>
            <small className="sub">{t("tpl.willUpload", { n: Math.ceil(chosen.size / 1024) })}</small>
          </>
        ) : (
          <span className={now[field] ? "xp-fn" : "xp-fn sub"}>
            {t(now[field] ? "tpl.onServer" : removed ? "tpl.willRemove" : "tpl.noFile")}
          </span>
        )}
        <span className="tfoot-gap" />
        <input
          type="file"
          id={id}
          className="xp-fin"
          accept={TYPES[field].join(",")}
          disabled={off}
          onChange={(e) => {
            pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <label htmlFor={id} className={off ? "btn s xp-off" : "btn s"}>
          {t(now[field] || chosen ? "tpl.replace" : "tpl.choose")}
        </label>
        {chosen || removed ? (
          <Button
            small
            disabled={readOnly}
            onClick={() => {
              without(saved[field]);
            }}
          >
            {t("tpl.back")}
          </Button>
        ) : (
          now[field] && (
            <Button
              small
              disabled={readOnly}
              onClick={() => {
                without(null);
              }}
            >
              {t("tpl.remove")}
            </Button>
          )
        )}
      </div>
      {error ? (
        <p className="xp-ferr" role="alert">
          <Icon name="triangle-alert" size={14} /> {error}
        </p>
      ) : (
        <div className="bk-hint">{t(`tpl.${field}.hint`)}</div>
      )}
    </div>
  );
}
