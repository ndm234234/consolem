import { useId, useState } from "react";
import { useStore } from "zustand";
import { endNewSubdetector, newSubdetector } from "../../core/nav/newSubdetector";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { useText } from "../../core/i18n/useText";
import type { Settings } from "../../form/detectors/family";
import { Help } from "../../form/detectors/rows";
import { subColor, type Sub } from "../../form/detectors/shapes";
import type { Frame } from "../../form/detectors/useFrame";
import { Switch } from "../../form/Field";
import { Button } from "../../ui/Button";
import { Chevron } from "../../ui/Chevron";
import { keyOf } from "../../ui/fieldFocus";
import { Icon } from "../../ui/Icon";
import { SubEditor } from "./SubEditor";
import type { Subs } from "./useDetector";

const ABOUT: Record<string, MessageKey> = {
  line: "det.sub.about.line",
  enter: "det.sub.about.enter",
  exit: "det.sub.about.exit",
  dwell: "det.sub.about.dwell",
  stop: "det.sub.about.stop",
  move: "det.sub.about.move",
  multi: "det.sub.about.multi",
  a2a: "det.sub.about.a2a",
  abandoned: "det.sub.about.abandoned",
  mask: "det.sub.about.mask",
  stripe: "det.sub.about.stripe",
};

interface Props {
  settings: Settings;
  frame: Frame;
  list: Subs;
  sub: Sub | null;
  onTab: (tab: "det") => void;
  onOpen: (id: string | null) => void;
}
/** Вкладка «Поддетекторы»: список, открытый занимает её целиком. */
export function SubTab({ settings, frame, list, sub, onTab, onOpen }: Props) {
  const t = useT();
  const [own, setAdding] = useState(false);
  // «Создать поддетектор…» из меню открывает выбор типа сразу
  const asked = useStore(newSubdetector, (s) => s.uid !== null);
  const adding = own || asked;
  const typeOf = useSubType(list);
  // Сколько объектов одновременно ведут поддетекторы детектора
  const tracked = settings.values["trackedObjectsMax"];
  const row = (s: Sub) => (
    <SubRow
      key={s.id}
      sub={s}
      color={subColor(list.subs.indexOf(s))}
      type={typeOf(s)}
      open={s === sub}
      onOpen={() => onOpen(s === sub ? null : s.id)}
    >
      {s === sub && (
        <SubEditor
          sub={s}
          settings={settings}
          schema={list.schema}
          frame={frame}
          rules={list.rules}
          onSize={() => onTab("det")}
        />
      )}
    </SubRow>
  );
  if (sub)
    return (
      <section className="dw-sec dw-subs-tab">
        <div className="dw-row dw-back">
          <Button small onClick={() => onOpen(null)}>
            <Icon name="chevron-left" />
            {t("det.sub.all")}
          </Button>
        </div>
        {row(sub)}
      </section>
    );
  return (
    <section className="dw-sec dw-subs-tab">
      {list.subs.map(row)}
      {!list.subs.length && (
        <p className="sub">{t(settings.family === "tracker" ? "det.sub.noneTracker" : "det.sub.none")}</p>
      )}
      {typeof tracked === "number" && <p className="sub dw-help">{t("det.sub.tracked", { n: tracked })}</p>}
      {list.kinds.length > 0 &&
        (adding ? (
          <NewSub
            list={list}
            onClose={() => {
              setAdding(false);
              endNewSubdetector();
            }}
            onCreated={(id) => {
              setAdding(false);
              endNewSubdetector();
              onOpen(id);
            }}
          />
        ) : (
          <div className="dw-row">
            <Button small onClick={() => setAdding(true)}>
              <Icon name="plus" />
              {t("det.sub.create")}
            </Button>
          </div>
        ))}
      <Help>{t("det.sub.help")}</Help>
    </section>
  );
}

/** Тип поддетектора словами. */
export function useSubType({ schema }: Subs) {
  const text = useText();
  const labels = schema.properties?.["subdetectorKind"]?.["x-enum-labels"];
  return ({ values }: Pick<Sub, "values">) => {
    const code = String(values["subdetectorKind"]);
    return text(labels?.[code]) || code;
  };
}

interface RowProps {
  sub: Sub;
  color: string;
  type: string;
  open: boolean;
  onOpen: () => void;
  children: React.ReactNode;
}
function SubRow({ sub, color, type, open, onOpen, children }: RowProps) {
  const t = useT();
  const id = useId();
  const on = sub.values["enabled"] !== false;
  return (
    <div
      className={["dw-sub", !on && "off", open && "sel"].filter(Boolean).join(" ")}
      style={{ ["--c" as string]: color }}
    >
      <div className="dw-sub-h">
        <button type="button" className="dw-sub-t" aria-expanded={open} onClick={onOpen}>
          <span className="tw">
            <Chevron open={open} />
          </span>
          <i className="dw-sw" style={{ background: color }} />
          <span className="dw-sub-tt">
            <b id={id}>{sub.name}</b>
            <span className="sub">{type}</span>
          </span>
        </button>
        <span className="dw-sub-n">
          {sub.fresh ? t("det.sub.fresh") : sub.values["subdetectorKind"] === "mask" && t("det.sub.noEvents")}
        </span>
        {/* Метка с uid: «Включён» есть и у самого детектора */}
        <span style={{ display: "flex" }} data-field={keyOf(sub.id, ["properties", "enabled"])}>
          <Switch on={on} labelId={id} disabled={!sub.open("enabled")} onChange={() => sub.set("enabled", !on)} />
        </span>
      </div>
      {children && <div className="dw-sub-b">{children}</div>}
    </div>
  );
}

/** Выбор типа нового поддетектора. */
function NewSub({ list, onClose, onCreated }: { list: Subs; onClose: () => void; onCreated: (id: string) => void }) {
  const t = useT();
  const typeOf = useSubType(list);
  const [query, setQuery] = useState("");
  const types = list.kinds.map((code) => {
    const name = typeOf({ values: { subdetectorKind: code } });
    const about = ABOUT[code];
    return { code, name, about: about ? t(about) : "" };
  });
  const words = query.trim().toLocaleLowerCase();
  const found = types.filter(({ name, about }) => `${name} ${about}`.toLocaleLowerCase().includes(words));
  const create = ({ code, name }: (typeof types)[number]) => {
    const n = list.subs.filter((s) => s.values["subdetectorKind"] === code).length;
    onCreated(list.create(code, n ? `${name} ${n + 1}` : name));
  };
  return (
    <div className="dw-new">
      <div className="dw-new-h">
        <b>{t("det.sub.create")}</b>
        <span className="sub">{t("det.sub.createHelp")}</span>
      </div>
      <input
        type="search"
        className="dw-new-q"
        autoFocus
        value={query}
        placeholder={t("det.sub.find")}
        aria-label={t("det.sub.find")}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && found[0]) create(found[0]);
          if (e.key === "Escape") onClose();
        }}
      />
      <div className="dw-new-l">
        {found.map((x, i) => (
          <button key={x.code} type="button" className={i ? "dw-new-c" : "dw-new-c act"} onClick={() => create(x)}>
            <b>{x.name}</b>
            <span className="sub">{x.about}</span>
          </button>
        ))}
      </div>
      <p className="sub dw-new-x">
        {found.length ? t("det.found", { n: found.length, total: types.length }) : t("common.nothing")}
      </p>
      <div className="dw-row">
        <Button small onClick={onClose}>
          {t("common.undo")}
        </Button>
      </div>
    </div>
  );
}
