import { useState } from "react";
import { PART, proto, useProto, WHOLE, type DataState, type Panel } from "./names";

// ── Переключатель вариантов: только прототип ──
const PANELS: Record<Panel, string> = {
  a: "А. Две группы под правилами",
  b: "Б. Библиотека в списке",
  c: "В. Библиотека — страница",
};
const DATA: Record<DataState, string> = {
  usual: "Обычные",
  empty: "Пусто",
  many: "100 строк",
  long: "Длинные имена",
};
const entries = <T extends string>(o: Record<T, string>) => Object.entries(o) as [T, string][];
export function ProtoBar() {
  const s = useProto((x) => x);
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <button type="button" className="btn s pri wk-open" onClick={() => setOpen(true)}>
        Варианты
      </button>
    );
  return (
    <div className="wk-bar" role="group" aria-label="Варианты прототипа">
      <b>Прототип 159</b>
      <label>
        Панель{" "}
        <select value={s.panel} onChange={(e) => proto.setState({ panel: e.target.value as Panel })}>
          {entries(PANELS).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Целое{" "}
        <select value={s.whole} onChange={(e) => proto.setState({ whole: e.target.value as typeof s.whole })}>
          {Object.entries(WHOLE).map(([id, n]) => (
            <option key={id} value={id}>
              {n.many}
            </option>
          ))}
        </select>
      </label>
      <label>
        Часть{" "}
        <select value={s.part} onChange={(e) => proto.setState({ part: e.target.value as typeof s.part })}>
          {Object.entries(PART).map(([id, n]) => (
            <option key={id} value={id}>
              {n.many}
            </option>
          ))}
        </select>
      </label>
      <label>
        Данные{" "}
        <select value={s.data} onChange={(e) => proto.setState({ data: e.target.value as DataState })}>
          {entries(DATA).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <button type="button" className="btn s" onClick={() => setOpen(false)}>
        Скрыть
      </button>
    </div>
  );
}
