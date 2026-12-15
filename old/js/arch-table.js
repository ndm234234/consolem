// ── Срез «Хранилища»: таблица хранилищ места, выбранного в дереве ─────────
let archTbl={kind:"all",sort:"owner",desc:false};
function archScope(n){return slice==="arch"&&!!n&&(handOf(n,"domain")||(handOf(n,"server")&&!isUnallocated(n.id)))}
// Вкладка, которую пользователь выбрал в срезе у хранилища или у камеры без привязки:
// переход к другому объекту той же группы её сохраняет
const archSliceMem={};
function archSliceGroup(n){return!n||slice!=="arch"||archScope(n)?null:n.type==="archive"?"arch":archNoLink(n)?"rec":null}
function archSliceTab(n){if(!n||slice!=="arch")return null;if(archScope(n))return"stor";const g=archSliceGroup(n);return g?(tabMemPick(n,archSliceMem[g]&&{id:archSliceMem[g]})||g):null}
// Эти объекты остаются в срезе, даже когда их строки сейчас нет в дереве
function archStaysInSlice(n){return!!n&&(typeIn(n,["domain","archive","vol"])||(handOf(n,"server")&&!isUnallocated(n.id))||archNoLink(n))}
// Вошли с камеры или папки: показываем сервер этого объекта, иначе домен.
function archKeepSel(f){
  if(f&&(archScope(f.n)||f.n.type==="archive"||f.n.type==="vol"))return;
  const sv=f?srv(sel):null;
  selSet((sv&&!isUnallocated(sv.id)?sv.id:scopedDomains()[0]?.id)||domains[0]?.id||sel);
}
function archCreateBtn(n){return canCreateKind("archive")?`<button type="button" class="btn s" ${onEv("click",["addArchive",`${n.id}`])}>${lu("plus")}${i18n("Создать хранилище…")}</button>`:""}
function archTblItems(n){
  const list=handOf(n,"domain")?arch.filter(a=>archDomainId(a)===n.id):[...serverArchives(n.id),...domainArchives(domainOf(n.id)?.id)];
  return list.filter(matchesStatus);
}
// Неудачное чтение не повторяем на каждой перерисовке: она сама идёт после чтения
const archTblTried=new Set();
function archTblEnsure(n,list){
  const need=list.filter(a=>!archTblTried.has(a.id)&&((!hwDone.volumes&&!volsDone.has(a.id))||!archCamIds.has(a.id)));
  if(!need.length)return;
  need.forEach(a=>archTblTried.add(a.id));
  Promise.all(need.flatMap(a=>[volsEnsure(a).catch(()=>{}),archCamsLoad(a.id).catch(()=>{})])).then(()=>{
    need.forEach(a=>{if(archCamIds.has(a.id))archTblTried.delete(a.id)});
    if(app==="hw"&&slice==="arch"&&tab==="stor"&&sel===n.id){renderTreeSoon();gear()}
  });
}
function archUsedPct(a){return parseInt(archUsed(a),10)||0}
// Доля занятого у хранилища не известна: у всех томов нет usedPercent (правило 2 или absent без значения)
function archUsedOff(a){const v=archVols(a);return kindFieldOff("volume","usedPercent")||v.length>0&&v.every(x=>unitFieldAbsentOff("volume",x.id,"usedPercent"))}
function archTrouble(a){return archVols(a).some(v=>v.state==="error"||v.online===false)}
function archStateHtml(a){
  if(archTrouble(a))return`<span class="pf-st bad">${i18n("Ошибка тома")}</span>`;
  if(archVols(a).some(v=>v.state==="maint"))return`<span class="pf-st off">${i18n("Обслуживание")}</span>`;
  if(a.admits===false&&!nodeFieldOff(a,"admits"))return`<span class="pf-st off" data-tip="${i18n("Консоль не привязывает сюда новые камеры")}">${i18n("Не принимает")}</span>`;
  return`<span class="pf-st ok">${i18n("Работает")}</span>`;
}
function archOwnerCell(a,n){
  const ow=archOwner(a);if(!ow)return`<span class="as-sub">${i18n("Владелец не задан")}</span>`;
  const name=escHtml(locName(ow));
  return ow.id===n.id?name:`<button type="button" class="as-link" data-tip="${i18n("Открыть")}" ${onEv("click",onEv.stop,["pick",`${ow.id}`])}>${name}</button>`;
}
const ARCH_SORT={
  name:a=>locName(a),
  owner:a=>(a.server?"0":"1")+locName(archOwner(a)||{name:""}),
  used:a=>archUsedPct(a),
  days:a=>a.days??0,
  cams:a=>archCameras(a.id).length,
  state:a=>archTrouble(a)?0:a.admits===false?1:2
};
function archSort(k){if(archTbl.sort===k)archTbl.desc=!archTbl.desc;else{archTbl.sort=k;archTbl.desc=k==="used"}gear()}
function archTblKind(k,did){archTbl.kind=k;resetPage("astor:"+did);renderTree();gear()}
function archRowKey(id,e){
  if(e.key!=="Enter"||e.target.closest("button,a"))return;
  e.preventDefault();
  hwJumpFlashSet(true);pick(id);hwJumpFlashSet(false);
}
function archThHtml(k,label,num){
  const on=archTbl.sort===k;
  return`<th class="${num?"as-num":""}" aria-sort="${on?(archTbl.desc?"descending":"ascending"):"none"}"><button type="button" class="as-th ${on?"on":""} ${num?"as-num":""}" ${onEv("click",["archSort",k])}>${i18n(label)}${on?(archTbl.desc?" ↓":" ↑"):""}</button></th>`;
}
function archTableCard(n){
  const isDom=handOf(n,"domain"),title=isDom?"Хранилища домена":"Хранилища сервера",did=isDom?n.id:domainOf(n.id)?.id;
  if(did&&!archDomDone(did)){archDomLoad(did);return card(title,`<p class="sub">${i18n("Загрузка…")}</p>`)}
  const all=archTblItems(n);
  const own=all.filter(a=>!!a.server),netN=all.length-own.length,bad=all.filter(archTrouble);
  const pool=archTbl.kind==="srv"?own:archTbl.kind==="net"?all.filter(a=>!a.server):archTbl.kind==="bad"?bad:all;
  const sign=archTbl.desc?-1:1,val=ARCH_SORT[archTbl.sort];
  const items=[...pool].sort((x,y)=>{const a=val(x),b=val(y);return sign*(typeof a==="number"?a-b:String(a).localeCompare(String(b),"ru"))});
  const chip=(k,label,cnt,cls)=>`<button type="button" class="as-chip ${archTbl.kind===k?"on":""} ${cls||""}" aria-pressed="${archTbl.kind===k}" ${onEv("click",["archTblKind",k,`${n.id}`])}>${i18n(label)}<b>${cnt}</b></button>`;
  const chips=`<div class="as-chips">${chip("all","Все",all.length)}${chip("srv",isDom?"На серверах":"Этого сервера",own.length)}${chip("net",isDom?"Сетевые":"Сетевые домена",netN)}${bad.length?chip("bad","С ошибками",bad.length,"warn"):""}</div>`;
  // Отбор ничего не дал: кнопки отбора остаются, иначе из пустого отбора не выйти.
  if(!items.length){
    const why=all.length?"Нет хранилищ, которые подходят под отбор":statusFilts.size?"Нет хранилищ с выбранным статусом":isDom?"В домене нет хранилищ":"Хранилищ нет. Камеры сервера не записывают видео";
    return card(title,`${all.length||statusFilts.size?chips:""}<p class="sub">${i18n(why)}</p>`);
  }
  const shown=[];
  const tsKey="astor:"+n.id;
  const head=()=>`<thead><tr><th class="ts-td">${tsHead(tsKey,shown.map(a=>a.id),items.map(a=>a.id))}</th>${archThHtml("name","Хранилище")}${archThHtml("owner","Владелец")}${archThHtml("used","Занято")}${archThHtml("days","Срок",1)}${archThHtml("cams","Камер",1)}${archThHtml("state","Состояние")}</tr></thead>`;
  const html=listCard({
    key:"astor:"+n.id,
    title,
    items,
    text:a=>[locName(a),locName(archOwner(a)||{name:""}),archKindTag(a),...archVols(a).map(v=>v.disk)],
    mid:()=>chips,
    wrap:rows=>{const th=head();return`${tsBanner(tsKey)}<table class="as-tbl">${th}<tbody>${rows}</tbody></table>`},
    row:a=>{
      shown.push(a);
      const u=archUsedPct(a);
      return`<tr tabindex="0" class="${tsOn(a.id)?"ts-on":""}" ${onEv("click",["pick",`${a.id}`])} ${onEv("keydown",["archRowKey",`${a.id}`,onEv.event])}>
        <td class="ts-td">${tsChk(a.id,locName(a))}</td>
        <td class="as-nm"><span class="as-name" data-tip="${escHtml(locName(a))} · ${escHtml(archKindLabel(a))}">${archIcon(a)}<span>${escHtml(locName(a))}</span></span></td>
        <td data-tip="${escHtml(locName(archOwner(a)||{name:""}))}">${archOwnerCell(a,n)}</td>
        <td>${archUsedOff(a)?`<span class="as-num">${archSize(a)}</span>`:`<span class="as-use"><span class="as-bar ${u>=90?"bad":u>=75?"warn":""}"><i style="width:${u}%"></i></span><span class="as-num">${u}% ${i18n("из")} ${archSize(a)}</span></span>`}</td>
        <td class="as-num">${a.days!=null&&!nodeFieldOff(a,"retentionDays")?`${a.days} ${i18n("дн.")}`:"—"}</td>
        <td class="as-num">${archCameras(a.id).length}</td>
        <td>${archStateHtml(a)}</td>
      </tr>`;
    },
    ph:"Имя, сервер или диск…",
    unit:"хранилище|хранилища|хранилищ"
  });
  archTblEnsure(n,hwDone.archives?all:shown);
  return html;
}
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({archRowKey,archSort,archTblKind});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,i18n,locName,lu,onEv,onReg,sel,selSet,slice,statusFilts,tab} from "./boot.js";
import {canCreateKind,domains,handOf,typeIn} from "./data-kinds.js";
import {hwDone,kindFieldOff,nodeFieldOff,unitFieldAbsentOff} from "./schema-forms.js";
import {arch,archCameras,archCamIds,archCamsLoad,archDomainId,archIcon,archKindLabel,archKindTag,archOwner,archSize,
  archUsed,archVols,domainArchives,scopedDomains,serverArchives} from "./system-model.js";
import {domainOf,isUnallocated,srv} from "./automation-server.js";
import {matchesStatus} from "./net-poll.js";
import {escHtml} from "./nav-toasts.js";
import {hwJumpFlashSet,pick,renderTree,renderTreeSoon,volsDone,volsEnsure} from "./tree.js";
import {card} from "./export-template.js";
import {archDomDone,archDomLoad,archNoLink} from "./tree-slices.js";
import {gear,tabMemPick} from "./card-tabs.js";
import {resetPage} from "./pager.js";
import {listCard} from "./tables.js";
import {tsBanner,tsChk,tsHead,tsOn} from "./shell.js";
export {ARCH_SORT,archCreateBtn,archKeepSel,archOwnerCell,archRowKey,archScope,archSliceGroup,archSliceMem,
  archSliceTab,archSort,archStateHtml,archStaysInSlice,archTableCard,archTbl,archTblEnsure,archTblItems,archTblKind,
  archTblTried,archThHtml,archTrouble,archUsedOff,archUsedPct};
