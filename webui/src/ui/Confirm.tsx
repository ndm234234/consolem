import { useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { useT } from "../core/i18n/I18n";
import { Button } from "./Button";
import { Dialog } from "./Dialog";

interface Props {
  /** Кто спрашивает, если не консоль. Тогда фокус — на «Отмена»: набранное до окна не подтвердит действие */
  asker?: string;
  title: ReactNode;
  /** Название действия на кнопке */
  action: string;
  danger?: boolean;
  /** Подпись отказа, если не «Отменить» */
  cancel?: string;
  /** Отказ безопаснее действия (действие теряет секрет, которого сервер больше не отдаст): отказ — главная кнопка справа, фокус и Enter на нём. Не вместе с count */
  safe?: boolean;
  /** Второе действие с другим итогом: обычная кнопка между отказом и действием. Не вместе с safe */
  other?: { action: string; onClick: () => void } | undefined;
  /** Почему действие недоступно */
  off?: string | undefined;
  /** Сколько объектов удалят: число надо ввести */
  count?: number;
  /** Подпись поля, если число не объектов */
  countText?: string;
  /** Красным под текстом: чем это грозит */
  warn?: string | undefined;
  /** Куда встаёт фокус, если не на кнопку действия */
  focus?: RefObject<HTMLElement | null>;
  onConfirm: () => void;
  onClose: () => void;
  children: ReactNode;
}
/** Вопрос перед действием. */
export function Confirm(props: Props) {
  const { asker, title, action, safe, other, off, count, countText, warn, onConfirm, onClose, children } = props;
  const t = useT();
  const [typed, setTyped] = useState("");
  const cancel = useRef<HTMLButtonElement>(null);
  const ok = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const ready = off === undefined && (count === undefined || typed.trim() === String(count));
  const go = () => {
    if (!ready) return;
    onClose();
    onConfirm();
  };
  return (
    <Dialog
      cross={false}
      title={
        <>
          {asker !== undefined && <div className="sub">{asker}</div>}
          {title}
        </>
      }
      focus={props.focus ?? (asker !== undefined || safe ? cancel : count !== undefined ? input : ok)}
      {...(asker === undefined && { onEnter: safe ? onClose : go })}
      onClose={onClose}
      foot={
        safe ? (
          <>
            <Button ref={ok} title={off} disabled={!ready} onClick={go}>
              {action}
            </Button>
            <Button ref={cancel} primary onClick={onClose}>
              {props.cancel ?? t("common.undo")}
            </Button>
          </>
        ) : (
          <>
            <Button ref={cancel} onClick={onClose}>
              {props.cancel ?? t("common.undo")}
            </Button>
            {other && (
              <Button
                onClick={() => {
                  onClose();
                  other.onClick();
                }}
              >
                {other.action}
              </Button>
            )}
            <Button ref={ok} primary title={off} disabled={!ready} onClick={go}>
              {action}
            </Button>
          </>
        )
      }
    >
      <div id="confirmMsg">{children}</div>
      <div className="cwarn">{warn}</div>
      {count !== undefined && (
        <div className={ready ? "confirm-count ok" : "confirm-count"}>
          <label htmlFor={id}>
            {`${countText ?? t("ui.typeCount")}: `}
            <b>{count}</b>
          </label>
          <input
            ref={input}
            id={id}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={typed}
            onChange={(e) => {
              setTyped(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && asker !== undefined && !safe) go();
            }}
          />
        </div>
      )}
    </Dialog>
  );
}
