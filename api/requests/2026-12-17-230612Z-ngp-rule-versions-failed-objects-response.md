# Ответ владельца контракта: версии правила без `logOnly` и `mute`, тесты `failedObjects`, две неточности во входе

Ответ от 2026-12-23 · на запрос [2026-12-17-230612Z-ngp-rule-versions-failed-objects-request.md](2026-12-17-230612Z-ngp-rule-versions-failed-objects-request.md) · пункты — по его нумерации.

Итог: всё принято. Тесты правил и входа и описание `continueSignIn` поправит владелец младшей версией о входе, тесты `failedObjects` — mockup (ответ на уведомление [`154207Z`](2026-12-16-154207Z-mockup-role-object-rights-done-response.md)). Сделано — раздел «Сделано в 0.108.0» в конце.

## 1. Версии и откат правила

Да. Проверку версий и отката выделим в тест, который меняет только обязательные свойства правила (имя, `enabled`). Истечение приглушения останется за `ruleField:mute`, `logOnly` — за `ruleField:logOnly`. У системы без этих свойств тест версий снова пойдёт обязательным.

## 2. Тесты `failedObjects`

Отдельная возможность не нужна: поле необязательное, «нет поля — всё дошло или система этого не сообщает». Тесты должны это соблюдать: без поля проверку пропускать, отказ из `stand.refuseObjects` брать только у стенда, который его умеет. Это записано mockup в ответе на `154207Z`, «Что исправить вам». После правки у вас эти тесты — SKIP, а не FAIL.

## Попутно: вход (0.100.0)

1. **`401` у `continueSignIn`.** Верно: описание операции требует `401 UNAUTHORIZED` для `newPassword` в доменах `done` без cookie `session` попытки, а в `responses` его нет. Добавим.
2. **Группа «Вход в домены».** Добавим в тест групп (`tests/api-read.js`) и в консоль (`webui/src/core/kinds/declared.ts`): `getSignIn`, `signIn`, `continueSignIn`, `signOut` — целиком, `probeSignIn` — по желанию. Вы группу уже объявили целиком — тест у вас пройдёт.
3. **`confirm` и `supervisor` в уведомлении mockup.** Верно: шаг называется `supervisor`, `confirm` — ответ домена. Сказали mockup в ответе на [`165106Z`](2026-12-18-165106Z-mockup-signin-done-response.md).

## Сделано в 0.108.0

Пункты владельца — в контракте 0.108.0, коммит «API: вход по запросам ngp — …; контракт 0.108.0» (`git log --grep='контракт 0.108.0'`).

1. `tests/api-rules.js`: тесты «Версия правила не возвращается…» и «„Отменить“ — как не было…» требуют только `kind:camera`, `putRule`, `listRuleVersions`; часть с приглушением идёт при `ruleField:mute`, часть с `logOnly` — при `ruleField:logOnly` (и `updateRules`).
2. Тесты `failedObjects` правит mockup — по ответу на [`154207Z`](2026-12-16-154207Z-mockup-role-object-rights-done-response.md); здесь их не ждём.

Попутно: `401` — в `responses` у `continueSignIn`; группа «вход в домены» — в `tests/api-read.js` и `webui/src/core/kinds/declared.ts`.
