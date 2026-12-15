// ── Фильтр найденных: поддержка, производители, модели, диапазон IP, слова, профиль (F10) ──
// Воронка открывает блок «Показать» (закрытый блок места не занимает): чипы по образцу, диапазон IP в одну строку, итог
// «Показано N из M». Чипы и итог считают поиск; значения чипов — из найденного списка, констант нет
const DEV_DIMS=[["support","поддержка",r=>r.status,k=>DEVICE_STATUS_LABELS[k]||k],["vendor","производители",r=>r.vendor],["model","модели",r=>r.model]];
const DEV_SCOPE="#wbd .bk-scope,#foundPanel .bk-scope";
function devRowsBase(){return(wizd.devResults||[]).filter(r=>r.added||!exactDeviceDuplicate(r))}
// Слова через пробел: каждое слово ищется в IP-адресе, производителе, модели, названии и MAC-адресе (с разделителями и без)
function devRowsSearched(){
  const base=devRowsBase(),q=(wizd.devFilter||"").trim();
  if(!q)return base;
  const ws=queryWords(q);
  return base.filter(r=>deviceFilterMatch(r,ws));
}
// Диапазон IP: «от» и «до» по числу; пустой край не ограничивает; неверный адрес или «от» больше «до» диапазон не применяет
function devIpErrors(){
  const a=String(wizd.devIpFrom||"").trim(),b=String(wizd.devIpTo||"").trim(),e={};
  if(a&&ipv4Num(a)==null)e.from=i18n("Ввести IPv4-адрес, например 192.168.1.10.");
  if(b&&ipv4Num(b)==null)e.to=i18n("Ввести IPv4-адрес, например 192.168.1.10.");
  if(!e.from&&!e.to&&a&&b&&ipv4Num(a)>ipv4Num(b))e.to=i18n("Первый адрес больше последнего. Поменять адреса местами.");
  return e;
}
function devRowsInRange(rows){
  const a=String(wizd.devIpFrom||"").trim(),b=String(wizd.devIpTo||"").trim();
  if(!a&&!b||Object.keys(devIpErrors()).length)return rows;
  const lo=a?ipv4Num(a):-Infinity,hi=b?ipv4Num(b):Infinity;
  return rows.filter(r=>{const n=ipv4Num(r.ip);return n!=null&&n>=lo&&n<=hi});
}
function devFacetOn(){const f=wizd.devFacet||{};return Object.values(f).some(Boolean)}
function devFilterHot(){return devFacetOn()||!!String(wizd.devIpFrom||"").trim()||!!String(wizd.devIpTo||"").trim()}
function devFacetPaint(){const snap=bulkScopeSnap(DEV_SCOPE);renderDeviceWizard();bulkScopeFlip(snap,DEV_SCOPE)}
function devFacet(d,v){const f=wizd.devFacet||(wizd.devFacet={});if(f[d]===v)delete f[d];else f[d]=v;pruneSelectionToVisible();devFacetPaint()}
function devFacetMore(d){(wizd.devFacetMore||(wizd.devFacetMore=new Set())).add(d);devFacetPaint()}
function devFacetClear(){wizd.devFacet={};wizd.devIpFrom=wizd.devIpTo="";pruneSelectionToVisible();devFacetPaint()}
function setDevIp(k,v){
  wizd[k]=v;
  const id=k==="devIpFrom"?"devIpFrom":"devIpTo";
  typeLater("wdevip",late=>{pruneSelectionToVisible();wizFiltPaint(id,late)},!String(v||"").trim());
}
function devFilterBlockHtml(){
  const items=devRowsInRange(devRowsSearched()),f=wizd.devFacet||{},shown=visibleDeviceResults(),all=devRowsSearched().length,on=devFilterHot();
  const facets=facetRowsHtml(DEV_DIMS,items,f,"devFacet",wizd.devFacetMore||new Set(),"devFacetMore");
  const er=devIpErrors();
  const ip=(k,id,ph,label,val)=>`<span class="dev-ip-f"><input id="${id}" class="dev-inline-input${er[k]?" dev-id-bad":""}" value="${escHtml(val||"")}" placeholder="${escHtml(i18n(ph))}" aria-label="${escHtml(i18n(label))}" aria-invalid="${er[k]?"true":"false"}" spellcheck="false" autocomplete="off" ${onEv("input",["setDevIp",id==="devIpFrom"?"devIpFrom":"devIpTo",onEv.value])}><span class="dev-err" aria-live="polite">${escHtml(er[k]||"")}</span></span>`;
  const said=[...DEV_DIMS.filter(([d])=>f[d]).map(([d,,,lab])=>lab?lab(f[d]):f[d]),...(String(wizd.devIpFrom||"").trim()||String(wizd.devIpTo||"").trim()?[`${String(wizd.devIpFrom||"").trim()||"…"} — ${String(wizd.devIpTo||"").trim()||"…"}`]:[])].join(" · ");
  return`<div class="bk-sum bk-scope dev-scope"><div class="bk-scope-h"><span class="bk-scope-l">${i18n("Показать")}</span><button type="button" data-fk="all" class="stchip ${on?"":"on"}" ${onEv("click",["devFacetClear"])}><span class="stchip-lab">${i18n("все")}</span><span class="stchip-cnt">${all}</span></button>${facets?`<span class="sub bk-scope-or" data-fk="or">${i18n("или уточните")}:</span>`:""}</div>${facets}<div class="bk-sum-row bk-facet"><span class="bk-facet-l" data-fk="row:ip">${i18n("IP-адреса")}</span><span class="dev-ip-range">${ip("from","devIpFrom","от","Первый IP-адрес диапазона",wizd.devIpFrom)}<span aria-hidden="true">—</span>${ip("to","devIpTo","до","Последний IP-адрес диапазона",wizd.devIpTo)}</span></div><div class="bk-scope-sum${on?" on":""}" data-fk="sum">${i18n("Показано")} <b>${shown.length} ${i18n("из")} ${all}</b>${on&&said?`: ${escHtml(said)}`:""}</div></div>`;
}
function deviceFilterMatch(r,ws){
  const mac=String(r.mac||"");
  return ws.some(words=>matchWords(words,[r.ip,r.vendor,r.model,r.name,mac,mac.replace(/[^a-f0-9]/gi,"")]));
}
function visibleDeviceResults(){
  const f=wizd.devFacet||{};
  return devRowsInRange(devRowsSearched()).filter(r=>facetHit(DEV_DIMS,r,f));
}
function deviceSelectedOnlyActive(){
  return!!wizd.devSelectedOnly&&wizd.devSelected.size>0;
}
function setDeviceSelectedOnly(v){
  wizd.devSelectedOnly=!!v&&wizd.devSelected.size>0;
  renderDeviceWizard();
}
function toggleDeviceSelectedOnly(){
  setDeviceSelectedOnly(!deviceSelectedOnlyActive());
}
function listDeviceResults(){
  const rows=visibleDeviceResults();
  if(deviceSelectedOnlyActive())return rows.filter(r=>wizd.devSelected.has(r.id));
  return rows;
}
function pruneSelectionToVisible(){
  const vis=new Set(visibleDeviceResults().map(r=>r.id));
  [...wizd.devSelected].forEach(id=>{if(!vis.has(id))wizd.devSelected.delete(id)});
  if(!wizd.devSelected.size)wizd.devSelectedOnly=false;
}
// Отметка скрытых поиском снимается, как у фильтра по IP: счёт на «В план (N)» — столько, сколько уйдёт в план
function setDeviceFilter(v){wizd.devFilter=v;typeLater("wdev",late=>{pruneSelectionToVisible();wizFiltPaint("devFilter",late)},!String(v||"").trim())}
function toggleDeviceFiltPop(e){
  e?.stopPropagation?.();
  // Колонка фильтра выезжает и уезжает плавно; список рядом сужается вместе с ней.
  // Пока колонка уезжает (devFiltClosing), перерисовка рисует её уезжающей, а новый клик оставляет её открытой
  const side=document.getElementById("devFiltSide");
  if(wizd.devFiltClosing){wizd.devFiltClosing=false;side?.classList.remove("dfs-out");return}
  if(wizd.devFiltPop&&side&&!matchMedia("(prefers-reduced-motion: reduce)").matches){
    const w=wizd;w.devFiltClosing=true;side.classList.add("dfs-out");
    setTimeout(()=>{if(wizd!==w||!w.devFiltClosing)return;w.devFiltClosing=false;w.devFiltPop=false;if(document.getElementById("devFiltSide"))renderDeviceWizard()},260);
    return;
  }
  wizd.devFiltClosing=false;
  wizd.devFiltPop=!wizd.devFiltPop;
  if(wizd.devFiltPop){wizd.modePop=false;wizd.devFieldsPop=false;wizd.tplFilter="";wizd.appear="filt"}
  renderDeviceWizard();
  if(wizd.appear==="filt")wizd.appear="";
}
function onDeviceFiltOutside(e){
  const mode=document.getElementById("devModeWrap"),fields=document.getElementById("devFieldsWrap");
  let changed=false;
  if(wizd.csvFiltPop&&!document.getElementById("csvFiltWrap")?.contains(e.target)){wizd.csvFiltPop=false;changed=true}
  if(wizd.modePop&&!(mode&&mode.contains(e.target))){wizd.modePop=false;wizd.tplFilter="";changed=true}
  if(wizd.devFieldsPop&&!(fields&&fields.contains(e.target))){wizd.devFieldsPop=false;changed=true}
  if(changed)renderDeviceWizard();
}
function deviceAddModes(){
  return[
    {id:"current",label:"Как на устройстве",hint:"Консоль ничего не изменяет на камере. Камера сохраняет свои настройки."},
    {id:"default",label:"По умолчанию",hint:"Значения модели по умолчанию: разрешение и частота кадров потоков. Консоль изменит настройки на камере. Для камеры без модели это недоступно."},
    {id:"template",label:"С другой камеры",hint:"Консоль один раз копирует настройки с добавленной камеры той же модели: потоки, их разрешение и частоту кадров, версию драйвера. Консоль не копирует адрес, учётные данные, имя, записи, папки, детекторы и настройки входов."}
  ];
}
function setDeviceMode(v){
  wizd.devMode=v;wizd.modePop=false;wizd.tplFilter="";wizd.tplPop=false;
  if(v!=="template")wizd.templateId="";
  else if(wizd.templateId&&!deviceTemplates().some(t=>t.id===wizd.templateId))wizd.templateId="";
  pruneSelectionToVisible();renderDeviceWizard();
}
function templateCameraLabel(t){
  const short=t.short!=null&&String(t.short).trim()!==""?`${String(t.short).trim()}.`:"";
  const name=t.name||"";
  const extra=[t.vendor,t.model].filter(v=>v&&String(v).trim()).join(" ");
  return `${short}${name}${extra?` (${extra})`:""}`;
}
function toggleDeviceModePop(e){
  e.stopPropagation();
  wizd.modePop=!wizd.modePop;
  if(!wizd.modePop)wizd.tplFilter="";
  if(wizd.modePop){wizd.tplPop=false;wizd.devFieldsPop=false}
  renderDeviceWizard();
}
function setDeviceTplFilter(v){wizd.tplFilter=v;typeLater("wtpl",late=>wizFiltPaint("devTplFilter",late),!String(v||"").trim())}
function setDeviceTemplate(v){
  if(!v){setDeviceMode("current");return}
  wizd.devMode="template";wizd.templateId=v;wizd.modePop=false;wizd.tplPop=false;wizd.tplFilter="";
  pruneSelectionToVisible();renderDeviceWizard();
}
function deviceProfileButtonLabel(){
  if(wizd.devMode==="template"){
    const selected=deviceTemplates().find(t=>t.id===wizd.templateId);
    return selected?templateCameraLabel(selected):"Выберите камеру";
  }
  return (deviceAddModes().find(m=>m.id===wizd.devMode)||deviceAddModes()[0]).label;
}
function deviceWizardTitle(){const f=faFolder();return f?`${i18n("Добавить в папку")} «${locName(f)}»`:i18n("Добавить устройства")}
function devGoIcon(){
  return lu("square-arrow-out-up-right");
}
function devDoneIcon(){
  return lu("check");
}
function devGoBtn(id,title){
  return `<button type="button" class="dev-act-ic go" data-tip="${title||"Перейти к устройству"}" ${onEv("click",["goAddedDevice",`${id}`])}>${devGoIcon()}</button>`;
}
function devAddedActionsHtml(id){
  return `<span class="dev-act-ic done" data-tip="Добавлено">${devDoneIcon()}</span>${devGoBtn(id)}`;
}
function devRowActions(r){
  if(r.added)return `<div class="dev-action-btns">${devAddedActionsHtml(r.addedId)}</div>`;
  if(r.planned)return `<div class="dev-action-btns"><span class="tag plan-tag">${i18n("В плане")}</span><button type="button" class="lk lk-act" ${onEv("click",["planRemove",`${r.planned}`])}>${i18n("Убрать")}</button></div>`;
  if(r.status==="bad")return `<div class="dev-action-btns"><button type="button" class="btn s dev-add-plus btn-icon" disabled data-tip="Работа устройства не гарантируется" aria-label="Добавить устройство">${lu("plus")}</button></div>`;
  return `<div class="dev-action-btns"><button type="button" class="btn pri s dev-add-plus btn-icon" data-tip="${i18n("В план")}" aria-label="${i18n("В план")}" ${onEv("click",["planAddOne",`${r.id}`])}>${lu("plus")}</button></div>`;
}
function deviceAddParamsHtml(){
  const templates=deviceTemplates();
  if(wizd.devMode==="template"&&wizd.templateId&&!templates.some(t=>t.id===wizd.templateId))wizd.templateId="";
  const modeOpen=!!wizd.modePop;
  const modes=deviceAddModes();
  const q=(wizd.tplFilter||"").trim().toLowerCase();
  const filtered=templates.filter(t=>!q||templateCameraLabel(t).toLowerCase().includes(q));
  const tip=`<p>Это не поля в таблице ниже (IP, логин, архив). Это <b>профиль при добавлении</b>: прошивка, параметры видеопотоков, буферизация и блок «Прочее».</p>${modes.map(m=>`<p><b>${escHtml(m.label)}.</b> ${escHtml(m.hint)}</p>`).join("")}`;
  const modeOpts=modes.filter(m=>m.id!=="template").map(m=>`<button type="button" class="dev-mode-opt base ${wizd.devMode===m.id?"on":""}" ${onEv("click",["setDeviceMode",`${m.id}`])}>${escHtml(m.label)}</button>`).join("");
  const camOpts=filtered.map(t=>`<button type="button" class="dev-mode-opt ${wizd.devMode==="template"&&t.id===wizd.templateId?"on":""}" ${onEv("click",["setDeviceTemplate",`${t.id}`])}>${escHtml(templateCameraLabel(t))}</button>`).join("");
  const btnLabel=deviceProfileButtonLabel();
  const btnPh=wizd.devMode==="template"&&!wizd.templateId;
  return `<div class="dev-footer-params">
    <div class="dev-mode-field" id="devModeWrap">
      <span class="dev-mode-label">Профиль при добавлении:</span>
      <span class="dev-mode-help">
        <button type="button" class="dev-mode-help-btn" aria-label="Пояснение профиля при добавлении">?</button>
        <span class="dev-mode-tip" role="tooltip">${tip}</span>
      </span>
      <button type="button" class="dev-tpl-btn" ${onEv("click",["toggleDeviceModePop",onEv.event])} aria-label="Профиль при добавлении"><span class="dev-tpl-val ${btnPh?"ph":""}">${escHtml(btnLabel)}</span><span class="dev-tpl-chev${modeOpen?" up":""}">${CHEV_BTN}</span></button>
      <div class="dev-tpl-pop ${modeOpen?"open":""}" ${onEv("click",onEv.stop)}>
        <div class="sq"><span class="sq-lead">${lu("search")}</span>
          <input id="devTplFilter" value="${escHtml(wizd.tplFilter||"")}" placeholder="Поиск камеры" ${onEv("input",["setDeviceTplFilter",onEv.value])} autocomplete="off" ${modeOpen?"":"tabindex='-1'"}>
        </div>
        <div class="dev-tpl-list">${modeOpts}<div class="dev-mode-sep" role="separator"></div><div class="dev-mode-sec">Камеры системы</div>${camOpts}${camOpts?"":`<div class="dev-tpl-empty">${q?"Ничего не найдено":"Нет камер для профиля"}</div>`}</div>
      </div>
    </div>
  </div>`;
}
function refreshDeviceSearch(){
  if(wizd.devState==="searching")return;
  // Прежний поиск ещё останавливается — новый начнётся после события его конца
  if(wizd.devStopping){wizd.devRestart=true;return}
  stopDeviceSearch();
  // Ищем в сети ТОГО домена, чей это список: иначе обновление в одном домене
  // приносило бы устройства, увиденные в другом.
  const did=wizd.foundDomain||wizd.domain||folderDomain(wizd.folder)||domains[0]?.id;
  wizd.devState="searching";wizd.devSearchProgress=0;wizd.devResults=[];wizd.devSelected.clear();wizd.devSelectedOnly=false;
  wizd.searchDomain=did;wizd.devStartedAt=null;wizd.devFinishedAt=null;wizd.devEndState="";wizd.devErr="";wizd.devBuf=[];
  // Сервер поиска — только сервер этого домена: окно открыли с другого места — ищем на всех серверах
  if(wizd.searchServer&&!devSearchServers(did).some(x=>x.id===wizd.searchServer))wizd.searchServer="";
  if(wizd.foundDomain)found[wizd.foundDomain]=wizd.devResults; // список домена и есть результат поиска
  const owner=wizd;
  renderDeviceWizard();
  discStart(did,{serverId:wizd.searchServer,category:wizd.searchCat}).then(d=>{
    if(wizd!==owner)return;
    owner.devStartedAt=d.startedAt||new Date().toISOString();
    // Идёт чужой поиск (409 BUSY, другой администратор или вкладка): окно показывает его сервер и категорию, а не выбранные
    const dSrv=d.serverId||"",dCat=d.category||"ip";
    if(dSrv!==(owner.searchServer||"")||dCat!==owner.searchCat){
      owner.searchServer=devSearchServers(did).some(x=>x.id===dSrv)?dSrv:"";owner.searchCat=dCat;
      toast(i18n("Другой поиск в сети домена уже идёт. Окно показывает его сервер и категорию."));
    }
    d.candidates.forEach(c=>{if(!owner.devResults.some(r=>r.id===c.id))owner.devResults.push(wizFoundRow(c))});
    owner.devSearchProgress=Math.max(owner.devSearchProgress,d.progress);
    if(d.state!=="searching"){owner.devState="done";owner.devSearchProgress=100;owner.devEndState=d.state;owner.devFinishedAt=d.finishedAt||null}
    // События, которые пришли до ответа, — теперь, с проверкой «наше ли»
    const buf=owner.devBuf||[];owner.devBuf=null;
    if(owner.devState==="searching")buf.forEach(discOnEvent);
    renderDeviceWizard();
  }).catch(e=>{if(wizd!==owner)return;owner.devState="error";owner.devErr=problemText(e);renderDeviceWizard()});
}
// Событие этого поиска, а не прежнего или чужого: до ответа на POST событие ждёт в очереди (devBuf);
// событие раньше начала поиска и находка другой категории или другого сервера — не наши
function devEventMine(m){
  if(!wizd.devStartedAt){(wizd.devBuf||(wizd.devBuf=[])).push(m);return false}
  if(m.at&&m.at<wizd.devStartedAt)return false;
  const c=m.payload&&m.payload.candidate;
  if(c&&(c.category||"ip")!==wizd.searchCat)return false;
  if(c&&wizd.searchServer&&c.serverId&&c.serverId!==wizd.searchServer)return false;
  return true;
}
// Поиск закончился, только если сервер так говорит, и это наш поиск (тот же сервер и категория)
function devSearchCheckEnd(did){
  const owner=wizd;
  API.get(`/units/${did}/discovery?limit=1000`).then(d=>{
    if(wizd!==owner||owner.searchDomain!==did||owner.devState!=="searching"||d.state==="searching")return;
    // Сервер уже держит итог другого поиска: наш кто-то заменил — для окна он остановлен
    if((d.serverId||"")!==(owner.searchServer||"")||(d.category||"ip")!==owner.searchCat){owner.devState="done";owner.devEndState="stopped";owner.devFinishedAt=d.startedAt||null;renderDeviceWizard();return}
    d.candidates.forEach(c=>{if(!owner.devResults.some(r=>r.id===c.id))owner.devResults.push(wizFoundRow(c))});
    owner.devState="done";owner.devSearchProgress=100;owner.devEndState=d.state;owner.devFinishedAt=d.finishedAt||null;
    renderDeviceWizard();
  }).catch(()=>{});
}
// Конец поиска: время окончания — из ответа сервера (Discovery.finishedAt)
function devSearchReadEnd(did){
  const owner=wizd;
  API.get(`/units/${did}/discovery?limit=1`).then(d=>{
    if(wizd!==owner||owner.searchDomain!==did||owner.devState==="searching")return;
    if(d.finishedAt)owner.devFinishedAt=d.finishedAt;
    if(d.state==="done"||d.state==="stopped")owner.devEndState=d.state;
    renderDeviceWizard();
  }).catch(()=>{});
}
// Серверы домена, с которых можно искать
function devSearchServers(did){return (domains.find(d=>d.id===did)?.servers||[]).filter(x=>!isUnallocated(x.id))}
const DEV_SEARCH_CATS=[["ip","IP-устройства"],["acfa","Устройства СКУД"],["textEvent","Источники текстовых событий"]];
// Сервер или категория изменились — консоль начинает новый поиск. Идёт поиск — консоль сначала останавливает его
function setDeviceSearchWhere(key,value){
  if(wizd[key]===value)return;
  wizd[key]=value;
  // Сервер поиска — и сервер новых устройств: хранилища в строках находок сужаются до него
  if(key==="searchServer"&&value&&planServerList().some(x=>x.id===value)){wizd.planServer=value;planSyncServer()}
  if(wizd.devState!=="searching"){refreshDeviceSearch();return}
  stopDeviceSearch();wizd.devState="done";wizd.devEndState="";wizd.devRestart=true;
  devStopOnServer(wizd,wizd.searchDomain);
  renderDeviceWizard();
}
// Остановить поиск на сервере. Новый поиск — только после события конца прежнего: иначе его находки
// и «остановлен» попали бы в новый список. Пока остановка идёт, «Обновить» ждёт её (devRestart)
function devStopOnServer(owner,did,after){
  let timer=null;
  const ended=new Promise(res=>{owner.devStopping={did,done:res};timer=setTimeout(res,2000)});
  const finish=()=>{clearTimeout(timer);owner.devStopping=null};
  API.del(`/units/${did}/discovery`)
    .then(()=>ended)
    .then(()=>{finish();if(after)after();if(wizd===owner&&owner.devRestart){owner.devRestart=false;refreshDeviceSearch()}})
    .catch(e=>{finish();owner.devRestart=false;if(wizd!==owner)return;owner.devState="error";owner.devErr=problemText(e);renderDeviceWizard()});
}
// Строка «Где искать»: сервер домена и категория оборудования
function deviceSearchWhereHtml(){
  const did=wizd.searchDomain||wizd.foundDomain||wizd.domain;
  const list=devSearchServers(did);
  const srv=`<option value="" ${wizd.searchServer?"":"selected"}>${i18n("Все серверы домена")}</option>`+list.map(x=>`<option value="${escHtml(x.id)}" ${wizd.searchServer===x.id?"selected":""}>${escHtml(locName(x))}</option>`).join("");
  const cat=DEV_SEARCH_CATS.map(([k,l])=>`<option value="${k}" ${wizd.searchCat===k?"selected":""}>${i18n(l)}</option>`).join("");
  return `<div class="dev-where">
    <label class="dev-where-f"><span>${i18n("Сервер")}</span><select id="devWhereSrv" ${onEv("change",["setDeviceSearchWhere","searchServer",onEv.value])}>${srv}</select></label>
    <label class="dev-where-f"><span>${i18n("Категория")}</span><select id="devWhereCat" ${onEv("change",["setDeviceSearchWhere","searchCat",onEv.value])}>${cat}</select></label>
    <span class="sub dev-where-hint">${i18n(wizd.searchServer?"Консоль ищет в сети этого сервера и добавляет найденное на него.":"Консоль ищет в сети всех серверов. Каждое устройство встанет на сервер, который его нашёл.")}</span>
  </div>`;
}
// Текст отказа — отдельное предложение: с большой буквы и с точкой
function devErrSentence(t){t=String(t||"").trim();if(!t)return "";t=t[0].toUpperCase()+t.slice(1);return /[.!?…]$/.test(t)?t:t+"."}
function devClock(iso){
  const d=iso?new Date(iso):null;
  return d&&!isNaN(d)?d.toLocaleTimeString(uiLang==="en"?"en-GB":"ru-RU",{hour:"2-digit",minute:"2-digit",second:"2-digit"}):"";
}
// Окончание поиска — по доле времени (Discovery.progress): прошло t при доле p — всего t·100/p
function devSearchEta(){
  const p=wizd.devSearchProgress||0,st=wizd.devStartedAt?Date.parse(wizd.devStartedAt):NaN;
  if(!(p>0&&p<100)||isNaN(st))return "";
  return devClock(new Date(st+(Date.now()-st)*100/p).toISOString());
}
// Найденное устройство → строка мастера с полями формы добавления
function wizFoundRow(c){
  const x=candRow(c);
  return{...x,added:false,addedId:null,user:"",pass:"",name:"",short:"",identifier:"",arch:devFoundArch(x),group:"",record:"motion",lat:"",lon:"",azimuth:"",discoveredName:x.name};
}
function applyFoundAuth(r){
  if(!r.user&&wizd.bulkUser)r.user=wizd.bulkUser;
  if(!r.pass&&wizd.bulkPass)r.pass=wizd.bulkPass;
}
function updateFoundDevice(id,key,value){
  const r=wizd.devResults.find(x=>x.id===id);if(!r)return;
  const was=recShowsSched(r);
  r[key]=value;
  if(key==="arch"&&!hasLinkedArchive(value))r.record="none";
  if(key==="arch"||key==="record"){
    const now=recShowsSched(r);
    wizd.appear=now&&!was?`sched:${id}`:"";wizd.schedFlip=now!==was?id:null;
    foundFieldsRepaint();wizd.appear="";wizd.schedFlip=null;devSchedFlip();
  }
}
// Столбец «Расписания» карточки: после перерисовки в прежнем состоянии — новое, с переходом ширины столбцов
function devSchedFlip(){
  const c=document.querySelector(".dev-card[data-sched-flip]");if(!c)return;
  c.removeAttribute("data-sched-flip");void c.offsetWidth;c.classList.toggle("dev-card-sched");
}
function foundVendorField(r){
  if(r.status==="bad")return `<select class="dev-inline-select" disabled ${onEv("click",onEv.stop)}><option>не определено</option></select>`;
  return comboVendorHtml(r.vendor,["changeFoundVendor",`${r.id}`],{lock:r.added||r.planned,kind:rowKind(r)});
}
function foundModelField(r){
  if(r.status==="bad")return `<select class="dev-inline-select" disabled ${onEv("click",onEv.stop)}><option>не определено</option></select>`;
  return`<div class="inline-field">${comboModelHtml(r.vendor,r.model,["updateFoundDevice",`${r.id}`,"model"],{lock:r.added||r.planned,kind:rowKind(r)})}${modelWarnHtml(r)}</div>`;
}
function changeFoundVendor(id,vendor){
  const r=wizd.devResults.find(x=>x.id===id);if(!r)return;
  vendor=vendorNorm(vendor);r.vendor=vendor;r.model=catalogModels(rowKind(r),vendor)[0]||r.model||"";renderDeviceWizard();
}
function hasLinkedArchive(arch){return!!arch}
// Нового устройства на сервере ещё нет, поэтому выбор архива — среди хранилищ
// его домена; если мастер открыт на сервере — только хранилища этого сервера
// и сетевые хранилища домена. Сервер камера получит от выбранного хранилища.
// Хранилища, куда мастер может направить запись камеры: резерв без основной записи и хранилище
// инцидентов (admits:false) сервер для archiveId не примет — их в списке нет
function wizArchList(){
  const scope=lanArchScope();if(scope)return scope;
  if(!wizd)return arch.filter(archMainOk);
  if(wizd.server)return[...serverArchives(wizd.server),...domainArchives(SERVER_DOMAIN[wizd.server])].filter(archMainOk);
  return(wizd.domain?arch.filter(a=>archDomainId(a)===wizd.domain):arch).filter(archMainOk);
}
// Какие архивы вообще можно выбрать в карточке найденного. В мастере — любые,
// а в закладке объекта выбор сужен до того, о чём эта закладка: у сервера его
// собственные тома, у архива — он сам, и тогда спрашивать уже нечего.
function lanArchScope(){
  if(!wizd||!wizd.lanOwner)return null;
  const n=find(wizd.lanOwner)?.n;
  if(!lanHost(n)||lanIsFolder(n))return null;
  return lanTargets(n);   // у домена это его архивы, у сервера — его тома
}
// Закладка архива — про этот архив: выбирать нечего, даже если у сервера их
// несколько. У сервера выбор остаётся, просто сужен до его томов.
function lanArchFixed(){
  if(!wizd||!wizd.lanOwner)return null;
  const n=find(wizd.lanOwner)?.n;
  return lanIsArch(n)?n:null;
}
const REC_MODES_ALL=[["none","Нет"],["always","Всегда"],["motion","По движению"],["sched","По расписанию"],["replica","Репликация"],["backup","Резерв при сбое"]];
// Что система умеет — enum recordMode видов камеры (autoRefLists); backup бывает только в строке дополнительного архива
let refRecModes=REC_MODES_ALL.map(x=>x[0]);
function refRecModesSet(v){return refRecModes=v}
function recModes(){return REC_MODES_ALL.filter(([v])=>v!=="backup"&&refRecModes.includes(v))}
function recModesOf(a){const m=archSpec(a).recordModes;return REC_MODES_ALL.filter(([v])=>m.includes(v)&&refRecModes.includes(v))}
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({changeFoundVendor,devFacet,devFacetClear,devFacetMore,refreshDeviceSearch,setDeviceFilter,setDeviceMode,
  setDeviceSearchWhere,setDeviceTemplate,setDeviceTplFilter,setDevIp,toggleDeviceFiltPop,toggleDeviceModePop,
  toggleDeviceSelectedOnly,updateFoundDevice});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {CHEV_BTN,DEVICE_STATUS_LABELS,i18n,locName,lu,onEv,onReg,typeLater,uiLang} from "./boot.js";
import {API,domains} from "./data-kinds.js";
import {problemText} from "./schema-forms.js";
import {arch,archDomainId,archMainOk,archSpec,domainArchives,folderDomain,SERVER_DOMAIN,
  serverArchives} from "./system-model.js";
import {find,isUnallocated,srv} from "./automation-server.js";
import {escHtml,matchWords,queryWords,toast} from "./nav-toasts.js";
import {lanHost} from "./export-template.js";
import {candRow,discOnEvent,discStart,found,vis} from "./tree-slices.js";
import {foundFieldsRepaint,lanIsArch,lanIsFolder,lanTargets} from "./tables.js";
import {facetHit,facetRowsHtml} from "./detectors.js";
import {deviceTemplates,exactDeviceDuplicate,stopDeviceSearch,wizd,ws} from "./journal.js";
import {catalogModels,ipv4Num,modelWarnHtml,recShowsSched,rowKind,vendorNorm,wizFiltPaint} from "./device-add.js";
import {comboModelHtml,comboVendorHtml} from "./combo.js";
import {devFoundArch,faFolder,planServerList,planSyncServer} from "./device-plan.js";
import {renderDeviceWizard} from "./add-wizard.js";
import {bulkScopeFlip,bulkScopeSnap} from "./bulk-ops.js";
export {applyFoundAuth,changeFoundVendor,DEV_DIMS,DEV_SCOPE,DEV_SEARCH_CATS,devAddedActionsHtml,devClock,devDoneIcon,
  devErrSentence,devEventMine,devFacet,devFacetClear,devFacetMore,devFacetOn,devFacetPaint,devFilterBlockHtml,
  devFilterHot,devGoBtn,devGoIcon,deviceAddModes,deviceAddParamsHtml,deviceFilterMatch,deviceProfileButtonLabel,
  deviceSearchWhereHtml,deviceSelectedOnlyActive,deviceWizardTitle,devIpErrors,devRowActions,devRowsBase,
  devRowsInRange,devRowsSearched,devSchedFlip,devSearchCheckEnd,devSearchEta,devSearchReadEnd,devSearchServers,
  devStopOnServer,foundModelField,foundVendorField,hasLinkedArchive,lanArchFixed,lanArchScope,listDeviceResults,
  onDeviceFiltOutside,pruneSelectionToVisible,REC_MODES_ALL,recModes,recModesOf,refRecModes,refRecModesSet,
  refreshDeviceSearch,setDeviceFilter,setDeviceMode,setDeviceSearchWhere,setDeviceSelectedOnly,setDeviceTemplate,
  setDeviceTplFilter,setDevIp,templateCameraLabel,toggleDeviceFiltPop,toggleDeviceModePop,toggleDeviceSelectedOnly,
  updateFoundDevice,visibleDeviceResults,wizArchList,wizFoundRow};
