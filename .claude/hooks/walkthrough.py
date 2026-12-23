#!/usr/bin/env python3
"""Снимки с рамками — только после прохода за человека (скилл ui-walkthrough).

PreToolUse (Bash): команда `node tools/shot.mjs <plan.json> …` получает отказ, пока для страницы
плана нет отчёта о проходе с отпечатком. Страница — консоль `index.html` (сборка webui/);
прототипы `/p/NN/` и старую консоль `old/` хук не трогает.

Отчёт — `<git-common-dir>/ui-walkthrough/<страница>.<рабочий каталог>.md`: вне дерева, свой у каждого
рабочего каталога. В нём на каждую цель одна строка `Вердикт: …` — вердикт сессии после сверки с
сервером, а не слово агента; повторный проход цели заменяет её раздел. Хук читает любую строку со
словом «Вердикт» до двоеточия. Отпечаток файлов страницы на момент прохода ставит сессия:

    python3 .claude/hooks/walkthrough.py stamp index.html

Он пишет `<страница>.<рабочий каталог>.sha` и требует: отчёт есть, в нём есть вердикт, отчёт
не старше файлов страницы, у каждой цели «настроил» есть строка `Сценарий: …` — цель `ЦП-NN` из
`api/ACCEPTANCE.md`, файл `e2e/…/имя.spec.ts` или `не нужен — причина`: пройденный путь закрепляет сценарий,
иначе следующая правка сломает его молча. Файлы страницы (те, что видит git) — `webui/src/`, `webui/lang/`,
`css/`. Общие файлы (`api/`, `assets/`) в отпечаток не входят: их меняет каждый rebase.

Что делает хук:
  отчёта или отпечатка нет             — отказ: сначала проход;
  их нет, но и своих правок консоли    — пропуск: снимок показывает консоль как есть, проходить нечего
  в этом рабочем каталоге не было        (разбор идей, пояснение; решение владельца макета 2026-12-23);
  план не читается                     — отказ: запиши план в файл и запусти снимки отдельной командой
                                         из корня репозитория (иначе хук не знает страницу);
  файлы изменились после прохода       — пропуск с напоминанием: в раунде правок снимки можно, перед
                                         показом готового и перед переносом — пройти заново;
  вердикт не «настроил» или его нет    — пропуск с напоминанием показать тупики владельцу.

Второй случай — `git commit`, в котором есть файлы `webui/src/`, а отпечаток
`index.html` этого рабочего каталога не совпал с файлами (или его нет): напоминание, не отказ.
Правка меняет, что форма читает, пишет или проверяет, — проход нужен и без снимков; тексты, стили,
переименования — нет; перенос прототипа целиком после свежего прохода прототипа — тоже нет. Коммиты
`ui-draft: …` хук пропускает: там проход идёт в `/ui-draft done`. Одно напоминание на одно состояние
файлов (`<страница>.<каталог>.noted`; метка пишется до коммита). `git add … && git commit` одной
командой: хук смотрит и файлы вне индекса.
"""
import hashlib
import json
import os
import re
import shlex
import subprocess
import sys

VERDICT = re.compile(r"^\W*(?:\d+\.\s*)?Вердикт[^:\n]*:\s*(.+)$", re.I | re.M)
SCENARIO = re.compile(r"^\W*Сценарий:[ \t]*(.+)$", re.M)
REASON = 15  # короче — не причина
PAGE = re.compile(r"^index\.html$")
OWN = re.compile(r"(commit|cherry-pick|revert|am)\b")  # запись журнала HEAD: коммит сделан в этом рабочем каталоге
DIRS = ["webui/src", "webui/lang", "css"]
# Что видно на снимке консоли: ещё данные и ответы встроенного сервера, значки
SHOWN = [*DIRS, "api", "assets", ":!api/requests", ":!api/*.md"]


def git(cwd, *args):
    try:
        out = subprocess.run(["git", "-C", cwd, *args], capture_output=True, text=True, timeout=5)
    except (OSError, subprocess.SubprocessError):
        return ""
    return out.stdout.strip() if out.returncode == 0 else ""


def page_files(root, page):
    """Файлы, от которых зависит вид страницы, от корня репозитория; только те, что видит git."""
    out = git(root, "ls-files", "-co", "--exclude-standard", "--", *DIRS)
    return sorted(f for f in out.splitlines() if os.path.isfile(os.path.join(root, f)))


def fingerprint(root, page):
    h = hashlib.sha1()
    for rel in page_files(root, page):
        h.update(rel.encode())
        try:
            with open(os.path.join(root, rel), "rb") as f:
                h.update(f.read())
        except OSError:
            pass
    return h.hexdigest()


def untouched(root):
    """Консоль здесь — та, что в main: ни правок в файлах, ни своих коммитов с ними, отправленных тоже. Не узнали — нет."""
    def lines(*args):
        out = subprocess.run(["git", "-C", root, *args], capture_output=True, text=True, timeout=10, check=True)
        return out.stdout.splitlines()
    try:
        base = lines("merge-base", "HEAD", "origin/main")[0]
        own = [s for s in lines("log", "-g", "--format=%gs", "HEAD", "--", *SHOWN) if OWN.match(s)]
        return not (lines("diff", "--name-only", base, "--", *SHOWN) or lines("status", "--porcelain", "--", *SHOWN) or own)
    except (OSError, IndexError, subprocess.SubprocessError):
        return False


def store(cwd):
    common = git(cwd, "rev-parse", "--path-format=absolute", "--git-common-dir")
    return os.path.join(common, "ui-walkthrough") if common else ""


def sha_path(dst, root, page):
    return os.path.join(dst, f"{page}.{os.path.basename(root)}.sha")


def report_path(dst, root, page):
    return os.path.join(dst, f"{page}.{os.path.basename(root)}.md")


def verdicts(report):
    with open(report, encoding="utf-8", errors="replace") as f:
        return [v.strip() for v in VERDICT.findall(f.read())]


def scenario_problem(root, text):
    """Что не так со строкой «Сценарий: …» отчёта; пусто — годится. Те же ответы, что у webui/tools/scenarios.mjs."""
    no = re.match(r"не нуж\S*(.*)$", text)
    if no:
        return "" if len(no[1].lstrip(" —–:,.-")) >= REASON else f"«Сценарий: {text}» — нет причины"
    goals = re.findall(r"ЦП-\d+", text)
    files = re.findall(r"e2e/[\w./-]+\.spec\.ts", text)
    if not goals and not files:
        return f"«Сценарий: {text}» — не названы ни цель, ни сценарий, ни причина"
    try:
        with open(os.path.join(root, "api", "ACCEPTANCE.md"), encoding="utf-8") as f:
            acceptance = f.read()
    except OSError:
        acceptance = ""
    lost = [g for g in goals if f"**{g}." not in acceptance]
    lost += [f for f in files if not os.path.isfile(os.path.join(root, "webui", f))]
    return f"«Сценарий: {text}» — этого нет: {', '.join(lost)}" if lost else ""


def goals_without_scenario(root, report):
    """Цели отчёта с вердиктом «настроил» без годной строки «Сценарий: …»: раздел «## …» → что не так."""
    with open(report, encoding="utf-8", errors="replace") as f:
        sections = re.split(r"^(?=##? )", f.read(), flags=re.M)
    out = []
    for section in sections:
        done = [v for v in VERDICT.findall(section) if re.match(r"\W*настроил\b", v, re.I)]
        said = [scenario_problem(root, t.strip("*_ \t")) for t in SCENARIO.findall(section)]
        if len([p for p in said if not p]) < len(done):
            title = section.strip().splitlines()[0].lstrip("# ")[:80]
            out.append(f"{title}: " + ("; ".join(p for p in said if p) or "нет строки «Сценарий: …»"))
    return out


def plan_pages(cmd, cwd):
    """Страницы планов всех запусков shot.mjs в команде; None на месте плана, который не прочитан."""
    try:
        tokens = shlex.split(cmd)
    except ValueError:
        return [None] if re.search(r"\bnode\s+\S*shot\.mjs\b", cmd) else []
    pages = []
    for i, t in enumerate(tokens):
        if not t.endswith("shot.mjs") or i == 0 or os.path.basename(tokens[i - 1]) != "node":
            continue
        try:
            with open(os.path.join(cwd, os.path.expanduser(tokens[i + 1])), encoding="utf-8") as f:
                url = json.load(f).get("url") or ""
        except (IndexError, OSError, ValueError, AttributeError):
            pages.append(None)
            continue
        page = re.sub(r"[?#].*$", "", re.sub(r"^https?://[^/]+", "", url)).strip("/")
        if re.search(r"(^|/)(old|p/\d+)(/|$)", page):  # старая консоль и прототипы — не страница консоли
            pages.append(page)
            continue
        if re.fullmatch(r"webui/dist/(site|console|e2e)", page):  # адрес папки сборки — та же консоль
            page = ""
        pages.append(os.path.basename(page) if page.endswith(".html") else (page or "index.html"))
    return pages


def stamp(page):
    cwd = os.getcwd()
    root, dst = git(cwd, "rev-parse", "--show-toplevel"), store(cwd)
    if not root or not dst:
        sys.exit("walkthrough: нет репозитория")
    page = os.path.basename(page)
    if not PAGE.match(page):
        sys.exit(f"walkthrough: страница {page} не под отпечатком, он есть только у index.html")
    report = report_path(dst, root, page)
    if not os.path.isfile(report):
        sys.exit(f"walkthrough: нет отчёта {report} — сначала проход и отчёт")
    found = verdicts(report)
    if not found:
        sys.exit(f"walkthrough: в отчёте {report} нет строки «Вердикт: …» — на каждую цель своя строка")
    newest = max((os.path.getmtime(os.path.join(root, f)) for f in page_files(root, page)), default=0)
    if os.path.getmtime(report) < newest:
        sys.exit(f"walkthrough: отчёт {report} старше файлов страницы — пройди заново и допиши отчёт")
    bare = goals_without_scenario(root, report)
    if bare:
        sys.exit("walkthrough: цель «настроил» не закреплена сценарием:\n  " + "\n  ".join(bare) + "\nНапиши сценарий цели "
                 "(webui/e2e/goals/, скилл ui-walkthrough, раздел 3) и добавь в её раздел отчёта строку «Сценарий: ЦП-NN». "
                 "Сценарий уже есть — «Сценарий: e2e/react/имя.spec.ts». Не нужен — «Сценарий: не нужен — причина».")
    with open(sha_path(dst, root, page), "w") as f:
        f.write(fingerprint(root, page))
    print(f"walkthrough: отпечаток {page} записан; вердикты: {'; '.join(found)[:300]}")


def answer(deny="", note=""):
    out = {"hookEventName": "PreToolUse"}
    if deny:
        out.update(permissionDecision="deny", permissionDecisionReason=deny)
    else:
        out.update(additionalContext=note)
    print(json.dumps({"hookSpecificOutput": out}, ensure_ascii=False))


COMMIT = re.compile(r"(^|[;&|(]\s*)git\s+(-C\s+\S+\s+)?commit\b", re.M)


def commit_note(cmd, cwd):
    """Напоминание о проходе по index.html при коммите, который меняет webui/src/."""
    root, dst = git(cwd, "rev-parse", "--show-toplevel"), store(cwd)
    if not root or not dst:
        return
    if re.search(r"ui-draft:", cmd):
        return
    names = git(root, "diff", "--cached", "--name-only")
    if re.search(r"\s-\w*a\w*\b|\s--all\b", cmd):
        names += "\n" + git(root, "diff", "--name-only")
    if re.search(r"\bgit\s+(-C\s+\S+\s+)?add\b", cmd):   # `git add … && git commit` одной командой: в индексе ещё пусто
        names += "\n" + git(root, "diff", "--name-only") + "\n" + git(root, "ls-files", "-o", "--exclude-standard")
    if not any(n.startswith("webui/src/") for n in names.splitlines()):
        return
    now = fingerprint(root, "index.html")
    seen = []
    for path in (sha_path(dst, root, "index.html"), sha_path(dst, root, "index.html")[:-4] + ".noted"):
        try:
            with open(path) as f:
                seen.append(f.read().strip())
        except OSError:
            pass
    if now in seen:
        return
    os.makedirs(dst, exist_ok=True)
    with open(sha_path(dst, root, "index.html")[:-4] + ".noted", "w") as f:
        f.write(now)
    answer(note="Коммит меняет webui/src/, а отпечатка прохода за человека по index.html для этих "
                "файлов в этом рабочем каталоге нет. Правка меняет, что форма или экран читает, пишет или проверяет, — "
                "до push пройди сценарий по скиллу `ui-walkthrough` (и без снимков), затем "
                "`python3 .claude/hooks/walkthrough.py stamp index.html`. Проход не нужен: только тексты, стили, "
                "переименования, перенос кода без смены поведения; перенос прототипа целиком после "
                "свежего прохода этого прототипа. Проход был нужен, а его не было — скажи об этом владельцу.")


def hook():
    data = json.load(sys.stdin)
    cmd = (data.get("tool_input") or {}).get("command") or ""
    if data.get("tool_name") != "Bash":
        return
    cwd = data.get("cwd") or os.getcwd()
    if "shot.mjs" not in cmd:
        if COMMIT.search(cmd):
            commit_note(cmd, cwd)
        return
    root, dst = git(cwd, "rev-parse", "--show-toplevel"), store(cwd)
    pages = plan_pages(cmd, cwd)
    if not root or not dst or not pages:
        return
    if None in pages:
        return answer(deny="Хук прохода за человека не прочитал план снимков и не знает страницу. Запиши plan.json в файл "
                           "отдельной командой, затем запусти `node tools/shot.mjs <plan.json> <папка>` одной командой из "
                           "корня репозитория, с путём к плану без переменных.")
    notes = []
    for page in dict.fromkeys(pages):
        if not PAGE.match(page):
            continue
        report = report_path(dst, root, page)
        how = (f"Загрузи скилл `ui-walkthrough` и пройди сценарий страницы {page} за человека, допиши отчёт в {report} "
               f"(на каждую цель строка «Вердикт: …»), затем `python3 .claude/hooks/walkthrough.py stamp {page}` и повтори снимки.")
        try:
            with open(sha_path(dst, root, page)) as f:
                old = f.read().strip()
        except OSError:
            old = ""
        if not os.path.isfile(report) or not old:
            if untouched(root):
                continue
            return answer(deny=f"Снимки с рамками — после прохода за человека, а отчёта о проходе {page} "
                               f"(или его отпечатка) нет. " + how)
        if old != fingerprint(root, page):
            notes.append(f"Файлы страницы {page} изменились после прохода за человека. Раунд правок по слову владельца — "
                         "снимки можно. Прототип снова готов к показу целиком или идёт перенос в основной — сначала "
                         f"пройди заново и поставь отпечаток (`walkthrough.py stamp {page}`).")
        found = verdicts(report)
        bad = [v for v in found if not re.match(r"\W*настроил\b", v, re.I)]
        if bad or not found:
            what = f"есть вердикты, кроме «настроил» ({'; '.join(bad)[:300]})" if bad else "в отчёте нет строки «Вердикт: …»"
            notes.append(f"Проход за человека по {page}: {what}. Покажи владельцу тупики из {report} вместе со снимками; "
                         "не называй сценарий рабочим.")
    if notes:
        answer(note="\n".join(notes))


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "stamp":
        if len(sys.argv) != 3:
            sys.exit("Запуск: python3 .claude/hooks/walkthrough.py stamp <страница>")
        stamp(sys.argv[2])
    else:
        try:
            hook()
        except Exception:  # хук не должен мешать работе
            pass
