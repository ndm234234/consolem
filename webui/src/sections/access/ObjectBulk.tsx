import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { Button } from "../../ui/Button";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { setObjectLevels } from "./edits";
import { levelsOf, type Target } from "./levels";
import { bulkEdits, isCamera, levelWith, micsFor, micsOf, pickBulk, type BulkLevels } from "./linked";
import type { AccessRole } from "./model";
import { useWords } from "./useWords";

const KEEP = "keep";
interface Props {
  role: AccessRole;
  targets: readonly Target[];
  found: readonly Target[];
  picked: ReadonlySet<string>;
  /** Уровни, с которых начать: «Применить к другим…» */
  first: BulkLevels;
  onPick: (ids: readonly string[], on: boolean) => void;
  onDone: () => void;
}
/** Отмеченные объекты: сколько их и какой уровень им задать. */
export function ObjectBulk({ role, targets, found, picked, first, onPick, onDone }: Props) {
  const t = useT();
  const words = useWords();
  const { world, change } = useAccess();
  const [levels, setLevels] = useState(first);
  const [withMics, setWithMics] = useState(true);
  const { rules } = world;
  const list = targets.filter((x) => picked.has(x.id));
  // Классы отмеченных; пока не отмечен никто — классы образца
  const classes = [...rules.classes.keys()].filter((c) =>
    list.length ? list.some((x) => x.classes.includes(c)) : c in first,
  );
  const chosen = Object.fromEntries(Object.entries(levels).filter(([c]) => classes.includes(c)));
  const cameras = new Set(list.filter(isCamera).map((x) => x.id));
  const camera = chosen["cam"];
  const micLevel = camera === undefined ? undefined : levelWith(rules, camera, "mic");
  const mics =
    micLevel === undefined
      ? []
      : micsFor(rules, role, micsOf(targets, cameras), micLevel).filter((x) => !picked.has(x.id));
  const n = list.filter((x) => x.classes.some((c) => chosen[c] !== undefined)).length;
  const hidden = list.length - found.filter((x) => picked.has(x.id)).length;
  const levelText = (cls: string, level: string) =>
    level ? words.level(cls, level) : t("access.obj.inherit").toLowerCase();
  const apply = () => {
    const edits = bulkEdits(rules, list, chosen, withMics ? mics : []);
    if (!change(setObjectLevels(role.id, edits))) return;
    toast(t("access.obj.given", { n: new Set(edits.map((e) => e.object)).size }));
    onDone();
  };
  return (
    <div className="acc-bulk obj-bulk" role="toolbar" aria-label={t("access.obj.bulk")}>
      <div className="l">
        <span className="cnt">
          {list.length ? t("access.picked", { n: list.length }) : t("access.pickedNone")}
          {hidden > 0 && <span className="sub"> {t("access.pickedHidden", { n: hidden })}</span>}
        </span>
        {found.some((x) => !picked.has(x.id)) && (
          <Button
            small
            onClick={() =>
              onPick(
                found.map((x) => x.id),
                true,
              )
            }
          >
            {t("access.pickFoundAll", { n: found.length })}
          </Button>
        )}
        {list.length > 0 && (
          <Button
            small
            onClick={() =>
              onPick(
                list.map((x) => x.id),
                false,
              )
            }
          >
            {t("access.pickNone")}
          </Button>
        )}
      </div>
      {classes.length > 0 && (
        <div className="obj-levels">
          {classes.map((cls) => (
            <label key={cls}>
              <span>{words.cls(cls)}</span>
              <select
                value={chosen[cls] ?? KEEP}
                onChange={({ target: { value } }) =>
                  setLevels(pickBulk(rules, levels, cls, value === KEEP ? undefined : value, classes))
                }
              >
                <option value={KEEP}>{t("access.obj.keep")}</option>
                <option value="">{t("access.obj.inherit")}</option>
                {levelsOf(rules, cls).map((code) => (
                  <option key={code} value={code}>
                    {words.level(cls, code)}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <Button primary disabled={!n} onClick={apply}>
            {t("access.obj.give", { n })}
          </Button>
        </div>
      )}
      {mics.length > 0 && micLevel !== undefined && (
        <label className="obj-mics">
          <input type="checkbox" checked={withMics} onChange={(e) => setWithMics(e.target.checked)} />
          {t("access.obj.withMics", { n: mics.length, level: levelText("mic", micLevel) })}
        </label>
      )}
    </div>
  );
}
