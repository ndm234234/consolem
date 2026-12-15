import "./learn-guard.js";   // первым: отказ учебного показа останавливает js/boot.js, а с ним каждый файл, который от него зависит
// Тема (kit-theme) ставится в js/learn-guard.js: он выполняется первым, до всех файлов набора
let uiLang="ru";
function uiLangSet(v){return uiLang=v}
function i18n(s){if(uiLang==="ru"||s==null||s==="")return s;return (window.I18N_EN&&window.I18N_EN[s])||s;}
// Перевод — явно в window: его берёт подпись видео-заглушки api/whep-stub.js (window.i18n), а в ES-модуле функция в window
// сама не попадёт (docs/esm-plan.md, помехи 8 и 9). Других имён набора в window не кладём: код вне набора берёт их через мост
window.i18n=i18n;
function locName(n){
  if(!n)return"";
  if(typeof n==="string")return i18n(n);
  if(n.type==="unalloc")return i18n("Нераспределённые серверы");
  return i18n(n.name||"");
}
function applyStaticUi(){
  document.querySelectorAll("[data-i18n]").forEach(el=>{el.textContent=i18n(el.getAttribute("data-i18n"));});
  document.querySelectorAll("[data-i18n-placeholder]").forEach(el=>{el.placeholder=i18n(el.getAttribute("data-i18n-placeholder"));});
  document.querySelectorAll("[data-i18n-title]").forEach(el=>{el.dataset.tip=i18n(el.getAttribute("data-i18n-title"));});
  const wn=document.getElementById("wn");if(wn)wn.textContent=i18n("Далее");
  const wb=document.getElementById("wb");if(wb)wb.textContent=i18n("Назад");
  if(window.appReadyDone)promptsMount();
}
// ── «Занято» — не disabled (кит §2.19, D-058) ──────────────────────────────
// Контрол, который ждёт сервер или операцию, получает data-loading, aria-busy и aria-disabled, но не disabled:
// заливка и фокус остаются, а повторное нажатие глотает этот слушатель. Он встаёт на документ раньше слушателя
// «Обработчики событий в разметке» (оба — в фазе перехвата), поэтому обработчик страницы второго нажатия не видит.
// aria-disabled без data-loading глотается только у кнопок и ссылок: у строк списков и пунктов выбора свой разбор.
(()=>{
  const sel='[data-loading],:is(button,[role=button],a)[aria-disabled="true"]';
  const stop=e=>{e.preventDefault();e.stopImmediatePropagation()};
  document.addEventListener("click",e=>{if(e.target.closest?.(sel))stop(e)},true);
  document.addEventListener("keydown",e=>{if((e.key==="Enter"||e.key===" ")&&e.target.closest?.(sel))stop(e)},true);
})();
// ── Обработчики событий в разметке — без кода в атрибутах ──────────────────
// Консоль VMS отдаёт страницу под CSP «script-src 'self'»: обработчики в атрибутах разметки (onclick и подобные) там не выполняются.
// Поэтому в разметке — только данные: ${onEv("click",["ruleOpen",r.id,true])} даёт атрибут
// data-on-click со списком вызовов глобальных функций в JSON. Один слушатель на документ вызывает их
// по пути события так, как вызвал бы браузер: от цели вверх, пока шаг не остановит всплытие.
// Аргументы — значения на момент отрисовки; на момент события — onEv.value, .checked, .files, .el,
// .event, .data(ключ). Служебные шаги: onEv.stop (stopPropagation), onEv.prevent (preventDefault),
// onEv.self (дальше — только если событие на самом элементе), onEv.key(…клавиши), onEv.ifValue (дальше —
// только если у поля есть значение). Вызов, который передают в разметку другие функции (пункт меню,
// кнопка панели), — массив ["имя",…аргументы], список таких или строка вида «closeTreeCtx();pick('id')»:
// её разбирает onEvParse — без eval, только вызовы с литералами; иное — ошибка при отрисовке. Пустое
// пропускается.
function onEv(type,...items){
  const calls=[];
  items.forEach(x=>{
    if(!x||!x.length)return;
    if(typeof x==="string")calls.push(...onEvParse(x));
    else if(Array.isArray(x[0]))calls.push(...x.filter(c=>c&&c.length));
    else calls.push(x);
  });
  return `data-on-${type}="${escHtml(JSON.stringify(calls))}"`;
}
// «f('a',1);g([true,null],{k:'x'});event.stopPropagation()» → [["f","a",1],["g",[true,null],{k:"x"}],[".stop"]].
// Аргументы — строки, числа, true/false/null, массивы и объекты из них; this.value, this.checked, this,
// event — значения на момент события
function onEvParse(src){
  let i=0;
  const fail=m=>{throw new Error(`onEv: ${m} в «${src}» (позиция ${i})`)};
  const ws=()=>{while(/\s/.test(src[i]||""))i++};
  const eat=c=>{ws();if(src[i]!==c)fail(`ждали «${c}»`);i++};
  const word=()=>{ws();const m=/^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*/.exec(src.slice(i));if(!m)fail("ждали имя");i+=m[0].length;return m[0]};
  function val(){
    ws();const c=src[i];
    if(c==="'"||c==='"'){
      let out="";i++;
      while(src[i]!==c){if(i>=src.length)fail("строка не закрыта");if(src[i]==="\\"){i++;out+=src[i++]}else out+=src[i++]}
      i++;return out;
    }
    if(c==="["){i++;const a=[];ws();if(src[i]==="]"){i++;return a}for(;;){a.push(val());ws();if(src[i]===","){i++;continue}eat("]");return a}}
    if(c==="{"){i++;const o={};ws();if(src[i]==="}"){i++;return o}for(;;){const k=word();eat(":");o[k]=val();ws();if(src[i]===","){i++;continue}eat("}");return o}}
    const n=/^-?\d+(\.\d+)?/.exec(src.slice(i));if(n){i+=n[0].length;return +n[0]}
    const w=word();
    const lit={true:true,false:false,null:null,this:onEv.el,event:onEv.event,"this.value":onEv.value,"this.checked":onEv.checked};
    if(w in lit)return lit[w];
    fail(`не литерал: ${w}`);
  }
  const calls=[];
  for(;;){
    ws();if(i>=src.length)return calls;
    const name=word();eat("(");
    const args=[];ws();
    if(src[i]===")")i++;
    else for(;;){args.push(val());ws();if(src[i]===","){i++;continue}eat(")");break}
    if(name==="event.stopPropagation"&&!args.length)calls.push(onEv.stop);
    else if(name==="event.preventDefault"&&!args.length)calls.push(onEv.prevent);
    else if(name.includes("."))fail(`не глобальная функция: ${name}`);
    else calls.push([name,...args]);
    ws();if(src[i]===";")i++;
  }
}
onEv.value={$on:"value"};onEv.checked={$on:"checked"};onEv.files={$on:"files"};onEv.el={$on:"el"};onEv.event={$on:"event"};
onEv.data=k=>({$on:"data",k});
onEv.stop=[".stop"];onEv.prevent=[".prevent"];onEv.self=[".self"];onEv.ifValue=[".ifValue"];
onEv.key=(...keys)=>[".key",...keys];
// Реестр обработчиков по имени (docs/esm-plan.md, Э1): функцию, которую зовут строкой (onEv, data-on-*, rcRun,
// spec.onChoose), файл регистрирует сам строкой onReg({…}) в конце файла — её пишет python3 tools/onreg.py --write.
// У ES-модуля функции в window не попадают, поэтому диспетчер берёт их только отсюда: имя без регистрации — undefined.
// ON_FN — var без значения, реестр создаёт первый onReg: у ES-модулей другой файл может выполниться раньше js/boot.js,
// а var, в отличие от const, есть и до своей строки (docs/esm-plan.md, шаг 3)
var ON_FN;
function onReg(fns){ON_FN??=new Map();for(const k of Object.keys(fns))ON_FN.set(k,fns[k])}
function onFn(name){return ON_FN?.get(name)}
// Старт (docs/esm-plan.md, шаг 3). При загрузке файл не читает значения другого файла (const, let, var, class) и не
// пополняет его таблицу: у ES-модулей файлы выполняются не в порядке тегов. Такой код файл отдаёт в onStart(()=>…):
// пуск (js/start.js) зовёт эти функции первым делом, когда все файлы уже выполнены. Порядок функций между собой
// не задан, поэтому каждая не зависит от других; где порядок важен — явный приоритет (escLayerAdd).
// START_FNS и startDone — var, как ON_FN выше: onStart зовут и до выполнения js/boot.js
var START_FNS,startDone;
function onStart(fn){if(startDone)fn();else(START_FNS??=[]).push(fn)}
function startRun(){startDone=true;listenRun();const q=START_FNS||[];START_FNS=null;q.forEach(f=>f())}
// Слушатели на window и document, которые файл вешает при загрузке, — через onListen(import.meta.url, цель, тип, fn, opt).
// Порядок слушателей одного события на одной цели — порядок их вызова: от него зависят stopImmediatePropagation
// (недоступная кнопка гасит щелчок раньше всех), defaultPrevented (меню правой кнопки — после onEv) и «раньше
// обработчиков страницы». У ES-модулей файлы выполняются не в порядке тегов (js/boot.js — последним из ядра),
// поэтому пуск вешает отложенные слушатели в порядке тегов, раньше функций onStart. js/boot.js — первый тег ядра (перед ним js/learn-guard.js, без слушателей):
// свои слушатели он вешает сам, при загрузке. Слушатель при загрузке без onListen — отказ tools/check_set.py.
// LISTEN_Q — var, как START_FNS: onListen зовут и до выполнения js/boot.js
var LISTEN_Q;
function onListen(url,target,type,fn,opt){if(startDone)target.addEventListener(type,fn,opt);else(LISTEN_Q??=[]).push({url,target,type,fn,opt})}
function listenRun(){
  const q=LISTEN_Q||[];LISTEN_Q=null;
  const path=u=>String(u).split(/[?#]/)[0];
  const tags=[...document.querySelectorAll("script[type=module][src]")].map(s=>path(s.src));
  const at=x=>{const i=tags.indexOf(path(x.url));return i<0?tags.length:i};
  q.map((x,i)=>({x,i,k:at(x)})).sort((a,b)=>a.k-b.k||a.i-b.i).forEach(({x})=>x.target.addEventListener(x.type,x.fn,x.opt));
}
(()=>{
  const live=(el,ev,a)=>{
    if(!a||typeof a!=="object"||Array.isArray(a)||!("$on" in a))return a;
    return {value:el.value,checked:el.checked,files:el.files,el,event:ev,data:a.k&&el.dataset[a.k]}[a.$on];
  };
  // false — остановиться: служебный шаг не пропустил событие
  function run(el,ev,type){
    const calls=JSON.parse(el.getAttribute("data-on-"+type));
    // Слушатель один, на документе, а обработчики читают e.currentTarget, как при onclick:
    // на время их вызова это элемент с data-on-…, потом снова как у браузера
    Object.defineProperty(ev,"currentTarget",{value:el,configurable:true});
    try{runCalls(el,ev,type,calls)}finally{delete ev.currentTarget}
  }
  function runCalls(el,ev,type,calls){
    for(const [name,...args] of calls){
      if(name===".stop"){ev.stopPropagation();continue}
      if(name===".prevent"){ev.preventDefault();continue}
      if(name===".self"){if(ev.target!==el)return;continue}
      if(name===".key"){if(!args.includes(ev.key))return;continue}
      if(name===".ifValue"){if(!el.value)return;continue}
      const fn=onFn(name);
      if(typeof fn!=="function")throw new Error(`data-on-${type}: нет функции ${name}`);
      // onEv.now — событие, которое сейчас обрабатывается: по нему typeLater отличает настоящий ввод от вызова из кода
      const was=onEv.now;onEv.now=ev;
      try{fn.apply(el,args.map(a=>live(el,ev,a)))}finally{onEv.now=was}
    }
  }
  // Перехват на документе: шаги идут раньше слушателей ниже по дереву и раньше «клика снаружи» на
  // документе — как шли атрибуты onclick; stopPropagation останавливает и тех, и других
  ["click","dblclick","change","input","keydown","mousedown","pointerdown","contextmenu","dragover","dragleave","drop","focus","blur","mouseenter","mouseleave","paste"].forEach(type=>
    document.addEventListener(type,ev=>{
      const attr="data-on-"+type;
      // Невсплывающее (focus, mouseenter, input из dispatchEvent без bubbles) — только у самого элемента
      for(const el of ev.bubbles?ev.composedPath():[ev.target]){
        if(!el||el===document||el===window)break;
        if(el.nodeType!==1||!el.hasAttribute(attr))continue;
        try{run(el,ev,type)}catch(e){setTimeout(()=>{throw e})}
        if(ev.cancelBubble)break;
      }
    },true));
})();
// ── Поиск и фильтры — после паузы в наборе ───────────────────────────────
// Буква в поле видна сразу, а поиск и перестройка длинного списка идут через TYPE_PAUSE_MS после последней клавиши:
// на большом наборе поиск занимает секунды, и ввод стоял на каждой букве («чтобы был таймер, тогда будет полное
// ощущение лёгкости при вводе» — слово владельца). 200 мс — из задачи ускорения 3а (perf-3a-brief.md): дольше паузы
// между буквами при обычном наборе (80–120 мс), так что посреди слова поиск не запускается, и ещё не ощущается
// ожиданием после последней буквы. Ею же ждут поиск камер экспорта и сценария (expPickQ, scenCamFind).
// Задержка действует только на настоящий ввод: событие input от браузера (isTrusted). Вызов из кода, клик по крестику
// и сценарии tests/ui-*.js (value и dispatchEvent(new Event("input")) — isTrusted=false) применяют запрос сразу, как
// раньше: сценарии проверяют результат сразу после ввода. Пустое поле применяется сразу. Enter — сразу (typeFlushAll,
// у поиска в шапке — goKey).
// Пока поиск ждёт паузы, на экране прежний результат: состояние фильтра пишется сразу, перерисовка — по таймеру
const TYPE_PAUSE_MS=200;
const typeWait=new Map();   // ключ поля → {t, fn}
// fn(late): late — вызов по таймеру или по Enter, а не из самого события: курсор в поле возвращают, только если человек
// из него не ушёл (typeFocused). Отложенный вызов идёт, только пока место набора живо (typeLive).
// evt — событие для слушателя, заведённого addEventListener, а не onEv (поиск в длинном списке cbx): onEv.now там пуст.
// typeAtPause — на время вызова fn по таймеру паузы (а не по Enter, стрелке, Esc): поиск в шапке рисует дерево в кадр (goTypeSoon)
let typeAtPause=false;
function typeLater(key,fn,now,evt){
  typeDrop(key);
  const ev=evt||onEv.now;
  if(now||!ev||ev.type!=="input"||!ev.isTrusted){fn(false);return}
  const at={el:ev.target,sel,app},run=()=>{if(typeLive(key,at))fn(true)};
  typeWait.set(key,{fn:run,t:setTimeout(()=>{typeWait.delete(key);typeAtPause=true;try{run()}finally{typeAtPause=false}},TYPE_PAUSE_MS)});
}
// За паузу человек мог закрыть окно (Esc, подложка), уйти на другой объект или в другой раздел. Тогда перерисовка
// по набранному уже не к месту: она открыла бы закрытое окно снова (renderCopyDialog, raRender зовут openBulkModal)
// или перерисовала бы чужую карточку. Не к месту, если поля уже нет в DOM (окно или карточку перерисовали — новое
// поле нарисовано по уже записанному запросу), его окно закрыто или сменились объект и раздел. Поиск в шапке
// (#gq) один на все разделы: для него — только поле
const TYPE_WINDOWS="#bmodal,#jump,.mask";
function typeLive(key,at){
  const el=at.el;
  if(!el||!el.isConnected)return false;
  const win=el.closest?.(TYPE_WINDOWS);
  if(win&&!win.classList.contains("open"))return false;
  return key==="gq"||(sel===at.sel&&app===at.app);
}
function typeDrop(key){const w=typeWait.get(key);if(!w)return false;clearTimeout(w.t);typeWait.delete(key);return true}
function typeFlush(key){const w=typeWait.get(key);if(!w)return false;typeDrop(key);w.fn(true);return true}
// Поиск в шапке Enter ведёт сам (goKey): Enter к ассистенту искать по дереву не должен
function typeFlushAll(){[...typeWait.keys()].filter(k=>k!=="gq").forEach(typeFlush)}
function typePending(key){return typeWait.has(key)}
function typeFocused(late,target){
  if(!late)return true;
  const a=document.activeElement;
  return !!a&&(typeof target==="string"?!!a.matches?.(target):a===target);
}
// Enter в поле поиска или фильтра — применить набранное сразу, раньше обработчиков страницы
addEventListener("keydown",e=>{if(e.key==="Enter"&&typeWait.size)typeFlushAll()},true);
// Перерисовка после клика. Поле пишет значение при уходе из него (blur, change). Если человек ушёл из поля нажатием
// на кнопку, перерисовка между нажатием и отпусканием заменяет кнопку, и клик пропадает: кнопка срабатывает только со
// второго раза. afterPress(fn) зовёт fn сразу, а пока кнопка мыши нажата — после клика; одну и ту же fn — один раз.
// Данные меняй до afterPress, сразу: обработчик клика должен видеть новое значение поля
let pressDown=false;
const pressLater=new Set();
function afterPress(fn){if(!pressDown){fn();return}pressLater.add(fn)}
function pressUp(){pressDown=false;setTimeout(()=>{if(pressDown)return;const l=[...pressLater];pressLater.clear();l.forEach(f=>f())},0)}
addEventListener("pointerdown",e=>{if(e.button===0)pressDown=true},true);
addEventListener("pointerup",pressUp,true);
addEventListener("pointercancel",pressUp,true);
const svgIc=(d,vb="0 0 16 16")=>`<svg class="ic-svg" viewBox="${vb}" width="14" height="14" aria-hidden="true">${d}</svg>`;
// Иконки — Lucide (ISC, v1.46.0, из ONE.PSIM.PrototypeKit): одно семейство на весь макет вместо
// залитых глифов, эмодзи и текстовых символов (AGENTS.md «one coherent icon family», D-005).
const LU={"cloud":"<path d=\"M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z\"/>","file-text":"<path d=\"M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z\"/><path d=\"M14 2v4a2 2 0 0 0 2 2h4\"/><path d=\"M10 9H8\"/><path d=\"M16 13H8\"/><path d=\"M16 17H8\"/>","camera":"<path d=\"M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z\"/><circle cx=\"12\" cy=\"13\" r=\"3\"/>","external-link":"<path d=\"M15 3h6v6\"/><path d=\"M10 14 21 3\"/><path d=\"M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6\"/>","paperclip":"<path d=\"m16 6-8.414 8.586a2 2 0 0 0 2.828 2.828l8.414-8.586a4 4 0 0 0-5.656-5.656l-8.415 8.585a6 6 0 1 0 8.486 8.486l8.757-8.757\"/>","bell": "<path d=\"M10.268 21a2 2 0 0 0 3.464 0\"/><path d=\"M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326\"/>", "volume-x": "<path d=\"M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z\"/><line x1=\"22\" x2=\"16\" y1=\"9\" y2=\"15\"/><line x1=\"16\" x2=\"22\" y1=\"9\" y2=\"15\"/>", "house": "<path d=\"M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8\"/><path d=\"M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z\"/>", "server": "<rect width=\"20\" height=\"8\" x=\"2\" y=\"2\" rx=\"2\" ry=\"2\"/><rect width=\"20\" height=\"8\" x=\"2\" y=\"14\" rx=\"2\" ry=\"2\"/><line x1=\"6\" x2=\"6.01\" y1=\"6\" y2=\"6\"/><line x1=\"6\" x2=\"6.01\" y1=\"18\" y2=\"18\"/>", "cctv": "<path d=\"M16.75 12h3.632a1 1 0 0 1 .894 1.447l-2.034 4.069a1 1 0 0 1-1.708.134l-2.124-2.97\"/><path d=\"M17.106 9.053a1 1 0 0 1 .447 1.341l-3.106 6.211a1 1 0 0 1-1.342.447L3.61 12.3a2.92 2.92 0 0 1-1.3-3.91L3.69 5.6a2.92 2.92 0 0 1 3.92-1.3z\"/><path d=\"M2 19h3.76a2 2 0 0 0 1.8-1.1L9 15\"/><path d=\"M2 21v-4\"/><path d=\"M7 9h.01\"/>", "hard-drive": "<path d=\"M10 16h.01\"/><path d=\"M2.212 11.577a2 2 0 0 0-.212.896V18a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5.527a2 2 0 0 0-.212-.896L18.55 5.11A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z\"/><path d=\"M21.946 12.013H2.054\"/><path d=\"M6 16h.01\"/>", "monitor-play": "<path d=\"M15.033 9.44a.647.647 0 0 1 0 1.12l-4.065 2.352a.645.645 0 0 1-.968-.56V7.648a.645.645 0 0 1 .967-.56z\"/><path d=\"M12 17v4\"/><path d=\"M8 21h8\"/><rect x=\"2\" y=\"3\" width=\"20\" height=\"14\" rx=\"2\"/>", "mic": "<path d=\"M12 19v3\"/><path d=\"M19 10v2a7 7 0 0 1-14 0v-2\"/><rect x=\"9\" y=\"2\" width=\"6\" height=\"13\" rx=\"3\"/>", "radar": "<path d=\"M19.07 4.93A10 10 0 0 0 6.99 3.34\"/><path d=\"M4 6h.01\"/><path d=\"M2.29 9.62A10 10 0 1 0 21.31 8.35\"/><path d=\"M16.24 7.76A6 6 0 1 0 8.23 16.67\"/><path d=\"M12 18h.01\"/><path d=\"M17.99 11.66A6 6 0 0 1 15.77 16.67\"/><circle cx=\"12\" cy=\"12\" r=\"2\"/><path d=\"m13.41 10.59 5.66-5.66\"/>", "toggle-left": "<circle cx=\"9\" cy=\"12\" r=\"3\"/><rect width=\"20\" height=\"14\" x=\"2\" y=\"5\" rx=\"7\"/>", "volume-2": "<path d=\"M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z\"/><path d=\"M16 9a5 5 0 0 1 0 6\"/><path d=\"M19.364 18.364a9 9 0 0 0 0-12.728\"/>", "scan-eye": "<path d=\"M3 7V5a2 2 0 0 1 2-2h2\"/><path d=\"M17 3h2a2 2 0 0 1 2 2v2\"/><path d=\"M21 17v2a2 2 0 0 1-2 2h-2\"/><path d=\"M7 21H5a2 2 0 0 1-2-2v-2\"/><circle cx=\"12\" cy=\"12\" r=\"1\"/><path d=\"M18.944 12.33a1 1 0 0 0 0-.66 7.5 7.5 0 0 0-13.888 0 1 1 0 0 0 0 .66 7.5 7.5 0 0 0 13.888 0\"/>", "radio": "<path d=\"M16.247 7.761a6 6 0 0 1 0 8.478\"/><path d=\"M19.075 4.933a10 10 0 0 1 0 14.134\"/><path d=\"M4.925 19.067a10 10 0 0 1 0-14.134\"/><path d=\"M7.753 16.239a6 6 0 0 1 0-8.478\"/><circle cx=\"12\" cy=\"12\" r=\"2\"/>", "shield": "<path d=\"M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z\"/>", "siren": "<path d=\"M7 18v-6a5 5 0 1 1 10 0v6\"/><path d=\"M5 21a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-1a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2z\"/><path d=\"M21 12h1\"/><path d=\"M18.5 4.5 18 5\"/><path d=\"M2 12h1\"/><path d=\"M12 2v1\"/><path d=\"m4.929 4.929.707.707\"/><path d=\"M12 12v6\"/>", "lock": "<rect width=\"18\" height=\"11\" x=\"3\" y=\"11\" rx=\"2\" ry=\"2\"/><path d=\"M7 11V7a5 5 0 0 1 10 0v4\"/>", "fence": "<path d=\"M4 3 2 5v15c0 .6.4 1 1 1h2c.6 0 1-.4 1-1V5Z\"/><path d=\"M6 8h4\"/><path d=\"M6 18h4\"/><path d=\"m12 3-2 2v15c0 .6.4 1 1 1h2c.6 0 1-.4 1-1V5Z\"/><path d=\"M14 8h4\"/><path d=\"M14 18h4\"/><path d=\"m20 3-2 2v15c0 .6.4 1 1 1h2c.6 0 1-.4 1-1V5Z\"/>", "download": "<path d=\"M12 15V3\"/><path d=\"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4\"/><path d=\"m7 10 5 5 5-5\"/>", "layout-grid": "<rect width=\"7\" height=\"7\" x=\"3\" y=\"3\" rx=\"1\"/><rect width=\"7\" height=\"7\" x=\"14\" y=\"3\" rx=\"1\"/><rect width=\"7\" height=\"7\" x=\"14\" y=\"14\" rx=\"1\"/><rect width=\"7\" height=\"7\" x=\"3\" y=\"14\" rx=\"1\"/>", "mail": "<path d=\"m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7\"/><rect x=\"2\" y=\"4\" width=\"20\" height=\"16\" rx=\"2\"/>", "message-square": "<path d=\"M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z\"/>", "move": "<path d=\"M12 2v20\"/><path d=\"m15 19-3 3-3-3\"/><path d=\"m19 9 3 3-3 3\"/><path d=\"M2 12h20\"/><path d=\"m5 9-3 3 3 3\"/><path d=\"m9 5 3-3 3 3\"/>", "database": "<ellipse cx=\"12\" cy=\"5\" rx=\"9\" ry=\"3\"/><path d=\"M3 5V19A9 3 0 0 0 21 19V5\"/><path d=\"M3 12A9 3 0 0 0 21 12\"/>", "search": "<path d=\"m21 21-4.34-4.34\"/><circle cx=\"11\" cy=\"11\" r=\"8\"/>", "cpu": "<path d=\"M12 20v2\"/><path d=\"M12 2v2\"/><path d=\"M17 20v2\"/><path d=\"M17 2v2\"/><path d=\"M2 12h2\"/><path d=\"M2 17h2\"/><path d=\"M2 7h2\"/><path d=\"M20 12h2\"/><path d=\"M20 17h2\"/><path d=\"M20 7h2\"/><path d=\"M7 20v2\"/><path d=\"M7 2v2\"/><rect x=\"4\" y=\"4\" width=\"16\" height=\"16\" rx=\"2\"/><rect x=\"8\" y=\"8\" width=\"8\" height=\"8\" rx=\"1\"/>", "link": "<path d=\"M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71\"/><path d=\"M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71\"/>", "folder": "<path d=\"M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z\"/>", "folder-open": "<path d=\"m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2\"/>", "monitor": "<rect width=\"20\" height=\"14\" x=\"2\" y=\"3\" rx=\"2\"/><line x1=\"8\" x2=\"16\" y1=\"21\" y2=\"21\"/><line x1=\"12\" x2=\"12\" y1=\"17\" y2=\"21\"/>", "zap": "<path d=\"M15.914 4a1.5 1.5 0 00-2.474-1.561l-9 9A1.5 1.5 0 005.5 14h4.002a.5.5 0 01.471.666L8.086 20a1.5 1.5 0 002.475 1.56l9-9A1.5 1.5 0 0018.5 10h-3.997a.5.5 0 01-.472-.667z\"/>", "user": "<path d=\"M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2\"/><circle cx=\"12\" cy=\"7\" r=\"4\"/>", "settings": "<path d=\"M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>", "list": "<path d=\"M3 5h.01\"/><path d=\"M3 12h.01\"/><path d=\"M3 19h.01\"/><path d=\"M8 5h13\"/><path d=\"M8 12h13\"/><path d=\"M8 19h13\"/>", "cylinder": "<ellipse cx=\"12\" cy=\"5\" rx=\"9\" ry=\"3\"/><path d=\"M3 5v14a9 3 0 0 0 18 0V5\"/>", "shield-check": "<path d=\"M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z\"/><path d=\"m9 12 2 2 4-4\"/>", "id-card": "<path d=\"M13 19a4 4 0 00-8 0\"/><path d=\"M16 10h2\"/><path d=\"M16 14h2\"/><circle cx=\"9\" cy=\"12\" r=\"3\"/><rect x=\"2\" y=\"5\" width=\"20\" height=\"14\" rx=\"2\"/>", "triangle-alert": "<path d=\"m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3\"/><path d=\"M12 9v4\"/><path d=\"M12 17h.01\"/>", "circle-check": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"m16 9-5.5 5.5L8 12\"/>", "tv": "<path d=\"m17 2-5 5-5-5\"/><rect width=\"20\" height=\"15\" x=\"2\" y=\"7\" rx=\"2\"/>", "puzzle": "<path d=\"M15.39 4.39a1 1 0 0 0 1.68-.474 2.5 2.5 0 1 1 3.014 3.015 1 1 0 0 0-.474 1.68l1.683 1.682a2.414 2.414 0 0 1 0 3.414L19.61 15.39a1 1 0 0 1-1.68-.474 2.5 2.5 0 1 0-3.014 3.015 1 1 0 0 1 .474 1.68l-1.683 1.682a2.414 2.414 0 0 1-3.414 0L8.61 19.61a1 1 0 0 0-1.68.474 2.5 2.5 0 1 1-3.014-3.015 1 1 0 0 0 .474-1.68l-1.683-1.682a2.414 2.414 0 0 1 0-3.414L4.39 8.61a1 1 0 0 1 1.68.474 2.5 2.5 0 1 0 3.014-3.015 1 1 0 0 1-.474-1.68l1.683-1.682a2.414 2.414 0 0 1 3.414 0z\"/>", "users": "<path d=\"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2\"/><path d=\"M16 3.128a4 4 0 0 1 0 7.744\"/><path d=\"M22 21v-2a4 4 0 0 0-3-3.87\"/><circle cx=\"9\" cy=\"7\" r=\"4\"/>", "library": "<path d=\"m16 6 4 14\"/><path d=\"M12 6v14\"/><path d=\"M8 8v12\"/><path d=\"M4 4v16\"/>", "x": "<path d=\"M18 6 6 18\"/><path d=\"m6 6 12 12\"/>", "check": "<path d=\"M20 6 9 17l-5-5\"/>", "star": "<path d=\"M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z\"/>", "scissors":"<circle cx=\"6\" cy=\"6\" r=\"3\"/><path d=\"M8.12 8.12 12 12\"/><path d=\"M20 4 8.12 15.88\"/><circle cx=\"6\" cy=\"18\" r=\"3\"/><path d=\"M14.8 14.8 20 20\"/>", "chevron-left": "<path d=\"m15 18-6-6 6-6\"/>", "chevron-right": "<path d=\"m9 18 6-6-6-6\"/>", "arrow-up": "<path d=\"m5 12 7-7 7 7\"/><path d=\"M12 19V5\"/>", "arrow-down": "<path d=\"M12 5v14\"/><path d=\"m19 12-7 7-7-7\"/>", "panel-left": "<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\"/><path d=\"M9 3v18\"/>", "square-arrow-out-up-right": "<path d=\"M21 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h6\"/><path d=\"m21 3-9 9\"/><path d=\"M15 3h6v6\"/>", "plus": "<path d=\"M5 12h14\"/><path d=\"M12 5v14\"/>", "funnel": "<path d=\"M10 20a1 1 0 0 0 .553.895l2 1A1 1 0 0 0 14 21v-7a2 2 0 0 1 .517-1.341L21.74 4.67A1 1 0 0 0 21 3H3a1 1 0 0 0-.742 1.67l7.225 7.989A2 2 0 0 1 10 14z\"/>", "refresh-cw": "<path d=\"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8\"/><path d=\"M21 3v5h-5\"/><path d=\"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16\"/><path d=\"M8 16H3v5\"/>", "square": "<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\"/>", "maximize-2": "<path d=\"M15 3h6v6\"/><path d=\"m21 3-7 7\"/><path d=\"m3 21 7-7\"/><path d=\"M9 21H3v-6\"/>", "minimize-2": "<path d=\"m14 10 7-7\"/><path d=\"M20 10h-6V4\"/><path d=\"m3 21 7-7\"/><path d=\"M4 14h6v6\"/>", "copy": "<rect width=\"14\" height=\"14\" x=\"8\" y=\"8\" rx=\"2\" ry=\"2\"/><path d=\"M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2\"/>", "trash": "<path d=\"M10 11v6\"/><path d=\"M14 11v6\"/><path d=\"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6\"/><path d=\"M3 6h18\"/><path d=\"M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2\"/>", "eye": "<path d=\"M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>", "eye-off": "<path d=\"M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49\"/><path d=\"M14.084 14.158a3 3 0 0 1-4.242-4.242\"/><path d=\"M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143\"/><path d=\"m2 2 20 20\"/>", "crosshair": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><line x1=\"22\" x2=\"18\" y1=\"12\" y2=\"12\"/><line x1=\"6\" x2=\"2\" y1=\"12\" y2=\"12\"/><line x1=\"12\" x2=\"12\" y1=\"6\" y2=\"2\"/><line x1=\"12\" x2=\"12\" y1=\"22\" y2=\"18\"/>", "square-check": "<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\"/><path d=\"m16 9-5.5 5.5L8 12\"/>", "clock": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M12 6v6l4 2\"/>", "clipboard-list": "<rect width=\"8\" height=\"4\" x=\"8\" y=\"2\" rx=\"1\" ry=\"1\"/><path d=\"M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2\"/><path d=\"M12 11h4\"/><path d=\"M12 16h4\"/><path d=\"M8 11h.01\"/><path d=\"M8 16h.01\"/>", "sun-moon": "<path d=\"M12 2v2\"/><path d=\"M14.837 16.385a6 6 0 1 1-7.223-7.222c.624-.147.97.66.715 1.248a4 4 0 0 0 5.26 5.259c.589-.255 1.396.09 1.248.715\"/><path d=\"M16 12a4 4 0 0 0-4-4\"/><path d=\"m19 5-1.256 1.256\"/><path d=\"M20 12h2\"/>", "unplug": "<path d=\"m19 5 3-3\"/><path d=\"m2 22 3-3\"/><path d=\"M6.3 20.3a2.4 2.4 0 0 0 3.4 0L12 18l-6-6-2.3 2.3a2.4 2.4 0 0 0 0 3.4Z\"/><path d=\"M7.5 13.5 10 11\"/><path d=\"M10.5 16.5 13 14\"/><path d=\"m12 6 6 6 2.3-2.3a2.4 2.4 0 0 0 0-3.4l-2.6-2.6a2.4 2.4 0 0 0-3.4 0Z\"/>", "scroll-text": "<path d=\"M15 12h-5\"/><path d=\"M15 8h-5\"/><path d=\"M19 17V5a2 2 0 0 0-2-2H4\"/><path d=\"M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3\"/>", "book-user": "<path d=\"M15 13a3 3 0 1 0-6 0\"/><path d=\"M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20\"/><circle cx=\"12\" cy=\"8\" r=\"2\"/>", "layout-dashboard": "<rect width=\"7\" height=\"9\" x=\"3\" y=\"3\" rx=\"1\"/><rect width=\"7\" height=\"5\" x=\"14\" y=\"3\" rx=\"1\"/><rect width=\"7\" height=\"9\" x=\"14\" y=\"12\" rx=\"1\"/><rect width=\"7\" height=\"5\" x=\"3\" y=\"16\" rx=\"1\"/>", "calendar-days": "<path d=\"M8 2v4\"/><path d=\"M16 2v4\"/><rect width=\"18\" height=\"18\" x=\"3\" y=\"4\" rx=\"2\"/><path d=\"M3 10h18\"/><path d=\"M8 14h.01\"/><path d=\"M12 14h.01\"/><path d=\"M16 14h.01\"/><path d=\"M8 18h.01\"/><path d=\"M12 18h.01\"/><path d=\"M16 18h.01\"/>", "wrench": "<path d=\"M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z\"/>", "bell-off": "<path d=\"M10.268 21a2 2 0 0 0 3.464 0\"/><path d=\"M17 17H4a1 1 0 0 1-.74-1.673C4.59 13.956 6 12.499 6 8a6 6 0 0 1 .258-1.742\"/><path d=\"m2 2 20 20\"/><path d=\"M8.668 3.01A6 6 0 0 1 18 8c0 2.687.77 4.653 1.707 6.05\"/>", "circle-play": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><polygon points=\"10 8 16 12 10 16 10 8\"/>", "circle-pause": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><line x1=\"10\" x2=\"10\" y1=\"15\" y2=\"9\"/><line x1=\"14\" x2=\"14\" y1=\"15\" y2=\"9\"/>", "contrast": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M12 18a6 6 0 0 0 0-12v12z\"/>", "ellipsis-vertical": "<circle cx=\"12\" cy=\"12\" r=\"1\"/><circle cx=\"12\" cy=\"5\" r=\"1\"/><circle cx=\"12\" cy=\"19\" r=\"1\"/>", "minus": "<path d=\"M5 12h14\"/>",
  // плеер (js/video.js)
  play:'<polygon points="6 3 20 12 6 21 6 3"/>',pause:'<rect x="14" y="4" width="4" height="16" rx="1"/><rect x="6" y="4" width="4" height="16" rx="1"/>',"skip-back":'<polygon points="19 20 9 12 19 4 19 20"/><line x1="5" x2="5" y1="19" y2="5"/>',"skip-forward":'<polygon points="5 4 15 12 5 20 5 4"/><line x1="19" x2="19" y1="5" y2="19"/>',"rotate-ccw":'<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',"rotate-cw":'<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>',
  crop:'<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/>',keyboard:'<path d="M10 8h.01"/><path d="M12 12h.01"/><path d="M14 8h.01"/><path d="M16 12h.01"/><path d="M18 8h.01"/><path d="M6 8h.01"/><path d="M7 16h10"/><path d="M8 12h.01"/><rect width="20" height="16" x="2" y="4" rx="2"/>',
  // поддетекторы (js/detectors.js)
  "list-tree":'<path d="M21 12h-8"/><path d="M21 6H8"/><path d="M21 18h-8"/><path d="M3 6v4c0 1.1.9 2 2 2h3"/><path d="M3 10v6c0 1.1.9 2 2 2h3"/>'};
Object.assign(LU,{"undo-2":"<path d=\"M9 14 4 9l5-5\"/><path d=\"M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11\"/>","redo-2":"<path d=\"m15 14 5-5-5-5\"/><path d=\"M20 9H9.5A5.5 5.5 0 0 0 4 14.5A5.5 5.5 0 0 0 9.5 20H13\"/>","eraser":"<path d=\"m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21\"/><path d=\"M22 21H7\"/><path d=\"m5 11 9 9\"/>"});
const lu=(n,sz=14,cls="ic-svg")=>`<svg class="${cls}" viewBox="0 0 24 24" width="${sz}" height="${sz}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${LU[n]||""}</svg>`;
// Ключ доступа к потоку (Lucide key-round)
LU["key-round"]='<path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z"/><circle cx="16.5" cy="7.5" r=".5" fill="currentColor"/>';
// Файл запроса активации готов (Lucide file-check)
LU["file-check"]='<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="m9 15 2 2 4-4"/>';
const STAR_ON=lu("star").replace('fill="none"','fill="currentColor"'),STAR_OFF=lu("star");
// Шеврон DS (ChevronIcon): у дерева — обычный глиф 45 %, 9 из 20 (ступень кита D-069; «сильный» из
// CR-017 снят); свёрнутый узел — тот же глиф, повёрнутый на −90°. У кнопок с меню и списков — тоже 45 %.
const CHEV_TREE=`<svg class="tw-chev" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5.5 7.5 4.5 4.5 4.5-4.5"/></svg>`;
const TW_OPEN=CHEV_TREE,TW_SHUT=CHEV_TREE.replace('class="tw-chev"','class="tw-chev shut"');
const CHEV_BTN=`<svg class="btn-chev" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5.5 7.75 4.5 4.5 4.5-4.5"/></svg>`;
// Подсказка — .tip словаря, а не системный title (D-054): текст в data-tip на любом элементе, 400 мс до
// показа, скрытие сразу, показ и по :focus-visible, aria-describedby, Esc и прокрутка закрывают. Забытый
// title (любой элемент) переезжает в data-tip при первом наведении или фокусе. У кнопки-значка без aria-label
// подсказка становится её aria-label (data-tip-label помнит, что подпись наша: сменилась подсказка — сменилась и подпись).
(function(){
  const tip=document.createElement("div");tip.className="tip";tip.id="kit-tip";tip.setAttribute("role","tooltip");
  let timer=null,target=null;
  const iconOnly=el=>el.matches("button,[role=button],a")&&!el.textContent.trim();
  const adopt=el=>{
    for(let x=el;x&&x!==document.body&&x.nodeType===1;x=x.parentElement){
      if(x.hasAttribute("title")){
        const t=x.getAttribute("title");x.removeAttribute("title");if(t&&!x.dataset.tip)x.dataset.tip=t;
      }
      if(x.dataset&&x.dataset.tip){
        if(iconOnly(x)&&(!x.hasAttribute("aria-label")||x.dataset.tipLabel)){x.setAttribute("aria-label",x.dataset.tip);x.dataset.tipLabel="1"}
        return x;
      }
    }
    return null;
  };
  const place=el=>{const r=el.getBoundingClientRect();tip.style.left="0px";tip.style.top="0px";
    const w=tip.offsetWidth,h=tip.offsetHeight,below=r.bottom+6+h<=innerHeight-8||r.top-6-h<8;
    tip.style.top=(below?r.bottom+6:r.top-6-h)+"px";tip.style.left=Math.max(8,Math.min(r.left+r.width/2-w/2,innerWidth-w-8))+"px"};
  const show=el=>{if(!el.isConnected)return;if(!tip.isConnected)document.body.appendChild(tip);target=el;tip.textContent=el.dataset.tip;
    tip.setAttribute("data-open","");el.setAttribute("aria-describedby",tip.id);place(el)};
  const hide=()=>{if(target)target.removeAttribute("aria-describedby");target=null;clearTimeout(timer);tip.removeAttribute("data-open")};
  // Под курсором нет подсказки — открытая и ждущая закрываются: иначе подсказка остаётся, если строку перерисовали
  document.addEventListener("pointerover",e=>{const el=adopt(e.target);if(el===target&&el)return;hide();if(el)timer=setTimeout(()=>show(el),400)},true);
  // Уход считаем от того элемента, чья подсказка открыта или ждёт, а не от ближайшего [data-tip]: вложенный
  // элемент с пустой подсказкой (data-tip="") иначе перехватывал уход, и подсказка родителя оставалась
  document.addEventListener("pointerout",e=>{const el=target||e.target.closest?.("[data-tip]:not([data-tip=''])");if(!el||!el.contains(e.target))return;
    if(e.relatedTarget&&el.contains(e.relatedTarget))return;hide()},true);
  // Кнопка-значок получает имя сразу при отрисовке, а не при первом наведении: скринридер читает её до любого фокуса.
  // Один проход за кадр по кнопкам без aria-label, только когда разметка менялась. Кнопка получила слова —
  // наша подпись снимается: имя кнопки — её слова (кнопка ассистента в шапке до первой отрисовки пустая).
  let labelQueued=false;
  const labelPass=()=>{labelQueued=false;
    document.querySelectorAll(":is(button,[role=button],a)[data-tip]:is(:not([aria-label]),[data-tip-label])").forEach(x=>{
      if(x.dataset.tipLabel&&!iconOnly(x)){x.removeAttribute("aria-label");delete x.dataset.tipLabel;return}
      if(x.dataset.tip&&iconOnly(x)&&x.getAttribute("aria-label")!==x.dataset.tip){x.setAttribute("aria-label",x.dataset.tip);x.dataset.tipLabel="1"}})};
  new MutationObserver(()=>{if(!labelQueued){labelQueued=true;requestAnimationFrame(labelPass)}}).observe(document.documentElement,{childList:true,subtree:true});
  document.addEventListener("focusin",e=>{const el=adopt(e.target);if(el&&el.matches(":focus-visible"))show(el)});
  document.addEventListener("focusout",hide);
  document.addEventListener("pointerdown",hide,true);
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&target)hide()},true);
  addEventListener("scroll",hide,true);
})();
// Знак «⚠» в подписях (битая ссылка правила, удалённое устройство) — значок Lucide того же семейства:
// в данных, title и aria остаётся текстовый знак, а видимый текстовый узел получает svg.
const WARN_IC=lu("triangle-alert",14,"ic-svg ic-warn");
function iconizeWarn(root){
  if(!root||!root.ownerDocument)return;
  // Знака нет во всём тексте — обход не нужен (перерисовка дерева добавляет тысячи строк разом)
  if(!(root.textContent||"").includes("⚠"))return;
  const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode:n=>n.nodeValue.includes("⚠")&&n.parentElement&&!n.parentElement.closest("script,style,textarea,option,title,select")?1:2});
  const list=[];while(w.nextNode())list.push(w.currentNode);
  for(const t of list){const parts=t.nodeValue.split(/⚠️?\s?/),f=document.createDocumentFragment();
    parts.forEach((x,i)=>{if(i){const sp=document.createElement("span");sp.className="ic-warn-w";sp.innerHTML=WARN_IC;f.append(sp)}if(x)f.append(x)});t.replaceWith(f)}
}
new MutationObserver(ms=>{for(const m of ms)for(const n of m.addedNodes){if(n.nodeType===1)iconizeWarn(n);else if(n.nodeType===3&&n.nodeValue.includes("⚠")&&n.parentElement)iconizeWarn(n.parentElement)}})
  .observe(document.documentElement,{childList:true,subtree:true});
const IC={
  domain:lu("house"),
  server:lu("server"),
  camera:lu("cctv"),
  ipsrv:lu("hard-drive"),
  channel:lu("monitor-play"),
  mic:lu("mic"),
  sensor:lu("radar"),
  relay:lu("toggle-left"),
  spk:lu("volume-2"),
  det:lu("scan-eye"),
  eventsrc:lu("radio"),
  acfa:lu("shield"),
  acfa_sensor:lu("siren"),acfa_lock:lu("lock"),
  acfa_fence:lu("fence"),
  export:lu("download"),
  svcs:lu("layout-grid"),
  email:lu("mail"),
  sms:lu("message-square"),
  ptz:lu("move"),
  storage:lu("database"),
  search:lu("search"),
  gpu:lu("cpu"),
  connect:lu("link"),
  folder:lu("folder"),
  folderOpen:lu("folder-open"),
  // Знак пульта (вид input.keyboard объявляет icon: "keyboard"): без него строка дерева показывала «•»
  keyboard:lu("keyboard"),
  kbd:lu("keyboard"),
  // Раздел «Доступ» (js/access-roles.js) — в том же стиле, что и у объектов «Оборудования»
  acc_role:lu("user"),
  acc_admin:lu("shield-check"),
  acc_user:lu("id-card"),
  acc_check:lu("triangle-alert"),
  acc_ok:lu("circle-check"),
  videowall:lu("tv"),
  plugin:lu("puzzle"),
  macro:lu("zap"),
  acc_group:lu("users"),
  acc_cat:lu("book-user"),
};
IC.sec_hw=lu("monitor");
IC.sec_rules=lu("zap");
IC.sec_acc=lu("user");
IC.sec_sys=lu("settings");
IC.sec_log=lu("list");
IC.sec_exp=lu("download");
LU["graduation-cap"]='<path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z"/><path d="M22 10v6"/><path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5"/>';
LU["book-open"]=LU["book-open"]||'<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>';
LU["play"]=LU["play"]||'<path d="M6 4l14 8-14 8z"/>';
IC.sec_learn=lu("graduation-cap");
IC.archive=IC.storage;LU.network=`<rect x="16" y="16" width="6" height="6" rx="1"/><rect x="2" y="16" width="6" height="6" rx="1"/><rect x="9" y="2" width="6" height="6" rx="1"/><path d="M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3"/><path d="M12 12V8"/>`;IC.asnet=lu("network");IC.asdisk=lu("hard-drive");LU["archive"]='<rect width="20" height="5" x="2" y="3" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/>';IC.asinc=lu("archive");
// Строки-списки — те же знаки, что у их содержимого, только серые: сервер
// для «Нераспределённых серверов», хранилище для «Без записи», папка для
// «Без папки». Пунктир на тёмном фоне рассыпался в пиксели и читался как
// вторая галочка.
IC.unalloc=IC.server;
IC.vol=svgIc(`<rect x="1.5" y="4.5" width="13" height="7" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="11.6" cy="8" r="1.1" fill="currentColor"/><path d="M4 8h4.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>`);IC.net=IC.storage;IC.norec=IC.storage;IC.nofolder=IC.folder;IC.found=IC.connect;IC.founddev=IC.camera;
const IC_OVERLAY_R="4.65";
const IC_NOSIG_BADGE=`<svg class="ici-overlay-svg" viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="${IC_OVERLAY_R}" fill="var(--one-danger)"/><path d="M3.4 3.4 6.6 6.6M6.6 3.4 3.4 6.6" stroke="var(--one-accent-on)" stroke-width="1.35" stroke-linecap="round"/></svg>`;
const IC_RULETMP_BADGE=`<svg class="ici-overlay-svg" viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="${IC_OVERLAY_R}" fill="var(--one-fg-subtle)"/><path d="M5 5V2.25" stroke="var(--one-accent-on)" stroke-width="1.35" stroke-linecap="round"/><path d="M5 5h2.55" stroke="var(--one-accent-on)" stroke-width="1.15" stroke-linecap="round"/></svg>`;
// Значок: экрана по типу узла, затем значок, объявленный видом (UnitKind.icon — код из того же набора), затем общий
function ic(t){return `<span class="ici ici-${t||"x"}">${IC[t]||IC[KINDS.get(t)?.icon]||"•"}</span>`}
// Значок строки дерева: тот же знак, что у ic(), но маской (.icm) из этого же svg — один пустой элемент вместо svg с
// контурами. Правило маски заводится при первом показе знака. Знаки со своими цветами (значок с пометкой) — ic()
const icmMade=new Set();let icmSheet=null;
function ict(t){
  const k=IC[t]?t:IC[KINDS.get(t)?.icon]?KINDS.get(t).icon:null;
  if(!k||!/^[\w-]+$/.test(k))return ic(t);
  if(!icmMade.has(k)){
    icmMade.add(k);
    if(!icmSheet){const st=document.createElement("style");st.id="icmSheet";document.head.appendChild(st);icmSheet=st.sheet}
    const svg=IC[k].replace("<svg ",'<svg xmlns="http://www.w3.org/2000/svg" ');
    icmSheet.insertRule(`.icm-${k}{--icm:url("data:image/svg+xml,${encodeURIComponent(svg)}")}`,icmSheet.cssRules.length);
  }
  return`<span class="ici ici-${t||"x"}"><i class="ic-svg icm icm-${k}"></i></span>`;
}
const LB_RU={domain:"Домен",unalloc:"Нераспределённые серверы",server:"Сервер",camera:"Камера",ipsrv:"IP-сервер",channel:"Канал",mic:"Микрофон",sensor:"Датчик",relay:"Реле",spk:"Динамик",kbd:"Пульт",
  det:"Детектор",eventsrc:"Источник событий",acfa:"ACFA",acfa_sensor:"Датчик ACFA",acfa_lock:"Замок",acfa_fence:"Шлейф",
  export:"Агент экспорта",email:"Email-оповещатель",sms:"SMS-оповещатель",ptz:"PTZ",storage:"Встроенное хранилище",archive:"Хранилище",vol:"Том"};
const LB_EN={domain:"Domain",unalloc:"Unassigned servers",server:"Server",camera:"Camera",ipsrv:"IP server",channel:"Channel",mic:"Microphone",sensor:"Sensor",relay:"Relay",spk:"Speaker",kbd:"CCTV keyboard",
  det:"Detector",eventsrc:"Event source",acfa:"ACFA",acfa_sensor:"ACFA sensor",acfa_lock:"Lock",acfa_fence:"Loop",
  export:"Export agent",email:"Email notifier",sms:"SMS notifier",ptz:"PTZ",storage:"Built-in storage",archive:"Storage",vol:"Volume"};
const LB={...LB_RU};
const SYS=new Set(["export","email","sms"]);
// Типы узлов видов, которые стоят под сервером и не хранилище: динамик сервера, пульт. Заполняет kindsApply по /kinds
const SRV_SVC_TYPES=new Set();
const IPSUB={nvr:"NVR / видеорегистратор",io:"I/O (датчики/реле)",sip:"SIP / аудио",mic:"Микрофоны"};
// Срез отвечает на вопрос «что показываем», группировка — «как разложено».
// Оси независимы: у камер осмысленны обе раскладки, у ACFA только папки, у
// служб и серверов только серверы. Новый срез добавляется строкой в пяти
// константах ниже — и больше нигде.
const SLICE_RU={all:"Оборудование",cam:"Камеры",acfa:"ОПС/СКД",srv:"Серверы",arch:"Хранилища",det:"Детекторы"};
const SLICE_EN={all:"Equipment",cam:"Cameras",acfa:"ACFA",srv:"Servers",arch:"Storage",det:"Detectors"};
const SLICE={...SLICE_RU};
const SLICE_SW_RU={...SLICE_RU};
const SLICE_SW_EN={...SLICE_EN};
const SLICE_SW={...SLICE_SW_RU};
const SLICE_IC={all:"svcs",cam:"camera",acfa:"acfa",srv:"server",arch:"archive",det:"det"};
// Раскладка одна на все срезы и меняется кнопкой «Папки», а не выбором среза.
// В Серверах и Архивах папок нет: кнопка там неактивна, раскладка ждёт возврата.
// В Детекторах кнопка переключает папки и виды, положение то же, что у остальных срезов.
const SLICE_GROUPS={all:["server","folder"],cam:["folder","server"],acfa:["folder","server"],srv:["server"],arch:["server"],det:["kind","folder"]};
// Старые ссылки звали срез «Всё оборудование» — ведём их в «Камеры».
const SLICE_ALIAS={dev:"cam",srvs:"srv"};
function normSlice(v){return SLICE_ALIAS[v]||v}
const GROUP_RU={folder:"По папкам",server:"По серверам"};
const GROUP_EN={folder:"By folder",server:"By server"};
const GROUP={...GROUP_RU};
const GROUP_HINT_RU={kind:"Вид детектора → детекторы",folder:"Домен → папки → объекты",server:"Домен → серверы → камеры, хранилища и службы"};
const GROUP_HINT_EN={kind:"Detector type → detectors",folder:"Domain → folders → objects",server:"Domain → servers → cameras, storage and services"};
const GROUP_HINT={...GROUP_HINT_RU};
const TVIEW_RU={cam:"Камеры и видеоустройства",acfa:"ACFA-устройства"};
const TVIEW_EN={cam:"Cameras and video devices",acfa:"ACFA devices"};
const TVIEW={...TVIEW_RU};
const TVIEW_SW_RU={cam:"Камеры",acfa:"ACFA"};
const TVIEW_SW_EN={cam:"Cameras",acfa:"ACFA"};
const TVIEW_SW={...TVIEW_SW_RU};
// Раздел «Сервера»: камеры по серверам записи либо службы серверов
const SVIEW_RU={cam:"Камеры по серверам",sys:"Службы серверов"};
const SVIEW_EN={cam:"Cameras by server",sys:"Server services"};
const SVIEW={...SVIEW_RU};
const SVIEW_SW_RU={cam:"Камеры",sys:"Службы"};
const SVIEW_SW_EN={cam:"Cameras",sys:"Services"};
const SVIEW_SW={...SVIEW_SW_RU};
const TF_CAM=[["ipsrv","IP-сервер"],["eventsrc","Источник событий"],["camera","Камера"],["mic","Микрофон"],["spk","Динамик"],["channel","Канал"],["sensor","Датчик"],["relay","Реле"]];
const TF_ACFA=[["acfa","ACFA-устройства"],["acfa_sensor","Датчики"],["acfa_lock","Замки"],["acfa_fence","Шлейфы"],["relay","Реле"]];
const TF_SVC=[["email","Email-оповещатели"],["sms","SMS-оповещатели"],["export","Агенты экспорта"]];
const TYPE_FILTERS_BASE={
  all:[...TF_CAM,...TF_SVC.filter(([t])=>t!=="spk")],
  cam:TF_CAM,acfa:TF_ACFA,srv:[],arch:[],det:[]
};
// Чипы видов: основа экрана плюс виды из /kinds без ручного экрана (kindsApply)
const TYPE_FILTERS={...TYPE_FILTERS_BASE};
const FIELD_LABELS={name:"Название",short:"Короткое имя",id:"ID",ip:"IP",vendor:"Производитель",model:"Модель"};
const SEARCH_FIELDS_BASE=[["name","Название"],["short","Короткое имя"],["ip","IP"],["vendor","Производитель"],["model","Модель"],["id","ID"]];
// Поля поиска: поля экрана плюс поля x-search всех видов с подписями из схем (kindsApply)
const SEARCH_FIELDS=[...SEARCH_FIELDS_BASE];
const TREE_TAG_ORDER=["vendor","model","id","ip"];
const WIZ={
  video:{view:"cam",label:"Видео",types:[["camera","Камера","Прямое подключение"],["ipsrv-nvr","NVR / IP-сервер","Камеры и каналы под ним"]]},
  io:{view:"cam",label:"Ввод-вывод и аудио",types:[["ipsrv-io","I/O устройство","Датчики и реле без камер"],["ipsrv-sip","SIP / аудио","Микрофон и динамик"],["ipsrv-mic","Аудио-шлюз","Только микрофоны"],["sensor","Датчик","На камеру или канал"],["relay","Реле","На камеру или канал"],["mic","Микрофон","На камеру или канал"]]},
  integ:{view:"cam",label:"Интеграции",types:[["eventsrc","Источник событий","POS, кассы, титры"]]},
  acfa:{view:"acfa",label:"ACFA-устройства",types:[["acfa","ACFA-устройство","СКУД или пожарная защита"],["acfa_sensor","Датчик ACFA","Внутри ACFA-устройства"],["acfa_lock","Замок","Внутри ACFA-устройства"],["acfa_fence","Шлейф","Внутри ACFA-устройства"],["relay","Реле","Внутри замка или ACFA-устройства"]]},
  detsrv:{view:"sys",label:"Детекторы сервера",types:[]},
  svc:{view:"sys",label:"Службы",types:[["email","Email-оповещатель","Для правил автоматизации"],["sms","SMS-оповещатель","Для правил автоматизации"],["export","Агент экспорта","Экспорт по правилу"],["spk","Динамик сервера","Звук на сервере для правил автоматизации"]]}
};
// Подпись и пояснение пункта мастера для вида, чью группу объявил сервер: консоль знает их по виду (иначе — подпись вида без пояснения)
const DET_SRV_KINDS=["recognizer.ext","tracker.global"];
function detSrvObj(d){return!!d&&DET_SRV_KINDS.some(k=>handOf(d,k))}
const WIZ_KIND_TEXT={"input.keyboard":["Пульт CCTV","К серверу, драйвером Axxon One"],"recognizer.ext":["Внешний распознаватель","Сервер распознавания лиц FaceCube+ для детекторов лиц"],"tracker.global":["Мультикамерный трекер","Общий трек человека по камерам сервера"]};
// Производители и модели — из описаний видов (autoRefLists): список от сервера, может быть пуст и бывает на тысячи строк
const DEVICE_MODELS={};
// Тот же каталог по виду (F21): у «IP-устройства» свои производители, у ACFA и кассы — свои. Ключ — код вида
const DEVICE_CATALOG={};
const DEVICE_STATUS_LABELS={ok:"Полностью поддерживается",manual:"Требует ручной настройки",bad:"Работа не гарантируется"};
const DEV_VIEW_MODES=[
  ["compact","Компактный вид","Производитель, Модель, Логин, Пароль"],
  ["standard","Стандартный вид","+ Название, Папка, Архив"],
  ["extended","Расширенный вид","+ ID, Геопозиция"]
];
const BULK_NAME_TEMPLATES=[
  ["","— не менять —"],
  ["default","По умолчанию"],
  ["type-model-ip","{Тип устройства} {Модель} {IP-адрес}"],
  ["type-model","{Тип устройства} {Модель}"],
  ["type-ip","{Тип устройства} {IP-адрес}"],
  ["vendor-model-ip","{Производитель} {Модель} {IP-адрес}"],
  ["vendor-model","{Производитель} {Модель}"],
  ["model-ip","{Модель} {IP-адрес}"]
];
function isDefaultDeviceName(v){return!v||v==="Авто"||v==="По умолчанию"}
// Низкий экран (ноутбук) — компактный вид списка найденных, высокий — стандартный; выбор человека важнее
function defaultDevViewMode(){return innerHeight<=800?"compact":"standard"}
let deviceSearchTimer=null,deviceSearchInterval=null;
function deviceSearchIntervalSet(v){return deviceSearchInterval=v}
function deviceSearchTimerSet(v){return deviceSearchTimer=v}
let app="hw",_lastApp=null,sel="d1",tab="gen",dirty=false,rule="overview",ruleTab="cfg",role="adm",sys="ntp",tview="cam";
function ruleTabSet(v){return ruleTab=v}
function ruleSet(v){return rule=v}
function roleSet(v){return role=v}
function tviewSet(v){return tview=v}
function _lastAppSet(v){return _lastApp=v}
function appSet(v){return app=v}
function sysSet(v){return sys=v}
function dirtySet(v){return dirty=v}
function selSet(v){return sel=v}
function tabSet(v){return tab=v}
const APPS_LIST=[{id:"hw",label:"Оборудование",ic:"sec_hw"},{id:"rules",label:"Автоматизация",ic:"sec_rules"},
  {id:"acc",label:"Права",ic:"sec_acc"},{id:"sys",label:"Опции",ic:"sec_sys"},
  {id:"exp",label:"Экспорт",ic:"sec_exp"},{id:"log",label:"Журнал",ic:"sec_log"},{id:"learn",label:"Обучение",ic:"sec_learn"}];
let slice="all";
function sliceSet(v){return slice=v}
// Группировка общая на все срезы: кнопку «Папки» человек нажимает сам, выбор среза её не трогает. В Детекторах «выключено» — виды.

const groupBy={all:"folder",cam:"folder",acfa:"folder",srv:"folder",arch:"folder",det:"folder"};
function setGroupAll(g){
  const on=g==="folder";
  Object.keys(groupBy).forEach(s=>{groupBy[s]=on?"folder":s==="det"?"kind":"server"});
}
function sliceGroups(){return sliceGroupsOf(slice)}
function group(){const g=groupBy[slice];return sliceGroups().includes(g)?g:sliceGroups()[0]}
// ── Раскладки дерева от системы ──────────────────────────────────────────
// Раскладки дерева объявляет система: GET /kinds → layouts (TreeLayout). TREE_LAYOUTS — они в порядке объявления; null —
// система их не прислала (бэкенд до контракта 0.26.0): у него прежние четыре раскладки и прежние шесть срезов.
// Срез экрана виден, если система объявила хоть одну его раскладку (SLICE_LAYOUTS); «Камеры» и «ОПС/СКД» при объявленных
// раскладках — ещё и вид этого среза (x-ui-category.view). Группировка среза — только по объявленной раскладке (GROUP_LAYOUT):
// одна осталась — кнопка «Папки» неактивна. Своя раскладка системы (не из четырёх) — срез lay:<id>: подпись, значок и
// подсказка — от системы, группировка одна (layout), дерево — узлы GET /tree/children этой раскладки (treeLay)
let TREE_LAYOUTS=null;
const LAYOUTS_BASE=["folders","servers","archives","detectors"];
const SLICE_LAYOUTS={all:["folders","servers"],cam:["folders","servers"],acfa:["folders","servers"],srv:["servers"],arch:["archives"],det:["detectors"]};
const SLICE_VIEW={cam:"cam",acfa:"acfa"};
const GROUP_LAYOUT={folder:"folders",server:"servers",kind:"detectors"};
function layoutsHave(layouts,id){return layouts===null?LAYOUTS_BASE.includes(id):(layouts||[]).some(l=>l?.id===id)}
// Раскладку серверов, хранилищ и детекторов экран рисует деревом VMS, только если система объявила их профиль. Без него
// (сервер платформы без vms.server/1) это обычная раскладка: срез lay:<id> по узлам GET /tree/children, с объектами любых
// видов (запрос w2c 083741Z, п. 3)
const LAYOUT_PROFILE={servers:"vms.server/1",archives:"vms.archive/1",detectors:"vms.detector/1"};
function profileDeclared(p){
  if(!KINDS.size)return true;
  for(const k of KINDS.values())if((k.implements||[]).includes(p))return true;
  return false;
}
function layoutBase(id,layouts=TREE_LAYOUTS){return LAYOUTS_BASE.includes(id)&&(layouts===null||!LAYOUT_PROFILE[id]||profileDeclared(LAYOUT_PROFILE[id]))}
function layoutDeclared(id){return layoutsHave(TREE_LAYOUTS,id)}
function kindsViewHas(view){for(const k of KINDS.values())if((k["x-ui-category"]||[]).some(c=>c?.view===view))return true;return false}
function slicesFor(layouts){
  const base=Object.keys(SLICE_LAYOUTS).filter(s=>SLICE_LAYOUTS[s].some(id=>layoutsHave(layouts,id)&&layoutBase(id,layouts))&&(layouts===null||!SLICE_VIEW[s]||kindsViewHas(SLICE_VIEW[s])));
  return[...base,...(layouts||[]).filter(l=>l?.id&&!layoutBase(l.id,layouts)).map(l=>"lay:"+l.id)];
}
function isLaySlice(s=slice){return String(s).startsWith("lay:")}
function sliceLayoutOf(s=slice){return isLaySlice(s)&&TREE_LAYOUTS?TREE_LAYOUTS.find(l=>"lay:"+l.id===s)||null:null}
function sliceShown(s){return slicesFor(TREE_LAYOUTS).includes(s)}
function sliceLabel(s){const l=sliceLayoutOf(s);return l?textOf(l.label)||l.id:s==="all"?textOf(appSectionOf("hw")?.label)||SLICE.all:SLICE[s]||""}
function sliceIcon(s){const l=sliceLayoutOf(s);return l?l.icon||"folder":SLICE_IC[s]}
function sliceGroupsOf(s){
  const all=SLICE_GROUPS[s]||["folder"],g=all.filter(x=>!GROUP_LAYOUT[x]||layoutDeclared(GROUP_LAYOUT[x])&&layoutBase(GROUP_LAYOUT[x]));
  return g.length?g:all;
}
// Раскладки пришли (kindsLoad): срез lay:<id> — по одному на свою раскладку. Срез, которого больше нет, уходит на первый
// видимый. Итог — сменился ли набор срезов: шапку дерева тогда рисуют заново
let slicesSig="";
function layoutsApply(layouts){
  TREE_LAYOUTS=Array.isArray(layouts)?layouts.filter(l=>l&&typeof l.id==="string"):null;
  Object.keys(SLICE_GROUPS).forEach(s=>{if(isLaySlice(s))delete SLICE_GROUPS[s]});
  (TREE_LAYOUTS||[]).forEach(l=>{if(!layoutBase(l.id))SLICE_GROUPS["lay:"+l.id]=["layout"]});
  const shown=slicesFor(TREE_LAYOUTS);
  if(!shown.includes(slice)&&shown.length){slice=shown[0];syncViews()}
  const sig=shown.join()+"|"+(TREE_LAYOUTS||[]).map(l=>textOf(l.label)+"/"+textOf(l.hint)+"/"+(l.icon||"")).join();
  const changed=sig!==slicesSig;slicesSig=sig;
  return changed;
}
// Узлы своих раскладок (TreeNode): у объекта — по ним стрелка, у узла группы (group: true) — своя строка
const layNodes=new Map();
function layNode(layout,id){return layNodes.get(layout+"|"+id)||null}
// Переход к объекту в своей раскладке раскрывает его место: по прочитанным веткам (parentId узла — место в раскладке), иначе
// по GET /tree/paths и чтению веток цепочки (layPlace). Объект вне раскладки сервер ставит под областью или родителем, но в
// ветке его нет: тогда layMiss (раскладка|id), и переход (reveal, revealSearch) ищет место в других своих раскладках, затем
// в остальных срезах (layElsewhere). Смена среза (treeOpenRestore) срез не меняет: открытый объект остаётся открытым без
// строки. Шага группы в цепочке нет: группы ветки родителя читаются, если объекта нет среди её узлов
let layMiss=null;
async function layBranch(lay,id){
  for(let i=0;i<800;i++){
    const b=treeBr.get(lay+"|"+id);
    if(b&&!b.busy)return b;
    if(b)await new Promise(r=>setTimeout(r,25));else await treeLoad(lay,id);
  }
  return treeBr.get(lay+"|"+id)||null;
}
// Дочитать ветку родителя, пока в ней не встретится объект: страница за страницей, затем узлы групп этой ветки
async function layReach(lay,pid,id){
  let b=await layBranch(lay,pid);
  while(b&&!layNode(lay,id)&&!b.done&&!b.failed&&b.cursor){await treeLoad(lay,pid);b=await layBranch(lay,pid)}
  if(!layNode(lay,id))for(const g of(treeBr.get(lay+"|"+pid)?.items||[]).filter(x=>x.group)){await layReach(lay,g.id,id);if(layNode(lay,id))break}
}
// Узлы над объектом в прочитанных ветках раскладки: от родителя до области
function layUp(lay,id){const out=[],seen=new Set();for(let p=layNode(lay,id)?.parentId;p&&!seen.has(p);p=layNode(lay,p)?.parentId){seen.add(p);out.push(p)}return out}
// Место объекта в раскладке: узлы, которые надо раскрыть; null — объекта в раскладке нет. Ветка родителя не дочитана или не
// прочиталась — узлы цепочки: объект, может быть, на следующей странице
async function layPlace(lay,id){
  if(layNode(lay,id))return layUp(lay,id);
  const r=await API.get("/tree/paths",{layout:lay,ids:id});
  const c=r.items?.find(x=>x.id===id)?.chains?.[0];
  if(!c||c.length<2)return null;
  // Ветки цепочки — по порядку: стрелку узла даёт ветка его родителя. Ветку может уже читать перерисовка — её ждём
  for(const x of c.slice(0,-1))await layBranch(lay,x.id);
  const pid=c[c.length-2].id;
  await layReach(lay,pid,id);
  if(layNode(lay,id))return layUp(lay,id);
  const b=treeBr.get(lay+"|"+pid);
  return b&&b.done&&!b.failed?null:c.slice(0,-1).map(x=>x.id);
}
function layExpand(id,reveal=false){
  const lay=treeLayout();
  if(layMiss===lay+"|"+id||domains.some(d=>d.id===id))return;
  if(layNode(lay,id)){layUp(lay,id).forEach(p=>open.add(p));return}
  if(!can("getTreePaths"))return;
  const gone=()=>treeLayout()!==lay||sel!==id||app!=="hw";
  layPlace(lay,id).then(async up=>{
    if(gone())return;
    if(up){up.forEach(p=>open.add(p));revealAtSet(Date.now());renderTreeSoon();return}
    layMiss=lay+"|"+id;
    if(reveal)await layElsewhere(id,lay);
  }).catch(()=>{});
}
async function layElsewhere(id,from){
  for(const l of TREE_LAYOUTS||[]){
    if(layoutBase(l.id)||l.id===from)continue;
    const up=await layPlace(l.id,id).catch(()=>undefined);
    if(sel!==id||app!=="hw"||treeLayout()!==from)return;
    if(up){setSlice("lay:"+l.id);up.forEach(p=>open.add(p));revealAtSet(Date.now());renderTree();revealSel();return}
  }
  revealSel();
}
// Старые оси остаются производными: их читает половина кода, и переписывать
// её ради переименования значило бы менять работающее без причины.
// По умолчанию дерево занимает 30% окна. Границы ограничивают ширину панели,
// а размер, выбранный перетаскиванием, запоминается.
// Нижняя граница — чтобы последний срез, «Папки» и статус помещались в одну строку
const ASIDE_MIN=400;
function asideWidthClamp(w){return Math.max(ASIDE_MIN,Math.min(Math.round(window.innerWidth/2),Math.round(w)))}
function asideWidthDefault(){
  try{const saved=parseInt(localStorage.getItem("cfg.asideW"),10);if(saved)return asideWidthClamp(saved)}catch(e){}
  // В срезе «Хранилища» дерево только выбирает место: ширина отдана таблице.
  return asideWidthClamp(window.innerWidth*(slice==="arch"?.27:.3));
}
// Ширина живёт на корне, а не на .ws: по ней равняется ещё и поиск в шапке,
// который лежит в другой ветке разметки.
function setAsideWidth(w,remember){
  asideW=asideWidthClamp(w);
  document.documentElement.style.setProperty("--aw",asideW+"px");
  if(remember){try{localStorage.setItem("cfg.asideW",String(asideW))}catch(e){}}
}
function syncViews(){
  setAsideWidth(asideWidthDefault());
  tview=slice==="acfa"?"acfa":"cam";
  sview="cam";
}
let detSel=null,sview="cam",selFolder=null,logFilt="all",asideW=asideWidthDefault(),recent=[],treeQ="",strictIdSearch=false,filtPop=false,typesExpanded=false,treeRenameId=null,treeRenameField="name";
function sviewSet(v){return sview=v}
function typesExpandedSet(v){return typesExpanded=v}
function recentSet(v){return recent=v}
function logFiltSet(v){return logFilt=v}
function detSelSet(v){return detSel=v}
function filtPopSet(v){return filtPop=v}
function strictIdSearchSet(v){return strictIdSearch=v}
function treeQSet(v){return treeQ=v}
function treeRenameFieldSet(v){return treeRenameField=v}
function treeRenameIdSet(v){return treeRenameId=v}
function selFolderSet(v){return selFolder=v}
let domainFilter="",domainPop=false;
function domainPopSet(v){return domainPop=v}
function domainFilterSet(v){return domainFilter=v}
// Галочка стоит на конкретном вхождении объекта: камера есть и под сервером,
// и под хранилищем — это одно устройство, но отмечено оно там, где щёлкнули.
// selWhere помнит контекст строки; null — место не задано (основное вхождение).
const selWhere=new Map();
let selOver=false;
function selOverSet(v){return selOver=v}
// treeSelVer — номер состава отметок: по нему дерево знает, что набор «не прятать» (treeKeepIds) устарел
let treeSelVer=0;
const treeSel=new (class extends Set{
  // Предел выбора: больше selectMax не отмечается, такое проводится несколькими операциями
  add(id,ctx){if(!this.has(id)&&this.size>=LIM.selectMax){selOver=true;return this}if(ctx!==undefined||!this.has(id))selWhere.set(id,ctx||null);if(!this.has(id))treeSelVer++;return super.add(id)}
  delete(id){selWhere.delete(id);if(this.has(id))treeSelVer++;return super.delete(id)}
  clear(){selWhere.clear();if(this.size)treeSelVer++;super.clear()}
})();
let treeAnchor=null;
function treeAnchorSet(v){return treeAnchor=v}
const statusFilts=new Set();
const STATUS_FILTERS_RU=[["run","Работает"],["nosignal","Нет сигнала"],["off","Выключено"],["license","Лицензия превышена"]];
const STATUS_FILTERS_EN=[["run","Running"],["nosignal","No signal"],["off","Off"],["license","License exceeded"]];
const STATUS_FILTERS=[...STATUS_FILTERS_RU];
const tblFilt={cams:{},acfa:{}};
const DEVICE_CSV_SPEC=[["ip","IP-адрес"],["port","Порт"],["vendor","Производитель"],["model","Модель"],["user","Логин"],["pass","Пароль"],["identifier","ID"],["short","Короткое имя"],["name","Имя объекта"],["lat","Широта"],["lon","Долгота"],["azimuth","Азимут"],["archive","Имя архива"],["record","Режим записи"],["group","Папка"],["rtspUrl","Адрес RTSP"]];
const CSV_HEADER_TO_KEY=(()=>{const m={};DEVICE_CSV_SPEC.forEach(([k,l])=>{m[l.toLowerCase()]=k;m[k.toLowerCase()]=k});m["название"]="name";m["азимут"]="azimuth";m["тип строки"]="rowKind";m["импорт"]="importFlag";
  // Заголовки Axxon One: из справки («IP address, Port, …, Recording mode») и из журнала клиента («LANAddress,Port,…,BindingMode»)
  Object.assign(m,{"ip address":"ip",lanaddress:"ip",login:"user",password:"pass",displayid:"identifier","object name":"name",displayname:"name",latitude:"lat",longitude:"lon","archive name":"archive",archivename:"archive","recording mode":"record",bindingmode:"record"});
  return m})();
// Режим записи из файла: значения консоли и Axxon One («No», «Always», «On motion»), без учёта регистра
const CSV_RECORD_KEY={"нет":"none","всегда":"always","по движению":"motion","по детектору":"motion","по событию":"motion",none:"none",always:"always",motion:"motion",no:"none","on motion":"motion"};
function csvRecordKey(v){return CSV_RECORD_KEY[String(v||"").trim().toLowerCase()]||""}
const typeFilts=new Set(),searchFields=new Set(),treeTags=new Set(["ip"]);
// Что раскрыто при первом показе, задаёт старт (appReady): данные приходят с сервера
const open=new Set();
const treeMatchCache=new Map(),searchMatchCache=new Map();
// ── Опции: группы «Рабочее место» и «Домен», значения по доменам, лицензии ──
// ЗАГЛУШКА до ответа на запросы API (api/requests/2026-11-06-094022Z-…, 2026-11-06-135941Z-…). В контракте 0.2.0 опции общие на систему (GET /settings, 9 значений), а лицензии — без
// домена (GET /licenses). Опции домена по доменам, новые опции по образцу Axxon One и лицензии по доменам живут
// здесь, в памяти страницы, до ответа на запрос api/requests/2026-11-06-094022Z-mockup-domain-licenses-request.md.
// Опции из контракта — свойства домена (dp, профили vms.domain.*/1, PATCH /units/{uid}) и политика входа (pol, PATCH
// /access/policy, одна на систему). Устаревший /settings консоль не вызывает (запрос владельца 151202Z, п. 5).
// Опции рабочего места — в localStorage этого браузера: API им не нужен.
const OPT_GROUPS=[{id:"ws",n:"Рабочее место",sub:"Только этот браузер"},{id:"dom",n:"Домен",sub:"Все серверы домена"},{id:"lic",n:"Лицензии",sub:""}];
const sysOptsRU=[
  {id:"region",g:"ws",n:"Язык и формат",i:"sun-moon"},{id:"session",g:"ws",n:"Выход из системы",i:"user",kw:"выйти бездействие"},
  {id:"audio",g:"ws",n:"Звук",i:"mic",kw:"микрофон"},
  {id:"keep",g:"dom",n:"Хранение данных",i:"database"},{id:"alarm",g:"dom",n:"Обработка тревог",i:"siren"},{id:"ptz",g:"dom",n:"Управление PTZ",i:"move"},
  {id:"sec",g:"dom",n:"Безопасность",i:"shield-check"},{id:"ntp",g:"dom",n:"Время",i:"clock"},{id:"cloud",g:"dom",n:"AxxonNet",i:"cloud",kw:"облако токен прокси подключить домен"},
  {id:"export",g:"dom",n:"Шаблон экспорта",i:"file-text",kw:"pdf водяной знак"},
  {id:"mail",g:"dom",n:"Уведомления",i:"mail"},{id:"maps",g:"dom",n:"Карты",i:"layout-grid"},
  {id:"lic",g:"lic",n:"Лицензии",i:"id-card"}];
const sysOptsEN=[
  {id:"region",g:"ws",n:"Language and format",i:"sun-moon"},{id:"session",g:"ws",n:"Logout",i:"user",kw:"inactivity"},
  {id:"audio",g:"ws",n:"Sound",i:"mic",kw:"microphone"},
  {id:"keep",g:"dom",n:"Data retention",i:"database"},{id:"alarm",g:"dom",n:"Alarm handling",i:"siren"},{id:"ptz",g:"dom",n:"PTZ control",i:"move"},
  {id:"sec",g:"dom",n:"Security",i:"shield-check"},{id:"ntp",g:"dom",n:"Time",i:"clock"},{id:"cloud",g:"dom",n:"AxxonNet",i:"cloud",kw:"cloud token proxy connect domain"},
  {id:"export",g:"dom",n:"Export template",i:"file-text",kw:"pdf watermark"},
  {id:"mail",g:"dom",n:"Notifications",i:"mail"},{id:"maps",g:"dom",n:"Maps",i:"layout-grid"},
  {id:"lic",g:"lic",n:"Licenses",i:"id-card"}];
const sysOpts=sysOptsRU.map(o=>({...o}));
const logCatsRU=[{id:"all",n:"Все события"},{id:"audit",n:"Аудит"},{id:"alarm",n:"Тревоги"},{id:"info",n:"Информация"},{id:"ops",n:"Операции"}];
const logCatsEN=[{id:"all",n:"All events"},{id:"audit",n:"Audit"},{id:"alarm",n:"Alarms"},{id:"info",n:"Information"},{id:"ops",n:"Operations"}];
const logCats=logCatsRU.map(c=>({...c}));
function syncLocalePack(){
  const en=uiLang==="en";
  Object.assign(LB,en?LB_EN:LB_RU);
  Object.assign(SLICE,en?SLICE_EN:SLICE_RU);
  Object.assign(SLICE_SW,en?SLICE_SW_EN:SLICE_SW_RU);
  Object.assign(GROUP,en?GROUP_EN:GROUP_RU);
  Object.assign(GROUP_HINT,en?GROUP_HINT_EN:GROUP_HINT_RU);
  Object.assign(TVIEW,en?TVIEW_EN:TVIEW_RU);
  Object.assign(TVIEW_SW,en?TVIEW_SW_EN:TVIEW_SW_RU);
  Object.assign(SVIEW,en?SVIEW_EN:SVIEW_RU);
  Object.assign(SVIEW_SW,en?SVIEW_SW_EN:SVIEW_SW_RU);
  STATUS_FILTERS.length=0;(en?STATUS_FILTERS_EN:STATUS_FILTERS_RU).forEach(x=>STATUS_FILTERS.push(x));
  sysOpts.forEach(o=>{o.n=((en?sysOptsEN:sysOptsRU).find(x=>x.id===o.id)||o).n});
  logCats.forEach((c,i)=>{c.n=(en?logCatsEN:logCatsRU)[i].n;});
}
function setUiLang(v){
  uiLang=v==="en"?"en":"ru";
  document.documentElement.lang=uiLang;
  const sel=document.getElementById("langSel");if(sel)sel.value=uiLang;
  syncLocalePack();
  applyStaticUi();
  planHeadSync();
  toast(uiLang==="en"?"Язык: English":"Язык: Русский");
  _lastApp=null;
  paint();
  setD(dirty);
}

// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({group,setUiLang});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {API,can,domains,handOf,KINDS,LIM,textOf} from "./data-kinds.js";
import {appSectionOf} from "./system-model.js";
import {path} from "./automation-server.js";
import {escHtml,setD,toast} from "./nav-toasts.js";
import {renderTree,renderTreeSoon,revealAtSet,setSlice,treeBr,treeLayout,treeLoad} from "./tree.js";
import {revealSel} from "./tree-nav.js";
import {ws} from "./journal.js";
import {planHeadSync} from "./device-plan.js";
import {paint} from "./paint.js";
import {promptsMount} from "./assistant.js";
export {_lastApp,_lastAppSet,afterPress,app,applyStaticUi,APPS_LIST,appSet,ASIDE_MIN,asideW,asideWidthClamp,
  asideWidthDefault,BULK_NAME_TEMPLATES,CHEV_BTN,CHEV_TREE,CSV_HEADER_TO_KEY,CSV_RECORD_KEY,csvRecordKey,
  defaultDevViewMode,DET_SRV_KINDS,detSel,detSelSet,detSrvObj,DEV_VIEW_MODES,DEVICE_CATALOG,DEVICE_CSV_SPEC,
  DEVICE_MODELS,DEVICE_STATUS_LABELS,deviceSearchInterval,deviceSearchIntervalSet,deviceSearchTimer,
  deviceSearchTimerSet,dirty,dirtySet,domainFilter,domainFilterSet,domainPop,domainPopSet,FIELD_LABELS,filtPop,
  filtPopSet,GROUP,group,GROUP_EN,GROUP_HINT,GROUP_HINT_EN,GROUP_HINT_RU,GROUP_LAYOUT,GROUP_RU,groupBy,i18n,IC,ic,
  IC_NOSIG_BADGE,IC_OVERLAY_R,IC_RULETMP_BADGE,icmMade,icmSheet,iconizeWarn,ict,IPSUB,isDefaultDeviceName,isLaySlice,
  kindsViewHas,layBranch,layElsewhere,layExpand,layMiss,layNode,layNodes,LAYOUT_PROFILE,layoutBase,layoutDeclared,
  LAYOUTS_BASE,layoutsApply,layoutsHave,layPlace,layReach,layUp,LB,LB_EN,LB_RU,LISTEN_Q,listenRun,locName,logCats,
  logCatsEN,logCatsRU,logFilt,logFiltSet,LU,lu,normSlice,ON_FN,onEv,onEvParse,onFn,onListen,onReg,onStart,open,
  OPT_GROUPS,pressDown,pressLater,pressUp,profileDeclared,recent,recentSet,role,roleSet,rule,ruleSet,ruleTab,
  ruleTabSet,SEARCH_FIELDS,SEARCH_FIELDS_BASE,searchFields,searchMatchCache,sel,selFolder,selFolderSet,selOver,
  selOverSet,selSet,selWhere,setAsideWidth,setGroupAll,setUiLang,SLICE,slice,SLICE_ALIAS,SLICE_EN,SLICE_GROUPS,
  SLICE_IC,SLICE_LAYOUTS,SLICE_RU,SLICE_SW,SLICE_SW_EN,SLICE_SW_RU,SLICE_VIEW,sliceGroups,sliceGroupsOf,sliceIcon,
  sliceLabel,sliceLayoutOf,sliceSet,slicesFor,sliceShown,slicesSig,SRV_SVC_TYPES,STAR_OFF,STAR_ON,START_FNS,startDone,
  startRun,STATUS_FILTERS,STATUS_FILTERS_EN,STATUS_FILTERS_RU,statusFilts,strictIdSearch,strictIdSearchSet,svgIc,
  SVIEW,sview,SVIEW_EN,SVIEW_RU,SVIEW_SW,SVIEW_SW_EN,SVIEW_SW_RU,sviewSet,syncLocalePack,syncViews,SYS,sys,sysOpts,
  sysOptsEN,sysOptsRU,sysSet,tab,tabSet,tblFilt,TF_ACFA,TF_CAM,TF_SVC,TREE_LAYOUTS,TREE_TAG_ORDER,treeAnchor,
  treeAnchorSet,treeMatchCache,treeQ,treeQSet,treeRenameField,treeRenameFieldSet,treeRenameId,treeRenameIdSet,treeSel,
  treeSelVer,treeTags,TVIEW,tview,TVIEW_EN,TVIEW_RU,TVIEW_SW,TVIEW_SW_EN,TVIEW_SW_RU,tviewSet,TW_OPEN,TW_SHUT,
  TYPE_FILTERS,TYPE_FILTERS_BASE,TYPE_PAUSE_MS,TYPE_WINDOWS,typeAtPause,typeDrop,typeFilts,typeFlush,typeFlushAll,
  typeFocused,typeLater,typeLive,typePending,typesExpanded,typesExpandedSet,typeWait,uiLang,uiLangSet,WARN_IC,WIZ,
  WIZ_KIND_TEXT};
