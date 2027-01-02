import { getUnit } from "../../core/api/gen/contract";
import type { StreamMessage } from "../../core/api/gen/contract.schemas";
import { ApiError } from "../../core/api/problem";
import { isId, isStrings, type Handlers, type Json, type PageMessage, type Post } from "../messages";
import type { Question } from "./asking";
import { createCalls } from "./calls";
import { opsFor, type BridgeContext } from "./context";
import { failure, invalid, Refusal, type Answer } from "./refusal";
import { isPathValue } from "./request";
import { createSubscriptions, SUBSCRIPTIONS, watchLimit } from "./subscriptions";

const CALLS = 8;

interface BridgeOutside {
  post: Post;
  /** Наблюдать за объектами подписок */
  watch: (ids: string[]) => void;
  /** Перейти к объекту, как по ссылке */
  go: (uid: string, tab: string | undefined) => void;
}

/** Мост: что страница просит у консоли сверх своих полей (api/SETUP-UI.md, шаг 2). */
export function createBridge(ctx: BridgeContext, { post, watch, go }: BridgeOutside) {
  const call = createCalls(ctx);
  const subs = createSubscriptions(ctx, post, watch);
  let calls = 0;
  let going = false;

  /** Ответ уходит с id вопроса; без id отвечать некому. null — ответа нет. */
  function answer(m: PageMessage, run: (id: string) => Promise<Answer | null>) {
    const { id } = m;
    if (!isId(id)) return;
    void run(id)
      .catch((e: unknown) => failure(e, ctx.t))
      .then((a) => {
        if (a) post("result", { id, ...a });
      });
  }

  const on: Handlers = {
    call: (m) =>
      answer(m, async () => {
        if (calls >= CALLS) throw new Refusal("BUSY");
        calls++;
        try {
          return await call(m["op"], m["params"], m["body"]);
        } finally {
          calls--;
        }
      }),
    subscribe: (m) => answer(m, (id) => subs.subscribe(id, m)),
    unsubscribe: (m) => subs.unsubscribe(m["sub"]),
    navigate: (m) =>
      answer(m, async () => {
        if (going) throw new Refusal("BUSY", { text: "page.no.nav" });
        going = true;
        try {
          const { uid, tab } = await target(ctx, m);
          if (!ctx.closed()) go(uid, tab);
          // Переход к другому объекту закрыл рамку: отвечать некому
          return uid === ctx.owner.uid ? { ok: true, status: 200 } : null;
        } finally {
          going = false;
        }
      }),
    confirm: (m) =>
      answer(m, async () => {
        const question = readQuestion(m, ctx.t("page.ask.ok"));
        if (ctx.hidden()) throw new Refusal("BUSY", { text: "page.no.hidden" });
        return { ok: true, status: 200, body: { confirmed: await ctx.asking.ask(question) } };
      }),
  };

  return {
    on,
    event: (m: StreamMessage) => subs.event(m),
    drop: () => subs.drop(),
    /** init.host.bridge */
    info: (): Json => ({
      ops: opsFor(ctx),
      messages: Object.keys(on),
      limits: { calls: CALLS, subscriptions: SUBSCRIPTIONS, watch: watchLimit(ctx) },
    }),
  };
}

async function target(
  ctx: BridgeContext,
  { uid, tab }: PageMessage,
): Promise<{ uid: string; tab: string | undefined }> {
  if (!isId(uid) || !isPathValue(uid) || uid.includes(":")) throw invalid("/uid");
  if (tab !== undefined && typeof tab !== "string") throw invalid("/tab");
  if (ctx.hidden()) throw new Refusal("BUSY", { text: "page.no.hidden" });
  if (!ctx.system().trees.length) throw new Refusal("NOT_SUPPORTED");
  try {
    await getUnit(uid);
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 403)) throw new Refusal("NOT_FOUND");
    throw e;
  }
  return { uid, tab };
}

function readQuestion(m: PageMessage, confirm: string): Question {
  const { title, text, lose, keep, count, okLabel } = m;
  if (!isId(title)) throw invalid("/title");
  if (typeof text !== "string") throw invalid("/text");
  if (lose !== undefined && !isStrings(lose)) throw invalid("/lose");
  if (keep !== undefined && !isStrings(keep)) throw invalid("/keep");
  if (count !== undefined && !(Number.isInteger(count) && Number(count) >= 1)) throw invalid("/count");
  if (okLabel !== undefined && !isId(okLabel)) throw invalid("/okLabel");
  return {
    title,
    text,
    action: okLabel ?? confirm,
    ...(lose && { lose }),
    ...(keep && { keep }),
    ...(count !== undefined && { count: Number(count) }),
  };
}
