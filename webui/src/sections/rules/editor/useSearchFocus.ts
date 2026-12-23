import { useRef, useState } from "react";

const focused = () => {
  const now = document.activeElement;
  return now instanceof HTMLElement && now !== document.body ? now : null;
};
/**
 * Окно с поиском: ввод сразу после щелчка не теряется (68cef2e5). Поле берёт фокус само (autoFocus), вместе со своим
 * появлением: Dialog ставит его только со следующим кадром, а эффект окна срабатывает, когда поля ещё нет.
 * back — куда вернуть фокус: Dialog запоминает это позже, когда фокус уже в поле.
 */
export function useSearchFocus() {
  const search = useRef<HTMLInputElement>(null);
  const [opener] = useState(focused);
  const back = useRef(opener);
  return { search, back };
}
