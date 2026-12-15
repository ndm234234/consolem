// ── Содержимое папки, как в Проводнике ───────────────────────────────────
// Один список: подпапки сверху, устройства за ними. Щелчок по строке выбирает её,
// открывает — двойной щелчок, Enter или имя-ссылка; Backspace и «Вверх» — на уровень выше.
const FL_FILT0={kind:"",srv:"",vendor:"",model:"",st:""};
const fl={owner:null,nested:false,sort:"name",dir:1,filt:{...FL_FILT0},cur:null,lastId:null,lastT:0,anchor:null,more:new Set(),moreBusy:new Set()};
function flSt(n){const s=nodeStatus(n);return s.license?"Лицензия превышена":s.off?"Выключены":s.nosignal?"Нет сигнала":"Работают"}
function flStBad(n){const s=nodeStatus(n);return s.license||s.off||s.nosignal}
// Те же измерения, что в «Применить к»: чипы фильтруют, но подписаны и считаются так же
// Значение — у строки списка (папка, устройство): папка считается только в типах, у прочих измерений её нет
const FL_DIMS=[["kind","типы",it=>it.fld?"folder":cpKind(it.n),kindLabel],["srv","серверы",it=>it.fld?"":serverNameOf(it.n),x=>x],["vendor","производители",it=>it.fld?"":it.n.vendor||"",x=>x],["model","модели",it=>it.fld?"":it.n.model||"",x=>x],["st","состояние",it=>it.fld?"":flSt(it.n),x=>i18n(x)]];
// Корень домена и «Без папки» показываются тем же списком, что папка: владелец с теми же полями
function flHolder(id){
  const f=folderById(id);if(f)return f;
  if(String(id).startsWith("nofolder:")){const did=id.slice(9);return{id,type:"nofolder",domainId:did,folders:[],items:unfolderedDevices(did).map(d=>d.id)}}
  return domainById(id)?{id,type:"domain",domainId:id,folders:domainFolders(id),items:[]}:null;
}
function flDom(f){return handOf(f,"folder")?folderDomain(f.id):f.domainId}
// Дерево показывает папки или пришли из папки — у домена открываем его папки, а не общие настройки
function flDomainTab(n){
  if(!handOf(n,"domain"))return null;
  const was=find(sel)?.n?.type;
  // Из папки («Вверх», путь) — к папкам домена; иначе вкладка, выбранная у доменов, важнее «Папок»
  if(was==="folder"||was==="nofolder")return"flds";
  return treeLayout()==="folders"?tabTypeKeep(n)||"flds":null;
}
function flUpBtn(n){
  if(!handOf(n,"folder")&&n.type!=="nofolder")return"";
  const up=handOf(n,"folder")?folderParent(n.id):null,to=up||domainById(handOf(n,"folder")?folderDomain(n.id):n.domainId)||{name:""};
  return`<button type="button" class="btn s fl-up" data-tip="${i18n("На уровень выше")}: ${escHtml(locName(to))} (Backspace)" ${onEv("click",["flUp"])}>${lu("arrow-up")}${i18n("Вверх")}</button>`;
}
function flItems(f){
  if(fl.nested){
    const ids=folderDeviceIds(f);
    if(handOf(f,"domain"))unfolderedDevices(f.id).forEach(d=>ids.add(d.id));
    return[...ids].map(id=>find(id)?.n).filter(Boolean).map(d=>({n:d,fld:false,at:flAt(f,d.id)}));
  }
  const rows=(f.folders||[]).map(x=>({n:x,fld:true,at:f.id})).concat(folderDeviceNodes(f).map(d=>({n:d,fld:false,at:handOf(f,"folder")?f.id:null})));
  return handOf(f,"domain")?rows.concat({n:nofolderNode(f.id),fld:true,nf:true,at:f.id}):rows;
}
// В какой из папок поддерева лежит устройство: отсюда его и убирают
function flAt(f,id){
  if(handOf(f,"folder")&&(f.items||[]).includes(id))return f.id;
  return flatFolders().find(x=>x.items.includes(id)&&(handOf(f,"domain")?folderDomain(x.id)===f.id:folderPath(x.id).some(p=>p.id===f.id)))?.id||(handOf(f,"folder")?f.id:null);
}
// Откуда убирать при переносе: со всеми вложенными — из каждой папки поддерева, где устройство лежит
function flHomes(f,it){
  if(!fl.nested||f.type==="nofolder")return it.at?[it.at]:[];
  return flatFolders().filter(x=>x.items.includes(it.n.id)&&(handOf(f,"domain")?folderDomain(x.id)===f.id:folderPath(x.id).some(p=>p.id===f.id))).map(x=>x.id);
}
function flMatch(it,skip){return facetHit(FL_DIMS,it,fl.filt,skip)}
function flEnsure(f){
  if(fl.owner===f.id)return;
  fl.owner=f.id;fl.filt={...FL_FILT0};fl.more=new Set();fl.nested=false;fl.anchor=null;fl.draft=null;fl.draftBusy=false;
  if(fl.nextCur)delete listQ["fld:"+f.id];
  fl.cur=fl.nextCur||null;fl.jump=!!fl.nextCur;fl.nextCur=null;
}
function flSortRows(list){
  const val={name:it=>locName(it.n),type:it=>it.fld?"":LB[it.n.type]||it.n.type,ip:it=>it.n.ip||"",srv:it=>it.fld?"":serverNameOf(it.n),model:it=>it.fld?"":modelOf(it.n),st:it=>it.fld?"":flSt(it.n)}[fl.sort];
  return list.slice().sort((a,b)=>(b.fld-a.fld)||(!!a.nf-!!b.nf)||String(val(a)).localeCompare(String(val(b)),"ru",{numeric:true})*fl.dir);
}
// Строки после поиска (до чипов): по ним считаются чипы и итог фильтра
function flScope(f,items){return listFound({key:"fld:"+f.id,items:items||flItems(f),text:it=>[locName(it.n),it.n.ip,it.fld?i18n("Папка"):(LB[it.n.type]||it.n.type),it.fld?"":modelOf(it.n),it.fld?"":serverNameOf(it.n)]})}
function flFound(f,scope){return flSortRows((scope||flScope(f)).filter(it=>flMatch(it)))}
// Модели — только выбранного производителя: смена или снятие производителя снимает и модель
function flFiltSet(d,k){fl.filt={...fl.filt,[d]:fl.filt[d]===k?"":k,...(d==="vendor"?{model:""}:{})};fl.cur=null;resetPage("fld:"+fl.owner);gear()}
function flFiltClear(){fl.filt={...FL_FILT0};fl.cur=null;resetPage("fld:"+fl.owner);gear()}
function flSortBy(k){if(fl.sort===k)fl.dir=-fl.dir;else{fl.sort=k;fl.dir=1}gear()}
function flNested(on){fl.nested=!!on;fl.cur=null;resetPage("fld:"+fl.owner);gear()}
function flFacetMore(d){fl.more.add(d);gear()}
// Фильтр карточки — по образцу «Применить к»: «все», строки измерений (facetRowsHtml), итог «Показано N из M».
// scope — строки после поиска, found — после чипов. Прочитано не всё (more) — счётчики по прочитанному, итог так и говорит
function flFacetsHtml(scope,found,more){
  // Каждое значение по разу — такой чип нашёл бы одну строку: это работа поиска, а не фильтра
  const once=([d,,fn])=>{const m=new Map();scope.filter(it=>flMatch(it,d)).forEach(it=>{const v=fn(it);if(v!=null&&v!=="")m.set(v,(m.get(v)||0)+1)});return[...m.values()].every(c=>c===1)};
  const dims=FL_DIMS.filter(x=>fl.filt[x[0]]||!once(x));
  const rows=facetRowsHtml(dims,scope,fl.filt,"flFiltSet",fl.more,"flFacetMore");
  const on=Object.values(fl.filt).some(Boolean);
  if(!rows&&!on)return"";
  const said=FL_DIMS.filter(([d])=>fl.filt[d]).map(([d,,,lab])=>lab(fl.filt[d])).join(" · ");
  const plus=more?"+":"";
  return`<div class="bk-sum bk-scope fl-facets"><div class="bk-scope-h"><span class="bk-scope-l">${i18n("Показать")}</span><button type="button" data-fk="all" class="stchip ${on?"":"on"}" ${onEv("click",["flFiltClear"])}><span class="stchip-lab">${i18n("все")}</span><span class="stchip-cnt">${scope.length}${plus}</span></button>${rows?`<span class="sub bk-scope-or" data-fk="or">${i18n("или уточните")}:</span>`:""}</div>${rows}${on?`<div class="bk-scope-sum on" data-fk="sum">${i18n("Показано")} <b>${found} ${i18n("из")} ${scope.length}</b>: ${escHtml(said)}${more?` · ${i18n("по прочитанному, есть ещё")}`:""}</div>`:""}</div>`;
}
// Что выбрано: галочки (общие с деревом), а без них — строка под курсором
function flSelItems(f){
  const marked=flItems(f).filter(it=>tsOn(it.n.id));
  if(marked.length)return marked;
  const c=fl.cur&&flFound(f).find(it=>it.n.id===fl.cur);
  return c?[c]:[];
}
function flBarHtml(f){
  const s=flSelItems(f),devs=s.filter(it=>!it.fld),k=s.length;
  const noDev=k?i18n("Так нельзя перенести папку, только устройства"):i18n("Сначала выбрать устройство");
  const dis=devs.length?"":`disabled data-tip="${noDev}"`,noF=f.type==="nofolder",rem=devs.filter(it=>flHomes(f,it).length);
  const n=devs.length?` (${devs.length})`:"";
  return`<div class="fl-bar" id="flBar">
    <span class="fl-bar-n">${k?`${i18n("Выбрано")}: <b>${k}</b>`:i18n("Ничего не выбрано")}</span>
    <button type="button" class="btn s" ${k===1?"":`disabled data-tip="${i18n("Выбрать одну строку")}"`} ${onEv("click",["flOpenCur"])}>${i18n("Открыть")}</button>
    ${noF?"":`<button type="button" class="btn s" ${dis} ${onEv("click",["flFolderMenu",onEv.event,"move"])}>${i18n("Переместить в")}…${n}</button>`}
    <button type="button" class="btn s" ${dis} ${onEv("click",["flFolderMenu",onEv.event,"copy"])}>${i18n(noF?"Положить в папку":"Добавить ещё в")}…${n}</button>
    ${noF?"":`<button type="button" class="btn s" ${rem.length?`data-tip="${i18n("Устройство останется в системе")}"`:`disabled data-tip="${noDev}"`} ${onEv("click",["flRemoveSel"])}>${i18n("Убрать из папки")}${rem.length?` (${rem.length})`:""}</button>`}
    ${devs.length>1?`<button type="button" class="btn s" ${onEv("click",["bulkPeekOff"])}>${i18n("Изменить параметры")}…</button>`:""}
  </div>`;
}
function bulkPeekOff(){bulkPeekSet(false);gear()}
function flRowHtml(f,it){
  const n=it.n,id=n.id,name=locName(n),checked=tsOn(id);
  const open=`<button type="button" class="lk fl-name-t" ${onEv("click",onEv.stop,["flOpen",`${id}`])}>${escHtml(name)}</button>`;
  let note="";
  if(!it.fld){
    const homes=fl.nested?flHomes(f,it):[];
    if(fl.nested&&!(homes.length===1&&homes[0]===f.id)){
      const rel=x=>x===f.id?locName(f):folderPathName(x).split(" / ").slice(folderPath(f.id).length).join(" / ");
      note=homes.length?`${i18n(homes.length>1?"в папках:":"в папке")} ${homes.map(rel).join(", ")}`:i18n("без папки");
    }
    else{const also=foldersOfDevice(id).filter(x=>x.id!==it.at);if(also.length)note=`${i18n("также в:")} ${also.map(x=>folderPathName(x.id)).join(", ")}`}
  }
  const cell=v=>`<td>${v?escHtml(v):`<span class="fl-none">—</span>`}</td>`;
  return`<tr class="gtbl-r fl-r ${fl.cur===id?"on":""} ${checked?"ts-on":""}" data-fl="${id}" tabindex="0" ${onEv("click",["flClick",`${id}`,onEv.event])}>
    <td class="lan-chk">${it.nf?"":tsChk(id,name)}</td>
    <td class="fl-nm"><span class="fl-nm-ic">${it.nf?ic("nofolder"):it.fld?ic("folder"):ic(n.type)}</span><span class="fl-nm-tx">${open}<span class="lan-sub">${it.fld?flCntText(n):escHtml([modelOf(n),serverNameOf(n)].filter(Boolean).join(" · "))}</span>${note?`<span class="fl-also" data-tip="${escHtml(note)}">${escHtml(note)}</span>`:""}</span></td>
    ${cell(it.nf?i18n("Вне папок"):it.fld?i18n("Папка"):(LB[n.type]||n.type))}
    ${cell(it.fld?"":n.ip)}
    ${cell(it.fld?"":serverNameOf(n))}
    ${cell(it.fld?"":modelOf(n))}
    <td>${it.fld?`<span class="fl-none">—</span>`:`<span class="bd ${flStBad(n)?"off":""}">${escHtml(i18n(flSt(n)))}</span>`}</td></tr>`;
}
function flToolsHtml(f,key){
  return`<div class="fl-tools">
    ${listSearchHtml(key,"Имя, IP, модель или сервер…","list")}
    ${f.type==="nofolder"?"":`<label class="fl-nested" data-tip="${i18n("Одним списком, вместе с устройствами этой папки. У каждого устройства указано, где оно находится")}"><input type="checkbox" ${fl.nested?"checked":""} ${onEv("change",["flNested",onEv.checked])}><span>${i18n(handOf(f,"domain")?"Устройства из всех папок":"Устройства из всех подпапок")}</span></label>`}
    <button type="button" class="btn s" data-fl-csv ${onEv("click",["flSaveCsv"])}>${i18n("Сохранить в CSV")}</button>
    ${f.type==="nofolder"?"":handOf(f,"domain")?`<button type="button" class="btn s fl-add-folder" ${onEv("click",["flNewFolder"])}>${lu("plus")}${i18n("Папка")}</button>`:`<button type="button" class="btn s fl-add-folder" ${onEv("click",["flNewFolder"])}>${lu("plus")}${i18n("Подпапка")}</button>`}
  </div>`;
}
// Содержимое читается веткой дерева: кэш знает только открытое. Карточка читает, как раскрытие узла, — первую страницу
// ветки (treeLoad), дальше — по «Показать ещё». До конца ветку дочитывает только flReadBranch (мастер «Из системы»)
const flLoaded=new Set();
async function flReadBranch(id){
  for(let i=0;i<2000;i++){
    const b=treeBr.get("folders|"+id);
    if(b?.done)return;
    if(b?.busy){await new Promise(r=>setTimeout(r,30));continue}
    await treeLoad("folders",id);
  }
}
function flBr(id){return treeBr.get("folders|"+id)}
// Ветку уже читает кто-то другой (дерево, раскрытие узла) — дождаться его страницы, ничего не читая самому
async function flWait(id){for(let i=0;i<600&&flBr(id)?.busy;i++)await new Promise(r=>setTimeout(r,30))}
// Одна страница ветки: занята — ждём чужую страницу (она и есть эта порция), иначе читаем следующую сами
async function flStep(id){
  if(flBr(id)?.busy){await flWait(id);return}
  if(!flBr(id)?.done)await treeLoad("folders",id);
}
// «Вложенные» — без чтения всего поддерева: ветки по порядку обхода (сама папка, подпапки вглубь, у домена в конце
// «Без папки»), страница за страницей, пока не прибавится FL_MORE_ROWS устройств или не уйдёт FL_MORE_REQ запросов.
// Следующая порция — по «Показать ещё», с того же места: где остановились, помнит treeBr
const FL_MORE_ROWS=200,FL_MORE_REQ=10;
function flNestOn(f){return fl.nested&&f.type!=="nofolder"}
function flNestNext(f){
  const walk=x=>{if(!flBr(x.id)?.done)return x.id;for(const c of x.folders||[]){const r=walk(c);if(r)return r}return null};
  return walk(f)||(handOf(f,"domain")&&!flBr(nofolderId(f.id))?.done?nofolderId(f.id):null);
}
function flDevCount(f){const ids=folderDeviceIds(f);if(handOf(f,"domain"))unfolderedDevices(f.id).forEach(d=>ids.add(d.id));return ids.size}
// Прочитано ли всё, что показывает список: без «вложенных» — своя ветка, с ними — все ветки обхода.
// Корень домена без «вложенных» — его папки и строка «Без папки»: перечень папок дочитан при старте — всё здесь
function flDomAll(f){return handOf(f,"domain")&&!flNestOn(f)&&hwDone.folders}
function flMoreLeft(f){return flNestOn(f)?!!flNestNext(f):!flDomAll(f)&&!flBr(f.id)?.done}
// Сколько строк в ветке всего, если сервер сказал (parentCount у /tree/children; у отбора «Без папки» числа нет)
function flTotal(f){const b=flBr(f.id);return!flNestOn(f)&&b&&!b.done&&b.count!=null?b.count:null}
// Порция: без «вложенных» — следующая страница своей ветки; с ними — до FL_MORE_ROWS новых устройств (first — до
// FL_MORE_ROWS всего: первый показ). Возвращает прочитанные ветки
async function flReadMore(id,first){
  let f=flHolder(id);if(!f)return[];
  if(!flNestOn(f)){await flStep(f.id);return[f.id]}
  const read=[],n0=first?0:flDevCount(f);
  for(let i=0;i<FL_MORE_REQ;i++){
    f=flHolder(id);const next=f&&flNestNext(f);if(!next)break;
    await flStep(next);read.push(next);
    if(flDevCount(flHolder(id))-n0>=FL_MORE_ROWS)break;
  }
  return read;
}
// Пришли данные или нажата «Показать ещё» — перерисовывается только список (#flCard), а не вся карточка: шапка, вкладки
// и кнопки над списком остаются теми же элементами (фокус, открытое меню «Ещё», нажатие, попавшее между перерисовками).
// Прокрутка, фокус и курсор в поле поиска списка переносятся, чипы фильтра съезжают плавно (FLIP), как в paintMain
function flRepaint(id){
  // Списка на экране нет (другая вкладка, окно) — обновлять нечего: следующий показ нарисует свежее
  const old=document.getElementById("flCard"),f=flHolder(id);
  if(!old)return;
  if(!f){gear();return}
  const tpl=document.createElement("template");tpl.innerHTML=folderCardHtml(f);
  const nu=tpl.content.getElementById("flCard");
  // Пояснение под списком есть не у всех состояний (у «Загрузка…» его нет): поменялся состав — вся карточка
  const hintOld=old.nextElementSibling?.classList.contains("fl-hint")?old.nextElementSibling:null,hintNu=tpl.content.querySelector(".fl-hint");
  if(!nu||!hintOld!==!hintNu){gear();return}
  if(hintNu&&hintNu.outerHTML!==hintOld.outerHTML)hintOld.replaceWith(hintNu);
  if(nu.outerHTML===old.outerHTML)return;
  const st=viewState(old),snap=bulkScopeSnap();
  old.replaceWith(nu);
  restoreView(nu,st);bulkScopeFlip(snap);tsFixInd(nu);
  // Разметка #main уже не та, что запомнил paintMain: следующий gear() рисует заново, а не пропускает «то же самое»
  mainSeen.html=null;
}
function flOnCard(id){return app==="hw"&&sel===id&&!cardDraft&&(!handOf(find(id)?.n,"domain")||tab==="flds")}
async function flLoad(f){
  const key=f.id+"|"+fl.nested;
  if(flLoaded.has(key))return;
  flLoaded.add(key);
  const id=f.id,jobs=[];
  // Первая страница, как раскрытие узла. Ветку уже читали (дерево, прошлый показ) — она в кэше, лишней страницы нет
  if(flNestOn(f))jobs.push(flReadMore(id,true));
  else if((!flBr(id)||flBr(id).busy)&&!flDomAll(f))jobs.push(flStep(id));
  // Строке «Без папки» нужно число: первая страница отбора, дальше — «N+» по прочитанному. Читает дерево — ждём его
  if(handOf(f,"domain")&&(!flBr(nofolderId(id))||flBr(nofolderId(id)).busy))jobs.push(flStep(nofolderId(id)));
  await Promise.all(jobs).catch(()=>{});
  flFresh.add(key);
  treeMatchCache.clear();searchMatchCache.clear();
  if(flOnCard(id))flRepaint(id);
}
// Видимая страница списка: у папок — число, у устройств — полная запись (в строке перечня нет адреса и модели).
// Только строки на экране: остальное — когда до него долистают. Число папки — parentCount страницы с limit=1:
// строки ветки в кэш не попадают (кэш после вкладки не растёт на содержимое папок), пачками по FL_CNT_BATCH.
// Ветку уже читает дерево — число всё равно спрашивается: страница дерева может прийти без parentCount
const flAsked=new Set(),flCounts=new Map(),FL_CNT_BATCH=10;
function flCntDrop(id){flCounts.delete(id);flAsked.delete(id)}
function flCntKnown(x){const b=flBr(x.id);return!!(b&&((b.done&&!b.failed)||b.count!=null))||flCounts.has(x.id)}
async function flCntRead(ids){
  for(let i=0;i<ids.length;i+=FL_CNT_BATCH)await Promise.all(ids.slice(i,i+FL_CNT_BATCH).map(id=>
    API.get("/tree/children",{layout:"folders",parentId:id,limit:1}).then(r=>{if(r.parentCount!=null)flCounts.set(id,r.parentCount)}).catch(()=>{})));
}
function flVisNeed(f,rows){
  const br=rows.filter(it=>it.fld&&!it.nf&&!flCntKnown(it.n)&&!flAsked.has(it.n.id)).map(it=>it.n.id);
  const full=rows.filter(it=>!it.fld&&it.n._row&&!flAsked.has(it.n.id)).map(it=>it.n.id);
  if(!br.length&&!full.length)return;
  br.concat(full).forEach(id=>flAsked.add(id));
  const owner=f.id;
  Promise.allSettled([flCntRead(br),hwFullAll(full)]).then(()=>{
    // Число пришло — папку можно спросить снова, когда его сбросят (перенос, tree.changed); не пришло — не просим по кругу.
    // Полная запись, которая не прочиталась, второй раз не просится
    br.forEach(id=>{if(flCounts.has(id))flAsked.delete(id)});
    treeMatchCache.clear();searchMatchCache.clear();
    if(flOnCard(owner))flRepaint(owner);
  });
}
function treeOpenHas(id){for(const raw of open){const s=String(raw);if(s.slice(s.lastIndexOf("|")+1)===id)return true}return false}
// «Показать ещё»: следующая порция. Нажатие рисует сразу (кнопка занята), порция — по приходу
function flMoreGo(id){
  if(fl.moreBusy.has(id))return;
  fl.moreBusy.add(id);flRepaint(id);
  flReadMore(id,false).catch(()=>[]).then(read=>{
    fl.moreBusy.delete(id);
    treeMatchCache.clear();searchMatchCache.clear();
    if(flOnCard(id))flRepaint(id);
    // Ветка раскрыта и в дереве — там тоже её новые строки
    if(app==="hw"&&document.getElementById("tree")&&(read||[]).some(treeOpenHas))renderTreeSoon();
  });
}
function flMoreHtml(f){
  if(!flMoreLeft(f))return"";
  const busy=fl.moreBusy.has(f.id);
  return`<button type="button" class="btn s fl-more" data-fk="fl-more" ${busy?`data-loading aria-busy="true" aria-disabled="true"`:""} data-tip="${i18n("Прочитать следующую страницу")}" ${onEv("click",["flMoreGo",`${f.id}`])}>${i18n("Показать ещё")}</button>`;
}
const flFresh=new Set();
function flRetry(id){treeBr.delete("folders|"+id);[true,false].forEach(n=>{flLoaded.delete(id+"|"+n);flFresh.delete(id+"|"+n)});gear()}
// Число в строке папки. «Без папки»: дочитано — точное, нет — «N+» по прочитанному, ничего — «…».
// Папка: дочитана — по кэшу, сервер сказал (parentCount ветки или страницы limit=1) — его число, нет — «…» (спросится,
// когда строка на экране)
function flCntText(x){
  const word=n=>i18n(plural(n,"объект|объекта|объектов")),b=flBr(x.id);
  if(x.type==="nofolder"){
    const n=unfolderedDevices(x.domainId).length;
    if(b&&b.done&&!b.failed)return`${n} ${word(n)}`;
    return n?`${n}+ ${word(n)}`:"…";
  }
  if(b&&b.done&&!b.failed){const n=(x.folders||[]).length+(x.items||[]).length;return`${n} ${word(n)}`}
  const n=b&&b.count!=null?b.count:flCounts.get(x.id);
  return n!=null?`${n} ${word(n)}`:"…";
}
// Ветку папки сервер прочитал не целиком (unavailable) — предупреждение над списком
function folderCardHtml(f){
  const gone=[f.id,...(flNestOn(f)?folderSubIds(f):[])].some(id=>flBr(id)?.gone),h=folderCardBody(f);
  return gone?h.replace('id="flCard">',m=>m+partTableHtml(true)):h;
}
function folderSubIds(f){const out=[];walkFolders(x=>out.push(x.id),f.folders||[]);return out}
function folderCardBody(f){
  flEnsure(f);
  flLoad(f);
  const key="fld:"+f.id,items=flItems(f);
  if(!items.length&&!flFresh.has(f.id+"|"+fl.nested))return`<div class="card" id="flCard"><div class="cb"><p class="sub">${i18n("Загрузка…")}</p></div></div>`;
  const failed=treeBr.get("folders|"+f.id)?.failed,retry=failed?`<button type="button" class="lk" ${onEv("click",["flRetry",`${f.id}`])}>${i18n("Повторить")}</button>`:"";
  if(failed&&!items.filter(it=>!it.nf).length)return`<div class="card" id="flCard"><div class="cb fl-empty"><span class="fl-empty-ic">${lu("folder-open",28)}</span><b>${i18n("Не удалось прочитать содержимое")}</b><p class="sub">${retry}</p></div></div>`;
  const hint=`<p class="sub fl-hint">${f.type==="nofolder"?i18n("Устройства домена, которых нет ни в одной папке. Они работают как обычно. Чтобы добавить их в папку, использовать панель над списком."):i18n("Папка задаёт физическое расположение. Один объект может быть в нескольких папках. Запись на сервер настраивают через архив.")}</p>`;
  // До первого чтения неизвестно, есть ли ещё: «+» и кнопка — после него, иначе они мигали бы на коротком списке
  const more=flFresh.has(f.id+"|"+fl.nested)&&flMoreLeft(f);
  if(f.type==="nofolder"&&!f.items.length&&!more)return`<div class="card" id="flCard"><div class="cb fl-empty"><span class="fl-empty-ic">${lu("folder-open",28)}</span><b>${i18n("Все устройства домена находятся в папках")}</b></div></div>`;
  if(handOf(f,"folder")&&fl.draft==null&&!more&&!(f.folders||[]).length&&!(f.items||[]).length)return`<div class="card" id="flCard"><div class="cb fl-empty"><span class="fl-empty-ic">${lu("folder-open",28)}</span><b>${i18n("В папке пока ничего нет")}</b>
      <p class="sub">${i18n("Добавить сюда устройства: найденные в сети, добавленные по адресу или из файла, или уже добавленные в систему.")}</p>
      <div class="fl-empty-act">${folderAddBtn()}<button type="button" class="btn s fl-add-folder" ${onEv("click",["flNewFolder"])}>${lu("plus")}${i18n("Подпапка")}</button></div></div></div>${hint}`;
  const scope=flScope(f,items),found=flFound(f,scope);
  // Вернулись на уровень выше: строка, из которой вышли, должна быть на экране, даже если она на другой странице
  if(fl.jump){const i=found.findIndex(it=>it.n.id===fl.cur);if(i>=0){pageNo[key]=Math.floor(i/pageSize)+1;fl.jump=false;requestAnimationFrame(()=>{const tr=document.querySelector("#flCard tr.fl-r.on");if(tr&&flFocusFree()){tr.scrollIntoView({block:"nearest"});tr.focus({preventScroll:true})}})}}
  const rows=pageSlice(key,found);
  flVisNeed(f,rows);
  const head=tsHead(key,rows.filter(it=>!it.nf).map(it=>it.n.id),found.filter(it=>!it.nf).map(it=>it.n.id));
  const nf=items.filter(it=>it.fld&&!it.nf).length,nd=items.filter(it=>!it.fld).length;
  const sum=[nf?`${nf} ${i18n(plural(nf,"папка|папки|папок"))}`:"",nd?`${nd} ${i18n(plural(nd,"устройство|устройства|устройств"))}`:""].filter(Boolean).join(" · ")||i18n("Пусто");
  // Прочитано не всё: сколько из скольких, а если сервер числа не дал — «есть ещё»
  const total=flTotal(f),readN=nf+nd;
  const note=more?` · ${i18n("прочитано")} ${readN}${total!=null?` ${i18n("из")} ${total}`:`, ${i18n("есть ещё")}`}`:"";
  const th=DEV_FOLDER_COLS.map(k=>[k==="vendorModel"?"model":k,DEV_COLS[k].l]).map(([k,l])=>`<th class="lan-th ${fl.sort===k?"on":""}"${colThStyle("fl",k)} ${onEv("click",["flSortBy",`${k}`])}><span class="gtbl-th-txt">${i18n(l)}${fl.sort===k?(fl.dir>0?lu("arrow-up",12):lu("arrow-down",12)):""}</span>${colHandleHtml(k,i18n(l))}</th>`).join("");
  if(fl.draft!=null&&!fl.draftBusy)flDraftFocus();
  const body=flDraftRowHtml()+(rows.length?rows.map(it=>flRowHtml(f,it)).join(""):fl.draft!=null?"":`<tr><td class="empty" colspan="7">${i18n("Ничего не найдено")}</td></tr>`);
  return`<div class="card" id="flCard"><div class="cb">
    ${flToolsHtml(f,key)}
    ${flFacetsHtml(scope.filter(it=>!it.nf),found.filter(it=>!it.nf).length,more)}
    <div class="fl-sum">${sum}${note}${failed?` · ${i18n("Прочитано не всё")} ${retry}`:""}</div>
    ${flBarHtml(f)}${tsBanner(key)}
    <div class="lan-wrap"><table class="gtbl-cams lan-tbl fl-tbl${colTblCls("fl")}"${colTblStyle("fl",false)}><thead><tr class="gtbl-h"><th class="lan-chk">${head}</th>${th}</tr></thead><tbody>${body}</tbody></table></div>
    <div class="tfoot">${pagerHtml(key,found.length,"list","объект|объекта|объектов",more?flMoreHtml(f):"")}${colResetHtml("fl")}</div>
  </div></div>${hint}`;
}
// Щелчок выбирает без перерисовки всей панели: иначе второй щелчок двойного попал бы в другую строку
function flSetCur(id){
  fl.cur=id;
  document.querySelectorAll("#flCard tr.fl-r").forEach(tr=>tr.classList.toggle("on",tr.dataset.fl===id));
  const f=flHolder(fl.owner),bar=document.getElementById("flBar");
  if(f&&bar)bar.outerHTML=flBarHtml(f);
}
function flClick(id,e){
  const t=Date.now(),twice=fl.lastId===id&&t-fl.lastT<400;
  fl.lastId=id;fl.lastT=t;
  if(twice){flOpen(id);return}
  if(id.startsWith("nofolder:")){fl.anchor=null;flSetCur(id);return}
  if(e.ctrlKey||e.metaKey){tsSet([id],!tsOn(id));fl.anchor=id;return}
  if(e.shiftKey&&fl.anchor){
    const f=flHolder(fl.owner),ids=pageSlice("fld:"+f.id,flFound(f)).filter(it=>!it.nf).map(it=>it.n.id),a=ids.indexOf(fl.anchor),b=ids.indexOf(id);
    if(a>=0&&b>=0){tsSet(ids.slice(Math.min(a,b),Math.max(a,b)+1),true);return}
  }
  fl.anchor=id;flSetCur(id);
}
function flOpen(id){hwJumpFlashSet(true);pick(id,handOf(find(id)?.n,"domain")?{tab:"flds"}:undefined);hwJumpFlashSet(false)}
function flOpenCur(){const f=flHolder(fl.owner),s=f?flSelItems(f):[];if(s.length===1)flOpen(s[0].n.id)}
function flUp(){
  const f=flHolder(fl.owner);if(!f||handOf(f,"domain"))return;
  const up=handOf(f,"folder")?folderParent(f.id):null;
  fl.nextCur=f.id;
  flOpen(up?up.id:flDom(f));
}
// Новая папка — там же, где нажали: строка с именем в этом списке, как в Проводнике. Экран остаётся, дерево только обновляется
function flNewFolder(){
  const f=flHolder(fl.owner);if(!f||f.type==="nofolder")return;
  if(fl.draft==null){
    fl.draft=i18n("Новая папка");fl.draftSel=true;fl.nested=false;fl.filt={...FL_FILT0};fl.cur=null;
    delete listQ["fld:"+f.id];resetPage("fld:"+f.id);
    gear();
  }
  flDraftFocus();
}
function flDraftRowHtml(){
  if(fl.draft==null)return"";
  return`<tr class="gtbl-r fl-r-new" id="flDraftRow"><td class="lan-chk"></td><td class="fl-nm" colspan="6"><span class="fl-nm-ic">${ic("folder")}</span><input id="flDraft" class="fl-draft-in" value="${escHtml(fl.draft)}" aria-label="${i18n("Имя новой папки")}" autocomplete="off" ${fl.draftBusy?"disabled":""} ${onEv("input",["flDraftInput",onEv.value])} ${onEv("keydown",["flDraftKey",onEv.event])}><span class="sub fl-draft-hint">${i18n("Enter — создать, Esc — отмена")}</span></td></tr>`;
}
// Ответ сервера приходит позже: человек мог уйти в поиск или открыть окно, фокус у него не отбираем
function flFocusFree(){
  if(document.getElementById("wiz")?.classList.contains("open")||document.getElementById("confirm")?.classList.contains("open"))return false;
  const a=document.activeElement;
  return!a||a===document.body||a.id==="flDraft"||a.classList.contains("fl-add-folder");
}
function flDraftFocus(){
  requestAnimationFrame(()=>{
    const el=document.getElementById("flDraft");if(!el||el.disabled||document.activeElement===el||!flFocusFree())return;
    el.focus();
    if(fl.draftSel){el.select();fl.draftSel=false}else el.setSelectionRange(el.value.length,el.value.length);
  });
}
function flDraftInput(v){fl.draft=v}
function flDraftKey(e){
  e.stopPropagation();
  if(e.key==="Enter"){e.preventDefault();flDraftCommit()}
  else if(e.key==="Escape"){e.preventDefault();flDraftCancel()}
  else if(e.key==="Tab")flDraftCommit();
}
function flDraftCancel(){
  if(fl.draftBusy)return;
  fl.draft=null;gear();
  requestAnimationFrame(()=>document.querySelector(".fl-add-folder")?.focus());
}
function flDraftCommit(){
  if(fl.draft==null||fl.draftBusy)return;
  const owner=fl.owner,f=flHolder(owner),name=fl.draft.trim();
  if(!name||!f){flDraftCancel();return}
  // Поле держится до ответа. Ответ меняет только свою строку: за это время могли уйти, вернуться и начать новую
  fl.draftBusy=true;
  const tok=fl.draftTok=(fl.draftTok||0)+1,mine=()=>fl.owner===owner&&fl.draftBusy&&fl.draftTok===tok;
  const el=document.getElementById("flDraft");if(el)el.disabled=true;
  const parent=handOf(f,"folder")?f:null,did=flDom(f);
  folderCreate(name,parent,did).then(r=>{
    const n=folderAdded(r,parent,did);
    if(mine()){
      fl.draft=null;fl.draftBusy=false;
      if(!fl.cur&&flFound(flHolder(owner)).some(it=>it.n.id===n.id)){fl.cur=n.id;fl.jump=true}
    }
    paint();
  }).catch(e=>{
    toast(problemText(e));
    if(!mine())return;
    fl.draftBusy=false;
    // Строка на экране — имя остаётся в поле, его можно поправить или отменить. Ушли — черновика больше нет
    if(document.getElementById("flDraftRow"))gear();else fl.draft=null;
  });
}
// Щелчок вне строки завершает ввод. Ловим click, а не mousedown: перерисовка между нажатием и отпусканием съела бы сам щелчок.
// На window, с перехватом: раньше обработчиков разметки, иначе переход сбросит строку с уже набранным именем
onListen(import.meta.url,window,"click",e=>{
  if(fl.draft==null||fl.draftBusy||e.target.closest?.("#flDraftRow,.fl-add-folder"))return;
  const row=document.getElementById("flDraftRow");
  // Строки на экране нет: человек ушёл с этого списка, создавать там папку уже незачем
  if(!row){fl.draft=null;return}
  if(fl.draft.trim()){flDraftCommit();return}
  fl.draft=null;row.remove();
  if(!document.querySelector("#flCard tr.fl-r"))setTimeout(gear);
},true);
function flFolderMenu(e,how){
  e.stopPropagation();
  const f=flHolder(fl.owner);if(!f)return;
  const items=[`<div class="tctx-head">${i18n(how==="move"?"Переместить в папку":f.type==="nofolder"?"Положить в папку":"Добавить ещё в папку")}</div>`];
  flatFolders().filter(x=>folderDomain(x.id)===flDom(f)&&x.id!==f.id).forEach(x=>items.push(tctxItem(escHtml(folderPathName(x.id)),`flToFolder('${x.id}','${how}')`)));
  bulkOpenMenuAt(e.currentTarget,items.join(""));
}
// Перенос правит два списка, отмена возвращает оба
// land — где моргать после переноса ([[uid, папка]]); нет — по добавленным в папки (объект, который уже лежал в целевой
// папке, в add не попадает, поэтому перенос и вставка передают land сами)
// Прототип 124: перенос в папку и из папки — правка папок в черновике каждого объекта. Объект не в кэше — как раньше, сразу
// на сервер (его черновик не на чем держать). «Отменить» в уведомлении возвращает перенос в черновике
async function flChange(changes,msg,land){
  const ids=[...new Set(changes.flatMap(([,a,r])=>[...a,...r]))];
  if(ids.length&&ids.every(id=>find(id))){
    const apply=(ch)=>ch.forEach(([fid,add,rem])=>{
      add.forEach(id=>{const fs=cardFolders(id);if(!fs.includes(fid))cardSetFolders(id,[...fs,fid])});
      rem.forEach(id=>{const fs=cardFolders(id);if(fs.includes(fid))cardSetFolders(id,fs.filter(x=>x!==fid))});
    });
    ids.forEach(id=>draftFor(find(id).n));
    apply(changes);
    paint();
    moveLanding(land||changes.flatMap(([fid,add])=>add.map(id=>[id,fid])));
    toastAction("flmove",`${msg}. ${i18n("Перенос в плане")}`,i18n("Отменить"),()=>{apply(changes.slice().reverse().map(([fid,add,rem])=>[fid,rem,add]));paint()},8000);
    return;
  }
  try{
    for(const[fid,add,rem] of changes)await folderChange(fid,add,rem);
  }catch(e){flStale(changes);paint();toast(problemText(e));return}
  flStale(changes);paint();
  // Строки моргают там, куда объекты попали (docs/design-rules.md, «Моргание после переноса»)
  moveLanding(land||changes.flatMap(([fid,add])=>add.map(id=>[id,fid])));
  toastAction("flmove",msg,i18n("Отменить"),async()=>{
    // Сначала возвращаем на старое место, потом убираем из нового: при сбое устройство не останется без папки
    try{for(const[fid,add,rem] of changes.slice().reverse())await folderChange(fid,rem,add)}
    catch(e){toast(problemText(e));flStale(changes);paint();return}
    flStale(changes);paint();
    moveLanding(changes.flatMap(([fid,add,rem])=>rem.map(id=>[id,fid])));
  },8000);
}
// Кто вне папок, знает только сервер: убранное из папки появится в «Без папки» после нового чтения
function flStale(changes){
  new Set(changes.map(([fid])=>folderDomain(fid))).forEach(did=>{
    treeBr.delete("folders|"+nofolderId(did));faLoaded.delete(did);
    [nofolderId(did),did].forEach(id=>[true,false].forEach(n=>flLoaded.delete(id+"|"+n)));
  });
}
function flGroupBy(f,devs){const m=new Map();devs.forEach(it=>flHomes(f,it).forEach(fid=>(m.get(fid)||m.set(fid,[]).get(fid)).push(it.n.id)));return m}
// ── Папка объекта из дерева ──
// Папку меняли на экране папки («Переместить в…», «Добавить ещё в…») и в карточке объекта.
// Меню строки дерева даёт то же двумя пунктами. Список папок длинный, поэтому с поиском.
let tfPickState=null;                              // {ids, how, q}
function tfPickStateSet(v){return tfPickState=v}
// Папки домена объекта: чужой домен папку не примет
function tfFolders(ids){
  // Домен узла знает nodeDomainId: у службы сервера DEVICE_DOMAIN пуст, и deviceDomain вернул бы null.
  // Выборка из двух доменов папок не получает: сервер принял бы только часть, а отменить было бы нечего
  const doms=new Set(ids.map(id=>{const n=find(id)?.n;return n?nodeDomainId(n):null}).filter(Boolean));
  if(doms.size!==1)return[];
  return flatFolders().filter(f=>doms.has(folderDomain(f.id)));
}
// Папки держат объекты, а не домены, серверы, папки и сами срезы дерева
function canFolderPick(n){
  if(!n||!inFolders(n)||typeIn(n,INFRA_SCREENS)||typeIn(n,NOT_PICKABLE)||handOf(n,"det"))return false;
  return!!tfFolders([n.id]).length;
}
function tfOpen(el,ids,how){
  ids=(Array.isArray(ids)?ids:[ids]).filter(id=>canFolderPick(find(id)?.n));
  if(!ids.length||!tfFolders(ids).length)return;
  // Перерисовка меню забирает кнопку, поэтому место запоминаем до неё
  const box=(el&&el.isConnected?el:document.getElementById("tree")).getBoundingClientRect();
  const at={getBoundingClientRect:()=>box};
  tfPickState={ids,how:how==="move"?"move":"add",q:""};
  bulkOpenMenuAt(at,tfMenuHtml());
  setTimeout(()=>document.getElementById("tfq")?.focus(),30);
}
function tfShown(){
  const q=(tfPickState.q||"").trim().toLowerCase();
  const all=tfPickState.how==="fold"?foldTargets(tfPickState.ids[0]):tfFolders(tfPickState.ids);
  return q?all.filter(f=>folderPathName(f.id).toLowerCase().includes(q)):all;
}
function tfListHtml(shown){
  if(tfPickState.how==="fold")return foldListHtml(shown);
  if(!shown.length)return `<div class="tf-none">${i18n("Ничего не найдено")}</div>`;
  const ids=tfPickState.ids;
  return shown.map(f=>{
    // Папка, где уже лежат все выбранные объекты. «Добавить» туда нечего, а «Переместить» ещё
    // уберёт объект из других папок — пункт гаснет, только когда других папок нет
    const inHere=ids.every(id=>(f.items||[]).includes(id));
    const other=tfPickState.how==="move"&&ids.some(id=>cardFolders(id).some(x=>x!==f.id));
    const off=inHere&&!other;
    const label=hlText(folderPathName(f.id),tfPickState.q)+(inHere?` <span class="tf-here">${i18n("уже здесь")}</span>`:"");
    return tctxItem(label,["tfPick",`${f.id}`],tctxFolderIcon(),off);
  }).join("");
}
function tfMenuHtml(){
  const{ids,how}=tfPickState;
  if(how==="fold")return foldMenuHtml();
  const all=tfFolders(ids),shown=tfShown();
  const who=ids.length===1?`«${escHtml(locName(find(ids[0])?.n||{}))}»`:`${ids.length} ${i18n(plural(ids.length,"объект|объекта|объектов"))}`;
  const head=`<div class="tctx-head">${i18n(how==="move"?"Переместить в папку":"Добавить в папку")}: ${who}</div>`;
  const long=all.length>=CBX_MIN;
  const find_=long?`<div class="tf-q"><input id="tfq" type="text" autocomplete="off" placeholder="${i18n("Имя или путь папки…")}" aria-label="${i18n("Найти папку")}" value="${escHtml(tfPickState.q||"")}" ${onEv("input",["tfType",onEv.value])} ${onEv("keydown",["tfKey",onEv.event])}></div>`:"";
  const foot=long?`<div class="tf-foot">${i18n("Показано")} ${shown.length} ${i18n("из")} ${all.length}</div>`:"";
  return head+find_+`<div class="tf-list">${tfListHtml(shown)}</div>`+foot;
}
// Поиск правит только список и итог: поле остаётся на месте вместе с курсором
function tfType(v){
  if(!tfPickState)return;
  tfPickState.q=v;
  const list=document.querySelector("#tctx .tf-list");if(!list)return;
  const shown=tfShown();
  list.innerHTML=tfListHtml(shown);
  const foot=document.querySelector("#tctx .tf-foot");
  if(foot)foot.textContent=`${i18n("Показано")} ${shown.length} ${i18n("из")} ${(tfPickState.how==="fold"?foldTargets(tfPickState.ids[0]):tfFolders(tfPickState.ids)).length}`;
}
function tfKey(e){
  const first=document.querySelector("#tctx .tf-list button[role=menuitem]:not(:disabled)");
  if(e.key==="Enter"){e.preventDefault();if(first)first.click();return}
  if(e.key==="ArrowDown"){e.preventDefault();first?.focus()}
}
function tfPick(fid){
  if(!tfPickState)return;
  const{ids,how}=tfPickState;
  tfPickState=null;closeTreeCtx();
  if(how==="fold"){folderMove(ids[0],fid||null);return}
  treeToFolder(ids,fid,how);
}
// ── Перенос папки ──
// Папку с подпапками переносят в другую папку своего домена или в корень домена: POST /operations, шаг move
// (возможность move вида папки). Родителя, цикл и домен судит сервер; меню не предлагает саму папку, её подпапки
// и чужие домены. Отмена — в тосте: обратный шаг move
function canFolderMove(n){
  // Куда переносить есть: другая папка домена или корень домена (папка не в корне)
  return!!n&&handOf(n,"folder")&&kindCan(nodeKind(n)||"folder","move")&&can("createOperation")&&hwVer.has(n.id)&&(!!folderParent(n.id)||foldTargets(n.id).length>0);
}
function foldTargets(id){
  const f=folderById(id);if(!f)return[];
  const mine=new Set([id]);walkFolders(x=>mine.add(x.id),f.folders||[]);
  const did=folderDomain(id);
  return flatFolders().filter(x=>!mine.has(x.id)&&folderDomain(x.id)===did);
}
function tfFoldOpen(el,id){
  const f=folderById(id);if(!f)return;
  const box=(el&&el.isConnected?el:document.getElementById("tree")).getBoundingClientRect();
  tfPickState={ids:[id],how:"fold",q:""};
  bulkOpenMenuAt({getBoundingClientRect:()=>box},tfMenuHtml());
  setTimeout(()=>document.getElementById("tfq")?.focus(),30);
}
function foldListHtml(shown){
  const id=tfPickState.ids[0],cur=folderParent(id)?.id||null;
  const here=` <span class="tf-here">${i18n("уже здесь")}</span>`;
  const d=domains.find(x=>x.id===folderDomain(id));
  // Корень домена — первым пунктом; при поиске — если подходит его подпись
  const q=(tfPickState.q||"").trim().toLowerCase();
  const rootText=`${i18n("В корень домена")}${d?` «${locName(d)}»`:""}`;
  const root=q&&!rootText.toLowerCase().includes(q)?"":tctxItem(`${i18n("В корень домена")}${d?` «${escHtml(locName(d))}»`:""}${cur?"":here}`,["tfPick",""],tctxFolderIcon(),!cur);
  if(!shown.length&&!root)return `<div class="tf-none">${i18n("Ничего не найдено")}</div>`;
  return root+shown.map(f=>tctxItem(hlText(folderPathName(f.id),tfPickState.q)+(f.id===cur?here:""),["tfPick",`${f.id}`],tctxFolderIcon(),f.id===cur)).join("");
}
function foldMenuHtml(){
  const id=tfPickState.ids[0],all=foldTargets(id),shown=tfShown();
  const head=`<div class="tctx-head">${i18n("Переместить папку")}: «${escHtml(locName(folderById(id)||{}))}»</div>`;
  const long=all.length+1>=CBX_MIN;
  const find_=long?`<div class="tf-q"><input id="tfq" type="text" autocomplete="off" placeholder="${i18n("Имя или путь папки…")}" aria-label="${i18n("Найти папку")}" value="${escHtml(tfPickState.q||"")}" ${onEv("input",["tfType",onEv.value])} ${onEv("keydown",["tfKey",onEv.event])}></div>`:"";
  const foot=long?`<div class="tf-foot">${i18n("Показано")} ${shown.length} ${i18n("из")} ${all.length}</div>`:"";
  return head+find_+`<div class="tf-list">${foldListHtml(shown)}</div>`+foot;
}
// ── Вырезать и вставить ──
// Ctrl+X запоминает выбранные объекты (или одну папку), Ctrl+V переносит их в выбранную папку: объекты — как
// «Переместить в папку…» (treeToFolder, how=move), папку — как «Переместить папку…» (folderMove); в домен — папку в корень.
// Буфер свой, не системный: вырезанные строки бледнеют, Esc снимает вырезку. Пока не вставили, ничего не меняется
let cutBuf=null;                                   // {ids, fold}
function cutClear(){if(!cutBuf)return;cutBuf=null;toast(i18n("Вырезка снята"));paint()}
function treeCut(ids){
  const pick=ids||(treeSel.size>1?bulkSelNodes().map(n=>n.id):[sel]).filter(Boolean);
  const nodes=pick.map(id=>find(id)?.n).filter(Boolean);
  const fold=nodes.filter(canFolderMove),objs=nodes.filter(canFolderPick);
  if(fold.length===1&&nodes.length===1)cutBuf={ids:[fold[0].id],fold:true};
  else if(objs.length&&tfFolders(objs.map(n=>n.id)).length)cutBuf={ids:objs.map(n=>n.id),fold:false};
  else{toast(i18n(fold.length?"Папку вырезают по одной":"Вырезать можно объекты папок или одну папку"));return}
  const k=cutBuf.ids.length;
  const who=k===1?`«${locName(find(cutBuf.ids[0])?.n||{})}»`:`${k} ${i18n(plural(k,"объект|объекта|объектов"))}`;
  toast(`${i18n("Вырезано")}: ${who}. ${i18n("Выберите папку и нажмите Ctrl+V. Esc — отменить")}`);
  paint();
}
// Почему сюда нельзя вставить (null — можно)
function pasteWhy(tid){
  const n=find(tid)?.n;
  if(!cutBuf)return i18n("Ничего не вырезано");
  if(cutBuf.fold){
    const id=cutBuf.ids[0];
    if(handOf(n,"domain"))return n.id===folderDomain(id)?(folderParent(id)?null:i18n("Папка уже в корне домена")):i18n("Папка другого домена");
    if(!handOf(n,"folder"))return i18n("Вставить можно в папку или в домен");
    if(folderParent(id)?.id===tid)return i18n("Папка уже здесь");
    return foldTargets(id).some(f=>f.id===tid)?null:i18n("Нельзя: та же папка, её подпапка или другой домен");
  }
  if(!handOf(n,"folder"))return i18n("Вставить можно в папку");
  return tfFolders(cutBuf.ids).some(f=>f.id===tid)?null:i18n("Папка другого домена");
}
function treePaste(tid){
  if(!cutBuf){toast(i18n("Ничего не вырезано: сначала Ctrl+X"));return}
  const why=pasteWhy(tid);if(why){toast(why);return}
  const{ids,fold}=cutBuf;cutBuf=null;
  if(fold)folderMove(ids[0],handOf(find(tid)?.n,"domain")?null:tid);
  else treeToFolder(ids,tid,"move");
  paint();
}
function ctxCut(id){closeTreeCtx();treeCut(treeSel.size>1&&treeSel.has(id)?null:[id])}
function ctxPaste(id){closeTreeCtx();treePaste(id)}
// ── Моргание после переноса ──
// Перенос, вставка, «Добавить в папку» и их отмена выбирают первую строку на новом месте и подсвечивают строки дерева
// там, куда объекты попали: путь к папке раскрыт, дерево прокручено к первой строке, вспышка — та же, что у перехода по ссылке (accFlash). Ветки дочитываются
// после переноса, поэтому строки ждём до MOVE_LAND_MS. places: [[uid, папка]] — строка объекта в этой папке (data-ctx);
// папка null — сама строка папки
const MOVE_LAND_MS=3000;
function moveLanding(places){
  if(!places.length)return;
  places.forEach(([,fid])=>{if(fid)folderPath(fid).forEach(x=>open.add(x.id))});
  // Выбор уходит на перенесённую строку: иначе дочитанная ветка вернула бы прокрутку к прежнему выбору (папке, куда
  // вставили), и дерево прыгнуло бы обратно. Строка объекта в нескольких папках выбирается в новой папке (ctx)
  {const[id,fid]=places[0];if(find(id)&&!(sel===id&&selCtx===(fid?"f:"+fid:selCtx)))pick(id,fid?{ctx:"f:"+fid}:undefined)}
  const sels=[...new Set(places.map(([id,fid])=>`#tree .n[data-pick="${id}"]`+(fid?`[data-ctx="f:${fid}"]`:"")))].slice(0,50);
  const found=()=>sels.map(q=>document.querySelector(q)).filter(Boolean);
  const t0=performance.now();
  const wait=()=>{
    renderTreeFlush();
    // Ждём, пока появятся все строки или выйдет срок: ветка может прийти позже первой строки
    if(found().length<sels.length&&performance.now()-t0<MOVE_LAND_MS){setTimeout(wait,100);return}
    const els=found();if(!els.length)return;
    els[0].scrollIntoView({block:"nearest"});
    accFlash(found,true);flashKeepFor(sels);
  };
  setTimeout(wait,40);
}
// Ветки раскладки folders у прежнего и нового родителя (корень — домен) перечитываются, как по tree.changed
function foldBrDrop(...ids){
  const dom=ids[ids.length-1];
  new Set(ids.slice(0,-1).map(x=>x||dom)).forEach(x=>{if(!x)return;flCntDrop(x);treeBr.delete("folders|"+x)});
}
// Один шаг move; итог — запись папки после переноса
async function folderMoveStep(id,pid){
  const op=await opRun([{uid:id,move:pid}],{[id]:hwVer.get(id)});
  const it=(op.items||[])[0];
  if(!it||it.state!=="ok")throw{problem:{code:it?.code||"UNKNOWN",params:it?.params}};
  const r=unitRec(await API.get(`/units/${id}`));
  hwApplyFolder(r);
  return r;
}
async function folderMove(id,pid){
  const f=folderById(id);if(!f)return;
  const was=folderParent(id)?.id||null;
  if(was===pid)return;
  if(busyRefuse(id))return;
  try{await folderMoveStep(id,pid)}catch(e){toast(problemText(e));return}
  // Папку видно на новом месте: путь к ней раскрыт
  if(pid)folderPath(pid).forEach(x=>open.add(x.id));
  const dom=folderDomain(id);if(dom)open.add(dom);
  foldBrDrop(was,pid,dom);paint();
  moveLanding([[id,null]]);
  const to=pid?`«${locName(folderById(pid)||{})}»`:i18n("корень домена");
  toastAction("foldmove",`${i18n("Папка перемещена в")} ${to}: «${locName(f)}»`,i18n("Отменить"),async()=>{
    try{await folderMoveStep(id,was)}catch(e){toast(problemText(e));return}
    if(was)folderPath(was).forEach(x=>open.add(x.id));
    foldBrDrop(was,pid,dom);paint();
    moveLanding([[id,null]]);
  },8000);
}
// Перенос из дерева: те же изменения состава, что и на экране папки, с отменой в тосте
function treeToFolder(ids,tid,how){
  const target=folderById(tid);if(!target)return;
  const fresh=ids.filter(id=>!(target.items||[]).includes(id));
  const changes=[[tid,fresh,[]]];
  if(how==="move"){
    const from=new Map();
    ids.forEach(id=>cardFolders(id).forEach(fid=>{if(fid&&fid!==tid)(from.get(fid)||from.set(fid,[]).get(fid)).push(id)}));
    from.forEach((list,fid)=>changes.push([fid,[],list]));
  }
  if(!fresh.length&&changes.length===1){toast(`${i18n("Уже в папке")} «${locName(target)}»`);return}
  // Папку видно вместе с путём к ней: иначе объект пропал бы из дерева
  folderPath(tid).forEach(f=>open.add(f.id));
  const dom=folderDomain(tid);if(dom)open.add(dom);
  flChange(changes,`${i18n(how==="move"?"Перемещено в":"Добавлено ещё в")} «${locName(target)}»: ${ids.length}`,ids.map(id=>[id,tid]));
}
function flToFolder(tid,how){
  closeTreeCtx();
  const f=flHolder(fl.owner),devs=flSelItems(f).filter(it=>!it.fld);if(!devs.length)return;
  const target=folderById(tid),fresh=devs.filter(it=>!target.items.includes(it.n.id)).map(it=>it.n.id);
  const changes=[[tid,fresh,[]]];
  if(how==="move")flGroupBy(f,devs).forEach((ids,fid)=>{if(fid&&fid!==tid)changes.push([fid,[],ids])});
  fl.cur=null;
  flChange(changes,`${i18n(how==="move"?"Перемещено в":f.type==="nofolder"?"Положено в":"Добавлено ещё в")} «${locName(target)}»: ${devs.length}`,devs.map(it=>[it.n.id,tid]));
}
function flRemoveSel(){
  const f=flHolder(fl.owner),devs=flSelItems(f).filter(it=>!it.fld&&flHomes(f,it).length);if(!devs.length)return;
  const changes=[...flGroupBy(f,devs)].map(([fid,ids])=>[fid,[],ids]);
  fl.cur=null;
  flChange(changes,`${i18n("Убрано из папки")}: ${devs.length}`);
}
onListen(import.meta.url,document,"keydown",e=>{
  const card=document.getElementById("flCard");if(!card)return;
  if(document.getElementById("wiz")?.classList.contains("open")||document.getElementById("confirm")?.classList.contains("open"))return;
  const t=e.target;if(t.closest?.("input,select,textarea,[contenteditable]")&&e.key!=="Escape")return;
  if(e.key==="Backspace"&&(t===document.body||card.contains(t))){e.preventDefault();flUp();return}
  const tr=t.closest?.("tr.fl-r");if(!tr||!card.contains(tr))return;
  if(e.key==="Enter"){e.preventDefault();flOpen(tr.dataset.fl)}
  else if(e.key===" "){e.preventDefault();flSetCur(tr.dataset.fl)}
  else if(e.key==="ArrowDown"||e.key==="ArrowUp"){
    const to=e.key==="ArrowDown"?tr.nextElementSibling:tr.previousElementSibling;
    if(to?.dataset?.fl){e.preventDefault();to.focus();flSetCur(to.dataset.fl)}
  }
});
function camDetectors(n){return(n.devices||[]).filter(d=>handOf(d,"det"))}
function detTitle(d){return locName(d)}
// Что умеет камера: detectorOptions. Вид вне перечня подписан именем шаблона
function detOption(cam,d){return(cam?.detectorOptions||[]).find(o=>o.template===d?.template)||null}
function detKindText(d,cam){const o=detOption(cam||find(d.id)?.p,d);if(d.kind==="Другой"&&!o&&DET_AK[d.analyticsKind])return i18n(DET_AK[d.analyticsKind]);return d.kind==="Другой"&&o?o.name:i18n(d.kind||DET_TYPES[0])}
function deleteDetector(camId,detId){
  const f=find(camId);if(!f)return;
  const d=camDetectors(f.n).find(x=>x.id===detId);if(!d)return;
  if(pendingDelHas(detId)){toast("Консоль удалит детектор после отсчёта. Чтобы отменить, нажать «Отменить» в уведомлении");return}
  if(busyRefuse(detId)||busyRefuse(camId))return;
  // Прототип 153 (пункт D9): правило детектора удаляется вместе с ним — после того, как сервер удалил детектор
  const rs=ruleDetRulesOf(detId),rl=rs.map(r=>` ${i18n("Правило детектора «{имя}» удалится вместе с ним.").replace("{имя}",escHtml(r.name))}`).join("");
  askConfirm("Удалить детектор?",`${i18n("Будет удалён")} «${escHtml(locName(d))}».${rl}`,draftDelSentence([detId])+i18n("После подтверждения консоль покажет отсчёт и кнопку «Отменить»."),i18n("Удалить"),()=>scheduleDelete([detId],{label:`${i18n("Детектор")} «${locName(d)}»`,commit:()=>{
    if(!hwVer.has(detId)){deleteDetectorDraft(f,detId);return}
    API.del(`/units/${detId}`,hwVer.get(detId)).then(()=>{
    const was=sel===detId;
    hwRemoveDevice(detId);
    detAfterDelete(camId,detId,was);
    if(rs.length)drlDropRules(rs.map(r=>r.id)).then(k=>{if(k)toast(drlGoneText(k))});
    }).catch(e=>toast(problemText(e)));
  }}),{typeCount:1});
}
// Детектор, ещё не применённый карточкой, есть только в черновике: удаляется там же
function deleteDetectorDraft(f,detId){
  const was=sel===detId;
  f.n.devices=f.n.devices.filter(x=>x.id!==detId);hwIdxDrop();
  detAfterDelete(f.n.id,detId,was);
}
// Удалили детектор из его собственной карточки: открываем его камеру, а не пустое место.
function detAfterDelete(camId,detId,was){
  if(detSel===detId)detSelSet(null);
  if(was)detToCam(camId);else setD(true);
  toast(i18n("Детектор удалён"));applyFiltersFromState();
}
// Зона детектора рисуется прямо на карточке, без отдельной вкладки
// Зона хранится в долях кадра; на экране — проценты рамки, поэтому одна разметка на любой размер
function zoneText(z){return!z?i18n("вся картинка"):z.shape==="line"?i18n("Линия"):z.shape==="rect"?i18n("Прямоугольник"):`${i18n("Полигон")}, ${z.points.length} ${i18n("точек")}`}
function detNodeOf(id){if(typeof id==="string"&&id.startsWith(DC_V)){if(!dc)return null;dcVirtHit();return dcVirtNode(id.slice(DC_V.length))}return find(id)?.n||null}
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({bulkPeekOff,ctxCut,ctxPaste,deleteDetector,flClick,flDraftInput,flDraftKey,flFacetMore,flFiltClear,flFiltSet,
  flFolderMenu,flMoreGo,flNested,flNewFolder,flOpen,flOpenCur,flRemoveSel,flRetry,flSortBy,flToFolder,flUp,tfFoldOpen,
  tfKey,tfOpen,tfPick,tfType});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,detSel,detSelSet,i18n,ic,LB,locName,lu,onEv,onListen,onReg,open,searchMatchCache,sel,tab,treeMatchCache,
  treeSel} from "./boot.js";
import {API,can,DET_AK,domains,handOf,hwVer,inFolders,INFRA_SCREENS,kindCan,nodeKind,opRun,partTableHtml,typeIn,
  unitRec} from "./data-kinds.js";
import {folderChange,hwApplyFolder,hwDone,hwFullAll,hwRemoveDevice,problemText} from "./schema-forms.js";
import {domainFolders,flatFolders,folderById,folderDeviceNodes,folderDomain,folderParent,folderPath,folderPathName,
  foldersOfDevice,nodeDomainId,nofolderId,nofolderNode,unfolderedDevices,walkFolders} from "./system-model.js";
import {cam,DET_TYPES,find,hwIdxDrop,walk} from "./automation-server.js";
import {cardDraft,cardFolders,cardSetFolders,domainById,draftDelSentence,draftFor} from "./drafts.js";
import {nodeStatus} from "./net-poll.js";
import {applyFiltersFromState,askConfirm,closeTreeCtx,escHtml,hlText,setD,toast} from "./nav-toasts.js";
import {fs,hwJumpFlashSet,mainSeen,pick,renderTreeFlush,renderTreeSoon,restoreView,treeBr,treeLayout,treeLoad,
  viewState} from "./tree.js";
import {NOT_PICKABLE,selCtx} from "./tree-rows.js";
import {tctxFolderIcon,tctxItem} from "./tree-menu.js";
import {card,folderAdded,folderCreate} from "./export-template.js";
import {folderDeviceIds,found} from "./tree-slices.js";
import {gear,tabTypeKeep} from "./card-tabs.js";
import {pageNo,pagerHtml,pageSize,pageSlice,plural,resetPage} from "./pager.js";
import {colHandleHtml,colResetHtml,colTblCls,colTblStyle,colThStyle,DEV_COLS,DEV_FOLDER_COLS,listFound,listQ,
  listSearchHtml} from "./tables.js";
import {detToCam,facetHit,facetRowsHtml} from "./detectors.js";
import {dc,DC_V,dcVirtHit,dcVirtNode} from "./detector-wizard.js";
import {drlDropRules,drlGoneText,ruleDetRulesOf} from "./det-rule.js";
import {accFlash,flashKeepFor} from "./access-roles.js";
import {faLoaded} from "./device-plan.js";
import {folderAddBtn} from "./add-wizard.js";
import {paint} from "./paint.js";
import {bulkPeekSet,bulkSelNodes,busyRefuse,tsBanner,tsChk,tsFixInd,tsHead,tsOn,tsSet} from "./shell.js";
import {bulkOpenMenuAt,bulkScopeFlip,bulkScopeSnap,cpKind,KIND_PLURAL,modelOf,serverNameOf} from "./bulk-ops.js";
import {pendingDelHas,scheduleDelete,toastAction} from "./queue.js";
import {CBX_MIN} from "./long-list.js";
export {bulkPeekOff,camDetectors,canFolderMove,canFolderPick,ctxCut,ctxPaste,cutBuf,cutClear,deleteDetector,
  deleteDetectorDraft,detAfterDelete,detKindText,detNodeOf,detOption,detTitle,fl,FL_CNT_BATCH,FL_DIMS,FL_FILT0,
  FL_MORE_REQ,FL_MORE_ROWS,flAsked,flAt,flBarHtml,flBr,flChange,flClick,flCntDrop,flCntKnown,flCntRead,flCntText,
  flCounts,flDevCount,flDom,flDomainTab,flDomAll,flDraftCancel,flDraftCommit,flDraftFocus,flDraftInput,flDraftKey,
  flDraftRowHtml,flEnsure,flFacetMore,flFacetsHtml,flFiltClear,flFiltSet,flFocusFree,flFolderMenu,flFound,flFresh,
  flGroupBy,flHolder,flHomes,flItems,flLoad,flLoaded,flMatch,flMoreGo,flMoreHtml,flMoreLeft,flNested,flNestNext,
  flNestOn,flNewFolder,flOnCard,flOpen,flOpenCur,flReadBranch,flReadMore,flRemoveSel,flRepaint,flRetry,flRowHtml,
  flScope,flSelItems,flSetCur,flSortBy,flSortRows,flSt,flStale,flStBad,flStep,flToFolder,flToolsHtml,flTotal,flUp,
  flUpBtn,flVisNeed,flWait,foldBrDrop,folderCardBody,folderCardHtml,folderMove,folderMoveStep,folderSubIds,
  foldListHtml,foldMenuHtml,foldTargets,kindLabel,MOVE_LAND_MS,moveLanding,pasteWhy,tfFolders,tfFoldOpen,tfKey,
  tfListHtml,tfMenuHtml,tfOpen,tfPick,tfPickState,tfPickStateSet,tfShown,tfType,treeCut,treeOpenHas,treePaste,
  treeToFolder,zoneText};
// ── Нужны при загрузке этого файла: перенесены при разрезе 2026-12-05. Ниже код не добавлять ──
function kindLabel(k){return i18n(KIND_PLURAL[k]||LB[k]||k)}
