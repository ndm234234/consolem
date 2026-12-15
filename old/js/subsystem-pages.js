// ── Своя страница подсистемы: рамка и протокол setup/1 ──
// Вид с setupUi.mode: iframe показывает в карточке свою страницу подсистемы (api/SETUP-UI.md, шаг 1). Страница заменяет
// вкладки вида, вкладки механизма (SUI_MECH_TABS) остаются. Одна рамка на страницу консоли живёт в постоянном #suiDock
// (position: fixed) вне #main: перенос iframe в DOM перезагружает его, поэтому перерисовка карточки рамку не трогает.
// В карточке — только место [data-sui-slot] нужной высоты; suiPlace() ставит док поверх места и обрезает его по видимой
// части прокрутки. Нет места (вкладка «Доступ», «Все параметры») — док скрыт, рамка жива, пока открыт тот же объект.
// Правило стенда (не протокол): тестовая страница стенда — относительный адрес или адрес под api/plugins/ на происхождении
// консоли (у консоли с диска — только адрес под api/plugins/) — star: отправка с "*", приём с "null". Другой адрес на
// происхождении консоли — сбой.
// Рамка на http того же происхождения — без allow-same-origin; консоль с диска даёт allow-same-origin, иначе Chrome
// не загружает скрипты страницы с диска
const SUI_PROTO="setup/1",SUI_READY_MS=10000,SUI_FLUSH_MS=2000,SUI_APPLY="button",SUI_MECH_TABS=new Set(["acc"]);
const SUI_THEME_TOKENS=["--one-canvas","--one-surface","--one-surface-muted","--one-fg","--one-fg-muted","--one-border","--one-border-strong","--one-accent","--one-accent-on","--one-danger","--one-focus-ring","--one-control-bg","--one-control-hover","--one-radius-control"];
// Высота места до первого height и пределы значения height (правило консоли, не протокола)
const SUI_H0=320,SUI_HMIN=80,SUI_HMAX=20000;
let suiFrame=null,suiGen=0,suiTimer=0,suiRo=null,suiRoEl=null;
// Описание страницы вида узла: ступень 1 (screenPageStep) дала "page"
function suiKindOf(n){const k=nodeKind(n);return n&&screenPageStep(k)==="page"?KINDS.get(k).setupUi:null}
// Страница у этого объекта: вид со страницей, отметка setupUi в Unit.capabilities (право view), полная запись
function suiOn(n){return!!n&&!n._row&&!!suiKindOf(n)&&(n._caps||[]).includes("setupUi")}
// Страница этого объекта не загрузилась: карточка показывает причину и форму по схеме. Рамка другого объекта — «ещё нет»
function suiFailed(n){return!!n&&!!suiFrame&&suiFrame.uid===n.id&&suiFrame.state==="failed"}
// Карточка показывает страницу: страница есть, не сбой, не «Все параметры»
function suiPage(n){return suiOn(n)&&!suiFailed(n)&&!cardFormAll(n)}
// Узел открытой карточки «Оборудования»; выборка и список детекторов — не карточка
function suiCardNode(){
  if(!["hw","dev","srvs"].includes(app)||(bulkActive()&&!bulkPeek)||detListOn())return null;
  return find(sel)?.n||null;
}
function suiCardHtml(n){
  const f=suiFrame&&suiFrame.uid===n.id?suiFrame:null,h=f?.h??SUI_H0;
  const wait=f?.ready?"":`<span class="sub">${i18n("Консоль загружает страницу подсистемы…")}</span>`;
  const ro=f?.readOnly?`<div class="nt" data-sui-ro>${i18n("У вас есть только право на просмотр, поэтому консоль не применит изменения на странице.")}</div>`:"";
  return schemaHeadHtml(n,KINDS.get(nodeKind(n)))+ro+`<div class="sui-slot" data-sui-slot style="height:${h}px">${wait}</div>`+suiErrsHtml(f)+unitActionsHtml(n)+schemaStateHtml(n)+ruleUsesFor(n);
}
// Ручной экран при сбое показывает свои вкладки, объект по схеме — форму по схеме вида
function suiFailHtml(n){
  const why=suiFrame?.why||"";
  const what=isSchemaNode(n)?"Страница подсистемы недоступна, поэтому консоль показывает все параметры по схеме вида.":"Страница подсистемы недоступна, поэтому консоль показывает обычные вкладки объекта.";
  return`<div class="nt err" data-sui-fail><div>${i18n(what)}</div>${why?`<div>${i18n("Причина")}: ${escHtml(why)}</div>`:""}<div style="margin-top:8px"><button type="button" class="btn s" data-sui-retry ${onEv("click",["suiRetry"])}>${i18n("Загрузить страницу снова")}</button></div></div>`;
}
// Док рамки: создаётся один раз, вне #main. Прокрутка карточки и смена размера окна двигают док вместе с местом
function suiDock(){
  let d=document.getElementById("suiDock");
  if(d)return d;
  d=document.createElement("div");d.id="suiDock";d.className="sui-dock sui-off";
  document.body.appendChild(d);
  document.getElementById("main")?.addEventListener("scroll",suiPlace,true);
  window.addEventListener("resize",suiPlace);
  return d;
}
function suiPlace(){
  const dock=document.getElementById("suiDock");if(!dock)return;
  const slot=suiFrame?.el?document.querySelector("#main [data-sui-slot]"):null;
  if(suiRoEl!==slot){suiRo?.disconnect();suiRo=null;suiRoEl=slot;if(slot&&window.ResizeObserver){suiRo=new ResizeObserver(()=>suiPlace());suiRo.observe(slot)}}
  // Места нет (другая вкладка, «Все параметры»): док скрыт (visibility hidden, высота 0), рамка в нём жива. Не display none:
  // в скрытой так рамке страница не теряет раскладку и высоту, и после возврата док снова берёт высоту suiFrame.h
  if(!slot){dock.classList.add("sui-off");dock.style.height="0px";return}
  const r=slot.getBoundingClientRect(),v=slot.closest(".sc")?.getBoundingClientRect()||r;
  // Высота — целевая (suiFrame.h), а не текущая: место и док меняют высоту одним переходом CSS
  const h=suiFrame.h??SUI_H0;
  // Возврат из скрытого дока: высота — сразу, без перехода от 0
  const back=dock.style.height==="0px";
  if(back)dock.style.transition="none";
  Object.assign(dock.style,{left:r.left+"px",top:r.top+"px",width:r.width+"px",height:h+"px"});
  if(back){void dock.offsetHeight;dock.style.transition=""}
  const t=Math.max(0,v.top-r.top),b=Math.max(0,r.top+h-v.bottom),l=Math.max(0,v.left-r.left),rt=Math.max(0,r.right-v.right);
  dock.style.clipPath=`inset(${t}px ${rt}px ${b}px ${l}px)`;
  dock.classList.toggle("sui-off",t+b>=h||l+rt>=r.width);
  dock.classList.toggle("sui-wait",!suiFrame.ready);
}
// После каждой paintMain: страницы нет — рамку убрать; другой объект или язык — открыть заново; потом место
function suiSync(){
  // Страница раздела (js/section-pages.js): объекта и черновика нет, сверять нечего
  const sec=secOf(app);
  if(sec){
    if(suiFrame&&(suiFrame.section!==sec.id||suiFrame.lang!==uiLang))suiClose();
    if(!suiFrame)suiOpenSection(sec);
    suiPlace();
    return;
  }
  const n=suiCardNode();
  if(!suiOn(n)){if(suiFrame)suiClose();return}
  if(suiFrame&&(suiFrame.uid!==n.id||suiFrame.lang!==uiLang))suiClose();
  if(!suiFrame)suiOpen(n);
  suiPlace();
  suiReconcile(n);
}
// Происхождение строкой (https://host:port); не адрес — null
function suiOriginOf(s){try{return new URL(String(s)).origin}catch(e){return null}}
// Адрес страницы — всегда из POST /units/{uid}/setup-ui: бэкенд дописывает объект, язык и разовый ключ. Ответ для
// прежнего объекта (другой sel или устаревший gen) — пропуск: рамки у нового объекта он не создаёт
function suiOpen(n){
  const uid=n.id;
  return suiOpenAt({uid,kind:nodeKind(n),section:null},suiKindOf(n),`/units/${encodeURIComponent(uid)}/setup-ui`,()=>sel===uid);
}
// Страница раздела: uid и вида нет, адрес — из POST /sections/{sectionId}/setup-ui
function suiOpenSection(sec){
  return suiOpenAt({uid:null,kind:null,section:sec.id},sec.setupUi,`/sections/${encodeURIComponent(sec.id)}/setup-ui`,()=>secOf(app)?.id===sec.id);
}
// own — чья рамка {uid, kind, section}, su — описание страницы, path — путь адреса, here — человек ещё на этом месте
async function suiOpenAt(own,su,path,here0){
  const uid=own.uid,gen=++suiGen;
  suiFrame={...own,el:null,win:null,url:null,origin:null,star:false,lang:uiLang,state:"loading",ready:false,why:null,readOnly:false,
    fields:null,invalid:null,pageDraft:{},unitVersion:uid?hwVer.get(uid)??null:null,seq:0,flushWait:new Map(),applying:null,applyQ:null,gen,h:null};
  const live=()=>!!suiFrame&&suiFrame.gen===gen&&here0();
  // Срок ready считается с запроса адреса: зависший POST /setup-ui тоже кончается сбоем, а не вечной загрузкой
  clearTimeout(suiTimer);
  suiTimer=setTimeout(()=>{if(suiFrame&&suiFrame.gen===gen&&!suiFrame.ready)suiFail(i18n("Страница не ответила за 10 секунд"))},SUI_READY_MS);
  let link;
  try{link=await API.post(path,{})}
  catch(e){if(live())suiFail(problemText(e));return}
  if(!live())return;
  const raw=link&&typeof link.url==="string"?link.url.trim():"",bad=i18n("Сервер прислал адрес, который консоль не открывает");
  if(!raw)return suiFail(i18n("Сервер не выдал адрес страницы"));
  if(/^(javascript|data|vbscript):/i.test(raw))return suiFail(bad);
  let url;try{url=new URL(raw,document.baseURI)}catch(e){return suiFail(bad)}
  if(!/^(https?|file):$/.test(url.protocol))return suiFail(bad);
  // Правило стенда — только для тестовой страницы стенда: относительный адрес или адрес под api/plugins/ на происхождении
  // консоли (у консоли с диска — на диске). Другой адрес на происхождении консоли или подсказка origin, равная ему, — сбой:
  // такая страница в рамке с allow-same-origin получила бы доступ к консоли
  const fileHere=location.protocol==="file:";
  const here=u=>u.protocol==="file:"?fileHere:(u.origin!=="null"&&u.origin===location.origin);
  const rel=!/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(raw);
  // Консоль с диска даёт рамке allow-same-origin, а под --allow-file-access-from-files (check_ui, check_stand) любой файл
  // с allow-same-origin читает консоль: там star — только под api/plugins/, адрес после разбора (без «..»)
  const plug=url.href.startsWith(new URL("api/plugins/",document.baseURI).href);
  const star=here(url)&&(fileHere?plug:rel||plug);
  const hint=link.origin||su?.origin||"";
  let hintHere=false;
  if(hint){try{hintHere=here(new URL(String(hint)))}catch(e){}}
  if(!star&&(here(url)||hintHere))return suiFail(i18n("У страницы подсистемы то же происхождение, что у консоли, поэтому консоль не открывает страницу."));
  const origin=suiOriginOf(hint||url.href);
  if(!star&&(!origin||origin==="null"))return suiFail(bad);
  Object.assign(suiFrame,{url:url.href,origin,star,readOnly:!!link.readOnly});
  const el=document.createElement("iframe");
  el.setAttribute("sandbox",star&&!fileHere?"allow-scripts allow-forms":"allow-scripts allow-forms allow-same-origin");
  el.title=i18n("Страница подсистемы");   // у iframe title — доступное имя рамки, а не подсказка: остаётся title
  el.src=url.href;
  suiDock().appendChild(el);
  suiFrame.el=el;suiFrame.win=el.contentWindow;
  suiPlace();
}
function suiClose(){
  clearTimeout(suiTimer);suiTimer=0;
  if(suiFrame){bridgeDrop(suiFrame);suiFrame.el?.remove();suiFrame.flushWait.forEach(r=>r(false))}
  suiFrame=null;
  suiPlace();
}
// Сбой: рамку убрать, причину запомнить; карточка покажет форму по схеме и «Загрузить страницу снова»
function suiFail(why){
  if(!suiFrame)return;
  clearTimeout(suiTimer);suiTimer=0;
  bridgeDrop(suiFrame);
  suiFrame.el?.remove();
  Object.assign(suiFrame,{el:null,win:null,state:"failed",ready:false,why:String(why||"")});
  suiPlace();
  if(suiFrame.section)suiSecPaint(suiFrame);
  else if(suiCardNode()?.id===suiFrame.uid)gear();
}
// Экран раздела — заново, если человек ещё в нём
function suiSecPaint(f){if(secOf(app)?.id===f.section)secUI()}
// Новый адрес и новая загрузка: suiSync после gear() открывает страницу заново
function suiRetry(){suiClose();if(secOf(app))secUI();else gear()}
// Единственная отправка странице: только окну рамки и только на её происхождение (у стенда — "*")
let suiPost=function(type,data){
  const f=suiFrame;if(!f?.win)return;
  try{f.win.postMessage({proto:SUI_PROTO,type,...data},f.star?"*":f.origin)}catch(e){console.warn("suiPost",e)}
};
function suiPostSet(f){return suiPost=f}
// host шага 2: bridge — мост к механизму (раздел ниже)
let suiHostInfo=function(){return{proto:SUI_PROTO,apply:SUI_APPLY,bridge:bridgeHostInfo(!!suiFrame?.readOnly,!!suiFrame?.section)}};
function suiHostInfoSet(f){return suiHostInfo=f}
function suiTheme(){
  const cs=getComputedStyle(document.documentElement),tokens={};
  SUI_THEME_TOKENS.forEach(t=>{const v=cs.getPropertyValue(t).trim();if(v)tokens[t]=v});
  return{mode:document.documentElement.dataset.theme==="light"?"light":"dark",tokens};
}
// Объект для страницы: у объекта по схеме свойства — снимок «до» черновика, у ручного экрана — как их отдал сервер
function suiUnitOf(n){
  const base=cardBase&&cardBase.id===n.id?cardBase.snap:null;
  const props=isSchemaNode(n)?(base?.props||n.props||{}):(unitProps.get(n.id)||{});
  const u={uid:n.id,kind:nodeKind(n),name:String(n.name??""),version:String(hwVer.get(n.id)??""),properties:cardClone(props)};
  if(n._st)u.status=cardClone(n._st);
  return u;
}
// JSON Merge Patch от a к b — тот же помощник, что у детекторов (dwPropsPatch(now, was)), значения — копией
function suiDiff(a,b){return cardClone(dwPropsPatch(b||{},a||{}))}
// Черновик карточки как правка к unit.properties: у объекта по схеме — n.props, у ручного экрана — n.xprops
function suiDraftOf(n){
  const base=cardBase&&cardBase.id===n.id?cardBase.snap:null;
  if(!base)return{};
  if(isSchemaNode(n))return suiDiff(base.props||{},n.props||{});
  // Снимок «до» мог быть снят до первого xpropsEnsure: тогда черновик «до» пуст
  return suiDiff(base.xprops||{},n.xprops||{});
}
function suiInitMsg(n){return{uid:n.id,kind:nodeKind(n),lang:uiLang,theme:suiTheme(),readOnly:!!suiFrame?.readOnly,unit:suiUnitOf(n),draft:suiDraftOf(n),host:suiHostInfo()}}
function suiInitSend(n){const f=suiFrame,m=suiInitMsg(n);suiPost("init",m);f.unitVersion=hwVer.get(f.uid)??null;f.pageDraft=m.draft}
// ready пришёл, а полной записи объекта в кэше нет (по http — после test.reset или stream.reset, пока данные
// перечитываются): объект — из GET /units/{uid}. Ответ для другой рамки (gen) — пропуск. Узел за это время пришёл
// в кэш — init из него, как обычно; нет — из ответа сервера, черновика у такого объекта нет. Чтение не удалось — сбой
// с причиной: карточка покажет её и «Загрузить страницу снова»
async function suiInitLoad(f){
  const gen=f.gen,live=()=>suiFrame===f&&f.gen===gen&&f.ready;
  let u;
  try{u=await API.get(`/units/${encodeURIComponent(f.uid)}`)}
  catch(e){if(live())suiFail(problemText(e));return}
  if(!live())return;
  const n=find(f.uid)?.n;
  if(n&&!n._row)return suiInitSend(n);
  u=u||{};
  const unit={uid:f.uid,kind:u.kind||f.kind,name:String(u.name??""),version:String(u.version??""),properties:cardClone(u.properties||{})};
  if(u.status)unit.status=cardClone(u.status);
  suiPost("init",{uid:f.uid,kind:unit.kind,lang:uiLang,theme:suiTheme(),readOnly:!!f.readOnly,unit,draft:{},host:suiHostInfo()});
  f.unitVersion=u.version??null;f.pageDraft={};
}
// JSON Merge Patch (RFC 7396): null снимает ключ, объект сливается по ключам, остальное заменяет целиком. base не меняется
function suiMerge(base,patch){
  const obj=x=>!!x&&typeof x==="object"&&!Array.isArray(x);
  if(!obj(patch))return cardClone({v:patch}).v;
  const out=obj(base)?cardClone(base):{};
  Object.keys(patch).forEach(k=>{if(patch[k]===null)delete out[k];else out[k]=suiMerge(out[k],patch[k])});
  return out;
}
// Ключи правки, которые консоль не берёт (Р10): нет в схеме вида, readOnly, x-transient. console.warn — один раз на ключ
const suiWarned=new Set();
function suiDraftClean(n,patch){
  const ps=KINDS.get(nodeKind(n))?.schema?.properties||{},out={};
  Object.keys(patch).forEach(k=>{
    const p=Object.prototype.hasOwnProperty.call(ps,k)?ps[k]:null;
    const why=!p?"нет в схеме вида":p.readOnly?"readOnly":p["x-transient"]?"x-transient":"";
    if(!why){out[k]=cardClone({v:patch[k]}).v;return}
    const key=nodeKind(n)+"/"+k;
    if(!suiWarned.has(key)){suiWarned.add(key);console.warn(`setup/1: консоль не берёт поле «${k}» из правки страницы: ${why}`)}
  });
  return out;
}
// Правка страницы — в черновик карточки: у объекта по схеме n.props = снимок + правка, у ручного экрана n.xprops = правка
function suiDraftApply(n,patch){
  const clean=suiDraftClean(n,patch);
  cardEnsureBase(n);
  const base=cardBase&&cardBase.id===n.id?cardBase.snap:null;
  if(isSchemaNode(n))n.props=suiMerge(base?.props||{},clean);
  else n.xprops={...clean};
  // Новая правка — старые ошибки сервера к ней не относятся: список уходит и с экрана
  if(suiFrame){suiFrame.errs=null;document.querySelector("#main [data-sui-errs]")?.remove()}
  setD(true);
  cardFootRefresh();
  if(suiFrame)suiFrame.pageDraft=suiDraftOf(n);
}
// Перед планом: страница отдаёт неотправленный ввод (flush → flushed). Нет ответа за SUI_FLUSH_MS — план по тому, что пришло
function suiFlush(){
  const f=suiFrame;if(!f?.win)return Promise.resolve(false);
  const seq=++f.seq;
  return new Promise(res=>{
    const t=setTimeout(()=>{if(f.flushWait.delete(seq)){toast("Страница не ответила за 2 секунды. Консоль применит изменения, которые страница прислала раньше.");res(false)}},SUI_FLUSH_MS);
    f.flushWait.set(seq,ok=>{clearTimeout(t);f.flushWait.delete(seq);res(ok)});
    suiPost("flush",{seq});
  });
}
// Причина, по которой «Показать план» неактивна; пусто — можно
function suiFootBlock(){
  const f=suiFrame;
  if(f&&f.uid===sel&&f.ready&&f.invalid)return i18n("Страница нашла ошибку ввода. Чтобы показать план, исправить ошибку на странице.");
  return"";
}
// Сервер отказал: Problem — странице; ошибки полей, которых страница не показывает, — список под местом
function suiErrors(n,problem){
  const f=suiFrame;if(!f||f.uid!==n.id)return;
  const errors=(problem.errors||[]).map(e=>{const x={code:String(e.code||"VALIDATION_FAILED")};if(typeof e.field==="string")x.field=e.field;if(e.params&&typeof e.params==="object")x.params=e.params;return x});
  const pr={code:String(problem.code||"VALIDATION_FAILED"),message:String(problem.message||"")};
  if(typeof problem.field==="string")pr.field=problem.field;
  if(problem.params&&typeof problem.params==="object"&&!Array.isArray(problem.params))pr.params=cardClone(problem.params);
  if(problem.current&&typeof problem.current==="object"&&!Array.isArray(problem.current))pr.current=cardClone(problem.current);
  if(errors.length)pr.errors=errors;
  suiPost("errors",{problem:pr});
  const ps=KINDS.get(nodeKind(n))?.schema?.properties||{},seen=new Set();
  f.errs=errors.filter(e=>e.field&&!(f.fields||[]).includes(e.field)).map(e=>sfPointer(e.field)).filter(k=>!seen.has(k)&&seen.add(k)).map(k=>propLabel(ps[k],k));
  if(!f.errs.length)f.errs=null;
}
function suiErrsHtml(f){
  if(!f?.errs?.length)return"";
  return`<div class="nt err" data-sui-errs><div>${i18n("Сервер не примет поля, которых нет на странице. Чтобы исправить их, открыть «Все параметры».")}</div><ul>${f.errs.map(x=>`<li>${escHtml(x)}</li>`).join("")}</ul><button type="button" class="btn s" ${onEv("click",["formAllSet",true])}>${i18n("Все параметры")}</button></div>`;
}
// Конец очереди «Применить» этой рамки: без отказов — объект с сервера и applied. С отказами — сверка suiReconcile:
// черновик остался, поэтому странице уходит draft (часть правки уже записана) или ничего; отказ показывает отчёт очереди
function suiQueueDone(q){
  const f=suiFrame;if(!f||f.applyQ!==q)return;
  f.applyQ=null;
  // Шаг 2: черновик с шагами моста — свой итог (bridgeQueueDone)
  if(q.bridgeSteps?.length){bridgeQueueDone(f,q).catch(e=>{console.warn("setup/1: итог «Применить» с шагами моста",e);if(f.applying)f.applying=null});return}
  const bad=q.fail+q.steps.reduce((k,s)=>k+s.ops.filter(o=>o.state==="cancel").length,0);
  if(bad){f.applying=null;suiSync();return}
  // Объект не прочитан — applied уйдёт с тем, что уже лежит в кэше; ошибку видно в консоли
  API.get(`/units/${encodeURIComponent(f.uid)}`).then(u=>{hwApplyUnit(u);hwVer.set(u.uid,u.version)}).catch(e=>console.warn(`setup/1: GET /units/${f.uid} после «Применить» не прошёл`,e)).then(()=>{
    if(suiFrame!==f)return;
    f.applying="ok";suiSync();
  });
}
// Сверка после перерисовки (Р9): своё «Применить» — applied; объект изменился, черновик пуст — revert;
// черновик изменили вне страницы — draft, опустел — revert. Пока очередь «Применить» идёт — ждать
function suiReconcile(n){
  const f=suiFrame;
  if(!f||f.uid!==n.id||!f.ready||f.applying==="run")return;
  // Шаг 2: шаги моста — часть черновика: draft несёт их в steps, пустой черновик — без правки и без шагов
  const steps=bridgeStepsOf(n);
  const ver=hwVer.get(n.id)??null,draft=suiDraftOf(n),empty=!Object.keys(draft).length&&!steps.length,
    same=JSON.stringify(draft)===JSON.stringify(f.pageDraft||{})&&JSON.stringify(steps)===JSON.stringify(f.pageSteps||[]);
  const sendDraft=()=>{suiPost("draft",steps.length||f.pageSteps?.length?{patch:draft,steps}:{patch:draft});f.pageSteps=steps};
  // Черновик пуст — ошибки сервера к нему больше не относятся
  if(empty&&f.errs){f.errs=null;document.querySelector("#main [data-sui-errs]")?.remove()}
  if(ver!==f.unitVersion){
    if(f.applying==="ok"){f.applying=null;suiPost("applied",{unit:suiUnitOf(n)});f.invalid=null}
    else if(empty)suiRevert(n);
    else{if(!same){sendDraft();f.pageDraft=draft}return}
    f.unitVersion=ver;f.pageDraft={};
    return;
  }
  // Версия та же: «Применить» ничего не записал (сервер вернул ту же версию), поэтому applied не уходит, а отметка
  // applying снимается. Страница держит свой ввод, черновик консоли его повторяет
  f.applying=null;
  if(same)return;
  if(empty)suiRevert(n);else sendDraft();
  f.pageDraft=draft;
}
// revert: страница показывает unit заново, поэтому её ошибка ввода больше не держит «Показать план»
function suiRevert(n){
  const f=suiFrame;if(!f)return;
  // Шаг 2: черновик пуст — шагов моста тоже нет
  suiPost("revert",{unit:suiUnitOf(n),steps:[]});
  f.invalid=null;f.pageSteps=[];
}
// «Сбросить» в карточке со страницей: revert странице всегда, даже если консоль ещё не получила её ввод (только invalid)
function suiResetPage(){
  const f=suiFrame,n=f&&f.uid===sel?find(sel)?.n:null;
  if(!n||!f.ready||f.applying==="run")return;
  suiRevert(n);
  f.pageDraft={};f.unitVersion=hwVer.get(n.id)??null;f.errs=null;
}
// Сообщения страницы по type; шаг 2 — свои (часть 06)
const SUI_ON={
  ready(d){
    const f=suiFrame;
    clearTimeout(suiTimer);suiTimer=0;
    f.state="ready";f.ready=true;
    f.fields=Array.isArray(d.fields)?d.fields.filter(x=>typeof x==="string"&&x.startsWith("/properties/")):null;
    if(f.section){suiPost("init",{section:f.section,lang:uiLang,theme:suiTheme(),readOnly:!!f.readOnly,host:suiHostInfo()});suiSecPaint(f);return}
    const n=find(f.uid)?.n;
    if(n&&!n._row)suiInitSend(n);else suiInitLoad(f);
    if(suiCardNode()?.id===f.uid)gear();else suiPlace();
  },
  // Правка страницы — весь черновик. Только просмотр — пропуск (Review Focus 5)
  change(d){
    const f=suiFrame;
    if(!f.ready||f.readOnly||f.section||!d.patch||typeof d.patch!=="object"||Array.isArray(d.patch))return;
    const n=find(f.uid)?.n;if(!n||n._row)return;
    suiDraftApply(n,d.patch);
  },
  invalid(d){
    const f=suiFrame;
    if(f.section)return;
    const fields=Array.isArray(d.fields)?d.fields.filter(x=>typeof x==="string"):[];
    f.invalid=fields.length?{fields,message:typeof d.message==="string"?d.message:""}:null;
    cardFootRefresh();
  },
  flushed(d){suiFrame.flushWait.get(d.seq)?.(true)},
  height(d){
    if(typeof d.px!=="number"||!isFinite(d.px))return;
    const h=Math.round(Math.min(SUI_HMAX,Math.max(SUI_HMIN,d.px)));
    suiFrame.h=h;
    const s=document.querySelector("#main [data-sui-slot]");if(s)s.style.height=h+"px";
    suiPlace();
  },
};
// Приём: только от окна рамки, только с её происхождения (у стенда — "null"), только proto setup/1; незнакомое — пропуск
function suiOnMessage(e){
  const f=suiFrame;
  if(!f||!f.win||e.source!==f.win||e.origin!==(f.star?"null":f.origin))return;
  const d=e.data;
  if(!d||typeof d!=="object"||d.proto!==SUI_PROTO||!Object.prototype.hasOwnProperty.call(SUI_ON,d.type))return;
  SUI_ON[d.type](d);
}
onListen(import.meta.url,window,"message",suiOnMessage);
// ── Своя страница подсистемы: мост к механизму (шаг 2) ──
// Шаг 2 (api/SETUP-UI.md, «Шаг 2: мост к механизму»): страница просит консоль выполнить операцию контракта, call → result.
// Что открыто, говорит разметка x-bridge операции в api/openapi.json: read и act консоль выполняет сразу своим токеном
// и с правами человека, draft — шаг черновика. Нет разметки — NOT_SUPPORTED. Права консоль не пересчитывает: отказ
// сервера уходит странице как есть. Ответ уходит только той рамке, что спросила (bridgePost); рамка закрылась или
// не загрузилась — ответа нет, диалог её команды закрыт (bridgeDrop из suiClose и suiFail)
const BRIDGE_CALLS_MAX=8,BRIDGE_SUBS_MAX=16,BRIDGE_MESSAGES=["call","subscribe","unsubscribe","navigate","confirm"];
// Команды, которым консоль даёт idempotencyKey, если страница его не дала
const BRIDGE_KEYED=new Set(["runUnitAction","runKindAction","startDiscovery"]);
// Тексты отказа моста (problem.message) по коду
const BRIDGE_TEXT={
  NOT_SUPPORTED:"Консоль не выполняет эту операцию для страницы.",
  VALIDATION_FAILED:"Параметр не подходит к описанию операции.",
  PERMISSION_DENIED:"Страница открыта только для просмотра, поэтому консоль не принимает шаги черновика.",
  BUSY:"Страница отправила больше вызовов, чем разрешает предел.",
  CANCELLED:"Пользователь отказался в диалоге консоли.",
  UPSTREAM_UNAVAILABLE:"Нет связи с сервером.",
};
// Карта operationId → {api, method, path, bridge, pathNames, query, body} из описаний API. api — чьё описание:
// config (api/openapi.json) или video (когда у API видео появится своё описание). Пути /test/* моста не получают никогда
function bridgeOpsBuild(specs){
  const out=new Map();
  (specs||[]).forEach(({api,spec})=>{
    Object.entries(spec?.paths||{}).forEach(([path,item])=>{
      if(!item||typeof item!=="object")return;
      const common=Array.isArray(item.parameters)?item.parameters:[];
      ["get","put","post","patch","delete"].forEach(m=>{
        const o=item[m];
        if(!o||typeof o!=="object"||typeof o.operationId!=="string")return;
        const ps=[...common,...(Array.isArray(o.parameters)?o.parameters:[])].filter(p=>p&&typeof p.name==="string");
        const b=o["x-bridge"];
        out.set(o.operationId,{api,method:m.toUpperCase(),path,bridge:!path.startsWith("/test/")&&["read","act","draft"].includes(b)?b:null,
          pathNames:ps.filter(p=>p.in==="path").map(p=>p.name),query:new Set(ps.filter(p=>p.in==="query").map(p=>p.name)),body:!!o.requestBody});
      });
    });
  });
  return out;
}
let BRIDGE_OPS=bridgeOpsBuild([{api:"config",spec:window.CONSOLEM_OPENAPI}]);
// Операции для init.host.bridge.ops: размеченные и объявленные системой (can); только просмотр — без draft;
// страница раздела — без draft и без журнала
function bridgeOpsShown(readOnly,section){
  const out={};
  BRIDGE_OPS.forEach((d,op)=>{if(d.bridge&&can(op)&&!((readOnly||section)&&d.bridge==="draft")&&!(section&&BRIDGE_JOURNAL.has(op)))out[op]=d.bridge});
  return out;
}
// init.host.bridge: сообщения — только те, что консоль уже принимает (SUI_ON). Предел объектов подписок — на одно место
// меньше предела наблюдения потока: это место занимает открытый объект
function bridgeHostInfo(readOnly,section){
  return{ops:bridgeOpsShown(readOnly,section),messages:BRIDGE_MESSAGES.filter(t=>typeof SUI_ON[t]==="function"),
    limits:{calls:BRIDGE_CALLS_MAX,subscriptions:BRIDGE_SUBS_MAX,watch:Math.max(0,LIM.watchMax-1)}};
}
// Отказ: status 0 — отказ самого моста без запроса. extra — field, params, message
function bridgeFail(id,status,code,extra){
  const x=extra||{},problem={code,message:String(x.message||i18n(BRIDGE_TEXT[code]||BRIDGE_TEXT.NOT_SUPPORTED))};
  if(typeof x.field==="string")problem.field=x.field;
  if(x.params&&typeof x.params==="object")problem.params=x.params;
  return{id,ok:false,status,problem};
}
// Problem сервера — странице в форме Problem: code, message, field?, params?, current?, errors[]?
function bridgeProblem(b,status){
  const p=b&&typeof b==="object"&&!Array.isArray(b)?b:{};
  const out={code:String(p.code||(status===404?"NOT_FOUND":"INTERNAL")),message:String(p.message||"")};
  if(typeof p.field==="string")out.field=p.field;
  const obj=v=>!!v&&typeof v==="object"&&!Array.isArray(v);
  if(obj(p.params))out.params=cardClone(p.params);
  if(obj(p.current))out.current=cardClone(p.current);
  if(Array.isArray(p.errors))out.errors=p.errors.filter(obj).map(e=>{const x={code:String(e.code||"VALIDATION_FAILED")};if(typeof e.field==="string")x.field=e.field;if(obj(e.params))x.params=cardClone(e.params);return x});
  return out;
}
// Запрос по описанию операции. Параметр пути — encodeURIComponent: "../test/reset" не ведёт на другой путь. Остальные
// параметры — только объявленные in: query; список — через запятую. Нет параметра пути или параметр незнакомый —
// исключение {code: "VALIDATION_FAILED", field: "/params/<имя>"}
function bridgeRequest(op,params,body){
  const d=BRIDGE_OPS.get(op),p=params==null?{}:params;
  const bad=field=>({code:"VALIDATION_FAILED",field});
  if(typeof p!=="object"||Array.isArray(p))throw bad("/params");
  const scalar=v=>typeof v==="string"||typeof v==="number"&&isFinite(v)||typeof v==="boolean";
  Object.keys(p).forEach(k=>{if(!d.pathNames.includes(k)&&!d.query.has(k))throw bad("/params/"+k)});
  const path=d.path.replace(/\{([^}]+)\}/g,(_,n)=>{
    const v=p[n];
    // «.» и «..» encodeURIComponent оставляет как есть, а fetch сворачивает их в другой путь: /units/./actions/.. — это /units/
    if(!scalar(v)||String(v)===""||String(v)==="."||String(v)==="..")throw bad("/params/"+n);
    return encodeURIComponent(String(v));
  });
  const qs=[];
  Object.keys(p).forEach(k=>{
    if(!d.query.has(k))return;
    let v=p[k];
    if(v===undefined||v===null||v==="")return;
    if(Array.isArray(v)){if(!v.every(scalar))throw bad("/params/"+k);v=v.join(",")}
    else if(!scalar(v))throw bad("/params/"+k);
    qs.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  });
  let b=d.body?body:undefined;
  // Команда с idempotencyKey: тело — объект или нет тела, иначе команда ушла бы без ключа
  if(BRIDGE_KEYED.has(op)){
    if(b!==undefined&&!(b&&typeof b==="object"&&!Array.isArray(b)))throw bad("/body");
    b=b?{...b}:{};
    if(!b.idempotencyKey)b.idempotencyKey=opKey();
  }
  if(b===undefined&&d.method!=="GET"&&d.method!=="DELETE")b={};
  return{method:d.method,path:path+(qs.length?"?"+qs.join("&"):""),body:b,headers:undefined};
}
// Рамка ещё та, что спросила: тот же suiFrame, окно есть, мост рамки не снят
function bridgeLive(f){return!!f&&suiFrame===f&&!!f.win&&!f.bridgeOff}
// Отправка странице, которая спросила; другой или закрытой рамке — ничего
function bridgePost(f,type,data){if(bridgeLive(f))suiPost(type,data)}
// Рамка закрылась или не загрузилась: её ответы больше не уходят, диалог её команды закрыт без ответа
function bridgeDrop(f){
  if(!f)return;
  f.bridgeOff=true;
  bridgeSubsDrop(f);
  const a=f.bridgeAsk;f.bridgeAsk=null;
  if(a&&confirmOkCb===a.mine&&document.getElementById("confirm")?.classList.contains("open"))closeConfirm();
}
// Окно подтверждения consolem открыто — по любой причине: свой диалог consolem, cardLeaveAsk, вопрос страницы
function bridgeDlgOpen(){return!!document.getElementById("confirm")?.classList.contains("open")}
// Диалог консоли для вызова страницы → Promise<true | false | "busy" | "muted" | "gone">. true — пользователь подтвердил,
// false — отказался. Окно подтверждения одно на всю консоль: открытый диалог consolem страница не подменяет ("busy", диалог
// не открыт); вопросы рамки на паузе после отказов ("muted", bridgeMuted); если другой диалог consolem занял окно
// (askConfirm заменил обратные вызовы) или окно закрылось — "gone". Ответ пользователя идёт в счёт отказов рамки (bridgeAskCount)
function bridgeAsk(f,title,msg,okLabel,opts){
  if(bridgeDlgOpen())return Promise.resolve("busy");
  if(bridgeMuted(f))return Promise.resolve("muted");
  return new Promise(res=>{
    const box=document.getElementById("confirm");
    let done=false,mo=null;
    const a={mine:null};
    const end=v=>{if(done)return;done=true;mo?.disconnect();if(f.bridgeAsk===a)f.bridgeAsk=null;bridgeAskCount(f,v);res(v)};
    askConfirm(title,msg,"",okLabel,()=>end(true),{...opts,onCancel:()=>end(false)});
    a.mine=confirmOkCb;f.bridgeAsk=a;
    mo=new MutationObserver(()=>{if(confirmOkCb!==a.mine||!box.classList.contains("open"))end("gone")});
    mo.observe(box,{attributes:true,childList:true,subtree:true,characterData:true});
  });
}
// Рамка скрыта: на вкладке карточки нет её места (другая вкладка, «Все параметры»), док с рамкой не виден
function bridgeHidden(f){return!!f&&suiFrame===f&&!document.querySelector("#main [data-sui-slot]")}
// Команды act, у которых консоль сверяет объект с объектом страницы; журнал, который страница читает только по своему объекту
const BRIDGE_SCOPED_ACT=new Set(["runUnitAction","runKindAction","startDiscovery","stopDiscovery"]);
const BRIDGE_JOURNAL=new Set(["listJournal","listJournalFacets"]);
const BRIDGE_SCOPE_DEPTH=32;
// Объект входит в объект страницы: это он сам или его потомок (цепочка parentId с сервера). → {ok} или {fail}
async function bridgeInScope(id,f,uid){
  if(f.section)return{ok:false};   // у страницы раздела своего объекта нет
  let cur=uid==null?"":String(uid);
  for(let i=0;i<BRIDGE_SCOPE_DEPTH&&cur;i++){
    if(cur===f.uid)return{ok:true};
    const r=await bridgeUnitGet(id,cur);
    if(r.fail)return r.fail.status===404?{ok:false}:r;
    cur=r.unit.parentId==null?"":String(r.unit.parentId);
  }
  return{ok:false};
}
// Журнал для страницы: только записи своего объекта и его потомков, без аудита. Нет deviceId — consolem ставит uid
// страницы; каждый uid в deviceId — свой объект или его потомок. Нет category — alarm и info; audit — отказ
async function bridgeJournalScope(id,f,params){
  if(params!=null&&(typeof params!=="object"||Array.isArray(params)))return{params};
  const p={...(params||{})};
  const list=v=>(Array.isArray(v)?v.map(String):String(v).split(",")).map(x=>x.trim()).filter(Boolean);
  if(p.category!=null&&p.category!==""){
    const c=list(p.category);
    if(c.includes("audit"))return{fail:bridgeFail(id,0,"NOT_SUPPORTED",{field:"/params/category",message:i18n(BRIDGE_TEXT2.AUDIT)})};
    p.category=c;
  }else p.category=["alarm","info"];
  if(p.deviceId!=null&&p.deviceId!==""){
    for(const u of list(p.deviceId)){
      const sc=await bridgeInScope(id,f,u);
      if(sc.fail)return sc;
      if(!sc.ok)return{fail:bridgeFail(id,0,"NOT_SUPPORTED",{field:"/params/deviceId",message:i18n(BRIDGE_TEXT2.SCOPE)})};
    }
  }else p.deviceId=f.uid;
  return{params:p};
}
// Команда вызова act и подпись её объекта: у runUnitAction — по виду объекта (кэш, иначе GET /units/{uid}),
// у runKindAction — по виду из параметров. У других операций act (поиск в сети) — null: подтверждения у них нет.
// Вид объекта не прочитан, вид незнаком или команды нет в описании вида (кэш устарел) — {fail}: consolem не знает,
// есть ли у команды подтверждение, и команда не уходит (fail closed)
async function bridgeActDesc(op,p,id){
  const gone=()=>({fail:bridgeFail(id,0,"UPSTREAM_UNAVAILABLE",{message:i18n(BRIDGE_TEXT2.ACT)})});
  if(op==="runKindAction"){
    const k=KINDS.get(String(p.kind));
    const a=(k?.actions||[]).find(x=>x.id===String(p.action));
    return a?{a,name:textOf(k.label)||String(p.kind)}:gone();
  }
  if(op!=="runUnitAction")return null;
  const uid=String(p.uid),n=find(uid)?.n;
  let kind=n?nodeKind(n):null,name=n?locName(n):"";
  if(!kind){
    const r=await bridgeUnitGet(id,uid);
    if(r.fail)return r;
    kind=r.unit.kind;name=String(r.unit.name??"");
  }
  const a=(KINDS.get(kind)?.actions||[]).find(x=>x.id===String(p.action));
  return a?{a,name}:gone();
}
// Вызов страницы → BridgeResult. Порядок проверок: операция известна → есть x-bridge → система объявила её (can) →
// draft → параметры → у команды с ActionDescriptor.confirm — диалог консоли, как в карточке → запрос.
// API.raw берётся в момент вызова, без сохранённой ссылки
async function bridgeCall(msg,f=suiFrame){
  const id=msg.id,op=msg.op;
  const d=typeof op==="string"?BRIDGE_OPS.get(op):null;
  if(!d||!d.bridge||!can(op))return bridgeFail(id,0,"NOT_SUPPORTED");
  // Страница раздела: черновика нет, своего объекта для журнала нет
  if(f.section&&(d.bridge==="draft"||BRIDGE_JOURNAL.has(op)))return bridgeFail(id,0,"NOT_SUPPORTED",{message:i18n(d.bridge==="draft"?BRIDGE_TEXT2.SEC_DRAFT:BRIDGE_TEXT2.SEC_JOURNAL)});
  // Скрытая страница (на вкладке нет её места) только читает и получает события: act и draft — BUSY
  if(d.bridge!=="read"&&bridgeHidden(f))return bridgeFail(id,0,"BUSY",{message:i18n(BRIDGE_TEXT2.HIDDEN)});
  if(d.bridge==="draft")return bridgeDraft(msg,f);
  let params=msg.params;
  if(BRIDGE_JOURNAL.has(op)){const j=await bridgeJournalScope(id,f,params);if(j.fail)return j.fail;params=j.params}
  let rq;
  try{rq=bridgeRequest(op,params,msg.body)}
  catch(e){if(e&&e.code)return bridgeFail(id,0,e.code,{field:e.field});throw e}
  if(d.bridge==="act"){
    const p=msg.params||{};
    if(op==="cancelOperation"&&!f.bridgeOpIds?.has(String(p.operationId)))return bridgeFail(id,0,"NOT_SUPPORTED",{field:"/params/operationId",message:i18n(BRIDGE_TEXT2.CANCEL)});
    const x=await bridgeActDesc(op,p,id);
    if(x?.fail)return x.fail;
    // Вопрос консоли: у команды с ActionDescriptor.confirm — всегда; у команды без него — когда объект не входит в объект
    // страницы (не он сам и не его потомок) или команда — вида целиком (runKindAction)
    let q=null;
    if(x?.a.confirm)q={lb:textOf(x.a.label)||x.a.id,name:x.name,text:textOf(x.a.confirm.text)||i18n("Выполнить команду?"),typeCount:x.a.confirm.typeCount};
    else if(BRIDGE_SCOPED_ACT.has(op)){
      const uid=op==="runKindAction"?null:String(p.uid);
      const sc=uid?await bridgeInScope(id,f,uid):{ok:false};
      if(sc.fail)return sc.fail;
      if(!sc.ok){
        let name=x?.name;
        if(name==null){const g=await bridgeUnitGet(id,uid);if(g.fail)return g.fail;name=bridgeName(g.unit)}
        q={lb:x?textOf(x.a.label)||x.a.id:i18n(op==="startDiscovery"?"Начать поиск в сети":"Остановить поиск в сети"),name,text:i18n(f.section?BRIDGE_TEXT2.SEC_ACT:BRIDGE_TEXT2.FOREIGN)};
      }
    }
    if(q){
      if(!bridgeLive(f))return bridgeFail(id,0,"CANCELLED");
      const lb=q.lb;
      const o={rawTitle:true,rawMsg:true,asker:bridgeAsker(f)};
      if(q.typeCount){o.typeCount=1;o.countLabel="Чтобы подтвердить, ввести число объектов команды"}
      const yes=await bridgeAsk(f,`${lb} — «${q.name}»?`,q.text,lb,o);
      if(yes==="busy"||yes==="muted")return bridgeFail(id,0,"BUSY",{message:i18n(yes==="busy"?BRIDGE_TEXT2.DIALOG:BRIDGE_TEXT2.MUTED)});
      if(yes!==true)return bridgeFail(id,0,"CANCELLED");
    }
    // Рамка закрылась, пока консоль читала вид объекта: команду консоль не запускает
    if(!bridgeLive(f))return bridgeFail(id,0,"CANCELLED");
  }
  let res;
  try{res=await API.raw(rq.method,rq.path,rq.body,rq.headers)}
  catch(e){return bridgeFail(id,0,"UPSTREAM_UNAVAILABLE")}
  if(!res||typeof res.status!=="number"||res.status===0)return bridgeFail(id,0,"UPSTREAM_UNAVAILABLE");
  const out={id,ok:res.status>=200&&res.status<300,status:res.status};
  // Операция, которую запустила команда рамки (202 → Operation): её рамка может отменить (cancelOperation)
  if(res.status===202&&(op==="runUnitAction"||op==="runKindAction")&&res.body&&typeof res.body.id==="string")(f.bridgeOpIds||(f.bridgeOpIds=new Set())).add(res.body.id);
  if(res.status>=400)out.problem=bridgeProblem(res.body,res.status);
  else if(res.body!==undefined&&res.body!==null)out.body=res.body;
  const et=res.headers?.etag;
  if(typeof et==="string"&&et)out.etag=et;
  return out;
}
// call: после ready; не больше BRIDGE_CALLS_MAX вызовов рамки в работе, сверх — BUSY сразу. Ответ — рамке, что спросила
SUI_ON.call=function(d){
  const f=suiFrame;
  if(!f.ready||typeof d.id!=="string"||!d.id)return;
  if((f.bridgeCalls||0)>=BRIDGE_CALLS_MAX){suiPost("result",bridgeFail(d.id,0,"BUSY"));return}
  f.bridgeCalls=(f.bridgeCalls||0)+1;
  bridgeCall(d,f).catch(e=>{console.warn("setup/1: call",e);return bridgeFail(d.id,0,"UPSTREAM_UNAVAILABLE")}).then(r=>{f.bridgeCalls--;bridgePost(f,"result",r)});
};
// Черновик моста (задача 4): вызов draft — шаг OperationItemRequest в черновике карточки (cardDraft.bridge: BridgeStep[]).
// BridgeStep = {step, op, item, uid, version?, label, toT}. «Применить» отправляет шаги моста после правки страницы той же
// POST /operations (cardApiItems), версии шагов — с момента вызова и главнее hwVer (bridgeVersions). Удаление consolem
// подтверждает своим диалогом с вводом числа (bridgeDeleteAsk); число считает consolem
const BRIDGE_STEP_KEYS=["patch","createUnit","delete","move","folders"];
// Подпись по ключу i18n с подстановками {имя}, {вид}, {родитель}, {n}
function bridgeT(key,vars){return String(i18n(key)).replace(/\{([^}]+)\}/g,(m,k)=>vars&&k in vars?String(vars[k]):m)}
function bridgeKindLabel(kind){return textOf(KINDS.get(kind)?.label)||String(kind||"")}
function bridgeName(u){return textOf(u?.name)||String(u?.uid||"")}
// Шаг меняет сам объект — ему нужна версия (как unitStepNeedsVersion сервера)
function bridgeNeedsVersion(it){return it.patch!==undefined||it.delete!==undefined||it.folders!==undefined||it.move!==undefined}
// Объект шага с сервера в момент вызова: версия, имя, вид. Не прочитан — ответ сервера странице как есть
async function bridgeUnitGet(id,uid){
  const res=await API.raw("GET",`/units/${encodeURIComponent(uid)}`).catch(()=>null);
  if(!res||typeof res.status!=="number"||res.status===0)return{fail:bridgeFail(id,0,"UPSTREAM_UNAVAILABLE")};
  if(res.status!==200||!res.body)return{fail:{id,ok:false,status:res.status,problem:bridgeProblem(res.body,res.status)}};
  return{unit:res.body};
}
// Значение страницы для плана: строкой, не длиннее 60 знаков
function bridgeVal(v){const t=String(v??"");return t.length>60?t.slice(0,59)+"…":t}
// Подпись и «станет» шага для плана
function bridgeStepText(it,u,dest){
  const nm=u?bridgeName(u):String(it.uid);
  if(it.createUnit){
    // Вложенные объекты (children) план называет числом: страница не добавит их незаметно
    const nest=x=>(Array.isArray(x?.children)?x.children:[]).reduce((k,c)=>k+1+nest(c),0),kids=nest(it.createUnit);
    return{label:bridgeT("Добавить: {вид} «{имя}»",{вид:bridgeKindLabel(it.createUnit.kind),имя:textOf(it.createUnit.name)||"—"}),
      toT:kids?bridgeT("будет добавлен, вложенных объектов: {n}",{n:kids}):i18n("будет добавлен")};
  }
  if(it.delete)return{label:bridgeT("Удалить «{имя}»",{имя:nm}),toT:i18n("будет удалён")};
  if(it.move!==undefined)return{label:bridgeT("Перенести «{имя}» в «{родитель}»",{имя:nm,родитель:dest}),toT:`«${dest}»`};
  if(it.folders)return{label:bridgeT("Папки «{имя}»",{имя:nm}),toT:`${it.folders.length} ${i18n(plural(it.folders.length,"папка|папки|папок"))}`};
  const ps=KINDS.get(u?.kind)?.schema?.properties||{},out=[];
  if(it.patch.name!=null)out.push(`${i18n("Имя")}: «${bridgeVal(it.patch.name)}»`);
  // Значение — в плане рядом с полем: человек видит, на что страница меняет свойство, а не только какое
  Object.entries(it.patch.properties||{}).forEach(([k,v])=>out.push(`${propLabel(ps[k],k)}: ${v===null?i18n("сбросить"):typeof v==="string"?`«${bridgeVal(v)}»`:bridgeVal(JSON.stringify(v))}`));
  if(it.patch.folders)out.push(i18n("Папки"));
  return{label:bridgeT("Изменить «{имя}»",{имя:nm}),toT:out.join(", ")||"—"};
}
// Имя родителя для подписи переноса: родитель из кэша или с сервера; null — корень домена: params.domainId шага
// (vms.server/1: исключить в другой домен), без него — домен объекта
async function bridgeDestName(id,u,parentId,params){
  const pd=params&&typeof params.domainId==="string"&&params.domainId?params.domainId:null;
  const pid=parentId===null?pd||u.domainId:parentId;
  if(!pid)return{name:"—"};
  const c=find(pid)?.n;if(c)return{name:locName(c)};
  const r=await bridgeUnitGet(id,pid);
  return r.fail?r:{name:bridgeName(r.unit)};
}
// Тело UnitCreate по схеме контракта: kind — строка, properties — объект, name — строка, других ключей нет. Не так —
// указатель поля отказа. inOp — createUnit шага операции: родитель там — uid шага, а не parentId
const BRIDGE_CREATE_KEYS=new Set(["kind","parentId","name","domainId","folders","properties","candidateId","children"]);
function bridgeUnitCreateBad(x,at,inOp){
  if(typeof x.kind!=="string"||!x.kind)return at+"/kind";
  if(!x.properties||typeof x.properties!=="object"||Array.isArray(x.properties))return at+"/properties";
  if(x.name!==undefined&&typeof x.name!=="string")return at+"/name";
  if(x.folders!==undefined&&!bridgeStrs(x.folders))return at+"/folders";
  if(x.children!==undefined&&!Array.isArray(x.children))return at+"/children";
  const extra=Object.keys(x).find(k=>!BRIDGE_CREATE_KEYS.has(k)||inOp&&k==="parentId");
  return extra?at+"/"+extra:null;
}
// Вызов draft → BridgeResult. Шаги — по таблице «Как шаг draft ложится на шаг операции» (api/SETUP-UI.md)
async function bridgeDraft(msg,f){
  const id=msg.id,op=msg.op;
  if(f?.readOnly)return bridgeFail(id,0,"PERMISSION_DENIED",{params:{readOnly:true}});
  try{bridgeRequest(op,msg.params,msg.body)}
  catch(e){if(e&&e.code)return bridgeFail(id,0,e.code,{field:e.field});throw e}
  const p=msg.params||{},b=msg.body,obj=v=>!!v&&typeof v==="object"&&!Array.isArray(v);
  const bad=field=>bridgeFail(id,0,"VALIDATION_FAILED",{field}),no=()=>bridgeFail(id,0,"NOT_SUPPORTED");
  // uid шага: не пустой и не «.» или «..» (bridgeRequest)
  const okUid=v=>typeof v==="string"&&v!==""&&v!=="."&&v!=="..";
  const list=b&&Array.isArray(b.items)&&b.items.length?b.items:null;
  // raw: [{item, own?: поле отказа для patch своего uid, store?: id должен быть объектом склада}]
  const raw=[];
  if(op==="patchUnit"){if(!obj(b))return bad("/body");raw.push({item:{uid:String(p.uid),patch:cardClone(b)},own:"/params/uid"})}
  else if(op==="createUnits"){
    if(!obj(b)||!list)return bad("/body/items");
    for(const[i,x]of list.entries()){
      if(!obj(x))return bad(`/body/items/${i}`);
      if(!okUid(x.parentId))return no();
      // Тело UnitCreate — при вызове: иначе отказ пришёл бы только при «Применить», всей операции
      const bf=bridgeUnitCreateBad(x,`/body/items/${i}`);if(bf)return bad(bf);
      raw.push({item:{uid:x.parentId,createUnit:cardClone(x)}});
    }
  }
  else if(op==="deleteUnit")raw.push({item:{uid:String(p.uid),delete:true}});
  else if(op==="deleteObjects"){
    if(!obj(b)||!list)return bad("/body/items");
    // Повтор id — один шаг: число в диалоге — число разных объектов
    const seen=new Set();
    for(const[i,x]of list.entries()){if(!obj(x)||!okUid(x.id))return bad(`/body/items/${i}/id`);if(seen.has(x.id))continue;seen.add(x.id);raw.push({item:{uid:x.id,delete:true},store:true,own:`/body/items/${i}/id`})}
  }
  else if(op==="moveUnit"){
    if(!obj(b)||!(b.parentId===null||okUid(b.parentId)))return bad("/body/parentId");
    const it={uid:String(p.uid),move:b.parentId};
    if(obj(b.params)&&Object.keys(b.params).length)it.params=cardClone(b.params);
    raw.push({item:it});
  }
  else if(op==="createOperation"){
    if(!obj(b)||!list)return bad("/body/items");
    for(const[i,x]of list.entries()){
      if(!obj(x)||!okUid(x.uid))return bad(`/body/items/${i}/uid`);
      // Команда — не шаг черновика: её страница зовёт runUnitAction (act)
      if(x.action!==undefined)return no();
      const ks=BRIDGE_STEP_KEYS.filter(k=>x[k]!==undefined);
      if(ks.length!==1||Object.keys(x).some(k=>k!=="uid"&&!BRIDGE_STEP_KEYS.includes(k)&&!(k==="params"&&ks[0]==="move")))return no();
      const k=ks[0];
      if(k==="delete"&&x.delete!==true)return no();
      if((k==="patch"||k==="createUnit")&&!obj(x[k]))return bad(`/body/items/${i}/${k}`);
      if(k==="createUnit"){const bf=bridgeUnitCreateBad(x.createUnit,`/body/items/${i}/createUnit`,true);if(bf)return bad(bf)}
      if(k==="folders"&&!(Array.isArray(x.folders)&&x.folders.every(okUid)))return bad(`/body/items/${i}/folders`);
      if(k==="move"&&!(x.move===null||okUid(x.move)))return bad(`/body/items/${i}/move`);
      // Повтор delete одного uid — один шаг: число в диалоге — число разных объектов
      if(k==="delete"&&raw.some(r=>r.item.delete&&r.item.uid===x.uid))continue;
      raw.push({item:cardClone(x),own:`/body/items/${i}/uid`});
    }
  }
  else return no();
  // Свой объект страница меняет через change, а не шагом моста
  for(const r of raw)if(r.item.patch&&r.item.uid===f.uid)return bad(r.own||"/params/uid");
  // Свой объект страница не удаляет и не переносит: карточка и рамка держатся на нём
  for(const r of raw)if((r.item.delete||r.item.move!==undefined)&&r.item.uid===f.uid)return bridgeFail(id,0,"NOT_SUPPORTED",{field:r.own||"/params/uid",message:i18n(BRIDGE_TEXT2.OWN)});
  // Папки своего объекта — тоже правка своего объекта: шаг folders своего uid — NOT_SUPPORTED
  for(const r of raw)if(r.item.folders!==undefined&&r.item.uid===f.uid)return bridgeFail(id,0,"NOT_SUPPORTED",{field:r.own||"/params/uid",message:i18n(BRIDGE_TEXT2.FOLDERS)});
  // Объекты шагов — с сервера в момент вызова: версия шага, имя и вид для подписи. Объект шага createUnit — родитель, ему
  // версия не нужна
  const units=new Map();
  for(const r of raw){
    const it=r.item;
    if(it.createUnit||units.has(it.uid))continue;
    const g=await bridgeUnitGet(id,it.uid);
    if(g.fail)return r.store&&g.fail.status===404?no():g.fail;
    units.set(it.uid,g.unit);
  }
  const texts=[];
  for(const r of raw){
    const it=r.item,u=units.get(it.uid);
    let dest="";
    if(it.move!==undefined){const x=await bridgeDestName(id,u,it.move,it.params);if(x.fail)return x.fail;dest=x.name}
    texts.push(bridgeStepText(it,u,dest));
  }
  const dels=raw.filter(r=>r.item.delete).map(r=>units.get(r.item.uid));
  if(dels.length){
    if(!bridgeLive(f))return bridgeFail(id,0,"CANCELLED");
    const yes=await bridgeDeleteAsk(f,dels);
    if(yes==="busy"||yes==="muted")return bridgeFail(id,0,"BUSY",{message:i18n(yes==="busy"?BRIDGE_TEXT2.DIALOG:BRIDGE_TEXT2.MUTED)});
    if(yes!==true)return bridgeFail(id,0,"CANCELLED");
  }
  // Карточка объекта страницы открыта: шаг — в её черновик
  const n=find(f.uid)?.n;
  if(!bridgeLive(f)||!n||n._row||sel!==f.uid||app!=="hw")return bridgeFail(id,0,"CANCELLED");
  cardEnsureBase(n);setD(true);
  if(!cardDraft||cardDraft.id!==n.id)return no();
  const steps=cardDraft.bridge||(cardDraft.bridge=[]);
  const made=raw.map((r,i)=>{
    const it=r.item,u=units.get(it.uid),step=cardDraft.bridgeSeq=(cardDraft.bridgeSeq||0)+1;
    const s={step,op,item:it,uid:it.uid,label:texts[i].label,toT:texts[i].toT};
    if(u&&bridgeNeedsVersion(it))s.version=u.version;
    steps.push(s);
    return s;
  });
  cardFootRefresh();
  // draft {patch, steps} — странице после result
  setTimeout(()=>{if(bridgeLive(f)){const m=find(f.uid)?.n;if(m)suiReconcile(m)}},0);
  const body={drafted:true,step:made[0].step};
  if(made.length>1)body.steps=made.map(s=>s.step);
  return{id,ok:true,status:202,body};
}
// Диалог удаления consolem → Promise<boolean>: что пропадёт (до 10 имён и «и ещё N»), вложенные объекты, что останется.
// Число для ввода — число объектов, его считает consolem
async function bridgeDeleteAsk(f,units){
  if(bridgeDlgOpen())return"busy";
  if(bridgeMuted(f))return"muted";
  const N=units.length;
  const li=units.slice(0,10).map(u=>`<li>«${escHtml(bridgeName(u))}» — ${escHtml(bridgeKindLabel(u.kind))}</li>`).join("")+(N>10?`<li>${i18n("и ещё")} ${N-10}</li>`:"");
  // Вложенные объекты сервер удаляет вместе с объектом: их число — по прямым потомкам (GET /units?parentId), до 20 объектов
  let kids=null;
  if(N<=20){
    kids=0;
    for(const u of units){
      const r=await API.raw("GET",`/units?parentId=${encodeURIComponent(u.uid)}&limit=1`).catch(()=>null);
      const t=r&&r.status===200&&r.body?(typeof r.body.total==="number"?r.body.total:!r.body.nextCursor?(r.body.items||[]).length:null):null;
      if(t===null){kids=null;break}
      kids+=t;
    }
  }
  if(!bridgeLive(f))return false;
  // Число — только прямых потомков: глубже consolem не считает, и текст говорит об этом
  const kidLine=kids===null?i18n("Консоль удалит и все вложенные объекты."):kids?bridgeT("Консоль удалит и все вложенные объекты. Консоль посчитала только первый уровень вложенности, там {n} {объектов}.",{n:kids,объектов:i18n(plural(kids,"объект|объекта|объектов"))}):i18n("Вложенных объектов нет.");
  const ask=N===1?"Страница вида «{вид}» просит удалить объект.":"Страница вида «{вид}» просит удалить объекты.";
  const html=`<p>${escHtml(bridgeT(ask,{вид:bridgeKindLabel(f.kind)}))}</p>
    <p>${i18n("Пропадёт")}:</p><ul class="bk-del">${li}</ul><p>${escHtml(kidLine)}</p>
    <p>${i18n("Останутся другие объекты домена и другие шаги черновика.")}</p>
    <p>${i18n(N===1?"Консоль удалит объект по кнопке «Применить». До этого объект останется на сервере.":"Консоль удалит их по кнопке «Применить». До этого объекты останутся на сервере.")}</p>`;
  return bridgeAsk(f,N===1?"Удалить объект?":"Удалить объекты?",html,"Удалить",{html:true,typeCount:N,asker:bridgeAsker(f)});
}
// Строки плана: шаг моста — строка черновика карточки (вызов в конце cardDiff)
function bridgeDraftRows(n,out){
  if(!cardDraft||cardDraft.id!==n.id)return;
  (cardDraft.bridge||[]).forEach(s=>out.push({node:n,bridge:s,label:s.label,fromT:"—",toT:s.toT}));
}
// Шаги моста для POST /operations — после шагов карточки
function bridgeApiItems(rows){return(rows||[]).filter(r=>r.bridge).map(r=>cardClone(r.bridge.item))}
// Версии шагов моста: с момента вызова, первая по объекту. Главнее hwVer (поток мог принести чужую правку)
function bridgeVersions(){
  const out={};
  (cardDraft?.bridge||[]).forEach(s=>{if(s.version!==undefined&&!(s.uid in out))out[s.uid]=s.version});
  return out;
}
// Шаги моста для сообщений draft: [{step, op, label}]
function bridgeStepsOf(n){return cardDraft&&cardDraft.id===n.id?(cardDraft.bridge||[]).map(s=>({step:s.step,op:s.op,label:s.label})):[]}
// Итог шагов моста по операции: op.items[index], смещение — число шагов карточки перед шагами моста
function bridgeAppliedSteps(op,q){
  // Итог операции consolem не прочитал: что с шагами, неизвестно — fail UPSTREAM_UNAVAILABLE, а не cancel
  if(!op)return q.bridgeSteps.map(s=>({step:s.step,state:"fail",code:"UPSTREAM_UNAVAILABLE"}));
  const its=op.items||[];
  return q.bridgeSteps.map((s,i)=>{
    const it=its.find(x=>x.index===q.bridgeAt+i);
    const o={step:s.step,state:it&&(it.state==="ok"||it.state==="fail")?it.state:"cancel"};
    if(it?.code)o.code=String(it.code);
    if(it?.createdId)o.createdId=String(it.createdId);
    return o;
  });
}
// Конец «Применить» с шагами моста (P5): applied {unit, steps} уходит всегда, даже если свой объект не изменился.
// Сервер отказал всей операции (412, 422…): у шагов state fail и code отказа, черновик и шаги возвращаются в карточку,
// revert нет (api/SETUP-UI.md, «Применить» с шагами моста)
async function bridgeQueueDone(f,q){
  const whole=typeof q.api!=="string"||q.api==="pending";
  let steps;
  if(whole){
    const e=q.apiErr,code=String(e?.problem?.code||e?.code||"UPSTREAM_UNAVAILABLE");
    steps=q.bridgeSteps.map(s=>({step:s.step,state:"fail",code}));
    const n=find(f.uid)?.n;
    if(n&&!n._row&&sel===n.id&&app==="hw"&&(!cardDraft||cardDraft.id===n.id)){
      if(Object.keys(q.bridgeRedo||{}).length)suiDraftApply(n,q.bridgeRedo);else{cardEnsureBase(n);setD(true)}
      if(cardDraft&&cardDraft.id===n.id){
        cardDraft.bridge=[...(cardDraft.bridge||[]),...q.bridgeSteps];
        cardDraft.bridgeSeq=Math.max(cardDraft.bridgeSeq||0,...q.bridgeSteps.map(s=>s.step));
      }
    }
  }else{
    const op=await API.get(`/operations/${encodeURIComponent(q.api)}`).catch(e=>{console.warn(`setup/1: GET /operations/${q.api} после «Применить» не прошёл`,e);return null});
    steps=bridgeAppliedSteps(op,q);
    await API.get(`/units/${encodeURIComponent(f.uid)}`).then(u=>{hwApplyUnit(u);hwVer.set(u.uid,u.version)}).catch(e=>console.warn(`setup/1: GET /units/${f.uid} после «Применить» не прошёл`,e));
  }
  if(!bridgeLive(f))return;
  const n=find(f.uid)?.n;if(!n)return;
  f.applying=null;f.invalid=null;
  suiPost("applied",{unit:suiUnitOf(n),steps});
  // Библиотека после applied считает черновик пустым: остался черновик — его покажет draft (suiReconcile)
  f.unitVersion=hwVer.get(f.uid)??null;f.pageDraft={};f.pageSteps=[];
  if(sel===f.uid&&app==="hw")gear();else suiReconcile(n);
}
// Подписка на поток, переход и подтверждение (задача 5, api/SETUP-UI.md: «Подписка на поток», «Переход», «Подтверждение»).
// bridgeSubs: sub → {f, entityIds: Set, kinds: Set, types: Set | null}; sub равен id сообщения subscribe. Объекты из
// entityIds попадают в наблюдение потока (watchIds → bridgeWatchIds). Рамка закрылась — bridgeDrop снимает её подписки
let bridgeSubs=new Map(),bridgeConfirmOpen=false;
const BRIDGE_RESET=new Set(["stream.reset","test.reset"]);
// Тексты отказов шага 2, у которых общий текст кода не подходит
const BRIDGE_TEXT2={
  SUBS:"Страница открыла больше подписок, чем разрешает предел.",
  WATCH:"В подписках страницы больше объектов, чем разрешает предел.",
  CONFIRM:"Консоль уже показывает вопрос страницы.",
  NOT_FOUND:"Объекта нет, или у пользователя нет права его видеть.",
  DIALOG:"Консоль уже показывает другой диалог, поэтому не открывает этот вопрос.",
  MUTED:"Пользователь отказался три раза подряд, поэтому консоль не показывает вопросы страницы 10 секунд.",
  NAV:"Консоль ещё не закончила прошлый переход страницы.",
  OWN:"Страница не удаляет и не переносит свой объект.",
  FOLDERS:"Страница не меняет папки своего объекта шагом моста.",
  KINDS:"Подписка по видам принимает только виды объектов, которые знает консоль.",
  ACT:"Консоль не знает эту команду вида объекта, поэтому не знает, нужно ли подтверждение. Консоль не отправила команду.",
  HIDDEN:"Страница сейчас скрыта. Пока пользователь не видит страницу, она только читает данные и получает события.",
  FOREIGN:"Страница просит выполнить команду для объекта, который не входит в её объект. Выполнить команду?",
  SEC_ACT:"Страница раздела просит выполнить команду. Выполнить команду?",
  SEC_DRAFT:"У страницы раздела нет черновика, поэтому консоль не принимает изменения объектов.",
  SEC_JOURNAL:"Страница раздела не читает журнал.",
  SCOPE:"Страница читает журнал только своего объекта и его дочерних объектов.",
  AUDIT:"Страница не читает записи аудита.",
  CANCEL:"Страница отменяет только операции, которые запустила сама.",
};
// Пределы сообщения subscribe: видов и типов в одной подписке, длина строки
const BRIDGE_SUB_LIST_MAX=32,BRIDGE_SUB_STR_MAX=200;
// Поток вопросов: после BRIDGE_CONFIRM_NO отказов подряд consolem не показывает вопросы рамки BRIDGE_CONFIRM_MUTE мс
// или до того, как пользователь перейдёт на страницу (фокус ушёл в рамку). Счёт один на все диалоги рамки: вопрос
// страницы (confirm), подтверждение команды act, удаление шага draft и вопрос «Изменения не применены» перед navigate
const BRIDGE_CONFIRM_NO=3,BRIDGE_CONFIRM_MUTE=10000;
function bridgeMuted(f){return(f?.askMute||0)>Date.now()}
// Ответ пользователя в диалоге рамки: подтверждение счёт обнуляет, отказ считается; диалог, который занял consolem
// ("gone"), и диалог, который не открылся, не считаются
function bridgeAskCount(f,v){
  if(!f)return;
  if(v===true)f.askNo=0;
  else if(v===false&&(f.askNo=(f.askNo||0)+1)>=BRIDGE_CONFIRM_NO){f.askNo=0;f.askMute=Date.now()+BRIDGE_CONFIRM_MUTE}
}
const bridgeStrs=v=>Array.isArray(v)&&v.every(x=>typeof x==="string");
// Объекты подписок для наблюдения: только те, что consolem знает (hwVer)
function bridgeWatchIds(){
  const out=new Set();
  bridgeSubs.forEach(s=>s.entityIds.forEach(id=>{if(hwVer.has(id))out.add(id)}));
  return[...out];
}
// subscribe → Promise<BridgeResult | null>. Поле не список строк, объектов больше limits.watch, видов или типов больше
// BRIDGE_SUB_LIST_MAX, строка длиннее BRIDGE_SUB_STR_MAX, в kinds не вид объекта из KINDS — VALIDATION_FAILED. Сверх BRIDGE_SUBS_MAX подписок или сверх
// watchMax − 1 объектов во всех подписках — BUSY. Объект, которого нет или которого пользователь не видит (hwEnsure его не
// нашёл), — NOT_FOUND /entityIds. Объекты отказа в наблюдение не попадают. Подписка с тем же id заменяет прежнюю.
// null — рамка закрылась, пока consolem спрашивал сервер
async function bridgeSubscribe(msg,f=suiFrame){
  const id=msg.id,W=Math.max(0,LIM.watchMax-1);
  for(const k of ["entityIds","kinds","types"]){
    const v=msg[k];
    if(v!==undefined&&(!bridgeStrs(v)||v.length>(k==="entityIds"?W:BRIDGE_SUB_LIST_MAX)||v.some(x=>x.length>BRIDGE_SUB_STR_MAX)))return bridgeFail(id,0,"VALIDATION_FAILED",{field:"/"+k});
  }
  // kinds — только виды объектов из /kinds: сообщения поиска, вопросов правил, операций и выгрузки по kinds не идут
  if(msg.kinds&&msg.kinds.some(k=>!KINDS.has(k)))return bridgeFail(id,0,"VALIDATION_FAILED",{field:"/kinds",message:i18n(BRIDGE_TEXT2.KINDS)});
  const ids=new Set(msg.entityIds||[]);
  // Пределы — до запроса и после него: пока consolem ждал сервер, рамка могла открыть другие подписки
  const over=()=>{
    const others=[...bridgeSubs].filter(([k])=>k!==id);
    if(others.length>=BRIDGE_SUBS_MAX)return bridgeFail(id,0,"BUSY",{message:i18n(BRIDGE_TEXT2.SUBS)});
    const all=new Set(ids);
    others.forEach(([,s])=>s.entityIds.forEach(x=>all.add(x)));
    return all.size>Math.max(0,LIM.watchMax-1)?bridgeFail(id,0,"BUSY",{message:i18n(BRIDGE_TEXT2.WATCH)}):null;
  };
  let no=over();if(no)return no;
  if(ids.size){
    try{await hwEnsure([...ids])}
    catch(e){if(!e||!e.status)return bridgeFail(id,0,"UPSTREAM_UNAVAILABLE")}
    if(!bridgeLive(f))return null;
    if([...ids].some(x=>!find(x)))return bridgeFail(id,0,"NOT_FOUND",{field:"/entityIds",message:i18n(BRIDGE_TEXT2.NOT_FOUND)});
    no=over();if(no)return no;
  }
  bridgeSubs.set(id,{f,entityIds:ids,kinds:new Set(msg.kinds||[]),types:msg.types?new Set(msg.types):null});
  watchSoon();
  return{id,ok:true,status:200,body:{sub:id}};
}
// unsubscribe — без ответа; чужую подписку (другой рамки) не снимает
function bridgeUnsubscribe(msg,f=suiFrame){
  const s=bridgeSubs.get(msg.sub);
  if(!s||s.f!==f)return;
  bridgeSubs.delete(msg.sub);
  watchSoon();
}
// Подписки рамки сняты, их объекты ушли из наблюдения
function bridgeSubsDrop(f){
  let hit=false;
  bridgeSubs.forEach((s,k)=>{if(s.f===f){bridgeSubs.delete(k);hit=true}});
  if(hit)watchSoon();
}
// Первая строка apiOnEvent: подходящим подпискам — event {sub, message}. stream.reset и test.reset — всем
function bridgeOnEvent(m){
  if(!bridgeSubs.size||!m||typeof m.type!=="string")return;
  const all=BRIDGE_RESET.has(m.type);
  bridgeSubs.forEach((s,sub)=>{
    if(!all&&!(s.entityIds.has(m.entityId)||s.kinds.has(m.kind)))return;
    if(!all&&s.types&&!s.types.has(m.type))return;
    bridgePost(s.f,"event",{sub,message:m});
  });
}
// navigate → Promise<BridgeResult | null>. null — удачный переход: карточка другая, рамка закрыта, ответа нет.
// Переход — по правилу «Моргание при переходе по ссылке»: hwJumpFlash вокруг pick, вспышку даёт hwFlashLanding.
// Блоки драйвера или потоки камеры не сохранены — сначала csLeaveAsk, как в pick; черновик не пуст — затем cardLeaveAsk.
// «Остаться» в любом вопросе — CANCELLED
async function bridgeNavigate(msg,f=suiFrame){
  const id=msg.id,uid=msg.uid;
  if(typeof uid!=="string"||!uid||uid.includes(":"))return bridgeFail(id,0,"VALIDATION_FAILED",{field:"/uid"});
  if(msg.tab!==undefined&&typeof msg.tab!=="string")return bridgeFail(id,0,"VALIDATION_FAILED",{field:"/tab"});
  try{await hwEnsure([uid])}
  catch(e){if(!e||!e.status)return bridgeFail(id,0,"UPSTREAM_UNAVAILABLE")}
  if(!bridgeLive(f))return null;
  const n=find(uid)?.n;
  if(!n)return bridgeFail(id,0,"NOT_FOUND",{message:i18n(BRIDGE_TEXT2.NOT_FOUND)});
  // Вкладка, которой у объекта нет, — карточка открывается на своей вкладке
  const tb=msg.tab&&tabsFor(n).some(([t])=>t===msg.tab)?msg.tab:undefined;
  // Свой объект: место моргает и на той же вкладке. Другая вкладка закроет рамку, поэтому ответ уходит до смены вкладки
  if(uid===f.uid){
    const r={id,ok:true,status:200};
    if(tb&&tb!==tab){bridgePost(f,"result",r);goTab(tb);hwFlashLanding();return null}
    hwFlashLanding();
    return r;
  }
  return new Promise(res=>{
    const go=()=>{
      if(!bridgeLive(f)){res(null);return}
      if(!appVisible("hw")){res(bridgeFail(id,0,"NOT_SUPPORTED"));return}
      if(!goApp("hw")){res(bridgeFail(id,0,"CANCELLED"));return}
      hwJumpFlashSet(true);
      try{pick(uid,{...(tb?{tab:tb}:{}),force:true,csOk:true})}finally{hwJumpFlashSet(false)}
      res(null);
    };
    // Вопросы «Изменения не применены» и «Вы не сохранили изменения» — диалоги рамки: открытый диалог consolem они не
    // подменяют, пауза и счёт отказов — общие
    const ask=(open,next)=>{
      if(bridgeDlgOpen()){res(bridgeFail(id,0,"BUSY",{message:i18n(BRIDGE_TEXT2.DIALOG)}));return}
      if(bridgeMuted(f)){res(bridgeFail(id,0,"BUSY",{message:i18n(BRIDGE_TEXT2.MUTED)}));return}
      open(()=>{bridgeAskCount(f,true);next()},()=>{bridgeAskCount(f,false);res(bridgeFail(id,0,"CANCELLED"))});
    };
    const draft=()=>{if(!bridgeLive(f)){res(null);return}// Из раздела черновик карточки не теряется: pick его отложит (draftPark)
      if(f.section||!(cardDraft&&cardDiff().length)){go();return}ask(cardLeaveAsk,go)};
    if(sel&&sel!==uid&&csDirtyList(sel).length){ask((y,no)=>csLeaveAsk(sel,y,no),draft);return}
    draft();
  });
}
// confirm → Promise<true | false | "busy" | "gone"> (bridgeAsk): диалог consolem. Строку «Спрашивает страница вида «…»» consolem
// ставит в шапку над заголовком страницы (opts.asker), списки «Пропадёт» и «Останется» consolem строит сам; каждая строка страницы проходит escHtml, заголовок и кнопка — текстом. count — ввод числа.
// Свой диалог consolem занял окно — false (bridgeAsk); рамка закрылась — диалог закрыт, ответа нет (bridgeDrop)
function bridgeConfirm(msg,f=suiFrame){
  const list=(head,xs)=>{
    if(!xs||!xs.length)return"";
    const li=xs.slice(0,10).map(x=>`<li>${escHtml(x)}</li>`).join("")+(xs.length>10?`<li>${i18n("и ещё")} ${xs.length-10}</li>`:"");
    return`<p>${i18n(head)}:</p><ul class="bk-del">${li}</ul>`;
  };
  const html=`<p style="white-space:pre-wrap">${escHtml(msg.text)}</p>${list("Пропадёт",msg.lose)}${list("Останется",msg.keep)}`;
  const opts={html:true,rawTitle:true,rawOk:!!msg.okLabel,asker:bridgeAsker(f)};
  if(msg.count!==undefined){opts.typeCount=msg.count;opts.countLabel="Чтобы подтвердить, ввести число"}
  bridgeConfirmOpen=true;
  return bridgeAsk(f,msg.title,html,msg.okLabel||"Подтвердить",opts).finally(()=>{bridgeConfirmOpen=false});
}
// Строка шапки любого диалога рамки: кто спрашивает. Её ставит consolem, а не страница
function bridgeAsker(f){
  if(f.section)return bridgeT("Спрашивает страница раздела «{раздел}».",{раздел:appLabel(SEC_APP+f.section)});
  return bridgeT("Спрашивает страница вида «{вид}».",{вид:bridgeKindLabel(f.kind)});
}
// Проверка сообщения confirm: поля по схеме; не так — VALIDATION_FAILED с полем
function bridgeConfirmBad(d){
  if(typeof d.title!=="string"||!d.title)return"/title";
  if(typeof d.text!=="string")return"/text";
  if(d.lose!==undefined&&!bridgeStrs(d.lose))return"/lose";
  if(d.keep!==undefined&&!bridgeStrs(d.keep))return"/keep";
  if(d.count!==undefined&&!(Number.isInteger(d.count)&&d.count>=1))return"/count";
  if(d.okLabel!==undefined&&(typeof d.okLabel!=="string"||!d.okLabel))return"/okLabel";
  return null;
}
// Обработчики шага 2 — после ready, ответ — рамке, что спросила
SUI_ON.subscribe=function(d){
  const f=suiFrame;
  if(!f.ready||typeof d.id!=="string"||!d.id)return;
  bridgeSubscribe(d,f).catch(e=>{console.warn("setup/1: subscribe",e);return bridgeFail(d.id,0,"UPSTREAM_UNAVAILABLE")}).then(r=>{if(r)bridgePost(f,"result",r)});
};
SUI_ON.unsubscribe=function(d){
  const f=suiFrame;
  if(!f.ready||typeof d.sub!=="string")return;
  bridgeUnsubscribe(d,f);
};
// Один navigate рамки в полёте: второй, пока первый ждёт сервер или ответ пользователя, — BUSY
SUI_ON.navigate=function(d){
  const f=suiFrame;
  if(!f.ready||typeof d.id!=="string"||!d.id)return;
  if(f.bridgeNav){bridgePost(f,"result",bridgeFail(d.id,0,"BUSY",{message:i18n(BRIDGE_TEXT2.NAV)}));return}
  if(bridgeHidden(f)){bridgePost(f,"result",bridgeFail(d.id,0,"BUSY",{message:i18n(BRIDGE_TEXT2.HIDDEN)}));return}
  f.bridgeNav=true;
  bridgeNavigate(d,f).catch(e=>{console.warn("setup/1: navigate",e);return bridgeFail(d.id,0,"UPSTREAM_UNAVAILABLE")}).then(r=>{f.bridgeNav=false;if(r)bridgePost(f,"result",r)});
};
SUI_ON.confirm=function(d){
  const f=suiFrame;
  if(!f.ready||typeof d.id!=="string"||!d.id)return;
  const bad=bridgeConfirmBad(d);
  if(bad){bridgePost(f,"result",bridgeFail(d.id,0,"VALIDATION_FAILED",{field:bad}));return}
  if(bridgeHidden(f)){bridgePost(f,"result",bridgeFail(d.id,0,"BUSY",{message:i18n(BRIDGE_TEXT2.HIDDEN)}));return}
  // Второй вопрос, пока открыт первый (или диалог удаления и команды этой рамки), — BUSY. Открытый диалог consolem
  // (cardLeaveAsk, удаление, свой вопрос) вопрос страницы не подменяет — тоже BUSY
  const busy=m=>bridgePost(f,"result",bridgeFail(d.id,0,"BUSY",{message:i18n(m)}));
  if(bridgeConfirmOpen||f.bridgeAsk){busy(BRIDGE_TEXT2.CONFIRM);return}
  if(bridgeDlgOpen()){busy(BRIDGE_TEXT2.DIALOG);return}
  if(bridgeMuted(f)){busy(BRIDGE_TEXT2.MUTED);return}
  // Счёт отказов ведёт bridgeAsk (bridgeAskCount)
  bridgeConfirm(d,f).then(v=>{
    if(v==="busy"||v==="muted"){busy(v==="busy"?BRIDGE_TEXT2.DIALOG:BRIDGE_TEXT2.MUTED);return}
    bridgePost(f,"result",{id:d.id,ok:true,status:200,body:{confirmed:v===true}});
  });
};
// Пользователь перешёл на страницу (фокус ушёл в рамку): счёт отказов и пауза вопросов сняты
function bridgeConfirmUnmute(){const f=suiFrame;if(f&&f.el&&document.activeElement===f.el){f.askNo=0;f.askMute=0}}
onListen(import.meta.url,window,"blur",()=>{bridgeConfirmUnmute();setTimeout(bridgeConfirmUnmute,0)});
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({suiDock,suiPost:function(...a){return suiPost.apply(this,a)},suiRetry});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,i18n,locName,onEv,onListen,onReg,open,sel,tab,uiLang} from "./boot.js";
import {API,can,hwApplyUnit,hwVer,isSchemaNode,KINDS,LIM,nodeKind,propLabel,schemaHeadHtml,schemaStateHtml,
  screenPageStep,sfPointer,textOf} from "./data-kinds.js";
import {cardFormAll,hwEnsure,problemText,unitActionsHtml,unitProps} from "./schema-forms.js";
import {SEC_APP,secOf,secUI} from "./section-pages.js";
import {appLabel,appVisible} from "./system-model.js";
import {find,kids,path} from "./automation-server.js";
import {cardBase,cardClone,cardDiff,cardDraft,cardEnsureBase,cardFootRefresh,cardLeaveAsk} from "./drafts.js";
import {askConfirm,closeConfirm,confirmOkCb,escHtml,goApp,setD,toast} from "./nav-toasts.js";
import {goTab,hwFlashLanding,hwJumpFlashSet,pick,watchSoon} from "./tree.js";
import {gear,tabsFor} from "./card-tabs.js";
import {plural} from "./pager.js";
import {csDirtyList,csLeaveAsk} from "./devices.js";
import {detListOn,dwPropsPatch} from "./detectors.js";
import {ruleUsesFor} from "./rules.js";
import {bulkActive,bulkPeek} from "./shell.js";
import {opKey} from "./queue.js";
export {BRIDGE_CALLS_MAX,BRIDGE_CONFIRM_MUTE,BRIDGE_CONFIRM_NO,BRIDGE_CREATE_KEYS,BRIDGE_JOURNAL,BRIDGE_KEYED,
  BRIDGE_MESSAGES,BRIDGE_OPS,BRIDGE_RESET,BRIDGE_SCOPE_DEPTH,BRIDGE_SCOPED_ACT,BRIDGE_STEP_KEYS,BRIDGE_SUB_LIST_MAX,
  BRIDGE_SUB_STR_MAX,BRIDGE_SUBS_MAX,BRIDGE_TEXT,BRIDGE_TEXT2,bridgeActDesc,bridgeApiItems,bridgeAppliedSteps,
  bridgeAsk,bridgeAskCount,bridgeAsker,bridgeCall,bridgeConfirm,bridgeConfirmBad,bridgeConfirmOpen,
  bridgeConfirmUnmute,bridgeDeleteAsk,bridgeDestName,bridgeDlgOpen,bridgeDraft,bridgeDraftRows,bridgeDrop,bridgeFail,
  bridgeHidden,bridgeHostInfo,bridgeInScope,bridgeJournalScope,bridgeKindLabel,bridgeLive,bridgeMuted,bridgeName,
  bridgeNavigate,bridgeNeedsVersion,bridgeOnEvent,bridgeOpsBuild,bridgeOpsShown,bridgePost,bridgeProblem,
  bridgeQueueDone,bridgeRequest,bridgeStepsOf,bridgeStepText,bridgeStrs,bridgeSubs,bridgeSubscribe,bridgeSubsDrop,
  bridgeT,bridgeUnitCreateBad,bridgeUnitGet,bridgeUnsubscribe,bridgeVal,bridgeVersions,bridgeWatchIds,SUI_APPLY,
  SUI_FLUSH_MS,SUI_H0,SUI_HMAX,SUI_HMIN,SUI_MECH_TABS,SUI_ON,SUI_PROTO,SUI_READY_MS,SUI_THEME_TOKENS,suiCardHtml,
  suiCardNode,suiClose,suiDiff,suiDock,suiDraftApply,suiDraftClean,suiDraftOf,suiErrors,suiErrsHtml,suiFail,suiFailed,
  suiFailHtml,suiFlush,suiFootBlock,suiFrame,suiGen,suiHostInfo,suiHostInfoSet,suiInitLoad,suiInitMsg,suiInitSend,
  suiKindOf,suiMerge,suiOn,suiOnMessage,suiOpen,suiOpenAt,suiOpenSection,suiOriginOf,suiPage,suiPlace,suiPost,
  suiPostSet,suiQueueDone,suiReconcile,suiResetPage,suiRetry,suiRevert,suiRo,suiRoEl,suiSecPaint,suiSync,suiTheme,
  suiTimer,suiUnitOf,suiWarned};
