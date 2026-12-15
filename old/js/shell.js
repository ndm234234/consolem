// ── История переходов ─────────────────────────────────────────────────────
// Каждая страница главной области — шаг: раздел, объект, роль, пользователь,
// группа. Вкладки внутри страницы шагом не считаются, но запоминаются, чтобы
// «назад» вернул туда, где человек был, а не на первую вкладку.
// Кнопки ‹ › в шапке ходят по шагам, правая кнопка на них показывает список
// недавних мест, Alt+←/→ и браузерные «назад/вперёд» делают то же через
// history: адрес не меняется, глубокие ссылки #node=… остаются как были.
const NAV_MAX=100;
let navHist=[],navPos=-1,navLock=false;
// Переход по ссылке — всегда шаг, даже если страница та же, а сменилась только
// вкладка или место в ней: «назад» вернёт туда, где нажали, с той же прокруткой.
// Один клик — один шаг: ссылка из «Оборудования» сначала открывает раздел,
// потом страницу, а в истории остаётся только страница.
var navForce=false,navLastEv=null;
function navMark(){
  const cur=navHist[navPos];
  if(cur){const sc=document.querySelector("#main .sc");cur.loc.sc=sc?sc.scrollTop:null;cur.loc.foc={...accFoc}}
  navForce=true;
}
// Карточка выборки — тоже шаг: «Назад» из открытого объекта ведёт к ней.
// Галочки внутри шага не плодят шагов: ключ — «выборка», а состав
// запоминается, чтобы вернуть его, если с тех пор выборку сняли.
function navLoc(){
  const bulk=app==="hw"&&bulkActive()&&!bulkPeek;
  return{app,sel,tab,slice,selFolder,detSel,sview,tview,rule,ruleTab,sys,logFilt,accSel,accTab,domainFilter,bulk,expSel,learnSel,
    bsel:bulk?[...treeSel].map(id=>[id,selWhere.get(id)??null]):null};
}
function navKey(loc){const{tab,ruleTab,accTab,bsel,sel,...rest}=loc;return JSON.stringify({...rest,sel:loc.bulk?"":sel})}
function navTitle(){
  const sec=appLabel(app);
  let t="";
  if(app==="hw"&&bulkActive()&&!bulkPeek)t=`${i18n("Выборка")} (${bulkSelNodes().length})`;
  else if(app==="hw"){const n=find(sel)?.n;t=n?locName(n):""}
  else if(app==="rules")t=rules.find(r=>r.id===rule)?.name||i18n({overview:"Обзор",modes:"Режимы",schdays:"Особые дни"}[rule]||(rule.startsWith("sch:")?`${i18n("Расписания")} › ${schName(rule.slice(4))}`:""));
  else if(app==="sys")t=sysOpts.find(o=>o.id===sys)?.n||"";
  else if(app==="log")t=logCats.find(c=>c.id===logFilt)?.n||"";
  else if(app==="learn")t=learnTitle(learnSel);
  else if(app==="exp")t=expSel==="new"?i18n("Новая выгрузка"):expRowOf(expSel)?expJobTitle(expRowOf(expSel)):"";
  else if(app==="acc"){
    if(accSel.startsWith("role:"))t=`${i18n("Роль")} «${accRoleName(accSel.slice(5))}»`;
    else if(accSel.startsWith("user:"))t=accUsers().find(u=>u.id===accSel.slice(5))?.login||"";
    else if(accSel.startsWith("grp:"))t=accGroupName(accSel.slice(4));
    else if(accSel.startsWith("ug:"))t=`${i18n("Группа пользователей")} «${accUGName(accSel.slice(3))}»`;
    else if(accSel.startsWith("cat:"))t=`${i18n("Каталог")} ${accCat(accSel.slice(4))?.n||""}`;
    else t=i18n({roles:"Роли",users:"Пользователи",ugroups:"Группы пользователей",groups:"Папки устройств",cats:"Каталоги",keys:"Ключи доступа",check:"Проверка",compare:"Сравнение ролей"}[accSel]||"");
  }
  return t?`${sec} › ${t}`:sec;
}
function navRecord(){
  if(navLock)return;
  const loc=navLoc(),key=navKey(loc),cur=navHist[navPos],ev=window.event||null,force=navForce;navForce=false;
  if(cur&&cur.key===key&&!force){cur.loc={...loc,sc:cur.loc.sc,foc:cur.loc.foc};cur.title=navTitle();navSync();return}
  if(cur&&ev&&ev===navLastEv&&navPos>0){navHist[navPos]={key,loc,title:navTitle()};navSync();return}
  navLastEv=ev;
  navHist.splice(navPos+1);
  navHist.push({key,loc,title:navTitle()});
  if(navHist.length>NAV_MAX)navHist.shift();
  navPos=navHist.length-1;
  try{(navPos?history.pushState:history.replaceState).call(history,{nav:navPos},"",location.href)}catch(e){}
  navSync();
}
function navApply(loc){
  navLock=true;
  try{
    appSet(loc.app);selSet(loc.sel);tabSet(loc.tab);sliceSet(loc.slice);selFolderSet(loc.selFolder);detSelSet(loc.detSel);
    ruleSet(loc.rule);ruleTabSet(loc.ruleTab||"cfg");sysSet(loc.sys);logFiltSet(loc.logFilt);learnSelSet(loc.learnSel||"home");expSelSet(loc.expSel||"new");accSelSet(loc.accSel);accTabSet(loc.accTab);domainFilterSet(loc.domainFilter||"");domainPopSet(false);
    syncViews();treeOpenFollow();sviewSet(loc.sview);tviewSet(loc.tview);   // syncViews ставит виды по срезу, шаг их уточняет
    // Шаг «выборка» возвращает её состав; шаг объекта при живой выборке
    // открывает объект поверх неё — выборка остаётся.
    if(app==="hw"&&loc.bulk&&loc.bsel){
      const ok=loc.bsel.filter(([id])=>find(id));
      if(ok.length>1){treeSel.clear();ok.forEach(([id,c])=>treeSel.add(id,c));selMode=true}
      bulkPeek=false;
    }else if(app==="hw"&&selMode&&treeSel.size>1)bulkPeek=true;
    if(app==="hw"&&find(sel))expandTo(sel);
    closeUserMenu();closeTreeCtx();accMenuClose();accTipClose();
    accUserSel.clear();accMemSel.clear();accSelMeSet(false);accDrawerClose("accBulk");accDrawerClose("accAdd");
    if(loc.foc)accFocSet({...loc.foc});
    paint();
    if(loc.sc!=null)requestAnimationFrame(()=>{const sc=document.querySelector("#main .sc");if(sc)sc.scrollTop=loc.sc});
  }finally{navLock=false}
}
function navJump(pos){
  if(pos<0||pos>=navHist.length||pos===navPos)return;
  // Шаг уводит с правила, у которого есть неприменённые правки, — сначала вопрос.
  // «Остаться» возвращает указатель браузера на место: popstate с прежним шагом ничего не делает.
  const to=navHist[pos].loc;
  // Черновик правила может ждать и в другом разделе (ruleGuard, leave): шаг к другому правилу спрашивает откуда угодно
  if(ruleDraft&&(app==="rules"||to.app==="rules")&&(to.app!=="rules"||to.rule!==ruleDraft.id)){
    const back=navPos-pos;
    if(ruleGuard(()=>navJump(pos),()=>{try{history.go(back)}catch(e){}},to.app!=="rules"||ruleSpecial(to.rule)))return;
  }
  navPos=pos;navApply(navHist[pos].loc);navSync();
}
// Кнопки и клавиши идут через history, чтобы указатель браузера и наш не
// расходились; popstate доводит переход до конца.
function navStep(d){
  const pos=navPos+d;
  if(pos<0||pos>=navHist.length)return;
  try{history.go(d)}catch(e){navJump(pos)}
}
onListen(import.meta.url,window,"popstate",e=>{
  const pos=e.state&&typeof e.state.nav==="number"?e.state.nav:null;
  if(pos!==null)navJump(Math.max(0,Math.min(navHist.length-1,pos)));
});
function navSync(){
  const b=document.getElementById("navBack"),f=document.getElementById("navFwd");
  if(!b||!f)return;
  const prev=navHist[navPos-1],next=navHist[navPos+1];
  b.disabled=!prev;f.disabled=!next;
  b.dataset.tip=prev?`${i18n("Назад")}: ${prev.title}`:i18n("Назад");
  f.dataset.tip=next?`${i18n("Вперёд")}: ${next.title}`:i18n("Вперёд");
}
function navMenu(e){
  if(rcNative(e))return;
  e.preventDefault();
  if(navHist.length<2)return;
  const items=navHist.map((h,i)=>({h,i})).reverse().slice(0,15);
  accMenuOpen(e.currentTarget,`<div class="acc-mi-h">${i18n("Недавние места")}</div>`+items.map(({h,i})=>
    `<button type="button" class="mi ${i===navPos?"cur on":""}" ${i===navPos?"disabled":""} ${onEv("click",["accMenuClose"],["navStep",i-navPos])}>${escHtml(h.title)}</button>`).join(""));
  document.getElementById("accMenu")?.classList.add("nav-menu");
}
// ── Правый клик: одна система на весь макет ──
// Меню браузера внутри макета нет. Правый клик показывает только действия того, по чему щёлкнули:
//   1. поле ввода — Вырезать, Копировать, Вставить, Выделить всё;
//   2. выделенный текст — Копировать;
//   3. окно поверх макета — ничего больше;
//   4. строка или ссылка на объект — меню этого объекта; карточка на экране не меняется;
//   5. кнопка, вкладка, галочка — ничего: их действие и так на виду;
//   6. пустое место дерева и карточки — действия этого места.
// Shift + правый клик — меню браузера, для разработчиков (в Firefox браузер делает так сам).
let rcMarked=null,rcBack=null,rcFieldEl=null,rcFieldRange=null,rcSelBefore="",rcCopyText="";
function rcNative(e){return e.type==="contextmenu"&&e.shiftKey}
function rcByKey(e){return e.type==="contextmenu"&&e.button!==2}
function rcPoint(e,el){
  if(!rcByKey(e))return{x:e.clientX,y:e.clientY};
  const r=(el||document.activeElement||document.body).getBoundingClientRect();
  return{x:r.left+12,y:r.bottom};
}
function rcMark(el){rcMarked?.classList.remove("rc-target");rcMarked=el||null;rcMarked?.classList.add("rc-target")}
function rcCloseMark(m){
  rcMark(null);
  if(m&&rcBack&&m.contains(document.activeElement)&&rcBack.isConnected)rcBack.focus();
  rcBack=null;
}
function rcPlace(menu,xy){
  menu.style.left="0px";menu.style.top="0px";
  const mw=menu.offsetWidth,mh=menu.offsetHeight,pad=8;
  let left=xy.x,top=xy.y;
  if(left+mw>innerWidth-pad)left=Math.max(pad,innerWidth-mw-pad);
  if(top+mh>innerHeight-pad)top=Math.max(pad,xy.y-mh);
  if(top+mh>innerHeight-pad)top=Math.max(pad,innerHeight-mh-pad);
  menu.style.left=left+"px";menu.style.top=top+"px";
}
function rcShow(html,xy){
  const menu=document.getElementById("tctx");if(!menu||!html)return;
  const back=document.activeElement;
  menu.innerHTML=html;menu.classList.add("open");rcPlace(menu,xy);
  rcBack=back&&back!==document.body?back:null;
}
function rcOpenMenuEl(){const m=document.getElementById("tctx");return m?.classList.contains("open")?m:document.getElementById("accMenu")}
function rcFocusFirst(){rcOpenMenuEl()?.querySelector("button:not(:disabled)")?.focus()}
function rcMenuDown(e){if(!e.target.closest("input,textarea,select"))e.preventDefault()}
// Действие, которому нужен объект на экране: сначала открыть его, спросив о неприменённых правках.
function ctxThen(id,fn,...args){
  closeTreeCtx();
  const run=()=>onFn(fn)(...args);
  if(sel===id&&!(treeSel.size>1&&!treeSel.has(id)))return run();
  // Несохранённые блоки драйвера и потоки камеры — свой вопрос; после него — вопрос о черновике карточки, затем действие
  const draftThen=()=>{if(cardLeaveNeedsAsk(id)){cardLeaveAsk(()=>{pick(id,{force:true,csOk:true});if(sel===id)run()});return}pick(id,{csOk:true});if(sel===id)run()};
  if(sel&&sel!==id&&csDirtyList(sel).length){csLeaveAsk(sel,draftThen);return}
  if(cardLeaveNeedsAsk(id)){cardLeaveAsk(()=>{pick(id,{force:true});if(sel===id)run()});return}
  // pick может не открыть объект сразу: черновик зон спрашивает первым.
  pick(id);if(sel===id)run();
}
function rcOpenNode(id){closeTreeCtx();if(app==="hw")pick(id);else{openNode(id,{app:"hw"});hwFlashLanding()}}
function rcObject(id,xy,el){
  const f=find(id);if(!f)return false;
  if(app==="hw"&&canTreeCtx(f.n))openTreeCtx(f.n,xy);
  else rcShow([...(sel===id&&app==="hw"?[]:[tctxItem(i18n("Открыть"),["rcOpenNode",id],null,false,"tctx-default")]),tctxItem(i18n("Открыть в новой вкладке"),`ctxOpenNewTab('${id}')`,tctxNewTabIcon())].join(""),xy);
  rcMark(el);
  return true;
}
function rcFavGone(i,xy,el){
  rcShow(tctxItem(i18n("Убрать из избранного"),["rcFavDrop",i],tctxStarIcon()),xy);rcMark(el);
}
function rcFavDrop(i){closeTreeCtx();const f=favs[i];if(f)toggleFav(f.id,null)}
// Ссылка или строка: что за объект открывает её щелчок.
const RC_LINKS={pick:id=>({k:"node",id}),openNode:id=>({k:"node",id}),expCamGo:id=>({k:"node",id}),flClick:id=>({k:"node",id}),flOpen:id=>({k:"node",id}),jumpTo:id=>({k:"node",id}),detOpen:id=>({k:"node",id}),detFromCam:id=>({k:"node",id}),detKindPick:k=>({k:"detkind",kind:k}),archGroupPick:did=>({k:"archgroup",did}),
  goFav:i=>({k:"fav",i}),accGo:s=>({k:"acc",s}),ruleOpen:id=>({k:"rule",id})};
const RC_CONTROL="button,a,input,select,textarea,label,summary,[role=tab],[role=switch],[role=button]";
function rcLink(t){
  for(let el=t;el&&el!==document.body;el=el.parentElement){
    if(el.id==="main"||el.id==="tree"||el.id==="aside")return null;
    if(el.dataset?.pick)return{k:"node",id:el.dataset.pick,el};
    if(el.dataset?.detk)return{k:"detkind",kind:el.dataset.detk==="*"?null:el.dataset.detk,el};
    const raw=el.getAttribute("data-on-click");
    const calls=raw?JSON.parse(raw).filter(c=>c[0][0]!=="."):[];
    const call=calls.find(c=>RC_LINKS[c[0]]);
    if(call)return{...RC_LINKS[call[0]](...call.slice(1)),el};
    if(calls.length||el.matches(RC_CONTROL))return{k:"control"};
  }
  return null;
}
function rcAcc(s,xy,el){
  const back=document.activeElement;
  const[kind,id]=String(s).split(":");
  if(!id||!["role","user","ug"].includes(kind))return;
  const a={getBoundingClientRect:()=>({top:xy.y,bottom:xy.y-4,left:xy.x})};
  const openIt=accSel===s?"":`<button type="button" class="mi tctx-default" ${onEv("click",["accMenuClose"],["accGo",`${s}`])}>${i18n("Открыть")}</button><div class="acc-sep"></div>`;
  if(kind==="user"){if(!accUser(id))return;accUserMenu(a,id)}
  else if(kind==="ug"){if(!accUG(id))return;accUGMenu(a,id)}
  else{
    const r=accRole(id);if(!r)return;
    accMenuOpen(a,`<button type="button" class="mi" ${onEv("click",["accMenuClose"],["accCompareWith",`${id}`])}>${i18n("Сравнить роли")}</button>
      ${r.g.unr?"":`<div class="acc-sep"></div><button type="button" class="mi danger" ${onEv("click",["accMenuClose"],["accDeleteRole",`${id}`])}>${i18n("Удалить роль")}…</button>`}`);
  }
  const m=document.getElementById("accMenu");if(!m)return;
  m.setAttribute("role","menu");
  m.insertAdjacentHTML("afterbegin",openIt);
  rcPlace(m,xy);
  rcMark(el);
  rcBack=back&&back!==document.body?back:null;
}
function rcFieldKind(f){
  if(f.isContentEditable||f.tagName==="TEXTAREA")return true;
  return f.tagName==="INPUT"&&["text","search","password","email","url","tel","number",""].includes(f.getAttribute("type")||"");
}
function rcFieldMenu(f,xy){
  rcFieldEl=f;
  let has=false;
  try{rcFieldRange=[f.selectionStart,f.selectionEnd];has=f.selectionStart!=null&&f.selectionStart!==f.selectionEnd}catch(err){rcFieldRange=null}
  if(f.isContentEditable||rcFieldRange?.[0]==null){const t=String(getSelection());has=!!t}
  const ro=f.readOnly||f.disabled,pwd=f.type==="password",empty=!(f.isContentEditable?f.textContent:f.value);
  rcShow([
    tctxItem(i18n("Вырезать"),["rcFieldDo","cut"],null,!has||ro||pwd),
    tctxItem(i18n("Копировать"),["rcFieldDo","copy"],null,!has||pwd),
    tctxItem(i18n("Вставить"),["rcFieldDo","paste"],null,ro),
    tctxSep(),
    tctxItem(i18n("Выделить всё"),["rcFieldDo","selectAll"],null,empty||f.disabled)].join(""),xy);
}
function rcFieldDo(cmd){
  closeTreeCtx();
  const f=rcFieldEl;if(!f?.isConnected)return;
  f.focus();
  if(rcFieldRange?.[0]!=null)try{f.setSelectionRange(rcFieldRange[0],rcFieldRange[1])}catch(err){}
  if(cmd!=="paste"){document.execCommand(cmd);return}
  const denied=()=>toast(i18n("Браузер не разрешил прочитать буфер обмена. Нажать Ctrl+V"));
  if(!navigator.clipboard?.readText){denied();return}
  navigator.clipboard.readText().then(t=>{f.focus();document.execCommand("insertText",false,t)}).catch(denied);
}
function rcSelectedText(t,byKey){
  const sl=getSelection();if(!sl||sl.isCollapsed||!sl.rangeCount)return"";
  const text=String(sl).trim();
  if(!text||(!byKey&&text!==rcSelBefore)||!sl.getRangeAt(0).intersectsNode(t))return"";
  return text;
}
function rcCopy(){
  closeTreeCtx();
  const done=()=>toast(i18n("Скопировано")),fail=()=>{document.execCommand("copy")?done():toast(i18n("Консоль не скопировала текст. Нажать Ctrl+C"))};
  if(navigator.clipboard?.writeText)navigator.clipboard.writeText(rcCopyText).then(done).catch(fail);else fail();
}
// Пустое место левой панели: только то, что создаётся в этом месте.
function rcAsideEmpty(xy){
  if(app==="hw"){
    const d=domainFilter?domains.find(x=>x.id===domainFilter):domains.length===1?domains[0]:null,items=[];
    if(slice==="det"){rcShow(tctxItem(i18n("Добавить детекторы…"),["rcRun","detCreateOpen"],tctxPlusIcon()),xy);return}
    if(slice==="arch"){
      const host=d||scopedDomains()[0];
      if(host&&canCreateKind("archive"))rcShow(tctxItem(i18n("Создать хранилище…"),["rcRun","addArchive",host.id],tctxPlusIcon()),xy);
      return;
    }
    if(d){
      items.push(srvAddItem(d.id,["ctxThen",d.id,"openAddServers",d.id]));
      items.push(tctxItem(i18n("Создать папку"),["ctxThen",d.id,"addSubfolder",null,d.id],tctxPlusIcon()));
    }
    if((slice==="all"||slice==="srv")&&canCreateKind("domain"))items.push(tctxItem(i18n("Создать домен"),`closeTreeCtx();addDomain()`,tctxPlusIcon()));
    rcShow(items.join(""),xy);
  }else if(app==="rules")rcShow([tctxItem(i18n("Новое правило"),`closeTreeCtx();ruleNewOpen()`,tctxPlusIcon()),tctxItem(i18n("Проверить все правила"),`closeTreeCtx();ruleAuditOpen()`)].join(""),xy);
  else if(app==="acc")rcShow([tctxItem(i18n("Новая роль"),`closeTreeCtx();accWzOpen()`,tctxPlusIcon()),tctxItem(i18n("Новый пользователь"),`closeTreeCtx();accUserDlgOpen()`,tctxPlusIcon()),tctxItem(i18n("Новая группа"),`closeTreeCtx();accUgOpen()`,tctxPlusIcon())].join(""),xy);
}
// Пустое место карточки: меню объекта этой карточки — то же, что «Ещё».
function rcCardEmpty(e,xy){
  if(app==="hw"){const n=find(sel)?.n;if(n&&canTreeCtx(n)&&(!wizOpen()))openTreeCtx(n,xy)}
  else if(app==="rules"&&rule&&rules.some(x=>x.id===rule))ruleCtx(e,rule);
  else if(app==="acc")rcAcc(accSel,xy,null);
}
function rcOnContext(e){
  if(e.shiftKey||e.defaultPrevented)return;
  e.preventDefault();
  const byKey=rcByKey(e);
  let t=e.target?.nodeType===1?e.target:e.target?.parentElement;if(!t)return;
  if(t.closest("#tctx,#accMenu"))return;
  closeTreeCtx();accMenuClose();
  // Клавиша меню, когда фокуса нет: текущая строка дерева
  if(byKey&&(t===document.body||t===document.documentElement)){
    const row=document.querySelector("#tree .n.on");
    if(!row)return;
    t=row;
  }
  const xy=rcPoint(e,t);
  const field=t.closest("input,textarea,[contenteditable='true']");
  if(field){if(rcFieldKind(field))rcFieldMenu(field,xy);if(byKey)rcFocusFirst();return}
  const text=rcSelectedText(t,byKey);
  if(text){rcCopyText=text;rcShow(tctxItem(i18n("Копировать"),["rcCopy"]),xy);if(byKey)rcFocusFirst();return}
  if(wizOpen()||t.closest(".confirm,.jump,.mask,.ttu,#upop"))return;
  const subRow=t.closest("#tree [data-dwsub]");
  if(subRow){const[a,b]=subRow.dataset.dwsub.split("|");dwSubCtx(a,b,xy,subRow);if(byKey)rcFocusFirst();return}
  const link=rcLink(t);
  if(link?.k==="control")return;
  if(link?.k==="node")rcObject(link.id,xy,link.el);
  else if(link?.k==="detkind")rcDetKind(link.kind,xy,link.el);
  else if(link?.k==="archgroup"){
    if(canCreateKind("archive")){rcShow(tctxItem(i18n("Создать хранилище…"),["rcRun","addArchive",link.did],tctxPlusIcon()),xy);rcMark(link.el)}
  }
  else if(link?.k==="rule"){if(app==="rules"){ruleCtx(e,link.id);rcMark(link.el)}}
  else if(link?.k==="acc"){if(app==="acc")rcAcc(link.s,xy,link.el)}
  else if(link?.k==="fav"){const f=favs[link.i];if(f){if(!rcObject(f.id,xy,link.el))rcFavGone(link.i,xy,link.el)}}
  else if(t.closest("#aside")){if(!t.closest(".n"))rcAsideEmpty(xy)}
  else if(t.closest("#main"))rcCardEmpty(e,xy);
  if(byKey)rcFocusFirst();
}
// После слушателей onEv на документе: строка дерева и правила уже решили за себя.
onListen(import.meta.url,document,"contextmenu",rcOnContext,true);
onListen(import.meta.url,window,"mousedown",e=>{if(e.button===2)rcSelBefore=String(getSelection()||"").trim()},true);
// Стрелки в открытом меню — раньше клавиатурной навигации по дереву.
onListen(import.meta.url,window,"keydown",e=>{
  // Esc снимает меню раньше окна под ним и раньше поля поиска.
  if(e.key==="Escape"&&document.getElementById("tctx")?.classList.contains("open")){e.preventDefault();e.stopPropagation();closeTreeCtx();return}
  if(!["ArrowDown","ArrowUp","Home","End"].includes(e.key))return;
  const m=rcOpenMenuEl();if(!m)return;
  const items=[...m.querySelectorAll("button:not(:disabled)")];if(!items.length)return;
  e.preventDefault();e.stopPropagation();
  const i=items.indexOf(document.activeElement),n=items.length;
  const to=e.key==="Home"?0:e.key==="End"?n-1:e.key==="ArrowDown"?(i+1)%n:(i<=0?n-1:i-1);
  items[to].focus();
},true);
document.onkeydown=e=>{
  // Клавишу уже взял проигрыватель «Просмотра» (фокус на видео или на шкале): F там — «на весь экран», а не избранное
  if(e.defaultPrevented&&e.target.closest?.(".vw-vid,[data-tl-bar]"))return;
  // Фокус в проигрывателе: стрелки, Delete, «/» и прочее без модификаторов не уходят в дерево и поиск; Esc и Tab — как везде
  if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.key!=="Escape"&&e.key!=="Tab"&&e.target.closest?.(".vw-vid,[data-tl-bar]"))return;
  if(e.key==="Escape"&&e.vwTook)return;
  if((e.ctrlKey||e.metaKey)&&(e.key==="k"||e.key==="K")){e.preventDefault();focusGo();return}
  if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&(e.key==="i"||e.key==="I"||e.key==="ш"||e.key==="Ш")&&can("feature:assist")){e.preventDefault();if(!document.getElementById("confirm")?.classList.contains("open"))asstToggle();return}
  if(e.altKey&&!e.ctrlKey&&!e.metaKey&&(e.key==="ArrowLeft"||e.key==="ArrowRight")){e.preventDefault();navStep(e.key==="ArrowLeft"?-1:1);return}
  // «/» ведёт к поиску — он один и тот же во всех разделах.
  if(e.key==="/"&&!e.target.closest("input,textarea,select")){e.preventDefault();focusGo();return}
  if((e.ctrlKey||e.metaKey)&&["a","A","ф","Ф"].includes(e.key)&&app==="hw"&&!e.target.closest("input,textarea,select,[contenteditable]")){e.preventDefault();selectAllVisible();return}
  // Ctrl+X и Ctrl+V — то же, что «Переместить в папку…» и «Переместить папку…» в меню строки
  if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&!e.altKey&&app==="hw"&&!e.target.closest("input,textarea,select,[contenteditable]")){
    if(["x","X","ч","Ч"].includes(e.key)){e.preventDefault();treeCut();return}
    if(["v","V","м","М"].includes(e.key)){e.preventDefault();treePaste(sel);return}
  }
  if(e.key==="Escape"&&cutBuf&&app==="hw"&&!e.target.closest("input,textarea,select,[contenteditable]")&&!modalOpen()&&!document.querySelector("#tctx.open")){e.preventDefault();cutClear();return}
  if(e.key===" "&&selMode&&app==="hw"&&!e.target.closest("input,textarea,select,button,[contenteditable]")){e.preventDefault();selChkClick(sel,selCtx);return}
  if(app==="hw"&&!e.target.closest("input,textarea,select,[contenteditable]")){
    if(e.key==="*"){e.preventDefault();treeExpandSiblings();return}
    if((e.ctrlKey||e.metaKey)&&e.key==="ArrowLeft"){const t=document.querySelector("#tree .n.on")?.dataset.tid;if(t){e.preventDefault();treeCollapseBelow(t);return}}
  }
  if(app==="hw"&&!document.getElementById("gopop")?.classList.contains("open")){
    const inQ=e.target&&e.target.id==="gq";              // из поля поиска ходим тоже
    // defaultPrevented: стрелки уже забрал свой элемент (группа радиокнопок «Поток в просмотре»), дерево их не берёт
    const free=!e.defaultPrevented&&(inQ||!e.target.closest("input,textarea,select,[contenteditable]"));
    const keys=inQ?["ArrowDown","ArrowUp"]:["ArrowDown","ArrowUp","ArrowRight","ArrowLeft"];
    if(free&&keys.includes(e.key)&&!e.shiftKey&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
      e.preventDefault();treeKeyNav(e.key);return;
    }
  }
  // Вопрос страницы подсистемы (#confirmAsker) общий Enter не подтверждает: Enter жмёт кнопку в фокусе, а в поле числа — только при верном числе
  if(document.getElementById("confirm")?.classList.contains("open")&&e.key==="Enter"&&!document.getElementById("confirmAsker")){e.preventDefault();runConfirmOk();return}
  if(e.key==="Escape"){e.preventDefault();escapeLayer();return}
  if((e.key==="f"||e.key==="F"||e.key==="а"||e.key==="А")&&app==="hw"&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.target.closest("input,textarea,select")){
    e.preventDefault();
    if(treeSel.size>1)favSelected();
    else if(canFav(find(sel)?.n))toggleFav(sel,selCtx);
    return;
  }
  if((e.key==="Delete"||e.key==="Backspace")&&treeSel.size>1&&app==="hw"&&!e.target.closest("input,textarea,select")){e.preventDefault();deleteSelected()}};
onListen(import.meta.url,document,"mousedown",e=>{if(!e.target?.closest?.("#tctx"))closeTreeCtx()});
// Клик мимо закрывает список поиска. Панель ассистента — отдельно: с ней работают, глядя на форму.
// Кнопка окна может перерисовать его на mousedown и уйти из DOM: e.target уже вне #gojump, путь события — нет
onListen(import.meta.url,document,"mousedown",e=>{if(!e.composedPath().some(x=>x.id==="gojump"))goClose()});
function focusGo(){if(pjaFocusGo())return;const el=document.getElementById("gq");if(!el)return;el.focus();el.select();goSearch(el.value)}
// ── Прототип 06: групповые операции ──────────────────────────────────────
// Выбор живёт в treeSel, которого хватало только на Ctrl/Shift. Здесь он
// становится видимым: галочки в дереве, строка «Выбрано», карточка выборки
// справа и применение через план → очередь → отчёт. Обратимые правки одного
// параметра идут без окна плана и с «Отменить» в тосте.
let selMode=false,bulkPeek=false;
function bulkPeekSet(v){return bulkPeek=v}
function selModeSet(v){return selMode=v}
// Значок — при старте (onStart): lu берёт LU из js/boot.js
let SEL_IC="";
onStart(()=>{SEL_IC=lu("square-check",13)});
function bulkSelNodes(){return[...treeSel].map(id=>find(id)?.n).filter(n=>n&&canMultiPick(n))}
function bulkActive(){const k=bulkSelNodes().length;return app==="hw"&&(k>1||k===1&&!!bulkDraft.planOf)}
function bulkSelKey(){return[...treeSel].sort().join(",")}
function setSelMode(on){
  on=!!on;if(selMode===on)return;
  selMode=on;bulkPeek=false;
  if(!on&&treeSel.size>1){treeSel.clear();treeAnchorSet(null)}
  if(!on&&treeSel.size===1&&!treeSel.has(sel))resetTreeSel(sel,selCtx);
  // Открытый домен или сервер — место, откуда начинают отмечать, а не первый
  // отмеченный объект.
  if(on&&treeSel.size===1){const o=find([...treeSel][0])?.n;if(o&&bulkSolo(o)){treeSel.clear();treeAnchorSet(null)}}
  renderTree();gear();
}
// ── Отметка в таблицах ────────────────────────────────────────────────────
// Таблица и дерево отмечают одно и то же — treeSel: отметил строку в таблице
// папки или сервера — галочка встала в дереве, и наоборот. Галочка в таблице
// не уводит со страницы: карточка остаётся открытой, выборка — на панели под
// деревом («К выборке (N) →»). Шапка таблицы — «все на странице», над
// таблицей — «Отметить все N по фильтру», как в Gmail.
const tsReg={};
function tsSet(ids,on){
  // Открытая папка или сервер — место, а не первый объект выборки.
  if(!selMode){treeSel.clear();treeAnchorSet(null)}
  ids.forEach(id=>{if(!on){treeSel.delete(id);return}if(!blockedId(id)&&canMultiPick(find(id)?.n))treeSel.add(id,null)});
  selMode=treeSel.size>0;
  bulkPeek=bulkActive();
  if(treeSel.size)treeAnchorSet([...treeSel].pop());else treeAnchorSet(null);
  renderTree();gear();
}
function tsOn(id){return selMode&&treeSel.has(id)}
function tsIds(list){return list.filter(id=>canMultiPick(find(id)?.n)&&!blockedId(id))}
function tsChk(id,label){
  return`<input type="checkbox" class="ts-chk" ${tsOn(id)?"checked":""} ${blockedId(id)?"disabled":""} aria-label="${escHtml(i18n("Отметить")+" "+(label||""))}" ${onEv("click",onEv.stop)} ${onEv("change",["tsSet",[id],onEv.checked])}>`;
}
function tsHead(key,pageIds,allIds){
  pageIds=tsIds(pageIds);allIds=tsIds(allIds);
  tsReg[key]={page:pageIds,all:allIds};
  const k=pageIds.filter(tsOn).length,all=pageIds.length>0&&k===pageIds.length;
  return`<input type="checkbox" class="ts-chk" ${all?"checked":""} ${k&&!all?'data-ind="1"':""} ${pageIds.length?"":"disabled"} data-tip="${i18n("Все на странице")}" aria-label="${i18n("Отметить все на странице")}" ${onEv("click",onEv.stop)} ${onEv("change",["tsSetKey",`${key}`,"page",onEv.checked])}>`;
}
function tsSetKey(key,what,on){const r=tsReg[key];if(r)tsSet(r[what],on)}
// Строка над таблицей видна всегда, когда в ней что-то отмечено: сколько из
// скольких, и дорога к «всем по фильтру» — даже если всё влезло на страницу.
function tsBannerHtml(k,page,all,pageAll,onAll,onClear){
  if(!k)return"";
  const clr=`<button type="button" class="lk lk-act" ${onEv("click",onClear)}>${i18n("Снять")}</button>`;
  if(k===all)return`<div class="ts-banner">${i18n("Отмечены все")} <b>${all}</b>${all>page?` ${i18n("по фильтру")}`:""} · ${clr}</div>`;
  const more=`<button type="button" class="lk lk-act" ${onEv("click",onAll)}>${i18n("Отметить все")} ${all}${all>page?` ${i18n("по фильтру")}`:""}</button>`;
  if(pageAll&&all>page)return`<div class="ts-banner">${i18n("Отмечены все")} <b>${k}</b> ${i18n("на этой странице")} · ${more} · ${clr}</div>`;
  return`<div class="ts-banner">${i18n("Отмечено")} <b>${k}</b> ${i18n("из")} ${all} · ${more} · ${clr}</div>`;
}
function tsBanner(key){
  const r=tsReg[key];if(!r||!selMode)return"";
  const k=r.all.filter(tsOn).length,pageAll=r.page.length>0&&r.page.every(tsOn);
  return tsBannerHtml(k,r.page.length,r.all.length,pageAll,`tsSetKey('${key}','all',true)`,`tsSetKey('${key}','all',false)`);
}
// «Частично» у шапки ставится только свойством, разметкой его не задать.
function tsFixInd(root){(root||document).querySelectorAll("input.ts-chk[data-ind]").forEach(el=>{el.indeterminate=true})}
// Объект занят, пока над ним идёт групповая операция или он ждёт удаления:
// отмечать и править его нельзя, иначе два плана лягут друг на друга. Сервер
// на правку занятого отвечает 409 BUSY — интерфейс отказывает раньше.
function busyIds(){
  const s=new Set();
  if(bq&&!bq.finished)bq.steps.forEach(st=>st.ops.forEach(o=>{if(!o.done)s.add(o.n.id)}));
  opRunning.forEach(ids=>ids.forEach(id=>s.add(id)));
  return s;
}
// Откат и повтор очередь не показывает, но это тоже операции: их объекты заняты до конца
const opRunning=new Map();
function opBusyPaint(){treeMatchCache.clear();searchMatchCache.clear();renderTreeSoon();if(sel&&(app==="hw"||app==="dev"||app==="srvs"))gear()}
// Ждать итог операции (откат, повтор, команда объекта). Контракт не обещает, что ответ на запрос придёт раньше событий:
// у быстрого сервера operation.finished приходит до ответа, и ожидание, поставленное после, его не дождётся. Поэтому,
// поставив ожидание, консоль один раз читает GET /operations/{id} и сразу снимает ожидание, если операция уже кончилась
// (запрос 100935Z, п. 1). Так же закрывается потеря события при переподключении потока
function opSum(o){return{state:o.state,ok:o.ok,failed:o.failed,cancelled:o.cancelled}}
function opFollow(op,done,o){
  if(op.state==="done"){done(opSum(op));return}
  const busy=!o?.free;
  if(busy){opRunning.set(op.id,new Set((op.items||[]).map(x=>x.targetId)));opBusyPaint()}
  opWait.set(op.id,p=>{if(busy){opRunning.delete(op.id);opBusyPaint()}done(p)});
  if(can("getOperation"))API.get(`/operations/${op.id}`).then(o=>{
    const w=opWait.get(op.id);
    if(w&&o?.state==="done"){opWait.delete(op.id);w(opSum(o))}
  }).catch(()=>{});
}
function blockedId(id){return pendingDelHas(id)||busyIds().has(id)}
// Правка объекта, над которым идёт групповая операция: отказ тостом.
// Занят сам объект или то, что в нём: папка — устройства её и вложенных папок (с дочерними),
// домен — его объекты, том — его хранилище. Цели операции — устройства, серверы и хранилища.
function busyHit(id){
  const b=busyIds();if(!b.size)return false;if(b.has(id))return true;
  const f=folderById(id);
  if(f){const ids=[],dev=n=>{if(!n)return;ids.push(n.id);(n.devices||[]).forEach(dev)},walk=x=>{(x.items||[]).forEach(i=>dev(find(i)?.n));(x.folders||[]).forEach(walk)};walk(f);return ids.some(i=>b.has(i))}
  if(domainById(id))return[...b].some(x=>deviceDomain(x)===id||archDomainId(archById(x)||{})===id);
  const n=find(id)?.n;return!!(n&&n.archId&&b.has(n.archId));
}
function busyRefuse(id){
  if(!busyHit(id))return false;
  toast("Консоль выполняет групповую операцию над объектом. Подождать её конца");return true;
}
// Всё, что можно отметить в текущем срезе под текущими фильтрами и поиском.
function selCandidates(){
  const q=qval(),out=[],seen=new Set(),busy=busyIds();
  walkSliceObjects(n=>{if(seen.has(n.id))return;seen.add(n.id);if(selRowPick(n)&&selfInView(n)&&matchesSearch(n,q)&&!busy.has(n.id)&&!pendingDelHas(n.id))out.push(n)});
  return out;
}
// Отмечаемые потомки контейнера: сервер, регистратор, папка, домен, архив.
// withParts — вместе с начинкой камер.
// Кэш на время подсчёта не меняется: камеры серверов (serverCameras) считаются один раз на весь вызов
function selDescendants(n,withParts){return withFind(()=>selDescendantsRun(n,withParts))}
// Камеры и IP-серверы перечня с этим сервером записи (srvId), в порядке devicePool: на одну отрисовку — одним проходом,
// а не фильтром всего перечня у каждой строки сервера (отметки дерева в режиме выбора)
function poolOnServer(sid){
  if(!findMemo||!sid)return devicePool.filter(d=>(handCam(d)||handOf(d,"ipsrv")||handOf(d,"acfa"))&&d.srvId===sid);
  if(!findMemo.poolSrv){
    const m=findMemo.poolSrv=new Map();
    devicePool.forEach(d=>{if((handCam(d)||handOf(d,"ipsrv")||handOf(d,"acfa"))&&d.srvId)(m.get(d.srvId)||m.set(d.srvId,[]).get(d.srvId)).push(d)});
  }
  return findMemo.poolSrv.get(sid)||[];
}
function selDescendantsRun(n,withParts){
  const q=qval(),out=[],seen=new Set(),busy=busyIds();
  // Начинка камеры и регистратора (датчики, реле, микрофоны, встроенное
  // хранилище, каналы) в групповую выборку не идёт — её отмечают поштучно.
  const dev=x=>handCam(x)||handOf(x,"ipsrv")||handOf(x,"channel");
  const visit=(x,inDev)=>{
    if(!x||seen.has(x.id))return;seen.add(x.id);
    // Службы сервера галочка сервера не берёт — их, как и начинку, отмечают
    // поштучно.
    const part=(inDev&&!handCam(x)||isSvc(x))&&!withParts;
    const take=slice==="det"&&app==="hw"?handOf(x,"det"):!part&&canMultiPick(x);
    if(x!==n&&take&&selfInView(x)&&matchesSearch(x,q)&&!busy.has(x.id)&&!pendingDelHas(x.id))out.push(x);
    kids(x).forEach(k=>visit(k,inDev||dev(x)));
    // Строки-списки отмечают то, что в них показано: «Без записи» — камеры
    // без хранилища, «Без папки» — устройства вне папок, GPU — его камеры.
    if(x.type==="norec")norecList(x.domainId).forEach(c=>visit(c,false));
    if(x.type==="nofolder")unfolderedDevices(x.domainId).forEach(c=>visit(c,false));
    // В раскладке по папкам (ОПС/СКД, «Папки») под доменом не серверы, а
    // папки и «Без папки» — домен отмечает и то, что лежит в них.
    if(handOf(x,"domain")){folders.filter(f=>folderDomain(f.id)===x.id).forEach(f=>visit(f,false));unfolderedDevices(x.id).forEach(c=>visit(c,false))}
    if(x.type==="gpu")gpuCameras(x.serverId).forEach(c=>visit(c.cam,false));
    // Сервер и хранилище отмечают всё, что под ними в дереве: регистраторы
    // вместе с их камерами и отдельные камеры.
    if(handOf(x,"server")&&!isUnallocated(x.id)){
      poolOnServer(x.id).forEach(d=>visit(d,false));
      serverCameras(x.id).forEach(c=>visit(c,false));
    }
    if(x.type==="archive"){
      devicePool.filter(d=>handOf(d,"ipsrv")&&ipsrvCameras(d).some(c=>isRecording(c)&&c.arch===x.id)).forEach(d=>{seen.add(d.id);if(canMultiPick(d)&&selfInView(d)&&matchesSearch(d,q)&&!busy.has(d.id)&&!pendingDelHas(d.id))out.push(d)});
      archCameras(x.id).forEach(c=>visit(c,false));
    }
  };
  visit(n,false);return out;
}
// Отметки строк меняют только разметку: кэш на это время прежний, производные карты (withFind) — одни на все строки
function decorateTreeSel(){return withFind(decorateTreeSelRun)}
function decorateTreeSelRun(){
  const treeEl=document.getElementById("tree");if(!treeEl)return;
  const on=selMode&&app==="hw",busy=busyIds();
  treeEl.classList.toggle("selmode",on);
  if(app==="rules")return;           // строки правил несут галочку и чипы сами (ruleRowHtml)
  treeEl.querySelectorAll(".n-chk,.pending-chip,.busy-chip").forEach(el=>el.remove());
  treeEl.querySelectorAll(".n.pending,.n.busy").forEach(el=>el.classList.remove("pending","busy"));
  treeEl.querySelectorAll(".draft-chip:not(.rl-chip)").forEach(el=>el.remove());
  // Открытый объект с неприменёнными правками — видно и в дереве, как и другие объекты со строками плана
  // того же черновика (канал входа, камеры хранилища)
  const draftIds=new Set();
  if(cardDraft)cardDiff().forEach(r=>{const id=r.node?.id||cardDraft.id;if(id===cardDraft.id||id===cardDraft.ioCh?.id||cardDraft.cams?.has(id))draftIds.add(id)});
  // Прототип 153 (пункт D9): детектор с черновиком окна или правила детектора — та же метка (план карточки детектора, dwDiffRows)
  if(app==="hw")[...new Set([sel,...drlDrafts()])].forEach(id=>{const n=find(id)?.n;if(n&&handOf(n,"det")&&(drlRows(n).length||!dwNoFrame(n,dwKindOf(n))&&dwDiffRows(n).length))draftIds.add(id)});
  // Прототип 124: объекты с правками в черновике вкладки — та же метка
  const parked=new Set(draftsParked().map(x=>x.id).filter(id=>!draftIds.has(id)));
  // Во время отсчёта удаления метки «не применено» нет: о правках, которые пропадут, говорит полоса карточки
  // Прототип 153: детектор без своей строки стоит на строке камеры (detHostRow) — метка на ней
  const rowsOf=id=>{const rs=treeEl.querySelectorAll(`.n[data-pick="${id}"]`),p=find(id)?.p;return!rs.length&&p&&p.id===detHostRow&&handOf(find(id).n,"det")?treeEl.querySelectorAll(`.n[data-pick="${p.id}"]`):rs};
  [...draftIds,...parked].filter(id=>!pendingDelHas(id)).forEach(id=>rowsOf(id).forEach(row=>{
    const chip=document.createElement("span");chip.className="draft-chip";chip.textContent=i18n("не применено");
    chip.dataset.tip=i18n(parked.has(id)?"Изменения этого объекта в черновике вкладки. Чтобы применить их, открыть объект и нажать «Показать план»":"Изменения ещё не применены. Чтобы применить их, нажать «Показать план» внизу карточки");
    if(parked.has(id))chip.dataset.draftParked="";
    row.querySelector(":scope>.nm")?.after(chip);
  }));
  treeEl.querySelectorAll(".n[data-pick]").forEach(row=>{
    const id=row.dataset.pick,f=find(id);if(!f)return;
    const multi=treeSel.size>1&&selShownAt(id,row.dataset.ctx)&&canMultiPick(f.n);
    row.classList.toggle("mark",multi);
    if(pendingDelHas(id)){
      row.classList.add("pending");
      const chip=document.createElement("span");chip.className="pending-chip";chip.dataset.for=id;chip.textContent=pendingLabel(id);
      row.querySelector(":scope>.nm")?.after(chip);
    }else if(busy.has(id)){
      row.classList.add("busy");
      const chip=document.createElement("span");chip.className="busy-chip";chip.textContent=i18n("выполняется операция");
      row.querySelector(":scope>.nm")?.after(chip);
    }
    if(app!=="hw")return;
    // Место под галочку занято у каждой строки: иначе тома архива, GPU и
    // прочие неотмечаемые строки стоят левее соседей.
    let ph=false,state="";
    // Вне режима открытый объект тоже лежит в treeSel, но галочкой его не показываем.
    // Отмечено что-то внутри строки — «частично», даже если сама строка не
    // отмечена: регистратор с отмеченной камерой, камера с отмеченным реле.
    // Начинку (датчики, реле, каналы) считаем тоже: её отмечают поштучно, и
    // в свёрнутом дереве иначе не видно, где она.
    const inner=cc=>selDescendants(f.n,true).some(x=>selShownIn(x,cc));
    const rowCc=row.dataset.ctx?.startsWith("srv:")?row.dataset.ctx:null;
    // Сервер, папка и домен отмечаются вместе со всем, что под ними: «да» —
    // отмечены и он, и всё внутри; «частично» — что-то одно. У хранилища и
    // тома камер в дереве нет, и «частично» читалось бы как выбор самого
    // хранилища: камеры, что в него пишут, отмечают из его карточки.
    const noInner=f.n.type==="archive"||f.n.type==="vol";
    if(selDeep(f.n)&&on){
      const d=selDescendants(f.n),cc=childSelCtx(f.n),me=selShownAt(id,row.dataset.ctx);
      const k=d.filter(x=>selShownIn(x,cc)).length;
      state=me&&k===d.length?"on":me||k||inner(cc)?"part":"";
    }
    else if(selRowPick(f.n))state=(on||treeSel.size>1)&&selShownAt(id,row.dataset.ctx)?"on":on&&!noInner&&inner(childSelCtx(f.n)||rowCc)?"part":"";
    else if(f.n.type==="found"||f.n.type==="founddev")ph=true;
    else if(on){
      // Тристейт считаем только в режиме: вне его галочка контейнера просто ждёт клика.
      const d=selDescendants(f.n),cc=childSelCtx(f.n);
      if(!d.length)ph=true;
      else{const k=d.filter(x=>selShownIn(x,cc)).length;state=k===0?(inner(cc)?"part":""):k===d.length?"on":"part"}
    }
    const chk=document.createElement("span");
    if(!ph&&!on&&!selRowPick(f.n)&&!selDescendants(f.n).length)ph=true;
    chk.className="n-chk"+(ph?" n-chk-ph":"")+(state?" "+state:"")+(blockedId(id)?" dis":"");
    chk.setAttribute("role","checkbox");chk.setAttribute("aria-checked",state==="part"?"mixed":state?"true":"false");
    chk.dataset.tip=blockedId(id)?i18n("Над объектом выполняется операция"):selDeep(f.n)?i18n("Отметить вместе с содержимым. Чтобы отметить только объект, нажать на строку с Ctrl"):selRowPick(f.n)?i18n("Отметить"):i18n("Отметить всё внутри");
    const tw=row.querySelector(":scope>.tw");
    if(tw)tw.after(chk);else row.prepend(chk);
  });
  if(app==="hw")treeEl.querySelectorAll(".n[data-detk]").forEach(row=>{
    const ids=detKindIds(row.dataset.detk==="*"?null:row.dataset.detk),k=on?ids.filter(id=>treeSel.has(id)).length:0;
    const state=k&&k===ids.length?"on":k?"part":"";
    const chk=document.createElement("span");
    chk.className="n-chk"+(ids.length?"":" n-chk-ph")+(state?" "+state:"");
    chk.setAttribute("role","checkbox");chk.setAttribute("aria-checked",state==="part"?"mixed":state?"true":"false");
    chk.dataset.tip=i18n("Отметить всё внутри");
    row.querySelector(":scope>.tw")?.after(chk);
  });
}
// Галочка строки с вложенными строками берёт её вместе со всем, что под ней:
// сервер, папка, домен, контроллер СКУД с датчиками и замками, замок с реле.
// Камера — исключение: её датчики и реле отмечают поштучно или «Отметить
// внутри», регистратор берёт камеры своим правилом.
function selDeep(n){
  if(!selRowPick(n))return false;
  if(handOf(n,"server")||handOf(n,"domain")||handOf(n,"folder"))return true;
  if(handCam(n)||handOf(n,"channel")||handOf(n,"ipsrv")||!canMultiPick(n))return false;
  return(n.devices||[]).some(d=>!handOf(d,"det"));
}
function selChkClick(id,ctx){
  const f=find(id);if(!f)return;
  if(blockedId(id)){toast(pendingDelHas(id)?"Консоль удалит объект после отсчёта. Чтобы отменить, нажать «Отменить» в уведомлении":"Консоль выполняет групповую операцию над объектом. Подождать её конца");return}
  const entering=!selMode;selMode=true;
  // Открытые домен, сервер, папка или хранилище — это обычно место, откуда
  // начинают отмечать, а не первый объект выборки: галочка у другой строки
  // начинает выборку с неё.
  if(entering&&treeSel.size===1&&!treeSel.has(id)){const o=find([...treeSel][0])?.n;if(o&&bulkSolo(o)){treeSel.clear();treeAnchorSet(null)}}
  // Сервер, папка, домен — как родитель в дереве с галочками: галочка берёт
  // его вместе со всем, что под ним (службы сервера и начинку камер — нет,
  // как и раньше). Сам объект без содержимого — Ctrl+клик по строке.
  if(selDeep(f.n)){
    const d=selDescendants(f.n),cc=childSelCtx(f.n),me=treeSel.has(id)&&!(entering&&treeSel.size===1);
    const full=me&&d.every(x=>selShownIn(x,cc));
    const at=x=>cc&&(handCam(x)||handOf(x,"ipsrv"))?cc:null;
    if(full){treeSel.delete(id);d.forEach(x=>treeSel.delete(x.id))}
    else{treeSel.add(id,ctx||null);d.forEach(x=>{if(!blockedId(x.id))treeSel.add(x.id,at(x))});open.add(id)}
    treeAnchorSet(id);
    afterSelChange(full?null:id,ctx);return;
  }
  // Первый клик по галочке открытого объекта только включает режим: объект
  // уже в выборке, снимать его было бы неожиданно.
  if(entering&&selRowPick(f.n)&&treeSel.size===1&&treeSel.has(id)){afterSelChange(id,ctx);return}
  // Регистратор отмечается вместе со своими камерами (под хранилищем — с теми,
  // что пишутся в это хранилище)
  if(handOf(f.n,"ipsrv")&&selRowPick(f.n)){
    const on=selShownAt(id,ctx),aid=ctx?.startsWith("arch:")?ctx.slice(5):null;
    const all=[f.n,...selDescendants(f.n).filter(x=>!aid||!handCam(x)||x.arch===aid)];
    all.forEach(x=>on?treeSel.delete(x.id):treeSel.add(x.id,ctx||null));
    treeAnchorSet(id);
    afterSelChange(on?null:id,ctx);return;
  }
  if(selRowPick(f.n)){selToggle(id,ctx);return}
  const d=selDescendants(f.n),cc=childSelCtx(f.n);
  if(!d.length){toast("Здесь нечего отметить");return}
  const all=d.every(x=>selShownIn(x,cc));
  d.forEach(x=>all?treeSel.delete(x.id):treeSel.add(x.id,cc&&(handCam(x)||handOf(x,"ipsrv"))?cc:null));
  afterSelChange(all?null:d[0].id,all?ctx:cc||ctx);
}
// Объект уже отмечен в другом месте дерева — щелчок переносит галочку сюда,
// а не снимает её.
function selToggle(id,ctx){
  const f=find(id);if(!f||!canMultiPick(f.n))return;
  if(selShownAt(id,ctx))treeSel.delete(id);else{if(blockedId(id)){toast("Консоль выполняет операцию над объектом, поэтому его нельзя отметить");return}treeSel.add(id,ctx)}
  treeAnchorSet(id);
  afterSelChange(id,ctx);
}
function afterSelChange(id,ctx){
  bulkPeek=false;
  const emptied=selMode&&!treeSel.size;
  if(id){selSet(id);selCtxSet(normalizeTreeCtx(ctx||null));const t=archCtxTab(find(id)?.n||{},selCtx);if(t&&treeSel.size<=1)tabSet(t)}
  if(treeSel.size===1)selSet([...treeSel][0]);
  // Сняли последнюю отметку сами — режим выбора и панель снизу уходят: пустая
  // выборка ничего не ждёт («Отметьте объекты» — только при входе кнопкой).
  // Карточка последнего объекта остаётся открытой, но в выборку он не
  // возвращается: иначе следующая галочка отметила бы и его.
  if(emptied){selMode=false;treeAnchorSet(null)}
  if(bulkActive())tabSet(bulkTabFix(tab));
  setD(false);
  renderTree();gear();
}
function selectAllFiltered(){
  const all=selCandidates();if(!all.length){toast("В срезе нечего отметить");return}
  selMode=true;
  selOverSet(false);
  all.forEach(x=>treeSel.add(x.id));
  if(selOver)toast(`${i18n("Отмечено не больше")} ${LIM.selectMax}: ${i18n("остальное — следующей операцией. У каждой операции свой откат")}`);
  afterSelChange(all[0].id);
}
function selectAllVisible(){
  const ids=visibleMultiIds().filter(id=>!blockedId(id));if(!ids.length)return;
  selMode=true;
  ids.forEach(id=>treeSel.add(id));
  afterSelChange(ids[0]);
}
// Анимируем только вход в режим выбора и выход из него: перестройка панели
// внутри режима (смена среза, отметки) показывает её без перехода.
let selBarOn=false,selBarOutT=0,selBarN=0,selBarFlashT=0;
// Панель заметна: выезжает и дважды вспыхивает, как место перехода в «Правах».
// Вспышка — один раз, когда панель появляется. Дальше на каждую галочку
// только вздрагивает счётчик: повторные вспышки выглядели как сбой.
function selBarFlash(host){
  clearTimeout(selBarFlashT);
  host.classList.remove("sel-flash");void host.offsetWidth;host.classList.add("sel-flash");
  selBarFlashT=setTimeout(()=>host.classList.remove("sel-flash"),2000);
}
function renderSelBar(){
  const host=document.getElementById("selBar");if(!host)return;
  const n=bulkSelNodes().length,prevN=selBarN;
  selBarN=selMode&&app==="hw"?n:0;
  clearTimeout(selBarOutT);
  if(app!=="hw"||!selMode){
    const was=selBarOn;selBarOn=false;
    if(!was||host.hidden){host.innerHTML="";host.hidden=true;host.className="sel-bar";return}
    host.classList.remove("sel-in");host.classList.add("sel-out");
    selBarOutT=setTimeout(()=>{host.innerHTML="";host.hidden=true;host.className="sel-bar"},170);
    return;
  }
  const all=selCandidates(),total=all.length,allOn=total>0&&all.every(x=>treeSel.has(x.id));
  const scope=hasActiveFilters()?i18n("по фильтру"):i18n("в срезе");
  const here=all.filter(x=>treeSel.has(x.id)).length;
  host.classList.remove("sel-out");
  // Класс входа снимаем после перехода: иначе каждая перерисовка внутри режима
  // заново проигрывала бы появление.
  const entering=!selBarOn;
  if(entering){host.classList.add("sel-in");setTimeout(()=>host.classList.remove("sel-in"),260)}
  if(entering)selBarFlash(host);
  // Справа появилась карточка выборки — моргает её заголовок, не панель.
  if(prevN<2&&n>=2)accFlash(()=>[document.querySelector("#main .hd h1")].filter(Boolean),true);
  // Счётчик вздрагивает, когда меняется число отмеченных.
  const bump=!entering&&n!==prevN;
  selBarOn=true;
  host.hidden=false;
  // Открыт объект, а не выборка — счётчик становится дорогой назад.
  const peek=bulkPeekOn();
  host.classList.toggle("sel-peek",peek);
  host.innerHTML=`<span class="sel-ic" aria-hidden="true">${SEL_IC}</span>${peek
    ?`<button type="button" class="sel-back" data-tip="${i18n("Открыт объект; выборка сохранена")}" ${onEv("click",["bulkBack"])}>${i18n("К выборке")} (${n}) →</button>`
    :`<span class="sel-cnt">${n?`${i18n("Отмечено")} <b class="${bump?"bump":""}">${n}</b> ${i18n("из")} ${LIM.selectMax}`:i18n("Отметьте объекты")}</span>`}
    ${n&&here<n?`<span class="sel-here" data-tip="${i18n("Другие объекты отмечены на других вкладках. Они есть в выборке")}">${i18n("здесь")} ${here}</span>`:""}
    ${total&&!allOn?`<button type="button" class="lk lk-act" data-tip="${i18n("Выбрать все")} ${total} ${scope}" ${onEv("click",["selectAllFiltered"])}>${i18n("Все")} ${total}</button>`:""}
    ${n?`<button type="button" class="lk lk-act" ${onEv("click",["clearTreeSel"])}>${i18n("Снять")}</button>`:""}
    <span class="sel-gap"></span>
    <button type="button" class="sel-close" data-tip="${i18n("Выйти из режима выбора")} (Esc)" aria-label="${i18n("Выйти из режима выбора")}" ${onEv("click",["setSelMode",false])}>${lu("x")}</button>`;
}
// Объект открыт, пока есть выборка: путь в шапке начинается с неё —
// «Выборка (3) / Сервер — Офис / Хранилище — Офис». Это и ответ на «где я»,
// и дорога назад; та же дорога — кнопка на панели под деревом и «Назад».
function bulkPeekOn(){return app==="hw"&&bulkActive()&&bulkPeek}
function bulkPeekCrumbHtml(){
  if(!bulkPeekOn())return"";
  const n=bulkSelNodes().length;
  return`<span class="cr-it cr-sel-it"><button type="button" class="cr-link cr-sel" data-tip="${i18n("Вернуться к выборке. Консоль сохранила выборку")}" ${onEv("click",["bulkBack"])}>${SEL_IC}${i18n("Выборка")} (${n})</button><span class="cr-sep">/</span></span>`;
}
let bulkLastTab="gen";
function bulkLastTabSet(v){return bulkLastTab=v}
function bulkBack(){
  if(!bulkActive())return;
  // черновик карточки (режимы камер с вкладки хранилища) не уходит в карточку выборки молча
  if(cardDraft&&cardDiff().length){cardLeaveAsk(()=>bulkBack());return}
  navMark();
  bulkPeek=false;tabSet(bulkTabFix(bulkLastTab));
  paint();
}

// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({bulkBack,ctxThen,navMenu,navStep,rcCopy,rcFavDrop,rcFieldDo,rcMenuDown,rcOpenNode,selectAllFiltered,setSelMode,
  tsSet,tsSetKey});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,appSet,detSel,detSelSet,domainFilter,domainFilterSet,domainPopSet,i18n,locName,logCats,logFilt,logFiltSet,
  lu,onEv,onFn,onListen,onReg,onStart,open,rule,ruleSet,ruleTab,ruleTabSet,searchMatchCache,sel,selFolder,
  selFolderSet,selOver,selOverSet,selSet,selWhere,slice,sliceSet,sview,sviewSet,syncViews,sys,sysOpts,sysSet,tab,
  tabSet,treeAnchorSet,treeMatchCache,treeSel,tview,tviewSet} from "./boot.js";
import {API,can,canCreateKind,domains,handCam,handOf,LIM} from "./data-kinds.js";
import {appLabel,archById,archCameras,archDomainId,deviceDomain,devicePool,folderById,folderDomain,folders,gpuCameras,
  isRecording,rules,scopedDomains,serverCameras,srvAddItem,unfolderedDevices} from "./system-model.js";
import {find,findMemo,isUnallocated,kids,norecList,walk,withFind} from "./automation-server.js";
import {cardDiff,cardDraft,cardLeaveAsk,cardLeaveNeedsAsk,domainById,draftsParked} from "./drafts.js";
import {isSvc,openNode} from "./net-poll.js";
import {closeTreeCtx,closeUserMenu,escapeLayer,escHtml,goClose,goSearch,hasActiveFilters,matchesSearch,qval,
  runConfirmOk,setD,toast,walkSliceObjects,wizOpen} from "./nav-toasts.js";
import {canFav,favs,favSelected,hwFlashLanding,modalOpen,pick,renderTree,renderTreeSoon,sl,toggleFav,
  treeCollapseBelow,treeExpandSiblings,treeOpenFollow} from "./tree.js";
import {archCtxTab,canMultiPick,childSelCtx,detHostRow,normalizeTreeCtx,resetTreeSel,selCtx,selCtxSet,selRowPick,
  selShownAt,selShownIn,visibleMultiIds} from "./tree-rows.js";
import {expandTo,treeKeyNav} from "./tree-nav.js";
import {canTreeCtx,openTreeCtx,rcDetKind,tctxItem,tctxNewTabIcon,tctxPlusIcon,tctxSep,
  tctxStarIcon} from "./tree-menu.js";
import {selfInView} from "./tree-slices.js";
import {learnSel,learnSelSet,learnTitle} from "./learn.js";
import {gear} from "./card-tabs.js";
import {csDirtyList,csLeaveAsk} from "./devices.js";
import {cutBuf,cutClear,treeCut,treePaste} from "./folders.js";
import {detKindIds,dwDiffRows,dwKindOf,dwNoFrame,dwSubCtx} from "./detectors.js";
import {expJobTitle,expRowOf,expSel,expSelSet} from "./video.js";
import {ruleDraft,ruleGuard,ruleSpecial} from "./rules.js";
import {drlDrafts,drlRows} from "./det-rule.js";
import {ruleCtx,schName} from "./schedules-modes.js";
import {accFlash,accFoc,accFocSet,accGroupName,accMemSel,accMenuClose,accMenuOpen,accRole,accRoleName,accSel,
  accSelMeSet,accSelSet,accTab,accTabSet,accTipClose,accUG,accUGName,accUser,accUserMenu,accUsers,
  accUserSel} from "./access-roles.js";
import {accCat,accDrawerClose,accUGMenu} from "./access-groups.js";
import {pjaFocusGo} from "./journal.js";
import {ipsrvCameras} from "./storage.js";
import {paint} from "./paint.js";
import {bulkDraft,bulkSolo,bulkTabFix} from "./bulk-ops.js";
import {asstToggle,bq} from "./assistant.js";
import {deleteSelected,opWait,pendingDelHas,pendingLabel} from "./queue.js";
export {afterSelChange,blockedId,bulkActive,bulkBack,bulkLastTab,bulkLastTabSet,bulkPeek,bulkPeekCrumbHtml,bulkPeekOn,
  bulkPeekSet,bulkSelKey,bulkSelNodes,busyHit,busyIds,busyRefuse,ctxThen,decorateTreeSel,decorateTreeSelRun,focusGo,
  NAV_MAX,navApply,navForce,navHist,navJump,navKey,navLastEv,navLoc,navLock,navMark,navMenu,navPos,navRecord,navStep,
  navSync,navTitle,opBusyPaint,opFollow,opRunning,opSum,poolOnServer,RC_CONTROL,RC_LINKS,rcAcc,rcAsideEmpty,rcBack,
  rcByKey,rcCardEmpty,rcCloseMark,rcCopy,rcCopyText,rcFavDrop,rcFavGone,rcFieldDo,rcFieldEl,rcFieldKind,rcFieldMenu,
  rcFieldRange,rcFocusFirst,rcLink,rcMark,rcMarked,rcMenuDown,rcNative,rcObject,rcOnContext,rcOpenMenuEl,rcOpenNode,
  rcPlace,rcPoint,rcSelBefore,rcSelectedText,rcShow,renderSelBar,SEL_IC,selBarFlash,selBarFlashT,selBarN,selBarOn,
  selBarOutT,selCandidates,selChkClick,selDeep,selDescendants,selDescendantsRun,selectAllFiltered,selectAllVisible,
  selMode,selModeSet,selToggle,setSelMode,tsBanner,tsBannerHtml,tsChk,tsFixInd,tsHead,tsIds,tsOn,tsReg,tsSet,
  tsSetKey};
