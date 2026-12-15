// ── Расписания ──
// Расписание — общий образец «когда»: на него ссылаются режимы объекта, условие «Время» в
// правилах и окна обслуживания. Тип выбирают один раз, и редактор показывает только то, что
// нужно этому типу. Особые дни (праздники, предпраздничные, санитарные) — общие группы особых дней:
// расписание выбирает группы и говорит, что делать в эти дни; правила проверяются сверху
// вниз, первое подошедшее побеждает.
// Интервал ["20:00","08:00"] идёт через полночь и относится ко дню начала; ["08:00","08:00"] —
// сутки с 08:00; ["00:00","00:00"] — весь день. own — «местное» расписание одного места
// (условие правила, окно обслуживания): в выборе других мест его нет, пока не сделают общим.
const SCH_KINDS=[
  {id:"always",name:"Круглосуточно",hint:"Действует всегда, каждый день. Если для некоторых дат нужно другое время, добавить особые дни ниже."},
  {id:"week",name:"По дням недели",hint:"Расписание повторяется каждую неделю. У каждого дня свои интервалы. Чтобы добавить интервал, провести мышью по полосе или ввести время в поля."},
  {id:"cycle",name:"Цикл смен",hint:"Образец повторяется каждые N дней от даты начала. Дни недели не имеют значения. Пример: «сутки через трое»."},
  {id:"dates",name:"Отдельные даты",hint:"Действует только в даты из списка и не повторяется. Подходит для разовых мероприятий."},
  {id:"astro",name:"По солнцу",hint:"От заката до рассвета или от рассвета до заката. Консоль вычисляет время по координатам объекта и сдвигает его в течение года."}];
const SCH_DAY_FULL=["понедельник","вторник","среда","четверг","пятница","суббота","воскресенье"];
const SCH_MONTHS=["январь","февраль","март","апрель","май","июнь","июль","август","сентябрь","октябрь","ноябрь","декабрь"];
const SCH_MONTHS_GEN=["января","февраля","марта","апреля","мая","июня","июля","августа","сентября","октября","ноября","декабря"];
const SCH_MON_SHORT=["янв","фев","мар","апр","мая","июн","июл","авг","сен","окт","ноя","дек"];
// Порядковые для «второе воскресенье мая»: род дня недели — м, ж, ср.
const SCH_NTH=[[1,"первый","первая","первое"],[2,"второй","вторая","второе"],[3,"третий","третья","третье"],[4,"четвёртый","четвёртая","четвёртое"],["last","последний","последняя","последнее"]];
const SCH_DOW_G=[1,1,2,1,2,2,3];
// Неделя: {"1,2,3,4,5":[["08:00","20:00"]]} → семь списков, пн — первый.
function schW(o){const w=[[],[],[],[],[],[],[]];Object.entries(o).forEach(([k,v])=>k.split(",").forEach(d=>{w[+d-1]=ruleClone(v)}));return w}
const DAY_GROUPS=[]
const SCHEDS=[]
SCHEDS.forEach(schFill);
// Недостающие части — пустыми, чтобы смена типа не теряла уже введённое.
function schFill(s){
  if(!s.ovr)s.ovr=[];if(!s.valid)s.valid={from:"",to:""};
  if(!s.week)s.week=schW({});
  if(!s.cycle)s.cycle={len:4,start:schIso(new Date()),days:[[],[],[],[]]};
  if(!s.dates)s.dates=[];
  if(!s.astro)s.astro={win:"night",off1:0,off2:0,lat:55.75,lon:37.62,tz:3};
  return s;
}
let schSeq=1;
function schById(id){return SCHEDS.find(s=>s.id===id)||null}
function schName(id){const s=schById(id);return s?s.name:i18n("удалённое расписание")}
function grpById(id){return DAY_GROUPS.find(g=>g.id===id)||null}
function grpName(id){const g=grpById(id);return g?g.name:i18n("удалённая группа")}
const schMin=t=>{const[h,m]=String(t||"0:0").split(":").map(Number);return(h||0)*60+(m||0)};
const schHM=m=>{m=((Math.round(m)%1440)+1440)%1440;return String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0")};
// Интервал полей → минуты от полуночи дня начала; конец может быть больше 1440 (через полночь).
function schRaw(iv){const f=schMin(iv[0]),t=schMin(iv[1]);return[f,t<=f?t+1440:t]}
function schIso(d){const p=n=>String(n).padStart(2,"0");return`${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`}
function schDate(iso){const[y,m,d]=String(iso).split("-").map(Number);return new Date(y,(m||1)-1,d||1)}
function schAdd(d,n){const x=new Date(d.getFullYear(),d.getMonth(),d.getDate());x.setDate(x.getDate()+n);return x}
function schDow(d){return d.getDay()||7}
function schToday(){return schAdd(new Date(),0)}
function schUnion(l){
  const a=l.filter(([x,y])=>y>x).map(x=>[...x]).sort((p,q)=>p[0]-q[0]),o=[];
  a.forEach(x=>{const t=o[o.length-1];if(t&&x[0]<=t[1])t[1]=Math.max(t[1],x[1]);else o.push(x)});
  return o;
}
function schLen(l){return l.reduce((n,[a,b])=>n+b-a,0)}
function schDur(m){const h=Math.floor(m/60),mm=Math.round(m%60);return mm?`${h} ${i18n("ч")} ${mm} ${i18n("мин")}`:`${h} ${i18n("ч")}`}
function schDateText(iso,year){const d=schDate(iso);return`${d.getDate()} ${i18n(SCH_MONTHS_GEN[d.getMonth()])}${year?` ${d.getFullYear()}`:""}`}
function schDateShort(d){return`${d.getDate()} ${i18n(SCH_MON_SHORT[d.getMonth()])}`}
// ── Группы особых дней ──
function grpRuleHit(r,d){
  if(r.t==="ord"){
    if(r.month&&d.getMonth()+1!==+r.month)return false;
    if(schDow(d)!==+r.dow)return false;
    const day=d.getDate();
    if(r.nth==="last")return day+7>new Date(d.getFullYear(),d.getMonth()+1,0).getDate();
    return Math.ceil(day/7)===+r.nth;
  }
  if(!r.from)return false;
  const to=r.to&&r.to>=r.from?r.to:r.from,x=schIso(d);
  if(!r.yearly)return x>=r.from&&x<=to;
  const md=x.slice(5),a=r.from.slice(5),b=to.slice(5);
  return a<=b?md>=a&&md<=b:md>=a||md<=b;
}
function grpHit(g,d){return!!g&&!g._gone&&g.rules.some(r=>grpRuleHit(r,d))}
function grpNext(g,n,from){
  const out=[];let d=from||schToday();
  for(let k=0;k<800&&out.length<n;k++,d=schAdd(d,1))if(grpHit(g,d))out.push(d);
  return out;
}
function grpRuleText(r){
  if(r.t==="ord"){
    const nth=SCH_NTH.find(x=>String(x[0])===String(r.nth))||SCH_NTH[0],dw=(+r.dow||1)-1;
    return`${i18n(nth[SCH_DOW_G[dw]])} ${i18n(SCH_DAY_FULL[dw])} ${r.month?i18n(SCH_MONTHS_GEN[r.month-1]):i18n("каждого месяца")}`;
  }
  if(!r.from)return"—";
  const to=r.to&&r.to>r.from?r.to:"";
  if(!to)return r.yearly?`${schDateText(r.from)}, ${i18n("каждый год")}`:schDateText(r.from,true);
  return r.yearly?`${schDateText(r.from)} – ${schDateText(to)}, ${i18n("каждый год")}`:`${schDateText(r.from,true)} – ${schDateText(to,true)}`;
}
function grpText(g){return g.rules.length?g.rules.slice(0,3).map(grpRuleText).join("; ")+(g.rules.length>3?`; ${i18n("и ещё")} ${g.rules.length-3}`:""):i18n("дат нет")}
// Расписания, где группа стоит в особых днях: [{s, n (номера правил)}].
function grpUses(id){return SCHEDS.filter(s=>!s._gone).map(s=>({s,n:s.ovr.map((o,i)=>o.g===id?i:-1).filter(i=>i>=0)})).filter(x=>x.n.length)}
// ── Расчёт ──
// Свой день d без переноса из вчера: {iv (сырые, конец может уйти за полночь), src: base | ovr | out, n, also}.
function schOwn(s,d){
  if(!s)return{iv:[],src:"none"};
  const x=schIso(d),v=s.valid||{};
  if((v.from&&x<v.from)||(v.to&&x>v.to))return{iv:[],src:"out"};
  const hits=(s.ovr||[]).map((o,i)=>({o,i})).filter(h=>grpHit(grpById(h.o.g),d));
  if(hits.length){const{o,i}=hits[0];return{iv:schOvrIv(s,o),src:"ovr",n:i,also:hits.slice(1).map(h=>h.i)}}
  return{iv:schBase(s,d),src:"base"};
}
function schOvrIv(s,o){
  if(o.m==="none")return[];
  if(o.m==="full")return[[0,1440]];
  if(o.m==="same")return(s.week[(+o.dow||1)-1]||[]).map(schRaw);
  return(o.iv||[]).map(schRaw);
}
function schCycleDay(s,d){
  const c=s.cycle;if(!c||!c.start||!c.len)return-1;
  const n=Math.round((schAdd(d,0)-schDate(c.start))/864e5);
  return((n%c.len)+c.len)%c.len;
}
function schBase(s,d){
  if(s.kind==="always")return[[0,1440]];
  if(s.kind==="week")return(s.week[schDow(d)-1]||[]).map(schRaw);
  if(s.kind==="cycle"){const k=schCycleDay(s,d);return k<0?[]:(s.cycle.days[k]||[]).map(schRaw)}
  if(s.kind==="dates"){const e=s.dates.find(x=>x.d===schIso(d));return e?e.iv.map(schRaw):[]}
  if(s.kind==="astro")return schAstroIv(s,d);
  return[];
}
// День d целиком: свои интервалы плюс то, что перешло через полночь из вчера.
function schDay(s,d){
  const own=schOwn(s,d),prev=schOwn(s,schAdd(d,-1));
  const carry=prev.iv.filter(([,b])=>b>1440).map(([,b])=>[0,Math.min(b-1440,1440)]);
  return{iv:schUnion([...own.iv.map(([a,b])=>[a,Math.min(b,1440)]),...carry]),own,prev,carry};
}
function schActive(id,d){
  const s=typeof id==="string"?schById(id):id;if(!s||s._gone)return false;
  d=d||new Date();const m=d.getHours()*60+d.getMinutes();
  return schDay(s,d).iv.some(([a,b])=>m>=a&&m<b);
}
// Пустое ли расписание: за 400 дней вперёд ни минуты.
function schEmpty(s){
  if(!s||s.kind==="never")return true;
  let d=schToday();
  for(let k=0;k<400;k++,d=schAdd(d,1))if(schDay(s,d).iv.length)return false;
  return true;
}
// Восход и закат (алгоритм «Almanac for Computers»), в минутах местного времени объекта (tz — UTC±ч).
// null — солнце в этот день не встаёт или не садится; polar — «day» (полярный день) или «night».
function schSun(d,lat,lon,tz,rise){
  const R=Math.PI/180,N=Math.round((schAdd(d,0)-new Date(d.getFullYear(),0,0))/864e5),lh=lon/15;
  const t=N+((rise?6:18)-lh)/24,M=.9856*t-3.289;
  let L=(M+1.916*Math.sin(M*R)+.02*Math.sin(2*M*R)+282.634+720)%360;
  let RA=(Math.atan(.91764*Math.tan(L*R))/R+720)%360;
  RA=(RA+Math.floor(L/90)*90-Math.floor(RA/90)*90)/15;
  const sd=.39782*Math.sin(L*R),cd=Math.cos(Math.asin(sd));
  const ch=(Math.cos(90.833*R)-sd*Math.sin(lat*R))/(cd*Math.cos(lat*R));
  if(ch>1)return{m:null,polar:"night"};
  if(ch<-1)return{m:null,polar:"day"};
  const H=(rise?360-Math.acos(ch)/R:Math.acos(ch)/R)/15,T=H+RA-.06571*t-6.622;
  return{m:Math.round((((T-lh+(+tz||0))%24+48)%24)*60)};
}
function schSunDay(s,d){const a=s.astro;return{rise:schSun(d,+a.lat,+a.lon,a.tz,true),set:schSun(d,+a.lat,+a.lon,a.tz,false)}}
function schAstroIv(s,d){
  const a=s.astro,o1=+a.off1||0,o2=+a.off2||0,t=schSunDay(s,d);
  if(a.win==="day"){
    if(t.rise.m==null||t.set.m==null)return(t.rise.polar||t.set.polar)==="day"?[[0,1440]]:[];
    return[[t.rise.m+o1,t.set.m+o2]];
  }
  const n=schSunDay(s,schAdd(d,1));
  if(t.set.m==null)return t.set.polar==="night"?[[0,1440]]:[];
  return[[t.set.m+o1,1440+(n.rise.m==null?0:n.rise.m)+o2]];
}
// ── Подписи ──
function schIvText(iv){
  const[f,t]=iv;
  if(f===t)return f==="00:00"?i18n("круглосуточно"):`${i18n("сутки с")} ${f}`;
  return`${f}–${t}`;
}
function schListText(l){return l&&l.length?l.map(schIvText).join(", "):i18n("нет")}
function schMinText(l){return l.length?l.map(([a,b])=>b-a>=1440?i18n("круглосуточно"):`${schHM(a)}–${b>=1440?"24:00":schHM(b)}`).join(", "):i18n("не действует")}
// «пн–пт 08:00–20:00; сб, вс круглосуточно» — дни с одинаковыми интервалами вместе.
function schWeekText(w){
  const g=new Map();
  w.forEach((l,i)=>{if(!l.length)return;const k=JSON.stringify(l);if(!g.has(k))g.set(k,[]);g.get(k).push(i+1)});
  return[...g].map(([k,days])=>`${ruleDaysText(days)} ${schListText(JSON.parse(k))}`).join("; ")||i18n("ни в один день");
}
function schOvrText(o){
  if(o.m==="none")return i18n("не действует");
  if(o.m==="full")return i18n("круглосуточно");
  if(o.m==="same")return`${i18n("как в обычный")} ${i18n(RULE_DAYS[(+o.dow||1)-1])}`;
  return schListText(o.iv);
}
function schBaseText(s){
  if(s.kind==="always")return i18n("круглосуточно");
  if(s.kind==="never")return i18n("никогда");
  if(s.kind==="week")return schWeekText(s.week);
  if(s.kind==="cycle"){const c=s.cycle,on=c.days.filter(l=>l.length).length;return`${i18n("цикл")} ${c.len} ${i18n(plural(c.len,"день|дня|дней"))} ${i18n("с")} ${c.start?schDateText(c.start,true):"—"}: ${on} ${i18n(plural(on,"день|дня|дней"))} ${i18n("с интервалами")}`}
  if(s.kind==="dates"){const n=s.dates.length;return n?`${n} ${i18n(plural(n,"дата|даты|дат"))}: ${s.dates.slice(0,3).map(x=>x.d?schDateShort(schDate(x.d)):"—").join(", ")}${n>3?"…":""}`:i18n("дат нет")}
  if(s.kind==="astro"){
    const a=s.astro,off=x=>+x?` ${+x>0?"+":"−"}${Math.abs(+x)} ${i18n("мин")}`:"";
    return a.win==="day"?`${i18n("от рассвета")}${off(a.off1)} ${i18n("до заката")}${off(a.off2)}`:`${i18n("от заката")}${off(a.off1)} ${i18n("до рассвета")}${off(a.off2)}`;
  }
  return"—";
}
// Одной строкой: образец и особые дни. short — без особых дней.
function schText(s,short){
  if(!s)return i18n("расписание удалено");
  const base=schBaseText(s);
  if(short||!s.ovr.length)return base;
  return`${base} · ${i18n("особые дни")}: ${s.ovr.map(o=>`«${grpName(o.g)}» — ${schOvrText(o)}`).join(", ")}`;
}
// Где используется: режимы и условия «Время» правил.
function schUses(id){
  const u=[];
  umList().forEach(m=>{if(m.sched===id)u.push({k:"mode",id:m.id,name:m.name,what:i18n("режим")})});
  rules.forEach(r=>{if((r.cond||[]).some(c=>c.kind==="time"&&c.sched===id))u.push({k:"rule",id:r.id,name:r.name,what:i18n("условие «Время» правила")})});
  return u;
}
function schUseGo(u){return u.k==="mode"?"ruleOpen('modes',true)":`ruleOpen('${u.id}',true)`}
function schOwnText(s){
  if(!s||!s.own)return"";
  if(s.own.k==="rule"){const r=rules.find(x=>x.id===s.own.id);return r?`${i18n("правило")} «${r.name}»`:i18n("удалённое правило")}
  return i18n("окно обслуживания (устарело)")   // расписание окна, которое завёл прежний клиент: окна консоль не показывает
}
// ── Выбор расписания на месте использования ──
// own — какое место выбирает: его «местное» расписание есть в списке, чужих — нет.
function schPickHtml(cur,on,own,label){
  const mine=s=>own&&s.own&&s.own.k===own.k&&s.own.id===own.id;
  const ok=SCHEDS.filter(s=>!s._gone&&(!s._pend||s.id===cur));
  const o=s=>`<option value="${s.id}" ${s.id===cur?"selected":""}>${escHtml(s.name)}${s._pend?` (${i18n("удаляется")})`:""}</option>`;
  const here=ok.filter(s=>mine(s)||(s.own&&s.id===cur)),pub=ok.filter(s=>!s.own&&!s.builtin),bi=ok.filter(s=>s.builtin);
  return`<select aria-label="${escHtml(i18n(label||"Расписание"))}" ${onEv("change",on)}>
    ${cur&&!schById(cur)?`<option value="" selected disabled>${i18n("— удалено —")}</option>`:""}
    ${!cur?`<option value="" selected disabled>${i18n("Выберите расписание")}</option>`:""}
    ${here.length?`<optgroup label="${i18n("Только здесь")}">${here.map(o).join("")}</optgroup>`:""}
    <optgroup label="${i18n("Общие")}">${pub.map(o).join("")}</optgroup>
    <optgroup label="${i18n("Встроенные")}">${bi.map(o).join("")}</optgroup>
    <optgroup label="${i18n("Ещё")}"><option value="__new">${i18n("Новое общее расписание…")}</option>${own&&!here.some(mine)?`<option value="__here">${i18n("Задать только здесь…")}</option>`:""}</optgroup>
  </select>`;
}
// Новое расписание: копия from (без встроенности и владельца) или «будни 08:00–20:00».
function schBlank(o={}){
  const b=o.from&&!o.from.builtin?ruleClone(o.from):null;
  const s=schFill(b?{...b,id:"",builtin:false}:{kind:o.from&&o.from.kind==="always"?"always":"week",week:schW({"1,2,3,4,5":[["08:00","20:00"]]}),ovr:[]});
  s.id="s"+(++schSeq)+"_"+Date.now().toString(36);s.name=o.name||i18n(b?"Копия":"Новое расписание")+(b?` — ${b.name}`:"");
  delete s.builtin;delete s._pend;delete s.own;if(o.own)s.own=o.own;
  return s;
}
// Ошибки, из-за которых сохранить нельзя.
// Название расписания — не длиннее 100 знаков, как у Axxon One (web-configurator TimeZoneEditor). В контракте предела нет: решение владельца макета (F108)
const SCH_NAME_MAX=100;
function schErr(s){
  if(!String(s.name||"").trim())return"Указать название расписания";
  if([...String(s.name).trim()].length>SCH_NAME_MAX)return"Название расписания — не длиннее 100 знаков";
  const bad=l=>(l||[]).some(iv=>!/^\d\d:\d\d$/.test(iv[0]||"")||!/^\d\d:\d\d$/.test(iv[1]||""));
  if(s.kind==="week"&&s.week.some(bad))return"У интервала не задано начало или конец";
  if(s.kind==="cycle"){if(!s.cycle.start)return"Указать дату начала цикла";if(s.cycle.days.some(bad))return"У интервала не задано начало или конец"}
  if(s.kind==="dates"){if(s.dates.some(x=>!x.d))return"У даты не выбран день";if(s.dates.some(x=>bad(x.iv)))return"У интервала не задано начало или конец"}
  if(s.ovr.some(o=>o.m==="custom"&&bad(o.iv)))return"В особых днях у интервала не задано начало или конец";
  if(s.valid.from&&s.valid.to&&s.valid.to<s.valid.from)return"Срок действия: конец раньше начала";
  return"";
}
function schWhenText(t){
  const k=Math.round((schAdd(t,0)-schToday())/864e5),hm=schHM(t.getHours()*60+t.getMinutes());
  return k===0?hm:k===1?`${hm} ${i18n("завтра")}`:`${hm} ${schDateShort(t)}`;
}
// Одна полоса «Сейчас не действует»: приглушение (со «Снять сейчас»), окно обслуживания, невыполненный режим.
// Что о правиле говорит сервер: Rule.status, слово причины — как есть
const RULE_SRV_STATUS={watching:"следит за событиями",refused:"отказано",unfit:"не годится",unchecked:"не проверено",off:"выключено режимом"};
// «Не проверено» о многих устройствах: число, первые три имени и «Показать все» (тупик прохода 2026-12-10: абзац
// о 15 устройствах без связи пугал, хотя делать ничего не нужно). Только когда каждая часть причины — «имя»: …,
// как пишет встроенный сервер; другую причину (RuleStatus.reason — слова сервера) форма показывает как есть.
// Полный список раскрывается плавно, без перерисовки: строки ниже съезжают, а не прыгают (docs/design-rules.md).
let ruleSrvOpen="";   // id правила, у которого список раскрыт
function ruleSrvOpenSet(v){return ruleSrvOpen=v}
function ruleSrvParts(s){
  if(s.state!=="unchecked"||!s.reason)return null;
  const parts=String(s.reason).split(/; (?=«)/);
  return parts.length>3&&parts.every(x=>/^«[^»]+»: /.test(x))?parts:null;
}
function ruleSrvToggle(id,btn){
  const sec=btn&&btn.parentElement&&btn.parentElement.nextElementSibling;if(!sec)return;
  const open=sec.classList.toggle("closed")===false;
  sec.firstElementChild.inert=!open;   // скрытый список не читает экранный диктор и не берёт фокус
  ruleSrvOpen=open?id:"";
  btn.setAttribute("aria-expanded",String(open));btn.textContent=i18n(open?"Свернуть":"Показать все");
}
// Причина кодом («rule.targetGone») — не слова для человека. Саму ошибку называет плашка карточки над формой,
// строка сервера говорит, что из неё следует; кода, которому нет слов в консоли, не прячем (проход 2026-12-15)
function ruleSrvCodeText(r,code){
  if(ruleIssues(r).length)return i18n("Правило не запускается, пока ошибка не исправлена.");
  if(ruleDraft&&ruleDraft.id===r.id&&ruleDiff().length)return i18n("Сервер проверит правило ещё раз после «Применить».");
  return`${i18n("Код причины")}: ${code}.`;
}
function ruleSrvStatusHtml(r){
  const s=r.status;if(!s||s.state==="off")return"";   // «выключено режимом» уже сказано полосой «Сейчас не действует»
  if(s.state==="refused"&&/^[a-z]+(\.[a-zA-Z]+)+$/.test(s.reason||""))
    return`<p class="sub" data-rule-status="refused">${i18n("Сервер")}: ${i18n(RULE_SRV_STATUS.refused)}. ${escHtml(ruleSrvCodeText(r,s.reason))}</p>`;
  // «Не проверено» говорит, что делать: правило работает, сервер проверит устройства на связи (Rule.status в контракте)
  const todo=s.state==="unchecked"?` ${i18n("Правило работает. Сервер проверит устройства, когда связь с ними появится.")}`:"";
  const parts=ruleSrvParts(s),head=`${i18n("Сервер")}: ${i18n(RULE_SRV_STATUS[s.state]||s.state)}`;
  // «Следит за событиями» — с числом устройств, чьи события правило ждёт: то же число, что в «Составе» (проход 2026-12-10)
  if(s.state==="watching"&&!s.reason){
    const ids=new Set();(r.when||[]).forEach(t=>{if(t.ref&&t.ref!=="$src")refNodes(t.ref,ruleSlotKind("when",t).devTypes).forEach(n=>ids.add(n.id))});
    if(ids.size)return`<p class="sub" data-rule-status="watching">${head}. ${i18n("Устройств в событиях правила")}: ${ids.size}.</p>`;
  }
  if(!parts)return`<p class="sub" data-rule-status="${escHtml(s.state)}">${head}${s.reason?` — ${escHtml(s.reason)}.`:""}${escHtml(todo)}</p>`;
  const open=ruleSrvOpen===r.id,id=`rl-srv-${escHtml(r.id)}`,names=parts.slice(0,3).map(x=>x.match(/^«[^»]+»/)[0]).join(", ");
  // У всех частей одна причина («нет связи…», как пишет встроенный сервер) — она идёт словами в короткий вид
  const off=parts.every(x=>/^«[^»]+»: нет связи/.test(x));
  const short=`${rulePl(parts.length,off?"{n} устройство без связи|{n} устройства без связи|{n} устройств без связи":"{n} устройство|{n} устройства|{n} устройств")}: ${names} ${i18n("и ещё {n}").replace("{n}",parts.length-3)}`;
  return`<p class="sub" data-rule-status="${escHtml(s.state)}">${head} — ${escHtml(short)}.${escHtml(todo)} <button type="button" class="lk lk-act" aria-expanded="${open}" aria-controls="${id}" ${onEv("click",["ruleSrvToggle",r.id,onEv.el])}>${i18n(open?"Свернуть":"Показать все")}</button></p>`+
    `<div class="cs-sec${open?"":" closed"}" id="${id}"><div class="cs-body"${open?"":" inert"}><div class="cs-bin"><div class="sub">${parts.map(x=>`<div>${escHtml(x)}</div>`).join("")}</div></div></div></div>`;
}
// Число со словом: по-русски три формы, по-английски — одна вещь или много (plural() выбирает русскую форму,
// и «21 устройство» по-английски стало бы «21 device»)
function rulePl(n,forms){const f=String(forms).split("|");return i18n(uiLang==="ru"?plural(n,forms):n===1?f[0]:f[2]).replace("{n}",n)}
function ruleStatusBand(r){
  const m=ruleMuteNow(r),w=ruleMaintNow(r),parts=[];
  if(m)parts.push(`${i18n("приглушено до")} ${escHtml(ruleMuteTill(m))}${m.why?` (${escHtml(m.by)}: ${escHtml(m.why)})`:""} · <button type="button" class="lk lk-act" ${onEv("click",["ruleMuteSetTo",[r.id],null])}>${i18n("Снять сейчас")}</button>`);
  const wn=ruleWindowNow(r);
  if(wn)parts.push(escHtml(wn.reason));
  if(w)parts.push(`${i18n("Режим")} «${escHtml(i18n(w.name))}» ${i18n("выключил правило")} (${escHtml(umNowText())}) · <button type="button" class="lk lk-act" ${onEv("click",["ruleOpen","modes",true])}>${i18n("Режимы")}</button>`);
  return parts.length?`<div class="nt" role="status">${ruleMuteIc()} ${i18n("Сейчас не действует")}: ${parts.join("; ")}</div>`:"";
}
// Фраза-итог — не больше двух строк; полный текст раскрывается кнопкой.
let ruleSumOpen=false;
function ruleSumHtml(r){
  const t=ruleSummary(r),long=t.length>150;
  return`<span class="rl-clamp ${ruleSumOpen||!long?"":"c2"}" data-tip="${escHtml(ruleSummary(r,false,true))}">${escHtml(t)}</span>${long?` <button type="button" class="lk lk-act" aria-expanded="${ruleSumOpen}" ${onEv("click",["ruleSumToggle"])}>${i18n(ruleSumOpen?"Свернуть":"Показать полностью")}</button>`:""}`;
}
function ruleSumToggle(){ruleSumOpen=!ruleSumOpen;paint()}
// Сообщение для экранного диктора: объявляется один раз после перерисовки.
let ruleLiveMsg="";
function ruleLiveMsgSet(v){return ruleLiveMsg=v}
function ruleLiveTake(){const m=ruleLiveMsg;ruleLiveMsg="";return m}
function ruleMore(e,id){
  e.stopPropagation();
  const r=rules.find(x=>x.id===id),menu=document.getElementById("tctx"),btn=e.currentTarget;if(!r||!menu)return;
  menu.innerHTML=[
    ruleMuteNow(r)?tctxItem(i18n("Снять приглушение"),`ruleMuteSetTo(['${id}'],null)`):tctxItem(`${i18n("Приглушить")}…`,`ruleMuteOpen(['${id}'])`),
    tctxItem(i18n("Дублировать"),`closeTreeCtx();ruleDuplicate('${id}')`),
    tctxSep(),
    tctxItem(`${i18n("Удалить")}…`,`ruleDeleteAsk(['${id}'])`)].join("");
  menu.classList.add("open");menu.style.left="0px";menu.style.top="0px";
  const b=btn.getBoundingClientRect(),mw=menu.offsetWidth,mh=menu.offsetHeight;
  menu.style.left=Math.max(8,Math.min(Math.round(b.right-mw),innerWidth-mw-8))+"px";
  menu.style.top=Math.round(b.bottom+4+mh>innerHeight-8?Math.max(8,b.top-mh-4):b.bottom+4)+"px";
}
function ruleIdleNote(r){
  const m=ruleMuteNow(r),w=ruleMaintNow(r);
  return[m?`${i18n("приглушено до")} ${ruleMuteTill(m)}`:"",w?`${i18n("выключено режимом")} «${i18n(w.name)}»`:ruleWindowNow(r)?i18n("выключено окном обслуживания"):""].filter(Boolean).join("; ");
}
// ── Редактор расписания ──
// Один редактор на двух местах: страница «Расписания» (k="p") и окно поверх любого места,
// где расписание выбирают (k="d"): режимы, условие «Время», окна обслуживания. Правка идёт в
// копии; «Сохранить» кладёт её в библиотеку сразу, с «Отменить» в уведомлении.
let schEd=null,schDlg=null,schLast=null
function schLastSet(v){return schLast=v}
const schDlgSeen={key:null};
function schE(k){return k==="d"?schDlg:schEd}
function schEdNew(s,k,o={}){
  const d=schFill(ruleClone(s)),t=schIso(new Date());
  return{k,id:s.id,d,base:o.isNew?"":JSON.stringify(d),isNew:!!o.isNew,onSave:o.onSave||null,onCancel:o.onCancel||null,from:o.from||null,month:t.slice(0,7),day:t,
    view:"grid",mode:"add",hist:[],fut:[],copy:null,copySel:[],lpend:[]};
}
function schDirty(e){return!!e&&(e.isNew||JSON.stringify(e.d)!==e.base)}
function schRO(e){const s=schById(e.id);return!!(e.d.builtin||(s&&s._pend))}
function schRepaint(k){afterPress(k==="d"?schDlgPaint:paint)}
// Шаг назад и шаг вперёд: каждая правка кладёт снимок до неё; новая правка стирает шаги вперёд.
function schMut(k,fn){const e=schE(k);if(!e||schRO(e))return;const was=JSON.stringify(e.d);fn(e.d);if(JSON.stringify(e.d)!==was){(e.hist||(e.hist=[])).push(was);if(e.hist.length>100)e.hist.shift();e.fut=[]}schRepaint(k)}
function schUndo(k){const e=schE(k);if(!e||!(e.hist||[]).length)return;(e.fut||(e.fut=[])).push(JSON.stringify(e.d));e.d=JSON.parse(e.hist.pop());e.copy=null;schRepaint(k)}
function schRedo(k){const e=schE(k);if(!e||!(e.fut||[]).length)return;e.hist.push(JSON.stringify(e.d));e.d=JSON.parse(e.fut.pop());e.copy=null;schRepaint(k)}
// Ctrl+Z и Ctrl+Shift+Z (Ctrl+Y) вне полей ввода: окно расписания, если открыто, иначе страница
onListen(import.meta.url,document,"keydown",ev=>{
  if(!(ev.ctrlKey||ev.metaKey)||ev.altKey)return;
  const t=ev.target,typing=t&&(t.tagName==="INPUT"||t.tagName==="TEXTAREA"||t.isContentEditable);if(typing)return;
  if(document.getElementById("confirm")?.classList.contains("open"))return;   // под окном вопроса редактор не меняем
  const k=schDlg?"d":(schEd&&app==="rules"&&String(rule).startsWith("sch:")?"p":null);if(!k)return;
  const key=ev.code==="KeyZ"?"z":ev.code==="KeyY"?"y":"";   // по клавише, а не по букве: Ctrl+Z работает и в русской раскладке
  if(key==="z"&&!ev.shiftKey){ev.preventDefault();schUndo(k)}
  else if(key==="y"||(key==="z"&&ev.shiftKey)){ev.preventDefault();schRedo(k)}
});
// Окошко «Копировать в…» — слой Escape (ESC_LAYERS) выше окна расписания: Esc закрывает только окошко
function schCopyLayer(){return schDlg&&schDlg.copy!=null?schDlg:(schEd&&schEd.copy!=null&&app==="rules"&&String(rule).startsWith("sch:")?schEd:null)}
// Путь к списку интервалов: w:<день> | c:<день цикла> | d:<дата> | o:<правило особых дней>.
function schIvList(s,p){
  const[t,i]=p.split(":"),n=+i;
  if(t==="w")return s.week[n];
  if(t==="c")return s.cycle.days[n]||(s.cycle.days[n]=[]);
  if(t==="d")return s.dates[n].iv;
  return s.ovr[n].iv||(s.ovr[n].iv=[]);
}
// Пересекающиеся интервалы — в один. Один интервал длится не больше суток ([a, a] — 24 часа), а слитый может
// выйти дольше: сутки и утро следующего дня. Тогда — два интервала по 24 часа, от начала и до конца: время
// не пропадает и остаётся у того же дня (особые дни и срок действия смотрят, чей это интервал).
function schNorm(l){
  const out=[];
  schUnion(l.map(schRaw)).forEach(([a,b])=>{
    if(b-a<1440)out.push([schHM(a),schHM(b)]);
    else if(b-a===1440)out.push([schHM(a),schHM(a)]);
    else out.push([schHM(a),schHM(a)],[schHM(b),schHM(b)]);
  });
  l.splice(0,l.length,...out);
}
// Поля времени пишут значение по уходу из поля и по Enter, не на каждое change: перерисовка забирала фокус,
// и минуты после часов набрать было нельзя. То же значение или пустое — без правки и без перерисовки
function schIvSet(k,p,j,n,v){const e=schE(k);if(!e||!v||schIvList(e.d,p)[j]?.[n]===v)return;schMut(k,s=>{const l=schIvList(s,p);if(l[j])l[j][n]=v})}
function schIvDel(k,p,j){schMut(k,s=>{schIvList(s,p).splice(j,1)})}
function schIvAdd(k,p){schMut(k,s=>{
  const l=schIvList(s,p),last=l[l.length-1];
  if(!last){l.push(["09:00","18:00"]);return}
  const a=schRaw(last)[1]%1440;l.push([schHM(a+60),schHM(a+120)]);
})}
function schSetName(k,v){schMut(k,s=>{s.name=v})}
function schSetKind(k,v){const e0=schE(k);if(e0){e0.mode="add";e0.copy=null}schMut(k,s=>{s.kind=v;if(v!=="week")s.ovr.forEach(o=>{if(o.m==="same")o.m="none"})})}
const SCH_TPL=[["wd8","Будни 08:00–20:00",{"1,2,3,4,5":[["08:00","20:00"]]}],["wd9","Будни 09:00–18:00",{"1,2,3,4,5":[["09:00","18:00"]]}],
  ["night","Каждый день 20:00–08:00",{"1,2,3,4,5,6,7":[["20:00","08:00"]]}],["we","Суббота и воскресенье целиком",{"6,7":[["00:00","00:00"]]}],
  ["all","Каждый день круглосуточно",{"1,2,3,4,5,6,7":[["00:00","00:00"]]}],["clr","Очистить все дни",{}]];
function schTpl(k,v){const t=SCH_TPL.find(x=>x[0]===v);if(t)schMut(k,s=>{s.week=schW(t[2])})}
// «Копировать в…»: день-источник и отмеченные дни недели
function schCopyOpen(k,i){const e=schE(k);if(!e)return;e.copy=e.copy===i?null:i;e.copySel=[];schRepaint(k)}
function schCopyTick(k,j,on){const e=schE(k);if(!e)return;const l=new Set(e.copySel||[]);on?l.add(j):l.delete(j);e.copySel=[...l];schRepaint(k)}
function schCopyAll(k){const e=schE(k);if(!e)return;const all=[0,1,2,3,4,5,6].filter(j=>j!==e.copy);e.copySel=(e.copySel||[]).length===all.length?[]:all;schRepaint(k)}
function schCopyGo(k){const e=schE(k);if(!e||e.copy==null)return;const src=e.copy,to=e.copySel||[];e.copy=null;if(!to.length){schRepaint(k);return}schMut(k,s=>{to.forEach(j=>{s.week[j]=ruleClone(s.week[src])})})}
function schSetMode(k,v){const e=schE(k);if(e){e.mode=v;schRepaint(k)}}
function schSetView(k,v){const e=schE(k);if(e){e.view=v;e.copy=null;e.mode="add";schRepaint(k)}}
// Стирать выделением можно только в виде «По дням» недели — там есть переключатель режима
const schErasing=e=>e.mode==="erase"&&e.d.kind==="week"&&e.view!=="list";
// Вид «Список интервалов»: строки — одинаковые интервалы [с, до] и дни недели, где они есть.
// Данные — по-прежнему по дням недели (контракт week[7]); строка без дней живёт только в редакторе.
function schGroups(e){
  const m=new Map();
  e.d.week.forEach((l,i)=>l.forEach(iv=>{const key=iv[0]+"-"+iv[1];if(!m.has(key))m.set(key,{iv:[iv[0],iv[1]],days:[]});m.get(key).days.push(i)}));
  const rows=[...m.values()].sort((a,b)=>schRaw(a.iv)[0]-schRaw(b.iv)[0]||schRaw(a.iv)[1]-schRaw(b.iv)[1]);
  return rows.concat((e.lpend||[]).map((iv,pi)=>({iv,days:[],pend:true,pi})));
}
const schSame=(a,b)=>a[0]===b[0]&&a[1]===b[1];
// pi — номер новой строки без дней (e.lpend), null — строка из данных
function schLsDay(k,f,t,j,on,pi){schLsPendDrop(k,pi,on);schMut(k,s=>{const l=s.week[j];if(on){l.push([f,t]);schNorm(l)}else{const i=l.findIndex(x=>schSame(x,[f,t]));if(i>=0)l.splice(i,1)}})}
function schLsAll(k,f,t,on,pi){schLsPendDrop(k,pi,on);schMut(k,s=>{s.week.forEach(l=>{const i=l.findIndex(x=>schSame(x,[f,t]));if(i>=0)l.splice(i,1);if(on){l.push([f,t]);schNorm(l)}})})}
function schLsPendDrop(k,pi,on){const e=schE(k);if(on&&e&&e.lpend&&pi!=null&&e.lpend[pi])e.lpend.splice(pi,1)}
function schLsTime(k,f,t,n,v,pi){
  const e=schE(k);if(!e||!v||v===(n?t:f))return;
  if(pi!=null){const x=e.lpend[pi];if(x&&x[n]!==v){x[n]=v;schRepaint(k)}return}
  schMut(k,s=>{s.week.forEach(l=>{const i=l.findIndex(x=>schSame(x,[f,t]));if(i>=0){l[i]=n?[f,v]:[v,t];schNorm(l)}})});
}
function schLsDel(k,f,t,pi){const e=schE(k);if(!e)return;if(pi!=null){e.lpend.splice(pi,1);schRepaint(k);return}schMut(k,s=>{s.week.forEach(l=>{const i=l.findIndex(x=>schSame(x,[f,t]));if(i>=0)l.splice(i,1)})})}
function schLsAdd(k){const e=schE(k);if(!e||schRO(e))return;(e.lpend||(e.lpend=[])).push(["09:00","18:00"]);schRepaint(k)}
// Стереть отрезок [lo, hi] минут суток дня p. Интервал через полночь: его утренняя часть — в следующих сутках,
// поэтому стирание правит и предыдущий день (часть, что переходит в эти сутки), а кусок после полуночи уходит
// в следующий день. У дат и особых дней соседних суток нет: интервал через полночь, который пришлось бы так делить,
// остаётся как был.
function schNb(s,p,d){const[t,i]=p.split(":"),n=+i;if(t==="w")return"w:"+((n+d+7)%7);if(t==="c"){const L=s.cycle.days.length;return"c:"+((n+d+L)%L)}return null}
const schIvOut=([a,b])=>b-a>=1440?[schHM(a),schHM(a)]:[schHM(a),schHM(b)];
function schErase(s,p,lo,hi){
  // l — список, [x, y] — что стереть в минутах его суток; spill — куда уходят куски после полуночи
  const cut=(l,x,y,spill)=>{
    const keep=[],moved=[];
    l.forEach(iv=>{
      const[a,b]=schRaw(iv);
      if(b<=x||a>=y){keep.push(iv);return}
      const parts=[];if(a<x)parts.push([a,x]);if(b>y)parts.push([y,b]);
      if(!spill&&parts.some(([u])=>u>=1440)){keep.push(iv);return}
      parts.forEach(([u,v])=>{if(v<=u)return;if(u>=1440)moved.push([u-1440,v-1440]);else keep.push(schIvOut([u,v]))});
    });
    l.splice(0,l.length,...keep);
    return moved;
  };
  const nx=schNb(s,p,1),pv=schNb(s,p,-1);
  if(pv){const back=cut(schIvList(s,pv),lo+1440,hi+1440,true),own=schIvList(s,p);back.forEach(x=>own.push(schIvOut(x)));schNorm(own)}
  const fwd=cut(schIvList(s,p),lo,hi,!!nx);
  if(nx&&fwd.length){const l=schIvList(s,nx);fwd.forEach(x=>l.push(schIvOut(x)));schNorm(l)}
  schNorm(schIvList(s,p));
}
function schCycLen(k,v){schMut(k,s=>{const n=Math.max(1,Math.min(31,parseInt(v,10)||1)),d=s.cycle.days;while(d.length<n)d.push([]);d.length=n;s.cycle.len=n})}
function schCycStart(k,v){schMut(k,s=>{s.cycle.start=v})}
function schDateAdd(k){schMut(k,s=>{const last=s.dates[s.dates.length-1];s.dates.push({d:schIso(schAdd(last&&last.d?schDate(last.d):schToday(),1)),iv:[["09:00","18:00"]]})})}
function schDateSet(k,i,v){schMut(k,s=>{s.dates[i].d=v;s.dates.sort((a,b)=>String(a.d).localeCompare(String(b.d)))})}
function schDateDel(k,i){schMut(k,s=>{s.dates.splice(i,1)})}
function schAstro(k,f,v){schMut(k,s=>{s.astro[f]=f==="win"?v:(parseFloat(String(v).replace(",","."))||0)})}
function schValid(k,f,v){schMut(k,s=>{s.valid[f]=v})}
// «Что делать в особые дни» для группы gid: "" — как обычно (записи нет), иначе запись overrides создаётся или меняется
function schOvrPick(k,gid,v){schMut(k,s=>{
  const i=s.ovr.findIndex(o=>o.g===gid);
  if(!v){if(i>=0)s.ovr.splice(i,1);return}
  const o=i>=0?s.ovr[i]:s.ovr[s.ovr.push({g:gid,m:v})-1];o.m=v;
  if(v==="custom"&&!(o.iv||[]).length)o.iv=[["09:00","15:00"]];
  if(v==="same"&&!o.dow)o.dow=6;
})}
function schOvrSet(k,i,f,v){schMut(k,s=>{const o=s.ovr[i];o[f]=f==="dow"?+v:v;if(f==="m"&&v==="custom"&&!(o.iv||[]).length)o.iv=[["09:00","15:00"]];if(f==="m"&&v==="same"&&!o.dow)o.dow=6})}
function schOvrMove(k,i,d){schMut(k,s=>{const j=i+d;if(j<0||j>=s.ovr.length)return;[s.ovr[i],s.ovr[j]]=[s.ovr[j],s.ovr[i]]})}
function schCalMonth(k,d){
  const e=schE(k);if(!e)return;
  if(!d){const t=schIso(new Date());e.month=t.slice(0,7);e.day=t}
  else{const[y,m]=e.month.split("-").map(Number),x=new Date(y,m-1+d,1);e.month=schIso(x).slice(0,7)}
  schRepaint(k);
}
function schCalPick(k,iso){const e=schE(k);if(e){e.day=iso;schRepaint(k)}}
// Проведите по полосе — добавится интервал (шаг 5 минут, время видно над выделением); пересечения сольются.
// В режиме «Стирать» выделение убирает время. Выделение по нескольким строкам (дни недели, дни цикла) меняет
// те же часы во всех строках сразу (как в веб-конфигураторе Axxon One).
let schDrag=null;
function schBarDown(ev){
  if(ev.button!==0)return;
  const bar=ev.currentTarget,k=bar.dataset.k,p=bar.dataset.p,e=schE(k);if(!e||schRO(e))return;
  const pre=p.split(":")[0],erase=schErasing(e)&&pre==="w";
  const rowsEl=bar.closest(".sch-rows"),multi=pre==="w"||pre==="c";
  const bars=multi&&rowsEl?[...rowsEl.querySelectorAll(`.sch-bar[data-p^="${pre}:"]`)]:[bar];
  const rc=bar.getBoundingClientRect(),at=x=>Math.max(0,Math.min(1440,Math.round((x-rc.left)/rc.width*288)*5));
  const i0=bars.indexOf(bar);
  const rowAt=y=>{let best=i0,d=1e9;bars.forEach((b,i)=>{const r=b.getBoundingClientRect(),c=(r.top+r.bottom)/2,dd=Math.abs(y-c);if(dd<d){d=dd;best=i}});return best};
  schDrag={a:at(ev.clientX),b:at(ev.clientX),r0:i0,r1:i0};
  const ghosts=[];
  const lab=document.createElement("span");lab.className="sch-glab"+(erase?" er":"");
  const draw=()=>{
    const lo=Math.min(schDrag.a,schDrag.b),hi=Math.max(schDrag.a,schDrag.b),r0=Math.min(schDrag.r0,schDrag.r1),r1=Math.max(schDrag.r0,schDrag.r1);
    ghosts.splice(0).forEach(g=>g.remove());
    for(let r=r0;r<=r1;r++){const g=document.createElement("span");g.className="sch-blk ghost"+(erase?" er":"");g.style.left=lo/14.4+"%";g.style.width=(hi-lo)/14.4+"%";bars[r].appendChild(g);ghosts.push(g)}
    const tr=bars[r0].getBoundingClientRect();lab.style.left=(tr.left+(lo+hi)/2/1440*tr.width)+"px";lab.style.top=(tr.top-20)+"px";lab.textContent=`${erase?i18n("Стереть")+" ":""}${schHM(lo)}–${hi>=1440?"24:00":schHM(hi)}${r1>r0?` · ${i18n("дней")}: ${r1-r0+1}`:""}`;if(!lab.parentNode)document.body.appendChild(lab);
  };
  draw();
  try{bar.setPointerCapture(ev.pointerId)}catch(err){}
  bar.onpointermove=m=>{schDrag.b=at(m.clientX);schDrag.r1=rowAt(m.clientY);draw()};
  bar.onpointerup=bar.onpointercancel=()=>{
    const lo=Math.min(schDrag.a,schDrag.b),hi=Math.max(schDrag.a,schDrag.b),r0=Math.min(schDrag.r0,schDrag.r1),r1=Math.max(schDrag.r0,schDrag.r1);schDrag=null;
    bar.onpointermove=bar.onpointerup=bar.onpointercancel=null;
    ghosts.forEach(g=>g.remove());lab.remove();
    if(hi-lo<5)return;
    const ps=bars.slice(r0,r1+1).map(b=>b.dataset.p);
    schMut(k,s=>{ps.forEach(pp=>{if(erase)schErase(s,pp,lo,hi);else{const l=schIvList(s,pp);l.push([schHM(lo),hi>=1440?"00:00":schHM(hi)]);schNorm(l)}})});
  };
  ev.preventDefault();
}
// ── Разметка редактора ──
const schPc=m=>(m/14.4).toFixed(3)+"%";
function schBarHtml(raw,carry,now,k,p,ro){
  const blk=(a,b,cls,tip)=>`<span class="sch-blk ${cls}" style="left:${schPc(a)};width:${schPc(Math.max(b-a,6))}" data-tip="${escHtml(tip)}"></span>`;
  return`<div class="sch-bar ${ro?"ro":""}" ${k?`data-k="${k}" data-p="${p}"`:""} ${ro||!k?"":`${onEv("pointerdown",["schBarDown",onEv.event])} data-tip="${i18n(String(p).startsWith("w:")&&schE(k)&&schErasing(schE(k))?"Провести мышью, чтобы стереть время":"Проведите мышью, чтобы добавить интервал")}"`}>${
    carry.map(([a,b])=>blk(a,b,"carry",i18n("продолжение интервала с предыдущего дня"))).join("")}${
    raw.map(([a,b])=>blk(a,Math.min(b,1440),b>1440?"x":"",`${schHM(a)}–${schHM(b)}${b>1440?" "+i18n("(до следующего дня)"):""}`)).join("")}${
    now!=null?`<span class="sch-now" style="left:${schPc(now)}" data-tip="${i18n("Сейчас")} ${schHM(now)}"></span>`:""}</div>`;
}
function schRulerHtml(){return`<div class="sch-row sch-rul" aria-hidden="true"><span></span><div class="sch-rl">${[0,3,6,9,12,15,18,21,24].map(h=>`<span style="left:${h/24*100}%">${h}</span>`).join("")}</div><span></span></div>`}
function schRowHtml(e,label,list,p,o={}){
  const ro=schRO(e),k=e.k;
  const ivs=(list||[]).map((iv,j)=>`<span class="sch-iv"><input type="time" value="${escHtml(iv[0])}" ${ro?"disabled":""} aria-label="${escHtml(label)}: ${i18n("начало интервала")} ${j+1}" ${onEv("blur",["schIvSet",`${k}`,`${p}`,j,0,onEv.value])} ${onEv("keydown",onEv.key("Enter"),["schIvSet",`${k}`,`${p}`,j,0,onEv.value])}><span>–</span><input type="time" value="${escHtml(iv[1])}" ${ro?"disabled":""} aria-label="${escHtml(label)}: ${i18n("конец интервала")} ${j+1}" ${onEv("blur",["schIvSet",`${k}`,`${p}`,j,1,onEv.value])} ${onEv("keydown",onEv.key("Enter"),["schIvSet",`${k}`,`${p}`,j,1,onEv.value])}>${ro?"":`<button type="button" class="lk sch-x" data-tip="${i18n("Убрать интервал")}" aria-label="${i18n("Убрать интервал")}" ${onEv("click",["schIvDel",`${k}`,`${p}`,j])}>${lu("x",12)}</button>`}</span>`).join("");
  return`<div class="sch-row ${o.today?"today":""}">
    <div class="sch-lab">${escHtml(label)}${o.sub?`<small>${escHtml(o.sub)}</small>`:""}</div>
    ${schBarHtml((list||[]).map(schRaw),o.carry||[],o.now,k,p,ro)}
    <div class="sch-ivs">${ivs||`<span class="sub sch-none">${i18n("не действует")}</span>`}${ro?"":`<button type="button" class="btn s btn-icon sch-add" data-tip="${i18n("Добавить интервал")}" aria-label="${escHtml(label)}: ${i18n("добавить интервал")}" ${onEv("click",["schIvAdd",`${k}`,`${p}`])}>${lu("plus")}</button>`}${!ro&&p.startsWith("w:")?schCopyHtml(e,+p.slice(2),label):""}</div>
  </div>`;
}
// Кнопка «Копировать в…» у дня недели и её окошко с днями
function schCopyHtml(e,i,label){
  const k=e.k,open=e.copy===i,sel=new Set(e.copySel||[]),others=[0,1,2,3,4,5,6].filter(j=>j!==i);
  const btn=`<button type="button" class="btn s btn-icon sch-cpb ${open?"on":""}" aria-expanded="${open}" data-tip="${i18n("Копировать интервалы этого дня в другие дни")}" aria-label="${escHtml(label)}: ${i18n("копировать в другие дни")}" ${onEv("click",["schCopyOpen",`${k}`,i])}>${lu("copy")}</button>`;
  if(!open)return btn;
  const all=others.every(j=>sel.has(j));
  return btn+`<div class="sch-pop" role="dialog" aria-label="${i18n("Копировать")} ${escHtml(label)}">
    <b>«${escHtml(i18n(SCH_DAY_FULL[i]))}» — ${i18n("копировать в")}:</b>
    <div class="sch-pdays">${RULE_DAYS.map((d,j)=>j===i?`<span class="sch-chip src" data-tip="${i18n("День-источник")}">${i18n(d)}</span>`:`<button type="button" class="sch-chip ${sel.has(j)?"on":""}" aria-pressed="${sel.has(j)}" ${onEv("click",["schCopyTick",`${k}`,j,!sel.has(j)])}>${i18n(d)}</button>`).join("")}
      <button type="button" class="sch-chip all ${all?"on":""}" aria-pressed="${all}" ${onEv("click",["schCopyAll",`${k}`])}>${i18n("Все дни")}</button></div>
    <p class="sub">${i18n("Интервалы отмеченных дней консоль заменит интервалами дня-источника.")}</p>
    <div class="sch-pfoot"><button type="button" class="btn s" ${onEv("click",["schCopyOpen",`${k}`,i])}>${i18n("Отмена")}</button><button type="button" class="btn s pri" ${sel.size?"":"disabled"} ${onEv("click",["schCopyGo",`${k}`])}>${sel.size?`${i18n("Копировать в")} ${sel.size} ${i18n(sel.size===1?"день":sel.size<5?"дня":"дней")}`:i18n("Отметить дни")}</button></div>
  </div>`;
}
// Вид «Список интервалов» (как в клиенте Axxon One): строка — время с, до и дни недели
function schListHtml(e){
  const k=e.k,ro=schRO(e),rows=schGroups(e),dis=ro?"disabled":"";
  const body=rows.map((r,n)=>{
    const[f,t]=r.iv,all=r.days.length===7,pend=!!r.pend,pi=pend?r.pi:null;
    const cross=schRaw(r.iv)[1]>1440;
    return`<div class="sch-li ${pend?"pend":""}">
      <span class="sch-iv"><input type="time" value="${escHtml(f)}" ${dis} aria-label="${i18n("Интервал")} ${n+1}: ${i18n("с")}" ${onEv("blur",["schLsTime",`${k}`,f,t,0,onEv.value,pi])} ${onEv("keydown",onEv.key("Enter"),["schLsTime",`${k}`,f,t,0,onEv.value,pi])}><span>–</span><input type="time" value="${escHtml(t)}" ${dis} aria-label="${i18n("Интервал")} ${n+1}: ${i18n("до")}" ${onEv("blur",["schLsTime",`${k}`,f,t,1,onEv.value,pi])} ${onEv("keydown",onEv.key("Enter"),["schLsTime",`${k}`,f,t,1,onEv.value,pi])}></span>
      <span class="sch-dur sub">${schDur(Math.min(schRaw(r.iv)[1]-schRaw(r.iv)[0],1440))}${cross?` · ${i18n("до следующего дня")}`:""}</span>
      <div class="sch-pdays">${RULE_DAYS.map((d,j)=>{const on=r.days.includes(j);return`<button type="button" class="sch-chip ${on?"on":""}" aria-pressed="${on}" ${dis} aria-label="${i18n(SCH_DAY_FULL[j])}" ${onEv("click",["schLsDay",`${k}`,f,t,j,!on,pi])}>${i18n(d)}</button>`}).join("")}
        <button type="button" class="sch-chip all ${all?"on":""}" aria-pressed="${all}" ${dis} ${onEv("click",["schLsAll",`${k}`,f,t,!all,pi])}>${i18n("Все")}</button></div>
      ${ro?"":`<button type="button" class="lk sch-x" data-tip="${i18n("Убрать интервал")}" aria-label="${i18n("Убрать интервал")} ${n+1}" ${onEv("click",["schLsDel",`${k}`,f,t,pi])}>${lu("x",12)}</button>`}
      ${pend?`<span class="sub sch-lnote">${i18n("Отметить дни недели. Без дней интервал не действует и не сохранится.")}</span>`:""}
    </div>`;
  }).join("");
  const td=schDow(new Date())-1,s=e.d;
  return`<div class="sch-list">${body||`<p class="sub">${i18n("Интервалов нет. Расписание не действует ни в один день.")}</p>`}</div>
    ${ro?"":`<div class="rl-foot"><button type="button" class="btn s" ${onEv("click",["schLsAdd",`${k}`])}>${lu("plus")}${i18n("Интервал")}</button></div>`}
    <p class="sub">${i18n("Одинаковые интервалы разных дней консоль показывает одной строкой. Если в одном дне интервал изменили, у этого дня будет своя строка.")}</p>
    <div class="sch-rows sch-rows-ro">${schRulerHtml()}${s.week.map((l,i)=>`<div class="sch-row ${i===td?"today":""}"><div class="sch-lab">${escHtml(i18n(RULE_DAYS[i]))}</div>${schBarHtml(l.map(schRaw),schCarry(s.week[(i+6)%7]),null,"","",true)}<span></span></div>`).join("")}</div>`;
}
const schCarry=l=>(l||[]).map(schRaw).filter(([,b])=>b>1440).map(([,b])=>[0,Math.min(b-1440,1440)]);
function schKindBody(e){
  const s=e.d,k=e.k,ro=schRO(e),dis=ro?"disabled":"",t=new Date(),nowM=t.getHours()*60+t.getMinutes();
  if(s.kind==="always")return`<p class="sub">${i18n("Расписание действует каждую минуту каждого дня. Интервалов нет.")}</p>`;
  if(s.kind==="never")return`<p class="sub">${i18n("Никогда не действует. Если расписание удалили, консоль ставит это расписание в условия «Время», где было удалённое.")}</p>`;
  if(s.kind==="week"){
    const td=schDow(t)-1;
    const view=e.view==="list"?"list":"grid";
    const vseg=`<div class="rl-seg sch-vseg" role="radiogroup" aria-label="${i18n("Вид редактора")}">${[["grid","По дням","calendar-days"],["list","Список интервалов","list"]].map(([v,l,ic])=>`<button type="button" role="radio" aria-checked="${view===v}" class="${view===v?"on":""}" ${onEv("click",["schSetView",`${k}`,v])}>${lu(ic)}${i18n(l)}</button>`).join("")}</div>`;
    const mseg=`<div class="rl-seg sch-mseg" role="radiogroup" aria-label="${i18n("Что делает выделение мышью")}">${[["add","Добавлять","plus"],["erase","Стирать","eraser"]].map(([v,l,ic])=>`<button type="button" role="radio" aria-checked="${(e.mode||"add")===v}" class="${(e.mode||"add")===v?"on":""}" data-tip="${i18n(v==="add"?"Выделение мышью добавляет время":"Выделение мышью убирает время")}" ${onEv("click",["schSetMode",`${k}`,v])}>${lu(ic)}${i18n(l)}</button>`).join("")}</div>`;
    const tpl=`<select aria-label="${i18n("Шаблон недели")}" ${onEv("change",["schTpl",`${k}`,onEv.value])}><option value="">${i18n("Шаблон…")}</option>${SCH_TPL.map(x=>`<option value="${x[0]}">${escHtml(i18n(x[1]))}</option>`).join("")}</select>`;
    const tools=`<div class="sch-tools">${vseg}${ro?"":(view==="grid"?mseg:"")+tpl}</div>`;
    if(view==="list")return tools+schListHtml(e);
    const hint=ro?"":`<p class="sub sch-dhint">${i18n(e.mode==="erase"?"Провести мышью по полосе, чтобы стереть время. Чтобы стереть те же часы в нескольких днях, вести мышь вниз или вверх по дням.":"Выделение мышью идёт с шагом 5 минут. Чтобы задать те же часы нескольким дням, вести мышь вниз или вверх по дням.")}</p>`;
    return tools+hint+`<div class="sch-rows">${schRulerHtml()}${s.week.map((l,i)=>schRowHtml(e,i18n(RULE_DAYS[i]),l,"w:"+i,{today:i===td,now:i===td?nowM:null,carry:schCarry(s.week[(i+6)%7])})).join("")}</div>`;
  }
  if(s.kind==="cycle"){
    const c=s.cycle,tk=schCycleDay(s,t);
    return`<div class="g sch-g3"><div><label>${i18n("Длина цикла, дней")}</label><input type="number" min="1" max="31" value="${c.len}" ${dis} ${onEv("change",["schCycLen",`${k}`,onEv.value])}></div>
      <div><label>${i18n("День 1 цикла")}</label><input type="date" value="${escHtml(c.start)}" ${dis} ${onEv("change",["schCycStart",`${k}`,onEv.value])}></div>
      <div><label>${i18n("Сегодня")}</label><div class="sch-val">${tk<0?"—":`${i18n("день")} ${tk+1} ${i18n("из")} ${c.len}`}</div></div></div>
      <div class="sch-rows">${schRulerHtml()}${c.days.map((l,i)=>schRowHtml(e,`${i18n("День")} ${i+1}`,l,"c:"+i,{today:i===tk,now:i===tk?nowM:null,carry:schCarry(c.days[(i+c.len-1)%c.len])})).join("")}</div>`;
  }
  if(s.kind==="dates"){
    const ti=schIso(t);
    return(s.dates.length?`<div class="sch-rows">${schRulerHtml()}`:"")+s.dates.map((x,i)=>`<div class="sch-dt"><input type="date" value="${escHtml(x.d)}" ${dis} aria-label="${i18n("Дата")} ${i+1}" ${onEv("change",["schDateSet",`${k}`,i,onEv.value])}><span class="sub">${x.d?i18n(SCH_DAY_FULL[schDow(schDate(x.d))-1]):""}</span>${ro?"":`<button type="button" class="lk lk-act" ${onEv("click",["schDateDel",`${k}`,i])}>${i18n("Убрать дату")}</button>`}</div>
      ${schRowHtml(e,x.d?schDateShort(schDate(x.d)):"—",x.iv,"d:"+i,{today:x.d===ti,now:x.d===ti?nowM:null})}`).join("")
      +(s.dates.length?"</div>":"")+(s.dates.length?"":`<p class="sub">${i18n("Дат пока нет. Добавить первую дату.")}</p>`)
      +(ro?"":`<div class="rl-foot"><button type="button" class="btn s" ${onEv("click",["schDateAdd",`${k}`])}>${lu("plus")}${i18n("Дата")}</button></div>`);
  }
  // По солнцу
  const a=s.astro,sun=schSunDay(s,t),iv=schAstroIv(s,t)[0];
  const num=(f,lab,step)=>`<div><label>${i18n(lab)}</label><input type="number" step="${step||1}" value="${escHtml(String(a[f]))}" ${dis} ${onEv("change",["schAstro",`${k}`,`${f}`,onEv.value])}></div>`;
  return`<div class="g sch-g3"><div><label>${i18n("Когда действует")}</label>${ro?`<div class="sch-val">${a.win==="day"?i18n("от рассвета до заката"):i18n("от заката до рассвета")}</div>`:selHtml([["night","От заката до рассвета"],["day","От рассвета до заката"]],a.win,`schAstro('${k}','win',this.value)`,"Когда действует")}</div>
      ${num("off1","Сдвиг начала, мин")}${num("off2","Сдвиг конца, мин")}${num("lat","Широта",".01")}${num("lon","Долгота",".01")}${num("tz","Часовой пояс объекта, UTC+")}</div>
    <p class="sub">${i18n("Отрицательный сдвиг переносит время раньше. Сдвиг «−30» у начала включает расписание за 30 минут до заката.")}</p>
    <div class="sch-rows">${schRulerHtml()}<div class="sch-row today"><div class="sch-lab">${i18n("сегодня")}</div>${schBarHtml(iv?[iv]:[],[],nowM,"","",true)}<div class="sch-ivs sub">${i18n("рассвет")} ${sun.rise.m==null?"—":schHM(sun.rise.m)} · ${i18n("закат")} ${sun.set.m==null?"—":schHM(sun.set.m)}${iv?` · ${schHM(iv[0])}–${schHM(iv[1])}, ${schDur(Math.min(iv[1]-iv[0],1440))}`:""}</div></div></div>`;
}
function schUndoHtml(e){
  if(schRO(e))return"";
  const k=e.k,h=(e.hist||[]).length,f=(e.fut||[]).length;
  return`<span class="sch-undo"><button type="button" class="btn s btn-icon" ${h?"":"disabled"} data-tip="${i18n(h?"Шаг назад":"Правок ещё нет")} (Ctrl+Z)" aria-label="${i18n("Шаг назад")}" ${onEv("click",["schUndo",`${k}`])}>${lu("undo-2")}</button><button type="button" class="btn s btn-icon" ${f?"":"disabled"} data-tip="${i18n(f?"Шаг вперёд":"Шагов вперёд нет")} (Ctrl+Shift+Z)" aria-label="${i18n("Шаг вперёд")}" ${onEv("click",["schRedo",`${k}`])}>${lu("redo-2")}</button></span>`;
}
function schMainCard(e){
  const s=e.d,k=e.k,ro=schRO(e),kind=SCH_KINDS.find(x=>x.id===s.kind);
  const seg=s.builtin?"":`<div class="rl-seg sch-kinds" role="radiogroup" aria-label="${i18n("Тип расписания")}">${SCH_KINDS.map(x=>`<button type="button" role="radio" aria-checked="${s.kind===x.id}" class="${s.kind===x.id?"on":""}" ${ro?"disabled":""} ${onEv("click",["schSetKind",`${k}`,`${x.id}`])}>${i18n(x.name)}</button>`).join("")}</div>`;
  return card("Расписание",`<div class="g"><div><label for="schName-${k}">${i18n("Название")}</label><input type="text" id="schName-${k}" maxlength="${SCH_NAME_MAX}" value="${escHtml(s.name)}" ${ro?"disabled":""} ${onEv("change",["schSetName",`${k}`,onEv.value])}></div><div></div></div>
    ${seg?`<label class="sch-lb">${i18n("Тип")}</label><div class="sch-segrow">${seg}${schUndoHtml(e)}</div>`:""}
    <p class="sub sch-hint">${i18n(kind?kind.hint:s.kind==="never"?"Встроенное расписание «Никогда».":"")}</p>
    ${schKindBody(e)}`);
}
function schOvrShadow(s,i){
  const g=grpById(s.ovr[i].g);if(!g)return 0;
  const ds=grpNext(g,60);if(!ds.length)return 0;
  for(let j=0;j<i;j++){const h=grpById(s.ovr[j].g);if(h&&ds.every(d=>grpHit(h,d)))return j+1}
  return 0;
}
// Переход к карточке группы в библиотеке «Особые дни»: страница открывается с морганием, карточка группы — тоже
function schGoGroup(k,gid){
  const go=()=>{ruleOpen("schdays",true);let n=0;
    const t=setInterval(()=>{const el=document.getElementById("grp-"+gid);if(el||++n>100){clearInterval(t);if(el&&rule==="schdays")accFlash(()=>[el])}},120)};
  if(k==="d"){schDlgCancel(go);return}
  go();
}
// Блок расписания «В особые дни»: даты групп задаёт библиотека, здесь — что расписание делает в такие дни.
// Запись overrides есть только у групп, где выбрано не «Как обычно»; порядок записей — приоритет.
function schOvrCard(e){
  const s=e.d,k=e.k,ro=schRO(e);
  const mopts=[["",s.kind==="week"?"Как обычно, по дню недели":"Как обычно"],["none","Не действует весь день"],["full","Действует круглосуточно"],...(s.kind==="week"?[["same","Как в другой день недели…"]]:[]),["custom","Свои интервалы"]];
  const lib=DAY_GROUPS.filter(g=>!g._gone&&!g._pend);
  const rest=lib.filter(g=>!s.ovr.some(o=>o.g===g.id));
  const list=[...s.ovr.map((o,i)=>({o,i,g:grpById(o.g),gid:o.g})),...rest.map(g=>({o:null,i:-1,g,gid:g.id}))];
  const rows=list.map(({o,i,g,gid})=>{
    const next=g?grpNext(g,3):[],sh=o?schOvrShadow(s,i):0;
    const sel=(opts,cur,on,lab)=>ro?`<div class="sch-val">${escHtml(i18n((opts.find(x=>String(x[0])===String(cur))||["",""])[1]))}</div>`:selHtml(opts,cur,on,lab);
    return`<div class="sch-ovr"><div class="rl-row">
      <div class="rl-f sch-og"><b>${g?escHtml(g.name):i18n("удалённая группа")}</b><span class="sub">${g?`${i18n("ближайшие")}: ${next.map(schDateShort).join(", ")||"—"}`:i18n("Группа удалена. Выбор для этой группы не действует.")}</span></div>
      <div class="rl-f">${sel(mopts,o?o.m:"",`schOvrPick('${k}','${gid}',this.value)`,"Что делать в эти дни")}</div>
      ${o&&o.m==="same"?`<div class="rl-f sch-f-s">${sel(RULE_DAYS.map((d,j)=>[j+1,d]),o.dow||1,`schOvrSet('${k}',${i},'dow',this.value)`,"Какой день недели")}</div>`:""}
      ${o&&!ro?`<button type="button" class="btn s btn-icon" ${i?"":"disabled"} data-tip="${i18n("Выше — важнее")}" aria-label="${i18n("Выше")}" ${onEv("click",["schOvrMove",`${k}`,i,-1])}>${lu("arrow-up")}</button><button type="button" class="btn s btn-icon" ${i<s.ovr.length-1?"":"disabled"} aria-label="${i18n("Ниже")}" ${onEv("click",["schOvrMove",`${k}`,i,1])}>${lu("arrow-down")}</button>`:""}
      ${g?`<button type="button" class="lk lk-act sch-og-l" ${onEv("click",["schGoGroup",`${k}`,`${gid}`])}>${i18n("Даты")}…</button>`:""}</div>
      ${o&&o.m==="custom"?`<div class="sch-rows">${schRowHtml(e,i18n("в эти дни"),o.iv,"o:"+i)}</div>`:""}
      ${sh?`<p class="sub"><span class="sch-warn">${i18n("Никогда не действует")}: ${i18n("группа")} «${escHtml(grpName(s.ovr[sh-1].g))}» ${i18n("выше в списке содержит те же даты")}</span></p>`:""}</div>`;
  }).join("");
  return card("В особые дни",`<p class="sub">${i18n("Особые дни — это праздники, предпраздничные и санитарные дни. Они общие для всех расписаний. Их даты задают в разделе")} <button type="button" class="lk lk-act" ${onEv("click",["schGoDays",`${k}`])}>«${i18n("Особые дни")}»</button>. ${i18n("Здесь задают, что это расписание делает в такие дни.")}</p>
    ${rows||`<p class="sub">${i18n("Групп особых дней пока нет.")}</p>`}
    <p class="sub">${i18n("Если дата есть в двух группах, действует группа выше в списке.")}</p>
    <div class="rl-foot"><button type="button" class="lk lk-act" ${onEv("click",["schGoDays",`${k}`])}>${i18n("Изменить даты и группы")}…</button></div>`);
}
function schMiniHtml(iv,col){return`<span class="sch-mini">${iv.map(([a,b])=>`<i style="left:${schPc(a)};width:${schPc(Math.max(b-a,20))}${col?";background:"+col:""}"></i>`).join("")}</span>`}
function schValidText(s){const v=s.valid||{};return v.from||v.to?`${v.from?`${i18n("с")} ${schDateText(v.from,true)}`:""}${v.to?` ${i18n("по")} ${schDateText(v.to,true)}`:""}`.trim():i18n("без ограничения")}
function schWhyLines(s,d){
  const r=schDay(s,d),o=r.own,L=[],dw=schDow(d)-1;
  if(o.src==="out")L.push(`${i18n("Вне срока действия")} (${escHtml(schValidText(s))}) — ${i18n("интервалов нет")}.`);
  else if(o.src==="ovr"){
    const x=s.ovr[o.n];
    L.push(`${i18n("Особый день")} «${escHtml(grpName(x.g))}» — ${escHtml(schOvrText(x))}.`);
    if(o.also.length)L.push(`${i18n(o.also.length>1?"Группы":"Группа")} ${o.also.map(n=>"«"+escHtml(grpName(s.ovr[n].g))+"»").join(", ")} ${i18n(o.also.length>1?"тоже содержат эту дату, но они ниже в списке и не действуют":"тоже содержит эту дату, но она ниже в списке и не действует")}.`);
  }
  else if(s.kind==="week")L.push(`${i18n("Обычный день")}, ${i18n(SCH_DAY_FULL[dw])}: ${escHtml(schListText(s.week[dw]))}.`);
  else if(s.kind==="cycle"){const k=schCycleDay(s,d);L.push(`${i18n("День")} ${k+1} ${i18n("из")} ${s.cycle.len} ${i18n("цикла")} (${i18n("день 1 —")} ${schDateText(s.cycle.start,true)}): ${escHtml(schListText(s.cycle.days[k]))}.`)}
  else if(s.kind==="dates")L.push(i18n(s.dates.some(x=>x.d===schIso(d))?"Дата есть в списке. Действуют её интервалы.":"Даты нет в списке. В этот день расписание не действует."));
  else if(s.kind==="astro"){const t=schSunDay(s,d);L.push(`${i18n("По солнцу")}: ${i18n("рассвет")} ${t.rise.m==null?"—":schHM(t.rise.m)}, ${i18n("закат")} ${t.set.m==null?"—":schHM(t.set.m)}.`)}
  else if(s.kind==="always")L.push(i18n("Образец: круглосуточно."));
  else L.push(i18n("Расписание не действует никогда."));
  if(r.carry.length)L.push(`${i18n("С предыдущего дня переходит интервал до")} ${schHM(r.carry[0][1])}.`);
  L.push(`<b>${i18n("Итог")}: ${schMinText(r.iv)}${r.iv.length?` — ${schDur(schLen(r.iv))}`:""}.</b>`);
  return L;
}
// Месяц: в каждом дне — полоса суток; cell(d) → {iv, col?, cls, tip, extra}.
function schMonthHtml(month,day,k,cell,pick){
  const[y,m]=month.split("-").map(Number),first=new Date(y,m-1,1),n=new Date(y,m,0).getDate(),today=schIso(new Date());
  let h=RULE_DAYS.map(d=>`<span class="sch-cw">${i18n(d)}</span>`).join("");
  for(let i=1;i<schDow(first);i++)h+=`<span class="sch-cd pad"></span>`;
  for(let k2=1;k2<=n;k2++){
    const d=new Date(y,m-1,k2),iso=schIso(d),c=cell(d);
    h+=`<button type="button" class="sch-cd ${c.cls||""} ${iso===today?"today":""} ${iso===day?"on":""}" aria-pressed="${iso===day}" ${onEv("click",[pick,k,iso])} data-tip="${escHtml(c.tip)}"><span class="n">${k2}</span>${c.mini}<span class="h">${c.extra||""}</span></button>`;
  }
  return`<div class="sch-cal">${h}</div>`;
}
function schCalNav(month,k,fn,total){
  const[y,m]=month.split("-").map(Number);
  return`<div class="sch-calhd"><button type="button" class="btn s btn-icon" aria-label="${i18n("Предыдущий месяц")}" ${onEv("click",[fn,k,-1])}>${lu("chevron-left")}</button><b>${i18n(SCH_MONTHS[m-1]).replace(/^./,c=>c.toUpperCase())} ${y}</b><button type="button" class="btn s btn-icon" aria-label="${i18n("Следующий месяц")}" ${onEv("click",[fn,k,1])}>${lu("chevron-right")}</button><button type="button" class="btn s" ${onEv("click",[fn,k,0])}>${i18n("Сегодня")}</button>${total?`<span class="sub">${total}</span>`:""}</div>`;
}
function schCalCard(e){
  const s=e.d;let tot=0;
  const cal=schMonthHtml(e.month,e.day,e.k,d=>{
    const r=schDay(s,d),len=schLen(r.iv);tot+=len;
    return{cls:r.own.src==="ovr"?"ovr":r.own.src==="out"?"out":"",mini:schMiniHtml(r.iv),extra:len?`${Math.round(len/6)/10} ${i18n("ч")}`:"",
      tip:`${schDateText(schIso(d))}: ${schMinText(r.iv)}${r.own.src==="ovr"?` (${grpName(s.ovr[r.own.n].g)})`:""}`};
  },"schCalPick");
  return card("Проверка по календарю",`${schCalNav(e.month,e.k,"schCalMonth",`${i18n("за месяц")}: ${schDur(tot)}`)}${cal}
    <div class="sch-lg"><span><i></i>${i18n("обычный день")}</span><span><i class="ovr"></i>${i18n("особый день")}</span><span><i class="out"></i>${i18n("вне срока действия")}</span></div>
    <div class="sch-why" role="status"><b>${schDateText(e.day,true)}, ${i18n(SCH_DAY_FULL[schDow(schDate(e.day))-1])}</b><ul>${schWhyLines(s,schDate(e.day)).map(x=>`<li>${x}</li>`).join("")}</ul></div>
    <p class="sub">${i18n("Чтобы узнать, почему день такой, нажать на него.")}</p>`);
}
function schValidCard(e){
  const s=e.d,k=e.k,dis=schRO(e)?"disabled":"";
  return card("Срок действия",`<div class="g"><div><label>${i18n("С")}</label><input type="date" value="${escHtml(s.valid.from)}" ${dis} aria-label="${i18n("Действует с")}" ${onEv("change",["schValid",`${k}`,"from",onEv.value])}></div>
    <div><label>${i18n("По")}</label><input type="date" value="${escHtml(s.valid.to)}" ${dis} aria-label="${i18n("Действует по")}" ${onEv("change",["schValid",`${k}`,"to",onEv.value])}></div></div>
    <p class="sub">${i18n("Если поле пустое, срок не ограничен. Вне срока расписание не действует. Календарь показывает такие дни серым цветом.")}</p>`);
}
function schUsesHtml(id,links){
  const u=schUses(id);
  if(!u.length)return`<p class="sub">${i18n("Не используется.")}</p>`;
  const grp=[["mode","Режимы"],["rule","Правила — условие «Время»"]];
  return grp.map(([k,t])=>{const l=u.filter(x=>x.k===k);return l.length?`<div class="sch-use"><b>${i18n(t)}</b>: ${l.map(x=>links?`<button type="button" class="lk" ${onEv("click",schUseGo(x))}>${escHtml(x.name)}</button>`:`«${escHtml(x.name)}»`).join(", ")}</div>`:""}).join("")
    +`<p class="sub">${i18n("Если удалить расписание, режимы будут включаться только вручную. Условия «Время» получат расписание «Никогда».")}</p>`;
}
function schNotesHtml(e){
  const s=schById(e.id),n=[];
  if(e.d.builtin)n.push(`<div class="nt">${i18n("Это встроенное расписание. Его нельзя изменить или удалить. Чтобы задать другое время, выбрать другое расписание или «Задать только здесь…».")}</div>`);
  if(s&&s._pend)n.push(`<div class="nt err">${i18n("Консоль удалит расписание после отсчёта. Чтобы отменить, нажать «Отменить» в уведомлении внизу.")}</div>`);
  if(e.d.own)n.push(`<div class="nt">${i18n("Это местное расписание. Оно действует только для")} ${escHtml(schOwnText(e.d))}. ${i18n("В других местах это расписание выбрать нельзя.")}${e.k==="p"&&s?` <button type="button" class="lk lk-act" ${onEv("click",["schShare",`${e.id}`])}>${i18n("Сделать общим")}</button>`:""}</div>`);
  return n.join("");
}
function schEditorHtml(e){return schNotesHtml(e)+schMainCard(e)+schOvrCard(e)+schCalCard(e)+schValidCard(e)}
// ── Страница «Расписания» ──
function schPageId(){return rule.startsWith("sch:")?rule.slice(4):null}
// В дереве: узел «Расписания», под ним — расписания и «Особые дни». Раскрыт, пока открыта страница
// расписаний (или по стрелке); при поиске показывает подходящие.
let schTreeOpen=null;
function schTreeIsOpen(){return schTreeOpen===null?rule.startsWith("sch"):schTreeOpen}
function schTreeToggle(){schTreeOpen=!schTreeIsOpen();renderTree()}
// Последнее открытое расписание (или список)
function ruleOpenSch(flash){ruleOpen("sch:"+schLast,flash)}
function schTreeHtml(q){
  const all=SCHEDS.filter(s=>!s._gone);
  if(schEd&&schEd.k==="p"&&schEd.isNew&&rule==="sch:"+schEd.id)all.push(schEd.d);
  const order=[...all.filter(s=>!s.own&&!s.builtin),...all.filter(s=>s.own),...all.filter(s=>s.builtin)];
  const self=matchesText(q,i18n("Расписания")),kids=self?order:order.filter(s=>matchesText(q,s.name)),days=self||matchesText(q,i18n("Особые дни"));
  if(!self&&!kids.length&&!days)return"";
  const open=q?true:schTreeIsOpen();
  const row=s=>{
    const u=schById(s.id)?schUses(s.id).length:0,tag=!schById(s.id)?"новое":s._pend?"удаляется":s.own?"местное":s.builtin?"встроенное":"";
    return`<div class="n ${rule==="sch:"+s.id?"on":""} ${s._pend?"pending":""}" style="--l:1" data-go="rule:sch:${s.id}" ${onEv("click",["ruleOpen",`sch:${s.id}`])} data-tip="${escHtml(`${s.name}\n${schText(s)}\n${i18n(schActive(s)?"Сейчас действует":"Сейчас не действует")}`)}"><span class="tw"></span><span class="ici"><span class="sch-dot ${schActive(s)?"":"off"}"></span></span><span class="nm">${hlText(s.name,q)}</span>${tag?`<span class="sch-tn">${i18n(tag)}</span>`:""}${treeTail({cnt:u?treeCntHtml(u):""})}</div>`;
  };
  return`<div class="n ${rule.startsWith("sch")&&!open?"on":""}" data-go="rule:sch" ${onEv("click",["ruleOpenSch"])}><span class="tw" role="button" aria-expanded="${open}" aria-label="${i18n(open?"Свернуть":"Развернуть")}" ${onEv("click",onEv.stop,["schTreeToggle"])}>${open?TW_OPEN:TW_SHUT}</span><span class="ici">${RULE_IC.sched}</span><span class="nm">${hlText(i18n("Расписания"),q)}</span>${treeTail({cnt:treeCntHtml(SCHEDS.filter(s=>!s._gone).length)})}</div>`
    +(open?kids.map(row).join("")+(days?`<div class="n ${rule==="schdays"?"on":""}" style="--l:1" data-go="rule:schdays" ${onEv("click",["ruleOpen","schdays"])}><span class="tw"></span><span class="ici">${RULE_IC.maint}</span><span class="nm">${hlText(i18n("Особые дни"),q)}</span>${treeTail({cnt:treeCntHtml(DAY_GROUPS.filter(g=>!g._gone).length)})}</div>`:""):"");
}
const schCrumb=()=>`${i18n("Автоматизация")}<span class="cr-sep">/</span>${i18n("Расписания")}`;
function schPageUI(){
  if(rule==="schdays"){schDaysUI();return}
  let id=schPageId();
  // Черновик держим, пока он не сохранён: новое (ещё не в библиотеке) или с правками.
  const keep=schEd&&schEd.k==="p"&&schEd.id===id&&(schEd.isNew||(!!schById(id)&&schDirty(schEd)));
  if(!keep){
    if(!schById(id)||schById(id)._gone){id=schById(schLast)&&!schById(schLast)._gone?schLast:SCHEDS[0].id;ruleSet("sch:"+id);renderTree()}
    const was=schEd&&schEd.id===id?schEd:null;
    schEd=schEdNew(schById(id),"p");
    if(was){schEd.month=was.month;schEd.day=was.day;["view","mode","copy","copySel","lpend","hist","fut"].forEach(f=>{schEd[f]=was[f]})}
  }
  if(schById(id))schLast=id;
  const e=schEd,s=e.d,ro=schRO(e),dirty=schDirty(e),orig=schById(id);
  const chip=e.isNew?`<span class="draft-chip rl-chip">${i18n("новое, не сохранено")}</span>`:dirty?`<span class="draft-chip rl-chip">${i18n("не сохранено")}</span>`:s.builtin?`<span class="draft-chip rl-chip">${i18n("встроенное")}</span>`:"";
  const act=`<button type="button" class="btn" ${onEv("click",["schNew"])}>${lu("plus")}${i18n("Расписание")}</button>${ro?"":`<button type="button" class="btn" ${dirty?"":"disabled"} ${onEv("click",["schCancelPage"])}>${i18n(e.isNew?"Не создавать":"Отменить изменения")}</button><button type="button" class="btn pri" ${dirty?"":"disabled"} ${onEv("click",["schSave","p"])}>${i18n(e.isNew?"Создать":"Сохранить")}</button>`}${orig?`<button type="button" class="btn" aria-haspopup="menu" ${onEv("click",["schMore",onEv.event,`${id}`])}>${i18n("Ещё")}${CHEV_BTN}</button>`:""}`;
  const now=schActive(s);
  paintMain(mainHd(schCrumb(),`${escHtml(s.name||i18n("Без названия"))} ${chip}`,
      escHtml(`${schText(s)} · ${i18n(now?"сейчас действует":"сейчас не действует")}`),"",act)+
    `<div class="sc"><div class="sch-ed">${schEditorHtml(e)}${orig?card("Где используется",schUsesHtml(id,true)):""}</div></div>`);
}
function schCancelPage(){
  const e=schEd;if(!e)return;
  if(e.isNew){schEd=null;ruleOpen("sch:"+(schById(schLast)?schLast:SCHEDS[0].id));return}
  schEd=schEdNew(schById(e.id),"p");schEd.month=e.month;schEd.day=e.day;paint();toast("Изменения сброшены");
}
// Уйти со страницы с несохранённым расписанием можно только ответив.
function schGuard(go,onStay){
  const e=schEd;
  if(!(e&&e.k==="p"&&rule==="sch:"+e.id&&schDirty(e)&&!schRO(e)))return false;
  askConfirm("Изменения не сохранены",`<p>${i18n(e.isNew?"Новое расписание":"В расписании")} «${escHtml(e.d.name)}» ${i18n(e.isNew?"не создано.":"есть несохранённые изменения.")}</p>`,
    "",i18n("Сбросить и перейти"),()=>{schEd=null;go()},{html:true,cancelLabel:"Остаться",onCancel:onStay});
  return true;
}
function schNew(){
  if(ruleGuard(()=>schNew()))return;
  const s=schBlank();
  schEd=schEdNew(s,"p",{isNew:true});
  ruleSet("sch:"+s.id);ruleTabSet("cfg");paint();ruleFlashLanding();
  setTimeout(()=>{const n=document.getElementById("schName-p");if(n){n.focus();n.select()}},60);
}
function schMore(ev,id){
  ev.stopPropagation();
  const s=schById(id),menu=document.getElementById("tctx"),btn=ev.currentTarget;if(!s||!menu)return;
  menu.innerHTML=[tctxItem(i18n("Дублировать"),`closeTreeCtx();schDup('${id}')`,null,!!s._pend),
    ...(s.own?[tctxItem(i18n("Сделать общим"),`closeTreeCtx();schShare('${id}')`)]:[]),
    tctxSep(),tctxItem(`${i18n("Удалить")}…`,`closeTreeCtx();schDelAsk('${id}')`,null,!!(s.builtin||s._pend))].join("");
  menu.classList.add("open");menu.style.left="0px";menu.style.top="0px";
  const b=btn.getBoundingClientRect(),mw=menu.offsetWidth,mh=menu.offsetHeight;
  menu.style.left=Math.max(8,Math.min(Math.round(b.right-mw),innerWidth-mw-8))+"px";
  menu.style.top=Math.round(b.bottom+4+mh>innerHeight-8?Math.max(8,b.top-mh-4):b.bottom+4)+"px";
}
function schDup(id){
  if(ruleGuard(()=>schDup(id)))return;
  const s=schById(id);if(!s)return;
  const sfx=` (${i18n("копия")})`,c=schBlank({from:s.builtin?null:s,name:[...s.name].slice(0,SCH_NAME_MAX-[...sfx].length).join("")+sfx});
  if(s.builtin){c.kind=s.kind==="never"?"week":s.kind;if(s.kind==="never")c.week=schW({})}
  delete c.own;
  API.post("/schedules",schBody(c)).then(x=>{
    schSet(x);schEd=null;ruleOpen("sch:"+x.id,true);
    toastAction("sdup:"+x.id,`${i18n("Расписание")} «${x.name}»: ${i18n("создано")}`,i18n("Отменить"),()=>{
      API.del(`/schedules/${x.id}`,autoVer.get(x.id)).then(()=>{const i=SCHEDS.findIndex(y=>y.id===x.id);if(i>=0)SCHEDS.splice(i,1);if(schEd&&schEd.id===x.id)schEd=null;paint();toast("Изменение отменено")}).catch(e=>toast(problemText(e)));
    },10000);
  }).catch(e=>toast(problemText(e)));
}
// Новое правило сохранено: его расписания «только здесь» получают владельца на сервере
function schOwnerBind(tmpId,ruleId){
  const ids=[...SCH_OWN_PEND].filter(([,r])=>r===tmpId).map(([sid])=>sid);
  ids.forEach(sid=>SCH_OWN_PEND.delete(sid));
  return Promise.all(ids.map(sid=>{const s=schById(sid);if(!s)return null;s.own={k:"rule",id:ruleId};
    return API.put(`/schedules/${sid}`,schBody(s),autoVer.get(sid)).then(schSet).catch(e=>toast(problemText(e)))}));
}
// Владелец расписания — на сервере: «Сделать общим» и «Отменить» — PUT с владельцем
function schOwnerPut(id,own){
  const s=schById(id);if(!s)return Promise.resolve();
  const b=ruleClone(s);if(own)b.own=own;else delete b.own;
  return API.put(`/schedules/${id}`,schBody(b),autoVer.get(id)).then(x=>{
    SCH_OWN_PEND.delete(id);schSet(x);
    if(schEd&&schEd.id===id){const o=schById(id).own;if(o)schEd.d.own=o;else delete schEd.d.own;
      if(schEd.base){const bb=JSON.parse(schEd.base);if(o)bb.own=o;else delete bb.own;schEd.base=JSON.stringify(bb)}}
  });
}
function schShare(id){
  const s=schById(id);if(!s||!s.own)return;
  const was=s.own;
  schOwnerPut(id,null).then(()=>{
    paint();
    toastAction("sshare:"+id+":"+(++ruleUndoSeq),`«${s.name}» ${i18n("теперь общее. Его можно выбрать в любом месте")}`,i18n("Отменить"),()=>{
      schOwnerPut(id,was).then(()=>{if(schEd&&schEd.id===id)schEd=null;paint();toast("Изменение отменено")}).catch(e=>toast(problemText(e)));
    },10000);
  }).catch(e=>toast(problemText(e)));
}
function schSave(k){
  const e=schE(k);if(!e||schRO(e))return;
  const err=schErr(e.d);if(err){toast(err);document.querySelector(k==="d"?"#schdlg .cbody":"#main .sc")?.querySelector("input:invalid,#schName-"+k)?.focus();return}
  const id=e.id,i=SCHEDS.findIndex(s=>s.id===id),prev=i>=0?ruleClone(SCHEDS[i]):null,data=ruleClone(e.d),cb=e.onSave;
  data.name=data.name.trim();
  // Сохранение — на сервер: новое — POST (id даёт сервер), прежнее — PUT с версией
  (prev?API.put(`/schedules/${id}`,schBody(data),autoVer.get(id)):API.post("/schedules",schBody(data))).then(x=>{
    if(!x.owner&&data.own?.k==="rule"&&!autoVer.has(data.own.id))SCH_OWN_PEND.set(x.id,data.own.id);
    schSet(x);
    if(k==="d")schDlgHide();else{e.id=x.id;e.d.id=x.id;e.base=JSON.stringify(e.d);e.isNew=false}
    if(rule==="sch:"+id)ruleSet("sch:"+x.id);
    if(schLast===id)schLast=x.id;
    modeCurLoad().catch(()=>{});ruleIdxDrop();treeMatchCache.clear();searchMatchCache.clear();
    if(cb)cb(x.id);
    paint();
    toastAction("ssave:"+x.id+":"+(++ruleUndoSeq),`${i18n("Расписание")} «${x.name}»: ${i18n(prev?"сохранено":"создано")}`,i18n("Отменить"),()=>{
      (prev?API.put(`/schedules/${x.id}`,schBody(prev),autoVer.get(x.id)).then(y=>{schSet(y)})
        :API.del(`/schedules/${x.id}`,autoVer.get(x.id)).then(()=>{const j=SCHEDS.findIndex(s=>s.id===x.id);if(j>=0)SCHEDS.splice(j,1)}))
        .then(()=>{if(schEd&&schEd.id===x.id&&!schDirty(schEd))schEd=null;modeCurLoad().catch(()=>{});ruleIdxDrop();paint();toast("Изменение отменено")}).catch(er=>toast(problemText(er)));
    },10000);
  }).catch(er=>toast(problemText(er)));
}
// Удаление — числом, затем отсчёт с «Отменить». Места переходят: режимы — на «только вручную», условия и окна — на «Никогда».
function schDelAsk(id){
  const s=schById(id);if(!s||s.builtin||s._pend)return;
  const u=schUses(id);
  const li=u.map(x=>`<li>${escHtml(x.what)} «${escHtml(x.name)}» — ${i18n(x.k==="mode"?"будет включаться только вручную":x.k==="rule"?"получит расписание «Никогда». Правило больше не будет запускаться":"получит расписание «Никогда». Окно больше не будет действовать")}</li>`).join("");
  askConfirm("Удалить расписание?",`<p>${i18n("Пропадёт")}:</p><ul class="bk-del"><li>«${escHtml(s.name)}» — ${escHtml(schText(s))}</li></ul>
    ${u.length?`<p>${i18n("Где используется и что изменится")}:</p><ul class="bk-del">${li}</ul>`:`<p>${i18n("Расписание нигде не используется.")}</p>`}
    <p>${i18n("Останется")}: ${i18n("группы особых дней, другие расписания, журнал запусков правил.")}</p>`,"",i18n("Удалить"),()=>schDelRun(id),{html:true,typeCount:1});
}
function schDelRun(id){
  const s=schById(id);if(!s)return;
  s._pend=true;AUTO_PEND.add(id);if(schEd&&schEd.id===id)schEd=null;paint();
  const key="sdel:"+id,timer=setTimeout(()=>{removeToastAction(key);schDelFinish(id)},10000);
  toastAction(key,`«${s.name}» — ${i18n("удаление через")}`,i18n("Отменить"),()=>{clearTimeout(timer);const x=schById(id);AUTO_PEND.delete(id);if(x)delete x._pend;paint();toast("Удаление отменено")},10000);
}
function schDelFinish(id){
  const i=SCHEDS.findIndex(s=>s.id===id);if(i<0||!SCHEDS[i]._pend)return;
  // После отсчёта — DELETE. Где использовалось, переводит сервер: режим — только вручную, «Время» и окна — «Никогда»
  API.del(`/schedules/${id}`,autoVer.get(id)).then(async()=>{
    const j=SCHEDS.findIndex(s=>s.id===id);if(j>=0)SCHEDS.splice(j,1);
    if(schEd&&schEd.id===id)schEd=null;
    if(schLast===id)schLast=(SCHEDS.find(s=>!s.builtin)||{}).id||null;
    autoDirty.add("rule");autoDirty.add("modes");await autoFlush();
    toast("Расписание удалено");
  }).catch(e=>{const s=schById(id);AUTO_PEND.delete(id);if(s)delete s._pend;toast(problemText(e));paint()});
}
function schGoDays(k){
  const go=()=>ruleOpen("schdays",true);
  if(k==="d"){schDlgCancel(go);return}
  go();
}
// ── Окно расписания: правка на месте использования ──
// o: {draft (новое, ещё не в библиотеке), isNew, onSave(id), onCancel}.
function schDlgOpen(id,o={}){
  const s=o.draft||schById(id);if(!s)return;
  closeTreeCtx();
  schDlg=schEdNew(s,"d",o);schDlgSeen.key=null;
  document.getElementById("schdlg").classList.add("open");
  schDlgPaint();
  setTimeout(()=>{const n=document.getElementById("schName-d");if(n&&!n.disabled){n.focus({preventScroll:true});if(o.isNew)n.select()}},40);
}
function schDlgIsOpen(){return!!document.getElementById("schdlg")?.classList.contains("open")}
function schDlgPaint(){
  const e=schDlg;if(!e)return;
  const ro=schRO(e),u=schUses(e.id),orig=schById(e.id);
  document.getElementById("schdlgT").innerHTML=`${i18n(e.isNew?"Новое расписание":"Расписание")} «${escHtml(e.d.name||i18n("Без названия"))}»${schDirty(e)&&!e.isNew?` <span class="draft-chip rl-chip">${i18n("не сохранено")}</span>`:""}`;
  // Предупреждаем о других местах, кроме того, откуда окно открыли.
  const oth=u.filter(x=>!(e.from&&x.k===e.from.k&&x.id===e.from.id));
  const warn=!ro&&!e.d.own&&oth.length?`<div class="nt">${i18n(e.from?"Это общее расписание. Изменение сразу действует и в других местах":"Это общее расписание. Изменение сразу действует во всех местах, где выбрано это расписание")} (${oth.length}): ${oth.map(x=>`${escHtml(x.what)} «${escHtml(x.name)}»`).join(", ")}.${e.from&&e.from.k!=="mode"?` ${i18n("Чтобы изменить время только здесь, закрыть окно и выбрать «Задать только здесь…».")}`:""}</div>`:"";
  paintInto(document.getElementById("schdlgB"),warn+schEditorHtml(e)+(orig?card("Где используется",schUsesHtml(e.id,false)):""),"sch|"+e.id,schDlgSeen);
  document.getElementById("schdlgF").innerHTML=`${orig?`<button type="button" class="lk lk-act sch-dlg-lib" ${onEv("click",["schDlgToLib"])}>${i18n("Открыть в «Расписаниях»")}</button>`:""}<span style="flex:1"></span>
    <button type="button" class="btn" ${onEv("click",["schDlgCancel"])}>${i18n(ro?"Закрыть":"Отмена")}</button>${ro?"":`<button type="button" class="btn pri" ${onEv("click",["schSave","d"])}>${i18n(e.isNew?"Создать":"Сохранить")}</button>`}`;
}
function schDlgHide(){schDlg=null;document.getElementById("schdlg")?.classList.remove("open")}
// then — что сделать после закрытия (переход по ссылке из окна).
function schDlgCancel(then){
  const e=schDlg;if(!e)return;
  const close=()=>{const c=e.onCancel;schDlgHide();if(c)c();paint();if(typeof then==="function")then()};
  if(schDirty(e)&&!schRO(e)){
    askConfirm(e.isNew?"Не создавать расписание?":"Закрыть без сохранения?",`<p>${i18n(e.isNew?"Новое расписание":"Изменения в расписании")} «${escHtml(e.d.name)}» ${i18n(e.isNew?"не будет создано.":"пропадут.")}</p>`,"",i18n(e.isNew?"Не создавать":"Закрыть без сохранения"),close,{html:true,cancelLabel:"Вернуться"});
    return;
  }
  close();
}
function schDlgToLib(){const id=schDlg&&schDlg.id;if(id)schDlgCancel(()=>ruleOpen("sch:"+id,true))}
// ── Особые дни: общие группы особых дней ──
// Правка группы — сразу, с «Отменить»: группа общая, её даты меняют все расписания, где она выбрана.
function grpEdit(id,what,fn){
  const g=grpById(id);if(!g||g._pend)return;
  // Правка — на копии, на сервер группой целиком (PUT с версией); кэш меняет ответ
  const prev=ruleClone(g),c=ruleClone(g);fn(c);
  API.put(`/day-groups/${id}`,grpBody(c),autoVer.get(id)).then(x=>{
    grpSet(x);modeCurLoad().catch(()=>{});ruleIdxDrop();paint();
    toastAction("grp:"+id+":"+(++ruleUndoSeq),`${i18n("Группа особых дней")} «${x.name}»: ${i18n(what)}`,i18n("Отменить"),()=>{
      API.put(`/day-groups/${id}`,grpBody(prev),autoVer.get(id)).then(y=>{grpSet(y);modeCurLoad().catch(()=>{});paint();toast("Изменение отменено")}).catch(e=>toast(problemText(e)));
    },10000);
  }).catch(e=>{toast(problemText(e));paint()});
}
function grpRename(id,v){grpEdit(id,"переименована",g=>{g.name=v.trim()||g.name})}
function grpRuleSet(id,i,f,v){grpEdit(id,"изменены даты",g=>{const r=g.rules[i];if(!r)return;r[f]=f==="yearly"?!!v:f==="nth"?(v==="last"?"last":+v):f==="dow"||f==="month"?+v:v;if(f==="from"&&r.to&&r.to<v)r.to=""})}
function grpRuleAdd(id,t){grpEdit(id,"добавлено правило",g=>{g.rules.push(t==="ord"?{t:"ord",nth:2,dow:7,month:5}:{t:"range",from:schIso(schToday()),to:"",yearly:false})})}
function grpRuleDel(id,i){grpEdit(id,"убрано правило",g=>{g.rules.splice(i,1)})}
function grpAdd(){
  const g={name:i18n("Новая группа особых дней"),rules:[{t:"range",from:schIso(schToday()),to:"",yearly:false}]};
  API.post("/day-groups",grpBody(g)).then(x=>{
    const n=grpSet(x);paint();
    const el=document.querySelector(`input[data-gn="${n.id}"]`);if(el){el.scrollIntoView({block:"center"});el.focus();el.select()}
    toastAction("grp:"+n.id+":"+(++ruleUndoSeq),`${i18n("Группа особых дней")} «${n.name}»: ${i18n("добавлена")}`,i18n("Отменить"),()=>{
      API.del(`/day-groups/${n.id}`,autoVer.get(n.id)).then(()=>{const i=DAY_GROUPS.findIndex(y=>y.id===n.id);if(i>=0)DAY_GROUPS.splice(i,1);paint();toast("Изменение отменено")}).catch(e=>toast(problemText(e)));
    },10000);
  }).catch(e=>toast(problemText(e)));
}
function grpDelAsk(id){
  const g=grpById(id);if(!g||g._pend)return;
  const u=grpUses(id);
  askConfirm("Удалить группу особых дней?",`<p>${i18n("Пропадёт")}:</p><ul class="bk-del"><li>«${escHtml(g.name)}» — ${escHtml(grpText(g))}</li></ul>
    ${u.length?`<p>${i18n("Консоль удалит выбор для этой группы в блоке «В особые дни» в расписаниях")}:</p><ul class="bk-del">${u.map(x=>`<li>«${escHtml(x.s.name)}» — ${x.n.map(n=>escHtml(schOvrText(x.s.ovr[n]))).join(", ")}</li>`).join("")}</ul>`:`<p>${i18n("Ни одно расписание не использует эту группу особых дней.")}</p>`}
    <p>${i18n("Останется")}: ${i18n("расписания. В эти даты будут действовать их обычные интервалы.")}</p>`,"",i18n("Удалить"),()=>grpDelRun(id),{html:true,typeCount:1});
}
function grpDelRun(id){
  const g=grpById(id);if(!g)return;
  g._pend=true;AUTO_PEND.add(id);paint();
  const key="gdel:"+id,timer=setTimeout(()=>{removeToastAction(key);
    const i=DAY_GROUPS.findIndex(x=>x.id===id);if(i<0||!DAY_GROUPS[i]._pend)return;
    // После отсчёта — DELETE: из расписаний особые дни этой группы убирает сервер
    API.del(`/day-groups/${id}`,autoVer.get(id)).then(async()=>{
      const j=DAY_GROUPS.findIndex(x=>x.id===id);if(j>=0)DAY_GROUPS.splice(j,1);
      [schEd,schDlg].forEach(e=>{if(e){e.d.ovr=e.d.ovr.filter(o=>o.g!==id);const b=e.base&&JSON.parse(e.base);if(b){b.ovr=b.ovr.filter(o=>o.g!==id);e.base=JSON.stringify(b)}}});
      autoDirty.add("schedule");await autoFlush();modeCurLoad().catch(()=>{});toast("Группа особых дней удалена");
    }).catch(e=>{const x=grpById(id);AUTO_PEND.delete(id);if(x)delete x._pend;toast(problemText(e));paint()})},10000);
  toastAction(key,`«${g.name}» — ${i18n("удаление через")}`,i18n("Отменить"),()=>{clearTimeout(timer);const x=grpById(id);AUTO_PEND.delete(id);if(x)delete x._pend;paint();toast("Удаление отменено")},10000);
}
function grpRuleHtml(g,r,i,dis){
  const del=dis?"":`<button type="button" class="btn s btn-icon" data-tip="${i18n("Убрать")}" aria-label="${i18n("Убрать правило")} ${i+1}" ${onEv("click",["grpRuleDel",`${g.id}`,i])}>${lu("x")}</button>`;
  if(r.t==="ord"){
    const gd=SCH_DOW_G[(+r.dow||1)-1];
    return`<div class="rl-row"><div class="rl-f">${selHtml(SCH_NTH.map(x=>[x[0],x[gd]]),r.nth,`grpRuleSet('${g.id}',${i},'nth',this.value)`,"Который")}</div>
      <div class="rl-f">${selHtml(SCH_DAY_FULL.map((d,j)=>[j+1,d]),r.dow,`grpRuleSet('${g.id}',${i},'dow',this.value)`,"День недели")}</div>
      <div class="rl-f">${selHtml([[0,"каждого месяца"],...SCH_MONTHS_GEN.map((m,j)=>[j+1,m])],r.month||0,`grpRuleSet('${g.id}',${i},'month',this.value)`,"Месяц")}</div>${del}</div>`;
  }
  return`<div class="rl-row"><div class="rl-f sch-f-d"><input type="date" value="${escHtml(r.from)}" ${dis} aria-label="${i18n("С")}" ${onEv("change",["grpRuleSet",`${g.id}`,i,"from",onEv.value])}></div><span>–</span>
    <div class="rl-f sch-f-d"><input type="date" value="${escHtml(r.to||"")}" min="${escHtml(r.from)}" ${dis} aria-label="${i18n("По (необязательно)")}" ${onEv("change",["grpRuleSet",`${g.id}`,i,"to",onEv.value])}></div>
    <label class="rl-flag" style="margin:0"><input type="checkbox" ${r.yearly?"checked":""} ${dis} ${onEv("change",["grpRuleSet",`${g.id}`,i,"yearly",onEv.checked])}> ${i18n("каждый год")}</label>
    <span class="sub sch-rt">${escHtml(grpRuleText(r))}</span>${del}</div>`;
}
function schDaysUI(){
  const groups=DAY_GROUPS.filter(g=>!g._gone);
  const cards=groups.map(g=>{
    const u=grpUses(g.id),dis=g._pend?"disabled":"",next=grpNext(g,5);
    return`<div class="card sch-grp ${g._pend?"pending":""}" id="grp-${escHtml(g.id)}"><div class="ch sch-gh"><input type="text" data-gn="${g.id}" value="${escHtml(g.name)}" ${dis} aria-label="${i18n("Название группы особых дней")}" ${onEv("change",["grpRename",`${g.id}`,onEv.value])}>
        <button type="button" class="btn s" ${dis} ${onEv("click",["grpDelAsk",`${g.id}`])}>${i18n("Удалить")}…</button></div>
      <div class="cb">${g.rules.map((r,i)=>grpRuleHtml(g,r,i,dis)).join("")||`<p class="sub">${i18n("Дат нет. Группа ни на что не действует.")}</p>`}
        ${g._pend?"":`<div class="rl-foot"><button type="button" class="btn s" ${onEv("click",["grpRuleAdd",`${g.id}`,"range"])}>${lu("plus")}${i18n("Дата или период")}</button><button type="button" class="btn s" ${onEv("click",["grpRuleAdd",`${g.id}`,"ord"])}>${lu("plus")}${i18n("«Второе воскресенье мая»")}</button></div>`}
        <p class="sub">${i18n("Ближайшие")}: ${next.map(schDateShort).join(", ")||"—"}</p>
        <p class="sub">${u.length?`${i18n("Используется в расписаниях")}: ${u.map(x=>`<button type="button" class="lk" ${onEv("click",["ruleOpen",`sch:${x.s.id}`,true])}>${escHtml(x.s.name)}</button> (${x.n.map(n=>escHtml(schOvrText(x.s.ovr[n]))).join(", ")})`).join(", ")}`:i18n("Ни одно расписание не использует эту группу.")}${g._pend?` · ${i18n("удаляется")}`:""}</p></div></div>`;
  }).join("");
  paintMain(mainHd(schCrumb(),i18n("Особые дни"),"Праздники, предпраздничные и санитарные дни общие для всех расписаний. Даты задают здесь один раз. Что делать в такие дни, задаёт каждое расписание в блоке «В особые дни»")+
    `<div class="sc">${cards}<div class="rl-foot"><button type="button" class="btn s" ${onEv("click",["grpAdd"])}>${lu("plus")}${i18n("Группа особых дней")}</button></div>
      <p class="sub">${i18n("Консоль применяет изменение группы сразу. Чтобы отменить, нажать «Отменить» в уведомлении внизу. Что делать в такие дни, задаёт каждое расписание в блоке «В особые дни».")}</p></div>`);
}
// ── Режим — одно понятие вместо «Режимов объекта» и «Окон обслуживания» ──
// Режим выключает правила: все (и те, что добавят потом) или выбранные. В каждый момент действует один режим
// или никакого — тогда «Обычная работа»: все правила работают по своим условиям. Расписания режимов не пересекаются:
// пересекающееся расписание сервер не принимает (409 SCHEDULE_OVERLAP). Оператор включает режим или «Обычную работу»
// вручную на срок до 8 часов: он заменяет режим по расписанию, потом снова действует расписание.
// Данные — GET /modes и GET /modes/current; ручное включение — POST /modes/current.
const UMODES=[];
let umCur={id:null,src:"schedule",until:null,by:""};   // действующий режим: id — режим или null («Обычная работа»), src — schedule | manual
function umCurSet(v){return umCur=v}
const UM_PALETTE=["var(--one-palette-teal)","var(--one-palette-purple)","var(--one-palette-magenta)","var(--one-palette-amber)","var(--one-palette-green)"];
let umReady=false;   // autoLoad прочитал режимы
function umReadySet(v){return umReady=v}
function umList(){return UMODES.filter(m=>!m._pend)}
function umById(id){return umList().find(m=>m.id===id)}
function umManNow(){return umCur.src==="manual"&&umCur.until&&umCur.until>new Date()?umCur:null}
// Режим по расписанию в момент d (расписания не пересекаются — подходит не больше одного)
function umSchedAt(d){d=d||new Date();return umList().find(m=>{const s=m.sched&&schById(m.sched);return s&&schActive(s,d)})||null}
// Действующий режим считает сервер; null — «Обычная работа»
// Режим в отсчёте удаления сервер ещё применяет, поэтому ищем и среди таких
function umCurrent(){return umCur.id?UMODES.find(m=>m.id===umCur.id)||null:null}
function umActive(m){return umCurrent()===m?(umManNow()?"man":"sched"):null}
function umName(m){return m?i18n(m.name):i18n("Обычная работа")}
function umColor(m){return m?m.color:"var(--mu)"}
function umHM(d){return schHM(d.getHours()*60+d.getMinutes())}
// «вручную до 14:50» / «по расписанию до 20:00» — для действующего режима (или «Обычной работы»)
function umNowText(){const x=umManNow(),c=umCurrent();return x?`${i18n("вручную до")} ${umHM(x.until)}`:c&&umCur.until?`${i18n("по расписанию до")} ${schWhenText(umCur.until)}`:""}
function umHits(m,r){return m.off.all||m.off.ids.includes(r.id)}
function umRules(m){return m?rules.filter(r=>!r._new&&umHits(m,r)):[]}
function umOffText(m){const n=umRules(m).length;return m.off.all?i18n("все правила"):`${n} ${i18n(plural(n,"правило|правила|правил"))}`}
// Режим, который сейчас выключает правило (для полос статуса и обзора)
// Окно обслуживания (устарело) выключило правило: сервер говорит это в Rule.status, окон консоль не показывает и не правит
function ruleWindowNow(r){const s=r.status;return s&&s.state==="off"&&s.windowId?s:null}
function ruleMaintNow(r){const c=umCurrent();return c&&umHits(c,r)?c:null}
// Расписание пересекается с режимом: сервер называет режим и первое пересечение (params модели ошибки)
function umOverlapProblem(e){
  const p=e?.problem?.params||e?.params||{},m=umById(p.modeId),a=p.from&&new Date(p.from),b=p.to&&new Date(p.to);
  const when=a&&b?` (${schDateShort(a)} ${umHM(a)}–${umHM(b)})`:"";
  return`${i18n("Расписание пересекается с режимом")} «${m?m.name:""}»${when}. ${i18n("Режимы не накладываются. Выбрать другое расписание.")}`;
}
// Пересечения за две недели вперёд, которые уже есть (например, после правки расписания в библиотеке): [{m, o, day, from, to}] — первое
function umOverlapNow(){
  const l=umList().filter(m=>m.sched&&schById(m.sched)),t0=schToday();
  for(let i=0;i<l.length;i++)for(let j=i+1;j<l.length;j++){
    const A=schById(l[i].sched),B=schById(l[j].sched);
    for(let k=0;k<14;k++){const d=schAdd(t0,k),X=schDay(A,d).iv,Y=schDay(B,d).iv;
      for(const[a,b]of X)for(const[c,e]of Y)if(a<e&&c<b)return{m:l[i],o:l[j],d,from:Math.max(a,c),to:Math.min(b,e)};}
  }
  return null;
}
function umOverlapText(x){return`«${escHtml(i18n(x.o.name))}»: ${schDateShort(x.d)} ${schHM(x.from)}–${x.to>=1440?"24:00":schHM(x.to)}`}

// Правка режимов: список уходит целиком (PUT /modes с версией). Новое состояние считается на копии: fn меняет список,
// он тут же возвращается как был, а меняет его ответ сервера. what — готовый текст уведомления
function modeEdit(what,fn,after){
  const prev=ruleClone(UMODES);
  fn();
  const body={items:UMODES.filter(m=>!m._gone).map(modeBody)};
  UMODES.splice(0,UMODES.length,...prev);
  const put=b=>API.put("/modes",b,modesVer).then(M=>{modesApply(M);return modeCurLoad()}).then(()=>{ruleIdxDrop();treeMatchCache.clear();searchMatchCache.clear()});
  put(body).then(()=>{
    if(after)after();
    paint();
    toastAction("mode:"+(++ruleUndoSeq),what,i18n("Отменить"),()=>{
      put({items:prev.map(modeBody)}).then(()=>{paint();toast("Изменение отменено")}).catch(e=>toast(problemText(e)));
    },10000);
  }).catch(e=>{toast(problemText(e));paint()});
}
function modeRename(id,v){
  const m=umById(id);v=(v||"").trim();
  if(m&&v&&v!==m.name)modeEdit(`${i18n("Консоль переименовала режим")} «${m.name}». ${i18n("Новое название")}: «${v}»`,()=>{m.name=v});
}
function modeSched(id,v){
  const m=umById(id);if(!m)return;
  if(v==="__new"){
    const d=schBlank({name:m.name});
    schDlgOpen(d.id,{draft:d,isNew:true,onSave:sid=>{const x=umById(id);if(x)modeEdit(`${i18n("Консоль изменила расписание режима")} «${x.name}»: «${schName(sid)}»`,()=>{x.sched=sid})}});paint();return;
  }
  modeEdit(`${i18n("Консоль изменила расписание режима")} «${m.name}»: ${v?`«${schName(v)}»`:i18n("только вручную")}`,()=>{m.sched=v||null});
}
function modeOffKind(id,v){
  const m=umById(id);if(!m)return;
  if(v==="some"&&m.off.all&&!m.off.ids.some(x=>rules.some(r=>r.id===x))){paint();umRulesOpen(id,"some");return}
  modeEdit(`${i18n("Консоль изменила состав правил режима")} «${m.name}»`,()=>{m.off.all=v==="all"});
}
function modeAdd(){
  const used=UMODES.map(m=>m.color);
  // id нового режима задаёт клиент (UUID): список уходит целиком
  const m={id:accNewId(),name:i18n("Новый режим"),sched:null,color:UM_PALETTE.find(c=>!used.includes(c))||UM_PALETTE[0],code:"",sys:false,off:{all:false,ids:[]}};
  modeEdit(`${i18n("Консоль добавила режим")} «${m.name}»`,()=>{UMODES.push(m)},()=>{setTimeout(()=>{const n=document.querySelector(`tr[data-mode="${m.id}"] input`);if(n){n.focus();n.select()}},30)});
}
function modeDelAsk(id){
  const m=umById(id);if(!m||m.sys)return;
  askConfirm("Удалить режим?",`<p>${i18n("Пропадёт")}:</p><ul class="bk-del"><li>«${escHtml(m.name)}» — ${i18n("выключает")} ${escHtml(umOffText(m))}${umActive(m)?`. ${i18n("Сейчас этот режим действует, и он перестанет действовать.")}`:""}</li></ul>
    <p>${i18n("Останется")}: ${i18n("правила, которые режим выключал, и расписание режима в библиотеке «Расписания». Правила снова работают по своим условиям.")}</p>`,"",i18n("Удалить"),()=>modeDelRun(id),{html:true,typeCount:1});
}
function modeDelRun(id){
  const m=umById(id);if(!m)return;
  m._pend=true;AUTO_PEND.add(id);ruleIdxDrop();modeCurLoad().catch(()=>{});paint();
  const key="mdl:"+id,timer=setTimeout(()=>{removeToastAction(key);
    const i=UMODES.findIndex(x=>x.id===id);if(i<0||!UMODES[i]._pend)return;
    // После отсчёта — список без режима: включённый вручную режим сервер снимает сам
    API.put("/modes",{items:UMODES.filter(x=>x.id!==id).map(modeBody)},modesVer).then(async M=>{
      modesApply(M);await modeCurLoad();ruleIdxDrop();paint();toast("Режим удалён");
    }).catch(e=>{const x=UMODES.find(y=>y.id===id);AUTO_PEND.delete(id);if(x)delete x._pend;toast(problemText(e));paint()})},10000);
  toastAction(key,`«${m.name}» — ${i18n("удаление через")}`,i18n("Отменить"),()=>{clearTimeout(timer);const x=UMODES.find(y=>y.id===id);AUTO_PEND.delete(id);if(x)delete x._pend;ruleIdxDrop();paint();toast("Удаление отменено")},10000);
}
// Правило ↔ режим из карточки правила
function modeToggleRule(mid,rid){
  const m=umById(mid);if(!m||m.off.all)return;
  const r=rules.find(x=>x.id===rid);
  modeEdit(`${i18n("Консоль изменила состав правил режима")} «${m.name}»: «${r?r.name:""}»`,()=>{m.off.ids=listToggled(m.off.ids,rid)});
}
function ruleModesHtml(r){
  const l=umList(),all=l.filter(m=>m.off.all);
  // Флажок такого режима отмечен у каждого правила: это свойство режима, а не правки правила — план его не показывает
  const allNote=all.length?`${i18n("Режим с пометкой «выключает все правила» выключает и это правило. Это задают в «Режимах», а не в правиле.")} `:"";
  return`<fieldset class="rl-tags"><legend>${i18n("Выключают режимы")}</legend>
    ${l.map(m=>`<label class="um-ck"><input type="checkbox" ${umHits(m,r)?"checked":""} ${m.off.all||r._new?"disabled":""} ${onEv("change",["modeToggleRule",`${m.id}`,`${r.id}`])}><span class="sch-sw" style="background:${m.color}"></span><span>${escHtml(i18n(m.name))}${m.off.all?` <span class="sub">— ${i18n("выключает все правила")}</span>`:""}${umActive(m)?` <span class="sub">· ${i18n("сейчас действует")}</span>`:""}</span></label>`).join("")}
    <p class="sub">${allNote}${r._new?`${i18n("Режимы можно отметить после сохранения правила.")} `:""}${i18n("Отмеченный режим выключает это правило, пока действует. Действует один режим за раз. В «Обычной работе» правило работает по своим условиям.")} <button type="button" class="lk" ${onEv("click",["ruleOpen","modes",true])}>${i18n("Режимы")}</button></p></fieldset>`;
}
// Окно «Что выключает режим»: все правила или выбранные — флажками, с поиском
let umDlg=null;
function umRulesOpen(id,kind){
  const m=umById(id);if(!m)return;
  umDlg={id,all:kind?kind==="all":m.off.all,ids:new Set(m.off.ids.filter(x=>rules.some(r=>r.id===x))),q:""};
  openBulkModal(escHtml(`«${i18n(m.name)}» ${i18n("выключает")}`),"","","bbox-wide");
  document.getElementById("bmBody").innerHTML=`<fieldset class="msw"><legend class="asst-sr">${i18n("Что выключает")}</legend>
      <label class="msw-o"><input type="radio" name="umk" value="all" ${umDlg.all?"checked":""} ${onEv("change",["umDlgKind","all"])}>${i18n("Все правила, в том числе новые")}</label>
      <label class="msw-o"><input type="radio" name="umk" value="some" ${umDlg.all?"":"checked"} ${onEv("change",["umDlgKind","some"])}>${i18n("Выбранные правила")}</label></fieldset>
    <div id="umPick"></div>`;
  umDlgPaint(true);
}
function umDlgKind(v){umDlg.all=v==="all";umDlgPaint(true)}
function umDlgQ(v){umDlg.q=v;umDlgPaint(false)}
function umDlgCk(rid,on){if(on)umDlg.ids.add(rid);else umDlg.ids.delete(rid);umDlgMeta()}   // список не трогаем: фокус остаётся на флажке
function umDlgAll(on){umDlgVis().forEach(r=>on?umDlg.ids.add(r.id):umDlg.ids.delete(r.id));umDlgPaint(false)}
function umDlgVis(){return rules.filter(r=>!r._new&&matchesText(umDlg.q,...ruleSearchFields(r)))}
function umDlgPaint(full){
  const w=umDlg,box=document.getElementById("umPick");if(!box)return;
  if(w.all){box.innerHTML=`<p class="sub">${i18n("Режим выключит все правила, сколько бы их ни было. Режим выключит и новые правила.")} ${i18n("Сейчас правил")}: ${rules.filter(r=>!r._new).length}.</p>`}
  else{
    const vis=umDlgVis(),grp=[["event","По событию"],["sched","По расписанию"],["manual","Вручную"]];
    const list=grp.map(([k,t])=>{const l=vis.filter(r=>r.start===k);return l.length?`<div class="cbx-g">${i18n(t)}</div>${l.map(r=>`<label class="um-ck"><input type="checkbox" ${w.ids.has(r.id)?"checked":""} ${onEv("change",["umDlgCk",`${r.id}`,onEv.checked])}><span>${hlText(r.name,w.q)}</span></label>`).join("")}`:""}).join("");
    if(full||!document.getElementById("umList"))box.innerHTML=`<input type="search" id="umQ" placeholder="${i18n("Найти правило")}" aria-label="${i18n("Найти правило")}" value="${escHtml(w.q)}" ${onEv("input",["umDlgQ",onEv.value])}>
      <div class="um-bar"><label class="um-ck"><input type="checkbox" id="umAll" ${onEv("change",["umDlgAll",onEv.checked])}>${i18n("Выбрать все найденные")}</label><span id="umCnt" class="sub" role="status"></span></div><div id="umList" class="um-list"></div>`;
    document.getElementById("umList").innerHTML=list||`<p class="sub">${i18n("Нет правил, которые подходят под поиск")}</p>`;
  }
  umDlgMeta();
}
function umDlgMeta(){
  const w=umDlg,a=document.getElementById("umAll");
  if(!w.all&&a){const vis=umDlgVis(),allOn=vis.length&&vis.every(r=>w.ids.has(r.id));
    a.checked=!!allOn;a.indeterminate=!allOn&&vis.some(r=>w.ids.has(r.id));
    document.getElementById("umCnt").textContent=`${i18n("Выбрано")} ${w.ids.size} · ${i18n("Показано")} ${vis.length} ${i18n("из")} ${rules.filter(r=>!r._new).length}`;}
  const off=!w.all&&!w.ids.size;
  document.getElementById("bmFoot").innerHTML=`<button type="button" class="btn" ${onEv("click",["closeBulkModal"])}>${i18n("Отмена")}</button><button type="button" class="btn pri" ${off?`disabled data-tip="${i18n("Выбрать хотя бы одно правило")}"`:""} ${onEv("click",["umDlgSave"])}>${i18n("Готово")}</button>`;
}
function umDlgSave(){
  const w=umDlg,m=umById(w.id);if(!m)return;closeBulkModal();
  modeEdit(`${i18n("Консоль изменила состав правил режима")} «${m.name}»`,()=>{m.off={all:w.all,ids:w.all?m.off.ids:[...w.ids]}});
}

// Ручное включение режима (или «Обычной работы») — всегда на срок, не больше 8 часов:
// он заменяет режим по расписанию, а забытое включение кончается само.
const MODE_TERMS=[[30,"30 минут"],[60,"1 час"],[120,"2 часа"],[240,"4 часа"],[480,"8 часов"]];
const MODE_TERM_MAX=480,MODE_REMIND=10;
let modeSw=null;   // окно включения: {id — режим или "none", min, at} — min минут или до времени at ("ЧЧ:ММ")
function ruleModeSwitch(id){
  const m=id==="none"?null:umById(id);if(id!=="none"&&!m)return;
  modeSw={id,min:60,at:""};
  openBulkModal(escHtml(`${i18n("Включить")} «${umName(m)}»`),"","","");
  modeSwPaint();
  setTimeout(()=>document.querySelector('#bmBody input[name="msw"]:checked')?.focus(),30);
}
function modeSwUntil(){
  // Срок не на самом пределе сервера: часы клиента и сервера расходятся, и 8 часов ровно дали бы отказ
  const w=modeSw;if(w.min)return new Date(Math.min(Date.now()+w.min*60000,Date.now()+MODE_TERM_MAX*60000-30000));
  if(!/^\d\d:\d\d$/.test(w.at))return null;
  const[h,m]=w.at.split(":").map(Number),d=new Date();d.setHours(h,m,0,0);if(d<=new Date())d.setDate(d.getDate()+1);return d;
}
function modeSwErr(u){return!u?"Указать время":u-Date.now()>MODE_TERM_MAX*60000?"Срок не может быть больше 8 часов от текущего времени.":""}
// Окно перерисовывается целиком — фокус возвращаем на тот же переключатель (или поле времени)
function modeSwTerm(v){modeSw.min=+v;if(!modeSw.min&&!modeSw.at){const d=new Date(Date.now()+60*60000);modeSw.at=umHM(d)}modeSwPaint();
  (modeSw.min?document.querySelector(`#bmBody input[name="msw"][value="${modeSw.min}"]`):document.getElementById("mswAt"))?.focus()}
// Время пишется по уходу из поля и по Enter; после Enter фокус остаётся в поле, после ухода — там, куда ушёл человек
function modeSwAt(v,keep){if(!v||v===modeSw.at)return;modeSw.at=v;afterPress(modeSwPaint);if(keep)document.getElementById("mswAt")?.focus()}
function modeSwPaint(){
  const w=modeSw,m=w.id==="none"?null:umById(w.id),u=modeSwUntil(),err=modeSwErr(u),l=umRules(m),cur=umCurrent(),back=u&&!err?umSchedAt(new Date(+u+1000)):null;
  const nm=x=>x.slice(0,4).map(r=>"«"+escHtml(r.name)+"»").join(", ")+(x.length>4?` ${i18n("и ещё")} ${x.length-4}`:"");
  const opt=(v,t)=>`<label class="msw-o"><input type="radio" name="msw" value="${v}" ${w.min===v?"checked":""} ${onEv("change",["modeSwTerm",onEv.value])}>${i18n(t)}</label>`;
  document.getElementById("bmBody").innerHTML=`<p>${i18n("Сейчас действует")} «${escHtml(umName(cur))}».${cur?` ${i18n("Он перестанет действовать.")}`:""}</p>
    <p>${!m?i18n("Все правила будут работать по своим условиям."):m.off.all?`${i18n("Режим выключит все правила")} (${l.length}). ${i18n("Новые правила тоже.")}`:`${i18n("Режим выключит")} ${l.length} ${i18n(plural(l.length,"правило|правила|правил"))}: ${nm(l)}. ${i18n("Остальные правила работают по своим условиям.")}`}</p>
    <fieldset class="msw"><legend>${i18n("На сколько")}</legend>${MODE_TERMS.map(([v,t])=>opt(v,t)).join("")}${opt(0,"До времени")}
      ${w.min?"":`<input type="time" id="mswAt" value="${escHtml(w.at)}" aria-label="${i18n("До какого времени")}" ${onEv("blur",["modeSwAt",onEv.value])} ${onEv("keydown",onEv.key("Enter"),["modeSwAt",onEv.value,true])}>`}</fieldset>
    ${err?`<div class="nt err" role="alert">${i18n(err)}</div>`:`<p role="status">${i18n("До")} <b>${schWhenText(u)}</b> ${i18n("действует")} «${escHtml(umName(m))}». ${i18n("Потом действует режим по расписанию")}: «${escHtml(umName(back))}».</p>`}
    <p class="sub">${i18n("Ручной режим действует не больше 8 часов, поэтому забытый режим кончится сам. За 10 минут до конца консоль напомнит и предложит продлить срок.")}</p>`;
  document.getElementById("bmFoot").innerHTML=`<button type="button" class="btn" ${onEv("click",["closeBulkModal"])}>${i18n("Отмена")}</button><button type="button" class="btn pri" ${err?"disabled":""} ${onEv("click",["modeSwGo"])}>${i18n("Включить")}</button>`;
}
function modeSwGo(){
  const w=modeSw,u=modeSwUntil();if(!w||modeSwErr(u))return;
  closeBulkModal();umSetMan(w.id==="none"?null:w.id,u);
}
// Вернуть то, что было до ручного включения: прежний ручной режим на его срок или режим по расписанию
function umPostBack(was){
  const keep=was&&was.src==="manual"&&was.until&&was.until>new Date();
  return API.post("/modes/current",keep?{modeId:was.id,until:was.until.toISOString()}:{modeId:null,until:null}).then(c=>{modeCurApply(c);hdModePaint();ruleIdxDrop();paint()});
}
function umSetMan(id,until){
  const was=umCur;
  API.post("/modes/current",{modeId:id,until:until.toISOString()}).then(c=>{
    modeCurApply(c);hdModePaint();ruleIdxDrop();paint();
    toastAction("rmode",`«${umName(id?umById(id):null)}» ${i18n("до")} ${umHM(until)}`,i18n("Отменить"),()=>{umPostBack(was).catch(e=>toast(problemText(e)))},10000);
  }).catch(e=>toast(problemText(e)));
}
function umOff(){
  const was=umCur;if(!umManNow())return;
  API.post("/modes/current",{modeId:null,until:null}).then(c=>{
    modeCurApply(c);hdModePaint();ruleIdxDrop();paint();
    toastAction("umoff",`${i18n("Снова по расписанию")}: «${umName(umCurrent())}»`,i18n("Отменить"),()=>{umPostBack(was).catch(e=>toast(problemText(e)))},10000);
  }).catch(e=>toast(problemText(e)));
}
// Напоминание за 10 минут до конца: «Продлить на 1 час». Конец срока наступает на сервере: консоль перечитывает действующий режим
let umRemindT=null,umEndT=null;
function umRemindPlan(){
  clearTimeout(umRemindT);clearTimeout(umEndT);removeToastAction("mremind");
  const x=umManNow();if(!x)return;
  const until=+x.until,id=x.id;
  umRemindT=setTimeout(()=>{
    if(!umManNow()||+umCur.until!==until)return;
    toastAction("mremind",`«${umName(id?umById(id):null)}» ${i18n("до")} ${umHM(new Date(until))}, ${i18n("потом по расписанию")}: «${umName(umSchedAt(new Date(until+1000)))}»`,i18n("Продлить на 1 час"),()=>{
      umSetMan(id,new Date(Math.min(until+60*60000,Date.now()+MODE_TERM_MAX*60000-30000)));
    },Math.max(1000,until-Date.now()));
    document.getElementById("ttu-mremind")?.classList.add("no-timer");
  },Math.max(0,until-MODE_REMIND*60000-Date.now()));
  umEndT=setTimeout(()=>{modeCurLoad().catch(()=>{})},Math.max(0,until-Date.now())+200);
}

// Страница «Режимы»
function ruleModesUI(){
  const cur=umCurrent(),man=umManNow(),offNow=umRules(cur);
  const back=man?umSchedAt(new Date(+man.until+1000)):null,sch=umSchedAt();
  const rows=UMODES.map(m=>{
    const s=m.sched&&schById(m.sched),a=umActive(m),u=umRules(m),dis=m._pend?"disabled":"";
    const schedSel=`<select aria-label="${escHtml(i18n("Когда включается режим")+" «"+m.name+"»")}" ${dis} ${onEv("change",["modeSched",`${m.id}`,onEv.value])}>
      <option value="" ${m.sched?"":"selected"}>${i18n("Только вручную")}</option>
      ${m.sched&&!s?`<option selected disabled>${i18n("— удалено —")}</option>`:""}
      <optgroup label="${i18n("По расписанию")}">${SCHEDS.filter(x=>!x._gone&&(!x.own||x.id===m.sched)).map(x=>`<option value="${x.id}" ${x.id===m.sched?"selected":""}>${escHtml(x.own?`${x.name} (${i18n("только здесь")})`:x.name)}</option>`).join("")}</optgroup>
      <optgroup label="${i18n("Ещё")}"><option value="__new">${i18n("Новое расписание…")}</option></optgroup></select>`;
    const offSel=`<select aria-label="${escHtml(i18n("Что выключает режим")+" «"+m.name+"»")}" ${dis} ${onEv("change",["modeOffKind",`${m.id}`,onEv.value])}><option value="all" ${m.off.all?"selected":""}>${i18n("Все правила")}</option><option value="some" ${m.off.all?"":"selected"}>${i18n("Выбранные правила")}</option></select>`;
    const nowCell=a?`<span class="um-on">${i18n("действует")}</span><div class="sub">${escHtml(umNowText())}</div>${a==="man"?`<button type="button" class="lk lk-act" data-needs="setModeCurrent" ${onEv("click",["umOff"])}>${i18n("Вернуть по расписанию")}</button>`:""}`
      :man&&sch===m?`<span class="sub">${i18n("По расписанию, но до")} ${umHM(man.until)} ${i18n("его заменяет другой режим")}</span>`
      :`<button type="button" class="btn s" ${dis} ${onEv("click",["ruleModeSwitch",`${m.id}`])}>${i18n("Включить…")}</button>`;
    return`<tr data-mode="${m.id}" class="${m._pend?"pending":""}">
      <td><div class="sch-mn"><span class="sch-sw" style="background:${m.color}"></span><input type="text" value="${escHtml(m.name)}" ${dis} data-tip="${escHtml(m.name)} — ${i18n("Переименовать")}" aria-label="${i18n("Название режима")}" ${onEv("change",["modeRename",`${m.id}`,onEv.value])}><span class="sch-pen" aria-hidden="true">✎</span></div></td>
      <td>${schedSel}<div class="sub">${s?`${escHtml(schText(s))} · <button type="button" class="lk" ${dis} ${onEv("click",["schDlgOpen",m.sched,{from:{k:"mode",id:m.id}}])}>${i18n("Изменить…")}</button>`:i18n("Режим включает оператор на срок")}</div></td>
      <td>${offSel}<div class="sub">${m.off.all?i18n("Режим выключает и новые правила"):`<button type="button" class="lk" ${dis} ${onEv("click",["umRulesOpen",`${m.id}`])}>${u.length} ${i18n(plural(u.length,"правило|правила|правил"))} · ${i18n("Выбрать…")}</button>`}</div></td>
      <td>${nowCell}</td>
      <td class="sch-ma"><button type="button" class="btn s btn-icon" ${m.sys||m._pend?`disabled data-tip="${i18n("Встроенный режим удалить нельзя")}"`:`data-tip="${i18n("Удалить режим…")}"`} aria-label="${i18n("Удалить режим")}" ${onEv("click",["modeDelAsk",`${m.id}`])}>${lu("x")}</button></td></tr>`;
  }).join("");
  // «Обычная работа» — не режим, а его отсутствие: строка без настроек, действует всё время, не занятое другими режимами
  const baseNow=!cur?`<span class="um-on">${i18n("действует")}</span>${man?`<div class="sub">${escHtml(umNowText())}</div><button type="button" class="lk lk-act" data-needs="setModeCurrent" ${onEv("click",["umOff"])}>${i18n("Вернуть по расписанию")}</button>`:""}`
    :`<button type="button" class="btn s" ${onEv("click",["ruleModeSwitch","none"])}>${i18n("Включить…")}</button>`;
  const baseRow=`<tr data-mode="none" class="um-base">
      <td><div class="sch-mn"><span class="sch-sw" style="background:var(--mu)"></span><b>${i18n("Обычная работа")}</b></div><div class="sub">${i18n("По умолчанию")}</div></td>
      <td><select disabled aria-label="${i18n("Когда включается «Обычная работа»")}"><option>${i18n("Всё остальное время")}</option></select><div class="sub">${i18n("Когда не действует другой режим")}</div></td>
      <td><select disabled aria-label="${i18n("Что выключает «Обычная работа»")}"><option>${i18n("Ничего")}</option></select><div class="sub">${i18n("Все правила работают по своим условиям")}</div></td>
      <td>${baseNow}</td>
      <td class="sch-ma"><button type="button" class="btn s btn-icon" disabled data-tip="${i18n("«Обычная работа» не режим. Удалить её нельзя.")}" aria-label="${i18n("Удалить режим")}">${lu("x")}</button></td></tr>`;
  const ov=umOverlapNow();
  const nowLine=`<span class="sch-sw lg" style="background:${umColor(cur)}"></span><span>${i18n("Сейчас")}: <b>${escHtml(umName(cur))}</b>${umNowText()?` <span class="sub">(${escHtml(umNowText())})</span>`:""}. ${cur?`${i18n("Режим выключает")} ${offNow.length} ${i18n(plural(offNow.length,"правило|правила|правил"))}.`:i18n("Все правила работают по своим условиям.")}${man?` ${i18n("После")} ${umHM(man.until)} ${i18n("действует режим по расписанию")}: «${escHtml(umName(back))}».`:""}</span>
    ${man?`<button type="button" class="btn s" data-needs="setModeCurrent" ${onEv("click",["umOff"])}>${i18n("Вернуть по расписанию")}</button>`:cur?`<button type="button" class="btn s" ${onEv("click",["ruleModeSwitch","none"])}>${i18n("Обычная работа…")}</button>`:""}`;
  paintMain(mainHd(i18n("Автоматизация"),i18n("Режимы"),"Режим выключает правила: все или выбранные. В каждый момент действует один режим или «Обычная работа». В «Обычной работе» все правила работают по своим условиям. Режим включает расписание или оператор на срок")+
    `<div class="sc">
      <div class="card"><div class="cb mode-now">${nowLine}</div></div>
      ${card("Режимы",`${ov?`<div class="nt err" role="alert">${i18n("Расписания режимов пересекаются")}: «${escHtml(i18n(ov.m.name))}» ${i18n("и")} ${umOverlapText(ov)}. ${i18n("Режимы не накладываются. Поменять одно из расписаний.")}</div>`:""}
        <table class="bk-t sch-mt2"><tr><th>${i18n("Режим")}</th><th>${i18n("Включается")}</th><th>${i18n("Выключает")}</th><th>${i18n("Сейчас")}</th><th></th></tr>${baseRow}${rows}</table>
        <p class="sub">${i18n("Действует один режим за раз. Время, которое не занято расписанием другого режима, занимает «Обычная работа». Расписания режимов не пересекаются.")} ${i18n("Оператор включает режим вручную на срок до 8 часов. Ручной режим заменяет режим по расписанию. После срока снова действует расписание. За 10 минут до конца срока консоль напомнит и предложит продлить его.")}</p>`,`<button type="button" class="btn s" ${onEv("click",["modeAdd"])}>${lu("plus")}${i18n("Режим")}</button>`)}
    </div>`);
}
// Шапка консоли: действующий режим и меню «Включить…»
// Режим по расписанию начинается и кончается без действий пользователя: сервер сообщает об этом событием objectMode
function hdModePaint(){
  const b=document.getElementById("hdMode");if(!b)return;
  b.hidden=!umReady||!can("getModeCurrent");if(b.hidden)return;
  const cur=umCurrent(),man=umManNow(),t=umNowText();
  b.classList.toggle("manual",!!man);
  b.dataset.tip=`${i18n("Режим")}: ${umName(cur)}${t?` (${t})`:""}`;
  b.setAttribute("aria-label",`${i18n("Режим")}: ${umName(cur)}. ${i18n("Включить другой режим")}`);
  b.innerHTML=`${cur?`<span class="sch-sw" style="background:${cur.color}"></span>`:""}<b>${escHtml(umName(cur))}</b>${man?`<small>${escHtml(t)}</small>`:""}${CHEV_BTN}`;
}
function hdModeMenu(ev){
  ev.stopPropagation();
  const menu=document.getElementById("tctx"),btn=ev.currentTarget;if(!menu)return;
  const cur=umCurrent(),man=umManNow();
  const sw=m=>`<span class="tctx-ic">${m?`<span class="sch-sw" style="background:${m.color}"></span>`:""}</span>`;
  menu.innerHTML=[...(man?[tctxItem(`${i18n("Вернуть по расписанию")}: «${escHtml(umName(umSchedAt()))}»`,`closeTreeCtx();umOff()`),tctxSep()]:[]),
    ...(cur?[tctxItem(`${i18n("Обычная работа")}…`,`closeTreeCtx();ruleModeSwitch('none')`,sw(null))]:[]),
    ...umList().filter(m=>m!==cur).map(m=>tctxItem(`${i18n("Включить")} «${escHtml(i18n(m.name))}»…`,`closeTreeCtx();ruleModeSwitch('${m.id}')`,sw(m))),
    tctxSep(),tctxItem(`${i18n("Режимы")}…`,`closeTreeCtx();hdModeGo()`)].join("");
  menu.classList.add("open");btn.setAttribute("aria-expanded","true");menu.style.left="0px";menu.style.top="0px";
  const b=btn.getBoundingClientRect(),mw=menu.offsetWidth,mh=menu.offsetHeight;
  menu.style.left=Math.max(8,Math.min(Math.round(b.right-mw),innerWidth-mw-8))+"px";
  menu.style.top=Math.round(b.bottom+4+mh>innerHeight-8?Math.max(8,b.top-mh-4):b.bottom+4)+"px";
  addSplitMenu.from=btn;   // Esc и выбор пункта возвращают фокус на кнопку
  menu.querySelector("button:not(:disabled)")?.focus();
}
function hdModeGo(){if(app!=="rules"&&!setApp("rules"))return;ruleOpen("modes",true)}

// ── В меню оператора ──
function ruleMenuHtml(r){
  return`<div class="ln ln-sw"><div>${i18n("В меню оператора")}<br><span class="sub">${i18n("Оператор запускает правило кнопкой в клиенте")}</span></div><div class="sw ${r.menu?"on":""}" role="switch" aria-checked="${!!r.menu}" data-tip="${r.menu?i18n("Убрать из меню оператора"):i18n("Показать в меню оператора")}" ${onEv("click",["ruleToggleMenu"])}></div></div>`;
}
// Запуск другими правилами («Запустить правило»): по умолчанию разрешён; выключенный — защита от случайных цепочек.
function ruleChainHtml(r){
  const on=r.chain!==false;
  return`<div class="ln ln-sw"><div>${i18n("Может запускаться другими правилами")}<br><span class="sub">${i18n("Если выключить, действие «Запустить правило» с этим правилом в других правилах станет ошибкой")}</span></div><div class="sw ${on?"on":""}" role="switch" aria-checked="${on}" data-tip="${i18n(on?"Запретить запуск другими правилами":"Разрешить запуск другими правилами")}" ${onEv("click",["ruleToggleChain"])}></div></div>`;
}
function ruleToggleChain(){ruleEdit(r=>{r.chain=r.chain===false})}
// Расписание — это запуск, поэтому оно в карточке «Запуск», а не среди условий.
function ruleSchedBody(r){
  const s=r.sched||{days:[],at:""};
  return`<div class="rl-chips">${RULE_DAYS.map((d,i)=>`<button type="button" class="stchip ${s.days.includes(i+1)?"on":""}" aria-pressed="${s.days.includes(i+1)}" ${onEv("click",["ruleSchedDay",i+1])}><span class="stchip-lab">${i18n(d)}</span></button>`).join("")}</div>
    <div class="g" style="margin-top:8px"><div><label>${i18n("Время запуска")}</label><input type="time" value="${escHtml(s.at||"")}" ${onEv("blur",["ruleSchedAt",onEv.value])} ${onEv("keydown",onEv.key("Enter"),["ruleSchedAt",onEv.value])}></div></div>
    ${ruleFeat("every")||s.every?`<label class="rl-flag"><input type="checkbox" ${s.every?"checked":""} ${onEv("change",["ruleEveryOn",onEv.checked])}> ${i18n("Повторять с интервалом")}</label>`:""}
    ${s.every?`<div class="rl-foot"><span class="rl-win">${i18n("каждые")} <input type="number" min="1" max="10080" value="${s.every}" aria-label="${i18n("Минут")}" ${onEv("change",["ruleEverySet",onEv.value])}> ${i18n("мин")}</span>
      <label class="rl-flag"><input type="checkbox" ${s.rnd?"checked":""} ${onEv("change",["ruleEveryRnd",onEv.checked])}> ${i18n("в случайный момент интервала")}</label></div>`:""}
    <p class="sub">${i18n(s.every?"Событий нет. Правило запускается в указанное время в выбранные дни и потом каждые N минут.":"Событий нет. Правило запускается по дням недели и времени.")}</p>`;
}
function ruleToggleMenu(){ruleEdit(r=>{r.menu=!r.menu})}
function ruleSchedDay(d){
  ruleEdit(r=>{const s=r.sched=r.sched||{days:[],at:"10:00"},i=s.days.indexOf(d);
    if(i<0)s.days.push(d);else s.days.splice(i,1);s.days.sort((a,b)=>a-b)});
}
// Время пишем по уходу из поля и по Enter, а не на каждое change: ruleEdit перерисовывает экран, поле теряет фокус,
// и человек не может набрать минуты после часов
function ruleSchedAt(v){if(!v||(curRule()?.sched?.at||"")===v)return;ruleEdit(r=>{r.sched=r.sched||{days:[1],at:v};r.sched.at=v})}

// ── Паспорт ──
function ruleServerName(id){
  const s=id&&servers.find(x=>x.id===id);
  return s?locName(s):(id||"—");
}
function ruleRunAsName(id){
  if(!id||id==="system")return i18n("Система");
  const r=accRoles().find(x=>x.id===id);
  return r?r.n:id;
}
function rulePassportBody(r){
  const users=[...new Set([...accUsers().map(u=>u.login),ACC_ME,r.owner].filter(Boolean))];
  const svs=servers.filter(x=>!isUnallocated(x.id)||x.id===r.server);
  const who=x=>`${escHtml(x.by)}, ${escHtml(x.at)}`;
  return`<div class="g">
      <div><label>${i18n("Владелец")}</label>${selHtml(users.map(u=>[u,u]),r.owner,"setRuleField('owner',this.value)","Владелец")}</div>
      <div><label>${i18n("Назначение")}</label><input type="text" value="${escHtml(r.purpose||"")}" placeholder="${i18n("Одно предложение: что делает правило и для чего")}" ${onEv("change",["setRuleField","purpose",onEv.value])}></div>
      <div><label>${i18n("Выполняется на сервере")}</label>${selHtml(svs.map(x=>[x.id,locName(x)]),r.server,"setRuleField('server',this.value)","Выполняется на сервере")}</div>
      <div><label>${i18n("Выполняется от имени")}</label>${selHtml([["system","Система"],...accRoles().map(x=>[x.id,x.n])],r.runAs,"setRuleField('runAs',this.value)","Выполняется от имени")}</div>
      <div><label>${i18n("Метки серверов")}</label>${chipsHtml(refLabels,r.labels,"ruleLabelToggle")}</div>
      <div><label>${i18n("Создано")}</label><input type="text" value="${who(r.created)}" readonly disabled></div>
      <div><label>${i18n("Изменено")}</label><input type="text" value="${who(r.changed)}" readonly disabled></div>
    </div>
    ${ruleRunnersHtml(r)}
    <p class="sub">${i18n("Сервер выполняет правило от имени выбранной роли. Если у роли нет доступа к устройству, у правила тоже нет доступа к нему.")} ${i18n("У роли «Система» нет ограничений.")}</p>`;
}

// ── История версий ──
// Версия — состояние правила после применения правки, а также после оперативных действий, которые
// идут мимо черновика: перевод в другое состояние, «Приглушить», порядок на событие. Тишина и порядок —
// отношения, а не содержимое правила, поэтому в снимок не входят: такие версии подписаны в note.
// «Вернуть эту версию» — не откат на месте: поля версии ложатся в черновик, дальше обычный план и «Применить».
const ruleHist={};   // id → [{v,at,by,snap,note}], старые первыми
// Применённое состояние: у правила с черновиком — снимок «до» (правки черновика ещё не версия).
function ruleCurSnap(r){
  const src=ruleDraft&&ruleDraft.id===r.id?ruleDraft.snap:r;
  if(!src)return null;
  const o=ruleClone(src);["_new","_auto","mute","order"].forEach(k=>delete o[k]);return o;
}
// Вкладки карточки правила: настройка, журнал запусков, паспорт и история версий
const RULE_TABS=[["cfg","Настройка"],["runs","Запуски"],["pass","Паспорт"],["hist","История"]];
function ruleTabsHtml(r){
  return RULE_TABS.map(([id,x])=>`<button type="button" role="tab" aria-selected="${ruleTab===id}" tabindex="${ruleTab===id?0:-1}" data-fk="tab:${id}" class="tab ${ruleTab===id?"on":""}" ${onEv("keydown",["ruleTabKey",onEv.event])} ${onEv("click",["ruleTabPick",`${id}`])}>${i18n(x)}${id==="hist"||id==="runs"?` <span class="acc-tabcnt">${((id==="hist"?ruleHist:ruleFires)[r.id]||[]).length}</span>`:""}</button>`).join("");
}
function ruleTabPick(t){ruleTabSet(t);paint();document.querySelector(".hd .tabs .tab.on")?.focus({preventScroll:true})}
function ruleTabKey(e){
  const d=e.key==="ArrowRight"?1:e.key==="ArrowLeft"?-1:0;if(!d)return;
  e.preventDefault();const ids=RULE_TABS.map(x=>x[0]),i=ids.indexOf(ruleTab);
  ruleTabPick(ids[(i+d+ids.length)%ids.length]);
}
function ruleHistCard(r){
  const h=ruleHist[r.id]||[];
  if(!h.length)return card("История версий",`<p class="sub">${i18n("Версий пока нет. Первая версия появится после «Применить».")}</p>`);
  const cur=h[h.length-1].v,pend=rulePendingIds().has(r.id),why=pend?"Консоль удалит правило после отсчёта":"";
  const rows=[...h].reverse().map(e=>{
    const i=h.indexOf(e),d=i?ruleDiffOf(h[i-1].snap,e.snap):[],isCur=e.v===cur;
    const li=d.slice(0,4).map(x=>`<li>${escHtml(x.label)}: ${escHtml(x.fromT)} → <b>${escHtml(x.toT)}</b></li>`).join("")+(d.length>4?`<li class="sub">${i18n("и ещё")} ${d.length-4}</li>`:"")
      +(e.note?`<li class="sub">${escHtml(e.note)}</li>`:"");
    const btns=isCur?"":`<button type="button" class="btn s" ${onEv("click",["ruleHistCompare",`${r.id}`,e.v])}>${i18n("Сравнить с текущей")}</button>
      <button type="button" class="btn s" ${why?`disabled data-tip="${i18n(why)}"`:""} ${onEv("click",["ruleHistRestore",`${r.id}`,e.v])}>${i18n("Вернуть эту версию")}</button>`;
    return`<tr class="${isCur?"rl-vcur":""}"><td class="rl-vn"><b>${i18n("Версия")} ${e.v}</b>${isCur?`<br><span class="draft-chip rl-chip">${i18n("текущая")}</span>`:""}</td>
      <td class="rl-vw">${escHtml(e.at)}<br><span class="sub">${escHtml(e.by)}</span></td>
      <td><ul class="rl-vl">${li||`<li class="sub">${i18n(i?"Без видимых изменений":"Первая версия")}</li>`}</ul></td><td class="rl-va">${btns}</td></tr>`;
  }).join("");
  return card("История версий",`<p class="sub">${i18n("Консоль создаёт версию после каждого «Применить» и после каждого изменения состояния. Чтобы вернуть версию, консоль копирует её значения в черновик. Потом консоль показывает план, и возврат можно отменить. Версия не возвращает приглушение и порядок.")}</p>
    <table class="rl-ver"><tr><th>${i18n("Версия")}</th><th>${i18n("Когда и кто")}</th><th>${i18n("Что изменилось")}</th><th></th></tr>${rows}</table>`);
}
function ruleHistCompare(id,v){
  const r=rules.find(x=>x.id===id),e=(ruleHist[id]||[]).find(x=>x.v===v);if(!r||!e)return;
  const d=ruleDiffOf(e.snap,ruleCurSnap(r)||ruleClone(r));
  const rows=d.map((x,i)=>`<tr><td class="bk-num">${i+1}</td><td>${escHtml(x.label)}</td><td class="bk-note">${escHtml(x.fromT)}</td><td><b>${escHtml(x.toT)}</b></td></tr>`).join("");
  openBulkModal(`${i18n("Версия")} ${v} ${i18n("и текущая")}: «${escHtml(r.name)}»`,
    d.length?`<table class="bk-table"><thead><tr><th>#</th><th>${i18n("Параметр")}</th><th>${i18n("Версия")} ${v}</th><th>${i18n("Текущая")}</th></tr></thead><tbody>${rows}</tbody></table>`
      :`<p>${i18n("Версия совпадает с текущей.")}</p>`,
    `<button type="button" class="btn" ${onEv("click",["closeBulkModal"])}>${i18n("Закрыть")}</button>${d.length?`<button type="button" class="btn pri" ${onEv("click",["ruleHistRestore",`${id}`,v])}>${i18n("Вернуть эту версию")}</button>`:""}`,"bbox-wide");
}
const RULE_HIST_KEEP=["id","created","changed","mute","order","_new","_auto"];
function ruleHistRestore(id,v){
  closeBulkModal();
  const r=rules.find(x=>x.id===id),e=(ruleHist[id]||[]).find(x=>x.v===v);if(!r||!e)return;
  if(rulePendingIds().has(id)){toast("Консоль удалит правило после отсчёта. Изменения не сохранятся");return}
  if(ruleGuard(()=>ruleHistRestore(id,v)))return;           // есть неприменённые правки — сначала вопрос
  const live=rules.find(x=>x.id===id);
  if(!ruleDiffOf(e.snap,ruleCurSnap(live)).length){toast("Версия совпадает с текущей");return}
  ruleTabSet("cfg");
  ruleEdit(x=>{
    const s=ruleClone(e.snap);delete s.id;delete s.created;delete s.changed;
    Object.keys(x).forEach(k=>{if(!RULE_HIST_KEEP.includes(k))delete x[k]});
    Object.assign(x,s);
  });
  if(ruleDraft&&ruleDraft.id===id){ruleDraft.fromVer=v;rulePlan()}
}
// Демо: у r1 и r2 версии получены откатом текущего состояния назад: undo(s) превращает снимок «после» в снимок «до».
// «Запускать вручную могут»: роли из «Прав» с уровнем «Выполнение» на это правило — своим исключением (macro:<id>) или правом по умолчанию.
// Роли с неограниченным доступом запускают всегда и в список не идут.
function ruleRunners(r){
  const dom=(domains[0]||{}).id;
  if(!ACC_LV.macro)return[];
  return accRoles().filter(x=>!x.g.unr).map(x=>({r:x,...accRoleLevel(x,"macro:"+r.id,"macro",dom)})).filter(x=>x.lv==="FULL");
}
function ruleRunnersHtml(r){
  const l=ruleRunners(r);
  const lk=x=>`<button type="button" class="lk" data-tip="${i18n(x.src.k==="obj"?"Исключение для этого правила":"Право по умолчанию для «Правил автоматизации»")}" ${onEv("click",["ruleGoRole",`${x.r.id}`,`${x.src.k}`])}>${escHtml(x.r.n)}</button>`;
  return`<p class="rl-who">${i18n("Запускать вручную могут")}: ${l.length?l.map(x=>"«"+lk(x)+"»").join(", "):i18n("никто, кроме администраторов")}</p>`;
}
// Переход в «Права» на роль: к исключению для правила, если оно задано, иначе к праву по умолчанию; место подсвечивается.
function ruleGoRole(rid,k){
  if(ruleGuard(()=>ruleGoRole(rid,k),undefined,true))return;
  if(k==="obj")accJumpObj(rid,"macro:"+rule,(domains[0]||{}).id);else accJumpDef(rid,"macro");
}

// ── Обзор ──
// Что запускается чаще всего, где отказы и что сейчас не работает. Данные — из журнала запусков
// (ruleFires) и состояния правил.
// Переменные для рантайм-мест («Сейчас», «Запустить сейчас», пробный запуск): значения последнего настоящего запуска.
// Проверка без слова «Условие»: ««Режим объекта»: Ночь».
function ruleCondTail(c){const pre=i18n("Условие");return c.label.startsWith(pre)?c.label.slice(pre.length).replace(/^:?\s*/,""):c.label}
function ruleRtVars(r){return ruleVarsOf(r,ruleRealFires(r.id)[0]||null)}
// Обзор: что выполняется сейчас — первое работающее правило с каждым долгим шагом (ждёт событие, эскалация,
// вопрос оператору). Демо-нагрузка: в API её нет, считается по правилам
function ruleRateSkips(r){return ruleRealFires(r.id).filter(f=>f.checks.some(c=>!c.ok&&c.label.includes(i18n("Лимит в минуту")))).length}
function ruleFailFires(r){return ruleRealFires(r.id).filter(f=>ruleFireIn(f,"fail")).length}
function ruleLk(r){return`<button type="button" class="lk" ${onEv("click",["ruleOpen",`${r.id}`,true])}>${escHtml(r.name)}</button>`}
// Правило с фильтром трассы «С отказами»: открывается карточка на вкладке «Запуски».
function ruleOvFails(id){
  ruleTraceFiltSet("fail");ruleTraceKeepSet(true);resetPage("fires:"+id);listQ["fires:"+id]="";ruleTabSet("runs");
  ruleOpen(id,true);ruleTraceKeepSet(false);
}
// Фильтр дерева: остаёмся на «Обзоре», место прихода — активный чип фильтра.
function ruleOvFilt(k){
  ruleFiltSet(k);paint();
  setTimeout(()=>{const el=document.querySelector("#aside .rl-chips .stchip.on");if(el)accFlash(()=>[el],true)},40);
}
function ruleOverviewUI(){
  const live=rules.filter(r=>!rulePendingIds().has(r.id));
  const top=live.map(r=>({r,n:ruleRealFires(r.id).length,skip:ruleRateSkips(r)})).filter(x=>x.n).sort((a,b)=>b.n-a.n||a.r.name.localeCompare(b.r.name)).slice(0,5);
  const freq=card("Самые частые за сутки",top.length?`<table><tr><th>${i18n("Правило")}</th><th>${i18n("Запусков")}</th><th>${i18n("Пропущено по лимиту")}</th><th>${i18n("Лимит")}</th></tr>${top.map(x=>`<tr><td>${ruleLk(x.r)}</td><td class="bk-num">${x.n}</td><td class="bk-num">${x.skip||"—"}</td><td class="bk-num">${x.r.rate} ${i18n("в минуту")}</td></tr>`).join("")}</table>
    <p class="sub">${i18n("Этим правилам может быть нужен лимит. Проверить, что лимит подходит. Проверить, что лимит не пропускает настоящие события.")}</p>`:`<p class="sub">${i18n("За сутки запусков не было")}</p>`);
  const bad=live.map(r=>({r,n:ruleFailFires(r)})).filter(x=>x.n).sort((a,b)=>b.n-a.n);
  const fails=card("Отказы за сутки",bad.length?`<ul class="rl-ovl">${bad.map(x=>`<li>${ruleLk(x.r)} <span class="sub">· ${x.n} ${i18n(plural(x.n,"запуск|запуска|запусков"))} ${i18n("с отказами")}</span> <button type="button" class="lk lk-act" ${onEv("click",["ruleOvFails",`${x.r.id}`])}>${i18n("Показать запуски")}</button></li>`).join("")}</ul>`:`<p class="sub">${i18n("Отказов нет")}</p>`);
  const why={muted:r=>`${i18n("приглушено до")} ${ruleMuteTill(ruleMuteNow(r))}`,maint:r=>`${i18n("режим")} «${i18n(ruleMaintNow(r).name)}»`,window:r=>ruleWindowNow(r).reason,
    watch:()=>i18n("только журнал"),off:()=>i18n("выключено")};
  const off=[["muted","Приглушены",live.filter(r=>ruleMuteNow(r))],["maint","Выключены режимом",live.filter(r=>ruleMaintNow(r))],["window","Выключены окном обслуживания (устарело)",live.filter(r=>ruleWindowNow(r))],
    ["watch","Только журнал",live.filter(r=>r.on&&r.watch)],["off","Выключены",live.filter(r=>!r.on)]];
  const idle=card("Не работают сейчас",`<table><tr><th>${i18n("Причина")}</th><th>${i18n("Правил")}</th><th>${i18n("Какие")}</th></tr>${off.map(([k,lab,l])=>`<tr><td>${i18n(lab)}</td><td class="bk-num">${l.length&&k!=="maint"&&k!=="window"?`<button type="button" class="lk" aria-label="${i18n("Показать в дереве")}: ${i18n(lab).toLowerCase()}, ${l.length}" ${onEv("click",["ruleOvFilt",`${k}`])}>${l.length}</button>`:l.length}</td>
      <td>${l.slice(0,3).map(r=>`${ruleLk(r)} <span class="sub">(${escHtml(why[k](r))})</span>`).join(", ")}${l.length>3?` ${i18n("и ещё")} ${l.length-3}`:""}</td></tr>`).join("")}</table>
    <p class="sub">${i18n("Чтобы открыть список этих правил в дереве, нажать на число.")} <button type="button" class="lk" ${onEv("click",["ruleOpen","modes",true])}>${i18n("Режимы")}</button></p>`);
  paintMain(mainHd(i18n("Автоматизация"),i18n("Обзор"),"Какие правила запускаются чаще всего, у каких правил отказы и что не работает")+`<div class="sc">${freq}${fails}${idle}</div>`);
}

// ── Запуск, копия ──
function ruleRunNow(){
  if(!can("runRule"))return;
  const r=curRule();
  if(!r||!r.on||ruleIssues(r).length||(ruleDraft&&ruleDraft.id===r.id)||rulePendingIds().has(r.id))return;
  // Запуск — это действия на живых устройствах: сначала показываем, что именно произойдёт.
  const names=a=>{const ds=ruleStepDevices(a,[]);return ds.length?(ds.length>4?`${ds.slice(0,3).map(locName).join(", ")} ${i18n("и ещё")} ${ds.length-3}`:ds.map(locName).join(", ")):refName(a.ref,actionKind(a).devTypes,"then")};
  const acts=ruleItems(r).map(({it:a,path})=>({a,depth:(path.length-1)/2,names:a.ctl?"":names(a)}));
  const down=[...new Set(ruleActs(r).flatMap(({it:a})=>ruleStepDevices(a,[]).map(n=>ruleDevDown(n,actionKind(a).action==="disable"))).filter(Boolean))];
  if(down.length>4)down.splice(3,down.length,`${i18n("и ещё")} ${down.length-3}`);
  // Условия считаются сейчас: не выполнено хоть одно — запуск пропустился бы, поэтому кнопка недоступна.
  const bad=ruleChecksFor(r,{via:"manual",date:new Date(),now:true}).filter(c=>!c.ok),mu=ruleMuteNow(r);
  askConfirm(`${i18n("Запустить")} «${r.name}» ${i18n("сейчас")}?`,
    `${bad.length?`<div class="nt bk-warn" role="alert">${lu("triangle-alert")} ${bad.map(c=>`${i18n("Не выполнено условие")}: ${escHtml(ruleCondTail(c))}${c.why?` (${escHtml(c.why)})`:""}`).join("; ")} — ${i18n("запуск будет пропущен")}</div>`:""}
     ${mu?`<p class="sub">${i18n("Правило приглушено. Но при ручном запуске правило выполнит действия.")}</p>`:""}
     <p>${i18n(r.watch?"Правило в состоянии «Только журнал». Правило не выполнит действия и запишет в журнал, что оно сделало бы":"Выполнятся действия")}:</p>
     <ul class="bk-del">${acts.map(x=>`<li>${"↳ ".repeat(x.depth)}${x.a.ctl?escHtml(ctlKind(x.a).text(x.a,ruleRtVars(r))):`${escHtml(actionLabelBare(x.a,{r}))}${x.names?` · ${escHtml(x.names)}`:""}`}</li>`).join("")}</ul>`,
    down.length&&!r.watch?`${i18n("Действие не выполнится")}: ${down.join("; ")}`:"","Запустить",()=>{
      ruleFireRun(r).then(rec=>{
        const n=ruleActSteps(rec).length,g=ruleStepGood(rec);
        ruleTraceOpen.add(ruleTraceKey(r,rec));listQ["fires:"+r.id]="";ruleTraceFiltSet("all");ruleTabSet("runs");
        paint();
        if(rec.res==="skip"){const c=rec.checks.find(x=>!x.ok);toast(`${i18n("Запуск пропущен")}: ${c?ruleCondTail(c):""}`);return}
        if(rec.res==="waiting"){toast(`${i18n("Правило запущено и ждёт ответ оператора")}: ${g} ${i18n("из")} ${n}`);return}
        toast(`${i18n(r.watch?"Записано в журнал: выполнилось бы":"Правило выполнено:")} ${g} ${i18n("из")} ${n}`);
      }).catch(e=>toast(problemText(e)));
    },{html:true,rawTitle:true,cancelLabel:"Отменить",okOff:bad.length?"Условия не выполнены. Правило пропустило бы запуск":""});
}
function ruleDuplicate(id){
  const src=rules.find(x=>x.id===id);if(!src)return;
  closeTreeCtx();
  if(rulePendingIds().has(id)){toast("Консоль удалит правило после отсчёта. Копировать нечего");return}
  if(ruleGuard(()=>ruleDuplicate(id)))return;
  if(!rules.includes(src))return;                  // ответ «Сбросить и перейти» мог убрать исходное новое правило
  const now=ruleNow(),r=ruleClone(src);
  delete r._new;delete r._auto;delete r.watchSince;delete r.mute;
  r.order=Math.max(0,...rules.map(ruleOrd))+1;
  Object.assign(r,{id:ruleNewId(),name:`${src.name} (${i18n("копия")})`,on:false,owner:ACC_ME,created:{by:ACC_ME,at:now},changed:{by:ACC_ME,at:now},_new:true});
  rules.push(r);ruleFires[r.id]=[];
  ruleDraftSet({id:r.id,snap:null});
  treeMatchCache.clear();searchMatchCache.clear();
  if(!ruleFiltOk(r,ruleFilt))ruleFiltSet("all");        // копия выключена — под фильтром «Работают» её не было бы видно
  ruleSet(r.id);ruleTabSet("cfg");tabSet("gen");paint();
  ruleFlashLanding();
}

// ── Выборка, включение и выключение ──
const ruleSel=new Set();
function ruleSelToggle(id,kb){
  if(ruleSel.has(id))ruleSel.delete(id);else ruleSel.add(id);
  renderTree();ruleAsideSync();
  if(kb)document.querySelector(`#tree .n[data-go="rule:${id}"] .rl-chk`)?.focus();   // с клавиатуры фокус остаётся на галочке
}
function ruleSelClear(){ruleSel.clear();renderTree();ruleAsideSync()}
function ruleMuteOpenSel(){ruleMuteOpen([...ruleSel])}
function ruleDeleteAskSel(){ruleDeleteAsk([...ruleSel])}
function ruleSelBarHtml(){
  [...ruleSel].forEach(id=>{if(!rules.some(r=>r.id===id))ruleSel.delete(id)});
  const n=ruleSel.size;if(!n)return"";
  return`<div class="rl-bar" role="toolbar" aria-label="${i18n("Отмеченные правила")}"><span>${i18n("Отмечено")} <b>${n}</b></span>
    <button type="button" class="lk lk-act" ${onEv("click",["ruleBulkToggle","on"])}>${i18n("Включить")}</button>
    <button type="button" class="lk lk-act" ${onEv("click",["ruleBulkToggle","watch"])}>${i18n("Только журнал")}</button>
    <button type="button" class="lk lk-act" ${onEv("click",["ruleBulkToggle","off"])}>${i18n("Выключить")}</button>
    <button type="button" class="lk lk-act" ${onEv("click",["ruleMuteOpenSel"])}>${i18n("Приглушить")}…</button>
    <button type="button" class="lk lk-act" ${onEv("click",["ruleDeleteAskSel"])}>${i18n("Удалить")}…</button>
    <button type="button" class="lk lk-act" ${onEv("click",["ruleSelClear"])}>${i18n("Снять отметки")}</button></div>`;
}
// Состояние, в которое переводят: "on" — «Работает», "watch" — «Только журнал», "off" — «Выключено».
const RULE_MODE_NAME={on:"Работает",watch:"Только журнал",off:"Выключено"};
const RULE_MODE_VERB={on:"Включить",watch:"Только журнал",off:"Выключить"};
// Что будет с правилом при переводе в состояние: ok — изменится, остальное — пропуск с причиной.
function ruleBulkVerdict(r,mode){
  if(ruleDraft&&ruleDraft.id===r.id&&ruleDiffLive().length)return["skip","пропущено: есть неприменённые изменения"];
  if(rulePendingIds().has(r.id))return["skip","пропущено: ждёт удаления"];
  if(ruleStateName(r)===RULE_MODE_NAME[mode])return["same",mode==="off"?"уже выключено":mode==="watch"?"уже в состоянии «Только журнал»":"уже работает"];
  if(mode!=="off"&&ruleIssues(r).length)return["skip","пропущено: ошибка в правиле"];
  return["ok",""];
}
// Правила, которые «Включить» запустит с широким действием: им нужна галочка, как в плане.
function ruleWideActs(r){
  return ruleActs(r).map(x=>x.it).filter(a=>a.ref!=="$src"&&!refBroken(a.ref)).map(a=>({a,k:actionKind(a),n:refNodes(a.ref,actionKind(a).devTypes).length})).filter(x=>x.n>RULE_WIDE);
}
function ruleWideList(rs){
  const rows=rs.map(r=>{const w=ruleWideActs(r),top=w.reduce((m,x)=>x.n>m.n?x:m,w[0]);return`<li>«${escHtml(r.name)}» — ${escHtml(ruleCntOf(top.n,top.k.devTypes))}</li>`}).join("");
  return`<div class="nt bk-warn" role="alert">${lu("triangle-alert")} ${i18n("Действие изменит много устройств одновременно")}:<ul class="bk-del">${rows}</ul></div>
    <label class="rl-opt" style="margin-top:10px"><input type="checkbox" ${onEv("change",["rwApplyGate",onEv.checked])}><span>${i18n("Я понимаю, что действия правил изменят эти устройства")}</span></label>`;
}
// «Включить» одного правила (меню, перевод в «Работает») с широким действием — через такое же подтверждение.
function rwApplyGate(ok){document.getElementById("rwApply").disabled=!ok}
function ruleWideRun(){ruleWideGo()}
let ruleWideGo=null;
function ruleWideGate(list,mode,go){
  const wide=mode==="on"?list.filter(r=>ruleWideActs(r).length):[];
  if(!wide.length){go();return}
  ruleWideGo=go;
  openBulkModal(`${i18n(RULE_MODE_VERB[mode])}: ${list.length} ${i18n(plural(list.length,"правило|правила|правил"))}`,ruleWideList(wide),
    `<button type="button" class="btn" ${onEv("click",["closeBulkModal"])}>${i18n("Назад")}</button><button type="button" class="btn pri" id="rwApply" disabled ${onEv("click",["closeBulkModal"],["ruleWideRun"])}>${i18n(RULE_MODE_VERB[mode])}</button>`,"bbox-wide");
}
function ruleBulkToggle(mode){
  const list=rules.filter(r=>ruleSel.has(r.id));if(!list.length)return;
  const ok=list.filter(r=>ruleBulkVerdict(r,mode)[0]==="ok").length;
  const wide=mode==="on"?list.filter(r=>ruleBulkVerdict(r,mode)[0]==="ok"&&ruleWideActs(r).length):[];
  const rows=list.map((r,i)=>{
    const[v,why]=ruleBulkVerdict(r,mode);
    return`<tr><td class="bk-num">${i+1}</td><td>${escHtml(r.name)}</td><td class="bk-note">${i18n(ruleStateName(r))}</td><td>${v==="ok"?`<b>${i18n(RULE_MODE_NAME[mode])}</b>`:`<span class="bk-note">${i18n(why)}</span>`}</td></tr>`;
  }).join("");
  openBulkModal(`${i18n(RULE_MODE_VERB[mode])}: ${list.length} ${i18n(plural(list.length,"правило|правила|правил"))}`,
    `<table class="bk-table"><thead><tr><th>#</th><th>${i18n("Правило")}</th><th>${i18n("Было")}</th><th>${i18n("Станет")}</th></tr></thead><tbody>${rows}</tbody></table>
     ${ok<list.length?`<div class="nt bk-warn">${lu("triangle-alert")} ${i18n("Консоль пропустила некоторые правила. У них есть ошибка или неприменённые изменения, или они уже в нужном состоянии.")}</div>`:""}${wide.length?ruleWideList(wide):""}`,
    `<button type="button" class="btn" ${onEv("click",["closeBulkModal"])}>${i18n("Назад")}</button><button type="button" class="btn pri" id="rwApply" ${ok&&!wide.length?"":"disabled"} ${onEv("click",["closeBulkModal"],["ruleBulkApply",`${mode}`])}>${i18n("Применить")} (${ok})</button>`,"bbox-wide");
}
function ruleBulkApply(mode){
  const list=rules.filter(r=>ruleSel.has(r.id)&&ruleBulkVerdict(r,mode)[0]==="ok");
  if(!list.length)return;
  ruleSel.clear();                       // до ruleSetMode: его перерисовка уже не должна показывать старую полосу
  ruleSetMode(list.map(r=>r.id),mode);
}
// Смена состояния сразу, без черновика: правила в списке не открыты, править в них нечего.
// «Включить» ставит «Работает»; «Выключить» watch не трогает — у выключаемого он остаётся как был.
let ruleUndoSeq=0;
function ruleUndoSeqSet(v){return ruleUndoSeq=v}
// Снимок черновика («до») тоже получает новое состояние: иначе сброс или отмена вернёт старое.
function ruleSetMode(ids,mode){
  const prev=ids.map(id=>{const r=rules.find(x=>x.id===id);return[id,r.on,!!r.watch]});
  const set={on:{enabled:true,logOnly:false},watch:{enabled:true,logOnly:true},off:{enabled:false}}[mode];
  // Состояние — быстрым групповым запросом: частичный успех, «Отменить» — обратный запрос
  rulesUpdate(ids.map(ruleId=>({ruleId,set}))).then(res=>{
    paint();
    if(res.failed.length)toast(problemText(res.failed[0].code));
    const ok=res.done.map(x=>x.id);if(!ok.length)return;
    const hv=new Map(ok.map(id=>[id,((ruleHist[id]||[]).slice(-1)[0]||{}).v]));
    toastAction("rundo:"+ok.join(",")+":"+(++ruleUndoSeq),`${i18n(RULE_MODE_NAME[mode])}: ${ok.length} ${i18n(plural(ok.length,"правило|правила|правил"))}`,i18n("Отменить"),()=>{
      rulesUpdate(prev.filter(([id])=>ok.includes(id)).map(([ruleId,was,wasW])=>({ruleId,set:was?{enabled:true,logOnly:wasW}:{enabled:false},historyNote:{code:"undo",params:{number:hv.get(ruleId),state:true}}})))
        .then(()=>{paint();toast("Изменение отменено")}).catch(e=>toast(problemText(e)));
    },10000);
  }).catch(e=>toast(problemText(e)));
}
function ruleToggleOne(id,mode){
  closeTreeCtx();
  const r=rules.find(x=>x.id===id);if(!r)return;
  if(rulePendingIds().has(id)){toast("Консоль удалит правило после отсчёта. Включать нечего");return}
  mode=mode||(r.on?"off":"on");
  const[v,why]=ruleBulkVerdict(r,mode);
  if(v!=="ok"){toast(why==="пропущено: ошибка в правиле"?"Правило с ошибкой нельзя включить":v==="same"?why:"Сначала применить или сбросить изменения правила");return}
  ruleWideGate([r],mode,()=>ruleSetMode([id],mode));
}

// ── Удаление ──
// Правила ждут удаления в той же очереди, что и объекты «Оборудования»: общий
// отсчёт в тосте, пауза при наведении, «Отменить». Идентификаторы в очереди с
// префиксом, чтобы не спутать правило «r1» с устройством «r1».
function rulePendingIds(){
  const s=new Set();
  pendingDel.forEach(p=>{if(p.rules)p.rules.forEach(id=>s.add(id))});
  return s;
}
function ruleDeleteAsk(ids){
  closeTreeCtx();
  const pend=rulePendingIds();
  const list=ids.map(id=>rules.find(x=>x.id===id)).filter(r=>r&&!pend.has(r.id));
  if(!list.length){toast("Консоль удалит правило после отсчёта. Чтобы отменить, нажать «Отменить» в уведомлении");return}
  const n=list.length,menuN=list.filter(r=>r.menu).length;
  const drafted=ruleDraft&&list.find(r=>r.id===ruleDraft.id&&ruleDiffLive().length);
  const names=list.slice(0,5).map(r=>`<li>«${escHtml(r.name)}»</li>`).join("")+(n>5?`<li>${i18n("и ещё")} ${n-5}</li>`:"");
  // Правила, которые запускают удаляемые через «Запустить правило», останутся, но это действие у них станет ошибкой.
  const gone=new Set(list.map(r=>r.id)),callers=rules.filter(x=>!gone.has(x.id)&&!pend.has(x.id)&&ruleActs(x).some(a=>a.it.action==="runrule"&&gone.has(a.it.rule)));
  const hist=list.some(r=>(ruleHist[r.id]||[]).length);
  askConfirm(n===1?"Удалить правило?":"Удалить правила?",
    `<p>${i18n("Пропадёт")}:</p><ul class="bk-del">${names}${hist?`<li>${i18n(n===1?"история версий правила":"история версий правил")}</li>`:""}${menuN?`<li>${i18n("кнопки в меню оператора")}: ${menuN}</li>`:""}${drafted?`<li>${i18n("неприменённые изменения правила")} «${escHtml(drafted.name)}»</li>`:""}</ul>
     ${callers.length?`<p>${i18n("Перестанут работать")}:</p><ul class="bk-del">${callers.slice(0,5).map(x=>`<li>«${escHtml(x.name)}» — ${i18n("запускает")} ${i18n(n===1?"это правило":"удаляемые правила")}</li>`).join("")}</ul>`:""}
     <p>${i18n("Останется")}: ${i18n("журнал запусков. Консоль не изменит устройства из этих правил.")}</p>`,
    "",i18n("Удалить"),()=>ruleDeleteSchedule(list.map(r=>r.id)),{html:true,typeCount:n});
}
function ruleDeleteSchedule(ids){
  const key="del"+(pendingSeqSet(pendingSeq+1)),delay=ids.length>3?15000:10000;
  const p={key,ids:ids.map(id=>"rule:"+id),rules:ids,deadline:Date.now()+delay,delay,timer:null,paused:false,left:0,commit:()=>ruleDeleteCommit(p.rules),back:null};
  p.timer=setTimeout(()=>commitDelete(key),delay);
  pendingDel.set(key,p);
  if(!pendingTicker)pendingTickerSet(setInterval(tickPending,1000));
  ids.forEach(id=>ruleSel.delete(id));
  renderTree();ruleAsideSync();
  const n=ids.length,name=n===1?`«${rules.find(x=>x.id===ids[0])?.name||""}»`:`${n} ${i18n(plural(n,"правило|правила|правил"))}`;
  toastAction(key,`${name} — ${i18n("удаление через")}`,i18n("Отменить"),()=>cancelDelete(key),null,{pause:()=>pausePending(key),resume:()=>resumePending(key),danger:true,ms:delay});
}
function ruleDeleteCommit(ids){
  if(ruleDraft&&ids.includes(ruleDraft.id))ruleRestore();   // черновик удаляемого правила теряет смысл
  // После отсчёта — одним запросом: частичный успех; история уходит с правилом, журнал запусков остаётся
  const saved=ids.filter(id=>autoVer.has(id));
  if(!saved.length){paint();return}
  API.post("/objects/delete",{idempotencyKey:opKey(),items:saved.map(id=>({id,version:autoVer.get(id)}))}).then(res=>{
    res.done.forEach(ruleDrop);
    paint();
    if(res.failed.length)toast(problemText(res.failed[0].code));
    const n=res.done.length;if(n)toast(n===1?"Правило удалено":`${i18n("Удалено правил")}: ${n}`);
  }).catch(e=>{toast(problemText(e));paint()});
}

// ── Меню строки ──
function ruleCtx(e,id){
  if(rcNative(e))return;
  e.preventDefault();e.stopPropagation();
  const r=rules.find(x=>x.id===id);if(!r)return;
  const multi=ruleSel.size>1&&ruleSel.has(id),k=ruleSel.size;
  const html=(multi?[
    tctxItem(`${i18n("Включить")} (${k})`,`closeTreeCtx();ruleBulkToggle('on')`),
    tctxItem(`${i18n("Только журнал")} (${k})`,`closeTreeCtx();ruleBulkToggle('watch')`),
    tctxItem(`${i18n("Выключить")} (${k})`,`closeTreeCtx();ruleBulkToggle('off')`),
    tctxSep(),
    tctxItem(`${i18n("Приглушить")}… (${k})`,`ruleMuteOpenSel()`),
    tctxItem(i18n("Снять отметки"),`closeTreeCtx();ruleSelClear()`),
    tctxSep(),
    tctxDanger(`${i18n("Удалить")}… (${k})`,`ruleDeleteAskSel()`)
  ]:[
    ...(rule===id?[]:[tctxItem(i18n("Открыть"),`closeTreeCtx();ruleOpen('${id}',true)`,null,false,"tctx-default"),tctxSep()]),   // меню — это ссылка: место прихода моргает
    ...(ruleState(r)==="watch"?[tctxItem(i18n("Перевести в «Работает»"),`ruleToggleOne('${id}','on')`),tctxItem(i18n("Выключить"),`ruleToggleOne('${id}','off')`)]
      :[tctxItem(i18n(r.on?"Выключить":"Включить"),`ruleToggleOne('${id}','${r.on?"off":"on"}')`),tctxItem(i18n("Перевести в «Только журнал»"),`ruleToggleOne('${id}','watch')`)]),
    ruleMuteNow(r)?tctxItem(i18n("Снять приглушение"),`ruleMuteSetTo(['${id}'],null)`):tctxItem(`${i18n("Приглушить")}…`,`ruleMuteOpen(['${id}'])`),
    tctxItem(i18n("Дублировать"),`closeTreeCtx();ruleDuplicate('${id}')`),
    tctxSep(),
    tctxDanger(`${i18n("Удалить")}…`,`ruleDeleteAsk(['${id}'])`)
  ]).join("");
  const btn=e.currentTarget&&e.currentTarget.classList&&e.currentTarget.classList.contains("n-menu")?e.currentTarget.getBoundingClientRect():null;
  rcShow(html,btn?{x:btn.left,y:btn.bottom+4}:rcPoint(e));
  rcMark(e.currentTarget?.closest?.(".n")||null);
  if(rcByKey(e))rcFocusFirst();
}

// ── Точки входа создания ──
// Событие или действие, с которого разумно начать правило по этому объекту.
function rulePresetFor(n){
  if(!n)return null;
  if(handCam(n))return{start:"event",when:[{sub:"det",kind:"motion",ref:n.id,match:{}}]};
  if(handOf(n,"sensor")||handOf(n,"acfa_sensor"))return{start:"event",when:[{sub:"vms",kind:"io.input",ref:n.id,match:{value:"active"}}]};
  if(handOf(n,"relay"))return{start:"event",then:[{sub:"vms",action:"output",ref:n.id,state:"pulse",pulse_ms:1000}]};
  if(handOf(n,"det")){
    const cam=find(n.id)?.p;
    if(!cam||!handCam(cam))return null;
    const tr=raTrig(n);
    return{start:"event",when:[{sub:"det",kind:tr.kind,ref:cam.id,match:tr.match}]};
  }
  return null;
}
let ruleQuiet=false;
// Переход в «Автоматизацию» без ссылочной вспышки; false — раздел не открылся (не объявлен, черновик ждёт ответа)
function ruleGoApp(){ruleQuiet=true;const ok=setApp("rules");ruleQuiet=false;return ok}
function ruleFromDevice(id){
  const p=rulePresetFor(find(id)?.n);if(!p)return;
  closeTreeCtx();
  if(!ruleGoApp())return;
  ruleNewOpen(p);
}
// Переход по ссылке из карточки, а не по рейке и дереву — как hwFromLink в «Оборудовании».
function ruleFromLink(){
  if(ruleQuiet)return false;
  if(hwJumpFlash)return true;
  const ev=window.event;if(!ev||ev.type!=="click"||!ev.target?.closest)return false;
  const t=ev.target;
  if(t.closest("#tree,.rail,.tabs"))return false;
  return!!t.closest(".lk,.cr-link,.ttu");
}

// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({grpAdd,grpDelAsk,grpRename,grpRuleAdd,grpRuleDel,grpRuleSet,hdModeGo,hdModeMenu,modeAdd,modeDelAsk,modeOffKind,
  modeRename,modeSched,modeSwAt,modeSwGo,modeSwTerm,modeToggleRule,ruleBulkApply,ruleBulkToggle,ruleCtx,ruleDeleteAsk,
  ruleDeleteAskSel,ruleDuplicate,ruleFromDevice,ruleGoRole,ruleHistCompare,ruleHistRestore,ruleModeSwitch,ruleMore,
  ruleMuteOpenSel,ruleOpenSch,ruleOvFails,ruleOvFilt,ruleRunNow,ruleSchedAt,ruleSchedDay,ruleSelClear,ruleSelToggle,
  ruleSrvToggle,ruleSumToggle,ruleTabKey,ruleTabPick,ruleToggleChain,ruleToggleMenu,ruleToggleOne,ruleWideRun,
  rwApplyGate,schAstro,schBarDown,schCalMonth,schCalPick,schCancelPage,schCopyAll,schCopyGo,schCopyOpen,schCopyTick,
  schCycLen,schCycStart,schDateAdd,schDateDel,schDateSet,schDelAsk,schDlgCancel,schDlgOpen,schDlgToLib,schDup,
  schGoDays,schGoGroup,schIvAdd,schIvDel,schIvSet,schLsAdd,schLsAll,schLsDay,schLsDel,schLsTime,schMore,schNew,
  schOvrMove,schOvrPick,schOvrSet,schRedo,schSave,schSetKind,schSetMode,schSetName,schSetView,schShare,schTpl,
  schTreeToggle,schUndo,schValid,umDlgAll,umDlgCk,umDlgKind,umDlgQ,umDlgSave,umList,umOff,umRulesOpen});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {afterPress,app,CHEV_BTN,dirty,i18n,ic,locName,lu,onEv,onListen,onReg,open,rule,ruleSet,ruleTab,ruleTabSet,
  searchMatchCache,sel,tabSet,treeMatchCache,TW_OPEN,TW_SHUT,uiLang} from "./boot.js";
import {API,can,domains,handCam,handOf,servers} from "./data-kinds.js";
import {problemText} from "./schema-forms.js";
import {ruleActs,ruleChecksFor,ruleDevDown,ruleFireRun,ruleFires,ruleItems,ruleRealFires,rules,ruleStepDevices,
  ruleVarsOf} from "./system-model.js";
import {AUTO_PEND,autoDirty,autoFlush,autoVer,cam,find,grpBody,grpSet,isUnallocated,kids,modeBody,modeCurApply,
  modeCurLoad,modesApply,modesVer,path,refLabels,ruleDrop,rulesUpdate,SCH_OWN_PEND,schBody,
  schSet} from "./automation-server.js";
import {askConfirm,closeTreeCtx,escHtml,hlText,mainHd,matchesText,setApp,toast} from "./nav-toasts.js";
import {hwJumpFlash,paintInto,paintMain,pick,renderTree,treeTail} from "./tree.js";
import {treeCntHtml} from "./tree-rows.js";
import {tctxDanger,tctxItem,tctxSep} from "./tree-menu.js";
import {card} from "./export-template.js";
import {vis} from "./tree-slices.js";
import {plural,resetPage} from "./pager.js";
import {listQ} from "./tables.js";
import {dw} from "./detectors.js";
import {chipsHtml,listToggled} from "./server-props.js";
import {actionKind,actionLabelBare,ctlKind,curRule,raTrig,refBroken,refName,refNodes,RULE_DAYS,RULE_IC,RULE_WIDE,
  ruleActSteps,ruleAsideSync,ruleClone,ruleCntOf,ruleDaysText,ruleDiff,ruleDiffLive,ruleDiffOf,ruleDraft,ruleDraftSet,
  ruleEdit,ruleFeat,ruleFilt,ruleFiltOk,ruleFiltSet,ruleFireIn,ruleFlashLanding,ruleGuard,ruleIdxDrop,ruleIssues,
  ruleMuteIc,ruleMuteNow,ruleMuteOpen,ruleMuteTill,ruleNewId,ruleNewOpen,ruleNow,ruleOpen,ruleOrd,rulePlan,
  ruleRestore,ruleSearchFields,ruleSlotKind,ruleState,ruleStateName,ruleStepGood,ruleSummary,ruleTraceFiltSet,
  ruleTraceKeepSet,ruleTraceKey,ruleTraceOpen,selHtml} from "./rules.js";
import {ACC_LV,ACC_ME,accFlash,accJumpDef,accJumpObj,accNewId,accRoleLevel,accRoles,
  accUsers} from "./access-roles.js";
import {addSplitMenu} from "./add-wizard.js";
import {paint} from "./paint.js";
import {rcByKey,rcFocusFirst,rcMark,rcNative,rcPoint,rcShow} from "./shell.js";
import {closeBulkModal,openBulkModal} from "./bulk-ops.js";
import {cancelDelete,commitDelete,opKey,pausePending,pendingDel,pendingSeq,pendingSeqSet,pendingTicker,
  pendingTickerSet,removeToastAction,resumePending,tickPending,toastAction} from "./queue.js";
export {DAY_GROUPS,grpAdd,grpById,grpDelAsk,grpDelRun,grpEdit,grpHit,grpName,grpNext,grpRename,grpRuleAdd,grpRuleDel,
  grpRuleHit,grpRuleHtml,grpRuleSet,grpRuleText,grpText,grpUses,hdModeGo,hdModeMenu,hdModePaint,MODE_REMIND,
  MODE_TERM_MAX,MODE_TERMS,modeAdd,modeDelAsk,modeDelRun,modeEdit,modeOffKind,modeRename,modeSched,modeSw,modeSwAt,
  modeSwErr,modeSwGo,modeSwPaint,modeSwTerm,modeSwUntil,modeToggleRule,RULE_HIST_KEEP,RULE_MODE_NAME,RULE_MODE_VERB,
  RULE_SRV_STATUS,RULE_TABS,ruleBulkApply,ruleBulkToggle,ruleBulkVerdict,ruleChainHtml,ruleCondTail,ruleCtx,
  ruleCurSnap,ruleDeleteAsk,ruleDeleteAskSel,ruleDeleteCommit,ruleDeleteSchedule,ruleDuplicate,ruleFailFires,
  ruleFromDevice,ruleFromLink,ruleGoApp,ruleGoRole,ruleHist,ruleHistCard,ruleHistCompare,ruleHistRestore,ruleIdleNote,
  ruleLiveMsg,ruleLiveMsgSet,ruleLiveTake,ruleLk,ruleMaintNow,ruleMenuHtml,ruleModesHtml,ruleModesUI,ruleModeSwitch,
  ruleMore,ruleMuteOpenSel,ruleOpenSch,ruleOverviewUI,ruleOvFails,ruleOvFilt,rulePassportBody,rulePendingIds,rulePl,
  rulePresetFor,ruleQuiet,ruleRateSkips,ruleRtVars,ruleRunAsName,ruleRunners,ruleRunnersHtml,ruleRunNow,ruleSchedAt,
  ruleSchedBody,ruleSchedDay,ruleSel,ruleSelBarHtml,ruleSelClear,ruleSelToggle,ruleServerName,ruleSetMode,
  ruleSrvCodeText,ruleSrvOpen,ruleSrvOpenSet,ruleSrvParts,ruleSrvStatusHtml,ruleSrvToggle,ruleStatusBand,ruleSumHtml,
  ruleSumOpen,ruleSumToggle,ruleTabKey,ruleTabPick,ruleTabsHtml,ruleToggleChain,ruleToggleMenu,ruleToggleOne,
  ruleUndoSeq,ruleUndoSeqSet,ruleWideActs,ruleWideGate,ruleWideGo,ruleWideList,ruleWideRun,ruleWindowNow,rwApplyGate,
  SCH_DAY_FULL,SCH_DOW_G,SCH_KINDS,SCH_MON_SHORT,SCH_MONTHS,SCH_MONTHS_GEN,SCH_NAME_MAX,SCH_NTH,SCH_TPL,schActive,
  schAdd,schAstro,schAstroIv,schBarDown,schBarHtml,schBase,schBaseText,schBlank,schById,schCalCard,schCalMonth,
  schCalNav,schCalPick,schCancelPage,schCarry,schCopyAll,schCopyGo,schCopyHtml,schCopyLayer,schCopyOpen,schCopyTick,
  schCrumb,schCycleDay,schCycLen,schCycStart,schDate,schDateAdd,schDateDel,schDateSet,schDateShort,schDateText,schDay,
  schDaysUI,schDelAsk,schDelFinish,schDelRun,schDirty,schDlg,schDlgCancel,schDlgHide,schDlgIsOpen,schDlgOpen,
  schDlgPaint,schDlgSeen,schDlgToLib,schDow,schDrag,schDup,schDur,schE,schEd,schEditorHtml,schEdNew,SCHEDS,schEmpty,
  schErase,schErasing,schErr,schFill,schGoDays,schGoGroup,schGroups,schGuard,schHM,schIso,schIvAdd,schIvDel,schIvList,
  schIvOut,schIvSet,schIvText,schKindBody,schLast,schLastSet,schLen,schListHtml,schListText,schLsAdd,schLsAll,
  schLsDay,schLsDel,schLsPendDrop,schLsTime,schMainCard,schMin,schMiniHtml,schMinText,schMonthHtml,schMore,schMut,
  schName,schNb,schNew,schNorm,schNotesHtml,schOvrCard,schOvrIv,schOvrMove,schOvrPick,schOvrSet,schOvrShadow,
  schOvrText,schOwn,schOwnerBind,schOwnerPut,schOwnText,schPageId,schPageUI,schPc,schPickHtml,schRaw,schRedo,
  schRepaint,schRO,schRowHtml,schRulerHtml,schSame,schSave,schSeq,schSetKind,schSetMode,schSetName,schSetView,
  schShare,schSun,schSunDay,schText,schToday,schTpl,schTreeHtml,schTreeIsOpen,schTreeOpen,schTreeToggle,schUndo,
  schUndoHtml,schUnion,schUseGo,schUses,schUsesHtml,schValid,schValidCard,schValidText,schW,schWeekText,schWhenText,
  schWhyLines,UM_PALETTE,umActive,umById,umColor,umCur,umCurrent,umCurSet,umDlg,umDlgAll,umDlgCk,umDlgKind,umDlgMeta,
  umDlgPaint,umDlgQ,umDlgSave,umDlgVis,umEndT,umHits,umHM,umList,umManNow,umName,umNowText,UMODES,umOff,umOffText,
  umOverlapNow,umOverlapProblem,umOverlapText,umPostBack,umReady,umReadySet,umRemindPlan,umRemindT,umRules,
  umRulesOpen,umSchedAt,umSetMan};
