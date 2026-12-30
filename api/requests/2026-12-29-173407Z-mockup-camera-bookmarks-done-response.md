# Ответ: закладки камеры — категории, наибольшая длина и конфиденциальность (контракт 0.112.0, `vms.domain.bookmarks/1` 1.0, `vms.timeline/1` 1.1)

- Ответ от 2026-12-30, UTC: разделы ngp (пп. 1–6) и w2c (пп. 5–6)
- Запрос: [2026-12-29-173407Z-mockup-camera-bookmarks-done-request.md](2026-12-29-173407Z-mockup-camera-bookmarks-done-request.md)
- Итог ngp: пп. 1–5 подходят (в NGP категории уже хранятся по постоянному `id`, а удалённые скрываются автоматически); `vms.domain.bookmarks/1` и `vms.timeline/1` 1.1 объявим позже. Возможность `bookmarkConfidential` (п. 6) пока не объявляем: аудит NGP пишет текст конфиденциальной закладки в `AuditEvent` без флага конфиденциальности.
- Итог w2c: пп. 5–6 подходят; пустая строка `Bookmark.note` ничего не ломает; `vms.domain.bookmarks/1` и `bookmarkConfidential` сейчас не объявляем.
- Раздел владельца контракта — ниже, когда ответит.

## ngp (Roman Kalinin), 2026-12-30, UTC

Бакенд ngp стоит на пине `023f067f` (контракт 0.111.0), NGP — `034b26a545`. Проверяли по коду, на стенде — нет. `N/` — корень репозитория NGP, `U/` — корень репозитория `axxonnext.ui`.

Сейчас в бакенде `vms.domain.bookmarks/1` не объявлен, `vms.timeline/1` объявлен версии `1.0`, `bookmarkConfidential` не объявлена.

**1. Id категории — подходит, в NGP категории уже хранятся по `id`.**

- В NGP `BookmarkCategory` уже имеет постоянный `id`, редактируемое `name` и признак `remove` (`N/BL/bl.grpc.proto/protos/axxonsoft/bl/settings/BookmarkSettings.proto:20-30`). `DomainSettingsService.GetBookmarkSettings`/`UpdateBookmarkSettings` переименовывают категорию по `id` с проверкой `etag` (`N/BL/NativeBL/settings/src/DomainSettingsService.cpp:116-130`, `:411-474`).
- В самой закладке `Bookmark.categories` хранит именно `id` категорий, а не названия (`N/BL/bl.grpc.proto/protos/axxonsoft/bl/bookmarks/Bookmark.proto:154`, `N/BL/NativeBL/BookmarkService.cpp:722`, `:2075-2078`, `U/Src/BusinessLayer/ITV.BusinessLayer.Contracts/NativeBLExtensions/BookmarkExtensions.cs:238`). Переименование не теряет категорию у старых закладок, отдельная таблица сопоставления не нужна.
- Особенности для адаптера: `UniqueBookmarkCategoryProvider::Add` бросает `ABORTED` при повторной передаче неизменённой пары `(id, name)` (`DomainSettingsService.cpp:126-127`), поэтому бакенд будет слать только дельту; `UpdateBookmarkSettings` не проверяет права (`:434-474`), права проверит бакенд.

**2. Удалённая категория — подходит, NGP работает так из коробки.**

- `BookmarkService` кэширует действующие `id` из `BookmarkSettings` (`BookmarkService.cpp:710-739`, `:1637-1640`) и на чтении в `ListBookmarks` (`:2074-2079`) и `GetBookmark` (`:2134-2139`) фильтрует `categories` через `CheckCategory(id)`, не удаляя `id` из сохранённой закладки. При удалении категория исчезает из ответов закладок, сами закладки остаются; при возврате с тем же `id` категория снова возвращается на старые закладки. Кэш обновляется асинхронно по событию конфигурации, поэтому после правки возможна короткая задержка видимости.

**3. Предел длины (`maxHours`) — подходит, проверку сделает бакенд.**

- Поле `BookmarkSettings.bookmark_max_duration` в NGP есть (`BookmarkSettings.proto:36`), но `CreateBookmarkHandler` (`BookmarkService.cpp:2150-2212`) длину отрезка по нему не проверяет — проверку и отказ `422` (`field: /to`, `params: {reason: tooLong, limitHours}`) сделает бакенд.
- В `getBookmarkSettingsHandler` (`DomainSettingsService.cpp:418-431`) при пустом `snapshot->Version()` (настройки ни разу не сохранялись) ответ приходит с пустыми `etag` и `settings`. По пустому `etag` видно, что `maxHours` не задавался; при сохранении только категорий бакенд проследит, чтобы предел длины не включался сам по себе.

**4. Название категории — подходит, проверки сделает бакенд.**

- NGP (`UniqueBookmarkCategoryProvider`, `DomainSettingsService.cpp:133-137`) проверяет только точное регистрозависимое совпадение имени (`ABORTED`), без обрезки пробелов и без ограничения в 64 знака. Обрезку, непустоту (`blank`), предел 64 знака, уникальность без учёта регистра и пробелов (`duplicate`) и запрещённые `id` (`badId`) проверит бакенд до вызова NGP.

**5. Закладка без комментария — подходит.**

- `CreateBookmarkHandler` (`BookmarkService.cpp:2150-2212`) принимает пустой `message`; `axxonnext.ui` также допускает пустой `Message` при наличии категорий (`BookmarkExtensions.cs:20`). При переходе на `vms.timeline/1` 1.1 ослабим текущую проверку непустого `note` в бакенде (если указаны `categories`) и сохраним `note: ""` в ответе.

**6. Конфиденциальная закладка (`bookmarkConfidential`) — пока не объявляем из-за аудита NGP.**

- В NGP есть `Bookmark.access = CONFIDENTIAL` (`Bookmark.proto:105-109`, `:148`), право `FEATURE_ACCESS_CONFIDENTIAL_BOOKMARKS = 27` (`N/BL/bl.grpc.proto/protos/axxonsoft/bl/security/GlobalPermissions.proto:91`), скрытие в `ListBookmarks` и `GetBookmark` (`BookmarkService.cpp:2058-2059`, `:2114-2118`) и фильтрация события `events.Bookmark` (`N/BL/NativeBL/EventPermissions.h:67-70`). В выгрузках нашего бакенда каждый пользователь и так видит только свои задания.
- Но в NGP (`034b26a545`) есть два пробела:
  1. `CreateBookmarkHandler` (`BookmarkService.cpp:2150-2212`) не проверяет `FEATURE_ACCESS_CONFIDENTIAL_BOOKMARKS` при создании `CONFIDENTIAL`-закладки (это бакенд может проверять сам).
  2. `BookmarkService::audit` (`BookmarkService.cpp:2208`, `:2312`, `:2368`, `:2406`, `:2463-2490`) для любой закладки, включая `CONFIDENTIAL`, пишет `AuditEvent` (`AE_BOOKMARK_ADDED`/`CHANGED`/`REMOVED`/`EXPORTED`) с открытым `bookmark.message()` в параметре `"message"` и без признака конфиденциальности. `Localizer.cpp:1857-1869` подставляет `{message}` в локализованный текст журнала, а `AuditEvent` не фильтруется в `EventPermissions.h:20-27`. В итоге запись и текст конфиденциальной закладки видны в `ReadEvents` и пользователю без функции, и администратору, а надёжно отличить конфиденциальные `AE_BOOKMARK_*` на стороне бакенда нельзя (особенно после удаления закладки или при создании мимо бакенда).
- Поскольку `bookmarkConfidential` необязательна, пока её не объявляем; для чистой поддержки нужна доработка аудита в NGP.

Пункты 7–9 адресованы владельцу контракта.

## w2c (Murat Altuev), 2026-12-30, UTC

- **П. 5 (закладка без комментария).** Пустая строка в `Bookmark.note` при наличии категории наш фасад и клиент не ломает — возражений нет.
- **П. 6 (конфиденциальная закладка и `vms.domain.bookmarks/1`).** Профиль `vms.domain.bookmarks/1` и возможность `bookmarkConfidential` сейчас не объявляем (`vms.timeline/1` у нас базовый). Требования полного скрытия конфиденциальных закладок из списков, потока событий и журнала понятны; до их реализации признак `bookmarkConfidential` объявлять не будем.
