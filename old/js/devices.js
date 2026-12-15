// ── Вкладка «Устройства» сервера и домена (F58, F61): все устройства одной таблицей, отбор — как в «Применить к…» ──
// Блок отбора — scopeBlockHtml, общий с окном «Применить к…»: «Показать все N или уточните», строки типов, серверов, производителей, моделей
function lanSrvTab(n){return!!n&&handOf(n,"server")&&!isUnallocated(n.id)}
function lanFacetTab(n){return lanSrvTab(n)||lanIsDomain(n)}
const LAN_REC_LAB={here:"Пишут сюда",free:"Без записи",other:"Пишут в другое"};
const LAN_BIND_LAB={here:"В папке",free:"Без папки",other:"В другом домене",none:"Нет в системе"};
function lanDims(n){
  const d=[["type","типы",r=>r.tlab]];
  if(lanIsDomain(n))d.push(["srv","серверы",r=>r.srvName]);
  d.push(["vendor","производители",r=>r.vendor||""],["model","модели",r=>r.model||""],["state","состояние",r=>r.stateWord,i18n]);
  d.push(lanIsPlace(n)?["bind","расположение",r=>r.bindLab,i18n]:["rec","запись",r=>r.recLab,i18n]);
  return d;
}
// Значения строки для отбора. У камер запись считается по применённому состоянию, у остального оборудования записи нет
function lanFacetVals(n,r){
  const nd=r.node;
  r.tlab=i18n(handOf(nd,"ipsrv")&&nd.subtype==="nvr"?"Регистратор":LB[r.type]||r.type);
  r.srvName=nd?(handOf(nd,"server")?locName(nd):serverNameOf(nd)):"";
  r.stateWord=nd?periphStateWord(nd):"нет в системе";
  r.recLab=!lanIsPlace(n)&&nd&&handCam(nd)?LAN_REC_LAB[r.fbind||r.bind]||"":"";
  r.bindLab=lanIsPlace(n)&&r.type!=="server"?LAN_BIND_LAB[r.fbind||r.bind]||"":"";
}
// Модели — только выбранного производителя: смена или снятие производителя снимает и модель
function lanFacetSet(d,v){
  lan.vf={...lan.vf,[d]:lan.vf[d]===v?"":v,...(d==="vendor"?{model:""}:{})};
  lan.sel.clear();resetPage("lan:"+lan.owner);gear();
}
function lanFacetMore(d){lan.vmore.add(d);gear()}
function lanFacetClear(){lan.vf={};lan.sel.clear();resetPage("lan:"+lan.owner);gear()}
function lanFacetOn(){return Object.values(lan.vf).some(Boolean)}
function lanReset(){lan.q="";lan.chip="all";lan.vf={};lan.sel.clear();resetPage("lan:"+lan.owner);gear()}
// Оборудование сервера и домена читаем один раз: IP-серверы, источники событий, СКУД, пульты — страницами по курсору
const lanDevRead=new Map();   // id сервера или домена → "busy" | "done"
// Строка дерева короткая: свойства (производитель, модель) берём из прочитанного объекта
function lanPrime(us){us.forEach(u=>{if(u.properties&&!unitProps.has(u.uid))unitProps.set(u.uid,u.properties)})}
function lanDevEnsure(n){
  if(lanIsDomain(n))return lanDomPage(n,false);
  if(lanDevRead.has(n.id))return;
  lanDevRead.set(n.id,"busy");
  Promise.all(LAN_HW.map(kind=>unitsAll({serverId:n.id,kind})))
    .then(async rs=>{
      lanPrime(rs.flat());hwAddUnits(rs.flat());
      // Источники под IP-серверами сервера: у них свой сервер — через родителя
      const ips=lanIpsrvs(n).map(d=>d.id),us=(await Promise.all(ips.map(id=>unitsAll({parentId:id,kind:"eventsrc"})))).flat();
      lanPrime(us);hwAddUnits(us);
    })
    .then(()=>{lanDevRead.set(n.id,"done");if(app==="hw"&&sel===n.id&&lanTabOpen(n))gear()},e=>{lanDevRead.delete(n.id);toast(problemText(e))});
}
// Домен: в большом домене сотни тысяч камер — читаем страницами по курсору, по странице каждого вида за раз; «Прочитать ещё» берёт следующие
const lanDomRead=new Map();   // id домена → {busy, kinds: {вид: {cursor, done}}}
function lanDomState(n){let st=lanDomRead.get(n.id);if(!st){st={busy:false,kinds:{}};lanDomRead.set(n.id,st)}return st}
function lanDomDone(n){const st=lanDomState(n);return["camera",...LAN_HW].filter(k=>KINDS.has(k)).every(k=>st.kinds[k]?.done)}
// Страница чтения домена на вкладке «Устройства»: своя, не предел выбора selectMax
const LAN_DOM_PAGE=250;
function lanDomPage(n,more){
  const st=lanDomState(n);
  if(st.busy||(!more&&Object.keys(st.kinds).length&&!st.failed))return;
  st.busy=true;st.failed=false;
  const kinds=[...LAN_HW,"camera"].filter(k=>KINDS.has(k)&&!st.kinds[k]?.done);
  (async()=>{
    // Родители раньше детей: оборудование, затем камеры
    for(const kind of kinds){
      const s=st.kinds[kind]||(st.kinds[kind]={cursor:null,done:false});
      const r=await API.get("/units",{limit:LAN_DOM_PAGE,domainId:n.id,kind,cursor:s.cursor});
      if(r.unavailable?.length)st.gone=true;
      await hwEnsure(r.items.map(x=>x.parentId).filter(Boolean));
      lanPrime(r.items);hwAddUnits(r.items);
      // Отдать кадр между видами: разбор страницы не складывается в одну долгую задачу
      await new Promise(res=>setTimeout(res,0));
      s.cursor=r.nextCursor||null;s.done=!s.cursor;
    }
  })().then(()=>{st.busy=false;if(app==="hw"&&sel===n.id&&lanTabOpen(n))gear()},e=>{st.busy=false;st.failed=true;toast(problemText(e))});
}
function lanDomMore(){const n=find(lan.owner)?.n;if(n)lanDomPage(n,true)}
// Под таблицей домена: сколько прочитано и как дочитать
function lanDomNoteHtml(n){
  if(!lanIsDomain(n))return"";
  const st=lanDomState(n);
  return partTableHtml(st.gone)+lanDomMoreHtml(n,st);
}
function lanDomMoreHtml(n,st){
  if(st.busy)return`<p class="sub lan-dom-note">${i18n("Консоль читает устройства домена…")}</p>`;
  if(lanDomDone(n)||!Object.keys(st.kinds).length)return"";
  return`<p class="sub lan-dom-note">${i18n("В домене больше устройств, чем прочитано. Счётчики и отбор считают прочитанные.")} <button type="button" class="lk" ${onEv("click",["lanDomMore"])}>${i18n("Прочитать ещё")}</button></p>`;
}
function lanIpsrvs(n){return allNodes().filter(x=>handOf(x,"ipsrv")&&srv(x.id)?.id===n.id)}
// На сервере без камер — ссылка в окно поиска с этим сервером и категорией IP-устройств
function lanNoCamHtml(n){
  if(!handOf(n,"server")||isUnallocated(n.id)||!can("startDiscovery"))return "";
  if(lanSysDevices(n).some(handCam))return "";
  return `<div class="lan-nocam">${lu("cctv")}<span>${i18n("На сервере нет камер.")}</span><button type="button" class="lk lk-act" ${onEv("click",["findCamsOnServer",n.id])}>${i18n("Найти камеры в сети")}</button></div>`;
}
function findCamsOnServer(sid){
  planOpen("search");
  if(!wizd||wizd.mode!=="device-add")return;
  if(wizd.searchServer===sid&&wizd.searchCat==="ip"&&wizd.devState!=="idle")return;
  wizd.searchCat="ip";
  if(wizd.devState==="idle"){wizd.searchServer=sid;refreshDeviceSearch();return}
  setDeviceSearchWhere("searchServer",sid);
}
function collectAcfaRows(server){
  const rows=[];
  function walkAcfa(list,depth){
    (list||[]).forEach(n=>{
      rows.push({id:n.id,name:n.name,short:n.short??"",type:LB[n.type]||n.type,addr:n.ip||"",online:n.online!==false,depth,ntype:n.type});
      walkAcfa(n.devices,depth+1);
    });
  }
  (server.devices||[]).forEach(d=>{
    if(handOf(d,"acfa")){rows.push({id:d.id,name:d.name,short:d.short??"",type:LB.acfa,addr:d.ip||"",online:d.online!==false,depth:0,ntype:"acfa"});walkAcfa(d.devices,1)}
  });
  return rows;
}
function acfaTableHtml(server){
  const filt=tblFilt.acfa,fields=["name","short","type","addr"],key="acfa:"+server.id;
  const filtering=Object.keys(filt).some(k=>!!(filt[k]&&String(filt[k]).trim()));
  const{rows,total}=pageGroups(key,collectAcfaRows(server).filter(r=>matchTbl(r,filt,fields)));
  const body=rows.length?rows.map(r=>{
    const dot=deviceStatusDotHtml(find(r.id)?.n,"i","dot");
    return `<div class="gtbl-r ${r.depth?"child":""}" ${onEv("click",["pick",`${r.id}`])}>
      <div><div class="nm-cell" style="${r.depth?"padding-left:12px":""}">${dot}<span>${ic(r.ntype)}</span> <span>${escHtml(i18n(r.name))}</span></div></div>
      <div>${escHtml(r.short)}</div><div>${escHtml(r.type)}</div><div>${escHtml(r.addr||"—")}</div>
    </div>`;
  }).join(""):`<div class="empty">${i18n("Нет записей для показа")}</div>`;
  return`<div id="acfaTbl"><div class="gtbl"><div class="gtbl-grid acfa">
    <div class="gtbl-h"><div>${i18n("Название")}</div><div>${i18n("Короткое имя")}</div><div>${i18n("Тип")}</div><div>${i18n("Адрес")}</div></div>
    <div class="gtbl-f">${[["name"],["short"],["type"],["addr"]].map(([k])=>`<div><input data-tf="acfa-${k}" value="${escHtml(filt[k]||"")}" placeholder="${i18n("Фильтр")}" ${onEv("input",["setTblFilt","acfa",`${k}`,onEv.value])}></div>`).join("")}</div>
    ${body}
  </div></div>
  <div class="tfoot">
    ${pagerHtml(key,total,"acfa","устройство|устройства|устройств")}
    <button type="button" class="btn s" ${onEv("click",["clearTblFilt","acfa"])} ${filtering?"":"disabled"}>${i18n("Сбросить фильтры")}</button>
  </div></div>`;
}
function unallocIpBtn(domainId){
  return `<button type="button" class="btn pri unalloc-ip" data-needs="kind:server/probe" ${onEv("click",onEv.stop,["openFindServerByIp",`${domainId}`])}>${ic("search")}<span>${i18n("Найти по адресу")}</span></button>`;
}
function unallocIpFoot(domainId){
  return `<div class="unalloc-foot">
    <p class="sub unalloc-hint">${i18n("Если нужных серверов нет в списке, найти их по адресам: списком, диапазоном или подсетью.")}</p>
    ${unallocIpBtn(domainId)}
  </div>`;
}
// Серверы из сети добавляют пачкой: по одному их приходилось бы щёлкать
// столько раз, сколько их нашлось, а находят их обычно все сразу.
const unallocPick={};
function unallocSel(did){return unallocPick[did]||(unallocPick[did]=new Set())}
function unallocKey(did){return"unal:"+did}
// Поиск здесь не просто прячет строки: «выбрать все» и «добавить все» работают
// по отбору, а не по всему найденному в сети. Иначе кнопка делала бы не то,
// что человек видит перед собой.
function unallocShown(did){
  return listFound({key:unallocKey(did),items:unallocDisplayList(did),text:r=>[r.name,r.ip]});
}
function unallocAddable(did){return unallocShown(did).filter(r=>!r.added)}
function unallocPicked(did){const set=unallocSel(did);return unallocAddable(did).filter(r=>set.has(r.id))}
function toggleUnallocPick(did,id,on){
  const set=unallocSel(did);
  if(on)set.add(id);else set.delete(id);
  redrawUnalloc(did);
}
function toggleUnallocAll(did,on){
  const set=unallocSel(did);set.clear();
  if(on)unallocAddable(did).forEach(r=>set.add(r.id));
  redrawUnalloc(did);
}
function redrawUnalloc(did){
  if(document.getElementById("wiz")?.classList.contains("open")&&wizd.mode==="server-add")wd();
  else paint();
}
function addUnallocServers(ids,did,sure){
  const list=ids.filter(id=>unallocAddable(did).some(r=>r.id===id));
  if(!list.length){toast("Ничего не выбрано");return}
  {const why=srvLicWhy(did,list.map(id=>servers.find(x=>x.id===id)));if(why){toast(why);return}}
  const knock=list.map(id=>servers.find(x=>x.id===id)).filter(x=>x?.fingerprint);
  if(knock.length&&!sure){askFingerprints(knock,()=>addUnallocServers(ids,did,true));return}
  serversAssign(list.map(id=>({s:servers.find(x=>x.id===id),domainId:did,allocated:true}))).then(res=>{
    res.done.forEach(placeInDomain);
    unallocSel(did).clear();
    const d=domainById(did),n=res.done.length;
    if(res.failed.length)toast(`${i18n("Добавлено серверов")}: ${n} · ${i18n("не добавлено")}: ${res.failed.length} — ${problemText(res.failed[0].code)}`);
    else toast(n===1?"Сервер добавлен в «"+locName(d)+"»":`Добавлено серверов: ${n}`);
    redrawUnalloc(did);
  }).catch(e=>toast(problemText(e)));
}
function addPickedUnalloc(did){addUnallocServers(unallocPicked(did).map(r=>r.id),did)}
function addAllUnalloc(did){closeTreeCtx();addUnallocServers(unallocAddable(did).map(r=>r.id),did)}
function unallocBulkBar(domainId){
  const add=unallocAddable(domainId),picked=unallocPicked(domainId).length;
  if(!add.length)return"";
  const whyA=srvLicWhy(domainId,add),whyP=picked?srvLicWhy(domainId,unallocPicked(domainId)):"";
  const all=picked===add.length;
  return`<div class="unalloc-bulk">
    <label class="unalloc-all"><input type="checkbox" ${all?"checked":""} ${onEv("change",["toggleUnallocAll",`${domainId}`,onEv.checked])}><span>${i18n("Выбрать все")}</span></label>
    <span style="flex:1"></span>
    <button type="button" class="btn s" ${onEv("click",["addPickedUnalloc",`${domainId}`])} ${picked&&!whyP?"":"disabled"}${whyP?` data-tip="${escHtml(whyP)}"`:""}>${i18n("Добавить выбранные")} (${picked})</button>
    <button type="button" class="btn pri s" ${whyA?`disabled data-tip="${escHtml(whyA)}"`:onEv("click",["addAllUnalloc",`${domainId}`])}>${i18n("Добавить все")} (${add.length})</button>
  </div>`;
}
function unallocServersHtml(domainId){
  const list=unallocDisplayList(domainId);
  const sel2=unallocSel(domainId);
  if(!list.length){
    return `<div class="unalloc-empty">
      <div class="unalloc-empty-msg">Серверы в сети не найдены</div>
      <p class="sub" style="margin:0;max-width:320px">Найдите сервер по IP-адресу и добавьте его в домен.</p>
      ${unallocIpBtn(domainId)}
    </div>`;
  }
  const key=unallocKey(domainId),how="unalloc:"+domainId,shown=unallocShown(domainId);
  const rows=pageSlice(key,shown).map(r=>{
    const addAct=`addToDomain('${r.id}','${domainId}')`;
    const rowClick=` ${onEv("click",["pick",`${r.id}`])}`;
    const btn=r.added
      ?`<span class="unalloc-added"><span class="unalloc-added-st">Добавлен</span><button type="button" class="btn s" ${onEv("click",onEv.stop,["goAddedServer",`${r.id}`])}>Перейти</button></span>`
      :(why=>`<button type="button" class="btn pri s" ${why?`disabled data-tip="${escHtml(why)}"`:onEv("click",onEv.stop,addAct)}>${i18n("Добавить в домен")}</button>`)(srvLicReason(domainId));
    const chk=r.added?`<span class="unalloc-chk"></span>`
      :`<span class="unalloc-chk"><input type="checkbox" aria-label="${escHtml(i18n("Выбрать")+" "+(r.ip||r.name))}" ${sel2.has(r.id)?"checked":""} ${onEv("click",onEv.stop)} ${onEv("change",["toggleUnallocPick",`${domainId}`,`${r.id}`,onEv.checked])}></span>`;
    return `<div class="it"${rowClick}>
    ${chk}
    <span>${ic("server")}</span>
    <span style="flex:1;min-width:0">${r.name}<small>${[r.ip,r.cls?i18n(r.cls==="camera"?"камера":"сервер"):""].filter(Boolean).join(" · ")}</small></span>
    ${btn}
  </div>`}).join("");
  const body=rows||`<p class="sub">${i18n("Ничего не найдено")}</p>`;
  return `${listSearchHtml(key,"Имя или IP сервера…",how)}${unallocBulkBar(domainId)}<div class="unalloc-scroll">${body}</div>`
    +(shown.length?`<div class="tfoot tfoot-flat">${pagerHtml(key,shown.length,how,"сервер|сервера|серверов")}</div>`:"")
    +unallocIpFoot(domainId);
}
function deviceFolderNote(id){
  const fs=foldersOfDevice(id);
  return fs.length?fs.map(f=>folderPathName(f.id)).join(", "):i18n("Без папки");
}
function folderOptionGroups(selected){
  return domains.map(d=>{
    const list=flatFolders().filter(f=>folderDomain(f.id)===d.id);
    if(!list.length)return"";
    return`<optgroup label="${escHtml(locName(d))}">${list.map(f=>`<option value="${f.id}" ${f.id===selected?"selected":""}>${escHtml(folderPathName(f.id))}</option>`).join("")}</optgroup>`;
  }).join("");
}
function addDeviceToFolder(fid,id){
  if(!fid||!id)return;
  folderAddDevice(fid,id);
  open.add(fid);treeMatchCache.clear();searchMatchCache.clear();
  setD(true);paint();
}
function removeDeviceFromFolder(fid,id){
  const f=folderById(fid);if(!f)return;
  f.items=f.items.filter(x=>x!==id);
  treeMatchCache.clear();searchMatchCache.clear();
  setD(true);paint();
}
// Выбор папки в списке: добавить и сбросить список к подсказке
function addDeviceToFolderPick(el,id){addDeviceToFolder(el.value,id);el.value=""}
// Подключение камеры — как в окне «Добавить устройства → По адресу»: производитель, модель, затем адрес.
// У производителя RTSP адрес — одно поле потока вместо IP и порта.
function camConnVal(n,l,v){return cardFldVal(l,cardFldOrig(l,v))}
// Пробел A36: у модели без адреса (виртуальная камера) нет IP и порта. Решают значения черновика карточки, а не записанные
// в объекте: выбрали другого производителя — поля появляются. Объект, у которого адрес уже есть, показывает его, пока модель не меняли
function cardNoAddr(n){
  const f=cardDraft&&cardDraft.id===n.id?cardDraft.fields:{},vendor=camConnVal(n,"Производитель",n.vendor||"");
  if(isRtspVendor(vendor)||!modelNoAddr({type:"camera",vendor,model:camConnVal(n,"Модель",n.model||"")}))return false;
  return!n.ip||!!(f["Производитель"]||f["Модель"]);
}
// Модель с адресом без адреса не создать: после смены производителя или модели адрес нужен, как у обычной камеры
function camAddrBlock(n){
  if(!n||n.type!=="camera"||cardNoAddr(n)||isRtspVendor(camConnVal(n,"Производитель",n.vendor||"")))return"";
  const f=cardDraft&&cardDraft.id===n.id?cardDraft.fields:{};
  return(f["Производитель"]||f["Модель"]||f["IP"])&&!String(camConnVal(n,"IP",n.ip||"")).trim()?"Укажите IP-адрес":"";
}
function camConnHtml(n){
  const vendor=camConnVal(n,"Производитель",n.vendor||""),model=camConnVal(n,"Модель",n.model||""),rtsp=isRtspVendor(vendor);
  // Пробел A36: у модели без адреса (виртуальная камера) полей адреса и порта нет; их место занято пустыми ячейками
  const noAddr=cardNoAddr(n);
  return `<div class="g cam-conn">
    <div><label>${i18n("Производитель")}</label>${comboVendorHtml(vendor,["camConnSet",`${n.id}`,"Производитель"],{inline:false,kind:nodeKind(n)})}</div>
    <div><label>${i18n("Модель")}</label><div class="inline-field">${comboModelHtml(vendor,model,["camConnSet",`${n.id}`,"Модель"],{inline:false,kind:nodeKind(n),ph:rtsp?i18n("Необязательно"):""})}${rtsp||noAddr?"":`<button type="button" class="btn s" data-tip="${i18n("Определить модель по данным подключения")}" ${onEv("click",["camConnDetect",`${n.id}`])}>${ic("search")} ${i18n("Определить")}</button>`}</div></div>
    ${rtsp?`<div class="cam-conn-full">${fldLbl("RTSP","RTSP",cardFldOrig("RTSP",""),"rtsp://адрес:554/поток")}</div>`
      :noAddr?""
      :`${fldLbl("IP","IP-адрес",n.ip||"","192.168.1.100")}${pfw(n,"port",fldLbl("Порт","Порт",n.port||80,"","number"))}`}
    ${fldLbl("Имя пользователя","Имя пользователя",n.user||"","Авто")}
    <div><label>${i18n("Пароль")}</label><div class="dev-pass-wrap"><input class="dev-pass-input" type="password" value="${escHtml(cardFldVal("Пароль",n.pass||"")??"")}" placeholder="****" data-df="Пароль" data-orig="${escHtml(n.pass||"")}" ${onEv("input",["cardFld",onEv.el])}>${devPassToggleBtn(false)}</div></div>
    ${fldRo("MAC",n.mac||"—")}
  </div>`;
}
// Поле карточки с подписью, которая отличается от ключа черновика (ключ «IP», подпись «IP-адрес»)
function fldLbl(k,l,v,ph,tp="text",ext=""){v=cardFldOrig(k,v);const d=cardFldVal(k,v);return `<div><label>${i18n(l)}</label><input type="${tp}" value="${escHtml(d??"")}" ${ph?`placeholder="${escHtml(ph)}"`:""} ${ext} data-df="${escHtml(k)}" data-orig="${escHtml(v??"")}" ${onEv("input",["cardFld",onEv.el])}></div>`}
function camConnSet(id,l,v){
  const n=find(id)?.n;if(!n)return;
  const orig=l==="Производитель"?n.vendor||"":l==="Модель"?n.model||"":"";
  setD(true);if(!cardDraft)return;
  if(String(v)===String(orig))delete cardDraft.fields[l];else cardDraft.fields[l]={from:orig,to:v};
  // Новый производитель — модель из его списка, как в окне добавления
  if(l==="Производитель"){const ms=catalogModels(nodeKind(n),v),cur=camConnVal(n,"Модель",n.model||"");
    if(!ms.includes(cur)){const m=ms[0]||"";if(m===(n.model||""))delete cardDraft.fields["Модель"];else cardDraft.fields["Модель"]={from:n.model||"",to:m}}}
  // Пробел A36: у выбранной модели адреса нет — введённые IP и порт в запрос не идут
  if(cardNoAddr(n)){delete cardDraft.fields["IP"];delete cardDraft.fields["Порт"]}
  gear();
}
function camConnDetect(id){
  const n=find(id)?.n;if(!n)return;
  const ip=camConnVal(n,"IP",n.ip||""),port=camConnVal(n,"Порт",n.port||80),vendor=camConnVal(n,"Производитель",n.vendor||"");
  if(!ip||!vendor){toast("Указать IP-адрес и производителя");return}
  // Вид камеры объявил опрос модели — ему и команда; иначе любому виду экрана камеры
  const pk=kindActionOn(nodeKind(n),"probe")?nodeKind(n):screenActionKind("camera","probe");
  if(!pk){toast("Система не может определить модель. Выбрать модель вручную");return}
  kindAction(pk,"probe",{ip,port:+port||80,vendor}).then(r=>{
    if(!r.model){toast("Модель не определена. Указать логин и пароль");return}
    camConnSet(id,"Модель",r.model);toast("Модель устройства определена");
  }).catch(e=>toast(problemText(e)));
}

// Вкладка «Подключение» камеры: карточки собирает formBase, раскладывает camGenLayout (у каждого варианта — своя)
// Вариант «Просмотр, затем правка»: значения — текстом, поля появляются по «Изменить» у блока.
// Правка идёт в тот же черновик карточки: «Добавить в план» закрывает поля, правку применяет «Применить» внизу; «Отменить» снимает правки блока
const csEdit=new Set();
const CS_SEC_FIELDS={ident:["Имя","Короткое имя"],conn:["Производитель","Модель","IP","Порт","RTSP","Имя пользователя","Пароль"],geo:["Широта","Долгота","Азимут"]};
// «Геолокация» камеры и регистратора — свойства записи lat, lon, azimuth: значения с сервера, правка — в черновик карточки,
// «Применить» пишет их через PATCH (CARD_FLD_PROP). Axxon One: GeoLocationLatitude, GeoLocationLongitude, GeoLocationAzimuth
function csGeoHtml(n){
  const val=(l,v)=>camConnVal(n,l,v),txt=v=>v===""||v==null?`<span class="cs-empty">—</span>`:escHtml(String(v));
  const lat=n.lat??"",lon=n.lon??"",az=n.azimuth??"";
  let h;
  if(!csEditOn(n.id,"geo")){const a=val("Азимут",az);
    h=card("Геолокация",csDl([["Широта",txt(val("Широта",lat)),csChanged("Широта")],["Долгота",txt(val("Долгота",lon)),csChanged("Долгота")],
      ["Азимут",a===""||a==null?txt(a):`${escHtml(String(a))}°`,csChanged("Азимут")]]));
  }else h=card("Геолокация",`<div class="g">${fldLbl("Широта","Широта",lat,"","number",'min="-90" max="90" step="any"')}${fldLbl("Долгота","Долгота",lon,"","number",'min="-180" max="180" step="any"')}${fldLbl("Азимут","Азимут, °",az,"","number",'min="0" max="360" step="any"')}</div>`);
  if(canWrite(n,"lat")&&csEditOn(n.id,"geo"))h=h.replace(/<\/div><\/div>$/,`<div class="geo-act"><button type="button" class="btn s" data-geo-open ${onEv("click",["camGeoMap",`${n.id}`])}>${i18n("Указать на карте")}</button></div></div></div>`);
  return csHead(csWrap("geo",h),csEditBtns(n,"geo"));
}
// ── «Указать на карте»: окно с картой для точки и азимута камеры (прототип 121) ──────────────────────────────────────────
// Карта — Leaflet 1.9.4 из assets/leaflet (CSP консоли: script-src 'self') и тайлы OpenStreetMap; скрипт грузится при первом открытии окна, а не при загрузке страницы.
// Щелчок ставит точку, ручка на конце стрелки задаёт азимут. «Готово» пишет широту, долготу и азимут в черновик карточки так
// же, как поля «Изменить»: дальше «Добавить в план». Нет сети, скрипт или тайлы не пришли — в окне текст вместо карты, поля
// карточки работают как раньше
const GEO_LEAFLET="assets/leaflet/leaflet";
const GEO_FALLBACK={lat:55.75,lon:37.62,zoom:12};
const GEO_ARROW_PX=64;
let geoMap=null,geoLib=null;
function geoLim(k){
  const p=KINDS.get("camera")?.schema?.properties?.[k],l=GEO_LIM[k];
  return[p?.minimum??l[0],p?.maximum??l[1]];
}
// Подключение Leaflet один раз; ошибка скрипта, сети или время ожидания — отказ
function geoLoadLib(){
  if(window.L&&window.L.map)return Promise.resolve(window.L);
  if(geoLib)return geoLib;
  geoLib=new Promise((ok,fail)=>{
    if(navigator.onLine===false){fail(new Error("offline"));return}
    const css=document.createElement("link");css.rel="stylesheet";css.href=GEO_LEAFLET+".min.css";document.head.append(css);
    const js=document.createElement("script"),to=setTimeout(()=>{js.remove();css.remove();fail(new Error("timeout"))},8000);
    js.src=GEO_LEAFLET+".min.js";
    js.onload=()=>{clearTimeout(to);if(window.L&&window.L.map)ok(window.L);else{js.remove();css.remove();fail(new Error("no L"))}};
    js.onerror=()=>{clearTimeout(to);js.remove();css.remove();fail(new Error("script"))};
    document.head.append(js);
  });
  // Отказ убирает теги: следующая попытка ставит их заново, а не копит
  geoLib.catch(()=>{geoLib=null});
  return geoLib;
}
// Откуда начать: точка камеры, иначе центр и масштаб страницы «Карты» домена, иначе Москва
function geoStart(n,lat,lon){
  if(Number.isFinite(lat)&&Number.isFinite(lon)&&!(lat===0&&lon===0))return{lat,lon,zoom:15};
  const dm=dwArcDomain(n.id),v=id=>{const st=SETTINGS.find(x=>x.id===id);try{return st&&dm?optVal(st,dm):undefined}catch(e){return undefined}};
  const m=/(-?\d+(?:\.\d+)?)\s*[,; ]\s*(-?\d+(?:\.\d+)?)/.exec(String(v("map.center")??"")),z=Number(v("map.zoom"));
  if(m&&Number.isFinite(+m[1])&&Number.isFinite(+m[2]))return{lat:+m[1],lon:+m[2],zoom:Number.isFinite(z)?z:GEO_FALLBACK.zoom};
  return{...GEO_FALLBACK};
}
function geoNum(s){const v=String(s??"").trim().replace(",",".");return v===""?NaN:Number(v)}
function geoAz(a){return((Math.round(a)%360)+360)%360}
function geoText(g){return g.lat==null?"—":`${g.lat.toFixed(6)}, ${g.lon.toFixed(6)} · ${g.az}°`}
function geoFootPaint(){
  const g=geoMap;if(!g)return;
  const t=document.getElementById("geoTxt"),ok=document.getElementById("geoOk");
  if(t)t.textContent=geoText(g);
  if(ok)ok.disabled=g.lat==null;
}
function camGeoMap(id){
  const n=find(id)?.n;if(!n||!canWrite(n,"lat"))return;
  if(geoMap){geoMap.seq++;try{geoMap.ctl?.abort()}catch(e){}}
  if(geoMap?.map){try{geoMap.map.remove()}catch(e){}}
  const lat=geoNum(cardFldVal("Широта",cardFldOrig("Широта",n.lat??""))),lon=geoNum(cardFldVal("Долгота",cardFldOrig("Долгота",n.lon??""))),
    az=geoNum(cardFldVal("Азимут",cardFldOrig("Азимут",n.azimuth??"")));
  const st=geoStart(n,lat,lon),has=Number.isFinite(lat)&&Number.isFinite(lon)&&!(lat===0&&lon===0);
  geoMap={id,start:st,lat:has?lat:null,lon:has?lon:null,az:Number.isFinite(az)?geoAz(az):0,map:null,seq:0,busy:false,ctl:null,lat0:has?lat:null,lon0:has?lon:null,az0:Number.isFinite(az)?geoAz(az):0};
  // Своё окно, а не #bmodal: рамка #bmodal гасит клики внутри (.stop на документе), и карта их не получила бы
  geoDlgOpen(`${i18n("Указать на карте")} — «${escHtml(locName(n))}»`,
    `<div class="geo-qw"><div class="geo-q"><input type="search" id="geoQ" autocomplete="off" placeholder="${escHtml(i18n("Адрес, город или страна"))}" aria-label="${escHtml(i18n("Адрес, город или страна"))}" ${onEv("keydown",["geoQKey",onEv.event])}><button type="button" class="btn" id="geoFind" ${onEv("click",["geoSearch"])}>${i18n("Найти")}</button></div><div class="geo-res" id="geoRes" hidden></div></div>
     <div class="geo-map" id="geoMap" role="application" aria-label="${escHtml(i18n("Карта"))}"><div class="geo-off" id="geoOff" hidden>${i18n("Карта недоступна. Введите координаты в полях.")}</div></div>
     <p class="sub geo-hint">${i18n("Щелчок — точка. Тяните стрелку — азимут.")}</p>`,
    `<span class="geo-txt" id="geoTxt"></span><span class="tfoot-gap"></span><button type="button" class="btn" ${onEv("click",["camGeoCancel"])}>${i18n("Отмена")}</button><button type="button" class="btn pri" id="geoOk" ${onEv("click",["camGeoDone"])}>${i18n("Готово")}</button>`);
  geoFootPaint();
  document.getElementById("geoQ")?.focus();
  const g=geoMap;
  geoLoadLib().then(L=>{if(geoMap===g&&document.getElementById("geoMap"))geoMapInit(L,g)}).catch(()=>{if(geoMap===g)geoOff()});
}
function geoOff(){
  const o=document.getElementById("geoOff");if(o)o.hidden=false;
  if(geoMap?.map){try{geoMap.map.remove()}catch(e){}geoMap.map=null}
}
function geoMapInit(L,g){
  const el=document.getElementById("geoMap");
  try{
    const map=L.map(el,{center:[g.start.lat,g.start.lon],zoom:g.start.zoom,minZoom:2,maxZoom:19});
    g.map=map;
    let loaded=0,failed=0;
    const tiles=L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'}).addTo(map);
    tiles.on("tileload",()=>{loaded++});
    tiles.on("tileerror",()=>{failed++;if(!loaded&&failed>=3&&geoMap===g)geoOff()});
    // Цвета берутся из токенов страницы: атрибуты SVG Leaflet не читают var()
    const cs=getComputedStyle(document.documentElement),tok=(k,fb)=>cs.getPropertyValue(k).trim()||fb,
      acc=tok("--one-accent","currentColor"),on=tok("--one-accent-on","Canvas");
    const dot=L.circleMarker([0,0],{radius:7,color:on,weight:2,fillColor:acc,fillOpacity:1,interactive:false}),
      line=L.polyline([[0,0],[0,0]],{color:acc,weight:3,interactive:false}),
      handle=L.marker([0,0],{draggable:true,keyboard:false,icon:L.divIcon({className:"geo-handle",html:"",iconSize:[16,16],iconAnchor:[8,8]})});
    const arrowEnd=()=>{const p=map.latLngToLayerPoint([g.lat,g.lon]),r=g.az*Math.PI/180;return map.layerPointToLatLng(L.point(p.x+GEO_ARROW_PX*Math.sin(r),p.y-GEO_ARROW_PX*Math.cos(r)))};
    const draw=()=>{
      if(g.lat==null)return;
      dot.setLatLng([g.lat,g.lon]);const e=arrowEnd();line.setLatLngs([[g.lat,g.lon],e]);handle.setLatLng(e);
    };
    const put=(la,lo)=>{
      const [a0,a1]=geoLim("lat"),[o0,o1]=geoLim("lon");
      g.lat=Math.min(a1,Math.max(a0,la));g.lon=lo>=o0&&lo<=o1?lo:Math.min(o1,Math.max(o0,((lo+540)%360)-180));
      if(!map.hasLayer(dot)){dot.addTo(map);line.addTo(map);handle.addTo(map)}
      draw();geoFootPaint();
    };
    g.put=put;
    map.on("click",e=>put(e.latlng.lat,e.latlng.lng));
    map.on("zoomend",draw);
    handle.on("drag",e=>{
      const p=map.latLngToLayerPoint([g.lat,g.lon]),h=map.latLngToLayerPoint(e.target.getLatLng());
      if(h.x===p.x&&h.y===p.y)return;
      g.az=geoAz(Math.atan2(h.x-p.x,p.y-h.y)*180/Math.PI);
      line.setLatLngs([[g.lat,g.lon],e.target.getLatLng()]);geoFootPaint();
    });
    handle.on("dragend",draw);
    if(g.lat!=null)put(g.lat,g.lon);
    setTimeout(()=>{if(geoMap===g&&g.map)map.invalidateSize()},50);
  }catch(e){geoOff()}
}
function geoDlgOpen(title,body,foot){
  document.getElementById("geodlgT").innerHTML=title;
  document.getElementById("geodlgB").innerHTML=body;
  document.getElementById("geodlgF").innerHTML=foot;
  document.getElementById("geodlg").classList.add("open");
}
// Поиск места: Nominatim (OpenStreetMap), только по Enter или кнопке «Найти» — не при наборе, как требует политика сервиса.
// Строка вида «55.75, 37.62» — координаты: точка ставится без запроса
function geoResShow(html){const r=document.getElementById("geoRes");if(!r)return;r.innerHTML=html;r.hidden=!html}
function geoResOpen(){const r=document.getElementById("geoRes");return!!r&&!r.hidden}
function geoQKey(ev){
  if(ev.key==="Enter"){ev.preventDefault();geoSearch()}
  else if(ev.key==="Escape"&&geoResOpen()){ev.preventDefault();ev.stopPropagation();geoResShow("")}
}
// Куда переместить карту и где поставить точку; азимут остаётся
function geoGo(lat,lon,bbox){
  const g=geoMap;if(!g)return;
  const [a0,a1]=geoLim("lat"),[o0,o1]=geoLim("lon");
  if(!(lat>=a0&&lat<=a1&&lon>=o0&&lon<=o1))return;
  if(g.map){
    if(bbox)g.map.fitBounds([[bbox[0],bbox[2]],[bbox[1],bbox[3]]],{maxZoom:17});else g.map.setView([lat,lon],17);
    g.put(lat,lon);
  }else{g.lat=lat;g.lon=lon;geoFootPaint()}
}
function geoBusy(g,on){
  g.busy=on;const b=document.getElementById("geoFind");if(b){if(on)b.setAttribute("aria-busy","true");else b.removeAttribute("aria-busy")}
}
async function geoSearch(){
  const g=geoMap,q=(document.getElementById("geoQ")?.value||"").trim();if(!g||!q||g.busy)return;
  const m=/^(-?\d+(?:[.,]\d+)?)\s*[,; ]\s*(-?\d+(?:[.,]\d+)?)$/.exec(q);
  if(m){
    const la=geoNum(m[1]),lo=geoNum(m[2]),[a0,a1]=geoLim("lat"),[o0,o1]=geoLim("lon");
    if(!(la>=a0&&la<=a1&&lo>=o0&&lo<=o1)){geoResShow(`<div class="geo-msg">${i18n("Координаты вне допустимых пределов.")}</div>`);return}
    geoResShow("");geoGo(la,lo);return;
  }
  const at=`<div class="sub geo-at">${i18n("Поиск: Nominatim / OpenStreetMap")}</div>`;
  // Ответ записи не меняет окно, если оно закрыто или открыто заново (seq), и не идёт параллельно с другим запросом (busy)
  const seq=++g.seq,ctl=g.ctl=new AbortController(),to=setTimeout(()=>ctl.abort(),8000);
  geoBusy(g,true);
  let rows;
  try{
    const r=await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&accept-language=${uiLang==="en"?"en":"ru"}&q=${encodeURIComponent(q)}`,{signal:ctl.signal});
    if(!r.ok)throw new Error(String(r.status));
    rows=await r.json();
  }catch(e){
    clearTimeout(to);
    if(geoMap===g&&g.seq===seq){geoBusy(g,false);geoResShow(`<div class="geo-msg">${i18n("Поиск недоступен. Найдите место на карте.")}</div>`)}
    return;
  }
  clearTimeout(to);
  if(geoMap!==g||g.seq!==seq)return;
  geoBusy(g,false);
  rows=(Array.isArray(rows)?rows:[]).filter(x=>Number.isFinite(+x.lat)&&Number.isFinite(+x.lon)).slice(0,5);
  if(!rows.length){geoResShow(`<div class="geo-msg">${i18n("Ничего не найдено.")}</div>${at}`);return}
  g.found=rows;
  geoResShow(rows.map((x,i)=>`<button type="button" class="geo-ri" ${onEv("click",["geoPick",i])} ${onEv("keydown",["geoResKey",onEv.event])}>${escHtml(x.display_name||"")}</button>`).join("")+at);
}
// Esc на варианте закрывает только список и возвращает фокус в поле поиска
function geoResKey(ev){
  if(ev.key==="Escape"){ev.preventDefault();ev.stopPropagation();geoResShow("");document.getElementById("geoQ")?.focus()}
}
function geoPick(i){
  const x=geoMap?.found?.[i];if(!x)return;
  const bb=Array.isArray(x.boundingbox)&&x.boundingbox.length===4?x.boundingbox.map(Number):null;
  geoResShow("");geoGo(+x.lat,+x.lon,bb&&bb.every(Number.isFinite)?bb:null);
  document.getElementById("geoQ")?.focus();
}
function camGeoClose(){
  const g=geoMap;geoMap=null;
  if(g){g.seq++;try{g.ctl?.abort()}catch(e){}}
  if(g?.map){try{g.map.remove()}catch(e){}g.map=null}
  document.getElementById("geodlg")?.classList.remove("open");
  const b=document.getElementById("geodlgB");if(b)b.innerHTML="";
}
function geoRefocus(){setTimeout(()=>document.querySelector("#main [data-geo-open]")?.focus(),30)}
function camGeoCancel(){if(document.getElementById("geodlg")?.classList.contains("open")){camGeoClose();geoRefocus()}}
// Три значения идут в черновик, как после ввода в поле. Сравнение — по числам: точка, которую не сдвинули, и значение,
// равное исходному, ничего не пишут и снимают строку правки; ничего не изменилось — черновик не трогается
function camGeoDone(){
  const g=geoMap,n=g&&find(g.id)?.n;
  if(!g||!n||g.lat==null){camGeoClose();geoRefocus();return}
  const moved=g.lat!==g.lat0||g.lon!==g.lon0,want=[];
  if(g.lat!==g.lat0)want.push(["Широта",g.lat.toFixed(6)]);
  if(g.lon!==g.lon0)want.push(["Долгота",g.lon.toFixed(6)]);
  if(moved||g.az!==g.az0)want.push(["Азимут",String(g.az)]);
  // Что изменится в черновике: строка правки появится, сменится или уйдёт
  const plan=want.map(([l,v])=>{
    const orig=String(cardFldOrig(l,n[CARD_FLD_PROP[l]]??"")??""),had=cardDraft&&cardDraft.id===n.id?cardDraft.fields[l]:null;
    const same=orig.trim()!==""&&geoNum(orig)===geoNum(v);
    return{l,v,orig,act:same?(had?"drop":""):(!had||had.to!==v?"set":"")};
  }).filter(x=>x.act);
  const touched=plan.length>0;
  if(touched){
    setD(true);
    if(cardDraft&&cardDraft.id===n.id)plan.forEach(x=>{if(x.act==="drop")delete cardDraft.fields[x.l];else cardDraft.fields[x.l]={from:x.orig,to:x.v}});
  }
  camGeoClose();
  if(touched)gear();
  geoRefocus();
}
function csEditOn(id,k){return csEdit.has(id+":"+k)}
// Фокус: после «Изменить» — первое поле блока (поле ввода, список, переключатель), после закрытия — кнопка «Изменить»
function csSecOf(k){return k.startsWith("blk:")?k.split(":").slice(2).join(":"):k}
function csFocus(k,on){
  const el=document.querySelector(`#main [data-sec="${CSS.escape(csSecOf(k))}"]`);if(!el)return;
  const f=on?[...el.querySelectorAll('input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[role=switch][tabindex="0"]')]
    .find(c=>!c.closest(".cs-acts,.ch")&&!(c.matches("input")&&csSearchInput(c))&&c.getClientRects().length>0):el.querySelector(":scope>.ch .cs-acts button");
  f?.focus();
}
// Блок меняет высоту плавно: поля появляются и уходят без скачка, блоки ниже съезжают следом. prefers-reduced-motion — без движения
function csAnim(k,paint){
  const q=`#main [data-sec="${CSS.escape(csSecOf(k))}"]`,el0=document.querySelector(q),h0=el0?el0.getBoundingClientRect().height:0;
  paint();
  const el=document.querySelector(q);if(!el||!h0||!el.animate||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  const h1=el.getBoundingClientRect().height;if(Math.abs(h1-h0)<2)return;
  el.style.overflow="hidden";
  const a=el.animate([{height:h0+"px"},{height:h1+"px"}],{duration:220,easing:"cubic-bezier(.2,.7,.3,1)"});
  const body=el.querySelector(":scope>.cs-body,:scope>.cb");body?.animate([{opacity:0},{opacity:1}],{duration:200,easing:"ease-out"});
  a.onfinish=a.oncancel=()=>{el.style.overflow=""};
}
// «Размещение и тревоги» меняет метки и тревоги объекта сразу (черновик карточки): «Отменить» возвращает их по снимку
const csPlaceSnap=new Map();
// Переключатели камеры в «Идентификации» (прототип 121) правятся только в режиме «Изменить»: снимок значений при входе,
// «Отменить» возвращает их, «Добавить в план» оставляет правку в черновике карточки
const csSwSnap=new Map();   // uid камеры → снимок
const CS_SW_XP=["streamsMode","edgeStorage"];
function csSwTake(id){
  const n=find(id)?.n;if(!n||csSwSnap.has(id))return;
  const x=n.xprops||{},kids={};
  (n.devices||[]).filter(d=>handOf(d,"mic")||handOf(d,"spk")).forEach(d=>{kids[d.id]={en:d.enabled,has:!!d.xprops&&"inputType" in d.xprops,it:d.xprops?.inputType}});
  csSwSnap.set(id,{t:new Set(),en:n.enabled,kids,xp:Object.fromEntries(CS_SW_XP.filter(f=>Object.prototype.hasOwnProperty.call(x,f)).map(f=>[f,x[f]]))});
}
// Микрофон и динамик: камера, у которой они в снимке
function csSwTouchKid(kid,pre){csSwSnap.forEach(sn=>{if(sn.kids[kid])sn.t.add(pre+kid)})}
function csSwRestore(id){
  const n=find(id)?.n,sn=csSwSnap.get(id);if(!n||!sn)return;
  const t=sn.t,was=n.enabled!==false,wasSend=handCam(n)&&drvSend(n);
  if(t.has("en")){if(sn.en===undefined)delete n.enabled;else n.enabled=sn.en}
  if(was!==(n.enabled!==false))ioChannelCascade(find(id),n.enabled!==false);
  (n.devices||[]).forEach(d=>{const k=sn.kids[d.id];if(!k)return;
    if(t.has("kid:"+d.id)){if(k.en===undefined)delete d.enabled;else d.enabled=k.en}
    if(t.has("it:"+d.id)&&d.xprops){if(k.has)d.xprops.inputType=k.it;else delete d.xprops.inputType}});
  const x=n.xprops||(n.xprops={});
  CS_SW_XP.forEach(f=>{if(!t.has("xp:"+f))return;if(f in sn.xp)x[f]=sn.xp[f];else delete x[f]});
  // «Отправлять настройки устройству» вернулось в «выключено»: открытые правки параметров устройства закрываются, как в cvModeSet
  if(wasSend&&!drvSend(n)){
    cardFn(n,"plan.sendOff")?.(id);
    Object.keys(drvSnap.get(id)||{}).forEach(g=>{if(drvGroupDev(n,g))drvEditCancel(id,g)});
    devDraftDrop(n);
  }
  applyFiltersFromState();
}
function csEditSet(id,k,on){
  if(k==="ident"){if(on)csSwTake(id);else csSwSnap.delete(id)}
  if(k==="ident")csIdentDrvEdit(id,on?"start":"done");
  if(k==="place"){const n=find(id)?.n;if(on&&n&&!csPlaceSnap.has(id))csPlaceSnap.set(id,cardClone({labels:n.labels,alarmKinds:n.alarmKinds}));else if(!on)csPlaceSnap.delete(id)}
  if(on)csEdit.add(id+":"+k);else csEdit.delete(id+":"+k);csAnim(k,gear);setTimeout(()=>csFocus(k,on),30)}
function csEditCancel(id,k){
  if(cardDraft&&cardDraft.id===id)(CS_SEC_FIELDS[k]||[]).forEach(l=>delete cardDraft.fields[l]);
  if(k==="ident"){csIdentDrvEdit(id,"cancel");csSwRestore(id)}
  const ps=k==="place"&&csPlaceSnap.get(id),pn=find(id)?.n;
  if(ps&&pn)["labels","alarmKinds"].forEach(f=>{if(ps[f]===undefined)delete pn[f];else pn[f]=ps[f]});
  setD(true);csEditSet(id,k,false);
}
function csChanged(l){return!!(cardDraft&&cardDraft.id===sel&&cardDraft.fields[l])}
// Правило 2 версии профиля: строка описания по подписи — поле профиля (метка pfa), когда описанию дали узел n
const CS_DL_F={"Короткое имя":"short","ID":"identifier","Производитель":"vendor","Модель":"model","IP-адрес и порт":"ip","RTSP":"rtspUrl",
  "Имя пользователя":"login","MAC":"mac","Метки серверов: где работает":"labels","Что считать тревогой":"alarmKinds"};
function csDl(rows,n){return`<dl class="cs-dl">${rows.map(([l,v,ch])=>`<div${n&&CS_DL_F[l]?pfa(n,CS_DL_F[l]):""}><dt>${i18n(l)}</dt><dd>${v}${ch?`<span class="cs-chg">${i18n("изменено")}</span>`:""}</dd></div>`).join("")}</dl>`}
function csHead(html,act){return html.replace(/^(<div class="card"[^>]*><div class="ch">[\s\S]*?)<\/div>/,(m,h)=>`${h}<span class="cs-acts">${act}</span></div>`)}
// Без patchUnit блоки только для просмотра: «Изменить» нет (запрос 195811Z, п. 1)
function csEditBtns(n,k){
  if(!can("patchUnit"))return"";
  return csEditOn(n.id,k)
    ?`<button type="button" class="btn s" ${onEv("click",["csEditCancel",`${n.id}`,`${k}`])}>${i18n("Отменить")}</button><button type="button" class="btn pri s" ${onEv("click",["csEditSet",`${n.id}`,`${k}`,false])}>${i18n("Добавить в план")}</button>`
    :`<button type="button" class="btn s" ${onEv("click",["csEditSet",`${n.id}`,`${k}`,true])}>${i18n("Изменить")}</button>`;
}
// Параметры драйвера в «Идентификации»: поля схемы объекта с блоком «Идентификация объекта» (DRV_IDENT). Они идут в тот
// же черновик, что и другие правки карточки: «Отменить» возвращает их, «Сбросить» — к значениям сервера
function csIdentDrv(n){return drvGroups(n,"gen").get(DRV_IDENT)||[]}
function csIdentDrvShown(n){return csIdentDrv(n).filter(([f,p])=>{const v=drvVal(n,f,p);return!(p.readOnly&&(v===""||v==null))})}
function csIdentDrvRows(n){
  return csIdentDrvShown(n).map(([f,p])=>{const t=sfText(p,drvVal(n,f,p));
    return[propLabel(p,f),t==="—"||t===""?`<span class="cs-empty">—</span>`:escHtml(t),drvChg(n,f)]});
}
function csIdentDrvFields(n){
  const fs=csIdentDrvShown(n);if(!fs.length)return"";
  return`<div class="g" style="margin-top:10px">${fs.map(([f,p])=>sfFieldHtml("drv",n.id,f,p,drvVal(n,f,p),{ro:!can("patchUnit")||sfReadOnly(p)})).join("")}</div>`;
}
// Снимок и итог правки этой группы — вместе с «Изменить», «Отменить», «Добавить в план» блока «Идентификация»
function csIdentDrvEdit(id,mode){
  const n=find(id)?.n;if(!drvOn(n))return;
  const g=DRV_IDENT,ss=drvSnap.get(id)||drvSnap.set(id,{}).get(id);
  if(mode==="start"){if(!ss[g])ss[g]=drvTake(n,g);return}
  if(!ss[g])return;
  if(mode==="cancel")drvPut(n,g,ss[g]);
  delete ss[g];setD(true);
}
// ── Окно регистратора (прототип 65): только параметры самого устройства ──────────────────────────────────────
// Как IP-сервер в Axxon One (doc 292019): идентификация, адрес и порт, учётные данные, прошивка и драйвер,
// обмен с устройством и «Отправлять настройки устройству». Признак есть только у регистратора: его камеры и каналы
// берут его от регистратора. Каждая камера регистратора — видеоканал (VideoChannel): её открывают в том же окне
// камеры, где адрес, модель и прошивка регистратора видны только для чтения. Вкладка «Каналы» — обзор каналов и
// групповые действия; настройки канала — в его окне.
// Параметры драйвера регистратора — схема объекта, как у камеры (drvSchema).
// Признак — свойство записи streamsMode регистратора (как у камеры, streamsModeOf). Переключатель пишет его в черновик
// карточки регистратора — один шаг patch регистратора. Его камерам режим ставит сервер (профиль vms.camera/1 1.12, запрос
// владельца 151202Z, п. 3): у камеры-канала streamsMode только для чтения. Поэтому шагов камер нет, а прежний черновик
// режима камеры консоль снимает. Выключение снимает и черновики настроек самих камер: их поля станут только для чтения
function ipsSendOn(o){return!isRtspVendor(o.vendor||"")&&streamsModeOf(o)==="console"}
function ipsModeWrite(o,mode){streamsModeWrite(o,mode);ipsrvCameras(o).forEach(c=>{if(c.xprops)delete c.xprops.streamsMode;if(mode!=="console")devDraftDrop(c)});gear()}
function ipsModeSet(id,mode){
  const o=find(id)?.n;if(!o)return;
  const n=ipsrvCameras(o).length;
  if(mode!=="console"){ipsModeWrite(o,mode);return}
  mainSeen.html=null;gear();
  askConfirm("Включить «Отправлять настройки устройству»?",`<ul class="bk-del"><li>${i18n("Консоль запишет в регистратор")} «${escHtml(locName(o))}» ${i18n("и во все его камеры")} (${n}) ${i18n("значения, которые она показывает сейчас.")} ${i18n("Это параметры потоков, изображения и другие настройки в блоках с замком.")}</li><li>${i18n("Если кто-то изменит настройки в веб-интерфейсе регистратора, консоль заменит их своими.")}</li><li>${i18n("Регистратор может перезапустить потоки. Тогда видео и запись его камер прервутся на несколько секунд.")}</li></ul>`,"",i18n("Включить"),()=>ipsModeWrite(o,"console"),{html:true});
}
// ── Замена устройства (A9): производитель, модель, адрес и порт IP-сервера правят в «Изменить», как в толстом клиенте ──
// Значения идут в черновик карточки; в плане они одна строка «Заменить устройство» — команда replace вида ipsrv, прямая, без операции
const IPS_REPL_FLD={"Производитель":"vendor","Модель":"model","IP":"ip","Порт":"port"};
// Предел порта — из схемы параметров команды replace (kind ipsrv), как его объявил сервер
function ipsPortLimits(){
  const a=(KINDS.get("ipsrv")?.actions||[]).find(x=>x.id==="replace"),p=a?.params?.properties?.port||{};
  return{min:p.minimum??1,max:p.maximum??65535};
}
// Ответ сервера на replace — по полям: id IP-сервера → {ip, port, model, vendor, identifier} → текст. Живёт до нового запроса и до смены выбора
const ipsSrvErr=new Map();
const IPS_ERR_FLD={ip:"ip",port:"port",vendor:"vendor",model:"model",identifier:"identifier"};
function ipsSrvErrSet(id,e){
  const f=String(e?.field||"").replace(/^\/params\//,"").replace(/^\/properties\//,"");
  const key=e?.code==="IDENTIFIER_TAKEN"?"identifier":IPS_ERR_FLD[f]||"";
  if(key)ipsSrvErr.set(id,{[key]:problemText(e)});
}
// Ошибки полей до плана — теми же словами, что у сервера: адрес не 0.0.0.0 и не «::», порт в пределах схемы, модель выбрана
function ipsReplaceErr(n){
  const e={},f=cardDraft&&cardDraft.id===n.id?cardDraft.fields:{};
  if(!f["Производитель"]&&!f["Модель"]&&!f["IP"]&&!f["Порт"])return e;
  const v=l=>camConnVal(n,l,l==="Производитель"?n.vendor||"":l==="Модель"?n.model||"":l==="IP"?n.ip||"":n.port||80);
  const noAddr=cardNoAddr(n);   // Пробел A36: у модели без адреса IP и порт не проверяем
  if(!noAddr&&(f["IP"]||f["Производитель"]||f["Модель"])&&(!String(v("IP")).trim()||/^(0\.0\.0\.0|::)$/.test(String(v("IP")).trim())))e.ip=i18n("Адрес 0.0.0.0 и :: не подходят. Указать адрес устройства");
  const port=Number(v("Порт")),lim=ipsPortLimits();
  if(!noAddr&&f["Порт"]&&!(Number.isInteger(port)&&port>=lim.min&&port<=lim.max))e.port=i18n("Порт — число от {min} до {max}").replace("{min}",lim.min).replace("{max}",lim.max);
  if((f["Производитель"]||f["Модель"])&&!String(v("Модель")).trim())e.model=i18n("Выбрать модель этого производителя");
  return e;
}
function ipsReplaceBlock(n){return n&&handOf(n,"ipsrv")&&Object.keys(ipsReplaceErr(n)).length?"Исправить ошибки в блоке «Подключение»":""}
// Строки полей замены сливаются в одну: «Заменить устройство «имя»: что меняется»
function ipsReplaceRows(n,out){
  if(!handOf(n,"ipsrv"))return;
  const mine=out.filter(r=>r.node===n&&r.fld&&IPS_REPL_FLD[r.fld]);if(!mine.length)return;
  mine.forEach(r=>out.splice(out.indexOf(r),1));
  const params={};mine.forEach(r=>{params[IPS_REPL_FLD[r.fld]]=IPS_REPL_FLD[r.fld]==="port"?Number(r.to):r.to});
  const ph={vendor:"Производитель: {from} → {to}",model:"Модель: {from} → {to}",ip:"Адрес: {from} → {to}",port:"Порт: {from} → {to}"};
  const T=Object.fromEntries(Object.keys(ph).map(k=>[k,r=>i18n(ph[k]).replace("{from}",r.from||"—").replace("{to}",r.to||"—")]));
  out.push({node:n,replace:params,label:`${i18n("Заменить устройство")} «${locName(n)}»`,fromT:mine.map(r=>r.from===""?"—":r.from).join(" · "),
    toT:mine.map(r=>T[IPS_REPL_FLD[r.fld]](r)).join("; ")});
}
function ipsReplaceOf(r){return!!r.replace}
// Ответ сервера — словами у поля: номер занят (409 IDENTIFIER_TAKEN), адрес или порт не подходят (422); прочее — как есть
function ipsReplaceRun(n,r){
  ipsSrvErr.delete(n.id);
  return API.post(`/units/${n.id}/actions/replace`,{idempotencyKey:opKey(),params:{...r.replace}})
    .then(x=>isOpReply(x)?opSettle(x).then(()=>null):x)
    .then(x=>x?.unit?hwApplyUnit(x.unit):API.get(`/units/${n.id}`).then(u=>hwApplyUnit(u)))
    .then(()=>{hwIdxDrop();treeMatchCache.clear();searchMatchCache.clear();renderTreeSoon()})
    .catch(e=>{ipsSrvErrSet(n.id,e);throw e});
}
// Вкладка «Каналы»: видеоканалы — таблицей с отметкой строк (отметка общая с деревом: treeSel), фильтр — по образцу
// Камера канала поворачивается: ответ карточки камеры (и телеметрия через другое устройство); без карточки — свойство ptz профиля
function ipsPtz(c){return cardFor(c)?cardHas(c,"ptz"):!!c.ptz&&!nodeFieldOff(c,"ptz")}
// ── Плата ввода-вывода: опрос и допуски каналов (A16) ──
// Числа предела — с минусом «−» и пробелом между тысячами
const ipsLim=v=>String(v).replace("-","−").replace(/\B(?=(\d{3})+(?!\d))/g," ");
// Допуски словами: «Канал 1: −10…40 °C, 20…80 %; Канал 2: …»; пусто — «нет»
function ipsRgText(list){
  const f=x=>`${ipsLim(x.min)}…${ipsLim(x.max)}`;
  return(list||[]).map(e=>`${i18n("Канал")} ${e.channel}: ${[e.temperature&&`${f(e.temperature)} °C`,e.humidity&&`${f(e.humidity)} %`].filter(Boolean).join(", ")}`).join("; ")||i18n("нет")
}
// ── Расположение регистратора и его камер (прототип 65) ──
// Папка регистратора — место самого устройства (например, серверная). Камеры регистратора её не берут: камеры одного
// регистратора стоят в разных местах. Регистратор кладут в папку — консоль спрашивает, какие камеры положить туда же.
// Камеру кладут в папку — без вопросов.
function ipsFolderNote(n){
  if(handCam(n)){
    const o=ipsrvOwnerNode(n);if(!o)return"";
    const fs=foldersOfDevice(o.id).map(x=>x.id);
    return`<p class="sub">${i18n("Камера не берёт папку регистратора")} <button type="button" class="lk" ${onEv("click",["pick",`${o.id}`])}>${escHtml(locName(o))}</button>${fs.length?` (${escHtml(fs.map(folderPathName).join(", "))})`:""}. ${i18n("Камеры одного регистратора могут стоять в разных местах, поэтому у каждой камеры своё расположение.")}</p>`;
  }
  if(!handOf(n,"ipsrv"))return"";
  const cams=ipsrvCameras(n);if(!cams.length)return"";
  const none=cams.filter(c=>!foldersOfDevice(c.id).length).length;
  return`<p class="sub">${i18n("Папка регистратора показывает, где стоит само устройство. Камеры регистратора не берут её: у каждой камеры своё расположение.")} ${none?`${i18n("Без расположения")}: <b>${none}</b> ${i18n("из")} ${cams.length}.`:""} <button type="button" class="lk" ${onEv("click",["ipsGoTab","chan"])}>${i18n("Задать расположение камер на вкладке «Каналы»")}</button></p>`;
}
let ipsFa=null;
function ipsFaSet(v){return ipsFa=v}
// Переход внутри окна моргает, как другие переходы по ссылке (образец — camRecDetGo)
function ipsGoTab(tab){goTab(tab);hwFlashLanding()}
function ipsFolderPick(el,id){const fid=el.value;el.value="";if(fid)ipsFolderAsk(fid,id)}
function ipsFolderAsk(fid,id){
  const o=find(id)?.n,f=folderById(fid);if(!o||!f)return;
  const cams=ipsrvCameras(o);
  if(!cams.length){addDeviceToFolder(fid,id);return}
  // Отмечены заранее камеры без расположения: их, скорее всего, ещё никуда не клали
  const pick=new Set(cams.filter(c=>!f.items.includes(c.id)&&!foldersOfDevice(c.id).length).map(c=>c.id));
  askConfirm(i18n("Добавить регистратор в папку"),`<p>${i18n("Консоль добавит регистратор")} «${escHtml(locName(o))}» ${i18n("в папку")} «${escHtml(folderPathName(fid))}».</p>
    <p>${i18n("Камеры регистратора не берут его папку: они могут стоять в других местах. Отметить камеры, которые стоят там же.")}</p>
    <div class="ips-fa-tools">${cams.length>=CBX_MIN?`<input type="search" id="ipsFaSrch" placeholder="${escHtml(i18n("Имя или номер канала…"))}" aria-label="${escHtml(i18n("Найти камеру"))}" ${onEv("input",["ipsFaQ",onEv.value])}>`:""}
      <span class="ips-fa-l">${i18n("Отметить")}:</span><button type="button" class="lk lk-act" ${onEv("click",["ipsFaPick","none"])}>${i18n("без расположения")}</button><button type="button" class="lk lk-act" ${onEv("click",["ipsFaPick","all"])}>${i18n("все")}</button><button type="button" class="lk lk-act" ${onEv("click",["ipsFaPick","off"])}>${i18n("ни одной")}</button></div>
    <div class="ips-fa-list" id="ipsFaList"></div><div class="ips-fa-foot" id="ipsFaFoot"></div>`,"",i18n("Добавить"),ipsFaApply,{html:true,rawTitle:true,onCancel:()=>{ipsFa=null}});
  ipsFa={fid,id,q:"",pick};      // после askConfirm: он снимает состояние прежнего диалога
  ipsFaPaint();
  setTimeout(()=>document.getElementById("ipsFaSrch")?.focus(),40);
}
function ipsFaCams(){const o=find(ipsFa.id)?.n;return o?ipsrvCameras(o).slice().sort((a,b)=>(+ipsrvCameraVideoChannel(a,o)||0)-(+ipsrvCameraVideoChannel(b,o)||0)):[]}
function ipsFaPaint(){
  if(!ipsFa)return;const o=find(ipsFa.id)?.n,f=folderById(ipsFa.fid),cams=ipsFaCams(),q=ipsFa.q.trim().toLowerCase();
  if(!o||!f){closeConfirm();toast("Консоль не нашла папку или регистратор, поэтому не добавила их");return}
  const hit=cams.filter(c=>!q||[locName(c),ipsrvCameraVideoChannel(c,o)].join(" ").toLowerCase().includes(q));
  const list=document.getElementById("ipsFaList");if(!list)return;
  list.innerHTML=hit.map(c=>{const inF=f.items.includes(c.id),fs=cardFolders(c.id),on=inF||ipsFa.pick.has(c.id);
    const where=inF?i18n("уже в этой папке"):fs.length?fs.map(folderPathName).join(", "):i18n("без расположения");
    return`<label class="ips-fa-row ${inF?"dis":""}"><input type="checkbox" ${on?"checked":""} ${inF?"disabled":""} ${onEv("change",["ipsFaTog",`${c.id}`,onEv.checked])}><span class="ips-fa-no">${escHtml(String(ipsrvCameraVideoChannel(c,o)))}</span><span data-tip="${escHtml(locName(c))}">${hlText(locName(c),q)}</span><span class="ips-fa-w" data-tip="${escHtml(where)}">${escHtml(where)}</span></label>`}).join("")||`<div class="ips-fa-row dis"><span></span><span></span><span>${i18n("Ничего не найдено")}</span></div>`;
  const k=ipsFa.pick.size;
  document.getElementById("ipsFaFoot").innerHTML=`${i18n("Отмечено")} <b>${k}</b> ${i18n("из")} ${cams.length}${q?` · ${i18n("Показано")} ${hit.length} ${i18n("из")} ${cams.length}`:""}`;
  document.getElementById("confirmOk").textContent=k?`${i18n("Добавить регистратор и камеры")}: ${k}`:i18n("Добавить только регистратор");
}
function ipsFaQ(v){if(!ipsFa)return;ipsFa.q=v||"";ipsFaPaint()}
function ipsFaTog(id,on){if(!ipsFa)return;if(on)ipsFa.pick.add(id);else ipsFa.pick.delete(id);ipsFaPaint()}
function ipsFaPick(how){
  if(!ipsFa)return;const f=folderById(ipsFa.fid);if(!f)return;const free=ipsFaCams().filter(c=>!f.items.includes(c.id));
  ipsFa.pick=new Set(how==="off"?[]:free.filter(c=>how==="all"||!cardFolders(c.id).length).map(c=>c.id));ipsFaPaint();
}
function ipsFaApply(){
  const a=ipsFa;ipsFa=null;if(!a||!folderById(a.fid)||!find(a.id))return;
  const was=new Map([...a.pick].map(cid=>[cid,cardFolders(cid)]));
  folderAddDevice(a.fid,a.id);a.pick.forEach(cid=>folderAddDevice(a.fid,cid));
  setD(true);
  // «Сбросить» и план карточки регистратора видят и камеры: их папки — строки того же черновика
  if(cardDraft&&cardDraft.id===a.id){const k=cardDraft.kidFolders||(cardDraft.kidFolders=new Map());was.forEach((fs,id)=>{if(!k.has(id))k.set(id,fs)})}
  open.add(a.fid);treeMatchCache.clear();searchMatchCache.clear();paint();
  toast(a.pick.size?`${i18n("Консоль добавила регистратор и камеры")} (${a.pick.size}) ${i18n("в папку")} «${folderPathName(a.fid)}».`:`${i18n("Консоль добавила регистратор в папку")} «${folderPathName(a.fid)}». ${i18n("Камеры остались на своих местах.")}`);
}
// Камера регистратора: блок «Подключение» только для чтения. Адрес, модель и прошивку задаёт регистратор (Axxon One
// показывает их у камеры как свойства объекта); свой у канала — номер видеоканала, у регистратора RTSP — адрес RTSP канала
function ipsCamConnHtml(n,ips){
  const txt=v=>v===""||v==null?`<span class="cs-empty">—</span>`:escHtml(String(v));
  const rtsp=isRtspVendor(ips.vendor||"");
  if(rtsp&&csEditOn(n.id,"conn"))return csHead(csWrap("conn",card("Подключение через регистратор",`<div class="g">${fldLbl("RTSP","RTSP-адрес канала",cardFldOrig("RTSP",""),"rtsp://адрес:554/поток")}</div>`)),csEditBtns(n,"conn"));
  const rows=[["Регистратор",`<button type="button" class="lk" ${onEv("click",["pick",`${ips.id}`])}>${escHtml(locName(ips))}</button>`],["Номер видеоканала",txt(ipsrvCameraVideoChannel(n,ips))],
    ...(rtsp?[["RTSP-адрес канала",txt(camConnVal(n,"RTSP",cardFldOrig("RTSP",""))),csChanged("RTSP")]]:[]),
    ["Производитель и модель",txt([ips.vendor,ips.model].filter(Boolean).join(" "))],["IP-адрес и порт",txt(ips.ip?`${ips.ip}:${ips.port||80}`:"")]];
  const c=card("Подключение через регистратор",`${csDl(rows)}<p class="sub">${i18n("Адрес, учётные данные, прошивку и обмен с устройством задаёт регистратор. Камера берёт видео через регистратор по номеру канала.")} <button type="button" class="lk" ${onEv("click",["pick",`${ips.id}`])}>${i18n("Открыть регистратор")}</button></p>`);
  return rtsp?csHead(csWrap("conn",c),csEditBtns(n,"conn")):csWrap("conn",c);
}
// Свойства микрофонов камеры читаются один раз: без них «Тип входа» показал бы умолчание вместо значения сервера
const camMicAsked=new Set();
function camMicLoad(m){
  if(unitProps.has(m.id)||camMicAsked.has(m.id))return;
  camMicAsked.add(m.id);
  unitsByIds([m.id]).then(us=>{us.forEach(u=>{unitRec(u);hwVer.set(u.uid,u.version)});if(app==="hw"&&(sel===m.id||(tab==="gen"&&find(sel)?.n.devices?.includes(m))))gear()}).catch(()=>camMicAsked.delete(m.id));
}
function micTypeProp(){return KINDS.get("mic")?.schema?.properties?.inputType||null}
function micTypeSrv(m,p){const v=unitProps.get(m.id)?.inputType;return v===undefined||v===null?p?.default:v}
function micTypeVal(m,p){const x=m.xprops;return x&&Object.prototype.hasOwnProperty.call(x,"inputType")?x.inputType:micTypeSrv(m,p)}
function micTypeFieldHtml(m,ro){
  const p=micTypeProp();if(!p||sfReadOnly(p)||m.derived)return"";
  camMicLoad(m);
  const v=micTypeVal(m,p);
  if(ro||!canWrite(m,"inputType"))return`<div class="cm-sel" data-mic-type><label>${escHtml(propLabel(p,"inputType"))}</label><span>${escHtml(sfEnumText(p,v))}</span></div>`;
  return`<div class="cm-sel" data-mic-type><label>${escHtml(propLabel(p,"inputType"))}</label><select ${onEv("change",["camMicType",`${m.id}`,onEv.value])}>${(p.enum||[]).map(x=>`<option value="${escHtml(x)}" ${x===v?"selected":""}>${escHtml(sfEnumText(p,x))}</option>`).join("")}</select></div>`;
}
// Значение, равное серверному, уходит из черновика: строки плана нет
function camMicType(id,v){
  const m=find(id)?.n,p=micTypeProp();if(!m||!p)return;
  const x=m.xprops||(m.xprops={});
  csSwTouchKid(id,"it:");
  if(JSON.stringify(v)===JSON.stringify(micTypeSrv(m,p)))delete x.inputType;else x.inputType=v;
  setD(true);gear();
}
// ── Параметры драйвера камеры и регистратора: схема объекта с сервера ─────────────────────────────────────────────────────
// Набор параметров зависит от драйвера (RTSP, ONVIF, нативная интеграция) и приходит схемой объекта: у вида со
// schemaPerUnit её отдаёт GET /units/{uid}/schema (ответы api/requests/2026-11-09-182805Z-mockup-camera-driver-params-response.md,
// п. 6, и 2026-11-13-144218Z-mockup-recorder-driver-params-response.md, п. 2). Окно строит блоки по x-ui-tab, x-ui-group,
// x-ui-order и x-label, а не по именам полей: блоками идут все свойства схемы объекта сверх своего экрана. x-dev — настройка самого устройства (замок, «Отправлять настройки устройству»).
// Значения — свойства объекта (unitProps), правка — черновик карточки n.xprops, как у базовой формы: «Добавить в план»
// оставляет её в черновике, «Применить» отправляет шагом patch той же операции, что и другие правки карточки
// Группа параметров драйвера, которую рисует блок «Идентификация объекта», а не отдельный блок
const DRV_IDENT="Идентификация объекта";
// Группа «Встроенное хранилище»: её рисует карточка встроенного хранилища на вкладке «Архив», а не отдельный блок
const DRV_EDGE="Встроенное хранилище";
// У камеры регистратора свой драйвер — у регистратора: RTSP видно по производителю регистратора
function camRtsp(n){const o=handCam(n)&&ipsrvOwnerNode(n);return isRtspVendor(o?(o.vendor||""):camConnVal(n,"Производитель",n.vendor||""))}
// Схема объекта детектора (контракт 0.43.0) — таблица свойств «Все параметры», а не параметры драйвера: блоков драйвера у
// детектора нет, правки «Всех параметров» держат возврат к настройке (baseChanged)
function drvOn(n){return!!n&&!isSchemaNode(n)&&!n._row&&nodeKind(n)!=="det"&&!!KINDS.get(nodeKind(n))?.schemaPerUnit}
// Условие if части схемы по значениям: properties (const, enum) и required — как проверка условия на сервере
function drvIf(c,vals){
  if(!c)return true;
  if((c.required||[]).some(f=>vals[f]===undefined))return false;
  return Object.entries(c.properties||{}).every(([f,x])=>{
    const v=vals[f];if(v===undefined||!x)return true;
    if("const"in x&&JSON.stringify(x.const)!==JSON.stringify(v))return false;
    return!x.enum||x.enum.some(e=>JSON.stringify(e)===JSON.stringify(v));
  });
}
// Схема, решённая по значениям, как у сервера (api/kinds.js, unitSchema): ветки if и части allOf слиты, if и allOf нет
function drvSolve(schema,vals){
  const merge=(a,b)=>{const o={...a};Object.entries(b||{}).forEach(([k,v])=>{
    if(k==="properties"){o.properties={...a.properties};Object.entries(v).forEach(([f,s])=>{o.properties[f]={...o.properties[f],...s}})}
    else if(k==="required")o.required=[...new Set([...(a.required||[]),...v])];else o[k]=v});return o};
  const res=s=>{
    if(s.allOf){const{allOf,...rest}=s;return res(allOf.reduce((acc,p)=>merge(acc,res({...p})),rest))}
    if(!s.if)return s;
    const{if:c,then:y,else:e,...rest}=s,b=drvIf(c,vals)?y:e;return res(b?merge(rest,b):rest);
  };
  return res(schema||{type:"object"});
}
// Схема объекта с сервера: по версии объекта. Пока ответа нет — схема вида, решённая по свойствам объекта (как решает
// сервер), чтобы блоки не появлялись после открытия окна. Ответ отличается — окно перерисовывается
const drvSchemaGot=new Map(),drvSchemaWait=new Set();   // uid → {ver, s}
function drvUnitSchema(n){
  if(!drvOn(n))return null;
  const ver=hwVer.get(n.id),c=drvSchemaGot.get(n.id);
  if(c&&c.ver===ver&&c.s)return c.s;
  // Версия сменилась: до ответа — решение по свойствам объекта, а не прежняя схема (иначе поле, которое открыла правка, не видно)
  const local=drvSolve(KINDS.get(nodeKind(n))?.schema,unitProps.get(n.id)||{});
  if(can("getUnitSchema")&&!(c&&c.ver===ver)&&!drvSchemaWait.has(n.id)){
    drvSchemaWait.add(n.id);
    API.get(`/units/${n.id}/schema`).then(s=>{drvSchemaGot.set(n.id,{ver,s});return JSON.stringify(s)!==JSON.stringify(local)})
      .catch(()=>{drvSchemaGot.set(n.id,{ver,s:null});return false})
      .then(redo=>{drvSchemaWait.delete(n.id);
        // Пока открыт блок драйвера этого объекта, окно не перерисовывается: иначе поле потеряет ввод. Схема уже в кэше
        if(redo&&sel===n.id&&app==="hw"&&hwVer.get(n.id)===ver&&![...csEdit].some(k=>k.startsWith(n.id+":drv:")))gear()});
  }
  return local;
}
// Значения объекта с черновиком: null в черновике снимает свойство
function drvVals(n){const v={...(unitProps.get(n.id)||{})};Object.entries(n.xprops||{}).forEach(([f,x])=>{if(x===null)delete v[f];else v[f]=x});return v}
// Схема параметров: схема объекта с сервера, а поля, которые открывает или закрывает черновик (ветки по значениям),
// — по частям allOf схемы вида: зависимое поле появляется сразу после выбора, до «Применить»
function drvSchema(n){
  const u=drvUnitSchema(n);if(!u)return null;
  const k=KINDS.get(nodeKind(n))?.schema;
  if(!k?.allOf||!Object.keys(n.xprops||{}).length)return u;
  const a=drvSolve(k,unitProps.get(n.id)||{}).properties||{},b=drvSolve(k,drvVals(n)).properties||{},props={...u.properties};
  new Set([...Object.keys(a),...Object.keys(b)]).forEach(f=>{if(JSON.stringify(a[f])===JSON.stringify(b[f]))return;if(f in b)props[f]=b[f];else delete props[f]});
  return{...u,properties:props};
}
// Поле без x-ui-tab и x-ui-group окно тоже показывает: блок «Параметры» на первой вкладке (drvGroupOf, drvTabOf)
function drvParams(n,schema){
  const own=new Set(handScreenFields(nodeKind(n)));
  return Object.entries(schema?.properties||{}).filter(([f,p])=>p&&!own.has(f)&&!p["x-hidden"]&&!p["x-transient"]);
}
// Все параметры драйвера, какие может открыть схема (и в ветках): подпись строки плана, поля блока для «Отменить»
function drvEveryProps(n){
  const out=new Map(),k=KINDS.get(nodeKind(n))?.schema;
  const walk=s=>{if(!s)return;(s.allOf||[]).forEach(walk);[s.then,s.else].forEach(b=>{if(!b)return;Object.entries(b.properties||{}).forEach(([f,p])=>out.set(f,{...out.get(f),...p}));walk(b)})};
  Object.entries(k?.properties||{}).forEach(([f,p])=>out.set(f,{...p}));walk(k);
  drvParams(n,drvSchema(n)).forEach(([f,p])=>out.set(f,{...out.get(f),...p}));
  const own=new Set(handScreenFields(nodeKind(n)));
  return new Map([...out].filter(([f,p])=>!own.has(f)&&!p["x-transient"]));
}
// Блок поля — x-ui-group (подпись блока), вкладка — x-ui-tab: id вкладки, ключ Text с id вкладки в конце или её подпись.
// Незнакомая вкладка — первая вкладка настройки: поле другого бэкенда окно всё равно показывает
function drvGroupOf(p){const g=p?.["x-ui-group"];return g==null?SF_GROUP:typeof g==="string"?g:g.text||g.key||SF_GROUP}
function drvTabOf(n,p){
  const t=p?.["x-ui-tab"],tabs=tabsForHand(n).filter(([id])=>id!=="view"),ids=tabs.map(([id])=>id);
  if(typeof t==="string"&&ids.includes(t))return t;
  if(t&&typeof t==="object"){
    const k=String(t.key||"").split(".").pop();if(ids.includes(k))return k;
    const hit=tabs.find(([,l])=>l===t.text);if(hit)return hit[0];
  }
  return ids[0]||"gen";
}
// Значение поля: черновик поверх свойства объекта, нет значения — умолчание схемы
function drvVal(n,f,p){const v=xpropsVals(n)[f];return v===undefined||v===null?p?.default:v}
function drvSrvVal(n,f,p){const v=xpropsServer(n)[f];return v===undefined?p?.default:v}
// «изменено» у параметра: в черновике значение не то, что на сервере
function drvChg(n,f){const x=n.xprops||{};if(!Object.prototype.hasOwnProperty.call(x,f))return false;const p=drvEveryProps(n).get(f);return JSON.stringify(drvVal(n,f,p))!==JSON.stringify(drvSrvVal(n,f,p))}
function drvTarget(id){
  const n=find(id)?.n;if(!n)return null;
  const ps=drvEveryProps(n),v=xpropsVals(n);
  return{schema:{properties:Object.fromEntries(drvParams(n,drvSchema(n)))},vals:new Proxy(v,{
    get:(t,f)=>{const x=t[f];return(x===undefined||x===null)&&typeof f==="string"?ps.get(f)?.default:x},
    set:(t,f,x)=>{t[f]=x;return true},deleteProperty:(t,f)=>{delete t[f];return true}})};
}
// Поля, от которых зависят ветки схемы вида (условия if частей allOf)
function drvConds(n){
  const out=new Set(),walk=s=>{if(!s)return;(s.allOf||[]).forEach(walk);if(s.if){Object.keys(s.if.properties||{}).forEach(f=>out.add(f));walk(s.then);walk(s.else)}};
  walk(KINDS.get(nodeKind(n))?.schema);return out;
}
// Значение вернули к серверному — правка уходит из черновика. Поле, от которого зависят другие, перерисовывает окно
function drvChanged(id,f){
  const n=find(id)?.n;if(!n)return;
  const p=drvEveryProps(n).get(f),x=n.xprops||{};
  if(Object.prototype.hasOwnProperty.call(x,f)&&JSON.stringify(x[f]??p?.default)===JSON.stringify(drvSrvVal(n,f,p)))delete x[f];
  setD(true);if(drvConds(n).has(f)||f==="isPanomorphOn"||f==="panomorphFitToFrame")gear();
}
function drvGroups(n,tabId){
  const groups=new Map();
  sfEntries({properties:Object.fromEntries(drvParams(n,drvSchema(n)))}).forEach(([f,p])=>{if(drvTabOf(n,p)!==tabId)return;const g=drvGroupOf(p);(groups.get(g)||groups.set(g,[]).get(g)).push([f,p])});
  return groups;
}
function drvKey(g){return"drv:"+g}
// Поля блока по всей схеме (и в ветках): снимок, «Отменить» и «изменено» касаются только своего блока
function drvGroupProps(n,g){return new Map([...drvEveryProps(n)].filter(([,p])=>drvGroupOf(p)===g))}
function drvGroupDev(n,g){return[...drvGroupProps(n,g).values()].some(p=>p["x-dev"])}
// Снимок черновика блока при «Изменить»: «Отменить» возвращает черновик к нему
const drvSnap=new Map();   // uid → {блок: {поле: значение черновика}}
function drvTake(n,g){const x=n.xprops||(n.xprops={}),s={};drvGroupProps(n,g).forEach((p,f)=>{if(Object.prototype.hasOwnProperty.call(x,f))s[f]=cardClone({v:x[f]}).v});return s}
function drvPut(n,g,s){const x=n.xprops||(n.xprops={});drvGroupProps(n,g).forEach((p,f)=>{if(f in s)x[f]=s[f];else delete x[f]})}
function drvEditStart(id,g){
  const n=find(id)?.n;if(!n)return;
  const ss=drvSnap.get(id)||drvSnap.set(id,{}).get(id);ss[g]=drvTake(n,g);csEditSet(id,drvKey(g),true);
}
function drvEditCancel(id,g){
  const n=find(id)?.n;if(!n)return;const ss=drvSnap.get(id);
  if(ss?.[g]){drvPut(n,g,ss[g]);delete ss[g]}
  setD(true);csEditSet(id,drvKey(g),false);
}
// «Добавить в план»: правка остаётся в черновике карточки, «Применить» внизу применяет её вместе с правками других вкладок
function drvEditDone(id,g){
  const n=find(id)?.n;if(!n)return;const ss=drvSnap.get(id);if(ss)delete ss[g];
  setD(true);csEditSet(id,drvKey(g),false);
}
// «Отправлять настройки устройству» и режим «Параметров потоков» — одно и то же: свойство записи streamsMode ("console" — консоль
// передаёт настройки в камеру, "device" — консоль только показывает то, что сообщила камера; нет поля — "device"). Ответ
// владельца контракта на запрос api/requests/2026-11-08-174207Z-mockup-camera-video-streams-tours-request.md, п. 1. В режиме
// "device" сервер объявляет поля x-dev только для чтения (части allOf схемы камеры) и отклоняет их правку. Axxon One:
// blockingConfiguration, "device" — «Использовать настройки устройства». Включение — с подтверждением
// Значение — черновик карточки поверх записи: переключатель пишет его в n.xprops, «Применить» — шагом patch
function streamsModeOf(n){const x=n?.xprops;const v=x&&Object.prototype.hasOwnProperty.call(x,"streamsMode")?x.streamsMode:unitProps.get(n?.id)?.streamsMode;return v==="console"?"console":"device"}
// Значение, равное серверному (нет поля — "device"), уходит из черновика: строки плана нет
function streamsModeWrite(n,mode){
  const x=n.xprops||(n.xprops={}),sv=unitProps.get(n.id)?.streamsMode;
  if(mode===(sv==="console"?"console":"device"))delete x.streamsMode;else x.streamsMode=mode;
  setD(true);
}
// Система не объявила streamsMode у вида (нет в схеме вида или в её списке профиля): режима нет, консоль не прячет поля за
// замком — «только для чтения» решает схема объекта (readOnly, writable). Запрос владельца 134653Z, п. 5: у w2c поля нет,
// разрешение и частоту она передаёт в устройство
function streamsModeHas(n){return!!n&&"streamsMode" in kindProps(nodeKind(n))&&!nodeFieldOff(n,"streamsMode")}
// Камера регистратора: признак у регистратора, а «только для чтения» сервер решает по streamsMode камеры — нужны оба
function drvSend(n){
  if(camRtsp(n))return false;
  const o=handCam(n)&&ipsrvOwnerNode(n);
  if(o)return(streamsModeHas(o)?ipsSendOn(o):!isRtspVendor(o.vendor||""))&&(!streamsModeHas(n)||streamsModeOf(n)==="console");
  return!streamsModeHas(n)||streamsModeOf(n)==="console";
}
// Замок в заголовке блока: настройки самой камеры, консоль их не меняет, пока «Отправлять настройки устройству» выключено
function csLockHtml(){const t=i18n("Настройки самой камеры. Изменить их можно, когда включено «Отправлять настройки устройству».");return`<span class="cs-lock" role="img" data-tip="${escHtml(t)}" aria-label="${escHtml(t)}">${lu("lock",13)}</span>`}
// Несохранённые правки блоков драйвера и «Параметров потоков» камеры: подписи блоков
let csDirtyList=function(id,devOnly){
  const n=find(id)?.n;if(!n||n.type!=="camera"||isSchemaNode(n))return[];
  const out=[],ss=drvSnap.get(id)||{},x=n.xprops||{};
  Object.entries(ss).forEach(([g,snap])=>{if((!devOnly||drvGroupDev(n,g))&&[...drvGroupProps(n,g).keys()].some(f=>JSON.stringify(x[f])!==JSON.stringify(snap[f])))out.push(i18n(g))});
  // Правки x-dev, которые уже в плане (блок закрыт «Добавить в план»): выключение их тоже снимает
  if(devOnly)devDrafts(n).forEach(f=>{const g=i18n(drvGroupOf(drvEveryProps(n).get(f)));if(!out.includes(g))out.push(g)});
  if(cardFn(n,"plan.dirty")?.(n))out.push(i18n("Параметры потоков"));
  return out;
};
function csDirtyListSet(f){return csDirtyList=f}
// Поля x-dev в черновике карточки. В режиме "device" сервер их правку отклонит: выключение режима их снимает (devDraftDrop)
function devDrafts(n){const x=n?.xprops;if(!x||!drvOn(n))return[];const ps=drvEveryProps(n);return Object.keys(x).filter(f=>ps.get(f)?.["x-dev"])}
function devDraftDrop(n){devDrafts(n).forEach(f=>delete n.xprops[f])}
function csLeaveAsk(id,go,onCancel){
  const n=find(id)?.n,l=csDirtyList(id);
  askConfirm("Вы не сохранили изменения",`<p>${i18n("Консоль не сохранила изменения камеры")} «${escHtml(locName(n||{}))}» ${i18n("в блоках:")}</p><ul class="bk-del">${l.map(x=>`<li>${escHtml(x)}</li>`).join("")}</ul>`,"",i18n("Сбросить и перейти"),go,{html:true,cancelLabel:"Остаться",...(onCancel?{onCancel}:{})});
}
// Ушли с камеры: открытые правки её блоков закрываются, значения блоков драйвера и потоков возвращаются
function csLeave(id){
  const n=find(id)?.n,ss=drvSnap.get(id);
  if(n&&ss)Object.keys(ss).forEach(g=>drvPut(n,g,ss[g]));
  drvSnap.delete(id);
  cardFns("plan.leave").forEach(f=>f(id));
  csBlkSnap.forEach((v,k)=>{if(k.startsWith(id+":"))csBlkSnap.delete(k)});
  csPlaceSnap.delete(id);csSwSnap.delete(id);[...csEdit].forEach(k=>{if(k.startsWith(id+":"))csEdit.delete(k)});
}
function drvValText(p,v){return p.type==="boolean"?i18n(v?"включено":"выключено"):sfText(p,v)||"—"}
// Пункт меню с причиной, почему он недоступен
function tctxWhy(label,why){return why?`${label}<small class="tctx-why">${escHtml(i18n(why))}</small>`:label}
// Вкладки камеры, где открыта правка блока: точка у названия вкладки
function csOpenTabs(n){
  const out=new Set(),pre=n.id+":";
  csEdit.forEach(x=>{if(!x.startsWith(pre))return;const k=x.slice(pre.length);
    if(k==="ident"||k==="conn"||k==="place")out.add("gen");else if(k==="streams")out.add("vid");
    else if(k.startsWith("blk:"))out.add(k.split(":")[1]);else if(k==="ptzdev")out.add("ptz");
    else if(k.startsWith("drv:")){const p=drvGroupProps(n,k.slice(4)).values().next().value;if(p)out.add(drvTabOf(n,p))}});
  return out;
}
// Подсказка поля: у переключателя — под его подписью, у других полей — под полем
// Два и больше переключателей подряд — один столбик: переключатели стоят на одной вертикали по самой длинной подписи
// столбика (docs/design-rules.md, «Поля формы — на одной линии»). Одиночный переключатель — своей строкой, без столбика
// Строки карточки вне сетки формы: два и больше переключателя подряд — столбик .sw-grp (по самой длинной подписи);
// другие строки и пустые — как есть
function swCol(rows){const r=rows.filter(Boolean),isSw=h=>h.startsWith('<div class="ln ln-sw"');let out="",run=[];
  const flush=()=>{out+=run.length>1?`<div class="sw-grp">${run.join("")}</div>`:run.join("");run=[]};
  r.forEach(h=>{if(isSw(h))run.push(h);else{flush();out+=h}});flush();return out}
function swGroups(cells){
  let out="",run=[];const flush=()=>{out+=run.length>1?`<div class="sw-grp">${run.join("")}</div>`:run.join("");run=[]};
  cells.forEach(h=>{if(h.startsWith('<div class="ln ln-sw">'))run.push(h);else{flush();out+=h}});flush();return out;
}
function drvHint(html,h){if(!h)return html;return html.startsWith('<div class="ln ln-sw"><div>')?html.replace(/^(<div class="ln ln-sw"><div>[\s\S]*?)<\/div>/,(m,a)=>a+h+"</div>"):html.replace(/<\/div>$/,h+"</div>")}
function drvSecsHtml(n,tabId){
  const groups=drvGroups(n,tabId),rtsp=camRtsp(n);
  let out="";
  groups.forEach((fs,g)=>{
    if(g===DRV_IDENT||(g===DRV_EDGE&&drvEdgeMerged(n)))return;
    out+=drvGroupCardHtml(n,g,fs,cardFn(n,"drv.after")?.(n,g,fs)||"");
  });
  if(!groups.size&&tabId!=="gen"&&tabId!=="acc"&&tabId!=="view"&&rtsp)
    out+=`<div class="nt">${i18n("У камеры RTSP здесь нет настроек: их задают на самой камере.")}</div>`;
  return out;
}
// Группу «Встроенное хранилище» рисует карточка встроенного хранилища (edgeStorageCardHtml), если она есть на вкладке
function drvEdgeMerged(n){return handCam(n)&&edgeOn()&&!!recEdge(n)}
// Главный переключатель блока — логическое поле с подписью «Включить»
function drvMain(fs){return fs.find(([,p])=>p.type==="boolean"&&textOf(p["x-label"])===i18n("Включить"))}
// Блок группы параметров драйвера; after — что карточка показывает под параметрами (объём и репликация встроенного хранилища)
function drvGroupCardHtml(n,g,fs,after=""){
  const k=drvKey(g),lock=!drvSend(n)&&fs.some(([,p])=>p["x-dev"]),ed=csEditOn(n.id,k)&&!lock&&can("patchUnit");
  const acts=lock||!can("patchUnit")?"":ed?`<button type="button" class="btn s" ${onEv("click",["drvEditCancel",`${n.id}`,g])}>${i18n("Отменить")}</button><button type="button" class="btn pri s" ${onEv("click",["drvEditDone",`${n.id}`,g])}>${i18n("Добавить в план")}</button>`
    :`<button type="button" class="btn s" ${onEv("click",["drvEditStart",`${n.id}`,g])}>${i18n("Изменить")}</button>`;
  const hint=p=>p.description?`<small class="sub cs-hint">${escHtml(i18n(p.description))}</small>`:"";
  // Главный переключатель группы — поле с подписью «Включить»: в просмотре «Включить: выключено» читается как приказ,
  // поэтому он — строка состояния «Сейчас выключено»; в правке остаётся переключатель «Включить»
  const v=(f,p)=>drvVal(n,f,p),main=drvMain(fs),mainOn=main&&!!v(...main),rest=main?fs.filter(x=>x!==main):fs;
  const state=main?`<div class="cs-state">${i18n("Сейчас")} <b>${i18n(mainOn?"включено":"выключено")}</b>${drvChg(n,main[0])?`<span class="cs-chg">${i18n("изменено")}</span>`:""}</div>`:"";
  const body=ed?`<div class="g g-form">${swGroups(fs.map(([f,p])=>drvHint(sfFieldHtml("drv",n.id,f,p,v(f,p),{ro:!can("patchUnit")||sfReadOnly(p)}),hint(p))))}</div>`
    :state+(rest.length?csDl(rest.map(([f,p])=>[propLabel(p,f),p.type==="boolean"?escHtml(v(f,p)?i18n("включено"):i18n("выключено")):sfText(p,v(f,p))==="—"?`<span class="cs-empty">${fs.some(([,q])=>q["x-ui-group"]?.key===WASH_DRV_GROUP)?i18n("Нет команды"):"—"}</span>`:escHtml(sfText(p,v(f,p))),drvChg(n,f)])):"");
  const sum=main?i18n(mainOn?"включено":"выключено"):`${fs.length} ${i18n(plural(fs.length,"параметр|параметра|параметров"))}`;
  const isPtz=fs.some(([,p])=>p["x-ui-group"]?.key===PTZ_DRV_GROUP);
  return`<div class="card" data-sec="${escHtml(k)}" data-cs-sum="${escHtml(sum)}"><div class="ch">${escHtml(i18n(isPtz?"Патрулирование и предустановки":g))}${lock?csLockHtml():""}<span class="cs-acts">${acts}</span></div><div class="cb">${body}${after?`<div class="cs-after">${after}</div>`:""}</div></div>`;
}

// ── «Разделы с оглавлением» на любой вкладке камеры ───────────────────────────────────────────────────────
// Верхние карточки вкладки получают кнопку «свернуть», слева — оглавление «На этой странице».
// Разбор идёт по готовой разметке вкладки, поэтому раздел вкладки можно не переписывать
const csClosed=new Set();
function csTitleOf(ch){const c=ch.cloneNode(true);c.querySelectorAll("button,.cs-acts,.cs-drv-tag,.cs-lock,.bd,select,input,.sw,.sub").forEach(x=>x.remove());return c.textContent.replace(/\s+/g," ").trim()}
// Краткое значение для оглавления: своё у карточки, счётчик из заголовка (.sub) или число строк значений блока
function csSumOf(el,ch){
  const own=el.dataset.csSum||ch.querySelector(":scope>.sub")?.textContent.trim();if(own)return own;
  const c=el.querySelectorAll(".cs-dl>div").length;return c?`${c} ${i18n(plural(c,"параметр|параметра|параметров"))}`:"";
}
// ── «Изменить» у прежних блоков вкладок ──────────────────────────────────────────────────────────────────
// Блок со значениями показывает их, «Изменить» открывает поля. Прежние блоки («Хранилища камеры», «Запись») кладут
// правку в черновик карточки, поэтому кнопка закрытия — «Добавить в план», как у «Размещения и тревог»; «Отменить» у них
// нет: правку снимает «Сбросить» внизу. Список членства («Расположение»: папки камеры) — не значение блока, а действия
// над списком, поэтому «Изменить» у него нет и «+ Добавить в папку…» всегда на виду. Фильтр списка (.acc-bar) — тоже не значение.
// Без «Изменить» поля блока выглядят как текст, кнопки действий скрыты; поиск по списку и ссылки работают.
// «Каналы» регистратора — обзор и действия над каналами, а не значения блока: без «Изменить» (прототип 65)
const CS_LOCK_SKIP=new Set(["view","chan"]);
function csSearchInput(c){return c.type==="search"||!!c.closest(".lst-sq")}
// «Изменить» нужен блоку с полями (поле ввода, список, переключатель). Блок только с кнопками действий («Скан»,
// «+ Детектор», «Создать правило») оставляет их на виду: это действия, а не значения блока
function csEditable(el){
  if(el.querySelector("select.lst-add"))return false;
  return[...el.querySelectorAll(":scope>:not(.ch) :is(input,select,textarea),[role=switch],.sw")]
    .some(c=>!(c.matches("input")&&csSearchInput(c))&&!c.closest(".cs-acts,.pg-size,.acc-bar"));
}
function csBlkLock(n,el,ch,k){
  // «Слежение Tag&Track Pro» — без «Изменить»: правки сразу идут в план карточки, как у туров PTZ,
  // а снимает их «Сбросить» внизу. Калибровка — свой редактор с «Добавить в план» и «Отмена»
  if(el.dataset.sec==="tt")return;
  if(CS_LOCK_SKIP.has(tab)||ch.querySelector(".cs-acts")||!csEditable(el))return;
  const ek="blk:"+tab+":"+k,rw=can("patchUnit"),on=rw&&csEditOn(n.id,ek),acts=document.createElement("span"),b=document.createElement("button");
  acts.className="cs-acts";b.type="button";b.className=on?"btn pri s":"btn s";b.textContent=i18n(on?"Добавить в план":"Изменить");
  b.setAttribute("data-on-click",JSON.stringify([["csBlkEdit",n.id,ek,!on]]));
  if(on){const c=document.createElement("button");c.type="button";c.className="btn s";c.textContent=i18n("Отменить");c.setAttribute("data-on-click",JSON.stringify([["csBlkCancel",n.id,ek]]));acts.append(c)}
  if(rw)acts.append(b);ch.append(acts);
  if(on){el.classList.add("cs-rw");return}
  el.classList.add("cs-ro");
  el.querySelectorAll("input,select,textarea,button").forEach(c=>{
    if(c.closest(".cs-acts,.pg-size")||c.classList.contains("cs-chev")||c.classList.contains("lk"))return;   // .pg-size — «На странице»
    if(c.matches("input")&&csSearchInput(c))return;
    if(c.tagName==="BUTTON"){if(c.classList.contains("btn"))c.classList.add("cs-hide");return}
    if(c.matches("select.lst-add,select.ca-add")){c.classList.add("cs-hide");return}   // «+ Добавить в папку…», «＋ Привязать…»
    c.disabled=true;
  });
  el.querySelectorAll('[role=switch],.sw').forEach(c=>{c.setAttribute("aria-disabled","true");c.classList.add("cs-sw-ro");c.removeAttribute("tabindex")});
}
// Снимок блока при «Изменить»: объект, его серверный снимок и поля карточки. Общий блок открыт один на объект: «Изменить»
// другого общего блока закрывает прежний с правками в плане, поэтому снимки блоков не вкладываются друг в друга.
// «Отменить» возвращает только ключи, изменённые за правку: к значению черновика до блока, а если до блока ключ не был
// тронут, — к значению с сервера (правка с сервера за это время не теряется). Поля карточки — только поля этого блока
const csBlkSnap=new Map();
function csBlkEdit(id,ek,on){
  const n=find(id)?.n,key=id+":"+ek;
  if(on)[...csEdit].forEach(k=>{if(k.startsWith(id+":blk:")&&k!==key){csEdit.delete(k);csBlkSnap.delete(k)}});
  if(on&&n)csBlkSnap.set(key,{node:cardClone(n),base:cardBase&&cardBase.id===id?cardClone(cardBase.snap):null,
    fields:cardClone(cardDraft&&cardDraft.id===id?cardDraft.fields:{})});
  else csBlkSnap.delete(key);
  if(!on)setD(true);
  csEditSet(id,ek,on);
}
function csBlkCancel(id,ek){
  const n=find(id)?.n,key=id+":"+ek,sn=csBlkSnap.get(key);csBlkSnap.delete(key);
  if(n&&sn){
    const base=cardBase&&cardBase.id===id?cardBase.snap:null,J=JSON.stringify;
    new Set([...Object.keys(n),...Object.keys(sn.node)]).forEach(k=>{
      if(CARD_SKIP.has(k)||k.startsWith("_")||J(n[k])===J(sn.node[k]))return;
      const v=!base||!sn.base||J(sn.node[k])!==J(sn.base[k])?sn.node[k]:base[k];
      if(v===undefined)delete n[k];else n[k]=cardClone({v}).v;
    });
    hwIdxDrop();
    const el=document.querySelector(`#main [data-sec="${CSS.escape(csSecOf(ek))}"]`);
    if(cardDraft&&cardDraft.id===id)[...(el?.querySelectorAll("[data-df]")||[])].forEach(x=>{const l=x.dataset.df;if(l in sn.fields)cardDraft.fields[l]=sn.fields[l];else delete cardDraft.fields[l]});
  }
  setD(true);csEditSet(id,ek,false);
}
// plain — вкладка без «Изменить» у блоков (карточка сервера): поля правятся сразу, черновик карточки их копит
function csTabWrap(n,html,plain){
  const t=document.createElement("template");t.innerHTML=html;
  const secs=[];
  [...t.content.children].forEach((el,i)=>{
    // Правило 2 версии профиля: раздел поля, которого нет в версии сервера, в оглавление не идёт (сам раздел прячет общий проход)
    if(profHideSet.has(el.getAttribute("data-prof-field")))return;
    const ch=el.matches(".card")?el.querySelector(":scope>.ch"):null;
    if(ch){
      const title=csTitleOf(ch),k=el.dataset.sec||("t:"+title);
      el.dataset.sec=k;el.classList.add("cs-sec");
      const closed=csClosed.has(tab+"|"+k);if(closed)el.classList.add("closed");
      const btn=document.createElement("button");
      btn.type="button";btn.className="cs-chev";btn.setAttribute("aria-expanded",String(!closed));
      btn.setAttribute("aria-label",i18n("Свернуть или развернуть")+" «"+title+"»");
      btn.setAttribute("data-on-click",JSON.stringify([["csSecToggle",k]]));
      btn.innerHTML=lu("chevron-right");ch.prepend(btn);
      const body=document.createElement("div");body.className="cs-body";const bin=document.createElement("div");bin.className="cs-bin";body.append(bin);
      [...el.children].filter(c=>c!==ch).forEach(c=>bin.append(c));el.append(body);
      if(!plain)csBlkLock(n,el,ch,k);
      secs.push({k,title,sum:csSumOf(el,ch),fold:true});
    }else{
      const inner=el.querySelector(".card>.ch");
      if(inner){const k="w:"+i;el.dataset.sec=k;secs.push({k,title:csTitleOf(inner),sum:"",fold:false})}
    }
  });
  // Меньше трёх блоков — без оглавления и сворачивания: короткую вкладку видно целиком; «Изменить» у блоков остаётся
  if(secs.filter(x=>x.fold).length<3){
    const t2=document.createElement("template");t2.innerHTML=html;
    [...t2.content.children].forEach(el=>{const ch=el.matches(".card")?el.querySelector(":scope>.ch"):null;
      if(ch){el.dataset.sec=el.dataset.sec||("t:"+csTitleOf(ch));if(!plain)csBlkLock(n,el,ch,el.dataset.sec)}});
    const b=document.createElement("div");b.append(t2.content);return b.innerHTML;
  }
  const box=document.createElement("div");box.append(t.content.cloneNode(true));
  const toc=`<nav class="cs-toc" aria-label="${i18n("На этой странице")}"><div class="cs-toc-h">${i18n("На этой странице")}:</div>
    <div class="cs-toc-list">${secs.map(x=>`<button type="button" class="cs-toc-i" data-tip="${escHtml(x.sum?`${x.title}: ${x.sum}`:x.title)}" ${onEv("click",["csGo",x.k])}><span>${escHtml(x.title)}</span>${x.sum?`<small>${escHtml(x.sum)}</small>`:""}</button>`).join("")}</div>
    <div class="cs-toc-acts"><button type="button" class="lk" ${onEv("click",["csAll",true])}>${i18n("Развернуть всё")}</button><button type="button" class="lk" ${onEv("click",["csAll",false])}>${i18n("Свернуть всё")}</button></div></nav>`;
  return`<div class="cs-tocw">${toc}<div class="cs-secs">${box.innerHTML}</div></div>`;
}
function csSecSet(c,open){
  const k=c.dataset.sec;c.classList.toggle("closed",!open);
  if(open)csClosed.delete(tab+"|"+k);else csClosed.add(tab+"|"+k);
  c.querySelector(":scope>.ch>.cs-chev")?.setAttribute("aria-expanded",String(open));
}
function csSecEl(k){return[...document.querySelectorAll("#main .cs-sec")].find(c=>c.dataset.sec===k)}
function csSecToggle(k){const c=csSecEl(k);if(c)csSecSet(c,c.classList.contains("closed"))}
function csAll(open){document.querySelectorAll("#main .cs-sec").forEach(c=>csSecSet(c,open))}
function csGo(k){const c=csSecEl(k);if(c&&c.classList.contains("cs-sec"))csSecSet(c,true);
  accFlash(()=>{const el=[...document.querySelectorAll("#main [data-sec]")].find(x=>x.dataset.sec===k);return el?[el.querySelector(":scope>.ch")||el.querySelector(".card>.ch")].filter(Boolean):[]})}
function csWrap(k,html){return html?html.replace('<div class="card">',`<div class="card" data-sec="${k}">`):""}
function deviceFoldersCardHtml(n){
  if(!inFolders(n))return"";
  const sv=srv(n.id);
  return listCard({
    key:"devfld:"+n.id,
    title:"Расположение",
    items:foldersOfDevice(n.id),
    text:f=>[folderPathName(f.id)],
    row:f=>{
      const direct=f.items.includes(n.id);
      const act=direct?`<button type="button" class="btn s" ${onEv("click",onEv.stop,["removeDeviceFromFolder",`${f.id}`,`${n.id}`])}>${i18n("Убрать")}</button>`:"";
      return `<div class="it" ${onEv("click",["goApp","hw"],["pick",`${f.id}`])}><span>${ic("folder")}</span><span>${escHtml(folderPathName(f.id))}<small>${direct?i18n("объект добавлен в эту папку"):i18n("через родительское устройство")}</small></span>${act}</div>`;
    },
    empty:"Не входит ни в одну папку",
    ph:"Имя или путь папки…",
    unit:"папка|папки|папок",
    tools:`<select class="lst-add" aria-label="${i18n("Добавить в папку")}" ${onEv("change",[handOf(n,"ipsrv")?"ipsFolderPick":"addDeviceToFolderPick",onEv.el,n.id])}><option value="" hidden selected>${i18n("+ Добавить в папку…")}</option>${folderOptionGroups("")}</select>`,
    extra:ipsFolderNote(n)+`<p class="sub">${sv?i18n("Запись ведётся на сервер:")+` <b>${escHtml(locName(sv))}</b>`:i18n("Запись не настроена, поэтому объекту не нужен сервер.")}</p>`
  });
}
// Итог прошлого поиска читается только в окне поиска, страницами
const discRead=new Set();
async function discLoad(did){
  if(discRead.has(did)||!can("getDiscovery"))return;
  discRead.add(did);
  const whole={domainId:did,candidates:[]};
  let cursor=null;
  do{const r=await API.get(`/units/${did}/discovery`,{cursor,limit:LIM.pageMax});whole.candidates.push(...r.candidates);cursor=r.nextCursor||null}while(cursor);
  seedFound([whole]);
  if(wizd&&wizd.foundDomain===did&&wizd.devState==="done"){wizd.devResults=foundAll(did);if(app==="hw")gear()}
}
function ensureFoundWizard(did){
  discLoad(did);
  if(wizd&&wizd.mode==="device-add"&&wizd.foundDomain===did&&wizd.foundView===tview)return;
  stopDeviceSearch();                              // чужой поиск дописывал бы в этот список
  const d=domains.find(x=>x.id===did)||domains[0];
  wizdSet(initDeviceWizard({node:null,domain:d,server:null,parent:null,view:tview}));
  wizd.foundDomain=did;wizd.foundView=tview;
  wizd.devResults=foundAll(did);
  wizd.devState="done";
  wizd.folder=domainFolders(did)[0]?.id||flatFolders()[0]?.id||null;
}
function foundCardHtml(did){
  // Ящик открыт — wizd его: панель «Найденных» своего мастера под ним не заводит (потерялись бы форма, файл и выбор)
  if(!planInDrawer())ensureFoundWizard(did);
  return`<div class="card"><div class="cb"><div class="found-foot" id="foundFoot"></div><div id="foundPanel"></div></div></div>`+
    `<p class="sub">Здесь есть поиск в сети, ручной ввод и импорт из файла. Найденные устройства можно добавить все сразу или по одному из дерева. Пока устройство в этом списке, его нет в системе: у него нет идентификатора, папки и записи.</p>`;
}
function foundCardField(rid,key,value){
  const r=wizd.devResults?.find(x=>x.id===rid);if(!r)return;
  r[key]=value;
  // Режим записи держится на архиве: сняли архив — режим больше не про что.
  if(key==="arch"){if(!hasLinkedArchive(value))r.record="none";gear()}
}
function foundPlanOpen(did){pick(did);planOpen();wizStepGo(1)}
function foundDeviceCardHtml(n){
  const r=n.row,did=n.domainId;
  const status=DEVICE_STATUS_LABELS[r.status]||"";
  if(!planInDrawer())ensureFoundWizard(did);
  // Открыли карточку — значит имя из выдачи поиска стало предложенным именем
  // объекта. Иначе поле показывало бы одно, а добавлялось бы другое.
  if(!r.name&&r.discoveredName)r.name=r.discoveredName;
  return card("Найдено в сети",`<span class="bd ${r.status==="ok"?"":"off"}">${escHtml(status)}</span>
      ${r.added?`<span class="bd">Уже добавлено</span>`:""}
      <div class="g" style="margin-top:10px">
        ${fldRo("IP-адрес",r.ip)}${fldRo("Порт",r.port)}${fldRo("MAC",r.mac||"—")}
        ${fldRo("Производитель",r.vendor||"—")}${fldRo("Модель",r.model||"—")}
      </div>`)+
    (r.added?card("Добавлено",`<p class="sub">Устройство уже в системе.</p>
        <button class="btn s" ${onEv("click",["goAddedDevice",`${r.addedId}`])}>Перейти к объекту →</button>`)
      :r.planned?card(i18n("В плане"),`<p class="sub">${i18n("Его ещё нет в системе. Открыть план и нажать «Добавить»")}</p>
        <div class="dev-action-btns dev-action-btns-inline"><button type="button" class="btn s" ${onEv("click",["foundPlanOpen",`${did}`])}>${i18n("Открыть план")}</button><button type="button" class="btn s" ${onEv("click",["planRemove",`${r.planned}`])}>${i18n("Убрать")}</button></div>`)
      :card("Добавить",`<div class="g">
        <div><label>Имя</label><input value="${escHtml(r.name||"")}" placeholder="${escHtml(r.discoveredName||"")}" ${onEv("input",["foundCardField",`${r.id}`,"name",onEv.value])}></div>
        <div><label>Папка</label>${comboGroupHtml(r.group,["foundCardField",`${r.id}`,"group"],{inline:false})}</div>
        <div><label>Логин</label><input value="${escHtml(r.user||"")}" ${onEv("input",["foundCardField",`${r.id}`,"user",onEv.value])}></div>
        <div><label>Пароль</label><input type="password" value="${escHtml(r.pass||"")}" ${onEv("input",["foundCardField",`${r.id}`,"pass",onEv.value])}></div>
        <div><label>Привязать к архиву</label>${comboArchHtml(r.arch,["foundCardField",`${r.id}`,"arch"],{inline:false})}</div>
        <div><label>Режим записи</label>${hasLinkedArchive(r.arch)
          ?`<select ${onEv("change",["foundCardField",`${r.id}`,"record",onEv.value])}>${foundRecordOptions(r)}</select>`
          :`<select disabled tabindex="-1"><option>—</option></select>`}</div>
      </div>
      ${hasLinkedArchive(r.arch)?"":`<p class="sub" style="margin-top:8px">Пока архив не выбран, режим записи задать нельзя. Камера будет только раздавать живое видео.</p>`}
      ${r.status==="bad"?`<div class="nt err" style="margin-top:10px">Работа этого устройства не гарантирована. Консоль не определила производителя и модель.</div>`:""}
      <button class="btn pri" style="margin-top:12px" ${r.status==="bad"?"disabled":""} ${onEv("click",["planAddOne",`${r.id}`])}>${i18n("В план")}</button>
      <p class="sub" style="margin-top:10px">Папка и архив по умолчанию — выбранные в панели найденных; здесь их можно переопределить для этого устройства.</p>`));
}
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({addAllUnalloc,addDeviceToFolderPick,addPickedUnalloc,camConnDetect,camConnSet,camGeoCancel,camGeoDone,
  camGeoMap,camMicType,csAll,csBlkCancel,csBlkEdit,csEditCancel,csEditSet,csGo,csSecToggle,drvEditCancel,drvEditDone,
  drvEditStart,findCamsOnServer,foundCardField,foundPlanOpen,geoOff,geoPick,geoQKey,geoResKey,geoSearch,ipsFaPick,
  ipsFaQ,ipsFaTog,ipsFolderPick,ipsGoTab,lanDomMore,lanFacetClear,lanFacetMore,lanFacetSet,lanReset,
  removeDeviceFromFolder,toggleUnallocAll,toggleUnallocPick});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,DEVICE_STATUS_LABELS,i18n,ic,LB,locName,lu,onEv,onReg,open,searchMatchCache,sel,tab,tblFilt,
  treeMatchCache,tview,uiLang} from "./boot.js";
import {API,can,canWrite,cardFn,cardFns,cardFor,cardHas,domains,handCam,handOf,hwApplyUnit,hwVer,inFolders,isOpReply,
  isSchemaNode,kindAction,kindActionOn,kindProps,KINDS,LIM,nodeKind,opSettle,partTableHtml,propLabel,screenActionKind,
  servers,SF_GROUP,sfEntries,sfEnumText,sfFieldHtml,sfReadOnly,sfText,textOf,unitRec,unitsAll,
  unitsByIds} from "./data-kinds.js";
import {handScreenFields,hwAddUnits,hwEnsure,nodeFieldOff,pfa,pfw,problemText,profHideSet,unitProps,xpropsServer,
  xpropsVals} from "./schema-forms.js";
import {domainFolders,flatFolders,folderAddDevice,folderById,folderDomain,folderPathName,foldersOfDevice,srvLicReason,
  srvLicWhy} from "./system-model.js";
import {askFingerprints,find,hwIdxDrop,ipsrvCameraVideoChannel,ipsrvOwnerNode,isUnallocated,kids,placeInDomain,
  serversAssign,srv,unallocDisplayList,walk} from "./automation-server.js";
import {CARD_FLD_PROP,CARD_SKIP,cardBase,cardClone,cardDraft,cardFldOrig,cardFldVal,cardFolders,
  domainById} from "./drafts.js";
import {deviceStatusDotHtml,ioChannelCascade} from "./net-poll.js";
import {applyFiltersFromState,askConfirm,closeConfirm,closeTreeCtx,escHtml,hlText,setD,toast} from "./nav-toasts.js";
import {fldRo,fs,goTab,hwFlashLanding,mainSeen,pick,renderTreeSoon} from "./tree.js";
import {card} from "./export-template.js";
import {foundAll,seedFound} from "./tree-slices.js";
import {gear,tabsForHand} from "./card-tabs.js";
import {pageGroups,pagerHtml,pageSlice,plural,resetPage} from "./pager.js";
import {lan,LAN_HW,lanIsDomain,lanIsPlace,lanSysDevices,listCard,listFound,listSearchHtml,matchTbl,
  periphStateWord} from "./tables.js";
import {dwArcDomain} from "./detectors.js";
import {allNodes,PTZ_DRV_GROUP,WASH_DRV_GROUP} from "./camera-frame.js";
import {lanTabOpen} from "./server-props.js";
import {accFlash} from "./access-roles.js";
import {optVal,SETTINGS} from "./access-groups.js";
import {initDeviceWizard,stopDeviceSearch,wizd,wizdSet} from "./journal.js";
import {hasLinkedArchive,refreshDeviceSearch,setDeviceSearchWhere} from "./found-filter.js";
import {edgeOn,ipsrvCameras,recEdge,rw} from "./storage.js";
import {catalogModels,devPassToggleBtn,foundRecordOptions,GEO_LIM,isRtspVendor,modelNoAddr} from "./device-add.js";
import {comboArchHtml,comboGroupHtml,comboModelHtml,comboVendorHtml} from "./combo.js";
import {planInDrawer,planOpen} from "./device-plan.js";
import {wd,wizStepGo} from "./add-wizard.js";
import {paint} from "./paint.js";
import {serverNameOf} from "./bulk-ops.js";
import {opKey} from "./queue.js";
import {CBX_MIN} from "./long-list.js";
export {acfaTableHtml,addAllUnalloc,addDeviceToFolder,addDeviceToFolderPick,addPickedUnalloc,addUnallocServers,
  camAddrBlock,camConnDetect,camConnHtml,camConnSet,camConnVal,camGeoCancel,camGeoClose,camGeoDone,camGeoMap,
  camMicAsked,camMicLoad,camMicType,camRtsp,cardNoAddr,collectAcfaRows,CS_DL_F,CS_LOCK_SKIP,CS_SEC_FIELDS,CS_SW_XP,
  csAll,csAnim,csBlkCancel,csBlkEdit,csBlkLock,csBlkSnap,csChanged,csClosed,csDirtyList,csDirtyListSet,csDl,csEdit,
  csEditable,csEditBtns,csEditCancel,csEditOn,csEditSet,csFocus,csGeoHtml,csGo,csHead,csIdentDrv,csIdentDrvEdit,
  csIdentDrvFields,csIdentDrvRows,csIdentDrvShown,csLeave,csLeaveAsk,csLockHtml,csOpenTabs,csPlaceSnap,csSearchInput,
  csSecEl,csSecOf,csSecSet,csSecToggle,csSumOf,csSwRestore,csSwSnap,csSwTake,csSwTouchKid,csTabWrap,csTitleOf,csWrap,
  devDraftDrop,devDrafts,deviceFolderNote,deviceFoldersCardHtml,discLoad,discRead,DRV_EDGE,DRV_IDENT,drvChanged,
  drvChg,drvConds,drvEdgeMerged,drvEditCancel,drvEditDone,drvEditStart,drvEveryProps,drvGroupCardHtml,drvGroupDev,
  drvGroupOf,drvGroupProps,drvGroups,drvHint,drvIf,drvKey,drvMain,drvOn,drvParams,drvPut,drvSchema,drvSchemaGot,
  drvSchemaWait,drvSecsHtml,drvSend,drvSnap,drvSolve,drvSrvVal,drvTabOf,drvTake,drvTarget,drvUnitSchema,drvVal,
  drvVals,drvValText,ensureFoundWizard,findCamsOnServer,fldLbl,folderOptionGroups,foundCardField,foundCardHtml,
  foundDeviceCardHtml,foundPlanOpen,GEO_ARROW_PX,GEO_FALLBACK,GEO_LEAFLET,geoAz,geoBusy,geoDlgOpen,geoFootPaint,geoGo,
  geoLib,geoLim,geoLoadLib,geoMap,geoMapInit,geoNum,geoOff,geoPick,geoQKey,geoRefocus,geoResKey,geoResOpen,geoResShow,
  geoSearch,geoStart,geoText,IPS_ERR_FLD,IPS_REPL_FLD,ipsCamConnHtml,ipsFa,ipsFaApply,ipsFaCams,ipsFaPaint,ipsFaPick,
  ipsFaQ,ipsFaSet,ipsFaTog,ipsFolderAsk,ipsFolderNote,ipsFolderPick,ipsGoTab,ipsLim,ipsModeSet,ipsModeWrite,
  ipsPortLimits,ipsPtz,ipsReplaceBlock,ipsReplaceErr,ipsReplaceOf,ipsReplaceRows,ipsReplaceRun,ipsRgText,ipsSendOn,
  ipsSrvErr,ipsSrvErrSet,LAN_BIND_LAB,LAN_DOM_PAGE,LAN_REC_LAB,lanDevEnsure,lanDevRead,lanDims,lanDomDone,lanDomMore,
  lanDomMoreHtml,lanDomNoteHtml,lanDomPage,lanDomRead,lanDomState,lanFacetClear,lanFacetMore,lanFacetOn,lanFacetSet,
  lanFacetTab,lanFacetVals,lanIpsrvs,lanNoCamHtml,lanPrime,lanReset,lanSrvTab,micTypeFieldHtml,micTypeProp,micTypeSrv,
  micTypeVal,redrawUnalloc,removeDeviceFromFolder,streamsModeHas,streamsModeOf,streamsModeWrite,swCol,swGroups,
  tctxWhy,toggleUnallocAll,toggleUnallocPick,unallocAddable,unallocBulkBar,unallocIpBtn,unallocIpFoot,unallocKey,
  unallocPick,unallocPicked,unallocSel,unallocServersHtml,unallocShown};
