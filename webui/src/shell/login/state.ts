// Окно входа в адресе страницы: ?login — окно, ?login=ended — оно же со строкой о конце сессии. Вход, шаги и выход идут
// путями контракта 0.100.0 (GET /signin, POST /signin, POST /signin/{attemptId}/steps, POST /signin/probe, DELETE /session)

/** Сессия кончилась: сюда консоль ведёт после 401. Память браузера остаётся как есть. */
export const ENDED = "ended";

export const loginShown = (search = location.search) => new URLSearchParams(search).has("login");
export const endedShown = (search = location.search) => new URLSearchParams(search).get("login") === ENDED;

function urlOf(login: string | null): URL {
  const url = new URL(location.href);
  if (login === null) url.searchParams.delete("login");
  else url.searchParams.set("login", login);
  url.hash = "";
  return url;
}
/** Окно входа: «Выйти» ведёт сюда, конец сессии — в ENDED. */
export const loginUrl = (state: typeof ENDED | "" = "") => urlOf(state).href;
/** Вход удался: консоль. replace — «Назад» не вернёт окно с паролем в поле. */
export function openConsole() {
  location.replace(urlOf(null));
}
