// ── Журнал: поиск в большом журнале ──
// Отбор, счётчики и каталог видов — на сервере (контракт 0.8.0, возможность journalSearch):
// GET /journal (q, списки и «скрыть», level, actor, around), GET /journal/facets, GET /journal/kinds.
// Список — страницами по курсору: «Назад» и «Вперёд» (prevCursor, nextCursor, контракт 0.9.0), размер — 50, 100 или 200.
// Без journalSearch журнал — прежний список по категориям и периоду: без условий, счётчиков и подсказок.
// Записи для проверки правила (ruleCheckCands) — первая страница журнала, LOG_ROWS
const LOG_ROWS=[];
function logRow(e){return[clockText(e.occurredAt||e.at,false),LOG_KIND_RU[e.category]||e.category,e.text]}
const PJ_HOUR=36e5,PJ_DAY=864e5,PJ_CSV_MAX=50000,PJ_SIZES=[50,100,200],PJ_SIZE_KEY="consolem.journal.pageSize";
let pjPageSize=(()=>{try{const n=+localStorage.getItem(PJ_SIZE_KEY);return PJ_SIZES.includes(n)?n:100}catch(e){return 100}})();
// Группы записи (JournalLevel); служебные консоль скрывает, пока их не попросили
const PJ_LEVELS=[{id:"alarm",n:"Тревога"},{id:"error",n:"Ошибка"},{id:"audit",n:"Аудит"},{id:"info",n:"Информация"},{id:"service",n:"Служебное"}];
const PJ_LEVEL=Object.fromEntries(PJ_LEVELS.map(c=>[c.id,c]));
const PJ_RANGES=[["1h","1 час",PJ_HOUR],["24h","24 часа",PJ_DAY],["7d","7 дней",7*PJ_DAY],["30d","30 дней",30*PJ_DAY]];
function pjSearchOn(){return can("feature:journalSearch")}
function pjFacetsOn(){return pjSearchOn()&&can("listJournalFacets")}
// Условия: наборы ключей — уровень, код вида, uid объекта, логин; n… — «скрыть такие»
function pjQ0(){return{range:"24h",from:null,to:null,cats:null,kinds:null,objs:null,users:null,nkinds:null,nobjs:null,nusers:null,text:"",showDebug:false}}
let pjQ=pjQ0(),pjRes=null,pjBusy=null,pjSeq=0,pjSelId=null,pjSelEv=null,pjList=null,pjTextT=0,pjKinds=null,pjKindsP=null,pjReveal=null,pjNearMode="obj";
function pjQSet(v){return pjQ=v}
function pjResSet(v){return pjRes=v}
function pjSelIdSet(v){return pjSelId=v}
function pjSelEvSet(v){return pjSelEv=v}
const pjNear=new Map(),pjAsked=new Set(),pjPending=new Set();
const pjEsc=escHtml;
const pjNum=n=>Number(n).toLocaleString(uiLang==="en"?"en-US":"ru-RU");
function pjPlural(n,f){const[a,b,c]=i18n(f).split("|");if(uiLang==="en")return n===1?a:(c||b);return plural(n,`${a}|${b}|${c}`)}
// ── Время: в часовом поясе системы, как clockText ──
const PJ_MON=["янв","фев","мар","апр","мая","июн","июл","авг","сен","окт","ноя","дек"];
const PJ_MONF=["января","февраля","марта","апреля","мая","июня","июля","августа","сентября","октября","ноября","декабря"];
const PJ_WD=["воскресенье","понедельник","вторник","среда","четверг","пятница","суббота"];
let pjTzFmt=null,pjTzOf="";
function pjParts(t){
  if(!pjTzFmt||pjTzOf!==sysTz){pjTzFmt=new Intl.DateTimeFormat("en-US",{timeZone:sysTz,year:"numeric",month:"numeric",day:"numeric",weekday:"short",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});pjTzOf=sysTz}
  const p={};pjTzFmt.formatToParts(new Date(t)).forEach(x=>p[x.type]=x.value);
  return{y:+p.year,mo:+p.month-1,d:+p.day,wd:["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].indexOf(p.weekday),h:p.hour,mi:p.minute,s:p.second};
}
function pjDayDiff(t){const a=pjParts(Date.now()),b=pjParts(t);return Math.round((Date.UTC(a.y,a.mo,a.d)-Date.UTC(b.y,b.mo,b.d))/PJ_DAY)}
function pjFmtDay(t){const d=pjParts(t),dd=pjDayDiff(t);return dd===0?i18n("сегодня"):dd===1?i18n("вчера"):`${d.d} ${i18n(PJ_MON[d.mo])}`}
function pjFmt(t){const d=pjParts(t);return`${pjFmtDay(t)} ${d.h}:${d.mi}:${d.s}`}
function pjFmtFull(t){const d=pjParts(t);return`${i18n(PJ_WD[d.wd])}, ${d.d} ${i18n(PJ_MONF[d.mo])} ${d.y}, ${d.h}:${d.mi}:${d.s} (${pjTzName(t)})`}
function pjFmtSpan(a,b){const x=pjParts(a),y=pjParts(b);
  return pjDayDiff(a)===pjDayDiff(b-1)?`${pjFmtDay(a)} ${x.h}:${x.mi}–${y.h}:${y.mi}`:`${pjFmtDay(a)} ${x.h}:${x.mi} – ${pjFmtDay(b)} ${y.h}:${y.mi}`}
const pjIso=t=>new Date(t).toISOString().replace(/\.\d+Z$/,"Z");
// Пояс подписью — «UTC+03:00», смещение на момент t (летнее время); время в файле — ISO 8601 с этим смещением
let pjOffFmt=null,pjOffOf="";
function pjOffMin(t){
  try{if(!pjOffFmt||pjOffOf!==sysTz){pjOffFmt=new Intl.DateTimeFormat("en-US",{timeZone:sysTz,timeZoneName:"longOffset"});pjOffOf=sysTz}
    const g=/GMT([+-])(\d{1,2})(?::?(\d{2}))?/.exec(pjOffFmt.formatToParts(new Date(t)).find(x=>x.type==="timeZoneName")?.value||"");
    return g?(g[1]==="-"?-1:1)*(+g[2]*60+ +(g[3]||0)):0}catch(e){return 0}
}
function pjOffText(t){const o=pjOffMin(t),a=Math.abs(o),p2=x=>String(x).padStart(2,"0");return`${o<0?"-":"+"}${p2(Math.floor(a/60))}:${p2(a%60)}`}
function pjTzName(t=Date.now()){return`UTC${pjOffText(t)}`}
// Подпись пояса в заголовке: пояс без перехода на летнее время — смещение (UTC+03:00); с переходом — имя пояса
// (Europe/Berlin): смещение у записей зимы и лета разное, точное — в подсказке строки и в панели события
function pjTzHead(){const y=new Date().getUTCFullYear(),w=pjOffMin(Date.UTC(y,0,15)),s=pjOffMin(Date.UTC(y,6,15));return w===s?pjTzName():sysTz}
function pjIsoTz(t){return`${new Date(t+pjOffMin(t)*6e4).toISOString().slice(0,19)}${pjOffText(t)}`}
// Подсветка слов поиска: «|» — ИЛИ, пробел — И, кавычки — фраза; «-слово» не подсвечивается
function pjTerms(s){const out=new Set();String(s||"").replace(/"([^"]*)"|(\S+)/g,(m,a,b)=>{let x=(a??b).trim().toLowerCase();if(b!=null&&x.startsWith("-"))return m;x.split("|").forEach(y=>{y=y.trim();if(y)out.add(y)});return m});return[...out]}
function pjHl(text,terms){
  text=String(text??"");if(!terms||!terms.length)return pjEsc(text);
  const re=new RegExp(`(${terms.map(x=>x.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")).join("|")})`,"gi");
  return text.split(re).map((part,j)=>j%2?`<mark>${pjEsc(part)}</mark>`:pjEsc(part)).join("");
}
// ── Справочники: виды событий, объекты, пользователи ──
function pjKindsLoad(){
  if(pjKinds||!can("listJournalKinds"))return Promise.resolve();
  return pjKindsP||(pjKindsP=API.get("/journal/kinds").then(r=>{pjKinds=new Map(r.items.map(k=>[k.id,k]))},()=>{pjKindsP=null}));
}
function pjLevelOf(e){return PJ_LEVEL[e.level]?e.level:e.category==="audit"?"audit":e.category==="alarm"?"alarm":"info"}
function pjLevelName(id){return i18n(PJ_LEVEL[id]?.n||id)}
// Подпись вида — из каталога; вида нет в каталоге — его код, записи без вида — группа
function pjKindName(id,lv){const k=id&&pjKinds?.get(id);return k?textOf(k.label):id||pjLevelName(lv||"info")}
function pjKindLevel(id){return pjKinds?.get(id)?.level||"info"}
// Имя объекта — из кэша дерева; объекта нет в кэше — консоль дочитает его (pjNamesEnsure)
function pjObjNode(id){return id?find(id)?.n||null:null}
// Имя дочитывается — «…»; сервер не нашёл объект — «удалён»
function pjObjName(id){const n=pjObjNode(id);return n?locName(n):pjAsked.has(id)&&!pjPending.has(id)?i18n("удалён"):"…"}
const PJ_OBJ_TYPE={camera:"Камера",server:"Сервер"};
function pjObjType(id){return i18n(PJ_OBJ_TYPE[pjObjNode(id)?.type]||"Объект")}
function pjObjSrv(id){const n=pjObjNode(id);if(!n||!handCam(n))return"";const s=cameraTreeServer(id);return s?locName(s):""}
// Имена — только для видного: строк списка, первых значений фасета «Объект», условий и выбранной записи.
// Пришли имена — список, панель слева, условия и подробности перерисовываются на месте: прокрутка списка остаётся
function pjNamesEnsure(){
  const r=pjRes;if(!r)return;
  const ids=new Set();r.items.forEach(e=>{if(e.deviceId)ids.add(e.deviceId)});
  [...(r.fac?.deviceId||new Map())].sort((a,b)=>b[1]-a[1]).slice(0,60).forEach(([id])=>ids.add(id));
  [pjQ.objs,pjQ.nobjs].forEach(x=>x&&x.forEach(id=>ids.add(id)));
  if(pjSelEv?.deviceId)ids.add(pjSelEv.deviceId);
  const need=[...ids].filter(id=>!pjAsked.has(id)&&!find(id));if(!need.length)return;
  need.forEach(id=>{pjAsked.add(id);pjPending.add(id)});
  hwEnsure(need).then(()=>need.forEach(id=>pjPending.delete(id)),()=>need.forEach(id=>{pjPending.delete(id);pjAsked.delete(id)})).then(pjNamesPaint);
}
function pjNamesPaint(){
  if(app!=="log"||logFilt==="ops"||!pjRes)return;
  pjList?.update(pjRes.items,false);
  const sn=pjbSnap();renderTree();pjbFlip(sn);
  const c=document.getElementById("pjaConds");if(c)c.outerHTML=pjaCondsHtml();
  pjaHdSync();pjMountDet();
}
// Автор: логин или «система» (так сервер пишет действия оборудования и расписаний)
const PJ_SYSTEM="система";
function pjActorName(a){return a===PJ_SYSTEM?i18n("система"):a}
function pjRuleName(id){return rules.find(r=>r.id===id)?.name||i18n("Правило")}
// ── Запрос: условия → параметры GET /journal и /journal/facets ──
function pjParams(){
  const q=pjQ,p={};
  if(q.range==="custom"&&q.from!=null){p.from=pjIso(q.from);p.to=pjIso(q.to)}
  else p.from=pjIso(Date.now()-(PJ_RANGES.find(r=>r[0]===q.range)||PJ_RANGES[1])[2]);
  if(!pjSearchOn()){if(logFilt!=="all"&&LOG_KIND_RU[logFilt])p.category=logFilt;return p}
  if(q.text)p.q=q.text;
  if(q.cats)p.level=[...q.cats].join(",");else if(!q.showDebug)p.levelNot="service";
  const L=(k,s)=>{if(s&&s.size)p[k]=[...s].join(",")};
  L("kind",q.kinds);L("kindNot",q.nkinds);L("deviceId",q.objs);L("deviceIdNot",q.nobjs);L("actor",q.users);L("actorNot",q.nusers);
  if(p.deviceId||p.deviceIdNot)p.deviceMatch="exact";
  return p;
}
// Ключ запроса — без «сейчас»: период «24 часа» остаётся тем же запросом, пока его не сменили
function pjKey(){const p=pjParams();if(pjQ.range!=="custom")p.from=pjQ.range;return JSON.stringify(p)}
function pjFacMaps(f){const m={};Object.entries(f||{}).forEach(([k,a])=>m[k]=new Map(a.map(x=>[x.value,x.count])));return m}
// Отвечает последний запрос: ответ на прежний, пришедший позже по сети, не считается
function pjRun(){
  const key=pjKey();if(pjRes&&pjRes.key===key||pjBusy===key)return;
  pjBusy=key;const seq=++pjSeq,p=pjParams(),t0=performance.now();
  Promise.all([API.get("/journal",{...p,limit:pjPageSize}),pjFacetsOn()?API.get("/journal/facets",p):null,pjKindsLoad()]).then(([l,f])=>{
    if(seq!==pjSeq)return;pjBusy=null;
    pjRes={key,p,items:l.items,next:l.nextCursor||null,prev:l.prevCursor||null,off:l.offset??0,cur:null,hist:[],withheld:l.withheldCount||0,fac:f?pjFacMaps(f.facets):null,total:f?f.total:l.items.length,base:f?f.periodTotal:null,more:f?.more||{},ms:Math.round(performance.now()-t0)};
    if(pjSelEv&&!pjReveal&&!pjSelOk(pjSelEv)){pjSelId=null;pjSelEv=null}
    pjNear.clear();
    pjNamesEnsure();pjPaint();pjRevealStep();
  }).catch(e=>{if(seq!==pjSeq)return;pjBusy=null;toast(problemText(e))});
}
// Страница списка: «Вперёд» — nextCursor, «Назад» — prevCursor прежнего ответа, тот же отбор. Система без prevCursor
// (без journalAudit) — «Назад» по своему списку курсоров прочитанных страниц (hist; null — первая страница).
// Номер первой записи — offset ответа; нет его — консоль считает сама. Курсор просрочен — консоль читает отбор заново
function pjPage(dir){
  const r=pjRes;if(!r||r.loading)return;
  const back=dir<0,own=back&&!r.prev;
  if(back?!(r.prev||r.hist.length):!r.next)return;
  const cur=back?(r.prev||r.hist[r.hist.length-1]):r.next;
  r.loading=true;pjPgPaint();
  API.get("/journal",{...r.p,limit:pjPageSize,...(cur?{cursor:cur}:{})}).then(l=>{
    r.loading=false;if(pjRes!==r)return;
    if(back){r.hist.pop()}else r.hist.push(r.cur);
    r.cur=cur||null;
    r.off=!cur?0:l.offset??Math.max(0,back?r.off-pjPageSize:r.off+r.items.length);
    if(own&&!r.hist.length)r.off=0;
    r.items=l.items;r.next=l.nextCursor||null;r.prev=l.prevCursor||null;r.withheld=l.withheldCount||0;
    pjNamesEnsure();pjList?.update(r.items,false);pjList?.scrollToRow(0);pjPgPaint();pjRevealStep();
  }).catch(e=>{r.loading=false;if(pjRes!==r)return;pjPgPaint();
    if(e?.problem?.code==="INVALID_CURSOR"){r.key=null;pjRun();return}
    toast(problemText(e))});
}
// Размер страницы: отбор — заново с первой страницы; ответ на прежний запрос (другой limit) не считается
function pjSetPageSize(v){
  if(!PJ_SIZES.includes(+v))return;pjPageSize=+v;
  try{localStorage.setItem(PJ_SIZE_KEY,String(pjPageSize))}catch(e){}
  if(pjRes)pjRes.key=null;pjBusy=null;pjRun();
}
// Листалка под списком — как pagerHtml: «Записи 101–200 из N», «Назад», «Вперёд», размер страницы.
// Разметка рисуется один раз; смена страницы меняет только текст и доступность кнопок: фокус клавиатуры
// остаётся на нажатой кнопке, а область aria-live — та же, и чтец экрана читает новую подпись
function pjPgInfo(){
  const r=pjRes,a=r.items.length?r.off+1:0,b=r.off+r.items.length,n=r.fac?r.total:null;
  return(n!=null?i18n("Записи {a}–{b} из {n}"):i18n("Записи {a}–{b}")).replace("{a}",pjNum(a)).replace("{b}",pjNum(b)).replace("{n}",pjNum(n??0));
}
function pjPgHtml(){
  const t=i18n,step=(dir,icon,label)=>`<button type="button" class="pg-b pj-pg-b" data-pg-dir="${dir}" data-tip="${pjEsc(label)}" ${onEv("click",["pjPage",dir])}>${dir<0?icon:""}<span>${pjEsc(label)}</span>${dir>0?icon:""}</button>`;
  return`<span class="pj-pg-n" aria-live="polite"></span>
    <div class="pg-nav">${step(-1,lu("chevron-left"),t("Назад"))}${step(1,lu("chevron-right"),t("Вперёд"))}</div>
    <label class="pg-size">${pjEsc(t("На странице"))} <select ${onEv("change",["pjSetPageSize",onEv.value])}>${PJ_SIZES.map(v=>`<option value="${v}">${v}</option>`).join("")}</select></label>`;
}
function pjPgPaint(){
  const el=document.getElementById("pjPg"),r=pjRes;if(!el||!r)return;
  if(!el.querySelector(".pj-pg-n"))el.innerHTML=pjPgHtml();
  const n=el.querySelector(".pj-pg-n"),txt=pjPgInfo();if(n.textContent!==txt)n.textContent=txt;
  el.setAttribute("aria-busy",String(!!r.loading));
  const[bk,fw]=el.querySelectorAll(".pj-pg-b"),had=document.activeElement;
  bk.disabled=!(r.prev||r.hist.length);fw.disabled=!r.next;
  // Нажатая кнопка стала недоступной (первая или последняя страница) — фокус на соседнюю
  if((had===bk||had===fw)&&had.disabled){const o=had===bk?fw:bk;if(!o.disabled)o.focus()}
  const sel=el.querySelector("select");if(sel&&+sel.value!==pjPageSize)sel.value=String(pjPageSize);
}
// Выбранная запись остаётся в панели, пока подходит под условия: страница списка может её не содержать
function pjSelOk(e){
  const q=pjQ,lv=pjLevelOf(e),t=Date.parse(e.occurredAt||e.at),in_=(s,v)=>!s||s.has(v),out=(s,v)=>!(s&&s.has(v));
  const span=q.range==="custom"?[q.from,q.to]:[Date.now()-(PJ_RANGES.find(r=>r[0]===q.range)||PJ_RANGES[1])[2],Infinity];
  return t>=span[0]&&t<=span[1]&&(q.cats?q.cats.has(lv):lv!=="service"||q.showDebug)&&in_(q.kinds,e.kind)&&out(q.nkinds,e.kind)
    &&in_(q.objs,e.deviceId)&&out(q.nobjs,e.deviceId)&&in_(q.users,e.actor)&&out(q.nusers,e.actor);
}
// Переход к записи (ссылка на событие): страницы дочитываются, пока запись не появится в списке
function pjRevealStep(){
  const id=pjReveal;if(!id||!pjRes)return;
  const j=pjRes.items.findIndex(e=>e.id===id);
  if(j>=0){pjReveal=null;setTimeout(()=>{if(pjList){pjList.select(id);pjList.scrollToRow(j,true);pjList.flash(id)}},60);return}
  if(pjRes.next&&(pjRes.off+pjRes.items.length)<pjPageSize*20)pjPage(1);else pjReveal=null;
}
function pjPaint(){if(app!=="log")return;const sn=pjbSnap();logUI();renderTree();pjbFlip(sn)}
function pjRangeName(){if(pjQ.range==="custom")return pjFmtSpan(pjQ.from,pjQ.to);const x=PJ_RANGES.find(r=>r[0]===pjQ.range);return i18n(`за ${x?x[1]:"24 часа"}`)}
// Свой период (range «custom») задаёт только ссылка на событие: снятие чипа «Период» возвращает 24 часа
function pjBaseRange(){return pjQ.range==="custom"?"24h":pjQ.range}
function pjSetRange(id){pjQ={...pjQ,range:id,from:null,to:null};pjRefresh()}
// Исключение: «≠» скрывает такие события; включение того же значения снимает исключение
const PJ_NF={kinds:"nkinds",objs:"nobjs",users:"nusers"};
function pjSetVal(f,v,neg){
  const nf=PJ_NF[f];if(!nf){pjToggle(f,v);return}
  const inc=new Set(pjQ[f]||[]),exc=new Set(pjQ[nf]||[]);
  if(neg){exc.add(v);inc.delete(v)}else{inc.add(v);exc.delete(v)}
  pjQ={...pjQ,[f]:inc.size?inc:null,[nf]:exc.size?exc:null};pjRefresh();
}
function pjUnEx(f,v){const nf=PJ_NF[f],s=new Set(pjQ[nf]||[]);s.delete(v);pjQ={...pjQ,[nf]:s.size?s:null};pjRefresh()}
function pjFlip(f,v){const nf=PJ_NF[f];if(pjQ[nf]?.has(v))pjSetVal(f,v,false);else pjSetVal(f,v,true)}
function pjToggle(field,v){
  const s=new Set(pjQ[field]||[]);s.has(v)?s.delete(v):s.add(v);
  pjQ={...pjQ,[field]:s.size?s:null};pjRefresh();
}
// «Только»: значение включено, его исключение снято — иначе «= root» и «≠ root» вместе дали бы пустой список
function pjOnly(field,v){const nf=PJ_NF[field],x=nf&&pjQ[nf]?new Set(pjQ[nf]):null;x?.delete(v);pjQ={...pjQ,[field]:new Set([v]),...(nf?{[nf]:x&&x.size?x:null}:{})};pjRefresh()}
function pjClear(field){pjQ={...pjQ,[field]:null,...(PJ_NF[field]?{[PJ_NF[field]]:null}:{})};pjRefresh()}
function pjShowDebug(on){pjQ={...pjQ,showDebug:!!on};pjRefresh()}
function pjResetAll(){pjaClearText();pjQ=pjQ0();pjSelId=null;pjSelEv=null;pjRefresh()}
function pjSum(extra=""){
  const r=pjRes;if(!r)return"";
  const hidden=r.fac&&!pjQ.cats&&!pjQ.showDebug?r.fac.level?.get("service")||0:0,n=r.total;
  // «Показано N из M» (правило фильтров): M — события периода без условий
  return`<span>${pjEsc(i18n("Показано"))} <b>${pjNum(n)}${r.fac||!r.next?"":"+"}</b>${r.base!=null?` ${pjEsc(i18n("из"))} ${pjNum(r.base)}`:""} ${pjEsc(pjPlural(r.base??n,"события|событий|событий"))} ${pjEsc(pjRangeName())}</span>
    ${hidden?`<span>· ${pjEsc(i18n("Консоль скрывает служебные события: {n}.").replace("{n}",pjNum(hidden)))} <button type="button" class="lk lk-act" ${onEv("click",["pjShowDebug",true])}>${pjEsc(i18n("Показать"))}</button></span>`:""}
    ${pjQ.showDebug&&!pjQ.cats?`<span>· <button type="button" class="lk lk-act" ${onEv("click",["pjShowDebug",false])}>${pjEsc(i18n("Скрыть служебные"))}</button></span>`:""}
    ${r.withheld?`<span>· ${pjEsc(i18n("скрыто правами"))}: ${pjNum(r.withheld)}</span>`:""}
    <span class="pj-mu">· ${pjEsc(i18n("Консоль отобрала их за {ms} мс.").replace("{ms}",r.ms))}</span>${extra}`;
}
// ── Список: строки рисуются только в окне прокрутки ──
// Широкий список — одна строка на событие; узкий — две: описание уходит на вторую.
// Строки — прочитанные страницы; у конца прокрутки консоль читает следующую.
function pjListMake(host,o){
  if(!host)return null;
  const t=i18n,compact=o.cols==="compact";
  host.innerHTML=`<div class="pj-l${compact?" pj-l-c":""}"><div class="pj-lh" aria-hidden="true"></div>
    <div class="pj-ls" tabindex="0" role="listbox" aria-label="${pjEsc(t("События"))}"><div class="pj-lsp"></div><div class="pj-lr"></div></div></div>`;
  const box=host.firstElementChild,hd=host.querySelector(".pj-lh"),sc=host.querySelector(".pj-ls"),sp=host.querySelector(".pj-lsp"),rows=host.querySelector(".pj-lr");
  const st={items:o.items,more:!!o.more,sel:o.sel??null,terms:o.terms||[],two:null,rh:32,total:o.total};
  const at=id=>st.items.findIndex(e=>e.id===id);
  const height=()=>{sp.style.height=`${(st.items.length+(st.more?1:0))*st.rh}px`};
  function mode(){
    const two=(host.clientWidth||900)<(compact?620:860);
    if(two===st.two)return false;
    st.two=two;st.rh=two?52:32;box.classList.toggle("pj-two",two);
    hd.innerHTML=`<span data-tip="${pjEsc(t("Время в часовом поясе системы: {z}").replace("{z}",`${sysTz}, ${pjTzName()}`))}">${pjEsc(t("Время"))} <span class="pj-tz">${pjEsc(pjTzHead())}</span></span><span>${pjEsc(t("Событие"))}</span>${compact?"":`<span>${pjEsc(t("Объект"))}</span>`}<span>${pjEsc(t("Пользователь"))}</span>${two?"":`<span>${pjEsc(t("Описание"))}</span>`}`;
    height();return true;
  }
  let raf=0;
  function draw(){
    raf=0;mode();const RH=st.rh,n=st.items.length;
    if(!n){rows.style.transform="";sc.removeAttribute("aria-activedescendant");rows.innerHTML=`<div class="pj-empty" role="presentation">${o.empty||pjEsc(t("Нет событий, которые подходят под условия. Изменить условия поиска."))}</div>`;return}
    const top=sc.scrollTop,vh=sc.clientHeight||600,a=Math.max(0,Math.floor(top/RH)-8),b=Math.min(n,Math.ceil((top+vh)/RH)+8);
    let h="";
    for(let j=a;j<b;j++){
      const e=st.items[j],lv=pjLevelOf(e),kn=pjKindName(e.kind,lv),cn=pjLevelName(lv),t0=Date.parse(e.occurredAt||e.at),on=e.id===st.sel;
      const on2=e.deviceId?pjObjName(e.deviceId):"";
      h+=`<div class="pj-r pj-c-${lv}${on?" on":""}" data-id="${pjEsc(e.id)}" id="pjR${pjEsc(e.id)}" role="option" aria-selected="${on}" aria-posinset="${j+1}" aria-setsize="${st.total??n}">
        <span class="pj-t" data-tip="${pjEsc(pjFmtFull(t0))}">${pjEsc(pjFmt(t0))}</span>
        <span class="pj-k" data-tip="${pjEsc(`${kn} · ${cn}`)}"><i class="pj-dot pj-c-${lv}"></i>${pjHl(kn,st.terms)}</span>
        ${compact?"":`<span>${e.deviceId?`<button type="button" class="pj-cell" tabindex="-1" data-f="obj" data-v="${pjEsc(e.deviceId)}" data-tip="${pjEsc(t("Добавить условие: объект «{o}»").replace("{o}",on2))}">${pjHl(on2,st.terms)}</button>`:'<span class="pj-mu">—</span>'}</span>`}
        <span>${e.actor?`<button type="button" class="pj-cell${e.actor===PJ_SYSTEM?" pj-mu":""}" tabindex="-1" data-f="user" data-v="${pjEsc(e.actor)}" data-tip="${pjEsc(t("Добавить условие: пользователь {u}").replace("{u}",pjActorName(e.actor)))}">${pjHl(pjActorName(e.actor),st.terms)}</button>`:'<span class="pj-mu">—</span>'}</span>
        <span class="pj-x" data-tip="${pjEsc(e.text)}">${pjHl(e.text,st.terms)}</span></div>`;
    }
    if(st.more&&b>=n)h+=`<div class="pj-r pj-r-more" role="presentation"><span class="pj-mu">${pjEsc(t("Консоль читает следующие события…"))}</span></div>`;
    rows.style.transform=`translateY(${a*RH}px)`;rows.innerHTML=h;
    if(st.more&&b>=n-20)o.onEnd&&o.onEnd();
  }
  const ask=()=>{if(!raf)raf=requestAnimationFrame(draw)};
  sc.addEventListener("scroll",ask,{passive:true});
  // Список монтируют в тот же узел много раз: прежний наблюдатель размера снимаем
  host._pjRo?.disconnect();if(window.ResizeObserver){host._pjRo=new ResizeObserver(ask);host._pjRo.observe(host)}
  rows.addEventListener("click",ev=>{
    const c=ev.target.closest(".pj-cell");
    if(c&&o.onFilter){ev.stopPropagation();o.onFilter(c.dataset.f,c.dataset.v);return}
    const r=ev.target.closest(".pj-r[data-id]");if(!r)return;
    ctl.select(r.dataset.id);o.onPick&&o.onPick(st.items[at(r.dataset.id)]);
  });
  sc.addEventListener("keydown",ev=>{
    if(ev.key!=="ArrowDown"&&ev.key!=="ArrowUp")return;ev.preventDefault();
    if(!st.items.length)return;
    let j=at(st.sel);j=j<0?0:Math.max(0,Math.min(st.items.length-1,j+(ev.key==="ArrowDown"?1:-1)));
    ctl.select(st.items[j].id);ctl.reveal(j);o.onPick&&o.onPick(st.items[j]);
  });
  const ctl={
    select(id){st.sel=id;rows.querySelectorAll(".pj-r[data-id]").forEach(el=>{const on=el.dataset.id===id;el.classList.toggle("on",on);el.setAttribute("aria-selected",on)});
      if(id&&rows.querySelector(`[data-id="${CSS.escape(id)}"]`))sc.setAttribute("aria-activedescendant","pjR"+id);else sc.removeAttribute("aria-activedescendant")},
    reveal(j){const y=j*st.rh;if(y<sc.scrollTop)sc.scrollTop=y;else if(y+st.rh>sc.scrollTop+sc.clientHeight)sc.scrollTop=y+st.rh-sc.clientHeight},
    scrollToRow(j,center){mode();sc.scrollTop=Math.max(0,j*st.rh-(center?sc.clientHeight/2-st.rh:0));ask()},
    flash(id){setTimeout(()=>{const el=rows.querySelector(`.pj-r[data-id="${CSS.escape(id)}"]`);if(el&&o.flash)o.flash(el)},40)},
    update(items,more){st.items=items;st.more=more;height();ask()},
    has(id){return at(id)>=0},
    index:at,
    get sc(){return sc}
  };
  mode();draw();
  return ctl;
}
function pjMountList(host,o={}){
  const r=pjRes;
  pjList=pjListMake(host,{items:r.items,more:false,total:r.total,sel:pjSelId,terms:pjTerms(pjQ.text),cols:o.cols,empty:o.empty,
    onPick:e=>{pjSelId=e.id;pjSelEv=e;pjMountDet()},
    onFilter:o.onFilter||((f,v)=>{if(pjSearchOn())pjSetVal(f==="obj"?"objs":"users",v,false)}),
    flash:el=>accFlash(()=>[el],true)});
  return pjList;
}
// ── Панель события ──
const PJ_DETECTOR={motion:"Детектор движения",line:"Пересечение линии"};
function pjFx(f,v){
  if(!pjSearchOn())return"";
  return`<span class="pj-fx"><button type="button" data-pj-act="inc" data-f="${f}" data-v="${pjEsc(v)}" data-tip="${pjEsc(i18n("Показать только такие события"))}" aria-label="${pjEsc(i18n("Показать только такие события"))}">=</button><button type="button" data-pj-act="exc" data-f="${f}" data-v="${pjEsc(v)}" data-tip="${pjEsc(i18n("Скрыть такие события"))}" aria-label="${pjEsc(i18n("Скрыть такие события"))}">≠</button></span>`;
}
function pjDetailHtml(e){
  const t=i18n;
  if(!e)return`<div class="pj-det pj-det-0"><p class="pj-mu">${pjEsc(t("Выбрать событие в списке. Панель покажет подробности, ссылки на объект и видео, события рядом."))}</p></div>`;
  const lv=pjLevelOf(e),f=e.fields||{},at=Date.parse(e.occurredAt||e.at),kv=[];
  kv.push([t("Событие"),`${pjEsc(pjKindName(e.kind,lv))}${e.kind?pjFx("kinds",e.kind):""}`]);
  if(e.deviceId)kv.push([pjObjType(e.deviceId),`<button type="button" class="lk" data-pj-act="obj" data-v="${pjEsc(e.deviceId)}">${pjEsc(pjObjName(e.deviceId))}</button>${pjFx("objs",e.deviceId)}`]);
  if(e.deviceId&&pjObjSrv(e.deviceId))kv.push([t("Сервер"),pjEsc(pjObjSrv(e.deviceId))]);
  if(f.ruleId)kv.push([t("Правило"),`<button type="button" class="lk" data-pj-act="rule" data-v="${pjEsc(f.ruleId)}">${pjEsc(pjRuleName(f.ruleId))}</button>`]);
  kv.push([t("Записано"),pjEsc(e.at&&e.at!==e.occurredAt?pjFmtFull(Date.parse(e.at)):t("в то же время"))]);
  kv.push([t("Кто"),e.actor?`${e.actor===PJ_SYSTEM?pjEsc(pjActorName(e.actor)):`<button type="button" class="lk" data-pj-act="user" data-v="${pjEsc(e.actor)}">${pjEsc(e.actor)}</button>`}${pjFx("users",e.actor)}`:`<span class="pj-mu">${pjEsc(t("неизвестно"))}</span>`]);
  if(f.ip)kv.push([t("Адрес"),pjEsc(f.ip)]);
  if(f.role)kv.push([t("Роль"),pjEsc(f.role)]);
  if(f.storage)kv.push([t("Хранилище"),pjEsc(f.storage)]);
  if(f.detector)kv.push([t("Детектор"),pjEsc(t(PJ_DETECTOR[f.detector]||f.detector))]);
  if(f.direction)kv.push([t("Направление"),pjEsc(f.direction)]);
  if(f.verdict)kv.push([t("Оценка"),pjEsc(f.verdict)]);
  if(f.lostMin!=null)kv.push([t("Потеряно"),pjEsc(`${f.lostMin} ${t("мин")}`)]);
  if(e.source)kv.push([t("Подсистема"),pjEsc(e.source)]);
  // «Было → стало»: все изменённые поля (changes, контракт 0.9.0), иначе одно (change)
  const chs=Array.isArray(f.changes)&&f.changes.length?f.changes:f.change?[f.change]:[];
  const diff=chs.map(ch=>`<div class="pj-diff"><div class="pj-diff-p">${pjEsc(ch.field)}</div><div><span class="pj-mu">${pjEsc(t("Было"))}</span><s>${pjEsc(ch.before)}</s></div><div><span class="pj-mu">${pjEsc(t("Стало"))}</span><b>${pjEsc(ch.after)}</b></div></div>`).join("");
  const cam=e.cameraId||(handCam(pjObjNode(e.deviceId))?e.deviceId:null);
  const acts=[
    cam?`<button type="button" class="btn s pri" data-pj-act="video" data-v="${pjEsc(cam)}">${pjEsc(t("Открыть видео на {t}").replace("{t}",pjFmt(at).replace(/:\d\d$/,"")))}</button>`:"",
    pjSearchOn()&&e.kind?`<button type="button" class="btn s" data-pj-act="similar" data-tip="${pjEsc(t(e.deviceId?"Тот же вид события и тот же объект":"Тот же вид события"))}">${pjEsc(t("Найти похожие"))}</button>`:""
  ].join("");
  return`<div class="pj-det">
    <div class="pj-det-hd"><span class="pj-tag pj-c-${lv}">${pjEsc(pjLevelName(lv))}</span><b>${pjEsc(pjKindName(e.kind,lv))}</b></div>
    <div class="pj-det-t">${pjEsc(t("Случилось"))}: ${pjEsc(pjFmtFull(at))}</div>
    <p class="pj-det-x">${pjEsc(e.text)}</p>${diff}
    <dl class="pj-kv">${kv.map(([a,b])=>`<dt>${pjEsc(a)}</dt><dd>${b}</dd>`).join("")}</dl>
    ${acts?`<div class="pj-acts">${acts}</div>`:""}${pjNearHtml(e)}</div>`;
}
// События рядом: у того же объекта или пользователя (или во всём журнале) — по три до и после; служебные не входят.
// Страницу вокруг записи отдаёт сервер (around); ответ запоминается, пока журнал не перечитан.
function pjNearHtml(e){
  if(!pjSearchOn())return"";
  const t=i18n,byTime=pjNearMode==="time"||!(e.deviceId||e.actor),key=`${e.id}|${byTime?"time":"obj"}`,near=pjNear.get(key);
  if(near===undefined){pjNear.set(key,null);
    const p={around:e.id,limit:7,levelNot:"service"};if(!byTime){if(e.deviceId){p.deviceId=e.deviceId;p.deviceMatch="exact"}else p.actor=e.actor}
    API.get("/journal",p).then(r=>{pjNear.set(key,r.items);if(pjSelId===e.id)pjMountDet()},()=>pjNear.delete(key))}
  const nm=e.deviceId||e.actor?`<span class="pj-seg pj-seg-s" role="group" aria-label="${pjEsc(t("Что показать рядом"))}"><button type="button" class="${byTime?"":"on"}" aria-pressed="${!byTime}" data-pj-act="near" data-v="obj">${pjEsc(t(e.deviceId?"Этот объект":"Этот пользователь"))}</button><button type="button" class="${byTime?"on":""}" aria-pressed="${byTime}" data-pj-act="near" data-v="time">${pjEsc(t("Весь журнал"))}</button></span>`:"";
  const rows=near?near.map(x=>{const lv=pjLevelOf(x),kn=pjKindName(x.kind,lv),on=x.deviceId?pjObjName(x.deviceId):"";
    return`<button type="button" class="pj-nr${x.id===e.id?" on":""}" data-pj-act="pick" data-v="${pjEsc(x.id)}"><span class="pj-t">${pjEsc(pjFmt(Date.parse(x.occurredAt||x.at)))}</span><i class="pj-dot pj-c-${lv}"></i><span data-tip="${pjEsc(kn+(on?" · "+on:""))}">${pjEsc(kn)}${byTime&&on?`<span class="pj-mu"> · ${pjEsc(on)}</span>`:""}</span></button>`}).join(""):`<p class="pj-mu">${pjEsc(t("Консоль читает события рядом…"))}</p>`;
  return`<div class="pj-near"><div class="pj-near-h"><span>${pjEsc(t("Рядом"))}</span>${nm}</div>${rows}</div>`;
}
function pjMountDet(){
  const host=document.getElementById("pjDet");if(!host)return;
  host.innerHTML=pjDetailHtml(pjSelEv);
  if(!host._pjActs){host._pjActs=true;host.addEventListener("click",ev=>{const b=ev.target.closest("[data-pj-act]");if(b&&host.contains(b))pjAct(b.dataset.pjAct,b.dataset.v,b.dataset.f)})}
}
function pjOpenUser(l){const u=(accData()?accUsers():[]).find(x=>x.login===l);if(u){goApp("acc");accGo("user:"+u.id)}else toast(i18n("Пользователя {l} нет в разделе «Права» этой консоли").replace("{l}",l))}
function pjAct(act,v,f){
  const e=pjSelEv;
  if(act==="obj"){openNode(v,{app:"hw",tab:"gen"});hwFlashLanding();return}
  if(act==="video"){openNode(v,{app:"hw",tab:can("startUnitLive")?"view":"rec"});hwFlashLanding();return}
  if(act==="rule"){goApp("rules");ruleOpen(v,true);return}
  if(act==="user"){pjOpenUser(v);return}
  if(act==="inc"||act==="exc"){pjSetVal(f,v,act==="exc");return}
  if(act==="near"){pjNearMode=v;pjMountDet();return}
  if(act==="pick"){
    const x=[...pjNear.values()].flat().find(y=>y&&y.id===v);if(!x)return;
    pjSelId=v;pjSelEv=x;const j=pjList?pjList.index(v):-1;
    if(j>=0){pjList.select(v);pjList.scrollToRow(j,true);pjList.flash(v)}
    else{pjList?.select(null);toast(i18n("Это событие не попадает в текущий отбор. Подробности показывает панель справа."))}
    pjMountDet();return;
  }
  if(act==="similar"&&e){pjaClearText();pjQ={...pjQ,kinds:new Set([e.kind]),objs:e.deviceId?new Set([e.deviceId]):null,users:null,cats:null,nkinds:null,nobjs:null,nusers:null,text:"",showDebug:pjLevelOf(e)==="service"};pjRefresh();return}
}
// Экспорт CSV: все события текущего отбора, не только страница. Есть exportJournal (контракт 0.9.0) — файл собирает сервер,
// целиком; нет — консоль дочитывает страницы по курсору тем же отбором, не больше PJ_CSV_MAX строк. Столбцы в обоих случаях
// одни: время «Случилось» и «Записано» — ISO 8601 со смещением пояса системы, «Кто», IP-адрес, «Было → стало».
// Разделитель — «;» для русского Excel и «,» для английского; BOM — чтобы Excel прочитал UTF-8. Значение с «=», «+», «-»
// или «@» в начале — с апострофом: иначе Excel выполнит его как формулу.
let pjCsvBusy=false;
function pjCsvSave(text,name,n,cut){
  const url=URL.createObjectURL(new Blob([text],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),4000);
  const w=`${pjNum(n)} ${pjPlural(n,"событие|события|событий")}`;
  toast(cut?i18n("Консоль выгрузила первые {n} из {m} в файл {f}. Чтобы выгрузить остальные, уточнить условия поиска.").replace("{n}",w).replace("{m}",pjNum(cut)).replace("{f}",name)
    :i18n("Консоль выгрузила {n} в файл {f}.").replace("{n}",w).replace("{f}",name));
}
async function pjCsv(){
  const r=pjRes;if(!r||!r.items.length){toast(i18n("Нет событий для экспорта. Изменить условия поиска."));return}
  if(pjCsvBusy)return;pjCsvBusy=true;
  const now=pjParts(Date.now()),p2=x=>String(x).padStart(2,"0"),name0=`journal-${now.y}${p2(now.mo+1)}${p2(now.d)}-${now.h}${now.mi}.csv`;
  const sep=uiLang==="ru"?";":",";
  try{
    toast(i18n("Консоль готовит файл CSV…"));
    if(can("exportJournal")){
      const qs=new URLSearchParams({...r.p,tz:sysTz,lang:uiLang==="en"?"en":"ru",delimiter:sep}).toString();
      const res=await API.raw("GET",`/journal/export?${qs}`);
      if(res.status>=400)throw{status:res.status,problem:res.body};
      const text=String(res.body??""),name=/filename="([^"]+)"/.exec(res.headers?.["content-disposition"]||"")?.[1]||name0;
      pjCsvSave(text,name,Math.max(0,(text.match(/\r\n/g)||[]).length-1),0);
      return;
    }
    const items=[];let next=null,first=true;
    while((first||next)&&items.length<PJ_CSV_MAX){const l=await API.get("/journal",{...r.p,limit:LIM.pageMax,...(next?{cursor:next}:{})});first=false;items.push(...l.items);next=l.nextCursor||null}
    items.length=Math.min(items.length,PJ_CSV_MAX);
    const q=x=>{x=String(x??"");if(/^[=+\-@\t\r]/.test(x))x="'"+x;return/[";,\n\r]/.test(x)?`"${x.replace(/"/g,'""')}"`:x};
    const out=["\ufeff"+["ID",i18n("Случилось"),i18n("Записано"),i18n("Группа"),i18n("Код события"),i18n("Событие"),i18n("Объект"),i18n("ID объекта"),i18n("Кто"),i18n("IP-адрес"),i18n("Было → стало"),i18n("Описание")].map(q).join(sep)];
    items.forEach(e=>{const lv=pjLevelOf(e),f=e.fields||{},ch=f.change;out.push([e.id,pjIsoTz(Date.parse(e.occurredAt||e.at)),pjIsoTz(Date.parse(e.at)),pjLevelName(lv),e.kind||"",pjKindName(e.kind,lv),e.deviceId?pjObjName(e.deviceId):"",e.deviceId||"",pjActorName(e.actor||PJ_SYSTEM),f.ip||"",ch?`${ch.field}: ${ch.before} → ${ch.after}`:"",e.text].map(q).join(sep))});
    pjCsvSave(out.join("\r\n")+"\r\n",name0,items.length,next?r.total:0);
  }catch(e){toast(problemText(e))}
  finally{pjCsvBusy=false}
}
// Ссылка #log открывает журнал, #log=ev:<id> — событие: период ±1 час, служебные видны, строка выбрана и моргает
function pjDeepLink(){
  const m=/^#log(?:=ev:([0-9a-f-]{36}))?$/i.exec(location.hash);if(!m)return false;
  logFiltSet("all");goApp("log");
  if(m[1]&&pjSearchOn())API.get("/journal",{around:m[1],limit:1}).then(l=>{
    const e=l.items.find(x=>x.id===m[1]);if(!e)return;const t=Date.parse(e.occurredAt||e.at);
    pjaClearText();pjQ={...pjQ0(),range:"custom",from:t-PJ_HOUR,to:t+PJ_HOUR,showDebug:true};pjSelId=e.id;pjSelEv=e;pjReveal=e.id;pjRefresh();
  }).catch(e=>toast(problemText(e)));
  return true;
}
function pjTreeRow(lab,on,ev,ic,sub){return`<div class="n ${on?"on":""}" ${onEv("click",ev)}><span class="tw"></span><span class="ici">${lu(ic)}</span><span class="nm" data-tip="${pjEsc(lab)}">${pjEsc(lab)}</span>${sub!=null?`<span class="pj-tree-n">${pjEsc(sub)}</span>`:""}</div>`}
// «Операции» — отдельный экран раздела: отмена и повтор групповых правок
function pjTreeOps(){
  if(!can("listOperations"))return"";
  return`<div data-fk="ops"><div class="pj-tree-h">${pjEsc(i18n("Ещё"))}</div>${logFilt==="ops"&&!logNoJournal()?pjTreeRow(i18n("Все события"),false,["logGo","all"],"scroll-text"):""}${pjTreeRow(i18n("Операции"),logFilt==="ops",["logGo","ops"],"refresh-cw")}</div>`;
}

// ── Строка поиска журнала ──
// Строка поиска и фасеты слева — одни и те же условия. Человек пишет, что помнит, — консоль предлагает
// «объект», «пользователь», «событие», «категория» со счётчиками; выбор становится чипом.
// Ячейка «Объект» или «Пользователь» в строке — тоже чип: «только такие».
let pjaIn="",pjaTexts=[],pjaSugOpen=false,pjaAt=0,pjaItems=[],pjaFocus=false;
function pjaInSet(v){return pjaIn=v}
const PJA_KEY="consolem.journal.saved",PJA_RKEY="consolem.journal.recent";
function pjaSaved(){try{return JSON.parse(localStorage.getItem(PJA_KEY)||"[]")}catch(e){return[]}}
// false — браузер не дал записать (приватное окно, запрет хранилища)
function pjaSaveList(a){try{localStorage.setItem(PJA_KEY,JSON.stringify(a.slice(0,8)));return true}catch(e){return false}}
// Текст условий снимают «Сбросить всё», «Найти похожие» и ссылка на событие
function pjaClearText(){pjaTexts=[];pjaIn=""}
// Чип условия: «=» — только такие, «≠» — скрыть такие; щелчок по чипу меняет одно на другое
function pjaChipList(){
  const ch=[];
  const add=(lab,val,rm,o={})=>ch.push(`<span class="pj-chip${o.ex?" ex":""}" data-ck="${pjEsc(o.k||rm.join(":"))}">${o.flip?`<button type="button" class="pja-cv" data-tip="${pjEsc(i18n(o.ex?"Консоль скрывает такие события. Щёлкнуть, чтобы показать только их":"Консоль показывает только такие события. Щёлкнуть, чтобы скрыть их"))}" ${onEv("click",o.flip)}><i>${pjEsc(lab)}</i> <b>${o.ex?"≠":"="}</b> <span class="pja-v" data-tip="${pjEsc(val)}">${pjEsc(val)}</span></button>`:`<i>${pjEsc(lab)}:</i> <span class="pja-v" data-tip="${pjEsc(val)}">${pjEsc(val)}</span>`}<button type="button" aria-label="${pjEsc(i18n("Убрать условие"))}" data-tip="${pjEsc(i18n("Убрать условие"))}" ${onEv("click",rm)}>${lu("x")}</button></span>`);
  const L={objs:pjObjType,users:()=>i18n("Пользователь"),kinds:()=>i18n("Событие")};
  const V={objs:pjObjName,users:pjActorName,kinds:v=>pjKindName(v)};
  ["objs","users","kinds"].forEach(f=>{
    (pjQ[f]?[...pjQ[f]]:[]).forEach(v=>add(L[f](v),V[f](v),["pjToggle",f,v],{flip:["pjFlip",f,v]}));
    (pjQ[PJ_NF[f]]?[...pjQ[PJ_NF[f]]]:[]).forEach(v=>add(L[f](v),V[f](v),["pjUnEx",f,v],{ex:1,flip:["pjFlip",f,v]}));
  });
  (pjQ.cats?[...pjQ.cats]:[]).forEach(v=>add(i18n("Категория"),pjLevelName(v),["pjToggle","cats",v]));
  pjaTexts.forEach((t,j)=>add(i18n("Текст"),`«${t}»`,["pjaTextDel",j],{k:"t:"+t}));
  if(pjQ.range==="custom")add(i18n("Период"),pjFmtSpan(pjQ.from,pjQ.to),["pjaPeriodDel"],{k:"range"});
  return ch;
}
function pjaChips(){return pjaChipList().join("")}
function pjaTextDel(j){pjaTexts=pjaTexts.filter((x,k)=>k!==j);pjRefresh()}
// Снять свой период: вернуть 24 часа
function pjaPeriodDel(){pjSetRange(pjBaseRange())}
function pjaMount(){
  const inp=document.getElementById("pjaIn");
  if(inp&&inp.value!==pjaIn)inp.value=pjaIn;
  if(pjaFocus&&inp&&document.activeElement!==inp){inp.focus();inp.setSelectionRange(pjaIn.length,pjaIn.length)}
  const sum=document.getElementById("pjSum");
  if(sum)sum.innerHTML=pjSum(`<span class="pja-save"><button type="button" class="lk lk-act" ${onEv("click",["pjCsv"])}>${lu("download")} ${pjEsc(i18n("Экспорт CSV"))}</button>${pjSearchOn()?`<button type="button" class="lk lk-act" ${onEv("click",["pjaSave"])}>${lu("star")} ${pjEsc(i18n("Сохранить поиск"))}</button>`:""}</span>`);
  // Ячейка «Объект» или «Пользователь» добавляет условие «=» (подсказка ячейки говорит то же)
  pjMountList(document.getElementById("pjList"));
  pjPgPaint();
  pjMountDet();
  if(pjaSugOpen)pjaSugPaint();
}
function pjaLoadGo(j){logFiltSet("all");pjaLoad(j);paint()}
function pjaBarDown(e){if(e.target.closest("button"))return;e.preventDefault();pjaFocus=true;document.getElementById("pjaIn")?.focus()}
function pjaFocusOn(){pjaFocus=true;pjaSugOpen=true;pjaAt=0;pjaSugPaint()}
// Закрыть подсказки: поле сообщает об этом и чтению с экрана (aria-expanded)
function pjaSugHide(){pjaSugOpen=false;const s=document.getElementById("pjaSug");if(s)s.hidden=true;
  const i=document.getElementById("pjaIn");if(i){i.setAttribute("aria-expanded","false");i.removeAttribute("aria-activedescendant")}}
function pjaFocusOff(){pjaFocus=false;setTimeout(()=>{if(!pjaFocus)pjaSugHide()},120)}
// Щелчок вне строки поиска закрывает подсказки: список и панель не всегда забирают фокус у поля
onListen(import.meta.url,document,"pointerdown",e=>{if(app!=="log"||!pjaSugOpen||e.target.closest?.(".pja-wrap"))return;
  pjaFocus=false;pjaSugHide();document.getElementById("pjaIn")?.blur()},true);
function pjaSugDown(e){e.preventDefault();const it=e.target.closest("[data-k]");if(it)pjaApply(+it.dataset.k)}
function pjaType(v){pjaIn=v;pjaSugOpen=true;pjaAt=0;pjaSugPaint();clearTimeout(pjTextT);pjTextT=setTimeout(pjRefresh,250)}
function pjaKey(e){
  if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();if(!pjaItems.length)return;pjaAt=(pjaAt+(e.key==="ArrowDown"?1:-1)+pjaItems.length)%pjaItems.length;pjaSugPaint();return}
  if(e.key==="Enter"){e.preventDefault();if(pjaSugOpen&&pjaItems.length)pjaApply(pjaAt);else if(pjaIn.trim())pjaCommitText();return}
  if(e.key==="Escape"){if(pjaSugOpen){pjaSugOpen=false;pjaSugPaint()}else if(pjaIn){pjaIn="";pjRefresh()}return}
  if(e.key==="Backspace"&&!pjaIn){pjaPopChip()}
}
function pjaPopChip(){
  if(pjQ.range==="custom"){pjaPeriodDel();return}
  if(pjaTexts.length){pjaTexts.pop();pjRefresh();return}
  for(const f of["cats","nkinds","kinds","nusers","users","nobjs","objs"])if(pjQ[f]){const a=[...pjQ[f]];a.pop();pjQ={...pjQ,[f]:a.length?new Set(a):null};pjRefresh();return}
}
// Тот же текст второй раз — не новое условие: чип не повторяется, прежний моргает
function pjaCommitText(){const t=pjaIn.trim(),dup=pjaTexts.includes(t);if(t&&!dup)pjaTexts.push(t);pjaIn="";pjRefresh();pjaRemember();
  if(t&&dup)accFlash(()=>[...document.querySelectorAll("#pjaConds .pj-chip")].filter(e=>e.dataset.ck==="t:"+t),true)}
// Подсказки: что совпало по имени, со счётчиком «сколько найдётся» в текущем отборе
const PJA_PREFIX={"камера":"cam","объект":"obj","сервер":"srv","пользователь":"user","кто":"user","событие":"kind","тип":"kind","категория":"cat",
  "camera":"cam","object":"obj","server":"srv","user":"user","event":"kind","category":"cat"};
// Префикс условия («камера:») или отрицание («-root», «не root») — ещё не текст: поле ждёт выбора подсказки
const PJA_NEG=/^(?:-|не\s+|not\s+)(.*)$/i,PJA_PFX=/^([a-zа-яё]+):\s*(.*)$/i;
function pjaPending(s){s=s.trim();const m=PJA_PFX.exec(s);return PJA_NEG.test(s)||!!(m&&PJA_PREFIX[m[1].toLowerCase()])}
function pjaFacN(f,v){return pjRes?.fac?.[f]?.get(v)||0}
// Объекты для подсказок и фасета: из счётчиков сервера, условий и кэша дерева (камеры и серверы)
function pjaObjs(withTree){
  const ids=new Set([...(pjRes?.fac?.deviceId?.keys()||[]),...(pjQ.objs||[]),...(pjQ.nobjs||[])]);
  if(withTree)walkAll(n=>{if(n&&(handCam(n)||handOf(n,"server")))ids.add(n.id)});
  return[...ids];
}
function pjaUsers(){return[...new Set([...(pjRes?.fac?.actor?.keys()||[]),...(pjQ.users||[]),...(pjQ.nusers||[]),...(accData()?accUsers().map(u=>u.login):[])])]}
function pjaKindIds(){return[...new Set([...(pjKinds?.keys()||[]),...(pjRes?.fac?.kind?.keys()||[])])]}
function pjaSugItems(){
  const raw=pjaIn.trim(),items=[];
  let scope=null,neg=false,q=raw;
  const nm=PJA_NEG.exec(q);if(nm&&nm[1].trim()){neg=true;q=nm[1].trim()}
  let t=q.toLowerCase();
  const m=PJA_PFX.exec(q);if(m&&PJA_PREFIX[m[1].toLowerCase()]){scope=PJA_PREFIX[m[1].toLowerCase()];t=m[2].toLowerCase()}
  const ok=s=>!t||String(s).toLowerCase().includes(t);
  const G=g=>neg?i18n("Скрыть: {g}").replace("{g}",i18n(g).toLowerCase()):i18n(g);
  if(!raw){
    pjaRecent().forEach(s=>items.push({g:i18n("Недавние"),label:s.name,sub:"",run:()=>pjaLoadQ(s.q)}));
    pjaSaved().forEach((s,j)=>items.push({g:i18n("Мои поиски"),label:s.name,sub:"",run:()=>pjaLoad(j)}));
    pjaExamples().forEach((e,j)=>items.push({g:i18n("Примеры поиска"),label:e.label,sub:"",run:()=>pjaExample(j)}));
    PJ_LEVELS.forEach(c=>items.push({g:i18n("Категория"),label:pjLevelName(c.id),n:pjaFacN("level",c.id),run:()=>pjToggle("cats",c.id)}));
    return items;
  }
  if(!scope&&!neg)items.push({g:i18n("Текст"),label:i18n("Искать «{q}» во всех полях").replace("{q}",raw),sub:i18n("Пробел значит «и», «|» значит «или», кавычки задают точную фразу"),run:pjaCommitText});
  const TY={cam:"camera",srv:"server"};
  if(!scope||scope==="cam"||scope==="srv"||scope==="obj")
    pjaObjs(true).filter(id=>(TY[scope]?pjObjNode(id)?.type===TY[scope]:true)&&ok(pjObjName(id))).sort((a,b)=>pjaFacN("deviceId",b)-pjaFacN("deviceId",a)).slice(0,scope?12:6)
      .forEach(id=>{const s=pjObjSrv(id);items.push({g:G("Объект"),label:pjObjName(id),sub:pjObjType(id)+(s?` · ${s}`:""),n:pjaFacN("deviceId",id),run:()=>pjaPick("objs",id,neg)})});
  if(!scope||scope==="user")pjaUsers().filter(ok).sort((a,b)=>pjaFacN("actor",b)-pjaFacN("actor",a)).slice(0,scope?12:4).forEach(u=>items.push({g:G("Пользователь"),label:pjActorName(u),n:pjaFacN("actor",u),run:()=>pjaPick("users",u,neg)}));
  if(!scope||scope==="kind")pjaKindIds().filter(k=>ok(pjKindName(k))||ok(pjLevelName(pjKindLevel(k)))).sort((a,b)=>pjaFacN("kind",b)-pjaFacN("kind",a)).slice(0,scope?30:5).forEach(k=>items.push({g:G("Событие"),label:pjKindName(k),sub:pjLevelName(pjKindLevel(k)),n:pjaFacN("kind",k),run:()=>pjaPick("kinds",k,neg)}));
  if(!neg&&(!scope||scope==="cat"))PJ_LEVELS.forEach(c=>{if(ok(pjLevelName(c.id)))items.push({g:i18n("Категория"),label:pjLevelName(c.id),n:pjaFacN("level",c.id),run:()=>pjaPick("cats",c.id)})});
  // Поиск по всей консоли из строки журнала: общий поиск с тем же текстом в «Оборудовании»
  if(!pjaPending(raw))items.push({g:i18n("Вся консоль"),label:i18n("Искать «{q}» в оборудовании, разделах и настройках").replace("{q}",raw),sub:"",run:()=>pjaGlobal(raw)});
  return items;
}
function pjaPick(f,v,neg){pjaIn="";pjSelId=null;pjSelEv=null;if(PJ_NF[f])pjSetVal(f,v,!!neg);else{const s=new Set(pjQ[f]||[]);s.add(v);pjQ={...pjQ,[f]:s};pjRefresh()}pjaRemember()}
function pjaApply(k){const it=pjaItems[k];if(!it)return;pjaFocus=true;pjaAt=0;it.run()}
// Поле — combobox: подсказки — listbox с группами, выбранная подсказка — aria-activedescendant
function pjaSugPaint(){
  const box=document.getElementById("pjaSug"),inp=document.getElementById("pjaIn");if(!box)return;
  if(!pjaSugOpen||!pjRes){pjaSugHide();return}
  pjaItems=pjaSugItems();
  inp?.setAttribute("aria-expanded","true");
  if(!pjaItems.length){box.hidden=false;box.innerHTML=`<div role="listbox" id="pjaSugL" aria-label="${pjEsc(i18n("Подсказки поиска"))}"></div><div class="pja-none" role="status">${pjEsc(pjaNone())}</div>`;inp?.removeAttribute("aria-activedescendant");return}
  const t=pjaIn.trim().replace(PJA_NEG,"$1").replace(/^[a-zа-яё]+:\s*/i,"").toLowerCase();
  const groups=[];pjaItems.forEach((it,k)=>{let gr=groups[groups.length-1];if(!gr||gr.g!==it.g)groups.push(gr={g:it.g,ks:[]});gr.ks.push(k)});
  box.innerHTML=`<div role="listbox" id="pjaSugL" aria-label="${pjEsc(i18n("Подсказки поиска"))}">${groups.map((gr,gi)=>`<div role="group" aria-labelledby="pjaG${gi}"><div class="pja-g" id="pjaG${gi}" role="presentation">${pjEsc(gr.g)}</div>${gr.ks.map(k=>{const it=pjaItems[k];
    return`<div class="pja-it${k===pjaAt?" on":""}" id="pjaO${k}" role="option" aria-selected="${k===pjaAt}" data-k="${k}"><span class="pja-l" data-tip="${pjEsc(it.label+(it.sub?" · "+it.sub:""))}">${pjHl(it.label,t?[t]:[])}${it.sub?`<span class="pj-mu"> · ${pjEsc(it.sub)}</span>`:""}</span>${it.n!=null&&pjRes.fac?`<span class="pja-n${it.n?"":" z"}">${pjNum(it.n)}</span>`:""}</div>`}).join("")}</div>`).join("")}</div>`
    +`<div class="pja-foot pj-mu">${pjEsc(i18n("↑↓: выбрать. Enter: добавить. Esc: закрыть. Backspace: убрать последнее условие. «-» перед словом: скрыть такие события."))}</div>`;
  box.hidden=false;
  inp?.setAttribute("aria-activedescendant","pjaO"+pjaAt);
  box.querySelector(".pja-it.on")?.scrollIntoView({block:"nearest"});
}
// Примеры поиска — готовые наборы условий из видов каталога и счётчиков
function pjaExamples(){
  const has=id=>pjKinds?pjKinds.has(id):true,ks=a=>a.filter(has);
  const cam=pjaObjs(false).find(id=>handCam(pjObjNode(id))),root=pjaUsers().includes("root");
  const set=ks(["cam.set","rule.set","role.set"]),fail=ks(["login.fail"]);
  return[
    ...(set.length?[{label:i18n("Кто менял настройки"),set:{kinds:set,range:"7d"}}]:[]),
    ...(fail.length?[{label:i18n("Неудачные входы за 7 дней"),set:{kinds:fail,range:"7d"}}]:[]),
    ...(root?[{label:i18n("Действия пользователей, кроме root"),set:{cats:["audit"],nusers:["root"],range:"24h"}}]:[]),
    {label:i18n("Ошибки за 24 часа"),set:{cats:["error"],range:"24h"}},
    ...(cam?[{label:i18n("Тревоги камеры «{c}»").replace("{c}",pjObjName(cam)),set:{cats:["alarm"],objs:[cam],range:"7d"}}]:[])
  ];
}
function pjaExample(j){const e=pjaExamples()[j];if(!e)return;logFiltSet("all");pjaLoadQ({...e.set,texts:[]})}
// Набор условий из примера, сохранённого или недавнего поиска. Хранятся ключи значений: uid объекта, логин, код вида
const PJA_F=["cats","kinds","objs","users","nkinds","nobjs","nusers"];
function pjaLoadQ(q){pjaTexts=(q.texts||[]).slice();pjaIn="";
  pjQ={...pjQ,range:q.range||"24h",from:null,to:null};PJA_F.forEach(f=>{const a=(q[f]||[]).filter(x=>typeof x==="string"&&x);pjQ[f]=a.length?new Set(a):null});
  pjSelId=null;pjSelEv=null;pjaSugOpen=false;pjRefresh();pjaRemember()}
// Период поиска: свой период (после перехода к событию) поиск не сохраняет, берёт 24 часа
function pjaSnap(){const q={v:3,range:pjBaseRange(),texts:pjaTexts.slice()};PJA_F.forEach(f=>q[f]=pjQ[f]?[...pjQ[f]]:null);return q}
// Имя поиска — по условиям, как на чипах, и период
function pjaName(q){
  const p=[];
  (q.objs||[]).forEach(v=>p.push(pjObjName(v)));(q.nobjs||[]).forEach(v=>p.push(i18n("без {x}").replace("{x}",pjObjName(v))));
  (q.users||[]).forEach(v=>p.push(v));(q.nusers||[]).forEach(v=>p.push(i18n("кроме {x}").replace("{x}",v)));
  (q.kinds||[]).forEach(v=>p.push(pjKindName(v)));(q.nkinds||[]).forEach(v=>p.push(i18n("без «{x}»").replace("{x}",pjKindName(v))));
  (q.cats||[]).forEach(v=>p.push(pjLevelName(v)));(q.texts||[]).forEach(t=>p.push(`«${t}»`));
  const c=p.filter(Boolean);if(!c.length)return"";
  const x=PJ_RANGES.find(r=>r[0]===q.range);return`${c.join(", ")} · ${i18n(x?x[1]:"24 часа")}`;
}
function pjaRecent(){try{return JSON.parse(localStorage.getItem(PJA_RKEY)||"[]")}catch(e){return[]}}
function pjaRemember(){const q=pjaSnap(),name=pjaName(q);if(!name)return;
  try{localStorage.setItem(PJA_RKEY,JSON.stringify([{name,q},...pjaRecent().filter(s=>s.name!==name)].slice(0,5)))}catch(e){}}
// Пустые подсказки объясняют почему: префикс, которого нет, или имя, которого нет
function pjaNone(){
  const raw=pjaIn.trim().replace(PJA_NEG,"$1"),m=PJA_PFX.exec(raw);
  if(m&&!PJA_PREFIX[m[1].toLowerCase()])return i18n("Условия «{p}:» нет. Есть условия: камера:, сервер:, пользователь:, событие:, категория:.").replace("{p}",m[1]);
  if(m)return i18n("Нет значения «{v}» для «{p}:». Проверить имя или убрать «{p}:», чтобы искать по тексту.").replace("{v}",m[2]).replaceAll("{p}",m[1]);
  return i18n("Совпадений нет. Нажать Enter, чтобы искать как текст.");
}
function pjaSave(){
  const q=pjaSnap(),name=pjaName(q)||i18n("Все события");
  if(!pjaSaveList([{name,q},...pjaSaved().filter(s=>s.name!==name)])){toast(i18n("Консоль не сохранила поиск: браузер не дал записать данные."));return}
  renderTree();toast(i18n("Консоль сохранила поиск «{n}». Он есть в панели слева и в подсказках строки поиска.").replace("{n}",name));
}
function pjaLoad(j){const s=pjaSaved()[j];if(s)pjaLoadQ(s.q)}

// ── Фасеты в левой панели ──
// Значения со счётчиками: счётчик поля сервер считает без условия на само поле (GET /journal/facets)
let pjbFind={kinds:"",objs:"",users:""},pjbMore={kinds:false,objs:false,users:false},pjbShut=new Set();
function pjbItems(f){
  const N=(k,v)=>pjaFacN(k,v);
  if(f==="cats")return PJ_LEVELS.map(c=>({v:c.id,label:pjLevelName(c.id),n:N("level",c.id),dot:c.id}));
  if(f==="kinds")return pjaKindIds().map(k=>({v:k,label:pjKindName(k),n:N("kind",k),dot:pjKindLevel(k)}));
  if(f==="objs")return pjaObjs(false).map(id=>({v:id,label:pjObjName(id),n:N("deviceId",id),sub:pjObjType(id).toLowerCase()}));
  return[...new Set([...(pjRes?.fac?.actor?.keys()||[]),...(pjQ.users||[]),...(pjQ.nusers||[])])].map(u=>({v:u,label:pjActorName(u),n:N("actor",u)}));
}
// Категории без выбора — все, кроме служебных
function pjbCatOn(v){return pjQ.cats?pjQ.cats.has(v):v!=="service"||pjQ.showDebug}
function pjbOn(f,v){return f==="cats"?pjbCatOn(v):!!pjQ[f]?.has(v)}
function pjbEx(f,v){return f!=="cats"&&!!pjQ[PJ_NF[f]]?.has(v)}
// Порядок строк — по числу событий. Счётчик поля консоль считает без условия на само поле,
// поэтому флажок не меняет порядок своего раздела: строка под курсором остаётся на месте.
// Выбранное значение, которое не вошло в первые строки, стоит в конце раздела.
function pjbRows(f){
  const all=pjbItems(f),q=(pjbFind[f]||"").toLowerCase();
  const list=f==="cats"?all:all.filter(x=>!q||x.label.toLowerCase().includes(q)).sort((a,b)=>b.n-a.n||a.label.localeCompare(b.label));
  const lim=f==="cats"?99:pjbMore[f]?60:6,shown=list.slice(0,lim),tail=list.slice(lim).filter(x=>pjbOn(f,x.v)||pjbEx(f,x.v));
  const rest=list.length-shown.length-tail.length;
  return[...shown,...tail].map(x=>pjbRow(f,x,q)).join("")
    // Раскрытый список длиннее 60 строк: остальные значения — через поле «Найти»
    +(pjbMore[f]&&f!=="cats"?`<div class="pjb-more" data-fk="m:${f}"><button type="button" class="lk lk-act" ${onEv("click",["pjbMoreSet",f,false])}>${pjEsc(i18n("Свернуть"))}</button>${rest>0?` <span class="pj-mu">${pjEsc(i18n("Ещё {n}: найти их по имени в поле «Найти».").replace("{n}",pjNum(rest)))}</span>`:""}</div>`
      :rest>0?`<button type="button" class="lk lk-act pjb-more" data-fk="m:${f}" ${onEv("click",["pjbMoreSet",f,true])}>${pjEsc(i18n("Показать ещё {n}").replace("{n}",pjNum(rest)))}</button>`:"");
}
// Строка: флажок с подписью и счётчиком; «только» и «без» — кнопки рядом, вне подписи.
// Счётчик и кнопки занимают одно место в конце строки: наведение не меняет ширину подписи.
function pjbRow(f,x,q){
  const on=pjbOn(f,x.v),ex=pjbEx(f,x.v),lab=x.label+(x.sub?` · ${x.sub}`:"");
  return`<div class="pjb-r${on?" on":""}${ex?" ex":""}${x.n||ex?"":" z"}" data-fk="r:${f}:${pjEsc(x.v)}"${ex?` data-tip="${pjEsc(i18n("Консоль скрывает такие события. Флажок вернёт их."))}"`:""}>
    <label class="pjb-lab"><input type="checkbox" ${on?"checked":""} ${onEv("change",["pjbToggle",f,x.v])}>${ex?`<b class="pjb-ne" aria-hidden="true">≠</b>`:""}${x.dot?`<i class="pj-dot pj-c-${x.dot}"></i>`:""}<span class="pjb-l" data-tip="${pjEsc(lab)}">${pjHl(x.label,q?[q]:[])}${x.sub?`<span class="pj-mu"> · ${pjEsc(x.sub)}</span>`:""}</span></label>
    <span class="pjb-end"><span class="pjb-n">${pjNum(x.n)}</span><span class="pjb-acts"><button type="button" class="pjb-only" data-tip="${pjEsc(i18n("Показать только «{x}»").replace("{x}",x.label))}" ${onEv("click",["pjbOnly",f,x.v])}>${pjEsc(i18n("только"))}</button>${f!=="cats"&&!ex?`<button type="button" class="pjb-only" data-tip="${pjEsc(i18n("Скрыть события «{x}»").replace("{x}",x.label))}" ${onEv("click",["pjbNot",f,x.v])}>${pjEsc(i18n("без"))}</button>`:""}</span></span></div>`;
}
function pjbSec(title,f,find){
  const act=f==="cats"?!!pjQ.cats:!!(pjQ[f]||pjQ[PJ_NF[f]]),shut=pjbShut.has(f),n=f==="cats"?0:(pjQ[f]?.size||0)+(pjQ[PJ_NF[f]]?.size||0);
  title=i18n(title);
  return`<div class="pjb-sec${shut?" shut":""}"><div class="pjb-h" data-fk="h:${f}"><button type="button" class="pjb-tg" aria-expanded="${!shut}" ${onEv("click",["pjbShutSet",f])}>${lu("chevron-right")}${pjEsc(title)}${shut&&n?` <span class="pjb-cnt">${n}</span>`:""}</button>${act?`<button type="button" class="lk lk-act" ${onEv("click",["pjClear",f])}>${pjEsc(i18n("сбросить"))}</button>`:""}</div>
    ${shut?"":find?`<input class="pjb-find" data-fk="q:${f}" type="text" placeholder="${pjEsc(i18n("Найти"))}" aria-label="${pjEsc(i18n("Найти: {x}").replace("{x}",title))}" value="${pjEsc(pjbFind[f])}" ${onEv("input",["pjbFindSet",f,onEv.value])}>`:""}
    ${shut?"":`<div id="pjbL-${f}">${pjbRows(f)}</div>`}</div>`;
}
function pjbToggle(f,v){
  logFiltSet("all");
  if(f==="cats"){const eff=new Set(PJ_LEVELS.map(c=>c.id).filter(pjbCatOn));eff.has(v)?eff.delete(v):eff.add(v);
    const def=!eff.size||PJ_LEVELS.every(c=>eff.has(c.id)===(c.id!=="service"));pjQ={...pjQ,cats:def?null:eff,showDebug:false};pjRefresh();return}
  if(pjbEx(f,v)){pjUnEx(f,v);return}
  pjToggle(f,v);
}
function pjbNot(f,v){logFiltSet("all");pjSetVal(f,v,true)}
function pjbOnly(f,v){logFiltSet("all");pjOnly(f,v)}
function pjbShutSet(f){const s=new Set(pjbShut);s.has(f)?s.delete(f):s.add(f);pjbShut=s;const sn=pjbSnap();renderTree();pjbFlip(sn)}
function pjbMoreSet(f,on){pjbMore={...pjbMore,[f]:on};pjbListSet(f)}
// Поиск по значениям меняет только свой список: поле ввода остаётся в фокусе
function pjbFindSet(f,v){pjbFind={...pjbFind,[f]:v};pjbListSet(f);const c=document.getElementById("pjaConds");if(c)c.outerHTML=pjaCondsHtml()}
function pjbListSet(f){const el=document.getElementById("pjbL-"+f);if(!el)return;const sn=pjbSnap();el.innerHTML=pjbRows(f);pjbFlip(sn)}
// Плавность фасетов (правило фильтров): строки, что остались, съезжают на новые места, новые проявляются.
// bulkScopeSnap и bulkScopeFlip работают с одним блоком .bk-scope (по умолчанию «Применить к» в #main), а у панели слева
// фасетов несколько и строки, а не чипы, поэтому у неё свои функции.
// Перерисовка панели заменяет разметку: фокус возвращается на тот же флажок, кнопку или поле.
function pjbSnap(){
  const t=document.getElementById("tree");if(!t||!t.querySelector(".pjb-sec"))return null;
  const m=new Map();t.querySelectorAll("[data-fk]").forEach(el=>m.set(el.dataset.fk,el.getBoundingClientRect().top));
  const a=document.activeElement,fe=a&&t.contains(a)?a.closest("[data-fk]"):null;
  const focus=fe?{k:fe.dataset.fk,n:fe===a?-1:[...fe.querySelectorAll("input,button")].indexOf(a),caret:a.selectionStart??null}:null;
  return{m,focus};
}
function pjbFlip(s){
  const t=document.getElementById("tree");if(!s||!t)return;
  const byK=new Map();t.querySelectorAll("[data-fk]").forEach(el=>byK.set(el.dataset.fk,el));
  if(s.focus&&!t.contains(document.activeElement)){const el=byK.get(s.focus.k),cs=el?el.querySelectorAll("input,button"):[],c=el&&(s.focus.n<0?el:cs[s.focus.n]||cs[cs.length-1]);
    // Кнопки строки видны только при фокусе в строке: сначала фокус на флажок, затем на кнопку
    if(c){if(c.tagName==="BUTTON")el.querySelector("input")?.focus({preventScroll:true});c.focus({preventScroll:true});if(s.focus.caret!=null&&c.setSelectionRange)try{c.setSelectionRange(s.focus.caret,s.focus.caret)}catch(e){}}}
  if(matchMedia("(prefers-reduced-motion: reduce)").matches||!t.animate)return;
  const ease="cubic-bezier(.2,.8,.3,1)";
  byK.forEach((el,k)=>{const o=s.m.get(k);
    if(o==null){el.animate([{opacity:0},{opacity:1}],{duration:200,delay:80,easing:"ease-out",fill:"backwards"});return}
    const dy=o-el.getBoundingClientRect().top;if(Math.abs(dy)>.5)el.animate([{transform:`translateY(${dy}px)`},{transform:"none"}],{duration:260,easing:ease})});
}

// ── Журнал: экран, панель слева и поле в шапке ──
// Строка и фасеты читают и меняют одни условия: выбор в фасете сразу виден чипом над списком.
// Префикс («камера: ») или отрицание («-root») в поле — ещё не текст: список ждёт выбора подсказки
function pjRefresh(){pjQ.text=pjJoinQ([...pjaTexts,pjaPending(pjaIn)?"":pjaIn].filter(Boolean));pjPaint()}
// Чипы текста — «и» между собой, «|» — «или» внутри своего чипа. В q «|» делит весь запрос, поэтому
// чипы раскрываются в «или» из «и»: «камера|сервер» и «вход» — «камера вход|сервер вход». Больше 64 групп — как есть
function pjJoinQ(texts){
  const alt=t=>{const out=[];let cur="",qt=false;for(const ch of t){if(ch==='"'){qt=!qt;cur+=ch}else if(ch==="|"&&!qt){out.push(cur);cur=""}else cur+=ch}out.push(cur);return out.map(x=>x.trim()).filter(Boolean)};
  let groups=[""];
  for(const t of texts){const a=alt(t);if(!a.length)continue;if(groups.length*a.length>64)return texts.join(" ");groups=groups.flatMap(g=>a.map(x=>(g+" "+x).trim()))}
  return groups.filter(Boolean).join("|");
}
// Панель слева: условия поиска, сохранённые поиски и «Операции». Без поиска на сервере — прежние категории
function treeLog(){
  if(logNoJournal())return pjTreeOps();
  if(!pjSearchOn()){const q=qval();return logCats.filter(c=>matchesText(q,c.n)).map(c=>`<div class="n ${logFilt===c.id?"on":""}" data-go="log:${c.id}" ${onEv("click",["logGo",c.id])}><span class="tw"></span><span class="ici">${lu("scroll-text")}</span><span class="nm">${hlText(c.n,q)}</span></div>`).join("")}
  const sv=pjaSaved(),fac=pjFacetsOn()&&pjRes?.fac;
  return`${fac?`${pjbSec("Категория","cats",false)}${pjbSec("Событие","kinds",true)}${pjbSec("Объект","objs",true)}${pjbSec("Пользователь","users",true)}`:""}
    <div data-fk="saved"><div class="pj-tree-h">${pjEsc(i18n("Мои поиски"))}</div>${sv.length?sv.map((s,k)=>pjTreeRow(s.name,false,["pjaLoadGo",k],"star")).join(""):`<p class="pj-tree-p">${pjEsc(i18n("Кнопка «Сохранить поиск» над списком добавит поиск сюда."))}</p>`}</div>${pjTreeOps()}`;
}
// Одно поле поиска: в «Журнале» строка журнала встаёт на место общего поиска (#gojump); Ctrl K ставит курсор в неё.
// В других разделах шапка прежняя. Поиск по консоли — пунктом «Вся консоль» в подсказках.
let pjaHdCache="";
function pjaHdOn(){return app==="log"&&logFilt!=="ops"&&pjSearchOn()}
// Чипы условий — в строке над списком (pjaCondsHtml). В поле — ввод и счётчик «N условий»:
// щелчок по нему показывает строку условий и моргает ею.
function pjaBarHtml(){
  const n=pjaChipList().length,has=n>0;
  return`<div class="pja-wrap pja-hd">
    <div class="pja-bar" ${onEv("mousedown",["pjaBarDown",onEv.event])}>${lu("search")}
      <input id="pjaIn" type="text" role="combobox" autocomplete="off" spellcheck="false" placeholder="${pjEsc(i18n(has?"Добавить условие":"Искать в журнале: камера, пользователь, событие или текст"))}" aria-label="${pjEsc(i18n("Поиск в журнале"))}" aria-autocomplete="list" aria-haspopup="listbox" aria-expanded="false" aria-controls="pjaSugL"
        ${onEv("input",["pjaType",onEv.value])} ${onEv("keydown",["pjaKey",onEv.event])} ${onEv("focus",["pjaFocusOn"])} ${onEv("blur",["pjaFocusOff"])}>
      ${has?`<button type="button" class="pja-cnt" data-tip="${pjEsc(i18n("Показать условия над списком"))}" ${onEv("click",["pjaCondsGo"])}>${pjEsc(`${n} ${pjPlural(n,"условие|условия|условий")}`)}</button>`:""}<span class="pja-hint" aria-hidden="true">Ctrl K</span>
    </div>
    <div class="pja-sug" id="pjaSug" hidden ${onEv("mousedown",["pjaSugDown",onEv.event])}><div role="listbox" id="pjaSugL" aria-label="${pjEsc(i18n("Подсказки поиска"))}"></div></div>
  </div>`;
}
// Каждая перерисовка (paint) решает, чьё поле в шапке: уход из «Журнала» возвращает общий поиск
function pjaHdSync(){
  const gj=document.getElementById("gojump");if(!gj)return;
  const on=pjaHdOn();document.body.classList.toggle("pj-hdlog",on);
  let slot=document.getElementById("pjaHdSlot");
  if(!slot){slot=document.createElement("div");slot.id="pjaHdSlot";slot.className="pja-slot";gj.after(slot)}
  // Поле ушло без blur (переход Alt+←): фокус и подсказки сбрасываются, иначе следующий вход сам откроет подсказки
  if(!on){if(pjaHdCache){slot.innerHTML="";pjaHdCache="";pjaFocus=false;pjaSugOpen=false}return}
  const h=pjaBarHtml();if(h!==pjaHdCache){slot.innerHTML=h;pjaHdCache=h}
}
// Ctrl K в «Журнале» ставит курсор в строку журнала
function pjaFocusGo(){if(!pjaHdOn())return false;const i=document.getElementById("pjaIn");if(!i)return false;pjaFocus=true;i.focus();i.select();return true}
// Текст из поля ушёл в общий поиск: отбор журнала его больше не держит
function pjaGlobal(q){pjaIn="";pjaSugOpen=false;pjaFocus=false;pjQ.text=pjaTexts.join(" ");goApp("hw");
  setTimeout(()=>{const i=document.getElementById("gq");if(!i)return;i.value=q;i.focus();goType(q)},0)}
// Раздел виден и без журнала, если система объявила listOperations (запрос 100935Z, п. 3): тогда в нём только «Операции»
function logNoJournal(){return!can("listJournal")}
function logUI(){
  if(logNoJournal()&&logFilt!=="ops"){logFiltSet("ops");logOpsLoad()}
  if(logFilt==="ops"){logOpsUI();return}
  if(pjSearchOn())logFiltSet("all");
  pjRun();
  pjaHdSync();
  if(!pjRes){paintMain(`<div class="pj pj-nohd"><p class="pj-mu">${pjEsc(i18n("Консоль готовит журнал…"))}</p></div>`);return}
  const cat=logCats.find(x=>x.id===logFilt)||logCats[0];
  // Без заголовка раздела: имя раздела уже на рельсе, а место отдано списку
  paintMain(`<div class="pj pj-nohd">
    <div class="pj-top">
      ${pjSearchOn()?pjaCondsHtml():`<span class="pja-conds"><b>${pjEsc(cat.n)}</b></span>`}
      <div class="pj-seg" role="group" aria-label="${pjEsc(i18n("Период"))}" style="margin-left:auto">${PJ_RANGES.map(([id,n])=>`<button type="button" class="${pjQ.range===id?"on":""}" aria-pressed="${pjQ.range===id}" ${onEv("click",["pjSetRange",id])}>${pjEsc(i18n(n))}</button>`).join("")}</div>
    </div>
    <div class="pj-sum" id="pjSum"></div>
    <div class="pj-body"><div class="pj-main"><div class="pj-listbox" id="pjList"></div><div class="pj-pg" id="pjPg" role="navigation" aria-label="${pjEsc(i18n("Страницы журнала"))}"></div></div><aside class="pj-side" id="pjDet" aria-label="${pjEsc(i18n("Подробности события"))}"></aside></div>
  </div>`);
  pjaMount();
  pjaFlashNew();
}
// «Операции» — прежний экран: отмена и повтор групповых правок
function logOpsUI(){
  const cat=logCats.find(x=>x.id==="ops");
  paintMain(mainHd("Журнал",`<span class="hd-ic">${lu("scroll-text")}</span>${cat.n}`,"Диагностика и аудит")+
    `<div class="sc">${listCard({
      key:"log:ops",title:"Операции",items:logOps,text:op=>[opTitle(op)],row:opRow,
      wrap:b=>`<table><tr><th>${i18n("Время")}</th><th>${i18n("Кто")}</th><th>${i18n("Тип")}</th><th>${i18n("Что")}</th><th>${i18n("Итог")}</th><th></th></tr>${b}</table>`,
      empty:"Операций нет",ph:"Имя устройства…",unit:"операция|операции|операций"
    })}</div>`);
}
// Строка условий: все чипы видны сразу и переносятся на новые строки; до каждого чипа доходит Tab.
// Без условий — примеры поиска. «Сбросить всё» — когда журнал отличается от исходного вида.
function pjaDirty(){return pjaChipList().length>0||!!pjaIn.trim()||pjQ.range!=="24h"||pjQ.showDebug||Object.values(pjbFind).some(Boolean)}
function pjaCondsHtml(){
  const chips=pjaChips();
  return`<div class="pja-conds" id="pjaConds" role="group" aria-label="${pjEsc(i18n("Условия поиска"))}">
    ${chips?`<span class="pj-mu pja-conds-h">${pjEsc(i18n("Условия:"))}</span>${chips}`:`<span class="pj-mu pja-conds-h">${pjEsc(i18n("Примеры поиска:"))}</span>${pjaExamples().map((e,j)=>`<button type="button" class="lk lk-act" ${onEv("click",["pjaExample",j])}>${pjEsc(e.label)}</button>`).join("")}`}
    ${pjaDirty()?`<button type="button" class="btn s pja-reset" data-tip="${pjEsc(i18n("Вернуть журнал к исходному виду: 24 часа, без условий и без текста"))}" ${onEv("click",["pjaResetAll"])}>${pjEsc(i18n("Сбросить всё"))}</button>`:""}
  </div>`;
}
// «Сбросить всё»: исходный вид журнала, вместе с поиском по значениям в панели слева
function pjaResetAll(){pjbFind={kinds:"",objs:"",users:""};pjbMore={kinds:false,objs:false,users:false};pjResetAll();toast(i18n("Консоль вернула журнал к исходному виду."))}
// Новое условие моргает в строке условий и счётчик в поле шапки (правило «Моргание при переходе по ссылке»)
let pjaCk=null;
function pjaFlashNew(){
  const keys=[...document.querySelectorAll("#pjaConds [data-ck]")].map(e=>e.dataset.ck),prev=pjaCk;pjaCk=new Set(keys);
  if(!prev)return;const fresh=keys.filter(k=>!prev.has(k));if(!fresh.length)return;
  accFlash(()=>[...document.querySelectorAll("#pjaConds [data-ck]")].filter(e=>fresh.includes(e.dataset.ck)).concat([...document.querySelectorAll(".pja-hd .pja-cnt")]),true);
}
// Счётчик в шапке ведёт к строке условий
function pjaCondsGo(){const r=document.getElementById("pjaConds");if(!r)return;r.scrollIntoView({block:"nearest"});
  accFlash(()=>[...document.querySelectorAll("#pjaConds .pj-chip")],true);document.querySelector("#pjaConds .pj-chip button")?.focus({preventScroll:true})}
// Глобальный поиск ведёт в «Журнал» по категориям прежнего журнала (logCats): категория становится условием
const PJ_LOGCAT={audit:["audit"],alarm:["alarm","error"],info:["info"]};
function logGo(id){
  if(id==="ops"||logNoJournal()){logFiltSet("ops");logOpsLoad();paint();return}
  if(pjSearchOn()){logFiltSet("all");const c=PJ_LOGCAT[id];pjQ={...pjQ,cats:c?new Set(c):null}}else logFiltSet(id);
  paint();
}

let ws=1,wizd={};
function wsSet(v){return ws=v}
function wizdSet(v){return wizd=v}
// Устройство попадает в общий пул и в выбранную папку расположения
function wizardFolder(){
  const list=flatFolders();
  if(!wizd.folder||!list.some(f=>f.id===wizd.folder)||(wizd.domain&&folderDomain(wizd.folder)!==wizd.domain)){
    // Папка — из домена мастера: чужая отправила бы устройство в другой домен
    const own=wizd.domain?list.filter(f=>folderDomain(f.id)===wizd.domain):list;
    const sf=selFolder&&folderById(selFolder)&&(!wizd.domain||folderDomain(selFolder)===wizd.domain)?selFolder:null;
    wizd.folder=sf||(own[0]||list[0])?.id||null;
  }
  return folderById(wizd.folder);
}
function deviceTarget(){
  const f=wizardFolder();
  return f?{id:f.id,type:"folder",name:f.name,devices:devicePool}:null;
}
function initDeviceWizard(c){
  faS.sel.clear();
  const w={
    mode:"device-add",deviceTab:can("startDiscovery")?"search":"manual",deviceStep:1,domain:c.domain?.id||(handOf(c.node,"folder")?folderDomain(c.node.id):c.node?.type==="archive"?archDomainId(c.node):c.node?.type==="found"?c.node.domainId:null)||domains[0]?.id,
    server:c.server?.id||null,folder:(handOf(c.node,"folder")?c.node.id:selFolder)||null,folderCtx:handOf(c.node,"folder")?c.node.id:null,noFolder:!handOf(c.node,"folder"),serverOnly:false,view:c.view,
    devState:"idle",devSearchProgress:0,devFilter:"",
    searchServer:c.server?.id||"",searchCat:"ip",devStartedAt:null,devFinishedAt:null,devEndState:"",devErr:"",devFiltPop:false,devSelectedOnly:false,devFacet:{},devFacetMore:new Set(),devIpFrom:"",devIpTo:"",
    devMode:"current",templateId:"",devResults:[],devFieldsPop:false,devViewMode:defaultDevViewMode(),devSelected:new Set(),
    tplPop:false,modePop:false,tplFilter:"",
    bulkUser:"",bulkPass:"",
    manual:{type:"camera",ip:"",port:80,vendor:catalogVendors("camera")[0]||"",model:catalogModels("camera",catalogVendors("camera")[0])[0]||"",rtsp:"",user:"",pass:"",name:"",short:"",identifier:"",arch:"",group:"",record:"motion",lat:"",lon:"",azimuth:"",ipMode:"one",ipTo:""},
    csvRows:[],csvName:"",csvError:"",csvSel:new Set(),csvFilter:"",csvFiltPop:false,csvSelOnly:false,csvStatuses:{ok:true,manual:true,bad:true}
  };
  // Архив по умолчанию — первый из доступных в этом мастере (домен, сервер),
  // а не первый в системе: тот мог оказаться хранилищем чужого сервера.
  const keep=wizd;wizd=w;w.manual.arch=wizArchList()[0]?.id||"";wizd=keep;
  return w;
}
function closeWizard(){
  const wasDev=wizd?.mode==="device-add"&&document.getElementById("wiz").classList.contains("open");
  document.getElementById("wiz").classList.remove("open");
  document.getElementById("wizDr").classList.remove("device-wizard");
  document.getElementById("wizDr").classList.remove("server-add");
  wzFitSt.delete(document.getElementById("wizDr"));
  const df=document.querySelector("#wiz .df"),foot=document.getElementById("wizFoot");
  if(df)df.classList.remove("device-footer");
  if(foot)foot.innerHTML="";
  if(deviceSearchTimer){clearTimeout(deviceSearchTimer);deviceSearchTimerSet(null)}
  stopDeviceSearch();
  document.removeEventListener("mousedown",onDeviceFiltOutside);
  // План остался: счётчик в шапке и метки «В плане» в таблице за окном должны это показывать
  if(wasDev){
    planHeadSync();
    const t=find(sel)?.n;
    if(t&&!dirty&&(t.type==="found"||t.type==="founddev"||(lanHost(t)&&(tab==="cams"||tab==="lan"||tab==="disk"))))gear();
  }
}
function stopDeviceSearch(){
  if(deviceSearchInterval){clearInterval(deviceSearchInterval);deviceSearchIntervalSet(null)}
}
function abortDeviceSearch(){
  if(wizd.devState!=="searching")return;
  stopDeviceSearch();
  wizd.devState="done";wizd.devEndState="stopped";wizd.devFinishedAt=new Date().toISOString();
  if(wizd.searchDomain){const did=wizd.searchDomain;devStopOnServer(wizd,did,()=>devSearchReadEnd(did))}
  renderDeviceWizard();
}
function deviceArchiveWarning(){
  return arch.length?"":`<div class="archive-warning"><span>В системе нет архивов. Камеры можно добавить, но они не смогут записывать видео.</span><button type="button" class="lk lk-act" ${onEv("click",["goDeviceArchives"])}>Перейти к архивам</button></div>`;
}
function goDeviceArchives(){closeWizard();goApp("srvs");setSrvView("cam")}
// Списки на вкладках — разные, а место прокрутки восстанавливается по одному классу
function devListToTop(){document.querySelectorAll(".dev-results-scroll").forEach(e=>{e.scrollTop=0})}
function setDeviceTab(tab){
  const changed=wizd.deviceTab!==tab;
  wizd.deviceTab=tab;
  if(tab==="search")wizd.deviceStep=1;
  renderDeviceWizard();
  if(changed)devListToTop();
}
function deviceViewMode(){
  return wizd.devViewMode||defaultDevViewMode();
}
function setDeviceViewMode(mode){
  wizd.devViewMode=mode;
  renderDeviceWizard();
}
function toggleDeviceFieldsPop(e){
  e.stopPropagation();
  wizd.devFieldsPop=!wizd.devFieldsPop;
  if(wizd.devFieldsPop){wizd.modePop=false;wizd.tplFilter=""}
  renderDeviceWizard();
}
function configuredDevices(onlyServer){
  const out=[];domains.forEach(d=>d.servers.forEach(s=>onlyServer&&s.id!==onlyServer||walk(n=>{if(typeIn(n,["camera","ipsrv","eventsrc","acfa"]))out.push(n)},s.devices,s)));return out;
}
function exactDeviceDuplicate(r){
  return configuredDevices().some(n=>n.ip===r.ip&&+(n.port||80)===+(r.port||80)&&n.mac&&r.mac&&n.mac.toLowerCase()===r.mac.toLowerCase());
}
// Адрес модели называет источник на сервере (gdigrab://, dshow://): повтор — только на том же сервере
function addressDeviceDuplicate(r,sid){
  if(!r.ip)return false;   // Пробел A36: устройство без адреса (виртуальная камера) не повторяет другое
  return configuredDevices(sid&&modelAddr(r)?sid:null).some(n=>n.ip===r.ip&&+(n.port||80)===+(r.port||80)&&(!n.mac||!r.mac||n.mac.toLowerCase()!==r.mac.toLowerCase()));
}
function deviceTemplates(){
  const s=deviceTarget(),out=[];
  if(!s)return out;
  const m=wizd.deviceTab==="manual"?wizd.manual:null;
  walk(n=>{if(handCam(n)&&n.model&&(!m||(n.vendor===m.vendor&&n.model===m.model)))out.push(n)},s.devices||[],s);
  return out;
}
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({abortDeviceSearch,closeWizard,goDeviceArchives,logGo,pjaBarDown,pjaCondsGo,pjaExample,pjaFocusOff,pjaFocusOn,
  pjaKey,pjaLoadGo,pjaPeriodDel,pjaResetAll,pjaSave,pjaSugDown,pjaTextDel,pjaType,pjbFindSet,pjbMoreSet,pjbNot,
  pjbOnly,pjbShutSet,pjbToggle,pjClear,pjCsv,pjFlip,pjPage,pjSetPageSize,pjSetRange,pjShowDebug,pjSum,pjToggle,pjUnEx,
  setDeviceTab,setDeviceViewMode,toggleDeviceFieldsPop});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,defaultDevViewMode,deviceSearchInterval,deviceSearchIntervalSet,deviceSearchTimer,deviceSearchTimerSet,
  dirty,i18n,ic,locName,logCats,logFilt,logFiltSet,lu,onEv,onListen,onReg,sel,selFolder,tab,uiLang} from "./boot.js";
import {API,can,domains,handCam,handOf,LIM,textOf,typeIn} from "./data-kinds.js";
import {hwEnsure,problemText} from "./schema-forms.js";
import {arch,archDomainId,clockText,devicePool,flatFolders,folderById,folderDomain,LOG_KIND_RU,rules,
  sysTz} from "./system-model.js";
import {cam,cameraTreeServer,find,walk,walkAll} from "./automation-server.js";
import {openNode} from "./net-poll.js";
import {escHtml,goApp,goType,hlText,mainHd,matchesText,qval,toast} from "./nav-toasts.js";
import {hwFlashLanding,paintMain,renderTree,setSrvView} from "./tree.js";
import {lanHost} from "./export-template.js";
import {gear} from "./card-tabs.js";
import {plural} from "./pager.js";
import {listCard} from "./tables.js";
import {wzFitSt} from "./detector-wizard.js";
import {lv} from "./video.js";
import {ruleOpen} from "./rules.js";
import {accData,accFlash,accGo,accUsers} from "./access-roles.js";
import {logOps,logOpsLoad,opRow,opTitle} from "./system-pages.js";
import {devSearchReadEnd,devStopOnServer,onDeviceFiltOutside,wizArchList} from "./found-filter.js";
import {catalogModels,catalogVendors,modelAddr} from "./device-add.js";
import {faS,planHeadSync} from "./device-plan.js";
import {renderDeviceWizard} from "./add-wizard.js";
import {paint} from "./paint.js";
export {abortDeviceSearch,addressDeviceDuplicate,closeWizard,configuredDevices,deviceArchiveWarning,deviceTarget,
  deviceTemplates,deviceViewMode,devListToTop,exactDeviceDuplicate,goDeviceArchives,initDeviceWizard,LOG_ROWS,logGo,
  logNoJournal,logOpsUI,logRow,logUI,PJ_CSV_MAX,PJ_DAY,PJ_DETECTOR,PJ_HOUR,PJ_LEVEL,PJ_LEVELS,PJ_LOGCAT,PJ_MON,
  PJ_MONF,PJ_NF,PJ_OBJ_TYPE,PJ_RANGES,PJ_SIZE_KEY,PJ_SIZES,PJ_SYSTEM,PJ_WD,PJA_F,PJA_KEY,PJA_NEG,PJA_PFX,PJA_PREFIX,
  PJA_RKEY,pjaApply,pjaAt,pjaBarDown,pjaBarHtml,pjaChipList,pjaChips,pjaCk,pjaClearText,pjaCommitText,pjaCondsGo,
  pjaCondsHtml,pjAct,pjActorName,pjaDirty,pjaExample,pjaExamples,pjaFacN,pjaFlashNew,pjaFocus,pjaFocusGo,pjaFocusOff,
  pjaFocusOn,pjaGlobal,pjaHdCache,pjaHdOn,pjaHdSync,pjaIn,pjaInSet,pjaItems,pjaKey,pjaKindIds,pjaLoad,pjaLoadGo,
  pjaLoadQ,pjaMount,pjaName,pjaNone,pjaObjs,pjaPending,pjaPeriodDel,pjaPick,pjaPopChip,pjaRecent,pjaRemember,
  pjaResetAll,pjaSave,pjaSaved,pjaSaveList,pjAsked,pjaSnap,pjaSugDown,pjaSugHide,pjaSugItems,pjaSugOpen,pjaSugPaint,
  pjaTextDel,pjaTexts,pjaType,pjaUsers,pjBaseRange,pjbCatOn,pjbEx,pjbFind,pjbFindSet,pjbFlip,pjbItems,pjbListSet,
  pjbMore,pjbMoreSet,pjbNot,pjbOn,pjbOnly,pjbRow,pjbRows,pjbSec,pjbShut,pjbShutSet,pjbSnap,pjbToggle,pjBusy,pjClear,
  pjCsv,pjCsvBusy,pjCsvSave,pjDayDiff,pjDeepLink,pjDetailHtml,pjEsc,pjFacetsOn,pjFacMaps,pjFlip,pjFmt,pjFmtDay,
  pjFmtFull,pjFmtSpan,pjFx,pjHl,pjIso,pjIsoTz,pjJoinQ,pjKey,pjKindLevel,pjKindName,pjKinds,pjKindsLoad,pjKindsP,
  pjLevelName,pjLevelOf,pjList,pjListMake,pjMountDet,pjMountList,pjNamesEnsure,pjNamesPaint,pjNear,pjNearHtml,
  pjNearMode,pjNum,pjObjName,pjObjNode,pjObjSrv,pjObjType,pjOffFmt,pjOffMin,pjOffOf,pjOffText,pjOnly,pjOpenUser,
  pjPage,pjPageSize,pjPaint,pjParams,pjParts,pjPending,pjPgHtml,pjPgInfo,pjPgPaint,pjPlural,pjQ,pjQ0,pjQSet,
  pjRangeName,pjRefresh,pjRes,pjResetAll,pjResSet,pjReveal,pjRevealStep,pjRuleName,pjRun,pjSearchOn,pjSelEv,
  pjSelEvSet,pjSelId,pjSelIdSet,pjSelOk,pjSeq,pjSetPageSize,pjSetRange,pjSetVal,pjShowDebug,pjSum,pjTerms,pjTextT,
  pjToggle,pjTreeOps,pjTreeRow,pjTzFmt,pjTzHead,pjTzName,pjTzOf,pjUnEx,setDeviceTab,setDeviceViewMode,
  stopDeviceSearch,toggleDeviceFieldsPop,treeLog,wizardFolder,wizd,wizdSet,ws,wsSet};
