// ── Карточка тома хранилища (vms.volume/1) ──
// Ручной экран «vol»: одно окно тома — заметки о сжатии, записях и разметке, поля тома, «Том включён», «Только чтение»,
// состояние, «Форматировать…», «Подключиться», «Удалить том». Модель хранилища и томов (archById, volById, volSet,
// volFieldsHtml, volSpec…), удаление тома и ход форматирования — в ядре: их зовут хранилище, мастер, план и очередь.
// Из ядра карточка берёт только имена tools/cards_api.json (долг — tools/cards.allow.json); ядро обращается к ней только
// через cardRegister в конце файла. Без этого файла том показывает форма по схеме.
// ── Карточка тома хранилища: Таблица свойств детектора (пробел F125) ──
// Почему «Форматировать» сейчас нельзя: том уже форматируется или у сервера тома нет связи (запрос 111531Z, сверх запроса).
// Связь может пропасть и в момент нажатия: тогда отказ приходит итогом операции
// Команду format вид тома объявил, а система исполняет команды объектов
function volFormatCan(n){return can("runUnitAction")&&(!KINDS.size||!!unitActDesc(n.id,"format"))}
function volFormatWhy(n){
  if(n.state==="format"||volFormatting.has(n.id))return"Сервер уже форматирует том.";
  const s=archServer(archById(n.archId));
  return s?.online===false?"Нет связи с сервером тома. Форматировать том можно, когда связь вернётся.":"";
}
// ── Карточка тома хранилища: Общий вид встроенных хранилищ ──
// Форматирование — отдельное действие тома: хранилище подключают и к
// неотформатированному разделу, а форматируют, когда решат.
function volEnabledToggle(el,id){const v=volById(id);if(!v)return;if(el.classList.contains("on"))v.enabled=false;else delete v.enabled;setD(true);gear()}
function volWriteToggle(el,id){const v=volById(id);if(!v)return;if(el.classList.contains("on"))delete v.writeStopped;else v.writeStopped=true;setD(true);gear()}
// Объявленное уменьшение: второе слово человека, то же число
function volShrinkConfirm(id){
  const v=volById(id);if(!v||v.shrink==null)return;
  askConfirm("Уменьшить том",`${i18n("Том")} «${escHtml(v.disk)}» ${i18n("станет")} ${escHtml(bytesText(v.shrink))}.`,i18n("Сервер сотрёт старые записи, которые не помещаются в новый объём."),"Уменьшить",()=>{
    API.patch(`/units/${id}`,{properties:{sizeBytes:v.shrink,confirmShrinkBytes:v.shrink}},hwVer.get(id)).then(u=>{hwApplyUnit(u);setD(false);gear()}).catch(e=>toast(problemText(e)));
  },{rawMsg:true});
}
function formatVolume(id){
  const v=volById(id),a=v&&archById(v.archId);if(!v||!a)return;
  askConfirm("Форматировать том",`${i18n("Диск")} ${escHtml(v.disk)} ${i18n("сервер отформатирует в SolidStore для хранилища")} «${escHtml(locName(a))}».`,
    i18n("Форматирование удалит все данные на диске, также записи этого тома."),"Форматировать",()=>{
      // Форматирует сервер: сразу «Форматируется», итог — по операции команды format (opSettle). Ответ без операции —
      // итог по состоянию тома: переход format → ready (hwApplyVolume)
      const reread=()=>API.get(`/units/${id}`).then(u=>{hwApplyUnit(u);gear()}).catch(()=>{});
      volFormatting.set(id,{op:false,seen:false});
      unitAction(id,"format",null,{started:()=>{const f=volFormatting.get(id);if(f)f.op=true;reread()}})
        .then(()=>{if(volFormatting.get(id)?.op)volFormatEnd(id,true);else reread()})
        .catch(e=>{if(volFormatting.has(id))volFormatEnd(id,false,e);else toast(problemText(e,v))});
    },{rawMsg:true});
}
// ── Карточка тома хранилища (vms.volume/1): вкладки и тело вкладок ──
// Вкладок у тома нет: одно окно — место, размер, состояние и действия
function volTabs(n){return[];}
// Тело карточки тома в formBase (ключ base): заметки о сжатии, записях и разметке, поля тома, переключатели, состояние, действия
function volFormBase(n){
  const a=archById(n.archId),k=archAddr(a),spec=archSpec(a);
  return card("Том хранилища",`${n.shrink!=null?`<div class="nt err" data-vol-shrink${pfa(n,"shrinkPendingBytes")}>${i18n("Объявлен меньший объём")}: ${escHtml(bytesText(n.shrink))}. ${i18n("Сервер сотрёт старые записи, поэтому нужно второе подтверждение.")} <button type="button" class="lk lk-act" ${onEv("click",["volShrinkConfirm",`${n.id}`])}>${i18n("Подтвердить…")}</button></div>`:""}${volRec(n)?`<div class="nt ok" data-vol-rec>${i18n("Том подключён с записями")}: ${protoRecText(volRec(n))}. ${i18n("Сервер не форматировал том. Форматирование удалит эти записи.")}</div>`:""}${n.state==="unfmt"&&!volRec(n)?`<div class="nt err">${i18n("Раздел не отформатирован, поэтому запись на него невозможна. Отформатировать раздел, когда вы будете готовы. Форматирование удалит все данные на диске.")}</div>`:""}<div class="nt ok">${i18n("Том хранилища")} <button type="button" class="lk" ${onEv("click",["pick",`${a.id}`])}><b>${escHtml(locName(a))}</b></button> · ${escHtml(archKindLabel(a))}</div>
    ${volFieldsHtml(a,n,["volSet",n.id])}
    ${swCol([`<div class="ln ln-sw" data-vol-enabled><div>${i18n("Том включён")}</div><div class="sw ${n.enabled===false?"":"on"}" ${onEv("click",["volEnabledToggle",onEv.el,n.id])}></div></div>`].concat(nodeFieldOff(n,"writeStopped")?[]:[`<div class="ln ln-sw" data-vol-write-stopped${pfa(n,"writeStopped")}><div>${i18n("Только чтение")}</div><div class="sw ${n.writeStopped?"on":""}" role="switch" aria-checked="${!!n.writeStopped}" ${onEv("click",["volWriteToggle",onEv.el,n.id])}></div></div>`]))}
    <div class="mx" style="margin-top:10px">
      <div class="mc"${pfa(n,"state")}><span>${i18n("Состояние")}</span><b style="font-size:14px">${escHtml(volStateText(n))}</b></div>
      <div class="mc"><span>${i18n("Томов в хранилище")}</span><b>${archVols(a).length}</b></div>
    </div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px">
      ${k==="disk"&&n.mode==="part"&&!nodeFieldOff(n,"mode")&&volFormatCan(n)?`<button type="button" class="btn s" data-vol-format ${onEv("click",["formatVolume",`${n.id}`])} ${volFormatWhy(n)?`disabled data-tip="${escHtml(i18n(volFormatWhy(n)))}"`:""}>${i18n("Форматировать…")}</button>`:""}${spec.check&&can("runUnitAction")?`<button type="button" class="btn s" ${onEv("click",["volCheck",`${n.id}`])}>${i18n(k==="bucket"?"Проверить подключение":"Подключиться")}</button>`:""}
      <button type="button" class="btn s" data-needs="kind:volume/delete" ${onEv("click",["deleteVolume",`${n.id}`])} ${volDelWhy(n)?`disabled data-tip="${escHtml(i18n(volDelWhy(n)))}"`:""}>${i18n("Удалить том")}</button>
    </div>
    <p class="sub" style="margin-top:10px">${i18n("Глубину и шифрование задают у хранилища. У тома задают место и размер.")}</p>
    ${nodeFieldOff(n,"writeStopped")?"":`<p class="sub" data-vol-write-hint>${i18n(n.writeStopped?"Только чтение: сервер не пишет на том. Записи тома остаются в архиве и видны.":"Только чтение включают перед заменой диска: сервер больше не пишет на том, старые записи остаются видны.")}</p>`}`);
}
// ── Карточка тома хранилища: Новое хранилище: сервер, тип, первый том ──
function volCheck(id){
  const v=volById(id),a=v&&archById(v.archId);if(!v||!a)return;
  unitAction(a.id,"check",{provider:a.provider||null,volume:volSpec(a,v)})
    .then(r=>toast(r.ok?i18n(archAddr(a)==="bucket"?"Подключение к бакету проверено":"Подключение к NAS проверено"):problemText(r.code)))
    .catch(e=>toast(problemText(e)));
}
// ── Регистрация карточки (cardRegister, js/data-kinds.js) ──
cardRegister("vms.volume/1",{screen:"vol",tabs:volTabs,base:volFormBase});
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({formatVolume,volCheck,volEnabledToggle,volShrinkConfirm,volWriteToggle});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {i18n,locName,onEv,onReg} from "../js/boot.js";
import {API,bytesText,can,cardRegister,hwApplyUnit,hwVer,KINDS,unitAction} from "../js/data-kinds.js";
import {nodeFieldOff,pfa,problemText,unitActDesc,volFormatEnd,volFormatting} from "../js/schema-forms.js";
import {archAddr,archById,archKindLabel,archServer,archSpec,archVols,volById,
  volStateText} from "../js/system-model.js";
import {askConfirm,escHtml,setD,toast} from "../js/nav-toasts.js";
import {card} from "../js/export-template.js";
import {gear} from "../js/card-tabs.js";
import {swCol} from "../js/devices.js";
import {protoRecText,volDelWhy,volFieldsHtml,volRec,volSpec} from "../js/storage.js";
export {formatVolume,volCheck,volEnabledToggle,volFormatCan,volFormatWhy,volFormBase,volShrinkConfirm,volTabs,
  volWriteToggle};
