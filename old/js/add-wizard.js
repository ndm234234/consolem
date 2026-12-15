// ── Мастер добавления: окно, шаги, объект ──
function folderAddBtn(){return!needsMet(DOMAIN_TAB_NEEDS.cams)?"":`<button type="button" class="btn pri s" ${onEv("click",["planOpen"])}>${lu("plus")}${i18n("Добавить в папку")}</button>`}
function addSplitItems(n){
  const items=[];
  if(handOf(n,"domain")){
    if(needsMet(DOMAIN_TAB_NEEDS.srvs))items.push(["Серверы…",`openAddServers('${n.id}')`,srvLicReason(n.id)]);
    if(canCreateKind("archive"))items.push(["Хранилище…",`addArchive('${n.id}')`]);
  }
  if(handOf(n,"server")&&WIZ.svc)items.push(["Службу…","openW('svc')"]);
  if(handOf(n,"server")&&canCreateKind("archive"))items.push(["Хранилище…",`addArchive('${n.id}')`]);
  if(handOf(n,"domain")&&pluginDomainOk(n))items.push(["Плагин…",`pluginAddOpen('${n.id}')`]);
  // Плагин — вид с origin.plugin, который создаётся под сервером (F82); модули называет сервер при открытии мастера
  if(handOf(n,"server")&&pluginKindsUnder(n).length)items.push(["Плагин…",`pluginAddOpen('${n.id}')`]);
  if((handOf(n,"domain")||handOf(n,"server"))&&WIZ.acfa)items.push(["Единицу СКУД…","openW('unit')"]);
  return items;
}
function addSplitBtn(n){
  if(!lanHost(n)&&n?.type!=="found")return"";
  const lb=`${lu("plus")}${i18n("Добавить устройства")}`;
  const items=addSplitItems(n);
  // Устройств VMS система не знает (DOMAIN_TAB_NEEDS.cams): «Добавить устройства» нет, остальное — меню «Добавить другое»
  if(!needsMet(DOMAIN_TAB_NEEDS.cams))return items.length?`<button type="button" class="btn s" aria-haspopup="menu" aria-expanded="false" ${onEv("click",["addSplitMenu",onEv.event,`${n.id}`])}>${lu("plus")}${i18n("Добавить другое")}</button>`:"";
  if(!items.length)return`<button type="button" class="btn s" ${onEv("click",["planOpen"])}>${lb}</button>`;
  return`<span class="btn-split"><button type="button" class="btn s" ${onEv("click",["planOpen"])}>${lb}</button>`+
    `<button type="button" class="btn s btn-split-arrow" aria-haspopup="menu" aria-expanded="false" aria-label="${i18n("Добавить другое")}" data-tip="${i18n("Добавить другое")}" ${onEv("click",["addSplitMenu",onEv.event,`${n.id}`])}>${CHEV_BTN}</button></span>`;
}
function addSplitMenu(e,id){
  e.stopPropagation();
  const f=find(id),btn=e.currentTarget;if(!f)return;
  const menu=document.getElementById("tctx");if(!menu)return;
  menu.innerHTML=addSplitItems(f.n).map(([l,a,why])=>tctxItem(i18n(l),`closeTreeCtx();${a}`,tctxPlusIcon(),!!why,"",why)).join("");
  menu.classList.add("open");btn.setAttribute("aria-expanded","true");
  menu.style.left="0px";menu.style.top="0px";
  const r=btn.getBoundingClientRect(),mw=menu.offsetWidth,mh=menu.offsetHeight;
  menu.style.left=Math.max(8,Math.min(Math.round(r.right-mw),innerWidth-mw-8))+"px";
  menu.style.top=Math.round(r.bottom+4+mh>innerHeight-8?Math.max(8,r.top-mh-4):r.bottom+4)+"px";
  addSplitMenu.from=btn;
  menu.querySelector("button:not(:disabled)")?.focus();
}
// Перерисовка убирает поле с фокусом, и браузер шлёт ему blur до того, как поле уйдёт из документа: пока идёт перерисовка,
// уход из поля формы «По адресу» не показывает ошибку (manualFieldBlur)
let manualRendering=0;
function renderDeviceWizard(){
  manualRendering++;
  try{renderDeviceWizardBody()}finally{manualRendering--}
}
function renderDeviceWizardBody(){
  const inline=wizardInlineHost();
  if(inline){renderDeviceWizardInline(inline);return}
  planRemark();
  const target=deviceTarget();
  const wbd=document.getElementById("wbd"),wst=viewState(wbd);
  document.getElementById("wizT").textContent=deviceWizardTitle();
  const step=wizd.planStep||0,n=addPlan.rows.length+addPlan.links.length;
  const ch=wizChromeSync("dev"+step,step?"xl":"xxl tall");
  document.getElementById("wst").style.display="";
  document.getElementById("wst").innerHTML=wzBarHtml(DEV_STEPS,step,i=>!i||n>0||addPlan.added.length>0,["wizStepGo"]);
  document.getElementById("wizTools").outerHTML=wzToolsHtml("plan","wz-tools","wizTools");
  document.getElementById("wizDr").classList.add("device-wizard");
  document.getElementById("wizDr").classList.remove("server-add");
  const body=wizd.deviceTab==="manual"?deviceManualHtml():wizd.deviceTab==="csv"?deviceCsvHtml():wizd.deviceTab==="sys"?deviceSysHtml():deviceSearchHtml();
  // Слева — откуда берём (вкладки), справа — один план на все источники
  wbd.innerHTML=step?`<aside class="plan-right wz-plan" id="planPanel" aria-label="План добавления">${planPanelHtml()}</aside>`:`${planFolderBarHtml()}${wizd.deviceTab==="search"?"":planServerBarHtml()}<div class="plan-split"><div class="plan-left">${planTabsHtml()}<div class="plan-left-body"><div class="dev-wrap${devWrapCls()}">${!target?`<div class="csv-error">Нет папок для размещения устройств</div>`:""}${body}</div></div>${wizd.deviceTab==="manual"||wizd.deviceTab==="search"?devFootHtml():""}</div></div>`;
  restoreView(wbd,wst);
  csvSyncAll();
  const allCb=document.getElementById("devSelectAll");
  if(allCb){
    const selectable=selectableDeviceResults();
    const selected=selectable.filter(r=>wizd.devSelected.has(r.id)).length;
    allCb.checked=selectable.length>0&&selected===selectable.length;
    allCb.indeterminate=selected>0&&selected<selectable.length;
  }
  renderDeviceWizardFooter();
  ch.fit();
  document.removeEventListener("mousedown",onDeviceFiltOutside);
  if(wizd.devFiltPop||wizd.csvFiltPop||wizd.modePop||wizd.devFieldsPop)document.addEventListener("mousedown",onDeviceFiltOutside);
  const tplFilter=document.getElementById("devTplFilter");
  if(wizd.modePop&&tplFilter)tplFilter.focus();
}
function openW(preset){
  // Причина лицензии (F89) — только у мастера серверов: другое окно мастера начинает без неё
  document.getElementById("wizFoot")?.classList.remove("wiz-lic");
  const c=addContext(),n=c.node;
  const existing=handOf(n,"server")&&isUnallocated(n.id)?n.id:null;
  const serverOnly=preset==="server"||handOf(n,"domain")||n?.type==="unalloc";
  // Все входы в окно серверов идут через openAddServers: там черновик
  if(serverOnly&&!openW.inner){openAddServers(c.domain?.id||(handOf(n,"domain")?n.id:null)||(n?.type==="unalloc"?n.domainId:null));return}
  // Служба и единица: незавершённое того же вида и с того же места продолжаем, другое — спрашиваем
  if(!serverOnly&&!openW.objNew&&(preset==="svc"||preset==="detsrv"||preset==="unit"||c.view==="sys")){
    const wantCat=preset==="svc"||preset==="detsrv"?preset:preset==="unit"?"acfa":null;
    wzStart("obj",()=>{openW.objNew=true;openW(preset);openW.objNew=false;wizd.from=n?.id||null},d=>!!d.unit===(preset==="unit")&&(d.lockedCat||null)===wantCat&&d.from===(n?.id||null));
    return;
  }
  const unit=preset==="unit";
  const svcP=preset==="svc"||preset==="detsrv",deviceWizard=!serverOnly&&!svcP&&!unit&&c.view!=="sys";
  wizdSet(unit?{mode:null,cat:null,lockedCat:"acfa",type:null,view:"acfa",unit:true,domain:nodeDomainId(n)||domains[0]?.id,parentId:n?.id||null}:deviceWizard?initDeviceWizard(c):{
      mode:serverOnly?"server-add":null,
      existing,cat:svcP?preset:null,lockedCat:svcP?preset:null,type:null,
      view:svcP?"sys":c.view,
      domain:c.domain?.id||(handOf(n,"domain")?n.id:null)||(n?.type==="unalloc"?n.domainId:null)||domains[0]?.id,
      server:serverOnly?null:(c.server?.id||null),
      folder:serverOnly?null:((handOf(c.node,"folder")?c.node.id:selFolder)||null),
      parentId:serverOnly?null:(c.parent?.id||null),
      serverOnly,
      ipPhase:null,ipText:"",ipRows:null,ipBad:[],ipMsg:"",ipPick:new Set(),ipFail:{}
    });
  wsSet(1);
  wizObjShow(deviceWizard,!!serverOnly);
  if(deviceWizard)refreshDeviceSearch();
}
function wizObjShow(deviceWizard=false,serverOnly=false){
  document.getElementById("wizDr").classList.toggle("device-wizard",deviceWizard);
  document.getElementById("wizDr").classList.toggle("server-add",serverOnly);
  document.querySelector("#wiz .df").style.display="";
  document.getElementById("wiz").classList.add("open");
  wd();
}
// Поля шага «Куда и параметры» живут в разметке: перед перерисовкой и сохранением забираем их в состояние
const WIZ_OBJ_FIELDS=["wizName","wizPath","wizObjIp","wizSmtp","wizUnitModel","wizSpkMode","wizSpkVol","wizKbModel"];
function wizObjGrab(){
  if(wizd.drawn!==2)return;
  wizd.vals=wizd.vals||{};
  WIZ_OBJ_FIELDS.forEach(id=>{const el=document.getElementById(id);if(el)wizd.vals[id]=el.value});
  // Поля внешнего распознавателя: ключ — wizRec_<поле>; переключатель хранит recWizSw, поля здесь не трогает
  document.querySelectorAll("#wbd [data-wrec]").forEach(el=>{wizd.vals[el.id]=el.value});
}
function wizObjVal(id,def){return escHtml(wizd.vals?.[id]??def)}
function refreshUnallocInWizard(domainId){
  if(!(document.getElementById("wiz").classList.contains("open")&&wizd.mode==="server-add")){refreshUnalloc(domainId);return}
  unitsAll({implements:"vms.server/1"}).then(list=>{
    list.map(unitRec).forEach(hwApplyServer);
    resetUnallocDisplay(domainId);
    toast("Список серверов обновлён");
    wd();
  }).catch(e=>toast(problemText(e)));
}
function chooseAdd(mode,cat,type){
  if(wizd.mode!==mode||wizd.cat!==(cat||null)||wizd.type!==(type||null)){wizd.vals={};wizd.recErr=null}
  wizd.mode=mode;wizd.cat=cat||null;wizd.type=type||null;wizd.drawn=0;
  if(mode!=="object"){wizd.server=null;wizd.parentId=null}
  wd();
}
function wizBack(){
  if(wizd.mode==="server-add"){wizd.srvStep=0;wd();return}
  if(wizd.mode==="device-add"){wizd.planStep=0;renderDeviceWizard();return}
  if(ws>1){wsSet(ws-1);wd()}
}
function wizStepGo(i){
  i=+i;
  if(wizd.mode==="server-add"){wizd.srvStep=i;wd();return}
  if(wizd.mode==="device-add"){wizd.planStep=i;renderDeviceWizard();return}
  wsSet(i+1);wd();
}
function wizCancel(){
  if(wizd?.mode==="server-add"){wzCancel("srv");return}
  if(wizd?.mode==="device-add"){wzCancel("plan");return}
  wzCancel("obj");
}
function wizChromeSync(key,size){
  const box=document.getElementById("wizDr");
  return{was:wzFitSt.has(box)?box.getBoundingClientRect():null,fit(){wzSize(box,size);wzFit(box,this.was,key)}};
}
const SRV_STEPS=[{t:"Какие серверы"},{t:"Проверка"}];
const OBJ_STEPS=[{t:"Что добавить"},{t:"Куда и параметры"}];
const DEV_STEPS=[{t:"Что добавить"},{t:"План"}];
// Нужен ли родитель: вид не создаётся в корне (createParents без null). Единицу СКУД заводят под СКУД и в мастере
function needsParent(type){
  const cp=KINDS.get(type)?.createParents;
  return(cp?!cp.includes(null):["acfa_sensor","acfa_lock","acfa_fence"].includes(type))||!!wizd.unit;
}
// Родитель единицы — объекты видов из createParents: acfa и контроллер, домофон-камера, регистратор; реле — в СКУД
function parentOpts(type){
  const cp=KINDS.get(type)?.createParents,out=[];
  walkAll(d=>{
    if(nodeDomainId(d)!==wizd.domain)return;
    if(cp?cp.includes(nodeKind(d)):type==="acfa"?handOf(d,"acfa"):type==="relay"?typeIn(d,ACS_TYPES):typeIn(d,["acfa","camera","ipsrv"]))out.push(d);
  });
  return out;
}
function unitStepHtml(){
  const label=WIZ[wizd.cat]?.types.find(t=>t[0]===wizd.type)?.[1]||"Объект",opts=parentOpts(wizd.type);
  if(!wizd.parentId||!opts.some(o=>o.id===wizd.parentId))wizd.parentId=opts[0]?.id||null;
  const tpls=wizd.parentId?unitOptionsOf(find(wizd.parentId).n).filter(o=>o.type===wizd.type):[];
  return`<div class="wsec">${i18n("Куда добавить")}</div><div class="g"><div><label>${i18n("Родительский объект")}</label><select id="wizParent" ${onEv("change",["wizParentSet",onEv.value])}>
    ${opts.length?opts.map(o=>`<option value="${o.id}" ${o.id===wizd.parentId?"selected":""}>${escHtml(locName(o))} (${escHtml(i18n(LB[o.type]))})</option>`).join(""):`<option value="">${i18n("Нет подходящих объектов")}</option>`}</select></div></div>
    <div class="wsec">${i18n("Параметры")}: ${escHtml(i18n(label))}</div><div class="g">
    <div><label>${i18n("Имя")}</label><input id="wizName" value="${wizObjVal("wizName",`${i18n("Новый")} ${i18n(label).toLowerCase()}`)}"></div>
    <div><label>${i18n("Адрес")}</label><input id="wizPath" value="${wizObjVal("wizPath","")}"></div>
    ${tpls.length?`<div><label>${i18n("Шаблон")}</label><select id="wizUnitModel">${tpls.map(o=>`<option value="${escHtml(o.model)}" ${o.model===wizd.vals?.wizUnitModel?"selected":""}>${escHtml(o.name)}</option>`).join("")}</select></div>`:""}</div>`;
}
function unitAdd(){
  if(!wizd.parentId){toast("Нет подходящего родительского объекта");return}
  const parent=find(wizd.parentId).n,name=document.getElementById("wizName")?.value.trim()||"Новый объект",path=document.getElementById("wizPath")?.value.trim(),model=document.getElementById("wizUnitModel")?.value;
  if(wizd.adding)return;
  const w=wizd;w.adding=true;
  const node={id:"obj"+Date.now(),type:wizd.type,name,online:true,devices:[]};
  if(path)node.path=path;
  if(model)node.model=model;
  devicesCreate([{node,domainId:nodeDomainId(parent),parentId:parent.id,folderId:null}]).then(res=>{
    if(!res.done.length){toast(problemText(res.failed[0]?.code));return}
    open.add(parent.id);selSet(res.done[0].devices[0].id);tabSet("gen");treeMatchCache.clear();searchMatchCache.clear();
    wzDrop("obj");
    document.getElementById("wiz").classList.remove("open");toast(name+" добавлен");paint();
  }).catch(e=>toast(problemText(e))).finally(()=>{w.adding=false});
}
function wizardTitle(){
  if(wizd.unit)return"Добавить единицу СКУД";
  if(wizd.mode==="device-add")return"Добавить устройство";
  if(wizd.serverOnly)return"Добавить серверы";
  if(wizd.view==="acfa")return"Добавить ACFA";
  if(wizd.lockedCat==="detsrv")return"Добавить на сервер";
  if(wizd.view==="sys"||wizd.cat==="svc")return"Добавить службу";
  return"Добавить устройство";
}
function wizardServerOptions(){
  // Черновик помнит свой домен: выделение в дереве могло уйти в другой
  const list=allocatedServers(wizd.resumed?wizd.domain:addContext().domain?.id);
  // Сервер, где такая служба уже есть и больше одной нельзя, не выбирается: выбор переходит на первый свободный
  const taken=wizSvcTaken();
  if(!wizd.server||!list.some(s=>s.id===wizd.server)||taken.has(wizd.server))wizd.server=(list.find(s=>!taken.has(s.id))||{}).id||null;
  return list;
}
// Службы, которых у сервера не больше одной: сервер отказывает отказом 422 с причиной onlyOne, а в описании вида признака
// нет. Серверы, где такая служба уже есть, консоль читает отбором GET /units по виду и показывает неактивными
const SVC_ONE_PER_SERVER=new Set(["spk"]);
function wizSvcTaken(){return SVC_ONE_PER_SERVER.has(wizKind(wizd.type))&&wizd.taken?wizd.taken:new Set()}
// Заранее читает серверы с такой службой; пока чтение идёт, все серверы активны. Ответ перерисовывает шаг
function wizSvcTakenRead(){
  const kind=wizKind(wizd.type||"");
  if(!SVC_ONE_PER_SERVER.has(kind)||wizd.takenFor===kind)return;
  const w=wizd;w.takenFor=kind;w.taken=null;
  unitsAll({kind}).then(list=>{
    if(wizd!==w||w.takenFor!==kind)return;
    w.taken=new Set(list.map(u=>u.parentId).filter(id=>serverById(id)));
    if(document.getElementById("wiz").classList.contains("open")&&w.drawn===2)wd();
  }).catch(e=>console.error("wizSvcTakenRead",e));
}
// Значения «Режима воспроизведения» динамика — из схемы вида: код и подпись x-enum-labels
function wizSpkModes(){
  const p=kindProps("spk").playbackMode||{};
  return(p.enum||[]).map(v=>[v,textOf(p["x-enum-labels"]?.[v]||v)]);
}
// Режим по умолчанию — default схемы; без него — звук на сервере (первый режим, который играет)
function wizSpkModeDef(){const p=kindProps("spk").playbackMode||{};return p.default??(p.enum||[]).find(v=>v!=="disabled")??""}
// Громкость: границы и умолчание — из схемы вида «Динамик»
function wizSpkVolErr(v){
  const p=kindProps("spk").volume||{},lo=p.minimum??0,hi=p.maximum??100;
  return/^\d+$/.test(String(v).trim())&&+v>=lo&&+v<=hi?"":i18n("Ввести число от {lo} до {hi}.").replace("{lo}",lo).replace("{hi}",hi);
}
// Куда добавить: сменили сервер или папку — родитель выбирается заново
function wizPlace(k,v){wizd[k]=v;wizd.parentId=null;wd()}
function wizParentSet(v){wizd.parentId=v}
function wd(){
  if(wizd.mode==="device-add"){renderDeviceWizard();return}
  const srv=wizd.mode==="server-add";
  document.getElementById("wizDr").classList.remove("device-wizard");
  document.getElementById("wizDr").classList.toggle("server-add",srv);
  const df=document.querySelector("#wiz .df"),foot=document.getElementById("wizFoot");
  if(df)df.classList.remove("device-footer");
  if(foot)foot.innerHTML="";
  document.getElementById("wizFootR").innerHTML="";
  df.style.display="";
  document.getElementById("wst").style.display="";
  document.getElementById("wizTools").outerHTML=wzToolsHtml(srv?"srv":"obj","wz-tools","wizTools");
  const wb=document.getElementById("wb"),wn=document.getElementById("wn");
  wn.style.display="";
  document.getElementById("wizT").textContent=i18n(wizardTitle());
  if(srv){renderServerAdd();return}
  wizObjGrab();
  const ch=wizChromeSync("obj"+ws,ws===1?"l":"m");
  document.getElementById("wst").innerHTML=wzBarHtml(OBJ_STEPS,ws-1,i=>!i||!!wizd.mode,["wizStepGo"]);
  wb.style.display=ws===1?"none":"";
  wb.textContent=i18n("Назад");
  wn.textContent=ws===2?i18n("Добавить"):i18n("Далее");
  wn.disabled=ws===1&&!wizd.mode;
  // Все серверы домена уже заняты такой службой: «Добавить» неактивна, причина — в подсказке
  const svcAll=ws===2&&(wizd.view==="sys"||wizd.cat==="svc")&&!wizd.unit,svcFull=svcAll&&allocatedServers(wizd.resumed?wizd.domain:addContext().domain?.id).every(x=>wizSvcTaken().has(x.id))&&wizSvcTaken().size>0;
  if(svcFull){wn.disabled=true;wn.dataset.tip=i18n("У сервера может быть только один динамик.")}else wn.removeAttribute("data-tip");
  const picked=WIZ[wizd.cat]?.types.find(t=>t[0]===wizd.type)?.[1];
  foot.textContent=picked?i18n(picked):i18n("Выбрать, что нужно добавить");
  let h="";
    if(ws===1){
    h+=`<div class="wsec">Тип объекта</div>`;
    Object.entries(WIZ).forEach(([cat,blk])=>{
      if(blk.view!==wizd.view||(cat==="detsrv"&&wizd.lockedCat!=="detsrv")||(wizd.lockedCat&&wizd.lockedCat!==cat&&!(wizd.lockedCat==="svc"&&blk.view==="sys")))return;
      h+=`<div style="margin-bottom:10px"><b style="font-size:12px;color:var(--mu)">${blk.label}</b>
        <div class="g" style="margin-top:6px">${blk.types.map(([id,n,d])=>`<button type="button" class="chc ${wizd.mode==="object"&&wizd.type===id?"on":""}" ${onEv("click",["chooseAdd","object",`${cat}`,`${id}`])}><b>${i18n(n)}</b><small>${i18n(d)}</small></button>`).join("")}</div></div>`;
    });
  }else if(wizd.unit){
    h+=unitStepHtml();
  }else{
    const svcFlow=wizd.view==="sys"||wizd.cat==="svc";
    const list=svcFlow?wizardServerOptions():[];
    const label=WIZ[wizd.cat]?.types.find(t=>t[0]===wizd.type)?.[1]||"Объект";
    h+=`<div class="wsec">Куда добавить</div>`;
    if(svcFlow)wizSvcTakenRead();
    const kb=kbWizOn();if(kb)kbWizRead();
    const taken=svcFlow?wizSvcTaken():new Set(),allTaken=svcFlow&&!!list.length&&list.every(x=>taken.has(x.id));
    const spk=wizKind(wizd.type)==="spk";
    if(svcFlow&&!list.length)h+=`<div class="nt">Сначала добавить сервер в домен.</div>`;
    else if(!svcFlow&&!flatFolders().length)h+=`<div class="nt">Сначала создать папку в разделе «Устройства».</div>`;
    else{
      h+=svcFlow
        ?`<div class="g g-form"><div><label>Сервер</label><select id="wizServer" ${onEv("change",["wizPlace","server",onEv.value])}>
        ${list.map(x=>taken.has(x.id)?`<option value="${x.id}" disabled>${escHtml(x.name)} — ${i18n("уже есть динамик")}</option>`:`<option value="${x.id}" ${x.id===wizd.server?"selected":""}>${escHtml(x.name)} · ${x.ip||"без IP"}</option>`).join("")}</select>${wizd.kbErr?.server?`<p class="sub dev-addr-warn">${escHtml(wizd.kbErr.server)}</p>`:""}</div>`
        :`<div class="g"><div><label>Папка</label>${comboFolderHtml(wizd.folder,["wizPlace","folder"],{inline:false})}</div>`;
      h+=`</div>${allTaken?`<div class="nt">${i18n("У всех серверов домена уже есть динамик.")}</div>`:""}<div class="wsec">Параметры: ${label}</div><div class="g${svcFlow?" g-form":""}">
        ${recWizOn()?recWizHeadHtml():""}
        <div><label>Имя</label><input id="wizName" value="${wizObjVal("wizName",spk?label:kb?kbWizNameDef():`Новый ${label.toLowerCase()}`)}"></div>
        ${kb?kbWizFields():""}
        ${recWizOn()?recWizFieldsHtml():""}
        ${spk?`<div><label>${i18n("Режим воспроизведения")}</label><select id="wizSpkMode">${wizSpkModes().map(([v,t])=>`<option value="${v}" ${v===(wizd.vals?.wizSpkMode??wizSpkModeDef())?"selected":""}>${escHtml(t)}</option>`).join("")}</select></div>
        <div><label>${i18n("Громкость")}</label><div class="gb-in"><input id="wizSpkVol" type="number" min="${kindProps("spk").volume?.minimum??0}" max="${kindProps("spk").volume?.maximum??100}" step="1" value="${wizObjVal("wizSpkVol",kindProps("spk").volume?.default??kindProps("spk").volume?.maximum??100)}"${wizd.spkErr?` class="dev-bad" aria-invalid="true"`:""}><span>${kindProps("spk").volume?.["x-ui-unit"]||"%"}</span></div>${wizd.spkErr?`<p class="sub dev-addr-warn">${escHtml(wizd.spkErr)}</p>`:""}</div>`:""}
        ${["camera","ipsrv-nvr","ipsrv-io","ipsrv-sip","ipsrv-mic","eventsrc","acfa"].includes(wizd.type)?`<div><label>IP-адрес</label><input id="wizObjIp" value="${wizObjVal("wizObjIp","192.168.1.50")}"></div>`:""}
        ${handOf(wizd,"export")?`<div><label>Папка</label><input id="wizPath" value="${wizObjVal("wizPath","D:\\Export")}"></div>`:""}
        ${handOf(wizd,"email")?`<div><label>SMTP</label><input id="wizSmtp" value="${wizObjVal("wizSmtp","")}"></div>`:""}
      </div>`;
    }
  }
  document.getElementById("wbd").innerHTML=h;
  wizd.drawn=ws;
  ch.fit();
}
function wnx(){
  if(wizd.mode==="device-add"){wizd.planStep=1;renderDeviceWizard();return}
  if(wizd.mode==="server-add"){if(wizd.srvStep)addProbedServers();else{wizd.srvStep=1;wd()}return}
  if(ws===1){
    if(!wizd.mode){toast("Выбрать, что нужно добавить");return}
    wsSet(2);wd();return;
  }
  if(wizd.unit){unitAdd();return}
  const svcFlow=wizd.view==="sys"||wizd.cat==="svc";
  const s=svcFlow?domains.flatMap(d=>d.servers).find(x=>x.id===wizd.server):deviceTarget();
  if(!s){if(kbWizOn()){wizd.kbErr={server:i18n("Выбрать сервер.")};wd()}else toast(svcFlow?"Выберите сервер":"Выберите папку");return}
  // Вид, который создают под сервером (динамик сервера), берёт сервер родителем; Email, SMS и экспорт — в корне, с serverId
  const cpKind=KINDS.get(wizKind(wizd.type))?.createParents||[],underSrv=svcFlow&&!wizd.parentId&&cpKind.includes("server")&&!cpKind.includes(null);
  if(needsParent(wizd.type)&&!wizd.parentId&&!underSrv){toast("Нет подходящего родительского объекта");return}
  const spkVol=document.getElementById("wizSpkVol");
  if(spkVol){
    wizd.spkErr=wizSpkVolErr(spkVol.value);
    if(wizd.spkErr){(wizd.vals||(wizd.vals={})).wizSpkVol=spkVol.value;wd();document.getElementById("wizSpkVol")?.focus();return}
  }
  // Внешний распознаватель: адрес, порт и оценку проверяют до запроса, ошибка — у поля (F147)
  const rec=recWizOn();
  if(rec){
    wizObjGrab();wizd.recErr=recWizCheck();
    if(wizd.recErr){wd();recWizFocus();return}
  }
  if(wizd.adding)return;
  const w=wizd;w.adding=true;
  const rawType=wizd.type,type=rawType.startsWith("ipsrv-")?"ipsrv":rawType,subtype=rawType.startsWith("ipsrv-")?rawType.slice(6):null;
  const name=(document.getElementById("wizName")||{}).value?.trim()||"Новый объект";
  const id="obj"+Date.now(),node={id,type,name,online:true,devices:[]};
  if(subtype)node.subtype=subtype;
  const ip=(document.getElementById("wizObjIp")||{}).value?.trim();if(ip)node.ip=ip;
  const ch=(document.getElementById("wizChannel")||{}).value;if(ch!=="undefined"&&ch!=null&&ch!=="")node.ch=+ch;
  if(rawType==="export")node.path=(document.getElementById("wizPath")||{}).value||"D:\\Export";
  if(rawType==="email")node.smtp=(document.getElementById("wizSmtp")||{}).value||"";
  const parent=wizd.parentId?find(wizd.parentId)?.n:s;
  // Служба — сервера, объект — под родителем или в папке; домен — их
  if(svcFlow&&!wizd.parentId&&!underSrv)node.srvId=s.id;
  if(spkVol)node.kp={playbackMode:document.getElementById("wizSpkMode").value,volume:+spkVol.value};
  const kb=kbWizOn();
  if(kb){wizd.kbErr=null;node.kp={model:document.getElementById("wizKbModel").value,port:String(wizd.vals?.wizKbPort??(kindProps("input.keyboard").port?.examples||[])[0]??"").trim()}}
  // Объект по схеме: свойства уходят как есть, в том числе «Включён» (у ручных экранов его снимает nodeCreate)
  if(rec){node._schema=true;node._kind=wizKind(rawType);node.props=recWizProps()}
  const domainId=wizd.parentId?nodeDomainId(parent):svcFlow?SERVER_DOMAIN[s.id]:folderDomain(wizd.folder);
  devicesCreate([{node,domainId,parentId:wizd.parentId||(underSrv?s.id:null),folderId:!svcFlow&&!wizd.parentId?wizd.folder:null}]).then(res=>{
    if(!res.done.length){
      const f=res.failed[0];
      // Сервер уже занят такой службой (чтение серверов могло устареть): сервер остаётся занятым, выбор — другой
      if(f?.params?.reason==="onlyOne"){(w.taken||(w.taken=new Set())).add(s.id);toast(i18n("У сервера уже есть динамик. Выбрать другой сервер."));if(wizd===w)wd();return}
      // Отказ по полю пульта — под полем, остальное — тост
      const fld=kb?sfPointer(f?.field):"";
      if(kb&&(fld==="model"||fld==="port")){w.kbErr={[fld]:sfErrText(KINDS.get("input.keyboard")?.schema,f)};if(wizd===w)wd();return}
      if(rec&&wizd===w&&recWizServerErr(f)){wd();recWizFocus();return}
      toast(problemText(f?.code));return}
    const nid=res.done[0].devices[0].id;
    open.add(parent.id);selSet(nid);tabSet(kb?"btn":"gen");treeMatchCache.clear();searchMatchCache.clear();
    wzDrop("obj");
    document.getElementById("wiz").classList.remove("open");toast(kb?`${i18n("Консоль подключила пульт")} «${name}»`:name+" добавлен");paint();
  }).catch(e=>toast(problemText(e))).finally(()=>{w.adding=false});
}
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({addSplitMenu,chooseAdd,openW,refreshUnallocInWizard,wizBack,wizCancel,wizParentSet,wizPlace,wizStepGo,
  wizSvcTakenRead,wnx});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {CHEV_BTN,i18n,LB,locName,lu,onEv,onReg,open,searchMatchCache,selFolder,selSet,tabSet,treeMatchCache,
  WIZ} from "./boot.js";
import {ACS_TYPES,canCreateKind,domains,handOf,kindProps,KINDS,nodeKind,sfErrText,sfPointer,textOf,typeIn,unitRec,
  unitsAll,wizKind} from "./data-kinds.js";
import {devicesCreate,hwApplyServer,pluginDomainOk,pluginKindsUnder,problemText} from "./schema-forms.js";
import {DOMAIN_TAB_NEEDS,flatFolders,folderDomain,needsMet,nodeDomainId,SERVER_DOMAIN,
  srvLicReason} from "./system-model.js";
import {find,isUnallocated,path,resetUnallocDisplay,serverById,srv,walkAll} from "./automation-server.js";
import {addContext,allocatedServers,openAddServers} from "./net-poll.js";
import {escHtml,toast} from "./nav-toasts.js";
import {fld,restoreView,viewState} from "./tree.js";
import {tctxItem,tctxPlusIcon} from "./tree-menu.js";
import {lanHost,refreshUnalloc} from "./export-template.js";
import {recWizCheck,recWizFieldsHtml,recWizFocus,recWizHeadHtml,recWizOn,recWizProps,
  recWizServerErr} from "./det-kinds.js";
import {wzBarHtml,wzCancel,wzDrop,wzFit,wzFitSt,wzSize,wzStart,wzToolsHtml} from "./detector-wizard.js";
import {unitOptionsOf} from "./server-props.js";
import {taken} from "./access-groups.js";
import {kbWizFields,kbWizNameDef,kbWizOn,kbWizRead} from "./system-pages.js";
import {deviceTarget,initDeviceWizard,wizd,wizdSet,ws,wsSet} from "./journal.js";
import {deviceWizardTitle,onDeviceFiltOutside,refreshDeviceSearch} from "./found-filter.js";
import {csvSyncAll,devFootHtml,deviceCsvHtml,deviceManualHtml,deviceSearchHtml,devWrapCls,renderDeviceWizardFooter,
  renderDeviceWizardInline,selectableDeviceResults,wizardInlineHost} from "./device-add.js";
import {comboFolderHtml} from "./combo.js";
import {addPlan,deviceSysHtml,planFolderBarHtml,planPanelHtml,planRemark,planServerBarHtml,
  planTabsHtml} from "./device-plan.js";
import {addProbedServers,renderServerAdd} from "./server-add.js";
import {paint} from "./paint.js";
import {cpKind} from "./bulk-ops.js";
import {cp} from "./queue.js";
export {addSplitBtn,addSplitItems,addSplitMenu,chooseAdd,DEV_STEPS,folderAddBtn,manualRendering,needsParent,OBJ_STEPS,
  openW,parentOpts,refreshUnallocInWizard,renderDeviceWizard,renderDeviceWizardBody,SRV_STEPS,SVC_ONE_PER_SERVER,
  unitAdd,unitStepHtml,wd,WIZ_OBJ_FIELDS,wizardServerOptions,wizardTitle,wizBack,wizCancel,wizChromeSync,wizObjGrab,
  wizObjShow,wizObjVal,wizParentSet,wizPlace,wizSpkModeDef,wizSpkModes,wizSpkVolErr,wizStepGo,wizSvcTaken,
  wizSvcTakenRead,wnx};
