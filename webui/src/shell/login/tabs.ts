import { embedded, place, searchApi } from "../../core/place/place";

// Вкладки одной консоли делят сессию: «Выйти» в одной закрывает её во всех. Поэтому до выхода вкладка спрашивает
// остальные, есть ли в них незаконченное. О самом выходе они узнают от core/personal.ts

/** Столько ждём ответа: открытая вкладка отвечает за миллисекунды, замороженная — никогда. */
const WAIT_MS = 300;
/** null — вкладки не связаны: у встроенного сервера каждая сама по себе, старый браузер связи не умеет. */
const connect = () =>
  embedded() || !("BroadcastChannel" in globalThis)
    ? null
    : new BroadcastChannel(`consolem.unsaved@${searchApi() ?? place().api}`);

/** Есть ли незаконченное в других вкладках. */
export function unsavedElsewhere(): Promise<boolean> {
  const channel = connect();
  if (!channel) return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    setTimeout(resolve, WAIT_MS, false);
    channel.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (data === "yes") resolve(true);
    };
    channel.postMessage("ask");
  }).finally(() => channel.close());
}
/** Отвечать другим вкладкам. Возвращает «перестать». */
export function answerTabs(unsaved: () => boolean): () => void {
  const channel = connect();
  if (!channel) return () => undefined;
  channel.onmessage = ({ data }: MessageEvent<unknown>) => {
    if (data === "ask" && unsaved()) channel.postMessage("yes");
  };
  return () => {
    channel.close();
  };
}
