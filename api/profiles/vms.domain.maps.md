<!-- Собрано tools/build_api.py из api/profiles/vms.domain.maps.json — руками не править -->
# `vms.domain.maps/1` — Опции домена: карты

Версия 1.2 · ведёт: mockup · смотрят правку: ngp

Использует: —

Виды эталонного набора: `domain`.

## Свойства

| Свойство | Тип | Смысл | С версии |
|---|---|---|---|
| `map` | object | Карты: `provider` (`osm`, `google`, `yandex`, `2gis`, `image`; `osm`), `zoomMin`, `zoomMax`, `zoomDefault` (0–19; порядок проверяет сервер, `422 VALIDATION_FAILED`, `params.reason` `zoomOrder`), `center` `{lat, lon}` | 1.0 |
| `mapApiKey` | string (секрет) | Ключ API поставщика карт: только на запись, в ответе — `secrets.mapApiKey` | 1.0 |
| `mapProviders` | object | Поставщики карт домена: `osm`, `google`, `yandex`, `2gis` — ключ есть, поставщик добавлен; `null` в правке удаляет поставщика и его ключи API. У поставщика — `enabled`, `name`, `zoomMin`, `zoomMax`, `zoomDefault` (порядок с учётом умолчаний схемы, `422 VALIDATION_FAILED`, `params.reason` `zoomOrder`), `center`, `tileUrl` (вместо `{key}` клиент ставит `mapOsmKey`), `geocodingUrl`, `suggestUrl` (у `osm` пустая строка — обычный поиск OpenStreetMap; умолчание задаёт система); у `google` масштаб, центр и `enabled` — у каждого слоя `layers.map`, `layers.hybrid`, `layers.satellite`. Есть `mapProviders` — клиент не читает `map` и `mapApiKey` | 1.1 |
| `mapOsmKey` | string (секрет) | Ключ API для плиток, например Mapbox: только на запись, в ответе — `secrets.mapOsmKey` | 1.1 |
| `mapOsmDadataToken` | string (секрет) | Токен DaData для поиска адресов: только на запись, в ответе — `secrets.mapOsmDadataToken` | 1.1 |
| `mapOsmDadataSecret` | string (секрет) | Секрет DaData для поиска адресов: только на запись, в ответе — `secrets.mapOsmDadataSecret` | 1.1 |
| `mapGoogleKey` | string (секрет) | Ключ API, один на все слои: только на запись, в ответе — `secrets.mapGoogleKey` | 1.1 |
| `mapYandexKey` | string (секрет) | Ключ Tiles API: только на запись, в ответе — `secrets.mapYandexKey` | 1.1 |
| `mapYandexGeocodeKey` | string (секрет) | Ключ API Геокодера: только на запись, в ответе — `secrets.mapYandexGeocodeKey` | 1.1 |
| `mapYandexSuggestKey` | string (секрет) | Ключ API Геосаджеста: только на запись, в ответе — `secrets.mapYandexSuggestKey` | 1.1 |
| `map2gisKey` | string (секрет) | Ключ API карты: только на запись, в ответе — `secrets.map2gisKey` | 1.1 |
| `map2gisGeocodeKey` | string (секрет) | Ключ API поиска адресов и подсказок: только на запись, в ответе — `secrets.map2gisGeocodeKey` | 1.1 |

## Состояние (`status.observed`)

Своих свойств нет.

## Изменения

| Версия | Что |
|---|---|
| 1.2 | Поставщиков карт для России — `yandex`, `2gis` и ключи DaData у `osm` — объявляет только система, которая с ними выходит: Axxon One их не объявляет, Интеллект X объявляет. Адрес сервиса поиска и подсказок у `osm` может быть пустым: обычный поиск OpenStreetMap; у Axxon One это и умолчание, вместо адресов DaData. Сохранённого поставщика, которого система больше не объявляет, сервер отдаёт, правка соседа проходит, `null` удаляет его вместе с ключами |
| 1.1 | Несколько поставщиков карт у домена — `mapProviders` — и свои ключи у каждого (пункты F353, F354, F356–F360 отчёта против Axxon One). `map` и `mapApiKey` работают как раньше |
| 1.0 | Новый профиль, запрос об опциях домена (ответ владельца 2026-11-16, п. 1): группа «Карты» — `map` и `mapApiKey` |
