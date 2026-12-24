import { Dialog as Base } from "@base-ui/react/dialog";
import { useEffect, type ReactNode, type RefObject } from "react";
import { createStore } from "zustand/vanilla";
import { useT } from "../core/i18n/I18n";
import { Icon } from "./Icon";
import { useFocusBack } from "./pressed";
import { useWindowFrom } from "./useBlock";
import "./dialog.css";

/** Сколько окон открыто: вопрос своей страницы подсистемы не открывается поверх окна консоли. */
export const openDialogs = createStore<{ count: number }>(() => ({ count: 0 }));

interface Props {
  title: ReactNode;
  className?: string;
  /** "full" — почти на весь экран */
  wide?: boolean | "full";
  onClose: () => void;
  /** Щелчок мимо окна его не закрывает: выбранное не пропадёт случайно */
  firm?: boolean;
  /** Крестик справа вверху; у короткого вопроса его нет — там выбирают одну из кнопок */
  cross?: boolean;
  /** Куда встаёт фокус; нет — на первый элемент окна */
  focus?: RefObject<HTMLElement | null>;
  /** Фокус после закрытия: true — туда, где он был; false — его уже переставили */
  back?: () => boolean;
  /** Enter не на кнопке */
  onEnter?: () => void;
  foot: ReactNode;
  children: ReactNode;
}
const TYPED = "textarea, input:not([type=checkbox], [type=radio])";
/**
 * Поле ввода получает фокус в тот же миг, когда окно вставлено в страницу. Base UI ставит его только в следующем кадре:
 * на медленной машине первые буквы, набранные сразу после щелчка, уходили в кнопку под окном. Эффект в самом окне не
 * поможет: портал вставляет содержимое позже, и ref ещё пуст. Кнопка фокус ждёт, как в Base UI: окно открывают и
 * клавишей Enter, и то же нажатие сработало бы на кнопке. false — фокус уже стоит.
 */
function focusNow(at: HTMLElement | null) {
  if (!at?.matches(TYPED)) return at;
  at.focus();
  return document.activeElement === at ? false : at;
}
/** Окно по центру. Esc и щелчок мимо закрывают его, фокус не уходит наружу и возвращается назад. */
export function Dialog(props: Props) {
  const {
    title,
    wide = false,
    className = "",
    onClose,
    firm = false,
    cross = true,
    focus,
    back,
    onEnter,
    foot,
    children,
  } = props;
  const t = useT();
  const full = wide === "full";
  const focusBack = useFocusBack(back);
  useEffect(() => {
    const add = (n: number) => openDialogs.setState((s) => ({ count: s.count + n }));
    add(1);
    return () => add(-1);
  }, []);
  useWindowFrom();
  return (
    <Base.Root
      open
      disablePointerDismissal={firm}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Base.Portal>
        <Base.Backdrop className="confirm open" style={{ padding: 0 }} />
        <Base.Viewport
          className={full ? "xp-zmask" : "confirm open"}
          // Над подложкой окна (.confirm), как и обычные окна
          style={full ? { background: "none", zIndex: 55 } : { background: "none" }}
        >
          <Base.Popup
            className={`${full ? "xp-zw" : `cbox bbox ${wide ? "bbox-wide" : ""}`} ${className}`}
            onKeyDown={(e) => {
              // Окно и меню, открытые отсюда, в дереве React лежат внутри, а на странице — нет: их Enter не наш
              if (!e.currentTarget.contains(e.target as Node)) return;
              const at =
                e.target instanceof HTMLElement && e.target.closest("button, a, textarea, select, input[type=file]");
              if (!onEnter || e.key !== "Enter" || e.repeat || at) return;
              // Действие может поставить фокус на кнопку: без этого то же нажатие сработало бы и на ней
              e.preventDefault();
              onEnter();
            }}
            {...(focus && { initialFocus: () => focusNow(focus.current) })}
            {...focusBack}
          >
            {full ? (
              // Как в старой: шапка с крестиком, тело без отступов окна, низ — полоса действий
              <>
                <div className="xp-zh">
                  <Base.Title render={<span style={{ display: "contents" }} />}>{title}</Base.Title>
                  <span className="tfoot-gap" />
                  <Base.Close
                    className="btn-icon"
                    aria-label={t("common.close")}
                    data-tip={t("common.close")}
                    render={<button type="button" />}
                  >
                    <Icon name="x" size={16} />
                  </Base.Close>
                </div>
                {children}
                <div className="main-actions bk-foot xp-zf">{foot}</div>
              </>
            ) : (
              <>
                <Base.Title className={cross ? "chead chead-x" : "chead"} render={<div />}>
                  {title}
                </Base.Title>
                <div className="cbody">{children}</div>
                <div className="cfoot">{foot}</div>
                {/* Последним: фокус при открытии встаёт на поле или кнопку окна, а не на крестик */}
                {cross && (
                  <Base.Close
                    className="dc-x dlg-x"
                    aria-label={t("common.close")}
                    title={t("common.close")}
                    render={<button type="button" />}
                  >
                    <Icon name="x" />
                  </Base.Close>
                )}
              </>
            )}
          </Base.Popup>
        </Base.Viewport>
      </Base.Portal>
    </Base.Root>
  );
}
