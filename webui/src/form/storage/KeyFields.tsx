import { useEffect, useId, useRef, useState } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { runKind } from "../../core/ops/kindAction";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { toast } from "../../ui/toasts";
import { copyText } from "../twoFactor/useCommands";
import { SwitchRow } from "./SwitchRow";
import { isKey, str, type VolumeProps } from "./volume";
import "./volume.css";

interface FieldsProps {
  /** Вид тома */
  kind: string;
  value: VolumeProps;
  /** Том, который правят; нет — новый */
  self?: Unit | undefined;
  /** Поле можно менять */
  open?: (name: string) => boolean;
  onChange: (change: VolumeProps) => void;
}
/** Шифрование тома своим ключом. */
export function KeyFields({ kind, value, self, open = () => true, onChange }: FieldsProps) {
  const t = useT();
  const { can, kinds } = useSystem();
  const problemText = useProblemText();
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState(0);
  const on = value["encrypted"] === true;
  const key = value["encryptionKey"];
  // Сервер о шифровании не говорил — выключить значит снять правку, а не добавить «выкл» в план
  const off = self && self.properties["encrypted"] === undefined ? undefined : false;
  const stored = self?.secrets?.["encryptionKey"] !== undefined;
  const canGenerate = can("runKindAction") && !!kinds.get(kind)?.actions?.some((a) => a.id === "generateKey");
  // Пока сервер создавал ключ, форму успели изменить: ответ идёт в неё, а не в прежнюю
  const latest = useRef(onChange);
  useEffect(() => {
    latest.current = onChange;
  });
  const generate = async () => {
    setBusy(true);
    try {
      const { result } = await runKind(kind, "generateKey", { params: {} });
      latest.current({ encryptionKey: str(result["key"]) });
      setMade(made + 1);
    } catch (e) {
      toast(problemText(e));
    }
    setBusy(false);
  };
  const copy = async () => {
    try {
      await copyText(str(key));
      // Сам ключ в уведомление не идёт
      toast(t("vol.key.copied"));
    } catch {
      toast(t("access.notCopied"));
    }
  };
  return (
    <div className="vk">
      <SwitchRow
        label="vol.encrypt"
        field="encrypted"
        on={on}
        disabled={!open("encrypted")}
        onChange={(next) => onChange(next ? { encrypted: true } : { encrypted: off, encryptionKey: undefined })}
      />
      {on && (
        <>
          <KeyInput
            // Новый ключ сгенерировали — набранное с ошибкой больше не нужно
            key={made}
            value={key}
            stored={stored}
            disabled={!open("encryptionKey")}
            onChange={(encryptionKey) => onChange({ encryptionKey })}
          >
            {canGenerate && open("encryptionKey") && (
              <Button busy={busy} onClick={() => void generate()}>
                {t("vol.key.generate")}
              </Button>
            )}
            <Button
              disabled={!isKey(key)}
              title={isKey(key) ? undefined : t("vol.key.noCopy")}
              onClick={() => void copy()}
            >
              {t("vol.key.copy")}
            </Button>
          </KeyInput>
          {/* До ключа — тоже: иначе окно растёт, когда ключ сгенерировали */}
          {(isKey(key) || !stored) && <div className="nt vk-save">{t("vol.key.save")}</div>}
          {self && <div className="bk-hint">{t("vol.key.newOnly")}</div>}
        </>
      )}
    </div>
  );
}

interface InputProps {
  value: unknown;
  /** Ключ у сервера уже есть */
  stored?: boolean;
  disabled?: boolean;
  onChange: (key: string | undefined) => void;
  children?: React.ReactNode;
}
/** Поле ключа. Ключ с ошибкой дальше поля не идёт. */
function KeyInput({ value, stored = false, disabled = false, onChange, children }: InputProps) {
  const t = useT();
  const id = useId();
  const [typed, setTyped] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const text = typed ?? str(value);
  const bad = text !== "" && !isKey(text.trim());
  const eye = t(open ? "vol.key.hide" : "vol.key.show");
  return (
    <div data-field="encryptionKey">
      <label htmlFor={id}>{t("vol.key")}</label>
      <div className="gb-in">
        <div className="dev-pass-wrap">
          <input
            id={id}
            type={open ? "text" : "password"}
            className={bad ? "dev-pass-input bad" : "dev-pass-input"}
            aria-invalid={bad}
            aria-describedby={`${id}-hint`}
            autoComplete="new-password"
            placeholder={stored ? t("field.secretSet") : undefined}
            disabled={disabled}
            value={text}
            onChange={(e) => {
              setTyped(e.target.value);
              const key = e.target.value.trim();
              onChange(isKey(key) ? key : undefined);
            }}
          />
          <button
            type="button"
            className={open ? "dev-pass-toggle on" : "dev-pass-toggle"}
            aria-pressed={open}
            aria-label={eye}
            title={eye}
            disabled={disabled}
            onClick={() => setOpen(!open)}
          >
            <Icon name="eye" />
          </button>
        </div>
        {children}
      </div>
      <div id={`${id}-hint`} className={bad ? "bk-hint bk-bad" : "bk-hint"}>
        {t("vol.key.format")}
      </div>
    </div>
  );
}

/** Диск перенесли, а ключа у сервера нет: без него записи тома не прочитать. */
export function KeyNeeded(props: Pick<InputProps, "value" | "disabled" | "onChange">) {
  const t = useT();
  return (
    <div className="nt err vk-need">
      {t("vol.key.needed")}
      <KeyInput {...props} />
    </div>
  );
}
