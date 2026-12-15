// ── Правило детектора: признак и списки (пункт D9) ──
// Правило детектора — обычное правило: запускается по событию, событие одно, и в нём match.detector — этот детектор.
// Признак выводит консоль, сервер его не хранит. Правило можно открыть и в «Автоматизации»: это то же правило
function ruleIsDetRule(r){return!!r&&r.start==="event"&&r.when.length===1&&!!r.when[0].match?.detector}
// Правила детектора по порядку (order): первое — правило блока в карточке детектора, остальные — «Другие правила»
function ruleDetRulesOf(id){return rulesApplied().filter(r=>ruleIsDetRule(r)&&r.when[0].match.detector===id).sort((a,b)=>(a.order??0)-(b.order??0))}
function ruleOfDetector(id){return ruleDetRulesOf(id)[0]||null}
// События детектора в терминах правил: семейство с x-events — его события (sub unit, без событий — []); иначе — raTrig
function ruleDetTrigs(n){
  const ak=DET_KIND_CODE[n.kind]==="other"?n.analyticsKind:null,ev=ak?DET_AK_EV[ak]:null;
  if(ev)return ev.map(kind=>({sub:"unit",kind,match:{}}));
  return[{sub:"det",...raTrig(n)}];
}
// Правила детектора на камере: own — правило блока; det — оно и другие правила с детектором (событие с ним или с его видом
// на этой камере, условие, действие); cam — остальные правила камеры
// Правило ловит событие детектора своим событием: с этим детектором или с его видом (без match.detector)
function drlTrigHit(r,n){const trs=ruleDetTrigs(n);return r.when.some(t=>t.match?.detector?t.match.detector===n.id:trs.some(x=>x.kind===t.kind&&x.sub===(t.sub||"det")))}
function drlKindOnly(r,n){return!r.when.some(t=>t.match?.detector===n.id)&&drlTrigHit(r,n)}
function ruleDetUsers(n){
  const cam=find(n.id).p,own=ruleOfDetector(n.id),trs=ruleDetTrigs(n);
  const mine=t=>{
    const d=t?.match?.detector;if(d)return d===n.id;
    return!!t&&trs.some(x=>x.kind===t.kind&&x.sub===(t.sub||"det")&&matchKey(x.match)===matchKey(t.match))&&ruleRefCovers(t.ref,cam.id,triggerKind(t).devTypes);
  };
  const det=ruleUsesScan([n.id],mine).sort((a,b)=>(b.r===own)-(a.r===own)),seen=new Set(det.map(x=>x.r.id));
  return{own,det,cam:ruleUsesScan([cam.id]).filter(x=>!seen.has(x.r.id))};
}
// Подпись в строке списка «Автоматизации»: «детектор «Детектор движения»»
function ruleDetTagHtml(r){
  if(!ruleIsDetRule(r))return"";
  const f=find(r.when[0].match.detector),n=f?.n,t=n?`${i18n("детектор")} «${locName(n)}»`:i18n("детектор");
  const tip=n&&f.p?i18n("Детектор «{детектор}» камеры «{камера}»").replace("{детектор}",locName(n)).replace("{камера}",locName(f.p)):t;
  return`<span class="tag rl-det-tag" data-tip="${escHtml(tip)}">${escHtml(t)}</span>`;
}

// ── Правило детектора в карточке детектора (пункт D9) ──
// У прототипа нет своих новых файлов набора: код блока лежит здесь, в копии js/rules.js; при переносе — свой модуль js/det-rule.js
// Блок на вкладке «Автоматизация» карточки детектора: запись, тревога, когда работает, «только на охране», «Работает».
// Правило детектора — обычное правило с одним событием этого детектора (ruleIsDetRule, js/rules.js); блок берёт первое
// по порядку (ruleOfDetector). Блок — черновик карточки детектора: строка плана идёт после строк детектора (dwDiffRows),
// «Применить» — шаг очереди вместе с операцией детектора (dwApply), «Сбросить» возвращает блок к правилу с сервера
// (dwRevert). Блок меняет только свои части правила (drlParts); другие шаги, условия и поля правила остаются как есть
const drlDraft={};            // id детектора → черновик блока {rec, len, arch, alarm, sched, armed, on}
const drlBusy=new Set();    // детекторы, правило которых сейчас уходит на сервер
let drlIn="";               // у этого детектора поля записи только что появились: проявить их (правило «Поле, которое появляется, — без рывка»)
function drlCam(d){const p=find(d.id)?.p;return p&&handCam(p)?p:null}
// Событие правила: у правила — его событие; у нового — первое событие детектора, цель — камера детектора. null — событий нет
function drlTrigOf(d,r){
  if(r)return r.when[0];
  const cam=drlCam(d),t=ruleDetTrigs(d)[0];
  return cam&&t?{...t,ref:cam.id,match:{...t.match,detector:d.id}}:null;
}
// Части правила, которые правит блок (номера в then и cond, -1 — нет): запись и тревога с камерой из события или камерой
// детектора, первое условие «Время», условие «на охране» этой камеры. Запись «до события» блок не показывает: её правят в «Автоматизации»
function drlParts(r,cam){
  if(!r||!cam)return{rec:-1,al:-1,tm:-1,ar:-1};
  const own=a=>!a.ctl&&(a.ref==="$src"||a.ref===cam.id),cs=r.cond||[];
  return{rec:r.then.findIndex(a=>own(a)&&a.action==="record"&&(!a.dur||a.dur==="min"||a.dur==="event")),al:r.then.findIndex(a=>own(a)&&a.action==="alarm"),
    tm:cs.findIndex(c=>c.kind==="time"),ar:cs.findIndex(c=>c.kind==="armed"&&c.ref===cam.id&&c.val!==false)};
}
// «Пока идёт событие» — у события с концом, если справочник даёт такую длину (как dcRecHtml мастера)
function drlEvOk(t){const rf=ruleRefField(ACT_ADD,"dur");return!!t&&rf!==null&&!!triggerKind(t).ends&&(!rf||!rf.options?.length||rf.options.includes("event"))}
// Минуты записи — как в мастере (dcRecHtml), в пределах схемы команды record
function drlMins(len){
  const p=ACT_ADD.params?.properties?.minutes||{},lo=Math.max(1,p.minimum??1),hi=p.maximum??Infinity;
  return[...new Set([5,10,30,60,...(len==="event"?[]:[+len])])].filter(m=>m>=lo&&m<=hi||String(m)===len).sort((a,b)=>a-b);
}
// Модель блока из правила на сервере. Правила нет — пусто; длина записи — как у нового действия (ruleNewAct)
function drlSaved(d){
  const cam=drlCam(d),r=ruleOfDetector(d.id),p=drlParts(r,cam),a=p.rec>=0?r.then[p.rec]:null;
  return{rec:!!a,len:a?(a.dur==="event"?"event":String(a.minutes??drlMins("")[0])):drlEvOk(drlTrigOf(d,r))?"event":String(drlMins("").find(m=>m>=10)??drlMins("")[0]),
    arch:a?.archive||"",alarm:p.al>=0,sched:p.tm>=0?r.cond[p.tm].sched||"":"",armed:p.ar>=0,on:r?!!r.on:true};
}
function drlModel(d){return drlDraft[d.id]||drlSaved(d)}
// Сравнение без полей, которых блок не показывает: длины и архива без записи
function drlKey(m){return JSON.stringify([m.rec,m.rec?m.len:"",m.rec?m.arch:"",m.alarm,m.sched,m.armed,m.on])}
// Правило станет без действий: блок снял запись и тревогу, других шагов нет
function drlEmpty(r,cam,x){const p=drlParts(r,cam);return!x.rec&&!x.alarm&&r.then.every((a,i)=>i===p.rec||i===p.al)}
function drlName(d,x){
  const w=x.rec&&x.alarm?i18n("Запись и тревога").toLowerCase():i18n(x.rec?"запись":"тревога");
  return`${locName(d)} (${locName(drlCam(d))}) → ${w}`;
}
function drlLenText(len){return len==="event"?i18n("пока идёт событие"):`${len} ${i18n(plural(+len,"минута|минуты|минут"))}`}
// Коротко, что делает правило: «запись: пока идёт событие; тревога; только на охране» — для строк плана
function drlText(m){
  const t=[];
  if(m.rec)t.push(`${i18n("запись")}: ${drlLenText(m.len)}${m.arch?`, ${i18n("архив")} «${locName(archById(m.arch)||{name:m.arch})}»`:""}`);
  if(m.alarm)t.push(i18n("тревога"));
  if(m.sched)t.push(`${i18n("по расписанию")} «${schName(m.sched)}»`);
  if(m.armed)t.push(i18n("только на охране"));
  if(!m.on)t.push(i18n("выключено"));
  return t.join("; ")||i18n("нет действий");
}
// Строка плана карточки детектора: одна строка — один запрос (создать, изменить или удалить правило)
function drlRows(d){
  const x=drlDraft[d.id],cam=drlCam(d);if(!x||!cam)return[];
  const r=ruleOfDetector(d.id),s=drlSaved(d);
  if(!r)return x.rec||x.alarm?[{keys:["drule"],label:`${i18n("Создать правило")} «${drlName(d,x)}»`,fromT:"—",toT:drlText(x)}]:[];
  if(drlKey(x)===drlKey(s))return[];
  if(drlEmpty(r,cam,x))return[{keys:["drule"],label:`${i18n("Удалить правило")} «${r.name}»: ${i18n("нет действий")}`,fromT:drlText(s),toT:"—"}];
  const what=[[s.rec!==x.rec||x.rec&&(s.len!==x.len||s.arch!==x.arch),"запись"],[s.alarm!==x.alarm,"тревога"],[s.sched!==x.sched,"когда работает"],[s.armed!==x.armed,"охрана"],[s.on!==x.on,"состояние"]];
  return[{keys:["drule"],label:`${i18n("Изменить правило")} «${r.name}»: ${what.filter(w=>w[0]).map(w=>i18n(w[1])).join(", ")}`,fromT:drlText(s),toT:drlText(x)}];
}
// Правило после «Применить»: правило с сервера (или новое) и части блока из черновика. Остальное — как было
function drlNext(d){
  const x=drlDraft[d.id],cam=drlCam(d),base=ruleOfDetector(d.id),p=drlParts(base,cam),now=ruleNow();
  const r=base?ruleClone(base):{name:drlName(d,x),on:true,watch:false,repeat:"skip",start:"event",run:{mode:"always",modes:[]},menu:false,rate:6,within:0,sched:null,
    when:[drlTrigOf(d,null)],cond:[],then:[],owner:ACC_ME,purpose:"",created:{by:ACC_ME,at:now},changed:{by:ACC_ME,at:now},server:dcRuleServer([cam.id]),runAs:"system",chain:true};
  const act=k=>{const a=ruleNewAct(k,null,r);if(!a.ref)a.ref=cam.id;return a};
  const rec=x.rec?(p.rec>=0?r.then[p.rec]:act(ACT_ADD)):null,al=x.alarm?(p.al>=0?r.then[p.al]:act(ACTION_KINDS.find(k=>k.action==="alarm"))):null;
  if(rec){
    if(x.len==="event"){rec.dur="event";rec.after=rec.after??0;delete rec.minutes}
    else{rec.minutes=+x.len;delete rec.after;if(ruleRefField(ACT_ADD,"dur")===null)delete rec.dur;else rec.dur="min"}
    if(x.arch)rec.archive=x.arch;else delete rec.archive;
  }
  // Новая запись — первым шагом, новая тревога — сразу за записью
  const then=r.then.flatMap((a,i)=>i===p.rec?(rec?[rec]:[]):i===p.al?(al?[al]:[]):[a]);
  if(rec&&p.rec<0)then.unshift(rec);
  if(al&&p.al<0)then.splice(rec?then.indexOf(rec)+1:0,0,al);
  const cond=(r.cond||[]).flatMap((c,i)=>i===p.ar?(x.armed?[c]:[]):i===p.tm?(x.sched?[{...c,sched:x.sched}]:[]):[c]);
  if(x.sched&&p.tm<0)cond.push({kind:"time",sched:x.sched});
  if(x.armed&&p.ar<0)cond.push({kind:"armed",ref:cam.id,val:true});
  Object.assign(r,{then,cond,on:x.on});
  return r;
}
// ── Правило детектора: черновик блока ──
function drlSet(id,k,v){
  const d=detNodeOf(id);if(!d||drlBusy.has(id))return;
  const x=drlDraft[id]||(drlDraft[id]=drlSaved(d));
  x[k]=v;
  if(k==="rec"&&v)drlIn=id;
  if(drlKey(x)===drlKey(drlSaved(d)))delete drlDraft[id];   // всё вернули руками — черновика нет
  gear();renderTree();drlIn="";
}
function drlOn(id){const d=detNodeOf(id);if(d)drlSet(id,"on",!drlModel(d).on)}
function drlRevert(id){delete drlDraft[id]}
// Детекторы с черновиком блока: метка «не применено» в дереве (decorateTreeSel)
function drlDrafts(){return Object.keys(drlDraft)}
// ── Правило детектора: «Применить» ──
// Удаление правила — POST /objects/delete, как «Отменить» нового правила в «Автоматизации»: у /rules/{ruleId} нет DELETE
function drlDel(id){
  return API.post("/objects/delete",{idempotencyKey:opKey(),items:[{id,version:autoVer.get(id)}]}).then(res=>{
    if(!res.done.length)throw{problem:{code:res.failed[0]?.code}};
    delete ruleFires[id];ruleDrop(id);
  });
}
function drlUndo(p){p.then(()=>{if(app==="hw")gear()}).catch(e=>toast(problemText(e)))}
// Шаг очереди на строку плана правила: отдельный запрос (o.call), очередь выполняет его до операции детектора.
// «Отменить» — обратный запрос: новое правило удаляется, изменённое получает прежнее содержимое, удалённое создаётся снова
function drlOps(d){
  const row=drlRows(d)[0];if(!row)return[];
  const cam=drlCam(d),base=ruleOfDetector(d.id),x=drlDraft[d.id],was=base?ruleClone(base):null,del=!!base&&drlEmpty(base,cam,x),next=del?null:drlNext(d);
  const o={...mkOp(d,row.label,"param"),state:"wait",msg:"",done:false};
  // function, не стрелка: «Повторить неудачные» зовёт копию шага (retryFailed), «Отменить» пишется в шаг, который выполнился
  o.call=async function(){
    const me=this||o;
    drlBusy.add(d.id);
    try{
      if(del){await drlDel(base.id);me.undo=()=>drlUndo(API.post("/rules",ruleBody(was)).then(y=>ruleSave(y)))}
      else if(base){const y=ruleSave(await API.put(`/rules/${base.id}`,ruleBody(next),autoVer.get(base.id)));me.undo=()=>drlUndo(API.put(`/rules/${y.id}`,ruleBody(was),autoVer.get(y.id)).then(z=>ruleSave(z)))}
      else{const y=ruleSave(await API.post("/rules",ruleBody(next)));me.undo=()=>drlUndo(drlDel(y.id))}
      if(drlDraft[d.id]===x)delete drlDraft[d.id];
    }finally{drlBusy.delete(d.id);if(app==="hw")gear()}
  };
  return[o];
}
// Только правило детектора: очередь без операции, итог — в отчёте, «Отменить» — обратный запрос
function drlApply(d){
  if(bq&&!bq.finished){toast("Групповая операция ещё не закончена. Подождать её конца");return}
  const ops=drlOps(d);if(!ops.length)return;
  apiQueue([{label:`«${locName(d)}»: ${ops.length} ${plural(ops.length,"изменение|изменения|изменений")}`,ops}],`«${locName(d)}»`,{undo:true},null,[]);
  gear();
}
// Детектор удалён: сервер убрал match.detector из его правила, и правило осталось без своего события. Консоль удаляет
// правило следом; версия правила уже новая, поэтому сначала GET. Итог — число удалённых правил
async function drlDropRules(ids){
  let n=0;
  for(const id of ids){
    try{const r=await API.get(`/rules/${encodeURIComponent(id)}`);autoVer.set(id,r.version);await drlDel(id);n++}
    catch(e){if(e?.status===404){ruleDrop(id);n++}else toast(problemText(e))}
  }
  return n;
}
function drlGoneText(k){return k===1?i18n("Консоль удалила правило детектора."):i18n("Консоль удалила правила детекторов: {n}.").replace("{n}",k)}
// Строка окна удаления: правило детектора удалится вместе с ним
// Правила детекторов, которые удалятся с выбранными объектами: детектор выбран сам (own) или удаляется вместе с камерой,
// сервером (cascade; камеры регистратора остаются, их детекторы тоже). root — выбранный объект: правило удаляется,
// только когда сервер подтвердил удаление root и детектора нет в перечитанном кэше
function drlDelRules(nodes){
  const own=[],cas=[],seen=new Set(),add=(to,d,root)=>ruleDetRulesOf(d.id).forEach(r=>{if(!seen.has(r.id)){seen.add(r.id);to.push({id:r.id,name:r.name,det:d.id,root})}});
  nodes.filter(n=>handOf(n,"det")).forEach(n=>add(own,n,n.id));
  // Папка удаляется без устройств: её детекторы и их правила остаются
  // Камеры регистратора (ipsrv) под удаляемым сервером не удаляются — их детекторы и правила окно не называет
  const go=(x,n)=>{if(handCam(x))camDetectors(x).forEach(d=>add(cas,d,n.id));(x.devices||[]).forEach(y=>{if(!handOf(y,"ipsrv"))go(y,n)})};
  nodes.filter(n=>!handOf(n,"det")&&!handOf(n,"ipsrv")&&!handOf(n,"folder")).forEach(n=>go(n,n));
  return{own,cas,all:[...own,...cas]};
}
// Строки окна удаления: правило выбранного детектора — по имени; правила детекторов камер — числом и первыми именами
function drlDelLines(dr){
  const out=dr.own.map(r=>escHtml(i18n("Правило детектора «{имя}» удалится вместе с ним.").replace("{имя}",r.name)));
  const c=dr.cas;
  if(c.length)out.push(`${i18n("правил детекторов")}: ${c.length} (${c.slice(0,3).map(r=>`«${escHtml(r.name)}»`).join(", ")}${c.length>3?`, ${i18n("и ещё")} ${c.length-3}`:""}) — ${i18n("удалятся вместе с детекторами")}`);
  return out;
}
// ── Правило детектора: блок и списки на вкладке «Автоматизация» ──
// Итог блока: что сделает сервер, полными предложениями
function drlSumHtml(d,x,t){
  const cam=locName(drlCam(d)),out=[];
  const r=ruleOfDetector(d.id);
  if(r&&!x.rec&&!x.alarm){
    // Своё правило без записи и тревоги: его другие действия; нет их — консоль удалит правило
    const p=drlParts(r,drlCam(d)),more=r.then.filter((a,i)=>i!==p.rec&&i!==p.al).map(a=>`«${a.ctl?i18n(ctlKind(a).label):actionLabel(a,{r})}»`);
    return`<p class="sub drl-sum" data-drl-sum>${more.length?`${i18n("Правило детектора выполняет:")} ${escHtml(more.join(", "))}.`:i18n("Консоль удалит правило детектора: в нём не останется действий.")}</p>`;
  }
  if(!x.rec&&!x.alarm){
    // Другие включённые правила ловят события этого детектора своим событием — блок говорит об этом, а не «только в журнал»
    const u=ruleDetUsers(d),n=u.det.filter(z=>z.r!==u.own&&z.r.on!==false&&drlTrigHit(z.r,d)).length;
    return`<p class="sub drl-sum" data-drl-sum>${i18n(n?"У детектора нет своего правила. Его события обрабатывают правила из списка выше.":"У детектора нет своего правила. Сервер пишет его события только в журнал.")}</p>`;
  }
  if(x.rec)out.push(x.len==="event"?i18n("Сервер запишет видео с камеры «{камера}», пока идёт {событие}.").replace("{событие}",i18n(triggerKind(t).endsWord||"событие"))
    :i18n(plural(+x.len,"Сервер запишет видео с камеры «{камера}» {n} минуту после события.|Сервер запишет видео с камеры «{камера}» {n} минуты после события.|Сервер запишет видео с камеры «{камера}» {n} минут после события.")).replace("{n}",x.len));
  if(x.alarm)out.push(i18n("Оператор увидит тревогу по камере «{камера}»."));
  if(x.sched)out.push(i18n("Только по расписанию «{имя}».").replace("{имя}",schName(x.sched)));
  if(x.armed)out.push(i18n("Только когда камера на охране."));
  return`<p class="sub drl-sum" data-drl-sum>${escHtml(out.join(" ").replaceAll("{камера}",cam))}</p>`;
}
function drlBlockHtml(d){
  const id=d.id,cam=drlCam(d),r=ruleOfDetector(id),t=drlTrigOf(d,r),x=drlModel(d),p=drlParts(r,cam);
  const why=!t?"":!hwVer.has(id)?"Детектора ещё нет на сервере. Сначала применить новый детектор":drlBusy.has(id)||dw.sent[id]?"Консоль применяет изменения. Править настройки можно после конца операции.":"";
  const off=!t||!!why,has=!!r||x.rec||x.alarm,swOff=off||!has,tip=why;
  const sw=!r?"":`<span class="dw-sec-b drl-on"><span>${i18n("Работает")}</span><span class="sw ${x.on&&has?"on":""}${swOff?" dis":""}" role="switch" data-drl-on aria-checked="${x.on&&has}" aria-label="${i18n("Работает")}"${swOff?` aria-disabled="true"${tip?` data-tip="${escHtml(i18n(tip))}"`:""}`:` ${onEv("click",["drlOn",id])}`}></span></span>`;
  const chk=(k,label)=>`<label class="drl-chk${off?" dis":""}"${off&&why?` data-tip="${escHtml(i18n(why))}"`:""}><input type="checkbox" data-drl="${k}" ${x[k]?"checked":""} ${off?"disabled":onEv("change",["drlSet",id,k,onEv.checked])}><span>${label}</span></label>`;
  const forced=!!drlDraft[id],open=forced||drlOpen.has(id);
  // Кнопка «Изменить» / «Свернуть»; с черновиком блок раскрыт всегда, без кнопки (CSS: .drl-forced)
  const tog=`<button type="button" class="btn s drl-edit" data-drl-edit aria-expanded="${open}" ${onEv("click",["drlEdit",id])}>${i18n(open?"Свернуть":"Изменить")}</button>`;
  if(!t)return`<div class="drl" data-drl-id="${escHtml(id)}"><h4>${i18n("Правило детектора")}${sw}</h4>
    <p class="sub dc-noev" data-drl-noev>${i18n("Этот детектор не поднимает событий. Правило для него не создать.")}</p><div class="drl-acts"><button type="button" class="btn s" data-drl-start disabled>${i18n("Записывать видео при срабатывании")}</button></div></div>`;
  // Длина и архив — как в мастере (dcRecHtml); без записи место под ними занято, поля скрыты
  const recOff=off||!x.rec?" disabled":"";
  const len=`<select aria-label="${i18n("Сколько записывать")}" data-drl="len"${recOff} ${onEv("change",["drlSet",id,"len",onEv.value])}>${drlMins(x.len).map(m=>`<option value="${m}" ${x.len===String(m)?"selected":""}>${m} ${i18n(plural(m,"минута|минуты|минут"))}</option>`).join("")}${drlEvOk(t)||x.len==="event"?`<option value="event" ${x.len==="event"?"selected":""}>${i18n("пока идёт событие")}</option>`:""}</select>`;
  const arc=ruleFieldShown(ACT_ADD,{id:"archive",label:"Архив (необязательно)"},{archive:x.arch})?`<select aria-label="${i18n("Архив")}" data-drl="arch"${recOff} ${onEv("change",["drlSet",id,"arch",onEv.value])}>${ruleArchOpts({archive:x.arch}).map(([v,l])=>`<option value="${escHtml(v)}" ${x.arch===v?"selected":""}>${escHtml(l)}</option>`).join("")}</select>`:"";
  const rec=`<div class="dc-rec drl-rec${x.rec?(drlIn===id?" drl-in":""):" drl-hide"}"${x.rec?"":` aria-hidden="true"`}>${len}${arc}</div>`;
  // Другие шаги и условия правила блок не правит: их видно строкой, правят в «Автоматизации»
  const more=r?r.then.filter((a,i)=>i!==p.rec&&i!==p.al).map(a=>`«${a.ctl?i18n(ctlKind(a).label):actionLabel(a,{r})}»`):[];
  const mc=r?(r.cond||[]).filter((c,i)=>i!==p.tm&&i!==p.ar).map(c=>`«${condLabel(c,true)}»`):[];
  const go=r?`<p class="sub drl-more" data-drl-more>${more.length?`${i18n("Ещё действия")}: ${escHtml(more.join(", "))}. `:""}${mc.length?`${i18n("Ещё условия")}: ${escHtml(mc.join(", "))}. `:""}<button type="button" class="lk lk-act" ${onEv("click",["ruleGoRule",r.id])}>${i18n("Изменить в «Автоматизации»")}</button></p>`:"";
  // «Когда работает»: без условия «Время» — всегда; расписания — общие и то, что уже стоит в правиле
  const scs=SCHEDS.filter(s=>!s._gone&&(s.id===x.sched||!s._pend&&!s.builtin&&!s.own));
  const sch=`<select aria-label="${i18n("Когда работает")}" data-drl="sched"${off?" disabled":""} ${onEv("change",["drlSet",id,"sched",onEv.value])}><option value="" ${x.sched?"":"selected"}>${i18n("Всегда, без расписания")}</option>${x.sched&&!schById(x.sched)?`<option value="${escHtml(x.sched)}" selected>${i18n("удалённое расписание")}</option>`:""}${scs.map(s=>`<option value="${escHtml(s.id)}" ${s.id===x.sched?"selected":""}>${escHtml(s.name)}</option>`).join("")}</select>`;
  // Без правила и без черновика: одна кнопка «Записывать видео при срабатывании» и ссылка «Другие действия…» (поля свёрнуты)
  const start=`<div class="drl-acts"><button type="button" class="btn s" data-drl-start ${off?`disabled${why?` data-tip="${escHtml(i18n(why))}"`:""}`:onEv("click",["drlStart",id])}>${i18n("Записывать видео при срабатывании")}</button><button type="button" class="lk" data-drl-other ${onEv("click",["drlEdit",id])}>${i18n("Другие действия…")}</button></div>`;
  return`<div class="drl${open?" drl-open":""}${r?" drl-has":""}${forced?" drl-forced":""}" data-drl-id="${escHtml(id)}"><h4>${i18n("Правило детектора")}${sw}</h4>
    ${has&&!x.on?`<p class="sub drl-off" data-drl-off>${i18n("Правило выключено. Сервер не выполнит его действия.")}</p>`:""}
    <div class="drl-sumrow">${drlSumHtml(d,x,t)}${tog}</div>${start}
    <div class="drl-fold"><div class="drl-fold-in">
    <p class="drl-lab">${i18n("Когда детектор сработал:")}</p>
    ${chk("rec",i18n("Записывать видео"))}${rec}${chk("alarm",i18n("Поднять тревогу"))}${go}
    <div class="drl-when"><span class="drl-lab">${i18n("Когда работает:")}</span>${sch}</div>
    ${chk("armed",escHtml(i18n("Только когда камера «{камера}» на охране").replace("{камера}",locName(cam))))}
    </div></div></div>`;
}
// Вкладка «Автоматизация» детектора на камере: блок, один список «Другие правила» с метками и кнопка «Новое правило»
const drlOpen=new Set();      // детекторы, у которых поля блока раскрыты кнопкой «Изменить»
const drlCamOpen=new Set();   // детекторы, у которых в списке показаны правила камеры
// Метка правил по виду детектора: полная фраза на каждый вид, вид без фразы — общая
const DRL_KIND_TAG={motion:"любой детектор движения",linecross:"любой детектор пересечения линии",lpr:"любой детектор номера"};
function drlCardHtml(d){
  const id=d.id,cam=drlCam(d),u=ruleDetUsers(d),rest=u.det.filter(x=>x.r!==u.own);
  // Проход цели 3 (2026-12-11): правило по виду детектора на камере читали как правило этого детектора и ждали, что удаление
  // детектора его изменит. Метка строки различает: этот детектор, любой детектор вида, камера
  const bound=x=>!drlKindOnly(x.r,d);
  const oth=rest.filter(bound),kin=rest.filter(x=>!bound(x)),open=drlCamOpen.has(id);
  const kt=i18n(DRL_KIND_TAG[ruleDetTrigs(d)[0]?.kind]||"любой детектор этого вида");
  const row=(x,k,text,tip)=>`<li>${ruleIcon(x.r)} <button type="button" class="lk" ${onEv("click",["ruleGoRule",`${x.r.id}`])}>${escHtml(x.r.name)}</button><span class="drl-tag" data-drl-tag="${k}"${tip?` data-tip="${escHtml(i18n(tip))}"`:""}>${escHtml(text)}</span></li>`;
  // Нет правил с детектором и по его виду — список «Правила камеры «…» (N)» сразу, без «Ещё N…»: «Правила (0)» над
  // своим правилом читали как противоречие (проход за человека перед переносом, 2026-12-11)
  const camOnly=!oth.length&&!kin.length&&u.cam.length>0,camOpen=open||camOnly;
  const rows=[...oth.map(x=>row(x,"det",i18n("этот детектор"))),
    ...kin.map(x=>row(x,"kind",kt,"Правило ловит событие любого детектора этого вида на камере. Правило не изменится, когда консоль удалит этот детектор.")),
    ...(camOpen?u.cam.map(x=>row(x,"cam",i18n("камера «{камера}»").replace("{камера}",locName(cam)))):[])];
  const n=u.cam.length,more=n&&!camOnly?`<li class="drl-morerow"><button type="button" class="lk" data-drl-more aria-expanded="${open}" ${onEv("click",["drlMoreToggle",id])}>${open?i18n("Скрыть правила камеры"):i18n(plural(n,"Ещё {n} правило камеры|Ещё {n} правила камеры|Ещё {n} правил камеры")).replace("{n}",n)}</button></li>`:"";
  const nw=`<button type="button" class="btn s" data-drl-new aria-haspopup="menu" ${onEv("click",["drlNew",onEv.event,id])}>${i18n("Новое правило")}${CHEV_BTN}</button>`;
  // Правила, которые уже есть, — сверху; своё правило детектора — под ними (решение владельца, 2026-12-11)
  return(rows.length||n?`<div class="drl-list" data-drl-list><div class="drl-lh"><h4>${camOnly?escHtml(i18n("Правила камеры «{камера}»").replace("{камера}",locName(cam))):i18n("Правила")} (${camOnly?n:oth.length+kin.length})</h4>${nw}</div><ul class="rl-uses drl-rows">${rows.join("")}${more}</ul></div>`:"")
    +drlBlockHtml(d)+(rows.length||n?"":`<div class="drl-newrow">${nw}</div>`);
}
function drlEdit(id){
  drlOpen.has(id)?drlOpen.delete(id):drlOpen.add(id);
  // Раскрытие на месте, без перерисовки карточки: высота растёт плавно (CSS .drl-fold), соседи съезжают, не прыгая
  const el=document.querySelector(`[data-drl-id="${CSS.escape(id)}"]`),b=el?.querySelector("[data-drl-edit]");
  if(!el||!b){gear();return}
  const open=drlOpen.has(id);
  el.classList.toggle("drl-open",open);b.setAttribute("aria-expanded",open);b.textContent=i18n(open?"Свернуть":"Изменить");
  b.focus();
  // Поля раскрылись ниже края — после раскрытия показать блок целиком (проход за человека, 2026-12-11)
  if(open)setTimeout(()=>el.isConnected&&el.scrollIntoView({block:"nearest",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"}),300);
}
function drlStart(id){drlOpen.add(id);drlSet(id,"rec",true)}
function drlMoreToggle(id){drlCamOpen.has(id)?drlCamOpen.delete(id):drlCamOpen.add(id);gear()}
// «Новое правило ▾»: два пункта; меню — как «Ещё ▾» в шапке карточки правила (ruleMore)
function drlNew(e,id){
  e.stopPropagation();
  const menu=document.getElementById("tctx"),btn=e.currentTarget;if(!menu)return;
  menu.innerHTML=[tctxItem(i18n("Создать правило детектора в «Автоматизации»…"),["drlNewOwn",id]),tctxItem(i18n("Добавить камеру к правилу, которое уже есть…"),["drlNewAdd",id])].join("");
  menu.classList.add("open");menu.style.left="0px";menu.style.top="0px";
  const b=btn.getBoundingClientRect(),mw=menu.offsetWidth,mh=menu.offsetHeight;
  menu.style.left=Math.max(8,Math.min(Math.round(b.right-mw),innerWidth-mw-8))+"px";
  menu.style.top=Math.round(b.bottom+4+mh>innerHeight-8?Math.max(8,b.top-mh-4):b.bottom+4)+"px";
}
function drlNewOwn(id){
  closeTreeCtx();
  const d=find(id)?.n,t=d&&drlTrigOf(d,null);if(!t||!ruleGoApp())return;
  ruleNewOpen({start:"event",when:[t]});
}
function drlNewAdd(id){closeTreeCtx();raOpen(id)}
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({drlEdit,drlMoreToggle,drlNew,drlNewAdd,drlNewOwn,drlOn,drlSet,drlStart});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,CHEV_BTN,i18n,locName,onEv,onReg,open} from "./boot.js";
import {API,DET_AK_EV,DET_KIND_CODE,handCam,handOf,hwVer} from "./data-kinds.js";
import {problemText} from "./schema-forms.js";
import {archById,ruleFires,ruleRefCovers} from "./system-model.js";
import {autoVer,cam,find,ruleBody,ruleDrop,ruleSave} from "./automation-server.js";
import {closeTreeCtx,escHtml,toast} from "./nav-toasts.js";
import {renderTree} from "./tree.js";
import {tctxItem} from "./tree-menu.js";
import {gear} from "./card-tabs.js";
import {plural} from "./pager.js";
import {camDetectors,detNodeOf} from "./folders.js";
import {dw} from "./detectors.js";
import {dcRuleServer} from "./detector-wizard.js";
import {ACT_ADD,ACTION_KINDS,actionLabel,condLabel,ctlKind,matchKey,raOpen,raTrig,ruleArchOpts,ruleClone,
  ruleFieldShown,ruleIcon,ruleNewAct,ruleNewOpen,ruleNow,ruleRefField,rulesApplied,ruleUsesScan,
  triggerKind} from "./rules.js";
import {ruleGoApp,schById,SCHEDS,schName} from "./schedules-modes.js";
import {ACC_ME} from "./access-roles.js";
import {mkOp} from "./bulk-ops.js";
import {bq} from "./assistant.js";
import {apiQueue,opKey} from "./queue.js";
export {DRL_KIND_TAG,drlApply,drlBlockHtml,drlBusy,drlCam,drlCamOpen,drlCardHtml,drlDel,drlDelLines,drlDelRules,
  drlDraft,drlDrafts,drlDropRules,drlEdit,drlEmpty,drlEvOk,drlGoneText,drlIn,drlKey,drlKindOnly,drlLenText,drlMins,
  drlModel,drlMoreToggle,drlName,drlNew,drlNewAdd,drlNewOwn,drlNext,drlOn,drlOpen,drlOps,drlParts,drlRevert,drlRows,
  drlSaved,drlSet,drlStart,drlSumHtml,drlText,drlTrigHit,drlTrigOf,drlUndo,ruleDetRulesOf,ruleDetTagHtml,ruleDetTrigs,
  ruleDetUsers,ruleIsDetRule,ruleOfDetector};
