// ── Избранное ──────────────────────────────────────────────────
// Ярлык хранит не id, а полный адрес: тот же объект в другом срезе и в
// другой папке — это другое место, а возвращаться хочется именно туда, откуда
// ушёл. Поэтому в записи лежат срез, группировка, папка вхождения и закладка.
const FAVS_KEY="cfg.favs.v1";
const FAV_NODE="favs:";          // псевдоузел закреплённой группы
const FAV_MAX=200;
let favs=loadFavs();
function loadFavs(){
  // Испорченные данные просто игнорируем: избранное — удобство, из-за
  // которого конфигуратор не должен не открыться.
  try{
    const a=JSON.parse(localStorage.getItem(FAVS_KEY)||"[]");
    if(!Array.isArray(a))return[];
    return a.filter(f=>f&&typeof f.id==="string").slice(0,FAV_MAX);
  }catch(e){return[]}
}
function saveFavs(){try{localStorage.setItem(FAVS_KEY,JSON.stringify(favs))}catch(e){}}
function favIndex(id){return favs.findIndex(f=>f.id===id)}
function isFav(id){return favIndex(id)>=0}
function favAddr(id,ctx){
  const n=find(id)?.n;
  return{id,slice,group:group(),ctx:ctx||null,
    tab:id===sel?(tab||"gen"):null,
    name:n?locName(n):String(id),type:n?n.type:null};
}
function favAdd(id,ctx){
  if(isFav(id)||!find(id))return false;
  favs.unshift(favAddr(id,ctx));
  if(favs.length>FAV_MAX)favs.length=FAV_MAX;
  open.add(FAV_NODE);
  return true;
}
function toggleFav(id,ctx){
  closeTreeCtx();
  const i=favIndex(id);
  if(i>=0){const nm=favs[i].name;favs.splice(i,1);toast(`«${nm}» — ${i18n("убрано из избранного")}`)}
  else{
    if(!favAdd(id,ctx))return;
    toast(`«${favs[0].name}» — ${i18n("в избранном")}`);
  }
  saveFavs();paint();
}
function removeFav(i){
  const f=favs[i];if(!f)return;
  favs.splice(i,1);saveFavs();
  toast(`«${f.name}» — ${i18n("убрано из избранного")}`);
  paint();
}
function favSelected(){
  closeTreeCtx();
  let n=0;[...treeSel].forEach(id=>{if(favAdd(id,selCtx))n++});
  saveFavs();
  toast(n?`${i18n("В избранном")}: ${n}`:i18n("Уже в избранном"));
  paint();
}
function canFav(n){
  return!!n&&!["unalloc","norec","nofolder","gpu","found","founddev"].includes(n.type);
}
// Контекстное меню мышью знают не все, а с сенсорного экрана правой кнопки нет
// вовсе — поэтому у каждой строки есть и явная кнопка.
// Колонка действий занимает место и там, где действий нет: иначе правый край
// дерева расходится от строки к строке.
// Сами кнопки «В избранное» и «⋮» строка не несёт: на large это две кнопки с svg и обработчиками в каждой из тысяч
// строк — половина разметки дерева. В строке — их места (те же span, что у строки без действий) с адресом действий
// (data-ta — объект, data-tc — место); кнопки ставит на эти места treeActsAt у строки под мышью или с фокусом, той же
// разметкой, что была в строке. Звезда избранного видна всегда, поэтому у избранного она в строке сразу
function rowActionsHtml(id,ctx){
  if(!id)return`<span class="n-fav" aria-hidden="true"></span><span class="n-menu" aria-hidden="true"></span>`;
  return(isFav(id)?favStarHtml(id,ctx):`<span class="n-fav" aria-hidden="true"></span>`)
    +`<span class="n-menu" data-ta="${id}"${ctx?` data-tc="${escHtml(String(ctx))}"`:""} aria-hidden="true"></span>`;
}
// Кнопки строки — одна пара на дерево: у строки под мышью (mouseover) или с фокусом (focusin), после перерисовки — у
// новой строки того же места (treeActsBack), чтобы наведённая строка не теряла их, а фокус возвращался на кнопку.
// Ушли на другую строку — прежняя получает места обратно. Кнопка с фокусом с клавиатуры при наведении на другую строку
// остаётся
let treeActs=null;
function treeActsAt(row,fade){
  if(!row||treeActs?.row===row)return;
  const ph=row.querySelector(":scope>.n-meta>span.n-menu[data-ta]");
  // Пара остаётся у строки, только пока в ней фокус, пришедший не от мыши (treeActs.kbd, см. treeActsBind). Фокус после
  // щелчка по «⋮» — не причина: меню, открытое щелчком, фокус не берёт, Esc его не возвращает, и пара залипла бы —
  // наведение на другие строки не показывало бы их кнопок. :focus-visible тут не годится: после Esc Chrome считает
  // фокус щелчка клавиатурным
  const kb=document.activeElement;
  if(treeActs?.kbd&&ph&&kb&&treeActs.nodes.some(x=>x===kb||x.contains(kb)))return;
  treeActsOff();
  if(!ph)return;
  const id=ph.dataset.ta,ctx=ph.dataset.tc||null,favPh=ph.previousElementSibling?.matches("span.n-fav")?ph.previousElementSibling:null;
  const t=document.createElement("template");
  t.innerHTML=(favPh?favStarHtml(id,ctx):"")+treeMenuBtnHtml(id);
  const nodes=[...t.content.children];
  if(fade)nodes.forEach(x=>x.classList.contains("n-menu")&&x.classList.add("ta-in"));
  const places=favPh?[favPh,ph]:[ph];
  places[0].before(...nodes);places.forEach(x=>x.remove());
  treeActs={row,key:treeRowKey(row),nodes,places};
}
function treeActsOff(){
  const a=treeActs;treeActs=null;
  if(!a||!a.nodes[0]?.isConnected)return;
  a.nodes[0].before(...a.places);a.nodes.forEach(x=>x.remove());
}
// После перерисовки дерева: строка с кнопками заменена — кнопки к строке того же места
function treeActsBack(treeEl){
  const a=treeActs;if(!a||a.row.isConnected)return;
  treeActs=null;
  const pick=a.key.split("|")[0];if(!pick)return;
  const row=[...treeEl.querySelectorAll(`.n[data-pick="${CSS.escape(pick)}"]`)].find(el=>treeRowKey(el)===a.key);
  if(row)treeActsAt(row,false);
}
// Прототип 39: строка дерева лёгкая — имя, значок статуса, звезда и «⋮». Остальное (IP, канал регистратора, причина
// «нет сигнала», число объектов) подсказка строки собирает при наведении, а не каждая перерисовка.
// Собирается при каждом наведении: IP и регистратор в разметке строки нет, и перерисовка с той же разметкой строку не
// меняет — запомненная подсказка устарела бы. Своё имя строки (title детектора, хранилища) хранит data-name.
function treeRowTip(row){
  if(app!=="hw")return;
  const id=row.dataset.pick,nm=row.querySelector(".nm");
  if(!id||!nm)return;
  if(nm.dataset.name==null)nm.dataset.name=nm.dataset.tip||nm.textContent.trim();
  const n=find(id)?.n,name=nm.dataset.name;
  if(!n){nm.dataset.tip=name;return}
  const out=[name];
  const nvr=handCam(n)&&!n.ip?ipsrvOwnerNode(n):null;
  if(nvr)out.push(`${i18n("Видеоканал")} ${ipsrvCameraVideoChannel(n,nvr)} ${i18n("регистратора")} «${locName(nvr)}», IP ${nvr.ip||"—"}`);
  else{const ip=fieldText(n,"ip");if(ip)out.push(`IP ${ip}`)}
  const e=devErr(n);
  if(e)out.push(`${i18n("Нет сигнала")}: ${i18n(DEV_ERR[e].t)}`);
  else{const k=deviceStatusDotKind(n);if(k==="warn")out.push(i18n("Лицензия превышена"));else if(k==="mute")out.push(ruleTmpTitle())}
  const c=row.querySelector(".n-cnt")?.textContent.trim();
  if(c)out.push(`${i18n("Объектов внутри")}: ${c}`);
  nm.dataset.tip=out.join("\n");
}
// Фокус кнопки пары от нажатия мышью или пальцем (pointerdown в том же событии, что и фокус) пару не держит, остальной
// (клавиатура, программный) — держит
let treeActsPtr=false;
function treeActsBind(treeEl){
  treeEl.addEventListener("pointerdown",()=>{treeActsPtr=true;setTimeout(()=>{treeActsPtr=false})},true);
  treeEl.addEventListener("mouseover",e=>{const row=e.target.closest?.(".n");if(row&&row.parentElement===treeEl){treeActsAt(row,true);treeRowTip(row)}});
  treeEl.addEventListener("focusin",e=>{
    const row=e.target.closest?.(".n");if(!row||row.parentElement!==treeEl)return;
    treeActsAt(row,false);
    if(treeActs?.row===row&&treeActs.nodes.some(x=>x===e.target||x.contains(e.target)))treeActs.kbd=!treeActsPtr;
  });
}
function treeMenuBtnHtml(id){
  const n=find(id)?.n;
  if(!n||!canTreeCtx(n))return`<span class="n-menu" aria-hidden="true"></span>`;
  return`<button type="button" class="n-menu" tabindex="-1" aria-label="${i18n("Действия")}" data-tip="${i18n("Действия")}" aria-haspopup="menu" ${onEv("click",["treeCtx",onEv.event,`${id}`])}>${lu("ellipsis-vertical",16)}</button>`;
}
// Правый край строки — четыре жёсткие колонки: теги, число, статус, действия.
// Каждая занимает своё место независимо от того, есть ли чем её заполнить.
function treeTail(o){
  const t=o||{};
  return`<span class="n-meta">${t.tags||""}${t.cnt||`<span class="n-cnt"></span>`}`
    +`${t.status||`<span class="n-tail"></span>`}${t.rowAct||rowActionsHtml(t.acts,t.ctx)}</span>`;
}
function favStarHtml(id,ctx){
  const on=isFav(id);
  const arg=ctx?String(ctx):null;
  return`<button type="button" class="n-fav${on?" on":""}" tabindex="-1" aria-pressed="${on}" data-tip="${on?i18n("Убрать из избранного"):i18n("В избранное")}" ${onEv("click",onEv.stop,["toggleFav",`${id}`,arg])}>${on?STAR_ON:STAR_OFF}</button>`;
}
// Группа закреплена сверху и живёт вне выборки: поиск и фильтры её не
// трогают — это адреса, а не результат запроса.
// Своя панель под деревом: избранное — это адреса, а не ветка дерева, и
// прокручиваться вместе с ним оно не должно.
// Панель живёт в своей обёртке: избранное меняется чаще, чем перерисовывается
// вся боковая панель, и дёргать её целиком из-за одной звезды незачем.
function renderFavs(){
  paintInto(document.getElementById("favWrap"),favPanelHtml(),app,favSeen);
}
function favPanelHtml(){
  if(!favs.length)return"";
  const op=open.has(FAV_NODE);
  return`<div class="fav-panel ${op?"open":""}" id="favPanel">
    <button type="button" class="fav-panel-head" aria-expanded="${op}" ${onEv("click",["treeToggleId",`${FAV_NODE}`])}>
      <span class="tw">${op?TW_OPEN:TW_SHUT}</span><span class="fav-star" aria-hidden="true">${STAR_ON}</span>
      <span class="nm">${i18n("Избранное")}</span><span class="cnt">${favs.length}</span></button>
    ${op?`<div class="fav-panel-list">${favs.map((f,i)=>favRowHtml(f,i)).join("")}</div>`:""}
  </div>`;
}
function favRowHtml(f,i){
  const n=find(f.id)?.n;
  const gone=!n;
  const label=n?locName(n):f.name;
  // Удалённый объект не исчезает молча: ярлык остаётся и говорит об этом.
  const sub=gone?i18n("удалён"):(SLICE_SW[f.slice]||sliceLabel(f.slice));
  return`<div class="n fav-row ${gone?"gone":""} ${!gone&&sel===f.id?"on":""}" ${onEv("click",["goFav",i])} data-tip="${escHtml(label)}">
    <span class="tw"></span>${ic(gone?"camera":(n.type||"camera"))}<span class="nm">${escHtml(label)}</span>
    <span class="n-meta"><span class="fav-sub">${escHtml(sub)}</span><span class="n-cnt"></span><span class="n-tail"></span><button type="button" class="n-fav on" tabindex="-1" data-tip="${i18n("Убрать из избранного")}" ${onEv("click",onEv.stop,["removeFav",i])}>${gone?lu("x"):STAR_ON}</button><span class="n-menu"></span></span></div>`;
}
function goFav(i){
  const f=favs[i];if(!f)return;
  if(!find(f.id)){toast("Объект удалён. Ярлык можно убрать");return}
  goApp("hw");
  if(f.slice&&f.slice!==slice&&SLICE_GROUPS[f.slice])setSlice(f.slice);
  // Статус переживает смену среза, но ярлык ведёт к объекту: если статус его прячет, снимаем, как при переходе из поиска
  if(!matchesStatus(find(f.id).n)){
    statusFilts.clear();applyFiltersFromState();aside();
    toast(i18n("Консоль сбросила фильтры, чтобы показать результаты поиска"));
  }
  // Место из ярлыка — только в той раскладке, где его сохранили: раскладку ярлык не меняет
  // Вкладка, сохранённая в ярлыке, важнее запомненной; ярлык без вкладки открывает запомненную
  const n=find(f.id)?.n;
  pick(f.id,{ctx:f.group===group()&&f.ctx||null,tab:f.tab&&n&&tabsFor(n).some(([id])=>id===f.tab)?f.tab:undefined});
}
// Перерисовка — дело служебное: человек сам прокрутил список и сам поставил
// курсор в поле, и терять это из-за того, что обновилась соседняя строка,
// он не должен. Положение ищем по устойчивым признакам (селектор прокручиваемого
// блока и его номер), а не по узлам — узлы после перерисовки уже другие.
const VIEW_SCROLLERS=[".sc",".dw-left",".dw-right",".tree",".fav-panel-list",".lan-wrap",".gtbl",".dev-results-scroll",".dev-wrap-scroll",".plan-rows",".srv-list",".pos-l"];
function focusSelector(el){
  if(!el||!/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))return null;
  if(el.id)return"#"+el.id;
  // Поле строки плана — по строке и полю: номер в ряду плывёт, когда приходят новые находки
  const pr=el.dataset?.pf&&el.closest(".plan-row");
  if(pr)return`.plan-row[data-pid="${pr.dataset.pid}"] [data-pf="${el.dataset.pf}"]`;
  for(const a of["data-tf","data-f","name"]){
    const v=el.getAttribute(a);
    if(v)return`[${a}="${v.replace(/"/g,'\\"')}"]`;
  }
  return null;
}
function viewState(host){
  if(!host)return null;
  const pos=[];
  if(host.scrollTop||host.scrollLeft)pos.push(["",0,host.scrollTop,host.scrollLeft]);
  VIEW_SCROLLERS.forEach(sel=>host.querySelectorAll(sel).forEach((el,i)=>{
    if(el.scrollTop||el.scrollLeft)pos.push([sel,i,el.scrollTop,el.scrollLeft]);
  }));
  // У полей формы нет ни id, ни имени, поэтому для них запоминаем номер в
  // общем ряду: при перерисовке того же вида порядок полей тот же.
  const a=document.activeElement,inField=a&&host.contains(a)&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);
  const fk=a&&host.contains(a)&&a.tagName==="BUTTON"&&a.dataset.fk?a.dataset.fk:null;   // кнопка с устойчивым ключом (data-fk)
  const fs=inField?focusSelector(a):null;
  const fi=inField&&!fs?[...host.querySelectorAll("input,textarea,select")].indexOf(a):-1;
  let s=null,e=null;
  if(inField)try{s=a.selectionStart;e=a.selectionEnd}catch(err){}
  return{pos,fs,fi,s,e,fk};
}
function restoreView(host,st){
  if(!host||!st)return;
  st.pos.forEach(([sel,i,top,left])=>{
    const el=sel?host.querySelectorAll(sel)[i]:host;
    if(!el)return;
    if(top)el.scrollTop=top;
    if(left)el.scrollLeft=left;
  });
  if(st.fk){
    const b=[...host.querySelectorAll("button[data-fk]")].find(x=>x.dataset.fk===st.fk&&!x.disabled);
    if(b){try{b.focus({preventScroll:true})}catch(err){}return}
  }
  if(!st.fs&&!(st.fi>=0))return;
  const el=st.fs?host.querySelector(st.fs):host.querySelectorAll("input,textarea,select")[st.fi];
  if(!el||el===document.activeElement&&st.s==null)return;
  try{el.focus({preventScroll:true});if(st.s!=null&&el.setSelectionRange)el.setSelectionRange(st.s,st.e)}catch(err){}
}
// Идёт замена разметки в paintInto: blur в это время шлёт уходящее поле, а не человек
let paintBusy=0;
function paintBusySet(v){return paintBusy=v}
// Вспышка места прихода, которую paintInto ставит заново новым элементам (flashReapply)
const FLASH_MS=2400;
let flashKeep=null;
function flashKeepSet(v){return flashKeep=v}
// Восстанавливаем, только если на месте остаётся то же самое: при переходе к
// другому объекту прокрутка предыдущего — чужая.
function paintInto(host,html,key,seen){
  if(!host)return;
  const same=key!=null&&key===seen.key;
  // Разметка та же — не трогаем её вовсе. Перестройка одного и того же дёргает
  // прокрутку и мигает даже тогда, когда положение возвращают обратно.
  // Сравниваем не только разметку: блок могли построить заново (пустым), и
  // тогда пропуск оставил бы его пустым.
  if(same&&html===seen.html&&seen.el===host)return;
  const st=same&&seen.el===host?viewState(host):null;
  paintBusy++;
  try{host.innerHTML=html}finally{paintBusy--}
  seen.key=key;seen.html=html;seen.el=host;
  if(st)restoreView(host,st);
  flashReapply();
}
const mainSeen={key:null},asideSeen={key:null},treeSeen={key:null},favSeen={key:null};
function mainKey(){return secOf(app)?app:app==="learn"?`learn|${learnSel}`:app==="exp"?`exp|${expSel}`:app==="acc"?`acc|${accSel}|${accTab}`:app==="rules"?`rules|${rule}|${ruleTab}`:`${app}|${bulkActive()&&!bulkPeek?"bulk:"+bulkSelKey():sel}|${tab}`}
function paintMain(html){
  const host=document.getElementById("main");
  const snap=bulkScopeSnap();
  if(host)paintInto(host,html,mainKey(),mainSeen);
  bulkScopeFlip(snap);tsFixInd(host);
  liveSync();
  suiSync();
  navRecord();
  fitCrumbs();
  if(host&&!host._crumbsRo&&window.ResizeObserver){host._crumbsRo=new ResizeObserver(()=>fitCrumbs());host._crumbsRo.observe(host)}
}
// ── Перерисовка дерева — не чаще раза в кадр ────────────────────────────
// Дерево перестраивается целиком (innerHTML всех строк), и на large это сотни миллисекунд. Асинхронные источники —
// событие потока, ответ чтения, волна поиска, дочитанная ветка или срез, таймер очереди — просят перерисовку
// renderTreeSoon(): все просьбы до ближайшего кадра (requestAnimationFrame) дают одну перерисовку, и рисует она
// состояние на момент кадра, а не на момент просьбы. То же для шапки фильтра — filtChromeSoon(): очередь одна.
// Действие человека (клик, клавиша, вызов из onEv) зовёт renderTree() и рисует сразу, как раньше: моргание, фокус,
// scrollIntoView и сценарии, читающие DOM сразу после клика, этого ждут. Немедленная перерисовка поглощает
// ожидающую: второй в том же кадре нет. renderTreeFlush() — дорисовать ожидающее сейчас (тем, кто читает строки
// дерева из DOM после асинхронного шага).
// Кадр ничего не делает, если с просьбы сменился раздел (новый раздел уже нарисован) или дерева нет. Если все
// просьбы — от волн поиска (wave), а набранное в #gq ждёт паузы, кадр тоже пропускается: перерисовка под прежний
// текст шла бы ровно тогда, когда человек печатает (filtPaint). Пометку снимает любая не-волновая просьба: если в один
// кадр сошлись волна и, например, событие потока, кадр рисует дерево и при ожидающем #gq — под прежний запрос, как
// поток рисовал и до задержки ввода (3а); набранное в поле перерисовка не трогает (syncGoInput). Пока человек переименовывает строку дерева (поле
// .nm-inp в фокусе), кадр откладывается: перерисовка стёрла бы набранное; завершение переименования рисует сразу.
// Кадра может не быть: вкладка скрыта, страница сценария в невидимом iframe самопроверки. Тогда через
// TREE_SOON_LATE_MS перерисовку делает таймер: строки дерева запускают дочитывание веток и наблюдение (treeNeed,
// watchSoon) — без кадра оно стояло бы.
const TREE_SOON_LATE_MS=100;
const treeSoonQ={raf:0,t:0,app:null,tree:false,chrome:false,wave:true,after:[]};
function treeSoonAsk(part,wave,after){
  const q=treeSoonQ;
  // Просьба прежнего раздела снимается: её кадр всё равно ничего бы не сделал
  if((q.tree||q.chrome)&&q.app!==app){q.tree=q.chrome=false;q.wave=true;q.after=[]}
  q.app=app;q[part]=true;
  if(!wave)q.wave=false;
  if(after)q.after.push(after);
  treeSoonArm();
}
function treeSoonArm(){
  const q=treeSoonQ;
  if(!q.raf)q.raf=requestAnimationFrame(()=>{q.raf=0;treeSoonRun()});
  if(!q.t)q.t=setTimeout(()=>{q.t=0;treeSoonRun()},TREE_SOON_LATE_MS);
}
function treeSoonDisarm(){
  const q=treeSoonQ;
  if(q.raf){cancelAnimationFrame(q.raf);q.raf=0}
  if(q.t){clearTimeout(q.t);q.t=0}
}
function treeSoonClear(){const q=treeSoonQ;q.tree=q.chrome=false;q.wave=true;q.after=[];treeSoonDisarm()}
// Перерисовка по просьбе асинхронного источника; after — что сделать после неё (прокрутка к цели перехода, счётчики)
function renderTreeSoon(after,wave){treeSoonAsk("tree",!!wave,after)}
function filtChromeSoon(wave){treeSoonAsk("chrome",!!wave)}
function treeSoonPending(){return treeSoonQ.tree||treeSoonQ.chrome}
function treeRenaming(){return!!treeRenameId&&!!document.activeElement?.classList?.contains("nm-inp")}
function treeSoonRun(){
  const q=treeSoonQ;
  if(!q.tree&&!q.chrome){treeSoonDisarm();return}
  if(q.app!==app||!document.getElementById("tree")){treeSoonClear();return}
  if(q.wave&&typePending("gq")){treeSoonClear();return}
  // Переименование: ждёт только дерево, шапка фильтра поле не трогает и рисуется
  if(treeRenaming()){
    if(q.chrome){q.chrome=false;filtChromePaint()}
    treeSoonDisarm();treeSoonArm();return;
  }
  const tree=q.tree,chrome=q.chrome,after=q.after;
  treeSoonClear();
  if(tree){const f=treeFocusKeep();treePaint();treeFocusBack(f)}
  if(chrome)filtChromePaint();
  after.forEach(f=>f());
}
// Фокус в дереве (кнопка строки, галочка правила) переживает перерисовку по просьбе: человек ничего не нажимал, и
// фокус не должен уходить в никуда. Поля возвращает сама перерисовка (paintInto → restoreView)
function treeFocusKeep(){
  const a=document.activeElement,t=document.getElementById("tree");
  if(!a||!t||a===t||!t.contains(a)||/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))return null;
  const row=a.closest(".n");
  return row?{a,key:treeRowKey(row),cls:a===row?null:a.classList[0]||null}:null;
}
function treeFocusBack(k){
  if(!k||k.a.isConnected)return;
  const row=[...document.querySelectorAll("#tree .n")].find(el=>treeRowKey(el)===k.key);if(!row)return;
  const el=k.cls?row.querySelector("."+CSS.escape(k.cls)):row;
  try{el?.focus({preventScroll:true})}catch(e){}
}
function renderTreeFlush(){if(treeSoonPending())treeSoonRun()}
// Немедленная перерисовка: ожидающая просьба дерева поглощается, её after выполняется после этой перерисовки
// (если просьба того же раздела)
function renderTree(){
  const q=treeSoonQ;
  let after=[];
  if(q.tree){
    if(q.app===app)after=q.after;
    q.tree=false;q.after=[];
    if(!q.chrome)treeSoonClear();
  }
  treePaint();
  after.forEach(f=>f());
}
// Моргание строки дерева (acc-flash: переход по ссылке) переживает перерисовку: новая строка той же
// цели продолжает вспышку с того же места анимации, а не обрывает её. Вспышку места прихода (flashKeep) переносит
// flashReapply внутри paintInto — вместе с заголовком и вкладкой, по одним часам; такую строку (_fk) здесь не трогаем,
// иначе сдвиг лёг бы дважды. Место анимации — активное время: текущее время минус задержка (у строки, которую
// поставил flashReapply, задержка отрицательная)
function treeRowKey(el){return[el.dataset.pick,el.dataset.ctx,el.dataset.go,el.dataset.tid].map(x=>x||"").join("|")}
function treeFlashAnim(el){return el.getAnimations?.().find(a=>a.animationName==="accFlash")}
function treeFlashKeep(treeEl){
  const els=treeEl.querySelectorAll(".n.acc-flash");
  return els.length?[...els].map(el=>{const a=treeFlashAnim(el);return{el,key:treeRowKey(el),t:a&&typeof a.currentTime==="number"?a.currentTime-(a.effect?.getTiming().delay||0):undefined}}):null;
}
function treeFlashCarry(treeEl,kept){
  if(!kept)return;
  const gone=kept.filter(k=>!k.el.isConnected&&typeof k.t==="number");
  if(!gone.length)return;
  const rows=new Map([...treeEl.querySelectorAll(".n")].map(el=>[treeRowKey(el),el]));
  gone.forEach(k=>{
    const el=rows.get(k.key);if(!el||el._fk)return;
    el.classList.add("acc-flash");
    const a=treeFlashAnim(el);if(a)try{a.currentTime=k.t}catch(e){}
    // Снимаем только свою вспышку: новая (accFlash) сбрасывает метку
    const tok={};el._fc=tok;
    setTimeout(()=>{if(el._fc!==tok)return;el._fc=null;el.classList.remove("acc-flash")},Math.max(0,2600-k.t));
  });
}
// Разметка дерева для нынешнего состояния — без вставки в DOM
function treeHtmlNow(){
  ruleIdxDrop();
  const fn={hw:treeHw,dev:treeDev,srvs:treeServers,rules:treeRules,acc:treeRoles,sys:treeOpts,log:treeLog,exp:treeExp,learn:treeLearn}[app];
  return withFind(()=>fn?fn():"");
}
function treeHtmlHas(html,id){return html.includes(` data-pick="${id}"`)}
// Разметку, уже собранную для проверки (revealSearch), берёт ближайшая перерисовка дерева в том же шаге, если с тех пор
// не сменились раздел, срез, раскладка, выбор, поиск, фильтры, раскрытие и избранное: второй сборки тысяч строк нет. До
// конца шага (микрозадача). Ключ — грубый (размеры множеств, а не содержимое): между revealPlan и treePaint в том же шаге
// содержимое не меняется. Если правка внутри paint() это нарушит — в проверках (UiCheck, ?selftest) treePaint сверяет
// готовую разметку со свежей сборкой, и расхождение — FAIL сценария «сторож разметки», а не тихо устаревшее дерево
let treeHtmlReady=null;
function treeReadyKey(){return[app,slice,group(),sel,selCtx,tab,tview,treeQ,open.size,treeSel.size,favs.length,archTbl.kind,typeFilts.size,statusFilts.size,searchFields.size,strictIdSearch,domainFilter,treeRenameId,detHostRow,selMode].join("|")}
function treeHtmlReadyCheck(html){
  if(!IDX_GUARD.on)return html;
  const now=treeHtmlNow();if(now===html)return html;
  const m="сторож разметки: готовая разметка дерева (revealPlan) не совпала со свежей сборкой — состояние сменилось между revealPlan и treePaint, а ключ treeReadyKey этого не заметил";
  console.error(m);IDX_GUARD.bad.push(m);idxGuardFlush();
  return now;
}
function treeHtmlKeep(html){
  const r=treeHtmlReady={html,key:treeReadyKey()};
  queueMicrotask(()=>{if(treeHtmlReady===r)treeHtmlReady=null});
}
// Выбор строки меняет в разметке дерева только отметку (классы on и mark) двух строк. Тогда строки остаются на месте и
// меняются их классы: замена тысяч строк ради отметки на large — больше сотни миллисекунд разбора и раскладки.
// true — готово; false — разметка отличается не только отметкой (или строк в DOM не столько), нужна полная замена.
// Отметку on ставит и detHostMark прямо в DOM, поэтому on сверяется у всех строк, а не только у изменившихся
const TREE_ROW='<div class="n ';
function treeRowCls(s){return s.slice(0,s.indexOf('"')).split(/\s+/).filter(Boolean)}
function treeRowBare(s){return treeRowCls(s).filter(c=>c!=="on"&&c!=="mark").join(" ")+s.slice(s.indexOf('"'))}
function treeMarkOnly(treeEl,html,key){
  const seen=treeSeen;
  if(app!=="hw"||key!==seen.key||seen.el!==treeEl||!seen.html||seen.html===html)return false;
  // Отметка меняет длину на несколько знаков. Разница больше — сменились строки (волна поиска, ветка): резать мегабайты незачем
  if(Math.abs(seen.html.length-html.length)>32)return false;
  const was=seen.html.split(TREE_ROW),now=html.split(TREE_ROW);
  if(was.length!==now.length||was[0]!==now[0])return false;
  const diff=[];
  for(let i=1;i<now.length;i++)if(was[i]!==now[i]){if(treeRowBare(was[i])!==treeRowBare(now[i]))return false;diff.push(i)}
  const rows=treeEl.querySelectorAll(".n");
  if(rows.length!==now.length-1)return false;
  for(const i of diff)if((rows[i-1].dataset.pick||"")!==(now[i].match(/ data-pick="([^"]*)"/)?.[1]||""))return false;
  const on=new Set();
  for(let i=1;i<now.length;i++)if(treeRowCls(now[i]).includes("on"))on.add(rows[i-1]);
  treeEl.querySelectorAll(".n.on").forEach(el=>{if(!on.has(el))el.classList.remove("on")});
  on.forEach(el=>el.classList.add("on"));
  diff.forEach(i=>rows[i-1].classList.toggle("mark",treeRowCls(now[i]).includes("mark")));
  seen.html=html;
  flashReapply();
  return true;
}
function treePaint(){const treeEl=document.getElementById("tree");if(!treeEl){ruleIdxDrop();return}
  // Строки выше появляются и пропадают: выбранная, если её было видно, из вида не уходит
  const on=treeEl.querySelector(".n.on"),bx=treeEl.getBoundingClientRect(),keep=on&&on.getBoundingClientRect().bottom>bx.top&&on.getBoundingClientRect().top<bx.bottom;
  // Новый проход поиска начат до отрисовки (goTypeSoon), а сервер ещё не ответил: эта отрисовка — та, что раньше делал
  // setTreeQ до filtSync, — по прежнему проходу (fs.pre.old), вместе с чтением веток и среза. Один раз
  const pre=app==="hw"&&fs?.pre,cur=pre?fs:null;
  if(pre){fs.pre=null;fs=pre.old}
  // Отбор сняли (стёрли поиск, крестик, Esc, сняли статус или тип): прежний проход (fs) больше не действует. Рисовать по
  // нему нельзя — в дереве остался бы его плоский список или «Ищем дальше…», а filtSync в конце снимает проход без
  // перерисовки. Снимаем до сборки разметки; готовая разметка (revealPlan) могла быть собрана по нему же
  const drop=app==="hw"&&!pre&&!!fs&&!filtKeyNow();
  if(drop)filtSync();
  try{
    const ready=pre||drop?null:treeHtmlReady;treeHtmlReady=null;
    const html=ready&&ready.key===treeReadyKey()?(ruleIdxDrop(),treeHtmlReadyCheck(ready.html)):treeHtmlNow();
    const flash=treeFlashKeep(treeEl);
    const key=`${app}|${slice}|${group()}`;
    if(!treeMarkOnly(treeEl,html,key))paintInto(treeEl,html,key,treeSeen);
    treeActsBack(treeEl);
    treeFlashCarry(treeEl,flash);
    treeSkelPaint(treeEl);
    if(keep)treeEl.querySelector(".n.on")?.scrollIntoView({block:"nearest"});
    decorateTreeSel();detHostMark();renderSelBar();
    if(app==="hw")treeOpenStore();
    if(app==="hw"){treeNeed();sliceRead()}
  }finally{if(cur)fs=cur}
  if(app==="hw"){filtSync();watchSoon()}
  // После перерисовки фокус — в новое поле. Набранное не выделяем: следующая буква стёрла бы его. Строки с полем может
  // ещё не быть (новая папка появляется после чтения ветки): переименование ждёт её
  if(treeRenameId)requestAnimationFrame(()=>{
    const el=treeEl.querySelector(".nm-inp");
    if(!el||document.activeElement===el)return;
    el.focus();
    const dr=treeRenameDraft;
    if(dr&&dr.id===treeRenameId&&dr.field===treeRenameField)el.setSelectionRange(el.value.length,el.value.length);else el.select();
  });
}
// ── Дерево по запросу ───────────────────────────────────────────────────
// Отрисовка идёт по кэшу, как раньше. Открытая ветка, которую ещё не читали, читается страницей и дорисовывается:
// open меняют десятки мест, поэтому чтение решается здесь, после отрисовки, а не у каждого. Сервер отдаёт порядок сам.
const treeBr=new Map();
function treeLayout(){return isLaySlice()?slice.slice(4):slice==="arch"?"archives":slice==="det"?(group()==="folder"?"folders":"detectors"):group()==="server"?"servers":"folders"}
function treeReset(){treeBr.clear();layNodes.clear();treeSkelAt.clear();sliceReads.clear();fs=null;archUnlinkedAsked.clear();archDomRead.clear();archDomDoneSet.clear();archTblTried.clear()}
function treeOpenable(id,layout){
  // Своя раскладка системы: область и узел со стрелкой (hasChildren) — по узлам её веток
  if(isLaySlice())return layout===treeLayout()&&(domains.some(d=>d.id===id)||!!layNode(layout,id)?.hasChildren);
  if(id.startsWith("unalloc:"))return false;// нераспределённые — из /servers, он целиком
  // Виртуальные группы: на сервере их нет, стрелка ведёт на /devices с отбором волнами
  if(id.startsWith("nofolder:"))return layout==="folders";
  if(id.startsWith("svcs:"))return layout==="folders"&&slice==="all";
  if(id.startsWith("norec:"))return layout==="servers";
  if(domains.some(d=>d.id===id))return true;
  if(serverById(id))return layout==="servers"||layout==="detectors"||(layout==="archives"&&!hwDone.archives);
  if(folderById(id))return layout==="folders";
  return!!find(id)?.n?._more;
}
function treeUnread(id){
  const layout=treeLayout();
  if(!treeOpenable(id,layout))return false;
  const b=treeBr.get(layout+"|"+id);
  return!b||!b.done;
}
function treeCount(id){const b=treeBr.get(treeLayout()+"|"+id);return b&&b.count!=null&&!hasActiveFilters()?b.count:null}
async function treeAdd(items,parent,layout){
  // Объекты узлов: устройства и объекты видов без своего списка (у инфраструктуры — свои списки)
  const rows=items.map(x=>x.uid?rowTrim(x):x.unit||x.row?treeUnit(x):null).filter(u=>u&&!INFRA_SCREENS.has(handScreen(u.kind))).map(u=>Object.assign(u,{id:u.uid}));
  const missing=items.filter(x=>handScreen(x.kind)==="folder"&&!folderById(x.id));
  // Папок ветки нет в кэше (перечень папок при старте — первой страницей): одним запросом по ids, а не запросом на
  // папку — страница корня домена на large и xl это 100–200 папок. Чей родитель не нашёлся — по одной, с цепочкой
  if(missing.length){
    const got=await unitsByIds(missing.map(x=>x.id)).catch(()=>[]);
    if(got.length)folderAdd(got.map(unitRec));
    const left=missing.filter(x=>!folderById(x.id));
    if(left.length)await Promise.all(left.map(x=>folderEnsure(x.id)));
  }
  await hwEnsure(rows.map(r=>r.parentId));
  rows.forEach(hwAddRow);
  const f=folderById(parent);
  if(f)rows.forEach(r=>{if(!f.items.includes(r.id))f.items.push(r.id);f._qi?.delete(r.id)});
  if(parent.startsWith("nofolder:"))rows.forEach(r=>{const n=find(r.id)?.n;if(n)n._nf=true});
  if(parent.startsWith("norec:"))rows.forEach(r=>{const n=find(r.id)?.n;if(n)n._nr=true});
  // Строку и папку прочитала ветка — они в дереве и без поиска
  rows.forEach(r=>{const n=find(r.id)?.n;if(n)delete n._q});
  items.forEach(x=>{if(handScreen(x.kind)==="folder"){const fd=folderById(x.id);if(fd)delete fd._q}});
  if(rows.length){remakeAcfa();treeMatchCache.clear();searchMatchCache.clear()}
}
// Папка и хранилище по чужому id: родитель читается раньше
async function folderEnsure(id,q=false){
  if(folderById(id))return;
  const r=unitRec(await API.get(`/units/${id}`));
  if(r.parentId)await folderEnsure(r.parentId,q);
  hwAddQSet(q);try{folderAdd([r])}finally{hwAddQSet(false)}
}
async function archEnsure(id){if(!archById(id))archAdd(unitRec(await API.get(`/units/${id}`)))}
// Ветка дерева: узлы GET /tree/children. Виртуальные группы «Без папки» и «Без записи» — отбором GET /units
// Ветка «Службы» домена: Email, SMS и экспорт — по домену; динамик сервера и пульт — по серверам домена (parentId).
// Отбора по виду родителя у /units нет, а все динамики домена — это и динамики камер, их может быть тысячи.
// Курсор ветки — JSON {at, c}: at -1 — шаг Email, SMS, экспорт (c — его курсор), at ≥ 0 — номер следующего сервера
const SVCS_SRV_BATCH=8;
async function svcsRead(did,cursor){
  const st=cursor?JSON.parse(cursor):{at:-1,c:null},items=[],keep=u=>!INFRA_SCREENS.has(handScreen(u.kind));
  const k1=[...SVC_TYPES].flatMap(kindsOfScreen).join(","),k2=[...SRV_SVC_TYPES].flatMap(kindsOfScreen).join(",");
  if(st.at<0){
    if(k1){
      const r=await API.get("/units",{domainId:did,kind:k1,cursor:st.c||undefined});
      items.push(...r.items.filter(keep));
      if(r.nextCursor)return{items,nextCursor:JSON.stringify({at:-1,c:r.nextCursor})};
    }
    st.at=0;
  }
  if(!k2)return{items,nextCursor:null};
  const srvs=(await unitsAll({implements:"vms.server/1",domainId:did})).map(u=>u.uid);
  while(st.at<srvs.length&&items.length<LIM.pageMax){
    const part=srvs.slice(st.at,st.at+SVCS_SRV_BATCH);st.at+=part.length;
    (await Promise.all(part.map(sid=>unitsAll({parentId:sid,kind:k2})))).forEach(l=>items.push(...l.filter(keep)));
  }
  return{items,nextCursor:st.at<srvs.length?JSON.stringify({at:st.at,c:null}):null};
}
async function treeRead(layout,id,cursor){
  const viaFilter=(q,keep)=>API.get("/units",Object.assign(q,{cursor})).then(r=>({items:r.items.filter(u=>!INFRA_SCREENS.has(handScreen(u.kind))&&(!keep||keep(u))),nextCursor:r.nextCursor,unavailable:r.unavailable}));
  if(id.startsWith("nofolder:"))return viaFilter({domainId:id.slice(9),noFolder:true});
  // Службы — по видам их экранов: отбора type у /units нет, без kind пришёл бы весь домен
  if(id.startsWith("svcs:"))return svcsRead(id.slice(5),cursor);
  if(id.startsWith("norec:"))return viaFilter({domainId:id.slice(6),noRecord:true});
  return API.get("/tree/children",{layout,parentId:id,cursor}).then(treeNodesKind);
}
// Узел дерева приходит с видом объекта (camera, archive.local, security_controller/CONTROLLER…): экран узла — по виду
function treeNodesKind(r){
  return Object.assign({},r,{items:r.items.map(x=>{const t=handScreen(x.kind);return t==="archive"||t==="folder"||t==="server"||t==="domain"?Object.assign({},x,{kind:t}):x})});
}
// Одна страница ветки. Пустая страница с живым nextCursor законна: читаем дальше, пока не наберётся или не кончится
let treeLoad=async function(layout,id){
  const key=layout+"|"+id;
  const b=treeBr.get(key)||{cursor:null,done:false,busy:false,count:null};
  if(b.busy||b.done)return;
  b.busy=true;treeBr.set(key,b);
  try{
    for(;;){
      let r;
      try{r=await treeRead(layout,id,b.cursor)}
      catch(e){if(e?.problem?.code!=="INVALID_CURSOR"||!b.cursor)throw e;b.cursor=null;continue}
      if(treeBr.get(key)!==b)return;
      await treeSkelHold(key);
      if(treeBr.get(key)!==b)return;
      await treeAdd(r.items,id,layout);
      if(!layoutBase(layout)){b.items=(b.items||[]).concat(r.items);r.items.forEach(x=>layNodes.set(layout+"|"+x.id,x))}
      if(r.parentCount!=null)b.count=r.parentCount;
      if(r.unavailable?.length)b.gone=true;
      b.cursor=r.nextCursor||null;b.done=!r.nextCursor;
      if(b.done||r.items.length)break;
    }
    if(!hwDone.archives&&servers.some(s=>s.id===id))(await API.get("/units",{parentId:id,implements:"vms.archive/1",limit:LIM.pageMax})).items.forEach(u=>archAdd(unitRec(u)));
    if(b.done){const n=find(id)?.n;if(n&&n._more&&!(n.devices||[]).length)n._more=false}
  }catch(e){b.done=true;b.failed=true}
  // Ветку могли перечитать (tree.changed, «Повторить»): время начала скелетона — уже у нового чтения, его не трогаем
  finally{b.busy=false;if(treeBr.get(key)===b||!treeBr.get(key)?.busy)treeSkelAt.delete(key)}
};
function treeLoadSet(f){return treeLoad=f}
const volsDone=new Set();
async function volsEnsure(a){
  if(hwDone.volumes||volsDone.has(a.id))return;
  volsDone.add(a.id);
  let cursor=null;
  do{const r=await API.get("/units",{parentId:a.id,implements:"vms.volume/1",cursor});r.items.forEach(u=>volAdd(unitRec(u)));cursor=r.nextCursor||null}while(cursor);
}
async function treeNeed(){
  const layout=treeLayout();let any=false;
  for(;;){
    const jobs=[];
    open.forEach(raw=>{
      const s=String(raw),id=s.slice(s.lastIndexOf("|")+1);
      if(!treeBr.has(layout+"|"+id)&&treeOpenable(id,layout))jobs.push(treeLoad(layout,id));
    });
    if(!jobs.length)break;
    any=true;
    await Promise.all(jobs);
  }
  // Ветка дочиталась после перехода: цель перехода снова прокручивается к окну. Дочитывание идёт в кадр; сразу (через
  // очередь, ожидающая просьба поглощается) — только когда дочитано всё и ни одна ветка больше не занята: кто дождался
  // конца чтения, видит его строки, а строка «Показать ещё» у конца, которую подхватывает прокрутка, появляется до
  // того, а не после. Одновременных treeNeed бывает несколько (каждая перерисовка запускает свой): их промежуточные
  // концы сливаются в кадр, а не дают по полной перерисовке каждый
  if(any&&app==="hw"&&document.getElementById("tree")){
    renderTreeSoon(()=>{if(Date.now()-revealAt<3000)document.querySelector("#tree .n.on")?.scrollIntoView({block:"nearest"})});
    if(![...treeBr.values()].some(b=>b.busy))renderTreeFlush();
  }
}
let revealAt=0;
function revealAtSet(v){return revealAt=v}
// Какие папки и серверы пусты для вкладки, дерево узнаёт заранее: читает её объекты отбором по типу.
// Иначе стрелка есть у всех непрочитанных веток, а после нажатия пустая ветка просто сереет.
const SLICE_READ_MAX=5000;
const sliceReads=new Map();
function sliceReadKey(){return slice+"|"+treeLayout()}
// Статус дочитан и нарисован деревом: всё найденное уже здесь, непрочитанная ветка для него пуста.
// Поиск — другое: он находит и папки, и серверы, строка нужна со стрелкой
// Проход отбора дошёл до конца (fs.done): сервер искал по всему срезу, и всё найденное уже в кэше
function filtDoneAll(){return!!fs&&!fs.pick&&fs.done&&!fs.failed&&!fs.flat}
function sliceUnread(id){return treeUnread(id)&&!sliceReads.get(sliceReadKey())?.done&&!(statusFilts.size&&filtDoneAll())}
async function sliceRead(){
  const key=sliceReadKey(),layout=treeLayout(),types={cam:TF_CAM,acfa:TF_ACFA,det:[["det"]]}[slice];
  if(!types||sliceReads.has(key)||!can("getTreePaths"))return;
  // Типы экранов вкладки → виды этих экранов (kind=: ограниченный проход, как type у /devices базы — порядок строк дерева тот же).
  // «Камеры» показывают и виды без ручного экрана (их чипы — в TYPE_FILTERS.cam): без них папка только с такими объектами
  // после чтения вкладки выглядела бы пустой. Считается при вызове: виды читаются после разбора страницы
  const kinds=new Set(types.flatMap(x=>kindsOfScreen(x[0])));
  if(slice==="cam")TYPE_FILTERS.cam.forEach(([k])=>{if(KINDS.has(k)&&isSchemaKind(k))kinds.add(k)});
  if(slice==="acfa")acfaKinds().forEach(k=>kinds.add(k));
  const run={done:false},kind=[...kinds].join(",");
  sliceReads.set(key,run);
  try{
    let cursor=null,n=0;
    do{
      const r=await API.get("/units",{kind,cursor,limit:LIM.pageMax});
      if(sliceReads.get(key)!==run)return;
      // Вкладка не влезла в страницу, а домен больше предела: до конца не дойти, стрелки всё равно останутся
      if(r.nextCursor&&hwTotal>SLICE_READ_MAX)return;
      await hwEnsure(r.items.map(x=>x.parentId));
      r.items.forEach(hwAddRow);
      for(let i=0;i<r.items.length;i+=LIM.idsMax)await filtPaths({paths:new Map()},r.items.slice(i,i+LIM.idsMax).map(x=>x.uid),layout);
      if(sliceReads.get(key)!==run)return;
      cursor=r.nextCursor||null;n+=r.items.length;
    }while(cursor&&n<SLICE_READ_MAX);
    run.done=!cursor;
  }catch(e){return}// Не прочиталось — стрелки остаются: ветку прочитает её раскрытие
  remakeAcfa();treeMatchCache.clear();searchMatchCache.clear();
  // Срез дочитан (sliceReads…done) — дерево и счётчики этого итога сразу: через очередь (ожидающая просьба поглощается),
  // но без кадра — кто дождался done, читает уже серые ветки и стрелки по прочитанному. Чтение среза одно на срез
  if(app==="hw"&&document.getElementById("tree")){renderTreeSoon(()=>{
    sliceCntsPaint([...document.querySelectorAll(".ph-choice[data-slice]")]);
  });renderTreeFlush()}
}
// Строка конца ветки: читается или есть продолжение
function treeMoreRow(id,l,key=id){
  const layout=treeLayout(),b=treeBr.get(layout+"|"+id);
  if(!treeOpenable(id,layout)||(b&&b.done&&!b.failed))return"";
  // Ветку раскрыл отбор (статус или текст), а не человек: всё найденное уже пришло отбором, читать её незачем, и
  // «Загрузка…» под ней висела бы без чтения (treeNeed читает только раскрытое человеком, open)
  if(autoExpand()&&!b&&!open.has(key))return"";
  if(b&&b.failed)return`<div class="n n-more" style="--l:${l}"><span class="tw"></span><span class="nm sub">${i18n("Не прочитано")}</span></div>`;
  const scan=treeVirtual(id);
  if(!b||b.busy||!b.cursor)return scan?`<div class="n n-more" style="--l:${l}"><span class="tw"></span><span class="nm sub">${i18n("Ищем дальше…")}</span></div>`:treeSkelHtml(layout+"|"+id,l);
  return`<div class="n n-more n-more-go" style="--l:${l}" data-more="${escHtml(id)}" ${onEv("click",onEv.stop,["treeMore",id])}><span class="tw"></span><span class="nm sub">${i18n(scan?"Искать дальше":"Показать ещё")}</span></div>`;
}
// Ветка читается: на месте её строк — скелетон из трёх серых строк. Он проявляется через TREE_SKEL_DELAY: быстрый ответ
// приходит раньше, и дерево не моргает. Показанный скелетон держится не меньше TREE_SKEL_MIN (treeSkelHold): ответ сразу
// после появления тоже дал бы мигание. Время начала — по ветке, а не по разметке: перерисовка дерева во время чтения не
// начинает задержку заново (отрицательная animation-delay — скелетон уже виден). Разметка от времени не зависит: та же
// разметка — без перерисовки (paintInto), и готовая разметка (revealPlan) совпадает со свежей. Время ставит treeSkelPaint
// после отрисовки: задержку проявления и фазу мерцания
const TREE_SKEL_DELAY=300,TREE_SKEL_MIN=400,TREE_SKEL_SHINE=1400,treeSkelAt=new Map();
function treeSkelHtml(key,l){
  if(!treeSkelAt.has(key))treeSkelAt.set(key,Date.now());
  // Три обычные строки высотой в строку дерева: у строк дерева content-visibility, высокая строка-обёртка там сжимается
  const row=(w,i)=>`<div class="n n-more n-skel" style="--l:${l}" data-skel="${escHtml(key)}"${i?' aria-hidden="true"':' role="status"'}><span class="tw"></span><i class="sk sk-ic"></i><i class="sk" style="width:${w}px"></i>${i?"":`<span class="sk-sr">${i18n("Загрузка…")}</span>`}</div>`;
  return[132,96,114].map(row).join("");
}
function treeSkelPaint(el){
  el.querySelectorAll(".n-skel[data-skel]").forEach(r=>{
    const t=treeSkelAt.get(r.dataset.skel),gone=t==null?TREE_SKEL_DELAY:Date.now()-t;
    r.style.setProperty("--skd",`${TREE_SKEL_DELAY-gone}ms`);
    r.style.setProperty("--sks",`${-(gone%TREE_SKEL_SHINE)}ms`);
  });
}
// Держим только скелетон, который видно: свернули ветку или ушли из дерева — ответ ждать незачем
function treeSkelHold(key){
  const t=treeSkelAt.get(key);if(t==null)return null;
  if(app!=="hw"||!document.querySelector(`#tree .n-skel[data-skel="${CSS.escape(key)}"]`))return null;
  const shown=Date.now()-t-TREE_SKEL_DELAY;
  return shown>0&&shown<TREE_SKEL_MIN?new Promise(r=>setTimeout(r,TREE_SKEL_MIN-shown)):null;
}
function treeVirtual(id){return id.startsWith("nofolder:")||id.startsWith("svcs:")||id.startsWith("norec:")}
// Счётчик виртуальной группы — только по загруженному: полного числа нет, пока отбор не дошёл до конца
function groupCntHtml(id,n){
  const shown=hasSliceContext()?sliceParentCount(id):n;
  return treeUnread(id)?(shown?treeCntHtml(`${shown}+`):""):treeCntHtml(shown);
}
let treeMore=function(id,auto){
  const layout=treeLayout(),b=treeBr.get(layout+"|"+id);
  if(!b||b.busy||b.done)return Promise.resolve();
  // Нажатие рисует сразу («Загрузка…» в строке), дочитанная страница — в кадр. Подгрузку прокруткой (auto) человек не
  // нажимал: «Загрузка…» — в тот же кадр, что и страница, если она успела; без отдельной перерисовки всего дерева
  const p=treeLoad(layout,id).then(()=>renderTreeSoon());
  if(auto)renderTreeSoon();else renderTree();
  return p;
};
function treeMoreSet(f){return treeMore=f}
// Прокрутка к концу дерева подгружает то же, что кнопка
// Строка «Показать ещё» — в окне или чуть ниже него. Уже прокрученная вверх не в счёт: иначе каждая прокрутка ниже
// неё — и восстановление прокрутки после перерисовки, — дочитывала бы страницу ветки, которую человек миновал (на
// large переход к объекту ниже раскрытого сервера на 1 000 камер читал так его страницы одну за другой)
// Только прокрутка человеком: колесо, касание, клавиши прокрутки, полоса прокрутки — меньше секунды назад. Прокрутку кодом
// (переход держит цель в окне после каждой перерисовки) не считаем: строка «Показать ещё» соседней ветки стоит над целью,
// и переход к домену под раскрытой «Без папки» соседа читал её страницу за страницей без конца. Клик мышью — не прокрутка
let userScrollAt=0;
const userScrollMark=()=>{userScrollAt=Date.now()};
["wheel","touchmove"].forEach(t=>onListen(import.meta.url,document,t,userScrollMark,{capture:true,passive:true}));
onListen(import.meta.url,document,"keydown",e=>{if(/^(ArrowUp|ArrowDown|PageUp|PageDown|Home|End| )$/.test(e.key))userScrollMark()},true);
// Нажатие на полосу прокрутки: точка за пределами содержимого элемента
onListen(import.meta.url,document,"pointerdown",e=>{const el=e.target;if(el&&el.clientWidth&&e.offsetX>el.clientWidth)userScrollMark()},true);
onListen(import.meta.url,document,"scroll",e=>{
  if(Date.now()-userScrollAt>1000)return;
  const el=e.target;if(!el||!el.querySelector||!el.getBoundingClientRect)return;
  const rows=el.querySelectorAll(el.id==="tree"?".n-more-go":"#tree .n-more-go");if(!rows.length)return;
  const box=el.getBoundingClientRect();
  const row=[...rows].find(r=>{const b=r.getBoundingClientRect();return b.bottom>box.top&&b.top<box.bottom+200});
  if(row){if(row.dataset.more)treeMore(row.dataset.more,true);else row.click()}
},true);
// tree.changed: ветка изменилась вне наблюдения. Загруженная и открытая перечитывается, закрытая — при раскрытии
function treeChanged(m){
  (m.parentIds||[]).forEach(id=>{
    if(m.layout==="folders")flCntDrop(id);
    const key=m.layout+"|"+id;
    if(!treeBr.has(key))return;
    treeBr.delete(key);
  });
  if(app==="hw"&&document.getElementById("tree"))treeNeed();
}
// Поток: раскрытые ветки и открытая карточка, не больше watchMax. Свежее важнее: при переполнении уходят старые
let apiStream=null,streamClient=null,watchLast="",watchQ=false,watchOpened="",watchMissed=false;
function apiStreamSet(v){return apiStream=v}
function watchMissedSet(v){return watchMissed=v}
function watchLastSet(v){return watchLast=v}
function streamClientSet(v){return streamClient=v}
function watchIds(){
  const out=[];
  if(sel&&hwVer.has(sel))out.push(sel);
  // Объекты подписок страницы подсистемы (мост шага 2): их не больше watchMax − 1, место для sel остаётся
  bridgeWatchIds().forEach(id=>{if(!out.includes(id))out.push(id)});
  [...open].reverse().forEach(id=>{const s=String(id);const k=s.slice(s.lastIndexOf("|")+1);if(hwVer.has(k)&&!out.includes(k))out.push(k)});
  return out.slice(0,LIM.watchMax);
}
function watchSoon(){
  if(watchQ||!streamClient||!can("putStreamWatch"))return;
  watchQ=true;
  Promise.resolve().then(()=>{
    watchQ=false;
    const ids=watchIds(),k=ids.join(),client=streamClient;
    if(!client||k===watchLast)return;
    watchLast=k;
    API.put(`/stream/${client}/watch`,{ids}).catch(e=>{
      watchLast="";
      if(e?.status!==404)return;
      if(client===streamClient)watchReopen();else watchSoon();
    });
  });
}
// PUT пришёл не на тот экземпляр консоли: 404. Список держит поток, поэтому новый поток — со списком в запросе. Без
// Last-Event-ID он мог пропустить события: после hello кэш перечитывается, как при stream.reset. Новый поток список уже
// держит, ещё один PUT не нужен: иначе без липкости запросов 404 и переоткрытие шли бы по кругу
function watchReopen(){
  const ids=watchIds();
  streamClient=null;watchOpened=ids.join();watchMissed=true;
  apiStream.reopen(ids);
}
// ── Поиск и фильтр волнами ──────────────────────────────────────────────
// Индекса нет: запрос с фильтром смотрит ограниченную часть вида, страница бывает пустой. Форма спрашивает сама, пока
// не наберёт страницу, найденное дописывается. Поиск дошёл до конца и найдено до idsMax — дерево, как раньше. Иначе — плоский список с путём
let fs=null;
const FILT_PAGE=200;
const PICK_SLICES=["all","cam","acfa","det"];
function filtOn(){return app==="hw"&&PICK_SLICES.includes(slice)&&(!!treeQ.trim()||!!typeFilts.size||!!statusFilts.size||!!asstPick)}
function filtKeyNow(){return filtOn()?JSON.stringify([treeQ.trim().toLowerCase(),[...typeFilts].sort(),[...statusFilts].sort(),domainFilter,slice,group(),asstPick?.key||""]):""}
function filtSync(){
  layFindSync();
  const key=filtKeyNow();
  if(key===(fs?.key||""))return;
  // Отбор ассистента: список готов, дочитываются записи и цепочки. До idsMax — дерево, больше — плоский список страницами
  fs=key&&asstPick?.filter?{key,pick:true,filter:asstPick.filter,hits:new Set(),order:[],paths:new Map(),cursor:null,done:false,busy:false,want:FILT_PAGE,flat:true}
    :key&&asstPick?{key,pick:true,hits:new Set(asstPick.ids),order:asstPick.ids.slice(),paths:new Map(),at:0,done:false,busy:false,want:FILT_PAGE,flat:asstPick.ids.length>LIM.idsMax}
    :key?{key,hits:new Set(),order:[],paths:new Map(),cursor:null,done:false,busy:false,want:FILT_PAGE,flat:true}:null;
  treeMatchCache.clear();searchMatchCache.clear();
  // Поиск сменился уже после отрисовки шапки: иначе после очистки остаётся «Найдено» прежнего
  const hint=document.getElementById("filtHint");if(hint)filtHintPaint(hint);
  if(fs)filtWave(fs);
}
// Отбор ассистента (AssistFoundFilter) — те же фильтры GET /units: kinds — параметр kind, списки — через запятую, флаги — "true"
function asstFilterQuery(f){
  const out={};
  for(const[k,v]of Object.entries(f||{})){
    if(v==null||v===false||Array.isArray(v)&&!v.length)continue;
    out[k==="kinds"?"kind":k]=Array.isArray(v)?v.join(","):String(v);
  }
  return out;
}
// Виды среза «ОПС/СКД»: четыре экрана СКУД и всё, что вид ACFA объявил в children (зона, группа зон, вид плагина)
function acfaKinds(){return[...new Set([...TF_ACFA.flatMap(([t])=>kindsOfScreen(t)),...(KINDS.get("acfa")?.children||[])])]}
// Отбор идёт только по видам среза: иначе страницу занимают чужие объекты.
// Камеры — без одних служб: срез решает по месту в дереве (замок под камерой — в «Камерах»), чужое отсеивает filtSeen
function filtSliceKinds(){
  // Поддетектор — строка под детектором в дереве и раздел окна детектора: срез его отдельным объектом не считает
  const dev=[...KINDS.keys()].filter(k=>!INFRA_SCREENS.has(handScreen(k))&&!(KINDS.get(k).implements||[]).includes("vms.subdetector/1"));
  if(slice==="det"){
    if(!qval())return kindsOfScreen("det");
    // Камера, найденная по тексту, показывает свои детекторы: текст ищем и по камерам
    return statusFilts.size?[...kindsOfScreen("det"),...kindsOfScreen("camera")]:dev;
  }
  if(slice==="acfa")return acfaKinds();
  if(slice==="cam"){const not=new Set(TF_SVC.map(([t])=>t));return dev.filter(k=>!not.has(handScreen(k)))}
  return dev;
}
// Сколько из прочитанного покажет срез: по этому числу дерево или плоский список, а не по всем ответам сервера
function filtSeen(run){return run.pick?run.hits.size:filtHitCount()}
function filtParams(run){
  if(run.filter)return Object.assign({limit:FILT_PAGE,cursor:run.cursor},asstFilterQuery(run.filter));
  const out={limit:FILT_PAGE,cursor:run.cursor};
  if(qval())out.q=treeQ.trim();
  // Поля экрана (Название, IP, ID…) только подсвечивают, на сервер не уходят — как в базе: q ищется везде, и по «ID» сервер
  // находит иерархический номер и прочие идентификаторы. fields= — только когда выбраны одни поля видов, которых в базе нет
  if(qval()&&searchFields.size&&[...searchFields].every(k=>!SEARCH_FIELDS_BASE.some(([b])=>b===k)))out.fields=[...searchFields].map(searchFieldApi).join(",");
  // Чип — тип экрана («Камера»): на сервер уходят все виды этого экрана, в том числе виды плагинов с тем же профилем
  if(typeFilts.size)out.kind=[...new Set([...typeFilts].flatMap(kindsOfScreen))].join(",");
  // Без чипа — только устройства, как /devices базы: инфраструктура (серверы, папки, хранилища, тома, потоки) не занимает
  // места на странице, иначе страница кончается раньше и отбор не доходит до конца там, где база дошла
  else{const dev=filtSliceKinds();if(dev.length)out.kind=dev.join(",")}
  // «Детекторы» с текстом: статус у детектора, а его камеру находят по имени с любым статусом — детекторы отбирает дерево
  if(statusFilts.size&&!(slice==="det"&&qval()))out.status=[...new Set([...statusFilts].map(x=>{const s=x.split(":")[0];return s==="on"?"run":s}))].join(",");
  if(domainFilter)out.domainId=domainFilter;
  return out;
}
// Между страницами прохода — отдать поток (taskYield): встроенный сервер отвечает в той же вкладке, без сети, и страницы
// шли бы цепочкой микрозадач одной задачей — на large «Кластер» 9 страниц по 40 мс, 0,4 с без ответа на клавишу и клик.
// Бюджет прохода у сервера и есть время, когда страница не отвечает; между страницами — кадр, ввод, таймеры. По сети
// ответ и так приходит отдельной задачей
const taskYield=()=>new Promise(r=>{const c=new MessageChannel();c.port1.onmessage=()=>{c.port1.close();r()};c.port2.postMessage(0)});
async function filtWave(run){
  if(run.pick&&!run.filter)return pickWave(run);
  if(run.busy)return;
  run.busy=true;
  try{
    let page=0;
    while(run===fs&&!run.done&&filtSeen(run)<run.want){
      if(page++){await taskYield();if(run!==fs)return}
      let r;
      // Поиск и фильтры дерева — без инфраструктуры (у неё свои списки); отбор ассистента — как отобран, любого вида
      try{r=await API.get("/units",filtParams(run));if(!run.filter)r=Object.assign(r,{items:r.items.filter(u=>!INFRA_SCREENS.has(handScreen(u.kind)))})}
      catch(e){if(e?.problem?.code!=="INVALID_CURSOR"||!run.cursor)throw e;run.cursor=null;continue}
      if(run!==fs)return;
      await hwEnsure(r.items.map(x=>x.parentId),true);
      hwAddFound(r.items);
      r.items.forEach(x=>{if(!run.hits.has(x.uid)){run.hits.add(x.uid);run.order.push(x.uid)}});
      await filtPaths(run,r.items.map(x=>x.uid));
      run.cursor=r.nextCursor||null;run.done=!r.nextCursor;
      if(run===fs){run.pre=null;remakeAcfa();treeMatchCache.clear();searchMatchCache.clear();filtPaint()}
    }
    if(run===fs&&run.done&&filtSeen(run)<=LIM.idsMax){run.flat=false;filtPaint()}
  }catch(e){if(run===fs){run.done=true;run.failed=true;toast(problemText(e))}}
  finally{run.busy=false;run.pre=null;if(run===fs){filtPaint();renderTreeFlush();if(run.pick)asstPickLoaded()}}
}
async function pickWave(run){
  if(run.busy)return;
  run.busy=true;
  try{
    while(run===fs&&run.at<run.order.length&&(!run.flat||run.at<run.want)){
      const part=run.order.slice(run.at,run.at+LIM.idsMax);
      await hwEnsure(part,true);
      if(run!==fs)return;
      await filtPaths(run,part);
      run.at+=part.length;
      if(run===fs){treeMatchCache.clear();searchMatchCache.clear();filtPaint()}
    }
    run.done=run.at>=run.order.length;
  }catch(e){if(run===fs){run.done=true;run.failed=true;toast(problemText(e))}}
  finally{run.busy=false;if(run===fs){filtPaint();renderTreeFlush();asstPickLoaded()}}
}
// Цепочки найденного: подпись в плоском списке, раскрытие и папки в дереве
async function filtPaths(run,ids,layout=treeLayout()){
  if(!ids.length||!can("getTreePaths"))return;
  const res=await API.get("/tree/paths",{layout,ids:ids.join(",")});
  for(const x of res.items){
    run.paths.set(x.id,(x.chains[0]||[]).slice(0,-1).map(s=>s.name).join(" / "));
    // TreePathStep.kind — код вида (как TreeNode.kind): папка — вид экрана «папка», объект в ней — любой не инфраструктурный
    for(const c of x.chains)for(const s of c)if(handScreen(s.kind)==="folder"){
      // Цепочку принёс поиск (у прохода отбора есть key), а не чтение среза
      await folderEnsure(s.id,!!run.key).catch(()=>{});
      const f=folderById(s.id),top=c[c.findIndex(y=>y===s)+1];
      if(f&&top&&!INFRA_SCREENS.has(handScreen(top.kind))&&!f.items.includes(top.id)){f.items.push(top.id);if(run.key)(f._qi||(f._qi=new Set())).add(top.id)}
    }
    if(layout==="folders"&&x.chains.every(c=>!c.some(s=>handScreen(s.kind)==="folder"))){const n=find(x.id)?.n;if(n&&!n.parentId)n._nf=true}
  }
}
// Пока набранное в поиске ждёт паузы, волна прежнего текста дописывает кэш, но дерево под прежний текст не
// перерисовывает: это была бы перерисовка ровно в то время, когда человек печатает. Новый текст применит таймер
// Волна просит кадр (renderTreeSoon, filtChromeSoon с пометкой wave): за кадр приходят десятки волн, рисуется одна.
// Кадр под ожидающий паузы #gq тоже пропускается (treeSoonRun). Проход волн кончился (дошёл до конца, набрал страницу
// или упал) — итог дорисовывается сразу (renderTreeFlush в finally filtWave/pickWave): кто ждёт fs.done или !fs.busy,
// читает уже дерево и шапку этого итога. filtPaintNow — «Искать дальше» (клик), сразу
function filtPaint(){if(typePending("gq"))return;if(app==="hw"&&document.getElementById("tree")){renderTreeSoon(null,true);filtChromeSoon(true)}}
function filtPaintNow(){if(typePending("gq"))return;if(app==="hw"&&document.getElementById("tree")){renderTree();updateFiltChrome()}}
// ── Отбор ассистента над деревом ─────────────────────────────────────────
// Дерево показывает только отобранное ассистентом: тег над деревом со словами отбора, крестик снимает его, срез
// возвращается как был. Общий механизм для плана настройки и отбора (found). Список готов: записи и цепочки
// дочитываются волнами, как у поиска
let asstPick=null;
function asstPickCount(){const p=asstPick;return!p?0:p.filter?(fs?.pick?fs.hits.size:0):p.ids.length}
function asstPickLabel(){
  const p=asstPick;if(!p)return"";
  const k=asstPickCount(),more=p.total!=null&&p.total>k?` ${i18n("из")} ${p.total}`:p.filter&&!(fs?.pick&&fs.done)||p.truncated?"+":"";
  const n=`${i18n("Ассистент")}: ${k}${more}`;
  return[n,...(p.conditions||[])].join(" · ");
}
function asstPickSet(p){
  const prev=asstPick?.prev||{slice};
  if(app!=="hw")goApp("hw");
  setMainFull(false);
  // В «Детекторах» строк камер нет: отобранное там не увидеть
  if(!PICK_SLICES.includes(slice)||slice==="det"&&(p.ids||[]).some(id=>!handOf(find(id)?.n,"det")))setSlice("all");
  asstPick=Object.assign({ids:[],filter:null,total:null,conditions:[],truncated:false},p,{prev,key:opKey()});
  treeMatchCache.clear();searchMatchCache.clear();
  filtSync();applyFiltersFromState();
  if(asst)asstRender();
}
// Снять отбор: дерево как было. Черновик карточки и выбор остаются — это правка человека
function asstPickDrop(){
  const prev=asstPick?.prev;asstPick=null;if(fs?.pick)fs=null;
  if(prev&&prev.slice!==slice&&app==="hw"){const keep=[...treeSel];setSlice(prev.slice);keep.forEach(id=>treeSel.add(id))}
  treeMatchCache.clear();searchMatchCache.clear();
}
function asstPickClear(){asstPickDrop();filtSync();applyFiltersFromState();aside();if(asst)asstRender()}
// Отобранное видно в дереве сейчас: «Показать в дереве», «Открыть в дереве» нужны, только когда его не видно
function asstPickShown(src){return!!src&&asstPick?.src===src&&app==="hw"&&PICK_SLICES.includes(slice)}
function asstPickLoaded(){const p=asstPick;if(p?.loaded){const f=p.loaded;p.loaded=null;f()}}
function filtMore(){if(!fs||fs.done)return;fs.want=(fs.pick?fs.at:filtSeen(fs))+FILT_PAGE;filtWave(fs);filtPaintNow()}
// ── Шаг по результатам поиска: F3, Shift+F3 и кнопки в строке под полем (F28) ──
// Результат — объект, который совпал сам, в порядке списка. Шаг выбирает строку и открывает карточку, как щелчок
let hitStep={key:"",id:null,pending:null};
const hitKey=()=>JSON.stringify([treeQ.trim(),slice,[...statusFilts],domainFilter,[...searchFields],[...typeFilts]]);
function filtStepOn(){return app==="hw"&&!!treeQ.trim()&&!fs?.pick&&!isLaySlice()}
// Совпавшие объекты по порядку дерева сверху вниз, каждый один раз (объект в нескольких папках — одним результатом, место — первое сверху)
function hitList(){
  if(fs&&!fs.pick){
    const hit=[...new Set(filtHitIds())];if(fs.flat)return hit;
    // Дерево рисует найденное по папкам: шаг идёт по строкам дерева сверху вниз, а не по порядку ответа сервера.
    // Строки, которых дерево ещё не нарисовало, идут после, в порядке ответа
    const set=new Set(hit),seen=new Set();
    treeRowsEls().forEach(el=>{const id=el.dataset.pick;if(set.has(id))seen.add(id)});
    return[...seen,...hit.filter(id=>!seen.has(id))];
  }
  const q=qval(),ids=new Set();
  walkSliceObjects((node,p)=>{
    if(slice==="det"){if(matchesStatus(node)&&detSliceHit(node,p,q))ids.add(node.id);return}
    if(slice==="arch"&&statusFilts.size){if(node.type==="archive"&&matchesStatus(node)&&matchesSearch(node,q))ids.add(node.id);return}
    if(handOf(node,"det")||handOf(node,"domain")||node.type==="unalloc")return;
    if(selfInView(node)&&matchesSearch(node,q))ids.add(node.id);
  });
  return[...ids];
}
function hitAt(ids){return hitStep.key===hitKey()&&hitStep.id!=null?ids.indexOf(hitStep.id):-1}
function filtHintHtml(){
  const base=filtHint();
  if(!filtStepOn()||!base)return escHtml(base);
  const ids=hitList(),at=hitAt(ids),more=!!fs&&!fs.done&&!fs.failed,none=!ids.length;
  const txt=at>=0?i18n(more?"Результат {n} из {m}, ищем дальше":"Результат {n} из {m}").replace("{n}",at+1).replace("{m}",ids.length):base;
  const btn=(dir,tip,ic)=>`<button type="button" class="filt-step" ${none?`disabled data-tip="${i18n("Ничего не найдено")}"`:`data-tip="${i18n(tip)}"`} aria-label="${i18n(tip)}" ${onEv("click",["filtStep",dir])}>${lu(ic,12)}</button>`;
  return`<span class="filt-hint-t">${escHtml(txt)}</span><span class="filt-steps">${btn(-1,"Предыдущий результат (Shift+F3)","chevron-left")}${btn(1,"Следующий результат (F3)","chevron-right")}</span>`;
}
function filtHintPaint(el){
  el.innerHTML=filtHintHtml();
  if(hitStep.pending!=null)queueMicrotask(filtStepPending);
}
function filtGo(id){
  hitStep={key:hitKey(),id,pending:null};
  pick(id);
  {const done=revealPlan();revealSel(done);hwFlashLanding()}
  const h=document.getElementById("filtHint");if(h)filtHintPaint(h);
}
function filtStep(dir){
  if(!filtStepOn())return;
  const ids=hitList();if(!ids.length)return;
  const at=hitAt(ids);
  // Дальше последнего прочитанного результата при идущем поиске — следующая порция, а не круг по прочитанному.
  // Назад от первого при идущем поиске — последний результат: он известен, только когда поиск кончится.
  // Шаг ждёт порцию для этого запроса и этого выбора: другой запрос, фильтр или выбор его снимает
  const more=fs&&!fs.done&&!fs.failed;
  if(more&&at>=0&&(dir>0?at>=ids.length-1:at===0)){
    hitStep.pending={key:hitKey(),sel,dir,ids:new Set(ids)};if(!fs.busy)filtMore();
    const h=document.getElementById("filtHint");if(h)filtHintPaint(h);return;
  }
  const to=dir>0?(at+1)%ids.length:at<=0?ids.length-1:at-1;
  filtGo(ids[to]);
}
// Порция пришла: шаг вперёд идёт на первый новый результат (поиск кончился без новых — на первый);
// шаг назад ждёт конца поиска и идёт на последний. Запрос, фильтр или выбор сменились — шаг снят
function filtStepPending(){
  const p=hitStep.pending;if(p==null)return;
  if(!filtStepOn()||p.key!==hitKey()||p.sel!==sel){hitStep.pending=null;return}
  const ids=hitList(),end=!fs||fs.done||fs.failed;
  if(p.dir<0){
    if(end){hitStep.pending=null;if(ids.length)filtGo(ids[ids.length-1])}
    else if(!fs.busy)filtMore();
    return;
  }
  const nx=ids.find(id=>!p.ids.has(id));
  if(nx!=null){hitStep.pending=null;filtGo(nx)}
  else if(end){hitStep.pending=null;if(ids.length)filtGo(ids[0])}
}
// Открыто окно поверх страницы: мастер и окна (.mask), подтверждение и окна .confirm (#confirm, #bmodal, #schdlg,
// #geodlg), окно файлов (#spwin). Клавиши страницы под ним не действуют: выбор под окном потерял бы его правку
function modalOpen(){return!!document.querySelector(".mask.open,.confirm.open,.sp-mask.open")}
onListen(import.meta.url,document,"keydown",e=>{
  if(e.key!=="F3"||e.ctrlKey||e.metaKey||e.altKey||!filtStepOn())return;
  // Открытое окно или ввод в другом поле: F3 — не шаг по дереву
  if(modalOpen())return;
  if(e.target!==document.getElementById("gq")&&e.target.closest?.("input,textarea,select,[contenteditable]"))return;
  e.preventDefault();filtStep(e.shiftKey?-1:1);
});
function filtHint(){
  if(fs?.pick&&asstPick){
    const p=asstPick;
    if(p.filter)return`${i18n("Отобрано ассистентом:")} ${fs.hits.size}${fs.failed?` · ${i18n("найдено не всё")}`:fs.done?"":` · ${i18n("листаем дальше")}`}`;
    const cut=p.truncated?` · ${i18n("показаны первые")} ${p.ids.length}${p.total!=null?` ${i18n("из")} ${p.total}`:""}`:"";
    return`${i18n("Отобрано ассистентом:")} ${fs.hits.size}${cut}${fs.done?"":` · ${i18n("загружено")} ${fs.at}`}`;
  }
  if(isLaySlice()&&layFs)return layFs.failed||layFs.cut&&layFs.done?`${i18n("Найдено не всё:")} ${layFs.hits.size}`:layFs.done?`${i18n("Найдено:")} ${layFs.hits.size}`:`${i18n("Ищем дальше, уже")} ${layFs.hits.size}`;
  if(!fs)return hasActiveFilters()?`${i18n("Найдено:")} ${countFiltered()}`:"";
  if(fs.failed)return`${i18n("Найдено не всё:")} ${filtHitCount()}`;
  return fs.done?`${i18n("Найдено:")} ${filtHitCount()}`:`${i18n("Ищем дальше, уже")} ${filtHitCount()}`;
}
function treeFlat(){
  const q=qval();
  // «Детекторы» при статусе: найденный детектор и детекторы найденной камеры — столько же, сколько в filtHitCount
  const dets=n=>!n?[]:handOf(n,"det")?(matchesStatus(n)?[n]:[]):handCam(n)&&q?(n.devices||[]).filter(d=>handOf(d,"det")&&matchesStatus(d)):[];
  const list=slice==="det"&&statusFilts.size?[...new Set(fs.order.flatMap(id=>dets(find(id)?.n)))]:fs.order.map(id=>find(id)?.n);
  const rows=list.filter(n=>n&&selfOrDet(n)&&(!fs.pick||matchesSearch(n,q))).map(n=>`<div class="n n-2l ${rowOn(n.id,null)}" style="--l:0"${treeRowPick(n.id)}${treeCtxAttr(n.id)}>
    <span class="tw"></span>${treeRowIcon(n)}<span class="nm">${treeNameCell(n,q)}<small class="sub n-path">${escHtml(fs.paths.get(n.id)||"")}</small></span>${treeRowMeta(n,q,0,false)}</div>`).join("");
  const tail=fs.done?"":`<div class="n n-more ${fs.busy?"":"n-more-go"}" style="--l:0" ${fs.busy?"":onEv("click",onEv.stop,["filtMore"])}><span class="tw"></span><span class="nm sub">${i18n(fs.pick&&!fs.filter?(fs.busy?"Загружаем…":"Показать ещё"):fs.busy?"Ищем дальше…":"Искать дальше")}</span></div>`;
  return rows+tail||`<div class="sc sub">${i18n("Ничего не найдено")}</div>`;
}
function selfOrDet(n){return handOf(n,"det")?slice==="det":selfInView(n)}
// Срезы, группировка и статус — один набор кнопок.
// «Папки» переключаются независимо от выбранного среза.
function curStatus(){return statusFilts.size?[...statusFilts][0]:""}
function domainLabel(id=domainFilter){return id?locName(domains.find(d=>d.id===id)||{name:i18n("Все домены")}):i18n("Все домены")}
function syncDomainChrome(){
  const button=document.getElementById("domainBtn");if(!button)return;
  document.getElementById("domainPop")?.classList.toggle("open",domainPop);
  button.classList.toggle("on",domainPop||!!domainFilter);
  button.setAttribute("aria-expanded",String(domainPop));
  button.dataset.tip=domainLabel();
  const label=button.querySelector(".domain-switch-label");if(label)label.textContent=domainLabel();
}
function domainCount(id){
  const previous=domainFilter;domainFilterSet(id);
  try{return countFiltered()}finally{domainFilterSet(previous)}
}
function toggleDomainPop(e){
  if(e)e.stopPropagation();
  if(filtPop)closeFiltPop();
  domainPopSet(!domainPop);renderDomainMenu();
  if(domainPop)document.querySelector('#domainPop [aria-checked="true"]')?.focus({preventScroll:true});
}
function pickDomain(id){
  if(id&&!domains.some(d=>d.id===id))return;
  domainFilterSet(id);domainPopSet(false);
  if(id&&accSel.startsWith("grp:")&&accGroupRow(accSel.slice(4))?.dom!==id)accSelSet("grp:"+id);
  if(app==="acc"){
    accUserSel.clear();accMemSel.clear();accGSel.clear();accSelMeSet(false);
    accMenuClose();accTipClose();
  }
  renderDomainMenu();
  if(id)open.add(id);
  treeSel.clear();treeAnchorSet(null);
  if(app==="hw"){applyFiltersFromState();aside()}
  else{treeMatchCache.clear();searchMatchCache.clear();paint()}
  document.getElementById("domainBtn")?.focus({preventScroll:true});
}
function statusLabel(id){
  if(!id)return i18n("Все статусы");
  const[st,why]=id.split(":");
  if(why)return`${i18n("Нет сигнала")}: ${i18n(DEV_ERR[why].s)}`;
  return i18n((STATUS_FILTERS.find(x=>x[0]===st)||[])[1]||id);
}
function statusCount(id){
  const q=qval();let n=0;
  walkSliceObjects((x,p)=>{if((slice==="det"?detSliceHit(x,p,q):inSlice(x)&&matchesSearch(x,q))&&matchesType(x)&&(!id||(statusIs(x,id)&&(slice!=="arch"||x.type==="archive"))))n++});
  return n;
}
function pickStatus(id){
  statusFilts.clear();if(id)statusFilts.add(id);
  filtPopSet(false);
  applyFiltersFromState();aside();
  document.getElementById("filtBtn")?.focus({preventScroll:true});
}
// Счётчики всех срезов учитывают текст поиска, даже если срез не выбран.
// Кнопки срезов в шапке (filtChromePaint на каждую волну поиска, panelHeadHtml) считаются одним проходом кэша на все срезы
// (sliceCountsAll): условие и проход те же, что у sliceCount, совпадение с запросом — одно на объект
let sliceCountMemo=null;
function sliceCountsAll(ids){
  ids=ids.filter(id=>id!=="srv"&&!isLaySlice(id));// «Серверы» — по перечню серверов (sliceSrvCount), без прохода кэша
  const q=qval(),prev=slice,out=new Map(ids.map(id=>[id,0]));
  const visit=(x,p,only)=>{let m;for(const id of only){sliceSet(id);if(id==="det"?detSliceHit(x,p,q):sliceCounts(x,id)&&(m===undefined?(m=matchesSearch(x,q)):m))out.set(id,out.get(id)+1)}};
  try{
    walkAll((n,p)=>{if(matchesDomain(n))visit(n,p,ids)});
    if(out.has("arch"))arch.forEach(a=>{const p=archOwner(a);if(matchesDomain(a))visit(a,p,["arch"])});
  }finally{sliceSet(prev)}
  return out;
}
function withSliceCounts(ids,fn){
  if(sliceCountMemo)return fn();
  sliceCountMemo=sliceCountsAll(ids);
  try{return fn()}finally{sliceCountMemo=null}
}
// «Серверы» считает серверы, а не службы: перечень серверов страница читает на старте до конца — число полное, с поиском
// и фильтрами — сколько серверов проходит отбор (как строка сервера в этом срезе: srow)
function sliceSrvCount(){
  const q=qval(),prev=slice;sliceSet("srv");let n=0;
  try{servers.forEach(s=>{if(matchesDomain(s)&&matchesStatus(s)&&matchesSearch(s,q))n++})}finally{sliceSet(prev)}
  return n;
}
function sliceCount(id){
  if(id==="srv")return sliceSrvCount();
  if(sliceCountMemo?.has(id))return sliceCountMemo.get(id);
  const prev=slice,q=qval();sliceSet(id);let n=0;
  try{walkSliceObjects((x,p)=>{if(id==="det"?detSliceHit(x,p,q):sliceCounts(x,id)&&matchesSearch(x,q))n++})}finally{sliceSet(prev)}
  return n;
}
// Сервер в «Камерах» и «Хранилищах» — строка-место, как папка: в дереве он есть (inSlice), в число среза не входит
function sliceCounts(x,id){return inSlice(x)&&!(handOf(x,"server")&&(id==="cam"||id==="arch"))}
// Срез прочитан целиком, без фильтров: число на кнопке — полное, а не прочитанное. «Камеры» и «ОПС/СКД» — чтение среза
// (sliceRead) дошло до конца в любой раскладке; «Детекторы» — оно или перечень детекторов (detLoad); «Хранилища» —
// перечни хранилищ (на старте или по доменам) и томов. «Серверы» считает серверы (sliceSrvCount): их перечень полный
// с самого старта. «Оборудование» — камеры и службы: всегда со знаком «+» или «≈»
function sliceReadDone(id){for(const[k,r]of sliceReads)if(r.done&&k.startsWith(id+"|"))return true;return false}
function sliceAllRead(id){
  if(id==="cam"||id==="acfa")return sliceReadDone(id);
  if(id==="det")return detAll||sliceReadDone("det");
  if(id==="arch")return(hwDone.archives||domains.every(d=>archDomDoneSet.has(d.id)))&&(hwDone.volumes||arch.every(a=>volsDone.has(a.id)));
  return false;
}
// С поиском: волна поиска среза (fs) дошла до конца — найденное всё в кэше. Сервер ищет по видам среза, «Оборудование» —
// по всем устройствам, так что его конец закрывает и «Камеры», «ОПС/СКД» и службы. Чипы и статус сужают сам поиск: с ними
// найденное — не всё, что совпало с текстом, а кнопки считают по тексту
function sliceFoundAll(id){
  return!!fs&&!fs.pick&&fs.done&&!fs.failed&&!typeFilts.size&&!statusFilts.size&&(id===slice||slice==="all"&&["cam","acfa","srv"].includes(id));
}
const sliceNum=n=>Number(n).toLocaleString("ru-RU");
// Из фильтров действует только домен: оценка сервера есть и для него — итог домена
function sliceDomOnly(){return!!domainFilter&&!typeFilts.size&&!searchFields.size&&!statusFilts.size&&!treeQ.trim()&&!asstPick}
// Оценка сервера для «Камер» и «Оборудования»: итог доменов (stateSummary.total — включённые камеры), у «Оборудования»
// с серверами — они прочитаны на старте целиком. Снизу: выключенные камеры, датчики, каналы и службы в неё не входят
function sliceEstimate(id){
  if(id!=="cam"&&id!=="all"||hwTotal==null)return null;
  const cams=domainFilter?domains.find(d=>d.id===domainFilter)?.summary?.total:hwTotal;
  if(cams==null)return null;
  return cams+(id==="all"?(domainFilter?servers.filter(matchesDomain).length:servers.length):0);
}
// Число на кнопке среза и откуда оно (подсказка):
// - не дочитано, без фильтра (или только домен), есть оценка больше прочитанного — «≈оценка»;
// - не дочитано и прочитано (найдено) 0 — числа нет: «0+» читается как «ноль с чем-то» и ничего не сообщает;
// - не дочитано — прочитанное (найденное) со знаком «+»;
// - дочитано (найдено до конца) — число.
// wide — оценка: место под неё у кнопки есть всегда (невидимый двойник), кнопка не прыгает, когда поиск сняли
function sliceCountInfo(id){
  // Своя раскладка: числа нет (узлы читаются по веткам), подсказка — от системы
  if(isLaySlice(id)){const l=sliceLayoutOf(id);return{text:"",wide:"",title:textOf(l?.hint)||sliceLabel(id)}}
  // Двойник — число без поиска: кнопка не сужается, пока идёт поиск, и соседи не ездят (как у оценки)
  if(id==="srv"){const N=sliceNum(sliceCount(id));return{text:N,wide:sliceNum(servers.filter(matchesDomain).length),title:`${i18n("Серверов")}: ${N}`}}
  const n=sliceCount(id),dom=sliceDomOnly(),f=hasActiveFilters()&&!dom,full=sliceAllRead(id)||f&&sliceFoundAll(id),N=sliceNum(n);
  const est=sliceEstimate(id),wide=est==null?"":`≈${sliceNum(est)}`;
  const objs=`${N} ${i18n(plural(n,"объект|объекта|объектов"))}`;
  if(!f&&!full&&est>n)return{text:wide,wide,title:`${i18n(id==="cam"?"По оценке сервера, включённых камер не меньше":"По оценке сервера, включённых камер и серверов не меньше")} ${sliceNum(est)}.${id==="cam"?"":" "+i18n("Хранилища и тома сервер в оценке не считает.")} ${i18n("Консоль прочитала пока")} ${objs}.`};
  if(!full&&!n)return{text:"",wide,title:i18n(f?"Консоль пока ничего не нашла и прочитала ещё не всё":"Консоль ещё не прочитала этот срез")};
  if(!full)return{text:`${N}+`,wide,title:`${i18n(f?"Консоль нашла пока":"Консоль прочитала пока")} ${objs}. ${i18n("Их может быть больше.")}`};
  // «Прочитано до конца», а не «всего»: чтение среза идёт по видам его экранов, в срез по месту в дереве попадает чуть больше
  return{text:N,wide,title:`${i18n(f?"Консоль искала до конца и нашла":"Консоль прочитала срез до конца:")} ${objs}.`};
}
// Двойник оценки — data-wide (CSS ::after той же ширины, невидимый): ширина числа — большее из двух, без замеров
function sliceCntAttr(k){return k.wide?` data-wide="${escHtml(k.wide)}"`:""}
function sliceCntPaint(btn){
  const c=btn.querySelector(".ph-cnt");if(!c)return;
  const k=sliceCountInfo(btn.dataset.slice);
  if(c.textContent!==k.text)c.textContent=k.text;
  if(k.wide){if(c.dataset.wide!==k.wide)c.dataset.wide=k.wide}else if(c.hasAttribute("data-wide"))c.removeAttribute("data-wide");
  if(btn.dataset.tip!==k.title)btn.dataset.tip=k.title;
}
function sliceCntsPaint(btns){withSliceCounts(btns.map(b=>b.dataset.slice),()=>btns.forEach(sliceCntPaint))}
function panelHeadHtml(){return withSliceCounts(slicesFor(TREE_LAYOUTS),panelHeadHtmlRun)}
function panelHeadHtmlRun(){
  if(!detLoadState&&domains.length)setTimeout(detLoad);
  // В «Серверах» и «Хранилищах» кнопка неактивна, но показывает положение, которое ждёт возврата
  // Одна объявленная раскладка у среза — переключать нечего: кнопка неактивна и называет эту раскладку
  const canFolders=sliceGroups().includes("folder")&&sliceGroups().length>1,foldersOn=(canFolders?group():groupBy.cam)==="folder",st=curStatus();
  // «Показать в дереве» работает только с открытым объектом: без него кнопка неактивна и говорит, чего ждёт
  const revealable=!!sel&&!!find(sel);
  const ids=slicesFor(TREE_LAYOUTS),sliceBtn=(id,last)=>{const k=sliceCountInfo(id);return`<button type="button" class="ph-choice ${slice===id?"on":""}" ${last?'id="phSliceLast"':""} data-slice="${escHtml(id)}" aria-pressed="${slice===id}" data-tip="${escHtml(k.title)}" ${onEv("click",["setSlice",`${id}`])}><span>${escHtml(sliceLabel(id))}</span><span class="ph-cnt"${sliceCntAttr(k)}>${k.text}</span></button>`};
  return`<div class="ph"><div class="ph-row"><div class="ph-slices" role="group" aria-label="${i18n("Срез дерева")}" aria-owns="phSliceLast">
    ${ids.slice(0,-1).map(id=>sliceBtn(id)).join("")}
  </div><span class="ph-tail">${ids.length?sliceBtn(ids[ids.length-1],true):""}<span class="ph-fold">
    <button type="button" class="ph-choice ${foldersOn?"on":""}" id="viewBtn" aria-pressed="${foldersOn}" ${canFolders?"":"disabled"} data-tip="${canFolders||group()==="folder"?`${i18n("Группировка")}: ${GROUP_HINT[group()]}`:i18n("В этом срезе нет папок")}" ${onEv("click",["toggleFolders"])}>${IC.folder}<span>${i18n("Папки")}</span></button>
    <button type="button" class="ph-choice ph-status ${filtPop||st?"on":""}" id="filtBtn" aria-haspopup="menu" aria-controls="filtPop" aria-expanded="${filtPop}" data-tip="${statusLabel(st)}" ${onEv("click",["toggleFiltPop",onEv.event])}><span class="st-dot st-${(st||"all").split(":")[0]}" aria-hidden="true"></span><span class="ph-status-label">${statusLabel(st)}</span><span class="ph-chevron" aria-hidden="true"><svg class="btn-chev" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5.5 7.75 4.5 4.5 4.5-4.5"/></svg></span></button>
    <button type="button" class="ph-tool" id="treeCollapseBtn" data-tip="${i18n("Свернуть всё")}" aria-label="${i18n("Свернуть всё")}" ${onEv("click",["treeCollapseAll"])}>${TREE_IC.shut}</button>
    <button type="button" class="ph-tool" id="treeRevealBtn" ${revealable?"":"disabled"} data-tip="${i18n(revealable?"Показать открытый объект в дереве":"Сначала открыть объект")}" aria-label="${i18n("Показать открытый объект в дереве")}" ${onEv("click",["treeReveal"])}>${TREE_IC.here}</button>
  </span></span></div></div>`;
}
// ── Раскрытие дерева ─────────────────────────────────────────────────────
// Дерево открывается коротким: небольшие домены и домен открытого объекта с их первым уровнем. У каждого среза и
// раскладки своё раскрытие; оно хранится в браузере и переживает перезагрузку.
const TREE_OPEN_LS="consolem.treeOpen";
const TREE_IC={shut:`<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 20 5-5 5 5"/><path d="m7 4 5 5 5-5"/></svg>`,open:`<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/></svg>`,here:`<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 2v4"/><path d="M12 18v4"/><path d="M2 12h4"/><path d="M18 12h4"/></svg>`};
const treeOpenBy=new Map();
function treeOpenOwn(id){return!String(id).startsWith("acc")&&id!==FAV_NODE}
function treeOpenKey(){return slice+"|"+group()}
let treeOpenAllShown=false;
function treeOpenAllShownSet(v){return treeOpenAllShown=v}
// Закрытый домен хранится как «!id»: домен, которого при сохранении ещё не было, откроется, как положено новому.
let treeOpenCur=null;
function treeOpenSave(){if(!treeOpenAllShown)treeOpenBy.set(treeOpenCur||treeOpenKey(),[...[...open].filter(treeOpenOwn),...domains.filter(d=>!open.has(d.id)).map(d=>"!"+d.id)])}
// Срез меняют и переход, и шаг истории: раскрытие прежнего среза остаётся за ним.
function treeOpenFollow(){if(treeOpenCur&&treeOpenCur!==treeOpenKey()){treeOpenSave();treeOpenRestore()}}
function treeOpenLoad(){
  try{Object.entries(JSON.parse(localStorage.getItem(TREE_OPEN_LS)||"{}")).forEach(([k,v])=>{if(Array.isArray(v))treeOpenBy.set(k,v)})}catch(e){}
}
let treeOpenT=0;
function treeOpenStore(){
  clearTimeout(treeOpenT);
  treeOpenT=setTimeout(()=>{
    if(app!=="hw")return;
    // Срез сменили в обход treeOpenFollow: то, что сейчас открыто, относится уже к новому срезу
    treeOpenCur=treeOpenKey();
    treeOpenSave();
    try{localStorage.setItem(TREE_OPEN_LS,JSON.stringify(Object.fromEntries(treeOpenBy)))}catch(e){}
  },400);
}
// Раскрыт по умолчанию — домен открытого объекта (любого: домен, сервер, папка, камера, хранилище; без него — первый)
// и каждый небольшой домен. Большой домен
// (итог домена и серверы — больше TREE_DOMAIN_BIG) свёрнут: на xl 4 домена по 500 серверов давали дерево вдвое
// длиннее, а оператор работает в одном. Раскрытое руками хранится, как раньше (treeOpenSave)
const TREE_DOMAIN_BIG=2000;
function treeDomainBig(d){return(d.summary?.total||0)+(d.servers||[]).length>TREE_DOMAIN_BIG}
function treeOpenDefault(){
  [...open].filter(treeOpenOwn).forEach(id=>open.delete(id));
  const own=(sel&&domainById(nodeDomainId(find(sel)?.n)))||domains[0];
  domains.forEach(d=>{if(d===own||!treeDomainBig(d))open.add(d.id)});
}
function treeOpenRestore(){
  treeOpenAllShown=false;
  treeOpenCur=treeOpenKey();
  const saved=treeOpenBy.get(treeOpenCur);
  treeOpenDefault();
  if(saved)saved.forEach(id=>{if(String(id)[0]==="!")open.delete(String(id).slice(1));else open.add(id)});
  if(sel)expandTo(sel,selCtx);
}
function treeCollapseAll(){
  treeOpenAllShown=false;
  treeOpenDefault();
  renderTree();
  const el=document.getElementById("tree");if(el)el.scrollTop=0;
}
// «Показать в дереве»: открытый объект бывает не виден — ветку свернули или дерево прокрутили.
// Кнопка раскрывает путь к объекту, прокручивает дерево к его строке и моргает строкой (правило «Моргание при переходе»).
function treeReveal(){
  if(!sel||!find(sel))return;
  expandTo(sel,selCtx);
  renderTree();
  revealSel();
  setTimeout(()=>{
    renderTreeFlush();
    const row=treeRowOf(sel);if(!row)return;
    row.scrollIntoView({block:"center"});
    accFlash(()=>{const r=treeRowOf(sel);return r?[r]:null},true);
    flashKeepFor(["#tree .n.on"]);
  },40);
}
// «Развернуть всё» и «Развернуть всё внутри» убраны: в большой конфигурации (сотни тысяч устройств) они читали
// ветку за веткой тысячи раз, а 3000 строк никто не читает. Объект находят поиском и «Все статусы», ветку раскрывают
// по одному уровню; «*» раскрывает соседей строки (WAI-ARIA)
// Строки внутри строки: идут за ней, пока уровень больше её уровня.
function treeRowsBelow(row){
  const out=[],lv=rowLevel(row);
  for(let x=row.nextElementSibling;x&&(!x.classList.contains("n")||rowLevel(x)>lv);x=x.nextElementSibling)if(x.classList.contains("n"))out.push(x);
  return out;
}
function treeRowOfId(id){return document.querySelector(`#tree .n[data-tid="${CSS.escape(id)}"]`)}
function treeCollapseBelow(id){
  closeTreeCtx();
  const r=treeRowOfId(id);if(!r)return;
  treeRowsBelow(r).forEach(x=>{if(x.dataset.tid)open.delete(x.dataset.tid)});
  renderTree();
}
// «*» — раскрыть соседей открытой строки, как в шаблоне Tree View из WAI-ARIA.
function treeExpandSiblings(){
  const rows=[...document.querySelectorAll("#tree .n")],cur=document.querySelector("#tree .n.on");if(!cur)return;
  const lv=rowLevel(cur),i=rows.indexOf(cur);
  let a=i;while(a>0&&rowLevel(rows[a-1])>=lv)a--;
  let b=i;while(b<rows.length-1&&rowLevel(rows[b+1])>=lv)b++;
  rows.slice(a,b+1).forEach(r=>{if(rowLevel(r)===lv&&r.dataset.tid)open.add(r.dataset.tid)});
  renderTree();
}
function toggleFolders(){setGroup(group()==="folder"?sliceGroups().find(g=>g!=="folder"):"folder")}
function setSlice(v){
  // Неизвестный срез молча оставлял дерево в полусостоянии: чипов пять, активен
  // ни один. Такой вызов приходит только из старой ссылки — игнорируем.
  v=normSlice(v);
  if(!SLICE_GROUPS[v]||slice===v||!sliceShown(v))return;
  treeOpenSave();
  // Вкладку, которую задал прежний срез («Архив» в «Хранилищах», «Детекторы» в «Детекторах»), а не человек, не переносим
  const prevSel=sel,prevN=find(sel)?.n,tabForced=!!prevN&&(tab===archSliceTab(prevN)||(slice==="det"&&handCam(prevN)&&tab==="det"));
  sliceSet(v);syncViews();
  // При смене среза сохраняем запрос, поля поиска и статус. Типы у каждого среза свои — их снимаем.
  typeFilts.clear();filtPopSet(false);closeDomainPop();typesExpandedSet(false);
  treeMatchCache.clear();searchMatchCache.clear();
  // Срезы показывают одни и те же объекты, поэтому выборка переживает смену среза.
  // Вне режима выбора в treeSel лежит только открытый объект: он отметкой не считается.
  if(!selMode){treeSel.clear();treeAnchorSet(null)}
  archTbl.kind="all";open.delete(AS_NOREC);
  keepSelectionInSlice();
  treeOpenRestore();
  // Прежний поиск относится к прежнему срезу: шапка не должна нарисоваться с его счётом
  filtSync();
  if(v==="det")detEnter();
  // Тот же объект — та же вкладка; другой объект — по памяти вкладок
  {const n=find(sel)?.n;tabSet(archSliceTab(n)||(n&&sel===prevSel&&!tabForced&&tabsFor(n).some(([k])=>k===tab)?tab:tabOpen(n)))}
  aside();gear();
}
function setGroup(g){
  if(!sliceGroups().includes(g)||group()===g)return;
  treeOpenSave();
  setGroupAll(g);
  // В другой группировке прежних строк нет — отметки встают на основные вхождения
  selWhere.forEach((_,k)=>selWhere.set(k,null));
  treeMatchCache.clear();searchMatchCache.clear();
  keepSelectionInSlice();
  treeOpenRestore();
  aside();gear();
}
// Выбранный объект переживает смену осей, пока он в них существует.
function keepSelectionInSlice(){
  const f=find(sel);
  if(slice==="arch"){archKeepSel(f);return}
  // Своя раскладка: открытый объект остаётся открытым, даже если его строки в ней нет
  if(isLaySlice()){if(!f)selSet(domains[0]?.id||sel);return}
  const KEEP=["domain","unalloc","server","folder","archive","vol","norec","nofolder","gpu","found","founddev","det"];
  if(f&&(typeIn(f.n,KEEP)||selfInView(f.n)))return;
  const hit=firstMatching();
  if(hit)selSet(hit.id);else selSet(domains[0]?.id||sel);
}
function setSrvView(v){setSlice(v==="sys"?"srv":"cam")}
function goTab(tabId){
  const n=find(sel)?.n;
  if(slice==="arch"&&n&&!tabsFor(n).some(([id])=>id===tabId))setSlice("all");
  tabSet(tabId);gear();
}
function pick(id,opts){
  if(treeRenameId&&treeRenameId!==id){
    const el=document.querySelector(".nm-inp");
    if(el)commitTreeRename(treeRenameId,el.value);
  }
  const fromLink=hwFromLink();
  // Другой объект — захват кнопки пульта кончается: слушатель клавиш снят, при возврате захвата нет
  if(kbS.cap&&id!==kbS.uid){kbS.cap=null;kbS.hit=null;kbCapOff()}
  closeTreeCtx();
  periphWaitReset(id);
  if(dz&&!dz.ids.includes(id)){
    dzSet(null);
  }
  const f=find(id);
  if(!f){if(typeof id==="string"&&!id.includes(":"))hwEnsure([id]).then(()=>{if(find(id))pick(id,opts)}).catch(()=>{});return}
  // Поддетектор — не отдельная карточка: ссылка на него открывает окно его детектора на этом поддетекторе
  if(isSubdetKind(nodeKind(f.n))&&handOf(f.p,"det")){dwSubPick(f.p.id,id,hwFromLink());return}
  // Ушли с объекта с неприменёнными правками — спрашиваем, а не теряем молча.
  // Блоки драйвера и «Параметры потоков» с несохранённой правкой — тоже вопрос (их правка не в черновике карточки)
  // Вопрос и сброс идут вместе: выбор нескольких объектов (range, additive) камеру не закрывает — ни вопроса, ни сброса.
  // force (подтвердили черновик карточки) этот вопрос не пропускает: о блоках драйвера и потоках спрашивает только он
  const csGo=sel&&sel!==id&&!opts?.range&&!opts?.additive;
  if(csGo&&!opts?.csOk&&csDirtyList(sel).length){csLeaveAsk(sel,()=>pick(id,{...(opts||{}),csOk:true}));return}
  if(!opts?.force&&cardLeaveNeedsAsk(id)){cardLeaveAsk(()=>pick(id,{...(opts||{}),force:true}));return}
  if(cardDraft&&cardDraft.id!==id&&!opts?.range&&!opts?.additive)draftPark();
  if(csGo)csLeave(sel);
  // Открытый объект — в дереве и после поиска, который его принёс (метки _q, _qi)
  treeKeepQ(id);
  const range=!!opts?.range,additive=!!opts?.additive,multi=range||additive;
  const ctx=normalizeTreeCtx(opts?.ctx);
  if(range&&canMultiPick(f.n)){
    const ids=visibleMultiIds();
    if(!treeAnchor||!ids.includes(treeAnchor))treeAnchorSet(ids.includes(sel)?sel:id);
    applyShiftRange(id,ctx);
  }else if(additive&&canMultiPick(f.n)){
    const ids=visibleMultiIds();
    // Открытый домен или сервер — место, а не первый объект выборки.
    let fresh=false;
    if(treeSel.size===1&&!treeSel.has(id)){const o=find([...treeSel][0])?.n;if(o&&bulkSolo(o)&&!bulkSolo(f.n)){treeSel.clear();fresh=true}}
    if(!fresh&&!treeSel.size&&ids.includes(sel)&&!bulkSolo(find(sel)?.n||{}))treeSel.add(sel,selCtx);
    if(selShownAt(id,ctx)&&treeSel.size>1)treeSel.delete(id);
    else treeSel.add(id,ctx);
    treeAnchorSet(id);
  }else if(selMode&&treeSel.size>1)bulkPeekSet(true);
  else resetTreeSel(id,ctx);
  selCtxSet(ctx);
  if(selCtx&&selCtx.startsWith("f:"))selFolderSet(selCtx.slice(2));
  if(handOf(f.n,"folder"))selFolderSet(id);
  else{const own=foldersOfDevice(path(id)[0].id);if(own.length&&!own.some(x=>x.id===selFolder))selFolderSet(own[0].id)}
  const flTab=flDomainTab(f.n);pushRecent(id);selSet(id);detHostRowSet(null);tabSet(opts?.tab||archCtxTab(f.n,selCtx)||archSliceTab(f.n)||flTab||(slice==="det"&&handCam(f.n)?"det":tabKeep(f.n)));setD(false);editKeepDrafts();expandTo(id,selCtx);archSliceOpen(f.n);if(opts?.archKind)archTbl.kind=opts.archKind;
  if(multi&&canMultiPick(f.n)){
    bulkPeekSet(false);
    // Ctrl/Shift-выбор включает режим галочек: выборка должна быть видна.
    if(treeSel.size>1)selModeSet(true);
    renderTree();
    gear();return
  }
  if(fromLink)hwFlashLanding();
  // Место строки ищется до перерисовки: дерево перехода рисуется один раз (revealPlan)
  const done=revealPlan();
  paint();revealSel(done);
}
// Переход по ссылке из карточки, пути, списка, поиска или тоста — как в
// «Правах»: место, куда пришли, моргает — заголовок, вкладка и строка дерева.
// Клик в самом дереве не моргает: там и так видно, куда щёлкнул.
let hwJumpFlash=false;
function hwJumpFlashSet(v){return hwJumpFlash=v}
function hwFromLink(){
  if(app!=="hw")return false;
  if(hwJumpFlash)return true;
  const ev=window.event;if(!ev||ev.type!=="click"||!ev.target?.closest)return false;
  const t=ev.target;
  if(t.closest("#tree,.tabs,.rail,#selBar"))return false;
  return!!t.closest("#main,#favWrap,.ttu,.cbox,#tctx");
}
// Места ищутся в миг выставления вспышки (accFlash зовёт find через 30 мс): перерисовка дерева между поиском и
// вспышкой заменила бы строку, и вспышка ушла бы на отсоединённую
const HW_FLASH_AT=[".hd h1",".hd .hd-cr .cr-cur",".hd .tabs .tab.on","#tree .n.on"];
function hwFlashLanding(){
  setTimeout(()=>{
    renderTreeFlush();
    document.querySelector("#tree .n.on")?.scrollIntoView({block:"nearest"});
    if(HW_FLASH_AT.some(q=>document.querySelector(q))){accFlash(()=>HW_FLASH_AT.map(q=>document.querySelector(q)).filter(Boolean),true);flashKeepFor(HW_FLASH_AT)}
  },40);
}
function fld(l,v,tp="text"){v=cardFldOrig(l,v);const d=cardFldVal(l,v);return `<div><label>${i18n(l)}</label><input type="${tp}" value="${escHtml(d??"")}" data-df="${escHtml(l)}" data-orig="${escHtml(v??"")}" ${onEv("input",["cardFld",onEv.el])}></div>`}
function fldRo(l,v){return `<div><label>${i18n(l)}</label><input type="text" value="${escHtml(v??"")}" readonly disabled></div>`}
function sl(l,a,cur){cur=cardFldOrig(l,cur);const d=cardFldVal(l,cur);return `<div><label>${i18n(l)}</label><select data-df="${escHtml(l)}" data-orig="${escHtml(cur??"")}" ${onEv("change",["cardFld",onEv.el])}>${a.map(x=>`<option value="${escHtml(x)}" ${x===d?"selected":""}>${escHtml(i18n(x))}</option>`).join("")}</select></div>`}
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({favSelected,filtHint,filtMore,filtStep,goFav,goTab,pick,pickDomain,pickStatus,removeFav,setGroup,setSlice,
  setSrvView,toggleDomainPop,toggleFav,toggleFolders,treeCollapseAll,treeCollapseBelow,
  treeMore:function(...a){return treeMore.apply(this,a)},treeReveal});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,domainFilter,domainFilterSet,domainPop,domainPopSet,filtPop,filtPopSet,group,GROUP_HINT,groupBy,i18n,IC,
  ic,isLaySlice,layNode,layNodes,layoutBase,locName,lu,normSlice,onEv,onListen,onReg,open,rule,ruleTab,
  SEARCH_FIELDS_BASE,searchFields,searchMatchCache,sel,selFolder,selFolderSet,selSet,selWhere,setGroupAll,slice,
  SLICE_GROUPS,SLICE_SW,sliceGroups,sliceLabel,sliceLayoutOf,sliceSet,slicesFor,sliceShown,SRV_SVC_TYPES,STAR_OFF,
  STAR_ON,STATUS_FILTERS,statusFilts,strictIdSearch,syncViews,tab,tabSet,TF_ACFA,TF_CAM,TF_SVC,TREE_LAYOUTS,
  treeAnchor,treeAnchorSet,treeMatchCache,treeQ,treeRenameField,treeRenameId,treeSel,tview,TW_OPEN,TW_SHUT,
  TYPE_FILTERS,typeFilts,typePending,typesExpandedSet} from "./boot.js";
import {API,can,domains,handCam,handOf,handScreen,hwVer,IDX_GUARD,INFRA_SCREENS,isSchemaKind,KINDS,kindsOfScreen,LIM,
  nodeKind,rowTrim,searchFieldApi,servers,SVC_TYPES,textOf,treeUnit,typeIn,unitRec,unitsAll,
  unitsByIds} from "./data-kinds.js";
import {archAdd,folderAdd,hwAddFound,hwAddQSet,hwAddRow,hwDone,hwEnsure,hwTotal,problemText,treeKeepQ,
  volAdd} from "./schema-forms.js";
import {secOf} from "./section-pages.js";
import {bridgeWatchIds,suiSync} from "./subsystem-pages.js";
import {arch,archById,archOwner,folderById,foldersOfDevice,matchesDomain,nodeDomainId} from "./system-model.js";
import {find,idxGuardFlush,ipsrvCameraVideoChannel,ipsrvOwnerNode,path,remakeAcfa,serverById,walkAll,
  withFind} from "./automation-server.js";
import {cardDraft,cardFldOrig,cardFldVal,cardLeaveAsk,cardLeaveNeedsAsk,domainById,draftPark,
  editKeepDrafts} from "./drafts.js";
import {DEV_ERR,devErr,deviceStatusDotKind,matchesStatus,matchesType,pushRecent,ruleTmpTitle,
  statusIs} from "./net-poll.js";
import {applyFiltersFromState,aside,autoExpand,closeDomainPop,closeFiltPop,closeTreeCtx,countFiltered,escHtml,
  fieldText,filtChromePaint,filtHitCount,filtHitIds,firstMatching,fitCrumbs,goApp,hasActiveFilters,matchesSearch,qval,
  renderDomainMenu,setD,toast,updateFiltChrome,walkSliceObjects} from "./nav-toasts.js";
import {applyShiftRange,archCtxTab,canMultiPick,detHostMark,detHostRow,detHostRowSet,normalizeTreeCtx,resetTreeSel,
  rowOn,selCtx,selCtxSet,selShownAt,treeCntHtml,treeNameCell,treeRowIcon,treeRowMeta,treeRowPick,
  visibleMultiIds} from "./tree-rows.js";
import {expandTo,revealPlan,revealSel,rowLevel,treeRowOf,treeRowsEls} from "./tree-nav.js";
import {canTreeCtx,commitTreeRename,treeCtxAttr,treeRenameDraft} from "./tree-menu.js";
import {setMainFull} from "./export-template.js";
import {archDomDoneSet,archDomRead,archSliceOpen,archUnlinkedAsked,AS_NOREC,detSliceHit,hasSliceContext,inSlice,
  layFindSync,layFs,selfInView,sliceParentCount,treeDev,treeHw,treeOpts,treeServers} from "./tree-slices.js";
import {archKeepSel,archSliceTab,archTbl,archTblTried} from "./arch-table.js";
import {learnSel,treeLearn} from "./learn.js";
import {gear,tabKeep,tabOpen,tabsFor} from "./card-tabs.js";
import {plural} from "./pager.js";
import {csDirtyList,csGo,csLeave,csLeaveAsk} from "./devices.js";
import {flCntDrop,flDomainTab} from "./folders.js";
import {detAll,detEnter,detLoad,detLoadState,dwSubPick,isSubdetKind} from "./detectors.js";
import {dz,dzSet} from "./detector-wizard.js";
import {expSel,liveSync,lv,periphWaitReset,treeExp} from "./video.js";
import {ruleIdxDrop,treeRules} from "./rules.js";
import {accFlash,accGroupRow,accMemSel,accMenuClose,accSel,accSelMeSet,accSelSet,accTab,accTipClose,accUserSel,
  flashKeepFor,flashReapply,treeRoles} from "./access-roles.js";
import {accGSel} from "./access-groups.js";
import {kbCapOff,kbS} from "./system-pages.js";
import {treeLog} from "./journal.js";
import {paint} from "./paint.js";
import {bulkActive,bulkPeek,bulkPeekSet,bulkSelKey,decorateTreeSel,navRecord,renderSelBar,selMode,selModeSet,
  tsFixInd} from "./shell.js";
import {bulkScopeFlip,bulkScopeSnap,bulkSolo} from "./bulk-ops.js";
import {asst,asstRender} from "./assistant.js";
import {opKey} from "./queue.js";
export {acfaKinds,apiStream,apiStreamSet,archEnsure,asideSeen,asstFilterQuery,asstPick,asstPickClear,asstPickCount,
  asstPickDrop,asstPickLabel,asstPickLoaded,asstPickSet,asstPickShown,canFav,curStatus,domainCount,domainLabel,
  FAV_MAX,FAV_NODE,favAdd,favAddr,favIndex,favPanelHtml,favRowHtml,favs,FAVS_KEY,favSeen,favSelected,favStarHtml,
  FILT_PAGE,filtChromeSoon,filtDoneAll,filtGo,filtHint,filtHintHtml,filtHintPaint,filtKeyNow,filtMore,filtOn,
  filtPaint,filtPaintNow,filtParams,filtPaths,filtSeen,filtSliceKinds,filtStep,filtStepOn,filtStepPending,filtSync,
  filtWave,FLASH_MS,flashKeep,flashKeepSet,fld,fldRo,focusSelector,folderEnsure,fs,goFav,goTab,groupCntHtml,hitAt,
  hitKey,hitList,hitStep,HW_FLASH_AT,hwFlashLanding,hwFromLink,hwJumpFlash,hwJumpFlashSet,isFav,keepSelectionInSlice,
  loadFavs,mainKey,mainSeen,modalOpen,paintBusy,paintBusySet,paintInto,paintMain,panelHeadHtml,panelHeadHtmlRun,pick,
  PICK_SLICES,pickDomain,pickStatus,pickWave,removeFav,renderFavs,renderTree,renderTreeFlush,renderTreeSoon,
  restoreView,revealAt,revealAtSet,rowActionsHtml,saveFavs,selfOrDet,setGroup,setSlice,setSrvView,sl,SLICE_READ_MAX,
  sliceAllRead,sliceCntAttr,sliceCntPaint,sliceCntsPaint,sliceCount,sliceCountInfo,sliceCountMemo,sliceCounts,
  sliceCountsAll,sliceDomOnly,sliceEstimate,sliceFoundAll,sliceNum,sliceRead,sliceReadDone,sliceReadKey,sliceReads,
  sliceSrvCount,sliceUnread,statusCount,statusLabel,streamClient,streamClientSet,SVCS_SRV_BATCH,svcsRead,
  syncDomainChrome,taskYield,toggleDomainPop,toggleFav,toggleFolders,TREE_DOMAIN_BIG,TREE_IC,TREE_OPEN_LS,TREE_ROW,
  TREE_SKEL_DELAY,TREE_SKEL_MIN,TREE_SKEL_SHINE,TREE_SOON_LATE_MS,treeActs,treeActsAt,treeActsBack,treeActsBind,
  treeActsOff,treeActsPtr,treeAdd,treeBr,treeChanged,treeCollapseAll,treeCollapseBelow,treeCount,treeDomainBig,
  treeExpandSiblings,treeFlashAnim,treeFlashCarry,treeFlashKeep,treeFlat,treeFocusBack,treeFocusKeep,treeHtmlHas,
  treeHtmlKeep,treeHtmlNow,treeHtmlReady,treeHtmlReadyCheck,treeLayout,treeLoad,treeLoadSet,treeMarkOnly,
  treeMenuBtnHtml,treeMore,treeMoreRow,treeMoreSet,treeNeed,treeNodesKind,treeOpenable,treeOpenAllShown,
  treeOpenAllShownSet,treeOpenBy,treeOpenCur,treeOpenDefault,treeOpenFollow,treeOpenKey,treeOpenLoad,treeOpenOwn,
  treeOpenRestore,treeOpenSave,treeOpenStore,treeOpenT,treePaint,treeRead,treeReadyKey,treeRenaming,treeReset,
  treeReveal,treeRowBare,treeRowCls,treeRowKey,treeRowOfId,treeRowsBelow,treeRowTip,treeSeen,treeSkelAt,treeSkelHold,
  treeSkelHtml,treeSkelPaint,treeSoonArm,treeSoonAsk,treeSoonClear,treeSoonDisarm,treeSoonPending,treeSoonQ,
  treeSoonRun,treeTail,treeUnread,treeVirtual,userScrollAt,userScrollMark,VIEW_SCROLLERS,viewState,volsDone,
  volsEnsure,watchIds,watchLast,watchLastSet,watchMissed,watchMissedSet,watchOpened,watchQ,watchReopen,watchSoon,
  withSliceCounts};
