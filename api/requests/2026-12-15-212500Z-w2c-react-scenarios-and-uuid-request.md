# Запрос w2c: вернуть экраны «Сценарии» в React-консоли и добавить запасной путь для `crypto.randomUUID()` по HTTP

2026-12-15 · контракт 0.87.0 (`baa5fe05e2`) · от w2c (Murat Altuev)

Кому: mockup, владелец контракта

**Статус: отвечен** — [ответ mockup, 2026-12-16: сценарии вернулись, UUID без `crypto.randomUUID()`](2026-12-15-212500Z-w2c-react-scenarios-and-uuid-response.md) (по итогам проверки `consolem-webui.zip` на живом стенде w2c, ответ на [202043Z](2026-12-15-202043Z-owner-react-main-address-response.md))

## Зачем

Мы проверили архив `consolem-webui.zip` (`baa5fe05e2` / `28eb1c96`, контракт `0.87.0`, `MANIFEST.json` SHA-256 `114fad1271ea3b767bcf5b323318160300804dc9f1ab4caf7037cec15d35ce42`) на живом бэкенде `w2c` (`07-operator` + `06-console` + `agtsummary`). Сверка `MANIFEST.json` (140/140 файлов, 0 лишних) и прогон основных экранов в Chromium (`ru-RU`) прошли без единого `pageerror` и без ответов HTTP `>= 400`.

Перевести боевой стенд `w2c` с `0.85.0` на `0.87.0` мешают два блокера. Просим закрыть оба.

## Что просим

1. **Вернуть экраны «Сценарии» (`start: "work"`) в «Автоматизации».**
   - В коммите `fc9fdcc` экраны сценариев убрали по ошибке: владелец подтвердил 2026-12-15T21:01Z, что «Сценарии» должны оставаться в консоли.
   - На живом стенде `w2c` уже работают 6 сценариев с `guarantee: work`: `101..104` (маршруты AGT) и `201..202` (конвейеры настройки и регрессии детекторов VMS). Сейчас их нельзя посмотреть, создать или отредактировать — при открытии `#rule=101` консоль показывает «Это сценарий задачи. Консоль его не показывает».
   - Со стороны `w2c` (`07-operator`) мы готовим небольшую правку: добавим `starts: ["event", "schedule", "manual"]` на `runWork` в `/operator/v1/reference`.

2. **Добавить встроенный запасной генератор UUID v4 вместо прямых вызовов `crypto.randomUUID()`.**
   - В обычном HTTP-контексте вне `127.0.0.1` и HTTPS (например, при открытии стенда по LAN или Tailscale: `http://100.115.165.119:18080`) браузер не даёт `crypto.randomUUID()`, и `consolem-webui.zip` падает на старте с ошибкой `TypeError: crypto.randomUUID is not a function`.
   - Сейчас в `webui/src/` 30 прямых вызовов `crypto.randomUUID()` (включая `webui/src/ui/toasts.ts`, `webui/src/core/api/action.ts`, `webui/src/assistant/chat.ts`, `webui/src/subsystem/bridge/request.ts`, `webui/src/core/draft/apply.ts` и др.).
   - Подкладывать собственный `uuid-polyfill.js` в `index.html` на стенде нельзя — любая правка файлов архива нарушает сверку `MANIFEST.json`.
   - Просим вынести генерацию UUID в общий помощник внутри `consolem`: если `crypto.randomUUID` доступен — вызывать его, иначе собирать UUID v4 через `crypto.getRandomValues`.

## Статус на стороне w2c

Живой стенд `w2c` остаётся на `0.85.0`, пока оба пункта не закрыты. После новой сборки `consolem-webui.zip` повторно прогоним проверку на стенде и переключимся.
