#!/usr/bin/env python3
"""Состояние CI ветки main одним отчётом: сессии его не ждут (CLAUDE.md, «Публикация»), его смотрит задача по расписанию.

  python3 tools/ci_watch.py                           что красное и с какого push
  python3 tools/ci_watch.py --until 2026-12-18T11:35  как это выглядело тогда (UTC): прогоны, законченные позже, не считаются
  git show origin/main:tools/ci_watch.py | python3 -  свежий скрипт из любой копии, даже отставшей

Смотрит:
  - «Проверки React» и «Проверки API»: последний законченный прогон main. Красный — называет первый красный push после
    последнего зелёного: с него сломалось, остальные красные стоят поверх него;
  - сайт: последняя публикация и push с зелёными проверками, который не дошёл до сайта за час;
  - ночные прогоны («Дорожка браузеров», «Карта тестов»): последний прогон по расписанию;
  - «Сценарии к правкам»: каждый красный push за три дня — следующий зелёный прогон смотрит свой push и этот не исправляет.

Ничего не меняет, кроме памяти о показанном: <git-common-dir>/ci-watch.json. Красное, о котором уже сообщали, помечено
«сообщали …»: его, возможно, уже чинят. С --until память не читается и не пишется.

Код выхода: 0 — всё зелёное, 1 — есть красное, 2 — проверить не удалось.
"""
import argparse
import concurrent.futures
import datetime
import json
import os
import re
import subprocess
import sys
import urllib.request

# Скрипт из stdin (__file__ — «<stdin>»): репозиторий — текущая папка
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) if os.path.isfile(__file__) else os.getcwd()
SITE = "https://ndm234234.github.io/consolem/"
CHECKS = ("webui.yml", "api.yml")
NIGHTLY = ("browsers.yml", "test-map.yml")
RED = ("failure", "timed_out", "startup_failure")
FIELDS = "databaseId,name,conclusion,status,createdAt,updatedAt,headSha,displayTitle,url"
SCENARIOS = "scenarios.yml"
MISSED_FOR = datetime.timedelta(days=3)
SITE_LAG = datetime.timedelta(hours=1)
TESTS_SHOWN = 15


def run(*args):
    return subprocess.run(args, cwd=ROOT, check=True, capture_output=True, text=True, timeout=90).stdout


def when(text):
    return datetime.datetime.fromisoformat(text.replace("Z", "+00:00"))


def local(text):
    return when(text).astimezone().strftime("%d.%m %H:%M")


def runs(workflow, until, *extra):
    """Прогоны main, новые первыми. С until — только те, что к этому времени закончились."""
    args = ["gh", "run", "list", "--branch", "main", "--workflow", workflow, "--json", FIELDS, *extra]
    if until:
        args += ["--created", f"<={until:%Y-%m-%dT%H:%M:%SZ}"]
    found = json.loads(run(*args, "--limit", "60"))
    return [r for r in found if not until or when(r["updatedAt"]) <= until]


def author(sha):
    try:
        return run("git", "log", "-1", "--format=%an", sha).strip()
    except subprocess.CalledProcessError:
        return "автор неизвестен: коммита нет в этой копии, нужен git fetch"


def failed(run_id):
    """Упавшие части прогона и тесты из итога Playwright; тестов нет — последние строки ошибок."""
    jobs = json.loads(run("gh", "run", "view", str(run_id), "--json", "jobs"))["jobs"]
    names = [j["name"] for j in jobs if j["conclusion"] in RED]
    try:
        log = run("gh", "run", "view", str(run_id), "--log-failed")
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
        return names, ["журнал не прочитан"]
    # Строка журнала: часть, шаг, время и текст
    lines = [re.sub(r"^[^\t]*\t[^\t]*\t(?:\S+Z )?", "", line) for line in log.splitlines()]
    tests, errors, in_failed = [], [], False
    for line in lines:
        if re.fullmatch(r"\s+\d+ failed", line):
            in_failed = True
        elif re.match(r"\s+\d+ (flaky|skipped|passed|did not run|interrupted)", line):
            in_failed = False
        elif in_failed and re.match(r"\s+\[[\w-]+\] › ", line):
            tests.append(line.strip().rstrip("─ "))
        elif "##[error]" in line and "Process completed" not in line:
            errors.append(line.split("##[error]", 1)[1].strip())
    return names, list(dict.fromkeys(tests)) or list(dict.fromkeys(errors))[-TESTS_SHOWN:]


def describe(run_id):
    names, tests = failed(run_id)
    out = [f"  части: {', '.join(names) or '—'}"]
    out += [f"  - {t}" for t in tests[:TESTS_SHOWN]]
    if len(tests) > TESTS_SHOWN:
        out.append(f"  … и ещё {len(tests) - TESTS_SHOWN}")
    return out


def check(workflow, until):
    """Проверка на каждый push: (ключ красного или None, строки отчёта)."""
    found = runs(workflow, until)
    done = [r for r in found if r["conclusion"] in ("success", *RED)]
    if not done:
        raise RuntimeError(f"{workflow}: законченных прогонов нет")
    last = done[0]
    if last["conclusion"] == "success":
        return None, [f"{last['name']}: зелёные ({last['headSha'][:8]}, {local(last['updatedAt'])})"]
    green = next((i for i, r in enumerate(done) if r["conclusion"] == "success"), None)
    red = done[:green]
    first = red[-1]
    out = [
        f"{last['name']}: КРАСНЫЕ, прогонов подряд: {len(red)}{'' if green else ' или больше'}",
        f"  сломалось с {first['headSha'][:8]} ({author(first['headSha'])}, {local(first['createdAt'])}): {first['displayTitle']}",
        f"  {first['url']}",
        *describe(first["databaseId"]),
    ]
    if last is not first:
        out += [f"  последний красный — {last['headSha'][:8]}: {last['url']}", *describe(last["databaseId"])]
    going = [r["headSha"][:8] for r in found if r["status"] != "completed" and r["createdAt"] > last["createdAt"]]
    if going:
        out.append(f"  ещё идут на push новее: {', '.join(going)} — исправление может быть там")
    return f"{workflow}:{first['databaseId']}", out


def nightly(workflow, until):
    """Прогон по расписанию: оборванный по времени тоже красный — итога он не дал."""
    done = [r for r in runs(workflow, until, "--event", "schedule") if r["status"] == "completed"]
    if not done:
        return None, [f"{workflow}: ночных прогонов нет"]
    last = done[0]
    if last["conclusion"] == "success":
        return None, [f"{last['name']}: ночной прогон зелёный ({local(last['updatedAt'])})"]
    word = "оборван" if last["conclusion"] == "cancelled" else "КРАСНЫЙ"
    head = f"{last['name']}: ночной прогон {word} ({local(last['updatedAt'])}), {last['url']}"
    return f"{workflow}:{last['databaseId']}", [head, *describe(last["databaseId"])]


def missed(until):
    """Push с кодом консоли без сценария (webui/tools/scenarios.mjs): по записи на push."""
    since = (until or datetime.datetime.now(datetime.timezone.utc)) - MISSED_FOR
    red = [r for r in runs(SCENARIOS, until) if r["conclusion"] in RED and when(r["createdAt"]) >= since]
    return [
        (f"{SCENARIOS}:{r['databaseId']}", [
            f"Правка консоли без сценария: {r['headSha'][:8]} ({author(r['headSha'])}, {local(r['createdAt'])}), {r['url']}",
            *describe(r["databaseId"]),
        ])
        for r in red
    ]


def site(until):
    """Публикация упала или сайт отстал: push с зелёными проверками старше часа, а на сайте его нет."""
    done = [r for r in runs("pages.yml", until) if r["conclusion"] in ("success", *RED)]
    if done and done[0]["conclusion"] != "success":
        return f"pages.yml:{done[0]['databaseId']}", [f"Сайт: публикация КРАСНАЯ, {done[0]['url']}", *describe(done[0]["databaseId"])]
    if until:
        return None, ["Сайт: последняя публикация зелёная (что стояло на сайте тогда, не узнать)"]
    with urllib.request.urlopen(f"{SITE}commit.txt", timeout=20) as answer:
        now = answer.read().decode().strip()
    limit = datetime.datetime.now(datetime.timezone.utc) - SITE_LAG
    green = [r for r in runs("webui.yml", None) if r["conclusion"] == "success" and when(r["updatedAt"]) < limit]
    if green and subprocess.run(["git", "merge-base", "--is-ancestor", green[0]["headSha"], now], cwd=ROOT, capture_output=True).returncode:
        return f"site:{green[0]['headSha']}", [
            f"Сайт: ОТСТАЛ — на нём {now[:8]}, а у {green[0]['headSha'][:8]} «Проверки React» зелёные с {local(green[0]['updatedAt'])}"
        ]
    return None, [f"Сайт: собран из {now[:8]}"]


def main():
    parser = argparse.ArgumentParser(description="Состояние CI ветки main одним отчётом")
    parser.add_argument("--until", metavar="ВРЕМЯ", help="показать, как было в это время (UTC, 2026-12-18T11:35)")
    until = parser.parse_args().until
    if until:
        until = datetime.datetime.fromisoformat(until).replace(tzinfo=datetime.timezone.utc)
    try:
        run("git", "fetch", "--quiet", "origin", "main")
        memory = os.path.join(ROOT, run("git", "rev-parse", "--git-common-dir").strip(), "ci-watch.json")
        with concurrent.futures.ThreadPoolExecutor() as pool:
            jobs = [pool.submit(check, w, until) for w in CHECKS] + [pool.submit(site, until)]
            jobs += [pool.submit(nightly, w, until) for w in NIGHTLY]
            late = pool.submit(missed, until)
            parts = [j.result() for j in jobs] + late.result()
    except subprocess.CalledProcessError as e:
        print(f"Проверить не удалось: {' '.join(e.cmd[:4])} — {e.stderr.strip()}")
        return 2
    except (OSError, RuntimeError, ValueError, subprocess.TimeoutExpired) as e:
        print(f"Проверить не удалось: {e}")
        return 2

    # Проверки красные — сайт и должен стоять на прежнем: это не отдельная поломка
    if any(key for key, _ in parts[: len(CHECKS)]):
        at = len(CHECKS)
        if (parts[at][0] or "").startswith("site:"):
            parts[at] = (None, ["Сайт: стоит на прежнем, ждёт зелёных проверок"])

    seen = {}
    if not until and os.path.exists(memory):
        with open(memory, encoding="utf8") as f:
            seen = json.load(f)
    red = [key for key, _ in parts if key]
    new = [key for key in red if key not in seen]
    print("Всё зелёное" if not red else f"Красное: {len(red)}, из них новое: {len(new)}")
    for key, lines in parts:
        if key in seen:
            lines = [f"{lines[0]} — сообщали {local(seen[key])}", *lines[1:]]
        print("\n".join(lines))
    if not until:
        now = datetime.datetime.now(datetime.timezone.utc).isoformat()
        with open(memory, "w", encoding="utf8") as f:
            json.dump({key: seen.get(key, now) for key in red}, f, indent=1)
    return 1 if red else 0


if __name__ == "__main__":
    sys.exit(main())
