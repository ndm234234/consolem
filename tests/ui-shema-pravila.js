/* Сценарии интерфейса: схема хода правила (из прототипа 161) — «Список / Схема» в карточке правила по событию, по
   расписанию и вручную, метка черновика, пустое правило, переход от узла к строке списка, разбор запуска, пробный
   запуск, просмотр шаблона в мастере. На странице без схемы сценарий сообщает, что её нет, и заканчивает.
   Запуск — tools/check_ui.py. */
with (appScope) {
UiCheck(async ({ ok, until }) => {
  let has = false;
  try { has = typeof rsRuleHtml === "function"; } catch (e) { has = false; }
  if (!has) { ok(true, "на этой странице нет схемы хода правила — проверять нечего"); return; }
  const rid = (n) => `700000${n}-0000-4000-8000-000000000000`;
  const q = (s) => document.querySelector(s), all = (s) => [...document.querySelectorAll(s)];
  const seg = (root, label) => all(`${root} .rch-seg button`).find((b) => b.textContent.trim() === label);
  const nodes = () => all("#main .rch .rch-node").map((n) => n.textContent.trim());
  const open = async (n) => { ruleOpen(rid(n), true); ruleTabPick("cfg"); return until(() => curRule()?.id === rid(n) && q("#main .rch-bar")); };
  setApp("rules");

  // ── По событию ──
  ok(await open("01"), "карточка правила по событию: над пунктами стоит «Список / Схема»");
  ok(!q("#main .rch") && !!q('#main [data-rs="then:0"]'), "сначала открыт список");
  seg("#main", "Схема").click();
  ok(!!q("#main .rch") && !q('#main [data-rs="then:0"]') && seg("#main", "Схема").getAttribute("aria-pressed") === "true", "«Схема» заменяет список");
  const r = curRule(), txt = q("#main .rch").textContent;
  ok(r.when.every((t) => txt.includes(triggerLabel(t))) && r.cond.every((c) => txt.includes(condLabel(c))), "на схеме — все события и условия теми же словами, что в списке");
  ok(r.then.filter((a) => !a.ctl).every((a) => txt.includes(actionLabel(a, { r }))) && txt.includes(ctlKind(r.then[2]).text(r.then[2])), "на схеме — все действия и ожидание");
  const exits = all("#main .rch-exits .rch-badge").map((b) => b.textContent);
  ok(ctlBranches(r.then[2]).every(([, l]) => exits.includes(l)), "у ожидания события — обе ветки: " + exits.join(", "));
  ok(nodes().some((t) => t.startsWith("3Б.2")), "шаги ветки — с номерами списка");

  // ── Узел → строка списка ──
  all("#main .rch .rch-node").find((n) => n.textContent.trim().startsWith("3Б.2")).click();
  ok(!q("#main .rch") && await until(() => q('#main [data-rs="then:2.no.1"]')?.classList.contains("acc-flash")), "щелчок по узлу открывает его строку в списке и подсвечивает её");
  const at = q('#main [data-rs="then:2.no.1"]').getBoundingClientRect();
  ok(at.top >= 0 && at.top < innerHeight, "эта строка сразу на экране: искать её прокруткой не нужно");
  ok(q('#main [data-rs="then:2.no.1"]').contains(document.activeElement), "фокус — в этой строке");
  ok(all("#main [data-rs]").length >= r.when.length + r.cond.length + ruleItems(r).length, "у каждого пункта списка есть адрес для перехода");

  // ── Черновик ──
  seg("#main", "Схема").click();
  ok(!q("#main .rch-tag"), "без черновика меток нет");
  ruleEdit((x) => { x.then[1].pulse_ms = 900; });
  ok(await until(() => all("#main .rch-node").some((n) => n.textContent.includes("900") && n.querySelector(".rch-tag"))), "неприменённая правка видна на схеме с меткой «изменено»");
  ok(all("#main .rch-tag").length === 1, "метка — только у изменённого пункта");
  ruleEdit((x) => { x.whenAny = !x.whenAny; });
  ok(await until(() => q("#main .rch-head .rch-tag")), "«Все / Любое из событий» изменили — метка у рамки событий");
  location.hash = `rule=${rid("05")}&tab=runs`;
  ok(await until(() => /не применен/i.test(q("#confirm.open, .confirm.open")?.textContent || "")) && curRule().id === rid("01") && ruleTab === "cfg", "ссылка на другое правило при черновике: вопрос, а вкладка открытого правила — прежняя");
  q(".confirm.open .btn:not(.pri)").click();
  ruleEdit((x) => { x.then.splice(1, 0, { ctl: "abort" }); });
  ok(await until(() => all("#main .rch-node.off").length >= 2), "действия после «Прервать выполнение» — бледные");
  ruleEdit((x) => { x.when = []; x.cond = []; x.then = []; });
  ok(await until(() => all("#main .rch-node.bad").length === 2), "правило без событий и действий — схема называет, чего нет");
  ruleRestore(); paint();
  ok(await until(() => nodes().some((t) => t.startsWith("3Б.2")) && !q("#main .rch-tag")), "сброс черновика возвращает прежнюю схему");

  // ── По расписанию и вручную, эскалация, отказ ──
  await open("06");
  ok(nodes()[0] === `${i18n("По расписанию")}: ${ruleSchedText(curRule().sched)}`, "правило по расписанию начинается с расписания: " + nodes()[0]);
  await open("05");
  ok(nodes()[0].startsWith("Вручную") && !!q("#main .rch .rch-link"), "ручное правило начинается с кнопки; у «Запустить правило» — ссылка на то правило");
  q("#main .rch .rch-link").click();
  ok(await until(() => curRule()?.id === rid("07")) && q("#main .rch").textContent.includes("«Открыть шлагбаум»"), "ссылка открывает запускаемое правило, а в нём сказано, кто его запускает");
  await open("02");
  const esc = curRule().then.find((a) => a.ctl === "escalate");
  ok(all("#main .rch-box .rch-node").length === esc.levels.length, "эскалация — рамка с узлом на каждый уровень");
  await open("03");
  ok(all("#main .rch-node.bad").length === 1, "шаг с удалённым устройством — с красной рамкой");

  // ── Разбор запуска ──
  ruleTabPick("runs");
  const part = ruleFires[rid("03")].find((f) => f.res === "part");
  ruleTraceOpen.add(ruleTraceKey(curRule(), part)); paint();
  ok(!q("#main .rch-run"), "разбор запуска сначала открыт списком");
  seg("#main", "Схема").click();
  ok(await until(() => q("#main .rch-run .rch-node.fail") && q("#main .rch-run .rch-node.ok")), "схема запуска: выполненные шаги и отказ");
  ok(all("#main .rch-run .rch-exits > li.skip").length >= 1, "ветка, по которой правило не пошло, — «Пропущена»");
  seg("#main", "Список").click();

  // ── Запись журнала важнее нынешнего правила ──
  const step = (ai, label, o = {}) => ({ ai, label, ref: "", st: "ok", why: "", note: "", depth: 0, ...o });
  const rec = { ev: [], checks: [], by: "manual", t: "", steps: [step("0", "Вопрос", { ctl: true }), step("0.yes.0", "Запустить правило «X»"), step("", "Шаг правила X"),
    step("0.no", `ветка «${i18n("если отклонил")}»: пропущена`, { ctl: true, skip: true, st: "skip" }), step("1", "Письмо")] };
  const tree = rsFireSteps({ then: [{ ctl: "waitev", yes: [], no: [] }] }, rec), yes = tree[0].exits.find((e) => e.b === "yes");
  ok(tree.length === 2 && yes.list.length === 2 && yes.list[1].list[0].text === "Шаг правила X", "шаги запущенного правила — в той ветке, где его запустили, а не в общем ряду");
  ok(yes.label === i18n("если подтвердил"), "подпись ветки — из записи, хотя шаг правила с тех пор другой: " + yes.label);

  // ── Пробный запуск ──
  await open("01");
  ruleCheckOpen(); ruleCheckRun();
  ok(await until(() => seg("#bmodal", "Схема")), "пробный запуск: в окне результата — тот же переключатель");
  seg("#bmodal", "Схема").click();
  ok(!!q("#bmodal .rch-run") && q("#bmodal").classList.contains("open"), "пробный запуск показан схемой, окно не закрылось");
  ok(q("#bmodal").contains(document.activeElement), "фокус остался в окне, на переключателе");
  closeBulkModal();

  // ── Мастер ──
  ruleNewOpen(); ruleNewGo(1);
  ok(/Правило пустое/.test(q("#bmodal .rch-prev")?.textContent || ""), "«С нуля»: просмотр говорит, что правило пустое");
  ruleNewSet("tpl", "mrec");
  ok(all("#bmodal .rch-prev .rch-node").length >= 2 && !q("#bmodal .rch-prev button.rch-node") && !q("#bmodal .rch-prev .bad"), "шаблон показан схемой: без переходов и без ошибок незаполненных полей");
});
}
