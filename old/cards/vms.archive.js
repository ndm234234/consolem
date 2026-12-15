// ── Карточка хранилища (vms.archive/1) ──
// Ручной экран «archive»: вкладки хранилища и тело вкладок — «Хранилище» (параметры, тома, «Принимает записи»,
// шифрование), «Устройства» и «Встроенные хранилища». Таблица камер (lanCardHtml), встроенные хранилища (edgeArchHtml
// — до карточки vms.edge), тома, создание хранилища и срез «Хранилища» — в ядре. Из ядра карточка берёт только имена
// tools/cards_api.json (долг — tools/cards.allow.json); ядро обращается к ней только через cardRegister в конце файла.
// Без этого файла хранилище показывает форма по схеме.
// ── Карточка хранилища: Типы хранилищ — как в Axxon One ──
function archCanEncrypt(a){return !!archSpec(a).encryption&&(archAddr(a)==="bucket"||a.storage==="object")}
// ── Карточка хранилища: Запись камеры в строке таблицы хранилища ──
// Хранилище без вкладки «Устройства» (камеры сюда не пишут: инциденты и подобные виды) говорит об этом сверху карточки
// и ведёт туда, куда камеры сервера пишут на самом деле, — чтобы пропажа вкладки не выглядела ошибкой
function archNoCamsHtml(n){
  if(!archNoCams(n))return"";
  const sv=archServer(n),copies=archSpec(n).admits===false;
  const go=sv?` <button type="button" class="as-link" ${onEv("click",["archNoCamsSrv",`${sv.id}`])}>${i18n("Хранилища сервера")} →</button>`:"";
  // Про копии удержаний — только у вида, который камеры не принимает (инциденты). Вид без режимов записи от плагина
  // или незнакомый вид получает только то, что точно: камеры сюда не пишут
  const head=copies?`${i18n("Хранилище копий (тип «{k}»): сюда сервер копирует отрезки записи, которые оператор удержал.").replace("{k}",escHtml(archKindLabel(n)))}`:i18n("Камеры не записывают сюда видео.");
  const tail=copies?i18n("Камеры записывают видео в хранилище записи, а не сюда. Там сервер стирает старую запись, а копии здесь остаются."):i18n("Камеры записывают видео в хранилище записи.");
  return`<div class="nt arch-nocams" data-arch-nocams${copies?" data-arch-noadmit":""}><b>${head}</b>
    <div>${tail}${go}</div></div>`;
}
function archNoCamsSrv(id){hwJumpFlashSet(true);pick(id,{tab:"disk"});hwJumpFlashSet(false)}
// ── Карточка хранилища: Метки серверов и тревожные виды ──
function archEncToggle(el,id){archSet(id,"enc",!el.classList.contains("on"))}
function archAdmitsToggle(el,id){const a=archById(id);if(!a)return;if(el.classList.contains("on"))a.admits=false;else delete a.admits;setD(true);gear()}
// ── Карточка хранилища (vms.archive/1): вкладки и тело вкладок ──
// Вкладки хранилища: «Устройства» — когда в хранилище пишут камеры, «Встроенные хранилища» — у хранилища с репликацией
function arcTabs(n){return archRowOk(n)||archSpec(n).recordModes.length?[["cams","Устройства"],...(edgeOn()&&archSpec(n).recordModes.includes("replica")?[["edge","Встроенные хранилища"]]:[]),["arch","Хранилище"]]:[["arch","Хранилище"]];}
// Тело вкладок хранилища в formBase (ключ base): «Устройства», «Встроенные хранилища» и «Хранилище» — параметры и тома
function arcFormBase(n){
  const sv=archServer(n),cams=archCameras(n.id),net=archIsNetwork(n),vols=archVols(n),k=archAddr(n),spec=archSpec(n);
  if(tab==="cams"&&spec.recordModes.length)return lanCardHtml(n);
  if(tab==="edge")return edgeArchHtml(n);
  const canEnc=archCanEncrypt(n);
  const arcRules={disk:"На одном диске у хранилища один том. Том — это весь раздел или файл заданного размера. Весь раздел форматируют в SolidStore, и запись заполняет его до конца. Системный диск нельзя отдать целиком.",
    nas:"Том — файл заданного размера в папке NAS (SMB2/SMB3, NFS, CIFS, iSCSI). Пользователь — с префиксом домена или компьютера: домен\\имя. В Windows к одному NAS одновременно подключается один пользователь.",
    bucket:"Том — это бакет (у Azure — контейнер). Его создают заранее в консоли провайдера. Томов может быть несколько. Объём не ограничен, его можно изменить без перезапуска. Делать тома одного размера, иначе глубина архива будет меняться при записи по кругу."}[k];
  return archNoCamsHtml(n)+card("Параметры хранилища",`<div class="nt ${net?"":"ok"}">${archOwnerLine(n)}</div>
    <div class="g" style="margin-top:10px">${archFld(n.id,"Имя","name",locName(n))}${pfw(n,"retentionDays",archFld(n.id,"Глубина, дней","days",n.days,"number","0 — без ограничения. Когда хранилище заполнено, сервер записывает новые записи поверх самых старых. Новый срок действует только на новые записи."))}
      ${fldRo("Тип",archKindLabel(n))}
      <div${pfa(n,"storage")}>${fldRo("Тип хранения",k==="bucket"?i18n("Облачное"):i18n((ARCH_STORAGE.find(x=>x[0]===n.storage)||ARCH_STORAGE[0])[1])).replace(/^<div>|<\/div>$/g,"")}<div class="bk-hint">${i18n("задают при создании, потом его нельзя изменить. Сервер размечает тома под этот тип")}</div></div>
      ${spec.archiveModes.length?`<div data-arch-mode${pfa(n,"recordMode")}><label>${i18n("Когда писать")}</label><select ${onEv("change",["archSet",`${n.id}`,"recordMode",onEv.value])}>${archModeOpts(spec,n.recordMode||"")}</select>${n.recordMode?"":`<small class="sub" data-arch-auto>${i18n(ARCH_AUTO_HINT)}</small>`}</div>`:""}
    </div>
    ${spec.serverWide?`<div class="nt">${i18n("Один на сервер. Работает со всеми камерами сервера. Привязывать камеры не нужно. Выключить его для одной камеры нельзя.")}</div>`:""}
    ${swCol([(spec.serverWide||spec.admits&&archNoCams(n)?"":spec.admits?`<div class="ln ln-sw" data-arch-admits${pfa(n,"admits")}><div>${i18n("Принимает записи")}</div><div class="sw ${n.admits===false?"":"on"}" ${onEv("click",["archAdmitsToggle",onEv.el,n.id])}></div></div>`:archNoCamsHtml(n)?"":`<div class="nt" data-arch-noadmit>${i18n("Камеры не записывают сюда видео. Здесь только копии отмеченных записей.")}</div>`),(spec.encryption?`<div class="ln ln-sw" data-needs="feature:archiveEncryption"${pfa(n,"encrypted")}><div>${i18n("Шифрование томов")}</div><div class="sw ${n.enc&&canEnc?"on":""} ${canEnc?"":"dis"}" ${canEnc?`${onEv("click",["archEncToggle",onEv.el,n.id])}`:""}></div></div>`:"")])}
    ${(()=>{const h=[!spec.serverWide&&spec.admits&&!archNoCams(n)&&n.admits===false?i18n("Хранилище не принимает записи: консоль не привязывает сюда новые камеры."):"",spec.encryption?(canEnc?i18n("Сервер шифрует тома по AES-256-GCM."):i18n("Шифрование томов есть только у объектного хранилища.")):""].filter(Boolean);return h.length?`<p class="sub" data-arch-sw-hint>${h.join(" ")}</p>`:""})()}
    <div class="mx" style="margin-top:10px">
      <button type="button" class="mc" ${onEv("click",["goTab","cams"])}><span>${i18n("Камер пишется")}</span><b>${cams.length}</b></button>
      <div class="mc"><span>${i18n("Томов")}</span><b>${vols.filter(v=>!v._new).length}</b></div>
      <div class="mc"><span>${i18n("Объём")}</span><b>${archSize(n)}</b></div>
      ${archUsedOff(n)?"":`<div class="mc"${pfa("volume","usedPercent")}><span>${i18n("Занято")}</span><b>${archUsed(n)}</b></div>`}
    </div>
    <p class="sub" style="margin-top:10px">${net?i18n("Камеры сетевого хранилища не закреплены за сервером. Любой сервер домена может записывать их видео.")
      :`${i18n("Сервер:")} <b>${escHtml(sv?locName(sv):"—")}</b>.${spec.recordModes.some(m=>m!=="backup")?` ${i18n("Камера получает сервер только через хранилище.")}`:""}`}</p>`)+
    (archNoWrite(vols.filter(v=>!v._new))?`<div class="nt bk-warn" data-arch-no-write>${lu("triangle-alert")} ${i18n("Сервер не пишет ни на один включённый том хранилища. Камеры этого хранилища не записываются. Добавить том или выключить «Только чтение» у тома.")}</div>`:"")+
    listCard({
      key:"avol:"+n.id,
      title:"Тома",
      items:vols,
      text:v=>[volLabel(v),v.size,volDesc(v)],
      row:v=>`<div class="it${v._new?" vol-new":""}" ${v._new?"":onEv("click",["pick",`${v.id}`])}><span>${ic("vol")}</span><span>${escHtml(volLabel(v))}${v._new?` <span class="tag vol-new-tag">${i18n("в плане")}</span>`:""}<small>${escHtml(volDesc(v))}${v.writeStopped&&v.enabled!==false&&!nodeFieldOff(v,"writeStopped")?` · ${i18n("только чтение")}`:""}${v._new?(v.rec?` · ${i18n("с записями, без форматирования")}`:""):volStateText(v)?` · <span class="${v.state==="error"||v.state==="broken"?"bk-bad":""}">${escHtml(volStateText(v))}</span>`:""}</small></span></div>`,
      empty:"Томов нет — записывать некуда",
      ph:"Путь, диск или бакет…",
      unit:"том|тома|томов",
      head:`<button type="button" class="btn s" data-needs="kind:volume/create" ${onEv("click",["addVolume",`${n.id}`])}>${lu("plus")}${i18n("Том")}</button>`
    })+
    `<p class="sub">${i18n(arcRules)}</p>`+heldCopyHtml(n);
}
// ── Карточка хранилища: Общий вид встроенных хранилищ ──
// Поля хранилища и тома пишутся в объект сразу — как и остальные карточки.
function archFld(id,label,k,v,type,hint){
  return`<div><label>${i18n(label)}</label><input type="${type||"text"}" value="${escHtml(v??"")}" ${onEv("input",["archSet",`${id}`,`${k}`,onEv.value,true])}>${hint?`<div class="bk-hint">${i18n(hint)}</div>`:""}</div>`;
}
function archSet(id,k,v,quiet){
  const a=archById(id);if(!a)return;
  if(k==="days")v=Math.max(0,Number(v)||0);
  if(k==="storage"&&v==="block")a.enc=false;
  if(k==="recordMode"&&!v)delete a.recordMode;else a[k]=v;
  setD(true);
  // Сменили тип хранения — тома локального хранилища меняют размещение:
  // у объектного это папка на диске, у блочного — файл в той же папке.
  if(k==="storage"&&archAddr(a)==="disk")archVols(a).forEach(x=>{
    if(v==="object"){if(x.mode!=="dir"){x.dir=x.dir||x.disk+"\\AxxonArchive";x.mode="dir"}}
    else if(x.mode==="dir"){x.mode="file";x.file=x.file||a.name+".afs"}
    x.name=volLabel(x);
  });
  if(k==="name")renderTree();
  if(!quiet)gear();
}
// «Только чтение»: сервер не пишет на том, старые записи видны. Поля нет — запись идёт
// Писать некуда: у хранилища есть включённые тома, и все они «только чтение»
function archNoWrite(vols){if(kindFieldOff("volume","writeStopped"))return false;const on=(vols||[]).filter(v=>v.enabled!==false);return on.length>0&&on.every(v=>v.writeStopped)}
// ── Карточка хранилища: Новое хранилище: сервер, тип, первый том ──
function archOwnerLine(a){
  const sv=archServer(a),dm=archDomain(a);
  if(sv)return`${i18n("Хранилище сервера")} <button type="button" class="as-link" ${onEv("click",["pick",`${sv.id}`])}>${escHtml(locName(sv))}</button>`;
  if(dm)return`${i18n("Сетевое хранилище домена")} <button type="button" class="as-link" ${onEv("click",["pick",`${dm.id}`])}>${escHtml(locName(dm))}</button> — ${i18n("доступно любому серверу домена. Запись не привязана к одному серверу.")}`;
  return i18n("Владелец не задан");
}
// ── Регистрация карточки (cardRegister, js/data-kinds.js) ──
cardRegister("vms.archive/1",{screen:"archive",tabs:arcTabs,base:arcFormBase});
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({archAdmitsToggle,archEncToggle,archNoCamsSrv,archSet});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {i18n,ic,locName,lu,onEv,onReg,tab} from "../js/boot.js";
import {cardRegister} from "../js/data-kinds.js";
import {kindFieldOff,nodeFieldOff,pfa,pfw} from "../js/schema-forms.js";
import {ARCH_AUTO_HINT,archAddr,archById,archCameras,archDomain,archIsNetwork,archKindLabel,archModeOpts,archNoCams,
  archRowOk,archServer,archSize,archSpec,archUsed,archVols,volDesc,volLabel,
  volStateText} from "../js/system-model.js";
import {ARCH_STORAGE} from "../js/automation-server.js";
import {escHtml,setD} from "../js/nav-toasts.js";
import {fldRo,hwJumpFlashSet,pick,renderTree} from "../js/tree.js";
import {card} from "../js/export-template.js";
import {archUsedOff} from "../js/arch-table.js";
import {gear} from "../js/card-tabs.js";
import {lanCardHtml,listCard} from "../js/tables.js";
import {swCol} from "../js/devices.js";
import {heldCopyHtml} from "../js/rules.js";
import {edgeArchHtml,edgeOn} from "../js/storage.js";
export {arcFormBase,archAdmitsToggle,archCanEncrypt,archEncToggle,archFld,archNoCamsHtml,archNoCamsSrv,archNoWrite,
  archOwnerLine,archSet,arcTabs};
