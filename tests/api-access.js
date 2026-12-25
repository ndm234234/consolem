/* Тесты API: права — применение черновика пакетом, проверки, защита от самоблокировки, синхронизация каталога. */
(() => {
  ApiTest.fileLayer("mechanism");
  const { makeEnv, assert, FX, FOLDER } = ApiTest;
  // Слой теста по началу имени; остальные тесты файла идут в слое файла
  const test = ApiTest.prefixLayers([
    ["PTZ — как в базе", "video"],
    ["Ключи доступа", "video"],
  ]);
  const A = FX.access;
  const meId = FX.me.userId;
  // Группы и сроки назначений необязательны (0.77.0, запрос ngp 113040Z): у системы без них черновик их не несёт
  const groupsOn = () => ApiTest.can("listAccessGroups");
  const untilOn = () => ApiTest.can("feature:accessRoleUntil");
  const draft = () => {
    const a = JSON.parse(JSON.stringify(A));
    if (!untilOn()) {
      a.users.forEach((u) => (u.roleUntil = {}));
      a.groups.forEach((g) => (g.rolesUntil = null));
    }
    return { roles: a.roles, users: a.users, groups: groupsOn() ? a.groups : [], catalogs: a.catalogs };
  };
  // Проверки пишут черновик целиком, как раньше форма: сюда он приходит и уходит изменениями. Ответ для них — полный снимок
  const changesOf = (from, to) => {
    const out = [];
    const list = (kind, was, now) => {
      const byId = new Map(was.map((x) => [x.id, x]));
      now.forEach((x) => {
        const old = byId.get(x.id);
        const { objectAccess, ...rest } = x;
        const row = kind === "role" ? Object.assign(rest, { objectAccessCount: Object.keys(objectAccess || {}).length }) : x;
        const oldRow = old && (kind === "role" ? (({ objectAccess: o, ...r }) => Object.assign(r, { objectAccessCount: Object.keys(o || {}).length }))(old) : old);
        if (JSON.stringify(oldRow) !== JSON.stringify(row)) out.push({ kind, id: x.id, op: "set", value: row });
        if (kind === "role") {
          const a = (old && old.objectAccess) || {}, b = objectAccess || {};
          Object.keys(b).forEach((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]) && out.push({ kind: "roleObject", id: x.id, op: "set", value: { objectId: k, levels: b[k] } }));
          Object.keys(a).forEach((k) => !(k in b) && out.push({ kind: "roleObject", id: x.id, op: "set", value: { objectId: k, levels: null } }));
        }
      });
      was.forEach((x) => !now.some((y) => y.id === x.id) && out.push({ kind, id: x.id, op: "delete" }));
    };
    list("role", from.roles, to.roles);
    list("user", from.users, to.users);
    list("group", from.groups, to.groups);
    list("catalog", from.catalogs, to.catalogs);
    return out;
  };
  const apply = async (env, access, opts) => {
    const was = (opts && opts.base) || (await env.access());
    const version = opts && opts.version !== undefined ? opts.version : was.version;
    const body = Object.assign({ version, changes: changesOf(was, access), history: [], cellHistory: [] }, opts && opts.body);
    const res = await env.call("POST", "/access/apply", body);
    return res.status === 200 && res.body.access ? Object.assign({}, res, { body: Object.assign({}, res.body, { access: await env.access() }) }) : res;
  };
  const NEW_ID = "9fff0001-0000-4000-8000-000000000001";

  test("Права: применить черновик — роль переименована, новый пользователь с ролью, история с автором, версия +1", async () => {
    const env = await makeEnv();
    const d = draft();
    const role = d.roles.find((r) => !r.global.unr);
    role.name = role.name + " (смена)";
    d.users.push({ id: NEW_ID, login: "new.user", name: "Новый", email: "", enabled: true, roleIds: [role.id], roleUntil: {}, lastLoginDate: null, expiresDate: null, webSessions: 0, mobileSessions: 0, catalogId: null });
    const res = await apply(env, d, { body: { history: [{ text: "Создан пользователь new.user", userId: NEW_ID, roleId: role.id }], cellHistory: [{ roleId: role.id, key: FX.domains[0].id, field: "cam", from: null, to: "FULL" }] } });
    assert.status(res, 200);
    const a = res.body.access;
    assert.eq([res.body.applied, res.headers.etag], [true, `"${a.version}"`], "применено, новая версия в ETag");
    assert.ok(a.version !== A.version, "версия изменилась");
    assert.eq(a.roles.find((r) => r.id === role.id).name, role.name, "роль");
    assert.ok(a.users.some((u) => u.id === NEW_ID && u.roleIds[0] === role.id), "пользователь с ролью");
    const login = A.users.find((u) => u.id === meId).login;
    assert.eq([a.history[0].text, a.history[0].actor, a.history.length], ["Создан пользователь new.user", login, A.history.length + 1], "история: сверху, с автором");
    assert.eq([a.cellHistory.length, a.cellHistory[0].to], [1, "FULL"], "история ячеек");
    assert.eq((await env.access()).version, a.version, "перечитано");
  }, { needs: ["kind:camera"] });

  test("Права: dryRun — проверка без записи", async () => {
    const env = await makeEnv();
    const d = draft();
    d.roles[1].name = "Проверка";
    const res = await apply(env, d, { body: { dryRun: true } });
    assert.eq([res.status, res.body.applied, res.body.access], [200, false, null], "только проверено");
    assert.eq((await env.access()).roles[1].name, A.roles[1].name, "ничего не записано");
  });

  test("Права: повторы имён и логинов (без учёта регистра) — 409; ссылка в никуда — 422", async () => {
    const env = await makeEnv();
    let d = draft();
    d.users[1].login = d.users[0].login.toUpperCase();
    assert.status(await apply(env, d), 409, "LOGIN_TAKEN");
    d = draft();
    d.roles[1].name = " " + d.roles[0].name.toLowerCase() + " ";
    assert.status(await apply(env, d), 409, "NAME_TAKEN");
    d = draft();
    d.users[1].roleIds = ["8fff9999-0000-4000-8000-000000000000"];
    assert.status(await apply(env, d), 422, "VALIDATION_FAILED", "нет роли");
    if (groupsOn()) {
      d = draft();
      d.groups[0].memberIds.push("9fff9999-0000-4000-8000-000000000000");
      assert.status(await apply(env, d), 422, "VALIDATION_FAILED", "нет пользователя");
    }
  });

  test("Права: защита от самоблокировки — без администраторов и без себя нельзя", async () => {
    const env = await makeEnv();
    const adm = A.roles.find((r) => r.global.unr);
    let d = draft();
    d.users.forEach((u) => (u.roleIds = u.roleIds.filter((x) => x !== adm.id)));
    d.groups.forEach((g) => (g.roleIds = g.roleIds.filter((x) => x !== adm.id)));
    assert.status(await apply(env, d), 409, "SELF_LOCKOUT", "ни одного администратора");
    d = draft();
    d.users.find((u) => u.id === meId).enabled = false;
    assert.status(await apply(env, d), 409, "SELF_LOCKOUT", "себя выключить");
    d = draft();
    d.users = d.users.filter((u) => u.id !== meId);
    d.groups.forEach((g) => (g.memberIds = g.memberIds.filter((x) => x !== meId)));
    assert.status(await apply(env, d), 409, "SELF_LOCKOUT", "себя удалить");
  });

  test("Встроенная роль: меняются только назначения; имя, описание, права, удаление — 409 BUILTIN; unr у другой и снятие — 422", async () => {
    const env = await makeEnv();
    const adm = A.roles.find((r) => r.global.unr);
    const spoil = (fn) => { const d = draft(); fn(d, d.roles.find((r) => r.id === adm.id)); return d; };
    assert.status(await apply(env, spoil((d, r) => (r.name = "Главный"))), 409, "BUILTIN", "имя");
    assert.status(await apply(env, spoil((d, r) => (r.comment = "другое"))), 409, "BUILTIN", "описание");
    assert.status(await apply(env, spoil((d, r) => (r.global.feat = ["WEB_UI_LOGIN"]))), 409, "BUILTIN", "права");
    assert.status(await apply(env, spoil((d, r) => (r.objectAccess = { [FX.devices[0].id]: { cam: "FORBID" } }))), 409, "BUILTIN", "исключение на встроенной");
    assert.status(await apply(env, spoil((d) => {
      d.roles = d.roles.filter((r) => r.id !== adm.id);
      d.roles.forEach((r) => { if (r.supervision.roleId === adm.id) r.supervision = { roleId: null, login: false, export: false }; });
      d.users.forEach((u) => { u.roleIds = u.roleIds.filter((x) => x !== adm.id); delete u.roleUntil[adm.id]; });
      d.groups.forEach((g) => (g.roleIds = g.roleIds.filter((x) => x !== adm.id)));
    })), 409, "BUILTIN", "удаление");
    const off = await apply(env, spoil((d, r) => (r.global.unr = false)));
    assert.status(off, 422, "NOT_SUPPORTED", "снять у встроенной");
    assert.eq(off.body.field, "global.unr", "поле");
    const on = await apply(env, spoil((d) => (d.roles.find((r) => r.id !== adm.id).global.unr = true)));
    assert.status(on, 422, "NOT_SUPPORTED", "у другой роли");
    assert.eq(on.body.field, "global.unr", "поле");
    const other = A.users.find((u) => u.id !== meId && !u.roleIds.includes(adm.id));
    const res = await apply(env, spoil((d) => d.users.find((u) => u.id === other.id).roleIds.push(adm.id)));
    assert.status(res, 200);
    assert.ok(res.body.access.users.find((u) => u.id === other.id).roleIds.includes(adm.id), "назначение меняется");
  }, { needs: ["kind:camera"] });

  test("Последний администратор: срок учётной записи, назначения, ролей группы не считается — 409 SELF_LOCKOUT", async () => {
    const env = await makeEnv();
    const adm = A.roles.find((r) => r.global.unr);
    const only = (fn) => {
      const d = draft();
      d.users.filter((u) => u.id !== meId).forEach((u) => (u.roleIds = u.roleIds.filter((x) => x !== adm.id)));
      d.groups.forEach((g) => (g.roleIds = g.roleIds.filter((x) => x !== adm.id)));
      fn(d, d.users.find((u) => u.id === meId));
      return d;
    };
    const far = "2099-01-01";
    assert.status(await apply(env, only((d, u) => (u.expiresDate = far))), 409, "SELF_LOCKOUT", "срок учётной записи");
    if (untilOn()) assert.status(await apply(env, only((d, u) => (u.roleUntil[adm.id] = far))), 409, "SELF_LOCKOUT", "срок назначения");
    assert.status(await apply(env, only(() => {})), 200);
  });

  test("Самоблокировка: снять с себя «Администратора» нельзя и при втором администраторе", async () => {
    const env = await makeEnv();
    const adm = A.roles.find((r) => r.global.unr);
    const d = draft();
    d.users.find((u) => u.id !== meId).roleIds.push(adm.id);
    const me = d.users.find((u) => u.id === meId);
    me.roleIds = me.roleIds.filter((x) => x !== adm.id);
    d.groups.forEach((g) => (g.memberIds = g.roleIds.includes(adm.id) ? g.memberIds.filter((x) => x !== meId) : g.memberIds));
    assert.status(await apply(env, d), 409, "SELF_LOCKOUT");
  }, { needs: ["kind:camera"] });

  test("Справочник: joins — «Просмотр» и «Просмотр архива» вместе дают «Просмотр и архив»", async () => {
    const env = await makeEnv();
    const j = (await env.ok("GET", "/reference")).access.joins;
    assert.eq(j, [{ kind: "cam", levels: ["MON", "ONLY_ARCHIVE"], level: "ARCHIVE" }], "пара объявлена");
  }, { needs: ["kind:camera"] });

  test("Пароль: новый пользователь и смена, в ответах нет; политика — 422 PASSWORD_POLICY", async () => {
    const env = await makeEnv();
    const d = draft();
    const role = d.roles.find((r) => !r.global.unr);
    const nu = { id: NEW_ID, login: "pw.user", name: "Пароль", email: "", enabled: true, roleIds: [role.id], roleUntil: {}, lastLoginDate: null, expiresDate: null, webSessions: 0, mobileSessions: 0, catalogId: null };
    d.users.push(Object.assign({}, nu, { password: "Abcdef12" }));
    const res = await apply(env, d);
    assert.status(res, 200);
    const made = res.body.access.users.find((u) => u.id === NEW_ID);
    assert.eq([made.hasPassword, "password" in made, made.passwordByAdmin], [true, false, true], "задан администратором, значения нет");
    const a = await env.access();
    assert.ok(!JSON.stringify(a).includes("Abcdef12"), "пароля нет в снимке");
    const bad = async (password, login) => {
      const x = { roles: a.roles, users: JSON.parse(JSON.stringify(a.users)), groups: a.groups, catalogs: a.catalogs };
      const u = x.users.find((y) => y.id === NEW_ID);
      u.password = password;
      if (login) u.login = login;
      return apply(env, x, { base: a });
    };
    const policy = FX.reference.access.passwordPolicy;
    const short = await bad("A1");
    assert.status(short, 422, "PASSWORD_POLICY", "короткий");
    assert.eq(short.body.field, "password", "поле");
    assert.status(await bad("1".repeat(policy.minLength)), 422, "PASSWORD_POLICY", "без буквы");
    assert.status(await bad("a".repeat(policy.minLength)), 422, "PASSWORD_POLICY", "без цифры");
    assert.status(await bad("xpw.user12"), 422, "PASSWORD_POLICY", "логин внутри");
    const ok = await bad("Zyxwvu98");
    assert.status(ok, 200);
    assert.eq(ok.body.access.users.find((u) => u.id === NEW_ID).hasPassword, true, "смена пароля");
  }, { needs: ["kind:camera"] });

  // Управляющий: роль с USERS_RIGHTS_SETUP, человек не администратор
  const managerEnv = async () => {
    const roles = JSON.parse(JSON.stringify(A.roles));
    const adm = roles.find((r) => r.global.unr);
    const mgr = roles.find((r) => !r.global.unr && r.global.feat.includes("WEB_UI_LOGIN"));
    mgr.global.feat.push("USERS_RIGHTS_SETUP");
    mgr.global.ur = "ALL";
    const man = A.users.find((u) => u.enabled && u.id !== meId && u.roleIds.includes(mgr.id) && !u.roleIds.includes(adm.id) && !u.catalogId);
    const env = await makeEnv({ actAs: man.login, fixturePatch: { access: { roles } } });
    const a = await env.access();
    const wr = (x) => apply(env, x, { base: a });
    return { env, a, adm, mgr, man, wr, copy: () => JSON.parse(JSON.stringify(a)) };
  };

  test("Управляющий: ведёт пользователей, но «Администратора» не трогает — 403 на весь пакет, ничего не записано", async () => {
    const { env, a, adm, mgr, man, wr, copy } = await managerEnv();
    const root = a.users.find((u) => u.id === meId);
    const plain = a.users.find((u) => u.id !== man.id && u.id !== meId && !u.roleIds.includes(adm.id) && !a.groups.some((g) => g.memberIds.includes(u.id) && g.roleIds.includes(adm.id)));
    const cases = {
      "назначить себе": (x) => x.users.find((u) => u.id === man.id).roleIds.push(adm.id),
      "снять с администратора": (x) => { const u = x.users.find((y) => y.id === root.id); u.roleIds = u.roleIds.filter((r) => r !== adm.id); },
      "выключить администратора": (x) => (x.users.find((u) => u.id === root.id).enabled = false),
      "сменить пароль администратору": (x) => (x.users.find((u) => u.id === root.id).password = "Abcdef12"),
      "удалить администратора": (x) => (x.users = x.users.filter((u) => u.id !== root.id)),
      "включить функцию управляющего": (x) => { const r = x.roles.find((y) => y.id !== mgr.id && !y.global.unr && !y.global.feat.includes("USERS_RIGHTS_SETUP")); r.global.feat.push("USERS_RIGHTS_SETUP"); r.global.ur = "ALL"; },
    };
    for (const [name, fn] of Object.entries(cases)) {
      const x = copy();
      x.users.find((u) => u.id === plain.id).name = "Заодно";
      fn(x);
      assert.status(await wr(x), 403, "PERMISSION_DENIED", name);
    }
    assert.eq((await env.access()).users.find((u) => u.id === plain.id).name, plain.name, "ничего не записано");
    const fine = copy();
    fine.users.find((u) => u.id === plain.id).name = "Новое имя";
    assert.status(await wr(fine), 200);
  }, { needs: ["kind:camera"] });

  test("Управляющий: снимок целиком без изменений у администратора проходит; пароль, заданный им, не даёт назначить «Администратора»", async () => {
    const { env, a, adm, man, wr, copy } = await managerEnv();
    const plain = a.users.find((u) => u.id !== man.id && u.id !== meId && !u.roleIds.includes(adm.id) && !u.catalogId && !a.groups.some((g) => g.memberIds.includes(u.id) && g.roleIds.includes(adm.id)));
    const x = copy();
    x.users.find((u) => u.id === plain.id).password = "Abcdef12";
    const res = await wr(x);
    assert.status(res, 200);
    assert.eq(res.body.access.users.find((u) => u.id === plain.id).passwordByAdmin, false, "задал не администратор");
    const db = await env.access();
    assert.eq(db.users.find((u) => u.id === plain.id).passwordByAdmin, false, "сохранено");
  }, { needs: ["kind:camera"] });

  test("Повышение: «Администратор» пользователю с чужим паролем — 409 PASSWORD_NOT_ADMIN, после смены пароля можно", async () => {
    const env = await makeEnv();
    const adm = A.roles.find((r) => r.global.unr);
    const u = A.users.find((x) => x.passwordByAdmin === false);
    let d = draft();
    d.users.find((x) => x.id === u.id).roleIds.push(adm.id);
    const res = await apply(env, d);
    assert.status(res, 409, "PASSWORD_NOT_ADMIN");
    assert.eq([res.body.field, res.body.params.id], ["roleIds", u.id], "поле и пользователь");
    d = draft();
    const g = d.groups.find((x) => x.roleIds.includes(adm.id));
    if (g) {
      g.memberIds.push(u.id);
      assert.status(await apply(env, d), 409, "PASSWORD_NOT_ADMIN", "через группу");
    }
    d = draft();
    const y = d.users.find((x) => x.id === u.id);
    y.roleIds.push(adm.id);
    y.password = "Abcdef12";
    const done = await apply(env, d);
    assert.status(done, 200);
    assert.eq(done.body.access.users.find((x) => x.id === u.id).passwordByAdmin, true, "пароль сменил администратор");
  }, { needs: ["kind:camera"] });

  test("Почта: администратор и управляющий видят всех, остальные — только свою", async () => {
    const adm = A.roles.find((r) => r.global.unr);
    const withMail = A.users.filter((u) => u.email);
    const reader = A.users.find((u) => u.enabled && !u.roleIds.includes(adm.id) && !A.groups.some((g) => g.memberIds.includes(u.id) && g.roleIds.includes(adm.id)) && !u.roleIds.some((id) => A.roles.find((r) => r.id === id).global.feat.includes("USERS_RIGHTS_SETUP")));
    const env = await makeEnv({ actAs: reader.login });
    const a = await env.access();
    assert.ok(a.users.every((u) => u.id === reader.id || u.email === ""), "чужой почты нет: " + withMail.length);
    assert.eq(a.users.find((u) => u.id === reader.id).email, reader.email, "своя есть");
    const { a: b } = await managerEnv();
    assert.eq(b.users.filter((u) => u.email).length, withMail.length, "управляющий видит всех");
  }, { needs: ["kind:camera"] });

  test("Без функции «Настройка прав пользователей» применить нельзя — 403", async () => {
    const adm = A.roles.find((r) => r.global.unr);
    const reader = A.users.find((u) => u.enabled && !u.roleIds.includes(adm.id) && !A.groups.some((g) => g.memberIds.includes(u.id) && g.roleIds.includes(adm.id)) && !u.roleIds.some((id) => A.roles.find((r) => r.id === id).global.feat.includes("USERS_RIGHTS_SETUP")));
    const env = await makeEnv({ actAs: reader.login });
    const a = await env.access();
    const send = (x, v) => apply(env, x, { base: a, version: v });
    const x = JSON.parse(JSON.stringify(a));
    x.users.find((u) => u.id === reader.id).name = "Новое";
    assert.status(await send(x, a.version), 403, "PERMISSION_DENIED");
    x.users.find((u) => u.id === reader.id).name = reader.name;
    assert.status(await send(x, a.version), 200, undefined, "снимок без правок: чужая пустая почта правкой не считается");
    assert.eq((await env.access()).users.length, a.users.length, "на месте");
  }, { needs: ["kind:camera"] });

  test("Папки ведёт только «Администратор»: функция роли и права на папку этого не дают — 403", async () => {
    const adm = A.roles.find((r) => r.global.unr);
    const reader = A.users.find((u) => u.enabled && !u.roleIds.includes(adm.id) && !A.groups.some((g) => g.memberIds.includes(u.id) && g.roleIds.includes(adm.id)));
    const env = await makeEnv({ actAs: reader.login });
    const f = FX.folders[0];
    const made = await env.ok("POST", "/units", { idempotencyKey: ApiTest.key(), items: [{ kind: "folder", name: "Новая", domainId: FX.domains[0].id, parentId: null, properties: {} }] });
    assert.eq(made.failed.map((x) => x.code), ["PERMISSION_DENIED"], "создать");
    const fh = { "If-Match": await env.etag(`/units/${f.id}`) };
    assert.status(await env.call("PATCH", `/units/${f.id}`, { name: "Другая" }, fh), 403, "PERMISSION_DENIED", "переименовать");
    assert.status(await env.call("DELETE", `/units/${f.id}`, undefined, fh), 403, "PERMISSION_DENIED", "удалить");
    // Состав папки — тоже: PATCH {folders}, шаг folders и шаг patch только с folders (база: POST /folders/{id}/devices — 403)
    const g = FX.folders.find((x) => (x.deviceIds || []).length);
    const dev = await env.ok("GET", `/units/${g.deviceIds[0]}`);
    const next = (dev.folders || []).filter((x) => x !== g.id);
    const denied = await env.call("PATCH", `/units/${dev.uid}`, { folders: next }, { "If-Match": `"${dev.version}"` });
    assert.status(denied, 403, "PERMISSION_DENIED", "состав папки: PATCH {folders}");
    assert.eq(denied.body.field, "/folders", "указатель — на папки");
    for (const item of [{ uid: dev.uid, folders: next }, { uid: dev.uid, patch: { folders: next } }]) {
      const op = await env.runOperation({ idempotencyKey: ApiTest.key(), items: [item], expectedVersions: { [dev.uid]: dev.version } });
      assert.eq(op.items.map((x) => [x.state, x.code]), [["fail", "PERMISSION_DENIED"]], `состав папки: шаг ${item.folders ? "folders" : "patch {folders}"}`);
    }
    assert.eq((await env.ok("GET", `/units/${dev.uid}`)).folders, dev.folders, "папки объекта на месте");
  }, { needs: ["createUnits", "patchUnit", "deleteUnit", "createOperation", `implements:${FOLDER}`, "kind:camera"] });

  test("Перенос папки ведёт только «Администратор» — 403, папка на месте", async () => {
    const adm = A.roles.find((r) => r.global.unr);
    const reader = A.users.find((u) => u.enabled && !u.roleIds.includes(adm.id) && !A.groups.some((g) => g.memberIds.includes(u.id) && g.roleIds.includes(adm.id)));
    const env = await makeEnv({ actAs: reader.login });
    const f = FX.folders.find((x) => x.parentId);
    // Версия — из API, а не из набора: у чужой системы версия своя
    const fv = (await env.ok("GET", `/units/${f.id}`)).version;
    const res = await env.call("POST", `/units/${f.id}/move`, { parentId: null }, { "If-Match": `"${fv}"` });
    assert.status(res, 403, "PERMISSION_DENIED", "перенести");
    assert.eq((await env.ok("GET", `/units/${f.id}`)).parentId, f.parentId, "родитель прежний");
    const op = await env.runOperation({ idempotencyKey: ApiTest.key(), items: [{ uid: f.id, move: null }], expectedVersions: { [f.id]: fv } });
    assert.eq(op.items.map((x) => [x.state, x.code]), [["fail", "PERMISSION_DENIED"]], "шаг move");
  }, { needs: ["moveUnit", "createOperation", `implements:${FOLDER}`, "cap:folder:move"] });

  test("Права: без версии — 422, старая — 412; состояние синхронизации от клиента не берётся", async () => {
    const env = await makeEnv();
    assert.status(await env.call("POST", "/access/apply", { changes: [], history: [], cellHistory: [] }), 422, "VALIDATION_FAILED", "версия обязательна");
    assert.status(await apply(env, draft(), { version: "stale" }), 412, "VERSION_MISMATCH");
  });

  test("Каталог: состояние синхронизации от клиента не берётся", async () => {
    const env = await makeEnv();
    const d = draft();
    d.catalogs[0].status = "err";
    d.catalogs[0].message = "подделка";
    const res = await apply(env, d);
    assert.eq([res.body.access.catalogs[0].status, res.body.access.catalogs[0].message], [A.catalogs[0].status, A.catalogs[0].message], "у сервера");
  }, { needs: ["feature:accessCatalogs", "listAccessGroups"] });

  const CATALOG_PASSWORD = { needs: ["feature:accessCatalogs", "feature:accessCatalogPassword", "listAccessGroups"] };
  const newCatalog = (extra) => {
    const { hasPassword, ...rest } = JSON.parse(JSON.stringify(A.catalogs[0]));
    return Object.assign(rest, { id: "9fff0003-0000-4000-8000-000000000001", name: "new.local", entries: [], status: "never", lastSyncAt: null, nextSyncAt: null }, extra);
  };
  test("Пароль каталога (0.91.0): новый каталог и смена — hasPassword true, значения нет в ответах, журнале и истории; hasPassword от клиента не берётся", async () => {
    const env = await makeEnv();
    const SECRET = "Ldap-Secret-41", id = "9fff0003-0000-4000-8000-000000000001";
    const send = async (catalog) => {
      const { version } = await env.ok("GET", "/access");
      return env.call("POST", "/access/apply", { version, changes: [{ kind: "catalog", id: catalog.id, op: "set", value: catalog }], history: [{ text: "Каталог new.local" }], cellHistory: [] });
    };
    const read = async () => (await env.ok("GET", "/access")).catalogs.find((c) => c.id === id);
    const clean = async (res, what) => {
      const seen = [res.body, await env.access(), await env.pages("/journal"), await env.pages("/access/history")];
      assert.ok(!JSON.stringify(seen).includes(SECRET), `пароля нет: ${what}`);
    };
    const bare = await send(newCatalog({ hasPassword: true }));
    assert.status(bare, 200);
    assert.eq((await read()).hasPassword, false, "без пароля — false, что бы ни прислал клиент");
    const set = await send(newCatalog({ password: SECRET }));
    assert.status(set, 200);
    const c = await read();
    assert.eq([c.hasPassword, "password" in c], [true, false], "задан, значения нет");
    await clean(set, "пароль задан");
    const renamed = await send(newCatalog({ name: "renamed.local", hasPassword: false }));
    assert.status(renamed, 200);
    assert.eq([(await read()).name, (await read()).hasPassword], ["renamed.local", true], "имя новое, прежний пароль остался");
    const empty = await send(newCatalog({ password: "" }));
    assert.status(empty, 422, "VALIDATION_FAILED", "пустой пароль");
    const taken = await send(newCatalog({ name: A.catalogs[0].name, password: SECRET }));
    assert.status(taken, 409, "NAME_TAKEN", "имя занято");
    await clean(taken, "отказ");
    const stale = await env.call("POST", "/access/apply", { version: "stale", changes: [{ kind: "catalog", id, op: "set", value: newCatalog({ password: SECRET }) }], history: [], cellHistory: [] });
    assert.status(stale, 412, "VERSION_MISMATCH", "старая версия");
    await clean(stale, "412 со снимком");
    const wrong = await send(newCatalog({ password: SECRET, port: "x" }));
    assert.status(wrong, 422, "VALIDATION_FAILED", "неверное поле рядом с паролем");
    await clean(wrong, "422");
  }, CATALOG_PASSWORD);

  test("Пароль каталога (0.91.0): dryRun его не задаёт; без права менять права — 403", async () => {
    const bare = { access: { catalogs: [Object.assign({}, A.catalogs[0], { hasPassword: false })] } };
    const { hasPassword, ...catalog } = A.catalogs[0];
    const send = async (env, more) => {
      const { version } = await env.ok("GET", "/access");
      return env.call("POST", "/access/apply", Object.assign({ version, changes: [{ kind: "catalog", id: catalog.id, op: "set", value: Object.assign({}, catalog, { password: "Ldap-Secret-41" }) }], history: [], cellHistory: [] }, more));
    };
    const has = async (env) => (await env.ok("GET", "/access")).catalogs[0].hasPassword;
    const env = await makeEnv({ fixturePatch: bare });
    assert.status(await send(env, { dryRun: true }), 200);
    assert.eq(await has(env), false, "dryRun ничего не записал");
    assert.status(await send(env), 200);
    assert.eq(await has(env), true, "администратор задал");
    const strong = new Set(A.roles.filter((r) => r.global.unr || r.global.feat.includes("USERS_RIGHTS_SETUP")).map((r) => r.id));
    const reader = A.users.find((u) => u.enabled && !u.roleIds.some((r) => strong.has(r)) && !A.groups.some((g) => g.memberIds.includes(u.id) && g.roleIds.some((r) => strong.has(r))));
    const other = await makeEnv({ actAs: reader.login, fixturePatch: bare });
    const silent = (res) => assert.ok(!JSON.stringify(res.body).includes("Ldap-Secret-41"), "в отказе нет пароля");
    const alone = await send(other);
    assert.status(alone, 403, "PERMISSION_DENIED", "только пароль — тоже правка");
    silent(alone);
    assert.eq(await has(other), false, "пароль не задан");
    // Управляющий: правка обычного пользователя в том же пакете пароль каталога не открывает
    const roles = JSON.parse(JSON.stringify(A.roles));
    const role = roles.find((r) => !r.global.unr && reader.roleIds.includes(r.id));
    role.global.feat = [...new Set(role.global.feat.concat("USERS_RIGHTS_SETUP"))];
    const manager = await makeEnv({ actAs: reader.login, fixturePatch: { access: { catalogs: bare.access.catalogs, roles } } });
    const { version, catalogs } = await manager.ok("GET", "/access");
    const row = A.users.find((u) => u.id !== reader.id && !u.roleIds.length && !A.groups.some((g) => g.memberIds.includes(u.id)));
    const { hasPassword: h, passwordByAdmin: b, ...man } = Object.assign({}, (await manager.pages("/access/users")).find((u) => u.id === row.id), { name: "Другое имя" });
    const changes = [{ kind: "user", id: man.id, op: "set", value: man }];
    const pack = (more) => manager.call("POST", "/access/apply", { version, changes: changes.concat(more), history: [], cellHistory: [] });
    const mixed = await pack([{ kind: "catalog", id: catalog.id, op: "set", value: Object.assign({}, catalogs[0], { password: "Ldap-Secret-41" }) }]);
    assert.status(mixed, 403, "PERMISSION_DENIED", "управляющий, вместе с пользователем");
    silent(mixed);
    assert.eq(await has(manager), false, "пароль не задан");
    assert.status(await pack([]), 200, undefined, "тот же пользователь без пароля каталога — можно");
  }, CATALOG_PASSWORD);

  test("Пароль каталога без accessCatalogPassword (0.91.0): 422 NOT_SUPPORTED, field password; без пароля — 200", async () => {
    const features = FX.reference.capabilities.features.filter((x) => x !== "accessCatalogPassword");
    const env = await makeEnv({ fixturePatch: { reference: { capabilities: { features } } } });
    const send = async (catalog) => {
      const { version } = await env.ok("GET", "/access");
      return env.call("POST", "/access/apply", { version, changes: [{ kind: "catalog", id: catalog.id, op: "set", value: catalog }], history: [], cellHistory: [] });
    };
    const res = await send(newCatalog({ password: "Ldap-Secret-41" }));
    assert.status(res, 422, "NOT_SUPPORTED");
    assert.eq([res.body.field, res.body.params.id], ["password", newCatalog().id], "поле и каталог");
    assert.status(await send(newCatalog()), 200, undefined, "без пароля");
  }, CATALOG_PASSWORD);

  // Поиск в каталоге и роли новых пользователей (0.92.0)
  const CATALOG_SEARCH = { needs: ["feature:accessCatalogs", "feature:accessCatalogSearch", "listAccessGroups"] };
  const SEARCH_KEYS = ["searchMode", "groupFilter", "dnAttr", "rolesForNewUsers"];
  const searchOf = (c) => SEARCH_KEYS.map((k) => c[k]);
  const sendChanges = async (env, changes, more) => {
    const { version } = await env.ok("GET", "/access");
    return env.call("POST", "/access/apply", Object.assign({ version, changes, history: [], cellHistory: [] }, more));
  };
  const setCatalog = (value) => ({ kind: "catalog", id: value.id, op: "set", value });
  const catalogOf = async (env, id) => (await env.ok("GET", "/access")).catalogs.find((c) => c.id === id);
  const oldCatalog = (extra) => { const c = newCatalog(extra); SEARCH_KEYS.forEach((k) => { if (!extra || !(k in extra)) delete c[k]; }); return c; };
  const isStrong = (r) => r.global.unr || r.global.feat.includes("USERS_RIGHTS_SETUP");
  const weakRole = A.roles.find((r) => !isStrong(r));

  test("Каталог (0.92.0): новые поля записываются; запрос без них проходит и прежних значений не стирает; неизвестный режим — 422", async () => {
    const env = await makeEnv();
    assert.status(await sendChanges(env, [setCatalog(oldCatalog())]), 200, undefined, "прежний запрос");
    const id = oldCatalog().id;
    assert.ok(await catalogOf(env, id), "каталог записан");
    const value = { searchMode: "usersAndUsersInGroups", groupFilter: "(cn=VMS*)", dnAttr: "entryDN", rolesForNewUsers: [weakRole.id] };
    assert.status(await sendChanges(env, [setCatalog(oldCatalog(value))]), 200);
    assert.eq(searchOf(await catalogOf(env, id)), searchOf(value), "записаны");
    assert.status(await sendChanges(env, [setCatalog(oldCatalog({ name: "renamed.local" }))]), 200, undefined, "без новых полей");
    const kept = await catalogOf(env, id);
    assert.eq([kept.name, searchOf(kept)], ["renamed.local", searchOf(value)], "имя новое, поиск и роли прежние");
    assert.status(await sendChanges(env, [setCatalog(oldCatalog({ searchMode: "all" }))]), 422, "VALIDATION_FAILED", "режим вне списка");
    const alien = await sendChanges(env, [setCatalog(oldCatalog({ rolesForNewUsers: ["8fff9999-0000-4000-8000-000000000000"] }))]);
    assert.status(alien, 422, "VALIDATION_FAILED", "роли нет");
    assert.eq(alien.body.field, "rolesForNewUsers", "поле");
  }, CATALOG_SEARCH);

  test("Каталог (0.92.0): роль удалили — сервер убирает её из ролей новых пользователей, прежний запрос не отклоняет", async () => {
    const env = await makeEnv();
    const role = Object.assign(JSON.parse(JSON.stringify(weakRole)), { id: "8fff0092-0000-4000-8000-000000000001", name: "Новая роль 92", objectAccessCount: 0 });
    delete role.objectAccess;
    const made = await sendChanges(env, [{ kind: "role", id: role.id, op: "set", value: role }, setCatalog(oldCatalog({ searchMode: "users", rolesForNewUsers: [weakRole.id, role.id] }))]);
    assert.status(made, 200, undefined, "роль и каталог одним пакетом");
    assert.status(await sendChanges(env, [{ kind: "role", id: role.id, op: "delete" }]), 200, undefined, "удаление роли");
    assert.eq((await catalogOf(env, oldCatalog().id)).rolesForNewUsers, [weakRole.id], "осталась одна");
  }, CATALOG_SEARCH);

  test("Каталог (0.92.0): роль администратора новым пользователям даёт только администратор; каталог с ней другой человек не меняет", async () => {
    const strong = new Set(A.roles.filter(isStrong).map((r) => r.id)), admin = A.roles.find((r) => r.global.unr);
    const man = A.users.find((u) => u.enabled && u.roleIds.length && !u.roleIds.some((r) => strong.has(r)) && !A.groups.some((g) => g.memberIds.includes(u.id) && g.roleIds.some((r) => strong.has(r))));
    const roles = JSON.parse(JSON.stringify(A.roles));
    roles.find((r) => r.id === man.roleIds[0]).global.feat.push("USERS_RIGHTS_SETUP");
    const weak = roles.find((r) => !isStrong(r));
    const row = A.users.find((u) => u.id !== man.id && !u.roleIds.length && !A.groups.some((g) => g.memberIds.includes(u.id)));
    const env = async (rolesForNewUsers) => makeEnv({ actAs: man.login, fixturePatch: { access: { roles, catalogs: [Object.assign({}, A.catalogs[0], { rolesForNewUsers })] } } });
    // Управляющий правит каталог только вместе с пользователем: так было и до 0.92.0
    const pack = async (e, value) => {
      const { hasPassword, passwordByAdmin, ...user } = Object.assign({}, (await e.pages("/access/users")).find((u) => u.id === row.id), { name: "Другое имя" });
      return sendChanges(e, [{ kind: "user", id: user.id, op: "set", value: user }, value]);
    };
    const cat = A.catalogs[0], bare = Object.assign({}, cat);
    SEARCH_KEYS.forEach((k) => delete bare[k]);
    for (const id of [admin.id, man.roleIds[0]]) {
      const e = await env([]);
      const res = await pack(e, setCatalog(Object.assign({}, bare, { rolesForNewUsers: [id] })));
      assert.status(res, 403, "PERMISSION_DENIED", "назначить");
      assert.eq([res.body.field, res.body.params.id], ["rolesForNewUsers", cat.id], "поле и каталог");
      assert.eq((await catalogOf(e, cat.id)).rolesForNewUsers, [], "не записано");
    }
    const held = await env([admin.id]);
    assert.status(await pack(held, setCatalog(Object.assign({}, bare, { host: "other.local" }))), 403, "PERMISSION_DENIED", "адрес каталога с ролью администратора");
    assert.status(await pack(held, setCatalog(bare)), 200, undefined, "каталог без правки в пакете");
    assert.status(await pack(await env([]), setCatalog(Object.assign({}, bare, { rolesForNewUsers: [weak.id] }))), 200, undefined, "обычная роль");
  }, CATALOG_SEARCH);

  test("Каталог (0.92.0): управляющий удаляет обычную роль из списка рядом с ролью администратора — 200; каталог с ней не удаляет и не пересоздаёт — 403", async () => {
    const strong = new Set(A.roles.filter(isStrong).map((r) => r.id)), admin = A.roles.find((r) => r.global.unr);
    const man = A.users.find((u) => u.enabled && u.roleIds.length && !u.roleIds.some((r) => strong.has(r)) && !A.groups.some((g) => g.memberIds.includes(u.id) && g.roleIds.some((r) => strong.has(r))));
    const roles = JSON.parse(JSON.stringify(A.roles));
    roles.find((r) => r.id === man.roleIds[0]).global.feat.push("USERS_RIGHTS_SETUP");
    const spare = Object.assign(JSON.parse(JSON.stringify(weakRole)), { id: "8fff0092-0000-4000-8000-000000000002", name: "Лишняя роль 92" });
    const lone = oldCatalog({ hasPassword: false, searchMode: "users", groupFilter: "(cn=VMS*)", dnAttr: "entryDN", rolesForNewUsers: [spare.id, admin.id] });
    const env = await makeEnv({ actAs: man.login, fixturePatch: { access: { roles: roles.concat(spare), catalogs: A.catalogs.concat(lone) } } });
    const drop = { kind: "catalog", id: lone.id, op: "delete" };
    for (const changes of [[drop], [drop, setCatalog(oldCatalog({ host: "other.local" }))]]) {
      const res = await sendChanges(env, changes);
      assert.status(res, 403, "PERMISSION_DENIED", "каталог с ролью администратора");
      assert.eq([res.body.field, res.body.params.id], ["rolesForNewUsers", lone.id], "поле и каталог");
    }
    assert.status(await sendChanges(env, [{ kind: "role", id: spare.id, op: "delete" }]), 200, undefined, "удаление обычной роли");
    assert.eq(searchOf(await catalogOf(env, lone.id)), ["users", "(cn=VMS*)", "entryDN", [admin.id]], "роль администратора осталась");
  }, CATALOG_SEARCH);

  test("Каталог без accessCatalogSearch (0.92.0): новое значение — 422 NOT_SUPPORTED с полем; прежний запрос — 200", async () => {
    const features = FX.reference.capabilities.features.filter((x) => x !== "accessCatalogSearch");
    const env = await makeEnv({ fixturePatch: { reference: { capabilities: { features } } } });
    const res = await sendChanges(env, [setCatalog(oldCatalog({ searchMode: "users" }))]);
    assert.status(res, 422, "NOT_SUPPORTED");
    assert.eq([res.body.field, res.body.params.id], ["searchMode", oldCatalog().id], "поле и каталог");
    assert.status(await sendChanges(env, [setCatalog(oldCatalog())]), 200, undefined, "без новых полей");
    assert.status(await sendChanges(env, [setCatalog(oldCatalog({ searchMode: "groups", groupFilter: "", rolesForNewUsers: [] }))]), 200, undefined, "обычные значения");
  }, CATALOG_SEARCH);

  test("Проверка подключения к каталогу (0.92.0): сохранённый пароль — только прежнему серверу; другой адрес без пароля — 422; не администратору — 403", async () => {
    const env = await makeEnv();
    const c = A.catalogs[0], SECRET = "Ldap-Secret-92";
    const form = { host: c.host, port: c.port, ssl: c.ssl, bindDn: c.bindDn, baseDn: c.baseDn };
    const run = (body, e) => (e || env).call("POST", "/access/catalogs/test", body);
    const before = await env.ok("GET", "/access");
    // Внешний стенд подключается по-настоящему: итог там свой, форма ответа — по контракту
    const kept = await run(Object.assign({ catalogId: c.id }, form));
    assert.status(kept, 200, undefined, "сохранённый пароль");
    assert.eq(typeof kept.body.ok, "boolean", "итог");
    for (const [k, v] of [["host", "evil.local"], ["port", c.port + 1], ["ssl", !c.ssl], ["bindDn", "other@corp.local"]]) {
      const res = await run(Object.assign({ catalogId: c.id }, form, { [k]: v }));
      assert.status(res, 422, "VALIDATION_FAILED", `сменили ${k}`);
      assert.eq([res.body.field, res.body.params.reason], ["password", "required"], `${k}: нужен пароль`);
    }
    assert.status(await run(form), 422, "VALIDATION_FAILED", "новый каталог без пароля");
    const typed = await run(Object.assign({}, form, { host: "evil.local", password: SECRET }));
    assert.status(typed, 200, undefined, "пароль ввели");
    const seen = [typed.body, await env.access(), await env.pages("/journal"), await env.pages("/access/history")];
    assert.ok(!JSON.stringify(seen).includes(SECRET), "пароля нет в ответе, правах, журнале и истории");
    assert.eq((await env.ok("GET", "/access")).version, before.version, "права не изменились");
    assert.status(await run(Object.assign({ catalogId: "bfff9999-0000-4000-8000-000000000000" }, form)), 404, "NOT_FOUND");
    const strong = new Set(A.roles.filter((r) => r.global.unr).map((r) => r.id));
    const man = A.users.find((u) => u.enabled && u.roleIds.some((r) => A.roles.find((x) => x.id === r && !x.global.unr && isStrong(x))) && !u.roleIds.some((r) => strong.has(r)) && !A.groups.some((g) => g.memberIds.includes(u.id) && g.roleIds.some((r) => strong.has(r))))
      || A.users.find((u) => u.enabled && !u.roleIds.some((r) => strong.has(r)) && !A.groups.some((g) => g.memberIds.includes(u.id) && g.roleIds.some((r) => strong.has(r))));
    const denied = await run(Object.assign({ password: SECRET }, form), await makeEnv({ actAs: man.login }));
    assert.status(denied, 403, "PERMISSION_DENIED", "не администратор");
  }, { needs: ["testCatalog", "feature:accessCatalogPassword"] });

  // Люди каталога (0.96.0)
  const CATALOG_USERS = { needs: ["feature:accessCatalogUsers", "feature:accessCatalogs", "listAccessGroups", "listCatalogUsers", "stopCatalogSync", "syncCatalog"] };
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const cat0 = A.catalogs[0];
  const adminRole = A.roles.find((r) => r.global.unr);
  const inGroups = (id) => A.groups.filter((g) => g.memberIds.includes(id));
  const people0 = () => copy(((FX.stand || {}).ldapUsers || {})[cat0.id] || []);
  const withPeople = (people, more, opts) => makeEnv(Object.assign({ fixturePatch: Object.assign({ stand: Object.assign({ ldapUsers: { [cat0.id]: people } }, (more || {}).stand) }, (more || {}).patch) }, opts));
  const userRow = async (env, id) => (await env.pages("/access/users")).find((u) => u.id === id);
  const writeOf = (u, more) => { const { hasPassword, passwordByAdmin, lockedUntil, builtin, loginInvalid, ...rest } = u; return Object.assign(rest, more); };
  const setUser = (value) => ({ kind: "user", id: value.id, op: "set", value });
  const sync = async (env) => {
    await env.ok("POST", `/access/catalogs/${cat0.id}/sync`, { groupId: null });
    if (env.frozen) await env.advance(2);
    return env.until(async () => { const c = await catalogOf(env, cat0.id); return c.status !== "run" && c; }, "синхронизация закончилась");
  };
  // Обычный пользователь не из каталога: без ролей и групп
  const plainUser = A.users.find((u) => u.id !== meId && !u.builtin && !u.catalogId && u.enabled && !u.roleIds.includes(adminRole.id) && !inGroups(u.id).some((g) => g.roleIds.includes(adminRole.id)));
  const managerOf = () => {
    const strong = new Set(A.roles.filter(isStrong).map((r) => r.id));
    const man = A.users.find((u) => u.enabled && u.id !== plainUser.id && !u.catalogId && u.roleIds.length && !(u.roleUntil || {})[u.roleIds[0]] && !u.roleIds.some((r) => strong.has(r)) && !inGroups(u.id).some((g) => g.roleIds.some((r) => strong.has(r))));
    const roles = copy(A.roles);
    roles.find((r) => r.id === man.roleIds[0]).global.feat.push("USERS_RIGHTS_SETUP");
    return { man, roles };
  };

  test("Люди каталога (0.96.0): страницы, поиск, кто есть в системе, фильтр по роли; ошибка чтения — 200 с причиной; не администратору — 403", async () => {
    const env = await makeEnv();
    const url = `/access/catalogs/${cat0.id}/users`;
    const first = await env.ok("GET", `${url}?limit=2`);
    assert.eq([first.items.length, typeof first.nextCursor], [2, "string"], "первая страница");
    const all = await env.pages(url);
    assert.eq(new Set(all.map((x) => x.dn)).size, all.length, "строки не повторяются");
    assert.eq(first.total, all.length, "total — без фильтра");
    const known = all.find((x) => x.userId);
    const user = A.users.find((u) => u.id === known.userId);
    assert.eq(user.catalogId, cat0.id, "userId — пользователь этого каталога");
    assert.ok((await env.pages(`${url}?q=${encodeURIComponent(known.login.toUpperCase())}`)).some((x) => x.dn === known.dn), "поиск без учёта регистра");
    const inside = await env.pages(`${url}?inSystem=true`), outside = await env.pages(`${url}?inSystem=false`);
    assert.ok(inside.every((x) => x.userId) && outside.every((x) => !x.userId), "фильтр «в системе»");
    assert.eq(inside.length + outside.length, all.length, "вместе — все");
    const roleId = (inGroups(user.id).find((g) => g.roleIds.length) || { roleIds: user.roleIds }).roleIds[0];
    const held = await env.pages(`${url}?roleId=${roleId}`);
    assert.ok(held.length && held.every((x) => { const u = A.users.find((y) => y.id === x.userId); return u.roleIds.includes(roleId) || inGroups(u.id).some((g) => g.roleIds.includes(roleId)); }), "фильтр по роли: личной или через группу");
    assert.status(await env.call("GET", "/access/catalogs/bfff9999-0000-4000-8000-000000000000/users"), 404, "NOT_FOUND");
    const broken = await withPeople([], { stand: { ldapErrors: { [cat0.id]: [{ source: "users", reason: "timeout" }] } } });
    const res = await broken.ok("GET", url);
    assert.eq([res.items, res.errors], [[], [{ source: "users", reason: "timeout" }]], "ошибка с источником");
    const denied = await makeEnv({ actAs: plainUser.login });
    assert.status(await denied.call("GET", url), 403, "PERMISSION_DENIED", "не администратор");
  }, CATALOG_USERS);

  test("Синхронизация (0.96.0): создаёт людей подключённых групп, удаляет исчезнувших, занятый логин пропускает; итог — lastResult", async () => {
    const people = people0().filter((p) => A.users.some((u) => u.catalogId === cat0.id && u.login === p.login));
    const gone = people.pop();
    // Исчезнувший — обычный человек, а не администратор
    const group = A.groups.find((g) => g.source && g.source.catalogId === cat0.id && !g.roleIds.includes(adminRole.id));
    people.push({ login: "new.ldap", name: "Новый Человек", dn: "CN=new.ldap,DC=corp,DC=local", groups: [group.source.dn] });
    people.push({ login: plainUser.login.toUpperCase(), name: "Тёзка", dn: "CN=twin,DC=corp,DC=local", groups: [group.source.dn] });
    people.push({ login: "out.ldap", name: "Вне групп", dn: "CN=out.ldap,DC=corp,DC=local", groups: [] });
    const env = await withPeople(people);
    const before = await env.pages("/access/users");
    const expected = before.filter((u) => u.catalogId === cat0.id && !people.some((p) => p.login === u.login)).map((u) => u.login);
    assert.ok(expected.includes(gone.login), "исчезнувший был в системе");
    const c = await sync(env);
    const r = c.lastResult;
    assert.eq([c.status, r.outcome, r.added, r.removed, r.skipped], ["ok", "done", 1, expected.length, 1], "итог");
    const after = await env.pages("/access/users");
    const added = after.find((u) => u.login === "new.ldap");
    assert.eq([added.catalogId, added.ldapLink, added.hasPassword], [cat0.id, { login: "new.ldap", dn: "CN=new.ldap,DC=corp,DC=local" }, false], "создан и связан");
    assert.ok((await env.pages("/access/groups")).find((g) => g.id === group.id).memberIds.includes(added.id), "в подключённой группе");
    assert.ok(!after.some((u) => expected.includes(u.login)), "исчезнувших нет");
    const dead = before.filter((u) => expected.includes(u.login)).map((u) => u.id);
    assert.ok((await env.pages("/access/groups")).every((g) => !g.memberIds.some((id) => dead.includes(id))), "и в группах их нет");
    assert.ok(!after.some((u) => u.login === "out.ldap"), "вне подключённых групп не создан");
    assert.eq((await userRow(env, plainUser.id)).catalogId, null, "локальный пользователь не тронут");
    assert.eq(after.filter((u) => !u.catalogId).length, before.filter((u) => !u.catalogId).length, "локальные пользователи на месте");
    const again = await sync(env);
    assert.eq([again.lastResult.added, again.lastResult.updated, again.lastResult.removed], [0, 0, 0], "повтор ничего не меняет");
  }, CATALOG_USERS);

  test("Синхронизация (0.96.0): каталог с ошибкой, неполный или пустой — err, никто не удалён и не создан", async () => {
    const cut = people0().slice(0, 1);
    const cases = [
      [cut, [{ source: "groups", reason: "partial" }]],
      [cut, [{ source: "users", reason: "timeout" }]],
      [[], []],
    ];
    for (const [people, errors] of cases) {
      const env = await withPeople(people, { stand: { ldapErrors: { [cat0.id]: errors } } });
      const before = (await env.pages("/access/users")).map((u) => u.id);
      const c = await sync(env);
      assert.eq([c.status, c.lastResult.outcome, c.lastResult.errors, c.lastResult.removed], ["err", "failed", errors, 0], "итог");
      assert.ok(c.message, "причина словами");
      assert.eq((await env.pages("/access/users")).map((u) => u.id), before, "пользователи те же");
    }
  }, CATALOG_USERS);

  test("Синхронизация (0.96.0): запустившего, встроенного и последнего администратора не удаляет, хотя в каталоге их нет", async () => {
    const people = people0().slice(0, 3);
    const users = copy(A.users);
    const inCatalog = (u) => Object.assign(u, { catalogId: cat0.id, ldapLink: { login: `gone.${u.login}`, dn: `CN=gone.${u.login},DC=corp,DC=local` } });
    inCatalog(users.find((u) => u.id === meId));
    const built = inCatalog(Object.assign(users.find((u) => u.id === plainUser.id), { builtin: true }));
    const env = await withPeople(people, { patch: { access: { users } } });
    const c = await sync(env);
    const kept = Object.fromEntries(c.lastResult.changes.filter((x) => x.change === "kept").map((x) => [x.userId, x.reason]));
    assert.eq([kept[meId], kept[built.id]], ["self", "builtin"], "причины");
    const left = await env.pages("/access/users");
    assert.ok(left.some((u) => u.id === meId) && left.some((u) => u.id === built.id), "на месте");
    assert.eq((await env.ok("GET", "/me")).userId, meId, "сессия жива");
    // Последний администратор — один, он из каталога, и запустил не он; обычный пользователь рядом — не «последний администратор»
    const { man, roles } = managerOf();
    const alone = copy(A.users), groups = copy(A.groups).map((g) => Object.assign(g, { roleIds: g.roleIds.filter((r) => r !== adminRole.id) }));
    const last = alone.find((u) => u.id === plainUser.id), usual = alone.find((u) => u.id !== last.id && u.id !== man.id && u.id !== meId && !u.builtin);
    alone.forEach((u) => (u.roleIds = u.roleIds.filter((r) => r !== adminRole.id)));
    Object.assign(inCatalog(last), { enabled: true, expiresDate: null, roleIds: [adminRole.id], roleUntil: {} });
    inCatalog(usual);
    const foreign = Object.assign(alone.find((u) => ![last.id, usual.id, man.id, meId].includes(u.id) && !u.builtin), { catalogId: "bfff9999-0000-4000-8000-0000000000ca" });
    const other = Object.assign(copy(cat0), { id: foreign.catalogId, name: "other.local" });
    const single = await withPeople(people, { patch: { access: { users: alone, groups, roles, catalogs: [...copy(A.catalogs), other] } } }, { actAs: man.login });
    const done = (await sync(single)).lastResult;
    assert.eq(done.changes.find((x) => x.userId === last.id), { change: "kept", login: last.login, name: last.name, userId: last.id, reason: "lastAdmin" }, "последний администратор");
    assert.eq((done.changes.find((x) => x.userId === usual.id) || {}).change, "removed", "обычный удалён");
    assert.ok((await single.pages("/access/users")).some((u) => u.id === foreign.id), "человек другого каталога на месте");
  }, CATALOG_USERS);

  test("Остановка синхронизации (0.96.0): ничего не изменено, состояние прежнее, итог — stopped; не идёт — 200; не администратору — 403", async () => {
    const env = await withPeople(people0().slice(0, 1));
    const before = (await env.pages("/access/users")).map((u) => u.id);
    const { lastSyncAt } = await catalogOf(env, cat0.id);
    await env.ok("POST", `/access/catalogs/${cat0.id}/sync`, { groupId: null });
    const c = await env.ok("POST", `/access/catalogs/${cat0.id}/sync/stop`);
    assert.eq([c.status, c.lastSyncAt, c.lastResult.outcome], [cat0.status, lastSyncAt, "stopped"], "остановлена");
    if (env.frozen) await env.advance(5);
    assert.eq((await env.pages("/access/users")).map((u) => u.id), before, "пользователи те же");
    assert.eq((await env.pages("/access/groups")).map((g) => g.source && g.source.status), A.groups.map((g) => g.source && g.source.status), "группы — в прежнем состоянии");
    assert.status(await env.call("POST", `/access/catalogs/${cat0.id}/sync/stop`), 200, undefined, "не идёт");
    assert.status(await env.call("POST", "/access/catalogs/bfff9999-0000-4000-8000-000000000000/sync/stop"), 404, "NOT_FOUND");
    const denied = await makeEnv({ actAs: plainUser.login });
    assert.status(await denied.call("POST", `/access/catalogs/${cat0.id}/sync/stop`), 403, "PERMISSION_DENIED", "не администратор");
    // Каталог целиком удаляет людей: его запускает тот, кто управляет пользователями. Группу — как раньше
    assert.status(await denied.call("POST", `/access/catalogs/${cat0.id}/sync`, { groupId: null }), 403, "PERMISSION_DENIED", "запуск целиком");
    const group = A.groups.find((g) => g.source && g.source.catalogId === cat0.id);
    if (group) assert.status(await denied.call("POST", `/access/catalogs/${cat0.id}/sync`, { groupId: group.id }), 202, undefined, "одна группа");
    const { man, roles } = managerOf();
    const managed = await makeEnv({ actAs: man.login, fixturePatch: { access: { roles } } });
    assert.status(await managed.call("POST", `/access/catalogs/${cat0.id}/sync`, { groupId: null }), 202, undefined, "управляющий");
  }, CATALOG_USERS);

  test("Связь с записью каталога (0.96.0): пароль снят, запрос без поля её не стирает, отвязать — с новым паролем; себя, встроенного и занятую запись — нельзя", async () => {
    const env = await makeEnv();
    const free = (await env.pages(`/access/catalogs/${cat0.id}/users?inSystem=false`)).filter((x) => !x.takenBy)[0];
    const ldapLink = { login: free.login, dn: free.dn };
    const u = await userRow(env, plainUser.id);
    assert.status(await sendChanges(env, [setUser(writeOf(u, { catalogId: cat0.id, ldapLink }))]), 200, undefined, "связан");
    const tied = await userRow(env, u.id);
    assert.eq([tied.login, tied.ldapLink, tied.hasPassword, tied.roleIds], [u.login, ldapLink, false, u.roleIds], "логин и роли прежние, пароля нет");
    const { ldapLink: gone, ...old } = writeOf(tied, { name: "Другое имя" });
    assert.status(await sendChanges(env, [setUser(old)]), 200, undefined, "прежний клиент");
    assert.eq((await userRow(env, u.id)).ldapLink, ldapLink, "связь осталась");
    const other = A.users.find((x) => x.id !== u.id && x.id !== meId && !x.builtin && !x.catalogId);
    const busy = await sendChanges(env, [setUser(writeOf(await userRow(env, other.id), { catalogId: cat0.id, ldapLink }))]);
    assert.status(busy, 409, "LOGIN_TAKEN", "запись занята");
    assert.eq([busy.body.field, busy.body.params.id], ["ldapLink", other.id], "поле и пользователь");
    const spare = { login: "spare.ldap", dn: "CN=spare.ldap,DC=corp,DC=local" };
    assert.status(await sendChanges(env, [setUser(writeOf(await userRow(env, meId), { catalogId: cat0.id, ldapLink: spare }))]), 409, "SELF_LOCKOUT", "себя");
    assert.status(await sendChanges(env, [setUser(writeOf(await userRow(env, other.id), { ldapLink: spare }))]), 422, "VALIDATION_FAILED", "без каталога");
    const users = copy(A.users);
    users.find((x) => x.id === other.id).builtin = true;
    const fixed = await makeEnv({ fixturePatch: { access: { users } } });
    assert.status(await sendChanges(fixed, [setUser(writeOf(await userRow(fixed, other.id), { catalogId: cat0.id, ldapLink: spare }))]), 409, "BUILTIN", "встроенного");
    assert.status(await sendChanges(env, [setUser(writeOf(await userRow(env, u.id), { catalogId: null, ldapLink: null, password: "Qwerty-96-pass" }))]), 200, undefined, "отвязан");
    const back = await userRow(env, u.id);
    assert.eq([back.catalogId, back.ldapLink, back.hasPassword], [null, undefined, true], "локальный, с паролем");
    // Прежний клиент удаляет каталог, а людей оставляет: вернул прочитанную связь с catalogId: null
    const left = await makeEnv();
    assert.status(await sendChanges(left, [setUser(writeOf(u, { catalogId: cat0.id, ldapLink }))]), 200, undefined, "связан ещё раз");
    assert.status(await sendChanges(left, [setUser(writeOf(await userRow(left, u.id), { catalogId: null }))]), 200, undefined, "прежняя связь без каталога");
    const plain = await userRow(left, u.id);
    assert.eq([plain.catalogId, plain.ldapLink], [null, undefined], "связь снята");
    // Пароль снимает и новая связь в том же каталоге: прежний клиент мог перевести туда человека с паролем
    const users2 = copy(A.users);
    Object.assign(users2.find((x) => x.id === u.id), { catalogId: cat0.id, hasPassword: true });
    const moved = await makeEnv({ fixturePatch: { access: { users: users2 } } });
    assert.status(await sendChanges(moved, [setUser(writeOf(await userRow(moved, u.id), { ldapLink }))]), 200, undefined, "связан в своём каталоге");
    assert.eq((await userRow(moved, u.id)).hasPassword, false, "пароля нет");
    // Занятую запись не отдать и тому, у кого связь не названа: его логин равен ей
    const twin = Object.assign(writeOf(u, { id: "bfff9999-0000-4000-8000-00000000000a", login: ldapLink.login, catalogId: cat0.id, roleIds: [], roleUntil: {} }));
    const clash = await sendChanges(moved, [setUser(twin)]);
    assert.status(clash, 409, "LOGIN_TAKEN", "новый пользователь с логином занятой записи");
    assert.eq(clash.body.params.id, twin.id, "кто");
  }, CATALOG_USERS);

  test("Связь с записью каталога (0.96.0): управляющий не связывает, не меняет связь и не отвязывает — 403; каталог, через который входит администратор, не меняет", async () => {
    const { man, roles } = managerOf();
    const users = copy(A.users);
    const tied = users.find((u) => u.catalogId === cat0.id && !inGroups(u.id).some((g) => g.roleIds.some((r) => isStrong(roles.find((x) => x.id === r)))));
    tied.ldapLink = { login: tied.login, dn: `CN=${tied.login},DC=corp,DC=local` };
    const env = await makeEnv({ actAs: man.login, fixturePatch: { access: { roles, users } } });
    const spare = { login: "spare.ldap", dn: "CN=spare.ldap,DC=corp,DC=local" };
    const local = users.find((u) => !u.catalogId && u.id !== man.id && !u.builtin && !u.roleIds.some((r) => isStrong(roles.find((x) => x.id === r))) && !inGroups(u.id).some((g) => g.roleIds.some((r) => isStrong(roles.find((x) => x.id === r)))));
    const row = async (id, more) => setUser(writeOf(await userRow(env, id), more));
    for (const [name, change] of [
      ["связать", await row(local.id, { catalogId: cat0.id, ldapLink: spare })],
      ["сменить", await row(tied.id, { ldapLink: spare })],
      ["отвязать", await row(tied.id, { catalogId: null, ldapLink: null })],
    ]) {
      const res = await sendChanges(env, [change]);
      assert.status(res, 403, "PERMISSION_DENIED", name);
      assert.eq(res.body.field, "ldapLink", `${name}: поле`);
    }
    const fresh = { id: "bfff9999-0000-4000-8000-00000000000b", login: "fresh.ldap" };
    for (const [name, changes] of [
      ["новый пользователь сразу со связью", [await row(local.id, { ...fresh, catalogId: cat0.id, ldapLink: spare })]],
      ["удалить и создать снова", [{ kind: "user", id: tied.id, op: "delete" }, await row(tied.id, { ldapLink: spare })]],
      ["прежний клиент снимает каталог", [await row(tied.id, { catalogId: null })]],
    ]) assert.status(await sendChanges(env, changes), 403, "PERMISSION_DENIED", name);
    assert.status(await sendChanges(env, [await row(tied.id, { name: "Другое имя" })]), 200, undefined, "прочее — можно");
    const chief = copy(users), adm = chief.find((u) => u.id !== meId && u.id !== man.id && u.enabled && (u.roleIds.includes(adminRole.id) || inGroups(u.id).some((g) => g.roleIds.includes(adminRole.id))));
    // Связь не названа: логин в каталоге равен логину, вход — так же через каталог
    adm.catalogId = cat0.id;
    delete adm.ldapLink;
    const guarded = await makeEnv({ actAs: man.login, fixturePatch: { access: { roles, users: chief } } });
    const name = setUser(writeOf(await userRow(guarded, local.id), { name: "Другое имя" }));
    assert.status(await sendChanges(guarded, [name, setCatalog(Object.assign(copy(await catalogOf(guarded, cat0.id)), { host: "evil.local" }))]), 403, "PERMISSION_DENIED", "адрес каталога администратора");
    assert.status(await sendChanges(guarded, [name]), 200, undefined, "без каталога");
  }, CATALOG_USERS);

  test("Расписание каталога (0.96.0): выключить, период, сервер; запрос без полей их не стирает; период вне предела и чужой сервер — 422; по периоду каталог синхронизируется сам", async () => {
    const env = await makeEnv();
    const put = async (schedule) => { const c = copy(await catalogOf(env, cat0.id)); return sendChanges(env, [setCatalog(Object.assign(c, { schedule }))]); };
    const base = cat0.schedule, now = async () => catalogOf(env, cat0.id);
    assert.status(await put(Object.assign({}, base, { enabled: false })), 200);
    assert.eq([(await now()).schedule.enabled, (await now()).nextSyncAt], [false, null], "выключена");
    assert.status(await put(base), 200, undefined, "прежний клиент");
    assert.eq((await now()).schedule.enabled, false, "осталась выключенной");
    assert.status(await put(Object.assign({}, base, { enabled: true })), 200);
    assert.ok(Date.parse((await now()).nextSyncAt) > env.now, "включили — время по дням");
    const server = FX.servers[0].id;
    assert.status(await put(Object.assign({}, base, { enabled: true, periodMinutes: 10, serverId: server })), 200);
    const set = await now();
    assert.eq([set.schedule.periodMinutes, set.schedule.serverId], [10, server], "период и сервер");
    const left = Date.parse(set.nextSyncAt) - env.now;
    assert.ok(left > 0 && left <= 600000 + 1000, "следующая — через период");
    assert.status(await put(Object.assign({}, base, { periodMinutes: 9 })), 422, "VALIDATION_FAILED", "меньше 10 минут");
    assert.status(await put(Object.assign({}, base, { periodMinutes: 10081 })), 422, "VALIDATION_FAILED", "больше 7 дней");
    const alien = await put(Object.assign({}, base, { serverId: "2fff9999-0000-4000-8000-000000000000" }));
    assert.status(alien, 422, "VALIDATION_FAILED", "сервера нет");
    assert.eq(alien.body.field, "schedule.serverId", "поле");
    if (env.frozen) {
      await env.advance(602);
      const auto = await now();
      assert.eq([auto.status, auto.lastResult.outcome], ["ok", "done"], "синхронизирован сам");
      assert.ok(Date.parse(auto.nextSyncAt) > Date.parse(auto.lastSyncAt), "следующая назначена");
    }
    assert.status(await put(Object.assign({}, base, { periodMinutes: null, serverId: null })), 200);
    const off = (await now()).schedule;
    assert.eq([off.periodMinutes, off.serverId], [undefined, undefined], "null снимает");
  }, CATALOG_USERS);

  test("Без accessCatalogUsers (0.96.0): новое значение — 422 NOT_SUPPORTED с полем; прежний запрос — 200; синхронизация людей не меняет", async () => {
    const features = FX.reference.capabilities.features.filter((x) => x !== "accessCatalogUsers");
    const env = await withPeople(people0().slice(0, 1), { patch: { reference: { capabilities: { features } } } });
    const u = await userRow(env, plainUser.id);
    const tie = await sendChanges(env, [setUser(writeOf(u, { catalogId: cat0.id, ldapLink: { login: "x", dn: "" } }))]);
    assert.status(tie, 422, "NOT_SUPPORTED");
    assert.eq([tie.body.field, tie.body.params.id], ["ldapLink", u.id], "связь");
    const c = await catalogOf(env, cat0.id);
    for (const more of [{ enabled: false }, { periodMinutes: 60 }, { serverId: FX.servers[0].id }]) {
      const res = await sendChanges(env, [setCatalog(Object.assign(copy(c), { schedule: Object.assign({}, c.schedule, more) }))]);
      assert.status(res, 422, "NOT_SUPPORTED");
      assert.eq(res.body.field, `schedule.${Object.keys(more)[0]}`, "поле расписания");
    }
    assert.status(await sendChanges(env, [setCatalog(Object.assign(copy(c), { schedule: Object.assign({}, c.schedule, { enabled: true, periodMinutes: null, serverId: null }) }))]), 200, undefined, "обычные значения");
    const before = (await env.pages("/access/users")).map((x) => x.id);
    const done = await sync(env);
    assert.eq([done.status, done.lastResult], ["ok", undefined], "как до 0.96.0");
    assert.eq((await env.pages("/access/users")).map((x) => x.id), before, "пользователи те же");
  }, CATALOG_USERS);

  // Группы необязательны (0.77.0, запрос ngp 113040Z, п. 1): система без listAccessGroups групп не хранит
  test("Группы без listAccessGroups (0.77.0): группа в POST /access/apply — 422 NOT_SUPPORTED, field changes; без групп — 200", async () => {
    const operations = FX.reference.capabilities.operations.filter((x) => x !== "listAccessGroups");
    const env = await makeEnv({ fixturePatch: { reference: { capabilities: { operations } }, access: { groups: [] } } });
    // Снимок без чтения групп: стенд этого теста /access/groups не объявил
    const base = Object.assign(JSON.parse(JSON.stringify(await env.ok("GET", "/access"))), { users: await env.pages("/access/users"), groups: [], history: [], cellHistory: [] });
    const send = (d) => env.call("POST", "/access/apply", { version: base.version, changes: changesOf(base, d), history: [], cellHistory: [] });
    const d = JSON.parse(JSON.stringify(base));
    d.groups = [{ id: "9fff0002-0000-4000-8000-000000000001", name: "Смена А", comment: "", roleIds: [], rolesUntil: null, memberIds: [], source: null }];
    const res = await send(d);
    assert.status(res, 422, "NOT_SUPPORTED", "группа");
    assert.eq(res.body.field, "changes", "поле");
    d.groups = [];
    d.users.find((u) => u.id !== meId).name = "Без групп";
    assert.status(await send(d), 200, undefined, "правка без групп");
  }, { needs: ["kind:camera", "listAccessGroups"] });

  test("Части прав: возможности нет — 422 NOT_SUPPORTED с полем; значение по умолчанию проходит", async () => {
    const env = await makeEnv({ fixturePatch: { reference: { capabilities: { features: [] } }, access: { catalogs: [], groups: [] } } });
    const base = await env.access();
    const fresh = () => {
      const a = JSON.parse(JSON.stringify(base));
      a.users.forEach((u) => { u.webSessions = 0; u.mobileSessions = 0; u.catalogId = null; u.roleUntil = {}; delete u.syncedGroupId; });
      a.roles.forEach((r) => {
        r.loginSchedule = 0;
        r.supervision = { roleId: null, login: false, export: false };
        r.global.depth = 0;
        r.global.restr = {};
        if (!r.global.unr) r.global.ur = r.global.feat.includes("USERS_RIGHTS_SETUP") ? "ALL" : "NO";
      });
      return { roles: a.roles, users: a.users, groups: a.groups, catalogs: a.catalogs };
    };
    const send = (d) => apply(env, d, { base });
    const role = (d) => d.roles.find((r) => !r.global.unr);
    const cases = [
      ["global.depth", (d) => (role(d).global.depth = 24)],
      ["global.restr", (d) => (role(d).global.restr = { watermark: true })],
      ["global.ur", (d) => (role(d).global.ur = "ALL")],
      ["loginSchedule", (d) => (role(d).loginSchedule = 1)],
      ["supervision", (d) => (role(d).supervision.login = true)],
      ["webSessions", (d) => (d.users[0].webSessions = 2)],
      ["mobileSessions", (d) => (d.users[0].mobileSessions = 2)],
      ["roleUntil", (d) => (d.users[0].roleUntil = { [role(d).id]: "2099-01-01" })],
    ];
    for (const [field, spoil] of cases) {
      const d = fresh();
      spoil(d);
      const res = await send(d);
      assert.status(res, 422, "NOT_SUPPORTED", field);
      assert.eq(res.body.field, field, "путь поля");
    }
    assert.status(await send(fresh()), 200);
  }, { needs: ["kind:camera"] });

  test("Расписание входа роли: ставится и снимается; запрос без scheduleId его не меняет; чужой id и встроенная роль — отказ", async () => {
    const env = await makeEnv();
    const version = async () => (await env.access()).version;
    const rowOf = async (id) => (await env.call("GET", "/access")).body.roles.find((r) => r.id === id);
    const send = async (value) => env.call("POST", "/access/apply", { version: await version(), changes: [{ kind: "role", id: value.id, op: "set", value }], history: [], cellHistory: [] });
    const list = (await env.call("GET", "/schedules")).body.items;
    const week = list.find((s) => !s.builtin);
    const start = (await env.call("GET", "/access")).body.roles;
    const role = start.find((r) => !r.global.unr);
    assert.status(await send(Object.assign({}, role, { scheduleId: week.id })), 200);
    assert.eq((await rowOf(role.id)).scheduleId, week.id, "расписание записано");
    // Клиент до 0.89.0 поля не знает: правка комментария расписание не снимает
    const { scheduleId, ...old } = await rowOf(role.id);
    assert.status(await send(Object.assign({}, old, { comment: "Правка старым клиентом" })), 200);
    const kept = await rowOf(role.id);
    assert.eq(kept.comment, "Правка старым клиентом", "комментарий");
    assert.eq(kept.scheduleId, week.id, "расписание осталось");
    const { scheduleId: gone, objectAccessCount, ...bare } = kept;
    const again = await env.call("POST", "/access/apply", { version: await version(), changes: [{ kind: "role", id: role.id, op: "delete" }, { kind: "role", id: role.id, op: "set", value: Object.assign({ objectAccessCount }, bare) }], history: [], cellHistory: [] });
    assert.status(again, 200);
    assert.eq((await rowOf(role.id)).scheduleId, week.id, "удалить и записать снова в одном пакете — расписание осталось");
    assert.status(await send(Object.assign({}, kept, { scheduleId: null })), 200);
    assert.ok(!(await rowOf(role.id)).scheduleId, "расписание снято");
    const miss = await send(Object.assign({}, kept, { scheduleId: "9fff0009-0000-4000-8000-000000000009" }));
    assert.status(miss, 422, "VALIDATION_FAILED");
    assert.eq(miss.body.field, "scheduleId", "путь поля");
    const builtin = await send(Object.assign({}, start.find((r) => r.global.unr), { scheduleId: week.id }));
    assert.status(builtin, 409, "BUILTIN");
  }, { needs: ["feature:accessRoleSchedule", "listSchedules"] });

  test("Расписание входа роли: без возможности — 422 NOT_SUPPORTED; роль без поля проходит, как раньше", async () => {
    // Система без возможности идёт как есть: ей этот отказ и нужен (ngp, ответ на запрос 120547Z, п. 5)
    const own = ApiTest.caps().features;
    const env = await makeEnv(own.includes("accessRoleSchedule") ? { fixturePatch: { reference: { capabilities: { features: own.filter((f) => f !== "accessRoleSchedule") } } } } : {});
    const a = (await env.call("GET", "/access")).body;
    const role = a.roles.find((r) => !r.global.unr);
    const week = FX.schedules.find((s) => !s.builtin);
    const send = (value) => env.call("POST", "/access/apply", { version: a.version, changes: [{ kind: "role", id: role.id, op: "set", value }], history: [], cellHistory: [] });
    const res = await send(Object.assign({}, role, { scheduleId: week.id }));
    assert.status(res, 422, "NOT_SUPPORTED");
    assert.eq(res.body.field, "scheduleId", "путь поля");
    const unknown = await send(Object.assign({}, role, { scheduleId: "9fff0009-0000-4000-8000-000000000009" }));
    assert.status(unknown, 422, "NOT_SUPPORTED");
    const same = await send(Object.assign({}, role, { comment: "Без расписания" }));
    assert.status(same, 200);
    assert.ok(!("scheduleId" in same.body.access.roles.find((r) => r.id === role.id)), "поля в ответе нет");
  }, { needs: ["applyAccess", "listSchedules"] });

  test("Расписание входа роли: удалённое расписание — «Никогда», а не «в любое время»; версия прав растёт", async () => {
    const env = await makeEnv();
    const a = (await env.call("GET", "/access")).body;
    const role = a.roles.find((r) => !r.global.unr);
    const list = (await env.call("GET", "/schedules")).body.items;
    const { id, version, builtin, ...body } = list.find((s) => !s.builtin);
    const made = (await env.call("POST", "/schedules", Object.assign({}, body, { name: "Вход смены", owner: null }))).body;
    const set = await env.call("POST", "/access/apply", { version: a.version, changes: [{ kind: "role", id: role.id, op: "set", value: Object.assign({}, role, { scheduleId: made.id }) }], history: [], cellHistory: [] });
    assert.status(set, 200);
    const seen = [];
    const stop = ApiTest.subscribeForTest((m) => m.type === "entity.changed" && m.kind === "access" && seen.push(m));
    await ApiTest.settle();
    assert.status(await env.call("DELETE", `/schedules/${made.id}`, undefined, { "If-Match": `"${made.version}"` }), 204);
    await ApiTest.settle();
    stop();
    assert.eq(seen.length, 1, "событие о правах");
    const after = (await env.call("GET", "/access")).body;
    assert.eq(after.roles.find((r) => r.id === role.id).scheduleId, list.find((s) => s.builtin && s.kind === "never").id, "расписание входа");
    assert.ok(after.version !== set.body.access.version, "версия прав");
    // Встроенного «Никогда» нет — удалить нельзя: роль осталась бы без расписания, то есть со входом в любое время
    if (!env.builtin) return;
    const bare = await makeEnv({ fixturePatch: { schedules: FX.schedules.filter((s) => s.kind !== "never"), access: { roles: FX.access.roles.map((r) => (r.id === role.id ? Object.assign({}, r, { scheduleId: id }) : r)) } } });
    const refused = await bare.call("DELETE", `/schedules/${id}`, undefined, { "If-Match": await bare.etag(`/schedules/${id}`) });
    assert.status(refused, 409, "IN_USE");
    assert.eq(refused.body.params.usedBy.map((x) => `${x.kind}:${x.id}`).join(), `role:${role.id}`, "кто держит");
  }, { needs: ["feature:accessRoleSchedule", "listSchedules", "deleteSchedule"] });

  // Уровни класса cam без ONLY_ARCHIVE: и в описаниях видов, и в справочнике
  const camLess = (levels) => levels.filter((x) => x !== "ONLY_ARCHIVE");
  const withoutLevel = () => ({
    kinds: FX.kinds.map((k) => (k.access && k.access.class === "cam" ? Object.assign({}, k, { access: Object.assign({}, k.access, { levels: camLess(k.access.levels) }) }) : k)),
    reference: { access: { levels: { cam: camLess(FX.reference.access.levels.cam) } } },
  });

  test("Справочник: уровень, класс, функция, запрет, плагин вне описаний видов и reference.access — 422 NOT_SUPPORTED", async () => {
    const env = await makeEnv({ fixturePatch: withoutLevel() });
    const cases = [
      ["folderAccess.cam", (r) => (r.folderAccess[FX.domains[0].id] = { cam: "ONLY_ARCHIVE" })],
      ["objectAccess.cam", (r) => (r.objectAccess[FX.devices.find((x) => x.type === "camera").id] = { cam: "ONLY_ARCHIVE" })],
      ["kindAccess.cam", (r) => (r.kindAccess.cam = "ONLY_ARCHIVE")],
      ["kindAccess.no-such", (r) => (r.kindAccess["no-such"] = "view")],
      ["kindAccess.security_controller", (r) => (r.kindAccess.security_controller = "FULL")],
      ["global.feat", (r) => r.global.feat.push("NO_SUCH_FEATURE")],
      ["objectAccess", (r) => (r.objectAccess["plug:no-such"] = {})],
    ];
    for (const [field, spoil] of cases) {
      const d = draft();
      d.roles.filter((r) => !r.global.unr).forEach((r) => {
        if (r.kindAccess.cam === "ONLY_ARCHIVE") r.kindAccess.cam = "FORBID";
        [r.folderAccess, r.objectAccess].forEach((m) => Object.values(m).forEach((row) => { if (row.cam === "ONLY_ARCHIVE") row.cam = "FORBID"; }));
      });
      spoil(d.roles.find((r) => !r.global.unr));
      const res = await apply(env, d);
      assert.status(res, 422, "NOT_SUPPORTED", field);
      assert.eq(res.body.field, field, "путь поля");
    }
  }, { needs: ["kind:camera"] });

  /* ----- Права по описаниям видов: Role.kindAccess, классы и уровни из UnitKind.access, право команды и предметного API ----- */

  const kindOf = (code) => FX.kinds.find((k) => k.kind === code);
  const classesOf = (k) => (k.access ? [k.access].concat(k.access.also || []) : []);
  // Роль и человек с одной этой ролью: правки роли — поверх «Аудитора» без прав
  const NEW_ROLE = "8fff0001-0000-4000-8000-000000000001", NEW_USER = "9fff0002-0000-4000-8000-000000000002";
  const asRole = (over, patch) => {
    const base = A.roles.find((r) => !r.global.unr && !Object.keys(r.folderAccess).length);
    const role = Object.assign(JSON.parse(JSON.stringify(base)), { id: NEW_ROLE, name: "Проверка прав" }, over);
    const user = Object.assign(JSON.parse(JSON.stringify(A.users.find((u) => u.id !== meId))), { id: NEW_USER, login: "rights-check", name: "Проверка прав", roleIds: [NEW_ROLE], roleUntil: {}, enabled: true, expiresDate: null });
    return makeEnv({ actAs: user.login, fixturePatch: Object.assign({ access: { roles: A.roles.concat([role]), users: A.users.concat([user]) } }, patch || {}) });
  };

  test("Роль: kindAccess {класс: уровень} вместо dCam, dSens…; уровни не беднеют — классы и уровни из описаний видов, tel — дополнительный класс камеры", async () => {
    const env = await makeEnv();
    const a = await env.access();
    const cam = await env.ok("GET", "/kinds/camera");
    assert.eq([cam.access.class, (cam.access.also || []).map((x) => x.class)], ["cam", ["tel"]], "камера: основной класс cam, дополнительный tel");
    const ref = FX.reference.access;
    Object.entries(ref.levels).forEach(([cls, levels]) => FX.kinds.forEach((k) => classesOf(k).filter((x) => x.class === cls).forEach((x) =>
      assert.eq(x.levels, levels, `уровни класса ${cls} у вида ${k.kind} — те же, что в справочнике`))));
    ref.defaults.forEach((d) => assert.ok(ref.levels[d.levels], "у класса умолчания есть уровни: " + d.key));
    a.roles.forEach((r) => {
      assert.ok(!Object.keys(r.global).some((k) => /^d[A-Z]/.test(k)), "в global нет умолчаний dCam…: " + r.name);
      Object.entries(r.kindAccess).forEach(([cls, v]) => assert.ok((ref.levels[cls] || []).includes(v), `${r.name}: ${cls} = ${v} — уровень класса`));
    });
    const op = a.roles.find((r) => r.name === "Оператор");
    assert.eq([op.kindAccess.cam, op.kindAccess.tel, op.kindAccess.relay], ["MON", "LOW", "FORBID"], "умолчания роли — по классам");
    assert.ok(Object.keys(op.folderAccess).every((k) => FX.units.some((u) => u.uid === k && ["folder", "domain"].includes(u.kind))), "folderAccess — по uid папки или домена");
  }, { needs: ["class:tel"] });

  test("Команда объекта: право — уровень класса вида (ActionDescriptor.right); роль с kindAccess security_controller=view не может ARM — 403", async () => {
    const ctrl = FX.units.find((u) => u.kind === "security_controller/CONTROLLER" && u.status.link === "online");
    const arm = kindOf(ctrl.kind).actions.find((x) => x.id === "ARM");
    assert.eq(arm.right, { level: "edit" }, "ARM нужен уровень edit класса вида");
    const view = await asRole({ kindAccess: { security_controller: "view" } });
    const no = await view.call("POST", `/units/${ctrl.uid}/actions/ARM`, { params: {} });
    assert.status(no, 403, "PERMISSION_DENIED", "view ниже edit");
    assert.eq(no.body.params.right, { class: "security_controller", level: "edit" }, "какое право нужно");
    assert.eq((await view.ok("GET", `/units/${ctrl.uid}`)).status.observed.armed, false, "команда не выполнена");
    const none = await asRole({ kindAccess: {} });
    assert.status(await none.call("POST", `/units/${ctrl.uid}/actions/ARM`, { params: {} }), 403, "PERMISSION_DENIED", "уровня класса нет — права нет");
    const edit = await asRole({ kindAccess: { security_controller: "edit" } });
    assert.status(await edit.call("POST", `/units/${ctrl.uid}/actions/ARM`, { params: {} }), 200, null, "edit — можно");
    const own = await asRole({ kindAccess: { security_controller: "view" }, objectAccess: { [ctrl.uid]: { security_controller: "admin" } } });
    assert.status(await own.call("POST", `/units/${ctrl.uid}/actions/ARM`, { params: {} }), 200, null, "исключение объекта по uid поднимает уровень");
    const low = await asRole({ kindAccess: { security_controller: "admin" }, objectAccess: { [ctrl.uid]: { security_controller: "view" } } });
    assert.status(await low.call("POST", `/units/${ctrl.uid}/actions/ARM`, { params: {} }), 403, "PERMISSION_DENIED", "и опускает");
    const folder = (ctrl.folders || [])[0];
    if (folder) {
      const f = await asRole({ kindAccess: { security_controller: "view" }, folderAccess: { [folder]: { security_controller: "edit" } } });
      assert.status(await f.call("POST", `/units/${ctrl.uid}/actions/ARM`, { params: {} }), 200, null, "папка по uid даёт уровень своим объектам");
    }
  }, { needs: ["runUnitAction", "kind:security_controller/CONTROLLER"] });

  test("PTZ — как в базе: путь /units/{uid}/ptz правом роли не судится (у камеры нет apiRights); вид, объявивший apiRights, — 403 по классу", async () => {
    const env = await makeEnv();
    const c = (await env.pages("/units?kind=camera&limit=1000")).find((u) => u.properties.ptz && u.status.link === "online");
    assert.ok(!("apiRights" in kindOf("camera")), "у камеры права на пути профилей нет — в базе PTZ не судится");
    const low = await asRole({ kindAccess: { cam: "FULL", tel: "NO" } });
    assert.status(await low.call("PUT", `/units/${c.uid}/ptz`, { pan: 0.5, ttlSec: 3 }), 200, null, "tel NO — PTZ как в базе");
    // Механизм: вид объявляет право профиля — сервер судит его по классу вида
    const need = { class: "tel", level: "LOWEST" };
    const kinds = FX.kinds.map((k) => (k.kind === "camera" ? Object.assign({}, k, { apiRights: { "vms.ptz/1": need } }) : k));
    const judged = await asRole({ kindAccess: { cam: "FULL", tel: "NO" } }, { kinds });
    const no = await judged.call("PUT", `/units/${c.uid}/ptz`, { pan: 0.5, ttlSec: 3 });
    assert.status(no, 403, "PERMISSION_DENIED", "камеры — да, телеметрии нет");
    assert.eq(no.body.params.right, need, "какое право нужно");
    assert.status(await judged.call("PUT", `/units/${c.uid}/presets/1`, { name: "Вход" }), 403, "PERMISSION_DENIED", "пресеты — тоже PTZ");
    const ok = await asRole({ kindAccess: { cam: "MON", tel: "LOWEST" } }, { kinds });
    assert.status(await ok.call("PUT", `/units/${c.uid}/ptz`, { pan: 0.5, ttlSec: 3 }), 200, null, "tel с LOWEST — можно");
  }, { needs: ["putUnitPtz", "implements:vms.ptz/1", "class:tel"] });

  test("Живое видео и разговор: право объявляет вид (apiRights) — роль ниже: 403 PERMISSION_DENIED, params.right; с правом — 200", async () => {
    const env = await makeEnv();
    const online = (list) => list.find((u) => u.status.link !== "offline" && u.properties.enabled !== false);
    const c = online(await env.pages("/units?kind=camera&limit=1000")), s = online(await env.pages("/units?kind=spk&limit=1000"));
    if (!c || !s) ApiTest.skip("нужны камера и динамик на связи");
    const need = { "vms.live/1": { class: "cam", level: "MON" }, "vms.talk/1": { class: "spk", level: "PLAY" } };
    const profile = { camera: "vms.live/1", spk: "vms.talk/1" };
    const kinds = FX.kinds.map((k) => (profile[k.kind] ? Object.assign({}, k, { apiRights: { [profile[k.kind]]: need[profile[k.kind]] } }) : k));
    const ask = async (who, want) => {
      for (const [uid, path, body, id] of [[c.uid, "live", { width: 640, height: 360 }, "vms.live/1"], [s.uid, "talk", undefined, "vms.talk/1"]]) {
        const r = await who.call("POST", `/units/${uid}/${path}`, body);
        assert.status(r, want, want === 403 ? "PERMISSION_DENIED" : null, path);
        if (want === 403) assert.eq(r.body.params.right, need[id], `${path}: какое право нужно`);
      }
    };
    await ask(await asRole({ kindAccess: { cam: "ONLY_ARCHIVE", spk: "FORBID" } }, { kinds }), 403);
    await ask(await asRole({ kindAccess: { cam: "MON", spk: "PLAY" } }, { kinds }), 200);
  }, { needs: ["startUnitLive", "startUnitTalk", "implements:vms.live/1", "implements:vms.talk/1", "class:cam", "class:spk"], layer: "video" });

  test("Команда ptz.test (vms.ptz/1 1.7): право tel не ниже LOWEST — без него 403 PERMISSION_DENIED, params.right; с LOWEST — 200", async () => {
    const need = { class: "tel", level: "LOWEST" };
    assert.eq((kindOf("camera").actions || []).find((x) => x.id === "ptz.test").right, need, "у команды есть право");
    const env = await makeEnv();
    const c = (await env.pages("/units?kind=camera&limit=1000")).find((u) => u.properties.ptz === true && u.properties.ptzEnabled !== false && u.status.link !== "offline");
    if (!c) ApiTest.skip("нужна PTZ-камера на связи");
    const low = await asRole({ kindAccess: { cam: "FULL", tel: "NO" } });
    const no = await low.call("POST", `/units/${c.uid}/actions/ptz.test`, {});
    assert.status(no, 403, "PERMISSION_DENIED", "камеры — да, телеметрии нет");
    assert.eq(no.body.params.right, need, "какое право нужно");
    const ok = await asRole({ kindAccess: { cam: "MON", tel: "LOWEST" } });
    assert.status(await ok.call("POST", `/units/${c.uid}/actions/ptz.test`, {}), 200, null, "tel с LOWEST — можно");
  }, { needs: ["runUnitAction", "implements:vms.ptz/1", "class:tel"], layer: "profile:vms.ptz/1", since: "1.7" });

  test("Синхронизация каталога: сразу run, через 1,5 с ok и время; во время — 409; группа отдельно", async () => {
    const env = await makeEnv();
    const c = A.catalogs[0];
    const res = await env.call("POST", `/access/catalogs/${c.id}/sync`, { groupId: null });
    assert.status(res, 202);
    assert.eq(res.body.status, "run", "идёт");
    assert.status(await env.call("POST", `/access/catalogs/${c.id}/sync`, { groupId: null }), 409, "BUSY");
    if (env.frozen) {
      const fired = await env.advance(2);
      assert.ok(fired.some((f) => f.kind === "catalog"), "в ответе часов");
    }
    const now = await env.until(async () => {
      const x = (await env.access()).catalogs.find((y) => y.id === c.id);
      return x.status !== "run" && x;
    }, "синхронизация закончилась");
    assert.eq([now.status, Date.parse(now.lastSyncAt) > Date.parse(c.lastSyncAt)], ["ok", true], "закончена");
    const g = A.groups.find((x) => x.source && x.source.catalogId === c.id);
    await env.ok("POST", `/access/catalogs/${c.id}/sync`, { groupId: g.id });
    assert.eq((await env.access()).catalogs.find((x) => x.id === c.id).status, "ok", "каталог не трогается при синхронизации группы");
    assert.status(await env.call("POST", "/access/catalogs/bfff9999-0000-4000-8000-000000000000/sync", { groupId: null }), 404, "NOT_FOUND");
  }, { needs: ["syncCatalog"] });

  // Ключи доступа к потоку (0.53.0): своих прав нет, только поток; секрет — один раз
  const KEY_OPS = ["listAccessKeys", "createAccessKey", "revokeAccessKey"];
  const keyUser = () => {
    const adm = A.roles.find((r) => r.global.unr);
    return A.users.find((u) => u.enabled && u.id !== meId && !u.catalogId && !u.expiresDate && !u.roleIds.includes(adm.id) && !A.groups.some((g) => g.memberIds.includes(u.id) && g.roleIds.includes(adm.id)));
  };
  const keysOf = async (env, userId) => env.pages(`/access/keys?userId=${userId}`);
  test("Ключи доступа: выпуск — секрет один раз, в списке без секрета; id годится для RTSP; имя занято — 409, пусто — 422 NAME_REQUIRED, срок в прошлом — 422; отзыв — 204, ключа нет, повтор — 404", async () => {
    const env = await makeEnv();
    const u = keyUser();
    const was = (await keysOf(env, u.id)).length;
    const res = await env.call("POST", `/access/users/${u.id}/keys`, { name: "Видеостена проверки" });
    assert.status(res, 201);
    const k = res.body;
    assert.ok(typeof k.secret === "string" && k.secret.length >= 20, "секрет пришёл");
    assert.ok(/^[A-Za-z][A-Za-z0-9_-]{2,63}$/.test(k.id), "id годится для имени RTSP: " + k.id);
    assert.eq([k.userId, k.name, k.expiresAt, k.lastUsedAt, k.state], [u.id, "Видеостена проверки", null, null, "active"], "поля ключа");
    const list = await keysOf(env, u.id);
    assert.eq(list.length, was + 1, "ключ в списке");
    const row = list.find((x) => x.id === k.id);
    assert.ok(row && !("secret" in row), "в списке секрета нет");
    assert.ok((await env.pages("/access/keys")).some((x) => x.id === k.id), "в общем списке есть");
    assert.status(await env.call("POST", `/access/users/${u.id}/keys`, { name: "ВИДЕОСТЕНА ПРОВЕРКИ" }), 409, "NAME_TAKEN", "имя занято без учёта регистра");
    assert.status(await env.call("POST", `/access/users/${u.id}/keys`, { name: "   " }), 422, "NAME_REQUIRED", "пустое имя");
    const past = new Date(env.now - 3600000).toISOString().replace(/\.\d{3}Z$/, "Z");
    const old = await env.call("POST", `/access/users/${u.id}/keys`, { name: "Прошлое", expiresAt: past });
    assert.status(old, 422, "VALIDATION_FAILED", "срок в прошлом");
    assert.eq(old.body.field, "expiresAt", "поле срока");
    assert.status(await env.call("POST", "/access/users/9fff9999-0000-4000-8000-000000000000/keys", { name: "x" }), 404, "NOT_FOUND", "нет пользователя");
    assert.status(await env.call("DELETE", `/access/keys/${k.id}`), 204);
    assert.ok(!(await keysOf(env, u.id)).some((x) => x.id === k.id), "отозванного нет в списке");
    assert.status(await env.call("DELETE", `/access/keys/${k.id}`), 404, "NOT_FOUND", "повтор");
  }, { needs: KEY_OPS });

  test("Ключи доступа: выпускает администратор или управляющий; ключ администратору — только администратор; без права себе не выпускает — 403; видит и отзывает только свои, чужой — 403", async () => {
    const { env: menv, adm, man } = await managerEnv();
    const u = keyUser();
    const admin2 = A.users.find((x) => x.enabled && x.id !== meId && x.roleIds.includes(adm.id));
    assert.status(await menv.call("POST", `/access/users/${u.id}/keys`, { name: "От управляющего" }), 201, undefined, "управляющий выпускает обычному");
    if (admin2) assert.status(await menv.call("POST", `/access/users/${admin2.id}/keys`, { name: "Чужой" }), 403, "PERMISSION_DENIED", "ключ администратора — только администратор");
    // Пользователь без USERS_RIGHTS_SETUP: ключи ему выпускает администратор, дальше — сессия этого пользователя на том же стенде
    const reader = A.users.find((x) => x.enabled && x.id !== man.id && x.id !== meId && x.id !== u.id && !x.catalogId && !x.expiresDate && !x.roleIds.includes(adm.id) && !A.groups.some((g) => g.memberIds.includes(x.id) && g.roleIds.includes(adm.id)) && !x.roleIds.some((id) => A.roles.find((r) => r.id === id).global.feat.includes("USERS_RIGHTS_SETUP")));
    const env = await makeEnv();
    const mine = await env.ok("POST", `/access/users/${reader.id}/keys`, { name: "Ключ читателя" });
    const other = await env.ok("POST", `/access/users/${u.id}/keys`, { name: "Ключ соседа" });
    assert.eq((await env.ok("POST", "/test/act-as", { login: reader.login })).login, reader.login, "сессия читателя");
    assert.status(await env.call("POST", `/access/users/${reader.id}/keys`, { name: "Сам себе" }), 403, "PERMISSION_DENIED", "без права себе не выпускает");
    const seen = await env.pages("/access/keys");
    assert.ok(seen.some((x) => x.id === mine.id) && seen.every((x) => x.userId === reader.id), "видит только свои");
    assert.eq((await env.pages(`/access/keys?userId=${u.id}`)).length, 0, "чужой userId — пусто");
    assert.status(await env.call("DELETE", `/access/keys/${other.id}`), 403, "PERMISSION_DENIED", "чужой ключ не отзывает");
    assert.status(await env.call("DELETE", `/access/keys/${mine.id}`), 204, undefined, "свой ключ отзывает");
  }, { needs: KEY_OPS.concat(["testActAs"]) });

  test("Ключи доступа: удалили ключ между страницами — строки не теряются и не повторяются", async () => {
    const u = keyUser(), env = await makeEnv();
    for (const k of await keysOf(env, u.id)) await env.ok("DELETE", `/access/keys/${k.id}`);
    for (let i = 1; i <= 4; i++) await env.ok("POST", `/access/users/${u.id}/keys`, { name: `Страница ${i}` });
    const all = (await keysOf(env, u.id)).map((k) => k.id);
    const page = async (cursor) => env.ok("GET", `/access/keys?userId=${u.id}&limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
    const first = await page();
    await env.ok("DELETE", `/access/keys/${all[3]}`);
    assert.eq([first, await page(first.nextCursor)].map((r) => r.items.map((k) => k.id)), [all.slice(0, 2), [all[2]]], "вторая страница — с третьего ключа");
  }, { needs: KEY_OPS });

  test("Ключи доступа: предел maxPerUser — 422 LIMIT_EXCEEDED; срок прошёл — expired, ключ в списке; пользователь отключён — userDisabled", async () => {
    const u = keyUser();
    const env = await makeEnv();
    const max = (await env.ok("GET", `/access/keys?userId=${u.id}`)).maxPerUser;
    if (Number.isInteger(max)) {
      for (let i = (await keysOf(env, u.id)).length; i < max; i++) await env.ok("POST", `/access/users/${u.id}/keys`, { name: `Предел ${i}` });
      const over = await env.call("POST", `/access/users/${u.id}/keys`, { name: "Сверх предела" });
      assert.status(over, 422, "LIMIT_EXCEEDED", "на пределе");
      assert.eq(over.body.params && over.body.params.max, max, "params.max");
      for (const k of await keysOf(env, u.id)) await env.ok("DELETE", `/access/keys/${k.id}`);
    }
    const soon = new Date(env.now + 5000).toISOString().replace(/\.\d{3}Z$/, "Z");
    const k = await env.ok("POST", `/access/users/${u.id}/keys`, { name: "Короткий", expiresAt: soon });
    assert.eq(k.state, "active", "пока работает");
    await env.wait(6);
    assert.eq((await keysOf(env, u.id)).find((x) => x.id === k.id).state, "expired", "срок прошёл — expired, в списке остаётся");
    const k2 = await env.ok("POST", `/access/users/${u.id}/keys`, { name: "Отключение" });
    const to = JSON.parse(JSON.stringify(await env.access()));
    to.users = (await env.pages("/access/users")).map((x) => (x.id === u.id ? Object.assign({}, x, { enabled: false }) : x));
    assert.status(await apply(env, to), 200, undefined, "пользователь отключён");
    assert.eq((await keysOf(env, u.id)).find((x) => x.id === k2.id).state, "userDisabled", "ключ отключённого — userDisabled");
  }, { needs: KEY_OPS });

  test("Роль на весь домен: запись одна, отказ одного кластера не откатывает прочие, расхождение видно, повтор", async () => {
    const names = (i) => (i % 2 ? `Кластер2/Сервер ${i}` : `Кластер1/Сервер ${i}`);
    const servers = FX.servers.map((s, i) => Object.assign({}, s, { name: names(i) }));
    const env = await makeEnv({ fixturePatch: { servers, stand: { refuseClusters: ["Кластер2"] } } });
    const a = await env.access();
    const d = JSON.parse(JSON.stringify(a));
    const role = d.roles.find((r) => !r.global.unr);
    role.global.feat = role.global.feat.includes("WEB_UI_LOGIN") ? role.global.feat.filter((x) => x !== "WEB_UI_LOGIN") : role.global.feat.concat("WEB_UI_LOGIN");
    const res = await apply(env, d, { base: a });
    assert.status(res, 200);
    // Система из одного кластера (у NGP домен — один кластер): расходиться правам некуда, проверка пропускается (запрос ngp 133501Z, п. 1)
    if (!(res.body.clusters >= 2)) ApiTest.skip("в системе один кластер: расхождения прав между кластерами нет");
    const raw = await env.ok("GET", "/access");
    assert.eq(raw.roles.filter((r) => r.spread).map((r) => [r.id, r.spread.map((x) => [x.cluster, x.state])]), [[role.id, [["Кластер2", "refused"]]]], "расхождение у роли, один кластер");
    assert.eq(raw.roles.filter((r) => r.id === role.id).length, 1, "роль одна");
    assert.ok((await env.pages("/access/history"))[0].text.includes("на кластере Кластер2 не применены"), "строка истории от системы");
    const body = (over) => Object.assign({ version: raw.version, changes: [], history: [], cellHistory: [] }, over);
    const again = await env.ok("POST", "/access/apply", body({ retryClusters: ["Кластер2"] }));
    assert.eq([again.applied, again.notApplied.map((x) => x.cluster)], [true, ["Кластер2"]], "повтор: кластер всё ещё отказывает");
    assert.ok(again.clusters >= 2, "итог по числу кластеров");
    const healed = await makeEnv({ fixturePatch: { servers } });
    const h = await healed.access();
    const x = JSON.parse(JSON.stringify(h));
    x.roles.find((r) => !r.global.unr).comment = "только имя и описание";
    const plain = await apply(healed, x, { base: h });
    assert.status(plain, 200);
    assert.ok(!plain.body.notApplied, "сама роль пишется одной записью");
  }, { needs: ["kind:camera"] });

  // failedObjects — необязательное: нет поля или пусто — дошли все или система этого не сообщает. Встроенный сервер — без поля
  const none = (env, x) => (env.builtin ? !("failedObjects" in x) : !(x.failedObjects || []).length);
  // Строки нет нигде: ни в итоге, ни в снимке. Есть хотя бы в одном месте — система о них сообщает, и тест судит дальше
  const untold = async (env, x) => !env.builtin && none(env, x) && none(env, x.access) && none(env, await env.ok("GET", "/access"));
  const UNTOLD = "система не сообщает о правах, которые не дошли до объекта (failedObjects)";
  test("Права на объект, чей сервер без связи (0.94.0): запись остаётся, failedObjects называет объект, повтор, доставка при появлении связи; прочие запросы — без поля", async () => {
    const env = await makeEnv();
    const servers = (await env.pages("/units?kind=server")).filter((x) => x.status && x.status.link);
    const cams = await env.pages("/units?kind=camera");
    const of = (link) => {
      const s = servers.find((x) => x.status.link === link && cams.some((c) => c.properties.serverId === x.uid));
      return s && { server: s.uid, cam: cams.find((c) => c.properties.serverId === s.uid).uid };
    };
    const far = of("offline"), near = of("online");
    if (!far || !near) ApiTest.skip("в наборе нет камер на сервере без связи и на сервере со связью");
    const far2 = cams.find((c) => c.properties.serverId === far.server && c.uid !== far.cam);
    const a = await env.ok("GET", "/access");
    assert.ok(none(env, a), "ничего не ждёт — поля нет");
    const roleId = a.roles.find((r) => !r.global.unr).id;
    const put = (objectId, levels) => ({ kind: "roleObject", id: roleId, op: "set", value: { objectId, levels } });
    const send = async (over) => env.ok("POST", "/access/apply", Object.assign({ version: (await env.ok("GET", "/access")).version, changes: [], history: [], cellHistory: [] }, over));
    const fine = await send({ changes: [put(near.cam, { cam: "MON" })] });
    assert.ok(none(env, fine) && none(env, fine.access), "сервер на связи — поля нет");
    const empty = await send({ changes: [put(far.cam, null)] });
    assert.ok(none(env, empty) && none(env, empty.access), "исключения не было и нет — доставлять нечего");
    await send({ dryRun: true, changes: [put(far.cam, { cam: "MON" })] });
    assert.ok(none(env, await env.ok("GET", "/access")), "проверка ничего не записывает");
    const res = await send({ changes: [put(far.cam, { cam: "MON" }), put(near.cam, { cam: "FULL" })] });
    const row = (x) => [x.roleId, x.objectId, x.code];
    const rows = await env.pages(`/access/roles/${roleId}/objects`);
    assert.eq([res.applied].concat([far.cam, near.cam].map((id) => rows.find((x) => x.objectId === id).levels.cam)), [true, "MON", "FULL"], "записаны оба");
    if (await untold(env, res)) ApiTest.skip(UNTOLD);
    assert.eq(res.failedObjects.map(row), [[roleId, far.cam, "SERVER_OFFLINE"]], "не дошёл один объект");
    const now = await env.ok("GET", "/access");
    assert.eq(now.failedObjects.map(row), [[roleId, far.cam, "SERVER_OFFLINE"]], "снимок помнит");
    const other = await send({ changes: [put(near.cam, null)] });
    assert.ok(none(env, other) && other.access.failedObjects.length === 1, "чужой запрос: в итоге поля нет, в снимке строка осталась");
    const again = await send({ retryObjects: [{ roleId, objectId: far.cam }, { roleId, objectId: near.cam }].concat(far2 ? [{ roleId, objectId: far2.uid }] : []) });
    assert.eq(again.failedObjects.map(row), [[roleId, far.cam, "SERVER_OFFLINE"]], "повтор: связи всё ещё нет; пара, которая не ждала, строки не создаёт");
    const drop = await send({ changes: [put(far.cam, null)] });
    assert.eq([drop.failedObjects.map(row), drop.access.failedObjects.length], [[[roleId, far.cam, "SERVER_OFFLINE"]], 1], "снятое исключение тоже не дошло, строка одна");
    const seen = [];
    const stop = ApiTest.subscribeForTest((m) => m.type === "entity.changed" && m.kind === "access" && seen.push([m.version, (m.payload || {}).status]));
    await env.ok("POST", "/test/events", { type: "unit.link", deviceId: far.server, online: true });
    await ApiTest.settle();
    stop();
    assert.eq(seen, [[drop.access.version, true]], "доставка — событие состояния с прежней версией");
    const healed = await env.ok("GET", "/access");
    assert.ok(none(env, healed) && healed.version === drop.access.version, "связь появилась — права дошли, версия прежняя");
  }, { needs: ["kind:camera", "kind:server"] });

  test("Права на объект, которые не дошли (0.94.0): отказ без потери связи, удаление роли убирает строку, повторяет только тот, кто применяет права", async () => {
    const cam = FX.units.find((x) => x.kind === "camera").uid;
    const env = await makeEnv({ fixturePatch: { stand: Object.assign({}, FX.stand, { refuseObjects: { [cam]: "PERMISSION_DENIED" } }) } });
    const a = await env.ok("GET", "/access");
    const role = Object.assign({}, a.roles.find((r) => !r.global.unr), { id: NEW_ID, name: "Роль для отказа" });
    const body = (version, over) => Object.assign({ version, changes: [], history: [], cellHistory: [] }, over);
    const made = await env.ok("POST", "/access/apply", body(a.version, { changes: [{ kind: "role", id: NEW_ID, op: "set", value: role }, { kind: "roleObject", id: NEW_ID, op: "set", value: { objectId: cam, levels: { cam: "MON" } } }] }));
    // Отказ ставит stand.refuseObjects: стенд бэкенда может его не уметь
    if (await untold(env, made)) ApiTest.skip(`${UNTOLD}, или стенд не умеет stand.refuseObjects`);
    assert.eq(made.failedObjects.map((x) => [x.roleId, x.objectId, x.code]), [[NEW_ID, cam, "PERMISSION_DENIED"]], "сервер объекта отказал");
    const setup = (id) => { const r = made.access.roles.find((x) => x.id === id); return !r || r.global.unr || r.global.feat.includes("USERS_RIGHTS_SETUP"); };
    const groups = await env.pages("/access/groups");
    const plain = (await env.pages("/access/users")).find((u) => u.enabled && !u.expiresDate && u.roleIds.length && !u.roleIds.some(setup) && !groups.some((g) => g.memberIds.includes(u.id) && g.roleIds.some(setup)));
    if (!env.builtin && !plain) ApiTest.skip("в наборе нет пользователя без права USERS_RIGHTS_SETUP");
    const me = (await env.ok("GET", "/me")).login;
    await env.ok("POST", "/test/act-as", { login: plain.login });
    assert.status(await env.call("POST", "/access/apply", body(made.access.version, { retryObjects: [{ roleId: NEW_ID, objectId: cam }] })), 403, "PERMISSION_DENIED", "без права не повторяет");
    await env.ok("POST", "/test/act-as", { login: me });
    const gone = await env.ok("POST", "/access/apply", body(made.access.version, { changes: [{ kind: "role", id: NEW_ID, op: "delete" }] }));
    assert.ok(none(env, gone.access), "роли нет — строки нет");
  }, { needs: ["kind:camera", "testActAs"] });

  /* Политика паролей и входа (0.46.0, пункты D23, D24, F306, F334): GET/PATCH /access/policy, блокировка пользователя.
     Умолчания — прежнее поведение: тесты выше идут без правки политики */
  const policyPatch = async (env, body, headers) => env.call("PATCH", "/access/policy", body, headers || { "If-Match": await env.etag("/access/policy") });
  test("Политика по access.policyFields: поле вне списка не меняется — 422 NOT_SUPPORTED, прежнее значение принимается", async () => {
    const env = await makeEnv({ fixturePatch: { reference: { access: Object.assign({}, FX.reference.access, { policyFields: ["pwdMinLength"] }) } } });
    const was = await env.ok("GET", "/access/policy");
    const bad = await policyPatch(env, { lockAfterFails: was.lockAfterFails + 3 });
    assert.status(bad, 422, "NOT_SUPPORTED");
    assert.eq(bad.body.field, "lockAfterFails", "поле");
    assert.status(await policyPatch(env, { pwdMinLength: 12, lockAfterFails: was.lockAfterFails }), 200, null, "объявленное поле и прежнее значение");
    assert.eq((await env.ok("GET", "/access/policy")).pwdMinLength, 12, "записано");
  }, { needs: ["getAccessPolicy", "patchAccessPolicy"] });

  const newUser = (id, login, roleId, extra) => Object.assign({ id, login, name: login, email: "", enabled: true, roleIds: [roleId], roleUntil: {}, lastLoginDate: null, expiresDate: null, webSessions: 0, mobileSessions: 0, catalogId: null }, extra || {});
  const plainRole = (a) => a.roles.find((r) => !r.global.unr);

  test("Политика паролей (0.46.0): умолчания — как прежний справочник; PATCH с If-Match меняет политику, справочник её показывает, пароль проверяется по ней; 428, 412, повтор диапазона — 422", async () => {
    const env = await makeEnv();
    const P = await env.ok("GET", "/access/policy");
    const ref = FX.reference.access.passwordPolicy;
    const complexity = ref.letter && ref.digit && ref.notLogin ? "userAndPassword" : ref.letter && ref.digit ? "password" : "none";
    assert.eq([P.pwdMinLength, P.pwdComplexity], [ref.minLength, complexity], "длина и сложность — как справочник");
    assert.eq([P.pwdHistory, P.loginMinLength, P.loginMinDigits, P.loginNotRoleName, P.clientIpAllow], [0, 0, 0, false, []], "умолчания не дают новых отказов");
    assert.status(await policyPatch(env, { pwdMinLength: 12 }, {}), 428, "PRECONDITION_REQUIRED", "без версии");
    const range = { address: "10.0.0.0", prefix: 8 };
    const res = await policyPatch(env, { pwdMinLength: 12, pwdComplexity: "none", clientIpAllow: [range], lockMinutes: 0 });
    assert.status(res, 200);
    assert.ok(res.body.version !== P.version && res.headers.etag === `"${res.body.version}"`, "новая версия в ETag");
    assert.eq([res.body.pwdMinLength, res.body.pwdComplexity, res.body.clientIpAllow, res.body.lockMinutes, res.body.rememberMe], [12, "none", [range], 0, P.rememberMe], "заменены только присланные поля");
    assert.eq((await env.ok("GET", "/reference")).access.passwordPolicy, { minLength: 12, letter: false, digit: false, notLogin: false }, "справочник показывает политику");
    assert.status(await policyPatch(env, { pwdMinLength: 13 }, { "If-Match": `"${P.version}"` }), 412, "VERSION_MISMATCH", "старая версия");
    const dup = await policyPatch(env, { clientIpAllow: [range, Object.assign({}, range)] });
    assert.status(dup, 422, "VALIDATION_FAILED", "повтор диапазона");
    assert.eq([dup.body.field, dup.body.params.reason], ["clientIpAllow/1", "duplicate"], "поле и причина");
    assert.status(await policyPatch(env, { clientIpAllow: [{ address: "300.1.1.1", prefix: 8 }] }), 422, "VALIDATION_FAILED", "не IPv4");
    assert.status(await policyPatch(env, { clientIpAllow: [{ address: "10.0.0.1", prefix: 33 }] }), 422, "VALIDATION_FAILED", "префикс больше 32");
    // Пароль — по новой политике: 12 знаков без цифры проходят, 11 — нет
    const a = await env.access();
    const d = JSON.parse(JSON.stringify(a));
    d.users.push(newUser(NEW_ID, "policy.user", plainRole(d).id, { password: "abcdefghijk" }));
    const short = await apply(env, d, { base: a });
    assert.status(short, 422, "PASSWORD_POLICY", "короче pwdMinLength");
    d.users.find((u) => u.id === NEW_ID).password = "abcdefghijkl";
    assert.status(await apply(env, d, { base: a }), 200, undefined, "сложность none: без цифры");
  }, { needs: ["getAccessPolicy", "patchAccessPolicy", "policyField:pwdMinLength", "policyField:pwdComplexity", "policyField:clientIpAllow", "policyField:lockMinutes"] });

  test("Политика входа (0.59.0): двухфакторная аутентификация twoFactor — off по умолчанию; PATCH admins меняет только её; значение вне списка — 422", async () => {
    const env = await makeEnv();
    const P = await env.ok("GET", "/access/policy");
    assert.eq(P.twoFactor ?? "off", "off", "по умолчанию — off (нет поля — тоже off)");
    const res = await policyPatch(env, { twoFactor: "admins" });
    assert.status(res, 200);
    assert.eq([res.body.twoFactor, res.body.pwdMinLength, res.body.pwdage], ["admins", P.pwdMinLength, P.pwdage], "изменена только twoFactor");
    assert.status(await policyPatch(env, { twoFactor: "all" }), 422, "VALIDATION_FAILED", "значение вне списка");
  }, { needs: ["getAccessPolicy", "patchAccessPolicy", "policyField:twoFactor"] });

  test("Политика входа (0.98.0): integrityAction — warnAdmins по умолчанию; PATCH меняет только его, четыре значения; правка без поля его не трогает; вне списка — 422", async () => {
    const env = await makeEnv();
    const { version, integrityAction, ...P } = await env.ok("GET", "/access/policy");
    // Поле необязательно: система, которая его не знает, не отдаёт его и может не перечислять свои поля политики
    if (integrityAction === undefined && !(await env.ok("GET", "/reference")).access.policyFields) ApiTest.skip("система не отдаёт integrityAction");
    assert.eq(integrityAction ?? "warnAdmins", "warnAdmins", "по умолчанию — warnAdmins (нет поля — тоже)");
    for (const value of ["warnAll", "blockNonAdmins", "stopServices"]) {
      const res = await policyPatch(env, { integrityAction: value });
      assert.status(res, 200, undefined, value);
      const { version: v, integrityAction: now, ...rest } = res.body;
      assert.eq([now, rest], [value, P], "изменено только integrityAction");
    }
    const old = await policyPatch(env, { rememberMe: !P.rememberMe });
    assert.status(old, 200, undefined, "прежняя правка");
    assert.eq([old.body.integrityAction, old.body.rememberMe], ["stopServices", !P.rememberMe], "прежняя правка поле не трогает");
    assert.status(await policyPatch(env, { integrityAction: "shutdown" }), 422, "VALIDATION_FAILED", "значение вне списка");
    assert.eq((await env.ok("GET", "/access/policy")).integrityAction, "stopServices", "отказ ничего не записал");
  }, { needs: ["getAccessPolicy", "patchAccessPolicy", "policyField:integrityAction"] });

  test("Политика паролей (0.47.0): срок пароля один у политики и у устаревших опций sec.pwdage — правка одного меняет другое, версия и событие; длина без сложности не переписывает сложность справочника", async () => {
    const env = await makeEnv({ fixturePatch: { reference: { access: { passwordPolicy: { minLength: 8, letter: true, digit: false, notLogin: false } } } } });
    const P = await env.ok("GET", "/access/policy");
    const S = await env.ok("GET", "/settings");
    // Опции → политика
    const age1 = (P.pwdage || 0) + 7;
    assert.status(await env.call("PATCH", "/settings", { values: { "sec.pwdage": age1 } }, { "If-Match": `"${S.version}"` }), 200, undefined, "PATCH /settings");
    const P1 = await env.ok("GET", "/access/policy");
    assert.eq(P1.pwdage, age1, "политика — срок из опций");
    assert.ok(P1.version !== P.version, "политика — новой версии");
    // Политика → опции
    const age2 = age1 + 5;
    const S1 = await env.ok("GET", "/settings");
    assert.status(await policyPatch(env, { pwdage: age2 }), 200, undefined, "PATCH /access/policy");
    const S2 = await env.ok("GET", "/settings");
    assert.eq(S2.values["sec.pwdage"], age2, "опции — срок из политики");
    assert.ok(S2.version !== S1.version, "опции — новой версии");
    // Только длина: сложность справочника (буква без цифры) остаётся
    assert.status(await policyPatch(env, { pwdMinLength: 10 }), 200, undefined, "только длина");
    assert.eq((await env.ok("GET", "/reference")).access.passwordPolicy, { minLength: 10, letter: true, digit: false, notLogin: false }, "справочник: длина новая, сложность прежняя");
  }, { needs: ["getAccessPolicy", "patchAccessPolicy", "policyField:pwdage", "policyField:pwdMinLength", "getSettings", "patchSettings"] });

  test("Политика паролей: повтор пароля — по умолчанию разрешён; pwdHistory N — один из N последних — 422 PASSWORD_POLICY, reason history", async () => {
    const env = await makeEnv();
    const setPwd = async (password) => {
      const a = await env.access();
      const d = JSON.parse(JSON.stringify(a));
      const u = d.users.find((x) => x.id === NEW_ID);
      if (u) u.password = password;
      else d.users.push(newUser(NEW_ID, "history.user", plainRole(d).id, { password }));
      return apply(env, d, { base: a });
    };
    assert.status(await setPwd("Abcdef12"), 200);
    assert.status(await setPwd("Abcdef12"), 200, undefined, "по умолчанию тот же пароль снова");
    assert.status(await policyPatch(env, { pwdHistory: 2 }), 200);
    assert.status(await setPwd("Zyxwvu98"), 200);
    for (const old of ["Zyxwvu98", "Abcdef12"]) {
      const again = await setPwd(old);
      assert.status(again, 422, "PASSWORD_POLICY", `повтор ${old}`);
      assert.eq([again.body.field, again.body.params.reason, again.body.params.id], ["password", "history", NEW_ID], "поле, причина, пользователь");
    }
    assert.status(await setPwd("Qwerty77"), 200, undefined, "новый пароль");
  }, { needs: ["getAccessPolicy", "patchAccessPolicy", "policyField:pwdHistory"] });

  test("Требования к логину (0.46.0, D24): по умолчанию любой логин; length, digits, roleName — 422 у нового пользователя; прежний не проверяется; у пользователя каталога — loginInvalid", async () => {
    const env = await makeEnv();
    const add = async (id, login) => {
      const a = await env.access();
      const d = JSON.parse(JSON.stringify(a));
      d.users.push(newUser(id, login, plainRole(d).id));
      return apply(env, d, { base: a });
    };
    const SHORT_ID = "9fff0001-0000-4000-8000-000000000002";
    assert.status(await add(SHORT_ID, "a"), 200, undefined, "по умолчанию — и логин из одной буквы");
    const before = (await env.ok("GET", "/access")).version;
    assert.status(await policyPatch(env, { loginMinLength: 6, loginMinDigits: 2 }), 200);
    assert.ok((await env.ok("GET", "/access")).version !== before, "признак каталога зависит от требований: версия снимка новая");
    const cases = [["abc12", "length"], ["abcdef1", "digits"]];
    for (const [login, reason] of cases) {
      const res = await add(NEW_ID, login);
      assert.status(res, 422, "VALIDATION_FAILED", login);
      assert.eq([res.body.field, res.body.params.reason, res.body.params.id], ["login", reason, NEW_ID], `${login}: поле и причина`);
    }
    assert.status(await add(NEW_ID, "abcd12"), 200, undefined, "6 знаков и 2 цифры");
    // Прежний пользователь требованиям не отвечает, но его правка проходит
    const a = await env.access();
    const d = JSON.parse(JSON.stringify(a));
    d.users.find((u) => u.id === SHORT_ID).name = "Прежний";
    assert.status(await apply(env, d, { base: a }), 200, undefined, "прежний пользователь");
    assert.ok(!(await env.pages("/access/users")).find((u) => u.id === SHORT_ID).loginInvalid, "у своего пользователя признака нет");
    assert.status(await policyPatch(env, { loginMinLength: 0, loginMinDigits: 0, loginNotRoleName: true }), 200);
    const role = plainRole(a);
    const clash = await add("9fff0001-0000-4000-8000-000000000003", role.name.toUpperCase());
    assert.status(clash, 422, "VALIDATION_FAILED", "имя роли");
    assert.eq(clash.body.params.reason, "roleName", "причина");
    const cat = FX.access.users.find((u) => u.catalogId);
    if (!cat) return;
    assert.status(await policyPatch(env, { loginMinLength: 100 }), 200);
    const users = await env.pages("/access/users");
    assert.eq(users.find((u) => u.id === cat.id).loginInvalid, true, "пользователь каталога — признак, не отказ");
    assert.ok(!users.find((u) => u.id === meId).loginInvalid, "у пользователя не из каталога признака нет");
  }, { needs: ["getAccessPolicy", "patchAccessPolicy", "policyField:loginMinLength", "policyField:loginMinDigits", "policyField:loginNotRoleName", "kind:camera", "feature:accessLoginRules"] });

  // Требования к логину — необязательная возможность accessLoginRules (0.76.0, запрос ngp 133501Z, п. 2)
  test("Требования к логину без accessLoginRules (0.76.0): не умолчание — 422 NOT_SUPPORTED, field — имя поля; умолчания проходят", async () => {
    const env = await makeEnv({ fixturePatch: { reference: { capabilities: { features: [] } } } });
    for (const [field, value] of [["loginMinLength", 6], ["loginMinDigits", 2], ["loginNotRoleName", true]]) {
      const res = await policyPatch(env, { [field]: value });
      assert.status(res, 422, "NOT_SUPPORTED", field);
      assert.eq(res.body.field, field, "поле");
    }
    const fields = (await env.ok("GET", "/reference")).access.policyFields;
    const other = !fields || fields.includes("pwdHistory") ? { pwdHistory: 3 } : {};
    assert.status(await policyPatch(env, Object.assign({ loginMinLength: 0, loginMinDigits: 0, loginNotRoleName: false }, other)), 200, undefined, "умолчания и прочие поля");
  }, { needs: ["getAccessPolicy", "patchAccessPolicy"] });

  const PASSWORD_CHANGE = { needs: ["feature:accessPasswordChange", "kind:camera"] };
  const sendUser = async (env, value) => {
    const { version } = await env.ok("GET", "/access");
    return env.call("POST", "/access/apply", { version, changes: [{ kind: "user", id: value.id, op: "set", value }], history: [], cellHistory: [] });
  };
  const readUser = async (env, id) => (await env.pages("/access/users")).find((u) => u.id === id);
  const localUser = () => A.users.find((u) => u.enabled && u.id !== meId && !u.catalogId && u.hasPassword);
  test("Смена пароля (0.93.0): mustChangePassword — вместе с паролем; без пароля не меняется; новый пароль без признака снимает его", async () => {
    const env = await makeEnv();
    const u = localUser();
    assert.status(await sendUser(env, Object.assign({}, u, { password: "Zx-Secret-41", mustChangePassword: true })), 200);
    assert.eq((await readUser(env, u.id)).mustChangePassword, true, "признак задан");
    assert.status(await sendUser(env, Object.assign({}, u, { name: "Другое имя" })), 200, undefined, "прежний запрос без поля");
    assert.eq((await readUser(env, u.id)).mustChangePassword, true, "признак остался");
    const kept = await readUser(env, u.id);
    assert.status(await sendUser(env, kept), 200, undefined, "прочитанная запись без изменений");
    assert.status(await sendUser(env, Object.assign({}, kept, { name: "Третье имя" })), 200, undefined, "прочитанная запись с новым именем");
    assert.eq((await readUser(env, u.id)).mustChangePassword, true, "прочитанная запись признак не снимает");
    const alone = await sendUser(env, Object.assign({}, u, { mustChangePassword: false }));
    assert.status(alone, 422, "VALIDATION_FAILED", "без пароля не меняется");
    assert.eq([alone.body.field, alone.body.params.id], ["mustChangePassword", u.id], "поле и пользователь");
    assert.status(await sendUser(env, Object.assign({}, u, { password: "Zx-Secret-42" })), 200);
    assert.ok(!(await readUser(env, u.id)).mustChangePassword, "новый пароль без признака");
  }, PASSWORD_CHANGE);

  test("Смена пароля (0.93.0, 0.109.0): oldPassword проверяется у себя; нет поля — 422 required; значения в ответах нет; у другого не действует", async () => {
    const env = await makeEnv();
    const mine = await readUser(env, meId);
    const bare = await sendUser(env, Object.assign({}, mine, { password: "Own-Secret-41" }));
    if (mine.hasPassword !== false) {
      assert.status(bare, 422, "VALIDATION_FAILED", "свой пароль без текущего (0.109.0)");
      assert.eq([bare.body.field, bare.body.params.reason], ["oldPassword", "required"], "поле и причина");
      // Стенд не знает пароль набора и принимает первый текущий любой; бэкенд — только настоящий
      assert.status(await sendUser(env, Object.assign({}, mine, { password: "Own-Secret-41", oldPassword: "Stand-Current-1" })), 200, undefined, "с текущим");
    } else assert.status(bare, 200, undefined, "пароля ещё нет — текущий не нужен");
    const wrong = await sendUser(env, Object.assign({}, mine, { password: "Own-Secret-42", oldPassword: "Not-This-77" }));
    assert.status(wrong, 422, "VALIDATION_FAILED");
    assert.eq([wrong.body.field, wrong.body.params.reason], ["oldPassword", "wrong"], "поле и причина");
    const right = await sendUser(env, Object.assign({}, mine, { password: "Own-Secret-42", oldPassword: "Own-Secret-41", mustChangePassword: true }));
    assert.status(right, 200);
    assert.ok(!(await readUser(env, meId)).mustChangePassword, "свой пароль признак не ставит");
    const seen = JSON.stringify([wrong.body, right.body, await env.access(), await env.pages("/access/history")]);
    assert.ok(!/Own-Secret|Not-This/.test(seen), "паролей нет");
    const former = await sendUser(env, Object.assign({}, mine, { password: "Own-Secret-43", oldPassword: "Own-Secret-41" }));
    assert.status(former, 422, "VALIDATION_FAILED", "прежний пароль — не текущий");
    assert.eq(former.body.params.reason, "wrong", "причина");
    const u = localUser();
    assert.status(await sendUser(env, Object.assign({}, u, { password: "Zx-Secret-41" })), 200);
    assert.status(await sendUser(env, Object.assign({}, u, { password: "Zx-Secret-42", oldPassword: "Not-This-77" })), 200, undefined, "у другого пользователя");
  }, PASSWORD_CHANGE);

  test("Смена пароля (0.93.0): свой новый пароль снимает признак; у пользователя, ставшего пользователем каталога, признака нет", async () => {
    const u = localUser(), cat = A.catalogs[0];
    const users = A.users.map((x) => (x.id === meId || x.id === u.id ? Object.assign({}, x, { mustChangePassword: true }) : x));
    const env = await makeEnv({ fixturePatch: { access: { users } } });
    const mine = await readUser(env, meId);
    assert.eq(mine.mustChangePassword, true, "признак из набора");
    assert.status(await sendUser(env, Object.assign({}, mine, { password: "Own-Secret-41", oldPassword: "Stand-Current-1" })), 200);
    assert.ok(!(await readUser(env, meId)).mustChangePassword, "свой пароль снял признак");
    if (!cat) return;
    assert.status(await sendUser(env, Object.assign({}, await readUser(env, u.id), { catalogId: cat.id })), 200);
    assert.ok(!(await readUser(env, u.id)).mustChangePassword, "пользователь каталога");
  }, PASSWORD_CHANGE);

  test("Смена пароля (0.109.0): свой пароль меняет и человек без «Настройки прав» — только с текущим; другое в той же записи — 403", async () => {
    const login = A.users.find((u) => u.enabled && !u.catalogId && u.id !== meId && u.roleIds.length && u.roleIds.every((id) => { const r = A.roles.find((x) => x.id === id); return r && !r.global.unr && !r.global.feat.includes("USERS_RIGHTS_SETUP"); }) && !A.groups.some((g) => g.memberIds.includes(u.id)));
    if (!login) ApiTest.skip("в наборе нет человека без «Настройки прав»");
    const env = await makeEnv({ actAs: login.login });
    const mine = await readUser(env, login.id);
    const res = await sendUser(env, Object.assign({}, mine, { password: "Own-Secret-51" }));
    if (mine.hasPassword !== false) {
      assert.status(res, 422, "VALIDATION_FAILED", "без текущего — 422, раньше отказа по правам");
      assert.eq(res.body.field, "oldPassword", "поле");
    }
    assert.status(await sendUser(env, Object.assign({}, mine, { password: "Own-Secret-52", oldPassword: "Stand-Current-1" })), 200, undefined, "свой пароль с текущим");
    assert.status(await sendUser(env, Object.assign({}, await readUser(env, login.id), { name: "Другое имя", password: "Own-Secret-53", oldPassword: "Own-Secret-52" })), 403, "PERMISSION_DENIED", "имя — уже правка прав");
  }, PASSWORD_CHANGE);

  test("Смена пароля без accessPasswordChange (0.93.0): oldPassword и mustChangePassword — 422 NOT_SUPPORTED; без них — 200", async () => {
    const features = FX.reference.capabilities.features.filter((x) => x !== "accessPasswordChange");
    const env = await makeEnv({ fixturePatch: { reference: { capabilities: { features } } } });
    const u = localUser(), mine = await readUser(env, meId);
    const must = await sendUser(env, Object.assign({}, u, { password: "Zx-Secret-41", mustChangePassword: true }));
    assert.status(must, 422, "NOT_SUPPORTED");
    assert.eq(must.body.field, "mustChangePassword", "поле");
    for (const [value, what] of [[Object.assign({}, u, { mustChangePassword: true }), "без пароля"], [Object.assign({}, mine, { password: "Own-Secret-41", mustChangePassword: true }), "у себя"]]) {
      const res = await sendUser(env, value);
      assert.status(res, 422, "NOT_SUPPORTED", what);
      assert.eq(res.body.field, "mustChangePassword", "поле");
    }
    const old = await sendUser(env, Object.assign({}, mine, { password: "Own-Secret-41", oldPassword: "x" }));
    assert.status(old, 422, "NOT_SUPPORTED");
    assert.eq(old.body.field, "oldPassword", "поле");
    assert.status(await sendUser(env, Object.assign({}, u, { password: "Zx-Secret-41" })), 200, undefined, "без полей");
  }, PASSWORD_CHANGE);

  test("Встроенный пользователь (0.93.0): признак builtin ведёт сервер, присланный не берётся", async () => {
    const env = await makeEnv();
    const root = A.users.find((u) => u.builtin), u = localUser();
    const { builtin, ...bare } = root;
    assert.status(await sendUser(env, Object.assign({}, bare, { name: "Другое имя" })), 200);
    assert.eq((await readUser(env, root.id)).builtin, true, "признак остался");
    assert.status(await sendUser(env, Object.assign({}, u, { builtin: true, name: "Другое имя" })), 200);
    assert.ok(!(await readUser(env, u.id)).builtin, "обычный пользователь");
  }, { needs: ["feature:accessPasswordChange", "kind:camera"] });

  test("Блокировка (0.46.0, D23): lockedUntil у заблокированного; unlock — null, новая версия снимка, история и аудит; повтор — 200 без изменений; 404; управляющий с «Администратора» не снимает — 403", async () => {
    const until = new Date(Date.parse(FX.capturedAt) + 3600000).toISOString().replace(/\.\d{3}Z$/, "Z");
    const adm = A.roles.find((r) => r.global.unr);
    const target = A.users.find((u) => u.enabled && u.id !== meId && !u.catalogId && !u.roleIds.includes(adm.id) && !A.groups.some((g) => g.memberIds.includes(u.id) && g.roleIds.includes(adm.id)));
    const admin2 = A.users.find((u) => u.enabled && u.id !== meId && u.roleIds.includes(adm.id));
    const users = A.users.map((u) => (u.id === target.id || u.id === admin2.id ? Object.assign({}, u, { lockedUntil: until }) : u));
    const env = await makeEnv({ fixturePatch: { access: { users } } });
    const locked = (await env.pages("/access/users")).find((u) => u.id === target.id);
    assert.ok(locked.lockedUntil && Date.parse(locked.lockedUntil) > env.now, "заблокирован до срока");
    const was = (await env.ok("GET", "/access")).version;
    const res = await env.call("POST", `/access/users/${target.id}/unlock`);
    assert.status(res, 200);
    assert.eq([res.body.id, res.body.lockedUntil], [target.id, null], "блокировки нет");
    const now = (await env.ok("GET", "/access")).version;
    assert.ok(now !== was && res.headers.etag === `"${now}"`, "новая версия снимка в ETag");
    assert.eq((await env.pages("/access/users")).find((u) => u.id === target.id).lockedUntil, null, "в перечне — null");
    const h = (await env.pages("/access/history"))[0];
    assert.ok(h.userId === target.id && h.text.includes(target.login), "запись истории прав");
    // Аудит — по возможностям системы, а не набора (запрос ngp 133501Z, п. 3)
    if (ApiTest.can("feature:journalAudit") && ApiTest.can("listJournal")) {
      const j = await env.ok("GET", "/journal?kind=api.unlockAccessUser&limit=5");
      assert.ok(j.items.some((x) => x.fields && x.fields.path === `/access/users/${target.id}/unlock`), "запись аудита");
    }
    const again = await env.call("POST", `/access/users/${target.id}/unlock`);
    assert.status(again, 200, undefined, "повтор");
    assert.eq((await env.ok("GET", "/access")).version, now, "без изменений версия та же");
    assert.status(await env.call("POST", "/access/users/9fff9999-0000-4000-8000-000000000000/unlock"), 404, "NOT_FOUND");
    // Управляющий: роль с USERS_RIGHTS_SETUP, человек не администратор
    const roles = JSON.parse(JSON.stringify(A.roles));
    const mgr = roles.find((r) => !r.global.unr && r.global.feat.includes("WEB_UI_LOGIN"));
    mgr.global.feat.push("USERS_RIGHTS_SETUP");
    mgr.global.ur = "ALL";
    const man = A.users.find((u) => u.enabled && u.id !== meId && u.roleIds.includes(mgr.id) && !u.roleIds.includes(adm.id) && !u.catalogId);
    const menv = await makeEnv({ actAs: man.login, fixturePatch: { access: { roles, users } } });
    assert.status(await menv.call("POST", `/access/users/${admin2.id}/unlock`), 403, "PERMISSION_DENIED", "администратора — только администратор");
    assert.status(await menv.call("POST", `/access/users/${target.id}/unlock`), 200, undefined, "управляющий снимает с обычного пользователя");
  }, { needs: ["unlockAccessUser", "kind:camera"] });

  test("Блокировка (0.47.0, D23): срок в прошлом — не заблокирован, unlock — 200 без изменений; блокировку без срока (9999-12-31T23:59:59Z) управляющий не снимает — 403, администратор снимает", async () => {
    const past = new Date(Date.parse(FX.capturedAt) - 3600000).toISOString().replace(/\.\d{3}Z$/, "Z");
    const NO_END = "9999-12-31T23:59:59Z";
    const adm = A.roles.find((r) => r.global.unr);
    const plain = A.users.filter((u) => u.enabled && u.id !== meId && !u.catalogId && !u.roleIds.includes(adm.id) && !A.groups.some((g) => g.memberIds.includes(u.id) && g.roleIds.includes(adm.id)));
    const roles = JSON.parse(JSON.stringify(A.roles));
    const mgr = roles.find((r) => !r.global.unr && r.global.feat.includes("WEB_UI_LOGIN"));
    mgr.global.feat.push("USERS_RIGHTS_SETUP");
    mgr.global.ur = "ALL";
    const man = plain.find((u) => u.roleIds.includes(mgr.id));
    const [old, ever] = plain.filter((u) => u.id !== man.id);
    const users = A.users.map((u) => (u.id === old.id ? Object.assign({}, u, { lockedUntil: past }) : u.id === ever.id ? Object.assign({}, u, { lockedUntil: NO_END }) : u));
    // Без срока: управляющий — 403, блокировка на месте
    const menv = await makeEnv({ actAs: man.login, fixturePatch: { access: { roles, users } } });
    assert.status(await menv.call("POST", `/access/users/${ever.id}/unlock`), 403, "PERMISSION_DENIED", "без срока — только администратор");
    assert.eq((await menv.pages("/access/users")).find((u) => u.id === ever.id).lockedUntil, NO_END, "блокировка на месте");
    const env = await makeEnv({ fixturePatch: { access: { roles, users } } });
    // Срок прошёл: снимать нечего — версия снимка и история прежние
    const was = (await env.ok("GET", "/access")).version;
    const top = (await env.pages("/access/history"))[0];
    const res = await env.call("POST", `/access/users/${old.id}/unlock`);
    assert.status(res, 200, undefined, "срок в прошлом");
    assert.eq((await env.ok("GET", "/access")).version, was, "без изменений версия та же");
    assert.eq(((await env.pages("/access/history"))[0] || {}).id, (top || {}).id, "записи истории нет");
    // Без срока: администратор снимает
    const off = await env.call("POST", `/access/users/${ever.id}/unlock`);
    assert.status(off, 200, undefined, "администратор снимает");
    assert.eq(off.body.lockedUntil, null, "блокировки нет");
  }, { needs: ["unlockAccessUser", "kind:camera"] });

  /* ----- 2FA (0.98.0): ключ и код Google Authenticator. Коды считает своя реализация TOTP (RFC 6238), её сверяет первый тест ----- */
  const sha1 = (bytes) => {
    const rol = (x, n) => ((x << n) | (x >>> (32 - n))) >>> 0, add = (...v) => v.reduce((a, b) => (a + b) >>> 0, 0);
    const msg = [...bytes, 0x80];
    while (msg.length % 64 !== 56) msg.push(0);
    const bits = BigInt(bytes.length * 8);
    for (let i = 7n; i >= 0n; i--) msg.push(Number((bits >> (i * 8n)) & 255n));
    let H = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0];
    for (let at = 0; at < msg.length; at += 64) {
      const w = Array.from({ length: 16 }, (_, i) => msg.slice(at + i * 4, at + i * 4 + 4).reduce((a, b) => a * 256 + b, 0));
      for (let i = 16; i < 80; i++) w.push(rol((w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]) >>> 0, 1));
      let [a, b, c, d, e] = H;
      w.forEach((x, i) => {
        const f = i < 20 ? (b & c) | (~b & d) : i >= 40 && i < 60 ? (b & c) | (b & d) | (c & d) : b ^ c ^ d;
        const next = add(rol(a, 5), f >>> 0, e, [0x5a827999, 0x6ed9eba1, 0x8f1bbcdc, 0xca62c1d6][Math.floor(i / 20)], x);
        [a, b, c, d, e] = [next, a, rol(b, 30), c, d];
      });
      H = [a, b, c, d, e].map((x, i) => add(H[i], x));
    }
    return H.flatMap((x) => [x >>> 24, (x >>> 16) & 255, (x >>> 8) & 255, x & 255]);
  };
  const totpDigits = (secret, ms, digits) => {
    let bits = [...secret].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join(""), key = [];
    for (; bits.length >= 8; bits = bits.slice(8)) key.push(parseInt(bits.slice(0, 8), 2));
    if (key.length > 64) key = sha1(key);
    const counter = Math.floor(ms / 30000).toString(16).padStart(16, "0").match(/../g).map((x) => parseInt(x, 16));
    const pad = (x) => Array.from({ length: 64 }, (_, i) => (key[i] || 0) ^ x);
    const mac = sha1([...pad(0x5c), ...sha1([...pad(0x36), ...counter])]), at = mac[19] & 15;
    return String((((mac[at] & 127) * 2 ** 24 + mac[at + 1] * 65536 + mac[at + 2] * 256 + mac[at + 3]) % 10 ** digits)).padStart(digits, "0");
  };
  // Ключ примеров RFC 6238 — «12345678901234567890» в Base32; настоящих ключей в тестах нет
  const RFC_KEY = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", KEY2 = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
  const msNow = (env) => (env.frozen ? env.now : Date.now());
  const codeOf = (env, secret, steps = 0) => totpDigits(secret, msNow(env) + steps * 30000, 6);
  // Код, которого сервер не примет ни в каком шаге рядом
  const badCode = (env, secret) => {
    const near = [-3, -2, -1, 0, 1, 2, 3].map((n) => codeOf(env, secret, n));
    return ["000000", "111111", "222222", "333333", "444444", "555555", "666666", "777777"].find((c) => !near.includes(c));
  };
  const TWO = { needs: ["createTwoFactorSecret", "enableTwoFactor", "disableTwoFactor"] };
  const enable = (env, ...assignments) => env.call("POST", "/access/two-factor/enable", { assignments });
  // Ключ, который выдал сервер (0.109.0): включают только такой, и только тому, кому он выдан
  const keyFor = async (env, userId) => (await env.ok("POST", "/access/two-factor/secret", { userId })).secret;
  const disable = (env, ...assignments) => env.call("POST", "/access/two-factor/disable", { assignments });
  const resultsOf = (res, msg) => { assert.status(res, 200, undefined, msg); return res.body.results.map((x) => x.result); };
  const twoUsers = () => {
    const adm = A.roles.find((r) => r.global.unr);
    const isAdm = (u) => u.roleIds.includes(adm.id) || A.groups.some((g) => g.memberIds.includes(u.id) && g.roleIds.includes(adm.id));
    const roles = JSON.parse(JSON.stringify(A.roles));
    const mgr = roles.find((r) => !r.global.unr && r.global.feat.includes("WEB_UI_LOGIN"));
    mgr.global.feat.push("USERS_RIGHTS_SETUP");
    mgr.global.ur = "ALL";
    const inMgr = (u) => u.roleIds.includes(mgr.id) || A.groups.some((g) => g.memberIds.includes(u.id) && g.roleIds.includes(mgr.id));
    const plain = A.users.filter((u) => u.enabled && u.id !== meId && !u.catalogId && !isAdm(u));
    const man = plain.find((u) => u.roleIds.includes(mgr.id) && !u.roleUntil[mgr.id]), others = plain.filter((u) => !inMgr(u) && !u.roleIds.some((r) => roles.find((x) => x.id === r).global.feat.includes("USERS_RIGHTS_SETUP")));
    return { roles, man, admin2: A.users.find((u) => u.enabled && u.id !== meId && isAdm(u)), u1: others[0], u2: others[1], u3: others[2] };
  };
  // Исходное состояние — выключено: в наборе 2FA у кого-то уже включена
  const offFor = async (env, ...users) => { await disable(env, ...users.map((u) => ({ userId: u.id }))); };

  test("2FA (0.98.0): коды — TOTP по векторам RFC 6238; сервер принимает код нынешнего шага и соседних, другие — wrongCode; ключ — только выданный этому пользователю (0.109.0)", async () => {
    for (const [sec, code] of [[59, "94287082"], [1111111109, "07081804"], [1111111111, "14050471"], [1234567890, "89005924"], [2000000000, "69279037"], [20000000000, "65353130"]])
      assert.eq([totpDigits(RFC_KEY, sec * 1000, 8), totpDigits(RFC_KEY, sec * 1000, 6)], [code, code.slice(2)], `вектор RFC 6238, ${sec} с`);
    const env = await makeEnv(), { u1, u2 } = twoUsers(), far = env.frozen ? 2 : 4;
    await offFor(env, u1);
    // Ключ, которого сервер не выдавал, и ключ другого пользователя — failed, даже с верным кодом
    assert.eq(resultsOf(await enable(env, { userId: u1.id, secret: RFC_KEY, code: codeOf(env, RFC_KEY) })), ["failed"], "ключ не выдан");
    const alien = await keyFor(env, u2.id);
    assert.eq(resultsOf(await enable(env, { userId: u1.id, secret: alien, code: codeOf(env, alien) })), ["failed"], "ключ выдан другому");
    let secret = await keyFor(env, u1.id);
    const near = [-1, 0, 1].map((n) => codeOf(env, secret, n));
    for (const n of [-far, far]) {
      const code = codeOf(env, secret, n);
      if (!near.includes(code)) assert.eq(resultsOf(await enable(env, { userId: u1.id, secret, code })), ["wrongCode"], `код на ${n} шага от нынешнего`);
    }
    // По настоящим часам шаг может смениться между расчётом и ответом: там проверяется только нынешний код
    for (const n of env.frozen ? [-1, 0, 1] : [0]) {
      assert.eq(resultsOf(await enable(env, { userId: u1.id, secret, code: codeOf(env, secret, n) })), ["ok"], `код на ${n} шаг от нынешнего`);
      await offFor(env, u1);
      // Включённый ключ второй раз не включают: он больше не выдан
      assert.eq(resultsOf(await enable(env, { userId: u1.id, secret, code: codeOf(env, secret) })), ["failed"], "ключ уже использован");
      secret = await keyFor(env, u1.id);
    }
  }, TWO);

  test("2FA (0.98.0): новый ключ — 160 бит Base32, каждый раз другой, ничего не записывает; включение — итог по каждому, ok, alreadyEnabled, userNotFound, wrongCode, failed", async () => {
    const env = await makeEnv(), { u1, u2, u3 } = twoUsers();
    await offFor(env, u1, u2, u3);
    const was = await env.ok("GET", "/access");
    const [k1, k2] = [await env.ok("POST", "/access/two-factor/secret", { userId: u1.id }), await env.ok("POST", "/access/two-factor/secret", { userId: u1.id })];
    assert.ok(/^[A-Z2-7]{32}$/.test(k1.secret) && /^[A-Z2-7]{32}$/.test(k2.secret) && k1.secret !== k2.secret, "ключи разные, Base32 без заполнения");
    assert.eq([(await env.ok("GET", "/access")).version, (await readUser(env, u1.id)).twoFactorEnabled], [was.version, false], "создание ключа ничего не записало");
    assert.status(await env.call("POST", "/access/two-factor/secret", { userId: NEW_ID }), 404, "NOT_FOUND");
    const seen = [], stop = ApiTest.subscribeForTest((m) => m.type === "entity.changed" && m.kind === "access" && seen.push(m.version));
    const [s2, s3] = [await keyFor(env, u2.id), await keyFor(env, u3.id)];
    const res = await enable(env, { userId: u1.id, secret: k1.secret, code: codeOf(env, k1.secret) }, { userId: NEW_ID, secret: KEY2 }, { userId: u2.id, secret: s2, code: badCode(env, s2) }, { userId: u3.id, secret: s3 });
    assert.eq(res.body.results, [{ userId: u1.id, result: "ok" }, { userId: NEW_ID, result: "userNotFound" }, { userId: u2.id, result: "wrongCode" }, { userId: u3.id, result: "ok" }], "итоги в порядке списка");
    const now = (await env.ok("GET", "/access")).version;
    assert.ok(now !== was.version && res.headers.etag === `"${now}"`, "новая версия снимка прав в ETag");
    const flags = async () => { const all = await env.pages("/access/users"); return [u1, u2, u3].map((u) => all.find((x) => x.id === u.id).twoFactorEnabled); };
    assert.eq(await flags(), [true, false, true], "признаки пользователей");
    const h = (await env.pages("/access/history")).slice(0, 2);
    assert.ok([u1, u3].every((u) => h.some((x) => x.userId === u.id && x.text.includes(u.login))), "в истории прав — запись на каждого включённого");
    if (ApiTest.can("feature:journalAudit") && ApiTest.can("listJournal"))
      assert.ok((await env.ok("GET", "/journal?kind=api.enableTwoFactor&limit=5")).items.some((x) => x.fields && x.fields.path === "/access/two-factor/enable"), "запись аудита");
    // Уже включён — прежний ключ остаётся: код нового ключа его не выключит
    assert.eq(resultsOf(await enable(env, { userId: u1.id, secret: KEY2 })), ["alreadyEnabled"]);
    // Ключ, которого сервер не выдавал (0.109.0), — failed
    assert.eq(resultsOf(await enable(env, { userId: u2.id, secret: KEY2 })), ["failed"]);
    assert.eq([(await env.ok("GET", "/access")).version, await flags()], [now, [true, false, true]], "без ok ничего не меняется, и версия тоже");
    await ApiTest.settle();
    stop();
    assert.eq(seen, [now], "в потоке — одно событие entity.changed (access) с новой версией");
  }, TWO);

  test("2FA (0.98.0): администратор выключает без кода — ok, notEnabled, userNotFound; выключенный включается снова с другим ключом", async () => {
    const env = await makeEnv(), { u1, u2, admin2 } = twoUsers();
    await offFor(env, u1, u2, admin2);
    assert.eq(resultsOf(await enable(env, { userId: u1.id, secret: await keyFor(env, u1.id) }, { userId: admin2.id, secret: await keyFor(env, admin2.id) })), ["ok", "ok"], "администратор включает и администратору");
    const was = (await env.ok("GET", "/access")).version;
    const res = await disable(env, { userId: u1.id }, { userId: u2.id }, { userId: NEW_ID }, { userId: admin2.id });
    assert.eq(resultsOf(res), ["ok", "notEnabled", "userNotFound", "ok"]);
    const now = (await env.ok("GET", "/access")).version;
    assert.ok(now !== was && res.headers.etag === `"${now}"`, "новая версия снимка прав");
    const h = (await env.pages("/access/history"))[0];
    assert.ok([u1.id, admin2.id].includes(h.userId), "запись истории прав");
    assert.eq((await readUser(env, u1.id)).twoFactorEnabled, false, "признак снят");
    assert.eq(resultsOf(await disable(env, { userId: u1.id })), ["notEnabled"], "повтор");
    assert.eq((await env.ok("GET", "/access")).version, now, "повтор версию не меняет");
    const again = await keyFor(env, u1.id);
    assert.eq(resultsOf(await enable(env, { userId: u1.id, secret: again, code: codeOf(env, again) })), ["ok"], "снова, с другим ключом");
  }, TWO);

  test("2FA (0.98.0): обычный человек — только себя: включает, выключает с верным кодом, без кода и с неверным — wrongCode; чужой в списке — 403, и не меняется никто", async () => {
    const { u1, u2 } = twoUsers();
    const env = await makeEnv({ actAs: u1.login });
    assert.status(await env.call("POST", "/access/two-factor/secret", { userId: u2.id }), 403, "PERMISSION_DENIED", "ключ для другого");
    assert.status(await env.call("POST", "/access/two-factor/secret", { userId: NEW_ID }), 403, "PERMISSION_DENIED", "есть ли такой пользователь, ответ не выдаёт");
    const { secret } = await env.ok("POST", "/access/two-factor/secret", { userId: u1.id });
    assert.status(await enable(env, { userId: u1.id, secret }, { userId: u2.id, secret: KEY2 }), 403, "PERMISSION_DENIED", "чужой в списке включения");
    assert.eq((await readUser(env, u1.id)).twoFactorEnabled, false, "себя в этом списке тоже не включил");
    assert.eq(resultsOf(await enable(env, { userId: u1.id, secret, code: badCode(env, secret) })), ["wrongCode"], "код из другого приложения");
    assert.eq(resultsOf(await enable(env, { userId: u1.id, secret, code: codeOf(env, secret) })), ["ok"], "себе — с кодом");
    assert.eq(resultsOf(await disable(env, { userId: u1.id })), ["wrongCode"], "без кода");
    assert.eq(resultsOf(await disable(env, { userId: u1.id, code: badCode(env, secret) })), ["wrongCode"], "неверный код");
    assert.status(await disable(env, { userId: u1.id, code: codeOf(env, secret) }, { userId: u2.id }), 403, "PERMISSION_DENIED", "чужой в списке выключения");
    assert.eq((await readUser(env, u1.id)).twoFactorEnabled, true, "после отказов 2FA осталась");
    assert.eq(resultsOf(await disable(env, { userId: u1.id, code: codeOf(env, secret) })), ["ok"], "верный код");
    assert.eq((await readUser(env, u1.id)).twoFactorEnabled, false, "выключен");
  }, TWO);

  test("2FA (0.98.0): пользователь в списке дважды — 422, и не меняется никто: одним запросом коды не перебрать", async () => {
    const { u1 } = twoUsers();
    const env = await makeEnv({ actAs: u1.login });
    const twice = await enable(env, { userId: u1.id, secret: RFC_KEY }, { userId: u1.id, secret: KEY2 });
    assert.status(twice, 422, "VALIDATION_FAILED");
    assert.eq([twice.body.field, twice.body.params.reason], ["assignments/1/userId", "duplicate"], "поле и причина");
    const own = await keyFor(env, u1.id);
    assert.eq(resultsOf(await enable(env, { userId: u1.id, secret: own })), ["wrongCode"], "себе — без кода нельзя (0.109.0)");
    assert.eq(resultsOf(await enable(env, { userId: u1.id, secret: own, code: codeOf(env, own) })), ["ok"]);
    assert.status(await disable(env, { userId: u1.id, code: badCode(env, own) }, { userId: u1.id, code: codeOf(env, own) }), 422, "VALIDATION_FAILED");
    assert.eq((await readUser(env, u1.id)).twoFactorEnabled, true, "2FA осталась");
  }, TWO);

  test("2FA (0.98.0): управляющий пользователями меняет других без кода, «Администратора» — нет: 403, и не меняется никто из списка", async () => {
    const { roles, man, admin2, u1 } = twoUsers();
    const env = await makeEnv({ actAs: man.login, fixturePatch: { access: { roles } } });
    await offFor(env, u1);
    assert.status(await env.call("POST", "/access/two-factor/secret", { userId: admin2.id }), 403, "PERMISSION_DENIED", "ключ для администратора");
    assert.status(await enable(env, { userId: u1.id, secret: RFC_KEY }, { userId: admin2.id, secret: KEY2 }), 403, "PERMISSION_DENIED", "администратор в списке включения");
    assert.eq((await readUser(env, u1.id)).twoFactorEnabled, false, "обычного пользователя из списка тоже не включил");
    const [k1, km] = [await keyFor(env, u1.id), await keyFor(env, man.id)];
    assert.eq(resultsOf(await enable(env, { userId: u1.id, secret: k1 }, { userId: man.id, secret: km, code: codeOf(env, km) })), ["ok", "ok"], "другому без кода, себе — с кодом");
    assert.status(await disable(env, { userId: u1.id }, { userId: admin2.id }), 403, "PERMISSION_DENIED", "администратор в списке выключения");
    assert.eq((await readUser(env, u1.id)).twoFactorEnabled, true, "обычного из списка тоже не выключил");
    assert.eq(resultsOf(await disable(env, { userId: u1.id }, { userId: man.id })), ["ok", "ok"], "без кода");
  }, TWO);

  test("2FA (0.98.0): ключа нет ни в одном ответе — права, история, журнал, поток, отказ, применение черновика; неверный ключ и код — 422 без самого значения", async () => {
    const env = await makeEnv(), { u1 } = twoUsers();
    await offFor(env, u1);
    const seen = [], stop = ApiTest.subscribeForTest((m) => seen.push(m));
    const wrong = await enable(env, { userId: u1.id, secret: `${RFC_KEY}1` });
    assert.status(wrong, 422, "VALIDATION_FAILED", "знак не из Base32");
    const short = await enable(env, { userId: u1.id, secret: RFC_KEY.slice(0, 15) });
    assert.status(short, 422, "VALIDATION_FAILED", "короткий ключ");
    const letters = await enable(env, { userId: u1.id, secret: RFC_KEY, code: "12345x" });
    assert.status(letters, 422, "VALIDATION_FAILED", "код не из цифр");
    assert.ok(!letters.body.message.includes("12345x"), "код в текст ошибки не попал");
    const secret = await keyFor(env, u1.id);
    const on = await enable(env, { userId: u1.id, secret, code: codeOf(env, secret) });
    assert.eq(resultsOf(on), ["ok"]);
    const again = await enable(env, { userId: u1.id, secret });
    const applied = await sendUser(env, Object.assign({}, await readUser(env, u1.id), { name: "Другое имя" }));
    assert.status(applied, 200);
    const stale = await env.call("POST", "/access/apply", { version: "net-takoi", changes: [], history: [], cellHistory: [] });
    const reads = [await env.access(), await env.ok("GET", "/access/policy"), await env.ok("GET", "/reference"), await env.ok("GET", "/me")];
    if (ApiTest.can("listJournal")) reads.push(await env.ok("GET", "/journal?limit=100"));
    const off = await disable(env, { userId: u1.id });
    reads.push(await env.pages("/access/history"));
    await ApiTest.settle();
    stop();
    assert.ok(seen.length > 0, "поток шёл");
    // Начало ключа: и обрезанное значение — утечка
    const all = JSON.stringify([wrong, short, letters, on, again, applied, stale, off, reads, seen]);
    assert.ok(!all.includes(RFC_KEY.slice(0, 12)) && !all.includes(secret.slice(0, 12)), "ключа нет");
  }, TWO);

  test("2FA (0.98.0): POST /access/apply признак не меняет — прочитанная запись, старая запись с другим признаком, запись без поля; новый пользователь — выключен; удаление стирает и ключ", async () => {
    const env = await makeEnv(), { u1 } = twoUsers();
    await offFor(env, u1);
    const before = await readUser(env, u1.id);
    assert.eq(before.twoFactorEnabled, false, "прочитано до включения");
    assert.eq(resultsOf(await enable(env, { userId: u1.id, secret: await keyFor(env, u1.id) })), ["ok"]);
    const { twoFactorEnabled, ...bare } = before;
    for (const [value, what] of [[await readUser(env, u1.id), "прочитанная запись"], [before, "признак сменился между чтением и применением"], [bare, "прежний запрос без поля"]]) {
      assert.status(await sendUser(env, Object.assign({}, value, { name: `Имя — ${what}` })), 200, undefined, what);
      const now = await readUser(env, u1.id);
      assert.eq([now.name, now.twoFactorEnabled], [`Имя — ${what}`, true], what);
    }
    assert.status(await sendUser(env, Object.assign({}, bare, { id: NEW_ID, login: "novyi.chelovek", twoFactorEnabled: true })), 200, undefined, "новый пользователь с присланным признаком");
    assert.eq((await readUser(env, NEW_ID)).twoFactorEnabled, false, "у нового пользователя 2FA выключена");
    // Удалили и создали с тем же id: ключ прежнего пользователя к новому не переходит
    assert.eq(resultsOf(await enable(env, { userId: NEW_ID, secret: await keyFor(env, NEW_ID) })), ["ok"]);
    const { version } = await env.ok("GET", "/access");
    assert.status(await env.call("POST", "/access/apply", { version, changes: [{ kind: "user", id: NEW_ID, op: "delete" }], history: [], cellHistory: [] }), 200, undefined, "удаление");
    assert.status(await sendUser(env, Object.assign({}, bare, { id: NEW_ID, login: "novyi.chelovek" })), 200, undefined, "создан с тем же id");
    assert.eq((await readUser(env, NEW_ID)).twoFactorEnabled, false, "ключ удалён вместе с пользователем");
    assert.eq(resultsOf(await disable(env, { userId: NEW_ID })), ["notEnabled"]);
  }, TWO);

  test("2FA (0.98.0): удалить и записать снова одним пакетом — ключ стёрт; без права менять этого человека — 403, и 2FA остаётся", async () => {
    const { roles, man, admin2, u1 } = twoUsers();
    const again = async (env, id) => {
      const { version } = await env.ok("GET", "/access");
      return env.call("POST", "/access/apply", { version, changes: [{ kind: "user", id, op: "delete" }, { kind: "user", id, op: "set", value: await readUser(env, id) }], history: [], cellHistory: [] });
    };
    const env = await makeEnv();
    await offFor(env, u1);
    assert.eq(resultsOf(await enable(env, { userId: u1.id, secret: await keyFor(env, u1.id) })), ["ok"]);
    assert.status(await again(env, u1.id), 200);
    assert.eq([(await readUser(env, u1.id)).twoFactorEnabled, resultsOf(await disable(env, { userId: u1.id }))], [false, ["notEnabled"]], "ключ стёрт");
    // Запись та же, но пакет снял бы 2FA: себе — без кода, управляющий — у администратора
    const stand = { twoFactorKeys: { [u1.id]: RFC_KEY, [admin2.id]: KEY2 } };
    for (const [who, whom, what] of [[u1, u1, "обычный человек — себе"], [u1, admin2, "обычный человек — администратору"], [man, admin2, "управляющий — администратору"]]) {
      const other = await makeEnv({ actAs: who.login, fixturePatch: { access: { roles }, stand } });
      if (!(await readUser(other, whom.id)).twoFactorEnabled) ApiTest.skip("стенд не берёт ключи из stand.twoFactorKeys");
      assert.status(await again(other, whom.id), 403, "PERMISSION_DENIED", what);
      assert.eq((await readUser(other, whom.id)).twoFactorEnabled, true, `${what}: 2FA осталась`);
    }
  }, TWO);

  test("2FA (0.98.0): синхронизация каталога удалила человека — ключ тоже: у нового пользователя с тем же id 2FA выключена", async () => {
    const people = people0().filter((p) => A.users.some((u) => u.catalogId === cat0.id && u.login === p.login));
    const gone = A.users.find((u) => u.catalogId === cat0.id && u.login === people[people.length - 1].login);
    const env = await withPeople(people.slice(0, -1));
    await offFor(env, gone);
    assert.eq(resultsOf(await enable(env, { userId: gone.id, secret: await keyFor(env, gone.id) })), ["ok"]);
    await sync(env);
    assert.eq(await userRow(env, gone.id), undefined, "синхронизация удалила");
    assert.status(await sendUser(env, Object.assign({}, copy(plainUser), { id: gone.id, login: "novyi.chelovek" })), 200, undefined, "создан с тем же id");
    assert.eq(resultsOf(await disable(env, { userId: gone.id })), ["notEnabled"]);
  }, { needs: [...TWO.needs, ...CATALOG_USERS.needs] });

  test("2FA (0.98.0): аудит называет, кого изменили и кому не удалось — логин и result; кода и ключа в записи нет", async () => {
    const env = await makeEnv(), { u1, u2 } = twoUsers();
    await offFor(env, u1, u2);
    const [k1, k2] = [await keyFor(env, u1.id), await keyFor(env, u2.id)];
    const code = codeOf(env, k1), wrong = badCode(env, k2);
    const last = async (op) => (await env.ok("GET", `/journal?kind=api.${op}&limit=1`)).items[0];
    assert.eq(resultsOf(await enable(env, { userId: u1.id, secret: k1, code }, { userId: u2.id, secret: k2, code: wrong })), ["ok", "wrongCode"]);
    const on = await last("enableTwoFactor");
    assert.ok(on.text.includes(u1.name) && on.text.includes(`${u2.login} — wrongCode`), `включение: ${on.text}`);
    assert.eq(resultsOf(await disable(env, { userId: u1.id, code }, { userId: u2.id, code: wrong })), ["ok", "notEnabled"]);
    const off = await last("disableTwoFactor");
    assert.ok(off.text.includes(u1.name) && off.text.includes(`${u2.login} — notEnabled`), `выключение: ${off.text}`);
    // id и время записи и id узла (fields.node, с 0.104.0) тоже из цифр: совпасть с кодом они не должны
    const seen = JSON.stringify([on, off].map(({ text, fields: { node, ...fields } }) => [text, fields]));
    assert.ok(![k1.slice(0, 12), k2.slice(0, 12), code, wrong].some((x) => seen.includes(x)), "кода и ключа нет");
  }, { needs: [...TWO.needs, "listJournal", "feature:journalAudit"] });

  test("2FA (0.98.0): признак в черновике права управляющего не расширяет — чужая запись администратора с другим признаком правкой не считается", async () => {
    const { roles, man, admin2 } = twoUsers();
    const env = await makeEnv({ actAs: man.login, fixturePatch: { access: { roles } } });
    const was = await readUser(env, admin2.id);
    assert.status(await sendUser(env, Object.assign({}, was, { twoFactorEnabled: !was.twoFactorEnabled })), 200, undefined, "отличается только признак");
    assert.eq((await readUser(env, admin2.id)).twoFactorEnabled, was.twoFactorEnabled, "признак прежний");
  }, TWO);

  test("2FA (0.98.0): система без операций — признака у пользователей нет, прежние ответы те же", async () => {
    const operations = FX.reference.capabilities.operations.filter((x) => !/TwoFactor/.test(x));
    const env = await makeEnv({ fixturePatch: { reference: { capabilities: { operations } } } });
    assert.ok((await env.pages("/access/users")).every((u) => !("twoFactorEnabled" in u)), "поля нет");
    assert.status(await env.call("POST", "/access/two-factor/enable", { assignments: [{ userId: meId, secret: RFC_KEY }] }), 404, "NO_ROUTE");
  }, TWO);

  /* ----- Требование 2FA у роли и пользователя (0.99.0): хранится в снимке прав, своё не меняется ----- */
  const RULE = { needs: ["feature:accessTwoFactorRule"] };
  const sendRole = async (env, value) => {
    const { version } = await env.ok("GET", "/access");
    return env.call("POST", "/access/apply", { version, changes: [{ kind: "role", id: value.id, op: "set", value }], history: [], cellHistory: [] });
  };
  const readRole = async (env, id) => (await env.ok("GET", "/access")).roles.find((r) => r.id === id);

  test("Требование 2FA (0.99.0): роль и пользователь хранят требование; запрос без поля его оставляет, false и null снимают; значение вне списка — 422", async () => {
    const env = await makeEnv(), { u1 } = twoUsers();
    const role = await readRole(env, weakRole.id);
    assert.eq(role.twoFactorRequired ?? false, false, "нет поля — не требует");
    assert.status(await sendRole(env, Object.assign({}, role, { twoFactorRequired: true })), 200, undefined, "роль требует");
    assert.eq((await readRole(env, role.id)).twoFactorRequired, true, "роль записана");
    const { twoFactorRequired, ...bareRole } = await readRole(env, role.id);
    assert.status(await sendRole(env, Object.assign({}, bareRole, { comment: "без поля" })), 200, undefined, "прежний запрос роли");
    assert.eq((await readRole(env, role.id)).twoFactorRequired, true, "клиент до 0.99.0 требование не снимает");
    assert.status(await sendRole(env, Object.assign({}, bareRole, { twoFactorRequired: false })), 200, undefined, "false");
    assert.eq(Boolean((await readRole(env, role.id)).twoFactorRequired), false, "false снимает требование");
    const user = await readUser(env, u1.id);
    for (const rule of ["required", "exempt"]) {
      assert.status(await sendUser(env, Object.assign({}, user, { twoFactorRule: rule })), 200, undefined, rule);
      assert.eq((await readUser(env, u1.id)).twoFactorRule, rule, `записано ${rule}`);
    }
    assert.status(await sendUser(env, Object.assign({}, user, { twoFactorRule: "always" })), 422, "VALIDATION_FAILED", "значение вне списка");
    assert.status(await sendUser(env, Object.assign({}, user, { name: "Без поля" })), 200, undefined, "запрос без поля");
    assert.eq((await readUser(env, u1.id)).twoFactorRule, "exempt", "клиент до 0.99.0 требование не снимает");
    assert.status(await sendUser(env, Object.assign({}, user, { twoFactorRule: null })), 200, undefined, "null");
    assert.eq((await readUser(env, u1.id)).twoFactorRule, undefined, "null снимает: как в ролях");
  }, RULE);

  test("Требование 2FA (0.99.0): своё требование не меняет и администратор — 403 PERMISSION_DENIED; чужое — меняет", async () => {
    const env = await makeEnv(), { admin2 } = twoUsers();
    const mine = await readUser(env, meId);
    assert.status(await sendUser(env, Object.assign({}, mine, { twoFactorRule: "exempt" })), 403, "PERMISSION_DENIED", "освободить себя");
    assert.eq((await readUser(env, meId)).twoFactorRule, undefined, "своё не изменилось");
    assert.status(await sendUser(env, Object.assign({}, mine, { name: "Другое имя" })), 200, undefined, "остальное в своей записи меняется");
    const other = await readUser(env, admin2.id);
    assert.status(await sendUser(env, Object.assign({}, other, { twoFactorRule: "exempt" })), 200, undefined, "другой администратор");
  }, RULE);

  test("Требование 2FA (0.99.0): система без accessTwoFactorRule — требование у роли или пользователя — 422 NOT_SUPPORTED", async () => {
    const features = FX.reference.capabilities.features.filter((x) => x !== "accessTwoFactorRule");
    const env = await makeEnv({ fixturePatch: { reference: { capabilities: { features } } } }), { u1 } = twoUsers();
    const role = await readRole(env, weakRole.id);
    const res = await sendRole(env, Object.assign({}, role, { twoFactorRequired: true }));
    assert.status(res, 422, "NOT_SUPPORTED", "роль");
    assert.eq(res.body.field, "twoFactorRequired", "поле роли");
    const user = await readUser(env, u1.id);
    assert.status(await sendUser(env, Object.assign({}, user, { twoFactorRule: "required" })), 422, "NOT_SUPPORTED", "пользователь");
    assert.status(await sendRole(env, Object.assign({}, role, { twoFactorRequired: false })), 200, undefined, "false — прежнее поведение");
  }, RULE);

  test("Требование 2FA (0.99.0, 0.109.0): обязательную себе 2FA не снять ролью — администратору можно; требование роли администратора меняет только администратор; у «Администратора» не меняется", async () => {
    const admin = A.roles.find((r) => r.global.unr);
    const env = await makeEnv();
    // Своя роль: администратор требование включает и снимает (0.109.0), уходит из роли
    const me0 = await readUser(env, meId);
    assert.status(await sendUser(env, Object.assign({}, me0, { roleIds: [...me0.roleIds, weakRole.id] })), 200, undefined, "себе ещё роль");
    const role = await readRole(env, weakRole.id);
    assert.status(await sendRole(env, Object.assign({}, role, { twoFactorRequired: true })), 200, undefined, "своей роли — требовать");
    assert.status(await sendRole(env, Object.assign({}, await readRole(env, weakRole.id), { twoFactorRequired: false })), 200, undefined, "администратор — своей роли снять");
    // Не администратор: обязательную себе 2FA ролью не снять
    const { roles: ownRoles, man: boss } = twoUsers();
    const bossRole = ownRoles.find((r) => boss.roleIds.includes(r.id) && r.global.feat.includes("USERS_RIGHTS_SETUP"));
    bossRole.twoFactorRequired = true;
    const self = await makeEnv({ actAs: boss.login, fixturePatch: { access: { roles: ownRoles } } });
    assert.status(await sendRole(self, Object.assign({}, await readRole(self, bossRole.id), { twoFactorRequired: false })), 403, "PERMISSION_DENIED", "управляющий — своей роли снять");
    const builtin = await readRole(env, admin.id);
    assert.status(await sendRole(env, Object.assign({}, builtin, { twoFactorRequired: true })), 409, "BUILTIN", "у «Администратора»");
    // Управляющий не меняет требование роли, которую держит администратор
    const { roles: mgrRoles, man, admin2 } = twoUsers();
    // Роль, которую держит администратор: её требование управляющий не меняет; роль без администраторов — меняет
    const users = JSON.parse(JSON.stringify(A.users));
    users.find((u) => u.id === admin2.id).roleIds.push(weakRole.id);
    const managed = await makeEnv({ actAs: man.login, fixturePatch: { access: { roles: mgrRoles, users } } });
    const held = await readRole(managed, weakRole.id);
    assert.status(await sendRole(managed, Object.assign({}, held, { twoFactorRequired: true })), 403, "PERMISSION_DENIED", "роль администратора");
    const alone = await makeEnv({ actAs: man.login, fixturePatch: { access: { roles: mgrRoles } } });
    const adminIds = new Set(A.users.filter((u) => u.roleIds.includes(admin.id)).map((u) => u.id));
    const free = (await alone.ok("GET", "/access")).roles.find((r) => !r.global.unr && !r.global.feat.includes("USERS_RIGHTS_SETUP") && !A.users.some((u) => adminIds.has(u.id) && u.roleIds.includes(r.id)) && !A.groups.some((g) => g.roleIds.includes(r.id) && (g.roleIds.includes(admin.id) || g.memberIds.some((m) => adminIds.has(m)))));
    assert.ok(free, "есть роль без администраторов");
    assert.status(await sendRole(alone, Object.assign({}, free, { twoFactorRequired: true })), 200, undefined, "роль без администраторов");
  }, RULE);

  test("Политика входа (0.99.0): PATCH только с twoFactor (клиент до 0.99.0) снимает twoFactorAll", async () => {
    const env = await makeEnv();
    assert.status(await policyPatch(env, { twoFactor: "admins", twoFactorAll: true }), 200, undefined, "всем");
    const res = await policyPatch(env, { twoFactor: "off" });
    assert.status(res, 200);
    assert.eq([res.body.twoFactor, res.body.twoFactorAll], ["off", false], "прежний клиент выключил 2FA");
  }, { needs: ["getAccessPolicy", "patchAccessPolicy", "policyField:twoFactorAll"] });

  test("Политика входа (0.99.0): twoFactorAll — false по умолчанию; PATCH меняет только её; не boolean — 422", async () => {
    const env = await makeEnv();
    const P = await env.ok("GET", "/access/policy");
    assert.eq(P.twoFactorAll ?? false, false, "по умолчанию — false");
    const res = await policyPatch(env, { twoFactor: "admins", twoFactorAll: true });
    assert.status(res, 200);
    assert.eq([res.body.twoFactor, res.body.twoFactorAll, res.body.pwdMinLength], ["admins", true, P.pwdMinLength], "изменены twoFactor и twoFactorAll");
    assert.status(await policyPatch(env, { twoFactorAll: "yes" }), 422, "VALIDATION_FAILED", "не boolean");
  }, { needs: ["getAccessPolicy", "patchAccessPolicy", "policyField:twoFactorAll"] });

  /* ----- Права вошедшего (0.97.0): GET /me → rights и Unit.denied. Поля необязательны: система без них тест проходит ----- */
  const loginWith = (pick) => {
    const ids = new Set(A.roles.filter((r) => !r.global.unr && pick(r.global)).map((r) => r.id));
    return (A.users.find((u) => u.enabled && u.roleIds.length === 1 && ids.has(u.roleIds[0]) && !u.roleUntil[u.roleIds[0]] && !A.groups.some((g) => g.memberIds.includes(u.id))) || {}).login;
  };
  // Незнакомые поля записи тест пропускает (UnitDenial); причина — текстом: «edit DEVICES_SETUP», «edit cam:FULL», «folders»
  const denial = (u, ability) => {
    const d = (u.denied || []).find((x) => x.ability === ability);
    return d && [d.feature, d.right && `${d.right.class}:${d.right.level}`].filter(Boolean).join(" ");
  };
  // Одна роль на человека: её функции и уровень камеры
  const oneRole = (g, cam) => {
    const login = loginWith((x) => x.feat.includes("WEB_UI_LOGIN"));
    if (!login) ApiTest.skip("в наборе нет человека с одной ролью");
    const user = A.users.find((u) => u.login === login), role = A.roles.find((r) => r.id === user.roleIds[0]);
    const mine = Object.assign({}, role, { global: Object.assign({}, role.global, g), objectAccess: {}, folderAccess: {}, kindAccess: Object.assign({}, role.kindAccess, cam ? { cam } : {}) });
    return { login, user, role: mine, roles: A.roles.map((r) => (r.id === role.id ? mine : r)) };
  };

  test("Права вошедшего (0.97.0): /me называет функции и уровень настройки прав действующих ролей", async () => {
    const boss = (await (await makeEnv()).ok("GET", "/me")).rights;
    if (!boss) ApiTest.skip("система прав вошедшего не называет");
    assert.eq([boss.admin, boss.ur], [true, "ALL"], "администратор");
    const pick = (g) => g.feat.includes("DEVICES_SETUP") && g.feat.includes("WEB_UI_LOGIN") && !g.feat.includes("USERS_RIGHTS_SETUP");
    const login = loginWith(pick);
    if (!login) ApiTest.skip("в наборе нет человека с такой ролью");
    const env = await makeEnv({ actAs: login });
    const mine = (await env.ok("GET", "/me")).rights;
    const user = A.users.find((u) => u.login === login);
    assert.eq([mine.admin, mine.ur], [false, "NO"], "не администратор, прав пользователей не настраивает");
    assert.eq(mine.feat.slice().sort(), A.roles.find((r) => r.id === user.roleIds[0]).global.feat.slice().sort(), "функции роли");
    // Уровень без функции ничего не даёт; с функцией — тот, что у роли
    const roles = A.roles.map((r) => (r.id === user.roleIds[0] ? Object.assign({}, r, { global: Object.assign({}, r.global, { ur: "DEV" }) }) : r));
    const off = await makeEnv({ actAs: login, fixturePatch: { access: { roles } } });
    assert.eq((await off.ok("GET", "/me")).rights.ur, "NO", "уровень без функции");
    roles.forEach((r) => r.id === user.roleIds[0] && (r.global.feat = r.global.feat.concat("USERS_RIGHTS_SETUP")));
    const on = await makeEnv({ actAs: login, fixturePatch: { access: { roles } } });
    assert.eq((await on.ok("GET", "/me")).rights.ur, "DEV", "уровень с функцией");
  }, { needs: ["kind:camera", "feature:accessUserRights"] });

  test("Права вошедшего (0.97.0): объект называет, чего нельзя и какого права нет", async () => {
    const first = async (env) => (await env.ok("GET", "/units?kind=camera&limit=1")).items[0];
    const boss = await makeEnv();
    if (!(await boss.ok("GET", "/me")).rights) ApiTest.skip("система прав вошедшего не называет");
    assert.eq((await first(boss)).denied, undefined, "администратору ничего не запрещено");
    const as = async ({ login, roles }, users) => makeEnv({ actAs: login, fixturePatch: { access: Object.assign({ roles }, users ? { users } : {}) } });
    const cam = async (feat, level) => first(await as(oneRole({ feat: ["WEB_UI_LOGIN", ...feat] }, level)));
    const reader = await cam([], "FULL");
    for (const ability of ["edit", "delete"]) assert.eq(denial(reader, ability), "DEVICES_SETUP", ability);
    assert.eq(denial(await cam(["DEVICES_SETUP"], "ARCH_MANAGE"), "edit"), "cam:FULL", "нужен полный доступ");
    const full = await cam(["DEVICES_SETUP"], "FULL");
    const whole = (u) => (u.denied || []).find((d) => d.ability === "edit" && !d.fields);
    const part = (u) => (u.denied || []).find((d) => d.ability === "edit" && d.fields);
    assert.eq(whole(full), undefined, "полный доступ — правка открыта");
    assert.eq(denial(full, "folders"), "", "папки ведёт администратор");
    // Запись в хранилища настраивает своя функция; fields и except необязательны — без них судится весь объект
    if (part(full)) assert.ok(part(full).feature === "ARCHIVES_SETUP" && part(full).fields.includes("recordMode"), "без функции архивов запись закрыта");
    const recorder = whole(await cam(["ARCHIVES_SETUP"], "ONLY_ARCHIVE"));
    if (recorder.except) assert.ok(recorder.feature === "DEVICES_SETUP" && recorder.except.includes("recordMode"), "с функцией архивов открыта одна запись");
    assert.eq((await cam(["DEVICES_SETUP", "ARCHIVES_SETUP"], "FULL")).denied.some((d) => d.ability === "edit"), false, "обе функции — открыто всё");
    // Функция одной роли и уровень другой права не дают
    const two = oneRole({ feat: ["WEB_UI_LOGIN", "DEVICES_SETUP"] }, "FORBID");
    const other = A.roles.find((r) => r.id !== two.role.id && !r.global.unr);
    const roles = two.roles.map((r) => (r.id === other.id ? Object.assign({}, r, { global: Object.assign({}, r.global, { feat: ["WEB_UI_LOGIN"] }), kindAccess: Object.assign({}, r.kindAccess, { cam: "FULL" }) }) : r));
    const users = A.users.map((u) => (u.id === two.user.id ? Object.assign({}, u, { roleIds: [two.role.id, other.id] }) : u));
    assert.eq(denial(await first(await as({ login: two.login, roles }, users)), "edit"), "cam:FULL", "функция и уровень — у одной роли");
  }, { needs: ["kind:camera"] });

  test("Права вошедшего, СКУД (vms.acs/1 1.4, F247): объект СКУД без уровня CONF класса acfa — edit и delete с правом acfa:CONF; уровень из исключения объекта и папки; замок на камере — сначала cam:FULL; правка без права — 403 (0.109.0)", async () => {
    const boss = await makeEnv();
    if (!(await boss.ok("GET", "/me")).rights) ApiTest.skip("система прав вошедшего не называет");
    const unitOf = async (env, uid) => env.ok("GET", `/units/${uid}`);
    // Замок системы СКУД и замок на камере (камера-домофон), если он есть в наборе
    const byId = new Map(FX.devices.map((d) => [d.id, d]));
    const lock = FX.devices.find((d) => d.type === "acfa_lock" && byId.get(d.parentId)?.type === "acfa");
    const onCam = FX.devices.find((d) => d.type === "acfa_lock" && byId.get(d.parentId)?.type === "camera");
    assert.eq((await unitOf(boss, lock.id)).denied, undefined, "администратору ничего не запрещено");
    // Одна роль с DEVICES_SETUP: уровни cam и acfa по умолчанию роли, исключения объекта и папки
    const as = (cam, acfa, more) => {
      const one = oneRole({ feat: ["WEB_UI_LOGIN", "DEVICES_SETUP"] }, cam);
      one.roles = one.roles.map((r) => (r.id === one.role.id ? Object.assign({}, r, { kindAccess: Object.assign({}, r.kindAccess, { acfa }) }, more || {}) : r));
      return makeEnv({ actAs: one.login, fixturePatch: { access: { roles: one.roles } } });
    };
    const both = (u, want, msg) => ["edit", "delete"].forEach((ability) => assert.eq(denial(u, ability), want, `${msg}: ${ability}`));
    const low = await as("FULL", "MANAGE");
    const u = await unitOf(low, lock.id);
    both(u, "acfa:CONF", "уровень ниже CONF");
    // С 0.109.0 запрет — и отказ: 403 с тем же правом, что в denied
    const no = await low.call("PATCH", `/units/${lock.id}`, { name: "Замок — правка" }, { "If-Match": `"${u.version}"` });
    assert.status(no, 403, "PERMISSION_DENIED", "правка без уровня CONF");
    assert.eq(no.body.params.right, { class: "acfa", level: "CONF" }, "params.right — как в denied");
    both(await unitOf(await as("FULL", "CONF"), lock.id), undefined, "уровень CONF");
    both(await unitOf(await as("FULL", "FORBID", { objectAccess: { [lock.id]: { acfa: "CONF" } } }), lock.id), undefined, "CONF в исключении объекта");
    both(await unitOf(await as("FULL", "FORBID", { folderAccess: { [lock.domainId]: { acfa: "CONF" } } }), lock.id), undefined, "CONF у домена объекта");
    if (onCam) {
      // Замок на камере: камера решает первой (cam:FULL, как до 1.4), затем уровень самого замка
      both(await unitOf(await as("MON", "CONF"), onCam.id), "cam:FULL", "замок на камере без полного доступа к камере");
      both(await unitOf(await as("FULL", "FORBID"), onCam.id), "acfa:CONF", "замок на камере без уровня CONF");
    }
  }, { needs: ["kind:acfa_lock", "patchUnit"], layer: "profile:vms.acs/1", since: "1.4" });

  test("Права вошедшего (0.109.0): запрет из denied — отказ 403: правка, удаление, папки, шаг операции, создание; можно — 200", async () => {
    if (!(await (await makeEnv()).ok("GET", "/me")).rights) ApiTest.skip("система прав вошедшего не называет");
    const as = async ({ login, roles }) => makeEnv({ actAs: login, fixturePatch: { access: { roles } } });
    const first = async (env) => (await env.ok("GET", "/units?kind=camera&limit=1")).items[0];
    const no = (res, feature, msg) => {
      assert.status(res, 403, "PERMISSION_DENIED", msg);
      if (feature) assert.eq((res.body.params || {}).feature, feature, `${msg}: params.feature`);
    };
    // Без функции DEVICES_SETUP камеру не меняют, не удаляют и не создают
    const reader = await as(oneRole({ feat: ["WEB_UI_LOGIN"] }, "FULL"));
    const cam = await first(reader);
    const ifm = { "If-Match": `"${cam.version}"` };
    no(await reader.call("PATCH", `/units/${cam.uid}`, { name: `${cam.name} — правка` }, ifm), "DEVICES_SETUP", "правка без функции");
    if ((cam.denied || []).some((d) => d.ability === "delete")) no(await reader.call("DELETE", `/units/${cam.uid}`, null, ifm), "DEVICES_SETUP", "удаление без функции");
    // То же значение — не правка: запрета нет, ответ — как раньше
    assert.status(await reader.call("PATCH", `/units/${cam.uid}`, { name: cam.name }, ifm), 200, undefined, "имя то же — 200");
    const now = await reader.ok("GET", `/units/${cam.uid}`);
    const start = await reader.call("POST", "/operations", { idempotencyKey: ApiTest.key(), items: [{ uid: cam.uid, patch: { name: `${cam.name} — шаг` } }], expectedVersions: { [cam.uid]: now.version }, wait: true });
    assert.ok([200, 201, 202].includes(start.status), `POST /operations: ${start.status} ${(start.body || {}).code || ""}`);
    const op = start.status === 202 && start.body.state === "running" ? await reader.finished(start.body.id) : start.body;
    assert.eq([op.items[0].state, op.items[0].code, (op.items[0].params || {}).feature], ["fail", "PERMISSION_DENIED", "DEVICES_SETUP"], "шаг операции без функции");
    if (ApiTest.can("createUnit")) {
      const made = await reader.call("POST", "/units", { items: [{ kind: "camera", parentId: cam.parentId, name: "Новая камера" }] });
      if (made.status === 200 && made.body.failed.length) assert.eq([made.body.failed[0].code, (made.body.failed[0].params || {}).feature], ["PERMISSION_DENIED", "DEVICES_SETUP"], "создание без функции");
    }
    // С функцией и полным доступом — правка проходит; папки ведёт администратор
    const full = await as(oneRole({ feat: ["WEB_UI_LOGIN", "DEVICES_SETUP"] }, "FULL"));
    const c2 = await first(full);
    const done = await full.call("PATCH", `/units/${c2.uid}`, { name: `${c2.name} — правка` }, { "If-Match": `"${c2.version}"` });
    assert.status(done, 200, undefined, "правка с функцией и уровнем FULL");
    const folder = (await full.pages(`/units?implements=${encodeURIComponent("core.folder/1")}`)).find((f) => f.domainId === c2.domainId && !(c2.folders || []).includes(f.uid));
    if (folder && (done.body.denied || []).some((d) => d.ability === "folders")) {
      const res = await full.call("PATCH", `/units/${c2.uid}`, { folders: [...new Set((done.body.folders || []).concat(folder.uid))] }, { "If-Match": `"${done.body.version}"` });
      assert.status(res, 403, "PERMISSION_DENIED", "папки — только администратор");
    }
    // Запись камеры в хранилища без ARCHIVES_SETUP: denied называет поля — правка этих полей 403, имени — можно
    const part = (done.body.denied || []).find((d) => d.ability === "edit" && d.fields);
    if (part && part.fields.length) {
      const key = part.fields.find((k) => k in (done.body.properties || {}));
      if (key) {
        const cur = await full.ok("GET", `/units/${c2.uid}`);
        const value = typeof cur.properties[key] === "number" ? cur.properties[key] + 1 : typeof cur.properties[key] === "boolean" ? !cur.properties[key] : null;
        if (value !== null) no(await full.call("PATCH", `/units/${c2.uid}`, { properties: { [key]: value } }, { "If-Match": `"${cur.version}"` }), "ARCHIVES_SETUP", `запись в хранилища (${key}) без функции архивов`);
      }
    }
  }, { needs: ["kind:camera", "patchUnit", "testActAs"] });

  test("Права вошедшего (0.97.0): сценарии и задания меняет «Настройка автоматизации»", async () => {
    if (!(await (await makeEnv()).ok("GET", "/me")).rights) ApiTest.skip("система прав вошедшего не называет");
    for (const [feat, denied] of [["PROGRAMMING_SETUP", undefined], ["DEVICES_SETUP", "PROGRAMMING_SETUP"]]) {
      // Права дают и личная роль, и роль от группы: меняем все роли, кроме неограниченных
      const roles = A.roles.map((r) => (r.global.unr ? r : Object.assign({}, r, { global: Object.assign({}, r.global, { feat: ["WEB_UI_LOGIN", feat] }) })));
      const plain = new Set(roles.filter((r) => !r.global.unr).map((r) => r.id));
      const user = A.users.find((u) => u.enabled && u.roleIds.length && u.roleIds.every((id) => plain.has(id)));
      if (!user) ApiTest.skip("в наборе нет человека без неограниченной роли");
      const env = await makeEnv({ actAs: user.login, fixturePatch: { access: { roles } } });
      const [task] = (await env.ok("GET", `/units?implements=${encodeURIComponent("core.task/1")}&limit=1`)).items;
      if (!task) ApiTest.skip("заданий нет");
      assert.eq(denial(task, "edit"), denied, feat);
    }
  }, { needs: ["kind:work.task"] });

  test("Права вошедшего (0.97.0): своя функция у архива, детектора, сервера и домена; срок и группы ролей", async () => {
    if (!(await (await makeEnv()).ok("GET", "/me")).rights) ApiTest.skip("система прав вошедшего не называет");
    const as = async ({ login, roles }, access) => makeEnv({ actAs: login, fixturePatch: { access: Object.assign({ roles }, access) } });
    const one = async (env, profile) => (await env.ok("GET", `/units?implements=${encodeURIComponent(profile)}&limit=1`)).items[0];
    const none = await as(oneRole({ feat: ["WEB_UI_LOGIN"] }, "FULL"));
    const OWN = { "vms.archive/1": "ARCHIVES_SETUP", "vms.detector/1": "DETECTORS_SETUP", "core.domain/1": "SETTINGS_SETUP", "vms.server/1": "DEVICES_SETUP" };
    for (const [profile, feature] of Object.entries(OWN)) {
      const u = await one(none, profile);
      if (!u) continue;
      assert.eq(denial(u, "edit"), feature, profile);
      const open = await one(await as(oneRole({ feat: ["WEB_UI_LOGIN", feature] }, "FULL")), profile);
      assert.eq(denial(open, "edit"), undefined, `${profile}: функция есть`);
    }
    const server = await one(none, "vms.server/1");
    if (server && (server.denied || []).some((d) => d.ability === "move")) assert.eq(denial(server, "move"), "DOMAIN_MANAGING_OPS", "состав домена");
    const folder = await one(none, "core.folder/1");
    if (folder) assert.eq(denial(folder, "edit"), "", "папку меняет администратор");
    // Срок роли прошёл — её функций нет; роль от группы действует
    const all = oneRole({ feat: ["WEB_UI_LOGIN", "DEVICES_SETUP"] }, "FULL"), feats = async (env) => (await env.ok("GET", "/me")).rights.feat;
    const userWith = (patch) => A.users.map((u) => (u.id === all.user.id ? Object.assign({}, u, patch) : u));
    const past = await as(all, { users: userWith({ roleUntil: { [all.role.id]: "2020-01-01" } }) });
    assert.eq(await feats(past), [], "срок роли прошёл");
    const group = (rolesUntil) => [{ id: "90000099-0000-4000-8000-000000000000", name: "Наладка", comment: "", memberIds: [all.user.id], roleIds: [all.role.id], rolesUntil }];
    const viaGroup = await as(all, { users: userWith({ roleIds: [] }), groups: group(null) });
    assert.ok((await feats(viaGroup)).includes("DEVICES_SETUP"), "роль от группы");
    const lateGroup = await as(all, { users: userWith({ roleIds: [] }), groups: group("2020-01-01") });
    assert.eq(await feats(lateGroup), [], "срок ролей группы прошёл");
  }, { needs: ["kind:camera"] });

  /* ----- Права и безопасность (0.109.0, ответы владельца 2026-12-23 на 085544Z, 130745Z, 152400Z, 153000Z, 154207Z, 091726Z, 132832Z, 092633Z) ----- */
  const applyRaw = async (env, changes, more) => {
    const { version } = await env.ok("GET", "/access");
    return env.call("POST", "/access/apply", Object.assign({ version, changes, history: [], cellHistory: [] }, more));
  };
  // Человек без функции «Настройка прав»: ни лично, ни через группу
  const readerLogin = () => {
    const strong = new Set(A.roles.filter((r) => r.global.unr || r.global.feat.includes("USERS_RIGHTS_SETUP")).map((r) => r.id));
    return (A.users.find((u) => u.enabled && u.id !== meId && !u.roleIds.some((r) => strong.has(r)) && !A.groups.some((g) => g.memberIds.includes(u.id) && g.roleIds.some((r) => strong.has(r)))) || {}).login;
  };

  test("Встроенный пользователь (0.109.0): не удаляется, «Администратор» с него не снимается — 409 BUILTIN, и администратором", async () => {
    const adm = A.roles.find((r) => r.global.unr);
    // Другой администратор: себя удалить не дал бы и SELF_LOCKOUT
    const other = A.users.find((u) => u.enabled && !u.builtin && u.roleIds.includes(adm.id) && !u.roleUntil[adm.id] && !u.expiresDate);
    if (!other) ApiTest.skip("второго администратора нет");
    const env = await makeEnv({ actAs: other.login });
    const root = (await env.pages("/access/users")).find((u) => u.builtin);
    if (!root) ApiTest.skip("встроенного пользователя нет");
    assert.status(await applyRaw(env, [{ kind: "user", id: root.id, op: "delete" }]), 409, "BUILTIN", "удалить");
    const { hasPassword, passwordByAdmin, lockedUntil, builtin, loginInvalid, twoFactorEnabled, ...bare } = root;
    const off = await applyRaw(env, [{ kind: "user", id: root.id, op: "set", value: Object.assign({}, bare, { roleIds: bare.roleIds.filter((r) => r !== adm.id) }) }]);
    assert.status(off, 409, "BUILTIN", "снять «Администратора»");
    assert.eq(off.body.field, "roleIds", "поле");
    assert.ok((await env.pages("/access/users")).some((u) => u.id === root.id && u.roleIds.includes(adm.id)), "ничего не записано");
  }, { needs: ["feature:accessPasswordChange", "testActAs"] });

  test("Уровень DEV (0.109.0): только права чужих ролей на папки и объекты; пользователи, имя роли, политика, чужая 2FA — 403", async () => {
    const one = oneRole({ feat: ["WEB_UI_LOGIN", "USERS_RIGHTS_SETUP"], ur: "DEV" });
    const env = await makeEnv({ actAs: one.login, fixturePatch: { access: { roles: one.roles } } });
    assert.eq((await env.ok("GET", "/me")).rights.ur, "DEV", "уровень DEV");
    const a = await env.access();
    const other = await readRole(env, a.roles.find((r) => !r.global.unr && r.id !== one.role.id).id);
    const level = (((FX.reference.access || {}).levels || {}).cam || [])[1];
    const dom = FX.domains[0].id;
    const fa = Object.assign({}, other, { folderAccess: Object.assign({}, other.folderAccess, { [dom]: Object.assign({}, (other.folderAccess || {})[dom], { cam: level }) }) });
    assert.status(await applyRaw(env, [{ kind: "role", id: other.id, op: "set", value: fa }]), 200, undefined, "права чужой роли на домен");
    const renamed = await applyRaw(env, [{ kind: "role", id: other.id, op: "set", value: Object.assign({}, await readRole(env, other.id), { name: `${other.name} — другое` }) }]);
    assert.status(renamed, 403, "PERMISSION_DENIED", "имя роли");
    assert.eq([renamed.body.field, renamed.body.params.ur], ["roles", "DEV"], "поле и уровень");
    const plain = a.users.find((u) => u.id !== one.user.id && !u.builtin && !u.roleIds.some((r) => a.roles.find((x) => x.id === r && x.global.unr)));
    const { hasPassword, passwordByAdmin, lockedUntil, builtin, loginInvalid, twoFactorEnabled, ...row } = plain;
    assert.status(await applyRaw(env, [{ kind: "user", id: plain.id, op: "set", value: Object.assign({}, row, { name: "Другое имя" }) }]), 403, "PERMISSION_DENIED", "пользователь");
    if (ApiTest.can("updateAccessPolicy") || ApiTest.can("patchAccessPolicy")) assert.status(await policyPatch(env, { pwdHistory: 1 }), 403, "PERMISSION_DENIED", "политика");
    if (ApiTest.can("createTwoFactorSecret")) assert.status(await env.call("POST", "/access/two-factor/secret", { userId: plain.id }), 403, "PERMISSION_DENIED", "чужая 2FA");
  }, { needs: ["feature:accessUserRights", "testActAs"] });

  test("Обязательная себе 2FA (0.109.0): управляющий не снимает её политикой и не выключает себе — 403; администратор — может", async () => {
    const { roles, man } = twoUsers();
    const env = await makeEnv({ fixturePatch: { access: { roles } } });
    assert.status(await policyPatch(env, { twoFactorAll: true }), 200, undefined, "администратор: 2FA всем");
    const key = await keyFor(env, man.id);
    assert.eq(resultsOf(await enable(env, { userId: man.id, secret: key })), ["ok"], "администратор включил управляющему");
    await env.ok("POST", "/test/act-as", { login: man.login });
    assert.status(await policyPatch(env, { twoFactorAll: false }), 403, "PERMISSION_DENIED", "политикой — себе");
    assert.status(await disable(env, { userId: man.id, code: codeOf(env, key) }), 403, "PERMISSION_DENIED", "выключить себе");
    assert.eq((await readUser(env, man.id)).twoFactorEnabled, true, "2FA осталась");
    await env.ok("POST", "/test/act-as", { login: A.users.find((u) => u.id === meId).login });
    assert.status(await policyPatch(env, { twoFactorAll: false }), 200, undefined, "администратор снимает");
  }, { needs: [...TWO.needs, "feature:accessTwoFactorRule", "testActAs"] });

  test("Права при dryRun и повторе (0.109.0): проверка без права — 403, как запись; retryClusters — только тот, кто применяет права", async () => {
    const login = readerLogin();
    if (!login) ApiTest.skip("в наборе нет человека без «Настройки прав»");
    const env = await makeEnv({ actAs: login });
    const a = await env.access();
    const plain = a.users.find((u) => u.login !== login && !u.builtin && !u.roleIds.some((r) => a.roles.find((x) => x.id === r && x.global.unr)));
    if (!plain) ApiTest.skip("в наборе нет второго человека без «Настройки прав»");
    const { hasPassword, passwordByAdmin, lockedUntil, builtin, loginInvalid, twoFactorEnabled, ...row } = plain;
    assert.status(await applyRaw(env, [{ kind: "user", id: plain.id, op: "set", value: Object.assign({}, row, { name: "Другое имя" }) }], { dryRun: true }), 403, "PERMISSION_DENIED", "dryRun без права");
    const again = await applyRaw(env, [], { retryClusters: ["Кластер 1"] });
    assert.status(again, 403, "PERMISSION_DENIED", "retryClusters без права");
    assert.eq(again.body.field, "retryClusters", "поле");
  }, { needs: ["testActAs"] });

  test("Каталог (0.109.0): адрес с сохранённым паролем — только с паролем, 422; подключение и новый каталог — только администратор, 403", async () => {
    const cat = Object.assign({}, A.catalogs[0], { hasPassword: true });
    const env = await makeEnv({ fixturePatch: { access: { catalogs: [cat] } } });
    const { hasPassword, ...row } = (await env.access()).catalogs[0];
    const moved = Object.assign({}, row, { host: "ldap-new.example.invalid" });
    const bad = await applyRaw(env, [{ kind: "catalog", id: row.id, op: "set", value: moved }]);
    assert.status(bad, 422, "VALIDATION_FAILED", "новый адрес без пароля");
    assert.eq([bad.body.field, bad.body.params.reason], ["password", "required"], "поле и причина");
    assert.status(await applyRaw(env, [{ kind: "catalog", id: row.id, op: "set", value: Object.assign({}, moved, { password: "Ldap-Secret-41" }) }]), 200, undefined, "с паролем");
    // Управляющий: правка пользователя в том же пакете подключение каталога не открывает
    const { roles, man } = twoUsers();
    const boss = await makeEnv({ actAs: man.login, fixturePatch: { access: { roles, catalogs: [cat] } } });
    const now = (await boss.access()).catalogs[0];
    const { hasPassword: h, ...cur } = now;
    const res = await applyRaw(boss, [{ kind: "catalog", id: cur.id, op: "set", value: Object.assign({}, cur, { baseDn: "dc=other,dc=invalid" }) }]);
    assert.status(res, 403, "PERMISSION_DENIED", "поиск каталога — управляющий");
    assert.eq(res.body.field, "catalogs", "поле");
    assert.status(await applyRaw(boss, [{ kind: "catalog", id: newCatalog().id, op: "set", value: newCatalog() }]), 403, "PERMISSION_DENIED", "новый каталог — управляющий");
  }, CATALOG_PASSWORD);

  test("Лицензия каталогов (0.109.0): новый каталог сверх функции ldap — 409 LICENSE_EXCEEDED; каталог сверх неё не синхронизируют", async () => {
    const lic = (total) => ({ licenseKeys: [], licenses: [{ kind: "ldap", used: A.catalogs.length, total }] });
    const env = await makeEnv({ fixturePatch: lic(A.catalogs.length) });
    const over = await applyRaw(env, [{ kind: "catalog", id: newCatalog().id, op: "set", value: newCatalog() }]);
    assert.status(over, 409, "LICENSE_EXCEEDED", "новый каталог сверх лицензии");
    assert.eq([over.body.params.kind, over.body.params.total], ["ldap", A.catalogs.length], "функция и предел");
    assert.status(await env.call("POST", `/access/catalogs/${A.catalogs[0].id}/sync`, { groupId: null }), 202, undefined, "в пределах — синхронизация идёт");
    const none = await makeEnv({ fixturePatch: lic(0) });
    assert.status(await none.call("POST", `/access/catalogs/${A.catalogs[0].id}/sync`, { groupId: null }), 409, "LICENSE_EXCEEDED", "лицензия каталогов не даёт");
    const free = await makeEnv({ fixturePatch: lic(null) });
    assert.status(await applyRaw(free, [{ kind: "catalog", id: newCatalog().id, op: "set", value: newCatalog() }]), 200, undefined, "без предела");
  }, { needs: ["feature:accessCatalogs", "syncCatalog", "listAccessGroups"] });

  test("Списки лиц и номеров (0.109.0): настраивает «Распознавание», если функция есть в справочнике; без неё — 403", async () => {
    if (!(await (await makeEnv()).ok("GET", "/me")).rights) ApiTest.skip("система прав вошедшего не называет");
    if (!((FX.reference.access || {}).features || []).includes("REALTIME_RECOGNITION_SETUP")) ApiTest.skip("функции нет в справочнике");
    const as = async (feat) => { const one = oneRole({ feat: ["WEB_UI_LOGIN", ...feat] }, "FULL"); return makeEnv({ actAs: one.login, fixturePatch: { access: { roles: one.roles } } }); };
    const dev = await as(["DEVICES_SETUP"]);
    const list = (await dev.ok("GET", "/units?kind=facelist&limit=1")).items[0];
    if (!list) ApiTest.skip("списков лиц нет");
    if (!(list.denied || []).some((d) => d.ability === "edit")) ApiTest.skip("списки лиц в наборе не правятся");
    assert.eq(denial(list, "edit"), "REALTIME_RECOGNITION_SETUP", "нужна функция распознавания");
    assert.status(await dev.call("PATCH", `/units/${list.uid}`, { name: `${list.name} — правка` }, { "If-Match": `"${list.version}"` }), 403, "PERMISSION_DENIED", "правка без неё");
    const rec = await as(["REALTIME_RECOGNITION_SETUP"]);
    const mine = await rec.ok("GET", `/units/${list.uid}`);
    assert.eq(denial(mine, "edit"), undefined, "с функцией — можно");
  }, { needs: ["kind:facelist", "patchUnit", "testActAs"] });

  ApiTest.loaded("api-access.js");
})();
