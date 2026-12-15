@echo off
rem Старая консоль (old) локально, для сравнения: двойной щелчок. Ставить ничего не нужно: сервер - из serve.bat.
rem Консоль на React - serve.bat. Остановить - закрыть окно.
set "MK_SELF=%~dp0serve.bat"
set "MK_ROOT=%~dp0"
set "MK_PAGE=old/index.html"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$t = [IO.File]::ReadAllText($env:MK_SELF); iex $t.Substring($t.IndexOf('#POWER' + 'SHELL'))"
if errorlevel 1 pause
exit /b
