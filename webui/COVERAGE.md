# Что перенесено

Экран старой консоли → чем заменён → сценарий. «нет» — не перенесено.

| Старое                                                                                       | Новое                                                                   | Сценарий                                            |
| -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------- |
| Камера, «Подключение»                                                                        | `cards/vms.camera/GenTab.tsx`                                           | `e2e/react/camera.spec.ts`                          |
| Камера, «Подключение»: поиск по папкам объекта                                               | `tree/FoldersSection.tsx`                                               | `e2e/react/camera-general.spec.ts`                  |
| Камера, «Подключение»: микрофон и динамик в переключателях                                   | `cards/vms.camera/MainSwitches.tsx`                                     | `e2e/react/camera-general.spec.ts`                  |
| Камера, «Подключение»: «Указать на карте»                                                    | `form/map/`                                                             | `e2e/react/camera-general.spec.ts`                  |
| Своя страница подсистемы в карточке (setup/1, оба шага)                                      | `subsystem/`, `shell/PageTab.tsx`                                       | `e2e/react/plugin-page.spec.ts`                     |
| Своя страница раздела рельса                                                                 | `subsystem/SectionPage.tsx`                                             | `e2e/react/plugin-page.spec.ts`                     |
| «Страница плагина» в новой вкладке                                                           | `subsystem/PluginLink.tsx`                                              | `e2e/react/plugin-page.spec.ts`                     |
| «Все параметры» у объекта со своей страницей                                                 | `shell/PageTab.tsx`                                                     | `e2e/react/plugin-page.spec.ts`                     |
| «Все параметры» у ручной карточки без страницы                                               | `shell/UnitPage.tsx`                                                    | `e2e/react/camera-links.spec.ts`                    |
| Своя страница: правила, где участвует объект, под страницей                                  | `shell/PageTab.tsx` (камера, датчик, реле, датчик ОПС)                  | `e2e/react/plugin-page.spec.ts`                     |
| Своя страница консоли, открытой с диска (`file:`)                                            | нет: сборка React с диска не открывается                                |                                                     |
| Камера, «Видео»: потоки                                                                      | `cards/vms.camera/streams/`                                             | `e2e/react/camera-video.spec.ts`                    |
| Камера, «Видео»: маска, надписи, круг «рыбьего глаза»                                        | `cards/vms.camera/frame/`                                               | `e2e/react/camera-video.spec.ts` (круг — нет)       |
| Камера, «Видео»: живое видео и выбор потока в просмотре                                      | `cards/vms.camera/streams/StreamPick.tsx`, `frame/LiveFrame.tsx`        | `e2e/react/camera-links.spec.ts`                    |
| Камера: «Отправлять настройки устройству», сброс, загрузка с устройства                      | `cards/vms.camera/ModeLine.tsx`, `config/`                              | `e2e/react/camera-video.spec.ts`                    |
| Камера, «PTZ»: поворот, пресеты, туры, поворотное устройство                                 | `cards/vms.camera/ptz/`                                                 | `e2e/react/camera-ptz.spec.ts`                      |
| Камера, «PTZ»: переход в пресет, пуск тура и пробный круг                                    | нет (в контракте нет команд)                                            |                                                     |
| Камера, «PTZ»: слежение Tag&Track Pro                                                        | `cards/vms.camera/ptz/TagTrack.tsx`                                     | `e2e/react/camera-ptz.spec.ts`                      |
| Камера, «PTZ»: калибровка и добавление обзорной камеры                                       | нет (в контракте нет положения PTZ)                                     |                                                     |
| Камера, «Детекторы»: список                                                                  | `cards/vms.camera/DetTab.tsx`                                           | `e2e/react/camera-video.spec.ts`                    |
| Камера, «Периферия»                                                                          | `cards/vms.camera/IoTab.tsx`                                            | `e2e/react/camera-video.spec.ts`                    |
| Камера, «Доступ»                                                                             | `cards/vms.camera/access/`                                              | `e2e/react/camera-video.spec.ts`                    |
| Камера, «Просмотр»: живое, архив, шкала, календарь, клавиши, размер                          | `core/video/`, `cards/vms.camera/view/`                                 | `e2e/react/camera-view.spec.ts`                     |
| Камера, «Просмотр»: события, закладки, удержания, реле, разговор                             | `cards/vms.camera/view/`                                                | `e2e/react/camera-view.spec.ts` (кроме разговора)   |
| Камера, «Просмотр»: категории закладки, предел длины, конфиденциальная закладка              | `cards/vms.camera/view/NewMark.tsx`, `CategoryPick.tsx`                 | `e2e/react/bookmarks.spec.ts`                       |
| Камера, «Просмотр»: «Экспорт…», «Кадр», «Область»                                            | `cards/vms.camera/view/useExport.tsx`                                   | `e2e/react/camera-links.spec.ts`                    |
| Камера, «Просмотр»: поворот камеры на кадре                                                  | `cards/vms.camera/ptz/PtzOverlay.tsx`                                   | `e2e/react/{camera-ptz,camera-links}.spec.ts`       |
| Камера, «Архив»: хранилища, режимы, встроенное хранилище, правила, обход, скан               | `cards/vms.camera/rec/`                                                 | `e2e/react/camera-rec.spec.ts`                      |
| Камера, «Архив»: «Сервер записи» и копии                                                     | `cards/vms.camera/rec/RecordingTarget.tsx`, `Copies.tsx`                | `acceptance`, А-25                                  |
| Камера, «Архив»: «Новое расписание…» и «Создать правило» с мастером                          | `cards/vms.camera/rec/RecordWhen.tsx`, `RecordingRules.tsx`             | `e2e/react/camera-links.spec.ts`                    |
| Камера, «Применить к другим…»                                                                | `cards/vms.camera/copy/`                                                | `e2e/react/camera-copy.spec.ts`                     |
| Камера: правила автоматизации, «Добавить к правилу»                                          | `form/rules/`                                                           | `e2e/react/camera-links.spec.ts`                    |
| Новое расписание записи в окне: камера, таблицы хранилища и сервера                          | `sections/rules/schedule/cardParts.tsx` через `core/scheduleParts.ts`   | `camera-links`, `acceptance`                        |
| «Применить к другим…» у остальных устройств: отбор по модели, серверу и домену, как в старой | `tree/copy/`                                                            | `e2e/react/camera-copy.spec.ts`                     |
| Автоматизация: список правил, поиск, фильтры, отметка                                        | `sections/rules/RulesAside.tsx`                                         | `e2e/react/rules.spec.ts`                           |
| Автоматизация, «Обзор»                                                                       | `sections/rules/Overview.tsx`                                           | `e2e/react/rules.spec.ts`                           |
| Правило: настройка, план, уход с несохранённым, порядок                                      | `sections/rules/RulePage.tsx`, `editor/`                                | `e2e/react/rules.spec.ts`                           |
| Правило: письмо, push, SMS, экспорт, звук; переменные в текстах                              | `sections/rules/editor/StepParams.tsx`, `TemplateField.tsx`             | `e2e/react/rule-messages.spec.ts`                   |
| Правило: запуск через интервал, ожидание, конец звука, «Выполнить не позже»                  | `sections/rules/editor/RunAtCard.tsx`, `WaitEvents.tsx`                 | `e2e/react/rule-timing.spec.ts`; `acceptance`, А-18 |
| Правило: поля действий — без срока, обход, архив камеры, карта, программа, микрофон          | `sections/rules/editor/StepParams.tsx`, `check/actions.ts`              | `e2e/react/rule-action-fields.spec.ts`              |
| Автоматизация: скрипты сервера — список, карточка, создание, загрузка из файла, удаление     | `sections/rules/scripts/`, `ui/CodeEditor.tsx`                          | `e2e/react/scripts.spec.ts`                         |
| Правило: «Запустить скрипт» и подсказка о нём у «Запустить программу на сервере»             | `sections/rules/scripts/ScriptField.tsx`, `ScriptInstead.tsx`           | `e2e/react/scripts.spec.ts`                         |
| Скрипт в плане — изменённые строки текста                                                    | `cards/vms.script/textLines.ts`                                         | `textLines.test.ts`, `e2e/react/scripts.spec.ts`    |
| Правило: запуски, повтор отказов, общие сведения, история и возврат версии                   | `sections/rules/FiresTab.tsx`, `PassportTab.tsx`, `HistoryTab.tsx`      | `e2e/react/rules.spec.ts`                           |
| Правило: создание, шаблоны, копирование                                                      | `sections/rules/NewRulePage.tsx`, `problem.ts`, `autoName.ts`           | `e2e/react/rules.spec.ts`                           |
| Правило: состояние, приглушение, удаление с отсчётом, запуск, пробный запуск                 | `sections/rules/dialogs/`                                               | `e2e/react/rules.spec.ts`                           |
| «Проверка правил»                                                                            | `sections/rules/dialogs/CheckDialog.tsx`                                | `e2e/react/rules-view.spec.ts`                      |
| Расписания и особые дни                                                                      | `sections/rules/schedule/`                                              | `e2e/react/rules.spec.ts`                           |
| Режимы и кнопка режима в шапке                                                               | `sections/rules/modes/`                                                 | `e2e/react/rules.spec.ts`                           |
| «Между камерами»                                                                             | `sections/rules/BetweenPage.tsx`, `ScenarioCamera.tsx`                  | `e2e/react/rules.spec.ts`                           |
| Вопросы операторам и звук эскалаций в шапке                                                  | `sections/rules/prompts/`                                               | `e2e/react/rules.spec.ts`                           |
| Правило: «Запускать вручную могут»                                                           | `sections/rules/Runners.tsx`                                            | `e2e/react/acs-rules.spec.ts`                       |
| Правило: состав выбранной области                                                            | `sections/rules/editor/ContentsDialog.tsx`                              | `e2e/react/rules-view.spec.ts`                      |
| Правило: правка расписания в окне поверх правила                                             | `sections/rules/schedule/ScheduleDialog.tsx`                            | `e2e/react/foreign-edits.spec.ts`                   |
| «Проверка правил»: петли через реле, недоступные устройства в области                        | `sections/rules/audit.ts`                                               | `e2e/react/rules-view.spec.ts`                      |
| Запуск: проверка условий в окне до запуска                                                   | `sections/rules/dialogs/useTrial.ts`                                    | `e2e/react/rules-view.spec.ts`                      |
| Пробный запуск: событие по тексту журнала                                                    | нет: в старой заглушка, журнал из придуманных строк                     |                                                     |
| Сервер, «Общие»: версии, лицензия, журнал                                                    | `cards/vms.server/GenTab.tsx`, `Versions.tsx`, `Logs.tsx`               | `e2e/react/server.spec.ts`                          |
| Сервер, «Общие»: плитка «Ошибки 0»                                                           | нет: в старой заглушка                                                  |                                                     |
| Сервер и домен, «Устройства»: столбцы, группировка, ширина, отбор, CSV                       | `tree/contents/DeviceTable.tsx`                                         | `e2e/react/tables.spec.ts`                          |
| Сервер, «Службы»: самодиагностика, список служб                                              | `cards/vms.server/ServicesTab.tsx`                                      | `e2e/react/server.spec.ts`                          |
| Сервер, «Службы»: мастер «Добавить службу»                                                   | `form/service/AddService.tsx`                                           | `e2e/react/{add,object-wizard}.spec.ts`             |
| Сервер, «Плагины»: список, причина, включение, «Добавить плагин»                             | `cards/vms.server/PluginsTab.tsx`, `usePlugins.ts`                      | `e2e/react/plugins.spec.ts`                         |
| Плагин: причина, ссылка на поле, что остановится; объект под плагином                        | `form/plugin/`, `cards/plugin/`                                         | `health.test.ts`, `e2e/react/plugins.spec.ts`       |
| Дерево: метка плагина, который не работает                                                   | `tree/TreeRow.tsx`                                                      | `e2e/react/plugins.spec.ts`                         |
| Сервер, «Хранилище и запись»: список хранилищ                                                | `cards/vms.server/StorageTab.tsx`                                       | `e2e/goals/camera-storages.spec.ts`                 |
| Сервер, «Хранилище и запись»: «Запись камер сервера», «Создать хранилище»                    | `cards/vms.server/StorageTab.tsx`, `form/storage/`                      | `e2e/react/storage.spec.ts`                         |
| Сервер, «Сеть»                                                                               | `cards/vms.server/NetworkTab.tsx`                                       | `e2e/react/server.spec.ts`                          |
| Сервер, «Веб, RTSP, ONVIF»                                                                   | `cards/vms.server/web/`                                                 | `e2e/react/server.spec.ts`                          |
| Сервер, «Веб»: окно выбора файла на сервере                                                  | нет: и в старой путь вводят руками                                      |                                                     |
| Сервер, домен: «Топология»                                                                   | `tree/topology/`                                                        | `e2e/react/server.spec.ts`                          |
| Сервер: предупреждения в плане о перезапуске                                                 | `cards/vms.server/PlanNote.tsx`                                         | `e2e/react/server.spec.ts`                          |
| Нераспределённый сервер, приём в домен                                                       | `cards/vms.server/ServerCard.tsx`, `tree/servers/`                      | `e2e/react/server.spec.ts`                          |
| Исключение сервера из домена                                                                 | `tree/servers/ExcludeDialog.tsx`                                        | `e2e/react/server.spec.ts`                          |
| Домен: «Общие», «Серверы», «Лицензии»                                                        | `cards/core.domain/`                                                    | `e2e/react/domain.spec.ts`                          |
| Домен: удаление, новый домен                                                                 | `tree/DomainDeleteDialog.tsx`, `cards/core.domain/useAddDomain.ts`      | `e2e/react/domain.spec.ts`                          |
| Нераспределённые серверы домена (группа дерева)                                              | `shell/GroupPage.tsx`, `tree/servers/Unallocated.tsx`                   | `e2e/react/domain.spec.ts`                          |
| Мастер «Добавить устройства»: в сети, по адресу, из файла, уже в системе                     | `form/add/`                                                             | `e2e/react/add.spec.ts`                             |
| План добавления: ошибки, «Задать для отмеченных», «Повторить неудачные», «В плане: N»        | `form/add/PlanStep.tsx`, `shell/PlanCount.tsx`                          | `e2e/react/add.spec.ts`                             |
| Домен: добавление серверов мастером, поиск по адресу                                         | `tree/servers/AddServers.tsx`                                           | `e2e/react/add.spec.ts`                             |
| «Добавить другое»: служба, хранилище, плагин, единица СКУД, объект                           | `tree/AddButton.tsx`, `form/AddDialog.tsx`                              | `e2e/react/add.spec.ts`                             |
| Узел «Найденные» по ссылке `#node=found:…`                                                   | нет: найденное — в мастере и на вкладке домена «Устройства»             |                                                     |
| Мастер серверов: сколько мест осталось в лицензии                                            | `tree/servers/useSeats.ts`                                              | `e2e/react/domain.spec.ts`                          |
| Папка: содержимое, фильтры, новая папка, перенос, CSV                                        | `cards/core.folder/`, `tree/contents/`                                  | `e2e/react/folder.spec.ts`                          |
| Папка: «также в: …», ширина столбцов, «Изменить параметры…»                                  | `tree/contents/ObjectRow.tsx`, `HeadCell.tsx`, `SelectedBar.tsx`        | `e2e/react/tables.spec.ts`                          |
| Права: роли, функции, права по умолчанию                                                     | `sections/access/RolePage.tsx`, `RoleFunctions.tsx`, `RoleDefaults.tsx` | `e2e/react/access.spec.ts`                          |
| Права: роль и папка, матрица прав на папки                                                   | `sections/access/Matrix.tsx`, `FolderPage.tsx`                          | `e2e/react/access.spec.ts`                          |
| Права: исключения роли                                                                       | `sections/access/RoleExceptions.tsx`                                    | `e2e/react/{role-objects,access}.spec.ts`           |
| Права: мастер «Новая роль»                                                                   | `sections/access/RoleWizard.tsx`                                        | `e2e/react/access.spec.ts`                          |
| Права: сравнение ролей                                                                       | `sections/access/ComparePage.tsx`                                       | `e2e/react/access.spec.ts`                          |
| Права: назначения роли                                                                       | `sections/access/Members.tsx`                                           | `e2e/react/access.spec.ts`                          |
| Права: пользователи, действия над выбранными                                                 | `sections/access/UsersPage.tsx`, `UsersBar.tsx`, `UserPage.tsx`         | `e2e/react/access.spec.ts`                          |
| Права: новый пользователь, пароль                                                            | `sections/access/UserWizard.tsx`, `Password.tsx`                        | `e2e/react/access.spec.ts`                          |
| Права: импорт и экспорт CSV                                                                  | `sections/access/ImportWizard.tsx`, `csv.ts`                            | `e2e/react/access.spec.ts`                          |
| Права: итоговый доступ                                                                       | `sections/access/EffectiveAccess.tsx`                                   | `e2e/react/access.spec.ts`                          |
| Права: группы пользователей                                                                  | `sections/access/GroupsPage.tsx`, `GroupPage.tsx`                       | `e2e/react/access.spec.ts`                          |
| Права: каталоги LDAP, подключение групп, синхронизация                                       | `sections/access/CatalogsPage.tsx`, `CatalogPage.tsx`                   | `e2e/react/access.spec.ts`                          |
| Права: ключи доступа                                                                         | `sections/access/KeysPage.tsx`, `UserKeys.tsx`                          | `e2e/react/access.spec.ts`                          |
| Права: «Проверка»                                                                            | `sections/access/CheckPage.tsx`                                         | `e2e/react/access.spec.ts`                          |
| Права: черновик, план, «Применить»                                                           | `sections/access/DraftBar.tsx`, `PlanDialog.tsx`                        | `e2e/react/access.spec.ts`                          |
| Права: смена пароля каталога (поля нет в контракте)                                          | нет                                                                     |                                                     |
| Права: мастер остаётся свёрнутым внизу экрана (введённое хранится)                           | `sections/access/Wizards.tsx`, `wizardStore.ts`                         | `e2e/react/access.spec.ts`                          |
| Права: правый щелчок по пустому месту дерева                                                 | `sections/access/TreeMenu.tsx`                                          | `e2e/react/rightclick.spec.ts`                      |
| Детектор: окно, зоны, линии и области на кадре, свойства по виду                             | `cards/vms.detector/`, `form/detectors/`                                | `e2e/react/detector.spec.ts`                        |
| Поддетекторы: список, свойства, создание и удаление                                          | `cards/vms.detector/SubTab.tsx`                                         | `e2e/react/detector.spec.ts`                        |
| Мастер добавления детекторов: на одну и на много камер                                       | `form/detectors/wizard/`                                                | `e2e/react/detector-wizard.spec.ts`                 |
| Мастер: подробный редактор правила                                                           | `sections/rules/WizardRule.tsx`                                         | `e2e/react/detector-wizard.spec.ts`                 |
| Детектор: живое видео под зонами                                                             | `form/frame/LiveVideo.tsx`                                              | `e2e/react/detector-frame.spec.ts`                  |
| Детектор: сработки до и после, лента, треки                                                  | нет (сцена старой консоли — заглушка)                                   |                                                     |
| Детектор: рамки размера тянут мышью на кадре                                                 | `form/detectors/useSizeBoxes.ts`                                        | `e2e/react/detector-frame.spec.ts`                  |
| Детектор: ломаная линия, название, передняя сторона и пересечение границы зоны               | `form/detectors/ZoneForm.tsx`, `zoneMarks.tsx`                          | `e2e/react/detector-figures.spec.ts`                |
| Детектор: рейки, размер человека, сектора счётчика людей, шкала уровня воды                  | `form/detectors/marks.ts`, `MarkSections.tsx`, `RodSection.tsx`         | `e2e/react/detector-figures.spec.ts`                |
| Срез «Детекторы»: таблица, отбор, поддетекторы                                               | `tree/detectors/`                                                       | `e2e/react/tables.spec.ts`                          |
| Выборка детекторов: «Нарисовать зоны»                                                        | `tree/bulk/ZonesButton.tsx`                                             | `e2e/react/detector-frame.spec.ts`                  |
| Выборка: галочки дерева и таблиц, карточка, «Применить к», план, отчёт, «Ещё», CSV           | `tree/bulk/`, `tree/useTreeMarks.ts`                                    | `e2e/react/bulk.spec.ts`                            |
| План, ход операции в шапке, отчёт, «Повторить», «Отменить»                                   | `shell/PlanDialog.tsx`, `shell/queue/`, `form/useJob.ts`                | `e2e/react/form.spec.ts`, `acceptance.spec.ts`      |
| Отчёт: общий итог, «Вернуть выполненное», «Узнать итог», отказ удаления                      | `shell/queue/`, `form/useGiveBack.ts`, `core/ops/giveBack.ts`           | `e2e/react/return-done.spec.ts`                     |
| Отсчёт удаления: уведомление, строка дерева, карточка только для чтения                      | `shell/DeleteToasts.tsx`, `shell/DeleteNote.tsx`                        | `e2e/react/menu.spec.ts`                            |
| Дерево: перенос объектов и папок мышью, «Отменить»                                           | `tree/drag/`, `ui/dragStep.ts`                                          | `e2e/react/tree-drag.spec.ts`                       |
| Дерево: папка ждёт в плане — новое место, «Удалить папку пока нельзя»                        | `tree/folderMoves.ts`, `tree/movedUnits.ts`                             | `e2e/react/folder-plan.spec.ts`                     |
| Дерево: путь к открытому объекту во всех папках, метки строк                                 | `tree/useReveal.ts`, `tree/TreeRow.tsx`                                 | `e2e/react/tree.spec.ts`                            |
| Видеокарта сервера: строка дерева и страница                                                 | `tree/gpu.ts`, `shell/GpuPage.tsx`                                      | `e2e/react/gpu.spec.ts`                             |
| Календари и расписания — в часовом поясе системы                                             | `core/zone.ts`                                                          | `core/zone.test.ts`                                 |
| Журнал: условия над списком, поиск в шапке, страницы, подробности события, `#log=ev:…`       | `sections/journal/`                                                     | `e2e/react/journal.spec.ts`                         |
| Журнал: отбор по серверу и домену, свой период, остановка чтения                             | `sections/journal/ServerFacet.tsx`, `Period.tsx`, `StopReading.tsx`     | `e2e/react/journal.spec.ts`                         |
| Журнал: окно «Экспорт журнала» — CSV и TXT, имя, несколько файлов                            | `sections/journal/ExportDialog.tsx`, `csv.ts`                           | `e2e/goals/journal-server-file.spec.ts`             |
| Журнал: «Операции» (отменить, повторить)                                                     | `sections/journal/Operations.tsx`                                       | `e2e/react/journal.spec.ts`                         |
| Журнал: CSV без операции exportJournal (из страниц)                                          | `sections/journal/useCsv.ts`                                            | `e2e/react/journal.spec.ts`                         |
| Журнал: переход к самому правилу                                                             | `sections/journal/EventPanel.tsx`                                       | `e2e/react/journal.spec.ts`                         |
| Журнал: переход к самому пользователю                                                        | `sections/journal/EventPanel.tsx`                                       | `e2e/react/journal.spec.ts`                         |
| Опции: политика входа, опции доменов, разные значения, «Отменить», `#opt=…`                  | `sections/options/`                                                     | `e2e/react/options.spec.ts`                         |
| Опции: вовлечённость оператора в тревогу — схемы уровней, строка на домен                    | `sections/options/AlarmLevels.tsx`, `SettingRow.tsx`                    | `e2e/react/alarm-engagement.spec.ts`                |
| Опции: закладки домена — наибольшая длина и категории                                        | `sections/options/bookmarks/`                                           | `e2e/react/bookmarks.spec.ts`                       |
| Опции: поставщики карт домена                                                                | `sections/options/maps/`                                                | `e2e/react/maps.spec.ts`                            |
| Опции: подключение домена к облаку (AxxonNet), письма через облако                           | `sections/options/cloud/`, `form/cloud/`                                | `e2e/react/cloud.spec.ts`                           |
| Опции: шаблон PDF экспорта                                                                   | `sections/options/template/`                                            | `e2e/react/options.spec.ts`                         |
| Опции: лицензии — ключи, домены, лимиты, мастер, удаление                                    | `sections/options/licenses/`                                            | `e2e/react/options.spec.ts`                         |
| Опции: поиск опции в шапке                                                                   | `sections/options/index.ts`, `shell/GlobalSearch.tsx`                   | `e2e/react/options.spec.ts`                         |
| Опции: черновик мастера ключа                                                                | `sections/options/licenses/draft.ts`, `WizardHost.tsx`                  | `e2e/react/options.spec.ts`                         |
| Опции: «Обзор…» папки                                                                        | `form/files/AskServer.tsx`                                              | нет                                                 |
| Опции: формат даты, первый день недели, «Выход», «Звук»                                      | `sections/options/`, `core/workplace.ts`, `shell/useIdleExit.ts`        | нет                                                 |
| Опции: заглушки («Целостность системы», «Заменить ключ…»)                                    | нет (данных нет в контракте)                                            |                                                     |
| Экспорт: заказ (камеры, отрезки, качество, титры, пароль), проверка, печать                  | `form/export/`                                                          | `e2e/react/export.spec.ts`                          |
| Экспорт: список, ход, файлы, ещё раз, удалить, уведомление о готовом                         | `sections/export/`                                                      | `e2e/react/export.spec.ts`                          |
| Экспорт: «Повторить неудачные» с паролем и супервизором                                      | `sections/export/RetryButton.tsx`                                       | `e2e/react/export.spec.ts`                          |
| Экспорт из карточки камеры                                                                   | `cards/vms.camera/view/`                                                | `e2e/react/camera-links.spec.ts`                    |
| Экспорт: «Взять с таймлайна», «Все камеры папки»                                             | `form/export/timeline.ts`, `FolderCameras.tsx`                          | нет                                                 |
| Ассистент: панель, разговоры, история, файлы, голос                                          | `assistant/`                                                            | `e2e/react/assistant.spec.ts` (голос — нет)         |
| Ассистент: отбор в дереве, «Выбрать всё»                                                     | `assistant/useArrive.ts`, `tree/FoundBar.tsx`                           | `e2e/react/assistant.spec.ts`                       |
| Ассистент: план настройки                                                                    | `assistant/planSelection.ts` (группе), `planEdits.ts` (одному объекту)  | `e2e/react/assistant.spec.ts`                       |
| Ассистент: план правил                                                                       | `assistant/RulesEntry.tsx`, `sections/rules/RulePreview.tsx`            | `e2e/react/assistant.spec.ts`                       |
| Ассистент: план выгрузки                                                                     | `assistant/useArrive.ts`: раздел «Экспорт»                              | `e2e/react/assistant.spec.ts`                       |
| Ассистент: служба демо-страницы (`?assist=`)                                                 | `assistant/service.ts`, `world.ts`                                      | vitest (адрес службы)                               |
| Ассистент: показ учебных тем                                                                 | `sections/learn/LearnLinks.tsx`                                         | нет (ответ со ссылкой — только на настоящей службе) |
| Обучение: раздел, темы, главы, поиск, адрес `#learn=`                                        | `sections/learn/`                                                       | `e2e/react/learn.spec.ts`                           |
| Обучение: учебный режим `?demo`, полоса, выход, отказ показа                                 | `core/learn/`, `shell/LearnBar.tsx`, `LearnRefused.tsx`                 | `e2e/react/learn.spec.ts`                           |
| Обучение: показ и все темы                                                                   | `sections/learn/show/`, `topics/*.json`, `ui/show/`                     | `e2e/react/learn.spec.ts` (каждая глава)            |
| Обучение: «Сработки до и после» (`detectors.compare`)                                        | нет: экрана нет                                                         |                                                     |
| Обучение: калибровка Tag&Track (`tag-track.calib`)                                           | нет: экрана нет                                                         |                                                     |
| Обучение: `learn-catalog.json`                                                               | `tools/learn-catalog.ts`                                                | `tests/learn.test.ts`                               |
| Поиск в шапке: «Спросить ассистента»                                                         | `shell/GlobalSearch.tsx`                                                | `e2e/react/assistant.spec.ts`                       |
| Поиск в шапке: вкладки открытого объекта («Закладка»), сброс отбора при переходе             | `shell/openTabs.ts`, `searchObjects.ts`                                 | нет                                                 |
| Поиск в шапке сужает список «Прав» и «Автоматизации»                                         | `sections/access/Aside.tsx`, `sections/rules/RulesAside.tsx`            | `e2e/react/{access-lists,rules-view}.spec.ts`       |
| IP-сервер, «Подключение», «Каналы», «Архив», «Источники событий»                             | `cards/ipsrv/`                                                          | `e2e/react/small-cards.spec.ts`                     |
| IP-сервер, «Плата ввода-вывода»                                                              | `cards/ipsrv/BoardTab.tsx`                                              | `e2e/react/small-cards.spec.ts`                     |
| IP-сервер: замена устройства                                                                 | `cards/ipsrv/replacement.ts`, через план                                | `e2e/react/small-cards.spec.ts`                     |
| IP-сервер: «Настроить отмеченные»                                                            | `cards/ipsrv/VideoTable.tsx`                                            | `e2e/react/tables.spec.ts`                          |
| IP-сервер: раздел «Параметры»                                                                | `cards/ipsrv/GenTab.tsx`                                                | `e2e/goals/fields.spec.ts`                          |
| Канал ввода-вывода                                                                           | `cards/channel/`                                                        | `e2e/react/small-cards.spec.ts`                     |
| Микрофон, вход, выход                                                                        | `cards/periph/`                                                         | нет                                                 |
| Динамик: файлы, проверка                                                                     | `cards/vms.talk/`                                                       | `e2e/react/small-cards.spec.ts` (кроме проверки)    |
| Динамик: «Обзор…» файлов на сервере                                                          | нет: и в старой путь вводят руками                                      |                                                     |
| СКУД: контроллер, подобъекты, команды                                                        | `cards/vms.acs/`                                                        | `e2e/react/small-cards.spec.ts` (только открытие)   |
| Пульт: кнопки, подключение                                                                   | `cards/vms.input/`                                                      | `e2e/react/small-cards.spec.ts`                     |
| Касса: подключение, титры                                                                    | `cards/vms.pos/`                                                        | `e2e/react/small-cards.spec.ts` (высота текста)     |
| Касса: «Обзор…» файла парсера                                                                | `cards/vms.pos/ConnTab.tsx`                                             | `e2e/react/pos-source.spec.ts`                      |
| Почта, SMS, экспорт                                                                          | `cards/services/`                                                       | `e2e/goals/fields.spec.ts`                          |
| Зоны СКУД                                                                                    | форма по схеме                                                          | `e2e/goals/fields.spec.ts`                          |
| Плашка сбоя над карточкой                                                                    | `shell/StatusNotes.tsx`                                                 | `e2e/react/small-cards.spec.ts`                     |
| Хранилище: параметры, тома, копии удержанных записей, удаление с выбором файлов              | `cards/vms.archive/`, `tree/DeleteDialog.tsx`                           | `e2e/react/storage.spec.ts`                         |
| Хранилище, «Устройства»: камеры, режим, срок, выбор нескольких                               | `form/storage/cameras/`                                                 | `e2e/react/storage.spec.ts`                         |
| Хранилище, «Устройства»: поиск в сети, камеры без сервера, группы регистраторов, CSV         | `form/storage/cameras/`                                                 | `e2e/react/{homes,storage}.spec.ts`                 |
| Мастер «Новое хранилище»                                                                     | `form/storage/newArchive/`                                              | `e2e/react/storage.spec.ts`                         |
| Мастер «Новое хранилище»: автосохранение черновика                                           | `form/storage/newArchive/draft.ts`                                      | `e2e/react/storage.spec.ts`                         |
| Том: место, размер, состояние, формат, проверка подключения                                  | `cards/vms.volume/`                                                     | `e2e/react/storage.spec.ts`                         |
| Встроенное хранилище: репликация, правила, «Забрать период»                                  | `cards/vms.edge/`                                                       | `e2e/react/storage.spec.ts`                         |
| Встроенное хранилище: правило по шаблону с подставленными камерами                           | `cards/vms.edge/PullRules.tsx`, `sections/rules/templates.ts`           | `e2e/react/storage.spec.ts`                         |
| Срез «Хранилища»: таблицы хранилищ и встроенных хранилищ домена и сервера                    | `shell/storages/`                                                       | `e2e/react/storage.spec.ts`                         |

# Приёмка

Пункт `api/ACCEPTANCE.md` → сценарий `e2e/react/*.spec.ts` (без суффикса). «Частично» — чего сценарий не проверяет.

| Пункт                                          | Сценарий                                                                                                          |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| П-01                                           | `app/hardware` (старая и новая консоль)                                                                           |
| П-02, П-03                                     | `form`, `camera`; режим записи — `camera-rec`                                                                     |
| П-04                                           | `menu`: имя ждёт плана, а не пишется сразу                                                                        |
| П-05, П-06                                     | `acceptance`                                                                                                      |
| Д-01, Д-10                                     | `domain`                                                                                                          |
| Д-02                                           | нет: отвечает сервер, текст отказа общий                                                                          |
| Д-03                                           | `server`                                                                                                          |
| Д-04                                           | частично, `server`, `domain`: исключение одного, приём двух; «Отменить» нет                                       |
| Д-05                                           | `server`                                                                                                          |
| Д-06                                           | `add`, «серверы: поиск по адресу»                                                                                 |
| Д-07                                           | `folder`                                                                                                          |
| Д-08                                           | нет: отдельной команды нет, объекты убирают выборкой (`bulk`)                                                     |
| Д-09                                           | `menu`                                                                                                            |
| Х-01, Х-05, Х-09                               | `storage`                                                                                                         |
| Х-02, Х-07, Х-08                               | `acceptance`; новый том ждёт плана, как в старой                                                                  |
| Х-03                                           | частично, `storage`: правка тома без размера                                                                      |
| Х-04                                           | `acceptance`: вместо размера — «Только чтение»                                                                    |
| Х-06                                           | частично, `storage`: поиск записей на NAS                                                                         |
| М-01, М-02, М-03, М-04, М-05                   | `add`; узла «Найденные» в дереве нет (решение 35)                                                                 |
| М-06                                           | `detector-wizard`                                                                                                 |
| М-07                                           | частично: удаление любого объекта — `menu`, `bulk`                                                                |
| М-08                                           | `server`                                                                                                          |
| М-09, М-13                                     | `detector`; рамку размера мышью тянет `detector-frame`                                                            |
| М-10, М-11                                     | `detector`                                                                                                        |
| М-12                                           | `tables`                                                                                                          |
| Г-01, Г-03, Г-04                               | `bulk`                                                                                                            |
| Г-02                                           | `acceptance`                                                                                                      |
| А-01, А-02, А-03, А-04, А-07, А-09, А-21, А-24 | `rules`                                                                                                           |
| А-05                                           | частично, `rules`: состояние и приглушение одного правила                                                         |
| А-06, А-10, А-11                               | `acceptance`                                                                                                      |
| А-08                                           | `rules`, «вопрос оператору: запустить»                                                                            |
| А-12, А-13                                     | `rules`; чужие правки — `foreign-edits`                                                                           |
| А-14                                           | `acceptance`                                                                                                      |
| А-15                                           | `options`                                                                                                         |
| А-16                                           | `options`, `journal`                                                                                              |
| А-17                                           | `acceptance`, вместе с О-06                                                                                       |
| А-18, А-19, А-20                               | `acceptance`; `source: det` в контракте больше нет                                                                |
| А-22                                           | `acceptance`; в «Опциях» это «Обработка тревог»                                                                   |
| А-23, А-26, А-27, А-28                         | `assistant`                                                                                                       |
| А-25                                           | `acceptance`; отказ сервера не проверен                                                                           |
| Р-01, Р-02, Р-04, Р-09, Р-10, Р-11, Р-12, Р-13 | `access`                                                                                                          |
| Р-03, Р-08                                     | частично, `access`: отказ сервера оставляет черновик                                                              |
| Р-05                                           | `acceptance`                                                                                                      |
| Р-06                                           | `access`; «изменений нет» не пишем (решение 26)                                                                   |
| Р-07                                           | `access`, «самоблокировка»                                                                                        |
| Р-14                                           | `acceptance`                                                                                                      |
| Р-15                                           | `camera-rec` — сам скан; камера без скана не проверена                                                            |
| О-01                                           | частично, `tree`, `kept`: переход раскрывает строку; вид моргания не проверяем                                    |
| О-02                                           | `menu`, `bulk`, `access`, `rules`                                                                                 |
| О-03                                           | `acceptance`, `add`                                                                                               |
| О-04                                           | `tree`, `foreign-edits`, `access`                                                                                 |
| О-05                                           | нет: внешний вид смотрит человек                                                                                  |
| О-06                                           | `acceptance`                                                                                                      |
| Устройства: 2                                  | частично, `small-cards`                                                                                           |
| Устройства: 1, 3, 4, 5, 6, 7, 8                | `small-cards`, `camera-video`, `detector`, `camera-ptz`, `access`, `journal`: основной путь, отказы сервера — нет |
| Дерево и поиск по запросу                      | `tree`, `search`, `detector-wizard` (большая система); число запросов — `perf/`                                   |
| Домен шире кластера: 1, 2                      | `server`                                                                                                          |
| Домен шире кластера: 3, 4                      | нет: учебный сервер отказ кластера по запросу не даёт                                                             |
| Откат и повтор                                 | `journal`; занятый объект — `acceptance`                                                                          |
| Виды хранилищ и том                            | частично, `storage`, `camera-rec`: карта сервера и уменьшение тома — нет                                          |
| Поиск и путь ведут к строке дерева             | `search`, `tree`, `small-cards`                                                                                   |
| Репликация и резерв                            | нет; второе хранилище камеры — `camera-rec`                                                                       |
| Встроенное хранилище                           | `storage`: 1, 2, 6; остальное — нет                                                                               |
| Веб-сервер и RTSP-сервер                       | `server`                                                                                                          |
| ONVIF-сервер                                   | нет: порт и флажок в приёмке — заглушка страницы                                                                  |
| Настройки записи                               | `camera-rec`, `camera-links`                                                                                      |
| Обход и скан архива                            | `camera-rec`                                                                                                      |
| Просмотр в карточке камеры                     | `camera-view`, `camera-links`                                                                                     |
| Незнакомый вид, система без VMS                | `acceptance`, `plugin-page`                                                                                       |

# Цели

Цель пользователя из `api/ACCEPTANCE.md`, «Цели пользователя» → сценарий `e2e/goals/*.spec.ts` (без суффикса). Новый сценарий цели — новая строка здесь и пункт там же; следит `tests/goals.test.ts`.

| Цель                                            | Сценарий              |
| ----------------------------------------------- | --------------------- |
| ЦП-01                                           | `camera-motion`       |
| ЦП-02                                           | `camera-by-rule`      |
| ЦП-03                                           | `camera-storages`     |
| ЦП-04, ЦП-05, ЦП-06                             | `storage-care`        |
| ЦП-07                                           | `volume-file`         |
| ЦП-08, ЦП-09                                    | `detector-list`       |
| ЦП-10, ЦП-11                                    | `place-analytics`     |
| ЦП-12                                           | `stopped-object`      |
| ЦП-13, ЦП-14                                    | `detector-load`       |
| ЦП-15, ЦП-16                                    | `rule-scheme`         |
| ЦП-17, ЦП-18                                    | `acs-relay`           |
| ЦП-19                                           | `folder-nested`       |
| ЦП-20                                           | `user-copy`           |
| ЦП-21                                           | `journal-server-file` |
| ЦП-32, ЦП-33                                    | `cloud-bind`          |
| ЦП-34                                           | `server-certificate`  |
| ЦП-35, ЦП-36, ЦП-37, ЦП-38                      | `rule-messages`       |
| ЦП-39, ЦП-40                                    | `tree-drag`           |
| ЦП-41                                           | `give-back`           |
| ЦП-42, ЦП-43                                    | `script`              |
| ЦП-44                                           | `plugin-switch`       |
| ЦП-45                                           | `folder-remove`       |
| ЦП-46, ЦП-47, ЦП-48, ЦП-49                      | `rule-timing`         |
| ЦП-50, ЦП-51, ЦП-52, ЦП-53, ЦП-54, ЦП-55, ЦП-56 | `rule-action-fields`  |
| ЦП-57, ЦП-58                                    | `alarm-engagement`    |
| ЦП-59                                           | `bookmarks`           |
| ЦП-22                                           | `rename-enable`       |
| ЦП-23                                           | `create-delete`       |
| ЦП-24                                           | `fields`              |
| ЦП-25                                           | `camera-params`       |
| ЦП-26                                           | `detector-fields`     |
| ЦП-27                                           | `rule-actions`        |
| ЦП-28                                           | `options`             |
| ЦП-29                                           | `map-providers`       |
| ЦП-30                                           | `export-order`        |
| ЦП-31                                           | `export-template`     |

# Сквозные проверки

| Что                                                                                 | Где                                                                     |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Скорость на large и xl, число запросов                                              | `pnpm perf` (`CONSOLEM_FIXTURE=xl`, `CONSOLEM_REQUESTS=1`)              |
| Имена для чтения с экрана, ошибки браузера, сырые ключи, английский и справа налево | `walk`                                                                  |
| Фокус в окне и мастере                                                              | `walk`                                                                  |
| Строгая CSP                                                                         | все сценарии: политику ставит сборка e2e; сборка для консоли — `builds` |
| Ссылки и настройки старой консоли, черновик после перезагрузки                      | `kept`                                                                  |
| MANIFEST.json, отказ загрузки модулей                                               | `builds`                                                                |
