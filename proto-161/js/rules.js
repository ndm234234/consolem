// ── Автоматизация ──────────────────────────────────────────────
// Каталог — это граница, а не удобство. Форма строится из него, поэтому
// правило физически не может попросить того, под что никто не написал
// исполнителя: выбор оператора — это выбор из списка выполнимого.
// devTypes — какие устройства можно выбрать в поле; значения в модели остаются
// техническими (closed/open), по-человечески они подписаны только на экране.
const TRIGGER_KINDS=[
  {sub:"vms",kind:"io.input",label:"Вход устройства",unitLabel:"Устройство",devTypes:["sensor","acfa_sensor"],ends:true,endsWord:"сигнал на входе",endsOf:"сигнала на входе",
   match:[{id:"value",label:"Состояние",opts:[],names:{active:"сработал",normal:"вернулся в норму"}}]},
  {sub:"det",kind:"motion",label:"Детектор: движение",unitLabel:"Камера",devTypes:["camera"],match:[],ends:true,endsWord:"движение",endsOf:"движения"},
  {sub:"det",kind:"linecross",label:"Детектор: пересечение линии",unitLabel:"Камера",devTypes:["camera"],match:[]},
  {sub:"det",kind:"lpr",label:"Детектор: номер",unitLabel:"Камера",devTypes:["camera"],match:[]},
  {sub:"det",kind:"other",label:"Детектор: другой вид",unitLabel:"Камера",devTypes:["camera"],match:[{id:"template",label:"Встроенный",opts:[],pre:"встроенный",dyn:ruleDetOthers,off:x=>x.detectorKind},{id:"detectorKind",label:"Серверный",opts:[],pre:"серверный",dyn:ruleDetServerKinds,off:x=>x.template}]},
  {sub:"vms",kind:"text",label:"Касса или источник событий: текст",unitLabel:"Источник",devTypes:["eventsrc"],match:[{id:"word",label:"Сообщение",opts:[],pre:"сообщение",dyn:ruleWordOpts,hide:mm=>!mm.word&&ruleLineOn()},
    {id:"line",label:"Текст содержит",opts:[],pre:"текст содержит",ft:"contains",off:()=>!ruleLineOn()}]},
  {sub:"vms",kind:"unit",label:"Единица СКУД: событие",unitLabel:"Единица",devTypes:["acfa_sensor","acfa_lock","acfa_fence"],match:[{id:"word",label:"Слово",opts:[],pre:"слово",dyn:ruleUnitWords}]},
  {sub:"vms",kind:"silent",label:"Обрыв потока камеры",unitLabel:"Камера",devTypes:["camera"],match:[]},
  {sub:"rec",kind:"segment.lost",label:"Пропал сегмент записи",unitLabel:"Камера",devTypes:["camera"],match:[]}];
// grp — группа в списке видов (STEP_GROUPS). devTypes:[] — действие без устройства (поле не рисуется, ref нет);
// via — устройство, через которое оно идёт (письмо — «Email-оповещатель»). def — значения нового пункта.
// fields: ref — устройство; opts — выбор ([значение, подпись] или строка); sel — выбор из роли/раскладки/правила;
// tpl — текст с переменными; on(a) — поле видно не всегда; req:false — не обязательно; lab(a) — свой заголовок подписи.
// Раскладки и мониторы видеостены — справочник системы (GET /reference): по имени в правиле, id — на сервере
const RULE_LAYOUTS=[]
const RULE_MONS=[],REF_LAYOUT=new Map(),REF_MONITOR=new Map()
const STEP_GROUPS=["Камера","Детектор","Тревога","Оператор","Уведомления","Другое","Ход выполнения"];
// Что объявила система: события и команды объектов — описания видов (UnitKind.events, actions с ruleAction), остальное —
// справочник (reference.rule*). null — справочник об этом молчит, предлагается всё; описаний видов нет — так же.
// Сохранённое раньше и уже вне каталога остаётся в правиле: показывается с пометкой, включить его нельзя
const RULE_REF={starts:null,actions:null,conds:null,ctls:null,targets:null,features:[]};
// Логика и интервал правила (reference.ruleFeatures): whenAny, condAny, every. Чего система не объявила, форма не предлагает
function ruleFeat(n){return(RULE_REF.features||[]).includes(n)}
const RULE_OFF="нет в этой системе";
function trigDeclared(k){return!KINDS.size||!!k.kinds?.length}
function actDeclared(k){return k.unit?!KINDS.size||!!k.kinds?.length:!RULE_REF.actions||RULE_REF.actions.some(x=>x.source===k.sub&&x.action===k.action)}
function ctlDeclared(k){return!RULE_REF.ctls||RULE_REF.ctls.some(x=>x.control===CTL_OUT[k.ctl])}
function condDeclared(k){return!RULE_REF.conds||RULE_REF.conds.some(x=>x.kind===k.kind)}
function startDeclared(id){return!RULE_REF.starts||RULE_REF.starts.includes(id==="sched"?"schedule":id)}
function srcDeclared(){return!RULE_REF.targets||RULE_REF.targets.fromEvent}
function ruleAreaOff(kind){return!!RULE_REF.targets&&!(RULE_REF.targets.areas||RULE_REF.targets.kinds||[]).includes(kind)}
// Поле действия в справочнике: запись, null — поля нет, undefined — справочник о действии молчит. У команды объекта —
// свойство её ActionDescriptor.params (options — варианты консоли из enum свойства, не поле контракта); команду не объявил
// ни один вид — описания молчат
function ruleRefField(k,id){
  if(k.unit){
    if(!k.kinds?.length)return undefined;
    const name=k.gen?id:ACT_OUT[id]||id,p=k.params?.properties?.[name];
    return p?{id:name,options:p.enum||p.items?.enum||[]}:null;
  }
  const a=RULE_REF.actions&&RULE_REF.actions.find(x=>x.source===k.sub&&x.action===k.action);
  if(!a)return undefined;
  // Варианты поля — enum его schema (контракт 0.31.0); без schema вариантов нет, значение любое (options снято в 0.32.0)
  const f=a.fields.find(f=>f.id===id)||a.fields.find(f=>f.id===ACT_OUT[id]);
  return f?Object.assign({},f,{options:refFieldOpts(f)}):null;
}
// Необязательного поля нет в справочнике — его нет и в форме, если в правиле оно не заполнено раньше
// «Куда» у репликации — по умолчанию архив из настройки встроенного хранилища
function edgeRuleArchOpts(a){return[["",i18n("хранилище записи камеры")],...ruleArchOpts(a).slice(1)]}
function ruleArchOpts(a){
  const cur=a.archive,list=arch.filter(x=>archRowOk(x)||x.id===cur).map(x=>[x.id,locName(x)]);
  return[["",i18n("Архив как на камере")],...list,...(cur&&!archById(cur)?[[cur,`${i18n("Архив")} ${cur}`]]:[])];
}
function ruleFieldShown(k,f,a){return!(f.req===false||/необязательно/.test(f.label))||ruleRefField(k,f.id)!==null||(a[f.id]??"")!==""}
// Варианты выбора: объявленное и то, что уже стоит в правиле; значение — номер в списке или val(k)
function kindOpts(list,ok,cur,val){
  return list.map((k,j)=>[k,j]).filter(([k])=>ok(k)||k===cur).map(([k,j])=>[val?val(k):j,ok(k)?k.label:`${i18n(k.label)} (${i18n(RULE_OFF)})`]);
}
// Домены целей правила: цели из нескольких доменов исполняют только объявленные шаги
function ruleDomains(r){
  const out=new Set(),one=ref=>{if(!ref||ref==="$src")return;refParts(ref).inc.forEach(t=>{const a=t.indexOf(":"),k=a>0?t.slice(0,a):"",id=a>0?t.slice(a+1):t;
    if(k==="gone")return;const d=k==="domain"?id:k==="folder"?folderDomain(id):k==="server"?domainOf(id)?.id:k==="archive"?(arch.find(a=>a.id===id)&&ruleDevDom(arch.find(a=>a.id===id))):deviceDomain(id);if(d)out.add(d)})};
  (r.when||[]).forEach(t=>one(t.ref));(r.cond||[]).forEach(c=>one(c.ref));
  ruleItems(r).forEach(({it})=>{one(it.ref);if(it.ev)one(it.ev.ref)});
  return out;
}
// Что в правиле вне каталога: текст первого такого места
function ruleOutOfCat(r){
  const off=l=>`«${i18n(l)}»: ${i18n(RULE_OFF)}`;
  const tgt=ref=>{
    if(ref==="$src")return srcDeclared()?"":off("Устройство из события");
    const t=ref?refParts(ref).inc.find(x=>refIsArea(x)&&ruleAreaOff(x.split(":")[0])):"";
    return t?off(ruleAreaName(t)):"";
  };
  if(!startDeclared(r.start))return off(RULE_START_NAME[r.start]);
  if(r.whenAny&&r.when.length>1&&!ruleFeat("whenAny"))return off("Любое из событий");
  if(r.condAny&&(r.cond||[]).length>1&&!ruleFeat("condAny"))return off("Любое из условий");
  if(r.start==="sched"&&r.sched&&(r.sched.every||r.sched.rnd)&&!ruleFeat("every"))return off("Повторять с интервалом");
  // Диапазон {min, max} в уточнении события (контракт 0.58.0, признак matchRange): в событии правила и шага «Ждать событие»
  const rng=v=>!!v&&typeof v==="object"&&!Array.isArray(v)&&("min" in v||"max" in v);
  const evs=[...(r.when||[]),...ruleItems(r).map(x=>x.it.ev).filter(Boolean)];
  if(!ruleFeat("matchRange")&&evs.some(t=>Object.values(t.match||{}).some(rng)))return off("Диапазон в условии события");
  // «Вне диапазона» {min, max, outside: true} (контракт 0.71.0, признак matchOutside)
  if(!ruleFeat("matchOutside")&&evs.some(t=>Object.values(t.match||{}).some(v=>!!v&&typeof v==="object"&&!Array.isArray(v)&&"outside" in v)))return off("Вне диапазона в условии события");
  // «Содержит» {contains: ["<слово>", …]} (контракт 0.73.0, список — с 0.75.0; признак matchText)
  if(!ruleFeat("matchText")&&evs.some(t=>Object.values(t.match||{}).some(v=>!!v&&typeof v==="object"&&!Array.isArray(v)&&"contains" in v)))return off("Текст содержит в условии события");
  for(const t of r.when||[]){const k=triggerKind(t);if(!trigDeclared(k))return off(k.label);const p=tgt(t.ref);if(p)return p}
  for(const c of r.cond||[]){const k=condKind(c);if(!condDeclared(k))return off(k.label);const p=c.ref?tgt(c.ref):"";if(p)return p}
  for(const{it:a}of ruleItems(r)){
    if(a.ctl){const k=ctlKind(a);if(!ctlDeclared(k))return off(k.label);
      // Проверка и её параметры — по каталогу reference.ruleChecks (контракт 0.64.0)
      if(a.ctl==="check"&&REF_LAST&&REF_LAST.ruleChecks){if(!ckDesc(a.what))return off(`${k.label} · ${CHECK_WHAT[a.what]||a.what}`);
        const ids=ckFields(a.what).map(f=>f.id),x=Object.entries(a.params||{}).find(([q,v])=>!ids.includes(q)&&v!==""&&v!=null);if(x)return off(`${k.label} · ${x[0]}`)}if(a.ev){const e=triggerKind(a.ev);if(!trigDeclared(e))return off(e.label)}continue}
    const k=actionKind(a);
    if(!actDeclared(k))return off(k.short||k.label);
    for(const f of k.fields){
      const rf=ruleRefField(k,f.id),v=a[f.id]??"";
      if(v===""||rf===undefined)continue;
      if(rf===null&&(f.req===false||/необязательно/.test(f.label)))return off(`${i18n(k.short||k.label)} · ${i18n(f.label)}`);
      if(rf&&rf.options?.length&&!rf.options.includes(f.id==="dur"?v:f.id==="mon"?REF_MONITOR.get(v)||v:f.id==="layout"?REF_LAYOUT.get(v)||v:v))return off(`${i18n(k.short||k.label)} · ${i18n(f.label)}`);
    }
    const p=a.ref?tgt(a.ref):"";if(p)return p;
  }
  return"";
}
const ACTION_KINDS=[
  {grp:"Камера",sub:"vms",action:"arm",unit:true,label:"Поставить на охрану",short:"На охрану",devTypes:["camera"],fields:[{id:"ref",label:"Камера"}]},
  {grp:"Камера",sub:"vms",action:"disarm",unit:true,label:"Снять с охраны",devTypes:["camera"],fields:[{id:"ref",label:"Камера"}]},
  {grp:"Камера",sub:"vms",action:"preset",unit:true,label:"Встать в пресет",devTypes:["camera"],
   fields:[{id:"ref",label:"Камера"},{id:"n",label:"Пресет №",dyn:rulePresetOpts},{id:"speed",label:"Скорость",req:false},{id:"holdSec",label:"Удерживать, с",req:false}]},
  {grp:"Камера",sub:"rec",action:"record",unit:true,label:"Записывать",devTypes:["camera"],def:{dur:"min"},
   fields:[{id:"ref",label:"Камера"},{id:"dur",label:"Сколько",req:false,opts:[["min","на заданное число минут"],["event","пока идёт событие"],["endEvent","до события"],["minOrEvent","минуты или событие — что раньше"]]},
           {id:"endEvents",label:"События конца",req:false,endEv:true,on:a=>a.dur==="endEvent"||a.dur==="minOrEvent"},
           {id:"minutes",label:"Минут",on:a=>a.dur!=="event"&&a.dur!=="endEvent"},{id:"after",label:"Ещё после конца, с",req:false,on:a=>!!a.dur&&a.dur!=="min"},
           {id:"preSec",label:"Секунд до начала",req:false},{id:"fps",label:"Кадров в секунду",req:false},
           {id:"archive",label:"Архив (необязательно)",dyn:ruleArchOpts}]},
  // short — как действие подписано в строках и журнале: «Выключить камеру · Запасной вход · 60 мин».
  {grp:"Камера",sub:"vms",action:"disable",unit:true,label:"Выключить камеру на время",short:"Выключить камеру",devTypes:["camera"],
   fields:[{id:"ref",label:"Камера"},{id:"minutes",label:"Минут"}]},
  {grp:"Детектор",sub:"det",action:"detect",unit:true,label:"Детектор на время",short:"Детектор",devTypes:["camera"],
   fields:[{id:"ref",label:"Камера"},{id:"detectorKind",label:"Вид детектора",dyn:ruleDetKindOpts},{id:"minutes",label:"Минут"},{id:"params",label:"Настройки детектора",req:false}]},
  {grp:"Детектор",sub:"det",action:"scan",unit:true,label:"Проверить архив",short:"Проверка архива",devTypes:["camera"],def:{beforeSec:60,after:60},
   fields:[{id:"ref",label:"Камера"},{id:"detectorKind",label:"Вид детектора",dyn:ruleDetKindOpts},{id:"beforeSec",label:"Секунд до события",req:false},{id:"after",label:"Секунд после события",req:false},
           {id:"archive",label:"Хранилище",req:false,dyn:ruleScanArchOpts},{id:"params",label:"Настройки детектора",req:false}]},
  // Забрать записи со встроенного хранилища камеры или регистратора в архив сервера (контракт 0.6.0, команда replicate)
  {grp:"Камера",sub:"rec",action:"replicate",unit:true,label:"Начать репликацию",short:"Репликация",devTypes:["camera"],def:{period:"offline"},
   fields:[{id:"ref",label:"Камера"},{id:"period",label:"Что забрать",opts:[["offline","пропуски, пока не было связи"],["whole","всё, чего нет в архиве"],["last","последние минуты"],["event","от начала события до его конца"]]},
           {id:"minutes",label:"Минут",on:a=>a.period==="last"},{id:"beforeSec",label:"Секунд до события",req:false,on:a=>a.period==="event"},{id:"after",label:"Секунд после конца события",req:false,on:a=>a.period==="event"},{id:"archive",label:"Куда (необязательно)",req:false,dyn:edgeRuleArchOpts}]},
  {grp:"Тревога",sub:"alarm",action:"alarm",unit:true,label:"Поднять тревогу",short:"Тревога",devTypes:["camera"],def:{prio:"normal"},
   fields:[{id:"ref",label:"Камера"},{id:"prio",label:"Приоритет",req:false,opts:[["normal","обычная"],["high","высокая"]]},
           {id:"mode",label:"Когда создавать тревогу",req:false,opts:[["always","всегда"],["armed","если камера на охране"],["noactive","если нет активной тревоги"]]},
           {id:"comment",label:"Комментарий оператора",req:false,opts:[["none","необязателен"],["required","обязателен"]]},{id:"text",label:"Текст тревоги (необязательно)",tpl:true}]},
  {grp:"Тревога",sub:"alarm",action:"alarmclose",unit:true,label:"Закрыть тревогу",devTypes:["camera"],
   fields:[{id:"ref",label:"Камера"},{id:"resolution",label:"Как закрыть",req:false,opts:[["none","без оценки"],["false","ложная"],["suspicious","подозрительная"],["confirmed","подтверждена"]]}]},
  {grp:"Оператор",sub:"client",action:"layout",label:"Открыть раскладку",short:"Раскладка",devTypes:[],
   lab:a=>`${i18n("Раскладка")} «${a.layout||"—"}»`,fields:[{id:"layout",label:"Раскладка",sel:"layout"},{id:"to",label:"Роль",sel:"role"}]},
  {grp:"Оператор",sub:"client",action:"wall",unit:true,label:"Показать на видеостене",short:"На видеостену",devTypes:["camera"],def:{mon:"Монитор 1"},
   fields:[{id:"ref",label:"Камера"},{id:"mon",label:"Монитор",req:false,opts:RULE_MONS}]},
  {grp:"Уведомления",sub:"ntf",action:"email",label:"Отправить письмо",short:"Письмо",devTypes:[],
   get via(){return servers.flatMap(x=>x.devices||[]).find(d=>handOf(d,"email"))?.id||""},   // оповещатель — первый из загруженных
   fields:[{id:"to",label:"Кому"},{id:"subj",label:"Тема",tpl:true},{id:"body",label:"Текст письма (необязательно)",tpl:true},
           {id:"attach",label:"Вложение",req:false,opts:[["none","без вложения"],["snapshot","кадр"],["video","видео"]]}]},
  {grp:"Уведомления",sub:"ntf",action:"push",label:"Push-уведомление",short:"Push",devTypes:[],
   fields:[{id:"to",label:"Кому",sel:"recip"},{id:"subj",label:"Заголовок",tpl:true},{id:"body",label:"Текст (необязательно)",tpl:true},
           {id:"attach",label:"Вложение",req:false,opts:[["none","без вложения"],["snapshot","кадр"],["video","видео"]]}]},
  {grp:"Уведомления",sub:"client",action:"sound",label:"Воспроизвести звук у оператора",short:"Звук",devTypes:[],
   fields:[{id:"file",label:"Звуковой файл"},{id:"to",label:"Роль",sel:"role"}]},
  {grp:"Уведомления",sub:"client",action:"voice",label:"Голосовое сообщение от оператора",short:"Голос",devTypes:[],
   fields:[{id:"to",label:"Роль",sel:"role"}]},
  {grp:"Оператор",sub:"client",action:"view",label:"Команда экрану оператора",short:"Экран",devTypes:[],def:{view:"select"},
   fields:[{id:"view",label:"Что сделать",opts:[["select","выбрать камеру"],["map","показать карту"],["archive","открыть архив"],["mark","пометить камеру"],["slideshow","начать слайд-шоу"],["restore","вернуть раскладку"]]},{id:"to",label:"Роль",sel:"role"}]},
  {grp:"Другое",sub:"client",action:"program",label:"Запустить программу у оператора",short:"Программа",devTypes:[],
   fields:[{id:"path",label:"Путь к программе"},{id:"to",label:"Роль",sel:"role"}]},
  {grp:"Уведомления",sub:"ntf",action:"tg",label:"Сообщение в Telegram",short:"Telegram",devTypes:[],
   fields:[{id:"chat",label:"Чат"},{id:"text",label:"Текст сообщения",tpl:true}]},
  {grp:"Другое",sub:"vms",action:"unit",unit:true,label:"Команда единицы СКУД",short:"Команда",devTypes:["acfa_lock","acfa_sensor","acfa_fence","relay"],fields:[{id:"ref",label:"Единица"},{id:"operation",label:"Команда",dyn:ruleUnitOps}]},
  {grp:"Другое",sub:"vms",action:"output",unit:true,label:"Управлять реле",short:"Реле",devTypes:["relay"],def:{state:"pulse",pulse_ms:1000},
   fields:[{id:"ref",label:"Устройство"},{id:"state",label:"Что сделать",req:false,opts:[["pulse","импульс"],["on","включить"],["off","выключить"]]},
           {id:"pulse_ms",label:"Импульс, мс",on:a=>a.state==="pulse"||!a.state}]},
  {grp:"Другое",sub:"net",action:"http",label:"Веб-запрос",devTypes:[],def:{method:"GET"},
   fields:[{id:"method",label:"Метод",req:false,opts:["GET","POST","PUT","DELETE"]},{id:"url",label:"Адрес (URL)",tpl:true},
     {id:"auth",label:"Авторизация",req:false,opts:[["none","без авторизации"],["basic","Basic"],["digest","Digest"],["bearer","Bearer"]]},
     {id:"headers",label:"Заголовки (необязательно)"},{id:"body",label:"Тело запроса (необязательно)",tpl:true}]},
  {grp:"Другое",sub:"rule",action:"runrule",label:"Запустить правило",devTypes:[],
   lab:a=>`${i18n("Запустить правило")} «${(rules.find(x=>x.id===a.rule)||{}).name||"—"}»`,fields:[{id:"rule",label:"Правило",sel:"rule"}]}];
const ACT_DEFAULT=ACTION_KINDS.find(k=>k.action==="output");
// Виды детектора действия: что объявила система, иначе весь справочник
function ruleDetKindOpts(a){const rf=ruleRefField(actionKind(a),"detectorKind");return(rf&&rf.options?.length?rf.options:refDetKinds).map(k=>[k,detKindRu(k)])}
// Хранилища записи камеры действия: проверить можно только их
function ruleScanArchOpts(a){
  const n=refNode(a.ref),own=n?camArchs(n).map(x=>x.arch):[];
  return[["","основная запись"],...own.map(id=>[id,locName(archById(id)||{name:id})])];
}
const ACT_ADD=ACTION_KINDS.find(k=>k.action==="record");   // базовый сценарий: новое действие — запись
// Новое действие этого вида; устройство прежнего пункта остаётся, если подходит.
// Запись по умолчанию — камера из события, пока идёт событие; без такого события — 10 минут.
function ruleNewAct(k,old,r){
  const a={sub:k.sub,action:k.action,...ruleClone(k.def||{})};
  if(k.devTypes.length)a.ref=old&&old.action&&old.ref&&refFits(old.ref,k.devTypes,"then")?old.ref:"";
  // Устройство из события — у любого действия, а не только у записи: действие теперь выбирают сразу из списка
  // «Добавить действие…», без записи перед ним (раньше устройство переходило от записи при смене вида)
  if(k.devTypes.length&&!a.ref&&r&&ruleSrcOk(r,k.devTypes)&&srcDeclared())a.ref="$src";
  if(k.action==="record"&&r){
    const rf=ruleRefField(k,"dur");
    if(ruleHasEnds(r)&&(!rf||!rf.options?.length||rf.options.includes("event"))){a.dur="event";a.after=0}else{a.minutes=10;if(rf===null)delete a.dur;else if(a.dur==="event")a.dur="min"}
  }
  return a;
}
// Шаги внутри «То» — управляющие пункты {ctl}. Общий механизм: br — ветки [[ключ,подпись]], make — новый пункт,
// text — подпись, check — ошибка правила, run(c,o) — что происходит при запуске ({label,ref,note,pick — выбранная
// ветка}), fieldsHtml — поля в карточке. Рендер, обход, трасса и дифф о видах шагов ничего не знают: новый вид — запись здесь.
const RULE_CHAIN_MAX=5;   // глубина цепочки «Запустить правило»: правило, запущенное шестым по счёту, не стартует
const RULE_DEPTH=2;   // вложенность веток — не глубже двух уровней
function ctlSecHtml(c,ps){
  return`<div class="rl-f rl-sec"><input type="number" min="1" max="3600" value="${escHtml(c.sec??"")}" aria-label="${i18n("Секунд")}" ${onEv("change",["setCtlField",`${ps}`,"sec",onEv.value])}> ${i18n("с")}</div>`;
}
const CHECK_WHAT={record:"Есть запись в архиве",safe:"Есть защищённая запись в архиве",armed:"Камера на охране",online:"Устройство на связи"};
// Проверки шага check — каталог системы reference.ruleChecks (what, depth, с 0.64.0 fields — параметры шага). Нет каталога —
// четыре проверки CHECK_WHAT; подпись — CHECK_WHAT, незнакомый код — как есть
function ckCat(){return(REF_LAST&&REF_LAST.ruleChecks)||Object.keys(CHECK_WHAT).map(w=>({what:w,depth:w==="record"||w==="safe"}))}
function ckDesc(w){return ckCat().find(x=>x.what===w)||null}
function ckDepth(w){const d=ckDesc(w);return d?!!d.depth:w==="record"||w==="safe"}
function ckFields(w){return(ckDesc(w)||{}).fields||[]}
function ckFieldLabel(f){return f.schema&&f.schema["x-label"]?textOf(f.schema["x-label"]):f.id}
// Поле со ссылкой x-ref на архив: пустое значение — «Любой архив камеры» (Axxon One: «Record to» пустое — все архивы камеры)
function ckIsArch(f){return((f.schema||{})["x-ref"]?.implements||[]).includes("vms.archive/1")}
function ckEmpty(f){return f.optional?(ckIsArch(f)?"Любой архив камеры":"Не задано"):"Выбрать…"}
function ckParamText(c){
  return ckFields(c.what).map(f=>{const v=(c.params||{})[f.id];if(v==null||v==="")return"";
    const n=f.schema&&f.schema["x-ref"]?find(v)?.n:null;return` · ${i18n(ckFieldLabel(f))} «${n?locName(n):v}»`}).join("");
}
// Архивы для проверки: в кэше arch (walkAll их не обходит), куда камера может писать (archRowOk), в доменах целей правила;
// выбранный раньше — всегда, даже если его больше нет
function ckArchOpts(v){
  const ds=ruleDomains(curRule()),out=arch.filter(a=>a.id===v||archRowOk(a)&&(!ds.size||ds.has(nodeDomainId(a)))).map(a=>[a.id,locName(a)]);
  return v&&!archById(v)?[...out,[v,sfRefName(v)]]:out;
}
// Параметр, которого каталог не объявил (правило из другой системы): строка с «Убрать», включить такое правило нельзя
function ckExtraHtml(c,ps){
  const ids=ckFields(c.what).map(f=>f.id);
  return Object.entries(c.params||{}).filter(([k,v])=>!ids.includes(k)&&v!==""&&v!=null).map(([k,v])=>`<div class="rl-f rl-dflt">${escHtml(k)} «${escHtml(String(v))}» (${i18n(RULE_OFF)})
    <button type="button" class="btn s btn-icon" data-tip="${i18n("Убрать")}" aria-label="${i18n("Убрать")} ${escHtml(k)}" ${onEv("click",["setCtlParam",`${ps}`,k,""])}>${lu("x")}</button></div>`).join("");
}
function ckParamHtml(c,ps,f){
  const v=(c.params||{})[f.id]??"",sc=f.schema||{},lb=ckFieldLabel(f);
  let ctl;
  if(sc["x-ref"])ctl=selHtml([["",ckEmpty(f)],...(ckIsArch(f)?ckArchOpts(v):sfRefOpts({"x-ref":sc["x-ref"]},v||null)).sort((a,b)=>a[1].localeCompare(b[1],"ru"))],v,["setCtlParam",`${ps}`,f.id,onEv.value],lb);
  else if(Array.isArray(sc.enum))ctl=selHtml([...(f.optional||v===""?[["",ckEmpty(f)]]:[]),...sc.enum.map((x,i)=>[x,sc["x-enum-labels"]?.[i]?textOf(sc["x-enum-labels"][i]):String(x)])],v,["setCtlParam",`${ps}`,f.id,onEv.value],lb);
  else ctl=`<input type="${sc.type==="integer"||sc.type==="number"?"number":"text"}" value="${escHtml(v)}" aria-label="${escHtml(i18n(lb))}" ${onEv("change",["setCtlParam",`${ps}`,f.id,onEv.value])}>`;
  return`<div class="rl-f rl-dflt">${escHtml(i18n(lb))} ${ctl}</div>`;
}
const CTL_KINDS=[
  {ctl:"wait",label:"Ждать",grp:"Ход выполнения",br:[],
   make:()=>({ctl:"wait",sec:10}),
   text:c=>`${i18n("Ждать")} ${c.sec||0} ${i18n("с")}`,
   check:c=>c.sec>=1&&c.sec<=3600?"":`«${i18n("Ждать")}»: от 1 до 3600 секунд`,
   fieldsHtml:(c,ps)=>ctlSecHtml(c,ps)},
  {ctl:"waitev",label:"Ждать событие",grp:"Ход выполнения",br:[["yes","если пришло"],["no","если не пришло"]],
   make:()=>{const k=ruleTrigAdd();return{ctl:"waitev",ev:{sub:k.sub,kind:k.kind,ref:"",match:{}},sec:30,yes:[],no:[]}},
   text:c=>`${i18n("Ждать событие")} «${triggerLabel(c.ev)}» ${i18n("до")} ${c.sec||0} ${i18n("с")}`,
   check:c=>{
     const t=`«${i18n("Ждать событие")}»`;
     if(!c.ev.ref)return`${t}: не выбрано устройство`;
     if(refIsGroup(c.ev.ref)&&!refBroken(c.ev.ref)&&!refNodes(c.ev.ref,triggerKind(c.ev).devTypes).length)return`${t}: в выбранной области нет подходящих устройств`;
     return evMatchProblem(triggerKind(c.ev),c.ev.match)||(c.sec>=1&&c.sec<=3600?"":`${t}: от 1 до 3600 секунд`);
   },
   fieldsHtml:(c,ps)=>{
     const k=triggerKind(c.ev);
     return`<div class="rl-f">${trigSelHtml(k,`setWevKind('${ps}',this.value)`,"Вид ожидаемого события")}</div>
       ${refFieldHtml("wev",ps,c.ev.ref)}${matchSelsHtml(k,c.ev.match,(id,b)=>`setWevField('${ps}','${id}',this.value${b?`,'${b}'`:""})`,c.ev.ref)}${matchExtraHtml(k,c.ev.match,["setWevExtra",`${ps}`,onEv.value])}${ctlSecHtml(c,ps)}`;
   }},
  // «Спросить оператора»: вопрос роли, ответ в клиенте. Нет ответа за sec — действует def («как подтвердил / как отклонил»).
  {ctl:"ask",label:"Спросить оператора",grp:"Ход выполнения",br:[["yes","если подтвердил"],["no","если отклонил"]],
   make:()=>({ctl:"ask",text:"Подтвердить: {камера}?",to:ruleRoleDef("Охрана"),sec:60,def:"no",yes:[],no:[]}),
   text:(c,v)=>`${i18n("Спросить оператора")} «${v?ruleTplFill(c.text||"",v):c.text||""}» · ${ruleRoleName(c.to)} · ${i18n("ответ до")} ${c.sec||0} ${i18n("с")}`,
   check:(c,r,chk)=>{
     const t=`«${i18n("Спросить оператора")}»`;
     if(!String(c.text||"").trim())return`${t}: поле «Вопрос оператору» пустое`;
     const u=ruleTplUnknown(c.text,chk)[0];if(u)return`${i18n("неизвестная переменная")} {${u}} ${i18n("в")} ${t}`;
     if(!accRoles().some(x=>x.id===c.to))return`${t}: не выбрана роль, которая получит вопрос`;
     return c.sec>=1&&c.sec<=3600?"":`${t}: от 1 до 3600 секунд`;
   },
   outs:()=>[["yes","подтвердил"],["no","отклонил"],["none","нет ответа"]],
   fieldsHtml:(c,ps)=>`${tplFieldHtml(curRule(),c,ps,{id:"text",label:"Вопрос оператору"})}
     <div class="rl-f">${selHtml([["","Выберите роль…"],...accRoles().map(x=>[x.id,x.n])],c.to||"",`setCtlField('${ps}','to',this.value)`,"Кому задать вопрос")}</div>
     ${ctlSecHtml(c,ps)}<div class="rl-f rl-dflt">${i18n("если нет ответа — считать")} ${selHtml([["yes","подтвердил"],["no","отклонил"]],c.def==="yes"?"yes":"no",`setCtlField('${ps}','def',this.value)`,"Если нет ответа — считать")}</div>`},
  // «Эскалация»: уведомить роль, ждать квитирования, потом следующий уровень. Останавливают квитирование тревоги
  // или конец события (reset, только для событий с окончанием). Последнему уровню ждать нечего: wait у него не используется.
  {ctl:"escalate",label:"Эскалация",grp:"Ход выполнения",br:[],
   make:()=>({ctl:"escalate",levels:[{to:ruleRoleDef("Охрана"),via:"client",wait:5},{to:ruleRoleDef("Старший охраны"),via:"tg",wait:10}],stop:"ack"}),
   text:c=>`${i18n("Эскалация")}: ${(c.levels||[]).map(l=>ruleRoleName(l.to)).join(" → ")||"—"}`,
   check:(c,r)=>{
     const t=`«${i18n("Эскалация")}»`,l=c.levels||[];
     if(!l.length)return`${t}: нужен минимум один уровень`;
     if(l.length>RULE_ESC_MAX)return`${t}: уровней не больше ${RULE_ESC_MAX}`;
     if(l.some(x=>!accRoles().some(y=>y.id===x.to)))return`${t}: на каждом уровне нужна роль`;
     if(l.slice(0,-1).some(x=>!(x.wait>=1&&x.wait<=120)))return`${t}: время ожидания квитирования должно быть от 1 до 120 минут`;
     if(c.stop==="reset"&&!ruleHasEnds(r))return`${t}: «событие закончилось» можно выбрать, только если у события есть окончание (движение, вход)`;
     return"";
   },
   outs:c=>[...(c.levels||[]).map((l,j)=>["ack:"+(j+1),`${i18n("квитировали на уровне")} ${j+1}`]),["none","никто не квитировал"],...(c.stop==="reset"?[["reset","событие закончилось"]]:[])],
   fieldsHtml:(c,ps)=>`<div class="rl-lv">${(c.levels||[]).map((l,j,a)=>`<div class="rl-lvr"><span class="rl-n">${j+1}</span>
       <div class="rl-f">${selHtml([["","Выберите роль…"],...accRoles().map(x=>[x.id,x.n])],l.to||"",`escSet('${ps}',${j},'to',this.value)`,`${i18n("Роль уровня")} ${j+1}`)}</div>
       <div class="rl-f">${selHtml(Object.entries(RULE_ESC_VIA),l.via||"client",`escSet('${ps}',${j},'via',this.value)`,`${i18n("Способ уведомления уровня")} ${j+1}`)}</div>
       ${j<a.length-1?`<div class="rl-f rl-dflt">${i18n("ждать")} <input type="number" min="1" max="120" value="${escHtml(l.wait??"")}" aria-label="${i18n("Минут до следующего уровня")}" ${onEv("change",["escSet",`${ps}`,j,"wait",onEv.value])}> ${i18n("мин")}</div>`:""}
       <button type="button" class="btn s btn-icon" data-tip="${i18n("Убрать уровень")}" aria-label="${i18n("Убрать уровень")}" ${onEv("click",["escDel",`${ps}`,j])}>${lu("x")}</button></div>`).join("")}
     <div class="rl-lvr"><button type="button" class="btn s" ${onEv("click",["escAdd",`${ps}`])}>${i18n("Добавить уровень")}</button>
       <div class="rl-f rl-dflt">${selHtml([["ack","пока тревогу не квитируют"],["reset","пока не закончится событие"]],c.stop==="reset"?"reset":"ack",`setCtlField('${ps}','stop',this.value)`,"Остановить, когда")}</div></div></div>`},
  // «Проверить и разветвить»: сервер проверяет состояние в момент шага и идёт по ветке «если да» или «если нет».
  // Запись и защита записи — у камер, охрана — у камер, связь — у любого устройства правил.
  {ctl:"check",label:"Проверить и разветвить",grp:"Ход выполнения",br:[["yes","если да"],["no","если нет"]],
   make:()=>({ctl:"check",what:"record",ref:"$src",depth:120,yes:[],no:[]}),
   text:c=>`${i18n("Проверить")}: ${i18n(CHECK_WHAT[c.what]||c.what||"")}${ckDepth(c.what)?` ${i18n("за")} ${c.depth||0} ${i18n("с")}`:""}${ckParamText(c)}`,
   check:(c,r)=>{
     const t=`«${i18n("Проверить и разветвить")}»`;
     if(!c.ref)return`${t}: ${i18n("не выбрано устройство")}`;
     if(c.ref==="$src"&&!ruleSrcOk(r,ruleSlotKind("then",c).devTypes))return`${t}: «${i18n("Устройство из события")}» ${i18n("можно выбрать, только если в «Если» есть событие от устройства этого типа")}`;
     if(refIsGroup(c.ref)&&!refBroken(c.ref)&&!refNodes(c.ref,ruleSlotKind("then",c).devTypes).length)return`${t}: ${i18n("в выбранной области нет подходящих устройств")}`;
     if(ckDepth(c.what)&&!(+c.depth>=1&&+c.depth<=86400))return`${t}. ${i18n("Глубина проверки может быть от 1 до 86400 секунд.")}`;
     // Параметры проверки (контракт 0.64.0): обязательное пустое; ссылка на объект, которого больше нет
     for(const f of ckFields(c.what)){const v=(c.params||{})[f.id];
       if(v==null||v===""){if(!f.optional)return`${t}: ${i18n("не задано поле")} «${i18n(ckFieldLabel(f))}»`;continue}
       if(f.schema&&f.schema["x-ref"]&&!find(v))return`${t}: ${i18n(ckIsArch(f)?"выбранного архива больше нет. Выбрать другой архив":"выбранного объекта больше нет")}`}
     return"";
   },
   fieldsHtml:(c,ps)=>`<div class="rl-f">${selHtml([...ckCat().map(x=>[x.what,CHECK_WHAT[x.what]||x.what]),...(ckDesc(c.what)?[]:[[c.what,`${i18n(CHECK_WHAT[c.what]||c.what)} (${i18n(RULE_OFF)})`]])],c.what,["setCtlField",`${ps}`,"what",onEv.value],"Что проверить")}</div>${refFieldHtml("then",ps,c.ref)}
     ${ckFields(c.what).map(f=>ckParamHtml(c,ps,f)).join("")}${ckExtraHtml(c,ps)}
     ${ckDepth(c.what)?`<div class="rl-f rl-dflt">${i18n("за последние")} <input type="number" min="1" max="86400" value="${escHtml(c.depth??"")}" aria-label="${i18n("Секунд")}" ${onEv("change",["setCtlField",`${ps}`,"depth",onEv.value])}> ${i18n("с")}</div>`:""}`},
  {ctl:"after",label:"Дождаться конца предыдущего шага",grp:"Ход выполнения",br:[],
   make:()=>({ctl:"after",sec:60}),
   text:c=>`${i18n("Дождаться конца предыдущего шага")}, ${i18n("не дольше")} ${c.sec||0} ${i18n("с")}`,
   check:c=>c.sec>=1&&c.sec<=3600?"":`«${i18n("Дождаться конца предыдущего шага")}»: ${i18n("от 1 до 3600 секунд")}`,
   fieldsHtml:(c,ps)=>`<div class="rl-f rl-dflt">${i18n("не дольше")}</div>${ctlSecHtml(c,ps)}`},
  {ctl:"abort",label:"Прервать выполнение",grp:"Ход выполнения",br:[],
   make:()=>({ctl:"abort"}),text:()=>i18n("Прервать выполнение"),check:()=>"",fieldsHtml:()=>""}];
const RULE_ESC_MAX=5;
const RULE_NUM_RANGE={preSec:[0,3600],fps:[1,120],speed:[1,100],holdSec:[0,86400]};
const RULE_ESC_VIA={client:"в клиенте",tg:"в Telegram",email:"письмом"};
function ruleRoleName(id){const r=id&&accRoles().find(x=>x.id===id);return r?r.n:(id||"—")}
// Кто в демо ответил от имени роли: у встроенных ролей — их пользователи, у остальных — первый пользователь роли.
// Время запуска плюс секунды: «03:21:40» + 46 → «03:22:26».
// Исходы шага для выбора в пробном запуске: у шага с ветками — сами ветки, у «Спросить оператора» и «Эскалации» — свои.
function ctlOuts(it){if(!it||!it.ctl)return[];const k=ctlKind(it);return k.outs?k.outs(it):k.br}
// Уровни эскалации.
function escSet(ps,j,f,v){ruleEdit(r=>{const c=ruleThenAt(r,ps),l=c&&c.levels&&c.levels[j];if(l)l[f]=f==="wait"?(parseInt(v,10)||0):v})}
// Роль новых шагов «Спросить оператора» и «Эскалация» — как в макете: охрана и старший охраны (id ролей — с сервера)
function ruleRoleDef(name){try{return accRoles().find(r=>r.n===name)?.id||""}catch(e){return""}}
function escAdd(ps){ruleEdit(r=>{const c=ruleThenAt(r,ps);if(c)(c.levels=c.levels||[]).push({to:"",via:"client",wait:5})})}
function escDel(ps,j){ruleEdit(r=>{const c=ruleThenAt(r,ps);if(c&&c.levels)c.levels.splice(j,1)})}
function ctlKind(c){return CTL_KINDS.find(k=>k.ctl===c.ctl)||CTL_KINDS[0]}
function ctlBranches(it){const k=it&&it.ctl&&CTL_KINDS.find(x=>x.ctl===it.ctl);return k?k.br:[]}
// Условия «При условии»: все через «и», проверяются в момент запуска.
const COND_KINDS=[
  {kind:"time",label:"Время",devTypes:[]},
  {kind:"armed",label:"Камера на охране / снята с охраны",devTypes:["camera"]},
  {kind:"recording",label:"Камера пишет в архив",devTypes:["camera"]},
  {kind:"online",label:"Устройство на связи",devTypes:["camera","sensor","acfa_sensor","relay"]}];
function condKind(c){return COND_KINDS.find(k=>k.kind===c.kind)||COND_KINDS[0]}
function condNew(kind,old){
  const k=COND_KINDS.find(x=>x.kind===kind)||COND_KINDS[0];
  if(kind==="time")return{kind,sched:(SCHEDS.find(s=>!s.builtin)||{}).id||""};
  const ref=old&&old.ref&&refFits(old.ref,k.devTypes,"cond")?old.ref:"";
  return kind==="armed"?{kind,ref,val:true}:{kind,ref};
}
// «камера «Главный вход»», «все камеры папки «Склад»», «3 камеры: …».
function condDevText(c){
  const k=condKind(c);
  if(!c.ref)return i18n(ruleNounOf(k.devTypes)[0]);
  if(refBroken(c.ref))return refLabel(c.ref,k.devTypes,"cond");
  if(refIsGroup(c.ref)){
    const{inc,ex}=refParts(c.ref),areas=inc.filter(refIsArea);
    if(areas.length===1&&inc.length===1&&!ex.length)return`${i18n("все")} ${i18n(ruleNounOf(k.devTypes)[5])} ${ruleAreaOf(areas[0])}`;
    return ruleGroupText(c.ref,k.devTypes,"then");
  }
  const n=refNode(c.ref);
  return`${i18n(ruleNounOf(k.devTypes)[0])} «${n?locName(n):refName(c.ref)}»`;
}
// bare — без названия вида: «пн–пт 20:00–08:00», «режим «Ночь»» (для строки-итога).
function condLabel(c,bare){
  if(c.kind==="time"){const s=schById(c.sched);return bare?`${i18n("по расписанию")} «${schName(c.sched)}»`:`${i18n("Время")}: «${schName(c.sched)}»${s?` (${schText(s,true)})`:""}`}
  const d=condDevText(c),pl=refIsGroup(c.ref||"");
  if(c.kind==="armed")return`${d} ${i18n(c.val===false?(pl?"сняты с охраны":"снята с охраны"):"на охране")}`;
  if(c.kind==="recording")return`${d} ${i18n(pl?"пишут в архив":"пишет в архив")}`;
  return`${d} ${i18n("на связи")}`;
}
// Запись «пока идёт событие» возможна, только если в «Если» есть событие с началом и концом.
function ruleHasEnds(r){return r.start==="event"&&r.when.some(t=>triggerKind(t).ends)}
function ruleEndsWord(r){const t=r&&r.start==="event"&&r.when.find(x=>triggerKind(x).ends);return t?triggerKind(t).endsWord:"событие"}
// Незнакомый вид — из справочника или из сохранённого правила — не подменяется другим: заводится с подписью-кодом
function triggerKind(t){
  let k=TRIGGER_KINDS.find(x=>x.sub===t.sub&&x.kind===t.kind);
  if(!k&&t.kind){k={sub:t.sub,kind:t.kind,label:`${t.sub}/${t.kind}`,unitLabel:"Устройство",devTypes:RULE_DEV_ANY,match:[],stray:true};TRIGGER_KINDS.push(k)}
  return k||TRIGGER_KINDS[0];
}
function actionKind(a){
  let k=ACTION_KINDS.find(x=>x.sub===a.sub&&x.action===a.action);
  if(!k&&a.action){k={grp:"Другое",sub:a.sub,action:a.action,label:`${a.sub}/${a.action}`,devTypes:a.ref?RULE_DEV_ANY:[],fields:a.ref?[{id:"ref",label:"Устройство"}]:[],stray:true,...(a.sub==="unit"?{unit:true}:{})};ACTION_KINDS.push(k)}
  return k||ACT_DEFAULT;
}
const RULE_DEV_ANY=["camera","sensor","acfa_sensor","acfa_lock","acfa_fence","relay","eventsrc"];
// Что добавить новым пунктом: привычное умолчание, а если его не объявили — первое объявленное
function ruleTrigAdd(){return trigDeclared(TRIGGER_KINDS[1])?TRIGGER_KINDS[1]:TRIGGER_KINDS.find(trigDeclared)||TRIGGER_KINDS[1]}
function ruleActAdd(){return actDeclared(ACT_ADD)?ACT_ADD:ACTION_KINDS.find(actDeclared)||ACT_ADD}
// Каталог событий и команд объектов — из описаний видов: событие — UnitKind.events, команда — UnitKind.actions с ruleAction
// (ruleOnly — команда только для правил: здесь она и предлагается). Известному коду — ручной пункт (подписи и поля, как
// были), его виды и devTypes — кто объявил код. Незнакомому — пункт из описания: подпись label, уточнения — params события,
// поля команды — форма по ActionDescriptor.params (ruleParamsHtml). Строится заново с описаниями видов (kinds.changed).
// Флаги события (EventDescriptor, нет поля — true): rule:false — не триггер правила (с 0.17.0 у abandoned, disappeared,
// crowd камеры его нет), alarm:false — не в «Что считать тревогой» (other, segment.lost). Порядок — как отдаёт сервер
function ruleCatFromKinds(){
  const evs=new Map(),acts=new Map(),alarms=new Set();
  KINDS.forEach((k,kind)=>{
    (k.events||[]).forEach(e=>{
      const lb=textOf(e.label);if(lb&&!(e.id in EVENT_RU))EVENT_RU[e.id]=lb;
      if(e.alarm!==false)alarms.add(e.id);
      if(e.rule===false)return;
      const x=evs.get(e.id)||evs.set(e.id,{kinds:[],desc:e}).get(e.id);x.kinds.push(kind)});
    (k.actions||[]).filter(a=>a.ruleAction).forEach(a=>{const x=acts.get(a.id)||acts.set(a.id,{kinds:[],desc:a}).get(a.id);x.kinds.push(kind)});
  });
  const types=kinds=>[...new Set(kinds.map(screenType))];
  // Пункты из описаний — заново; незнакомые пункты из правил, которые теперь объявлены, уступают пункту описания
  const drop=(list,has)=>{for(let i=list.length-1;i>=0;i--){const k=list[i];if(k.gen||k.stray&&k.sub==="unit"&&has(k))list.splice(i,1)}};
  drop(TRIGGER_KINDS,k=>evs.has(k.kind));drop(ACTION_KINDS,k=>acts.has(k.action));
  TRIGGER_KINDS.forEach(k=>{
    if(k.stray)return;
    if(!k.devTypes0)k.devTypes0=k.devTypes;
    const x=evs.get(k.kind),ps=x?.desc.params?.properties||{};
    k.kinds=x?x.kinds:[];k.devTypes=x?types(x.kinds):k.devTypes0;
    k.match.forEach(m=>{if(!m.dyn)m.opts=ps[m.id]?.enum||[];if(m.ft==="contains")m.sch=ps[m.id]?.type==="string"?ps[m.id]:null});
    // Поле-детектор из описания события (params.detector с x-ref на детекторы) — выбор детектора камеры
    Object.entries(ps).filter(([id,p])=>ruleIsDetRef(p)&&!k.match.some(m=>m.id===id)).forEach(([id,p])=>k.match.push({id,label:propLabel(p,id),opts:[],pre:propLabel(p,id),dyn:ruleDetOf(k.kind),det:true,fromKind:true}));
    k.match=k.match.filter(m=>!m.fromKind||ruleIsDetRef(ps[m.id]));
  });
  const names=p=>p["x-enum-labels"]?{names:Object.fromEntries(Object.entries(p["x-enum-labels"]).map(([v,t])=>[v,textOf(t)]))}:{};
  evs.forEach((x,code)=>{
    const lb=textOf(x.desc.label)||code;
    if(TRIGGER_KINDS.some(k=>!k.stray&&k.kind===code))return;
    TRIGGER_KINDS.push({sub:"unit",kind:code,gen:true,label:lb,unitLabel:kindText(x.kinds[0]),kinds:x.kinds,devTypes:[...types(x.kinds),...ruleDtMarks(code)],
      ends:!!x.desc.ends,endsWord:lb.toLowerCase(),endsOf:lb.toLowerCase(),
      match:Object.entries(evProps(x.desc.params)).map(([id,p])=>evEntry(code,id,p,x.desc.params,names))});
  });
  ACTION_KINDS.forEach(k=>{
    if(!k.unit||k.stray)return;
    if(!k.devTypes0)k.devTypes0=k.devTypes;
    const x=acts.get(k.action);
    k.kinds=x?x.kinds:[];k.devTypes=x?types(x.kinds):k.devTypes0;k.params=x?.desc.params||null;
  });
  acts.forEach((x,code)=>{
    if(ACTION_KINDS.some(k=>k.unit&&!k.stray&&k.action===code))return;
    const g=kindText(x.kinds[0]);
    if(!STEP_GROUPS.includes(g))STEP_GROUPS.splice(STEP_GROUPS.indexOf("Ход выполнения"),0,g);
    ACTION_KINDS.push({grp:g,sub:"unit",action:code,unit:true,gen:true,label:textOf(x.desc.label)||code,kinds:x.kinds,devTypes:types(x.kinds),
      params:x.desc.params||null,def:x.desc.params?{args:sfDefaults(x.desc.params)}:{},fields:code==="replicateFrom"?[]:[{id:"ref",label:kindText(x.kinds[0])}]});
    // replicateFrom (F112): цель, источник и камеры — свой редактор шага (hcStepHtml): выбор устройств хранилищ не находит
  });
  // Цели правил — и объекты видов из описаний: выбор, «любое устройство» незнакомого пункта
  const extra=[...TRIGGER_KINDS,...ACTION_KINDS].filter(k=>k.gen).flatMap(k=>ruleDtReal(k.devTypes));
  [RULE_DEVTYPES,RULE_DEV_ANY].forEach(l=>extra.forEach(t=>{if(!l.includes(t))l.push(t)}));
  // Тревожные виды (настройки, камера, детектор) — коды событий всех видов, кроме alarm:false
  refEventsSet([...alarms]);
  ruleIdxDrop();
}

// ── Ссылки на устройства ──
// Правило хранит id устройства, а не его имя: переименование ничего не ломает,
// а удалённое устройство видно сразу — ссылка становится битой, а не молча
// указывает «в никуда».
// ref — строка: id устройства | "$src" (устройство из события) | "gone:<имя>" (удалено) | область
// "folder:<id>" / "server:<id>" / "domain:<id>" | "set:<элемент>,<элемент>,-<id>" — несколько
// областей и устройств вместе, «-id» — исключение. Область динамическая (новые устройства папки,
// сервера или домена войдут сами); отдельное устройство и исключение — фиксированные.
const RULE_DEVTYPES=["camera","sensor","acfa_sensor","acfa_lock","acfa_fence","relay","eventsrc"];
// Раскрытие областей дорого (дерево обходится целиком), а подписи просят его на каждую строку списка:
// снимок дерева и раскрытые ссылки живут до следующей отрисовки (paint сбрасывает их).
let ruleIdx=null;
const ruleAreaMemo=new Map();
function ruleIdxDrop(){ruleIdx=null;ruleAreaMemo.clear()}
// Выбор цели правила: кэш неполный, устройства этого вида дочитываются страницей. Остальное — поиском в шапке выбора
const ruleTypesRead=new Set();
// Кто ждёт дочитки устройств (окно «Выбрать события» пересчитывает итог «Где»): ruleTypesOnLoad(fn)
const ruleTypesHooks=[];
function ruleTypesOnLoad(fn){ruleTypesHooks.push(fn)}
async function ruleTypesNeed(dt){
  const k=dt.join();
  if(ruleTypesRead.has(k)||!can("listUnits"))return;
  ruleTypesRead.add(k);
  try{
    let r,cursor=null;
    // dt — типы экранов (devTypes пункта), не коды видов: на сервер — виды этих экранов
    const kind=[...new Set(dt.flatMap(kindsOfScreen))].join(",");
    do{r=await API.get("/units",{kind,limit:200,cursor});cursor=r.nextCursor||null}while(!r.items.length&&cursor);
    const fresh=r.items.filter(x=>!find(x.uid));
    if(!fresh.length)return;
    await hwEnsure(fresh.map(x=>x.parentId));
    fresh.forEach(hwAddRow);
    ruleIdxDrop();
    if(app==="rules")paint();
    ruleTypesHooks.forEach(fn=>fn());
  }catch(e){ruleTypesRead.delete(k)}
}
// Цели правил: устройства, на которые они ссылаются, должны быть в кэше
function ruleDeviceIds(x,out){
  if(Array.isArray(x))x.forEach(v=>ruleDeviceIds(v,out));
  else if(x&&typeof x==="object"){if(x.uid&&!x.area)out.add(x.uid);if(typeof x.match?.detector==="string")out.add(x.match.detector);Object.values(x).forEach(v=>ruleDeviceIds(v,out))}
  return out;
}
function ruleIdxGet(){
  if(!ruleIdx){
    const byId=new Map();
    walkAll((n,p)=>{if(!byId.has(n.id))byId.set(n.id,{n,p})});
    // Хранилища и тома лежат вне дерева устройств: у тома свои события (ошибка тома), он выбирается в правиле, а предок — хранилище и его сервер
    arch.forEach(a=>{if(byId.has(a.id))return;byId.set(a.id,{n:a,p:archOwner(a)});archVols(a).forEach(v=>byId.set(v.id,{n:v,p:a}))});
    ruleIdx={byId,dom:new Map(),srv:new Map()};
  }
  return ruleIdx;
}
function ruleMemo(k,fn){if(!ruleAreaMemo.has(k))ruleAreaMemo.set(k,fn());return ruleAreaMemo.get(k)}
function ruleNodeById(id){return ruleIdxGet().byId.get(id)?.n||null}
// Устройство и все его предки вверх до сервера/домена.
function ruleAncestors(n){
  const by=ruleIdxGet().byId,out=[n];
  let e=by.get(n.id);
  while(e&&e.p){out.push(e.p);e=by.get(e.p.id)}
  return out;
}
function ruleDevDom(n){
  const m=ruleIdxGet().dom;
  if(!m.has(n.id)){const top=ruleAncestors(n).pop();
    m.set(n.id,DEVICE_DOMAIN[top.id]||(handOf(top,"domain")?top.id:SERVER_DOMAIN[top.id])||null)}
  return m.get(n.id);
}
// Сервер устройства — по тем же правилам, что srv(), но по снимку: у камеры и регистратора —
// их сервер, у прочих — через архив записи, у служб — владелец.
// Область сервера по раскладке (ruleTargets.areaLayouts.server, контракт 0.31.0) — ветка этой раскладки под сервером:
// объект под сервером или камера сервера. Сервер архива записи в ветку не входит; старый бэкенд без areaLayouts — входит.
// area — сервер для области цели; без него — сервер, под которым форма группирует устройства.
// Хранилище и его тома в раскладке серверов не лежат: в область сервера они не входят, как у движка (проход за человека
// 2026-12-10: окно считало «Сервер «Склад»: 3 тома», сервер отвечал trigger.areaEmpty)
function ruleDevSrv(n,area){
  const byArch=!area||!RULE_REF.targets?.areaLayouts,m=ruleIdxGet().srv,key=byArch?n.id:"a|"+n.id;
  if(!m.has(key)){
    let sid="";
    for(const x of ruleAncestors(n)){
      if(!byArch&&x.type==="archive")break;
      if(handOf(x,"server")){sid=x.id;break}
      if(x.srvId&&(handCam(x)||handOf(x,"ipsrv")||handOf(x,"acfa"))&&servers.some(s=>s.id===x.srvId)){sid=x.srvId;break}
      if(byArch&&x.arch&&x.rec&&x.rec!=="none"){const a=arch.find(y=>y.id===x.arch);if(a&&servers.some(s=>s.id===a.server)){sid=a.server;break}}
    }
    m.set(key,sid);
  }
  return m.get(key);
}
function ruleUniverse(dt){
  return ruleMemo("u|"+dt.join(),()=>{
    ruleTypesNeed(ruleDtReal(dt));
    const seen=new Set(),out=[];
    walkAll(n=>{if(ruleDtHit(n,dt)&&!seen.has(n.id)){seen.add(n.id);out.push(n)}});
    if(dt.includes("vol"))arch.forEach(a=>archVols(a).forEach(v=>{if(!seen.has(v.id)){seen.add(v.id);out.push(v)}}));
    ruleArchOf(dt).forEach(a=>{if(!seen.has(a.id)){seen.add(a.id);out.push(a)}});
    return out;
  });
}
// Хранилища лежат вне дерева устройств. Пункт с типом «archive» (события репликации, шаг «Забрать записи из другого
// хранилища») берёт те хранилища, чьи виды он объявил в описаниях видов (kinds): «archive.local», «archive.network»…
function ruleArchOf(dt){
  if(!dt.includes("archive"))return[];
  const ks=new Set([...TRIGGER_KINDS,...ACTION_KINDS].filter(k=>(k.devTypes||[]).includes("archive")).flatMap(k=>k.kinds||[]));
  return arch.filter(a=>ks.has("archive."+a.kind));
}
// Устройства папки и всех вложенных папок, с вложенными в них устройствами (датчик под камерой).
function ruleFolderDevs(fid){
  return ruleMemo("f|"+fid,()=>{
    const f=folderById(fid),out=new Map();
    if(!f)return out;
    folderDeviceIds(f).forEach(id=>{const n=ruleNodeById(id);if(!n)return;out.set(n.id,n);walk(x=>out.set(x.id,x),n.devices)});
    return out;
  });
}
function refToks(ref){return!ref?[]:ref.startsWith("set:")?ref.slice(4).split(",").filter(Boolean):[ref]}
function refParts(ref){const t=refToks(ref);return{inc:t.filter(x=>x[0]!=="-"),ex:t.filter(x=>x[0]==="-").map(x=>x.slice(1))}}
function refIsArea(t){return/^(folder|server|domain|archive):/.test(t||"")}
function refIsGroup(ref){return!!ref&&(ref.startsWith("set:")||refIsArea(ref))}
// Из элементов — строку: один элемент без исключений хранится сам, без «set:».
// Элементы и исключения сортируются: перестановка при выборе не должна выглядеть правкой.
// Запятая в имени удалённого устройства разорвала бы набор — заменяется.
function refGone(name){return"gone:"+String(name).replace(/,/g,";")}
function refMake(inc,ex){
  const a=inc.map(t=>t.startsWith("gone:")?refGone(t.slice(5)):t).sort(),e=[...(ex||[])].sort();
  const all=[...a,...e.map(x=>"-"+x)];
  return!all.length?"":all.length===1&&!e.length?all[0]:"set:"+all.join(",");
}
// Устройства одного элемента ссылки. Область фильтруется по devTypes пункта, явный id — нет.
function ruleTokNodes(tok,dt){
  return ruleMemo("t|"+tok+"|"+dt.join(),()=>{
    const i=tok.indexOf(":"),k=i<0?"":tok.slice(0,i),v=tok.slice(i+1);
    if(k==="folder")return[...ruleFolderDevs(v).values()].filter(n=>ruleDtHit(n,dt));
    if(k==="server")return ruleUniverse(dt).filter(n=>n.id!==v&&ruleDevSrv(n,true)===v);   // сам сервер в свою область не входит (движок: потомки раскладки)
    if(k==="domain")return ruleUniverse(dt).filter(n=>ruleDevDom(n)===v);
    if(k==="archive"){const a=arch.find(x=>x.id===v);return a?archVols(a).filter(n=>ruleDtHit(n,dt)):[]}   // том — ребёнок хранилища; тома, добавленные позже, входят сами
    if(k==="gone"||tok==="$src"||!tok)return[];
    const n=ruleNodeById(tok);return n?[n]:[];
  });
}
// Все устройства ссылки: области и отдельные устройства без повторов, минус исключённые.
function refNodes(ref,dt){
  dt=dt||RULE_DEVTYPES;
  return ruleMemo("n|"+ref+"|"+dt.join(),()=>{
    const{inc,ex}=refParts(ref),no=new Set(ex),out=new Map();
    inc.forEach(t=>ruleTokNodes(t,dt).forEach(n=>{if(!no.has(n.id))out.set(n.id,n)}));
    return[...out.values()];
  });
}
function refGoneName(ref){
  if(ref.startsWith("gone:"))return ref.slice(5);
  if(ref.startsWith("folder:"))return i18n("папка");
  if(ref.startsWith("server:"))return i18n("сервер");
  if(ref.startsWith("domain:"))return i18n("домен");
  if(ref.startsWith("archive:"))return i18n("хранилище");
  return i18n("неизвестное устройство");
}
// Связь с доменом потеряна: чужая цель пропала из ответов, но она не удалена
function domainLost(){return domains.some(d=>d.online===false)}
function refTokBroken(t){
  if(!t||t==="$src")return false;
  if(t.startsWith("gone:"))return true;
  if(domainLost())return false;
  if(t.startsWith("folder:"))return!folderById(t.slice(7));
  if(t.startsWith("server:"))return!servers.some(s=>s.id===t.slice(7));
  if(t.startsWith("domain:"))return!domains.some(d=>d.id===t.slice(7));
  if(t.startsWith("archive:"))return!arch.some(a=>a.id===t.slice(8));
  return!(ruleNodeById(t)||find(t));
}
// Битые элементы ссылки: удалённые устройства, папки, серверы, домены.
function refBrokenToks(ref){return refParts(ref).inc.filter(refTokBroken)}
function refBroken(ref){return refBrokenToks(ref).length>0}
// Узел единственного устройства или null: «↗» ведёт только туда, где есть что открыть.
function refNode(ref){
  if(!ref||ref==="$src"||ref.startsWith("gone:")||refIsGroup(ref))return null;
  return find(ref)?.n||null;
}
// Существительные по типу пункта: «6 камер», «3 реле». Формы: [один, два-четыре, много, «новые …», им. мн. числа, род «любой»].
const RULE_NOUNS={camera:["камера","камеры","камер","новые камеры","камеры","любая"],relay:["реле","реле","реле","новые реле","реле","любое"],
  sensor:["датчик","датчика","датчиков","новые датчики","датчики","любой"],server:["сервер","сервера","серверов","новые серверы","серверы","любой"],dev:["устройство","устройства","устройств","новые устройства","устройства","любое"],
  archive:["хранилище","хранилища","хранилищ","новые хранилища","хранилища","любое"],vol:["том","тома","томов","новые тома","тома","любой"]};
// RULE_NOUNS[k][3] — «новые камеры»; [4] — «камеры» (заголовок окна выбора); индексы выше сдвинуты, см. ruleNounOf.
function ruleNounOf(dt){
  dt=ruleDtReal(dt||RULE_DEVTYPES);
  const k=dt.every(t=>t==="camera")?"camera":dt.every(t=>t==="relay")?"relay":dt.every(t=>/sensor/.test(t))?"sensor":dt.length&&dt.every(t=>t==="server")?"server":dt.length&&dt.every(t=>t==="archive"||t==="storage")?"archive":dt.length&&dt.every(t=>t==="vol")?"vol":"dev",f=RULE_NOUNS[k];
  return[f[0],f[1],f[2],"",f[3],f[4],f[5],k];                                // [0..2] числа, [4] «новые …», [5] им. мн., [6] род, [7] ключ
}
function ruleCnt(n,dt){const f=ruleNounOf(dt);return`${n} ${i18n(plural(n,f.slice(0,3).join("|")))}`}
// «кроме 1 камеры», «кроме 2 камер», «коснётся 48 камер», «из 3 камер»: родительный падеж.
function ruleCntOf(n,dt){const f=ruleNounOf(dt);return`${n} ${i18n(n%10===1&&n%100!==11?f[1]:f[2])}`}
// «любая камера», «любой датчик», «любое реле»: род по типу пункта.
function ruleAnyOne(dt){const f=ruleNounOf(dt);return`${i18n(f[6])} ${i18n(f[0])}`}
function ruleSrvShort(s){return locName(s).replace(/^(Сервер|Server)\s*[—–-]\s*/i,"")}
// Подпись области без числа: «папка «Склад»», «сервер «Офис»», «весь домен «Домен 1»».
function ruleAreaName(tok){
  const k=tok.split(":")[0],v=tok.slice(k.length+1);
  if(k==="domain"){const d=domains.find(x=>x.id===v);return d?`${i18n("весь домен")} «${locName(d)}»`:i18n("домен удалён")}
  if(k==="server"){const s=servers.find(x=>x.id===v);return s?`${i18n("сервер")} «${ruleSrvShort(s)}»`:i18n("сервер удалён")}
  if(k==="archive"){const a=arch.find(x=>x.id===v);return a?`${i18n("хранилище")} «${locName(a)}»`:i18n("хранилище удалено")}
  const f=folderById(v);return f?`${i18n("папка")} «${folderPathName(v)}»`:i18n("папка удалена");
}
// То же в родительном падеже — для «любая камера домена «Домен 1»».
function ruleAreaOf(tok){
  const k=tok.split(":")[0],v=tok.slice(k.length+1);
  if(k==="domain"){const d=domains.find(x=>x.id===v);return d?`${i18n("домена")} «${locName(d)}»`:i18n("домен удалён")}
  if(k==="server"){const s=servers.find(x=>x.id===v);return s?`${i18n("сервера")} «${ruleSrvShort(s)}»`:i18n("сервер удалён")}
  if(k==="archive"){const a=arch.find(x=>x.id===v);return a?`${i18n("хранилища")} «${locName(a)}»`:i18n("хранилище удалено")}
  const f=folderById(v);return f?`${i18n("папки")} «${folderPathName(v)}»`:i18n("папка удалена");
}
// «папка «Склад»: сейчас 6 камер, новые войдут сами»: область живая, это говорим прямо.
function ruleAreaNote(tok,dt){
  return`${ruleAreaName(tok)}: ${i18n("сейчас")} ${ruleCnt(ruleTokNodes(tok,dt).length,dt)}, ${i18n("новые войдут сами")}`;
}
function ruleAreaNotes(ref,dt){return refParts(ref).inc.filter(t=>refIsArea(t)&&!refTokBroken(t)).map(t=>ruleAreaNote(t,dt))}
function ruleListNames(names){return names.length>2?`${names.slice(0,2).join(", ")} ${i18n("и ещё")} ${names.length-2}`:names.join(", ")}
// «2 папки и 1 камера»: что выбрано, не считая устройств.
function ruleCountsText(areas,devs,dt){
  const c=k=>areas.filter(t=>t.startsWith(k+":")).length,parts=[];
  if(c("domain"))parts.push(`${c("domain")} ${i18n(plural(c("domain"),"домен|домена|доменов"))}`);
  if(c("server"))parts.push(`${c("server")} ${i18n(plural(c("server"),"сервер|сервера|серверов"))}`);
  if(c("folder"))parts.push(`${c("folder")} ${i18n(plural(c("folder"),"папка|папки|папок"))}`);
  if(c("archive"))parts.push(`${c("archive")} ${i18n(plural(c("archive"),"хранилище|хранилища|хранилищ"))}`);
  if(devs.length)parts.push(ruleCnt(devs.length,dt));
  return parts.length>1?`${parts.slice(0,-1).join(", ")} ${i18n("и")} ${parts[parts.length-1]}`:(parts[0]||"");
}
// Подпись набора. В событии: «любая камера домена «…» (48)», «любая из 3 камер: Главный вход, Парковка и ещё 1»;
// в действии: «весь домен «…» (48 камер)», «3 камеры: …». Смешанный набор — «2 папки и 1 камера (9 камер)».
function ruleGroupText(ref,dt,slot){
  const{inc,ex}=refParts(ref),areas=inc.filter(refIsArea),gone=inc.filter(t=>t.startsWith("gone:")),devs=inc.filter(t=>!refIsArea(t)&&!t.startsWith("gone:"));
  const n=refNodes(ref,dt).length,tot=`(${ruleCnt(n,dt)})`,exTxt=ex.length?`, ${i18n("кроме")} ${ruleCntOf(ex.length,dt)}`:"";
  const goneTxt=gone.map(t=>`⚠ ${i18n("удалено")}: «${t.slice(5)}»`);
  if(!areas.length){
    const names=[...devs.map(id=>{const x=ruleNodeById(id);return x?locName(x):id}),...goneTxt];
    const cnt=devs.length+gone.length;
    const anyOf={"любая":"любая из","любой":"любой из","любое":"любое из"}[ruleNounOf(dt)[6]];
    return`${slot==="when"?`${i18n(anyOf)} ${ruleCntOf(cnt,dt)}`:ruleCnt(cnt,dt)}: ${ruleListNames(names)}${exTxt}`;
  }
  if(slot==="when"&&areas.length===1&&!devs.length&&!gone.length)return`${ruleAnyOne(dt)} ${ruleAreaOf(areas[0])}${exTxt} (${n})`;
  const s=areas.length===1&&!devs.length?ruleAreaName(areas[0]):ruleCountsText(areas,devs,dt);
  return`${[s,...goneTxt].join(", ")}${exTxt} ${tot}`;
}
// Полный состав областей для всплывающей подсказки поля.
function ruleRefTitle(ref,dt){
  if(!refIsGroup(ref))return refName(ref,dt);
  const{inc,ex}=refParts(ref),lines=inc.map(t=>refIsArea(t)?(refTokBroken(t)?`⚠ ${ruleAreaName(t)}`:`${ruleAreaName(t)} — ${ruleCnt(ruleTokNodes(t,dt).length,dt)}`)
    :t.startsWith("gone:")?`⚠ ${i18n("удалено")}: «${t.slice(5)}»`:refName(t,dt));
  if(ex.length)lines.push(`${i18n("Кроме")}: ${ex.map(id=>refName(id,dt)).join(", ")}`);
  if(inc.some(t=>refIsArea(t)&&!refTokBroken(t)))lines.push(`${i18n(ruleNounOf(dt)[4])} ${i18n("области войдут сами")}`);
  return lines.join("\n");
}
// Имя без пометки об ошибке — для журнала срабатываний и поиска. dt и slot нужны группе:
// от них зависят существительное и «любая из …».
function refName(ref,dt,slot){
  if(!ref)return"";
  if(ref==="$src")return i18n("Устройство из события");
  if(ref.startsWith("gone:"))return ref.slice(5);
  if(refIsGroup(ref))return ruleGroupText(ref,dt,slot);
  const f=find(ref);return f?locName(f.n):ref;
}
function refLabel(ref,dt,slot){
  if(!ref)return"";
  if(refBroken(ref)){
    if(ref.startsWith("set:"))return`⚠ ${ruleGroupText(ref,dt,slot)}`;
    return refIsArea(ref)?`⚠ ${ruleAreaName(ref)}`:`⚠ ${i18n("удалено")}: «${refGoneName(ref)}»`;
  }
  return refName(ref,dt,slot);
}
// Подходит ли прежняя ссылка новому виду события или действия: иначе, сменив
// вид, получим «реле» в поле камеры. Области подходят всегда (в них отберётся нужное), кроме хранилища:
// в нём только тома. Отдельные устройства — только своего типа.
function refFits(ref,devTypes,slot){
  if(!ref)return true;
  if(ref==="$src")return slot==="then";
  return refParts(ref).inc.every(t=>{
    if(t.startsWith("archive:"))return ruleDtReal(devTypes).includes("vol");
    if(t.startsWith("gone:")||refIsArea(t))return true;
    const n=find(t)?.n;return!n||typeIn(n,devTypes);
  });
}
// «Устройство из события» имеет смысл, только если в «Если» есть событие
// от устройства того же типа, что и в действии.
function ruleSrcOk(r,devTypes){return r.start==="event"&&r.when.some(t=>triggerKind(t).devTypes.some(x=>devTypes.includes(x)))}
function ruleBroken(r){return ruleRefItems(r).filter(it=>refBroken(it.ref)).map(it=>({ref:it.ref}))}

// ── Человеческие подписи ──
const RULE_DAYS=["пн","вт","ср","чт","пт","сб","вс"];
function matchOptLabel(m,v,match){if(m.ft&&m.ft!=="enum")return evPhrase(m,v,match);if(m.det){const n=find(v)?.n;return n?locName(n):v}return m.dyn?(m.dyn(null).find(x=>x[0]===v)||[v,v])[1]:m.names?i18n(m.names[v]||v):`${i18n(m.pre)} ${v}`}
// Вид вне перечня: варианты — из того, что умеют камеры (detectorOptions)
// Текст источника: варианты — слова выбранного источника; цель не выбрана — слова всех
function ruleLabelToggle(x){ruleEdit(r=>{r.labels=listToggled(r.labels,x)})}
function ruleWordOpts(ref){
  const one=ref?refNode(ref):null,out=new Set();
  if(one?.words)one.words.forEach(w=>out.add(w.msg));
  else walkAll(n=>{if(handOf(n,"eventsrc"))(n.words||[]).forEach(w=>out.add(w.msg))});
  return[...out].map(x=>[x,x]);
}
// Слова событий единицы и её команды — из шаблона; цель не выбрана — все слова шаблонов
function ruleUnitWords(ref){
  const one=ref?refNode(ref):null,o=one?unitOption(one):null,out=new Set();
  if(o)(o.events||[]).forEach(w=>out.add(w));
  else walkAll(n=>(n.unitOptions||[]).forEach(u=>(u.events||[]).forEach(w=>out.add(w))));
  return[...out].map(x=>[x,x]);
}
function ruleUnitOps(a){
  const list=refNode(a.ref)?.operations;
  return list?.length?list.map(x=>[x,unitOpLabel(x)]):null;
}
function ruleDetOthers(){
  const out=new Map();
  walkAll(n=>{(n.detectorOptions||[]).filter(o=>!DET_TRIG_OWN.includes(o.kind)).forEach(o=>out.set(o.template,o.name))});
  return[...out];
}
// Один детектор в событии камеры (match.detector, с 0.18.0): детекторы этого вида у выбранной камеры; камера не выбрана —
// все загруженные детекторы вида, с именем камеры. ref === null — подпись выбранного (matchOptLabel): только имя детектора,
// камеру подпись события называет сама
function ruleDetOf(code){return ref=>{
  const one=ref?refNode(ref):null,out=[];
  walkAll(n=>{
    if(!handOf(n,"det")||DET_KIND_CODE[n.kind]!==code)return;
    const cam=find(n.id)?.p;if(one&&cam?.id!==one.id)return;
    out.push([n.id,one||ref===null?locName(n):`${cam?locName(cam)+" · ":""}${locName(n)}`]);
  });
  return out;
}}
const ruleIsDetRef=p=>(p?.["x-ref"]?.implements||[]).includes("vms.detector/1");
// ── Списки лиц и номеров в условии правила (пробел C17; контракт 0.41.0) ──
// listId — список своего вида (x-ref.kinds: facelist или platelist), entryId — запись выбранного списка. «Нет ни в одном
// списке» (presence: none) — без списка и записи: сервер отказывает, если их задать вместе (noneWithList)
const ruleLstKind=p=>(p?.["x-ref"]?.kinds||[]).find(k=>LST_KINDS.includes(k))||null;
function ruleLstField(id,p,ps){
  const lk=ruleLstKind(p);
  if(lk)return{dyn:()=>lstOf(lk).map(u=>[u.uid,u.name||u.uid]),lst:lk,any:"любой",off:mm=>mm.presence==="none"};
  if(id==="entryId"){const lp=Object.values(ps||{}).map(ruleLstKind).find(Boolean);if(lp)return{dyn:(ref,mm)=>lstEntryOpts(lp,mm?.listId),lst:lp,ent:true,any:"любая",off:mm=>mm.presence==="none"||!mm.listId}}
  return{};
}
// После правки поля: «нет ни в одном» снимает список и запись; запись другого списка снимается
// f — поле, которое сменили: другой список снимает запись прежнего. С путём записей (0.42.0) весь список не читаем:
// запись снимает смена списка, а остальное проверяет сервер при сохранении
function ruleLstPrune(mm,f){
  if(!mm)return;
  if(mm.presence==="none"){delete mm.listId;delete mm.entryId}
  if(f==="listId")delete mm.entryId;
  if(mm.entryId&&(!mm.listId||!lstEntPath()&&!lstEntryOpts(null,mm.listId).some(x=>x[0]===mm.entryId)))delete mm.entryId;
}
function ruleDetServerKinds(){return refDetKinds.filter(k=>k!=="other"&&!DET_TRIG_OWN.includes(k)).map(k=>[k,detKindRu(k)])}
function matchPhrase(k,match){
  // Порог нагрузки сам говорит направление («выше», «ниже», «вне диапазона») — тренд тогда не повторяем
  const ld=k.match.some(m=>m.load&&m.ft&&m.ft!=="enum"&&evSet((match||{})[m.id]));
  // Расписание — после запятой: «начало, расписание «Ночь»» (без запятой — «начало расписание»)
  return k.match.filter(m=>evSet((match||{})[m.id])&&!m.off?.(match)&&!(ld&&m.id==="trend")).map((m,i)=>`${i&&m.ft==="sched"?",":""}${i?" ":""}${matchOptLabel(m,match[m.id],match)}`).join("");
}
// Для сравнения событий: пустые значения значат «любое»
function matchKey(match){return JSON.stringify(Object.entries(match||{}).filter(([,v])=>v!==""&&v!=null).sort())}
function triggerLabel(t){
  const k=triggerKind(t),m=matchPhrase(k,t.match);
  // «Другой вид» с уточнением называем уточнением: «Детектор: оставленный предмет»; детектор (match.detector) — своим именем после камеры
  if(t.sub==="det"&&t.kind==="other"&&m){
    const dk={...k,match:k.match.filter(x=>x.det)},ok={...k,match:k.match.filter(x=>!x.det)},mo=matchPhrase(ok,t.match),md=matchPhrase(dk,t.match);
    if(mo)return[`${i18n("Детектор")}: ${mo.toLowerCase()}`,t.ref?refLabel(t.ref,k.devTypes,"when"):"",md].filter(Boolean).join(" · ");
  }
  return[i18n(k.label),t.ref?refLabel(t.ref,k.devTypes,"when"):"",m].filter(Boolean).join(" · ");
}
// Событие без устройства: в трассе устройство — отдельная ссылка.
function triggerBare(t){const k=triggerKind(t);return[i18n(k.label),matchPhrase(k,t.match)].filter(Boolean).join(" · ")}
// События конца записи (шаг «Записывать», контракт: record.endEvents): {event — код события вида, ref — объект или пусто = камера шага}.
// Число событий — maxItems поля в описании команды, не константа.
function ruleEndMax(k){return k.params?.properties?.endEvents?.maxItems||8}
function ruleEndName(e){const k=TRIGGER_KINDS.find(x=>x.kind===e.event);return i18n(k?k.label:e.event)}
function ruleEndEvText(a){return(a.endEvents||[]).map(e=>e.ref&&ruleNodeById(e.ref)?i18n("«{event}» у «{object}»").replace("{event}",ruleEndName(e)).replace("{object}",locName(ruleNodeById(e.ref))):`«${ruleEndName(e)}»`).join(", ")}
// Событие конца от камеры шага, когда у события не бывает камеры (нет типа camera): объект нужно выбрать
function ruleEndNoObj(e){const k=TRIGGER_KINDS.find(x=>x.kind===e.event);return!e.ref&&!!k&&!(k.devTypes||RULE_DEV_ANY).includes("camera")}
// o: {r (правило — для «пока идёт движение»), vars (подстановка переменных в тексты — для трассы)}.
function actionRest(a,o){
  const k=actionKind(a),rest=[],f=s=>o&&o.vars?ruleTplFill(s,o.vars):s;
  if(k.action==="record"){
    if(a.dur==="event")rest.push(`${i18n("пока идёт")} ${i18n(ruleEndsWord(o&&o.r))}${a.after?` ${i18n("и ещё")} ${a.after} ${i18n("с")}`:""}`);
    else if(a.dur==="endEvent"||a.dur==="minOrEvent"){
      // Фразы целиком, значения — подстановкой: «и ещё N с» есть только у шага с «Ещё после конца»
      const ev=ruleEndEvText(a),aft=!!a.after,m=a.minutes||0,w=i18n(ruleEndsWord(o&&o.r));
      const t=a.dur==="endEvent"?(aft?"до события: {ev} и ещё {n} с":"до события: {ev}")
        :ev?(aft?"{m} мин или до события: {ev} и ещё {n} с":"{m} мин или до события: {ev}")
        :(aft?"{m} мин или пока идёт {w} и ещё {n} с":"{m} мин или пока идёт {w}");
      rest.push(i18n(t).replace("{ev}",ev).replace("{w}",w).replace("{m}",m).replace("{n}",a.after||""));
    }else if(a.minutes)rest.push(`${a.minutes} ${i18n("мин")}`);
    if(a.archive)rest.push(`${i18n("в архив")} «${locName(archById(a.archive)||{name:a.archive})}»`);
  }
  if(k.action==="disable"&&a.minutes)rest.push(`${a.minutes} ${i18n("мин")}`);
  if(k.action==="detect"){if(a.detectorKind)rest.push(detKindRu(a.detectorKind));if(a.minutes)rest.push(`${a.minutes} ${i18n("мин")}`)}
  if(k.action==="scan"){if(a.detectorKind)rest.push(detKindRu(a.detectorKind));rest.push(`${a.beforeSec??60} ${i18n("с до")}, ${a.after??60} ${i18n("с после")}`)}
  if(k.action==="output"&&find(a.ref)?.n?.ch!=null)rest.push(`${i18n("выход")} ${find(a.ref).n.ch}`);
  if(k.action==="output"&&a.pulse_ms)rest.push(`${i18n("импульс")} ${a.pulse_ms} ${i18n("мс")}`);
  if(k.action==="preset"&&a.n)rest.push(`${i18n("пресет")} ${a.n}`);
  if(k.action==="alarm"&&a.prio==="high")rest.push(i18n("приоритет высокий"));
  if(k.action==="layout"&&a.to)rest.push(`${i18n("для роли")} «${ruleRoleName(a.to)}»`);
  if(k.action==="wall"&&a.mon)rest.push(a.mon);
  if(k.action==="email"){if(a.to)rest.push(a.to);if(a.subj)rest.push(`«${f(a.subj)}»`)}
  if(k.action==="push"){if(a.to)rest.push(i18n("кому: {who}").replace("{who}",ruleRecipName(a.to)));if(a.subj)rest.push(`«${f(a.subj)}»`)}
  if(k.action==="tg"){if(a.chat)rest.push(a.chat);if(a.text)rest.push(`«${f(a.text)}»`)}
  if(k.action==="http"){rest.push(a.method||"GET");if(a.url)rest.push(f(a.url))}
  if(k.gen&&k.action==="replicateFrom")rest.push(...hcStepRest(a));
  return rest;
}
function actionHead(a){const k=actionKind(a);return k.lab?k.lab(a):i18n(k.short||k.label)}
function actionLabel(a,o){
  const k=actionKind(a);
  return[actionHead(a),a.ref?refLabel(a.ref,k.devTypes,"then"):"",...actionRest(a,o)].filter(Boolean).join(" · ");
}
// Действие без устройства — для шага трассы.
function actionLabelBare(a,o){return[actionHead(a),...actionRest(a,o)].join(" · ")}
// Шаг или действие одной строкой; у шага с ветками — и их содержимое.
// Число пунктов в списке с вложенными.
function ruleCountItems(l){return(l||[]).reduce((n,x)=>n+1+ruleNestCount(x),0)}
// o.full — полный текст (подсказка, «Показать полностью»): с вопросом оператору и действиями веток. В итоге — коротко:
// вопрос не показываем, ветки — счётчиками.
function itemText(it,o){
  if(!it.ctl)return actionLabel(it,o);
  const k=ctlKind(it),full=o&&o.full,br=ctlBranches(it);
  if(!br.length)return k.text(it);
  const head=it.ctl==="ask"&&!full?`${i18n("Спросить оператора")} · ${ruleRoleName(it.to)} · ${i18n("ответ до")} ${it.sec||0} ${i18n("с")}`:k.text(it);
  const parts=br.map(([b,l])=>{
    const items=it[b]||[];
    if(full)return`${i18n(l)}: ${items.length?items.map(x=>itemText(x,o)).join(", "):i18n("без действий")}`;
    const n=ruleCountItems(items);
    return`${i18n(l).replace(/^если /,"")} — ${n?`${n} ${i18n(plural(n,"действие|действия|действий"))}`:i18n("без действий")}`;
  });
  return`${head} (${parts.join(full?"; ":", ")})`;
}
function ruleDaysText(days){
  const d=[...(days||[])].sort((a,b)=>a-b);
  if(!d.length)return"—";
  if(d.length===7)return i18n("каждый день");
  if(d.join()==="1,2,3,4,5")return`${i18n("пн")}–${i18n("пт")}`;
  return d.map(x=>i18n(RULE_DAYS[x-1])).join(", ");
}
function ruleSchedText(s){
  if(s&&s.every)return`${ruleDaysText(s.days)} ${i18n("в")} ${s.at||"—"}, ${i18n("потом каждые")} ${s.every} ${i18n("мин")}${s.rnd?` (${i18n("в случайный момент")})`:""}`;
  return s?`${ruleDaysText(s.days)} ${i18n("в")} ${s.at||"—"}`:"—";
}
// Строка списка говорит то же, что карточка, одним предложением: что запускает
// и что из этого выйдет. Иначе выбор в списке — угадывание.
function ruleSummary(r,bare,full){
  const a=r.then.map(x=>itemText(x,{r,full})).join(", ")||`(${i18n("действие не выбрано")})`,
    cn=(r.cond||[]).length?` · ${i18n("при условии")}: ${r.cond.map(c=>condLabel(c,true)).join(r.condAny&&r.cond.length>1?` ${i18n("или")} `:"; ")}`:"";
  if(r.start==="sched")return`${i18n("По расписанию")}: ${ruleSchedText(r.sched)}${cn} → ${a}`;
  if(r.start==="manual")return`${i18n("Вручную")}${cn} → ${a}`;
  let w=r.when.map(triggerLabel).join(` ${i18n(r.whenAny?"или":"и")} `)||`(${i18n("событие не выбрано")})`;
  if(!bare&&r.when.length)w=w.charAt(0).toLowerCase()+w.slice(1);   // после «Если» вид события с маленькой буквы
  return`${bare?"":i18n("Если")+" "}${w}${r.within&&r.when.length>1&&!r.whenAny?` (${i18n("в пределах")} ${r.within} ${i18n("с")})`:""}${cn} → ${a}`;
}
// Имя для правила «с нуля» берётся из первого события и первого действия, пока
// человек не придумал своё: коротко, без чисел — «Главный вход: движение → запись».
// Событий несколько — имя по их группе и числу: «Работоспособность системы (10) → письмо»; область не пишется,
// у каждой строки «Если» она своя (тупик прохода 2026-12-10: «весь домен «Домен 1» (32 тома): Архив: ош… +9»).
const RULE_KIND_SHORT={"io.input":"вход","motion":"движение","linecross":"пересечение линии","lpr":"номер","silent":"обрыв потока","segment.lost":"пропал сегмент"};
const RULE_ACT_SHORT={output:"реле",preset:"пресет",record:"запись",disable:"выключение камеры",arm:"охрана",disarm:"снятие с охраны",alarm:"тревога",alarmclose:"закрытие тревоги",
  layout:"раскладка",wall:"видеостена",email:"письмо",tg:"Telegram",http:"веб-запрос",runrule:"запуск правила"};
function ruleAutoName(r){
  const dev=(ref,dt)=>ref&&!refBroken(ref)?refName(ref,dt):"";
  const acts=ruleActs(r),t=r.start==="event"?r.when[0]:null,a=acts[0]&&acts[0].it;
  const td=t?dev(t.ref,triggerKind(t).devTypes):"",ad=a?dev(a.ref,actionKind(a).devTypes):"";
  const many=!!t&&r.when.length>1,anyDev=many&&r.when.some(x=>dev(x.ref,triggerKind(x).devTypes));   // у нескольких событий имя не берёт устройство первого
  if(r.start==="event"?!(td||anyDev):!ad&&!(a&&!actionKind(a).devTypes.length))return i18n("Новое правило");
  let head;
  if(many){
    const subs=new Set(TRIG_HEALTH_SUBS.map(x=>x[0])),gs=new Set(r.when.map(x=>{const g=trigGroup(triggerKind(x));return subs.has(g)?TRIG_HEALTH:g}));
    const cnt=rulePl(r.when.length,"{n} событие|{n} события|{n} событий");
    head=gs.size===1?`${i18n([...gs][0])} (${r.when.length})`:cnt;
  }else if(t){
    const k=triggerKind(t),v=(t.match||{}).value;
    head=`${td}: ${i18n(k.kind==="io.input"&&v?(k.match[0].names[v]||v):RULE_KIND_SHORT[k.kind]||k.label)}`;
  }else head=i18n(r.start==="sched"?"По расписанию":"Вручную");
  let tail="";
  if(a){
    const w=i18n(RULE_ACT_SHORT[a.action]||actionKind(a).label);
    tail=a.action==="output"?(ad||w):(ad&&ad!==td?`${w} ${ad}`:w);
  }
  const more=(many?0:Math.max(0,r.when.length-1))+Math.max(0,acts.length-1),sfx=more?` +${more}`:"";
  let s=`${head} → ${tail}`;
  if(s.length+sfx.length>45)s=s.slice(0,44-sfx.length)+"…";
  return s+sfx;
}

// Проверки одного события, условия и шага: их зовут ruleProblem и схема хода правила
function ruleTrigProblem(t){
  if(!t.ref)return`«${i18n(triggerKind(t).label)}»: не выбрано устройство`;
  if(refIsGroup(t.ref)&&!refBroken(t.ref)&&!refNodes(t.ref,triggerKind(t).devTypes).length)return`«${i18n(triggerKind(t).label)}»: в выбранной области нет подходящих устройств`;
  return evMatchProblem(triggerKind(t),t.match)||"";
}
function ruleCondProblem(c){
  const k=condKind(c);
  if(c.kind==="time"){
    const s=schById(c.sched);
    if(!s)return"Выбранное расписание удалено. Выбрать расписание для условия «Время»";
    if(schEmpty(s))return`Расписание «${s.name}» не действует ни в один день. Условие «Время» никогда не выполнится`;
  }
  if(k.devTypes.length){
    if(!c.ref)return`«${i18n(k.label)}»: не выбрано устройство`;
    if(refIsGroup(c.ref)&&!refBroken(c.ref)&&!refNodes(c.ref,k.devTypes).length)return`«${i18n(k.label)}»: в выбранной области нет подходящих устройств`;
  }
  return"";
}
function ruleStepProblem(r,a,path){
  if((path.length-1)/2>RULE_DEPTH)return"Шаги вложены больше чем на два уровня. Убрать лишние уровни";
  if(a.ctl)return ctlKind(a).check(a,r,ruleChecksAbove(r,path));
  const k=actionKind(a);
  const hp=hcStepProblem(a,k);if(hp)return hp;
  const need=k.fields.filter(f=>!/необязательно/.test(f.label)&&f.req!==false&&(!f.on||f.on(a))).map(f=>f.id);
  const miss=need.find(id=>!String(a[id]??"").trim());
  if(miss)return`«${i18n(k.label)}»: ${miss==="ref"?"не выбрано устройство":`не заполнено поле «${i18n((k.fields.find(f=>f.id===miss)||{}).label||miss)}»`}`;
  const outN=Object.keys(RULE_NUM_RANGE).find(f=>k.fields.some(x=>x.id===f)&&String(a[f]??"").trim()!==""&&!(+a[f]>=RULE_NUM_RANGE[f][0]&&+a[f]<=RULE_NUM_RANGE[f][1]));
  if(outN)return i18n("«{step}»: значение поля «{field}» может быть от {min} до {max}.").replace("{step}",i18n(k.label)).replace("{field}",i18n(k.fields.find(x=>x.id===outN).label)).replace("{min}",RULE_NUM_RANGE[outN][0]).replace("{max}",RULE_NUM_RANGE[outN][1]);
  if(refIsGroup(a.ref)&&!refBroken(a.ref)&&!refNodes(a.ref,k.devTypes).length)return`«${i18n(k.label)}»: в выбранной области нет подходящих устройств`;
  if(a.ref==="$src"&&!ruleSrcOk(r,k.devTypes))return`«${i18n(k.label)}»: «${i18n("Устройство из события")}» можно выбрать, только если в «Если» есть событие от устройства этого типа`;
  if(k.via&&!find(k.via))return`${i18n("нет оповещателя для")} «${i18n(k.short||k.label)}»`;
  if(k.action==="record"&&a.dur==="endEvent"&&!(a.endEvents||[]).length)return"Выберите хотя бы одно событие конца.";
  if(k.action==="record"&&(a.dur==="endEvent"||a.dur==="minOrEvent")){const e=(a.endEvents||[]).find(ruleEndNoObj);if(e)return i18n("Выберите объект для события «{event}».").replace("{event}",ruleEndName(e))}
  if(k.action==="record"&&(a.dur==="minOrEvent"||a.dur==="min")&&!(+a.minutes>0))return i18n("«{step}»: число минут должно быть больше нуля.").replace("{step}",i18n(k.label));
  if(k.action==="record"&&a.dur==="event"&&!ruleHasEnds(r))return"Запись «пока идёт событие» можно выбрать, только если у события есть окончание (движение, вход)";
  if(k.action==="detect"&&!(+a.minutes>=1&&+a.minutes<=1440))return`«${i18n(k.label)}»: ${i18n("от 1 до 1440 минут")}`;
  if(k.action==="scan"&&+(a.beforeSec??60)===0&&+(a.after??60)===0)return`«${i18n(k.label)}»: ${i18n("задать окно: секунды до или после события")}`;
  if(k.action==="runrule"){
    if(a.rule===r.id)return"Правило не может запускать само себя";
    const t=rules.find(x=>x.id===a.rule);
    if(!t)return"«Запустить правило»: правило для запуска удалено";
    if(t.chain===false)return`${i18n("правило")} «${t.name}» ${i18n("не разрешает запуск другими правилами")}`;
  }
  for(const f of k.fields.filter(x=>x.tpl)){const u=ruleTplUnknown(a[f.id],ruleChecksAbove(r,path))[0];if(u)return`${i18n("неизвестная переменная")} {${u}} ${i18n("в")} «${i18n(k.short||k.label)}»`}
  return"";
}
// Те же отказы, что и на сервере, теми же словами. Экран, который принимает
// то, что подсистема отвергнет, обманывает дважды: сначала показав, что всё в
// порядке, а потом — в журнале, через час, чужим текстом.
function ruleProblem(r){
  const off=ruleOutOfCat(r);if(off)return off;
  const doms=ruleDomains(r);
  if(r.on&&r.server&&doms.size===1&&domainOf(r.server)&&!doms.has(domainOf(r.server).id))return"Цели правила находятся в другом домене, не в домене его сервера. Выбрать сервер из домена целей";
  if(refRuleCross&&doms.size>1){const x=ruleItems(r).find(({it})=>!refRuleCross.includes(it.action));if(x)return`«${i18n(x.it.ctl?ctlKind(x.it).label:actionKind(x.it).label)}»: ${i18n("не выполняется, если цели правила взяты из нескольких доменов")}`}
  if(r.start==="event"){
    if(!r.when.length)return"Нужно минимум одно событие. Без события в «Если» правило не запустится";
    if(r.when.length>1&&!r.whenAny&&!r.within)return"Для двух событий нужно окно. Окно задаёт, за сколько секунд должны произойти оба события";
    if(r.when.length===1&&r.within)return"Окно — это время между событиями. Для одного события окно не нужно";
    for(const t of r.when){const p=ruleTrigProblem(t);if(p)return p}
  }else if(r.start==="sched"&&(!r.sched||!r.sched.days.length||!/^\d\d:\d\d$/.test(r.sched.at||"")))
    return"Задать в расписании дни недели и время запуска";
  if(r.start==="sched"&&r.sched.every&&!(+r.sched.every>=1&&+r.sched.every<=10080))return"Интервал повтора может быть от 1 до 10080 минут.";
  for(const c of(r.cond||[])){const p=ruleCondProblem(c);if(p)return p}
  const items=ruleItems(r);
  if(!items.some(x=>x.it.action))return"Нужно минимум одно действие. Без действия правило ничего не делает";
  for(const{it,path}of items){const p=ruleStepProblem(r,it,path);if(p)return p}
  if(r.rate<1||r.rate>600)return"Лимит должен быть от 1 до 600 запусков в минуту";
  if(r.validFor<10||r.validFor>600)return"Годность действия должна быть от 10 до 600 секунд";
  return"";
}
// Все причины, по которым правило нельзя включить: ошибка формы и битые ссылки.
function ruleIssues(r){
  const out=[],p=ruleProblem(r);if(p)out.push(p);
  const b=ruleBroken(r);
  if(b.length){
    // Битый элемент набора — такая же ошибка, как битая одиночная ссылка: правило не включить, пока его не заменят.
    const bad=b.flatMap(x=>refBrokenToks(x.ref)),areas=bad.filter(refIsArea),names=[...new Set(bad.filter(t=>!refIsArea(t)).map(t=>`«${refGoneName(t)}»`))];
    if(names.length===1)out.push(`Правило ссылается на удалённое устройство ${names[0]}. Выбрать другое устройство, иначе правило не будет работать`);
    else if(names.length)out.push(`Правило ссылается на удалённые устройства: ${names.join(", ")}. Выбрать другие устройства, иначе правило не будет работать`);
    if(areas.length)out.push(areas.every(t=>t.startsWith("folder:"))?"Правило ссылается на удалённую папку. Выбрать другую папку, иначе правило не будет работать":"Правило ссылается на удалённую область (папку, сервер, домен или хранилище). Выбрать другую область, иначе правило не будет работать");
  }
  return out;
}
function ruleState(r){return ruleIssues(r).length?"err":r.on?(r.watch?"watch":"on"):"off"}
// Три состояния, как их выбирают в карточке: «Выключено» / «Только журнал» / «Работает».
function ruleStateName(r){return r.on?(r.watch?"Только журнал":"Работает"):"Выключено"}
// Значок несёт состояние и для чтения с экрана: цветом и формой одно не скажешь.
function ruleIcon(r){
  const st=ruleState(r),t=st==="err"?`${i18n("Ошибка")}: ${ruleIssues(r).map(x=>i18n(x)).join("; ")}`:i18n({on:"Работает",watch:"Только журнал",off:"Выключено"}[st]);
  return`<span class="rl-ic" role="img" aria-label="${escHtml(t)}" data-tip="${escHtml(t)}">${lu({err:"triangle-alert",on:"circle-play",watch:"eye",off:"circle-pause"}[st])}</span>`;
}

// ── Черновик ──
// Правка правила — не запись на сервер: она копится в черновике, пока человек
// не посмотрит «Показать план» и не применит. Снимок «до» нужен, чтобы
// показать разницу и вернуть всё как было.
let ruleDraft=null;   // {id, snap (копия правила до правок) | null для нового}
function ruleDraftSet(v){return ruleDraft=v}
// Правила, как их знает сервер: у правила с черновиком — снимок «до», новое правило (черновик без снимка) не входит.
// Для чтений вне «Автоматизации»: черновик ждёт там и до «Применить» ничего не меняет (решение владельца 2026-12-08)
function rulesApplied(){return rules.filter(r=>!r._new).map(r=>ruleDraft&&ruleDraft.id===r.id&&ruleDraft.snap?ruleDraft.snap:r)}
function ruleClone(o){return JSON.parse(JSON.stringify(o))}
function ruleNow(){const d=new Date(),p=n=>String(n).padStart(2,"0");return`${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`}
function curRule(){return dcCustom()||rules.find(x=>x.id===rule)||null}
function ruleDraftBegin(){
  const r=curRule();if(!r)return null;
  // Все пути ухода с правила спрашивают про черновик, так что чужого здесь быть
  // не должно; если всё же есть — молча не сбрасываем, а не даём править.
  if(ruleDraft&&ruleDraft.id!==r.id){toast("Сначала применить или сбросить изменения другого правила");return null}
  if(rulePendingIds().has(r.id)){toast("Консоль удалит правило после отсчёта. Изменения не сохранятся");return null}
  if(!ruleDraft)ruleDraft={id:r.id,snap:r._new?null:ruleClone(r)};
  return r;
}
function ruleEdit(fn){
  const c=dcCustom();if(c){fn(c);renderDetCreate();return}
  const r=ruleDraftBegin();if(!r)return;
  fn(r);
  if(r._auto)r.name=ruleAutoName(r);
  treeMatchCache.clear();searchMatchCache.clear();
  // Пока кнопка мыши нажата, экран — после клика (afterPress, js/boot.js): «Работает» срабатывал только со второго раза.
  // Текстовое поле пишет значение при уходе из него (change): Tab в следующее поле ещё не перевёл фокус, а перерисовка
  // заменила бы это поле — первый ввод в «Тема» после «Кому» терялся (проход за человека 2026-12-10). Тогда экран —
  // после перехода фокуса, и фокус с курсором остаются в том же поле новой разметки
  const ev=onEv.now;
  if(ev&&ev.type==="change"&&ev.target?.matches?.("input:not([type=checkbox]):not([type=radio]),textarea")){
    if(!rulePaintWait){rulePaintWait=true;setTimeout(()=>afterPress(rulePaintKeep),0)}
  }else afterPress(rulePaintKeep);
}
let rulePaintWait=false;
// Перерисовка с фокусом: поле с фокусом находится в новой разметке по id или по подписи (aria-label) и номеру среди полей
// с той же подписью
function rulePaintKeep(){
  rulePaintWait=false;
  const a=document.activeElement,main=document.getElementById("main");
  // Только поле ввода: фокус кнопки, которую убрала перерисовка, на соседнюю кнопку с той же подписью не переносится
  const key=a&&main?.contains(a)&&a.matches?.("input,textarea,select")?{id:a.id,lab:a.getAttribute("aria-label"),s:a.selectionStart,e:a.selectionEnd}:null;
  if(key&&!key.id&&key.lab)key.i=[...main.querySelectorAll("[aria-label]")].filter(x=>x.getAttribute("aria-label")===key.lab).indexOf(a);
  paint();cbxRefollow();
  if(!key||a.isConnected)return;
  const m=document.getElementById("main"),n=key.id?document.getElementById(key.id)
    :key.lab?[...(m?.querySelectorAll("[aria-label]")||[])].filter(x=>x.getAttribute("aria-label")===key.lab)[key.i]:null;
  if(!n||!m?.contains(n))return;
  n.focus({preventScroll:true});
  if(typeof key.s==="number")try{n.setSelectionRange(key.s,key.e)}catch{}
}
function ruleRestore(){
  if(!ruleDraft)return;
  const d=ruleDraft,i=rules.findIndex(x=>x.id===d.id);
  ruleDraft=null;
  if(i<0)return;
  if(d.snap){d.snap.order=rules[i].order;if(rules[i].mute)d.snap.mute=rules[i].mute;else delete d.snap.mute;rules[i]=d.snap}   // тишина и порядок — не черновик: сброс их не трогает
  else{                                   // нового правила «до» не было — его просто нет
    rules.splice(i,1);delete ruleFires[d.id];delete ruleHist[d.id];
    ruleUnqueue(d.id);
    if(rule===d.id)ruleSet((rules[Math.min(i,rules.length-1)]||{}).id||"overview");
  }
  treeMatchCache.clear();searchMatchCache.clear();
}
// Нового правила больше нет — ждать его удаления нечему: снимаем из очереди без тоста.
function ruleUnqueue(id){
  pendingDel.forEach((p,k)=>{
    if(!p.rules||!p.rules.includes(id))return;
    p.rules=p.rules.filter(x=>x!==id);p.ids=p.ids.filter(x=>x!=="rule:"+id);
    if(!p.rules.length){clearTimeout(p.timer);pendingDel.delete(k);removeToastAction(k)}
  });
}
function ruleReset(){ruleRestore();paint();toast("Изменения сброшены")}
const RULE_START_NAME={event:"По событию",sched:"По расписанию",manual:"Вручную"};
const RULE_REPEAT=[["skip","пропустить событие"],["restart","остановить текущий запуск и начать заново"],["queue","выполнить после текущего запуска"]];
const RULE_REPEAT_NAME=Object.fromEntries(RULE_REPEAT);
// Что изменилось относительно снимка. Для нового правила «до» — пустое правило
// того же вида, поэтому в плане только то, что человек уже задал.
function ruleDiff(){
  if(!ruleDraft)return[];
  const r=rules.find(x=>x.id===ruleDraft.id);if(!r)return[];
  const isNew=!ruleDraft.snap;
  const s=isNew?{name:"",on:false,watch:false,repeat:"skip",start:r.start,run:{mode:r.start==="manual"?"manual":"always",modes:[]},menu:false,rate:r.rate,within:0,
    sched:null,when:[],cond:[],then:[],owner:r.owner,purpose:"",server:r.server,runAs:r.runAs}:ruleDraft.snap;
  return ruleDiffOf(s,r,isNew);
}
// Сравнение двух состояний правила: a — «было», b — «станет». Им пользуются план черновика
// (ruleDiff) и история версий (сравнение версий, «Сравнить с текущей», «Вернуть эту версию»).
function ruleDiffOf(a,b,isNew){
  const s=a,r=b;
  const rows=[],yn=v=>i18n(v?"Да":"Нет");
  // Сравниваем модель, а не подписи: два «Датчика 0» на разных серверах или
  // реле 1 и реле 2 с одним именем — разные правки, хотя подписи совпадают.
  const J=JSON.stringify;
  const add=(label,a,b,eq)=>{if(eq===undefined?String(a)!==String(b):!eq)rows.push({label:i18n(label),fromT:String(a),toT:String(b)})};
  if(isNew)rows.push({label:i18n("Создание"),fromT:"—",toT:`${i18n("Будет создано правило")} «${r.name}»`});
  else add("Название",s.name,r.name);
  add("Как запускается",i18n(RULE_START_NAME[s.start]),i18n(RULE_START_NAME[r.start]));
  add("Годность действия, с",String(s.validFor??30),String(r.validFor??30));
  add("Состояние",i18n(ruleStateName(s)),i18n(ruleStateName(r)));
  add("Не больше запусков в минуту",s.rate,r.rate);
  add("Событие во время выполнения",i18n(RULE_REPEAT_NAME[s.repeat||"skip"]),i18n(RULE_REPEAT_NAME[r.repeat||"skip"]));
  add("Окно, с",s.within||"—",r.within||"—");
  add("События",i18n(s.whenAny?"любое":"все"),i18n(r.whenAny?"любое":"все"));
  add("Условия",i18n(s.condAny?"любое":"все"),i18n(r.condAny?"любое":"все"));
  add("События запускают правило",yn(s.run.mode!=="manual"),yn(r.run.mode!=="manual"),(s.run.mode==="manual")===(r.run.mode==="manual"));
  add("В меню оператора",yn(s.menu),yn(r.menu),!s.menu===!r.menu);
  add("Может запускаться другими правилами",yn(s.chain!==false),yn(r.chain!==false),(s.chain!==false)===(r.chain!==false));
  add("Расписание",ruleSchedText(s.sched),ruleSchedText(r.sched),J(s.sched||null)===J(r.sched||null));
  const items=(name,so,ro,lab)=>{
    ruleListOps(so,ro,J).forEach(e=>{
      const x=e.i!==undefined?so[e.i]:undefined,y=e.j!==undefined?ro[e.j]:undefined,idx=(e.j!==undefined?e.j:e.i)+1;
      if(e.k==="same")return;
      let a=x?lab(x):"—",b=y?lab(y):"—";
      if(e.k==="move")b=`${i18n("перемещено с позиции")} ${e.i+1} ${i18n("на")} ${e.j+1}`;
      else if(x&&y&&a===b){const ha=ruleItemHint(x,y),hb=ruleItemHint(y,x);if(ha)a+=` (${ha})`;if(hb)b+=` (${hb})`}
      rows.push({label:`${i18n(name)} ${idx}`,fromT:a,toT:b});
    });
  };
  // Область в плане подписана как есть и с пояснением: она живая, состав на сегодня — не навсегда.
  const withNote=(lab,k,it)=>{const n=ruleAreaNotes(it.ref,k(it).devTypes);return lab(it)+(n.length?` — ${n.join("; ")}`:"")};
  items("Событие",s.when,r.when,t=>withNote(triggerLabel,triggerKind,t));
  items("Условие",s.cond||[],r.cond||[],c=>withNote(x=>condLabel(x),condKind,c));
  // «То» — дерево: сравниваем ветку с веткой; путь пункта в подписи — «Шаг 2 › если не пришло › Действие 1».
  // Пункт, который появился или исчез целиком, — одна строка (с числом вложенных), а не по строке на каждое вложенное.
  const strip=it=>{if(!it)return it;const o={...it};ctlBranches(it).forEach(([b])=>delete o[b]);return o};
  const nest=it=>ctlBranches(it).reduce((n,[b])=>n+(it[b]||[]).length,0);
  const stepLab=it=>(it.ctl?ctlKind(it).text(it):withNote(x=>actionLabel(x,{r}),actionKind,it))+(nest(it)?` (${i18n("вложено")} ${nest(it)})`:"");
  const walkThen=(sl,rl,pre,T)=>{
    ruleListOps(sl,rl,x=>J(strip(x))).forEach(e=>{
      const so=e.i!==undefined?sl[e.i]:undefined,ro=e.j!==undefined?rl[e.j]:undefined,idx=e.j!==undefined?e.j:e.i,path=[...pre,idx];
      if(e.k!=="same"){
        let a=so?stepLab(so):"—",b=ro?stepLab(ro):"—";
        if(e.k==="move")b=`${i18n("перемещено с позиции")} ${e.i+1} ${i18n("на")} ${e.j+1}`;
        else if(so&&ro&&a===b){const ha=ruleItemHint(strip(so),strip(ro)),hb=ruleItemHint(strip(ro),strip(so));if(ha)a+=` (${ha})`;if(hb)b+=` (${hb})`}
        rows.push({label:ruleStepPathText(path,T,T,ro||so),fromT:a,toT:b});
      }
      if(so&&ro)[...new Set([...ctlBranches(so),...ctlBranches(ro)].map(x=>x[0]))].forEach(b=>walkThen(so[b]||[],ro[b]||[],[...path,b],r));
    });
  };
  walkThen(s.then||[],r.then||[],[],r);
  add("Владелец",s.owner||"—",r.owner||"—");
  add("Назначение",s.purpose||"—",r.purpose||"—");
  add("Выполняется на сервере",ruleServerName(s.server),ruleServerName(r.server));
  add("Выполняется от имени",ruleRunAsName(s.runAs),ruleRunAsName(r.runAs));
  return rows;
}
// Поля пункта, которыми он отличается от другого, когда подписи не различают:
// сервер устройства, номер реле, архив.
const RULE_FIELD_HINT={port:"номер",pulse_ms:"импульс, мс",minutes:"мин",archive:"архив",n:"пресет",state:"режим",match:"уточнение",
  days:"дни",from:"с",to:"кому",modes:"режимы",sched:"расписание",val:"состояние",sec:"секунды",dur:"сколько",after:"после, с",prio:"приоритет",text:"текст",
  subj:"тема",body:"текст",layout:"раскладка",levels:"уровни",stop:"остановить, когда",def:"без ответа",mon:"монитор",chat:"чат",method:"метод",url:"адрес",rule:"правило",ev:"событие"};
// «Шаг 2 › если не пришло › Действие 1»: путь пункта словами; вид берётся из той версии, где пункт есть.
function ruleStepPathText(path,a,b,last){
  const parts=[];let la=a.then,lb=b.then;
  for(let k=0;k<path.length;k+=2){
    const ia=la&&la[path[k]],ib=lb&&lb[path[k]],has=x=>x&&ctlBranches(x).some(y=>y[0]===path[k+1]);
    const it=k===path.length-1&&last?last:k<path.length-1?(has(ib)?ib:has(ia)?ia:ib||ia):ib||ia;
    parts.push(`${i18n(it&&it.ctl?"Шаг":"Действие")} ${path[k]+1}`);
    if(k<path.length-1){const br=ctlBranches(it).find(x=>x[0]===path[k+1]);parts.push(i18n(br?br[1]:path[k+1]));la=ia&&ia[path[k+1]];lb=ib&&ib[path[k+1]]}
  }
  return parts.join(" › ");
}
// Сопоставление двух списков по содержимому (наибольшая общая подпоследовательность): удаление первого из трёх —
// одна строка, перестановка — «перемещено», а не каскад «было одно, стало другое» по каждой позиции.
function ruleListOps(sl,rl,key){
  const a=sl.map(key),b=rl.map(key),n=a.length,m=b.length;
  const L=Array.from({length:n+1},()=>new Array(m+1).fill(0));
  for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)L[i][j]=a[i]===b[j]?L[i+1][j+1]+1:Math.max(L[i+1][j],L[i][j+1]);
  const same=[],ua=[],ub=[];let i=0,j=0;
  while(i<n&&j<m){if(a[i]===b[j]){same.push([i,j]);i++;j++}else if(L[i+1][j]>=L[i][j+1])ua.push(i++);else ub.push(j++)}
  while(i<n)ua.push(i++);while(j<m)ub.push(j++);
  const moved=[];
  [...ua].forEach(x=>{const y=ub.find(k=>b[k]===a[x]);if(y!==undefined){moved.push([x,y]);ua.splice(ua.indexOf(x),1);ub.splice(ub.indexOf(y),1)}});
  const mod=[];while(ua.length&&ub.length)mod.push([ua.shift(),ub.shift()]);
  const ent=[...same.map(([i,j])=>({i,j,k:"same"})),...moved.map(([i,j])=>({i,j,k:"move"})),...mod.map(([i,j])=>({i,j,k:"mod"})),...ua.map(i=>({i,k:"del"})),...ub.map(j=>({j,k:"add"}))];
  return ent.sort((x,y)=>(x.j!==undefined?x.j:x.i)-(y.j!==undefined?y.j:y.i));
}
function ruleItemHint(it,other){
  const keys=[...new Set([...Object.keys(it),...Object.keys(other)])].filter(k=>!["sub","kind","action","ctl"].includes(k));
  return keys.filter(k=>JSON.stringify(it[k])!==JSON.stringify(other[k])).map(k=>{
    if(k==="ref"){const n=refNode(it.ref);return n?`${i18n("сервер")}: ${serverNameOf(n)}`:(it.ref||"—")}
    const v=it[k];return`${i18n(k==="to"&&it.kind==="time"?"до":RULE_FIELD_HINT[k]||k)} ${v===undefined?"—":typeof v==="object"?JSON.stringify(v):v}`;
  }).join(", ");
}
function ruleDiffLive(){
  if(ruleDraft&&!ruleDiff().length&&ruleDraft.snap)ruleDraft=null;   // всё вернули руками — черновика нет
  return ruleDraft?ruleDiff():[];
}
function ruleFootHtml(){
  const d=ruleDraft&&ruleDraft.id===rule?ruleDiffLive():[];
  if(!d.length)return`<div id="ruleFoot" hidden></div>`;
  return`<div class="main-actions bk-foot card-foot" id="ruleFoot"><span class="sub bk-foot-text">${i18n("Не применено")}: <b>${d.length}</b> ${i18n(plural(d.length,"изменение|изменения|изменений"))} — ${escHtml(d.slice(0,2).map(r=>r.label).join(", "))}${d.length>2?"…":""}</span><span class="tfoot-gap"></span>
    <button type="button" class="btn s" ${onEv("click",["ruleReset"])}>${i18n("Сбросить")}</button>
    <button type="button" class="btn s pri" ${onEv("click",["rulePlan"])}>${i18n("Показать план")} (${d.length})</button></div>`;
}
// «Понимаю, что действие коснётся…» открывает «Применить»
function rpApplyGate(ok){document.getElementById("rpApply").disabled=!ok}
function rulePlan(){
  const d=ruleDiffLive();if(!d.length){toast("Нечего применять");return}
  const r=rules.find(x=>x.id===ruleDraft.id),why=ruleIssues(r),block=why.length&&r.on;
  const live=!!ruleDraft.snap&&ruleDraft.snap.on&&ruleDraft.snap.watch&&r.on&&!r.watch;   // из «Только журнала» в «Работает»
  // Широкое действие (больше RULE_WIDE устройств) предупреждает и просит галочку, если правило будет действовать:
  // действие новое или изменено, либо правило переходит в «Работает». В «Только журнал» и выключенному — не нужно.
  const running=r.on&&!r.watch,toWork=running&&(!ruleDraft.snap||!ruleDraft.snap.on||ruleDraft.snap.watch);
  const wide=running?ruleActs(r).map(({it:a,path})=>({a,path,k:actionKind(a),n:a.ref==="$src"||refBroken(a.ref)?0:refNodes(a.ref,actionKind(a).devTypes).length}))
    .filter(x=>x.n>RULE_WIDE).map(x=>({...x,ch:toWork||!ruleDraft.snap||!ruleActs(ruleDraft.snap).some(y=>JSON.stringify(y.it)===JSON.stringify(x.a))})):[];
  const ask=wide.filter(x=>x.ch),top=ask.reduce((m,x)=>x.n>(m?m.n:0)?x:m,null);
  const rows=d.map((x,i)=>`<tr><td class="bk-num">${i+1}</td><td>${escHtml(x.label)}</td><td class="bk-note">${escHtml(x.fromT)}</td><td><b>${escHtml(x.toT)}</b></td></tr>`).join("");
  openBulkModal(`${i18n("План")}: «${escHtml(r.name)}», ${d.length} ${i18n(plural(d.length,"изменение|изменения|изменений"))}`,
    `<table class="bk-table"><thead><tr><th>#</th><th>${i18n("Параметр")}</th><th>${i18n("Было")}</th><th>${i18n("Станет")}</th></tr></thead><tbody>${rows}</tbody></table>
     ${why.length?`<div class="nt bk-warn">${why.some(x=>/нескольких доменов/.test(x))&&can("getScenarios")?`<button type="button" class="lk lk-act" ${onEv("click",["closeBulkModal"],["ruleOpen","between"])}>${i18n("Сценарий между камерами")}</button> `:""}${lu("triangle-alert")} ${r.on?i18n("Правило с ошибкой нельзя применить включённым. Исправить ошибку или выключить правило"):i18n("В правиле есть ошибка. Консоль применит правило выключенным. Правило не будет работать, пока ошибку не исправят")}: ${why.map(x=>escHtml(i18n(x))).join("; ")}</div>`:""}
     ${live?`<div class="nt bk-warn">${lu("triangle-alert")} ${i18n("С этого момента правило будет выполнять действия")}: ${escHtml(ruleActs(r).map(x=>actionLabel(x.it,{r})).join("; ")||"—")}</div>`:""}
     ${wide.map(x=>`<div class="nt bk-warn" role="alert">${lu("triangle-alert")} ${i18n("Действие")} «${escHtml(actionLabelBare(x.a))}» ${i18n("коснётся")} ${escHtml(ruleCntOf(x.n,x.k.devTypes))}</div>`).join("")}
     ${ask.length?`<label class="rl-opt" style="margin-top:10px"><input type="checkbox" ${onEv("change",["rpApplyGate",block?false:onEv.checked])}><span>${i18n("Понимаю, что действие коснётся")} ${escHtml(ruleCntOf(top.n,top.k.devTypes))}</span></label>`:""}
     <p class="sub" style="margin:10px 0 0">${!ruleDraft.snap?i18n(!r.on?"Правило появится в списке выключенным. Чтобы включить его, открыть карточку правила. Создание можно отменить в течение 10 секунд.":r.watch?"Правило появится в списке в состоянии «Только журнал». Правило не будет выполнять действия. Создание можно отменить в течение 10 секунд.":"Правило появится в списке и сразу начнёт работать. Создание можно отменить в течение 10 секунд."):!r.on?i18n("Консоль сохранит изменения. Правило останется выключенным."):r.watch?i18n("Правило останется в состоянии «Только журнал». Правило не будет выполнять действия."):i18n("После применения правило начнёт работать по новым условиям. Изменение можно отменить в течение 10 секунд.")}</p>`,
    `<button type="button" class="btn" ${onEv("click",["closeBulkModal"])}>${i18n("Назад")}</button><button type="button" class="btn pri" id="rpApply" ${block||ask.length?"disabled":""} ${onEv("click",["closeBulkModal"],["ruleApply"])}>${i18n("Применить")} (${d.length})</button>`,"bbox-wide");
}
function ruleApply(){
  const d=ruleDraft;if(!d)return;
  // Прошлое «Применить» ещё идёт (ответ, привязка расписания, история): нажатие не теряется — консоль выполнит его следом
  if(ruleSaving){ruleApplyNext=true;return}
  const r=rules.find(x=>x.id===d.id);if(!r)return;
  if(rulePendingIds().has(r.id)){toast("Консоль удалит правило после отсчёта. Изменения не сохранятся");return}
  if(r.on&&ruleIssues(r).length){toast("Правило с ошибкой нельзя применить включённым. Исправить ошибку или выключить правило");return}
  const wasNew=!d.snap,snap=d.snap,body=ruleBody(r),fv=d.fromVer&&(ruleHist[r.id]||[]).find(x=>x.v===d.fromVer);
  if(fv)body.historyNote={code:"restore",params:{number:fv.v,edited:ruleDiffOf(fv.snap,r).length>0}};
  // «Применить» — правило целиком: новое — POST, прежнее — PUT с версией. Кэш и экран меняет ответ
  ruleSaving=true;
  (wasNew?API.post("/rules",body):API.put(`/rules/${r.id}`,body,autoVer.get(r.id))).then(async x=>{
    // Пока шёл ответ, могли открыть черновик другого правила: закрыть только свой
    if(ruleDraft===d)ruleDraft=null;
    const tmpId=r.id;
    ruleSave(x,r.id);
    if(wasNew)await schOwnerBind(tmpId,x.id);
    await ruleHistLoad(x.id);
    paint();
    const hv=((ruleHist[x.id]||[]).slice(-1)[0]||{}).v;
    toastAction("rundo:"+x.id+":"+(ruleUndoSeqSet(ruleUndoSeq+1)),`${wasNew?i18n("Правило создано"):i18n("Правило применено")}: «${x.name}»`,i18n("Отменить"),()=>{
      if(ruleDraft&&ruleDraft.id===x.id)ruleDraft=null;
      // «Отменить» — обратный запрос: новое правило удаляется, прежнее получает содержимое «до» (новой версией)
      const back=wasNew?API.post("/objects/delete",{idempotencyKey:opKey(),items:[{id:x.id,version:autoVer.get(x.id)}]}).then(res=>{if(res.done.length){delete ruleFires[x.id];ruleDrop(x.id)}else throw{problem:{code:res.failed[0].code}}})
        :API.put(`/rules/${x.id}`,Object.assign(ruleBody(snap),{historyNote:{code:"undo",params:{number:hv}}}),autoVer.get(x.id)).then(y=>{ruleSave(y);return ruleHistLoad(y.id)});
      back.then(()=>{paint();toast("Изменение отменено")}).catch(e=>toast(problemText(e)));
    },10000);
  }).catch(e=>{toast(problemText(e));paint()}).finally(()=>{ruleSaving=false;if(ruleApplyNext){ruleApplyNext=false;ruleApply()}});
}
let ruleSaving=false,ruleApplyNext=false
// Ушли с правила, не применив правки, — спрашиваем, а не теряем молча.
function ruleLeaveAsk(go,onStay){
  const r=rules.find(x=>x.id===ruleDraft.id),d=ruleDiff();
  askConfirm("Изменения не применены",`<p>${i18n("В правиле")} «${escHtml(r?r.name:"")}» ${i18n("не применено")}: ${d.length} ${i18n(plural(d.length,"изменение|изменения|изменений"))}.</p><ul class="bk-del">${d.slice(0,5).map(x=>`<li>${escHtml(x.label)}: ${escHtml(x.fromT)} → <b>${escHtml(x.toT)}</b></li>`).join("")}</ul>`,
    "",i18n("Сбросить и перейти"),()=>{ruleRestore();go()},{html:true,cancelLabel:"Остаться",onCancel:onStay});
}
// true — переход задержан вопросом; сам переход повторит go(). onStay — если остались.
// leave — уход из «Автоматизации»: черновик правила остаётся, вопроса нет; вернулись — черновик на месте, «не применено»
// (решение владельца макета 2026-12-08). Вопрос — только при переходе к другому правилу: черновик у консоли один.
function ruleGuard(go,onStay,leave){
  if(schGuard(go,onStay))return true;
  if(leave||!ruleDiffLive().length)return false;
  ruleLeaveAsk(go,onStay);return true;
}
// flash — переход по ссылке (поиск, страница режимов, тост), а не клик по дереву.
function ruleOpen(id,flash){
  const r=rules.find(x=>x.id===id);
  const unhide=()=>{if(flash&&r&&!ruleFiltOk(r,ruleFilt))ruleFilt="all"};   // правило, скрытое фильтром, по ссылке не открыть без строки в дереве
  if(id===rule&&app==="rules"){if(flash){unhide();paint();ruleFlashLanding()}return}
  // На правило, у которого сам черновик, спрашивать нечего.
  if(!(ruleDraft&&ruleDraft.id===id)&&ruleGuard(()=>ruleOpen(id,flash),undefined,ruleSpecial(id)))return;
  unhide();
  if(id!==rule){ruleTabSet(ruleTraceKeep?"runs":"cfg");if(ruleTraceKeep)ruleTraceKeep=false;else ruleTraceFilt="all"}   // вкладка и фильтр трассы — не чужие; переход к запускам — на «Запуски»
  ruleSet(id);tabSet("gen");paint();
  if(flash)ruleFlashLanding();
}
// Переход к устройству из правила: «Оборудование» открывается с подсветкой, как
// и любая другая ссылка.
function ruleGoDevice(id,t){
  if(dcCustom())dcMin();
  if(ruleGuard(()=>ruleGoDevice(id,t),undefined,true))return;
  if(!setApp("hw"))return;
  hwJumpFlashSet(true);pick(id);hwJumpFlashSet(false);
  if(t&&sel===id&&tabsFor(find(id)?.n).some(([k])=>k===t)){tabGo(t);paint()}
  // «Доступ» камеры считает людей по данным «Прав»: их ещё не загружали — загрузить и перерисовать (третий проход
  // 2026-12-10: «Видят 0 из 0 пользователей», пока «Права» не открывали)
  if(t==="acc"&&!accShown)accLoad().then(()=>{if(app==="hw")paint()});
}

// ── Создание ──
const RULE_STARTS=[
  ["event","По событию","Правило запускается, когда в системе происходит событие. Примеры: дверь открылась, камера видит движение, поток камеры оборвался."],
  ["sched","По расписанию","Правило запускается в заданные дни и время."],
  ["manual","Вручную","Правило запускается только кнопкой. Оператор нажимает кнопку в своём меню, пользователь консоли — в консоли."]];
// Шаблоны оставляют устройства пустыми: их выбирают в карточке, где видно, что подходит.
// Шаблоны на событиях, которых нет в системе, скрыты (ruleTplDeclared): появляются, когда сервер их объявит в /kinds
// Ночные шаблоны: условие «Время» по расписанию «Ночь»; нет такого — без расписания, карточка попросит его выбрать
function tplNightCond(){const n=SCHEDS.find(x=>!x.builtin&&!x.own&&x.name==="Ночь");return{kind:"time",sched:n?n.id:""}}
// Вложение «кадр» — если система объявила поле attach у письма
const tplAttach=()=>ruleRefField(actionKind({sub:"ntf",action:"email"}),"attach")===null?{}:{attach:"snapshot"};
const RULE_TPL=[
  // Охрана
  {id:"mrec",start:"event",grp:"Охрана и реагирование",name:"Движение — запись",sub:"Камера записывает видео, пока есть движение, и ещё 10 секунд после движения",
   make:()=>({when:[{sub:"det",kind:"motion",ref:"",match:{}}],then:[{sub:"rec",action:"record",ref:"$src",dur:"event",after:10}]})},
  {id:"door",start:"event",grp:"Охрана и реагирование",name:"Дверь открыта ночью — сирена",sub:"Ночью сработал вход датчика. Реле включает сирену на 5 секунд",
   make:()=>({cond:[tplNightCond()],when:[{sub:"vms",kind:"io.input",ref:"",match:{value:"active"}}],
              then:[{sub:"vms",action:"output",ref:"",state:"pulse",pulse_ms:5000}]})},
  {id:"night",start:"event",grp:"Охрана и реагирование",name:"Движение ночью — запись и реле",sub:"Камера, которая видит движение, записывает видео 10 минут. Реле срабатывает. Правило действует только ночью",
   make:()=>({cond:[tplNightCond()],when:[{sub:"det",kind:"motion",ref:"",match:{}}],
              then:[{sub:"rec",action:"record",ref:"$src",minutes:10},{sub:"vms",action:"output",ref:"",state:"pulse",pulse_ms:1000}]})},
  {id:"line",start:"event",grp:"Охрана и реагирование",name:"Пересечение линии — тревога",sub:"Камера создаёт тревогу с высоким приоритетом. Видео камеры появляется на видеостене",
   make:()=>({when:[{sub:"det",kind:"linecross",ref:"",match:{}}],then:[{sub:"alarm",action:"alarm",ref:"$src",prio:"high"},{sub:"client",action:"wall",ref:"$src",mon:"Монитор 1"}]})},
  {id:"plate",start:"event",grp:"Охрана и реагирование",name:"Номер в списке — открыть шлагбаум",sub:"Номер есть в списке. Реле открывает шлагбаум на 3 секунды",
   make:()=>({when:[{sub:"unit",kind:"plate.list",ref:"",match:{presence:"yes"}}],then:[{sub:"vms",action:"output",ref:"",state:"pulse",pulse_ms:3000}]})},
  {id:"face",start:"event",grp:"Охрана и реагирование",name:"Лицо в списке — тревога",sub:"Камера узнала лицо из списка. Камера создаёт тревогу с высоким приоритетом",
   make:()=>({when:[{sub:"unit",kind:"face.list",ref:"",match:{presence:"yes"}}],then:[{sub:"alarm",action:"alarm",ref:"$src",prio:"high"}]})},
  {id:"aclose",start:"event",grp:"Охрана и реагирование",name:"Тревога обработана — камера в исходный пресет",sub:"Оператор обработал тревогу. Поворотная камера возвращается в пресет",
   make:()=>({when:[{sub:"unit",kind:"alarm.closed",ref:"",match:{}}],then:[{sub:"vms",action:"preset",ref:"$src",n:""}]})},
  {id:"aconf",start:"event",grp:"Охрана и реагирование",name:"Тревога подтверждена — письмо",sub:"Оператор подтвердил тревогу. Сервер отправляет письмо с кадром ответственному сотруднику",
   make:()=>({when:[{sub:"unit",kind:"alarm.confirmed",ref:"",match:{}}],then:[{sub:"ntf",action:"email",to:"",subj:"Подтверждена тревога: {камера}",...tplAttach()}]})},
  {id:"ptzml",start:"event",grp:"Охрана и реагирование",name:"Поворотная камера в пресете — письмо",sub:"Поворотная камера пришла в пресет. Сервер отправляет письмо. Выбрать камеры и, если нужно, пресет",
   make:()=>({when:[{sub:"unit",kind:"ptz.moved",ref:"",match:{}}],then:[{sub:"ntf",action:"email",to:"",subj:"Камера в пресете: {камера}"}]})},
  {id:"schrec",start:"event",grp:"Охрана и реагирование",name:"Начало расписания — запись",sub:"Когда начинается расписание, камера записывает видео 15 минут. Выберите расписание (например, «Ночь»), сервер и камеру. Если расписание не выбрать, правило сработает в начале любого расписания",
   make:()=>({when:[{sub:"unit",kind:"sched.edge",ref:"",match:{edge:"start"}}],then:[{sub:"rec",action:"record",ref:"",minutes:15}]})},
  // Состояние системы
  {id:"lost",start:"event",grp:"Состояние системы",name:"Обрыв потока — писать соседнюю",sub:"Если поток одной камеры оборвался, другая камера записывает видео 15 минут",
   make:()=>({when:[{sub:"vms",kind:"silent",ref:"",match:{}}],
              then:[{sub:"rec",action:"record",ref:"",minutes:15}]})},
  {id:"off",start:"event",grp:"Состояние системы",name:"Камера не на связи — письмо",sub:"Если связь не вернулась за 5 минут, сервер отправляет письмо администратору",
   make:()=>({when:[{sub:"unit",kind:"device.lost",ref:"",match:{}}],then:[{ctl:"waitev",ev:{sub:"unit",kind:"device.restored",ref:"$src",match:{}},sec:300,yes:[],no:[{sub:"ntf",action:"email",to:"",subj:"Нет связи с камерой: {камера}"}]}]})},
  {id:"tamp",start:"event",grp:"Состояние системы",name:"Камеру закрыли или сдвинули — письмо",sub:"Сервер отправляет письмо администратору",
   make:()=>({when:[{sub:"unit",kind:"tamper",ref:"",match:{}}],then:[{sub:"ntf",action:"email",to:"",subj:"Камера закрыта или сдвинута: {камера}",...tplAttach()}]})},
  {id:"vol",start:"event",grp:"Состояние системы",name:"Ошибка архива — письмо",sub:"У тома архива ошибка. Сервер отправляет письмо администратору",
   make:()=>({when:[{sub:"unit",kind:"volume.error",ref:"",match:{}}],then:[{sub:"ntf",action:"email",to:"",subj:"Ошибка тома архива"}]})},
  // Тревога об ошибке тома — на выбранной камере: тревога в консоли бывает только от камеры (решение владельца g2, 2026-12-10)
  {id:"volal",start:"event",grp:"Состояние системы",name:"Ошибка тома — тревога",sub:"У тома хранилища ошибка. Оператор видит тревогу на выбранной камере. Выбрать хранилище и камеру",
   make:()=>({when:[{sub:"unit",kind:"volume.error",ref:"",match:{}}],then:[{sub:"alarm",action:"alarm",ref:"",prio:"high"}]})},
  {id:"srv",start:"event",grp:"Состояние системы",name:"Сервер не на связи — письмо",sub:"Сервер отправляет письмо администратору",
   make:()=>({when:[{sub:"unit",kind:"server.down",ref:"",match:{}}],then:[{sub:"ntf",action:"email",to:"",subj:"Нет связи с сервером"}]})},
  {id:"norec",start:"sched",name:"Нет записи: письмо",sub:"Каждый час сервер проверяет архив камеры. Если записи нет, сервер отправляет письмо",
   make:()=>({sched:{days:[1,2,3,4,5,6,7],at:"10:00",every:60},then:[{ctl:"check",what:"record",ref:"",depth:3600,yes:[{ctl:"abort"}],no:[{sub:"ntf",action:"email",to:"",subj:"Нет записи: {камера}"}]}]})},
  // Репликация со встроенных хранилищ (контракт 0.6.0: команда replicate, событие камеры «связь восстановлена»)
  {id:"rgap",start:"event",grp:"Репликация со встроенного хранилища",name:"Связь вернулась: забрать пропуски с карты",sub:"Когда связь вернётся, сервер заберёт с SD-карты камеры или с диска регистратора минуты, которых нет в архиве",
   make:()=>({when:[{sub:"unit",kind:"device.restored",ref:"",match:{}}],then:[{sub:"rec",action:"replicate",ref:"$src",period:"offline"}]})},
  {id:"revt",start:"event",grp:"Репликация со встроенного хранилища",name:"Движение: забрать фрагмент с карты",sub:"Сервер забирает с карты запись движения: 10 секунд до движения и 30 секунд после его конца",
   make:()=>({when:[{sub:"det",kind:"motion",ref:"",match:{}}],then:[{sub:"rec",action:"replicate",ref:"$src",period:"event",beforeSec:10,after:30}]})},
  {id:"rsch",start:"sched",name:"Ночью забрать записи с карт",sub:"Каждый день в 01:00 сервер забирает с карт всё, чего нет в архиве",
   make:()=>({sched:{days:[1,2,3,4,5,6,7],at:"01:00",every:1440},then:[{sub:"rec",action:"replicate",ref:"",period:"whole"}]})},
  {id:"test",start:"sched",name:"Проверка реле раз в неделю",sub:"Каждый понедельник в 10:00 реле срабатывает на 1 секунду",
   make:()=>({sched:{days:[1],at:"10:00"},then:[{sub:"vms",action:"output",ref:"",state:"pulse",pulse_ms:1000}]})},
  {id:"gate",start:"manual",name:"Открыть шлагбаум",sub:"Кнопка в меню оператора включает реле на 3 секунды",
   make:()=>({menu:true,then:[{sub:"vms",action:"output",ref:"",state:"pulse",pulse_ms:3000}]})},
  // Пункт F112: копия удержанных записей до перезаписи кольцом — как макрос Axxon One «Cycle rules» с репликацией «On demand»
  {id:"rheld",start:"sched",grp:"Защита записей",name:"Копировать удержанные записи",sub:"Каждые 10 минут сервер проверяет самые старые записи хранилища. Удержанные отрезки сервер копирует в другое хранилище до того, как запись по кольцу их сотрёт",
   make:()=>({sched:{days:[1,2,3,4,5,6,7],at:"00:00",every:10,rnd:true},then:[{sub:"unit",action:"replicateFrom",ref:"",args:{sourceId:"",heldOnly:true,depthSec:600}}]})},
  // Полная копия «архив → архив» по расписанию: тот же шаг replicateFrom без heldOnly и без периода — сервер забирает то, что ещё не забрал
  {id:"rarch",start:"sched",grp:"Защита записей",name:"Ночью копировать записи в другое хранилище",sub:"Каждый день в 02:00 сервер забирает из хранилища-источника записи, которых ещё нет в другом хранилище",
   make:()=>({sched:{days:[1,2,3,4,5,6,7],at:"02:00"},then:[{sub:"unit",action:"replicateFrom",ref:"",args:{sourceId:""}}]})}];
// Шаблон с тем, чего система не объявила, не предлагается
function ruleTplDeclared(t){
  const b=t.make();
  if(b.sched&&b.sched.every&&!ruleFeat("every"))return false;
  // Поиск без triggerKind: тот заводит незнакомому виду запись. У вида из описания шаблон не задаёт уточнений, которых вид не объявил
  const trig=x=>{const k=TRIGGER_KINDS.find(y=>y.sub===x.sub&&y.kind===x.kind);
    return!!k&&trigDeclared(k)&&(!k.gen||Object.keys(x.match||{}).every(f=>k.match.some(m=>m.id===f)))&&(x.ref!=="$src"||srcDeclared())};
  const step=x=>(x.ctl?ctlDeclared(ctlKind(x))&&(!x.ev||trig(x.ev))&&(x.yes||[]).every(step)&&(x.no||[]).every(step):actDeclared(actionKind(x)))&&(x.ref!=="$src"||srcDeclared());
  return(b.when||[]).every(trig)&&(b.cond||[]).every(x=>condDeclared(condKind(x)))&&(b.then||[]).every(step);
}
let rnw={start:"event",tpl:"",preset:null};
function rnwSet(v){return rnw=v}
// preset.tpl — шаблон уже выбран: мастер открывается на шаге шаблонов («Создать правило репликации»).
// preset — {start, when, then}: точки входа из других разделов приносят готовое
// событие или действие, и шаблон тогда не обязателен.
function ruleNewStartDef(){return(RULE_STARTS.find(([id])=>startDeclared(id))||RULE_STARTS[0])[0]}
function ruleNewOpen(preset){
  // Без готового события — продолжаем незавершённое; с ним — спрашиваем: это другое правило
  wzStart("rule",()=>{
    const tpl=(preset&&preset.tpl)||"";
    rnw={step:tpl?1:0,start:(preset&&preset.start)||ruleNewStartDef(),tpl,reveal:!!tpl,back:(preset&&preset.back)||null,preset:preset&&(preset.when||preset.then)?preset:null};
    ruleNewRender();
  },()=>!preset);
}
function ruleNewSet(k,v){rnw[k]=v;if(k==="start"){rnw.tpl="";rnw.q=""}ruleNewRender()}
// Карточки шаблонов: то же правило длинного списка, что у <select> (CBX_MIN). «С нуля» остаётся всегда: это выход из поиска
// Набор — после паузы (typeLater), как остальные фильтры длинных списков: запрос пишется сразу, карточки — по таймеру
function ruleTplType(v){rnw.q=v;typeLater("rnwTpl",()=>ruleTplFilter(rnw.q),!String(v||"").trim())}
function ruleTplFilter(v){
  rnw.q=v;
  const host=document.querySelector("#bmodal [data-rnw]");if(!host)return;
  let shown=0,g=null,gn=0;
  const closeG=()=>{if(g)g.hidden=!gn};
  [...host.children].forEach(el=>{
    if(el.classList.contains("rl-tpl-g")){closeG();g=el;gn=0;return}
    if(!el.dataset.tpl)return;
    const on=matchesText(v.trim(),el.textContent);
    el.hidden=!on;if(on){gn++;shown++}
  });
  closeG();
  const no=host.querySelector(".rl-tpl-none");if(no)no.hidden=shown>0;
}
function ruleNewRender(){
  const starts=RULE_STARTS.filter(([id])=>startDeclared(id)).map(([id,t,sub])=>`<label class="rl-opt ${rnw.start===id?"on":""}"><input type="radio" name="rnwStart" ${rnw.start===id?"checked":""} ${onEv("change",["ruleNewSet","start",`${id}`])}><span><b>${i18n(t)}</b><small>${i18n(sub)}</small></span></label>`).join("");
  let tplGrp="";
  const tpls=[{id:"",name:"С нуля",sub:"Пустое правило. Событие и действие нужно выбрать самому"},...RULE_TPL.filter(t=>t.start===rnw.start&&ruleTplDeclared(t))]
    .map(t=>`${t.grp&&t.grp!==tplGrp?`<div class="rl-tpl-g">${i18n(tplGrp=t.grp)}</div>`:""}<label class="rl-opt ${rnw.tpl===t.id?"on":""}" ${t.id?`data-tpl="${t.id}"`:""}><input type="radio" name="rnwTpl" ${rnw.tpl===t.id?"checked":""} ${onEv("change",["ruleNewSet","tpl",`${t.id}`])}><span><b>${i18n(t.name)}</b><small>${i18n(t.sub)}</small></span></label>`).join("");
  const tplCount=RULE_TPL.filter(t=>t.start===rnw.start&&ruleTplDeclared(t)).length;
  const m=ruleNewMerge();
  const pre=rnw.preset?`<div class="nt">${rnw.preset.note?escHtml(i18n(rnw.preset.note))+" ":""}${m.notes.map(x=>escHtml(x)).join("; ")}</div>`:"";
  const steps=RULE_NEW_STEPS,last=rnw.step===steps.length-1,st=steps[rnw.step];
  const startName=(RULE_STARTS.find(([id])=>id===rnw.start)||[])[1]||"";
  const tplName=rnw.tpl?RULE_TPL.find(x=>x.id===rnw.tpl)?.name:"С нуля";
  wzPaintBm("rule",st.k,st.k==="tpl"?"l wz-rule":"m wz-rule",i18n("Новое правило"),wzBarHtml(steps,rnw.step,()=>true,["ruleNewGo"]),
    st.k==="start"?`${pre}<div class="rl-opts" data-rnw>${starts}</div>`
      :`${pre}<div class="rch-two"><div>${tplCount>=CBX_MIN?`<input type="text" class="rl-tpl-q" placeholder="${i18n("Найти шаблон…")}" aria-label="${i18n("Найти шаблон")}" autocomplete="off" value="${escHtml(rnw.q||"")}" ${onEv("input",["ruleTplType",onEv.value])}>`:""}<div class="rl-opts rl-opts-2" data-rnw>${tpls}<p class="sub rl-tpl-none" hidden>${i18n("Ничего не найдено")}</p></div></div>${rsTplHtml(rnw.start,rnw.tpl,m)}</div>
     <p class="sub">${i18n("Правило появится в списке после «Применить» и сразу начнёт работать. Чтобы правило не работало сразу, выбрать в карточке «Выключено» или «Только журнал».")}</p>`,
    wzFootHtml({cancel:["wzCancel","rule"],sum:[i18n(startName),rnw.step?i18n(tplName):""].filter(Boolean).join(" · "),back:rnw.step?(rnw.back?["wzCancel","rule"]:["ruleNewGo",0]):null,next:{label:i18n(last?"Создать правило":"Далее"),on:last?["ruleNewCreate"]:["ruleNewGo",1]}}));
  if(rnw.q&&st.k==="tpl"&&tplCount>=CBX_MIN)ruleTplFilter(rnw.q);
  // Мастер открыт с готовым шаблоном — прокрутить к нему, иначе выбор скрыт под прокруткой
  if(rnw.reveal&&st.k==="tpl"){rnw.reveal=false;setTimeout(()=>document.querySelector("#bmBody .rl-opt.on")?.scrollIntoView({block:"center",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"}),320)}
}
function ruleNewReturn(b){if(!find(b.id)||!setApp("hw"))return;hwJumpFlashSet(true);pick(b.id,{tab:b.tab});hwJumpFlashSet(false)}
const RULE_NEW_STEPS=[{k:"start",t:"Как запускается"},{k:"tpl",t:"С чего начать"}];
function ruleNewGo(i){rnw.step=+i;ruleNewRender()}
// Монотонный счётчик: номер правила не переиспользуется, даже если прежнее удалено
// или ждёт удаления — иначе отложенное удаление заденет новое правило.
let ruleSeq=0;
function ruleNewId(){
  ruleSeq=Math.max(ruleSeq,...rules.map(r=>+(/^r(\d+)$/.exec(r.id)||[0,0])[1]))+1;
  return"r"+ruleSeq;
}
// События и действия берутся из шаблона, а устройство из предустановки подставляется
// в первый пункт того же типа без устройства; нет такого — пункт добавляется.
function ruleNewMerge(){
  const t=RULE_TPL.find(x=>x.id===rnw.tpl),b=t?t.make():{},p=rnw.preset||{},st=rnw.start;
  const when=st==="event"?ruleClone(b.when||[]):[],then=ruleClone(b.then||[]),notes=[];
  const put=(list,pt,kindOf,word)=>{
    const kd=kindOf(pt),i=list.findIndex(x=>{if(x.ctl)return false;const k=kindOf(x);
      return pt.ref?(!x.ref&&k.devTypes.some(d=>kd.devTypes.includes(d))):(k===kd)});
    const lab=word==="событие"?triggerLabel(pt):actionLabel(pt);
    if(i>=0){
      if(pt.ref){list[i].ref=pt.ref;notes.push(`«${refName(pt.ref)}» ${i18n("подставлено в")} ${i18n(word)} ${i+1}`)}
      else if(!pt.argsNote)notes.push(`${i18n("подходит")} ${i18n(word)} ${i+1}`);
      // Параметры команды из предустановки (источник копии удержанных, F112) — поверх параметров шаблона
      if(pt.args){list[i].args=Object.assign({},list[i].args||{},pt.args);if(pt.argsNote)notes.push(pt.argsNote)}
    }else{const c=ruleClone(pt);delete c.argsNote;list.push(c);notes.push(`${i18n(word)} «${lab}» ${i18n("добавлено")} ${i18n("как")} ${list.length}-е`)}
  };
  if(st==="event")(p.when||[]).forEach(pt=>put(when,pt,triggerKind,"событие"));
  else if((p.when||[]).length)notes.push(i18n("событие подходит только для правила по событию. Консоль не добавила событие"));
  (p.then||[]).forEach(pt=>put(then,pt,actionKind,"действие"));
  return{t,b,when,then,notes};
}
function ruleNewCreate(){
  if(ruleDiffLive().length){wzClose("rule");ruleLeaveAsk(ruleNewCreate);return}
  wzDrop("rule");
  ruleDraft=null;
  const{t,b,when,then}=ruleNewMerge(),st=rnw.start,now=ruleNow();
  const r={id:ruleNewId(),name:"",on:true,watch:false,repeat:"skip",start:st,
    run:{mode:st==="manual"?"manual":"always",modes:[]},cond:ruleClone(b.cond||[]),menu:!!b.menu,rate:6,within:0,
    sched:st==="sched"?(b.sched||{days:[1],at:"10:00"}):null,
    when,then,
    owner:ACC_ME,purpose:"",created:{by:ACC_ME,at:now},changed:{by:ACC_ME,at:now},server:(servers[0]||{}).id||"",runAs:"system",_new:true,_auto:!t};
  if(r.when.length>1)r.within=30;
  r.name=t?t.name:ruleAutoName(r);        // шаблон задаёт стартовое имя, автоимя — только «с нуля»
  r.chain=true;r.order=Math.max(0,...rules.map(ruleOrd))+1;
  rules.push(r);ruleFires[r.id]=[];
  ruleDraft={id:r.id,snap:null};
  treeMatchCache.clear();searchMatchCache.clear();
  if(!ruleFiltOk(r,ruleFilt))ruleFilt="all";
  closeBulkModal();
  ruleSet(r.id);ruleTabSet("cfg");tabSet("gen");paint();
  ruleFlashNew();
}
// Правило открыто не кликом по дереву, а ссылкой или действием (новое, копия,
// переход из «Оборудования») — подсвечиваем, куда попали: заголовок и строку
// дерева, дерево прокручивается к строке.
function ruleFlashLanding(){
  setTimeout(()=>{
    const els=[".hd h1",".hd .tabs .tab.on","#tree .n.on"].map(q=>document.querySelector(q)).filter(Boolean);
    document.querySelector("#tree .n.on")?.scrollIntoView({block:"nearest"});
    if(els.length)accFlash(()=>els,true);
  },40);
}
function ruleFlashNew(){ruleFlashLanding()}

// ── Выбор устройств и областей ──
// Основной путь — не список камер с мультивыбором, а область: домен, сервер, папка. Отдельные
// устройства — запасной путь (поиск), исключения — из раскрытого состава. Область живая (новые
// устройства войдут сами), отдельное устройство и исключение фиксированы: окно говорит об этом прямо.
// Окно — колонка: поиск и итог закреплены, прокручивается один средний блок (дерево, устройства, состав).
// Шире этого действие — уже не «пара камер»: окно выбора предупреждает, план просит подтверждения.
const RULE_WIDE=20;
function ruleSrvName(n){const s=servers.find(x=>x.id===ruleDevSrv(n));return s?locName(s):i18n("без сервера")}
// Сколько из устройств недоступно: без связи и выключены (в том числе правилом) — разные причины, разные «что делать».
function ruleDownSplit(nodes,keep){
  let off=0,dis=0;
  nodes.forEach(n=>{
    if(ruleAncestors(n).some(x=>x.online===false))off++;
    else if(ruleDevDown(n,keep))dis++;
  });
  return{off,dis,text:[off?`${i18n("без связи")}: ${off}`:"",dis?`${i18n("выключены")}: ${dis}`:""].filter(Boolean).join(", ")};
}
// Что значит «выключены: N» (проход за человека 2026-12-10: число без пояснения)
function ruleDisNote(split){return split.dis?`<p class="sub rl-dis-nt">${i18n("Выключенное устройство не отправляет события и не выполняет команды. Чтобы включить устройство, открыть «Оборудование».")}</p>`:""}
let rulePk=null;   // {slot,i,dt,src,toks,ex,shut,all,focus,warned}: что выбираем и состояние окна
// Пункт, в который выбирают устройство: when — событие, cond — условие (i — номер), then — действие, wev — событие
// шага «Ждать событие» (i — путь пункта строкой).
function ruleSlotItemOf(r,slot,i){
  if(slot==="eev"){const[ps,j]=String(i).split("#");return((ruleThenAt(r,ps)||{}).endEvents||[])[+j]}
  return slot==="then"?ruleThenAt(r,i):slot==="wev"?(ruleThenAt(r,i)||{}).ev:(slot==="cond"?r.cond||[]:r.when)[+i];
}
function ruleSlotItem(slot,i){const r=curRule();return r?ruleSlotItemOf(r,slot,i)||null:null}
function ruleSlotKind(slot,it){if(slot==="eev"){const k=TRIGGER_KINDS.find(x=>x.kind===it.event);return{devTypes:k?k.devTypes:RULE_DEV_ANY}}if(it&&it.ctl==="check")return{devTypes:it.what==="online"?["camera","sensor","acfa_sensor","relay"]:["camera"]};return slot==="when"||slot==="wev"?triggerKind(it):slot==="cond"?condKind(it):actionKind(it)}
// Что выбирают в поле: камеру, датчик или реле — подпись говорит об этом прямо.
function ruleRefNoun(devTypes){
  return devTypes.length&&devTypes.every(t=>t==="archive"||t==="storage")?"хранилище":devTypes.includes("camera")?"камеру":devTypes.includes("relay")?"реле":devTypes.some(t=>/sensor/.test(t))?"датчик":devTypes.length&&devTypes.every(t=>t==="server")?"сервер":"устройство";
}
// У событий копирования записей хранилище события — то, куда сервер копирует записи; источник — отдельное поле
// «Хранилище-источник» (проход за человека 2026-12-10: «неясно, приёмник или источник»)
function rulePickTitle(slot,it){
  const k=ruleSlotKind(slot,it);
  if(/^replication\./.test(k.kind||""))return i18n("Выбрать хранилище, куда сервер копирует записи");
  return`${i18n("Выбрать")} ${i18n(ruleRefNoun(k.devTypes))}`;
}
// Домены, которые показывает окно: при «Все домены» в шапке — все, иначе домен правила.
function rulePkDomains(){
  const r=curRule();
  return domainFilter?[domainOf(r&&r.server)||domains.find(d=>d.id===domainFilter)].filter(Boolean):domains;
}
// Область есть в дереве окна (её домен показан)? Скрытая и битая область видна только чипом.
function rulePkShown(tok){
  if(refTokBroken(tok))return false;
  const k=tok.split(":")[0],v=tok.slice(k.length+1),ids=new Set(rulePkDomains().map(d=>d.id));
  if(k==="domain")return ids.has(v);
  if(k==="server")return rulePkDomains().some(d=>(d.servers||[]).some(s=>s.id===v));
  if(k==="archive"){const a=arch.find(x=>x.id===v);return!!a&&ids.has(ruleDevDom(a))}
  return ids.has(folderDomain(v));
}
// Область уже входит в другую выбранную: сервер и папка домена — в домен, вложенная папка — в родительскую,
// хранилище — в домен или в выбранные области, где уже все его тома (сервер хранилища)
function rulePkArchInc(a){
  const pk=rulePk,tok="archive:"+a.id;
  const vols=ruleTokNodes(tok,pk.dt);if(!vols.length)return false;
  const cov=new Set();pk.toks.filter(t=>t!==tok&&refIsArea(t)).forEach(t=>ruleTokNodes(t,pk.dt).forEach(n=>{if(!pk.ex.has(n.id))cov.add(n.id)}));
  return vols.every(v=>cov.has(v.id));   // домен — тоже выбранная область: исключённый том хранилище из «уже входит» выводит
}
function rulePkAreaInc(tok){
  const toks=rulePk.toks,k=tok.split(":")[0],v=tok.slice(k.length+1);
  if(k==="domain")return false;
  if(k==="archive"){const a=arch.find(x=>x.id===v);return!!a&&rulePkArchInc(a)}
  if(k==="server"){const d=domainOf(v);return!!d&&toks.includes("domain:"+d.id)}
  if(toks.includes("domain:"+folderDomain(v)))return true;
  return folderPath(v).slice(0,-1).some(f=>toks.includes("folder:"+f.id));
}
function rulePickRef(slot,i){
  const it=ruleSlotItem(slot,i);if(!it)return;
  const dt0=ruleSlotKind(slot,it).devTypes,edge=ruleEdgeOnly(slot,it),dt=[...dt0,...edge?["@edge"]:[]],{inc,ex}=refParts(it.ref==="$src"?"":it.ref);
  if(edge){if(edgeLoad?.failed)edgeLoadSet(null);edgeLoadAll()}       // неудачная загрузка — новая попытка при новом открытии
  const shut=new Set(),doms=rulePkDomains();
  doms.forEach((d,k)=>{if(k>0)shut.add("dom:"+d.id)});                    // раскрыт первый домен, остальные — по клику
  walkFolders(f=>{if((f.folders||[]).length)shut.add("fol:"+f.id)});       // вложенные папки свёрнуты
  inc.forEach(t=>{const n=!refIsArea(t)&&!refTokBroken(t)?ruleNodeById(t):null;if(n)shut.delete("dom:"+ruleDevDom(n))});  // домен выбранного устройства раскрыт
  // Одиночная битая ссылка заменяется выбором: битый элемент в окно не берём. В наборе он остаётся чипом.
  const single=!(it.ref||"").startsWith("set:");
  rulePk={slot,i,dt,single:slot==="eev",src:it.ref==="$src",toks:single?inc.filter(t=>!refTokBroken(t)):inc,ex:new Set(ex),shut,open:rulePkOpenOf(inc),all:false,focus:"",warned:false};
  openBulkModal(`${i18n("Выбрать")}: ${i18n(ruleNounOf(dt)[5])}`,
    `<div class="rl-pkw" ${onEv("keydown",["rulePkWinKey",onEv.event])}>
      ${edge?`<p class="sub rl-pk-edge" id="rpEdge"></p>`:""}${dt.includes("@ptz")?`<p class="sub rl-pk-edge">${i18n("Окно показывает только поворотные камеры: события PTZ приходят только от них. Числа в окне тоже считают только поворотные камеры.")}</p>`:""}
      <div class="rl-pq-row"><input type="text" id="rpQ" class="rl-pq" placeholder="${i18n(rulePkSrvDt(dt)?"Имя сервера или его камеры…":"Область, название, тип или сервер…")}" aria-label="${i18n("Поиск областей и устройств")}" autocomplete="off" ${onEv("input",["rulePickType"])}>${rulePkFoldBtn()}</div>
      <div id="rpList" class="rl-pl" ${onEv("keydown",["rulePkKey",onEv.event])}></div>
      <div id="rpSum" class="rl-sum"></div>
    </div>`,
    `<button type="button" class="btn" ${onEv("click",["closeBulkModal"])}>${i18n("Отменить")}</button><button type="button" class="btn pri" id="rpOk" ${onEv("click",["rulePickDone"])}>${i18n("Готово")}</button>`,"bbox-wide bbox-pick");
  rulePickList();
  // Фокус — сразу: ввод сразу после щелчка по кнопке шёл в кнопку и терялся (проход за человека 2026-12-10).
  // Повтор после кадра — если окно ещё проявляется
  document.getElementById("rpQ")?.focus();
  setTimeout(()=>{const q=document.getElementById("rpQ");if(q&&document.activeElement!==q&&!q.closest("#bmodal")?.contains(document.activeElement))q.focus()},40);
}
// Что показывает окно для репликации. Область в правиле остаётся целой: камеры без хранилища в ней есть,
// но сервер с них ничего не забирает
function rulePkEdgeNote(){
  if(!edgeLoad?.done)return i18n("Консоль загружает встроенные хранилища…");
  if(edgeLoad.failed)return i18n("Консоль не смогла загрузить встроенные хранилища. Закрыть окно и открыть его снова.");
  return i18n("Окно показывает только камеры со встроенным хранилищем: с картой памяти или с диском регистратора. Если выбрать область, правило получит все камеры области. Сервер забирает записи только с камер, у которых есть встроенное хранилище.");
}
function rulePkWinKey(e){if(e.key==="Escape"){e.stopPropagation();closeBulkModal()}}
// Устройства, уже входящие в выбранные области (без отдельных и без исключений).
function rulePkAreaCover(){
  const pk=rulePk,ids=new Set();
  pk.toks.filter(refIsArea).forEach(t=>ruleTokNodes(t,pk.dt).forEach(n=>ids.add(n.id)));
  return ids;
}
// Часть устройств области выбрана (F270): отдельные устройства и вложенные области (сервер, папка, хранилище домена) —
// «Выбрано N из M». Нет таких — null (проход за человека 2026-12-10: подобласти отметку не давали)
function rulePkPartial(tok){
  const pk=rulePk,sel=pk.toks.filter(t=>t&&t!==tok&&!t.startsWith("gone:")&&t!=="$src");
  if(!sel.length)return null;
  const ids=ruleMemo("ids|"+tok+"|"+pk.dt.join(),()=>new Set(ruleTokNodes(tok,pk.dt).map(n=>n.id)));
  const got=new Set();
  sel.forEach(t=>(refIsArea(t)?ruleTokNodes(t,pk.dt).map(n=>n.id):[t]).forEach(id=>{if(ids.has(id)&&!pk.ex.has(id))got.add(id)}));
  return got.size?{k:got.size,m:ids.size}:null;
}
// Строка дерева областей. tok — что отмечается ("" — узел-заголовок без галочки).
function rulePkRow(o){
  // Объект конца записи — одно устройство: области в окне только раскрываются, отметить их нельзя
  if(rulePk.single&&o.tok&&refIsArea(o.tok))o={...o,tok:"",cnt:undefined,inc:false};
  const pk=rulePk,checked=!!o.tok&&pk.toks.includes(o.tok),zero=!!o.tok&&o.cnt!==undefined&&!o.cnt&&!checked;
  const dis=!!o.tok&&!checked&&(o.inc||zero),shown=checked||!!o.inc;
  const part=o.tok&&refIsArea(o.tok)&&!shown?rulePkPartial(o.tok):null,partTip=part?i18n("Выбрано {k} из {m}").replace("{k}",part.k).replace("{m}",part.m):"";
  const cb=o.tok?`<span class="rl-cb ${shown?"on":part?"part":""}" aria-hidden="true">${shown?lu("check"):part?lu("minus"):""}</span>`:"";
  const tw=o.exp===undefined?`<span class="rl-tw"></span>`
    :`<button type="button" class="rl-tw" tabindex="-1" aria-hidden="true" ${onEv("mousedown",onEv.prevent)} ${onEv("click",onEv.stop,["rulePkFold",`${o.key}`])}>${o.exp?TW_OPEN:TW_SHUT}</button>`;
  const cnt=o.cnt===undefined?"":o.cnt?ruleCnt(o.cnt,pk.dt):`0 ${i18n(ruleNounOf(pk.dt)[2])}`;
  const small=[cnt?`${cnt}${o.tok&&refIsArea(o.tok)&&o.cnt>1?`: ${rulePkAreaNames(o.tok,pk.dt)}`:""}`:"",o.inc?i18n("уже входит в область"):"",o.note||""].filter(Boolean).join(" · ");
  return`<div class="rl-ti ${checked?"on":""} ${dis?"dis":""} ${zero?"zero":""} ${o.tok?"":o.plain?"dv":"hd"}" role="treeitem" aria-level="${o.lvl}" ${o.tok?`aria-checked="${shown?"true":part?"mixed":"false"}"`:""} ${o.exp===undefined?"":`aria-expanded="${o.exp}"`} ${dis?`aria-disabled="true"`:""} tabindex="${pk.focus===o.key?0:-1}" data-key="${escHtml(o.key)}" data-tok="${escHtml(o.tok||"")}" style="padding-left:${8+(o.lvl-1)*18}px" ${onEv("click",["rulePkClick",onEv.el])}${o.title||partTip?` data-tip="${escHtml([o.title,partTip].filter(Boolean).join("\n"))}"`:""}>${tw}${cb}<span class="rl-tn">${escHtml(o.label)}</span><small>${escHtml(small)}</small></div>`;
}
// Дерево: домен → «Серверы» и «Папки» (с вложенными). Области без подходящих устройств не прячутся,
// а серые, чтобы дерево не перестраивалось от типа пункта.
function rulePkTree(){
  const pk=rulePk,dt=pk.dt,rows=[],cnt=t=>ruleTokNodes(t,dt).length,has=new Set(pk.toks),srvDt=rulePkSrvDt(dt),srvCover=srvDt?rulePkAreaCover():null;
  const folderRows=(list,lvl,inc)=>list.forEach(f=>{
    const tok="folder:"+f.id,key="fol:"+f.id,kids=f.folders||[],open=!pk.shut.has(key);
    rows.push(rulePkRow({tok:ruleAreaOff("folder")?"":tok,key,lvl,label:locName(f),cnt:cnt(tok),inc,exp:kids.length?open:undefined,title:ruleAreaNote(tok,dt)}));
    if(kids.length&&open)folderRows(kids,lvl+1,inc||has.has(tok));
  });
  rulePkDomains().forEach(d=>{
    const tok="domain:"+d.id,key="dom:"+d.id,open=!pk.shut.has(key),covered=has.has(tok);
    rows.push(rulePkRow({tok:ruleAreaOff("domain")?"":tok,key,lvl:1,label:rulePkDomLabel(d,dt),cnt:cnt(tok),exp:open,title:ruleAreaNote(tok,dt)}));
    if(!open)return;
    const sk="srvs:"+d.id,fk="fols:"+d.id,sopen=!pk.shut.has(sk),fopen=!pk.shut.has(fk);
    rows.push(rulePkRow({tok:"",key:sk,lvl:2,label:i18n("Серверы"),exp:sopen}));
    if(sopen)(d.servers||[]).forEach(s=>{const t="server:"+s.id;rows.push(srvDt?rulePkSrvRow(s,3,srvCover):rulePkRow({tok:ruleAreaOff("server")?"":t,key:t,lvl:3,label:ruleSrvShort(s),cnt:cnt(t),inc:covered,title:ruleAreaNote(t,dt)}))});
    rows.push(rulePkRow({tok:"",key:fk,lvl:2,label:i18n("Папки"),exp:fopen}));
    if(fopen)folderRows(domainFolders(d.id),3,covered);
    rows.push(...rulePkArchRows(d,2,covered));
  });
  return rows.join("")||`<p class="sub">${i18n("Ничего не найдено")}</p>`;
}
// События тома: «Хранилища» домена — хранилище выбирается целиком (область: все его тома, новые войдут сами),
// тома внутри — по одному. Том внутри выбранного хранилища уже входит в область (прототип 149, F269)
function rulePkArchRows(d,lvl,covered){
  const pk=rulePk,dt=pk.dt;if(pk.single||!dt.includes("vol"))return[];
  const list=arch.filter(a=>ruleDevDom(a)===d.id&&archVols(a).length);
  if(!list.length)return[];
  const gk="dt:sg:"+d.id,go=pk.open.has(gk),rows=[rulePkRow({tok:"",key:gk,lvl,label:i18n("Хранилища"),exp:go,plain:true})];
  if(!go)return rows;
  const cover=rulePkAreaCover();
  [...list].sort((a,b)=>locName(a).localeCompare(locName(b),undefined,{numeric:true})).forEach(a=>{
    const tok="archive:"+a.id,key="dt:ar:"+a.id,open=pk.open.has(key),vols=archVols(a).filter(v=>ruleDtHit(v,dt)),on=pk.toks.includes(tok);
    rows.push(rulePkRow({tok:ruleAreaOff("archive")?"":tok,key,lvl:lvl+1,label:locName(a),cnt:vols.length,inc:!on&&(covered||rulePkArchInc(a)),exp:vols.length?open:undefined,title:ruleAreaNote(tok,dt)}));
    if(vols.length&&open)vols.forEach(v=>{const ex=pk.ex.has(v.id);rows.push(rulePkRow({tok:v.id,key:"dt:av:"+v.id,lvl:lvl+2,label:locName(v),inc:!pk.toks.includes(v.id)&&!ex&&(covered||on||cover.has(v.id)),note:ex?i18n("исключено"):""}))});
  });
  return rows;
}
// События сервера: сервер в окне выбора — сам объект (uid), а не область «server:»: в своей области сервера нет
function rulePkSrvDt(dt){return ruleNounOf(dt)[7]==="server"}
function rulePkSrvRow(s,lvl,cover){
  const pk=rulePk,on=pk.toks.includes(s.id),exc=pk.ex.has(s.id);
  return rulePkRow({tok:s.id,key:"dt:"+s.id,lvl,label:ruleSrvShort(s),inc:!on&&!exc&&cover.has(s.id),note:exc?i18n("исключено"):""});
}
// Строка домена: для событий сервера — «Все серверы домена», так её находят по словам «все серверы»
function rulePkDomLabel(d,dt){return ruleNounOf(dt)[7]==="server"?`${i18n("Все серверы домена")} «${locName(d)}»`:`${i18n("Весь домен")} «${locName(d)}»`}
// Первые устройства области — по ним видно, та ли это область («Склад» в демо — сервер, папка и хранилища)
function rulePkAreaNames(tok,dt){const ns=ruleTokNodes(tok,dt);return ns.length?ns.slice(0,3).map(n=>locName(n)).join(", ")+(ns.length>3?"…":""):""}
// Поиск: области и устройства двумя группами.
function rulePkSearch(q){
  const pk=rulePk,dt=pk.dt,rows=[];
  const area=(tok,label,key)=>{if(!pk.single&&!ruleAreaOff(tok.split(":")[0]))rows.push(rulePkRow({tok,key,lvl:1,label,cnt:ruleTokNodes(tok,dt).length,inc:rulePkAreaInc(tok),title:ruleAreaNote(tok,dt)}))};
  rulePkDomains().forEach(d=>{
    if(matchesText(q,locName(d),i18n("домен"),rulePkDomLabel(d,dt)))area("domain:"+d.id,rulePkDomLabel(d,dt),"dom:"+d.id);
    if(!rulePkSrvDt(dt))(d.servers||[]).forEach(s=>{if(matchesText(q,locName(s),i18n("сервер")))area("server:"+s.id,`${i18n("Сервер")} «${ruleSrvShort(s)}»`,"server:"+s.id)});
    if(dt.includes("vol"))arch.forEach(a=>{if(ruleDevDom(a)===d.id&&archVols(a).length&&matchesText(q,locName(a),i18n("хранилище")))area("archive:"+a.id,`${i18n("Хранилище")} «${locName(a)}»`,"dt:ar:"+a.id)});
    domainFolders(d.id).forEach(function walkF(f){
      if(matchesText(q,locName(f),folderPathName(f.id),i18n("папка")))area("folder:"+f.id,`${i18n("Папка")} «${folderPathName(f.id)}»`,"fol:"+f.id);
      (f.folders||[]).forEach(walkF);
    });
  });
  return`<div class="rl-pk-g">${i18n("Области")}</div><div role="tree" aria-label="${i18n("Области")}">${rows.length?rows.join(""):`<p class="sub">${i18n("Областей с таким названием нет")}</p>`}</div>`
    +rulePkDevices(q);
}
// Чипы: отдельные устройства, а также битые и скрытые области — их в дереве не отметить и не снять.
function rulePkChips(devTree){
  // В дереве устройств строки есть только у домена и сервера: папка там всегда чипом. У событий сервера строка
  // сервера — сам сервер (uid): старая цель «server:…» строки не имеет и видна чипом, чтобы её можно было убрать
  const pk=rulePk,srvDt=rulePkSrvDt(pk.dt);
  const rowless=t=>(devTree&&t.startsWith("folder:"))||(srvDt&&t.startsWith("server:"));
  const out=pk.toks.filter(t=>refIsArea(t)?!rulePkShown(t)||rowless(t):!(devTree||srvDt)||!rulePkDevShown(t)).map(t=>{
    const bad=refTokBroken(t),area=refIsArea(t),n=bad?null:ruleNodeById(t);
    const label=area?(bad?`⚠ ${ruleAreaName(t)}`:rulePkShown(t)?ruleAreaName(t):`${ruleAreaName(t)} (${i18n("вне показанных доменов")})`):bad?`⚠ ${i18n("удалено")}: «${refGoneName(t)}»`:n?locName(n):t;
    return`<span class="rl-chip2 ${bad?"bad":""}">${escHtml(label)}<button type="button" aria-label="${i18n("Убрать")}: ${escHtml(label)}" data-tip="${i18n("Убрать")}" data-key="chip:${escHtml(t)}" data-tok="${escHtml(t)}" ${onEv("click",["rulePkDrop",onEv.data("tok")])}>${lu("x",12)}</button></span>`;
  });
  const box=out.length?`<div class="rl-chips2" role="list" aria-label="${i18n("Выбранные отдельно")}">${out.join("")}</div>`:"";
  return devTree&&box?`<div class="rl-pk-g">${i18n("Вне дерева")}</div>${box}`:box;
}
function rulePkDevices(q){
  const pk=rulePk,dt=pk.dt,cover=rulePkAreaCover();
  // При поиске чипы — под найденными: отметка строки добавляет чип, и чип над списком сдвигал бы строки (проход 2026-12-10)
  let h=`<div class="rl-pk-g">${i18n(q?"Устройства":"Отдельные устройства")}</div>${q?"":rulePkChips()}`;
  if(!q)return h+`<p class="sub">${i18n(rulePkSrvDt(dt)?"Введите имя сервера или имя камеры на нём":"Ввести название, тип или сервер")}</p>`;
  const hits=[],camOf=new Map();
  // Событие сервера: сервер ищут и по имени его камеры («Главный вход» → сервер этой камеры)
  if(rulePkSrvDt(dt))ruleUniverse(["camera"]).forEach(c=>{if(!matchesText(q,locName(c)))return;const s=ruleDevSrv(c,true);if(s&&!camOf.has(s))camOf.set(s,locName(c))});
  ruleUniverse(dt).forEach(n=>{
    const ty=LB[n.type]||n.type,sv=ruleSrvName(n);
    // Имена повторяются («Датчик 0» у каждого контроллера) — различает путь от устройства верхнего уровня.
    const par=ruleAncestors(n).slice(1).filter(x=>!handOf(x,"server")&&!handOf(x,"domain")).map(x=>locName(x)).join(" › ");
    if(matchesText(q,locName(n),ty,sv,par)||camOf.has(n.id))hits.push({n,ty,sv,par,cam:camOf.get(n.id)});
  });
  h+=hits.slice(0,50).map(x=>{
    const id=x.n.id,on=pk.toks.includes(id),exc=pk.ex.has(id),inc=!on&&!exc&&cover.has(id);
    const note=[x.cam?`${i18n("есть камера")} «${x.cam}»`:"",inc?i18n("входит в область"):exc?i18n("исключено"):""].filter(Boolean).join(" · ");
    return`<button type="button" role="checkbox" aria-checked="${on||inc}" class="rl-pk ${on?"on":""}" ${inc?`disabled`:""} data-key="dev:${escHtml(id)}" data-tok="${escHtml(id)}" ${onEv("click",["rulePkTok",onEv.data("tok"),onEv.data("key")])}><span class="rl-cb ${on||inc?"on":""}" aria-hidden="true">${on||inc?lu("check"):""}</span><span>${escHtml(locName(x.n))}</span><small>${escHtml(`${x.ty} · ${x.sv}${x.par?` · ${x.par}`:""}${note?` · ${note}`:""}`)}</small></button>`;
  }).join("");
  if(!hits.length)h+=`<p class="sub">${i18n("Ничего не найдено")}</p>`;
  else if(hits.length>50)h+=`<p class="sub">${i18n("и ещё")} ${hits.length-50} — ${i18n("уточните запрос")}</p>`;
  const chips=rulePkChips();
  return h+(chips?`<div class="rl-pk-g">${i18n("Выбрано отдельно")}</div>${chips}`:"");
}
// Итог выбора (закреплён): что отмечено, сколько устройств выйдет, предупреждение о широком действии.
function rulePkSummary(){
  const pk=rulePk,dt=pk.dt;
  if(pk.src)return`<p><b>${i18n("Выбрано")}:</b> ${i18n("устройство из события")} — ${i18n("устройство, которое отправило событие")} · <button type="button" class="lk lk-act" data-key="sum:clear" ${onEv("click",["rulePkClear"])}>${i18n("Снять всё")}</button></p>`;
  if(!pk.toks.length)return`<p class="sub">${i18n("Ничего не выбрано")}</p>`;
  const ref=refMake(pk.toks,[...pk.ex]),nodes=refNodes(ref,dt),{inc,ex}=refParts(ref);
  const parts=ruleCountsText(inc.filter(refIsArea),inc.filter(t=>!refIsArea(t)),dt)+(ex.length?`, ${i18n("кроме")} ${ruleCntOf(ex.length,dt)}`:"");
  const split=ruleDownSplit(nodes,pk.slot==="then"&&actionKind(ruleSlotItem(pk.slot,pk.i)||{}).action==="disable");
  let h=`<p><b>${i18n("Выбрано")}:</b> ${escHtml(parts)} — ${i18n("всего")} ${escHtml(ruleCnt(nodes.length,dt))}${split.text?` · ${escHtml(split.text)}`:""}
    · <button type="button" class="lk lk-act" data-key="sum:all" aria-expanded="${pk.all}" ${onEv("click",["rulePkAll"])}>${pk.all?i18n("Скрыть состав"):`${i18n("Показать состав")} (${nodes.length})`}</button>
    · <button type="button" class="lk lk-act" data-key="sum:clear" ${onEv("click",["rulePkClear"])}>${i18n("Снять всё")}</button></p>`;
  const wide=pk.slot==="then"&&nodes.length>RULE_WIDE;
  if(wide)h+=`<div class="nt bk-warn" ${pk.warned?"":`role="alert"`}>${lu("triangle-alert")} ${i18n("Действие коснётся")} ${escHtml(ruleCntOf(nodes.length,dt))}</div>`;
  pk.warned=wide;
  return h;
}
// Пояснения и состав — внутри прокручиваемого блока: на высоком списке итог остаётся на виду.
function rulePkTail(){
  const pk=rulePk,dt=pk.dt;
  if(pk.src||!pk.toks.length)return"";
  const ref=refMake(pk.toks,[...pk.ex]),{inc,ex}=refParts(ref),areas=inc.filter(refIsArea),devs=inc.filter(t=>!refIsArea(t));
  const notes=areas.filter(t=>!refTokBroken(t)).map(t=>ruleAreaNote(t,dt));
  let h=ruleDisNote(ruleDownSplit(refNodes(ref,dt),pk.slot==="then"&&actionKind(ruleSlotItem(pk.slot,pk.i)||{}).action==="disable"));
  if(notes.length)h+=`<ul class="rl-notes">${notes.map(x=>`<li>${escHtml(x)}</li>`).join("")}</ul>`;
  if(devs.length||ex.length)h+=`<p class="sub">${i18n("Консоль не изменяет отдельно выбранные устройства и исключения. Новые устройства не попадут в них.")}</p>`;
  if(pk.all)h+=rulePkComposition(inc,dt);
  return h;
}
// Состав: устройства без повторов (папка и сервер пересекаются), со статусом связи; снятая галочка — исключение.
function rulePkComposition(inc,dt){
  const pk=rulePk,all=new Map();
  inc.forEach(t=>ruleTokNodes(t,dt).forEach(n=>all.set(n.id,n)));
  const rows=[...all.values()].map(n=>{
    const on=!pk.ex.has(n.id);
    return`<label class="rl-comp ${on?"":"off"}"><input type="checkbox" ${on?"checked":""} data-key="comp:${escHtml(n.id)}" data-id="${escHtml(n.id)}" ${onEv("change",["rulePkEx",onEv.data("id"),onEv.checked])}>${ruleDotHtml(n)}<span>${escHtml(locName(n))}</span><small>${escHtml(`${LB[n.type]||n.type} · ${ruleSrvName(n)}`)}</small></label>`;
  }).join("");
  return`<div class="rl-complist" role="group" aria-label="${i18n("Состав")}">${rows}</div><p class="sub">${i18n("Если снять флажок, устройство станет исключением. Оно не войдёт в выбор, даже если оно есть в области.")}</p>`;
}
// Точка связи — как в дереве «Оборудования»: зелёная, красная (нет связи) или серая (выключено).
function ruleDotHtml(n){
  const off=ruleAncestors(n).some(x=>x.online===false),dis=!off&&n.enabled===false;
  const t=off?"Нет связи":dis?"Выключено":"На связи";
  return`<span class="st-dot ${off?"st-nosignal":dis?"st-off":"st-run"}" role="img" aria-label="${i18n(t)}" data-tip="${i18n(t)}"></span>`;
}
// Поиск областей и устройств — после паузы в наборе (typeLater)
function rulePickType(){typeLater("rp",()=>rulePickList(),!(document.getElementById("rpQ")?.value||"").trim())}
function rulePickList(){
  const host=document.getElementById("rpList"),body=document.getElementById("bmBody");if(!host||!rulePk)return;
  const r=curRule(),it=ruleSlotItem(rulePk.slot,rulePk.i);if(!r||!it)return;
  const pk=rulePk,q=(document.getElementById("rpQ")?.value||"").trim(),k=ruleSlotKind(pk.slot,it);
  const srcOk=pk.slot==="then"&&ruleSrcOk(r,k.devTypes);
  if(pk.src&&!srcOk)pk.src=false;                    // «из события» перестало быть возможным (событие сменили) — это не выбор
  const act=document.activeElement,fk=act&&body.contains(act)&&act.id!=="rpQ"?(act.closest("[data-key]")||{dataset:{}}).dataset.key:"";
  if(fk)pk.focus=fk;
  const st=host.scrollTop;
  // Особый пункт «из события» — отдельной строкой наверху, взаимоисключающий с остальным выбором.
  let h="";
  if(srcOk&&srcDeclared()&&matchesText(q,i18n("Устройство из события")))
    h+=`<button type="button" role="radio" aria-checked="${pk.src}" class="rl-pk rl-src ${pk.src?"on":""}" data-key="src" ${onEv("click",["rulePkSrc"])}><span class="rl-cb ${pk.src?"on":""}" aria-hidden="true">${pk.src?lu("check"):""}</span><span>${i18n("Устройство из события")}</span><small>${i18n("устройство, которое отправило событие")}</small></button>`;
  if(!pk.src)h+=(q?rulePkSearch(q):rulePkFolders&&!pk.single?`<div class="rl-pk-g">${i18n("Области")}</div><div role="tree" aria-label="${i18n("Области")}">${rulePkTree()}</div>`+rulePkDevices("")
    :`<div class="rl-pk-g">${i18n("Серверы и устройства")}</div><div role="tree" aria-label="${i18n("Серверы и устройства")}">${rulePkDevTree()}</div>`+rulePkChips(true))+rulePkTail();
  host.innerHTML=h;
  const en=document.getElementById("rpEdge");if(en)en.textContent=rulePkEdgeNote();
  document.getElementById("rpSum").innerHTML=rulePkSummary();
  host.scrollTop=st;
  const rows=host.querySelectorAll("[role=treeitem]");
  if(rows.length&&!host.querySelector("[role=treeitem][tabindex='0']"))rows[0].tabIndex=0;   // всегда есть точка входа в дерево
  const ok=document.getElementById("rpOk");if(ok)ok.disabled=!pk.src&&!pk.toks.length;
  if(fk){const el=body.querySelector(`[data-key="${CSS.escape(fk)}"]`);if(el)el.focus({preventScroll:true})}
}
function rulePkClick(el){
  const tok=el.dataset.tok;
  if(tok&&el.getAttribute("aria-disabled")!=="true")rulePkTok(tok,el.dataset.key);
  else if(!tok)rulePkFold(el.dataset.key);
}
function rulePkTok(tok,key){
  const pk=rulePk;if(!pk)return;
  pk.src=false;
  if(pk.single){pk.toks=pk.toks.includes(tok)?[]:[tok];pk.ex.clear();if(key)pk.focus=key;rulePickList();return}
  if(pk.ex.has(tok))pk.ex.delete(tok);                    // исключённое устройство возвращается в выбор
  else{const i=pk.toks.indexOf(tok);if(i<0)pk.toks.push(tok);else pk.toks.splice(i,1)}
  rulePkPrune();
  if(key)pk.focus=key;
  rulePickList();
}
// Исключение живёт, только пока область содержит устройство; убрали область — исключение уходит с ней.
function rulePkPrune(){const cov=rulePkAreaCover();[...rulePk.ex].forEach(id=>{if(!cov.has(id))rulePk.ex.delete(id)})}
function rulePkDrop(tok){const pk=rulePk;if(!pk)return;pk.toks=pk.toks.filter(t=>t!==tok);rulePkPrune();pk.focus="";rulePickList()}
function rulePkSrc(){const pk=rulePk;if(!pk)return;pk.src=!pk.src;if(pk.src){pk.toks=[];pk.ex.clear()}pk.focus="src";rulePickList()}
function rulePkClear(){const pk=rulePk;if(!pk)return;pk.toks=[];pk.ex.clear();pk.src=false;pk.focus="";rulePickList()}
function rulePkAll(){rulePk.all=!rulePk.all;rulePk.focus="sum:all";rulePickList()}
function rulePkFold(key){const s=key.startsWith("dt:")?rulePk.open:rulePk.shut;if(s.has(key))s.delete(key);else s.add(key);rulePk.focus=key;rulePickList()}
// «Папки» в окне выбора — как в дереве «Оборудования». Нажаты — области: серверы и папки домена.
// Отжаты — дерево устройств: домен → сервер → устройство → канал; отметить можно домен, сервер и само устройство.
// Положение кнопки общее для всех окон выбора, пока открыта страница.
let rulePkFolders=true;
function rulePkFoldBtn(){return rulePk&&rulePk.single?"":`<button type="button" class="ph-choice ${rulePkFolders?"on":""}" id="rpFold" aria-pressed="${rulePkFolders}" data-tip="${i18n(rulePkFolders?"Показать дерево устройств":"Показать папки")}" ${onEv("click",["rulePkFoldersToggle"])}>${IC.folder}<span>${i18n("Папки")}</span></button>`}
function rulePkFoldersToggle(){
  if(!rulePk)return;
  rulePkFolders=!rulePkFolders;rulePk.focus="";
  const b=document.getElementById("rpFold");if(b)b.outerHTML=rulePkFoldBtn();
  rulePickList();
  document.getElementById("rpFold")?.focus();
}
// Путь устройства под сервером: предки без сервера, домена и «Нераспределённых», сверху вниз
function rulePkPath(n){
  const out=[];
  for(const x of ruleAncestors(n)){if(handOf(x,"server")||handOf(x,"domain")||x.type==="unalloc")break;out.unshift(x)}
  return out;
}
// Раскрыть ветки до устройств, выбранных отдельно: при открытии окна их видно сразу
function rulePkOpenOf(toks){
  const open=new Set();
  toks.filter(t=>t&&!refIsArea(t)&&!t.startsWith("gone:")&&t!=="$src").forEach(t=>{
    const n=ruleNodeById(t);if(!n)return;
    if(n.type==="archive"){open.add("dt:st:"+ruleDevDom(n));return}
    if(n.type==="vol"){const a=arch.find(x=>archVols(x).some(v=>v.id===n.id));if(a){open.add("dt:sg:"+ruleDevDom(a));open.add("dt:ar:"+a.id)}}
    open.add("dt:s:"+(ruleDevSrv(n)||"-:"+ruleDevDom(n)));
    rulePkPath(n).slice(0,-1).forEach(x=>open.add("dt:"+x.id));
  });
  return open;
}
// Отдельное устройство видно в дереве: подходит пункту и его домен показан
function rulePkDevShown(t){
  const n=ruleNodeById(t);if(!n||!ruleDtHit(n,rulePk.dt))return false;
  const sid=ruleDevSrv(n),doms=rulePkDomains();
  // Сервер вне доменов («Нераспределённые») дерево не рисует: такое устройство — чипом
  return sid?doms.some(d=>(d.servers||[]).some(s=>s.id===sid)):doms.some(d=>d.id===ruleDevDom(n));
}
// Устройство подходит пункту: его тип есть в списке типов пункта
// «@edge» в типах пункта — только камеры со встроенным хранилищем (своим или регистратора): остальным камерам нечего реплицировать.
// Метка живёт только в окне выбора (rulePk.dt)
function ruleDtReal(dt){return dt.filter(t=>t[0]!=="@")}
// «@ptz» — только поворотные камеры (у камеры есть ptz): событие PTZ у неповоротной не бывает (проход за человека
// 2026-12-08: две камеры «Главный вход…», и не видно, какая поворотная)
function ruleDtHit(n,dt){return typeIn(n,dt)&&(!dt.includes("@edge")||!!recEdge(n))&&(!dt.includes("@ptz")||!!n.ptz)}
// Метки событий в devTypes пункта: «@ptz» у событий поворотной камеры (ptz.*). Метка — в описании пункта, а не только в окне
// выбора: подпись правила, «Состав», проверки и окно считают одни и те же камеры (проход 2026-12-10: окно у домена писало
// «2 камеры», заголовок правила — «(93)»)
function ruleDtMarks(code){return/^ptz\./.test(String(code||""))?["@ptz"]:[]}
// Окно выбора камер для репликации: действие «Начать репликацию» и событие правила, где репликация берёт «устройство из события»
function ruleSrcReplicates(r){return!!r&&edgeRepActs(r.then).some(a=>a.ref==="$src")}
function ruleEdgeOnly(slot,it){return slot==="then"?it.action==="replicate":slot==="when"&&ruleSrcReplicates(curRule())&&triggerKind(it).devTypes.includes("camera")}
function rulePkDevTree(){
  const pk=rulePk,dt=pk.dt,rows=[],has=new Set(pk.toks),cover=rulePkAreaCover(),cnt=t=>ruleTokNodes(t,dt).length;
  // Устройства пункта раскладываются по серверам, а под сервером — по пути в «Оборудовании»
  const bySrv=new Map(),stor=new Map();
  // Тома хранилищ — только в группе «Хранилища» (rulePkArchRows), не второй раз под сервером (проход 2026-12-10)
  const inArch=pk.single||!dt.includes("vol")?new Set():new Set(arch.flatMap(a=>archVols(a).map(v=>v.id)));
  ruleUniverse(dt).forEach(n=>{
    if(inArch.has(n.id))return;
    // Хранилища — своей группой «Хранилища» домена, не под сервером
    if(n.type==="archive"){const d=ruleDevDom(n);if(!stor.has(d))stor.set(d,[]);stor.get(d).push(n);return}
    const dom=ruleDevDom(n),sid=ruleDevSrv(n)||"-:"+dom;
    if(!bySrv.has(sid))bySrv.set(sid,{dom,kids:new Map()});
    let lvl=bySrv.get(sid).kids;
    rulePkPath(n).forEach(x=>{if(!lvl.has(x.id))lvl.set(x.id,{n:x,kids:new Map()});lvl=lvl.get(x.id).kids});
  });
  const devRows=(kids,lvl,inArea)=>[...kids.values()].sort((a,b)=>locName(a.n).localeCompare(locName(b.n),undefined,{numeric:true})).forEach(e=>{
    const n=e.n,hit=ruleDtHit(n,dt),key="dt:"+n.id,open=pk.open.has(key),exp=e.kids.size?open:undefined;
    if(!hit){rows.push(rulePkRow({tok:"",key,lvl,label:locName(n),exp,plain:true,note:LB[n.type]||n.type}));if(e.kids.size&&open)devRows(e.kids,lvl+1,inArea);return}
    const on=has.has(n.id),exc=pk.ex.has(n.id),inc=!on&&!exc&&cover.has(n.id);
    rows.push(rulePkRow({tok:n.id,key,lvl,label:locName(n),inc,exp,note:exc?i18n("исключено"):""}));
    if(e.kids.size&&open)devRows(e.kids,lvl+1,inArea);
  });
  rulePkDomains().forEach(d=>{
    const tok="domain:"+d.id,key="dom:"+d.id,open=!pk.shut.has(key),covered=has.has(tok);
    rows.push(rulePkRow({tok:ruleAreaOff("domain")?"":tok,key,lvl:1,label:rulePkDomLabel(d,dt),cnt:cnt(tok),exp:open,title:ruleAreaNote(tok,dt)}));
    if(!open)return;
    (d.servers||[]).forEach(s=>{
      if(rulePkSrvDt(dt)){rows.push(rulePkSrvRow(s,2,cover));return}
      const t="server:"+s.id,k="dt:s:"+s.id,b=bySrv.get(s.id),so=pk.open.has(k);
      rows.push(rulePkRow({tok:ruleAreaOff("server")?"":t,key:k,lvl:2,label:ruleSrvShort(s),cnt:cnt(t),inc:covered,exp:b?so:undefined,title:ruleAreaNote(t,dt)}));
      if(b&&so)devRows(b.kids,3,covered||has.has(t));
    });
    const st=stor.get(d.id);
    if(st){
      const k="dt:st:"+d.id,so=pk.open.has(k);
      rows.push(rulePkRow({tok:"",key:k,lvl:2,label:i18n("Хранилища"),exp:so,plain:true}));
      if(so)st.sort((a,b)=>locName(a).localeCompare(locName(b),undefined,{numeric:true})).forEach(n=>rows.push(rulePkRow({tok:n.id,key:"dt:"+n.id,lvl:3,label:locName(n)})));
    }
    rows.push(...rulePkArchRows(d,2,covered));
    // Устройства без сервера (сервер не найден): своей областью их не отметить, только по одному
    const lost=bySrv.get("-:"+d.id);
    if(lost){
      const k="dt:s:-:"+d.id,so=pk.open.has(k);
      rows.push(rulePkRow({tok:"",key:k,lvl:2,label:i18n("Без сервера"),exp:so,plain:true}));
      if(so)devRows(lost.kids,3,covered);
    }
  });
  return rows.join("")||`<p class="sub">${i18n("Ничего не найдено")}</p>`;
}
function rulePkEx(id,on){
  const pk=rulePk;if(!pk)return;
  if(on)pk.ex.delete(id);
  else{
    pk.toks=pk.toks.filter(t=>t!==id);                   // отдельное устройство просто убираем
    if(rulePkAreaCover().has(id))pk.ex.add(id);          // входящее в область — исключаем
  }
  pk.focus="comp:"+id;
  rulePickList();
}
// Клавиатура дерева: ↑↓ по строкам, Home/End, → развернуть, ← свернуть (или к родителю), пробел — отметить.
function rulePkKey(e){
  const row=e.target.closest&&e.target.closest("[role=treeitem]");
  if(!row||e.target!==row)return;                         // события вложенных кнопок — их собственные
  const rows=[...document.querySelectorAll("#rpList [role=treeitem]")],i=rows.indexOf(row);
  const go=j=>{if(rows[j]){e.preventDefault();rows.forEach(x=>x.tabIndex=x===rows[j]?0:-1);rows[j].focus();rulePk.focus=rows[j].dataset.key}};
  const exp=row.getAttribute("aria-expanded"),lvl=+row.getAttribute("aria-level");
  if(e.key==="ArrowDown")go(i+1);
  else if(e.key==="ArrowUp")go(i-1);
  else if(e.key==="Home")go(0);
  else if(e.key==="End")go(rows.length-1);
  else if(e.key==="ArrowRight"){
    if(exp==="false"){e.preventDefault();rulePkFold(row.dataset.key)}
    else if(exp==="true")go(i+1);
  }else if(e.key==="ArrowLeft"){
    if(exp==="true"){e.preventDefault();rulePkFold(row.dataset.key)}
    else{let j=i-1;while(j>=0&&+rows[j].getAttribute("aria-level")>=lvl)j--;go(j)}
  }else if(e.key===" "||e.key==="Enter"){e.preventDefault();rulePkClick(row)}
}
function rulePickDone(){
  const pk=rulePk;if(!pk)return;
  const it=ruleSlotItem(pk.slot,pk.i);
  let ref=pk.src?"$src":refMake(pk.toks,[...pk.ex]);
  if(!ref)return;
  // Тот же состав в другом порядке — не правка: прежняя строка остаётся как была.
  if(it&&it.ref&&it.ref.startsWith("set:")&&refMake(refParts(it.ref).inc,refParts(it.ref).ex)===ref)ref=it.ref;
  rulePickSet(ref);
}
function rulePickSet(ref){
  const pk=rulePk;if(!pk)return;
  closeBulkModal();rulePk=null;
  ruleEdit(r=>{const it=ruleSlotItemOf(r,pk.slot,pk.i);if(it){it.ref=ref;ruleDetPrune(it,ruleSlotKind(pk.slot,it))}});
}
// Детектор события (match.detector) должен быть детектором выбранной камеры: сменили камеру — чужой детектор снимается
function ruleDetPrune(it,k){
  (k?.match||[]).filter(m=>m.det&&it.match?.[m.id]).forEach(m=>{if(!m.dyn(it.ref).some(x=>x[0]===it.match[m.id]))delete it.match[m.id]});
}
// Состав набора в карточке правила: только чтение, правка — через окно выбора.
function ruleCompOpen(slot,i){
  const it=ruleSlotItem(slot,i);if(!it)return;
  const k=ruleSlotKind(slot,it),dt=k.devTypes,nodes=refNodes(it.ref,dt),{ex}=refParts(it.ref);
  const split=ruleDownSplit(nodes,slot==="then"&&k.action==="disable");
  const rows=nodes.map(n=>`<li class="rl-comp">${ruleDotHtml(n)}<button type="button" class="lk" ${onEv("click",["closeBulkModal"],["ruleGoDevice",`${n.id}`])}>${escHtml(locName(n))}</button><small>${escHtml(`${LB[n.type]||n.type} · ${ruleSrvName(n)}`)}</small></li>`).join("");
  const notes=ruleAreaNotes(it.ref,dt);
  openBulkModal(`${i18n("Состав")} (${nodes.length})`,
    `<p>${escHtml(refLabel(it.ref,dt,slot))}${split.text?` · ${escHtml(split.text)}`:""}</p>${ruleDisNote(split)}
     ${notes.length?`<ul class="rl-notes">${notes.map(x=>`<li>${escHtml(x)}</li>`).join("")}</ul>`:""}
     <ul class="rl-complist">${rows||`<li class="sub">${i18n("В области нет подходящих устройств")}</li>`}</ul>
     ${ex.length?`<p class="sub">${i18n("Исключены")}: ${escHtml(ex.map(id=>refName(id)).join(", "))}</p>`:""}`,
    `<button type="button" class="btn" ${onEv("click",["closeBulkModal"])}>${i18n("Закрыть")}</button><button type="button" class="btn pri" ${onEv("click",["closeBulkModal"],["rulePickRef",`${slot}`,`${i}`])}>${i18n("Изменить")}…</button>`,"bbox-wide");
}

// ── Правки ──
function setRuleField(f,v){ruleEdit(r=>{r[f]=f==="rate"||f==="within"||f==="validFor"?(parseInt(v,10)||0):v;if(f==="name")r._auto=false})}
// Три состояния вместо тумблера: «Только журнал» — это включено + watch.
// «Выключено» watch не трогает: вернув «Работает», правило не окажется в наблюдении само.
function setRuleState(v){
  ruleEdit(r=>{
    const was=r.on&&r.watch;
    r.on=v!=="off";
    if(v!=="off")r.watch=v==="watch";
    if(v==="watch"&&!was)r.watchSince=ruleNow().slice(0,10);   // срок «в наблюдении» считается с каждого входа в режим
    if(v==="work")delete r.watchSince;
  });
}
function setTriggerKind(i,v){
  // Смена вида события меняет и то, чем его уточняют: старые уточнения
  // относились к другому событию и молча перестали бы что-либо значить.
  ruleEdit(r=>{const k=TRIGGER_KINDS[+v],old=r.when[i];
    r.when[i]={sub:k.sub,kind:k.kind,ref:refFits(old.ref,k.devTypes,"when")?old.ref:"",match:{}}});
}
function setTriggerField(i,f,v,b){ruleEdit(r=>{const t=r.when[i];t.match=t.match||{};evPut(triggerKind(t),t.match,f,v,b)})}
// Событие выбирают сразу из списка с поиском: «Добавить событие…» не ставит событие наугад
// Новое событие берёт «Весь домен», который уже выбран у событий правила: так же, как «Где» окна «Несколько событий…»
// (проход за человека 2026-12-10: «Весь домен» выбирали у каждого из четырёх событий)
function trigDomRef(r,k){
  const d=[...new Set(r.when.map(t=>t.ref).filter(x=>/^domain:[^,|]+$/.test(x||"")))];
  if(d.length!==1||!refFits(d[0],k.devTypes,"when"))return"";
  return(k.devTypes||[]).some(x=>x[0]==="@")&&!ruleTokNodes(d[0],k.devTypes).length?"":d[0];
}
function addTriggerKind(v){const k=TRIGGER_KINDS[+v];if(v===""||!k)return;ruleEdit(r=>{r.when.push({sub:k.sub,kind:k.kind,ref:trigDomRef(r,k),match:{}});if(r.when.length>1&&!r.within&&!r.whenAny){if(ruleFeat("whenAny"))r.whenAny=true;else r.within=30}})}
function addTrigger(){ruleEdit(r=>{const k=ruleTrigAdd();r.when.push({sub:k.sub,kind:k.kind,ref:"",match:{}});if(r.when.length>1&&!r.within&&!r.whenAny){if(ruleFeat("whenAny"))r.whenAny=true;else r.within=30}})}
function delTrigger(i){ruleEdit(r=>{r.when.splice(i,1);if(r.when.length<2){r.within=0;r.whenAny=false}})}
// «Или» и «и» между событиями и между условиями: связка одна на весь блок
function setWhenLogic(v){ruleEdit(r=>{delete r.whenLogic;r.whenAny=v==="any";r.within=r.whenAny?0:(r.within||30)})}
function setCondLogic(v){ruleEdit(r=>{delete r.condLogic;r.condAny=v==="any"})}
function ruleLogicChips(cur,on,a,b){const c=(v,l)=>`<button type="button" class="stchip ${cur===v?"on":""}" aria-pressed="${cur===v}" ${onEv("click",[on,v])}><span class="stchip-lab">${i18n(l)}</span></button>`;return`<span class="rl-chips rl-logic" role="group">${c("any",a)}${c("all",b)}</span>`}
// Расписание с интервалом: повтор каждые N минут от времени запуска, сдвиг запуска в случайный момент интервала
function ruleEveryOn(v){ruleEdit(r=>{r.sched=r.sched||{days:[1],at:"10:00"};r.sched.every=v?(r.sched.every||60):0;if(!v)r.sched.rnd=false})}
function ruleEverySet(v){ruleEdit(r=>{r.sched.every=Math.min(10080,Math.max(1,parseInt(v,10)||1))})}
function ruleEveryRnd(v){ruleEdit(r=>{r.sched.rnd=!!v})}
// «То» адресуется путём пункта строкой («2.yes.0»); lp — путь списка («» — верхний, «2.yes» — ветка шага 2).
function ruleLastIdx(path){path=ruleParsePath(path);return path[path.length-1]}
// Вложенные в шаг пункты (все ветки, на любой глубине).
function ruleNestCount(it){return ctlBranches(it).reduce((n,[b])=>n+(it[b]||[]).reduce((m,x)=>m+1+ruleNestCount(x),0),0)}
// Между видами с одинаковыми ветками (ждать событие ↔ спросить оператора) ветки переносятся; при смене на вид без веток
// непустые ветки пропадут — спрашиваем.
function setStepKind(ps,v){
  const cr=curRule(),o=cr&&ruleThenAt(cr,ps);if(!o)return;
  const toK=v.startsWith("c:")?CTL_KINDS.find(x=>x.ctl===v.slice(2)):null;
  if(toK&&o.ctl===toK.ctl)return;
  const n=ruleNestCount(o),keeps=!!(toK&&toK.br.length);
  const go=()=>ruleEdit(r=>{
    const l=ruleThenList(r,ps),ix=ruleLastIdx(ps),old=l&&l[ix];if(!old)return;
    if(toK){const nw=toK.make();if(keeps)ctlBranches(nw).forEach(([b])=>{if(old[b])nw[b]=old[b]});l[ix]=nw}
    else l[ix]=ruleNewAct(ACTION_KINDS[+v.slice(2)],old,r);
  });
  if(n&&!keeps)askConfirm("Убрать ветки?",`<p>${i18n("Убрать ветки вместе с")} ${n} ${i18n(plural(n,"действием|действиями|действиями"))}?</p><p class="sub">${i18n("До применения это можно вернуть кнопкой «Сбросить».")}</p>`,"",i18n("Убрать"),go,{html:true,cancelLabel:"Отмена",onCancel:()=>paint()});
  else go();
}
// Число остаётся числом: иначе выбор того же «1» в списке выглядел бы правкой.
function setActionField(ps,f,v){
  ruleEdit(r=>{
    const a=ruleThenAt(r,ps);if(!a)return;
    const o=a[f],num=(typeof o==="number"||f==="after"||f==="minutes"||f in RULE_NUM_RANGE)&&String(v).trim()!==""&&!isNaN(+v);
    a[f]=num?+v:v;
    if(f==="dur"&&v==="event"&&a.after===undefined)a.after=0;
    // Репликация: «минут» только у периода «последние минуты», «секунд до/после» — только у «события»; чужие поля не уходят на сервер
    if(f==="period"&&a.action==="replicate"){
      if(v==="last"){if(!a.minutes)a.minutes=10}else delete a.minutes;
      if(v!=="event"){delete a.beforeSec;delete a.after}
    }
  });
}
function setCtlField(ps,f,v){ruleEdit(r=>{const c=ruleThenAt(r,ps);if(!c)return;c[f]=f==="sec"||f==="depth"?(parseInt(v,10)||0):v;
  // Глубина есть только у проверки записи: у «охраны» и «на связи» её нет, при возврате к записи — снова 120 с.
  // Параметры другой проверки не переходят: остаются только поля новой (fields каталога)
  if(c.ctl==="check"&&f==="what"){if(ckDepth(v)){if(!c.depth)c.depth=120}else delete c.depth;
    const keep=ckFields(v).map(x=>x.id);c.params=Object.fromEntries(Object.entries(c.params||{}).filter(([k])=>keep.includes(k)))}})}
// Параметр шага check (RuleCheck.params): пустое значение — поле не задано
function setCtlParam(ps,id,v){ruleEdit(r=>{const c=ruleThenAt(r,ps);if(!c)return;c.params={...(c.params||{})};
  const f=ckFields(c.what).find(x=>x.id===id),t=f?.schema?.type;
  if(v===""||v==null)delete c.params[id];else c.params[id]=t==="integer"?parseInt(v,10):t==="number"?+v:v})}
function setWevKind(ps,v){
  ruleEdit(r=>{const c=ruleThenAt(r,ps);if(!c||!c.ev)return;const k=TRIGGER_KINDS[+v],old=c.ev;
    c.ev={sub:k.sub,kind:k.kind,ref:refFits(old.ref,k.devTypes,"when")?old.ref:"",match:{}}});
}
function setWevField(ps,f,v,b){ruleEdit(r=>{const c=ruleThenAt(r,ps);if(!c||!c.ev)return;c.ev.match=c.ev.match||{};evPut(triggerKind(c.ev),c.ev.match,f,v,b)})}
// Пункт выбранного вида из списка «Добавить действие…»; фокус — на его списке вида
function addItemKind(lp,v){
  if(!v)return;
  const toK=v.startsWith("c:")?CTL_KINDS.find(x=>x.ctl===v.slice(2)):null,ak=toK?null:ACTION_KINDS[+v.slice(2)];
  if(!toK&&!ak)return;
  let ps="";
  ruleEdit(r=>{const l=ruleListAt(r,lp);if(l){l.push(toK?toK.make():ruleNewAct(ak,null,r));ps=lp?`${lp}.${l.length-1}`:String(l.length-1)}});
  if(ps)document.querySelector(`select[data-ks="${ps}"]`)?.focus();
  else paint();   // правку не приняли (черновик другого правила) — список снова «Добавить действие…»
}
function delAction(ps){
  const cr=curRule(),o=cr&&ruleThenAt(cr,ps),n=o?ruleNestCount(o):0;
  const go=()=>ruleEdit(r=>{const l=ruleThenList(r,ps);if(l)l.splice(ruleLastIdx(ps),1)});
  if(n)askConfirm("Убрать шаг?",`<p>${i18n("Шаг уберётся вместе с")} ${n} ${i18n(plural(n,"вложенным действием|вложенными действиями|вложенными действиями"))}.</p><p class="sub">${i18n("До применения это можно вернуть кнопкой «Сбросить».")}</p>`,"",i18n("Убрать"),go,{html:true,cancelLabel:"Отмена"});
  else go();
}
// Порядок — только внутри своего списка (верхнего или ветки).
function moveStep(ps,d){
  const pp=ruleParsePath(ps),i=pp[pp.length-1],np=[...pp.slice(0,-1),i+d].join(".");
  let moved=false;
  ruleLiveMsgSet(`${i18n("Пункт перемещён на позицию")} ${ruleNumPath([...pp.slice(0,-1),i+d])}`);
  ruleEdit(r=>{const l=ruleThenList(r,ps),j=i+d;if(!l||j<0||j>=l.length)return;[l[i],l[j]]=[l[j],l[i]];moved=true});
  if(!moved){ruleLiveMsgSet("");return}
  // Пункт стал на новое место: фокус — на ту же кнопку по новому пути, а если она недоступна (край списка) — на парную.
  const q=k=>[...document.querySelectorAll("button[data-fk]")].find(x=>x.dataset.fk===k&&!x.disabled);
  (q(`mv:${np}:${d}`)||q(`mv:${np}:${-d}`))?.focus({preventScroll:true});
}
// Условия «При условии».
function addCond(){ruleEdit(r=>{(r.cond=r.cond||[]).push(condNew((COND_KINDS.find(condDeclared)||COND_KINDS[0]).kind))})}
function delCond(i){ruleEdit(r=>{r.cond.splice(i,1)})}
function condKindSet(i,v){ruleEdit(r=>{const c=r.cond[i];if(c&&c.kind!==v)r.cond[i]=condNew(v,c)})}
function condSet(i,f,v){ruleEdit(r=>{const c=r.cond[i];if(c)c[f]=f==="val"?v==="true":v})}
// Условие «Время» ссылается на расписание из библиотеки; «Задать только здесь…» — местное расписание правила.
function condSched(i,v){
  const r=curRule();if(!r||!r.cond[i])return;
  if(v==="__new"||v==="__here"){
    const base=schById(r.cond[i].sched),d=v==="__here"?schBlank({from:base,own:{k:"rule",id:r.id},name:`${r.name} — ${i18n("время")}`}):schBlank();
    schDlgOpen(d.id,{draft:d,isNew:true,onSave:id=>ruleEdit(x=>{if(x.cond[i]&&x.cond[i].kind==="time")x.cond[i].sched=id})});
    paint();return;
  }
  ruleEdit(x=>{x.cond[i].sched=v});
}
function condSchedEdit(i){const r=curRule(),c=r&&r.cond[i];if(c&&schById(c.sched))schDlgOpen(c.sched,{from:{k:"rule",id:r.id}})}
function ruleSetManual(on){ruleEdit(r=>{r.run={mode:on?"manual":"always",modes:[]}})}
function selHtml(opts,cur,on,label){return`<select ${label?`aria-label="${escHtml(i18n(label))}" `:""}${onEv("change",on)}>${opts.map(([v,l,dis])=>`<option value="${escHtml(v)}" ${String(v)===String(cur)?"selected":""} ${dis?"disabled":""}>${escHtml(i18n(l))}</option>`).join("")}</select>`}
// Поле устройства — кнопка, а не текст: имя набрать нельзя, можно только выбрать
// существующее. «↗» рядом ведёт к самому устройству.
function refFieldHtml(slot,i,ref,ph){
  const it=ruleSlotItem(slot,i),dt=it?ruleSlotKind(slot,it).devTypes:RULE_DEVTYPES;
  const bad=refBroken(ref),group=refIsGroup(ref);
  // «↗» — к единственному устройству или к самой области; у набора — «Состав (N)».
  const go=ref&&!bad?(group?(/^(folder|server|domain|archive):/.test(ref)?ref.slice(ref.indexOf(":")+1):""):(refNode(ref)?.id||"")):"";
  const hint=`${rulePickTitle(slot,it||{})}…`,live=group&&!bad&&refParts(ref).inc.some(refIsArea);
  return`<div class="rl-f"><div class="rl-ref"><button type="button" class="btn s rl-pick ${bad?"bad":""}" ${onEv("click",["rulePickRef",`${slot}`,`${i}`])} data-tip="${escHtml(ref?ruleRefTitle(ref,dt):hint)}">${escHtml(ref?refLabel(ref,dt,slot):hint)}</button>${go?`<button type="button" class="lk rl-go" data-tip="${i18n("Открыть в «Оборудовании»")}" ${onEv("click",["ruleGoDevice",`${go}`])}>${lu("square-arrow-out-up-right")}</button>`:""}${group?`<button type="button" class="lk lk-act rl-comp-lk" ${onEv("click",["ruleCompOpen",`${slot}`,`${i}`])}>${i18n("Состав")} (${refNodes(ref,dt).length})</button>`:""}</div>${live?`<div class="sub rl-live">${i18n(ruleNounOf(dt)[4])} ${i18n("области войдут сами")}</div>`:""}</div>`;
}
// Группы в списке событий: длинный плоский список читать трудно. Группу задаёт вид источника события и таблица кодов
// системных событий, а не шаблон кода: событие детектора камеры не попадает в группы СКУД (прототип 149, F264, F268)
const TRIG_SYS={"io.input":"СКУД: входы","output.on":"СКУД: выходы","output.off":"СКУД: выходы","unit":"СКУД: события",
  "volume.error":"Работоспособность: архивы","volume.ok":"Работоспособность: архивы",
  "device.lost":"Работоспособность: камеры, связь","device.restored":"Работоспособность: камеры, связь","device.auth":"Работоспособность: камеры, связь","silent":"Работоспособность: камеры, связь",
  "load.high":"Работоспособность: серверы, нагрузка",
  "server.down":"Работоспособность: серверы, связь и лицензия","server.up":"Работоспособность: серверы, связь и лицензия","license.lost":"Работоспособность: серверы, связь и лицензия","license.ok":"Работоспособность: серверы, связь и лицензия",
  "device.enabled":"Камера: состояние","device.disabled":"Камера: состояние","segment.lost":"Запись и архив",
  "text":"Источники событий","sched.edge":"Расписание"};
const TRIG_SYS_PREFIX=[["arm.","Камера: состояние"],["ptz.","Камера: состояние"],["rec.","Запись и архив"],["replication.","Запись и архив"],["alarm","Тревоги"]];
function trigGroup(k){
  // Регистр кода не важен: ALARM контроллера — тоже «Тревоги»
  const c=String(k.kind||"").toLowerCase(),g=TRIG_SYS[c]||(TRIG_SYS_PREFIX.find(([p])=>c.startsWith(p))||[])[1];
  if(g)return g;
  const ks=k.kinds||[];
  if(ks.some(x=>/^(security_controller|acfa_)/.test(x)))return"СКУД: события";
  if(k.sub==="det"||ks.some(x=>/^(camera|det|subdet)$/.test(x)))return"Детекторы и распознавание";
  return ks.length?kindText(ks[0]):"Детекторы и распознавание";
}
const TRIG_GROUPS=["Детекторы и распознавание","Тревоги","СКУД: входы","СКУД: выходы","СКУД: события",
  "Работоспособность: архивы","Работоспособность: камеры, связь","Работоспособность: серверы, нагрузка","Работоспособность: серверы, связь и лицензия",
  "Камера: состояние","Запись и архив","Источники событий","Расписание"];
// Родитель «Работоспособность системы» и четыре подгруппы (в списке optgroup не вкладывается — там они плоские)
const TRIG_HEALTH="Работоспособность системы";
const TRIG_HEALTH_SUBS=[["Работоспособность: архивы","Архивы"],["Работоспособность: камеры, связь","Камеры: связь"],["Работоспособность: серверы, нагрузка","Серверы: нагрузка"],["Работоспособность: серверы, связь и лицензия","Серверы: связь и лицензия"]];
// Известные группы по порядку, затем группы незнакомых видов (по подписи вида) в порядке появления
function trigGroupList(groups){return[...TRIG_GROUPS,...new Set(groups.filter(g=>!TRIG_GROUPS.includes(g)))]}
// first — пустой первый пункт (список «Добавить событие…»): k тогда не выбран
function trigSelHtml(k,on,label,first){
  const cur=k?TRIGGER_KINDS.indexOf(k):-1,opts=kindOpts(TRIGGER_KINDS,trigDeclared,k).map(([v,l])=>({v,l,g:trigGroup(TRIGGER_KINDS[v])}));
  return`<select aria-label="${escHtml(i18n(label))}" ${onEv("change",on)}>${first?`<option value="" selected>${escHtml(i18n(first))}</option>`:""}${trigGroupList(opts.map(x=>x.g)).map(g=>{const o=opts.filter(x=>x.g===g);return o.length?`<optgroup label="${escHtml(i18n(g))}">${o.map(x=>`<option value="${x.v}" ${x.v===cur?"selected":""} data-find="${escHtml(trigFind(TRIGGER_KINDS[x.v]))}"${trigFindAlias(TRIGGER_KINDS[x.v])?` data-find-alias="${escHtml(trigFindAlias(TRIGGER_KINDS[x.v]))}"`:""}>${escHtml(i18n(x.l))}</option>`).join("")}</optgroup>`:""}).join("")}</select>`;
}
// Слова для поиска события: значения его полей («диск» находит «Сервер: порог нагрузки»), у поля расписания — имена
// общих и встроенных расписаний («ночь» находит «Расписание: начало или конец»). Подписи полей («С», «По») не берём:
// строка поиска говорит «есть значение «…»»
// Событие вида объекта находят и по виду («реле» — «Выход: включился»), и по имени объекта («POS» — «Источник
// событий: текст»), проход за человека 2026-12-08
// Слова поиска события, которых нет в его имени: прежнее имя, по которому событие ищут пользователи Axxon One.
// Ключ — начало id события (до точки). Слово только ищет: оно идёт в data-find-alias, а подсказка «есть значение …»
// списка (cbxWhy, js/long-list.js) читает только data-find
// «POS», «чек», «касса» — событие источника событий (касса): объекты источников не в дереве, имя объекта его не находит
// (проход за человека 2026-12-10)
// «хранилище» — события тома («Архив: ошибка тома»): том — часть хранилища (проход за человека 2026-12-10)
const TRIG_FIND_WORDS={replication:["репликация"],text:["POS","касса","чек"],volume:["хранилище"]};
function trigFindAlias(k){return(TRIG_FIND_WORDS[String(k?.kind||"").split(".")[0]]||[]).map(x=>i18n(x)).join("|")}
function trigFind(k){
  const ms=k?.match||[],sch=ms.some(m=>m.ft==="sched")?SCHEDS.filter(s=>!s._gone&&!s.own).map(s=>s.name):[];
  // Имена объектов — не у камер: имя камеры нашло бы все события камер
  const kn=(k?.kinds||[]).filter(x=>KINDS.has(x)),names=kn.length?trigKindNames():null;
  const own=kn.filter(x=>x!=="camera").flatMap(x=>[kindText(x),...names.get(x)||[]]);
  return[...new Set([...ms.flatMap(m=>Object.values(m.names||{})).filter(x=>typeof x==="string").map(x=>i18n(x)),...sch,...own].filter(x=>typeof x==="string"&&x.length>1))].join("|");
}
// Имена загруженных объектов по виду: память правил (ruleMemo) — сброс при смене дерева (ruleIdxDrop), не на каждую
// перерисовку (ревью прототипа 146)
function trigKindNames(){
  return ruleMemo("kindNames",()=>{
    const m=new Map();
    ruleIdxGet().byId.forEach(({n})=>{const kn=nodeKind(n);if(!kn||kn==="camera")return;const l=m.get(kn)||[];l.push(locName(n));m.set(kn,l)});
    return m;
  });
}
// Значение поля в списке — с подписью поля: «Пол: мужской», как пункт «Пол: любое»
function evOptName(k,m,o){const t=matchOptLabel(m,o);return k.gen&&m.label!==m.id?`${i18n(m.label)}: ${t}`:t}
function triggerRowHtml(t,i,n){
  const k=triggerKind(t);
  return`<div class="rl-row" data-rs="when:${i}">
    <div class="rl-n">${i18n(n)}</div>
    <div class="rl-f">${trigSelHtml(k,`setTriggerKind(${i},this.value)`,`${i18n("Вид события")} ${i+1}`)}</div>
    ${refFieldHtml("when",i,t.ref)}
    ${matchSelsHtml(k,t.match,(id,b)=>`setTriggerField(${i},'${id}',this.value${b?`,'${b}'`:""})`,t.ref)}
    ${matchExtraHtml(k,t.match,["setTriggerExtra",i,onEv.value])}
    <button type="button" class="btn s btn-icon" data-tip="${i18n("Убрать")}" aria-label="${i18n("Убрать")}" ${onEv("click",["delTrigger",i])}>${lu("x")}</button>
  </div>`;
}
// Прочие поля события — объектом JSON: match открыт, значения сравниваются строго, с типом ({"pass": 3})
function matchExtra(k,match){const known=new Set(k.match.map(m=>m.id));return Object.fromEntries(Object.entries(match||{}).filter(([id])=>!known.has(id)))}
function matchExtraHtml(k,match,on){
  const x=matchExtra(k,match),has=Object.keys(x).length>0;
  return`<details class="rl-f rl-mx" ${has?"open":""}><summary>${i18n("Поля события")}</summary><input type="text" placeholder='{"pass": 3}' aria-label="${i18n("Поля события, JSON")}" value="${escHtml(has?JSON.stringify(x):"")}" ${onEv("change",on)}></details>`;
}
function matchExtraParse(k,match,text){
  let x={};
  if(text.trim()){
    try{x=JSON.parse(text)}catch(e){x=null}
    if(!x||typeof x!=="object"||Array.isArray(x)){toast("Нужен объект JSON: {\"поле\": значение}");return null}
  }
  const keep=Object.fromEntries(Object.entries(match||{}).filter(([id])=>k.match.some(m=>m.id===id)));
  return{...keep,...x};
}
function setTriggerExtra(i,text){const t=curRule().when[i],m=matchExtraParse(triggerKind(t),t.match,text);if(m)ruleEdit(r=>{r.when[i].match=m})}
function setWevExtra(ps,text){ruleEdit(r=>{const c=ruleThenAt(r,ps);if(!c||!c.ev)return;const m=matchExtraParse(triggerKind(c.ev),c.ev.match,text);if(m)c.ev.match=m})}
// Уточнения события («Вход №», «Состояние»): on(id) — обработчик выбора.
// Запись списка в условии — поле поиска (comboHtml): в списке тысячи записей, обычный выбор их не вместит
function ruleEntComboHtml(m,match,on){
  const s=on(m.id),mm=s.match(/^(\w+)\((.*),this\.value\)$/);if(!mm)return"";
  const args=mm[2].split(",").map(a=>/^'.*'$/.test(a)?a.slice(1,-1):isNaN(+a)?a:+a);
  return comboHtml({src:"lstent",ctx:{listId:match.listId},value:match[m.id]||"",on:[mm[1],...args],head:[["",`${i18n(m.label)}: ${i18n(m.any)}`]],ph:i18n("Найти запись: имя или номер…"),inline:false,aria:i18n(m.label)});
}
function matchSelsHtml(k,match,on,ref){
  return k.match.filter(m=>!m.off?.(match||{})&&!m.hide?.(match||{})).map(m=>m.ft&&m.ft!=="enum"?evFieldHtml(k,m,match||{},on,ref):m.ent?`<div class="rl-f rl-ent">${ruleEntComboHtml(m,match||{},on)}</div>`:`<div class="rl-f">${selHtml([["",m.any?`${i18n(m.label)}: ${i18n(m.any)}`:m.dyn&&(m.off||m.det)?`${i18n(m.label)}: ${i18n("любой")}`:k.gen&&m.label!==m.id?`${i18n(m.label)}: ${i18n("любое")}`:""+i18n("любое")]].concat(m.dyn?m.dyn(ref,match||{}):m.opts.map(o=>[String(o),m.names?evOptName(k,m,o):`${i18n(m.pre).replace(/^./,c=>c.toUpperCase())} ${o}`])),(match||{})[m.id]==null?"":String((match||{})[m.id]),on(m.id),m.pre||m.id)}</div>`).join("");
}
// ── «При условии» ──
function condRowHtml(c,i){
  const k=condKind(c);
  let body="";
  if(c.kind==="time"){
    const r=curRule(),s=schById(c.sched);
    body=`<div class="rl-f">${schPickHtml(c.sched,`condSched(${i},this.value)`,r?{k:"rule",id:r.id}:null,`${i18n("Расписание условия")} ${i+1}`)}</div>
    ${s?`<button type="button" class="btn s" ${onEv("click",["condSchedEdit",i])}>${i18n(s.builtin?"Посмотреть…":"Изменить…")}</button>`:""}
    <div class="sub rl-cond-sub">${s?`${escHtml(schText(s))} · ${i18n(schActive(s)?"сейчас действует":"сейчас не действует")}`:i18n("Расписание удалено. Выбрать другое расписание")}</div>
    <div class="sub rl-cond-sub">${i18n("Правило работает только в это время. Режим может выключить правило. Отметить режимы в блоке «Выключают режимы» ниже.")}</div>`;
  }
  else{
    body=refFieldHtml("cond",i,c.ref);
    if(c.kind==="armed")body+=`<div class="rl-f">${selHtml([["true","на охране"],["false","снята с охраны"]],c.val===false?"false":"true",`condSet(${i},'val',this.value)`,`${i18n("Состояние охраны")} ${i+1}`)}</div>`;
  }
  return`<div class="rl-row" data-rs="cond:${i}"><div class="rl-n">${i18n(i===0?"Если":curRule()&&curRule().condAny?"или":"и")}</div><div class="rl-f">${selHtml(kindOpts(COND_KINDS,condDeclared,k,x=>x.kind),k.kind,`condKindSet(${i},this.value)`,`${i18n("Вид условия")} ${i+1}`)}</div>${body}
    <button type="button" class="btn s btn-icon" data-tip="${i18n("Убрать")}" aria-label="${i18n("Убрать")}" ${onEv("click",["delCond",i])}>${lu("x")}</button></div>`;
}
// ── «То»: дерево действий и шагов ──
// Вид пункта — один список по группам: действия каталога и шаги. Шаг с ветками не предлагается на предельной глубине.
// first — пустой первый пункт (список «Добавить действие…»): it тогда нет, вид не выбран
function stepKindSel(it,ps,depth,num,first){
  const cur=!it?"":it.ctl?"c:"+it.ctl:"a:"+ACTION_KINDS.indexOf(actionKind(it));
  const all=[...ACTION_KINDS.map((k,j)=>({k,v:"a:"+j})),...CTL_KINDS.map(k=>({k,v:"c:"+k.ctl,br:k.br.length}))];
  const grp=g=>{
    const on=x=>x.k.ctl?ctlDeclared(x.k):actDeclared(x.k);
    const o=all.filter(x=>x.k.grp===g&&(x.v===cur||on(x)&&(!x.br||depth<RULE_DEPTH)));
    return o.length?`<optgroup label="${escHtml(i18n(g))}">${o.map(x=>{const al=x.k.ctl?"":actFindAlias(x.k);return`<option value="${x.v}" ${x.v===cur?"selected":""}${al?` data-find-alias="${escHtml(al)}"`:""}>${escHtml(i18n(x.k.label))}${on(x)?"":` (${i18n(RULE_OFF)})`}</option>`}).join("")}</optgroup>`:"";
  };
  if(first)return`<select data-fk="add:${ps}" ${onEv("change",["addItemKind",`${ps}`,onEv.value])} aria-label="${i18n(first)}"><option value="" selected>${escHtml(i18n(first))}…</option>${STEP_GROUPS.map(grp).join("")}</select>`;
  return`<select data-ks="${ps}" ${onEv("change",["setStepKind",`${ps}`,onEv.value])} aria-label="${i18n("Вид пункта")} ${num||""}">${STEP_GROUPS.map(grp).join("")}</select>`;
}
// Слова поиска действия, которых нет в его имени: «почта» находит «Отправить письмо» (проход за человека 2026-12-10).
// Ключ — action. Слово только ищет, как TRIG_FIND_WORDS у событий
const ACT_FIND_WORDS={email:["почта","e-mail","email"],push:["уведомление","телефон","AxxonNet"],tg:["телеграм"],
  http:["HTTP","webhook"],record:["запись"],replicate:["копирование","копировать"],output:["выход"]};
function actFindAlias(k){return(ACT_FIND_WORDS[k?.action]||[]).map(x=>i18n(x)).join("|")}
// Текст с переменными: поле, ряд кнопок {…} (вставка в позицию курсора) и «Пример» из последнего запуска.
// Необязательные поля подписаны одинаково: «… (необязательно)».
function ruleFLabel(f){return f.req===false&&!/необязательно/.test(f.label)?`${f.label} (необязательно)`:f.label}
function tplFieldHtml(r,a,ps,f){
  const id="rlt-"+ps.replace(/\./g,"-")+"-"+f.id,v=a[f.id]??"",last=ruleRealFires(r.id)[0],has=/\{[^{}]+\}/.test(v);
  // Одна кнопка «{…}» справа в поле: меню переменных. mousedown не отнимает фокус и курсор у поля.
  return`<div class="rl-f rl-tplf"><div class="rl-tpli"><input type="text" id="${id}" placeholder="${i18n(ruleFLabel(f))}" aria-label="${i18n(ruleFLabel(f))}" value="${escHtml(v)}" ${onEv("change",["setActionField",`${ps}`,`${f.id}`,onEv.value])}>
    <button type="button" class="rl-vb" aria-haspopup="menu" aria-label="${i18n("Вставить переменную")}" data-tip="${i18n("Вставить переменную")}" ${onEv("mousedown",onEv.prevent)} ${onEv("click",["ruleVarMenu",onEv.el])}>{…}</button>
    <div class="rl-vmenu" role="menu" hidden>${[...TPL_VARS.map(x=>[x,""]),...ruleTplCheckVars(ruleChecksAbove(r,ps)).map(x=>[x.name,textOf(x.label)])].map(([x,tip])=>`<button type="button" role="menuitem"${tip?` data-tip="${escHtml(i18n(tip))}"`:""} ${onEv("mousedown",onEv.prevent)} ${onEv("click",["ruleTplIns",`${ps}`,`${f.id}`,`${id}`,`{${x}}`])}>{${x}}</button>`).join("")}</div></div>
    <div class="sub rl-ex ${has?"on":""}">${i18n("Пример")}: ${escHtml(ruleTplFill(v,ruleVarsOf(r,last,true)))}</div></div>`;
}
function ruleVarMenu(b){
  const m=b.parentElement.querySelector(".rl-vmenu"),open=m.hidden;
  document.querySelectorAll(".rl-vmenu").forEach(x=>x.hidden=true);
  m.hidden=!open;
}
onListen(import.meta.url,document,"click",e=>{if(!e.target.closest||!e.target.closest(".rl-vb"))document.querySelectorAll(".rl-vmenu").forEach(x=>x.hidden=true)});
function ruleTplIns(ps,fid,id,tok){
  const el=document.getElementById(id);if(!el)return;
  const s=el.selectionStart??el.value.length,e=el.selectionEnd??s,pos=s+tok.length;
  setActionField(ps,fid,el.value.slice(0,s)+tok+el.value.slice(e));
  const n=document.getElementById(id);if(n){n.focus();n.setSelectionRange(pos,pos)}
}
// «События конца»: строка — событие и, если нужно, объект (пусто — камера шага); до maxItems строк
function ruleEndFieldHtml(k,a,ps){
  const list=a.endEvents||[],max=ruleEndMax(k),codes=TRIGGER_KINDS.filter(x=>!x.stray&&trigDeclared(x)&&x.sub!=="client");
  const evSel=(e,j)=>{
    const opts=codes.map(x=>({v:x.kind,l:x.label,g:trigGroup(x)})),cur=e.event;
    if(cur&&!opts.some(x=>x.v===cur))opts.push({v:cur,l:cur,g:TRIG_GROUPS[0]});
    return`<select class="rl-end-ev" aria-label="${i18n("Событие конца")} ${j+1}" ${onEv("change",["ruleEndSet",`${ps}`,`${j}`,"event",onEv.value])}>${trigGroupList(opts.map(x=>x.g)).map(g=>{const o=opts.filter(x=>x.g===g);return o.length?`<optgroup label="${escHtml(i18n(g))}">${o.map(x=>`<option value="${escHtml(x.v)}" ${x.v===cur?"selected":""}>${escHtml(i18n(x.l))}</option>`).join("")}</optgroup>`:""}).join("")}</select>`;
  };
  const rows=list.map((e,j)=>{
    const n=e.ref?ruleNodeById(e.ref):null,bad=!!e.ref&&!n,need=ruleEndNoObj(e),lab=n?locName(n):bad?`⚠ ${i18n("удалено")}`:need?i18n("Выберите объект"):i18n("Камера этого шага");
    return`<div class="rl-end">${evSel(e,j)}<button type="button" class="btn s rl-pick rl-end-obj ${bad||need?"bad":""}" ${onEv("click",["rulePickRef","eev",`${ps}#${j}`])} data-tip="${i18n("Объект, чьё событие кончает запись")}">${escHtml(lab)}</button>`
      +`${e.ref?`<button type="button" class="btn s btn-icon" ${onEv("click",["ruleEndSet",`${ps}`,`${j}`,"ref",""])} data-tip="${i18n("Вернуть камеру этого шага")}" aria-label="${i18n("Вернуть камеру этого шага")}">${lu("rotate-ccw")}</button>`:""}`
      +`<button type="button" class="btn s btn-icon" ${onEv("click",["ruleEndDel",`${ps}`,`${j}`])} data-tip="${i18n("Убрать событие конца")}" aria-label="${i18n("Убрать событие конца")} ${j+1}">${lu("x")}</button></div>`;
  }).join("");
  const hint=a.dur==="endEvent"?"Запись кончается на первом событии из списка.":"Запись кончается на первом событии из списка. Если список пуст, запись кончается, когда кончится событие в «Если».";
  return`<div class="rl-f rl-endev"><div class="rl-endh sub">${i18n("События конца")}</div>${rows}<div class="rl-end-foot"><button type="button" class="btn s" ${list.length>=max?"disabled":""} ${onEv("click",["ruleEndAdd",`${ps}`])}>${i18n("Добавить событие конца")}</button><span class="sub">${i18n(hint)}${list.length>=max?` ${i18n("Больше событий нельзя.")}`:""}</span></div></div>`;
}
function ruleEndAdd(ps){ruleEdit(r=>{const a=ruleThenAt(r,ps);if(!a)return;a.endEvents=a.endEvents||[];if(a.endEvents.length>=ruleEndMax(actionKind(a)))return;a.endEvents.push({event:(r.when||[]).map(t=>t.kind).find(c=>TRIGGER_KINDS.some(x=>!x.stray&&x.kind===c))||(TRIGGER_KINDS.find(x=>!x.stray&&trigDeclared(x)&&x.sub!=="client")||{}).kind||"",ref:""})})}
function ruleEndSet(ps,j,f,v){ruleEdit(r=>{const a=ruleThenAt(r,ps),e=a&&(a.endEvents||[])[+j];if(!e)return;e[f]=v;if(f==="event"&&e.ref){const k=TRIGGER_KINDS.find(x=>x.kind===v);if(k&&!ruleNodeById(e.ref)||k&&!typeIn(ruleNodeById(e.ref),k.devTypes))e.ref=""}})}
function ruleEndDel(ps,j){ruleEdit(r=>{const a=ruleThenAt(r,ps);if(a&&a.endEvents)a.endEvents.splice(+j,1)})}
function actFieldsHtml(a,ps){
  const r=curRule(),k=actionKind(a),via=k.via&&find(k.via)?.n;
  const h=k.fields.filter(f=>(!f.on||f.on(a))&&ruleFieldShown(k,f,a)).map(f=>{
    if(f.id==="ref")return refFieldHtml("then",ps,a.ref);
    const v=a[f.id]??"",on=`setActionField('${ps}','${f.id}',this.value)`;
    if(f.tpl)return tplFieldHtml(r,a,ps,f);
    if(f.endEv)return ruleEndFieldHtml(k,a,ps);
    const dyn=f.dyn?f.dyn(a):null;
    if(dyn)return`<div class="rl-f">${selHtml(v===""&&!dyn.some(x=>x[0]==="")?[["","Выберите…"],...dyn]:dyn,v,on,f.label)}</div>`;
    if(f.sel==="recip")return ruleRecipHtml(v,on,f.label);
    if(f.sel||f.opts){
      let opts=f.sel==="layout"?RULE_LAYOUTS.map(x=>[x,x]):f.sel==="role"?accRoles().map(x=>[x.id,x.n]):f.sel==="rule"?rules.filter(x=>x.id!==r.id).map(x=>[x.id,x.name])
        :f.opts.map(o=>Array.isArray(o)?o:[o,o]);
      // Пустой обязательный выбор не показывает первый пункт: иначе на экране «1», а правило — с ошибкой «не заполнено поле».
      if(f.sel||f.req!==false&&v==="")opts=[["","Выберите…"],...opts];
      const rf=ruleRefField(k,f.id);
      if(rf&&rf.options?.length&&f.id==="dur")opts=opts.filter(([x])=>x===""||x===a.dur||rf.options.includes(x));
      if(f.id==="dur")opts=opts.map(([x,l])=>[x,l,x==="event"&&a.dur!=="event"&&!ruleHasEnds(r)]);   // «пока идёт событие» — только при событии с концом
      const cur=f.id==="dur"?a.dur||"min":v;
      return`<div class="rl-f">${selHtml(opts,cur,on,f.label)}</div>`;
    }
    return`<div class="rl-f"><input type="text" placeholder="${i18n(ruleFLabel(f))}" aria-label="${i18n(ruleFLabel(f))}" data-tip="${i18n(ruleFLabel(f))}" value="${escHtml(v)}" ${onEv("change",on)}></div>`;
  }).join("");
  return h+actAlarmSrvNote(r,k)+actAlarmCamNote(r,k,a)+actAlarmWhoNote(k,a)+ruleParamsHtml(a,ps,k)+(via?ruleViaHtml(via):"");
}
// Оповещатель действия: настроен ли он. Строка дерева не несёт режима и SMTP-сервера — консоль читает объект один раз
// («через «Email-оповещатель»» не говорил, уйдёт ли письмо: проход за человека 2026-12-10)
// Узел, а не id: дерево перечитали — новая строка читается снова. Чтение не удалось — нейтральная строка без режима
const ruleViaAsked=new WeakSet(),ruleViaFailed=new WeakSet();
function ruleViaHtml(via){
  if(via._row&&!ruleViaAsked.has(via)){ruleViaAsked.add(via);hwFull(via.id).catch(()=>ruleViaFailed.add(via)).finally(()=>{if(app==="rules")paint()})}
  const down=ruleDevDown(via),mode=EMAIL_MODE_CODE[via.mode]||via.mode,nm=escHtml(locName(via));
  const bad=!!down||mode==="smtp"&&!via.smtp;
  const txt=down?`${i18n("Письмо не уйдёт")}: ${escHtml(down)}.`
    :via._row?`${i18n("Письмо уходит через")} «${nm}».${ruleViaFailed.has(via)?"":` ${i18n("Консоль читает настройки оповещателя…")}`}`
    :mode==="smtp"&&!via.smtp?`${i18n("Письмо не уйдёт: у")} «${nm}» ${i18n("не задан SMTP-сервер")}.`
    :mode==="smtp"?`${i18n("Письмо уходит через")} «${nm}». ${i18n("SMTP-сервер")}: ${escHtml(via.smtp)}.`
    :mode==="axxonnet"?`${i18n("Письмо уходит через")} «${nm}». ${i18n("Режим")}: ${i18n("облачный AxxonNet")}.`
    :`${i18n("Письмо уходит через")} «${nm}».`;
  return`<div class="rl-f sub rl-via ${bad?"bad":""}">${txt} <button type="button" class="lk" ${onEv("click",["ruleGoDevice",`${via.id}`])}>${i18n("Открыть оповещатель")}</button></div>`;
}
// Получатель push: пользователь (логин) или роль («role:<id>»), как «Кому» в Axxon One: пользователь или роль
// (Send push notification, пункт To). Пользователей и роли список берёт из «Доступа»: «Доступ» ещё не открывали —
// консоль загружает его один раз. Прежнее значение, которого нет в списке, остаётся пунктом (проход за человека 2026-12-10)
let ruleRecipAsked=false;
// Данные «Доступа» для формы правила: «Доступ» ещё не открывали — консоль загружает его один раз
function ruleAccNeed(){if(!accShown&&!ruleRecipAsked&&!accDenied&&can("getAccess")){ruleRecipAsked=true;accLoad().then(()=>{if(app==="rules"||app==="acc")paint();if(accDenied)renderRail()})}}
function ruleRecipHtml(v,on,label){
  ruleAccNeed();
  const roles=accDenied||accDown?[]:accRoles().map(x=>[`role:${x.id}`,x.n]),users=accDenied||accDown?[]:accUsers().filter(u=>u.on!==false).map(u=>[u.login,u.name&&u.name!==u.login?`${u.login} — ${u.name}`:u.login]);
  // Нет данных «Доступа» (нет права, сервер не отдал) — прежнее текстовое поле: получателя всё равно можно вписать
  if(!users.length)return`<div class="rl-f"><input type="text" placeholder="${i18n(label)}" aria-label="${escHtml(i18n(label))}" data-tip="${escHtml(i18n("Ввести логин пользователя. Список пользователей и ролей недоступен: нет данных раздела «Доступ»."))}" value="${escHtml(v)}" ${onEv("change",on)}></div>`;
  const known=v===""||roles.some(x=>x[0]===v)||users.some(x=>x[0]===v);
  const o=([x,l])=>`<option value="${escHtml(x)}" ${x===v?"selected":""}>${escHtml(l)}</option>`;
  return`<div class="rl-f"><select aria-label="${escHtml(i18n(label))}" data-tip="${escHtml(i18n("Выбрать пользователя или роль. Сервер отправляет push-уведомление в приложение AxxonNet."))}" ${onEv("change",on)}>
    <option value="" ${v?"":"selected"}>${i18n("Выберите…")}</option>${known?"":o([v,v])}
    ${roles.length?`<optgroup label="${escHtml(i18n("Роли"))}">${roles.map(o).join("")}</optgroup>`:""}${users.length?`<optgroup label="${escHtml(i18n("Пользователи"))}">${users.map(o).join("")}</optgroup>`:""}</select></div>`;
}
function ruleRecipName(v){
  if(String(v).startsWith("role:"))return i18n("роль «{n}»").replace("{n}",ruleRoleName(v.slice(5)));
  return v;
}
// Тревога в правиле с событием сервера: тревога — на камере, по одной на каждую камеру цели. Одно сообщение о сервере —
// уведомление (проход за человека 2026-12-08: «на сервер — 20 тревог»)
function actAlarmSrvNote(r,k){
  if(k.action!=="alarm"||!(r?.when||[]).some(w=>rulePkSrvDt(triggerKind(w).devTypes)))return"";
  const ntf=ACTION_KINDS.filter(x=>x.sub==="ntf"&&["push","email","tg"].includes(x.action)&&actDeclared(x)).map(x=>`«${i18n(x.label)}»`);
  return`<div class="sub rl-cond-sub">${escHtml(i18n("Сервер поднимает тревогу на каждой выбранной камере: одна тревога на каждую камеру."))}${ntf.length?` ${escHtml(i18n("Чтобы получить одно сообщение о событии сервера, добавьте действие"))}: ${escHtml(ntf.join(", "))}.`:""}</div>`;
}
// Кто увидит тревогу: операторы, чья роль даёт право на тревоги и видит камеру (контракт: Role.global.alert, камера сужает
// через visibleFrom.cam). Роли с правом на тревоги — из «Доступа», как получатели push (проход за человека 2026-12-10)
// Выбрана одна камера — ссылка на её вкладку «Доступ»: там список людей, которые видят камеру (второй проход 2026-12-10:
// «роли названы, а кто из людей — не видно»)
function actAlarmWhoNote(k,a){
  if(k.action!=="alarm")return"";
  const cam0=a?.ref&&a.ref!=="$src"&&!refIsGroup(a.ref)?refNode(a.ref):null,cam=cam0&&handCam(cam0)?cam0:null,dom=cam?deviceDomain(cam.id):null;
  // Права роли на одну камеру (исключения для объекта) приходят с полной загрузкой «Прав»: без неё список ролей — общий
  if(cam&&dom&&!accShown||!accRoles().length)ruleAccNeed();
  const off=accDenied||accDown||!accRoles().length,full=!!(cam&&dom&&accFullOk);
  const alert=off?[]:accRoles().filter(x=>x.own&&(x.own.unr||x.own.alert&&x.own.alert!=="FORBID"));
  const rs=(full?alert.filter(r=>accVisible("cam",accRoleCam(r,cam.id,dom).lv)):alert).map(x=>`«${x.n}»`);
  // Роли, которые видят камеру без права на тревоги, и роли с правом, которым камера закрыта: чтобы «Доступ» камеры не
  // читался как спор с этим списком (пятый проход 2026-12-10)
  const q=l=>l.map(x=>`«${x.n}»`).join(", ");
  const camNo=full?accRoles().filter(r=>!alert.includes(r)&&accVisible("cam",accRoleCam(r,cam.id,dom).lv)):[],alNo=full?alert.filter(r=>!accVisible("cam",accRoleCam(r,cam.id,dom).lv)):[];
  const why=(camNo.length?` ${i18n("Видят камеру, но без права на тревоги")}: ${q(camNo)}.`:"")+(alNo.length?` ${i18n("Право на тревоги есть, но камеру не видят")}: ${q(alNo)}.`:"");
  const who=off?"":full?(rs.length?` ${i18n("Эту камеру и тревоги видят роли")}: ${rs.join(", ")}.`:` ${i18n("Ни одна роль с правом на тревоги не видит эту камеру.")}`)+why
    :rs.length?` ${i18n("Право на тревоги есть у ролей")}: ${rs.join(", ")}.`:` ${i18n("Права на тревоги нет ни у одной роли.")}`;
  // Люди поимённо: роли не говорят, кто именно увидит тревогу (проход за человека 2026-12-10, цель B — «неполная»)
  const seeR=full?new Set(alert.filter(r=>accVisible("cam",accRoleCam(r,cam.id,dom).lv)).map(r=>r.id)):null;
  const pplU=seeR?accUsers().filter(u=>accUserActive(u)&&accUserRoles(u,true).some(id=>seeR.has(id))):[],ppl=pplU.map(u=>u.login);
  // «Доступ» камеры считает тех, кто видит камеру: разница с этим числом — пользователи без права на тревоги (проход 2026-12-11)
  const camSee=full&&ppl.length?accUsers().filter(u=>accUserActive(u)&&accVisible("cam",accEff(u,cam.id,dom).lv)).length:0;
  const more=camSee>ppl.length?` ${i18n("Ещё {n} видят камеру, но тревогу не увидят: у их ролей нет права на тревоги.").replace("{n}",camSee-ppl.length)}`:"";
  // Пользователей больше одной страницы — список неполный, и «ни один» тогда было бы неправдой
  const part=!!accCursor.users;
  const pplTxt=off||!cam||!dom?"":!full?` ${i18n("Консоль загружает пользователей…")}`:!seeR.size?"":ppl.length?` ${i18n("Тревогу увидят пользователи")}: ${ppl.length}${part?` ${i18n("(консоль загрузила только первую страницу пользователей)")}`:""}.`
    :part?"":` ${i18n("Ни один включённый пользователь не получит эту тревогу.")}`;
  const acc=cam&&tabsFor(cam).some(([t])=>t==="acc");
  // Полный список — раскрытием, как «Показать все» у «не проверено» (ruleSrvToggle): имена поимённо, без перерисовки
  const wid=cam?`who:${cam.id}`:"",open=ruleSrvOpen===wid,sid=`rl-who-${escHtml(cam?.id||"")}`;
  const list=ppl.length?` <button type="button" class="lk lk-act" aria-expanded="${open}" aria-controls="${sid}" ${onEv("click",["ruleWhoToggle",wid,onEv.el])}>${i18n(open?"Скрыть пользователей":"Показать пользователей")}</button>`:"";
  return`<div class="sub rl-cond-sub rl-alarm-who">${escHtml(i18n("Тревогу видят операторы, роль которых даёт право на тревоги и показывает камеру тревоги."))}${escHtml(who)}${escHtml(pplTxt)}${escHtml(more)}${list}${acc?` <button type="button" class="lk" ${onEv("click",["ruleGoDevice",`${cam.id}`,"acc"])}>${i18n("Кто видит камеру")}</button>`:""}</div>`
    +(ppl.length?`<div class="cs-sec${open?"":" closed"}" id="${sid}"><div class="cs-body"${open?"":" inert"}><div class="cs-bin">${ruleWhoHtml(cam.id,alert.filter(r=>seeR.has(r.id)),pplU)}</div></div></div>`:"");
}
// ── «Поднять тревогу»: кто увидит тревогу — группы по ролям и поиск ──
// 300 человек одним списком не прочитать (проход за человека 2026-12-11): группа на роль со счётом, свёрнута; поиск по
// логину и имени раскрывает группы с совпадениями и прячет пустые, итог «Показано N из M». Поиск и раскрытые группы
// помнятся по камере: перерисовка карточки их не сбрасывает. Поиск не перерисовывает карточку — меняет строки на месте
const ruleWhoQ=new Map();      // id камеры → запрос
const ruleWhoOpen=new Set();   // «камера:роль» — группы, раскрытые человеком
function ruleWhoHtml(camId,roles,users){
  const gs=roles.map(r=>({r,us:users.filter(u=>accUserRoles(u,true).includes(r.id))})).filter(g=>g.us.length);
  const q=(ruleWhoQ.get(camId)||"").trim(),words=ruleWhoWords(q),hit=u=>words.every(w=>normText(u.login+" "+(u.name||"")).includes(w));
  const seen=new Set(),all=new Set();
  const row=u=>{const h=hit(u);all.add(u.login);if(h)seen.add(u.login);
    return`<div data-who-t="${escHtml(normText(u.login+" "+(u.name||"")))}" data-who-l="${escHtml(u.login)}" data-who-n="${escHtml(u.name||"")}"${h?"":" hidden"}>${ruleWhoRowText(u.login,u.name,q)}</div>`};
  const body=gs.map(g=>{
    const rows=g.us.map(row).join(""),n=g.us.filter(hit).length;
    const on=words.length?n>0:gs.length===1||ruleWhoOpen.has(`${camId}:${g.r.id}`);
    return`<div class="rl-who-g" data-who-role="${escHtml(g.r.id)}"${words.length&&!n?" hidden":""}><button type="button" class="rl-who-h" aria-expanded="${on}" ${onEv("click",["ruleWhoGroup",camId,g.r.id,onEv.el])}>${lu("chevron-right",14)}<span>«${escHtml(g.r.n)}»</span> <span class="rl-who-c">${ruleWhoCount(n,g.us.length,words)}</span></button><div class="sub rl-who-list"${on?"":" hidden"}>${rows}</div></div>`}).join("");
  // Подпись над группами: без неё роли читались как продолжение ссылки «Кто видит камеру», а поиск не замечали (проход 2026-12-11)
  const sum=gs.reduce((n,g)=>n+g.us.length,0),multi=sum>new Set(gs.flatMap(g=>g.us.map(u=>u.login))).size;
  return`<div class="rl-whom" data-who-cam="${escHtml(camId)}"><p class="rl-who-t">${i18n("Кто увидит тревогу — по ролям. Чтобы увидеть имена, раскрыть роль или найти пользователя по логину или имени.")}</p><input type="search" class="rl-who-q" aria-label="${i18n("Найти пользователя")}" placeholder="${i18n("Найти пользователя по логину или имени")}" value="${escHtml(q)}" ${onEv("input",["ruleWhoFind",camId,onEv.el])}>`
    +body+(multi?`<p class="sub rl-who-m">${i18n("У некоторых пользователей несколько ролей: такой пользователь стоит в каждой своей роли и в итоге считается один раз.")}</p>`:"")+`<p class="sub rl-who-n" aria-live="polite">${ruleWhoTotal(seen.size,all.size,words)}</p></div>`;
}
function ruleWhoWords(q){return normText(q).split(/\s+/).filter(Boolean)}
function ruleWhoCount(n,m,words){return words.length?`${n} ${i18n("из")} ${m}`:String(m)}
function ruleWhoTotal(n,m,words){return words.length?`${i18n("Показано")} ${n} ${i18n("из")} ${m}`:""}
function ruleWhoRowText(login,name,q){return hlText(login,q)+(name&&name!==login?` — ${hlText(name,q)}`:"")}
// «Показать пользователей»: раскрытие, как «Показать все» (ruleSrvToggle), но подпись называет, что раскроется — «Показать все»
// посреди абзаца два прохода подряд принимали за раскрытие того же текста (2026-12-11)
function ruleWhoToggle(id,btn){ruleSrvToggle(id,btn);btn.textContent=i18n(btn.getAttribute("aria-expanded")==="true"?"Скрыть пользователей":"Показать пользователей")}
function ruleWhoGroup(camId,roleId,btn){
  const k=`${camId}:${roleId}`,on=btn.getAttribute("aria-expanded")!=="true";
  if(on)ruleWhoOpen.add(k);else ruleWhoOpen.delete(k);
  btn.setAttribute("aria-expanded",String(on));btn.nextElementSibling.hidden=!on;
}
function ruleWhoFind(camId,el){ruleWhoQ.set(camId,el.value);typeLater("rlwho",()=>ruleWhoApply(el.closest(".rl-whom")))}
// Строки, группы и итог по запросу. Человек с несколькими ролями стоит в каждой своей группе, в итоге считается один раз
function ruleWhoApply(box){
  if(!box)return;
  const camId=box.dataset.whoCam,q=(ruleWhoQ.get(camId)||"").trim(),words=ruleWhoWords(q),gs=box.querySelectorAll(".rl-who-g");
  const all=new Set(),seen=new Set();
  gs.forEach(g=>{
    const btn=g.querySelector(".rl-who-h"),list=g.querySelector(".rl-who-list");let n=0;
    list.querySelectorAll("[data-who-l]").forEach(r=>{
      const hit=words.every(w=>r.dataset.whoT.includes(w));all.add(r.dataset.whoL);
      r.hidden=!hit;if(hit){n++;seen.add(r.dataset.whoL)}
      r.innerHTML=ruleWhoRowText(r.dataset.whoL,r.dataset.whoN,q);
    });
    g.hidden=!!words.length&&!n;
    const on=words.length?n>0:gs.length===1||ruleWhoOpen.has(`${camId}:${g.dataset.whoRole}`);
    btn.setAttribute("aria-expanded",String(on));list.hidden=!on;
    g.querySelector(".rl-who-c").textContent=ruleWhoCount(n,list.children.length,words);
  });
  box.querySelector(".rl-who-n").textContent=ruleWhoTotal(seen.size,all.size,words);
}
// Тревога в правиле, где ни одно событие не от камеры (реле, источник событий, хранилище): тревогу поднимает камера,
// как в Axxon One (RaiseAlertAction.zone — камера). Подсказка говорит, какую камеру выбрать и что делать без камеры
// (проход за человека 2026-12-08: сбой репликации — тревога «на камеры наугад»)
function actAlarmCamNote(r,k,a){
  const w=r?.when||[];
  if(k.action!=="alarm"||a?.ref&&a.ref!=="$src"||!w.length||w.some(x=>{const d=triggerKind(x).devTypes||[];return!d.length||d.includes("camera")||rulePkSrvDt(d)}))return"";
  const ntf=ACTION_KINDS.filter(x=>x.sub==="ntf"&&["push","email","tg"].includes(x.action)&&actDeclared(x)).map(x=>`«${i18n(x.label)}»`);
  return`<div class="sub rl-cond-sub">${escHtml(i18n("Тревогу поднимает камера. Выбрать камеру, которая видит место события."))}${ntf.length?` ${escHtml(i18n("Если камеры там нет, выбрать уведомление: {list}.").replace("{list}",ntf.join(", ")))}`:""}</div>`;
}
// Параметры команды из описания вида — форма по ActionDescriptor.params (те же поля, что у кнопки команды в карточке);
// значения — в пункте (args), правка — черновиком правила
function ruleParamsHtml(a,ps,k){
  if(k.gen&&k.action==="replicateFrom")return hcStepHtml(a,ps,k);
  if(!k.gen||!k.params||!Object.keys(k.params.properties||{}).length)return"";
  const req=new Set(k.params.required||[]),v=a.args||{};
  return`<div class="rl-f rl-params"><div class="g">${sfEntries(k.params).map(([f,p])=>sfFieldHtml("rule",ps,f,p,v[f],{ro:sfReadOnly(p,true),req:req.has(f),schema:k.params})).join("")}</div></div>`;
}
function ruleParamSet(ps,f,v){ruleEdit(r=>{const a=ruleThenAt(r,ps);if(!a)return;a.args=a.args||{};if(v===undefined)delete a.args[f];else a.args[f]=v})}
// Строка пункта: номер («1», «2.1»), вид, поля, «↑ ↓ ✕»; у шага с ветками — блоки веток с отступом и своими кнопками добавления.
function stepRowHtml(it,ps,num,i,n,depth){
  const mv=(d,sym,t,dis)=>`<button type="button" class="btn s btn-icon" data-fk="mv:${ps}:${d}" ${dis?"disabled":""} data-tip="${i18n(t)}" aria-label="${i18n(t)} ${i18n("пункт")} ${num}" ${onEv("click",["moveStep",`${ps}`,d])}>${sym}</button>`;
  const nn=ruleNestCount(it),delLab=nn?`${i18n("Убрать шаг")} ${num} ${i18n("вместе с")} ${nn} ${i18n(plural(nn,"вложенным действием|вложенными действиями|вложенными действиями"))}`:`${i18n("Убрать пункт")} ${num}`;
  const row=`<div class="rl-row" data-rs="then:${ps}"><div class="rl-n">${num}</div><div class="rl-f">${stepKindSel(it,ps,depth,num)}</div>${it.ctl?ctlKind(it).fieldsHtml(it,ps):actFieldsHtml(it,ps)}
    ${mv(-1,lu("arrow-up"),"Выше",i===0)}${mv(1,lu("arrow-down"),"Ниже",i===n-1)}<button type="button" class="btn s btn-icon" data-fk="del:${ps}" data-tip="${escHtml(delLab)}" aria-label="${escHtml(delLab)}" ${onEv("click",["delAction",`${ps}`])}>${lu("x")}</button></div>`;
  return row+ctlBranches(it).map(([b,l])=>`<div class="rl-br" role="group" aria-label="${escHtml(`${i18n("Шаг")} ${num} — ${i18n(l)}`)}"><div class="rl-brh">${i18n(l)}</div>${(it[b]||[]).length?"":`<p class="sub rl-nothing">${i18n("Ничего не делать")}</p>`}${thenListHtml(it[b]||[],`${num}${ruleBrLetter(b)}.`,`${ps}.${b}`,depth+1)}${addBarHtml(`${ps}.${b}`,depth+1)}</div>`).join("");
}
// Ветки нумеруются буквой: «3А.1» — первое действие ветки «если пришло» шага 3, «3Б.1» — «если не пришло».
// Заглавные: строчная «б» в мелком шрифте читается как «6» — «3б.1» выглядело как «36.1».
function ruleBrLetter(b){return{yes:"А",no:"Б"}[b]||b}
function ruleNumPath(path){let o="";path.forEach(x=>{o+=typeof x==="number"?x+1:ruleBrLetter(x)+"."});return o}
function thenListHtml(list,pre,lp,depth){
  return list.map((it,i)=>{const ps=lp?`${lp}.${i}`:String(i);return stepRowHtml(it,ps,`${pre}${i+1}`,i,list.length,depth)}).join("");
}
// «Добавить действие…» — список видов, как «Добавить событие…»: пункт не ставит действие наугад (проход за человека
// 2026-12-08: кнопка «Добавить…» сразу ставила «Записывать»)
function addBarHtml(lp,depth){
  return`<div class="rl-foot"><div class="rl-addev">${stepKindSel(null,lp,depth??(lp?String(lp).split(".").filter(x=>!/^\d+$/.test(x)).length:0),"","Добавить действие")}</div></div>`;
}
// ── Список ──
let ruleFilt="all",ruleTraceKeep=false;
function ruleFiltSet(v){return ruleFilt=v}
function ruleTraceKeepSet(v){return ruleTraceKeep=v}
// «Правила детекторов» (пункт D9): правила с одним событием одного детектора (ruleIsDetRule)
const RULE_FILTS=[["all","Все"],["on","Работают"],["watch","Только журнал"],["off","Выключены"],["err","С ошибками"],["nofire","Не запускались"],["muted","Приглушены"],["det","Правила детекторов"]];
function ruleFiltOk(r,f){
  return f==="on"?r.on&&!r.watch:f==="watch"?r.on&&r.watch:f==="off"?!r.on:f==="err"?ruleIssues(r).length>0:f==="nofire"?!ruleRealFires(r.id).length:f==="muted"?!!ruleMuteNow(r):f==="det"?ruleIsDetRule(r):true;
}
function ruleChipsHtml(){
  return`<div class="rl-chips" role="toolbar" aria-label="${i18n("Фильтр правил")}">${RULE_FILTS.map(([k,l])=>`<button type="button" class="stchip ${ruleFilt===k?"on":""}" ${onEv("click",["ruleFiltPick",`${k}`])}><span class="stchip-lab">${i18n(l)}</span><span class="stchip-cnt">${rules.filter(r=>ruleFiltOk(r,k)).length}</span></button>`).join("")}</div>`;
}
function ruleFiltPick(k){ruleFilt=k;paint()}
// Аside строится при смене раздела, а счётчики чипов меняются с каждой правкой.
function ruleAsideSync(){
  const b=document.querySelector("#aside > .box");if(!b)return;
  const h=asideAdd();if(b.innerHTML!==h)b.innerHTML=h;
}
const RULE_GROUPS=[["event","По событию"],["sched","По расписанию"],["manual","Вручную"]];
function ruleSearchFields(r){return[r.name,ruleSummary(r),...r.when.map(x=>refName(x.ref,triggerKind(x).devTypes,"when")),...(r.cond||[]).map(x=>refName(x.ref,condKind(x).devTypes)),...ruleActs(r).map(x=>refName(x.it.ref,actionKind(x.it).devTypes,"then"))]}
// Подпись режима для всплывающей подсказки строки списка.
const RULE_WATCH_TIP="Только журнал: правило запускается, но не выполняет действия. Правило записывает в журнал, что оно сделало бы";
function ruleRowHtml(r,q){
  const st=ruleState(r),why=ruleIssues(r),f=ruleFires[r.id]||[],real=ruleRealFires(r.id);
  const last=real.length?real[0].t.slice(0,5):"";
  const dr=ruleDraft&&ruleDraft.id===r.id&&ruleDiffLive().length;
  const chip=dr?`<span class="draft-chip rl-chip" data-tip="${i18n("Изменения ещё не применены. Чтобы применить их, нажать «Показать план» внизу карточки")}">${i18n(r._new?"новое, не применено":"не применено")}</span>`:"";
  const idle=ruleIdleNote(r),pend=rulePendingIds().has(r.id);
  const tip=(st==="err"?`⚠ ${why.map(x=>i18n(x)).join("; ")}\n`:"")+(pend?`${i18n("Удаляется")}\n`:"")+(st==="watch"?`${i18n(RULE_WATCH_TIP)}\n`:"")+(idle?`${idle}\n`:"")+ruleSummary(r);
  const menu=`<span class="n-fav" aria-hidden="true"></span><button type="button" class="n-menu" tabindex="-1" aria-label="${i18n("Действия")}" data-tip="${i18n("Действия")}" aria-haspopup="menu" ${onEv("click",["ruleCtx",onEv.event,`${r.id}`])}>${lu("ellipsis-vertical",16)}</button>`;
  return`<div class="n ${rule===r.id?"on":""} ${idle?"rl-idle":""} ${pend?"pending":""} ${ruleSel.has(r.id)?"mark":""}" data-go="rule:${r.id}" ${onEv("click",["ruleOpen",`${r.id}`])} ${onEv("contextmenu",["ruleCtx",onEv.event,`${r.id}`])} data-tip="${escHtml(tip)}"><span class="tw"></span><span class="n-chk rl-chk ${ruleSel.has(r.id)?"on":""}" role="checkbox" aria-checked="${ruleSel.has(r.id)}" aria-label="${i18n("Отметить")}" tabindex="0" ${onEv("click",onEv.stop,["ruleSelToggle",`${r.id}`])} ${onEv("keydown",onEv.key(" ","Enter"),onEv.prevent,onEv.stop,["ruleSelToggle",r.id,true])}></span><span class="ici ${st==="err"?"rl-err":""}">${ruleIcon(r)}</span><span class="nm">${hlText(r.name,q)}</span>${ruleDetTagHtml(r)}${ruleMuteNow(r)?`<span class="rl-mute" role="img" aria-label="${i18n("Приглушено")}" data-tip="${i18n("Приглушено до")} ${ruleMuteTill(ruleMuteNow(r))}">${RULE_IC.mute}</span>`:""}${pend?`<span class="pending-chip" data-for="rule:${r.id}">${pendingLabel("rule:"+r.id)}</span>`:""}${chip}${treeTail({tags:last?`<span class="rl-last" data-tip="${i18n("Последний запуск")}">${last}</span>`:"",cnt:treeCntHtml(f.length),rowAct:menu})}</div>`;
}
// Значки — SVG, а не символы Unicode: наследуют цвет темы и одинаковы на всех системах.
// Значки — при старте (onStart): lu берёт LU из js/boot.js
let RULE_IC={};
onStart(()=>{RULE_IC={ov:lu("layout-dashboard"),modes:lu("clock"),sched:lu("calendar-days"),maint:lu("wrench"),mute:lu("bell-off")}});
function ruleMuteIc(){return`<span class="rl-ic" aria-hidden="true">${RULE_IC.mute}</span>`}
function ruleSpecial(id){return id==="overview"||id==="modes"||id==="between"||id==="schdays"||String(id).startsWith("sch:")}
function treeRules(){
  const q=qval();
  let h=matchesText(q,i18n("Обзор"))
    ?`<div class="n ${rule==="overview"?"on":""}" data-go="rule:overview" ${onEv("click",["ruleOpen","overview"])}><span class="tw"></span><span class="ici">${RULE_IC.ov}</span><span class="nm">${hlText(i18n("Обзор"),q)}</span></div>`:"";
  h+=matchesText(q,i18n("Режимы"))
    ?`<div class="n ${rule==="modes"?"on":""}" data-go="rule:modes" ${onEv("click",["ruleOpen","modes"])}><span class="tw"></span><span class="ici">${RULE_IC.modes}</span><span class="nm">${hlText(i18n("Режимы"),q)}</span>${treeTail({cnt:treeCntHtml(umList().length)})}</div>`:"";
  h+=schTreeHtml(q);
  if(can("getScenarios")&&matchesText(q,i18n("Между камерами")))h+=`<div class="n ${rule==="between"?"on":""}" data-go="rule:between" ${onEv("click",["ruleOpen","between"])}><span class="tw"></span><span class="ici">${RULE_IC.maint}</span><span class="nm">${hlText(i18n("Между камерами"),q)}</span></div>`;
  // Открытое правило не выпадает из дерева, даже если правка увела его из фильтра.
  const list=rules.filter(r=>(r.id===rule||ruleFiltOk(r,ruleFilt))&&matchesText(q,...ruleSearchFields(r)));
  RULE_GROUPS.forEach(([g,lab])=>{
    const l=list.filter(r=>r.start===g);if(!l.length)return;
    h+=`<div class="n rl-grp"><span class="tw"></span><span class="nm">${i18n(lab)}</span>${treeTail({cnt:treeCntHtml(l.length)})}</div>`+l.map(r=>ruleRowHtml(r,q)).join("");
  });
  if(!list.length)h+=`<div class="sub rl-none">${i18n(rules.length?"Ничего не найдено":"Правил пока нет. Чтобы создать правило, нажать «Правило» над деревом")}</div>`;
  return h;
}

function rulesUI(){
  ruleAsideSync();
  if(rule==="overview"||(!ruleSpecial(rule)&&!curRule())){   // правила нет (удалили) — «Обзор», а не пустой экран
    if(rule!=="overview"){ruleSet("overview");renderTree()}
    ruleOverviewUI();
    return;
  }
  if(rule==="modes"){
    ruleModesUI();
    return;
  }
  if(rule==="schdays"||rule.startsWith("sch:")){
    schPageUI();
    return;
  }
  if(rule==="between"){scenUI();return}
  const r=curRule();
  const why=ruleIssues(r);
  const fires=ruleFires[r.id]||[];
  const whenBody=`${r.when.map((t,i)=>triggerRowHtml(t,i,i===0?"Если":r.whenAny?"или":"и")).join("")}
    <div class="rl-foot">
      <div class="rl-f rl-addev">${trigSelHtml(null,["addTriggerKind",onEv.value],"Добавить событие","Добавить событие…")}${evpBtnHtml(r)}</div>
      ${r.when.length>1&&(ruleFeat("whenAny")||r.whenAny)?`${ruleLogicChips(r.whenAny?"any":"all","setWhenLogic","Правило запускается, если пришло любое событие","Правило запускается, если пришли все события")}`:""}
      ${r.when.length>1&&!r.whenAny?`<span class="rl-win">${i18n("в пределах")}
        <input type="number" min="1" max="3600" value="${r.within||30}" ${onEv("change",["setRuleField","within",onEv.value])}> ${i18n("с")}</span>`:""}
    </div>
    <p class="sub">${i18n("Правило сравнивает у событий подсистему, вид события, устройство и уточнения. Все они должны совпасть точно.")}${r.when.length>1?` ${i18n(r.whenAny?"Правило запускается при каждом из этих событий.":"Правило запускается, только если все события произошли в пределах окна.")}`:""}</p>
    <label class="rl-flag"><input type="checkbox" ${r.run&&r.run.mode==="manual"?"checked":""} ${onEv("change",["ruleSetManual",onEv.checked])}> ${i18n("Запускать только вручную, не по событиям")}</label>
    ${ruleOrderHtml(r)}`;
  const condBody=`${(r.cond||[]).map(condRowHtml).join("")||`<p class="sub">${i18n("Условий нет. Правило выполняет действия при каждом запуске")}</p>`}
    <div class="rl-foot"><button type="button" class="btn s" ${onEv("click",["addCond"])}>${i18n("Добавить условие")}</button>
      ${(r.cond||[]).length>1&&(ruleFeat("condAny")||r.condAny)?ruleLogicChips(r.condAny?"any":"all","setCondLogic","Правило выполняется, если верно любое условие","Правило выполняется, если верны все условия"):""}</div>
    ${ruleModesHtml(r)}
    <p class="sub">${i18n((r.cond||[]).length>1&&r.condAny?"Правило проверяет условия в момент запуска. Достаточно одного выполненного условия. Если не выполнено ни одно условие, правило пропускает запуск и записывает это в журнал.":"Правило проверяет условия в момент запуска. Должны выполниться все условия. Если хотя бы одно условие не выполнено, правило пропускает запуск и записывает это в журнал.")} ${i18n("Условие «Время» берёт расписание из раздела «Расписания». Это расписание учитывает праздники и особые дни. Чтобы задать время только для этого правила, выбрать «Задать только здесь…».")}</p>`;
  const startBody=r.start==="sched"?ruleSchedBody(r):`<p>${i18n("Правило запускается только вручную. Оператор запускает его кнопкой в своём меню, пользователь консоли — кнопкой «Запустить сейчас»")}</p>`;
  const thenBody=`${thenListHtml(r.then,"","",0)}${addBarHtml("")}
    <p class="sub">${i18n("Правило не управляет устройством само. Правило отправляет заявку, и заявку выполняет сервер, к которому подключено устройство. Поэтому в списке только те действия, которые этот сервер умеет выполнять.")}</p>`;
  const foot=ruleFootHtml();                        // подвал считает черновик — после него и «не применено»
  const unapplied=ruleDraft&&ruleDraft.id===r.id&&ruleDiffLive().length>0;
  const pend=rulePendingIds().has(r.id),left=pend?[...pendingDel.values()].filter(p=>p.rules&&p.rules.includes(r.id)).map(pendingLeft)[0]:0;
  const runWhy=pend?"Консоль удалит правило после отсчёта":why.length?"Правило с ошибкой нельзя запустить":!r.on?"Правило выключено":unapplied?"Сначала применить изменения":"";
  // Удалённое устройство пробному запуску не мешает: сервер считает правило и показывает, какие шаги не выполнятся
  const prob=why.length?ruleProblem(r):null,chkWhy=pend?"Консоль удалит правило после отсчёта":prob?"Правило с ошибкой нельзя проверить":"";
  const whyDo=prob?"Пробный запуск и запуск будут доступны, когда ошибка исправлена.":"Правило сейчас не запускается. «Пробный запуск» покажет, какие шаги не выполнятся.";
  // В шапке две главные кнопки; остальное — в «Ещё ▾» (то же меню, что по правой кнопке на строке дерева).
  const act=`<button type="button" class="btn s" data-fk="check" ${chkWhy?"disabled":""} data-tip="${chkWhy?i18n(chkWhy):i18n("Посмотреть, что сделало бы правило. Правило не выполнит действия")}" ${onEv("click",["ruleCheckOpen"])}>${i18n("Пробный запуск")}…</button>`+
    `<button type="button" class="btn s" data-fk="run" data-needs="runRule" ${runWhy?"disabled":""} data-tip="${runWhy?i18n(runWhy):i18n("Выполнить действия правила сейчас")}" ${onEv("click",["ruleRunNow"])}>${i18n("Запустить сейчас")}</button>`+
    `<button type="button" class="btn s" data-fk="more" aria-haspopup="menu" ${pend?"disabled":""} ${onEv("click",["ruleMore",onEv.event,`${r.id}`])}>${i18n("Ещё")}${CHEV_BTN}</button>`;
  paintMain(
    mainHd(i18n("Автоматизация"),`<span class="rl-h1" data-tip="${escHtml(r.name)}">${ruleIcon(r)} ${escHtml(r.name)}</span>`,ruleSumHtml(r),ruleTabsHtml(r),act)+
    `<div class="sc"><div class="rl-sr" role="status" aria-live="polite">${escHtml(ruleLiveTake())}</div>
      ${pend?`<div class="nt" role="status">${i18n("Консоль удалит правило через")} ${left} ${i18n("с")}. ${i18n("Чтобы отменить, нажать «Отменить» в уведомлении внизу.")}</div>`:""}
      ${ruleStatusBand(r)}
      ${why.length?`<div class="nt err" role="status">${why.map(x=>escHtml(i18n(x))).join("<br>")}${pend?"":`<br>${i18n(whyDo)}`}</div>`:""}
      ${ruleTab==="hist"?ruleHistCard(r):ruleTab==="runs"?ruleFiresCard(r,fires):ruleTab==="pass"?card("Паспорт правила",rulePassportBody(r)):`${card("Правило",`<div class="g">
          <div><label>${i18n("Название")}</label><input type="text" value="${escHtml(r.name)}" ${onEv("change",["setRuleField","name",onEv.value])}></div>
          <div><label>${i18n("Лимит")}</label><div class="rl-rate">${i18n("Не больше")} <input type="number" min="1" max="600" value="${r.rate}" aria-label="${i18n("Не больше запусков в минуту")}" ${onEv("change",["setRuleField","rate",onEv.value])}> ${i18n("запусков в минуту")}</div></div>
          ${r.start==="event"?`<div><label>${i18n("Событие во время выполнения")}</label>${selHtml(RULE_REPEAT,r.repeat||"skip","setRuleField('repeat',this.value)","Событие во время выполнения")}</div>`:""}
          <div><label>${i18n("Годность действия")}</label><div class="rl-rate"><input type="number" min="10" max="600" value="${r.validFor??30}" aria-label="${i18n("Годность действия, с")}" ${onEv("change",["setRuleField","validFor",onEv.value])}> ${i18n("с после события")}</div></div>
        </div>
        ${r.start==="event"?`<p class="sub">${i18n("Лимит ограничивает число запусков. Если датчик часто подаёт ложные сигналы, сирена всё равно не будет звучать без остановки.")}</p>`:""}
        <div class="rl-st"><label>${i18n("Состояние")}</label>${ruleStateSegHtml(r)}</div>
        ${ruleSrvStatusHtml(r)}
        ${ruleMenuHtml(r)}${ruleChainHtml(r)}`)}
      ${rsBarHtml()}
      ${rsOn()?rsCardHtml(r):`${r.start==="event"?card("Если",whenBody):card("Запуск",`<div data-rs="start">${startBody}</div>`)}
      ${card("При условии",condBody)}
      ${card("То",thenBody)}`}`}
    </div>`+foot);
}
// ── Состояние ──
const RULE_STATES=[
  ["off","Выключено","Правило не запускается. Его не запускают ни события, ни расписание, ни оператор."],
  ["watch","Только журнал","Правило запускается, но не выполняет действия. Правило записывает в журнал, что оно сделало бы. Так можно проверить новое правило на работающем объекте."],
  ["work","Работает","Правило запускается и выполняет действия."]];
// Сегменты — одна точка Tab, стрелки меняют выбор; после перерисовки фокус остаётся на выбранном.
function ruleSegFocus(){const f=()=>document.querySelector('.rl-seg [aria-checked="true"]')?.focus();f();setTimeout(f,0)}
function ruleSegKey(e){
  const d=e.key==="ArrowRight"||e.key==="ArrowDown"?1:e.key==="ArrowLeft"||e.key==="ArrowUp"?-1:0;
  if(!d)return;
  e.preventDefault();
  const vs=RULE_STATES.map(x=>x[0]),cur=document.querySelector('.rl-seg [aria-checked="true"]')?.dataset.v,i=vs.indexOf(cur);
  setRuleState(vs[(i+d+vs.length)%vs.length]);ruleSegFocus();
}
function ruleStateSegHtml(r){
  const cur=r.on?(r.watch?"watch":"work"):"off";
  return`<div class="rl-seg" role="radiogroup" aria-label="${i18n("Состояние правила")}" ${onEv("keydown",["ruleSegKey",onEv.event])}>${RULE_STATES.map(([v,l])=>`<button type="button" role="radio" aria-checked="${cur===v}" tabindex="${cur===v?0:-1}" data-v="${v}" class="${cur===v?"on":""}" ${onEv("click",["setRuleState",`${v}`],["ruleSegFocus"])}>${i18n(l)}</button>`).join("")}</div>
    <p class="sub">${i18n(RULE_STATES.find(x=>x[0]===cur)[2])}${cur==="watch"&&r.watchSince?` ${i18n("В этом режиме с")} ${escHtml(r.watchSince)}.`:""}</p>`;
}

// ── Трасса запусков ──
// «Последние срабатывания» — не список «что сделано», а разбор каждого запуска:
// строка раскрывается в событие, проверки и действия с причинами.
const ruleTraceOpen=new Set();   // ключи «id|время» раскрытых записей
let ruleTraceFilt="all";
function ruleTraceFiltSet(v){return ruleTraceFilt=v}
const RULE_TRACE_FILTS=[["all","Все"],["fail","С отказами"],["skip","Пропущенные"],["watch","Только журнал"]];
function ruleTraceKey(r,f){return r.id+"|"+f.t+"|"+f.seq}
function ruleFireIn(f,k){return k==="fail"?f.steps.some(s=>s.st==="fail"):k==="skip"?f.res==="skip":k==="watch"?!!f.watch&&f.by!=="test":true}
// Шаги-действия: ожидания и строки пропущенных веток в итог запуска не входят.
function ruleActSteps(f){return f.steps.filter(s=>!s.ctl)}
function ruleStepGood(f){return ruleActSteps(f).filter(s=>s.st==="ok"||s.st==="would").length}
// Итог запуска одним словом: значок, текст, класс цвета.
function ruleResInfo(f){
  const n=ruleActSteps(f).length,g=ruleStepGood(f);
  if(f.res==="waiting")return[lu("clock"),i18n("ждёт ответа"),"watch"];
  if(f.res==="ok")return[lu("check"),i18n("выполнено"),"ok"];
  if(f.res==="part")return[lu("contrast"),`${i18n("частично")} ${g} ${i18n("из")} ${n}`,"part"];
  if(f.res==="skip")return[lu("minus"),i18n("пропущено"),"skip"];
  if(f.res==="watch")return[lu("eye"),`${i18n("выполнилось бы")}${g<n?` ${g} ${i18n("из")} ${n}`:""}`,"watch"];
  return[lu("x"),i18n(f.watch?"не выполнилось бы":"не выполнено"),"fail"];
}
const RULE_BY_NAME={sched:"По расписанию",manual:"Вручную",test:"Проверка"};
function ruleEvText(e){return`${e.label}${e.ref?` · ${refName(e.ref)}`:""}`}
function ruleByText(f){
  const ev=f.ev.map(ruleEvText).join(" + ");
  if(f.by==="event")return ev;
  return ev?`${i18n(RULE_BY_NAME[f.by])}: ${ev}`:i18n(RULE_BY_NAME[f.by]||f.by);
}
// Устройство в трассе — ссылка в «Оборудование»; у камеры ещё и «Открыть архив в 14:02:11» (было «Архив на …»: читали как
// «архив на устройстве», проход за человека 2026-12-08).
function ruleDevLink(ref,modal,t){
  const n=refNode(ref),go=modal?["closeBulkModal"]:null;
  if(!n)return`<span class="${ref&&ref!=="$src"&&refBroken(ref)?"rl-bad":""}">${escHtml(refLabel(ref)||"—")}</span>`;
  return`<button type="button" class="lk" ${onEv("click",go,["ruleGoDevice",n.id])}>${escHtml(locName(n))}</button>`
    +(handCam(n)&&t?` <button type="button" class="lk" ${onEv("click",go,["ruleGoArchive",n.id,t])}>${escHtml(i18n("Открыть архив в {time}").replace("{time}",t))}</button>`:"");
}
const RULE_STEP_SYM={waiting:["clock","ждёт ответа"],ok:["check","выполнено"],fail:["x","не выполнено"],skip:["minus","пропущено"],would:["eye","выполнилось бы"]};
function ruleTraceHtml(f,modal,r){
  const li=(sym,cls,label,inner,pad)=>`<li${pad?` style="margin-left:${pad*18}px"`:""}><span class="rl-sym ${cls}" role="img" aria-label="${escHtml(label)}" data-tip="${escHtml(label)}">${sym}</span><span>${inner}</span></li>`;
  const ev=f.ev.length?`<div class="rl-th">${i18n("Событие")}</div><ul class="rl-tl">${f.ev.map(e=>li(lu("zap"),"",i18n("Событие"),`${escHtml(e.label)} · ${ruleDevLink(e.ref,modal,e.t)} · <span class="sub">${escHtml(e.t)}</span>`)).join("")}</ul>`:"";
  const ch=f.checks.length?`<div class="rl-th">${i18n("Проверки")}</div><ul class="rl-tl">${f.checks.map(c=>li(lu(c.ok?"check":"x"),c.ok?"ok":"fail",i18n(c.ok?"пройдена":"не пройдена"),`${escHtml(c.label)}${c.why?` — ${escHtml(c.why)}`:""}`)).join("")}</ul>`:"";
  const st=`<div class="rl-th">${i18n("Действия")}</div>`+(f.steps.length?`<ul class="rl-tl">${f.steps.map(s=>{const[ic,lab]=RULE_STEP_SYM[s.st],sym=lu(ic);
    return li(sym,s.st,i18n(lab),`${s.skip?`<span class="rl-why">${escHtml(s.label)}</span>`:escHtml(s.label)}${s.ref?` · ${ruleDevLink(s.ref,modal,f.t)}`:""}${s.why?` — <span class="rl-why">${escHtml(s.why)}</span>`:""}${s.note?` — <span class="rl-why">${escHtml(s.note)}</span>`:""}`,s.depth)}).join("")}</ul>`:`<p class="sub">${i18n("Действий нет")}</p>`);
  return`<div class="rl-tr">${f.watch&&f.by!=="test"?`<p class="sub">${i18n("Правило было в состоянии «Только журнал». Правило не выполнило действия.")}</p>`:""}${rsTraceSegHtml(modal,f)}${rsTraceOn()?rsFireHtml(r,f):ev+ch+st}</div>`;
}
function ruleFireRow(r,f){
  const k=ruleTraceKey(r,f),open=ruleTraceOpen.has(k),[sym,txt,cls]=ruleResInfo(f),tid="rlt-"+f.seq;
  // Раскрывает кнопка в первой ячейке (её читает экранный диктор), строка целиком — для мыши.
  return`<tr class="rl-fr ${open?"on":""}" data-k="${escHtml(k)}" ${onEv("click",["ruleTraceToggle",onEv.data("k")])}><td><button type="button" class="rl-fb" aria-expanded="${open}" ${open?`aria-controls="${tid}"`:""}>${escHtml(f.t)}</button></td><td>${escHtml(ruleByText(f))}</td><td><span class="rl-res ${cls}">${sym} ${escHtml(txt)}</span></td></tr>`
    +(open?`<tr class="rl-trace" id="${tid}"><td colspan="3">${ruleTraceHtml(f,false,r)}</td></tr>`:"");
}
function ruleFiresCard(r,fires){
  const key="fires:"+r.id,items=fires.filter(f=>ruleFireIn(f,ruleTraceFilt));
  const chips=fires.length?`<div class="rl-chips" role="toolbar" aria-label="${i18n("Фильтр запусков")}">${RULE_TRACE_FILTS.map(([k,l])=>`<button type="button" class="stchip ${ruleTraceFilt===k?"on":""}" ${onEv("click",["ruleTraceFiltPick",`${k}`])}><span class="stchip-lab">${i18n(l)}</span><span class="stchip-cnt">${fires.filter(f=>ruleFireIn(f,k)).length}</span></button>`).join("")}</div>`:"";
  // «Повторить» — под таблицей, для раскрытой записи, где что-то не выполнилось.
  const bad=items.filter(f=>ruleTraceOpen.has(ruleTraceKey(r,f))&&!f.watch&&f.steps.some(ruleRetryable)),rw=ruleRetryWhy(r);
  const retry=bad.map(f=>{const n=f.steps.filter(ruleRetryable).length;
    return`<div class="rl-retry"><button type="button" class="btn s" data-k="${escHtml(ruleTraceKey(r,f))}" ${rw?`disabled data-tip="${escHtml(i18n(rw))}"`:""} data-needs="retryRuleFire" ${onEv("click",["ruleTraceRetry",r.id,onEv.data("k")])}>${i18n("Повторить невыполненное")} (${n})</button>${bad.length>1?` <span class="sub">${escHtml(f.t)}</span>`:""}</div>`}).join("");
  return card("Последние запуски",
    `<p class="sub">${i18n("Журнал запусков хранится 30 дней")}</p>${chips}`+
    listBodyHtml({
      key,items,
      text:f=>[f.t,ruleByText(f),ruleResInfo(f)[1],...f.checks.map(c=>c.label),...f.steps.map(s=>`${s.label} ${refName(s.ref)} ${s.why}`)],
      row:f=>ruleFireRow(r,f),
      wrap:rows=>`<table class="rl-ft"><tr><th>${i18n("Время")}</th><th>${i18n("Как запущено")}</th><th>${i18n("Итог")}</th></tr>${rows}</table>`,
      empty:fires.length?"Нет запусков, которые подходят под фильтр.":"Ещё не запускалось.",
      ph:"Время, событие или действие…",
      unit:"запуск|запуска|запусков",
      extra:retry
    }));
}
function ruleTraceFiltPick(k){ruleTraceFilt=k;resetPage("fires:"+rule);paint()}
function ruleTraceToggle(k){
  if(ruleTraceOpen.has(k))ruleTraceOpen.delete(k);else ruleTraceOpen.add(k);
  paint();
  document.querySelector(`.rl-fr[data-k="${CSS.escape(k)}"] .rl-fb`)?.focus();   // с клавиатуры фокус остаётся на строке
}
// Перейти к архиву камеры на момент запуска: плеера в макете нет, поэтому открываем
// вкладку «Архив» камеры и говорим, на какой момент перемотали бы.
function ruleGoArchive(id,t){
  if(ruleGuard(()=>ruleGoArchive(id,t),undefined,true))return;
  const n=find(id)?.n;if(!n)return;
  if(!setApp("hw"))return;
  hwJumpFlashSet(true);pick(id);hwJumpFlashSet(false);
  if(sel!==id)return;             // переход не состоялся (другой вопрос, блокировка) — вкладку и тост не показываем
  tabSet("rec");paint();              // вкладку подсветит вспышка, запущенная pick
  toast(`${i18n("Архив камеры")} «${locName(n)}» ${i18n("на")} ${t}`);
}
// Почему повторять нельзя: тот же перечень, что у «Запустить сейчас», плюс «Только журнал».
function ruleRetryWhy(r){
  return rulePendingIds().has(r.id)?"Консоль удалит правило после отсчёта":ruleDraft&&ruleDraft.id===r.id?"Сначала применить изменения":ruleIssues(r).length?"Правило с ошибкой нельзя запустить"
    :!r.on?"Правило выключено":r.watch?"В состоянии «Только журнал» правило не выполняет действия":"";
}
// Повтор — это те же действия на тех же устройствах, где был отказ: берутся из записи, а не из правила,
// которое с тех пор могли изменить.
// Повторяется то, что отказало как действие: строки вложенных правил цепочки и сам запуск правила — нет.
function ruleRetryable(s){return s.st==="fail"&&!s.ctl&&s.act&&actionKind(s.act).action!=="runrule"}
function ruleTraceRetry(id,k){
  const r=rules.find(x=>x.id===id),f=r&&(ruleFires[id]||[]).find(x=>ruleTraceKey(r,x)===k);if(!f)return;
  const why=ruleRetryWhy(r);if(why){toast(why);return}
  const bad=f.steps.filter(ruleRetryable);
  const acts=ruleActs(r).map(x=>JSON.stringify(x.it)),changed=bad.some(s=>!acts.includes(JSON.stringify(s.act)));   // по содержимому: перестановка правкой не считается
  askConfirm("Повторить невыполненное?",
    `<p>${i18n("Правило выполнит ещё раз только эти действия")}:</p><ul class="bk-del">${bad.map(s=>`<li>${escHtml(s.label)} · ${escHtml(refName(s.ref))}${s.why?` — ${escHtml(s.why)}`:""}</li>`).join("")}</ul>
     <p>${i18n("Правило не повторит другие действия запуска.")}</p>
     ${changed?`<div class="nt bk-warn">${i18n("После этого запуска правило изменили. Правило повторит действие из этой записи")}</div>`:""}`,
    "","Повторить",()=>{
      // Повтор — на сервере: шаги из той записи, на нынешних устройствах
      API.post(`/rules/${id}/fires/${f.id}/retry`,{idempotencyKey:opKey()}).then(x=>{
        const rec=fireAdd(id,x);
        ruleTraceOpen.add(ruleTraceKey(r,rec));listQ["fires:"+id]="";ruleTraceFilt="all";
        paint();toast(`${i18n("Повторено: выполнено")} ${ruleStepGood(rec)} ${i18n("из")} ${rec.steps.length}`);
      }).catch(e=>toast(problemText(e)));
    },{html:true});
}

// ── Проверка без выполнения ──
// Правило можно «прогнать» на событии из журнала или заданном руками: результат —
// та же трасса, но действия в ней «сработало бы». Ничего не выполняется.
let rck=null;   // {src:"log"|"hand", pick, rows:[{kind,ref}], cands, time, nowTime, rec}
const RULE_LOGKIND=[
  [/open|разомкн|дверь/i,{sub:"vms",kind:"io.input",match:{value:"active"}}],
  [/пересечение/i,{sub:"det",kind:"linecross",match:{}}],
  [/движение/i,{sub:"det",kind:"motion",match:{}}],
  [/обрыв потока/i,{sub:"vms",kind:"silent",match:{}}]];
// Журнал знает только текст — вид события по нему угадываем (грубо).
function ruleLogKind(text){const h=RULE_LOGKIND.find(([re])=>re.test(text));return h?h[1]:null}
function ruleLogDevice(text){
  let hit=null;
  walkAll(n=>{if(!hit&&typeIn(n,["camera","sensor","acfa_sensor"])&&locName(n).length>2&&text.includes(locName(n)))hit=n});
  return hit;
}
function ruleCheckCands(r){
  const own=(ruleFires[r.id]||[]).filter(f=>f.ev.length).map(f=>({t:f.t,from:i18n("журнал правила"),evs:f.ev.map(e=>({...e}))}));
  const kinds=r.when.map(t=>t.kind),logs=[];
  LOG_ROWS.forEach(([t,,text])=>{
    const k=ruleLogKind(text);if(!k||!kinds.includes(k.kind))return;
    const n=ruleLogDevice(text);
    logs.push({t,from:i18n("журнал событий"),text,evs:[{label:triggerBare(k),sub:k.sub,kind:k.kind,match:{},ref:n?n.id:"",t}]});
  });
  return[...own.slice(0,6),...logs.slice(0,4)].slice(0,10);
}
// Сверка событий с «Если»: что совпало, а что нет и почему.
// Устройство события при проверке вручную: сначала те, что входят в область пункта «Если» (область или набор
// раскрыты в устройства), потом остальные — чтобы проверить и «событие не подходит».
function ruleCheckDevSel(tk,kd,cur,j){
  const own=new Set(tk&&triggerKind(tk)===kd&&tk.ref?refNodes(tk.ref,kd.devTypes).map(n=>n.id):[]);
  const opt=n=>`<option value="${escHtml(n.id)}" ${n.id===cur?"selected":""}>${escHtml(`${locName(n)} · ${serverNameOf(n)}`)}</option>`;
  const all=ruleCheckDevs(kd),a=all.filter(n=>own.has(n.id)),b=all.filter(n=>!own.has(n.id));
  const grp=(lab,l)=>l.length?(a.length?`<optgroup label="${escHtml(i18n(lab))}">${l.map(opt).join("")}</optgroup>`:l.map(opt).join("")):"";
  return`<select ${onEv("change",["ruleCheckRow",j,"ref",onEv.value])}><option value="">— ${i18n("выберите устройство")} —</option>${grp("Из области правила",a)}${grp("Остальные устройства",b)}</select>`;
}
function ruleCheckDevs(k){
  const out=[],seen=new Set();
  walkAll(n=>{if(ruleDtHit(n,k.devTypes)&&!seen.has(n.id)){seen.add(n.id);out.push(n)}});
  return out;
}
function ruleCheckOpen(){
  const r=curRule();
  if(!r||ruleProblem(r)||rulePendingIds().has(r.id))return;
  // Время — в часовом поясе системы, как время событий журнала (localStamp), а не браузера
  const tm=localStamp(new Date().toISOString()).slice(11);
  const cands=r.start==="event"?ruleCheckCands(r):[];
  rck={src:cands.length?"log":"hand",pick:0,cands,time:tm,nowTime:tm,rec:null,br:{},
    rows:r.when.map(t=>({kind:TRIGGER_KINDS.indexOf(triggerKind(t)),ref:(ruleEventDevices(t,0)[0]||{}).id||"",ev:evSampleMatch(triggerKind(t),t.match)}))};
  ruleCheckRender();
}
function ruleCheckSet(k,v){
  rck[k]=v;
  ruleCheckRender();
}
function ruleCheckBr(key,v){rck.br=rck.br||{};rck.br[key]=v;ruleCheckRender()}
function ruleCheckRow(j,k,v){
  const w=rck.rows[j];
  if(k==="kind"){w.kind=+v;const kd=TRIGGER_KINDS[w.kind],n=find(w.ref)?.n;if(n&&!typeIn(n,kd.devTypes))w.ref="";const tk=curRule()?.when[j];w.ev=tk&&triggerKind(tk)===kd?evSampleMatch(kd,tk.match):{}}
  else w.ref=v;
  ruleCheckRender();
}
function ruleCheckEdit(){rck.rec=null;ruleCheckRender()}
// Поля события при пробном запуске «вручную»: одно значение на поле, как его пришлёт устройство. Консоль ставит значение,
// при котором правило сработает (середина диапазона, граница выхода); его можно поменять и проверить, что правило не сработает
function evSample(m,v){
  if(m.ft==="contains"&&v&&typeof v==="object")return evList(v.contains).join(" ");   // событие с фразой «содержит»: слова через пробел, как в пробном запуске сервера
  if(!evSet(v)||!(m.ft==="range"||m.ft==="num")||typeof v!=="object")return v;
  const r=evRangeOf(v);
  if(r.outside)return r.max!=null?r.max+1:r.min!=null?r.min-1:undefined;
  if(r.min==null||r.max==null)return r.min??r.max;
  const mid=(r.min+r.max)/2;return m.sch?.type==="integer"?Math.round(mid):Math.round(mid*10)/10;
}
function evSampleMatch(k,match){
  const out={};
  Object.entries(match||{}).forEach(([id,v])=>{const m=k.match.find(x=>x.id===id),x=m?evSample(m,v):v;if(evSet(x))out[id]=x});
  return out;
}
function ruleCheckEvHtml(k,w,j){
  const ev=w.ev||{},on=id=>["ruleCheckEv",j,id,onEv.value];
  const f=k.match.filter(m=>!m.off?.(ev)&&!m.dyn&&!m.ent&&(m.ft||m.opts.length)).map(m=>{
    const lb=m.load?i18n("Значение"):m.ft==="contains"?i18n("Текст"):i18n(m.label),u=evUnit(m),v=ev[m.id];
    if(m.ft==="range"||m.ft==="num")return`<div class="rl-f rl-ft"><span class="rl-lb">${escHtml(u?`${lb}, ${i18n(u)}`:lb)}</span><input type="number" value="${escHtml(v??"")}" aria-label="${escHtml(lb)}" ${onEv("change",on(m.id))}></div>`;
    if(m.ft==="ref")return`<div class="rl-f">${evRefSel(m,v,w.ref,on(m.id),`${lb}: —`)}</div>`;
    if(m.ft==="text"||m.ft==="contains")return`<div class="rl-f rl-ft"><span class="rl-lb">${escHtml(lb)}</span><input type="text" value="${escHtml(v??"")}" aria-label="${escHtml(lb)}" ${onEv("change",on(m.id))}></div>`;
    if(m.ft==="sched")return`<div class="rl-f">${selHtml([["",`${lb}: —`],...SCHEDS.filter(x=>!x._gone).map(x=>[x.id,`${lb}: ${x.name}`])],v??"",on(m.id),m.label)}</div>`;
    const opts=m.ft==="bool"?[true,false].map(x=>[String(x),evBoolName(m,x)]):m.opts.map(o=>[String(o),m.names?evOptName(k,m,o):`${lb} ${o}`]);
    return`<div class="rl-f">${selHtml([["",`${lb}: —`],...opts],v==null?"":String(v),on(m.id),m.label)}</div>`;
  });
  return f.length?`<div class="rl-ckev"><div class="sub">${i18n("Значения в событии. Консоль подставила значения, при которых правило сработает.")}</div><div class="rl-ckf">${f.join("")}</div></div>`:"";
}
function ruleCheckEv(j,id,s){
  const w=rck?.rows[j];if(!w)return;
  const k=TRIGGER_KINDS[w.kind],m=k.match.find(x=>x.id===id),ev={...(w.ev||{})};
  const x=!evSet(s)?undefined:m&&(m.ft==="range"||m.ft==="num")?(isFinite(+s)?+s:undefined):evCoerce(m,s);
  if(x===undefined)delete ev[id];else ev[id]=x;
  w.ev=ev;ruleCheckRender();
}
// Поле уже показывает новое время — без перерисовки: она заменила бы кнопки окна, и щелчок «Запустить пробно»
// сразу после ввода (уход фокуса из поля) пропал бы. Пустое поле — снова текущее время, его надо показать
function ruleCheckTime(v){if(!rck||(v||rck.nowTime)===rck.time)return;if(v)rck.time=v;else ruleCheckSet("time",rck.nowTime)}
function ruleCheckRender(){
  const r=curRule();if(!r||!rck)return;
  const drafted=ruleDraft&&ruleDraft.id===r.id&&ruleDiffLive().length>0;
  const note=(drafted?`<div class="nt">${i18n("Консоль проверяет черновик. Изменения ещё не применены")}</div>`:"")+
    (ruleBroken(r).length?`<div class="nt bk-warn">${lu("triangle-alert")} ${i18n("В правиле есть удалённое устройство или удалённая область. Шаги с ними не выполнятся. Само правило не запустится, пока их не заменят.")}</div>`:"");
  const title=`${i18n("Пробный запуск правила")} «${escHtml(r.name)}»`;
  if(rck.rec){
    openBulkModal(title,`${note}<p class="sub">${i18n("Что правило сделало бы в")} ${escHtml(rck.time)}</p>${ruleTraceHtml(rck.rec,true,r)}
        <div class="nt"><b>${i18n("Это проверка. Правило ничего не выполнило")}</b></div>`,
      `<button type="button" class="btn" ${onEv("click",["closeBulkModal"])}>${i18n("Закрыть")}</button><button type="button" class="btn" ${onEv("click",["ruleCheckEdit"])}>${i18n("Изменить условия")}</button><button type="button" class="btn pri" ${onEv("click",["ruleCheckLog"])}>${i18n("Записать в журнал")}</button>`,"bbox-wide");
    return;
  }
  let h=note;
  if(r.start==="event"){
    const hand=rck.src==="hand";
    const cands=rck.cands.map((c,i)=>`<label class="rl-pk rl-cand"><input type="radio" name="rckPick" ${rck.pick===i?"checked":""} ${onEv("change",["ruleCheckSet","pick",i])}><span>${escHtml(c.text?`${c.t} · ${c.text}`:`${c.t} · ${c.evs.map(ruleEvText).join(" + ")}`)}</span><small>${escHtml(c.from)}</small></label>`).join("");
    const rows=r.when.map((t,j)=>{
      const w=rck.rows[j],kd=TRIGGER_KINDS[w.kind];
      return`<div class="rl-row"><div class="rl-n">${j?i18n(r.whenAny?"или":"и"):i18n("Если")}</div>
        <div class="rl-f">${selHtml(kindOpts(TRIGGER_KINDS,trigDeclared,TRIGGER_KINDS[w.kind]),w.kind,`ruleCheckRow(${j},'kind',this.value)`)}</div>
        <div class="rl-f">${ruleCheckDevSel(t,kd,w.ref,j)}</div>${ruleCheckEvHtml(kd,w,j)}</div>`}).join("");
    h+=`<div class="rl-h">${i18n("Источник события")}</div><div class="rl-opts">
      <label class="rl-opt ${hand?"":"on"}"><input type="radio" name="rckSrc" ${hand?"":"checked"} ${rck.cands.length?"":"disabled"} ${onEv("change",["ruleCheckSet","src","log"])}><span><b>${i18n("Событие из журнала")}</b><small>${rck.cands.length?i18n("Последние события того же вида"):i18n("В журнале нет событий того же вида")}</small>${hand?"":`<div class="rl-cands">${cands}</div>`}</span></label>
      <label class="rl-opt ${hand?"on":""}"><input type="radio" name="rckSrc" ${hand?"checked":""} ${onEv("change",["ruleCheckSet","src","hand"])}><span><b>${i18n("Задать вручную")}</b><small>${i18n("Вид события и устройство")}</small>${hand?rows:""}</span></label></div>`;
  }
  // Шаги с ветками: пробный запуск показывает выбранную ветку, другая — «не выполнилась бы».
  // То же для вопроса оператору («нет ответа») и эскалации (на каком уровне квитировали).
  const brs=ruleItems(r).filter(x=>ctlOuts(x.it).length);
  if(brs.length)h+=`<div class="rl-h">${i18n("Шаги с ветками и ответами")}</div><div class="g">${brs.map(({it,path})=>{
    const key=path.join("."),num=ruleNumPath(path),outs=ctlOuts(it);
    return`<div><label>${i18n("Шаг")} ${num}: ${escHtml(ctlKind(it).text(it,ruleRtVars(r)))}</label>${selHtml(outs,(rck.br||{})[key]||outs[0][0],`ruleCheckBr('${key}',this.value)`)}</div>`}).join("")}</div>`;
  h+=`<div class="g"><div><label>${i18n(r.start==="event"?"Время проверки":"Время запуска")}</label><input type="time" value="${escHtml(rck.time)}" ${onEv("blur",["ruleCheckTime",onEv.value])} ${onEv("keydown",onEv.key("Enter"),["ruleCheckTime",onEv.value])}></div></div>
    <p class="sub">${i18n("Консоль проверяет режим объекта и лимит на это время. Правило ничего не выполнит.")}</p>`;
  openBulkModal(title,h,`<button type="button" class="btn" ${onEv("click",["closeBulkModal"])}>${i18n("Закрыть")}</button><button type="button" class="btn pri" data-needs="testRule" ${onEv("click",["ruleCheckRun"])}>${i18n("Запустить пробно")}</button>`,"bbox-wide");
}
function ruleCheckRun(){
  const r=curRule();if(!r||!rck)return;
  // Пробный запуск считает сервер (POST /rules/test): правило — как в черновике, события и время — выбранные
  let evs=[];
  if(r.start==="event"){
    if(rck.src==="log")evs=((rck.cands[rck.pick]||{}).evs||[]).map(e=>({source:"unit",event:e.kind,match:{...(e.match||{})},deviceId:e.ref&&!e.ref.startsWith("gone:")?e.ref:null}));
    else evs=rck.rows.map((w,j)=>{
      const k=TRIGGER_KINDS[w.kind],match={...(w.ev||{})};   // поля события — значения, а не диапазоны правила (ruleCheckEvHtml)
      return{source:"unit",event:k.kind,match,deviceId:w.ref||null};
    });
  }
  const now=rck.time===rck.nowTime,at=now?null:stampIso(`${localStamp(new Date().toISOString()).slice(0,10)} ${rck.time}`),me=rck;
  API.post("/rules/test",{ruleId:r._new?null:r.id,rule:ruleBody(r),events:evs,at,branches:rck.br||{},log:false}).then(f=>{
    if(rck!==me)return;
    rck.rec=fireNode(f,r);rck.apiAt=at;rck.apiEvs=evs;
    ruleCheckRender();
  }).catch(e=>toast(problemText(e)));
}
function ruleCheckLog(){
  const r=curRule();if(!r||!rck||!rck.rec)return;
  const rec=rck.rec,ev=rck.apiEvs||[],at=rck.apiAt||null,br=rck.br||{};rck=null;
  const done=x=>{ruleTraceOpen.add(ruleTraceKey(r,x));listQ["fires:"+r.id]="";ruleTraceFilt="all";ruleTabSet("runs");closeBulkModal();paint();toast("Проверка записана в журнал")};
  // Журнал неприменённого нового правила — часть черновика: на сервер он уходит только у сохранённого
  if(r._new){(ruleFires[r.id]=ruleFires[r.id]||[]).unshift(rec);done(rec);return}
  API.post("/rules/test",{ruleId:r.id,rule:ruleBody(r),events:ev,at,branches:br,log:true}).then(f=>done(fireAdd(r.id,f))).catch(e=>toast(problemText(e)));
}

// ── Где используется ──
// Правила, где устройство названо прямо или входит в область/набор пункта (папка камеры, сервер, домен).
// У детектора — его правило и другие правила с ним (ruleDetUsers, пункт D9): правила его камеры идут отдельным списком.
// Результат: [{r, uses:["событие «…»", "действие «…»"]}].
function ruleUsersOfId(id){
  const f=find(id);if(!f)return[];
  if(handOf(f.n,"det")&&f.p&&handCam(f.p))return ruleDetUsers(f.n).det;
  return ruleUsesScan([id]);
}
// Правила, где названо одно из ids; ev(t) — ещё и событие, которое берёт само устройство без ссылки на него (вид детектора)
function ruleUsesScan(ids,ev){
  const out=[],cov=(ref,dt)=>ids.some(x=>ruleRefCovers(ref,x,dt)),hit=t=>cov(t.ref,triggerKind(t).devTypes)||!!ev?.(t);
  rules.forEach(r=>{
    const uses=[];
    r.when.forEach(t=>{if(hit(t))uses.push(`${i18n("событие")} «${triggerBare(t)}»`)});
    (r.cond||[]).forEach(c=>{if(c.ref&&cov(c.ref,condKind(c).devTypes))uses.push(`${i18n("условие")} «${condLabel(c,true)}»`)});
    ruleItems(r).forEach(({it:a})=>{
      if(a.ctl==="waitev"&&hit(a.ev))uses.push(`${i18n("ожидание")} «${triggerBare(a.ev)}»`);
      if(!a.action)return;
      const k=actionKind(a);
      if(cov(a.ref,k.devTypes))uses.push(`${i18n("действие")} «${actionLabelBare(a,{r})}»`);
      else if(k.via&&ids.includes(k.via))uses.push(`${i18n("действие")} «${actionLabelBare(a,{r})}» (${i18n("через оповещатель")})`);
      // «Устройство из события» — действие на том, что сработало: если событие от этого устройства, оно тоже в деле.
      else if(a.ref==="$src"&&r.when.some(t=>triggerKind(t).devTypes.some(d=>k.devTypes.includes(d))&&hit(t)))
        uses.push(`${i18n("действие")} «${actionLabelBare(a,{r})}» (${i18n("на устройстве из события")})`);
    });
    if(uses.length)out.push({r,uses});
  });
  return out;
}
// Карточка «Правила автоматизации (N)» в «Оборудовании»: без неё о правиле узнают, только когда оно сработает.
// У детектора на камере — блок «Правило детектора» и два списка (drlCardHtml, пункт D9)
function ruleUsesCardHtml(n){
  if(handOf(n,"det")&&handCam(find(n.id)?.p))return drlCardHtml(n);
  const list=ruleUsersOfId(n.id),p=rulePresetFor(n);
  let b=list.length?ruleUsesListHtml(list):`<p class="sub">${i18n("Не используется в правилах")}</p>`;
  if(raCam(n))b+=ruleUsesActsHtml(n);
  else if(!list.length&&p)b+=`<button type="button" class="lk lk-act" ${onEv("click",["ruleFromDevice",`${n.id}`])}>${i18n(handOf(n,"relay")?"Создать правило с этим реле…":"Создать правило по событию…")}</button>`;
  return card(`${i18n("Правила автоматизации")} (${list.length})`,b);
}
function ruleUsesListHtml(list){return`<ul class="rl-uses">${list.map(x=>`<li>${ruleIcon(x.r)} <button type="button" class="lk" ${onEv("click",["ruleGoRule",`${x.r.id}`])}>${escHtml(x.r.name)}</button> — <small>${escHtml(x.uses.join("; "))}</small></li>`).join("")}</ul>`}
// «Создать правило» и «Добавить камеру к правилу…» — у камеры (у детектора — меню «Новое правило»)
function ruleUsesActsHtml(n){return`<div class="ra-acts"><button type="button" class="btn s" ${onEv("click",["ruleFromDevice",`${n.id}`])}>${lu("plus")}${i18n("Создать правило")}</button><button type="button" class="btn s" ${onEv("click",["raOpen",`${n.id}`])}>${i18n("Добавить камеру к правилу…")}</button></div>`}
// «Добавить камеру к правилу»: камера встаёт в событие детектора у существующего правила. Новая версия правила — PUT
let ra=null;
function raCam(n){return handCam(n)?n:handOf(n,"det")&&handCam(find(n.id)?.p)?find(n.id).p:null}
// Событие детектора в терминах правил. Видов без своего события в справочнике — det/other, у встроенного — с шаблоном
// Своё событие есть у видов DET_TRIG_OWN. Остальные — det/other: встроенный по шаблону, серверный по виду (запрос mockup об этих событиях)
function detTrig(code,template){return DET_TRIG_OWN.includes(code)?{kind:code,match:{}}:{kind:"other",match:template?{template}:code&&code!=="other"?{detectorKind:code}:{}}}
function raTrig(n){return handOf(n,"det")?detTrig(DET_KIND_CODE[n.kind]||"motion",n.template):null}
function raCands(){
  const want=ra.trig,q=ra.q.trim().toLowerCase();
  return rules.filter(r=>r.start==="event"&&(!q||r.name.toLowerCase().includes(q))).flatMap(r=>{
    // Событие одного детектора (match.detector) другой камере не подходит
    const i=r.when.findIndex(t=>t.sub==="det"&&!t.match?.detector&&(!want||(t.kind===want.kind&&Object.entries(want.match).every(([k,v])=>t.match?.[k]===v))));
    if(i<0)return[];
    const t=r.when[i];
    return[{r,i,t,has:ruleRefCovers(t.ref,ra.cam.id,triggerKind(t).devTypes),fromEv:t.ref==="$src"}];
  }).sort((a,b)=>a.has-b.has||a.r.name.localeCompare(b.r.name,"ru",{numeric:true}));
}
function raOpen(id){
  const n=find(id)?.n,cam=raCam(n);if(!cam)return;
  ra={id,cam,trig:raTrig(n),q:"",pick:""};raRender();
}
function raCancel(){closeBulkModal();ra=null}
function raSet(id){ra.pick=id;raRender()}
function raQ(el){ra.q=el.value;typeLater("ra",raQPaint,!ra.q.trim())}
function raQPaint(late){const back=typeFocused(late,".ra-q input");raRender();const i=back&&document.querySelector(".ra-q input");if(i){i.focus();i.setSelectionRange(i.value.length,i.value.length)}}
function raNew(){const id=ra.id;raCancel();ruleFromDevice(id)}
function raRender(){
  if(!ra)return;
  const c=raCands(),hit=c.find(x=>x.r.id===ra.pick&&!x.has);
  const rows=c.map(x=>`<label class="rl-opt ${x.has?"ra-off":""} ${ra.pick===x.r.id?"on":""}"><input type="radio" name="raPick" ${ra.pick===x.r.id?"checked":""} ${x.has?"disabled":""} ${onEv("change",["raSet",`${x.r.id}`])}><span>${ruleIcon(x.r)} ${escHtml(x.r.name)}<small>${escHtml(triggerBare(x.t))}${x.has?` · ${i18n("камера уже входит")}`:""}</small></span></label>`).join("")||`<p class="sub">${i18n(ra.q?"Ничего не найдено":"Нет правил для этого события. Создать новое правило.")}</p>`;
  openBulkModal(`${i18n("Добавить камеру к правилу")}`,
    `<p class="sub" style="margin:0 0 8px">${i18n("Камера")} «${escHtml(locName(ra.cam))}» ${i18n("будет запускать выбранное правило. Консоль не изменит другие настройки правила.")}</p>
     <div class="sq lan-sq cp-sq ra-q"><input value="${escHtml(ra.q)}" placeholder="${i18n("Название правила…")}" ${onEv("input",["raQ",onEv.el])}></div>
     <div class="ra-list">${rows}</div>`,
    `<button type="button" class="btn" ${onEv("click",["raCancel"])}>${i18n("Отмена")}</button><button type="button" class="btn" ${onEv("click",["raNew"])}>${i18n("Создать новое…")}</button><span class="tfoot-gap"></span><button type="button" class="btn pri" ${hit?"":"disabled"} ${onEv("click",["raApply"])}>${i18n("Добавить")}</button>`);
}
function raApply(){
  const x=raCands().find(y=>y.r.id===ra.pick&&!y.has);if(!x)return;
  const cam=ra.cam,was=ruleClone(x.r),next=ruleClone(x.r),t=next.when[x.i],p=refParts(t.ref==="$src"?"":t.ref);
  t.ref=refMake([...p.inc,cam.id],p.ex);
  const camName=locName(cam);raCancel();
  API.put(`/rules/${next.id}`,ruleBody(next),autoVer.get(next.id)).then(async y=>{
    ruleSave(y);await ruleHistLoad(y.id);gear();
    const hv=((ruleHist[y.id]||[]).slice(-1)[0]||{}).v;
    toastAction("rundo:"+y.id+":"+(ruleUndoSeqSet(ruleUndoSeq+1)),`«${camName}» ${i18n("добавлена к правилу")} «${y.name}»`,i18n("Отменить"),()=>{
      API.put(`/rules/${y.id}`,Object.assign(ruleBody(was),{historyNote:{code:"undo",params:{number:hv}}}),autoVer.get(y.id)).then(z=>{ruleSave(z);return ruleHistLoad(z.id)}).then(()=>{gear();toast("Изменение отменено")}).catch(e=>toast(problemText(e)));
    },10000);
  }).catch(e=>toast(problemText(e)));
}
// Карточка нужна там, где устройство бывает событием или действием, и только на первой вкладке («Подключение»).
function ruleUsesFor(n){
  if(app!=="hw"||!typeIn(n,["camera","sensor","relay","acfa_sensor","det"])||lanTabOpen(n))return"";
  if(handOf(n,"det"))return"";// у детектора правила — разделом в столбце настроек (dwPanelHtml): карточка делится на две половины
  const tabs=tabsFor(n);
  if(tabs.length&&tab!==tabs[0][0])return"";
  return ruleUsesCardHtml(n);
}
// Переход из «Оборудования» к правилу: раздел открывается без собственной вспышки (ruleQuiet), подсветит ruleOpen.
function ruleGoRule(id){
  if(!ruleGoApp())return;
  ruleOpen(id,true);
}

// ── Проверка раздела целиком ──
// Что стоит поправить, пока оно не сработало или не промолчало: ошибки, петли, недоступные
// устройства, молчащие и застрявшие в «Только журнале» правила. Считается по всем правилам сразу.
const RULE_AUDIT_GROUPS=[["err","Ошибки"],["loop","Возможные петли"],["down","Недоступные устройства"],["idle","Не запускались 30 дней"],["watch","Долго в состоянии «Только журнал»"],["mute","Приглушены дольше суток"],["same","Одно событие — несколько правил"]];
function ruleAudit(){return ruleMemo("audit",ruleAuditBuild)}
// «Тот же объект»: устройство, на котором висят и реле, и вход (регистратор, СКУД, камера).
function ruleHostId(n){
  const a=ruleAncestors(n);
  const h=a.slice(1).find(x=>typeIn(x,["ipsrv","acfa","camera"]));
  return h?h.id:(a[1]||n).id;
}
function ruleAuditBuild(){
  const out=[],add=(kind,r,what,todo,others)=>out.push({kind,r,what,todo,others:others||[]});
  const live=rules.filter(r=>!rulePendingIds().has(r.id));
  live.forEach(r=>ruleIssues(r).forEach(x=>add("err",r,i18n(x),i18n("Исправьте в карточке правила"))));
  // Петли: щёлкнули реле — сработал вход того же устройства; выключили камеру — обрыв потока.
  // Одна строка на действие: все правила, которые оно может запустить, перечислены в ней.
  live.forEach(a=>ruleActs(a).forEach(({it:act})=>{
    if(act.ref==="$src")return;
    const k=actionKind(act),devs=ruleStepDevices(act,[]);
    if(!devs.length||(k.action!=="output"&&k.action!=="disable"))return;
    const hosts=new Map(devs.map(n=>[ruleHostId(n),n])),ids=new Set(devs.map(n=>n.id)),hits=new Map();
    live.forEach(b=>b.when.forEach(tk=>{
      const tkk=triggerKind(tk),evs=refNodes(tk.ref,tkk.devTypes);
      const ev=k.action==="output"&&tkk.kind==="io.input"?evs.find(e=>hosts.has(ruleHostId(e)))
        :k.action==="disable"&&tkk.kind==="silent"?evs.find(e=>ids.has(e.id)):null;
      if(ev&&!hits.has(b.id))hits.set(b.id,{b,ev});
    }));
    if(!hits.size)return;
    const list=[...hits.values()],names=list.map(x=>`«${x.b.name}»`).join(", "),first=list[0].ev;
    const others=list.map(x=>x.b).filter(b=>b.id!==a.id);
    if(k.action==="output"){
      const relay=hosts.get(ruleHostId(first)),host=ruleNodeById(ruleHostId(first));
      add("loop",a,`${i18n("Щёлкает")} «${locName(relay)}» — ${i18n("срабатывает вход на том же устройстве")}${host?` «${locName(host)}»`:""} ${i18n("и может запустить")} ${names}`,
        i18n("Проверить, замыкает ли реле эти входы. Если замыкает, правила будут запускать друг друга без остановки. В этом случае выбрать другое реле"),others);
    }else add("loop",a,`${i18n("Выключение камеры")} «${locName(first)}» ${i18n("вызовет событие «Обрыв потока камеры» в")} ${names}`,
      i18n("Убрать эту камеру из события «Обрыв потока камеры» или не включать оба правила одновременно"),others);
  }));
  // Петли через «Запустить правило»: A запускает B, B запускает A. Цепочка оборвётся на глубине RULE_CHAIN_MAX, но это не замысел.
  // Правило с chain:false в цепочку не входит (там ошибка правила-источника).
  const edges=new Map(live.map(a=>[a.id,[...new Set(ruleActs(a).filter(x=>x.it.action==="runrule").map(x=>x.it.rule))].filter(id=>{const t=live.find(x=>x.id===id);return t&&t.chain!==false})])),cyc=new Set();
  live.forEach(a=>{
    const go=(id,path)=>(edges.get(id)||[]).forEach(n=>{
      if(n===a.id){
        const key=[...path].sort().join();if(cyc.has(key))return;cyc.add(key);
        const nm=[...path,a.id].map(x=>`«${(rules.find(y=>y.id===x)||{}).name}»`).join(" → ");
        add("loop",a,`${i18n("«Запустить правило» замыкает цепочку")}: ${nm}. ${i18n("Она оборвётся на глубине")} ${RULE_CHAIN_MAX}`,
          i18n("Убрать действие «Запустить правило» в одном из правил цепочки. Или выключить «Может запускаться другими правилами» у одного из правил"),path.slice(1).map(x=>rules.find(y=>y.id===x)));
      }else if(!path.includes(n)&&path.length<RULE_CHAIN_MAX)go(n,[...path,n]);
    });
    go(a.id,[a.id]);
  });
  // Одно событие — несколько правил с действиями на одни и те же устройства: порядок решает, что случится первым.
  live.filter(r=>r.on&&r.start==="event").forEach((a,i,all)=>all.slice(i+1).forEach(b=>{
    if(!ruleSameEvent(a,b))return;
    const ids=r=>new Set(ruleActs(r).filter(x=>x.it.ref!=="$src").flatMap(x=>ruleStepDevices(x.it,[]).map(n=>n.id)));
    const ia=ids(a),shared=[...ids(b)].filter(x=>ia.has(x));if(!shared.length)return;
    const nm=shared.slice(0,2).map(x=>`«${locName(ruleNodeById(x))}»`).join(", ")+(shared.length>2?` ${i18n("и ещё")} ${shared.length-2}`:"");
    const first=ruleOrdList(a)[0];
    add("same",a,`${i18n("Правила")} «${a.name}» ${i18n("и")} «${b.name}» ${i18n("реагируют на одно событие и управляют")} ${nm}`,
      `${i18n("Порядок задают в карточке «Если». Сейчас первым выполняется правило")} «${first.name}»`,[b]);
  }));
  // Приглушены дольше суток — скорее забыли, чем так задумано.
  live.forEach(r=>{
    const m=ruleMuteNow(r);if(!m||!m.since)return;
    const hrs=Math.floor((Date.now()-new Date(m.since.replace(" ","T")).getTime())/36e5);
    if(hrs>=24)add("mute",r,`${i18n("Приглушено с")} ${ruleMuteTill({until:m.since})} ${i18n("до")} ${ruleMuteTill(m)}${m.why?` (${m.by}: ${m.why})`:` (${m.by})`}`,i18n("Снять приглушение или создать окно обслуживания"));
  });
  // Действия на недоступных устройствах включённых правил.
  live.filter(r=>r.on).forEach(r=>ruleActs(r).forEach(({it:act})=>{
    if(act.ref==="$src")return;
    const devs=ruleStepDevices(act,[]),keep=actionKind(act).action==="disable",bad=devs.filter(n=>ruleDevDown(n,keep));
    if(!bad.length)return;
    const lab=`«${actionLabelBare(act)}»`,off=bad.filter(n=>ruleAncestors(n).some(x=>x.online===false)).length;
    const why=off===bad.length?i18n("без связи"):i18n("без связи или выключено");
    add("down",r,devs.length===1?`${i18n("Действие")} ${lab} ${i18n("не выполнится")}: ${ruleDevDown(bad[0],keep)}`
      :bad.length===devs.length?`${i18n("Действие")} ${lab} ${i18n("не выполнится")}: ${i18n("все")} ${devs.length} ${i18n("недоступны")} (${why})`
      :`${i18n("Действие")} ${lab} ${i18n("выполнится частично")}: ${i18n("недоступно")} ${bad.length} ${i18n("из")} ${devs.length} (${why})`,
      i18n("Проверить связь с устройствами или выбрать другие устройства"));
  }));
  // «Не запускались 30 дней»: правило моложе 30 дней в группу не идёт — у нового правила запусков ещё нет, и
  // «Проверить условия запуска» сбивало с толку (проход за человека 2026-12-10)
  const old30=r=>{const at=r.created?.at;if(!at)return true;const t=new Date(at.replace(" ","T")).getTime();return isNaN(t)||Date.now()-t>=30*864e5};
  live.filter(r=>r.on&&!r._new&&old30(r)&&!ruleRealFires(r.id).length)
    .forEach(r=>add("idle",r,i18n("Запусков нет"),i18n("Проверить условия запуска или выключить правило")));
  live.filter(r=>r.on&&r.watch&&r.watchSince).forEach(r=>{
    const days=Math.floor((Date.now()-new Date(r.watchSince+"T00:00:00").getTime())/864e5);
    if(days>7)add("watch",r,`${i18n("Уже")} ${days} ${i18n(plural(days,"день|дня|дней"))} (${i18n("с")} ${r.watchSince.slice(8,10)}.${r.watchSince.slice(5,7)})`,i18n("Перевести правило в состояние «Работает» или выключить его"));
  });
  return out;
}
function ruleAuditOpen(){
  ruleAreaMemo.delete("audit");
  const list=ruleAudit(),n=rules.length;
  const sum=`${i18n("Проверено")} ${n} ${i18n(plural(n,"правило|правила|правил"))}: ${list.length?`${list.length} ${i18n(plural(list.length,"замечание|замечания|замечаний"))}`:i18n("замечаний нет")}`;
  const go=id=>`closeBulkModal();ruleOpen('${id}',true)`;
  const rows=RULE_AUDIT_GROUPS.map(([g,lab])=>{
    const l=list.filter(x=>x.kind===g);if(!l.length)return"";
    return`<tr class="rl-ag"><td colspan="3">${i18n(lab)} (${l.length})</td></tr>`+l.map(x=>`<tr><td><button type="button" class="lk" ${onEv("click",go(x.r.id))}>${escHtml(x.r.name)}</button></td><td>${escHtml(x.what)}</td><td>${escHtml(x.todo)}${x.others.map(o=>` <button type="button" class="lk" ${onEv("click",go(o.id))}>${i18n("Открыть")} «${escHtml(o.name)}»</button>`).join("")}</td></tr>`).join("");
  }).join("");
  openBulkModal(i18n("Проверка правил"),
    `<p><b>${escHtml(sum)}</b></p>${list.length?`<table class="bk-table rl-audit"><thead><tr><th>${i18n("Правило")}</th><th>${i18n("Что не так")}</th><th>${i18n("Что сделать")}</th></tr></thead><tbody>${rows}</tbody></table>`:""}
     <p class="sub">${i18n("Проверка ничего не изменяет. Чтобы исправить правило, открыть его по ссылке и изменить в карточке правила.")}</p>`,
    `<button type="button" class="btn" ${onEv("click",["closeBulkModal"])}>${i18n("Закрыть")}</button>`,"bbox-wide");
}

// ── Ссылки правил на удаляемые устройства ──
// Правила, в которых используется любое из устройств (и всё, что лежит под ними).
function ruleUsersOf(nodes){
  const ids=new Set();walk(x=>ids.add(x.id),nodes);
  // Область, в которую устройство входит само, правило не ломает — считаются только явные ссылки.
  // Удаляется сервер, папка или домен — правила с областью на них тоже под ударом: область станет битой.
  const hit=t=>ids.has(t)||(refIsArea(t)&&ids.has(t.slice(t.indexOf(":")+1)));
  return rules.filter(r=>ruleRefItems(r).some(it=>refToks(it.ref).some(hit))||ruleActs(r).some(x=>{const v=actionKind(x.it).via;return v&&ids.has(v)}));
}
// Устройство удалено: ссылки на него остаются в правилах как «удалено: «имя»», а не
// молча указывают в никуда. Снимок черновика переписывается так же — иначе это
// выглядело бы правкой пользователя.

// ── Порядок правил на одно событие ──
// Правила, которым пришло одно и то же событие, выполняются по порядку r.order. Это отношение между правилами,
// а не правка одного из них: порядок меняется сразу, с «Отменить», мимо черновика.
function ruleOrd(r){return r.order!==undefined?r.order:1000+rules.indexOf(r)}
// Общие устройства двух ссылок события (область раскрывается в устройства подходящего типа).
function ruleRefsMeet(ra,rb,dt){
  if(!ra||!rb||refBroken(ra)||refBroken(rb))return false;
  if(ra===rb)return true;
  const ids=x=>refIsGroup(x)?refNodes(x,dt).map(n=>n.id):[(refNode(x)||{}).id||x],a=new Set(ids(ra));
  return ids(rb).some(i=>a.has(i));
}
function ruleSameEvent(a,b){return a.when.some(t=>b.when.some(u=>t.sub===u.sub&&t.kind===u.kind&&ruleRefsMeet(t.ref,u.ref,triggerKind(t).devTypes)))}
function ruleSiblings(r){
  if(r.start!=="event")return[];
  const pend=rulePendingIds();
  return rules.filter(b=>b!==r&&b.start==="event"&&!pend.has(b.id)&&ruleSameEvent(r,b));
}
function ruleOrdList(r){return[r,...ruleSiblings(r)].sort((a,b)=>ruleOrd(a)-ruleOrd(b))}
function ruleOrderMove(id,d){
  const r=rules.find(x=>x.id===id);if(!r)return;
  if(rulePendingIds().has(id))return;
  const l=ruleOrdList(r),o=l[l.indexOf(r)+d];if(!o)return;
  // Весь список перенумеровывается подряд: одинаковые order у соседей не дают переставить одну пару.
  const prev=l.map(x=>[x.id,x.order]),vals=l.map(ruleOrd).sort((x,y)=>x-y).map((v,i,a)=>(a[i]=i&&v<=a[i-1]?a[i-1]+1:v));
  const nl=[...l],at=l.indexOf(r);nl.splice(at,1);nl.splice(at+d,0,r);
  const send=pairs=>API.post("/rules/reorder",{items:pairs.map(([ruleId,order])=>({ruleId,version:autoVer.get(ruleId),order}))}).then(res=>{res.items.forEach(x=>ruleSave(x))});
  send(nl.map((x,i)=>[x.id,vals[i]])).then(()=>{
    paint();
    toastAction("rord:"+id+":"+(ruleUndoSeqSet(ruleUndoSeq+1)),`${i18n("Порядок на событие")}: «${r.name}» ${i18n(d<0?"выполняется раньше":"выполняется позже")}`,i18n("Отменить"),()=>{
      send(prev).then(()=>{paint();toast("Изменение отменено")}).catch(e=>toast(problemText(e)));
    },10000);
  }).catch(e=>toast(problemText(e)));
}
function ruleOrderHtml(r){
  const l=ruleOrdList(r);if(l.length<2)return"";
  const i=l.indexOf(r),n=l.length-1;
  const mv=(d,sym,t,dis)=>`<button type="button" class="btn s btn-icon" ${dis||rulePendingIds().has(r.id)?"disabled":""} data-tip="${i18n(t)}" aria-label="${i18n(t)}" data-fk="ord:${r.id}:${d}" data-needs="reorderRules" ${onEv("click",["ruleOrderMove",`${r.id}`,d])}>${sym}</button>`;
  return`<div class="rl-ord" role="group" aria-label="${i18n("Порядок выполнения")}"><div class="rl-th">${i18n("На это событие также реагируют ещё")} ${n} ${i18n(plural(n,"правило|правила|правил"))}</div>
    <ol class="rl-ordl">${l.map(b=>b===r
      ?`<li class="cur"><b>${escHtml(b.name)}</b> <span class="sub">· ${i18n("это правило")}</span> ${mv(-1,lu("arrow-up"),"Выполнять раньше",i===0)}${mv(1,lu("arrow-down"),"Выполнять позже",i===l.length-1)}</li>`
      :`<li><button type="button" class="lk" ${onEv("click",["ruleOpen",`${b.id}`,true])}>${escHtml(b.name)}</button> <span class="sub">· ${i18n(ruleStateName(b))}</span></li>`).join("")}</ol>
    <p class="sub">${i18n("Сервер выполняет правила в этом порядке. Порядок действует для всех этих правил, поэтому консоль изменяет его сразу, без плана. Чтобы отменить изменение, нажать «Отменить» в уведомлении внизу.")}</p></div>`;
}

// ── Тишина: разовое приглушение и окна обслуживания ──
// Приглушённое правило запускается и пишет трассу, но действий не выполняет: в журнале — «приглушено до …».
function ruleStamp(d){return localStamp(d.toISOString())}
function ruleMuteAt(r,d){const m=r.mute,t=ruleStamp(d||ruleClockNow());return m&&t<m.until&&(!m.since||t>=m.since)?m:null}
// Сейчас — по часам сервера: начало приглушения ставит сервер, а часы браузера могут от них отставать
function ruleClockNow(){return new Date(promptNow())}
function ruleMuteNow(r){return ruleMuteAt(r,ruleClockNow())}
// «18:00» — если сегодня, иначе «24.10 18:00».
function ruleMuteTill(m){return m.until.slice(0,10)===ruleStamp(ruleClockNow()).slice(0,10)?m.until.slice(11):`${m.until.slice(8,10)}.${m.until.slice(5,7)} ${m.until.slice(11)}`}
let rmu=null;   // {ids, opt:"1h"|"day"|"until", until, why}
function ruleMuteOpen(ids){
  closeTreeCtx();
  const pend=rulePendingIds(),list=ids.filter(id=>rules.some(r=>r.id===id)&&!pend.has(id));
  if(!list.length){toast("Нечего приглушать");return}
  rmu={ids:list,opt:"1h",until:"",why:""};
  ruleMuteRender();
}
function ruleMuteUntilStamp(){
  const d=ruleClockNow();
  if(rmu.opt==="1h"){d.setHours(d.getHours()+1);return ruleStamp(d)}
  if(rmu.opt==="day")return`${ruleStamp(d).slice(0,10)} 23:59`;
  return rmu.until?rmu.until.replace("T"," ").slice(0,16):"";
}
function ruleMuteOk(){const u=ruleMuteUntilStamp();return!!u&&u>ruleStamp(ruleClockNow())}
function ruleMuteSync(){const b=document.getElementById("rmuApply");if(b)b.disabled=!ruleMuteOk()}
function ruleMuteOpt(v){rmu.opt=v;ruleMuteRender()}
function ruleMuteUntil(v){rmu.until=v;ruleMuteSync()}
function ruleMuteWhy(v){rmu.why=v}
function ruleMuteKey(e){if(e.key==="Enter"&&ruleMuteOk()){e.preventDefault();ruleMuteApply()}}
function ruleMuteRender(){
  const n=rmu.ids.length,opt=(v,t,extra="")=>`<label class="rl-opt ${rmu.opt===v?"on":""}"><input type="radio" name="rmuOpt" ${rmu.opt===v?"checked":""} ${onEv("change",["ruleMuteOpt",v])}><span><b>${i18n(t)}</b>${extra}</span></label>`;
  const names=rmu.ids.slice(0,5).map(id=>`<li>«${escHtml(rules.find(r=>r.id===id).name)}»</li>`).join("")+(n>5?`<li>${i18n("и ещё")} ${n-5}</li>`:"");
  openBulkModal(`${i18n("Приглушить")}: ${n} ${i18n(plural(n,"правило|правила|правил"))}`,
    `<p>${i18n("Правило запускается и записывает трассу, но не выполняет действия. В трассе будет запись «действия не выполнены: приглушено до …».")}</p><ul class="bk-del">${names}</ul>
     <div class="rl-opts">${opt("1h","На 1 час")}${opt("day","До конца дня")}${opt("until","До даты и времени…",rmu.opt==="until"?`<small><input type="datetime-local" aria-label="${i18n("Дата и время")}" value="${escHtml(rmu.until)}" ${onEv("input",["ruleMuteUntil",onEv.value])} ${onEv("change",["ruleMuteUntil",onEv.value])}></small>`:"")}</div>
     <div class="g" style="margin-top:10px"><div><label for="rmuWhy">${i18n("Причина")}</label><input type="text" id="rmuWhy" value="${escHtml(rmu.why)}" placeholder="${i18n("Например: пусконаладка, ремонт датчика")}" ${onEv("input",["ruleMuteWhy",onEv.value])} ${onEv("keydown",["ruleMuteKey",onEv.event])}></div></div>
     ${ruleMuteOk()?"":`<p class="sub" role="status">${i18n("Это время уже прошло. Выбрать время в будущем.")}</p>`}
     <p class="sub">${i18n("Консоль применяет это сразу. Чтобы отменить, нажать «Отменить» в уведомлении внизу или «Снять сейчас» в карточке правила.")}</p>`,
    `<button type="button" class="btn" ${onEv("click",["closeBulkModal"])}>${i18n("Назад")}</button><button type="button" class="btn pri" id="rmuApply" ${ruleMuteOk()?"":"disabled"} ${onEv("click",["ruleMuteApply"])}>${i18n("Приглушить")}</button>`);
  setTimeout(()=>{const a=document.activeElement;if(!a||a===document.body||!document.getElementById("bmodal")?.contains(a))document.querySelector('#bmodal input[name="rmuOpt"]:checked')?.focus()},30);
}
function ruleMuteApply(){
  if(!rmu||!ruleMuteOk())return;
  const m={since:ruleStamp(ruleClockNow()),until:ruleMuteUntilStamp(),by:ACC_ME,why:(rmu.why||"").trim()},ids=rmu.ids;
  closeBulkModal();ruleMuteSetTo(ids,m);
}
// m — новое приглушение или null (снять). Сразу, не через черновик; снимок черновика переживает сброс — см. ruleRestore.
function ruleMuteSetTo(ids,m){
  closeTreeCtx();
  const rs=ids.map(id=>rules.find(x=>x.id===id)).filter(Boolean);if(!rs.length)return;
  const prev=rs.map(r=>[r.id,r.mute?ruleClone(r.mute):null]);
  const mute=x=>x?{until:stampIso(x.until),reason:x.why||""}:null;
  rulesUpdate(rs.map(r=>({ruleId:r.id,set:{mute:mute(m)}}))).then(res=>{
    ids.forEach(id=>ruleSel.delete(id));paint();
    if(res.failed.length)toast(problemText(res.failed[0].code));
    const n=res.done.length;if(!n)return;
    const what=n===1?`«${res.done[0].name}»`:`${n} ${i18n(plural(n,"правило|правила|правил"))}`;
    toastAction("rmute:"+ids.join(",")+":"+(ruleUndoSeqSet(ruleUndoSeq+1)),m?`${i18n("Приглушено до")} ${ruleMuteTill(m)}: ${what}`:`${what}: ${i18n("приглушение снято")}`,i18n("Отменить"),()=>{
      rulesUpdate(prev.filter(([id])=>res.done.some(x=>x.id===id)).map(([ruleId,v])=>({ruleId,set:{mute:mute(v)}}))).then(()=>{paint();toast("Изменение отменено")}).catch(e=>toast(problemText(e)));
    },10000);
  }).catch(e=>toast(problemText(e)));
}
// ── Между камерами: документ V/07.5 ──
// Сценарий между камерами — не Rule: документ домена, пишется целиком. Форма говорит deviceId, член камеры выводит сервер.
// Чужая правка документа — 412: перечитываем и говорим, что изменилось
const SCEN={did:null,doc:null,status:[],edit:null,note:"",found:{when:[],then:[]}};
function scenDid(){return SCEN.did||domainFilter||domains[0]?.id}
async function scenLoad(did){
  SCEN.did=did||scenDid();
  const[doc,st]=await Promise.all([API.get(`/units/${SCEN.did}/scenarios`),can("getScenariosStatus")?API.get(`/units/${SCEN.did}/scenarios/status`):{items:[]}]);
  SCEN.doc=doc;SCEN.status=st.items;
  // Виды событий сценариев — из документа (ScenarioDoc.kinds); старый бэкенд без поля — справочник
  if(Array.isArray(doc.kinds))refScenKindsSet(doc.kinds);
  await hwEnsure(doc.items.flatMap(x=>[x.when.deviceId,x.then.deviceId]));
  if(app==="rules"&&rule==="between")paint();
}
function scenPick(did){SCEN.edit=null;SCEN.note="";SCEN.doc=null;scenLoad(did).catch(e=>toast(problemText(e)))}
function scenCam(id){return id?locName(find(id)?.n||{name:"—"}):"—"}
function scenAct(t){return t.action==="preset"?`${i18n("пресет")} ${t.n}`:`${i18n("выход")} ${t.port}`}
function scenStateHtml(x){
  const s=SCEN.status.find(y=>y.name===x.name);
  if(x.enabled===false)return`<span class="sub">${i18n("выключен")}</span>`;
  if(!s)return`<span class="sub">${i18n("нет данных от исполнителя")}</span>`;
  if(s.phase==="refused")return`<span class="bd off">${i18n("отказ")}${s.reason?": "+escHtml(s.reason):""}</span>`;
  return`<span class="bd">${i18n("работает")}</span> <span class="sub">${i18n("просьб")} ${s.asked} · ${i18n("выполнено")} ${s.outcomes.performed} · ${i18n("отказ")} ${s.outcomes.refused} · ${i18n("истекло")} ${s.outcomes.expired} · ${i18n("неизвестно")} ${s.outcomes.unknown}</span>`;
}
function scenUI(){
  if(!SCEN.doc){scenLoad().catch(e=>toast(problemText(e)));paintMain(mainHd(i18n("Автоматизация"),i18n("Между камерами"),"")+`<div class="sc sub">${i18n("Загрузка…")}</div>`);return}
  const rows=SCEN.doc.items.map((x,i)=>`<div class="it" data-scen="${i}"><span>${escHtml(x.name)}<small>${escHtml(scenCam(x.when.deviceId))} · ${escHtml(x.when.kind)} → ${escHtml(scenCam(x.then.deviceId))} · ${escHtml(scenAct(x.then))}</small></span>${scenStateHtml(x)}
    <button type="button" class="btn s" ${onEv("click",["scenEdit",i])}>${i18n("Изменить")}</button><button type="button" class="btn s" ${onEv("click",["scenDelAsk",i])}>${i18n("Удалить")}</button></div>`).join("");
  const doms=domains.length>1?`<div><label>${i18n("Домен")}</label><select ${onEv("change",["scenPick",onEv.value])}>${domains.map(d=>`<option value="${d.id}" ${d.id===SCEN.did?"selected":""}>${escHtml(locName(d))}</option>`).join("")}</select></div>`:"";
  paintMain(mainHd(i18n("Автоматизация"),i18n("Между камерами"),"Событие на одной камере запускает действие на камере другого кластера. Это не правило. Домен хранит такие сценарии в своём документе")+
    `<div class="sc">${SCEN.note?`<div class="nt">${escHtml(SCEN.note)}</div>`:""}${doms}
      ${card("Сценарии",`${rows||`<p class="sub">${i18n("Сценариев нет")}</p>`}<div class="rl-foot"><button type="button" class="btn s" id="scenAdd" ${onEv("click",["scenNew"])}>${i18n("Сценарий")}</button></div>`)}
      ${SCEN.edit?scenFormHtml():""}</div>`);
}
function scenCamFld(side,label){
  const e=SCEN.edit.row[side];
  const list=SCEN.found[side].map(r=>`<button type="button" class="lk lk-act" ${onEv("click",["scenCamSet",side,r.id])}>${escHtml(r.name)}</button>`).join(" ");
  return`<div><label>${i18n(label)}</label><input type="text" id="scenQ-${side}" placeholder="${escHtml(e.deviceId?scenCam(e.deviceId):i18n("Имя камеры…"))}" ${onEv("input",["scenCamFind",side,onEv.value])}><div>${list}</div></div>`;
}
function scenFormHtml(){
  const r=SCEN.edit.row,t=r.then,kinds=(refScenKinds||[]).map(k=>`<option value="${k}" ${k===r.when.kind?"selected":""}>${escHtml(i18n(DET_KIND_RU[k]||k))}</option>`).join("");
  const num=(key,label,v)=>`<div><label>${i18n(label)}</label><input type="number" value="${v??""}" ${onEv("input",["scenSet",key,onEv.value])}></div>`;
  return card(SCEN.edit.i==null?"Новый сценарий":"Сценарий",`<div class="g2">
    <div><label>${i18n("Имя")}</label><input type="text" id="scenName" value="${escHtml(r.name)}" ${onEv("input",["scenSet","name",onEv.value])}></div>
    ${scenCamFld("when","Камера события")}
    <div><label>${i18n("Событие")}</label><select ${onEv("change",["scenSet","kind",onEv.value])}>${kinds}</select></div>
    ${scenCamFld("then","Камера действия")}
    <div><label>${i18n("Действие")}</label><select ${onEv("change",["scenSet","action",onEv.value])}><option value="preset" ${t.action==="preset"?"selected":""}>${i18n("Пресет")}</option><option value="output" ${t.action==="output"?"selected":""}>${i18n("Выход")}</option></select></div>
    ${t.action==="preset"?num("n","Номер пресета",t.n):num("port","Номер выхода",t.port)}
    ${num("validForSec","Срок просьбы, с",t.validForSec??30)}
    ${num("ratePerMinute","Срабатываний в минуту",r.ratePerMinute??6)}
    <label class="chk"><input type="checkbox" ${r.enabled!==false?"checked":""} ${onEv("change",["scenSet","enabled",onEv.checked])}> ${i18n("Включён")}</label>
  </div><div class="rl-foot"><button type="button" class="btn s pri" id="scenSave" ${onEv("click",["scenSave"])}>${i18n("Применить")}</button> <button type="button" class="btn s" ${onEv("click",["scenCancel"])}>${i18n("Отмена")}</button></div>`);
}
function scenNew(){SCEN.found={when:[],then:[]};SCEN.edit={i:null,base:SCEN.doc,row:{name:"",when:{deviceId:null,kind:(refScenKinds||[])[0]||"motion"},then:{deviceId:null,action:"preset",n:1},enabled:true}};paint()}
function scenEdit(i){SCEN.found={when:[],then:[]};SCEN.edit={i,name:SCEN.doc.items[i].name,base:SCEN.doc,row:JSON.parse(JSON.stringify(SCEN.doc.items[i]))};paint()}
function scenCancel(){SCEN.edit=null;paint()}
function scenSet(k,v){
  const r=SCEN.edit.row,t=r.then;
  if(k==="name")r.name=v;
  else if(k==="kind")r.when.kind=v;
  else if(k==="enabled")r.enabled=!!v;
  else if(k==="ratePerMinute")r.ratePerMinute=Number(v);
  else if(k==="action"){t.action=v;delete t.n;delete t.port;t[v==="preset"?"n":"port"]=1;paint()}
  else t[k]=Number(v);
}
let scenFindT=0;
function scenCamFind(side,q){
  clearTimeout(scenFindT);
  scenFindT=setTimeout(async()=>{
    const did=SCEN.did;let cursor=null,items=[];
    // Поиск ограниченным проходом: страница бывает пустой, спрашиваем, пока не найдётся
    // Камеры — по профилю: вид плагина с vms.camera/1 тоже камера сценария
    do{const r=await API.get("/units",{q,implements:"vms.camera/1",domainId:did,limit:20,cursor});items=r.items;cursor=r.nextCursor||null}while(!items.length&&cursor);
    await hwEnsure(items.map(x=>x.parentId));items.forEach(hwAddRow);
    SCEN.found[side]=items.map(unitRec);paint();
    const el=document.getElementById("scenQ-"+side);if(el){el.value=q;el.focus()}
  },TYPE_PAUSE_MS);
}
function scenCamSet(side,id){SCEN.edit.row[side].deviceId=id;SCEN.found[side]=[];paint()}
// base — документ, с которого начата правка: чтение из потока может подменить SCEN.doc под открытой
// правкой, и запись по свежей версии молча затёрла бы чужое
async function scenWrite(items,after,base=SCEN.doc){
  try{
    SCEN.doc=await API.put(`/units/${SCEN.did}/scenarios`,{items},base.version);
    if(Array.isArray(SCEN.doc?.kinds))refScenKindsSet(SCEN.doc.kinds);
    SCEN.note="";after&&after();paint();
  }catch(e){
    if(e?.problem?.code!=="VERSION_MISMATCH"){toast(problemText(e));return}
    // Документ пишется целиком: конфликт правок разных сценариев — предел. Показываем, что изменилось
    const was=new Map(base.items.map(x=>[x.name,JSON.stringify(x)]));
    await scenLoad(SCEN.did);
    if(SCEN.edit)SCEN.edit.base=SCEN.doc;
    const now=SCEN.doc.items,diff=[...now.filter(x=>was.get(x.name)!==JSON.stringify(x)).map(x=>x.name),...[...was.keys()].filter(n=>!now.some(x=>x.name===n))];
    SCEN.note=`${i18n("Документ изменился. Консоль не записала ваше изменение. Изменились:")} ${diff.join(", ")||"—"}`;
    paint();
  }
}
function scenSave(){
  const e=SCEN.edit,items=e.base.items.map(x=>x),at=e.i==null?-1:items.findIndex(x=>x.name===e.name);
  if(at<0)items.push(e.row);else items[at]=e.row;
  scenWrite(items,()=>{SCEN.edit=null;toast(i18n("Сценарий записан"))},e.base);
}
function scenDelAsk(i){
  const x=SCEN.doc.items[i];
  askConfirm("Удалить сценарий?",`<p>«${escHtml(x.name)}»: ${i18n("консоль удалит только этот сценарий. Камеры и другие сценарии останутся.")}</p>`,"",i18n("Удалить"),()=>scenDelRun(x.name),{html:true,typeCount:1});
}
function scenDelRun(name){
  const key="sdel:"+name,timer=setTimeout(()=>{removeToastAction(key);scenWrite(SCEN.doc.items.filter(x=>x.name!==name))},10000);
  toastAction(key,`«${name}» — ${i18n("удаление через")}`,i18n("Отменить"),()=>{clearTimeout(timer);toast("Удаление отменено")},10000);
}
// ── Копии удержанных записей (пункт F112) ──
// Правило копирует удержанные отрезки хранилища-источника в другое хранилище: шаг replicateFrom с heldOnly (vms.archive/1 1.3)
// и запуск по расписанию «каждые N минут». Блок на вкладке «Хранилище» источника перечисляет такие правила и создаёт новое
// из шаблона rheld; включают и правят правило в его карточке («Автоматизация»): блок ничего не пишет сам
function heldCopySteps(r,archId){
  const out=[],walk=x=>{if(Array.isArray(x))x.forEach(walk);else if(x&&typeof x==="object"){if(x.sub==="unit"&&x.action==="replicateFrom"&&x.args?.heldOnly&&x.args.sourceId===archId)out.push(x);Object.values(x).forEach(walk)}};
  walk(r.then);return out;
}
function heldCopyRules(archId){return can("listRules")?rules.filter(r=>!r._new&&heldCopySteps(r,archId).length):[]}
function heldCopyOk(id="rheld"){const t=RULE_TPL.find(x=>x.id===id);return!!t&&startDeclared(t.start)&&ruleTplDeclared(t)}
function heldCopyRowHtml(r,archId){
  const st=heldCopySteps(r,archId)[0],to=st.ref?refName(st.ref):i18n("хранилище не выбрано"),dep=st.args.depthSec;
  const every=r.start==="sched"&&r.sched?.every?`${i18n("каждые")} ${r.sched.every} ${i18n("мин")}`:i18n("не по расписанию");
  return`<div class="it hc-row" data-held-rule="${escHtml(r.id)}" ${onEv("click",["ruleGoRule",`${r.id}`])}><span>${ruleIcon(r)}</span>
    <span>${escHtml(r.name||i18n("Правило без названия"))}<small>${i18n("Копия в")} «${escHtml(to)}» · ${every} · ${i18n("глубина")} ${dep?escHtml(lagText(dep)):i18n("по периоду")}</small></span>
    <span class="tag">${i18n(r.on?"Включено":"Выключено")}</span></div>`;
}
function heldCopyHtml(n){
  if(!can("listRules")||!archSpec(n).replicaSource||archSpec(n).serverWide)return"";
  const rs=heldCopyRules(n.id),ok=heldCopyOk()&&can("createRule"),all=heldCopyOk("rarch")&&can("createRule");
  return card("Копии удержанных записей",`<p class="sub hc-lead" data-held-copy>${i18n("Когда хранилище заполнено, сервер стирает самую старую запись. Правило копирует удержанные отрезки в другое хранилище до того, как сервер их сотрёт.")}</p>
    ${rs.length?`<div class="hc-list">${rs.map(r=>heldCopyRowHtml(r,n.id)).join("")}</div>`:`<p class="sub" data-held-empty>${i18n("Правил нет. Удержанные отрезки остаются только в этом хранилище и в хранилище инцидентов.")}</p>`}
    ${all?`<p class="sub" data-held-all>${i18n("Чтобы копировать все записи, а не только удержанные, создайте правило «Ночью копировать записи в другое хранилище». Тот же шаг правила без отметки «Только удержанные записи» забирает все записи источника.")}</p>`:""}
    ${ok||all?`<div class="ca-foot hc-foot">${ok?`<button type="button" class="btn s" data-held-new ${onEv("click",["heldCopyNew",`${n.id}`])}>${lu("plus")}${i18n("Создать правило")}</button>`:""}${all?`<button type="button" class="btn s" data-held-all-new ${onEv("click",["heldCopyNew",`${n.id}`,"rarch"])}>${lu("plus")}${i18n("Копировать все записи ночью")}</button>`:""}</div>`:""}`);
}
function heldCopyNew(archId,tpl="rheld"){
  const a=find(archId)?.n;if(!a||!heldCopyOk(tpl)||!ruleGoApp())return;
  ruleNewOpen({start:"sched",tpl,back:{id:archId,tab:"arch"},
    then:[{sub:"unit",action:"replicateFrom",ref:"",args:tpl==="rheld"?{sourceId:archId,heldOnly:true,depthSec:600}:{sourceId:archId},argsNote:`${i18n("Хранилище-источник:")} «${locName(a)}».`}],
    note:"Консоль подставила хранилище-источник. Хранилище для копий нужно выбрать в шаге правила."});
}
// ── Копии удержанных записей: шаг «Забрать записи из другого хранилища» (пункт F112) ──
// Цель шага — хранилище в ref (refMake), источник, камеры, окно проверки — в args команды replicateFrom. Списки — из всех
// хранилищ домена (arch), а не из кэша дерева: в кэше «Автоматизации» хранилищ нет. Камеры — те, что пишут в источник
// (archCameras): другие сервер отклоняет (notInSource). Одна команда — один источник; ещё источник — ещё шаг с той же целью
function hcTargetOk(x,k){return k.kinds.includes("archive."+x.kind)}
function hcSourceOk(x){const sp=archSpec(x);return!!sp.replicaSource&&!sp.serverWide}
function hcStepHtml(a,ps,k){
  const v=a.args||{},tgt=refParts(a.ref||"").inc[0]||"",src=v.sourceId||"",byName=(x,y)=>locName(x).localeCompare(locName(y));
  const sel=(id,opts,cur,fn,lab,tip)=>`<div class="hc-f"><label for="${id}">${i18n(lab)} *</label><select id="${id}" ${tip?`data-tip="${escHtml(i18n(tip))}"`:""} ${onEv("change",[fn,`${ps}`,onEv.value])}><option value="" ${cur?"":"selected"}>${i18n("Выберите…")}</option>${opts.sort(byName).map(x=>`<option value="${escHtml(x.id)}" ${x.id===cur?"selected":""}>${escHtml(locName(x))}</option>`).join("")}</select></div>`;
  const pid="hc-"+String(ps).replace(/\./g,"-"),dirty=ruleDiffLive().length>0;
  const cams=src?archCameras(src):[],pick=Array.isArray(v.cameraIds),chosen=new Set(v.cameraIds||[]);
  const camHtml=!src?`<p class="sub">${i18n("Сначала выбрать хранилище-источник: консоль берёт список камер из него.")}</p>`
    :!cams.length?`<p class="sub">${i18n("В это хранилище не пишет ни одна камера. Копировать нечего.")}</p>`
    :`<div class="hc-seg" role="radiogroup">
        <label class="chk"><input type="radio" name="${pid}-cm" ${pick?"":"checked"} ${onEv("change",["hcCamMode",`${ps}`,"all"])}> ${i18n("Все камеры источника")}${hcCamsAll(src)?` (${cams.length})`:""}</label>
        <label class="chk"><input type="radio" name="${pid}-cm" ${pick?"checked":""} ${onEv("change",["hcCamMode",`${ps}`,"pick"])}> ${i18n("Только выбранные")}</label></div>
      ${pick?hcCamsHtml(pid,ps,cams,chosen,src):""}`;
  // Глубина проверки — только у копии удержанных: полную копию сервер берёт по периоду (пусто — все записи)
  const win=!v.heldOnly||v.from||v.to?"period":"depth";
  const local=x=>x?holdLocal(Date.parse(x)):"";
  return`<div class="rl-f rl-params hc-step" data-hc-step>
    <div class="hc-row2">${sel(pid+"-src",arch.filter(x=>hcSourceOk(x)&&x.id!==tgt),src,"hcSource","Откуда забрать","Хранилище, где камеры пишут видео")}
      ${sel(pid+"-to",arch.filter(x=>hcTargetOk(x,k)&&x.id!==src),tgt,"hcTarget","Куда копировать","Хранилище, куда сервер копирует записи")}</div>
    <div class="hc-f"><label>${i18n("Камеры")}</label>${camHtml}</div>
    <div class="ln ln-sw"><div>${i18n("Только удержанные записи")}</div><div class="sw ${v.heldOnly?"on":""}" role="switch" tabindex="0" aria-checked="${v.heldOnly?"true":"false"}" ${onEv("click",["hcHeld",`${ps}`])}></div></div>
    ${v.heldOnly?`<div class="hc-f"><label>${i18n("Что проверять")}</label><div class="hc-seg" role="radiogroup">
      <label class="chk"><input type="radio" name="${pid}-w" ${win==="depth"?"checked":""} ${onEv("change",["hcWin",`${ps}`,"depth"])}> ${i18n("Самые старые записи")}</label>
      <label class="chk"><input type="radio" name="${pid}-w" ${win==="period"?"checked":""} ${onEv("change",["hcWin",`${ps}`,"period"])}> ${i18n("Период")}</label></div></div>`:`<p class="sub">${i18n("Сервер забирает все записи источника за период. Период пустой — сервер забирает всё, чего ещё не забрал.")}</p>`}
    ${win==="depth"?`<div class="hc-f hc-depth"><label for="${pid}-d">${i18n("Глубина проверки, мин")}</label><input id="${pid}-d" type="number" min="1" max="10080" step="1" value="${v.depthSec?Math.round(v.depthSec/60):""}" ${onEv("change",["hcDepth",`${ps}`,onEv.value])}>
        <small class="sub">${i18n("Сервер проверяет записи от самой старой записи до этой глубины. Глубина должна быть не меньше интервала запуска правила.")}</small></div>`
      :`<div class="hc-row2"><div class="hc-f"><label>${i18n("С")}</label><input type="datetime-local" value="${local(v.from)}" ${onEv("change",["hcPeriod",`${ps}`,"from",onEv.value])}></div>
        <div class="hc-f"><label>${i18n("По")}</label><input type="datetime-local" value="${local(v.to)}" ${onEv("change",["hcPeriod",`${ps}`,"to",onEv.value])}></div></div>`}
    ${tgt?`<div><button type="button" class="btn s" data-hc-add ${onEv("click",["hcAddSource",`${ps}`])}>${lu("plus")}${i18n("Добавить хранилище-источник")}</button>
      <small class="sub">${i18n("Одно действие забирает записи из одного хранилища. Кнопка добавляет действие с той же целью.")}</small></div>`:""}
    ${hcFailHtml(ps,tgt,dirty)}
  </div>`;
}
// Кнопка «Создать правило о сбое»: доступна у применённого шага с целью, при праве создавать правила и при событии
// сбоя, которое объявляет сервер. Недоступна — причина и в подсказке, и текстом рядом (docs/design-rules.md)
function hcFailHtml(ps,tgt,dirty){
  const k=TRIGGER_KINDS.find(x=>x.kind==="replication.failed");
  if(!k||!trigDeclared(k))return"";
  const why=!can("createRule")?i18n("Нет права создавать правила."):!tgt?i18n("Сначала выбрать хранилище, куда копировать."):dirty?i18n("Сначала применить это правило."):"";
  return`<div class="hc-fail"><button type="button" class="btn s" data-hc-fail ${why?`disabled data-tip="${escHtml(why)}"`:""} ${onEv("click",["hcFailRule",`${ps}`])}>${lu("bell")}${i18n("Создать правило о сбое")}</button>
      <small class="sub">${i18n("Если сервер не смог забрать записи, он даёт событие «Копирование записей: сервер не смог забрать записи». Чтобы получить сообщение о сбое, создать правило по этому событию.")}${why?` ${why}`:""}</small></div>`;
}
// Сбой шага «Забрать записи»: ветки «при ошибке» у шага нет (в контракте её нет), о сбое сервер говорит событием
// replication.failed хранилища, куда копирует. Кнопка открывает новое правило с этим событием, целью и источником шага
function hcFailRule(ps){
  const a=ruleThenAt(curRule(),ps);if(!a)return;
  const tgt=refParts(a.ref||"").inc[0]||"",src=a.args?.sourceId||"";
  if(!tgt||ruleDiffLive().length||!can("createRule"))return;   // неприменённое правило копирования кнопка не бросает: она недоступна
  hcFailRuleNew(tgt,src);
}
function hcFailRuleNew(tgt,src){
  const k=TRIGGER_KINDS.find(x=>x.kind==="replication.failed");if(!k)return;
  rnw={start:"event",tpl:"",preset:null};
  ruleNewCreate();
  if(!curRule()?._new)return;   // новое правило не открылось — чужое правило не трогаем
  ruleEdit(r=>{
    r.when=[{sub:k.sub,kind:k.kind,ref:tgt,match:src?{sourceId:src}:{}}];r.then=[];
    const nm=x=>locName(archById(x)||{name:x});
    r.name=src?i18n("Сбой копирования записей из «{src}»").replace("{src}",nm(src)):i18n("Сбой копирования записей в «{tgt}»").replace("{tgt}",nm(tgt));r._auto=false;
  });
}
// Камер в источнике могут быть сотни: список с поиском, «Только отмеченные», отметка найденных разом и итог.
// Запрос и флаг живут в hcQ по шагу: отметка камеры перерисовывает шаг, а запрос остаётся.
const hcQ=new Map();
function hcCamsHtml(pid,ps,cams,chosen,src){
  hcCamsRead(src);
  const all=hcCamsAll(src),st=hcCamQ(pid,src),n=chosen.size,big=!all||cams.length>=CBX_MIN;
  const rows=cams.map(c=>{const show=hcCamShown(c,st,chosen);return`<label class="chk" data-name="${escHtml(locName(c))}" data-tip="${escHtml(locName(c))}" data-id="${escHtml(c.id)}" ${show?"":"hidden"}><input type="checkbox" ${chosen.has(c.id)?"checked":""} ${onEv("change",["hcCam",`${ps}`,`${c.id}`,onEv.checked])}> ${escHtml(locName(c))}</label>`}).join("");
  const shown=cams.filter(c=>hcCamShown(c,st,chosen)).length;
  return`${big?`<div class="hc-tools">
      <input type="text" class="hc-q" placeholder="${i18n("Найти камеру…")}" aria-label="${i18n("Найти камеру")}" autocomplete="off" value="${escHtml(st.q)}" ${onEv("input",["hcCamType",`${pid}`,onEv.value,`${src}`])}>
      <label class="chk"><input type="checkbox" ${st.only?"checked":""} ${onEv("change",["hcCamOnly",`${pid}`,`${src}`,onEv.checked])}> ${i18n("Только отмеченные")}</label>
      <button type="button" class="btn s" ${onEv("click",["hcCamBulk",`${pid}`,`${ps}`,true,`${src}`])}>${i18n("Отметить показанные")}</button>
      <button type="button" class="btn s" ${n?"":"disabled"} ${onEv("click",["hcCamBulk",`${pid}`,`${ps}`,false,`${src}`])}>${i18n("Снять отметки")}</button></div>`:""}
    <div class="hc-cams" data-hc-cams="${pid}">${rows}<p class="sub hc-none" ${shown?"hidden":""}>${i18n("Ничего не найдено")}</p></div>
    <p class="sub hc-count" data-hc-count="${pid}">${big?`${i18n("Показано")} <span data-hc-shown>${shown}</span> ${i18n("из")} ${all?cams.length:i18n("прочитанных")+" "+cams.length} · `:""}${i18n("Отмечено")} ${n}${all?` ${i18n("из")} ${cams.length}`:""}</p>
    ${all?"":`<p class="sub">${i18n("Консоль показывает первые камеры источника. Поиск находит камеру среди всех камер источника на сервере.")}</p>`}
    ${n?"":`<p class="sub hc-warn">${i18n("Отметить хотя бы одну камеру. Без камер правило ничего не копирует.")}</p>`}`;
}
// Запрос поиска живёт по месту шага и по источнику: другой источник на том же месте (смена источника, сдвиг шагов,
// другое правило) начинает с пустого запроса
function hcCamQ(pid,src){let st=hcQ.get(pid);if(!st||st.src!==src)hcQ.set(pid,st={q:"",only:false,src});return st}
function hcCamShown(c,st,chosen){return(!st.only||chosen.has(c.id))&&(!st.q.trim()||matchesText(st.q.trim(),locName(c)))}
function hcCamType(pid,v,src){const st=hcCamQ(pid,src);st.q=v;typeLater("hcCams",()=>hcCamsAll(src)||!String(v||"").trim()?hcCamFilter(pid):hcCamsFind(pid,src,v),!String(v||"").trim())}
// Камеры источника — с сервера (/units?archiveId=, страницы по 200; archCamsLoad): в кэше консоли их может не быть.
// Читаем не больше HC_CAM_PAGES страниц. Остальные камеры находит поиск: /units?archiveId=&q= на сервере
const HC_CAM_PAGES=5,hcCamPages=new Map();
function hcCamsAll(src){return!!archCamIds.get(src)?.done}
function hcCamsRead(src){
  // Дверь хранилища сбросили (hwPut чистит archCamIds) — читаем заново. Чтение уже идёт (таблица хранилища) — ждём его
  if(!src||hcCamsAll(src)||(hcCamPages.has(src)&&archCamIds.has(src)))return;
  hcCamPages.set(src,0);
  (async()=>{
    for(let i=0;i<HC_CAM_PAGES&&!hcCamsAll(src);i++){
      for(let w=0;w<50&&archCamIds.get(src)?.busy;w++)await new Promise(f=>setTimeout(f,100));
      await archCamsLoad(src,true);hcCamPages.set(src,i+1);
    }
    if(app==="rules")paint();
  })();
}
async function hcCamsFind(pid,src,q){
  try{
    const r=await API.get("/units",{archiveId:src,q:q.trim(),limit:200});
    await hwEnsure(r.items.map(x=>x.parentId));
    const b=archCamIds.get(src);r.items.forEach(x=>{hwAddRow(x);b&&b.ids.add(x.uid)});
  }catch(e){}
  if(app!=="rules")return;
  paint();
  const q2=document.querySelector(`[data-hc-cams="${pid}"]`)?.parentElement.querySelector(".hc-q");if(q2){q2.focus();q2.setSelectionRange(q2.value.length,q2.value.length)}
}
function hcCamFilter(pid){
  const host=document.querySelector(`[data-hc-cams="${pid}"]`);if(!host)return;
  const st=hcQ.get(pid)||{q:"",only:false};let shown=0;
  host.querySelectorAll("label[data-id]").forEach(el=>{const on=(!st.only||el.querySelector("input").checked)&&(!st.q.trim()||matchesText(st.q.trim(),el.dataset.name));el.hidden=!on;if(on)shown++});
  const no=host.querySelector(".hc-none");if(no)no.hidden=shown>0;
  const cnt=document.querySelector(`[data-hc-count="${pid}"] [data-hc-shown]`);if(cnt)cnt.textContent=shown;
}
function hcCamOnly(pid,src,on){const st=hcCamQ(pid,src);st.only=!!on;hcCamFilter(pid)}
function hcCamBulk(pid,ps,on,src){
  // Отбор — по данным (запрос и флаг), а не по скрытым строкам: фильтр строк идёт после паузы ввода
  const st=hcCamQ(pid,src);
  hcArgs(ps,g=>{const s=new Set(g.cameraIds||[]);if(on)archCameras(src).filter(c=>hcCamShown(c,st,s)).forEach(c=>s.add(c.id));else s.clear();g.cameraIds=[...s]});
}
// Шаг одной строкой (план, заголовок правила): откуда, какие камеры, только удержанные, окно. Без этого план называл
// только цель, и человек не видел в плане, что именно правило копирует
function hcStepRest(a){
  const g=a.args||{},out=[],src=g.sourceId?arch.find(x=>x.id===g.sourceId):null;
  if(g.sourceId)out.push(`${i18n("из")} «${src?locName(src):g.sourceId}»`);
  if(Array.isArray(g.cameraIds)){const ns=g.cameraIds.map(id=>find(id)?.n).filter(Boolean).map(locName);
    out.push(ns.length&&ns.length===g.cameraIds.length&&ns.length<=3?`${i18n("камеры:")} ${ns.join(", ")}`:`${i18n("камер:")} ${g.cameraIds.length}`)}
  else if(g.sourceId)out.push(i18n("все камеры источника"));
  if(g.heldOnly)out.push(i18n("только удержанные"));
  if(g.depthSec)out.push(`${i18n("глубина")} ${Math.round(g.depthSec/60)} ${i18n("мин")}`);
  else if(g.from||g.to)out.push(`${i18n("период")} ${g.from?holdLocal(Date.parse(g.from)).replace("T"," "):"…"} — ${g.to?holdLocal(Date.parse(g.to)).replace("T"," "):"…"}`);
  return out;
}
function hcStepProblem(a,k){
  if(!k.gen||k.action!=="replicateFrom")return"";
  const g=a.args||{},lab=i18n(k.label);
  if(!g.sourceId)return`«${lab}»: ${i18n("не выбрано хранилище, откуда забрать записи")}`;
  if(!a.ref)return`«${lab}»: ${i18n("не выбрано хранилище, куда копировать записи")}`;
  if(Array.isArray(g.cameraIds)&&!g.cameraIds.length)return`«${lab}»: ${i18n("не отмечена ни одна камера")}`;
  return"";
}
function hcArgs(ps,fn){ruleEdit(r=>{const a=ruleThenAt(r,ps);if(!a)return;a.args=a.args||{};fn(a.args,a)})}
function hcTarget(ps,v){hcArgs(ps,(g,a)=>{a.ref=v?refMake([v],[]):""})}
function hcSource(ps,v){hcArgs(ps,g=>{g.sourceId=v;delete g.cameraIds})}
function hcCamMode(ps,m){hcArgs(ps,g=>{if(m==="pick")g.cameraIds=[];else delete g.cameraIds})}
function hcCam(ps,id,on){hcArgs(ps,g=>{const s=new Set(g.cameraIds||[]);if(on)s.add(id);else s.delete(id);g.cameraIds=[...s]})}
function hcHeld(ps){hcArgs(ps,g=>{if(g.heldOnly){delete g.heldOnly;delete g.depthSec}else{g.heldOnly=true;if(!g.from&&!g.to)g.depthSec=g.depthSec||600}})}
function hcWin(ps,m){hcArgs(ps,g=>{if(m==="depth"){delete g.from;delete g.to;g.depthSec=g.depthSec||600}else{delete g.depthSec;g.from=new Date(Date.now()-864e5).toISOString()}})}
function hcDepth(ps,v){hcArgs(ps,g=>{const n=Math.round(+v);if(n>0)g.depthSec=Math.min(n,10080)*60;else delete g.depthSec})}
function hcPeriod(ps,f,v){hcArgs(ps,g=>{const t=Date.parse(v);if(t)g[f]=new Date(t).toISOString();else delete g[f]})}
function hcAddSource(ps){
  ruleEdit(r=>{
    const path=ruleParsePath(ps),l=ruleThenList(r,path),i=path[path.length-1],a=l&&l[i];if(!a)return;
    const n=ruleClone(a);n.args=Object.assign({},a.args,{sourceId:""});delete n.args.cameraIds;l.splice(i+1,0,n);
  });
}
// ── Поля события по схеме (пробелы D4, D6, D7, D8) ──
// Вид поля берётся из схемы params события (type, enum, x-ui-widget, x-ui-unit, examples, minimum, maximum, if/then), не из имени
// поля: enum — выбор значения своего типа (пол пишется числом 2, не строкой "2"); boolean — любое / да / нет; число с
// x-ui-widget number — одно поле; число без него — «от» и «до» ({min, max}, пустая граница — нет ключа); строка с
// x-ui-widget schedule — выбор расписания; прочая строка — текст с подсказками examples. Поле из ветки then (if/then в params)
// видно, пока условие выполнено. Одно исключение по смыслу события: нагрузка (load.high) — при росте и спаде одно значение
// ({min} или {max}), при выходе из диапазона (trend leave) — Мин и Макс с признаком outside: true («вне диапазона», сервер — с 0.71.0)
const EV_LOAD={event:"load.high",field:"percent",trend:"trend"};
const evSet=v=>v!=null&&v!=="";
const evRangeOf=v=>typeof v==="number"?{min:v,max:v}:v&&typeof v==="object"?v:{};
const evUnit=m=>m.sch?.["x-ui-unit"]||(m.load?"%":"");
let evDlN=0;
function evFt(p){
  if(!p)return"";
  if(p.enum)return"enum";
  const t=[].concat(p.type||[])[0];
  if(t==="boolean")return"bool";
  if(t==="integer"||t==="number")return p["x-ui-widget"]==="number"?"num":"range";
  if(t!=="string")return"";
  if(p["x-ui-widget"]==="schedule")return"sched";
  // Ссылка на объект (x-ref) — выбор объекта (сначала «любой»); дата, время, uuid (format) — не свободный текст: поле остаётся выбором «любое»
  if(p["x-ref"])return"ref";
  return["date","date-time","time","uuid"].includes(p.format)?"":"text";
}
// Поля веток if/then описания params: {id, p — схема поля, c — условие if}
function evThen(params){return[params,...(params?.allOf||[])].filter(x=>x?.if&&x.then?.properties).flatMap(x=>Object.entries(x.then.properties).map(([id,p])=>({id,p,c:x.if})))}
function evProps(params){return{...(params?.properties||{}),...Object.fromEntries(evThen(params).map(f=>[f.id,f.p]))}}
function evIfHolds(c,mm){
  const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  return Object.entries(c?.properties||{}).every(([f,s])=>s.const!==undefined?eq(mm?.[f],s.const):s.enum?s.enum.some(x=>eq(x,mm?.[f])):true)&&(c?.required||[]).every(f=>mm?.[f]!=null);
}
function evEntry(code,id,p,params,names){
  const ex=ruleIsDetRef(p)?{dyn:ruleDetOf(code),det:true}:ruleLstField(id,p,params?.properties);
  const c=evThen(params).find(f=>f.id===id)?.c,ft=ex.dyn?"":evFt(p);
  return{id,label:propLabel(p,id),opts:p.enum||[],pre:propLabel(p,id),...names(p),...ex,
    ...(ft?{ft,sch:p,load:code===EV_LOAD.event&&id===EV_LOAD.field&&(ft==="range"||ft==="num")}:{}),
    ...(c?{off:mm=>!evIfHolds(c,mm)}:{})};
}
// Значение из поля формы — в тип схемы: число enum остаётся числом, да/нет — true/false
function evCoerce(m,s){
  if(!evSet(s))return undefined;
  if(m?.ft==="bool")return s==="true";
  const o=(m?.opts||[]).find(x=>String(x)===String(s));
  return o!==undefined?o:s;
}
// Запись поля в match. b — граница диапазона (min, max) или «=» для одного числа; пустое значение снимает поле
function evPut(k,match,f,v,b){
  const m=k.match.find(x=>x.id===f);
  if(b){
    const n=evSet(v)&&isFinite(+v)?+v:null,o={...evRangeOf(match[f])};
    if(b==="=")o.min=o.max=n;else o[b]=n;
    const x=b==="="?n:{...(o.min!=null?{min:o.min}:{}),...(o.max!=null?{max:o.max}:{})};
    if(x==null||typeof x==="object"&&!Object.keys(x).length)delete match[f];
    else match[f]=m?.load&&match.trend==="leave"&&ruleFeat("matchOutside")?{...x,outside:true}:x;   // выход из диапазона — {min, max, outside: true}
  }else if(m?.ft==="contains"){
    const t=String(v??"").trim();   // «Текст содержит»: слова фразы — список {contains} (контракт 0.75.0), пусто — поля нет
    if(t)match[f]={contains:evWords(t)};else delete match[f];
  }else{
    const x=evCoerce(m,v);
    if(x===undefined)delete match[f];else match[f]=x;
  }
  if(f===EV_LOAD.trend)evTrendFix(k,match);
  k.match.forEach(x=>{if(x.ft&&x.off?.(match))delete match[x.id]});   // поле ветки if/then, которое скрылось, значения не держит
  ruleLstPrune(match,f);
}
// Смена «как меняется» у нагрузки: рост и спад хранят одно значение, выход — оба предела. У выхода у границ другой смысл
// (значение 20 при росте — «≥ 20 %», граница выхода 20 — «< 20 %»): в выход и из выхода значение не переносим, его вводят заново
function evTrendFix(k,match){
  const m=k.match.find(x=>x.load);if(!m)return;
  const r=evRangeOf(match[m.id]);
  if(r.min==null&&r.max==null)return;
  if(match.trend==="leave"||r.outside){delete match[m.id];return}
  match[m.id]=match.trend==="down"?{max:r.max??r.min}:{min:r.min??r.max};
}
// Без подписей значений — «Лицо живое: да»: одно «да» не говорит, о каком поле речь
const evBoolName=(m,v)=>m.names?.[String(v)]?i18n(m.names[String(v)]):`${i18n(m.label)}: ${i18n(v?"да":"нет")}`;
// Границы поля: подпись перед полями и список [граница, подпись]
function evBounds(m,match){
  const u=evUnit(m),ul=u?`${i18n(m.label)}, ${i18n(u)}`:i18n(m.label);
  if(m.load&&match.trend==="leave"&&!ruleFeat("matchOutside"))return{pre:"",list:[],off:true};   // нет признака — форма не предлагает
  if(m.load)return{pre:"",list:match.trend==="leave"?[["min",i18n("Мин, %")],["max",i18n("Макс, %")]]:[[match.trend==="down"?"max":"min",i18n("Значение, %")]]};
  return m.ft==="num"?{pre:ul,list:[["=",""]]}:{pre:ul,list:[["min",i18n("от")],["max",i18n("до")]]};
}
// Слова фразы поля «содержит», как в Axxon One: каждое {…}; скобок нет — вся фраза. Скобки разбирает форма: в контракте
// с 0.75.0 {contains} — список слов (запрос владельца 174900Z)
// Текст вне скобок — тоже слово (фраза), а не пропадает молча: «чек {отмена}» — ["чек", "отмена"]; поле потом
// показывает «{чек} {отмена}» (ревью прототипа 146)
function evWords(t){
  const x=typeof t==="string"?t:"";
  return x.split(/\{\s*(.*?)\s*\}/).map(w=>(w??"").trim()).filter(Boolean);
}
// Слова значения {contains} с сервера: список строк; слово пустое или не строка — значение неверное, слов нет
function evList(c){
  const w=Array.isArray(c)&&c.every(x=>typeof x==="string")?c.map(x=>x.trim()):[];
  return w.length&&w.every(Boolean)?w:[];
}
// Список слов — обратно во фразу поля: одно слово без скобок — как есть, иначе каждое в {…}
function evWordsPhrase(c){
  const w=evList(c);
  return w.length===1&&!/[{}]/.test(w[0])?w[0]:w.map(x=>`{${x}}`).join(" ");
}
function evErr(m,match){
  const v=match[m.id];if(!evSet(v))return"";
  if(m.ft==="contains")return evList(v.contains).length?"":i18n("Ввести слово или фразу.");
  const r=evRangeOf(v),lo=m.sch?.minimum,hi=m.sch?.maximum;
  if([r.min,r.max].some(x=>x!=null&&(lo!=null&&x<lo||hi!=null&&x>hi)))
    return lo!=null&&hi!=null?i18n("Введите число от {min} до {max}.").replace("{min}",lo).replace("{max}",hi):lo!=null?i18n("Введите число не меньше {min}.").replace("{min}",lo):i18n("Введите число не больше {max}.").replace("{max}",hi);
  if(r.min!=null&&r.max!=null&&r.min>r.max)return i18n(m.load&&match.trend==="leave"?"Мин больше Макс. Исправьте границы.":"Значение «от» больше значения «до». Исправьте границы.");
  return"";
}
// Ошибка полей события для проверки правила: то же, что видно под полем
function evMatchProblem(k,match){
  for(const m of k.match){
    if(m.ft!=="num"&&m.ft!=="range"&&m.ft!=="contains"||m.off?.(match||{}))continue;
    const e=evErr(m,match||{});if(e)return`«${i18n(k.label)}»: ${e}`;
  }
  return"";
}
function evPhrase(m,v,match){
  const lb=i18n(m.label).toLowerCase(),fill=(t,o)=>Object.entries(o).reduce((s,[k,x])=>s.replace(`{${k}}`,x),i18n(t));
  if(m.ft==="bool")return m.names?.[String(v)]?i18n(m.names[String(v)]):`${lb}: ${i18n(v?"да":"нет")}`;   // в итоге — со строчной
  if(m.ft==="sched")return`${lb} «${schById(v)?.name||i18n("— удалено —")}»`;
  if(m.ft==="text")return`${lb} ${v}`;
  // Значение события (пробный запуск, «Событие … не подходит») — строка текста, а не фраза {contains}
  if(m.ft==="contains")return typeof v==="string"?`${i18n("текст")} «${v}»`:`${lb} «${evWordsPhrase(v?.contains)}»`;
  if(m.ft==="ref")return`${lb} «${evRefName(v)||i18n("— удалено —")}»`;   // удалённый объект — «— удалено —»
  const r=evRangeOf(v),lo=r.min!=null,hi=r.max!=null,leave=r.outside===true;
  // Нагрузка: слово «нагрузка» уже в имени события; границы включены — «≥», «≤», выход за границу — «<», «>»
  if(m.load){
    if(typeof v==="number")return`${v} %`;
    if(lo&&hi)return fill(leave?"вне диапазона от {min} до {max} %":"в диапазоне от {min} до {max} %",r);
    if(lo)return fill(leave?"< {min} %":"≥ {min} %",r);
    if(hi)return fill(leave?"> {max} %":"≤ {max} %",r);
  }
  const u=evUnit(m)?` ${i18n(evUnit(m))}`:"";
  if(typeof v==="number")return`${lb} ${v}${u}`;
  return fill(lo&&hi?"{field} от {min} до {max}":lo?"{field} от {min}":"{field} до {max}",{field:lb,...r})+u;
}
// Поле события, которое не выбор из enum. on(id, граница) — обработчик записи
function evFieldHtml(k,m,match,on,ref){
  const v=match[m.id],lb=i18n(m.label),any=`${lb}: ${i18n(m.ft==="ref"?"любой":"любое")}`;
  if(m.ft==="ref"){
    // Цель — одна камера, поле — архив: только архивы этой камеры; камера не выбрана — все архивы
    const hint=(m.sch["x-ref"].implements||[]).includes("vms.archive/1")&&(k.kinds||[]).includes("camera")?`<div class="sub rl-cond-sub">${i18n("Список показывает только архивы выбранных камер. Если камеры не выбрали, список показывает все архивы.")}</div>`:"";
    return`<div class="rl-f">${evRefSel(m,v,ref,on(m.id),any)}</div>${hint}`;
  }
  if(m.ft==="contains"){
    // Фраза «содержит»: слова в {…} — каждое должно быть в тексте; без скобок — вся фраза. Подсказки — слова источника
    const id=`evdl${++evDlN}`,words=ruleWordOpts(ref).map(x=>x[0]),err=evErr(m,match);
    return`<div class="rl-f rl-fn rl-params"><span class="rl-lb">${escHtml(lb)}</span><input type="text" list="${id}" aria-label="${escHtml(lb)}" placeholder="${escHtml(words.slice(0,2).map(x=>`{${x}}`).join(" "))}" value="${escHtml(v&&typeof v==="object"?evWordsPhrase(v.contains):"")}" ${onEv("change",on(m.id))}><datalist id="${id}">${words.map(x=>`<option value="{${escHtml(x)}}">`).join("")}</datalist>${err?`<div class="sub rl-err" role="alert">${escHtml(err)}</div>`:""}</div><div class="sub rl-cond-sub">${i18n("Правило сработает, если в тексте есть каждое слово в фигурных скобках. Если скобок нет, правило ищет всю фразу. Заглавные и строчные буквы правило не различает.")}</div>`;
  }
  if(m.ft==="bool")return`<div class="rl-f">${selHtml([["",any],["true",evBoolName(m,true)],["false",evBoolName(m,false)]],v==null?"":String(v),on(m.id),m.label)}</div>`;
  if(m.ft==="text"){
    const ex=m.sch.examples||[],id=`evdl${++evDlN}`;
    // Подпись видна всегда (значение не прячет, о каком поле речь), подсказка в поле — первый пример из схемы
    return`<div class="rl-f rl-ft"><span class="rl-lb">${escHtml(lb)}</span><input type="text" ${ex.length?`list="${id}"`:""} ${m.sch.maxLength?`maxlength="${m.sch.maxLength}"`:""} placeholder="${escHtml(ex[0]??"")}" aria-label="${escHtml(lb)}" value="${escHtml(evSet(v)?String(v):"")}" ${onEv("change",on(m.id))}>${ex.length?`<datalist id="${id}">${ex.map(x=>`<option value="${escHtml(x)}">`).join("")}</datalist>`:""}</div>`;
  }
  if(m.ft==="sched"){
    const s=v?schById(v):null,r=curRule();
    return`<div class="rl-f">${evSchedSel(v,on(m.id),m.label,any)}</div>${s?`<button type="button" class="btn s" ${onEv("click",["evSchedView",v])}>${i18n("Посмотреть…")}</button>`:""}${v?`<div class="sub rl-cond-sub">${s?`${escHtml(schText(s))} · ${i18n(schActive(s)?"сейчас действует":"сейчас не действует")}`:i18n("Расписание удалено. Выберите другое расписание.")}</div>`:""}`;
  }
  const bd=evBounds(m,match),r=evRangeOf(v),err=evErr(m,match);
  if(bd.off)return`<div class="sub rl-cond-sub">${escHtml(`«${i18n("Вне диапазона")}»: ${i18n(RULE_OFF)}`)}</div>`;
  // Одно значение без границ: пустое поле — «любой» (проход за человека 2026-12-10: пустой «Пресет» не говорил этого)
  const inp=([b,l])=>`${l?`<span class="rl-lb">${escHtml(l)}</span>`:""}<input type="number" ${b==="="?`placeholder="${escHtml(i18n("любое значение"))}"`:""} step="${m.sch.type==="integer"?1:"any"}" ${m.sch.minimum!=null?`min="${m.sch.minimum}"`:""} ${m.sch.maximum!=null?`max="${m.sch.maximum}"`:""} aria-label="${escHtml([bd.pre,l].filter(Boolean).join(": "))}" value="${evSet(b==="="?v:r[b])&&typeof(b==="="?v:r[b])==="number"?b==="="?v:r[b]:""}" ${onEv("change",on(m.id,b))}>`;
  // Две границы: подсказка говорит, что границы входят в диапазон (сервер сравнивает «больше или равно» и «меньше или равно»)
  const tip=bd.list.length>1?` data-tip="${escHtml(i18n(m.load&&match.trend==="leave"?"Граница входит в диапазон. Правило сработает, когда значение выйдет за границу.":"Границы входят в диапазон."))}"`:"";
  const dir=m.load&&bd.list.length===1?`<span class="rl-lb">${escHtml(i18n(match.trend==="down"?"или ниже":"или выше"))}</span>`:"";
  return`<div class="rl-fn"${tip}>${bd.pre?`<span class="rl-lb">${escHtml(bd.pre)}</span>`:""}${bd.list.map(inp).join("")}${dir}${err?`<div class="sub rl-err" role="alert">${escHtml(err)}</div>`:""}</div>`;
}
// Объекты, из которых выбирает поле-ссылка события (x-ref, механизм sfRefOpts). Цель — одна камера, а ссылка на архивы:
// только архивы этой камеры. Цель — другой объект: он сам из списка уходит (источник репликации — не сама цель)
function evRefOpts(m,ref){
  const one=ref?refNode(ref):null,isArch=(m.sch["x-ref"].implements||[]).includes("vms.archive/1");
  // Камеры цели: одна, набор, папка или сервер — архивы всех выбранных камер (ревью прототипа 146)
  const cams=ref&&ref!=="$src"?refNodes(ref,["camera"]).filter(handCam):[],cam=cams.length>0;
  const all=sfRefOpts(m.sch,null,one&&!handCam(one)?one:null);
  if(!isArch)return all;
  // Хранилища лежат не в дереве устройств (walkAll), а в таблице arch: sfRefOpts их не видит
  arch.filter(a=>archRowOk(a)&&a!==one&&!all.some(x=>x[0]===a.id)).forEach(a=>all.push([a.id,locName(a)]));
  if(!cam)return all;
  const mine=new Set(cams.flatMap(c=>camArchs(c).map(x=>x.arch)));
  return all.filter(([id])=>mine.has(id));
}
// Имя объекта по ссылке поля события (архив — в таблице arch, остальное — в дереве); нет объекта — пусто
function evRefName(v){const n=archById(v)||find(v)?.n;return n?locName(n):""}
// Выбор объекта в поле события: первым «любой»; значение вне списка — объект другой камеры (с именем) или удалённый («— удалено —»)
function evRefSel(m,v,ref,on,any){
  const list=evRefOpts(m,ref),cur=evSet(v)?String(v):"";
  const out=cur&&!list.some(x=>x[0]===cur)?[evRefName(cur)?[cur,evRefName(cur)]:[cur,"— удалено —",true]]:[];
  return selHtml([["",any],...list,...out],cur,on,m.label);
}
// «Текст содержит» есть, когда система объявила matchText и событие text описывает строку line
function ruleLineOn(){return ruleFeat("matchText")&&!!TRIGGER_KINDS.find(x=>x.kind==="text")?.match.find(x=>x.id==="line")?.sch}
// Выбор расписания поля события — как schPickHtml (js/schedules-modes.js): «местные» расписания — только этого правила,
// группы «Только здесь», «Общие», «Встроенные»; первым — «любое»
function evSchedSel(v,on,label,any){
  const r=curRule(),mine=s=>r&&s.own&&s.own.k==="rule"&&s.own.id===r.id;
  const ok=SCHEDS.filter(s=>!s._gone&&(!s._pend||s.id===v));
  const o=s=>`<option value="${escHtml(s.id)}" ${s.id===v?"selected":""}>${escHtml(s.name)}${s._pend?` (${i18n("удаляется")})`:""}</option>`;
  const here=ok.filter(s=>mine(s)||(s.own&&s.id===v)),pub=ok.filter(s=>!s.own&&!s.builtin),bi=ok.filter(s=>s.builtin);
  const g=(l,a)=>a.length?`<optgroup label="${escHtml(i18n(l))}">${a.map(o).join("")}</optgroup>`:"";
  return`<select aria-label="${escHtml(i18n(label))}" ${onEv("change",on)}><option value="" ${v?"":"selected"}>${escHtml(any)}</option>${v&&!schById(v)?`<option value="${escHtml(v)}" selected disabled>${i18n("— удалено —")}</option>`:""}${g("Только здесь",here)}${g("Общие",pub)}${g("Встроенные",bi)}</select>`;
}
function evSchedView(id){const r=curRule();if(schById(id))schDlgOpen(id,{from:r?{k:"rule",id:r.id}:null})}

// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({addCond,addItemKind,addTriggerKind,condKindSet,condSched,condSchedEdit,condSet,delAction,delCond,delTrigger,
  escAdd,escDel,escSet,evSchedView,hcAddSource,hcCam,hcCamBulk,hcCamMode,hcCamOnly,hcCamType,hcDepth,hcFailRule,
  hcHeld,hcPeriod,hcSource,hcTarget,hcWin,heldCopyNew,moveStep,raApply,raCancel,raNew,raOpen,raQ,raSet,rpApplyGate,
  ruleApply,ruleAuditOpen,ruleCheckBr,ruleCheckEdit,ruleCheckEv,ruleCheckLog,ruleCheckOpen,ruleCheckRow,ruleCheckRun,
  ruleCheckSet,ruleCheckTime,ruleCompOpen,ruleEndAdd,ruleEndDel,ruleEndSet,ruleEveryOn,ruleEveryRnd,ruleEverySet,
  ruleFiltPick,ruleGoArchive,ruleGoDevice,ruleGoRule,ruleLabelToggle,ruleMuteApply,ruleMuteKey,ruleMuteOpen,
  ruleMuteOpt,ruleMuteSetTo,ruleMuteUntil,ruleMuteWhy,ruleNewCreate,ruleNewGo,ruleNewOpen,ruleNewSet,ruleOpen,
  ruleOrderMove,rulePickDone,rulePickRef,rulePickType,rulePkAll,rulePkClear,rulePkClick,rulePkDrop,rulePkEx,
  rulePkFold,rulePkFoldersToggle,rulePkKey,rulePkSrc,rulePkTok,rulePkWinKey,rulePlan,ruleReset,ruleSegFocus,
  ruleSegKey,ruleSetManual,ruleTplIns,ruleTplType,ruleTraceFiltPick,ruleTraceRetry,ruleTraceToggle,ruleVarMenu,
  ruleWhoFind,ruleWhoGroup,ruleWhoToggle,scenCamFind,scenCamSet,scenCancel,scenDelAsk,scenEdit,scenNew,scenPick,
  scenSave,scenSet,setActionField,setCondLogic,setCtlField,setCtlParam,setRuleField,setRuleState,setStepKind,
  setTriggerExtra,setTriggerField,setTriggerKind,setWevExtra,setWevField,setWevKind,setWhenLogic});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {afterPress,app,CHEV_BTN,dirty,domainFilter,group,i18n,IC,ic,LB,locName,lu,onEv,onListen,onReg,onStart,open,
  rule,ruleSet,ruleTab,ruleTabSet,searchMatchCache,sel,tab,tabSet,treeMatchCache,TW_OPEN,TW_SHUT,TYPE_PAUSE_MS,
  typeFocused,typeLater} from "./boot.js";
import {API,can,DET_KIND_CODE,DET_KIND_RU,domains,EMAIL_MODE_CODE,handCam,handOf,KINDS,kindsOfScreen,kindText,
  nodeKind,propLabel,REF_LAST,refScenKinds,refScenKindsSet,screenType,servers,sfDefaults,sfEntries,sfFieldHtml,
  sfReadOnly,sfRefName,sfRefOpts,textOf,typeIn,unitRec} from "./data-kinds.js";
import {hwAddRow,hwEnsure,hwFull,problemText} from "./schema-forms.js";
import {accDenied,accDown,arch,archById,archCameras,archCamIds,archCamsLoad,archOwner,archRowOk,archSpec,archVols,
  camArchs,DEVICE_DOMAIN,deviceDomain,domainFolders,folderById,folderDomain,folderPath,folderPathName,kindOf,
  nodeDomainId,ruleActs,ruleChecksAbove,ruleDevDown,ruleEventDevices,ruleFires,ruleItems,ruleListAt,ruleParsePath,
  ruleRealFires,ruleRefCovers,ruleRefItems,rules,ruleStepDevices,ruleThenAt,ruleThenList,ruleTplCheckVars,ruleTplFill,
  ruleTplUnknown,ruleVarsOf,SERVER_DOMAIN,TPL_VARS,walkFolders} from "./system-model.js";
import {ACT_OUT,autoVer,cam,condBody,CTL_OUT,DET_TRIG_OWN,domainOf,find,fireAdd,fireNode,kids,path,refDetKinds,
  refEventsSet,refFieldOpts,refRuleCross,ruleBody,ruleDrop,ruleHistLoad,ruleSave,rulesUpdate,walk,
  walkAll} from "./automation-server.js";
import {asideAdd,askConfirm,closeTreeCtx,escHtml,hlText,mainHd,matchesText,normText,qval,renderRail,setApp,
  toast} from "./nav-toasts.js";
import {hwJumpFlashSet,paintMain,pick,renderTree,sl,treeTail} from "./tree.js";
import {treeCntHtml} from "./tree-rows.js";
import {card} from "./export-template.js";
import {folderDeviceIds} from "./tree-slices.js";
import {gear,tabGo,tabsFor} from "./card-tabs.js";
import {plural,resetPage} from "./pager.js";
import {listBodyHtml,listQ} from "./tables.js";
import {LST_KINDS,lstEntPath,lstEntryOpts,lstOf,nn} from "./detectors.js";
import {dcCustom,dcMin,renderDetCreate,wzBarHtml,wzClose,wzDrop,wzFootHtml,wzPaintBm,
  wzStart} from "./detector-wizard.js";
import {holdLocal} from "./video.js";
import {rulePresetOpts} from "./camera-frame.js";
import {EVENT_RU,lagText,lanTabOpen,listToggled,unitOpLabel,unitOption} from "./server-props.js";
import {rsBarHtml,rsCardHtml,rsFireHtml,rsOn,rsTplHtml,rsTraceOn,rsTraceSegHtml} from "./rule-scheme.js";
import {drlCardHtml,ruleDetTagHtml,ruleDetUsers,ruleIsDetRule} from "./det-rule.js";
import {evpBtnHtml} from "./rule-ev-pick.js";
import {ruleChainHtml,ruleFromDevice,ruleGoApp,ruleHist,ruleHistCard,ruleIdleNote,ruleLiveMsgSet,ruleLiveTake,
  ruleMenuHtml,ruleModesHtml,ruleModesUI,ruleOverviewUI,rulePassportBody,rulePendingIds,rulePl,rulePresetFor,
  ruleRtVars,ruleRunAsName,ruleSchedBody,ruleSel,ruleServerName,ruleSrvOpen,ruleSrvStatusHtml,ruleSrvToggle,
  ruleStatusBand,ruleSumHtml,ruleTabsHtml,ruleUndoSeq,ruleUndoSeqSet,schActive,schBlank,schById,schDlgOpen,SCHEDS,
  schEmpty,schGuard,schName,schOwnerBind,schPageUI,schPickHtml,schText,schTreeHtml,
  umList} from "./schedules-modes.js";
import {ACC_ME,accCursor,accEff,accFlash,accFullOk,accLoad,accRoleCam,accRoles,accShown,accUserActive,accUserRoles,
  accUsers,accVisible,localStamp,stampIso} from "./access-roles.js";
import {LOG_ROWS} from "./journal.js";
import {detKindRu,edgeLoad,edgeLoadAll,edgeLoadSet,edgeRepActs,recEdge,rw} from "./storage.js";
import {comboHtml} from "./combo.js";
import {paint} from "./paint.js";
import {closeBulkModal,openBulkModal,serverNameOf} from "./bulk-ops.js";
import {promptNow} from "./assistant.js";
import {opKey,pendingDel,pendingLabel,pendingLeft,removeToastAction,toastAction} from "./queue.js";
import {CBX_MIN,cbxRefollow} from "./long-list.js";
export {ACT_ADD,ACT_DEFAULT,ACT_FIND_WORDS,actAlarmCamNote,actAlarmSrvNote,actAlarmWhoNote,actDeclared,actFieldsHtml,
  actFindAlias,ACTION_KINDS,actionHead,actionKind,actionLabel,actionLabelBare,actionRest,addBarHtml,addCond,
  addItemKind,addTrigger,addTriggerKind,CHECK_WHAT,ckArchOpts,ckCat,ckDepth,ckDesc,ckEmpty,ckExtraHtml,ckFieldLabel,
  ckFields,ckIsArch,ckParamHtml,ckParamText,COND_KINDS,condDeclared,condDevText,condKind,condKindSet,condLabel,
  condNew,condRowHtml,condSched,condSchedEdit,condSet,CTL_KINDS,ctlBranches,ctlDeclared,ctlKind,ctlOuts,ctlSecHtml,
  curRule,delAction,delCond,delTrigger,detTrig,domainLost,edgeRuleArchOpts,escAdd,escDel,escSet,EV_LOAD,evBoolName,
  evBounds,evCoerce,evDlN,evEntry,evErr,evFieldHtml,evFt,evIfHolds,evList,evMatchProblem,evOptName,evPhrase,evProps,
  evPut,evRangeOf,evRefName,evRefOpts,evRefSel,evSample,evSampleMatch,evSchedSel,evSchedView,evSet,evThen,evTrendFix,
  evUnit,evWords,evWordsPhrase,HC_CAM_PAGES,hcAddSource,hcArgs,hcCam,hcCamBulk,hcCamFilter,hcCamMode,hcCamOnly,
  hcCamPages,hcCamQ,hcCamsAll,hcCamsFind,hcCamShown,hcCamsHtml,hcCamsRead,hcCamType,hcDepth,hcFailHtml,hcFailRule,
  hcFailRuleNew,hcHeld,hcPeriod,hcQ,hcSource,hcSourceOk,hcStepHtml,hcStepProblem,hcStepRest,hcTarget,hcTargetOk,hcWin,
  heldCopyHtml,heldCopyNew,heldCopyOk,heldCopyRowHtml,heldCopyRules,heldCopySteps,itemText,kindOpts,matchExtra,
  matchExtraHtml,matchExtraParse,matchKey,matchOptLabel,matchPhrase,matchSelsHtml,moveStep,ra,raApply,raCam,raCancel,
  raCands,raNew,raOpen,raQ,raQPaint,raRender,raSet,raTrig,rck,REF_LAYOUT,REF_MONITOR,refBroken,refBrokenToks,
  refFieldHtml,refFits,refGone,refGoneName,refIsArea,refIsGroup,refLabel,refMake,refName,refNode,refNodes,refParts,
  refTokBroken,refToks,rmu,rnw,rnwSet,rpApplyGate,RULE_ACT_SHORT,RULE_AUDIT_GROUPS,RULE_BY_NAME,RULE_CHAIN_MAX,
  RULE_DAYS,RULE_DEPTH,RULE_DEV_ANY,RULE_DEVTYPES,RULE_ESC_MAX,RULE_ESC_VIA,RULE_FIELD_HINT,RULE_FILTS,RULE_GROUPS,
  RULE_IC,RULE_KIND_SHORT,RULE_LAYOUTS,RULE_LOGKIND,RULE_MONS,RULE_NEW_STEPS,RULE_NOUNS,RULE_NUM_RANGE,RULE_OFF,
  RULE_REF,RULE_REPEAT,RULE_REPEAT_NAME,RULE_START_NAME,RULE_STARTS,RULE_STATES,RULE_STEP_SYM,RULE_TPL,
  RULE_TRACE_FILTS,RULE_WATCH_TIP,RULE_WIDE,ruleAccNeed,ruleActAdd,ruleActSteps,ruleAncestors,ruleAnyOne,ruleApply,
  ruleApplyNext,ruleArchOf,ruleArchOpts,ruleAreaMemo,ruleAreaName,ruleAreaNote,ruleAreaNotes,ruleAreaOf,ruleAreaOff,
  ruleAsideSync,ruleAudit,ruleAuditBuild,ruleAuditOpen,ruleAutoName,ruleBrLetter,ruleBroken,ruleByText,
  ruleCatFromKinds,ruleCheckBr,ruleCheckCands,ruleCheckDevs,ruleCheckDevSel,ruleCheckEdit,ruleCheckEv,ruleCheckEvHtml,
  ruleCheckLog,ruleCheckOpen,ruleCheckRender,ruleCheckRow,ruleCheckRun,ruleCheckSet,ruleCheckTime,ruleChipsHtml,
  ruleClockNow,ruleClone,ruleCnt,ruleCntOf,ruleCompOpen,ruleCondProblem,ruleCountItems,ruleCountsText,ruleDaysText,
  ruleDetKindOpts,ruleDetOf,ruleDetOthers,ruleDetPrune,ruleDetServerKinds,ruleDevDom,ruleDeviceIds,ruleDevLink,
  ruleDevSrv,ruleDiff,ruleDiffLive,ruleDiffOf,ruleDisNote,ruleDomains,ruleDotHtml,ruleDownSplit,ruleDraft,
  ruleDraftBegin,ruleDraftSet,ruleDtHit,ruleDtMarks,ruleDtReal,ruleEdgeOnly,ruleEdit,ruleEndAdd,ruleEndDel,
  ruleEndEvText,ruleEndFieldHtml,ruleEndMax,ruleEndName,ruleEndNoObj,ruleEndSet,ruleEndsWord,ruleEntComboHtml,
  ruleEveryOn,ruleEveryRnd,ruleEverySet,ruleEvText,ruleFeat,ruleFieldShown,ruleFilt,ruleFiltOk,ruleFiltPick,
  ruleFiltSet,ruleFireIn,ruleFireRow,ruleFiresCard,ruleFLabel,ruleFlashLanding,ruleFlashNew,ruleFolderDevs,
  ruleFootHtml,ruleGoArchive,ruleGoDevice,ruleGoRule,ruleGroupText,ruleGuard,ruleHasEnds,ruleHostId,ruleIcon,ruleIdx,
  ruleIdxDrop,ruleIdxGet,ruleIsDetRef,ruleIssues,ruleItemHint,ruleLabelToggle,ruleLastIdx,ruleLeaveAsk,ruleLineOn,
  ruleListNames,ruleListOps,ruleLogDevice,ruleLogicChips,ruleLogKind,ruleLstField,ruleLstKind,ruleLstPrune,ruleMemo,
  ruleMuteApply,ruleMuteAt,ruleMuteIc,ruleMuteKey,ruleMuteNow,ruleMuteOk,ruleMuteOpen,ruleMuteOpt,ruleMuteRender,
  ruleMuteSetTo,ruleMuteSync,ruleMuteTill,ruleMuteUntil,ruleMuteUntilStamp,ruleMuteWhy,ruleNestCount,ruleNewAct,
  ruleNewCreate,ruleNewGo,ruleNewId,ruleNewMerge,ruleNewOpen,ruleNewRender,ruleNewReturn,ruleNewSet,ruleNewStartDef,
  ruleNodeById,ruleNounOf,ruleNow,ruleNumPath,ruleOpen,ruleOrd,ruleOrderHtml,ruleOrderMove,ruleOrdList,ruleOutOfCat,
  rulePaintKeep,rulePaintWait,ruleParamSet,ruleParamsHtml,rulePickDone,rulePickList,rulePickRef,rulePickSet,
  rulePickTitle,rulePickType,rulePk,rulePkAll,rulePkArchInc,rulePkArchRows,rulePkAreaCover,rulePkAreaInc,
  rulePkAreaNames,rulePkChips,rulePkClear,rulePkClick,rulePkComposition,rulePkDevices,rulePkDevShown,rulePkDevTree,
  rulePkDomains,rulePkDomLabel,rulePkDrop,rulePkEdgeNote,rulePkEx,rulePkFold,rulePkFoldBtn,rulePkFolders,
  rulePkFoldersToggle,rulePkKey,rulePkOpenOf,rulePkPartial,rulePkPath,rulePkPrune,rulePkRow,rulePkSearch,rulePkShown,
  rulePkSrc,rulePkSrvDt,rulePkSrvRow,rulePkSummary,rulePkTail,rulePkTok,rulePkTree,rulePkWinKey,rulePlan,ruleProblem,
  ruleRecipAsked,ruleRecipHtml,ruleRecipName,ruleRefField,ruleRefNoun,ruleRefsMeet,ruleRefTitle,ruleReset,ruleResInfo,
  ruleRestore,ruleRetryable,ruleRetryWhy,ruleRoleDef,ruleRoleName,ruleRowHtml,ruleSameEvent,rulesApplied,ruleSaving,
  ruleScanArchOpts,ruleSchedText,ruleSearchFields,ruleSegFocus,ruleSegKey,ruleSeq,ruleSetManual,ruleSiblings,
  ruleSlotItem,ruleSlotItemOf,ruleSlotKind,ruleSpecial,ruleSrcOk,ruleSrcReplicates,ruleSrvName,ruleSrvShort,ruleStamp,
  ruleState,ruleStateName,ruleStateSegHtml,ruleStepGood,ruleStepPathText,ruleStepProblem,rulesUI,ruleSummary,
  ruleTokNodes,ruleTplDeclared,ruleTplFilter,ruleTplIns,ruleTplType,ruleTraceFilt,ruleTraceFiltPick,ruleTraceFiltSet,
  ruleTraceHtml,ruleTraceKeep,ruleTraceKeepSet,ruleTraceKey,ruleTraceOpen,ruleTraceRetry,ruleTraceToggle,ruleTrigAdd,
  ruleTrigProblem,ruleTypesHooks,ruleTypesNeed,ruleTypesOnLoad,ruleTypesRead,ruleUnitOps,ruleUnitWords,ruleUniverse,
  ruleUnqueue,ruleUsersOf,ruleUsersOfId,ruleUsesActsHtml,ruleUsesCardHtml,ruleUsesFor,ruleUsesListHtml,ruleUsesScan,
  ruleVarMenu,ruleViaAsked,ruleViaFailed,ruleViaHtml,ruleWhoApply,ruleWhoCount,ruleWhoFind,ruleWhoGroup,ruleWhoHtml,
  ruleWhoOpen,ruleWhoQ,ruleWhoRowText,ruleWhoToggle,ruleWhoTotal,ruleWhoWords,ruleWordOpts,SCEN,scenAct,scenCam,
  scenCamFind,scenCamFld,scenCamSet,scenCancel,scenDelAsk,scenDelRun,scenDid,scenEdit,scenFindT,scenFormHtml,scenLoad,
  scenNew,scenPick,scenSave,scenSet,scenStateHtml,scenUI,scenWrite,selHtml,setActionField,setCondLogic,setCtlField,
  setCtlParam,setRuleField,setRuleState,setStepKind,setTriggerExtra,setTriggerField,setTriggerKind,setWevExtra,
  setWevField,setWevKind,setWhenLogic,srcDeclared,startDeclared,STEP_GROUPS,stepKindSel,stepRowHtml,thenListHtml,
  tplAttach,tplFieldHtml,tplNightCond,treeRules,TRIG_FIND_WORDS,TRIG_GROUPS,TRIG_HEALTH,TRIG_HEALTH_SUBS,TRIG_SYS,
  TRIG_SYS_PREFIX,trigDeclared,trigDomRef,trigFind,trigFindAlias,TRIGGER_KINDS,triggerBare,triggerKind,triggerLabel,
  triggerRowHtml,trigGroup,trigGroupList,trigKindNames,trigSelHtml};
