import { useId, useState } from "react";
import { useIntl } from "react-intl";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useKept } from "../../core/kept";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { archiveSpec } from "../../form/storage/archive";
import { ColorDot } from "../../form/storage/ColorField";
import { colorOfArchive } from "../../form/storage/colors";
import {
  diskVolumes,
  disksOf,
  serverDisks,
  type DiskRow,
  type Part,
  type Segment,
  type Share,
} from "../../form/storage/serverDisks";
import { Chevron } from "../../ui/Chevron";
import { useSizeText } from "../../form/storage/size";
import "../../form/storage/storage.css";

/** Сколько дисков видно, пока список свёрнут */
const FOLDED = 6;

interface Props {
  /** Сервер */
  unit: Unit;
  /** Его хранилища */
  archives: readonly Unit[];
  /** Тома всего домена */
  volumes: readonly Unit[];
}
/** «Диски сервера»: есть ли место для нового хранилища. Свёрнуто: нужно редко, итог — в заголовке. */
export function Disks({ unit, archives, volumes }: Props) {
  const t = useT();
  const intl = useIntl();
  const system = useSystem();
  const sizeText = useSizeText();
  const rowsId = useId();
  const [all, setAll] = useState(false);
  const [open, setOpen] = useKept("sdk.open", false, unit.uid);
  const disks = disksOf(unit.status?.observed?.["disks"]);
  if (!disks.length) return null;
  const byId = new Map(archives.map((a) => [a.uid, a]));
  const { rows, total } = serverDisks(
    disks,
    diskVolumes(archives, volumes, (kind) => archiveSpec(system, kind).address === "disk"),
    archives.map((a) => a.uid),
  );
  const nameOf = (id: string) => byId.get(id)?.name ?? id;
  const colorOf = (id: string) => {
    const archive = byId.get(id);
    return archive ? colorOfArchive(archive) : null;
  };
  const partText = (part: Part, bytes: number) =>
    part.kind === "archive"
      ? t("sdk.item", { name: nameOf(part.archiveId), size: sizeText(bytes) })
      : t(part.kind === "other" ? "sdk.other" : "sdk.free", { size: sizeText(bytes) });
  const alt = t("sdk.bar", {
    parts: intl.formatList(
      (total.bar ?? []).map((s) => partText(s.part, s.bytes)),
      { type: "unit" },
    ),
  });
  const shown = all ? rows : rows.slice(0, FOLDED);
  return (
    <section className="card sdk" aria-label={t("sdk.title")}>
      <div className="ch">
        <button type="button" className="sdk-fold" aria-expanded={open} onClick={() => setOpen(!open)}>
          <Chevron open={open} />
          {t("sdk.title")}
          <span className="sdk-brief">
            {total.sizeBytes === null
              ? t("sdk.storages", { size: sizeText(total.storageBytes) })
              : total.freeBytes === null
                ? t("sdk.briefSize", { size: sizeText(total.sizeBytes) })
                : t("sdk.brief", { free: sizeText(total.freeBytes), size: sizeText(total.sizeBytes) })}
          </span>
        </button>
      </div>
      {open && (
        <div className="cb">
          {total.bar && <Bar segments={total.bar} colorOf={colorOf} label={alt} />}
          <ul className="sdk-legend">
            {total.shares.map((s) => (
              <li key={s.archiveId}>
                <Swatch color={colorOf(s.archiveId)} />
                {t("sdk.item", { name: nameOf(s.archiveId), size: sizeText(s.bytes) })}
              </li>
            ))}
            {total.otherBytes !== null && total.otherBytes > 0 && (
              <li>
                <span className="clr-dot sdk-other" aria-hidden="true" />
                {t("sdk.other", { size: sizeText(total.otherBytes) })}
              </li>
            )}
            {total.freeBytes !== null && (
              <li>
                <span className="clr-dot sdk-free" aria-hidden="true" />
                {t("sdk.free", { size: sizeText(total.freeBytes) })}
              </li>
            )}
          </ul>
          <ul className="sdk-rows" id={rowsId}>
            {shown.map((row) => (
              <Row key={row.disk} row={row} nameOf={nameOf} colorOf={colorOf} />
            ))}
          </ul>
          {rows.length > FOLDED && (
            <button
              type="button"
              className="lk sdk-more"
              aria-expanded={all}
              aria-controls={rowsId}
              onClick={() => setAll(!all)}
            >
              {all ? t("sdk.fold") : t("sdk.showAll", { n: rows.length })}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** Квадрат хранилища в подписи к полосе; цвета нет — серый, как его часть полосы. */
function Swatch({ color }: { color: string | null }) {
  return color === null ? <span className="clr-dot sdk-archive" aria-hidden="true" /> : <ColorDot color={color} />;
}

function Bar({
  segments,
  colorOf,
  label,
}: {
  segments: readonly Segment[];
  colorOf: (archiveId: string) => string | null;
  label?: string;
}) {
  return (
    <div
      className="sdk-bar"
      {...(label === undefined ? { "aria-hidden": true } : { role: "img", "aria-label": label })}
    >
      {segments.map((s, i) => {
        const color = s.part.kind === "archive" ? colorOf(s.part.archiveId) : null;
        return (
          <span
            key={i}
            className={`sdk-seg sdk-${s.part.kind}`}
            style={{ inlineSize: `${s.percent}%`, ...(color && { backgroundColor: color }) }}
          />
        );
      })}
    </div>
  );
}

interface RowProps {
  row: DiskRow;
  nameOf: (archiveId: string) => string;
  colorOf: (archiveId: string) => string | null;
}
function Row({ row, nameOf, colorOf }: RowProps) {
  const t = useT();
  const sizeText = useSizeText();
  const { disk, sizeBytes, system: isSystem, removable, freeBytes, shares, otherBytes, bar } = row;
  const share = ({ archiveId, bytes }: Share) => (
    <span key={archiveId}>
      <Swatch color={colorOf(archiveId)} />
      {t("sdk.item", { name: nameOf(archiveId), size: sizeText(bytes) })}
    </span>
  );
  return (
    <li className="sdk-row" data-disk={disk}>
      <div className="sdk-name">
        <b>{disk}</b>
        <span className="sdk-size">{sizeText(sizeBytes)}</span>
        {isSystem && <span className="tag">{t("sdk.system")}</span>}
        {removable && <span className="tag">{t("sdk.removable")}</span>}
      </div>
      <div className="sdk-track">{bar && <Bar segments={bar} colorOf={colorOf} />}</div>
      <div className="sdk-txt">
        {shares.map(share)}
        {otherBytes !== null && otherBytes > 0 && <span>{t("sdk.other", { size: sizeText(otherBytes) })}</span>}
        {freeBytes === null ? (
          <span className="sub">{t("sdk.noFree")}</span>
        ) : (
          <span>{t("sdk.free", { size: sizeText(freeBytes) })}</span>
        )}
      </div>
    </li>
  );
}
