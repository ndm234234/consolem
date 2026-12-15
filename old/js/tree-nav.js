// ── Переходы по дереву ────────────────────────────────────────────────────
// Раскрытие ветки, клавиши и щелчки по строкам, путь к объекту и поиск места, где его строка видна
function toggleDom(id,e){e.stopPropagation();if(open.has(id))open.delete(id);else open.add(id);renderTree()}
function toggleNode(id,e){e.stopPropagation();if(open.has(id))open.delete(id);else open.add(id);renderTree()}
function toggleSrv(id,e){e.stopPropagation();if(open.has(id))open.delete(id);else open.add(id);renderTree()}
function treeToggleId(id){
  if(open.has(id))open.delete(id);else open.add(id);
  if(id===FAV_NODE)renderFavs();else renderTree();
}
// Ходить по дереву с клавиатуры: ↓↑ — соседняя строка, → — раскрыть или войти
// внутрь, ← — свернуть или выйти к родителю. Строки берём из разметки, а не из
// модели: в дереве есть псевдоузлы (найденные, GPU, «без записи»), и порядок на
// экране знает только она.
function treeRowsEls(){return[...document.querySelectorAll("#tree .n[data-pick]")].filter(el=>!el.classList.contains("n-add"))}
function rowLevel(el){return parseFloat(el?.style.getPropertyValue("--l"))||0}
function treeRowIndex(rows){
  let i=rows.findIndex(el=>el.dataset.pick===String(sel)&&sameCtx(el.dataset.ctx));
  return i<0?rows.findIndex(el=>el.dataset.pick===String(sel)):i;
}
function treePickEl(el){if(el)pick(el.dataset.pick,{ctx:el.dataset.ctx})}
function treeKeyNav(key){
  const rows=treeRowsEls();if(!rows.length)return;
  const i=treeRowIndex(rows);
  if(key==="ArrowDown"||key==="ArrowUp"){
    if(i<0){treePickEl(rows[0]);return}
    const j=i+(key==="ArrowDown"?1:-1);
    if(j>=0&&j<rows.length)treePickEl(rows[j]);
    return;
  }
  const row=rows[i];if(!row)return;
  const tid=row.dataset.tid;
  if(key==="ArrowRight"){
    if(tid&&!open.has(tid)){treeToggleId(tid);return}
    treePickEl(rows[i+1]);
    return;
  }
  if(tid&&open.has(tid)){treeToggleId(tid);return}
  // ← у свёрнутой строки — к родителю: им считаем ближайшую строку выше с
  // меньшим уровнем, по тем же причинам, по которым порядок берём с экрана.
  const lv=rowLevel(row);
  for(let j=i-1;j>=0;j--){
    if(rowLevel(rows[j])<lv){treePickEl(rows[j]);return}
  }
}
function bindTreeDbl(){
  const treeEl=document.getElementById("tree");
  if(!treeEl||treeEl._dblBound)return;
  treeEl._dblBound=true;
  treeActsBind(treeEl);
  let treePickTimer=null;
  treeEl.addEventListener("mousedown",e=>{
    if(e.button!==0)return;   // правая кнопка не меняет выбор: только показывает меню
    if(!(e.shiftKey||e.ctrlKey||e.metaKey))return;
    if(e.target.closest(".tw"))return;
    if(e.target.closest(".n-add"))return;
    if(e.target.closest(".nm-inp"))return;
    const row=e.target.closest(".n[data-pick]");
    if(!row)return;
    const id=row.dataset.pick,f=find(id);
    if(!f||!selRowPick(f.n))return;
    e.preventDefault();
    clearTimeout(treePickTimer);treePickTimer=null;
    pick(id,{range:e.shiftKey,additive:!e.shiftKey&&(e.ctrlKey||e.metaKey),ctx:row.dataset.ctx});
  });
  treeEl.addEventListener("click",e=>{
    if(e.target.closest(".tw"))return;
    if(e.target.closest(".n-add"))return;
    if(e.target.closest(".nm-inp"))return;
    if(e.shiftKey||e.ctrlKey||e.metaKey)return;
    // Строка вида детекторов: сама объектом не является, её галочка отмечает детекторы вида.
    const kr=e.target.closest(".n[data-detk]");
    if(kr){const k=kr.dataset.detk==="*"?null:kr.dataset.detk;if(selMode||e.target.closest(".n-chk"))detKindChk(k);else detKindPick(k);return}
    const row=e.target.closest(".n[data-pick]");
    if(!row)return;
    const id=row.dataset.pick,ctx=row.dataset.ctx;
    clearTimeout(treePickTimer);treePickTimer=null;
    // Галочка — всегда выбор; в режиме выбора и вся строка работает как галочка,
    // раскрытие остаётся на стрелке.
    // Очередь зон: галочка закрывает очередь, строка идёт через pick
    if(e.target.closest(".n-chk")){e.stopPropagation();if(dz)dzSet(null);selChkClick(id,ctx);return}
    if(selMode&&app==="hw"&&!dz){
      const f=find(id);
      if(f&&(canMultiPick(f.n)||selDescendants(f.n).length)){selChkClick(id,ctx);return}
    }
    // Выбор — сразу: ожидание второго клика делало отклик вязким на ровном
    // месте. Повторный клик по уже выбранной строке раскрывает её.
    // В срезе «Хранилища» сворачивает только стрелка, а повторный клик не сбрасывает вкладку и правки.
    if(slice==="arch"&&sel===id&&sameCtx(ctx)&&archTbl.kind!=="net")return;
    if(slice!=="arch"&&sel===id&&sameCtx(ctx)&&row.dataset.tid)treeToggleId(row.dataset.tid);
    else pick(id,{ctx});
  });
  treeEl.addEventListener("dblclick",e=>{
    if(e.target.closest(".tw"))return;
    if(e.target.closest(".n-add"))return;
    if(e.target.closest(".nm-inp"))return;
    const row=e.target.closest(".n[data-pick]");
    if(!row||row.classList.contains("n-add"))return;
    // Второй клик уже раскрыл строку (обработчик click выше); здесь остаётся
    // только погасить выделение текста, которое делает двойной клик.
    e.preventDefault();
  });
}
function expandTo(id,ctx){
  if(isLaySlice()){layExpand(id);return}
  let f=find(id);if(!f)return;
  let p=f.p?find(f.p.id):null;
  // Серверный детектор виден под GPU, а не под камерой на сервере: её не раскрываем. Встроенный — под камерой
  if(handOf(f.n,"det")&&!f.n.builtin&&p)p=p.p?find(p.p.id):null;
  while(p){open.add(p.n.id);p=p.p?find(p.p.id):null}
  if(typeIn(f.n,SVC_TYPES)||isSrvSvc(f.n)){const dm=domainOf(f.p?.id);if(dm){open.add(dm.id);open.add(svcgroupId(dm.id))}}
  // Без сервера: стоит прямо под доменом
  if(!typeIn(f.n,["domain","server","unalloc","folder","archive","vol","gpu","norec","nofolder","found","founddev"])&&!cameraTreeServer(id)){
    const home=deviceDomain(id);
    if(home)open.add(home);
  }
  // Раскрываем только ту ветку, по которой кликнули
  if(ctx){
    const[kind,key]=[ctx.slice(0,ctx.indexOf(":")),ctx.slice(ctx.indexOf(":")+1)];
    if(kind==="gpu"){const sv=servers.find(x=>x.id===key);if(sv){const dm=domainOf(sv.id);if(dm)open.add(dm.id);open.add(sv.id);open.add(gpuId(sv.id))}return}
    if(kind==="srv"){const sv=servers.find(x=>x.id===key);if(sv){const dm=domainOf(sv.id);if(dm)open.add(dm.id);open.add(sv.id)}return}
    if(kind==="arch"){const a=archById(key),ow=archOwner(a);if(ow){const dm=handOf(ow,"domain")?ow:domainOf(ow.id);if(dm)open.add(dm.id);open.add(ow.id);open.add(key)}return}
    if(kind==="norec"){open.add(key);open.add(norecId(key));return}
    if(kind==="nf"){open.add(key);open.add(nofolderId(key));return}
    // folderDomain — id домена, а не узел
    if(kind==="f"){const fd=folderById(key);if(fd){const dm=folderDomain(key);if(dm)open.add(dm);folderPath(key).forEach(x=>open.add(x.id))}return}
  }
  const root=path(id)[0];if(!root)return;
  if(handOf(root,"folder")){const d=folderDomain(root.id);if(d)open.add(d);return}
  if(typeIn(root,["domain","server","unalloc","archive","norec","nofolder"]))return;
  // Устройство: раскрываем домен и путь по папкам либо ветку записи
  const did=deviceDomain(id);if(did)open.add(did);
  const own=treeFoldersOf(id);
  own.forEach(fd=>folderPath(fd.id).forEach(x=>open.add(x.id)));
  if(!own.length&&did)open.add(nofolderId(did));
  const sv=cameraTreeServer(id);
  if(sv){open.add(sv.id);const dom=domainOf(sv.id);if(dom)open.add(dom.id)}
  else if(did)open.add(norecId(did));
  let node=find(id)?.n;
  if(node&&handCam(node)&&node.arch&&!archServer(archById(node.arch)))open.add(node.arch);
  // Детектор виден в ветке GPU того сервера, где он считается
  if(node&&handOf(node,"det")&&!node.builtin){
    const cam=find(id)?.p,sid=cam?detServerId(cam,node):null;
    const gs=sid?servers.find(x=>x.id===sid):null;
    if(gs){open.add(gs.id);const dm=domainOf(gs.id);if(dm)open.add(dm.id);if(serverGpu(gs))open.add(gpuId(gs.id))}
    if(cam)openCamDets(cam,gs);
  }
}
// Раскрыть камеру с детекторами там, где детекторы видны: под GPU сервера и
// в срезе «Детекторы» — без контекста и в первой папке камеры, а не во всех
// разом. Камеру под самим сервером не трогаем: её копия раскрывается отдельно.
function openCamDets(cam,gs){
  if(gs&&serverGpu(gs))open.add("gpu:"+gs.id+"|"+cam.id);
  if(slice==="det"){open.add(cam.id);const fd=treeFoldersOf(cam.id)[0];if(fd)open.add("f:"+fd.id+"|"+cam.id)}
}
// Цель перехода — видимая строка дерева, прокрученная к ней. Нет строки в этом срезе и раскладке, а фильтры ни при
// чём — срез и раскладка меняются на те, где она есть: карточка без строки в дереве теряет место
function treeRowOf(id){return document.querySelector(`#tree .n.on[data-pick="${id}"]`)||document.querySelector(`#tree .n[data-pick="${id}"]`)}
function revealSel(done){
  revealAtSet(Date.now());
  if(app!=="hw"||!sel||detListOn())return;
  // Детектор без своей строки стоит на строке камеры, а в дереве видов камеры нет: срез и раскладка остаются
  const fs=find(sel);
  if(handCam(fs?.n)&&slice==="det"&&group()==="kind")return;
  if(handOf(fs?.n,"det")&&fs.p&&!treeRowOf(sel)){
    selCtxSet(camTreeCtx(fs.p.id));expandTo(fs.p.id,selCtx);detHostRowSet(fs.p.id);renderTree();
    if(treeRowOf(fs.p.id)){treeRowOf(fs.p.id).scrollIntoView({block:"nearest"});return}
    detHostRowSet(null);
  }
  // done — место уже нашёл revealPlan до перерисовки перехода
  if(!done){
    const r=revealSearch(id=>!!treeRowOf(id));
    if(r==="wait")return;
    if(r==="hit")aside();else if(r==="miss")renderTree();
  }
  treeRowOf(sel)?.scrollIntoView({block:"nearest"});
}
// Место цели: строки нет, а фильтры ни при чём — перебор срезов и раскладок. Каждый вариант проверяется разметкой
// дерева (treeHtmlNow), без вставки в DOM: на large перерисовка варианта — сотни миллисекунд, а вариантов до десятка.
// Рисует вызывающий, один раз, — разметка найденного варианта ждёт его (treeHtmlKeep). has(id) — есть ли строка сейчас.
// Итог: null — искать не нужно, "wait" — ждём полную запись (повтор — revealSel), "hit" — срез сменился (рисовать всю
// панель, aside), "miss" — строки нет нигде, срез прежний
function revealSearch(has){
  if(has(sel)||hasActiveFilters()||slice==="arch"&&archStaysInSlice(find(sel)?.n))return null;
  // Своя раскладка: место цели — в ней (layExpand). Срезы перебираются, только если в этой раскладке объекта нет (layMiss: раскладка|id)
  if(isLaySlice()&&layMiss!==treeLayout()+"|"+sel){layExpand(sel,true);treeHtmlKeep(treeHtmlNow());return"miss"}
  // Папки устройства называет только полная запись: пока её нет, «не в папке» ещё ничего не значит и «Папки» не трогаем
  const id=sel,node=find(id)?.n;
  if(group()==="folder"&&node?._row&&!node._nf&&!foldersOfDevice(id).length){hwFull(id).then(()=>{if(sel===id&&app==="hw")revealSel()}).catch(()=>{});return"wait"}
  // У тома строки нет ни в одном срезе (arow строк томов не рисует), кроме своих раскладок системы: перебирать нечего
  if(node?.type==="vol"&&!slicesFor(TREE_LAYOUTS).some(s=>isLaySlice(s)&&layNode(s.slice(4),id)))return null;
  const was=slice,pref=groupBy.all;
  treeOpenSave();
  let html="";
  // Поиск строки перебирает срезы: перебор в память раскрытия не пишем, раскрытие цели — поверх памяти своего среза
  const look=()=>{treeOpenAllShownSet(true);treeOpenFollow();treeOpenAllShownSet(false);treeMatchCache.clear();searchMatchCache.clear();expandTo(sel);archSliceOpen(find(sel)?.n);html=treeHtmlNow();return treeHtmlHas(html,sel)};
  // Сначала текущая раскладка: «Папки» меняются, только если иначе строки не найти
  // Своя раскладка, где узла цели нет, — не перебирается: её место знает только сервер (layExpand), ответ тут не ждут
  const hit=[slice,...slicesFor(TREE_LAYOUTS)].some(s=>!(isLaySlice(s)&&s!==was&&!layNode(s.slice(4),sel))&&[...sliceGroupsOf(s)].sort((a,b)=>(b===pref)-(a===pref)).some(g=>{
    const gw=groupBy[s];
    sliceSet(s);groupBy[s]=g;syncViews();
    if(look()){if(sliceGroupsOf(s).includes("folder"))setGroupAll(g);return true}
    groupBy[s]=gw;return false;
  }));
  if(!hit){sliceSet(was);syncViews();look()}
  treeHtmlKeep(html);
  return hit?"hit":"miss";
}
// Переход (pick, openNode) до своей перерисовки ищет место цели по разметке: дерево рисуется один раз, сразу там, где
// строка есть. true — место решено, revealSel после перерисовки только прокручивает
function revealPlan(){
  if(app!=="hw"||!sel||detListOn())return false;
  const fs=find(sel);
  if(handCam(fs?.n)&&slice==="det"&&group()==="kind"||handOf(fs?.n,"det")&&fs.p)return false;
  let html=null;
  const r=revealSearch(id=>{html=treeHtmlNow();return treeHtmlHas(html,id)});
  if(r===null&&html!==null)treeHtmlKeep(html);
  // Срез сменился — перерисовка перехода рисует всю панель (aside), как revealSel после смены среза
  if(r==="hit")_lastAppSet(null);
  return true;
}
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({toggleDom,toggleNode,toggleSrv,treeToggleId});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {_lastAppSet,app,group,groupBy,isLaySlice,layExpand,layMiss,layNode,onReg,open,searchMatchCache,sel,
  setGroupAll,slice,sliceGroupsOf,sliceSet,slicesFor,syncViews,TREE_LAYOUTS,treeMatchCache} from "./boot.js";
import {handCam,handOf,servers,SVC_TYPES,typeIn} from "./data-kinds.js";
import {hwFull} from "./schema-forms.js";
import {archById,archOwner,archServer,detServerId,deviceDomain,folderById,folderDomain,folderPath,foldersOfDevice,
  gpuId,nofolderId,serverGpu,treeFoldersOf} from "./system-model.js";
import {cam,cameraTreeServer,domainOf,find,norecId,path} from "./automation-server.js";
import {isSrvSvc} from "./net-poll.js";
import {aside,hasActiveFilters} from "./nav-toasts.js";
import {FAV_NODE,fs,pick,renderFavs,renderTree,revealAtSet,treeActsBind,treeHtmlHas,treeHtmlKeep,treeHtmlNow,
  treeLayout,treeOpenAllShownSet,treeOpenFollow,treeOpenSave} from "./tree.js";
import {canMultiPick,detHostRowSet,sameCtx,selCtx,selCtxSet,selRowPick} from "./tree-rows.js";
import {archSliceOpen,svcgroupId} from "./tree-slices.js";
import {archStaysInSlice,archTbl} from "./arch-table.js";
import {camTreeCtx,detKindChk,detKindPick,detListOn} from "./detectors.js";
import {dz,dzSet} from "./detector-wizard.js";
import {lv} from "./video.js";
import {selChkClick,selDescendants,selMode} from "./shell.js";
export {bindTreeDbl,expandTo,openCamDets,revealPlan,revealSearch,revealSel,rowLevel,toggleDom,toggleNode,toggleSrv,
  treeKeyNav,treePickEl,treeRowIndex,treeRowOf,treeRowsEls,treeToggleId};
