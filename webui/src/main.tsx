import { prepareLearning, type Refusal } from "./core/learn/isolate"; // первым: отделяет учебное хранилище
import { ConsoleQueryClient } from "./core/api/queryClient";
import { learning } from "./core/learn/mode";
import { dropLeft, dropOld } from "./core/personal";
import { embedded, loadPlace, type PlaceProblem } from "./core/place/place";
import { loadServer } from "./core/place/server";
import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import "../../css/app.css";
import "../../assets/one-psim/bridge.css";
import "./rtl.css";
import "./shell/login/boot.css";
import { loginShown } from "./shell/login/state";
import { theme } from "./ui/theme";

// Чтение свежее, пока поток не скажет иного; повторяет только запуск бэкенда (core/api/request.ts).
// Консоль и сервер живут в одной сети без интернета: «нет сети» от браузера запросов не держит
const queryClient = new ConsoleQueryClient({
  defaultOptions: {
    queries: { staleTime: Infinity, retry: false, refetchOnWindowFocus: false, networkMode: "always" },
    mutations: { networkMode: "always" },
  },
});
window.appReady = true; // assets/load-guard.js: модули загрузились
theme.restore();
dropOld();
const root = document.getElementById("root");
if (!root) throw new Error("Нет #root в index.html");
// Учебный режим места не читает: показ идёт на встроенном сервере и к серверу места не обращается.
// Иначе — настройка места (config.json), затем учебные данные, если они включены
async function start(): Promise<{ problem: PlaceProblem | null; refusal: Refusal | null }> {
  if (learning) return { problem: null, refusal: await prepareLearning() };
  const problem = await loadPlace();
  if (problem) return { problem, refusal: null };
  dropLeft();
  if (embedded() && !(await loadServer())) return { problem: { why: "server", detail: "" }, refusal: null };
  return { problem: null, refusal: null };
}
const draw = (page: ReactNode) => {
  createRoot(root).render(<StrictMode>{page}</StrictMode>);
};
// «Назад» вернул страницу из памяти браузера, как её оставили: пароль в окне входа, консоль без сессии. Читаем заново
addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});
// Две страницы — два куска кода: до входа экраны консоли не нужны, после него не нужно окно входа
async function openLogin() {
  const { LoginApp } = await import("./shell/login/LoginApp");
  // Сервер — после кода окна: они не делят сеть, окно на экране раньше
  draw(<LoginApp queryClient={queryClient} started={start().then((s) => s.problem)} />);
}
async function openConsole() {
  const [{ App }, { problem, refusal }] = await Promise.all([import("./shell/App"), start()]);
  draw(<App queryClient={queryClient} problem={problem} refusal={refusal} />);
}
(loginShown() ? openLogin() : openConsole()).catch(() => {
  // Код страницы не загрузился (сбой, обновление консоли): то же сообщение, что и без модулей (assets/load-guard.js)
  window.appReady = false;
  // До конца загрузки страницы сообщение покажет её собственное событие load: второе здесь дало бы два сообщения
  if (document.readyState === "complete") dispatchEvent(new Event("load"));
});
