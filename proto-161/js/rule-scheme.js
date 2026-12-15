// ── Схема хода правила: чтение, а не правка ──
// Что запускает → условия → шаги → ветки. Схему рисует одна функция rsList по описанию узлов: правило, запись журнала
// запусков и шаблон нового правила дают ей своё описание. Подписи — те же функции, что у списка: triggerLabel, condLabel,
// ruleSchedText, actionLabel, ctlKind().text. Правят список; щелчок по узлу открывает его строку в списке.
// Узел: {ic,text,num,tag,cls,on,link,lines,exits:[{label,cls,text|list}]}; рамка: {head,ic,set|list,foot,…}; переход: {jump,ic}
let rsLook="list",rsTraceLook="list";
const RS_ACT_IC={record:"video",replicate:"hard-drive",replicateFrom:"hard-drive",output:"zap",unit:"lock",alarm:"siren",alarmclose:"shield-check",arm:"shield",disarm:"shield",
  preset:"move",disable:"eye-off",enable:"eye",wall:"monitor",layout:"layout-grid",view:"monitor",email:"mail",push:"bell",tg:"message-square",sound:"volume-2",voice:"volume-2",
  http:"link",runrule:"circle-play",program:"monitor-play",detect:"scan-eye",scan:"search"};
const RS_CTL_IC={wait:"clock",waitev:"clock",after:"clock",ask:"message-square",escalate:"bell",check:"search",abort:"x"};
const RS_ST={ok:"check",fail:"x",skip:"minus",would:"eye",waiting:"clock"};
function rsActIc(a){const n=RS_ACT_IC[a.action]||"play";return n==="video"?"camera":n}

// ── Схема хода правила: рисунок ──
function rsStHtml(s,label){return`<span class="rl-sym ${s}" role="img" aria-label="${escHtml(label||"")}">${lu(RS_ST[s]||"minus")}</span>`}
function rsNumHtml(n){return n?`<span class="rch-n">${escHtml(n)}</span> `:""}
function rsTagHtml(t){return t?` <span class="draft-chip rch-tag">${escHtml(t)}</span>`:""}
function rsLinesHtml(l){return(l||[]).map(x=>`<small class="${x.bad?"rl-bad":""}">${escHtml(x.text)}</small>`).join("")}
function rsNodeHtml(x){
  const body=`${x.st?rsStHtml(x.st,x.stText):lu(x.ic||"play")}<span class="rch-t">${rsNumHtml(x.num)}${escHtml(x.text)}${rsTagHtml(x.tag)}${rsLinesHtml(x.lines)}</span>`;
  const cls=`rch-node ${x.cls||""}`;
  return x.on?`<button type="button" class="${cls}" data-tip="${escHtml(i18n("Открыть в списке"))}" ${onEv("click",x.on)}>${body}</button>`:`<span class="${cls}">${body}</span>`;
}
function rsBoxHtml(x){
  const inner=x.set?`<div class="rch-set">${x.set.map(rsNodeHtml).join("")}</div>`:rsList(x.list);
  const foot=(x.foot||[]).map(f=>`<div class="rch-foot"><span class="rch-badge">${escHtml(f.label)}</span>${lu("chevron-right")}<span class="rch-go">${escHtml(f.text)}</span></div>`).join("");
  return`<div class="rch-box ${x.cls||""}"><div class="rch-head">${x.ic?lu(x.ic):""}<span>${rsNumHtml(x.num)}${escHtml(x.head)}${rsTagHtml(x.tag)}</span>${x.on?`<button type="button" class="lk lk-act" ${onEv("click",x.on)}>${i18n("Открыть в списке")}</button>`:""}</div>${inner}${foot}</div>`;
}
function rsExitHtml(e){
  return`<li class="${e.cls||""}"><span class="rch-badge ${e.cls||""}">${escHtml(e.label)}</span>${lu("chevron-right")}${e.list?.length?rsList(e.list):`<span class="rch-go">${escHtml(e.text||"")}</span>`}</li>`;
}
function rsList(list){
  return`<ol class="rch-sch">${list.map(x=>{
    if(x.jump)return`<li><span class="rch-jump">${lu(x.ic)} ${rsNumHtml(x.num)}${escHtml(x.jump)}${rsTagHtml(x.tag)}</span></li>`;
    const link=x.link?`<button type="button" class="lk rch-link" ${onEv("click",x.link.on)}>${escHtml(x.link.text)}</button>`:"";
    return`<li><div class="rch-row">${x.head?rsBoxHtml(x):rsNodeHtml(x)}${link}${x.exits?.length?`<ul class="rch-exits">${x.exits.map(rsExitHtml).join("")}</ul>`:""}</div></li>`;
  }).join("")}</ol>`;
}
function rsSegHtml(cur,fn,arg,label,key=""){
  const b=(v,l)=>`<button type="button" aria-pressed="${cur===v}" data-fk="${fn}:${key}${v}" class="${cur===v?"on":""}" ${onEv("click",[fn,v,arg])}>${i18n(l)}</button>`;
  return`<div class="rl-seg rch-seg" role="group" aria-label="${escHtml(i18n(label))}">${b("list","Список")}${b("scheme","Схема")}</div>`;
}

// ── Схема хода правила: из правила ──
// o.view — просмотр шаблона: без перехода в список и без ошибок незаполненных полей
function rsFlat(it){const x={...it};ctlBranches(it).forEach(([b])=>delete x[b]);return JSON.stringify(x)}
// Что изменил черновик: пункт без веток, которого нет в применённом правиле. Перестановка не считается изменением
function rsMarks(r){
  const s=ruleDraft&&ruleDraft.id===r.id?ruleDraft.snap:null;if(!s)return null;
  const was=new Set([...(s.when||[]),...(s.cond||[]),...ruleItems(s).map(x=>x.it)].map(rsFlat)),t=i18n("изменено"),diff=(...k)=>k.some(x=>JSON.stringify(s[x])!==JSON.stringify(r[x]))?t:"";
  return{of:it=>was.has(rsFlat(it))?"":t,sched:diff("sched"),join:diff("whenAny","within"),cond:diff("condAny"),hand:diff("run","menu","start")};
}
function rsBad(p,ref){return{cls:p||ref&&refBroken(ref)?"bad":"",lines:p?[{text:i18n(p),bad:true}]:[]}}
// Правила, которые запускают это правило шагом «Запустить правило»
function rsCallers(r){return rules.filter(x=>x.id!==r.id&&ruleItems(x).some(({it})=>it.action==="runrule"&&it.rule===r.id))}
function rsStart(r,o,mk){
  const go=k=>o.view?null:["rsGo",k],byHand=r.start==="event"&&r.run&&r.run.mode==="manual";
  let x;
  if(r.start==="sched")x={ic:"calendar-days",text:`${i18n("По расписанию")}: ${ruleSchedText(r.sched)}`,tag:mk?.sched,on:go("start")};
  else if(r.start==="manual"||byHand)x={ic:"circle-play",text:`${i18n("Вручную")}: ${i18n(r.menu?"кнопка в меню оператора":"кнопка «Запустить сейчас»")}`,tag:mk?.hand,on:byHand?null:go("start")};
  else if(!r.when.length)x={ic:"triangle-alert",text:i18n("событие не выбрано"),cls:"bad"};
  else{
    const n=r.when.map((t,i)=>({ic:"zap",text:triggerLabel(t),tag:mk?.of(t),on:go("when:"+i),...rsBad(o.view?"":ruleTrigProblem(t),t.ref)}));
    x=n.length===1?n[0]:{head:r.whenAny?`${i18n("Любое из событий")} (${n.length})`:`${i18n("Все события")} ${i18n("в пределах")} ${r.within||30} ${i18n("с")}`,ic:"zap",set:n,tag:mk?.join};
  }
  const from=o.view?[]:rsCallers(r);
  if(from.length)x.exits=[{label:i18n("или запускает правило"),text:from.map(y=>`«${y.name}»`).join(", ")}];
  return x;
}
// Режим, который выключает все правила, — свойство режима, а не хода правила: в схему он не идёт
function rsCond(r,o,mk){
  const c=r.cond||[],modes=o.view||r._new?[]:umList().filter(m=>!m.off.all&&umHits(m,r)),skip=i18n("Пропустить запуск");
  if(!c.length&&!modes.length)return null;
  const n=c.map((x,i)=>({ic:"funnel",text:condLabel(x),tag:mk?.of(x),on:o.view?null:["rsGo","cond:"+i],...rsBad(o.view?"":ruleCondProblem(x),x.ref)}));
  const x=!n.length?{ic:"funnel",text:i18n("Проверить режим")}:n.length===1?n[0]:{head:i18n(r.condAny?"Выполнено любое условие":"Выполнены все условия"),ic:"funnel",set:n,tag:mk?.cond};
  x.exits=[...(n.length?[{label:i18n("если не выполнено"),text:skip}]:[]),
    ...(modes.length?[{label:`${i18n("если действует режим")} ${modes.map(m=>`«${i18n(m.name)}»`).join(` ${i18n("или")} `)}`,text:skip}]:[])];
  return x;
}
function rsStep(r,it,path,o,mk){
  const p=o.view?"":ruleStepProblem(r,it,path),base={num:o.view?"":ruleNumPath(path),tag:mk?.of(it),on:o.view?null:["rsGo","then:"+path.join(".")],...rsBad(p,it.ref)};
  if(!it.ctl){
    const t=it.action==="runrule"&&!o.view&&rules.find(x=>x.id===it.rule);
    return{...base,ic:rsActIc(it),text:actionLabel(it,{r}),...(t?{link:{text:i18n("Открыть правило"),on:["ruleOpen",t.id,true]}}:{})};
  }
  const k=ctlKind(it),ic=RS_CTL_IC[it.ctl]||"clock";
  if(it.ctl==="abort")return{jump:k.text(it),ic,num:base.num,tag:base.tag};
  if(it.ctl==="escalate"){
    const l=it.levels||[],stop=i18n("Остановить эскалацию");
    return{...base,ic,head:i18n(k.label),
      list:l.length?l.map((v,j)=>({ic:"user",text:`${i18n("Уровень")} ${j+1}: «${ruleRoleName(v.to)}» — ${i18n(RULE_ESC_VIA[v.via]||RULE_ESC_VIA.client)}`,
        lines:[...(j<l.length-1?[{text:i18n("Ждать {n} мин, потом следующий уровень").replace("{n}",v.wait||0)}]:[]),...(j===0?base.lines:[])]})):[{ic:"triangle-alert",text:i18n(p),cls:"bad"}],
      foot:[{label:i18n("если тревогу квитировали"),text:stop},...(it.stop==="reset"?[{label:i18n("если событие закончилось"),text:stop}]:[])]};
  }
  const ref=it.ctl==="check"&&it.ref?` · ${refLabel(it.ref,ruleSlotKind("then",it).devTypes,"then")}`:"";
  return{...base,ic,text:k.text(it)+ref,exits:ctlBranches(it).map(([b,l])=>({
    label:i18n(l)+(it.ctl==="ask"&&(it.def==="yes"?"yes":"no")===b?` ${i18n("или не ответил")}`:""),
    text:i18n("Ничего не делать"),list:rsSteps(r,it[b]||[],[...path,b],o,mk)}))};
}
function rsSteps(r,list,pre,o,mk){
  const at=list.findIndex(x=>x.ctl==="abort");
  return list.map((it,i)=>{const x=rsStep(r,it,[...pre,i],o,mk);return at>=0&&i>at?{...x,cls:`${x.cls||""} off`,tag:i18n("не выполнится")}:x});
}
function rsRuleHtml(r,o={}){
  const mk=o.view?null:rsMarks(r),cond=rsCond(r,o,mk),steps=rsSteps(r,r.then,[],o,mk);
  return`<div class="rch">${rsList([rsStart(r,o,mk),...(cond?[cond]:[]),...(steps.length?steps:[{ic:"triangle-alert",text:i18n("действие не выбрано"),cls:"bad"}])])}</div>`;
}
// Строка над блоками правила: переключатель стоит на одном месте в обоих видах
function rsBarHtml(){return`<div class="rch-bar"><span class="rch-bar-t">${i18n("Ход правила")}</span>${rsSegHtml(rsLook,"rsLookPick","","Вид хода правила")}</div>`}
function rsCardHtml(r){
  return`<div class="card"><div class="cb">${rsRuleHtml(r)}
    <p class="sub rch-note">${i18n("Схема только показывает ход правила. Чтобы изменить пункт, нажать на него: консоль откроет его в списке. После ветки правило продолжает со следующего шага.")}</p></div></div>`;
}
function rsOn(){return rsLook==="scheme"}
function rsLookPick(v){rsLook=v;paint()}
function rsGo(key){
  rsLook="list";paint();
  const el=document.querySelector(`#main [data-rs="${CSS.escape(key)}"]`);if(!el)return;
  // Сразу, без плавной прокрутки: вид сменился целиком, и пункт должен быть на экране в тот же миг
  el.scrollIntoView({block:"center"});accFlash(()=>[el],true);
  [...el.querySelectorAll("select,input,button")].find(x=>x.offsetParent&&!x.disabled)?.focus({preventScroll:true});
}

// ── Схема хода правила: из записи журнала и пробного запуска ──
// Узлы — из самой записи, а не из правила: правило с тех пор могли изменить
const RS_ST_TEXT={ok:"выполнено",fail:"не выполнено",skip:"пропущено",would:"выполнилось бы",waiting:"ждёт ответа"};
// Вид шага с ветками называет строка записи о пропущенной ветке; нет её — шаг правила, каким он есть сейчас
function rsBrLabel(r,path,f){
  const b=path[path.length-1],up=path.slice(0,-1),pre=up.join(".")+".";
  const k=CTL_KINDS.find(x=>(x.br||[]).some(([y,l])=>f.steps.some(s=>s.ctl&&s.skip&&s.ai===pre+y&&s.label.includes(`«${i18n(l)}»`))));
  const it=k||r&&ruleThenAt(r,up);
  return i18n((ctlBranches(it).find(([x])=>x===b)||[b,b==="yes"?"если да":"если нет"])[1]);
}
function rsFireSteps(r,f){
  const top=[],by=new Map();let chain=null,at=top;   // at — список, в который лёг последний узел: запущенное правило идёт следом за своим шагом, в той же ветке
  const why=s=>[s.why,s.note].filter(Boolean).join(". "),line=(text,s)=>({text,bad:s.st==="fail"});
  const node=(s,num)=>{const t=why(s),dev=s.ref?refName(s.ref):"";return{st:s.st,stText:i18n(RS_ST_TEXT[s.st]||s.st),cls:s.st,num,text:[s.label,dev].filter(Boolean).join(" · "),lines:t?[line(t,s)]:[]}};
  f.steps.forEach(s=>{
    if(!s.ai){   // шаги правила, которое запустил шаг «Запустить правило»
      if(!chain){chain={head:i18n("Шаги запущенного правила"),ic:"circle-play",list:[]};at.push(chain)}
      chain.list.push(node(s,""));return;
    }
    chain=null;
    const path=ruleParsePath(s.ai),tail=path[path.length-1];
    if(typeof tail==="string"){   // ветка, по которой правило не пошло
      by.get(path.slice(0,-1).join("."))?.exits.push({b:tail,label:rsBrLabel(r,path,f),cls:"skip",text:i18n("Пропущена")});return;
    }
    const was=by.get(s.ai);
    if(was){   // ещё один объект того же действия или строка эскалации
      const row=x=>[x.ctl?x.label:refName(x.ref),why(x)].filter(Boolean).join(" — ");
      if(!s.ctl&&!was.many){was.many=true;was.text=was.first.label;was.lines=[line(row(was.first),was.first)]}
      was.lines.push(line(row(s),s));
      if(s.st==="fail")Object.assign(was,{st:"fail",cls:"fail",stText:i18n(RS_ST_TEXT.fail)});
      return;
    }
    const x={...node(s,ruleNumPath(path)),first:s,exits:[]};by.set(s.ai,x);
    const p=path.length>2&&by.get(path.slice(0,-2).join("."));
    if(!p){at=top;top.push(x);return}
    const b=path[path.length-2];let e=p.exits.find(y=>y.b===b);
    if(!e)p.exits.push(e={b,label:rsBrLabel(r,path.slice(0,-1),f),list:[]});
    at=e.list;e.list.push(x);
  });
  // Выбранная ветка без действий не пишет строк: показать её рядом с пропущенной
  by.forEach((x,key)=>{
    if(x.exits.length===1&&x.exits[0].cls==="skip"){const b=x.exits[0].b==="yes"?"no":"yes";x.exits.push({b,label:rsBrLabel(r,[...ruleParsePath(key),b],f),text:i18n("Ничего не делать")})}
    x.exits.sort((a,b)=>(a.b==="no")-(b.b==="no"));
  });
  return top;
}
function rsFireHtml(r,f){
  const ev=f.ev.map(e=>({ic:"zap",text:ruleEvText(e),lines:[{text:e.t}]})),bad=f.checks.some(c=>!c.ok);
  const start=!ev.length?{ic:f.by==="sched"?"calendar-days":"circle-play",text:ruleByText(f),lines:[{text:f.t}]}:ev.length===1?ev[0]:{head:i18n("Событие"),ic:"zap",set:ev};
  const ch=f.checks.map(c=>({st:c.ok?"ok":"fail",stText:i18n(c.ok?"пройдена":"не пройдена"),cls:c.ok?"ok":"fail",text:c.label,lines:c.why?[{text:c.why,bad:!c.ok}]:[]}));
  const checks=!ch.length?[]:[{...(ch.length===1?ch[0]:{head:i18n("Проверки"),ic:"funnel",set:ch}),...(bad&&!f.steps.length?{exits:[{label:i18n("если не выполнено"),text:i18n("Запуск пропущен"),cls:"fail"}]}:{})}];
  return`<div class="rch rch-run">${rsList([start,...checks,...rsFireSteps(r,f)])}</div>`;
}
// Разбор запуска: переключатель над содержимым; modal — окно пробного запуска
function rsTraceOn(){return rsTraceLook==="scheme"}
function rsTraceSegHtml(modal,f){return`<div class="rch-trace-bar">${rsSegHtml(rsTraceLook,"rsTracePick",modal?"modal":"","Вид разбора запуска",`${modal?"modal":f.seq}:`)}</div>`}
function rsTracePick(v,where){rsTraceLook=v;if(where!=="modal")return paint();
  ruleCheckRender();document.querySelector(`#bmodal [data-fk="rsTracePick:modal:${v}"]`)?.focus({preventScroll:true});   // окно рисует содержимое заново
}

// ── Схема хода правила: шаблон нового правила ──
function rsTplHtml(start,tpl,m){
  const r={id:"",start,when:m.when,then:m.then,cond:m.b.cond||[],menu:!!m.b.menu,within:m.when.length>1?30:0,sched:start==="sched"?m.b.sched||{days:[1],at:"10:00"}:null};
  return`<aside class="rch-prev" aria-live="polite"><div class="rch-prev-h">${i18n("Что сделает правило")}</div>${!tpl&&!m.when.length&&!m.then.length?`<p class="sub">${i18n("Правило пустое. Схема появится, когда в правиле будет действие.")}</p>`
    :`${rsRuleHtml(r,{view:true})}<p class="sub rch-note">${i18n("Устройства и значения можно выбрать в карточке правила.")}</p>`}</aside>`;
}

// ── Прямая ссылка на правило: #rule=<id>&view=scheme&tab=runs ──
function rsFromHash(){
  const p=new URLSearchParams(location.hash.replace(/^#/,"")),id=p.get("rule");if(!id||!rules.some(r=>r.id===id))return;
  if(app!=="rules"&&!setApp("rules"))return;
  ruleOpen(id,true);
  if(rule!==id)return;   // у открытого правила есть черновик: консоль спрашивает о нём, его вид не трогать
  if(p.get("view")){rsLook=rsTraceLook=p.get("view")==="scheme"?"scheme":"list";paint()}
  if(RULE_TABS.some(([t])=>t===p.get("tab")))ruleTabPick(p.get("tab"));
  if(rsOn()&&ruleTab==="cfg")setTimeout(()=>document.querySelector("#main .rch-bar")?.scrollIntoView({block:"start"}),60);
}
onStart(()=>setTimeout(()=>window.appReady?.then(rsFromHash),0));
onListen(import.meta.url,window,"hashchange",()=>rsFromHash());
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({rsGo,rsLookPick,rsTracePick});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,i18n,ic,lu,onEv,onListen,onReg,onStart,rule,ruleTab} from "./boot.js";
import {ruleItems,ruleParsePath,rules,ruleThenAt} from "./system-model.js";
import {path} from "./automation-server.js";
import {escHtml,setApp} from "./nav-toasts.js";
import {actionLabel,condLabel,CTL_KINDS,ctlBranches,ctlKind,refBroken,refLabel,refName,RULE_ESC_VIA,ruleByText,
  ruleCheckRender,ruleCondProblem,ruleDraft,ruleEvText,ruleNumPath,ruleOpen,ruleRoleName,ruleSchedText,ruleSlotKind,
  ruleStepProblem,ruleTrigProblem,triggerLabel} from "./rules.js";
import {RULE_TABS,ruleTabPick,umHits,umList} from "./schedules-modes.js";
import {accFlash} from "./access-roles.js";
import {paint} from "./paint.js";
export {RS_ACT_IC,RS_CTL_IC,RS_ST,RS_ST_TEXT,rsActIc,rsBad,rsBarHtml,rsBoxHtml,rsBrLabel,rsCallers,rsCardHtml,rsCond,
  rsExitHtml,rsFireHtml,rsFireSteps,rsFlat,rsFromHash,rsGo,rsLinesHtml,rsList,rsLook,rsLookPick,rsMarks,rsNodeHtml,
  rsNumHtml,rsOn,rsRuleHtml,rsSegHtml,rsStart,rsStep,rsSteps,rsStHtml,rsTagHtml,rsTplHtml,rsTraceLook,rsTraceOn,
  rsTracePick,rsTraceSegHtml};
