import { useId, useState } from "react";
import { useT } from "../../../core/i18n/I18n";
import { Confirm } from "../../../ui/Confirm";
import { Icon } from "../../../ui/Icon";
import { toast } from "../../../ui/toasts";
import { readText } from "./readText";

const TYPES = [".py", ".txt"];
interface Props {
  /** Что сейчас в поле */
  value: string;
  max: number;
  /** name — имя файла без окончания */
  onLoad: (text: string, name: string) => void;
}
interface Loaded {
  file: string;
  text: string;
}
/** «Загрузить из файла»: текст файла с компьютера встаёт в поле. Поверх другого текста — с вопросом. */
export function LoadText({ value, max, onLoad }: Props) {
  const t = useT();
  const id = useId();
  const [asked, setAsked] = useState<Loaded | null>(null);
  const put = ({ file, text }: Loaded) => {
    onLoad(text, file.replace(/\.[^.]+$/, ""));
    toast(t("script.load.done", { name: file }));
  };
  const pick = async (file: File) => {
    const { name } = file;
    if (!TYPES.some((x) => name.toLowerCase().endsWith(x))) {
      toast(t("script.load.type"));
      return;
    }
    const read = await readText(file, max);
    if ("error" in read) toast(t(`script.load.${read.error}`, { name, max }));
    else if (value.trim() && value !== read.text) setAsked({ file: name, text: read.text });
    else put({ file: name, text: read.text });
  };
  return (
    <span className="scr-load">
      <input
        type="file"
        id={id}
        className="xp-fin"
        accept={TYPES.join(",")}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void pick(file);
        }}
      />
      <label htmlFor={id} className="btn s" title={t("script.load.tip")}>
        <Icon name="paperclip" />
        {t("script.load")}
      </label>
      {asked && (
        <Confirm
          title={t("script.load.ask")}
          action={t("script.load.do")}
          onConfirm={() => put(asked)}
          onClose={() => setAsked(null)}
        >
          {t("script.load.text", { name: asked.file })}
        </Confirm>
      )}
    </span>
  );
}
