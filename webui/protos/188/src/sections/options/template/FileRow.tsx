import { useEffect, useId, useRef, useState } from "react";
import { uploadFile } from "../../../core/api/gen/contract";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { fileOf, rememberFile } from "./files";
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
  const [loading, setLoading] = useState(false);
  const problem = useProblemText();
  const { now, saved } = editing;
  const isNew = now[field] !== null && now[field] !== saved[field];
  const chosen = isNew ? fileOf(now[field] ?? "") : undefined;
  const removed = saved[field] !== null && now[field] === null;
  const off = readOnly || loading || !can("uploadFile");
  // Пока файл идёт на сервер, шаблон могли поправить: номер файла пишем в свежую правку
  const latest = useRef(editing);
  useEffect(() => {
    latest.current = editing;
  });
  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (!TYPES[field].includes(file.type)) setError(t("tpl.wrongType", { x: file.name, types: EXT[field] }));
    else if (file.size > MAX_SIZE) setError(t("tpl.tooLarge", { x: file.name }));
    else {
      setError("");
      setLoading(true);
      try {
        const { id: next } = await uploadFile(file, { name: file.name }, { headers: { "Content-Type": file.type } });
        rememberFile(next, file);
        latest.current.set({ ...latest.current.now, [field]: next });
      } catch (e) {
        setError(problem(e));
      }
      setLoading(false);
    }
  };
  /** Без нового файла: прежний или никакого */
  const without = (value: string | null) => {
    setError("");
    editing.set({ ...now, [field]: value });
  };
  return (
    <div className="xp-file">
      <label htmlFor={id}>{t(`tpl.${field}`)}</label>
      <div className="xp-frow">
        {loading ? (
          <span className="xp-fn sub">{t("tpl.loading")}</span>
        ) : chosen ? (
          <>
            <span className="xp-fn" title={chosen.name}>
              {chosen.name}
            </span>
            <small className="sub">{t("tpl.willUpload", { n: Math.ceil(chosen.size / 1024) })}</small>
          </>
        ) : (
          <span className={now[field] ? "xp-fn" : "xp-fn sub"}>
            {t(isNew ? "tpl.newFile" : now[field] ? "tpl.onServer" : removed ? "tpl.willRemove" : "tpl.noFile")}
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
            void pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <label htmlFor={id} className={off ? "btn s xp-off" : "btn s"}>
          {t(now[field] ? "tpl.replace" : "tpl.choose")}
        </label>
        {isNew || removed ? (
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
