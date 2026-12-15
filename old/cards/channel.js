// ── Карточка канала ввода-вывода (channel) ──
// Ручной экран «channel» (профиля нет): вкладки канала и тело вкладок — «Основные» (переключатель канала, имя, номер)
// и «Дочерние» (датчики и реле канала); дочерние узлы канала карточка дочитывает сама (ioKidsEnsure). Каскад включения
// канала, опрос дочерних (ioKidsReady, ioKidsBusy, ioKidsFail) и заметки плана — в ядре. Из ядра карточка берёт только
// имена tools/cards_api.json (долг — tools/cards.allow.json); ядро обращается к ней только через cardRegister в конце
// файла. Без этого файла канал показывает форма по схеме.
// ── Карточка канала ввода-вывода: Канал: каскад включения (F68) ──
// Одно чтение на канал. Не удалось — канал в ioKidsFail до смены выбранного объекта: карточка не читает снова сама
function ioKidsEnsure(ch){
  if(ioKidsReady(ch)||ioKidsFail.has(ch.id))return Promise.resolve();
  if(ioKidsBusy.has(ch.id))return ioKidsBusy.get(ch.id);
  const id=ch.id,br=ch._more&&!(ch.devices||[]).length?treeLoad(treeLayout(),id):Promise.resolve();
  const pr=br.then(()=>{const n=find(id)?.n;return Promise.all((n?.devices||[]).filter(k=>k._row&&typeIn(k,["sensor","relay"])).map(k=>hwFull(k.id)))})
    .then(()=>{const n=find(id)?.n;if(!n||!ioKidsReady(n))throw new Error("kids")})
    .catch(()=>{ioKidsFail.add(id)})
    .finally(()=>ioKidsBusy.delete(id));
  ioKidsBusy.set(id,pr);return pr;
}
// Переключатель канала: пока входы и выходы не прочитаны, он занят; не прочитаны — неактивен с причиной.
// Так снимок «до» карточки уже держит детей, и каскад не превращает их в новые объекты плана
function ioChSwitchHtml(n){
  const h=enabledToggleHtml(n);if(!h)return"";
  const hint=t=>`<p class="sub" data-io-cascade-hint>${i18n(t)}</p>`;
  if(ioKidsReady(n))return h+hint("Канал включает и выключает свои входы и выходы.");
  const fail=ioKidsFail.has(n.id),on=n.enabled!==false;
  const why=fail?"Консоль не прочитала входы и выходы канала. Выбрать канал снова.":"Консоль читает входы и выходы канала…";
  return`<div class="ln ln-sw"><div>${i18n("Включён")}</div><div class="sw ${on?"on":""} ${fail?"dis":""}" role="switch" aria-checked="${on}" aria-disabled="true" ${fail?"":`data-loading aria-busy="true" `}data-tip="${escHtml(i18n(why))}"></div></div>`+hint(why);
}
// ── Карточка канала ввода-вывода (channel): вкладки и тело вкладок ──
// Вкладки канала: «Основные» и «Дочерние» — датчики и реле канала
function ioChTabs(n){return[["gen","Основные"],["kids","Дочерние"]];}
// Тело вкладок канала в formBase (ключ base): «Дочерние» — список датчиков и реле, «Основные» — переключатель, имя и номер канала
function ioChFormBase(n){
  if(tab==="kids")return childListCard(n,{key:"io",title:"Датчики и реле",filter:d=>handOf(d,"sensor")||handOf(d,"relay"),empty:"Нет датчиков и реле"});
  if(!ioKidsReady(n)&&!ioKidsFail.has(n.id)&&!ioKidsBusy.has(n.id))ioKidsEnsure(n).then(()=>{if(sel===n.id)gear()});
  return card("Канал",`${bdg(n)}${ioChSwitchHtml(n)}<div class="g" style="margin-top:10px">${devFld(n,"Имя","name",n.name)}${fldRo("Номер канала",n.ch??"—")}</div>`)+childListCard(n)
}
// ── Регистрация карточки (cardRegister, js/data-kinds.js) ──
cardRegister("channel",{screen:"channel",tabs:ioChTabs,base:ioChFormBase});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {i18n,sel,tab} from "../js/boot.js";
import {cardRegister,devFld,handOf,typeIn} from "../js/data-kinds.js";
import {hwFull} from "../js/schema-forms.js";
import {find} from "../js/automation-server.js";
import {enabledToggleHtml} from "../js/net-poll.js";
import {escHtml} from "../js/nav-toasts.js";
import {fldRo,treeLayout,treeLoad} from "../js/tree.js";
import {bdg,card} from "../js/export-template.js";
import {gear} from "../js/card-tabs.js";
import {childListCard} from "../js/tables.js";
import {ioKidsBusy,ioKidsFail,ioKidsReady} from "../js/video.js";
export {ioChFormBase,ioChSwitchHtml,ioChTabs,ioKidsEnsure};
