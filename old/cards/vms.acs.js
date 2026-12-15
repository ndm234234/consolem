// ── Карточка СКУД (vms.acs/1) ──
// Один профиль — четыре ручных экрана (cardRegister со screen-массивом): контроллер «acfa» — вкладки «Подключение»
// и «Подобъекты» (списки подобъектов по видам, кнопка добавления), вложенный контроллер; датчик, замок и шлейф —
// карточка единицы (unitCardHtml, общее ядра: её зовёт и реле-подобъект). Таблица СКУД (acfaTableHtml) и сервер
// объекта (acfaServerOn) — в ядре. Из ядра карточка берёт только имена tools/cards_api.json (долг —
// tools/cards.allow.json); ядро обращается к ней только через cardRegister в конце файла. Без этого файла объекты СКУД
// показывает форма по схеме.
// ── Карточка СКУД: Единицы СКУД ──
function unitAddBtn(){return WIZ.acfa?`<button class="btn s btn-icon" aria-label="${i18n("Добавить единицу")}" data-tip="${i18n("Добавить единицу")}" ${onEv("click",["openW","unit"])}>${lu("plus")}</button>`:""}
// ── Карточка СКУД (vms.acs/1): вкладки и тело вкладок ──
// Вкладки СКУД: у контроллера — «Подключение» и «Подобъекты», у датчика, замка и шлейфа — «Основные»
function acsTabs(n){return n.type==="acfa"?[["gen","Подключение"],["kids","Подобъекты"]]:[["gen","Основные"]]}
// Тело вкладок СКУД в formBase (ключ base): подобъект — карточка единицы (unitCardHtml); контроллер — «Подобъекты», вложенный контроллер, «Подключение»
function acsFormBase(n){
  if(n.type!=="acfa")return unitCardHtml(n);
  const nested=!!find(n.id)?.p;
  // Виды подобъектов — из описания вида: контроллер, датчик, замок, шлейф, зона, группа зон. Вид без своей подписи в LB (зона,
  // группа зон) называет множественное число вида из /kinds
  if(tab==="kids"){const types=[...new Set(["acfa","acfa_sensor","acfa_lock","acfa_fence",...(KINDS.get(nodeKind(n))?.children||[]).filter(k=>k!=="relay").map(screenType)])];
    const kidsTitle=tp=>tp==="acfa"?"Контроллеры":HAND_SCREENS.has(tp)?LB[tp]:textOf(KINDS.get(tp)?.labelPlural||KINDS.get(tp)?.label||tp);
    return types.map(tp=>childListCard(n,{key:tp,title:kidsTitle(tp),filter:d=>d.type===tp,empty:"Подобъектов этого типа нет",head:tp==="acfa"?unitAddBtn():""})).join("")+
      `<p class="sub">ACFA-устройства (пожарная защита, СКУД): датчики, замки, шлейфы и другие подобъекты с собственной иерархией.</p>`}
  if(nested)return card("Контроллер",`${bdg(n)}${enabledToggleHtml(n)}<div class="g" style="margin-top:10px">${fld("Имя",n.name)}${pfw(n,"path",fld("Адрес",n.path||""))}</div>
    <p class="sub">${i18n("Контроллер работает через родительское устройство. У контроллера нет своего подключения.")}</p>`);
  // Пробел A37: сервер корневого объекта СКУД — только чтение (x-immutable): его выбирают при добавлении
  const acfaSv=acfaServerOn()?(n.srvId?serverById(n.srvId):null):undefined;
  return card("Подключение",`${bdg(n)}${enabledToggleHtml(n)}<div class="g" style="margin-top:10px">${fld("Имя",n.name)}${pfw(n,"vendor",fld("Производитель",n.vendor))}${pfw(n,"model",fld("Модель",n.model))}${pfw(n,"ip",fld("IP",n.ip))}${fldRo("MAC",n.mac||"—")}${acfaSv===undefined?"":pfw(n,"serverId",fldRo("Сервер",acfaSv?locName(acfaSv):"—").replace("<div>",`<div data-tip="${i18n("Сервер выбирают, когда добавляют объект. Потом сервер изменить нельзя.")}">`))}</div>${acfaSv===null?`<p class="sub" data-acfa-nosrv>${i18n("У объекта нет сервера. Сервер выбирают, когда добавляют объект. Потом сервер изменить нельзя.")}</p>`:""}`)+deviceFoldersCardHtml(n)
}
// ── Регистрация карточки (cardRegister, js/data-kinds.js) ──
cardRegister("vms.acs/1",{screen:["acfa","acfa_sensor","acfa_lock","acfa_fence"],tabs:acsTabs,base:acsFormBase});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {i18n,LB,locName,lu,onEv,tab,WIZ} from "../js/boot.js";
import {cardRegister,HAND_SCREENS,KINDS,nodeKind,screenType,textOf} from "../js/data-kinds.js";
import {pfw} from "../js/schema-forms.js";
import {find,serverById} from "../js/automation-server.js";
import {enabledToggleHtml} from "../js/net-poll.js";
import {fld,fldRo} from "../js/tree.js";
import {bdg,card} from "../js/export-template.js";
import {childListCard} from "../js/tables.js";
import {deviceFoldersCardHtml} from "../js/devices.js";
import {unitCardHtml} from "../js/server-props.js";
import {acfaServerOn} from "../js/device-plan.js";
export {acsFormBase,acsTabs,unitAddBtn};
