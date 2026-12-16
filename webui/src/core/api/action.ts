import { ApiError } from "./problem";
import { uuid } from "../uuid";

/**
 * Действие человека с idempotencyKey: повтор после обрыва уходит с прежним ключом, и сервер не выполнит его дважды.
 * Ответ пришёл (любой) или изменилось тело — следующий запрос с новым ключом.
 */
export function createAction<B extends object, R>(
  run: (body: Omit<B, "idempotencyKey"> & { idempotencyKey: string }) => Promise<R>,
  newKey: () => string = uuid,
) {
  let pending: { text: string; key: string } | null = null;
  return async (body: Omit<B, "idempotencyKey">): Promise<R> => {
    const text = JSON.stringify(body);
    const key: string = pending?.text === text ? pending.key : newKey();
    pending = { text, key };
    try {
      const result = await run({ ...body, idempotencyKey: key });
      pending = null;
      return result;
    } catch (e) {
      // Нет ответа или 5xx — неизвестно, выполнено ли: ключ остаётся для повтора
      if (e instanceof ApiError && e.status > 0 && e.status < 500) pending = null;
      throw e;
    }
  };
}
