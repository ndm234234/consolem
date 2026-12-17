import { Autocomplete } from "@base-ui/react/autocomplete";
import { useRef, useState } from "react";
import { useT } from "../core/i18n/I18n";
import { ButtonChevron } from "./Chevron";

interface Props {
  id: string;
  className: string | undefined;
  value: string;
  options: string[];
  /** Пояснение к варианту — в списке рядом с ним */
  notes?: Readonly<Record<string, string>> | undefined;
  onChange: (value: string) => void;
}
/** Строк в списке, как в старой */
const MAX = 100;
/** Без точек и знаков над буквами */
const plain = (text: string) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

/** Набранное, как в старой: все слова есть в строке; сначала то же самое, потом начало с первого слова. */
function search(options: readonly string[], q: string): string[] {
  const words = plain(q).split(/\s+/).filter(Boolean);
  const [start] = words;
  if (start === undefined) return [...options];
  const rank = (o: string) => (plain(o) === plain(q).trim() ? 0 : plain(o).startsWith(start) ? 1 : 2);
  return options.filter((o) => words.every((w) => plain(o).includes(w))).sort((a, b) => rank(a) - rank(b));
}

/** Поле с вариантами: можно выбрать, можно ввести своё. Открыли — весь список, сужает только набранное, как в старой. */
export function Suggest({ id, className, value, options, notes, onChange }: Props) {
  const t = useT();
  const [typed, setTyped] = useState(false);
  // Список открыт; щелчок, который его открывает, выделяет текст, как в старой: набор заменяет значение
  const shown = useRef(false);
  const fresh = useRef(false);
  // Текущее дальше показанных строк — первым, иначе его не видно
  const at = options.indexOf(value);
  const found = typed
    ? search(options, value)
    : at >= MAX
      ? [value, ...options.slice(0, at), ...options.slice(at + 1)]
      : options;
  return (
    <Autocomplete.Root
      items={options}
      filteredItems={found.slice(0, MAX)}
      value={value}
      onValueChange={(next, { reason }) => {
        setTyped(reason === "input-change");
        onChange(next);
      }}
      onOpenChange={(open, { reason }) => {
        shown.current = open;
        if (open && reason !== "input-change") setTyped(false);
      }}
      openOnInputClick
      limit={MAX}
    >
      <div className="combo">
        <Autocomplete.Input
          id={id}
          className={className}
          autoComplete="off"
          placeholder={t("combo.type")}
          onFocus={(e) => e.currentTarget.select()}
          onPointerDown={() => {
            fresh.current = !shown.current;
          }}
          onClick={({ currentTarget: input }) => {
            // Открытие списка ставит курсор в конец: выделяем после него
            if (fresh.current) requestAnimationFrame(() => input.select());
            fresh.current = false;
          }}
        />
        <span className="combo-chev">
          <ButtonChevron />
        </span>
      </div>
      <Autocomplete.Portal>
        <Autocomplete.Positioner sideOffset={4} style={{ zIndex: 80 }}>
          <Autocomplete.Popup className="combo-pop" style={{ position: "static", width: "var(--anchor-width)" }}>
            <Autocomplete.List>
              {(o: string) => (
                <Autocomplete.Item key={o} value={o} className={o === value ? "combo-opt cur" : "combo-opt"}>
                  {o}
                  {notes?.[o] && <span className="sub"> — {notes[o]}</span>}
                </Autocomplete.Item>
              )}
            </Autocomplete.List>
            {typed && value.trim() && !found.length && <div className="combo-note">{t("combo.own")}</div>}
            {found.length > MAX && <div className="combo-note">{t("combo.more", { n: MAX, total: found.length })}</div>}
          </Autocomplete.Popup>
        </Autocomplete.Positioner>
      </Autocomplete.Portal>
    </Autocomplete.Root>
  );
}
