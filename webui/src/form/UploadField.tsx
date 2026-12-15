import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useSize } from "../core/i18n/useSize";
import { uploadFile } from "../core/api/gen/contract";
import { useT } from "../core/i18n/I18n";
import { useProblemText } from "../core/i18n/useProblemText";
import { useSystem } from "../core/kinds/SystemProvider";
import { fileType, UPLOADING } from "./upload";

interface Props {
  id: string;
  /** id файла на сервере */
  value: string;
  bad: boolean;
  onChange: (id: string | undefined) => void;
}
/** Файл параметра команды (format: file): уходит на сервер сразу, в поле остаётся его id. */
export function UploadField({ id, value, bad, onChange }: Props) {
  const t = useT();
  const size = useSize();
  const problemText = useProblemText();
  const { can, limits } = useSystem();
  const { fileMaxBytes, fileTypes } = limits;
  const [refused, setRefused] = useState("");
  const upload = useMutation({
    mutationKey: UPLOADING,
    mutationFn: (file: File) =>
      uploadFile(
        file,
        { name: file.name },
        { headers: { "Content-Type": fileType(file) || "application/octet-stream" } },
      ),
    onSuccess: (file) => {
      onChange(file.id);
    },
  });
  const pick = (file: File) => {
    const type = fileType(file);
    // Прежний файл уходит сразу: команда не возьмёт его вместо того, который не загрузился
    onChange(undefined);
    upload.reset();
    // Браузер знает тип не у каждого файла: без типа решает сервер
    if (type && fileTypes && !fileTypes.includes(type)) setRefused(t("asst.file.type", { name: file.name }));
    else if (fileMaxBytes !== undefined && file.size > fileMaxBytes)
      setRefused(t("asst.file.big", { name: file.name, max: size(fileMaxBytes) }));
    else {
      setRefused("");
      upload.mutate(file);
    }
  };
  const off = upload.isPending || !can("uploadFile");
  const error = refused || (upload.error ? problemText(upload.error) : "");
  return (
    <>
      <div className="xp-file">
        <div className="xp-frow">
          <span className={value ? "xp-fn" : "xp-fn sub"} title={value ? upload.data?.name : undefined} role="status">
            {upload.isPending
              ? t("lic.wz.uploading", { x: upload.variables.name })
              : value
                ? (upload.data?.name ?? value)
                : t(can("uploadFile") ? "lic.wz.noFile" : "field.file.off")}
          </span>
          <input
            type="file"
            id={id}
            className="xp-fin"
            accept={fileTypes?.join(",")}
            disabled={off}
            aria-invalid={bad || error !== "" || undefined}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) pick(file);
            }}
          />
          <label htmlFor={id} className={off ? "btn s xp-off" : "btn s"}>
            {t(value ? "lic.wz.otherFile" : "tpl.choose")}
          </label>
        </div>
      </div>
      {error && (
        <small className="bk-bad" role="alert">
          {error}
        </small>
      )}
    </>
  );
}
