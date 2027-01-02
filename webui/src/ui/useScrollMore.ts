import { useEffect, useState, type RefObject } from "react";

/** Есть ли в прокручиваемом списке что-то выше и ниже видимого. */
export function useScrollMore(list: RefObject<HTMLElement | null>): { above: boolean; below: boolean } {
  const [more, setMore] = useState({ above: false, below: false });
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const measure = () => {
      const above = el.scrollTop > 1;
      const below = el.scrollTop + el.clientHeight < el.scrollHeight - 1;
      setMore((was) => (was.above === above && was.below === below ? was : { above, below }));
    };
    const size = new ResizeObserver(measure);
    size.observe(el);
    // Строк стало больше или меньше, а высота списка та же
    const rows = new MutationObserver(measure);
    rows.observe(el, { childList: true });
    el.addEventListener("scroll", measure, { passive: true });
    return () => {
      size.disconnect();
      rows.disconnect();
      el.removeEventListener("scroll", measure);
    };
  }, [list]);
  return more;
}
