// ── План добавления устройств ────────────────────────────────────────────────
// Всё, что набирают в «Добавить устройства» — найденное в сети, адрес руками, строки
// файла, — сначала попадает в один видимый план. В системе ничего не появится, пока
// его не применили. План живёт в памяти (в нём пароли): закрытие окна и переходы по
// дереву его не трогают, закрытие страницы — предупреждает.
const addPlan={rows:[],links:[],key:null,keySig:null,applying:false,last:null,added:[]};
let planSeq=0;
// Закрытие вкладки спрашивает и о неприменённых правках карточки, и об идущей операции (F53): браузер показывает своё окно
onListen(import.meta.url,window,"beforeunload",e=>{if(!window.Tour?.demo&&(addPlan.rows.length||addPlan.links.length||(cardDraft&&cardDiff().length)||draftsParked().length||ruleDiffLive().length||(bq&&!bq.finished))){e.preventDefault();e.returnValue=""}});
// Набор строк изменился — прежний ключ запроса уже не про этот набор
function planTouch(){addPlan.key=null;addPlan.keySig=null;addPlan.gbtMemo=null}
// Счётчик на верхней панели: цифра сама по себе не говорит, что это несохранённый план
function planBtnCount(){const n=addPlan.rows.length+addPlan.links.length;return n?`${i18n("В плане")}: ${n}`:""}
function planBtnHint(){
  const n=addPlan.rows.length+addPlan.links.length;
  return n?`${i18n("В плане")} ${n} ${planPlural(n,"устройство|устройства|устройств")}. ${i18n(addPlan.rows.length?"Их ещё нет в системе. Открыть и нажать «Применить план»":"Открыть и нажать «Применить план»")}`:"";
}
function planHeadSync(){
  wzDock();
  const b=document.getElementById("hdPlan");if(!b)return;
  b.hidden=!planBtnCount();b.textContent=planBtnCount();b.dataset.tip=planBtnHint();
}
// Адрес считается в пределах домена: один IP в двух доменах — два устройства
// Свой адрес модели (экран, окно) — в пределах сервера: на двух серверах один и тот же gdigrab://desktop — два устройства
function planAddrKey(r,did,sid){return`${did||""}|${sid&&modelAddr(r)?sid+"|":""}${r.ip||r.rtspUrl||r.rtsp||""}:${r.port||80}`}
function planFindByAddr(r,did,sid){const k=planAddrKey(r,did,sid);return addPlan.rows.find(x=>planAddrKey(x.r,x.domainId,x.serverId)===k)||null}
function planByPid(pid){return addPlan.rows.find(x=>x.pid===pid)||null}
// Серверы домена, куда можно добавить: без нераспределённых
function planServerList(did){
  const d=did||wizd?.foundDomain||wizd?.domain||domains[0]?.id;
  return allocatedServers(d).filter(s=>!isUnallocated(s.id));
}
// Куда по умолчанию: сервер, на котором открыли; сервер хранилища; первый, что отвечает
function planDefaultServer(list,node){
  const n=node||addContext().node;
  const pref=(handOf(n,"server")?n.id:n?.type==="archive"?n.server:null)||wizd?.server;
  if(pref&&list.some(s=>s.id===pref))return pref;
  return(list.find(s=>s.online!==false)||list[0])?.id||null;
}
function planServerId(){
  const list=planServerList();
  if(!wizd.planServer||!list.some(s=>s.id===wizd.planServer)){wizd.planServer=planDefaultServer(list);planSyncServer()}
  return wizd.planServer;
}
// Архивы мастера сужаются до выбранного сервера, форма «По адресу» берёт первый из них
function planSyncServer(){
  if(wizd.lanOwner||wizd.foundDomain||!wizd.planServer)return;
  wizd.server=wizd.planServer;
  const ids=wizArchList().map(a=>a.id);
  if(!ids.includes(wizd.manual.arch)){wizd.manual.arch=ids[0]||"";if(!wizd.manual.arch)wizd.manual.record="none"}
  // Находкам с хранилищем прежнего сервера — первое доступное новому, как при подстановке по умолчанию; строки плана не трогаем
  (wizd.devResults||[]).forEach(r=>{
    // Находка встанет на свой сервер (сервер поиска или тот, что её нашёл) — сверяем с его хранилищами
    const own=typeof devFoundServer==="function"?devFoundServer(r):undefined;
    const okIds=own&&own!==wizd.planServer?devArchIdsFor(own):ids;
    if(r.planned||r.added||!r.arch||okIds.includes(r.arch))return;
    r.arch=okIds[0]||"";if(!r.arch)r.record="none";
  });
}
function planSetServer(id){
  if(addPlan.applying)return;
  wizd.planServer=id;planSyncServer();
  planRepaint();
}
function planServerBarHtml(){
  const list=planServerList(),cur=planServerId();
  const nm=s=>escHtml(locName(s))+(s.online===false?` (${i18n("нет связи")})`:"");
  let ctl;
  if(!list.length)ctl=`<span class="sub">${i18n("В домене нет серверов")}</span>`;
  else if(list.length===1)ctl=`<span class="plan-srv-one">${nm(list[0])}</span>`;
  else ctl=`<select id="planSrv" ${onEv("change",["planSetServer",onEv.value])}>${list.map(s=>`<option value="${s.id}" ${s.id===cur?"selected":""} ${s.online===false?"disabled":""}>${nm(s)}</option>`).join("")}</select>`;
  return`<div class="plan-srv"><label for="planSrv">${i18n("Сервер")}:</label>${ctl}<span class="sub">${i18n("Действует на строки, которые вы добавите потом")}</span></div>`;
}
function planAllowedArchives(sid,did){return[...serverArchives(sid),...domainArchives(did)].filter(archMainOk)}
// Сервер, к которому привязано хранилище; у сетевого хранилища домена его нет
function planArchServer(archId){return(archId&&archById(archId)?.server)||null}
// Архив строки должен быть доступен её серверу: иначе первый из доступных, иначе пусто — и строка об этом скажет
function planFixArch(row){
  const r=row.r,ok=planAllowedArchives(row.serverId,row.domainId);
  if(r.arch&&!ok.some(a=>a.id===r.arch)){
    row.archWas=archById(r.arch)?.name||"";
    r.arch=ok[0]?.id||"";if(!r.arch)r.record="none";
  }
}
// Адрес правят только в строках, набранных руками или из файла: найденное в сети отвечает по своему адресу
function planShowsAddr(source){return source==="manual"||source==="csv"}
// Пробел A36: у строки из формы с моделью без адреса (виртуальная камера) адреса нет: ни поля, ни ошибки, ни повтора, ни правки
function planNoAddr(row){return(row.source==="manual"||row.source==="csv")&&modelNoAddr(row.r)}
// Пробел A37: у вида acfa есть свойство serverId (сервер, на котором работает модуль СКУД); у системы без него объект СКУД на сервер не ставят
function acfaServerOn(){return!!KINDS.get("acfa")?.schema?.properties?.serverId}
// Находка вкладки «В сети» встаёт на сервер поиска; поиск на всех серверах — на сервер, который её видит
function devFoundServer(r){
  if(!wizd||wizd.deviceTab!=="search"||wizd.lanOwner)return undefined;
  const list=planServerList(),sid=wizd.searchServer||r.seenBy;
  return sid&&list.some(x=>x.id===sid)?sid:undefined;
}
// Хранилище находки по умолчанию — из тех, что доступны серверу, на который она встанет
function devFoundArch(r){
  const sid=devFoundServer(r);
  if(!sid)return wizd.defaultArch||wizArchList()[0]?.id||"";
  // Как в index.html: первое хранилище сервера, затем хранилища домена; выбранное человеком по умолчанию — если серверу оно доступно
  const ok=devArchIdsFor(sid);
  return wizd.defaultArch&&ok.includes(wizd.defaultArch)?wizd.defaultArch:(ok[0]||"");
}
// Хранилища сервера sid для находки: список мастера (wizArchList), только те, куда камера пишет сама (archMainOk;
// хранилище инцидентов с admits: false — нет)
function devArchIdsFor(sid){
  const keep=wizd.server;wizd.server=sid;
  try{return wizArchList().map(a=>a.id)}finally{wizd.server=keep}
}
function planPush(source,r0,x={}){
  if(addPlan.applying){toast(i18n("Идёт применение плана"));return null}
  const did0=x.domainId||wizd.foundDomain||wizd.domain;
  // Привязку архива к серверу уважаем вне ящика; в ящике сервер выбран в строке «Сервер»
  const bound=(wizd.foundDomain||wizd.lanOwner)?planArchServer(r0.arch):null,list=planServerList(did0);
  // Архив привязан к серверу — устройство встанет на него: молча подменять архив незачем
  const sid=x.serverId||(bound&&list.some(s=>s.id===bound)?bound:null)||planServerId();
  if(!sid){toast(i18n("В домене нет сервера для добавления"));return null}
  const did=x.domainId||SERVER_DOMAIN[sid]||wizd.domain;
  wizardFolder();
  const r={...r0};delete r.planned;delete r.errors;delete r.warns;
  if(r.vendor)r.vendor=vendorNorm(r.vendor);   // производитель любого источника — по написанию из списка драйверов
  // У производителя RTSP адрес — только поток: IP и порта в строке нет, значит, и в запросе им быть незачем
  if(planShowsAddr(source)&&(r.type||"camera")==="camera"&&isRtspVendor(r.vendor)){r.ip="";r.port=80}
  r.streamsMode=planStreamsDefault(source,r);
  const folder=x.folderId!==undefined?x.folderId:(!wizd.noFolder&&wizd.folder&&folderDomain(wizd.folder)===did?wizd.folder:null);
  const row={pid:"pl"+(++planSeq),source,r,serverId:sid,domainId:did,folderId:folder,state:"plan",src:x.src||null,candidateId:x.candidateId||null};
  planFixArch(row);
  addPlan.rows.push(row);planTouch();addPlan.added=[];
  if(row.src)row.src.planned=row.pid;
  planHeadSync();
  return row;
}
// Строки списков сети, чей кандидат уже в плане, получают пометку «В плане»: окно закрывали и открывали заново, поиск перечитывали.
// Узнаём по кандидату, а не по адресу: у двух кандидатов может быть один адрес
function planRemark(){
  if(!addPlan.rows.length)return;
  const by=new Map(addPlan.rows.filter(x=>x.candidateId).map(x=>[x.candidateId,x]));
  [wizd?.devResults,lan.net,...Object.values(found)].forEach(l=>(l||[]).forEach(x=>{
    if(x.planned||x.added)return;
    const row=by.get(x.id);
    if(row){x.planned=row.pid;if(!row.src)row.src=x}
  }));
  // Строку файла узнаём по адресу: кандидата у неё нет, а отправить тот же адрес второй раз план всё равно не даст
  if(wizd?.csvRows?.length){
    const did=SERVER_DOMAIN[planServerId()]||wizd.domain;
    wizd.csvRows.forEach(x=>{
      if(x.planned||x.added||x.skipImport||x.errors.length)return;
      const row=planFindByAddr(x,did,planServerId());
      if(row){x.planned=row.pid;wizd.csvSel.delete(x.id)}
    });
  }
}
function planUnmark(pid){
  [wizd?.devResults,wizd?.csvRows,lan.net,...Object.values(found)].forEach(l=>(l||[]).forEach(x=>{if(x.planned===pid)delete x.planned}));
}
function planAddFound(list,source="found"){
  if(addPlan.applying){toast(i18n("Идёт применение плана"));return}
  list=list||selectedDeviceResults();
  if(!list.length){toast("Выберите устройства");return}
  let n=0,dup=0;
  list.forEach(r=>{
    if(r.planned||r.added)return;
    applyFoundAuth(r);
    if(addPlan.rows.some(x=>x.candidateId===r.id)){dup++;return}
    const row=planPush(source,r,{src:r,candidateId:r.id,serverId:devFoundServer(r)});
    if(row){row.devMode=devFoundMode();n++}
    wizd.devSelected.delete(r.id);
  });
  planDone(n,dup);
}
function planAddOne(id){
  const r=wizd.devResults.find(x=>x.id===id);
  if(!r||r.added||r.planned||r.status==="bad")return;
  planAddFound([r]);
}
// Левая часть (список, форма, строки таблицы) и панель плана после любой правки плана
function planRepaint(){
  planHeadSync();
  if(wizd&&wizd.mode==="device-add"){
    if(wizd.lanOwner){if(app==="hw")gear()}
    else if(planInDrawer()||document.getElementById("foundPanel"))renderDeviceWizard();
    else if(app==="hw"&&sel&&find(sel)?.n?.type==="founddev")gear();
  }
  planRender();
}
function planAddedText(n){return`${i18n("Добавлено в план")}: ${n} (${i18n("всего")} ${addPlan.rows.length+addPlan.links.length})`}
function planDone(n,dup){
  const parts=[];
  if(n)parts.push(planAddedText(n));
  if(dup)parts.push(`${i18n("Уже в плане")}: ${dup}`);
  if(parts.length)toast(parts.join("; "));
  planRepaint();
}
function planAddManual(){
  if(addPlan.applying){toast(i18n("Идёт применение плана"));return}
  const m=wizd.manual;
  if(wizd.devMode==="template"&&!wizd.templateId){toast("Выбрать камеру-источник профиля");return}
  const rtsp=manualIsRtsp(m);
  const chN=rtspChannelsOf(m);
  if(rtsp&&chN<2&&!String(m.rtsp||"").trim()){toast(i18n("Укажите адрес RTSP"));return}
  // Несколько адресов через «;» (пробел AX1): первый — адрес камеры, остальные — потоки камеры со своим адресом
  const urls=rtsp&&chN<2&&cvSrvOk("rtspUrl")?rtspUrlsSplit(m.rtsp):[];
  if(urls.length>RTSP_URLS_MAX){toast(i18n("Ввести не больше трёх адресов RTSP через «;»"));document.getElementById("devManIp")?.focus();return}
  const gbtErr=gbtBlock(m);
  if(gbtErr){toast(i18n(gbtErr));document.getElementById("devManIp")?.focus();return}
  const fe=manualFieldErrors(m,true),feKey=["ip","ipTo","port",...GEO_KEYS].find(k=>fe[k]);
  if(feKey){manualShowAll(true);manualCheckPaint();toast(fe[feKey]);document.getElementById({ip:"devManIp",ipTo:"devManIpTo",port:"devManPort",lat:"devManLat",lon:"devManLon",azimuth:"devManAz"}[feKey])?.focus();return}
  const acfa=handOf(m,"acfa"),noAddr=modelNoAddr(m);
  if(modelInputsOn(m)&&inputsErr(m)){toast(inputsErr(m));document.getElementById("devManInputs")?.focus();return}
  // Пробел A36: у модели без адреса (виртуальная камера) адрес не просят и в строку не кладут
  if(m.type==="camera"&&!rtsp&&!noAddr&&!m.ip){toast(i18n("Укажите IP-адрес"));return}
  if(m.type==="camera"&&!rtsp&&(!m.vendor||!m.model)){toast(i18n("Заполните производителя и модель"));return}
  if(acfa&&(!m.vendor||!m.model)){toast(i18n("Заполните производителя и модель"));return}
  if(m.type!=="camera"&&!acfa&&(!m.ip||!m.vendor||!m.model)){toast(i18n("Заполните IP, производителя и модель"));return}
  // Уходит только адрес, который виден в форме: набранный раньше другой адрес в строку не попадает
  const addrNorm=!rtsp&&!manualIsGbt(m)&&!handOf(m,"eventsrc")&&!modelAddr(m);
  const r={...m,ip:rtsp||acfa||noAddr?"":addrNorm?manualNormIp(m.ip):m.ip,port:rtsp||acfa||noAddr?80:manualNormPort(m.port),rtsp:rtsp?(urls[0]||m.rtsp):"",rtspUrl:rtsp?(urls[0]||m.rtsp):"",rtspMore:urls.slice(1),channels:chN,chUrls:chN>1?{...(m.chUrls||{})}:{},kp:{...(m.kp||{})},status:"ok",...(manualIsGbt(m)?{user:"",pass:""}:{})};
  const sid=planServerId();
  if(manualIsRange(m)){planAddManualRange(m,r,sid);return}
  if(planAddrKey(r,"")!=="|:80"&&planFindByAddr(r,SERVER_DOMAIN[sid]||wizd.domain,sid)){planDone(0,1);return}
  const row=planPush("manual",r);
  if(!row)return;
  // Профиль, под которым набрали строку, остаётся за ней, что бы потом ни выбрали в окне
  row.devMode=wizd.devMode||"current";row.templateId=wizd.templateId||"";
  // Следующую камеру вводят с теми же производителем, учётными данными и архивом
  Object.assign(m,{ip:"",name:"",short:"",identifier:"",rtsp:"",chUrls:{}});
  wizd.manualShow=new Set();wizd.manualStrict=false;
  planDone(1,0);
  document.getElementById("devManIp")?.focus();
}
// Диапазон: строка плана на каждый адрес с общими полями формы; адрес, который уже в плане, консоль пропускает
function planAddManualRange(m,r,sid){
  const ips=manualRangeIps(m);
  if(!ips){toast(i18n("Ввести первый и последний IP-адрес"));document.getElementById("devManIpTo")?.focus();return}
  const did=SERVER_DOMAIN[sid]||wizd.domain;
  let n=0,dup=0;
  for(const ip of ips){
    const ri={...r,ip,identifier:"",ipMode:"one",ipTo:""};
    if(planFindByAddr(ri,did)){dup++;continue}
    const row=planPush("manual",ri);
    // Строку не взяли (нет сервера, идёт применение): planPush уже сказал почему; набранный диапазон остаётся в форме
    if(!row){if(n)planDone(n,dup);return}
    row.devMode=wizd.devMode||"current";row.templateId=wizd.templateId||"";
    n++;
  }
  // Поля очищаем, только если что-то легло в план: диапазон целиком из повторов остаётся в форме
  if(n){Object.assign(m,{ip:"",ipTo:"",name:"",short:"",identifier:""});wizd.manualShow=new Set();wizd.manualStrict=false}
  planDone(n,dup);
  document.getElementById("devManIp")?.focus();
}
function planAddCsv(){
  if(addPlan.applying){toast(i18n("Идёт применение плана"));return}
  const picked=csvPickedRows();
  if(!picked.length){toast(i18n("Отметить строки в списке"));return}
  const did=SERVER_DOMAIN[planServerId()]||wizd.domain;
  let n=0,dup=0;
  picked.forEach(r0=>{
    if(!modelNoAddr(r0)&&planFindByAddr(r0,did,planServerId())){wizd.csvSel.delete(r0.id);dup++;return}
    if(planPush("csv",r0,{src:r0})){wizd.csvSel.delete(r0.id);n++}
  });
  if(!csvPickedRows().length)wizd.csvSelOnly=false;
  planDone(n,dup);
}
// Строка таблицы «Устройства»: объект, на котором стоим, подсказывает сервер, папку и архив
function planFromLan(key){
  const n=find(lan.owner)?.n,src=lanNetRow(key);
  if(!n||!src||src.planned||src.added)return false;
  lanPrefill(n,src);
  if(addPlan.rows.some(x=>x.candidateId===src.id)){toast(i18n("Уже в плане"));return false}
  const did=lanDomainOf(n),list=planServerList(did),bound=planArchServer(src.arch);
  // Сервер — тот, на котором стоим; иначе тот, к которому привязано выбранное хранилище; иначе первый, что отвечает
  const sid=handOf(n,"server")?n.id:(bound&&list.some(s=>s.id===bound)?bound:planDefaultServer(list,n));
  return!!planPush("lan",src,{serverId:sid,domainId:did,folderId:lanIsFolder(n)?n.id:(src.group||null),src,candidateId:src.id});
}
function planFromLanOne(key){if(planFromLan(key))planDone(1,0)}
function planRemove(pid){
  if(addPlan.applying)return;
  const row=planByPid(pid);if(!row)return;
  const i=addPlan.rows.indexOf(row);
  addPlan.rows=addPlan.rows.filter(x=>x!==row);planTouch();
  planUnmark(pid);if(row.src)delete row.src.planned;
  planRepaint();
  const next=addPlan.rows[Math.min(i,addPlan.rows.length-1)];
  (next&&document.querySelector(`.plan-row[data-pid="${next.pid}"] .plan-row-main`)||document.querySelector("#planApplyBtn:not(:disabled)")||document.querySelector(".plan-tab.on")||document.getElementById("wb"))?.focus();
}
function planClear(){
  if(addPlan.applying||!addPlan.rows.length&&!addPlan.links.length)return;
  const snap=addPlan.rows.slice(),links=addPlan.links.slice();
  snap.forEach(x=>{planUnmark(x.pid);if(x.src)delete x.src.planned});
  addPlan.rows=[];addPlan.links=[];planTouch();
  toastAction("planclear",`${i18n("План очищен")}: ${snap.length+links.length}`,i18n("Вернуть"),()=>{
    if(addPlan.applying)return;
    addPlan.links=links.filter(x=>!faLinked(x.id,x.folderId)&&!folderById(x.folderId)?.items.includes(x.id)).concat(addPlan.links);
    // Пока плана не было, строку могли добавить заново или уже добавить в систему: такую не возвращаем
    const back=snap.filter(x=>!(x.src&&x.src.added)
      &&!(x.candidateId&&addPlan.rows.some(y=>y.candidateId===x.candidateId))
      &&!(x.src&&addPlan.rows.some(y=>y.src===x.src))
      &&!((x.source==="manual"||x.source==="csv")&&planFindByAddr(x.r,x.domainId,x.serverId)));
    addPlan.rows=back.concat(addPlan.rows);planTouch();
    back.forEach(x=>{if(x.src){x.src.planned=x.pid;wizd?.csvSel?.delete(x.src.id)}});
    planRemark();
    if(back.length<snap.length)toast(`${i18n("Не возвращено")}: ${snap.length-back.length}`);
    planRepaint();
  },8000);
  planRepaint();
}
function planToggle(pid){const row=planByPid(pid);if(row){row.open=!row.open;planRender()}}
function planEdit(pid,key,value){
  const row=planByPid(pid);if(!row||addPlan.applying)return;
  planSetField(row,key,value);
  if(key==="channels"||key==="model"&&isRtspVendor(row.r.vendor)&&rtspModelChannels(value)){planChannelsSync(row);return}
  if(key==="arch"||key==="record"||key==="vendor"||key==="model"){planRender();return}
  planSyncRow(row);
}
// Правка одного поля строки без перерисовки: её зовут и поле строки, и групповая правка отмеченных
function planSetField(row,key,value){
  if(key==="vendor")value=vendorNorm(value);
  const was=row.r[key];
  row.r[key]=value;
  if(key==="port")row.r.portTyped=true;
  // Другая модель — другая ветка схемы: поля модели сбрасываются, порт берёт умолчание ветки, если его не правили
  if((key==="vendor"||key==="model")&&value!==was&&planShowsAddr(row.source)&&(row.r.type||"camera")==="camera"){row.r.kp={};modelPortSync(row.r)}
  if(key==="vendor"){
    // Адрес следует за производителем, модель другого производителя теряет смысл
    if(planShowsAddr(row.source)&&(row.r.type||"camera")==="camera"){
      if(isRtspVendor(value)){row.r.ip="";row.r.port=80}
      else if(isRtspVendor(was)){row.r.rtspUrl="";row.r.rtsp=""}
      // GB/T: порт — SIP-порт 5060; уход с GB/T возвращает 80, если порт не меняли
      if(isGbtVendor(value)&&!isGbtVendor(was)&&(!+row.r.port||+row.r.port===80))row.r.port=GBT_PORT;
      else if(isGbtVendor(was)&&!isGbtVendor(value)&&+row.r.port===GBT_PORT)row.r.port=80;
    }
    if(value!==was&&catalogModels(rowKind(row.r),value).length&&!catalogModels(rowKind(row.r),value).includes(row.r.model)){
      row.r.model=catalogModels(rowKind(row.r),value)[0];
      // Модель заменена — другая ветка схемы: порт берёт её умолчание
      if(planShowsAddr(row.source)&&(row.r.type||"camera")==="camera")modelPortSync(row.r);
    }
  }
  if(key==="arch"){if(!value)row.r.record="none";row.archWas=null}
  if(key==="rtspUrl"){
    // Адреса через «;» и в строке плана: первый — адрес камеры, остальные — потоки (пробел AX1)
    const urls=rtspUrlsSplit(value);
    if(urls.length>1&&rtspChannelsOf(row.r)<2&&cvSrvOk("rtspUrl")){row.r.rtspUrl=urls[0];row.r.rtspMore=urls.slice(1,RTSP_URLS_MAX)}
    else row.r.rtspMore=[];
    row.r.rtsp=row.r.rtspUrl;
  }
  if(key==="vendor"&&!isRtspVendor(value))row.r.rtspMore=[];
  if(key==="channels"||key==="model"&&isRtspVendor(row.r.vendor)&&rtspModelChannels(value)){
    const n=key==="channels"?Math.max(1,Math.min(RTSP_CH_MAX,parseInt(value,10)||1)):rtspModelChannels(value);
    row.r.channels=n;
    if(n>1)row.r.rtspMore=[];
    if(isRtspVendor(row.r.vendor)){if(n>1)row.r.model=rtspChannelModel(n);else if(key==="channels"&&rtspModelChannels(row.r.model))row.r.model=""}
  }
  if(key==="arch")row.archSkip=null;
  if(key==="group")row.groupSkip=null;
  if(row.state==="fail")row.code=null;   // правка снимает прежнюю причину отказа
  planTouch();
}
// Поле правят на ходу: перерисовываем только то, что от него зависит, а не поле под курсором
// Число каналов меняет подпись строки, модель, подпись и подсказку адреса и итог записи.
// Консоль правит эти места на месте: перерисовка всей панели увела бы курсор из поля и съела бы нажатие на кнопку
function planChannelsSync(row){
  const el=document.querySelector(`.plan-row[data-pid="${row.pid}"]`);
  const chN=planRowChannels(row);
  if(el){
    const mo=el.querySelector('[data-pf="model"]');if(mo&&mo.value!==(row.r.model||""))mo.value=row.r.model||"";
    const ch=el.querySelector('[data-pf="channels"]');if(ch&&document.activeElement!==ch&&ch.value!==String(row.r.channels||1))ch.value=row.r.channels||1;
    const url=el.querySelector('[data-pf="rtspUrl"]');
    if(url){
      url.placeholder=chN>1?"rtsp://адрес:554/ch{канал}":"rtsp://адрес:554/поток";
      const lb=url.closest(".dev-field")?.querySelector("label");
      if(lb)lb.textContent=chN>1?i18n("Шаблон адреса RTSP"):"RTSP";
    }
  }
  const sum=document.querySelector("[data-plan-rec-sum]");
  if(sum)sum.outerHTML=planRecSumHtml(addPlan.rows)||`<div class="plan-rec-sum" data-plan-rec-sum hidden></div>`;
  planSyncRow(row);
}
function planInputsBad(row){return row.source==="manual"&&modelInputsOn(row.r)&&!!inputsErr(row.r)}
function planSyncRow(row){
  const el=document.querySelector(`.plan-row[data-pid="${row.pid}"]`);
  if(el){
    const fi=el.querySelector('[data-pf="inputs"]');
    if(fi){const b=planInputsBad(row);fi.classList.toggle("dev-bad",b);fi.setAttribute("aria-invalid",String(b))}
    const hd=el.querySelector(".plan-row-hd");if(hd)hd.innerHTML=planRowHeadHtml(row);
    const is=el.querySelector(".plan-issues");if(is)is.innerHTML=planIssuesHtml(row);
  }
  if(planInDrawer())renderDeviceWizardFooter();
}
let planIdTaken=function(id){
  return identifierTaken({devices:devicePool},id)||configuredDevices().some(n=>deviceIdentifierValue(n)===id);
};
function planIdTakenSet(f){return planIdTaken=f}
// Камеры лежат в devicePool: адрес, набранный руками или из файла, сверяем и с ними. В другом домене тот же адрес — другая сеть
function planAddrInPool(row){
  if(row.source==="found"||row.source==="lan"||planNoAddr(row))return false;
  const r=row.r;
  const own=modelAddr(r)?row.serverId:null;
  return devicePool.some(n=>n.ip===r.ip&&+(n.port||80)===+(r.port||80)&&nodeDomainId(n)===row.domainId&&(!own||path(n.id).some(x=>x.id===own)));
}
function planConnError(row){
  const r=row.r;
  if(row.source==="found"||row.source==="lan"){
    if(!r.ip)return"Укажите IP-адрес";
    if(!r.port)return"Укажите порт";
    if(r.status==="bad"||!r.vendor||!r.model)return"Указать производителя и модель";
    return"";
  }
  if((r.type||"camera")==="camera"&&(r.rtspUrl||r.rtsp))return"";
  // Регистратор без шаблона проходит: адрес каждого канала указывают в полях каналов или позже, в карточке камеры
  if(planRowChannels(row)>1&&isRtspVendor(r.vendor))return"";
  if((r.type||"camera")==="camera"&&isRtspVendor(r.vendor))return"Укажите адрес RTSP";
  // GB/T28181: строка адреса и SIP-сервер — те же проверки, что в форме «По адресу»; модель — как у всех
  if((r.type||"camera")==="camera"&&isGbtVendor(r.vendor)){
    const issue=gbtIssue(r.ip,r.port,row.serverId,row.state==="fail"?null:row.pid);if(issue)return issue;
    if(!r.model)return"Указать производителя и модель";
    return"";
  }
  // Из прототипа 90 (объединён с 89): у ACFA адреса нет; адрес и порт строки из формы — те же проверки, что в самой форме
  if(r.type==="acfa"&&row.source==="manual")return r.vendor&&r.model?"":"Указать производителя и модель";
  if(planNoAddr(row))return r.vendor&&r.model?"":"Указать производителя и модель";
  if(!r.ip)return"Укажите IP-адрес";
  if(row.source==="manual"){const fe=manualFieldErrors({...r,ipMode:"one"},true);const e=fe.ip||fe.port;if(e)return e}
  if(!r.vendor||!r.model)return"Указать производителя и модель";
  return"";
}
// ── Адреса RTSP потоков (пробел AX1, профиль vms.stream/1 1.3) ──
// В Axxon One поле адреса RTSP принимает до трёх адресов через «;»: основной поток и дополнительные. Консоль делит строку:
// первый адрес — rtspUrl камеры, остальные — rtspUrl потоков камеры. Сервер потоки по адресам сам не создаёт: консоль после
// добавления камеры правит её второй поток (если он есть и адреса у него нет) и создаёт недостающие (POST /units)
const RTSP_URLS_MAX=3;
function rtspUrlsSplit(v){return String(v||"").split(";").map(x=>x.trim()).filter(Boolean)}
function rtspUrlsHintHtml(v){
  const n=rtspUrlsSplit(v).length;
  if(n>RTSP_URLS_MAX)return`<span class="rtsp-urls-bad">${i18n("Адресов")}: ${n}. ${i18n("Ввести не больше трёх адресов RTSP через «;»")}.</span>`;
  if(n>1)return`${i18n("Консоль добавит камеру с потоками")}: ${n}. ${i18n("Первый адрес — основной поток.")}`;
  return i18n("Для дополнительных потоков ввести их адреса через «;», всего до трёх адресов.");
}
function planRtspStreams(rows,done){
  const jobs=[];
  done.forEach(d=>{
    const more=rows[d.index]?.r?.rtspMore||[],u=d.units.find(x=>hasStreams(x.kind));
    if(!more.length||!u)return;
    const have=find(u.uid)?.n?.streams||[];
    jobs.push(more.reduce((p,url,k)=>p.then(()=>{
      const s=have[k+1];
      if(s?.uid&&!s.rtspUrl)return API.patch(`/units/${s.uid}`,{properties:{rtspUrl:url}},hwVer.get(s.uid)).then(x=>{if(x?.version!=null)hwVer.set(s.uid,x.version)});
      return unitsCreate([{kind:kindToCreate("stream",u.kind),parentId:u.uid,name:`${i18n("Поток")} ${k+2}`,properties:{rtspUrl:url}}]);
    }),Promise.resolve()).then(()=>hwStreamsRead(u.uid)));
  });
  if(!jobs.length)return;
  Promise.all(jobs).then(()=>{mainSeen.html=null;paint()}).catch(e=>toast(`${i18n("Консоль не добавила потоки RTSP")}: ${problemText(e)}`));
}
// Камера ли строка: у регистратора из файла архива нет
function planIsRtsp(r){return!!(r.rtspUrl||r.rtsp)||((r.type||"camera")==="camera"&&isRtspVendor(r.vendor))}
// Сколько каналов у строки плана: у строки формы — поле «Каналы», у строки файла — модель N_channel_device
function planRowChannels(row){return row.source==="csv"?(inferCsvDeviceKind(row.r).channels||1):rtspChannelsOf(row.r)}
// Геопозиция есть у камеры и регистратора; у ACFA, источника событий и устройства с хранилищем её нет
function planHasGeo(row){return(row.r.type||"camera")==="camera"&&geoKindOk(row.r.type)}
function planIsCam(row){return(row.r.type||"camera")==="camera"&&!(row.source==="csv"&&handOf(inferCsvDeviceKind(row.r),"ipsrv"))}
// Сервер, который уйдёт в запросе: у источника событий — выбранный в форме (или «выберет система»), у СКУД — как у камеры (пробел A37)
function planRowServer(row){
  const r=row.r;
  if(row.source==="manual"&&handOf(r,"acfa")&&!acfaServerOn())return null;   // у системы без serverId у объекта СКУД сервера нет
  if(row.source==="manual"&&handOf(r,"eventsrc"))return r.server||null;
  return row.serverId;
}
// Что мешает строке (err: она не применится) и что с ней будет, если применить (warn)
function planRowIssues(row){
  const r=row.r,out=[],err=t=>out.push({err:true,text:i18n(t)}),warn=t=>out.push({err:false,text:i18n(t)});
  const conn=planConnError(row);if(conn)err(conn);
  // Производитель решает, какой драйвер возьмёт устройство: не из списка — поправить здесь же, в строке
  const typed=planIsCam(row)&&!planIsRtsp(r);
  const keys=catalogVendors(rowKind(r)).length;
  if(!conn&&typed&&keys&&!catalogHas(rowKind(r),r.vendor))err("Этого производителя нет в списке драйверов. Выбрать производителя из списка");
  const sid=planRowServer(row);
  if(sid){const s=find(sid)?.n;if(!s)err("Сервер не найден");else if(s.online===false)err("Сервер не отвечает")}
  else if(handOf(r,"acfa")&&acfaServerOn())err("Выбрать сервер, на котором работает модуль СКУД")   // Пробел A37: сервер объекта СКУД обязателен
  // Число входов вне границ схемы: без него строка создала бы камеру, а не IP-сервер с входами
  if(planInputsBad(row))out.push({err:true,text:inputsErr(r)});
  if(planHasGeo(row)){const g=geoRowErr(r);if(g)err(g)}
  if(planIsCam(row)&&recShowsSched(r)&&!schOk(r.recordScheduleId))err("Выбрать расписание записи");
  const id=isAutoIdentifier(r.identifier)?"":String(r.identifier).trim();
  if(id){
    if(addPlan.rows.some(x=>x!==row&&!isAutoIdentifier(x.r.identifier)&&String(x.r.identifier).trim()===id))err(`ID «${id}» ${i18n("указан в плане несколько раз")}`);
    else if(planIdTaken(id))err(`ID «${id}» ${i18n("уже используется")}`);
  }
  if(r.ip&&!planNoAddr(row)){
    if(addressDeviceDuplicate(r,row.serverId)||planAddrInPool(row))err("Устройство с таким адресом уже есть");
    const k=planAddrKey(r,row.domainId,row.serverId),me=addPlan.rows.indexOf(row);
    if(addPlan.rows.some((x,i)=>i<me&&planAddrKey(x.r,x.domainId,x.serverId)===k))err("Этот адрес уже есть в плане выше");
  }
  const fid=r.group||row.folderId;
  if(fid&&folderDomain(fid)!==row.domainId)err("Папка в другом домене");
  if(!out.some(x=>x.err)){
    if(missingDeviceCredentials(r)){
      const noUser=!r.user||r.user==="Авто",noPass=!r.pass;
      warn(`${i18n(noUser&&noPass?"Нет логина и пароля":noPass?"Нет пароля":"Нет логина")} — ${i18n("добавится выключенным")}`);
    }
    if(typed&&keys&&catalogModels(rowKind(r),r.vendor).length&&!catalogModels(rowKind(r),r.vendor).includes(r.model))warn("Модели нет в справочнике. Проверить, что драйвер поддерживает эту модель");
    if(planIsCam(row)&&!r.arch)warn("Без архива. Запись не будет работать");
    if(row.archSkip)warn(`${i18n("Архив")} «${row.archSkip}» ${i18n("недоступен серверу этой строки.")} ${i18n(r.arch?"Строка оставила прежний архив":"Архив строки не задан")}`);
    if(row.groupSkip)warn(`${i18n("Папка")} «${row.groupSkip}» ${i18n("находится в другом домене. Строка оставила прежнюю папку")}`);
    if(row.archWas)warn(`${i18n("Архив")} «${row.archWas}» ${i18n("недоступен выбранному серверу")} — ${r.arch?i18n("выбран другой"):i18n("архив не задан")}`);
  }
  return out;
}
function planFailIssue(row){
  return row.state==="fail"&&row.code?{err:true,text:problemText(row.code)+(row.field?` (${row.field})`:"")}:null;
}
function planOkRows(){return addPlan.rows.filter(x=>x.state==="plan"&&!planRowIssues(x).some(i=>i.err))}
function planFailRows(){return addPlan.rows.filter(x=>x.state==="fail")}
// Узел для POST /devices строится в момент применения: правки в плане учтены, номера «Авто» у строк файла — по порядку
function planNode(row,ctx){
  const r=row.r,s={id:row.serverId,type:"server",devices:devicePool};
  const off=missingDeviceCredentials(r);
  if(row.source==="manual")return manualNode(r,s,off,{devMode:row.devMode||"current",templateId:row.templateId||""});
  if(row.source==="csv"){
    let r1=r;
    if(isAutoIdentifier(r.identifier)){
      while(ctx.used.has(String(ctx.next)))ctx.next++;
      r1={...r,identifier:String(ctx.next)};
    }
    return csvDeviceNode(r1,s,off,row.devMode||"current");
  }
  return deviceNodeFromData(r,s,{configMode:row.devMode||"current",disabled:off});
}
function planPlural(n,forms){return i18n(plural(n,forms))}
// Повтор неудачных — то же, что применение: то же предупреждение, то же окно
function planApply(retry){
  if(addPlan.applying)return;
  retry=retry===true;
  const pool=retry?planFailRows():addPlan.rows.filter(x=>x.state==="plan");
  const rows=pool.filter(x=>!planRowIssues(x).some(i=>i.err));
  const bad=pool.filter(x=>planRowIssues(x).some(i=>i.err));
  const go=()=>{if(!retry&&addPlan.links.length)planLinksApply().catch(e=>toast(problemText(e)));planSend(rows,retry)};
  if(!rows.length){if(retry)toast(i18n("Исправьте ошибки в строках"));else go();return}
  // Модель с общим драйвером (F26): окно открывается и из-за неё, и называет число таких строк
  const generic=rows.filter(x=>modelWarnText(x.r)).length;
  const warned=rows.filter(x=>planRowIssues(x).some(i=>!i.err)||modelWarnText(x.r));
  if(!warned.length&&!bad.length){go();return}
  const per=new Map();rows.forEach(x=>{const k=planRowServer(x)||"";per.set(k,(per.get(k)||0)+1)});
  const where=[...per].map(([sid,k])=>`${sid?locName(find(sid)?.n||{name:"—"}):i18n("сервер выберет система")} — ${k}`).join(", ");
  const off=rows.filter(x=>missingDeviceCredentials(x.r)).length,noArch=rows.filter(x=>planIsCam(x)&&!x.r.arch).length;
  // Строки с ошибками остаются в плане: окно называет, сколько их и по какой причине
  const why=new Map();bad.forEach(x=>planRowIssues(x).filter(i=>i.err).slice(0,1).forEach(i=>{const t=i.text.replace(/\s*«[^»]*»/g,"");why.set(t,(why.get(t)||0)+1)}));   // «ID «cam_1» уже используется» → вид ошибки без ID
  const skip=bad.length?` ${escHtml(i18n("Консоль пропустит строки с ошибками"))}: ${bad.length}. ${escHtml(i18n("Они останутся в плане."))}${[...why].map(([t,k])=>`<br>• ${escHtml(t)} — ${k}`).join("")}`:"";
  const msg=escHtml(`${i18n("Консоль добавит")} ${rows.length} ${planPlural(rows.length,"устройство|устройства|устройств")}: ${where}.`
    +(off?` ${i18n("Нет логина или пароля. Консоль добавит устройства выключенными")}: ${off}.`:"")+(noArch?` ${i18n("Без архива, запись не будет работать")}: ${noArch}.`:"")+(generic?` ${i18n("Устройства с общим драйвером")}: ${generic}. ${i18n("Сервер добавит их, только если они отвечают.")}`:""))+skip;
  askConfirm("Применить план",msg,"",`${i18n("Добавить")} ${rows.length}`,go,{html:true});
}
function planRetry(){planApply(true)}
function planSend(rows,retry){
  if(addPlan.applying||!rows.length)return;
  addPlan.bulk=null;addPlan.bulkClosing=false;   // во время применения групповую правку не открывают
  const sig=rows.map(x=>x.pid).join();
  // Повтор после обрыва связи идёт с тем же ключом: если запрос дошёл, второй раз ничего не создастся
  if(!addPlan.key||addPlan.keySig!==sig){addPlan.key=opKey();addPlan.keySig=sig}
  const key=addPlan.key;
  const ctx={next:+nextDeviceIdentifier({devices:devicePool})||1,used:new Set(rows.filter(x=>!isAutoIdentifier(x.r.identifier)).map(x=>String(x.r.identifier).trim()))};
  const items=rows.map(row=>{
    const node=planNode(row,ctx);
    if(isAutoIdentifier(row.r.identifier))ctx.next++;   // номер получит каждая строка с «Авто»: дальше строки файла считают от него
    const fid=row.r.group||row.folderId||null;
    return{node,domainId:row.domainId,parentId:row.parentId||null,folderId:row.source==="manual"&&node.type!=="camera"&&planRowChannels(row)<2?null:fid,candidateId:row.candidateId};
  });
  addPlan.applying=true;addPlan.added=[];addPlan.addedRules=[];
  planRender();
  devicesCreate(items,key).then(res=>{
    addPlan.applying=false;planTouch();
    const got=[];
    res.done.forEach(d=>{
      const row=rows[d.index],dev=d.devices[0];
      got.push({id:dev.id,name:dev.name||row.r.name||row.r.ip,ip:row.r.ip||row.r.rtspUrl||""});
      planMarkAdded(row,dev);
      open.add(row.serverId);
    });
    res.failed.forEach(f=>{const row=rows[f.index];if(row){row.state="fail";row.code=f.code;row.field=f.field||null}});
    const gone=new Set(res.done.map(d=>rows[d.index]));
    addPlan.rows=addPlan.rows.filter(x=>!gone.has(x));
    addPlan.added=got;
    // Правила записи по движению новых камер создал сервер (контракт 0.50.0, флаг autoRules=true): строка ответа их называет.
    // Без возможности autoRules (0.57.0) правило создаёт консоль после добавления (planRecRulesCreate)
    addPlan.addedRules=res.done.flatMap(d=>d.rules||[]).filter(x=>x.change==="created");
    if(!autoRulesOn())planRecRulesCreate(rows,res.done);
    planRtspStreams(rows,res.done);
    addPlan.last={done:(retry&&addPlan.last?addPlan.last.done:0)+res.done.length};
    treeMatchCache.clear();searchMatchCache.clear();
    toast(res.failed.length?`${i18n("Добавлено")} ${res.done.length} · ${i18n("не добавлено")} ${res.failed.length}`:`${i18n("Добавлено устройств")}: ${res.done.length}`);
    paint();planRepaint();
    if(rows.some(r=>(r.r?.type||"camera")==="camera"&&isGbtVendor(r.r?.vendor)))gbtPeersLoad();
  }).catch(e=>{
    addPlan.applying=false;
    // Ответ был — сервер отказал всему запросу: ключ больше не нужен, а причина видна на каждой строке.
    // Ответа не было (связь оборвалась): план не меняется, ключ остаётся — повтор безопасен
    if(e&&(e.status||e.problem)){
      planTouch();
      rows.forEach(row=>{row.state="fail";row.code=e.problem?.code||e.code||"UPSTREAM_UNAVAILABLE";row.field=e.problem?.field||null});
    }
    toast(problemText(e));
    planRepaint();
  });
}
// Исходная строка списка становится «добавлено», как после обычного добавления
function planMarkAdded(row,dev){
  const mark=x=>{x.added=true;x.addedId=dev.id;x.identifier=dev.identifier||x.identifier;delete x.planned};
  [wizd?.devResults,wizd?.csvRows,lan.net,...Object.values(found)].forEach(l=>(l||[]).forEach(x=>{if(x.planned===row.pid)mark(x)}));
  if(row.src&&row.src.planned===row.pid)mark(row.src);
  lan.net=lan.net.filter(x=>!(x.added&&x.addedId===dev.id));
}
function planGoAdded(id){goAddedDevice(id)}
function planDismissAdded(){addPlan.added=[];addPlan.addedRules=[];if(!planFailRows().length)addPlan.last=null;planRender()}
function planIssuesHtml(row){
  const f=planFailIssue(row);
  return[...(f?[f]:[]),...planRowIssues(row)].map(i=>`<div class="${i.err?"plan-err":"plan-warn"}">${escHtml(i.text)}</div>`).join("");
}
function planIssueHtml(row){
  const f=planFailIssue(row),first=f||planRowIssues(row)[0];
  if(addPlan.applying)return`<span class="plan-busy">${i18n("идёт…")}</span>`;
  if(!first)return`<span class="plan-ok">${i18n("Готово к добавлению")}</span>`;
  return`<span class="${first.err?"plan-err":"plan-warn"}">${escHtml(first.text)}</span>`;
}
// Название — имя или, пока имени нет, адрес; адрес не повторяется в подписи
function planRowTitle(row){
  const r=row.r,named=r.name&&!isDefaultDeviceName(r.name);
  const noAddr=planNoAddr(row),addr=r.ip&&!noAddr?`${r.ip}${r.port&&+r.port!==80?":"+r.port:""}`:"";
  const chN=planRowChannels(row);
  const model=[r.vendor,r.model].filter(Boolean).join(" ")+(chN>1?` · ${chN} ${i18n(plural(chN,"канал|канала|каналов"))}`:"");
  const more=r.rtspMore?.length?`${i18n("потоки")}: ${r.rtspMore.join(", ")}`:"";
  // Пробел A36: без имени и без адреса строку называет модель
  if(noAddr&&!named)return{title:model||"—",sub:more};
  return{title:named?r.name:(addr||r.rtspUrl||r.rtsp||"—"),sub:[...(named?[addr]:[]),model,more].filter(Boolean).join(" · ")};
}
function planRowHeadHtml(row){
  const f=planFailIssue(row),iss=planRowIssues(row),lock=addPlan.applying;
  const bad=f||iss.find(i=>i.err),warn=!bad&&iss.length;
  const {title,sub}=planRowTitle(row);
  const ic=lock?`<span class="dev-spin" aria-hidden="true"></span>`:bad?`<span class="plan-ic plan-err">${lu("triangle-alert")}</span>`:warn?`<span class="plan-ic plan-warn">${lu("triangle-alert")}</span>`:`<span class="plan-ic plan-ok">${lu("circle-check")}</span>`;
  const chk=addPlan.rows.length<2?"":`<input type="checkbox" class="plan-chk" data-fk="plan-chk-${row.pid}" aria-label="${escHtml(i18n("Отметить")+" "+title)}" ${addPlan.sel.has(row.pid)?"checked":""} ${lock?"disabled":""} ${onEv("change",["planPick",row.pid,onEv.checked])}>`;
  return`${chk}${ic}<button type="button" class="plan-row-main" data-fk="plan-main-${row.pid}" aria-expanded="${!!row.open}" ${onEv("click",["planToggle",row.pid])}><b>${escHtml(title)}</b>${sub?`<span class="sub">${escHtml(sub)}</span>`:""}<span class="plan-iss">${planIssueHtml(row)}</span></button>
    <button type="button" class="plan-x" data-fk="plan-x-${row.pid}" data-tip="${lock?i18n("Идёт применение плана"):i18n("Убрать")}" aria-label="${i18n("Убрать")}" ${lock?"disabled":""} ${onEv("click",["planRemove",row.pid])}>${lu("x",14)}</button>`;
}
function planRowHtml(row){
  const r=row.r,lock=addPlan.applying,dis=lock?"disabled":"";
  const rtsp=planIsRtsp(r),chN=planRowChannels(row);
  const who=planRowTitle(row).title,al=l=>escHtml(`${i18n(l)} · ${who}`);   // подпись поля называет и строку: полей «Название» в плане много
  const inp=(k,label,val,ph,bad)=>`<div class="dev-field"><label>${i18n(label)}</label><input class="dev-inline-input${bad?" dev-bad":""}" data-pf="${k}" aria-label="${al(label)}"${bad?' aria-invalid="true"':""} value="${escHtml(val??"")}" placeholder="${escHtml(ph||"")}" ${dis} ${onEv("input",["planEdit",row.pid,k,onEv.value])}></div>`;
  let body="";
  if(row.open){
    body=`<div class="plan-edit"><div class="plan-issues">${planIssuesHtml(row)}</div>
      ${row.source==="manual"&&handOf(r,"eventsrc")?`<div class="dev-field"><label>${i18n("Название")}</label><input class="dev-inline-input" aria-label="${al("Название")}" disabled placeholder="${escHtml(i18n("Авто"))}" data-tip="${escHtml(i18n(EVENTSRC_NAME_HINT))}"><p class="dev-id-note">${i18n(EVENTSRC_NAME_HINT)}</p></div>`:inp("name","Название",isDefaultDeviceName(r.name)?"":r.name,i18n("По умолчанию"))}
      <div class="plan-two"><div class="dev-field"><label>${i18n("Производитель")}</label>${comboVendorHtml(r.vendor,["planEdit",row.pid,"vendor"],{lock,pf:"vendor",aria:al("Производитель"),kind:rowKind(r)})}</div>
      <div class="dev-field"><label>${i18n("Модель")}</label><div class="inline-field">${comboModelHtml(r.vendor,r.model,["planEdit",row.pid,"model"],{lock,pf:"model",aria:al("Модель"),kind:rowKind(r)})}${modelWarnHtml(r)}</div></div></div>
      ${row.source==="manual"&&(rtsp||modelChannelsOn(r))?inp("channels","Каналы",r.channels||1,"1"):""}
      ${row.source==="manual"&&modelInputsOn(r)?inp("inputs","Число входов",inputsRaw(r),"4",planInputsBad(row)):""}
      ${planShowsAddr(row.source)?`${rtsp?inp("rtspUrl",chN>1?"Шаблон адреса RTSP":"RTSP",r.rtspUrl||r.rtsp,chN>1?"rtsp://адрес:554/ch{канал}":"rtsp://адрес:554/поток"):""}${planNoAddr(row)?"":!rtsp||r.ip?(()=>{const ma=modelAddr(r);return`<div class="plan-two">${inp("ip",ma?textOf(ma["x-label"]):"IP-адрес",r.ip,ma?.examples[0])}${modelHidden(r,"port")?"":inp("port","Порт",r.port)}</div>`})():""}`:""}
      ${(()=>{const bad=planIdBad(row);return`<div class="dev-field"><label class="${bad?"dev-id-bad-lb":""}">${i18n("ID")}</label><input class="dev-inline-input${bad?" dev-id-bad":""}" data-pf="identifier" aria-label="${al("ID")}" aria-invalid="${bad?"true":"false"}" value="${escHtml(isAutoIdentifier(r.identifier)?"":r.identifier??"")}" placeholder="${escHtml(i18n("Авто"))}" ${devIdAttrs()} ${dis} ${onEv("input",["planIdInput",row.pid,onEv.el])}><p class="dev-id-note" aria-live="polite"></p></div>`})()}
      <div class="plan-two">${modelHidden(r,"login")?"":inp("user","Имя пользователя",r.user,i18n("Авто"))}
      ${modelHidden(r,"password")?"":`<div class="dev-field"><label>${i18n("Пароль")}</label>${devPassFieldHtml(r.pass||"",lock,`planEdit('${row.pid}','pass',this.value)`,`${i18n("Пароль")} · ${who}`,"pass")}</div>`}</div>
      ${planHasProfile(row)?`<div class="dev-field"><label>${i18n("Профиль при добавлении")}</label><select class="dev-inline-select" data-pf="devMode" aria-label="${al("Профиль при добавлении")}" ${dis} ${onEv("change",["planSetMode",row.pid,onEv.value])}>${deviceAddModes().filter(m=>m.id!=="template"||row.devMode==="template").map(m=>`<option value="${m.id}" ${m.id===(row.devMode||"current")?"selected":""}>${escHtml(i18n(m.label))}</option>`).join("")}</select></div>`:""}
      ${planHasStreams(row)?`<div class="plan-send">${streamsSwHtml(r.streamsMode==="console",["planSendToggle",row.pid],{key:`p${row.pid}`,lock,aria:al("Отправлять настройки устройству")})}${streamsHintHtml(r.streamsMode==="console")}</div>`:""}
      ${planIsCam(row)?`<div class="dev-field"><label>${i18n("Архив")}</label>${comboArchHtml(r.arch,["planEdit",row.pid,"arch"],{ctx:{sid:row.serverId,did:row.domainId},lock,pf:"arch",aria:al("Архив")})}</div>
      ${r.arch?`<div class="dev-field"><label>${i18n("Режим записи")}</label><select class="dev-inline-select" data-pf="record" aria-label="${al("Режим записи")}" ${dis} ${onEv("change",["planEdit",row.pid,"record",onEv.value])}>${foundRecordOptions(r)}</select></div>
      ${recShowsSched(r)?`<div class="dev-field"><label>${i18n("Расписание")}</label>${recSchedFieldHtml(r.recordScheduleId,["planEdit",row.pid,"recordScheduleId"],{lock,pf:"recordScheduleId",aria:al("Расписание")})}</div>`:""}`:""}
      <div class="dev-field"><label>${i18n("Папка")}</label>${comboGroupHtml(r.group,["planEdit",row.pid,"group"],{lock,pf:"group",aria:al("Папка"),defFolder:row.folderId,ctx:{did:row.domainId}})}</div>`:""}
      ${planHasGeo(row)?`<div class="plan-three">${GEO_KEYS.map(k=>`<div class="dev-field"><label>${i18n(GEO_LABEL[k])}</label>${geoInputHtml(k,r[k],["planEdit",row.pid,k],{lock,pf:k,aria:al(GEO_LABEL[k])})}</div>`).join("")}</div>`:""}
    </div>`;
  }
  return`<div class="plan-row ${row.state==="fail"?"fail":""} ${row.open?"open":""} ${addPlan.sel.has(row.pid)?"picked":""} ${addPlan.hit?.has(row.pid)?"plan-hit":""}" data-pid="${row.pid}"><div class="plan-row-hd">${planRowHeadHtml(row)}</div>${body}</div>`;
}
function planWarnText(){
  const badN=addPlan.rows.filter(x=>x.state==="plan").length-planOkRows().length;
  return badN>0?`${badN} ${planPlural(badN,"строка с ошибкой останется в плане|строки с ошибками останутся в плане|строк с ошибками останутся в плане")}`:"";
}
function planFootHtml(){
  if(addPlan.added.length&&!addPlan.rows.length&&!addPlan.links.length&&!planFailRows().length)return`<button type="button" class="btn pri" ${onEv("click",["closeWizard"])}>${i18n("Готово")}</button>`;
  const ok=planOkRows().length+addPlan.links.length;
  const failN=planFailRows().length,busy=addPlan.applying;
  const why=busy?i18n("Идёт применение плана"):!addPlan.rows.length&&!addPlan.links.length?i18n("План пуст"):!ok?i18n("В плане нет новых устройств. Исправить ошибки в строках."):"";
  return`${failN?`<button type="button" class="btn" id="planRetryBtn" ${busy?`data-loading aria-busy="true" aria-disabled="true" data-tip="${i18n("Идёт применение плана")}"`:""} ${onEv("click",["planRetry"])}>${i18n("Повторить неудачные")} (${failN})</button>`:""}
    <button type="button" class="btn pri" id="planApplyBtn" data-fk="plan-apply" ${busy?`data-loading aria-busy="true" aria-disabled="true"`:ok?"":"disabled"} ${why?`data-tip="${escHtml(why)}"`:""} ${onEv("click",["planApply"])}>${i18n("Добавить")} ${ok} ${planPlural(ok,"устройство|устройства|устройств")}</button>`;
}
function planPanelHtml(){
  const rows=addPlan.rows;
  const added=addPlan.added.length?`<div class="plan-added"><div class="plan-sec"><b>${i18n("Добавлено")} (${addPlan.added.length})</b><button type="button" class="lk" ${onEv("click",["planDismissAdded"])}>${i18n("Скрыть")}</button></div>${addPlan.added.map(a=>`<div class="plan-added-row"><span data-tip="${escHtml(a.name)} · ${escHtml(a.ip)}">${escHtml(a.name)}${a.ip?` · ${escHtml(a.ip)}`:""}</span><button type="button" class="lk lk-act" ${onEv("click",["planGoAdded",`${a.id}`])}>${i18n("Перейти")}</button></div>`).join("")}${(addPlan.addedRules||[]).map(x=>`<div class="plan-added-rule" data-plan-added-rule="${escHtml(x.id)}"><span data-tip="${escHtml(x.name)}">${bridgeT("Сервер создал правило: «{имя}»",{имя:escHtml(x.name)})}</span><button type="button" class="lk lk-act" ${onEv("click",["closeWizard"],["ruleGoRule",`${x.id}`])}>${i18n("Открыть")}</button></div>`).join("")}</div>`:"";
  const failN=planFailRows().length;
  const sum=addPlan.last&&failN?`<div class="plan-sum">${i18n("Добавлено")} ${addPlan.last.done} · ${i18n("не добавлено")} ${failN}</div>`:"";
  let list="";
  const groups=new Map();rows.forEach(x=>{const k=planRowServer(x)||"";(groups.get(k)||groups.set(k,[]).get(k)).push(x)});
  if(!rows.length&&!addPlan.links.length)list=`<div class="plan-empty">${i18n("План пуст. На шаге «Что добавить» отметить устройства и нажать «В план». Пока вы не примените план, в системе ничего не изменится.")}</div>`;
  else list=planLinksHtml()+[...groups].map(([sid,part])=>`<div class="plan-grp">${sid?escHtml(locName(find(sid)?.n||{name:"—"})):i18n("Сервер выберет система")} · ${part.length}</div>`+part.map(planRowHtml).join("")).join("");
  return`<div class="plan-hd"><b>${i18n("План")} · ${rows.length+addPlan.links.length}</b>${rows.length||addPlan.links.length?`<button type="button" class="lk" ${addPlan.applying?`data-loading aria-busy="true" aria-disabled="true" data-tip="${i18n("Идёт применение плана")}"`:""} ${onEv("click",["planClear"])}>${i18n("Очистить план")}</button>`:""}</div>
    ${planRecSumHtml(rows)}${planBulkBarHtml()}<div class="plan-rows">${added}${sum}${list}</div>`;
}
// Итог записи по плану — строкой, без отдельного шага: сколько детекторов движения и правил записи создаст консоль
// После добавления (система без autoRules, контракт 0.57.0): одно правило «движение — запись» на камеры плана в режиме «По движению».
// Событие правила — на камерах, поэтому правило не ждёт, пока сервер создаст детекторы
function planRecRulesCreate(rows,done){
  // У RTSP-регистратора правило получают камеры каналов. Другие IP-серверы берут правило сами, как раньше
  const cams=done.filter(d=>{const r=rows[d.index]?.r;return r&&(r.type||"camera")==="camera"&&r.arch&&r.record==="motion"}).flatMap(d=>{
    const top=d.devices[0];
    if(planRowChannels(rows[d.index])<2)return[top];
    const n=top&&find(top.id)?.n;
    return handOf(n,"ipsrv")?(n.devices||[]).filter(handCam):[top];
  })
    .filter(d=>{const n=d&&find(d.id)?.n;return d&&!(n&&camRecMotionRules(n).length)});   // папку или сервер камеры уже пишет правило — второе не нужно
  if(!cams.length||!camRecRuleOk())return;
  const name=cams.length===1?`${cams[0].name||cams[0].id} — ${i18n("запись по движению")}`:`${i18n("Запись по движению")}: ${cams.length} ${i18n(plural(cams.length,"камера|камеры|камер"))}`;
  camRecRuleCreate(cams.map(d=>d.id),name).then(x=>toastAction("planrecrule",`${i18n("Консоль создала правило")}: «${x.name}»`,i18n("Открыть"),()=>ruleGoRule(x.id),12000)).catch(e=>toast(problemText(e)));
}
function planRecSumHtml(rows){
  const mot=rows.filter(x=>(x.r.type||"camera")==="camera"&&x.r.arch&&x.r.record==="motion").reduce((t,x)=>t+planRowChannels(x),0);
  if(!mot)return"";
  return`<div class="plan-rec-sum" data-plan-rec-sum><div>${escHtml(`${i18n("Камер в режиме «По движению»:")} ${mot}. ${i18n(camRecRuleOk()&&!autoRulesOn()?"Консоль создаст им детекторы движения на сервере и правило записи по движению.":camRecRuleOk()?"Консоль создаст им детекторы движения на сервере, а сервер — правило записи по движению каждой камере.":"Консоль создаст им детекторы движения на сервере. Создать правило записи в «Автоматизации», иначе запись не начнётся.")}`)}</div></div>`;
}
// Панель плана — только в ящике: панель «Найденных» в дереве остаётся одна. Ящик открыт — значит, он и есть wizd
function planInDrawer(){return!!document.getElementById("wiz")?.classList.contains("open")&&wizd?.mode==="device-add"}
function planRender(){
  planHeadSync();planSelPrune();
  if(!planInDrawer())return;
  renderDeviceWizardFooter();
  const el=document.getElementById("planPanel");if(!el)return;
  // Фокус и прокрутка переживают перерисовку: человек мог стоять на строке, кнопке или поле
  const a=document.activeElement&&el.contains(document.activeElement)?document.activeElement:null;
  const was=a?{pid:a.closest(".plan-row")?.dataset.pid,cls:a.className&&String(a.className).split(" ").find(c=>c==="plan-row-main"||c==="plan-x"),id:a.id,pf:a.dataset?.pf}:null;
  const sc=el.querySelector(".plan-rows"),top=sc?sc.scrollTop:0;
  el.innerHTML=planPanelHtml();
  const n=el.querySelector(".plan-rows");if(n)n.scrollTop=top;
  if(was){
    const row=was.pid?el.querySelector(`.plan-row[data-pid="${was.pid}"]`):null;
    (was.id?document.getElementById(was.id):row&&(was.pf?row.querySelector(`[data-pf="${was.pf}"]`):was.cls?row.querySelector("."+was.cls):null))?.focus();
  }
}
// ── Групповые настройки строк плана (из прототипа 87) ─────────────────────────────
// Логин и пароль, архив, режим записи, папку часто задают сразу многим камерам. Администратор отмечает строки плана
// и задаёт значения один раз. Пустое поле — «не менять». Строки из сети, по адресу и из файла правятся одинаково:
// к этому шагу все они уже строки плана. Контракт не нужен: значения уходят тем же запросом, что и правка строки
const PB_EMPTY={user:"",pass:"",vendor:"",model:"",name:"",arch:"",record:"",sched:"",group:"",ip:"",server:"",id:"",lat:"",lon:"",azimuth:""};
addPlan.sel=new Set();addPlan.bulk=null;addPlan.hit=null;
function planSelRows(){return addPlan.rows.filter(x=>addPlan.sel.has(x.pid))}
// Вид каталога для групповой правки: общий вид отмеченных строк; строки разных видов — камеры
function planSelKind(){const ks=new Set(planSelRows().map(x=>rowKind(x.r)));return ks.size===1?[...ks][0]:"camera"}
function planSelPrune(){
  // С одной строкой полосы нет: отметки и открытая панель не должны вернуться со следующей строкой
  if(addPlan.rows.length<2){addPlan.sel.clear();addPlan.bulk=null;addPlan.bulkClosing=false;return}
  if(!addPlan.sel.size)return;
  const ids=new Set(addPlan.rows.map(x=>x.pid));
  [...addPlan.sel].forEach(p=>{if(!ids.has(p))addPlan.sel.delete(p)});
  if(!addPlan.sel.size)addPlan.bulk=null;
}
function planPick(pid,on){if(on)addPlan.sel.add(pid);else addPlan.sel.delete(pid);if(!addPlan.sel.size)addPlan.bulk=null;planRender()}
function planPickAll(on){addPlan.sel.clear();if(on)addPlan.rows.forEach(x=>addPlan.sel.add(x.pid));else addPlan.bulk=null;planRender()}
// Быстрый выбор по тому, чего не хватает строке: так отмечают все камеры без пароля одним нажатием
const PLAN_PICKS=[["cred","Без логина или пароля",x=>missingDeviceCredentials(x.r),"user"],["arch","Без архива",x=>planIsCam(x)&&!x.r.arch,"arch"]];
function planPickBy(k){
  const p=PLAN_PICKS.find(x=>x[0]===k);if(!p||addPlan.applying)return;
  addPlan.sel.clear();addPlan.rows.filter(p[2]).forEach(x=>addPlan.sel.add(x.pid));
  planBulkOpen(p[3]);
}
// Панель раскрывается и сворачивается по высоте. Анимация идёт только при открытии и закрытии,
// а не при каждой перерисовке плана
function planBulkMotion(){return!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches}
function planBulkAnim(el,open){
  const h=el.scrollHeight,cs=getComputedStyle(el),full={height:h+"px",minHeight:cs.minHeight,opacity:1,marginTop:cs.marginTop,marginBottom:cs.marginBottom,paddingTop:cs.paddingTop,paddingBottom:cs.paddingBottom},zero={height:"0px",minHeight:"0px",opacity:0,marginTop:"0px",marginBottom:"0px",paddingTop:"0px",paddingBottom:"0px"};
  el.style.overflow="hidden";
  const a=el.animate(open?[zero,full]:[full,zero],{duration:open?220:180,easing:open?"cubic-bezier(.2,.7,.3,1)":"ease-in",fill:open?"none":"forwards"});
  a.onfinish=()=>{if(open)el.style.overflow=""};
  return a;
}
function planBulkOpen(focus){
  if(!addPlan.sel.size||addPlan.applying)return;
  const was=!!addPlan.bulk&&!addPlan.bulkClosing;addPlan.bulkClosing=false;
  addPlan.bulk=addPlan.bulk||{...PB_EMPTY};planRender();
  const el=document.getElementById("planBulk");
  if(!was&&el&&planBulkMotion())planBulkAnim(el,true);
  if(focus)requestAnimationFrame(()=>document.querySelector(`#planBulk [data-pf="pb-${focus}"]`)?.focus());
}
function planBulkClose(){
  const el=document.getElementById("planBulk");
  if(!addPlan.bulk)return;
  if(!el||!planBulkMotion()||addPlan.bulkClosing){addPlan.bulk=null;addPlan.bulkClosing=false;planRender();return}
  // Перерисовка во время анимации не рисует панель заново во всю высоту
  addPlan.bulkClosing=true;
  // Скрытая вкладка может не вести анимацию: таймер закрывает панель и без события конца анимации
  let done=false;const fin=()=>{if(done)return;done=true;if(!addPlan.bulkClosing)return;addPlan.bulk=null;addPlan.bulkClosing=false;planRender()};
  planBulkAnim(el,false).onfinish=fin;setTimeout(fin,260);
}
// Кнопка «Задать для отмеченных» открывает панель, второй щелчок закрывает её
function planBulkToggle(){if(addPlan.bulk&&!addPlan.bulkClosing)planBulkClose();else planBulkOpen()}
function planBulkAny(){const b=addPlan.bulk;return!!b&&Object.keys(PB_EMPTY).some(k=>b[k])}
// Текстовое поле не перерисовывает панель: курсор остаётся в поле. Меняется только кнопка «Задать»
function planBulkSet(key,value){
  const b=addPlan.bulk;if(!b)return;
  b[key]=value;
  if(key==="vendor")b.model="";
  if(key==="arch"&&value==="__none__"){b.record="";b.sched=""}
  if(key==="vendor"||key==="arch"){planRender();return}
  const btn=document.getElementById("planBulkApply");if(btn)btn.disabled=!planBulkAny()||planBulkInvalid();
}
// Строки плана видны по серверам, внутри сервера — по порядку плана; «Первый ID» и «Первый IP-адрес» нумеруют так же.
// Перенос на один сервер (b.server) оставляет порядок плана
function planBulkOrder(rows,toServer){
  if(toServer)return rows;
  const grp=[];addPlan.rows.forEach(x=>{const k=planRowServer(x)||"";if(!grp.includes(k))grp.push(k)});
  return rows.slice().sort((a,c)=>grp.indexOf(planRowServer(a)||"")-grp.indexOf(planRowServer(c)||""));
}
function planBulkApply(){
  const b=addPlan.bulk,rows=planBulkOrder(planSelRows(),b?.server);
  if(!b||!rows.length||addPlan.applying)return;
  if(!planBulkAny()){toast("Указать минимум один параметр");return}
  if(planBulkInvalid())return;
  let skip=0,gskip=0,askip=0,nosrv=0,nogeo=0,mskip=0,noaddr=0;
  const ids=b.id&&b.id!=="__auto__"?planBulkIds(rows,b.id):null;
  // Адреса по порядку плана — только строкам «По адресу» и из файла; RTSP и GB/T адреса IP не имеют
  let ipN=b.ip?ipv4Num(b.ip):null;
  rows.forEach(row=>{
    const r=row.r;
    if(b.server){
      if(row.source==="manual"&&handOf(r,"acfa")&&!acfaServerOn())nosrv++;   // Пробел A37: сервер есть у объекта СКУД, только если в схеме есть serverId
      else if(row.serverId!==b.server)planBulkMoveServer(row,b.server);
    }
    if(b.id==="__auto__")planSetField(row,"identifier","");
    else if(ids)planSetField(row,"identifier",ids.get(row));
    if(GEO_KEYS.some(k=>b[k])){
      if(!planHasGeo(row))nogeo++;
      else GEO_KEYS.forEach(k=>{if(b[k])planSetField(row,k,geoStr(b[k]))});
    }
    if(b.vendor){planSetField(row,"vendor",b.vendor);if(b.model)planSetField(row,"model",b.model)}
    else if(b.model)planSetField(row,"model",b.model);
    // Адрес — после производителя и модели: у виртуальной камеры его нет, у другого производителя он есть
    if(b.ip){
      if(!planShowsAddr(row.source))askip++;
      else if(modelAddr(r))mskip++;
      else if(planNoAddr(row))noaddr++;
      else if(!planIsRtsp(r)&&!isGbtVendor(r.vendor)&&!handOf(r,"acfa")&&ipN!=null&&ipv4Str(ipN)){planSetField(row,"ip",ipv4Str(ipN));ipN++}
    }
    if(b.user)planSetField(row,"user",b.user);
    if(b.pass)planSetField(row,"pass",b.pass);
    if(b.name)planSetField(row,"name",b.name==="default"?"":resolveBulkName(r,b.name));
    if(planIsCam(row)){
      if(b.arch==="__none__")planSetField(row,"arch","");
      else if(b.arch){
        // Архив другого сервера строка не берёт: оставляет прежний и говорит об этом
        if(planAllowedArchives(row.serverId,row.domainId).some(a=>a.id===b.arch))planSetField(row,"arch",b.arch);
        else{row.archSkip=archById(b.arch)?.name||"";skip++}
      }
      if(b.record&&r.arch)planSetField(row,"record",b.record);
      if(b.sched)planSetField(row,"recordScheduleId",b.sched);
      if(b.group==="__none__")planSetField(row,"group","");
      else if(b.group){
        // Папка другого домена строке не подходит: строка оставляет прежнюю и говорит об этом
        if(folderDomain(b.group)===row.domainId)planSetField(row,"group",b.group);
        else{row.groupSkip=locName(folderById(b.group))||"";gskip++}
      }
    }
  });
  const n=rows.length;
  addPlan.bulk=null;addPlan.bulkClosing=false;addPlan.hit=new Set(rows.map(x=>x.pid));
  planRender();
  addPlan.hit=null;   // вспышка — один раз: следующая перерисовка её не повторит
  setTimeout(()=>{addPlan.hit=null;document.querySelectorAll("#planPanel .plan-hit").forEach(e=>e.classList.remove("plan-hit"))},1600);
  const notes=[askip?`${i18n("Адрес найденного устройства консоль не меняет. Таких строк")}: ${askip}`:"",nosrv?`${i18n("У ACFA нет сервера. Таких строк")}: ${nosrv}`:"",nogeo?`${i18n("У ACFA и источников событий нет геопозиции. Таких строк")}: ${nogeo}`:"",skip?`${i18n("Архив недоступен серверу строки. Таких строк")}: ${skip}`:"",gskip?`${i18n("Папка находится в другом домене. Таких строк")}: ${gskip}`:"",mskip?`${i18n("У модели свой адрес источника, консоль его не меняет. Таких строк")}: ${mskip}`:"",noaddr?`${i18n("У виртуальной камеры нет адреса. Таких строк")}: ${noaddr}`:""].filter(Boolean).join(". ");
  toast(`${i18n("Консоль задала значения отмеченным строкам плана")}: ${n}${notes?`. ${notes}`:""}`);
}
function planBulkRecOptions(v){
  return[["","— не менять —"],["none","Нет"],["always","Всегда"],["motion","По движению"],["sched","По расписанию"]].map(([k,l])=>`<option value="${k}" ${v===k?"selected":""}>${i18n(l)}</option>`).join("");
}
// Первый ID: число в конце растёт на 1 по порядку плана; занятые ID и ID других строк плана пропускаются, ширина нуля сохраняется
function planBulkIdErr(v){return v&&v!=="__auto__"&&!/\d$/.test(String(v).trim())?i18n("ID должен заканчиваться цифрой, например cam_1."):""}
function planBulkIpErr(v){return v&&ipv4Num(v)==null?i18n("Ввести IPv4-адрес, например 192.168.1.10."):""}
function planBulkInvalid(){
  const b=addPlan.bulk;if(!b)return false;
  return!!planBulkIdErr(b.id)||!!planBulkIpErr(b.ip)||GEO_KEYS.some(k=>geoBad(k,b[k]));
}
function planBulkIds(rows,first){
  const m=/^(.*?)(\d+)$/.exec(String(first).trim());if(!m)return null;
  const w=m[2].length,pad=m[2].startsWith("0")&&w>1,sel=new Set(rows);
  const used=new Set(addPlan.rows.filter(x=>!sel.has(x)&&!isAutoIdentifier(x.r.identifier)).map(x=>String(x.r.identifier).trim()));
  const out=new Map();let n=+m[2];
  rows.forEach(row=>{let id;do{id=m[1]+(pad?String(n).padStart(w,"0"):String(n));n++}while(used.has(id)||planIdTaken(id));used.add(id);out.set(row,id)});
  return out;
}
// Поле «Первый ID» и «Первый IP-адрес»: ввод не перерисовывает панель, ошибка — после ухода из поля
function planBulkBlur(el){
  const k=el.dataset.pbv,e=k==="id"?planBulkIdErr(el.value):planBulkIpErr(el.value);
  el.classList.toggle("dev-id-bad",!!e);el.setAttribute("aria-invalid",e?"true":"false");
  const p=el.parentElement?.querySelector(".dev-err");if(p)p.textContent=e;
}
function planBulkIdAuto(){const b=addPlan.bulk;if(!b)return;b.id=b.id==="__auto__"?"":"__auto__";planRender()}
function planBulkMoveServer(row,sid){
  row.serverId=sid;
  if(row.source==="manual"&&handOf(row.r,"eventsrc"))row.r.server=sid;
  planFixArch(row);planTouch();
}
function planBulkHtml(){
  const b=addPlan.bulk,rows=planSelRows(),n=rows.length,cams=rows.filter(planIsCam).length,geos=rows.filter(planHasGeo).length;
  const keep=[["",i18n("— не менять —")]];
  const pairs=[...new Map(rows.map(x=>[`${x.serverId}|${x.domainId}`,[x.serverId,x.domainId]])).values()];
  const dids=[...new Set(rows.filter(planIsCam).map(x=>x.domainId))],fDid=dids.length===1?dids[0]:wizd?.domain;
  const f=(label,html,cls="")=>`<div class="dev-field ${cls}"><label>${i18n(label)}</label>${html}</div>`;
  const inp=(k,label)=>f(label,`<input class="dev-inline-input" data-pf="pb-${k}" value="${escHtml(b[k])}" placeholder="${escHtml(i18n("Не менять"))}" autocomplete="off" ${onEv("input",["planBulkSet",k,onEv.value])}>`);
  const grp=(t,html)=>`<div class="plan-bulk-g"><div class="plan-bulk-gh">${i18n(t)}</div><div class="plan-bulk-grid">${html}</div></div>`;
  const camOnly=cams?"":`<p class="sub plan-bulk-note">${i18n("Среди отмеченных нет камер: архив, режим записи и папку задают только камерам.")}</p>`;
  // Сервер — серверы домена отмеченных строк; строки разных доменов одним сервером не задать
  const rdids=[...new Set(rows.map(x=>x.domainId))],oneDom=rdids.length===1;
  const srvList=oneDom?planServerList(rdids[0]):[];
  const srv=oneDom?f("Сервер",`<select class="dev-inline-select" data-pf="pb-server" ${onEv("change",["planBulkSet","server",onEv.value])}><option value="">${i18n("Не менять")}</option>${srvList.map(s=>`<option value="${s.id}" ${b.server===s.id?"selected":""} ${s.online===false?"disabled":""}>${escHtml(locName(s))}${s.online===false?` (${i18n("нет связи")})`:""}</option>`).join("")}</select>`)
    :f("Сервер",`<select class="dev-inline-select" disabled><option>${i18n("Не менять")}</option></select><p class="sub">${i18n("Отмеченные строки находятся в разных доменах. Отметить строки одного домена.")}</p>`);
  const idErr=planBulkIdErr(b.id),ipErr=planBulkIpErr(b.ip);
  const idF=f("Первый ID",`<input class="dev-inline-input${idErr?" dev-id-bad":""}" data-pf="pb-id" data-pbv="id" value="${escHtml(b.id==="__auto__"?i18n("Авто"):b.id)}" placeholder="${escHtml(i18n("Не менять"))}" aria-invalid="${idErr?"true":"false"}" autocomplete="off" ${b.id==="__auto__"?"readonly":""} ${onEv("input",["planBulkSet","id",onEv.value])} ${onEv("blur",["planBulkBlur",onEv.el])}><p class="dev-err" aria-live="polite">${escHtml(idErr)}</p><p class="sub">${i18n("Консоль даст строкам ID по порядку: 20, 21, 22… Занятые ID консоль пропустит.")} <button type="button" class="lk lk-act" ${onEv("click",["planBulkIdAuto"])}>${i18n(b.id==="__auto__"?"Не менять":"Авто")}</button></p>`);
  const ipF=f("Первый IP-адрес",`<input class="dev-inline-input${ipErr?" dev-id-bad":""}" data-pf="pb-ip" data-pbv="ip" value="${escHtml(b.ip)}" placeholder="${escHtml(i18n("Не менять"))}" aria-invalid="${ipErr?"true":"false"}" spellcheck="false" autocomplete="off" ${onEv("input",["planBulkSet","ip",onEv.value])} ${onEv("blur",["planBulkBlur",onEv.el])}><p class="dev-err" aria-live="polite">${escHtml(ipErr)}</p><p class="sub">${i18n("Консоль даст строкам «По адресу» адреса по порядку. Адрес найденного устройства консоль не меняет.")}</p>`);
  return`<div class="plan-bulk" id="planBulk" role="group" aria-label="${escHtml(i18n("Задать для отмеченных"))}">
    <div class="plan-bulk-hd"><b>${i18n("Задать для отмеченных")}: ${n}</b><span class="sub">${i18n("Пустое поле не меняет значение в строках.")}</span></div>
    <div class="plan-bulk-body">
    ${grp("Подключение",`${inp("user","Имя пользователя")}
      ${f("Пароль",devPassFieldHtml(b.pass,false,["planBulkSet","pass",onEv.value],i18n("Пароль"),"pb-pass"))}
      ${f("Производитель",comboVendorHtml(b.vendor,["planBulkSet","vendor"],{head:keep,pf:"pb-vendor",ph:i18n("Не менять"),kind:planSelKind()}))}
      ${f("Модель",b.vendor?comboModelHtml(b.vendor,b.model,["planBulkSet","model"],{head:keep,pf:"pb-model",kind:planSelKind()}):`<select class="dev-inline-select" disabled><option>${i18n("Сначала производитель")}</option></select>`)}
      ${ipF}${srv}`)}
    ${grp("Название и ID",`${f("Название",`<select class="dev-inline-select" data-pf="pb-name" ${onEv("change",["planBulkSet","name",onEv.value])}>${BULK_NAME_TEMPLATES.map(([v,l])=>`<option value="${v}" ${b.name===v?"selected":""}>${escHtml(i18n(l))}</option>`).join("")}</select>`)}${idF}`)}
    ${cams?grp("Запись",`${f("Архив",comboHtml({src:"arch",value:b.arch,on:["planBulkSet","arch"],head:[...keep,["__none__",i18n("Не задано")]],ctx:{pairs},pf:"pb-arch",ph:i18n("Не менять")}))}
      ${f("Режим записи",`<select class="dev-inline-select" data-pf="pb-record" ${b.arch==="__none__"?"disabled":""} ${onEv("change",["planBulkSet","record",onEv.value])}>${planBulkRecOptions(b.record)}</select>`)}
      ${f("Расписание",recSchedules().length?`<select class="dev-inline-select" data-pf="pb-sched" ${b.arch==="__none__"?"disabled":""} ${onEv("change",["planBulkSet","sched",onEv.value])}><option value="">${i18n("Не менять")}</option>${recSchedules().map(s=>`<option value="${escHtml(s.id)}" ${b.sched===s.id?"selected":""}>${escHtml(s.name)}</option>`).join("")}</select>`:recSchedFieldHtml("",[]))}
      ${f("Папка",comboFolderHtml(b.group,["planBulkSet","group"],{head:[...keep,["__none__",i18n("По умолчанию")]],ctx:{did:fDid},pf:"pb-group",ph:i18n("Не менять")}))}`):""}
    ${geos?grp("Геопозиция",GEO_KEYS.map(k=>f(GEO_LABEL[k],geoInputHtml(k,b[k],["planBulkSet",k],{pf:`pb-${k}`,ph:"Не менять"}))).join("")):""}
    ${camOnly}
    </div>
    <div class="plan-bulk-ft"><button type="button" class="btn s" ${onEv("click",["planBulkClose"])}>${i18n("Отмена")}</button><button type="button" class="btn s pri" id="planBulkApply" ${planBulkAny()&&!planBulkInvalid()?"":"disabled"} ${onEv("click",["planBulkApply"])}>${i18n("Задать")} ${n} ${planPlural(n,"строке|строкам|строкам")}</button></div>
  </div>`;
}
// Полоса над строками: отметить все, быстрый выбор по нехватке, «Задать для отмеченных»
function planBulkBarHtml(){
  const rows=addPlan.rows;if(rows.length<2)return"";
  const n=addPlan.sel.size,all=n===rows.length,lock=addPlan.applying;
  const picks=PLAN_PICKS.map(([k,l,fn])=>[k,l,rows.filter(fn).length]).filter(p=>p[2]);
  return`<div class="plan-bulk-bar">
    <label class="plan-bulk-all"><input type="checkbox" class="plan-chk" data-fk="plan-chk-all" ${all?"checked":""} ${lock?"disabled":""} ${onEv("change",["planPickAll",onEv.checked])}>${i18n("Отметить все")}</label>
    ${picks.length?`<span class="plan-picks"><span class="sub">${i18n("Отметить")}:</span>${picks.map(([k,l,c])=>`<button type="button" class="stchip" ${lock?"disabled":""} ${onEv("click",["planPickBy",k])}><span class="stchip-lab">${i18n(l)}</span><span class="stchip-cnt">${c}</span></button>`).join("")}</span>`:""}
    <span class="plan-bulk-go">${n?`<span class="sub">${i18n("Отмечено")}: ${n}</span>`:""}<button type="button" class="btn s ${n&&(!addPlan.bulk||addPlan.bulkClosing)?"pri":""}" ${n&&!lock?"":`disabled data-tip="${escHtml(i18n("Отметить строки плана"))}"`} aria-expanded="${!!addPlan.bulk&&!addPlan.bulkClosing}" ${onEv("click",["planBulkToggle"])}>${lu("square-check",14)}${i18n("Задать для отмеченных")}</button></span>
  </div>${addPlan.bulk&&n&&!addPlan.bulkClosing?planBulkHtml():""}`;
}
// ── Уже в системе: заведённое кладут в папку тем же планом ─────────────────
const faS={q:"",chip:"free",sel:new Set()},faRead=new Set();
function faFolder(){return wizd&&!wizd.noFolder&&wizd.folder?folderById(wizd.folder):null}
function faRows(){
  const f=faFolder();if(!f)return[];
  const did=folderDomain(f.id),own={id:f.id,type:"folder"},q=faS.q.trim(),ws=queryWords(q);
  return lanSysDevices(own).filter(d=>deviceDomain(d.id)===did&&inFolders(d)).map(d=>({d,b:lanBindOf(own,d)})).filter(x=>x.b.k!=="here")
    .filter(x=>!q||ws.some(words=>matchWords(words,[locName(x.d),x.d.ip,modelOf(x.d),x.b.t])));
}
function faSetQ(v){faS.q=v;typeLater("fa",faQPaint,!String(v||"").trim())}
function faQPaint(late){if(late&&!wizOpen()&&!wizardInlineHost())return;const back=typeFocused(late,"#faQ");renderDeviceWizard();if(back)requestAnimationFrame(()=>{const el=document.getElementById("faQ");if(el){el.focus();el.setSelectionRange(el.value.length,el.value.length)}})}
function faSetChip(k){faS.chip=k;renderDeviceWizard()}
function faPick(id,on){if(on)faS.sel.add(id);else faS.sel.delete(id);renderDeviceWizard()}
function faPickAll(on,ids){ids.forEach(id=>on?faS.sel.add(id):faS.sel.delete(id));renderDeviceWizard()}
function faLinked(id,fid){return addPlan.links.some(x=>x.id===id&&x.folderId===fid)}
function faToPlan(){
  const f=faFolder();if(!f||!faS.sel.size)return;
  const ok=new Set(faRows().map(x=>x.d.id));
  let n=0;
  faS.sel.forEach(id=>{if(ok.has(id)&&!faLinked(id,f.id)){addPlan.links.push({id,folderId:f.id});n++}});
  faS.sel.clear();planDone(n,0);
  renderDeviceWizard();
}
const faLoaded=new Set();
async function faLoadAll(did){
  if(faLoaded.has(did))return;
  faLoaded.add(did);
  await flReadBranch(nofolderId(did));
  for(const x of flatFolders().filter(x=>folderDomain(x.id)===did))await flReadBranch(x.id);
  if(planInDrawer()&&wizd.deviceTab==="sys")renderDeviceWizard();
}
function deviceSysHtml(){
  const f=faFolder();
  if(!f)return`<p class="sub">${i18n("Выбрать папку сверху. Уже добавленные устройства помещают в определённую папку.")}</p>`;
  faLoadAll(folderDomain(f.id));
  const rows=faRows(),cnt=k=>rows.filter(x=>x.b.k===k).length;
  // В строке перечня нет адреса и модели: дочитываем то, что показываем
  const unread=rows.map(x=>x.d.id).filter(id=>find(id)?.n?._row&&!faRead.has(id));
  if(unread.length){unread.forEach(id=>faRead.add(id));hwFullAll(unread.slice(0,200)).catch(()=>{}).then(()=>{if(planInDrawer()&&wizd.deviceTab==="sys")renderDeviceWizard()})}
  const chips=[["free","Без папки",cnt("free")],["other","В других папках",cnt("other")],["all","Все",rows.length]];
  const shown=faS.chip==="all"?rows:rows.filter(x=>x.b.k===faS.chip);
  const ids=shown.filter(x=>!faLinked(x.d.id,f.id)).map(x=>x.d.id),on=ids.length&&ids.every(id=>faS.sel.has(id));
  const tr=shown.map(({d,b})=>{
    const inPlan=faLinked(d.id,f.id);
    return`<tr class="gtbl-r ${faS.sel.has(d.id)?"ts-on":""}"><td class="lan-chk"><input type="checkbox" class="ts-chk" ${faS.sel.has(d.id)?"checked":""} ${inPlan?"disabled":""} aria-label="${escHtml(locName(d))}" ${onEv("change",["faPick",`${d.id}`,onEv.checked])}></td>
      <td><span class="fl-nm"><span class="fl-nm-ic">${ic(d.type)}</span><span class="lan-name">${escHtml(locName(d))}</span></span></td><td>${escHtml(d.ip||"—")}</td><td>${escHtml(modelOf(d)||"—")}</td>
      <td>${inPlan?`<span class="tag plan-tag">${i18n("В плане")}</span>`:`<span class="lan-bind lan-bind-${b.k}" data-tip="${escHtml(b.t)}">${escHtml(b.t)}</span>`}</td></tr>`}).join("");
  return`<div class="fa-wrap">
    <p class="sub fa-lead">${i18n("Устройства, которые уже работают в системе. Они останутся на своём месте и также появятся в папке")} «${escHtml(locName(f))}».</p>
    <div class="lan-chips">${chips.map(([k,l,c])=>`<button type="button" class="stchip ${faS.chip===k?"on":""}" ${onEv("click",["faSetChip",`${k}`])}><span class="stchip-lab">${i18n(l)}</span><span class="stchip-cnt">${c}</span></button>`).join("")}</div>
    <div class="fl-tools"><div class="sq lan-sq"><span class="sq-lead" aria-hidden="true">${lu("funnel")}</span><input id="faQ" value="${escHtml(faS.q)}" placeholder="${i18n("Имя, IP или модель…")}" ${onEv("input",["faSetQ",onEv.value])} autocomplete="off"></div>
      <button type="button" class="btn pri s" ${faS.sel.size?"":"disabled"} ${onEv("click",["faToPlan"])}>${i18n("В план")} (${faS.sel.size})</button></div>
    <div class="lan-wrap fa-tbl"><table class="gtbl-cams lan-tbl"><thead><tr class="gtbl-h"><th class="lan-chk"><input type="checkbox" class="ts-chk" ${on?"checked":""} ${ids.length?"":"disabled"} aria-label="${i18n("Отметить все")}" ${onEv("change",["faPickAll",onEv.checked,ids])}></th><th>${i18n("Имя")}</th><th>${i18n("IP-адрес")}</th><th>${i18n("Модель")}</th><th>${i18n("Сейчас")}</th></tr></thead>
    <tbody>${tr||`<tr><td class="empty" colspan="5">${i18n("Таких устройств нет")}</td></tr>`}</tbody></table></div>
  </div>`;
}
// Куда попадут новые строки — всегда на виду: папка не должна подставляться молча
function planFolderBarHtml(){
  const cur=wizd.noFolder?"":wizd.folder||"";
  return`<div class="plan-srv plan-fld"><label>${i18n("Папка")}:</label><span class="plan-fld-c">${comboFolderHtml(cur,["planSetFolder"],{head:[["",i18n("Без папки")]],aria:i18n("Папка"),ctx:{did:wizd.domain}})}</span><span class="sub">${i18n(cur?"Куда поместить устройства, которые вы добавите потом":"Поместить в папку можно позже. До этого устройство будет в «Без папки»")}</span></div>`;
}
function planSetFolder(id){
  faS.sel.clear();
  wizd.noFolder=!id;
  if(id)wizd.folder=id;
  else if(wizd.deviceTab==="sys")wizd.deviceTab=can("startDiscovery")?"search":"manual";
  renderDeviceWizard();
}
function planLinksHtml(){
  const by=new Map();addPlan.links.forEach(x=>(by.get(x.folderId)||by.set(x.folderId,[]).get(x.folderId)).push(x.id));
  return[...by].map(([fid,ids])=>`<div class="plan-grp">${i18n("Уже в системе → в папку")} «${escHtml(locName(folderById(fid)||{name:"—"}))}» · ${ids.length}</div>`+
    ids.map(id=>{const d=find(id)?.n;return`<div class="plan-row"><div class="plan-row-hd plan-link"><span>${d?ic(d.type):""}</span><span class="lan-name">${escHtml(d?locName(d):id)}</span><button type="button" class="plan-x lk" aria-label="${i18n("Убрать")}" data-tip="${i18n("Убрать")}" ${onEv("click",["planLinkRemove",`${id}`,`${fid}`])}>${lu("x")}</button></div></div>`}).join("")).join("");
}
function planLinkRemove(id,fid){addPlan.links=addPlan.links.filter(x=>!(x.id===id&&x.folderId===fid));planRepaint();renderDeviceWizard()}
async function planLinksApply(){
  const by=new Map();addPlan.links.forEach(x=>(by.get(x.folderId)||by.set(x.folderId,[]).get(x.folderId)).push(x.id));
  let done=0,err=null;
  for(const[fid,ids]of by){
    try{await folderChange(fid,ids,[]);addPlan.links=addPlan.links.filter(x=>x.folderId!==fid);done+=ids.length}
    catch(e){err=err||e}
  }
  if(done)toast(`${i18n("Положено в папку")}: ${done}`);
  paint();planRepaint();
  if(err)throw err;
}
function planTabsHtml(){
  const tabs=[...(can("startDiscovery")?[["search","В сети"]]:[]),["manual","По адресу"],["csv","Из файла"],...(faFolder()?[["sys","Уже в системе"]]:[])];
  return`<div class="plan-tabs" role="tablist">${tabs.map(([k,l])=>`<button type="button" role="tab" class="plan-tab ${wizd.deviceTab===k?"on":""}" aria-selected="${wizd.deviceTab===k}" ${onEv("click",["setDeviceTab",k])}>${i18n(l)}</button>`).join("")}</div>`;
}
// Вход один: кнопка «Добавить устройства» открывает ящик, стрелка — то, что добавляют не в план (серверы, службы, хранилища)
function planOpen(t){
  lanOpenWizard(t||(can("startDiscovery")?"search":"manual"));
  if(wizd.deviceTab==="search"&&wizd.devState==="idle")refreshDeviceSearch();
}
// Счётчик виден из любого раздела, а план открывается в «Оборудовании».
// Открытое окно не подменяем. Черновик правила остаётся (уход из «Автоматизации»); спрашивает только черновик расписания
function planHeadOpen(){
  if(document.getElementById("wiz").classList.contains("open"))return;
  if(app==="rules"&&ruleGuard(planHeadOpen,undefined,true))return;
  if(app!=="hw"&&!setApp("hw"))return;
  planOpen();
  // Пришли за планом: сразу к нему
  if(addPlan.rows.length||addPlan.links.length){wizd.planStep=1;renderDeviceWizard()}
}
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({faPick,faPickAll,faSetChip,faSetQ,faToPlan,planAddCsv,planAddFound,planAddManual,planAddOne,planApply,
  planBulkApply,planBulkBlur,planBulkClose,planBulkIdAuto,planBulkSet,planBulkToggle,planClear,planDismissAdded,
  planEdit,planFromLanOne,planGoAdded,planHeadOpen,planLinkRemove,planOpen,planPick,planPickAll,planPickBy,planRemove,
  planRetry,planSetFolder,planSetServer,planToggle});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,BULK_NAME_TEMPLATES,i18n,ic,isDefaultDeviceName,locName,lu,onEv,onListen,onReg,open,searchMatchCache,sel,
  treeMatchCache,typeFocused,typeLater} from "./boot.js";
import {API,can,domains,handCam,handOf,hasStreams,hwStreamsRead,hwVer,inFolders,KINDS,kindToCreate,textOf,
  unitsCreate} from "./data-kinds.js";
import {devicesCreate,folderChange,hwFullAll,problemText} from "./schema-forms.js";
import {bridgeT} from "./subsystem-pages.js";
import {archById,archMainOk,deviceDomain,devicePool,domainArchives,flatFolders,folderById,folderDomain,nodeDomainId,
  nofolderId,SERVER_DOMAIN,serverArchives} from "./system-model.js";
import {find,isUnallocated,path,srv} from "./automation-server.js";
import {cardDiff,cardDraft,draftsParked} from "./drafts.js";
import {addContext,allocatedServers} from "./net-poll.js";
import {askConfirm,escHtml,matchWords,missingDeviceCredentials,queryWords,setApp,toast,
  wizOpen} from "./nav-toasts.js";
import {mainSeen} from "./tree.js";
import {found} from "./tree-slices.js";
import {gear} from "./card-tabs.js";
import {plural} from "./pager.js";
import {lan,lanBindOf,lanDomainOf,lanIsFolder,lanNetRow,lanOpenWizard,lanPrefill,lanSysDevices} from "./tables.js";
import {flReadBranch} from "./folders.js";
import {wzDock} from "./detector-wizard.js";
import {cvSrvOk} from "./video.js";
import {ruleDiffLive,ruleGoRule,ruleGuard} from "./rules.js";
import {addressDeviceDuplicate,configuredDevices,wizardFolder,wizd,ws} from "./journal.js";
import {applyFoundAuth,deviceAddModes,refreshDeviceSearch,wizArchList} from "./found-filter.js";
import {autoRulesOn,camRecMotionRules,camRecRuleCreate,camRecRuleOk,recSchedules} from "./storage.js";
import {catalogHas,catalogModels,catalogVendors,csvDeviceNode,csvPickedRows,devFoundMode,deviceIdentifierValue,
  deviceNodeFromData,devIdAttrs,devPassFieldHtml,EVENTSRC_NAME_HINT,foundRecordOptions,GBT_PORT,gbtBlock,gbtIssue,
  gbtPeersLoad,GEO_KEYS,GEO_LABEL,geoBad,geoInputHtml,geoKindOk,geoRowErr,geoStr,goAddedDevice,identifierTaken,
  inferCsvDeviceKind,inputsErr,inputsRaw,ipv4Num,ipv4Str,isAutoIdentifier,isGbtVendor,isRtspVendor,manualCheckPaint,
  manualFieldErrors,manualIsGbt,manualIsRange,manualIsRtsp,manualNode,manualNormIp,manualNormPort,manualRangeIps,
  manualShowAll,modelAddr,modelChannelsOn,modelHidden,modelInputsOn,modelNoAddr,modelPortSync,modelWarnHtml,
  modelWarnText,nextDeviceIdentifier,planHasProfile,planHasStreams,planIdBad,planStreamsDefault,recSchedFieldHtml,
  recShowsSched,renderDeviceWizardFooter,resolveBulkName,rowKind,RTSP_CH_MAX,rtspChannelModel,rtspChannelsOf,
  rtspModelChannels,schOk,selectedDeviceResults,streamsHintHtml,streamsSwHtml,vendorNorm,
  wizardInlineHost} from "./device-add.js";
import {comboArchHtml,comboFolderHtml,comboGroupHtml,comboHtml,comboModelHtml,comboVendorHtml} from "./combo.js";
import {renderDeviceWizard} from "./add-wizard.js";
import {paint} from "./paint.js";
import {modelOf} from "./bulk-ops.js";
import {bq} from "./assistant.js";
import {opKey,toastAction} from "./queue.js";
export {acfaServerOn,addPlan,devArchIdsFor,devFoundArch,devFoundServer,deviceSysHtml,faFolder,faLinked,faLoadAll,
  faLoaded,faPick,faPickAll,faQPaint,faRead,faRows,faS,faSetChip,faSetQ,faToPlan,PB_EMPTY,PLAN_PICKS,planAddCsv,
  planAddedText,planAddFound,planAddManual,planAddManualRange,planAddOne,planAddrInPool,planAddrKey,
  planAllowedArchives,planApply,planArchServer,planBtnCount,planBtnHint,planBulkAnim,planBulkAny,planBulkApply,
  planBulkBarHtml,planBulkBlur,planBulkClose,planBulkHtml,planBulkIdAuto,planBulkIdErr,planBulkIds,planBulkInvalid,
  planBulkIpErr,planBulkMotion,planBulkMoveServer,planBulkOpen,planBulkOrder,planBulkRecOptions,planBulkSet,
  planBulkToggle,planByPid,planChannelsSync,planClear,planConnError,planDefaultServer,planDismissAdded,planDone,
  planEdit,planFailIssue,planFailRows,planFindByAddr,planFixArch,planFolderBarHtml,planFootHtml,planFromLan,
  planFromLanOne,planGoAdded,planHasGeo,planHeadOpen,planHeadSync,planIdTaken,planIdTakenSet,planInDrawer,
  planInputsBad,planIsCam,planIsRtsp,planIssueHtml,planIssuesHtml,planLinkRemove,planLinksApply,planLinksHtml,
  planMarkAdded,planNoAddr,planNode,planOkRows,planOpen,planPanelHtml,planPick,planPickAll,planPickBy,planPlural,
  planPush,planRecRulesCreate,planRecSumHtml,planRemark,planRemove,planRender,planRepaint,planRetry,planRowChannels,
  planRowHeadHtml,planRowHtml,planRowIssues,planRowServer,planRowTitle,planRtspStreams,planSelKind,planSelPrune,
  planSelRows,planSend,planSeq,planServerBarHtml,planServerId,planServerList,planSetField,planSetFolder,planSetServer,
  planShowsAddr,planSyncRow,planSyncServer,planTabsHtml,planToggle,planTouch,planUnmark,planWarnText,RTSP_URLS_MAX,
  rtspUrlsHintHtml,rtspUrlsSplit};
