/* Тесты API: вход в домены и выход (контракт 0.100.0, механизм).
   GET /signin — что умеет вход; POST /signin/probe — отвечают ли домены до входа; POST /signin — одна пара логин и пароль
   во все домены, ответ каждого домена в его пункте; POST /signin/{attemptId}/steps — шаги домена (другой логин и пароль,
   код 2FA, новый пароль, второй человек); DELETE /session — выход из всех доменов. Пути входа — без сессии.
   Ответы доменов на стенде задаёт таблица доменов встроенного сервера (api/server.js, SIGNIN_STAND): такие проверки идут
   только на нём (env.builtin). На внешнем бэкенде тесты проверяют форму ответа и отказы запроса; выход — только на стенде:
   там он не закрывает сессию прогона. */
(() => {
  ApiTest.fileLayer("mechanism");
  const { test, makeEnv, assert } = ApiTest;
  // Домены стенда (SIGNIN_STAND)
  const HQ = "10.0.11.30", WH = "10.0.11.34", KZN = "kzn.vms.local", SPB = "10.20.4.11:20109", EKB = "ekb-vms01.corp.local", NSK = "10.40.0.7";
  const MSK = "10.0.21.5", TULA = "tula-vms.corp.local", RND = "10.60.1.12", DMZ = "10.99.0.1";
  const signIn = (env, login, password, addresses, extra) =>
    env.call("POST", "/signin", Object.assign({ login, password, domains: addresses.map((address) => ({ address })) }, extra || {}));
  const step = (env, id, body) => env.call("POST", `/signin/${id}/steps`, body);
  const outcomes = (res) => res.body.domains.map((d) => d.outcome);
  const field = (res, code, name, reason, msg) => {
    assert.status(res, 422, code, msg);
    assert.eq(res.body.field, name, `${msg}: поле`);
    if (reason) assert.eq((res.body.params || {}).reason, reason, `${msg}: причина`);
  };
  const myLogin = async (env) => (await env.ok("GET", "/me")).login;

  test("Вход (0.100.0): GET /signin — что умеет вход, по схеме", async () => {
    const env = await makeEnv();
    const info = await env.ok("GET", "/signin");
    assert.ok(Number.isInteger(info.domainsMax) && info.domainsMax >= 1, "domainsMax — целое от 1");
    assert.ok(Number.isInteger(info.attemptSec) && info.attemptSec >= 1, "attemptSec — целое от 1");
    assert.eq([typeof info.rememberMe, typeof info.probe], ["boolean", "boolean"], "rememberMe и probe");
  }, { needs: ["getSignIn"] });

  test("Вход (0.100.0): отказы запроса — адрес повторяется, доменов больше domainsMax, «Запомнить меня» без политики", async () => {
    const env = await makeEnv();
    const info = await env.ok("GET", "/signin");
    const login = await myLogin(env);
    // Сначала число адресов (limit), потом повторы (duplicate): при domainsMax 1 два адреса — уже limit (0.108.0)
    if (info.domainsMax >= 2) field(await signIn(env, login, "x", [KZN, KZN.toUpperCase()]), "VALIDATION_FAILED", "domains/1/address", "duplicate", "повтор адреса без учёта регистра");
    const many = Array.from({ length: info.domainsMax + 1 }, (_, i) => `10.250.${Math.floor(i / 250)}.${(i % 250) + 1}`);
    const over = await signIn(env, login, "x", many);
    field(over, "VALIDATION_FAILED", "domains", "limit", "доменов больше domainsMax");
    assert.eq(over.body.params.max, info.domainsMax, "params.max — domainsMax");
    assert.status(await signIn(env, login, "x", []), 422, "VALIDATION_FAILED", "пустой список доменов");
    assert.status(await env.call("POST", "/signin", { login, domains: [{ address: HQ }] }), 422, "VALIDATION_FAILED", "без пароля");
    if (env.builtin && info.rememberMe && ApiTest.can("patchAccessPolicy")) {
      assert.status(await env.call("PATCH", "/access/policy", { rememberMe: false }, { "If-Match": await env.etag("/access/policy") }), 200, undefined, "политика без «Запомнить меня»");
      assert.eq((await env.ok("GET", "/signin")).rememberMe, false, "GET /signin видит политику");
      field(await signIn(env, login, "x", [HQ], { remember: true }), "NOT_SUPPORTED", "remember", null, "remember без политики");
    }
  }, { needs: ["getSignIn", "signIn"] });

  test("Вход (0.100.0): одна пара — ответ каждого домена в его пункте, в порядке запроса; имя — только после пароля; журнал без пароля", async () => {
    const env = await makeEnv();
    if (!env.builtin) return;
    const login = await myLogin(env);
    const res = await signIn(env, login, "Secret-17", [HQ, WH, KZN, SPB, EKB, NSK]);
    assert.status(res, 200, undefined, "POST /signin");
    assert.eq(res.body.domains.map((d) => d.address), [HQ, WH, KZN, SPB, EKB, NSK], "порядок запроса");
    assert.eq(outcomes(res), ["done", "done", "wrong", "noAnswer", "locked", "schedule"], "ответы доменов");
    const [hq, wh, kzn, spb, ekb, nsk] = res.body.domains;
    assert.eq([hq.name, wh.name, kzn.name, spb.name], ["Центральный офис", "Склад Подольск", undefined, undefined], "имя — только у вошедших");
    // domainId — объект домена системы; у стенда с одним доменом его есть только у первого адреса
    const units = (await env.ok("GET", "/units?kind=domain")).items.map((u) => u.uid);
    assert.ok(units.includes(hq.domainId), "domainId — объект домена");
    if (units.length > 1) assert.ok(units.includes(wh.domainId) && wh.domainId !== hq.domainId, "у второго домена — свой domainId");
    else assert.eq(wh.domainId, undefined, "объекта домена нет — нет и domainId");
    assert.ok(Date.parse(ekb.lockedUntil) > env.now, "lockedUntil — в будущем");
    assert.ok(Date.parse(nsk.opensAt) > env.now && Date.parse(nsk.opensAt) <= env.now + 864e5, "opensAt — в ближайшие сутки");
    assert.eq(nsk.name, "Новосибирск — стоянка грузовиков", "у schedule пароль верный — имя есть");
    assert.eq([res.body.session, res.body.remembered], [true, false], "сессия есть, cookie не постоянная");
    assert.ok(Date.parse(res.body.expiresAt) > env.now, "попытка жива");
    const j = await env.ok("GET", "/journal?category=audit&kind=login,login.fail");
    const mine = j.items.filter((e) => e.fields && [HQ, WH, KZN, SPB, EKB, NSK].includes(e.fields.address));
    assert.eq(mine.filter((e) => e.kind === "login").length, 2, "login — по одному на вошедший домен");
    assert.eq(mine.filter((e) => e.kind === "login.fail").length, 4, "login.fail — по одному на отказ");
    assert.ok(!JSON.stringify(j).includes("Secret-17"), "пароля нет в журнале");
    const all = await signIn(env, login, "wrong-pass", [HQ, WH]);
    assert.eq([outcomes(all), all.body.session], [["wrong", "wrong"], false], "неверный пароль — wrong везде, сессии нет");
    const nobody = await signIn(env, "no-such-user-17", "Secret-17", [HQ]);
    assert.eq(outcomes(nobody), ["wrong"], "неизвестный логин — как неверный пароль");
    assert.eq([outcomes(await signIn(env, login, "Secret-17", [DMZ]))[0], (await signIn(env, login, "Secret-17", [DMZ])).body.domains[0].reason], ["refused", "address"], "адрес вне списка бэкенда");
    assert.eq(outcomes(await signIn(env, login, "Secret-17", ["vms.office.invalid"])), ["noAnswer"], "адрес на .invalid не отвечает");
  }, { needs: ["signIn", "listJournal", "listUnits", "feature:journalSearch"] });

  test("Вход (0.100.0): неверный пароль считает попытки — attemptsLeft, на lockAfterFails блокировка; верный пароль сбрасывает счёт", async () => {
    const env = await makeEnv();
    if (!env.builtin) return;
    const login = await myLogin(env);
    assert.status(await env.call("PATCH", "/access/policy", { lockAfterFails: 3, lockMinutes: 10 }, { "If-Match": await env.etag("/access/policy") }), 200, undefined, "политика: 3 попытки");
    const a1 = await signIn(env, login, "wrong-1", [HQ, WH]);
    assert.eq(a1.body.domains.map((d) => [d.outcome, d.attemptsLeft, d.lockMinutes]), [["wrong", 2, 10], ["wrong", 2, 10]], "запрос — одна попытка на все домены; lockMinutes — из политики");
    await signIn(env, login, "Secret-17", [HQ]);
    const a2 = await signIn(env, login, "wrong-2", [HQ]);
    assert.eq(a2.body.domains[0].attemptsLeft, 2, "верный пароль сбросил счёт");
    await signIn(env, login, "wrong-3", [HQ]);
    const a4 = await signIn(env, login, "wrong-4", [HQ]);
    assert.eq(outcomes(a4), ["locked"], "третья неудача подряд — блокировка");
    assert.ok(Math.abs(Date.parse(a4.body.domains[0].lockedUntil) - (env.now + 10 * 60000)) < 5000, "срок — lockMinutes");
    assert.eq(outcomes(await signIn(env, login, "Secret-17", [HQ])), ["locked"], "заблокированный и с верным паролем — locked");
    const users = await env.pages("/access/users");
    assert.ok(Date.parse(users.find((u) => u.login === login).lockedUntil) > env.now, "блокировка — у пользователя в правах");
  }, { needs: ["signIn", "patchAccessPolicy", "listAccessUsers"] });

  test("Вход (0.100.0): шаги — код 2FA, новый пароль, второй человек, другой логин и пароль; отказы шага", async () => {
    const env = await makeEnv();
    if (!env.builtin) return;
    const login = await myLogin(env);
    const res = await signIn(env, login, "Secret-17", [MSK, TULA, RND, KZN]);
    assert.eq(outcomes(res), ["code", "expired", "confirm", "wrong"], "домены ждут шаги");
    assert.eq([res.body.domains[1].reason, res.body.session], ["age", false], "срок пароля; пока никто не вошёл — сессии нет");
    assert.eq(res.body.domains.slice(0, 3).map((d) => !!d.name), [true, true, true], "после верного пароля имя есть");
    const rules = res.body.domains[1].passwordPolicy;
    assert.ok(rules && Number.isInteger(rules.minLength) && typeof rules.letter === "boolean", "у expired — правила нового пароля");
    assert.eq([res.body.domains[0].passwordPolicy, res.body.domains[2].passwordPolicy], [undefined, undefined], "у других — нет");
    const id = res.body.id;
    // Отказы шага
    field(await step(env, id, { kind: "code", addresses: [HQ], code: "123456" }), "VALIDATION_FAILED", "addresses/0", "unknown", "адреса нет в попытке");
    const st = await step(env, id, { kind: "code", addresses: [TULA], code: "123456" });
    field(st, "VALIDATION_FAILED", "addresses/0", "state", "домен не ждёт кода");
    assert.eq(st.body.params.outcome, "expired", "params.outcome — ответ домена");
    field(await step(env, id, { kind: "code", addresses: [MSK, MSK.toUpperCase()] }), "VALIDATION_FAILED", "addresses/1", "duplicate", "повтор адреса");
    field(await step(env, id, { kind: "supervisor", addresses: [RND] }), "VALIDATION_FAILED", "login", "required", "нет логина второго человека");
    assert.status(await step(env, "00000000-0000-4000-8000-000000000000", { kind: "code", addresses: [MSK], code: "123456" }), 404, "NOT_FOUND", "чужая попытка");
    // Код 2FA
    const bad = await step(env, id, { kind: "code", addresses: [MSK], code: "654321" });
    assert.eq([bad.body.domains[0].outcome, bad.body.domains[0].reason], ["code", "wrongCode"], "неверный код");
    const ok = await step(env, id, { kind: "code", addresses: [MSK], code: "123456" });
    assert.eq([ok.body.domains[0].outcome, ok.body.session], ["done", true], "верный код — вошёл, сессия есть");
    // Новый пароль: не по политике — ни в одном домене; по политике — и в вошедшем
    const weak = await step(env, id, { kind: "newPassword", addresses: [TULA, MSK], newPassword: "a" });
    field(weak, "PASSWORD_POLICY", "newPassword", null, "пароль не по политике");
    const np = await step(env, id, { kind: "newPassword", addresses: [TULA, MSK], newPassword: "Fresh-Pass-2027" });
    assert.eq(outcomes(np).slice(0, 2), ["done", "done"], "новый пароль: домен с истёкшим сроком вошёл, вошедший остался");
    const note = (await env.ok("GET", "/journal?kind=user.set&limit=1")).items[0];
    assert.eq([note.actor, note.fields.change], [login, { field: "Пароль", before: "••••", after: "••••" }], "смена пароля при входе — запись аудита (0.104.0)");
    assert.eq(outcomes(await signIn(env, login, "Secret-17", [HQ])), ["wrong"], "прежний пароль больше не подходит");
    assert.eq(outcomes(await signIn(env, login, "Fresh-Pass-2027", [HQ])), ["done"], "новый пароль подходит");
    // Второй человек
    const sv1 = await step(env, id, { kind: "supervisor", addresses: [RND], login, password: "Fresh-Pass-2027" });
    assert.eq([sv1.body.domains[2].outcome, sv1.body.domains[2].reason], ["confirm", "supervisorRejected"], "тот же человек не подтверждает");
    const sv2 = await step(env, id, { kind: "supervisor", addresses: [RND], login: "supervisor", password: "supervisor" });
    assert.eq(sv2.body.domains[2].outcome, "done", "второй человек подтвердил");
    // Другой логин и пароль домена со своей парой
    const kzn = await step(env, id, { kind: "credentials", addresses: [KZN], login: "kzn.admin", password: "Kazan-2026" });
    assert.eq(outcomes(kzn), ["done", "done", "done", "done"], "все домены вошли");
    field(await step(env, id, { kind: "credentials", addresses: [KZN], login, password: "x" }), "VALIDATION_FAILED", "addresses/0", "state", "вошедшему домену пара не нужна");
  }, { needs: ["signIn", "continueSignIn"] });

  test("Вход (0.108.0): шаг неизвестной попытки — 404 NOT_FOUND, адрес не из попытки — 422, и у внешнего бэкенда", async () => {
    const env = await makeEnv();
    const ghost = "00000000-0000-4000-8000-0000000a7e57";
    assert.status(await step(env, ghost, { kind: "code", addresses: [HQ], code: "123456" }), 404, "NOT_FOUND", "попытки нет");
    // Попытка с адресом, на который бэкенд не ходит: ни один домен пароль не получает (запрос ngp 212537Z, п. 7)
    const res = await signIn(env, await myLogin(env), "x", ["x.invalid"]);
    assert.status(res, 200, undefined, "POST /signin");
    field(await step(env, res.body.id, { kind: "code", addresses: [HQ], code: "123456" }), "VALIDATION_FAILED", "addresses/0", "unknown", "адреса нет в попытке");
  }, { needs: ["signIn", "continueSignIn"] });

  test("Вход (0.100.0): попытка живёт attemptSec после последнего шага, потом шаг — 404", async () => {
    const env = await makeEnv();
    if (!env.builtin) return;
    const info = await env.ok("GET", "/signin");
    const res = await signIn(env, await myLogin(env), "Secret-17", [MSK]);
    await env.advance(info.attemptSec - 10);
    assert.eq(outcomes(await step(env, res.body.id, { kind: "code", addresses: [MSK], code: "654321" })), ["code"], "до срока попытка жива; шаг её продлил");
    await env.advance(info.attemptSec - 10);
    assert.status(await step(env, res.body.id, { kind: "code", addresses: [MSK], code: "123456" }), 200, undefined, "продлённая попытка жива");
    await env.advance(info.attemptSec + 1);
    assert.status(await step(env, res.body.id, { kind: "code", addresses: [MSK], code: "123456" }), 404, "NOT_FOUND", "срок вышел");
  }, { needs: ["getSignIn", "signIn", "continueSignIn", "clock"] });

  test("Вход (0.100.0): проверка доступности до входа — up, down, refused в порядке запроса; отказы — как у входа", async () => {
    const env = await makeEnv();
    const info = await env.ok("GET", "/signin");
    if (!info.probe) return;
    // Не больше domainsMax адресов за раз (0.108.0, запрос ngp 212537Z, п. 6)
    const list = [HQ, SPB, DMZ, "x.invalid"].slice(0, info.domainsMax);
    const res = await env.call("POST", "/signin/probe", { addresses: list });
    assert.status(res, 200, undefined, "POST /signin/probe");
    assert.eq(res.body.items.map((x) => x.address), list, "порядок запроса");
    res.body.items.forEach((x) => assert.ok(["up", "down", "refused"].includes(x.state), `state ${x.address}`));
    if (env.builtin) assert.eq(res.body.items.map((x) => x.state), ["up", "down", "refused", "down"].slice(0, list.length), "ответы стенда");
    if (info.domainsMax >= 2) field(await env.call("POST", "/signin/probe", { addresses: [HQ, HQ] }), "VALIDATION_FAILED", "addresses/1", "duplicate", "повтор адреса");
  }, { needs: ["getSignIn", "probeSignIn"] });

  test("Выход (0.100.0): DELETE /session — пути с сессией отвечают 401, пути входа работают; вход возвращает сессию", async () => {
    const env = await makeEnv();
    if (!env.builtin) return;
    const login = await myLogin(env);
    const out = await env.call("DELETE", "/session");
    assert.status(out, 204, undefined, "выход");
    assert.status(await env.call("GET", "/me"), 401, "UNAUTHORIZED", "после выхода — нет сессии");
    assert.status(await env.call("GET", "/units?kind=domain"), 401, "UNAUTHORIZED", "и у других путей");
    assert.status(await env.call("DELETE", "/session"), 401, "UNAUTHORIZED", "второй выход");
    assert.status(await env.call("GET", "/signin"), 200, undefined, "GET /signin без сессии");
    const back = await signIn(env, login, "Secret-17", [HQ]);
    assert.eq([outcomes(back), back.body.session], [["done"], true], "вход");
    assert.eq((await env.ok("GET", "/me")).login, login, "сессия снова есть");
    const j = await env.ok("GET", "/journal?category=audit&kind=logout");
    assert.ok(j.items.some((e) => e.actor === login), "logout — в журнале аудита");
  }, { needs: ["signIn", "signOut", "listJournal", "feature:journalSearch"] });
  test("Вход (0.100.0): неверный пароль второго человека считается; неизвестный логин — тот же ответ и тот же счёт до блокировки, что у известного", async () => {
    const env = await makeEnv();
    if (!env.builtin) return;
    const login = await myLogin(env);
    assert.status(await env.call("PATCH", "/access/policy", { lockAfterFails: 2, lockMinutes: 10 }, { "If-Match": await env.etag("/access/policy") }), 200, undefined, "политика: 2 попытки");
    // Неверный пароль второго человека — его неудачи: после lockAfterFails он не подтверждает и с верным паролем
    const at = await signIn(env, login, "Secret-17", [RND]);
    assert.eq(outcomes(at), ["confirm"], "домен ждёт второго человека");
    for (const password of ["bad-1", "bad-2", "supervisor"]) {
      const sv = await step(env, at.body.id, { kind: "supervisor", addresses: [RND], login: "supervisor", password });
      assert.eq([sv.body.domains[0].outcome, sv.body.domains[0].reason], ["confirm", "supervisorRejected"], `второй человек с паролем ${password}`);
    }
    const strip = (res) => res.body.domains.map(({ address, lockedUntil, ...rest }) => Object.assign(rest, { locked: !!lockedUntil }));
    const known1 = await signIn(env, login, "wrong-1", [HQ, WH]);
    const ghost1 = await signIn(env, "no-such-user-17", "wrong-1", [HQ, WH]);
    assert.eq(strip(ghost1), strip(known1), "первая неудача: ответы одинаковы, attemptsLeft и lockMinutes тоже");
    const known2 = await signIn(env, login, "wrong-2", [HQ]);
    const ghost2 = await signIn(env, "no-such-user-17", "wrong-2", [HQ]);
    assert.eq([outcomes(known2), outcomes(ghost2)], [["locked"], ["locked"]], "вторая неудача: блокировка у обоих");
    assert.eq(strip(ghost2), strip(known2), "блокировка неизвестного логина выглядит так же");
  }, { needs: ["signIn", "patchAccessPolicy"] });

  test("Вход (0.100.0): пароль, новый пароль и код — только на запись: в тексте отказа 422 их нет", async () => {
    const env = await makeEnv();
    const login = await myLogin(env);
    const leak = await env.call("POST", "/signin", { login, password: ["Leak-Check-731"], domains: [{ address: HQ }] });
    assert.status(leak, 422, "VALIDATION_FAILED", "пароль не строкой");
    assert.ok(!JSON.stringify(leak.body).includes("Leak-Check-731"), "пароля нет в отказе");
    if (!env.builtin) return;
    const res = await signIn(env, login, "Secret-17", [MSK, TULA]);
    const code = await step(env, res.body.id, { kind: "code", addresses: [MSK], code: "98765a" });
    assert.status(code, 422, "VALIDATION_FAILED", "код не из 6 цифр");
    assert.ok(!JSON.stringify(code.body).includes("98765a"), "кода нет в отказе");
    const np = await step(env, res.body.id, { kind: "newPassword", addresses: [TULA], newPassword: ["Leak-New-904"] });
    assert.status(np, 422, "VALIDATION_FAILED", "новый пароль не строкой");
    assert.ok(!JSON.stringify(np.body).includes("Leak-New-904"), "нового пароля нет в отказе");
  }, { needs: ["signIn", "continueSignIn"] });

  test("Выход (0.100.0): выход кончает попытки; пароль вошедшего домена меняет только сессия этой попытки; своя пара домена сессию не ставит", async () => {
    const env = await makeEnv();
    if (!env.builtin) return;
    const login = await myLogin(env);
    const first = await signIn(env, login, "Secret-17", [HQ, MSK]);
    assert.eq([outcomes(first), first.body.session], [["done", "code"], true], "первая попытка поставила сессию");
    const second = await signIn(env, login, "Secret-17", [HQ]);
    assert.eq(second.body.session, true, "вторая попытка поставила свою сессию");
    assert.ok(first.body.id !== second.body.id, "номера попыток разные");
    assert.status(await step(env, first.body.id, { kind: "newPassword", addresses: [HQ], newPassword: "Taken-Over-2027" }), 401, "UNAUTHORIZED", "чужая сессия не меняет пароль вошедшего домена");
    assert.eq(outcomes(await signIn(env, login, "Secret-17", [HQ])), ["done"], "пароль прежний");
    assert.status(await env.call("DELETE", "/session"), 204, undefined, "выход");
    assert.status(await step(env, first.body.id, { kind: "code", addresses: [MSK], code: "123456" }), 404, "NOT_FOUND", "после выхода попытки нет");
    // Своя пара домена: только свой логин; вход ею сессию не ставит — нет пользователя стенда
    assert.eq(outcomes(await signIn(env, "intruder", "Kazan-2026", [KZN])), ["wrong"], "чужой логин со своим паролем домена");
    const own = await signIn(env, "kzn.admin", "Kazan-2026", [KZN]);
    assert.eq([outcomes(own), own.body.session], [["done"], false], "своя пара вошла, сессии нет");
    assert.status(await env.call("GET", "/me"), 401, "UNAUTHORIZED", "прежний пользователь сессию не получил");
    assert.eq(outcomes(await signIn(env, login, "Secret-17", [HQ])), ["done"], "вход возвращает сессию");
  }, { needs: ["signIn", "continueSignIn", "signOut"] });
  ApiTest.loaded("api-signin.js");
})();
