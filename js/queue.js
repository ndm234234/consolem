// ── Очередь на сервере ─────────────────────────────────────────────────────
// План карточки устройства уходит на сервер одной операцией (POST /operations):
// шаги выполняет сервер, ход приходит в поток событий, «Отменить оставшееся»,
// «Повторить неудачные» и «Отменить» — запросы к операции (паузы нет). Очередь
// в шапке и окно хода те же, что у очереди в браузере; правка выборки пока идёт
// очередью в браузере (этап «Групповые операции»).
// Что уходит правкой и созданием: свойства схем видов, кроме readOnly (kindsApply). Системе без /kinds — схемы *Patch контракта
const patchOf=name=>new Set(Object.keys(window.CONSOLEM_OPENAPI?.components?.schemas?.[name]?.properties||{}));
const DEVICE_PATCH=patchOf("DevicePatch");
const HW_NOT_DEVICE=new Set(["domain","server","unalloc","folder","archive","vol","gpu","found","fdev","nofolder","norec"]);
function isApiDevice(n){return!!n&&!typeIn(n,HW_NOT_DEVICE)&&hwVer.has(n.id)}
const SERVER_PATCH=patchOf("ServerPatch");
const DOMAIN_PATCH=patchOf("DomainPatch");
const ARCHIVE_PATCH=patchOf("ArchivePatch");
const VOLUME_PATCH=patchOf("VolumePatch");
// Групповая правка сервера, домена, хранилища, тома — только имя (шаблон имён)
const HW_PATCH={server:SERVER_PATCH,domain:DOMAIN_PATCH,archive:ARCHIVE_PATCH,vol:VOLUME_PATCH};
function hwKeyToApi(n,k,v){return k==="name"&&HW_PATCH[n.type]?.has(k)?{name:String(v??"").trim()}:null}
// Поле хранилища и тома в кэше → в API
const ARCH_API={days:"retentionDays",enc:"encrypted"};
const VOL_API={size:"sizeBytes",user:"login",pass:"password"};
function volFieldToApi(k,v){
  const f=VOL_API[k]||k;
  if(!VOLUME_PATCH.has(f))return null;
  if(f==="enabled")return{enabled:v!==false};
  if(f==="writeStopped")return{writeStopped:v===true};
  if(f==="sizeBytes")return{sizeBytes:Math.round(sizeTb(v)*TB)};
  return{[f]:v===undefined?null:f==="port"?apiVal("port",v):v};
}
// Тома в черновике хранилища — по одному шагу на том; добавленный или убранный
// том так не выразить
function volsToItems(from,to){
  const was=new Map((from||[]).map(x=>[x.id,x]));
  if((from||[]).length!==(to||[]).length||(to||[]).some(x=>!was.has(x.id)))return null;
  const items=[];
  for(const x of to){
    const o=was.get(x.id),set={};
    for(const k of new Set([...Object.keys(x),...Object.keys(o)])){
      if(JSON.stringify(x[k])===JSON.stringify(o[k]))continue;
      const one=volFieldToApi(k,x[k]);if(!one)return null;
      Object.assign(set,one);
    }
    if(Object.keys(set).length)items.push({targetId:x.id,set});
  }
  return items;
}
// Объект, изменения которого уходят операцией: устройство, сервер, домен
function isApiTarget(n){return isApiDevice(n)||(!!n&&typeIn(n,["server","domain","archive","vol"])&&hwVer.has(n.id))}
// Строка плана сервера или домена → изменение; null — не выразить через API
function srvRowToApi(n,r){
  // Прототип 124: имя хранилища и тома из дерева лежит в черновике полем «Имя» — шаг операции, а не правка кэша
  if((n.type==="archive"||n.type==="vol")&&r.fld&&r.prop==="name")return{name:String(r.to??"").trim()};
  if(n.type==="archive"&&r.key==="recordMode")return{recordMode:r.to||null};
  if(n.type==="vol")return r.key?volFieldToApi(r.key,r.to):null;
  if(n.type==="archive"){
    if(!r.key)return null;
    const k=ARCH_API[r.key]||r.key;
    if(k==="admits")return{admits:r.to!==false};
    return ARCHIVE_PATCH.has(k)?{[k]:k==="retentionDays"?apiVal("port",r.to):r.to}:null;
  }
  if(handOf(n,"domain")){
    if(!r.edit||!DOMAIN_PATCH.has(r.prop))return null;
    return{[r.prop]:String(r.to??"").trim()};
  }
  if(r.fld){
    const k=r.prop||SRV_FLD_API[r.fld];
    if(!k||!SERVER_PATCH.has(k))return null;
    let v=String(r.to??"").trim();
    if(k==="role")v=ROLE_CODE[v]||v;
    if(k==="portRangeSize")return{[k]:Number(v)};
    // Пустой интерфейс и пустой публичный IP — null: «все интерфейсы», «внешнего адреса нет»
    if(k==="networkInterface"||k==="publicIp")return{[k]:v===""?null:v};
    return{[k]:k==="port"?apiVal("port",v):v};
  }
  return r.key&&SERVER_PATCH.has(r.key)?{[r.key]:r.to??null}:null;
}
function apiVal(k,v){
  if(v===undefined||v===null)return null;
  if(k==="lat"||k==="lon"||k==="azimuth"||DEV_NUM.has(k)){const s=String(v).trim();if(s==="")return null;const x=Number(s);return Number.isNaN(x)?s:x}
  return v;
}
// Строка плана карточки → изменение устройства; null — строку не выразить через API
function fldToApi(label,prop,v){
  const k=prop?(DEV_API[prop]||prop):DEV_FLD_API[label]||null;
  // Пароль камеры (блок «Подключение»): в API — password, только на запись; пустое поле снимает пароль
  if(prop==="pass")return{password:v===""||v==null?null:v};
  if(!k||!DEVICE_PATCH.has(k))return null;
  if(k==="mode")return{mode:EMAIL_MODE_CODE[v]||v||null};
  return{[k]:apiVal(k,typeof v==="string"&&!DEV_NUM.has(k)&&k!=="lat"&&k!=="lon"&&k!=="azimuth"?v.trim():v)};
}
// Поля детектора в карточке: у детектора — его собственные, у камеры (вкладка
// «Детекторы») — выбранного в списке детектора
const DET_FLD={"Тип":"kind","Чувствительность":"sens","Имя детектора":"name","Поток":"stream","Настройки детектора":"params"};
function cardFldTarget(n,r){
  if(!DET_FLD[r.fld])return null;
  if(handOf(n,"det"))return n;
  if(!handCam(n))return null;
  const ds=camDetectors(n);return ds.find(d=>d.id===detSel)||ds[0]||null;
}
function keyToApi(node,key,v){
  if(key==="enabled")return{enabled:v!==false};
  if(handOf(node,"eventsrc")&&POS_PROTO_KEYS.has(key))return posProtoSet(node);
  if(key==="size")return{sizeBytes:v===undefined?null:Math.round(sizeTb(v)*TB)};
  if(key==="kind"&&handOf(node,"det"))return{detectorKind:v===undefined?null:DET_KIND_CODE[v]||v};
  if(key==="sens")return{sensitivity:apiVal("sensitivity",v)};
  if(key==="archx")return{extraArchives:v===undefined?null:v.filter(x=>!x.ro).map(x=>({archiveId:x.arch,recordMode:x.rec??null,stream:x.stream??null,...(x.labels?.length?{labels:x.labels}:{}),...(x.rec==="replica"?{replicaFrom:x.replicaFrom??null,...(x.replicaOnDemand?{replicaOnDemand:true}:{})}:{}),...(x.retentionDays!=null?{retentionDays:x.retentionDays}:{}),...(x.minDepthDays!=null?{minDepthDays:x.minDepthDays}:{}),...(x.pre!=null?{preRecordSec:x.pre}:{}),...(x.decimation!=null?{decimation:x.decimation}:{})}))};
  if(key==="mode"&&handOf(node,"email"))return{mode:v===undefined?null:EMAIL_MODE_CODE[v]||v};
  if(key==="pass")return{password:v===undefined?null:v};
  if(key==="norm")return{norm:v===undefined?null:NORM_CODE[v]||v};
  const k=DEV_API[key]||key;
  if(!DEVICE_PATCH.has(k))return null;
  return{[k]:apiVal(k,v)};
}
// Шаги операции «Применить»: строки карточки, затем шаги моста страницы (r.bridge) — в конце, без проверок строк карточки
let cardApiItems=function(n,d){
  const own=d.filter(r=>!r.bridge),br=bridgeApiItems(d);
  if(!br.length)return cardApiItemsOwn(n,d);
  const items=own.length?cardApiItemsOwn(n,own):[];
  return items?[...items,...br]:null;
};
function cardApiItemsSet(f){return cardApiItems=f}
// Строки плана с общим merge (кнопки пульта) — один шаг операции: сервер проверяет карту целиком, и обмен кнопками
// не застревает на половине. Ход шага приходит первой из этих строк (ведущей), остальные берут её итог (apiOps)
function planMergeLead(r,d){
  return r.merge?d.find(x=>x.merge===r.merge&&x.schemaProp===r.schemaProp&&(x.node||null)===(r.node||null))||r:r;
}
function cardApiItemsOwn(n,d){
  // Прототип 124: имя папки из дерева лежит в черновике полем «Имя» — шаг patch операции, как у объекта формы по схеме
  if(handOf(n,"folder")&&hwVer.has(n.id)){
    const items=[];
    for(const r of d){if(r.node&&r.node!==n||!(r.fld&&r.prop==="name"))return null;items.push({uid:n.id,patch:{name:String(r.to??"").trim()}})}
    return items;
  }
  if(!isApiTarget(n))return null;
  const items=[];
  // Строки с общим merge — одна строка: значение — карта всех строк
  d=d.flatMap(r=>planMergeLead(r,d)!==r?[]:r.merge?[{...r,to:Object.assign({},...d.filter(x=>planMergeLead(x,d)===r).map(x=>x.to||{}))}]:[r]);
  if(isSchemaNode(n)){
    // Шаг на строку плана (строки с общим merge — один шаг): ход операции идёт по номерам шагов
    for(const r of d){
      if(r.node&&r.node!==n)return null;
      if(r.folders)items.push({uid:n.id,folders:r.folders});
      else if(r.schemaProp)items.push({uid:n.id,patch:{properties:{[r.schemaProp]:r.to===undefined?null:r.to}}});
      else if(r.key==="name")items.push({uid:n.id,patch:{name:String(r.to??"").trim()}});
      else return null;
    }
    return items;
  }
  // Поля ещё не созданного детектора идут вместе с ним, шагом create
  d.filter(r=>r.fld&&DET_FLD[r.fld]).forEach(r=>{const x=cardFldTarget(r.node||n,r);if(x&&!hwVer.has(x.id))x[DET_FLD[r.fld]]=r.to});
  const xp=r=>({uid:(r.node||n).id,patch:{properties:{[r.schemaProp]:r.to===undefined?null:r.to}}});
  if(!isApiDevice(n)){
    for(const r of d){
      // камеры из черновика хранилища или сервера — шаги той же операции
      if(r.node&&r.node!==n&&cardDraft?.cams?.has(r.node.id)&&isApiDevice(r.node)){
        if(r.add){items.push({targetId:r.node.id,create:nodeCreate(r.add)});continue}
        const set=keyToApi(r.node,r.key,r.to);if(!set)return null;
        items.push({targetId:r.node.id,set});continue;
      }
      if(r.node&&r.node!==n)return null;
      if(r.schemaProp){items.push(xp(r));continue}
      {const it=cardFn(n,"plan.item")?.(n,r);if(it){items.push(it);continue}}
      if(n.type==="archive"&&r.volAdd){const{id,archId,name,_unit,_new,...p}=r.volAdd;items.push({uid:n.id,createUnit:volToUnit(volSpec(n,p),nodeKind(n))});continue}
      if(n.type==="archive"&&r.key==="vols"){const vs=volsToItems(r.from,r.to);if(!vs)return null;items.push(...vs);continue}
      const set=srvRowToApi(n,r);if(!set)return null;
      items.push({targetId:n.id,set});
    }
    return items;
  }
  for(const r of d){
    if(r.edit)return null;
    const target=r.node||n;if(!isApiDevice(target))return null;
    if(r.schemaProp){items.push(xp(r));continue}
    if(r.add){items.push({targetId:target.id,create:nodeCreate(r.add)});continue}
    if(r.folders){items.push({targetId:(r.node||n).id,folderIds:r.folders});continue}
    if(r.moveTo){items.push({uid:target.id,move:r.moveTo});continue}
    const det=r.fld?cardFldTarget(target,r):null;
    if(det){if(!isApiDevice(det))continue;items.push({targetId:det.id,set:keyToApi(det,DET_FLD[r.fld],r.to)});continue}
    const set=r.fld?fldToApi(r.fld,r.prop,r.to):keyToApi(target,r.key,r.to);
    if(!set)return null;
    items.push({targetId:target.id,set});
  }
  return items;
}
let opKeySeq=0;
const opKey=()=>`ui-${Date.now().toString(36)}-${++opKeySeq}`;
// События операции, которая ещё не вернулась из POST: по сети они могут обогнать ответ
let opEarly=[];
// Кто ждёт конца операции, которую очередь не показывает (откат по «Отменить»)
const opWait=new Map();
// Шаг с o.call — отдельный запрос (не шаг операции): очередь выполняет такие шаги по одному до операции, итог каждого — в
// его строке. Очередь занята с первого шага, поэтому другая операция не начнётся между ними. call=null — операции нет.
// Шаг с o.call и o.late — после операции и только когда она прошла целиком (queueFinish): правило детектора
let apiQueue=function(steps,title,opts,call,apiOps,noopOps){
  startQueue(steps,title,Object.assign({},opts,{api:"pending"}));
  const q=bq;if(!q||q.api!=="pending")return;
  q.apiCall=call;
  if(noopOps&&noopOps.length){
    // Шаг без правки (значение уже такое) — выполнен; шаг, который сервер не принял бы (o.refuse), — отказ без запроса
    noopOps.forEach(lead=>[lead,...(lead.also||[])].forEach(o=>{if(lead.refuse){o.refuse=lead.refuse;o.state="fail";o.msg=lead.refuse;q.fail++}else{o.state="ok";o.msg="";q.ok++}o.done=true;q.done++}));
    q.steps.forEach(s=>s.ops.forEach(x=>{if(x.state==="run")x.state="wait"}));
    const nx=queueNext();if(nx){nx.o.state="run";q.cur=nx.s.label}
    renderRailStatus();renderTree();
  }
  q.apiOps=apiOps||steps.flatMap(s=>s.ops);
  const callOps=steps.flatMap(s=>s.ops).filter(o=>o.call&&!o.done&&!o.late);
  if(callOps.length||!call){
    (async()=>{
      for(const o of callOps){
        if(q.cancelled)break;
        o.state="run";renderRailStatus();syncQueueModal();
        try{await o.call();o.state="ok";o.msg="";q.ok++}catch(e){o.state="fail";o.msg=problemText(e,o.n);q.fail++}
        o.done=true;q.done++;renderRailStatus();syncQueueModal();
      }
      if(opts?.afterCalls)await opts.afterCalls().catch(()=>{});
      if(!call||q.cancelled){q.api=null;if(bq===q)queueFinish();return}
      const nx=queueNext();if(nx){nx.o.state="run";q.cur=nx.s.label}
      apiQueueCall(q,call);
    })();
    return;
  }
  apiQueueCall(q,call);
};
function apiQueueSet(f){return apiQueue=f}
function apiQueueCall(q,call){
  opEarly=[];
  call().then(op=>{q.api=op.id;const early=opEarly;opEarly=[];early.forEach(opOnEvent);if(q.cancelled&&!q.finished&&bq===q)apiQueueOp("cancel").catch(e=>toast(problemText(e)))}).catch(e=>{
    // Сервер не принял операцию целиком (план устарел, объект занят, ошибка в поле): ни один шаг не выполнен
    const msg=foundAttachText(e)||problemText(e);q.apiErr=e;
    // Шаг после операции (o.late) не начинался: он «отменён до выполнения», а не провален с ошибкой операции
    q.steps.forEach(s=>s.ops.forEach(o=>{if(o.done)return;if(o.late){o.state="cancel";o.msg=i18n("отменено до выполнения")}else{o.state="fail";o.msg=msg;q.fail++}o.done=true;q.done++}));
    if(bq===q)queueFinish();
  });
}
const opTouched=new Set();
function opOnEvent(m){
  lnkOnEvent(m);
  if(m.type==="operation.progress"&&m.payload?.item?.targetId)opTouched.add(m.payload.item.targetId);
  if(m.type==="operation.finished"&&opTouched.size){const ids=[...opTouched];opTouched.clear();hwTouched(ids)}
  const w=opWait.get(m.entityId);
  if(m.type==="operation.finished"&&app==="log"&&logFilt==="ops")logOpsLoad();
  if(w&&m.type==="operation.finished"){opWait.delete(m.entityId);w(m.payload);return}
  if(!bq)return;
  if(bq.api==="pending"){opEarly.push(m);return}
  if(bq.api!==m.entityId)return;
  // Своя операция кончилась: перечитать серверы, где она поменяла место на дисках (чужая операция список не трогает)
  if(m.type==="operation.finished")volSrvRefresh();
  const ops=bq.apiOps||bq.steps.flatMap(s=>s.ops);
  if(m.type==="operation.progress"){
    const it=m.payload.item,o=ops[it.index];if(!o||o.done)return;
    // Правила, которые шаг создал или оставил без цели (OperationItem.rules, контракт 0.48.0), — в блок «Правила» отчёта
    if(it.rules?.length)(bq.rules||(bq.rules=[])).push(...it.rules);
    // Шаг create создал устройство — в кэш, как только сервер его отдаст
    // Выбранный в карточке новый детектор остаётся выбранным и под id сервера
    if(it.createdId)API.get(`/units/${it.createdId}`).then(u=>{hwAddUnits([u]);if(o.tempId&&detSel===o.tempId){detSelSet(u.uid);if(app==="hw")gear()}if(o.dwTemp&&dw.subSel===o.dwTemp){dw.subSel=u.uid;if(app==="hw")gear()}renderTreeSoon()}).catch(()=>{});
    if(it.state==="ok"){o.state="ok";o.msg="";bq.ok++}
    else if(problemKept(it)){o.state="ok";o.kept=true;o.msg=i18n("Принято, применится");bq.ok++;keptNote(it.targetId)}
    else{o.state="fail";o.msg=foundAttachText({field:it.field||it.params?.field,params:it.params})||problemText(it.code,o.n);bq.fail++}
    o.done=true;bq.done++;
    // Строки того же шага (кнопки пульта одной правкой): итог шага — и у них
    (o.also||[]).filter(x=>!x.done).forEach(x=>{Object.assign(x,{state:o.state,msg:o.msg,kept:o.kept,done:true});if(o.state==="ok")bq.ok++;else bq.fail++;bq.done++});
    const nx=ops.find(x=>!x.done);if(nx)nx.state="run";
    bq.steps.forEach(s=>s.ops.forEach(x=>{if(x.state==="run"&&x!==nx)x.state=x.done?x.state:"wait"}));
    bq.cur=bq.steps.find(s=>s.ops.some(x=>!x.done))?.label||"";
    treeMatchCache.clear();searchMatchCache.clear();
    renderTreeSoon();renderRailStatus();syncQueueModal();
  }else if(m.type==="operation.finished")queueFinish();
}
function apiQueueOp(path){return API.post(`/operations/${bq.api}/${path}`)}
function startQueue(steps,title,opts){
  if(bq&&!bq.finished){toast("Групповая операция уже выполняется");return}
  const total=steps.reduce((s,x)=>s+x.ops.filter(o=>!o.done).length,0);
  bqSet({steps,title,total,done:0,ok:0,fail:0,skipped:steps.reduce((s,x)=>s+x.ops.filter(o=>o.done).length,0),cancelled:false,finished:false,cur:"",started:Date.now(),undo:!!opts?.undo,quiet:!!opts?.undo,api:opts?.api||null,afterOk:opts?.afterOk||null,afterBad:opts?.afterBad||null});
  // Открытая карточка занятого объекта показывает пометку и закрывает «Показать план»
  if(sel&&busyIds().has(sel)&&(app==="hw"||app==="dev"||app==="srvs"))gear();
  if(bq.api){const o=queueNext();if(o){o.o.state="run";bq.cur=o.s.label}renderRailStatus();renderTree();return}
  renderRailStatus();renderTree();
  queueTick();
}
function queueNext(){
  if(!bq)return null;
  for(const s of bq.steps){const o=s.ops.find(x=>!x.done);if(o)return{s,o}}
  return null;
}
function queueTick(){
  ruleIdxDrop();
  clearTimeout(bqTimer);bqTimerSet(null);
  if(!bq||bq.finished)return;
  const nx=queueNext();
  if(!nx||bq.cancelled){queueFinish();return}
  const{s,o}=nx;
  bq.cur=s.label;
  o.state="run";renderRailStatus();syncQueueModal();
  bqTimerSet(setTimeout(()=>{
    if(!bq)return;
    const fail=opFail(o.n,o.kind);
    if(fail&&!(o.retry&&fail.transient&&Math.random()<0.7)){o.state="fail";o.msg=fail.msg;o.transient=!!fail.transient;bq.fail++}
    else{try{o.run()}catch(e){}o.state="ok";o.msg="";bq.ok++}
    o.done=true;bq.done++;
    treeMatchCache.clear();searchMatchCache.clear();
    renderTreeSoon();renderRailStatus();syncQueueModal();
    queueTick();
  },90+Math.random()*140));
}
function queueCancel(){
  if(!bq||bq.finished)return;
  // Операция уже прошла, идут шаги после неё (o.late): отменять на сервере нечего — оставшиеся шаги не начнутся
  if(bq.lateRun){bq.cancelled=true;syncQueueModal();return}
  // Пока сервер не принял операцию, отмена запоминается и уходит, как только придёт её id
  if(bq.api){bq.cancelled=true;if(bq.api!=="pending")apiQueueOp("cancel").catch(e=>toast(problemText(e)));return}
  bq.cancelled=true;queueTick()}
function queueFinish(){
  // Пока идут шаги после операции, повтор события «операция закончилась» (переподключение потока) очередь не закрывает
  if(!bq||bq.lateBusy)return;
  // Шаги после операции (o.late): операция прошла целиком — они идут по одному, потом конец очереди. Не прошла — они
  // остаются невыполненными и ниже получают «отменено до выполнения»
  const lq=bq,late=lq.steps.flatMap(s=>s.ops).filter(o=>o.late&&o.call&&!o.done);
  if(late.length&&!lq.lateRun){
    lq.lateRun=true;
    if(!lq.fail&&!lq.cancelled&&!lq.apiErr&&lq.steps.every(s=>s.ops.every(o=>o.late||o.done))){
      lq.lateBusy=true;
      (async()=>{
        for(const o of late){
          if(lq.cancelled)break;
          o.state="run";lq.cur=lq.steps.find(s=>s.ops.includes(o))?.label||"";renderRailStatus();syncQueueModal();
          try{await o.call();o.state="ok";o.msg="";lq.ok++}catch(e){o.state="fail";o.msg=problemText(e,o.n);lq.fail++}
          o.done=true;lq.done++;renderRailStatus();syncQueueModal();
        }
        lq.lateBusy=false;
        if(bq===lq)queueFinish();
      })();
      return;
    }
  }
  bq.finished=true;bq.cur="";
  if(bq.api&&bq.api!=="pending"&&!bq.apiErr)queueRulesRead(bq);
  bq.steps.forEach(s=>s.ops.forEach(o=>{if(!o.done){o.done=true;o.state="cancel";o.msg=i18n("отменено до выполнения")}}));
  treeMatchCache.clear();searchMatchCache.clear();
  paint();renderRailStatus();
  // Своя страница подсистемы: итог «Применить» — странице (ответ сервера приходит позже, ниже ветки с return)
  suiQueueDone(bq);
  const bad=bq.fail+bq.steps.reduce((n,s)=>n+s.ops.filter(o=>o.state==="cancel").length,0);
  // Шаг после очереди (нейросеть детектора): только когда все шаги прошли
  if(bq.afterOk&&!bad){const f=bq.afterOk;bq.afterOk=null;f()}
  // Шаг после очереди с ошибками (правило записи шагом createRule): получает очередь, чтобы прочитать итог операции
  // Сервер не принял операцию целиком (api "pending") — шаги не выполнены, правил нет: шаг остаётся для повтора (retryFailed)
  if(bq.afterBad&&bad&&bq.api&&bq.api!=="pending"){const f=bq.afterBad;bq.afterBad=null;f(bq)}
  const kept=bq.steps.reduce((n,s)=>n+s.ops.filter(o=>o.kept).length,0);
  if(bad||kept>1||document.getElementById("bmodal")?.classList.contains("open")){openReport();return}
  // Принятое ещё не применено и откату не подлежит: «Применено» с «Отменить» здесь было бы неправдой
  if(kept){toast(i18n("Принято, применится"));return}
  const label=bq.steps.length===1?i18n(bq.steps[0].label):`${bq.ok} ${plural(bq.ok,"операция|операции|операций")}`;
  // «Отменить» операции на сервере — revertOperation: без неё уведомление без кнопки
  if(bq.undo&&bq.ok&&(!bq.api||can("revertOperation"))){
    const q=bq;
    toastAction("undo",`${i18n("Применено")}: ${label} · ${q.ok}`,i18n("Отменить"),()=>{
      // Откат на сервере — обратная операция: объекты возвращаются к «до»
      if(q.api){
        API.post(`/operations/${q.api}/revert`).then(op=>opFollow(op,p=>{
          if(bq===q)bqSet(null);
          treeMatchCache.clear();searchMatchCache.clear();renderRailStatus();paint();
          opRevertToast(op.id,p);
          q.afterUndo?.();   // отмена переноса: строка мигает на прежнем месте
        })).catch(e=>toast(problemText(e)));
        return;
      }
      let k=0;q.steps.forEach(s=>s.ops.forEach(o=>{if(o.state==="ok"&&o.undo){try{o.undo();k++}catch(e){}}}));
      treeMatchCache.clear();searchMatchCache.clear();
      if(bq===q)bqSet(null);
      renderRailStatus();paint();
      toast(`${i18n("Возвращено")}: ${k}`);
    },10000);
  }else toast(`${i18n("Применено")}: ${label}${bq.skipped?` · ${i18n("пропущено")}: ${bq.skipped}`:""}`);
}
// Блок «Правила» отчёта — из операции целиком (GET /operations/{id}, items[].rules): событие шага могло прийти до id операции
// или потеряться. Отчёт уже открыт — перерисовать
function queueRulesRead(q){
  API.get(`/operations/${encodeURIComponent(q.api)}`).then(op=>{
    const seen=new Set();
    q.rules=(op.items||[]).flatMap(it=>it.rules||[]).filter(x=>{const k=`${x.id}|${x.change}`;if(seen.has(k))return false;seen.add(k);return true});
    if(bq===q&&document.querySelector("#bmodal.open .bk-chips"))syncReport();
  }).catch(()=>{});
}
function queueDismiss(){if(bq&&bq.finished){bqSet(null);renderRailStatus()}}
function railStatusHtml(){
  if(!bq)return"";
  const pct=bq.total?Math.round(bq.done/bq.total*100):100;
  const bad=bq.fail+(bq.finished?bq.steps.reduce((n,s)=>n+s.ops.filter(o=>o.state==="cancel").length,0):0);
  // Одна строка: число слева постоянной ширины цифр, шаг справа с многоточием.
  const n=bq.finished?i18n("Готово"):`${bq.done} ${i18n("из")} ${bq.total}`;
  const t=bq.finished?(bad?`${bad} ${i18n("не ок")} · ${i18n("Отчёт")}`:i18n("Отчёт")):i18n(bq.cur||"…");
  const tip=`${i18n("Групповая операция")}: ${bq.title} — ${n}${bq.finished?"":` · ${t}`}`;
  return`<button type="button" class="rs-btn ${bq.finished?(bad?"bad":"ok"):""}" data-tip="${escHtml(tip)}" ${onEv("click",[bq.finished?"openReport":"openQueueModal"])}><span class="rs-l1"><span class="rs-n">${n}</span><span class="rs-l2">${escHtml(t)}</span></span><span class="rs-bar" aria-hidden="true"><i style="width:${pct}%"></i></span></button>${bq.finished?`<button type="button" class="rs-x" data-tip="${i18n("Скрыть")}" ${onEv("click",["queueDismiss"])}>${lu("x")}</button>`:""}`;
}
// Очередь живёт в шапке, справа от поиска, — и при показанном рельсе, и при
// спрятанном. В рельсе она стояла между разделами и меню пользователя, на
// 95 px переносила название шага на две-три строки и прыгала по высоте.
function renderRailStatus(){
  const hd=document.getElementById("hdStatus");if(!hd)return;
  if(!bq){hd.hidden=true;hd.innerHTML="";return}
  hd.hidden=false;hd.innerHTML=railStatusHtml();
}
function queueModalHtml(){
  if(!bq)return"";
  const rows=bq.steps.map((s,i)=>{
    const d=s.ops.filter(o=>o.done).length,f=s.ops.filter(o=>o.state==="fail").length,run=s.ops.some(o=>o.state==="run");
    const st=d===s.ops.length?(f?`<span class="bk-bad">${i18n("готово")}, ${f} ${i18n("не ок")}</span>`:`<span class="bk-ok">${i18n("готово")}</span>`):run?`<span class="bk-run">${i18n("выполняется")} ${d}/${s.ops.length}</span>`:`<span class="sub">${i18n("ожидает")}</span>`;
    return`<tr><td class="bk-num">${i+1}</td><td>${escHtml(i18n(s.label))}</td><td class="bk-num">${s.ops.length}</td><td>${st}</td></tr>`;
  }).join("");
  const pct=bq.total?Math.round(bq.done/bq.total*100):100;
  return`<div class="bk-prog"><div class="bk-prog-l"><b>${bq.finished?i18n("Выполнено"):i18n("Применяется")}</b> ${bq.done} ${i18n("из")} ${bq.total}${bq.cur?` · ${escHtml(i18n(bq.cur))}`:""}</div><div class="rs-bar big"><i style="width:${pct}%"></i></div></div>
    <table class="bk-table"><thead><tr><th>#</th><th>${i18n("Шаг")}</th><th>${i18n("Операций")}</th><th>${i18n("Состояние")}</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="sub" style="margin:10px 0 0">${i18n("Консоль не откатывает выполненные шаги. «Отменить оставшееся» останавливает только шаги, которые ещё не начались. Дерево помечает объекты операции, и их нельзя изменить. Другие части интерфейса работают.")}</p>`;
}
function openQueueModal(){
  if(!bq)return;
  if(bq.finished){openReport();return}
  openBulkModal(`${i18n("Групповая операция")}: ${bq.title}`,queueModalHtml(),queueFootHtml(),"bbox-wide bbox-queue");
}
function queueFootHtml(){
  if(!bq)return"";
  if(bq.finished)return`<button type="button" class="btn pri" ${onEv("click",["openReport"])}>${i18n("Открыть отчёт")}</button>`;
  // Операцию на сервере отменяет cancelOperation: система без неё отмену не предлагает
  return`${!bq.api||can("cancelOperation")?`<button type="button" class="btn" ${onEv("click",["queueCancel"])}>${i18n("Отменить оставшееся")}</button>`:""}<span class="tfoot-gap"></span><button type="button" class="btn" ${onEv("click",["closeBulkModal"])}>${i18n("Свернуть")}</button>`;
}
function syncQueueModal(){
  const m=document.getElementById("bmodal");
  if(!m?.classList.contains("open")||!m.querySelector(".bbox-queue"))return;
  document.getElementById("bmBody").innerHTML=queueModalHtml();
  document.getElementById("bmFoot").innerHTML=queueFootHtml();
}
let reportFilter="all";
function reportRows(){
  if(!bq)return[];
  const out=[];
  bq.steps.forEach(s=>s.ops.forEach(o=>out.push({step:s.label,o})));
  return out;
}
function reportMatch(r){return reportFilter==="all"||(reportFilter==="bad"?["fail","cancel","excl"].includes(r.o.state):reportFilter==="skip"?r.o.state==="skip":r.o.state==="ok")}
function reportFilterSet(k){reportFilter=k;syncReport()}
function reportModalHtml(){
  const all=reportRows();
  const cnt=k=>{const keep=reportFilter;reportFilter=k;const n=all.filter(reportMatch).length;reportFilter=keep;return n};
  const chips=[["all","Все"],["bad","Не удалось"],["skip","Пропущено"],["ok","Применено"]].map(([k,l])=>`<button type="button" class="stchip ${reportFilter===k?"on":""}" ${onEv("click",["reportFilterSet",k])}><span class="stchip-lab">${i18n(l)}</span><span class="stchip-cnt">${cnt(k)}</span></button>`).join("");
  const rows=all.filter(reportMatch).map(r=>{
    const o=r.o,n=o.n;
    const res={ok:`<span class="bk-ok">${lu("check",12)} ${i18n("применено")}</span>`,fail:`<span class="bk-bad">${lu("x",12)} ${i18n("не применено")}</span>`,skip:`<span class="bk-skip">— ${i18n("пропущено")}</span>`,excl:`<span class="bk-bad">${lu("x",12)} ${i18n("исключено")}</span>`,cancel:`<span class="bk-skip">— ${i18n("не выполнено")}</span>`}[o.state]||o.state;
    return`<tr><td><button type="button" class="lk" ${onEv("click",["closeBulkModal"],["pick",`${n.id}`])}>${escHtml(crumbTitle(n))}</button><div class="bk-hint">${escHtml(serverNameOf(n))}</div></td><td>${escHtml(i18n(r.step))}</td><td>${res}</td><td class="bk-note">${escHtml(o.msg||"")}</td></tr>`;
  }).join("")||`<tr><td colspan="4" class="empty">${i18n("Ничего нет")}</td></tr>`;
  return`<div class="bk-chips">${chips}</div><div class="bk-tbl-wrap"><table class="bk-table"><thead><tr><th>${i18n("Объект")}</th><th>${i18n("Шаг")}</th><th>${i18n("Результат")}</th><th>${i18n("Подробности")}</th></tr></thead><tbody>${rows}</tbody></table></div>${reportRulesHtml()}`;
}
// Блок «Правила» под таблицей шагов (F52): правила, которые операция создала, и правила, которые перестали работать,
// потому что шаг удалил их цель (OperationItem.rules). Правил нет — блока нет
function reportRulesHtml(){
  const list=bq?.rules||[];if(!list.length)return"";
  // removed (контракт 0.49.0) — сервер удалил своё правило записи по движению: правила больше нет, открыть нечего; значок — приглушённый
  const li=x=>{const bad=x.change==="broken",gone=x.change==="removed";
    return`<li data-report-rule="${escHtml(x.id)}" data-change="${escHtml(x.change)}"><span class="${bad?"bk-bad":gone?"bk-skip":"bk-ok"}">${lu(bad?"triangle-alert":gone?"minus":"plus",12)}</span><span class="bk-rule-t">${bridgeT(bad?"Перестали работать: «{имя}» — цель удалена":gone?"Удалено: «{имя}»":"Создано: «{имя}»",{имя:escHtml(x.name)})}</span>${gone?"":`<button type="button" class="lk" ${onEv("click",["closeBulkModal"],["ruleGoRule",`${x.id}`])}>${i18n("Открыть")}</button>`}</li>`};
  return`<section class="bk-rules" data-report-rules><h4>${i18n("Правила")}</h4><ul>${list.map(li).join("")}</ul></section>`;
}
function openReport(){
  if(!bq)return;
  reportFilter=bq.fail?"bad":"all";
  const bad=reportRows().filter(r=>r.o.state==="fail").length,again=reportRows().filter(r=>r.o.state==="fail"&&!r.o.refuse).length;
  openBulkModal(`${i18n("Отчёт")} · ${bq.title}: ${i18n("применено")} ${bq.ok}${bad?` · ${i18n("не удалось")} ${bad}`:""}${bq.skipped?` · ${i18n("пропущено")} ${bq.skipped}`:""}`,reportModalHtml(),
    `${again&&retryOk(bq)?`<button type="button" class="btn" ${onEv("click",["retryFailed"])}>${i18n("Повторить неудачные")} (${again})</button>`:""}<button type="button" class="btn" ${onEv("click",["showReportInTree"])}>${i18n("Показать в дереве")}</button><button type="button" class="btn" ${onEv("click",["saveReportCsv"])}>${i18n("Сохранить CSV")}</button><span class="tfoot-gap"></span><button type="button" class="btn pri" ${onEv("click",["closeBulkModal"])}>${i18n("Закрыть")}</button>`,"bbox-wide");
}
function syncReport(){const m=document.getElementById("bmodal");if(m?.classList.contains("open"))document.getElementById("bmBody").innerHTML=reportModalHtml()}
// «Повторить» есть, когда повтор может пройти: очередь браузера; операция, которую сервер не принял целиком (api "pending"), —
// консоль отправляет её заново; неудачные шаги операции на сервере — retryFailedOperation
function retryOk(q){return!q.api||(q.api==="pending"?!!q.apiCall:can("retryFailedOperation"))}
function retryFailed(){
  if(!bq||!retryOk(bq))return;
  const q0=bq;
  // Отказ без запроса (o.refuse: сервер поле не меняет) повтор не исправит — он не повторяется
  const copy=new Map();
  const steps=q0.steps.map(s=>({label:s.label,ops:s.ops.filter(o=>o.state==="fail"&&!o.refuse||o.late&&o.state==="cancel").map(o=>{const c={...o,state:"wait",done:false,msg:"",retry:true};copy.set(o,c);return c})})).filter(s=>s.ops.length);
  // Строки одного шага (op.also) идут за ведущей и в повторе: шаг операции — только у ведущей
  const also=new Set(q0.steps.flatMap(s=>s.ops).flatMap(o=>o.also||[]));
  copy.forEach(c=>{if(c.also)c.also=c.also.map(x=>copy.get(x)).filter(Boolean)});
  closeBulkModal();
  const title=q0.title,id=q0.api;
  // Шаги — в порядке шагов операции (q.apiOps): ход и итог повтора приходят по номеру шага
  const srv=(q0.apiOps||[]).filter(o=>copy.has(o)&&!o.call&&!also.has(o)).map(o=>copy.get(o));
  // Сервер не принял операцию целиком: ни один шаг не выполнен — та же операция заново, с новым ключом. Объект изменился
  // (VERSION_MISMATCH) — версия из ответа сервера (current) важнее версии плана (bump); сервер называет по одному объекту,
  // поэтому повтор идёт, пока он называет новый объект или новую версию
  const repost=async()=>{
    const bump={};let e=q0.apiErr;
    for(let i=0;i<200;i++){
      const cur=(e?.problem?.code||e?.code)==="VERSION_MISMATCH"?e.problem?.current:null;
      if(cur?.uid&&bump[cur.uid]!==cur.version){bump[cur.uid]=cur.version;if(hwVer.has(cur.uid)){hwApplyUnit(cur);hwVer.set(cur.uid,cur.version)}}
      else if(e!==q0.apiErr)throw e;
      try{return await q0.apiCall(bump)}catch(x){e=x}
    }
    throw e;
  };
  const call=!srv.length?null:id==="pending"?repost:id?()=>API.post(`/operations/${id}/retry-failed`):null;
  // Шаг после очереди, который отказ не дал выполнить (правило записи после операции, перенос), — после повтора без отказов.
  // Правила, которые консоль удалила (camRecRulesDrop), консоль создаёт заново: шаг createRule прошёл и сам не повторится
  // Отменённый шаг повтор не берёт: шаг после очереди (правило после операции) тогда не выполняется
  // Шаг после операции (o.late), который не начался, повтор берёт сам — он не мешает шагу после очереди
  const was=q0.steps.some(s=>s.ops.some(o=>o.state==="cancel"&&!o.late))?null:q0.afterOk,afterOk=()=>{was?.();Promise.resolve(q0.recDrop).then(rows=>{if(rows?.length)camRecRulesAfter(rows)})};
  const opts={afterOk,afterBad:id==="pending"?q0.afterBad:null};
  bqSet(null);
  if(id||[...copy.keys()].some(o=>o.call)){apiQueue(steps,title+` · ${i18n("повтор")}`,opts,call,srv);openQueueModal();return}
  startQueue(steps,title+` · ${i18n("повтор")}`,opts);
  openQueueModal();
}
function showReportInTree(){
  if(!bq)return;
  const ids=reportRows().filter(reportMatch).map(r=>r.o.n.id);
  closeBulkModal();
  treeSel.clear();ids.forEach(id=>{if(find(id))treeSel.add(id)});
  selModeSet(true);
  ids.forEach(id=>expandTo(id));
  afterSelChange(ids[0]);
}
function saveReportCsv(){
  const rows=[["Объект","Сервер","Шаг","Результат","Подробности"]];
  reportRows().forEach(r=>rows.push([locName(r.o.n),serverNameOf(r.o.n),r.step,r.o.state,r.o.msg||""]));
  downloadText("otchet.csv","﻿"+rows.map(r=>r.map(v=>`"${String(v).replace(/"/g,'""')}"`).join(";")).join("\n"),"text/csv");
}

// ── Отложенное удаление ───────────────────────────────────────────────────
// Удаление уходит на сервер, поэтому вместо undo — отсчёт: объекты помечены,
// в тосте «Отменить», пока курсор на тосте — отсчёт стоит.
const pendingDel=new Map();let pendingSeq=0,pendingTicker=null;
function pendingTickerSet(v){return pendingTicker=v}
function pendingSeqSet(v){return pendingSeq=v}
function pendingOf(id){for(const[k,p]of pendingDel)if(p.ids.includes(id))return p;return null}
function pendingDelHas(id){return!!pendingOf(id)}
function pendingLeft(p){return Math.max(0,Math.ceil((p.paused?p.left:p.deadline-Date.now())/1000))}
// Прототип 124: пока идёт отсчёт удаления, объект только для чтения — передумать можно только «Отменить»
function delRefuse(id){
  if(!pendingDelHas(id))return false;
  toast("Консоль удалит объект после отсчёта. Чтобы отменить, нажать «Отменить» в уведомлении");return true;
}
function pendDelNoteHtml(n){
  const p=pendingOf(n.id);if(!p)return"";
  const k=draftCount(n.id);
  return`<div class="nt bk-warn pend-del-note" role="status" data-pend-del><span>${i18n("Консоль удалит объект через")} <b class="pend-left" data-for="${escHtml(n.id)}">${pendingLeft(p)}${p.paused?" · "+i18n("пауза"):""}</b> ${i18n("с")}. ${i18n("Изменить объект нельзя")}.${k?` ${i18n("Неприменённые правки пропадут")}: ${k}.`:""}</span> <button type="button" class="btn s" ${onEv("click",["cancelDelete",p.key])}>${i18n("Отменить удаление")}</button></div>`;
}
function pendingLabel(id){const p=pendingOf(id);return p?`${i18n("удаляется")} · ${pendingLeft(p)}${p.paused?" · "+i18n("пауза"):""}`:""}
// Удалить вместе можно устройства, папки, хранилища и тома. Сервер не
// удаляют, а исключают из домена; домен удаляют по одному — с выбором, куда
// перенести содержимое. Об этом говорит подтверждение, а не молчаливый пропуск.
const DEL_SOLO=new Set(["server","domain"]);
function deleteSelected(only){
  closeTreeCtx();
  if(bulkBusyGuard())return;
  const src=Array.isArray(only)?only:[...treeSel];
  const all=src.filter(id=>{const f=find(id);return f&&canMultiPick(f.n)});
  const skipped=all.map(id=>find(id).n).filter(n=>typeIn(n,DEL_SOLO));
  const ids=all.filter(id=>{const n=find(id).n;return!typeIn(n,DEL_SOLO)&&canDeleteNode(n)});
  if(!ids.length){toast(skipped.length?"Серверы исключают из домена, а домены удаляют по одному, из их меню":all.length?"Эти записи создаёт сервер. Их нельзя удалить":"Нечего удалять");return}
  const idSet=new Set(ids);
  const roots=ids.filter(id=>{const n=find(id).n;if(n.type==="vol"&&idSet.has(n.archId))return false;return!path(id).slice(0,-1).some(x=>idSet.has(x.id))}).filter(id=>!pendingDelHas(id));
  // Последний том хранилища не удаляют и в группе: выбраны все живые тома — один остаётся
  const lastVols=[],byArch=new Map();
  roots.forEach(id=>{const n=find(id).n;if(n.type==="vol"){if(!byArch.has(n.archId))byArch.set(n.archId,[]);byArch.get(n.archId).push(id)}});
  byArch.forEach((vs,aid)=>{const live=archLiveVols(archById(aid)).length;if(vs.length>=live)lastVols.push(vs[vs.length-1])});
  const keepVol=new Set(lastVols),roots2=roots.filter(id=>!keepVol.has(id));
  if(!roots2.length){toast(roots.length?i18n("Это последний том хранилища. Удалить можно хранилище целиком."):"Консоль удалит выбранное после отсчёта");return}
  confirmDeleteNodes(roots2,null,skipped,lastVols);
}
function confirmDeleteNodes(roots,back,skipped,lastVols){
  const nodes=roots.map(id=>find(id).n);
  // Прототип 153 (пункт D9): правила детекторов удаляются вместе с детекторами — в строке «перестанут работать» их нет
  const dr=drlDelRules(nodes),drIds=new Set(dr.all.map(r=>r.id));
  const used=ruleUsersOf(nodes).filter(r=>!drIds.has(r.id));
  // Запись регистратора снимается, его камеры остаются и теряют только родителя
  const cams=[];nodes.filter(n=>!handOf(n,"ipsrv")).forEach(n=>walk(x=>{if(handCam(x))cams.push(x)},[n]));
  const rec=cams.filter(isRecording).length,dets=cams.reduce((s,c)=>s+camDetectors(c).length,0);
  const nvr=nodes.filter(n=>handOf(n,"ipsrv")).length;
  const fold=new Set();nodes.filter(n=>!bulkSolo(n)).forEach(n=>foldersOfDevice(n.id).forEach(f=>fold.add(f.id)));
  const count=roots.length,one=count===1?nodes[0]:null;
  const lines=[one?`${escHtml(i18n(LB[one.type]||"Объект"))} «${escHtml(locName(one))}»${handOf(one,"ipsrv")&&ipsrvCameras(one).length?` — ${i18n("его камеры останутся без родителя")}`:""}`
    :`${count} ${i18n(plural(count,"объект|объекта|объектов"))}${nvr?` (${i18n("регистраторов")}: ${nvr} — ${i18n("их камеры останутся без родителя")})`:""}`];
  if(cams.length)lines.push(`${i18n("камер")}: ${cams.length}, ${i18n("из них пишут в архив")}: ${rec} — ${i18n("запись остановится, архив останется")}`);
  if(dets)lines.push(`${i18n("детекторов")}: ${dets} — ${i18n("удалятся вместе с правилами")}`);
  const ownDets=nodes.filter(n=>handOf(n,"det")).length;
  if(ownDets&&!one)lines.push(`${i18n("детекторов")}: ${ownDets} — ${i18n("вместе с зонами и настройками. Камеры и их записи останутся")}`);
  // Прототип 153 (пункт D9): правило детектора удаляется вместе с детектором — после того, как сервер удалил детектор
  lines.push(...drlDelLines(dr));
  if(used.length)lines.push(`${i18n("правил автоматизации перестанут работать")}: ${used.length} (${used.slice(0,3).map(r=>`«${escHtml(r.name)}»`).join(", ")}${used.length>3?`, ${i18n("и ещё")} ${used.length-3}`:""}) — ${i18n("в них консоль отметит удалённое устройство или область как удалённые")}`);
  if(fold.size)lines.push(`${i18n("папок, из которых пропадут объекты")}: ${fold.size}`);
  // Прототип 124: правки черновика у удаляемых объектов пропадут
  const dn=draftDelNote(roots);if(dn)lines.push(dn);
  // Версия r<revision> сверяет только строку камеры: об этом пределе форма не молчит
  if(nodes.some(n=>/^r\d+$/.test(hwVer.get(n.id)||"")))lines.push(i18n("консоль проверяет только строку камеры. Если кто-то изменил запись или детектор, удаление всё равно произойдёт"));
  const fl=nodes.filter(n=>handOf(n,"folder")),ar=nodes.filter(n=>n.type==="archive"),vl=nodes.filter(n=>n.type==="vol");
  if(fl.length&&!one)lines.push(`${i18n("папок")}: ${fl.length} — ${i18n("устройства из них останутся в системе")}`);
  if(ar.length){const k=new Set(ar.flatMap(a=>archCameras(a.id).map(c=>c.id))).size;lines.push(`${i18n("хранилищ")}: ${ar.length}, ${i18n("вместе с томами")}${k?` — ${i18n("перестанут писать камер")}: ${k}, ${i18n("камеры останутся в «Без записи»")}`:""}`)}
  if(vl.length&&!one)lines.push(`${i18n("томов")}: ${vl.length}`);
  if(lastVols?.length)lines.push(`<span class="sub">${i18n("Не удаляются последние тома хранилищ")}: ${lastVols.length}. ${i18n("Удалить можно хранилище целиком.")}</span>`);
  if(skipped?.length)lines.push(`<span class="sub">${i18n("Не удаляются")}: ${bulkKinds(skipped).map(([k,c])=>`${escHtml(kindLabel(k).toLowerCase())} (${c})`).join(", ")} — ${i18n("сервер исключают из домена, а домен удаляют по одному, из его меню")}</span>`);
  // Хранилища и тома в группе: тот же выбор по файлам, что и в одиночном удалении. Параметр keepFiles уходит
  // только тем, у чьего вида он есть (items[].options): другому виду сервер отказал бы в нём
  const stores=[...ar,...vl.map(v=>archById(v.archId))].filter(Boolean);
  const keepNodes=[...ar,...vl].filter(keepFilesOpt);
  const keepOpt=keepNodes.length?{default:keepNodes.every(n=>keepFilesOpt(n).default===true)}:null;
  const html=`<ul class="bk-del">${lines.map(l=>`<li>${l}</li>`).join("")}</ul>${keepOpt?delFilesHtml(stores.every(archObjectFiles),keepOpt):""}
    <p class="sub" style="margin:10px 0 0">${i18n("После подтверждения консоль покажет отсчёт и кнопку «Отменить».")}</p>`;
  const baseLabel=one?`«${locName(one)}»`:`${count} ${i18n(plural(count,"объект|объекта|объектов"))}`;
  askConfirm(one?`${i18n("Удалить")} «${escHtml(locName(one))}»?`:"Удалить выбранные объекты?",html,"","Удалить",()=>{
    const keep=delFilesKeep();
    const fileNote=keep==null?"":` (${i18n(keep?"консоль оставит файлы записей":"консоль удалит файлы записей")})`;
    const options=keep==null?null:Object.fromEntries(keepNodes.map(n=>[n.id,{keepFiles:keep}]));
    scheduleDelete(roots,{label:baseLabel+fileNote,back,options,detRules:dr.all});
  },{html:true,typeCount:count});
}
// opts.label — подпись в тосте вместо «N объектов»; opts.commit — своё
// удаление (папка, хранилище, том, детектор, домен); opts.back — куда
// перейти, если удалённый объект был открыт.
function scheduleDelete(ids,opts={}){
  const key="del"+(++pendingSeq),delay=ids.length>3?15000:10000;
  const p={key,ids,deadline:Date.now()+delay,delay,timer:null,paused:false,left:0,commit:opts.commit||null,options:opts.options||null,back:opts.back||null,cancel:opts.cancel||null,detRules:opts.detRules||null};
  p.timer=setTimeout(()=>commitDelete(key),delay);
  pendingDel.set(key,p);
  if(!pendingTicker)pendingTicker=setInterval(tickPending,1000);
  treeSel.clear();treeAnchorSet(null);bulkPeekSet(false);
  if(ids.includes(treeRenameId)){treeRenameIdSet(null);treeRenameFieldSet("name");treeRenameDraftSet(null)}
  renderTree();gear();
  toastAction(key,`${opts.label||`${ids.length} ${plural(ids.length,"объект|объекта|объектов")}`} — ${i18n(opts.when||"удаление через")}`,i18n("Отменить"),()=>cancelDelete(key),null,{pause:()=>pausePending(key),resume:()=>resumePending(key),danger:true,ms:delay});
}
function pausePending(key){const p=pendingDel.get(key);if(!p||p.paused)return;p.paused=true;p.left=Math.max(0,p.deadline-Date.now());clearTimeout(p.timer);tickPending()}
function resumePending(key){const p=pendingDel.get(key);if(!p||!p.paused)return;p.paused=false;p.deadline=Date.now()+p.left;p.timer=setTimeout(()=>commitDelete(key),p.left);tickPending()}
function tickPending(){
  pendingDel.forEach(p=>{
    const t=document.querySelector(`#ttu-${p.key} .ttu-left`);if(t)t.textContent=pendingLeft(p);
    document.getElementById("ttu-"+p.key)?.classList.toggle("urgent",!p.paused&&pendingLeft(p)<=3);
  });
  document.querySelectorAll(".pending-chip").forEach(chip=>{chip.textContent=pendingLabel(chip.dataset.for)});
  document.querySelectorAll(".pend-left").forEach(el=>{const p=pendingOf(el.dataset.for);if(p)el.textContent=pendingLeft(p)+(p.paused?" · "+i18n("пауза"):"")});
  if(!pendingDel.size&&pendingTicker){clearInterval(pendingTicker);pendingTicker=null}
}
function cancelDelete(key){
  const p=pendingDel.get(key);if(!p)return;
  clearTimeout(p.timer);pendingDel.delete(key);removeToastAction(key);
  toast("Удаление отменено. Консоль ничего не отправила");
  renderTree();
  if(p.cancel)p.cancel();   // например, снова сделать активной кнопку удаления потока или тура
  if(app==="exp")expRepaint();
  else if(p.ids.includes(sel))gear();   // прототип 124: карточка снова доступна для правки
}
function commitDelete(key){
  const p=pendingDel.get(key);if(!p)return;
  pendingDel.delete(key);removeToastAction(key);
  if(p.commit){p.commit();return}
  const kinds=new Set(p.ids.map(id=>find(id)?.n.type));
  // Отсчёт кончился — удаляет сервер, одним запросом (POST /objects/delete, как база); каскады (дочерние, тома,
  // запись камер) — его, поэтому перечитывается то, что есть в кэше
  // Прототип 153: правила детекторов, которые сервер удалил, консоль удаляет следом (drlDropRules); детектор не удалён — правило остаётся
  unitsDelete(p.ids.filter(id=>hwVer.has(id)),p.options).then(res=>hwReload().then(()=>res)).then(async res=>{
    const dr=(p.detRules||[]).filter(x=>res.done.includes(x.root)&&!find(x.det)).map(x=>x.id);
    res.rulesGone=dr.length?await drlDropRules(dr):0;
    return res;
  }).then(res=>{
    const n=res.done.length;
    p.ids.forEach(id=>open.delete(id));if(selFolder&&!folderById(selFolder))selFolderSet(null);
    if(!find(sel)){const b=p.back&&(find(p.back)||folderById(p.back))?p.back:domains[0]?.id;tabSet(tabOpen(find(b||sel)?.n));selSet(b||sel);resetTreeSel(sel);expandTo(sel)}
    if(res.failed.length)toast(`${i18n("Удалено объектов")}: ${n} · ${i18n("не удалено")}: ${res.failed.length} — ${problemText(res.failed[0].code)}`);
    else toast(n===1?(kinds.has("folder")||kinds.has("archive")||kinds.has("vol")?"Объект удалён":"Устройство удалено"):`${i18n("Удалено объектов")}: ${n}`);
    if(res.rulesGone)toast(drlGoneText(res.rulesGone));
    paint();
  }).catch(e=>{toast(problemText(e));paint()});
}
// Тост с действием: для удаления отсчёт ведёт очередь удаления (и замирает
// при наведении), для «Отменить» после применения — свой таймер.
function toastAction(key,msg,label,fn,ms,hooks){
  removeToastAction(key);
  const e=document.createElement("div");e.id="ttu-"+key;e.className="ttu";
  e.innerHTML=`<span class="ttu-msg">${escHtml(msg)}</span><span class="ttu-timer"><span class="ttu-left"></span> ${i18n("с")}</span><button type="button" class="ttu-act">${escHtml(label)}</button>`;
  e.querySelector(".ttu-act").onclick=()=>{removeToastAction(key);fn()};
  if(hooks?.danger){
    e.classList.add("danger");
    e.insertAdjacentHTML("afterbegin",`<span class="ttu-ic">${lu("trash")}</span>`);
    e.insertAdjacentHTML("beforeend",`<span class="ttu-bar"><i style="animation-duration:${hooks.ms}ms"></i></span>`);
  }
  if(hooks){
    e.addEventListener("mouseenter",hooks.pause);e.addEventListener("mouseleave",hooks.resume);
    e.addEventListener("focusin",hooks.pause);e.addEventListener("focusout",hooks.resume);
  }else{
    let left=Math.round((ms||10000)/1000),paused=false;
    const tick=()=>{if(!document.body.contains(e)){clearInterval(e._t);return}if(!paused)left--;e.querySelector(".ttu-left").textContent=Math.max(0,left);if(left<=0){clearInterval(e._t);e.remove()}};
    e._t=setInterval(tick,1000);
    e.addEventListener("mouseenter",()=>{paused=true});e.addEventListener("mouseleave",()=>{paused=false});
    e.querySelector(".ttu-left").textContent=left;
  }
  document.body.appendChild(e);
  tickPending();
}
function removeToastAction(key){const e=document.getElementById("ttu-"+key);if(e){clearInterval(e._t);e.remove()}}


// ── «Применить к другим…»: от одного объекта к таким же ──────────────────
// Путь нынешнего Axxon One и Genetec Copy configuration: настроил один —
// повторил на остальных. Окно открывается пустым: обычно переносят что-то
// одно, и снимать лишние галочки дольше, чем поставить нужную.
// У камеры привязка к архиву отдельно от настроек записи: хранилище сервера
// доступно только камерам того же сервера, а режим и предзапись подходят
// любой камере. Видео — только на ту же модель. Детекторы выбирают поштучно:
// программный (на сервере) ставится на камеру любой модели, встроенный в
// камеру — только на такую же. У остальных устройств — динамиков, реле,
// микрофонов, служб сервера — получатели только того же типа. Дальше обычный
// план и очередь.
let cp=null,cpPlan=null;
function cpSet(v){return cp=v}
const CP_NO=new Set(["domain","server","unalloc","folder","archive","vol","gpu","norec","nofolder","found","founddev","det","storage"]);
function cpCanCopy(n){return!!n&&app==="hw"&&!typeIn(n,CP_NO)}
function bulkCopyBtn(n){
  if(!cpCanCopy(n))return"";
  const tip=handCam(n)?"Скопировать настройки этой камеры на другие":"Скопировать настройки на другие устройства того же типа";
  return`<button type="button" class="btn s" data-tip="${i18n(tip)}" ${onEv("click",["openCopyDialog",`${n.id}`])}>${i18n("Применить к другим")}…</button>`;
}
// Параметры устройств без своей карточки — свойства схемы вида (/kinds), которые экран знает (DEV_PARAM_LB): их и
// показывает форма, и копирует окно. Схема — вида узла (nodeProps). Перечень — enum (у norm — словами NORM_RU), иначе —
// значение по умолчанию схемы
const DEV_PARAM_LB={norm:"Нормальное состояние",alarmResetSec:"Время сброса тревоги"};
// Подсказка под числовым полем и текст ошибки; пределы и единицу даёт схема вида
const DEV_PARAM_HINT={alarmResetSec:"Через это время после тревоги сервер вернёт вход в норму. Если ввести 0, сервер не вернёт вход в норму сам."};
function devParamRange(n,k){const p=nodeProps(n)[k]||{};return{lo:p.minimum??0,hi:p.maximum??100,unit:p["x-ui-unit"]||""}}
function devParamErr(n,k,v){
  const r=devParamRange(n,k);
  return/^\d+$/.test(String(v).trim())&&+v>=r.lo&&+v<=r.hi?"":i18n("Ввести число от {lo} до {hi}.").replace("{lo}",r.lo).replace("{hi}",r.hi)
}
function devParams(n){
  const props=nodeProps(n);
  return Object.keys(DEV_PARAM_LB).filter(k=>props[k]).map(k=>{const p=props[k];
    return[k,DEV_PARAM_LB[k],p.enum?p.enum.map(o=>k==="norm"?NORM_RU[o]||o:o):p.default??(p.type==="integer"?0:"")]});
}
function devParamDef(n,k){return n?devParams(n).find(x=>x[0]===k)||null:null}
// Значения пишутся в объект сразу: «Применить к другим» копирует то, что видно.
function devParamsHtml(n){
  const ps=devParams(n).filter(p=>canWrite(n,p[0]));if(!ps.length)return"";
  return`<div class="g" style="margin-top:10px">${ps.map(([k,l,d])=>`<div><label>${i18n(l)}</label>${Array.isArray(d)
    ?`<select ${onEv("change",["devParamSet",`${n.id}`,`${k}`,onEv.value])}>${d.map(x=>`<option value="${escHtml(x)}" ${x===cpVal(n,k)?"selected":""}>${i18n(x)}</option>`).join("")}</select>`
    :(()=>{const r=devParamRange(n,k),hint=DEV_PARAM_HINT[k];return`<div class="gb-in"><input id="devPrm-${k}" type="number" min="${r.lo}" max="${r.hi}" step="1" value="${escHtml(cpVal(n,k))}" ${hint?`aria-describedby="devPrm-${k}-nt" `:""}${onEv("input",["devParamSet",`${n.id}`,`${k}`,onEv.value])}>${r.unit?`<span>${escHtml(i18n(r.unit))}</span>`:""}</div>${hint?`<p class="sub" id="devPrm-${k}-nt" aria-live="polite">${i18n(hint)}</p>`:""}`})()}</div>`).join("")}</div>`;
}
function devParamSet(id,k,v){
  const n=find(id)?.n,p=devParamDef(n,k);if(!n||!p)return;
  if(!Array.isArray(p[2])&&DEV_PARAM_HINT[k]){
    // Число вне пределов в черновик не идёт: ошибка стоит под полем, прежнее значение остаётся
    const err=devParamErr(n,k,v),el=document.getElementById("devPrm-"+k),nt=document.getElementById("devPrm-"+k+"-nt");
    if(el){el.classList.toggle("dev-bad",!!err);el.setAttribute("aria-invalid",err?"true":"false")}
    if(nt){nt.textContent=err||i18n(DEV_PARAM_HINT[k]);nt.classList.toggle("dev-addr-warn",!!err)}
    if(err)return;
  }
  n[k]=Array.isArray(p[2])?v:Number(v);
  setD(true);
}
const CP_FIELDS={
  email:[{key:"smtp",label:"SMTP",fields:["mode","smtp","port","ssl"]},{key:"rcpt",label:"Получатели",fields:["from","to"]}],
  sms:[{key:"gw",label:"Шлюз",fields:["gateway"]}],
  export:[{key:"exp",label:"Папка и формат",fields:["path","format"]}],
  relay:[{key:"params",label:"Параметры реле",fields:["norm"]}],
  sensor:[{key:"params",label:"Параметры датчика",fields:["norm","alarmResetSec"]}]
};
const CP_DEFAULT={mode:"SMTP сервер",port:25,ssl:false,from:"noreply@vms.local",to:"admin@company.ru",format:"MP4"};
function cpVal(n,k){
  const p=devParamDef(n,k);
  if(p)return n[k]??(Array.isArray(p[2])?p[2][0]:p[2]);
  return n[k]??CP_DEFAULT[k]??"";
}
function cpShow(n,k){
  const v=cpVal(n,k);
  if(k==="ssl")return v?"SSL":i18n("без SSL");
  if(k==="smtp"&&!v)return i18n("без SMTP-сервера");
  return i18n(String(v===""?"—":v));
}
// Устройство, внутри которого стоит объект: камера у реле, регистратор у канала.
function cpOwner(n){return path(n.id).slice(0,-1).reverse().find(x=>handCam(x)||handOf(x,"ipsrv")||handOf(x,"acfa"))||null}
function cpOwnModel(n){const o=cpOwner(n);return o?modelOf(o):""}
function cpArchScope(a){
  if(!a)return"";
  const s=archServer(a),d=archDomain(a);
  return s?`${i18n("только камеры сервера")} «${locName(s)}»`:d?`${i18n("камеры домена")} «${locName(d)}»`:"";
}
function cpGroups(src){
  const folders=foldersOfDevice(src.id).filter(f=>f.items.includes(src.id));
  const fGroup={key:"folders",label:"Расположение",value:folders.length?folders.map(f=>folderPathName(f.id)).join(", "):i18n("ни в одной папке"),off:!folders.length};
  const en={key:"enabled",label:"Включено",value:src.enabled!==false?i18n("включено"):i18n("выключено")};
  if(handCam(src)){
    const a=arch.find(x=>x.id===src.arch);
    return[
      {key:"arch",label:"Привязка к архиву",value:a?locName(a):i18n("архив не задан"),tag:cpArchScope(a),off:!a},
      {key:"rec",label:"Настройки записи",value:`${i18n(recordModeLabel(src.rec||"none"))} · ${i18n("предзапись основного хранилища")} ${src.pre??5} ${i18n("с")}`},
      {key:"video",label:"Видео",value:`${src._f?.["Разрешение"]||"—"} · ${src._f?.["к/с"]||"—"} ${i18n("к/с")}`,tag:i18n("только та же модель")},
      ...((o=>o&&o.schema(src)?[{key:"osd",label:"Надписи на кадре",value:o.copyText(src),off:!o.of(src).length}]:[])(cardOp(src,"osd"))),
      en,fGroup,
      {key:"creds",label:"Учётные данные",value:i18n("логин и пароль источника (консоль не показывает пароль)")}
    ];
  }
  const out=(!isSchemaNode(src)&&CP_FIELDS[src.type]||[]).map(g=>({...g,value:g.fields.map(k=>cpShow(src,k)).join(" · ")}));
  out.push(en);
  if(devicePool.includes(src))out.push(fGroup);
  if(handOf(src,"ipsrv")||handOf(src,"acfa")||handOf(src,"eventsrc"))out.push({key:"creds",label:"Учётные данные",value:i18n("логин и пароль источника (консоль не показывает пароль)")});
  return out;
}
function cpCandidates(src){
  const k=cpKind(src),out=[],seen=new Set();
  walkAll(n=>{if(seen.has(n.id))return;seen.add(n.id);if(n.id!==src.id&&n.type===src.type&&cpKind(n)===k&&!blockedId(n.id))out.push(n)});
  return out;
}
// «Кому» — фильтр по образцу «Применить к» (docs/design-rules.md, «Фильтры — по одному образцу»):
// строка на измерение, чипы со счётчиком при остальных выбранных значениях, второй клик снимает чип.
// Папки — прямое вхождение объекта в папку; карта папок строится один раз на окно.
function cpFolderNames(n){
  if(!cp.folderOf){const m=cp.folderOf=new Map();walkFolders(fd=>fd.items.forEach(x=>(m.get(x)||m.set(x,[]).get(x)).push(folderPathName(fd.id))))}
  return cp.folderOf.get(n.id)||[];
}
function cpDomainName(n){const d=find(nodeDomainId(n))?.n;return d?locName(d):""}
function cpDims(src){
  if(handCam(src))return[["model","модели",n=>modelOf(n)],["srv","серверы",n=>serverNameOf(n)],["nvr","регистраторы",n=>{const o=ipsrvOwnerNode(n);return o?locName(o):""}],["folder","папки",cpFolderNames]];
  return[["model","модели",n=>cpOwnModel(n)],["srv","серверы",n=>serverNameOf(n)],["domain","домены",cpDomainName]];
}
// Список «Кому» показывает только тех, кто получит хоть что-то из отмеченного в «Что копировать».
// Видео и встроенные детекторы — только та же модель, привязка к архиву — только камеры, которым доступен архив.
// Пока ничего не отмечено, показаны все. Скрытые отметки остаются, но в план и счётчик не идут.
function cpCanGet(n){
  const src=cp.src,g=cp.groups;
  if(!handCam(src)||!g.size&&!cp.dets.size)return true;
  const same=modelOf(n)===modelOf(src),a=g.has("arch")?archById(src.arch):null;
  return g.has("rec")||g.has("enabled")||g.has("folders")||g.has("creds")||g.has("osd")&&!!cardOp(n,"osd")?.canGet(n)||g.has("video")&&same||!!a&&!archForeignReason(n,a)
    ||camDetectors(src).some(d=>cp.dets.has(d.id)&&(!d.builtin||same));
}
function cpPickedIds(){return[...cp.picked].filter(id=>{const n=find(id)?.n;return n&&cpCanGet(n)})}
// Все списки окна за один проход по складу: кандидаты → кто получит (all) → поиск (found) → чипы (list)
function cpLists(){
  const cands=cpCandidates(cp.src),all=cands.filter(cpCanGet),q=cp.q.trim().toLowerCase(),dims=cpDims(cp.src);
  const found=!q?all:all.filter(n=>{const o=cpOwner(n);return[locName(n),n.ip,modelOf(n),serverNameOf(n),o?locName(o):"",o?modelOf(o):""].join(" ").toLowerCase().includes(q)});
  return{cands,all,found,list:found.filter(n=>facetHit(dims,n,cp.f))};
}
function cpFiltered(){return cpLists().list}
function cpFiltOn(){return Object.values(cp.f).some(Boolean)}
function openCopyDialog(id){
  const f=find(id);if(!f||!cpCanCopy(f.n))return;
  if(busyIds().size){toast("Групповая операция ещё не закончена. Подождать её конца");return}
  const src=f.n,all=cpCandidates(src);
  if(!all.length){toast(handCam(src)?"Других камер нет":"Других устройств этого типа нет");return}
  cp={src,groups:new Set(),dets:new Set(),picked:new Set(),f:{},more:new Set(),q:"",anchor:null};
  // Фильтр по умолчанию — та же модель (у начинки — модель её камеры), если такие есть; иначе тот же сервер.
  const dims=cpDims(src),mv=dims[0][2](src),sv=serverNameOf(src);
  if(mv&&all.some(n=>dims[0][2](n)===mv))cp.f.model=mv;
  else if(!handCam(src)&&sv&&all.some(n=>serverNameOf(n)===sv))cp.f.srv=sv;
  renderCopyDialog();
}
// Чем объект-получатель не подходит под выбранное: другая модель, другой сервер.
function cpRowNote(n){
  if(!handCam(cp.src))return"";
  const bits=[];
  if(modelOf(n)!==modelOf(cp.src)){
    if(cp.groups.has("video"))bits.push(i18n("видео"));
    if(camDetectors(cp.src).some(d=>d.builtin&&cp.dets.has(d.id)))bits.push(i18n("встроенные детекторы"));
  }
  const a=cp.groups.has("arch")?archById(cp.src.arch):null;
  if(a&&archForeignReason(n,a))bits.push(i18n("архив"));
  return bits.length?`${i18n("не получит")}: ${bits.join(", ")}`:"";
}
// Чип перерисовывает окно — чипы съезжают плавно, как в «Применить к» (bulkScopeSnap / bulkScopeFlip)
function cpPaintScope(){const sel="#bmBody .bk-scope",snap=bulkScopeSnap(sel);renderCopyDialog(true);bulkScopeFlip(snap,sel)}
function cpFacet(d,v){if(!cp)return;if(cp.f[d]===v)delete cp.f[d];else cp.f[d]=v;cpPaintScope()}
function cpFacetClear(){if(!cp)return;cp.f={};cpPaintScope()}
function cpFacetMore(d){if(!cp)return;cp.more.add(d);cpPaintScope()}
// Поиск перерисовывает диалог — поле возвращает фокус себе
// Курсор в поле поиска — только если человек из него не ушёл: renderCopyDialog(noFocus) его тогда не ставит
function cpQ(el){cp.q=el.value;typeLater("cp",late=>{const back=typeFocused(late,el);renderCopyDialog(!back);if(back&&el.isConnected)el.focus()},!cp.q.trim())}
function cpCancel(){closeBulkModal();cp=null}
function renderCopyDialog(noFocus){
  if(!cp)return;
  const src=cp.src,cam=handCam(src),{cands,all,found,list}=cpLists(),hidden=cands.length-all.length,picked=cpPickedIds(),dims=cpDims(src),fOn=cpFiltOn();
  // Окно перерисовывается целиком — прокрутку списков возвращаем на место.
  const keep={};document.querySelectorAll("#bmBody [data-cp-scroll]").forEach(el=>keep[el.dataset.cpScroll]=el.scrollTop);
  const groups=cpGroups(src).map(g=>`<label class="cp-group ${g.off?"off":""}" data-tip="${escHtml(g.value)}"><input type="checkbox" ${cp.groups.has(g.key)?"checked":""} ${g.off?"disabled":""} ${onEv("change",["cpToggleGroup",`${g.key}`,onEv.checked])}><span><b>${i18n(g.label)}</b>${g.tag?` <span class="bk-hint-inline">${escHtml(g.tag)}</span>`:""}<small>${escHtml(g.value)}</small></span></label>`).join("");
  // Счётчики чипов и итог учитывают поиск
  const scope=scopeBlockHtml({cls:"cp-scope",attr:'data-cp-scroll="f"',dims,items:found,f:cp.f,setFn:"cpFacet",more:cp.more,moreFn:"cpFacetMore",clearFn:"cpFacetClear",max:4,total:found.length,shown:list.length,of:all.length,q:cp.q.trim()})
    +`${hidden?`<p class="sub cp-hint cp-hid">${i18n("Консоль скрыла")} ${hidden} ${i18n(plural(hidden,"камеру|камеры|камер"))}: ${i18n("эти камеры не получат ничего из того, что отмечено в «Что копировать».")}</p>`:""}`;
  const allOn=list.length>0&&list.every(n=>cp.picked.has(n.id));
  const rows=list.map(n=>{
    const s=srv(n.id),o=cam?null:cpOwner(n),note=cpRowNote(n);
    const meta=cam?[serverNameOf(n),modelOf(n)||"—",n.ip||""]:[o?`${locName(o)}${modelOf(o)?" · "+modelOf(o):""}`:"",serverNameOf(n)];
    return`<label class="cp-row cp-pick" ${onEv("pointerdown",["cpRowDown",`${n.id}`,onEv.event])}><input type="checkbox" ${cp.picked.has(n.id)?"checked":""} ${onEv("change",["cpPick",`${n.id}`,onEv.checked])}><span class="cp-name">${treeIconHtml(n)} ${crumbTitle(n)}</span><span class="cp-meta">${meta.filter(Boolean).map(escHtml).join(" · ")}${s&&hasNoSignal(s)?` · <span class="bk-bad">${i18n("сервер без связи")}</span>`:""}</span>${note?`<span class="cp-note">${escHtml(note)}</span>`:""}</label>`;
  }).join("")||`<div class="empty">${i18n("Ничего не найдено")}</div>`;
  const dets=cam?camDetectors(src):[];
  const hasDets=dets.length>0;
  const what=cp.groups.size+cp.dets.size;
  const foot=cpFootNote();
  const unit=cam?i18n("к другим камерам"):`${i18n("к другим")}: ${i18n(LB[src.type]||src.type).toLowerCase()}`;
  openBulkModal(`${i18n("Применить настройки")} «${escHtml(locName(src))}» ${unit}`,
    `${cp.busy?`<p class="sub" role="status">${i18n("Консоль читает настройки детекторов…")}</p>`:""}<div class="cp-wrap ${hasDets?"cp-3":""}" ${cp.busy?"inert":""}>
      <section class="cp-col"><div class="cp-h"><span class="cp-step">1</span>${i18n("Что копировать")}</div>
        <div class="cp-scroll" data-cp-scroll="g">${groups}</div>
        <p class="sub cp-src">${i18n("Источник")}: ${escHtml(cam?(modelOf(src)||"—"):(LB[src.type]||src.type))}, ${escHtml(serverNameOf(src))}.${cam?" "+i18n("Привязать к хранилищу сервера можно только камеры этого сервера. Консоль пропустит другие камеры и укажет причину."):" "+i18n("Получить настройки могут только устройства того же типа.")}</p></section>
      ${hasDets?cpDetsColHtml(src,dets):""}
      <section class="cp-col cp-col-list"><div class="cp-h"><span class="cp-step">${hasDets?3:2}</span>${i18n("Кому")}</div>
        <div class="sq lan-sq cp-sq"><input value="${escHtml(cp.q)}" placeholder="${i18n(cam?"Имя, IP, модель, сервер…":"Имя, устройство, модель, сервер…")}" ${onEv("input",["cpQ",onEv.el])}></div>
        ${scope}
        <div class="cp-tools"><label class="cp-all"><input type="checkbox" ${allOn?"checked":""} ${list.length?"":"disabled"} ${onEv("change",["cpPickAll",onEv.checked])}><span>${allOn?i18n("Снять выделение"):i18n(fOn||cp.q.trim()?"Выбрать показанные":"Выбрать всё")} (${list.length})</span></label><span class="sel-cnt">${i18n("Выбрано")}: <b>${picked.length}</b></span></div>
        <div class="cp-list" data-cp-scroll="l">${rows}</div>
        <p class="sub cp-hint">${i18n("Чтобы отметить строки подряд, нажать первую строку, затем последнюю с клавишей Shift")}</p></section>
    </div>`,
    `<button type="button" class="btn" ${onEv("click",["cpCancel"])}>${i18n("Отмена")}</button>${foot?`<span class="cp-foot-note">${lu("triangle-alert")} ${foot}</span>`:""}<span class="tfoot-gap"></span><button type="button" class="btn pri" ${onEv("click",["cpShowPlan"])} ${picked.length&&what&&!cp.busy?"":"disabled"} data-tip="${what?"":i18n("Отметить, что копировать")}">${i18n("Показать план")} (${picked.length})</button>`,"bbox-wide bbox-copy");
  // Прокрутку возвращаем сразу: плавность чипов (cpPaintScope) меряет их новые места после этой строки
  const back=()=>document.querySelectorAll("#bmBody [data-cp-scroll]").forEach(el=>{if(keep[el.dataset.cpScroll])el.scrollTop=keep[el.dataset.cpScroll]});
  back();
  requestAnimationFrame(()=>{
    back();
    const i=document.querySelector(".cp-sq input");if(i&&cp?.q&&!noFocus){i.focus();i.setSelectionRange(i.value.length,i.value.length)}
    const h=document.querySelector(".cp-dets-all");if(h)h.indeterminate=h.dataset.part==="1";
  });
}
// Предупреждение в подвале: сколько выбранных получателей что-то не получат.
function cpFootNote(){
  if(!handCam(cp.src))return"";
  const picked=cpPickedIds().map(id=>find(id)?.n).filter(Boolean),bits=[];
  const loss=cpModelLoss(),other=loss?picked.filter(n=>modelOf(n)!==modelOf(cp.src)).length:0;
  if(other)bits.push(`${other} ${i18n(plural(other,"камера|камеры|камер"))} ${i18n("другой модели:")} ${loss} ${i18n("к ним не применятся")}`);
  const a=cp.groups.has("arch")?archById(cp.src.arch):null;
  const far=a?picked.filter(n=>archForeignReason(n,a)).length:0;
  if(far)bits.push(`${far} ${i18n(plural(far,"камера|камеры|камер"))} ${i18n("на другом сервере. Консоль не привяжет их к архиву")}`);
  return bits.join("; ");
}
// Что не доедет до камеры другой модели: видео и встроенные детекторы.
function cpModelLoss(){
  if(!cp)return"";
  const bits=[];
  if(cp.groups.has("video"))bits.push(i18n("видео"));
  const b=camDetectors(cp.src).filter(d=>d.builtin&&cp.dets.has(d.id)).length;
  if(b)bits.push(`${b} ${i18n(plural(b,"встроенный детектор|встроенных детектора|встроенных детекторов"))}`);
  return bits.join(` ${i18n("и")} `);
}
// Детекторы — своя колонка, плоским списком: раскрывающаяся группа слева
// растила окно и давала второй скролл внутри первого.
function cpDetsColHtml(src,dets){
  const k=dets.filter(d=>cp.dets.has(d.id)).length,bi=dets.filter(d=>d.builtin).length;
  const rows=dets.map(d=>`<label class="cp-det"><input type="checkbox" ${cp.dets.has(d.id)?"checked":""} ${onEv("change",["cpToggleDet",`${d.id}`,onEv.checked])}>
      <span class="cp-det-nm">${escHtml(detTitle(d))}<small>${escHtml(detKindText(d,src))}${d.sens?` · ${i18n("чувствительность")} ${escHtml(String(d.sens))}`:""}</small></span>
      ${d.builtin?`<span class="cp-det-tag bi" data-tip="${i18n("Детектор работает в камере. Перенести его можно только на ту же модель")}">${i18n("в камере")}</span>`
        :`<span class="cp-det-tag" data-tip="${i18n("Детектор работает на сервере. Он подходит для камеры любой модели")}">${i18n("на сервере")}</span>`}</label>`).join("");
  return`<section class="cp-col"><div class="cp-h"><span class="cp-step">2</span>${i18n("Детекторы")}<span class="cp-h-cnt">${k} ${i18n("из")} ${dets.length}</span></div>
    <label class="cp-tools cp-all"><input type="checkbox" class="cp-dets-all" ${k===dets.length?"checked":""} data-part="${k&&k<dets.length?1:0}" ${onEv("change",["cpAllDets",onEv.checked])}><span>${k===dets.length?i18n("Снять все"):i18n("Все детекторы")}</span></label>
    <div class="cp-det-list" data-cp-scroll="d">${rows}</div>
    <p class="sub cp-src">${i18n("Не копируются: зоны и размеры на кадре, поддетекторы, «Включён». Новый детектор включён.")} <span class="cp-det-tag">${i18n("на сервере")}</span> ${i18n("— на камеру любой модели")}${bi?`, <span class="cp-det-tag bi">${i18n("в камере")}</span> ${i18n("— только на ту же модель")}`:""}.</p></section>`;
}
function cpToggleDet(id,on){if(!cp)return;on?cp.dets.add(id):cp.dets.delete(id);renderCopyDialog()}
function cpAllDets(on){if(!cp)return;cp.dets.clear();if(on)camDetectors(cp.src).forEach(d=>cp.dets.add(d.id));renderCopyDialog()}
function cpToggleGroup(k,on){if(!cp)return;if(on)cp.groups.add(k);else cp.groups.delete(k);renderCopyDialog()}
// Shift + щелчок — строки подряд от прошлой нажатой строки до этой, в порядке показанного списка; все получают
// состояние нажатой строки. Shift берётся из pointerdown строки: у события change его нет.
// Флажок Shift годен только для той строки, где нажали левую кнопку: нажатие без щелчка или правый щелчок не
// превращают следующий Space с клавиатуры в диапазон.
let cpShift=null;
function cpRowDown(id,e){cpShift=e?.shiftKey&&e.button===0?id:null}
function cpPick(id,on){
  if(!cp)return;
  const sh=cpShift===id;cpShift=null;
  const ids=sh&&cp.anchor?cpFiltered().map(n=>n.id):null,a=ids?ids.indexOf(cp.anchor):-1,b=ids?ids.indexOf(id):-1;
  const range=a>=0&&b>=0?ids.slice(Math.min(a,b),Math.max(a,b)+1):[id];
  range.forEach(x=>on?cp.picked.add(x):cp.picked.delete(x));
  cp.anchor=id;renderCopyDialog(true);
}
function cpPickAll(on){if(!cp)return;cpFiltered().forEach(n=>on?cp.picked.add(n.id):cp.picked.delete(n.id));renderCopyDialog()}
// Камеры: выбранные становятся выборкой, группы — черновиком: дальше тот же
// план, та же очередь и тот же отчёт, что у карточки выборки.
// Остальные устройства в выборку дерева не попадают (у служб нет галочек),
// поэтому для них план собирается здесь же и идёт в ту же очередь.
async function cpShowPlan(){
  if(!cp||cp.busy||!cpPickedIds().length)return;
  if(!handCam(cp.src)){cpShowPlanGeneric();return}
  const src=cp.src,g=cp.groups,d={};
  if(g.has("arch")&&src.arch)d.arch=src.arch;
  if(g.has("rec")){d.rec=src.rec||"none";d.pre=String(src.pre??5)}
  if(g.has("enabled"))d.enabled=src.enabled!==false?"on":"off";
  if(g.has("folders"))d.folderAddMany=foldersOfDevice(src.id).filter(f=>f.items.includes(src.id)).map(f=>f.id);
  if(g.has("creds")){d.user=src.user||"admin";d.pass="********";d.passCopied=true}
  if(g.has("video")){if(src._f?.["Разрешение"])d.res=src._f["Разрешение"];if(src._f?.["к/с"])d.fps=String(src._f["к/с"])}
  const dets=camDetectors(src).filter(x=>cp.dets.has(x.id));
  if(g.has("video"))d.onlyModel=modelOf(src);
  if(g.has("osd")){const o=cardOp(src,"osd");if(o)d.osdCopy=o.of(src).map(o.wire)}
  const ids=cpPickedIds();
  if(dets.length){
    const bad=dets.map(x=>[x,dacWhy(x,"copy")]).find(x=>x[1]);
    if(bad){toast(`«${locName(bad[0])}»: ${i18n(bad[1])}`);return}
    // Настройки источника, детекторы и сервер каждой камеры — с сервера. Окно закрыли — план не появится
    const s=cp,alive=()=>cp===s&&!!document.querySelector("#bmodal.open .cp-wrap");
    s.busy=true;renderCopyDialog(true);
    try{d.copyDets=await dacCamPlan(src,dets,ids.map(id=>find(id)?.n).filter(Boolean),alive)}
    catch(e){s.busy=false;if(alive()){renderCopyDialog(true);toast(problemText(e,src))}return}
    s.busy=false;
    if(!alive())return;
  }
  cp=null;closeBulkModal();
  treeSel.clear();ids.forEach(id=>treeSel.add(id));
  selModeSet(true);bulkPeekSet(false);bulkDraftSet(d);
  ids.forEach(id=>expandTo(id));
  aside();tabSet("gen");gear();
  const ch=bulkChanges();
  if(!ch.length){toast("У выбранных камер уже такие настройки");return}
  bulkShowPlan();
}
function cpChangesGeneric(src,nodes,groups){
  const out=[],step=(key,label,ops,note)=>{if(ops.length)out.push({key,label,ops,note:note||""})};
  cpGroups(src).filter(g=>groups.has(g.key)&&!g.off).forEach(g=>{
    if(g.key==="enabled"){
      const want=src.enabled!==false;
      step("enabled",want?"Включить":"Выключить",nodes.filter(n=>(n.enabled!==false)!==want).map(n=>{const prev=n.enabled;return mkOp(n,want?"Включить":"Выключить",want?"enable":"disable",()=>{n.enabled=want},null,()=>{n.enabled=prev})}));
    }else if(g.key==="folders"){
      foldersOfDevice(src.id).filter(f=>f.items.includes(src.id)).forEach(f=>step("folderAdd:"+f.id,`В папку «${folderPathName(f.id)}»`,
        nodes.filter(n=>!f.items.includes(n.id)).map(n=>mkOp(n,"В папку","folder",()=>folderAddDevice(f.id,n.id),canFolder(n)?null:i18n("вложенный объект. Папку задают для его устройства"),()=>{f.items=f.items.filter(x=>x!==n.id)}))));
    }else if(g.key==="creds"){
      // Пароль источника клиент не знает: на сервер уходит логин, маска — только в кэше
      step("creds","Учётные данные",nodes.map(n=>Object.assign(mkOp(n,"Учётные данные","creds",()=>{n.user=src.user||"admin";n.pass="•".repeat(8)}),{api:{set:{login:src.user||"admin"}}})),i18n("устройство переподключится"));
    }else if(g.fields){
      step(g.key,g.label,nodes.filter(n=>g.fields.some(k=>cpVal(n,k)!==cpVal(src,k))).map(n=>{
        const prev={};g.fields.forEach(k=>prev[k]=n[k]);
        return mkOp(n,g.label,"param",()=>{g.fields.forEach(k=>n[k]=cpVal(src,k))},null,()=>{g.fields.forEach(k=>{if(prev[k]===undefined)delete n[k];else n[k]=prev[k]})});
      }),g.fields.map(k=>cpShow(src,k)).join(" · "));
    }
  });
  return out;
}
function cpShowPlanGeneric(){
  const src=cp.src,nodes=cpPickedIds().map(id=>find(id)?.n).filter(Boolean);
  const ch=cpChangesGeneric(src,nodes,new Set([...cp.groups]));
  if(!ch.length){toast("У выбранных устройств уже такие настройки");return}
  cpPlan={ch,nodes};
  bulkShowPlan(ch,nodes,"cpApplyGeneric()","renderCopyDialog()");
}
function cpApplyGeneric(){
  if(!cpPlan)return;
  const{ch,nodes}=cpPlan;cpPlan=null;cp=null;closeBulkModal();
  bulkRun(ch,null,nodes);
}

// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({cancelDelete,cpAllDets,cpApplyGeneric,cpCancel,cpFacet,cpFacetClear,cpFacetMore,cpPick,cpPickAll,cpQ,cpRowDown,
  cpShowPlan,cpToggleDet,cpToggleGroup,deleteSelected,devParamSet,openCopyDialog,openQueueModal,openReport,
  queueCancel,queueDismiss,renderCopyDialog,reportFilterSet,retryFailed,saveReportCsv,showReportInTree});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,detSel,detSelSet,i18n,LB,locName,logFilt,lu,onEv,onReg,open,searchMatchCache,sel,selFolder,selFolderSet,
  selSet,tabSet,treeAnchorSet,treeMatchCache,treeRenameFieldSet,treeRenameId,treeRenameIdSet,treeSel,typeFocused,
  typeLater} from "./boot.js";
import {API,can,canDeleteNode,canWrite,cardFn,cardOp,DET_KIND_CODE,DEV_API,DEV_FLD_API,DEV_NUM,domains,
  EMAIL_MODE_CODE,handCam,handOf,hwApplyUnit,hwVer,isSchemaNode,nodeKind,nodeProps,NORM_CODE,NORM_RU,ROLE_CODE,
  SRV_FLD_API,TB,typeIn,unitsDelete} from "./data-kinds.js";
import {hwAddUnits,hwReload,hwTouched,keptNote,nodeCreate,problemKept,problemText} from "./schema-forms.js";
import {bridgeApiItems,bridgeT,suiQueueDone} from "./subsystem-pages.js";
import {arch,archById,archCameras,archDomain,archServer,devicePool,folderAddDevice,folderById,folderPathName,folders,
  foldersOfDevice,isRecording,lnkOnEvent,nodeDomainId,sizeTb,walkFolders} from "./system-model.js";
import {cam,find,ipsrvOwnerNode,path,srv,walk,walkAll} from "./automation-server.js";
import {cardDraft,draftCount,draftDelNote,volSrvRefresh} from "./drafts.js";
import {hasNoSignal} from "./net-poll.js";
import {aside,askConfirm,closeTreeCtx,crumbTitle,escHtml,setD,toast} from "./nav-toasts.js";
import {renderTree,renderTreeSoon} from "./tree.js";
import {canMultiPick,resetTreeSel,treeIconHtml} from "./tree-rows.js";
import {expandTo} from "./tree-nav.js";
import {treeRenameDraftSet} from "./tree-menu.js";
import {found} from "./tree-slices.js";
import {gear,tabOpen} from "./card-tabs.js";
import {plural} from "./pager.js";
import {camDetectors,detKindText,detTitle,fl,kindLabel} from "./folders.js";
import {dw,facetHit,scopeBlockHtml} from "./detectors.js";
import {dacCamPlan,dacWhy} from "./det-actions.js";
import {expRepaint} from "./video.js";
import {POS_PROTO_KEYS,posProtoSet} from "./server-props.js";
import {ruleIdxDrop,ruleUsersOf} from "./rules.js";
import {drlDelLines,drlDelRules,drlDropRules,drlGoneText} from "./det-rule.js";
import {logOpsLoad,opRevertToast} from "./system-pages.js";
import {archForeignReason,archLiveVols,archObjectFiles,camRecRulesAfter,delFilesHtml,delFilesKeep,foundAttachText,
  ipsrvCameras,keepFilesOpt,recordModeLabel,volSpec,volToUnit} from "./storage.js";
import {paint} from "./paint.js";
import {afterSelChange,blockedId,bulkPeekSet,busyIds,opFollow,selModeSet} from "./shell.js";
import {bulkChanges,bulkDraftSet,bulkKinds,bulkScopeFlip,bulkScopeSnap,bulkSolo,canFolder,closeBulkModal,cpKind,
  downloadText,mkOp,modelOf,openBulkModal,opFail,serverNameOf} from "./bulk-ops.js";
import {bq,bqSet,bqTimer,bqTimerSet,bulkBusyGuard,bulkRun,bulkShowPlan} from "./assistant.js";
export {apiQueue,apiQueueCall,apiQueueOp,apiQueueSet,apiVal,ARCH_API,ARCHIVE_PATCH,bulkCopyBtn,cancelDelete,
  cardApiItems,cardApiItemsOwn,cardApiItemsSet,cardFldTarget,commitDelete,confirmDeleteNodes,cp,CP_DEFAULT,CP_FIELDS,
  CP_NO,cpAllDets,cpApplyGeneric,cpArchScope,cpCancel,cpCanCopy,cpCandidates,cpCanGet,cpChangesGeneric,cpDetsColHtml,
  cpDims,cpDomainName,cpFacet,cpFacetClear,cpFacetMore,cpFiltered,cpFiltOn,cpFolderNames,cpFootNote,cpGroups,cpLists,
  cpModelLoss,cpOwner,cpOwnModel,cpPaintScope,cpPick,cpPickAll,cpPickedIds,cpPlan,cpQ,cpRowDown,cpRowNote,cpSet,
  cpShift,cpShow,cpShowPlan,cpShowPlanGeneric,cpToggleDet,cpToggleGroup,cpVal,DEL_SOLO,deleteSelected,delRefuse,
  DET_FLD,DEV_PARAM_HINT,DEV_PARAM_LB,DEVICE_PATCH,devParamDef,devParamErr,devParamRange,devParams,devParamSet,
  devParamsHtml,DOMAIN_PATCH,fldToApi,HW_NOT_DEVICE,HW_PATCH,hwKeyToApi,isApiDevice,isApiTarget,keyToApi,opEarly,
  openCopyDialog,openQueueModal,openReport,opKey,opKeySeq,opOnEvent,opTouched,opWait,patchOf,pausePending,
  pendDelNoteHtml,pendingDel,pendingDelHas,pendingLabel,pendingLeft,pendingOf,pendingSeq,pendingSeqSet,pendingTicker,
  pendingTickerSet,planMergeLead,queueCancel,queueDismiss,queueFinish,queueFootHtml,queueModalHtml,queueNext,
  queueRulesRead,queueTick,railStatusHtml,removeToastAction,renderCopyDialog,renderRailStatus,reportFilter,
  reportFilterSet,reportMatch,reportModalHtml,reportRows,reportRulesHtml,resumePending,retryFailed,retryOk,
  saveReportCsv,scheduleDelete,SERVER_PATCH,showReportInTree,srvRowToApi,startQueue,syncQueueModal,syncReport,
  tickPending,toastAction,VOL_API,volFieldToApi,volsToItems,VOLUME_PATCH};
