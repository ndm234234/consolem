"""Запуск headless Chrome с --dump-dom: вывод — в файлы, не в канал (pipe).

Chrome на macOS будит GoogleUpdater (--wake-all), а тот уходит в отдельные процессы (родитель — launchd),
унаследовав stdout и stderr Chrome. С capture_output=True subprocess ждёт конца канала, а не Chrome: пока
GoogleUpdater жив, проверка стоит, хотя Chrome давно вышел. Один запуск этого почти не замечает — GoogleUpdater
кончает раньше страницы; два Chrome сразу будят два GoogleUpdater, те ждут друг друга, и обе проверки упираются
в срок (2026-12-02: lsof показал канал stdout проверки у процессов GoogleUpdater, Chrome уже не было).
С файлом subprocess ждёт только сам Chrome.

Потолок памяти. Страница, которая ушла в бесконечную перерисовку, за минуты набирает 8–9 ГБ в одном процессе
рендерера, и OOM-killer ядра снимает вместе с ней редактор, из которого запущена проверка (2026-12-04: цикл
licLoad → paint при отказе GET /licenses, виртуалка 10 ГБ, дважды упал VS Code). Поэтому на Linux с systemd
Chrome идёт в своём scope с MemoryMax: переполнение убивает только этот Chrome, проверка видит отказ сценария.
Потолок — параметр mem (по умолчанию 4G); CONSOLEM_CHROME_MEM его заменяет («0» — без потолка). Без systemd-run
(macOS) — как раньше.
По сроку убивается вся группа процессов Chrome, а не только главный.
"""
import os
import shutil
import signal
import subprocess
import sys
import tempfile

# Chrome на macOS при запуске клонирует свой пакет в $TMPDIR/../X/com.google.Chrome.code_sign_clone и убирает клон только при
# обычном выходе. Инструмент снимает Chrome сигналом, и клоны копятся (2026-12-14: 35 штук за день). С ключом клона нет.
NO_CLONE = "--disable-features=MacAppCodeSignClone"

_scope_ok = None


def _mem_prefix(mem):
    """Префикс systemd-run для потолка памяти или [], если потолок выключен или systemd недоступен."""
    global _scope_ok
    limit = os.environ.get("CONSOLEM_CHROME_MEM", mem).strip()
    if limit in ("", "0") or not sys.platform.startswith("linux") or not shutil.which("systemd-run"):
        return []
    prefix = ["systemd-run", "--user", "--scope", "--quiet", "-p", f"MemoryMax={limit}", "-p", "MemorySwapMax=0", "--"]
    if _scope_ok is None:  # пользовательский systemd есть не везде (контейнер, ssh без сессии) — проверяем один раз
        try:
            _scope_ok = subprocess.run(prefix + ["true"], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                       stderr=subprocess.DEVNULL, timeout=15).returncode == 0
        except (OSError, subprocess.TimeoutExpired):
            _scope_ok = False
    return prefix if _scope_ok else []


def run(args, timeout, env=None, mem="4G"):
    """subprocess.run(args, capture_output=True, text=True, timeout=…) без ожидания чужих процессов.
    При сроке — subprocess.TimeoutExpired, в .stderr — то, что Chrome успел написать (str)."""
    args = [args[0], NO_CLONE, *args[1:]]
    with tempfile.TemporaryFile() as out, tempfile.TemporaryFile() as err:
        read = lambda f: (f.seek(0), f.read().decode("utf-8", errors="replace"))[1]
        p = subprocess.Popen(_mem_prefix(mem) + args, stdin=subprocess.DEVNULL, stdout=out, stderr=err, env=env,
                             start_new_session=True)
        try:
            code = p.wait(timeout=timeout)
        except subprocess.TimeoutExpired as e:
            try:
                os.killpg(p.pid, signal.SIGKILL)  # Chrome и его рендереры — одна группа (start_new_session)
            except ProcessLookupError:
                pass
            p.wait()
            e.stdout, e.stderr = read(out), read(err)
            raise
        return subprocess.CompletedProcess(args, code, read(out), read(err))
