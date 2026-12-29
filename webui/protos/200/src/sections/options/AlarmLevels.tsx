import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { Icon } from "../../ui/Icon";
import "./scheme.css";

/** Экран оператора с необработанной тревогой: раскладки, ячейка видео, карта. Чем отличаются уровни — в scheme.css. */
function Scheme() {
  return (
    <div className="als" aria-hidden="true">
      <div className="als-bar">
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
      </div>
      <div className="als-body">
        <div className="als-cam">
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
        </div>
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
      </div>
    </div>
  );
}

interface Level {
  id: string;
  name: string;
  about: string;
}
/** Уровни тревоги рядом: схема, название, пояснение. Схема движется под мышью, все вместе — по кнопке. */
export function AlarmLevels({ levels }: { levels: readonly Level[] }) {
  const t = useT();
  const [playing, setPlaying] = useState(false);
  return (
    <div className={playing ? "al-set al-run" : "al-set"}>
      <button
        type="button"
        className="lk lk-act al-play"
        onClick={() => {
          setPlaying(!playing);
        }}
      >
        <Icon name={playing ? "pause" : "play"} size={12} />
        {t(playing ? "opt.engagement.stop" : "opt.engagement.play")}
      </button>
      <ul className="al-list">
        {levels.map(({ id, name, about }) => (
          <li key={id} className={`al al-${id}`}>
            <Scheme />
            <div>
              <div className="al-name">{name}</div>
              <p className="op-note">{about}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
