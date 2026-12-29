<!-- Собрано tools/build_api.py из api/profiles/vms.timeline.json — руками не править -->
# `vms.timeline/1` — Архив: шкала и записи

Версия 1.1 · ведёт: mockup · смотрят правку: w2c, ngp

Использует: —

Виды эталонного набора: `camera`. Предметные пути: `/units/{uid}/timeline`, `/units/{uid}/playback`, `/units/{uid}/holds`, `/units/{uid}/bookmarks`, `/units/{uid}/archive-fetch`.

## Свойства

Своих свойств нет.

## Состояние (`status.observed`)

Своих свойств нет.

## Изменения

| Версия | Что |
|---|---|
| 1.1 | Контракт 0.112.0, пробелы B23 и B25 отчёта против Axxon One. `Bookmark.categories` — категории из `bookmarks.categories` домена камеры (`vms.domain.bookmarks/1`), `note` не обязателен, если есть категория. `confidential` (возможность `bookmarkConfidential`) — закладку получают и ставят только люди с функцией `CONFIDENTIAL_BOOKMARKS`; в журнале её текста нет. Запрос без новых полей работает как раньше |
| 1.0 | Профиль перенесён в файл из api/fixtures/demo.json и api/BACKEND.md, контракт 0.25.0. Поля до переноса — с 1.0; когда какое поле появилось в контракте — api/README.md, «Что добавлено в …» |
