// ── Меню строки дерева и переименование ───────────────────────────────────
function canTreeCtx(n){
  if(!n)return false;
  if(handOf(n,"det"))return true;
  if(handOf(n,"domain")||handOf(n,"server")||n.type==="unalloc"||handOf(n,"folder")||n.type==="archive"||n.type==="vol")return true;
  return inTreeView(n);
}
// Объект вида дерева: вид tview или служба (email, SMS, агент экспорта) в срезе, который её показывает («Все», «Серверы»).
// Щелчок в дереве tview не меняет (меняет только openNode), поэтому служба в срезе сверяется по срезу
function inTreeView(n){const k=treeKind(n);return k===tview||(k==="sys"&&inSlice(n))}
function canTreeCtxAdd(n){
  if(handOf(n,"domain"))return true;
  if(handOf(n,"folder"))return true;
  if(handOf(n,"server"))return !isUnallocated(n.id);
  return false;
}
function canTreeCtxDelete(n){
  if(!n)return false;
  if(n.type==="archive"||n.type==="vol")return false;   // у хранилища и тома своё удаление
  if(!canDeleteNode(n))return false;
  if(isSchemaNode(n))return true;
  if(handOf(n,"ipsrv")||handCam(n)||handOf(n,"acfa")||isUnitNode(n))return true;
  return isSvc(n);
}
function tctxSep(){return`<div class="tctx-sep" role="separator"></div>`}
function tctxStarIcon(){return`<span class="tctx-ic tctx-star" aria-hidden="true">${STAR_ON}</span>`}
function tctxPlusIcon(){return`<span class="tctx-ic tctx-plus" aria-hidden="true">${lu("plus")}</span>`}
function tctxFolderIcon(){return`<span class="tctx-ic" aria-hidden="true">${lu("folder",14)}</span>`}
function tctxNewTabIcon(){return`<span class="tctx-ic tctx-newtab" aria-hidden="true">${lu("square-arrow-out-up-right")}</span>`}
function tctxItem(label,action,icon,disabled,cls,tip){
  const ic=icon||`<span class="tctx-ic"></span>`,c=cls?` class="${cls}"`:"";
  if(disabled)return `<button type="button" role="menuitem"${c} disabled${tip?` data-tip="${escHtml(tip)}"`:""}>${ic}<span class="tctx-lbl">${label}</span></button>`;
  return `<button type="button" role="menuitem"${c} ${onEv("click",action)}>${ic}<span class="tctx-lbl">${label}</span></button>`;
}
// Опасное действие: красное, всегда последней группой меню.
function tctxDanger(label,action,disabled){return tctxItem(label,action,null,disabled,"tctx-danger")}
function ctxRename(id,field){
  closeTreeCtx();
  if(delRefuse(id))return;
  resetTreeSel(id);
  treeRenameIdSet(id);treeRenameFieldSet(field==="short"?"short":"name");treeRenameDraftSet(null);if(sel!==id)tabSet(tabOpen(find(id)?.n));selSet(id);setD(false);expandTo(id);renderTree();gear();
}
// Почему объект нельзя переименовать (запрос 111532Z, п. 1): Unit.writable объекта — есть ли там name (для короткого
// имени — short); без writable — возможность вида rename и операция patchUnit (запрос 195811Z). "" — можно
function renameWhy(n,field){
  if(!n)return"";
  if(!can("patchUnit"))return"Сервер не принимает изменения объектов";
  const f=field==="short"?"short":"name",w=n.writableFields||unitAbsentMeta.get(n.id)?.writable;
  if(Array.isArray(w))return w.includes(f)?"":f==="short"?"Сервер не меняет короткое имя этого объекта":"Сервер не меняет имя этого объекта";
  const k=nodeKind(n);
  return KINDS.has(k)&&!kindCan(k,"rename")?"Сервер не меняет имена объектов этого вида":"";
}
function canRenameShort(n){
  return n&&!handOf(n,"domain")&&!handOf(n,"server")&&n.type!=="unalloc"&&!handOf(n,"det")&&!handOf(n,"folder")&&inTreeView(n);
}
// Правая кнопка по строке: метка data-rc, обработчик один — у #tree (data-on-contextmenu → treeRowCtx), а не onEv в каждой
// строке. Порядок тот же: перехват onEv на документе доходит до #tree сразу за строкой, раньше rcOnContext
function treeCtxAttr(id){return" data-rc"}
function treeRowCtx(e){
  const row=e.target?.closest?.("#tree>.n[data-rc]");
  if(row)treeCtx(e,row.dataset.pick,row);
}
function openTreeCtx(n,xy){
  const menu=document.getElementById("tctx");if(!menu)return;
  const multi=treeSel.size>1&&treeSel.has(n.id);
  const groups=[];
  const sliceItems=!multi&&rcSliceItems(n);
  if(sliceItems)groups.push(...sliceItems);
  else if(multi){
    const k=bulkSelNodes().length;
    groups.push([
      tctxItem(`${i18n("Изменить выбранные")} (${k})`,`closeTreeCtx();tabFirst()`,`<span class="tctx-ic">${SEL_IC}</span>`),
      tctxItem(`${i18n("Включить")} (${k})`,`closeTreeCtx();bulkQuick('on')`),
      tctxItem(`${i18n("Выключить")} (${k})`,`closeTreeCtx();bulkQuick('off')`)]);
    // Папка сразу у всех отмеченных строк
    const fids=bulkSelNodes().filter(canFolderPick).map(x=>x.id);
    const fgrp=fids.length&&tfFolders(fids).length?[
      tctxItem(`${i18n("Переместить в папку…")} (${fids.length})`,["tfOpen",onEv.el,fids,"move"],tctxFolderIcon()),
      tctxItem(`${i18n("Добавить в папку…")} (${fids.length})`,["tfOpen",onEv.el,fids,"add"],tctxFolderIcon())]:[];
    groups.push([
      ...fgrp,
      tctxItem(`${i18n("В избранное")} (${k})`,`favSelected()`,tctxStarIcon()),
      tctxItem(i18n("Экспорт выборки в CSV"),`closeTreeCtx();bulkExportCsv()`),
      tctxItem(i18n("Снять выделение"),`closeTreeCtx();clearTreeSel()`)]);
    if(canDeleteAny())groups.push([tctxDanger(`${i18n("Удалить")}… (${k})`,`deleteSelected()`)]);
  }else{
    // Правый клик не переходит к объекту: карточка на экране остаётся. Действия, которым нужен
    // объект на экране, сначала открывают его — act().
    const id=n.id,act=(fn,...args)=>["ctxThen",id,fn,...args];
    groups.push(rcGoItems(id));

    // Строка дерева раскрывается по своему ключу: его знает строка, а не объект
    const treeId=document.querySelector(`#tree .n[data-pick="${id}"][data-tid]`)?.dataset.tid;
    if(treeId)groups.push([tctxItem(i18n("Свернуть всё внутри"),["treeCollapseBelow",treeId])]);

    const add=[];
    if(n.type==="unalloc"){
      const k=unallocAddable(n.domainId).length;
      if(k){const why=srvLicWhy(n.domainId,unallocAddable(n.domainId));add.push(tctxItem(`${i18n("Добавить все в домен")} (${k})`,act("addAllUnalloc",n.domainId),tctxPlusIcon(),!!why,"",why))}
      add.push(srvAddItem(n.domainId,act("openAddServers",n.domainId)));
    }else if(n.type==="archive"){
      add.push(tctxItem(i18n("Добавить устройства…"),act("planOpen"),tctxPlusIcon()));
      if(canCreateKind("volume"))add.push(tctxItem(i18n("Добавить том"),act("addVolume",id),tctxPlusIcon()));
      if(canCreateKind("archive"))add.push(tctxItem(i18n("Создать хранилище…"),act("addArchive",id),tctxPlusIcon()));
    }else if(handOf(n,"domain")){
      if(needsMet(DOMAIN_TAB_NEEDS.cams))add.push(tctxItem(i18n("Добавить устройства…"),act("planOpen"),tctxPlusIcon()));
      if(needsMet(DOMAIN_TAB_NEEDS.srvs))add.push(srvAddItem(id,act("openAddServers",id)));
      if(canCreateKind("folder"))add.push(tctxItem(i18n("Создать папку"),act("addSubfolder",null,id),tctxPlusIcon()));
      if(canCreateKind("archive"))add.push(tctxItem(i18n("Создать хранилище…"),act("addArchive",id),tctxPlusIcon()));
    }else if(handOf(n,"server")&&!isUnallocated(id)){
      add.push(tctxItem(i18n("Добавить устройства…"),act("planOpen"),tctxPlusIcon()));
      if(WIZ.svc)add.push(tctxItem(addTreeLabel(n),act("openW","svc"),tctxPlusIcon()));
      if(canCreateKind("archive"))add.push(tctxItem(i18n("Создать хранилище…"),act("addArchive",id),tctxPlusIcon()));
    }else if(handOf(n,"folder")){
      if(needsMet(DOMAIN_TAB_NEEDS.cams))add.push(tctxItem(i18n("Добавить устройства…"),act("planOpen"),tctxPlusIcon()));
      if(canCreateKind("folder"))add.push(tctxItem(i18n("Создать подпапку"),act("addSubfolder",id),tctxPlusIcon()));
      // Папку с подпапками — в другую папку или в корень домена
      if(canFolderMove(n))add.push(tctxItem(i18n("Переместить папку…"),["tfFoldOpen",onEv.el,`${id}`],tctxFolderIcon()));
    }else if(canTreeCtxAdd(n))add.push(tctxItem(addTreeLabel(n),act("openW"),tctxPlusIcon()));
    if(WIZ.acfa&&typeIn(n,["acfa","acfa_lock","camera","ipsrv"]))add.push(tctxItem(i18n("Добавить единицу СКУД"),act("openW","unit"),tctxPlusIcon()));
    // Пункты экрана камеры — только у узла ручного экрана: камера без vms.camera/1 — форма по схеме
    if(n.type==="camera"&&!isSchemaNode(n))add.push(tctxItem(i18n("Добавить детекторы…"),["rcRun","detCreateOpen",id],tctxPlusIcon()));
    groups.push(add);

    const edit=[];
    // Вырезать и вставить — тот же перенос, что пункты «Переместить…», клавишами Ctrl+X и Ctrl+V
    if(canFolderPick(n)||canFolderMove(n))edit.push(tctxItem(`${i18n("Вырезать")}<span class="tctx-key">Ctrl+X</span>`,["ctxCut",`${id}`],`<span class="tctx-ic">${lu("scissors",14)}</span>`));
    {const pw=cutBuf?pasteWhy(id):null;if(cutBuf)edit.push(tctxItem(tctxWhy(`${i18n("Вставить сюда")}<span class="tctx-key">Ctrl+V</span>`,pw),["ctxPaste",`${id}`],`<span class="tctx-ic">${lu("clipboard-list",14)}</span>`,!!pw))}
    // Папка объекта — из меню строки, а не только из карточки
    if(canFolderPick(n)){
      edit.push(tctxItem(i18n("Переместить в папку…"),["tfOpen",onEv.el,`${id}`,"move"],tctxFolderIcon()));
      edit.push(tctxItem(i18n("Добавить в папку…"),["tfOpen",onEv.el,`${id}`,"add"],tctxFolderIcon()));
    }
    if(mvCan(n))edit.push(tctxItem(i18n("Перенести к камере…"),["mvOpen",onEv.el,`${id}`],`<span class="tctx-ic">${lu("move",14)}</span>`));
    if(handOf(n,"server")&&isUnallocated(id)){
      const did=unallocDomainOf(id);
      if(did)edit.push(tctxItem(i18n("Добавить в домен"),act("addToDomain",id,did)));
    }else if(n.type!=="unalloc"){
      const canRename=handOf(n,"domain")||handOf(n,"server")||handOf(n,"folder")||n.type==="archive"||(!handOf(n,"det")&&inTreeView(n));
      // Недоступный пункт называет причину: writable объекта, возможность вида rename, операция patchUnit (запрос 111532Z, п. 1)
      if(canRename){const why=renameWhy(n,"name");edit.push(tctxItem(tctxWhy(i18n("Переименовать"),why),act("ctxRename",id),"",!!why))}
      if(canRenameShort(n)){const why=renameWhy(n,"short");edit.push(tctxItem(tctxWhy(i18n("Изменить короткое имя"),why),act("ctxRename",id,"short"),"",!!why))}
    }
    if(n.type==="camera"&&!isSchemaNode(n))edit.push(tctxItem(i18n("Применить настройки к другим…"),act("openCopyDialog",id),`<span class="tctx-ic">${SEL_IC}</span>`));
    {const fa=formAllCtxItem(n,act);if(fa)edit.push(fa)}
    // Сброс к умолчаниям модели и загрузка настроек с устройства (Axxon One: Reset). Недоступный пункт называет причину
    cardFn(n,"acts.ctx")?.(n,act,edit);
    if(rulePresetFor(n))edit.push(tctxItem(i18n(handOf(n,"relay")?"Создать правило с этим реле…":"Создать правило по событию…"),act("ruleFromDevice",id)));
    if(canFav(n))edit.push(tctxItem(isFav(id)?i18n("Убрать из избранного"):i18n("В избранное"),["toggleFav",id,sel===id&&selCtx?selCtx:null],tctxStarIcon()));
    if(n.type==="unalloc")edit.push(tctxItem(i18n("Обновить"),act("refreshUnalloc",n.domainId)));
    groups.push(edit);

    const del=[];
    if(handOf(n,"server")&&!isUnallocated(id)&&domainOf(id))del.push(tctxDanger(i18n("Исключить из домена"),act("excludeFromDomain",id)));
    if(handOf(n,"folder")){
      del.push(tctxDanger(i18n("Убрать все объекты"),act("clearFolder",id)));
      if(canDeleteKind("folder"))del.push(tctxDanger(i18n("Удалить папку"),act("deleteFolder",id)));
    }
    if(n.type==="archive"&&canDeleteKind("archive"))del.push(tctxDanger(i18n("Удалить хранилище"),act("deleteArchive",id)));
    if(n.type==="vol"&&canDeleteKind("volume")){
      const vw=volDelWhy(volById(id));
      del.push(tctxDanger(tctxWhy(i18n("Удалить том"),vw),act("deleteVolume",id),!!vw));
    }
    if(handOf(n,"domain")&&canDeleteKind("domain"))del.push(tctxDanger(i18n("Удалить домен"),act("deleteDomain",id),!canDeleteDomain()));
    if(canTreeCtxDelete(n))del.push(tctxDanger(i18n("Удалить"),act("deleteTreeNode",id)));
    groups.push(del);
  }
  rcShow(groups.filter(g=>g.length).map(g=>g.join("")).join(tctxSep()),xy);
}
function rcGoItems(id){
  return[...(sel===id?[]:[tctxItem(i18n("Открыть"),["rcOpenNode",id],null,false,"tctx-default")]),
    tctxItem(i18n("Открыть в новой вкладке"),`ctxOpenNewTab('${id}')`,tctxNewTabIcon())];
}
// В срезе показаны только его объекты: контейнер в «Детекторах» и «Хранилищах» предлагает только их.
function rcSliceItems(n){
  const id=n.id;
  // «Все параметры» — общая форма вида, как в меню openTreeCtx: в каждом коротком меню среза, где у объекта она есть
  const fa=formAllCtxItem(n,(fn,...args)=>["ctxThen",id,fn,...args]),faG=fa?[fa]:[];
  if(handOf(n,"det")){
    const cam=find(id)?.p,own=[];
    // Пункты карточки вида детектора: сброс к умолчаниям, применить к другим (acts.ctx, как у камеры)
    cardFn(n,"acts.ctx")?.(n,(fn,...args)=>["rcRun",fn,...args],own);
    // Создать поддетектор — первым пунктом после «Открыть»: в дереве нет постоянной строки «Создать…»
    return[rcGoItems(id),
      [...(dwHasSubs(n)?[tctxItem(i18n("Создать поддетектор…"),["rcRun","dwSubCreate",id],tctxPlusIcon())]:[]),
       ...(rulePresetFor(n)?[tctxItem(i18n("Создать правило по событию…"),["rcRun","ruleFromDevice",id])]:[]),
       ...faG,...own],
      canFav(n)?[tctxItem(isFav(id)?i18n("Убрать из избранного"):i18n("В избранное"),["toggleFav",id,sel===id&&selCtx?selCtx:null],tctxStarIcon())]:[],
      cam?[tctxDanger(`${i18n("Удалить")}…`,["rcRun","deleteDetector",cam.id,id])]:[]];
  }
  if(slice==="det"&&handCam(n))return[rcGoItems(id),[tctxItem(i18n("Добавить детекторы…"),["rcRun","detCreateOpen",id],tctxPlusIcon())],faG];
  if(slice==="det"&&typeIn(n,["domain","server","folder","nofolder","unalloc"]))
    return[rcGoItems(id),[tctxItem(i18n("Добавить детекторы…"),["rcRun","detCreateOpen"],tctxPlusIcon())].concat(WIZ.detsrv&&handOf(n,"server")?[tctxItem(i18n("Добавить на сервер…"),["rcRun","detSrvAdd",id],tctxPlusIcon())]:[]),faG];
  if(slice==="arch"&&(handOf(n,"domain")||handOf(n,"server"))){
    const own=handOf(n,"server")?serverArchives(id):[];
    // Кнопки «Исключить из домена» внизу карточки нет: пункт есть в «Ещё» на всех срезах с карточкой сервера, и в этом тоже
    const excl=handOf(n,"server")&&!isUnallocated(id)&&domainOf(id)?[tctxDanger(i18n("Исключить из домена"),["rcRun","excludeFromDomain",id])]:[];
    return[rcGoItems(id),
      canCreateKind("archive")?[tctxItem(i18n("Создать хранилище…"),["rcRun","addArchive",id],tctxPlusIcon())]:[],
      faG,
      [...(own.length===1?[tctxDanger(`${i18n("Удалить хранилище")} «${escHtml(locName(own[0]))}»…`,["rcRun","deleteArchive",own[0].id])]:[]),...excl]];
  }
  return null;
}
function rcDetKind(k,xy,el){
  const here=detListOn()&&dl.kind===k;
  rcShow([...(here?[]:[tctxItem(i18n("Открыть"),["rcRun","detKindPick",k],null,false,"tctx-default"),tctxSep()]),
    tctxItem(i18n("Добавить детекторы…"),["rcDetAdd",k],tctxPlusIcon())].join(""),xy);
  rcMark(el);
}
function rcDetAdd(k){closeTreeCtx();if(dl.kind!==k){dl.kind=k;if(detListOn())paint()}detCreateOpen()}
function rcRun(fn,...args){closeTreeCtx();onFn(fn)(...args)}
function treeCtx(e,id,row){
  if(rcNative(e))return;
  e.preventDefault();e.stopPropagation();
  if(app!=="hw")return;
  const f=find(id);if(!f||!canTreeCtx(f.n))return;
  openTreeCtx(f.n,rcPoint(e));
  rcMark(row||e.currentTarget?.closest?.(".n")||e.currentTarget);
  if(rcByKey(e))rcFocusFirst();
}
// Набранное, но не сохранённое имя: перерисовка строит поле заново, и текст берётся отсюда, а не из объекта
let treeRenameDraft=null;
function treeRenameDraftSet(v){return treeRenameDraft=v}
// Занятое имя видно сразу, а не после нажатия Enter: подсвечиваем по вводу.
function treeRenameInput(el,id){
  treeRenameDraft={id,field:treeRenameField,v:el.value};
  const n=find(id)?.n;
  if(!n||!handOf(n,"domain")||treeRenameField!=="name")return;
  const err=domainNameError(el.value,id);
  el.classList.toggle("dup",!!err);el.dataset.tip=err;
}
function treeRenameKey(e,id){
  e.stopPropagation();
  if(e.key==="Enter"){e.preventDefault();e.target.blur()}
  else if(e.key==="Escape"){e.preventDefault();cancelTreeRename()}
}
let treeRenamePending=false;
// Переименование — PATCH /units/{uid} для объекта любого вида: имя сверху, короткое имя — свойство; ответ — объект
const RENAME_API=new Set(["device","domain","server","folder","archive","vol"]);
// Прототип 124: имя из дерева — строка черновика. У домена имя — правка поля (edits), у остальных — поле карточки
// «Имя» или «Короткое имя» (cardDraft.fields): дерево и карточка правят одно поле одного черновика
const DRAFT_NAME_FLD={name:"Имя",short:"Короткое имя"};
function treeDraftRename(n,field,v,kind){
  const rec=draftFor(n),cur=String(n[field]??"");
  if(kind==="domain"&&field==="name"){const key=editKey(n.id,"name");if(v===cur)delete edits[key];else edits[key]=v}
  else{
    const l=DRAFT_NAME_FLD[field],fs=rec.draft.fields,was=fs[l],from=was?was.from:cur;
    if(v===from)delete fs[l];else fs[l]={from,to:v,base0:was?was.base0:n[field]};
  }
  if(sel===n.id&&cardDraft?.id===n.id){dirtySet(true);cardFootRefresh()}
  if(!draftCount(n.id))return;
  toastAction("tree-ren",`${i18n(field==="short"?"Короткое имя в плане":"Имя в плане")}: «${v}»`,i18n("Показать план"),()=>{pick(n.id);if(cardDraft?.id===n.id)cardPlan()},8000);
}
// Имя из черновика вкладки, если оно там есть: дерево показывает его курсивом
function draftNameOf(n,field){
  const d=cardDraft&&cardDraft.id===n.id?cardDraft:TAB_DRAFT.get(n.id)?.draft;
  if(field==="name"&&handOf(n,"domain")){const v=edits[editKey(n.id,"name")];if(v!=null)return v}
  const f=d?.fields?.[DRAFT_NAME_FLD[field]];return f?f.to:null;
}
function commitTreeRename(id,val){
  if(treeRenameId!==id)return;
  if(pendingDelHas(id)){treeRenameIdSet(null);treeRenameFieldSet("name");treeRenameDraft=null;renderTree();delRefuse(id);return}
  const f=find(id);
  // Объект API: имя уходит в черновик вкладки (прототип 124), на сервер — по «Применить»
  const kind=isApiDevice(f?.n)?"device":typeIn(f?.n,RENAME_API)&&hwVer.has(id)?f.n.type:null;
  if(kind&&!(kind!=="device"&&treeRenameField==="short")){
    if(treeRenamePending)return;
    const field=treeRenameField==="short"?"short":"name",v=String(val||"").trim();
    const err=field!=="name"?"":!v?i18n("Укажите имя"):kind==="domain"?domainNameError(v,id):"";
    if(err){toast(err);requestAnimationFrame(()=>{const el=document.querySelector(".nm-inp");if(el){el.focus();el.select&&el.select()}});return}
    if(busyRefuse(id)){treeRenameIdSet(null);treeRenameFieldSet("name");renderTree();return}
    // Прототип 124: имя — в черновик вкладки, в то же поле, что и у карточки. Сервер получит его по «Применить»
    treeDraftRename(f.n,field,v,kind);
    treeRenameIdSet(null);treeRenameFieldSet("name");treeRenameDraft=null;
    treeMatchCache.clear();searchMatchCache.clear();renderTree();
    if(sel===id)gear();
    return;
  }
  if(treeRenameField==="short"){
    if(f)f.n.short=String(val||"").trim();
    treeRenameIdSet(null);treeRenameFieldSet("name");renderTree();
    if(sel===id)gear();
    return;
  }
  const name=String(val||"").trim();
  const err=!name?i18n("Укажите имя"):(handOf(f?.n,"domain")?domainNameError(name,id):"");
  if(err){toast(err);requestAnimationFrame(()=>{const el=document.querySelector(".nm-inp");if(el){el.focus();el.select&&el.select()}});return}
  if(f)f.n.name=name;
  treeRenameIdSet(null);treeRenameFieldSet("name");renderTree();
  if(sel===id)gear();
}
// Уход фокуса сохраняет имя. Перерисовка заменяет поле, и Chrome шлёт blur полю, которое уходит из разметки: это
// не уход человека, поле остаётся открытым (renderTree ставит фокус в новое поле)
function treeRenameBlur(id,val){
  if(paintBusy)return;
  commitTreeRename(id,val);
}
function cancelTreeRename(){
  if(!treeRenameId)return;
  treeRenameIdSet(null);treeRenameFieldSet("name");renderTree();
}
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({ctxRename,rcDetAdd,rcRun,treeCtx,treeRenameBlur,treeRenameInput,treeRenameKey,treeRowCtx});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,dirtySet,i18n,ic,locName,lu,onEv,onFn,onReg,searchMatchCache,sel,selSet,slice,STAR_ON,tabSet,
  treeMatchCache,treeRenameField,treeRenameFieldSet,treeRenameId,treeRenameIdSet,treeSel,tview,WIZ} from "./boot.js";
import {can,canCreateKind,canDeleteAny,canDeleteKind,canDeleteNode,cardFn,handCam,handOf,hwVer,isSchemaNode,
  isUnitNode,kindCan,KINDS,nodeKind,typeIn} from "./data-kinds.js";
import {formAllCtxItem,unitAbsentMeta} from "./schema-forms.js";
import {DOMAIN_TAB_NEEDS,needsMet,serverArchives,srvAddItem,srvLicWhy,volById} from "./system-model.js";
import {cam,domainOf,find,isUnallocated,unallocDomainOf} from "./automation-server.js";
import {canDeleteDomain,cardDraft,cardFootRefresh,cardPlan,domainNameError,draftCount,draftFor,editKey,edits,
  TAB_DRAFT} from "./drafts.js";
import {isSvc,treeKind} from "./net-poll.js";
import {closeTreeCtx,escHtml,setD,toast} from "./nav-toasts.js";
import {canFav,fs,isFav,paintBusy,pick,renderTree} from "./tree.js";
import {resetTreeSel,selCtx} from "./tree-rows.js";
import {expandTo} from "./tree-nav.js";
import {addTreeLabel} from "./export-template.js";
import {inSlice} from "./tree-slices.js";
import {gear,tabOpen} from "./card-tabs.js";
import {tctxWhy,unallocAddable} from "./devices.js";
import {canFolderMove,canFolderPick,cutBuf,pasteWhy,tfFolders} from "./folders.js";
import {detListOn,dl,dwHasSubs} from "./detectors.js";
import {detCreateOpen} from "./detector-wizard.js";
import {mvCan} from "./video.js";
import {rulePresetFor} from "./schedules-modes.js";
import {volDelWhy} from "./storage.js";
import {paint} from "./paint.js";
import {bulkSelNodes,busyRefuse,rcByKey,rcFocusFirst,rcMark,rcNative,rcPoint,rcShow,SEL_IC} from "./shell.js";
import {delRefuse,isApiDevice,pendingDelHas,toastAction} from "./queue.js";
export {cancelTreeRename,canRenameShort,canTreeCtx,canTreeCtxAdd,canTreeCtxDelete,commitTreeRename,ctxRename,
  DRAFT_NAME_FLD,draftNameOf,inTreeView,openTreeCtx,rcDetAdd,rcDetKind,rcGoItems,rcRun,rcSliceItems,RENAME_API,
  renameWhy,tctxDanger,tctxFolderIcon,tctxItem,tctxNewTabIcon,tctxPlusIcon,tctxSep,tctxStarIcon,treeCtx,treeCtxAttr,
  treeDraftRename,treeRenameBlur,treeRenameDraft,treeRenameDraftSet,treeRenameInput,treeRenameKey,treeRenamePending,
  treeRowCtx};
