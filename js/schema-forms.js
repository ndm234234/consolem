// ── Мультикамерный трекер: карты и источники в черновике карточки (F63, F197, F198, F232, F233) ──
// Как Axxon One (GlobalTrackerController): строки источников клиент считает сам — по выбранным картам (mapIds), камерам
// на этих картах и их детекторам с распознаванием. Карту рисуют в клиенте мониторинга (вид monitor.map), конфигуратор
// её только читает. Сервер хранит mapIds и sources и правило распознавания не проверяет.
const TRK_KIND="tracker.global",TRK_MAP="monitor.map",TRK_FACE=new Set(["faceVA","faceTV","faceVL"]);
// Распознавание включено: нейротрекер — «Поиск похожих», детектор лиц — «Биометрические данные» (нет поля — да)
function trkRecog(p){return p.analyticsKind==="neural"?p.similarSearch===true:TRK_FACE.has(p.analyticsKind)?p.biometricData!==false:false}
// Свойства детектора для правила распознавания: полная запись дерева свежее записи кэша трекера (её читали один раз,
// а детектор могли поменять после этого в его окне)
function trkDetProps(d){
  const n=find(d.uid)?.n;
  return n&&!n._row?{analyticsKind:n.analyticsKind,similarSearch:n.similarSearch,biometricData:n.biometricData}:d.p;
}
// Карты домена: читаются один раз за загрузку страницы, как списки лиц (вид без create, rename, delete)
const trkMapStore={load:null,done:false,failed:false,none:false,items:[]};
// Вида карты у системы нет (другой бэкенд, старый стенд): блока «Карты» нет, источники — строки «вне карт», их можно убрать
function trkMapsEnsure(){
  if(trkMapStore.load)return;
  if(!KINDS.has(TRK_MAP)){Object.assign(trkMapStore,{done:true,none:true,items:[]});return}
  trkMapStore.load=unitsAll({kind:TRK_MAP}).then(r=>{trkMapStore.items=r;trkMapStore.done=true}).catch(()=>{trkMapStore.failed=true}).then(()=>{if(app==="hw")gear()});
}
function trkMapsOf(n){const dom=nodeDomainId(n);return trkMapStore.items.filter(m=>!dom||!m.domainId||m.domainId===dom).sort((a,b)=>locName(a).localeCompare(locName(b),"ru",{numeric:true}))}
function trkMapCams(m){return m?.properties?.cameras||[]}
// Камеры выбранных карт и их детекторы: запись камеры пачкой по uid, детекторы — по камере. uid → {name, dets} | "wait" | "fail"
const trkCamStore=new Map();
// Кэш карт, камер и детекторов живёт, пока открыта карточка одного трекера: открыли снова или другую — читаем заново
// (детектор могли создать, изменить или удалить в другом окне)
let trkCardId=null;
function trkCacheFor(id){
  if(trkCardId===id)return;
  trkCardId=id;trkCamStore.clear();trkLoading.clear();trkGone.clear();
  Object.assign(trkMapStore,{load:null,done:false,failed:false,none:false,items:[]});
}
function trkCamsEnsure(ids){
  const need=[...new Set(ids)].filter(id=>!trkCamStore.has(id));
  if(!need.length)return;
  need.forEach(id=>trkCamStore.set(id,"wait"));
  (async()=>{
    try{
      const cams=[];
      for(let i=0;i<need.length;i+=LIM.idsMax)cams.push(...(await API.get("/units",{ids:need.slice(i,i+LIM.idsMax).join(",")})).items);
      // Детекторы — по камере, не больше 6 запросов сразу: на большой карте сотни камер
      const dets=[];
      for(let i=0;i<need.length;i+=6)dets.push(...await Promise.all(need.slice(i,i+6).map(id=>unitsAll({implements:"vms.detector/1",parentId:id}))));
      need.forEach((id,i)=>{const c=cams.find(x=>x.uid===id);trkCamStore.set(id,c?{name:c.name,dets:dets[i].map(u=>({uid:u.uid,name:u.name,p:u.properties||{}}))}:"fail")});
    }catch(e){need.forEach(id=>trkCamStore.set(id,"fail"))}
    if(app==="hw")gear();
  })();
}
function trkCamOfSrc(uid){
  for(const [cid,c] of trkCamStore)if(c&&c.dets&&c.dets.some(d=>d.uid===uid))return cid;
  return find(uid)?.p?.id;
}
// Источник не на выбранных картах (строка дерева короткая): читаем его и камеру, пока — «Загрузка…»
// Детектора нет на сервере (удалили) — строка «Детектор не найден», её можно только убрать
const trkLoading=new Set(),trkGone=new Set();
function trkSrcLoad(uid){
  if(trkLoading.has(uid))return;
  trkLoading.add(uid);
  hwEnsure([uid]).then(()=>{const pid=find(uid)?.p?.id;return hwFullAll([uid,pid].filter(Boolean))}).catch(()=>{}).then(()=>{if(!find(uid))trkGone.add(uid);if(app==="hw")gear()});
}
// Строки таблицы: st — ok, noCalibration, notSelected, noDetector, noCamera, wait, fail; внизу — источники вне карт
// (offMap) и без распознавания (noRecog): их можно только убрать
function trkRows(n){
  const ids=n.props?.mapIds||[],src=new Set(n.props?.sources||[]),maps=trkMapsOf(n).filter(m=>ids.includes(m.uid));
  trkCamsEnsure(maps.flatMap(m=>trkMapCams(m).map(c=>c.camera)));
  const rows=[],seen=new Set();
  maps.forEach(m=>{
    const cams=trkMapCams(m);
    if(!cams.length){rows.push({map:m,st:"noCamera"});return}
    cams.forEach(c=>{
      const info=trkCamStore.get(c.camera);
      if(!info||info==="wait"||info==="fail"){rows.push({map:m,st:info==="fail"?"fail":"wait"});return}
      const ds=info.dets.filter(d=>trkRecog(trkDetProps(d)));
      if(!ds.length){rows.push({map:m,cam:info.name,camId:c.camera,st:"noDetector"});return}
      ds.forEach(d=>{const on=src.has(d.uid);seen.add(d.uid);rows.push({map:m,cam:info.name,camId:c.camera,det:d.name,detId:d.uid,on,st:on?(c.calibrated?"ok":"noCalibration"):"notSelected"})});
    });
  });
  [...src].filter(u=>!seen.has(u)).forEach(u=>{
    if(trkGone.has(u)){rows.push({other:true,map:null,detId:u,on:true,st:"gone"});return}
    const f=find(u),d=f?.n,cam=f?.p,wait=!d||d._row||!cam||cam._row;
    if(wait)trkSrcLoad(u);
    const m=!wait&&maps.find(x=>trkMapCams(x).some(c=>c.camera===cam.id));
    rows.push({other:true,map:m||null,cam:cam&&!wait?locName(cam):null,camId:cam?.id,det:d&&!wait?locName(d):null,detId:u,on:true,st:wait?"wait":m?"noRecog":"offMap"});
  });
  return rows;
}
const TRK_ST={ok:["Работает","st-run"],noCalibration:["Камера на карте не откалибрована","st-license"],notSelected:["Детектор не выбран","st-off"],
  noDetector:["Нет детекторов с распознаванием","st-off"],noCamera:["На карте нет камер","st-off"],offMap:["Камеры нет на выбранных картах","st-license"],
  noRecog:["У детектора выключено распознавание","st-license"],gone:["Детектор не найден","st-nosignal"],wait:["Загрузка…","st-off"],fail:["Консоль не прочитала камеру","st-nosignal"]};
const TRK_TIP={notSelected:"Отметить детектор, чтобы трекер взял его треки.",
  noCamera:"Поставить камеры на карту в клиенте мониторинга.",fail:"Обновить страницу.",
  gone:"Детектора нет на сервере. Снять галочку, чтобы убрать источник.",noCalibration:"Откалибровать камеру на карте в клиенте мониторинга. Без калибровки трекер не кладёт трек на карту.",
  noDetector:"Включить «Поиск похожих» у нейротрекера или «Биометрические данные» у детектора лиц этой камеры.",
  offMap:"Камеры этого детектора нет на выбранных картах. Трекер не покажет её треки. Снять галочку, чтобы убрать источник.",
  noRecog:"У детектора выключено распознавание. Трекер не получает от него треки. Снять галочку, чтобы убрать источник."};
function trkMapsHtml(n){
  trkMapsEnsure();
  const ro=!canWrite(n,"mapIds"),ids=n.props?.mapIds||[],maps=trkMapsOf(n);
  if(trkMapStore.none)return"";
  if(!trkMapStore.done)return card("Карты",`<p class="sub">${i18n(trkMapStore.failed?"Консоль не прочитала карты. Обновить страницу.":"Загрузка…")}</p>`);
  const camN=m=>{const k=trkMapCams(m).length;return k?`${k} ${i18n(plural(k,"камера|камеры|камер"))}`:i18n("нет камер")};
  return listCard({key:"trkmaps:"+n.id,title:"Карты",items:maps,text:m=>[locName(m)],ph:"Имя карты…",unit:"строка|строки|строк",
    head:maps.length?` <span class="sub" data-trk-mapsum>${i18n("Выбрано")}: ${ids.filter(x=>maps.some(m=>m.uid===x)).length} ${i18n("из")} ${maps.length}</span>`:"",
    empty:"В домене нет карт. Создать карту в клиенте мониторинга.",
    note:`<p class="sub">${i18n("Трекер показывает треки на выбранных картах. Карты рисуют в клиенте мониторинга.")}</p>`,
    wrap:rows=>`<table class="acc-tbl" data-trk-maps><colgroup><col style="width:32px"><col><col style="width:160px"></colgroup><tbody>${rows}</tbody></table>`,
    row:m=>{const on=ids.includes(m.uid),nm=escHtml(locName(m));
      return`<tr data-trk-map="${escHtml(m.uid)}"><td class="lan-chk"><input type="checkbox" ${on?"checked":""} ${ro?"disabled":""} aria-label="${nm}" ${onEv("change",["trkMapToggle",`${n.id}`,`${m.uid}`])}></td><td>${nm}</td><td class="sub">${escHtml(camN(m))}</td></tr>`}});
}
function trkSourcesHtml(n){
  trkCacheFor(n.id);
  const ro=!canWrite(n,"sources"),ids=n.props?.mapIds||[];
  const maps=trkMapsHtml(n);
  if(!trkMapStore.done)return maps;
  const rows=trkRows(n),nSrc=(n.props?.sources||[]).length;
  const stH=r=>{const[t,c]=TRK_ST[r.st],tip=TRK_TIP[r.st];return`<span class="st-dot ${c}"></span><span${tip?` data-tip="${escHtml(i18n(tip))}"`:""}>${escHtml(i18n(t))}</span>`};
  const chk=r=>r.detId?`<input type="checkbox" ${r.on?"checked":""} ${ro||(r.other&&!r.on)?"disabled":""} aria-label="${escHtml(r.det||"")}" ${onEv("change",["trkSrcToggle",`${n.id}`,`${r.detId}`])}>`:"";
  const dash=v=>v==null?`<span class="sub">—</span>`:escHtml(v);
  const body=listBodyHtml({key:"trksrc:"+n.id,items:rows,text:r=>[r.map?locName(r.map):i18n("Не на выбранных картах"),r.cam,r.det,i18n(TRK_ST[r.st][0])],ph:"Карта, камера или детектор…",unit:"строка|строки|строк",
    empty:ids.length?"На выбранных картах нет камер.":"Выбрать карты. Таблица покажет камеры выбранных карт и их детекторы.",
    wrap:rs=>`<table class="acc-tbl" data-trk-src-tbl><colgroup><col style="width:22%"><col style="width:22%"><col><col style="width:30%"></colgroup><thead><tr><th>${i18n("Карта")}</th><th>${i18n("Камера")}</th><th>${i18n("Детектор")}</th><th>${i18n("Состояние")}</th></tr></thead><tbody>${rs}</tbody></table>`,
    row:r=>`<tr data-trk-row="${escHtml(r.st)}"${r.detId?` data-trk-src="${escHtml(r.detId)}"`:""}><td>${r.map?escHtml(locName(r.map)):`<span class="sub">${i18n("Не на выбранных картах")}</span>`}</td><td>${dash(r.cam)}</td><td><span style="display:flex;gap:8px;align-items:center">${chk(r)}${dash(r.det)}</span></td><td>${stH(r)}</td></tr>`});
  return maps+card("Источники",`<p class="sub">${i18n("Источник — детектор с включённым распознаванием: «Поиск похожих» у нейротрекера или «Биометрические данные» у детектора лиц. Отметить детекторы, чьи треки трекер покажет на карте.")}</p>`+body,` <span class="sub" data-trk-srcsum>${i18n("Выбрано")}: ${nSrc}</span>`);
}
// Детектор или карта создан, изменён или удалён (здесь или другим клиентом): кэш трекера читается заново
function trkEvent(m){
  const det=handScreen(m.kind)==="det",map=m.kind===TRK_MAP;
  if(!det&&!map)return;
  if(map)Object.assign(trkMapStore,{load:null,done:false,failed:false,none:false,items:[]});
  trkCamStore.clear();trkGone.clear();trkLoading.clear();
  if(app==="hw"&&nodeKind(find(sel)?.n||{})===TRK_KIND)gear();
}
function trkMapText(v){
  const l=Array.isArray(v)?v:[];
  return l.length?l.map(u=>{const m=trkMapStore.items.find(x=>x.uid===u);return m?locName(m):u}).join(", "):"—";
}
function trkSrcSet(id,list){
  const n=find(id)?.n;if(!n)return;
  (n.props||(n.props={})).sources=list;
  sfChanged("card",id,"sources");gear();
}
function trkSrcToggle(id,uid){
  const n=find(id)?.n;if(!n)return;
  const s=n.props?.sources||[];
  trkSrcSet(id,s.includes(uid)?s.filter(x=>x!==uid):[...s,uid]);
}
// Карту сняли — источники камер, которых нет на оставшихся картах, уходят из черновика (как removeSourcesNotOnRemainingMaps
// в Axxon One). Источник, камеру которого консоль ещё не знает, остаётся
function trkMapToggle(id,uid){
  const n=find(id)?.n;if(!n)return;
  const cur=n.props?.mapIds||[],next=cur.includes(uid)?cur.filter(x=>x!==uid):[...cur,uid];
  (n.props||(n.props={})).mapIds=next;
  sfChanged("card",id,"mapIds");
  if(next.length<cur.length){
    const keep=new Set(trkMapsOf(n).filter(m=>next.includes(m.uid)).flatMap(m=>trkMapCams(m).map(c=>c.camera)));
    const src=n.props.sources||[],left=src.filter(u=>{const c=trkCamOfSrc(u);return!c||keep.has(c)});
    if(left.length<src.length){
      n.props.sources=left;sfChanged("card",id,"sources");
      const k=src.length-left.length;
      toast(`${i18n("Консоль убрала источники, камер которых нет на выбранных картах:")} ${k}`);
    }
  }
  gear();
}
// План карточки по схеме: строка на свойство, подпись — x-label
function schemaDiff(live,snap,owner,out){
  const a=live.props||{},b=snap.props||{},ps=schemaOf(live)?.properties||{};
  new Set([...Object.keys(b),...Object.keys(a)]).forEach(f=>{
    if(JSON.stringify(a[f])===JSON.stringify(b[f]))return;
    const p=ps[f]||{},from=b[f]===undefined?undefined:cardClone({v:b[f]}).v,to=a[f]===undefined?undefined:cardClone({v:a[f]}).v;
    const sv=live===owner&&cardBase?.id===live.id?cardBase.srv?.["props."+f]:null;
    // Карты трекера — не в дереве: имя берём из списка карт, а не из кэша дерева (иначе план покажет uid)
    const tx=(v,sec)=>f==="mapIds"&&nodeKind(live)===TRK_KIND?trkMapText(v):sfText(p,v,sec);
    out.push({node:live,key:"props",schemaProp:f,from,to,label:(live!==owner?`«${locName(live)}»: `:"")+propLabel(p,f),fromT:tx(from,!!live._sec?.[f]),toT:tx(to),...(sv?{srvId:"p:"+f,srvT:tx(sv.v)}:{})});
  });
}
// Проверка правки сервером до плана: ошибки — на поля формы, план не открывается
async function schemaValidate(n,d){
  cardFn(n,"check.begin")?.(n);
  const patch={};
  // Шаги моста — правка других объектов: в проверку своего объекта не идут
  (cardApiItems(n,d.filter(r=>!r.bridge))||[]).forEach(x=>{
    if(x.patch?.name!=null)patch.name=x.patch.name;
    // bindings — по шагу на действие: в проверку они идут одной картой, а не затирают друг друга
    if(x.patch?.properties)Object.entries(x.patch.properties).forEach(([k,v])=>{
      const pr=patch.properties||(patch.properties={});
      pr[k]=k==="bindings"&&v&&pr[k]&&typeof v==="object"&&typeof pr[k]==="object"?{...pr[k],...v}:v;
    });
  });
  if(!Object.keys(patch).length)return true;
  let r;
  try{r=await API.post("/units/validate",{items:[{uid:n.id,patch}]})}catch(e){toast(problemText(e));return false}
  const errs=(r.items||[]).flatMap(x=>x.errors||[]);
  if(!errs.length){schemaErrs.delete(n.id);schemaErrRaw.delete(n.id);if(suiFrame?.uid===n.id)suiFrame.errs=null;return true}
  schemaErrRaw.set(n.id,errs);
  const map={},schema=schemaOf(n);
  errs.forEach(e=>{const f=sfPointer(e.field,schema),tt=cardFn(n,"check.err")?.(n,e)??null;if(!(f in map))map[f]=handOf(n,"kbd")&&f==="bindings"?kbErrText(n,e):tt||sfErrText(schema,e)});
  cardFn(n,"check.end")?.(n);
  schemaErrs.set(n.id,map);
  // Problem для страницы — как у сервера (errsProblem): первая ошибка — в code, field и params, все — в errors
  if(suiFrame?.uid===n.id){
    const e0=errs[0]||{},pr={code:e0.code||"VALIDATION_FAILED",message:i18n("Сервер не примет правку"),errors:errs};
    if(typeof e0.field==="string")pr.field=e0.field;
    if(e0.params)pr.params=e0.params;
    suiErrors(n,pr);
  }
  if(sel===n.id&&app==="hw")gear();
  toast(`${i18n("Сервер не примет правку")} — ${Object.values(map)[0]}`);
  return false;
}
// Кнопка «Добавить» у объекта, под которым что-то создаётся
// В корне — только виды без своего мастера: у камеры, сервера, папки, домена мастера свои
function schemaKindsUnder(n){
  const pk=n?nodeKind(n):null;
  return[...KINDS.values()].filter(k=>kindCan(k.kind,"create")&&(k.createParents||[]).includes(pk)&&can("createUnits")&&(n||isSchemaKind(k.kind))).map(k=>k.kind);
}
function schemaAddBtn(n){
  if(app!=="hw"||!schemaKindsUnder(n).length)return"";
  return`<button type="button" class="btn s" data-schema-add ${onEv("click",["schemaAddOpen",n.id])}>${lu("plus")}${i18n("Добавить")}</button>`;
}
// ── Мастер добавления по схеме: вид — из GET /units/{uid}/creatable (или createParents), поля — схема вида ──
let swd=null;
function swdSchema(){const x=swd?.offer.find(o=>o.kind===swd.kind);return x?.schema||KINDS.get(swd?.kind)?.schema||null}
// Плагин на сервере (F82): тот же мастер, в списке — только виды плагинов; вид и есть модуль (ModuleName в Axxon One)
function pluginKindsUnder(n){return schemaKindsUnder(n).filter(k=>KINDS.get(k)?.origin?.plugin)}
// Мастер плагина открывают с сервера или с домена: сервер — поле мастера, модули читаются у выбранного сервера
function pluginServersOf(domId){return servers.filter(s=>SERVER_DOMAIN[s.id]===domId&&!isUnallocated(s.id))}
function pluginDomainOk(dom){return pluginServersOf(dom.id).some(s=>pluginKindsUnder(s).length)}
function pluginTitle(w){const p=w.fromDomain?null:find(w.parent)?.n;return p?i18n("Добавить плагин на сервер «{имя}»").replace("{имя}",escHtml(locName(p))):i18n("Добавить плагин")}
function pluginAddOpen(uid){
  const n=find(uid)?.n;if(!n)return;
  const dom=handOf(n,"domain"),domId=dom?n.id:nodeDomainId(n),opts=pluginServersOf(domId);
  const sid=dom?(opts.find(x=>x.online!==false&&pluginKindsUnder(x).length)||opts.find(x=>x.online!==false)||opts[0])?.id:uid;
  if(!sid)return;
  swd={parent:sid,domainId:domId,plugin:true,fromDomain:dom,srvOpts:opts.map(x=>x.id),offer:[],kind:null,name:"",props:{},errs:{},key:opKey(),tok:0,busy:true};
  openBulkModal(pluginTitle(swd),schemaWizardHtml(null,sid),
    `<button type="button" class="btn" ${onEv("click",["closeBulkModal"])}>${i18n("Отмена")}</button><button type="button" class="btn pri" id="swCreate" data-loading aria-busy="true" aria-disabled="true" data-tip="${escHtml(i18n("Консоль читает модули сервера…"))}" ${onEv("click",["schemaCreate"])}>${i18n("Создать")}</button>`,"bbox-wide");
  pluginLoad(sid);
}
// Модули выбранного сервера: GET /units/{сервер}/creatable. Ответ по прежнему серверу (tok) отбрасывается;
// модуль, которого новый сервер не даёт, сбрасывается на первый доступный
async function pluginLoad(sid){
  const w=swd;if(!w?.plugin)return;
  const tok=++w.tok;w.parent=sid;w.busy=true;pluginPaint();
  let offer=[];
  try{offer=can("getCreatable")?(await API.get(`/units/${sid}/creatable`)).items||[]:schemaKindsUnder(find(sid)?.n).map(k=>({kind:k,allowed:true}))}
  catch(e){if(swd===w&&w.tok===tok)toast(problemText(e))}
  if(swd!==w||w.tok!==tok)return;
  w.offer=offer.filter(x=>KINDS.get(x.kind)?.origin?.plugin);
  const first=w.offer.find(x=>x.kind===w.kind&&x.allowed)||w.offer.find(x=>x.allowed);
  if(!first){w.kind=null;w.props={};w.errs={}}
  else if(first.kind!==w.kind){w.kind=first.kind;w.props=sfDefaults(swdSchema());w.errs={}}
  w.busy=false;pluginPaint();
}
function pluginPaint(){
  if(!swd?.plugin)return;
  document.getElementById("bmTitle").innerHTML=pluginTitle(swd);
  schemaWizRepaint();
  // Идёт чтение модулей — «Создать» занята (data-loading), а не выключена; нет модулей — выключена
  const b=document.getElementById("swCreate");
  if(b){
    const busy=!!swd.busy;
    b.toggleAttribute("data-loading",busy);b.toggleAttribute("aria-disabled",false);
    if(busy){b.setAttribute("aria-busy","true");b.setAttribute("aria-disabled","true");b.setAttribute("data-tip",i18n("Консоль читает модули сервера…"))}
    else{b.removeAttribute("aria-busy");b.removeAttribute("aria-disabled");b.removeAttribute("data-tip")}
    b.disabled=!busy&&!swd.kind;
  }
}
function pluginWizServer(v){if(swd?.plugin&&v!==swd.parent)pluginLoad(v)}
async function schemaAddOpen(parentUid,kind,domainId){
  const p=parentUid?find(parentUid)?.n:null;
  if(parentUid&&!p)return;
  let offer;
  if(p&&can("getCreatable")){
    try{offer=(await API.get(`/units/${parentUid}/creatable`)).items||[]}catch(e){toast(problemText(e));return}
  }else offer=schemaKindsUnder(p).map(k=>({kind:k,allowed:true}));
  const first=(kind&&offer.find(x=>x.kind===kind&&x.allowed))||offer.find(x=>x.allowed);
  if(!first){toast(offer.length?`${i18n("Создать нельзя")} — ${problemText(offer[0].reason)}`:"Под этим объектом нельзя создать объекты");return}
  swd={parent:parentUid||null,domainId:p?nodeDomainId(p):domainId||domainFilter||domains[0]?.id||null,offer,kind:first.kind,name:"",props:{},errs:{},key:opKey()};
  swd.props=sfDefaults(swdSchema());
  const pn=p?` «${escHtml(locName(p))}»`:"";
  openBulkModal(`${i18n("Добавить")}${pn?` ${i18n("под")}${pn}`:""}`,schemaWizardHtml(swd.kind,swd.parent),
    `<button type="button" class="btn" ${onEv("click",["closeBulkModal"])}>${i18n("Отмена")}</button><button type="button" class="btn pri" id="swCreate" ${onEv("click",["schemaCreate"])}>${i18n("Создать")}</button>`,"bbox-wide");
}
function schemaWizardHtml(kind,parentUid){
  const o=swd&&swd.kind===kind?swd:{offer:[{kind,allowed:true}],props:{},errs:{},name:""};
  // Плагин: первое поле — сервер; пока модули читаются или сервер их не даёт, остальных полей нет
  const sw=swd?.plugin&&o===swd?swd:null;
  const srvF=sw?`<div><label>${i18n("Сервер")}</label><select id="swServer" ${onEv("change",["pluginWizServer",onEv.value])}>${sw.srvOpts.map(id=>{const x=find(id)?.n;return`<option value="${escHtml(id)}" ${id===sw.parent?"selected":""}>${escHtml(locName(x||{}))}${x?.online===false?" — "+i18n("нет связи"):""}</option>`}).join("")}</select></div>`:"";
  if(sw&&!sw.kind)return`<div class="g">${srvF}</div>${sw.busy?`<p class="sub" style="margin:10px 0 0">${i18n("Загрузка…")}</p>`:`<div class="nt bk-warn">${i18n("Сервер «{имя}» не даёт создать плагин.").replace("{имя}",escHtml(locName(find(sw.parent)?.n||{})))}</div>`}`;
  const sc=o===swd?swdSchema():KINDS.get(kind)?.schema,req=new Set(sc?.required||[]);
  const plug=o===swd&&swd.plugin,pl=x=>plug&&KINDS.get(x.kind)?.origin?.plugin?` (${escHtml(KINDS.get(x.kind).origin.plugin)})`:"";
  const opts=o.offer.map(x=>`<option value="${escHtml(x.kind)}" ${x.kind===kind?"selected":""} ${x.allowed?"":"disabled"}>${escHtml(kindText(x.kind))}${pl(x)}${x.allowed?"":` — ${escHtml(problemText(x.reason))}`}</option>`).join("");
  const fields=sfEntries(sc).filter(([,p])=>!p.readOnly&&!p["x-future"]).map(([f,p])=>sfFieldHtml("wiz",kind,f,p,o.props[f],{ro:sfReadOnly(p,true),err:o.errs[f],req:req.has(f),schema:sc})).join("");
  const p=parentUid?find(parentUid)?.n:null;
  return`<div class="g">${srvF}<div><label>${i18n(plug?"Модуль":"Вид")}</label><select id="swKind" ${sw?.busy?"disabled":""} ${onEv("change",["schemaWizKind",onEv.value])}>${opts}</select></div>
    <div><label>${i18n("Имя")}</label><input type="text" data-sw-name value="${escHtml(o.name)}"${o.errs.name?` class="bad sf-bad" data-tip="${escHtml(o.errs.name)}"`:""} placeholder="${escHtml(i18n("по умолчанию — даст сервер"))}" ${onEv("input",["schemaWizName",onEv.value])}></div>
    ${fields}</div>${o.errs[""]?`<div class="nt bk-warn">${escHtml(o.errs[""])}</div>`:""}
    <p class="sub" style="margin:10px 0 0">${p?`${i18n("Родитель")}: «${escHtml(locName(p))}». `:""}${i18n("Консоль создаёт объект сразу, без плана. Удалить объект можно в его карточке.")}</p>`;
}
function schemaWizRepaint(){const b=document.getElementById("bmBody");if(b&&swd)b.innerHTML=schemaWizardHtml(swd.kind,swd.parent)}
function schemaWizKind(v){if(!swd||swd.busy)return;swd.kind=v;swd.errs={};swd.props=sfDefaults(swdSchema());schemaWizRepaint()}
function schemaWizName(v){if(!swd)return;swd.name=v;delete swd.errs.name}
async function schemaCreate(){
  if(!swd||!swd.kind||swd.busy)return;
  const w=swd,btn=document.getElementById("swCreate");if(btn)btn.disabled=true;
  const item={kind:w.kind,parentId:w.parent,domainId:w.domainId,properties:cardClone(w.props)};
  if(w.name.trim())item.name=w.name.trim();
  const fail=(e)=>{
    const list=e.errors?.length?e.errors:[e];
    w.errs={};list.forEach(x=>{const f=x.field?sfPointer(x.field):"";w.errs[f]=x.field?sfErrText(swdSchema(),x):x.message||problemText(x.code)});
    schemaWizRepaint();toast(Object.values(w.errs)[0]);
  };
  try{
    const r=await API.post("/units",{idempotencyKey:w.key,items:[item]});
    if(r.failed?.length){w.key=opKey();fail(r.failed[0]);return}
    const units=r.done.flatMap(d=>d.units||[]);
    await hwEnsure(units.map(u=>u.parentId));
    hwAddUnits(units);
    if(swd===w){swd=null;closeBulkModal()}
    toast(`${i18n("Создан объект")} «${units[0]?.name||""}»`);
    const n=units[0]&&find(units[0].uid)?.n;if(n)jumpToNode(n);
  }catch(e){w.key=opKey();if(e?.problem)fail(e.problem);else toast(problemText(e))}
  finally{if(btn)btn.disabled=false}
}
// ── Команды объекта: ActionDescriptor из /kinds → POST /units/{uid}/actions/{id} ──
// Параметры — форма по ActionDescriptor.params; confirm.typeCount — подтверждение вводом числа; итог — по result
let actd=null;
function actdSet(v){return actd=v}
// Действие только для правил (ruleOnly) вызовом не идёт — сервер отвечает 404: кнопки у него нет
function unitActDesc(uid,id){const n=find(uid)?.n;return(KINDS.get(nodeKind(n))?.actions||[]).find(a=>a.id===id&&!a.ruleOnly)||null}
function unitActionsHtml(n){
  const disc=discAction(nodeKind(n));
  // Команда вида (scope без unit) на адресе объекта — 404: у неё своя кнопка ниже (kindActionsHtml)
  const acts=(KINDS.get(nodeKind(n))?.actions||[]).filter(a=>!a.ruleOnly&&a!==disc&&(a.scope||["unit"]).includes("unit"));
  if(!acts.length||!can("runUnitAction"))return"";
  const btns=acts.map(a=>`<button type="button" class="btn s" data-act="${escHtml(a.id)}" ${n.derived?"disabled":""} ${onEv("click",["unitAct",n.id,a.id])}>${escHtml(textOf(a.label)||a.id)}${a.execution==="longRunning"?` <span class="sub">${i18n("долго")}</span>`:""}</button>`).join(" ");
  return`<div class="card" data-schema-acts><div class="ch">${i18n("Команды")}</div><div class="cb"><div class="hd-act" style="flex-wrap:wrap;gap:6px">${btns}</div></div></div>`;
}
// Команды вида (scope ∋ kind, POST /kinds/{kind}/actions/{id}) в карточке объекта вида (запрос w2c 083741Z, п. 2): объекта
// в запросе нет, поэтому блок отдельный. Команда, которую вид даёт и объекту, уже есть среди команд объекта
function kindActionsHtml(n){
  const kind=nodeKind(n),unitToo=can("runUnitAction");
  const acts=(KINDS.get(kind)?.actions||[]).filter(a=>!a.ruleOnly&&kindActionOn(kind,a.id)&&!(unitToo&&(a.scope||["unit"]).includes("unit")));
  if(!acts.length)return"";
  const btns=acts.map(a=>`<button type="button" class="btn s" data-kact="${escHtml(a.id)}" ${onEv("click",["kindAct",n.id,a.id])}>${escHtml(textOf(a.label)||a.id)}</button>`).join(" ");
  return`<div class="card" data-schema-kacts><div class="ch">${i18n("Команды вида")}</div><div class="cb"><div class="hd-act" style="flex-wrap:wrap;gap:6px">${btns}</div></div></div>`;
}
function kindAct(uid,id){
  const n=find(uid)?.n,kind=nodeKind(n);if(!n||!kindActionOn(kind,id))return;
  unitActStart(uid,id,KINDS.get(kind).actions.find(a=>a.id===id),kind);
}
function unitAct(uid,id){const a=unitActDesc(uid,id);if(a)unitActStart(uid,id,a,null)}
// kind — команда вида: заголовок называет вид, запрос идёт на адрес вида
function unitActStart(uid,id,a,kind){
  actd={uid,id,kind,desc:a,params:sfDefaults(a.params),errs:{}};
  if(Object.keys(a.params?.properties||{}).length){unitActForm();return}
  unitActConfirm();
}
function unitActFormHtml(){
  const a=actd.desc,req=new Set(a.params?.required||[]);
  return`<div class="g">${sfEntries(a.params).map(([f,p])=>sfFieldHtml("act",actd.id,f,p,actd.params[f],{ro:sfReadOnly(p,true),err:actd.errs[f],req:req.has(f),schema:a.params})).join("")}</div>
    ${actd.errs[""]?`<div class="nt bk-warn">${escHtml(actd.errs[""])}</div>`:""}${a.confirm?.text?`<p class="sub" style="margin:10px 0 0">${escHtml(textOf(a.confirm.text))}</p>`:""}`;
}
function unitActWho(){return actd.kind?kindText(actd.kind):locName(find(actd.uid)?.n||{})}
function unitActForm(){
  openBulkModal(`${escHtml(textOf(actd.desc.label)||actd.id)} — «${escHtml(unitActWho())}»`,unitActFormHtml(),
    `<button type="button" class="btn" ${onEv("click",["closeBulkModal"])}>${i18n("Отмена")}</button><button type="button" class="btn pri" id="actRun" ${onEv("click",["unitActConfirm"])}>${i18n("Выполнить")}</button>`);
}
function unitActConfirm(){
  if(!actd)return;
  const a=actd.desc,lb=textOf(a.label)||a.id;
  if(a.confirm){
    askConfirm(`${lb} — «${unitActWho()}»?`,textOf(a.confirm.text)||i18n("Выполнить команду?"),"",lb,()=>unitActRun(),a.confirm.typeCount?{typeCount:1,countLabel:"Чтобы подтвердить, ввести число объектов команды",rawTitle:true,rawMsg:true}:{rawTitle:true,rawMsg:true});
    return;
  }
  unitActRun();
}
async function unitActRun(){
  const x=actd;if(!x)return;
  const a=x.desc,lb=textOf(a.label)||a.id;
  try{
    const body={idempotencyKey:opKey()};if(a.params)body.params=cardClone(x.params);
    const r=await API.post(`/${x.kind?`kinds/${encodeURIComponent(x.kind)}`:`units/${x.uid}`}/actions/${encodeURIComponent(x.id)}`,body);
    if(document.getElementById("actRun"))closeBulkModal();
    if(r?.unit)hwApplyUnit(r.unit);
    if(r&&"result"in r){
      const rs=a.result?.properties||{},parts=Object.entries(r.result||{}).map(([k,v])=>`${propLabel(rs[k],k)}: ${typeof v==="object"?JSON.stringify(v):v}`);
      toast(`${lb}: ${parts.length?parts.join(", "):i18n("выполнено")}`);
    }else{
      toast(`${lb}: ${i18n("запущено. Ход выполнения есть в журнале операций")}`);
      // Долгая команда — операция: итог тоже уведомлением, отказ — с причиной шага (запрос 111531Z, сверх запроса)
      if(isOpReply(r))opSettle(r).then(()=>toast(`${lb}: ${i18n("выполнено")}`),e=>toast(`${lb}: ${problemText(e,find(x.uid)?.n)}`));
    }
    if(sel===x.uid&&app==="hw")gear();
  }catch(e){
    const p=e?.problem||{},list=p.errors?.length?p.errors:p.field?[p]:[];
    if(list.length&&document.getElementById("actRun")){
      x.errs={};list.forEach(q=>{x.errs[sfPointer(q.field)]=sfErrText(a.params,q)});
      document.getElementById("bmBody").innerHTML=unitActFormHtml();
    }
    toast(`${lb}: ${problemText(e)}`);
  }
}
// ── Найденные устройства: команда объекта с итогом items[] и дочерний вид (F82) ──
// Блок общий, плагина по имени он не знает: есть команда с scope ∋ unit, чей итог — объект со списком items, и у вида
// есть children. «Найти» читает список, «Добавить отмеченные» создаёт объекты вида из children сразу (POST /units), как мастер по схеме
const discSt=new Map();        // uid → {tok, run, items, have: Set ip:port уже под объектом, sel: Set, adding}
let discTok=0;
function discAction(kind){
  const k=KINDS.get(kind);
  if(!k?.children?.length)return null;
  return(k.actions||[]).find(a=>!a.ruleOnly&&a.execution!=="longRunning"&&(a.scope||["unit"]).includes("unit")&&a.result?.properties?.items?.type==="array")||null;
}
function discKid(n){return KINDS.get(nodeKind(n))?.children?.[0]||null}
function discKey(it){return`${it.ip??""}:${it.port??""}`}
// Другой объект — незаконченный поиск и список прежнего объекта сбрасываются, поздний ответ их не вернёт
function discReset(id){discSt.forEach((s,uid)=>{if(uid!==id)discSt.delete(uid)})}
function discQKey(uid){return"disc:"+uid}
function discText(it){return[it.vendor,it.model,it.firmware,it.ip,it.mac].map(x=>x==null?"":String(x))}
// Строки, которые можно добавить сейчас: найдены поиском в списке и ещё не под плагином. Отметка скрытой поиском строки не считается и не уходит на сервер
function discAddable(uid,s){return listFound({key:discQKey(uid),items:s.items,text:discText}).filter(it=>!s.have.has(discKey(it)))}
function discMarked(uid,s){return discAddable(uid,s).filter(it=>s.sel.has(discKey(it)))}
function discOff(n){return n.enabled===false||n.props?.enabled===false}
function discBusyTip(s){return s?.adding?i18n("Консоль добавляет устройства…"):s?.run?i18n("Плагин ищет устройства…"):""}
function discAddBtn(uid,s){
  const n=discMarked(uid,s).length;
  return`<button type="button" class="btn s pri" data-disc-add ${s.adding?`data-loading aria-busy="true" aria-disabled="true" data-tip="${escHtml(discBusyTip(s))}"`:n?"":`disabled data-tip="${escHtml(i18n("Сначала отметить устройства"))}"`} ${onEv("click",["discAdd",uid])}>${i18n("Добавить отмеченные")}: ${n}</button>`;
}
function discRow(uid,s,it){
  const key=discKey(it),have=s.have.has(key);
  const cb=have?"":`<input type="checkbox" data-disc-pick="${escHtml(key)}" aria-label="${escHtml(i18n("Отметить устройство"))}" ${s.sel.has(key)?"checked":""} ${onEv("change",["discPick",uid,key,onEv.checked])}>`;
  const cell=v=>`<td>${v==null||v===""?"—":escHtml(String(v))}</td>`;
  return`<tr data-disc-row="${escHtml(key)}"><td>${cb}</td>${cell(it.vendor)}<td><div class="disc-m"><span>${escHtml(it.model??"—")}</span>${have?`<span class="tag">${i18n("Уже добавлено")}</span>`:""}</div></td><td class="tnum">${escHtml(it.ip??"—")}${it.port!=null?":"+escHtml(String(it.port)):""}</td>${cell(it.mac)}</tr>`;
}
function discBody(n,a,s){
  if(!s)return`<p class="sub">${i18n("Нажать «Найти устройства». Плагин покажет устройства, которые он нашёл.")}</p>`;
  if(s.run)return`<p class="sub">${i18n("Плагин ищет устройства…")}</p>`;
  if(!s.items.length)return`<p class="sub">${i18n("Плагин не нашёл устройств.")}</p>`;
  const uid=n.id,key=discQKey(uid),add=discAddable(uid,s),m=discMarked(uid,s).length;
  const head=`<table class="disc-tbl"><colgroup><col style="width:40px"><col><col><col style="width:176px"><col style="width:152px"></colgroup><thead><tr><th><input type="checkbox" data-disc-all aria-label="${escHtml(i18n("Отметить все устройства"))}" ${add.length&&m===add.length?"checked":""} ${onEv("change",["discAll",uid,onEv.checked])}></th><th>${i18n("Производитель")}</th><th>${i18n("Модель")}</th><th>${i18n("IP-адрес")}</th><th>MAC</th></tr></thead><tbody>`;
  const q=(listQ[key]||"").trim();
  return listBodyHtml({key,title:"",items:s.items,ph:"Поиск по списку",how:"disc",text:discText,
    row:it=>discRow(uid,s,it),wrap:rows=>head+rows+"</tbody></table>",empty:"Плагин не нашёл устройств.",
    mid:found=>q?`<p class="sub disc-cnt">${i18n("Показано {n} из {m}").replace("{n}",found.length).replace("{m}",s.items.length)}</p>`:"",
    extra:`<div class="disc-add" data-disc-foot>${discAddBtn(uid,s)}</div>`});
}
function discFindBtn(n,a,s){
  const busy=s?.run||s?.adding,off=discOff(n);
  return`<button type="button" class="btn s" data-disc-find ${busy?`data-loading aria-busy="true" aria-disabled="true" data-tip="${escHtml(discBusyTip(s))}"`:off?`disabled data-tip="${escHtml(i18n("Сначала включить объект"))}"`:n.derived?"disabled":""} ${onEv("click",["discFind",n.id])}>${escHtml(textOf(a.label)||a.id)}</button>`;
}
function discoverHtml(n){
  const a=discAction(nodeKind(n));
  if(!a||!can("runUnitAction"))return"";
  const s=discSt.get(n.id);
  return`<div class="card" data-disc-card><div class="ch">${i18n("Найденные устройства")}${discFindBtn(n,a,s)}</div><div class="cb">${discBody(n,a,s)}</div></div>`;
}
async function discFind(uid){
  const n=find(uid)?.n,a=n&&discAction(nodeKind(n)),s0=discSt.get(uid);
  if(!a||s0?.run||s0?.adding||discOff(n))return;
  const tok=++discTok,kid=discKid(n);
  discReset(uid);
  discSt.set(uid,{tok,run:true,items:[],have:new Set(),sel:new Set(),adding:false});
  delete listQ[discQKey(uid)];resetPage(discQKey(uid));
  gear();
  const stale=()=>discSt.get(uid)?.tok!==tok||sel!==uid;
  try{
    const body={idempotencyKey:opKey()};if(a.params)body.params=sfDefaults(a.params);
    const r=await API.post(`/units/${encodeURIComponent(uid)}/actions/${encodeURIComponent(a.id)}`,body);
    const have=await unitsAll({parentId:uid,kind:kid});
    if(stale()){if(discSt.get(uid)?.tok===tok)discSt.delete(uid);return}
    const s=discSt.get(uid);
    s.items=(r?.result?.items||[]).filter(x=>x&&typeof x==="object");
    have.forEach(u=>s.have.add(discKey(u.properties||u.props||{})));
    s.run=false;gear();discSync(uid);
  }catch(e){
    // Состояние снимает только свой запрос; ответ после смены объекта молчит
    if(discSt.get(uid)?.tok!==tok)return;
    discSt.delete(uid);
    if(sel===uid){toast(`${textOf(a.label)||a.id}: ${problemText(e,n)}`);gear()}
  }
}
// Отметка меняет кнопки и общий флажок на месте: список не перерисовывается, прокрутка и фокус остаются
function discSync(uid){
  const s=discSt.get(uid),card=document.querySelector("[data-disc-card]"),n=find(uid)?.n,a=n&&discAction(nodeKind(n));
  if(!s||!card||!a)return;
  card.querySelector("[data-disc-foot]")&&(card.querySelector("[data-disc-foot]").innerHTML=discAddBtn(uid,s));
  const fb=card.querySelector("[data-disc-find]");
  if(fb)fb.outerHTML=discFindBtn(n,a,s);
  const all=card.querySelector("[data-disc-all]");
  if(all){const add=discAddable(uid,s),m=discMarked(uid,s).length;all.checked=add.length>0&&m===add.length;all.indeterminate=m>0&&m<add.length}
}
function discPick(uid,key,on){
  const s=discSt.get(uid);if(!s)return;
  if(on)s.sel.add(key);else s.sel.delete(key);
  discSync(uid);
}
// Общий флажок — все строки, найденные поиском (на всех страницах), которые ещё можно добавить
function discAll(uid,on){
  const s=discSt.get(uid);if(!s)return;
  discAddable(uid,s).forEach(it=>{if(on)s.sel.add(discKey(it));else s.sel.delete(discKey(it))});
  document.querySelectorAll("[data-disc-card] [data-disc-pick]").forEach(b=>{b.checked=s.sel.has(b.dataset.discPick)});
  discSync(uid);
}
async function discAdd(uid){
  const s=discSt.get(uid),n=find(uid)?.n,kid=n&&discKid(n);
  if(!s||!kid||s.adding)return;
  const sc=KINDS.get(kid)?.schema?.properties||{};
  const rows=discMarked(uid,s);
  if(!rows.length)return;
  s.adding=true;discSync(uid);
  const items=rows.map(it=>{
    const p={};Object.entries(it).forEach(([f,v])=>{if(f in sc&&v!=null&&v!=="")p[f]=v});
    return{kind:kid,parentId:uid,domainId:nodeDomainId(n),properties:p};
  });
  try{
    const r=await API.post("/units",{idempotencyKey:opKey(),items});
    const units=r.done.flatMap(d=>d.units||[]);
    await hwEnsure([uid]);
    hwAddUnits(units);
    if(discSt.get(uid)===s){
      s.adding=false;
      r.done.forEach((d,i)=>{const it=rows[d.index??i];if(it){s.have.add(discKey(it));s.sel.delete(discKey(it))}});
      if(sel===uid){gear();discSync(uid)}
    }
    const bad=r.failed||[];
    if(bad.length){
      // «Добавлено X · не добавлено Y» и у каждой отказанной строки — модель, IP и причина сервера
      const why=bad.slice(0,3).map(f=>{const it=rows[f.index]||{};return`${[it.model,it.ip].filter(Boolean).join(" ")}: ${f.errors?.length?sfErrText(KINDS.get(kid)?.schema,f.errors[0]):problemText(f,n)}`}).join("; ");
      toast(`${i18n("Добавлено устройств")}: ${units.length} · ${i18n("Не добавлено")}: ${bad.length} (${why}${bad.length>3?"…":""})`);
    }else if(units.length)toast(`${i18n("Добавлено устройств")}: ${units.length}`);
    if(units.length)discLanding(units.map(u=>u.uid),uid);
  }catch(e){
    if(discSt.get(uid)===s){s.adding=false;if(sel===uid){gear();discSync(uid)}}
    toast(problemText(e,n));
  }
}
// Новые строки дерева открыты и мигают (docs/design-rules.md, «Моргание после переноса»); выбор остаётся на объекте плагина
function discLanding(ids,parent){
  path(parent).forEach(x=>open.add(x.id));
  treeMatchCache.clear();searchMatchCache.clear();renderTreeSoon();
  const sels=ids.map(id=>`#tree .n[data-pick="${id}"]`).slice(0,50),found=()=>sels.map(q=>document.querySelector(q)).filter(Boolean),t0=performance.now();
  const wait=()=>{
    renderTreeFlush();
    if(found().length<sels.length&&performance.now()-t0<MOVE_LAND_MS){setTimeout(wait,100);return}
    const els=found();if(!els.length)return;
    els[0].scrollIntoView({block:"nearest"});
    accFlash(found,true);flashKeepFor(sels);
  };
  setTimeout(wait,40);
}
// ── Базовая форма у ручного экрана: все свойства вида по схеме (из прототипа 77) ──
// У объекта две формы. Своя — ручной экран под вид (камера, сервер, касса…). Базовая — форма по схеме вида: все свойства,
// с проверкой сервера (POST /units/validate), как у незнакомого вида. Базовая форма нужна редко (интеграторам, видам
// плагинов), поэтому её открывает пункт «Все параметры» в меню «Ещё», а не кнопка на экране. Выбор консоль помнит у вида
// и после перезагрузки (localStorage, как режим показа unit.mode.* в Axxon One, пробел F128), ссылка — #node=<id>&form=all.
// Профили (GET /kinds → profiles[]) перечисляют свойства с известным смыслом — их показывает своя форма. Что в схеме вида
// сверх объединения Profile.properties всех его implements, базовая форма отмечает «сверх профиля»
const KIND_PROFILES=new Map();
// Свойства объектов, как их отдал сервер (полный Unit): значения базовой формы
const unitProps=new Map();
// Имена свойств профиля: GET /kinds отдаёт список имён, файл профиля — объект (часть 02)
function profileProps(p){const x=p?.properties;return Array.isArray(x)?x.slice():x&&typeof x==="object"?Object.keys(x):[]}
// Версия профиля (запрос 154325Z, п. 5; api/profiles/README.md, «Версии»). Консоль знает профили той версии, под которую
// написаны её ручные экраны: раздел profiles набора demo в api/fixture.js (его собирает tools/build_api.py из
// api/profiles/*.json). Сервер присылает свою младшую версию в GET /kinds → profiles[].version и поля этой версии.
// Поля своего экрана — пересечение двух списков. Поле версии сервера, которого консоль не знает (сервер новее), экран не
// берёт: его показывает «Все параметры» с меткой «новое в версии профиля» (правило 1). Поле, которого нет в версии
// сервера (сервер старше), экран тоже не берёт в свои поля и прячет на самом экране — правило 2, ниже (из прототипа 83). Профиль, которого консоль не знает, — как раньше: поля сервера
let profKnownMap=null;
function profileKnown(id){
  if(!profKnownMap){profKnownMap=new Map();(window.CONSOLEM_FIXTURES?.demo?.profiles||[]).forEach(p=>{if(p?.id)profKnownMap.set(p.id,p)})}
  return profKnownMap.get(id)||null;
}
// Младшая версия «M.m»; без version — M.0, где M — старшая версия из id; версия не по формату — null
function profileVer(p){
  const v=p?.version;
  if(v!==undefined&&v!==null)return typeof v==="string"&&/^\d+\.\d+$/.test(v)?v:null;
  const m=/\/(\d+)$/.exec(p?.id||"");return(m?m[1]:"1")+".0";
}
function profileVerCmp(a,b){const[x1,y1]=a.split(".").map(Number),[x2,y2]=b.split(".").map(Number);return x1-x2||y1-y2}
// Сервер новее консоли: его младшая версия выше знакомой. Версия не по формату — не новее
function profileServerNewer(id){
  const vs=profileVer(KIND_PROFILES.get(id)),vk=profileVer(profileKnown(id));
  return!!vs&&!!vk&&profileVerCmp(vs,vk)>0;
}
function profileScreenProps(id){
  const sp=profileProps(KIND_PROFILES.get(id)),kn=profileKnown(id);
  if(!kn)return sp;
  const k=new Set(profileProps(kn));return sp.filter(f=>k.has(f));
}
// Сервер старше консоли: его младшая версия ниже знакомой. Версия не по формату — не старше
function profileServerOlder(id){
  const vs=profileVer(KIND_PROFILES.get(id)),vk=profileVer(profileKnown(id));
  return!!vs&&!!vk&&profileVerCmp(vs,vk)<0;
}
// Поля знакомой версии (свойства и состояние), которых нет в списке сервера (правило 2): их ручной экран не показывает.
// GET /kinds → profiles[].properties и status — поля профиля, которые есть у системы, и список может быть короче файла
// профиля той же версии (запрос 193101Z, п. 1). Поэтому версия не важна: и сервер той же версии с неполным списком
// (наборы large, xl, one-domain: vms.detector/1 1.1 с 11 полями из 42) прячет недостающие поля
// Поля состояния профиля (status): GET /kinds отдаёт список имён, файл профиля — объект
function profileStatusProps(p){const x=p?.status;return Array.isArray(x)?x.slice():x&&typeof x==="object"?Object.keys(x):[]}
function profileMissing(id){
  const srv=KIND_PROFILES.get(id),kn=profileKnown(id);if(!srv||!kn)return[];
  const all=p=>[...profileProps(p),...profileStatusProps(p)],s=new Set(all(srv));
  return all(kn).filter(f=>!s.has(f));
}
// ── Правило 2: ручной экран прячет поля, которых нет в версии сервера (из прототипа 83) ──
// С ответа на запрос 193101Z (п. 1) — и поля, которых нет в списке сервера при той же версии профиля
// Ручные экраны рисуют поля своим кодом, общего места нет. Поэтому место, где экран рисует поле профиля, помечено одним из
// двух способов:
// - pfa(n, поле) → data-prof-field="<вид> <поле>" на строке, ячейке или элементе поля целиком (подпись и значение вместе).
//   Один общий проход (profHidePass) ставит hidden меткам из набора profHideSet; его вызывает MutationObserver на
//   документе — карточки, вкладки, окна и диалоги без правки каждого экрана. Поле правки остаётся в DOM: код, который
//   читает поле по id, не ломается;
// - nodeFieldOff(n, поле) — в коде, который собирает поле в общий текст с другими (бейдж «Включён · есть сигнал»,
//   строка «кодек · разрешение · к/с»): такое поле код пропускает.
// Поле прячется у вида, если его нет в списке сервера хоть у одного профиля вида (profileMissing) и не приносит другой
// профиль вида (fps у камеры есть в vms.camera/1 и vms.stream/1). Сервер с полным списком — набор пуст, проход ничего не делает
let profHideSet=new Set(),profHideKey="";
function kindFieldOffCalc(kind,f){
  let off=false;
  for(const id of KINDS.get(kind)?.implements||[]){
    if(profileMissing(id).includes(f))off=true;
    else if(KIND_PROFILES.has(id)&&[...profileProps(KIND_PROFILES.get(id)),...profileStatusProps(KIND_PROFILES.get(id))].includes(f))return false;
  }
  return off;
}
function profHideCompute(){
  const out=new Set(),miss=new Map();
  KIND_PROFILES.forEach((p,id)=>{const m=profileMissing(id);if(m.length)miss.set(id,m)});
  if(miss.size)KINDS.forEach((k,kind)=>(k.implements||[]).forEach(id=>(miss.get(id)||[]).forEach(f=>{if(kindFieldOffCalc(kind,f))out.add(kind+" "+f)})));
  profHideSet=out;profHideKey=[...out].sort().join("|");
  return out;
}
function kindFieldOff(kind,f){return profHideSet.size>0&&profHideSet.has(kind+" "+f)}
function nodeFieldOff(n,f){return!!n&&!isSchemaNode(n)&&(profHideSet.size>0&&kindFieldOff(nodeKind(n),f)||unitFieldAbsentOff(nodeKind(n),n.id,f))}
// ── Поле без значения: у сервера нет такой возможности (ответ w2c на запрос 154325Z, п. 3.1) ──
// Файл профиля помечает поле ключом absent: "unsupported" — «нет значения — у сервера нет такой возможности».
// tools/build_api.py кладёт метки профилей в window.CONSOLEM_PROFILE_ABSENT ({профиль: [поля]}). Ручной экран прячет
// такое поле у объекта, если сервер отдал объект целиком, поля нет ни в properties, ни в status.observed и править его
// сейчас нельзя (Unit.writable; без него — схема вида без readOnly и x-immutable). Пустое поле, которое можно править
// (маска приватности, которой ещё нет), экран показывает, как раньше. Метка pfa(n, поле) с узлом несёт uid объекта
// (data-prof-node): общий проход profHidePass проверяет его тем же правилом
const PROFILE_ABSENT=window.CONSOLEM_PROFILE_ABSENT||{};
const PROFILE_ABSENT_ANY=Object.keys(PROFILE_ABSENT).length>0;
// Полный объект: состояние и что правится — для правила выше (заполняет unitRec)
const unitAbsentMeta=new Map();
// Поле вида помечено absent: его помечают все профили вида, где оно есть (сервер объявил профиль в GET /kinds)
function kindFieldAbsent(kind,f){
  let any=false;
  for(const id of KINDS.get(kind)?.implements||[]){
    const srv=KIND_PROFILES.get(id);if(!srv)continue;
    if(![...profileProps(srv),...profileStatusProps(srv)].includes(f))continue;
    // Сервер старше консоли метку не обещал (у vms.edge/1 1.1 нет значения mediaOk — ещё true): поле не прячем
    if(!(PROFILE_ABSENT[id]||[]).includes(f)||profileServerOlder(id))return false;
    any=true;
  }
  return any;
}
function unitFieldAbsentOff(kind,id,f){
  if(!PROFILE_ABSENT_ANY||!id||!kind)return false;
  const p=unitProps.get(id),m=unitAbsentMeta.get(id);
  if(!p||!m||f in p||f in m.obs||!kindFieldAbsent(kind,f))return false;
  if(m.writable)return!m.writable.includes(f);
  const sc=KINDS.get(kind)?.schema?.properties?.[f];
  return!sc||!!sc.readOnly||!!sc["x-immutable"];
}
// Метка места поля: вид — по узлу (у вида плагина с ручным экраном — его вид, nodeKind) или строка вида
function pfa(n,field){const k=typeof n==="string"?n:n?nodeKind(n):"";return k?` data-prof-field="${escHtml(k)} ${escHtml(field)}"${n&&typeof n==="object"&&n.id&&PROFILE_ABSENT_ANY?` data-prof-node="${escHtml(n.id)}"`:""}`:""}
// Метка на первом теге готовой разметки: pfw(n,"short",fldRo("Короткое имя",n.short))
function pfw(n,field,html){return String(html||"").replace(/^(\s*<[A-Za-z][\w-]*)/,"$1"+pfa(n,field))}
function profHideApply(el){
  const a=el.getAttribute("data-prof-field"),nd=el.getAttribute("data-prof-node"),sp=a?a.indexOf(" "):-1;
  const on=profHideSet.has(a)||!!nd&&sp>0&&unitFieldAbsentOff(a.slice(0,sp),nd,a.slice(sp+1));
  if(on!==el.hasAttribute("hidden"))el.toggleAttribute("hidden",on);
}
function profHidePass(root){
  const r=root||document.body;if(!r||r.nodeType!==1)return;
  if(r.hasAttribute("data-prof-field"))profHideApply(r);
  r.querySelectorAll("[data-prof-field]").forEach(profHideApply);
}
// После GET /kinds набор мог измениться: пройти весь документ (и снять hidden, если сервер теперь не старше)
function profHideRefresh(){
  const was=profHideKey;profHideCompute();
  if(was!==profHideKey&&document.body)profHidePass(document.body);
}
if(window.MutationObserver)new MutationObserver(ms=>{
  if(!profHideSet.size&&!PROFILE_ABSENT_ANY)return;
  for(const m of ms)for(const n of m.addedNodes)if(n.nodeType===1)profHidePass(n);
}).observe(document.documentElement,{childList:true,subtree:true});
// Поля версии сервера, которых консоль не знает, когда сервер новее: {поле: версия сервера}. Сервер той же или старшей
// версии с лишним полем (поле снято в знакомой версии, как login у vms.acs/1 1.1) — не «новое»: «сверх профиля», как раньше
function profileNewerProps(id){
  const srv=KIND_PROFILES.get(id),kn=profileKnown(id);if(!srv||!kn||!profileServerNewer(id))return{};
  const k=new Set(profileProps(kn)),v=profileVer(srv),out={};
  profileProps(srv).forEach(f=>{if(!k.has(f))out[f]=v});
  return out;
}
// Поля своего экрана: объединение свойств знакомых профилей вида, без профилей, которые выбрали бы другой экран
// (у вида с vms.camera/1 и vms.pos/1 поля кассы — не поля экрана камеры). Массив у ключа — «экран вида входит в массив»
function handScreenFields(kind){
  const hs=handScreenOf(kind),im=KINDS.get(kind)?.implements||[];
  if(!hs)return[];
  const out=[];
  im.forEach(id=>{
    if(!PROFILES_KNOWN.has(id)||!KIND_PROFILES.has(id))return;
    const t=SCREEN_OF_PROFILE[id];
    if(t!==undefined&&(Array.isArray(t)?!t.includes(hs):t!==hs))return;
    profileScreenProps(id).forEach(f=>{if(!out.includes(f))out.push(f)});
  });
  return out;
}
// Покрытие схемы вида полями own: всего, показаны, не показаны, лишние (нет в схеме); порядок — как в схеме
function screenCoverage(kind,own){
  const names=sfEntries(KINDS.get(kind)?.schema).map(([f])=>f),has=new Set(own||[]),sc=new Set(names);
  return{total:names.length,shown:names.filter(f=>has.has(f)),missing:names.filter(f=>!has.has(f)),unknown:[...has].filter(f=>!sc.has(f))};
}
function kindExtraProps(kind){
  const known=(KINDS.get(kind)?.implements||[]).some(id=>PROFILES_KNOWN.has(id)&&KIND_PROFILES.has(id));
  return known?screenCoverage(kind,handScreenFields(kind)).missing:[];
}
function nodeExtraProps(n){return n&&!isSchemaNode(n)?kindExtraProps(nodeKind(n)):[]}
// Поля вида новее консоли (правило 1): {поле: версия сервера} по знакомым профилям своего экрана, как в handScreenFields
function kindNewerProps(kind){
  const hs=handScreenOf(kind),out={};
  if(!hs)return out;
  (KINDS.get(kind)?.implements||[]).forEach(id=>{
    if(!PROFILES_KNOWN.has(id)||!KIND_PROFILES.has(id))return;
    const t=SCREEN_OF_PROFILE[id];
    if(t!==undefined&&(Array.isArray(t)?!t.includes(hs):t!==hs))return;
    Object.entries(profileNewerProps(id)).forEach(([f,v])=>{if(!(f in out))out[f]=v});
  });
  // Поле, которое приносит другой знакомый профиль экрана (fps у vms.camera/1 и vms.stream/1), экран показывает: не «новое»
  handScreenFields(kind).forEach(f=>{delete out[f]});
  return out;
}
function nodeNewerProps(n){return n&&!isSchemaNode(n)?kindNewerProps(nodeKind(n)):{}}
// Базовая форма есть у объекта с ручным экраном, у вида которого есть схема со свойствами
// ── Таблица свойств детектора (пробел F125) ──
// Вид det со schemaPerUnit (контракт 0.43.0): «Все параметры» детектора — схема объекта. Сервер решает её по семейству
// (detectorKind, analyticsKind): чужие поля x-hidden, группы x-ui-group и x-ui-order, подсказка description, поле, которое
// надо задать вручную, — x-ui-manual. Пока ответа нет или версия объекта сменилась — та же схема, решённая здесь
// (drvSolve, как решает сервер). Вид без schemaPerUnit — схема вида, как раньше
function detUnitSchema(n){
  if(!n||nodeKind(n)!=="det"||isSchemaNode(n)||n._row)return null;
  const k=KINDS.get("det");if(!k?.schemaPerUnit||!k.schema)return null;
  const c=detSchemaGot.get(n.id);
  const s=c&&c.ver===hwVer.get(n.id)&&c.s?c.s:drvSolve(k.schema,unitProps.get(n.id)||{});
  // Детектор вне перечня (other без известного analyticsKind): схема ничего не прячет — форма вида, как раньше
  return Object.values(s?.properties||{}).some(p=>p&&p["x-hidden"])?s:null;
}
// Вид детектора в форме только для просмотра: схема строится по виду, его меняют в настройке
const DET_SHEET_RO=new Set(["detectorKind","analyticsKind"]);
// Схема «Все параметры»: у детектора — схема объекта, у других — схема вида
function baseSchemaOf(n){return detUnitSchema(n)||KINDS.get(nodeKind(n))?.schema}
// Значения нет: поле с x-ui-manual получает отметку «Не задано»
const sfEmpty=v=>v==null||v===""||Array.isArray(v)&&!v.length||typeof v==="object"&&!Array.isArray(v)&&!Object.keys(v).length;
// Строка над формой: вид детектора, сколько полей у него из всех полей вида и какие поля ждут ручной настройки
function detSheetLeadHtml(n,schema,vals){
  const kt=DW_KINDS.find(x=>x[0]===dwKindOf(n))?.[1]||detKindText(n,find(n.id)?.p),all=Object.keys(KINDS.get("det")?.schema?.properties||{}).length;
  const vis=sfEntries(schema).filter(([,p])=>!p["x-transient"]),miss=vis.filter(([f,p])=>p["x-ui-manual"]&&sfEmpty(vals[f]));
  const m=miss.length?`<span class="sf-manual-n">${lu("triangle-alert",13)} ${i18n("Не заданы")}: ${miss.map(([f,p])=>"«"+escHtml(propLabel(p,f))+"»").join(", ")}</span>`:"";
  return`<p class="sub det-sheet-lead" data-det-sheet>${i18n("Свойства детектора")} «${escHtml(i18n(kt))}»: ${vis.length} ${i18n("из")} ${all}. ${i18n("Сервер называет поля, группы и подсказки для этого вида детектора.")}${m}</p>`;
}
function hasBaseForm(n){
  if(!n||isSchemaNode(n)||n._row)return false;
  const ps=KINDS.get(nodeKind(n))?.schema?.properties;
  return!!ps&&Object.keys(ps).length>0;
}
// «Все параметры» есть у ручного экрана с базовой формой и у объекта по схеме со своей страницей: там это форма по схеме
// на том же черновике n.props, что у страницы
function hasAllForm(n){return hasBaseForm(n)||(!!n&&isSchemaNode(n)&&suiOn(n))}
// Режим показа у вида: true — «Все параметры». Хранится только выбор «Все параметры»; нет доступа к хранилищу — до перезагрузки
const FORM_ALL_KEY="cfg.formAll";
const formAllByKind=new Map((()=>{try{return Object.entries(JSON.parse(localStorage.getItem(FORM_ALL_KEY)||"{}")).filter(([k,v])=>k&&v===true)}catch(e){return[]}})());
function formAllSave(){try{const o={};formAllByKind.forEach((v,k)=>{if(k&&v===true)o[k]=true});localStorage.setItem(FORM_ALL_KEY,JSON.stringify(o))}catch(e){}}
function cardFormAll(n){return hasAllForm(n)&&formAllByKind.get(tabMemKey(n))===true}
// Строка перечня без полной записи: вид известен, форма откроется после чтения записи
function kindHasBase(n){const ps=KINDS.get(nodeKind(n))?.schema?.properties;return!!n&&!isSchemaNode(n)&&!!ps&&Object.keys(ps).length>0}
function formAllSet(v){
  const n=find(sel)?.n;if(!n)return;
  if(n._row&&kindHasBase(n)){formAllByKind.set(tabMemKey(n),!!v);formAllSave();gear();return}
  if(!hasAllForm(n))return;
  if(!v&&baseChanged(n).length){toast(FORM_BACK_WHY);return}
  formAllByKind.set(tabMemKey(n),!!v);formAllSave();
  tabSet(tabKeep(n));gear();
}
// Пункт меню «Ещё» (и меню строки дерева): «Все параметры» открывает базовую форму, «Вернуться к настройке» — свою.
// Пока в базовой форме есть неприменённые изменения, вернуться нельзя: пункт называет причину
const FORM_BACK_WHY="Сначала применить или сбросить изменения";
function formAllCtxItem(n,act){
  if(!(n._row?kindHasBase(n):hasAllForm(n)))return"";
  if(!cardFormAll(n)||sel!==n.id)return tctxItem(i18n("Все параметры"),act("formAllSet",true),`<span class="tctx-ic">${lu("list",14)}</span>`);
  const why=baseChanged(n).length?FORM_BACK_WHY:"";
  return tctxItem(tctxWhy(i18n("Вернуться к настройке"),why),act("formAllSet",false),`<span class="tctx-ic">${lu("arrow-left",14)}</span>`,!!why);
}
// Значения сервера: все свойства схемы вида
function xpropsServer(n){
  const all=unitProps.get(n.id)||{},out={},ps=KINDS.get(nodeKind(n))?.schema?.properties||{};
  Object.keys(ps).forEach(f=>{if(f in all)out[f]=cardClone({v:all[f]}).v});
  return out;
}
// Черновик базовой формы — n.xprops: только изменённые свойства (null — свойство сняли). Снимок «до»
// снимается вместе с узлом, поэтому «Сбросить» возвращает пустой черновик. Новый черновик карточки начинается с пустого.
// Отложенный черновик вкладки (TAB_DRAFT) — не новый: карточка открывается раньше, чем он вернётся в cardDraft (cardEnsureBase)
function xpropsEnsure(n){
  if(!hasBaseForm(n))return;
  if(!n.xprops||(cardDraft?.id!==n.id&&!TAB_DRAFT.has(n.id)))n.xprops={};
}
// Поле пишет в черновик, а читает черновик поверх значений сервера
function xpropsVals(n){
  const d=n.xprops||(n.xprops={}),srv=xpropsServer(n);
  return new Proxy(d,{
    get:(t,f)=>typeof f==="string"&&Object.prototype.hasOwnProperty.call(t,f)?t[f]:srv[f],
    set:(t,f,v)=>{t[f]=v;return true},
    // Значение на сервере есть — null его снимает; нет (секрет, пустое поле) — ключ уходит из черновика
    deleteProperty:(t,f)=>{if(srv[f]===undefined)delete t[f];else t[f]=null;return true}
  });
}
// Свойства, которые изменили в базовой форме. Своя форма может показывать то же свойство (у кассы — и свойства сверх
// профиля), поэтому неприменённые изменения живут в одной форме: другая форма их ждёт
// Параметры драйвера (вид со schemaPerUnit) обе формы показывают с одного черновика n.xprops: их правка возврат не держит
function baseChanged(n){
  if(!n?.xprops)return[];
  const srv=xpropsServer(n),drv=drvOn(n)?drvEveryProps(n):null;
  return Object.keys(n.xprops).filter(f=>!drv?.has(f)&&JSON.stringify(n.xprops[f])!==JSON.stringify(srv[f]));
}
// Изменения своей формы (кроме имени и папок: имя базовая форма только показывает, папки — не свойство схемы)
function ownDraftRows(n){
  if(!cardDraft||cardDraft.id!==n.id)return[];
  return cardDiff().filter(r=>r.key!=="xprops"&&r.key!=="name"&&r.prop!=="name"&&!r.folders);
}
// Имя пишут экраны по-разному (поле карточки, правка домена), поэтому его меняют только в настройке
function baseNameHtml(n){
  const v=editVal(n.id,"name",cardFldVal("Имя",n.name));
  return`<div><label>${i18n("Имя")}</label><input type="text" value="${escHtml(v??"")}" readonly disabled data-base-name><small class="sub">${i18n("Имя меняют в настройке")}</small></div>`;
}
function baseTabs(n){
  const labels=[];
  sfEntries(baseSchemaOf(n)).forEach(([,p])=>{if(p["x-transient"])return;const l=sfTab(p);if(!labels.includes(l))labels.push(l)});
  if(!labels.length)labels.push(i18n(SF_MAIN));
  return labels.map((l,i)=>[i?"sf"+i:"gen",l]);
}
// Строка над «Все параметры»: что это за форма и «Вернуться к настройке». Пока в базовой форме ручного экрана есть
// неприменённые изменения, вернуться нельзя (у объекта по схеме черновик общий со страницей, запрета нет)
function baseHeadHtml(n,first,extra,newer){
  const back=baseChanged(n).length;
  return`<div class="nt base-head" data-base-head><span>${i18n("Все параметры вида")} «${escHtml(kindText(nodeKind(n)))}». ${i18n("Режим для опытных.")}${first?` ${i18n(detUnitSchema(n)?"Здесь свойства этого детектора по его схеме. Сервер проверяет правку до плана.":"Здесь все свойства вида по его схеме. Сервер проверяет правку до плана.")}${extra?` ${i18n("Метка «сверх профиля» стоит у свойств, которых нет в профиле вида.")}`:""}${newer?` ${i18n("Метка «новое в версии профиля» стоит у свойств, которые сервер добавил в профиль после версии, которую знает консоль. Настройка эти свойства не показывает.")}`:""}`:""}</span>`+
    (cardMissing(n)?"</div>":`<button type="button" class="btn s" data-form-back${back?` disabled data-tip="${escHtml(i18n(FORM_BACK_WHY))}"`:""} ${onEv("click",["formAllSet",false])}>${lu("arrow-left",14)}${i18n("Вернуться к настройке")}</button></div>`);
}
function baseFormHtml(n,tabId){
  // Объект по схеме со своей страницей: форма по схеме на n.props — черновик тот же, что у страницы
  if(isSchemaNode(n)){const tabs=schemaTabs(n);return baseHeadHtml(n,(tabs.find(([id])=>id===tabId)||tabs[0])[0]===tabs[0][0],false)+schemaFormHtml(n,tabId)}
  const kind=nodeKind(n),k=KINDS.get(kind),schema=baseSchemaOf(n),sheet=!!detUnitSchema(n);
  const tabs=baseTabs(n),cur=(tabs.find(([id])=>id===tabId)||tabs[0])[1],first=cur===tabs[0][1];
  const newer=nodeNewerProps(n),extra=new Set(nodeExtraProps(n).filter(f=>!newer[f])),own=ownDraftRows(n).length,groups=new Map();
  sfEntries(schema).forEach(([f,p])=>{
    // Разовое при создании (x-transient) после создания не хранится и не правится
    if(p["x-transient"]||sfTab(p)!==cur)return;
    const g=sfGroup(p);(groups.get(g)||groups.set(g,[]).get(g)).push([f,p]);
  });
  const err=schemaErrs.get(n.id)||{},req=new Set(schema?.required||[]),vals=xpropsVals(n);
  const nameH=first?baseNameHtml(n):"";
  let out=baseHeadHtml(n,first,extra.size>0,Object.keys(newer).some(f=>schema?.properties?.[f]&&!schema.properties[f]["x-transient"]));
  if(sheet&&first)out+=detSheetLeadHtml(n,schema,vals);
  if(own)out+=`<div class="nt bk-warn" data-base-lock>${lu("lock",13)} ${i18n("В настройке есть неприменённые изменения. Здесь свойства только для просмотра. Чтобы править их здесь, применить или сбросить изменения.")}</div>`;
  let lead=nameH;
  if(!groups.size)groups.set(i18n(SF_GROUP),[]);
  groups.forEach((fs,g)=>{
    const body=fs.map(([f,p])=>sfSubForm(p)?sfEntries(p).map(([k,sp])=>sfFieldHtml("xcard",n.id,`${f}.${k}`,sp,sfSubGet(vals,`${f}.${k}`,sp),{ro:!!n.derived||!!own||!can("patchUnit")||!!p.readOnly||!!p["x-future"]||sheet&&DET_SHEET_RO.has(f)||sfReadOnly(sp),err:err[`${f}.${k}`],schema:p,desc:sheet})).join(""):sfFieldHtml("xcard",n.id,f,p,vals[f],{ro:!!n.derived||sfReadOnly(p)||!!own||!can("patchUnit")||sheet&&DET_SHEET_RO.has(f),kindNote:sheet&&DET_SHEET_RO.has(f),err:err[f],req:req.has(f),schema,only:extra.has(f),newer:newer[f],desc:sheet,manual:sheet&&!!p["x-ui-manual"]&&sfEmpty(vals[f])})).join("");
    out+=`<div class="card" data-schema-card><div class="ch">${escHtml(g)}</div><div class="cb"><div class="g">${lead}${body||(lead?"":`<span class="sub">${i18n("Полей нет")}</span>`)}</div></div></div>`;
    lead="";
  });
  return out;
}
// План: строка на изменённое свойство; «было» — значение сервера
// Параметр драйвера (вид со schemaPerUnit) — подпись по схеме объекта и с блоком: у разных блоков есть поля «Включить»
function schemaDiffX(live,snap,owner,out){
  const a=live.xprops||{},srv=xpropsServer(live),ps=KINDS.get(nodeKind(live))?.schema?.properties||{},dp=drvOn(live)?drvEveryProps(live):null;
  // streamsMode "console" — первой строкой, "device" — последней: правка полей x-dev идёт, пока режим "console",
  // иначе сервер отклонит её (поле только для чтения)
  const ord=f=>f!=="streamsMode"?0:a[f]==="console"?-1:1;
  Object.keys(a).sort((x,y)=>ord(x)-ord(y)).forEach(f=>{
    if(JSON.stringify(a[f])===JSON.stringify(srv[f]))return;
    const d=dp?.get(f),p=d||ps[f]||{},from=srv[f]===undefined?undefined:cardClone({v:srv[f]}).v,to=a[f]===undefined?undefined:cardClone({v:a[f]}).v;
    // Свойство, которое карточка профиля показывает словами (поворотное устройство, туры, слежение, надписи, круг объектива)
    {const t=cardText(live,f,from,to,p);if(t){out.push({node:live,key:"xprops",schemaProp:f,from,to,label:(live!==owner?`«${locName(live)}»: `:"")+t.label,fromT:t.fromT,toT:t.toT});return}}
    // Режим настроек устройства — словами переключателя; нет поля — "device"
    if(f==="streamsMode"){const t=v=>i18n(v==="console"?"включено":"выключено");
      out.push({node:live,key:"xprops",schemaProp:f,from,to,label:(live!==owner?`«${locName(live)}»: `:"")+i18n("Отправлять настройки устройству"),fromT:t(from),toT:t(to)});return}
    // Аудиофайлы динамика (A14) — одна строка: сколько было и что добавили, убрали, как поменяли порядок
    if(f==="audioFiles"){
      out.push({node:live,key:"xprops",schemaProp:f,from,to,label:(live!==owner?`«${locName(live)}»: `:"")+propLabel(p,f),fromT:spkFilesCount(from),toT:spkFilesDiffText(from,to)});return}
    // Допуски каналов платы (A16) — по каналам словами, а не списком JSON
    if(f==="channelRanges"){
      out.push({node:live,key:"xprops",schemaProp:f,from,to,label:(live!==owner?`«${locName(live)}»: `:"")+i18n("Допуски каналов"),fromT:ipsRgText(from),toT:ipsRgText(to)});return}
    // Кнопки пульта (профиль vms.input/1) — строка на действие, не JSON
    if(f==="bindings"&&handOf(live,"kbd")){kbPlanRows(live,srv[f],a[f],out);return}
    // Режим и громкость динамика (A14): поля нет на сервере — «было» словами значения, которое показывало поле
    if(handOf(live,"spk")&&(f==="playbackMode"||f==="volume")&&from===undefined){
      out.push({node:live,key:"xprops",schemaProp:f,from,to,label:(live!==owner?`«${locName(live)}»: `:"")+propLabel(p,f),fromT:sfText(p,spkSrvVal(live,f)),toT:sfText(p,to)});return}
    out.push({node:live,key:"xprops",schemaProp:f,from,to,label:(live!==owner?`«${locName(live)}»: `:"")+(d?`${i18n(drvGroupOf(d))}: `:"")+propLabel(p,f),
      fromT:d?drvValText(p,from??p.default):sfText(p,from),toT:d?drvValText(p,to??p.default):sfText(p,to)});
  });
}
// Корень: объекты видов без своего мастера, что создаются в корне (createParents с null), — кнопкой у домена
function schemaRootBtn(n){
  if(app!=="hw"||!handOf(n,"domain")||!schemaKindsUnder(null).length)return"";
  return`<button type="button" class="btn s" data-schema-root data-tip="${escHtml(i18n("Объект вида без своего мастера: контроллер, служба плагина…"))}" ${onEv("click",["schemaAddOpen",null,null,n.id])}>${lu("plus")}${i18n("Объект")}</button>`;
}
// Поля поиска (x-search) узла по схеме — для фильтра полей и строки перехода
function schemaSearchText(n){
  if(!isSchemaNode(n))return"";
  const ps=schemaOf(n)?.properties||{};
  return Object.entries(n.props||{}).filter(([f,v])=>ps[f]?.["x-search"]&&!ps[f].writeOnly&&v!=null).map(([,v])=>Array.isArray(v)?v.join(" "):String(v)).join(" ");
}
// Кэш «Оборудования» неполный: домены и серверы целиком (их мало), папки, хранилища и тома — первой страницей,
// устройства — только то, что раскрыли, нашли или открыли. Режим один на любом размере.
function hwFill(L){
  [servers,domains,devicePool,folders,arch].forEach(x=>x.length=0);hwIdxDrop();
  [SERVER_DOMAIN,DEVICE_DOMAIN,SERVER_GPU,SERVER_DISKS].forEach(x=>Object.keys(x).forEach(k=>delete x[k]));
  hwVer.clear();
  const ver=r=>hwVer.set(r.id,r.version);
  const byId=new Map();
  L.servers.forEach(r=>{ver(r);const s=srvNode(r);byId.set(r.id,s);servers.push(s);SERVER_DOMAIN[r.id]=r.domainId});
  L.domains.forEach(r=>{ver(r);domains.push({...domNode(r),
    servers:L.servers.filter(s=>s.domainId===r.id&&s.allocated).map(s=>byId.get(s.id)),
    unallocServers:L.servers.filter(s=>s.domainId===r.id&&!s.allocated).map(s=>byId.get(s.id))})});
  hwIdxDrop();
  srvLic.clear();srvLicLoad(null,true);lnkLoad();
  folderAdd(L.folders);
  L.archives.forEach(archAdd);
  L.volumes.forEach(volAdd);
  remakeAcfa();
  treeMatchCache.clear();searchMatchCache.clear();
}
// Папки и хранилища дописываются страницами: родителя может ещё не быть, тогда папка ждёт его чтения
// Запись приносит поиск — метка _q у новых (hwAddRow, folderAdd; см. treeHidQ)
let hwAddQ=false;
function hwAddQSet(v){return hwAddQ=v}
function folderAdd(list){
  const left=list.filter(r=>{
    // Папку, которую раньше принёс поиск, теперь принесла не она — метка _q снимается (hwAddQ — у hwAddRow)
    const was=folderById(r.id);
    if(was){if(!hwAddQ)delete was._q;return false}
    if(r.parentId&&!folderById(r.parentId))return true;
    hwVer.set(r.id,r.version);
    const par=r.parentId?folderById(r.parentId):null,f=folderNode(r);if(hwAddQ)f._q=true;(par?par.folders:folders).push(f);hwIdxAddFolder(f,par);
    return false;
  });
  if(left.length&&left.length<list.length)folderAdd(left);
  return left;
}
function archAdd(r){if(archById(r.id))return;hwVer.set(r.id,r.version);const a=archNode(r);arch.push(a);hwIdxAddArch(a)}
function volAdd(r){const a=archById(r.archiveId);if(!a||a.vols.some(v=>v.id===r.id))return;hwVer.set(r.id,r.version);const v=volNode(r);a.vols.push(v);hwIdxAddVol(v)}
// Дочитаны ли перечни до конца: нет — запись по чужому id читается отдельно
const hwDone={folders:false,archives:false,volumes:false};
let hwTotal=null,hwReadAt=0;
function hwReadAtSet(v){return hwReadAt=v}
async function hwLoad(){hwPut(await hwRead())}
// Всё — GET /units по профилю, как в базе /domains, /servers, /folders, /archives, /volumes: домены и серверы до конца,
// папки, хранилища и тома — первой страницей. Домены и серверы — одним перечнем (профили через запятую — ИЛИ): в базе это
// два запроса, здесь второй ушёл на описания видов (GET /kinds), а старт формы — не больше 15 запросов
async function hwRead(){
  if(!can("listUnits"))return{domains:[],servers:[],folders:[],archives:[],volumes:[]};
  // Страница отбора бывает короче limit и пустой при живом nextCursor: первая страница — набранные 200 строк или конец
  const page=async(profile,key)=>{
    // Профиль система не объявила — объектов его видов нет, запроса тоже (запрос w2c 083741Z, п. 3)
    if(!profileDeclared(profile)){hwDone[key]=true;return[]}
    const out=[];let cursor=null;
    do{const r=await API.get("/units",{implements:profile,cursor});out.push(...r.items);cursor=r.nextCursor||null}while(cursor&&out.length<200);
    hwDone[key]=!cursor;return out.map(unitRec);
  };
  // Домены и серверы — в порядке ответа, как /domains и /servers базы: принятый в домен сервер — последним и после перечитывания
  const whole=async()=>{
    const out=[];let cursor=null;
    do{const r=await API.get("/units",{implements:["core.domain/1",...(profileDeclared("vms.server/1")?["vms.server/1"]:[])].join(","),limit:LIM.pageMax,cursor});out.push(...r.items);cursor=r.nextCursor||null}while(cursor);
    return out;
  };
  const[ds,fl,ar,vl]=await Promise.all([whole(),page("core.folder/1","folders"),page("vms.archive/1","archives"),page("vms.volume/1","volumes")]);
  const of=t=>ds.filter(u=>handScreen(u.kind)===t).map(unitRec);
  return{domains:of("domain"),servers:of("server"),folders:fl,archives:ar,volumes:vl};
}
function hwPut(L){
  hwFill(L);
  // Оценка числа камер — из итога домена, отдельного запроса на старте нет
  hwTotal=L.domains.some(d=>d.stateSummary)?L.domains.reduce((s,d)=>s+(d.stateSummary?.total||0),0):null;
  hwReadAt=Date.now();
  treeReset();
  archCamIds.clear();volsDone.clear();
}
// Кэш перечитан целиком, а у открытой карточки есть черновик: «до» — свежая
// запись сервера, правки пользователя — поверх, как при hwFresh одной записи
function cardKeepBefore(){
  const n=cardBase&&find(cardBase.id)?.n;
  return n?{id:cardBase.id,live:cardClone(n),folders:cardFolders(cardBase.id)}:null;
}
function cardKeepNode(n,snap,live){
  const base=cardClone(n);
  new Set([...Object.keys(live),...Object.keys(snap)]).forEach(k=>{
    if(k==="devices"||CARD_SKIP.has(k)||k.startsWith("_"))return;
    if(JSON.stringify(live[k])===JSON.stringify(snap[k]))return;
    if(live[k]===undefined)delete n[k];else n[k]=cardClone({v:live[k]}).v;
    if(IDX_KEYS.has(k))hwIdxDrop();
  });
  const sd=new Map((snap.devices||[]).map(d=>[d.id,d]));
  (live.devices||[]).forEach(d=>{
    if(!sd.has(d.id)){(n.devices||(n.devices=[])).push(cardClone(d));hwIdxDrop();return}
    const nd=(n.devices||[]).find(x=>x.id===d.id);if(nd)cardKeepNode(nd,sd.get(d.id),d);
  });
  return base;
}
function cardKeepAfter(k){
  if(!k||!cardBase||cardBase.id!==k.id)return;
  const n=find(k.id)?.n;
  if(!n){cardDraftSet(null);cardBaseSet(null);dirtySet(false);return}
  const snap=cardBase.snap,base=cardKeepNode(n,snap,k.live);
  Object.keys(snap).forEach(x=>delete snap[x]);Object.assign(snap,base);
  const was=cardBase.folders||[],srvF=cardFolders(k.id);
  if(JSON.stringify(k.folders)!==JSON.stringify(was))cardSetFolders(k.id,k.folders);
  was.length=0;was.push(...srvF);
}
// Запись пришла с сервера (ответ или событие потока): объект кэша меняется на
// месте — на него ссылаются дерево, папки и выборка. Если у объекта открыта
// карточка, снимок «до» тоже обновляется: то, что пользователь не трогал,
// берёт новое значение, а его правки остаются поверх — и в «было → станет»
// не попадает чужое изменение.
// Прототип 124: база тронутого черновиком ключа не сдвигается — это значение, от которого начата правка. Значение с сервера
// для такого ключа — в cardBase.srv: план покажет «было при правке · сейчас на сервере · станет» (запрос ngp 134154Z)
function hwFresh(n,fresh,keep){
  const own=draftOwn(n.id),base=own?.snap||null,kk=ioKidKeep(n),kids=draftKidSnaps(n.id);
  new Set([...Object.keys(n),...Object.keys(fresh)]).forEach(k=>{
    // Вид узла (_kind) ставит сборщик узла по объекту, запись экрана его не несёт: без него вид плагина стал бы кодом экрана
    if(keep.has(k)||k==="_kind")return;
    const touched=!!base&&JSON.stringify(n[k])!==JSON.stringify(base[k]);
    const v=k in fresh?cardClone({v:fresh[k]}).v:undefined;
    if(touched){draftSrvSet(own,k,base[k],v);return}
    // «Включён» входа и реле под каналом сводит ioKidKeep: каскад канала
    if(!(kk&&k==="enabled")&&draftKidSet(kids,n,k,v))return;
    if(own?.srv)delete own.srv[k];
    if(base){if(v===undefined)delete base[k];else base[k]=cardClone({v}).v}
    if(v===undefined)delete n[k];else n[k]=v;
  });
  ioChFresh(n,fresh.enabled!==false);
  kk?.(fresh.enabled!==false);
}
// Прототип 124: строка дерева пишет поле так же, как hwFresh — правленое черновиком не трогает, значение с сервера — в srv
function draftRowSet(n,k,v,kk){
  const own=draftOwn(n.id),b=own?.snap;
  if(b&&JSON.stringify(n[k])!==JSON.stringify(b[k])){draftSrvSet(own,k,b[k],v);return}
  if(!kk&&draftKidSet(draftKidSnaps(n.id),n,k,v))return;
  if(own?.srv)delete own.srv[k];
  if(b){if(v===undefined)delete b[k];else b[k]=cardClone({v}).v}
  if(v===undefined)delete n[k];else n[k]=v;
}
// Объект лежит и в чужих снимках «до»: детектор — в снимке камеры с черновиком, камера и её детекторы — в снимке камер
// хранилища (cardDraft.cams). Значение с сервера идёт и туда: иначе полная запись детектора, дочитанная после начала
// правки, попадает в план и в операцию как правка человека
function draftKidSnaps(id){
  if(hwReloading||!cardBase&&!TAB_DRAFT.size)return[];
  const at=(s,x)=>s.id===x?s:(s.devices||[]).reduce((r,d)=>r||at(d,x),null),out=[],add=s=>{const k=s&&at(s,id);if(k&&!out.includes(k))out.push(k)};
  const up=[id];for(let a=find(id)?.p;a;a=find(a.id)?.p)up.push(a.id);
  up.slice(1).forEach(x=>add(draftOwn(x)?.snap));
  [cardDraft,...[...TAB_DRAFT.values()].map(r=>r.draft)].forEach(d=>{if(d?.cams)up.forEach(x=>add(d.cams.get(x)))});
  return out;
}
// true — поле вложенного объекта правил человек: значение узла остаётся, план покажет «значение сервера → правка»
function draftKidSet(snaps,n,k,v){
  const edited=!CARD_SKIP.has(k)&&!k.startsWith("_")&&snaps.some(s=>JSON.stringify(n[k])!==JSON.stringify(s[k]));
  snaps.forEach(s=>{if(v===undefined)delete s[k];else s[k]=cardClone({v}).v});
  return edited;
}
// Служебные поля кэша — в снимках те же, что в узле: «Сбросить» вернёт узел с ними (без _f у камеры пропали бы кодек и разрешение)
function draftKidMeta(n){
  draftKidSnaps(n.id).forEach(s=>["_row","_f","_more","_nf","_nr","_schemaOwn"].forEach(k=>{if(n[k]===undefined)delete s[k];else s[k]=cardClone({v:n[k]}).v}));
}
// Значение с сервера для правленого ключа: совпало с базой — расхождения нет. {v} — значение может быть undefined
function draftSrvSet(own,k,was,v){
  const m=own.srv||(own.srv={});
  if(JSON.stringify(v)===JSON.stringify(was))delete m[k];else m[k]={v:v===undefined?undefined:cardClone({v}).v};
}
const KEEP_ROW=new Set(["devices","_f","_more","_nf","_nr"]),KEEP_SERVER=new Set(["devices"]),KEEP_ARCH=new Set(["vols"]),KEEP_NONE=new Set();
// Запись сменила родителя: устройство назвало каналы — появился ipsrv, запись регистратора сняли — камера без родителя
function hwReparent(n,parentId,domainId){
  const f=find(n.id),list=f?.p?f.p.devices:devicePool;
  const i=list?list.indexOf(n):-1;if(i>=0)list.splice(i,1);
  hwIdxDrop();
  if(parentId){const p=find(parentId)?.n;if(!p)return hwReloadSoon();(p.devices||(p.devices=[])).push(n);delete DEVICE_DOMAIN[n.id]}
  else{devicePool.push(n);DEVICE_DOMAIN[n.id]=domainId}
  hwIdxDrop();
  if(parentId)draftSnapKid(find(parentId).n,n);
  remakeAcfa();treeMatchCache.clear();searchMatchCache.clear();
}
function hwApplyDevice(r){
  if(KEPT_WAIT.has(r.id)&&KEPT_WAIT.get(r.id)!==r.version)KEPT_WAIT.delete(r.id);
  const was=find(r.id),n=was?.n;if(!n)return;
  if((was.p?.id||null)!==(r.parentId||null)&&!SVC_TYPES.has(r.type))hwReparent(n,r.parentId,r.domainId);
  const fresh=devNode(r);
  hwFresh(n,fresh,KEEP_ROW);
  hwFolderIds(r);
  Object.values(DEV_FLD).forEach(l=>{if(fresh._f&&l in fresh._f)(n._f||(n._f={}))[l]=fresh._f[l];else if(n._f)delete n._f[l]});
  draftKidMeta(n);
  hwVer.set(r.id,r.version);
}
// Сервер по ответу: поля на месте; домен и «нераспределённый» — переезд между
// списками домена (в конец, как в макете на константах)
function hwApplyServer(r){
  const fresh=srvNode(r);
  let s=servers.find(x=>x.id===r.id);
  if(!s){s=fresh;servers.push(s);hwIdxDrop()}
  else hwFresh(s,fresh,KEEP_SERVER);
  const now=r.allocated?domainOf(s.id)?.id:unallocDomainOf(s.id);
  if(now!==r.domainId){takeServer(s.id);domainById(r.domainId)?.[r.allocated?"servers":"unallocServers"].push(s);hwIdxDrop();if(srvLic.size)srvLicSoon()}
  SERVER_DOMAIN[r.id]=r.domainId;hwVer.set(r.id,r.version);
}
function hwApplyDomain(r){
  const d=domainById(r.id);if(!d)return;
  // Прототип 124: поле, которое не правили, сдвигает и снимок черновика (как hwFresh у устройств). Иначе перечитывание
  // перед «Применить» дало бы в плане строку «summary» и шаг без записи. Имя домена правят в edits, не в узле
  const base=draftOwn(r.id)?.snap,J=JSON.stringify;
  const put=(k,v)=>{if(base&&J(d[k])===J(base[k]))base[k]=v;d[k]=v};
  put("name",r.name);put("online",r.online);put("summary",r.stateSummary||null);
  hwVer.set(r.id,r.version);
}
// Созданные объекты (ответ POST /units, шаг createUnit): родитель первым, дочерние — за ним
function hwAddUnits(list){
  list.forEach(u=>{
    if(find(u.uid))return;
    const t=handScreen(u.kind);
    if(INFRA_SCREENS.has(t)){hwAddRow(u);return}
    hwVer.set(u.uid,u.version);
    const n=unitNode(u),r=unitRec(u);
    if(u.parentId){const p=find(u.parentId)?.n;if(p){(p.devices||(p.devices=[])).push(n);hwIdxAdd(n,p);draftSnapKid(p,n)}}
    else if(SVC_TYPES.has(t)){servers.find(s=>s.id===r.serverId)?.devices.push(n);hwIdxDrop()}
    else{devicePool.push(n);DEVICE_DOMAIN[u.uid]=u.domainId;hwIdxAdd(n,null)}
    hwFolderIds({id:u.uid,folderIds:u.folders||[]});
  });
  remakeAcfa();treeMatchCache.clear();searchMatchCache.clear();
}
// Объект с сервера пришёл в ветку объекта с черновиком (создан операцией, прочитан деревом): он есть и в снимке «до» черновика.
// Иначе план покажет его строкой «Добавить», и «Применить» создаст его второй раз (G7)
function draftSnapKid(p,n){
  const at=(s,id)=>s.id===id?s:(s.devices||[]).reduce((r,d)=>r||at(d,id),null);
  for(let a=p;a;a=find(a.id)?.p){
    const s=draftOwn(a.id)?.snap,sp=s&&at(s,p.id);
    if(sp&&!(sp.devices||[]).some(d=>d.id===n.id))(sp.devices||(sp.devices=[])).push(cardClone(n));
  }
}
// Полная запись называет папки устройства: состав папок в кэше дополняется ими
function hwFolderIds(r){
  if(!r.folderIds)return;
  const node=find(r.id)?.n;if(node)node._nf=!r.folderIds.length;
  // Прототип 124: папки объекта правлены черновиком — состав в кэше черновой, он остаётся. Состав с сервера — в srvFolders:
  // «Применить» отправит его с добавленными и без убранных папок (cardDiff). Не правлены — база черновика берёт состав с сервера
  const own=draftOwn(r.id);
  if(own&&own.folders){
    const J=a=>JSON.stringify([...a].sort());
    if(J(cardFolders(r.id))!==J(own.folders)){own.srvFolders=r.folderIds.slice();return}
    delete own.srvFolders;own.folders.length=0;own.folders.push(...r.folderIds);
  }
  walkFolders(f=>{
    const has=f.items.includes(r.id),want=r.folderIds.includes(f.id);
    if(want&&!has)f.items.push(r.id);
    else if(!want&&has)f.items=f.items.filter(x=>x!==r.id);
    if(want)f._qi?.delete(r.id);
  });
}
// Строка перечня (объект ядра из перечня или краткий объект узла дерева): запись кэша, _row — полную ещё не читали,
// _more — могут быть дети. Инфраструктура (сервер, папка, хранилище, том) — в свои списки.
// _q — запись принёс поиск (проход отбора, список под строкой поиска), а не ветка дерева: без отбора в дереве её нет
// (treeHidQ), иначе после очистки поиска в развёрнутой ветке остаются найденные строки сверх прочитанных страниц.
// Чтение ветки (treeAdd) и выбор объекта (pick) метку снимают
// Метка _q — запись принёс поиск. Без отбора (нет прохода и текста) её в дереве нет: оно как до поиска. Кроме открытого и
// отмеченного галочкой (treeKeepIds): у открытой карточки строка в дереве есть всегда, отмеченные не пропадают
function treeHidQ(n){return!!n._q&&!fs&&!qval()&&!treeKeepIds().has(n.id)}
// То же для записи и всей её цепочки родителей: строки, которые строятся не обходом дерева сверху (виды детекторов)
function treeHidQUp(n){
  if(fs||qval())return false;
  for(let f=find(n.id);f;f=f.p?find(f.p.id):null)if(treeHidQ(f.n))return true;
  return false;
}
// Что дерево не прячет, даже если это принёс поиск: открытый объект и отмеченные, их родители, папки, где они лежат, и
// цепочки этих папок. Набор живёт в кэше дерева (сброс кэша — данные сменились) и пока не сменились выбор и отметки.
// Сменился набор, а в нём есть записи с меткой — сбрасываем и кэш: у родителя там могло остаться «пусто»
let treeKeepSig="";
function treeKeepIds(){
  const key=sel+"|"+treeSelVer,m=treeMatchCache.get("\0keep");
  if(m?.key===key)return m.ids;
  const ids=new Set(),fl=flatFolders(),fmark=fl.some(f=>f._q||f._qi?.size);
  const add=id=>{
    if(folderById(id)){folderPath(id).forEach(f=>ids.add(f.id));return}
    for(let f=find(id);f&&!ids.has(f.n.id);f=f.p?find(f.p.id):null)ids.add(f.n.id);
  };
  if(sel)add(sel);
  treeSel.forEach(add);
  if(fmark&&ids.size)fl.forEach(fd=>{if(fd.items.some(x=>ids.has(x)))folderPath(fd.id).forEach(f=>ids.add(f.id))});
  let marked=false;
  for(const id of ids){if(find(id)?.n?._q||folderById(id)?._q){marked=true;break}}
  if(!marked&&fmark)marked=fl.some(fd=>fd._qi?.size&&[...fd._qi].some(x=>ids.has(x)));
  const sig=marked?key:"";
  if(sig!==treeKeepSig){treeKeepSig=sig;treeMatchCache.clear();searchMatchCache.clear()}
  treeMatchCache.set("\0keep",{key,ids});
  return ids;
}
// Пришли к объекту (выбор в дереве, список под строкой поиска, палитра, ссылка): он и его место остаются в дереве и
// после того, как уйдём с него. Метки снимаются со всей цепочки родителей и с папок, где лежит любое её звено. Обход
// папок — только когда есть папки или состав от поиска; кэш дерева сбрасывается, только если метка была
function treeKeepQ(id){
  const own=new Set();let hit=false;
  const un=x=>{if(x._q){delete x._q;hit=true}};
  if(folderById(id))folderPath(id).forEach(f=>{own.add(f.id);un(f)});
  for(let f=find(id);f;f=f.p?find(f.p.id):null){own.add(f.n.id);un(f.n)}
  const fl=flatFolders();
  if(fl.some(f=>f._q||f._qi?.size))fl.forEach(fd=>{
    if(fd._qi?.size)own.forEach(x=>{if(fd._qi.delete(x))hit=true});
    if(fd.items.some(x=>own.has(x)))folderPath(fd.id).forEach(un);
  });
  if(hit){treeMatchCache.clear();searchMatchCache.clear()}
}
// Записи в кэш; q — их принёс поиск (метка _q у новых)
function hwAddFound(items,q=true){hwAddQ=q;try{items.forEach(hwAddRow)}finally{hwAddQ=false}}
function hwAddRow(u){
  const t=handScreen(u.kind);
  if(INFRA_SCREENS.has(t)){
    if(t==="server"&&!servers.some(x=>x.id===u.uid))hwApplyServer(unitRec(u));
    else if(t==="folder")folderAdd([unitRec(u)]);
    else if(t==="archive")archAdd(unitRec(u));
    else if(t==="vol")volAdd(unitRec(u));
    return find(u.uid)?.n||null;
  }
  u=rowTrim(u);
  const r=unitRec(u);
  const was=find(r.id);
  if(was&&isSchemaNode(was.n)){
    const n=was.n;draftRowSet(n,"name",u.name);if(u.status)n.online=u.status.link!=="offline";
    if(n._row)hwVer.set(r.id,r.version);
    if(u.hasChildren&&!(n.devices||[]).length)n._more=true;
    return n;
  }
  if(was){
    const n=was.n;
    ["name","online"].forEach(k=>{if(k in r)draftRowSet(n,k,r[k])});
    // Неисправность и лицензия — состояние с сервера, не правка: сдвигают и снимок «до»
    draftRowSet(n,"licenseExceeded",r.licenseExceeded?true:undefined);draftRowSet(n,"err",r.fault||undefined);
    const kk=ioKidKeep(n);
    // «Включено» с черновиком — как имя: правка остаётся, значение с сервера — в srv (G6)
    draftRowSet(n,"enabled",r.enabled===false?false:undefined,kk);
    ioChFresh(n,r.enabled!==false);
    kk?.(r.enabled!==false);
    if(n._row)hwVer.set(r.id,r.version);
    if(r.hasChildren&&!(n.devices||[]).length)n._more=true;
    return n;
  }
  const row=Object.assign({},r);
  ["fault","serverId","parentId"].forEach(k=>{if(row[k]==null)delete row[k]});
  if(!row.licenseExceeded)delete row.licenseExceeded;
  const hand=handScreen(u.kind),n=hand?devNode(row):schemaNode(u);
  if(hand&&u.kind!==hand)n._kind=u.kind;
  n._row=true;if(r.hasChildren)n._more=true;if(hwAddQ)n._q=true;
  hwVer.set(r.id,r.version);
  if(r.parentId){const p=find(r.parentId)?.n;if(!p)return null;(p.devices||(p.devices=[])).push(n);hwIdxAdd(n,p);draftSnapKid(p,n)}
  else if(SVC_TYPES.has(r.type)){const s=servers.find(x=>x.id===r.serverId);if(s){s.devices.push(n);hwIdxAdd(n,s)}}
  else{devicePool.push(n);DEVICE_DOMAIN[r.id]=r.domainId;hwIdxAdd(n,null)}
  return n;
}
// Вход по чужому id (поиск, журнал, правило, права): запись сперва дочитывается, родители — раньше детей
async function hwEnsure(ids,q=false){
  const need=[...new Set(ids.filter(Boolean))].filter(id=>!find(id));
  for(let i=0;i<need.length;i+=LIM.idsMax){
    const rows=(await API.get("/units",{ids:need.slice(i,i+LIM.idsMax).join(",")})).items;
    await hwEnsure(rows.map(r=>r.parentId),q);
    hwAddFound(rows,q);
  }
  if(need.length){remakeAcfa();treeMatchCache.clear();searchMatchCache.clear()}
}
// Полная запись открытой карточки
const hwFullBusy=new Map();
function hwFull(id){
  if(hwFullBusy.has(id))return hwFullBusy.get(id);
  const p=hwEnsure([id]).then(()=>unitFullGet(id)).then(async u=>{
    // Чужие ссылки записи: хранилища и папки могут быть не в кэше
    const r=unitRec(u);
    await Promise.all([r.archiveId,...(r.extraArchives||[]).map(x=>x.archiveId)].filter(x=>typeof x==="string").map(a=>archEnsure(a).catch(()=>{})));
    await Promise.all((u.folders||[]).map(f=>folderEnsure(f).catch(()=>{})));
    const n=unitFullApply(u);if(!n)return null;
    treeMatchCache.clear();searchMatchCache.clear();
    return n;
  }).finally(()=>hwFullBusy.delete(id));
  hwFullBusy.set(id,p);
  return p;
}
// Несколько полных записей: выборка перед правкой, у строк камеры-кластера версия другая
async function hwFullAll(ids){
  const left=ids.filter(id=>find(id)?.n?._row);
  for(let i=0;i<left.length;i+=16)await Promise.all(left.slice(i,i+16).map(hwFull));
}
// Папка удалена (своим удалением или чужим) — из кэша вместе с подпапками и их версиями:
// иначе событие entity.deleted сочтёт кэш устаревшим и перечитает всё, с потерей черновиков
function hwRemoveFolder(id){
  const f=folderById(id);if(!f)return;
  const pre=draftLive();
  const parent=folderParent(id);
  if(parent)parent.folders=parent.folders.filter(x=>x.id!==id);
  else{const i=folders.findIndex(x=>x.id===id);if(i>=0)folders.splice(i,1)}
  hwIdxDrop();
  const gone=[id];walkFolders(x=>gone.push(x.id),f.folders||[]);
  gone.forEach(x=>{hwVer.delete(x);open.delete(x)});
  if(gone.includes(selFolder))selFolderSet(null);
  treeMatchCache.clear();searchMatchCache.clear();
  draftGoneAfter(pre);
}
// Удалённое устройство (ответ сервера): из дерева, папок и записи по детекторам
function hwRemoveDevice(id){
  const f=find(id);if(!f)return;
  const pre=draftLive();
  if(handOf(f.n,"ipsrv"))ipsrvCameras(f.n).forEach(c=>hwReparent(c,null,nodeDomainId(f.n)));
  const gone=new Set();walk(n=>gone.add(n.id),[f.n],null);gone.add(id);
  const list=f.p?f.p.devices:devicePool.includes(f.n)?devicePool:servers.find(s=>s.devices.includes(f.n))?.devices;
  if(list){const i=list.indexOf(f.n);if(i>=0)list.splice(i,1)}
  hwIdxDrop();
  walkFolders(x=>{x.items=(x.items||[]).filter(y=>!gone.has(y))});
  walkAll(n=>{if(n.recDets)n.recDets=n.recDets.filter(y=>!gone.has(y))});
  gone.forEach(x=>{hwVer.delete(x);delete DEVICE_DOMAIN[x]});
  remakeAcfa();treeMatchCache.clear();searchMatchCache.clear();
  draftGoneAfter(pre);
}
// Объект кэша → новое устройство для POST /devices: поля — по именам контракта,
// дочерние — в children; id выдаст сервер
function nodeCreate(n){
  const out={type:n.type};
  Object.entries(n).forEach(([k,v])=>{
    if(["id","type","devices","online","_f","err","ruleOff","licenseExceeded","kp"].includes(k)||v===undefined||v==="")return;
    const one=keyToApi(n,k,v);if(one)Object.entries(one).forEach(([x,y])=>{if(y!==null&&y!=="")out[x]=y});
  });
  // Поля ветки модели (n.kp): имена свойств вида как есть, их нет среди правок устройства
  Object.entries(n.kp||{}).forEach(([k,v])=>{if(v!==undefined&&v!==null&&v!=="")out[k]=v});
  Object.entries(n._f||{}).forEach(([l,v])=>{const k=DEV_FLD_API[l];if(k&&v!=="")out[k]=apiVal(k,v)});
  if(n.enabled!==false)delete out.enabled;
  if(n.template)out.template=n.template;
  const kids=(n.devices||[]).filter(d=>canAdd(d.type,ACS_TYPES.has(n.type),n.type)).map(nodeCreate);if(kids.length)out.children=kids;
  return out;
}
// Добавить объекты одним запросом (POST /units): строки — { node, domainId, parentId, folderId, candidateId }; key — ключ
// повтора (по умолчанию новый). В ответе done[].devices — записи созданного для экранов (родитель первым)
function devicesCreate(rows,key){
  return API.post("/units",{idempotencyKey:key||opKey(),items:rows.map(x=>Object.assign(nodeToUnit(x.node),{domainId:x.domainId,parentId:x.parentId||null},
    x.folderId?{folders:[x.folderId]}:{},x.candidateId?{candidateId:x.candidateId}:{}))})
    .then(async res=>{
      res.done.forEach(d=>{hwAddUnits(d.units);d.devices=d.units.map(unitRec)});
      await Promise.all(res.done.flatMap(d=>d.units).filter(u=>hasStreams(u.kind)).map(u=>hwStreamsRead(u.uid)));
      return res;
    });
}
// Изменить устройства сразу (шаги patch в POST /operations) так, как их меняет mutate():
// он работает на объектах кэша, разница уходит на сервер, объекты возвращаются
// к «до» и берут ответ сервера
// Прототип 124: правка нескольких объектов (привязка к хранилищу, зона) — в черновик вкладки, а не на сервер. Снимок «до» —
// база черновика каждого объекта (draftFor до правки); сервер получит правку по «Применить»
function devicesMutate(nodes,mutate){
  nodes.filter(Boolean).forEach(n=>draftFor(n));
  mutate();
  treeMatchCache.clear();searchMatchCache.clear();
  return Promise.resolve({done:[],failed:[],drafted:true});
}
// Состав папки — PATCH папки, кэш — по ответу
function folderSetItems(fid,ids){
  if(busyHit(fid)||ids.some(id=>busyIds().has(id)))return Promise.reject({problem:{code:"BUSY"}});
  const f=folderById(fid),was=f?f.items:[];
  return folderChange(fid,ids.filter(x=>!was.includes(x)),was.filter(x=>!ids.includes(x)));
}
// Очистить папку: состав читается перечнем объектов, кэш знает не всё
async function folderClear(f){
  const ids=[];let cursor=null;
  do{const r=await API.get("/units",{folderId:f.id,cursor,limit:LIM.pageMax});r.items.forEach(x=>ids.push(x.uid));cursor=r.nextCursor||null}while(cursor);
  return folderChange(f.id,[],ids);
}
// Состав папки меняется изменениями: кэш знает не весь состав. Папки — свойство объекта (Unit.folders): шаг folders задаёт
// их набором, поэтому набор читается с сервера (по ids). Шаги — одной операцией POST /operations на selectMax объектов, как
// база одним POST /folders/{id}/devices {add, remove}: всё или ничего. Сервер проверяет шаги до запуска (папка чужого домена,
// запись не входит в папки, объекта нет — 422/404 на всю операцию) — отказ исключением, ничего не применено, кэш прежний.
// Права и связь домена сервер судит по строке: кэш состава папки — по итогу шагов, отказ — первый из отказов строк
async function folderChange(fid,add,remove){
  flCntDrop(fid);
  const ids=[...new Set([...add,...remove])],addSet=new Set(add);
  const okAdd=new Set(),okRemove=new Set(),failed=[];
  for(let i=0;i<ids.length;i+=LIM.selectMax){
    const units=[];
    const part=ids.slice(i,i+LIM.selectMax);
    for(let j=0;j<part.length;j+=LIM.idsMax)units.push(...await unitsByIds(part.slice(j,j+LIM.idsMax)));
    const got=new Map(units.map(u=>[u.uid,u]));
    const steps=[],expected={};
    part.forEach(id=>{
      const u=got.get(id);
      // Объекта нет — шаг всё равно уходит: сервер отклонит всю операцию (404, params.targetId), как база весь запрос
      if(!u){steps.push({uid:id,folders:addSet.has(id)?[fid]:[]});return}
      const was=u.folders||[],next=addSet.has(u.uid)?[...new Set([...was,fid])]:was.filter(x=>x!==fid);
      // Уже так — шага нет, состав в кэше сверяется с сервером
      if(JSON.stringify(next)===JSON.stringify(was)){(addSet.has(u.uid)?okAdd:okRemove).add(u.uid);return}
      steps.push({uid:u.uid,folders:next});expected[u.uid]=u.version;
    });
    if(!steps.length)continue;
    const done=[];
    ((await opRun(steps,expected)).items||[]).forEach(it=>{
      const x=steps[it.index];if(!x)return;
      if(it.state==="ok"){(addSet.has(x.uid)?okAdd:okRemove).add(x.uid);done.push(x.uid)}
      else failed.push({deviceId:x.uid,code:it.code||"UNKNOWN",params:it.params});
    });
    // Объекты кэша берут ответ сервера; остальных в кэше нет — читать их незачем
    const cached=done.filter(id=>find(id));
    if(cached.length)(await unitsByIds(cached)).forEach(hwApplyUnit);
  }
  const f=folderById(fid);
  if(f)f.items=f.items.filter(x=>!okRemove.has(x)).concat([...okAdd].filter(x=>!f.items.includes(x)));
  treeMatchCache.clear();searchMatchCache.clear();
  if(failed.length)throw{problem:{code:failed[0].code,params:failed[0].params},done:okAdd.size+okRemove.size,failed};
  return unitRec(await API.get(`/units/${fid}`));
}
// Хранилище на весь сервер: у камер этого сервера появилась или ушла строка, а наблюдаются они не все
function archServerTouched(a){
  if(a?.server&&archSpec(a).serverWide)hwTouched(serverCameras(a.server).map(c=>c.id));
}
function hwApplyArchive(r){
  const a=archById(r.id);if(!a)return;
  hwFresh(a,archNode(r),KEEP_ARCH);
  hwVer.set(r.id,r.version);
}
// Том: на месте в своём хранилище; в снимке открытой карточки хранилища — тоже
function hwApplyVolume(r){
  const a=archById(r.archiveId);if(!a)return;
  const fresh=volNode(r);
  let v=a.vols.find(x=>x.id===r.id);
  if(!v){a.vols.push(fresh);v=fresh;hwIdxAddVol(fresh)}else hwFresh(v,fresh,KEEP_NONE);
  const snap=draftOwn(a.id)?.snap.vols||null;
  if(snap){const i=snap.findIndex(x=>x.id===r.id);if(i>=0)snap[i]=cardClone(fresh);else snap.push(cardClone(fresh))}
  hwVer.set(r.id,r.version);
  // Конец форматирования по состоянию тома — только переход format → ready, и только если итога операции нет (запрос 111531Z, п. 2)
  const f=volFormatting.get(r.id);
  if(f){if(r.state==="format")f.seen=true;else if(r.state==="ready"&&f.seen&&!f.op)volFormatEnd(r.id,true)}
}
// Тома, которые форматируются: когда сервер скажет «готов», — тост
// Тома, которые форматирует сервер по команде консоли: uid → {op: итог ждёт операция, seen: том уже был в состоянии format}
const volFormatting=new Map();
// Итог форматирования — один раз: «Том отформатирован» или отказ с причиной (сервер без связи). Пометку «форматируется»
// снимает чтение тома
function volFormatEnd(id,ok,e){
  if(!volFormatting.delete(id))return;
  if(ok){toast(i18n("Том отформатирован"));return}
  const v=find(id)?.n;
  toast(`${i18n("Сервер не отформатировал том")}${v?.disk?` «${v.disk}»`:""}. ${devErrSentence(problemText(e,v))}`);
  API.get(`/units/${id}`).then(u=>{hwApplyUnit(u);if(sel===id||sel===v?.archId)gear()}).catch(()=>{});
}
function hwApplyFolder(r){
  const f=folderById(r.id);if(!f)return;
  f.name=r.name;
  hwVer.set(r.id,r.version);
  // Папку перенесли (свой перенос или чужой, по событию) — узел уходит к новому родителю вместе с подпапками
  if(r.parentId!==undefined&&(folderParent(r.id)?.id||null)!==(r.parentId||null))folderRelocate(f,r.parentId||null,r.domainId);
}
function folderRelocate(f,pid,did){
  const par=pid?folderById(pid):null;
  const was=folderParent(f.id);
  if(was)was.folders=was.folders.filter(x=>x.id!==f.id);
  else{const i=folders.findIndex(x=>x.id===f.id);if(i>=0)folders.splice(i,1)}
  // Нового родителя нет в кэше (его ветку ещё не читали): папка уходит из кэша и придёт с веткой родителя
  if(pid&&!par){walkFolders(x=>hwVer.delete(x.id),[f]);hwIdxDrop();treeMatchCache.clear();searchMatchCache.clear();return}
  f.domain=par?null:(did||f.domain||null);
  (par?par.folders:folders).push(f);
  hwIdxDrop();treeMatchCache.clear();searchMatchCache.clear();
}
// События объектов: kind — вид объекта (на старых путях — device, folder, server…). Запись перечитывается одним путём —
// GET /units/{uid}, раскладывается hwApplyUnit по экрану вида
const HW_EVENT_OLD=new Set(["device","folder","server","domain","archive","volume"]);
function hwEventKind(kind){return HW_EVENT_OLD.has(kind)||KINDS.has(kind)}
// Событие об устройстве или объекте вида без своего списка (не инфраструктура)
function hwEventDevice(kind){return kind==="device"||(!HW_EVENT_OLD.has(kind)&&!INFRA_SCREENS.has(handScreen(kind)))}
// Чужая запись появилась или пропала — кэш «Оборудования» перечитывается целиком
// (своя уже в кэше: ответ сервера приходит раньше события)
// По сети событие о своей новой записи может обогнать ответ на запрос: перед
// перечитыванием ещё раз смотрим, не пришла ли она ответом
let hwReloadT=0;
const hwPending=new Map();
function hwReloadSoon(m){
  if(m)hwPending.set(m.entityId,m.type);
  clearTimeout(hwReloadT);
  hwReloadT=setTimeout(()=>{
    const stale=[...hwPending].some(([id,type])=>(type==="entity.created")!==hwVer.has(id));
    hwPending.clear();
    if(stale||!m)apiReload();
  },100);
}
// Поток событий: изменения (свои и чужие), ход операций. Запись перечитывается
// по id; если поток потерян — весь кэш заново.
function apiOnEvent(m){
  bridgeOnEvent(m);
  if(m.at)promptClock(m.at);
  if(m.kind==="rulePrompt"){promptEvent(m);return}
  if(m.type==="stream.hello"){
    // Поток уже держит список из запроса открытия. Браузер переподключается по старому адресу: разошёлся с актуальным — уйдёт PUT
    streamClientSet(m.clientId);watchLastSet(watchOpened);watchSoon();djStreamLost(false);
    if(watchMissed){watchMissedSet(false);apiReload()}
    return;
  }
  if(m.type==="tree.changed"){treeChanged(m);return}
  if(m.type==="journal.event"){djLive(m.payload);liveJournal(m.payload);return}
  if(m.kind==="hold"||m.kind==="bookmark"){viewEntity(m);return}
  // В модели kind события — вид объекта, а вид export — «Агент экспорта»: события выгрузки идут с kind exportJob
  if(m.kind==="exportJob"){expOnEvent(m);return}
  // Стенд сброшен — черновики и введённое в «Найденных» тоже; поток потерян — остаются
  if(m.type==="test.reset"){cardDraftSet(null);cardBaseSet(null);dirtySet(false);TAB_DRAFT.clear();try{sessionStorage.removeItem(DRAFT_KEY)}catch(e){}ruleDraftSet(null);AUTO_PEND.clear();Object.keys(found).forEach(k=>delete found[k]);foundSeededSet(false);discRead.clear()}
  if(m.type==="test.reset"){hwRowsDrop();promptsDrop()}
  if(m.type==="stream.reset"||m.type==="test.reset"){djStreamLost(m.type==="test.reset");if(lv?.feedOn)liveFeedRead(lv);kindsChanged();apiReload();return}
  if(m.type==="kinds.changed"){kindsChanged(m);return}
  if(m.type==="replication.changed"){edgeOnEvent(m);return}
  if(m.kind==="scenarios"){if(SCEN.did===m.entityId&&SCEN.doc&&m.version!==SCEN.doc.version&&!SCEN.edit)scenLoad(m.entityId).catch(()=>{});return}
  if(m.kind==="accessKeys"&&accKeys){accKeysLoad();return}
  if(m.kind==="archiveWatch"||m.kind==="archiveScan"){rwReload();return}
  if(m.kind==="operation"){opOnEvent(m);return}
  if(m.kind==="discovery"){discOnEvent(m);return}
  if(m.kind==="access")promptsLoad();
  if(m.kind==="access"&&accKeys)accKeysLoad();   // роли и включение пользователя меняют состояние ключей
  if(m.kind==="access"&&!accApplying&&m.version!==accVer&&m.version!==accLast?.version){accRefresh().catch(()=>{});return}
  if(m.kind==="accessPolicy"&&m.version!==accPolicy?.version){accPolicyLoad();return}
  if(AUTO_KINDS.has(m.kind)){autoEvent(m);return}
  trkEvent(m);
  if(!hwEventKind(m.kind))return;
  // Поддетектор или детектор изменился: открытое окно подхватит это в ближайший кадр (dwPaintObj)
  if(handScreen(m.kind)==="det"||isSubdetKind(m.kind))dw.shown=-1;
  // Поток камеры: свой объект, в кэше — строкой камеры. Камеру называет объект потока; удалённый — уже не назовёт
  if(handScreen(m.kind)==="stream"){
    if(m.type==="entity.deleted"){if(find(sel)?.n.streams)hwStreamsRead(sel);return}
    API.get(`/units/${m.entityId}`).then(u=>hwStreamsRead(u.parentId)).catch(()=>{});
    return;
  }
  const dev=hwEventDevice(m.kind);
  if(m.type==="entity.created"&&dev&&!hwVer.has(m.entityId)){
    // Чужой новый объект — одной записью, если его родитель уже в кэше
    API.get(`/units/${m.entityId}`).then(u=>{if(u.parentId&&!find(u.parentId))return;hwAddUnits([u]);renderTreeSoon()}).catch(()=>{});
    return;
  }
  if(m.type==="entity.deleted"&&dev&&hwVer.has(m.entityId)){hwRemoveDevice(m.entityId);renderTreeSoon();if(sel===m.entityId)paintTreeSoon();return}
  if(m.type==="entity.deleted"&&handScreen(m.kind)==="folder"&&hwVer.has(m.entityId)){const own=sel===m.entityId;hwRemoveFolder(m.entityId);renderTreeSoon();if(own)paintTreeSoon();return}
  // Устройства нет в кэше — читать нечего: кэш неполный, перечитывание целиком отменено
  if(dev&&m.type!=="entity.changed")return;
  if(m.type==="entity.created"||m.type==="entity.deleted"){if((m.type==="entity.created")!==hwVer.has(m.entityId))hwReloadSoon(m);return}
  if(m.type!=="entity.changed")return;
  if(hwVer.get(m.entityId)===m.version&&!m.payload?.status)return;
  if(dev&&!hwVer.has(m.entityId))return;
  API.get(`/units/${m.entityId}`).then(u=>{
    hwApplyUnit(u);treeMatchCache.clear();searchMatchCache.clear();
    renderTreeSoon();if(sel===m.entityId&&!cardDraft&&!(bq&&!bq.finished))paintTreeSoon();
  }).catch(()=>{});
}
// Поток потерян: перечитывается только то, что есть в кэше. Весь перечень не читается никогда
let apiReload=function(){
  return Promise.all([hwReload(),appLoad()]).then(autoLoad).then(()=>accShown&&accLoad()).then(()=>treeNeed()).then(()=>{
    if(sel&&!find(sel)&&!hwVer.has(sel))selSet(domains[0]?.id||null);
    watchSoon();paint();promptsLoad();
  });
};
function apiReloadSet(f){return apiReload=f}
// Перечитать то, что есть в кэше: строки — строками, открытое полными записями
async function hwReload(){
  const ids=hwCachedIds(),full=ids.filter(id=>!find(id)?.n?._row),disc=[...discRead];
  // Сначала всё читается, потом кэш меняется одним шагом: иначе дерево и карточка видели бы его пустым
  const L=await hwRead();
  const rows=[],recs=[];
  for(let i=0;i<ids.length;i+=LIM.idsMax)rows.push(...(await API.get("/units",{ids:ids.slice(i,i+LIM.idsMax).join(",")})).items);
  for(let i=0;i<full.length;i+=16)recs.push(...await Promise.all(full.slice(i,i+16).map(id=>unitFullGet(id).catch(()=>null))));
  const keep=cardKeepBefore(),kept=draftKeepBefore();
  hwReloadingSet(true);
  try{
    hwPut(L);
    for(let left=rows;left.length;){
      const next=left.filter(r=>r.parentId&&!find(r.parentId)&&left.some(x=>x.uid===r.parentId));
      left.filter(r=>!next.includes(r)).forEach(hwAddRow);
      if(next.length===left.length)break;
      left=next;
    }
    recs.filter(Boolean).forEach(unitFullApply);
  }finally{hwReloadingSet(false)}
  remakeAcfa();treeMatchCache.clear();searchMatchCache.clear();
  draftKeepAfter(kept,keep);
  discRead.clear();
  await Promise.all(disc.map(discLoad));
  await treeNeed();
}
// Шаги операции и каскады меняют записи вне наблюдения: перечитываются те, что есть в кэше
async function hwTouched(ids){
  // Открытая карточка наблюдается и приходит событием: второе чтение спорило бы с её черновиком
  const list=[...new Set(ids)].filter(id=>id!==sel&&hwVer.has(id)&&find(id)&&!HW_NOT_DEVICE.has(find(id).n.type));
  for(let i=0;i<list.length;i+=16)await Promise.all(list.slice(i,i+16).map(id=>API.get(`/units/${id}`).then(hwApplyUnit).catch(()=>{})));
  if(!list.length)return;
  treeMatchCache.clear();searchMatchCache.clear();
  if(app==="hw"){renderTreeSoon();if(list.includes(sel)&&!cardDraft&&!(bq&&!bq.finished))paint()}
}
function hwCachedIds(){return hwRowsDropped?[]:(()=>{const out=[];walk(n=>out.push(n.id),devicePool,null);servers.forEach(s=>walk(n=>out.push(n.id),s.devices,s));return out})()}
// Стенд сброшен: прежние id ничего не значат
let hwRowsDropped=false;
function hwRowsDrop(){hwRowsDropped=true;setTimeout(()=>hwRowsDropped=false,0)}
// SERVER_OFFLINE с kept — не отказ: правка принята и применится с периодом камеры. Откатить её нельзя, вторая правка до
// применения первой получит 412: запоминается версия, с которой правка ждёт
const KEPT_WAIT=new Map();
function problemKept(e){return(e?.problem?.params||e?.params)?.kept||""}
function keptNote(id){KEPT_WAIT.set(id,hwVer.get(id))}
// Код ошибки сервера → текст для показа: интерфейс говорит своими словами
function problemText(e,n){
  const code=e?.problem?.code||e?.code||e;
  const s=n?srv(n.id):null;
  return{
    SERVER_OFFLINE:problemKept(e)?i18n("Принято, применится"):s?`${i18n("сервер")} «${locName(s)}» ${i18n("не отвечает")}`:i18n("сервер не отвечает"),
    LICENSE_EXCEEDED:n?.type==="server"?i18n("В лицензии нет места для нового сервера. Сначала добавить сервер в лицензию."):i18n("лицензия превышена, поэтому камера останется выключенной"),
    DEVICE_OFFLINE:i18n("устройство не отвечает. Проверить сеть и учётные данные"),
    VERSION_MISMATCH:n&&KEPT_WAIT.has(n.id)?i18n("предыдущее изменение камеры ещё не применено. Подождать и повторить"):i18n("объект изменился. Открыть его снова"),
    BUSY:(e?.problem?.params||e?.params)?.reason==="incompatible"?`${i18n("несовместим с включённым детектором")} «${locName(find([].concat((e.problem?.params||e.params).with)[0])?.n||{name:"—"})}»`:i18n("консоль выполняет групповую операцию над объектом"),
    NAME_REQUIRED:i18n("Укажите имя"),
    RULE_INVALID:i18n("Сервер не принял правило: в нём ошибка. Исправьте ошибку"),
    SCHEDULE_OVERLAP:umOverlapProblem(e),
    // Входа может и не быть: у камеры за NAT и у кластера без адреса ссылки нет, обещать её нельзя
    OTHER_CLUSTER:i18n(n?.direct===false?"камера за NAT. Связи с ней нет, поэтому действие недоступно":(e?.problem?.params||e?.params)?.url?"камера другого кластера. Открыть вход через этот кластер":"камера другого кластера. Отсюда это недоступно"),
    OTHER_NETWORK:i18n("раздачу создали для другой сети"),
    FINGERPRINT_MISMATCH:i18n("отпечаток не совпал"),
    NAME_TAKEN:handOf(n,"domain")?i18n("Домен с таким именем уже есть"):i18n("Имя уже занято"),
    ADDRESS_TAKEN:i18n("Сервер с таким адресом уже есть"),
    PORT_TAKEN:i18n("Этот порт уже занимает другой порт сервера"),
    CERTIFICATE_INVALID:i18n("Файл не в формате PEM, или у ключа есть пароль"),
    CERTIFICATE_EXPIRED:i18n("Сертификат сейчас не действует"),
    KEY_MISMATCH:i18n("Ключ не подходит к сертификату"),
    LAST_DOMAIN:i18n("Последний домен удалить нельзя"),
    DOMAIN_NOT_EMPTY:i18n("Указать, куда перенести содержимое домена"),
    INVALID_IP:i18n("Неверный адрес"),
    DISK_TAKEN:i18n("Диск уже занят"),
    // Том больше свободного места диска (профиль vms.volume/1 1.8, пробел F92): консоль проверяет размер до плана, а этот отказ
    // приходит, если место кончилось до «Применить». Число и диск — из params; нет их — текст без числа
    NO_SPACE:(p=>p?.disk&&p.freeBytes!=null?`${i18n("На диске")} ${p.disk} ${i18n("свободно только")} ${fmtTb(p.freeBytes/TB)}. ${i18n("Уменьшить размер тома.")}`:i18n("На диске мало свободного места. Уменьшить размер тома."))(e?.problem?.params||e?.params),
    IDENTIFIER_TAKEN:i18n("ID уже используется"),
    LOGIN_TAKEN:i18n("Логин уже занят"),
    SELF_LOCKOUT:i18n("После изменения в системе не останется администратора, или вы не сможете войти"),
    PASSWORD_NOT_ADMIN:i18n("Пароль этого пользователя задал не администратор. Сначала изменить пароль"),
    PASSWORD_POLICY:i18n("Пароль не соответствует политике паролей"),
    PERMISSION_DENIED:permText(e?.problem?.params||e?.params||{}),
    BUILTIN:i18n("Встроенное не меняется"),
    PARENT_MISMATCH:i18n("Родительский объект находится в другом домене"),
    CONNECTION_FAILED:i18n("Не удалось подключиться"),
    IP_RANGE_TOO_LARGE:i18n("Слишком много адресов в одном запросе"),
    DEVICE_REFUSED:`${i18n("устройство отказало")}${(e?.problem?.params?.reason)==="noOperation"?`: ${i18n("такой команды нет")}`:(e?.problem?.params?.reason)==="disabled"?`: ${i18n("объект выключен")}`:""}`,
    NOT_FOUND:i18n("объект не найден"),
    UPSTREAM_UNAVAILABLE:e?.problem?.params?.reason==="starting"?i18n("бэкенд ещё запускается, повторите позже"):i18n("сервер недоступен, повторите"),
    NOT_REVERTIBLE:e?.problem?.params?.reason==="notOwn"?i18n("это операция другого пользователя: отменить и повторить можно только свои"):e?.problem?.params?.reason==="notLast"?i18n("можно откатить только последнюю операцию"):i18n("откатить нельзя. Срок истёк, или операция уже откачена"),
    // Прототип 124: имя из дерева уходит по «Применить» шагом операции — отказ по полю имени тем же текстом, что у дерева в index.html
    NOT_SUPPORTED:/\/(properties\/)?short$/.test(e?.problem?.field||"")?i18n("Сервер не меняет короткое имя этого объекта"):/\/name$/.test(e?.problem?.field||"")?i18n("Сервер не меняет имя этого объекта"):e?.problem?.params?.reason==="folders"||e?.params?.reason==="folders"?i18n("откат не действует на папки. Консоль не вернёт состав папки"):e?.problem?.params?.issue?i18n("Система этого не исполняет"):i18n("этого не вернуть"),
  }[code]||(e?.status===0||!code?i18n("сервер не ответил"):`${i18n("ошибка")}: ${code}`);
}
// 403 словами: правило называет чужое (params.target — {uid} или область {area, uid}), команде или пути объекта не
// хватает уровня класса (params.right {class?, level}) — называется класс и уровень, с которого право есть
function permText(p){
  if(p.target){
    const t=p.target,id=t.uid||t.id,name=t.area==="domain"?domainById(id)&&locName(domainById(id)):t.area==="folder"?folderById(id)&&locName(folderById(id)):t.area==="server"?servers.find(x=>x.id===id)&&locName(servers.find(x=>x.id===id)):locName(find(id)?.n);
    return`${i18n("Нет прав на объекты в правиле")}: «${name||id}»`;
  }
  if(p.right?.level){
    const cls=p.right.class||accClassOfUnit(p.uid||p.unit||sel),row=cls&&ACC_DEFS.find(d=>d[2]===cls);
    return`${i18n("Нет права")}: ${row?`«${i18n(row[1])}»`:cls?`«${cls}»`:i18n("уровень")} — ${i18n("нужен уровень")} «${cls?accLv(cls,p.right.level):p.right.level}» ${i18n("или выше")}`;
  }
  return i18n("Нет прав на это действие");
}
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({discAdd,discAll,discFind,discPick,folderAdd,formAllSet,kindAct,pluginAddOpen,pluginWizServer,schemaAddOpen,
  schemaCreate,schemaWizKind,schemaWizName,trkMapToggle,trkSrcToggle,unitAct,unitActConfirm});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,dirtySet,domainFilter,i18n,locName,lu,onEv,onReg,open,profileDeclared,searchMatchCache,sel,selFolder,
  selFolderSet,selSet,tabSet,treeMatchCache,treeSel,treeSelVer} from "./boot.js";
import {ACS_TYPES,API,archNode,can,canAdd,canWrite,cardFn,cardMissing,cardText,detSchemaGot,DEV_FLD,DEV_FLD_API,
  devNode,domains,domNode,folderNode,handOf,handScreen,handScreenOf,hasStreams,hwApplyUnit,hwStreamsRead,hwVer,
  INFRA_SCREENS,isOpReply,isSchemaKind,isSchemaNode,kindActionOn,kindCan,KINDS,kindsChanged,kindText,LIM,nodeKind,
  nodeToUnit,opRun,opSettle,PROFILES_KNOWN,propLabel,rowTrim,schemaErrRaw,schemaErrs,schemaFormHtml,schemaNode,
  schemaOf,schemaTabs,SCREEN_OF_PROFILE,SERVER_DISKS,servers,SF_GROUP,SF_MAIN,sfChanged,sfDefaults,sfEntries,
  sfErrText,sfFieldHtml,sfGroup,sfPointer,sfReadOnly,sfSubForm,sfSubGet,sfTab,sfText,srvNode,SVC_TYPES,TB,textOf,
  unitFullApply,unitFullGet,unitNode,unitRec,unitsAll,unitsByIds,volNode} from "./data-kinds.js";
import {bridgeOnEvent,suiErrors,suiFrame,suiOn} from "./subsystem-pages.js";
import {accPolicy,accPolicyLoad,appLoad,arch,archById,archCamIds,archSpec,DEVICE_DOMAIN,devicePool,flatFolders,fmtTb,
  folderById,folderParent,folderPath,folders,lnkLoad,nodeDomainId,SERVER_DOMAIN,SERVER_GPU,serverCameras,srvLic,
  srvLicLoad,srvLicSoon,walkFolders} from "./system-model.js";
import {AUTO_KINDS,AUTO_PEND,autoEvent,autoLoad,cam,domainOf,find,hwIdxAdd,hwIdxAddArch,hwIdxAddFolder,hwIdxAddVol,
  hwIdxDrop,IDX_KEYS,isUnallocated,kids,path,remakeAcfa,srv,takeServer,unallocDomainOf,walk,
  walkAll} from "./automation-server.js";
import {CARD_SKIP,cardBase,cardBaseSet,cardClone,cardDiff,cardDraft,cardDraftSet,cardFldVal,cardFolders,
  cardSetFolders,domainById,DRAFT_KEY,draftFor,draftGoneAfter,draftKeepAfter,draftKeepBefore,draftLive,draftOwn,
  editVal,hwReloading,hwReloadingSet,TAB_DRAFT} from "./drafts.js";
import {ioChFresh} from "./net-poll.js";
import {askConfirm,escHtml,jumpToNode,qval,toast} from "./nav-toasts.js";
import {archEnsure,folderEnsure,fs,renderTreeFlush,renderTreeSoon,streamClientSet,treeChanged,treeNeed,treeReset,
  volsDone,watchLastSet,watchMissed,watchMissedSet,watchOpened,watchSoon} from "./tree.js";
import {tctxItem} from "./tree-menu.js";
import {card} from "./export-template.js";
import {discOnEvent,found,foundSeededSet,vis} from "./tree-slices.js";
import {gear,tabKeep,tabMemKey} from "./card-tabs.js";
import {plural,resetPage} from "./pager.js";
import {listBodyHtml,listCard,listFound,listQ} from "./tables.js";
import {discLoad,discRead,drvEveryProps,drvGroupOf,drvOn,drvSolve,drvValText,ipsRgText,tctxWhy} from "./devices.js";
import {detKindText,fl,flCntDrop,MOVE_LAND_MS} from "./folders.js";
import {dw,DW_KINDS,dwKindOf,isSubdetKind} from "./detectors.js";
import {djLive,djStreamLost} from "./det-journal.js";
import {expOnEvent,ioKidKeep,liveFeedRead,liveJournal,lv,spkFilesCount,spkFilesDiffText,spkSrvVal,
  viewEntity} from "./video.js";
import {ruleDraftSet,SCEN,scenLoad} from "./rules.js";
import {umOverlapProblem} from "./schedules-modes.js";
import {ACC_DEFS,accApplying,accClassOfUnit,accFlash,accKeys,accKeysLoad,accLast,accLoad,accLv,accRefresh,accShown,
  accVer,flashKeepFor} from "./access-roles.js";
import {kbErrText,kbPlanRows} from "./system-pages.js";
import {devErrSentence} from "./found-filter.js";
import {edgeOnEvent,ipsrvCameras,rwReload} from "./storage.js";
import {paint,paintTreeSoon} from "./paint.js";
import {busyHit,busyIds} from "./shell.js";
import {closeBulkModal,openBulkModal} from "./bulk-ops.js";
import {bq,promptClock,promptEvent,promptsDrop,promptsLoad} from "./assistant.js";
import {apiVal,cardApiItems,HW_NOT_DEVICE,keyToApi,opKey,opOnEvent} from "./queue.js";
export {actd,actdSet,apiOnEvent,apiReload,apiReloadSet,archAdd,archServerTouched,baseChanged,baseFormHtml,
  baseHeadHtml,baseNameHtml,baseSchemaOf,baseTabs,cardFormAll,cardKeepAfter,cardKeepBefore,cardKeepNode,DET_SHEET_RO,
  detSheetLeadHtml,detUnitSchema,devicesCreate,devicesMutate,discAction,discAdd,discAddable,discAddBtn,discAll,
  discBody,discBusyTip,discFind,discFindBtn,discKey,discKid,discLanding,discMarked,discOff,discoverHtml,discPick,
  discQKey,discReset,discRow,discSt,discSync,discText,discTok,draftKidMeta,draftKidSet,draftKidSnaps,draftRowSet,
  draftSnapKid,draftSrvSet,folderAdd,folderChange,folderClear,folderRelocate,folderSetItems,FORM_ALL_KEY,
  FORM_BACK_WHY,formAllByKind,formAllCtxItem,formAllSave,formAllSet,handScreenFields,hasAllForm,hasBaseForm,
  HW_EVENT_OLD,hwAddFound,hwAddQ,hwAddQSet,hwAddRow,hwAddUnits,hwApplyArchive,hwApplyDevice,hwApplyDomain,
  hwApplyFolder,hwApplyServer,hwApplyVolume,hwCachedIds,hwDone,hwEnsure,hwEventDevice,hwEventKind,hwFill,hwFolderIds,
  hwFresh,hwFull,hwFullAll,hwFullBusy,hwLoad,hwPending,hwPut,hwRead,hwReadAt,hwReadAtSet,hwReload,hwReloadSoon,
  hwReloadT,hwRemoveDevice,hwRemoveFolder,hwReparent,hwRowsDrop,hwRowsDropped,hwTotal,hwTouched,KEEP_ARCH,KEEP_NONE,
  KEEP_ROW,KEEP_SERVER,KEPT_WAIT,keptNote,KIND_PROFILES,kindAct,kindActionsHtml,kindExtraProps,kindFieldAbsent,
  kindFieldOff,kindFieldOffCalc,kindHasBase,kindNewerProps,nodeCreate,nodeExtraProps,nodeFieldOff,nodeNewerProps,
  ownDraftRows,permText,pfa,pfw,pluginAddOpen,pluginDomainOk,pluginKindsUnder,pluginLoad,pluginPaint,pluginServersOf,
  pluginTitle,pluginWizServer,problemKept,problemText,profHideApply,profHideCompute,profHideKey,profHidePass,
  profHideRefresh,profHideSet,PROFILE_ABSENT,PROFILE_ABSENT_ANY,profileKnown,profileMissing,profileNewerProps,
  profileProps,profileScreenProps,profileServerNewer,profileServerOlder,profileStatusProps,profileVer,profileVerCmp,
  profKnownMap,schemaAddBtn,schemaAddOpen,schemaCreate,schemaDiff,schemaDiffX,schemaKindsUnder,schemaRootBtn,
  schemaSearchText,schemaValidate,schemaWizardHtml,schemaWizKind,schemaWizName,schemaWizRepaint,screenCoverage,
  sfEmpty,swd,swdSchema,treeHidQ,treeHidQUp,treeKeepIds,treeKeepQ,treeKeepSig,TRK_FACE,TRK_KIND,TRK_MAP,TRK_ST,
  TRK_TIP,trkCacheFor,trkCamOfSrc,trkCamsEnsure,trkCamStore,trkCardId,trkDetProps,trkEvent,trkGone,trkLoading,
  trkMapCams,trkMapsEnsure,trkMapsHtml,trkMapsOf,trkMapStore,trkMapText,trkMapToggle,trkRecog,trkRows,trkSourcesHtml,
  trkSrcLoad,trkSrcSet,trkSrcToggle,unitAbsentMeta,unitAct,unitActConfirm,unitActDesc,unitActForm,unitActFormHtml,
  unitActionsHtml,unitActRun,unitActStart,unitActWho,unitFieldAbsentOff,unitProps,volAdd,volFormatEnd,volFormatting,
  xpropsEnsure,xpropsServer,xpropsVals};
