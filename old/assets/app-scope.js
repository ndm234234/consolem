/* Мост имён набора (docs/esm-plan.md, решение Э3, шаг 4) — для кода вне набора: сценарии tests/ui-*.js и их обвязка,
   обучение assets/tour-demos.js, выражения инструментов на CDP (tools/page_eval.mjs). Такой код пишет
   «with (appScope) { … }» или «appScope.имя». В ES-модулях имена набора не глобальные: мост — единственный путь к ним.
   - Чтение имени набора — живое значение.
   - Запись «x = v» — через сеттер владельца xSet(v) (решение Э2), подмена функции «toast = f» — через toastSet (Э6).
     Сеттера нет (const, function, let без сеттера) — ошибка с текстом, а не молчание.
   - Имени нет на странице (тег карточки убран) — «typeof x» даёт "undefined", как без моста.
   Откуда мост берёт имена: пространства имён тегов script[type=module] — import() того же адреса даёт тот же экземпляр
   модуля; без eval, поэтому и под CSP «script-src 'self'» (стенд WebUI). Модуль отдаёт мосту то, что экспортирует: блок
   связей файла (tools/esm_imports.py) экспортирует все имена верхнего уровня. Страница без модулей: мост пуст, «with»
   пропускает имена в глобальную область, appScope.имя — свойство window (режим обычных скриптов ушёл на шаге 6).
   Готовность: DOMContentLoaded и пространства имён модулей. Модули выполняются отложенно, после обычных скриптов,
   поэтому до готовности имени набора через мост нет.
   appWait() — ожидание приложения, одно для обвязки, обучения и инструментов, при обычных скриптах и при модулях:
   готовность моста, затем window.appReady (js/start.js). */
(() => {
  if (window.appScope) return;
  const ID = /^[A-Za-z_$][\w$]*$/;
  let ready = false, spaces = null;
  const known = new Map();
  // Владелец имени: пространство модуля или null — имя не набора (или имени нет на странице: тег карточки убран)
  function owner(n) {
    if (typeof n !== "string" || !ID.test(n)) return null;
    if (known.has(n)) return known.get(n);
    const o = (spaces && spaces.find((ns) => n in ns)) || null;
    if (ready) known.set(n, o);
    return o;
  }
  // Пустой мост (страница без модулей): «with» пропускает имена в глобальную область, appScope.имя — свойство window
  const empty = () => !spaces;
  const emptyGet = (n) => window[n];
  const value = (o, n) => o[n];
  const scope = new Proxy(Object.create(null), {
    has: (_, n) => !!owner(n),
    get: (_, n) => {
      if (typeof n === "string" && empty()) return emptyGet(n);
      const o = owner(n);
      return o ? value(o, n) : undefined;
    },
    set: (_, n, v) => {
      if (empty()) {
        const f = emptyGet(n + "Set");
        if (typeof f !== "function") throw new Error(`мост appScope: запись в «${String(n)}» — нет сеттера ${String(n)}Set`);
        f(v);
        return true;
      }
      if (!owner(n)) throw new Error(`мост appScope: «${String(n)}» — не имя набора, писать через мост нечего`);
      const s = owner(n + "Set"), f = s && value(s, n + "Set");
      if (typeof f !== "function")
        throw new Error(`мост appScope: запись в «${n}» — у имени набора нет сеттера ${n}Set. В ES-модуле его не переписать: ` +
          "запись — в let или var через сеттер владельца рядом с объявлением, подмена функции — let с сеттером (docs/esm-plan.md, Э2 и Э6)");
      f(v);
      return true;
    },
    deleteProperty: (_, n) => {
      throw new Error(`мост appScope: имя набора «${String(n)}» не удаляют`);
    },
    defineProperty: (_, n) => {
      throw new Error(`мост appScope: «${String(n)}» не объявляют через мост`);
    },
  });
  const dom = new Promise((r) => (document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", () => r(), { once: true }) : r()));
  const scopeReady = dom
    .then(() => {
      const mods = [...document.querySelectorAll('script[type="module"][src]')];
      return mods.length ? Promise.all(mods.map((s) => import(s.src))).then((l) => { spaces = l; }) : null;
    })
    .then(() => { ready = true; });
  window.appScope = scope;
  window.appWait = () =>
    scopeReady.then(() => window.appReady || Promise.reject(new Error("страница не поставила window.appReady: пуск (js/start.js) не выполнился")));
})();
