// ── «Автоматизация» — с сервера ───────────────────────────────────────────
// Правила с историей и запусками, расписания, особые дни, режимы объекта, окна обслуживания читаются через
// API и переводятся в структуры, по которым рисует раздел. Меняет их только ответ сервера или событие потока;
// черновик правила и расписания в редакторе — у клиента.
const autoVer=new Map();let modesVer=null;
const AUTO_KINDS=new Set(["rule","ruleFire","schedule","dayGroup","modes","objectMode"]);
// Типы хранения — что система умеет, из справочника; подпись — своя
const ARCH_STORAGE=[["block","Блочное"],["object","Объектное"]];
let refStorage=ARCH_STORAGE.map(x=>x[0]),refLabels=[],refEvents=[],refDetKinds=[],DET_TYPES=[],DET_TRIG_OWN=[],refRuleCross=null;
function refEventsSet(v){return refEvents=v}
function DET_TRIG_OWNSet(v){return DET_TRIG_OWN=v}
function DET_TYPESSet(v){return DET_TYPES=v}
function refDetKindsSet(v){return refDetKinds=v}
function refStorageSet(v){return refStorage=v}
function refRuleCrossSet(v){return refRuleCross=v}
function archStorages(){return ARCH_STORAGE.filter(x=>refStorage.includes(x[0]))}
function autoRef(ref,kinds){
  kinds=kinds||KINDS;
  if(ref.storageTypes?.length)refStorage=ref.storageTypes;
  if(ref.archiveKinds?.length)refArchKindsSet(ref.archiveKinds);
  // Виды детектора с /kinds даёт kindsRefApply: справочник их не стирает
  if(ref.detectorKinds)refDetKinds=ref.detectorKinds;
  // Каталог «Автоматизации» — из справочника: что объявлено, то форма и предлагает. Варианты уточнения отдаёт
  // сервер, подписи — по коду, незнакомый код показывается как есть
  refRuleCross=ref.ruleCrossDomainActions||null;
  // События и команды объектов — из описаний видов (ruleCatFromKinds), справочник — только действия системы (ruleActions)
  Object.assign(RULE_REF,{starts:ref.ruleStarts||null,actions:ref.ruleActions||null,conds:ref.ruleConditions||null,ctls:ref.ruleControls||null,targets:ref.ruleTargets||null,features:ref.ruleFeatures||[]});
  (ref.ruleActions||[]).forEach(a=>{
    const k=actionKind({sub:a.source,action:a.action});
    // Действие системы без объекта: deviceTypes в справочнике нет, объект берёт только поле target
    if(k.stray){const fs=a.fields||[];k.devTypes=fs.some(f=>f.id==="target")?RULE_DEV_ANY:[];k.fields=fs.map(f=>({id:f.id==="target"?"ref":ACT_IN[f.id]||f.id,label:f.id==="target"?"Устройство":f.id,...(f.optional?{req:false}:{}),...(refFieldOpts(f).length?{opts:refFieldOpts(f)}:{})}))}
  });
  autoRefLists(ref,kinds);
}
// Справочники VMS — из описаний видов.
// Списки, которые раньше отдавал GET /reference, приходят из описаний видов (контракт 0.30.0) и из schema полей
// действий правил (0.31.0). Ключи справочника, снятые в 0.32.0, консоль не читает
function refFieldOpts(f){return f?.schema?.enum||f?.schema?.items?.enum||[]}
// Подпись значения enum: x-enum-labels — текст как есть (имя раскладки или монитора — данные правила, не перевод)
function refEnumName(p,v){const t=p?.["x-enum-labels"]?.[v];return t==null?String(v):typeof t==="string"?t:t.text||String(v)}
function autoRefLists(ref,kinds){
  const ks=[...kinds.values()],im=(k,id)=>(k.implements||[]).includes(id),props=k=>k.schema?.properties||{};
  // Производители и модели: examples у vendor, модели — allOf {if: {vendor: {const}}, then: {model: {examples}}}
  const models={};
  Object.keys(DEVICE_CATALOG).forEach(k=>delete DEVICE_CATALOG[k]);
  modelMemo.clear();modelCondMemo.clear();
  ks.forEach(k=>{
    const own=DEVICE_CATALOG[k.kind]={};
    const add=(v,list)=>{models[v]??=[];own[v]??=[];(list||[]).forEach(y=>{if(!models[v].includes(y))models[v].push(y);if(!own[v].includes(y))own[v].push(y)})};
    (props(k).vendor?.examples||[]).forEach(v=>add(v));
    (k.schema?.allOf||[]).forEach(x=>{
      const v=x.if?.properties?.vendor?.const,m=x.then?.properties?.model?.examples;
      if(v==null||!Array.isArray(m))return;
      add(v,m);
    });
  });
  // Драйверы кассы и ACFA показывает только их тип: в vendor.examples видов camera и ipsrv они пока перечислены (профиль vms.camera/1, данные не трогаем)
  // Вид оставляет такого производителя, если у него есть свои ветки моделей
  const own=new Set(["eventsrc","acfa"].flatMap(k=>Object.keys(DEVICE_CATALOG[k]||{})));
  ["camera","ipsrv"].forEach(k=>{
    if(!DEVICE_CATALOG[k])return;
    const branches=new Set((kinds.get(k)?.schema?.allOf||[]).map(x=>x.if?.properties?.vendor?.const).filter(v=>v!=null));
    own.forEach(v=>{if(!branches.has(v))delete DEVICE_CATALOG[k][v]});
  });
  Object.keys(DEVICE_MODELS).forEach(k=>delete DEVICE_MODELS[k]);
  Object.assign(DEVICE_MODELS,models);
  // Режимы записи камеры: enum recordMode видов vms.camera/1
  const rec=[...new Set(ks.filter(k=>im(k,"vms.camera/1")).flatMap(k=>props(k).recordMode?.enum||[]))];
  if(rec.length)refRecModesSet(rec);
  // Метки серверов: examples у labels.items видов vms.server/1
  const lb=[...new Set(ks.filter(k=>im(k,"vms.server/1")).flatMap(k=>props(k).labels?.items?.examples||[]))];
  refLabels=lb;
  // Несовместимые виды аналитики: x-conflicts {значение: [значения]} у analyticsKind видов детектора
  const cf=ks.map(k=>props(k).analyticsKind?.["x-conflicts"]).filter(Boolean);
  detAkClashSet(cf.flatMap(x=>Object.entries(x).map(([analyticsKind,conflicts])=>({analyticsKind,conflicts}))));
  detAkFamSet(ks.filter(k=>im(k,"vms.detector/1")));
  // Виды событий сценариев — ScenarioDoc.kinds при чтении документа (scenLoad): новое чтение /kinds их не стирает
  // Раскладки и мониторы правил: enum и x-enum-labels в schema поля layoutId действия client.layout и параметра
  // monitorId команды объекта (camera.wall). Имя — в правиле, id — на сервере
  RULE_LAYOUTS.length=0;RULE_MONS.length=0;REF_LAYOUT.clear();REF_MONITOR.clear();
  const fieldOf=(id)=>(ref.ruleActions||[]).flatMap(a=>a.fields||[]).find(f=>f.id===id&&f.schema?.enum);
  const pairs=p=>p?.enum?p.enum.map(v=>({id:v,name:refEnumName(p,v)})):null;
  const lay=pairs(fieldOf("layoutId")?.schema)||[];
  const monP=ks.flatMap(k=>(k.actions||[]).map(a=>a.params?.properties?.monitorId)).find(p=>p?.enum)||fieldOf("monitorId")?.schema;
  const mon=pairs(monP)||[];
  lay.forEach(x=>{RULE_LAYOUTS.push(x.name);REF_LAYOUT.set(x.name,x.id);REF_LAYOUT.set(x.id,x.name)});
  mon.forEach(x=>{RULE_MONS.push(x.name);REF_MONITOR.set(x.name,x.id);REF_MONITOR.set(x.id,x.name)});
}
// Справочник выгрузки: GET /exports/reference (контракт 0.30.0); система без этой операции справочника не даёт (reference.export снят в 0.32.0)
// Справочник выгрузки читается при первом заходе в «Экспорт» (expRefEnsure), а не на старте: старт на большом домене —
// не больше 16 запросов (tests/scale-large.js). Система без getExportReference — справочника нет сразу, без запроса
let expRefP=null,expRefDone=false;
function expRefReset(){
  expRefP=null;expRefDone=!can("getExportReference");EXP_REFSet(null);
  if(!expRefDone&&app==="exp")expRefEnsure();
}
// Ответ чтения, которое сбросил expRefReset (новое чтение /reference), справочник не ставит: ставит только последнее чтение.
// Заказ, начатый до ответа, получает умолчания справочника, и консоль проверяет его заново
function expRefEnsure(){
  if(expRefDone)return Promise.resolve();
  if(expRefP)return expRefP;
  const p=expRefP=expRefLoad().then(ref=>{
    if(expRefP!==p)return;
    EXP_REFSet(ref);expRefDone=true;
    const filled=!!expD&&expNoRef.has(expD);
    expRefFill(expD);
    if(app==="exp")paint();
    if(filled)expCheckSoon();
  });
  return p;
}
// Заказ, начатый до ответа справочника, получает его умолчания: предел файла и первый шрифт, если их не меняли
const expNoRef=new WeakSet();
function expRefFill(d){
  if(!d||!expNoRef.has(d)||!EXP_REF)return;
  expNoRef.delete(d);
  const L=EXP_REF.limits||{},f0=EXP_REF.fonts?.[0];
  if(d.adv.maxmb===4000&&L.maxFileMbDefault)d.adv.maxmb=L.maxFileMbDefault;
  if(!d.adv.font&&f0)d.adv.font=`${f0.id}|${f0.sizes[1]??f0.sizes[0]}`;
}
// Справочник выгрузки с сервера: ответ — справочник или null; ставит его expRefEnsure
async function expRefLoad(){
  return can("getExportReference")?await API.get("/exports/reference").catch(e=>{console.error("expRefLoad",e);return null}):null;
}
// Цель: {include, exclude, gone, fromEvent} ↔ строка раздела («c1», «set:a,b,-c», «folder:…», «gone:имя», «$src»).
// Элемент include — объект {uid} или область {area: folder|server|domain|archive, uid}
function refOf(t){
  if(!t)return"";
  if(t.fromEvent)return"$src";
  return refMake([...t.include.map(x=>x.area?`${x.area}:${x.uid}`:x.uid),...t.gone.map(refGone)],t.exclude);
}
function targetOf(ref){
  if(!ref)return null;
  if(ref==="$src")return{include:[],exclude:[],gone:[],fromEvent:true};
  const t={include:[],exclude:[],gone:[],fromEvent:false};
  refToks(ref).forEach(x=>{
    if(x[0]==="-")t.exclude.push(x.slice(1));
    else if(x.startsWith("gone:"))t.gone.push(x.slice(5).replace(/;/g,","));
    else if(refIsArea(x)){const i=x.indexOf(":");t.include.push({area:x.slice(0,i),uid:x.slice(i+1)})}
    else t.include.push({uid:x});
  });
  return t;
}
const autoNum=v=>typeof v==="string"&&/^-?\d+$/.test(v.trim())?Number(v):v;
// Событие объекта {source:"unit", kinds?, implements?, event} ↔ пункт раздела {sub, kind: код события}. sub — пункт каталога
// с тем же кодом (ручной — у известных событий, «unit» — у событий из описаний видов); виды события из правила хранятся
// в пункте как есть, у нового пункта — виды каталога (кто объявил событие)
function trigCat(t){
  const all=TRIGGER_KINDS.filter(x=>!x.stray&&x.kind===t.event);
  return all.find(x=>!t.kinds||!x.kinds?.length||t.kinds.some(z=>x.kinds.includes(z)))||all[0]||null;
}
function trigNode(t){
  const k=trigCat(t),n={sub:k?k.sub:"unit",kind:t.event,ref:refOf(t.target),match:{...(t.match||{})}};
  if(t.kinds)n.kinds=t.kinds.slice();
  if(t.implements)n.impl=t.implements.slice();
  return n;
}
function trigBody(t){
  const k=triggerKind(t),kinds=t.kinds||(k.kinds?.length?k.kinds:null);
  return Object.assign({source:"unit"},kinds?{kinds:kinds.slice()}:{},t.impl?{implements:t.impl.slice()}:{},
    {event:t.kind,target:targetOf(t.ref),match:Object.fromEntries(Object.entries(t.match||{}).filter(([,v])=>v!==""&&v!=null))});
}
function condNode(c){
  if(c.kind==="time")return{kind:c.kind,sched:c.scheduleId};
  if(c.kind==="mode")return{kind:c.kind,modes:(c.modeIds||[]).slice()};
  return c.kind==="armed"?{kind:c.kind,ref:refOf(c.target),val:c.value!==false}:{kind:c.kind,ref:refOf(c.target)};
}
function condBody(c){
  if(c.kind==="time")return{kind:c.kind,scheduleId:c.sched};
  if(c.kind==="mode")return{kind:c.kind,modeIds:(c.modes||[]).slice()};
  return c.kind==="armed"?{kind:c.kind,target:targetOf(c.ref),value:c.val!==false}:{kind:c.kind,target:targetOf(c.ref)};
}
const ACT_IN={source:"sub",target:"ref",preset:"n",duration:"dur",afterSec:"after",priority:"prio",layoutId:"layout",monitorId:"mon",subject:"subj",pulseMs:"pulse_ms",ruleId:"rule"};
const ACT_OUT=Object.fromEntries(Object.entries(ACT_IN).map(([k,v])=>[v,k]));
// Поля действия системы из каталога (reference.ruleActions[].fields): поле, которое каталог называет сам, идёт как есть —
// без замены имени ACT_IN/ACT_OUT и to ↔ roleId (ответ владельца на уведомление 170936Z, «Сверх запросов», п. 3)
function actCatFields(source,action){return new Set((RULE_REF.actions?.find(x=>x.source===source&&x.action===action)?.fields||[]).map(f=>f.id))}
const CTL_IN={wait:"wait",waitEvent:"waitev",ask:"ask",escalate:"escalate",check:"check",after:"after",abort:"abort"},CTL_OUT=Object.fromEntries(Object.entries(CTL_IN).map(([k,v])=>[v,k]));
function stepNode(a){
  if(a.control){
    const c=CTL_IN[a.control];
    if(c==="wait"||c==="after")return{ctl:c,sec:a.sec};
    if(c==="abort")return{ctl:c};
    if(c==="check")return{ctl:c,what:a.what,ref:refOf(a.target),depth:a.depthSec,params:{...(a.params||{})},yes:a.yes.map(stepNode),no:a.no.map(stepNode)};
    if(c==="waitev")return{ctl:c,ev:trigNode(a.event),sec:a.sec,yes:a.yes.map(stepNode),no:a.no.map(stepNode)};
    if(c==="ask")return{ctl:c,text:a.text,to:a.roleId||"",sec:a.sec,def:a.default,yes:a.yes.map(stepNode),no:a.no.map(stepNode)};
    return{ctl:c,levels:a.levels.map(l=>({to:l.roleId||"",via:l.via,wait:l.waitMin})),stop:a.stop};
  }
  if(a.type==="unitAction")return stepUnitNode(a);
  const n={},own=actCatFields(a.source,a.action);
  Object.entries(a).forEach(([k,v])=>{
    if(k==="roleId"&&a.source==="client"&&!own.has("to")){n.to=v||"";return}
    const f=k==="source"||k==="target"||!own.has(ACT_IN[k])?ACT_IN[k]||k:k;
    n[f]=k==="target"?refOf(v):k==="layoutId"?REF_LAYOUT.get(v)||"":k==="monitorId"?REF_MONITOR.get(v)||"":v;
  });
  return n;
}
function stepBody(a){
  if(a.ctl){
    const c=CTL_OUT[a.ctl],sec=+a.sec||0;
    if(c==="wait"||c==="after")return{control:c,sec};
    if(c==="abort")return{control:c};
    if(c==="check"){const pr=Object.fromEntries(Object.entries(a.params||{}).filter(([,v])=>v!=null&&v!==""));
      return{control:c,what:a.what,target:targetOf(a.ref),...(ckDepth(a.what)?{depthSec:+a.depth||0}:a.depth!=null&&a.depth!==""?{depthSec:+a.depth}:{}),...(Object.keys(pr).length?{params:pr}:{}),yes:(a.yes||[]).map(stepBody),no:(a.no||[]).map(stepBody)}}
    if(c==="waitEvent")return{control:c,event:trigBody(a.ev),sec,yes:(a.yes||[]).map(stepBody),no:(a.no||[]).map(stepBody)};
    if(c==="ask")return{control:c,text:a.text||"",roleId:a.to||null,sec,default:a.def==="yes"?"yes":"no",yes:(a.yes||[]).map(stepBody),no:(a.no||[]).map(stepBody)};
    return{control:c,levels:(a.levels||[]).map(l=>({roleId:l.to||null,via:l.via||"client",waitMin:+l.wait||0})),stop:a.stop==="reset"?"reset":"ack"};
  }
  if(actionKind(a).unit||a.sub==="unit")return stepUnitBody(a);
  const o={},own=actCatFields(a.sub,a.action);
  Object.entries(a).forEach(([k,v])=>{
    if(k==="to"&&a.sub==="client"&&!own.has("to")){if(v)o.roleId=v;return}
    const f=k==="sub"||k==="ref"||!own.has(k)?ACT_OUT[k]||k:k;
    if(f==="target"){o.target=targetOf(v);return}
    if(v===""||v==null)return;
    o[f]=f==="layoutId"?REF_LAYOUT.get(v)||v:f==="monitorId"?REF_MONITOR.get(v)||v:ACT_NUM.includes(f)?autoNum(v):v;
  });
  return o;
}
// Команда объекта в правиле {type:"unitAction", action, target, params} ↔ пункт раздела. У известных команд (ручной
// пункт каталога) параметры — полями пункта, как их читает редактор (preset → n, duration → dur…); у команд из описаний
// видов и незнакомых — как есть, в args: их поля — форма по ActionDescriptor.params. Реле: state булев ↔ pulse/on/off
const ACT_NUM=["preset","port","minutes","afterSec","beforeSec","pulseMs","preSec","fps","speed","holdSec"];
function stepUnitNode(a){
  const k=ACTION_KINDS.find(x=>x.unit&&!x.stray&&x.action===a.action),p=a.params||{};
  const n={sub:k?k.sub:"unit",action:a.action,ref:refOf(a.target)};
  if(!k||k.gen){n.args=ruleClone(p);return n}
  Object.entries(p).forEach(([f,v])=>{
    if(a.action==="output"&&f==="state")return;
    const x=ACT_IN[f]||f;
    // События конца записи: {event, deviceId} ↔ {event, ref} (пункт B11)
    if(f==="endEvents"){n.endEvents=(v||[]).map(e=>({event:e.event,ref:e.deviceId||""}));return}
    n[x]=f==="monitorId"?REF_MONITOR.get(v)||"":v;
  });
  if(a.action==="output")n.state=p.state===false?"off":p.pulseMs?"pulse":"on";
  return n;
}
function stepUnitBody(a){
  const params=a.args?ruleClone(a.args):{};
  Object.entries(a).forEach(([f,v])=>{
    if(["sub","action","ref","args"].includes(f)||v===""||v==null)return;
    if(a.action==="output"&&f==="state")return;
    const x=ACT_OUT[f]||f;
    // endEvents уходят только с duration endEvent и minOrEvent, пустой список — не уходит
    if(x==="endEvents"){if((a.dur==="endEvent"||a.dur==="minOrEvent")&&(v||[]).length)params.endEvents=v.map(e=>({event:e.event,...(e.ref?{deviceId:e.ref}:{})}));return}
    params[x]=x==="monitorId"?REF_MONITOR.get(v)||v:ACT_NUM.includes(x)?autoNum(v):v;
  });
  if(a.action==="output"){params.state=a.state!=="off";if(a.state&&a.state!=="pulse")delete params.pulseMs}
  return{type:"unitAction",action:a.action,target:targetOf(a.ref),params};
}
// Правило: запись API → правило раздела (поля, как их читает редактор) и обратно — содержимое (RuleContent)
function ruleContentNode(r,id){
  const n={id,name:r.name,on:r.enabled,start:r.start==="schedule"?"sched":r.start,run:{mode:r.runMode,modes:[]},menu:r.operatorMenu,rate:r.ratePerMinute,within:r.windowSec,
    sched:r.runAt?{days:r.runAt.days.slice(),at:r.runAt.time,...(r.runAt.everyMin?{every:r.runAt.everyMin}:{}),...(r.runAt.randomShift?{rnd:true}:{})}:null,repeat:r.repeat,
    whenAny:r.whenLogic==="any",condAny:r.condLogic==="any",whenLogic:r.whenLogic,condLogic:r.condLogic,
    when:r.triggers.map(trigNode),cond:r.conditions.filter(c=>c.kind!=="mode").map(condNode),then:r.steps.map(stepNode),
    owner:r.owner,purpose:r.purpose,server:r.serverId||"",runAs:r.runAsRoleId||"system",watch:r.logOnly,chain:r.allowChain,labels:r.labels||[],validFor:r.validForSec??30};
  if(r.logOnlySince)n.watchSince=r.logOnlySince;
  // Условие «Режим объекта» устарело (0.4.0): интерфейс его не показывает, режим сам выключает правила. Условие остаётся в записи и уходит на сервер без изменений
  const hid=r.conditions.map((raw,at)=>({at,raw})).filter(x=>x.raw.kind==="mode");
  if(hid.length)n.condHid=hid;
  return n;
}
function ruleNode(r){
  const n=ruleContentNode(r,r.id);
  Object.assign(n,{created:{by:r.createdBy,at:localStamp(r.createdAt)},changed:{by:r.changedBy,at:localStamp(r.changedAt)},order:r.order,status:r.status||null});
  if(r.mute)n.mute={since:localStamp(r.mute.since),until:localStamp(r.mute.until),by:r.mute.by,why:r.mute.reason};
  return n;
}
function ruleBody(n){
  const cs=(n.cond||[]).map(condBody);
  (n.condHid||[]).forEach(h=>cs.splice(Math.min(h.at,cs.length),0,ruleClone(h.raw)));
  return{name:n.name,enabled:!!n.on,logOnly:!!n.watch,logOnlySince:n.watchSince||null,start:n.start==="sched"?"schedule":n.start,runMode:n.run&&n.run.mode==="manual"?"manual":"always",
    operatorMenu:!!n.menu,ratePerMinute:+n.rate||0,windowSec:n.whenAny&&(n.when||[]).length>1?0:+n.within||0,
    ...(n.whenAny&&(n.when||[]).length>1?{whenLogic:"any"}:n.whenLogic==="all"?{whenLogic:"all"}:{}),...(n.condAny&&(n.cond||[]).length+(n.condHid||[]).length>1?{condLogic:"any"}:n.condLogic==="all"?{condLogic:"all"}:{}),
    runAt:n.start==="sched"&&n.sched?{days:(n.sched.days||[]).slice(),time:n.sched.at||"",...(n.sched.every?{everyMin:+n.sched.every}:{}),...(n.sched.rnd?{randomShift:true}:{})}:null,
    repeat:n.repeat||"skip",triggers:(n.when||[]).map(trigBody),conditions:cs,steps:(n.then||[]).map(stepBody),
    owner:n.owner||"",purpose:n.purpose||"",serverId:n.server||null,runAsRoleId:n.runAs&&n.runAs!=="system"?n.runAs:null,allowChain:n.chain!==false,validForSec:+n.validFor||30,...(n.labels?.length?{labels:n.labels}:{})};
}
// Сценарии задач (start: work, с 0.85.0) эта консоль не показывает: их шагов она не знает. Их экран — в React.
// С 0.86.0 — и правила, чей шаг runWork запускает такую работу: без него правило здесь не прочитать и не сохранить
function ruleKnown(r){
  const runs=l=>Array.isArray(l)&&l.some(a=>a.control==="runWork"||runs(a.yes)||runs(a.no));
  return r.start!=="work"&&!runs(r.steps);
}
// Ответ сервера → правило в кэше. Открыт черновик этого правила — нетронутые поля берут новое значение,
// правки пользователя остаются поверх (как у карточки «Оборудования»)
function ruleSave(x,oldId){
  const n=ruleNode(x),id=oldId||x.id,i=rules.findIndex(r=>r.id===id);
  if(ruleDraft&&ruleDraft.id===x.id&&ruleDraft.snap&&i>=0){
    const live=rules[i],old=ruleDraft.snap,J=JSON.stringify;
    new Set([...Object.keys(n),...Object.keys(old)]).forEach(k=>{if(J(live[k])===J(old[k])){if(k in n)live[k]=ruleClone(n[k]);else delete live[k]}});
    ruleDraft.snap=n;
  }else if(i>=0)rules[i]=n;else rules.push(n);
  if(oldId&&oldId!==x.id){
    ruleFires[x.id]=ruleFires[oldId]||[];delete ruleFires[oldId];ruleHist[x.id]=ruleHist[oldId]||[];delete ruleHist[oldId];
    if(rule===oldId)ruleSet(x.id);
  }
  autoVer.set(x.id,x.version);
  ruleIdxDrop();treeMatchCache.clear();searchMatchCache.clear();
  return n;
}
function ruleDrop(id){
  const i=rules.findIndex(r=>r.id===id);if(i<0)return;
  rules.splice(i,1);delete ruleHist[id];autoVer.delete(id);ruleIdxDrop();   // память «правила камеры» (ruleMemo) — без удалённого
  if(!ruleSpecial(rule)&&rule===id){ruleTabSet("cfg");ruleSet((rules[Math.min(i,rules.length-1)]||{}).id||"overview")}
}
// История версий: подписи пометок — по коду
function verNote(n){
  if(!n)return"";
  if(n.code==="created")return i18n("Правило создано");
  if(n.code==="state")return`${i18n("Состояние")}: ${i18n(RULE_MODE_NAME[n.params.mode])}`;
  if(n.code==="restore")return`${i18n("Возврат к версии")} ${n.params.number}${n.params.edited?`, ${i18n("с дополнительными правками")}`:""}`;
  if(n.code==="undo")return i18n(n.params.state?"Отмена изменения состояния":"Отмена изменения");
  return"";
}
async function ruleHistLoad(id){
  const v=await API.get(`/rules/${id}/versions`);
  ruleHist[id]=v.items.map(x=>({v:x.number,at:localStamp(x.at),by:x.by,snap:ruleContentNode(x.rule,id),note:verNote(x.note)}));
}
// Части времени в часовом поясе системы: день недели и ЧЧ:ММ
function sysParts(iso){
  const p=new Intl.DateTimeFormat("en-US",{timeZone:sysTz,weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date(iso));
  const g=k=>p.find(x=>x.type===k)?.value;
  return{dow:["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].indexOf(g("weekday"))+1,hm:`${g("hour")}:${g("minute")}`};
}
// Запуск: трасса кодами → запись раздела с подписями (label, why, note), как её строил макет
const STEP_WHY={"relay.timeout":"реле не ответило за 2 с","target.gone":"устройство удалено","target.areaGone":"область удалена","target.deviceGone":"устройство удалено",
  "run.stopped":"запуск отменён. Правило изменили или запустили снова","notifier.gone":"оповещатель удалён","target.noRecord":"запись не идёт. Проверять нечего","target.none":"устройство не выбрано","target.noEventDevice":"нет устройства из события","target.areaEmpty":"в области нет подходящих устройств",
  skipped:"запуск пропущен","chain.ruleGone":"правило удалено","chain.ruleOff":"правило выключено","busy.skip":"новое событие пропущено",
  "busy.restart":"предыдущий запуск остановлен, новый запуск начат","busy.queue":"запуск добавлен в очередь после текущего запуска","event.none":"событие не получено"};
function fireDev(id){const n=id?find(id)?.n:null;return n}
function fireWhy(m,ctx){
  if(!m)return"";
  const p=m.params||{},nm=id=>locName(fireDev(id))||id;
  if(STEP_WHY[m.code])return i18n(STEP_WHY[m.code]);
  if(m.code==="device.offline")return`${nm(p.deviceId)}: ${i18n("без связи")}`;
  if(m.code==="role.denied")return`${nm(p.deviceId)}: ${i18n("нет права у роли")} «${ruleRoleName(p.roleId)}»`;
  if(m.code==="device.ruleOff"){const r=rules.find(x=>x.id===p.ruleId);return`${nm(p.deviceId)}: ${i18n("выключена правилом")}${r?` «${r.name}»`:""}`}
  if(m.code==="device.disabled")return`${nm(p.deviceId)}: ${i18n("выключено")}`;
  const t=p.ruleId&&rules.find(x=>x.id===p.ruleId);
  if(m.code==="chain.forbidden")return`${i18n("правило")} «${t?t.name:""}» ${i18n("не разрешает запуск другими правилами")}`;
  if(m.code==="chain.max")return`${i18n("цепочка прервана: больше")} ${p.max} ${i18n("уровней")}`;
  if(m.code==="chain.invalid")return`${i18n("правило")} «${t?t.name:""}»: ${i18n((t&&ruleIssues(t)[0])||"")}`;
  if(m.code==="chain.check"){const c=fireCheck(p.check,ctx);return`${i18n("правило")} «${t?t.name:""}»: ${c.label}${c.why&&c.why!==i18n("запуск пропущен")?` — ${c.why}`:""}`}
  if(m.code==="event.expected")return`${i18n("не подходит: правило ждёт")} «${triggerLabel(trigNode(p.trigger))}»`;
  if(m.code==="event.notInWindow")return`${i18n("следующее событие не пришло в течение")} ${p.sec} ${i18n("с")}`;
  const fail=w=>`${i18n("условие не выполнено")}: ${w}`;
  if(m.code==="cond.time"){const x=sysParts(p.at);return fail(`${i18n("сейчас")} ${ruleDaysText([x.dow])} ${x.hm} — ${i18n("вне расписания")}`)}
  if(m.code==="cond.mode")return i18n("Скрытое условие режима не выполнено");
  if(m.code==="cond.devices"){
    // Код строки — от хука профиля (ruleCondition): незнакомый код показывается как есть, а не как охрана камеры
    const one=x=>x.code==="offline"?`${nm(x.viaId)}: ${i18n("без связи")}`:x.code==="notRecording"?`${i18n("камера")} «${nm(x.deviceId)}» ${i18n("не пишет в архив")}`
      :x.code==="disarmed"||x.code==="armed"?`${i18n("камера")} «${nm(x.deviceId)}» ${i18n(x.code==="disarmed"?"снята с охраны":"на охране")}`
      :x.code==="notSupported"?`«${nm(x.deviceId)}»: ${i18n("система не проверяет это условие у этого объекта")}`:`«${nm(x.deviceId)}»: ${x.code}`;
    return fail(p.items.map(one).join("; ")+(p.more?`; ${i18n("и ещё")} ${p.more}`:""));
  }
  if(/^target\./.test(m.code))return fail(i18n(STEP_WHY[m.code]||""));
  return m.code;
}
function fireCheck(c,ctx){
  const p=c.params||{},out=l=>({label:l,ok:c.ok,...(c.reason?{why:fireWhy(c.reason,ctx)}:{})});
  const dev=id=>id?refName(id):i18n("устройство не определено");
  if(c.code==="cond"){const x=condNode(p.condition);return out(x.kind==="time"?`${i18n("Условие")} «${i18n(condKind(x).label)}»: ${condLabel(x).replace(/^[^:]+: /,"")}`:`${i18n("Условие")}: ${condLabel(x)}`)}
  if(c.code==="window")return out(`${i18n("События пришли в окне")} ${p.sec} ${i18n("с")}`);
  if(c.code==="muted"){const m={until:localStamp(p.until),by:p.by,why:p.reason};return out(`${i18n("Действия не выполнены")}: ${i18n("приглушено до")} ${ruleMuteTill(m)}${m.why?` (${m.by}: ${m.why})`:""}`)}
  if(c.code==="maintenance")return out(`${i18n("Действия не выполнены")}: ${i18n("окно обслуживания")} «${p.name}»`);
  if(c.code==="modeOff")return out(`${i18n("Действия не выполнены")}: ${i18n("выключено режимом")} «${i18n(p.name)}»`);
  if(c.code==="rateHit")return out(`${i18n("Лимит в минуту")}: ${i18n("превышен")} (${p.max})`);
  if(c.code==="rate")return out(`${i18n("Лимит в минуту")}: ${p.n} ${i18n("из")} ${p.max}`);
  if(c.code==="busy")return out(i18n("Прежний запуск ещё шёл"));
  if(c.code==="testOff")return out(i18n("Правило выключено. Проверка покажет, что правило сделает после включения"));
  if(c.code==="event.came")return out(`${i18n("Событие")} «${triggerBare(trigNode(p.trigger))} · ${dev(p.deviceId)}» ${i18n("пришло")}`);
  // Сервер называет событие кодом (event.event) и источником (event.source: unit, system), а не подсистемой консоли
  if(c.code==="event.other"){const ek=p.event.event||p.event.kind,tk=trigCat({event:ek});return out(`${i18n("Событие")} «${tk?triggerBare({sub:tk.sub,kind:ek,match:p.event.match||{}}):ek} · ${dev(p.deviceId)}»`)}
  if(c.code==="event.missing")return out(`${i18n("Событие")} «${triggerLabel(trigNode(p.trigger))}»`);
  return out(c.code);
}
const ESC_VIA_TXT=v=>RULE_ESC_VIA[v]||RULE_ESC_VIA.client;
function fireLabel(m,ctx){
  const p=m.params||{},ck=t=>clockText(t,true);
  if(m.code==="ctl.wait")return`${i18n("Ждать")} ${p.sec} ${i18n("с")}`;
  if(m.code==="ctl.after")return`${i18n("Дождаться конца предыдущего шага")}, ${i18n("не дольше")} ${p.sec} ${i18n("с")}`;
  if(m.code==="ctl.abort")return i18n("Прервать выполнение");
  if(m.code==="ctl.check")return`${i18n("Проверить")}: ${i18n(CHECK_WHAT[p.what]||p.what||"")}${p.depthSec&&ckDepth(p.what)?` ${i18n("за")} ${p.depthSec} ${i18n("с")}`:""}`;
  if(m.code==="ctl.waitEvent")return`${i18n("Ждать событие")} «${triggerBare({sub:p.event.source,kind:p.event.kind,match:p.event.match})}»`;
  if(m.code==="ctl.ask")return`${i18n("Спросить оператора")} «${ruleTplFill(p.text,ctx.vars)}» · ${ruleRoleName(p.roleId)}`;
  if(m.code==="ctl.escalate")return`${i18n("Эскалация")}: ${p.roleIds.map(ruleRoleName).join(" → ")}`;
  if(m.code==="esc.level")return`${i18n("Уровень")} ${p.n}: «${ruleRoleName(p.roleId)}» — ${i18n(p.needed?ESC_VIA_TXT(p.via):"не потребовался")}`;
  if(m.code==="esc.ack")return`${i18n("Квитировал")} ${p.login} ${i18n("в")} ${ck(p.at)} — ${i18n("эскалация остановлена")}`;
  if(m.code==="esc.reset")return`${i18n("Событие закончилось в")} ${ck(p.at)} — ${i18n("эскалация остановлена")}`;
  if(m.code==="esc.none")return i18n("Никто не квитировал. Эскалация закончена");
  if(m.code==="esc.wait")return`${i18n("Ждать квитирования")} ${p.min} ${i18n("мин")} — ${i18n("не квитировали")}`;
  if(m.code==="branch"){const l=(ctlBranches({ctl:CTL_IN[p.control]}).find(([b])=>b===p.branch)||[,p.branch])[1];
    return`${i18n("ветка")} «${i18n(l)}»: ${i18n(p.test?"не выполнилась бы":"пропущена")}`}
  return m.code;
}
function fireNote(m){
  if(!m)return"";
  const p=m.params||{},ck=t=>clockText(t,true);
  if(m.code==="record.untilEnd")return`${i18n("до окончания")} ${i18n(p.trigger?triggerKind({sub:p.trigger.source,kind:p.trigger.kind}).endsOf:"события")} ${i18n("в")} ${ck(p.at)}${p.afterSec?` (+${p.afterSec} ${i18n("с")})`:""}`;
  if(m.code==="chain.level")return`${i18n("уровень цепочки")} ${p.level} (${i18n("максимум")} ${p.max})`;
  if(m.code==="after.ended")return i18n("предыдущий шаг закончился");
  if(m.code==="abort.stop")return i18n("следующие шаги не выполняются");
  if(m.code==="check.yes")return i18n("проверка пройдена");
  if(m.code==="check.none")return i18n("нет устройств для проверки");
  if(m.code==="check.no")return`${i18n("проверка не пройдена")}${p.items&&p.items.length?`: ${p.items.map(id=>refName(id)).join(", ")}${p.more?` ${i18n("и ещё")} ${p.more}`:""}`:""}`;
  if(m.code==="waitEvent.came")return`${i18n("пришло через")} ${p.sec} ${i18n("с")}`;
  if(m.code==="waitEvent.timeout")return`${i18n("не пришло за")} ${p.sec} ${i18n("с")}`;
  if(m.code==="ask.answer")return`${i18n(p.answer==="yes"?"подтвердил":"отклонил")} ${p.login} ${i18n("в")} ${ck(p.at)}`;
  if(m.code==="ask.waiting")return i18n("ждёт ответа оператора");
  if(m.code==="ask.noAnswer")return`${i18n("нет ответа за")} ${p.sec} ${i18n("с")} — ${i18n("засчитано")} «${i18n(p.counted==="yes"?"подтвердил":"отклонил")}»`;
  if(m.code==="escalate.until")return i18n(p.stop==="reset"?"пока не закончится событие":"пока тревогу не квитируют");
  if(m.code==="clock")return ck(p.at);
  return"";
}
function fireNode(f,r){
  const rec={id:f.id,t:clockText(f.at,true),seq:ruleFireSeqSet(ruleFireSeq+1),by:f.by,watch:f.logOnly,src:f.sourceDeviceIds.slice(),
    ev:f.events.map(e=>{const t=trigNode({...e,target:null});return{label:triggerBare(t),sub:t.sub,kind:t.kind,match:{...e.match},ref:e.deviceId||"",t:clockText(e.at,true)}}),
    checks:[],steps:[],res:f.result};
  const ctx={vars:r?ruleVarsOf(r,rec):{}};
  const isMode=c=>c.code==="cond"&&c.params&&c.params.condition&&c.params.condition.kind==="mode";
  // Условие режима скрыто в интерфейсе; выполненное не показываем, невыполненное — причина пропуска
  rec.checks=f.checks.filter(c=>!(isMode(c)&&c.ok)).map(c=>isMode(c)?{label:i18n("Скрытое условие режима не выполнено"),ok:false}:fireCheck(c,ctx));
  let chain=null;   // шаги правила, запущенного «Запустить правило», идут следом с пустым путём
  rec.steps=f.steps.map(s=>{
    const act=s.action?stepNode(s.action):undefined,nested=s.path===""&&s.control;
    if(!nested)chain=act&&act.action==="runrule"&&s.state!=="fail"?rules.find(x=>x.id===act.rule):null;
    const cr=nested&&chain?chain:r,cv=nested&&chain?{...ctx.vars,"правило":chain.name}:ctx.vars;
    const ref=s.deviceId||(s.reason&&s.reason.code==="target.gone"?refGone(s.reason.params.name):s.reason&&s.reason.params&&s.reason.params.token)
      ||(act?act.ref||"":s.label&&s.label.params&&s.label.params.target?refOf(s.label.params.target):"");
    const o={label:act?actionLabelBare(act,{r:cr,vars:cv}):fireLabel(s.label,{vars:cv}),ref,ai:s.path,...(act&&!nested?{act}:{}),...(s.control?{ctl:true}:{}),...(s.skip?{skip:true}:{}),
      st:s.state,why:fireWhy(s.reason,ctx),note:fireNote(s.note),depth:s.depth};
    return o;
  });
  return rec;
}
function fireAdd(ruleId,f){
  const r=rules.find(x=>x.id===ruleId),rec=fireNode(f,r);
  (ruleFires[ruleId]=ruleFires[ruleId]||[]).unshift(rec);
  return rec;
}
async function firesLoad(id){
  const r=rules.find(x=>x.id===id),l=await API.get(`/rules/${id}/fires`);
  ruleFires[id]=l.items.map(f=>fireNode(f,r));
}
// Расписание: запись API ↔ структура библиотеки «Расписания»
const ivCopy=l=>(l||[]).map(x=>x.slice());
function schNode(s){
  const n={id:s.id,name:s.name,kind:s.kind,week:s.week.map(ivCopy),ovr:s.overrides.map(o=>Object.assign({g:o.dayGroupId,m:o.mode},o.dow?{dow:o.dow}:{},o.intervals?{iv:ivCopy(o.intervals)}:{})),
    valid:{...s.valid},cycle:{len:s.cycle.length,start:s.cycle.start,days:s.cycle.days.map(ivCopy)},dates:s.dates.map(d=>({d:d.date,iv:ivCopy(d.intervals)})),
    astro:{win:s.astro.window,off1:s.astro.offsetStartMin,off2:s.astro.offsetEndMin,lat:s.astro.lat,lon:s.astro.lon,tz:s.astro.utcOffsetHours}};
  if(s.builtin)n.builtin=true;
  if(s.owner)n.own={k:s.owner.kind==="rule"?"rule":"maint",id:s.owner.id};
  else if(SCH_OWN_PEND.has(s.id))n.own={k:"rule",id:SCH_OWN_PEND.get(s.id)};
  return n;
}
// Расписание «только здесь» у правила, которого ещё нет на сервере: создаётся без владельца,
// владелец проставляется, когда правило сохранено (ruleApply). Расписание → id черновика правила
const SCH_OWN_PEND=new Map();
const schOwnerBody=o=>!o?null:o.k==="rule"?(autoVer.has(o.id)?{kind:"rule",id:o.id}:null):{kind:"maintenanceWindow",id:o.id};
function schBody(n){
  const a=n.astro||{},c=n.cycle||{};
  return{name:(n.name||"").trim(),kind:n.kind,week:(n.week||[[],[],[],[],[],[],[]]).map(ivCopy),
    overrides:(n.ovr||[]).map(o=>Object.assign({dayGroupId:o.g,mode:o.m},o.dow?{dow:+o.dow}:{},o.iv?{intervals:ivCopy(o.iv)}:{})),
    valid:{from:(n.valid||{}).from||"",to:(n.valid||{}).to||""},cycle:{length:+c.len||1,start:c.start||schIso(new Date()),days:(c.days||[]).map(ivCopy)},
    dates:(n.dates||[]).map(d=>({date:d.d,intervals:ivCopy(d.iv)})),
    astro:{window:a.win||"night",offsetStartMin:+a.off1||0,offsetEndMin:+a.off2||0,lat:+a.lat||0,lon:+a.lon||0,utcOffsetHours:+a.tz||0},
    owner:schOwnerBody(n.own)};
}
// Что ждёт удаления (идёт отсчёт): отметка не в записи, а по id — перечитывание её не снимает
const AUTO_PEND=new Set();
const pendKeep=n=>{if(AUTO_PEND.has(n.id))n._pend=true;return n};
function schSet(x,oldId){
  const n=pendKeep(schNode(x)),i=SCHEDS.findIndex(s=>s.id===(oldId||x.id));
  if(i>=0)SCHEDS[i]=n;else SCHEDS.push(n);
  autoVer.set(x.id,x.version);
  return n;
}
function grpNode(g){return{id:g.id,name:g.name,rules:g.rules.map(({type,...x})=>({t:type,...x}))}}
function grpBody(g){return{name:(g.name||"").trim(),rules:g.rules.map(({t,_gone,...x})=>({type:t,...x}))}}
function grpSet(x){const n=pendKeep(grpNode(x)),i=DAY_GROUPS.findIndex(g=>g.id===x.id);if(i>=0)DAY_GROUPS[i]=n;else DAY_GROUPS.push(n);autoVer.set(x.id,x.version);return n}
// Режим — одно понятие (контракт 0.4.0): выключает правила, все или выбранные. Действует один режим или никакого («Обычная работа»)
// Режимы и действующий режим приходят с сервера: GET /modes, GET /modes/current. code — устаревший код режима, сервер его хранит
function modesApply(M){
  modesVer=M.version;
  UMODES.splice(0,UMODES.length,...M.items.map(m=>Object.assign({id:m.id,name:m.name,sched:m.scheduleId,color:m.color||UM_PALETTE[0],code:m.system||"",sys:!!m.builtin,
    off:{all:!!(m.off&&m.off.all),ids:((m.off&&m.off.ruleIds)||[]).slice()}})).map(pendKeep));
}
const modeBody=m=>({id:m.id,name:(m.name||"").trim(),scheduleId:m.sched||null,system:m.code||"",color:m.color||null,off:{all:!!m.off.all,ruleIds:m.off.ids.filter(x=>rules.some(r=>r.id===x))}});
function modeCurApply(c){umCurSet({id:c.modeId,src:c.source,until:c.until?new Date(c.until):null,by:c.by||""});umRemindPlan()}
async function modeCurLoad(){const c=await API.get("/modes/current");const was=umCur.id+"|"+umCur.src;modeCurApply(c);hdModePaint();ruleIdxDrop();if(was!==umCur.id+"|"+umCur.src&&app==="rules")paint()}
// Всё «Автоматизации» заново: при старте и когда поток потерян
// При старте — правила и расписания: на них ссылаются карточки. Остальное — при заходе в раздел (autoFull)
let autoFullP=null;
function autoFull(){
  if(autoFullP)return autoFullP;
  return autoFullP=autoRest().catch(e=>{autoFullP=null;throw e});
}
async function autoLoad(){
  const [rl,sc]=await Promise.all([["listRules","/rules"],["listSchedules","/schedules"]].map(([op,p])=>can(op)?API.get(p):{items:[]}));
  SCHEDS.length=0;sc.items.forEach(x=>schSet(x));
  // Черновик правила переживает перечитывание: «до» — запись сервера, правки — поверх
  const dr=ruleDraft&&rules.find(r=>r.id===ruleDraft.id),drLive=dr?ruleClone(dr):null;
  rules.length=0;rl.items.filter(ruleKnown).forEach(x=>ruleSave(x));
  if(drLive&&ruleDraft){
    const r=rules.find(x=>x.id===drLive.id);
    if(!r){if(drLive._new)rules.push(drLive);else ruleDraftSet(null)}
    else if(ruleDraft.snap){
      const was=ruleDraft.snap;ruleDraft.snap=ruleClone(r);
      new Set([...Object.keys(drLive),...Object.keys(was)]).forEach(k=>{
        if(JSON.stringify(drLive[k])===JSON.stringify(was[k]))return;
        if(drLive[k]===undefined)delete r[k];else r[k]=ruleClone({v:drLive[k]}).v;
      });
    }
  }
  if(!schLast||!SCHEDS.some(s=>s.id===schLast))schLastSet((SCHEDS.find(s=>!s.builtin)||{}).id||null);
  // Режим виден в шапке консоли на любом экране: режимы и действующий режим читаются при старте
  if(can("getModes"))modesApply(await API.get("/modes"));
  if(can("getModeCurrent"))modeCurApply(await API.get("/modes/current"));
  umReadySet(true);hdModePaint();
  Object.keys(ruleFires).forEach(k=>delete ruleFires[k]);Object.keys(ruleHist).forEach(k=>delete ruleHist[k]);
  ruleFireSeqSet(0);
  // Раздел уже открывали: перечитывается то, что в нём было
  if(autoFullP){autoFullP=null;await autoFull()}
}
async function autoRest(){
  if(can("listRules"))await hwEnsure([...ruleDeviceIds((await API.get("/rules")).items,new Set())]);
  const dg=can("listDayGroups")?await API.get("/day-groups"):{items:[]};
  DAY_GROUPS.length=0;dg.items.forEach(grpSet);
  // Порядок номеров записей — как у макета: правило за правилом, новые запуски первыми
  for(const r of rules){await firesLoad(r.id)}
  await Promise.all(rules.map(r=>ruleHistLoad(r.id)));
}
// Поток: чужие изменения «Автоматизации». Своя запись могла прийти ответом раньше события — тогда ничего
let autoT=null;const autoDirty=new Set();
function autoEvent(m){
  if(m.kind==="objectMode"){modeCurLoad().catch(()=>{});return}   // смена режима, ручное включение, конец срока
  if(m.kind==="modes"&&m.version===modesVer)return;
  if(m.type==="entity.changed"&&m.version&&autoVer.get(m.entityId)===m.version)return;
  if(m.type==="entity.created"&&autoVer.has(m.entityId))return;
  if(m.type==="entity.deleted"&&!autoVer.has(m.entityId)&&m.kind!=="ruleFire")return;
  // Запуск, который ждал, меняется на месте: событие приходит и об известной записи
  if(m.kind==="ruleFire"){const id=m.payload&&m.payload.ruleId;if(id&&(m.type==="entity.changed"||!(ruleFires[id]||[]).some(f=>f.id===m.entityId)))autoDirty.add("fires:"+id)}
  else if(m.kind==="rule"&&m.type==="entity.changed")autoDirty.add("rule:"+m.entityId);
  else autoDirty.add(m.kind);
  clearTimeout(autoT);autoT=setTimeout(autoFlush,60);
}
async function autoFlush(){
  const d=[...autoDirty];autoDirty.clear();
  try{
    for(const k of d){
      if(k.startsWith("rule:")){const id=k.slice(5);if(!rules.some(r=>r.id===id))continue;ruleSave(await API.get(`/rules/${id}`));await ruleHistLoad(id)}
      else if(k.startsWith("fires:")){if(rules.some(r=>r.id===k.slice(6)))await firesLoad(k.slice(6))}
      else if(k==="rule"){const l=await API.get("/rules");const keep=new Set(l.items.map(x=>x.id));rules.filter(r=>!r._new&&!keep.has(r.id)).map(r=>r.id).forEach(ruleDrop);l.items.filter(ruleKnown).forEach(x=>{if(autoVer.get(x.id)!==x.version)ruleSave(x)})}
      else if(k==="schedule"){const l=await API.get("/schedules");SCHEDS.length=0;l.items.forEach(x=>schSet(x))}
      else if(k==="dayGroup"){const l=await API.get("/day-groups");DAY_GROUPS.length=0;l.items.forEach(grpSet)}
      else if(k==="modes"){modesApply(await API.get("/modes"));await modeCurLoad()}
    }
  }catch(e){}
  ruleIdxDrop();treeMatchCache.clear();searchMatchCache.clear();
  if(app==="rules"||app==="hw")paint();
}
// Быстрые групповые по правилам: состояние, приглушение — один запрос, частичный успех
async function rulesUpdate(items){
  const res=await API.post("/rules/update",{idempotencyKey:opKey(),items:items.map(x=>Object.assign({ruleId:x.ruleId,version:autoVer.get(x.ruleId)},x))});
  res.done.forEach(x=>ruleSave(x));
  await Promise.all(res.done.map(x=>ruleHistLoad(x.id)));
  return res;
}

function walk(fn,list,parent){(list||[]).forEach(n=>{fn(n,parent);walk(fn,n.devices,n)})}
function unallocId(domainId){return"unalloc:"+domainId}
function unallocNode(d){return{id:unallocId(d.id),type:"unalloc",name:"Нераспределённые серверы",online:true,domainId:d.id,servers:d.unallocServers}}
function unallocList(domainId){return domains.find(d=>d.id===domainId)?.unallocServers||[]}
function walkAll(fn){
  domains.forEach(d=>{
    fn(d,null);
    d.servers.forEach(s=>{fn(s,d);walk(fn,s.devices,s)});
    const ua=unallocNode(d);
    fn(ua,d);
    d.unallocServers.forEach(s=>fn(s,ua));
  });
  walk(fn,devicePool,null);
}
const ACFA_NODE_IDS=new Set();
function markAcfa(list,inside=false){(list||[]).forEach(n=>{const under=inside||handOf(n,"acfa");if(under)ACFA_NODE_IDS.add(n.id);markAcfa(n.devices,under)})}
function remakeAcfa(){ACFA_NODE_IDS.clear();markAcfa(devicePool);servers.forEach(s=>markAcfa(s.devices))}
// На время одной отрисовки кэш не меняется: производные карты (папки объекта, камеры сервера) собираются один раз.
// Сам find идёт по постоянному индексу (hwIdx), withFind ему не нужен
let findMemo=null;
function withFind(fn){
  if(findMemo)return fn();
  findMemo={};
  try{return fn()}finally{findMemo=null}
}
// Индекс кэша: id → {n, p} одним проходом вместо перебора всего кэша на каждый find (квадрат «строк × кэш»).
// Слои — в порядке прежнего поиска: объекты дерева (walkAll; повтор id — последний), папки (последний), хранилища и тома
// (первый). Индекс держит ссылки на объекты, поэтому правка полей (имя, связь, запись) его не трогает. Состав списков кэша
// и родителя узла меняют только места с hwIdxDrop: индекс сбрасывается (поколение +1) и собирается заново при первом find.
// Строки перечня (hwAddRow), созданные объекты, папки, хранилища и тома дописываются в готовый индекс точечно (hwIdxAdd…):
// страница ветки или волна поиска — сотни строк, пересборка на каждую вернула бы квадрат
function hwIdxDrop(){hwIdxSet(null);hwIdxGenSet(hwIdxGen+1)}
// Поля узла со списками других узлов: черновик карточки (cardRestoreNode, cardKeepNode) кладёт в них копии — состав меняется
const IDX_KEYS=new Set(["servers","unallocServers","vols","folders"]);
function hwIdxBuild(){
  const core=new Map(),fold=new Map(),ar=new Map(),vol=new Map(),sv=new Map();
  walkAll((n,p)=>core.set(n.id,{n,p}));
  servers.forEach(s=>{if(!sv.has(s.id))sv.set(s.id,s)});
  walkFolders((f,p)=>fold.set(f.id,{n:f,p}));
  arch.forEach(a=>{if(!ar.has(a.id))ar.set(a.id,a);(a.vols||[]).forEach(v=>{if(!vol.has(v.id))vol.set(v.id,v)})});
  return hwIdxSet({core,fold,ar,vol,sv});
}
// Сервер по id из общего списка servers (как servers.find) — по индексу
function serverById(id){const o=hwIdxGet().sv.get(id)||null;return IDX_GUARD.on?idxGuard("serverById",id,o,()=>servers.find(x=>x.id===id)||null):o}
function hwIdxGet(){return hwIdx||hwIdxBuild()}
// Новый узел дерева со всей начинкой — в готовый индекс. walkAll спускается в devices серверов домена и устройств, но не
// домена, «нераспределённых» и их серверов; родитель не из дерева (или уже другой объект) — тоже сброс: прежний поиск
// такой узел не нашёл бы, пусть решает пересборка
function hwIdxAdd(n,p){
  if(!hwIdx)return;
  const e=p&&hwIdx.core.get(p.id);
  if(p&&(!e||e.n!==p||handOf(p,"domain")||p.type==="unalloc"||e.p?.type==="unalloc")){hwIdxDrop();return}
  const core=hwIdx.core;core.set(n.id,{n,p});walk((x,q)=>core.set(x.id,{n:x,p:q}),n.devices,n);
}
function hwIdxAddFolder(f,parent){if(hwIdx){hwIdx.fold.set(f.id,{n:f,p:parent||null});walkFolders((x,q)=>hwIdx.fold.set(x.id,{n:x,p:q}),f.folders||[],f)}}
function hwIdxAddArch(a){if(hwIdx){if(!hwIdx.ar.has(a.id))hwIdx.ar.set(a.id,a);(a.vols||[]).forEach(hwIdxAddVol)}}
function hwIdxAddVol(v){if(hwIdx&&!hwIdx.vol.has(v.id))hwIdx.vol.set(v.id,v)}
// Сторож индекса — только в проверках. tests/ui-harness.js ставит window.UiCheck (check_ui.py, check_scale.py, страницы
// сценариев ?selftest-run), ?selftest — страница самопроверки. Ответ индекса сверяется с прежним перебором; расхождение —
// строка FAIL в отчёте сценария (с id и вызовом), индекс сбрасывается, find отдаёт ответ перебора. Так правка кэша,
// что забыла hwIdxDrop, падает в проверках, а не тихо врёт. У оператора (нет UiCheck и ?selftest) сверки нет.
// Перебор find — весь кэш: на большом сверяется каждый k-й вызов, k = объектов в кэше / 4 000 (до 4 000 шагов на вызов)
function idxGuardFlush(){const g=IDX_GUARD;if(g.ok)g.bad.splice(0).forEach(m=>g.ok(false,m))}
function idxGuardText(o){
  if(!o)return"нет";
  if(!("n" in o&&"p" in o))return`${o.type||"?"} ${o.id}`;
  return`${o.n.type||"?"} ${o.n.id}`+(o.p?` под ${o.p.type||"?"} ${o.p.id}`:" без родителя");
}
function idxGuardBad(what,id,got,want){
  const g=IDX_GUARD;g.n++;
  if(g.n>5)return;
  const at=(new Error().stack||"").split("\n").slice(1).filter(l=>!/idxGuard|findWalk|\bfind \(|ById \(|folderParent \(/.test(l)).slice(0,3)
    .map(l=>l.trim().replace(/^at /,"").replace(/\(?\S*?:(\d+):\d+\)?$/,":$1")).join(" ← ");
  const m=`сторож индекса: ${what}(${id}) — индекс «${idxGuardText(got)}», перебор «${idxGuardText(want)}»: правка кэша без hwIdxDrop; вызов ${at}`;
  console.error(m);g.bad.push(m);idxGuardFlush();
}
// Сверить ответ индекса с перебором (только в проверках). Не совпало — сброс и ответ перебора
function idxGuard(what,id,got,walkFn,same){
  const want=walkFn();
  if(same?same(got,want):got===want)return got;
  idxGuardBad(what,id,got,want);hwIdxDrop();
  return want;
}
function idxGuardDue(){const k=Math.ceil((hwIdx?.core.size||0)/4000)||1;return++IDX_GUARD.k%k===0}
// Прежний find перебором — эталон сторожа
function findWalk(id){
  let o;walkAll((n,p)=>{if(n.id===id)o={n,p}});
  if(!o){let f=null,fp=null;walkFolders((x,q)=>{if(x.id===id){f=x;fp=q}});if(f)o={n:f,p:fp}}
  if(!o){const a=arch.find(x=>x.id===id);if(a)o={n:a,p:archOwner(a)}}
  if(!o&&typeof id==="string")for(const a of arch){const v=(a.vols||[]).find(x=>x.id===id);if(v){o={n:v,p:arch.find(x=>x.id===v.archId)||null};break}}
  return o;
}
// «Нераспределённые» — узел, который walkAll собирает заново: тот же, если тот же домен и тот же список серверов
function findSameNode(a,b){return a===b||!!a&&!!b&&a.type==="unalloc"&&b.type==="unalloc"&&a.id===b.id&&a.servers===b.servers}
function findSame(a,b){return!a||!b?!a===!b:findSameNode(a.n,b.n)&&findSameNode(a.p,b.p)}
let find=function(id){
  const X=hwIdxGet();
  let o=X.core.get(id);
  if(!o)o=X.fold.get(id);
  if(!o){const a=X.ar.get(id);if(a)o={n:a,p:archOwner(a)}}
  if(!o){const v=X.vol.get(id);if(v)o={n:v,p:archById(v.archId)}}
  if(IDX_GUARD.on&&idxGuardDue())o=idxGuard("find",id,o,()=>findWalk(id),findSame);
  // Ничего не выбрано (областей нет, sel — null) — объекта нет (запрос w2c 083741Z, п. 1)
  if(typeof id!=="string")return o;
  if(!o&&id.startsWith("gpu:")){const sv=servers.find(x=>x.id===id.slice(4));if(sv&&serverGpu(sv))o={n:gpuNode(sv),p:sv}}
  if(!o&&id.startsWith("norec:")){const d=domains.find(x=>x.id===id.slice(6));if(d)o={n:norecNode(d.id),p:d}}
  if(!o&&id.startsWith("nofolder:")){const d=domains.find(x=>x.id===id.slice(9));if(d)o={n:nofolderNode(d.id),p:d}}
  if(!o&&id.startsWith("found:")){const d=domains.find(x=>x.id===id.slice(6));if(d)o={n:foundNode(d.id),p:d}}
  if(!o&&id.startsWith("fdev:")){
    const[,did,rid]=id.split(":");const r=foundRowById(did,rid);
    if(r)o={n:{id,type:"founddev",name:r.discoveredName||r.ip,row:r,domainId:did,online:true},p:foundNode(did)};
  }
  return o;
};
function findSet(f){return find=f}
function norecId(did){return"norec:"+did}
function norecNode(did){return{id:norecId(did),type:"norec",name:"Без записи",domainId:did,online:true}}
function norecList(did){return unrecordedCameras(did)}
// Устройства верхнего уровня без сервера: в раскладке по серверам стоят прямо под доменом
function serverlessDevices(did){return devicePool.filter(d=>DEVICE_DOMAIN[d.id]===did&&!cameraTreeServer(d.id))}
function cam(id){let x;walkAll(n=>{if(n.id===id)x=n});return x}
// Сервер устройства: у камеры и регистратора — тот, к которому они подключены;
// у прочих — через архив, на котором ведётся запись (у служб — владелец)
function srv(id){
  let f=find(id);
  while(f){
    const n=f.n;
    if(handOf(n,"server"))return n;
    // Пробел A37: корневой объект СКУД, как камера и IP-сервер, ставят на сервер свойством serverId; дочерний берёт сервер корня
    if(n.srvId&&(handCam(n)||handOf(n,"ipsrv")||handOf(n,"acfa"))){const s=serverById(n.srvId);if(s)return s}
    if(n.arch&&n.rec&&n.rec!=="none"){
      const a=archById(n.arch),s=a&&serverById(a.server);
      if(s)return s;
    }
    f=f.p?find(f.p.id):null;
  }
  return null;
}
function srvName(id){return srv(id)?.name||i18n("не записывается")}
// У NVR связь с сервером задаётся архивами его камер.
function cameraTreeServer(id){
  const s=srv(id);if(s)return s;
  const n=find(id)?.n;
  return handOf(n,"ipsrv")?ipsrvCameras(n).map(c=>srv(c.id)).find(Boolean)||null:null;
}
function kids(n){
  if(handOf(n,"folder"))return[...(n.folders||[]),...folderDeviceNodes(n)];
  if(handOf(n,"domain"))return n.servers||[];
  if(n.type==="unalloc")return n.servers||[];
  if(handOf(n,"server")&&isUnallocated(n.id))return[];
  return n.devices||[];
}
function path(id){const c=[];let f=find(id);while(f){c.unshift(f.n);if(!f.p)break;f=find(f.p.id)}return c}
function hasAncestorType(n,type){
  let f=find(n.id);
  while(f&&f.p){
    if(f.p.type===type)return true;
    f=find(f.p.id);
  }
  return false;
}
function ipsrvOwnerNode(n){
  let f=find(n.id);
  while(f&&f.p){
    if(handOf(f.p,"ipsrv"))return f.p;
    f=find(f.p.id);
  }
  return null;
}
function ipsrvBaseIdentifier(ipsrv){
  if(!ipsrv)return"";
  if(ipsrv.identifier!=null&&ipsrv.identifier!==""&&ipsrv.identifier!=="Авто")return String(ipsrv.identifier).trim();
  if(ipsrv.short!=null&&/^\d+$/.test(String(ipsrv.short)))return String(ipsrv.short);
  return"";
}
function ipsrvCameraVideoChannel(cam,ipsrv){
  if(!cam||!ipsrv)return"";
  if(cam.vch!=null&&String(cam.vch).trim()!=="")return String(cam.vch).trim();
  const ps=String(ipsrv.short??"").trim(),cs=String(cam.short??"").trim();
  if(ps&&cs.startsWith(ps+".")){
    const tail=cs.slice(ps.length+1).split(".")[0];
    if(/^\d+$/.test(tail))return tail;
  }
  if(cam.ch!=null&&String(cam.ch).trim()!=="")return String(cam.ch);
  const cams=(ipsrv.devices||[]).filter(x=>handCam(x));
  const i=cams.findIndex(x=>x.id===cam.id);
  return i>=0?String(i+1):"";
}
function showTreeIdTag(n){
  if(handOf(n,"ipsrv"))return true;
  if(handCam(n)&&ipsrvOwnerNode(n))return true;
  if(hasAncestorType(n,"ipsrv"))return false;
  return true;
}
function domainOf(serverId){return domains.find(d=>d.servers.some(s=>s.id===serverId))||null}
function unallocDomainOf(serverId){return domains.find(d=>d.unallocServers.some(s=>s.id===serverId))?.id||null}
function isUnallocated(serverId){return domains.some(d=>d.unallocServers.some(s=>s.id===serverId))}
function takeServer(serverId){
  for(const d of domains){
    let i=d.servers.findIndex(s=>s.id===serverId);
    if(i>=0){hwIdxDrop();return d.servers.splice(i,1)[0]}
    i=d.unallocServers.findIndex(s=>s.id===serverId);
    if(i>=0){hwIdxDrop();return d.unallocServers.splice(i,1)[0]}
  }
  return null;
}
// Что удалит исключение сервера из домена — по Axxon One: макросы, раскладки, карты, группы объектов, роли и пользователи,
// которые создали на сервере. Числа — от сервера (ownCfg). Нет поля или нет одного из чисел — окно называет только виды настроек.
// Английские формы здесь, а не в словаре: «карта» в словаре — card (SD-карта)
const OWN_CFG=[["macros","макрос|макроса|макросов","macro|macros"],["layouts","раскладка|раскладки|раскладок","layout|layouts"],["maps","карта|карты|карт","map|maps"],["groups","группа объектов|группы объектов|групп объектов","object group|object groups"],["roles","роль|роли|ролей","role|roles"],["users","пользователь|пользователя|пользователей","user|users"]];
const ownCfgWord=(n,ru,en)=>uiLang==="en"?en.split("|")[n===1?0:1]:plural(n,ru);
// Сумма по серверам; null — хотя бы один сервер не сообщил чисел
function ownCfgSum(list){
  const sum={};
  for(const s of list){
    const c=s.ownCfg;
    if(!c||OWN_CFG.some(([k])=>typeof c[k]!=="number"))return null;
    OWN_CFG.forEach(([k])=>sum[k]=(sum[k]||0)+c[k]);
  }
  return sum;
}
function excludeLossHtml(list){
  const c=ownCfgSum(list),one=list.length===1;
  if(!c)return`<li>${i18n(one?"Сервер удалит настройки, которые создали на этом сервере: макросы, раскладки, карты, группы объектов, роли и пользователей. Сервер не сообщил их число.":"Серверы удалят настройки, которые создали на этих серверах: макросы, раскладки, карты, группы объектов, роли и пользователей. Не все серверы сообщили их число.")}</li>`;
  const have=OWN_CFG.filter(([k])=>c[k]>0);
  if(!have.length)return`<li>${i18n(one?"На этом сервере не создали настроек: макросов, раскладок, карт, групп объектов, ролей и пользователей. Сервер ничего не удалит.":"На этих серверах не создали настроек: макросов, раскладок, карт, групп объектов, ролей и пользователей. Серверы ничего не удалят.")}</li>`;
  return`<li>${i18n(one?"Сервер удалит настройки, которые создали на этом сервере":"Серверы удалят настройки, которые создали на этих серверах")}:<ul class="bk-del bk-loss">${have.map(([k,ru,en])=>`<li><b>${c[k]}</b> ${escHtml(ownCfgWord(c[k],ru,en))}</li>`).join("")}</ul>${i18n("Консоль не сможет вернуть эти настройки.")}</li>`;
}
const SESSION_WARN="Консоль вошла через этот сервер. Когда сервер выйдет из домена, консоль закроет сессию. Чтобы продолжить, войти через другой сервер домена.";
function excludeFromDomain(serverId){
  const dom=domainOf(serverId),s=servers.find(x=>x.id===serverId);
  if(!s||!dom)return;
  askConfirm("Исключить сервер из домена?",`<ul class="bk-del"><li>${i18n("Сервер")} «${escHtml(locName(s))}» ${i18n("выйдет из домена")} «${escHtml(locName(dom))}».</li>${excludeLossHtml([s])}<li>${i18n("Останется: сервер в списке нераспределённых серверов этого домена. Его можно добавить снова.")}</li></ul>`,
    ME_SERVER===serverId?SESSION_WARN:"",
    i18n("Исключить"),()=>excludeFromDomainRun(serverId),{html:true,typeCount:1,countLabel:"Чтобы подтвердить, ввести число серверов"});
}
function excludeFromDomainRun(serverId){
  const dom=domainOf(serverId),s=servers.find(x=>x.id===serverId);
  if(!s||!dom)return;
  serversAssign([{s,domainId:dom.id,allocated:false}]).then(res=>{
    if(!res.done.length){toast(problemText(res.failed[0]?.code,s));return}
    hwApplyServer(res.done[0]);
    open.add(dom.id);open.add(unallocId(dom.id));selSet(s.id);
    resetUnallocDisplay(dom.id);
    toast(i18n("Консоль исключила сервер «{сервер}» из домена «{домен}»").replace("{сервер}",locName(s)).replace("{домен}",locName(dom)));paint();
    if(ME_SERVER===serverId)sessionClosedByExclude(s);
  }).catch(e=>toast(problemText(e,s)));
}
// Сервер сессии исключён: вход через него больше не действует (Axxon One выгружает интерфейс и просит войти снова).
// В консоли VMS — на страницу входа; на стенде без адреса входа — окно, «Войти снова» перезагружает страницу
function sessionClosedByExclude(s){
  apiLoggedOutSet(true);
  const login=pageMeta("consolem-login");
  if(login){location.assign(new URL(login,location.href).href);return}
  const again=()=>location.reload();
  askConfirm("Сессия закрыта",`<p>${i18n("Сервер")} «${escHtml(locName(s))}» ${i18n("вышел из домена. Консоль вошла через этот сервер, поэтому консоль закрыла сессию.")}</p><p>${i18n("Чтобы продолжить, войти через другой сервер домена.")}</p>`,"","Войти снова",again,{html:true,noCancel:true,onCancel:again});
}
// Серверы в домен и из него — групповым переносом, как база одним POST /servers/assign: одна операция POST /operations
// с шагами move (родитель — домен приёма, null — исключить в своём домене; отпечаток — в params шага).
// Итог прежней формой {done: записи серверов, failed: [{serverId, code}]}. Сервер, принятый камерой («камера-коробка»),
// в итоге — как в базе: строкой сервера в домене приёма (шаг ok, items[].createdId — uid камеры); камера — в кэш
// Состав серверов в доменах поменялся — лицензия читается заново (и после отказа: кэш мог устареть)
async function serversAssign(list){
  try{return await serversAssignRun(list)}finally{srvLicSoon()}
}
async function serversAssignRun(list){
  // Флаги шага move — только по признаку системы (запрос владельца 162320Z, контракт 0.70.0): бэкенд старше 0.62.0 отвечает
  // 422 на незнакомое поле шага. Без moveWaitLink мастер не ждёт связи: сервер без связи принимается сразу, как до 0.62.0
  const wl=can("feature:moveWaitLink"),cl=can("feature:moveCheckLicense");
  if(!wl)list=list.map(x=>x.gate?Object.assign({},x,{gate:false}):x);
  // Мастер (gate): приём ждёт связи. Сервер без связи — своей операцией: «Отменить» отменяет только его.
  // Отказ одной части не отнимает итог остальных: её серверы идут в failed
  if(list.length>1&&list.some(x=>x.gate&&x.allocated&&x.s.online===false)){
    const lone=list.filter(x=>x.gate&&x.allocated&&x.s.online===false),rest=list.filter(x=>!lone.includes(x)),out={done:[],failed:[],waiting:[]};
    for(const part of[rest,...lone.map(x=>[x])]){
      if(!part.length)continue;
      try{
        const r=await serversAssignRun(part);
        out.done.push(...r.done);out.failed.push(...r.failed);out.waiting.push(...r.waiting);
      }catch(e){part.forEach(x=>out.failed.push({serverId:x.s.id,code:e?.problem?.code||"UNKNOWN",params:e?.problem?.params}))}
    }
    return out;
  }
  const gated=list.some(x=>x.gate&&x.allocated);
  let steps=list.map(x=>Object.assign({uid:x.s.id,move:x.allocated?x.domainId:null},x.allocated&&x.s.fingerprint?{params:{fingerprint:x.s.fingerprint}}:{},x.allocated&&cl?{checkLicense:true}:{},x.gate&&x.allocated?{waitLink:true}:{}));
  // Версия нужна каждому шагу move: чего кэш не знает (сервер из находок), читается по ids. Запись коробки читается
  // заранее: после приёма её нет, а строка итога — она
  const expected=Object.fromEntries(list.filter(x=>hwVer.has(x.s.id)).map(x=>[x.s.id,hwVer.get(x.s.id)]));
  const unknown=steps.map(x=>x.uid).filter(id=>!(id in expected)),boxIds=list.filter(x=>x.allocated&&x.s.cls==="camera").map(x=>x.s.id);
  const pre=new Map();
  if(unknown.length||boxIds.length)(await unitsByIds([...new Set([...unknown,...boxIds])])).forEach(u=>{pre.set(u.uid,u);if(!(u.uid in expected))expected[u.uid]=u.version});
  const ok=[],failed=[],made=new Map(),waiting=[];
  // Отказ — по строке, как у /servers/assign базы: сервера без версии (его уже нет) в операции нет — отказ его строки;
  // операцию целиком отклонили из-за одного сервера (params.targetId: версия, занят) — отказ его строки, остальные — снова
  const drop=(uid,code,params)=>{failed.push({serverId:uid,code,params});steps=steps.filter(x=>x.uid!==uid)};
  steps.filter(x=>!(x.uid in expected)).forEach(x=>drop(x.uid,"NOT_FOUND"));
  while(steps.length){
    let op;
    try{op=await opRun(steps,Object.fromEntries(steps.map(x=>[x.uid,expected[x.uid]])),gated)}
    catch(e){
      const t=e?.problem?.params?.targetId;
      if(e?.status>=400&&e.status<500&&t&&steps.some(x=>x.uid===t)){drop(t,e.problem.code||"UNKNOWN",e.problem.params);continue}
      if(!e?.problem||e.status>=500||!e.status)throw e;
      steps.forEach(x=>failed.push({serverId:x.uid,code:e.problem.code||"UNKNOWN",params:e.problem.params}));break;
    }
    (op.items||[]).forEach(it=>{
      const x=steps[it.index];if(!x)return;
      if(gated&&it.state==="wait"&&it.waitsFor==="link"){
        const w={opId:op.id,uid:x.uid,domainId:x.move,since:op.createdAt||new Date().toISOString()};
        waiting.push(w);lnkAdopt(w);return;
      }
      if(it.state!=="ok"){failed.push({serverId:x.uid,code:it.code||"UNKNOWN",params:it.params});return}
      if(it.createdId&&it.createdId!==x.uid)made.set(x.uid,{created:it.createdId,domainId:x.move});else ok.push(x.uid);
    });
    break;
  }
  const done=[],got=ok.length?await unitsByIds(ok):[];
  got.forEach(u=>{
    hwVer.set(u.uid,u.version);
    if(handScreen(u.kind)==="server")done.push(unitRec(u));else{hwAddUnits([u]);hwReloadSoon()}
  });
  // Коробка принята камерой: строка итога — запись сервера в домене приёма, как база; камера — в кэш, списки — перечитать
  if(made.size){
    list.forEach(x=>{const m=made.get(x.s.id);if(!m)return;
      const u=pre.get(x.s.id),r=u?unitRec(u):{id:x.s.id,name:x.s.name,ip:x.s.ip,port:x.s.port||20111,online:x.s.online,class:x.s.cls};
      done.push(Object.assign(r,{domainId:m.domainId,allocated:true}))});
    (await unitsByIds([...made.values()].map(m=>m.created))).forEach(u=>{hwVer.set(u.uid,u.version);hwAddUnits([u])});
    hwReloadSoon();
  }
  // Принятого шага нет среди объектов (сервер не назвал созданное) — перечитать
  if(got.length<ok.length)hwReloadSoon();
  return{done,failed,waiting};
}
const unallocDisplayCache={};
function unallocRowFrom(s,added){
  return{id:s.id,name:s.name,ip:s.ip||"",online:s.online!==false,port:s.port,added:!!added,cls:s.cls};
}
function resetUnallocDisplay(domainId){
  if(domainId)delete unallocDisplayCache[domainId];
  else Object.keys(unallocDisplayCache).forEach(k=>delete unallocDisplayCache[k]);
}
function unallocDisplayList(domainId){
  const live=unallocList(domainId);
  let cache=unallocDisplayCache[domainId];
  if(!cache){
    cache=unallocDisplayCache[domainId]=live.map(s=>unallocRowFrom(s,false));
    return cache;
  }
  const liveIds=new Set(live.map(s=>s.id));
  const cacheIds=new Set(cache.map(r=>r.id));
  live.forEach(s=>{if(!cacheIds.has(s.id))cache.push(unallocRowFrom(s,false))});
  unallocDisplayCache[domainId]=cache.filter(r=>r.added||liveIds.has(r.id));
  return unallocDisplayCache[domainId];
}
// Сервер встал в домен (ответ сервера): строка в «Нераспределённых» остаётся
// с пометкой «Добавлен», чтобы список не прыгал под рукой
function placeInDomain(r){
  const prevSel=sel;
  const d=domainById(r.domainId)||domains[0];
  unallocDisplayList(d.id);
  hwApplyServer(r);
  const s=servers.find(x=>x.id===r.id);
  open.add(d.id);
  const row=unallocDisplayCache[d.id]?.find(x=>x.id===r.id);
  if(row){row.added=true;row.name=s.name;row.ip=s.ip||"";row.online=s.online!==false}
  else unallocDisplayCache[d.id].push(unallocRowFrom(s,true));
  if(prevSel===r.id)selSet(unallocId(d.id));
  treeMatchCache.clear();searchMatchCache.clear();
  paint();
  if(document.getElementById("wiz")?.classList.contains("open")&&wizd.mode==="server-add")wd();
}
function addToDomain(serverId,domainId,sure){
  const d=domainById(domainId)||domains[0],s=servers.find(x=>x.id===serverId);
  if(!s)return Promise.resolve(false);
  {const why=srvLicWhy(d.id,[s]);if(why){toast(why);return Promise.resolve(false)}}
  // Без сверки отпечатка в домен можно принять чужую коробку
  if(s.fingerprint&&!sure)return new Promise(done=>askConfirm("Сверьте отпечаток",`<p>${escHtml(locName(s))}${s.cls==="camera"?` · ${i18n("камера")}`:""}</p><p><code id="fpShown">${escHtml(s.fingerprint)}</code></p><p class="sub">${i18n("Сравнить с отпечатком на коробке. Без сравнения можно добавить в домен чужую коробку")}</p>`,"",i18n("Отпечаток совпал, добавить"),()=>addToDomain(serverId,domainId,true).then(done),{html:true}));
  return serversAssign([{s,domainId:d.id,allocated:true}]).then(res=>{
    res.done.forEach(placeInDomain);
    if(res.failed.length)toast(problemText(res.failed[0].code,s));
    return res.done.length>0;
  }).catch(e=>{toast(problemText(e,s));return false});
}
// Сверка пачкой: без неё в домен можно принять чужую коробку так же легко, как и по одной
function askFingerprints(list,onOk){
  const rows=list.map(s=>`<li>${escHtml(locName(s))}${s.ip?` · ${escHtml(s.ip)}`:""}<code>${escHtml(s.fingerprint)}</code></li>`).join("");
  askConfirm(list.length===1?i18n("Сверьте отпечаток"):`${i18n("Сверьте отпечатки")}: ${list.length}`,
    `<ul class="fp-list">${rows}</ul><p class="sub">${i18n("Сравнить с отпечатком на коробке. Без сравнения можно добавить в домен чужую коробку")}</p>`,
    "",i18n("Отпечатки совпали, добавить"),onOk,{html:true,rawTitle:true});
}
function goAddedServer(serverId){
  closeWizard();
  openNode(serverId,{app:"hw",view:"cam",tab:"gen"});
  hwFlashLanding();
}
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({addToDomain,cam:function(...a){return cam.apply(this,a)},excludeFromDomain,expRefLoad,
  find:function(...a){return find.apply(this,a)},goAddedServer,kids,path,serverById,
  srv:function(...a){return srv.apply(this,a)}});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,DEVICE_CATALOG,DEVICE_MODELS,i18n,locName,onReg,open,rule,ruleSet,ruleTabSet,searchMatchCache,sel,selSet,
  treeMatchCache,uiLang} from "./boot.js";
import {API,apiLoggedOutSet,can,detAkClashSet,detAkFamSet,domains,handCam,handOf,handScreen,hwIdx,hwIdxGen,
  hwIdxGenSet,hwIdxSet,hwVer,IDX_GUARD,KINDS,opRun,pageMeta,servers,unitRec,unitsByIds} from "./data-kinds.js";
import {hwAddUnits,hwApplyServer,hwEnsure,hwReloadSoon,problemText} from "./schema-forms.js";
import {arch,archById,archOwner,clockText,DEVICE_DOMAIN,devicePool,folderDeviceNodes,gpuNode,lnkAdopt,nofolderNode,
  refArchKindsSet,ruleFires,ruleFireSeq,ruleFireSeqSet,rules,ruleTplFill,ruleVarsOf,serverGpu,srvLicSoon,srvLicWhy,
  sysTz,unrecordedCameras,walkFolders} from "./system-model.js";
import {domainById} from "./drafts.js";
import {openNode} from "./net-poll.js";
import {askConfirm,escHtml,toast} from "./nav-toasts.js";
import {fs,hwFlashLanding} from "./tree.js";
import {foundNode,foundRowById} from "./tree-slices.js";
import {plural} from "./pager.js";
import {EXP_REF,EXP_REFSet,expCheckSoon,expD} from "./video.js";
import {ACTION_KINDS,actionKind,actionLabelBare,CHECK_WHAT,ckDepth,condKind,condLabel,ctlBranches,REF_LAYOUT,
  REF_MONITOR,refGone,refIsArea,refMake,refName,refToks,RULE_DEV_ANY,RULE_ESC_VIA,RULE_LAYOUTS,RULE_MONS,RULE_REF,
  ruleClone,ruleDaysText,ruleDeviceIds,ruleDraft,ruleDraftSet,ruleIdxDrop,ruleIssues,ruleMuteTill,ruleRoleName,
  ruleSpecial,TRIGGER_KINDS,triggerBare,triggerKind,triggerLabel} from "./rules.js";
import {DAY_GROUPS,hdModePaint,RULE_MODE_NAME,ruleHist,SCHEDS,schIso,schLast,schLastSet,UM_PALETTE,umCur,umCurSet,
  UMODES,umReadySet,umRemindPlan} from "./schedules-modes.js";
import {localStamp,ME_SERVER} from "./access-roles.js";
import {closeWizard,wizd} from "./journal.js";
import {refRecModesSet} from "./found-filter.js";
import {ipsrvCameras} from "./storage.js";
import {modelCondMemo,modelMemo} from "./device-add.js";
import {wd} from "./add-wizard.js";
import {paint} from "./paint.js";
import {opKey} from "./queue.js";
export {ACFA_NODE_IDS,ACT_IN,ACT_NUM,ACT_OUT,actCatFields,addToDomain,ARCH_STORAGE,archStorages,askFingerprints,
  AUTO_KINDS,AUTO_PEND,autoDirty,autoEvent,autoFlush,autoFull,autoFullP,autoLoad,autoNum,autoRef,autoRefLists,
  autoRest,autoT,autoVer,cam,cameraTreeServer,condBody,condNode,CTL_IN,CTL_OUT,DET_TRIG_OWN,DET_TRIG_OWNSet,DET_TYPES,
  DET_TYPESSet,domainOf,ESC_VIA_TXT,excludeFromDomain,excludeFromDomainRun,excludeLossHtml,expNoRef,expRefDone,
  expRefEnsure,expRefFill,expRefLoad,expRefP,expRefReset,find,findMemo,findSame,findSameNode,findSet,findWalk,fireAdd,
  fireCheck,fireDev,fireLabel,fireNode,fireNote,firesLoad,fireWhy,goAddedServer,grpBody,grpNode,grpSet,
  hasAncestorType,hwIdxAdd,hwIdxAddArch,hwIdxAddFolder,hwIdxAddVol,hwIdxBuild,hwIdxDrop,hwIdxGet,IDX_KEYS,idxGuard,
  idxGuardBad,idxGuardDue,idxGuardFlush,idxGuardText,ipsrvBaseIdentifier,ipsrvCameraVideoChannel,ipsrvOwnerNode,
  isUnallocated,ivCopy,kids,markAcfa,modeBody,modeCurApply,modeCurLoad,modesApply,modesVer,norecId,norecList,
  norecNode,OWN_CFG,ownCfgSum,ownCfgWord,path,pendKeep,placeInDomain,refDetKinds,refDetKindsSet,refEnumName,refEvents,
  refEventsSet,refFieldOpts,refLabels,refOf,refRuleCross,refRuleCrossSet,refStorage,refStorageSet,remakeAcfa,
  resetUnallocDisplay,ruleBody,ruleContentNode,ruleDrop,ruleHistLoad,ruleKnown,ruleNode,ruleSave,rulesUpdate,
  SCH_OWN_PEND,schBody,schNode,schOwnerBody,schSet,serverById,serverlessDevices,serversAssign,serversAssignRun,
  SESSION_WARN,sessionClosedByExclude,showTreeIdTag,srv,srvName,STEP_WHY,stepBody,stepNode,stepUnitBody,stepUnitNode,
  sysParts,takeServer,targetOf,trigBody,trigCat,trigNode,unallocDisplayCache,unallocDisplayList,unallocDomainOf,
  unallocId,unallocList,unallocNode,unallocRowFrom,verNote,walk,walkAll,withFind};
