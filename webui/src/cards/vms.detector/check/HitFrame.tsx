import { useId } from "react";
import type { ArchivePassFrameLink, ArchivePassHit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { Figure } from "../../../form/detectors/figures";
import type { Shape } from "../../../form/detectors/useFrame";
import { HEIGHT, WIDTH } from "../../../form/frame/geometry";

// Классы с подписью в словаре; остальное показываем кодом сервера
const CLASSES = ["person", "car", "bike"] as const;

interface Props {
  hit: ArchivePassHit;
  link: ArchivePassFrameLink | undefined;
  /** Зоны снимка настроек, с которыми шёл прогон */
  shapes: readonly Shape[];
  large?: boolean;
}
/** Стоп-кадр сработки: рамки объектов и зона поверх. */
export function HitFrame({ hit, link, shapes, large = false }: Props) {
  const t = useT();
  const hatch = useId();
  const nameOf = (label: string) => {
    const known = CLASSES.find((c) => c === label);
    return known ? t(`det.class.${known}`) : label;
  };
  const real = link?.url !== undefined && !link.url.startsWith("stub://");
  const lost = link?.code === "NO_RECORDING";
  return (
    <span className={large ? "ck-fr lg" : "ck-fr"}>
      {real && <img src={link.url} alt="" loading="lazy" />}
      {lost ? (
        <span className="ck-lost">{t("check.noRecord")}</span>
      ) : (
        <svg className="dw-ov" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
          {!real && <Scene hit={hit} />}
          {shapes.map((s) => (
            <Figure key={s.key} shape={large ? s : { ...s, name: "" }} hatch={hatch} />
          ))}
          {(hit.objects ?? []).map(({ bbox, label, score }, i) => {
            const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = bbox;
            return (
              <g key={i} className="ck-box">
                <rect x={x1 * WIDTH} y={y1 * HEIGHT} width={(x2 - x1) * WIDTH} height={(y2 - y1) * HEIGHT} />
                {large && (
                  <text x={x1 * WIDTH + 1} y={y1 * HEIGHT - 1.2}>
                    {score === undefined ? nameOf(label) : `${nameOf(label)} ${Math.round(score * 100)} %`}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      )}
    </span>
  );
}

/** Учебный кадр вместо картинки записи: двор и человек в рамке. */
function Scene({ hit }: { hit: ArchivePassHit }) {
  const night = new Date(hit.at).getHours() < 7 || new Date(hit.at).getHours() > 19;
  return (
    <g className={night ? "ck-sc night" : "ck-sc"}>
      <rect className="sky" width={WIDTH} height={HEIGHT} />
      <path className="wall" d="M0 8h62v36H0zM96 14h64v28H96z" />
      <path className="road" d="M0 44h160v46H0z" />
      <path className="lane" d="M20 90 66 44M140 90 94 44" />
      {(hit.objects ?? []).map(({ bbox }, i) => {
        const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = bbox;
        const h = (y2 - y1) * HEIGHT;
        const x = ((x1 + x2) / 2) * WIDTH;
        const y = y1 * HEIGHT;
        return (
          <g key={i} className="man">
            <circle cx={x} cy={y + h * 0.12} r={h * 0.08} />
            <path
              d={`M${x - h * 0.12} ${y + h * 0.24}h${h * 0.24}l${h * 0.02} ${h * 0.32}h${-h * 0.05}v${h * 0.4}h${-h * 0.09}v${-h * 0.34}h${-h * 0.02}v${h * 0.34}h${-h * 0.09}v${-h * 0.4}h${-h * 0.03}z`}
            />
          </g>
        );
      })}
    </g>
  );
}
