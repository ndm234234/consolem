// ── Домены: создание, переименование, удаление ───────────────────────────
// Имя домена — его единственный опознавательный знак в выпадающих списках, в
// адресах и в диалоге переноса, так что двух одинаковых быть не должно.
function domainById(id){return domains.find(d=>d.id===id)||null}
function domainNameTaken(name,exceptId){
  const v=String(name||"").trim().toLowerCase();
  return domains.some(d=>d.id!==exceptId&&String(d.name||"").trim().toLowerCase()===v);
}
// Правила имени приходят с видом (UnitKind.nameSchema, контракт 0.38.0): у домена — до 100 знаков, как у Axxon One.
// Консоль берёт maxLength вида domain, а без него — первого вида экрана домена, который его назвал; нет правил — длину не проверяем
function domainNameRule(){
  const k=["domain",...kindsLike("domain")].map(c=>KINDS.get(c)).find(x=>x?.nameSchema);
  return k?.nameSchema||{};
}
function domainNameError(name,exceptId){
  const v=String(name||"").trim(),max=domainNameRule().maxLength;
  if(!v)return i18n("Указать имя домена");
  if(max&&[...v].length>max)return`${i18n("Имя домена — не длиннее")} ${max} ${i18n(plural(max,"знака|знаков|знаков"))}`;
  if(domainNameTaken(v,exceptId))return i18n("Домен с таким именем уже есть");
  return"";
}
function freeDomainName(){
  let i=domains.length+1,n;
  do{n=i18n("Домен")+" "+i;i++}while(domainNameTaken(n));
  return n;
}
// Домен из ответа сервера — в кэш
function createDomain(r){
  // Уже пришёл с перечитанным кэшем (событие обогнало ответ)
  if(domainById(r.id)){hwVer.set(r.id,r.version);return domainById(r.id)}
  const d={id:r.id,type:"domain",name:r.name,online:r.online,servers:[],unallocServers:[]};
  domains.push(d);hwIdxDrop();found[d.id]=[];hwVer.set(r.id,r.version);
  open.add(d.id);
  treeMatchCache.clear();searchMatchCache.clear();
  return d;
}
// Заводим домен с свободным именем и сразу отдаём строку на переименование:
// имя спрашивают там же, где оно потом и живёт — в дереве.
function addDomain(){
  closeTreeCtx();
  return unitsCreate([{kind:kindToCreate("domain",null),name:freeDomainName(),properties:{}}]).then(([u])=>{
    const d=createDomain(unitRec(u));
    if(domainFilter){domainFilterSet(d.id);if(accSel.startsWith("grp:"))accSelSet("grp:"+d.id)}
    resetTreeSel(d.id);
    selSet(d.id);tabSet("gen");setD(false);editClear();
    treeRenameIdSet(d.id);treeRenameFieldSet("name");treeRenameDraftSet(null);
    if(domainFilter)aside();
    paint();
    requestAnimationFrame(()=>{const el=document.querySelector(".nm-inp");if(el){el.focus();el.select&&el.select()}});
    return d;
  }).catch(e=>toast(problemText(e)));
}
function domainDeviceCount(d){
  let n=0;
  walk(x=>{if(!handOf(x,"det")&&deviceDomain(x.id)===d.id)n++},devicePool,null);
  // Кэш неполный: итог домена знает больше
  return Math.max(n,d.summary?.total||0);
}
function domainFolderCount(did){
  let n=0;walkFolders(f=>{if(folderDomain(f.id)===did)n++});
  return n;
}
function canDeleteDomain(){return domains.length>1}
// Перенос содержимого удаляемого домена делает сервер (DELETE /units/{uid}?moveTo=):
// серверы становятся нераспределёнными в выбранном домене, папки, устройства и
// сетевые архивы меняют домен.
function deleteDomain(id){
  closeTreeCtx();
  const d=domainById(id);if(!d)return;
  if(!canDeleteDomain()){toast("Последний домен удалить нельзя");return}
  const others=domains.filter(x=>x.id!==id);
  const srvN=(d.servers||[]).length,unN=(d.unallocServers||[]).length;
  const devN=domainDeviceCount(d),fldN=domainFolderCount(id),arcN=domainArchives(id).length;
  const items=[[srvN,"серверов в домене"],[unN,"нераспределённых серверов"],[devN,"устройств на серверах"],
    [fldN,"папок"],[arcN,"сетевых хранилищ"]].filter(([n])=>n>0);
  const body=`<p>${i18n("Будет удалён домен")} «${escHtml(locName(d))}».</p>`+
    (items.length
      ?`<div class="dom-del-list">${items.map(([n,l])=>`<div><span>${i18n(l)}</span><b>${n}</b></div>`).join("")}</div>
        <p>${i18n("Консоль ничего не удалит. Указать, куда перенести содержимое.")}</p>
        <div class="g"><div><label>${i18n("Перенести в домен")}</label>
          <select id="domMoveTo">${others.map(o=>`<option value="${o.id}">${escHtml(locName(o))}</option>`).join("")}</select></div></div>
        <p class="sub" style="margin:8px 0 0">${i18n("Серверы станут нераспределёнными в выбранном домене. Консоль перенесёт туда папки, устройства и сетевые архивы.")}</p>`
      :`<p class="sub" style="margin:0">${i18n("Домен пуст.")}</p>`);
  if(pendingDelHas(id)){toast("Консоль удалит домен после отсчёта. Чтобы отменить, нажать «Отменить» в уведомлении");return}
  if(busyRefuse(id))return;
  askConfirm("Удалить домен?",body+`<p class="sub" style="margin:10px 0 0">${i18n("После подтверждения консоль покажет отсчёт и кнопку «Отменить».")}</p>`,"",i18n("Удалить"),()=>{
    const to=document.getElementById("domMoveTo")?.value||others[0]?.id;
    scheduleDelete([id],{label:`${i18n("Домен")} «${locName(d)}»`,commit:()=>{
    if(!domainById(id))return;
    // Отсчёт кончился — запрос уходит; не удалось — домен остаётся на месте
    API.del(`/units/${id}${items.length&&to?`?moveTo=${to}`:""}`,hwVer.get(id)).then(()=>hwReload()).then(()=>{
    open.delete(id);delete found[id];resetUnallocDisplay(id);
    delete unallocPick[id];
    treeMatchCache.clear();searchMatchCache.clear();
    const next=to||domains[0]?.id||null;
    if(domainFilter===id)domainFilterSet(next);
    if(accSel.startsWith("grp:")&&!accGroupRow(accSel.slice(4)))accSelSet("grp:"+next);
    resetTreeSel(next);tabSet(tabOpen(find(next)?.n));selSet(next);setD(false);editClear();expandTo(next);
    aside();
    toast("Домен удалён");paint();
    }).catch(e=>{toast(problemText(e,d));paint()});
    }});
  },{html:true,typeCount:1});
}

// ── Правки, ждущие «Сохранить» ───────────────────────────────────────────
// Поля карточки писали прямо в модель или не писали никуда вовсе; теперь они
// копятся здесь, и «Сохранить»/«Отменить» наконец что-то значат.
let edits={};
function editKey(id,f){return id+"."+f}
function splitEditKey(k){const i=k.lastIndexOf(".");return[k.slice(0,i),k.slice(i+1)]}
function editVal(id,f,fallback){const k=editKey(id,f);return k in edits?edits[k]:fallback}
function editClear(){edits={}}
function editError(id,f,v){
  const n=find(id)?.n;
  if(n&&handOf(n,"domain")&&f==="name")return domainNameError(v,id);
  return"";
}
function onEditInput(el,id,f){
  edits[editKey(id,f)]=el.value;
  const err=editError(id,f,el.value);
  el.classList.toggle("bad",!!err);
  const note=el.parentElement?.querySelector(".fld-err");
  if(note)note.textContent=err;
  setD(true);
}
function fldEdit(label,id,f,cur,tp="text"){
  const v=editVal(id,f,cur),err=editError(id,f,v);
  return`<div><label>${i18n(label)}</label>
    <input type="${tp}" class="${err?"bad":""}" value="${escHtml(v??"")}" ${onEv("input",["onEditInput",onEv.el,`${id}`,`${f}`])}>
    <div class="fld-err">${escHtml(err)}</div></div>`;
}

// ── Карточка объекта: черновик → план ─────────────────────────────────────
// Одна модель применения на всё «Оборудование»: карточка одного объекта, как
// и карточка выборки, ничего не пишет сразу. Правки копятся черновиком (поля
// и переключатели остаются на экране, строка дерева помечена «не применено»),
// внизу — «Сбросить · Показать план». План перечисляет «было → станет», дальше
// та же очередь и отчёт: сервер без связи не примет правку, и это будет видно.
let cardBase=null,cardDraft=null,cardFootRaf=0;
function cardFootRafSet(v){return cardFootRaf=v}
function cardDraftSet(v){return cardDraft=v}
function cardBaseSet(v){return cardBase=v}
const CARD_SKIP=new Set(["devices","online","cpu","ram","net","disk","bytes","shrink","replicaLagSec","depthDays","recordState","recordReason","writableFields","web","webCert","webRes"]);
function cardClone(n){try{return JSON.parse(JSON.stringify(n))}catch(e){return{}}}
// ── Прототип 124: объект черновика удалён, полное перечитывание ──
// Объекты черновика вкладки с правками: [{id, name, k}] — открытый и отложенные
function draftLive(){
  const out=[];
  if(cardDraft&&find(cardDraft.id)){const k=cardDiff().length;if(k)out.push({id:cardDraft.id,name:locName(find(cardDraft.id).n),k})}
  TAB_DRAFT.forEach((rec,id)=>{if(id===cardDraft?.id)return;const f=find(id);if(!f)return;const k=withDraft(rec,()=>cardDiff().length);if(k)out.push({id,name:locName(f.n),k})});
  return out;
}
// Объекта больше нет (удалил я или другой пользователь) — его правки снимаются из черновика, и консоль об этом говорит
function draftGoneAfter(pre){
  const gone=(pre||[]).filter(x=>!find(x.id)&&!folderById(x.id));if(!gone.length)return;
  gone.forEach(x=>{TAB_DRAFT.delete(x.id);if(cardDraft?.id===x.id){cardDraft=null;cardBase=null;dirtySet(false)}});
  const k=gone.reduce((s,x)=>s+x.k,0);
  toast(gone.length===1?`${i18n("Объект удалён")}: «${gone[0].name}». ${i18n("Его правки сняты из черновика")}: ${k}`
    :`${i18n("Удалены объекты с правками в черновике")}: ${gone.length} (${gone.slice(0,3).map(x=>`«${x.name}»`).join(", ")}${gone.length>3?"…":""}). ${i18n("Правки сняты из черновика")}: ${k}`);
  if(app==="hw")cardFootRefresh();
}
// Строка окна удаления: у удаляемых объектов (и устройств внутри них) есть неприменённые правки
function draftDelNote(ids,raw){
  const set=new Set(ids);
  ids.forEach(id=>{const f=find(id);if(f)walk(n=>set.add(n.id),[f.n],null)});
  const hit=draftLive().filter(x=>set.has(x.id));if(!hit.length)return"";
  const k=hit.reduce((s,x)=>s+x.k,0);
  return`${i18n("неприменённые правки пропадут")}: ${k} (${hit.slice(0,3).map(x=>`«${raw?x.name:escHtml(x.name)}»`).join(", ")}${hit.length>3?"…":""})`;
}
// Та же строка предложением — для окон удаления с текстом, а не списком
function draftDelSentence(ids){const t=draftDelNote(ids,true);return t?t[0].toUpperCase()+t.slice(1)+". ":""}
// Полное перечитывание (hwReload) строит кэш заново. Правки всех объектов черновика остаются поверх ответа сервера, а база
// не сдвигается: значение с сервера для правленого поля — в srv, как у события (hwFresh)
function draftKeepBefore(){
  const recs=[];
  if(cardBase&&find(cardBase.id))recs.push({id:cardBase.id,open:true,base:cardClone(cardBase.snap),baseF:(cardBase.folders||[]).slice()});
  TAB_DRAFT.forEach((rec,id)=>{if(id!==cardBase?.id&&find(id))recs.push({id,rec})});
  // Состав папок с сервера при перечитывании приходит в srvFolders (hwFolderIds): кэш папок после hwPut сначала пуст
  recs.forEach(x=>{x.live=cardClone(find(x.id).n);x.folders=cardFolders(x.id).slice();const own=x.open?cardBase:x.rec.base;if(own)delete own.srvFolders;
    // Строки плана до перечитывания: каких не стало, о тех консоль скажет (G5)
    x.rows=(x.open?(cardDraft?.id===x.id?cardDiff():[]):withDraft(x.rec,()=>cardDiff())).map(r=>r.label)});
  return{pre:draftLive(),recs};
}
// Строки плана, которых после перечитывания нет: правки вне полей объекта (новый вход, правки вложенных объектов
// отложенного черновика, режим записи камер с вкладки хранилища) оно не возвращает — консоль говорит о них (G5)
function draftLostAfter(recs){
  const lost=[];
  recs.forEach(x=>{
    if(!x.rows?.length)return;const f=find(x.id);if(!f)return;
    const rec=x.id===cardDraft?.id?{base:cardBase,draft:cardDraft}:TAB_DRAFT.get(x.id),now=new Set(rec?withDraft(rec,()=>cardDiff()).map(r=>r.label):[]);
    const miss=x.rows.filter(l=>!now.has(l));if(miss.length)lost.push({name:locName(f.n),miss});
  });
  if(!lost.length)return;
  const k=lost.reduce((s,x)=>s+x.miss.length,0),one=lost[0];
  toast(lost.length===1?`${i18n("Консоль перечитала объекты. Правки пропали из черновика")}: «${one.name}»: ${one.miss.slice(0,3).join("; ")}${one.miss.length>3?"…":""}`
    :`${i18n("Консоль перечитала объекты. Правки пропали из черновика")}: ${k} (${lost.slice(0,3).map(x=>`«${x.name}»`).join(", ")}${lost.length>3?"…":""})`);
}
function draftKeepAfter(st,keep){
  const J=JSON.stringify,JF=a=>J([...(a||[])].sort()),skip=k=>k==="devices"||CARD_SKIP.has(k)||k.startsWith("_");
  const put=(o,k,v)=>{if(v===undefined)delete o[k];else o[k]=cardClone({v}).v};
  let opened=false;const chs=new Set();
  st.recs.forEach(x=>{
    const n=find(x.id)?.n;if(!n)return;
    const own=x.open?cardBase:x.rec.base;if(!own||own.id!==x.id)return;
    const srv=cardClone(n),srvF=(own.srvFolders||cardFolders(x.id)).slice(),b=x.open?x.base:cardClone(own.snap),bF=x.open?x.baseF:(own.folders||[]).slice();
    if(x.open){cardKeepAfter(keep);opened=true}
    const snap=own.snap;
    new Set([...Object.keys(x.live),...Object.keys(b),...Object.keys(srv)]).forEach(k=>{
      if(skip(k))return;
      if(k==="props"){
        const lp=x.live.props||{},bp=b.props||{},sp=srv.props||{},sn=snap.props||(snap.props={}),np=n.props||(n.props={});
        new Set([...Object.keys(lp),...Object.keys(bp),...Object.keys(sp)]).forEach(p=>{
          if(J(lp[p])!==J(bp[p])){put(sn,p,bp[p]);draftSrvSet(own,"props."+p,bp[p],sp[p]);put(np,p,lp[p])}
          else{put(sn,p,sp[p]);if(own.srv)delete own.srv["props."+p]}
        });
        return;
      }
      if(J(x.live[k])!==J(b[k])){put(snap,k,b[k]);draftSrvSet(own,k,b[k],srv[k]);put(n,k,x.live[k])}
      else{put(snap,k,srv[k]);if(own.srv)delete own.srv[k]}
    });
    const of=own.folders||(own.folders=[]);of.length=0;
    if(JF(x.folders)!==JF(bF)){
      of.push(...bF);
      if(JF(srvF)!==JF(bF))own.srvFolders=srvF;else delete own.srvFolders;
      if(JF(cardFolders(x.id))!==JF(x.folders))cardSetFolders(x.id,x.folders);
    }else{
      // Папки не правлены: состав с сервера — в кэш (hwFolderIds мог отложить его в srvFolders), база — как в кэше
      if(own.srvFolders&&JF(cardFolders(x.id))!==JF(srvF))cardSetFolders(x.id,srvF);
      of.push(...cardFolders(x.id));delete own.srvFolders;
    }
    // Перенос к камере — правка узла (_moveTo), а не поле: возвращается сам (G5)
    const mv=x.live._moveTo;if(mv&&mv!==find(x.id)?.p?.id)n._moveTo=mv;
    const d=x.open?cardDraft:x.rec.draft;
    if(d){
      // Камеры и их папки перечитаны с сервера: снимок их правок больше не отличается от кэша, он снимается
      delete d.cams;delete d.kidFolders;
      if(d.ioCh){if(find(d.ioCh.id))chs.add(d.ioCh.id);else d.ioCh=null}
    }
    // Вложенные объекты отложенного черновика — как на сервере: иначе план покажет их строками «Добавить» и «Удалить»
    if(!x.open){if(n.devices?.length)snap.devices=cardClone({v:n.devices}).v;else delete snap.devices}
  });
  if(!opened)cardKeepAfter(keep);
  // Каскад канала (черновик входа): канал перечитан, правка — поверх значения с сервера (G6)
  chs.forEach(id=>{const c=find(id).n;ioChFresh(c,c.enabled!==false)});
  draftGoneAfter(st.pre);
  draftLostAfter(st.recs);
}
// ── Прототип 124: общий черновик вкладки ──
// Один черновик на вкладку (запрос ngp 134154Z). Открытый объект — cardBase и cardDraft, как раньше. Ушли с объекта —
// его правки откладываются в TAB_DRAFT (база, черновик и значения с сервера вместе), а не сбрасываются и не спрашиваются.
// Открыли объект снова — правки возвращаются. Свежие данные с сервера отложенного объекта базу тоже не сдвигают (draftOwn).
// Исключение — своя страница подсистемы: её черновик живёт в рамке, при уходе остаётся вопрос (cardLeaveNeedsAsk)
const TAB_DRAFT=new Map();
// Полное перечитывание (hwReload) пишет в кэш запись сервера как есть, без черновиков: правки и базу возвращает только
// draftKeepAfter. Иначе свежий узел строки без полей считался бы правкой, а снимок терял бы поля (G4)
let hwReloading=false;
function hwReloadingSet(v){return hwReloading=v}
function draftOwn(id){if(hwReloading)return null;return cardBase&&cardBase.id===id?cardBase:TAB_DRAFT.get(id)?.base||null}
// Выполнить fn на черновике rec, как будто его объект открыт: cardDiff и другие читают cardBase и cardDraft
function withDraft(rec,fn){
  const a=cardBase,b=cardDraft;cardBase=rec.base;cardDraft=rec.draft;
  try{return fn()}finally{cardBase=a;cardDraft=b}
}
function draftCount(id){
  if(cardDraft&&cardDraft.id===id)return cardDiff().length;
  const rec=TAB_DRAFT.get(id);if(!rec)return 0;
  if(!find(id)){TAB_DRAFT.delete(id);return 0}
  return withDraft(rec,()=>cardDiff().length);
}
// Отложенные черновики с правками: [{id, n, k}]
function draftsParked(){
  return[...TAB_DRAFT.keys()].map(id=>({id,n:find(id)?.n,k:draftCount(id)})).filter(x=>x.n&&x.k);
}
function draftPark(){
  if(!cardDraft)return;
  const id=cardDraft.id;
  if(!cardDiff().length||!find(id)){cardRestore();return}
  TAB_DRAFT.set(id,{base:cardBase,draft:cardDraft});
  cardDraft=null;cardBase=null;dirtySet(false);
}
// Прототип 124: правки edits (имя домена) — часть черновика объекта. Выбор другого объекта их не стирает: они ждут «Применить»
// вместе с черновиком вкладки. Стираются правки объектов без черновика — как editClear в index.html
function editKeepDrafts(){Object.keys(edits).forEach(k=>{const[id]=splitEditKey(k);if(!TAB_DRAFT.has(id)&&cardDraft?.id!==id)delete edits[k]})}
function draftUnpark(id){
  const rec=TAB_DRAFT.get(id);if(!rec||cardDraft)return;
  TAB_DRAFT.delete(id);cardBase=rec.base;cardDraft=rec.draft;dirtySet(true);
}
// Вопрос при уходе — только у своей страницы подсистемы: остальное откладывается в черновик вкладки
function cardLeaveNeedsAsk(id){return!!cardDraft&&cardDraft.id!==id&&suiFrame?.uid===cardDraft.id&&cardDiff().length>0}
// Черновик объекта для правки не с карточки (дерево): открытый, отложенный или новый отложенный
function draftFor(n){
  if(cardDraft&&cardDraft.id===n.id)return{base:cardBase,draft:cardDraft};
  if(cardBase&&cardBase.id===n.id&&sel===n.id&&app==="hw"){setD(true);if(cardDraft)return{base:cardBase,draft:cardDraft}}
  let rec=TAB_DRAFT.get(n.id);
  if(!rec){const base={id:n.id,snap:cardClone(n),folders:cardFolders(n.id)};rec={base,draft:{id:n.id,snap:base.snap,folders:base.folders,fields:{}}};TAB_DRAFT.set(n.id,rec)}
  return rec;
}
function cardEnsureBase(n){
  if(cardDraft&&cardDraft.id!==n.id){
    // Сюда приходят мимо pick (из очереди, удаления, кода). Прототип 124: черновик другого объекта откладывается в черновик
    // вкладки. Своя страница подсистемы — как раньше: черновик сброшен, об этом говорит уведомление
    if(suiFrame?.uid===cardDraft.id){
      const was=find(cardDraft.id)?.n,had=cardDiff().length;
      cardRestore();
      if(had&&was)toast(`${i18n("Неприменённые изменения сброшены")}: «${locName(was)}»`);
    }else draftPark();
  }
  if(!cardDraft&&TAB_DRAFT.has(n.id))draftUnpark(n.id);
  if(!cardDraft)cardBase={id:n.id,snap:cardClone(n),folders:cardFolders(n.id)};
}
// Папки, в которые объект добавлен напрямую: они живут в папках, а не в объекте.
function cardFolders(id){return flatFolders().filter(f=>(f.items||[]).includes(id)).map(f=>f.id)}
function cardSetFolders(id,ids){
  flatFolders().forEach(f=>{const has=(f.items||[]).includes(id),want=ids.includes(f.id);
    if(want&&!has)folderAddDevice(f.id,id);else if(!want&&has)f.items=f.items.filter(x=>x!==id)});
  treeMatchCache.clear();searchMatchCache.clear();
}
// Поля без своего свойства в модели (маска, шлюз, DNS…) после «Применить»
// помнятся в n._f — иначе карточка показала бы прежнее значение.
function cardFldOrig(l,v){const n=app==="hw"?find(sel)?.n:null;return n?._f&&l in n._f?n._f[l]:v}
function cardFldVal(l,v){const f=cardDraft&&cardDraft.id===sel?cardDraft.fields[l]:null;return f?f.to:v}
// Прототип 124: «было» поля и значение свойства на сервере (base0) — с первой правки: перерисовка с новым значением с сервера
// их не сдвигает
function cardFld(el){
  const l=el.dataset.df,orig=el.dataset.orig??"";
  setD(true);if(!cardDraft)return;
  const was=cardDraft.fields[l],from=was?was.from:orig,prop=CARD_FLD_PROP[l],n=find(cardDraft.id)?.n;
  if(String(el.value)===String(from))delete cardDraft.fields[l];
  else cardDraft.fields[l]={from,to:el.value,base0:was?was.base0:prop&&n?n[prop]:undefined};
}
const CARD_PROP={norm:"Нормальное состояние",alarmResetSec:"Время сброса тревоги",overlays:"Камеры титров",overlayFont:"Шрифт титров",overlayFontSize:"Размер шрифта титров",overlayFontHeight:"Высота текста титров",overlayFontStyle:"Начертание титров",overlayColor:"Цвет текста титров",overlayBg:"Цвет фона титров",overlayBgTransparency:"Прозрачность фона титров",
  receiptStartWords:"Слова начала чека",receiptEndWords:"Слова конца чека",receiptSplit:"Как делить строки на чеки",ignoreCase:"Не учитывать регистр слов начала и конца",billsOnly:"Показывать только строки чека",eraseOnEnd:"Убирать строки после конца чека",
  protocol:"Протокол",comPort:"COM-порт",baudRate:"Скорость, бит/с",parity:"Чётность",udpMaxPacket:"Наибольший пакет, байт",encoding:"Кодировка",terminalType:"Тип терминала",parserFile:"Файл парсера",processing:"Обработка строк",timeoutMs:"Таймаут, мс",timeOffsetMs:"Сдвиг времени, мс",retalix:"Касса Retalix",words:"Подсветка слов",
  decimation:"Прореживание",recordScheduleId:"Расписание записи",retentionDays:"Срок записи, дней",minDepthDays:"Глубина не меньше, дней",audioDeviceId:"Микрофон записи",replicaOnDemand:"Когда забирать",replicaFrom:"Откуда забирать",size:"Объём",recordMode:"Когда писать",admits:"Принимает записи",zone:"Зона",labels:"Метки",alarmKinds:"Тревожные виды",enabled:"Включено",writeStopped:"Только чтение",rec:"Режим записи",arch:"Архив",archx:"Дополнительные архивы",pre:"Предзапись, с",srvId:"Сервер",
  recDets:"Запись по детекторам",replication:"Постоянная репликация",privacyMasks:"Маска приватности",name:"Имя",short:"Короткое имя",ip:"IP",port:"Порт",vendor:"Производитель",model:"Модель",
  days:"Глубина, дней",enc:"Шифрование",storage:"Тип хранения",vols:"Тома",kind:"Тип",sens:"Чувствительность",license:"Лицензия",
  codec:"Кодек",res:"Разрешение",fps:"к/с",stream:"Поток",recordingTarget:"Сервер записи",lat:"Широта",lon:"Долгота",azimuth:"Азимут",user:"Имя пользователя",pass:"Пароль"};
// Поле карточки → свойство объекта, куда его запишет «Применить».
const CARD_FLD_PROP={"Имя пользователя":"user","Пароль":"pass","Имя":"name","Короткое имя":"short","IP":"ip","Порт":"port","Производитель":"vendor","Модель":"model","Название модели":"modelDisplayName",
  "Широта":"lat","Долгота":"lon","Азимут":"azimuth","MAC":"mac","Адрес кассы или сервера":"ip","Адрес":"path","Номер канала":"ch","Роль":"role",
  "Канал":"ch","Номер":"ch","Папка":"path","Папка для видео":"path","Папка для кадров":"framesPath","Пользователь сетевой папки":"user","Пароль сетевой папки":"pass","Формат":"format","Режим":"mode","SMTP сервер":"smtp","От кого":"from","Получатели":"to","Шлюз / API":"gateway"};
// Подпись поля пароля сетевой папки: план показывает точки, а не пароль
const CARD_PW_FLD="Пароль сетевой папки";
function cardFmt(k,v){
  const pf=v!==undefined&&v!==null?posFmt(k,v):null;if(pf!==null)return pf;
  if(k==="zone"&&!v)return zoneText(v);
  if(k==="enabled")return v===false?i18n("выкл"):i18n("вкл");
  if(k==="writeStopped")return v===true?i18n("вкл"):i18n("выкл");
  if(k==="replicaOnDemand")return i18n(v?"По запросу":"Всегда");
  if(k==="decimation")return i18n((LAN_DEC.find(d=>d[0]===(v||""))||[v,v])[1]);
  if(v===undefined||v===null||v==="")return"—";
  if(k==="enabled"||k==="enc"||k==="ssl")return v===false?i18n("выкл"):i18n("вкл");
  if(k==="rec")return i18n(recordModeLabel(v));
  if(k==="recordScheduleId")return SCHEDS.find(s=>s.id===v)?.name||String(v);
  if(k==="audioDeviceId")return locName(find(v)?.n||{name:String(v)});
  if(k==="replicaFrom")return v?locName(archById(v)||{name:v}):i18n("Встроенное хранилище");
  if(k==="recordMode")return i18n(v?ARCH_MODE_RU[v]||v:"Авто");
  if(k==="admits")return v===false?i18n("нет"):i18n("да");
  if(k==="arch"){const a=archById(v);return a?locName(a):String(v)}
  if(k==="srvId"){const s=servers.find(x=>x.id===v);return s?locName(s):String(v)}
  if(k==="pass")return"••••••••";
  if(k==="recordingTarget")return recTargetText(v);
  // Прототип 124: постоянная репликация встроенного хранилища — строкой плана
  if(k==="privacyMasks"){const c=(v||[]).length;return c?`${c} ${i18n(plural(c,"область|области|областей"))}`:i18n("нет")}
  if(k==="replication"){const r=v||{},a=r.archiveId&&archById(r.archiveId);
    return[i18n(edgeType(r.mode==="all"?"all":"off").name),a?`«${locName(a)}»`:"",r.speedLimitMbps?`${r.speedLimitMbps} ${i18n("Мбит/с")}`:"",r.frameSkip&&r.frameSkip!=="none"?`${i18n("прореживание кадров")}: ${i18n(edgeSkip({replication:r}).name).toLowerCase()}`:"",r.excludedCameras?.length?`${i18n("исключено камер")}: ${r.excludedCameras.length}`:""].filter(Boolean).join(", ")}
  if(k==="zone")return zoneText(v);
  if(Array.isArray(v))return v.length?`${v.length} ${i18n("шт.")}`:"—";
  if(typeof v==="object")return"…";
  return String(v);
}
// Что изменилось в строках дополнительных архивов камеры — по архивам и полям, а не «2 шт. → 2 шт.»
const ARCHX_DIFF_F=[["rec","Когда писать"],["stream","Поток"],["replicaFrom","Откуда забирать"],["replicaOnDemand","Когда забирать"],["pre","Предзапись, с"],["retentionDays","Срок записи, дней"],["minDepthDays","Глубина не меньше, дней"],["decimation","Прореживание"]];
function archxDiffText(from,to){
  const a=new Map((from||[]).filter(x=>!x.ro).map(x=>[x.arch,x])),b=new Map((to||[]).filter(x=>!x.ro).map(x=>[x.arch,x]));
  const f=[],t=[],name=id=>`«${locName(archById(id)||{name:String(id)})}»`;
  [...new Set([...a.keys(),...b.keys()])].forEach(id=>{
    const x=a.get(id),y=b.get(id);
    if(!x){f.push(`${name(id)}: —`);t.push(`${name(id)}: ${i18n("добавлено")}`);return}
    if(!y){f.push(`${name(id)}: ${i18n("есть")}`);t.push(`${name(id)}: ${i18n("убрано")}`);return}
    ARCHX_DIFF_F.forEach(([k,l])=>{
      if(JSON.stringify(x[k]??null)===JSON.stringify(y[k]??null))return;
      const fk=k==="rec"?"rec":k;
      f.push(`${name(id)}, ${i18n(l)}: ${cardFmt(fk,x[k])}`);t.push(`${name(id)}, ${i18n(l)}: ${cardFmt(fk,y[k])}`);
    });
  });
  return f.length?{from:f.join("; "),to:t.join("; ")}:{from:cardFmt("archx",from),to:cardFmt("archx",to)};
}
function cardDiffNode(live,snap,owner,out){
  const keys=new Set([...Object.keys(live),...Object.keys(snap)]);
  keys.forEach(k=>{
    if(CARD_SKIP.has(k)||k.startsWith("_"))return;
    if(k==="props"&&isSchemaNode(live)){schemaDiff(live,snap,owner,out);return}
    if(k==="xprops"&&!isSchemaNode(live)){schemaDiffX(live,snap,owner,out);return}
    {const f=k==="streams"&&cardFn(live,"plan.streams");if(f){f(live,snap,out);return}}
    if(k==="vols"&&live.type==="archive"){volsDiffRows(live,snap,owner,out);return}
    if(JSON.stringify(live[k])===JSON.stringify(snap[k]))return;
    const from=snap[k]===undefined?undefined:cardClone({v:snap[k]}).v,to=live[k]===undefined?undefined:cardClone({v:live[k]}).v;
    // Строки дополнительных архивов — одна строка плана (одна правка extraArchives), но со словами: архив, поле, значения
    const rows=k==="archx"&&handCam(live)?archxDiffText(from,to):null;
    const sv=live===owner&&cardBase?.id===live.id?cardBase.srv?.[k]:null;
    out.push({node:live,key:k,from,to,label:(live!==owner?`«${locName(live)}»: `:"")+i18n(CARD_PROP[k]||k),
      fromT:rows?rows.from:cardFmt(k,from),toT:rows?rows.to:cardFmt(k,to),...(sv?{srvId:"k:"+k,srvT:rows?archxDiffText(from,sv.v).to:cardFmt(k,sv.v)}:{})});
  });
  const sk=new Map((snap.devices||[]).map(d=>[d.id,d]));
  (live.devices||[]).forEach(d=>{const o=sk.get(d.id);if(o)cardDiffNode(d,o,owner,out);
    else out.push({node:live,add:d,label:d._new&&d.type==="sensor"?`${i18n("Новый вход")} «${locName(d)}»`:`${i18n("Добавить")}: ${i18n(LB[d.type]||d.type)} «${locName(d)}»`,fromT:"—",toT:i18n("будет добавлен")})});
}
// Что изменится: свойства объекта и его начинки плюс поля, которые в модель
// пока не пишутся (имя, адрес, модель).
// Тома хранилища в плане. Новый том — своя строка «Новый том …» (шаг create операции),
// правка прежних томов — одна строка «Тома», как раньше
function volsDiffRows(live,snap,owner,out){
  const was=new Set((snap.vols||[]).map(v=>v.id)),keep=(live.vols||[]).filter(v=>was.has(v.id)),add=(live.vols||[]).filter(v=>!was.has(v.id));
  if(JSON.stringify(keep)!==JSON.stringify(snap.vols||[])){const from=cardClone({v:snap.vols}).v,to=cardClone({v:keep}).v;
    out.push({node:live,key:"vols",from,to,label:i18n(CARD_PROP.vols),fromT:cardFmt("vols",from),toT:cardFmt("vols",to)})}
  add.forEach(v=>out.push({node:live,volAdd:v,label:`${i18n("Новый том")} «${volLabel(v)}»`,fromT:"—",
    toT:volDesc(v)+(v.rec?" · "+i18n("с записями, без форматирования"):"")}));
}
let cardDiff=function(){
  if(!cardDraft)return[];
  const n=find(cardDraft.id)?.n;if(!n)return[];
  const out=[];cardDiffNode(n,cardDraft.snap,n,out);
  const fNow=cardFolders(n.id),fWas=cardDraft.folders||[];
  const gone=fWas.filter(x=>!fNow.includes(x)),came=fNow.filter(x=>!fWas.includes(x));
  // Прототип 124: состав с сервера известен (srvFolders) — шаг несёт его с правкой черновика, а не состав кэша: кэш папок бывает неполным
  const sf=cardBase?.id===n.id?cardBase.srvFolders:null,fSend=sf?[...new Set([...sf.filter(x=>!gone.includes(x)),...came])]:fNow;
  if(gone.length||came.length)out.push({node:n,folders:fSend,fromFolders:fWas,label:i18n("Папки"),
    fromT:`${fWas.length} ${i18n(plural(fWas.length,"папка|папки|папок"))}`,
    toT:[...gone.map(id=>`${i18n("убрать из")} «${folderPathName(id)}»`),...came.map(id=>`${i18n("добавить в")} «${folderPathName(id)}»`)].join("; ")});
  // Прототип 65: камеры, которые положили в папку вместе с регистратором (ipsFaApply), — строки того же черновика
  (cardDraft.kidFolders||new Map()).forEach((was,id)=>{const c=find(id)?.n;if(!c)return;const now=cardFolders(id),add=now.filter(x=>!was.includes(x)),del=was.filter(x=>!now.includes(x));
    if(add.length||del.length)out.push({node:c,folders:now,fromFolders:was,label:`${i18n("Папки камеры")} «${locName(c)}»`,fromT:`${was.length} ${i18n(plural(was.length,"папка|папки|папок"))}`,
      toT:[...del.map(x=>`${i18n("убрать из")} «${folderPathName(x)}»`),...add.map(x=>`${i18n("добавить в")} «${folderPathName(x)}»`)].join("; ")})});
  Object.entries(cardDraft.fields).forEach(([l,f])=>{const pr=CARD_FLD_PROP[l]||null,moved=pr&&"base0" in f&&JSON.stringify(n[pr]??null)!==JSON.stringify(f.base0??null),pw=l===CARD_PW_FLD;
    out.push({node:n,fld:l,prop:pr,from:f.from,to:f.to,label:i18n(l),fromT:f.from===""?"—":pw?"••••":f.from,toT:f.to===""?"—":pw?"••••":f.to,...(moved?{srvId:"f:"+l,srvT:n[pr]==null||n[pr]===""?"—":pw?"••••":String(n[pr])}:{})})});
  Object.entries(edits).forEach(([k,v])=>{const[id,f]=splitEditKey(k);if(id!==n.id)return;out.push({node:n,edit:k,prop:f,from:n[f],to:v,label:i18n(CARD_PROP[f]||f),fromT:cardFmt(f,n[f]),toT:cardFmt(f,v)})});
  // записи камер, изменённые на вкладке «Устройства» хранилища или сервера
  (cardDraft.cams||new Map()).forEach((snap,id)=>{const c=find(id)?.n;if(!c)return;const k=out.length;cardDiffNode(c,snap,n,out);
    out.slice(k).forEach(r=>{if(r.add)r.label=`«${locName(c)}»: ${r.label}`});camRecRulePlanRows(c,out,n)});
  ipsReplaceRows(n,out);
  ioChannelRows(out); // канал входа (из прототипа 98)
  mvRows(n,out);      // перенос к другой камере (A15)
  ioCascadeNotes(out,n);
  posMergeProto(out,n);
  cardFns("plan.rows").forEach(f=>f(n,out));
  camRecRulePlanRows(n,out);
  // Своя страница подсистемы, шаг 2: шаги моста — последние строки
  bridgeDraftRows(n,out);
  return out;
};
function cardDiffSet(f){return cardDiff=f}
// Вернуть объект к снимку «до»: по ключам, начинку — по id, добавленное — убрать.
function cardRestoreNode(live,snap){
  Object.keys(live).forEach(k=>{if(k!=="devices"&&!CARD_SKIP.has(k)&&!(k in snap)){delete live[k];if(IDX_KEYS.has(k))hwIdxDrop()}});
  Object.keys(snap).forEach(k=>{if(k!=="devices"&&!CARD_SKIP.has(k)){live[k]=cardClone({v:snap[k]}).v;if(IDX_KEYS.has(k))hwIdxDrop()}});
  if(live.devices){
    const sk=new Map((snap.devices||[]).map(d=>[d.id,d])),was=live.devices.length;
    live.devices=live.devices.filter(d=>sk.has(d.id));
    if(live.devices.length!==was)hwIdxDrop();
    live.devices.forEach(d=>cardRestoreNode(d,sk.get(d.id)));
  }
}
// Общее всех карточек объекта: открытые блоки, снимки параметров драйвера, места и переключателей верны только для этого
// черновика — после «Сбросить» или «Применить» уходят (черновики блоков карточки — её plan.restore)
function cardDraftForget(id){
  drvSnap.delete(id);csPlaceSnap.delete(id);csSwSnap.delete(id);
  csBlkSnap.forEach((v,k)=>{if(k.startsWith(id+":"))csBlkSnap.delete(k)});
  [...csEdit].forEach(k=>{if(k.startsWith(id+":"))csEdit.delete(k)});
}
function cardRestore(){
  if(!cardDraft)return;
  const n=find(cardDraft.id)?.n;if(n){cardRestoreNode(n,cardDraft.snap);if(cardDraft.folders)cardSetFolders(n.id,cardDraft.folders)}
  cardDraft.kidFolders?.forEach((fs,id)=>cardSetFolders(id,fs));
  cardDraft.cams?.forEach((snap,id)=>{const c=find(id)?.n;if(c)cardRestoreNode(c,snap)});
  {const x=cardDraft.ioCh,c=x&&find(x.id)?.n;if(c)c.enabled=x.was} // канал входа (из прототипа 98)
  Object.keys(edits).forEach(k=>{if(splitEditKey(k)[0]===cardDraft.id)delete edits[k]});
  // Значения в блоках камеры верны только для этого черновика: после «Сбросить» или «Применить» открытые блоки закрываются,
  // заглушки (параметры драйвера, кодек и битрейт потоков, туры) возвращаются к значениям до плана
  cardFns("plan.restore").forEach(f=>f(cardDraft.id));
  cardDraftForget(cardDraft.id);
  cardDraft=null;cardBase=null;dirtySet(false);
  treeMatchCache.clear();searchMatchCache.clear();
}
function cardReset(){cardOpFailOff(cardDraft?.id||sel);cardRestore();suiResetPage();paint();toast("Изменения сброшены")}
// Итог операции на карточке объекта (F52): шаг этого объекта не применился — строка вверху вкладки с «Повторить»
// (повтор неудачных шагов операции) и «Отчёт». Строка уходит, когда шаг повторён удачно, когда началась новая операция
// (у неё свой bq) или когда черновик сброшен («Сбросить» — cardOpFailOff)
function cardOpFailHtml(n){
  if(!n||!bq||!bq.finished||bq.failOff?.has(n.id))return"";
  const fails=bq.steps.flatMap(s=>s.ops).filter(o=>o.state==="fail"&&o.n?.id===n.id);
  const msgs=[...new Set(fails.map(o=>String(o.msg||"").trim().replace(/[.\s]+$/,"")).filter(Boolean))];
  if(!msgs.length)return"";
  // Отказ без запроса (o.refuse) повтор не исправит: «Повторить» — только если есть что повторять
  return`<div class="nt bk-warn card-op-fail" data-card-op-fail>${lu("triangle-alert")}<span class="card-op-fail-t">${bridgeT("Не применено: {текст}.",{текст:escHtml(msgs.join("; "))})}</span>${fails.some(o=>!o.refuse)&&retryOk(bq)?`<button type="button" class="btn s" ${onEv("click",["retryFailed"])}>${i18n("Повторить")}</button>`:""}<button type="button" class="btn s" ${onEv("click",["openReport"])}>${i18n("Отчёт")}</button></div>`;
}
function cardOpFailOff(id){if(id&&bq&&bq.finished)(bq.failOff||(bq.failOff=new Set())).add(id)}
// onStay — человек остался на карточке («Остаться» или закрыл окно)
function cardLeaveAsk(go,onStay){
  const n=find(cardDraft.id)?.n,d=cardDiff();
  askConfirm("Изменения не применены",`<p>${i18n("У")} «${escHtml(locName(n||{}))}» ${d.length} ${i18n(plural(d.length,"неприменённое изменение|неприменённых изменения|неприменённых изменений"))}.</p><ul class="bk-del">${d.slice(0,5).map(r=>`<li>${escHtml(r.label)}: ${escHtml(r.fromT)} → <b>${escHtml(r.toT)}</b></li>`).join("")}</ul>`,
    "",i18n("Сбросить и перейти"),()=>{cardRestore();go()},{html:true,cancelLabel:"Остаться",onCancel:onStay});
}
// Прототип 124: другие объекты с правками в черновике вкладки — ссылками в подвале
function draftOthersHtml(){
  const xs=draftsParked().filter(x=>x.id!==sel);if(!xs.length)return"";
  const all=xs.reduce((a,x)=>a+x.k,0);
  return`<span class="sub bk-foot-text" data-draft-others>${i18n("Ещё не применено")}: ${all} ${i18n(plural(all,"изменение|изменения|изменений"))} — ${xs.slice(0,3).map(x=>`<button type="button" class="lk" data-draft-go="${escHtml(x.id)}" ${onEv("click",["pick",x.id])}>«${escHtml(locName(x.n))}»</button>`).join(", ")}${xs.length>3?` ${i18n("и ещё")} ${xs.length-3}`:""}</span>
    <button type="button" class="btn s" data-draft-all ${onEv("click",["draftAllPlanOpen"])}>${i18n("Показать все правки")}</button>`;
}
// Все объекты черновика вкладки: открытый (если есть правки) и отложенные — [{id, n, rows}]
function draftAllRows(){
  const out=[];
  if(cardDraft&&find(cardDraft.id)&&!pendingDelHas(cardDraft.id)){const d=cardDiff();if(d.length)out.push({id:cardDraft.id,n:find(cardDraft.id).n,rows:d})}
  TAB_DRAFT.forEach((rec,id)=>{const f=find(id);if(!f||id===cardDraft?.id||pendingDelHas(id))return;const d=withDraft(rec,()=>cardDiff());if(d.length)out.push({id,n:f.n,rows:d})});
  return out;
}
// Общий план вкладки: правки по объектам. Строку с расхождением человек решает на карточке объекта (ссылка)
function draftAllPlanOpen(){
  const xs=draftAllRows();if(!xs.length){toast("Нечего применять");return}
  const conf=xs.reduce((a,x)=>a+x.rows.filter(r=>r.srvId).length,0),k=xs.reduce((a,x)=>a+x.rows.length,0);
  const rows=xs.map(x=>`<tr class="bk-plan-obj" data-plan-obj="${escHtml(x.id)}"><td colspan="${conf?5:4}"><button type="button" class="lk" ${onEv("click",["closeBulkModal"],["pick",x.id])}>«${escHtml(locName(x.n))}»</button> <span class="sub">${x.rows.length} ${i18n(plural(x.rows.length,"изменение|изменения|изменений"))}</span></td></tr>`+
    x.rows.map((r,i)=>`<tr${r.srvId?` class="bk-conf" data-plan-conf="${escHtml(r.srvId)}"`:""}><td class="bk-num">${i+1}</td><td>${escHtml(r.label)}</td><td class="bk-note">${escHtml(r.fromT)}</td>${conf?r.srvId?`<td><b class="bk-srv">${escHtml(r.srvT)}</b></td>`:`<td class="bk-note">${i18n("так же")}</td>`:""}<td><b>${escHtml(r.toT)}</b></td></tr>`).join("")).join("");
  openBulkModal(`${i18n("Все правки вкладки")}: ${xs.length} ${i18n(plural(xs.length,"объект|объекта|объектов"))}, ${k} ${i18n(plural(k,"изменение|изменения|изменений"))}`,
    `${conf?`<div class="nt bk-warn" data-plan-conf-note>${lu("triangle-alert")} ${i18n("Строки с отметкой изменили не в этой вкладке. Консоль их не отправит. Чтобы выбрать «Оставить моё» или «Взять с сервера», открыть объект.")}</div>`:""}
     <table class="bk-table"><thead><tr><th>#</th><th>${i18n("Параметр")}</th><th>${i18n(conf?"Было при правке":"Было")}</th>${conf?`<th>${i18n("Сейчас на сервере")}</th>`:""}<th>${i18n("Станет")}</th></tr></thead><tbody>${rows}</tbody></table>
     <p class="sub" style="margin:10px 0 0" data-plan-all-note>${i18n("Консоль применит правки объектов по очереди, у каждого объекта — своя операция и свой отчёт. Если операция объекта не прошла, консоль остановится на нём.")}</p>`,
    `<button type="button" class="btn" ${onEv("click",["closeBulkModal"])}>${i18n("Назад")}</button><button type="button" class="btn pri" data-plan-apply-all ${onEv("click",["closeBulkModal"],["draftApplyAll"])}>${i18n("Применить всё")} (${xs.length})</button>`,"bbox-wide");
}
// Шаг 6: черновик вкладки переживает перезагрузку. При уходе со страницы (pagehide) он ложится в sessionStorage — только
// значения: база правки, «станет», поля карточки, папки, свойства базовой формы (xprops) и перенос к камере. Пароль и имя
// пользователя не сохраняются — ни поля карточки (по свойству, куда их пишет поле), ни свойства схемы с writeOnly. После
// загрузки консоль читает объекты, возвращает правки и сверяет базу с сервером (расхождение — в плане). Что не сохраняется
// (потоки, новые объекты, начинка, страница подсистемы, пароли), уведомление называет числом
const DRAFT_KEY="consolem.draft.v1",DRAFT_SECRET=new Set(["pass","user","Пароль","Имя пользователя"]);
// Секрет — по свойству, а не по подписи поля: «Пароль сетевой папки» пишет pass
function draftSecret(n,r){
  if(r.fld)return DRAFT_SECRET.has(r.fld)||DRAFT_SECRET.has(CARD_FLD_PROP[r.fld]);
  const f=r.schemaProp||r.prop||r.key;if(DRAFT_SECRET.has(f))return true;
  if(!r.schemaProp)return false;
  const p=(r.key==="xprops"&&drvOn(n)?drvEveryProps(n).get(f):null)||schemaOf(n)?.properties?.[f];
  return!!(p?.writeOnly||p?.format==="password");
}
function draftSave(){
  try{
    const objs={};let lost=0;
    draftAllRows().forEach(x=>{
      const rec=x.id===cardDraft?.id?{base:cardBase,draft:cardDraft}:TAB_DRAFT.get(x.id);if(!rec)return;
      const o={keys:{},props:{},xprops:{},fields:{},edits:{},fAdd:[],fDel:[]};let any=false;
      x.rows.forEach(r=>{
        const plain=r.node===x.n&&!r.add&&!r.volAdd&&!r.streamAdd&&!r.streamDel&&!r.streamSet&&!r.bridge&&!r.stub&&!r.recRule;
        if(draftSecret(r.node||x.n,r)){lost++;return}
        // Свойство базовой формы ручного экрана — черновик n.xprops, а не n.props; перенос к камере — n._moveTo, а не n.parent
        if(plain&&r.schemaProp&&r.key==="xprops")o.xprops[r.schemaProp]={base:r.from,to:r.to};
        else if(plain&&r.schemaProp)o.props[r.schemaProp]={base:r.from,to:r.to};
        else if(plain&&r.moveTo)o.move={base:r.from,to:r.moveTo};
        else if(plain&&r.key&&!["props","xprops","streams","vols","devices","parent"].includes(r.key))o.keys[r.key]={base:r.from,to:r.to};
        else if(r.fld&&rec.draft.fields?.[r.fld])o.fields[r.fld]=rec.draft.fields[r.fld];
        else if(r.edit)o.edits[r.edit]=r.to;
        else if(r.folders&&r.node===x.n){o.fAdd=r.folders.filter(f=>!r.fromFolders.includes(f));o.fDel=r.fromFolders.filter(f=>!r.folders.includes(f))}
        else{lost++;return}
        any=true;
      });
      if(any)objs[x.id]=o;
    });
    if(Object.keys(objs).length||lost)sessionStorage.setItem(DRAFT_KEY,JSON.stringify({savedAt:Date.now(),objs,lost}));
    else sessionStorage.removeItem(DRAFT_KEY);
  }catch(e){console.warn("draftSave",e)}
}
async function draftRestore(){
  // Учебный режим делит sessionStorage с рабочей вкладкой: рабочий черновик в показ не берём и не стираем
  if(window.Tour?.demo)return;
  let saved=null;try{saved=JSON.parse(sessionStorage.getItem(DRAFT_KEY)||"null")}catch(e){}
  if(!saved)return;
  sessionStorage.removeItem(DRAFT_KEY);
  const ids=Object.keys(saved.objs||{});let back=0,lost=saved.lost||0,gone=0;
  // Камеры переноса тоже: без них в кэше перенос не вернуть
  if(ids.length){await hwEnsure([...ids,...ids.map(id=>saved.objs[id].move?.to).filter(Boolean)]).catch(()=>{});await Promise.all(ids.map(id=>hwFull(id).catch(()=>null)))}
  const J=JSON.stringify,put=(o,k,v)=>{if(v===undefined)delete o[k];else o[k]=cardClone({v}).v};
  ids.forEach(id=>{
    const n=find(id)?.n,o=saved.objs[id];if(!n){gone++;return}
    const rec=draftFor(n),own=rec.base,b=own.snap;
    Object.entries(o.keys).forEach(([k,x])=>{const v=n[k];put(b,k,x.base);if(J(v)!==J(x.base))draftSrvSet(own,k,x.base,v);put(n,k,x.to)});
    Object.entries(o.props).forEach(([f,x])=>{const v=n.props?.[f];put(b.props||(b.props={}),f,x.base);if(J(v)!==J(x.base))draftSrvSet(own,"props."+f,x.base,v);put(n.props||(n.props={}),f,x.to)});
    // Свойства базовой формы: значение на сервере ушло от базы — правка не возвращается (у xprops нет строки с расхождением)
    Object.entries(o.xprops||{}).forEach(([f,x])=>{if(J(xpropsServer(n)[f])!==J(x.base)){lost++;return}put(n.xprops||(n.xprops={}),f,x.to)});
    // Перенос к камере: объект уже у другой камеры или камеры нет — правка не возвращается
    if(o.move){const p=find(id)?.p?.id;if(p!==o.move.base||!find(o.move.to))lost++;else if(o.move.to!==p)n._moveTo=o.move.to}
    Object.assign(rec.draft.fields,o.fields);
    Object.entries(o.edits||{}).forEach(([k,v])=>{edits[k]=v});
    if(o.fAdd.length||o.fDel.length){const fs=cardFolders(id);cardSetFolders(id,[...new Set([...fs.filter(x=>!o.fDel.includes(x)),...o.fAdd])])}
    back++;
  });
  treeMatchCache.clear();searchMatchCache.clear();paint();
  // Объект удалён на сервере, пока вкладка перезагружалась, — его правки не возвращаются, и это отдельная причина
  if(back||lost||gone)toast(`${i18n("Консоль вернула черновик вкладки")}: ${back} ${i18n(plural(back,"объект|объекта|объектов"))}${gone?`. ${i18n("Удалены на сервере, правки не вернулись")}: ${gone} ${i18n(plural(gone,"объект|объекта|объектов"))}`:""}${lost?`. ${i18n("Не вернула правок")}: ${lost} (${i18n("потоки, новые объекты, пароли, своя страница подсистемы")})`:""}`);
}
onListen(import.meta.url,window,"pagehide",()=>{if(!window.Tour?.demo)draftSave()});
// «Применить всё»: объекты по очереди тем же путём, что и карточка (cardApplyBlock — проверки плана, cardApplyCheck — сверка
// и строки с расхождением в черновике). Вопрос по объекту останавливает обход: ответ относится к этому объекту.
// Заглушка прототипа: в продукте — одна операция на все объекты (POST /operations с шагами разных uid)
let draftAllBusy=false;
async function draftApplyAll(){
  if(draftAllBusy)return;
  if(bq&&!bq.finished){toast("Групповая операция ещё не закончена. Подождать её конца");return}
  const ids=draftAllRows().map(x=>x.id);if(!ids.length)return;
  draftAllBusy=true;let done=0,left=0,stop=null,asked=null,why="";
  const wait=q=>new Promise(r=>{const t=setInterval(()=>{if(!q||q.finished){clearInterval(t);r()}},100)});
  try{
    for(const id of ids){
      if(!find(id))continue;
      if(app!=="hw")goApp("hw");
      pick(id,{force:true});paint();
      if(cardDraft?.id!==id){left++;continue}
      // Те же проверки, что у «Показать план»: объект с отказом остаётся в черновике, причина — в итоге
      const no=await cardApplyBlock();
      if(no){left++;if(!why)why=`«${locName(find(id)?.n||{})}»: ${no}`;continue}
      const was=bq;
      await cardApplyCheck();
      // Вопрос (меньший объём тома): ответ относится к этому объекту — консоль ждёт его здесь, а не идёт дальше
      if(document.getElementById("confirm")?.classList.contains("open")){asked=id;break}
      const ran=!!bq&&bq!==was;
      if(ran){await wait(bq);if(bq.fail){stop=id;break}}
      const rest=cardDraft?.id===id&&cardDiff().length>0;
      if(ran||!rest)done++;
      if(rest)left++;
    }
  }finally{draftAllBusy=false}
  if(stop){toast(`${i18n("Операция не прошла")}: «${locName(find(stop)?.n||{})}». ${i18n("Консоль остановилась, остальные правки остались в черновике.")}`);return}
  if(asked){toast(`${i18n("Нужен ответ на вопрос")}: «${locName(find(asked)?.n||{})}». ${i18n("Консоль остановилась, остальные правки остались в черновике.")}${done?` ${i18n("Применено у объектов")}: ${done}.`:""}`);return}
  toast(`${i18n("Применено у объектов")}: ${done}${left?`. ${i18n("Остались в черновике")}: ${left}`:""}${why?`. ${why}`:""}`);
}
function cardFootHtml(){
  {const x=dwFootHtml();if(x)return x}
  const d=cardDraft&&cardDraft.id===sel?cardDiff():[],oth=app==="hw"?draftOthersHtml():"";
  if(!d.length&&oth)return`<div class="main-actions bk-foot card-foot" id="cardFoot">${oth}</div>`;
  if(!d.length||(suiFrame?.readOnly&&suiFrame.uid===sel)||pendingDelHas(sel))return`<div id="cardFoot" hidden></div>`;
  const sb=suiFootBlock(),k=cardSteps(d,find(sel)?.n).length;
  return`<div class="main-actions bk-foot card-foot" id="cardFoot"><span class="sub bk-foot-text">${i18n("Не применено")}: <b>${k}</b> ${i18n(plural(k,"изменение|изменения|изменений"))} — ${escHtml(d.slice(0,2).map(r=>r.label).join(", "))}${d.length>2?"…":""}</span>${oth}<span class="tfoot-gap"></span>
    <button type="button" class="btn s" ${onEv("click",["cardReset"])}>${i18n("Сбросить")}</button>
    <button type="button" class="btn s pri" ${(bq&&!bq.finished)||busyIds().has(sel)?`data-loading aria-busy="true" aria-disabled="true" data-tip="${i18n(busyIds().has(sel)?"Консоль выполняет групповую операцию над объектом":"Консоль выполняет групповую операцию. План можно применить после конца операции")}"`:sb?`disabled data-tip="${escHtml(sb)}"`:""} ${onEv("click",["cardPlan"])}>${i18n("Показать план")} (${d.length})</button></div>`;
}
function cardFootRefresh(){
  const el=document.getElementById("cardFoot");if(el)el.outerHTML=cardFootHtml();
  periphTestRefresh();   // «Тест» динамика неактивен, пока есть неприменённые правки (прототип 127)
  decorateTreeSel();
}
// Проверки плана карточки — общие для «Показать план» (cardPlan) и «Применить всё» (cardApplyBlock): правка, которую
// карточка не пускает в план, не уходит и из общего плана. "" — можно дальше; иначе причина (тост уже показан)
function cardPlanBlock(){
  const id=cardDraft.id,why=t=>{toast(t);return i18n(t)};
  {const sb=suiFootBlock();if(sb)return why(sb)}
  if(!cardDiff().length)return why("Нечего применять");
  if(bq&&!bq.finished)return why("Групповая операция ещё не закончена. Подождать её конца");
  if(busyRefuse(id))return i18n("Консоль выполняет групповую операцию над объектом. Подождать её конца");
  const n=find(id).n;
  {const wb=cardFn(n,"plan.block")?.(n)||ipsReplaceBlock(n)||camAddrBlock(n);if(wb)return why(wb)}
  {const eb=cardEditBlock();if(eb)return why(eb)}
  return"";
}
// Правки, которые сервер сначала проверяет (POST /units/validate): объект по схеме вида — все, ручной экран — свойства
// базовой формы (из прототипа 77). Пусто — проверки нет
function cardPlanValidateRows(n,d){
  if(!can("validateUnits"))return[];
  return isSchemaNode(n)?d:d.filter(r=>r.key==="xprops"&&r.node===n);
}
function cardPlan(flushed){
  if(cardDraft&&delRefuse(cardDraft.id))return;
  // Своя страница подсистемы: сначала страница отдаёт неотправленный ввод, ошибка ввода на странице закрывает план
  if(flushed!==true&&cardDraft&&suiFrame?.uid===cardDraft.id&&suiFrame.ready&&!suiFrame.readOnly){suiFlush().then(()=>cardPlan(true));return}
  if(!cardDraft){toast("Нечего применять");return}
  if(cardPlanBlock())return;
  // Сервер сначала проверяет правку, план открывается без ошибок
  const n=find(cardDraft.id).n,xd=cardPlanValidateRows(n,cardDiff());
  if(xd.length){schemaValidate(n,xd).then(ok=>{if(ok&&cardDraft&&cardDraft.id===n.id)cardPlanOpen()});return}
  cardPlanOpen();
}
// «Применить всё»: те же проверки, что у cardPlan, с ожиданием страницы подсистемы и проверки сервера
async function cardApplyBlock(){
  if(!cardDraft)return i18n("Нечего применять");
  const id=cardDraft.id,gone=()=>cardDraft?.id!==id;
  if(delRefuse(id))return i18n("Консоль удалит объект после отсчёта. Чтобы отменить, нажать «Отменить» в уведомлении");
  if(suiFrame?.uid===id&&suiFrame.ready&&!suiFrame.readOnly){await suiFlush();if(gone())return i18n("Нечего применять")}
  const no=cardPlanBlock();if(no)return no;
  const n=find(id).n,xd=cardPlanValidateRows(n,cardDiff());
  if(xd.length&&!await schemaValidate(n,xd))return i18n("Сервер не примет правку");
  return gone()?i18n("Нечего применять"):"";
}
// Прототип 124: строка, поле которой изменили не в этой вкладке (r.srvId), показывает три значения и выбор. Без выбора
// «Применить» её не отправит: правка останется в черновике (cardApplyHeld)
function cardPlanOpen(){
  const d=cardDiff();if(!d.length)return;
  const n=find(cardDraft.id).n,s=srv(n.id),off=s&&hasNoSignal(s),conf=d.filter(r=>r.srvId),k=cardSteps(d,n).length,kGo=conf.length?cardSteps(d.filter(r=>!r.srvId),n).length:k;
  // Номер — только у шага операции. Правило, которое создаст сервер, — строка под шагами, без номера
  let i=0;
  const sc=r=>!conf.length?"":r.srvId?`<td><b class="bk-srv">${escHtml(r.srvT)}</b></td>`:`<td class="bk-note">${i18n("так же")}</td>`;
  const act=r=>!conf.length?"":r.srvId?`<td class="bk-conf-act"><button type="button" class="btn s" data-srv-keep="${escHtml(r.srvId)}" ${onEv("click",["cardSrvKeep",r.srvId])}>${i18n("Оставить моё")}</button><button type="button" class="btn s" data-srv-take="${escHtml(r.srvId)}" ${onEv("click",["cardSrvTake",r.srvId])}>${i18n("Взять с сервера")}</button></td>`:"<td></td>";
  const rows=d.map(r=>r.recRule&&!recRuleOwn(r,d,n)?`<tr class="bk-plan-sub" data-plan-rule-row><td class="bk-num"></td><td>${escHtml(r.label)}</td><td class="bk-note">${escHtml(r.fromT)}</td>${sc(r)}<td class="bk-note">${escHtml(r.toT)}</td>${act(r)}</tr>`
    :`<tr${r.srvId?` class="bk-conf" data-plan-conf="${escHtml(r.srvId)}"`:""}><td class="bk-num">${++i}</td><td>${escHtml(r.label)}${r.note?`<div class="sub" data-plan-cascade>${escHtml(i18n(r.note))}</div>`:""}</td><td class="bk-note">${escHtml(r.fromT)}</td>${sc(r)}<td><b>${escHtml(r.toT)}</b></td>${act(r)}</tr>`).join("");
  openBulkModal(`${i18n("План")}: «${escHtml(locName(n))}», ${k} ${i18n(plural(k,"изменение|изменения|изменений"))}`,
    `${conf.length?`<div class="nt bk-warn" data-plan-conf-note>${lu("triangle-alert")} ${i18n("Пока шла правка, параметры с отметкой изменили не в этой вкладке. Для каждой такой строки выбрать «Оставить моё» или «Взять с сервера». Без выбора консоль не отправит строку, и правка останется в черновике.")}</div>`:""}
     <table class="bk-table"><thead><tr><th>#</th><th>${i18n("Параметр")}</th><th>${i18n(conf.length?"Было при правке":"Было")}</th>${conf.length?`<th>${i18n("Сейчас на сервере")}</th>`:""}<th>${i18n("Станет")}</th>${conf.length?"<th></th>":""}</tr></thead><tbody>${rows}</tbody></table>
     ${off?`<div class="nt bk-warn">${lu("triangle-alert")} ${i18n("сервер")} «${escHtml(locName(s))}» ${i18n("без связи. Консоль не применит изменения, в отчёте у них будет статус «не применено»")}</div>`:""}
     <p class="sub" style="margin:10px 0 0">${i18n(d.some(r=>!r.stub&&!cardCallOf(r)&&!ipsReplaceOf(r))?"Как изменение выборки: консоль отправляет изменения на сервер одной операцией. Итог будет в отчёте. После применения можно нажать «Отменить».":"Итог будет в отчёте. «Отменить» после применения нет: на сервере нет операции, которую можно отменить.")}</p>
     ${handCam(n)&&d.some(r=>["arch","rec","archx","recDets","recordScheduleId"].includes(r.key))?camRecGaps(n).map(g=>`<div class="nt bk-warn" data-plan-rec-gap="${g.k}">${lu("triangle-alert")} ${escHtml(g.text)}</div>`).join(""):""}
     ${[...(cardDraft.cams?.keys()||[])].filter(id=>d.some(r=>r.node?.id===id)).map(id=>find(id)?.n).filter(Boolean).flatMap(c=>camRecGaps(c).map(g=>`<div class="nt bk-warn" data-plan-rec-gap="${g.k}">${lu("triangle-alert")} «${escHtml(locName(c))}»: ${escHtml(g.text)}</div>`)).join("")}
     ${d.some(ipsReplaceOf)?`<p class="sub" data-plan-replace>${i18n("Замену устройства «Отменить» после применения не вернёт: прежний адрес, порт и модель нужно задать заново.")}</p>`:""}
     ${d.some(r=>r.recRule)?`<p class="sub" data-plan-rule>${autoRulesOn()?i18n("Правило записи по движению сервер создаст сам после правки камеры. «Отменить» после применения удалит и правило."):[d.some(r=>r.recRule&&recRuleOwn(r,d,n))?i18n("Правило записи по движению консоль создаст шагом операции. Если изменение камеры не применится, консоль удалит правило. «Отменить» после применения удалит и правило."):"",d.some(r=>r.recRule&&!recRuleOwn(r,d,n))?i18n("Правило записи по движению консоль создаст после операции, если все изменения применятся. «Отменить» после применения это правило не удалит."):""].filter(Boolean).join(" ")}</p>`:""}
     ${cardFns("plan.note").map(f=>f(n,d)).join("")}
     ${d.some(r=>r.stub==="act")?`<p class="sub" data-plan-act>${i18n("Первая строка только называет действие. Консоль отправит на сервер строки ниже.")}</p>`:""}
     ${d.some(r=>r.stub&&r.stub!=="act")?`<p class="sub" data-plan-stub>${i18n("Заглушка: консоль пока не отправляет на сервер кодек и битрейт потоков, туры и Tag&Track Pro. «Применить» оставит их как есть.")}</p>`:""}`,
    `<button type="button" class="btn" ${onEv("click",["closeBulkModal"])}>${i18n("Назад")}</button><button type="button" class="btn pri" data-plan-apply${kGo?"":` disabled data-tip="${escHtml(i18n("Сначала выбрать для строк с отметкой: «Оставить моё» или «Взять с сервера»"))}"`} ${onEv("click",["closeBulkModal"],["cardApplyCheck"])}>${i18n("Применить")} (${kGo})</button>`,"bbox-wide");
}
// «Оставить моё»: база правки становится значением с сервера — строка плана «сейчас на сервере → станет», без отметки
function cardSrvKeep(id){
  if(!cardBase||!cardDraft)return;
  const t=id[0],k=id.slice(2),base=cardBase.snap,n=find(cardBase.id)?.n,m=cardBase.srv||{};
  const put=(o,key,x)=>{if(x===undefined)delete o[key];else o[key]=cardClone({v:x}).v};
  if(t==="k"&&m[k]){put(base,k,m[k].v);delete m[k]}
  else if(t==="p"&&m["props."+k]){put(base.props||(base.props={}),k,m["props."+k].v);delete m["props."+k]}
  else if(t==="f"&&cardDraft.fields[k]&&n){const f=cardDraft.fields[k],pr=CARD_FLD_PROP[k];f.from=n[pr]==null?"":String(n[pr]);f.base0=n[pr]}
  cardPlanReopen();
}
// «Взять с сервера»: правка уходит из черновика, на экране — значение с сервера
function cardSrvTake(id){
  if(!cardBase||!cardDraft)return;
  const t=id[0],k=id.slice(2),base=cardBase.snap,n=find(cardBase.id)?.n,m=cardBase.srv||{};if(!n)return;
  const put=(o,key,x)=>{if(x===undefined)delete o[key];else o[key]=cardClone({v:x}).v};
  if(t==="k"&&m[k]){put(n,k,m[k].v);put(base,k,m[k].v);delete m[k];if(IDX_KEYS.has(k))hwIdxDrop()}
  else if(t==="p"&&m["props."+k]){const v=m["props."+k].v;put(n.props||(n.props={}),k,v);put(base.props||(base.props={}),k,v);delete m["props."+k]}
  else if(t==="f")delete cardDraft.fields[k];
  treeMatchCache.clear();searchMatchCache.clear();
  cardPlanReopen();
}
function cardPlanReopen(){closeBulkModal();paint();if(cardDiff().length)cardPlanOpen()}
// «Применить» сверяет базу с сервером (вариант A, без правки контракта): консоль перечитывает объект, значения с сервера
// правленых полей ложатся в cardBase.srv. Строки с расхождением не идут (cardApplyHeld)
async function cardApplyCheck(){
  if(!cardDraft)return;
  const id=cardDraft.id;
  if(can("getUnit"))try{const u=await API.get(`/units/${id}`);hwApplyUnit(u);hwVer.set(u.uid,u.version)}catch(e){}
  if(!cardDraft||cardDraft.id!==id)return;
  cardApplyHeld();
}
// Строки с расхождением на время cardApply уходят из черновика, потом возвращаются в него — с прежней базой и значением с сервера
function cardApplyHeld(ok){
  if(!cardDraft)return;
  const n=find(cardDraft.id)?.n;if(!n)return;
  const held=cardDiff().filter(r=>r.srvId);
  if(!held.length){cardApply(ok);return}
  const base=cardBase.snap,m=cardBase.srv||{},id=n.id;
  const put=(o,key,x)=>{if(x===undefined)delete o[key];else o[key]=cardClone({v:x}).v};
  const keep=held.map(r=>{
    const t=r.srvId[0],k=r.srvId.slice(2);
    if(t==="k"){const x={t,k,to:n[k],srv:m[k]};put(n,k,base[k]);delete m[k];return x}
    if(t==="p"){const x={t,k,to:n.props?.[k],srv:m["props."+k]};put(n.props||(n.props={}),k,base.props?.[k]);delete m["props."+k];return x}
    const x={t,k,f:cardDraft.fields[k]};delete cardDraft.fields[k];return x;
  });
  const sent=cardDiff().length>0;
  if(sent)cardApply(ok);
  if(!cardDraft){if(app!=="hw"||sel!==id)return;cardEnsureBase(n);setD(true)}
  if(!cardDraft)return;
  const m2=cardBase.srv||(cardBase.srv={});
  keep.forEach(x=>{
    if(x.t==="k"){put(n,x.k,x.to);if(x.srv)m2[x.k]=x.srv}
    else if(x.t==="p"){put(n.props||(n.props={}),x.k,x.to);if(x.srv)m2["props."+x.k]=x.srv}
    else cardDraft.fields[x.k]=x.f;
  });
  treeMatchCache.clear();searchMatchCache.clear();
  toast(`${i18n("Консоль не отправила")} ${keep.length} ${i18n(plural(keep.length,"правку|правки|правок"))}: ${i18n("эти поля изменили не в этой вкладке. Правки остались в черновике, план покажет оба значения.")}`);
  paint();
}
// Ошибка поля карточки (fldEdit: имя домена — пустое, занятое, длиннее предела вида) закрывает план и «Применить»:
// у предела длины нет отказа сервера, консоль — единственная проверка
function cardEditBlock(){
  if(!cardDraft)return"";
  // Размер тома в карточке — не меньше 1 ГБ и не больше свободного места диска (пробел F92)
  {const n=find(cardDraft.id)?.n,a=n?.type==="vol"&&archById(n.archId),p=a&&(volSizeProblem(a,n,a.server)||(archAddr(a)==="nas"&&nasPathProblem(n.disk,a.id,nasKey(n.disk)!==nasKey(volSavedDisk(n)))));if(p)return p}
  return Object.keys(edits).map(k=>{const[id,f]=splitEditKey(k);return id===cardDraft.id?editError(id,f,edits[k]):""}).find(Boolean)||"";
}
// Свободное место дисков (freeBytes) считает сервер. Операция, которая добавила том или изменила его
// объём, меняет место: после неё консоль перечитывает сервер этих дисков
const VOL_SRV_DIRTY=new Set();
function volSrvMark(n,d){
  if(n.type==="archive"&&n.server&&d.some(r=>r.volAdd))VOL_SRV_DIRTY.add(n.server);
  if(n.type==="vol"&&d.some(r=>r.key==="size")){const s=archById(n.archId)?.server;if(s)VOL_SRV_DIRTY.add(s)}
}
function volSrvRefresh(){
  const ids=[...VOL_SRV_DIRTY];VOL_SRV_DIRTY.clear();
  ids.forEach(id=>API.get(`/units/${id}`).then(u=>{hwApplyUnit(u);if(app==="hw")gear()}).catch(()=>{}));
}
// «Применить» без операций: все строки плана — один PATCH с If-Match, поэтому итог у строк общий. Отмены после него нет:
// откат — это операция
function cardPatchOne(n,rows,items){
  const body={};
  items.forEach(x=>{
    if(x.folders)body.folders=x.folders;
    if(x.patch?.name!==undefined)body.name=x.patch.name;
    if(x.patch?.properties)body.properties=Object.assign(body.properties||{},x.patch.properties);
  });
  cardFns("plan.commit").forEach(f=>f(n.id));cardRestore();
  let sent=null;
  const send=()=>sent||(sent=API.patch(`/units/${encodeURIComponent(n.id)}`,body,hwVer.get(n.id)).then(u=>{hwApplyUnit(u);hwVer.set(u.uid,u.version)}));
  const ops=rows.map(r=>({...mkOp(n,`${r.label}: ${r.toT}`,r.folders?"folder":"param"),state:"wait",msg:"",done:false,call:send}));
  apiQueue([{label:`«${locName(n)}»: ${rows.length} ${plural(rows.length,"изменение|изменения|изменений")}`,ops}],`«${locName(n)}»`,{undo:false},null,[]);
  paint();
}
function cardApply(ok){
  const all=cardDiff();if(!all.length)return;
  {const eb=cardEditBlock();if(eb){toast(eb);return}}
  // Правило записи по движению создаёт сам сервер: операция идёт с флагом autoRules=true (контракт 0.50.0), правило сервер
  // называет в итоге шага правки камеры. Строка правила без своего шага — не шаг. Строка со своим шагом (recRuleOwn) — правка
  // recordMode камеры тем же значением. «Отменить» удаляет правило
  // Без autoRules (контракт 0.57.0) строка правила камеры на сервере — шаг createRule (с ruleSteps), остальные правила консоль
  // создаёт после операции (recAfter)
  const n0=find(cardDraft.id)?.n,d=all.filter(r=>!r.recRule),recRules=all.filter(r=>recRuleOwn(r,all,n0));
  const recAfter=autoRulesOn()?[]:all.filter(r=>r.recRule&&!recRuleOwn(r,all,n0)),afterOk=recAfter.length?()=>camRecRulesAfter(recAfter):null;
  if(bq&&!bq.finished){toast("Групповая операция ещё не закончена. Подождать её конца");return}
  if(busyRefuse(cardDraft.id))return;
  const n=find(cardDraft.id).n;
  // Только строки правила без своего шага (система без autoRules и ruleSteps): операции нет, правило — запрос POST /rules
  if(!d.length&&!recRules.length&&recAfter.length){cardRestore();camRecRulesAfter(recAfter);paint();return}
  // Не шаги операции: заглушки (остаются как есть) и отдельные запросы — «Сервер записи» и потоки (camCallRun)
  const isLoc=r=>!!r.stub||cardCallOf(r)||ipsReplaceOf(r),api=d.filter(r=>!isLoc(r)),loc=d.filter(isLoc);
  const items=cardApiItems(n,api);
  // Шаг, у которого схема вида выбросила все поля (opItem, kindHasProp), на сервер не идёт: строка плана — отказ.
  // Если строки и шаги не идут один к одному, отказ — всему «Применить», черновик остаётся
  const emptyAt=(items||[]).map((x,i)=>x.set&&Object.keys(x.set).length&&!Object.keys(opItem(x).patch||{}).length?i:-1).filter(i=>i>=0);
  if(emptyAt.length&&items.length!==api.filter(r=>r.bridge||planMergeLead(r,api.filter(x=>!x.bridge))===r).length){toast(i18n("Сервер не меняет это поле у этого объекта.")+" "+i18n("Сбросить эту правку."));return}
  // Шаги моста (своя страница подсистемы, шаг 2): их версии — с момента вызова, правка страницы — на случай отказа операции
  const bsteps=(cardDraft.bridge||[]).slice(),bv=bridgeVersions(),bRedo=bsteps.length&&suiFrame?.uid===n.id?suiDraftOf(n):{};
  if(bsteps.length&&!items){toast("Консоль не может отправить эту правку и шаги страницы одной операцией.");return}
  // Шаг правила — только шаг операции: без операции его некуда положить
  if(recRules.length&&!items){toast(i18n("Консоль не может отправить правило записи вместе с этими правками. Сбросить черновик и выбрать запись по движению снова."));return}
  // Меньший объём тома или карты камеры стирает старое: без второго слова сервер откажет
  const less=(items||[]).filter(x=>x.set?.sizeBytes!=null&&(volById(x.targetId)||find(x.targetId)?.n)?.bytes>x.set.sizeBytes);
  if(less.length&&!ok){
    askConfirm(less.every(x=>volById(x.targetId))?"Уменьшить том":"Уменьшить карту",`${i18n("Новый объём меньше прежнего")}: ${less.map(x=>escHtml(bytesText(x.set.sizeBytes))).join(", ")}.`,i18n("Сервер сотрёт старые записи, которые не помещаются в новый объём."),"Уменьшить",()=>{if(cardDraft?.id===n.id)cardApplyHeld(true)},{rawMsg:true});
    return;
  }
  less.forEach(x=>{x.set.confirmShrinkBytes=x.set.sizeBytes});
  // Система без POST /operations: карточка по схеме сохраняется одной правкой PATCH /units/{uid} (запрос w2c 083741Z, п. 2)
  if(items&&!can("createOperation")&&can("patchUnit")&&isSchemaNode(n)&&!loc.length&&!bsteps.length&&!recRules.length&&!emptyAt.length&&items.every(x=>x.uid===n.id&&(x.patch||x.folders))){cardPatchOne(n,api,items);return}
  if(items)volSrvMark(n,d);
  const ruleItems=recRules.map(r=>autoRulesOn()?{targetId:r.node.id,set:keyToApi(r.node,"rec",r.node.rec)}:{uid:r.node.id,createRule:camRecRuleBody([r.node.id],r.recRule)});
  // Новый том создаёт только операция: без неё он остался бы в странице и не попал на сервер
  if(!items&&d.some(r=>r.volAdd)){toast(i18n("Консоль не может отправить новый том вместе с этими правками. Сбросить черновик и добавить том снова."));return}
  // Остальное: объект с сервера (или новый объект под ним) правит только операция: без шагов правка осталась бы в браузере,
  // а очередь написала бы «выполнено». Проверки выше дают точную подсказку; черновик остаётся
  const fromApi=x=>!!x&&(hwVer.has(x.id)||isApiTarget(x)||!!x._new&&hwVer.has(find(x.id)?.p?.id));
  if(!items&&api.length&&(fromApi(n)||api.some(r=>fromApi(r.node)))){toast(i18n("Консоль не может отправить эту правку на сервер."));return}
  // Том с записями подключён — список найденных томов уже другой
  if(items&&d.some(r=>r.volAdd?.rec))FOUND_VOLS.clear();
  if(items){
    // Своя страница подсистемы: «Применить» идёт с этой минуты. Иначе перерисовка между cardRestore и очередью
    // (startQueue → gear) увидела бы пустой черновик и отправила странице revert
    const suiF=suiFrame?.uid===n.id?suiFrame:null;
    if(suiF)suiF.applying="run";
    cardFns("plan.commit").forEach(f=>f(n.id));cardRestore();
    const label=r=>r.add||r.streamAdd||r.streamDel||r.recRule?r.label:`${r.label}: ${r.toT}`;
    // Заглушки и отдельные запросы — шаги с o.call: очередь выполняет их до операции (apiQueue). Заглушка — сразу «выполнено»
    const mk=r=>({...mkOp(r.node||n,label(r),r.folders?"folder":"param"),state:"wait",msg:"",done:false,tempId:r.add?.id,
      call:r.stub?()=>Promise.resolve():ipsReplaceOf(r)?()=>ipsReplaceRun(n,r):isLoc(r)?()=>cardCallRun(n,r):undefined});
    const apiOps=api.map(mk),locOps=loc.map(mk),ruleOps=recRules.map(mk),own=api.filter(r=>!r.bridge),k=d.length+recRules.length,step={label:`«${locName(n)}»: ${k} ${plural(k,"изменение|изменения|изменений")}`,ops:[...locOps,...apiOps,...ruleOps]};
    // Строки одного шага (planMergeLead): ход шага — у ведущей строки, остальные идут за ней (op.also)
    const leadOps=apiOps.filter((o,i)=>{
      const r=api[i];if(r.bridge)return true;
      const l=planMergeLead(r,own);if(l===r)return true;
      const lo=apiOps[api.indexOf(l)];(lo.also||(lo.also=[])).push(o);return false;
    });
    // Шаги правил — перед шагами моста (те последние, bridgeAt): строка плана — шаг операции
    // Пустые шаги (emptyAt) — не в операцию: их строки сразу отказ (apiQueue, o.refuse)
    const refused=emptyAt.slice().reverse().map(i=>{items.splice(i,1);return leadOps.splice(i,1)[0]}).filter(Boolean);
    refused.forEach(o=>{o.refuse=i18n("Сервер не меняет это поле у этого объекта.")});
    items.splice(items.length-bsteps.length,0,...ruleItems);
    leadOps.splice(Math.max(0,leadOps.length-bsteps.length),0,...ruleOps);
    const streams=loc.some(r=>r.streamSet||r.streamAdd||r.streamDel),targets=[...new Set(items.slice(0,items.length-bsteps.length).map(opTarget))];
    // Правка основного потока меняет версию камеры: после потоков камера перечитывается, версии для операции — свежие
    const afterCalls=streams?()=>hwStreamsRead(n.id).then(()=>API.get(`/units/${n.id}`)).then(u=>{hwApplyUnit(u);hwVer.set(u.uid,u.version)}):null;
    // Только заглушки и отдельные запросы: операции на сервере нет, «Отменить» после применения тоже
    // Отмена подключённого тома с записями удалила бы том, а настоящий сервер — и его файлы: такой план «Отменить» не даёт
    // Шаги режима записи камер (recordMode, extraArchives): правило удаляется, только если не прошёл такой шаг его камеры
    const recKey=o=>!!o&&("recordMode" in o||"extraArchives" in o);
    const recIdx=items.map((x,i)=>recKey(x.set)||recKey(x.patch?.properties)?i:-1).filter(i=>i>=0);
    const afterBad=ruleItems.some(x=>x.createRule)?q=>camRecRulesDrop(q,recIdx):null;
    apiQueue([step],`«${locName(n)}»`,{undo:!!items.length&&!d.some(r=>r.volAdd?.attach),afterCalls,afterOk,afterBad},
      items.length?bump=>API.post("/operations",{idempotencyKey:opKey(),items:opItems(items),expectedVersions:{...Object.fromEntries(targets.map(x=>[x,hwVer.get(x)])),...bv,...bump}}):null,leadOps,refused);
    // Перенесённая строка — на новом месте, открыта и мигает
    {const moved=d.filter(r=>r.moveTo).map(r=>r.node.id);if(moved.length&&bq&&!bq.finished){const was=bq.afterOk;bq.afterOk=()=>{was?.();mvLand(moved)};bq.afterUndo=()=>mvLand(moved)}}
    if(suiF&&suiFrame===suiF&&!(bq&&!bq.finished))suiF.applying=null;
    if(suiFrame?.uid===n.id&&bq&&!bq.finished){
      suiFrame.applying="run";suiFrame.applyQ=bq;
      if(bsteps.length)Object.assign(bq,{bridgeSteps:bsteps,bridgeAt:items.length-bsteps.length,bridgeRedo:bRedo});
    }
    paint();
    return;
  }
  // Модель возвращается к «до», а «станет» записывает очередь — так сбой
  // сервера оставляет объект как был, а не наполовину изменённым.
  cardFns("plan.commit").forEach(f=>f(n.id));cardRestore();
  const set=(o,k,v)=>{if(v===undefined)delete o[k];else o[k]=cardClone({v}).v};
  const ops=d.map(r=>{
    if(r.stub)return mkOp(n,`${r.label}: ${r.toT}`,"param",()=>{});
    if(r.streamSet)return mkOp(n,`${r.label}: ${r.toT}`,"param",()=>{const x=(n.streams||[]).find(y=>y.uid===r.streamSet.uid);if(x){Object.entries(r.streamSet.props).forEach(([k,v])=>{if(v===null)delete x[k];else x[k]=v});if(r.streamSet.name!=null)x.name=r.streamSet.name}});
    if(r.streamAdd)return mkOp(n,r.label,"param",()=>{(n.streams||(n.streams=[])).push(cardClone(r.streamAdd))},null,()=>{n.streams=(n.streams||[]).filter(x=>x.id!==r.streamAdd.id)});
    if(r.streamDel)return mkOp(n,r.label,"param",()=>{n.streams=(n.streams||[]).filter(x=>x.id!==r.streamDel.id)});
    if(r.folders){const t=r.node||n;return mkOp(t,`${r.label}: ${r.toT}`,"folder",()=>cardSetFolders(t.id,r.folders),null,()=>cardSetFolders(t.id,r.fromFolders))}
    if(r.add)return mkOp(r.node,r.label,"param",()=>{(r.node.devices||(r.node.devices=[])).push(r.add);hwIdxDrop()},null,()=>{r.node.devices=r.node.devices.filter(x=>x!==r.add);hwIdxDrop()});
    if(r.fld||r.edit){const k=r.prop,prev=k?n[k]:undefined,v=k==="port"||k==="ch"?Number(r.to)||r.to:String(r.to).trim();
      const pf=n._f?.[r.fld];
      return mkOp(n,`${r.label}: ${r.toT}`,"param",()=>{if(k)n[k]=v;else(n._f||(n._f={}))[r.fld]=r.to},null,()=>{if(k)set(n,k,prev);else if(pf===undefined)delete n._f[r.fld];else n._f[r.fld]=pf})}
    if(r.key==="protocol"&&handOf(r.node,"eventsrc")){ // строка плана по протоколу несёт всю группу полей (posMergeProto)
      const now=posProtoSet(r.node),was=posProtoSet(cardDraft?.snap||{});
      return mkOp(r.node,`${r.label}: ${r.toT}`,"param",()=>POS_PROTO_KEYS.forEach(k=>set(r.node,k,now[k]??undefined)),null,()=>POS_PROTO_KEYS.forEach(k=>set(r.node,k,was[k]??undefined)));
    }
    return mkOp(r.node,`${r.label}: ${r.toT}`,"param",()=>set(r.node,r.key,r.to),null,()=>set(r.node,r.key,r.from));
  });
  startQueue([{label:`«${locName(n)}»: ${all.length} ${plural(all.length,"изменение|изменения|изменений")}`,ops:ops.map(o=>({...o,state:"wait",msg:"",done:false}))}],`«${locName(n)}»`,{undo:true});
  paint();
}

// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({addDomain,cardApplyCheck,cardFld,cardPlan,cardReset,cardSrvKeep,cardSrvTake,deleteDomain,draftAllPlanOpen,
  draftApplyAll,draftRestore,draftSave,onEditInput});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,dirtySet,domainFilter,domainFilterSet,i18n,LB,locName,lu,onEv,onListen,onReg,open,searchMatchCache,sel,
  selSet,tabSet,treeMatchCache,treeRenameFieldSet,treeRenameIdSet} from "./boot.js";
import {API,bytesText,can,cardCallOf,cardCallRun,cardFn,cardFns,domains,handCam,handOf,hwApplyUnit,hwStreamsRead,
  hwVer,isSchemaNode,KINDS,kindsLike,kindToCreate,opItem,opItems,opTarget,schemaOf,servers,unitRec,
  unitsCreate} from "./data-kinds.js";
import {cardKeepAfter,draftSrvSet,hwEnsure,hwFull,hwReload,problemText,schemaDiff,schemaDiffX,schemaValidate,
  xpropsServer} from "./schema-forms.js";
import {bridgeDraftRows,bridgeT,bridgeVersions,suiDraftOf,suiFlush,suiFootBlock,suiFrame,
  suiResetPage} from "./subsystem-pages.js";
import {ARCH_MODE_RU,archAddr,archById,deviceDomain,devicePool,domainArchives,flatFolders,folderAddDevice,folderById,
  folderDomain,folderPathName,ruleItems,volById,volDesc,volLabel,volSizeProblem,walkFolders} from "./system-model.js";
import {find,hwIdxDrop,IDX_KEYS,resetUnallocDisplay,srv,walk} from "./automation-server.js";
import {hasNoSignal,ioChannelRows,ioChFresh} from "./net-poll.js";
import {aside,askConfirm,closeTreeCtx,escHtml,goApp,setD,toast} from "./nav-toasts.js";
import {fs,pick} from "./tree.js";
import {resetTreeSel} from "./tree-rows.js";
import {expandTo} from "./tree-nav.js";
import {treeRenameDraftSet} from "./tree-menu.js";
import {found} from "./tree-slices.js";
import {gear,tabOpen} from "./card-tabs.js";
import {plural} from "./pager.js";
import {LAN_DEC} from "./tables.js";
import {camAddrBlock,csBlkSnap,csEdit,csPlaceSnap,csSwSnap,drvEveryProps,drvOn,drvSnap,ipsReplaceBlock,ipsReplaceOf,
  ipsReplaceRows,ipsReplaceRun,unallocPick} from "./devices.js";
import {zoneText} from "./folders.js";
import {dwFootHtml} from "./detectors.js";
import {ioCascadeNotes,mvLand,mvRows,periphTestRefresh,recTargetText} from "./video.js";
import {POS_PROTO_KEYS,posFmt,posMergeProto,posProtoSet} from "./server-props.js";
import {SCHEDS} from "./schedules-modes.js";
import {accGroupRow,accSel,accSelSet} from "./access-roles.js";
import {autoRulesOn,camRecGaps,camRecRuleBody,camRecRulePlanRows,camRecRulesAfter,camRecRulesDrop,cardSteps,edgeSkip,
  edgeType,FOUND_VOLS,nasKey,nasPathProblem,recordModeLabel,recRuleOwn,volSavedDisk} from "./storage.js";
import {recKey} from "./device-add.js";
import {paint} from "./paint.js";
import {busyIds,busyRefuse,decorateTreeSel} from "./shell.js";
import {closeBulkModal,mkOp,openBulkModal} from "./bulk-ops.js";
import {bq} from "./assistant.js";
import {apiQueue,cardApiItems,delRefuse,isApiTarget,keyToApi,opKey,pendingDelHas,planMergeLead,retryOk,scheduleDelete,
  startQueue} from "./queue.js";
export {addDomain,ARCHX_DIFF_F,archxDiffText,canDeleteDomain,CARD_FLD_PROP,CARD_PROP,CARD_PW_FLD,CARD_SKIP,cardApply,
  cardApplyBlock,cardApplyCheck,cardApplyHeld,cardBase,cardBaseSet,cardClone,cardDiff,cardDiffNode,cardDiffSet,
  cardDraft,cardDraftForget,cardDraftSet,cardEditBlock,cardEnsureBase,cardFld,cardFldOrig,cardFldVal,cardFmt,
  cardFolders,cardFootHtml,cardFootRaf,cardFootRafSet,cardFootRefresh,cardLeaveAsk,cardLeaveNeedsAsk,cardOpFailHtml,
  cardOpFailOff,cardPatchOne,cardPlan,cardPlanBlock,cardPlanOpen,cardPlanReopen,cardPlanValidateRows,cardReset,
  cardRestore,cardRestoreNode,cardSetFolders,cardSrvKeep,cardSrvTake,createDomain,deleteDomain,domainById,
  domainDeviceCount,domainFolderCount,domainNameError,domainNameRule,domainNameTaken,DRAFT_KEY,DRAFT_SECRET,
  draftAllBusy,draftAllPlanOpen,draftAllRows,draftApplyAll,draftCount,draftDelNote,draftDelSentence,draftFor,
  draftGoneAfter,draftKeepAfter,draftKeepBefore,draftLive,draftLostAfter,draftOthersHtml,draftOwn,draftPark,
  draftRestore,draftSave,draftSecret,draftsParked,draftUnpark,editClear,editError,editKeepDrafts,editKey,edits,
  editVal,fldEdit,freeDomainName,hwReloading,hwReloadingSet,onEditInput,splitEditKey,TAB_DRAFT,VOL_SRV_DIRTY,
  volsDiffRows,volSrvMark,volSrvRefresh,withDraft};
