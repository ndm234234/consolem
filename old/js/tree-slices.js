// ── Дерево «Устройства»: папки физического расположения ────────────────────
// Папки вкладываются на любую глубину; один объект может лежать в нескольких.
function folderDeviceIds(f,acc){
  acc=acc||new Set();
  (f.items||[]).forEach(id=>acc.add(id));
  (f.folders||[]).forEach(x=>folderDeviceIds(x,acc));
  return acc;
}
// Состав и вложенные папки, которые знает только поиск (_qi, _q), без отбора в счёт не идут: их строк нет
function folderCount(f){
  let n=0;const seen=new Set();
  const walk=x=>{
    if(x!==f&&treeHidQ(x))return;
    (x.items||[]).forEach(id=>{if(seen.has(id)||treeHidQIn(x,id))return;seen.add(id);const d=find(id)?.n;if(d&&hasTreeIn(d))n++});
    (x.folders||[]).forEach(walk);
  };
  walk(f);return n;
}
function folderHasTreeIn(f){
  if(!(f.items||[]).length&&!(f.folders||[]).length)return true;// пустая папка видна всегда
  if(treeUnread(f.id)&&!qval()&&!typeFilts.size&&!statusFilts.size)return true;// не читали — может быть что угодно
  if(treeFolderNodes(f).some(hasTreeIn))return true;
  return(f.folders||[]).some(folderHasTreeIn);
}
function frow(f,l){
  if(treeHidQ(f))return"";
  const q=qval();
  const selfHit=matchesText(q,locName(f));
  // Без дополнительных фильтров сохраняем и пустые для среза папки.
  if(!retainEmptySliceParents()&&!folderHasTreeIn(f)&&!(q&&selfHit))return"";
  // Свёрнутая папка: строки подпапок не строятся — только проверка, есть ли хоть одна непустая
  const want=open.has(f.id)||autoExpand();
  const subs=want?(f.folders||[]).map(x=>frow(x,l+1)).filter(Boolean).join(""):"";
  const anySub=want?!!subs:(f.folders||[]).some(x=>frow(x,l+1)!=="");
  const devs=treeFolderNodes(f).filter(d=>hasTreeIn(d)&&(!q||vis(d,q))&&!ipsUnderOwnerIn(d,f));
  if(statusFilts.size&&!anySub&&!devs.length)return"";
  if(!selfHit&&!anySub&&!devs.length)return"";
  const hasKids=anySub||!!devs.length||sliceUnread(f.id);
  const op=hasKids&&(open.has(f.id)||(autoExpand()&&(anySub||!!devs.length)));
  let h=`<div class="n srv fld ${sel===f.id?"on":""}${sliceParentClass(f.id)}${treeRenameId===f.id?" renaming":""}" style="--l:${l}"${treeRowPick(f.id)}${treeCtxAttr(f.id)}${treeExpandMeta(f.id,"dom",hasKids)}>
    ${treeChevron(f.id,"dom",hasKids,op)}
    ${ict(op?"folderOpen":"folder")}<span class="nm">${treeNameCell(f,q)}</span>${treeTail({cnt:treeCntHtml(hasSliceContext()?sliceParentCount(f.id):(treeCount(f.id)??folderCount(f))),acts:f.id})}</div>`;
  if(op){
    h+=subs;
    h+=devs.map(d=>nrow(d,l+1,"f:"+f.id)).join("")+treeMoreRow(f.id,l+1);
  }
  return h;
}
// Устройства без папки — свои у каждого домена
function nfrow(d,l){
  const q=qval(),node=nofolderNode(d.id);
  const devs=unfolderedDevices(d.id,true).filter(x=>hasTreeIn(x)&&(!q||vis(x,q)));
  const all=unfolderedDevices(d.id,true).filter(hasTreeIn);
  // Пустая «Без папки» — не структура, а шум: узел появляется, только когда
  // объект действительно остался без папки.
  if(!all.length&&!sliceUnread(node.id)&&!(retainEmptySliceParents()&&unfolderedDevices(d.id,true).length))return"";
  const selfHit=matchesText(q,locName(node));
  if(!devs.length&&!selfHit)return"";
  const hasKids=!!all.length||sliceUnread(node.id);
  const op=hasKids&&(open.has(node.id)||(autoExpand()&&!!devs.length));
  let h=`<div class="n srv fld ${sel===node.id?"on":""}${sliceParentClass(node.id)}" style="--l:${l}"${treeRowPick(node.id)}${treeExpandMeta(node.id,"dom",hasKids)}>
    ${treeChevron(node.id,"dom",hasKids,op)}
    ${ict("nofolder")}<span class="nm">${locName(node)}</span>${treeTail({cnt:groupCntHtml(node.id,all.length)})}</div>`;
  if(op)h+=devs.map(x=>nrow(x,l+1,"nf:"+d.id)).join("")+treeMoreRow(node.id,l+1);
  return h;
}
// Службы в папках не лежат: у домена своя группа, иначе в раскладке по папкам их не найти.
// Строка только раскрывается: своей карточки у группы нет.
function svcgroupId(did){return"svcs:"+did}
function svcsrow(d,l){
  if(slice!=="all")return"";
  const q=qval(),id=svcgroupId(d.id);
  const all=(d.servers||[]).flatMap(s=>s.devices||[]).filter(x=>isSvc(x)&&selfInView(x));
  const devs=all.filter(x=>matchesSearch(x,q));
  // Не прочиталось — группа остаётся и говорит об этом: treeMoreRow
  if(!devs.length&&!treeBr.get(treeLayout()+"|"+id)?.failed&&(autoExpand()||!treeUnread(id)))return"";
  const op=open.has(id)||(autoExpand()&&!!devs.length);
  let h=`<div class="n srv fld" style="--l:${l}"${treeExpandMeta(id,"dom",true)} ${onEv("click",["toggleDom",id,onEv.event])}>
    ${treeChevron(id,"dom",true,op)}
    ${ict("svcs")}<span class="nm">${i18n("Службы")}</span>${treeTail({cnt:groupCntHtml(id,all.length)})}</div>`;
  if(op)h+=devs.map(x=>svcrow(x,l+1)).join("")+treeMoreRow(id,l+1);
  return h;
}
// ── «Найденные» ───────────────────────────────────────────────────────────
// Устройства, которые поиск увидел в сети и которые ещё не добавлены. Это не
// папка расположения: объект здесь ещё не существует в системе, у него нет ни
// идентификатора, ни места. Поэтому узел свой у каждого домена (искали в его
// сети) и живёт рядом с папками, а не внутри них.
const found={};
function foundId(did){return"found:"+did}
function foundNode(did){return{id:foundId(did),type:"found",name:"Найденные устройства",domainId:did,online:true}}
function foundAll(did){return found[did]||[]}
function foundRowById(did,rid){return foundAll(did).find(r=>r.id===rid)||null}
// Итог последнего поиска в сети по доменам — с сервера (GET /units/{uid}/discovery)
// Что человек ввёл в строке «Найденных» (имя, логин, пароль…), при перечитывании остаётся
const FOUND_KEEP=["added","addedId","user","pass","name","short","identifier","arch","group","record","lat","lon","azimuth"];
let foundSeeded=false;
function foundSeededSet(v){return foundSeeded=v}
function seedFound(disc){
  disc.filter(d=>d.candidates.length).forEach(d=>{
    const was=new Map((found[d.domainId]||[]).map(x=>[x.id,x]));
    found[d.domainId]=d.candidates.map(c=>({id:c.id,name:c.name,ip:c.ip,port:c.port,mac:c.mac,vendor:c.vendor,model:c.model,
      status:c.support,user:c.login||"",pass:c.password||"",type:c.type})).map(x=>Object.assign({
      ...x,added:false,addedId:null,user:"",pass:"",name:"",short:"",identifier:"",
      arch:arch.find(a=>archDomainId(a)===d.domainId)?.id||"",group:"",record:"motion",lat:"",lon:"",azimuth:"",discoveredName:x.name},
      was.has(x.id)?Object.fromEntries(FOUND_KEEP.map(k=>[k,was.get(x.id)[k]])):{}));
  });
  // Найденное раскрыто сразу: это то, с чего начинают в пустой системе, и
  // прятать его за лишний клик незачем. При перечитывании — как оставил человек.
  if(!foundSeeded)domains.forEach(d=>open.add(foundId(d.id)));
  foundSeeded=true;
}
// Кандидат поиска (API) → строка, как её показывают мастер и вкладка «Сеть»
function candRow(c){return{id:c.id,name:c.name,ip:c.ip,port:c.port,mac:c.mac,vendor:c.vendor,model:c.model,status:c.support,user:c.login||"",pass:c.password||"",type:c.type,seenBy:c.serverId||null}}
// Поиск в сети домена идёт на сервере (POST /units/{uid}/discovery), находки
// приходят событиями: их слушают мастер и вкладка «Сеть» своего домена
// Где и что искать — тело DiscoveryStart (контракт 0.36.0): serverId — сервер области, category — ip, acfa, textEvent.
// Пустое тело — прежний поиск: все серверы области, IP-устройства
function discStart(did,where){
  // Система без поиска в сети: пустой готовый поиск, без запроса (запрос 072855Z)
  if(!can("startDiscovery"))return Promise.resolve({state:"done",progress:100,candidates:[]});
  const b={};
  if(where?.serverId)b.serverId=where.serverId;
  if(where?.category&&where.category!=="ip")b.category=where.category;
  return API.post(`/units/${did}/discovery`,Object.keys(b).length?b:undefined).catch(e=>{
    // Уже идёт (запустил другой администратор или вкладка) — подхватываем его
    if(e?.problem?.code==="BUSY"&&can("getDiscovery"))return API.get(`/units/${did}/discovery`);
    throw e;
  });
}
function discOnEvent(m){
  const did=m.entityId,c=m.payload.candidate,fin=m.type==="discovery.finished";
  // События остановленного поиска (сервер или категория изменились) в новый список не попадают
  if(wizd&&wizd.devStopping&&wizd.devStopping.did===did){if(fin)wizd.devStopping.done();return}
  if(wizd&&wizd.devState==="searching"&&wizd.searchDomain===did&&devEventMine(m)){
    if(c&&!wizd.devResults.some(r=>r.id===c.id))wizd.devResults.push(wizFoundRow(c));
    wizd.devSearchProgress=m.payload.progress;
    // Конец — по ответу сервера: событие конца могло прийти от прежнего или чужого поиска
    if(fin)devSearchCheckEnd(did);
    renderDeviceWizard();
  }
  const owner=lan.owner?find(lan.owner)?.n:null;
  if(owner&&lan.state==="searching"&&(lanDomainOf(owner)||domains[0]?.id)===did){
    if(c&&!lan.net.some(r=>r.id===c.id))lan.net.push(candRow(c));
    lan.progress=m.payload.progress;
    if(fin)lan.state="done";
    if(app==="hw"&&sel===lan.owner&&lanTabOpen(owner))lanRepaint();
  }
}
function domainTreeDeviceCount(did){
  let n=0;
  devicePool.forEach(d=>{if(DEVICE_DOMAIN[d.id]===did&&hasTreeIn(d))n++});
  return n;
}
function dfrow(d){
  const q=qval();
  const selfHit=!statusFilts.size&&matchesSearch(d,q);
  const kidsHtml=domainFolders(d.id).map(f=>frow(f,1)).filter(Boolean).join("")+nfrow(d,1)+svcsrow(d,1);
  if(!selfHit&&!kidsHtml)return"";
  // У домена есть «Без папки» и строка создания папки. На вкладке с прочитанными объектами стрелка — только если есть что показать
  const hasKids=!!kidsHtml||!hasSliceContext()||sliceUnread(d.id);
  const op=hasKids&&(open.has(d.id)||autoExpand());
  let h=`<div class="n srv ${sel===d.id?"on":""}${sliceParentClass(d.id)}${treeRenameId===d.id?" renaming":""}"${treeRowPick(d.id)}${treeCtxAttr(d.id)}${treeExpandMeta(d.id,"dom",hasKids)}>
    ${treeChevron(d.id,"dom",hasKids,op)}
    ${treeRowIcon(d)}<span class="nm">${treeNameCell(d,q)}</span>${treeTail({cnt:treeCntHtml(hasSliceContext()?sliceParentCount(d.id):domainTreeDeviceCount(d.id)),acts:d.id})}</div>`;
  if(op){
    if(d.online===false)h+=`<div class="n n-more" style="--l:1"><span class="tw"></span><span class="nm sub">${i18n("Нет связи с доменом. Консоль показывает только свои данные")}</span></div>`;
    h+=kidsHtml+treeMoreRow(d.id,1);
  }
  return h;
}
function treeDev(){return scopedDomains().map(d=>dfrow(d)).join("")}
// Одно дерево на весь раздел: срез решает, что показать, группировка — как
// разложить. Домены — верхний уровень в обеих раскладках.
function treeHw(){
  if(fs&&fs.flat)return treeFlat();
  prepareSliceBranches();
  const h=isLaySlice()?treeLay():slice==="arch"?treeArchives():slice==="det"?treeDetectors():group()==="server"?treeServers():treeDev();
  // Своя раскладка ищет сама (layFind): пока ищет — «Ищем дальше…», а не «Ничего не найдено»
  if(isLaySlice()&&layFs&&!layFs.done)return h+`<div class="n n-more" style="--l:0"><span class="tw"></span><span class="nm sub">${i18n("Ищем дальше…")}</span></div>`;
  return h||(hasActiveFilters()&&(!fs||fs.done)?`<div class="sc sub">${i18n("Ничего не найдено")}</div>`:"");
}
// ── Дерево своей раскладки системы: узлы GET /tree/children ─────────────────
// Срез lay:<id>: область → узлы раскладки в порядке сервера. Узел объекта — строка объекта кэша (карточка, меню), узел
// группы — строка, которая только раскрывается. Поиск сужает прочитанные строки: строка видна, если совпала она или
// прочитанный потомок
// Отбор сверяется до сборки строк: снятый поиск не рисуется по прежним находкам
function treeLay(){layFindSync();const lay=treeLayout();return scopedDomains().map(d=>layDomRow(d,lay)).join("")}
// С поиском или статусом строка видна, если она — найденный объект (layFs.hits) или над ним в прочитанных ветках
function layHit(lay,x,seen=new Set()){
  if(!layFs)return true;
  if(layFs.hits.has(x.id))return true;
  if(seen.has(x.id))return false;seen.add(x.id);
  return(treeBr.get(lay+"|"+x.id)?.items||[]).some(y=>layHit(lay,y,seen));
}
function layDomRow(d,lay){
  const q=qval(),kids=layKidsHtml(d.id,lay,1,q);
  if(layFs&&!kids&&!(q&&!statusFilts.size&&matchesSearch(d,q)))return"";
  const op=open.has(d.id)||autoExpand();
  let h=`<div class="n srv ${sel===d.id?"on":""}${treeRenameId===d.id?" renaming":""}"${treeRowPick(d.id)}${treeCtxAttr(d.id)}${treeExpandMeta(d.id,"dom",true)}>
    ${treeChevron(d.id,"dom",true,op)}
    ${treeRowIcon(d)}<span class="nm">${treeNameCell(d,q)}</span>${treeTail({cnt:treeCntHtml(treeCount(d.id)),acts:d.id})}</div>`;
  if(op)h+=kids+treeMoreRow(d.id,1);
  return h;
}
function layKidsHtml(pid,lay,l,q){return(treeBr.get(lay+"|"+pid)?.items||[]).map(x=>layRowHtml(x,lay,l,q)).join("")}
function layRowHtml(x,lay,l,q){
  if(!layHit(lay,x))return"";
  const has=!!x.hasChildren,op=has&&(open.has(x.id)||!!layFs),kids=op?layKidsHtml(x.id,lay,l+1,q)+treeMoreRow(x.id,l+1):"";
  const n=x.group?null:find(x.id)?.n;
  let h;
  if(!n)h=`<div class="n srv fld" style="--l:${l}"${treeExpandMeta(x.id,"dom",has)} ${onEv("click",["toggleDom",x.id,onEv.event])}>
    ${treeChevron(x.id,"dom",has,op)}${ict(!x.group&&/^[\w.-]+$/.test(x.icon||x.kind||"")?x.icon||x.kind:"folder")}<span class="nm">${hlText(x.name||"",q)}</span>${treeTail({})}</div>`;
  else h=`<div class="n ${sel===n.id?"on":""}${treeRenameId===n.id?" renaming":""}" style="--l:${l}"${treeRowPick(n.id)}${treeCtxAttr(n.id)}${treeExpandMeta(n.id,"node",has)}>
    ${treeChevron(n.id,"node",has,op)}${treeRowIcon(n)}<span class="nm">${treeNameCell(n,q)}</span>${treeTail({acts:n.id})}</div>`;
  return h+kids;
}
// Поиск и статус в своей раскладке: сервер ищет объекты видов раскладки (GET /units: q, status, kind), их места —
// GET /tree/paths, ветки цепочек дочитываются (layReach). Строки — найденное и путь к нему, а не только прочитанное раньше.
// Статус с причиной («nosignal:auth») сервер не различает: найденное проверяет ещё matchesStatus. Найдено больше LAY_FIND_MAX —
// «Найдено не всё»
let layFs=null;
const LAY_FIND_MAX=500;
// Виды, которые раскладка раскладывает; null — любой вид (правило без what)
function layKinds(l){
  const out=new Set();
  for(const r of l?.place||[]){
    if(r.by==="none")continue;
    const w=r.what;
    if(!w||!(w.kinds||[]).length&&!(w.implements||[]).length)return null;
    (w.kinds||[]).forEach(k=>out.add(k));
    (w.implements||[]).forEach(pr=>KINDS.forEach((k,code)=>{if((k.implements||[]).includes(pr))out.add(code)}));
  }
  return[...out];
}
function layFsKey(){
  if(app!=="hw"||!isLaySlice()||!qval()&&!statusFilts.size)return"";
  return JSON.stringify([treeQ.trim().toLowerCase(),[...statusFilts].sort(),domainFilter,slice]);
}
function layFindSync(){
  const key=layFsKey();
  if(key===(layFs?.key||""))return;
  layFs=key?{key,lay:treeLayout(),hits:new Set(),done:false,cut:false,failed:false}:null;
  if(layFs)layFind(layFs);
}
async function layFind(run){
  const live=()=>layFs===run,paint=()=>{if(live()&&app==="hw"){renderTreeSoon();const h=document.getElementById("filtHint");if(h)filtHintPaint(h)}};
  try{
    const kinds=layKinds(sliceLayoutOf());
    if(kinds&&!kinds.length){run.done=true;paint();return}
    const qp={limit:LIM.pageMax};
    if(qval())qp.q=treeQ.trim();
    if(kinds)qp.kind=kinds.join(",");
    if(statusFilts.size)qp.status=[...new Set([...statusFilts].map(x=>{const st=x.split(":")[0];return st==="on"?"run":st}))].join(",");
    if(domainFilter)qp.domainId=domainFilter;
    let cursor=null;const found=[];
    do{
      const r=await API.get("/units",Object.assign({},qp,{cursor}));
      if(!live())return;
      r.items.forEach(u=>{if(!INFRA_SCREENS.has(handScreen(u.kind))||!handScreen(u.kind))found.push(u)});
      cursor=r.nextCursor||null;
    }while(cursor&&found.length<LAY_FIND_MAX);
    run.cut=!!cursor;
    for(let i=0;i<found.length;i+=LIM.idsMax){
      const part=found.slice(i,i+LIM.idsMax);
      const res=await API.get("/tree/paths",{layout:run.lay,ids:part.map(u=>u.uid).join(",")});
      if(!live())return;
      for(const x of res.items||[]){
        const c=x.chains?.[0];if(!c||c.length<2)continue;
        for(const st of c.slice(0,-1)){await layBranch(run.lay,st.id);if(!live())return}
        await layReach(run.lay,c[c.length-2].id,x.id);
        if(!live())return;
        const n=find(x.id)?.n;
        if(layNode(run.lay,x.id)&&(!n||matchesStatus(n)))run.hits.add(x.id);
      }
      paint();
    }
  }catch(e){run.failed=true}
  run.done=true;paint();
}
// ── Дерево «Сервера» ──────────────────────────────────────────────────────
// Режим «Камеры»: домен → сервер → NVR / камеры, которые на него пишутся.
// Режим «Службы»: домен → сервер → службы сервера.
// Камера под сервером раскрывается так же, как в папках: реле, датчики,
// микрофоны и динамики — её дочерние строки, а не только в раскладке по папкам.
function scamrow(n,l,ctx){
  const q=qval();
  if(q?!vis(n,q):!hasTreeIn(n))return"";
  const shown=treeKids(n).filter(d=>!q||vis(d,q)),hasKids=shown.length>0||!!n._more;
  const op=hasKids&&(open.has(n.id)||autoExpand());
  const childOff=canToggleEnabled(n)&&nodeStatus(n).off;
  let h=`<div class="n ${rowOn(n.id,ctx)} ${childOff?"off":""}${treeRenameId===n.id?" renaming":""}" style="--l:${l}"${treeRowPick(n.id,ctx)}${treeCtxAttr(n.id)}${treeExpandMeta(n.id,"node",hasKids)}>
    ${treeChevron(n.id,"node",hasKids,op)}${treeRowIcon(n)}<span class="nm">${treeNameCell(n,q)}</span>${treeRowMeta(n,q,shown.length,op,ctx)}</div>`;
  if(op)h+=shown.map(x=>nrow(x,l+1)).join("")+treeMoreRow(n.id,l+1);
  return h;
}
// Камеры регистратора показываем под ним: репликация встроенного архива
// настраивается на NVR сразу для всех его камер
function groupCamsByIpsrv(cams){
  const groups=[],byId=new Map(),loose=[];
  cams.forEach(c=>{
    const owner=ipsrvOwnerNode(c);
    if(!owner){loose.push(c);return}
    if(!byId.has(owner.id)){const g={owner,cams:[]};byId.set(owner.id,g);groups.push(g)}
    byId.get(owner.id).cams.push(c);
  });
  return{groups,loose};
}
function recordedCameraRows(cams,l,ctx){
  const{groups,loose}=groupCamsByIpsrv(cams);
  return groups.map(g=>nvrrow(g.owner,g.cams,l,ctx)).join("")+loose.map(c=>scamrow(c,l,ctx)).join("");
}
// Есть ли хоть одна строка из recordedCameraRows — без сборки остальных
function recordedCameraAny(cams,l,ctx){
  const{groups,loose}=groupCamsByIpsrv(cams);
  return groups.some(g=>nvrrow(g.owner,g.cams,l,ctx)!=="")||loose.some(c=>scamrow(c,l,ctx)!=="");
}
// Устройства сервера без камер (блок входов, SIP, источник событий, регистратор) — в порядке devicePool. В отрисовке
// (withFind) раскладка по серверам считается один раз, а не проходом всего кэша у каждого сервера
function serverOtherDevices(sid){
  const of=x=>!handCam(x)&&!isSvc(x)?cameraTreeServer(x.id)?.id||null:null;
  if(!findMemo)return devicePool.filter(x=>of(x)===sid);
  if(!findMemo.srvOther){
    const m=findMemo.srvOther=new Map();
    devicePool.forEach(x=>{const k=of(x);if(k)(m.get(k)||m.set(k,[]).get(k)).push(x)});
  }
  return findMemo.srvOther.get(sid)||[];
}
function nvrrow(owner,cams,l,ctx){
  const q=qval();
  cams=cams.filter(hasTreeIn);
  const camsHit=cams.filter(c=>!q||vis(c,q));
  // Кроме камер у регистратора каналы с датчиками и реле — как в папках.
  const rest=treeKids(owner).filter(d=>!handCam(d)&&(!q||vis(d,q)));
  const selfHit=selfInView(owner)&&matchesSearch(owner,q);
  if(!selfHit&&!camsHit.length&&!rest.length)return"";
  const hasKids=!!(camsHit.length||rest.length),op=hasKids&&(open.has(owner.id)||autoExpand());
  const edge=edgeStorage(owner);
  let h=`<div class="n srv ${rowOn(owner.id,ctx)}${sliceParentClass(owner.id)}" style="--l:${l}"${treeRowPick(owner.id,ctx)}${treeCtxAttr(owner.id)}${treeExpandMeta(owner.id,"srv",hasKids)}>
    ${treeChevron(owner.id,"srv",hasKids,op)}
    ${treeRowIcon(owner)}<span class="nm">${displayNameHtml(owner,q)}</span>${treeTail({tags:edge?`<span class="n-tail"><span class="cnt" data-tip="${i18n("Встроенное хранилище")}">${ic("storage")}</span></span>`:"",cnt:treeCntHtml(hasSliceContext()?sliceParentCount(owner.id):cams.length),acts:owner.id,ctx})}</div>`;
  if(op)h+=(q?camsHit:cams).map(c=>scamrow(c,l+1,ctx)).join("")+rest.map(d=>nrow(d,l+1)).join("");
  return h;
}
function gdetrow(d,l,ctx,parentHit=false){
  const q=qval();
  const hit=matchesStatus(d)&&(parentHit||matchesSearch(d,q));
  if(!hit)return"";
  // Поддетекторы — под детектором, с меткой числа. Создать поддетектор — «+» при наведении на строку, кнопка в карточке
  // детектора (раздел «Поддетекторы») и пункт меню строки («⋮», правая кнопка, «Ещё» в карточке): постоянной строки
  // «Создать…» в дереве нет
  const{sp,ok,op,badge,plus,kids}=dwTreeDet(d,ctx);
  let h=`<div class="n ${rowOn(d.id,ctx)}" style="--l:${l}"${treeRowPick(d.id,ctx)}${treeExpandMeta(ok,"node",sp)}>
    ${treeChevron(ok,"node",sp,op)}${ic("det")}<span class="nm" data-tip="${escHtml(locName(d))} · ${escHtml(i18n(d.kind||DET_TYPES[0]))}">${hlText(locName(d),q)}</span>${badge}${treeTail({tags:plus,status:treeStatusSlot(d),acts:d.id,ctx})}</div>`;
  if(op)h+=kids(l+1);
  return h;
}
// Строка детектора в любом дереве: метка числа поддетекторов, «+» и строки поддетекторов
function dwTreeDet(d,ctx){
  const has=dwHasSubs(d),subs=has?dwSubUnits(d):[],sp=subs.length>0||(has&&!!d._more),ok=(ctx?ctx+"|":"")+d.id,op=sp&&open.has(ok);
  // Раскрыли детектор: записи поддетекторов, что пришли строкой дерева, дочитываются (имя и вид — в полной записи)
  if(op&&(subs.some(s=>s._row)||!dwLoaded.has(d.id)))setTimeout(()=>dwSubsEnsure(d.id),0);
  const badge=subs.length?`<span class="dw-tsub" data-tip="${subs.length} ${i18n(plural(subs.length,"поддетектор|поддетектора|поддетекторов"))}">${lu("list-tree",12)}${subs.length}</span>`:"";
  // «+» при наведении на строку, как в Notion и Confluence: быстрый путь мышью. С клавиатуры и с сенсорного экрана —
  // кнопка в карточке и пункт меню «⋮»
  const plus=dwHasSubs(d)?`<button type="button" class="dw-tplus" tabindex="-1" aria-label="${i18n("Создать поддетектор")}" data-tip="${i18n("Создать поддетектор")}" ${onEv("click",onEv.stop,["dwSubCreate",d.id])}>${lu("plus",14)}</button>`:"";
  return{sp,ok,op,badge,plus,kids:l=>subs.map((s,i)=>dwTreeSubRow(d,dwSubLite(s),i,l)).join("")};
}
// Строка поддетектора для дерева и списка камеры: имя, вид и «включён» — из узла
function dwSubLite(n){return{id:n.id,name:n.name||"",kind:n.props?.subdetectorKind,on:n.props?.enabled!==false}}
function dwTreeSubRow(d,s,i,l){
  const on=sel===d.id&&dw.subSel===s.id,t=s.kind?i18n(DW_SUBN[s.kind]||s.kind):"",c=dw.cfg[d.id],sv=dw.saved[d.id];
  // «удалить» — только у поддетектора, который применён (есть в сохранённых) и убран из черновика
  const gone=!!c&&!!sv&&sv.subs.some(x=>x.id===s.id)&&!c.subs.some(x=>x.id===s.id);
  return`<div class="n dw-tsr${on?" on":""}" style="--l:${l}" data-dwsub="${d.id}|${escHtml(s.id)}" ${onEv("click",["dwSubPick",d.id,s.id])}><span class="tw"></span><i class="dw-tdot" style="background:${DW_SUBC[i%DW_SUBC.length]}"></i><span class="nm" data-tip="${escHtml(s.name)} · ${escHtml(t)}">${escHtml(s.name)}</span><span class="dw-tty">${escHtml(t)}</span>${gone?`<span class="bd off" data-tip="${i18n("Консоль удалит поддетектор после «Применить»")}">${i18n("удалить")}</span>`:s.on?"":`<span class="bd off">${i18n("выкл")}</span>`}<span class="n-meta"><span class="n-fav" aria-hidden="true"></span><button type="button" class="n-menu" tabindex="-1" aria-label="${i18n("Действия")}" data-tip="${i18n("Действия")}" aria-haspopup="menu" ${onEv("click",["dwSubMenu",onEv.event,d.id,s.id])}>${lu("ellipsis-vertical",16)}</button></span></div>`;
}
function gcamrow(cam,dets,l,ctx){
  if(treeHidQ(cam))return"";// камера под GPU сервера: строится не обходом дерева, метку смотрим здесь
  const q=qval();
  if(dets.some(d=>d._q))dets=dets.filter(d=>!treeHidQ(d));
  const available=slice==="cam"?[]:dets.filter(matchesStatus);
  const vis=available.filter(d=>matchesSearch(d,q));
  const parentHit=matchesSearch(cam,q);
  const selfHit=(slice==="cam"?selfInView(cam):slice==="det"&&statusFilts.size?false:matchesStatus(cam))&&parentHit;
  const shown=parentHit?available:vis;
  if(!selfHit&&!shown.length)return"";
  const hasKids=!!shown.length||!!cam._more;
  // Камера стоит и под сервером, и под его GPU (и в нескольких папках среза
  // «Детекторы»): раскрытие помним по месту, иначе вторая копия раскрывается сама.
  const ok=ctx?ctx+"|"+cam.id:cam.id;
  const op=hasKids&&(open.has(ok)||autoExpand());
  let h=`<div class="n ${rowOn(cam.id,ctx)}${slice==="det"?sliceParentClass(cam.id):""}" style="--l:${l}"${treeRowPick(cam.id,ctx)}${treeCtxAttr(cam.id)}${treeExpandMeta(ok,"node",hasKids)}>
    ${treeChevron(ok,"node",hasKids,op)}
    ${treeRowIcon(cam)}<span class="nm">${displayNameHtml(cam,q)}</span>${treeTail({cnt:treeCntHtml(slice==="det"?sliceParentCount(cam.id):available.length),acts:cam.id,ctx})}</div>`;
  if(op)h+=shown.map(d=>gdetrow(d,l+1,ctx,parentHit)).join("")+treeMoreRow(cam.id,l+1,ok);
  return h;
}
// Узкие срезы сохраняют домены и выбранную группировку, исключая остальные
// устройства, службы, GPU и промежуточные IP-серверы.
function sliceBranchRow(n,l,children,count,ctx){
  const hasKids=!!children||sliceUnread(n.id),op=hasKids&&(open.has(n.id)||autoExpand());
  return`<div class="n srv ${rowOn(n.id,ctx)}${sliceParentClass(n.id)}" style="--l:${l}"${treeRowPick(n.id,ctx)}${treeCtxAttr(n.id)}${treeExpandMeta(n.id,"dom",hasKids)}>
    ${treeChevron(n.id,"dom",hasKids,op)}${treeRowIcon(n)}<span class="nm">${treeNameCell(n,qval())}</span>${treeTail({cnt:treeCntHtml(count),acts:n.id,ctx})}</div>${op?children+treeMoreRow(n.id,l+1):""}`;
}
// Дерево среза выбирает место, а хранилища показывает таблица справа: серверы
// свёрнуты, сетевые хранилища собраны в одну строку сверху, серверы без хранилищ —
// в одну строку снизу. Своё состояние раскрытия: в других срезах серверы раскрыты иначе.
function archTreeRow(n,l,children,count,key,cls){
  const hasKids=!!children,op=hasKids&&(open.has(key)||autoExpand());
  const on=sel===n.id&&!(handOf(n,"domain")&&archTbl.kind==="net")?"on":"";
  return`<div class="n srv ${on}${cls||""}" style="--l:${l}"${treeRowPick(n.id)}${treeCtxAttr(n.id)}${treeExpandMeta(key,"dom",hasKids)}>
    ${treeChevron(key,"dom",hasKids,op)}${treeRowIcon(n)}<span class="nm" data-tip="${escHtml(locName(n))}">${treeNameCell(n,qval())}</span>${treeTail({cnt:treeCntHtml(count),acts:n.id})}</div>${op?children:""}`;
}
function archGroupRow(key,label,icon,count,children,click,on){
  const hasKids=!!children,op=hasKids&&(open.has(key)||autoExpand());
  return`<div class="n srv ${on?"on":""}" style="--l:1" ${onEv("click",...click)}${treeExpandMeta(key,"dom",hasKids)}>
    ${treeChevron(key,"dom",hasKids,op)}${ic(icon)}<span class="nm" data-tip="${escHtml(i18n(label))}">${i18n(label)}</span>${treeTail({cnt:treeCntHtml(count)})}</div>${op?children:""}`;
}
const archDomRead=new Set(),archDomDoneSet=new Set();
function archDomDone(did){return hwDone.archives||archDomDoneSet.has(did)}
async function archDomLoad(did){
  if(hwDone.archives||archDomRead.has(did))return;
  archDomRead.add(did);
  try{
    let cursor=null;
    do{
      // Хранилища домена — его и его серверов: профиль vms.archive/1 с отбором по домену
      const r=await API.get("/units",{implements:"vms.archive/1",domainId:did,limit:LIM.pageMax,cursor});
      r.items.forEach(u=>archAdd(unitRec(u)));
      cursor=r.nextCursor||null;
    }while(cursor);
  }catch(e){toast(problemText(e))}
  archDomDoneSet.add(did);
  if(slice==="arch"&&app==="hw"){renderTreeSoon();if(tab==="stor")gear()}
}
function treeArchives(){
  const q=qval();
  return scopedDomains().map(d=>{
    if(!archDomDone(d.id)){
      archDomLoad(d.id);
      return archTreeRow(d,0,`<div class="n n-more" style="--l:1"><span class="tw"></span><span class="nm sub">${i18n("Загрузка…")}</span></div>`,"",d.id);
    }
    const netList=domainArchives(d.id).filter(a=>matchesStatus(a)&&matchesSearch(a,q));
    const net=netList.length?archGroupRow("as:net:"+d.id,"Сетевые хранилища","asnet",netList.length,netList.map(a=>arow(a,2)).join(""),[["archGroupPick",`${d.id}`]],sel===d.id&&archTbl.kind==="net"):"";
    const withArch=[],bare=[];
    d.servers.forEach(s=>{
      const all=serverArchives(s.id),list=all.filter(a=>matchesStatus(a)&&matchesSearch(a,q));
      if(list.length)withArch.push(archTreeRow(s,1,list.map(a=>arow(a,2)).join(""),list.length,"as:"+s.id));
      else if(!statusFilts.size&&!all.length&&matchesSearch(s,q))bare.push(archTreeRow(s,2,"",0,"as:"+s.id));
      else if(!statusFilts.size&&all.length&&matchesSearch(s,q))withArch.push(archTreeRow(s,1,"",0,"as:"+s.id));
    });
    const empty=bare.length?archGroupRow("as:bare:"+d.id,"Серверы без хранилищ","unalloc",bare.length,bare.join(""),[["archGroupOpen",`${"as:bare:"+d.id}`]],false):"";
    const children=net+withArch.join("")+empty;
    return children||retainEmptySliceParents()||(!statusFilts.size&&matchesSearch(d,q))?archTreeRow(d,0,children,sliceParentCount(d.id),d.id):"";
  }).join("")+(statusFilts.size?"":archUnlinkedRow());
}
// Камеры без привязки к хранилищу: всегда внизу, при входе в срез свёрнуты
const AS_NOREC="as:norec";
function archNoLink(n){return handCam(n)&&(n._row?!!n._nr:!n.arch)}
function archUnlinked(did){return unrecordedCameras(did).filter(archNoLink)}
const archUnlinkedAsked=new Set();
// Отбор идёт волнами, и волна может принести мало камер: читаем, пока не наберём страницу.
// На малом наборе этого хватает на весь список, на большом — дальше по кнопке.
async function archUnlinkedRead(did){
  const start=archUnlinked(did).length;
  for(let i=0;i<10;i++){
    await treeLoad("servers",norecId(did));
    const b=treeBr.get("servers|"+norecId(did));
    if(!b||b.done||b.busy||archUnlinked(did).length-start>=LIM.pageMax)break;
  }
}
function archUnlinkedMore(did){
  const p=archUnlinkedRead(did).then(()=>{if(slice==="arch")renderTreeSoon()});
  renderTree();
  return p;
}
function archUnlinkedMoreRow(did){
  const b=treeBr.get("servers|"+norecId(did));
  if(!b||b.done)return"";
  return b.busy?`<div class="n n-more" style="--l:1"><span class="tw"></span><span class="nm sub">${i18n("Ищем дальше…")}</span></div>`
    :`<div class="n n-more n-more-go" style="--l:1" ${onEv("click",onEv.stop,["archUnlinkedMore",did])}><span class="tw"></span><span class="nm sub">${i18n("Искать дальше")}</span></div>`;
}
function archUnlinkedRow(){
  scopedDomains().forEach(d=>{
    if(archUnlinkedAsked.has(d.id))return;
    archUnlinkedAsked.add(d.id);
    // Первое чтение — из самой сборки дерева: строка ниже уже «Ищем дальше…» (чтение помечено сразу), отдельная
    // перерисовка посреди сборки не нужна; дочитанное — в кадр. В кадр — и вне «Хранилищ»: та же ветка «Без записи»
    // стоит под доменом во всех срезах «по серверам», и сборка для поиска места (revealSearch) читает её из чужого среза
    archUnlinkedRead(d.id).then(()=>{if(app==="hw")renderTreeSoon()}).catch(()=>{});
  });
  const q=qval(),doms=scopedDomains().map(d=>[d,archUnlinked(d.id).filter(c=>matchesStatus(c)&&matchesSearch(c,q))]).filter(([,l])=>l.length);
  if(!doms.length)return"";
  const op=open.has(AS_NOREC)||autoExpand();
  const cam=c=>`<div class="n ${rowOn(c.id)}" style="--l:1"${treeRowPick(c.id)}${treeCtxAttr(c.id)}><span class="tw"></span>${treeRowIcon(c)}<span class="nm" data-tip="${escHtml(locName(c))}">${treeNameCell(c,q)}</span>${treeTail({acts:c.id})}</div>`;
  const rows=doms.map(([d,l])=>(doms.length>1?`<div class="as-cap" style="--l:1">${escHtml(locName(d))}</div>`:"")+l.map(cam).join("")+archUnlinkedMoreRow(d.id)).join("");
  return`<div class="n srv as-norec-top" style="--l:0" ${onEv("click",["archGroupOpen",AS_NOREC])}${treeExpandMeta(AS_NOREC,"dom",true)}>
    ${treeChevron(AS_NOREC,"dom",true,op)}${ic("camera")}<span class="nm" data-tip="${escHtml(i18n("Камеры без архива"))}">${i18n("Камеры без архива")}</span>${treeTail({cnt:treeCntHtml(doms.reduce((x,[,l])=>x+l.length,0)+(doms.some(([d])=>archUnlinkedMoreRow(d.id))?"+":""))})}</div>${op?rows:""}`;
}
function archGroupOpen(key){open.add(key);renderTree()}
function archGroupPick(did){resetPage("astor:"+did);pick(did,{archKind:"net"})}
// Раскрыть в дереве ветку выбранного хранилища
function archSliceOpen(n){
  if(!n||slice!=="arch")return;
  if(!n||slice!=="arch")return;
  if(n.type==="archive")open.add(n.server?"as:"+n.server:"as:net:"+archDomainId(n));
  if(handOf(n,"server")&&!isUnallocated(n.id)&&!serverArchives(n.id).length)open.add("as:bare:"+domainOf(n.id)?.id);
  if(archNoLink(n))open.add(AS_NOREC);
  archTbl.kind="all";
}
function treeDetectors(){
  if(group()==="kind")return treeDetKinds();
  const cameras=[];walkAll(n=>{if(handCam(n)&&!treeHidQ(n))cameras.push(n)});
  const rows=(list,l,ctx)=>list.map(c=>gcamrow(c,camDetectors(c),l,ctx)).join("");
  const branch=(n,l,children)=>children||retainEmptySliceParents()||(treeUnread(n.id)&&!statusFilts.size&&!filtDoneAll())||(!statusFilts.size&&qval()&&matchesSearch(n,qval()))?sliceBranchRow(n,l,children,sliceParentCount(n.id)):"";
  function folderRow(f,l){
    if(treeHidQ(f))return"";
    const direct=[];walk(n=>{if(handCam(n))direct.push(n)},treeFolderNodes(f));
    const children=(f.folders||[]).map(x=>folderRow(x,l+1)).join("")+rows(direct,l+1,"f:"+f.id);
    return branch(f,l,children);
  }
  return scopedDomains().map(d=>{
    let children="";
    // Строки кэша без полей: детекторы видны по родителю и по раскрытию
    if(group()==="folder"){
      children=domainFolders(d.id).map(f=>folderRow(f,1)).join("");
      // Папка, которую знает только поиск (treeHidQ), без отбора не в счёт: камера стоит под доменом, как до поиска
      children+=rows(cameras.filter(c=>deviceDomain(c.id)===d.id&&!treeFoldersOf(c.id).some(f=>!treeHidQ(f)&&!treeHidQIn(f,c.id))),1);
    }else{
      children=d.servers.map(s=>{
        const list=cameras.filter(c=>srv(c.id)?.id===s.id),body=rows(list,2);
        return branch(s,1,body);
      }).join("");
      children+=rows(cameras.filter(c=>!srv(c.id)&&deviceDomain(c.id)===d.id),1);
    }
    return branch(d,0,children);
  }).join("");
}
function gpurow(sv,l){
  const q=qval(),node=gpuNode(sv),ctx="gpu:"+sv.id;
  const list=gpuCameras(sv.id);
  // В срезе «Серверы» GPU показан строкой состава, без камер и детекторов.
  const children=slice==="srv"?"":list.map(x=>gcamrow(x.cam,x.dets,l+1,ctx)).join("");
  const selfHit=(slice==="srv"||!statusFilts.size)&&matchesStatus(node)&&matchesText(q,locName(node),"gpu");
  if(!selfHit&&!children)return"";
  const hasKids=!!children;
  const op=hasKids&&(open.has(node.id)||autoExpand());
  let h=`<div class="n srv gpu ${sel===node.id?"on":""}${sliceParentClass(node.id)}" style="--l:${l}"${treeRowPick(node.id)}${treeExpandMeta(node.id,"srv",hasKids)}>
    ${treeChevron(node.id,"srv",hasKids,op)}
    ${ic("gpu")}<span class="nm">${hlText(locName(node),selfHit?q:"")}</span>${treeTail({cnt:treeCntHtml(hasSliceContext()?sliceParentCount(node.id):list.length)})}</div>`;
  if(op)h+=children;
  return h;
}
// Хранилище в дереве — строка без детей: камеры стоят под сервером, а что
// пишется в хранилище, видно по счётчику и во вкладке «Устройства». Тома —
// в карточке хранилища.
function arow(a,l){
  if(slice==="acfa"||slice==="det")return"";
  const q=qval(),inventory=slice==="srv"||slice==="arch";
  const allCams=archCameras(a.id),cams=allCams.filter(selfInView);
  // Статус отбирает объекты среза: хранилище — объект только в описи
  const selfHit=(inventory||!statusFilts.size)&&matchesStatus(a)&&matchesSearch(a,q);
  const children="";
  if(!selfHit&&!children)return"";
  const hasKids=!!children;
  const op=hasKids&&(open.has(a.id)||autoExpand());
  // В описи камеры не «в срезе», но сколько их пишется в хранилище — видно.
  const cnt=slice==="arch"&&!hwDone.archives&&!archCamIds.has(a.id)?"":inventory?allCams.length:hasSliceContext()?sliceParentCount(a.id):cams.length;
  let h=`<div class="n srv stor ${sel===a.id?"on":""}${inventory?"":sliceParentClass(a.id)}${treeRenameId===a.id?" renaming":""}" style="--l:${l}"${treeRowPick(a.id)}${treeCtxAttr(a.id)}${treeExpandMeta(a.id,"srv",hasKids)}>
    ${hasKids?treeChevron(a.id,"srv",hasKids,op):'<span class="tw"></span>'}
    ${ict(archIconKey(a))}${treeRenameId===a.id?treeNameCell(a,q):`<span class="nm" data-tip="${escHtml(locName(a))} · ${escHtml(archKindLabel(a))}">${hlText(locName(a),selfHit?q:"")}</span>`}${treeTail({cnt:treeCntHtml(cnt),acts:a.id})}</div>`;
  if(op)h+=children;
  return h;
}
// Камеры, для которых запись не настроена: сводный список по домену (под своим
// сервером они тоже стоят)
function norow(d,l){
  const q=qval(),cams=norecList(d.id).filter(selfInView),vis=cams.filter(c=>matchesSearch(c,q));
  const n=norecNode(d.id);
  if(statusFilts.size&&!cams.length&&!sliceUnread(n.id))return"";
  const selfHit=matchesText(q,locName(n));
  if(!selfHit&&!vis.length)return"";
  const hasKids=!!cams.length||(statusFilts.size?sliceUnread(n.id):treeUnread(n.id));
  const op=hasKids&&(open.has(n.id)||(autoExpand()&&!!vis.length));
  let h=`<div class="n srv norec ${sel===n.id?"on":""}${sliceParentClass(n.id)}" style="--l:${l}"${treeRowPick(n.id)}${treeExpandMeta(n.id,"dom",hasKids)}>
    ${treeChevron(n.id,"dom",hasKids,op)}
    ${ic("norec")}<span class="nm">${locName(n)}</span>${treeTail({cnt:groupCntHtml(n.id,cams.length)})}</div>`;
  if(op)h+=vis.map(c=>scamrow(c,l+1,"norec:"+d.id)).join("")+treeMoreRow(n.id,l+1);
  return h;
}
function treeServers(){return scopedDomains().map(d=>drow(d)).join("")}
// Пункт «Опций» и раздел журнала в дереве
function optGo(id){sysSet(id);tabSet("gen");paint()}
// logGo — в разделе «Журнал: экран, панель слева и поле в шапке»
let optLastQ="";
function treeOpts(){const q=qval();if(q!==optLastQ){optLastQ=q;if(app==="sys")queueMicrotask(sysUI)}
  // Группы как у Axxon One: «Рабочее место», «Домен», затем «Лицензии». Поиск ищет и в опциях страницы: число — сколько опций нашлось
  return OPT_GROUPS.map(g=>{const rows=sysOpts.filter(o=>o.g===g.id).map(o=>{const hits=optPageHits(o,q).length,own=matchesText(q,o.n,o.kw||"");
      if(q&&!own&&!hits)return"";
      return`<div class="n ${sys===o.id?"on":""}" data-go="opt:${o.id}" ${onEv("click",["optGo",o.id])}><span class="tw"></span><span class="ici">${lu(o.i)}</span><span class="nm">${hlText(o.n,q)}</span>${q&&!own&&hits?`<span class="op-tcnt" data-tip="${escHtml(i18n("Найдено опций"))}">${hits}</span>`:""}</div>`}).join("");
    return rows?`${g.id==="lic"?"":`<div class="op-tg">${i18n(g.n)}</div>`}${rows}`:""}).join("")||`<div class="n n-more"><span class="tw"></span><span class="nm sub">${i18n("Ничего не найдено")}</span></div>`}
// treeLog — в разделе «Журнал: экран, панель слева и поле в шапке»

// ── Что видно в срезе ─────────────────────────────────────────────────────
// В какой срез попадает объект. treeKind знает три рода — камеры, ACFA и
// службы; срез «Все» берёт их все, остальные по одному, а срез «Серверы»
// показывает не устройства, а состав сервера.
function inSlice(n){
  if(slice==="arch")return n.type==="archive"||n.type==="vol"||(handOf(n,"server")&&!isUnallocated(n.id));
  if(slice==="det")return handCam(n)||handOf(n,"det");
  const k=treeKind(n);
  if(!k)return false;
  if(slice==="cam")return k==="cam";
  if(slice==="acfa")return k==="acfa";
  // «Все» — всё, что живёт на сервере: камеры в его архивах и службы.
  // «Серверы» — опись самого сервера, камеры туда не разворачиваются.
  return slice==="all"?(k==="cam"||k==="sys"):k==="sys";
}
function selfInView(n){
  if(handOf(n,"domain")||n.type==="unalloc"||handOf(n,"folder"))return false;
  // «Детекторы» при статусе: статус у детектора, камера показана только ради своих детекторов
  if(slice==="det"&&handCam(n)&&statusFilts.size)return false;
  // Встроенное хранилище — дочерняя строка камеры или канала регистратора:
  // видно, у кого есть карта памяти или диск, без захода в карточку.
  return matchesDomain(n)&&inSlice(n)&&matchesType(n)&&matchesStatus(n);
}
function filtKey(){return[...typeFilts].sort().join(",")+"|"+[...searchFields].sort().join(",")+"|"+[...statusFilts].sort().join(",")+"|"+strictIdSearch+"|"+domainFilter}
function hasTreeIn(n){
  if(treeHidQ(n))return false;
  const key=slice+"|"+group()+"|"+filtKey()+"|"+n.id;if(treeMatchCache.has(key))return treeMatchCache.get(key);
  // Встроенный детектор работает на камере и стоит под ней; серверный — под GPU и в срезе «Детекторы»
  if(handOf(n,"det")&&slice!=="det")return!!n.builtin&&(slice==="all"||slice==="cam")&&matchesDomain(n)&&matchesStatus(n)&&matchesType(n);
  const hit=selfInView(n)||kids(n).some(hasTreeIn);
  treeMatchCache.set(key,hit);return hit;
}
// Прототип 65: регистратор в папке показывает только камеры этой папки; камера, чей регистратор лежит в той же папке,
// стоит под ним, а не второй строкой
function ipsTreeKids(n,ctx,k){
  if(!handOf(n,"ipsrv")||!ctx||!String(ctx).startsWith("f:"))return k;
  const f=folderById(String(ctx).slice(2));if(!f)return k;
  // Камера этой папки стоит здесь. Камера другой папки стоит там, поэтому здесь её нет.
  // Камера без своей папки других мест не имеет: она остаётся под регистратором, иначе пропадёт из дерева
  return k.filter(d=>!handCam(d)||f.items.includes(d.id)||!foldersOfDevice(d.id).length);
}
function ipsUnderOwnerIn(d,f){if(!handCam(d))return false;const o=ipsrvOwnerNode(d);return!!o&&f.items.includes(o.id)}
// Внешний распознаватель и мультикамерный трекер — объекты среза «Детекторы», в дереве оборудования их нет (F63)
function treeKids(n){return(n.devices||[]).filter(d=>(!handOf(d,"det")||d.builtin)&&!detSrvObj(d)&&hasTreeIn(d))}
// Число объектов среза под каждым родителем, независимо от раскрытия ветвей.
// Set не даёт считать объект дважды при нескольких вхождениях в папки.
const sliceBranchCounts=new Map();
function hasSliceContext(){return["cam","acfa","arch","det"].includes(slice)}
function sliceParentCount(id){return sliceBranchCounts.get(id)?.size||0}
function sliceParentClass(id){return hasSliceContext()&&!sliceParentCount(id)&&!sliceUnread(id)?" n-slice-empty":""}
function retainEmptySliceParents(){return hasSliceContext()&&!qval()&&!typeFilts.size&&!statusFilts.size}
function detSliceHit(n,p,q){return(handOf(n,"det")||detSrvObj(n))&&(matchesSearch(n,q)||(handCam(p)&&matchesSearch(p,q)))}
function prepareSliceBranches(){
  sliceBranchCounts.clear();
  if(!hasSliceContext())return;
  const q=qval();
  const add=(id,target)=>{if(!id)return;if(!sliceBranchCounts.has(id))sliceBranchCounts.set(id,new Set());sliceBranchCounts.get(id).add(target)};
  walkSliceObjects((n,p)=>{
    if(slice==="arch"){
      if(n.type!=="archive"||!matchesStatus(n)||!matchesSearch(n,q))return;
      add(archDomainId(n),n.id);add(n.server,n.id);return;
    }
    if(typeIn(n,["domain","server","unalloc","folder"]))return;
    if(slice==="det"?!matchesStatus(n)||!detSliceHit(n,p,q):!selfInView(n)||!matchesSearch(n,q))return;
    const ancestry=path(n.id),camera=ancestry.find(x=>handCam(x)),sv=cameraTreeServer(n.id);
    add(deviceDomain(n.id)||domainOf(sv?.id)?.id,n.id);add(sv?.id,n.id);
    ancestry.slice(0,-1).forEach(parent=>add(parent.id,n.id));
    const own=treeFoldersOf(n.id);
    own.forEach(f=>folderPath(f.id).forEach(parent=>add(parent.id,n.id)));
    if(!own.length)add(nofolderId(deviceDomain(n.id)),n.id);
    if(camera){if(isRecording(camera))add(camera.arch,n.id);else if(!camera._row||camera._nr)add(norecId(deviceDomain(camera.id)),n.id)}
  });
  if(slice==="cam")servers.forEach(s=>gpuCameras(s.id).forEach(({cam})=>{
    if(selfInView(cam)&&matchesSearch(cam,q))add(gpuId(s.id),cam.id);
  }));
}
function vis(n,q){
  if(handOf(n,"det")&&slice!=="det")return false;
  const key=slice+"|"+group()+"|"+filtKey()+"|"+q+"|"+n.id;if(searchMatchCache.has(key))return searchMatchCache.get(key);
  const hit=selfInView(n)&&matchesSearch(n,q)||kids(n).some(k=>vis(k,q));
  searchMatchCache.set(key,hit);return hit;
}
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({archGroupOpen,archGroupPick,archUnlinkedMore,optGo,vis:function(...a){return vis.apply(this,a)}});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,detSrvObj,domainFilter,group,i18n,ic,ict,isLaySlice,layBranch,layNode,layReach,locName,lu,onEv,onReg,open,
  OPT_GROUPS,searchFields,searchMatchCache,sel,slice,sliceLayoutOf,statusFilts,strictIdSearch,sys,sysOpts,sysSet,tab,
  tabSet,treeMatchCache,treeQ,treeRenameId,typeFilts} from "./boot.js";
import {API,can,domains,handCam,handOf,handScreen,INFRA_SCREENS,KINDS,LIM,servers,typeIn,
  unitRec} from "./data-kinds.js";
import {archAdd,hwDone,problemText,treeHidQ} from "./schema-forms.js";
import {arch,archCameras,archCamIds,archDomainId,archIconKey,archKindLabel,DEVICE_DOMAIN,deviceDomain,devicePool,
  domainArchives,domainFolders,folderById,folderPath,foldersOfDevice,gpuCameras,gpuId,gpuNode,isRecording,
  matchesDomain,nofolderId,nofolderNode,scopedDomains,serverArchives,treeFolderNodes,treeFoldersOf,treeHidQIn,
  unfolderedDevices,unrecordedCameras} from "./system-model.js";
import {cam,cameraTreeServer,DET_TYPES,domainOf,find,findMemo,ipsrvOwnerNode,isUnallocated,kids,norecId,norecList,
  norecNode,path,srv,walk,walkAll} from "./automation-server.js";
import {canToggleEnabled,isSvc,matchesStatus,matchesType,nodeStatus,treeKind} from "./net-poll.js";
import {autoExpand,displayNameHtml,escHtml,hasActiveFilters,hlText,matchesSearch,matchesText,qval,toast,
  walkSliceObjects} from "./nav-toasts.js";
import {filtDoneAll,filtHintPaint,fs,groupCntHtml,pick,renderTree,renderTreeSoon,sliceUnread,treeBr,treeCount,
  treeFlat,treeLayout,treeLoad,treeMoreRow,treeTail,treeUnread} from "./tree.js";
import {drow,nrow,rowOn,svcrow,treeChevron,treeCntHtml,treeExpandMeta,treeNameCell,treeRowIcon,treeRowMeta,
  treeRowPick,treeStatusSlot} from "./tree-rows.js";
import {treeCtxAttr} from "./tree-menu.js";
import {archTbl} from "./arch-table.js";
import {gear} from "./card-tabs.js";
import {plural,resetPage} from "./pager.js";
import {lan,lanDomainOf,lanRepaint} from "./tables.js";
import {camDetectors} from "./folders.js";
import {dw,DW_SUBC,DW_SUBN,dwHasSubs,dwLoaded,dwSubsEnsure,dwSubUnits,treeDetKinds} from "./detectors.js";
import {lanTabOpen} from "./server-props.js";
import {optPageHits,sysUI} from "./system-pages.js";
import {wizd} from "./journal.js";
import {devEventMine,devSearchCheckEnd,wizFoundRow} from "./found-filter.js";
import {edgeStorage} from "./storage.js";
import {renderDeviceWizard} from "./add-wizard.js";
import {paint} from "./paint.js";
export {archDomDone,archDomDoneSet,archDomLoad,archDomRead,archGroupOpen,archGroupPick,archGroupRow,archNoLink,
  archSliceOpen,archTreeRow,archUnlinked,archUnlinkedAsked,archUnlinkedMore,archUnlinkedMoreRow,archUnlinkedRead,
  archUnlinkedRow,arow,AS_NOREC,candRow,detSliceHit,dfrow,discOnEvent,discStart,domainTreeDeviceCount,dwSubLite,
  dwTreeDet,dwTreeSubRow,filtKey,folderCount,folderDeviceIds,folderHasTreeIn,found,FOUND_KEEP,foundAll,foundId,
  foundNode,foundRowById,foundSeeded,foundSeededSet,frow,gcamrow,gdetrow,gpurow,groupCamsByIpsrv,hasSliceContext,
  hasTreeIn,inSlice,ipsTreeKids,ipsUnderOwnerIn,LAY_FIND_MAX,layDomRow,layFind,layFindSync,layFs,layFsKey,layHit,
  layKidsHtml,layKinds,layRowHtml,nfrow,norow,nvrrow,optGo,optLastQ,prepareSliceBranches,recordedCameraAny,
  recordedCameraRows,retainEmptySliceParents,scamrow,seedFound,selfInView,serverOtherDevices,sliceBranchCounts,
  sliceBranchRow,sliceParentClass,sliceParentCount,svcgroupId,svcsrow,treeArchives,treeDetectors,treeDev,treeHw,
  treeKids,treeLay,treeOpts,treeServers,vis};
