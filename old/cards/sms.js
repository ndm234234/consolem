// ── Карточка SMS-шлюза (sms) ──
// Ручной экран «sms» (профиля нет): вкладка «Шлюз» — имя и адрес шлюза. Из ядра карточка берёт только имена
// tools/cards_api.json; ядро обращается к ней только через cardRegister в конце файла. Без этого файла шлюз показывает
// форма по схеме.
// ── Карточка SMS-шлюза (sms): вкладки и тело вкладок ──
// Вкладки SMS-шлюза: «Шлюз»
function smsTabs(n){return[["gen","Шлюз"]];}
// Тело вкладки SMS-шлюза в formBase (ключ base)
function smsFormBase(n){
  return card("SMS-шлюз",`${bdg(n)}${enabledToggleHtml(n)}<div class="g" style="margin-top:10px">${fld("Имя",n.name)}${fld("Шлюз / API",n.gateway)}</div>
  <p class="sub">Системный объект сервера. Вызывается из правил автоматизации для SMS-оповещений.</p>`);
}
// ── Регистрация карточки (cardRegister, js/data-kinds.js) ──
cardRegister("sms",{screen:"sms",tabs:smsTabs,base:smsFormBase});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {cardRegister} from "../js/data-kinds.js";
import {enabledToggleHtml} from "../js/net-poll.js";
import {fld} from "../js/tree.js";
import {bdg,card} from "../js/export-template.js";
export {smsFormBase,smsTabs};
