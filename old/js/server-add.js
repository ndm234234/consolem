// ── Добавить серверы: из сети и по адресам ──
// Окно одно: серверы из сети и серверы по адресам — строки одного списка с одной кнопкой.
// Шагов и «Назад» нет: поле адресов всегда на виду и не очищается, опросил не то — поправил и опросил снова.
// Адреса серверов приходят таблицей, поэтому поле принимает весь список сразу.
function srvDid(){return wizd.domain||domains[0]?.id}
function ipBulkText(){
  const el=document.getElementById("wizIps");
  return el?el.value:(wizd.ipText||"");
}
function ipTextSet(el){
  wizd.ipText=el.value;
  el.rows=Math.min(4,el.value.split("\n").length);
}
// Enter — искать, Shift+Enter — новая строка
function ipBulkKey(e){if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();runIpProbe()}}
function runIpProbe(){
  if(wizd.ipBusy)return;
  const w=wizd,text=ipBulkText();
  w.ipText=text;
  const{targets,bad,over}=parseIpTargets(text);
  w.ipBad=bad;
  w.ipMsg=!targets.length&&!bad.length?i18n("Указать адреса серверов"):over?`${i18n("Консоль опрашивает за один раз не больше")} ${IP_SCAN_LIMIT} ${i18n("адресов")}`:"";
  if(!targets.length){wd();return}
  // Отвечает ли адрес и заведён ли уже такой сервер — знает система: команда probe вида сервера (POST /kinds/{вид}/actions/probe;
  // вид — любой вид экрана сервера, который её объявил)
  const pk=screenActionKind("server","probe");
  if(!pk){w.ipMsg=i18n("Система не может опросить адреса. Серверы появляются сами");wd();return}
  w.ipBusy=true;wd();
  kindAction(pk,"probe",{targets:targets.map(t=>({ip:t.ip,port:t.port}))}).then(res=>{
    if(wizd!==w)return;
    w.ipRows=res.items.map(r=>({key:r.ip+":"+r.port,ip:r.ip,port:r.port,status:r.status,serverId:r.serverId,domain:domainById(r.domainId),added:false}));
    if(!w.ipPick)w.ipPick=new Set();
    // Адрес ввели нарочно: найденное отмечено сразу
    w.ipRows.filter(r=>r.status==="found").forEach(r=>w.ipPick.add(r.key));
    w.ipPhase="done";
    w.ipFail={};
    // Фильтр списка не должен прятать только что найденное
    delete listQ[srvKey()];
    resetPage(srvKey());
  }).catch(e=>{w.ipMsg=problemText(e)}).finally(()=>{w.ipBusy=false;if(wizd===w)wd()});
}
function ipClear(){
  (wizd.ipRows||[]).forEach(r=>wizd.ipPick.delete(r.key));
  wizd.ipRows=null;wizd.ipPhase=null;wizd.ipBad=[];wizd.ipMsg="";
  wd();
}
function srvKey(){return"srvadd:"+srvDid()}
// В сети — без тех, что уже показаны строкой опроса: один сервер — одна строка
function srvNetRows(){
  const known=new Set((wizd.ipRows||[]).map(r=>r.serverId).filter(Boolean));
  return unallocDisplayList(srvDid()).filter(r=>!known.has(r.id)).map(r=>({key:"srv:"+r.id,serverId:r.id,ip:r.ip,port:r.port,name:r.name,cls:r.cls,status:"found",added:r.added,net:true}));
}
function srvRowOffline(r){return servers.find(x=>x.id===r.serverId)?.online===false}
function srvRowName(r){return r.name||servers.find(x=>x.id===r.serverId)?.name||r.ip}
function srvRows(){
  return listFound({key:srvKey(),items:[...(wizd.ipRows||[]),...srvNetRows()],text:r=>[srvRowName(r),r.ip]});
}
function ipRowAddable(r){return r.status==="found"&&!r.added&&!lnkHas(r.serverId)&&(!!r.serverId||canCreateKind("server"))}
function ipRowsAddable(){return srvRows().filter(ipRowAddable)}
function ipPicked(){const set=wizd.ipPick||new Set();return ipRowsAddable().filter(r=>set.has(r.key))}
function toggleIpPick(key,on){
  if(!wizd.ipPick)wizd.ipPick=new Set();
  if(on)wizd.ipPick.add(key);else wizd.ipPick.delete(key);
  if(wizd.ipFail)delete wizd.ipFail[key];
  wd();
}
function toggleIpRow(key){toggleIpPick(key,!wizd.ipPick?.has(key))}
function toggleIpPickAll(on){
  wizd.ipPick=new Set(on?ipRowsAddable().map(r=>r.key):[]);
  wd();
}
function wizLive(w){return wizd===w&&document.getElementById("wiz").classList.contains("open")}
// okIds — чьи отпечатки уже сверены. Заведённый на повторном проходе в них не входит и сверяется отдельно
async function addProbedServers(okIds){
  const w=wizd,list=ipPicked();
  if(w.ipAdding)return;
  if(!list.length){toast("Ничего не выбрано");return}
  const did=srvDid();
  w.ipFail={};w.ipAdding=true;wd();
  const release=()=>{w.ipAdding=false;if(wizd===w)wd()};
  // Новый адрес сначала заводится (нераспределённым), затем встаёт в домен
  for(const r of list){
    if(r.serverId)continue;
    try{const[u]=await unitsCreate([{kind:kindToCreate("server",null),domainId:did,properties:{ip:r.ip,port:r.port}}]);hwApplyServer(unitRec(u));r.serverId=u.uid}
    catch(e){w.ipFail[r.key]=problemText(e)}
  }
  // Окно закрыли, пока заводили: заведённые остаются нераспределёнными, без просмотра в домен их не ставим
  if(!wizLive(w)){release();return}
  const srv=r=>servers.find(x=>x.id===r.serverId);
  list.filter(r=>r.serverId&&!srv(r)).forEach(r=>{w.ipFail[r.key]=i18n("Сервер не найден")});
  const ready=list.filter(srv);
  const unseen=ready.map(srv).filter(x=>x.fingerprint&&!okIds?.has(x.id));
  if(unseen.length){
    release();
    askFingerprints(unseen,()=>addProbedServers(new Set([...(okIds||[]),...unseen.map(x=>x.id)])));
    return;
  }
  let n=0,m=0;
  try{
    const res=ready.length?await serversAssign(ready.map(r=>({s:srv(r),domainId:did,allocated:true,gate:true}))):{done:[],failed:[],waiting:[]};
    res.done.forEach(placeInDomain);
    n=res.done.length;m=res.waiting.length;
    res.waiting.forEach(x=>{const r=ready.find(y=>y.serverId===x.uid);if(r)w.ipPick.delete(r.key)});
    srvLicLoad(did,true);
    const doneIds=new Set(res.done.map(x=>x.id));
    ready.filter(r=>doneIds.has(r.serverId)).forEach(r=>{r.added=true;w.ipPick.delete(r.key)});
    res.failed.forEach(f=>{
      const r=ready.find(x=>x.serverId===f.serverId);
      if(r)w.ipFail[r.key]=problemText(f.code,servers.find(x=>x.id===f.serverId));
    });
  }catch(e){toast(problemText(e))}
  const bad=Object.keys(w.ipFail).length;
  if(m)toast(bad?bridgeT("Добавлено серверов: {n} · ждут связи: {m} · не добавлено: {k}",{n,m,k:bad}):bridgeT("Добавлено серверов: {n} · ждут связи: {m}",{n,m}));
  else if(n||bad)toast(bad?`${i18n("Добавлено серверов")}: ${n} · ${i18n("не добавлено")}: ${bad}`:n===1?"Сервер добавлен":`Добавлено серверов: ${n}`);
  release();
  // Всё добавилось или ждёт связи — мастеру больше нечего показать. Что не добавилось, остаётся на проверке с причиной
  if((n||m)&&!bad){wzDrop("srv");if(wizLive(w)){closeWizard();paint()}}
}
function srvAddrHtml(){
  if(!screenActionOn("server","probe"))return"";
  const msg=[wizd.ipMsg,(wizd.ipBad||[]).length?`${i18n("Не распознано")}: ${wizd.ipBad.join(", ")}`:""].filter(Boolean).join(". ");
  return`<div class="srv-addr">
    <label class="srv-lbl" for="wizIps">${i18n("Адреса серверов")}</label>
    <div class="srv-addr-row">
      <textarea class="ip-bulk-ta" id="wizIps" rows="${Math.min(4,(wizd.ipText||"").split("\n").length)}" spellcheck="false" placeholder="10.30.0.12, 10.30.0.20-40, 10.30.1.0/24" ${onEv("input",["ipTextSet",onEv.el])} ${onEv("keydown",["ipBulkKey",onEv.event])}>${escHtml(wizd.ipText||"")}</textarea>
      <button type="button" class="btn" ${wizd.ipBusy?`data-loading aria-busy="true" aria-disabled="true"`:""} ${onEv("click",["runIpProbe"])}>${i18n(wizd.ipBusy?"Опрашиваем…":"Найти")}</button>
    </div>
    ${msg?`<p class="srv-bad" role="alert">${escHtml(msg)}</p>`:`<p class="srv-hint">${i18n("IP, диапазон или подсеть, можно списком. Порт указывают через двоеточие. Порт по умолчанию — 20111.")}</p>`}
  </div>`;
}
function srvRowHtml(r){
  const on=ipRowAddable(r),fail=wizd.ipFail?.[r.key];
  const chk=on?`<span class="unalloc-chk"><input type="checkbox" aria-label="${escHtml(i18n("Выбрать")+" "+(r.ip||srvRowName(r)))}" ${wizd.ipPick?.has(r.key)?"checked":""} ${onEv("click",onEv.stop)} ${onEv("change",["toggleIpPick",`${r.key}`,onEv.checked])}></span>`:`<span class="unalloc-chk"></span>`;
  const sub=[r.ip&&srvRowName(r)!==r.ip?r.ip:"",r.port&&r.port!==20111?`${i18n("порт")} ${r.port}`:"",r.cls?i18n(r.cls==="camera"?"камера":"сервер"):""].filter(Boolean).join(" · ");
  const go=id=>`<button type="button" class="btn s" ${onEv("click",onEv.stop,["goAddedServer",`${id}`])}>${i18n("Перейти")}</button>`;
  const cls={found:"ok",dead:"dead","in-domain":"dup"};
  const st=r.added?`<span class="unalloc-added"><span class="unalloc-added-st">${i18n("Добавлен")}</span>${go(r.serverId)}</span>`
    :lnkHas(r.serverId)?`<span class="ip-st dup">${i18n("Ждёт связи")}</span>`
    :fail?`<span class="ip-st bad">${escHtml(fail)}</span>`
    :r.status==="in-domain"?`<span class="unalloc-added"><span class="ip-st dup">${escHtml(probeLabel(r))}</span>${go(r.serverId)}</span>`
    :r.status==="found"&&!r.serverId&&!canCreateKind("server")?`<span class="ip-st dead">${i18n("Здесь нельзя добавить сервер по адресу")}</span>`
    :r.net?"":`<span class="ip-st ${cls[r.status]||""}">${escHtml(probeLabel(r))}</span>`;
  return`<div class="it${on?"":" srv-off"}"${on?` ${onEv("click",["toggleIpRow",`${r.key}`])}`:""}>${chk}<span>${ic("server")}</span>
    <span style="flex:1;min-width:0">${escHtml(srvRowName(r))}${sub?`<small>${escHtml(sub)}</small>`:""}</span>${st}</div>`;
}
function srvListHtml(){
  const did=srvDid(),key=srvKey(),rows=srvRows();
  const probed=wizd.ipRows||[],netAll=srvNetRows(),page=pageSlice(key,rows);
  const pAddr=page.filter(r=>!r.net),pNet=page.filter(r=>r.net);
  const counts=["found","in-domain","dead"].map(k=>{
    const n=probed.filter(r=>r.status===k).length;
    return n?`${escHtml(probeLabel({status:k,domain:{name:"…"}}).replace(/ «…»$/,"")).toLowerCase()}: ${n}`:"";
  }).filter(Boolean).join(", ");
  const addrCap=`<div class="srv-cap"><b>${i18n("По адресам")}</b><span>${i18n("опрошено")} ${probed.length}${counts?` · ${counts}`:""}</span><button type="button" class="ch-act" ${onEv("click",["ipClear"])}>${i18n("Убрать")}</button></div>`;
  const netCap=`<div class="srv-cap"><b>${i18n("В сети")}</b><span>${netAll.length||""}</span><button type="button" class="ch-act" data-tip="${i18n("Обновить список")}" ${onEv("click",["refreshUnallocInWizard",`${did}`])}>${lu("refresh-cw")}${i18n("Обновить")}</button></div>`;
  const q=(listQ[key]||"").trim();
  const netEmpty=!netAll.length&&!q?`<p class="srv-empty">${i18n(screenActionOn("server","probe")?"Консоль не нашла серверы в сети. Ввести адреса выше.":"Консоль не нашла серверы в сети.")}</p>`:"";
  const none=q&&!rows.length?`<p class="srv-empty">${i18n("Ничего не найдено")}</p>`:"";
  const showNet=pNet.length||!netAll.length;
  return(pAddr.length?addrCap+pAddr.map(srvRowHtml).join(""):"")
    +(showNet&&!none?netCap+pNet.map(srvRowHtml).join("")+netEmpty:"")+none;
}
function srvHeadHtml(){
  const did=srvDid(),key=srvKey(),how="unalloc:"+did,add=ipRowsAddable(),picked=ipPicked().length;
  const total=(wizd.ipRows||[]).length+srvNetRows().length;
  if(!total)return"";
  const box=`<label class="unalloc-all"><input type="checkbox" ${add.length&&picked===add.length?"checked":""} ${add.length?"":"disabled"} ${onEv("change",["toggleIpPickAll",onEv.checked])}><span>${i18n("Выбрать все")}</span></label>`;
  return`<div class="srv-hd">${box}${total>6||(listQ[key]||"").trim()?listSearchHtml(key,"Имя или IP в списке…",how):""}</div>`;
}
function renderServerAdd(){
  const did=srvDid(),key=srvKey(),how="unalloc:"+did,n=ipPicked().length,wbd=document.getElementById("wbd"),st=viewState(wbd);
  if(wizd.srvStep&&!n&&!wizd.ipAdding)wizd.srvStep=0;
  const step=wizd.srvStep||0,wn=document.getElementById("wn"),wb=document.getElementById("wb");
  const ch=wizChromeSync("srv"+step,"l");
  document.getElementById("wizDr").classList.toggle("server-add",!step);
  document.getElementById("wst").innerHTML=wzBarHtml(SRV_STEPS,step,i=>!i||n>0,["wizStepGo"],true);
  wb.style.display=step?"":"none";wb.textContent=i18n("Назад");
  wn.textContent=step?`${i18n("Добавить")} ${n} ${i18n(plural(n,"сервер|сервера|серверов"))}`:i18n("Далее");
  // F89: в лицензии нет места или отмечено больше свободных мест — кнопка неактивна, причина в подвале
  const why=srvLicWhy(did,ipPicked());
  wn.disabled=!n||!!wizd.ipAdding||!!why;
  if(why)wn.dataset.tip=why;else delete wn.dataset.tip;
  document.getElementById("wizFoot").classList.toggle("wiz-lic",!!why);
  document.getElementById("wizFoot").innerHTML=why?`${lu("triangle-alert")} <span class="srv-lic-why">${escHtml(why)}</span> <button type="button" class="ch-act" ${onEv("click",["srvLicOpen"])}>${i18n("Открыть лицензии")}</button>`
    :escHtml(n?`${i18n("Выбрано")} ${n} · ${i18n("в домен")} «${locName(domainById(did)||{})}»`:`${i18n("Отметить серверы или ввести адреса")} · ${i18n("в домен")} «${locName(domainById(did)||{})}»`);
  if(step){
    wbd.innerHTML=srvCheckHtml(did);
  }else{
    const shown=srvRows();
    wbd.innerHTML=`${lnkHost(did)}${srvAddrHtml()}${srvHeadHtml()}<div class="srv-list">${srvListHtml()}</div>`
      +(shown.length?`<div class="tfoot tfoot-flat">${pagerHtml(key,shown.length,how,"сервер|сервера|серверов")}</div>`:"");
    restoreView(wbd,st);
  }
  ch.fit();
  if(wizd.ipFocus){wizd.ipFocus=false;document.getElementById("wizIps")?.focus()}
  wzSave("srv");
}
// Последний шаг и есть план: ничего ещё не добавлено, здесь видно всё, что произойдёт
function srvCheckHtml(did){
  const list=ipPicked(),fail=wizd.ipFail||{};
  const tr=list.map((r,i)=>`<tr><td class="bk-num">${i+1}</td><td>${escHtml(srvRowName(r))}</td><td>${escHtml(r.ip||"—")}${r.port?`:${r.port}`:""}</td><td>${i18n(r.net?"Из сети":"По адресу")}</td><td>${fail[r.key]?`<span class="dl-warn">${lu("triangle-alert",11)} ${escHtml(fail[r.key])}</span>`:srvRowOffline(r)?(can("feature:moveWaitLink")?i18n("Нет связи: войдёт в домен, когда появится связь"):`${i18n("Нет связи")} · ${i18n("будет добавлен")}`):i18n("будет добавлен")}</td></tr>`).join("");
  return`<p class="dc-total"><b>${list.length}</b> ${i18n(plural(list.length,"сервер|сервера|серверов"))} ${i18n("в домен")} <b>«${escHtml(locName(domainById(did)||{}))}»</b></p>
    <table class="bk-table"><thead><tr><th>#</th><th>${i18n("Сервер")}</th><th>${i18n("Адрес")}</th><th>${i18n("Откуда")}</th><th>${i18n("Что будет")}</th></tr></thead><tbody>${tr}</tbody></table>
    <p class="sub dc-note">${i18n("Перед добавлением консоль покажет отпечатки сертификатов каждого нового сервера для сравнения.")}</p>`;
}
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({ipBulkKey,ipClear,ipTextSet,runIpProbe,toggleIpPick,toggleIpPickAll,toggleIpRow});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {i18n,ic,locName,lu,onEv,onReg} from "./boot.js";
import {can,canCreateKind,domains,kindAction,kindToCreate,screenActionKind,screenActionOn,servers,unitRec,
  unitsCreate} from "./data-kinds.js";
import {hwApplyServer,problemText} from "./schema-forms.js";
import {bridgeT} from "./subsystem-pages.js";
import {lnkHas,lnkHost,srvLicLoad,srvLicWhy} from "./system-model.js";
import {askFingerprints,placeInDomain,serversAssign,srv,unallocDisplayList} from "./automation-server.js";
import {domainById} from "./drafts.js";
import {IP_SCAN_LIMIT,parseIpTargets,probeLabel} from "./net-poll.js";
import {escHtml,toast} from "./nav-toasts.js";
import {restoreView,viewState} from "./tree.js";
import {pagerHtml,pageSlice,plural,resetPage} from "./pager.js";
import {listFound,listQ,listSearchHtml} from "./tables.js";
import {wzBarHtml,wzDrop,wzSave} from "./detector-wizard.js";
import {closeWizard,wizd} from "./journal.js";
import {SRV_STEPS,wd,wizChromeSync} from "./add-wizard.js";
import {paint} from "./paint.js";
export {addProbedServers,ipBulkKey,ipBulkText,ipClear,ipPicked,ipRowAddable,ipRowsAddable,ipTextSet,renderServerAdd,
  runIpProbe,srvAddrHtml,srvCheckHtml,srvDid,srvHeadHtml,srvKey,srvListHtml,srvNetRows,srvRowHtml,srvRowName,
  srvRowOffline,srvRows,toggleIpPick,toggleIpPickAll,toggleIpRow,wizLive};
