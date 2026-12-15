// ── Строки дерева ─────────────────────────────────────────────────────────
// Строка объекта: значок, имя, метки, статус, счётчик, отметка выбора и место строки (контекст ветки)
function treeIconHtml(n){
  // Сервер/домен без сигнала — та же иконка + красный крестик (сетка не плывёт)
  if((handOf(n,"server")||handOf(n,"domain"))&&hasNoSignal(n)){
    const tip=infraNoSignalLabel(n);
    return`<span class="ici ici-${n.type} ici-stmark ici-nosig" role="img" data-st="infra" data-st-id="${escHtml(n.id)}" aria-label="${tip}">${IC[n.type]||"•"}<span class="ici-overlay" aria-hidden="true">${IC_NOSIG_BADGE}</span></span>`;
  }
  if(handCam(n)&&n.ruleOff){
    const rt=ruleTmpTitle();
    return`<span class="ici ici-camera ici-stmark ici-ruletmp" role="img" data-st="ruletmp" data-st-id="${escHtml(n.id)}" aria-label="${rt}">${IC.camera||"•"}<span class="ici-overlay" aria-hidden="true">${IC_RULETMP_BADGE}</span></span>`;
  }
  return ic(n.type==="archive"&&archNoCams(n)?"asinc":n.type);
}
// В строке дерева — то же, простой знак маской (ict)
function treeRowIcon(n){
  if((handOf(n,"server")||handOf(n,"domain"))&&hasNoSignal(n)||handCam(n)&&n.ruleOff)return treeIconHtml(n);
  // Знак объекта сервера (динамик сервера, пульт) называет вид: подпись из /kinds
  if(isSrvSvc(n)){const t=escHtml(kindText(nodeKind(n)));return ict(n.type).replace('<span class="ici ',`<span role="img" data-tip="${t}" aria-label="${t}" class="ici `)}
  return ict(n.type==="archive"&&archNoCams(n)?"asinc":n.type);
}
function treeCountVal(n,shownLen){
  if(hasSliceContext()&&typeIn(n,["server","domain","ipsrv"]))return sliceParentCount(n.id);
  if(handOf(n,"server"))return hasNoSignal(n)?0:(shownLen||serverDeviceCount(n));
  if(handOf(n,"domain"))return hasNoSignal(n)?0:(shownLen||domainServerCount(n));
  if(handOf(n,"ipsrv"))return shownLen||serverDeviceCount(n);
  return 0;
}
function treeCntSlot(n,shownLen,expanded){
  // Фиксированная колонка числа — выравнивает статусы у устройств
  const typed=!typeFilts.size||matchesType(n);
  const stated=!statusFilts.size||matchesStatus(n);
  let v=0;
  if(!expanded&&((!typeFilts.size&&!statusFilts.size)||(typed&&stated)))v=treeCountVal(n,shownLen)||0;
  return`<span class="n-cnt">${v||""}</span>`;
}
function treeStatusSlot(n){
  const empty=`<span class="n-tail"></span>`;
  const typed=!typeFilts.size||matchesType(n);
  const stated=!statusFilts.size||matchesStatus(n);
  if((typeFilts.size||statusFilts.size)&&!(typed&&stated))return empty;
  if(handOf(n,"server")||handOf(n,"domain"))return empty;
  if(handCam(n)&&n.ruleOff)return empty;
  if(handOf(n,"ipsrv")||canToggleEnabled(n))return statusMarkHtml(n)||empty;
  return empty;
}
// Причина «нет сигнала» словом — перед IP: значок стоит в колонке статуса,
// а IP и счётчики остаются ровной колонкой.
// Прототип 39: причину «нет сигнала» строка показывает только значком в колонке статуса (statusMarkHtml).
// Слово — в окне у значка (stTip), в подсказке строки (treeRowTip) и в карточке.
function treeRowMeta(n,q,shownLen,expanded,ctx,tagsX=""){
  // Справа: теги (IP…) → число → статус — как на макете
  const st=treeStatusSlot(n);
  return treeTail({tags:tagsX+treeAttrTags(n,q),cnt:treeCntSlot(n,shownLen,expanded),status:st,acts:n.id,ctx});
}
// Один и тот же объект попадает в дерево несколько раз (разные папки,
// сервер и его GPU). Контекст строки различает эти вхождения,
// чтобы подсвечивалась и раскрывалась именно та ветка, по которой кликнули.
let selCtx=null;
function selCtxSet(v){return selCtx=v}
function treeRowPick(id,ctx){return ` data-pick="${id}"`+(ctx?` data-ctx="${ctx}"`:"")+(cutBuf&&cutBuf.ids.includes(id)?" data-cut":"")}
function normalizeTreeCtx(ctx){
  // Камера стоит и под сервером («srv:»), и под хранилищем («arch:») —
  // это два разных места, контекст различает их.
  return ctx||null;
}
function sameCtx(ctx){
  const chosen=normalizeTreeCtx(selCtx);
  if(!chosen&&ctx?.startsWith("srv:"))return cameraTreeServer(sel)?.id===ctx.slice(4);
  // Место не задано (переход по ссылке): в раскладке по папкам отмечена строка в первой папке устройства
  if(!chosen&&ctx?.startsWith("f:"))return treeFoldersOf(sel)[0]?.id===ctx.slice(2).split("|")[0];
  if(!chosen&&ctx?.startsWith("nf:"))return true;
  return(chosen||"")===(normalizeTreeCtx(ctx)||"");
}
let detHostRow=null;
function detHostRowSet(v){return detHostRow=v}
function detHostMark(){
  if(!detHostRow||find(sel)?.p?.id!==detHostRow)return;
  const q=`#tree .n[data-pick="${detHostRow}"]`;
  (selCtx&&document.querySelector(`${q}[data-ctx="${selCtx}"]`)||document.querySelector(q))?.classList.add("on");
}
function rowOn(id,ctx){return sel===id&&sameCtx(ctx)?"on":""}
// Отмечен ли объект именно в этой строке. Место не задано — галочка у
// основного вхождения: камера с сервером отмечена под сервером, не под хранилищем.
function selShownAt(id,ctx){
  if(!treeSel.has(id))return false;
  const w=selWhere.get(id)??null;
  if(w!==null)return w===(normalizeTreeCtx(ctx)||null);
  return!ctx?.startsWith("arch:")||!cameraTreeServer(id);
}
// Контекст, который получают строки внутри контейнера: камеры сервера и
// хранилища различаются, остальное — без контекста.
// Под хранилищем камера (и регистратор) нужны ради записи — открываем сразу
// вкладку «Архив»; под сервером — обычная карточка.
function archCtxTab(n,ctx){return ctx?.startsWith("arch:")&&(handCam(n)||handOf(n,"ipsrv"))?"rec":null}
// Под хранилищем камер в дереве нет: его галочка отмечает их там, где они стоят.
function childSelCtx(n){return handOf(n,"server")?"srv:"+n.id:null}
// Отмечен ли объект внутри контейнера. Камера сервера стоит у него в
// нескольких местах — в списке камер, под его GPU, в «Без записи» домена, —
// и где бы её ни отметили, она внутри этого сервера: галочка сервера считает
// её так же, как домен. Иначе камера, отмеченная под GPU, давала «частично»
// домену, а сервер между ними оставался пустым. Место отметки различает
// только строка самой камеры (selShownAt).
function selShownIn(x,cc){return treeSel.has(x.id)}
// Отметить можно любой объект дерева — камеру вместе с SMS-шлюзом, сервер,
// папку, домен, хранилище, том. Галочка, которой нет, ставит в тупик: «а этот
// почему нельзя?». Что из отмеченного можно править вместе, решает карточка
// выборки, а не галочка. Не отмечаются только строки-списки, которые сами не
// объекты: «Нераспределённые серверы», «Без записи», «Без папки», найденные,
// GPU сервера — их галочка отмечает всё, что в них лежит.
const NOT_PICKABLE=new Set(["unalloc","gpu","norec","nofolder","found","founddev"]);
function canMultiPick(n){return!!n&&!NOT_PICKABLE.has(n.type)}
// Что отмечает сама строка дерева. В «Детекторах» работают с детекторами: домен,
// папка и камера там только отмечают детекторы, что под ними.
function selRowPick(n){return canMultiPick(n)&&!(slice==="det"&&app==="hw"&&!handOf(n,"det"))}
function treeRowHi(id,ctx){
  const on=sel===id&&sameCtx(ctx),mark=selShownAt(id,ctx);
  if(on&&mark)return"on mark";
  if(on)return"on";
  if(mark)return"mark";
  return"";
}
function resetTreeSel(id,ctx){
  treeSel.clear();
  const f=id?find(id):null;
  if(f&&canMultiPick(f.n)){treeSel.add(id,ctx);treeAnchorSet(id)}
  else treeAnchorSet(id||null);
}
function visibleMultiIds(){
  return[...document.querySelectorAll("#tree .n[data-pick]")].map(el=>el.dataset.pick).filter(id=>{
    const f=find(id);return f&&selRowPick(f.n);
  });
}
// Диапазон — по строкам, а не по id: камера может стоять в дереве дважды,
// и галочка встаёт на первое её вхождение, попавшее в диапазон.
function applyShiftRange(id,ctx){
  const rows=[...document.querySelectorAll("#tree .n[data-pick]")].filter(el=>{const f=find(el.dataset.pick);return f&&selRowPick(f.n)});
  const ids=rows.map(el=>el.dataset.pick);
  const at=(x,c)=>{const i=rows.findIndex(el=>el.dataset.pick===x&&(el.dataset.ctx||null)===(c||null));return i<0?ids.indexOf(x):i};
  let from=treeAnchor&&ids.includes(treeAnchor)?treeAnchor:null;
  if(!from)from=ids.includes(sel)?sel:id;
  const a=at(from,from===sel?selCtx:selWhere.get(from)),b=at(id,ctx);
  treeSel.clear();
  if(a<0||b<0){treeSel.add(id,ctx);treeAnchorSet(from||id);return}
  const lo=Math.min(a,b),hi=Math.max(a,b);
  rows.slice(lo,hi+1).forEach(el=>{if(!treeSel.has(el.dataset.pick))treeSel.add(el.dataset.pick,el.dataset.ctx)});
}
function treeNameCell(n,q){
  if(treeRenameId===n.id){
    const dr=treeRenameDraft,val=dr&&dr.id===n.id&&dr.field===treeRenameField?dr.v:treeRenameField==="short"?String(draftNameOf(n,"short")??n.short??""):(draftNameOf(n,"name")??n.name??"");
    const err=handOf(n,"domain")&&treeRenameField==="name"?domainNameError(val,n.id):"";
    return `<input class="nm-inp ${err?"dup":""}" value="${escHtml(val)}" data-tip="${escHtml(err)}" ${onEv("click",onEv.stop)} ${onEv("mousedown",onEv.stop)} ${onEv("input",["treeRenameInput",onEv.el,`${n.id}`])} ${onEv("keydown",["treeRenameKey",onEv.event,`${n.id}`])} ${onEv("blur",["treeRenameBlur",`${n.id}`,onEv.value])}>`;
  }
  return displayNameHtml(n,q);
}
function treeAttrTags(n,q){
  if(!treeTags.size)return"";
  const inner=TREE_TAG_ORDER.filter(f=>treeTags.has(f)).map(f=>{
    if(f==="id"&&!showTreeIdTag(n))return"";
    // Камера регистратора — канал, а не адрес: IP один, у самого регистратора.
    // Прототип 39: канал и IP строка не показывает, они в подсказке строки (treeRowTip).
    // IP появляется, только когда поиск нашёл объект по IP.
    if(f==="ip"&&handCam(n)&&!n.ip&&ipsrvOwnerNode(n))return"";
    const val=fieldText(n,f);if(!val)return"";
    // IP не режем — иначе «съедается» слева; остальное можно укоротить
    const trunc=f!=="ip"&&val.length>16;const shown=trunc?val.slice(0,14):val;
    const inScope=searchScopeFields().includes(f);
    const hit=!!q&&inScope&&val.toLowerCase().includes(q);
    if(f==="ip"&&!hit)return"";
    const body=hit?hlText(shown,q)+(trunc?"…":""):escHtml(shown)+(trunc?"…":"");
    return`<span class="tag${f==="ip"?" tag-ip":""}${hit?" hit":""}" data-tip="${escHtml(FIELD_LABELS[f])}: ${escHtml(val)}">${body}</span>`;
  }).join("");
  return inner?`<span class="n-tags">${inner}</span>`:"";
}
function treeCntHtml(n){
  return`<span class="n-cnt">${n||""}</span>`;
}
function treeChevron(id,kind,hasKids,op){
  if(!hasKids)return`<span class="tw"></span>`;
  const fn={dom:"toggleDom",srv:"toggleSrv",node:"toggleNode"}[kind]||"toggleNode";
  return`<span class="tw" ${onEv("click",[fn,id,onEv.event])}>${op?TW_OPEN:TW_SHUT}</span>`;
}
function treeExpandMeta(id,kind,hasKids){return hasKids?` data-tid="${id}" data-tkind="${kind}"`:""}
function nrow(n,l,ctx){
  if(treeHidQ(n))return"";
  const q=qval();
  const det=handOf(n,"det");
  if(det?!n.builtin:treeKind(n)!==tview)return"";
  if(q&&!vis(n,q))return"";
  if(!det&&!selfInView(n)&&!kids(n).some(hasTreeIn))return"";
  // Детектор раскрывается до поддетекторов — как в срезе «Детекторы» (gdetrow)
  const dt=det?dwTreeDet(n,ctx):null,ek=dt?dt.ok:n.id;
  const k=dt?[]:ipsTreeKids(n,ctx,treeKids(n)),hasKids=dt?dt.sp:k.length>0||!!n._more,op=dt?dt.op:open.has(n.id)||(autoExpand()&&hasKids);
  const shown=k.filter(d=>hasTreeIn(d)&&(!q||vis(d,q)));
  const st=nodeStatus(n);
  const childOff=canToggleEnabled(n)&&st.off;
  let h=`<div class="n ${treeRowHi(n.id,ctx)} ${childOff?"off":""}${handOf(n,"ipsrv")?sliceParentClass(n.id):""}${treeRenameId===n.id?" renaming":""}" style="--l:${l}"${treeRowPick(n.id,ctx)}${treeCtxAttr(n.id)}${treeExpandMeta(ek,"node",hasKids)}>
    ${treeChevron(ek,"node",hasKids,op)}
    ${treeRowIcon(n)}<span class="nm">${treeNameCell(n,q)}</span>${dt?dt.badge:""}${treeRowMeta(n,q,shown.length,op,ctx,dt?dt.plus:"")}</div>`;
  if(op)h+=dt?dt.kids(l+1):shown.map(x=>nrow(x,l+1,ctx)).join("")+treeMoreRow(n.id,l+1);
  return h}
function svcrow(n,l){
  const q=qval();
  if(!selfInView(n))return"";
  // Объект плагина несёт найденные устройства (F82): дочерние объекты — под ним, строка раскрывается. Не прочитанные
  // дети (_more) — стрелка и «Загрузка…», как у nrow; найденный поиском ребёнок оставляет и родителя
  const kids=(n.devices||[]).filter(d=>!treeHidQ(d)&&selfInView(d)&&(!q||vis(d,q)));
  if(!matchesSearch(n,q)&&!kids.length)return"";
  const has=kids.length>0||!!n._more,op=has&&(open.has(n.id)||autoExpand());
  return `<div class="n ${sel===n.id?"on":""}${treeRenameId===n.id?" renaming":""}" style="--l:${l}"${treeRowPick(n.id)}${treeCtxAttr(n.id)}${has?treeExpandMeta(n.id,"node",true):""}>
    ${has?treeChevron(n.id,"node",true,op):`<span class="tw"></span>`}${treeRowIcon(n)}<span class="nm">${treeNameCell(n,q)}</span>${treeTail({tags:treeAttrTags(n,q),status:treeStatusSlot(n),acts:n.id})}</div>`+(op?kids.map(d=>svcrow(d,l+1)).join("")+treeMoreRow(n.id,l+1):"");
}
function srow(s,l=1,bare=false){
  const q=qval();
  if(bare){
    if((statusFilts.size&&slice!=="srv")||!matchesStatus(s)||!matchesSearch(s,q))return"";
    // Нераспределённые ещё не подключены к домену — всегда серым
    let h=`<div class="n srv ${sel===s.id?"on":""} off${sliceParentClass(s.id)}${treeRenameId===s.id?" renaming":""}" style="--l:${l}"${treeRowPick(s.id)}${treeCtxAttr(s.id)}>
      <span class="tw"></span>
      ${treeRowIcon(s)}<span class="nm">${treeNameCell(s,q)}</span>${treeTail({tags:treeAttrTags(s,q),acts:s.id})}</div>`;
    return h;
  }
  const offline=hasNoSignal(s);
  const srvSlice=slice==="srv";        // опись сервера: архивы, GPU, службы
  // Статус отбирает объекты среза: сервер без найденного показан только в «Серверах»
  const srvHit=(srvSlice||!statusFilts.size)&&matchesStatus(s)&&matchesSearch(s,q);
  // Нет сигнала — дочерние в дереве не показываем
  const archs=offline?[]:serverArchives(s.id);
  const devs=offline?[]:(s.devices||[]).filter(d=>!handOf(d,"det")&&!detSrvObj(d));
  const gpu=offline||slice==="acfa"?null:serverGpu(s);
  const svcs=devs.filter(d=>!q||matchesSearch(d,q)||vis(d,q));
  // Камеры стоят под сервером (и без записи, и на сетевом хранилище);
  // под хранилищем их в дереве нет — только счётчик.
  const cams=offline?[]:serverCameras(s.id);
  // Устройства сервера без камер: блок входов, SIP, источник событий. Регистратор с камерами стоит через них
  const others=offline||srvSlice?[]:serverOtherDevices(s.id).filter(x=>!(handOf(x,"ipsrv")&&cams.some(c=>ipsrvOwnerNode(c)===x)));
  // Свёрнутый сервер: строки внутри не строятся — нужно только знать, есть ли хоть одна (стрелка, серый сервер).
  // Части те же и в том же порядке, проверка — до первой непустой строки
  const want=open.has(s.id)||autoExpand(),ctxS="srv:"+s.id;
  const kidsHtml=want?(srvSlice?"":recordedCameraRows(cams,l+1,ctxS))
    +others.map(x=>nrow(x,l+1,ctxS)).join("")
    +archs.map(a=>arow(a,l+1)).join("")
    +(gpu?gpurow(s,l+1):"")+svcs.map(d=>svcrow(d,l+1)).join(""):"";
  const anyKid=want?!!kidsHtml:(!srvSlice&&recordedCameraAny(cams,l+1,ctxS))||others.some(x=>nrow(x,l+1,ctxS)!=="")
    ||archs.some(a=>arow(a,l+1)!=="")||(!!gpu&&gpurow(s,l+1)!=="")||svcs.some(d=>svcrow(d,l+1)!=="");
  const unread=!offline&&!srvSlice&&sliceUnread(s.id);
  // Непрочитанный сервер «может содержать что угодно» и стоит в дереве — но не после прохода по тексту: проход искал по
  // всему срезу, найденное уже пришло. Иначе при одном найденном стоят все непрочитанные серверы, раскрытые отбором.
  // Стрелка у найденного по имени сервера остаётся (hasKids): его можно раскрыть и прочитать
  if(!srvHit&&!anyKid&&!(unread&&!(qval()&&filtDoneAll())))return"";
  const cnt=srvSlice?devs.length:(treeCount(s.id)??cams.length);
  const hasKids=anyKid||unread;
  const op=hasKids&&want;
  let h=`<div class="n srv ${sel===s.id?"on":""}${sliceParentClass(s.id)}${treeRenameId===s.id?" renaming":""}" style="--l:${l}"${treeRowPick(s.id)}${treeCtxAttr(s.id)}${treeExpandMeta(s.id,"srv",hasKids)}>
    ${treeChevron(s.id,"srv",hasKids,op)}
    ${treeRowIcon(s)}<span class="nm">${treeNameCell(s,q)}</span>${treeRowMeta(s,q,cnt,op)}</div>`;
  if(op)h+=kidsHtml+treeMoreRow(s.id,l+1);
  return h}
function drow(d){
  const q=qval();
  // Без связи с доменом ответы несут только своё: показываем, что есть, чужое не считаем удалённым
  const offline=false;
  const selfHit=(slice==="srv"||!statusFilts.size)&&matchesStatus(d)&&matchesSearch(d,q);
  // Свёрнутый домен: строки серверов и групп не строятся — только проверка, есть ли хоть одна (по порядку, до первой)
  const want=open.has(d.id)||autoExpand(),nets=offline?[]:domainArchives(d.id);
  // Устройство без сервера стоит прямо под доменом, после серверов и их групп
  const loose=slice!=="srv"&&!offline?serverlessDevices(d.id).filter(n=>hasTreeIn(n)&&(!q||vis(n,q))):[];
  const childHtml=want?(offline?"":d.servers.map(s=>srow(s,1)).filter(Boolean).join(""))+nets.map(a=>arow(a,1)).join(""):"";
  const uaHtml=!want||offline?"":(slice==="srv"?urow(1,d):urow(1,d)+norow(d,1)+loose.map(n=>nrow(n,1)).join(""));
  const anyKid=want?!!(childHtml||uaHtml):!offline&&(d.servers.some(s=>srow(s,1)!=="")||nets.some(a=>arow(a,1)!=="")
    ||urow(1,d)!==""||slice!=="srv"&&(norow(d,1)!==""||loose.some(n=>nrow(n,1)!=="")));
  if(!selfHit&&!anyKid)return"";
  const hasKids=anyKid||(!offline&&sliceUnread(d.id));
  const op=hasKids&&want;
  let h=`<div class="n srv ${sel===d.id?"on":""}${sliceParentClass(d.id)}${treeRenameId===d.id?" renaming":""}"${treeRowPick(d.id)}${treeCtxAttr(d.id)}${treeExpandMeta(d.id,"dom",hasKids)}>
    ${treeChevron(d.id,"dom",hasKids,op)}
    ${treeRowIcon(d)}<span class="nm">${treeNameCell(d,q)}</span>${treeRowMeta(d,q,domainServerCount(d),op)}</div>`;
  if(op){
    if(d.online===false)h+=`<div class="n n-more" style="--l:1"><span class="tw"></span><span class="nm sub">${i18n("Нет связи с доменом. Консоль показывает только свои данные")}</span></div>`;
    if(childHtml)h+=childHtml;
    h+=uaHtml+treeMoreRow(d.id,1);
  }
  return h}
function urow(l,domain){
  const q=qval(),ua=unallocNode(domain),list=domain.unallocServers;
  const selfHit=!q||matchesSearch(ua,q);
  const childHtml=list.map(s=>srow(s,l+1,true)).filter(Boolean).join("");
  if(statusFilts.size&&!childHtml)return"";
  if(!selfHit&&!childHtml&&q)return"";
  const op=open.has(ua.id)||autoExpand();
  let h=`<div class="n srv ${sel===ua.id?"on":""}${sliceParentClass(ua.id)}" style="--l:${l}" data-pick="${ua.id}"${treeCtxAttr(ua.id)}${treeExpandMeta(ua.id,"dom",true)}>
    ${treeChevron(ua.id,"dom",true,op)}
    ${ict("unalloc")}<span class="nm">${displayNameHtml(ua,q)}</span>${treeTail({cnt:treeCntHtml(hasSliceContext()?sliceParentCount(ua.id):list.length)})}</div>`;
  if(op)h+=childHtml;
  return h}
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,detSrvObj,FIELD_LABELS,i18n,IC,ic,IC_NOSIG_BADGE,IC_RULETMP_BADGE,ict,onEv,open,sel,selWhere,slice,
  statusFilts,TREE_TAG_ORDER,treeAnchor,treeAnchorSet,treeRenameField,treeRenameId,treeSel,treeTags,tview,TW_OPEN,
  TW_SHUT,typeFilts} from "./boot.js";
import {handCam,handOf,kindText,nodeKind,typeIn} from "./data-kinds.js";
import {treeHidQ} from "./schema-forms.js";
import {archNoCams,domainArchives,serverArchives,serverCameras,serverGpu,treeFoldersOf} from "./system-model.js";
import {cameraTreeServer,find,ipsrvOwnerNode,kids,serverlessDevices,showTreeIdTag,
  unallocNode} from "./automation-server.js";
import {domainNameError} from "./drafts.js";
import {canToggleEnabled,domainServerCount,hasNoSignal,infraNoSignalLabel,isSrvSvc,matchesStatus,matchesType,
  nodeStatus,ruleTmpTitle,serverDeviceCount,statusMarkHtml,treeKind} from "./net-poll.js";
import {autoExpand,displayNameHtml,escHtml,fieldText,hlText,matchesSearch,qval,
  searchScopeFields} from "./nav-toasts.js";
import {filtDoneAll,sliceUnread,treeCount,treeMoreRow,treeTail} from "./tree.js";
import {draftNameOf,treeCtxAttr,treeRenameDraft} from "./tree-menu.js";
import {arow,dwTreeDet,gpurow,hasSliceContext,hasTreeIn,ipsTreeKids,norow,recordedCameraAny,recordedCameraRows,
  selfInView,serverOtherDevices,sliceParentClass,sliceParentCount,treeKids,vis} from "./tree-slices.js";
import {cutBuf} from "./folders.js";
export {applyShiftRange,archCtxTab,canMultiPick,childSelCtx,detHostMark,detHostRow,detHostRowSet,drow,
  normalizeTreeCtx,NOT_PICKABLE,nrow,resetTreeSel,rowOn,sameCtx,selCtx,selCtxSet,selRowPick,selShownAt,selShownIn,
  srow,svcrow,treeAttrTags,treeChevron,treeCntHtml,treeCntSlot,treeCountVal,treeExpandMeta,treeIconHtml,treeNameCell,
  treeRowHi,treeRowIcon,treeRowMeta,treeRowPick,treeStatusSlot,urow,visibleMultiIds};
