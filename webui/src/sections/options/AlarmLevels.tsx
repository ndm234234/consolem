import { useId, useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import "./scheme.css";

/** Экран оператора с необработанной тревогой: раскладки, ячейка видео, карта. Чем отличаются уровни — в scheme.css. */
function Scheme() {
  return (
    <span className="als" aria-hidden="true">
      <span className="als-bar">
        <span className="als-tab als-tab-on">
          <Icon name="layout-grid" size={10} />
        </span>
        <span className="als-tab">
          <Icon name="layout-grid" size={10} />
          <span className="als-dot" />
        </span>
        <span className="als-btn als-more">
          <Icon name="layout-grid" size={10} />
        </span>
        <span className="als-btn als-panel">
          <Icon name="bell" size={10} />
        </span>
      </span>
      <span className="als-body">
        <span className="als-cam">
          <svg viewBox="0 0 130 100" preserveAspectRatio="xMidYMid slice">
            <path
              className="als-wall"
              d="M0 0 46 34V66L0 100M130 0 84 34V66l46 34M46 34H84M46 66H84M20 15V85M110 15V85"
            />
            <circle className="als-man" cx="66" cy="42" r="6" />
            <path className="als-man" d="M56 80V60a10 10 0 0 1 20 0V80z" />
          </svg>
          <span className="als-edge" />
          <span className="als-bell">
            <Icon name="bell" size={10} />
          </span>
        </span>
        <svg className="als-map" viewBox="8 18 126 98" preserveAspectRatio="xMidYMid slice">
          <path className="als-plan" d="M10 24H130V114H10zM10 66H58M78 66H130M68 24V52M68 82V114" />
          <path className="als-zone" d="M76 72H126V110H76z" />
          <path className="als-view" d="M46 78 106 20A84 84 0 0 1 132 68z" />
          <path className="als-ray" d="M106 20 46 78 132 68" />
          <circle className="als-wave" cx="46" cy="78" r="11" />
          <circle className="als-wave als-wave-2" cx="46" cy="78" r="11" />
          <circle className="als-mark" cx="46" cy="78" r="9.5" />
          <circle className="als-core" cx="46" cy="78" r="3.5" />
        </svg>
      </span>
    </span>
  );
}

interface Level {
  id: string;
  name: string;
  about: string;
}
interface Choice {
  label: string;
  value: unknown;
  disabled: boolean;
  onChange: (id: string) => void;
}
interface Props {
  levels: readonly Level[];
  /** Значение у доменов одно — уровень выбирают самой схемой. Без choice схемы только поясняют строки доменов под ними */
  choice?: Choice | undefined;
}
/** Уровни тревоги рядом: схема, название, пояснение. Схемы движутся сразу; кнопка их останавливает. */
export function AlarmLevels({ levels, choice }: Props) {
  const t = useT();
  const group = useId();
  const [still, setStill] = useState(false);
  const toggle = t(still ? "opt.engagement.play" : "opt.engagement.stop");
  return (
    <div className={["al-set", !still && "al-run", !choice && "al-legend"].filter(Boolean).join(" ")}>
      <Button
        small
        className="btn-icon al-play"
        title={toggle}
        aria-label={toggle}
        onClick={() => {
          setStill(!still);
        }}
      >
        <Icon name={still ? "play" : "pause"} />
      </Button>
      <div className="al-list" role={choice ? "radiogroup" : "list"} aria-label={choice?.label}>
        {levels.map(({ id, name, about }) => {
          const on = choice?.value === id;
          const text = (
            <span>
              <b className="al-name">{name}</b>
              <small>{about}</small>
            </span>
          );
          return choice ? (
            <label key={id} className={`rl-opt al al-${id}${on ? " on" : ""}`}>
              <Scheme />
              <span className="al-text">
                <input
                  type="radio"
                  name={group}
                  checked={on}
                  disabled={choice.disabled}
                  onChange={() => {
                    choice.onChange(id);
                  }}
                />
                {text}
              </span>
            </label>
          ) : (
            <div key={id} role="listitem" className={`al al-${id}`}>
              <Scheme />
              <span className="al-text">{text}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
