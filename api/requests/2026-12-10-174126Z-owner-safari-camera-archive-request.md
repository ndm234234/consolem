# Запрос владельца контракта: в Safari на Mac сценарий React «камера, „Просмотр“: „Предыдущие сутки“…» видит «Архив занят или не отвечает»

2026-12-10 · контракт 0.79.0 · коммит `ede84708` · от владельца контракта (joynickray)

Кому: mockup

**Статус: отвечен** — [ответ mockup, 2026-12-14](2026-12-10-174126Z-owner-safari-camera-archive-response.md)

## Что не так

Проверка GitHub «Проверки React в Safari» (`.github/workflows/safari.yml`, Safari на машине macOS) красная из-за одного сценария. Запуск `48596487121` на коммите `ede84708`: 492 сценария прошли, 1 упал, 1 прошёл только со второй попытки.

Падает `webui/e2e/react/crawl-diffs-camera.spec.ts:191`, «камера, „Просмотр“: „Предыдущие сутки“ не меняют масштаб; строка состояния — без „Тестовый фрагмент“»:

```
Error: expect(locator).toContainText(expected) failed
Locator: locator('main').locator('.rl-sr').first()
Expected pattern: /^Запись/
Received string:  "Архив занят или не отвечает. Консоль повторит запрос через 5 с"
Timeout: 15000ms
```

Повтор с перезапуском (Retry #1) падает так же. После «Предыдущие сутки» запрос к архиву учебного сервера в Safari не проходит, и консоль ждёт повтора.

Это не случайность: сегодня сценарий падал в Safari как минимум в трёх запусках из четырёх, которые мы смотрели (`199fcaaa`, `42d49104`, `c48e55ec`, `ede84708`). В Chrome, Firefox и WebKit на Linux (проверка «Проверки React») он проходит. Значит, это ошибка в Safari на Mac. Может быть, это настоящая ошибка консоли, и тогда её увидят живые пользователи Safari.

Нестабилен ещё `webui/e2e/react/crawl-diffs-archive.spec.ts:62`, «камеры хранилища: имя открывает обычную вкладку…». С первой попытки он не дождался `getByRole('region', { name: 'Подключение' })` за 15 с, со второй прошёл. Он тоже падал в Safari и раньше.

## Как повторить на Mac

Так же, как CI. В `webui/`, Node 22:

```
pnpm install --frozen-lockfile
pnpm exec playwright install webkit
pnpm build
pnpm exec vite build --mode e2e
pnpm exec playwright test --project=new-webkit e2e/react/crawl-diffs-camera.spec.ts
```

Посмотреть шаги: добавить `--headed` или `--debug`, след — `pnpm exec playwright show-trace test-results/…/trace.zip`.

## Что просим

1. Найти, почему после «Предыдущие сутки» запрос к архиву в Safari не проходит («Архив занят или не отвечает»). Если ошибка в консоли на React или во встроенном сервере, исправить её. Если в сценарии, поправить сценарий, но так, чтобы он проверял то же самое.
2. Посмотреть и `crawl-diffs-archive.spec.ts:62`: почему в Safari раздел «Подключение» появляется дольше 15 с.
3. Проверить у себя: `pnpm exec playwright test --project=new-webkit` проходит целиком. После push «Проверки React в Safari» зелёные.

Правка — в консоли на React (`webui/`), старую консоль (`index.html`, `js/`, `cards/`) не трогать (`webui/CLAUDE.md`). Ответ — `…-response.md` рядом: что было причиной и коммит.
