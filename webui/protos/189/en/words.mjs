// Прототип 189: чем строка сборки отличается от перевода. Общее для сборщика (build.mjs) и проверки.
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

export const CYR = /[А-Яа-яЁё]/;

// Номера машин — британского вида, слитно, как их ищут: А123ВС77 → AB12CDH. Один и тот же номер всегда даёт один и тот же
const PLATE =
  /(?<![А-Яа-яЁё\w])([АВЕКМНОРСТУХ])(\d)(\d)(\d)([АВЕКМНОРСТУХ])([АВЕКМНОРСТУХ])\s?(\d{2,3})?(?![А-Яа-яЁё\w])/g;
const LOOK = { А: "A", В: "B", Е: "E", К: "K", М: "M", Н: "H", О: "O", Р: "P", С: "C", Т: "T", У: "Y", Х: "X" };
const TAIL = "ABDEGHJKLN";
const plate = (_, a, d1, d2, d3, b, c, region = "0") =>
  `${LOOK[a]}${LOOK[b]}${d1}${d2}${LOOK[c]}${TAIL[d3]}${TAIL[region.at(-1)]}`;
const here = import.meta.dirname;
const json = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
export const webui = path.resolve(here, "../../..");

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

/** Словарь: русская строка → английская. Шаблон — с местами ${0}, ${1}… */
export function dictionary() {
  const ru = json(path.join(webui, "lang/ru.json"));
  const en = json(path.join(webui, "lang/en.json"));
  const server = json(path.join(webui, "lang/server/en.json"));
  const dir = path.join(here, "dict");
  const own = Object.assign(
    {},
    ...fs
      .readdirSync(dir)
      .sort()
      .map((f) => json(path.join(dir, f))),
  );
  const same = Object.fromEntries(
    Object.entries(ru).flatMap(([k, v]) => (en[k] && !CYR.test(en[k]) && !/[{'<]/.test(v + en[k]) ? [[v, en[k]]] : [])),
  );
  // Одна русская строка, несколько английских: какая нужна в данных, решает человек (build.mjs --missing)
  const several = new Map();
  for (const [k, v] of Object.entries(ru))
    if (Object.hasOwn(same, v) && !Object.hasOwn(own, v) && en[k] !== same[v])
      several.set(v, [...new Set([...(several.get(v) ?? [same[v]]), en[k]])]);
  const rules = json(path.join(here, "rules.json"));
  return { text: { ...same, ...own }, keys: { ...server, ...en, ...rules.labels }, rules, several };
}

// "Слова" в тексте → “Слова”; код, JSON и атрибуты не трогаем
const quotes = (s) =>
  /"\s*:\s*["{[\d]|="|[{[]"/.test(s) ? s : s.replace(/(^|[\s(])"([^"\n]*[^"\s])"(?=[\s.,;:!?)…]|$)/g, "$1“$2”");

/** Перевод строки; чего нет — в missing */
export function translator({ text, keys, rules, several }, missing, doubtful = new Map()) {
  const word = (source, where) => {
    const s = source.replace(PLATE, plate);
    if (several.has(s) && !doubtful.has(s)) doubtful.set(s, [...several.get(s), where]);
    if (!CYR.test(s)) return Object.hasOwn(rules.logins, s) ? rules.logins[s] : latin(s);
    const found = Object.hasOwn(text, s) ? text[s] : person(s);
    if (found !== undefined) return polish(found);
    const t = s.trim();
    if (t !== s && Object.hasOwn(text, t)) return s.replace(t, () => polish(text[t]));
    if (!missing.has(s)) missing.set(s, where);
    return s;
  };
  // «a.kuznetsova@corp.local» → «a.smith@corp.local»
  const login = (s) =>
    s.replace(/^([a-z]+)\.([a-z]+)(@[\w.]+)?$/, (m, a, b, host = "") =>
      Object.hasOwn(rules.surnames, b) ? `${a === "yu" ? "e" : a}.${rules.surnames[b]}${host}` : m,
    );
  // Учётные записи, роль и даты внутри английской фразы журнала
  const polish = (s) =>
    quotes(s)
      .replace(/\b[a-z]{4,}\b/g, (m) =>
        /\b[Uu]sers? |assword/.test(s) && Object.hasOwn(rules.logins, m) ? rules.logins[m] : m,
      )
      .replace(/([Rr]ole|Group|created from) “Security/g, "$1 “Guards")
      .replace(/\b(\d\d)\.(\d\d)\.(\d{4})\b/g, (_, d, m, y) => `${Number(d)} ${MONTHS[m - 1]} ${y}`);
  const hosts = (s) => rules.latin.reduce((v, [a, b]) => v.replaceAll(a, b), login(s));
  const latin = (s) => quotes(hosts(s));
  // Люди и машины: «Имя Фамилия», «Фамилия Имя», «Фамилия И.», «Грузовик Фамилия», «CN=Имя Фамилия (логин),OU=…»
  const person = (s) => {
    const m = /^(CN=)?([А-ЯЁ][а-яё]+) ([А-ЯЁ][а-яё]*)(\.| \([^)]*\))?(,.*)?$/s.exec(s);
    if (!m) return undefined;
    const [, cn = "", a, b, dot = "", tail = ""] = m;
    const { firstNames: first, lastNames: last, initials, vehicles } = rules;
    const name =
      first[a] && last[b]
        ? `${first[a]} ${last[b]}`
        : last[a] && first[b]
          ? `${first[b]} ${last[a]}`
          : last[a] && initials[b] && dot === "."
            ? `${initials[b]}. ${last[a]}`
            : vehicles[a] && last[b]
              ? `${vehicles[a]} ${last[b]}`
              : undefined;
    if (!name) return undefined;
    const rest = tail.split(",").map((x) => {
      const [k, v] = x.split("=");
      return v && CYR.test(v) ? `${k}=${word(v, "ou")}` : x;
    });
    return `${cn}${name}${dot === "." ? "" : dot}${rest.join(",")}`;
  };
  // «Обучение»: «css:#main > button Показать план ^ css:.row #2» — роль и подпись элемента (src/ui/show/find.ts)
  const target = (path, where) =>
    path
      .split(" > ")
      .map((part) => {
        const [, role = "", name = "", tail = ""] = /^(\S+)(?: (.*?))?((?: #\d+)?(?: \^ css:.*)?)$/s.exec(part) ?? [];
        return CYR.test(name) && !part.startsWith("css:")
          ? `${role} ${rules.targets[name] ?? word(name, `AT ${where}`)}${tail}`
          : part;
      })
      .join(" > ")
      .replace(/="([^"]*)"/g, (m, v) => (CYR.test(v) ? `="${word(v, `AT ${where}`)}"` : m));
  const byKey = (key) => (key && typeof keys[key] === "string" && !CYR.test(keys[key]) ? keys[key] : undefined);
  /** Данные: строки и ключи объектов; у подписи {key, text, lang} — перевод по ключу */
  const data = (o, at = "") => {
    if (typeof o === "string") return word(o, at);
    if (Array.isArray(o)) return o.map((x) => data(x, `${at}[]`));
    if (!o || typeof o !== "object") return o;
    const out = {};
    const label = typeof o.text === "string" && o.lang === "ru";
    for (const [k, v] of Object.entries(o)) {
      if (k === "$comment") continue;
      const name = CYR.test(k) ? word(k, `${at}.#`) : k;
      out[name] =
        label && k === "lang"
          ? "en"
          : label && k === "text"
            ? quotes(byKey(o.key) ?? word(v, at))
            : data(v, `${at}.${k}`);
    }
    return out;
  };
  /** Код: строки, шаблоны и регулярные выражения; комментарии уходят */
  const code = (source, file) => {
    const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
    const edits = [];
    const lineOf = (n) => source.slice(Math.max(0, n.getStart() - 60), n.end + 60).replace(/\s+/g, " ");
    const render = (node) => {
      const inner = [];
      const go = (n) => {
        const done = replaceOf(n);
        if (done !== undefined) inner.push([n.getStart(), n.end, done]);
        else ts.forEachChild(n, go);
      };
      ts.forEachChild(node, go);
      return cut(source, node.getStart(), node.end, inner);
    };
    const replaceOf = (n) => {
      if (
        ts.isPropertyAssignment(n) &&
        n.name.getText() === "ru" &&
        n.parent.properties.some((p) => p.name?.getText() === "en") &&
        CYR.test(n.getText())
      ) {
        const en = n.parent.properties.find((p) => p.name?.getText() === "en").initializer;
        return `ru: ${replaceOf(en) ?? en.getText()}`;
      }
      if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
        const p = n.parent;
        if (n.text === "ru" && ts.isPropertyAssignment(p) && p.name.getText() === "lang") return '"en"';
        if (!CYR.test(n.text)) return hosts(n.text) === n.text ? undefined : JSON.stringify(hosts(n.text));
        if (ts.isPropertyAssignment(p) && p.name.getText() === "at")
          return JSON.stringify(target(n.text, `${file}: ${lineOf(n)}`));
        let value;
        if (ts.isPropertyAssignment(p) && p.name.getText() === "text")
          value = byKey(p.parent.properties.find((x) => x.name?.getText() === "key")?.initializer?.text);
        const text = JSON.stringify(quotes(value ?? word(n.text, `${file}: ${lineOf(n)}`)));
        return text;
      }
      if (ts.isIdentifier(n) && CYR.test(n.text)) {
        const text = JSON.stringify(word(n.text, `${file}: ${lineOf(n)}`));
        return ts.isPropertyAccessExpression(n.parent) ? undefined : text;
      }
      if (ts.isRegularExpressionLiteral(n) && CYR.test(n.text)) {
        if (Object.hasOwn(rules.regex, n.text)) return rules.regex[n.text] ?? undefined;
        missing.set(`REGEX ${n.text}`, `${file}: ${lineOf(n)}`);
        return undefined;
      }
      if (ts.isTemplateExpression(n)) {
        const parts = [n.head.text, ...n.templateSpans.map((s) => s.literal.text)];
        if (!parts.some((x) => CYR.test(x))) return undefined;
        const key = parts.reduce((s, x, i) => (i ? `${s}\${${i - 1}}${x}` : x), "");
        const to = word(key, `${file}: ${lineOf(n)}`);
        const values = n.templateSpans.map((s) => {
          const own = replaceOf(s.expression);
          return own ?? render(s.expression);
        });
        const body = to
          .split(/\$\{(\d+)\}/)
          .map((x, i) => (i % 2 ? `\${${values[Number(x)]}}` : x.replace(/[\\`]|\$\{/g, "\\$&")))
          .join("");
        return `\`${body}\``;
      }
      return undefined;
    };
    const walk = (n) => {
      const done = replaceOf(n);
      if (done !== undefined) edits.push([n.getStart(), n.end, done]);
      else ts.forEachChild(n, walk);
    };
    walk(sf);
    return cut(source, 0, source.length, edits);
  };
  return { word, data, code };
}

function cut(source, from, to, edits) {
  let out = "";
  let at = from;
  for (const [a, b, text] of edits) {
    out += source.slice(at, a) + text;
    at = b;
  }
  return out + source.slice(at, to);
}
