// ── Карточка периферии (mic, sensor, relay) ──
// Ручные экраны «mic», «sensor» и «relay» (профиля нет): три регистрации одной карточки (Р7). Тело вкладки «Основные» —
// общая карточка «Устройство»: имя, тип, номер, вид микрофона, параметры устройства, перенос к другой камере, «Тест»
// выхода; реле-подобъект СКУД — карточка единицы. Вид микрофона (micTypeFieldHtml — его зовёт и карточка камеры), «Тест»
// выхода (relayTestHtml — проверка периферии), перенос (mvFieldHtml) и карточка единицы (unitCardHtml) — в ядре. Из ядра
// карточка берёт только имена tools/cards_api.json (долг — tools/cards.allow.json); ядро обращается к ней только через
// cardRegister в конце файла. Без этого файла микрофон, датчик и реле показывает форма по схеме.
// ── Карточка периферии (mic, sensor, relay): тело вкладки ──
// Тело вкладки «Основные» микрофона, датчика и реле в formBase (ключ base): реле-подобъект СКУД — карточка единицы,
// иначе общая карточка «Устройство» — имя, тип, номер, вид микрофона, параметры устройства, перенос, «Тест» выхода
function periphFormBase(n){
  if(handOf(n,"relay")&&isUnitNode(n))return unitCardHtml(n);
  return card("Устройство",`${bdg(n)}${enabledToggleHtml(n)}<div class="g" style="margin-top:10px">${devFld(n,"Имя","name",n.name)}${fldRo("Тип",i18n(LB[n.type]||n.type))}${devFld(n,"Номер","channel",n.ch??"—")}${handOf(n,"mic")?micTypeFieldHtml(n):""}</div>${devParamsHtml(n)}${mvFieldHtml(n)}${relayTestHtml(n)}`)
}
// ── Регистрация карточки (cardRegister, js/data-kinds.js) ──
cardRegister("mic",{screen:"mic",base:periphFormBase});cardRegister("sensor",{screen:"sensor",base:periphFormBase});cardRegister("relay",{screen:"relay",base:periphFormBase});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {i18n,LB} from "../js/boot.js";
import {cardRegister,devFld,handOf,isUnitNode} from "../js/data-kinds.js";
import {enabledToggleHtml} from "../js/net-poll.js";
import {fldRo} from "../js/tree.js";
import {bdg,card} from "../js/export-template.js";
import {micTypeFieldHtml} from "../js/devices.js";
import {mvFieldHtml,relayTestHtml} from "../js/video.js";
import {unitCardHtml} from "../js/server-props.js";
import {devParamsHtml} from "../js/queue.js";
export {periphFormBase};
