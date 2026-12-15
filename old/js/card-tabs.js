// ── Вкладки карточки и её перерисовка ───────────────────────────────────────
function tabsFor(n){
  // Своя страница подсистемы заменяет вкладки вида, вкладки механизма остаются (у объекта по схеме их нет)
  if(suiPage(n))return[["gen","Настройка"]].concat(isSchemaNode(n)?[]:tabsForHand(n).filter(([id])=>SUI_MECH_TABS.has(id)));
  if(isSchemaNode(n))return schemaTabs(n);
  // Базовая форма — вкладки по x-ui-tab схемы вида, как у незнакомого вида; без карточки экрана (cardMissing) — она же,
  // кроме экранов ядра поверх узла (cardCoreView): их вкладки — в tabsForHand
  if(cardMissing(n)&&!cardCoreView(n)||cardFormAll(n))return baseTabs(n);
  return tabsForHand(n);
}
function tabsForHand(n){
  if(archScope(n))return edgeOn()?[["stor","Хранилища"],["edges","Встроенные хранилища"],["gen","Общие"]]:[["stor","Хранилища"],["gen","Общие"]];
  if(n.type==="unalloc")return[];
  if(handOf(n,"server")&&isUnallocated(n.id))return[["gen","Общие"],["topo","Топология"]];
  // Хранилище открывают ради камер, что в него пишут: «Устройства» — первая
  // вкладка и открывается по умолчанию, параметры и тома — во второй.
  // Вид, на который камеры не привязываются (карта сервера, инциденты), — только параметры и тома.
  // «Встроенные хранилища» — карты и диски устройств сервера, откуда сервер забирает записи сюда
  if(n.type==="norec"||n.type==="nofolder"||n.type==="gpu"||handOf(n,"det"))return[];
  if(n.type==="found"||n.type==="founddev")return[];

  {const t=cardTabs(n);if(t)return t}
  // Регистратор (прототип 65): вкладки как у камеры. «Каналы» — таблица его камер и каналов вместо списка «Дочерние»
  return[["gen","Основные"]];
}
// Вкладка карточки. Консоль запоминает вкладку, которую пользователь выбрал щелчком,
// отдельно для каждого типа объекта, и последнюю выбранную вкладку вообще.
// Следующий объект открывается:
//   1) на вкладке, выбранной у его типа;
//   2) иначе — на последней выбранной вкладке, если у объекта есть вкладка с тем же ключом
//      («Архив» камеры и IP-сервера — "rec");
//   3) иначе — на первой вкладке.
// Вкладки формы по схеме ("sf1"…) пронумерованы по порядку, поэтому их сравниваем по подписи.
// Память живёт до перезагрузки страницы.
const tabMemByType=new Map();
let tabMemLast=null;
function tabMemKey(n){return n?nodeKind(n)||n.type:null}
// Вкладки базовой формы помнятся отдельно: выбор в ней не стирает вкладку настройки (из прототипа 77)
function tabMemKeyF(n){return n?(cardFormAll(n)?"all:":"")+tabMemKey(n):null}
function tabGo(id){
  tabSet(id);
  const n=find(sel)?.n,t=n&&tabsFor(n).find(([k])=>k===id);
  const m={id,label:t?t[1]:null};
  tabMemLast=m;
  if(n&&t)tabMemByType.set(tabMemKeyF(n),m);
  {const g=t&&archSliceGroup(n);if(g)archSliceMem[g]=id}
  gear();
}
// Первая вкладка без смены запомненной (пункт «Изменить выбранные» в меню дерева)
function tabFirst(){tabSet("gen");gear()}
function tabMemPick(n,m){
  if(!n||!m)return null;
  const sf=/^sf\d+$/.test(m.id);
  // Строка перечня ещё без полной записи: вкладки известны после загрузки, gear() поправит
  if(n._row)return sf?null:m.id;
  const t=tabsFor(n).find(sf?([,l])=>l===m.label:([k])=>k===m.id);
  return t?t[0]:null;
}
// Вкладка, выбранная у типа объекта (без последней выбранной вообще)
function tabTypeKeep(n){return tabMemPick(n,tabMemByType.get(tabMemKeyF(n)))}
function tabKeep(n){
  if(!n)return"gen";
  return tabTypeKeep(n)||tabMemPick(n,tabMemLast)||"gen";
}
// Вкладка объекта, который открывают вместо текущего: вкладка среза важнее памяти (как в pick).
// Вызывать до смены sel: flDomainTab смотрит, откуда пришли.
function tabOpen(n){return archSliceTab(n)||(n?flDomainTab(n):null)||(slice==="det"&&handCam(n)?"det":tabKeep(n))}
let gear=function(){
  if(dc?._vAct){dc._vAct=0;renderDetCreate();return}
  ruleIdxDrop();
  if(bulkActive()&&!bulkPeek){paintMain(bulkCardHtml());return}
  if(detListOn()){paintMain(detListHtml());return}
  const f=find(sel);if(!f){paintMain(`<div class='sc'>${i18n("Выбрать объект в дереве")}</div>`);return}
  const n=f.n,tabs=tabsFor(n);
  // Строка перечня: полная запись читается по клику, коротко показываем загрузку
  if(n._row){
    paintMain(mainHd(crumbsHtml(sel),objectTitle(n),"","","",true)+`<div class="sc sub">${i18n("Загрузка…")}</div>`);
    hwFull(sel).then(()=>{if(sel===n.id)gear()}).catch(e=>toast(problemText(e)));
    return;
  }
  if(n.type==="archive")archCamsLoad(n.id);
  if(n.type==="archive")volsEnsure(n).then(()=>{}).catch(()=>{});
  if(handOf(n,"domain"))domainFresh(n);
  if(handOf(n,"server"))serverArchives(n.id).forEach(a=>volsEnsure(a).catch(()=>{}));
  if(handOf(n,"eventsrc")&&tab==="words")tabSet("overlay"); // прежняя вкладка «Подсветка» теперь внутри «Титров»
  if(tabs.length&&!tabs.some(([id])=>id===tab))tabSet(tabs[0][0]);
  const csOpen=(n.type==="camera"||handOf(n,"ipsrv"))&&!isSchemaNode(n)?csOpenTabs(n):new Set();
  const tabsH=tabs.map(([id,x])=>`<button class="tab ${tab===id?"on":""}" data-tab="${id}" ${onEv("click",["tabGo",id])}>${i18n(x)}${csOpen.has(id)?`<span class="tab-dot" role="img" data-tip="${i18n("На этой вкладке вы не закончили правку блока")}" aria-label="${i18n("На этой вкладке вы не закончили правку блока")}"></span>`:""}</button>`).join("");
  // Слева направо — вход добавления устройств (он один, остальное — стрелкой рядом);
  // дальше собственные действия объекта, а звезда последней и без подписи.
  const addBtn=(handOf(n,"folder")?folderAddBtn():slice==="arch"?archCreateBtn(n)+(n.type==="archive"||n.type==="vol"?inspectorAddBtn(n):""):(lanHost(n)||n.type==="found")?addSplitBtn(n):inspectorAddBtn(n))+schemaRootBtn(n)+bulkCopyBtn(n)+detDeleteBtn(n)+cardMoreBtn(n)+favCardBtn(n)+fullCardBtn();
  const scClass=n.type==="unalloc"?"sc sc-unalloc":"sc";
  xpropsEnsure(n);
  cardEnsureBase(n);
  const all=cardFormAll(n);
  paintMain(mainHd(flUpBtn(n)+bulkPeekCrumbHtml()+crumbsHtml(sel),objectTitle(n),"",tabsH,addBtn,true)+pendDelNoteHtml(n)+`<div class="${scClass}${pendingDelHas(n.id)?" pend-ro":""}"${pendingDelHas(n.id)?" inert":""}>${hiddenByFilterNoteHtml()}${partCardHtml(n)}${cardOpFailHtml(n)}${tab==="stor"?"":objectStatusNotesHtml(n)}${!all&&suiFailed(n)&&tab===tabs[0]?.[0]?suiFailHtml(n):""}${all?baseFormHtml(n,tab):form(n)}</div>`+cardFootHtml());
  if(n.type==="found")renderDeviceWizard();  // панель живёт в разметке, которую только что вставили
  if(!all&&tab==="topo"&&(handOf(n,"domain")||handOf(n,"server")))g7Start(n);else if(G7.raf)g7Stop();
};
function gearSet(f){return gear=f}
// Таблица строится по папке (раздел «Устройства») либо по серверу (службы)
function tableNode(){
  const f=find(sel);if(!f)return null;
  if(handOf(f.n,"folder")){
    // Таблица — плоский список: объекты папки и всех вложенных
    const devs=[...folderDeviceIds(f.n)].map(id=>find(id)?.n).filter(Boolean);
    return{id:f.n.id,name:f.n.name,type:"folder",devices:devs};
  }
  if(handOf(f.n,"server"))return f.n;
  return null;
}
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({tabFirst,tabGo});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {i18n,onEv,onReg,sel,slice,tab,tabSet} from "./boot.js";
import {cardCoreView,cardMissing,cardTabs,handCam,handOf,isSchemaNode,nodeKind,partCardHtml,
  schemaTabs} from "./data-kinds.js";
import {baseFormHtml,baseTabs,cardFormAll,hwFull,problemText,schemaRootBtn,xpropsEnsure} from "./schema-forms.js";
import {SUI_MECH_TABS,suiFailed,suiFailHtml,suiPage} from "./subsystem-pages.js";
import {archCamsLoad,serverArchives} from "./system-model.js";
import {find,isUnallocated} from "./automation-server.js";
import {cardEnsureBase,cardFootHtml,cardOpFailHtml} from "./drafts.js";
import {domainFresh,objectStatusNotesHtml} from "./net-poll.js";
import {crumbsHtml,hiddenByFilterNoteHtml,mainHd,objectTitle,toast} from "./nav-toasts.js";
import {paintMain,volsEnsure} from "./tree.js";
import {G7,g7Start,g7Stop} from "./topology.js";
import {cardMoreBtn,detDeleteBtn,favCardBtn,fullCardBtn,inspectorAddBtn,lanHost} from "./export-template.js";
import {folderDeviceIds} from "./tree-slices.js";
import {archCreateBtn,archScope,archSliceGroup,archSliceMem,archSliceTab} from "./arch-table.js";
import {csOpenTabs} from "./devices.js";
import {flDomainTab,flUpBtn} from "./folders.js";
import {detListHtml,detListOn} from "./detectors.js";
import {dc,renderDetCreate} from "./detector-wizard.js";
import {form} from "./server-props.js";
import {ruleIdxDrop} from "./rules.js";
import {edgeOn} from "./storage.js";
import {addSplitBtn,folderAddBtn,renderDeviceWizard} from "./add-wizard.js";
import {bulkActive,bulkPeek,bulkPeekCrumbHtml} from "./shell.js";
import {bulkCardHtml} from "./bulk-ops.js";
import {bulkCopyBtn,pendDelNoteHtml,pendingDelHas} from "./queue.js";
export {gear,gearSet,tabFirst,tabGo,tabKeep,tableNode,tabMemByType,tabMemKey,tabMemKeyF,tabMemLast,tabMemPick,tabOpen,
  tabsFor,tabsForHand,tabTypeKeep};
