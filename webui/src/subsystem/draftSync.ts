import type { JsonSchema, ProblemError, Unit } from "../core/api/gen/contract.schemas";
import { ApiError } from "../core/api/problem";
import type { Outcome } from "../core/draft/apply";
import { samePatch } from "../core/draft/draft";
import { drafts, replaceProperties } from "../core/draft/drafts";
import { isRecord, isStrings, type Handlers, type Json, type Post } from "./messages";
import { draftPatch, patchEdits, splitPatch } from "./patch";

const FLUSH_MS = 2000;

interface Options {
  uid: string;
  readOnly: boolean;
  post: Post;
  schema: () => JsonSchema | undefined;
  /** Объект, как он лежит в консоли */
  cached: () => Unit | undefined;
  /** Объект с сервера */
  read: () => Promise<Unit>;
  /** Страница нашла ошибку ввода: план показать нельзя */
  onInvalid: (invalid: boolean) => void;
}

/** Страница объекта и черновик консоли: одна правка с двух сторон (api/SETUP-UI.md, «Как идёт „Применить“»). */
export function createDraftSync({ uid, readOnly, post, schema, cached, read, onInvalid }: Options) {
  let ready = false;
  let applying = false;
  let seq = 0;
  // Что страница уже знает
  let known = { version: "", patch: {} as Json, steps: [] as Json[] };
  const flushes = new Map<unknown, () => void>();
  const warned = new Set<string>();

  const draft = () => drafts.getState().drafts[uid];
  const patch = () => draftPatch(draft());
  const ownSteps = () => drafts.getState().steps[uid] ?? [];
  const steps = () => ownSteps().map(({ step, op, label }) => ({ step, op, label }));
  // Пока черновик не пуст, страница видит объект, с которого начали: чужую правку найдёт конфликт версий
  const unit = () => draft()?.base ?? cached();

  /** Страница показывает объект заново, её черновик пуст. */
  function reset(type: "applied" | "revert", shown: Unit | undefined, stepResults?: Json[]) {
    if (!shown) return;
    post(type, { unit: pageUnit(shown), ...(stepResults && { steps: stepResults }) });
    known = { version: shown.version, patch: {}, steps: [] };
    onInvalid(false);
  }

  /** Черновик или объект изменились вне страницы: сказать ей об этом. */
  function reconcile() {
    const now = { patch: patch(), steps: steps() };
    const current = unit();
    if (!ready || applying || !current) return;
    const told = samePatch(now, { patch: known.patch, steps: known.steps });
    if (!Object.keys(now.patch).length && !now.steps.length) {
      if (!told || current.version !== known.version) reset("revert", current, []);
    } else if (!told) {
      post("draft", { patch: now.patch, steps: now.steps });
      known = { ...known, ...now };
    }
  }

  const on: Handlers = {
    change(m) {
      const now = cached();
      if (readOnly || !now || !isRecord(m["patch"])) return;
      const { taken, refused } = splitPatch(schema(), m["patch"]);
      for (const key of refused.filter((k) => !warned.has(k))) {
        warned.add(key);
        console.warn("setup/1: field is not in the kind schema or is read-only", key);
      }
      replaceProperties(now, patchEdits(taken));
      known = { ...known, patch: patch() };
    },
    invalid(m) {
      onInvalid(isStrings(m["fields"]) && m["fields"].length > 0);
    },
    flushed(m) {
      flushes.get(m["seq"])?.();
    },
  };

  return {
    on,
    reconcile,
    /** Часть init. */
    init(): Json | null {
      const current = unit();
      if (!current) return null;
      ready = true;
      known = { version: current.version, patch: patch(), steps: [] };
      return { uid, kind: current.kind, unit: pageUnit(current), draft: known.patch };
    },
    /** Перед планом страница отдаёт неотправленный ввод. false — не ответила. */
    flush(): Promise<boolean> {
      if (!ready || readOnly) return Promise.resolve(true);
      const mine = ++seq;
      return new Promise((done) => {
        const end = (answered: boolean) => {
          clearTimeout(timer);
          flushes.delete(mine);
          done(answered);
        };
        const timer = setTimeout(() => end(false), FLUSH_MS);
        flushes.set(mine, () => end(true));
        post("flush", { seq: mine });
      });
    },
    /** Сервер отверг правку при проверке. */
    refused() {
      const errors = drafts.getState().errors[uid];
      if (ready && errors?.length)
        post("errors", { problem: { code: "VALIDATION_FAILED", message: "", errors: errors.map(pageError) } });
    },
    /** «Применить»: итог — странице. */
    async apply(run: () => Promise<Outcome>): Promise<Outcome> {
      const mine = ownSteps();
      const mineOrEdits = mine.length > 0 || draft() !== undefined;
      applying = true;
      try {
        const out = await run();
        const ok = out.ok.some((u) => u.unit.uid === uid);
        if (ready && mineOrEdits) {
          const fresh = await read().catch(cached);
          const results = out.steps
            .filter((s) => s.owner === uid)
            .map(({ step, state, code, createdId }) => ({
              step,
              state,
              ...(code && { code }),
              ...(createdId && { createdId }),
            }));
          if (mine.length) reset("applied", fresh, results);
          else if (ok) reset("applied", fresh);
          else reset("revert", unit(), []);
        }
        return out;
      } catch (e) {
        const code = (e instanceof ApiError && e.problem?.code) || "UPSTREAM_UNAVAILABLE";
        const results = mine.map(({ step }) => ({ step, state: "fail", code }));
        if (ready && mineOrEdits) reset(mine.length ? "applied" : "revert", unit(), results);
        throw e;
      } finally {
        applying = false;
        reconcile();
      }
    },
  };
}
export type DraftSync = ReturnType<typeof createDraftSync>;

const pageUnit = ({ uid, kind, name, version, properties, status }: Unit): Json => ({
  uid,
  kind,
  name,
  version,
  properties,
  ...(status && { status }),
});
const pageError = ({ code, field, params }: ProblemError): Json => ({
  code,
  ...(field && { field }),
  ...(params && { params }),
});
