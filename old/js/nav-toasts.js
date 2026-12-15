// ── Единая точка навигации ──────────────────────────────────────────────
// Цели поставляют источники, а не один длинный if: добавить новый вид цели —
// значит написать ещё один registerJumpSource, а не править поиск.
const jumpSources=[];
function registerJumpSource(fn){jumpSources.push(fn)}
let goSel=0,goHits=[],goNav=false;
function goNavSet(v){return goNav=v}
registerJumpSource(()=>appsShown().map(a=>({kind:"Раздел",title:appLabel(a.id),sub:i18n("Раздел консоли"),icon:"svcs",
  go(){goApp(a.id)}})));
registerJumpSource(()=>slicesFor(TREE_LAYOUTS).map(id=>({kind:"Срез",title:SLICE_SW[id]?i18n(SLICE_SW[id]):sliceLabel(id),sub:sliceLabel(id),icon:sliceIcon(id),
  go(){goApp("hw");setSlice(id)}})));
registerJumpSource(()=>sysOpts.map(o=>({kind:"Опции",title:o.n,sub:i18n("Страница опций"),icon:"svcs",goId:"opt:"+o.id,
  go(){goApp("sys");sysSet(o.id);paint()}})));
registerJumpSource(()=>SETTINGS.map(st=>({kind:"Настройка",title:i18n(st.label),
  sub:(sysOpts.find(o=>o.id===st.page)||{}).n||"",icon:"svcs",
  go(){goApp("sys");sysSet(st.page);settingHighlightSet(st.id);paint()}})));
registerJumpSource(()=>accRoles().map(r=>({kind:"Роль",title:r.n,sub:`${accRoleUsers(r.id).length} ${i18n("пользователей")}`,icon:"svcs",goId:"role:"+r.id,
  go(){goApp("acc");accGo("role:"+r.id)}})));
registerJumpSource(()=>accUsers().map(u=>({kind:"Пользователь",title:u.login,sub:u.name,icon:"svcs",goId:"user:"+u.id,
  go(){goApp("acc");accUserFind(u.id)}})));
registerJumpSource(()=>accGroupsAll().map(g=>({kind:"Группа пользователей",title:g.n,sub:`${g.src?i18n("Из каталога"):i18n("Вручную")} · ${g.members.length} ${i18n("участников")}`,icon:"svcs",goId:"ug:"+g.id,
  go(){goApp("acc");accGo("ug:"+g.id)}})));
registerJumpSource(()=>accCats().map(c=>({kind:"Каталог",title:c.n,sub:c.server,icon:"svcs",goId:"cat:"+c.id,
  go(){goApp("acc");accGo("cat:"+c.id)}})));
registerJumpSource(()=>rules.map(r=>({kind:"Правило",title:r.name,sub:i18n(r.on?(r.watch?"Только журнал":"Работает"):"Выключено"),icon:"svcs",goId:"rule:"+r.id,
  go(){goApp("rules");ruleOpen(r.id,true)}})));
registerJumpSource(()=>learnShown()?learnTopics().flatMap(tp=>tp.chapters.map(c=>({kind:"Обучение",title:i18n(c.title),sub:i18n(tp.title),icon:"svcs",goId:`learn:${c.id}`,go(){learnLink(c.id)}}))):[]);
registerJumpSource(()=>logCats.map(c=>({kind:"Журнал",title:c.n,sub:i18n("Категория журнала"),icon:"svcs",goId:"log:"+c.id,
  go(){goApp("log");logGo(c.id)}})));
registerJumpSource(()=>{                          // закладки выбранного объекта
  const f=find(sel);if(!f)return[];
  return tabsFor(f.n).map(([id,label])=>({kind:"Закладка",title:i18n(label),sub:locName(f.n),icon:f.n.type,
    go(){goApp("hw");tabSet(id);paint()}}));
});
registerJumpSource(()=>favs.map((f,i)=>({  // избранное — тоже цели перехода
  kind:"Избранное",title:f.name,sub:find(f.id)?sliceLabel(f.slice):i18n("удалён"),
  icon:f.type||"camera",goId:f.id,go(){goFav(i)}})));
registerJumpSource(()=>{                          // объекты дерева
  // То, что уже в избранном, не двоится: ярлык ведёт точнее.
  const out=[];
  walkAll(n=>{if(handOf(n,"det")||isFav(n.id))return;out.push(jumpNodeTarget(n))});
  flatFolders().forEach(f=>{if(!isFav(f.id))out.push(jumpNodeTarget(f))});
  arch.forEach(a=>{if(!isFav(a.id))out.push(jumpNodeTarget(a))});
  return out;
});
function jumpNodeTarget(n){
  const kind=handOf(n,"folder")?"Папка":n.type==="archive"?"Хранилище":n.type==="vol"?"Том":LB[n.type]||i18n("Объект");
  const sub=handOf(n,"folder")?folderFullName(n.id)
    :n.type==="archive"?(archServer(n)?locName(archServer(n)):`${i18n("Сетевое")} · ${locName(archDomain(n))}`)
    :n.type==="vol"?locName(archById(n.archId))
    :handOf(n,"domain")||handOf(n,"server")||n.type==="unalloc"?i18n("Инфраструктура")
    :(()=>{const fd=firstFolderOf(n.id);return fd?folderPathName(fd.id):i18n("Без папки")})();
  // Тип в сопоставление не идёт: дерево по нему не ищет, и слово «камера»
  // высыпало бы в список все камеры разом — рядом с деревом, где они и стоят.
  return{kind,title:locName(n),sub,icon:n.type,goId:n.id,skipKind:true,extra:[n.short,n.ip,n.vendor,n.model,schemaSearchText(n)].filter(Boolean).join(" "),
    go(){jumpToNode(n)}};
}
// Переход из поиска сбрасывает фильтры: иначе цель, ради которой сюда шли,
// молча не покажется. О сбросе говорим, а не делаем втихую.
function jumpToNode(n){
  const wasFiltered=hasActiveFilters(),headWas=`${app}|${slice}|${group()}`;
  if(wasFiltered)clearGearFilters();
  goApp("hw");
  if(!handOf(n,"domain")&&!handOf(n,"server")&&n.type!=="unalloc"&&!handOf(n,"folder")&&n.type!=="archive"&&n.type!=="vol"){
    const k=treeKind(n);
    if(k&&!inSlice(n))sliceSet(k==="sys"?"srv":k);
    syncViews();
  }
  // В дереве среза «Детекторы» нет строк камер: переход к камере ведёт туда, где её строка есть
  if(handCam(n)&&slice==="det"){sliceSet("cam");syncViews()}
  if(handOf(n,"det")&&!n.builtin&&slice!=="all"&&slice!=="det"){sliceSet("det");syncViews()}
  if(handOf(n,"det")&&n.builtin&&slice!=="all"&&slice!=="cam"&&slice!=="det"){sliceSet("cam");syncViews()}
  if((n.type==="archive"||n.type==="vol")&&!["all","cam","srv","arch"].includes(slice)){sliceSet("srv");syncViews()}
  if(handOf(n,"server")&&group()!=="server"&&sliceGroups().includes("server"))setGroupAll("server");
  if(handOf(n,"folder")&&group()!=="folder"&&sliceGroups().includes("folder"))setGroupAll("folder");
  treeKeepQ(n.id);treeMatchCache.clear();searchMatchCache.clear();
  treeOpenFollow();
  selSet(n.id);selCtxSet(null);tabSet(archSliceTab(n)||tabKeep(n));setD(false);expandTo(n.id);archSliceOpen(n);
  // Найденный контейнер раскрывается со всем содержимым: искали его целиком.
  expandSubtree(n);
  pushRecent(n.id);
  // paint не перерисовывает шапку дерева: срез и «Папки» должны показать, куда пришли. До revealSel: он прокручивает к строке.
  // Шапку и дерево рисует сама paint (aside вместо отдельной перерисовки дерева): дерево перехода рисуется один раз
  const done=revealPlan();
  if(headWas!==`${app}|${slice}|${group()}`)_lastAppSet(null);
  paint();revealSel(done);hwFlashLanding();
  if(wasFiltered)toast(i18n("Консоль сбросила фильтры, чтобы показать результаты поиска"));
}
function expandSubtree(n){
  if(handOf(n,"folder")){folderPath(n.id).forEach(f=>open.add(f.id));(function w(f){open.add(f.id);(f.folders||[]).forEach(w)})(n);return}
  if(handOf(n,"domain")){open.add(n.id);(n.servers||[]).forEach(s=>open.add(s.id));return}
  if(handOf(n,"server")){open.add(n.id);serverArchives(n.id).forEach(a=>open.add(a.id));return}
  if(n.type==="archive"){open.add(n.id);return}
  open.add(n.id);
}
// Список поиска в шапке собирает цели из всего кэша: первая папка объекта — по карте «объект → первая папка» на весь
// вызов (jumpMemo), а не перебором всех папок на каждый объект
let jumpMemo=null;
function goTargets(){
  const out=[];
  jumpMemo={};
  try{jumpSources.forEach(src=>{try{out.push(...src())}catch(e){}})}finally{jumpMemo=null}
  return out;
}
// Первая папка объекта в порядке обхода папок — то же, что foldersOfDevice(id)[0] без памяти отрисовки
function firstFolderOf(id){
  if(!jumpMemo||findMemo)return foldersOfDevice(id)[0];
  if(!jumpMemo.first){
    const m=jumpMemo.first=new Map();let i=0;
    walkFolders(fd=>{const at=i++;fd.items.forEach(x=>{if(!m.has(x))m.set(x,{fd,at})})});
  }
  let best=null,f=find(id);
  while(f){const e=jumpMemo.first.get(f.n.id);if(e&&(!best||e.at<best.at))best=e;f=f.p?find(f.p.id):null}
  return best?.fd;
}
// Поле поиска одно на всё окно: ввод сразу сужает дерево, а списком выдаётся
// то, чего сужение не покажет, — разделы, настройки, объекты других срезов.
// Два поля рядом заставляли выбирать между «отфильтровать» и «перейти» ещё до
// того, как человек начал печатать.
function goInput(v){
  setTreeQ(v);
  goSearch(v);
}
// Набор в поле — после паузы (typeLater): буква видна сразу, дерево и список — через TYPE_PAUSE_MS после последней
// клавиши. До тех пор на месте прежний результат. Пустое поле — сразу. Вызов goInput из кода и сценариев — тоже сразу
function goType(v){
  const q=String(v||"");
  goNav=false;                                    // Enter не выберет строку прежнего списка
  document.getElementById("goClear")?.classList.toggle("hide",!q.trim());
  typeLater("gq",late=>goTypeRun(late,q),!q.trim());
}
function goTypeRun(late,v){
  if(!late){goInput(v);return}
  if(typeAtPause&&goTypeSoon(v))return;
  setTreeQ(v);
  // Пока ждали паузы, человек ушёл из поля (клик мимо, Tab): дерево сужено, список прежнего текста убираем
  if(document.activeElement?.id==="gq")goSearch(v);else goClose();
}
// Пауза в наборе кончилась, и поиск дерева начинает новый проход волн (filtSync). Дерево — в кадр (renderTreeSoon), а не
// сразу: раньше setTreeQ сразу рисовал дерево по кэшу, а первая страница встроенного сервера приходила через миллисекунды,
// в той же задаче, и дерево рисовалось снова — уже найденным. Первую отрисовку (на large — 150 мс, тысячи строк) никто не
// видел. Теперь проход начинается до отрисовки: страница пришла раньше кадра — дерево рисуется один раз, найденным. Кадр
// раньше страницы (сервер по сети) — рисуется то же дерево по кэшу, что рисовал setTreeQ (fs.pre, treePaint), и итог
// приходит следом, как раньше. Шапка фильтра — сразу, как у setTreeQ. Список под полем — после перерисовки дерева: он
// не повторяет того, что стоит в дереве (treeShownKeys). Клавиша в поле до кадра дорисовывает сразу (goKey). Иначе —
// без нового прохода, отбор ассистента — как раньше, сразу
let goSoonV=null;
function goTypeSoon(v){
  treeQSet(v);if(!/^\d+$/.test(v.trim()))strictIdSearchSet(false);
  const key=filtKeyNow();
  if(!key||key===(fs?.key||"")||asstPick)return false;
  const prev=fs,inGq=document.activeElement?.id==="gq";
  searchMatchCache.clear();updateFiltChrome();
  filtSync();
  if(fs&&fs!==prev)fs.pre={old:prev};
  // Сетевой поиск списка ждёт свои 250 мс от последней клавиши, а не от перерисовки (goNet)
  if(inGq)goNet(v.trim(),TYPE_PAUSE_MS);
  goSoonV=v;
  renderTreeSoon(()=>{
    if(goSoonV!==v)return;
    goSoonV=null;
    if(treeQ!==v)return;                          // запрос уже сменили (крестик, Esc, переход): список не нужен
    if(document.activeElement?.id==="gq")goSearch(v);else goClose();
  });
  return true;
}
function goSoonFlush(){if(goSoonV!=null)renderTreeFlush()}
// Что дерево уже показало — по самим строкам: у объектов ключ перехода равен
// data-pick, у списков разделов — data-go.
function treeShownKeys(){
  const keys=new Set();
  document.querySelectorAll("#tree .n[data-pick]").forEach(el=>keys.add(el.dataset.pick));
  document.querySelectorAll("#tree [data-go]").forEach(el=>keys.add(el.dataset.go));
  return keys;
}
// В шапке ищется кэш, а затем один запрос к серверу: найденное попадает в кэш и в список
// Запрос — через 250 мс от последней клавиши: waited — сколько из них уже прошло (пауза набора, goTypeSoon). Таймер,
// заведённый для того же текста, не переносится: повторный вызов списка (goSearch после перерисовки) его не откладывает
let goNetT=0,goNetQ="",goNetFor="";
function goNetQSet(v){return goNetQ=v}
function goNet(q,waited=0){
  if(goNetT&&goNetFor===q)return;
  clearTimeout(goNetT);goNetT=0;
  if(q.length<2||q===goNetQ||!can("listUnits"))return;
  goNetFor=q;
  goNetT=setTimeout(async()=>{
    goNetT=0;goNetQ=q;
    try{
      // Только устройства, как /devices базы: инфраструктура (хранилища, тома, серверы, папки) не делит с ними 20 мест
      const kind=[...KINDS.keys()].filter(k=>!INFRA_SCREENS.has(handScreen(k))).join(",");
      if(!kind)return;
      const r=await API.get("/units",{q,kind,limit:20});
      if(!r.items.length)return;
      await hwEnsure(r.items.map(x=>x.parentId),true);
      hwAddFound(r.items);
      const inp=document.getElementById("gq");
      if(inp&&inp.value.trim()===q&&document.getElementById("gopop")?.classList.contains("open"))goSearch(q);
    }catch(e){}
  },Math.max(0,250-waited));
}
function goSearch(v){
  goNet(String(v||"").trim());
  const pop=document.getElementById("gopop"),list=document.getElementById("goList");if(!pop)return;
  const q=String(v||"").trim();
  goSel=0;goNav=false;
  if(!q){                                         // просто клик — недавнее и разделы
    // Избранное первым: это то, куда возвращаются чаще всего.
    const fav=favs.slice(0,6).map((f,i)=>({kind:"Избранное",title:f.name,
      sub:find(f.id)?sliceLabel(f.slice):i18n("удалён"),icon:f.type||"camera",go(){goFav(i)}}));
    const favIds=new Set(favs.map(f=>f.id));
    const rec=recent.filter(id=>!favIds.has(id)).map(id=>{const f=find(id);return f?jumpNodeTarget(f.n):null}).filter(Boolean).slice(0,6);
    const apps=appsShown().map(a=>({kind:"Раздел",title:appLabel(a.id),sub:i18n("Раздел консоли"),icon:"svcs",go(){goApp(a.id)}}));
    goHits=[...fav,...rec,...apps];
    let i=0;
    const sect=(head,list)=>list.length?`<div class="gohead">${head}</div>`+list.map(t=>goRowHtml(t,i++,"")).join(""):"";
    list.innerHTML=sect(i18n("Избранное"),fav)+sect(i18n("Недавние"),rec)+sect(i18n("Разделы"),apps);
    pop.classList.add("open");return;
  }
  const shown=mainFull?new Set():treeShownKeys();
  const idFilter=/^\d+$/.test(q)&&!strictIdSearch?[{
    kind:"Фильтр",title:i18n("Фильтр строго по id"),sub:`ID = ${q}`,icon:"search",keepQuery:true,
    go(){applyStrictIdFilter(q)}
  }]:[];
  const qw=queryWords(q);
  const targets=goTargets().filter(t=>{
    if(t.goId&&shown.has(t.goId))return false;   // это уже стоит в дереве
    const fields=[t.title,t.sub,t.skipKind?"":t.kind,t.extra].filter(Boolean);
    return qw.some(words=>matchWords(words,fields));
  }).slice(0,40);
  // Строка ассистента — выше результатов и своим видом. Enter без выбора строки — тоже ассистенту
  const assist=can("feature:assist");
  const askHit=assist?[{ask:true,title:q,keepQuery:true,go(){asstFromSearch()}}]:[];
  goHits=[...askHit,...idFilter,...targets];
  // Во весь экран дерева нет, и отчитываться за него нечем: там список — всё,
  // что у запроса есть.
  const inTree=mainFull?0:(app==="hw"?countFiltered():shown.size);
  // Всё найденное уже в дереве — список не открываем: он бы закрыл собой ровно
  // то, ради чего запрос набирали.
  if(!goHits.length&&inTree){goClose();return}
  const head=inTree?`<div class="gohead gohead-tree"><span>${i18n("В дереве:")} ${inTree}</span><span class="gonote">${i18n("Enter — остаться в дереве")}</span></div>`:"";
  const skip=askHit.length;
  list.innerHTML=askHit.map((t,i)=>goRowHtml(t,i,"")).join("")+idFilter.map((t,i)=>goRowHtml(t,i+skip,"")).join("")+head+(targets.length
    ?`<div class="gohead">${i18n("Не в дереве:")} ${targets.length}</div>`+targets.map((t,i)=>goRowHtml(t,i+idFilter.length+skip,q)).join("")
    :inTree?"":`<div class="gohead">${i18n("Ничего не найдено")}</div>`);
  pop.classList.add("open");
}
function goRowHtml(t,i,q){
  if(t.ask)return`<div class="gores goask ${i===goSel&&goNav?"on":""}" id="goAsk" data-i="${i}" ${onEv("mousedown",onEv.prevent,["goPick",i])}>
    ${lu("message-square")}<div class="gomain"><div class="gott">${i18n("Спросить ассистента")}</div><div class="gosub">${escHtml(t.title)}</div></div>
    <span class="gokind">${i18n("Новый разговор")}</span></div>`;
  return`<div class="gores ${i===goSel?"on":""}" data-i="${i}" ${onEv("mousedown",onEv.prevent,["goPick",i])}>
    ${ic(t.icon)}<div class="gomain"><div class="gott">${hlText(t.title,q)}</div><div class="gosub">${hlText(t.sub||"",q)}</div></div>
    <span class="gokind">${escHtml(i18n(t.kind))}</span></div>`;
}
function goPick(i){
  const t=goHits[i];if(!t)return;
  typeDrop("gq");                                 // набранное после списка уже не применится поверх перехода
  goClose();
  // Переход запрос исчерпал: оставленный фильтр сузил бы дерево там, куда
  // только что пришли.
  if(!t.keepQuery){
    treeQSet("");strictIdSearchSet(false);searchMatchCache.clear();
    const inp=document.getElementById("gq");if(inp)inp.value="";
  }
  hwJumpFlashSet(true);
  t.go();
  hwJumpFlashSet(false);
  updateFiltChrome();
}
function goClose(){
  document.getElementById("gopop")?.classList.remove("open");
}
// Строка уже в фокусе, окно скрыто кликом мимо или Esc: фокус не придёт, список возвращает клик
function goClick(v){
  if(!document.getElementById("gopop")?.classList.contains("open"))goSearch(v);
}
function goKey(e){
  // Дерево и список после паузы ждут кадра (goTypeSoon): клавиша работает с уже нарисованными
  goSoonFlush();
  // Стрелки ходят по свежему списку: набранное, что ждёт паузы, применяется сразу
  if(e.key==="ArrowDown"||e.key==="ArrowUp")typeFlush("gq");
  const pop=document.getElementById("gopop"),open_=pop&&pop.classList.contains("open");
  if(e.key==="ArrowDown"||e.key==="ArrowUp"){
    if(!open_)return;                             // список закрыт — стрелки ведут по дереву
    e.preventDefault();
    goSel=goNav?Math.max(0,Math.min(goHits.length-1,goSel+(e.key==="ArrowDown"?1:-1))):0;
    goNav=true;
    [...pop.querySelectorAll(".gores")].forEach(el=>el.classList.toggle("on",+el.dataset.i===goSel));
    pop.querySelector(".gores.on")?.scrollIntoView({block:"nearest"});
    return;
  }
  // Строку из списка выбирают стрелками — тогда Enter туда и ведёт. Без выбора набранное при ассистенте — новый
  // разговор с ним, что бы ни нашёл поиск (слово владельца, 3ed4962). Без ассистента Enter значит «набранное — фильтр»:
  // список уходит, дерево остаётся сужённым, и стрелки уже ходят по нему.
  // Набранное, что ждёт паузы, Enter применяет сразу. Кроме входа к ассистенту: он запрос поиска снимает, и искать
  // по дереву перед этим незачем
  if(e.key==="Enter"){
    e.preventDefault();
    if(open_&&goNav){goPick(goSel);return}
    if(e.target.value.trim()&&can("feature:assist")){typeDrop("gq");asstFromSearch();return}
    typeFlush("gq");
    goClose();e.target.blur();
    return;
  }
  if(e.key==="Escape"){
    // Шагами: список, потом фильтр. Разом гасить оба — значит отнять сужение у
    // того, кто просто убирал подсказки с глаз.
    e.preventDefault();e.stopPropagation();
    const inp=document.getElementById("gq");
    // Набранное ещё ждало паузы — первый шаг тот же, что после поиска: дерево сужено набранным, списка нет
    if(typeDrop("gq")){setTreeQ(inp?.value||"");goClose();return}
    if(open_){goClose();return}
    if(inp&&inp.value){clearTreeQ();return}
    inp&&inp.blur();
  }
}
// Escape снимает верхний слой и останавливается: гасить всё разом означало
// закрыть заодно то, к чему человек как раз возвращался.
// Слои Escape: escapeLayer закрывает первый открытый. Место слоя задаёт приоритет pr (меньше — раньше), а не порядок
// файлов: слой другого файла добавляет escLayerAdd(pr, слой…) при старте (onStart). Занято: 10 выбор пути, 20 окно
// «Указать на карте», 250 окна «Доступа», 1550 рисование в окне детектора
const ESC_LAYERS=[
  // окно подтверждения лежит поверх мастера, а выпадающее меню мастера — под ним,
  // но раньше самого мастера
  {pr:100,is:()=>document.getElementById("bmodal")?.classList.contains("open")&&!(document.querySelector("#bmodal .dc-box")&&(document.getElementById("confirm")?.classList.contains("open")||schDlgIsOpen())),off:bmBackdrop},
  {pr:200,is:()=>document.getElementById("confirm")?.classList.contains("open"),off:closeConfirm},
  {pr:300,is:()=>!!schCopyLayer(),off(){const e=schCopyLayer();e.copy=null;schRepaint(e.k)}},
  {pr:400,is:()=>schDlgIsOpen(),off:()=>schDlgCancel()},
  {pr:500,is:()=>wizOpen()&&wizd?.mode==="device-add"&&(wizd.csvFiltPop||wizd.modePop||wizd.devFieldsPop),
   off(){wizd.csvFiltPop=wizd.modePop=wizd.devFieldsPop=false;wizd.tplFilter="";renderDeviceWizard()}},
  // Колонка фильтра «В сети» — после меню: Esc закрывает её плавно, как воронка
  {pr:600,is:()=>wizOpen()&&wizd?.mode==="device-add"&&wizd.devFiltPop&&!wizd.devFiltClosing,off:()=>toggleDeviceFiltPop()},
  {pr:700,is:wizOpen,off(){}},   // окно создания долго заполнять: случайный Escape его не закрывает
  {pr:800,is:()=>document.getElementById("jump")?.classList.contains("open"),off:closeJump},
  {pr:900,is:()=>document.getElementById("tctx")?.classList.contains("open"),off:closeTreeCtx},
  {pr:1000,is:()=>document.getElementById("upop")?.classList.contains("open"),off:closeUserMenu},
  {pr:1100,is:()=>filtPop,off:()=>closeFiltPop()},
  {pr:1200,is:()=>domainPop,off:()=>closeDomainPop()},
  {pr:1300,is:()=>PROMPT.open,off:()=>promptPanel(false)},
  {pr:1400,is:()=>document.getElementById("gopop")?.classList.contains("open"),
   off(){goClose();document.getElementById("gq")?.blur()}},
  // Панель ассистента закрывает Esc только из неё самой: ход и разговор живут дальше
  {pr:1500,is:()=>asstDockOpen&&!!document.activeElement?.closest?.("#asstDock"),off(){asstHist?asstHistToggle():asstClose()}},
  // Список убран, а дерево осталось сужённым — Esc снимает и сужение.
  {pr:1600,is:()=>!!treeQ.trim(),off(){clearTreeQ()}},
  {pr:1700,is:()=>treeSel.size>1,off:clearTreeSel},
  {pr:1800,is:()=>selMode,off:()=>setSelMode(false)},
  {pr:1900,is:()=>mainFull,off:()=>setMainFull(false)}
];
// Слои одного вызова — в своём порядке, после слоёв с тем же pr
function escLayerAdd(pr,...ls){for(const l of ls){l.pr=pr;const i=ESC_LAYERS.findIndex(x=>x.pr>pr);ESC_LAYERS.splice(i<0?ESC_LAYERS.length:i,0,l)}}
function wizOpen(){return!!document.getElementById("wiz")?.classList.contains("open")}
function escapeLayer(){
  const l=ESC_LAYERS.find(x=>{try{return x.is()}catch(err){return false}});
  if(l)l.off();
}
function closeJump(){document.getElementById("jump").classList.remove("open")}
function jumpType(){typeLater("jq",jumpList,!(document.getElementById("jq")?.value||"").trim())}
function jumpList(){const q=(document.getElementById("jq")||{value:""}).value.toLowerCase(),list=document.getElementById("jlist");if(!list)return;
  if(!q){list.innerHTML=`<div class="srh">Недавние</div>`+recent.map(id=>{const f=find(id);if(!f)return"";const top=jumpScope(f.n);
    return `<div class="res" ${onEv("click",["jumpTo",`${id}`])}><span>${treeIconHtml(f.n)}</span><div style="flex:1;min-width:0"><div>${f.n.name}</div><div class="pth">${handOf(f.n,"domain")||f.n.type==="unalloc"?LB[f.n.type]:`${top.name} · ${LB[f.n.type]}`}</div></div></div>`}).join("")||`<div class="sub" style="padding:12px">Начните вводить имя…</div>`;return}
  const r=[];walkAll(n=>{if(handOf(n,"det"))return;const hay=[n.short,n.name,n.ip,n.vendor,n.model,LB[n.type],n.subtype&&IPSUB[n.subtype]].filter(Boolean).join(" ").toLowerCase();if(hay.includes(q))r.push(n)});
  list.innerHTML=`<div class="srh">${r.length} результатов</div>`+r.slice(0,40).map(n=>{const top=jumpScope(n),p=path(n.id).slice(0,-1).map(x=>x.name).join(" / ");
    return `<div class="res" ${onEv("click",["jumpTo",`${n.id}`])}><span>${treeIconHtml(n)}</span><div style="flex:1;min-width:0"><div>${!handOf(n,"server")&&n.short!=null&&n.short!==""?`${n.short}. `:""}${n.name}</div><div class="pth">${handOf(n,"domain")||n.type==="unalloc"?LB[n.type]:`${top.name}${p?" / "+p:""} · ${LB[n.type]}`}</div></div></div>`}).join("")}
// ── Тосты — стопка по образцу кита (§2.15b) ─────────────────────────────────
// Сообщения стоят по центру над содержимым, новое — внизу. Видны два новых, остальные — строкой «ещё N».
// Тот же текст не плодит тост: у существующего растёт счётчик «×N», отсчёт 2 с идёт заново, и тост
// встаёт вниз, как новый. Самый новый тост несёт id="tt": тесты и подсказки читают его. Тост с отсчётом
// («Отложенное удаление») — отдельный элемент .ttu; стопка стоит над ним (CSS: body:has(.ttu) #tst).
const TOAST_MS=2000,TOAST_SHOWN=2,toastList=[];
function toastHost(){
  // Проигрыватель на весь экран или на всё окно: стопка — внутри него и поверх, иначе её не видно
  const fs=document.fullscreenElement||document.querySelector("#main .vw-player.vw-max");
  let h=document.getElementById("tst");
  if(!h){h=document.createElement("div");h.id="tst";h.setAttribute("role","status");h.setAttribute("aria-live","polite")}
  const par=fs||document.body;if(h.parentElement!==par)par.appendChild(h);
  h.classList.toggle("in-fs",!!fs);return h;
}
function toastDrop(t){clearTimeout(t.timer);t.el.remove();const i=toastList.indexOf(t);if(i>=0)toastList.splice(i,1);toastPaint()}
function toastPaint(){
  const h=document.getElementById("tst");if(!h)return;
  if(!toastList.length){h.remove();return}
  const hid=Math.max(0,toastList.length-TOAST_SHOWN);
  toastList.forEach((t,i)=>{t.el.hidden=i<hid;if(i===toastList.length-1)t.el.id="tt";else t.el.removeAttribute("id")});
  let more=h.querySelector(".toast-more");
  if(!hid){more?.remove();return}
  if(!more){more=document.createElement("div");more.className="toast-more";h.insertBefore(more,h.firstChild)}
  more.textContent=`${i18n("ещё")} ${hid}`;more.setAttribute("aria-label",`${i18n("Скрытые уведомления")}: ${hid}`);
}
let toast=function(msg){
  const text=i18n(msg),h=toastHost();
  let t=toastList.find(x=>x.text===text);
  if(t){t.n++;clearTimeout(t.timer);toastList.splice(toastList.indexOf(t),1);h.appendChild(t.el)}
  else{
    const el=document.createElement("div");el.className="toast-i";
    const tx=document.createElement("span");tx.className="toast-t";tx.textContent=text;el.appendChild(tx);
    t={text,n:1,el,timer:0};h.appendChild(el);
  }
  toastList.push(t);
  if(t.n>1){let c=t.el.querySelector(".toast-n");if(!c){c=document.createElement("span");c.className="toast-n";t.el.appendChild(c)}c.textContent=`×${t.n}`}
  t.timer=setTimeout(()=>toastDrop(t),TOAST_MS);
  toastPaint();
};
function toastSet(f){return toast=f}
let confirmOkCb=null,confirmCancelCb=null;
function closeConfirm(){
  const c=confirmCancelCb;
  confirmOkCb=null;confirmCancelCb=null;
  document.getElementById("confirm")?.classList.remove("open");
  if(c)c();                      // opts.onCancel: «Остаться» и закрытие окна
}
function askConfirm(title,msg,warn,okLabel,onOk,opts={}){
  ipsFaSet(null);                    // окно поверх: состояние диалога папки регистратора сюда не переходит
  document.getElementById("confirmTitle").textContent=opts.rawTitle?title:i18n(title);
  // asker — чей вопрос, строкой над заголовком (вопрос страницы подсистемы): страница не выдаст свой вопрос за вопрос consolem
  document.getElementById("confirmAsker")?.remove();
  if(opts.asker){
    const a=document.createElement("div");a.id="confirmAsker";a.className="chead-asker";a.textContent=opts.asker;
    document.getElementById("confirmTitle").before(a);
  }
  const msgEl=document.getElementById("confirmMsg");
  if(opts.html)msgEl.innerHTML=msg;else msgEl.textContent=opts.rawMsg?msg:i18n(msg);
  document.getElementById("confirmWarn").textContent=warn?i18n(warn):"";
  document.getElementById("confirmOk").textContent=opts.rawOk?okLabel:i18n(okLabel||"Удалить");
  document.getElementById("confirmCancel").textContent=i18n(opts.cancelLabel||"Отменить");
  // noCancel — сообщение с одним действием (сессия закрыта): отменять нечего
  document.getElementById("confirmCancel").style.display=opts.noCancel?"none":"";
  confirmOkCb=onOk;confirmCancelCb=opts.onCancel||null;
  // Удаление подтверждают числом: сколько объектов удалится. Кнопку не нажать
  // по привычке — сначала надо прочитать, что именно пропадёт.
  const ok=document.getElementById("confirmOk");
  document.getElementById("confirmCount")?.remove();
  ok.disabled=!!opts.okOff;ok.dataset.tip=opts.okOff?i18n(opts.okOff):"";
  if(opts.typeCount!=null){
    const k=String(opts.typeCount);
    const w=document.createElement("div");w.id="confirmCount";w.className="confirm-count";
    // countLabel — подпись поля у команды, которая ничего не удаляет (формат, сброс): «удаляемых объектов» там неправда
    w.innerHTML=`<label for="confirmCountInp">${i18n(opts.countLabel||"Чтобы подтвердить, ввести число удаляемых объектов")}: <b>${k}</b></label>
      <input id="confirmCountInp" inputmode="numeric" autocomplete="off">`;
    document.querySelector("#confirm .cbody").appendChild(w);
    const inp=w.querySelector("input");
    ok.disabled=true;
    inp.oninput=()=>{const hit=inp.value.trim()===k;ok.disabled=!hit;w.classList.toggle("ok",hit)};
    inp.onkeydown=e=>{if(e.key==="Enter"&&!ok.disabled){e.preventDefault();runConfirmOk()}};
  }
  document.getElementById("confirm").classList.add("open");
  // Вопрос страницы подсистемы (asker): фокус — на «Отменить», а не в поле числа. Иначе страница выбирает момент вызова,
  // и нажатия, которые человек печатал в её поле («1», Enter), подтвердят команду без чтения диалога
  if(opts.asker)setTimeout(()=>document.getElementById("confirmCancel")?.focus(),40);
  else if(opts.typeCount!=null)setTimeout(()=>document.getElementById("confirmCountInp")?.focus(),40);
}
function missingDeviceCredentials(r){
  // GB/T28181: логин и пароль драйвер не берёт — устройство включено сразу; так же модель, у которой ветка схемы скрыла логин и пароль
  if((r.type||"camera")==="camera"&&isGbtVendor(r.vendor))return false;
  if(modelNoCreds(r))return false;
  return!r.user||r.user==="Авто"||!r.pass;
}
function runConfirmOk(){
  if(document.getElementById("confirmOk")?.disabled)return;
  const cb=confirmOkCb;
  confirmCancelCb=null;
  closeConfirm();
  if(cb)cb();
}
function setD(v){
  dirtySet(v);
  // В «Оборудовании» любая правка карточки — черновик: она применяется через
  // план, как правка выборки. Черновик начинается с первой правки открытого
  // объекта; снимок «до» снят при показе карточки.
  if(v&&app==="hw"&&cardBase&&cardBase.id===sel&&!(bulkActive()&&!bulkPeek)){
    if(!cardDraft)cardDraftSet({id:sel,snap:cardBase.snap,folders:cardBase.folders,fields:{}});
    cancelAnimationFrame(cardFootRaf);cardFootRafSet(requestAnimationFrame(cardFootRefresh));
  }
}
const appSel={dev:null,srvs:"d1"};
// Раздел, которого система не объявила (appVisible), не открывается ни одним путём: ссылкой, поиском, переходом к объекту.
// Ответ — открыт ли раздел: false — не объявлен или ждёт ответа о черновике правила
function setApp(a){
  if(!appVisible(a==="dev"||a==="srvs"?"hw":a)){
    if(!appVisible(app)){appEnsureShown();paint()}   // открытый раздел тоже скрыт (403 на права) — к первому видимому
    return false;
  }
  // Уход из «Автоматизации»: черновик правила остаётся; вопрос — только о черновике расписания
  if(app==="rules"&&a!=="rules"&&ruleGuard(()=>setApp(a),undefined,true))return false;
  const was=app;
  domainPopSet(false);
  if(a==="dev"||a==="srvs"){                 // старые адреса разделов
    sliceSet(a==="srvs"?"srv":"cam");syncViews();a="hw";
  }
  if(a==="hw"&&!find(sel))selSet(domains[0]?.id||sel);
  // Вход в «Автоматизацию» без выбранного правила (его удалили, ничего не выбирали) открывает «Обзор».
  if(a==="rules"&&was!=="rules"&&!ruleSpecial(rule)&&!rules.some(r=>r.id===rule))ruleSet("overview");
  // Черновик правила ждал в другом разделе — вход открывает его правило, а не то, что запомнил шаг истории
  if(a==="rules"&&was!=="rules"&&ruleDraft&&rule!==ruleDraft.id&&!ruleSpecial(rule)&&ruleDiffLive().length)ruleSet(ruleDraft.id);
  appSet(a);
  closeUserMenu();
  sectionLoad(a);
  paint();
  // Ссылка из другого раздела («Автоматизация» в карточке детектора) — место прихода моргает.
  if(a==="rules"&&was!=="rules"&&ruleFromLink())ruleFlashLanding();
  return true;
}
// Переход в раздел по ссылке и поиску по разделам: охрана — в setApp
function goApp(a){return setApp(a)}
// Что читается при заходе в раздел. Раздел рисуется сразу, данные дописываются
function sectionLoad(a){
  const again=()=>{if(app===a)paint()};
  if(a==="rules"&&!autoFullP)autoFull().then(again).catch(e=>toast(problemText(e)));
  if(a==="log"&&!logLoaded)journalLoad().then(again);
  // Журнал перечитывается при каждом заходе: период «за 24 часа» отсчитывается от «сейчас»
  if(a==="log"&&pjRes)pjRes.key=null;
  if(a==="sys"&&!licLoaded)licLoad().then(again);
  if(a==="acc"&&!accShown)accLoad().then(again);
  if(a==="exp")Promise.all([expLoad(),expRefEnsure()]).then(again);
}
function toggleUserMenu(e){
  e.stopPropagation();
  const pop=document.getElementById("upop"),btn=document.getElementById("ubtn");
  const open=!pop.classList.contains("open");
  pop.classList.toggle("open",open);btn.classList.toggle("on",open);btn.setAttribute("aria-expanded",open?"true":"false");
  if(open){
    placeUserMenu();
    document.addEventListener("mousedown",onUserOutside);
    window.addEventListener("resize",placeUserMenu);
  }else closeUserMenu();
}
function placeUserMenu(){
  const pop=document.getElementById("upop"),btn=document.getElementById("ubtn");
  if(!pop?.classList.contains("open")||!btn)return;
  const r=btn.getBoundingClientRect(),pad=8;
  pop.style.left=Math.max(pad,Math.min(r.left,window.innerWidth-pop.offsetWidth-pad))+"px";
  pop.style.top=Math.max(pad,r.top-pop.offsetHeight-pad)+"px";
}
function closeUserMenu(){
  const pop=document.getElementById("upop"),btn=document.getElementById("ubtn");
  if(!pop)return;pop.classList.remove("open");btn?.classList.remove("on");btn?.setAttribute("aria-expanded","false");
  document.removeEventListener("mousedown",onUserOutside);
  window.removeEventListener("resize",placeUserMenu);
}
function onUserOutside(e){if(!document.getElementById("umenu")?.contains(e.target))closeUserMenu()}
function toggleTheme(){setTheme(document.documentElement.dataset.theme==="light"?"dark":"light")}
function setTheme(v){
  document.documentElement.dataset.theme=v==="light"?"light":"dark";
  try{localStorage.setItem("kit-theme",v==="light"?"light":"dark")}catch(e){}
  const sel=document.getElementById("themeSel");if(sel)sel.value=v==="light"?"light":"dark";
  if(suiFrame?.ready)suiPost("theme",{theme:suiTheme()});
}
// Нагрузка показывается на странице своего сервера, а не в шапке: там она
// подписана именем сервера и не опрашивается, пока её никто не смотрит.
function syncHeaderLoad(){}
// Запрос один на все разделы — тот, что набран в шапке.
// Отбор ассистента сужает дерево, как запрос: дерево фильтрует по q. Пустой запрос при отборе — метка, а не слово
const ASST_Q="\u0000asst";
function qval(){const q=treeQ.trim().toLowerCase();return!q&&asstPick&&fs?.pick?ASST_Q:q}
function escHtml(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[c]))}
function fieldText(n,fieldId){
  if(fieldId==="name")return n.name||"";
  if(fieldId==="short")return n.short!=null?String(n.short):"";
  if(fieldId==="id")return deviceIdentifierValue(n);
  if(fieldId==="ip")return n.ip||(handCam(n)&&ipsrvOwnerNode(n)?.ip)||"";
  if(fieldId==="vendor")return n.vendor||"";
  if(fieldId==="model")return n.model||"";
  // Поле x-search вида по схеме — из свойств узла
  const v=isSchemaNode(n)?n.props?.[fieldId]:undefined;
  if(v!=null&&!schemaOf(n)?.properties?.[fieldId]?.writeOnly)return Array.isArray(v)?v.join(" "):String(v);
  return"";
}
function searchScopeFields(){return strictIdSearch?["id"]:searchFields.size?[...searchFields]:SEARCH_FIELDS.map(([id])=>id)}
// Один движок на дерево, списки, таблицы и строку в шапке. Три вещи, которые
// оператор делает не задумываясь, и каждая ломала прежний поиск: пишет в
// другом регистре, путает ё и е, набирает слова не в том порядке и из разных
// полей («вход главный»), а иногда просто забывает переключить раскладку.
const LAYOUT_RU="йцукенгшщзхъфывапролджэячсмитьбю.ё";
const LAYOUT_EN="qwertyuiop[]asdfghjkl;'zxcvbnm,./`";
const LAYOUT_MAP=(()=>{const m={};for(let i=0;i<LAYOUT_EN.length;i++)m[LAYOUT_EN[i]]=LAYOUT_RU[i];return m})();
function normText(v){return String(v??"").toLowerCase().replace(/ё/g,"е")}
function fromWrongLayout(q){
  let out="",touched=false;
  for(const ch of q){const m=LAYOUT_MAP[ch];if(m){out+=m;touched=true}else out+=ch}
  return touched?out:"";
}
// Варианты запроса: как набрали и как это читается в другой раскладке.
function queryVariants(q){
  const base=normText(q).trim();
  if(!base)return[];
  const alt=fromWrongLayout(base);
  return alt&&alt!==base?[base,alt]:[base];
}
function queryWords(q){return queryVariants(q).map(v=>v.split(/\s+/).filter(Boolean))}
// Слово найдено, если попало хоть в одно поле; запрос найден, когда каждое
// слово нашлось — пусть и в разных полях.
function matchWords(words,fields){
  return words.every(w=>fields.some(f=>normText(f).includes(w)));
}
// Списки разделов ищут тем же движком, что дерево: раскладка и порядок слов
// прощаются и правилу, и роли, и странице опций.
function matchesText(q,...fields){
  if(!q)return true;
  const vals=fields.filter(Boolean);
  return queryWords(q).some(words=>matchWords(words,vals));
}
function searchHitFields(n,q){
  if(!q||q===ASST_Q)return[];
  if(strictIdSearch)return String(fieldText(n,"id")).trim()===String(q).trim()?["id"]:[];
  const scope=searchScopeFields();
  const vals=scope.map(f=>fieldText(n,f));
  for(const words of queryWords(q)){
    if(!matchWords(words,vals))continue;
    // Какие поля дали попадание — по ним дерево покажет тег, если поле скрыто.
    return scope.filter((f,i)=>words.some(w=>normText(vals[i]).includes(w)));
  }
  return[];
}
function matchesSearch(n,q){
  if(q===ASST_Q)q="";
  if(fs?.pick)return!typeIn(n,HW_NOT_DEVICE)&&fs.hits.has(n.id)&&(!q||searchHitFields(n,q).length>0);
  if(fs&&!typeIn(n,HW_NOT_DEVICE))return!q||fs.hits.has(n.id);
  return!q||searchHitFields(n,q).length>0;
}
function hlText(text,q){
  if(q===ASST_Q)q="";
  const src=String(text??"");
  if(!q||!src)return escHtml(src);
  const hay=normText(src);
  // Собираем непересекающиеся куски по каждому слову запроса: подсвечивать
  // надо все совпадения, иначе «вход главный» не покажет ни одного.
  const marks=[];
  queryWords(q).forEach(words=>words.forEach(w=>{
    if(!w)return;
    let from=0,i;
    while((i=hay.indexOf(w,from))>=0){marks.push([i,i+w.length]);from=i+w.length}
  }));
  if(!marks.length)return escHtml(src);
  marks.sort((a,b)=>a[0]-b[0]);
  const merged=[];
  marks.forEach(m=>{
    const last=merged[merged.length-1];
    if(last&&m[0]<=last[1])last[1]=Math.max(last[1],m[1]);else merged.push([...m]);
  });
  let out="",pos=0;
  merged.forEach(([a,b])=>{out+=escHtml(src.slice(pos,a))+`<mark>${escHtml(src.slice(a,b))}</mark>`;pos=b});
  return out+escHtml(src.slice(pos));
}
function displayNameHtml(n,q){
  const qName=q&&!strictIdSearch&&(!searchFields.size||searchFields.has("name")||searchFields.has("short"))?q:"";
  // Прототип 124: имя из черновика вкладки — курсивом, имя на сервере — в подсказке
  const dn=draftNameOf(n,"name"),ds=draftNameOf(n,"short");
  const nm=dn!=null?`<i class="nm-draft" data-tip="${escHtml(`${i18n("Имя в плане. На сервере")}: «${locName(n)}»`)}">${hlText(dn,qName)}</i>`:hlText(locName(n),qName);
  const sh=ds!=null?ds:n.short;
  if(!handOf(n,"server")&&sh!=null&&sh!=="")return `${ds!=null?`<i class="nm-draft">${hlText(String(sh),qName)}</i>`:hlText(String(sh),qName)}. ${nm}`;
  return nm;
}
// Когда действует запрос или фильтр, ветки с попаданиями раскрываются сами:
// иначе результат поиска приходится искать второй раз, уже мышкой.
function autoExpand(){return!!qval()||!!typeFilts.size||!!statusFilts.size||!!asstPick}
function hasActiveFilters(){return!!domainFilter||!!typeFilts.size||!!searchFields.size||!!statusFilts.size||!!treeQ.trim()||!!asstPick}
function walkSliceObjects(fn){
  const visit=(n,p)=>{if(matchesDomain(n))fn(n,p)};
  walkAll(visit);if(slice==="arch")arch.forEach(n=>visit(n,archOwner(n)));
}
// Сервер ищет сразу по всем срезам, срез отбирает интерфейс: считаем только то, что покажем.
// В «Детекторах» считаются детекторы, как на кнопке среза, а не их камеры.
function filtHitCount(){return filtHitIds().length}
function filtHitIds(){
  if(slice!=="det")return fs.order.filter(id=>{const n=find(id)?.n;return n&&selfOrDet(n)});
  // Камера, найденная по тексту, показывает свои детекторы: они в счёт, как в detSliceHit
  const ids=new Set();
  fs.order.forEach(id=>{
    const n=find(id)?.n;if(!n||!matchesDomain(n))return;
    if(handOf(n,"det")){if(matchesStatus(n))ids.add(id)}
    else if(handCam(n)&&treeQ.trim())(n.devices||[]).forEach(d=>{if(handOf(d,"det")&&matchesStatus(d))ids.add(d.id)});
  });
  return[...ids];
}
function countFiltered(){
  if(fs&&!(fs.pick&&treeQ.trim()))return fs.pick?fs.hits.size:filtHitCount();
  const q=qval();let n=0;
  walkSliceObjects((node,p)=>{if(slice==="det"){if(matchesStatus(node)&&detSliceHit(node,p,q))n++;return}
    if(slice==="arch"&&statusFilts.size){if(node.type==="archive"&&matchesStatus(node)&&matchesSearch(node,q))n++;return}
    if(handOf(node,"det")||handOf(node,"domain")||node.type==="unalloc")return;if(selfInView(node)&&matchesSearch(node,q))n++});
  return n;
}
function filterTags(){
  const tags=[];
  [...typeFilts].forEach(id=>{const lab=((TYPE_FILTERS[slice]||[]).find(x=>x[0]===id)||[])[1]||id;tags.push({id:"type:"+id,label:i18n(lab)})});
  if(asstPick)tags.unshift({id:"asst",label:asstPickLabel()});
  if(strictIdSearch)tags.push({id:"strict-id",label:i18n("Фильтр строго по id")});
  else [...searchFields].forEach(id=>tags.push({id:"field:"+id,label:i18n(FIELD_LABELS[id]||id)}));
  // Выбранный статус уже подписан на основной кнопке.
  return tags;
}
function tagsHtml(){return filterTags().map(tag=>`<span class="ftag"${tag.id==="asst"?` id="asstTag"`:""}><span data-tip="${tag.label}">${tag.label}</span><button type="button" ${onEv("click",onEv.stop,["clearFilterTag",`${tag.id}`])} data-tip="${i18n("Снять")}">${lu("x")}</button></span>`).join("")}
// Молчаливая подмена выбранного объекта — худшее, что может сделать фильтр:
// оператор считает, что смотрит на одно, а правит другое. Поэтому выбор
// остаётся, а инспектор объясняет, почему объекта нет в дереве.
function selectionHiddenByFilter(){
  const f=find(sel);
  if(!f||!hasActiveFilters())return false;
  const n=f.n;
  if(!matchesDomain(n))return true;
  if(typeIn(n,["domain","unalloc","server","folder","archive","norec","nofolder","gpu","found","founddev"]))return false;
  return!selfInView(n)||(qval()&&!matchesSearch(n,qval()));
}
function hiddenByFilterNoteHtml(){
  if(!selectionHiddenByFilter())return"";
  return`<div class="nt" style="margin-bottom:12px">${i18n("Текущие фильтры скрывают объект. Сейчас дерево не показывает его.")}
    <button class="lk lk-act" style="margin-left:6px" ${onEv("click",["resetAllFilters"])}>${i18n("Сбросить фильтры")}</button></div>`;
}
function applyFiltersFromState(){
  treeMatchCache.clear();searchMatchCache.clear();updateFiltChrome();renderTree();gear();
}
// Шапка фильтра сразу (действие человека); ожидающая просьба шапки из очереди кадра (filtChromeSoon) поглощается
function updateFiltChrome(){
  const q=treeSoonQ;
  if(q.chrome){q.chrome=false;if(!q.tree)treeSoonClear()}
  filtChromePaint();
}
function filtChromePaint(){
  syncDomainChrome();
  const btn=document.getElementById("filtBtn"),tags=document.getElementById("filtTags"),hint=document.getElementById("filtHint");
  if(btn){
    const st=curStatus();
    btn.classList.toggle("on",filtPop||!!statusFilts.size);
    btn.setAttribute("aria-expanded",String(filtPop));
    btn.dataset.tip=statusLabel(st);
    const dot=btn.querySelector(".st-dot");if(dot)dot.className=`st-dot st-${(st||"all").split(":")[0]}`;
    const label=btn.querySelector(".ph-status-label");if(label)label.textContent=statusLabel(st);
  }
  sliceCntsPaint([...document.querySelectorAll("#aside .ph-choice[data-slice]")]);
  syncGoInput();
  if(tags)tags.innerHTML=tagsHtml();
  if(hint)filtHintPaint(hint);
}
// Поле живёт в шапке и переживает перерисовку панели, поэтому запрос ему
// возвращают отдельно: сбросить фильтры может и кнопка, и смена среза.
function syncGoInput(){
  const inp=document.getElementById("gq");
  // Пока поиск ждёт паузы, в поле набранное, а treeQ — прежний запрос: поле не трогаем
  const wait=typePending("gq");
  if(inp&&!wait&&inp.value!==treeQ)inp.value=treeQ;
  const clr=document.getElementById("goClear");
  if(clr)clr.classList.toggle("hide",!(wait?inp?.value||"":treeQ).trim());
}
function applyStrictIdFilter(q){
  if(!/^\d+$/.test(q))return;
  treeQSet(q);strictIdSearchSet(true);
  treeMatchCache.clear();searchMatchCache.clear();
  if(app!=="hw")goApp("hw");
  setMainFull(false);
  applyFiltersFromState();
}
function setTreeQ(v){treeQSet(v);if(!/^\d+$/.test(v.trim()))strictIdSearchSet(false);searchMatchCache.clear();updateFiltChrome();renderTree()}
function clearTreeQ(e){
  e&&e.stopPropagation();
  typeDrop("gq");                                 // крестик и Esc — сразу: отложенный поиск после них не придёт
  treeQSet("");strictIdSearchSet(false);
  searchMatchCache.clear();updateFiltChrome();renderTree();
  goClose();
  const inp=document.getElementById("gq");
  if(inp&&e)inp.focus();
}
function clearFilterTag(id){
  if(id==="asst"){asstPickClear();return}
  if(id==="strict-id")strictIdSearchSet(false);
  else if(id.startsWith("type:"))typeFilts.delete(id.slice(5));
  else if(id.startsWith("field:"))searchFields.delete(id.slice(6));
  applyFiltersFromState();
  if(filtPop)refreshFiltPop(true);
}
function firstMatching(){
  let hit;walkSliceObjects(n=>{if(!hit&&(!handOf(n,"det")||slice==="det")&&selfInView(n))hit=n});
  return hit;
}
function placeChoicePop(buttonId,menuId){
  const btn=document.getElementById(buttonId),pop=document.getElementById(menuId);
  if(!btn||!pop)return;
  // Прототип 39: ширина — по тексту и числам (CSS max-content), не меньше 220 и не шире окна
  pop.style.width="";
  const br=btn.getBoundingClientRect(),w=Math.min(Math.max(220,pop.offsetWidth||260),window.innerWidth-16);
  const left=Math.max(8,Math.min(Math.round(br.left),window.innerWidth-w-8));
  const h=pop.offsetHeight||160;
  let top=Math.round(br.bottom+4);
  if(top+h>window.innerHeight-8)top=Math.max(8,Math.round(br.top-h-4));
  pop.style.left=left+"px";pop.style.top=top+"px";
}
function placeFiltPop(){if(filtPop)placeChoicePop("filtBtn","filtPop")}
function placeDomainPop(){
  const button=document.getElementById("domainBtn"),menu=document.getElementById("domainPop"),rail=document.getElementById("rail");
  if(!domainPop||!button||!menu||!rail)return;
  const b=button.getBoundingClientRect(),r=rail.getBoundingClientRect(),width=Math.min(260,innerWidth-16);
  menu.style.width=width+"px";
  menu.style.left=Math.max(8,Math.min(Math.round(r.right+8),innerWidth-width-8))+"px";
  menu.style.top=Math.max(8,Math.min(Math.round(b.top),innerHeight-menu.offsetHeight-8))+"px";
}
function closeFiltPop(){if(!filtPop)return;filtPopSet(false);aside()}
function closeDomainPop(){if(!domainPop)return;domainPopSet(false);renderDomainMenu()}
function toggleFiltPop(e){
  if(e)e.stopPropagation();
  closeDomainPop();
  filtPopSet(!filtPop);aside();
  if(filtPop)document.querySelector('#filtPop [aria-checked="true"]')?.focus({preventScroll:true});
}
function statusMenuKey(e){
  choiceMenuKey(e,"filtPop",closeFiltPop,"filtBtn");
}
function domainMenuKey(e){
  choiceMenuKey(e,"domainPop",closeDomainPop,"domainBtn");
}
function choiceMenuKey(e,menuId,closeMenu,buttonId){
  if(e.key==="Escape"){
    e.preventDefault();e.stopPropagation();closeMenu();document.getElementById(buttonId)?.focus();return;
  }
  if(!["ArrowDown","ArrowUp","Home","End"].includes(e.key))return;
  e.preventDefault();e.stopPropagation();
  const items=[...document.querySelectorAll(`#${menuId} [role="menuitemradio"]`)];
  const i=items.indexOf(document.activeElement);
  const next=e.key==="Home"?0:e.key==="End"?items.length-1:(i+(e.key==="ArrowDown"?1:-1)+items.length)%items.length;
  items[next]?.focus();
}
// Сколько объектов этого типа дал бы срез с текущим статусом и запросом —
// без учёта самого фильтра по типам, иначе число говорило бы о себе самом.
function typeCount(t){
  const q=qval();let n=0;
  walkAll(node=>{
    if(node.type!==t||!matchesDomain(node)||!inSlice(node)||!matchesStatus(node))return;
    if(q&&!matchesSearch(node,q))return;
    n++;
  });
  return n;
}
function refreshFiltPop(keepScroll){
  const tEl=document.getElementById("filtTypes");
  const tScroll=keepScroll&&tEl?tEl.scrollTop:0;
  aside();
  requestAnimationFrame(()=>{
    if(keepScroll){const ft=document.getElementById("filtTypes");if(ft)ft.scrollTop=tScroll}
    placeFiltPop();
  });
}
function resetAllFilters(){
  if(asstPick)asstPickDrop();
  clearGearFilters();filtPopSet(false);applyFiltersFromState();aside();
}
function onFiltOutside(e){
  if(!filtPop)return;
  const pop=document.getElementById("filtPop"),btn=document.getElementById("filtBtn");
  if(pop&&pop.contains(e.target)||btn&&btn.contains(e.target))return;
  closeFiltPop();
}
function onDomainOutside(e){
  if(!domainPop)return;
  const pop=document.getElementById("domainPop"),btn=document.getElementById("domainBtn");
  if(pop&&pop.contains(e.target)||btn&&btn.contains(e.target))return;
  closeDomainPop();
}
// inCrumb: путь уже заканчивается именем объекта, и повторять его крупной
// строкой ниже незачем. У страниц разделов первая строка — название раздела,
// а не путь, поэтому там заголовок остаётся.
function mainHd(cr,title,sub,tabs,act="",inCrumb=false,tabsEnd=""){
  const single=!!cr&&inCrumb;
  return`<div class="hd">${cr&&!single?`<div class="cr">${cr}</div>`:""}
  <div class="hd-act">${single?`<div class="cr hd-cr">${cr}</div>`:`<h1 class="hd-ti">${title}</h1>`}${act}</div>
  ${sub?`<p class="sub">${i18n(sub)}</p>`:""}${tabs?(t=>tabsEnd?`<div class="tabs-row">${t}${tabsEnd}</div>`:t)(`<div class="tabs" ${/role="tab"/.test(tabs)?'role="tablist"':""}>${tabs}</div>`):""}</div>`;
}
// Имя для конца пути: короткое имя и название, без значка — он и так в дереве.
function crumbTitle(n){
  const short=!handOf(n,"server")&&n.short!=null&&String(n.short).trim()!==""&&!nodeFieldOff(n,"short")?`${escHtml(String(n.short))}. `:"";
  return short+escHtml(locName(n));
}
function objectTitle(n){
  const short=!handOf(n,"server")&&n.short!=null&&String(n.short).trim()!==""&&!nodeFieldOff(n,"short")?`${escHtml(String(n.short))}. `:"";
  return `<span class="hd-ic">${treeIconHtml(n)}</span>${short}${escHtml(locName(n))}`;
}
function crumbsHtml(id){
  let parts=path(id);
  const f=find(id);
  if(app==="hw"&&f){
    if(handOf(f.n,"folder")){
      const d=domains.find(x=>x.id===folderDomain(id));
      if(d)parts=[d,...parts];
    }else if(!handOf(f.n,"domain")){
      const rootId=parts[0].id,own=foldersOfDevice(rootId);
      const cur=selFolder&&own.some(x=>x.id===selFolder)?folderById(selFolder):own[0];
      const d=domains.find(x=>x.id===deviceDomain(rootId));
      parts=[...(cur?folderPath(cur.id):[]),...parts];
      if(d)parts=[d,...(cur?[]:[nofolderNode(d.id)]),...parts];
    }
  }
  if(app==="hw"&&f&&handOf(f.n,"det")){
    const cam=f.p,sid=cam?detServerId(cam,f.n):null;
    const gs=sid?servers.find(x=>x.id===sid):null;
    if(gs)parts=[domainOf(gs.id),gs,...(serverGpu(gs)?[gpuNode(gs)]:[]),cam,f.n].filter(Boolean);
  }
  if(app==="hw"&&f&&handCam(f.n)){
    const sv=srv(id),a=arch.find(x=>x.id===f.n.arch);
    const d=sv?domainOf(sv.id):domains.find(x=>x.id===deviceDomain(id));
    if(sv&&a)parts=[d,sv,a,...parts].filter(Boolean);
    else if(d)parts=[d,...(hasNoSignal(d)?[]:[norecNode(d.id)]),...parts];
  }
  // Ветка записи и ветка расположения обе начинаются с домена — в пути он
  // должен быть один раз, а не дважды.
  const seen=new Set();
  parts=parts.filter(n=>n&&!seen.has(n.id)&&seen.add(n.id));
  if(parts.length<2)return"";
  // Каждый уровень — своя обёртка: так путь можно сворачивать посередине,
  // когда он не влезает в строку с кнопками (fitCrumbs).
  return parts.map((n,i)=>{
    const label=escHtml(locName(n));
    if(i===parts.length-1)return`<span class="cr-it cr-last" data-id="${n.id}" data-tip="${label}"><span class="cr-cur">${crumbTitle(n)}</span></span>`;
    return`<span class="cr-it" data-id="${n.id}" data-label="${label}"><button type="button" class="cr-link" ${onEv("click",handOf(f?.n,"det")&&f.p?.id===n.id?["detToCam",`${n.id}`]:["pick",`${n.id}`])}>${label}</button><span class="cr-sep">/</span></span>`;
  }).join("");
}
// Длинный путь не переносится на вторую строку, а схлопывает середину:
// «Домен 1 / … / Помещения / 2с. Переговорная». Первый уровень и два
// последних остаются всегда; скрытые уровни — в меню по клику на «…».
function fitCrumbs(){
  const cr=document.querySelector("#main .hd-cr");if(!cr)return;
  cr.querySelectorAll(".cr-more").forEach(e=>e.remove());
  const items=[...cr.querySelectorAll(":scope>.cr-it")];
  items.forEach(e=>{e.hidden=false});
  // Пока меряем, последний уровень не ужимается: иначе он обрежется раньше,
  // чем свернётся середина.
  cr.classList.add("cr-measure");
  const fits=()=>cr.scrollWidth<=cr.clientWidth+1;
  try{
    if(items.length<4||fits())return;
    const more=document.createElement("span");more.className="cr-it cr-more";
    more.innerHTML=`<button type="button" class="cr-link cr-dots" data-tip="${i18n("Скрытые уровни пути")}" ${onEv("click",["crumbsMenu",onEv.event])}>…</button><span class="cr-sep">/</span>`;
    items[0].after(more);
    for(let i=1;i<=items.length-3&&!fits();i++)items[i].hidden=true;
  }finally{cr.classList.remove("cr-measure")}
}
function crumbsMenu(e){
  e.stopPropagation();
  const hidden=[...document.querySelectorAll("#main .hd-cr .cr-it[hidden]")];
  if(!hidden.length)return;
  bulkOpenMenuAt(e.currentTarget,hidden.map(el=>tctxItem(el.dataset.label,`closeTreeCtx();pick('${el.dataset.id}')`)).join(""));
}
function asideAdd(){return{
  exp:can("createExport")?`<button class="btn s w" style="margin-top:6px" data-exp-new ${onEv("click",["expNew"])}>${lu("plus")}${i18n("Выгрузка")}</button>`:"",
  rules:`<button class="btn s w" style="margin-top:6px" ${onEv("click",["ruleNewOpen"])}>${lu("plus")}${i18n("Правило")}</button><button class="btn s w" style="margin-top:6px" ${onEv("click",["ruleAuditOpen"])}>${i18n("Проверить все правила")}${ruleAudit().length?` (${ruleAudit().length} ${i18n(plural(ruleAudit().length,"замечание|замечания|замечаний"))})`:""}</button>${ruleChipsHtml()}${ruleSelBarHtml()}`,
  acc:`<div class="acc-create" role="toolbar" aria-label="${i18n("Добавить")}">
    <button type="button" class="btn s" data-tip="${i18n("Новая роль")}" ${onEv("click",["accWzOpen"])}>${lu("plus")}${i18n("Роль")}</button>
    <button type="button" class="btn s" data-tip="${i18n("Новый пользователь")}" ${onEv("click",["accUserDlgOpen"])}>${lu("plus")}${i18n("Пользователь")}</button>
    <button type="button" class="btn s" data-tip="${i18n("Новая группа пользователей")}" ${onEv("click",["accUgOpen"])}>${lu("plus")}${i18n("Группа")}</button>
  </div>`}[app]||""}
// Прототип 39: число статуса в меню полное, когда консоль прочитала срез целиком, поиск по срезу дошёл до конца или сервер нашёл все
// объекты именно этого статуса (выбран он). Иначе — «N+», как у кнопок срезов: консоль прочитала пока часть устройств.
function statusCntFull(id){
  if(sliceAllRead(slice)||sliceFoundAll(slice))return true;
  return!!fs&&!fs.pick&&fs.done&&!fs.failed&&!typeFilts.size&&curStatus()===id;
}
function statusCntText(id,n){return statusCntFull(id)?sliceNum(n):n?`${sliceNum(n)}+`:""}
function filtPopHtml(){
  const st=curStatus();
  return`<div class="filt-pop status-pop ${filtPop?"open":""}" id="filtPop" role="menu" aria-label="${i18n("Статус")}" ${onEv("click",onEv.stop)} ${onEv("keydown",["statusMenuKey",onEv.event])}>
    ${["",...STATUS_FILTERS.flatMap(x=>x[0]==="nosignal"?[x[0],...Object.keys(DEV_ERR).map(k=>"nosignal:"+k)]:[x[0]])].map(id=>`<button type="button" class="mi ${st===id?"on":""} ${id.includes(":")?"mi-sub":""}" role="menuitemradio" aria-checked="${st===id}" data-status="${id}" ${onEv("click",["pickStatus",`${id}`])}>${id.includes(":")?`<span class="n-err e-${id.split(":")[1]}" aria-hidden="true">${devErrIc(id.split(":")[1])}</span>`:`<span class="st-dot st-${id||"all"}" aria-hidden="true"></span>`}<span>${id.includes(":")?i18n(DEV_ERR[id.split(":")[1]].t):statusLabel(id)}</span><span class="filt-status-cnt">${statusCntText(id,statusCount(id))}</span><span class="status-tick" aria-hidden="true">${st===id?lu("check"):""}</span></button>`).join("")}
  </div>`;
}
function domainPopHtml(){
  if(!domainPop)return"";
  return`<div class="filt-pop status-pop open" id="domainPop" role="menu" aria-label="${i18n("Домен")}" ${onEv("click",onEv.stop)} ${onEv("keydown",["domainMenuKey",onEv.event])}>
    ${["",...domains.map(d=>d.id)].map(id=>`<button type="button" class="mi ${domainFilter===id?"on":""}" role="menuitemradio" aria-checked="${domainFilter===id}" data-domain="${id}" ${onEv("click",["pickDomain",`${id}`])}><span class="domain-menu-label" data-tip="${escHtml(domainLabel(id))}">${escHtml(domainLabel(id))}</span><span class="filt-status-cnt">${domainCount(id)}</span><span class="status-tick" aria-hidden="true">${domainFilter===id?lu("check"):""}</span></button>`).join("")}
  </div>`;
}
function renderDomainMenu(){
  const host=document.getElementById("domainMenuHost");
  const html=domainPopHtml();
  if(host&&host.innerHTML!==html)host.innerHTML=html;
  syncDomainChrome();
  document.removeEventListener("click",onDomainOutside);
  window.removeEventListener("resize",placeDomainPop);
  if(domainPop){placeDomainPop();document.addEventListener("click",onDomainOutside);window.addEventListener("resize",placeDomainPop)}
}
function appSwitchHtml(){
  return appsShown().map(a=>
    `<button type="button" class="asw ${app===a.id?"on":""}" data-a="${a.id}" role="tab" aria-selected="${app===a.id?"true":"false"}" data-tip="${escHtml(appLabel(a.id))}" ${onEv("click",["goApp",`${a.id}`])}>${ic(a.ic)}<span class="asw-lb">${escHtml(appLabel(a.id))}</span></button>`
  ).join("");
}
// Рельс можно спрятать — место уходит дереву и рабочей области. Выбор помнится
// в этом браузере.
const RAIL_KEY="cfg.railHidden";
let railHidden=(()=>{try{return localStorage.getItem(RAIL_KEY)==="1"}catch(e){return false}})();
function renderRail(){
  const el=document.getElementById("rail");
  const tabs=el?.querySelector(".rail-tabs");
  if(tabs){
    el.setAttribute("aria-label",i18n("Разделы"));
    tabs.setAttribute("aria-label",i18n("Разделы"));
    tabs.innerHTML=appSwitchHtml();
  }
  syncRail();
  renderDomainMenu();
  placeUserMenu();
}
function syncRail(){
  document.getElementById("ws")?.classList.toggle("norail",railHidden);
  const b=document.getElementById("hdRailTg");if(!b)return;
  const lb=railHidden?"Показать разделы":"Скрыть разделы";
  b.setAttribute("data-i18n-title",lb);b.dataset.tip=i18n(lb);
  b.setAttribute("aria-expanded",railHidden?"false":"true");
}
function toggleRail(){
  closeUserMenu();
  closeDomainPop();
  railHidden=!railHidden;
  try{localStorage.setItem(RAIL_KEY,railHidden?"1":"0")}catch(e){}
  syncRail();
}
function aside(){
  // Закрываем после click: перерисовка на mousedown обрывала нажатие в дереве.
  document.removeEventListener("click",onFiltOutside);
  window.removeEventListener("resize",placeFiltPop);
  const gearScope=app==="hw"?panelHeadHtml():"";
  const gearBody=app==="hw"?`<div class="gear-body"><div class="gear-tree-head"><div class="sq-wrap">
      <div class="filt-tags" id="filtTags">${tagsHtml()}</div>
      <div class="filt-hint" id="filtHint" aria-live="polite">${filtHintHtml()}</div>
      ${filtPopHtml()}
    </div></div>${partNoteHtml()}<div class="tree" id="tree" ${onEv("contextmenu",["treeRowCtx",onEv.event])}></div>
    <div class="sel-bar" id="selBar" role="toolbar" aria-label="${i18n("Отмеченные объекты")}" hidden></div></div>`:"";
  const srvScope="";
  // Дерево и избранное наполняются после перестройки панели, поэтому и
  // прокрутку возвращаем после них: пустому блоку её ставить некуда.
  const host=document.getElementById("aside"),akey=`${app}|${slice}|${group()}`;
  const ast=akey===asideSeen.key?viewState(host):null;
  const ahtml=(app==="hw"
    ?`${gearScope}${gearBody}<div class="fav-wrap" id="favWrap"></div>`
    :`${srvScope}<div class="box">${asideAdd()}</div>${partNoteHtml()}<div class="tree" id="tree"></div>`);
  const askip=akey===asideSeen.key&&ahtml===asideSeen.html;
  if(!askip){paintBusySet(paintBusy+1);try{host.innerHTML=ahtml}finally{paintBusySet(paintBusy-1)}asideSeen.key=akey;asideSeen.html=ahtml}
  document.documentElement.style.setProperty("--aw",asideW+"px");
  renderTree();renderFavs();
  if(!askip)restoreView(host,ast);
  const treeEl=document.getElementById("tree");
  if(treeEl&&!treeEl._ctxScroll){treeEl._ctxScroll=true;treeEl.addEventListener("scroll",closeTreeCtx,{passive:true})}
  bindTreeDbl();
  if(app==="hw"&&filtPop){placeFiltPop();document.addEventListener("click",onFiltOutside);window.addEventListener("resize",placeFiltPop)}
}
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({aside,bmBackdropClick,clearFilterTag,clearTreeQ,clearTreeSel,closeConfirm,closeJump,closeTreeCtx,crumbsMenu,
  domainMenuKey,goApp,goClick,goKey,goPick,goSearch,goType,jumpType,resetAllFilters,runConfirmOk,setApp,statusMenuKey,
  toast:function(...a){return toast.apply(this,a)},toggleFiltPop,toggleRail,toggleTheme,toggleUserMenu,typeCount});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {_lastAppSet,app,appSet,asideW,dirtySet,domainFilter,domainPop,domainPopSet,FIELD_LABELS,filtPop,filtPopSet,
  group,i18n,ic,IPSUB,LB,locName,logCats,lu,onEv,onReg,open,recent,rule,ruleSet,SEARCH_FIELDS,searchFields,
  searchMatchCache,sel,selFolder,selSet,setGroupAll,slice,SLICE_SW,sliceGroups,sliceIcon,sliceLabel,sliceSet,
  slicesFor,STATUS_FILTERS,statusFilts,strictIdSearch,strictIdSearchSet,syncViews,sysOpts,sysSet,tabSet,TREE_LAYOUTS,
  treeAnchorSet,treeMatchCache,treeQ,treeQSet,treeSel,TYPE_FILTERS,TYPE_PAUSE_MS,typeAtPause,typeDrop,typeFilts,
  typeFlush,typeLater,typePending} from "./boot.js";
import {API,can,domains,handCam,handOf,handScreen,INFRA_SCREENS,isSchemaNode,KINDS,partNoteHtml,schemaOf,servers,
  typeIn} from "./data-kinds.js";
import {hwAddFound,hwEnsure,nodeFieldOff,problemText,schemaSearchText,treeKeepQ} from "./schema-forms.js";
import {suiFrame,suiPost,suiTheme} from "./subsystem-pages.js";
import {appEnsureShown,appLabel,appsShown,appVisible,arch,archById,archDomain,archOwner,archServer,detServerId,
  deviceDomain,flatFolders,folderById,folderDomain,folderFullName,folderPath,folderPathName,foldersOfDevice,gpuNode,
  journalLoad,licLoad,licLoaded,logLoaded,matchesDomain,nofolderNode,rules,serverArchives,serverGpu,
  walkFolders} from "./system-model.js";
import {autoFull,autoFullP,cam,domainOf,expRefEnsure,find,findMemo,ipsrvOwnerNode,norecNode,path,srv,
  walkAll} from "./automation-server.js";
import {cardBase,cardDraft,cardDraftSet,cardFootRaf,cardFootRafSet,cardFootRefresh} from "./drafts.js";
import {clearGearFilters,DEV_ERR,devErrIc,hasNoSignal,jumpScope,matchesStatus,pushRecent,
  treeKind} from "./net-poll.js";
import {asideSeen,asstPick,asstPickClear,asstPickDrop,asstPickLabel,curStatus,domainCount,domainLabel,favs,
  filtHintHtml,filtHintPaint,filtKeyNow,filtSync,fs,goFav,hwFlashLanding,hwJumpFlashSet,isFav,paintBusy,paintBusySet,
  panelHeadHtml,renderFavs,renderTree,renderTreeFlush,renderTreeSoon,restoreView,selfOrDet,setSlice,sliceAllRead,
  sliceCntsPaint,sliceFoundAll,sliceNum,statusCount,statusLabel,syncDomainChrome,treeOpenFollow,treeSoonClear,
  treeSoonQ,viewState} from "./tree.js";
import {selCtxSet,treeIconHtml} from "./tree-rows.js";
import {bindTreeDbl,expandTo,revealPlan,revealSel} from "./tree-nav.js";
import {draftNameOf,tctxItem} from "./tree-menu.js";
import {mainFull,setMainFull} from "./export-template.js";
import {archSliceOpen,detSliceHit,inSlice,selfInView} from "./tree-slices.js";
import {archSliceTab} from "./arch-table.js";
import {learnLink,learnShown,learnTopics} from "./learn.js";
import {gear,tabKeep,tabsFor} from "./card-tabs.js";
import {plural} from "./pager.js";
import {ipsFaSet} from "./devices.js";
import {tfPickStateSet} from "./folders.js";
import {expLoad,mvPickStateSet} from "./video.js";
import {ruleAudit,ruleChipsHtml,ruleDiffLive,ruleDraft,ruleFlashLanding,ruleGuard,ruleOpen,
  ruleSpecial} from "./rules.js";
import {ruleFromLink,ruleSelBarHtml,schCopyLayer,schDlgCancel,schDlgIsOpen,schRepaint} from "./schedules-modes.js";
import {accGo,accGroupsAll,accLoad,accRoles,accRoleUsers,accShown,accUserFind,accUsers} from "./access-roles.js";
import {accCats,settingHighlightSet,SETTINGS} from "./access-groups.js";
import {logGo,pjRes,wizd} from "./journal.js";
import {toggleDeviceFiltPop} from "./found-filter.js";
import {deviceIdentifierValue,isGbtVendor,modelNoCreds} from "./device-add.js";
import {addSplitMenu,renderDeviceWizard} from "./add-wizard.js";
import {paint} from "./paint.js";
import {bulkActive,bulkPeek,bulkPeekSet,rcCloseMark,selMode,selModeSet,setSelMode} from "./shell.js";
import {bulkOpenMenuAt,closeBulkModal} from "./bulk-ops.js";
import {asstClose,asstDockOpen,asstFromSearch,asstHist,asstHistToggle,PROMPT,promptPanel} from "./assistant.js";
import {HW_NOT_DEVICE} from "./queue.js";
export {applyFiltersFromState,applyStrictIdFilter,appSel,appSwitchHtml,aside,asideAdd,askConfirm,ASST_Q,autoExpand,
  bmBackdrop,bmBackdropClick,choiceMenuKey,clearFilterTag,clearTreeQ,clearTreeSel,closeConfirm,closeDomainPop,
  closeFiltPop,closeJump,closeTreeCtx,closeUserMenu,confirmCancelCb,confirmOkCb,countFiltered,crumbsHtml,crumbsMenu,
  crumbTitle,displayNameHtml,domainMenuKey,domainPopHtml,ESC_LAYERS,escapeLayer,escHtml,escLayerAdd,expandSubtree,
  fieldText,filtChromePaint,filterTags,filtHitCount,filtHitIds,filtPopHtml,firstFolderOf,firstMatching,fitCrumbs,
  fromWrongLayout,goApp,goClick,goClose,goHits,goInput,goKey,goNav,goNavSet,goNet,goNetFor,goNetQ,goNetQSet,goNetT,
  goPick,goRowHtml,goSearch,goSel,goSoonFlush,goSoonV,goTargets,goType,goTypeRun,goTypeSoon,hasActiveFilters,
  hiddenByFilterNoteHtml,hlText,jumpList,jumpMemo,jumpNodeTarget,jumpSources,jumpToNode,jumpType,LAYOUT_EN,LAYOUT_MAP,
  LAYOUT_RU,mainHd,matchesSearch,matchesText,matchWords,missingDeviceCredentials,normText,objectTitle,onDomainOutside,
  onFiltOutside,onUserOutside,placeChoicePop,placeDomainPop,placeFiltPop,placeUserMenu,queryVariants,queryWords,qval,
  RAIL_KEY,railHidden,refreshFiltPop,registerJumpSource,renderDomainMenu,renderRail,resetAllFilters,runConfirmOk,
  searchHitFields,searchScopeFields,sectionLoad,selectionHiddenByFilter,setApp,setD,setTheme,setTreeQ,statusCntFull,
  statusCntText,statusMenuKey,syncGoInput,syncHeaderLoad,syncRail,tagsHtml,toast,TOAST_MS,TOAST_SHOWN,toastDrop,
  toastHost,toastList,toastPaint,toastSet,toggleFiltPop,toggleRail,toggleTheme,toggleUserMenu,treeShownKeys,typeCount,
  updateFiltChrome,walkSliceObjects,wizOpen};
// ── Нужны при загрузке этого файла: перенесены при разрезе 2026-12-05. Ниже код не добавлять ──
// Корневые устройства лежат в общем пуле, вложенные — под родительским объектом
function clearTreeSel(){
  // Снять всё — то же, что снять последнюю отметку: режим выбора закрывается.
  treeSel.clear();treeAnchorSet(null);
  selModeSet(false);
  bulkPeekSet(false);
  renderTree();gear();
}
function closeTreeCtx(){
  tfPickStateSet(null);                                // Выбор папки живёт только в открытом меню
  mvPickStateSet(null);                                // Выбор камеры — тоже
  const m=document.getElementById("tctx");
  // Меню открыла стрелка «Добавить устройства»: фокус из меню возвращается на неё
  const back=m&&addSplitMenu.from&&m.contains(document.activeElement)?addSplitMenu.from:null;
  addSplitMenu.from=null;
  rcCloseMark(m);
  if(m)m.classList.remove("open");
  document.querySelectorAll(".btn-split-arrow,#hdMode").forEach(b=>b.setAttribute("aria-expanded","false"));
  if(back&&back.isConnected)back.focus();
}
// Щелчок мимо окна: окно выбора объектов правила остаётся — выбор не сбрасывается молча (закрывают «Готово», «Отменить», Esc)
function bmBackdropClick(){if(!document.querySelector("#bmodal .rl-pkw"))bmBackdrop()}
// Окно создания долго заполнять: случайный клик мимо или Escape его не закрывают
function bmBackdrop(){if(!document.querySelector("#bmodal .dc-box")&&!document.querySelector("#bmodal [data-key-secret]"))closeBulkModal()}
