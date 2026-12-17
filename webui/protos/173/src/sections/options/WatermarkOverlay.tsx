import type { Preset } from "./watermark";

/** Сколько знаков рисуем самое большее: мелкий частый набор на большом кадре не должен вешать страницу */
const MAX_CELLS = 2500;
/** Ширина знака в высотах текста: цифры и буквы логина в среднем уже высоты */
const CHAR_EM = 0.6;

interface Props {
  preset: Preset;
  login: string;
  /** Размер кадра на экране, px */
  frame: { w: number; h: number };
  /** Ширина видео, как его отдаёт камера, px */
  nativeWidth: number;
}

/**
 * Логин вошедшего поверх кадра по параметрам набора.
 * Допущение: размеры набора (высота текста, промежутки) заданы в пикселях потока камеры, как у клиента Axxon One.
 * На экране кадр меньше потока, поэтому все размеры умножены на ширину кадра, делённую на ширину потока.
 * Знаки заполняют квадрат со стороной в диагональ кадра и поворачиваются вместе с ним: углы кадра не остаются пустыми.
 */
export function WatermarkOverlay({ preset, login, frame, nativeWidth }: Props) {
  const scale = frame.w / nativeWidth;
  const size = preset.textHeightPx * scale;
  const side = Math.hypot(frame.w, frame.h);
  const stepX = login.length * CHAR_EM * size + preset.horizontalGapPx * scale;
  const stepY = size + preset.verticalGapPx * scale;
  const cols = stepX > 0 ? Math.ceil(side / stepX) + 1 : 0;
  const rows = stepY > 0 ? Math.ceil(side / stepY) + 1 : 0;
  const count = Math.min(cols * rows, MAX_CELLS);
  return (
    // Кадр справа налево не переворачивается; знак не ловит мышь и не читается программой чтения
    <div className="wm-layer" dir="ltr" aria-hidden="true" style={{ opacity: preset.opacity }}>
      <div
        className="wm-grid"
        style={{
          width: side,
          height: side,
          fontSize: size,
          columnGap: preset.horizontalGapPx * scale,
          rowGap: preset.verticalGapPx * scale,
          transform: `translate(-50%, -50%) rotate(${String(preset.rotateDeg)}deg)`,
        }}
      >
        {Array.from({ length: count }, (_, i) => (
          <span key={i}>{login}</span>
        ))}
      </div>
    </div>
  );
}
