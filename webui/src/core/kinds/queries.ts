import { setZone } from "../zone";
import { queryOptions } from "@tanstack/react-query";
import { getAccess, getListKindsUrl, getMe, getReference } from "../api/gen/contract";
import type { KindsList } from "../api/gen/contract.schemas";
import { ApiError } from "../api/problem";
import { request } from "../api/send";
import { setUser } from "../personal";

export const referenceQuery = queryOptions({ queryKey: ["reference"], queryFn: () => getReference() });
export const meQuery = queryOptions({
  queryKey: ["me"],
  // signal: прежний запрос отменён — его поздний ответ не вернёт прежнего пользователя
  queryFn: async ({ signal }) => {
    const me = await getMe({ signal });
    setZone(me.timezone);
    setUser(me.userId);
    return me;
  },
});

/** Сервер не даёт читать права (403). Другой отказ — не запрет: о нём скажет сам раздел. */
export const accessDeniedQuery = queryOptions({
  queryKey: ["access", "denied"],
  queryFn: async () => {
    try {
      await getAccess();
      return false;
    } catch (e) {
      return e instanceof ApiError && e.status === 403;
    }
  },
});

interface KindsAnswer {
  etag: string;
  list: KindsList;
}
/** Описания видов. Перечитывание — с If-None-Match: описания не изменились — остаётся прежний объект, экран не мигает. */
export const kindsQuery = queryOptions({
  queryKey: ["kinds"],
  queryFn: async ({ client }): Promise<KindsAnswer> => {
    const was = client.getQueryData<KindsAnswer>(["kinds"]);
    const headers: Record<string, string> = was?.etag ? { "If-None-Match": was.etag } : {};
    const res = await request("GET", getListKindsUrl(), undefined, headers);
    if (res.status === 304 && was) return was;
    return { etag: res.headers["etag"] ?? "", list: res.body as KindsList };
  },
});
