import { findElement, isEnabled } from "./find";

/** Что показ делает с элементом вместо человека: теми же событиями браузера, что мышь и клавиатура. */
export interface Act {
  at: string;
  do: "click" | "menu" | "type" | "choose" | "enter" | "draw";
  /** type — что ввести, choose — что выбрать, draw — «x,y x,y» в долях кадра */
  text?: string | undefined;
}

class NotOnScreen extends Error {}

const WAIT = 8000;
export const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/** Элемент шага. Экран рисуется не сразу, а кнопка бывает ещё недоступна. */
export async function waitElement(path: string, toUse: boolean): Promise<Element> {
  for (let left = WAIT; left > 0; left -= 50) {
    const el = findElement(path);
    if (el && (!toUse || isEnabled(el))) return el;
    await sleep(50);
  }
  throw new NotOnScreen(path);
}

/** pause — мс на знак: человек видит, как вводят; 0 — сразу. */
export async function perform(act: Act, pause = 0): Promise<void> {
  const el = await waitElement(act.at, true);
  switch (act.do) {
    case "click":
      click(el);
      break;
    case "menu":
      el.dispatchEvent(new MouseEvent("contextmenu", { ...atCenter(el), bubbles: true, cancelable: true }));
      break;
    case "type":
      await type(el, act.text ?? "", pause);
      break;
    case "choose":
      choose(el, act.text ?? "");
      break;
    case "enter":
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
      break;
    case "draw":
      await draw(el, act.text ?? "", pause);
  }
}

function atCenter(el: Element): { clientX: number; clientY: number } {
  const r = el.getBoundingClientRect();
  return { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
}
function mouse(el: Element, type: "down" | "up" | "move", at: { clientX: number; clientY: number }) {
  const init = { ...at, bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, pointerType: "mouse" };
  const buttons = type === "up" ? 0 : 1;
  el.dispatchEvent(new PointerEvent(`pointer${type}`, { ...init, buttons }));
  el.dispatchEvent(new MouseEvent(`mouse${type}`, { ...init, buttons, detail: 1 }));
}
function click(el: Element) {
  const at = atCenter(el);
  mouse(el, "down", at);
  if (el instanceof HTMLElement) el.focus({ preventScroll: true });
  mouse(el, "up", at);
  el.dispatchEvent(new MouseEvent("click", { ...at, bubbles: true, cancelable: true, detail: 1, button: 0 }));
}

// React слушает событие, а значение узнаёт у самого поля
function setValue(el: Element, value: string) {
  const proto: unknown = Object.getPrototypeOf(el);
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, value);
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
}
async function type(el: Element, text: string, pause: number) {
  if (el instanceof HTMLElement) el.focus({ preventScroll: true });
  if (!pause) setValue(el, text);
  else
    for (let n = 1; n <= text.length; n++) {
      setValue(el, text.slice(0, n));
      await sleep(pause);
    }
}
function choose(el: Element, text: string) {
  const option =
    el instanceof HTMLSelectElement &&
    ([...el.options].find((o) => o.text === text) ?? [...el.options].find((o) => o.text.includes(text)));
  if (!option) throw new NotOnScreen(`${text}: ${el.outerHTML.slice(0, 80)}`);
  setValue(el, option.value);
}

async function draw(el: Element, text: string, pause: number) {
  const r = el.getBoundingClientRect();
  const points = text.split(" ").map((p) => {
    const [x = 0, y = 0] = p.split(",").map(Number);
    return { clientX: r.left + x * r.width, clientY: r.top + y * r.height };
  });
  const [from, to] = points;
  if (!from || !to) return;
  // Мыши, которую можно захватить, на самом деле нет: браузер отказал бы. Захватывает и предок
  // (кадр под рисунком); в Firefox номер мыши 0, и захват номера 1 бросает ошибку
  const holders: Element[] = [];
  for (let at: Element | null = el; at; at = at.parentElement) holders.push(at);
  for (const h of holders) Object.assign(h, { setPointerCapture: () => undefined });
  mouse(el, "down", from);
  for (let i = 1; i <= 10; i++) {
    const on = (a: number, b: number) => a + ((b - a) * i) / 10;
    mouse(el, "move", { clientX: on(from.clientX, to.clientX), clientY: on(from.clientY, to.clientY) });
    await sleep(pause);
  }
  mouse(el, "up", to);
  for (const h of holders) Reflect.deleteProperty(h, "setPointerCapture");
}
