/* Сценарии интерфейса: тупики прохода за человека 2026-12-10 после переноса прототипа 149 (раздел trig, группа g3).
   1) Автоимя правила с несколькими событиями — группа и число событий, а не обрезанная область первого события
      («весь домен «Домен 1» (32 тома): Архив: ош… +9»).
   2) «Сервер: не проверено» о многих устройствах — число, первые три имени и «Показать все», а не абзац на 15 имён.
   3) Проход 2026-12-15 (схема хода правила): правило с удалённым устройством можно проверить пробным запуском, причина
      «Сервер: отказано» — словами, мастер говорит, что новое правило сразу начнёт работать.
   Запуск: python3 tools/check_ui.py tests/ui-tupiki-pravil.js */
with (appScope) {
UiCheck(async ({ ok, until }) => {
  if (typeof ruleSrvParts !== "function") { ok(true, "на этой странице нет короткой причины «не проверено»: проверять нечего"); return; }
  goApp("rules");
  ruleNewOpen(); rnw.tpl = ""; ruleNewCreate();
  const where = "domain:" + domains[0].id;
  const kinds = ["volume.error", "volume.ok", "silent", "device.lost", "server.down", "license.lost"].map((k) => TRIGGER_KINDS.find((x) => x.kind === k));
  const mo = TRIGGER_KINDS.find((x) => x.kind === "motion");
  ruleEdit((x) => { x.start = "event"; x.when = [{ sub: mo.sub, kind: mo.kind, ref: where, match: {} }]; x.then = [ruleNewAct(ACT_ADD, null, x)]; });
  paint();
  const one = curRule().name;
  ok(one.includes(": движение →"), "одно событие — имя как раньше, по области и событию: " + one);
  ruleEdit((x) => { x.when = kinds.map((k) => ({ sub: k.sub, kind: k.kind, ref: where, match: {} })); x.whenAny = true; });
  paint();
  const name = curRule().name;
  ok(name.startsWith(i18n(TRIG_HEALTH) + " (6) →"), "события одной группы — имя по группе и числу: " + name);
  ok(!name.includes("Домен") && !/\+\d/.test(name), "в имени нет области и «+N»: " + name);
  ruleEdit((x) => { x.when.push({ sub: mo.sub, kind: mo.kind, ref: where, match: {} }); });
  paint();
  ok(curRule().name.startsWith("7 событий →"), "события разных групп — число событий: " + curRule().name);
  ruleEdit((x) => { x.when[0].ref = ""; });
  paint();
  ok(curRule().name.startsWith("7 событий →"), "у первого события нет устройства — имя всё равно по событиям: " + curRule().name);
  ruleRestore(); paint();
  // Причина «не проверено» в виде встроенного сервера: «имя»: …; больше трёх — коротко, полный список раскрывается
  const dn = (i) => `«${i === 2 ? "Вход: улица" : i === 3 ? "Север; ворота" : "Камера " + i}»: нет связи, что умеет устройство, не проверено`;
  const rs = (n) => Array.from({ length: n }, (_, i) => dn(i + 1)).join("; ");
  const box = document.createElement("div");
  const show = (st, id) => { box.innerHTML = ruleSrvStatusHtml({ id: id || "r-t", status: st }); return box; };
  ruleSrvOpenSet("");
  show({ state: "unchecked", reason: rs(15) });
  const p = box.querySelector("[data-rule-status]").textContent;
  ok(/15 устройств без связи: «Камера 1», «Вход: улица», «Север; ворота» и ещё 12\./.test(p), "коротко, имена с «: » и «; » целые: " + p);
  const btn = box.querySelector("button[aria-expanded]"), sec = box.querySelector(".cs-sec");
  ok(btn && btn.textContent === "Показать все" && sec.classList.contains("closed") && sec.firstElementChild.inert && sec.textContent.includes("«Камера 15»"), "список скрыт, кнопка «Показать все»");
  document.body.append(box); btn.click(); box.remove();   // щелчок идёт через data-on-click, как у человека
  ok(!sec.classList.contains("closed") && btn.textContent === "Свернуть" && btn.getAttribute("aria-expanded") === "true", "«Показать все» раскрывает список без перерисовки");
  show({ state: "unchecked", reason: rs(15) }, "r-other");
  ok(box.querySelector(".cs-sec").classList.contains("closed"), "у другого правила список закрыт");
  ruleSrvOpenSet("");
  show({ state: "unchecked", reason: rs(3) });
  ok(!box.querySelector("button") && box.textContent.includes("«Север; ворота»: нет связи"), "три устройства — причина как есть");
  show({ state: "unchecked", reason: rs(4) });
  ok(/4 устройства без связи: .* и ещё 1\./.test(box.textContent), "четыре устройства — коротко: " + box.querySelector("p").textContent);
  const unfit = Array.from({ length: 5 }, (_, i) => `«Камера ${i + 1}»: нет пресета 5, предел 3`).join("; ");
  show({ state: "unfit", reason: unfit });
  ok(box.textContent.includes("«Камера 5»: нет пресета 5") && !box.querySelector("button"), "«не годится» — причина как есть, со словами о том, что исправить");
  show({ state: "unchecked", reason: "нет связи с сервером; лицензия истекла; повторите позже; обратитесь к администратору" });
  ok(box.textContent.includes("повторите позже; обратитесь") && !box.querySelector("button"), "причина другого сервера, не по устройствам, — как есть");
  ok(rulePl(21, "{n} устройство|{n} устройства|{n} устройств") === "21 устройство", "русский: 21 устройство");
  // ── Проход 2026-12-15 ──
  let fresh = false;
  try { fresh = typeof ruleSrvCodeText === "function"; } catch (e) { fresh = false; }
  if (!fresh) return;
  const q = (s) => document.querySelector(s), bad = rules.find((r) => ruleBroken(r).length && !ruleProblem(r));
  ruleOpen(bad.id, true); ruleTabPick("cfg");
  await until(() => curRule()?.id === bad.id && q('#main [data-fk="check"]'));
  ok(!q('#main [data-fk="check"]').disabled && q('#main [data-fk="run"]').disabled, "удалённое устройство: «Пробный запуск» доступен, «Запустить сейчас» — нет");
  ok(/«Пробный запуск» покажет, какие шаги не выполнятся/.test(q("#main .nt.err").textContent), "плашка ошибки говорит, что можно сделать");
  const line = q('#main [data-rule-status="refused"]').textContent;
  ok(!/[a-z]\.[a-z]/i.test(line) && /Правило не запускается, пока ошибка не исправлена/.test(line), "причина отказа сервера — словами, без кода: " + line);
  q('#main [data-fk="check"]').click();
  ok(/Шаги с ними не выполнятся/.test(q("#bmodal").textContent), "окно пробного запуска предупреждает об удалённом устройстве");
  q('#bmodal [data-needs="testRule"]').click();
  ok(await until(() => /устройство удалено/.test(q("#bmodal").textContent)), "результат: шаг с удалённым устройством не выполнился бы, причина названа");
  closeBulkModal();
  ruleEdit((x) => { x.when = []; });
  ok(await until(() => q('#main [data-fk="check"]').disabled) && /когда ошибка исправлена/.test(q("#main .nt.err").textContent), "в правиле нет события: «Пробный запуск» закрыт, причина видна без наведения");
  ruleRestore(); paint();
  box.innerHTML = ruleSrvStatusHtml({ ...ruleClone(rules.find((r) => !ruleIssues(r).length)), status: { state: "refused", reason: "rule.unknownCode" } });
  ok(/Код причины: rule\.unknownCode/.test(box.textContent), "код, для которого нет слов, не пропадает");
  ruleNewOpen(); rnw.tpl = "mrec"; ruleNewGo(1);
  ok(/сразу начнёт работать/.test(q("#bmodal").textContent) && !/создаёт правило выключенным/.test(q("#bmodal").textContent), "мастер говорит, что правило сразу начнёт работать");
  ruleNewCreate();
  ok(curRule()._new && curRule().on, "новое правило — в состоянии «Работает», как сказано");
  ruleRestore(); paint();
});
}
