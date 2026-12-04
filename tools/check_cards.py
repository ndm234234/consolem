#!/usr/bin/env python3
"""Независимость карточек: файлы cards/*.js страницы (docs/split-plan.md, раздел 5).

Карточка — файл кода страницы в cards/ (у прототипа нового вида и proto-NN/cards/); ядро — все
прочие файлы кода страницы (js/…). Единица проверки — файл: он может регистрировать несколько
профилей. Отказ, если:
  правило 1 — карточка ссылается на имя верхнего уровня другой карточки;
  правило 2 — ядро ссылается на имя карточки (ядро спрашивает карточки только через cardRegister);
  правило 3 — карточка берёт из ядра имя, которого нет в tools/cards_api.json {"shared": [...]}
              (cardRegister — тоже имя ядра: оно в списке общего, как любое другое);
  правило 5 — имя верхнего уровня карточки повторяет имя ядра или другой карточки (повтор между
              файлами ловит и check_set.py; здесь — с приставкой «правило 5», в терминах карточек).
Правило 4 (страница работает без карточки) — сценарий в браузере; появится с первой карточкой.

Сцепки, которые пока терпим, — tools/cards.allow.json {"links": [{"from": файл, "to": имя}]}: такая
сцепка не отказ, а строка списка, сцепки которой больше нет, — отказ «убери строку» (список только
сокращается). Одна строка {"from": карточка, "to": имя} покрывает и правило 3, и правило 5 этой пары.

Ссылка на имя верхнего уровня другого файла (имена — page_set.top_names) видна так:
  — слово кода: текст без строк, комментариев и регулярных выражений (лексер outline.py), код внутри
    «${…}» шаблона остаётся. Не ссылки: свойство «x.имя» и «x?.имя» («...имя» — ссылка), ключ объекта
    «{имя: …}» и «, имя: …»;
  — имя функции в строке (обработчик, который зовут через window[имя]: onEv("click",["имя",…]),
    rcRun("имя"), spec.onChoose:["имя"], data-on-click='[["имя"]]' в тексте шаблона): строка или
    кусок текста шаблона целиком из одного имени, «имя(» внутри строки (строки для onEvParse вида
    "closeTreeCtx();pick('id')") и имя в кавычках внутри строки. Только имена function — const, let,
    var и class в строках не ищем: так почти нет ложных срабатываний;
  — разметка страницы: атрибуты data-on-* в HTML (index.html или прототип) — ядро, правило 2.
Пропуски: «window.X=…», «window["…"+x]», имя, собранное из частей, стрелочная функция в const,
вызванная по имени в строке; код в прочих атрибутах и во встроенных <script> HTML.
Приближения: локальное имя (параметр, переменная внутри функции), совпавшее с именем другого файла,
и метод «{ имя() {…} }» считаются ссылкой. Такое ложное срабатывание лечи переименованием, а не
строкой в cards.allow.json: строка спрячет и будущий настоящий вызов.

  python3 tools/check_cards.py [СТРАНИЦА]    по умолчанию index.html
Код выхода 1, если есть отказ.
"""
import bisect
import html as htmllib
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import outline  # noqa: E402
import page_set  # noqa: E402

TOOLS = os.path.dirname(os.path.abspath(__file__))
API = os.path.join(TOOLS, "cards_api.json")
ALLOW = os.path.join(TOOLS, "cards.allow.json")
CARD_RE = re.compile(r"^(?:proto-\d+/)?cards/[^/]+\.js$")
WORD = re.compile(r"[\w$]+")
WORD_FULL = re.compile(r"\s*([\w$]+)\s*")
CALL_IN_STR = re.compile(r"(?<![\w$.])([\w$]+)\s*\(")
QUOTED_IN_STR = re.compile(r"""\\?["']([\w$]+)\\?["']""")
DATA_ON = re.compile(r"""\bdata-on-[\w-]+\s*=\s*(?:'([^']*)'|"([^"]*)")""")
ADVICE = ("ложное срабатывание от локального имени (параметр, переменная) лечи переименованием, а не строкой "
          "в tools/cards.allow.json: строка спрячет и будущий настоящий вызов")


class CardsError(Exception):
    pass


def shown(path):
    """Путь для сообщения: от текущего каталога, если файл в нём, иначе полный."""
    r = os.path.relpath(path)
    return os.path.abspath(path) if r.startswith("..") else r


def norm(path):
    """Путь для списка-исключения: без приставки proto-NN/ (прототип нового вида)."""
    return re.sub(r"^proto-\d+/", "", path)


def code_only(text, strs=None):
    """Копия текста той же длины, где строки, комментарии, регулярные выражения и текст шаблонов
    заменены пробелами (переводы строк остаются); код внутри «${…}» остаётся. Лексер — outline.py.
    strs — список, куда дописать (начало, конец) содержимого строк и кусков текста шаблонов."""
    out, n, i, depth, stack = list(text), len(text), 0, 0, []
    strs = [] if strs is None else strs

    def blank(a, b):
        for k in range(a, min(b, n)):
            if out[k] != "\n":
                out[k] = " "

    def tmpl(a, i):
        """Текст шаблона от a (знак «`» или «}» подстановки), поиск с i; вернуть, где снова код."""
        while i < n:
            q = outline.TMPL_STOP.search(text, i)
            if not q:
                break
            g = q.group(0)
            if g == "`":
                strs.append((a + 1, q.start()))
                blank(a, q.end())
                return q.end()
            if g == "${":
                strs.append((a + 1, q.start()))
                blank(a, q.end())
                stack.append(depth)
                return q.end()
            i = q.end() + (1 if g == "\\" else 0)
        blank(a, n)
        return n

    while i < n:
        m = outline.TOK.search(text, i)
        if not m:
            break
        t, j = m.group(0), m.start()
        if t == "//":
            k = text.find("\n", j)
            k = n if k < 0 else k
            blank(j, k)
            i = k
        elif t == "/*":
            k = text.find("*/", j + 2)
            k = n if k < 0 else k + 2
            blank(j, k)
            i = k
        elif t in "'\"":
            s = outline.STR[t].match(text, j)
            k = s.end() if s else (text.find("\n", j) if text.find("\n", j) >= 0 else n)
            if s:
                strs.append((j + 1, k - 1))
            blank(j, k)
            i = k
        elif t == "`":
            i = tmpl(j, j + 1)
        elif t == "/":
            p = j - 1
            while p >= 0 and text[p] in " \t":
                p -= 1
            prev = text[p] if p >= 0 else "\n"
            w = outline.WORD_END.search(text, max(0, p - 12), p + 1) if p >= 0 else None
            r = outline.RE_BODY.match(text, j + 1) if (prev in outline.REGEX_PREV or (w and w.group(0) in outline.REGEX_WORDS)) else None
            if r:
                blank(j, r.end())
                i = r.end()
            else:
                i = j + 1
        elif t == "}" and stack and depth == stack[-1]:
            stack.pop()
            i = tmpl(j, j + 1)
        else:
            if t in "{([" or t == "${":
                depth += 1
            elif t in "})]":
                depth -= 1
            i = j + len(t)
    return "".join(out)


def str_names(s, funcs):
    """[(имя, смещение)]: имена функций из funcs в содержимом строки s — строка целиком из имени,
    «имя(» и имя в кавычках внутри строки (обработчики, которые зовут через window[имя])."""
    m = WORD_FULL.fullmatch(s)
    if m:
        return [(m.group(1), m.start(1))] if m.group(1) in funcs else []
    out = [(x.group(1), x.start(1)) for x in CALL_IN_STR.finditer(s) if x.group(1) in funcs]
    out += [(x.group(1), x.start(1)) for x in QUOTED_IN_STR.finditer(s) if x.group(1) in funcs]
    return out


def markup_refs(text, funcs):
    """[(имя, строка с 1)]: имена функций в атрибутах data-on-* разметки HTML."""
    out = []
    for m in DATA_ON.finditer(text):
        k = 1 if m.group(1) is not None else 2
        for nm, _ in str_names(htmllib.unescape(m.group(k)), funcs):
            out.append((nm, text.count("\n", 0, m.start(k)) + 1))
    return out


def refs(text, names, funcs=frozenset()):
    """[(имя, строка с 1)]: слова кода text из множества names, кроме свойств и ключей объекта, и имена
    функций из funcs в строках и тексте шаблонов (str_names)."""
    strs = []
    code = code_only(text, strs)
    nl = [k for k, c in enumerate(code) if c == "\n"]
    out = []
    if funcs:
        for a, b in strs:
            for nm, off in str_names(text[a:b], funcs):
                out.append((nm, bisect.bisect_left(nl, a + off) + 1))
    for m in WORD.finditer(code):
        w = m.group(0)
        if w not in names:
            continue
        p = m.start() - 1
        while p >= 0 and code[p] in " \t\r\n":
            p -= 1
        if p >= 0 and code[p] == "." and code[max(0, p - 2):p + 1] != "...":
            continue  # свойство x.имя, x?.имя
        if p >= 0 and code[p] in "#":
            continue  # закрытое поле класса
        q = m.end()
        while q < len(code) and code[q] in " \t\r\n":
            q += 1
        if q < len(code) and code[q] == ":" and (p < 0 or code[p] in "{,"):
            continue  # ключ объекта {имя: …}
        out.append((w, bisect.bisect_left(nl, m.start()) + 1))
    return sorted(out, key=lambda x: x[1])


def load_json(path, key):
    if not os.path.exists(path):
        return []
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        val = data[key]
        if not isinstance(val, list):
            raise TypeError("«%s» — не список" % key)
        return val
    except (OSError, ValueError, KeyError, TypeError) as e:
        raise CardsError("не прочитать %s: %s (нужно {\"%s\": [...]})" % (shown(path), e, key))


def check(page, api=API, allow=ALLOW):
    """(есть ли карточки, отказы [строка], предупреждения [строка])."""
    shared = set(load_json(api, "shared"))
    links = load_json(allow, "links")
    try:
        allowed = {(norm(x["from"]), x["to"]) for x in links}
    except (TypeError, KeyError):
        raise CardsError("не прочитать %s: строка списка — {\"from\": файл, \"to\": имя}" % shown(allow))
    files, seen = [], set()
    src = page_set.sources(page)
    for path, text in src:
        if path.endswith(".js") and path not in seen:
            seen.add(path)
            files.append((path, text))
    cards = [(p, t) for p, t in files if CARD_RE.match(p)]
    core = [(p, t) for p, t in files if not CARD_RE.match(p)]
    found = {}  # (from, имя) → строка отказа; первая по порядку

    def hit(frm, name, msg):
        found.setdefault((norm(frm), name), msg)

    if cards:
        decl = {}  # имя → [(файл, строка)] по порядку файлов
        core_names, card_names, funcs, own = {}, {}, set(), {}
        for p, t in files:
            for name, kind, line in page_set.top_names(p, t):
                (card_names if CARD_RE.match(p) else core_names).setdefault(name, (p, line))
                decl.setdefault(name, []).append((p, line))
                if kind == "function":
                    funcs.add(name)
                if CARD_RE.match(p):
                    own.setdefault(p, set()).add(name)
        for p, _ in cards:
            own.setdefault(p, set())

        # правило 5: имя карточки уже объявлено в ядре или в другой карточке
        for p, _ in cards:
            for name in sorted(own[p]):
                other = [(f, ln) for f, ln in decl[name] if f != p]
                if other:
                    line = next(ln for f, ln in decl[name] if f == p)
                    hit(p, name, "правило 5: %s:%d объявляет %s — это имя уже есть в %s (одна глобальная область: "
                                 "дай имени приставку профиля)" % (p, line, name, ", ".join("%s:%d" % o for o in other)))

        # правила 1 и 3: ссылки карточки
        wanted = set(core_names) | set(card_names)
        for p, t in cards:
            for name, line in refs(t, wanted - own[p], funcs - own[p]):
                theirs = [f for f, _ in decl[name] if CARD_RE.match(f) and f != p]
                if theirs:
                    hit(p, name, "правило 1: %s:%d ссылается на %s — имя карточки %s; карточки не опираются друг "
                                 "на друга" % (p, line, name, theirs[0]))
                elif name in core_names and name not in shared:
                    hit(p, name, "правило 3: %s:%d берёт из ядра %s (%s:%d), а его нет в списке общего "
                                 "tools/cards_api.json" % ((p, line, name) + core_names[name]))

        # правило 2: ядро не ссылается на имена карточек (сначала дешёвый поиск по сырому тексту)
        only_cards = set(card_names) - set(core_names)
        rule2 = lambda p, name, line: hit(p, name, "правило 2: %s:%d ссылается на %s — имя карточки %s; ядро "
                                                   "спрашивает карточки только через cardRegister"
                                          % (p, line, name, card_names[name][0]))
        for p, t in core:
            if not only_cards.intersection(WORD.findall(t)):
                continue
            for name, line in refs(t, only_cards, only_cards & funcs):
                rule2(p, name, line)
        # разметка страницы: data-on-* в HTML — тоже ядро
        for p, t in src:
            if p.endswith((".html", ".htm")):
                for name, line in markup_refs(t, only_cards & funcs):
                    rule2(p, name, line)

    errors = [msg for key, msg in found.items() if key not in allowed]
    if errors:
        errors.append("   " + ADVICE)
    for x in links:
        if (norm(x["from"]), x["to"]) not in found:
            errors.append("в tools/cards.allow.json сцепки %s → %s больше нет: убери строку %s"
                          % (x["from"], x["to"], json.dumps({"from": x["from"], "to": x["to"]}, ensure_ascii=False)))
    warnings = ["в tools/cards_api.json имя %s, а в ядре его нет" % nm for nm in sorted(shared - set(core_names))] if cards else []
    return bool(cards), errors, warnings


def main(page="index.html", api=API, allow=ALLOW):
    """0 — карточки независимы (или их нет), 1 — отказ."""
    try:
        has, errors, warnings = check(page, api, allow)
    except (CardsError, page_set.PageSetError) as e:
        print("Ошибка: %s" % e)
        return 1
    if not has:
        print("check_cards: карточек нет")
    for w in warnings:
        print("предупреждение: " + w)
    if errors:
        print("\n".join(errors))
        return 1
    if has:
        print("check_cards: карточки независимы")
    return 0


if __name__ == "__main__":
    if any(a in ("-h", "--help") for a in sys.argv[1:]):
        print(__doc__.strip())
        sys.exit(0)
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else "index.html"))
