import { useEffect, useRef, type ReactNode } from "react";
import { useT } from "../core/i18n/I18n";
import type { MessageKey } from "../core/i18n/languages";
import { useText } from "../core/i18n/useText";
import type { App, AppId, KnownApp } from "../core/kinds/system";
import { Icon, isIcon, type IconName } from "../ui/Icon";
import { useScrollMore } from "../ui/useScrollMore";
import "./rail.css";

const KNOWN: Record<KnownApp, { label: MessageKey; icon: IconName }> = {
  hw: { label: "rail.hardware", icon: "monitor" },
  rules: { label: "rail.automation", icon: "zap" },
  acc: { label: "rail.access", icon: "user" },
  sys: { label: "rail.options", icon: "settings" },
  exp: { label: "rail.export", icon: "download" },
  log: { label: "rail.journal", icon: "list" },
  learn: { label: "learn.title", icon: "graduation-cap" },
};
const isKnown = (id: string): id is KnownApp => id in KNOWN;

/** Значок системы заменяет свой; незнакомое имя — свой, а у раздела системы — общий. */
const appIcon = ({ id, icon = "" }: App): IconName => (isIcon(icon) ? icon : isKnown(id) ? KNOWN[id].icon : "puzzle");

export function appLabel(app: App, t: ReturnType<typeof useT>, text: ReturnType<typeof useText>): string {
  return text(app.label) || (isKnown(app.id) ? t(KNOWN[app.id].label) : app.id.replace(/^sec:/, ""));
}

interface Props {
  apps: App[];
  current: string;
  onOpen: (id: AppId) => void;
  /** Выбор домена и меню пользователя */
  domain?: ReactNode;
  user?: ReactNode;
}
export function Rail({ apps, current, onOpen, domain, user }: Props) {
  const t = useT();
  const text = useText();
  const tabs = useRef<HTMLDivElement>(null);
  const { above, below } = useScrollMore(tabs);
  const open = useRef<HTMLButtonElement>(null);
  // Раздел открыла ссылка или «Назад», а на длинном рельсе его не видно
  useEffect(() => {
    open.current?.scrollIntoView({ block: "nearest" });
  }, [current]);
  return (
    <nav className="rail" id="rail" aria-label={t("rail.sections")}>
      <div className="rail-logo" role="img" aria-label="AxxonSoft" />
      {domain}
      <div
        className={["rail-tabs", above && "more-above", below && "more-below"].filter(Boolean).join(" ")}
        ref={tabs}
        role="tablist"
        aria-label={t("rail.sections")}
      >
        {apps.map((app) => {
          const { id } = app;
          const on = id === current;
          return (
            <button
              key={id}
              ref={on ? open : undefined}
              type="button"
              className={on ? "asw on" : "asw"}
              role="tab"
              aria-selected={on}
              onClick={() => {
                onOpen(id);
              }}
            >
              <span className="ici">
                <Icon name={appIcon(app)} size={20} />
              </span>
              <span className="asw-lb">{appLabel(app, t, text)}</span>
            </button>
          );
        })}
      </div>
      {user}
    </nav>
  );
}
