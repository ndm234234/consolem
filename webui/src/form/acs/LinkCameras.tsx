import { useState } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { editUnit } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { isWritable } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { asFields } from "../schema";
import { CameraPicker } from "../service/CameraPicker";
import { rightDenial } from "../service/acsScope";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { toast } from "../../ui/toasts";

type Mode = "add" | "replace";
const uids = (x: unknown): string[] => (Array.isArray(x) ? x.filter((v): v is string => typeof v === "string") : []);

/** Объекты, которым можно записать камеры, и объекты, которым нельзя: нет права или нет поля. */
export function splitLinkable(units: readonly Unit[], max: (kind: string) => number | undefined) {
  const ok = units.filter((u) => max(u.kind) !== undefined && rightDenial(u) === undefined && isWritable(u, "cameras"));
  return { ok, skipped: units.length - ok.length };
}

/** Камеры объекта после правки: «Добавить» дописывает новые в конец, «Заменить» ставит выбранные. */
export function camerasAfter(have: readonly string[], picked: readonly string[], mode: Mode, max: number): string[] {
  const next = mode === "replace" ? picked : [...have, ...picked.filter((c) => !have.includes(c))];
  return next.slice(0, max);
}

interface Props {
  units: readonly Unit[];
  onClose: () => void;
}
/** «Связать с камерами…»: выбор камер для отмеченных объектов. Запись идёт в план: по строке на объект. */
export function LinkCameras({ units, onClose }: Props) {
  const t = useT();
  const { kinds } = useSystem();
  const [mode, setMode] = useState<Mode>("add");
  const maxOf = (kind: string) => asFields(kinds.get(kind)?.schema).properties?.["cameras"]?.maxItems;
  const { ok, skipped } = splitLinkable(units, maxOf);
  // Выбрать можно столько, сколько вмещает самый вместительный вид
  const room = Math.max(0, ...ok.map((u) => maxOf(u.kind) ?? 0));
  const apply = (picked: string[]) => {
    let cut = 0;
    let changed = 0;
    for (const unit of ok) {
      const max = maxOf(unit.kind) ?? 0;
      const have = uids(unit.properties["cameras"]);
      const next = camerasAfter(have, picked, mode, max);
      if (mode === "add" && have.length + picked.filter((c) => !have.includes(c)).length > max) cut += 1;
      if (next.join() === have.join()) continue;
      editUnit(unit, ["properties", "cameras"], next);
      changed += 1;
    }
    onClose();
    toast(
      [
        t("acs.link.planned", { n: changed }),
        cut > 0 && t("acs.link.cut", { n: cut }),
        skipped > 0 && t("acs.link.skipped", { n: skipped }),
      ]
        .filter(Boolean)
        .join(" "),
    );
  };
  // Все отмеченные только для чтения: выбирать камеры не для чего
  if (!ok.length)
    return (
      <Dialog
        title={t("acs.link.title", { n: units.length })}
        onClose={onClose}
        foot={<Button onClick={onClose}>{t("common.close")}</Button>}
      >
        <p>{t("acs.link.nothing")}</p>
      </Dialog>
    );
  return (
    <CameraPicker
      domainId={ok[0]?.domainId ?? null}
      title={t("acs.link.title", { n: units.length })}
      max={room}
      lead={
        <div className="rl-seg acs-mode" role="radiogroup" aria-label={t("acs.link.mode")}>
          {(["add", "replace"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={m === mode}
              className={m === mode ? "on" : ""}
              onClick={() => setMode(m)}
            >
              {t(m === "add" ? "acs.link.add" : "acs.link.replace")}
            </button>
          ))}
        </div>
      }
      action={(n) => t("acs.link.go", { n })}
      onClose={onClose}
      onPick={apply}
    />
  );
}
