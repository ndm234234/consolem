// ── Детектор: сброс к умолчаниям и применение настроек к другим (прототип 157: C15, C16) ──
// Оба пункта — в меню «Ещё» карточки детектора (точка acts.ctx в cardRegister). Сброс спрашивает сервер: команда defaults
// детектора ничего не меняет, а называет записанные поля и значение, к которому они вернутся (null — умолчание). Применение
// к другим берёт значения источника из объекта на сервере. Оба окна дают таблицу «Параметр — Сейчас — Станет», потом план
// и одну операцию POST /operations со шагом patch на детектор; «Отменить» в уведомлении откатывает операцию целиком.
// Не меняются: вид, сервер, поток (при сбросе), «Включён», метки, виды тревог, чувствительность; поддетекторы не сбрасываются.
const DAC_CP=["detectorKind","analyticsKind","builtin","template","serverId","enabled","trackedObjectsMax"];  // никогда не копируются
// Группы окна «Применить к другим»: поля объекта, которые группа переносит; ok — когда группа есть у вида детектора
const DAC_FACE=d=>DFX_FACE.includes(dfxAk(d))||dfxLpr(d)||dfxAk(d)==="vehicleRR";
const DAC_NN=d=>DAC_FACE(d)||["neural","pose","neuralCounter","stoppedObject","tracker","meta"].includes(dfxAk(d));
const DAC_GROUPS=[
  ["cond","Условия и пороги",["sensitivity","confidence","classes","minDurationSec","minTriggers","crowdHoldSec","crowdMin","detectUnattendedObjects","direction","similarSearch","similarTrackSec","stillSec","stopTimeSec","stopWaitSec","metaQueries","metaThreshold","metaFrames","metaFps","metaSearch","metaSkipSimilar","metaDiff","alarmEndSec","abandonedSensitivity","objectSpeed","analysisFps","autoSensitivity","longTimeUnattended","longTimeIdleSec","indoorCount","indoorMax","indoorStart","params","ruleParams","cameraPosition","frameWidth","maskParts"],()=>true],
  ["nn","Нейросеть и процессор",["neuralNet","neuralFilter","processor","decoder","externalRecognizer"],DAC_NN],
  ["faces","Лица и номера",["liveness","faceAttributes","repeatFilter","countries","vehicleAttributes","checkLists","lists","biometricData"],DAC_FACE],
  ["arch","Архив и показ",["recordMask","recordTracks","showMask","showTracks","showTrackLifespan"],()=>true],
  ["stream","Поток",["stream"],()=>true],
  ["labels","Метки",["labels"],()=>true],
  ["alarm","Что считать тревогой",["alarmKinds"],()=>true],
  ["visual","Зоны и размеры на кадре",["zone","extraZones","zoneTo","objectSize","plateWidth","humanSize","speedCalibArea","scanWindow","levelingRods","objectCalibration","peopleZone","waterGauge"],()=>true],
];
const DAC_ON=["cond","nn","faces","arch","stream","labels","alarm"];   // «Зоны и размеры на кадре» есть, но не отмечена (ответ владельца)
const DAC_MODES=[["all","Всё"],["visual","Только зоны и размеры на кадре"],["config","Только остальные настройки"]];
let dac=null;   // состояние открытого окна
const DAC_SRV=new Map();   // uid сервера → {os, devs, name}
const dacEq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const dacTpl=(k,v)=>Object.entries(v).reduce((t,[a,b])=>t.split(`{${a}}`).join(b),i18n(k));
const dacGroupsFor=src=>DAC_GROUPS.filter(g=>g[3](src));
// ── Значения словами окна детектора ──
const dacYn=v=>i18n(v?"вкл":"выкл");
const dacSec=v=>`${v} ${i18n("с")}`;
const dacSize=v=>{
  const m=v?.min||[0,0],M=v?.max||[1,1],pc=x=>+(x*100).toFixed(1);
  return m[0]===0&&m[1]===0&&M[0]===1&&M[1]===1?i18n("без ограничения"):`${pc(m[0])}×${pc(m[1])}% – ${pc(M[0])}×${pc(M[1])}%`;
};
const DAC_NUM={confidence:["Уверенность нейросети не ниже",v=>`${v??60}%`],minDurationSec:["Движение длится не меньше",v=>dacSec(v??0)],crowdMin:["Людей в зоне не меньше",v=>v??4],
  crowdHoldSec:["Группа стоит дольше",v=>dacSec(v??10)],stillSec:["Предмет лежит дольше",v=>dacSec(v??60)],sensitivity:["Чувствительность",v=>v??i18n("по умолчанию")],
  objectSize:["Размер объекта",dacSize],plateWidth:["Ширина номера",v=>dwPwText({pw:[v?.min??0,v?.max??1]})],
  classes:["Классы объектов",v=>dwCls(v).map(c=>i18n(DW_CLS[c]||c)).join(", ")],
  stream:["Поток",null],labels:["Метки",v=>Array.isArray(v)&&v.length?v.join(", "):i18n("нет")],alarmKinds:["Что считать тревогой",v=>Array.isArray(v)&&v.length?v.map(x=>i18n(EVENT_RU[x]||x)).join(", "):i18n("нет")]};
function dacText(p,v){
  if(v===undefined||v===null)return i18n("по умолчанию");
  if(typeof v==="boolean")return dacYn(v);
  const lab=p?.["x-enum-labels"]?.[v]?.text;if(lab)return lab;
  if(typeof v==="number")return`${v}${p?.["x-ui-unit"]?" "+p["x-ui-unit"]:""}`;
  if(typeof v==="string")return v||"—";
  if(Array.isArray(v))return!v.length?i18n("пусто"):v.every(x=>typeof x!=="object")?v.slice(0,3).join(", ")+(v.length>3?` +${v.length-3}`:""):`${i18n("задано")}: ${v.length}`;
  return i18n("задано");
}
const dacLabel=(p,f)=>i18n(p?.["x-label"]?.text||f);
const dacSchema=n=>detUnitSchema(n)?.properties||KINDS.get(nodeKind(n))?.schema?.properties||{};
// Строки плана по одному полю: «было → стало» теми же словами и подписями, что план окна детектора
// (dwDiffRows, dfxDiffRows); «по умолчанию» — только когда значения нет нигде
function dacRows(n,f,cur,next){
  const sch=dacSchema(n)[f],rows=[],add=(label,a,b)=>{if(String(a)!==String(b))rows.push({f,label:i18n(label),fromT:String(a),toT:String(b)})};
  if(DFX_PROPS.includes(f)){
    const get=(o,p)=>{const k=p.split(".")[1];return k?o?.[k]:o};
    (f==="scanWindow"&&(!next||!cur)?[f]:dfxLeafs(f,next,cur)).forEach(p=>add(DFX_L[p]||p,dfxText(n,p,get(cur,p)),dfxText(n,p,get(next,p))));
    return rows;
  }
  const arc=DW_ARC_F.find(x=>x[0]===f);
  if(arc){add(arc[1],dacYn(cur??arc[3]),dacYn(next??arc[3]));return rows}
  if(f==="stream"){add("Поток",cur!=null?dacStreamName(n,cur):i18n("по умолчанию"),next!=null?dacStreamName(n,next):i18n("по умолчанию"));return rows}
  const nf=DAC_NUM[f];
  if(nf){add(nf[0],nf[1](cur),nf[1](next));return rows}
  add(dacLabel(sch,f),dacText(sch,cur),dacText(sch,next));
  return rows;
}
// Поля зон — одной строкой «Зоны», словами окна (detZoneText: «Вся картинка», «Зона и 2 исключения»)
const DAC_ZONE=["zone","extraZones","zoneTo"];
function dacZoneRow(n,cur,next){
  const t=o=>detZoneText({...n,zone:o.zone,extraZones:o.extraZones,zoneTo:o.zoneTo});
  const a=t(cur),b=t(next);
  return a===b?[]:[{f:"zone",label:i18n("Зоны"),fromT:a,toT:b}];
}
// Все строки: из текущих свойств cur в свойства next (только перечисленные поля fields)
function dacDiff(n,cur,next,fields){
  const rows=[];
  if(fields.some(f=>DAC_ZONE.includes(f))&&!DAC_ZONE.every(f=>dacEq(cur[f],next[f])))rows.push(...dacZoneRow(n,cur,next));
  fields.filter(f=>!DAC_ZONE.includes(f)).forEach(f=>{if(!dacEq(cur[f],next[f]))rows.push(...dacRows(n,f,cur[f],next[f]))});
  return rows;
}
async function dacUnit(id){return API.get(`/units/${id}`)}
// Устройства сервера детектора (для процессора получателя): сервер читается один раз на окно
async function dacDevices(n){
  const sv=srv(detServerId(dacCam(n),n));if(!sv)return null;
  if(!DAC_SRV.has(sv.id)){
    try{const u=await API.get(`/units/${sv.id}`);DAC_SRV.set(sv.id,{id:sv.id,os:u.properties?.os||"",devs:(u.properties?.computeDevices||[]).map(x=>({id:x.id,kind:x.kind})),name:locName(sv)})}
    catch(e){DAC_SRV.set(sv.id,null)}
  }
  return DAC_SRV.get(sv.id);
}
// Что мешает открыть окно
function dacWhy(n,act){
  if(!can("runUnitAction")&&act==="reset")return"Нет права выполнять команды объекта";
  if(!can("createOperation"))return"Нет права менять настройки";
  if(act==="reset"&&!(KINDS.get(nodeKind(n))?.actions||[]).some(a=>a.id==="defaults"))return"Система не сообщает умолчания детектора";
  if(!hwVer.has(n.id))return"Детектор ещё не создан на сервере. Сначала применить новый детектор";
  if(dwChanged(n)||dfxDirty(n))return"У детектора есть неприменённые правки. Нажать «Применить» или «Сбросить» в окне детектора";
  if(bq&&!bq.finished)return"Групповая операция ещё не закончена. Подождать её конца";
  return"";
}
function detCtx(n,act,edit){
  const rWhy=dacWhy(n,"reset"),cWhy=dacWhy(n,"copy"),id=n.id;
  edit.push(tctxItem(tctxWhy(i18n("Сбросить к умолчаниям…"),rWhy),act("detResetOpen",id),`<span class="tctx-ic">${lu("rotate-ccw",14)}</span>`,!!rWhy));
  edit.push(tctxItem(tctxWhy(i18n("Применить к другим…"),cWhy),act("detCopyOpen",id),`<span class="tctx-ic">${lu("copy",14)}</span>`,!!cWhy));
}
// ── Получатели: детекторы домена окно каждый раз читает с сервера страницами, потом отбор по виду ──
function dacMatchKind(a,b){return a.id!==b.id&&b.type==="det"&&DET_KIND_CODE[a.kind]===DET_KIND_CODE[b.kind]&&(a.analyticsKind||"")===(b.analyticsKind||"")&&!!a.builtin===!!b.builtin}
const dacCam=n=>find(n.id)?.p;
function dacCandidates(src,uids){
  const dom=nodeDomainId(src),sc=dacCam(src),out=[];
  uids.forEach(id=>{
    const n=find(id)?.n,x={d:n,cam:n&&dacCam(n)};
    if(!x.cam||!dacMatchKind(src,n)||nodeDomainId(n)!==dom||blockedId(n.id)||!hwVer.has(n.id))return;
    if(src.builtin&&(!sc||modelOf(x.cam)!==modelOf(sc)))return;
    out.push(x);
  });
  return out;
}
async function dacLoadItems(s){
  s.load="load";dacRender();
  try{
    const rows=[];let cursor=null;
    do{const r=await API.get("/units",{implements:"vms.detector/1",cursor,limit:LIM.pageMax});rows.push(...r.items);cursor=r.nextCursor||null}while(cursor&&dac===s);
    if(dac!==s)return;
    const me=await dacUnit(s.id),pk=u=>JSON.stringify(["detectorKind","analyticsKind"].map(k=>u.properties?.[k]??null).concat(!!u.properties?.builtin));
    const same=rows.filter(r=>r.uid!==s.id&&r.domainId===me.domainId&&pk(r)===pk(me)),cams=[...new Set(same.map(r=>r.parentId).filter(Boolean))];
    await hwEnsure(cams);same.forEach(hwAddRow);
    await hwFullAll([...new Set([...cams,dacCam(s.src)?.id].filter(Boolean)),...same.map(r=>r.uid)]);
    s.items=dacCandidates(s.src,same.map(r=>r.uid));s.load="ok";
  }catch(e){s.load="err"}
  if(dac===s)dacRender();
}
const DAC_DIMS=[["srv","серверы",x=>serverNameOf(x.d)],["model","модели камер",x=>x.cam?modelOf(x.cam):""]];
const dacWhere=x=>[x.cam?locName(x.cam):"",serverNameOf(x.d)].filter(Boolean).join(" · ");
function dacLists(){
  const q=(dac.q||"").trim().toLowerCase(),f=dac.f;
  const found=dac.items.filter(x=>!q||`${locName(x.d)} ${dacWhere(x)} ${x.cam?modelOf(x.cam):""}`.toLowerCase().includes(q));
  return{found,list:found.filter(x=>facetHit(DAC_DIMS,x,f))};
}
// Выбор получателей: уточнения, поиск, список с галочками (Shift — ряд), счётчик выбранных
function dacPickerHtml(s){
  if(s.load==="load"||s.load==="idle")return`<p class="sub" role="status">${i18n("Консоль читает детекторы домена…")}</p>`;
  if(s.load==="err")return`<div class="nt err" role="alert">${i18n("Консоль не прочитала детекторы домена.")} <button type="button" class="btn s" ${onEv("click",["dacRetry"])}>${i18n("Повторить")}</button></div>`;
  const{found,list}=dacLists(),allOn=list.length>0&&list.every(x=>s.picked.has(x.d.id));
  const scope=scopeBlockHtml({cls:"cp-scope",attr:'data-cp-scroll="f"',dims:DAC_DIMS,items:found,f:s.f,setFn:"dacFacet",more:s.more,moreFn:"dacFacetMore",clearFn:"dacFacetClear",max:4,total:found.length,shown:list.length,of:s.items.length,q:s.q.trim()});
  const rows=list.map(x=>`<label class="cp-row cp-pick" ${onEv("pointerdown",["dacRowDown",`${x.d.id}`,onEv.event])}><input type="checkbox" ${s.picked.has(x.d.id)?"checked":""} ${onEv("change",["dacPick",`${x.d.id}`,onEv.checked])}><span class="cp-name">${treeIconHtml(x.d)}${escHtml(locName(x.d))}</span><span class="sub cp-meta">${escHtml(dacWhere(x))}</span></label>`).join("")
    ||`<div class="empty">${i18n(s.items.length?"Ничего не найдено":"Других детекторов этого вида нет")}</div>`;
  return`${scope}<div class="sq lan-sq cp-sq dac-q"><input value="${escHtml(s.q)}" placeholder="${i18n("Имя, камера, сервер…")}" ${onEv("input",["dacQ",onEv.el])}></div>
    <label class="cp-row cp-all"><input type="checkbox" ${allOn?"checked":""} ${list.length?"":"disabled"} ${onEv("change",["dacPickAll",onEv.checked])}> <b>${i18n("Выбрать всех")} (${list.length})</b></label>
    <div class="cp-scroll" data-cp-scroll="l">${rows}</div><p class="sub dac-cnt">${i18n("Выбрано")}: <b>${s.picked.size}</b></p>`;
}
function dacRowDown(id,e){if(dac)dac.shift=e?.shiftKey&&e.button===0?id:null}
function dacPick(id,on){
  const s=dac;if(!s)return;
  const sh=s.shift===id;s.shift=null;
  const ids=sh&&s.anchor?dacLists().list.map(x=>x.d.id):null,a=ids?ids.indexOf(s.anchor):-1,b=ids?ids.indexOf(id):-1;
  (a>=0&&b>=0?ids.slice(Math.min(a,b),Math.max(a,b)+1):[id]).forEach(x=>on?s.picked.add(x):s.picked.delete(x));
  s.anchor=id;dacRender(true);
}
function dacPickAll(on){if(!dac)return;dacLists().list.forEach(x=>on?dac.picked.add(x.d.id):dac.picked.delete(x.d.id));dacRender()}
function dacPaintScope(){const sel="#bmBody .bk-scope",snap=bulkScopeSnap(sel);dacRender(true);bulkScopeFlip(snap,sel)}
function dacFacet(d,v){if(!dac)return;if(dac.f[d]===v)delete dac.f[d];else dac.f[d]=v;dacPaintScope()}
function dacFacetClear(){if(!dac)return;dac.f={};dacPaintScope()}
function dacFacetMore(d){if(!dac)return;dac.more.add(d);dacPaintScope()}
function dacQ(el){if(!dac)return;dac.q=el.value;dacRender(true);const i=document.querySelector("#bmBody .dac-q input");if(i){i.focus();i.setSelectionRange(i.value.length,i.value.length)}}
function dacRetry(){if(dac)dacLoadItems(dac)}
// ── C15: сброс к умолчаниям ──
async function dacReset(id,mode){
  const r=await unitAction(id,"defaults",{mode});
  return r?.properties||{};
}
function dacResetRows(n,u,props){
  const cur=u.properties,next={};
  Object.keys(props).forEach(f=>{next[f]=undefined});
  return dacDiff(n,cur,{...cur,...next},Object.keys(props)).map(r=>({...r,fields:[]}));
}
async function detResetOpen(id){
  const n=find(id)?.n;if(!n)return;
  const why=dacWhy(n,"reset");if(why){toast(why);return}
  dac={act:"reset",id,src:n,mode:"all",also:false,picked:new Set(),q:"",f:{},more:new Set(),anchor:null,shift:null,items:[],load:"idle",cache:{},busy:true,err:""};
  dacRender();
  await dacResetLoad();
}
async function dacResetLoad(){
  const s=dac;if(!s||s.act!=="reset")return;
  s.busy=true;s.err="";dacRender();
  try{
    const[u,props]=await Promise.all([dacUnit(s.id),dacReset(s.id,s.mode)]);
    if(dac!==s)return;
    s.cache[s.mode]={u,props,rows:dacResetRows(s.src,u,props)};
  }catch(e){if(dac!==s)return;s.err=problemText(e,s.src)}
  s.busy=false;dacRender();
}
function dacModeHtml(s){
  return`<div class="dw-seg dac-mode" role="group" aria-label="${i18n("Что сбросить")}">${DAC_MODES.map(([m,l])=>`<button type="button" class="${s.mode===m?"on":""}" ${s.busy?"disabled":""} ${onEv("click",["dacMode",m])}>${i18n(l)}</button>`).join("")}</div>`;
}
// Переключатель: подпись и сам переключатель в строке, пояснение — ниже отдельной строкой (design-rules, «Подсказка переключателя»)
function dacAlsoHtml(s){
  return`<div class="dw-f dw-arc-f dac-also-sw"><label class="dw-swl"><span class="sw ${s.also?"on":""}" role="switch" aria-checked="${!!s.also}" aria-label="${i18n("Сбросить и такие же детекторы")}" ${onEv("click",["dacAlso"])}></span>${i18n("Сбросить и такие же детекторы")}</label>
    <p class="sub dw-help">${i18n("Консоль сбросит те же настройки у детекторов этого же вида, которых вы выберете ниже.")}</p></div>${s.also?dacPickerHtml(s):""}`;
}
function dacRender(keep){
  const s=dac;if(!s)return;
  const sc={};document.querySelectorAll("#bmBody [data-cp-scroll]").forEach(el=>sc[el.dataset.cpScroll]=el.scrollTop);
  if(s.act==="reset")dacRenderReset(s);else dacRenderCopy(s);
  document.querySelectorAll("#bmBody [data-cp-scroll]").forEach(el=>{if(sc[el.dataset.cpScroll]!=null)el.scrollTop=sc[el.dataset.cpScroll]});
}
function dacRenderReset(s){
  const c=s.cache[s.mode],rows=c?.rows||[];
  const tbl=s.busy&&!c?`<p class="sub" role="status">${i18n("Загрузка…")}</p>`
    :s.err?`<div class="nt err" role="alert">${escHtml(s.err)}</div>`
    :rows.length?`<table class="bk-table"><thead><tr><th>#</th><th>${i18n("Параметр")}</th><th>${i18n("Сейчас")}</th><th>${i18n("Станет")}</th></tr></thead><tbody>${rows.map((r,i)=>`<tr><td class="bk-num">${i+1}</td><td>${escHtml(r.label)}</td><td class="bk-note">${escHtml(r.fromT)}</td><td><b>${escHtml(r.toT)}</b></td></tr>`).join("")}</tbody></table>`
    :`<div class="nt" data-dac-same>${lu("check",14)} ${i18n("Настройки детектора уже совпадают со значениями по умолчанию.")}</div>`;
  const can2=rows.length||(s.also&&s.picked.size);
  const foot=`<button type="button" class="btn" ${onEv("click",["dacCancel"])}>${i18n("Отменить")}</button><button type="button" class="btn pri" data-dac-ok ${can2&&!s.busy?"":"disabled"} ${onEv("click",["dacPlan"])}>${i18n("Показать план")}</button>`;
  openBulkModal(`${i18n("Сбросить к умолчаниям")}: «${escHtml(locName(s.src))}»`,
    `<p>${i18n("Консоль вернёт значения по умолчанию у настроек детектора. Выбрать, какие настройки сбросить.")}</p>${dacModeHtml(s)}${tbl}
     <p class="sub dac-keep">${i18n("Не изменятся: имя, вид, сервер, поток, «Включён», метки, виды тревог и чувствительность. Поддетекторы консоль не сбрасывает: их настройки остаются.")}</p>${dacAlsoHtml(s)}`,foot,"bbox-wide");
}
async function dacResetPlan(){
  const s=dac;s.busy=true;dacRender();
  const mode=s.mode,targets=[{n:s.src,u:s.cache[mode]?.u,rows:s.cache[mode]?.rows||[],props:s.cache[mode]?.props||{}}],skipped=[];
  for(const id of s.also?s.picked:[]){
    const n=find(id)?.n;if(!n)continue;
    try{const[u,props]=await Promise.all([dacUnit(id),dacReset(id,mode)]);targets.push({n,u,rows:dacResetRows(n,u,props),props})}
    catch(e){skipped.push([n,problemText(e,n)])}
  }
  if(dac!==s)return;
  s.busy=false;s.plan={targets,skipped};dacPlanShow();
}
// ── План: общий для сброса и переноса ──
function dacPlanShow(){
  const s=dac,{targets,skipped}=s.plan,total=targets.reduce((a,t)=>a+t.rows.length,0);
  const block=t=>`<h5 class="dac-h">${escHtml(locName(t.n))} <span class="sub">${t.rows.length} ${i18n(plural(t.rows.length,"изменение|изменения|изменений"))}</span></h5>${
    t.rows.length?`<table class="bk-table"><thead><tr><th>${i18n("Параметр")}</th><th>${i18n("Было")}</th><th>${i18n("Станет")}</th></tr></thead><tbody>${t.rows.map(r=>`<tr><td>${escHtml(r.label)}</td><td class="bk-note">${escHtml(r.fromT)}</td><td><b>${escHtml(r.toT)}</b></td></tr>`).join("")}</tbody></table>`:`<p class="sub">${i18n("Менять нечего")}</p>`}${
    (t.skip||[]).length?`<ul class="dac-skip">${t.skip.map(x=>`<li>${i18n("Пропущено")}: ${escHtml(x)}</li>`).join("")}</ul>`:""}`;
  const sk=skipped.length?`<div class="nt bk-warn">${lu("triangle-alert",14)} ${skipped.map(([n,m])=>`«${escHtml(locName(n))}»: ${escHtml(m)}`).join("; ")}</div>`:"";
  const foot=`<button type="button" class="btn" ${onEv("click",["dacBack"])}>${i18n("Назад")}</button><button type="button" class="btn pri" data-dac-go ${total?"":"disabled"} ${onEv("click",["dacApply"])}>${i18n(s.act==="reset"?"Сбросить":"Применить")} (${total})</button>`;
  openBulkModal(`${i18n("План")}: ${targets.length} ${i18n(plural(targets.length,"детектор|детектора|детекторов"))}, ${total} ${i18n(plural(total,"изменение|изменения|изменений"))}`,
    `${sk}${targets.map(block).join("")}
     <p class="sub">${i18n("Консоль отправит изменения на сервер одной операцией. Итог будет в отчёте. Чтобы вернуть прежние настройки, нажать «Отменить» в уведомлении: оно видно 10 секунд.")}</p>`,foot,"bbox-wide");
}
function dacApply(){
  const s=dac;if(!s?.plan)return;
  const ts=s.plan.targets.filter(t=>t.rows.length&&t.u);
  closeBulkModal();dac=null;
  if(!ts.length)return;
  if(bq&&!bq.finished){toast("Групповая операция ещё не закончена. Подождать её конца");return}
  const fieldsOf=t=>t.patch?Object.keys(t.patch):[...new Set(Object.keys(t.props||{}))];
  const items=ts.map(t=>({uid:t.n.id,patch:{properties:t.patch||Object.fromEntries(Object.keys(t.props).filter(f=>t.rows.some(r=>r.f===f||(DAC_ZONE.includes(f)&&r.f==="zone"))).map(f=>[f,null]))}}));
  const ops=ts.map(t=>({...mkOp(t.n,`«${locName(t.n)}»: ${t.rows.length} ${i18n(plural(t.rows.length,"изменение|изменения|изменений"))}`,"param"),state:"wait",msg:"",done:false}));
  const ex=Object.fromEntries(ts.map(t=>[t.n.id,hwVer.get(t.n.id)]));
  const title=ts.length===1?`«${locName(ts[0].n)}»`:`${ts.length} ${i18n(plural(ts.length,"детектор|детектора|детекторов"))}`;
  apiQueue([{label:`${i18n(s.act==="reset"?"Сброс к умолчаниям":"Применение настроек")}: ${title}`,ops}],title,{undo:true,afterOk:()=>ts.forEach(t=>{dwDropDraft(t.n.id)})},
    bump=>API.post("/operations",{idempotencyKey:opKey(),items,expectedVersions:{...ex,...bump}}),ops);
}
// Окно детектора берёт значения с сервера заново: черновик у него пуст, правок не было
function dwDropDraft(id){delete dw.cfg[id];delete dw.saved[id];dfxDrop(id);metaDrop(id)}
function dacBack(){const s=dac;if(!s)return;s.plan=null;dacRender()}
function dacCancel(){closeBulkModal();dac=null}
function dacMode(m){const s=dac;if(!s||s.busy)return;s.mode=m;if(s.cache[m])dacRender();else dacResetLoad()}
function dacAlso(){const s=dac;if(!s)return;s.also=!s.also;if(s.also&&s.load==="idle")dacLoadItems(s);else dacRender()}
function dacPlan(){
  const s=dac;if(!s)return;
  if(s.act==="reset")dacResetPlan();else dacCopyPlan();
}
// ── C16: применить настройки детектора к другим ──
function detCopyOpen(id){
  const n=find(id)?.n;if(!n)return;
  const why=dacWhy(n,"copy");if(why){toast(why);return}
  dac={act:"copy",id,src:n,groups:new Set(dacGroupsFor(n).map(g=>g[0]).filter(k=>DAC_ON.includes(k))),picked:new Set(),q:"",f:{},more:new Set(),anchor:null,shift:null,items:[],load:"idle",busy:false,err:""};
  dacRender();dacLoadItems(dac);
}
function dacGroup(k,on){if(!dac)return;on?dac.groups.add(k):dac.groups.delete(k);dacRender(true)}
function dacRenderCopy(s){
  const groups=dacGroupsFor(s.src).map(([k,l])=>`<label class="cp-group"><input type="checkbox" ${s.groups.has(k)?"checked":""} ${onEv("change",["dacGroup",k,onEv.checked])}><span>${i18n(l)}</span></label>`).join("");
  const n=s.picked.size;
  const foot=`<button type="button" class="btn" ${onEv("click",["dacCancel"])}>${i18n("Отменить")}</button><button type="button" class="btn pri" data-dac-ok ${n&&s.groups.size&&!s.busy?"":"disabled"} ${onEv("click",["dacPlan"])}>${i18n("Показать план")}${n?` (${n})`:""}</button>`;
  openBulkModal(dacTpl("Применить настройки «{name}» к другим детекторам",{name:escHtml(locName(s.src))}),
    `<div class="cp-wrap cp-2">
      <section class="cp-col"><div class="cp-h"><span class="cp-step">1</span>${i18n("Что копировать")}</div>
        <div class="cp-scroll">${groups}</div>
        <p class="sub cp-src">${i18n("Источник")}: ${escHtml(dacWhere({d:s.src,cam:dacCam(s.src)}))}. ${i18n("Не копируются: имя, вид, сервер, «Включён», поддетекторы.")}${s.src.builtin?"":` ${i18n("Встроенные детекторы камеры настраивает сама камера, их в списке нет.")}`}</p></section>
      <section class="cp-col cp-col-list"><div class="cp-h"><span class="cp-step">2</span>${i18n("Кому")}</div>
        ${dacPickerHtml(s)}
        <p class="sub">${i18n(s.src.builtin?"Получатели: встроенные детекторы того же вида у камер этой модели, в этом же домене.":"Получатели: детекторы того же вида в этом же домене.")}</p></section>
    </div>`,foot,"bbox-wide");
}
function dacSrcValues(u,groups){
  const out={};
  DAC_GROUPS.forEach(([k,,keys])=>{if(groups.has(k))keys.forEach(f=>{if(!DAC_CP.includes(f))out[f]=u.properties[f]})});
  return out;
}
// Поток источника по роли или имени у камеры получателя; нет такого потока — пропуск с причиной
function dacStream(src,dst,val){
  const sv=(dacCam(src)?.streams||[]).find(x=>x.id===val||x.uid===val),dv=sv?(dacCam(dst)?.streams||[]).find(x=>(sv.role&&x.role===sv.role)||x.name===sv.name):null;
  if(!sv)return{ok:true,v:val};
  if(!dv)return{ok:false,why:dacTpl("у камеры нет потока «{name}»",{name:sv.name})};
  return{ok:true,v:dv.uid||dv.id};
}
const dacDevOk=(dev,id)=>dev.devs.some(x=>x.id===id);
const dacKindOk=(dev,k)=>k==="auto"||k==="cpu"||dev.devs.some(x=>x.kind===k);
// Свой файл нейросети есть на сервере получателя: Linux и neural.checkModel; иначе — причина пропуска
async function dacFileWhy(dev,file){
  if(!dev)return"";
  if(dev.os==="windows")return dacTpl("сервер «{srv}» работает на Windows: свой файл нейросети не задают",{srv:dev.name});
  try{await unitAction(dev.id,"neural.checkModel",{path:file});return""}
  catch(e){return dacTpl("файла «{file}» нет на сервере «{srv}»",{file:file,srv:dev.name})}
}
async function dacCopyPlan(){
  const s=dac;s.busy=true;dacRender(true);
  const src=await dacUnit(s.id),sch=dacSchema(s.src),vals=dacSrcValues(src,s.groups),targets=[],skipped=[];
  for(const id of s.picked){
    const n=find(id)?.n;if(!n)continue;
    try{
      const u=await dacUnit(id),dev=await dacDevices(n),sk=[],patch={},fields=[];
      const sch2=dacSchema(n),L=f=>dacLabel(sch2[f]||sch[f],f);
      for(const f of Object.keys(vals)){
        let v=vals[f];
        if(Object.keys(sch2).length&&!(f in sch2))continue;
        const why=m=>{sk.push(`${L(f)}: ${m}`)};
        // decoder — род устройства (auto, cpu, gpu, npu), processor — id устройства сервера
        if(f==="decoder"&&v!==undefined&&dev&&!dacKindOk(dev,v)){why(dacTpl("на сервере «{srv}» нет устройства «{dev}»",{srv:dev.name,dev:dacText(sch2[f]||sch[f],v)}));continue}
        if(f==="processor"&&v!==undefined&&dev&&!dacDevOk(dev,v)){why(dacTpl("на сервере «{srv}» нет устройства «{dev}»",{srv:dev.name,dev:v}));continue}
        if(f==="externalRecognizer"&&v){const own=srv(v)?.id||find(v)?.p?.id;if(own&&dev&&own!==dev.id){why(i18n("внешний распознаватель другого сервера"));continue}}
        if((f==="neuralNet"||f==="neuralFilter")&&v){
          if(v.processor&&dev&&!dacKindOk(dev,v.processor)){why(dacTpl("на сервере «{srv}» нет процессора «{proc}»",{srv:dev.name,proc:DFX_LAB.processor[v.processor]||v.processor}));continue}
          if(v.file){const w=await dacFileWhy(dev,v.file);if(w){why(w);continue}}
        }
        if(f==="stream"&&v!==undefined){const r=dacStream(s.src,n,v);if(!r.ok){why(r.why);continue}v=r.v}
        if(dacEq(u.properties[f],v)||(v===undefined&&u.properties[f]===undefined))continue;
        patch[f]=v===undefined?null:v;fields.push(f);
      }
      const next={...u.properties};fields.forEach(f=>{next[f]=patch[f]===null?undefined:patch[f]});
      targets.push({n,u,rows:dacDiff(n,u.properties,next,fields),skip:sk,patch});
    }catch(e){skipped.push([n,problemText(e,n)])}
  }
  if(dac!==s)return;
  s.busy=false;s.plan={targets,skipped};dacPlanShow();
}
function dacStreamName(n,v){const st=(dacCam(n)?.streams||[]).find(x=>x.id===v||x.uid===v);return st?.name||String(v)}

// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({dacAlso,dacApply,dacBack,dacCancel,dacFacet,dacFacetClear,dacFacetMore,dacGroup,dacMode,dacPick,dacPickAll,
  dacPlan,dacQ,dacRetry,dacRowDown,detCopyOpen,detResetOpen});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {i18n,locName,lu,onEv,onReg,sel} from "./boot.js";
import {API,can,DET_KIND_CODE,hwVer,KINDS,LIM,nodeKind,unitAction} from "./data-kinds.js";
import {detUnitSchema,hwAddRow,hwEnsure,hwFullAll,problemText} from "./schema-forms.js";
import {detServerId,nodeDomainId} from "./system-model.js";
import {find,srv} from "./automation-server.js";
import {escHtml,toast} from "./nav-toasts.js";
import {treeIconHtml} from "./tree-rows.js";
import {tctxItem} from "./tree-menu.js";
import {found} from "./tree-slices.js";
import {plural} from "./pager.js";
import {tctxWhy} from "./devices.js";
import {detZoneText,dw,DW_ARC_F,DW_CLS,dwChanged,dwCls,dwPwText,facetHit,metaDrop,
  scopeBlockHtml} from "./detectors.js";
import {DFX_FACE,DFX_L,DFX_LAB,DFX_PROPS,dfxAk,dfxDirty,dfxDrop,dfxLeafs,dfxLpr,dfxText} from "./det-fields.js";
import {EVENT_RU} from "./server-props.js";
import {blockedId} from "./shell.js";
import {bulkScopeFlip,bulkScopeSnap,closeBulkModal,mkOp,modelOf,openBulkModal,serverNameOf} from "./bulk-ops.js";
import {bq} from "./assistant.js";
import {apiQueue,opKey} from "./queue.js";
export {dac,DAC_CP,DAC_DIMS,DAC_FACE,DAC_GROUPS,DAC_MODES,DAC_NN,DAC_NUM,DAC_ON,DAC_SRV,DAC_ZONE,dacAlso,dacAlsoHtml,
  dacApply,dacBack,dacCam,dacCancel,dacCandidates,dacCopyPlan,dacDevices,dacDevOk,dacDiff,dacEq,dacFacet,
  dacFacetClear,dacFacetMore,dacFileWhy,dacGroup,dacGroupsFor,dacKindOk,dacLabel,dacLists,dacLoadItems,dacMatchKind,
  dacMode,dacModeHtml,dacPaintScope,dacPick,dacPickAll,dacPickerHtml,dacPlan,dacPlanShow,dacQ,dacRender,dacRenderCopy,
  dacRenderReset,dacReset,dacResetLoad,dacResetPlan,dacResetRows,dacRetry,dacRowDown,dacRows,dacSchema,dacSec,dacSize,
  dacSrcValues,dacStream,dacStreamName,dacText,dacTpl,dacUnit,dacWhere,dacWhy,dacYn,dacZoneRow,detCopyOpen,detCtx,
  detResetOpen,dwDropDraft};
