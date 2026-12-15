// ── Карточка POS-устройства (источник событий, профиль vms.pos/1) ───────────────────────────────────────────────────
// Драйверы кассы — из вида eventsrc: kinds[eventsrc].schema.properties.vendor.examples
function posDrivers(){return kindProps("eventsrc").vendor?.examples||[]}
// Подписи кодов в плане «было → станет»
const POS_ENUM_RU={protocol:{tcp:"TCP",udp:"UDP",rs232:"RS-232"},receiptSplit:{skip:"По словам начала и конца",none:"Только по словам начала"},
  parity:{none:"Нет",even:"Чётная",odd:"Нечётная"},encoding:{auto:"Windows-1251",utf8:"UTF-8",dos2win:"DOS (CP866)"},processing:{line:"Построчно",event:"По событию",json:"JSON"}};
const POS_BOOL=new Set(["ignoreCase","billsOnly","eraseOnEnd","retalix"]);
function posFmt(k,v){
  const pc=x=>Math.round(x*100);
  if(k==="overlays")return v?.length?v.map(o=>`${locName(find(o.cameraId)?.n||{name:o.cameraId})} (${i18n("слева")} ${pc(o.area.x)}, ${i18n("сверху")} ${pc(o.area.y)}, ${pc(o.area.w)}×${pc(o.area.h)} %)`).join("; "):"—";
  if(k==="receiptStartWords"||k==="receiptEndWords")return v.length?v.join(", "):"—";
  if(k==="words"&&Array.isArray(v))return v.length?v.map(w=>`${w.msg} ${w.color}/${w.bgEnabled===false?i18n("без фона"):w.bg}${w.caseSensitive?`, ${i18n("с учётом регистра")}`:""}${w.wholeLine?`, ${i18n("вся строка")}`:""}`).join("; "):"—";
  if(k==="overlayFontStyle")return Array.isArray(v)&&v.length?v.map(x=>i18n((POS_STYLES.find(y=>y[0]===x)||[,,x])[2]).toLowerCase()).join(", "):i18n("обычное");
  if(k==="overlayFontHeight")return`${Math.round(v*100)} %`;
  if(POS_ENUM_RU[k])return i18n(POS_ENUM_RU[k][v]||String(v));
  if(POS_BOOL.has(k))return i18n(v?"да":"нет");
  return null;
}
// Протокол и его поля связаны (RS-232 требует порт и скорость, у другого протокола их нет): каждая строка плана несёт всю
// группу целиком, поэтому шаг верен сам по себе, в каком бы порядке ни шли строки
const POS_PROTO_KEYS=new Set(["protocol","comPort","baudRate","parity","udpMaxPacket"]);
function posProtoSet(n){return Object.fromEntries([...POS_PROTO_KEYS].map(k=>[k,n[k]===undefined?null:n[k]]))}
// Строки плана по протоколу и его полям — одна: шаг уходит один и несёт всю группу (posProtoSet)
function posProtoText(o){
  const p=o.protocol||"tcp",x=[i18n(POS_ENUM_RU.protocol[p]||p)];
  if(p==="rs232")x.push(o.comPort,o.baudRate);
  if(p==="udp"&&o.udpMaxPacket!=null)x.push(o.udpMaxPacket);
  return x.filter(v=>v!=null&&v!=="").join(", ");
}
function posMergeProto(out,n){
  if(!handOf(n,"eventsrc")||!cardDraft?.snap)return;
  const g=out.filter(r=>r.node===n&&POS_PROTO_KEYS.has(r.key));
  if(g.length<2)return;
  const first=g.find(r=>r.key==="protocol")||g[0];
  Object.assign(first,{key:"protocol",from:cardDraft.snap.protocol,to:n.protocol,label:i18n("Приём данных"),fromT:posProtoText(cardDraft.snap),toT:posProtoText(n)});
  g.forEach(r=>{if(r!==first)out.splice(out.indexOf(r),1)});
}
const POS_STYLES=[["bold","Ж","Жирный"],["italic","К","Курсив"],["underline","Ч","Подчёркнутый"],["strikeout","З","Зачёркнутый"]];
// ── Единицы СКУД ──────────────────────────────────────────────────────────
function unitOptionsOf(n){for(let p=n;p;p=find(p.id)?.p)if(p.unitOptions)return p.unitOptions;return[]}
function unitOption(n){return n?unitOptionsOf(find(n.id)?.p||n).find(o=>o.model===n.model&&o.type===n.type)||null:null}
const UNIT_OPS={open:"Открыть",close:"Закрыть",block:"Заблокировать",arm:"На охрану",disarm:"Снять с охраны",on:"Включить",off:"Выключить"};
function unitOpLabel(x){return i18n(UNIT_OPS[x]||x)}
function unitCardHtml(n){
  const o=unitOption(n),off=n.online===false;
  const props=(o?.properties||[]).map(p=>{const v=(n.properties||{})[p.key]??p.default??p.options?.[0]??"";
    return`<div><label>${escHtml(p.key)}</label>${p.options?`<select ${onEv("change",["unitPropSet",`${n.id}`,`${p.key}`,onEv.value])}>${p.options.map(x=>`<option value="${escHtml(x)}" ${x===v?"selected":""}>${escHtml(x)}</option>`).join("")}</select>`:`<input type="number" value="${escHtml(v)}" ${onEv("change",["unitPropSet",`${n.id}`,`${p.key}`,onEv.value])}>`}</div>`}).join("");
  const ops=(can("runUnitAction")?n.operations||[]:[]).map(x=>`<button type="button" class="btn s" data-unit-op="${escHtml(x)}" ${off?`disabled data-tip="${i18n("Нет связи с устройством. Команду можно отправить, когда связь вернётся.")}"`:""} ${onEv("click",["unitRun",`${n.id}`,`${x}`])}>${escHtml(unitOpLabel(x))}</button>`).join("");
  return card(LB[n.type],`${bdg(n)}${enabledToggleHtml(n)}<div class="g" style="margin-top:10px">${devFld(n,"Имя","name",n.name)}${devFld(n,"Адрес","path",n.path||"")}${pfw(n,"model",fldRo("Шаблон",o?.name||n.model||"—"))}</div>
    ${props?`<div class="g" style="margin-top:10px">${props}</div>`:""}
    ${ops?`<div${pfa(n,"operations")}><p class="sub">${i18n("Команды — для проверки настройки")}</p><div style="display:flex;gap:6px;flex-wrap:wrap">${ops}</div></div>`:""}`)+childListCard(n,{title:"Дочерние"});
}
function unitPropSet(id,k,v){const n=find(id)?.n;if(!n)return;n.properties={...(n.properties||{}),[k]:v===""||Number.isNaN(Number(v))?v:Number(v)};setD(true)}
function unitRun(id,op){
  const n=find(id)?.n;
  unitAction(id,op).then(()=>toast(`${unitOpLabel(op)}: ${i18n("выполнено")}`)).catch(e=>toast(problemText(e,n)));
}

// ── Метки серверов и тревожные виды ───────────────────────────────────────
const EVENT_RU={motion:"Движение",linecross:"Пересечение линии",abandoned:"Оставленный предмет",disappeared:"Исчезновение предмета",crowd:"Скопление людей",lpr:"Номер",silent:"Обрыв потока камеры","io.input":"Вход",text:"Текст источника",unit:"Единица СКУД"};
function chipsHtml(all,cur,fn,...args){
  const set=new Set(cur||[]);
  return`<div class="pf-chips">${[...new Set([...all,...(cur||[])])].map(x=>`<button type="button" class="pf-chip${set.has(x)?" on":""}" data-chip="${escHtml(x)}" ${onEv("click",[fn,...args,`${x}`])}>${escHtml(i18n(EVENT_RU[x]||x))}</button>`).join("")||`<span class="sub">${i18n("Не задано")}</span>`}</div>`;
}
function listToggled(list,x){const set=new Set(list||[]);set.has(x)?set.delete(x):set.add(x);return[...set]}
function listToggle(id,key,x){
  const n=find(id)?.n;if(!n)return;
  const next=listToggled(n[key],x);
  if(next.length)n[key]=next;else delete n[key];
  setD(true);paint();
}
function camArchRowLabel(id,i,x){
  const n=find(id)?.n,row=n?.archx?.[i-1];if(!row)return;
  const next=listToggled(row.labels,x);
  if(next.length)row.labels=next;else delete row.labels;
  setD(true);paint();
}
const REC_STATE_RU={running:"идёт",waiting:"ждёт",stopped:"остановлена",standby:"ждёт сбоя основной",pending:"не идёт",failed:"сбой"};
// Отставание replica от источника: период выбирает сервер, настройки нет
function lagText(s){return s<60?`${s} ${i18n("с")}`:s<3600?`${Math.round(s/60)} ${i18n("мин")}`:s<86400?`${Math.round(s/360)/10} ${i18n("ч")}`:`${Math.round(s/8640)/10} ${i18n("дн.")}`}
// Правило 2 версии профиля: состояние основной записи — поля камеры recordState, recordReason, replicaLagSec
function recStateOwn(n,x){
  const y=Object.assign({},x);
  if(nodeFieldOff(n,"recordState"))delete y.state;
  if(nodeFieldOff(n,"recordReason"))delete y.reason;
  if(nodeFieldOff(n,"replicaLagSec"))delete y.lag;
  return y;
}
function recStateHtml(x){
  if(!x.state&&!x.reason&&x.lag==null)return"";
  return`<div class="bk-hint" data-rec-state>${x.state?`${i18n("запись")}: ${escHtml(i18n(REC_STATE_RU[x.state]||x.state))}`:""}${x.lag!=null&&x.rec==="replica"?`<span data-rec-lag> · ${i18n("отставание")} ${escHtml(lagText(x.lag))}</span>`:""}${x.reason?` · ${escHtml(x.reason)}`:""}</div>`;
}
// Новый поток — в черновике карточки: «Применить» создаст его (camCallRun)
function streamAdd(id){
  const n=find(id)?.n;if(!n)return;
  const list=n.streams||(n.streams=[]);let k=list.length+1;while(list.some(x=>x.name===`${i18n("Поток")} ${k}`))k++;
  list.push({id:"new-"+Date.now().toString(36),name:`${i18n("Поток")} ${k}`,_new:true});
  setD(true);gear();
}
// Прототип 124: имя и к/с существующего потока — в черновик карточки камеры; «Применить» отправит строку плана streamSet
function streamSet(id,sid,k,v){
  const n=find(id)?.n;if(!n)return;
  const val=k==="fps"?Number(v):String(v).trim();
  if(k==="fps"&&!(val>0)||!val)return gear();
  draftFor(n);
  const s=(n.streams||[]).find(x=>x.id===sid);if(!s)return gear();
  s[k]=val;
  if(sel===id&&cardDraft?.id===id)dirtySet(true);
  gear();
}
function lanTabOpen(n){
  if(!n)return false;
  if(handOf(n,"folder"))return tab==="lan";
  if(n.type==="archive")return tab==="cams"&&archSpec(n).recordModes.length>0;
  if(handOf(n,"domain"))return tab==="cams";
  return handOf(n,"server")&&!isUnallocated(n.id)&&(tab==="cams"||tab==="disk");
}
// Карточки устройства плюс «Правила автоматизации»: где оно используется, видно, не заходя в раздел правил.
function form(n){
  if(suiPage(n)&&tab==="gen")return suiCardHtml(n);
  {const h=cardForm(n,tab);if(h!=null)return h}
  if(tab==="lists"&&handOf(n,"domain"))return listsTabHtml(n);
  return tab==="topo"&&(handOf(n,"domain")||handOf(n,"server"))?g7Html(n):formBase(n)+ruleUsesFor(n)}
function formBase(n){
  if(!(lanSrvTab(n)&&(tab==="cams"||tab==="disk")))lan.away=true;
  if(isSchemaNode(n))return schemaFormHtml(n,tab);
  // Экраны ядра поверх сервера (cardCoreView): нераспределённый сервер, вкладки среза «Хранилища»
  if(cardCoreView(n)){
    if(isUnallocated(n.id)){
      const domId=unallocDomainOf(n.id),domName=domains.find(d=>d.id===domId)?.name||"—";
      return card("Нераспределённый сервер",`<div class="g">${fld("Имя",n.name)}${pfw(n,"ip",fld("IP",n.ip||""))}${pfw(n,"port",fld("Порт",n.port||20111,"number"))}</div>
        <p class="sub">Домен: <b>${domName}</b></p>
        <button type="button" class="btn pri" style="margin-top:12px;width:100%" ${onEv("click",["addToDomain",`${n.id}`,`${domId}`])}>${i18n("Добавить в домен")}</button>`);
    }
    if(tab==="stor")return archTableCard(n);
    if(tab==="edges")return eoHtml(n);
  }
  // Карточка экрана не загружена: значения узла — в unitProps, поэтому базовая форма, а не форма по схеме на n.props
  if(cardMissing(n))return baseFormHtml(n,tab);
  if(lanTabOpen(n)&&n.type!=="archive"&&!handOf(n,"domain")&&!(lanSrvTab(n)&&tab==="disk"))return lanSrvTab(n)?lanForTab(n,"cams"):lanCardHtml(n);
  if(n.type==="found")return foundCardHtml(n.domainId);
  if(n.type==="founddev")return foundDeviceCardHtml(n);
  if(n.type==="gpu"){
    const sv=servers.find(x=>x.id===n.serverId),g=n.gpu||{};
    const list=gpuCameras(n.serverId);
    const dets=detectorsOnServer(n.serverId).length;
    return card("Видеоускоритель",`<div class="g">${fldRo("Модель",g.model||"—")}${fldRo("Память",g.mem||"—")}</div>
      <div class="mx" style="margin-top:10px">
        <div class="mc"><span>${i18n("Загрузка")}</span><b>${g.load??0}%</b></div>
        <div class="mc"><span>${i18n("Камер")}</span><b>${list.length}</b></div>
        <div class="mc"><span>${i18n("Детекторов")}</span><b>${dets}</b></div>
      </div>
      <p class="sub" style="margin-top:10px">${i18n("Сервер:")} <b>${escHtml(sv?locName(sv):"—")}</b>. ${i18n("Видеоускоритель выполняет детекторы камер этого сервера. Сервер детектора задают в карточке камеры на вкладке «Детекторы».")}</p>`)+
      listCard({
        key:"gpucam:"+n.id,
        title:"Камеры с детекторами на этом сервере",
        items:list,
        text:x=>[locName(x.cam),x.cam.ip,...x.dets.map(d=>locName(d))],
        row:x=>`<div class="it" ${onEv("click",["goApp","hw"],["pick",`${x.cam.id}`],["goTab","det"])}><span>${ic("camera")}</span><span>${escHtml(locName(x.cam))}<small>${x.dets.map(d=>escHtml(locName(d))).join(", ")}</small></span><span class="sub">${x.dets.length}</span></div>`,
        empty:"У этого сервера нет детекторов",
        ph:"Камера или детектор…",
        unit:"камера|камеры|камер"
      });
  }
  if(n.type==="nofolder")return folderCardHtml(flHolder(n.id));
  if(n.type==="norec"){
    const cams=unrecordedCameras(n.domainId);
    return listCard({
      key:"norec:"+n.id,
      title:"Камеры без записи",
      items:cams,
      text:c=>[locName(c),c.ip,deviceFolderNote(c.id)],
      row:c=>`<div class="it" ${onEv("click",["goApp","hw"],["pick",`${c.id}`])}><span>${ic("camera")}</span><span>${escHtml(locName(c))}<small>${escHtml(deviceFolderNote(c.id))}</small></span>${bdg(c)}</div>`,
      empty:treeUnread(n.id)?"Ищем дальше…":"Все камеры пишутся",
      ph:"Имя, IP или папка…",
      unit:"камера|камеры|камер"
    })+
      `<p class="sub">${i18n("Эти камеры работают, но у них нет архива, поэтому у них нет сервера. Архив назначают в карточке камеры на вкладке «Архив».")}</p>`;
  }
  // Таблица СКУД в папке (срез «ОПС/СКД», вид таблицы) — экран ядра, а не карточки папки (core.folder/1)
  if(handOf(n,"folder")&&tab==="tbl"&&tview==="acfa"){
    const tn=tableNode();
    return card("ACFA-устройства",acfaTableHtml(tn),`<button class="btn s btn-icon" aria-label="${i18n("Добавить")}" data-tip="${i18n("Добавить")}" ${onEv("click",["openW"])}>${lu("plus")}</button>`);
  }
  if(n.type==="unalloc"){
    return card("Найденные серверы",unallocServersHtml(n.domainId),
      `<button type="button" class="ch-act" data-tip="Обновить список" ${onEv("click",["refreshUnalloc",`${n.domainId}`])}>${lu("refresh-cw")}Обновить</button>`);
  }
  {const f=cardFn(n,"base");if(f)return f(n,tab)}
  // Общая карточка «Устройство» — в карточке периферии (periphFormBase). Все ручные экраны с узлом — карточки cards/, а экран
  // без регистрации уходит в базовую форму выше (cardMissing): сюда узел не доходит, запасной путь — та же базовая форма
  return baseFormHtml(n,tab)}

// ── Порт сервера и лицензия домена: общее карточки сервера, домена и «Опций» ──
function srvPortOf(s){return Number(s.port??kindProps(nodeKind(s)).port?.default??20111)}
// Лицензия домена: карточка домена и карточка сервера берут тот же ключ, что и раздел «Опции» → «Лицензии»
// (licKeys, licData). Поэтому запас лицензий в трёх местах один и тот же.
function licOfDomain(d){if(!d)return null;const k=licKeys().find(x=>x.doms.includes(d));return k?licData(k):null}
function licCamFeat(L){return L&&L.feats.find(f=>f.code==="cameras")||null}
// Страницы «Лицензии» нет, если система не объявила listLicenses: тогда ссылок на неё тоже нет.
function licPageOn(){return sysOpts.some(o=>o.id==="lic")}
// Сколько ещё лицензий функции домен может взять: свободное в пуле, но не больше остатка своего лимита.
// «В ключе не хватает» значит то же, что «не хватает» в «Опциях»: пул ключа меньше, чем заняли все его домены.
// Домен, который занял больше своего лимита, получает «сверх лимита» — это другая беда, и слово другое.
function licDomRest(L,j,f){
  const free=f.total-f.used,lim=f.lim[j],by=f.by[j];
  // txt — для ячейки и плитки, say — для предложения в карточке сервера
  if(lim!=null&&by>lim){const t=`${i18n("сверх лимита")} ${by-lim}`;return{n:lim-by,short:true,txt:t,say:t}}
  if(free<0){const t=`${i18n("в ключе не хватает")} ${-free}`;
    return lim==null?{n:0,short:true,txt:t,say:t}:{n:0,short:true,txt:`0 · ${t}`,say:`${i18n("свободно")} 0, ${t}`}}
  const n=lim==null?free:Math.min(free,lim-by);
  return{n,short:false,txt:licTot(n),say:`${i18n("свободно")} ${licTot(n)}`};
}
function licShortState(L){
  if(L.state==="expiring")return`${i18n("Кончается через")} ${licDays(L.days)}`;
  return i18n({active:"Действует",expired:"Срок истёк",mismatch:"Ключ не подходит",
    missing:"Нет ключа",unassigned:"Не назначен доменам",offline:"Нет связи"}[L.state]||L.state);
}
// Раздел «Опции» → «Лицензии» со всеми доменами и ключами. Ключ назван — консоль прокручивает к нему и моргает им.
function licGoAll(domId,keyId){
  if(!licPageOn()){toast(i18n("Система не показывает ключи лицензий, поэтому раздела «Лицензии» нет."));return}
  navMark();goApp("sys");sysSet("lic");tabSet("gen");
  if(domId!==undefined)domainFilterSet(domId||"");
  renderDomainMenu();paint();
  if(keyId)licGoKey(keyId);
}
// Обратный переход: из общего раздела — на вкладку «Лицензии» самого домена
function licGoDomLic(id){
  navMark();goApp("hw");domainFilterSet(id);selSet(id);tabSet("lic");open.add(id);
  renderDomainMenu();applyFiltersFromState();paint();hwFlashLanding();
}
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({camArchRowLabel,form,licGoAll,licGoDomLic,listToggle,streamAdd,unitPropSet,unitRun});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {dirtySet,domainFilterSet,i18n,ic,LB,locName,lu,onEv,onReg,open,sel,selSet,sysOpts,sysSet,tab,tabSet,
  tview} from "./boot.js";
import {can,cardCoreView,cardFn,cardForm,cardMissing,devFld,domains,handOf,isSchemaNode,kindProps,nodeKind,
  schemaFormHtml,servers,unitAction} from "./data-kinds.js";
import {baseFormHtml,nodeFieldOff,pfa,pfw,problemText} from "./schema-forms.js";
import {suiCardHtml,suiPage} from "./subsystem-pages.js";
import {archSpec,detectorsOnServer,gpuCameras,unrecordedCameras} from "./system-model.js";
import {find,isUnallocated,unallocDomainOf} from "./automation-server.js";
import {cardDraft,draftFor} from "./drafts.js";
import {enabledToggleHtml} from "./net-poll.js";
import {applyFiltersFromState,escHtml,goApp,renderDomainMenu,setD,toast} from "./nav-toasts.js";
import {fld,fldRo,hwFlashLanding,treeUnread} from "./tree.js";
import {g7Html} from "./topology.js";
import {bdg,card} from "./export-template.js";
import {archTableCard} from "./arch-table.js";
import {gear,tableNode} from "./card-tabs.js";
import {childListCard,lan,lanCardHtml,lanForTab,listCard} from "./tables.js";
import {acfaTableHtml,deviceFolderNote,foundCardHtml,foundDeviceCardHtml,lanSrvTab,
  unallocServersHtml} from "./devices.js";
import {flHolder,folderCardHtml} from "./folders.js";
import {listsTabHtml} from "./detectors.js";
import {ruleUsesFor} from "./rules.js";
import {licData,licDays,licGoKey,licKeys,licTot} from "./system-pages.js";
import {eoHtml} from "./storage.js";
import {paint} from "./paint.js";
import {navMark} from "./shell.js";
export {camArchRowLabel,chipsHtml,EVENT_RU,form,formBase,lagText,lanTabOpen,licCamFeat,licDomRest,licGoAll,
  licGoDomLic,licOfDomain,licPageOn,licShortState,listToggle,listToggled,POS_BOOL,POS_ENUM_RU,POS_PROTO_KEYS,
  POS_STYLES,posDrivers,posFmt,posMergeProto,posProtoSet,posProtoText,REC_STATE_RU,recStateHtml,recStateOwn,srvPortOf,
  streamAdd,streamSet,UNIT_OPS,unitCardHtml,unitOpLabel,unitOption,unitOptionsOf,unitPropSet,unitRun};
