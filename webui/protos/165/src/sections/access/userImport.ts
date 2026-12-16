import type { MessageKey } from "../../core/i18n/languages";
import { unquoteFormula } from "../../ui/csv";
import { COLUMNS, parseCsv, parseDate, separatorOf } from "./csv";
import words from "./csvWords.json";
import { addMembers, addUser, newUser, patchUsers, removeMembers, together, type Change } from "./edits";
import { lockout } from "./guard";
import { emailProblem, loginProblem } from "./checks";
import { loginRules, NO_LOGIN_RULES, type LoginRules } from "./loginRules";
import { MAX_SESSIONS } from "./sessions";
import { equal, groupsOf, userOf, type AccessState, type User } from "./model";
import { isPast } from "./people";

type Column = (typeof COLUMNS)[number];
// Файлы составляют и руками, по-русски: такие слова — часть формата файла, а не текст консоли
const NAMES: Record<Column, readonly string[]> = words.columns;
const { yes: YES, no: NO } = words;

export interface Note {
  text: MessageKey;
  values?: Record<string, string | number>;
}
export interface ImportRow {
  line: number;
  login: string;
  name: string;
  status: "new" | "upd" | "skip" | "err";
  notes: Note[];
  change?: Change;
}
export interface ImportResult {
  rows: ImportRow[];
  columns: Column[];
  unknown: string[];
  fatal?: Note;
}
export interface ImportRules {
  header: boolean;
  /** Что делать с логином, который уже есть */
  existing: "skip" | "update";
  sessions: boolean;
  /** Система объявила сроки назначений (accessRoleUntil); нет — столбец role_until не читают */
  roleUntil: boolean;
  /** Система объявила группы (listAccessGroups); нет — столбец groups не читают */
  groups: boolean;
  /** Требования к логину нового пользователя */
  login?: LoginRules;
  today: string;
  myId: string;
}
const low = (s: string) => s.trim().toLowerCase();
const split = (s: string) =>
  s
    .split("|")
    .map((x) => x.trim())
    .filter(Boolean);
const columnOf = (head: string) => {
  const name = low(head).replace(/[\s-]+/g, "_");
  return COLUMNS.find((c) => NAMES[c].includes(name));
};

/** Проверка файла: что станет с каждой строкой. Ничего не пишет. */
export function checkImport(state: AccessState, text: string, rules: ImportRules): ImportResult {
  const { rows: table, openQuote } = parseCsv(text, separatorOf(text));
  const stop = (key: MessageKey, values = {}): ImportResult => ({
    rows: [],
    columns: [],
    unknown: [],
    fatal: { text: key, values },
  });
  if (openQuote) return stop("access.import.openQuote", { line: openQuote });
  const [head, ...rest] = table;
  if (!head) return stop("access.import.noRows");
  const heads = rules.header ? head.cells.map(columnOf) : head.cells.map((_, i) => COLUMNS[i]);
  const columns = COLUMNS.filter((c) => heads.includes(c));
  if (!columns.includes("login")) return stop("access.import.noLogin");
  const data = rules.header ? rest : table;
  if (!data.length) return stop("access.import.onlyHead");
  const unknown = rules.header ? head.cells.filter((x, i) => x && (!heads[i] || heads.indexOf(heads[i]) !== i)) : [];
  const seen = new Map<string, number>();
  const rows = data.map(({ line, cells }): ImportRow => {
    const get = (c: Column) => unquoteFormula(cells[heads.indexOf(c)] ?? "").trim();
    const login = get("login");
    const first = seen.get(low(login));
    if (login && first === undefined) seen.set(low(login), line);
    const base = { line, login, name: get("name") };
    if (first !== undefined)
      return { ...base, status: "err", notes: [{ text: "access.import.repeated", values: { line: first } }] };
    return { ...base, ...checkRow(state, get, rules) };
  });
  return { rows: guarded(state, rows, rules), columns, unknown };
}

type Verdict = Pick<ImportRow, "status" | "notes" | "change">;
function checkRow(state: AccessState, get: (c: Column) => string, rules: ImportRules): Verdict {
  const login = get("login");
  const user = state.users.find((u) => low(u.login) === low(login));
  const errors: Note[] = [];
  const bad = (text: MessageKey, values?: Note["values"]) => errors.push({ text, ...(values && { values }) });
  if (!login) bad("access.import.emptyLogin");
  const badLogin = !user && loginProblem(login, state);
  if (login && badLogin) bad(badLogin);
  else if (login && !user)
    for (const r of loginRules(rules.login ?? NO_LOGIN_RULES, login, state.roles)) if (!r.ok) bad(r.text, r.values);
  if (user?.id === rules.myId && rules.existing === "update") bad("access.import.yourself");
  if (errors.length) return { status: "err", notes: errors };
  if (user && rules.existing === "skip") return { status: "skip", notes: [{ text: "access.import.exists" }] };

  const badMail = emailProblem(get("email"));
  if (badMail) bad(badMail);
  const on = low(get("enabled"));
  const enabled = YES.includes(on) ? true : NO.includes(on) ? false : undefined;
  if (on && enabled === undefined) bad("access.import.badEnabled");
  const byName = <T extends { id: string; name: string }>(list: readonly T[], name: string) =>
    list.find((x) => low(x.name) === low(name)) ?? list.find((x) => low(x.id) === low(name));
  const named = split(get("roles")).flatMap((name) => {
    const role = byName(state.roles, name);
    if (!role) bad("access.import.noRole", { name });
    return role ? [role.id] : [];
  });
  const roleIds = get("roles") ? [...new Set(named)] : (user?.roleIds ?? []);
  const term = (text: string, old: string | null | undefined, what: Record<string, string>) => {
    const date = parseDate(text);
    if (!date) bad("access.import.badDate", what);
    else if (isPast(date, rules.today) && date !== old) bad("access.import.pastDate", what);
    return date;
  };
  const ends: Record<string, string> = {};
  const untilText = rules.roleUntil ? get("role_until") : "";
  for (const part of split(untilText)) {
    const [, name = "", date = ""] = /^(.+)=([^=]*)$/.exec(part) ?? [];
    const role = byName(state.roles, name);
    if (!name) bad("access.import.badTerm", { text: part });
    else if (!role) bad("access.import.noRole", { name });
    else if (!roleIds.includes(role.id)) bad("access.import.termNoRole", { name: role.name });
    else ends[role.id] = term(date.trim(), user?.roleUntil[role.id], { name: role.name }) ?? "";
  }
  const until = get("account_until");
  const expiresDate = until ? term(until, user?.expiresDate, { name: "" }) : null;
  const limit = (c: Column) => {
    const value = get(c);
    if (value && !(/^\d+$/.test(value) && Number(value) <= MAX_SESSIONS)) bad("access.import.limitRange");
    return value ? Number(value) : undefined;
  };
  const web = limit("web_limit");
  const mobile = limit("mobile_limit");
  const notes: Note[] = [];
  const groupsText = rules.groups ? get("groups") : "";
  const groupIds = split(groupsText).flatMap((name) => {
    const group =
      byName(
        state.groups.filter((g) => !g.source),
        name,
      ) ?? byName(state.groups, name);
    if (!group) bad("access.import.noGroup", { name });
    else if (!group.source) return [group.id];
    else if (!user || !group.memberIds.includes(user.id))
      notes.push({ text: "access.import.catalogGroup", values: { name: group.name } });
    return [];
  });
  if (errors.length) return { status: "err", notes: errors };

  const fields: Partial<User> = {
    ...(get("name") && { name: get("name") }),
    ...(get("email") && { email: get("email") }),
    ...(enabled !== undefined && { enabled }),
    ...(expiresDate && { expiresDate }),
    ...(rules.sessions && web !== undefined && { webSessions: web }),
    ...(rules.sessions && mobile !== undefined && { mobileSessions: mobile }),
    ...((get("roles") || untilText) && {
      roleIds,
      roleUntil: Object.fromEntries(
        roleIds.flatMap((id) => {
          const end = ends[id] ?? user?.roleUntil[id];
          return end ? [[id, end]] : [];
        }),
      ),
    }),
  };
  if (!user) {
    if (!roleIds.length) notes.push({ text: "access.import.noRoles" });
    const made = newUser(login, { ...fields, createdDate: rules.today });
    return {
      status: "new",
      notes,
      change: together(addUser(made), ...groupIds.map((id) => addMembers(id, [made.id]))),
    };
  }
  // Имя и почту человека из каталога задаёт каталог
  if (user.catalogId && (fields.name ?? user.name) + (fields.email ?? user.email) !== user.name + user.email)
    notes.push({ text: "access.import.catalogUser" });
  if (user.catalogId) {
    delete fields.name;
    delete fields.email;
  }
  const had = groupsOf(state, user.id)
    .filter((g) => !g.source)
    .map((g) => g.id);
  const target = groupsText ? groupIds : had;
  const changes = [
    ...(equal({ ...user, ...fields }, user) ? [] : [patchUsers(user.id, () => fields)]),
    ...target.filter((id) => !had.includes(id)).map((id) => addMembers(id, [user.id])),
    ...had.filter((id) => !target.includes(id)).map((id) => removeMembers(id, [user.id])),
  ];
  if (!changes.length) return { status: "skip", notes: [...notes, { text: "access.import.same" }] };
  return { status: "upd", notes, change: together(...changes) };
}

// Строка, которую не пропустит защита от блокировки (guard.ts), — ошибка, а остальные проходят
function guarded(state: AccessState, rows: ImportRow[], { myId, today }: ImportRules): ImportRow[] {
  let trial = state;
  return rows.map((row) => {
    if (!row.change) return row;
    const next = row.change(trial);
    const why = lockout(trial, next, myId, today);
    if (!why) {
      trial = next;
      return row;
    }
    return {
      line: row.line,
      login: row.login,
      name: row.name,
      status: "err",
      notes: [{ text: `access.lockout.${why}` }],
    };
  });
}
export const importChange = (rows: readonly ImportRow[]): Change => together(...rows.flatMap((r) => r.change ?? []));
/** Сколько кого добавится в группы, у кого снимутся роли: то же потом покажет план. */
export function importSummary(before: AccessState, after: AccessState) {
  const both = after.users.flatMap((u) => {
    const was = userOf(before, u.id);
    return was ? [[was, u] as const] : [];
  });
  const added = after.users.filter((u) => !userOf(before, u.id));
  return {
    added,
    accountTerms:
      added.filter((u) => u.expiresDate).length + both.filter(([a, b]) => a.expiresDate !== b.expiresDate).length,
    roleTerms:
      added.filter((u) => Object.keys(u.roleUntil).length).length +
      both.filter(([a, b]) => !equal(a.roleUntil, b.roleUntil) && Object.keys(b.roleUntil).length).length,
    groups: after.groups.flatMap((g) => {
      const old = new Set(before.groups.find((x) => x.id === g.id)?.memberIds);
      const n = g.memberIds.filter((id) => !old.has(id)).length;
      return n ? [{ name: g.name, n }] : [];
    }),
    lostRoles: both.filter(([a, b]) => a.roleIds.some((id) => !b.roleIds.includes(id))).length,
    lostGroups: both.filter(([a]) => groupsOf(before, a.id).length > groupsOf(after, a.id).length).length,
  };
}
