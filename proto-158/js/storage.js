// ── Что запускает запись: расписание, правило автоматизации ──
// «По движению» (motion) — детектор движения камеры и правило «движение — запись», «По расписанию» — по расписанию
// записи (recordScheduleId); правило с действием «Записывать» может добавить запись к любому режиму. Если запускать запись нечему,
// строка хранилища, список режимов и план предупреждают: иначе пользователь не узнает, что запись не начнётся.
// Действие попадает в камеру: ссылкой или как «устройство из события». Событие детектора у камеры без детектора
// не наступит: такое событие правила не считается — и для «устройства из события», и для прямой ссылки
function camRecHit(r,a,n){
  const has=ref=>!!ref&&refNodes(ref,["camera"]).some(c=>c.id===n.id);
  const can=w=>w.sub!=="det"||refNodes(w.ref||"",["camera"]).some(c=>camDetectors(c).length);
  if(a.ref==="$src")return r.when.some(w=>(w.sub!=="det"||camDetectors(n).length)&&has(w.ref));
  return has(a.ref)&&(r.start!=="event"||!r.when.length||r.when.some(can));
}
function camRecRuleActs(r,n){return ruleActs(r).map(x=>x.it).filter(a=>(a.action==="record"||a.action==="replicate")&&camRecHit(r,a,n))}
// Правила, которые записывают камеру или забирают записи с её встроенного хранилища: [{r, rec}].
// Один проход по правилам на отрисовку: ruleMemo сбрасывает тот же ruleIdxDrop, что и индекс ссылок
function camRecRuleList(n){
  if(!edgeRulesOn())return[];
  return ruleMemo("camrec|"+n.id,()=>rulesApplied().map(r=>{const a=camRecRuleActs(r,n);return a.length?{r,rec:a.some(x=>x.action==="record")}:null}).filter(Boolean));
}
function camRecRules(n){return camRecRuleList(n).map(x=>x.r)}
// «По движению» — как On motion в Axxon One: консоль сама, без вопросов, создаёт детектор движения камеры
// (recordDetectorIds) и правило автоматизации «движение — запись» для этой камеры. Без правила запись не начнётся.
// Чтобы это делал сервер по одному режиму — запрос к владельцу контракта (api/requests/2026-11-10-123425Z-mockup-record-mode-event-request.md)
function camIsMotionDet(d){return(d.kind||DET_TYPES[0])===DET_KIND_RU.motion}
// Детекторы, по которым пишет «По движению»: из recordDetectorIds; без списка — все детекторы движения камеры
function camRecMotionDets(n){
  const all=camDetectors(n);
  return Array.isArray(n.recDets)?all.filter(d=>n.recDets.includes(d.id)):all.filter(camIsMotionDet);
}
// Детектор движения для «По движению»: свой, если есть; иначе новый — встроенный, если камера умеет, иначе на сервере
function camMotionDetEnsure(n){
  const own=camDetectors(n).find(camIsMotionDet);if(own)return own;
  const o=(n.detectorOptions||[]).find(x=>x.kind==="motion");
  const d={id:"det"+Date.now().toString(36)+Math.random().toString(36).slice(2,6),type:"det",online:true,devices:[],kind:DET_KIND_RU.motion,
    name:o?o.name:i18n("Детектор движения"),...(o?{template:o.template,builtin:true,...(o.sensitivityMin!=null?{sens:String(o.sensitivityMin)}:{})}:{sens:"12"})};
  (n.devices||(n.devices=[])).push(d);camAutoDets.add(d);hwIdxDrop();return d;
}
// Детекторы, которые консоль добавила для «По движению» в этом черновике: уйти с режима — убрать их
const camAutoDets=new WeakSet();
function camRecModeSet(n,row,v){
  row.rec=v;
  if(v==="motion"){camRecMotionBind(n,camMotionDetEnsure(n));camRecRuleEnsure(n);return}
  if(camArchs(n).some(x=>!x.ro&&x.rec==="motion"))return;
  // Ни одна строка не пишет по движению: правило и новый детектор больше не нужны, список детекторов записи — как был
  delete n._recRule;
  const was=(n.devices||[]).length;
  n.devices=(n.devices||[]).filter(d=>!(camAutoDets.has(d)&&!hwVer.has(d.id)));
  if(n.devices.length!==was)hwIdxDrop();
  if("_recDetsWas" in n){if(n._recDetsWas===undefined)delete n.recDets;else n.recDets=n._recDetsWas;delete n._recDetsWas}
}
// Правила «движение — запись» этой камеры — как их считает сервер, когда решает об автоправиле (контракт 0.50.0): правило
// включено и не «Только журнал», запуск по событию, событие движения камеры (её, папки, сервера, домена — refNodes), действие
// «Записывать» на камере события или на цели, где камера есть. Ошибки правила и детекторы камеры сервер здесь не смотрит
function camRecMotionRules(n){
  if(!edgeRulesOn())return[];
  const has=ref=>!!ref&&refNodes(ref,["camera"]).some(c=>c.id===n.id);
  return ruleMemo("cammot|"+n.id,()=>rulesApplied().filter(r=>r.on&&!r.watch&&r.start==="event"&&r.when.some(w=>w.sub==="det"&&w.kind==="motion"&&has(w.ref||""))
    &&ruleActs(r).some(x=>x.it.action==="record"&&(x.it.ref==="$src"||has(x.it.ref)))));
}
// Сервер создаст правило записи: право, шаблон «Движение — запись», действие «Записывать» объявлено и умеет «пока идёт событие»
// (duration: event) — без него сервер правило не создаёт (набор one-domain)
function camRecRuleOk(){return can("createRule")&&edgeRulesOn()&&edgeTplOk("mrec")&&camRecActOk()&&camRecEvOk()}
// Сервер ведёт автоправило (возможность autoRules, контракт 0.57.0). Без неё правило записи по движению создаёт консоль:
// у камеры на сервере при ruleSteps — шагом createRule той же операции, иначе — запросом POST /rules после операции
function autoRulesOn(){return can("feature:autoRules")}
// Шаг createRule и OperationItem.rules (контракт 0.57.0)
function ruleStepsOn(){return can("feature:ruleSteps")}
// Тело правила «движение — запись» (без autoRules): событие — на камерах, а не на детекторе, поэтому правилу не нужно ждать
// создания детектора
function camRecRuleBody(ids,name){
  const now=ruleNow();
  return ruleBody({name,on:true,watch:false,repeat:"skip",start:"event",run:{mode:"always",modes:[]},cond:[],menu:false,rate:6,within:0,sched:null,
    when:[{sub:"det",kind:"motion",ref:refMake([...ids],[]),match:{}}],then:[{sub:"rec",action:"record",ref:"$src",dur:"event",after:10}],
    owner:ACC_ME,purpose:"",created:{by:ACC_ME,at:now},changed:{by:ACC_ME,at:now},server:dcRuleServer(ids),runAs:"system",chain:true});
}
function camRecRuleCreate(ids,name){return API.post("/rules",camRecRuleBody(ids,name)).then(async x=>{ruleSave(x);await ruleHistLoad(x.id);return x})}
// Шаг createRule прошёл, а шаг режима записи его камеры — нет: правило осталось бы у камеры, которая не пишет по движению. Сервер
// шаги не связывает, поэтому консоль после операции удаляет такое правило сама (так сервер с autoRules не создаёт правило без
// правки). recIdx — номера шагов операции, которые меняют режим записи камеры (recordMode, extraArchives): отказ другого шага
// той же камеры (имя, детектор, папка, команда) правило не удаляет — режим «По движению» применился. «Принято, применится»
// (kept) — не отказ. Итог — q.recDrop: удалённые правила { node, recRule } — «Повторить неудачные» создаёт их заново
function camRecRulesDrop(q,recIdx){
  if(!q.api||q.api==="pending"||!recIdx?.length)return;
  const rec=new Set(recIdx);
  q.recDrop=API.get(`/operations/${encodeURIComponent(q.api)}`).then(op=>{
    const its=op.items||[];
    const bad=new Set(its.filter(it=>rec.has(it.index)&&it.state!=="ok"&&!problemKept(it)).map(it=>it.targetId));
    const made=its.filter(it=>it.state==="ok"&&bad.has(it.targetId)).flatMap(it=>(it.rules||[]).filter(x=>x.change==="created").map(x=>({id:x.id,cam:it.targetId})));
    if(!made.length)return[];
    // Правило, которого уже нет (404), не мешает: остальные удаляются. Его камера тоже без правила — «Повторить неудачные»
    // создаёт правило и ей (имя — по камере, как в плане)
    return Promise.allSettled(made.map(m=>API.get(`/rules/${encodeURIComponent(m.id)}`))).then(rs=>{
      const gone=e=>e?.status===404||(e?.problem?.code||e?.code)==="NOT_FOUND";
      const lost=[];
      rs.forEach((r,i)=>{if(r.status==="rejected"&&gone(r.reason)){ruleDrop(made[i].id);const n=find(made[i].cam)?.n||{id:made[i].cam};lost.push({node:n,recRule:camRecRuleName(n)})}});
      const odd=rs.find(r=>r.status==="rejected"&&!gone(r.reason));if(odd)toast(problemText(odd.reason));
      const got=rs.map((r,i)=>r.status==="fulfilled"?{...made[i],r:r.value}:null).filter(Boolean);
      // Одна камера — одно правило: камера, у которой консоль удалит другое правило, второе не получит
      const only=rows=>{const has=new Set(rows.map(x=>x.node.id));return[...rows,...lost.filter(x=>!has.has(x.node.id)&&has.add(x.node.id))]};
      if(!got.length){if(lost.length)paint();return only([])}
      return API.post("/objects/delete",{idempotencyKey:opKey(),items:got.map(x=>({id:x.r.id,version:x.r.version}))}).then(res=>{
        res.done.forEach(ruleDrop);
        if(res.failed.length)toast(problemText(res.failed[0].code));
        if(res.done.length)toast(i18n("Изменение камеры не применилось: консоль удалила правило записи по движению"));
        paint();
        return only(got.filter(x=>res.done.includes(x.id)).map(x=>({node:find(x.cam)?.n||{id:x.cam},recRule:x.r.name})));
      });
    });
  }).catch(e=>{toast(problemText(e));return[]});
  return q.recDrop;
}
// Правила новых камер (их ещё нет на сервере, шаг createRule не может их назвать) и правила системы без ruleSteps — после
// операции без ошибок
function camRecRulesAfter(rows){
  Promise.allSettled(rows.map(r=>camRecRuleCreate([r.node.id],r.recRule))).then(res=>{
    const ok=res.filter(x=>x.status==="fulfilled").map(x=>x.value),bad=res.find(x=>x.status==="rejected");
    if(bad)toast(problemText(bad.reason));
    if(ok.length)toastAction("recrule",`${i18n("Консоль создала правило")}: ${ok.length>1?ok.length:`«${ok[0].name}»`}`,i18n("Открыть"),()=>ruleGoRule(ok[0].id),12000);
    paint();
  });
}
function camRecEvOk(){const k=ACTION_KINDS.find(x=>x.sub==="rec"&&x.action==="record"),rf=k&&ruleRefField(k,"dur");return!!k&&rf!==null&&(!rf||!rf.options?.length||rf.options.includes("event"))}
// Правила записи по движению нет — правило попадёт в план (n._recRule). «Сбросить» убирает метку вместе с черновиком
function camRecRuleEnsure(n){if(camRecRuleOk()&&!camRecMotionRules(n).length)n._recRule=true}
function camRecRuleName(n){return`${locName(n)} — ${i18n("запись по движению")}`}
// Правило записи по движению создаёт сам сервер: «Применить» идёт с флагом autoRules=true (контракт 0.50.0), и после правки
// камеры сервер судит, нужно ли ей правило. Строка «Добавить: правило» — не шаг операции, а строка под шагами плана.
// Камера уже писала по движению на сервере, и в плане нет её правки (кнопка «Создать правило записи») — строка сама становится
// шагом: правка recordMode тем же значением, после которой сервер и создаст правило
// Без autoRules строка правила камеры на сервере — свой шаг createRule, если система объявила ruleSteps; без ruleSteps
// правило консоль создаёт POST /rules после операции без ошибок (решение владельца на уведомление 170936Z, п. 2)
function recRuleOwn(r,d,n){
  if(!autoRulesOn())return!!r.recRule&&hwVer.has(r.node.id)&&ruleStepsOn();
  return!!r.recRule&&hwVer.has(r.node.id)&&!d.some(x=>!x.recRule&&(x.node||n)===r.node&&(x.key||x.edit||x.schemaProp||(x.fld&&!DET_FLD[x.fld]))
    &&!x.add&&!x.folders&&!x.stub&&!x.bridge&&!cardCallOf(x)&&!ipsReplaceOf(x));
}
// Шаги плана: строки правила без своего шага не считаются
// Шаги плана. Без autoRules и ruleSteps план только из строк правила (кнопка «Создать правило записи») — шагов операции нет:
// считаются строки правила, их консоль создаёт запросом POST /rules
function cardSteps(d,n){const s=d.filter(r=>!r.recRule||recRuleOwn(r,d,n));return s.length?s:d.filter(r=>r.recRule)}
// Строки плана «Добавить: правило»: у камеры карточки и у камер регистратора — правило на камеру, как в Axxon One
function camRecRulePlanRows(n,out,root=n){
  const walk=d=>{if(handCam(d)&&d._recRule&&camArchs(d).some(x=>!x.ro&&x.rec==="motion")&&!camRecMotionRules(d).length)
    out.push({node:d,recRule:camRecRuleName(d),label:`${d!==root?`«${locName(d)}»: `:""}${i18n("Добавить")}: ${i18n("правило")} «${camRecRuleName(d)}»`,fromT:"—",toT:i18n(autoRulesOn()?"сервер создаст правило":hwVer.has(d.id)&&ruleStepsOn()?"консоль создаст правило":"консоль создаст после операции")});
    (d.devices||[]).forEach(walk)};
  walk(n);
}
// Новый детектор ещё не создан на сервере, и операция не может сослаться на него по номеру: тогда поле пустое —
// «все детекторы камеры», новый в их числе. Детектор с сервера — его номер в recordDetectorIds
// Нет поля — уже «все детекторы»: детектор с сервера в их числе, поле не трогаем
function camRecMotionBind(n,d){
  if(hwVer.has(d.id)&&!Array.isArray(n.recDets))return;
  if(!("_recDetsWas" in n))n._recDetsWas=n.recDets===undefined?undefined:[...n.recDets];
  if(hwVer.has(d.id))n.recDets=[...new Set([...n.recDets,d.id])];else delete n.recDets;
}
function camRecMotionFix(id){const n=find(id)?.n;if(!n)return;camRecMotionBind(n,camMotionDetEnsure(n));camRecRuleEnsure(n);setD(true);paint()}
// Чего не хватает режиму mode строки хранилища: {k, text} или null
function camRecGap(n,mode){
  if(mode==="motion"){
    if(!camRecMotionDets(n).length)return{k:"nodet",text:i18n("Запись не начнётся, потому что у камеры нет детектора движения.")};
    return !edgeRulesOn()||n._recRule||camRecMotionRules(n).length?null:{k:"norule",text:i18n("Запись не начнётся, потому что ни одно правило автоматизации не запускает запись по движению.")};
  }
  if(mode==="sched"){
    const id=n.recordScheduleId,s=id?schById(id):null;
    if(!id)return{k:"nosch",text:i18n("Запись не начнётся, потому что у камеры нет расписания записи.")};
    if(!s)return{k:"schgone",text:i18n("Запись не начнётся, потому что расписания записи больше нет.")};
    if(schEmpty(s))return{k:"schempty",text:`${i18n("Запись не начнётся, потому что расписание")} «${s.name}» ${i18n("не включает запись ни в один день.")}`};
  }
  return null;
}
// Все пробелы камеры: по одному на режим из её строк хранилищ
function camRecGaps(n){return[...new Set(camArchs(n).filter(x=>!x.ro).map(x=>x.rec))].map(m=>camRecGap(n,m)).filter(Boolean)}
function camRecGapHtml(n,mode){
  const g=camRecGap(n,mode);if(!g)return"";
  const fl=camRecFlash===n.id;if(fl)setTimeout(()=>{if(camRecFlash===n.id)camRecFlash=null},0);   // вспышка — на одну отрисовку
  return`<div class="bk-hint rec-gap${fl?" rec-gap-flash":""}" data-rec-gap="${g.k}">${lu("triangle-alert")} ${escHtml(g.text)}</div>`;
}
// Предупреждение моргает, когда пользователь сменил режим или хранилище: иначе строку под таблицей легко не заметить
let camRecFlash=null;
function camRecFlashOn(id){camRecFlash=id}
// Переход к детектору камеры: вкладка «Детекторы», детектор выбран
function camRecDetGo(camId,detId){detSelSet(detId);goTab("det");hwFlashLanding()}   // переход по ссылке моргает, как другие
// Полоса «Когда писать» под строкой хранилища: что запускает запись в выбранном режиме
// Постзапись «По движению» — шаг «Записывать» правила, поля у камеры для неё нет: число секунд читается из правила, правка — в правиле
function camRecAfterHtml(r){
  const a=ruleActs(r).find(x=>x.it.action==="record"),n=a&&a.it.after!=null&&a.it.after!==""?+a.it.after:0;   // шага «Ещё после конца» нет — сервер берёт 0
  return`<span data-rec-after>${n>0?i18n("Запись идёт ещё {n} с после конца движения.").replace("{n}",n):i18n("Запись кончается вместе с движением.")}</span> <button type="button" class="lk" ${onEv("click",["ruleGoRule",r.id])}>${i18n("Изменить в правиле")}</button>`;
}
function camRecWhenHtml(n,x){
  const v=x.rec;
  if(v!=="motion"&&v!=="sched")return"";
  let body;
  if(v==="motion"){
    const ds=camRecMotionDets(n),rr=camRecMotionRules(n),g=camRecGap(n,"motion");
    const dets=`${i18n(ds.length>1?"Детекторы":"Детектор")} ${ds.slice(0,2).map(d=>`<button type="button" class="lk" ${onEv("click",["camRecDetGo",n.id,d.id])}>«${escHtml(detTitle(d))}»</button> (${i18n(d.builtin?"встроенный":"на сервере")})`).join(", ")}${ds.length>2?` ${i18n("и ещё")} ${ds.length-2}`:""}`;
    const rule=rr.length?` ${i18n("Правило")} <button type="button" class="lk" ${onEv("click",["ruleGoRule",rr[0].id])}>«${escHtml(rr[0].name)}»</button> ${i18n("запускает запись, пока детектор видит движение.")} ${camRecAfterHtml(rr[0])}`
      :n._recRule?(autoRulesOn()?` ${bridgeT("Сервер создаст правило записи «{имя}», когда вы примените изменения.",{имя:escHtml(camRecRuleName(n))})}`:` ${i18n("Консоль создаст правило записи")} «${escHtml(camRecRuleName(n))}», ${i18n("когда вы примените изменения.")}`)
      :!edgeRulesOn()?` ${i18n("Нет права читать правила автоматизации.")}`:"";
    const both=camRecRuleOk()&&!camRecMotionRules(n).length;
    const fix=g&&(g.k==="nodet"?can("createUnits"):camRecRuleOk())?`<div class="ca-when-add"><button type="button" class="btn s pri" data-rec-motion-fix ${onEv("click",["camRecMotionFix",n.id])}>${lu("plus",13)} ${i18n(g.k!=="nodet"?"Создать правило записи":both?"Создать детектор и правило записи":"Создать детектор движения")}</button></div>`:"";
    body=g?(g.k==="norule"?`<div class="ca-when-ok" data-rec-dets>${dets}.</div>`:"")+camRecGapHtml(n,"motion")+fix
      :`<div class="ca-when-ok" data-rec-dets>${dets}.${rule}</div>`;
  }else{
    const s=n.recordScheduleId?schById(n.recordScheduleId):null;
    body=`<div class="ca-sch" data-rec-sched><label>${i18n("Расписание записи")}</label>${recSchedHtml(n)}${s?`<span class="sub" data-rec-sched-text>${escHtml(schText(s,true))}</span><button type="button" class="lk" ${onEv("click",["camRecSchOpen",s.id])}>${i18n("Открыть расписание")} →</button>`:""}</div>${camRecGapHtml(n,"sched")}`;
  }
  return`<tr class="ca-when" data-rec-when="${v}"><td colspan="4">${body}</td></tr>`;
}
// Кнопки нового правила записи: шаблон «Движение — запись», пустое правило, детектор
function camRecAddHtml(n){
  if(!can("createRule"))return"";
  const dets=camDetectors(n).length,b=[];
  if(dets&&edgeTplOk("mrec"))b.push(`<button type="button" class="btn s" ${onEv("click",["camRecRuleNew",n.id,"mrec"])}>${lu("zap",13)} ${i18n("Движение — запись")}</button>`);
  if(camRecActOk())b.push(`<button type="button" class="btn s" ${onEv("click",["camRecRuleNew",n.id,""])}>${lu("zap",13)} ${i18n("Правило с записью…")}</button>`);
  if(!dets)b.push(`<button type="button" class="btn s" ${onEv("click",["goTab","det"])}>${i18n("Создать детектор")} →</button>`);
  return b.length?`<div class="ca-when-add" data-cam-rec-add>${b.join("")}</div>`:"";
}
// Переход к расписанию в «Автоматизации»: раздел открывается без своей вспышки, подсветит ruleOpen
function camRecSchOpen(id){if(!ruleGoApp())return;ruleOpen("sch:"+id,true)}
// Новое правило с записью этой камеры: шаблон «Движение — запись» (камера в событии) или пустое правило с действием «Записывать»
function camRecRuleNew(id,tpl){
  const n=find(id)?.n;if(!n||!can("createRule"))return;
  const ref=refMake([n.id],[]),back={id:n.id,tab:"rec"};
  let preset;
  if(tpl&&edgeTplOk(tpl)){const t=RULE_TPL.find(x=>x.id===tpl),it=ruleClone(t.make().when[0]);it.ref=ref;
    preset={start:t.start,tpl,back,when:[it],note:"Консоль подставила камеру в событие правила."}}
  else{const st=startDeclared("event")?"event":ruleNewStartDef();
    preset={start:st,back,then:[st==="event"?{sub:"rec",action:"record",ref,dur:"event",after:10}:{sub:"rec",action:"record",ref,dur:"min",minutes:10}],note:"Консоль подставила камеру."}}
  if(!ruleGoApp())return;
  ruleNewOpen(preset);
}
// Сервер объявил действие «Записывать» (контракт: возможности правил)
function camRecActOk(){const k=ACTION_KINDS.find(x=>x.sub==="rec"&&x.action==="record");return!!k&&actDeclared(k)}
const CAM_REC_START={event:"по событию",sched:"по расписанию",manual:"по кнопке"};
// Блок «Запись по правилам»: как «Репликация по правилам» у встроенного хранилища
function camRecRulesHtml(n){
  const list=camArchs(n);if(!list.length)return"";
  const rr=camRecRules(n);
  if(!rr.length)return"";
  const note=`<p class="sub er-rules-nt">${i18n("Правило автоматизации с действием «Записывать» запускает запись по событию. Режим «По движению» создаёт такое правило сам. Правило с действием «Начать репликацию» забирает записи со встроенного хранилища камеры.")}</p>`;
  const rows=rr.length?`<table class="er-tbl er-rules" data-cam-rec-rules><colgroup><col><col style="width:240px"><col style="width:130px"><col style="width:150px"></colgroup>
    <thead><tr><th>${i18n("Правило")}</th><th>${i18n("Что делает")}</th><th>${i18n("Сейчас")}</th><th></th></tr></thead><tbody>${rr.map(r=>{
      const rec=camRecRuleList(n).find(x=>x.r===r)?.rec,st=ruleState(r);
      const what=`${i18n(rec?"Записывает":"Забирает со встроенного хранилища")}${CAM_REC_START[r.start]?` · ${i18n(CAM_REC_START[r.start])}`:""}`;
      return`<tr><td class="er-ell" data-tip="${escHtml(r.name)}">${lu("zap",14)} ${escHtml(r.name)}</td><td class="er-ell">${escHtml(what)}</td><td><span class="er-st ${st==="on"?"ok":"off"}">${i18n(st==="err"?"Ошибка":ruleStateName(r))}</span></td><td><button type="button" class="btn s" ${onEv("click",["ruleGoRule",r.id])}>${i18n("Открыть правило")}</button></td></tr>`;
    }).join("")}</tbody></table>`
    :"";   // без правил блока нет (выше), поэтому пустого состояния здесь нет
  const add=can("createRule")?`<div class="er-rules-add"><span class="sub">${i18n("Создать правило для этой камеры. Консоль откроет мастер правила и подставит камеру.")}</span>${camRecAddHtml(n)}</div>`:"";
  return card("Запись по правилам",note+rows+add,`<span class="sub" style="font-weight:400">${rr.length}</span>`);
}
function recordModeLabel(rec){
  return(REC_MODES_ALL.find(([v])=>v===rec)||REC_MODES_ALL[0])[1];
}
// Репликация возможна, только если у камеры есть встроенное хранилище (SD/eMMC)
function edgeStorage(n){return(n?.devices||[]).find(d=>handOf(d,"storage"))||null}
// Откуда камера реплицирует: своя карта памяти или диск её регистратора.
function recEdge(n){return edgeStorage(n)||(handCam(n)?edgeStorage(ipsrvOwnerNode(n)):null)}
// Встроенное хранилище — не объект дерева, а часть записи устройства, как
// edge storage у Milestone и edge recording у Genetec: объём, состояние и
// выгрузка записей в хранилище сервера.
// ── Встроенное хранилище и репликация (контракт 0.6.0, профиль vms.edge/1) ───────────────────────────
// Настройка — свойство хранилища replication {mode, archiveId, speedLimitMbps, excludedCameras}, состояние — status.observed.
// replicationStatus (state, gaps, cameras у регистратора), носитель — mediaOk и profileG. Всё это приходит с сервером в объекте
// хранилища и в событии replication.changed. mode all и recordMode replica камеры — одно и то же: сервер ставит режим камерам
// сам. Ручной забор периода — POST /units/{uid}/archive-fetch для каждой камеры хранилища.
const edgeArchSel=new Set();      // отмеченные строки вкладки архива
// Типы «Заполнять пропуски», «По расписанию» и «Только события» в Axxon One делают макросы, поэтому они живут в
// «Автоматизации», а не здесь: у хранилища — только постоянная репликация и список правил, которые забирают с него записи
const EDGE_TYPES=[
  {id:"off",name:"Выключена",
    cam:"Сервер сам не забирает записи с карты. Правило автоматизации может забрать записи по событию или по расписанию.",
    nvr:"Сервер сам не забирает записи с диска регистратора. Правило автоматизации может забрать записи по событию или по расписанию.",
    fit:"",ax:"",strip:"LLLLLLLLLggLLLLLLLLLLLLL"},
  {id:"all",name:"Забирать всё",
    cam:"Камера пишет только на карту. Сервер забирает с карты все записи и не держит живой поток.",
    nvr:"Регистратор пишет на свой диск. Сервер забирает с диска все записи и не держит живой поток.",
    fit:"Канал слабый: сеть нагружается равномерно, архив отстаёт на минуты.",ax:"Axxon One: режим репликации «Always»",strip:"PPPPPPPPPPPPPPPPPPPPPPPP"}
];
// Шаблоны правил репликации (RULE_TPL): что делает правило и как подставить в него камеры хранилища
// Карточка шаблона — как прежние типы репликации: полоса за сутки, когда выбрать, аналог в Axxon One; нажатие создаёт правило
const EDGE_RULE_TPL=[
  {tpl:"rgap",name:"Заполнять пропуски",sub:"После обрыва потока сервер забирает пропущенные минуты.",slot:"when",
    cam:"Камера передаёт видео на сервер. Когда связь пропадает, камера пишет на карту. После восстановления связи сервер забирает с карты только пропущенные минуты.",
    nvr:"Регистратор передаёт видео на сервер. Когда связь пропадает, регистратор пишет на свой диск. После восстановления связи сервер забирает только пропущенные минуты.",
    fit:"Связь с устройством иногда пропадает.",ax:"Axxon One: макрос «Offline periods» по событию «Signal restored»",strip:"LLLLLLLLLPPLLLLLLLLLLLLL"},
  {tpl:"rsch",name:"По расписанию",sub:"Сервер забирает записи в заданное время, например ночью.",slot:"then",
    cam:"Камера пишет на карту. Сервер забирает записи только в заданное время, например ночью.",
    nvr:"Регистратор пишет на диск. Сервер забирает записи только в заданное время, например ночью.",
    fit:"Днём канал нужен для живого видео.",ax:"Axxon One: «On demand» и макрос «Time schedule»",strip:"PPPPPPCCCCCCCCCCCCCCCCPP"},
  {tpl:"revt",name:"Только события",sub:"Сервер забирает фрагменты вокруг движения.",slot:"when",
    cam:"Камера пишет на карту. Сервер забирает только фрагменты вокруг событий: движения, тревоги.",
    nvr:"Регистратор пишет на диск. Сервер забирает только фрагменты вокруг событий: движения, тревоги.",
    fit:"Нужно сберечь канал и место в архиве.",ax:"Axxon One: «On demand» и макрос по событию",strip:"CCCPCCCCPPCCCCCPCCCCCCCC"}];
function edgeType(id){return EDGE_TYPES.find(t=>t.id===id)||EDGE_TYPES[0]}
// ── Прореживание кадров при репликации ──
// Поле replication.frameSkip хранилища (профиль vms.edge/1 1.3): none, keyframes, 20, 30, 60, 120, 240. Правка идёт в черновик
// хранилища, как остальные поля replication: план → очередь → отчёт.
// Настройка одна на хранилище и действует на все заборы: постоянную репликацию, правила и «Забрать период», как
// «Frame skipping, fps» у источника репликации в Axxon One. Живой поток в архив сервер не прореживает.
// id, подпись, что попадёт в архив, n — шаг в секундах (0 — все кадры, 2 — каждый опорный кадр)
const EDGE_SKIP_OPTS=[
  {id:"none",name:"Все кадры",
    what:"Сервер забирает все кадры. Видео в архиве плавное, архив занимает столько же места, сколько на устройстве.",n:0},
  {id:"key",name:"Только опорные кадры",
    what:"Сервер забирает только опорные кадры, обычно 1 кадр в 1–2 секунды. Видео идёт рывками. Архив занимает примерно в 7–10 раз меньше места.",n:2},
  {id:"20",name:"1 кадр в 20 с",what:"Сервер забирает 1 опорный кадр в 20 секунд. В архиве остаются снимки, а не видео.",n:20},
  {id:"30",name:"1 кадр в 30 с",what:"Сервер забирает 1 опорный кадр в 30 секунд. В архиве остаются снимки, а не видео.",n:30},
  {id:"60",name:"1 кадр в 60 с",what:"Сервер забирает 1 опорный кадр в минуту. В архиве остаются снимки, а не видео.",n:60},
  {id:"120",name:"1 кадр в 120 с",what:"Сервер забирает 1 опорный кадр в 2 минуты. В архиве остаются снимки, а не видео.",n:120},
  {id:"240",name:"1 кадр в 240 с",what:"Сервер забирает 1 опорный кадр в 4 минуты. В архиве остаются снимки, а не видео.",n:240}];
// Значение поля контракта ↔ id пункта: «keyframes» — «key»
function edgeSkipId(v){return v==="keyframes"?"key":v||"none"}
function edgeSkip(st){return EDGE_SKIP_OPTS.find(o=>o.id===edgeSkipId(st?.replication?.frameSkip))||EDGE_SKIP_OPTS[0]}
function edgeOwner(st){return find(st.id)?.p||null}
function edgeIsNvr(st){return handOf(edgeOwner(st),"ipsrv")}
// Настройка с сервера: type — mode (off, all), arch — хранилище назначения, speed — предел, excl — исключённые камеры
function edgeRep(st){
  const r=st.replication||{};
  return{type:r.mode==="all"?"all":"off",arch:r.archiveId||null,speed:r.speedLimitMbps||0,excl:new Set(r.excludedCameras||[])};
}
// Сколько дней помещается на карте: основной поток около 4 Мбит/с, у регистратора — все его камеры
function edgeDays(st){
  const gb=gbOf(st.size);if(!gb)return null;
  const o=edgeOwner(st),cams=handOf(o,"ipsrv")?Math.max(1,ipsrvCameras(o).length):1;
  return gb/(43*cams);
}
function edgeDaysText(d){return d==null?"—":d<1?i18n("меньше суток"):`${i18n("около")} ${d<10?d.toFixed(1).replace(".",","):Math.round(d)} ${i18n("дн.")}`}
function edgeWord(st){return edgeIsNvr(st)?{from:i18n("с диска регистратора"),on:i18n("на диске регистратора"),what:i18n("диск")}:{from:i18n("с карты"),on:i18n("на карте"),what:i18n("карта")}}
// Состояние с сервера: общее или камеры регистратора. null — репликации нет: сервер ничего не забирал и правил нет
const EDGE_STATE={off:["выключена","off"],waiting:["ждёт связи","wait"],planned:["ждёт запуска","plan"],running:["забирает","run"],ok:["в норме","ok"]};
const EDGE_RESULT={queued:"в очереди",done:"сервер забрал",lost:"потерян: устройство записало поверх"};
function edgeLeftText(sec){
  if(sec==null)return"—";
  if(sec<60)return`${sec} ${i18n("с")}`;
  return sec<3600?`${Math.ceil(sec/60)} ${i18n("мин")}`:`${Math.floor(sec/3600)} ${i18n("ч")} ${Math.ceil(sec%3600/60)} ${i18n("мин")}`;
}
const edgeHm=ms=>new Date(ms).toLocaleTimeString(uiLang==="ru"?"ru-RU":"en-GB",{hour:"2-digit",minute:"2-digit"});
function edgeGapText(g){
  const a=Date.parse(g.from),b=Date.parse(g.to),m=Math.max(1,Math.round((b-a)/60000));
  return{range:`${tlDate(a)}–${new Date(a).toDateString()===new Date(b).toDateString()?edgeHm(b):tlDate(b)}`,dur:m<60?`${m} ${i18n("мин")}`:`${Math.floor(m/60)} ${i18n("ч")}${m%60?` ${m%60} ${i18n("мин")}`:""}`,result:g.result,text:EDGE_RESULT[g.result]||g.result};
}
function edgeStat(st,camId){
  // Значение без ожидаемых полей (нет state, cameras и gaps — не списки) — состояние «—», без исключения
  const s=st.replicationStatus;if(!s||typeof s!=="object")return null;
  const p=edgeRep(st),rl=edgeRulesFor(st,camId),cam=camId&&Array.isArray(s.cameras)?s.cameras.find(c=>c.cameraId===camId):null,sc=cam||s;
  if(sc.state==="off"&&!rl.length)return null;
  const state=sc.state==="off"?"planned":sc.state;
  const next=sc.nextTransferAt?tlDate(Date.parse(sc.nextTransferAt)):p.type==="all"&&!(camId&&p.excl.has(camId))?i18n("постоянно"):rl.length?i18n("по правилу"):"—";
  const last=sc.lastTransferAt?tlDate(Date.parse(sc.lastTransferAt)):"—";
  const today=s.bytesToday>=0.05*GB?`${(s.bytesToday/GB).toFixed(1).replace(".",",")} ${i18n("ГБ")}`:`0 ${i18n("ГБ")}`;
  const es=EDGE_STATE[state]||["—",""];
  return{state,label:es[0],cls:es[1],lag:s.lagSec!=null?edgeLeftText(Math.max(60,s.lagSec)):"—",left:edgeLeftText(sc.timeLeftSec??s.timeLeftSec),next,today,last,
    // Нет gaps — система историю пропусков не ведёт (контракт 0.82.0): консоль о пропусках молчит. [] — пропусков нет
    gapsKnown:Array.isArray(sc.gaps),gaps:(Array.isArray(sc.gaps)?sc.gaps:[]).map(edgeGapText)};
}
function edgeStatChip(s){
  if(!s)return`<span class="er-st off">${i18n("выключена")}</span>`;
  return`<span class="er-st ${s.cls}">${i18n(s.label)}</span>`;
}
// Одна фраза «что произойдёт»: тип, источник, куда, ограничения
function edgeSummary(st,camId){
  const p=edgeRep(st),w=edgeWord(st),a=archById(p.arch),to=a?`«${escHtml(locName(a))}»`:i18n("хранилище, которое ещё нужно выбрать");
  const d=edgeDays(st),keep=d==null?"":` ${i18n("Хранилище держит записи")} ${edgeDaysText(d)}: ${i18n("если сервер не заберёт их за это время, устройство перезапишет старые минуты.")}`;
  switch(p.type){
    case"off":{const n=edgeRulesFor(st,camId).length;
      return n?`${i18n("Сервер сам не забирает записи")} ${w.from}. ${i18n("Правил автоматизации, которые забирают записи:")} ${n}.${edgeSkip(st).n?` ${i18n("Прореживание кадров:")} ${i18n(edgeSkip(st).name).toLowerCase()}.`:""}${keep}`
        :i18n("Сервер не забирает записи. Записи остаются")+` ${w.on}. `+i18n("Устройство записывает новые записи поверх старых.")}
    case"all":return`${i18n("Сервер забирает")} ${w.from} ${edgeSkip(st).n?`${i18n("записи в")} ${to}. ${i18n("Прореживание кадров:")} ${i18n(edgeSkip(st).name).toLowerCase()}.`:`${i18n("все записи в")} ${to}.`} ${i18n("Живого потока нет: архив отстаёт на несколько минут.")}${keep}`;
  }
  return"";
}
// ── Правила автоматизации, которые забирают записи с хранилища ──
// Правило забирает с хранилища, если его действие «Начать репликацию» указывает на камеру хранилища
// (у регистратора — на любую его камеру; camId — только на эту камеру). «Устройство из события» — это камеры события правила
function edgeRepActs(x,out=[]){
  if(Array.isArray(x))x.forEach(v=>edgeRepActs(v,out));
  else if(x&&typeof x==="object"){if(x.action==="replicate")out.push(x);Object.values(x).forEach(v=>edgeRepActs(v,out))}
  return out;
}
function edgeCams(st){const o=edgeOwner(st);return!o?[]:handOf(o,"ipsrv")?ipsrvCameras(o):handCam(o)?[o]:[]}
function edgeRulesOn(){return can("listRules")}
function edgeActHits(r,a,cams){return(a.ref==="$src"?r.when.map(w=>w.ref):[a.ref]).some(ref=>ref&&refNodes(ref,["camera"]).some(c=>cams.has(c.id)))}
function edgeRulesFor(st,camId){
  if(!edgeRulesOn())return[];
  const cams=new Set(camId?[camId]:edgeCams(st).map(c=>c.id));if(!cams.size)return[];
  return rules.filter(r=>!r._new&&edgeRepActs(r.then).some(a=>edgeActHits(r,a,cams)));
}
// Шаблоны репликации, которые сервер умеет: событие, действие и способ запуска объявлены
function edgeTplOk(tpl){const t=RULE_TPL.find(x=>x.id===tpl);return!!t&&startDeclared(t.start)&&ruleTplDeclared(t)}
function edgeRulesGo(){const tpl=EDGE_RULE_TPL.map(d=>d.tpl).find(edgeTplOk);if(!ruleGoApp())return;ruleNewOpen(tpl?{start:RULE_TPL.find(x=>x.id===tpl).start,tpl}:null)}
// Состояние хранилища и режим записи камер меняет сервер сам: версия объекта при этом не растёт, поэтому кэш перечитывается
// без сравнения версий (hwFullAll читает только неполные строки)
function edgeRefresh(ids){return Promise.all(ids.map(id=>API.get(`/units/${id}`).then(u=>hwApplyUnit(u)).catch(()=>{})))}
// Прототип 124: настройка постоянной репликации — в черновик хранилища (ключ replication), сервер получит её по «Применить»
function edgePatch(id,set,done,quiet){
  const st=find(id)?.n;if(!st)return Promise.resolve();
  draftFor(st);
  st.replication={...(st.replication||{}),...set};
  // Значение, как в сохранённом виде («Все кадры» там, где поля нет): поле возвращается как было, плана и правки нет
  if("frameSkip" in set){
    const was=repBaseSnap(st)?.replication?.frameSkip;
    if(edgeSkipId(was)===edgeSkipId(set.frameSkip)){if(was===undefined)delete st.replication.frameSkip;else st.replication.frameSkip=was}
  }
  if(sel===id&&cardDraft?.id===id)dirtySet(true);
  if(done)done();
  if(!quiet)toast(i18n("Настройка репликации в плане"));
  gear();
  return Promise.resolve(true);
}
function edgePull(id,from,to){
  const st=find(id)?.n,a=Date.parse(from),b=Date.parse(to);if(!st)return;
  if(!(b>a)){toast(i18n("Конец периода должен быть позже начала."));return}
  const all=edgeCams(st),cams=all.filter(c=>c.arch),noMain=all.filter(c=>!c.arch);
  if(!cams.length){toast(i18n("У камер хранилища нет основной записи. Серверу некуда забирать."));return}
  // edgeOnly: сервер заказывает забор пропусков периода и не тратит квоту «закрепить» (7 просьб на человека)
  Promise.all(cams.map(c=>API.post(`/units/${c.id}/archive-fetch`,{archiveId:c.arch,from:new Date(a).toISOString(),to:new Date(b).toISOString(),edgeOnly:true}).then(r=>({c,n:r.edgeOrdered||0}),()=>({c,n:-1}))))
    .then(res=>{
      const ordered=res.filter(x=>x.n>0).length,failed=[...res.filter(x=>x.n<0).map(x=>x.c),...noMain];
      const names=failed.slice(0,3).map(c=>`«${locName(c)}»`).join(", ")+(failed.length>3?` ${i18n("и ещё")} ${failed.length-3}`:"");
      toast(`${ordered?`${i18n("Сервер забирает период. Камер:")} ${ordered}.`:i18n("В этом периоде нечего забирать.")}${failed.length?` ${i18n("Сервер отказал для камер:")} ${names}.`:""}`);
      return edgeRefresh([id]);
    }).then(()=>gear());
}
// Короткая подпись в строке «Периферии»
function edgePeriphText(st){
  if(nodeFieldOff(st,"replication"))return"";
  const p=edgeRep(st);if(p.type==="all")return i18n("репликация: забирать всё");
  const n=edgeRulesFor(st).length;return n?`${i18n("правил репликации:")} ${n}`:i18n("репликация выключена");
}
// Подпись репликации в итогах: постоянная, по правилам или выключена
function edgeRepLabel(st,camId){
  const p=edgeRep(st);if(p.type==="all")return i18n(edgeType("all").name);
  const n=edgeRulesFor(st,camId).length;return n?`${i18n("По правилам:")} ${n}`:i18n(edgeType("off").name);
}
// Карточка на вкладке «Архив» камеры и регистратора: итог и переход к настройке
function edgeStorageCardHtml(owner){
  if(!edgeOn())return"";
  edgeLoadOwn(owner);
  const own=edgeStorage(owner),nvrOf=!own&&handCam(owner)?ipsrvOwnerNode(owner):null,st=own||edgeStorage(nvrOf);
  if(!st)return"";
  const cam=nvrOf?owner.id:undefined,p=edgeRep(st),s=edgeStat(st,cam),a=archById(p.arch),excluded=nvrOf&&p.excl.has(owner.id)&&p.type==="all";
  const where=nvrOf?`${i18n("Записи камеры лежат на диске регистратора")} <button type="button" class="lk" ${onEv("click",["pick",nvrOf.id])}>${escHtml(locName(nvrOf))}</button>. ${i18n("Регистратор задаёт одну постоянную репликацию для всех своих камер.")}`
    :`${i18n(handOf(owner,"ipsrv")?"Диск внутри регистратора.":"Карта памяти внутри камеры.")}`;
  const body=`<div class="mx">
      <div class="mc"><span>${i18n("Объём")}</span><b>${escHtml(st.size||"—")}</b></div>
      <div class="mc"${pfa(st,"replication")}><span>${i18n("Репликация")}</span><b>${excluded?i18n("камера не входит"):escHtml(edgeRepLabel(st,cam))}</b></div>
      <div class="mc"${pfa(st,"replication")}><span>${i18n("Куда")}</span><b class="er-ell" data-tip="${escHtml(a?locName(a):"—")}">${p.type!=="all"||excluded?"—":escHtml(a?locName(a):"—")}</b></div>
      <div class="mc"${pfa(st,"replicationStatus")}><span>${i18n("Сейчас")}</span><b>${excluded?edgeStatChip(null):edgeStatChip(s)}</b></div>
    </div>
    <p class="sub" style="margin-top:10px">${where} ${excluded||nodeFieldOff(st,"replication")?"":edgeSummary(st,cam)}</p>
    <button type="button" class="btn s"${pfa(st,"replication")} ${onEv("click",["edgeOpen",`${st.id}`])}>${i18n("Настроить репликацию")}</button>`;
  // Камера: «Включить», глубина и период кэша (параметры драйвера) — в этом же блоке, сверху; одного блока с этим именем хватает
  // Выключено — консоль с картой не работает: объём и репликацию не показываем, чтобы блок не спорил сам с собой
  const fs=handCam(owner)&&drvEdgeMerged(owner)?drvGroups(owner,"rec").get(DRV_EDGE):null;
  if(!fs)return card("Встроенное хранилище",body);
  const m=drvMain(fs),on=!m||!!drvVal(owner,...m);
  return drvGroupCardHtml(owner,DRV_EDGE,fs,on?body:`<p class="sub">${i18n("Консоль не берёт записи с карты памяти. Чтобы смотреть эти записи и забирать их в хранилище, включить встроенное хранилище.")}</p>`);
}
// ── Вкладка архива «Встроенные хранилища»: устройства его сервера с картой или диском ──
// Все встроенные хранилища — одним перечнем GET /units?kind=storage: в дереве они видны только в раскрытой ветке
let edgeLoad=null; // {done}
function edgeLoadSet(v){return edgeLoad=v}
// После загрузки хранилищ — перерисовать, только если на экране то, что их показывает
function edgeLoadRepaint(){
  const n=find(sel)?.n;if(app!=="hw"||!n)return;
  if(((handOf(n,"domain")||handOf(n,"server"))&&tab==="edges")||(n.type==="archive"&&tab==="edge")||((handCam(n)||handOf(n,"ipsrv"))&&(tab==="rec"||tab==="io"))||(handOf(n,"storage")&&tab==="rep"))gear();
}
// Профиль vms.edge/1 объявил хоть один вид (встроенное хранилище, вид плагина): без него вкладок репликации нет
function edgeOn(){return profileKinds("vms.edge/1").length>0}
// Событие replication.changed: состояние хранилища изменилось — перечитать его и перерисовать то, что на экране
// Поток событий связи шлёт их сотнями: перечитывается только то, что на экране, и один раз за паузу в потоке
const edgeEvPend=new Set();let edgeEvT=0;
function edgeOnEvent(m){
  if(!hwVer.has(m.entityId))return;
  edgeEvPend.add(m.entityId);
  clearTimeout(edgeEvT);
  edgeEvT=setTimeout(()=>{
    const ids=[...edgeEvPend];edgeEvPend.clear();
    const n=find(sel)?.n,shown=app==="hw"&&n&&(handOf(n,"storage")||tab==="edges"||tab==="edge"||tab==="rec"||tab==="io");
    if(!shown){                                // экран хранилищ закрыт: следующий экран прочитает сам
      edgeFreshAt=0;ids.forEach(id=>edgeOwnDone.delete(find(id)?.p?.id));return;
    }
    // Пачками по 50: остальные ждут своей очереди, ничего не теряется
    const batches=[];for(let i=0;i<ids.length;i+=50)batches.push(ids.slice(i,i+50));
    batches.reduce((p,b)=>p.then(()=>edgeRefresh(b)),Promise.resolve()).then(()=>{ruleIdxDrop();edgeLoadRepaint()});
  },150);
}
// Хранилище, которого страница не наблюдает, событий не шлёт: на экранах встроенных хранилищ состояние перечитывается
// не чаще раза в 30 секунд
let edgeFreshAt=0;
function edgeFresh(){
  if(!edgeLoad?.done||edgeLoad.failed||Date.now()-edgeFreshAt<30000)return;
  edgeFreshAt=Date.now();
  unitsAll({implements:"vms.edge/1"}).then(rows=>{rows.forEach(u=>{if(hwVer.has(u.uid))hwApplyUnit(u)});ruleIdxDrop();edgeLoadRepaint()}).catch(()=>{});
}
// Переход на страницу хранилища по ссылке: место, куда пришли, моргает (как flOpen)
function edgeOpen(id){hwJumpFlashSet(true);pick(id,{tab:"rep"});hwJumpFlashSet(false)}
// Вкладки камеры читают только хранилище этой камеры или её регистратора, а не все хранилища системы
const edgeOwnDone=new Set();
function edgeLoadOwn(owner){
  const ids=[owner.id,...(handCam(owner)&&ipsrvOwnerNode(owner)?[ipsrvOwnerNode(owner).id]:[])];
  ids.filter(id=>!edgeOwnDone.has(id)).forEach(id=>{
    edgeOwnDone.add(id);
    unitsAll({implements:"vms.edge/1",parentId:id}).then(rows=>hwEnsure(rows.map(r=>r.uid)).then(()=>edgeRefresh(rows.map(r=>r.uid)))).then(()=>{ruleIdxDrop();edgeLoadRepaint()}).catch(()=>edgeOwnDone.delete(id));
  });
}
function edgeLoadAll(){
  if(edgeLoad)return;
  edgeLoad={busy:true};
  unitsAll({implements:"vms.edge/1"}).then(rows=>hwEnsure(rows.map(r=>r.uid)).then(()=>hwFullAll(rows.map(r=>r.uid)))).then(()=>{edgeLoad={done:true};edgeFreshAt=Date.now();ruleIdxDrop();if(rulePk)rulePickList();edgeLoadRepaint()}).catch(()=>{edgeLoad={done:true,failed:true};if(rulePk)rulePickList();edgeLoadRepaint()});
}
function edgeOfServer(sid){
  const out=[];
  walkAll(n=>{if(!handOf(n,"storage"))return;const o=find(n.id)?.p;if(!o)return;const s=cameraTreeServer(o.id);if(s&&s.id===sid)out.push(n)});
  return out;
}
function edgeArchPickToggle(id){if(edgeArchSel.has(id))edgeArchSel.delete(id);else edgeArchSel.add(id);gear()}
function edgeArchPickAll(ids,on){ids.forEach(id=>on?edgeArchSel.add(id):edgeArchSel.delete(id));gear()}
function edgeArchBulk(aid,type){
  if(!type)return;
  const sv=archServer(archById(aid)),here=new Set(sv?edgeOfServer(sv.id).map(n=>n.id):[]),ids=[...edgeArchSel].filter(id=>here.has(id));
  if(!ids.length)return;
  const set=type==="off"?{mode:type}:{mode:type,archiveId:aid};
  Promise.all(ids.map(id=>edgePatch(id,set,null,true))).then(res=>{
    const bad=res.filter(x=>!x).length;
    toast(`${i18n("Постоянная репликация:")} ${i18n(edgeType(type).name).toLowerCase()}. ${i18n("Встроенных хранилищ:")} ${ids.length-bad}${bad?`. ${i18n("Сервер отказал:")} ${bad}.`:"."}`);
    ids.forEach((id,i)=>{if(res[i])edgeArchSel.delete(id)});gear();
  });
}
function edgeArchHtml(a){
  const sv=archServer(a);if(!sv)return card("Встроенные хранилища",`<p class="sub">${i18n("У сетевого хранилища нет своего сервера. Встроенные хранилища видны у хранилищ серверов.")}</p>`);
  edgeLoadAll();edgeFresh();
  const b=edgeLoad,list=edgeOfServer(sv.id);
  if(!b?.done&&!list.length)return card("Встроенные хранилища",`<p class="sub">${i18n("Загрузка…")}</p>`);
  const here=list.filter(st=>edgeRep(st).arch===a.id&&edgeRep(st).type==="all").length;
  const intro=`<p class="sub">${i18n("Камеры и регистраторы сервера")} «${escHtml(locName(sv))}» ${i18n("с картой памяти или диском. Постоянная репликация забирает сюда все записи с")} ${here} ${i18n("устройств из")} ${list.length}.</p>`;
  if(!list.length)return card("Встроенные хранилища",intro+`<p class="sub">${i18n("У устройств этого сервера нет встроенных хранилищ.")}</p>`);
  const ids=list.map(st=>st.id),allOn=ids.length&&ids.every(id=>edgeArchSel.has(id));
  const row=st=>{
    const o=edgeOwner(st),p=edgeRep(st),s=edgeStat(st),t=archById(p.arch),nvr=handOf(o,"ipsrv");
    const dest=p.type!=="all"?"—":t?.id===a.id?i18n("сюда"):escHtml(t?locName(t):"—");
    const name=`${ic(nvr?"ipsrv":"camera")}<span class="er-nm"><b>${escHtml(locName(o||st))}</b><small>${nvr?`${i18n("диск")} · ${ipsrvCameras(o).length} ${i18n("камер")}`:i18n("карта")} · ${st.size?`${escHtml(st.size)} · ${edgeDaysText(edgeDays(st))}`:i18n("объём неизвестен")}</small></span>`;
    const first=`<td class="er-x"><input type="checkbox" ${edgeArchSel.has(st.id)?"checked":""} aria-label="${escHtml(locName(o||st))}" ${onEv("change",["edgeArchPickToggle",st.id])}></td>`;
    const nameCell=`<td><button type="button" class="er-dev er-go" ${onEv("click",["edgeOpen",`${st.id}`])}>${name}</button></td>`;
    return`<tr class="er-row ${edgeArchSel.has(st.id)?"sel":""}">${first}${nameCell}<td>${escHtml(edgeRepLabel(st))}</td><td class="er-ell">${dest}</td><td>${edgeStatChip(s)}</td></tr>`;
  };
  // Строка группового действия есть всегда: отметка строк меняет её текст, но не высоту — список не съезжает
  const nSel=ids.filter(id=>edgeArchSel.has(id)).length;
  const bulk=`<div class="er-bulk ${nSel?"on":""}" data-edge-bulk><b class="er-bulk-n">${nSel?`${i18n("Отмечено")} ${nSel}`:i18n("Ничего не отмечено")}</b><select aria-label="${i18n("Задать постоянную репликацию")}" ${nSel?"":"disabled"} ${onEv("change",["edgeArchBulk",a.id,onEv.value])}><option value="">${i18n("Постоянная репликация…")}</option>${EDGE_TYPES.map(t=>`<option value="${t.id}">${i18n(t.name)}</option>`).join("")}</select><span class="sub er-ell">${nSel?i18n("Сервер положит забранные записи в это хранилище."):i18n("Отметить устройства, чтобы задать постоянную репликацию сразу нескольким.")}</span></div>`;
  const tbl=`<table class="er-tbl"><colgroup><col style="width:44px"><col><col style="width:170px"><col style="width:180px"><col style="width:130px"></colgroup>
    <thead><tr><th class="er-x"><input type="checkbox" ${allOn?"checked":""} aria-label="${i18n("Отметить все")}" ${onEv("change",["edgeArchPickAll",ids,onEv.checked])}></th><th>${i18n("Устройство")}</th><th>${i18n("Репликация")}</th><th>${i18n("Куда")}</th><th>${i18n("Сейчас")}</th></tr></thead>
    <tbody>${list.map(row).join("")}</tbody></table>`;
  const hint=i18n("Чтобы открыть встроенное хранилище устройства и настроить репликацию, нажать на устройство.");
  const rl=edgeRulesOn()?`<div class="nt er-rules-nt" style="margin-top:10px">${i18n("«Заполнять пропуски», «По расписанию» и «Только события» сервер выполняет по правилам автоматизации. Чтобы настроить эти типы, открыть раздел «Автоматизация».")} ${can("createRule")?`<button type="button" class="lk lk-act" ${onEv("click",["edgeRulesGo"])}>${i18n("Создать правило репликации")}</button>`:""}</div>`:"";
  return card("Встроенные хранилища",intro+bulk+tbl+`<p class="sub" style="margin-top:10px">${hint}</p>`+rl);
}
// ── Общий вид встроенных хранилищ ──
// Срез «Хранилища» → домен или сервер → вкладка «Встроенные хранилища»: камеры, у которых есть встроенное хранилище
// (своя карта или диск регистратора), их репликация и состояние сейчас; проблемы наверху. Строка — камера: регистратор
// сам ничего не снимает, у него строка на каждую камеру. Настройка — на экране хранилища.
// Состояние — status.observed.replicationStatus хранилища: у регистратора на каждую камеру своё (cameras).
const eoSel={key:"",f:{},more:new Set()};
// Строки: {st — встроенное хранилище, cam — камера, nvr — регистратор, если записи камеры на его диске}
function eoList(n){
  const out=[];
  walkAll(x=>{
    if(!handOf(x,"storage"))return;const o=edgeOwner(x);if(!o)return;
    const cams=handOf(o,"ipsrv")?ipsrvCameras(o):handCam(o)?[o]:[];
    cams.forEach(c=>{const s=cameraTreeServer(c.id);if(handOf(n,"server")?s?.id===n.id:domainOf(s?.id)?.id===n.id)out.push({st:x,cam:c,nvr:handOf(o,"ipsrv")?o:null})});
  });
  return out;
}
// Состояния. Название — на чипе, пояснение — в подсказке, в строке и в легенде над таблицей
const EO_STATE={
  lost:{t:"записи потеряны",r:0,cls:"lost",d:"Камера или регистратор записали новые записи поверх старых раньше, чем сервер их забрал. Этих минут нет ни на устройстве, ни в архиве."},
  wait:{t:"нет связи",r:1,cls:"wait",d:"Сервер не может связаться с камерой или регистратором. Записи остаются на карте или диске. Сервер заберёт их, когда связь вернётся, если устройство не запишет поверх."},
  run:{t:"забирает",r:2,cls:"run",d:"Сервер сейчас забирает записи с камеры."},
  plan:{t:"ждёт запуска",r:3,cls:"plan",d:"Сервер ещё не забрал записи. Он заберёт их, когда сработает правило автоматизации или пользователь нажмёт «Забрать период»."},
  ok:{t:"всё забрано",r:4,cls:"ok",d:"Сервер забрал всё, что должен был забрать. Пропусков в архиве нет."},
  out:{t:"не входит",r:5,cls:"off",d:"У регистратора включена постоянная репликация, но пользователь исключил из неё эту камеру."},
  off:{t:"не забирает",r:6,cls:"off",d:"Репликация выключена, правил нет. Записи остаются на карте или диске, сервер их не забирает."}};
// Пропуски камеры неизвестны: сервер забирает записи, но истории пропусков не ведёт
function eoGapsUnknown(x){const s=edgeStat(x.st,x.nvr?x.cam.id:undefined);return!!s&&!s.gapsKnown}
// Пояснение состояния: «Пропусков в архиве нет» — только когда история пропусков есть у всех этих камер
function eoAbout(k,list){return k==="ok"&&list.some(eoGapsUnknown)?"Сервер забрал всё, что должен был забрать.":EO_STATE[k].d}
function eoState(x){
  const p=edgeRep(x.st);if(x.nvr&&p.type==="all"&&p.excl.has(x.cam.id)&&!edgeRulesFor(x.st,x.cam.id).length)return"out";
  const s=edgeStat(x.st,x.nvr?x.cam.id:undefined);if(!s)return"off";
  if(s.gaps.some(g=>g.result==="lost"))return"lost";
  return{waiting:"wait",running:"run",planned:"plan",ok:"ok"}[s.state]||"off";
}
function eoRules(x){return edgeRulesFor(x.st,x.nvr?x.cam.id:undefined)}
function eoRepWord(x){const p=edgeRep(x.st);return p.type==="all"&&!(x.nvr&&p.excl.has(x.cam.id))?"Забирать всё":eoRules(x).length?"По правилам":"Выключена"}
function eoSrv(x){const s=cameraTreeServer(x.cam.id);return s?ruleSrvShort(s):i18n("без сервера")}
const EO_DIMS=[["state","состояние",x=>EO_STATE[eoState(x)].t,i18n],["rep","репликация",x=>eoRepWord(x),i18n],["srv","серверы",x=>eoSrv(x)]];
function eoFilt(n){if(eoSel.key!==n.id){eoSel.key=n.id;eoSel.f={};eoSel.more=new Set()}return eoSel.f}
function eoFacet(d,v){const f=eoSel.f;if(f[d]===v)delete f[d];else f[d]=v;gear()}
function eoFacetClear(){eoSel.f={};gear()}
function eoRetry(){edgeLoad=null;gear()}
function eoFacetMore(d){eoSel.more.add(d);gear()}
// Подробности строки: что случилось и что будет дальше. Текст переносится: обрезать его нельзя
function eoDetail(x,k){
  const s=edgeStat(x.st,x.nvr?x.cam.id:undefined);
  if(k==="lost"){const g=s.gaps.find(y=>y.result==="lost");return`<span class="eo-bad">${i18n("Сервер не забрал записи")} ${escHtml(g.range)} (${escHtml(g.dur)}).</span> <span class="eo-sub">${x.nvr?i18n("Регистратор записал поверх них раньше."):i18n("Камера записала поверх них раньше.")}</span>`}
  if(k==="wait")return`<span class="eo-bad">${x.nvr?i18n("Регистратор недоступен."):i18n("Камера недоступна.")}</span> <span class="eo-sub">${i18n("Сервер заберёт записи, когда связь вернётся.")}</span>`;
  if(k==="out")return`<span class="eo-sub">${i18n("Пользователь исключил камеру из постоянной репликации регистратора.")}</span>`;
  if(!s)return`<span class="eo-sub">${i18n("Сервер не забирает записи.")}</span>`;
  return`${i18n("Сервер забрал записи:")} ${escHtml(s.last)}. <span class="eo-sub">${i18n("Следующий раз:")} ${escHtml(s.next)}.</span>`;
}
function eoHtml(n){
  edgeLoadAll();edgeFresh();
  const title="Встроенные хранилища";
  const all=eoList(n),where=handOf(n,"server")?`${i18n("сервера")} «${escHtml(ruleSrvShort(n))}»`:`${i18n("домена")} «${escHtml(locName(n))}»`;
  if(edgeLoad?.failed)return card(title,`<p class="sub">${i18n("Консоль не смогла загрузить встроенные хранилища.")}</p><button type="button" class="btn s" ${onEv("click",["eoRetry"])}>${i18n("Загрузить снова")}</button>`);
  if(!edgeLoad?.done&&!all.length)return card(title,`<p class="sub">${i18n("Загрузка…")}</p>`);
  if(!all.length)return card(title,`<p class="sub">${i18n("У камер")} ${where} ${i18n("нет встроенных хранилищ.")}</p>`);
  const f=eoFilt(n),q=(listQ["eo:"+n.id]||"").trim().toLowerCase(),on=Object.values(f).some(Boolean);
  const inQ=all.filter(x=>!q||[locName(x.cam),x.nvr?locName(x.nvr):"",eoSrv(x)].join(" ").toLowerCase().includes(q));
  const shown=inQ.filter(x=>facetHit(EO_DIMS,x,f)).sort((a,b)=>EO_STATE[eoState(a)].r-EO_STATE[eoState(b)].r||locName(a.cam).localeCompare(locName(b.cam),"ru",{numeric:true}));
  const bad=all.filter(x=>EO_STATE[eoState(x)].r<2).length;
  const facets=facetRowsHtml(EO_DIMS,inQ,f,"eoFacet",eoSel.more,"eoFacetMore");
  const said=EO_DIMS.filter(([d])=>f[d]).map(([d,,,lab])=>lab?lab(f[d]):f[d]).join(" · ");
  const scope=`<div class="bk-sum bk-scope"><div class="bk-scope-h"><span class="bk-scope-l">${i18n("Показать")}</span><button type="button" data-fk="all" class="stchip ${on?"":"on"}" ${onEv("click",["eoFacetClear"])}><span class="stchip-lab">${i18n("все")}</span><span class="stchip-cnt">${inQ.length}</span></button>${facets?`<span class="sub bk-scope-or" data-fk="or">${i18n("или уточните")}:</span>`:""}</div>${facets}<div class="bk-scope-sum ${on||q?"on":""}" data-fk="sum">${i18n("Показано")} <b>${shown.length} ${i18n("из")} ${all.length}</b>${said?`: ${escHtml(said)}`:""}</div></div>`;
  const intro=`<p class="sub eo-nt">${i18n("Камеры")} ${where}, ${i18n("у которых есть встроенное хранилище: своя карта памяти или диск регистратора. Таблица показывает репликацию и состояние сейчас.")} ${bad?`<b class="eo-bad">${i18n("Камер с проблемами:")} ${bad}.</b> ${i18n("Они стоят наверху.")}`:all.some(eoGapsUnknown)?"":i18n("Проблем нет.")}</p>`;
  // Легенда: что значит каждое состояние. Только те, что есть в списке
  const used=Object.keys(EO_STATE).filter(k=>all.some(x=>eoState(x)===k));
  const legend=`<details class="eo-legend"><summary>${i18n("Что значат состояния")}</summary><dl>${used.map(k=>`<div><dt><span class="er-st ${EO_STATE[k].cls}">${i18n(EO_STATE[k].t)}</span></dt><dd>${i18n(eoAbout(k,all.filter(x=>eoState(x)===k)))}</dd></div>`).join("")}</dl></details>`;
  const row=x=>{
    const k=eoState(x),p=edgeRep(x.st),rl=eoRules(x),a=archById(p.arch),w=eoRepWord(x);
    const name=`${ic("camera")}<span class="er-nm"><b>${escHtml(locName(x.cam))}</b><small>${escHtml(eoSrv(x))} · ${x.nvr?`${i18n("диск регистратора")} «${escHtml(locName(x.nvr))}»`:`${i18n("карта")}${x.st.size?` ${escHtml(x.st.size)}`:""}`}</small></span>`;
    const repl=w==="Забирать всё"?`${i18n("Забирать всё")}<span class="eo-sub eo-rl">${i18n("в хранилище")} «${escHtml(a?locName(a):"—")}»</span>`
      :rl.length?`${i18n("По правилам:")} ${rl.length}<span class="eo-sub eo-rl">${rl.map(r=>`<button type="button" class="lk" ${onEv("click",["ruleGoRule",r.id])}>${escHtml(r.name)}</button>`).join("")}</span>`
      :`<span class="sub">${i18n("Выключена")}</span>`;
    const chip=`<span class="er-st ${EO_STATE[k].cls}" data-tip="${escHtml(i18n(eoAbout(k,[x])))}">${i18n(EO_STATE[k].t)}</span>`;
    return`<tr class="eo-row ${k==="lost"||k==="wait"?"bad":""}"><td><button type="button" class="er-dev er-go" data-tip="${i18n("Открыть встроенное хранилище и настроить репликацию")}" ${onEv("click",["edgeOpen",`${x.st.id}`])}>${name}</button></td><td class="eo-wr">${repl}</td><td>${chip}</td><td class="eo-wr">${eoDetail(x,k)}</td></tr>`;
  };
  const tbl=shown.length?`<div class="eo-wrap"><table class="er-tbl eo-tbl"><colgroup><col style="width:28%"><col style="width:24%"><col style="width:150px"><col></colgroup>
    <thead><tr><th>${i18n("Камера")}</th><th>${i18n("Репликация")}</th><th>${i18n("Сейчас")}</th><th>${i18n("Подробности")}</th></tr></thead>
    <tbody>${shown.map(row).join("")}</tbody></table></div>`:`<p class="sub">${i18n("Ничего не найдено")}</p>`;
  const foot=`<p class="sub" style="margin-top:10px">${i18n("Чтобы изменить репликацию, нажать на камеру: откроется её встроенное хранилище. У камер регистратора хранилище одно — диск регистратора.")}</p>`;
  return card(title,intro+listSearchHtml("eo:"+n.id,"Камера, регистратор или сервер…")+scope+legend+tbl+foot);
}
function ipsrvCameras(n){return(n?.devices||[]).filter(d=>handCam(d))}
const CLOUD_REGIONS={s3:["eu-central-1","eu-west-1","us-east-1","us-west-1","ap-southeast-1"],wasabi:["eu-central-1","eu-west-1","us-east-1","us-west-1"],
  huawei:["ru-moscow-1","ap-southeast-1","cn-north-4"],lyve:["us-east-1","us-west-1","eu-west-1"]};
// Поля тома по типу хранилища. set — начало вызова, которому уйдут ключ и значение.
// Локальное объектное — папка на диске; блочное — раздел целиком или файл
// в папке. Размер — числом в гигабайтах.
function volFieldsHtml(a,v,set){
  // Правило 2 версии профиля: метка поля тома по ключу (размер — sizeBytes, пользователь — login, пароль — password)
  const vf=key=>pfa("volume",{gb:"sizeBytes",user:"login",pass:"password"}[key]||key);
  const k=archAddr(a),inp=(label,key,type,hint,ph)=>`<div${vf(key)}><label>${i18n(label)}</label><input type="${type||"text"}" ${key==="user"||key==="pass"?`data-nas="${key}"`:""} value="${escHtml(v[key]??"")}" ${ph?`placeholder="${escHtml(ph)}"`:""} ${onEv("input",[...set,key,onEv.value,true])}>${hint?`<div class="bk-hint">${i18n(hint)}</div>`:""}</div>`;
  const sel=(label,key,opts,hint)=>`<div${vf(key)}><label>${i18n(label)}</label><select ${onEv("change",[...set,key,onEv.value])}>${opts.map(([val,l,dis])=>`<option value="${escHtml(val)}" ${String(v[key])===String(val)?"selected":""} ${dis?"disabled":""}>${escHtml(l)}</option>`).join("")}</select>${hint?`<div class="bk-hint">${hint}</div>`:""}</div>`;
  // Размер: число, единица ГБ / ТБ, под полем — свободное место диска и «Всё свободное» (пробел F92)
  const gb=(label,hint)=>{
    const u=volUnit(v),sid=a.server||(typeof an!=="undefined"&&an?.server)||"",onDisk=k==="disk"&&v.disk;
    const free=onDisk?diskFreeTb(sid,v.disk,v):null,d=onDisk?serverDisks(sid).find(x=>x.disk===v.disk):null;
    const m=volSizeMsg(sizeTb(v.size),free,v.disk,hint);
    const all=free!=null&&free>=1/1024?(u==="ТБ"?Math.floor(free*10)/10:Math.floor(free*1024)):0;
    return`<div${vf("gb")} data-vsz data-free="${free??""}" data-disk="${escHtml(v.disk||"")}" data-hint="${escHtml(hint||"")}"><label>${i18n(label)}</label>
      <div class="gb-in"><input type="number" min="${u==="ТБ"?0.1:1}" step="${u==="ТБ"?0.1:1}" value="${volNum(v)}" ${onEv("input",[...set,"num",onEv.value,true],["volSizeLive",onEv.el])}>
      <select class="vsz-unit" aria-label="${i18n("Единица размера")}" ${onEv("change",[...set,"unit",onEv.value])}>${["ГБ","ТБ"].map(x=>`<option value="${x}" ${x===u?"selected":""}>${i18n(x)}</option>`).join("")}</select></div>
      ${free!=null?`<div class="vsz-free"><span>${i18n("Свободно")} <b>${fmtTb(free)}</b> ${i18n("из")} ${escHtml(d?.size||"")} ${i18n("на диске")} ${escHtml(v.disk)}</span>${all?`<button type="button" class="btn s" ${onEv("click",[...set,"num",String(all)])}>${i18n("Всё свободное")}</button>`:""}</div>`:""}
      <div class="bk-hint vsz-msg${m.cls?" vsz-"+m.cls:""}" data-vsz-msg ${m.txt?"":"hidden"}>${escHtml(m.txt)}</div></div>`;
  };
  const dir=hint=>`<div${vf("dir")}><label>${i18n("Папка на диске")}</label><div class="gb-in"><input data-sp="vol:${escHtml(v.id)}:dir" value="${escHtml(v.dir||"")}" ${onEv("input",[...set,"dir",onEv.value,true])}>${spBtn({mode:"folder",sid:String(a.server||""),allowNew:true,val:v.dir||(v.disk?v.disk+"\\":"")})}</div>${hint?`<div class="bk-hint">${i18n(hint)}</div>`:""}</div>`;
  if(k==="disk"){
    const sid=a.server;
    if(!sid)return`<div class="nt" style="margin-top:10px">${i18n("Сначала выбрать сервер. Тома локального хранилища находятся на дисках сервера.")}</div>`;
    const disks=serverDisks(sid),obj=a.storage==="object";
    const opts=disks.map(d=>{
      const use=diskUse(sid,d.disk),mine=use.vols.some(x=>x.a.id===a.id&&x.v!==v),busy=use.part&&use.part.v!==v;
      const why=busy?i18n("раздел хранилища")+" «"+locName(use.part.a)+"»":mine?i18n("уже том этого хранилища"):"";
      const fr=why?null:diskFreeTb(sid,d.disk,v);
      return[d.disk,`${d.disk} · ${d.size}${d.sys?" · "+i18n("системный"):""}${fr!=null?" · "+i18n("свободно")+" "+fmtTb(fr):""}${why?" — "+why:""}`,!!why];
    });
    const d=disks.find(x=>x.disk===v.disk),others=diskUse(sid,v.disk).vols.filter(x=>x.v!==v).length;
    if(obj)return`<div class="g" style="margin-top:10px">${sel("Диск","disk",opts)}${dir("объектное хранилище записывает в папку. На одном диске у хранилища один том")}${gb("Размер","можно изменить без перезапуска")}</div>`;
    const partOff=d?.sys||others>0;
    return`<div class="g" style="margin-top:10px">${sel("Диск","disk",opts)}
      ${sel("Размещение","mode",[["part",i18n("Раздел целиком")+(d?.sys?" — "+i18n("не для системного диска"):others?" — "+i18n("на диске есть другие тома"):""),partOff],["file",i18n("Файл в папке")]],
        v.mode==="part"?i18n("занимает весь диск. Неотформатированный диск форматируют отдельно кнопкой «Форматировать» у тома"):i18n("на диске с файловой системой. Для FAT32 — не больше 4 ГБ"))}
      ${v.mode==="part"?pfw("volume","sizeBytes",fldRo("Объём",d?.size||v.size)):dir("сервер создаёт файл тома в этой папке")+gb("Размер файла","не меньше 1 ГБ")}</div>`;
  }
  if(k==="nas")return`<div class="g" style="margin-top:10px">${inp("Пользователь","user","text","домен\\имя или компьютер\\имя")}${inp("Пароль","pass","password")}${nasPathField({val:v.disk,on:[...set,"disk"],own:a.id,kind:"archive."+a.kind,sid:a.server,scope:set[0]==="anPut"?"an:new":set[0]==="avVol"?"av:new":"vol:"+v.id,saved:set[0]==="volSet"?volSavedDisk(v)||"":"",attr:vf("disk"),hint:"\\\\nas01\\vms или //nas01/vms"})}${gb("Размер файла","том сетевого хранилища — это всегда файл")}</div>`;
  const p=a.provider||"s3";
  if(p==="azure")return`<div class="g" style="margin-top:10px">${inp("Учётная запись хранилища","account")}${inp("Ключ доступа","secret","password")}${inp("Контейнер","bucket","text","создаётся заранее в портале Azure")}${inp("Путь в контейнере","path")}${gb("Объём")}</div>`;
  const keys=`${inp("Access key ID","keyId")}${inp("Secret access key","secret","password")}`;
  if(p==="minio")return`<div class="g" style="margin-top:10px">${inp("Хост","host")}${inp("Порт","port","number")}${sel("Протокол","proto",[["https","https"],["http","http"]])}${inp("Регион","region")}
      ${inp("Бакет","bucket","text","создаётся заранее в консоли MinIO")}${inp("Bucket endpoint","endpoint","text","если MinIO по доменному имени")}${keys}${inp("Путь в бакете","path")}${gb("Объём")}</div>`;
  // Любое хранилище с API S3: Ceph, Yandex Object Storage, VK Cloud, Selectel,
  // NetApp StorageGRID — адрес сервиса и, если надо, адресация бакета путём.
  if(p==="s3c")return`<div class="g" style="margin-top:10px">${inp("Endpoint","endpoint","text","адрес S3 API сервиса","https://storage.example.com")}${inp("Регион","region","text","если сервис его требует","us-east-1")}
      ${inp("Бакет","bucket","text","создать заранее в консоли сервиса")}${sel("Адресация бакета","style",[["path",i18n("Путём: endpoint/бакет")],["vhost",i18n("Поддоменом: бакет.endpoint")]],i18n("у большинства локальных S3 — путём"))}
      ${keys}${inp("Путь в бакете","path")}${gb("Объём")}</div>`;
  return`<div class="g" style="margin-top:10px">${sel("Регион","region",(CLOUD_REGIONS[p]||CLOUD_REGIONS.s3).map(r=>[r,r]),i18n("у ближайшего к серверу задержка меньше"))}
      ${inp("Бакет","bucket","text","создать заранее в консоли провайдера. Имя должно быть уникальным")}${keys}${inp("Путь в бакете","path")}${gb("Объём","не ограничен. Лучше делать тома одного размера")}</div>`;
}
function volApply(v,k,val){
  // gb — всегда гигабайты (так зовут volSet и тесты); num — число поля в его единице (ГБ или ТБ)
  if(k==="gb"){v.size=volSizeStr(val,"ГБ");return}
  if(k==="num"){v.size=volSizeStr(val,volUnit(v));return}
  if(k==="unit"){v._unit=val;return}
  v[k]=k==="port"?Number(val)||0:val;
  if(k==="disk"&&v.dir)v.dir=v.dir.replace(/^[A-Z]:/i,val);
}
function volSet(id,k,val,quiet){
  const v=volById(id);if(!v)return;
  volApply(v,k,val);
  const a=archById(v.archId);
  if(archAddr(a)==="disk"&&v.mode==="part"&&(k==="disk"||k==="mode"))v.size=serverDisks(a.server).find(d=>d.disk===v.disk)?.size||v.size;
  if(k==="mode"&&v.mode==="file"){v.dir=v.dir||v.disk+"\\Axxon";v.file=v.file||a.name+".afs"}
  v.name=volLabel(v);
  setD(true);
  if(!quiet){renderTree();gear()}
}
// Новый том того же типа: у локального — следующий свободный диск сервера.
function volDefaults(a){
  const k=archAddr(a);
  if(k==="disk"){
    if(!a.server)return{disk:"",mode:"dir",size:"500 ГБ"};
    const free=serverDisks(a.server).sort((x,y)=>x.sys-y.sys).find(d=>{const u=diskUse(a.server,d.disk);return!u.part&&!u.vols.some(x=>x.a===a)&&(a.vols||[]).every(v=>v.disk!==d.disk)});
    if(!free)return null;
    const nm=(a.name||"Axxon").replace(/[\\/:*?"<>|]/g,"");
    if(a.storage==="object")return{disk:free.disk,mode:"dir",dir:`${free.disk}\\AxxonArchive\\${nm}`,size:"500 ГБ"};
    const empty=!diskUse(a.server,free.disk).vols.length&&!free.sys;
    return empty?{disk:free.disk,mode:"part",size:free.size,state:"unfmt"}:{disk:free.disk,mode:"file",dir:`${free.disk}\\Axxon`,size:"500 ГБ",file:nm+".afs"};
  }
  if(k==="nas"){const n=(a.vols||[]).length+1;return{disk:"\\\\nas01\\vms"+(n>1?n:""),size:"1 ТБ",user:"",pass:""}}
  const f=(a.vols||[])[0]||{};
  return{disk:a.provider||"s3",size:f.size||"10 ТБ",region:f.region||(CLOUD_REGIONS[a.provider]||CLOUD_REGIONS.s3)[0],bucket:f.bucket||"",path:"vms"+((a.vols||[]).length?"/vol"+((a.vols||[]).length+1):""),
    keyId:f.keyId||"",secret:"",host:f.host||"",port:f.port||9000,proto:f.proto||"https",account:f.account||"",endpoint:f.endpoint||"",style:f.style||"path"};
}
// ── Папка NAS: запись пути, выбор папки, папка другого хранилища (пробел F94) ──
// Путь к папке NAS: \\сервер\папка или //сервер/папка. Пустой путь проверяет «Указать путь и пользователя»
const NAS_PATH_RE=/^(\\\\|\/\/)[^\\/]+(?:[\\/][^\\/]+)+[\\/]*$/;
function nasKey(p){return String(p||"").trim().replace(/\//g,"\\").replace(/\\+$/,"").toLowerCase()}
function nasPathBad(p){p=String(p||"").trim();return p&&!NAS_PATH_RE.test(p)?i18n("Записать путь так: \\\\сервер\\папка или //сервер/папка."):""}
// Хранилище, чей том уже лежит в этой папке NAS. Своё хранилище own не считается: у него в папке могут быть несколько файлов томов
function nasTakenBy(p,own){const k=nasKey(p);return k?arch.find(a=>a.id!==own&&archAddr(a)==="nas"&&archVols(a).some(v=>nasKey(v.disk)===k))||null:null}
function nasTakenText(a){return i18n("В этой папке уже есть том хранилища")+` «${locName(a)}». `+i18n("Два хранилища не могут писать в одну папку. Выбрать другую папку.")}
// Что мешает взять папку: запись пути, а для нового тома — и том другого хранилища в папке. check "0" — только запись пути
// Путь тома карточки, который уже применён: его папку не проверяют на «занято» — том уже там
function volSavedDisk(v){const b=cardDraft?.id===v?.id?cardDraft.snap:cardBase?.id===v?.id?cardBase.snap:null;return b?b.disk:null}
function nasPathProblem(p,own,check){const t=check===false?null:nasTakenBy(p,own);return nasPathBad(p)||(t?nasTakenText(t):"")}
// saved — применённый путь тома карточки: его папку не проверяют на «занято»
function nasPathLive(el,own,check,saved){
  const box=el.closest("[data-nas-f]")?.querySelector("[data-nas-msg]");if(!box)return;
  const m=nasPathProblem(el.value,own,check!=="0"&&!(saved&&nasKey(el.value)===nasKey(saved)));box.textContent=m;box.hidden=!m;
}
// Поле «Путь к папке» NAS: on — обработчик ввода без значения, change — после выбора папки; sid — сервер, который подключает NAS
function nasPathField(o){
  const m=nasPathProblem(o.val,o.own,o.check!==false&&!(o.saved&&nasKey(o.val)===nasKey(o.saved)));
  const spec={src:"nas",mode:"folder",kind:o.kind,sid:String(o.sid||""),own:String(o.own||""),check:o.check!==false,netGroup:true};
  return`<div data-nas-f${o.attr||""}><label>${i18n("Путь к папке")}</label><div class="gb-in"><input data-nas="disk" data-sp="${escHtml(o.scope)}:disk" value="${escHtml(o.val||"")}" placeholder="\\\\nas01\\vms" ${onEv("input",[...o.on,onEv.value,true],["nasPathLive",onEv.el,String(o.own||""),o.check===false?"0":"1",String(o.saved||"")])} ${o.change?onEv("change",o.change):""}>${spBtn(spec)}</div>${o.hint?`<div class="bk-hint">${i18n(o.hint)}</div>`:""}<div class="bk-hint bk-bad" data-nas-msg ${m?"":"hidden"}>${escHtml(m)}</div></div>`;
}
// ── Выбор файла и папки на сервере (F81) ──
// Одно боковое окно на все места, где человек вводит путь на сервере. Источник списка — команда files.list вида server
// (POST /units/{server}/actions/files.list, профиль vms.server/1 1.7); у тома NAS — listFolders (профиль vms.volume/1 1.5).
// Выбор уходит в поле тем же событием, каким человек вводит путь (input, затем change): черновик, план и проверки поля
// те же, что при вводе руками. На сервер выбор ничего не пишет: новую папку создаст сервер после «Применить».
// Кнопку «Обзор…» рисует spBtn; её нет, если вид server не объявил files.list. Сервер, чьи папки показывать, —
// spec.sid; без него окно спрашивает сервер (опции домена, правило без сервера, агент экспорта).
const SP_TYPES={
  vol:{label:"Файлы тома (*.afs)",ext:[".afs"]},
  ann:{label:"Файлы нейросети (*.ann)",ext:[".ann"]},
  cert:{label:"Сертификаты (*.pem, *.crt, *.cer)",ext:[".pem",".crt",".cer"]},
  key:{label:"Ключи (*.pem, *.key)",ext:[".pem",".key"]},
  parser:{label:"Парсеры (*.txt, *.prl)",ext:[".txt",".prl"]},
};
let SP=null;
function spAct(){return(KINDS.get("server")?.actions||[]).find(a=>a.id==="files.list"&&!a.ruleOnly)||null}
function spHas(){return can("runUnitAction")&&!!spAct()}
function spIsNet(s){return/^(\\\\|\/\/)/.test(String(s||"").trim())}
function spAbs(s){return/^([A-Za-z]:|\\\\|\/)/.test(String(s||"").trim())}
function spSepOf(s){return String(s).includes("/")&&!String(s).includes("\\")?"/":"\\"}
function spJoin(dir,name){return dir?String(dir).replace(/[\\/]+$/,"")+spSepOf(dir)+name:name}
// Папка выше: у корня диска и у «/» её нет
function spParentOf(s){
  s=String(s||"").trim().replace(/[\\/]+$/,"");
  const i=Math.max(s.lastIndexOf("\\"),s.lastIndexOf("/"));
  if(i<0||/^([A-Za-z]:)$/.test(s)||/^\\\\[^\\]+$/.test(s))return"";
  return /^[A-Za-z]:$/.test(s.slice(0,i))?s.slice(0,i)+"\\":(s.slice(0,i)||"/");
}
function spNameOk(n){return!!n&&!/[\\/:*?"<>|]/.test(n)&&!/[. ]$/.test(n)}
function spBytes(b){
  for(const[u,s]of[["ТБ",TB],["ГБ",GB],["МБ",1024**2],["КБ",1024]])if(b>=s){const v=b/s;return String(v>=100?Math.round(v):Math.round(v*10)/10).replace(".",",")+" "+i18n(u)}
  return b+" "+i18n("Б");
}
function spDate(s){
  const d=new Date(s);if(isNaN(d))return"";
  const z=x=>String(x).padStart(2,"0");
  return`${isoDay(s)} ${z(d.getHours())}:${z(d.getMinutes())}`;
}
function spTitle(mode,sid){
  const s=sid?serverById(sid):null;
  if(!s)return i18n(mode==="file"?"Выбрать файл на сервере":"Выбрать папку на сервере");
  return i18n(mode==="file"?"Выбрать файл на сервере «{имя}»":"Выбрать папку на сервере «{имя}»").replace("{имя}",locName(s));
}
// Кнопка «Обзор…» у поля пути. Поле в той же строке несёт data-sp="ключ". spec: mode folder | file, sid, type (SP_TYPES),
// allowNew (новое имя), files (в окне папки показывать файлы этого типа), src "nas" (listFolders), net (ключи data-sp
// полей пользователя и пароля), onChoose (вызов вместо записи в поле)
// Кнопка слушает pointerdown и click: pointerdown открывает окно до ухода из поля (change перерисует карточку и потеряет
// click), click — для клавиатуры. Второй вызов подряд ничего не делает
function spBtn(spec){
  if(spec.src==="nas"?!kindActionOn(spec.kind,"listFolders"):!spHas())return"";
  return`<button type="button" class="btn s" data-sp-btn${spec.key?` data-sp-k="${escHtml(spec.key)}"`:""} data-tip="${escHtml(spTitle(spec.mode,spec.sid))}" ${onEv("pointerdown",["spOpen",onEv.el,spec])} ${onEv("click",["spOpen",onEv.el,spec])}>${i18n("Обзор…")}</button>`;
}
function spServers(){return servers.filter(s=>!isUnallocated(s.id))}
function spInp(){const p=SP;if(!p)return null;return p.inp?.isConnected?p.inp:document.querySelector(`[data-sp="${CSS.escape(p.key)}"]`)}
function spNetEl(which){
  const p=SP,k=p?.spec.net?.[which];
  if(k)return document.querySelector(`[data-sp="${CSS.escape(k)}"]`);
  return p?.spec.netGroup?spInp()?.closest(".g")?.querySelector(`[data-nas="${which}"]`)||null:null;
}
function spOpen(btn,spec){
  const nas=spec.src==="nas";
  if(SP&&Date.now()-SP.at<600)return;
  if(nas?!kindActionOn(spec.kind,"listFolders"):!spHas())return;
  const inp=btn.parentElement?.querySelector("[data-sp]");
  // Значение — из поля сейчас: spec.val задан при рисовании кнопки и мог устареть. spec.val — только когда поля нет или оно пусто
  const cur=spec.cur&&typeof onFn(spec.cur[0])==="function"?onFn(spec.cur[0])(...spec.cur.slice(1)):undefined;
  const val=String(inp?(inp.value.trim()||spec.val||""):(cur??spec.val??"")).trim();
  const sid=spec.sid||"";
  const p=SP={spec,at:Date.now(),inp,opener:btn,key:inp?.dataset.sp||spec.key||"",mode:spec.mode,src:spec.src||"files",sid,ask:!sid&&!nas,
    typeId:spec.type||"",allowNew:!!spec.allowNew,path:"",items:null,cursor:null,total:null,space:null,parent:null,err:"",note:"",q:"",
    field:"",dirty:false,pick:"",netUser:"",netPass:"",tok:0,more:false,fb:false,root:""};
  p.netUser=spNetEl("user")?.value||"";p.netPass=spNetEl("pass")?.value||"";
  if(nas){
    const m=/^(\\\\|\/\/)([^\\/]+)/.exec(val);
    if(!m){toast(i18n("Сначала записать в путь сервер NAS, например \\\\nas01."));SP=null;return}
    if(!p.netUser){toast(i18n("Сначала указать пользователя NAS."));SP=null;return}
    p.root=m[1]+m[2];p.path=NAS_PATH_RE.test(val)?val.replace(/[\\/]+$/,""):p.root;p.field=p.path;
  }else{
    if(p.ask){const s=spServers().find(x=>x.online!==false)||spServers()[0];p.sid=s?.id||""}
    if(p.mode==="file"&&val){p.path=spParentOf(val);p.field=val.slice(p.path.length).replace(/^[\\/]+/,"")||"";p.pick=val}
    // Файла ещё нет: окно открывает папку spec.dir (папка моделей сервера), а не список дисков
    else if(p.mode==="file"&&spec.dir)p.path=spec.dir;
    else{p.path=val;p.field=val;p.fb=!!val}
  }
  const w=document.getElementById("spwin");
  w.innerHTML=spSkeleton();w.classList.add("open");
  spPaintHead();spPaintNet();spPaintField();
  spLoad(false);
  setTimeout(()=>w.querySelector(".sp-q")?.focus(),30);
}
function spSkeleton(){
  return`<div class="dr sp-win" role="dialog" aria-modal="true" aria-labelledby="spT">
    <div class="dh"><b id="spT"></b><button type="button" class="btn-icon" data-tip="${i18n("Закрыть")}" aria-label="${i18n("Закрыть")}" ${onEv("click",["spCancel"])}>${lu("x")}</button></div>
    <div class="db sp-db">
      <div class="sp-srv" data-sp-srv hidden></div>
      <div class="sp-bar" data-sp-bar></div>
      <input type="search" class="sp-q" placeholder="${i18n("Найти в этой папке…")}" aria-label="${i18n("Найти в этой папке…")}" ${onEv("input",["spQ",onEv.value])}>
      <div class="sp-head" aria-hidden="true"><span>${i18n("Имя")}</span><span class="sp-sz">${i18n("Размер")}</span><span>${i18n("Изменён")}</span></div>
      <div class="sp-list" data-sp-list role="listbox" tabindex="-1" ${onEv("keydown",["spKey",onEv.event])}></div>
      <div class="sub sp-sum" data-sp-sum></div>
      <div class="sub sp-space" data-sp-space></div>
      <div class="sp-net" data-sp-net hidden></div>
      <div class="sp-fld" data-sp-fld></div>
    </div>
    <div class="df"><button type="button" class="btn" ${onEv("click",["spCancel"])}>${i18n("Отмена")}</button>
      <button type="button" class="btn pri" data-sp-ok ${onEv("click",["spChoose"])}></button></div>
  </div>`;
}
function spQs(sel){return document.querySelector(`#spwin ${sel}`)}
function spPaintHead(){
  const p=SP;if(!p)return;
  const t=spQs("#spT");if(t)t.textContent=spTitle(p.mode,p.sid);
  const s=spQs("[data-sp-srv]");
  if(s){
    s.hidden=!p.ask;
    if(p.ask&&!s.firstChild)s.innerHTML=`<label>${i18n("Сервер")}</label><select ${onEv("change",["spServer",onEv.value])}>${spServers().map(x=>`<option value="${escHtml(x.id)}" ${x.id===p.sid?"selected":""}>${escHtml(locName(x))}${x.online===false?" — "+i18n("нет связи"):""}</option>`).join("")}</select>
      <div class="bk-hint">${i18n("Консоль показывает папки так, как их видит этот сервер.")}</div>`;
  }
}
// Строка пути: «Вверх», путь, «Обновить»
function spPaintBar(){
  const p=SP;if(!p)return;
  const nas=p.src==="nas",atTop=nas?nasKey(p.path)===nasKey(p.root):!p.path,
    why=nas?i18n("Это верхний уровень NAS"):i18n("Это верхний уровень сервера.");
  const el=spQs("[data-sp-bar]");if(!el)return;
  el.innerHTML=`<button type="button" class="btn s" ${atTop?`disabled data-tip="${escHtml(why)}"`:""} ${onEv("click",["spUp"])}>${lu("arrow-up")}${i18n("Вверх")}</button>
    <b class="sp-path" data-tip="${escHtml(p.path||"")}"><bdi>${escHtml(p.path||"")}</bdi></b>
    <button type="button" class="btn-icon" data-tip="${i18n("Обновить")}" aria-label="${i18n("Обновить")}" ${onEv("click",["spRefresh"])}>${lu("refresh-cw")}</button>`;
}
function spPaintNet(){
  const p=SP;if(!p)return;
  const el=spQs("[data-sp-net]");if(!el)return;
  const on=spIsNet(p.path)||p.src==="nas";
  el.hidden=!on;
  if(!on||el.firstChild)return;
  el.innerHTML=`<b class="sp-net-h">${i18n("Вход в сетевую папку")}</b>
    <div><label>${i18n("Пользователь")}</label><input class="sp-nu" value="${escHtml(p.netUser)}" data-tip="${i18n("домен\\имя или компьютер\\имя")}" autocomplete="off" ${onEv("input",["spNetIn","netUser",onEv.value])}></div>
    <div><label>${i18n("Пароль")}</label><input class="sp-np" type="password" value="${escHtml(p.netPass)}" autocomplete="new-password" ${onEv("input",["spNetIn","netPass",onEv.value])}></div>
    <button type="button" class="btn s" ${onEv("click",["spRefresh"])}>${i18n("Подключиться")}</button>`;
}
function spNetIn(k,v){if(SP)SP[k]=v}
// ── Загрузка папки. Ответ старого пути, старого поиска и другого сервера отбрасывает номер запроса ──
function spParams(p,cursor){
  const prm={path:p.path};
  const t=p.typeId?SP_TYPES[p.typeId]:null;
  if(p.mode==="folder"){
    if(p.spec.files){prm.extensions=SP_TYPES[p.spec.files].ext}else prm.type="folder";
  }else if(t&&p.filter!==false)prm.extensions=t.ext;
  if(spIsNet(p.path)&&p.netUser){prm.login=p.netUser;if(p.netPass)prm.password=p.netPass}
  if(p.q.trim())prm.q=p.q.trim();
  if(cursor)prm.cursor=cursor;
  return prm;
}
function spLoad(more,keepNote){
  const p=SP;if(!p)return;
  const tok=++p.tok;
  if(!more){p.items=null;p.cursor=null;p.total=null;p.space=null;p.err="";p.moreErr=""}
  if(!more&&!keepNote)p.note="";
  p.busy=true;p.more=!!more;
  spPaintAll();
  const path=p.path;
  const call=p.src==="nas"
    ?kindAction(p.spec.kind,"listFolders",Object.assign({disk:path,login:p.netUser},p.netPass?{password:p.netPass}:{},p.sid?{serverId:p.sid}:{}))
      .then(r=>({path,parentPath:path===p.root?null:spParentOf(path),items:(r?.items||[]).map(x=>({name:x.name,path:x.path,type:"folder",archiveId:x.archiveId}))}))
    :unitAction(p.sid,"files.list",spParams(p,more?p.cursor:null));
  call.then(r=>{
    if(SP!==p||p.tok!==tok)return;
    p.busy=false;p.more=false;
    const fresh=r?.items||[];
    p.path=r?.path??path;p.parent=r?.parentPath??null;
    p.items=more?(p.items||[]).concat(fresh):fresh;
    p.cursor=r?.nextCursor||null;
    if(!more){p.total=r?.total??null;p.space=r?.space||null}
    if(!more&&!p.dirty&&p.mode==="folder")p.field=p.path;
    p.fb=false;spPaintAll();
  }).catch(e=>{
    if(SP!==p||p.tok!==tok)return;
    p.busy=false;p.more=false;
    const code=e?.problem?.code||e?.code;
    if(code==="INVALID_CURSOR"){p.note=i18n("Содержимое папки изменилось. Консоль прочитала папку снова.");spLoad(false,true);return}
    // Путь из поля мог указывать на папку, которой ещё нет: показать ближайшую папку выше
    if(p.fb&&p.path&&(e?.problem?.params?.reason==="notFound")&&p.src!=="nas"){p.fb=false;p.field=p.path;p.dirty=true;p.path=spParentOf(p.path);spLoad(false);return}
    // Сбой следующей страницы: прочитанные строки остаются, ошибка — под ними, курсор сброшен
    if(more){p.moreErr=spErrText(e,p);p.cursor=null;spPaintAll();return}
    p.items=[];p.err=spErrText(e,p);
    spPaintAll();
  });
}
function spErrText(e,p){
  const code=e?.problem?.code||e?.code,pr=e?.problem?.params||e?.params||{},rs=pr.reason,at=p.path;
  const sub=k=>i18n(k).replace("{путь}",at);
  if(code==="VALIDATION_FAILED")return{
    format:i18n("Записать путь так: D:\\папка, /папка или \\\\сервер\\папка."),
    notFound:sub("Сервер не нашёл папку {путь}. Проверить путь."),
    notFolder:sub("{путь} — это файл, а не папка."),
    denied:sub("У службы сервера нет права читать папку {путь}. Дать ей право на чтение."),
  }[rs]||problemText(e);
  if(code==="CONNECTION_FAILED")return rs==="auth"?i18n("Сервер не подключился к сетевой папке. Проверить пользователя и пароль.")
    :i18n("Сервер не подключился к сетевой папке. Проверить путь и сеть между сервером и папкой.");
  if(code==="SERVER_OFFLINE"||code==="DEVICE_OFFLINE"){
    const sv=p.sid?serverById(p.sid):null;
    return sv?i18n("Сервер «{имя}» без связи. Консоль не может показать его папки.").replace("{имя}",locName(sv)):i18n("Сервер без связи. Консоль не может показать его папки.");
  }
  return problemText(e);
}
// Список без пустой записи: папки, потом файлы — порядок задаёт сервер; у NAS поиск по имени — в консоли
function spShown(){
  const p=SP;if(!p||!p.items)return[];
  if(p.src!=="nas"||!p.q.trim())return p.items;
  const q=p.q.trim().toLowerCase();return p.items.filter(f=>f.name.toLowerCase().includes(q));
}
function spRowHtml(it,i){
  const p=SP,drive=it.type==="drive",fold=it.type==="folder"||drive;
  const q=p.q.trim().toLowerCase(),at=q?it.name.toLowerCase().indexOf(q):-1;
  const nm=at>=0?escHtml(it.name.slice(0,at))+`<mark>${escHtml(it.name.slice(at,at+q.length))}</mark>`+escHtml(it.name.slice(at+q.length)):escHtml(it.name);
  const dim=!fold&&p.mode==="folder";
  let tag="";
  if(it.archiveId){const a=archById(it.archiveId);tag=`<span class="tag" data-tip="${escHtml(i18n("В папке есть том этого хранилища"))}">${a?escHtml(locName(a)):i18n("том другого хранилища")}</span>`}
  const d=drive?serverDisks(p.sid).find(x=>it.name.toUpperCase().startsWith(String(x.disk).toUpperCase())):null;
  if(d?.sys)tag=`<span class="tag">${i18n("системный")}</span>`;
  const info=drive?`<span class="sp-free">${it.freeBytes!=null?i18n("свободно {x} из {y}").replace("{x}",spBytes(it.freeBytes)).replace("{y}",it.sizeBytes!=null?spBytes(it.sizeBytes):d?.size||""):""}</span>`
    :`<span class="sp-sz">${fold||it.sizeBytes==null?"":spBytes(it.sizeBytes)}</span><span class="sp-dt">${it.modifiedAt?spDate(it.modifiedAt):""}</span>`;
  const on=nasKey(it.path)===nasKey(p.pick);
  return`<button type="button" class="sp-row${on?" on":""}${drive?" sp-drv":""}" role="option" aria-selected="${on}" data-sp-i="${i}" ${dim?"disabled":""} ${onEv("click",["spRow",i,onEv.event])} ${onEv("dblclick",["spOpenRow",i])}>
    <span class="sp-nm">${lu(drive?"hard-drive":fold?"folder":"file")}<span data-tip="${escHtml(it.path)}">${nm}</span>${tag}</span>${info}</button>`;
}
function spPaintList(){
  const p=SP,el=spQs("[data-sp-list]");if(!el)return;
  const rows=spShown();
  const none=p.mode==="file"&&p.typeId&&p.filter!==false?"В этой папке нет папок и файлов этого типа.":"В этой папке нет папок и файлов.";
  let body;
  if(p.items==null)body=`<div class="sub sp-msg" data-sp-busy>${i18n("Сервер читает папку…")}</div>`;
  else if(p.err)body=`<div class="bk-hint bk-bad sp-msg" role="alert" data-sp-err>${escHtml(p.err)}</div>`;
  else if(!rows.length)body=`<div class="sub sp-msg">${i18n(p.q.trim()?"Нет папок и файлов с таким именем.":none)}</div>`;
  else body=(!p.path&&p.src!=="nas"?`<div class="sp-grp">${i18n("Диски сервера")}</div>`:"")+rows.map((it,i)=>spRowHtml(it,i)).join("")+(p.more?`<div class="sub sp-msg">${i18n("Сервер читает папку…")}</div>`:"")+(p.moreErr?`<div class="bk-hint bk-bad sp-msg" role="alert" data-sp-err>${escHtml(p.moreErr)}</div>`:"");
  const top=el.scrollTop;el.innerHTML=body;el.scrollTop=p.more?top:0;
  el.toggleAttribute("aria-busy",p.items==null);
  if(!el.dataset.sc){el.dataset.sc="1";el.addEventListener("scroll",spScroll,{passive:true})}
}
// Конец списка — следующая страница по курсору
function spScroll(){
  const p=SP,el=spQs("[data-sp-list]");
  if(!p||!el||!p.cursor||p.busy)return;
  if(el.scrollTop+el.clientHeight>=el.scrollHeight-24)spLoad(true);
}
function spPaintSum(){
  const p=SP,s=spQs("[data-sp-sum]"),f=spQs("[data-sp-space]");if(!s||!f)return;
  if(p.items==null||p.err){s.textContent="";f.textContent="";return}
  const n=spShown().length,m=p.total??(p.cursor?null:n);
  s.textContent=(p.note?p.note+" ":"")+(m!=null?i18n("Показано {n} из {m}").replace("{n}",n).replace("{m}",m):i18n("Показано {n}. Прокрутить список вниз, чтобы показать ещё.").replace("{n}",n));
  const sp=p.space;
  if(!sp||sp.freeBytes==null||sp.capacityBytes==null){f.textContent="";return}
  const x=spBytes(sp.freeBytes),y=spBytes(sp.capacityBytes),dr=/^([A-Za-z]:)/.exec(p.path)?.[1];
  f.textContent=spIsNet(p.path)?i18n("Свободно {x} из {y} в сетевой папке.").replace("{x}",x).replace("{y}",y)
    :dr?i18n("Свободно {x} из {y} на диске {диск}.").replace("{x}",x).replace("{y}",y).replace("{диск}",dr)
    :i18n("Свободно {x} из {y}.").replace("{x}",x).replace("{y}",y);
}
// Поле «Папка» или «Имя файла», тип файла
function spPaintField(){
  const p=SP,el=spQs("[data-sp-fld]");if(!el)return;
  const ty=p.mode==="file"&&p.typeId?`<div class="sp-ty"><label>${i18n("Тип файла")}</label><select ${onEv("change",["spType",onEv.value])}>
    <option value="${p.typeId}" ${p.filter!==false?"selected":""}>${i18n(SP_TYPES[p.typeId].label)}</option><option value="" ${p.filter===false?"selected":""}>${i18n("Все файлы")}</option></select></div>`:"";
  el.innerHTML=`<div class="sp-name"><label>${i18n(p.mode==="file"?"Имя файла":"Папка")}</label><input class="sp-nin" value="${escHtml(p.field)}" data-tip="${escHtml(p.field)}" autocomplete="off" ${onEv("input",["spField",onEv.value])} ${onEv("keydown",["spFieldKey",onEv.event])}></div>${ty}
    <div class="bk-hint sp-hint" data-sp-hint></div>`;
}
function spValid(p,path){
  if(p.src==="nas"){
    if(nasKey(path)===nasKey(p.root))return i18n("Сначала открыть общую папку NAS");
    return nasPathProblem(path,p.spec.own,p.spec.check!==false);
  }
  return"";
}
// Что человек выбрал: путь, новое ли имя и что мешает
function spTarget(){
  const p=SP,t=p.field.trim(),folder=p.mode==="folder";
  const none=i18n(folder?(p.path||p.src==="nas"?"Сначала выбрать папку.":"Сначала открыть диск или папку."):"Сначала выбрать файл.");
  if(!t)return{why:none};
  if(p.items==null||p.err)return{why:p.err||i18n("Сервер читает папку…")};
  const full=spAbs(t)?t:(p.path?spJoin(p.path,t):"");
  if(!full)return{why:none};
  const hit=p.items.find(i=>nasKey(i.path)===nasKey(full));
  const nm=t.slice(Math.max(t.lastIndexOf("\\"),t.lastIndexOf("/"))+1);
  if(folder){
    if(hit&&hit.type==="file")return{why:i18n("{путь} — это файл, а не папка.").replace("{путь}",full)};
    if(hit||(p.path&&nasKey(full)===nasKey(p.path))){const w=spValid(p,full);return w?{why:w}:{path:full,ok:true}}
    const par=spAbs(t)?spParentOf(full):p.path;
    if(p.allowNew&&nasKey(par)===nasKey(p.path)&&p.path&&spNameOk(nm)&&!p.q.trim()){const w=spValid(p,full);return w?{why:w}:{path:full,ok:true,fresh:nm}}
    return{why:i18n("Папки «{имя}» нет. Выбрать папку из списка.").replace("{имя}",nm)};
  }
  if(hit&&hit.type==="file")return{path:full,ok:true};
  if(!hit&&p.allowNew&&spNameOk(nm)&&p.path&&!p.q.trim())return{path:full,ok:true,fresh:nm};
  return{why:i18n("Файла «{имя}» нет в этой папке. Выбрать файл из списка.").replace("{имя}",nm)};
}
function spPaintFoot(){
  const p=SP;if(!p)return;
  const t=spTarget(),ok=spQs("[data-sp-ok]"),h=spQs("[data-sp-hint]");if(!ok)return;
  ok.textContent=i18n(p.mode==="file"?"Выбрать файл":"Выбрать папку");
  ok.disabled=!t.ok;
  if(t.ok)ok.removeAttribute("data-tip");else ok.setAttribute("data-tip",t.why||"");
  if(h){
    h.hidden=false;h.classList.toggle("bk-bad",!t.ok&&!!p.field.trim()&&p.items!=null&&!p.err);
    h.textContent=t.fresh?i18n(p.mode==="file"?"Сервер создаст файл «{имя}», когда вы нажмёте «Применить».":"Сервер создаст папку «{имя}», когда вы нажмёте «Применить».").replace("{имя}",t.fresh)
      :(!t.ok&&p.field.trim()&&p.items!=null&&!p.err?t.why:"");
  }
}
function spPaintAll(){spPaintBar();spPaintNet();spPaintList();spPaintSum();spPaintFoot();const i=spQs(".sp-nin");if(i&&i!==document.activeElement){i.value=SP.field;i.setAttribute("data-tip",SP.field)}}
// ── Действия ──
// Щелчок перерисовывает список, и dblclick уже не находит строку: второй щелчок подряд открывает папку сам
function spRow(i,ev){
  if(ev?.detail>1){spOpenRow(i);return}
  const p=SP,it=spShown()[i];if(!it||(it.type==="file"&&p.mode==="folder"))return;
  p.pick=it.path;
  p.field=it.type==="file"?it.name:it.path;p.dirty=false;
  spPaintList();spPaintFoot();
  const f=spQs(".sp-nin");if(f){f.value=p.field;f.setAttribute("data-tip",p.field)}
}
function spOpenRow(i){
  const p=SP,it=spShown()[i];if(!it)return;
  if(it.type==="file"){if(p.mode==="file"){spRow(i);spChoose()}return}
  spInto(it.path);
}
function spInto(path){
  const p=SP;if(!p)return;
  p.path=path;p.pick="";p.q="";p.dirty=false;p.field=p.mode==="file"?"":path;p.note="";
  const q=spQs(".sp-q");if(q)q.value="";
  spLoad(false);
}
function spUp(){
  const p=SP;if(!p)return;
  if(p.src==="nas"){if(nasKey(p.path)===nasKey(p.root))return;spInto(spParentOf(p.path)||p.root);return}
  if(!p.path)return;
  spInto(p.parent||spParentOf(p.path));
}
function spRefresh(){if(SP){SP.note="";spLoad(false)}}
let spQT=0;
function spQ(v){
  const p=SP;if(!p)return;
  p.q=v;p.cursor=null;p.items=null;p.total=null;p.pick="";
  ++p.tok;p.busy=true;p.moreErr="";
  spPaintList();spPaintSum();spPaintFoot();
  clearTimeout(spQT);
  const fire=()=>{if(SP===p&&p.q===v)spLoad(false)};
  if(onEv.now&&onEv.now.isTrusted&&v.trim())spQT=setTimeout(fire,TYPE_PAUSE_MS);else fire();
}
function spField(v){const p=SP;if(!p)return;p.field=v;p.dirty=true;p.pick="";spPaintFoot();const f=spQs(".sp-nin");if(f)f.setAttribute("data-tip",v)}
function spFieldKey(e){if(e.key==="Enter"){e.preventDefault();const b=spQs("[data-sp-ok]");if(b&&!b.disabled)spChoose()}}
function spType(v){const p=SP;if(!p)return;p.filter=v?true:false;p.pick="";p.field=p.dirty?p.field:"";spPaintField();spLoad(false)}
function spServer(sid){const p=SP;if(!p)return;p.sid=sid;p.path="";p.field="";p.dirty=false;p.pick="";p.err="";spPaintHead();spLoad(false)}
function spKey(e){
  const rows=[...document.querySelectorAll("#spwin .sp-row:not([disabled])")],i=rows.indexOf(document.activeElement);
  if(e.key==="ArrowDown"){e.preventDefault();(rows[i+1]||rows[0])?.focus()}
  else if(e.key==="ArrowUp"){e.preventDefault();(rows[i-1]||rows[rows.length-1])?.focus()}
  else if(e.key==="Backspace"){e.preventDefault();spUp()}
  else if(e.key==="Enter"&&i>=0){e.preventDefault();spOpenRow(+rows[i].dataset.spI)}
}
function spClose(){
  const w=document.getElementById("spwin");SP=null;
  if(w){w.classList.remove("open");w.innerHTML=""}
}
function spCancel(){const p=SP;spClose();spFocusBack(p)}
// После закрытия фокус — на кнопку «Обзор…», с которой открыли окно. Карточку могли перерисовать: кнопку ищут заново
function spFocusBack(p){
  if(!p)return;
  const find=()=>{
    if(p.opener?.isConnected)return p.opener;
    if(p.spec.key){const b=document.querySelector(`[data-sp-btn][data-sp-k="${CSS.escape(p.spec.key)}"]`);if(b)return b}
    const i=p.key?document.querySelector(`[data-sp="${CSS.escape(p.key)}"]`):null;
    return i?.closest(".gb-in")?.querySelector("[data-sp-btn]")||i||null;
  };
  find()?.focus();
  // Запись в поле может перерисовать карточку позже, после ответа сервера: кнопка — новая, фокус ставят ещё раз
  setTimeout(()=>{if(!SP)find()?.focus()},80);
}
// Tab не уходит из окна: с последнего элемента — на первый, с первого назад — на последний
onListen(import.meta.url,document,"keydown",e=>{
  if(e.key!=="Tab"||!spOpenNow())return;
  const f=[...document.getElementById("spwin").querySelectorAll("button:not([disabled]),input:not([disabled]),select:not([disabled])")].filter(x=>x.offsetParent!==null&&!x.closest("[hidden]"));
  if(!f.length)return;
  const i=f.indexOf(document.activeElement);
  if(i<0||(e.shiftKey&&i===0)||(!e.shiftKey&&i===f.length-1)){e.preventDefault();f[i<0||!e.shiftKey?0:f.length-1].focus()}
});
function spOpenNow(){return!!SP&&document.getElementById("spwin")?.classList.contains("open")}
// Окно лежит выше окна подтверждения, мастера и окна камеры: Esc закрывает только его
onStart(()=>escLayerAdd(10,{is:spOpenNow,off:spCancel}));
// Выбор: путь — в поле тем же событием, что ввод (input, потом change); логин и пароль сетевой папки — в их поля
function spSet(inp,v){
  if(!inp||inp.value===v)return;
  inp.value=v;
  inp.dispatchEvent(new Event("input",{bubbles:true}));
  inp.dispatchEvent(new Event("change",{bubbles:true}));
}
function spChoose(){
  const p=SP;if(!p)return;
  const t=spTarget();if(!t.ok)return;
  const spec=p.spec,path=t.path,net=spIsNet(path);
  // Запись в поле может перерисовать карточку (change → optApply → sysUI): каждое поле ищут заново перед своей записью
  if(net||p.src==="nas"){
    if(p.netUser)spSet(spNetEl("user"),p.netUser);
    if(p.netPass)spSet(spNetEl("pass"),p.netPass);
  }
  const file=p.mode==="file";
  spClose();
  if(spec.onChoose){const f=onFn(spec.onChoose[0]);if(typeof f==="function")f(...spec.onChoose.slice(1),path)}
  else spSet((p.key&&document.querySelector(`[data-sp="${CSS.escape(p.key)}"]`))||p.inp,path);
  spFocusBack(p);
  toast(i18n(file?"Выбран файл {путь}":"Выбрана папка {путь}").replace("{путь}",path));
}
// ── Тома с записями на дисках сервера и в NAS ───────────────────────────
// Как в Axxon One: хранилище собирают и из томов, где уже есть записи (раздел SolidStore, файл .afs, папка
// объектного хранилища). Тома называет сервер: команда findVolumes вида хранилища (POST /kinds/{kind}/actions/findVolumes,
// профиль vms.volume/1 1.3). Подключает их тоже сервер: attachExisting в POST /units — без форматирования, том «Готов»,
// период записей — recordsFrom, recordsTo тома. Ответ команды — в кэше по месту поиска: окно рисует то, что есть, и
// перерисовывается, когда ответ приходит. Кэш сбрасывают новое окно и подключённый том: список уже другой.
const FOUND_VOLS=new Map();   // вид и место поиска → {items} | {busy:true} | {items:[],err}
function isoDay(s){const d=new Date(s);if(isNaN(d))return"";const z=x=>String(x).padStart(2,"0");return`${z(d.getDate())}.${z(d.getMonth()+1)}.${d.getFullYear()}`}
// Период записей тома: только у тома, который сервер подключил с записями
function volRec(v){return v&&v.recFrom?{from:isoDay(v.recFrom),to:isoDay(v.recTo||v.recFrom)}:null}
function foundOf(f){
  const o={key:[f.mode,f.disk,f.dir||"",f.file||""].join("|"),storage:f.storage,disk:f.disk,mode:f.mode,size:bytesText(f.sizeBytes),sizeBytes:f.sizeBytes,
    from:isoDay(f.recordsFrom),to:isoDay(f.recordsTo),was:f.archiveName,srv:f.serverName};
  if(f.dir)o.dir=f.dir;if(f.file)o.file=f.file;if(typeof f.recordsVisible==="boolean")o.visible=f.recordsVisible;
  return o;
}
// Ответ пришёл позже: перерисовать окно, только если оно на экране (закрытое окно ответ не открывает)
function foundRepaint(){
  if(!document.querySelector("#bmodal.open"))return;
  // Человек мог ещё печатать папку: фокус и курсор остаются в поле
  const pi=document.querySelector("[data-ppath]"),foc=pi&&document.activeElement===pi,c0=foc?pi.selectionStart:0,c1=foc?pi.selectionEnd:0;
  if(an){anFoundDefault();renderArchNew()}else if(av&&document.querySelector("#bmodal.open .av-box")){if(!av.found)avDefault();avPaint()}
  if(foc){const i=document.querySelector("[data-ppath]");if(i){i.focus();i.setSelectionRange(c0,c1)}}
}
// Список найденных томов из кэша; нет в кэше — запрос к серверу. Пароль в ключ кэша не входит
// peek — только прочитать кэш: подвал и полоса шагов перерисовываются на каждую букву, запрос шлёт только окно
function foundEntry(kind,params,peek){
  const k=kind+"|"+JSON.stringify(Object.assign({},params,{password:undefined}));
  let c=FOUND_VOLS.get(k);if(c)return c;
  if(peek)return{items:[]};
  c={busy:true};FOUND_VOLS.set(k,c);
  kindAction(kind,"findVolumes",params).then(r=>{if(FOUND_VOLS.get(k)!==c)return;FOUND_VOLS.set(k,{items:(r?.items||[]).map(foundOf)});foundRepaint()})
    .catch(e=>{if(FOUND_VOLS.get(k)!==c)return;FOUND_VOLS.set(k,{items:[],err:problemText(e)});foundRepaint()});
  return c;
}
function foundLoading(){return[...FOUND_VOLS.values()].some(x=>x.busy)}
// Отказ сервера не держим: человек поправил путь, пользователя или пароль — спросить снова
function foundDropErrors(){[...FOUND_VOLS].forEach(([k,v])=>{if(v.err)FOUND_VOLS.delete(k)})}
// Отказ attachExisting: тома по адресу уже нет или тип не тот — причина словами, список томов — заново
function foundAttachText(e){
  const field=String(e?.problem?.field||e?.field||""),reason=(e?.problem?.params||e?.params||{}).reason;
  if(!/attachExisting$/.test(field))return"";
  FOUND_VOLS.clear();
  return i18n(reason==="storageMismatch"?"Тип хранения тома не подходит хранилищу. Выбрать другой том":"По этому адресу больше нет тома с записями. Выбрать том снова");
}
// Ищет ли вид тома с записями: команда findVolumes вида, система её исполняет
function foundOn(kind){return kindActionOn(kind,"findVolumes")}
// Сервер ещё ищет или ответил отказом: строка вместо пустого списка
function foundWait(e){return e?.busy?`<div class="bk-hint" data-found-busy>${i18n("Сервер ищет тома с записями…")}</div>`:e?.err?`<div class="nt err">${escHtml(e.err)}</div>`:""}
// Папку называет человек (пробел F92, профиль vms.volume/1 1.4, параметр path): без папки консоль тома не ищет.
// Система без параметра path (профиль 1.3) ищет на всех дисках сервера: поля папки нет, список — как раньше
function foundByPath(kind){return!!(KINDS.get(kind)?.actions||[]).find(a=>a.id==="findVolumes")?.params?.properties?.path}
function protoLocalEntry(sid,kind,peek,path){
  if(!sid||!foundOn(kind))return{items:[]};
  if(!foundByPath(kind))return foundEntry(kind,{serverId:sid},peek);
  const p=String(path||"").trim();return p?foundEntry(kind,{serverId:sid,path:p},peek):{items:[]};
}
function protoFoundAll(sid,kind,peek,path){return protoLocalEntry(sid,kind||"archive.local",peek,path).items||[]}
// Тома с записями для хранилища a: тот же тип хранения, диск не занят этим хранилищем
function protoFound(a,peek,path){
  const kind="archive."+archKind(a),all=protoFoundAll(a.server,kind,peek,path).filter(f=>(a.vols||[]).every(v=>v.disk!==f.disk));
  return{list:all.filter(f=>f.storage===(a.storage||"block")),other:all.filter(f=>f.storage!==(a.storage||"block")).length,wait:protoLocalEntry(a.server,kind,peek,path)};
}
// В папке NAS: путь и учётная запись обязательны. Тома того же типа хранения, что у хранилища
function protoNasEntry(kind,nas,sid,peek){
  const path=String(nas?.disk||"").trim(),login=String(nas?.user||"").trim();
  if(!path||!login||!foundOn(kind))return{items:[]};
  return foundEntry(kind,Object.assign({disk:path,login},nas.pass?{password:nas.pass}:{},sid?{serverId:sid}:{}),peek);
}
function protoFoundNas(kind,nas,sid,storage,peek){return(protoNasEntry(kind,nas,sid,peek).items||[]).filter(f=>!storage||f.storage===storage)}
// Найденный том → том формы: attach — подключить с записями (attachExisting), объём — тома
function protoVolOf(f,nas){
  const rec={from:f.from,to:f.to,was:f.was,srv:f.srv||"",visible:f.visible};
  const v=nas?{disk:f.disk,user:nas.user,pass:nas.pass,size:f.size,sizeBytes:f.sizeBytes,attach:true,rec}:{disk:f.disk,mode:f.mode,size:f.size,sizeBytes:f.sizeBytes,attach:true,rec};
  if(nas&&f.mode==="dir")v.mode="dir";
  if(f.dir)v.dir=f.dir;if(f.file)v.file=f.file;
  return v;
}
function protoFoundLabel(f,nas){return nas?(f.mode==="dir"?f.dir:`${nas}\\${f.file}`):f.mode==="part"?f.disk:f.mode==="file"?`${f.dir}\\${f.file}`:f.dir}
function protoFoundWhat(f,nas){return i18n(f.mode==="dir"?"папка объектного хранилища":nas||f.mode==="file"?"файл тома .afs":"раздел SolidStore целиком")+" · "+f.size}
// Записи другого сервера: сервер сам говорит, будут ли они видны (recordsVisible); не говорит — сравниваем имена
function protoOtherSrv(f,sname){return f.visible!=null?!f.visible:!!(f.srv&&sname&&f.srv!==sname)}
// Один найденный том: строка выбора. Записи другого сервера — предупреждение, как в Axxon One
function protoFoundRow(f,on,pick,sname,nas){
  const other=protoOtherSrv(f,sname);
  return`<label class="an-found ${on?"on":""}"><input type="radio" name="protoFound" ${on?"checked":""} ${onEv("change",[...pick,`${f.key}`])}><span>
    <b>${escHtml(protoFoundLabel(f,nas))}</b><small>${escHtml(protoFoundWhat(f,nas))} · ${i18n("было в хранилище")} «${escHtml(f.was)}»</small>
    <small>${i18n("Записи с")} ${f.from} ${i18n("по")} ${f.to}</small>
    ${other?`<small class="bk-bad">${i18n("Записи сделал сервер")} ${escHtml(f.srv)}. ${i18n("Консоль покажет их, только если у этого сервера то же имя.")}</small>`:""}</span></label>`;
}
// Выбор «Новый том» или «Том с записями»: у дисков сервера и у NAS. У бакета выбора нет
function protoSrcHtml(cur,set){
  const card=(v,t,d)=>`<label class="an-kind ${cur===v?"on":""}"><input type="radio" name="protoSrc" ${cur===v?"checked":""} ${onEv("change",[...set,`${v}`])}><span><b>${i18n(t)}</b><small>${i18n(d)}</small></span></label>`;
  return`<div class="an-kinds an-kinds-2 an-src">${card("new","Новый том","Сервер создаст пустой том.")}${card("found","Том с записями","Раздел, файл .afs или папка, где уже есть записи. Сервер подключит том без форматирования, записи останутся.")}</div>`;
}
function protoFoundNote(){return`<div class="nt ok an-found-note">${i18n("Сервер подключит том как есть: без форматирования. Консоль покажет записи, если имя сервера и ID камер те же, что при записи.")}</div>`}
function protoRecText(r){return`${i18n("записи с")} ${r.from} ${i18n("по")} ${r.to}`}
// ── Новое хранилище: сервер, тип, первый том ─────────────────────────────
// Диалог один. Откуда нажали, то и подставлено: сервер, хранилище с его владельцем, домен.
// Вид и сервер домена можно выбрать любые.
let an=null;
function anSet(v){return an=v}
function domainArchKinds(){return refArchKinds.filter(x=>!x.serverRequired)}
function addArchive(ownerId){
  const f=find(ownerId);if(!f)return;
  const n=f.n,from=n.type==="archive"?n:n.type==="vol"?archById(n.archId):null;
  const sid=handOf(n,"domain")?"":from?from.server:handOf(n,"server")?n.id:srv(n.id)?.id;
  const server=sid&&!isUnallocated(sid)?sid:"";
  const dom=handOf(n,"domain")?n.id:server?SERVER_DOMAIN[server]:from?archDomainId(from):nodeDomainId(n)||(handOf(n,"server")?unallocDomainOf(n.id):null)||scopedDomains()[0]?.id;
  if(!dom)return;
  FOUND_VOLS.clear();
  // Хранилище подсказывает свой вид, сервер — диски сервера, домен — вид без сервера
  const spec=from&&archSpec(from),kinds=refArchKinds;
  const wanted=(spec&&!spec.serverWide&&kinds.find(x=>x.kind===archKind(from)))||(server?kinds.find(x=>x.kind==="local"):domainArchKinds()[0])||kinds[0];
  wzStart("arch",()=>{
    an={step:0,domain:dom,server,kind:wanted?.kind||"local",provider:"s3",name:"",days:30,storage:refStorage.includes("object")?"object":refStorage[0],enc:false,recordMode:null};
    anReset();renderArchNew();
  },s=>s.domain===dom&&s.server===server);
}
function anDraft(){return{kind:an.kind,provider:an.provider,name:an.name,storage:an.storage,server:an.server||null,vols:[]}}
function anReset(){an.findPath="";an.vol=volDefaults(anDraft())||{disk:"",mode:an.storage==="object"?"dir":"file",size:"500 ГБ"};an.found=null}
// Откуда первый том — новый или с записями
function anSrc(v){an.vsrc=v;anReset();if(v==="found"&&kindOf(an.kind).address==="nas")an.vol={disk:"\\\\nas01\\vms",user:"",pass:"",size:"1 ТБ"};anFoundDefault();renderArchNew()}
// Первым выбран том этого сервера: его записи консоль точно покажет. Человек может выбрать другой
function protoFirst(list,sname){return(list.find(f=>!protoOtherSrv(f,sname))||list[0])?.key||null}
function anFoundDefault(){
  if(!anFoundOn()||an.found)return;
  const addr=kindOf(an.kind).address,sname=an.server?locName(find(an.server)?.n||{}):"";
  const key=addr==="nas"?protoFirst(anNasList(),sname):an.server?protoFirst(protoFound(anDraft(),false,an.findPath).list,sname):null;
  if(key)anPickFoundQuiet(key)
}
function anPickFoundQuiet(key){
  const addr=kindOf(an.kind).address;
  if(addr==="nas"){const f=anNasList().find(x=>x.key===key);if(f){an.vol=protoVolOf(f,an.vol);an.found=key}}
  else{const f=protoFound(anDraft(),false,an.findPath).list.find(x=>x.key===key);if(f){an.vol=protoVolOf(f);an.found=key}}
}
// Папка с записями в мастере: список томов — через паузу после клавиши
function anPath(v,quiet){if(!an)return;an.findPath=v;const run=()=>{if(!an)return false;an.found=null;anFoundDefault();renderArchNew();return true};if(quiet){anChrome();protoPathLater(run)}else run()}
function anPickFound(key){anPickFoundQuiet(key);renderArchNew()}
function anFoundOn(){return an.vsrc==="found"&&kindOf(an.kind).address!=="bucket"&&foundOn("archive."+an.kind)}
// Тома с записями в папке NAS мастера: путь и пользователь — поля тома, тип хранения — шага «Настройка»
function anNasList(peek){return protoFoundNas("archive."+an.kind,an.vol,an.server,an.storage,peek)}
function anPut(k,v,quiet){
  if(!an)return;
  if(k in{kind:1,provider:1,name:1,days:1,storage:1,enc:1,recordMode:1,server:1}){
    an[k]=k==="days"?Math.max(0,Number(v)||0):v;
    const spec=kindOf(an.kind);
    // Бакет всегда объектный: выбор человека держим рядом и возвращаем, когда он уйдёт с этого вида
    if(k==="kind"){
      if(spec.address==="bucket"){an.storageKeep??=an.storage;an.storage="object"}
      else if(an.storageKeep){an.storage=an.storageKeep;an.storageKeep=null}
      an.recordMode=null;
    }
    if((an.storage==="block"&&spec.address!=="bucket")||!spec.encryption)an.enc=false;
    if(k==="kind"||k==="provider"||k==="storage"||(k==="server"&&kindOf(an.kind).address==="disk")){anReset();anFoundDefault()}
  }else{
    volApply(an.vol,k,v);
    if(anFoundOn()&&(k==="disk"||k==="user")&&kindOf(an.kind).address==="nas"){an.found=null;delete an.vol.rec;delete an.vol.file;delete an.vol.attach;delete an.vol.mode;delete an.vol.dir}
    if(kindOf(an.kind).address==="disk"&&(k==="disk"||k==="mode")){
      const d=serverDisks(an.server).find(x=>x.disk===an.vol.disk);
      if(an.vol.mode==="part"){an.vol.size=d?.size||an.vol.size;an.vol.state="unfmt"}
      else{delete an.vol.state;if(k==="mode")an.vol.size="500 ГБ";an.vol.dir=an.vol.dir||an.vol.disk+"\\Axxon"}
    }
  }
  if(!quiet)renderArchNew();
  else anChrome();
}
// Что мешает создать: не выбран сервер, пустые обязательные поля.
const AN_STEPS=[{k:"kind",t:"Вид"},{k:"set",t:"Настройка"},{k:"vol",t:"Первый том"},{k:"end",t:"Проверка"}];
// Что мешает идти дальше: каждый шаг проверяет своё. Сервер обязателен виду, которому он нужен: с сервера он подставлен, с домена его выбирают
function anBlockKind(){
  const spec=kindOf(an.kind);
  if(!an.server&&spec.serverRequired)return i18n("Выберите сервер");
  if(spec.serverWide&&arch.some(a=>a.kind===an.kind&&a.server===an.server))return i18n("На этом сервере уже есть такой архив. Он может быть только один на сервер");
  return"";
}
function anBlockVol(){
  const v=an.vol,spec=kindOf(an.kind),addr=spec.address;
  if(anFoundOn()){
    if(addr==="disk"&&!an.server)return i18n("Выберите сервер");
    if(addr==="nas"&&(!String(v.disk||"").trim()||!String(v.user||"").trim()))return i18n("Указать путь и пользователя");
    if(addr==="nas"&&nasPathBad(v.disk))return nasPathBad(v.disk);
    if(addr==="nas"&&an.needKey&&!String(v.pass||"").trim())return i18n("Ввести пароль или секрет снова. Черновик не хранит их");
    // Черновик мог пролежать: выбранного тома уже нет в списке — выбор не считается. Список — только из кэша
    if(addr==="disk"&&foundByPath("archive."+an.kind)&&!String(an.findPath||"").trim())return i18n("Указать папку с записями");
    if(!an.found)return i18n("Выбрать том с записями");
    const list=addr==="nas"?anNasList(true):protoFound(anDraft(),true,an.findPath).list;
    if(!list.some(f=>f.key===an.found))return i18n("Выбрать том с записями");
    return"";
  }
  if(addr==="disk"){
    if(!v.disk)return i18n("Нет свободного диска");
    if(v.mode!=="part"&&!String(v.dir||"").trim())return i18n("Указать папку на диске");
  }
  if(addr!=="disk"||v.mode!=="part"){const p=volSizeProblem({kind:an.kind},v,an.server);if(p)return p}
  if(addr==="nas"&&(!String(v.disk||"").trim()||!String(v.user||"").trim()))return i18n("Указать путь и пользователя");
  if(addr==="nas"){const p=nasPathProblem(v.disk);if(p)return p}
  if(an.needKey&&!String(v.secret||v.pass||"").trim())return i18n("Ввести пароль или секрет снова. Черновик не хранит их");
  if(addr==="bucket"&&!String(v.bucket||"").trim())return i18n(an.provider==="azure"?"Укажите контейнер":"Укажите бакет");
  if(addr==="bucket"&&an.provider==="minio"&&!String(v.host||"").trim())return i18n("Укажите хост MinIO");
  if(addr==="bucket"&&an.provider==="s3c"&&!String(v.endpoint||"").trim())return i18n("Укажите endpoint");
  return"";
}
function anBlock(){return anBlockKind()||anBlockVol()}
function anBlockStep(k){return k==="kind"?anBlockKind():k==="vol"?anBlockVol():""}
function anSetEnc(v){anPut("enc",v==="1")}
function archNewCancel(){wzCancel("arch")}
function anGo(i){an.step=+i;renderArchNew()}
function anBarHtml(){return wzBarHtml(AN_STEPS,an.step,i=>AN_STEPS.slice(0,i).every(x=>!anBlockStep(x.k)),["anGo"],true)}
function anFootHtml(){
  const st=AN_STEPS[an.step],spec=kindOf(an.kind),why=anBlockStep(st.k),last=an.step===AN_STEPS.length-1;
  const sum=why||[an.name.trim()||i18n(archKindName(an.kind)),an.server?locName(find(an.server)?.n||{}):""].filter(Boolean).join(" · ");
  return wzFootHtml({cancel:["archNewCancel"],sum:escHtml(sum),back:an.step?["anGo",an.step-1]:null,
    extra:st.k==="vol"&&spec.check?`<button type="button" class="btn" ${onEv("click",["anCheck"])}>${i18n("Проверить подключение")}</button>`:"",
    next:{label:i18n(last?"Создать хранилище":"Далее"),id:last?"anCreate":"",on:last?["createArchive"]:["anGo",an.step+1],off:!!why}});
}
function anChrome(){
  const f=document.getElementById("bmFoot"),b=document.querySelector("#bmBody .dc-steps");
  if(!an||!f)return;
  f.innerHTML=anFootHtml();
  if(b)b.outerHTML=anBarHtml();
}
// Поле «Сервер»: у вида на дисках сервер обязателен, сетевое может взять весь домен
function anServerField(spec,addr){
  const list=(domains.find(d=>d.id===an.domain)?.servers||[]).filter(s=>!isUnallocated(s.id));
  const opt=(v,l)=>`<option value="${v}" ${an.server===v?"selected":""}>${escHtml(l)}</option>`;
  const first=spec.serverRequired?(an.server?"":opt("",i18n("Выберите сервер…"))):opt("",i18n("Весь домен"));
  const where=!an.server?(spec.serverRequired?"":"Любой сервер домена может использовать хранилище."):addr==="disk"?"":spec.serverRequired?"Только этот сервер будет записывать в хранилище.":"Только этот сервер будет записывать в хранилище. Чтобы записывали все серверы, выбрать «Весь домен».";
  return`<div class="g an-srv"><div><label>${i18n("Сервер")}</label><select ${onEv("change",["anPut","server",onEv.value])}>${first}${list.map(x=>opt(x.id,locName(x)+(hasNoSignal(x)?" — "+i18n("нет связи"):""))).join("")}</select></div></div>${where?`<div class="an-srv bk-hint" data-arch-where>${i18n(where)}</div>`:""}`;
}
function renderArchNew(){
  if(!an)return;
  const dom=domains.find(d=>d.id===an.domain),a=anDraft();
  const srv=an.server?find(an.server)?.n:null,owner=srv||dom;
  const spec=kindOf(an.kind),addr=spec.address,kindList=refArchKinds,st=AN_STEPS[an.step]||AN_STEPS[0];
  const kinds=kindList.map(({kind:k})=>`<label class="an-kind ${an.kind===k?"on":""}"><input type="radio" name="anKind" ${an.kind===k?"checked":""} ${onEv("change",["anPut","kind",`${k}`])}><span><b>${i18n(archKindName(k))}</b><small>${i18n(archKindDesc(k))}</small></span></label>`).join("");
  const provs=addr==="bucket"?`<div class="bk-chips an-provs">${CLOUD_PROVIDERS.map(([p,l])=>`<button type="button" class="stchip ${an.provider===p?"on":""}" ${onEv("click",["anPut","provider",`${p}`])}><span class="stchip-lab">${i18n(l)}</span></button>`).join("")}</div>`:"";
  const canEnc=spec.encryption&&(addr==="bucket"||an.storage==="object");
  const defName=addr==="bucket"?cloudLabel(an.provider):i18n(an.kind==="local"?"Хранилище":archKindName(an.kind));
  const body=st.k==="kind"?`<div class="an-step">${anServerField(spec,addr)}
    <div class="an-kinds ${kindList.length===2?"an-kinds-2":""}">${kinds}</div>${provs}</div>`
  :st.k==="set"?`<div class="g an-step">
      <div><label>${i18n("Имя")}</label><input value="${escHtml(an.name)}" placeholder="${escHtml(defName)}" ${onEv("input",["anPut","name",onEv.value,true])}></div>
      <div><label>${i18n("Глубина, дней")}</label><input type="number" value="${an.days}" ${onEv("input",["anPut","days",onEv.value,true])}><div class="bk-hint">${i18n("0 — без ограничения. Когда хранилище заполнено, сервер записывает новые записи поверх самых старых. Новый срок действует только на новые записи.")}</div></div>
      ${spec.archiveModes.length?`<div><label>${i18n("Когда писать")}</label><select ${onEv("change",["anPut","recordMode",onEv.value])}>${archModeOpts(spec,anMode(spec))}</select>${anMode(spec)?"":`<small class="sub" data-arch-auto>${i18n(ARCH_AUTO_HINT)}</small>`}</div>`:""}
      ${addr==="bucket"?fldRo("Тип хранения",i18n("Облачное")):spec.serverWide?"":`<div><label>${i18n("Тип хранения")}</label><select ${onEv("change",["anPut","storage",onEv.value])}>${archStorages().map(([v,l])=>`<option value="${v}" ${an.storage===v?"selected":""}>${i18n(l)}</option>`).join("")}</select><div class="bk-hint">${i18n(an.storage==="object"?"объём тома можно изменить без перезапуска, том можно зашифровать":"задержка меньше при большой нагрузке")}</div></div>`}
      ${spec.encryption?`<div data-needs="feature:archiveEncryption"><label>${i18n("Шифрование")}</label><select ${canEnc?"":"disabled"} ${onEv("change",["anSetEnc",onEv.value])}><option value="0">${i18n("Нет")}</option><option value="1" ${an.enc&&canEnc?"selected":""}>AES-256-GCM</option></select>${canEnc?"":`<div class="bk-hint">${i18n("только у объектного хранилища")}</div>`}</div>`:""}
    </div>`
  :st.k==="vol"?`<div class="an-step"><p class="sub dc-note">${i18n("Другие тома добавляют кнопкой «＋ Том» в карточке хранилища.")}</p>
    ${addr!=="bucket"&&foundOn("archive."+an.kind)?protoSrcHtml(an.vsrc||"new",["anSrc"]):""}
    ${anFoundOn()?anFoundHtml(a,addr):addr==="disk"&&!an.server?`<div class="bk-hint">${i18n("Сначала выбрать сервер. У каждого сервера свои диски.")}</div>`:addr==="disk"&&!an.vol.disk?`<div class="nt err">${i18n("На сервере нет свободных дисков. На каждом диске уже есть раздел хранилища.")}</div>`:volFieldsHtml(a,an.vol,["anPut"])}</div>`
  :anEndHtml(spec,addr,defName,owner);
  wzPaintBm("arch",st.k,{kind:"l",set:"m",vol:"m",end:"m"}[st.k],`${i18n("Новое хранилище")}${owner?" · "+escHtml(locName(owner)):""}`,anBarHtml(),body,anFootHtml());
  wzSave("arch");
}
function anNasPath(){foundDropErrors();anFoundDefault();renderArchNew()}
// Шаг «Первый том», вариант «Том с записями»
function anFoundHtml(a,addr){
  if(addr==="nas"){
    const v=an.vol,inp=(l,k,t,h)=>`<div${k==="user"||k==="pass"?pfa("volume",k==="user"?"login":"password"):""}><label>${i18n(l)}</label><input type="${t||"text"}" data-nas="${k}" value="${escHtml(v[k]??"")}" ${onEv("input",["anPut",k,onEv.value,true])} ${k==="disk"||k==="user"||k==="pass"?onEv("change",["anNasPath"]):""}>${h?`<div class="bk-hint">${i18n(h)}</div>`:""}</div>`;
    const list=anNasList(),wait=protoNasEntry("archive."+an.kind,v,an.server);
    return`<div class="g" style="margin-top:10px">${inp("Пользователь","user","text","домен\\имя или компьютер\\имя")}${inp("Пароль","pass","password")}${nasPathField({val:v.disk,on:["anPut","disk"],change:["anNasPath"],check:false,kind:"archive."+an.kind,sid:an.server,scope:"an-found",hint:"папка, где лежат файлы томов .afs"})}</div>
      <div class="an-vol-h">${i18n("Тома с записями в папке")}<span class="sub">${list.length} ${i18n(plural(list.length,"том|тома|томов"))}</span></div>
      ${list.length?`<div class="an-founds">${list.map(f=>protoFoundRow(f,an.found===f.key,["anPickFound"],an.server?locName(find(an.server)?.n||{}):"",v.disk)).join("")}</div>`:foundWait(wait)||`<div class="bk-hint">${i18n(String(v.disk||"").trim()&&String(v.user||"").trim()?"В папке нет томов с записями этого типа.":"Указать путь к папке и пользователя. Сервер покажет тома в папке.")}</div>`}
      ${protoFoundNote()}`;
  }
  if(!an.server)return`<div class="bk-hint">${i18n("Сначала выбрать сервер. У каждого сервера свои диски.")}</div>`;
  // Папку с записями называет человек, сервер ищет тома только в ней
  const byPath=foundByPath("archive."+an.kind),path=String(an.findPath||"").trim(),pathHtml=byPath?protoPathHtml(an.findPath,["anPath"],an.server):"";
  if(byPath&&!path)return pathHtml+protoFoundNote();
  const{list,other,wait}=protoFound(a,false,path),sname=locName(find(an.server)?.n||{});
  const otherTxt=other?`<div class="bk-hint">${i18n(byPath?"В папке есть ещё":"На дисках есть ещё")} ${other} ${i18n(plural(other,"том|тома|томов"))} ${i18n(an.storage==="object"?"блочного типа":"объектного типа")}. ${i18n("Чтобы подключить их, выбрать тип хранения")} «${i18n(an.storage==="object"?"Блочное":"Объектное")}» ${i18n("на шаге «Настройка».")}</div>`:"";
  return pathHtml+`<div class="an-vol-h">${i18n(byPath?"Тома с записями в папке":"Тома с записями на дисках сервера")}<span class="sub">${list.length} ${i18n(plural(list.length,"том|тома|томов"))} · ${i18n(an.storage==="object"?"объектное хранилище":"блочное хранилище")}</span></div>
    ${list.length?`<div class="an-founds">${list.map(f=>protoFoundRow(f,an.found===f.key,["anPickFound"],sname)).join("")}</div>`:foundWait(wait)||`<div class="nt">${i18n(byPath?"В папке нет томов с записями этого типа.":"На дисках сервера нет томов с записями этого типа.")}</div>`}
    ${otherTxt}${protoFoundNote()}`;
}
// Последний шаг и есть план: ничего ещё не создано, здесь видно всё, что произойдёт
function anEndHtml(spec,addr,defName,owner){
  const body=anArchive(),vol=body.firstVolume;
  const rows=[["Вид",i18n(archKindName(an.kind))+(addr==="bucket"?` · ${cloudLabel(an.provider)}`:"")],["Где",locName(owner||{})],["Имя",body.name],["Глубина, дней",an.days||i18n("без ограничения")],
    ...(addr==="bucket"||spec.serverWide?[]:[["Тип хранения",i18n((archStorages().find(([v])=>v===an.storage)||[,an.storage])[1])]]),
    ...(an.enc?[["Шифрование","AES-256-GCM"]]:[]),["Первый том",`${vol.name}${an.vol.size?` · ${an.vol.size}`:""}`],
    ...(anFoundOn()&&an.vol.rec?[["Записи на томе",`${an.vol.rec.from} — ${an.vol.rec.to}. ${i18n("Сервер подключит том без форматирования")}`],...(protoOtherSrv(an.vol.rec,locName(owner||{}))?[["Записи сделал",`${an.vol.rec.srv}. ${i18n("Консоль покажет их, только если у этого сервера то же имя.")}`]]:[])]:[])];
  return`<dl class="wz-kv">${rows.map(([k,v])=>`<dt>${i18n(k)}</dt><dd>${escHtml(String(v))}</dd>`).join("")}</dl>`;
}
// Том из формы → тело запроса (VolumeCreate): размер — байтами, имя — как его покажет дерево
function volSpec(a,vol){
  const{size,disk,used,state,rec,attach,sizeBytes,...rest}=vol;
  const v=Object.assign({disk},rest);
  // Том с записями: объём — тот, что назвал сервер, и attachExisting — подключить без форматирования
  const spec={name:volLabelOf(a,v),disk,sizeBytes:attach&&sizeBytes!=null?sizeBytes:Math.round(sizeTb(size||"1 ТБ")*TB)};
  Object.entries(v).forEach(([k,x])=>{if(k==="disk"||x===undefined||x==="")return;const one=volFieldToApi(k,x);if(one)Object.assign(spec,one)});
  if(attach)spec.attachExisting=true;
  return spec;
}
// Хранилище формы → UnitCreate: вид archive.<kind>, родитель — сервер (иначе домен), первый том — дочерним той же строки
function volToProps(spec){const{name,...p}=spec;return p}
// Вид тома — тот, что умеет create под видом хранилища parentKind (вид плагина с vms.volume/1 — тоже)
function volToUnit(spec,parentKind){return{kind:kindToCreate("volume",parentKind),name:spec.name,properties:volToProps(spec)}}
function archiveToUnit(b){
  const props={storage:b.storage,encrypted:b.encrypted,retentionDays:b.retentionDays,provider:b.provider};
  if(b.recordMode)props.recordMode=b.recordMode;
  return Object.assign({kind:"archive."+b.kind,name:b.name,properties:props,children:[volToUnit(b.firstVolume,"archive."+b.kind)]},b.serverId?{parentId:b.serverId}:{domainId:b.domainId});
}
function anArchive(){
  const spec=kindOf(an.kind),addr=spec.address;
  const name=an.name.trim()||(addr==="bucket"?`${i18n("Облачное хранилище")} — ${cloudLabel(an.provider)}`:i18n(addr==="nas"?"Новое сетевое хранилище":an.kind==="local"?"Новое хранилище":archKindName(an.kind)));
  const vol=Object.assign({},an.vol,{disk:addr==="bucket"?an.provider:an.vol.disk});
  if(addr==="disk"&&vol.mode==="file"&&!vol.file)vol.file=name+".afs";
  // volLabel берёт вид хранилища по archId — у формы его нет, поэтому имя тома собирается на черновике
  const draft={id:"",type:"archive",kind:an.kind,provider:an.provider,server:an.server,vols:[]};
  return{name,kind:an.kind,storage:addr==="bucket"?"object":an.storage,encrypted:!!an.enc,retentionDays:an.days,
    provider:addr==="bucket"?an.provider:null,serverId:an.server||null,domainId:an.server?null:an.domain,firstVolume:volSpec(draft,vol),...(spec.archiveModes.length&&anMode(spec)?{recordMode:anMode(spec)}:{})};
}
// «Проверить подключение» к NAS или бакету — запросом к серверу
function anCheck(){
  if(!an)return;
  const body=anArchive(),kind="archive."+body.kind;
  // Проверка — команда check вида хранилища: хранилища ещё нет, её исполняет система (POST /kinds/{kind}/actions/check)
  if(!kindActionOn(kind,"check")){toast("Система не может проверить подключение заранее. Система проверит его при создании");return}
  const{attachExisting,...volume}=body.firstVolume;
  kindAction(kind,"check",{provider:body.provider,volume})
    .then(r=>toast(r.ok?i18n(kindOf(an.kind).address==="bucket"?"Подключение к бакету проверено":"Подключение к NAS проверено"):problemText(r.code)))
    .catch(e=>toast(problemText(e)));
}
function createArchive(){
  if(!an||anBlock()||an.busy)return;
  const was=an;was.busy=true;
  const rec=anFoundOn()?an.vol.rec:null;
  unitsCreate([archiveToUnit(anArchive())]).then(units=>{
  wzDrop("arch");
  const au=units.find(u=>handScreen(u.kind)==="archive");
  const a=archById(au.uid)||archNode(unitRec(au));
  if(!arch.includes(a)){arch.push(a);hwIdxDrop()}
  units.filter(u=>u!==au).forEach(u=>{if(!volById(u.uid)){a.vols.push(volNode(unitRec(u)));hwIdxDrop()}});
  archServerTouched(a);
  const v=a.vols[0];
  an=null;closeBulkModal();if(rec)FOUND_VOLS.clear();
  if(archAddr(a)==="disk"&&a.server){VOL_SRV_DIRTY.add(a.server);volSrvRefresh()}
  open.add(a.server||a.domain);expandTo(a.id);archSliceOpen(a);resetTreeSel(a.id);selSet(a.id);tabSet("arch");setD(true);
  toast(rec?i18n("Хранилище создано. Сервер подключил том с записями без форматирования"):v.state==="unfmt"?i18n("Хранилище создано. Раздел не отформатирован. Отформатировать его у тома, когда вы будете готовы"):i18n("Хранилище создано"));
  {const done=revealPlan();paint();revealSel(done);hwFlashLanding()}
  }).catch(e=>{was.busy=false;const t=foundAttachText(e);if(t&&an){an.found=null;renderArchNew()}toast(t||problemText(e))});
}
function addVolume(archId){
  const a=archById(archId);if(!a)return;
  // «＋ Том» открывает окно у любого хранилища: место и размер задаёт человек, том идёт в план (пробел F92).
  // У дисков сервера и у NAS окно ещё спрашивает, какой том нужен: новый или с записями
  avOpen(a);
}
// Окно «Новый том»: новый том или том с записями
let av=null;
function avOpen(a){FOUND_VOLS.clear();av={archId:a.id,src:"new",found:null,path:"",nas:{disk:"\\\\nas01\\vms",user:"",pass:""},vol:volDefaults(a)};avPaint()}
// Новый том — строка плана хранилища: консоль ничего не пишет на сервер до «Применить» (правила дизайна, раздел 4)
let volTmp=0;
function avToPlan(a,vol){
  const n=find(a.id)?.n||a;
  selSet(a.id);tabSet("arch");open.add(a.id);
  cardEnsureBase(n);
  const v=Object.assign(cardClone(vol),{id:`new-vol-${++volTmp}`,archId:a.id,_new:true});delete v._unit;
  v.name=volLabelOf(a,v);
  (n.vols||(n.vols=[])).push(v);hwIdxDrop();
  closeBulkModal();av=null;
  setD(true);
  if(cardDraft?.id!==a.id){n.vols=n.vols.filter(x=>x!==v);hwIdxDrop();paint();toast(i18n("Консоль не может добавить том в план сейчас. Закрыть выбор нескольких объектов и добавить том снова."));return}
  paint();
  toast(i18n("Том в плане. Консоль создаст том, когда вы нажмёте «Применить»."));
}
function protoPathHtml(val,set,sid){
  return`<div class="g g-1" style="margin-top:10px"><div><label>${i18n("Папка с записями на сервере")}</label><div class="gb-in"><input data-ppath data-sp="proto:path" value="${escHtml(val||"")}" placeholder="D:\\Axxon" ${onEv("input",[...set,onEv.value,true])}>
    ${spBtn({mode:"folder",sid:String(sid||""),files:"vol"})}</div>
    <div class="bk-hint">${i18n("Папка, где лежит файл тома .afs, папка объектного хранилища или корень диска с разделом SolidStore, например D:\\.")}</div></div></div>`;
}
// Ввод папки: список томов консоль строит через паузу после клавиши (TYPE_PAUSE_MS), фокус и курсор остаются в поле.
// Перерисовка по change (уход из поля) потеряла бы клик по кнопке окна
let protoPathT=0;
function protoPathLater(fn){clearTimeout(protoPathT);protoPathT=setTimeout(()=>{if(!fn())return;const i=document.querySelector("[data-ppath]");if(i){i.focus();const l=i.value.length;i.setSelectionRange(l,l)}},TYPE_PAUSE_MS)}
function avPath(v,quiet){if(!av)return;av.path=v;const run=()=>{if(!av)return false;av.found=null;avDefault();avPaint();return true};if(quiet)protoPathLater(run);else run()}
// Поле нового тома в окне: диск, размещение, папка, размер — те же, что у карточки тома
function avVol(k,val,quiet){
  const a=av&&archById(av.archId);if(!a||!av.vol)return;
  volApply(av.vol,k,val);
  if(archAddr(a)==="disk"&&(k==="disk"||k==="mode")){
    const d=serverDisks(a.server).find(x=>x.disk===av.vol.disk);
    if(av.vol.mode==="part"){av.vol.size=d?.size||av.vol.size;av.vol.state="unfmt"}
    else{delete av.vol.state;if(k==="mode")av.vol.size="500 ГБ";av.vol.dir=av.vol.dir||av.vol.disk+"\\Axxon";if(!av.vol.file)av.vol.file=(a.name||"Axxon").replace(/[\\/:*?"<>|]/g,"")+".afs"}
  }
  if(!quiet)avPaint();
  else{const f=document.getElementById("bmFoot");if(f)f.innerHTML=avFootHtml(a)}
}

function avSrc(v){if(!av)return;av.src=v;av.found=null;avDefault();avPaint()}
function avDefault(){const a=archById(av.archId);if(av.src==="found"&&a)av.found=protoFirst(avList(a),(a.server?locName(find(a.server)?.n||{}):""))}
function avPick(key){if(!av)return;av.found=key;avPaint()}
function avNas(k,v){
  if(!av)return;av.nas[k]=v;if(k==="disk"||k==="user")av.found=null;
  const a=archById(av.archId),f=document.getElementById("bmFoot");if(a&&f)f.innerHTML=avFootHtml(a);
}
function avFootHtml(a){
  const why=avBlock(a);
  return wzFootHtml({cancel:["avClose"],sum:escHtml(why),next:{label:i18n("Добавить в план"),on:["avCreate"],off:!!why}});
}
function avList(a,peek){return archAddr(a)==="nas"?protoFoundNas(nodeKind(a),av.nas,a.server,a.storage||"block",peek):protoFound(a,peek,av.path).list}
function avBlock(a){
  if(av.src==="new"){
    const v=av.vol;if(!v)return i18n("Нет свободного диска");
    if(archAddr(a)==="disk"&&v.mode!=="part"&&!String(v.dir||"").trim())return i18n("Указать папку на диске");
    if(archAddr(a)==="nas"&&(!String(v.disk||"").trim()||!String(v.user||"").trim()))return i18n("Указать путь и пользователя");
    if(archAddr(a)==="nas"){const p=nasPathProblem(v.disk,a.id);if(p)return p}
    if(archAddr(a)==="bucket"&&!String(v.bucket||"").trim())return i18n(a.provider==="azure"?"Укажите контейнер":"Укажите бакет");
    return volSizeProblem(a,v,a.server);
  }
  if(archAddr(a)==="nas"&&(!String(av.nas.disk||"").trim()||!String(av.nas.user||"").trim()))return i18n("Указать путь и пользователя");
  if(archAddr(a)==="nas"&&nasPathBad(av.nas.disk))return nasPathBad(av.nas.disk);
  if(archAddr(a)!=="nas"&&foundByPath(nodeKind(a))&&!String(av.path||"").trim())return i18n("Указать папку с записями");
  return av.found&&avList(a,true).some(f=>f.key===av.found)?"":i18n("Выбрать том с записями");
}
function avPaint(){
  const a=av&&archById(av.archId);if(!a)return;
  const nas=archAddr(a)==="nas",sname=(a.server?locName(find(a.server)?.n||{}):"");
  let body=archAddr(a)!=="bucket"&&foundOn(nodeKind(a))?protoSrcHtml(av.src,["avSrc"]):"";
  if(av.src==="new")body+=av.vol?volFieldsHtml(a,av.vol,["avVol"])
    :`<div class="nt err an-found-note">${i18n("На сервере нет свободных дисков. На каждом диске уже есть том этого хранилища или раздел другого.")}</div>`;
  else if(nas){
    const inp=(l,k,t,h)=>`<div${k==="user"||k==="pass"?pfa("volume",k==="user"?"login":"password"):""}><label>${i18n(l)}</label><input type="${t||"text"}" data-nas="${k}" value="${escHtml(av.nas[k]??"")}" ${onEv("input",["avNas",k,onEv.value])} ${k==="disk"||k==="user"||k==="pass"?onEv("change",["avNasPath"]):""}>${h?`<div class="bk-hint">${i18n(h)}</div>`:""}</div>`;
    const list=avList(a),wait=protoNasEntry(nodeKind(a),av.nas,a.server);
    body+=`<div class="g" style="margin-top:10px">${inp("Пользователь","user","text","домен\\имя или компьютер\\имя")}${inp("Пароль","pass","password")}${nasPathField({val:av.nas.disk,on:["avNas","disk"],change:["avNasPath"],check:false,kind:nodeKind(a),sid:a.server,scope:"av-found",hint:"папка, где лежат файлы томов .afs"})}</div>
      <div class="an-vol-h">${i18n("Тома с записями в папке")}<span class="sub">${list.length} ${i18n(plural(list.length,"том|тома|томов"))}</span></div>
      ${list.length?`<div class="an-founds">${list.map(f=>protoFoundRow(f,av.found===f.key,["avPick"],sname,av.nas.disk)).join("")}</div>`:foundWait(wait)||`<div class="bk-hint">${i18n(String(av.nas.disk||"").trim()&&String(av.nas.user||"").trim()?"В папке нет томов с записями этого типа.":"Указать путь к папке и пользователя. Сервер покажет тома в папке.")}</div>`}${protoFoundNote()}`;
  }else{
    const{list,other,wait}=protoFound(a,false,av.path);
    const byPath=foundByPath(nodeKind(a));
    if(byPath)body+=protoPathHtml(av.path,["avPath"],a.server);
    if(byPath&&!String(av.path||"").trim())body+=protoFoundNote();
    else body+=`<div class="an-vol-h">${i18n(byPath?"Тома с записями в папке":"Тома с записями на дисках сервера")}<span class="sub">${list.length} ${i18n(plural(list.length,"том|тома|томов"))} · ${i18n(a.storage==="object"?"объектное хранилище":"блочное хранилище")}</span></div>
      ${list.length?`<div class="an-founds">${list.map(f=>protoFoundRow(f,av.found===f.key,["avPick"],sname)).join("")}</div>`:foundWait(wait)||`<div class="nt">${i18n(byPath?"В папке нет томов с записями этого типа.":"На дисках сервера нет томов с записями этого типа.")}</div>`}
      ${other?`<div class="bk-hint">${i18n(byPath?"В папке есть ещё":"На дисках есть ещё")} ${other} ${i18n(plural(other,"том|тома|томов"))} ${i18n(a.storage==="object"?"блочного типа":"объектного типа")}. ${i18n("Хранилище этого типа не может их подключить.")}</div>`:""}${protoFoundNote()}`;
  }
  openBulkModal(`${i18n("Новый том")} · ${escHtml(locName(a))}`,`<div class="av-body">${body}</div>`,avFootHtml(a),"bbox-wide av-box");
}
function avNasPath(){foundDropErrors();avDefault();avPaint()}
function avClose(){av=null;closeBulkModal()}
function avCreate(){
  const a=av&&archById(av.archId);if(!a||avBlock(a))return;
  if(av.src==="new"){avToPlan(a,av.vol);return}
  const nas=archAddr(a)==="nas",f=avList(a).find(x=>x.key===av.found);if(!f)return;
  avToPlan(a,protoVolOf(f,nas?av.nas:null));
}
// Выбор «оставить файлы» уходит на сервер параметром удаления keepFiles (UnitKind.deleteOptions вида, с контракта 0.44.0):
// в DELETE /units/{uid} — строкой запроса ?keepFiles=true|false, в POST /objects/delete — items[].options.
// Нет параметра у вида — нет и выбора в окне, и слов о файлах в тосте. Отмечен по умолчанию default из схемы.
// Выбор есть и у блочного, и у объектного хранилища. Слова разные только по адресу: облако держит
// записи объектами в папке бакета, диск и NAS — файлами, и блочного, и объектного типа.
function archObjectFiles(a){return archAddr(a)==="bucket"}
// obj — все хранилища в окне облачные: тогда слова про объекты в папке бакета
// opt — описание параметра keepFiles из deleteOptions вида; нет — выбора нет
// По умолчанию отмечено «Оставить», что бы ни стояло в default схемы: ошибку «оставил лишнее» можно исправить, «удалил архив» — нет.
// Выбор уходит на сервер всегда явно (keepFiles=true|false), поэтому default сервера на итог не влияет
function delFilesHtml(obj,opt){
  if(!opt)return"";
  const on=true;
  const keep=obj?"Оставить объекты в папке бакета. Новое хранилище сможет подключить их с записями.":"Оставить файлы записей. Новое хранилище сможет подключить их с записями.";
  const drop=obj?"Удалить объекты из папки бакета. Консоль не сможет вернуть записи.":"Удалить файлы записей. Консоль не сможет вернуть записи.";
  return`<div class="confirm-files">
      <label class="confirm-opt"><input type="radio" name="delFiles" value="keep"${on?" checked":""}><span>${i18n(keep)}</span></label>
      <label class="confirm-opt"><input type="radio" name="delFiles" value="drop"${on?"":" checked"}><span>${i18n(drop)}</span></label>
    </div>`;
}
// Параметр keepFiles вида узла (хранилище, том): описание из deleteOptions или null
function keepFilesOpt(n){return KINDS.get(nodeKind(n))?.deleteOptions?.properties?.keepFiles||null}
// Выбор читают в момент подтверждения: окно уже закрыто, но разметка ещё на месте. Выбора нет — null
function delFilesKeep(){const v=document.querySelector('#confirmMsg input[name="delFiles"]:checked')?.value;return v?v==="keep":null}
// Строка запроса DELETE /units/{uid} с выбором; выбора нет — пусто
function delFilesQuery(keep){return keep==null?"":`?keepFiles=${keep}`}
function delFilesToast(a,keep,done){
  if(keep==null)return i18n(done);
  const obj=archObjectFiles(a);
  if(keep)return`${i18n(done)}. ${i18n(obj?"Консоль оставила объекты в папке бакета.":"Консоль оставила файлы записей.")}`;
  return`${i18n(done)}. ${i18n(obj?"Консоль удалила и объекты в папке бакета.":"Консоль удалила и файлы записей.")}`;
}
// Последний том удалить нельзя: хранилищу будет некуда писать. Удаляют хранилище целиком.
// Тома, которые уже ждут удаления в отсчёте, не считаются: иначе за 10 секунд можно снять все тома.
function archLiveVols(a){return archVols(a).filter(x=>!pendingDelHas(x.id))}
function volDelWhy(v){const a=v&&archById(v.archId);return a&&archLiveVols(a).filter(x=>x.id!==v.id).length===0?"Это последний том. Удалить можно хранилище целиком.":""}
// Том удаляется вместе с записями или с сохранением файлов: выбор в окне подтверждения.
// Камеры остаются привязаны к хранилищу.
function deleteVolume(id){
  closeTreeCtx();
  const v=volById(id),a=v&&archById(v.archId);if(!v||!a)return;
  const why=volDelWhy(v);
  // У бакета в disk лежит код провайдера: два тома одного хранилища различаются только адресом
  const vName=archAddr(a)==="bucket"?volLabel(v):v.disk;
  if(why){toast(i18n("Это последний том хранилища. Удалить можно хранилище целиком."));return}
  if(pendingDelHas(id)){toast("Консоль удалит том после отсчёта. Чтобы отменить, нажать «Отменить» в уведомлении");return}
  if(busyRefuse(id))return;
  askConfirm("Удалить том",`<p>${i18n("Консоль удалит том «{v}» хранилища «{a}».").replace("{v}",()=>escHtml(vName)).replace("{a}",()=>escHtml(locName(a)))}</p>${delFilesHtml(archObjectFiles(a),keepFilesOpt(v))}`,
    i18n("После подтверждения консоль покажет отсчёт и кнопку «Отменить»."),
    "Удалить",()=>{const keep=delFilesKeep();scheduleDelete([id],{label:`${i18n("Том")} «${vName}»`,commit:()=>{
      API.del(`/units/${id}${delFilesQuery(keep)}`,hwVer.get(id)).then(()=>{
      const i=a.vols.indexOf(v);if(i>=0){a.vols.splice(i,1);hwIdxDrop()}
      hwVer.delete(id);
      if(archAddr(a)==="disk"&&a.server){VOL_SRV_DIRTY.add(a.server);volSrvRefresh()}
      if(sel===id){selSet(a.id);tabSet("arch")}
      setD(false);
      toast(delFilesToast(a,keep,"Том удалён"));
      paint();
      }).catch(e=>toast(problemText(e)));
    }})},{html:true,typeCount:1});
}
// Камеры удалённого хранилища не удаляются: они остаются в системе и уходят в
// «Без записи» (режим записи помнят — при новом архиве его не надо задавать
// заново). Поэтому подтверждение называет, сколько камер перестанет писать.
function deleteArchive(id){
  closeTreeCtx();
  const a=arch.find(x=>x.id===id);if(!a)return;
  const n=archCameras(id).length;
  if(pendingDelHas(id)){toast("Консоль удалит хранилище после отсчёта. Чтобы отменить, нажать «Отменить» в уведомлении");return}
  if(busyRefuse(id))return;
  askConfirm("Удалить хранилище",`<p>${i18n("Консоль удалит хранилище «{a}» и все его тома.").replace("{a}",()=>escHtml(locName(a)))} ${i18n("Томов:")} ${archVols(a).length}.</p>${delFilesHtml(archObjectFiles(a),keepFilesOpt(a))}`,
    (n?`${i18n("Перестанут писать камер:")} ${n}. ${i18n("Камеры останутся в системе, в разделе «Без записи».")} `:"")+i18n("После подтверждения консоль покажет отсчёт и кнопку «Отменить»."),
    "Удалить",()=>{const keep=delFilesKeep();scheduleDelete([id],{label:`«${locName(a)}»`,commit:()=>{
      // Камеры, что писали сюда, сервер переводит на следующее хранилище или выключает им запись
      API.del(`/units/${id}${delFilesQuery(keep)}`,hwVer.get(id)).then(()=>hwReload()).then(()=>{
      if(sel===id){const to=a.server||a.domain||sel;tabSet(tabOpen(find(to)?.n));selSet(to)}
      open.delete(id);setD(false);treeMatchCache.clear();searchMatchCache.clear();
      toast(delFilesToast(a,keep,"Хранилище удалено"));
      paint();
      }).catch(e=>toast(problemText(e)));
    }})},{html:true,typeCount:1});
}
// Камера под сервером пишет только на этот сервер: в его хранилища или в
// сетевые хранилища домена. Хранилище другого сервера её туда не переносит.
// Камера без сервера (без записи или на сетевом хранилище) выбирает любое.
function archReach(n){
  // Камеру размещает система: выбор архива зависит только от вида, а не от сервера
  if(!serverPinned(n))return arch;
  const s=cameraTreeServer(n.id);
  return s?[...serverArchives(s.id),...domainArchives(SERVER_DOMAIN[s.id])]:arch;
}
// Основным: вид, где камера пишет постоянно; резерв, карта сервера и инциденты основными не бывают
function archChoicesFor(n){return archReach(n).filter(archMainOk)}
function archRowChoices(n){return archReach(n).filter(archRowOk)}
function archForeignReason(n,a){
  if(!a||archChoicesFor(n).includes(a))return null;
  const s=cameraTreeServer(n.id);
  return`${i18n("камера на сервере")} «${locName(s)}» — ${i18n("хранилище другого сервера недоступно")}`;
}
function archChoicesNote(n){
  const s=cameraTreeServer(n.id);
  return s?`<p class="sub">${i18n(handOf(n,"ipsrv")?"Регистратор на сервере":"Камера на сервере")} <b>${escHtml(locName(s))}</b>: ${i18n("можно выбрать хранилища этого сервера и сетевые хранилища домена.")}</p>`:"";
}
// Хранилища камеры списком: у каждой строки своё хранилище, поток и режим.
// Первая строка — основное хранилище, через него камера получает сервер.
// Откуда строка может забирать: встроенное хранилище или другой архив этой камеры, вид с replicaSource.
// Источник, который сам забирает у этой строки, не предлагается: это был бы цикл
function replicaReaches(list,from,to){
  const seen=new Set();
  for(let at=from;at&&!seen.has(at);at=list.find(y=>y.arch===at&&y.rec==="replica")?.replicaFrom){if(at===to)return true;seen.add(at)}
  return false;
}
function replicaSources(n,x){
  const list=camArchs(n),out=recEdge(n)?[{id:"",name:i18n("Встроенное хранилище")}]:[];
  list.forEach(o=>{
    const a=archById(o.arch);
    if(o.arch!==x.arch&&a&&archSpec(a).replicaSource&&!replicaReaches(list,o.arch,x.arch))out.push({id:o.arch,name:locName(a)});
  });
  return out;
}
// Поток строки replica: со встроенного — основной, из архива — поток источника
function replicaStream(n,x,list){
  const main=camStreams(n)[0]?.id;
  if(!x.replicaFrom)return main;
  const src=(list||camArchs(n)).find(o=>o.arch===x.replicaFrom);
  return src?(src.stream||main):x.stream||main;
}
// Строка стала replica или её источник изменился: источник и поток приводятся к тому, что можно
function camReplicaSync(n){
  const off=n.arch?1:0,rowOf=i=>off&&i===0?n:(n.archx||[])[i-off];
  if(camArchs(n).some(x=>x.rec==="sched")){if(!n.recordScheduleId&&recSchedules()[0])n.recordScheduleId=recSchedules()[0].id}else delete n.recordScheduleId;
  camArchs(n).forEach((x,i)=>{
    const row=rowOf(i);if(!row)return;
    if(x.rec!=="replica"){delete row.replicaFrom;delete row.replicaOnDemand;return}
    const can=replicaSources(n,x);
    if(can.length&&!can.some(s=>s.id===(x.replicaFrom||""))&&(!x.replicaFrom||archById(x.replicaFrom))){if(can[0].id)row.replicaFrom=can[0].id;else delete row.replicaFrom}
    if(row.replicaFrom===null)delete row.replicaFrom;
    if(!row.replicaFrom)delete row.replicaOnDemand;
  });
  camArchs(n).forEach((x,i)=>{
    const row=rowOf(i);if(!row||x.rec!=="replica")return;
    const need=replicaStream(n,x);
    if((row.stream||camStreams(n)[0]?.id)!==need)row.stream=need;
  });
}
// Расписания записи: те, что заведены отдельно, а не принадлежат правилу или окну
function recSchedules(){return SCHEDS.filter(s=>!s.own)}
// Список расписаний записи: как окно обновления в настройках роутера — выбирают готовое расписание по имени
function recSchedHtml(n){
  return`<select aria-label="${i18n("Расписание записи")}" data-tip="${escHtml(schById(n.recordScheduleId||"")?.name||"")}" ${onEv("change",["camRecSchedPick",`${n.id}`,onEv.value])}>${n.recordScheduleId&&schById(n.recordScheduleId)?"":`<option value="" selected disabled>${i18n("Выбрать расписание…")}</option>`}${recSchedules().map(s=>`<option value="${escHtml(s.id)}" ${s.id===n.recordScheduleId?"selected":""}>${escHtml(s.name)}</option>`).join("")}${can("createSchedule")?`<option value="__new">${i18n("Новое расписание…")}</option>`:""}</select>`;
}
// Выбор расписания записи; «Новое расписание…» открывает редактор расписания на месте, новое сразу выбрано
function camRecSchedPick(id,v){
  const n=find(id)?.n;if(!n)return;
  if(v!=="__new"){camRecSet(id,"recordScheduleId",v);return}
  const d=schBlank({name:`${i18n("Запись")} — ${locName(n)}`});
  schDlgOpen(d.id,{draft:d,isNew:true,onSave:sid=>{const m=find(id)?.n;if(m){m.recordScheduleId=sid;setD(true)}paint()}});paint();
}
function recMicHtml(n){
  const mics=(n.devices||[]).filter(d=>handOf(d,"mic"));
  if(!mics.length)return"";
  return`<div data-rec-mic${pfa(n,"audioDeviceId")}><label>${i18n("Микрофон записи")}</label><select ${onEv("change",["camRecSet",`${n.id}`,"audioDeviceId",onEv.value])}><option value="">${i18n("Первый микрофон")}</option>${mics.map(m=>`<option value="${escHtml(m.id)}" ${m.id===n.audioDeviceId?"selected":""}>${escHtml(locName(m))}</option>`).join("")}</select></div>`;
}
function camRecSet(id,k,v){const n=find(id)?.n;if(!n)return;if(v)n[k]=v;else delete n[k];setD(true);paint()}
// Обход архива устройства и скан отрезка записи: задачи камеры, карточки на вкладке «Архив»
let rw={deviceId:null,watches:[],scans:[]},rwEd=null;
function rwLoad(id){
  const get=(op,path)=>can(op)?API.get(path,{deviceId:id}).then(r=>r.items):Promise.resolve([]);
  return Promise.all([get("listArchiveWatches","/archive-watches"),get("listArchiveScans","/archive-scans")]).then(([watches,scans])=>{
    if(rw.deviceId!==id)return;
    rw.watches=watches;rw.scans=scans;rw.loaded=true;
    if(app==="hw"&&sel===id&&tab==="rec"&&!cardDraft)gear();
  }).catch(e=>toast(problemText(e)));
}
function rwReload(){if(rw.deviceId)rwLoad(rw.deviceId)}
function rwOpen(n){if(rw.deviceId!==n.id){rw={deviceId:n.id,watches:[],scans:[]};rwLoad(n.id)}}
function detKindRu(k){return i18n(DET_KIND_RU[k]||k)}
function rwMaskOpts(n,cur){
  const dets=camDetectors(n).filter(d=>d.zone);
  return`<option value="">${i18n("Без маски")}</option>${cur&&!dets.some(d=>JSON.stringify(d.zone)===JSON.stringify(cur))?`<option value="__keep" selected>${i18n("Своя маска")}</option>`:""}${dets.map(d=>`<option value="${d.id}" ${JSON.stringify(d.zone)===JSON.stringify(cur)?"selected":""}>${i18n("Зона детектора")} «${escHtml(locName(d))}»</option>`).join("")}`;
}
function rwArchOpts(n,cur,all){
  return camArchs(n).map(x=>archById(x.arch)).filter(Boolean).map(a=>`<option value="${a.id}" ${a.id===cur?"selected":""}>${escHtml(locName(a))}</option>`).join("");
}
function rwSel(k,opts){return`<select data-rw="${k}" ${onEv("change",["rwSet",`${k}`,onEv.value])}>${opts}</select>`}
function rwInp(k,type,v){return`<input type="${type}" data-rw="${k}" value="${escHtml(v??"")}" ${onEv("change",["rwSet",`${k}`,onEv.value])}>`}
function rwFld(l,body){return`<div><label>${i18n(l)}</label>${body}</div>`}
function rwSet(k,v){
  if(!rwEd)return;
  if(k==="mask"){if(v!=="__keep"){const d=camDetectors(find(rwEd.deviceId).n).find(x=>x.id===v);rwEd.mask=d?d.zone:null}}
  else rwEd[k]=["preSec","postSec","joinSec"].includes(k)?Math.max(0,Math.min(600,Number(v)||0)):v;
  rwModal();
}
function rwChip(k,x){if(rwEd){rwEd[k]=listToggled(rwEd[k],x);rwModal()}}
const RW_START={now:"С этого момента",earliest:"С самой ранней записи в архиве устройства"},RW_KEEP={none:"Только события",hits:"Минуты вокруг находок"};
function rwOpt(map,cur){return Object.entries(map).map(([v,l])=>`<option value="${v}" ${v===cur?"selected":""}>${i18n(l)}</option>`).join("")}
function rwKinds(cur){return refDetKinds.map(k=>`<option value="${k}" ${k===cur?"selected":""}>${escHtml(detKindRu(k))}</option>`).join("")}
function rwCommon(n){
  return rwFld("Маска",rwSel("mask",rwMaskOpts(n,rwEd.mask)))+rwFld("Настройки детектора",rwInp("params","text",rwEd.params))+
    `<div class="full">${rwFld("Тревожные виды",chipsHtml(refEvents,rwEd.alarms,"rwChip","alarms"))}</div><div class="full">${rwFld("Метки серверов",chipsHtml(refLabels,rwEd.labels,"rwChip","labels"))}</div>`;
}
function rwModal(){
  const e=rwEd,n=find(e.deviceId)?.n;if(!n)return;
  const foot=`<button type="button" class="btn" ${onEv("click",["rwClose"])}>${i18n("Отмена")}</button><span class="tfoot-gap"></span><button type="button" class="btn pri" id="rwSave" ${onEv("click",["rwSave"])}>${i18n(e.id?"Сохранить":e.what==="scan"?"Запустить":"Завести")}</button>`;
  if(e.what==="watch")openBulkModal(i18n("Обход архива устройства"),`<div class="g">
    ${e.id?fldRo("Вид детектора",detKindRu(e.detectorKind)):rwFld("Вид детектора",rwSel("detectorKind",rwKinds(e.detectorKind)))}
    ${rwFld("Начало обхода",rwSel("start",rwOpt(RW_START,e.start)))}${rwFld("Сохранять",rwSel("keep",rwOpt(RW_KEEP,e.keep)))}
    ${e.keep==="hits"?rwFld("Запись для найденного",rwSel("archiveId",rwArchOpts(n,e.archiveId))):""}
    ${rwFld("Секунд до",rwInp("preSec","number",e.preSec))}${rwFld("Секунд после",rwInp("postSec","number",e.postSec))}${rwFld("Склеивать ближе, с",rwInp("joinSec","number",e.joinSec))}
    ${rwCommon(n)}</div>`,foot,"bbox-wide");
  else openBulkModal(i18n("Скан архива"),`<div class="g">
    ${rwFld("Архив",rwSel("archiveId",rwArchOpts(n,e.archiveId)))}${rwFld("Вид детектора",rwSel("detectorKind",rwKinds(e.detectorKind)))}
    ${rwFld("С",rwInp("from","datetime-local",e.from))}${rwFld("По",rwInp("to","datetime-local",e.to))}
    ${rwCommon(n)}</div>`,foot,"bbox-wide");
}
function rwClose(){rwEd=null;closeBulkModal()}
function rwWatchEdit(id,wid){
  const n=find(id)?.n,w=rw.watches.find(x=>x.id===wid);
  rwEd=w?{...w,what:"watch"}:{what:"watch",deviceId:id,detectorKind:refDetKinds[0],start:"now",keep:"none",archiveId:null,preSec:5,postSec:5,joinSec:30,params:"",mask:null,alarms:[],labels:[]};
  if(!rwEd.archiveId&&n?.arch)rwEd.archiveId=n.arch;
  rwModal();
}
function rwScanNew(id){
  const n=find(id)?.n;
  const fmt=d=>new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
  const to=new Date();
  rwEd={what:"scan",deviceId:id,archiveId:n?.arch||camArchs(n)[0]?.arch||null,detectorKind:refDetKinds[0],from:fmt(new Date(to-3600000)),to:fmt(to),params:"",mask:null,alarms:[],labels:[]};
  rwModal();
}
function rwSave(){
  const e=rwEd;if(!e)return;
  const job={alarms:e.alarms,labels:e.labels,...(e.params?{params:e.params}:{}),...(e.mask?{mask:e.mask}:{})};
  const iso=v=>new Date(v).toISOString().replace(/\.\d+Z$/,"Z");
  const done=()=>{rwClose();return rwLoad(e.deviceId)},fail=x=>{if(x?.status===403&&e.id){rwClose();return rwFail(e.deviceId)(x)}toast(problemText(x))};
  if(e.what==="scan")return API.post("/archive-scans",{deviceId:e.deviceId,archiveId:e.archiveId,detectorKind:e.detectorKind,from:iso(e.from),to:iso(e.to),...job}).then(done).catch(fail);
  const body={start:e.start,keep:e.keep,archiveId:e.keep==="hits"?e.archiveId:null,preSec:e.preSec,postSec:e.postSec,joinSec:e.joinSec,...job};
  return(e.id?API.patch(`/archive-watches/${e.id}`,body,e.version):API.post("/archive-watches",{deviceId:e.deviceId,detectorKind:e.detectorKind,...body})).then(done).catch(fail);
}
// Правка и снятие — право admin на камеру, признака в контракте нет: 403 приходит отказом, список перечитывается
function rwFail(id){return e=>{toast(e?.status===403?i18n("Изменить и снять может администратор камеры"):problemText(e));return rwLoad(id)}}
function rwWatchToggle(id){const w=rw.watches.find(x=>x.id===id);if(w)API.patch(`/archive-watches/${id}`,{enabled:!w.enabled},w.version).then(()=>rwLoad(w.deviceId)).catch(rwFail(w.deviceId))}
function rwWatchDel(id){
  const w=rw.watches.find(x=>x.id===id);if(!w)return;
  askConfirm("Снять обход?",`${i18n("Обход")}: ${detKindRu(w.detectorKind)}.`,i18n("Найденное раньше останется."),"Снять",()=>API.del(`/archive-watches/${id}`,w.version).then(()=>rwLoad(w.deviceId)).catch(rwFail(w.deviceId)),{rawMsg:true});
}
function rwScanDel(id){const x=rw.scans.find(y=>y.id===id);if(x)API.del(`/archive-scans/${id}`).then(()=>rwLoad(x.deviceId)).catch(rwFail(x.deviceId))}
function rwCardsHtml(n){
  if(n.archiveJobs===false)return card("Скан и обход",`<p class="sub" data-rw-off>${i18n("Скан и обход недоступны. Записи этой камеры хранятся в другом кластере")}</p>`);
  rwOpen(n);
  const out=[];
  if(can("listArchiveWatches")&&recEdge(n))out.push(card("Обход архива устройства",`<p class="sub">${i18n("Детектор всё время проверяет архив устройства, без потока на сервер.")}</p>${rw.watches.length?`<table class="ca-tbl"><thead><tr><th>${i18n("Детектор")}</th><th>${i18n("Дошёл до")}</th><th>${i18n("Сохраняет")}</th><th></th></tr></thead><tbody>${rw.watches.map(w=>`<tr data-watch="${w.id}"><td>${escHtml(detKindRu(w.detectorKind))}</td><td>${w.through?escHtml(clockText(w.through,false)):"—"}${w.overrunSec?`<div class="bk-hint">${i18n("устройство стёрло раньше")}: ${escHtml(lagText(w.overrunSec))}</div>`:""}</td><td>${i18n(RW_KEEP[w.keep]||w.keep)}${w.archiveId?`<div class="bk-hint">${escHtml(locName(archById(w.archiveId)||{name:""}))}</div>`:""}</td><td class="ca-x"><div class="sw ${w.enabled?"on":""}" data-needs="patchArchiveWatch" ${onEv("click",["rwWatchToggle",`${w.id}`])}></div> <button type="button" class="btn s" ${onEv("click",["rwWatchEdit",`${n.id}`,`${w.id}`])}>${i18n("Изменить")}</button> <button type="button" class="btn s" data-needs="deleteArchiveWatch" ${onEv("click",["rwWatchDel",`${w.id}`])}>${i18n("Снять")}</button></td></tr>`).join("")}</tbody></table>`:""}`,
    `<button type="button" class="btn s" data-needs="createArchiveWatch" data-watch-add ${onEv("click",["rwWatchEdit",`${n.id}`,""])}>${lu("plus")}${i18n("Обход")}</button>`));
  if(can("listArchiveScans")&&camArchs(n).length)out.push(card("Скан архива",`<p class="sub">${i18n("Детектор проверяет отрезок записи. Итог появится, когда задача закончится.")}</p>${rw.scans.length?`<table class="ca-tbl"><thead><tr><th>${i18n("Детектор")}</th><th>${i18n("Отрезок")}</th><th>${i18n("Итог")}</th><th></th></tr></thead><tbody>${rw.scans.map(x=>`<tr data-scan="${x.id}"><td>${escHtml(detKindRu(x.detectorKind))}</td><td>${escHtml(clockText(x.from,false))} – ${escHtml(clockText(x.to,false))}</td><td>${x.result?`${i18n(x.result.end==="done"?"готово":"не вышло")}: ${i18n("событий")} ${x.result.events}, ${Math.round(x.result.covered/x.result.asked*100)||0}%${x.result.why?` · ${escHtml(x.result.why)}`:""}`:i18n("идёт")}</td><td class="ca-x"><button type="button" class="btn s" data-needs="deleteArchiveScan" ${onEv("click",["rwScanDel",`${x.id}`])}>${i18n(x.result?"Убрать":"Отменить")}</button></td></tr>`).join("")}</tbody></table>`:""}`,
    `<button type="button" class="btn s" data-needs="createArchiveScan" data-scan-add ${onEv("click",["rwScanNew",`${n.id}`])}>${lu("plus")}${i18n("Скан")}</button>`));
  return out.join("");
}
function replicaSrcHtml(n,x,i){
  if(x.rec!=="replica")return"";
  const can=replicaSources(n,x),gone=x.replicaFrom&&!can.some(s=>s.id===x.replicaFrom);
  return`<div class="ca-src" data-replica-src${x.main?pfa(n,"replicaFrom"):""}><label>${i18n("Откуда забирать")}</label><select ${onEv("change",["camArchRowSet",`${n.id}`,i,"replicaFrom",onEv.value])}>${gone?`<option value="${escHtml(x.replicaFrom)}" selected>${i18n("источник снят")}</option>`:""}${can.map(s=>`<option value="${escHtml(s.id)}" ${s.id===(x.replicaFrom||"")?"selected":""}>${escHtml(s.name)}</option>`).join("")}</select></div>${replicaWhenHtml(n,x,i)}`;
}

// ── Репликация архивов: когда забирать и лицензия ──
// Лицензия «Репликация архивов» (строка archiveReplication в GET /licenses?domainId=, как у детекторов — licOwnEnsure): строки нет или
// не прочли — проверки нет; свободных нет — режим «Репликация» нельзя выбрать. Камера, у которой реплика уже сохранена, лицензию занимает:
// её строки остаются как есть
function repLicOff(n){
  const dom=nodeDomainId(n);
  if(!dom||!can("listLicenses"))return false;
  const base=repBaseSnap(n);
  if(base&&camArchs(base).some(o=>o.rec==="replica"))return false;
  licOwnEnsure(dom);
  const r=licOwn[dom]?.archiveReplication;
  return!!r&&r.cap!=null&&r.used>=r.cap&&r.total<=r.owners.length&&!r.owners.includes(n.id);
}
// Одна заметка под таблицей хранилищ: лицензии нет, а строка могла бы стать репликой
function repLicNoteHtml(n){
  if(!repLicOff(n)||!camArchs(n).some(x=>!x.ro&&replicaSources(n,x).length))return"";
  const go=licPageOn()?` <button type="button" class="lk lk-act" ${onEv("click",["camRepLicGo",`${n.id}`])}>${i18n("Открыть лицензии")}</button>`:"";
  return`<div class="bk-hint" data-rep-lic-no>${i18n("Нет лицензии на репликацию архивов.")}${go}</div>`;
}
function camRepLicGo(id){
  const n=find(id)?.n;if(!n)return;
  licGoAll(nodeDomainId(n));
  if(licPageOn())accFlash(()=>[...document.querySelectorAll('#main .hd h1, [data-go="opt:lic"]')]);
}
// Строка камеры в этом режиме уже была на сервере? Тогда смена «Когда забирать» удалит записи прошлого периода (Axxon One)
function repBaseSnap(n){return cardBase&&cardBase.id===n.id?cardBase.snap:TAB_DRAFT.get(n.id)?.base.snap}
// Та же строка в сохранённом виде камеры: основная — по признаку main, дополнительная — по хранилищу
function repBaseRow(n,x){const base=repBaseSnap(n);return base&&camArchs(base).find(o=>x.main?o.main:!o.main&&o.arch===x.arch)}
function repWhenChanged(n,x){
  const was=repBaseRow(n,x);
  return!!was&&was.rec==="replica"&&!!was.replicaOnDemand!==!!x.replicaOnDemand;
}
function replicaWhenHtml(n,x,i){
  // Со встроенного хранилища «По запросу» задаёт само хранилище (replication.mode на его вкладке): сервер поле строки не учитывает
  if(!x.replicaFrom)return`<div class="bk-hint" data-replica-when-edge>${i18n("Источник — встроенное хранилище. Когда забирать записи, задают на его вкладке «Репликация».")}</div>`;
  const od=!!x.replicaOnDemand;
  const sel=`<div class="ca-src" data-replica-when${x.main?pfa(n,"replicaOnDemand"):""}><label>${i18n("Когда забирать")}</label><select ${onEv("change",["camArchRowSet",`${n.id}`,i,"replicaOnDemand",onEv.value])}><option value="0" ${od?"":"selected"}>${i18n("Всегда")}</option><option value="1" ${od?"selected":""}>${i18n("По запросу")}</option></select></div>`;
  if(!od&&!repWhenChanged(n,x))return sel;
  const warn=repWhenChanged(n,x)?`<div class="nt bk-warn" data-replica-when-warn>${lu("triangle-alert")} ${i18n("После смены режима сервер удалит записи прошлого периода в этом хранилище.")}</div>`:"";
  if(!od)return sel+warn;
  const pull=`<button type="button" class="btn s" data-replica-pull ${onEv("click",["camPullAsk",`${n.id}`,i])}>${i18n("Забрать период…")}</button>`;
  return sel+`<div class="bk-hint">${i18n("Сервер забирает записи только по правилу или по кнопке «Забрать период».")}</div>${pull}${warn}`;
}
// «Забрать период…» у строки «По запросу»: команда replicateFrom хранилища строки, источник — другое хранилище камеры
function camPullAsk(id,i){
  const n=find(id)?.n,x=n&&camArchs(n)[i];if(!x||!x.replicaFrom)return;
  const pad=v=>String(v).padStart(2,"0"),at=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
  const to=new Date();to.setMinutes(0,0,0);const from=new Date(+to-3600e3);
  askConfirm("Забрать период",`<p>${i18n("Сервер заберёт записи камеры из хранилища «{from}» в хранилище «{to}».").replace("{from}",escHtml(locName(archById(x.replicaFrom)||{name:x.replicaFrom}))).replace("{to}",escHtml(locName(archById(x.arch)||{name:x.arch})))}</p>
    <div class="er-pull"><label for="cpFrom">${i18n("С")}</label><input id="cpFrom" type="datetime-local" value="${at(from)}"><label for="cpTo">${i18n("По")}</label><input id="cpTo" type="datetime-local" value="${at(to)}"></div>`,
    "","Забрать",()=>camPull(id,x.arch,x.replicaFrom,document.getElementById("cpFrom")?.value,document.getElementById("cpTo")?.value),{html:true});
}
// Команда replicateFrom хранилища строки, как «Забрать период» встроенного хранилища (edgePull): запрос, итог — уведомлением
let camPullBusy=false;
async function camPull(id,target,source,from,to){
  const a=Date.parse(from),b=Date.parse(to);
  if(!(b>a)){toast(i18n("Конец периода должен быть позже начала."));return}
  if(camPullBusy)return;
  camPullBusy=true;
  try{
    const r=await API.post(`/units/${target}/actions/replicateFrom`,{idempotencyKey:opKey(),params:{sourceId:source,cameraIds:[id],from:new Date(a).toISOString(),to:new Date(b).toISOString()}});
    const res=r?.result||{};
    toast(res.state!=="failed"?`${i18n("Сервер забрал период. Камер:")} ${res.cameras??1}.`:res.reason==="no_link"?i18n("Сервер не забрал период: нет связи между серверами."):`${i18n("Сервер не забрал период.")}${res.reason?` ${res.reason}`:""}`);
  }catch(e){toast(problemText(e))}
  finally{camPullBusy=false}
}
// Срок, наименьшая глубина и предзапись — свои у каждой записи (как prerecord_sec привязки в Axxon One).
// Пустой срок — как у хранилища; пустая предзапись дополнительной строки — как у камеры (основного хранилища).
// replica забирает готовые записи, поэтому предзаписи у неё нет
// Правило 2 версии профиля: у основной записи (x.main) срок, глубина и предзапись — поля камеры
const REC_ROW_F={retentionDays:"retentionDays",minDepthDays:"minDepthDays",pre:"preRecordSec"};
// Срок записи: пояснение по Axxon One — 0 снимает ограничение, заполненное хранилище перезаписывает старое, новый срок — только для новых записей
const RETENTION_TIP="0 — без ограничения. Когда хранилище заполнено, сервер записывает новые записи поверх самых старых. Новый срок действует только на новые записи.";
function recDepthHtml(n,x,i,a){
  const inp=(l,k,ph,tip="")=>`<div${x.main&&REC_ROW_F[k]?pfa(n,REC_ROW_F[k]):""}><label>${i18n(l)}</label><input type="number" min="0" value="${x[k]??""}" placeholder="${escHtml(ph)}" ${tip?`data-tip="${escHtml(i18n(tip))}"`:""} data-rec-field="${k}" ${onEv("change",["camArchRowSet",`${n.id}`,i,k,onEv.value])}></div>`;
  const pre=x.rec==="replica"?"":x.main?inp("Предзапись, с","pre","5")
    :inp("Предзапись, с","pre",String(n.pre??5),`${i18n("Если поле пустое, хранилище берёт предзапись основного хранилища:")} ${n.pre??5} ${i18n("с")}`);
  return`<div class="ca-depth" data-rec-depth>${inp("Срок, дней","retentionDays",a?String(a.days):"")}${inp("Глубина не меньше, дней","minDepthDays","")}${pre}</div>`;
}
function archDaysText(a,x){const d=x.retentionDays??a?.days;return d?d+" "+i18n("дн."):i18n("без ограничения")}
// Хранилища и запись одной карточкой. Предзапись — в строке хранилища; rest — общие настройки записи камеры (микрофон, заметки)
function camArchsCardHtml(n,rest=""){
  const list=camArchs(n),used=new Set(list.map(x=>x.arch));
  const free=(n.arch?archRowChoices(n):archChoicesFor(n)).filter(a=>!used.has(a.id));
  const rows=list.map((x,i)=>{
    const a=archById(x.arch),opts=(x.main?archChoicesFor(n):archRowChoices(n)).filter(o=>o.id===x.arch||!used.has(o.id));
    if(x.ro)return`<tr data-arch-ro="${x.arch}"><td>${escHtml(a?locName(a):x.arch)} · ${escHtml(a?archKindTag(a):"")}<div class="bk-hint">${i18n("работает со всеми камерами сервера. У камеры это значение можно только читать")}</div>${recStateHtml(x)}</td>
      <td>${escHtml(camStreams(n).find(s=>s.id===x.stream)?.name||x.stream||"")}</td><td>${escHtml(i18n(a&&archSpec(a).archiveModes.length?ARCH_MODE_RU[x.rec]||x.rec||"Авто":recordModeLabel(x.rec)))}</td><td></td></tr>`;
    const recOpts=(a?recModesOf(a):REC_MODES_ALL.slice(1)).filter(([v])=>x.main?v!=="backup":true),xv=x.rec;
    return`<tr><td><select ${onEv("change",["camArchRowSet",`${n.id}`,i,"arch",onEv.value])}>${opts.map(o=>`<option value="${o.id}" ${o.id===x.arch?"selected":""}>${escHtml(locName(o))} · ${escHtml(archKindTag(o))}</option>`).join("")}</select>
        ${x.main?`<div class="bk-hint ca-main">${i18n("основное")}${a&&!nodeFieldOff(n,"retentionDays")?` · ${archDaysText(a,x)}`:""}</div>`:`<div class="bk-hint">${a?archDaysText(a,x):""}</div>${chipsHtml(refLabels,x.labels,"camArchRowLabel",`${n.id}`,i)}`}${replicaSrcHtml(n,x,i)}${recDepthHtml(n,x,i,a)}${recStateHtml(x.main?recStateOwn(n,x):x)}</td>
      <td class="ca-fit" data-l="${i18n("Поток")}"${x.main?pfa(n,"stream"):""}><select data-tip="${escHtml(camStreams(n).find(s=>s.id===(x.stream||camStreams(n)[0].id))?.name||"")}" ${onEv("change",["camArchRowSet",`${n.id}`,i,"stream",onEv.value])}>${camStreams(n).filter(s=>x.rec!=="replica"||s.id===replicaStream(n,x,list)).map(s=>`<option value="${escHtml(s.id)}" ${s.id===(x.stream||camStreams(n)[0].id)?"selected":""}>${escHtml(s.name)}</option>`).join("")}</select></td>
      <td class="ca-fit" data-l="${i18n("Режим записи")}"${x.main?pfa(n,"recordMode"):""}><select data-tip="${escHtml(i18n(recordModeLabel(xv)))}" ${onEv("change",["camArchRowSet",`${n.id}`,i,"rec",onEv.value])}>${recOpts.map(([v,l])=>`<option value="${v}" ${xv===v?"selected":""} ${(v==="replica"&&(!replicaSources(n,x).length||repLicOff(n)&&xv!=="replica"))||(v==="sched"&&!recSchedules().length&&!can("createSchedule"))?"disabled":""}>${i18n(l)}</option>`).join("")}${x.rec==="none"?`<option value="none" selected>${i18n("Нет")}</option>`:""}</select></td>
      <td class="ca-x"><button type="button" class="btn s ca-more" data-tip="${i18n("Ещё")}" aria-label="${escHtml(`${i18n("Ещё")} · ${a?locName(a):x.arch}`)}" aria-haspopup="menu" ${onEv("click",["camArchRowMenu",onEv.el,`${n.id}`,i])}>${lu("ellipsis-vertical",14)}</button></td></tr>${x.main&&nodeFieldOff(n,"recordMode")?"":camRecWhenHtml(n,x)}`;
  }).join("");
  const add=free.length?`<select class="ca-add" ${onEv("change",onEv.ifValue,["camArchRowAdd",n.id,onEv.value])}><option value="">＋ ${i18n("Привязать к хранилищу")}…</option>${free.map(a=>`<option value="${a.id}">${escHtml(locName(a))} · ${escHtml(archKindTag(a))}</option>`).join("")}</select>`
    :`<span class="sub">${i18n(list.length?"Других доступных хранилищ нет":"Доступных хранилищ нет")}</span>`;
  return card("Хранилища и запись",`${list.length?`<div class="ca-wrap"><table class="ca-tbl"><thead><tr><th>${i18n("Хранилище")}</th><th>${i18n("Поток")}</th><th>${i18n("Режим записи")}</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>${repLicNoteHtml(n)}${list.some(x=>!x.ro)?`<div class="bk-hint" data-rec-ret-hint>${i18n(RETENTION_TIP)}</div>`:""}`
      :`<div class="nt">${i18n("Камера не привязана к хранилищу, поэтому запись не идёт.")}</div>`}
    <div class="ca-foot">${add}</div>${archChoicesNote(n)}${rest?`<div class="ca-set" data-rec-set><div class="ca-set-h">${i18n("Настройки записи")}</div>${rest}</div>`:""}`,`<span class="sub" style="font-weight:400">${list.length}</span>`);
}
function camArchRowAdd(id,aid){
  const f=find(id);if(!f)return;
  camAddArch(f.n,aid);
  treeMatchCache.clear();searchMatchCache.clear();setD(true);paint();
  toast(`${i18n("Камера привязана к хранилищу")} «${locName(archById(aid))}»`);
}
// «Отвязать» — редкое действие: оно спрятано в меню «Ещё» строки и требует подтверждения
function camArchRowMenu(el,id,i){
  accMenuOpen(el,`<button type="button" class="mi danger" data-ca-unbind ${onEv("click",["accMenuClose"],["camArchRowAsk",`${id}`,i])}>${i18n("Отвязать от хранилища")}…</button>`);
}
function camArchRowAsk(id,i){
  const n=find(id)?.n;if(!n)return;
  const list=camArchs(n),x=list[i];if(!x)return;
  const a=archById(x.arch),an=`«${a?locName(a):x.arch}»`,nm=y=>`«${locName(archById(y)||{name:y})}»`;
  // Текст — по состоянию после отвязки: то же camDropArch на копии
  const t={type:"camera",arch:n.arch,rec:n.rec,stream:n.stream,archx:(n.archx||[]).map(y=>({...y}))};camDropArch(t,x.arch);
  const after=camArchs(t),ro=after.find(y=>y.ro);
  const msg=`${i18n("Камера")} «${locName(n)}» ${i18n("перестанет записывать видео в хранилище")} ${an}. `+
    (t.arch?(x.main?`${i18n("Основным станет хранилище")} ${nm(t.arch)}.`:i18n("Запись в другие хранилища камеры продолжится."))
      :ro?`${i18n("Запись продолжится в хранилище")} ${nm(ro.arch)}: ${i18n("оно работает со всеми камерами сервера.")}`
      :after.length?i18n("Другие хранилища камеры пишут только при сбое основного, поэтому запись остановится."):i18n("Других хранилищ у камеры нет, поэтому запись остановится."));
  askConfirm("Отвязать от хранилища",msg,"Записи, которые уже есть в хранилище, останутся. Консоль отвяжет камеру, когда вы примените изменения.","Отвязать",()=>camArchRowDel(id,i),{rawMsg:true});
}
function camArchRowDel(id,i){
  const f=find(id);if(!f)return;
  const x=camArchs(f.n)[i];if(!x)return;
  camDropArch(f.n,x.arch);
  camReplicaSync(f.n);
  treeMatchCache.clear();searchMatchCache.clear();setD(true);paint();
}
function camArchRowSet(id,i,k,v){
  const f=find(id);if(!f)return;const n=f.n;
  const row=n.arch&&i===0?n:(n.archx||[])[i-(n.arch?1:0)];if(!row)return;
  const gapsWas=new Set(camRecGaps(n).map(g=>g.k));
  if(k==="replicaFrom"){if(v)row.replicaFrom=v;else delete row.replicaFrom}
  // Назад на «Всегда» — как в сохранённом виде: строки дополнительных записей уходят целиком (нет поля — «Всегда»), у основной
  // записи сервер держит старое значение, поэтому false нужен, только если там было true
  else if(k==="replicaOnDemand"){if(v==="1")row.replicaOnDemand=true;else if(row===n&&repBaseRow(n,{main:true})?.replicaOnDemand)row.replicaOnDemand=false;else delete row.replicaOnDemand}
  else if(k==="retentionDays"||k==="minDepthDays"){if(v==="")delete row[k];else row[k]=Math.max(0,Number(v)||0)}
  // Предзапись основного хранилища — preRecordSec камеры (row === n); пустая у дополнительной строки — как у камеры
  else if(k==="pre"){if(v==="")delete row.pre;else row.pre=Math.max(0,Number(v)||0)}   // пустое у камеры — null, как прежнее поле: сервер берёт умолчание
  else if(k==="rec")camRecModeSet(n,row,v);
  else row[k]=v;
  if(k==="arch"){
    if(row===n){pinCamServer(n);bindArchServer(n)}
    const modes=recModesOf(archById(v)).map(x=>x[0]).filter(m=>row!==n||m!=="backup");
    if(!modes.includes(row.rec))row.rec=modes[0]||"none";
  }
  camReplicaSync(n);
  if((k==="rec"||k==="arch")&&camRecGaps(n).some(g=>!gapsWas.has(g.k)))camRecFlashOn(n.id);   // моргает только новое предупреждение
  treeMatchCache.clear();searchMatchCache.clear();setD(true);paint();
}
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({addArchive,addVolume,anCheck,anGo,anNasPath,anPath,anPickFound,anPut,anSetEnc,anSrc,archNewCancel,avClose,
  avCreate,avNas,avNasPath,avPath,avPick,avSrc,avVol,camArchRowAdd,camArchRowAsk,camArchRowMenu,camArchRowSet,
  camPullAsk,camRecDetGo,camRecMotionFix,camRecRuleNew,camRecSchedPick,camRecSchOpen,camRecSet,camRepLicGo,
  createArchive,deleteArchive,deleteVolume,edgeArchBulk,edgeArchPickAll,edgeArchPickToggle,edgeOpen,edgeRulesGo,
  edgeStorage,eoFacet,eoFacetClear,eoFacetMore,eoRetry,nasPathLive,rwChip,rwClose,rwSave,rwScanDel,rwScanNew,rwSet,
  rwWatchDel,rwWatchEdit,rwWatchToggle,spCancel,spChoose,spField,spFieldKey,spKey,spNetIn,spOpen,spOpenRow,spQ,
  spRefresh,spRow,spServer,spType,spUp,volSet});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,detSelSet,dirtySet,i18n,ic,locName,lu,onEv,onFn,onListen,onReg,onStart,open,rule,searchMatchCache,sel,
  selSet,tab,tabSet,treeMatchCache,TYPE_PAUSE_MS,uiLang} from "./boot.js";
import {API,archNode,bytesText,can,cardCallOf,DET_KIND_RU,domains,GB,handCam,handOf,handScreen,hwApplyUnit,hwVer,
  kindAction,kindActionOn,KINDS,kindToCreate,nodeKind,profileKinds,servers,TB,unitAction,unitRec,unitsAll,unitsCreate,
  volNode} from "./data-kinds.js";
import {archServerTouched,hwEnsure,hwFullAll,hwReload,nodeFieldOff,pfa,pfw,problemKept,
  problemText} from "./schema-forms.js";
import {bridgeT} from "./subsystem-pages.js";
import {anMode,arch,ARCH_AUTO_HINT,ARCH_MODE_RU,archAddr,archById,archCameras,archDomainId,archKind,archKindDesc,
  archKindName,archKindTag,archMainOk,archModeOpts,archRowOk,archServer,archSpec,archVols,bindArchServer,camAddArch,
  camArchs,camDropArch,clockText,CLOUD_PROVIDERS,cloudLabel,diskFreeTb,diskUse,domainArchives,fmtTb,gbOf,kindOf,
  nodeDomainId,pinCamServer,refArchKinds,ruleActs,rules,scopedDomains,SERVER_DOMAIN,serverArchives,serverDisks,
  serverPinned,sizeTb,volById,volLabel,volLabelOf,volNum,volSizeMsg,volSizeProblem,volSizeStr,
  volUnit} from "./system-model.js";
import {archStorages,cam,cameraTreeServer,DET_TYPES,domainOf,find,hwIdxDrop,ipsrvOwnerNode,isUnallocated,path,
  refDetKinds,refEvents,refLabels,refStorage,ruleBody,ruleDrop,ruleHistLoad,ruleSave,serverById,srv,unallocDomainOf,
  walk,walkAll} from "./automation-server.js";
import {cardBase,cardClone,cardDraft,cardEnsureBase,draftFor,TAB_DRAFT,VOL_SRV_DIRTY,
  volSrvRefresh} from "./drafts.js";
import {hasNoSignal} from "./net-poll.js";
import {askConfirm,closeTreeCtx,escHtml,escLayerAdd,setD,toast} from "./nav-toasts.js";
import {fldRo,fs,goTab,hwFlashLanding,hwJumpFlashSet,pick,renderTree} from "./tree.js";
import {resetTreeSel} from "./tree-rows.js";
import {expandTo,revealPlan,revealSel} from "./tree-nav.js";
import {card} from "./export-template.js";
import {archSliceOpen} from "./tree-slices.js";
import {gear,tabOpen} from "./card-tabs.js";
import {plural} from "./pager.js";
import {listQ,listSearchHtml} from "./tables.js";
import {DRV_EDGE,drvEdgeMerged,drvGroupCardHtml,drvGroups,drvMain,drvVal,ipsReplaceOf} from "./devices.js";
import {camDetectors,detTitle,fl} from "./folders.js";
import {facetHit,facetRowsHtml} from "./detectors.js";
import {dcRuleServer,wzBarHtml,wzCancel,wzDrop,wzFootHtml,wzPaintBm,wzSave,wzStart} from "./detector-wizard.js";
import {camStreams,tlDate} from "./video.js";
import {chipsHtml,lagText,licGoAll,licPageOn,listToggled,recStateHtml,recStateOwn} from "./server-props.js";
import {actDeclared,ACTION_KINDS,refMake,refNodes,RULE_TPL,ruleClone,ruleGoRule,ruleIdxDrop,ruleMemo,ruleNewOpen,
  ruleNewStartDef,ruleNow,ruleOpen,rulePickList,rulePk,ruleRefField,rulesApplied,ruleSrvShort,ruleState,ruleStateName,
  ruleTplDeclared,startDeclared} from "./rules.js";
import {ruleGoApp,schBlank,schById,schDlgOpen,SCHEDS,schEmpty,schText} from "./schedules-modes.js";
import {ACC_ME,accFlash,accMenuOpen} from "./access-roles.js";
import {licOwn,licOwnEnsure} from "./system-pages.js";
import {REC_MODES_ALL,recModesOf} from "./found-filter.js";
import {paint} from "./paint.js";
import {busyRefuse} from "./shell.js";
import {closeBulkModal,openBulkModal} from "./bulk-ops.js";
import {DET_FLD,opKey,pendingDelHas,scheduleDelete,toastAction,volFieldToApi} from "./queue.js";
export {addArchive,addVolume,an,AN_STEPS,anArchive,anBarHtml,anBlock,anBlockKind,anBlockStep,anBlockVol,anCheck,
  anChrome,anDraft,anEndHtml,anFootHtml,anFoundDefault,anFoundHtml,anFoundOn,anGo,anNasList,anNasPath,anPath,
  anPickFound,anPickFoundQuiet,anPut,anReset,anServerField,anSet,anSetEnc,anSrc,archChoicesFor,archChoicesNote,
  archDaysText,archForeignReason,archiveToUnit,archLiveVols,archNewCancel,archObjectFiles,archReach,archRowChoices,
  autoRulesOn,av,avBlock,avClose,avCreate,avDefault,avFootHtml,avList,avNas,avNasPath,avOpen,avPaint,avPath,avPick,
  avSrc,avToPlan,avVol,CAM_REC_START,camArchRowAdd,camArchRowAsk,camArchRowDel,camArchRowMenu,camArchRowSet,
  camArchsCardHtml,camAutoDets,camIsMotionDet,camMotionDetEnsure,camPull,camPullAsk,camPullBusy,camRecActOk,
  camRecAddHtml,camRecAfterHtml,camRecDetGo,camRecEvOk,camRecFlash,camRecFlashOn,camRecGap,camRecGapHtml,camRecGaps,
  camRecHit,camRecModeSet,camRecMotionBind,camRecMotionDets,camRecMotionFix,camRecMotionRules,camRecRuleActs,
  camRecRuleBody,camRecRuleCreate,camRecRuleEnsure,camRecRuleList,camRecRuleName,camRecRuleNew,camRecRuleOk,
  camRecRulePlanRows,camRecRules,camRecRulesAfter,camRecRulesDrop,camRecRulesHtml,camRecSchedPick,camRecSchOpen,
  camRecSet,camRecWhenHtml,camReplicaSync,camRepLicGo,cardSteps,CLOUD_REGIONS,createArchive,deleteArchive,
  deleteVolume,delFilesHtml,delFilesKeep,delFilesQuery,delFilesToast,detKindRu,domainArchKinds,EDGE_RESULT,
  EDGE_RULE_TPL,EDGE_SKIP_OPTS,EDGE_STATE,EDGE_TYPES,edgeActHits,edgeArchBulk,edgeArchHtml,edgeArchPickAll,
  edgeArchPickToggle,edgeArchSel,edgeCams,edgeDays,edgeDaysText,edgeEvPend,edgeEvT,edgeFresh,edgeFreshAt,edgeGapText,
  edgeHm,edgeIsNvr,edgeLeftText,edgeLoad,edgeLoadAll,edgeLoadOwn,edgeLoadRepaint,edgeLoadSet,edgeOfServer,edgeOn,
  edgeOnEvent,edgeOpen,edgeOwnDone,edgeOwner,edgePatch,edgePeriphText,edgePull,edgeRefresh,edgeRep,edgeRepActs,
  edgeRepLabel,edgeRulesFor,edgeRulesGo,edgeRulesOn,edgeSkip,edgeSkipId,edgeStat,edgeStatChip,edgeStorage,
  edgeStorageCardHtml,edgeSummary,edgeTplOk,edgeType,edgeWord,EO_DIMS,EO_STATE,eoAbout,eoDetail,eoFacet,eoFacetClear,
  eoFacetMore,eoFilt,eoGapsUnknown,eoHtml,eoList,eoRepWord,eoRetry,eoRules,eoSel,eoSrv,eoState,FOUND_VOLS,
  foundAttachText,foundByPath,foundDropErrors,foundEntry,foundLoading,foundOf,foundOn,foundRepaint,foundWait,
  ipsrvCameras,isoDay,keepFilesOpt,NAS_PATH_RE,nasKey,nasPathBad,nasPathField,nasPathLive,nasPathProblem,nasTakenBy,
  nasTakenText,protoFirst,protoFound,protoFoundAll,protoFoundLabel,protoFoundNas,protoFoundNote,protoFoundRow,
  protoFoundWhat,protoLocalEntry,protoNasEntry,protoOtherSrv,protoPathHtml,protoPathLater,protoPathT,protoRecText,
  protoSrcHtml,protoVolOf,REC_ROW_F,recDepthHtml,recEdge,recMicHtml,recordModeLabel,recRuleOwn,recSchedHtml,
  recSchedules,renderArchNew,repBaseRow,repBaseSnap,replicaReaches,replicaSources,replicaSrcHtml,replicaStream,
  replicaWhenHtml,repLicNoteHtml,repLicOff,repWhenChanged,RETENTION_TIP,ruleStepsOn,rw,RW_KEEP,RW_START,rwArchOpts,
  rwCardsHtml,rwChip,rwClose,rwCommon,rwEd,rwFail,rwFld,rwInp,rwKinds,rwLoad,rwMaskOpts,rwModal,rwOpen,rwOpt,rwReload,
  rwSave,rwScanDel,rwScanNew,rwSel,rwSet,rwWatchDel,rwWatchEdit,rwWatchToggle,SP,SP_TYPES,spAbs,spAct,spBtn,spBytes,
  spCancel,spChoose,spClose,spDate,spErrText,spField,spFieldKey,spFocusBack,spHas,spInp,spInto,spIsNet,spJoin,spKey,
  spLoad,spNameOk,spNetEl,spNetIn,spOpen,spOpenNow,spOpenRow,spPaintAll,spPaintBar,spPaintField,spPaintFoot,
  spPaintHead,spPaintList,spPaintNet,spPaintSum,spParams,spParentOf,spQ,spQs,spQT,spRefresh,spRow,spRowHtml,spScroll,
  spSepOf,spServer,spServers,spSet,spShown,spSkeleton,spTarget,spTitle,spType,spUp,spValid,volApply,volDefaults,
  volDelWhy,volFieldsHtml,volRec,volSavedDisk,volSet,volSpec,volTmp,volToProps,volToUnit};
