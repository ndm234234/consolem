import { scrollPage } from "./arrive";
import { keyOf } from "./fieldFocus";

const CONTROL = "input, select, textarea, button, [tabindex='0']";
const WRONG = "[aria-invalid=true], .bad, .sf-bad, [role=alert]";
/** Вкладка уже на экране, а поля или блока в ней нет: столько их ждём. На экране другая вкладка карточки — дольше. */
const BLOCK_MS = 300;
const TAB_MS = 1_000;

/** Блок с этим ключом на экране: его карточка и вкладка открыты. */
export const blockOnScreen = (block: string) => sectionOf(block) !== null;
const sectionOf = (block: string) => document.querySelector<HTMLElement>(`main [data-block="${CSS.escape(block)}"]`);

/** Поле path объекта: по его метке, а метки нет — по имени, которым его зовёт карточка («attribute.prompt»). */
function fieldIn(root: HTMLElement, uid: string, path: readonly string[]): HTMLElement | null {
  const by = (key: string) => root.querySelector<HTMLElement>(`[data-field="${CSS.escape(key)}"]`);
  for (let n = path.length; n > 0; n--) {
    const at = path.slice(0, n);
    const found = by(keyOf(uid, at)) ?? by(at.slice(1).join(".")) ?? by(at.slice(2).join(".")) ?? by(at.at(-1) ?? "");
    if (found) return found;
  }
  return null;
}
/** Куда встанет фокус: сам элемент или первый внутри него, который можно править. */
const controlIn = (el: HTMLElement) =>
  [el, ...el.querySelectorAll<HTMLElement>(CONTROL)].find(
    (x) => x.matches(CONTROL) && !x.matches(":disabled") && x.offsetParent !== null,
  );
/** Раскрыть свёрнутое вокруг поля. true — раскрыли, поле встанет на место к следующему кадру. */
function unfold(section: HTMLElement | null, field: HTMLElement | null) {
  const shut = section?.querySelector<HTMLElement>(".cs-chev[aria-expanded=false]");
  const details = field?.closest<HTMLDetailsElement>("details:not([open])");
  shut?.click();
  if (details) details.open = true;
  return Boolean(shut ?? details);
}

interface Goal {
  uid: string;
  path: readonly string[];
  /** Ключ блока, в котором правили; null — ищем на всей странице */
  block: string | null;
  /** Только само поле: соседнее с ошибкой и блок не годятся, искать дальше */
  only?: boolean;
  /** Карточка объекта уже на экране: спрашиваем, когда блок неизвестен */
  shown?: () => boolean;
  /** Человек занялся другим — см. untilTouched */
  signal: AbortSignal;
  /** Сколько ждать: страница ещё открывается или уже на экране */
  wait: number;
}
/**
 * Фокус в поле, которое сервер не принял, когда оно появится на экране. Метки у поля нет — в первое отмеченное как
 * ошибка, нет и его — на блок, где правили. false — на экране нет ни поля, ни блока.
 */
export function reachField({ uid, path, block, only = false, shown, signal, wait }: Goal): Promise<boolean> {
  const from = performance.now();
  // Ключ блока — «объект|вкладка|блок»
  const [owner = "", tab = ""] = block?.split("|") ?? [];
  const seen = (start: string) => document.querySelector(`main [data-block^="${CSS.escape(start)}"]`) !== null;
  // С какого момента на экране карточка и её вкладка
  let card: number | null = null;
  let page: number | null = null;
  return new Promise((done) => {
    const look = () => {
      if (signal.aborted) {
        done(false);
        return;
      }
      const now = performance.now();
      if (block === null ? shown?.() : seen(`${owner}|`)) card ??= now;
      if (block !== null && seen(`${owner}|${tab}|`)) page ??= now;
      const settled = (page !== null && now - page > BLOCK_MS) || (card !== null && now - card > TAB_MS);
      const section = block === null ? null : sectionOf(block);
      const root = block === null ? document.querySelector<HTMLElement>("main") : section;
      const field = root && (fieldIn(root, uid, path) ?? (only ? null : root.querySelector<HTMLElement>(WRONG)));
      const to = !unfold(section, field) && ((field && controlIn(field)) ?? (settled && !only ? section : null));
      if (to) {
        scrollPage(field ?? to, "center");
        to.focus({ preventScroll: true });
        done(true);
      } else if (now - from > wait || (settled && (only || !section))) done(false);
      else requestAnimationFrame(look);
    };
    // Окно плана ещё закрывается: пока оно на экране, фокус держит оно
    requestAnimationFrame(look);
  });
}

/** Переход к полю, пока человек ничего не нажал: поле ждут секунды, и забирать у него страницу или фокус нельзя. */
export async function untilTouched(run: (signal: AbortSignal) => Promise<void>) {
  const touched = new AbortController();
  const stop = () => touched.abort();
  for (const type of ["pointerdown", "keydown"])
    window.addEventListener(type, stop, { capture: true, signal: touched.signal });
  await run(touched.signal);
  stop();
}
