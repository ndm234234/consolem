/* Тестовая страница раздела «Очередь задач» (набор agents). Список конвейеров — listUnits через мост, имя — navigate,
   «Запустить» — runUnitAction: команду подтверждает consolem. Своих запросов страница не делает. */
(() => {
  const TEXT = {
    ru: { list: "Конвейеры", none: "Конвейеров нет.", start: "Запустить", done: "Сервер принял команду.", no: "Консоль не выполнила команду. Код: {code}.", noHost: "Страница не знает адрес консоли." },
    en: { list: "Pipelines", none: "There are no pipelines.", start: "Start", done: "The server accepted the command.", no: "The console did not run the command. Code: {code}.", noHost: "The page does not know the console address." },
  };
  const $ = (id) => document.getElementById(id);
  const paintTheme = (t) => {
    document.documentElement.dataset.theme = t.mode;
    Object.entries(t.tokens).forEach(([k, v]) => document.documentElement.style.setProperty(k, v));
  };
  const button = (text, fn) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.addEventListener("click", fn);
    return b;
  };
  SetupBridge.connect({ onTheme: paintTheme }).then(async (s) => {
    const T = TEXT[s.init.lang] || TEXT.ru;
    const say = (t) => { $("msg").textContent = t; $("msg").hidden = !t; };
    const result = (r) => say(r.ok ? T.done : T.no.replace("{code}", r.problem.code));
    document.documentElement.lang = s.init.lang;
    paintTheme(s.theme);
    const r = await s.call("listUnits", { params: { kind: "agent.pipeline" } });
    if (!r.ok) return result(r);
    $("status").textContent = r.body.items.length ? T.list : T.none;
    r.body.items.forEach((u) => {
      const li = document.createElement("li");
      li.dataset.uid = u.uid;
      li.append(button(u.name, () => s.navigate(u.uid)), button(T.start, async () => result(await s.call("runUnitAction", { params: { uid: u.uid, action: "start" }, body: { params: {} } }))));
      $("rows").append(li);
    });
  }).catch(() => { $("status").textContent = TEXT.ru.noHost; });
})();
