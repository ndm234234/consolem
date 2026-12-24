/* Консоль не загрузилась — сообщение вместо пустой страницы. Ядро — ES-модули с одним общим циклом: нет файла или в нём
   нет имени, которое берёт другой файл (первые минуты после push браузер смешивает старые и новые файлы), — браузер не
   выполняет ни один из них. Сам пуск (js/start.js) тогда молчит, поэтому это обычный скрипт, вне модулей.
   Модули выполняются до события load: к нему пуск уже поставил window.appReady, а отказ учебного показа нарисован. */
// Язык надписи «Консоль загружается…» (webui/index.html): словаря ещё нет. Дальше язык ведёт webui/src/core/i18n
try {
  if ((new URLSearchParams(location.search).get("lang") ?? localStorage.getItem("consolem.lang")) === "en") document.documentElement.lang = "en";
} catch { /* хранилище закрыто — русский */ }
// Окно входа (?login): каркас консоли (webui/index.html, .boot) на его месте не нужен. Стиль — у самого окна
if (new URLSearchParams(location.search).has("login")) document.documentElement.dataset.page = "login";
addEventListener("load", () => {
  if (window.appReady || document.getElementById("learnRefused")) return;
  // Событие уже послала сама консоль (webui/src/main.tsx): Firefox успевает и до своего load. Сообщение одно
  if (document.getElementById("loadFailed")) return;
  document.querySelector(".boot")?.remove();
  const box = document.createElement("div"), text = document.createElement("p"), btn = document.createElement("button");
  box.id = "loadFailed";
  box.setAttribute("role", "alert");
  // Поверх каркаса страницы: он пуст и не отвечает
  box.style.cssText = "position:fixed;top:72px;left:50%;transform:translateX(-50%);z-index:100005;box-sizing:border-box;width:min(520px,calc(100% - 32px));padding:16px 24px;border:1px solid var(--ln,#2d3743);border-radius:8px;background:var(--p,#1a2129);color:var(--tx,#e4e9ef)";
  text.style.margin = "0 0 12px";
  const disk = location.protocol === "file:";
  text.textContent = disk
    ? "Консоль не работает, если открыть файл с диска. Запустите serve.bat (Windows) или serve.sh (Linux, macOS)."
    : "Консоль не загрузилась. Обновите страницу. Если сообщение появилось снова, подождите 10 минут и повторите.";
  btn.type = "button";
  btn.className = "btn s";
  btn.textContent = "Обновить страницу";
  btn.addEventListener("click", () => location.reload());
  box.append(text);
  if (!disk) box.append(btn);
  document.body.append(box);
});
