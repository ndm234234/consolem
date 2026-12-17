import { useState } from "react";
import { useDomainChoice } from "../../core/domain/domain";
import { useT } from "../../core/i18n/I18n";
import { Button } from "../../ui/Button";
import { useAccess } from "./AccessProvider";
import { hits, valuesOf, type Dim, type EffFilter } from "./effectiveHits";
import { decisive, type EffRow } from "./effRows";
import { chain } from "./levels";
import { roleOf } from "./model";
import { useObjectKind } from "./useObjectKind";
import { useWords } from "./useWords";

export const NO_FOLDER = "none";
/** Имя папки; одинаковые имена разных доменов — с доменом. */
export function useFolderName() {
  const t = useT();
  const domain = useDomainChoice();
  const { folders } = useAccess().world;
  return (id: string) => {
    const folder = folders.get(id);
    if (!folder || folder.parent === null) return t("access.noFolder");
    const same = !domain && [...folders.values()].filter((f) => f.name === folder.name).length > 1;
    return same ? `${folder.name} · ${folders.get(folder.domain)?.name ?? ""}` : folder.name;
  };
}

/** Признаки объектов итога. */
export function useDims(): Dim[] {
  const t = useT();
  const words = useWords();
  const kind = useObjectKind();
  const folderName = useFolderName();
  const { state, world } = useAccess();
  const plain = (v: string) => v;
  const placesOf = ({ target }: EffRow) => [
    ...new Set(
      target.folders.flatMap((f) =>
        world.folders.get(f)?.parent === null
          ? [NO_FOLDER]
          : chain(world.folders, f).filter((id) => world.folders.get(id)?.parent),
      ),
    ),
  ];
  return [
    {
      id: "vis",
      label: t("access.eff.visible"),
      of: (r) => [t(r.visible ? "access.eff.sees" : "access.eff.seesNot")],
      text: plain,
    },
    { id: "type", label: t("access.eff.kind"), of: (r) => [kind(r.target).name], text: plain },
    { id: "lv", label: t("access.eff.level"), of: (r) => [words.level(r.cls, r.main.level)], text: plain },
    {
      id: "role",
      label: t("access.eff.role"),
      of: (r) => r.givers.map((g) => g.id),
      text: (v) => roleOf(state, v)?.name ?? v,
    },
    {
      id: "src",
      label: t("access.eff.source"),
      of: (r) => [t(`access.eff.from.${decisive(r)?.from ?? "none"}`)],
      text: plain,
    },
    {
      id: "dom",
      label: t("access.eff.domain"),
      of: (r) => (r.target.folders.length && r.target.domain ? [r.target.domain] : []),
      text: (v) => world.folders.get(v)?.name ?? v,
    },
    {
      id: "folder",
      label: t("access.eff.folder"),
      of: placesOf,
      text: (v) => (v === NO_FOLDER ? t("access.noFolder") : folderName(v)),
    },
  ];
}

const FEW = 6;
interface Props {
  dims: readonly Dim[];
  rows: readonly EffRow[];
  value: EffFilter;
  onChange: (value: EffFilter) => void;
  onReset: () => void;
}
/** Отбор объектов чипами; сначала свёрнут, чтобы дерево было на виду. */
export function EffectiveFilter({ dims, rows, value, onChange, onReset }: Props) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState<readonly string[]>([]);
  const used = dims.flatMap(({ id, text }) => (value[id] ? [text(value[id])] : []));
  if (!open)
    return (
      <div className="eff-facet-bar">
        <Button small aria-expanded={false} onClick={() => setOpen(true)}>
          {t("access.showFilter")}
          {used.length > 0 && ` · ${used.length}`}
        </Button>
        {used.length > 0 && (
          <button type="button" className="lk lk-act" onClick={onReset}>
            {t("access.resetFilter")}
          </button>
        )}
      </div>
    );
  const lines = dims
    .map((dim) => ({ ...dim, values: valuesOf(dims, dim, rows, value) }))
    .filter(({ id, values }) => values.length > 1 || value[id]);
  return (
    <>
      <div className="eff-facet-bar">
        <Button small aria-expanded onClick={() => setOpen(false)}>
          {t("access.hideFilter")}
        </Button>
      </div>
      <div className="bk-sum bk-scope eff-facets">
        <div className="bk-scope-h">
          <span className="bk-scope-l">{t("access.eff.show")}</span>
          <Chip plain text={t("access.eff.all")} n={rows.length} on={!used.length} onPick={() => onChange({})} />
          {lines.length > 0 && <span className="sub bk-scope-or">{t("access.eff.narrow")}</span>}
        </div>
        {lines.map(({ id, label, values }) => {
          const shown =
            more.includes(id) || values.length <= FEW + 1
              ? values
              : values.filter((v, i) => i < FEW || v.value === value[id]);
          return (
            <div key={id} className="bk-sum-row bk-facet">
              <span className="bk-facet-l">{label}</span>
              {shown.map((v) => (
                <Chip
                  key={v.value}
                  text={v.text}
                  n={v.n}
                  on={value[id] === v.value}
                  onPick={() => onChange({ ...value, [id]: value[id] === v.value ? "" : v.value })}
                />
              ))}
              {values.length > shown.length && (
                <button type="button" className="lk dl-more" onClick={() => setMore([...more, id])}>
                  {t("access.eff.more", { n: values.length - shown.length })}
                </button>
              )}
            </div>
          );
        })}
        {used.length > 0 && (
          <div className="bk-scope-sum on">
            {t("access.eff.shown")}{" "}
            <b>{t("access.nOf", { n: rows.filter((r) => hits(dims, r, value)).length, total: rows.length })}</b>
            {`: ${used.join(" · ")}`}
          </div>
        )}
      </div>
    </>
  );
}

interface ChipProps {
  text: string;
  n: number;
  on: boolean;
  plain?: boolean;
  onPick: () => void;
}
function Chip({ text, n, on, plain = false, onPick }: ChipProps) {
  return (
    <button
      type="button"
      className={["stchip", !plain && "bk-chip", on && "on"].filter(Boolean).join(" ")}
      aria-pressed={on}
      onClick={onPick}
    >
      <span className="stchip-lab">{text}</span>
      <span className="stchip-cnt">{n}</span>
    </button>
  );
}
