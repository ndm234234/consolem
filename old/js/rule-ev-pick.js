// ── Окно «Выбрать события» ──
// Несколько событий правила одним окном: группы с флажком «вся группа» и частичным состоянием, поиск сверху, итог внизу.
// «Добавить» ставит по строке на событие и связку «или» (whenAny); события, что уже есть в правиле, видны отмеченными
// и недоступными. Группы — trigGroup (js/rules.js); «Работоспособность системы» — родитель четырёх подгрупп.
// Состояние окна живёт здесь: файл правил зовёт только evpBtnHtml и evpOpen; дочитку устройств окно слышит через
// ruleTypesOnLoad.
let evp=null;
// Событие подходит списку «Добавить событие…»: то же условие, что у trigSelHtml
function evpKinds(){return TRIGGER_KINDS.filter(k=>!k.stray&&trigDeclared(k))}
// Слова поиска события: подпись и слова trigFind (значения полей, имена объектов вида, прежнее имя)
function evpHay(k){return[i18n(k.label),...trigFind(k).split("|"),...trigFindAlias(k).split("|")].filter(Boolean)}
// Дерево окна: узел — {key,label,lvl,evs:[k],kids:[узел]}; родитель «Работоспособность системы» стоит на месте первой из своих подгрупп
function evpTree(){
  const ks=evpKinds(),by=new Map();
  ks.forEach(k=>{const g=trigGroup(k);if(!by.has(g))by.set(g,[]);by.get(g).push(k)});
  const subs=TRIG_HEALTH_SUBS.map(x=>x[0]),out=[];let parent=null;
  trigGroupList([...by.keys()]).forEach(g=>{
    if(!by.has(g))return;
    const si=subs.indexOf(g);
    if(si<0){out.push({key:"g:"+g,label:g,lvl:1,evs:by.get(g),kids:[]});return}
    if(!parent){parent={key:"g:"+TRIG_HEALTH,label:TRIG_HEALTH,lvl:1,evs:[],kids:[]};out.push(parent)}
    parent.kids.push({key:"g:"+g,label:TRIG_HEALTH_SUBS[si][1],lvl:2,evs:by.get(g),kids:[]});
    parent.evs=parent.evs.concat(by.get(g));
  });
  return out;
}
// События группы, которые показывает поиск
function evpVis(n){return n.evs.filter(k=>evp.hit.get(k))}
function evpOpen(){
  const r=curRule();if(!r)return;
  const tree=evpTree(),inRule=new Set(r.when.map(t=>triggerKind(t)));
  const doms=ruleAreaOff("domain")?[]:rulePkDomains();
  evp={tree,inRule,sel:new Set(),shut:new Set(),open:new Set(),hit:new Map(),hay:new Map(),focus:"",q:"",doms,where:doms[0]?"domain:"+doms[0].id:"",has:new Map()};
  tree.forEach(n=>[n,...n.kids].forEach(x=>x.evs.forEach(k=>{if(!evp.hay.has(k))evp.hay.set(k,evpHay(k))})));
  openBulkModal(i18n("Выбрать события"),
    `<div class="rl-pkw" ${onEv("keydown",["rulePkWinKey",onEv.event])}>
      <div class="rl-pq-row"><input type="text" id="evpQ" class="rl-pq" placeholder="${i18n("Название или слово события…")}" aria-label="${i18n("Поиск событий")}" autocomplete="off" ${onEv("input",["evpType"])}></div>
      <div id="evpList" class="rl-pl" ${onEv("keydown",["evpKey",onEv.event])}></div>
      ${evpWhereHtml()}
      <div id="evpSum" class="rl-sum"></div>
    </div>`,
    `<button type="button" class="btn" ${onEv("click",["evpCancel"])}>${i18n("Отменить")}</button><button type="button" class="btn pri" id="evpOk" ${onEv("click",["evpAdd"])}></button>`,"bbox-wide bbox-pick");
  evpPaint();
  // Фокус — сразу: ввод сразу после щелчка по кнопке шёл в кнопку и терялся (проход за человека 2026-12-10).
  // Повтор после кадра — если окно ещё проявляется
  document.getElementById("evpQ")?.focus();
  setTimeout(()=>{const q=document.getElementById("evpQ");if(q&&document.activeElement!==q&&!q.closest("#bmodal")?.contains(document.activeElement))q.focus()},40);
}
// «Где»: один источник для всех добавленных событий — домен целиком. Без выбора событие ждёт источник в своей строке
function evpWhereHtml(){
  if(!evp.doms.length)return"";
  const opts=[...evp.doms.map(d=>["domain:"+d.id,rulePkDomLabel(d,[])]),["",i18n("Выбрать у каждого события позже")]];
  return`<div class="rl-f evp-where"><span>${i18n("Где")}</span>${selHtml(opts,evp.where,["evpWhereSet",onEv.value],"Где следить за событиями")}</div>`;
}
function evpWhereSet(v){if(!evp)return;evp.where=v;evpSummary();evpNeed()}
function evpCancel(){evp=null;closeBulkModal()}
// Устройства события в выбранной области. Кэш страницы неполный (ruleTypesNeed читает первую страницу), поэтому
// «нет» говорит только сервер: evpProbe спрашивает /units с domainId. Пока ответа нет — «есть», если есть в кэше,
// иначе «неизвестно» (null). Поворотную камеру сервер не отличит: у событий с меткой @ptz решает кэш
function evpHas(k){
  const dt=k.devTypes||[];if(!evp.where)return false;
  if(ruleTokNodes(evp.where,dt).length)return true;
  if(dt.some(x=>x.startsWith("@")))return false;
  const v=evp.has.get(evp.where+"|"+ruleDtReal(dt).join());return v===undefined?null:v;
}
function evpProbe(){
  if(!evp||!evp.where||!can("listUnits"))return;
  const did=evp.where.slice(evp.where.indexOf(":")+1);
  [...evp.sel].map(k=>ruleDtReal(k.devTypes||[]).join()).filter(Boolean).forEach(d=>{
    const key=evp.where+"|"+d;if(evp.has.has(key))return;
    evp.has.set(key,undefined);
    const kind=[...new Set(d.split(",").flatMap(kindsOfScreen))].join(",");
    API.get("/units",{kind,domainId:did,limit:1}).then(r=>{if(!evp)return;evp.has.set(key,!!(r.items||[]).length||!!r.nextCursor);evpSummary()}).catch(()=>{if(evp)evp.has.delete(key)});
  });
}
// Кнопка рядом со списком «Добавить событие…». Без whenAny у системы «или» между событиями не записать
function evpBtnHtml(r){
  const off=!ruleFeat("whenAny"),tip=off?i18n("Сервер не умеет запускать правило от любого из событий."):i18n("Отметить несколько событий и добавить их сразу");
  return`<button type="button" class="btn s" ${off?"disabled":""} data-tip="${escHtml(tip)}" ${onEv("click",["evpOpen"])}>${i18n("Несколько событий…")}</button>`;
}
function evpType(){typeLater("evp",()=>evpPaint(),!(document.getElementById("evpQ")?.value||"").trim())}
// Что видно по запросу: событие — по подписи и словам поиска
function evpFilter(){
  const q=(document.getElementById("evpQ")?.value||"").trim();
  evp.q=q;evp.hit=new Map();
  evp.tree.forEach(n=>[n,...n.kids].forEach(x=>x.evs.forEach(k=>{if(!evp.hit.has(k))evp.hit.set(k,!q||matchesText(q,...evp.hay.get(k)))})));
}
// Состояние флажка группы: видимые события; уже стоящие в правиле считаются отмеченными, но не меняются
function evpState(n){
  const ks=evpVis(n),on=ks.filter(k=>evp.sel.has(k)||evp.inRule.has(k)).length,free=ks.filter(k=>!evp.inRule.has(k)).length;
  return{vis:ks.length,on,free,all:ks.length>0&&on===ks.length,part:on>0&&on<ks.length};
}
function evpRowHtml(n,st,isOpen){
  const tip=i18n("Выбрано {k} из {m}").replace("{k}",st.on).replace("{m}",st.vis),dis=!st.free;
  const cb=`<span class="rl-cb ${st.all?"on":st.part?"part":""}" aria-hidden="true">${st.all?lu("check"):st.part?lu("minus"):""}</span>`;
  const tw=n.kids.length||n.evs.length?`<button type="button" class="rl-tw" tabindex="-1" aria-hidden="true" ${onEv("mousedown",onEv.prevent)} ${onEv("click",onEv.stop,["evpFold",n.key])}>${isOpen?TW_OPEN:TW_SHUT}</button>`:`<span class="rl-tw"></span>`;
  const cnt=i18n(plural(st.vis,"{n} событие|{n} события|{n} событий")).replace("{n}",st.vis);
  return`<div class="rl-ti ${st.all?"on":""} ${dis?"dis":""}" role="treeitem" aria-level="${n.lvl}" aria-checked="${st.all?"true":st.part?"mixed":"false"}" aria-expanded="${isOpen}" ${dis?`aria-disabled="true"`:""} aria-label="${escHtml(i18n("Выбрать все события группы")+": "+i18n(n.label))}" tabindex="${evp.focus===n.key?0:-1}" data-key="${escHtml(n.key)}" style="padding-left:${8+(n.lvl-1)*18}px" data-tip="${escHtml(tip)}" ${onEv("click",["evpClick",onEv.el])}>${tw}${cb}<span class="rl-tn">${escHtml(i18n(n.label))}</span><small>${escHtml(cnt)}</small></div>`;
}
function evpEvHtml(k,lvl){
  const j=TRIGGER_KINDS.indexOf(k),has=evp.inRule.has(k),on=has||evp.sel.has(k),key="e:"+j;
  return`<div class="rl-ti ${on?"on":""} ${has?"dis":""}" role="treeitem" aria-level="${lvl}" aria-checked="${on}" ${has?`aria-disabled="true"`:""} tabindex="${evp.focus===key?0:-1}" data-key="${key}" style="padding-left:${8+(lvl-1)*18}px" ${onEv("click",["evpClick",onEv.el])}><span class="rl-tw"></span><span class="rl-cb ${on?"on":""}" aria-hidden="true">${on?lu("check"):""}</span><span class="rl-tn">${escHtml(i18n(k.label))}</span>${has?`<small>${i18n("уже в правиле")}</small>`:""}</div>`;
}
function evpPaint(){
  const host=document.getElementById("evpList");if(!host||!evp)return;
  evpFilter();
  const st=host.scrollTop,rows=[],q=evp.q;
  const paintNode=n=>{
    const s=evpState(n);if(!s.vis)return;
    const isOpen=q?true:evp.open.has(n.key);
    rows.push(evpRowHtml(n,s,isOpen));
    if(!isOpen)return;
    if(n.kids.length)n.kids.forEach(paintNode);else evpVis(n).forEach(k=>rows.push(evpEvHtml(k,n.lvl+1)));
  };
  evp.tree.forEach(paintNode);
  host.innerHTML=rows.length?`<div role="tree" aria-label="${i18n("События")}" aria-multiselectable="true">${rows.join("")}</div>`:`<p class="sub">${i18n("Ничего не найдено")}</p>`;
  host.scrollTop=st;
  const first=host.querySelector("[role=treeitem]");if(first&&!host.querySelector("[role=treeitem][tabindex='0']"))first.tabIndex=0;
  if(evp.focus){const el=host.querySelector(`[data-key="${CSS.escape(evp.focus)}"]`);if(el&&document.activeElement?.id!=="evpQ")el.focus({preventScroll:true})}
  evpSummary();
}
// Итог, условие кнопки и подсказка о связке («и» — добавить нельзя, одно событие — связка станет «или»)
function evpSummary(){
  const r=curRule(),n=evp.sel.size,ok=document.getElementById("evpOk"),sum=document.getElementById("evpSum");if(!r||!sum||!ok)return;
  const and=r.when.length>=2&&!r.whenAny,flip=r.when.length===1&&!r.whenAny,nofeat=!ruleFeat("whenAny");
  const total=r.when.length+n,forms=["Правило запустится от любого из {n} события.","Правило запустится от любого из {n} событий.","Правило запустится от любого из {n} событий."];
  const one=n===1&&total===1?i18n("Консоль добавит событие «{x}».").replace("{x}",i18n([...evp.sel][0].label)):"";
  let h=`<p>${escHtml(!n?i18n("Отметить события."):one||i18n(plural(total,forms.join("|"))).replace("{n}",total))}</p>`;
  if(nofeat)h+=`<p class="sub">${i18n("Сервер не умеет запускать правило от любого из событий.")}</p>`;
  else if(and)h+=`<p class="sub">${i18n("В правиле связка событий — «и». Сменить связку на «или» или добавить события по одному.")}</p>`;
  else if(flip&&n)h+=`<p class="sub">${i18n("Связка событий станет «или».")}</p>`;
  if(n&&!nofeat&&!and){
    const ks=[...evp.sel],bare=ks.filter(k=>evpHas(k)===false);
    if(!evp.where)h+=`<p class="sub">${i18n("Устройства каждого события выбрать в правиле.")}</p>`;
    else if(bare.length)h+=`<p class="sub">${escHtml(i18n("В этой области нет устройств для событий: {list}. Устройства для них выбрать в правиле.").replace("{list}",bare.map(k=>"«"+i18n(k.label)+"»").join(", ")))}</p>`;
  }
  sum.innerHTML=h;
  const bt=["Добавить {n} событие","Добавить {n} события","Добавить {n} событий"];
  ok.textContent=n?i18n(plural(n,bt.join("|"))).replace("{n}",n):i18n("Добавить");
  ok.disabled=!n||and||nofeat;
}
function evpClick(el){
  const key=el.dataset.key;if(!evp||el.getAttribute("aria-disabled")==="true")return;
  evp.focus=key;
  if(key.startsWith("e:")){const k=TRIGGER_KINDS[+key.slice(2)];if(evp.sel.has(k))evp.sel.delete(k);else evp.sel.add(k)}
  else{
    // Группа: отметить все видимые свободные события; если все уже отмечены — снять их
    const n=evp.tree.flatMap(x=>[x,...x.kids]).find(x=>x.key===key);if(!n)return;
    const free=evpVis(n).filter(k=>!evp.inRule.has(k)),all=free.every(k=>evp.sel.has(k));
    free.forEach(k=>{if(all)evp.sel.delete(k);else evp.sel.add(k)});
  }
  evpPaint();
  evpNeed();
}
// Устройства отмеченных событий кэш читает не сразу (ruleTypesNeed): после дочитки итог «Где» считается заново
function evpNeed(){
  const dts=[...new Set([...evp.sel].map(k=>ruleDtReal(k.devTypes||[]).join()))].filter(Boolean);
  Promise.all(dts.map(d=>ruleTypesNeed(d.split(",")))).then(()=>{if(evp)evpSummary()});
  evpProbe();
}
// Дочитка устройств: итог «Где» считает новые устройства (ruleTypesNeed зовёт после дочитки)
function evpDevsLoaded(){if(evp)evpSummary()}
onStart(()=>ruleTypesOnLoad(evpDevsLoaded));
function evpFold(key){if(!evp)return;if(evp.open.has(key))evp.open.delete(key);else evp.open.add(key);evp.focus=key;evpPaint()}
// Стрелки и Пробел — как в окне выбора устройств (rulePkKey)
function evpKey(e){
  const row=e.target.closest&&e.target.closest("[role=treeitem]");
  if(!row||e.target!==row)return;
  const rows=[...document.querySelectorAll("#evpList [role=treeitem]")],i=rows.indexOf(row);
  const go=j=>{if(rows[j]){e.preventDefault();rows.forEach(x=>x.tabIndex=x===rows[j]?0:-1);rows[j].focus();evp.focus=rows[j].dataset.key}};
  const exp=row.getAttribute("aria-expanded"),lvl=+row.getAttribute("aria-level");
  if(e.key==="ArrowDown")go(i+1);
  else if(e.key==="ArrowUp")go(i-1);
  else if(e.key==="Home")go(0);
  else if(e.key==="End")go(rows.length-1);
  else if(e.key==="ArrowRight"){if(exp==="false"){e.preventDefault();evpFold(row.dataset.key)}else if(exp==="true")go(i+1)}
  else if(e.key==="ArrowLeft"){if(exp==="true"){e.preventDefault();evpFold(row.dataset.key)}else{let j=i-1;while(j>=0&&+rows[j].getAttribute("aria-level")>=lvl)j--;go(j)}}
  else if(e.key===" "||e.key==="Enter"){e.preventDefault();evpClick(row)}
}
// «Добавить»: по строке на событие, в порядке окна; больше одного события — связка «или»
function evpAdd(){
  if(!evp||!evp.sel.size)return;
  const r0=curRule();if(!r0||!ruleFeat("whenAny")||(r0.when.length>=2&&!r0.whenAny))return;
  const order=evp.tree.flatMap(n=>n.kids.length?n.kids:[n]).flatMap(n=>n.evs),ks=[...new Set(order)].filter(k=>evp.sel.has(k));
  ruleEdit(r=>{
    ks.forEach(k=>r.when.push({sub:k.sub,kind:k.kind,ref:evpHas(k)===false?"":evp.where,match:{}}));
    if(r.when.length>1){r.whenAny=true;r.within=0}
  });
  evp=null;closeBulkModal();
}

// Ниже код не добавлять

// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({evpAdd,evpCancel,evpClick,evpFold,evpKey,evpOpen,evpType,evpWhereSet});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {i18n,lu,onEv,onReg,onStart,TW_OPEN,TW_SHUT,typeLater} from "./boot.js";
import {API,can,kindsOfScreen} from "./data-kinds.js";
import {escHtml,matchesText} from "./nav-toasts.js";
import {plural} from "./pager.js";
import {curRule,ruleAreaOff,ruleDtReal,ruleEdit,ruleFeat,rulePkDomains,rulePkDomLabel,ruleTokNodes,ruleTypesNeed,
  ruleTypesOnLoad,selHtml,TRIG_HEALTH,TRIG_HEALTH_SUBS,trigDeclared,trigFind,trigFindAlias,TRIGGER_KINDS,triggerKind,
  trigGroup,trigGroupList} from "./rules.js";
import {closeBulkModal,openBulkModal} from "./bulk-ops.js";
export {evp,evpAdd,evpBtnHtml,evpCancel,evpClick,evpDevsLoaded,evpEvHtml,evpFilter,evpFold,evpHas,evpHay,evpKey,
  evpKinds,evpNeed,evpOpen,evpPaint,evpProbe,evpRowHtml,evpState,evpSummary,evpTree,evpType,evpVis,evpWhereHtml,
  evpWhereSet};
