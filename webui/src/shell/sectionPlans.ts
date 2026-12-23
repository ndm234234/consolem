import type { QueryClient } from "@tanstack/react-query";
import type { DraftStep } from "../core/draft/drafts";
import { SECTIONS } from "./sections";

const PLANS = Object.values(SECTIONS).flatMap((s) => s.plan ?? []);

/** Под общим планом вкладки: чего не достанут правки каждого раздела. */
export const UNTOUCHED = PLANS.flatMap((p) => p.Untouched ?? []);
/** Раздел, чей это шаг, если объекта у шага нет (политика входа). */
export const planOfStep = (step: DraftStep) => PLANS.find((p) => p.placeOfStep(step));
/** Сервер не ответил — «Было» останется прежним: отправка проверит его ещё раз. */
export const refreshSteps = (client: QueryClient) => Promise.allSettled(PLANS.map((p) => p.refresh(client)));
