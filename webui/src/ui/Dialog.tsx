import { Dialog as Base } from "@base-ui/react/dialog";
import { useEffect, type ReactNode, type RefObject } from "react";
import { createStore } from "zustand/vanilla";
import { useT } from "../core/i18n/I18n";
import { Icon } from "./Icon";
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
  /** Фокус после закрытия: true — туда, где он был; false — его уже переставили; ref — на этот элемент */
  back?: (() => boolean) | RefObject<HTMLElement | null>;
  /** Enter не на кнопке */
  onEnter?: () => void;
  foot: ReactNode;
  children: ReactNode;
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
  useEffect(() => {
    const add = (n: number) => openDialogs.setState((s) => ({ count: s.count + n }));
    add(1);
    return () => add(-1);
  }, []);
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
              const at =
                e.target instanceof HTMLElement && e.target.closest("button, a, textarea, select, input[type=file]");
              if (e.key === "Enter" && !e.repeat && !at) onEnter?.();
            }}
            {...(focus && { initialFocus: focus })}
            {...(back && { finalFocus: back })}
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
