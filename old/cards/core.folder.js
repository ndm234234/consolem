// ── Карточка папки (core.folder/1) ──
// Ручной экран «folder»: одно окно содержимого папки, как в Проводнике, без вкладок. Тонкая карточка: содержимое
// папки (folderCardHtml — его зовёт и карточка домена), «Без папки» и таблица СКУД в папке (срез «ОПС/СКД») — в ядре.
// Из ядра карточка берёт только имена tools/cards_api.json (долг — tools/cards.allow.json); ядро обращается к ней только
// через cardRegister в конце файла. Без этого файла папку показывает форма по схеме.
// ── Карточка папки (core.folder/1): вкладки и тело вкладок ──
// У папки одно окно содержимого, как в Проводнике: вложенные — переключателем, а добавление — отдельным шагом
function flTabs(n){return[]}
// Тело карточки папки в formBase (ключ base): содержимое папки (folderCardHtml — его зовёт и карточка домена)
function flFormBase(n){return folderCardHtml(n)}
// ── Регистрация карточки (cardRegister, js/data-kinds.js) ──
cardRegister("core.folder/1",{screen:"folder",tabs:flTabs,base:flFormBase});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {cardRegister} from "../js/data-kinds.js";
import {folderCardHtml} from "../js/folders.js";
export {flFormBase,flTabs};
