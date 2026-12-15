const FIELD = "select, input, textarea, button";
const GAP = 8;

/**
 * Прокрутить страницу раздела к месту, сразу. Не scrollIntoView: он сдвигает и скрытые предки — вместе с шапкой,
 * когда странице до середины не хватает высоты.
 */
export function scrollPage(el: HTMLElement, block: "start" | "center") {
  const page = el.closest<HTMLElement>(".sc");
  if (!page) return;
  const at = el.getBoundingClientRect();
  const top = at.top - page.getBoundingClientRect().top;
  page.scrollTop += block === "center" ? top - (page.clientHeight - at.height) / 2 : top - GAP;
}
/** Пришли к строке: она посередине экрана, а фокус — в её первом поле. */
export function arrive(row: HTMLElement) {
  scrollPage(row, "center");
  [...row.querySelectorAll<HTMLElement>(FIELD)]
    .find((el) => el.offsetParent !== null && !el.matches(":disabled"))
    ?.focus({ preventScroll: true });
}
