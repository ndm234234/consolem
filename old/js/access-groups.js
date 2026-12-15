// ── Группы пользователей и каталоги ──
// Группа — только люди и роли: своих прав и вложенности у неё нет. Состав
// ведёт либо администратор, либо синхронизация с каталогом (LDAP/AD): тогда он
// только для чтения. Роли группы получают все участники, включая будущих;
// пользователь получает роли своих групп плюс личные, доступ — наибольший.
const ACC_TZN={"Europe/Moscow":"Москва","Europe/Kaliningrad":"Калининград","Asia/Yekaterinburg":"Екатеринбург","Asia/Novosibirsk":"Новосибирск","Asia/Vladivostok":"Владивосток","UTC":"UTC"};
const ACC_WD=["пн","вт","ср","чт","пт","сб","вс"];
const ACC_GTABS=[["gmem","Состав"],["grl","Роли"],["ghist","История"]];
const ACC_CTABS=[["cconn","Подключение"],["csch","Расписание"],["cgrp","Группы каталога"]];
const ACC_GFILT=[["all","Все"],["manual","Вручную"],["dir","Из каталога"],["noroles","Без ролей"],["nomem","Без участников"],["err","Ошибка синхронизации"]];
function accCats(st){return(st||accSt()).cats||[]}
function accCat(id,st){return accCats(st).find(c=>c.id===id)||null}
function accBoth(fn){[accSrv(),accSt()].forEach(fn)}
function accUGMatch(g,f){
  switch(f){case"manual":return!g.src;case"dir":return!!g.src;case"noroles":return!g.roles.length;case"nomem":return!g.members.length;case"err":return g.src?.status==="err";default:return true}
}
// Группа против сервера: новая, удалённая и изменённая в черновике.
function accUGDiff(gid){
  const a=accUG(gid),b=accUG(gid,accSrv());
  if(!a||!b)return true;
  const k=g=>({n:g.n,c:g.comment||"",r:g.roles,u:g.until||"",m:g.members,s:g.src?1:0});
  return accCanon(k(a))!==accCanon(k(b));
}
function accSyncAgo(t){
  if(!t)return i18n("никогда");
  const m=Math.max(0,Math.round((Date.now()-new Date(t.replace(" ","T")))/6e4));
  if(m<1)return i18n("только что");
  if(m<60)return`${m} ${i18n("мин назад")}`;
  const h=Math.floor(m/60);
  if(h<24)return`${h} ${plural(h,"час|часа|часов")} ${i18n("назад")}`;
  const d=Math.floor(h/24);
  return`${d} ${plural(d,"день|дня|дней")} ${i18n("назад")}`;
}
function accSyncHtml(o){
  if(!o)return`<span class="sub">—</span>`;
  if(o.status==="run")return`<span class="acc-sync run">${i18n("идёт…")}</span>`;
  if(o.status==="err")return`<span class="acc-sync err" data-tip="${escHtml(o.msg||"")}">${i18n("ошибка")} ${accSyncAgo(o.at)}</span>`;
  if(o.status==="never")return`<span class="acc-sync never">${i18n("не выполнялась")}</span>`;
  return`<span class="acc-sync ok">${accSyncAgo(o.at)}</span>`;
}
function accSchedText(s){
  const days=s.every==="week"?[...s.days].sort():[1,2,3,4,5,6,7];
  return`${days.length===7?i18n("каждый день"):days.map(x=>i18n(ACC_WD[x-1])).join(", ")} ${i18n("в")} ${s.at} (${i18n(ACC_TZN[s.tz]||s.tz)})`;
}
function accNextRun(s){
  const now=accNow();
  for(let i=0;i<=7;i++){
    const d=new Date();d.setDate(d.getDate()+i);
    if(s.every==="week"&&!s.days.includes((d.getDay()+6)%7+1))continue;
    const t=`${accIso(i)} ${s.at}`;if(t>now)return t;
  }
  return"";
}
function accSrcChip(g){
  return g.src?`<span class="acc-chip sm acc-src cat" data-tip="${i18n("Состав приходит из каталога. Изменить состав можно только в каталоге")}">${i18n("каталог")} ${escHtml(accCat(g.src.cat)?.n||g.src.cat)}</span>`
    :`<span class="acc-chip sm acc-src man" data-tip="${i18n("Состав ведёт администратор")}">${i18n("вручную")}</span>`;
}
function accGRoleChips(g){
  return g.roles.length?g.roles.map(id=>`<span class="acc-chip sm"><button type="button" class="lk" ${onEv("click",onEv.stop,["accGo",`role:${id}`,"global"])}>${escHtml(accRoleName(id))}</button></span>`).join(""):`<span class="acc-bad">${i18n("нет")}</span>`;
}
function accGUntilText(g){
  if(!g.roles.length)return`<span class="sub">—</span>`;
  if(!g.until)return`<span class="sub">${i18n("бессрочно")}</span>`;
  return accDays(g.until)<0?`<span class="acc-bad">${i18n("истёк")} ${accFmt(g.until)}</span>`:`${i18n("до")} ${accFmt(g.until)}`;
}
function accGLink(id){return`<button type="button" class="lk" ${onEv("click",onEv.stop,["accGo",`ug:${id}`])}>${escHtml(accUGName(id))}</button>`}
// Откуда у пользователя роль: напрямую, через группу или и то и другое.
function accViaHtml(e){
  const gs=[...(e.via?[e.via]:[]),...e.alsoVia];
  if(!e.via)return i18n("напрямую")+(gs.length?` · ${i18n(gs.length>1?"и через группы":"и через группу")} ${gs.map(id=>accGLink(id)).join(", ")}`:"");
  return`${i18n(gs.length>1?"через группы":"через группу")} ${gs.map(id=>accGLink(id)).join(", ")}`;
}
// Что потеряют люди, если применить правку к копии черновика: роли, вход и
// учётные записи, созданные синхронизацией. Считается тем же расчётом, что и вход.
function accLoss(mutate){
  const a=accSt(),b=accClone(a);mutate(b);accResolveAll(b);
  const bu=new Map(b.users.map(u=>[u.id,u])),roles=new Map();let users=0,noSign=0;
  a.users.forEach(u=>{
    const v=bu.get(u.id),ra=accUserRoles(u,true,a),rb=v?accUserRoles(v,true,b):[];
    const lost=ra.filter(id=>!rb.includes(id));
    if(lost.length){users++;lost.forEach(id=>roles.set(id,(roles.get(id)||0)+1))}
    if(accUserSignIn(u,a)&&!(v&&accUserSignIn(v,b)))noSign++;
  });
  const orphan=a.users.filter(u=>{const v=u.synced&&bu.get(u.id);return v&&!v.synced&&!accGroupsOf(v,b).length}).length;
  return{users,roles:[...roles].sort((x,y)=>y[1]-x[1]),noSign,removed:a.users.length-b.users.length,orphan};
}
function accLossHtml(l){
  const p=[];
  if(l.roles.length)p.push(`<p>${i18n("Роли потеряют")} ${accWho(l.users)}: ${l.roles.map(([id,n])=>`«${escHtml(accRoleName(id))}» — ${n}`).join(", ")}</p>`);
  if(l.noSign)p.push(`<p><b>${accWho(l.noSign)}</b> ${i18n(plural(l.noSign,"потеряет вход в систему|потеряют вход в систему|потеряют вход в систему"))}</p>`);
  if(l.removed)p.push(`<p>${l.removed} ${i18n(plural(l.removed,"учётная запись, созданная синхронизацией и не использовавшаяся, будет удалена|учётные записи, созданные синхронизацией и не использовавшиеся, будут удалены|учётных записей, созданных синхронизацией и не использовавшихся, будут удалены"))}</p>`);
  if(l.orphan)p.push(`<p>${l.orphan} ${i18n(plural(l.orphan,"учётная запись останется|учётные записи останутся|учётных записей останутся"))} ${i18n("без группы")}</p>`);
  if(!p.length)p.push(`<p class="sub">${i18n("Все пользователи сохранят свои роли")}</p>`);
  return p.join("");
}
// Убирает группу из копии состояния вместе с пользователями, которых для неё
// создала синхронизация и которые больше нигде не нужны.
function accUGRemove(st,gid){
  st.groups=st.groups.filter(x=>x.id!==gid);
  const keep=new Set(st.groups.flatMap(x=>x.members)),gone=new Set();
  // Удаляем только то, что синхронизация создала и никто не использовал; остальные остаются обычными LDAP-пользователями.
  st.users.forEach(u=>{if(u.synced!==gid)return;if(!u.roles.length&&!keep.has(u.id)&&!u.last&&u.login!==ACC_ME)gone.add(u.id);else delete u.synced});
  accDropUsers(st,gone);
}

// ── Список групп ──
let accUGFilt="all";
function accUGFiltSet(v){accUGFilt=v;resetPage("accug");accUI()}
function accUGroupsUI(){
  const all=accGroupsAll();
  const chips=ACC_GFILT.filter(([id])=>can("feature:accessCatalogs")||(id!=="dir"&&id!=="err"&&id!=="manual")).map(([id,t])=>{const n=all.filter(g=>accUGMatch(g,id)).length;
    return`<button type="button" class="acc-filt ${accUGFilt===id?"on":""}" ${n||id==="all"?"":"disabled"} ${onEv("click",["accUGFiltSet",id])}>${i18n(t)} <b>${n}</b></button>`}).join("");
  const items=all.filter(g=>accUGMatch(g,accUGFilt));
  const body=listCard({key:"accug",how:"acc",title:"Группы пользователей",items,
    text:g=>[g.n,g.comment,g.src?.dn,accCat(g.src?.cat)?.n,...g.roles.map(id=>accRoleName(id))],
    row:g=>`<tr class="click" ${onEv("click",["accGo",`ug:${g.id}`])}><td><button type="button" class="lk">${escHtml(g.n)}</button> ${accSrcChip(g)}${accUGDiff(g.id)?` <span class="acc-mod">●</span>`:""}${g.comment?`<small class="acc-cmt">${escHtml(g.comment)}</small>`:""}</td>
      <td><button type="button" class="lk" ${onEv("click",onEv.stop,["accGo",`ug:${g.id}`,"gmem"])}>${g.members.length}</button></td>
      <td>${accGRoleChips(g)}</td><td>${accGUntilText(g)}</td>${can("feature:accessCatalogs")?`<td>${g.src?accSyncHtml(g.src):`<span class="sub">—</span>`}</td>`:""}</tr>`,
    wrap:rows=>`<table class="acc-tbl"><tr><th>${i18n("Группа")}</th><th>${i18n("Участники")}</th><th>${i18n("Роли")}</th><th>${i18n("Срок")}</th>${can("feature:accessCatalogs")?`<th>${i18n("Синхронизация")}</th>`:""}</tr>${rows}</table>`,
    ph:"Поиск по названию, каталогу и роли",unit:"группа|группы|групп",empty:all.length?"Таких групп нет":"Групп нет"});
  paintMain(mainHd("",i18n("Права"),ACC_SUB,accListTabs(),accActsHtml()+`${can("feature:accessCatalogs")?`<button type="button" class="btn s" ${onEv("click",["accGo","cats"])}>${i18n("Каталоги")}</button>`:""}<button type="button" class="btn s pri" ${onEv("click",["accUgOpen"])}>${i18n("Новая группа пользователей")}</button>`)
    +`<div class="sc"><p class="acc-hint">${i18n("Группа пользователей — это только список людей и ролей. У группы нет своих прав. Участники получают роли группы вместе с личными ролями. Консоль вычисляет доступ по наибольшему значению из всех ролей. Состав задаёте вы, или синхронизация берёт состав из каталога")}</p><div class="acc-filts">${chips}</div>${body}</div>`);
}

// ── Карточка группы ──
function accUGroupUI(g){
  if(!ACC_GTABS.some(t=>t[0]===accTab))accTabSet("gmem");
  const cat=g.src?accCat(g.src.cat):null,cnt={gmem:g.members.length,grl:g.roles.length},isNew=!accUG(g.id,accSrv());
  const tabsH=ACC_GTABS.map(([id,x])=>`<button class="tab ${accTab===id?"on":""}" ${onEv("click",["accTabGo",id,id==="gmem"?`accgm:${g.id}`:null,id==="gmem"])}>${i18n(x)}${cnt[id]!=null?` <span class="acc-tabcnt ${id==="grl"&&!g.roles.length?"warn":""}">${cnt[id]}</span>`:""}</button>`).join("");
  const cr=`<button type="button" class="cr-link" ${onEv("click",["accGo","roles"])}>${i18n("Права")}</button><span class="cr-sep">/</span><button type="button" class="cr-link" ${onEv("click",["accGo","ugroups"])}>${i18n("Группы пользователей")}</button>`;
  const title=`<span class="hd-ic">${ic(g.src?"acc_cat":"acc_group")}</span>${i18n("Группа пользователей")} «${escHtml(g.n)}» ${g.src?`<span class="acc-own" data-tip="${escHtml(g.src.dn)}">${i18n("из каталога")} ${escHtml(cat?.n||g.src.cat)}</span>`:`<span class="acc-own">${i18n("вручную")}</span>`}${isNew?` <span class="acc-own">${i18n("в черновике")}</span>`:""}`;
  const sub=[g.comment,g.src?`${i18n("группа каталога")} ${g.src.dn}`:""].filter(Boolean).map(escHtml).join(" · ");
  const acts=accActsHtml()+`<button type="button" class="btn s" ${onEv("click",["accUGMenu",onEv.el,`${g.id}`])}>${i18n("Действия")}${CHEV_BTN}</button>`;
  const body={gmem:accGmHtml,grl:accGrlHtml,ghist:g=>accHistoryRows(e=>e.group===g.id,"acchist:"+g.id)}[accTab](g);
  paintMain(mainHd(cr,title,sub,tabsH,acts)+`<div class="sc">${body}</div>`);
}
function accUGMenu(el,gid){
  const g=accUG(gid);if(!g)return;
  accMenuOpen(el,`<button type="button" class="mi" ${onEv("click",["accMenuClose"],["accUgOpen",`${gid}`])}>${i18n("Переименовать")}…</button>
    ${g.src?`<button type="button" class="mi" ${g.src.status==="run"?"disabled":""} data-needs="syncCatalog" ${onEv("click",["accMenuClose"],["accSyncRun",`${g.src.cat}`,`${gid}`])}>${i18n("Синхронизировать сейчас")}</button>
    <button type="button" class="mi" ${onEv("click",["accMenuClose"],["accUGDetach",`${gid}`])}>${i18n("Сделать ручной группой")}…<small>${i18n("состав сохранится, синхронизация прекратится")}</small></button>`:""}
    <div class="acc-sep"></div><button type="button" class="mi danger" ${onEv("click",["accMenuClose"],["accUGDelete",`${gid}`])}>${i18n("Удалить группу")}…</button>`);
}
function accUGDelete(gid,stay){
  const g=accUG(gid);if(!g)return;
  const l=accLoss(st=>accUGRemove(st,gid));
  if(pendingDelHas(gid)){toast("Консоль удалит группу после отсчёта. Чтобы отменить, нажать «Отменить» в уведомлении");return}
  askConfirm(g.src?"Отключить группу каталога?":"Удалить группу?",`<p>${i18n("Группа")} «${escHtml(g.n)}» ${i18n("будет удалена")}${g.members.length?` (${g.members.length} ${plural(g.members.length,"участник|участника|участников")})`:""}${g.src?`; ${i18n("в каталоге она останется")}`:""}</p>${accLossHtml(l)}<p class="sub">${i18n("Консоль добавит изменение в черновик")}</p>`,"",g.src?"Отключить":"Удалить",()=>scheduleDelete([gid],{label:`${i18n("Группа")} «${g.n}»`,commit:()=>{
    if(!accGuard(st=>accUGRemove(st,gid)))return;
    toast(`${i18n(g.src?"Группа каталога отключена":"Группа удалена")}: «${g.n}» — ${i18n("в черновике")}`);
    if(stay)accEdited();else{accResolveAll();accGo("ugroups")}
  }}),{html:true,typeCount:1});
}
function accUGDetach(gid){
  const g=accUG(gid);if(!g||!g.src)return;
  askConfirm("Сделать группу ручной?",`${i18n("Группа")} «${escHtml(g.n)}» ${i18n("станет ручной. Участники и роли сохранятся, но каталог больше не будет изменять состав. Чтобы вернуть связь, подключить группу каталога снова. Консоль создаст новую группу")}`,"","Сделать ручной",()=>{
    if(accGuard(st=>{const x=st.groups.find(y=>y.id===gid);if(x){x.src=null;st.users.forEach(u=>{if(u.synced===gid)delete u.synced})}})){accEdited();toast(`${i18n("Группа")} «${g.n}» ${i18n("теперь ручная — в черновике")}`)}
  },{html:true});
}

// ── Состав группы ──
let accGSel=new Set(),accGmO=null,accGm=null;
function accGmHtml(g){
  const us=g.members.map(id=>accUser(id)).filter(Boolean),dir=!!g.src,cat=dir?accCat(g.src.cat):null,sg=accUG(g.id,accSrv());
  const alive=new Set(us.filter(u=>u.login!==ACC_ME).map(u=>u.id));
  [...accGSel].forEach(id=>{if(!alive.has(id))accGSel.delete(id)});
  const row=u=>{const me=u.login===ACC_ME,was=!sg||sg.members.includes(u.id);
    const others=accUserRoles(u,false).filter(id=>!g.roles.includes(id)).map(id=>escHtml(accRoleName(id))).join(", ");
    return`<tr data-uid="${u.id}" class="${was?"":"chg"} ${accUserActive(u)?"":"off"} ${accGSel.has(u.id)?"sel":""}">${dir?"":`<td class="acc-ck">${me?"":`<input type="checkbox" class="acc-rowchk" ${accGSel.has(u.id)?"checked":""} aria-label="${i18n("Выбрать")} ${escHtml(u.login)}" ${onEv("change",["accGmPick",`${u.id}`,onEv.checked])}>`}</td>`}<td><button type="button" class="lk" ${onEv("click",["accGo",`user:${u.id}`])}>${escHtml(u.login)}</button>${u.ldap?` <span class="acc-chip sm" data-tip="LDAP ${escHtml(u.ldap)}">LDAP</span>`:""}${u.synced?` <span class="acc-chip sm" data-tip="${i18n("Консоль создала учётную запись при подключении группы каталога")}">${i18n("создан синхронизацией")}</span>`:""}</td><td>${escHtml(u.name)}</td>
      <td class="sub">${dir?i18n("из каталога"):i18n("вручную")}</td><td class="sub">${others||"—"}</td><td>${accUserStateHtml(u)}</td></tr>`};
  const head=dir?`<button type="button" class="btn s" ${g.src.status==="run"?"disabled":""} data-needs="syncCatalog" ${onEv("click",["accSyncRun",`${g.src.cat}`,`${g.id}`])}>${i18n(g.src.status==="run"?"Идёт синхронизация…":"Синхронизировать сейчас")}</button>`
    :`<button type="button" class="btn s pri" ${onEv("click",["accGmOpen",`${g.id}`])}>${i18n("Добавить пользователей…")}</button>`;
  const lock=dir?`<div class="nt acc-lock">${lu("lock",16)}<div class="acc-lock-t">${i18n("Состав управляется синхронизацией с")} «${escHtml(g.src.dn)}» ${i18n("каталога")} ${escHtml(cat?.n||g.src.cat)}. ${i18n("Последняя синхронизация:")} ${accSyncAgo(g.src.at)}. ${i18n("Чтобы изменить состав, изменить группу в каталоге")}</div></div>
    ${g.src.status==="err"?`<div class="nt err">${i18n("Ошибка синхронизации:")} ${escHtml(g.src.msg)}</div>`:""}`:"";
  setTimeout(accSelHead,0);
  accGmO={key:"accgm:"+g.id,how:"acc",title:`${i18n("Участники")}: ${us.length}`,items:us,text:u=>[u.login,u.name],head,row,
    wrap:rows=>`<table class="acc-tbl"><tr>${dir?"":`<th class="acc-ck"><input type="checkbox" id="accPageChk" aria-label="${i18n("Выбрать всех на странице")}" data-tip="${i18n("Выбрать всех на странице")}" ${onEv("change",["accGmPage",onEv.checked])}></th>`}<th>${i18n("Логин")}</th><th>${i18n("Имя")}</th><th>${i18n("Откуда")}</th><th>${i18n("Другие роли")}</th><th>${i18n("Состояние")}</th></tr>${rows}</table>`,
    mid:!dir&&alive.size?found=>accGmBar(g,found):null,ph:"Поиск по логину и имени",unit:"пользователь|пользователя|пользователей",empty:"В группе нет участников"};
  return lock+listCard(accGmO);
}
function accGmBar(g,found){
  const n=accGSel.size,pool=found.filter(u=>u.login!==ACC_ME),all=pool.length>0&&pool.every(u=>accGSel.has(u.id));
  const pick=all?"":pool.length?`<button type="button" class="btn s" ${onEv("click",["accGmSelAll",true])}>${i18n("Выбрать всех найденных")} (${pool.length})</button>`:"";
  const clear=n?`<button type="button" class="btn s" ${onEv("click",["accGmSelAll",false])}>${i18n("Снять выделение")}</button>`:"";
  return`<div class="acc-bulk" id="accBulkBar" role="toolbar" aria-label="${i18n("Действия над выбранными")}"><div class="l"><span class="cnt">${n?`${i18n("Выбрано")} ${n}`:i18n("Ничего не выбрано")}</span>${pick}${clear}</div>
    <div class="r"><button type="button" class="btn s" data-tip="${i18n("Участники группы")}: ${g.members.length}" ${onEv("click",["accGmExport",`${g.id}`])}>${i18n("Экспорт CSV")}</button><button type="button" class="btn s" ${n?"":"disabled"} ${onEv("click",["accGmRemove",`${g.id}`])}>${i18n("Исключить из группы")}</button></div></div>`;
}
function accGmPick(id,on){accSelToggle(accGSel,id,on)}
function accGmPage(on){accSelPage(accGSel,on)}
function accGmSelAll(on){
  if(on)listFound(accGmO).forEach(u=>{if(u.login!==ACC_ME)accGSel.add(u.id)});else accGSel.clear();
  accSelPaint();
}
function accGmRemove(gid){
  const g=accUG(gid);if(!g||g.src)return;
  const set=new Set([...accGSel].filter(id=>g.members.includes(id))),n=set.size;if(!n)return;
  if(accGuard(st=>{const x=st.groups.find(y=>y.id===gid);if(x)x.members=x.members.filter(id=>!set.has(id))})){
    accGSel.clear();accEdited();toast(`${i18n("Исключено из группы")} «${g.n}»: ${accWho(n)} — ${i18n("в черновике")}`);
  }
}
// «Добавить пользователей…»: то же окно, что и для роли, но пул — те, кого в группе ещё нет.
function accGmSet(k,v){accGm[k]=v;typeLater("accGm",accGmLive,k!=="q"||!String(v||"").trim())}
function accGmOpen(gid){
  const g=accUG(gid);if(!g||g.src)return;
  accMenuClose();
  accGm={gid,q:"",chip:"all",sel:new Set()};
  accDrawer("accGm",`${i18n("Добавить пользователей в группу")} «${g.n}»`,true);
  document.getElementById("accGmSt").innerHTML="";document.getElementById("accGmN").textContent="";
  document.getElementById("accGmBd").innerHTML=`<div class="sq lst-sq" style="margin:0 0 8px"><span class="sq-lead">${IC_FIND}</span><input type="text" placeholder="${i18n("Логин или имя…")}" autocomplete="off" ${onEv("input",["accGmSet","q",onEv.value])}></div>
    <div class="acc-filts" id="accGmChips" style="margin-bottom:8px"></div>
    <div class="acc-ad-h"><span class="sub" id="accGmCnt"></span><button type="button" class="lk lk-act" id="accGmAll" ${onEv("click",["accGmAll"])}></button></div>
    <div class="acc-ulist tall" id="accGmUl"></div>
    <p class="acc-hint" style="margin-top:12px">${g.roles.length?`${i18n("Новые участники получат роли группы:")} ${g.roles.map(id=>`«${escHtml(accRoleName(id))}»`).join(", ")}${g.until?` ${i18n("до")} ${accFmt(g.until)}`:""}`:i18n("У группы пока нет ролей. Участники ничего не получат. Роли добавляют на вкладке «Роли»")}</p>`;
  document.getElementById("accGmFt").innerHTML=`<button class="btn" ${onEv("click",["accDrawerClose","accGm"])}>${i18n("Отмена")}</button><button class="btn pri" id="accGmOk" style="margin-left:auto" ${onEv("click",["accGmApply"])}></button>`;
  accGmLive();
}
function accGmPool(){const g=accUG(accGm.gid);return accUsers().filter(u=>u.login!==ACC_ME&&!g.members.includes(u.id))}
function accGmFound(){
  const a=accGm,q=a.q.trim().toLowerCase();
  return accGmPool().filter(u=>(a.chip==="all"||(a.chip==="none"?!accUserRoles(u,false).length:a.chip==="ldap"?!!u.ldap:!u.ldap))&&(!q||u.login.toLowerCase().includes(q)||u.name.toLowerCase().includes(q)));
}
function accGmLive(){
  const a=accGm;if(!a)return;
  const pool=accGmPool(),list=accGmFound();
  document.getElementById("accGmChips").innerHTML=[["all","Все",pool.length],["none","Без ролей",pool.filter(u=>!accUserRoles(u,false).length).length],["ldap","LDAP",pool.filter(u=>u.ldap).length],["local","Локальные",pool.filter(u=>!u.ldap).length]]
    .map(([id,t,n])=>`<button type="button" class="acc-filt ${a.chip===id?"on":""}" ${onEv("click",["accGmSet","chip",id])}>${i18n(t)} <b>${n}</b></button>`).join("");
  document.getElementById("accGmUl").innerHTML=list.length?list.slice(0,300).map(u=>`<label class="acc-chk"><input type="checkbox" ${a.sel.has(u.id)?"checked":""} ${onEv("change",["accGmPickU",`${u.id}`,onEv.checked])}>
    <span>${escHtml(u.login)}${u.ldap?` <span class="acc-chip sm">LDAP</span>`:""} <span class="sub">— ${escHtml(u.name)}${accUserRoles(u,false).length?" · "+accUserRoles(u,false).map(id=>escHtml(accRoleName(id))).join(", "):""}</span></span></label>`).join("")+(list.length>300?`<p class="sub" style="padding:8px 0">${i18n("Консоль показывает первые 300. Уточнить поиск или выбрать всех найденных")}</p>`:"")
    :`<p class="sub">${i18n(pool.length?"Ничего не найдено":"Все пользователи уже в этой группе")}</p>`;
  accGmFoot();
}
function accGmFoot(){
  const a=accGm;if(!a)return;
  const list=accGmFound(),all=list.length>0&&list.every(u=>a.sel.has(u.id));
  document.getElementById("accGmCnt").textContent=`${i18n("Найдено")}: ${list.length}`;
  const l=document.getElementById("accGmAll");
  l.textContent=all?i18n("Снять выделение"):`${i18n("Выбрать всех найденных")} (${list.length})`;l.hidden=!list.length;
  const ok=document.getElementById("accGmOk");ok.textContent=`${i18n("В черновик")} (${a.sel.size})`;ok.disabled=!a.sel.size;
}
function accGmPickU(id,on){on?accGm.sel.add(id):accGm.sel.delete(id);accGmFoot()}
function accGmAll(){
  const a=accGm,list=accGmFound(),all=list.length>0&&list.every(u=>a.sel.has(u.id));
  list.forEach(u=>all?a.sel.delete(u.id):a.sel.add(u.id));
  accGmLive();
}
function accGmApply(){
  const a=accGm;if(!a||!a.sel.size)return;
  const set=new Set(a.sel),n=set.size,g=accUG(a.gid);
  if(!accGuard(st=>{const x=st.groups.find(y=>y.id===a.gid);if(x)x.members=[...new Set([...x.members,...set])]}))return;
  accDrawerClose("accGm");accEdited();
  toast(`${i18n("В группу")} «${g.n}» ${i18n("добавлено")}: ${accWho(n)} — ${i18n("в черновике")}`);
}

// ── Роли группы ──
function accGrlHtml(g){
  const warn=[];
  if(!accMeAdmin()&&g.roles.some(id=>accRole(id)?.g.unr))warn.push(`<div class="nt err">${i18n("Группа даёт роль «Администратор». Изменить группу может только администратор, иначе сервер отклонит изменение")}</div>`);
  if(!g.roles.length)warn.push(`<div class="nt err">${i18n("У группы нет ролей. Участники ничего не получают")}</div>`);
  else if(g.until&&accDays(g.until)<0)warn.push(`<div class="nt err">${i18n("Срок ролей группы истёк")} ${accFmt(g.until)}: ${i18n("участники их больше не получают")}</div>`);
  if(g.src&&g.roles.some(id=>accRole(id)?.g.unr))warn.push(`<div class="nt err">${i18n("Группа делает участников администраторами. Состав группы задаёт каталог, а не вы")}</div>`);
  const others=accRoles().filter(r=>!g.roles.includes(r.id));
  const rows=g.roles.map(id=>{const r=accRole(id);if(!r)return"";
    return`<tr><td><button type="button" class="lk" ${onEv("click",["accGo",`role:${id}`,"global"])}>${escHtml(r.n)}</button></td><td class="sub">${escHtml(accSummary(r.g))}</td><td style="text-align:right"><button type="button" class="btn s" ${onEv("click",["accUGRoleRemove",`${g.id}`,`${id}`])}>${i18n("Снять")}</button></td></tr>`}).join("");
  const add=`<select style="width:auto;min-width:220px" ${onEv("change",onEv.ifValue,["accUGRoleAdd",g.id,onEv.value])}><option value="">${i18n("Добавить роль…")}</option>${others.map(r=>`<option value="${r.id}">${escHtml(r.n)}</option>`).join("")}</select>`;
  return`${warn.join("")}
    ${card(`${i18n("Роли группы")} (${g.roles.length})`,g.roles.length?`<table class="acc-tbl"><tr><th>${i18n("Роль")}</th><th>${i18n("Функции")}</th><th></th></tr>${rows}</table>`:`<p class="sub">${i18n("Ролей нет")}</p>`,add)}
    ${card("Срок",`<div class="acc-wz-f"><label>${i18n("Роли группы действуют до")}</label><div class="acc-pwd"><input type="date" class="acc-date" style="width:200px" value="${g.until||""}" ${onEv("change",["accUGUntil",`${g.id}`,onEv.value])}><span class="sub" style="align-self:center">${i18n("пусто — бессрочно")}</span></div></div>
      <p class="acc-hint" style="margin:0">${i18n("Роли группы получают все участники, также будущие. Снять роль у одного участника нельзя. Можно снять роль у группы или исключить участника")}</p>`)}`;
}
function accUGRoleAdd(gid,rid){
  if(accGuard(st=>{const g=st.groups.find(x=>x.id===gid);if(g&&!g.roles.includes(rid))g.roles.push(rid)})){
    accEdited();toast(`${i18n("Роль")} «${accRoleName(rid)}» ${i18n("добавлена группе")} «${accUGName(gid)}» — ${i18n("в черновике")}`);
  }
}
function accUGRoleRemove(gid,rid){
  const g=accUG(gid);if(!g)return;
  const mut=st=>{const x=st.groups.find(y=>y.id===gid);if(x)x.roles=x.roles.filter(r=>r!==rid)};
  const l=accLoss(mut);
  askConfirm("Снять роль у группы?",`<p>${i18n("Роль")} «${escHtml(accRoleName(rid))}» ${i18n("перестанет действовать у участников группы")} «${escHtml(g.n)}» (${g.members.length}), ${i18n("если участники не получили её напрямую или через другую группу")}</p>${accLossHtml(l)}`,"","Снять",()=>{
    if(accGuard(mut)){accEdited();toast(`${i18n("Роль")} «${accRoleName(rid)}» ${i18n("снята у группы")} «${g.n}» — ${i18n("в черновике")}`)}
  },{html:true});
}
function accUGUntil(gid,v){
  if(accGuard(st=>{const g=st.groups.find(x=>x.id===gid);if(g)g.until=v||""}))accEdited();
  else accUI();
}

// ── Новая группа и переименование ──
let accUgd=null;
function accUgdSet(v){return accUgd=v}
function accUgdName(v){accUgd.name=v;accUgLive()}
function accUgdComment(v){accUgd.comment=v}
function accUgOpen(gid,members){
  accMenuClose();accData();
  const g=gid?accUG(gid):null;
  const fresh=()=>{accUgd={gid:g?.id||"",name:g?.n||"",comment:g?.comment||"",members:members||[],tried:false};accUgPaint()};
  if(g)fresh();else wzStart("accUg",fresh,()=>!members?.length);
}
function accUgPaint(){
  accData();
  const g=accUgd.gid?accUG(accUgd.gid):null;
  accDrawer("accUg",g?"Переименовать группу":"Новая группа пользователей");
  wzSize(document.querySelector("#accUg .wz-win"),"s");
  const x=document.querySelector("#accUg .wz-tools .dc-x");if(x)x.dataset.tip=i18n(g?"Закрыть":"Закрыть: черновик сохранится");
  document.getElementById("accUgBd").innerHTML=`<div class="acc-wz-f"><label>${i18n("Название")}</label><input type="text" value="${escHtml(accUgd.name)}" autocomplete="off" ${onEv("input",["accUgdName",onEv.value])}><div class="fld-err" id="accUgE"></div></div>
    <div class="acc-wz-f"><label>${i18n("Описание")}</label><input type="text" value="${escHtml(accUgd.comment)}" ${onEv("input",["accUgdComment",onEv.value])}></div>
    <p class="acc-hint">${g?i18n("Состав и роли группы не изменятся"):`${accUgd.members.length?`${i18n("Консоль добавит в группу выбранных пользователей:")} ${accUgd.members.length}. `:""}${i18n("Роли группе назначают после создания. Без ролей участники ничего не получают")}`}</p>`;
  document.getElementById("accUgFt").innerHTML=wzFootHtml({cancel:g?["accDrawerClose","accUg"]:["wzCancel","accUg"],next:{label:i18n("В черновик"),on:["accUgApply"]}});
}
function accUgErr(){
  const d=accUgd,n=d.name.trim();
  if(!n)return"Заполните поле";
  if(taken(accGroupsAll().filter(g=>g.id!==d.gid).map(g=>g.n),n))return"Группа с таким именем уже есть";
  return null;
}
function accUgLive(){const e=accUgd.tried?accUgErr():null,el=document.getElementById("accUgE");if(el)el.textContent=e?i18n(e):""}
function accUgApply(){
  const d=accUgd;if(!d)return;d.tried=true;
  if(accUgErr()){accUgLive();return}
  const n=d.name.trim(),c=d.comment.trim();
  if(d.gid){
    const g=accUG(d.gid);g.n=n;g.comment=c;
    accDrawerClose("accUg");accEdited();toast(`${i18n("Группа переименована")}: «${n}» — ${i18n("в черновике")}`);return;
  }
  const id=accNewId();
  accSt().groups.push({id,n,comment:c,roles:[],until:"",src:null,members:[...d.members]});
  wzDrop("accUg");
  accDrawerClose("accUg");accResolveAll();
  toast(`${i18n("Группа")} «${n}» ${i18n("создана — в черновике")}`);
  accGo("ug:"+id,"grl");
}

// ── Массовые действия над группами из списка пользователей ──
function accUgOpenBulk(){accUgOpen("",accBulkIds("u"))}
function accBulkGrpMenu(el,kind){
  const ids=accBulkIds("u"),n=ids.length;if(!n)return;
  const set=new Set(ids);
  const gs=accGroupsAll().map(g=>({g,k:g.members.filter(id=>set.has(id)).length}));
  const lockTitle=i18n("состав управляется каталогом");
  let html;
  if(kind==="in"){
    html=gs.map(({g,k})=>g.src?`<button type="button" class="mi" disabled data-tip="${lockTitle}">${escHtml(g.n)}<small>${lockTitle}</small></button>`
      :`<button type="button" class="mi" ${k===n?"disabled":""} ${onEv("click",["accBulkToGroup",`${g.id}`])}>${escHtml(g.n)}<small>${k?`${i18n("уже есть:")} ${k} ${i18n("из")} ${n}`:`${g.members.length} ${plural(g.members.length,"участник|участника|участников")}`}</small></button>`).join("")
      +`<div class="acc-sep"></div><button type="button" class="mi" ${onEv("click",["accMenuClose"],["accUgOpenBulk"])}>${i18n("Новая группа пользователей")}…</button>`;
  }else{
    const have=gs.filter(x=>x.k);
    html=have.length?have.map(({g,k})=>g.src?`<button type="button" class="mi" disabled data-tip="${lockTitle}">${escHtml(g.n)}<small>${lockTitle}</small></button>`
      :`<button type="button" class="mi" ${onEv("click",["accBulkFromGroup",`${g.id}`])}>${escHtml(g.n)}<small>${i18n("в группе")} ${k} ${i18n("из")} ${n}</small></button>`).join("")
      :`<div class="acc-why">${i18n("Выбранные пользователи не входят ни в одну группу")}</div>`;
  }
  accMenuOpen(el,html);
}
function accBulkToGroup(gid){
  accMenuClose();
  const g=accUG(gid);if(!g||g.src)return;
  const ids=accBulkIds("u").filter(id=>!g.members.includes(id)),n=ids.length;
  if(!n)return;
  const set=new Set(ids);
  if(accGuard(st=>{const x=st.groups.find(y=>y.id===gid);if(x)x.members=[...x.members,...set]})){
    accEdited();toast(`${i18n("В группу")} «${g.n}» ${i18n("добавлено")}: ${accWho(n)} — ${i18n("в черновике")}`);
  }
}
function accBulkFromGroup(gid){
  accMenuClose();
  const g=accUG(gid);if(!g||g.src)return;
  const set=new Set(accBulkIds("u").filter(id=>g.members.includes(id))),n=set.size;
  if(!n)return;
  if(accGuard(st=>{const x=st.groups.find(y=>y.id===gid);if(x)x.members=x.members.filter(id=>!set.has(id))})){
    accEdited();toast(`${i18n("Из группы")} «${g.n}» ${i18n("исключено")}: ${accWho(n)} — ${i18n("в черновике")}`);
  }
}
// Группы из карточки пользователя.
function accUserToGroup(uid,gid){
  const g=accUG(gid);if(!g||g.src)return;
  if(accGuard(st=>{const x=st.groups.find(y=>y.id===gid);if(x&&!x.members.includes(uid))x.members.push(uid)})){accEdited();toast(`${i18n("Добавлен в группу")} «${g.n}» — ${i18n("в черновике")}`)}
}
function accUserFromGroup(uid,gid){
  const g=accUG(gid);if(!g||g.src)return;
  if(accGuard(st=>{const x=st.groups.find(y=>y.id===gid);if(x)x.members=x.members.filter(id=>id!==uid)})){accEdited();toast(`${i18n("Исключён из группы")} «${g.n}» — ${i18n("в черновике")}`)}
}

// ── Синхронизация (макет: изменений никогда нет) ──
function accSyncRun(cid,gid){
  const c=accCat(cid);if(!c||c.status==="run")return;
  // Синхронизирует сервер: сразу «идёт», итог приходит изменением прав в поток
  API.post(`/access/catalogs/${cid}/sync`,{groupId:gid||null}).then(()=>{accSyncWait.set(cid,{gid,name:c.n});return accRefresh()}).catch(e=>toast(problemText(e)));
}

// ── Каталоги ──
let accCt=null;
function accCtSet(v){return accCt=v}
function accCatsCr(){return`<button type="button" class="cr-link" ${onEv("click",["accGo","roles"])}>${i18n("Права")}</button><span class="cr-sep">/</span><button type="button" class="cr-link" ${onEv("click",["accGo","ugroups"])}>${i18n("Группы пользователей")}</button>`}
function accCatsUI(){
  const cats=accCats();
  const rows=cats.map(c=>{const k=accGroupsAll().filter(g=>g.src?.cat===c.id).length;
    return`<tr class="click" ${onEv("click",["accGo",`cat:${c.id}`])}><td><button type="button" class="lk">${escHtml(c.n)}</button>${accCatDiff(c.id)?` <span class="acc-mod">●</span>`:""}</td><td class="sub">${escHtml(c.server)}:${c.port}${c.ssl?" · SSL":""}</td>
      <td>${accSyncHtml(c)}${c.at&&c.status==="ok"?`<small class="acc-cmt">${accFmtT(c.at)}</small>`:""}</td><td>${escHtml(accSchedText(c.schedule))}</td><td>${k}</td></tr>`}).join("");
  paintMain(mainHd(accCatsCr(),i18n("Каталоги"),ACC_SUB,"",accActsHtml()+`<button type="button" class="btn s pri" ${onEv("click",["accCtOpen"])}>${i18n("Добавить каталог")}</button>`)
    +`<div class="sc"><p class="acc-hint">${i18n("Каталог (LDAP/AD) даёт составы групп. Подключённая группа каталога — это обычная группа с ролями. Её состав можно только читать")}</p>
    ${card("Каталоги",cats.length?`<table class="acc-tbl"><tr><th>${i18n("Каталог")}</th><th>${i18n("Сервер")}</th><th>${i18n("Синхронизация")}</th><th>${i18n("Расписание")}</th><th>${i18n("Подключено групп")}</th></tr>${rows}</table>`:`<p class="sub">${i18n("Каталогов нет")}</p>`)}</div>`);
}
function accCatConn(c){return{server:c.server,port:c.port,ssl:c.ssl,bind:c.bind,baseDn:c.baseDn,filter:c.filter,attrLogin:c.attrLogin,attrName:c.attrName,importOthers:c.importOthers,pwdSet:!!c.pwdSet}}
function accCatDiff(cid){
  const a=accCat(cid),b=accCat(cid,accSrv());
  return!a||!b||accCanon(accCatConn(a))!==accCanon(accCatConn(b))||accCanon(a.schedule)!==accCanon(b.schedule);
}
function accCatUI(c){
  if(!ACC_CTABS.some(t=>t[0]===accTab))accTabSet("cgrp");
  const att=accGroupsAll().filter(g=>g.src?.cat===c.id);
  const tabsH=ACC_CTABS.map(([id,x])=>`<button class="tab ${accTab===id?"on":""}" ${onEv("click",["accTabGo",id])}>${i18n(x)}${id==="cgrp"?` <span class="acc-tabcnt">${att.length}</span>`:""}</button>`).join("");
  const cr=accCatsCr()+`<span class="cr-sep">/</span><button type="button" class="cr-link" ${onEv("click",["accGo","cats"])}>${i18n("Каталоги")}</button>`;
  const title=`<span class="hd-ic">${ic("acc_cat")}</span>${i18n("Каталог")} ${escHtml(c.n)} ${accCatDiff(c.id)?`<span class="acc-own">${i18n("изменён в черновике")}</span>`:""}`;
  const body={cconn:accCatConnHtml,csch:accCatSchedHtml,cgrp:accCatGrpHtml}[accTab](c);
  paintMain(mainHd(cr,title,`${escHtml(c.server)}:${c.port} · ${i18n("подключено групп:")} ${att.length}`,tabsH,accActsHtml())+`<div class="sc">${body}</div>`);
}
const accCatPwd={};
function accCatSet(cid,k,v){
  const c=accCat(cid);if(!c)return;
  c[k]=k==="port"?Math.max(1,Math.min(65535,+v||636)):typeof v==="string"?v.trim():v;
  accEdited();
}
function accCatPwdOpen(cid){accCatPwd[cid]=1;accUI()}
function accCatConnHtml(c){
  const f=(k,t,type)=>`<div><label>${i18n(t)}</label><input type="${type||"text"}" value="${escHtml(c[k])}" ${onEv("change",["accCatSet",`${c.id}`,`${k}`,onEv.value])}></div>`;
  return card("Подключение",`<div class="g acc-g3">${f("server","Сервер")}${f("port","Порт","number")}
      <div><label>SSL</label><div class="ln ln-sw" style="padding:6px 0">${accSw(c.ssl,`accCatSet('${c.id}','ssl',${!c.ssl})`,false,"SSL")}<div>${i18n(c.ssl?"Включён":"Выключен")}</div></div></div>
      ${f("bind","Учётная запись для чтения")}
      <div><label>${i18n("Пароль")}</label><div class="acc-pwd">${accCatPwd[c.id]?`<input type="password" autocomplete="new-password" placeholder="${i18n("Новый пароль")}" ${onEv("change",["accCatPwdSet",`${c.id}`])}>`:`<input type="password" value="••••••••" disabled>`}<button type="button" class="btn s" ${accCatPwd[c.id]?"disabled":""} ${onEv("click",["accCatPwdOpen",c.id])}>${i18n("Сменить")}…</button></div>${c.pwdSet?`<p class="acc-hint" style="margin:6px 0 0">${i18n("Новый пароль в черновике")}</p>`:""}</div>
      ${f("baseDn","Base DN")}${f("filter","Фильтр пользователей")}${f("attrLogin","Атрибут логина")}${f("attrName","Атрибут имени")}</div>
    <div class="ln ln-sw" style="margin-top:12px">${accSw(c.importOthers,`accCatSet('${c.id}','importOthers',${!c.importOthers})`,false,"Импортировать пользователей вне подключённых групп")}<div>${i18n("Импортировать пользователей вне подключённых групп")}<small>${i18n("Если включено, синхронизация создаст всех пользователей по фильтру. Это действует и для пользователей вне подключённых групп")}</small></div></div>`);
}
function accCatPwdSet(cid){const c=accCat(cid);if(!c)return;c.pwdSet=true;delete accCatPwd[cid];accEdited()}
function accCatSched(cid,k,v){
  const c=accCat(cid);if(!c)return;
  c.schedule[k]=v;
  if(k==="every"&&v==="week"&&c.schedule.days.length>4)c.schedule.days=[1,3,5];
  accEdited();
}
function accCatDay(cid,d,on){
  const c=accCat(cid);if(!c)return;
  const days=on?[...new Set([...c.schedule.days,d])]:c.schedule.days.filter(x=>x!==d);
  if(!days.length){toast(i18n("Выбрать минимум один день"));accUI();return}
  c.schedule.days=days.sort();accEdited();
}
// Время синхронизации пишется по уходу из поля и по Enter, не на каждое change: перерисовка забирала фокус.
// Пустое не принимается — поле возвращается к прежнему; то же время — без перерисовки
function accCatAt(el,cid,was){if(!el.value){el.value=was;return}if(el.value!==(accCat(cid)?.schedule.at??was))accCatSched(cid,"at",el.value)}
function accCatSchedHtml(c){
  const s=c.schedule;
  const days=s.every==="week"?`<div class="acc-wz-f"><label>${i18n("Дни недели")}</label><div class="acc-chips">${ACC_WD.map((t,i)=>`<label class="acc-chip pick ${s.days.includes(i+1)?"on":""}"><input type="checkbox" ${s.days.includes(i+1)?"checked":""} ${onEv("change",["accCatDay",c.id,i+1,onEv.checked])}> ${i18n(t)}</label>`).join("")}</div></div>`:"";
  return card("Расписание",`<div class="g acc-g3">
      <div><label>${i18n("Как часто")}</label><select ${onEv("change",["accCatSched",`${c.id}`,"every",onEv.value])}><option value="day" ${s.every==="day"?"selected":""}>${i18n("Каждый день")}</option><option value="week" ${s.every==="week"?"selected":""}>${i18n("По дням недели")}</option></select></div>
      <div><label>${i18n("Время")}</label><input type="time" value="${s.at}" ${onEv("blur",["accCatAt",onEv.el,c.id,s.at])} ${onEv("keydown",onEv.key("Enter"),["accCatAt",onEv.el,c.id,s.at])}></div>
      <div><label>${i18n("Часовой пояс")}</label><select ${onEv("change",["accCatSched",`${c.id}`,"tz",onEv.value])}>${Object.entries(ACC_TZN).map(([k,t])=>`<option value="${k}" ${s.tz===k?"selected":""}>${i18n(t)} (${k})</option>`).join("")}</select></div></div>
    ${days}<div class="nt" style="margin:12px 0 0">${i18n("Синхронизация выполняется")} ${escHtml(accSchedText(s))}. ${i18n("Ближайшая:")} ${accFmtT(accNextRun(s))}</div>`);
}
function accCatGrpHtml(c){
  const att=accGroupsAll().filter(g=>g.src?.cat===c.id),have=new Set(accUsers().map(u=>u.login)),run=c.status==="run";
  const status=card("Состояние синхронизации",`<div class="g acc-g3">
      <div><label>${i18n("Последняя синхронизация")}</label><div>${c.at?`${accFmtT(c.at)} · ${accSyncAgo(c.at)}`:i18n("не выполнялась")}</div></div>
      <div><label>${i18n("Следующая")}</label><div>${accFmtT(accNextRun(c.schedule))}</div></div>
      <div><label>${i18n("Длительность")}</label><div>${c.dur?`${c.dur} ${i18n("с")}`:"—"}</div></div></div>
    ${c.status==="err"?`<div class="nt err" style="margin:10px 0 0">${i18n("Ошибка синхронизации:")} ${escHtml(c.msg)}</div>`:""}
    ${run?`<p class="acc-sync run" style="margin:10px 0 0">${i18n("Идёт синхронизация…")}</p>`:""}`,
    `<button type="button" class="btn s" ${run?"disabled":""} data-needs="syncCatalog" ${onEv("click",["accSyncRun",`${c.id}`])}>${i18n("Синхронизировать сейчас")}</button>`);
  const items=c.avail.map((a,i)=>({a,i}));
  const list=listCard({key:"acccg:"+c.id,how:"acc",title:`${i18n("Группы и подразделения каталога")}: ${c.avail.length}`,items,text:x=>[x.a.n,x.a.dn],
    row:({a,i})=>{const g=att.find(x=>x.src.dn===a.dn),nw=a.logins.filter(l=>!have.has(l)).length;
      return`<tr class="${g?"":"off"}"><td class="acc-ck"><input type="checkbox" class="acc-rowchk" ${g?"checked":""} aria-label="${i18n("Подключена")}: ${escHtml(a.dn)}" ${onEv("change",["accCatPick",`${c.id}`,i,onEv.el])}></td>
        <td>${g?`<button type="button" class="lk" ${onEv("click",["accGo",`ug:${g.id}`])}>${escHtml(a.n)}</button>`:escHtml(a.n)}<small class="acc-cmt">${escHtml(a.dn)}${g?` · ${i18n("группа")} «${escHtml(g.n)}» · ${accSyncHtml(g.src)}`:""}</small></td>
        <td class="sub">${i18n(a.kind==="ou"?"подразделение":"группа")}</td><td>${a.logins.length}</td><td class="${nw?"":"sub"}">${nw}</td>
        <td>${g?`${g.roles.length?g.roles.map(id=>`<span class="acc-chip sm">${escHtml(accRoleName(id))}</span>`).join(""):`<span class="acc-bad">${i18n("без ролей")}</span>`}`:`<span class="sub">—</span>`}</td>
        <td><button type="button" class="lk" ${onEv("click",["accCatMembers",onEv.el,`${c.id}`,i])}>${i18n("участники")}</button></td></tr>`},
    wrap:rows=>`<table class="acc-tbl"><tr><th class="acc-ck" data-tip="${i18n("Подключена")}"></th><th>${i18n("Группа каталога")}</th><th>${i18n("Тип")}</th><th>${i18n("Участников")}</th><th>${i18n("Из них новых")}</th><th>${i18n("Роли")}</th><th></th></tr>${rows}</table>`,
    ph:"Поиск по имени и DN",unit:"группа|группы|групп",empty:"Каталог пока не вернул ни одной группы"});
  return status+`<p class="acc-hint">${i18n("Чтобы подключить группу, отметить её. Потом вы выберете роли и увидите, каких пользователей консоль создаст. Новые — это логины, которых ещё нет среди пользователей")}</p>`+list;
}
function accCatMembers(el,cid,i){
  const a=accCat(cid)?.avail[i];if(!a)return;
  const have=new Set(accUsers().map(u=>u.login));
  accMenuOpen(el,`<div class="acc-why"><b>${escHtml(a.dn)}</b><ul>${a.logins.slice(0,15).map(l=>`<li>${escHtml(l)}${have.has(l)?"":` <span class="sub">(${i18n("новый")})</span>`}</li>`).join("")}</ul>${a.logins.length>15?`<p class="sub">${i18n("и ещё")} ${a.logins.length-15}</p>`:""}</div>`);
}
function accCatPick(cid,idx,el){
  const c=accCat(cid),a=c?.avail[idx];if(!a)return;
  const g=accGroupsAll().find(x=>x.src?.cat===cid&&x.src.dn===a.dn);
  el.checked=!!g;  // решает окно, а не галочка
  if(g)accUGDelete(g.id,true);else accCgOpen(cid,idx);
}
// «Подключить группу каталога»: название, предпросмотр людей, роли и срок.
let accCg=null;
function accCgSet(v){return accCg=v}
function accCgName(v){accCg.name=v;const e=document.getElementById("accCgE"),why=accCgErr();if(e)e.textContent=why?i18n(why):"";accCgChrome()}
function accCgUntil(v){accCg.until=v;accCgFoot()}
const ACC_CG=[["who","Кто попадёт"],["roles","Роли группы"]];
function accCgOpen(cid,idx){
  const c=accCat(cid),a=c?.avail[idx];if(!a)return;
  accMenuClose();
  const name=`${c.n.split(".")[0].toUpperCase()}\\${a.n}`;
  wzStart("accCg",()=>{
    accCg={cid,idx,dn:a.dn,step:0,name,name0:name,roles:new Set(),until:""};
    accDrawer("accCg","Подключить группу каталога");
    accCgRender();
  },s=>s.cid===cid&&s.idx===idx);
}
function accCgErr(){const n=accCg.name.trim();return!n?"Заполните поле":taken(accGroupsAll().map(g=>g.n),n)?"Группа с таким именем уже есть":""}
function accCgGo(i){accCg.step=+i;accCgRender()}
function accCgChrome(){
  const d=accCg;if(!d)return;
  const why=accCgErr(),last=d.step===ACC_CG.length-1,a=accCat(d.cid).avail[d.idx];
  document.getElementById("accCgSt").innerHTML=wzBarHtml(ACC_CG.map(([k,t])=>({k,t})),d.step,i=>!i||!why,["accCgGo"]);
  document.getElementById("accCgFt").innerHTML=wzFootHtml({cancel:["wzCancel","accCg"],sum:why?escHtml(`${i18n("Название группы")}: ${i18n(why).toLowerCase()}`):`${accWho(a.logins.length)} · ${i18n("ролей")}: ${d.roles.size}`,back:d.step?["accCgGo",0]:null,next:{label:i18n(last?"В черновик":"Далее"),on:last?["accCgApply"]:["accCgGo",1],off:!!why}});
}
function accCgRender(){
  const d=accCg;if(!d)return;
  const c=accCat(d.cid),a=c.avail[d.idx],st=ACC_CG[d.step][0];
  const ex=new Map(accUsers().map(u=>[u.login,u])),have=a.logins.filter(l=>ex.has(l)).length,nw=a.logins.length-have;
  const body=st==="who"?`<p class="acc-hint">${escHtml(a.dn)} · ${escHtml(c.n)}</p>
    <div class="acc-wz-f"><label>${i18n("Название группы")}</label><input type="text" value="${escHtml(d.name)}" autocomplete="off" ${onEv("input",["accCgName",onEv.value])}><div class="fld-err" id="accCgE"></div></div>
    <div class="wsec">${i18n("Кто попадёт в группу")}</div>
    <p style="margin:0 0 6px">${i18n("Участников")}: <b>${a.logins.length}</b>, ${i18n("из них уже есть в системе")}: <b>${have}</b>, ${i18n("будут созданы")}: <b>${nw}</b></p>
    <div class="acc-ulist">${a.logins.slice(0,10).map(l=>`<div style="padding:5px 0;border-bottom:1px solid var(--ln)">${escHtml(l)} <span class="acc-chip sm ${ex.has(l)?"":"on"}">${i18n(ex.has(l)?"есть":"новый")}</span></div>`).join("")}${a.logins.length>10?`<p class="sub">${i18n("и ещё")} ${a.logins.length-10}</p>`:""}</div>
    ${nw?`<p class="acc-hint" style="margin-top:6px">${i18n("Консоль создаёт новые учётные записи без личных ролей. Вместо имени консоль ставит логин. Первая синхронизация возьмёт имя и e-mail из каталога")}</p>`:""}`
  :`<div class="acc-ulist">${accRoles().map(r=>`<label class="acc-chk"><input type="checkbox" ${d.roles.has(r.id)?"checked":""} ${onEv("change",["accCgRole",`${r.id}`,onEv.checked])}> <span>${escHtml(r.n)} <span class="sub">— ${escHtml(accSummary(r.g))}</span></span></label>`).join("")}</div>
    <div id="accCgW" style="margin-top:8px"></div>
    <div class="acc-wz-f" style="margin-top:12px"><label>${i18n("Роли действуют до")}</label><div class="acc-pwd"><input type="date" value="${d.until}" style="max-width:200px" ${onEv("change",["accCgUntil",onEv.value])}><span class="sub" style="align-self:center">${i18n("пусто — бессрочно")}</span></div><div class="fld-err" id="accCgE2"></div></div>`;
  wzPaintDr("accCg",st,"m","",body,"");
  accCgChrome();accCgFoot();
}
function accCgRole(id,on){on?accCg.roles.add(id):accCg.roles.delete(id);accCgFoot();accCgChrome()}
function accCgFoot(){
  const d=accCg,w=document.getElementById("accCgW");if(!d||!w)return;
  const unr=[...d.roles].some(id=>accRole(id)?.g.unr);
  w.innerHTML=(unr?`<div class="nt err">${i18n("Роль делает участников администраторами. Состав группы задаёт каталог, а не вы")}</div>`:"")
    +(!d.roles.size?`<div class="nt">${i18n("Без ролей участники ничего не получат")}</div>`:"")
;
  const e2=document.getElementById("accCgE2");if(e2)e2.textContent="";
}
function accCgApply(){
  const d=accCg;if(!d)return;
  const name=d.name.trim(),bad=accCgErr(),badU=d.until&&accDays(d.until)<0;
  const e2=document.getElementById("accCgE2");if(e2)e2.textContent=badU?i18n("Срок уже прошёл"):"";
  if(bad){accCgGo(0);return}
  if(badU)return;
  const st=accSt(),c=accCat(d.cid),a=c.avail[d.idx],gid=accNewId();
  const by=new Map(st.users.map(u=>[u.login,u])),members=[];let made=0;
  a.logins.forEach((l,i)=>{
    let u=by.get(l);
    if(!u){u={id:accNewId(),login:l,name:l,email:"",on:true,roles:[],last:null,created:accIso(0),until:{},expires:"",web:0,mobile:0,ldap:c.n,synced:gid};st.users.push(u);by.set(l,u);made++}
    members.push(u.id);
  });
  st.groups.push({id:gid,n:name,comment:"",roles:[...d.roles],until:d.until||"",src:{cat:c.id,dn:a.dn,kind:a.kind,status:"ok",at:accNow(),msg:""},members});
  wzDrop("accCg");
  accDrawerClose("accCg");accEdited();
  toast(`${i18n("Подключена группа")} «${name}»: ${accWho(members.length)}${made?`, ${i18n("создано")} ${made}`:""} — ${i18n("в черновике")}`);
}
// Новый каталог: в макете только форма, подключения к серверу нет.
// Поле подключения каталога; число без значения — порт LDAPS по умолчанию
function accCtPut(k,num,v){accCt[k]=num?+v||636:v;accCt.touch.add(k);accCtLive();accCtChrome()}
function accCtSsl(el){accCt.ssl=!accCt.ssl;el.classList.toggle("on")}
const ACC_CT=[["conn","Подключение"],["read","Чтение каталога"],["end","Проверка"]];
const ACC_CT_F={conn:["n","server"],read:["bind","baseDn"],end:[]};
const ACC_CT_LB={n:"Название",server:"Сервер",bind:"Учётная запись",baseDn:"Base DN"};
function accCtOpen(){
  accMenuClose();accData();
  wzStart("accCt",()=>{
    accCt={step:0,touch:new Set(),n:"",server:"",port:636,ssl:true,bind:"",pass:"",baseDn:""};
    accDrawer("accCt","Добавить каталог");
    accCtRender();
  });
}
function accCtGo(i){accCt.step=+i;accCtRender()}
function accCtChrome(){
  const d=accCt;if(!d)return;
  const e=accCtErrs(),st=ACC_CT[d.step][0],last=d.step===ACC_CT.length-1,why=wzErrSum(ACC_CT_F[st],e,ACC_CT_LB);
  document.getElementById("accCtSt").innerHTML=wzBarHtml(ACC_CT.map(([k,t])=>({k,t})),d.step,i=>ACC_CT.slice(0,i).every(([k])=>!ACC_CT_F[k].some(x=>e[x])),["accCtGo"]);
  document.getElementById("accCtFt").innerHTML=wzFootHtml({cancel:["wzCancel","accCt"],sum:why?escHtml(why):escHtml([d.n.trim(),d.server.trim()?`${d.server.trim()}:${d.port}`:""].filter(Boolean).join(" · ")),back:d.step?["accCtGo",d.step-1]:null,next:{label:i18n(last?"В черновик":"Далее"),on:last?["accCtApply"]:["accCtGo",d.step+1],off:!!why}});
}
function accCtRender(){
  const d=accCt;if(!d)return;
  const st=ACC_CT[d.step][0],f=(k,t,type)=>`<div class="acc-wz-f"><label>${i18n(t)}</label><input type="${type||"text"}" value="${escHtml(d[k])}" autocomplete="off" ${onEv("input",["accCtPut",k,type==="number",onEv.value])}><div class="fld-err" id="accCtE_${k}"></div></div>`;
  const body=st==="conn"?`${f("n","Название")}${f("server","Сервер")}${f("port","Порт","number")}
    <div class="acc-wz-f"><div class="ln ln-sw">${accSw(d.ssl,"accCtSsl(this)",false,"SSL")}<div>SSL</div></div></div>`
  :st==="read"?`${f("bind","Учётная запись для чтения")}
    <div class="acc-wz-f"><label>${i18n("Пароль")}</label><input type="password" value="${escHtml(d.pass)}" autocomplete="new-password" ${onEv("input",["accCtPut","pass",false,onEv.value])}></div>
    ${f("baseDn","Base DN")}`
  :`<p class="acc-hint">${i18n("Расписание и список групп настраивают после добавления. По умолчанию синхронизация идёт каждый день в 03:00")}</p>
    <dl class="wz-kv"><dt>${i18n("Название")}</dt><dd>${escHtml(d.n.trim())}</dd><dt>${i18n("Сервер")}</dt><dd>${escHtml(d.server.trim())}:${d.port}${d.ssl?" · SSL":""}</dd><dt>${i18n("Учётная запись для чтения")}</dt><dd>${escHtml(d.bind.trim())}</dd><dt>Base DN</dt><dd>${escHtml(d.baseDn.trim())}</dd></dl>`;
  wzPaintDr("accCt",st,"m","",body,"");
  accCtChrome();accCtLive();
  wzSave("accCt");
}
function accCtErrs(){
  const d=accCt,e={};
  if(!d.n.trim())e.n="Заполните поле";else if(taken(accCats().map(c=>c.n),d.n))e.n="Каталог с таким именем уже есть";
  ["server","bind","baseDn"].forEach(k=>{if(!d[k].trim())e[k]="Заполните поле"});
  return e;
}
function accCtLive(){
  const d=accCt;if(!d)return;
  const e=accCtErrs();["n","server","bind","baseDn"].forEach(k=>{const el=document.getElementById("accCtE_"+k);if(el)el.textContent=d.touch.has(k)&&e[k]?i18n(e[k]):""});
}
function accCtApply(){
  const d=accCt;if(!d)return;
  if(Object.keys(accCtErrs()).length){Object.keys(accCtErrs()).forEach(k=>d.touch.add(k));d.step=0;accCtRender();return}
  wzDrop("accCt");
  const id=accNewId();
  accSt().cats.push({id,n:d.n.trim(),server:d.server.trim(),port:Math.max(1,Math.min(65535,d.port||636)),ssl:d.ssl,bind:d.bind.trim(),baseDn:d.baseDn.trim(),filter:"(objectClass=user)",attrLogin:"sAMAccountName",attrName:"displayName",importOthers:false,pwdSet:true,
    schedule:{every:"day",at:"03:00",days:[1,2,3,4,5,6,7],tz:"Europe/Moscow"},status:"never",at:"",next:"",dur:0,msg:"",avail:[]});
  const n=d.n.trim();
  accDrawerClose("accCt");accResolveAll();toast(`${i18n("Каталог")} ${n} ${i18n("добавлен в черновик")}`);
  accGo("cat:"+id,"cgrp");
}

// ── Группы в плане изменений ──
// Строки плана и записи истории: у группы одна запись, у каждого затронутого
// пользователя — своя короткая (accPlanMeta[...].users).
function accPlanGroups(out){
  const srv=accSrv(),ed=accSt(),sgs=srv.groups||[],egs=ed.groups||[];
  const nm=g=>`«${escHtml(g.n)}»`,dt=t=>t?`${i18n("до")} ${accFmt(t)}`:i18n("бессрочно");
  const rn=ids=>ids.map(id=>`«${escHtml(accRoleName(id))}»`).join(", ")||i18n("без ролей");
  const lg=ids=>ids.map(id=>(accUser(id)||accUser(id,srv))?.login||id);
  const put=(g,text,users)=>{accPlanMeta[out.length]={group:g.id,users:(users||[]).filter(x=>x.ids.length)};out.push(text)};
  const n1=n=>`${n} ${i18n(plural(n,"участник|участника|участников"))}`;
  egs.forEach(g=>{
    const s=sgs.find(x=>x.id===g.id);
    if(!s){
      if(g.src){
        const made=ed.users.filter(u=>u.synced===g.id&&!accUser(u.id,srv)).map(u=>u.id),madeSet=new Set(made);
        put(g,`${i18n("Подключена группа каталога")} «${escHtml(g.src.dn)}» → ${i18n("группа")} ${nm(g)}, ${i18n("роли")} ${rn(g.roles)}${g.roles.length&&g.until?` ${dt(g.until)}`:""}, ${i18n("участников")}: ${g.members.length}, ${i18n("будет создано пользователей")}: ${made.length}`,
          [{ids:made,short:`${i18n("Создан синхронизацией с")} ${accCat(g.src.cat)?.n||""}`},{ids:g.members.filter(id=>!madeSet.has(id)),short:`${i18n("Добавлен в группу")} «${g.n}» (${i18n("каталог")})`}]);
      }else put(g,`${i18n("Создана группа")} ${nm(g)}: ${n1(g.members.length)}, ${i18n("роли")} ${rn(g.roles)}${g.roles.length&&g.until?` ${dt(g.until)}`:""}`,[{ids:g.members,short:`${i18n("Добавлен в группу")} «${g.n}»`}]);
      return;
    }
    if(s.n!==g.n)put(g,`${i18n("Группа")} «${escHtml(s.n)}» ${i18n("переименована в")} ${nm(g)}`);
    if((s.comment||"")!==(g.comment||""))put(g,`${i18n("Описание группы")} ${nm(g)} ${i18n("изменено")}`);
    if(s.src&&!g.src)put(g,`${i18n("Группа")} ${nm(g)} ${i18n("отключена от каталога")} ${escHtml(accCat(s.src.cat)?.n||"")}: ${i18n("участники сохранены")}`);
    const add=g.members.filter(id=>!s.members.includes(id)),rem=s.members.filter(id=>!g.members.includes(id));
    if(add.length)put(g,`${i18n("В группу")} ${nm(g)} ${i18n("добавлено")} ${add.length} ${i18n(plural(add.length,"пользователь|пользователя|пользователей"))}: ${accLogins(lg(add))}`,[{ids:add,short:`${i18n("Добавлен в группу")} «${g.n}»`}]);
    if(rem.length)put(g,`${i18n("Из группы")} ${nm(g)} ${i18n("исключено")} ${rem.length} ${i18n(plural(rem.length,"пользователь|пользователя|пользователей"))}: ${accLogins(lg(rem))}`,[{ids:rem.filter(id=>accUser(id)),short:`${i18n("Исключён из группы")} «${g.n}»`}]);
    const ra=g.roles.filter(id=>!s.roles.includes(id)),rr=s.roles.filter(id=>!g.roles.includes(id)),du=(s.until||"")!==(g.until||"");
    if(ra.length||rr.length||du){
      const bits=[...ra.map(id=>`+ «${escHtml(accRoleName(id))}»`),...rr.map(id=>`− «${escHtml(accRoleName(id))}»`),...(du?[`${i18n("срок")} ${dt(g.until)}`]:[])];
      put(g,`${i18n("Роли группы")} ${nm(g)}: ${bits.join(", ")}`);
    }
  });
  sgs.forEach(s=>{
    if(egs.some(g=>g.id===s.id))return;
    const gone=srv.users.filter(u=>u.synced===s.id&&!accUser(u.id)).length,alive=s.members.filter(id=>accUser(id));
    put(s,s.src?`${i18n("Отключена группа каталога")} «${escHtml(s.src.dn)}»: ${i18n("группа")} ${nm(s)} ${i18n("удалена")} (${n1(s.members.length)}${gone?`, ${i18n("консоль удалит пользователей, которых создала синхронизация")}: ${gone}`:""})`
      :`${i18n("Группа")} ${nm(s)} ${i18n("удалена")} (${n1(s.members.length)})`,[{ids:alive,short:`${i18n("Исключён из группы")} «${s.n}» (${i18n("группа удалена")})`}]);
  });
  (ed.cats||[]).forEach(c=>{
    const s=(srv.cats||[]).find(x=>x.id===c.id),n=escHtml(c.n);
    if(!s){out.push(`${i18n("Добавлен каталог")} ${n} (${escHtml(c.server)}:${c.port})`);return}
    if(accCanon(accCatConn(c))!==accCanon(accCatConn(s)))out.push(`${i18n("Каталог")} ${n}: ${i18n("подключение изменено")}`);
    if(accCanon(c.schedule)!==accCanon(s.schedule))out.push(`${i18n("Каталог")} ${n}: ${i18n("расписание")} — ${escHtml(accSchedText(c.schedule))}`);
  });
}

// ── Сравнение ролей ──
function accCmpSet(i,v){accCmp[i]=v;accUI()}
function accCmpOnlyPick(on){accCmpOnlySet(on);accUI()}
function accCmpUI(){
  const rs=accRoles();
  if(!accRole(accCmp[0]))accCmp[0]=rs[0]?.id;if(!accRole(accCmp[1])||accCmp[1]===accCmp[0])accCmp[1]=rs.find(r=>r.id!==accCmp[0])?.id;
  const a=accRole(accCmp[0]),b=accRole(accCmp[1]);
  const sel=i=>`<select ${onEv("change",["accCmpSet",i,onEv.value])}>${rs.map(r=>`<option value="${r.id}" ${r.id===accCmp[i]?"selected":""}>${escHtml(r.n)}</option>`).join("")}</select>`;
  const cr=`<button type="button" class="cr-link" ${onEv("click",["accGo","roles"])}>${i18n("Права")}</button><span class="cr-sep">/</span><button type="button" class="cr-link" ${onEv("click",["accGo","roles"])}>${i18n("Роли")}</button>`;
  let body=`<div class="nt">${i18n("Выбрать две роли")}</div>`;
  if(a&&b){
    const rows=[];
    const add=(sec,label,va,vb)=>rows.push({sec,label,va,vb,diff:va!==vb});
    const yn=v=>v?i18n("да"):"—";
    add("Глобальные",i18n("Встроенная роль «Администратор»"),yn(a.g.unr),yn(b.g.unr));
    if(can("feature:accessUserRights"))add("Глобальные",i18n("Управление правами"),accLv("ur",a.g.ur),accLv("ur",b.g.ur));
    ACC_GLOB.forEach(([k,t,kind])=>add("Глобальные",i18n(t),accLv(kind,a.g[k]),accLv(kind,b.g[k])));
    if(can("feature:accessDepth"))add("Глобальные",i18n("Глубина архива"),accDepthText(a.g.depth),accDepthText(b.g.depth));
    if(can("feature:accessLoginSchedule"))add("Глобальные",i18n("Расписание входа"),accTzText(a.tz||0),accTzText(b.tz||0));
    if(can("feature:accessSupervision"))add("Глобальные",i18n("Супервизор"),accSupText(a,true),accSupText(b,true));
    ACC_FEATURES.forEach(([k,t])=>add("Доступ к функциям",i18n(t),yn(a.g.feat.includes(k)),yn(b.g.feat.includes(k))));
    if(can("feature:accessRestrictions"))ACC_RESTR.forEach(([k,t])=>add("Ограничения",i18n(t),yn(a.g.restr?.[k]),yn(b.g.restr?.[k])));
    ACC_DEFS.forEach(([k,t,kind])=>add("По умолчанию",i18n(t),accLv(kind,a.g[k]),accLv(kind,b.g[k])));
    const gtxt=(r,gid)=>{const o=r.groups[gid]||{};const bits=ACC_GF.filter(([f])=>o[f]).map(([f,t])=>`${i18n(t)}: ${accLv(f,o[f])}`);return bits.join(" · ")||"—"};
    accGroups(domainFilter).forEach(g=>{if(a.groups[g.id]||b.groups[g.id])add(`${i18n("На папки устройств")} · ${domainLabel(g.dom)}`,g.root?accGroupName(g.id):"  ".repeat(g.depth)+g.name,gtxt(a,g.id),gtxt(b,g.id))});
    const otxt=(r,id)=>{const o=r.objs[id]||{};const bits=Object.keys(o).map(f=>`${i18n(accFieldName(f))}: ${accLv(f,o[f])}`);return bits.join(" · ")||"—"};
    const oids=new Set([...Object.keys(a.objs),...Object.keys(b.objs)]);
    const inDom=new Set(accObjects(domainFilter).map(x=>x.id));
    [...oids].forEach(id=>{const o=accObj(id);if(!o||!inDom.has(id))return;add("На объекты",locName(o),otxt(a,id),otxt(b,id))});
    const ua=accRoleUsers(a.id,true).map(u=>u.login),ub=accRoleUsers(b.id,true).map(u=>u.login);
    add("Пользователи",i18n("Действующие"),ua.join(", ")||"—",ub.join(", ")||"—");
    const shown=rows.filter(r=>!accCmpOnly||r.diff),nd=rows.filter(r=>r.diff).length;
    let last="";
    const trs=shown.map(r=>`${r.sec!==last?`<tr class="acc-cmp-sec"><td colspan="3">${last=r.sec,escHtml(r.sec)}</td></tr>`:""}<tr class="${r.diff?"diff":""}"><th scope="row">${escHtml(r.label).replace(/^(\s+)/,m=>"&nbsp;".repeat(m.length*2))}</th><td>${escHtml(r.va)}</td><td>${escHtml(r.vb)}</td></tr>`).join("");
    body=`<div class="acc-bar"><label class="acc-chk"><input type="checkbox" ${accCmpOnly?"checked":""} ${onEv("change",["accCmpOnlyPick",onEv.checked])}> ${i18n("Только различия")} (${nd})</label></div>
      ${card("Сравнение",shown.length?`<table class="acc-tbl acc-cmp"><tr><th></th><th>${escHtml(a.n)}</th><th>${escHtml(b.n)}</th></tr>${trs}</table>`:`<p class="sub">${i18n("Роли совпадают")}</p>`)}`;
  }
  paintMain(mainHd(cr,`${i18n("Сравнение ролей")}`,"",`<div class="acc-cmp-sel">${sel(0)}<span class="sub">${i18n("и")}</span>${sel(1)}</div>`,accActsHtml())+`<div class="sc">${body}</div>`);
}

// ── Проверка: что стоит прибрать ──
// Считается по состоянию — серверному или черновику; у каждой строки ключ,
// по которому страница понимает, что уже решено в черновике.
function accIssues(st){
  st=st||accSt();
  const out=[],rs=accRoles(st),us=accUsers(st);
  rs.forEach(r=>{
    const act=accRoleUsers(r.id,true,st).length;
    if(!accRoleUsers(r.id,false,st).length)out.push({key:"r-empty:"+r.id,k:"role",sev:1,text:`${i18n("Роль")} «${escHtml(r.n)}» ${i18n("никому не назначена")}`,go:`accGo('role:${r.id}','members')`,...(r.g.unr?{}:{act:[i18n("Удалить"),`accDeleteRole('${r.id}',true)`]})});
    else if(!r.g.unr&&!accHasNo(r.g)&&!accCanSignIn(r.g))out.push({key:"r-nologin:"+r.id,k:"role",sev:2,text:`${i18n("Роль")} «${escHtml(r.n)}» ${i18n("не даёт входа:")} ${act} ${plural(act,"пользователь|пользователя|пользователей")}`,go:`accGo('role:${r.id}','global')`});
    if(accHasNo(r.g))out.push({key:"r-norights:"+r.id,k:"role",sev:2,text:`${i18n("У роли")} «${escHtml(r.n)}» ${i18n("не заданы права")}`,go:`accGo('role:${r.id}','global')`});
    if(!r.g.unr){const ov=new Set();let n=0,dom1="";Object.keys(r.objs).forEach(oid=>{const dom=accObjDom(oid);if(!dom)return;let hit=false;Object.keys(r.objs[oid]).forEach(f=>{const xs=accExOverridden(r,oid,f,dom,st);xs.forEach(x=>ov.add(x.u.id));if(xs.length)hit=true});if(hit){n++;dom1=dom1||dom}});
      if(n)out.push({key:"r-exov:"+r.id,k:"role",sev:1,text:`${i18n("Роль")} «${escHtml(r.n)}»: ${i18n("исключения-понижения на")} ${n} ${plural(n,"объекте|объектах|объектах")} ${i18n("не действуют для")} ${ov.size} ${plural(ov.size,"пользователя|пользователей|пользователей")} — ${i18n("их другая роль даёт больше, или они администраторы")}`,go:`accRevealDomain('${dom1}');accGo('role:${r.id}','objects');accFlashExov()`});}
    if(r.sup?.role&&(r.sup.login||r.sup.export)&&!accRoleUsers(r.sup.role,true,st).length)out.push({key:"r-sup:"+r.id,k:"role",sev:2,text:`${i18n("Роль")} «${escHtml(r.n)}» ${i18n("ждёт подтверждения от роли")} «${escHtml(accRoleName(r.sup.role))}», ${i18n("а в ней нет действующих пользователей")}`,go:`accGo('role:${r.id}','global')`});
  });
  (st.groups||[]).forEach(g=>{
    const n=escHtml(g.n);
    if(!g.roles.length)out.push({key:"g-noroles:"+g.id,k:"group",sev:1,text:`${i18n("Группа")} «${n}» ${i18n("без ролей: участники ничего не получают")}`,go:`accGo('ug:${g.id}','grl')`,act:[i18n("Удалить"),`accUGDelete('${g.id}',true)`]});
    if(!g.members.length)out.push({key:"g-empty:"+g.id,k:"group",sev:1,text:`${i18n("Группа")} «${n}» ${i18n("без участников")}`,go:`accGo('ug:${g.id}','gmem')`});
    if(g.src?.status==="err")out.push({key:"g-err:"+g.id,k:"group",sev:2,text:`${i18n("Синхронизация группы")} «${n}»: ${escHtml(g.src.msg)}`,go:`accGo('cat:${g.src.cat}','cgrp')`});
    if(g.src&&g.roles.some(id=>accRole(id,st)?.g.unr))out.push({key:"g-unr:"+g.id,k:"group",sev:2,text:`${i18n("Группа каталога")} «${n}» ${i18n("делает участников администраторами. Состав задаёт каталог, а не вы")}`,go:`accGo('ug:${g.id}','grl')`});
    if(g.roles.length&&g.until&&accDays(g.until)<0)out.push({key:"g-exp:"+g.id,k:"group",sev:1,text:`${i18n("Срок ролей группы")} «${n}» ${i18n("истёк")} ${accFmt(g.until)}`,go:`accGo('ug:${g.id}','grl')`});
  });
  (st.cats||[]).forEach(c=>{if(c.status==="never")out.push({key:"c-never:"+c.id,k:"group",sev:1,text:`${i18n("Каталог")} ${escHtml(c.n)} ${i18n("ни разу не синхронизировался")}`,go:`accGo('cat:${c.id}','cgrp')`})});
  us.forEach(u=>{
    const login=escHtml(u.login);
    if(u.on&&accAcctExpired(u))out.push({key:"u-acct:"+u.id,k:"user",sev:1,text:`${login}: ${i18n("срок учётной записи истёк")} ${accFmt(u.expires)}`,go:`accGo('user:${u.id}')`,act:[i18n("Выключить"),`accUserOn('${u.id}')`]});
    else if(u.on&&accAcctSoon(u))out.push({key:"u-acctsoon:"+u.id,k:"user",sev:0,text:`${login}: ${i18n("срок учётной записи истекает")} ${accFmt(u.expires)}`,go:`accGo('user:${u.id}')`});
    if(accUserActive(u)&&!accUserRoles(u,true,st).length)out.push({key:"u-noroles:"+u.id,k:"user",sev:2,text:`${login}: ${i18n("нет действующих ролей, поэтому вход невозможен")}`,go:`accGo('user:${u.id}')`,act:[i18n("Выключить"),`accUserOn('${u.id}')`]});
    u.roles.forEach(id=>{
      if(accDirExpired(u,id))out.push({key:"u-exp:"+u.id+":"+id,k:"user",sev:1,text:`${login}: ${i18n("срок роли")} «${escHtml(accRoleName(id))}» ${i18n("истёк")} ${accFmt(accDirUntil(u,id))}`,go:`accGo('user:${u.id}')`,act:[i18n("Снять роль"),`accAssign('${u.id}','${id}',false)`]});
      else if(accDirSoon(u,id))out.push({key:"u-soon:"+u.id+":"+id,k:"user",sev:0,text:`${login}: ${i18n("роль")} «${escHtml(accRoleName(id))}» ${i18n("истекает")} ${accFmt(accDirUntil(u,id))}`,go:`accGo('user:${u.id}')`});
    });
    if(accUserActive(u)&&accUserRoles(u,true,st).length&&accStale(u)&&u.login!==ACC_ME)out.push({key:"u-stale:"+u.id,k:"user",sev:1,text:`${login}: ${i18n("не входил")} ${accAgo(u.last)}`,go:`accGo('user:${u.id}')`,act:[i18n("Выключить"),`accUserOn('${u.id}')`]});
  });
  // Ключи доступа к потоку (0.53.0): срок кончается в ближайшие 14 дней или уже кончился — событие журнала об этом не приходит
  if(accKeysOn())(accKeys?.items||[]).forEach(k=>{const u=accUser(k.userId,st),login=escHtml(u?.login||k.userId),n=escHtml(k.name);
    if(k.state==="expired")out.push({key:"k-exp:"+k.id,k:"user",sev:1,text:`${login}: ${i18n("срок ключа доступа")} «${n}» ${i18n("кончился")} ${accKeyDate(k.expiresAt)}`,go:`accGo('user:${k.userId}','keys')`});
    else if(accKeySoon(k))out.push({key:"k-soon:"+k.id,k:"user",sev:0,text:`${login}: ${i18n("срок ключа доступа")} «${n}» ${i18n("кончается")} ${accKeyDate(k.expiresAt)}`,go:`accGo('user:${k.userId}','keys')`});
  });
  const admins=us.filter(u=>accProven(u,st)),adm=rs.find(r=>r.g.unr);
  if(admins.length===1)out.push({key:"one-admin",k:"user",sev:2,text:`${i18n("Администратор только один —")} ${escHtml(admins[0].login)}: ${i18n("если вы потеряете пароль, никто не сможет восстановить систему")}`,go:`accGo('role:${adm.id}','members')`});
  return out.sort((a,b)=>b.sev-a.sev);
}
// Моргнуть строками с исключениями-понижениями на вкладке «Объекты»
function accFlashExov(){accFlash(()=>[...document.querySelectorAll(".acc-exov")].map(e=>e.closest("tr")))}
function accCheckUI(){
  const srvIss=accIssues(accSrv()),edIss=accIssues(),edKeys=new Set(edIss.map(x=>x.key)),srvKeys=new Set(srvIss.map(x=>x.key));
  // Строки с сервера; решённые в черновике остаются зачёркнутыми, новые из
  // черновика помечены — пока не нажато «Применить», ничего не изменилось.
  const list=[...srvIss.map(x=>({...x,done:!edKeys.has(x.key)})),...edIss.filter(x=>!srvKeys.has(x.key)).map(x=>({...x,fresh:true}))].sort((a,b)=>b.sev-a.sev||(a.done?1:0)-(b.done?1:0));
  const sec=(title,k)=>{const l=list.filter(x=>x.k===k);if(!l.length)return"";
    return card(`${i18n(title)} (${l.filter(x=>!x.done).length})`,`<div class="acc-issues">${l.map(x=>`<div class="acc-issue sev${x.sev} ${x.done?"done":""}"><span class="acc-issue-dot"></span><button type="button" class="lk" ${onEv("click",x.go)}>${x.text}</button>${x.done?`<span class="acc-chip sm">${i18n("решено в черновике")}</span>`:x.fresh?`<span class="acc-chip warn sm">${i18n("появится после применения")}</span>`:""}${x.act&&!x.done?`<button type="button" class="btn s" ${onEv("click",x.act[1])}>${x.act[0]}</button>`:""}</div>`).join("")}</div>`)};
  paintMain(mainHd("",i18n("Права"),ACC_SUB,accListTabs(),accActsHtml())
    +`<div class="sc">${list.length?`<p class="acc-hint">${i18n("Что не используется, истекло или противоречит другим настройкам. Красное мешает людям работать. Жёлтое нужно исправить. Серое — для информации. Консоль добавляет действия отсюда в черновик")}</p>`:`<div class="nt ok">${i18n("Ошибок нет. Роли назначены, сроки не истекли, неиспользуемых учётных записей нет")}</div>`}
      ${sec("Пользователи и назначения","user")}${sec("Группы пользователей и каталоги","group")}${sec("Роли","role")}</div>`);
}

// ── Папка ──
// Страница папки: права всех ролей на неё и её состав. Состав меняется
// в «Оборудовании» — это та же папка.
function accGroupUI(gid){
  const g=accGroupRow(gid);
  if(!["rights","members"].includes(accTab))accTabSet("rights");
  const tabsH=[["rights","Права ролей"],["members","Состав"]].map(([id,x])=>`<button class="tab ${accTab===id?"on":""}" ${onEv("click",["accTabGo",id])}>${i18n(x)}</button>`).join("");
  const chain=accChain(gid,g.dom).reverse();
  const cr=`<button type="button" class="cr-link" ${onEv("click",["accGo","roles"])}>${i18n("Права")}</button><span class="cr-sep">/</span>`+chain.slice(0,-1).map(id=>`<button type="button" class="cr-link" ${onEv("click",["accGo",`grp:${id}`])}>${escHtml(accGroupRow(id).name)}</button><span class="cr-sep">/</span>`).join("");
  const title=`<span class="hd-ic">${ic(g.root?"domain":"folder")}</span>${escHtml(g.root?accGroupName(gid):g.name)}`;
  const act=accActsHtml()+(g.root?"":`<button type="button" class="btn s" ${onEv("click",["openNode",gid,{app:"hw"}])}>${i18n("Открыть в «Оборудовании»")}</button>`);
  let body;
  if(accTab==="rights"){
    const rows=accRoles().map(r=>({rid:r.id,gid,label:r.n+(accIsOwn(r.id)?` · ${i18n("ваша роль")}`:""),depth:0,ro:accIsOwn(r.id)||r.g.unr,unr:r.g.unr,dom:g.dom}));
    body=card("Права ролей на папку",accMatrixHtml(rows,i18n("Роль"),"grp:"+gid));
  }else{
    const ids=g.root?accObjects(g.dom).filter(o=>!ACC_NOFOLDER.has(o.type)).map(c=>c.id):[...folderDeviceIds(folderById(gid))];
    const items=ids.map(id=>find(id)?.n).filter(Boolean);
    body=(g.root?`<div class="nt">${i18n("Корневая папка содержит все устройства домена. Объект нельзя убрать из неё")}</div>`:`<div class="nt">${i18n("Объект может быть в нескольких папках. Состав папки изменяют в «Оборудовании»")}</div>`)
      +listCard({key:"accgm:"+gid,how:"acc",title:"Объекты папки",items,
        text:n=>[locName(n),LB[n.type]||n.type],
        row:n=>{const also=accObjGroups(n.id,g.dom).filter(x=>x!==gid&&x!==g.dom);
          return`<div class="it" ${onEv("click",["openNode",n.id,{app:"hw",tab:handCam(n)?"acc":"gen"}])}><span>${ic(n.type)}</span><span>${escHtml(locName(n))}<small>${LB[n.type]||n.type}${also.length?` · ${i18n("ещё в:")} ${also.map(x=>escHtml(accGroupRow(x)?.name||x)).join(", ")}`:""}</small></span></div>`},
        ph:"Найти объект",unit:"объект|объекта|объектов",empty:"В папке нет объектов"});
  }
  paintMain(mainHd(cr,title,g.root?"Корневая папка устройств домена":`${i18n("Папка устройств")} · ${accDomName(g.dom)}`,tabsH,act)+`<div class="sc">${body}</div>`);
}

// ── Общее для боковых окон ──
function accDrawer(id,title,raw){  // raw — заголовок уже собран из переведённых частей
  if(!document.getElementById(id)){
    document.body.insertAdjacentHTML("beforeend",`<div class="mask wz-mask" id="${id}">
      <div class="dr acc-wiz wz-win wz-m" ${onEv("click",onEv.stop)}><div class="dh"><b id="${id}T"></b><span class="dev-step-n" id="${id}N"></span>${wzToolsHtml(id)}</div>
      <div class="wz-bar" id="${id}St"></div><div class="db" id="${id}Bd"></div><div class="df" id="${id}Ft"></div></div></div>`);
  }
  document.getElementById(id+"T").textContent=raw?title:i18n(title);
  document.getElementById(id).classList.add("open");
  setTimeout(()=>document.querySelector(`#${id}Bd input`)?.focus(),30);
}
function accDrawerOpen(id){return!!document.getElementById(id)?.classList.contains("open")}
function accDrawerClose(id){
  const el=document.getElementById(id);if(!el)return;
  el.classList.remove("open");
  wzFitSt.delete(el.querySelector(".wz-win"));
  // Тело очищаем: иначе одинаковые id полей двух окон мешали бы живой проверке.
  document.getElementById(id+"Bd").innerHTML="";
  if(id==="accWiz")accWz=null;if(id==="accUd")accUd=null;if(id==="accBulk")accBkSet(null);if(id==="accImp")accIm=null;if(id==="accAdd")accAdSet(null);if(id==="accUg")accUgd=null;if(id==="accGm")accGm=null;if(id==="accCg")accCg=null;if(id==="accCt")accCt=null;
}
function accPwdRulesOf(pwd,login){
  const l=login.trim().toLowerCase();
  const P=ACC_PWD,out=[[`${i18n("не короче")} ${P.minLength} ${i18n("знаков")}`,pwd.length>=P.minLength]];
  const L=/\p{L}/u.test(pwd),D=/\d/.test(pwd);
  if(P.letter&&P.digit)out.push([i18n("минимум одна буква и одна цифра"),L&&D]);
  else if(P.letter)out.push([i18n("хотя бы одна буква"),L]);
  else if(P.digit)out.push([i18n("хотя бы одна цифра"),D]);
  if(P.notLogin)out.push([i18n("без логина внутри"),!l||!pwd.toLowerCase().includes(l)]);
  return out;
}
function accPwdRulesHtmlOf(pwd,login){return accPwdRulesOf(pwd,login).map(([t,ok])=>`<span class="${pwd?(ok?"ok":"bad"):""}">${ok&&pwd?lu("check",12):"•"} ${t}</span>`).join("")}
function accGenPwd(){
  const a="abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ",d="23456789";
  let p="";for(let i=0;i<10;i++)p+=(i%4===3?d:a)[Math.floor(Math.random()*(i%4===3?d:a).length)];
  return p;
}
const taken=(list,v)=>list.some(x=>x.trim().toLowerCase()===v.trim().toLowerCase());
function accLoginIssue(login){
  if(!login.trim())return"Заполните поле";
  if(/\s/.test(login)||login.length>64)return"Логин должен быть без пробелов и не длиннее 64 знаков";
  if(taken(accUsers().map(u=>u.login),login))return"Логин уже занят";
  return null;
}
function accEmailIssue(email){return email.trim()&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())?"Проверить e-mail. Нужен адрес вида name@example.com":null}
function accPwdIssue(pwd,login){return!pwd?"Заполните поле":accPwdRulesOf(pwd,login).some(x=>!x[1])?"Пароль не соответствует политике паролей":null}
// Пароль в мастере роли (wz) и в карточке пользователя (ud)
function accPwdW(k){return k==="wz"?accWz:accUd}
function accPwdRender(k){k==="wz"?accWzRender():accUdRender()}
function accPwdGen(k){const w=accPwdW(k);w.pwd=accGenPwd();w.show=true;accPwdRender(k)}
function accPwdShow(k){const w=accPwdW(k);w.show=!w.show;accPwdRender(k)}
function accPwdFieldHtml(w,setFn,genFn,toggleFn,errFn){
  return`<div class="acc-wz-f" style="margin-top:12px"><label>${i18n("Пароль")}</label>
      <div class="acc-pwd"><input type="${w.show?"text":"password"}" value="${escHtml(w.pwd)}" autocomplete="new-password" data-pwd ${onEv("input",setFn)}>
        <button type="button" class="btn s" ${onEv("click",toggleFn)}>${i18n(w.show?"Скрыть":"Показать")}</button>
        <button type="button" class="btn s" ${onEv("click",genFn)}>${i18n("Сгенерировать")}</button></div>
      <div class="acc-rules" id="accPwdRules">${accPwdRulesHtmlOf(w.pwd,w.login)}</div>${errFn("pwd")}
      <p class="acc-hint" style="margin-top:8px">${i18n("После создания консоль не показывает пароль. Передать пароль пользователю безопасным способом")}</p></div>`;
}

// ── Мастер «Новая роль» ──
// Роль → Права → Кому → Итог. Сначала — что роль даёт, потом — кому; людей
// можно не назначать вовсе («Пока никому»): их добавляют потом на странице
// роли. Всё попадает в черновик, как и остальные правки; на сервер — через
// общее «Применить…» с последствиями.
const ACC_WZ=[["role","Роль"],["rights","Права"],["user","Кому"],["plan","Проверка"]];
let accWz=null;
function accWzSet(v){return accWz=v}
// Основа роли выбирается на первом шаге: пустая, встроенный шаблон или
// существующая роль. При переданном id мастер сразу заполняется этой ролью.
function accWzOpen(rid){
  accMenuClose();accData();
  const copy=typeof rid==="string";
  wzStart("accWiz",()=>{
    accWz={step:0,tried:new Set(),name:"",comment:"",tz:0,sup:{role:"",login:false,export:false},who:"none",login:"",uname:"",email:"",on:true,pwd:"",show:false,must:true,until:"",expires:"",
      assigned:new Set(),ugs:new Set(),pk:{tab:"groups",q:"",chip:"all"},base:"",baseName:"",lostGrp:0,skipUnr:false,g:accNoRights(),grp:{},snapG:null,snapGrp:null};
    const src=copy?accRole(rid):null;
    if(src){accWzFill("role:"+src.id);let n=`${src.n} (${i18n("копия")})`,k=2;while(accRoles().some(x=>x.n===n))n=`${src.n} (${i18n("копия")} ${k++})`;accWz.name=n}else accWzFill("");
    accDrawer("accWiz","Новая роль");
    accWzRender();
  },()=>!copy);
}
function accWzIsOpen(){return accDrawerOpen("accWiz")}
function accWzClose(){accDrawerClose("accWiz")}
function accWzErrs(){
  const w=accWz,e={};
  if(!w.name.trim())e.name="Заполните поле";
  else if(taken(accRoles().map(r=>r.n),w.name))e.name="Роль с таким именем уже есть";
  if(w.who==="new"){
    e.login=accLoginIssue(w.login);e.email=accEmailIssue(w.email);e.pwd=accPwdIssue(w.pwd,w.login);
    if(w.expires&&accDays(w.expires)<0)e.expires="Срок уже прошёл";
  }else if(w.who==="pick"&&!w.assigned.size&&!w.ugs.size)e.assigned="Выбрать группы или пользователей, или «Пока никому»";
  if((w.who==="new"||w.who==="pick"&&w.assigned.size)&&w.until&&accDays(w.until)<0)e.until="Срок уже прошёл";
  return e;
}
const ACC_WZ_FIELDS={role:["name"],user:["login","email","pwd","assigned","until","expires"],rights:[],plan:[]};
function accWzBlocked(step){const e=accWzErrs();return ACC_WZ_FIELDS[step].some(k=>e[k])}
function accErr(k){const e=accWz.tried.has(k)?accWzErrs()[k]:"";return`<div class="fld-err" id="accE_${k}">${e?i18n(e):""}</div>`}
// Живая проверка без перерисовки: поле не теряет фокус и курсор.
function accWzLive(){
  const st=ACC_WZ[accWz.step][0],e=accWzErrs();
  ACC_WZ_FIELDS[st].forEach(k=>{const el=document.getElementById("accE_"+k);if(el)el.textContent=accWz.tried.has(k)&&e[k]?i18n(e[k]):""});
  const pr=document.getElementById("accPwdRules");if(pr)pr.innerHTML=accPwdRulesHtmlOf(accWz.pwd,accWz.login);
  accWzChrome();
}
function accWzPut(k,v){accWz[k]=v;accWz.tried.add(k);accWzLive()}
// Мастер новой роли
function accWzBack(){accWz.step--;accWzRender()}
function accWzGo(i){accWz.step=+i;accWzRender()}
function accWzField(k,v){accWz[k]=v}
function accWzTz(v){accWz.tz=+v}
function accWzOnToggle(){accWz.on=!accWz.on;accWzRender()}
function accWzG(k,v){accWz.g[k]=v;accWzRender()}
// Супервизор: без роли — без подтверждений; выбрали роль — по умолчанию подтверждает вход
function accWzSupRole(v){accWz.sup.role=v;if(!v){accWz.sup.login=false;accWz.sup.export=false}else if(!accWz.sup.login&&!accWz.sup.export)accWz.sup.login=true;accWzRender()}
function accWzSup(k,on){accWz.sup[k]=on}
function accWzWho(k){accWz.who=k;accWzRender()}
function accWzPkQ(v){accWz.pk.q=v;typeLater("accWzPk",late=>{if(late&&!document.getElementById("accWzSel"))return;accWzPkLive()},!String(v||"").trim())}  // шаг мастера сменили, пока ждали паузы
function accWzPkTab(id){accWz.pk.tab=id;accWz.pk.q="";accWzRender()}
function accWzPkChip(id){accWz.pk.chip=id;accWzPkLive()}
function accWzPkSel(){accWz.pk={tab:"users",q:"",chip:"sel"};accWzRender()}
function accWzAssignedClear(){accWz.assigned.clear();accWzPkLive()}
const ACC_WZ_LB={name:"Имя роли",login:"Логин",email:"E-mail",pwd:"Пароль",until:"Срок роли",expires:"Срок учётной записи"};
function accWzBarHtml(){
  const w=accWz;
  return wzBarHtml(ACC_WZ.map(([k,t])=>({k,t})),w.step,i=>ACC_WZ.slice(0,i).every(([k])=>!accWzBlocked(k)),["accWzGo"]);
}
function accWzFootHtml(){
  const w=accWz,st=ACC_WZ[w.step][0],last=w.step===ACC_WZ.length-1,e=accWzErrs();
  const why=wzErrSum(ACC_WZ_FIELDS[st],e,ACC_WZ_LB),nm=w.name.trim();
  const who=w.who==="new"?(w.login.trim()?`${i18n("получит")} ${escHtml(w.login.trim())}`:""):w.who==="pick"?`${i18n("получат")}: ${accWho(accWzPeople().size)}`:"";
  const sum=why?escHtml(why):[nm?`${i18n("Роль")} «${escHtml(nm)}»`:"",who].filter(Boolean).join(" · ");
  return wzFootHtml({cancel:["wzCancel","accWiz"],sum,back:w.step?["accWzBack"]:null,next:{label:i18n(last?"В черновик":"Далее"),on:["accWzNext"],off:!!why}});
}
// Ввод не перерисовывает тело: поле не теряет фокус, а подвал и шаги видят новое значение
function accWzChrome(){
  if(!accWz)return;
  document.getElementById("accWizSt").innerHTML=accWzBarHtml();
  document.getElementById("accWizFt").innerHTML=accWzFootHtml();
}
function accWzRender(){
  const w=accWz;if(!w)return;
  const st=ACC_WZ[w.step][0];
  wzPaintDr("accWiz",st,{role:"m",rights:"xl tall split",user:w.who==="pick"?"xl tall split":"l",plan:"l"}[st],accWzBarHtml(),{role:accWzRole,user:accWzUser,rights:accWzRights,plan:accWzPlan}[st](),accWzFootHtml());
  wzSave("accWiz");
}
function accWzNext(){
  const w=accWz,st=ACC_WZ[w.step][0];
  if(accWzBlocked(st)){ACC_WZ_FIELDS[st].forEach(k=>w.tried.add(k));accWzRender();document.querySelector("#accWizBd .fld-err:not(:empty)")?.parentElement?.querySelector("input")?.focus();return}
  if(st==="plan"){
    const i=ACC_WZ.findIndex(([k])=>accWzBlocked(k));
    if(i>=0){ACC_WZ_FIELDS[ACC_WZ[i][0]].forEach(k=>w.tried.add(k));w.step=i;accWzRender();return}
    accWzApply();return;
  }
  w.step++;accWzRender();
}
function accWzRole(){
  const w=accWz,sup=w.sup;
  return`<div class="acc-wz-f"><label>${i18n("Имя роли")}</label><input type="text" value="${escHtml(w.name)}" placeholder="${i18n("Например, Диспетчер")}" ${onEv("input",["accWzPut","name",onEv.value])}>${accErr("name")}</div>
    ${accWzBaseHtml()}
    <div class="acc-wz-f"><label>${i18n("Комментарий")}</label><input type="text" value="${escHtml(w.comment)}" ${onEv("input",["accWzField","comment",onEv.value])}></div>
    ${can("feature:accessLoginSchedule")?`<div class="acc-wz-f"><label>${i18n("Расписание входа")}</label><select ${onEv("change",["accWzTz",onEv.value])}>${ACC_TZ_CODES.map(c=>`<option value="${c}" ${c===w.tz?"selected":""}>${accTzText(c)}</option>`).join("")}</select>
      <p class="acc-hint" style="margin-top:6px">${i18n("Вне расписания пользователи роли не смогут войти. Срок действия роли задают для назначения на шаге «Кому»")}</p></div>`:""}
    ${can("feature:accessSupervision")?`<div class="acc-wz-f"><label>${i18n("Подтверждение супервизором")}</label><select ${onEv("change",["accWzSupRole",onEv.value])}><option value="">${i18n("не требуется")}</option>${accRoles().map(x=>`<option value="${x.id}" ${x.id===sup.role?"selected":""}>${i18n("роль")} «${escHtml(x.n)}»</option>`).join("")}</select>
      ${sup.role?`<div class="acc-chips" style="margin-top:6px"><label class="acc-chk"><input type="checkbox" ${sup.login?"checked":""} ${onEv("change",["accWzSup","login",onEv.checked])}> ${i18n("вход")}</label><label class="acc-chk"><input type="checkbox" ${sup.export?"checked":""} ${onEv("change",["accWzSup","export",onEv.checked])}> ${i18n("экспорт")}</label></div>`:""}<p class="acc-hint" style="margin-top:6px">${i18n("Пользователь роли сможет войти или выгрузить видео, только когда пользователь выбранной роли подтвердит это")}</p></div>`:""}`;
}
function accWzBaseHtml(){
  const w=accWz;
  const tpls=Object.entries(ACC_TPL).map(([k,v])=>`<option value="tpl:${k}" ${w.base==="tpl:"+k?"selected":""}>${i18n(v[0])}</option>`).join("");
  const roles=accRoles().map(r=>`<option value="role:${r.id}" ${w.base==="role:"+r.id?"selected":""}>${escHtml(r.n)}</option>`).join("");
  return`<div class="acc-wz-f"><label>${i18n("На основе")}</label><select ${onEv("change",["accWzBase",onEv.value])}><option value="" ${w.base?"":"selected"}>${i18n("Пустая роль")}</option>
      <optgroup label="${i18n("Встроенные шаблоны")}">${tpls}</optgroup><optgroup label="${i18n("Существующие роли")}">${roles}</optgroup></select>
      <p class="acc-hint" style="margin-top:6px">${i18n("Консоль сразу заполнит права. На шаге «Права» их можно изменить")}</p></div>`;
}
// Заполняет права мастера по основе, не перерисовывая окно. У роли берём её
// глобальные права, расписание, супервизора и права на камеры в папках текущего
// домена, которые мастер умеет показывать; остальное не переносится.
function accWzFill(v){
  const w=accWz;w.base=v;w.baseName="";w.lostGrp=0;w.skipUnr=false;w.grp={};w.g=accNoRights();w.tz=0;w.sup={role:"",login:false,export:false};
  const t=v.startsWith("tpl:")?v.slice(4):"",r=v.startsWith("role:")?accRole(v.slice(5)):null;
  if(t&&ACC_TPL[t]){w.g=accTplOwn(t);w.baseName=i18n(ACC_TPL[t][0])}
  else if(r){
    w.g={...accNoRights(),...accClone(r.own)};w.baseName=r.n;w.comment=r.comment||"";
    if(w.g.unr){w.g.unr=false;w.skipUnr=true}
    w.tz=r.tz||0;w.sup=accClone(r.sup||{role:"",login:false,export:false});
    const vis=new Set(accGroups(domainFilter).filter(x=>x.depth<=2).map(x=>x.id));
    Object.entries(r.groups||{}).forEach(([gid,o])=>{if(!o.cam)return;if(vis.has(gid))w.grp[gid]=o.cam;else w.lostGrp++});
  }else w.base="";
  w.snapG=accClone(w.g);w.snapGrp=accClone(w.grp);
}
function accWzBase(v){accWzFill(v);accWzRender()}
// Что сказать о происхождении прав: сравниваем с тем, чем заполнили, поэтому
// правка и возврат к исходному не считаются изменением.
function accWzBaseText(){
  const w=accWz,kind=w.base.startsWith("role:")?"role":w.base.startsWith("tpl:")?"tpl":"";
  const dirty=accCanon(w.g)!==accCanon(w.snapG)||accCanon(w.grp)!==accCanon(w.snapGrp);
  if(!kind)return i18n(dirty?"Заполнено вручную":"Пустая роль, права не заданы");
  return`${i18n(kind==="role"?"Заполнено по роли":"Заполнено по шаблону")} «${escHtml(w.baseName)}»${dirty?`, ${i18n("изменено вручную")}`:""}`;
}
function accWzBaseNote(){
  const w=accWz;
  const lost=w.base.startsWith("role:")?`<br>${i18n("Консоль не копирует права на объекты и другие типы устройств, а также назначения. Назначить роль тем же пользователям можно на шаге «Кому»")}${w.lostGrp?`, ${i18n("права на папки других доменов и глубже второго уровня")}`:""}${w.skipUnr?`, ${i18n("особый статус встроенной роли «Администратор» (обход всех проверок)")}`:""}`:"";
  return`<div class="nt">${accWzBaseText()}${lost}</div>`;
}
// «Кому»: группы пользователей (основной путь — одна строка вместо десятков
// галочек), отдельные пользователи или новый пользователь. Выбранное — чипами
// над списком. Пользователи не показываются, пока не ищут и не выбран фильтр:
// их сотни. При роли «на основе» можно одним нажатием назначить тем же.
function accWzUser(){
  const w=accWz;
  const mode=`<div class="acc-seg">${[["none","Пока никому"],["pick","Группы и пользователи"],["new","Новый пользователь"]].map(([k,t])=>`<button type="button" class="${w.who===k?"on":""}" ${onEv("click",["accWzWho",k])}>${i18n(t)}</button>`).join("")}</div>`;
  const head=accWzSameHtml()+mode;
  const until=lbl=>`<div class="acc-wz-f" style="margin-top:12px"><label>${i18n(lbl)}</label><div class="acc-pwd"><input type="date" value="${w.until}" style="max-width:200px" ${onEv("change",["accWzPut","until",onEv.value])}><span class="sub" style="align-self:center">${i18n("пусто — бессрочно")}</span></div>${accErr("until")}</div>`;
  if(w.who==="none")return head+`<p class="acc-hint" style="margin-top:12px">${i18n("Консоль создаст роль без пользователей. Пользователей можно добавить потом на странице роли: «Назначения» → «Добавить пользователей…». Или через группу пользователей")}</p>`;
  if(w.who==="new")return head+`<div class="g" style="margin-top:14px">
      <div><label>${i18n("Логин")}</label><input type="text" value="${escHtml(w.login)}" autocomplete="off" ${onEv("input",["accWzPut","login",onEv.value])}>${accErr("login")}</div>
      <div><label>${i18n("Имя")}</label><input type="text" value="${escHtml(w.uname)}" ${onEv("input",["accWzField","uname",onEv.value])}></div>
      <div><label>E-mail</label><input type="text" value="${escHtml(w.email)}" ${onEv("input",["accWzPut","email",onEv.value])}>${accErr("email")}</div>
      <div><label>${i18n("Состояние")}</label><div class="ln ln-sw" style="padding:6px 0">${accSw(w.on,"accWzOnToggle()",false,"Включён")}<div>${i18n(w.on?"Включён":"Выключен")}</div></div></div>
      <div><label>${i18n("Учётная запись действует до")}</label><input type="date" value="${w.expires}" ${onEv("change",["accWzPut","expires",onEv.value])}>${accErr("expires")}</div>
    </div>
    ${accPwdFieldHtml(w,"accWzPut('pwd',this.value)","accPwdGen('wz')","accPwdShow('wz')",accErr)}${until("Роль действует до")}`;
  const ug=w.pk.tab==="groups";
  return head+`<div class="wz-cols" style="margin-top:12px"><div class="wz-col wz-col-fill">
    <div class="acc-filts" id="accWzPkT" style="margin:0 0 8px">${accWzTabsHtml()}</div>
    <div class="sq lst-sq" style="margin:0 0 8px"><span class="sq-lead">${IC_FIND}</span><input type="text" value="${escHtml(w.pk.q)}" placeholder="${i18n(ug?"Название группы…":"Логин или имя…")}" autocomplete="off" ${onEv("input",["accWzPkQ",onEv.value])}></div>
    ${ug?"":`<div class="acc-filts" id="accWzPkF" style="margin-bottom:8px">${accWzFiltHtml()}</div>`}
    <div class="acc-ad-h"><span class="sub" id="accWzPkCnt">${accWzCntText()}</span>${accWzAllHtml()}</div>
    <div class="acc-ulist" id="accWzUl">${accWzListHtml()}</div>${accErr("assigned")}
    </div><div class="wz-col">
    <div class="wsec">${i18n("Выбрано")}</div>
    <div class="acc-pk-sel" id="accWzSel">${accWzSelHtml()}</div>
    ${until("Роль действует до (для пользователей с личным назначением)")}
    <p class="acc-hint" style="margin-top:6px">${i18n("Срок для группы задают на странице группы. Этот срок общий для всех ролей группы")}</p>
    </div></div>`;
}
function accWzPool(){return accUsers().filter(u=>u.login!==ACC_ME)}
function accWzFound(){
  const pk=accWz.pk,q=pk.q.trim().toLowerCase();
  if(pk.tab==="groups")return accGroupsAll().filter(g=>!q||g.n.toLowerCase().includes(q));
  if(!q&&pk.chip==="all")return[];
  return accWzPool().filter(u=>(pk.chip==="all"||(pk.chip==="sel"?accWz.assigned.has(u.id):pk.chip==="none"?!accUserRoles(u,false).length:!!u.ldap))&&(!q||u.login.toLowerCase().includes(q)||u.name.toLowerCase().includes(q)));
}
// Кто получит роль: выбранные лично и участники выбранных групп, без повторов.
function accWzPeople(){const w=accWz;return new Set([...w.assigned,...[...w.ugs].flatMap(id=>accUG(id)?.members||[])])}
function accWzTabsHtml(){
  const w=accWz;
  return[["groups","Группы пользователей",accGroupsAll().length,w.ugs.size],["users","Пользователи",accWzPool().length,w.assigned.size]]
    .map(([id,t,n,k])=>`<button type="button" class="acc-filt ${w.pk.tab===id?"on":""}" ${onEv("click",["accWzPkTab",id])}>${i18n(t)} <b>${n}</b>${k?` · ${i18n("выбрано")} <b>${k}</b>`:""}</button>`).join("");
}
function accWzFiltHtml(){
  const pk=accWz.pk,pool=accWzPool();
  return[["all","Все",pool.length],["sel","Выбранные",accWz.assigned.size],["none","Без ролей",pool.filter(u=>!accUserRoles(u,false).length).length],["ldap","LDAP",pool.filter(u=>u.ldap).length]]
    .map(([id,t,n])=>`<button type="button" class="acc-filt ${pk.chip===id?"on":""}" ${onEv("click",["accWzPkChip",id])}>${i18n(t)} <b>${n}</b></button>`).join("");
}
function accWzListHtml(){
  const w=accWz,pk=w.pk,list=accWzFound();
  if(pk.tab==="groups"){
    if(!list.length)return`<p class="sub">${i18n(accGroupsAll().length?"Ничего не найдено":"Групп пользователей нет")}</p>`;
    return list.map(g=>`<label class="acc-chk"><input type="checkbox" ${w.ugs.has(g.id)?"checked":""} ${onEv("change",["accWzPick","g",`${g.id}`,onEv.checked])}>
      <span>${escHtml(g.n)}${g.src?` <span class="acc-chip sm">LDAP</span>`:""} <span class="sub">— ${accWho(g.members.length)} · ${g.roles.length?g.roles.map(id=>escHtml(accRoleName(id))).join(", "):i18n("ролей нет")}${g.until?` · ${i18n("роли до")} ${accFmt(g.until)}`:""}</span></span></label>`).join("");
  }
  if(!list.length)return`<p class="sub">${i18n(!pk.q.trim()&&pk.chip==="all"?"Ввести логин или имя. Или выбрать фильтр «Без ролей» или «LDAP»":"Ничего не найдено")}</p>`;
  const via=new Map();[...w.ugs].forEach(id=>{const g=accUG(id);(g?.members||[]).forEach(u=>{if(!via.has(u))via.set(u,g)})});
  const MAX=200;
  return list.slice(0,MAX).map(u=>{const g=via.get(u.id),rs=accUserRoles(u,false);
    return`<label class="acc-chk"><input type="checkbox" ${w.assigned.has(u.id)?"checked":""} ${onEv("change",["accWzPick","u",`${u.id}`,onEv.checked])}>
      <span>${escHtml(u.login)}${u.ldap?` <span class="acc-chip sm">LDAP</span>`:""} <span class="sub">— ${escHtml(u.name)}${rs.length?" · "+rs.map(id=>escHtml(accRoleName(id))).join(", "):""}${g?` · ${i18n("получит через группу")} «${escHtml(g.n)}»`:""}</span></span></label>`}).join("")
    +(list.length>MAX?`<p class="sub">${i18n("Показаны первые")} ${MAX} ${i18n("из")} ${list.length}: ${i18n("уточните поиск")}</p>`:"");
}
function accWzSelHtml(){
  const w=accWz,gs=[...w.ugs].map(id=>accUG(id)).filter(Boolean),us=[...w.assigned].map(id=>accUser(id)).filter(Boolean);
  if(!gs.length&&!us.length)return`<span class="sub">${i18n("Пока никто не выбран. Отметить группы или пользователей слева")}</span>`;
  const x=(k,id,n)=>`<button type="button" class="x" aria-label="${i18n("Убрать")} ${escHtml(n)}" data-tip="${i18n("Убрать")}" ${onEv("click",["accWzPick",`${k}`,`${id}`,false,true])}>${lu("x",12)}</button>`;
  // Много выбранных лично — одним чипом: список целиком — фильтр «Выбранные».
  const MAX=10;
  return gs.map(g=>`<span class="acc-chip ug" data-tip="${i18n("Группа пользователей")}"><small>${i18n("группа")}</small> ${escHtml(g.n)} <small>${g.members.length}</small>${x("g",g.id,g.n)}</span>`).join("")
    +(us.length>MAX?`<span class="acc-chip"><button type="button" class="lk" ${onEv("click",["accWzPkSel"])}>${i18n("лично")} — ${accWho(us.length)}</button><button type="button" class="x" aria-label="${i18n("Убрать всех выбранных лично")}" data-tip="${i18n("Убрать всех выбранных лично")}" ${onEv("click",["accWzAssignedClear"])}>${lu("x",12)}</button></span>`
      :us.map(u=>`<span class="acc-chip">${escHtml(u.login)}${x("u",u.id,u.login)}</span>`).join(""))
    +`<span class="acc-pk-tot">${i18n("Роль получат")}: <b>${accWho(accWzPeople().size)}</b> · <button type="button" class="lk lk-act" ${onEv("click",["accWzPkClear"])}>${i18n("Очистить")}</button></span>`;
}
function accWzCntText(){const w=accWz,list=accWzFound();return list.length||w.pk.q.trim()||w.pk.chip!=="all"||w.pk.tab==="groups"?`${i18n("Найдено")}: ${list.length}`:""}
function accWzAllHtml(){
  const w=accWz,list=accWzFound(),ug=w.pk.tab==="groups",sel=ug?w.ugs:w.assigned,all=list.length>0&&list.every(x=>sel.has(x.id));
  return`<button type="button" class="lk lk-act" id="accWzPkAll" ${onEv("click",["accWzPkAll"])} ${list.length?"":"hidden"}>${all?i18n("Снять выделение"):`${i18n(ug?"Выбрать все найденные":"Выбрать всех найденных")} (${list.length})`}</button>`;
}
// Перерисовывает всё, кроме поля поиска: оно не теряет фокус.
function accWzPkLive(){
  const w=accWz;if(!w||w.who!=="pick")return;
  accWzChrome();
  const el=document.getElementById("accWzUl");if(el)el.innerHTML=accWzListHtml();
  accWzPkFoot();
}
function accWzPkFoot(){
  const f=document.getElementById("accWzPkF");if(f)f.innerHTML=accWzFiltHtml();
  document.getElementById("accWzSel").innerHTML=accWzSelHtml();
  document.getElementById("accWzPkT").innerHTML=accWzTabsHtml();
  document.getElementById("accWzPkCnt").textContent=accWzCntText();
  document.getElementById("accWzPkAll").outerHTML=accWzAllHtml();
  accWzLive();
}
function accWzPick(k,id,on,fromChip){
  const sel=k==="g"?accWz.ugs:accWz.assigned;on?sel.add(id):sel.delete(id);
  if(fromChip)accWzPkLive();else accWzPkFoot();
}
function accWzPkAll(){
  const w=accWz,list=accWzFound(),sel=w.pk.tab==="groups"?w.ugs:w.assigned,all=list.length>0&&list.every(x=>sel.has(x.id));
  list.forEach(x=>all?sel.delete(x.id):sel.add(x.id));
  accWzPkLive();
}
function accWzPkClear(){accWz.ugs.clear();accWz.assigned.clear();accWzPkLive()}
// «Назначить тем же»: роль на основе существующей — те же группы и те же люди,
// кому она выдана лично. Сроки назначений не переносятся.
function accWzSameSrc(){
  const w=accWz;if(!w.base.startsWith("role:"))return null;
  const rid=w.base.slice(5),r=accRole(rid);if(!r)return null;
  const gs=accGroupsAll().filter(g=>g.roles.includes(rid)),us=accWzPool().filter(u=>u.roles.includes(rid));
  return gs.length||us.length?{r,gs,us,n:accRoleUsers(rid).filter(u=>u.login!==ACC_ME).length}:null;
}
function accWzSameHtml(){
  const w=accWz,s=accWzSameSrc();if(!s)return"";
  const done=w.who==="pick"&&s.gs.every(g=>w.ugs.has(g.id))&&s.us.every(u=>w.assigned.has(u.id));
  const parts=[];
  if(s.gs.length)parts.push(`${i18n(plural(s.gs.length,"группа|группы|групп"))} ${s.gs.map(g=>`«${escHtml(g.n)}»`).join(", ")}`);
  if(s.us.length)parts.push(`${i18n("лично")} — ${accWho(s.us.length)}`);
  return`<div class="nt acc-pk-same"><div>${i18n("Роль")} «${escHtml(s.r.n)}» ${i18n("сейчас у")} ${accWhoGen(s.n)}: ${parts.join("; ")}</div>
    ${done?`<span class="sub" style="white-space:nowrap">${lu("check",12)} ${i18n("Выбраны")}</span>`:`<button type="button" class="btn s" ${onEv("click",["accWzSame"])}>${i18n("Назначить тем же")}</button>`}</div>`;
}
function accWzSame(){
  const w=accWz,s=accWzSameSrc();if(!s)return;
  s.gs.forEach(g=>w.ugs.add(g.id));s.us.forEach(u=>w.assigned.add(u.id));
  w.who="pick";w.pk.tab=s.gs.length?"groups":"users";w.pk.q="";accWzRender();
}
function accWzResolved(){const r={own:accWz.g};accResolve(r);return r.g}
function accWzRights(){
  const w=accWz,g=accWzResolved();
  const feats=ACC_FEAT_GROUPS.map(gr=>`<div class="acc-fgrp-h">${i18n(gr)}</div><div class="acc-feat-grid">${ACC_FEATURES.filter(f=>f[2]===gr).map(([k,t])=>{
    return`<label class="acc-chk"><input type="checkbox" ${g.feat.includes(k)?"checked":""} ${onEv("change",["accWzFeat",`${k}`,onEv.checked])}> ${i18n(t)}</label>`}).join("")}</div>`).join("");
  const sel=(k,t,kind)=>`<div><label>${i18n(t)}</label>${accSelect(kind,g[k],`accWzG('${k}',this.value)`,false,false,t)}</div>`;
  const defs=ACC_DEF_GROUPS.map(gr=>`<div class="acc-fgrp-h">${i18n(gr)}</div><div class="g acc-g3">${ACC_DEFS.filter(d=>d[3]===gr).map(([k,t,kind])=>sel(k,t,kind)).join("")}</div>`).join("");
  const grows=accGroups(domainFilter).filter(x=>x.depth<=2).map(x=>`<tr><td style="padding-left:${8+x.depth*16}px">${escHtml(x.root?accGroupName(x.id):x.name)}</td><td class="acc-sel">${accSelect("cam",w.grp[x.id]||"",`accWzGrp('${x.id}',this.value)`,false,true,x.name)}</td></tr>`).join("");
  const noSignIn=accCanSignIn(g)?"":`<div class="nt err">${i18n("Без права «Вход в веб-интерфейс» пользователи роли не смогут войти")}</div>`;
  const noCams=accForbidsDef(g)&&!Object.values(w.grp).some(v=>v&&v!=="FORBID")?`<div class="nt">${i18n("Право на камеры по умолчанию — «Нет». Роль не будет видеть новые камеры. Выдать права на папку или изменить право по умолчанию")}</div>`:"";
  return`<div class="wz-cols"><div class="wz-col">${accWzBaseNote()}${noSignIn}
    <div class="wsec">${i18n("Доступ к функциям")}</div>${feats}
    <div class="wsec">${i18n("Карты, тревоги, закладки")}</div><div class="g acc-g3">${ACC_GLOB.map(([k,t,kind])=>sel(k,t,kind)).join("")}</div>
    <div class="wsec">${i18n("Права по умолчанию")}</div>${defs}
    </div><div class="wz-col">
    <div class="wsec">${i18n("Камеры по папкам устройств")} · ${accDomName(domainFilter)}</div>${noCams}
    <div class="acc-wz-grp"><table class="acc-tbl">${grows}</table></div>
    </div></div>`;
}
function accWzFeat(k,on){const w=accWz;w.g.feat=on?[...new Set([...w.g.feat,k])]:w.g.feat.filter(x=>x!==k);accWzRender()}
function accWzGrp(id,v){if(v)accWz.grp[id]=v;else delete accWz.grp[id];accWzRender()}
function accWzPlan(){
  const w=accWz,steps=[],g=accWzResolved();
  const nm=escHtml(w.name.trim()),until=w.until?` ${i18n("до")} ${accFmt(w.until)}`:"";
  const supTxt=accSupText({sup:w.sup});
  steps.push(`${i18n("Роль")} «${nm}»${w.comment.trim()?` — ${escHtml(w.comment.trim())}`:""}${can("feature:accessLoginSchedule")?`; ${i18n("вход")}: ${accTzText(w.tz).toLowerCase()}`:""}${can("feature:accessSupervision")?`; ${supTxt}`:""}`);
  if(w.who==="new"){
    steps.push(`${i18n("Пользователь")} <b>${escHtml(w.login)}</b>${w.uname.trim()?` (${escHtml(w.uname.trim())})`:""}${w.email.trim()?`, ${escHtml(w.email.trim())}`:""}, ${i18n(w.on?"включён":"выключен")}${w.expires?`, ${i18n("учётная запись до")} ${accFmt(w.expires)}`:""}, ${i18n("пароль задан")}${w.must?`, ${i18n("сменить при первом входе")}`:""}`);
    steps.push(`${i18n("Назначение")}: «${nm}» → <b>${escHtml(w.login)}</b>${until}`);
  }else if(w.who==="none")steps.push(`${i18n("Назначение")}: ${i18n("пока никому. Пользователей можно добавить на странице роли")}`);
  else{
    const gs=[...w.ugs].map(id=>accUG(id)).filter(Boolean),us=[...w.assigned].map(id=>accUser(id)).filter(Boolean),MAX=15;
    if(gs.length)steps.push(`${i18n("Назначение группам")}: ${gs.map(g=>`<b>${escHtml(g.n)}</b> (${accWho(g.members.length)}${g.until?`, ${i18n("роли группы до")} ${accFmt(g.until)}`:""})`).join(", ")}`);
    if(us.length)steps.push(`${i18n("Назначение лично")}${until}: ${us.slice(0,MAX).map(u=>`<b>${escHtml(u.login)}</b>`).join(", ")}${us.length>MAX?` ${i18n("и ещё")} ${us.length-MAX}`:""}`);
    steps.push(`${i18n("Роль получат")}: ${accWho(accWzPeople().size)}`);
  }
  const bt=accWzBaseText();
  steps.push(`${i18n("Основа прав")}: ${bt[0].toLowerCase()+bt.slice(1)}`);
  steps.push(`${i18n("Глобальные права")}: ${escHtml(accSummary(g))}; ${i18n("камеры по умолчанию")} — ${accLv("cam",g[accDefKey("cam")]).toLowerCase()}`);
  const gs=Object.entries(w.grp);
  steps.push(gs.length?`${i18n("Права на папки")}: ${gs.map(([id,v])=>`«${escHtml(accGroupName(id))}» — ${accLv("cam",v).toLowerCase()}`).join(", ")}`:`${i18n("Права на папки")}: ${i18n("не задаются")}`);
  const warn=[];
  if(!accCanSignIn(g))warn.push(`<div class="nt err">${i18n(w.who==="new"?"Пользователь не сможет войти в веб-интерфейс":"Без права «Вход в веб-интерфейс» пользователи роли не смогут войти")}</div>`);
  if(w.who==="new"&&!w.on)warn.push(`<div class="nt">${i18n("Консоль создаёт пользователя выключенным. Пользователь сможет войти после включения")}</div>`);
  return`${warn.join("")}<p class="acc-hint">${i18n("Консоль добавит всё это в черновик. Чтобы отправить на сервер, нажать «Применить…» в шапке. Там будут видны все изменения и их последствия для людей")}</p>
    <ol class="acc-plan">${steps.map(s=>`<li>${s}</li>`).join("")}</ol>`;
}
function accWzApply(){
  wzDrop("accWiz");
  const w=accWz,id=accNewId(),st=accSt();
  st.roles.push({id,n:w.name.trim(),comment:w.comment.trim(),tz:w.tz,sup:accClone(w.sup),own:accClone(w.g),groups:Object.fromEntries(Object.entries(w.grp).map(([g,v])=>[g,{cam:v}])),objs:{}});
  const until=w.until?{[id]:w.until}:{};
  if(w.who==="new")st.users.push({id:accNewId(),login:w.login.trim(),name:w.uname.trim(),email:w.email.trim(),on:w.on,roles:[id],last:null,created:accIso(0),until,expires:w.expires||"",web:0,mobile:0,ldap:"",pwd:w.pwd});
  else if(w.who==="pick"){
    st.users.forEach(u=>{if(w.assigned.has(u.id)&&!u.roles.includes(id)){u.roles.push(id);if(w.until){u.until=u.until||{};u.until[id]=w.until}}});
    (st.groups||[]).forEach(g=>{if(w.ugs.has(g.id)&&!g.roles.includes(id))g.roles.push(id)});
  }
  accResolveAll();
  accWzClose();toast(`${i18n("Роль")} «${w.name.trim()}» ${i18n("добавлена в черновик")}`);
  accGo("role:"+id,"global");
}

// ── Новый пользователь ──
// Одно окно без шагов: учётная запись, пароль, роли. В черновик.
let accUd=null;
function accUdSet(v){return accUd=v}
const ACC_UD=[["acct","Учётная запись"],["roles","Роли"],["end","Проверка"]];
const ACC_UD_F={acct:["login","email","pwd","expires"],roles:["until"],end:[]};
function accUserDlgOpen(){
  accMenuClose();accData();
  wzStart("accUd",()=>{
    accUd={step:0,touch:new Set(),login:"",uname:"",email:"",on:true,pwd:"",show:false,must:true,roles:new Set(),until:"",expires:"",web:0,mobile:0};
    accDrawer("accUd","Новый пользователь");
    accUdRender();
  });
}
function accUdErrs(){const u=accUd;return{login:accLoginIssue(u.login),email:accEmailIssue(u.email),pwd:accPwdIssue(u.pwd,u.login),until:u.until&&accDays(u.until)<0?"Срок уже прошёл":null,expires:u.expires&&accDays(u.expires)<0?"Срок уже прошёл":null}}
function accUdErr(k){const e=accUd.touch.has(k)?accUdErrs()[k]:"";return`<div class="fld-err" id="accE_${k}">${e?i18n(e):""}</div>`}
function accUdPut(k,v){accUd[k]=v;accUd.touch.add(k);const e=accUdErrs();["login","email","pwd","until","expires"].forEach(x=>{const el=document.getElementById("accE_"+x);if(el)el.textContent=accUd.touch.has(x)&&e[x]?i18n(e[x]):""});const pr=document.getElementById("accPwdRules");if(pr)pr.innerHTML=accPwdRulesHtmlOf(accUd.pwd,accUd.login);accUdChrome()}
// Карточка нового пользователя
function accUdRole(id,on){on?accUd.roles.add(id):accUd.roles.delete(id);accUdChrome()}
function accUdField(k,v){accUd[k]=v}
function accUdLimit(el,k){accUd[k]=Math.max(0,Math.min(99,+el.value||0));el.value=accUd[k]}
function accUdBlocked(k){const e=accUdErrs();return ACC_UD_F[k].some(x=>e[x])}
function accUdBarHtml(){return wzBarHtml(ACC_UD.map(([k,t])=>({k,t})),accUd.step,i=>ACC_UD.slice(0,i).every(([k])=>!accUdBlocked(k)),["accUdGo"])}
function accUdFootHtml(){
  const u=accUd,st=ACC_UD[u.step][0],last=u.step===ACC_UD.length-1;
  const why=wzErrSum(ACC_UD_F[st],accUdErrs(),ACC_WZ_LB);
  const sum=why?escHtml(why):[u.login.trim()?escHtml(u.login.trim()):"",`${i18n("ролей")}: ${u.roles.size}`].filter(Boolean).join(" · ");
  return wzFootHtml({cancel:["wzCancel","accUd"],sum,back:u.step?["accUdGo",u.step-1]:null,next:{label:i18n(last?"В черновик":"Далее"),on:last?["accUdApply"]:["accUdGo",u.step+1],off:!!why}});
}
function accUdChrome(){
  if(!accUd)return;
  document.getElementById("accUdSt").innerHTML=accUdBarHtml();
  document.getElementById("accUdFt").innerHTML=accUdFootHtml();
}
function accUdGo(i){accUd.step=+i;accUdRender()}
function accUdOnToggle(){accUd.on=!accUd.on;accUdRender()}
function accUdRender(){
  const u=accUd;if(!u)return;
  const st=ACC_UD[u.step][0];
  const roles=()=>accRoles().map(r=>`<label class="acc-chk"><input type="checkbox" ${u.roles.has(r.id)?"checked":""} ${onEv("change",["accUdRole",r.id,onEv.checked])}> <span>${escHtml(r.n)} <span class="sub">— ${escHtml(accSummary(r.g))}</span></span></label>`).join("");
  const body=st==="acct"?`<div class="g">
      <div><label>${i18n("Логин")}</label><input type="text" value="${escHtml(u.login)}" autocomplete="off" ${onEv("input",["accUdPut","login",onEv.value])}>${accUdErr("login")}</div>
      <div><label>${i18n("Имя")}</label><input type="text" value="${escHtml(u.uname)}" ${onEv("input",["accUdField","uname",onEv.value])}></div>
      <div><label>E-mail</label><input type="text" value="${escHtml(u.email)}" ${onEv("input",["accUdPut","email",onEv.value])}>${accUdErr("email")}</div>
      <div><label>${i18n("Состояние")}</label><div class="ln ln-sw" style="padding:6px 0">${accSw(u.on,"accUdOnToggle()",false,"Включён")}<div>${i18n(u.on?"Включён":"Выключен")}</div></div></div>
      <div><label>${i18n("Учётная запись действует до")}</label><input type="date" value="${u.expires}" ${onEv("change",["accUdPut","expires",onEv.value])}>${accUdErr("expires")}</div>
      ${can("feature:accessSessions")?`<div><label>${i18n("Лимит подключений: веб / мобильные")}</label><div class="acc-pwd"><input type="number" min="0" max="99" value="${u.web}" ${onEv("change",["accUdLimit",onEv.el,"web"])}><input type="number" min="0" max="99" value="${u.mobile}" ${onEv("change",["accUdLimit",onEv.el,"mobile"])}></div></div>`:""}
    </div>
    ${accPwdFieldHtml(u,"accUdPut('pwd',this.value)","accPwdGen('ud')","accPwdShow('ud')",accUdErr)}`
  :st==="roles"?`<div class="acc-ulist">${roles()}</div>
    <div class="acc-wz-f" style="margin-top:12px"><label>${i18n("Роли действуют до")}</label><div class="acc-pwd"><input type="date" value="${u.until}" style="max-width:200px" ${onEv("change",["accUdPut","until",onEv.value])}><span class="sub" style="align-self:center">${i18n("пусто — бессрочно")}</span></div>${accUdErr("until")}</div>`
  :`${u.roles.size?"":`<div class="nt">${i18n("Без ролей пользователь не сможет войти. Роли можно назначить позже в карточке")}</div>`}
    <p class="acc-hint">${i18n("Консоль добавит всё это в черновик. Чтобы отправить на сервер, нажать «Применить…» в шапке.")}</p>
    <dl class="wz-kv"><dt>${i18n("Логин")}</dt><dd>${escHtml(u.login.trim())}</dd>
      ${u.uname.trim()?`<dt>${i18n("Имя")}</dt><dd>${escHtml(u.uname.trim())}</dd>`:""}
      ${u.email.trim()?`<dt>E-mail</dt><dd>${escHtml(u.email.trim())}</dd>`:""}
      <dt>${i18n("Состояние")}</dt><dd>${i18n(u.on?"Включён":"Выключен")}</dd>
      ${u.expires?`<dt>${i18n("Учётная запись действует до")}</dt><dd>${accFmt(u.expires)}</dd>`:""}
      <dt>${i18n("Роли")}</dt><dd>${[...u.roles].map(id=>escHtml(accRoleName(id))).join(", ")||i18n("нет")}${u.until?` · ${i18n("до")} ${accFmt(u.until)}`:""}</dd></dl>`;
  wzPaintDr("accUd",st,{acct:"l",roles:"m",end:"m"}[st],accUdBarHtml(),body,accUdFootHtml());
  wzSave("accUd");
}
function accUdApply(){
  const u=accUd;
  const e=accUdErrs();
  if(Object.values(e).some(Boolean)){Object.keys(e).forEach(k=>u.touch.add(k));u.step=0;accUdRender();return}
  wzDrop("accUd");
  const id=accNewId();
  accSt().users.push({id,login:u.login.trim(),name:u.uname.trim(),email:u.email.trim(),on:u.on,roles:[...u.roles],last:null,created:accIso(0),
    until:u.until?Object.fromEntries([...u.roles].map(r=>[r,u.until])):{},expires:u.expires||"",web:u.web||0,mobile:u.mobile||0,ldap:"",pwd:u.pwd});
  accDrawerClose("accUd");toast(`${i18n("Пользователь")} ${u.login.trim()} ${i18n("добавлен в черновик")}`);
  accGo("user:"+id,"gen");
}
// ── Импорт пользователей из CSV ──
// Три шага в одном окне: источник → проверка → что будет сделано. Пока не
// нажато «В черновик», ничего не записывается; строки с ошибками в импорт не
// попадают, остальные попадают. У существующего пользователя пустая ячейка
// оставляет значение как есть (как в Google Workspace), заполненные роли и
// группы заменяют текущие (участие в группах каталога импорт не меняет).
const ACC_IMP=[["src","Источник"],["chk","Проверка"],["do","Что будет сделано"]];
const ACC_CSV_ALIAS={login:["login","логин"],name:["name","имя","фио"],email:["email","e_mail","почта"],enabled:["enabled","включен","активен"],
  roles:["roles","роли"],role_until:["role_until","срок_роли","срок_ролей"],groups:["groups","группы"],
  account_until:["account_until","срок","срок_учетной_записи"],web_limit:["web_limit","лимит_веб"],mobile_limit:["mobile_limit","лимит_мобильных"],
  source:["source","источник"],last_login:["last_login","последний_вход"]};
let accIm=null;
function accImSet(v){return accIm=v}
function accImNorm(s){return String(s).replace(/^\ufeff/,"").trim().toLowerCase().replace(/ё/g,"е").replace(/[\s-]+/g,"_")}
// Разделитель: тот, при котором в первых строках одинаковое число столбцов больше
// одного; при равенстве — «;». Запятая внутри названия («Охрана, пост 01») не
// сбивает выбор, пока «;» даёт ровные строки.
function accCsvSep(t){
  const lines=t.replace(/^\ufeff/,"").split(/\r?\n/).filter(l=>l.trim()).slice(0,10);
  const cnt=(line,c)=>{let n=0,q=false;for(const ch of line){if(ch==='"')q=!q;else if(!q&&ch===c)n++}return n};
  const seps=[";",",","\t"];
  const ok=seps.find(c=>{const k=lines.map(l=>cnt(l,c));return k.length&&k[0]>0&&k.every(x=>x===k[0])});
  if(ok)return ok;
  const first=lines[0]||"",best=seps.map(c=>[c,cnt(first,c)]).sort((a,b)=>b[1]-a[1])[0];
  return best[1]?best[0]:";";
}
// Записи несут физический номер строки файла (.ln): пустые строки и ячейки в
// несколько строк сдвигают счёт. Незакрытая кавычка — rows.openQuote (строка, где она открыта).
function accCsvParse(t,sep){
  const rows=[];let row=[],f="",q=false,ln=1,recLn=null,qLn=0;
  const end=()=>{row.push(f);if(row.some(x=>x.trim()!=="")){const r=row.map(x=>x.trim());r.ln=recLn;rows.push(r)}row=[];f="";recLn=null};
  for(let i=0;i<t.length;i++){
    const c=t[i];
    if(recLn==null&&c!=="\n"&&c!=="\r")recLn=ln;
    if(q){
      if(c==='"'){if(t[i+1]==='"'){f+='"';i++}else q=false}
      else{f+=c;if(c==="\n"||(c==="\r"&&t[i+1]!=="\n"))ln++}
      continue;
    }
    if(c==='"'&&f===""){q=true;qLn=ln}
    else if(c===sep){row.push(f);f=""}
    else if(c==="\n"||c==="\r"){if(c==="\r"&&t[i+1]==="\n")i++;end();ln++}
    else f+=c;
  }
  if(f!==""||row.length)end();
  if(q)rows.openQuote=qLn;
  return rows;
}
function accImpDate(s){
  let y,m,d,x;
  if((x=/^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))){y=+x[1];m=+x[2];d=+x[3]}
  else if((x=/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s))){d=+x[1];m=+x[2];y=+x[3]}
  else return null;
  const t=new Date(y,m-1,d,12);
  return t.getFullYear()===y&&t.getMonth()===m-1&&t.getDate()===d?accLocalIso(t):null;
}
function accImpTemplate(){
  return[ACC_CSV_COLS.join(";"),
    "guard21;Пост охраны № 21;;1;Охрана;;Охрана — Площадка 1;;1;0;local;",
    `operator.new;Иван Сидоров;i.sidorov@example.com;1;Оператор;Оператор=${accIso(365)};;${accIso(365)};2;1;local;`].join("\r\n");
}
function accImpTpl(){accCsvSave(accImpTemplate(),"users-template.csv")}
const ACC_IMP_SEP={";":"точка с запятой (;)",",":"запятая (,)","\t":"табуляция"};
function accImpOpen(){
  accMenuClose();accData();
  wzStart("accImp",()=>{
    accIm={step:0,text:"",file:"",enc:"",hdr:true,mode:"skip",filt:"all",res:null,err:""};
    listQ.accimp="";resetPage("accimp");
    accDrawer("accImp","Импорт пользователей из CSV");
    accImpRender();
    setTimeout(()=>document.getElementById("accImpTa")?.focus(),60);
  });
}
// Кодировка файла: BOM UTF-16, иначе строгий UTF-8, а если не вышло — windows-1251.
function accImpDecode(b){
  if(b[0]===0xFF&&b[1]===0xFE)return{enc:"UTF-16LE",text:new TextDecoder("utf-16le").decode(b)};
  if(b[0]===0xFE&&b[1]===0xFF)return{enc:"UTF-16BE",text:new TextDecoder("utf-16be").decode(b)};
  try{return{enc:"UTF-8",text:new TextDecoder("utf-8",{fatal:true}).decode(b)}}
  catch(e){return{enc:"windows-1251",text:new TextDecoder("windows-1251").decode(b)}}
}
function accImpFile(inp){
  const f=inp.files&&inp.files[0],m0=accIm;if(!f||!m0)return;
  const rd=new FileReader();
  rd.onload=()=>{
    if(accIm!==m0)return;
    let d;try{d=accImpDecode(new Uint8Array(rd.result))}catch(e){toast("Не удалось прочитать файл");return}
    m0.text=d.text.replace(/^\ufeff/,"");m0.file=f.name;m0.enc=d.enc;m0.err="";accImpRender();
  };
  rd.onerror=()=>toast("Не удалось прочитать файл");
  rd.readAsArrayBuffer(f);
}
function accImpType(v){
  const m=accIm;if(!m)return;
  m.text=v;m.err="";
  if(m.file){m.file="";m.enc="";const fn=document.getElementById("accImpFn");if(fn)fn.textContent=i18n("Файл не выбран");const fi=document.getElementById("accImpFile");if(fi)fi.value=""}
  document.getElementById("accImpErr")?.remove();
  accImpLive();
}
// Подсказка разделителя и доступность «Проверить» обновляются на месте: поле не теряет фокус.
function accImpLive(){
  const m=accIm;if(!m)return;
  const has=!!m.text.trim(),sp=document.getElementById("accImpSep"),b=document.getElementById("accImpGo");
  if(sp)sp.textContent=has?i18n(ACC_IMP_SEP[accCsvSep(m.text)]):"—";
  if(b)b.disabled=!has;
  if(!m.step){const t=document.querySelector("#accImpFt .dc-sum");if(t)t.textContent=has?"":i18n("Вставить строки или выбрать файл")}
}
// Проверка целиком: ничего не пишет, только разбирает и сверяет с текущим черновиком.
function accImpRun(){
  const m=accIm,text=m.text.replace(/^\ufeff/,""),sep=accCsvSep(text),table=accCsvParse(text,sep);
  const res={sep,rows:[],cols:[],unknown:[],fatal:"",cnt:{new:0,upd:0,skip:0,err:0}};
  if(table.openQuote){res.fatal=`${i18n("В строке нет закрывающей кавычки")} ${table.openQuote}`;return res}
  if(!table.length){res.fatal=i18n("В тексте нет строк");return res}
  const idx={};let data=table;
  if(m.hdr){
    data=table.slice(1);
    table[0].forEach((h,i)=>{
      const n=accImNorm(h),k=Object.keys(ACC_CSV_ALIAS).find(x=>ACC_CSV_ALIAS[x].includes(n));
      if(k&&idx[k]==null)idx[k]=i;else if(h)res.unknown.push(h);
    });
    if(idx.login==null){res.fatal=i18n("Консоль не нашла столбец «login» (или «логин»). Проверить первую строку или снять флажок «Первая строка — заголовок»");return res}
  }else{const w=Math.max(...table.map(x=>x.length));ACC_CSV_COLS.forEach((k,i)=>{if(i<w)idx[k]=i})}
  res.cols=ACC_CSV_COLS.filter(k=>idx[k]!=null);
  if(!data.length){res.fatal=i18n("В тексте есть только заголовок");return res}
  const lc=s=>String(s).trim().toLowerCase();
  const roleBy=s=>accRoles().find(r=>lc(r.n)===lc(s))||accRoles().find(r=>lc(r.id)===lc(s))||null;
  const grpBy=s=>{const l=accGroupsAll().filter(g=>lc(g.n)===lc(s));return l.find(g=>!g.src)||l[0]||accGroupsAll().find(g=>lc(g.id)===lc(s))||null};
  const split=s=>s.split("|").map(x=>x.trim()).filter(Boolean);
  const unq=v=>/^'[=+\-@]/.test(v)?v.slice(1):v;  // обратная сторона защиты от формул при выгрузке
  const seen=new Map(),today=accIso(0);
  data.forEach((row,i)=>{
    const g=k=>idx[k]==null?"":unq(String(row[idx[k]]??"")).trim();
    const n=row.ln,login=g("login"),e=[],notes=[];
    const r={n,login,name:g("name"),status:"err",errs:e,notes,op:null};
    res.rows.push(r);
    const low=lc(login);
    if(!login){e.push(i18n("Не заполнен логин"));return}
    const li=accLoginIssue(login),cur=accUsers().find(u=>lc(u.login)===low)||null;
    if(seen.has(low)){e.push(`${i18n("Логин повторяется, первая строка")} — ${seen.get(low)}`);return}
    seen.set(low,n);
    if(li&&!cur){e.push(i18n(li));return}
    if(cur&&m.mode==="skip"){r.status="skip";notes.push(i18n("Уже есть — пропущено"));return}
    if(cur&&cur.login===ACC_ME){e.push(i18n("Свою учётную запись изменить нельзя"));return}
    // поля
    const email=g("email"),ei=accEmailIssue(email);if(ei)e.push(i18n(ei));
    let on=null;const es=lc(g("enabled"));
    if(es){if(["1","да","true","yes","вкл"].includes(es))on=true;else if(["0","нет","false","no","выкл"].includes(es))on=false;else e.push(i18n("Включён: нужно значение 1/0, да/нет или true/false"))}
    const rolesGiven=!!g("roles"),ids=[];
    split(g("roles")).forEach(nm=>{const ro=roleBy(nm);if(!ro)e.push(`${i18n("Неизвестная роль")} «${nm}»`);else if(!ids.includes(ro.id))ids.push(ro.id)});
    const finalRoles=rolesGiven?ids:(cur?cur.roles.slice():[]),untilMap={};
    split(g("role_until")).forEach(part=>{
      const at=part.lastIndexOf("=");
      if(at<1){e.push(`${i18n("Срок роли: нужен формат роль=дата")}, «${part}»`);return}
      const nm=part.slice(0,at).trim(),ro=roleBy(nm),d=accImpDate(part.slice(at+1).trim());
      if(!ro){e.push(`${i18n("Неизвестная роль")} «${nm}»`);return}
      if(!finalRoles.includes(ro.id)){e.push(`${i18n("Срок задан для роли, которой нет в списке ролей")}: «${ro.n}»`);return}
      if(!d){e.push(`${i18n("Срок роли")} «${ro.n}»: ${i18n("консоль не распознала дату. Нужен формат ГГГГ-ММ-ДД или ДД.ММ.ГГГГ")}`);return}
      if(d<today&&(!cur||accDirUntil(cur,ro.id)!==d)){e.push(`${i18n("Срок роли")} «${ro.n}»: ${i18n("срок уже прошёл")}`);return}
      untilMap[ro.id]=d;
    });
    let acct=g("account_until");
    if(acct){const d=accImpDate(acct);
      if(!d){e.push(`${i18n("Срок учётной записи")}: ${i18n("консоль не распознала дату. Нужен формат ГГГГ-ММ-ДД или ДД.ММ.ГГГГ")}`);acct=""}
      else if(d<today&&(!cur||cur.expires!==d)){e.push(`${i18n("Срок учётной записи")}: ${i18n("срок уже прошёл")}`);acct=""}
      else acct=d}
    const lim=k=>{const s=g(k);if(!s)return null;if(!/^\d{1,2}$/.test(s)){e.push(i18n("Лимит подключений должен быть числом от 0 до 99"));return null}return +s};
    const web=lim("web_limit"),mob=lim("mobile_limit");
    const gTarget=[];
    split(g("groups")).forEach(nm=>{
      const gr=grpBy(nm);
      if(!gr){e.push(`${i18n("Неизвестная группа")} «${nm}»`);return}
      if(gr.src){if(!(cur&&gr.members.includes(cur.id)))notes.push(`${i18n("Группа")} «${gr.n}»: ${i18n("консоль не добавляет пользователя в группу каталога")}`);return}
      if(!gTarget.includes(gr.id))gTarget.push(gr.id);
    });
    if(e.length)return;
    if(!cur){
      const until={};finalRoles.forEach(id=>{if(untilMap[id])until[id]=untilMap[id]});
      r.op={kind:"new",login,name:r.name,email,on:on??true,roles:finalRoles,until,expires:acct,web:web||0,mobile:mob||0,groups:gTarget,addGroups:gTarget.slice(),delGroups:[],delRoles:[]};
      if(!finalRoles.length)notes.push(i18n("Без ролей вход невозможен"));
      r.status="new";return;
    }
    // существующий: только непустые ячейки, и только то, что действительно меняется
    const p={};
    if(cur.ldap){if((r.name&&r.name!==cur.name)||(email&&email!==cur.email))notes.push(i18n("Имя и e-mail задаёт каталог. Консоль не изменит их"))}
    else{if(r.name&&r.name!==cur.name)p.name=r.name;if(email&&email!==cur.email)p.email=email}
    if(on!=null&&on!==cur.on)p.on=on;
    const nu={};finalRoles.forEach(id=>{const d=untilMap[id]!==undefined?untilMap[id]:(cur.roles.includes(id)?accDirUntil(cur,id):"");if(d)nu[id]=d});
    if(rolesGiven||Object.keys(untilMap).length){
      if(accCanon(finalRoles)!==accCanon(cur.roles)||accCanon(nu)!==accCanon(cur.until||{})){p.roles=finalRoles;p.until=nu}
    }
    if(acct&&acct!==(cur.expires||""))p.expires=acct;
    if(can("feature:accessSessions")&&web!=null&&web!==(cur.web||0))p.web=web;
    if(can("feature:accessSessions")&&mob!=null&&mob!==(cur.mobile||0))p.mobile=mob;
    const had=accGroupsAll().filter(x=>!x.src&&x.members.includes(cur.id)).map(x=>x.id);
    let add=[],del=[];
    if(g("groups")&&accCanon(gTarget)!==accCanon(had)){p.groups=gTarget;add=gTarget.filter(id=>!had.includes(id));del=had.filter(id=>!gTarget.includes(id))}
    if(!Object.keys(p).length){r.status="skip";notes.push(i18n("Без изменений"));return}
    r.op={kind:"upd",id:cur.id,login:cur.login,patch:p,addGroups:add,delGroups:del,delRoles:p.roles?cur.roles.filter(id=>!p.roles.includes(id)):[]};
    r.status="upd";
  });
  // Защита от самоблокировки, как в accGuard, но с указанием строки: строки, меняющие
  // пользователя с неограниченным доступом, применяются к копии по одной.
  let trial=null;
  res.rows.forEach(r=>{
    if(r.status!=="upd"||!accHasUnr(accUser(r.op.id),accSt()))return;
    const t=accClone(trial||accSt());
    accImpMutate(t,r);accResolveAll(t);
    if(accAdminCount(t)===0){r.status="err";r.errs.push(i18n("После импорта не останется администратора без срока действия"));r.op=null}
    else trial=t;
  });
  res.rows.forEach(r=>res.cnt[r.status]++);
  return res;
}
function accImpCheck(){
  const m=accIm;if(!m||!m.text.trim())return;
  const res=accImpRun();
  if(res.fatal){m.err=res.fatal;accImpRender();return}
  m.err="";m.res=res;m.step=1;m.filt="all";listQ.accimp="";resetPage("accimp");
  accImpRender();
}
function accImpStep(n){const m=accIm;if(!m)return;m.step=+n;accImpRender()}
// Что будет сделано, в цифрах: то же, что потом покажет «Применить…».
function accImpStats(res){
  const nw=res.rows.filter(r=>r.status==="new"),up=res.rows.filter(r=>r.status==="upd");
  const grp=new Map(),all=[...nw,...up];
  all.forEach(r=>r.op.addGroups.forEach(id=>grp.set(id,(grp.get(id)||0)+1)));
  const mail=nw.filter(r=>r.op.email).length,hasRoles=nw.filter(r=>r.op.roles.length).length;
  return{nw,up,grp,mail,hasRoles,noMail:nw.length-mail,noRoles:nw.length-hasRoles,
    acct:all.filter(r=>r.status==="new"?r.op.expires:r.op.patch.expires).length,
    dates:all.filter(r=>r.status==="new"?Object.keys(r.op.until).length:r.op.patch.until&&Object.keys(r.op.patch.until).length).length,
    delRoles:up.filter(r=>r.op.delRoles.length).length,delGroups:up.filter(r=>r.op.delGroups.length).length};
}
const ACC_IMP_CHIP={new:"создать",upd:"обновить",skip:"пропуск",err:"ошибка"};
function accImpRender(){
  const m=accIm;if(!m)return;
  const c=m.res?.cnt,k=c?c.new+c.upd:0,back=m.step?["accImpStep",m.step-1]:null;
  const next=m.step===0?{label:i18n("Проверить"),id:"accImpGo",on:["accImpCheck"],off:!m.text.trim()}
    :m.step===1?{label:i18n("Далее"),on:["accImpStep",2],off:!k}
    :{label:`${i18n("В черновик")} (${c.new}+${c.upd})`,on:["accImpApply"],off:!k};
  const sum=!m.step?(m.text.trim()?"":i18n("Вставить строки или выбрать файл")):`${i18n("Создать")} ${c.new} · ${i18n("обновить")} ${c.upd} · ${i18n("пропустить")} ${c.skip}${c.err?` · ${i18n("ошибок")} ${c.err}`:""}`;
  wzPaintDr("accImp",ACC_IMP[m.step][0],{src:"l",chk:"xl",do:"l"}[ACC_IMP[m.step][0]],
    wzBarHtml(ACC_IMP.map(([k,t])=>({k,t})),m.step,i=>i<=m.step,["accImpStep"]),
    [accImpSrcHtml,accImpChkHtml,accImpDoHtml][m.step](),
    wzFootHtml({cancel:["wzCancel","accImp"],sum,back,next}));
  accImpLive();
  wzSave("accImp");
}
function accImpPick(){document.getElementById("accImpFile").click()}
function accImField(k,v){accIm[k]=v}
function accImpSrcHtml(){
  const m=accIm,ph=ACC_CSV_COLS.slice(0,10).join(";")+"\nguard21;Пост охраны № 21;;1;Охрана;;Охрана — Площадка 1;;1;0\noperator.new;Иван Сидоров;i.sidorov@example.com;1;Оператор;;;;2;1";
  return`<p class="acc-hint">${i18n("Вставить строки CSV или выбрать файл. Роли и группы — названия через «|». Срок роли — «Роль=дата». Формат даты — ГГГГ-ММ-ДД или ДД.ММ.ГГГГ. Для существующего пользователя пустая ячейка не изменяет значение. Заполненные роли и группы заменяют текущие. Импорт не меняет группы каталога у пользователя")}</p>
    ${m.err?`<div class="nt err" id="accImpErr">${escHtml(m.err)}</div>`:""}
    <textarea class="acc-imp-ta" id="accImpTa" spellcheck="false" placeholder="${escHtml(ph)}" ${onEv("input",["accImpType",onEv.value])}>${escHtml(m.text)}</textarea>
    <div class="acc-pwd" style="margin-top:8px"><button type="button" class="btn s" ${onEv("click",["accImpPick"])}>${i18n("Выбрать файл…")}</button>
      <input type="file" id="accImpFile" hidden accept=".csv,.txt,text/csv,text/plain" ${onEv("change",["accImpFile",onEv.el])}>
      <span class="sub" style="align-self:center" id="accImpFn">${m.file?`${escHtml(m.file)} · ${i18n("Кодировка")}: ${escHtml(m.enc)}`:i18n("Файл не выбран")}</span>
      <button type="button" class="lk lk-act" style="margin-left:auto" ${onEv("click",["accImpTpl"])}>${i18n("Скачать шаблон")}</button></div>
    <div class="g" style="margin-top:12px">
      <div><label>${i18n("Разделитель")}</label><div class="sub" id="accImpSep" style="padding:6px 0">—</div></div>
      <div><label>${i18n("Если логин уже существует")}</label><select ${onEv("change",["accImField","mode",onEv.value])}><option value="skip" ${m.mode==="skip"?"selected":""}>${i18n("пропустить")}</option><option value="upd" ${m.mode==="upd"?"selected":""}>${i18n("обновить поля")}</option></select></div>
    </div>
    <label class="acc-chk" style="margin-top:8px"><input type="checkbox" ${m.hdr?"checked":""} ${onEv("change",["accImField","hdr",onEv.checked])}> ${i18n("Первая строка — заголовок")}</label>`;
}
function accImpFilt(f){const m=accIm;if(!m)return;m.filt=f;resetPage("accimp");accImpRender()}
function accImpChkHtml(){
  const m=accIm,r=m.res,c=r.cnt,total=r.rows.length;
  const chips=[["all","Все",total],["err","Ошибки",c.err],["new","Создать",c.new],["upd","Обновить",c.upd],["skip","Пропуск",c.skip]]
    .map(([id,t,n])=>`<button type="button" class="acc-filt ${m.filt===id?"on":""}" ${n||id==="all"?"":"disabled"} ${onEv("click",["accImpFilt",`${id}`])}>${i18n(t)} <b>${n}</b></button>`).join("");
  const items=m.filt==="all"?r.rows:r.rows.filter(x=>x.status===m.filt);
  const o={key:"accimp",how:"accimp",title:"Строки",items,text:x=>[x.login,x.name,...x.errs,...x.notes],
    row:x=>`<tr class="${x.status==="err"?"chg":""}"><td class="sub">${x.n}</td><td>${x.login?escHtml(x.login):"—"}${x.name?` <span class="sub">${escHtml(x.name)}</span>`:""}${x.errs.map(t=>`<div class="acc-bad">${escHtml(t)}</div>`).join("")}${x.notes.map(t=>`<div class="sub">${escHtml(t)}</div>`).join("")}</td><td><span class="acc-chip sm imp-${x.status}">${i18n(ACC_IMP_CHIP[x.status])}</span></td></tr>`,
    wrap:rows=>`<table class="acc-tbl"><tr><th>${i18n("Строка")}</th><th>${i18n("Логин")}</th><th>${i18n("Статус")}</th></tr>${rows}</table>`,
    ph:"Поиск по логину и ошибке",unit:"строка|строки|строк",empty:"Нет строк"};
  const cols=r.cols.filter(k=>k!=="source"&&k!=="last_login");
  return`<p class="acc-impact-sum">${i18n("Строк")}: <b>${total}</b> · ${i18n("будут созданы")}: <b>${c.new}</b> · ${i18n("будут обновлены")}: <b>${c.upd}</b> · ${i18n("пропущены (уже есть)")}: <b>${c.skip}</b> · ${i18n("с ошибками")}: <b>${c.err}</b></p>
    <p class="sub">${i18n("Распознаны столбцы")}: ${cols.map(escHtml).join(", ")}.${r.unknown.length?` ${i18n("Не используются")}: ${r.unknown.map(escHtml).join(", ")}.`:""} ${i18n("Разделитель")}: ${i18n(ACC_IMP_SEP[r.sep])}.</p>
    <label class="acc-chk" style="margin-bottom:8px"><input type="checkbox" checked disabled> ${i18n("Импортировать только строки без ошибок")}</label>
    <div class="acc-filts">${chips}</div>${listCard(o)}`;
}
function accImpDoHtml(){
  const r=accIm.res,c=r.cnt,s=accImpStats(r),li=[],bad=[];
  const gl=[...s.grp].slice(0,4).map(([id,n])=>`${escHtml(accUGName(id))} — ${n}`).join(", ")+(s.grp.size>4?` ${i18n("и ещё")} ${s.grp.size-4}`:"");
  if(c.new)li.push(`${i18n("Создано пользователей")}: <b>${c.new}</b>${s.noRoles?` (${i18n("из них с ролями")}: ${s.hasRoles}, ${i18n("без ролей")}: <span class="acc-bad">${s.noRoles}</span> — ${i18n("не смогут войти")})`:""}`);
  if(c.upd)li.push(`${i18n("Обновлено")}: <b>${c.upd}</b>${s.delRoles?`; ${i18n("роли из файла заменят текущие у")} ${s.delRoles}`:""}${s.delGroups?`; ${i18n("исключены из групп")}: ${s.delGroups}`:""}`);
  if(s.grp.size){const k=[...s.grp.values()].reduce((a,b)=>a+b,0);li.push(`${i18n("Добавлено в группы")}: <b>${k}</b> (${gl})`)}
  if(c.new){
    const bits=[];
    if(s.mail)bits.push(`${i18n("пользователь получит ссылку для смены пароля по e-mail")} — ${s.mail}`);
    if(s.noMail)bits.push(`${i18n("e-mail не задан, администратор сообщит пароль")} — ${s.noMail}`);
    li.push(`${i18n("Пароль: будет сгенерирован")}; ${bits.join("; ")}. ${i18n("Сменить при первом входе")}`);
  }
  if(s.acct)li.push(`${i18n("Срок учётной записи задан у")} <b>${s.acct}</b>`);
  if(s.dates)li.push(`${i18n("Срок роли задан у")} <b>${s.dates}</b>`);
  if(c.skip||c.err)bad.push(`${i18n("Не будут импортированы")}: ${i18n("пропущено")} ${c.skip}, ${i18n("с ошибками")} ${c.err}`);
  return`<ul class="acc-impact">${li.map(x=>`<li class="good">${x}</li>`).join("")}</ul>
    ${bad.map(x=>`<p class="sub">${x}</p>`).join("")}
    <p class="acc-hint">${i18n("Консоль добавит изменения в черновик. Сервер получит их только после «Применить…». Там будут видны последствия для людей")}</p>`;
}
// Одна строка импорта → состояние st (черновик или его копия при проверке).
function accImpMutate(st,r){
  const o=r.op;let u;
  if(r.status==="new"){
    u={id:r.uid||"imp"+r.n,login:o.login,name:o.name,email:o.email,on:o.on,roles:[...o.roles],last:null,created:accIso(0),until:{...o.until},expires:o.expires,web:o.web,mobile:o.mobile,ldap:"",imported:true};
    st.users.push(u);
  }else{
    u=st.users.find(x=>x.id===o.id);if(!u)return;
    ["name","email","on","expires","web","mobile"].forEach(f=>{if(f in o.patch)u[f]=o.patch[f]});
    if(o.patch.roles){u.roles=[...o.patch.roles];u.until={...o.patch.until}}
    u.impUpd=true;u.impTouched=Object.keys(o.patch);
  }
  const want=r.status==="new"?o.groups:o.patch.groups;
  if(want)st.groups.forEach(g=>{
    if(g.src)return;
    const in_=g.members.includes(u.id);
    if(want.includes(g.id)){if(!in_)g.members.push(u.id)}else if(in_)g.members=g.members.filter(id=>id!==u.id);
  });
}
function accImpApply(){
  const m=accIm;if(!m||!m.res)return;
  const list=m.res.rows.filter(r=>r.status==="new"||r.status==="upd");if(!list.length)return;
  const A=m.res.cnt.new,B=m.res.cnt.upd;
  let k=0;list.forEach(r=>{if(r.status==="new")r.uid=accNewId(),k++});
  const ok=accGuard(st=>list.forEach(r=>accImpMutate(st,r)));
  if(!ok)return;
  wzDrop("accImp");
  accDrawerClose("accImp");accEdited();
  toast(`${i18n("В черновик: создано")} ${A}, ${i18n("обновлено")} ${B}`);
}
// Окна раздела — после окна подтверждения (pr 200), до окошка «Копировать в…» расписания (300)
onStart(()=>escLayerAdd(250,
  {is:()=>!!document.getElementById("accMenu"),off(){accMenuClose();accRefocus()}},
  {is:accWzIsOpen,off(){}},
  {is:()=>accDrawerOpen("accUd"),off(){}},
  {is:()=>accDrawerOpen("accBulk"),off:()=>accDrawerClose("accBulk")},
  {is:()=>accDrawerOpen("accImp"),off(){}},
  {is:()=>accDrawerOpen("accAdd"),off:()=>accDrawerClose("accAdd")},
  {is:()=>accDrawerOpen("accUg"),off(){}},
  {is:()=>accDrawerOpen("accGm"),off:()=>accDrawerClose("accGm")},
  {is:()=>accDrawerOpen("accCg"),off(){}},
  {is:()=>accDrawerOpen("accCt"),off(){}}));
// Окно «Указать на карте» (прототип 121) — над всеми окнами, кроме выбора пути (pr 10)
onStart(()=>escLayerAdd(20,{is:()=>!!document.getElementById("geodlg")?.classList.contains("open"),off:()=>camGeoCancel()}));
// Настройки описаны списком, а не разметкой: то же описание рисует страницу
// и даёт поиску цели, поэтому найденная настройка не может разойтись с той,
// что на экране.
// Подписи, страницы и варианты опций — интерфейс; значения — свойства домена (dp) и политика входа (pol) с сервера, остальное — заглушка
const SETTINGS=[
  // Рабочее место
  {id:"reg.lang",page:"region",card:"Язык",label:"Язык интерфейса",type:"select",def:"ru",opts:[["ru","Русский"],["en","English"]],restart:"page"},
  {id:"reg.date",page:"region",card:"Дата и время",label:"Формат даты",type:"select",def:"dmy",opts:[["dmy","06.11.2026"],["ymd","2026-11-06"],["mdy","11/06/2026"]]},
  {id:"reg.week",page:"region",card:"Дата и время",label:"Первый день недели",type:"select",def:"mon",opts:[["mon","Понедельник"],["sun","Воскресенье"]]},
  {id:"ses.logout",page:"session",card:"Без действий оператора",label:"Выйти из системы через",type:"limit",unit:"мин",min:1,max:1440,def:0,offText:"Не выходить",help:"Консоль считает время, когда оператор не нажимает клавиши и не двигает мышь."},
  // Домен
  {id:"events.retentionDays",page:"keep",card:"Журнал",label:"Хранить события",type:"num",unit:"дн",min:1,max:1000,def:90,dp:"keep.eventsDays"},
  {id:"alarms.retentionDays",page:"keep",card:"Журнал",label:"Хранить тревоги",type:"num",unit:"дн",min:1,max:1000,def:365,dp:"keep.alarmsDays"},
  {id:"keep.sysLogDays",page:"keep",card:"Журнал",label:"Хранить системный журнал",type:"num",unit:"дн",min:1,max:1000,def:30,dp:"keep.sysLogDays"},
  {id:"keep.metaDays",page:"keep",card:"Метаданные детекторов",label:"Хранить метаданные",type:"limit",unit:"дн",min:1,max:1000,def:30,offText:"Без срока",help:"Метаданные нужны для поиска по архиву. Без срока сервер хранит их, пока на диске есть место.",dp:"keep.metaDays"},
  {id:"alarm.react",page:"alarm",card:"Реакция оператора",label:"Время на реакцию",type:"num",unit:"мин",min:2,max:120,def:5,help:"Не меньше 2 мин. Если оператор не ответил за это время, сервер отмечает тревогу как пропущенную.",dp:"alarm.reactMin"},
  {id:"alarm.onLayout",page:"alarm",card:"Реакция оператора",label:"Камера на тревожной раскладке",type:"num",unit:"мин",min:1,max:120,def:3,dp:"alarm.onLayoutMin"},
  {id:"alarm.cmtConfirmed",page:"alarm",card:"Комментарий обязателен",label:"Тревога подтверждена",type:"bool",def:false,dp:"alarm.commentRequired",dpIn:"confirmed"},
  {id:"alarm.cmtSuspicious",page:"alarm",card:"Комментарий обязателен",label:"Подозрительная ситуация",type:"bool",def:true,dp:"alarm.commentRequired",dpIn:"suspicious"},
  {id:"alarm.cmtFalse",page:"alarm",card:"Комментарий обязателен",label:"Ложная тревога",type:"bool",def:false,dp:"alarm.commentRequired",dpIn:"false"},
  {id:"alarms.domain",page:"alarm",card:"Тревога на весь домен",label:"События, которые поднимают тревогу",type:"kinds",def:[],dp:"alarm.domainEvents",help:"Тревогу видят все операторы домена."},
  {id:"ptz.idle",page:"ptz",card:"Очередь управления",label:"Отдать управление через",type:"dur",dp:"ptz.idleSec",unit:"с",help:"Если камеру ждёт другой оператор, текущий оператор теряет управление после этого времени без команд."},
  {id:"ptz.showPrio",page:"ptz",card:"Очередь управления",label:"Показывать, кто управляет",type:"bool",dp:"ptz.showOwner",help:"Оператор видит имя пользователя, у которого приоритет выше."},
  {id:"sec.pwdlen",page:"sec",card:"Пароль",label:"Длина пароля, не меньше",type:"num",unit:"знаков",min:8,max:20,def:8,pol:"pwdMinLength"},
  {id:"sec.pwdrule",page:"sec",card:"Пароль",label:"Сложность пароля",type:"select",def:"userAndPassword",opts:[["none","Любой"],["password","Буквы и цифры"],["userAndPassword","Буквы и цифры, без имени пользователя"]],help:"Сервер проверяет сложность, когда пользователь меняет пароль.",pol:"pwdComplexity"},
  {id:"sec.pwdage",page:"sec",card:"Пароль",label:"Сменить пароль через",type:"limit",unit:"дн",min:1,max:999,def:0,offText:"Не требовать",pol:"pwdage"},
  {id:"sec.pwdhist",page:"sec",card:"Пароль",label:"Не повторять последние",type:"num",unit:"паролей",min:0,max:24,def:0,pol:"pwdHistory"},
  {id:"sec.2fa",page:"sec",card:"Вход",label:"Двухфакторная аутентификация",type:"select",def:"off",opts:[["off","Не требовать"],["admins","Обязательна администраторам"]],pol:"twoFactor"},
  {id:"sec.single",page:"sec",card:"Вход",label:"Один вход на пользователя",type:"bool",def:false,help:"Если пользователь входит второй раз под тем же именем, сервер закрывает первый вход.",pol:"singleLogon"},
  {id:"sec.remember",page:"sec",card:"Вход",label:"Разрешить «Запомнить меня»",type:"bool",def:true,pol:"rememberMe"},
  {id:"sec.lockTries",page:"sec",card:"Блокировка",label:"Блокировать после неудачных входов",type:"limit",unit:"раз",min:1,max:999,def:0,offText:"Не блокировать",pol:"lockAfterFails"},
  {id:"sec.lockMin",page:"sec",card:"Блокировка",label:"Блокировать на",type:"limit",unit:"мин",min:1,max:99999,def:30,offText:"Пока не снимет администратор",pol:"lockMinutes"},
  {id:"sec.mask",page:"sec",card:"Приватность",label:"Маска приватности",type:"select",def:"mosaic",opts:[["mosaic","Мозаика"],["black","Чёрная заливка"]],dp:"privacyMask"},
  {id:"ntp.on",page:"ntp",card:"Синхронизация",label:"Синхронизировать время серверов",type:"bool",def:true,dp:"ntp.enabled"},
  {id:"ntp.server",page:"ntp",card:"Синхронизация",label:"Сервер времени",type:"text",def:"pool.ntp.org",dp:"ntp.server",help:"Имя или IP-адрес NTP-сервера."},
  {id:"ntp.every",page:"ntp",card:"Синхронизация",label:"Синхронизировать каждые",type:"num",unit:"мин",min:15,max:10080,def:1440,dp:"ntp.intervalMin"},
  {id:"ntp.devices",page:"ntp",card:"Синхронизация",label:"Также на IP-устройствах",type:"bool",def:false,help:"Только устройства ONVIF.",dp:"ntp.devices"},
  {id:"ntp.tz",page:"ntp",card:"Часовой пояс",label:"Часовой пояс домена",type:"select",def:"Europe/Moscow",opts:[["Europe/Moscow","Москва (UTC+3)"],["Europe/Samara","Самара (UTC+4)"],["Asia/Yekaterinburg","Екатеринбург (UTC+5)"],["UTC","UTC"]],dp:"ntp.tz"},
  {id:"map.provider",page:"maps",card:"Подложка",label:"Поставщик карт",type:"select",def:"osm",opts:[["osm","OpenStreetMap"],["google","Google Maps"],["yandex","Яндекс Карты"],["2gis","2ГИС"],["image","Своё изображение"]],restart:"page",dp:"map.provider"},
  {id:"map.zoom",page:"maps",card:"Подложка",label:"Масштаб при открытии",type:"num",unit:"",min:0,max:19,def:12,help:"0 — весь мир, 19 — здание.",dp:"map.zoomDefault"},
  // Поля Axxon One, которых нет в контракте (Lexiro 599301, 292591, 590805, 292594, 596568, 292607, 292611, 594406, 590806, 292642)
  {id:"au.spk",page:"audio",card:"Звук камер и тревог",label:"Динамик",type:"select",def:"default",opts:[["default","Как в системе (Динамики Realtek)"],["hdmi","Монитор DELL U2723QE (HDMI)"],["usb","USB-гарнитура Jabra Evolve2 40"],["jack","Наушники (разъём 3,5 мм)"]],help:"Браузер выводит на это устройство звук камер и сигнал тревоги."},
  {id:"au.mic",page:"audio",card:"Разговор с камерой",label:"Микрофон",type:"select",def:"",opts:[["","Не выбран"],["default","Как в системе (Микрофон Realtek)"],["usb","USB-гарнитура Jabra Evolve2 40"],["cam","Веб-камера Logitech C920"]],help:"Ваш голос звучит в динамике камеры."},
  {id:"keep.sysLogClean",page:"keep",card:"Журнал",label:"Чистить системный журнал каждые",type:"num",unit:"ч",min:1,max:1000,def:720,dp:"keep.sysLogCleanHours"},
  {id:"keep.metaPath",page:"keep",card:"Метаданные детекторов",label:"Сетевая папка для метаданных",type:"text",browse:"folder",def:"",help:"Если поле пустое, сервер хранит метаданные на своём диске. Пример: \\\\nas\\meta\\",dp:"keep.metaPath"},
  {id:"keep.metaUser",page:"keep",card:"Метаданные детекторов",label:"Пользователь сетевой папки",type:"text",def:"",dp:"keep.metaUser"},
  {id:"keep.metaPwd",page:"keep",card:"Метаданные детекторов",label:"Пароль сетевой папки",type:"text",pw:true,def:""},
  {id:"ptz.joy",page:"ptz",card:"Джойстик",label:"Чувствительность джойстика",type:"num",dp:"ptz.joystickSensitivity",unit:"",help:"Для пошаговых команд PTZ. Если у пульта есть своё значение, пульт берёт своё."},
  {id:"sec.ipAllow",page:"sec",card:"Вход",label:"Разрешённые адреса клиентов",type:"text",def:"",help:"Ввести адреса через запятую, с префиксом: 10.0.0.0/8, 192.168.1.0/24. Если поле пустое, сервер пускает клиентов с любого адреса."},
  {id:"sec.integrity",page:"sec",card:"Целостность системы",label:"Если файлы системы изменены",type:"select",def:"admins",opts:[["admins","Предупредить администраторов"],["all","Предупредить всех"],["block","Не пускать пользователей без прав администратора"],["stop","Остановить службы, кроме основных"]],help:"Сервер проверяет подписи своих файлов при запуске."},
  {id:"map.key",page:"maps",card:"Подложка",label:"Ключ API",type:"text",def:"",help:"Для Google Maps и для OpenStreetMap через Mapbox."},
  {id:"map.min",page:"maps",card:"Масштаб и центр",label:"Масштаб — не меньше",type:"num",unit:"",min:0,max:19,def:3,dp:"map.zoomMin"},
  {id:"map.max",page:"maps",card:"Масштаб и центр",label:"Масштаб — не больше",type:"num",unit:"",min:0,max:19,def:17,dp:"map.zoomMax"},
  {id:"map.center",page:"maps",card:"Масштаб и центр",label:"Центр при открытии",type:"text",def:"55.7512, 37.6184",help:"Широта и долгота."},
  {id:"xp.orient",page:"export",card:"Страница PDF",label:"Ориентация",type:"select",def:"portrait",opts:[["portrait","Книжная"],["landscape","Альбомная"]],dp:"export.orientation"},
  {id:"xp.bg",page:"export",card:"Страница PDF",label:"Фон страницы",type:"text",def:"",help:"Файл PNG до 1 МБ на сервере. Если поле пустое, фон белый."},
  {id:"xp.font",page:"export",card:"Страница PDF",label:"Шрифт",type:"select",def:"Verdana",opts:[["Verdana","Verdana"],["Arial","Arial"],["Roboto","Roboto"]]},
  {id:"xp.size",page:"export",card:"Страница PDF",label:"Размер шрифта",type:"num",unit:"пт",min:6,max:36,def:8,dp:"export.fontSize"},
  {id:"xp.color",page:"export",card:"Страница PDF",label:"Цвет текста",type:"select",def:"black",opts:[["black","Чёрный"],["gray","Серый"],["blue","Синий"]]},
  {id:"xp.wm",page:"export",card:"Водяной знак",label:"Файл водяного знака",type:"text",def:"",help:"PNG, JPEG или BMP до 1 МБ. Действует на все выгрузки домена."},
  {id:"xp.wmOp",page:"export",card:"Водяной знак",label:"Непрозрачность",type:"num",unit:"%",min:0,max:100,def:0,dp:"export.watermarkOpacity"},
  {id:"xp.wmL",page:"export",card:"Водяной знак",label:"Область — отступ слева",type:"num",unit:"%",min:0,max:100,def:0},
  {id:"xp.wmT",page:"export",card:"Водяной знак",label:"Область — отступ сверху",type:"num",unit:"%",min:0,max:100,def:0},
  {id:"xp.wmR",page:"export",card:"Водяной знак",label:"Область — правый край",type:"num",unit:"%",min:0,max:100,def:100},
  {id:"xp.wmB",page:"export",card:"Водяной знак",label:"Область — нижний край",type:"num",unit:"%",min:0,max:100,def:100,help:"Сервер ставит знак в центр этой области."}
];
let settingHighlight=null;
// Запись из карточки — только через эту функцию: карточка не присваивает let ядра
function settingHighlightSet(v){settingHighlight=v}
// ЗАГЛУШКА: значения опций домена по доменам. Старт — значение сервера (общее) или значение по умолчанию; у
// некоторых доменов — свои значения, чтобы был виден случай «разные значения».
const OPT_STUB_DIFF=[{},{"sec.integrity":"all"},{"xp.color":"gray"},{"xp.font":"Arial"}];
const OPT_OBSERVED="10:40";   // домен без связи: «последние известные значения на …»
const optDomVals=new Map();
function optNorm(st,v){return st.type==="num"||st.type==="limit"||st.type==="dur"?Number(v):st.type==="bool"?!!v:Array.isArray(v)?v.slice():String(v??"")}
function optDomStore(d){
  if(!optDomVals.has(d.id)){
    const i=Math.max(0,domains.indexOf(d)),diff=OPT_STUB_DIFF[i%OPT_STUB_DIFF.length]||{},o={};
    SETTINGS.filter(st=>OPT_PAGE_G(st.page)==="dom").forEach(st=>{
      const base=st.def;
      o[st.id]=optNorm(st,diff[st.id]!==undefined?diff[st.id]:base)});
    optDomVals.set(d.id,o);
  }
  return optDomVals.get(d.id);
}
// Рабочее место: localStorage. Нет доступа к хранилищу — значения живут до перезагрузки.
let optWs=null;
function optWsStore(){
  if(optWs)return optWs;
  let saved={};try{saved=JSON.parse(localStorage.getItem("consolem.p32.ws")||"{}")||{}}catch(e){}
  optWs={};SETTINGS.filter(st=>OPT_PAGE_G(st.page)==="ws").forEach(st=>{optWs[st.id]=optNorm(st,saved[st.id]!==undefined?saved[st.id]:st.def)});
  return optWs;
}
function optWsSave(){try{localStorage.setItem("consolem.p32.ws",JSON.stringify(optWs))}catch(e){}}
function OPT_PAGE_G(page){return(sysOptsRU.find(o=>o.id===page)||{}).g||"dom"}
function optSame(a,b){return JSON.stringify(a)===JSON.stringify(b)}
function optShownDomains(){return domainFilter?domains.filter(d=>d.id===domainFilter):domains.slice()}
function optVal(st,d){
  if(OPT_PAGE_G(st.page)==="ws")return optWsStore()[st.id];
  if(st.dp)return optDpVal(st,d);
  if(st.pol)return accPolicy&&st.pol in accPolicy?optNorm(st,accPolicy[st.pol]):null;   // политика одна на систему: значение то же во всех доменах
  return optDomStore(d)[st.id];
}
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({accBulkFromGroup,accBulkGrpMenu,accBulkToGroup,accCatAt,accCatDay,accCatMembers,accCatPick,accCatPwdOpen,
  accCatPwdSet,accCatSched,accCatSet,accCgApply,accCgGo,accCgName,accCgRole,accCgUntil,accCmpOnlyPick,accCmpSet,
  accCtApply,accCtGo,accCtOpen,accCtPut,accCtSsl,accDrawerClose,accFlashExov,accGmAll,accGmApply,accGmOpen,accGmPage,
  accGmPick,accGmPickU,accGmRemove,accGmSelAll,accGmSet,accImField,accImpApply,accImpCheck,accImpFile,accImpFilt,
  accImpOpen,accImpPick,accImpStep,accImpTpl,accImpType,accPwdGen,accPwdShow,accSyncRun,accUdApply,accUdField,accUdGo,
  accUdLimit,accUdOnToggle,accUdPut,accUdRole,accUgApply,accUgdComment,accUGDelete,accUGDetach,accUgdName,
  accUGFiltSet,accUGMenu,accUgOpen,accUgOpenBulk,accUGRoleAdd,accUGRoleRemove,accUGUntil,accUserDlgOpen,
  accUserFromGroup,accUserToGroup,accWzAssignedClear,accWzBack,accWzBase,accWzFeat,accWzField,accWzG,accWzGo,accWzGrp,
  accWzNext,accWzOnToggle,accWzOpen,accWzPick,accWzPkAll,accWzPkChip,accWzPkClear,accWzPkQ,accWzPkSel,accWzPkTab,
  accWzPut,accWzSame,accWzSup,accWzSupRole,accWzTz,accWzWho});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {CHEV_BTN,dirty,domainFilter,i18n,ic,LB,locName,lu,onEv,onReg,onStart,sel,sysOptsRU,
  typeLater} from "./boot.js";
import {API,can,domains,handCam} from "./data-kinds.js";
import {problemText} from "./schema-forms.js";
import {accPolicy,folderById} from "./system-model.js";
import {find,srv} from "./automation-server.js";
import {askConfirm,escHtml,escLayerAdd,mainHd,toast} from "./nav-toasts.js";
import {domainLabel,paintMain,pick} from "./tree.js";
import {card} from "./export-template.js";
import {folderDeviceIds,found,vis} from "./tree-slices.js";
import {plural,resetPage} from "./pager.js";
import {IC_FIND,listCard,listFound,listQ} from "./tables.js";
import {camGeoCancel} from "./devices.js";
import {wzBarHtml,wzDrop,wzErrSum,wzFitSt,wzFootHtml,wzPaintDr,wzSave,wzSize,wzStart,
  wzToolsHtml} from "./detector-wizard.js";
import {ra} from "./rules.js";
import {ACC_CSV_COLS,ACC_DEF_GROUPS,ACC_DEFS,ACC_FEAT_GROUPS,ACC_FEATURES,ACC_GF,ACC_GLOB,ACC_ME,ACC_NOFOLDER,ACC_PWD,
  ACC_RESTR,ACC_SUB,ACC_TPL,ACC_TZ_CODES,accAcctExpired,accAcctSoon,accActsHtml,accAdminCount,accAdSet,accAgo,
  accBkSet,accBulkIds,accCanon,accCanSignIn,accChain,accClone,accCmp,accCmpOnly,accCmpOnlySet,accCsvSave,accData,
  accDays,accDefKey,accDepthText,accDirExpired,accDirSoon,accDirUntil,accDomName,accDropUsers,accEdited,
  accExOverridden,accFieldName,accFlash,accFmt,accFmtT,accForbidsDef,accGo,accGroupName,accGroupRow,accGroups,
  accGroupsAll,accGroupsOf,accGuard,accHasNo,accHasUnr,accHistoryRows,accIso,accIsOwn,accKeyDate,accKeys,accKeysOn,
  accKeySoon,accListTabs,accLocalIso,accLogins,accLv,accMatrixHtml,accMeAdmin,accMenuClose,accMenuOpen,accNewId,
  accNoRights,accNow,accObj,accObjDom,accObjects,accObjGroups,accPlanMeta,accProven,accRefocus,accRefresh,accResolve,
  accResolveAll,accRole,accRoleName,accRoles,accRoleUsers,accSelect,accSelHead,accSelPage,accSelPaint,accSelToggle,
  accSrv,accSt,accStale,accSummary,accSupText,accSw,accSyncWait,accTab,accTabSet,accTplOwn,accTzText,accUG,accUGName,
  accUI,accUser,accUserActive,accUserRoles,accUsers,accUserSignIn,accUserStateHtml,accWho,
  accWhoGen} from "./access-roles.js";
import {optDpVal} from "./system-pages.js";
import {pendingDelHas,scheduleDelete} from "./queue.js";
export {ACC_CG,ACC_CSV_ALIAS,ACC_CT,ACC_CT_F,ACC_CT_LB,ACC_CTABS,ACC_GFILT,ACC_GTABS,ACC_IMP,ACC_IMP_CHIP,ACC_IMP_SEP,
  ACC_TZN,ACC_UD,ACC_UD_F,ACC_WD,ACC_WZ,ACC_WZ_FIELDS,ACC_WZ_LB,accBoth,accBulkFromGroup,accBulkGrpMenu,
  accBulkToGroup,accCat,accCatAt,accCatConn,accCatConnHtml,accCatDay,accCatDiff,accCatGrpHtml,accCatMembers,
  accCatPick,accCatPwd,accCatPwdOpen,accCatPwdSet,accCats,accCatSched,accCatSchedHtml,accCatsCr,accCatSet,accCatsUI,
  accCatUI,accCg,accCgApply,accCgChrome,accCgErr,accCgFoot,accCgGo,accCgName,accCgOpen,accCgRender,accCgRole,accCgSet,
  accCgUntil,accCheckUI,accCmpOnlyPick,accCmpSet,accCmpUI,accCsvParse,accCsvSep,accCt,accCtApply,accCtChrome,
  accCtErrs,accCtGo,accCtLive,accCtOpen,accCtPut,accCtRender,accCtSet,accCtSsl,accDrawer,accDrawerClose,accDrawerOpen,
  accEmailIssue,accErr,accFlashExov,accGenPwd,accGLink,accGm,accGmAll,accGmApply,accGmBar,accGmFoot,accGmFound,
  accGmHtml,accGmLive,accGmO,accGmOpen,accGmPage,accGmPick,accGmPickU,accGmPool,accGmRemove,accGmSelAll,accGmSet,
  accGrlHtml,accGRoleChips,accGroupUI,accGSel,accGUntilText,accIm,accImField,accImNorm,accImpApply,accImpCheck,
  accImpChkHtml,accImpDate,accImpDecode,accImpDoHtml,accImpFile,accImpFilt,accImpLive,accImpMutate,accImpOpen,
  accImpPick,accImpRender,accImpRun,accImpSrcHtml,accImpStats,accImpStep,accImpTemplate,accImpTpl,accImpType,accImSet,
  accIssues,accLoginIssue,accLoss,accLossHtml,accNextRun,accPlanGroups,accPwdFieldHtml,accPwdGen,accPwdIssue,
  accPwdRender,accPwdRulesHtmlOf,accPwdRulesOf,accPwdShow,accPwdW,accSchedText,accSrcChip,accSyncAgo,accSyncHtml,
  accSyncRun,accUd,accUdApply,accUdBarHtml,accUdBlocked,accUdChrome,accUdErr,accUdErrs,accUdField,accUdFootHtml,
  accUdGo,accUdLimit,accUdOnToggle,accUdPut,accUdRender,accUdRole,accUdSet,accUgApply,accUgd,accUgdComment,
  accUGDelete,accUGDetach,accUGDiff,accUgdName,accUgdSet,accUgErr,accUGFilt,accUGFiltSet,accUgLive,accUGMatch,
  accUGMenu,accUgOpen,accUgOpenBulk,accUgPaint,accUGRemove,accUGRoleAdd,accUGRoleRemove,accUGroupsUI,accUGroupUI,
  accUGUntil,accUserDlgOpen,accUserFromGroup,accUserToGroup,accViaHtml,accWz,accWzAllHtml,accWzApply,
  accWzAssignedClear,accWzBack,accWzBarHtml,accWzBase,accWzBaseHtml,accWzBaseNote,accWzBaseText,accWzBlocked,
  accWzChrome,accWzClose,accWzCntText,accWzErrs,accWzFeat,accWzField,accWzFill,accWzFiltHtml,accWzFootHtml,accWzFound,
  accWzG,accWzGo,accWzGrp,accWzIsOpen,accWzListHtml,accWzLive,accWzNext,accWzOnToggle,accWzOpen,accWzPeople,accWzPick,
  accWzPkAll,accWzPkChip,accWzPkClear,accWzPkFoot,accWzPkLive,accWzPkQ,accWzPkSel,accWzPkTab,accWzPlan,accWzPool,
  accWzPut,accWzRender,accWzResolved,accWzRights,accWzRole,accWzSame,accWzSameHtml,accWzSameSrc,accWzSelHtml,accWzSet,
  accWzSup,accWzSupRole,accWzTabsHtml,accWzTz,accWzUser,accWzWho,OPT_OBSERVED,OPT_PAGE_G,OPT_STUB_DIFF,optDomStore,
  optDomVals,optNorm,optSame,optShownDomains,optVal,optWs,optWsSave,optWsStore,settingHighlight,settingHighlightSet,
  SETTINGS,taken};
