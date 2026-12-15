// ── Данные с сервера ───────────────────────────────────────────────────────
// Своих данных у интерфейса нет: при старте он читает их через API
// (api/client.js) и раскладывает в структуры, по которым рисует, — это кэш
// прочитанного. Кэш меняется только ответом сервера или событием потока,
// никогда до ответа. С ?api=https://… тот же интерфейс работает с настоящим
// бэкендом, с ?latency=300 — с задержкой, как по медленной сети, с
// ?fixture=one-domain — встроенный сервер с набором профиля: системой, которая
// умеет только часть контракта. В сборке для консоли VMS (tools/build_webui.py)
// адрес API — в разметке: <meta name="consolem-api" content="api">, относительно
// адреса страницы; вход — <meta name="consolem-login" content="../">.
const pageMeta=name=>document.querySelector(`meta[name="${name}"]`)?.content||"";
// 401 — сессии нет: на страницу входа консоли (один раз, остальные ответы уже не важны).
// Без адреса входа (стенд с ?api=) — тостом
let apiLoggedOut=false;
function apiLoggedOutSet(v){return apiLoggedOut=v}
function apiUnauthorized(){
  if(apiLoggedOut)return;apiLoggedOut=true;
  const login=pageMeta("consolem-login");
  if(login)location.assign(new URL(login,location.href).href);
  else setTimeout(()=>toast(i18n("Сессия истекла — войдите снова")),0);
}
// Бэкенд запускается (запрос ngp 174500Z): клиент сам повторяет чтение после 503 с Retry-After, страница пишет, сколько ждать.
// Уведомление одно: новое число заменяет прежнее
function apiStarting(sec){
  const head=i18n("Бэкенд запускается, повторяем через");
  toastList.filter(t=>t.text.startsWith(head)).forEach(toastDrop);
  toast(`${head} ${sec} ${i18n("с")}`);
}
// Часть источников не ответила (запрос w2c 110522Z, контракт 0.65.0): ответ списка объектов или дерева с unavailable — не
// ошибка. Плашка над деревом стоит, пока чтения приходят с пометкой; чтение без неё плашку снимает. Перечень — по кнопке
let partGone=null,partOpen=false;
const PART_WHAT={server:"Сервер",cluster:"Кластер",domain:"Домен",volume:"Том",archive:"Архив"};
function apiPartial(gone){
  const key=g=>JSON.stringify(g||null);
  if(key(gone)===key(partGone))return;
  partGone=gone;if(!gone)partOpen=false;
  partNotePaint();
}
function partNoteWords(g){
  const n=find(g.id)?.n;
  return`${PART_WHAT[g.what]?i18n(PART_WHAT[g.what]):g.what} «${n?locName(n):g.id}»${g.reason?`: ${g.reason}`:""}`;
}
function partNoteHtml(){
  // Скрытая заготовка — без классов предупреждения: .bk-warn на странице значит «есть предупреждение» (tests/ui-start.js)
  if(!partGone)return`<div class="part-note" id="partNote" hidden></div>`;
  return`<div class="nt bk-warn part-note" id="partNote" role="status">${lu("triangle-alert")}
    <div class="part-head"><span>${i18n("Не все источники ответили. Список может быть неполным.")}</span>
    <button type="button" class="lk" data-part-more aria-expanded="${partOpen}" ${onEv("click",["partNoteToggle"])}>${i18n(partOpen?"Скрыть":"Что не ответило")}</button></div>
    ${partOpen?`<ul class="part-list">${partGone.map(g=>`<li data-part-row>${escHtml(partNoteWords(g))}</li>`).join("")}</ul>`:""}
  </div>`;
}
function partNotePaint(){
  const el=document.getElementById("partNote");
  if(el)el.outerHTML=partNoteHtml();
  // Пометка карточки — на месте, без перерисовки формы; разметка #main уже не та, что запомнил paintMain
  const c=document.getElementById("partCard");
  if(c){const h=partCardHtml(find(c.dataset.for)?.n);if(c.outerHTML!==h){c.outerHTML=h;mainSeen.html=null}}
}
// Пометка в карточке и над таблицей (запрос w2c 083741Z, п. 4). Источник объекта не ответил: названа подсистема его вида
// (origin.subsystem), он сам или то, в чём он лежит
function partGoneOf(n){
  if(!partGone||!n)return false;
  const sub=KINDS.get(nodeKind(n))?.origin?.subsystem,ids=new Set(path(n.id).map(x=>x.id).concat(n.id));
  return partGone.some(g=>g.id===sub||ids.has(g.id));
}
function partCardHtml(n){
  const id=escHtml(n?.id||"");
  if(!partGoneOf(n))return`<div id="partCard" data-for="${id}" hidden></div>`;
  return`<div class="nt bk-warn" id="partCard" data-for="${id}" role="status">${lu("triangle-alert")} ${i18n("Источник объекта не ответил. Данные могут быть неполными.")}</div>`;
}
// Над таблицей — по её чтению, а не по последнему чтению страницы: дерево могли перечитать уже без пометки
function partTableHtml(gone){return gone?`<div class="nt bk-warn" data-part-table role="status">${lu("triangle-alert")} ${i18n("Не все источники ответили. Список может быть неполным.")}</div>`:""}
function partNoteToggle(){partOpen=!partOpen;partNotePaint()}
const API=(()=>{
  const q=new URLSearchParams(location.search),latency=+q.get("latency")||0;
  // Учебный режим (раздел «Обучение») — всегда на встроенном сервере: настоящая система в нём не участвует.
  // Без сервера показа страница сюда не доходит (отказ показа в начале кода); проверка здесь — вторая, на случай правки выше
  const base=window.Tour?.demo?null:q.get("api")||pageMeta("consolem-api");
  if(window.Tour?.demo&&typeof ConsolemServer==="undefined")throw new Error("Учебный режим: нет сервера показа");
  if(base)return ConsolemApi.create({baseUrl:base,latency,onUnauthorized:apiUnauthorized,onStarting:apiStarting,onPartial:apiPartial});
  const all=window.CONSOLEM_FIXTURES||{demo:window.CONSOLEM_FIXTURE};
  // ?drop=op1,op2 — система, которая не объявила эти операции: так проверяется запуск без необязательного
  const drop=new Set((q.get("drop")||"").split(",").filter(Boolean));
  const fx=all[q.get("fixture")]||all.demo;
  const fixture=drop.size?JSON.parse(JSON.stringify(fx)):fx;
  if(drop.size){const c=fixture.reference.capabilities;c.operations=c.operations.filter(o=>!drop.has(o))}
  // learn — каталог обучения этой страницы: по нему заглушка ассистента отвечает учебными ссылками (answer.learn)
  return ConsolemApi.create({server:ConsolemServer.create({fixture,fixtures:all,openapi:window.CONSOLEM_OPENAPI,learn:()=>window.Tour?.catalog?.()||null}),latency,onStarting:apiStarting,onPartial:apiPartial});
})();
// Что умеет система — GET /reference → capabilities. Неподдержанное интерфейс
// не показывает: пункты меню и кнопки — по can(), разметка с data-needs —
// скрыта стилем (capsApply). needs: operationId, "type:<вид>", "feature:<код>".
const CAPS={operations:new Set(),deviceTypes:new Set(),features:new Set(),found:new Set(),units:new Set(),writable:{}};
const ACS_TYPES=new Set(["acfa","acfa_sensor","acfa_lock","acfa_fence"]);
// Может ли оператор завести вид. Вид из foundDeviceTypes находит сервер; единицу из unitTypes — только в СКУД
// parentKind — вид родителя, под которым создают: вид, который находит сервер, оператор заводит под родителем из createParents
// (динамик сервера — под сервером; у камеры и IP-сервера динамик находит сервер)
function canAdd(type,inAcs,parentKind){
  const t=wizKind(type);
  // Мастер создания — только при операции createUnits (запрос 195811Z, п. 1)
  if(!can("type:"+t)||!can("createUnits"))return false;
  return!CAPS.found.has(t)||(CAPS.units.has(t)&&!!inAcs)||(!!parentKind&&kindCan(t,"create")&&(KINDS.get(t)?.createParents||[]).includes(parentKind));
}
// Правится ли поле записи: capabilities.writableFields; у выведенного ipsrv — ничего. Без операции patchUnit не
// правится ничего: возможности вида и схема говорят, что система умеет в принципе, а operations — что сервер умеет сейчас
// (запрос 195811Z, п. 1)
function canWrite(n,field){
  if(!n||n.derived||!can("patchUnit"))return false;
  const w=n.writableFields||CAPS.writable[n.type];
  return!w||w.includes(field);
}
function isUnitNode(n){return!!n&&CAPS.units.has(n.type)&&(!CAPS.found.has(n.type)||typeIn(find(n.id)?.p,ACS_TYPES))}
// Находки сервера и выведенный ipsrv не удаляются; единицу СКУД заводит и снимает оператор
// Удаление объекта из дерева, карточки и выборки идёт отложенно, одним запросом POST /objects/delete (unitsDelete):
// без операции deleteObjects — по одному, DELETE /units/{uid} (запрос w2c 083741Z, п. 2); нет и deleteUnit — «Удалить» нет
// (запрос 195811Z, п. 1). Хранилище, том, папка и домен удаляются
// DELETE /units/{uid} — их проверяет canDeleteKind по deleteUnit
function canDeleteAny(){return can("deleteObjects")||can("deleteUnit")}
function canDeleteNode(n){
  if(!canDeleteAny())return false;
  if(isSchemaNode(n))return!n.derived&&kindCan(nodeKind(n),"delete");
  return!!n&&!n.derived&&(!CAPS.found.has(n.type)||isUnitNode(n));
}
// В папках — камеры, регистраторы с записью, источники, СКУД; не входы, не выходы, не единицы
function inFolders(n){return!!n&&!n.derived&&!CAPS.found.has(n.type)&&!CAPS.units.has(n.type)}
// Поле карточки: правится или только для чтения
// Поле объекта по имени свойства k: метка правила 2 версии профиля (pfw) — у всех таких полей сразу
function devFld(n,l,k,v,tp){return pfw(n,k,canWrite(n,k)?fld(l,v,tp):fldRo(l,v))}
// let с сеттером: инструмент скорости (tools/check_perf.mjs, «поиск: Enter — сразу») подменяет её на время шага (решение Э6)
let can=function(need){
  if(need.startsWith("type:"))return CAPS.deviceTypes.has(need.slice(5));
  if(need.startsWith("feature:"))return CAPS.features.has(need.slice(8));
  return CAPS.operations.has(need);
};
function canSet(f){return can=f}
// Последний справочник GET /reference: списки, которые пришли из описаний видов, перечитываются по нему и после GET /kinds
let REF_LAST=null;
async function capsLoad(){
  const ref=await API.get("/reference"),c=ref.capabilities;
  REF_LAST=ref;
  // Предел меньше 1 — не предел: выбор делят на части по selectMax, и при 0 цикл не кончится (запрос w2c 083741Z, п. 5)
  Object.entries(ref.limits||{}).forEach(([k,v])=>{if(!(k in LIM)||v>=1)LIM[k]=v});
  autoRef(ref);
  accRefApply(ref.access);
  CAPS.operations=new Set(c.operations);CAPS.features=new Set(c.features);
  CAPS_SECTIONSSet(Array.isArray(c.sections)?c.sections:null);
  // Системе без /kinds остаются виды устройств справочника; с /kinds каталоги — из описаний видов (kindsApply)
  refDeviceTypes=c.deviceTypes?new Set(c.deviceTypes):null;refWritable=c.writableFields||null;
  CAPS.deviceTypes=new Set(c.deviceTypes||[]);CAPS.found=new Set(c.foundDeviceTypes||[]);CAPS.units=new Set(c.unitTypes||[]);CAPS.writable=c.writableFields||{};
  expRefReset();
  await kindsLoad();
  capsApply();
}
function capsApply(){
  // Мастер добавления: только виды устройств системы («ipsrv-nvr» — вид ipsrv). С /kinds — что вид объявил в
  // x-ui-category {group, view, subtype}: группа мастера, срез и подвид; подписи и пояснения групп — экрана
  if(KINDS.size){
    const offer={};
    const view={};
    KINDS.forEach((k,kind)=>(k["x-ui-category"]||[]).forEach(c=>{(offer[c.group]||(offer[c.group]=[])).push(c.subtype?`${kind}-${c.subtype}`:kind);view[c.group]=view[c.group]||c.view}));
    // Группа, которой в мастере нет (пульты): сервер объявил её сам — консоль заводит свою группу, подпись — labelPlural вида
    Object.keys(offer).filter(g=>!WIZ[g]&&view[g]).forEach(g=>{
      const k=KINDS.get(wizKind(offer[g][0]));
      WIZ[g]={view:view[g],label:textOf(k?.labelPlural)||kindText(wizKind(offer[g][0])),types:[]};
    });
    Object.keys(WIZ).forEach(g=>{
      const want=offer[g]||[];
      WIZ[g].types=WIZ[g].types.filter(t=>want.includes(t[0]));
      want.filter(code=>!WIZ[g].types.some(t=>t[0]===code)).forEach(code=>WIZ[g].types.push([code,WIZ_KIND_TEXT[code]?.[0]||kindText(wizKind(code)),WIZ_KIND_TEXT[code]?.[1]||""]));
    });
  }
  // Служба заводится у сервера: вид, который создают под сервером (динамик сервера), берёт его родителем
  Object.keys(WIZ).forEach(k=>{WIZ[k].types=WIZ[k].types.filter(t=>canAdd(t[0],k==="acfa",WIZ[k].view==="sys"?"server":null));if(!WIZ[k].types.length)delete WIZ[k]});
  sysOptsApply();
  const spec=window.CONSOLEM_OPENAPI,needs=[];
  if(spec)Object.values(spec.paths).forEach(item=>Object.values(item).forEach(o=>{if(o&&o.operationId&&!can(o.operationId))needs.push(o.operationId)}));
  // Команды вида без объекта: кнопка видна, если вид её объявил (scope ∋ kind) и система исполняет runKindAction
  [["server","probe"]].forEach(([k,a])=>{if(!kindActionOn(k,a))needs.push(`kind:${k}/${a}`)});
  // Завести и удалить объект вида — по возможности вида (kind:<вид>/create, kind:<вид>/delete)
  ["domain","volume","archive","server"].forEach(k=>{if(!canCreateKind(k))needs.push(`kind:${k}/create`);if(!canDeleteKind(k))needs.push(`kind:${k}/delete`)});
  ["serverRoles","serverNetwork","archiveEncryption","assist","accessCatalogs","accessSupervision","accessLoginSchedule","accessSessions","accessDepth","accessRestrictions","accessUserRights"].forEach(f=>{if(!can("feature:"+f))needs.push("feature:"+f)});
  const st=document.createElement("style");st.id="capsStyle";
  st.textContent=needs.map(n=>`[data-needs~="${n}"]{display:none!important}`).join("\n");
  document.head.appendChild(st);
}
// ── Виды объектов: GET /kinds ──────────────────────────────────────────────
// Каталоги «Оборудования» — подписи видов, значки, кто под кем создаётся, кого находит сервер, что правится, поля поиска
// и чипы фильтра — приходят описаниями видов (UnitKind), а не таблицами интерфейса. Ручной экран (карточка камеры,
// хранилища, сервера…) выбирается по профилю вида (screenFor, ступени — у SCREEN_OF_PROFILE); вид с кодом экрана, но без
// его профиля, получает форму по схеме вида (schemaFormHtml), тип его узла — код вида. Описания перечитываются по kinds.changed и после stream.reset — с If-None-Match.
const KINDS=new Map();
let kindsEtag=null;
// Подпись с сервера — Text {key,text,lang}: сначала ключ в словаре интерфейса, затем text (у словаря на русском — i18n)
const TEXT_KEYS={};
function textOf(t){
  if(t==null)return"";
  if(typeof t==="string")return i18n(t);
  const k=t.key&&TEXT_KEYS[t.key];
  if(k)return k[uiLang]||k.ru||t.text||"";
  return i18n(t.text||t.key||"");
}
// Экран вида — по трём ступеням (screenFor). Ступень 1 — своя страница подсистемы (screenPageStep; тело заменит часть 05,
// до неё вид с setupUi получает форму по схеме). Ступень 2 — ручной экран по профилю вида (handScreenOf): первый ключ
// SCREEN_OF_PROFILE по порядку таблицы (не по порядку implements), который вид объявил. Профиль сравнивается точно, со
// старшей версией: незнакомая vms.camera/2 не совпадает ни с одним ключом. Значение — экран; массив — неоднозначный
// профиль (vms.acs/1 у четырёх экранов СКУД): экран — код вида, если он в массиве, иначе профиль пропускается. Профиль
// не подошёл — по коду только экраны без своего профиля (CODE_SCREENS). Описания вида нет (listKinds не объявлен, /kinds
// не прочитан, событие потока раньше /kinds) — экран по коду, как прежде. Ступень 3 — форма по схеме вида
// Область системы и папка — профили механизма core.domain/1 и core.folder/1 (контракт 0.28.0) идут первыми; vms.domain/1
// и vms.folder/1 сняты в контракте 0.32.0
const SCREEN_OF_PROFILE={"core.domain/1":"domain","core.folder/1":"folder","vms.server/1":"server","vms.archive/1":"archive","vms.volume/1":"vol",
  "vms.camera/1":"camera","vms.detector/1":"det","vms.stream/1":"stream","vms.pos/1":"eventsrc","vms.edge/1":"storage",
  "vms.acs/1":["acfa","acfa_sensor","acfa_lock","acfa_fence"],"vms.talk/1":"spk","vms.input/1":"kbd"};
// Экраны без своего профиля в контракте: регистратор, канал, микрофон, датчик, реле, экспорт, почта, SMS — только по коду
const CODE_SCREENS=new Set(["ipsrv","channel","mic","sensor","relay","export","email","sms"]);
// Экраны, написанные руками: экраны без профиля и все экраны SCREEN_OF_PROFILE
const HAND_SCREENS=new Set([...CODE_SCREENS,...Object.values(SCREEN_OF_PROFILE).flat()]);
// Профили, которые знает интерфейс: профили экранов и вторичные (живое видео, PTZ, шкала, веб-сервер, поддетектор)
const PROFILES_KNOWN=new Set([...Object.keys(SCREEN_OF_PROFILE),"vms.live/1","vms.ptz/1","vms.timeline/1","vms.webserver/1","vms.subdetector/1"]);
// Инфраструктура: у неё свои списки в кэше (домены, серверы, папки, хранилища, тома); потоки — внутри камеры
const INFRA_SCREENS=new Set(["domain","server","folder","archive","vol","stream"]);
// Ступень 1: "page" — своя страница подсистемы (setupUi.mode: iframe, знакомая версия протокола, вид в setupUi.kinds),
// null — дальше ступени 2 и 3. mode: tab — не страница: ссылка «Страница плагина» в форме по схеме
let screenPageStep=function(kind){const su=KINDS.get(kind)?.setupUi;return su&&su.mode==="iframe"&&(su.protocol||"setup/1")===SUI_PROTO&&(!su.kinds||su.kinds.includes(kind))?"page":null};
function screenPageStepSet(f){return screenPageStep=f}
// Ступень 2: ручной экран вида или null
function handScreenOf(kind){
  const k=KINDS.get(kind);
  if(!k){
    // Описания нет (или ещё не прочитано): хранилище и том узнаются по коду — это старые записи потока, не каталог
    if(String(kind).startsWith("archive."))return"archive";
    if(kind==="volume")return"vol";
    return HAND_SCREENS.has(kind)?kind:null;
  }
  const im=k.implements||[];
  for(const[p,t]of Object.entries(SCREEN_OF_PROFILE)){
    if(!im.includes(p))continue;
    if(!Array.isArray(t))return t;
    if(t.includes(kind))return kind;
  }
  return CODE_SCREENS.has(kind)?kind:null;
}
function screenFor(kind){
  const st=screenPageStep(kind);
  if(st)return st;
  const t=handScreenOf(kind);
  return t?"hand:"+t:"schema";
}
// Экран узла: ступень 1 тип узла не меняет — у вида с ручным экраном и страницей узел остаётся ручным (вкладка «Доступ»)
function handScreen(kind){return screenPageStep(kind)==="schema"?null:handScreenOf(kind)}
// Тип узла: ручной экран, иначе код вида
function screenType(kind){return handScreen(kind)||kind}
// Обратно: виды, которым достался этот экран (камера — все виды с профилем vms.camera/1, а не код camera).
// Отбор GET /units?kind= по экрану — этими видами; описаний нет — код экрана как есть (прежний путь)
function kindsOfScreen(t){
  // По ручному экрану, а не по типу узла: код camera без vms.camera/1 — форма по схеме, а не вид экрана камеры
  const ks=[...KINDS.keys()].filter(k=>handScreen(k)===t);
  return ks.length?ks:[t];
}
// Код мастера → вид: «ipsrv-nvr» — вид ipsrv с подвидом nvr из x-ui-category. Отрезается только объявленный подвид:
// дефис в коде вида законен. Без описаний видов — подвиды мастера экрана (прежний путь)
function wizKind(code){
  code=String(code);
  if(KINDS.has(code))return code;
  for(const[kind,k]of KINDS)if((k["x-ui-category"]||[]).some(c=>c.subtype&&`${kind}-${c.subtype}`===code))return kind;
  const i=code.indexOf("-");
  return i>0&&!KINDS.size?code.slice(0,i):code;
}
// Узел по схеме вида: ручного экрана у вида нет
function isSchemaKind(kind){return!handScreen(kind)}
function isSchemaNode(n){return!!n&&!!n._schema}
// Код вида узла кэша: у ручных экранов тип узла — имя экрана
function nodeKind(n){
  if(!n)return null;
  if(n._kind)return n._kind;
  if(n.type==="archive")return n.kind?"archive."+n.kind:null;
  if(n.type==="vol")return"volume";
  return n.type;
}
function kindCan(kind,cap){return(KINDS.get(kind)?.capabilities||[]).includes(cap)}
// Подпись вида: словарь экрана (LB) — виду с кодом экрана, виду без описания и хранилищу (archive.*); вид плагина на
// ручном экране и вид формы по схеме — label из /kinds; иначе код
function kindText(kind){
  const t=handScreen(kind);
  if(t&&LB[t]&&(kind===t||!KINDS.has(kind)||t==="archive"))return i18n(LB[t]);
  return KINDS.has(kind)?textOf(KINDS.get(kind).label):String(kind);
}
// Поле схемы вида: подпись x-label, иначе имя
function propLabel(p,name){return p&&p["x-label"]?textOf(p["x-label"]):name}
function kindProps(kind){return KINDS.get(kind)?.schema?.properties||{}}
// Схема вида узла: вид плагина на ручном экране читает свою схему, а не схему вида с кодом экрана
function nodeProps(n){return kindProps(nodeKind(n))}
// Виды, которые объявили профиль (implements); описаний нет — пусто
function profileKinds(id){return[...KINDS.keys()].filter(k=>(KINDS.get(k).implements||[]).includes(id))}
// Узел ручного экрана с кодом code. Узел формы по схеме, у которого код вида совпал с кодом ручного экрана (server без
// vms.server/1, acfa_lock без vms.acs/1, вид со своей страницей), — не узел этого экрана: он ведёт себя как узел любого
// другого вида без ручного экрана
function handOf(n,code){return!!n&&n.type===code&&!(n._schema&&HAND_SCREENS.has(code))}
function handCam(n){return handOf(n,"camera")}
// Тип узла в списке типов (массив или Set); код ручного экрана — только у узла этого экрана (handOf)
function typeIn(n,list){return!!n&&(list.has?list.has(n.type):list.includes(n.type))&&handOf(n,n.type)}
// ── Карточки профилей: точка регистрации (cardRegister) ──
// Карточка профиля — файл cards/<имя>.js (docs/split-plan.md, раздел 5). Экран остаётся в ядре (SCREEN_OF_PROFILE): тип узла,
// правила, проигрыватель, мастер видят объект, есть карточка или нет. Карточка рисует карточку объекта и отвечает ядру на
// вопросы его мест — ядро зовёт её только через эти функции. Ключи — места ядра, а не устройство профиля:
//   screen — экран ядра или массив экранов (один профиль — несколько экранов, как vms.acs/1: контроллер, датчик, замок,
//   шлейф; каждый экран получает ту же регистрацию); tabs(n) — вкладки; form(n,tab) — карточка объекта целиком; base(n,tab) — тело вкладки в formBase;
//   text.diff(n,prop,from,to,p) → {label,fromT,toT} — строка плана для свойства; check.begin/err/end — проверка правки сервером;
//   plan.rows/commit/restore/leave/callOf/callRun/streams/dirty/sendOff — план и черновик; plan.block(n) → причина, почему
//   правку объекта нельзя применить ("" — можно); plan.note(n,d) → разметка заметки под таблицей плана; plan.item(n,r) → шаг
//   операции для строки плана или null (строку собирает ядро); ops.<группа> — копирование настроек;
//   acts.ctx(n,act,items) — пункты правого клика; frame.sync/stop — живой кадр; drv.after(n,group,fs) — что под группой
//   параметров драйвера; has.<что>(n) — есть ли у объекта возможность.
// Кого ядро зовёт:
//   - только карточку узла (cardFn, cardOp, cardHas — по экрану n.type): tabs, form, base, text, check, ops, acts, drv, has,
//     plan.streams, plan.dirty, plan.sendOff, plan.block, plan.item;
//   - все зарегистрированные карточки подряд (cardFns), для любого узла: plan.rows(n,out), plan.commit(id), plan.restore(id),
//     plan.leave(id), plan.callOf(r), plan.note(n,d), frame.sync(), frame.stop(). Такая функция сама проверяет, что узел, id
//     или строка плана — её: чужой узел — ничего не делает (plan.rows не пишет строк, plan.callOf — ложь, plan.note — "",
//     хотя в плане объекта бывают строки других объектов: камеры на вкладке «Устройства» сервера); frame.* трогает только свою
//     разметку и своё состояние — их нет, ничего не делает. plan.callRun ядро зовёт у той карточки, чей plan.callOf вернул истину.
//   Общая уборка черновика (открытые блоки, снимки драйвера и мест) — в ядре (cardDraftForget), а не в plan.restore: без
//   карточки она тоже нужна. Черновик своих блоков (веб-сервер и журнал сервера) карточка убирает в plan.restore.
// Экраны ядра поверх узла с карточкой рисует ядро, есть карточка или нет (cardCoreView): нераспределённый сервер, домен и
// сервер в срезе «Хранилища».
// Экраны, чью карточку объекта рисует карточка из cards/: без регистрации — базовая форма по схеме вида на unitProps (cardMissing)
const CARD_SCREENS=new Set(["camera","server","det","domain","ipsrv","archive","channel","export","email","sms","eventsrc","kbd","spk","vol","storage","acfa","acfa_sensor","acfa_lock","acfa_fence","mic","sensor","relay","folder"]);
const CARD_KEYS=new Set(["screen","tabs","form","base","text","check","plan","ops","acts","frame","drv","has"]);
const CARDS=new Map();   // экран → регистрация
const CARD_PROFILES=new Set();
function cardRegister(profile,spec){
  const bad=Object.keys(spec||{}).filter(k=>!CARD_KEYS.has(k));
  if(bad.length)throw new Error(`cardRegister ${profile}: незнакомые ключи ${bad.join(", ")}`);
  if(!spec.screen)throw new Error(`cardRegister ${profile}: нет screen`);
  const scr=[].concat(spec.screen);
  if(!scr.length||scr.some(s=>!s))throw new Error(`cardRegister ${profile}: нет screen`);
  const dup=CARD_PROFILES.has(profile)?scr[0]:scr.find(s=>CARDS.has(s));
  if(dup)throw new Error(`cardRegister ${profile}: профиль или экран ${dup} уже зарегистрирован`);
  CARD_PROFILES.add(profile);scr.forEach(s=>CARDS.set(s,spec));
}
function cardRegistered(screen){return CARDS.has(screen)}
function cardFor(n){return!n||isSchemaNode(n)?null:CARDS.get(n.type)||null}
function cardMissing(n){return!!n&&!isSchemaNode(n)&&CARD_SCREENS.has(n.type)&&!CARDS.has(n.type)}
// Нераспределённый сервер (домен ещё не принял его), домен и сервер в срезе «Хранилища» (таблица хранилищ места) — экраны ядра
function cardCoreView(n){return!!n&&(archScope(n)||handOf(n,"server")&&isUnallocated(n.id))}
// Функция карточки узла по пути «plan.rows» или null; у всех карточек — список
function cardFn(n,path){const [a,b]=path.split("."),c=cardFor(n),f=b?c?.[a]?.[b]:c?.[a];return typeof f==="function"?f:null}
function cardFns(path){const [a,b]=path.split(".");return[...CARDS.values()].map(c=>b?c[a]?.[b]:c[a]).filter(f=>typeof f==="function")}
function cardTabs(n){const f=cardFn(n,"tabs");return f?f(n):null}
function cardForm(n,t){const f=cardFn(n,"form");return f?f(n,t):null}
function cardText(n,prop,from,to,p){const f=cardFn(n,"text.diff");return f?f(n,prop,from,to,p)||null:null}
function cardOp(n,name){return cardFor(n)?.ops?.[name]||null}
function cardHas(n,what){const f=cardFn(n,"has."+what);return!!f&&!!f(n)}
// Строка плана — отдельный запрос карточки, а не шаг операции; запрос — у той карточки, что узнала строку
function cardCallOf(r){return cardFns("plan.callOf").some(f=>f(r))}
function cardCallRun(n,r){const c=[...CARDS.values()].find(c=>c.plan?.callOf?.(r));return c.plan.callRun(n,r)}
// Вид для нового объекта (POST /units): из видов того же ручного экрана — тот, что умеет create под таким родителем
// (createParents; null — корень; нет поля — вид создают только дочерней строкой нового родителя). Вид с кодом экрана — первым, если подходит; ни один не подошёл — сам код. Поддетектор
// ручного экрана не имеет: его виды — по профилю (CREATE_PROFILE)
const CREATE_PROFILE={subdet:"vms.subdetector/1"};
function kindToCreate(code,parentKind){
  const pk=parentKind??null,ok=k=>kindCan(k,"create")&&(KINDS.get(k).createParents||[]).includes(pk);
  const ks=CREATE_PROFILE[code]?[code,...profileKinds(CREATE_PROFILE[code])]:kindsLike(code);
  if(ks.includes(code)&&KINDS.has(code)&&ok(code))return code;
  return ks.find(k=>KINDS.has(k)&&ok(k))||code;
}
// Команду вида (scope ∋ kind) объявил хоть один вид экрана: опрос адресов у вида плагина с vms.server/1.
// screenActionKind — вид, которому консоль её шлёт: вид с кодом экрана — первым
function screenActionKind(code,action){const ks=kindsLike(code);return[code,...ks].find(k=>ks.includes(k)&&kindActionOn(k,action))||null}
function screenActionOn(code,action){return!!screenActionKind(code,action)}
async function kindsLoad(){
  if(!can("listKinds"))return false;
  const r=await API.raw("GET","/kinds",undefined,kindsEtag?{"If-None-Match":`"${kindsEtag}"`}:{});
  if(r.status===304)return false;
  if(r.status>=400)throw{status:r.status,problem:r.body};
  kindsEtag=String(r.headers.etag||"").replace(/^W\//,"").replace(/"/g,"")||null;
  KINDS.clear();(r.body.items||[]).forEach(k=>KINDS.set(k.kind,k));
  KIND_PROFILES.clear();(r.body.profiles||[]).forEach(p=>{if(p?.id)KIND_PROFILES.set(p.id,p)});
  profHideRefresh();
  kindsApply();
  kindsSlicesChanged=layoutsApply(r.body.layouts);
  return true;
}
// Описания видов поменялись (плагин поставили или обновили): каталоги заново, открытая карточка — перерисовкой.
// Черновик живёт в объекте кэша и снимке «до», описания вида в нём нет — он не теряется
let kindsBusy=null,kindsSlicesChanged=false;
function kindsChanged(){
  if(kindsBusy)return kindsBusy;
  kindsBusy=kindsLoad().then(async changed=>{
    if(!changed)return;
    // Сбой пересборки узлов не прячется: в консоль браузера, как сторож индекса
    const note=await kindsRescreen().catch(e=>{console.error("kindsRescreen",e);return null});
    treeMatchCache.clear();searchMatchCache.clear();
    // Сменились срезы (раскладку добавили, сняли или переименовали) — шапка дерева заново, вместе с деревом
    if(app==="hw"){if(kindsSlicesChanged){treeReset();aside()}else renderTreeSoon();gear()}
    // Уведомление — после чтения записи открытой карточки: иначе отказ этого чтения закрыл бы его своим
    if(note)(sel&&find(sel)?.n?._row?hwFull(sel).catch(e=>console.error("kindsChanged: hwFull",e)):Promise.resolve()).finally(()=>toast(note));
  }).catch(e=>console.error("kindsChanged: kindsLoad",e)).finally(()=>{kindsBusy=null});
  return kindsBusy;
}
// Описание вида сменило экран (профиль сняли или добавили): узлы кэша этого вида строятся заново строками перечня, полную
// запись консоль читает, когда карточку откроют. Открытую карточку консоль читает сразу. Её неприменённая правка
// переходит в черновик нового экрана по именам свойств схемы. Что новый экран не принимает (поле без свойства в схеме,
// папки, потоки) или что консоль не смогла перенести (запись не прочиталась), уведомление называет по полям.
// Возвращает текст уведомления или null
async function kindsRescreen(){
  const moved=[];
  walkAll(n=>{
    const kind=nodeKind(n);if(!kind||!KINDS.has(kind))return;
    const was=isSchemaNode(n)?null:n.type,want=handScreen(kind);
    // Инфраструктура (домен, сервер, папка, хранилище, том) пропускается в обе стороны нарочно: у неё свои списки в кэше,
    // и смена её экрана вступает в силу после перезагрузки страницы
    if(was===want||INFRA_SCREENS.has(was)||INFRA_SCREENS.has(want))return;
    moved.push([n,kind,want]);
  });
  if(!moved.length)return null;
  const open=app==="hw"&&moved.find(([n])=>n.id===sel);
  const carry=open&&cardDraft&&cardDraft.id===sel?draftCarry(open[0],open[1]):null;
  if(carry)cardRestore();
  moved.forEach(([n,kind,want])=>nodeRescreen(n,kind,want));
  hwIdxDrop();remakeAcfa();treeMatchCache.clear();searchMatchCache.clear();
  if(!open)return null;
  const n=await hwFull(open[0].id).catch(e=>{console.error("kindsRescreen: hwFull",e);return null});
  if(!carry)return null;
  if(!n)return rescreenNote(open[0],[...carry.carried,...carry.dropped],[],true);
  cardBaseSet({id:n.id,snap:cardClone(n),folders:cardFolders(n.id)});
  const hand=!isSchemaNode(n);
  Object.entries(carry.props).forEach(([f,v])=>{
    if(!hand)(n.props||(n.props={}))[f]=v;
    else if(f in DEV_FLD)(n._f||(n._f={}))[DEV_FLD[f]]=String(v);
    else n[DEV_KEY[f]||f]=v;
  });
  if("name" in carry)n.name=carry.name;
  if(carry.carried.length)setD(true);
  return rescreenNote(n,carry.dropped,carry.carried,false);
}
// Уведомление о смене экрана открытой карточки: какие поля консоль не перенесла и почему. Поля перенесли все — null
function rescreenNote(n,dropped,carried,unread){
  if(!dropped.length)return null;
  const q=x=>uiLang==="ru"?`«${x}»`:`“${x}”`;
  return`${i18n("Описание вида изменилось, поэтому консоль показывает")} ${q(locName(n))} ${i18n("другим экраном.")} `+
    (unread?`${i18n("Консоль не прочитала запись объекта.")} ${i18n("Консоль не перенесла изменения полей")} ${dropped.map(q).join(", ")}.`
      :`${i18n("Консоль не перенесла изменения полей")} ${dropped.map(q).join(", ")}, ${i18n("потому что на новом экране этих полей нет.")}`)+
    (carried.length?` ${i18n("Остальные изменения консоль перенесла.")}`:"");
}
// Узел на месте становится строкой перечня нового экрана: ссылки дерева, папок и выборки на него остаются
function nodeRescreen(n,kind,want){
  const f=find(n.id);
  const u={uid:n.id,kind,name:n.name,parentId:f?.p?.id||null,domainId:nodeDomainId(n),_brief:true,
    status:{link:n.online===false?"offline":"online"},properties:n.enabled===false?{enabled:false}:{}};
  const fresh=want?devNode(unitRec(rowTrim(u))):schemaNode(u);
  if(want&&kind!==want)fresh._kind=kind;
  const kids=n.devices,more=n._more,q=n._q;
  Object.keys(n).forEach(k=>delete n[k]);
  Object.assign(n,fresh,{_row:true});
  if(kids)n.devices=kids;
  if(more||(kids&&!kids.length&&fresh.devices))n._more=true;
  if(q)n._q=true;
}
// Неприменённая правка открытой карточки — по строкам плана (cardDiff), по именам свойств схемы вида kind:
// {name?, props:{свойство:значение}, carried:[подписи], dropped:[подписи]}. dropped — строки, которых нет среди свойств
// схемы (поле, папки, потоки, дочерние): их новый экран не примет
function draftCarry(n,kind){
  const ps=kindProps(kind),out={props:{},carried:[],dropped:[]};
  const put=(f,v,label)=>{
    if(f==="name"){out.name=v;out.carried.push(label);return}
    const p=f?ps[f]:null;
    if(!p||p.readOnly||v===undefined){out.dropped.push(label);return}
    if((p.type==="number"||p.type==="integer")&&typeof v==="string"&&v.trim()!==""&&!isNaN(+v))v=+v;
    if(p.enum&&!p.enum.includes(v)){out.dropped.push(label);return}
    out.props[f]=v;out.carried.push(label);
  };
  const api=k=>k==="name"?"name":DEV_API[k]||k;
  cardDiff().forEach(r=>{
    if(r.node!==n||r.add||r.folders)return out.dropped.push(r.label);
    if(r.schemaProp)return put(r.schemaProp,r.to,r.label);
    if(r.fld)return put(r.prop?api(r.prop):null,r.to,r.label);
    if(r.edit)return put(api(r.prop),r.to,r.label);
    if(r.key&&!["streams","props","xprops"].includes(r.key))return put(api(r.key),r.to,r.label);
    out.dropped.push(r.label);
  });
  out.dropped=[...new Set(out.dropped)];
  return out;
}
// Виды устройств из справочника: набор профиля (one-domain) пока несёт все виды, сужает их capabilities.deviceTypes, пока он есть
let refDeviceTypes=null;
// Что правится у вида: свойства схемы. Справочник (writableFields) сужает их, пока он есть: у встроенного хранилища схема
// вида несёт режим и объём ради карты камеры, а правятся они только у записи со своим writableFields
let refWritable=null;
// Что раньше отдавал справочник, а теперь — описания видов: виды хранилищ (UnitKind x-archive у видов vms.archive/1),
// типы хранения (перечень storage их схем), виды детектора (перечень detectorKind у видов vms.detector/1)
function kindsRefApply(){
  const arch=[...KINDS.values()].filter(k=>handScreen(k.kind)==="archive"&&k["x-archive"]);
  if(arch.length){
    refArchKindsSet(arch.map(k=>Object.assign({},k["x-archive"],{kind:String(k.kind).replace(/^archive\./,"")})));
    const st=[...new Set(arch.flatMap(k=>k.schema?.properties?.storage?.enum||[]))];
    if(st.length)refStorageSet(st);
  }
  const det=[...new Set([...KINDS.values()].filter(k=>(k.implements||[]).includes("vms.detector/1")).flatMap(k=>k.schema?.properties?.detectorKind?.enum||[]))];
  if(det.length)refDetKindsSet(det);
  // Виды серверных детекторов объявляет сервер. other — вид вне перечня: без шаблона камеры у него нет подписи
  // Прототип 147 (C25, D5): значение, которого DET_KIND_RU не знает, получает подпись из x-enum-labels схемы вида, а не код
  const kl=Object.assign({},...[...KINDS.values()].filter(k=>(k.implements||[]).includes("vms.detector/1")).map(k=>k.schema?.properties?.detectorKind?.["x-enum-labels"]||{}));
  refDetKinds.forEach(k=>{
    const l=kl[k],t=typeof l==="string"?l:l?.text;
    if(!DET_KIND_RU[k]&&t){DET_KIND_RU[k]=t;DET_KIND_CODE[t]=k}
  });
  DET_TYPESSet(refDetKinds.filter(k=>k!=="other").map(k=>DET_KIND_RU[k]||k));
  // Виды детекторов, у которых есть своё событие в правилах: событие с тем же кодом объявил вид (UnitKind.events) и не снял
  // с правил (rule:false). Остальные — событие other с уточнением detectorKind, как в базе
  DET_TRIG_OWNSet(refDetKinds.filter(k=>k!=="other"&&[...KINDS.values()].some(x=>(x.events||[]).some(e=>e.id===k&&e.rule!==false))));
}
function kindsApply(){
  const dev=[...KINDS.keys()].filter(k=>!INFRA_SCREENS.has(handScreen(k)));
  CAPS.deviceTypes=new Set(dev.filter(k=>!refDeviceTypes||refDeviceTypes.has(k)||isSchemaKind(k)));
  // Кого находит сервер: вид бывает под родителем, под которым его не создают. Единица СКУД: создаётся под СКУД, не в корне
  const acs=new Set([...KINDS.values()].filter(k=>(k.implements||[]).includes("vms.acs/1")).map(k=>k.kind));
  CAPS.found=new Set();CAPS.units=new Set();CAPS.writable={};
  // Объект сервера, который не хранилище и не том, — служба: «Службы» в дереве, вкладка сервера «Службы» (динамик сервера, пульт)
  SRV_SVC_TYPES.clear();
  KINDS.forEach((k,kind)=>{if((k.parents||[]).includes("server")&&!INFRA_SCREENS.has(handScreen(kind))&&!SVC_TYPES.has(kind)&&!DET_SRV_KINDS.includes(kind))SRV_SVC_TYPES.add(screenType(kind))});
  KINDS.forEach((k,kind)=>{
    const cp=k.createParents||[];
    // Найденный сервером: создать нельзя, создавать негде, или родитель вне createParents. Вид, который оператор создаёт в корне (null в createParents),
    // не найденный, даже если под родителем его заводит драйвер (источник событий под IP-сервером, F57)
    if(!kindCan(kind,"create")||!cp.length||(!cp.includes(null)&&(k.parents||[]).some(p=>!cp.includes(p))))CAPS.found.add(kind);
    if(cp.length&&!cp.includes(null)&&cp.some(p=>acs.has(p)))CAPS.units.add(kind);
    const props=k.schema?.properties||{};
    CAPS.writable[kind]=Object.keys(props).filter(x=>!props[x].readOnly&&!props[x]["x-immutable"]&&!props[x]["x-transient"]).concat(kindCan(kind,"rename")?["name"]:[]);
    if(refWritable&&refWritable[kind])CAPS.writable[kind]=CAPS.writable[kind].filter(x=>refWritable[kind].includes(x));
    const t=screenType(kind);
    // Словарь экрана (LB.camera) не переписывается: камера без профиля камеры — форма по схеме, но подпись экрана нужна другим
    if(!handScreen(kind)&&!HAND_SCREENS.has(kind))LB[kind]=textOf(k.label);
    if((k.children||[]).length&&!INFRA_SCREENS.has(t))DEV_WITH_KIDS.add(t);
  });
  // Что уходит правкой: свойства схем видов (кроме readOnly), а не схемы *Patch контракта
  // В правку и в создание идёт и неизменяемое (x-immutable задаётся при создании), и разовое (x-transient)
  const into=(set,kinds)=>{set.clear();set.add("name");kinds.forEach(kind=>Object.entries(kindProps(kind)).forEach(([x,p])=>{if(!p.readOnly)set.add(x)}))};
  into(DEVICE_PATCH,dev.filter(k=>handScreen(k)&&!INFRA_SCREENS.has(handScreen(k))));
  into(SERVER_PATCH,[...KINDS.keys()].filter(k=>handScreen(k)==="server"));
  into(DOMAIN_PATCH,[...KINDS.keys()].filter(k=>handScreen(k)==="domain"));
  into(ARCHIVE_PATCH,[...KINDS.keys()].filter(k=>handScreen(k)==="archive"));
  into(VOLUME_PATCH,[...KINDS.keys()].filter(k=>handScreen(k)==="vol"));
  // enabled у устройства — свойство схемы; у тома тоже. folderIds — папки шагом folders
  // Поиск: поля x-search всех видов с подписями из схем — к полям экрана
  const seen=new Set(SEARCH_FIELDS_BASE.map(([k])=>k).concat(["uid","identifier"]));
  SEARCH_FIELDS.length=0;SEARCH_FIELDS.push(...SEARCH_FIELDS_BASE);
  KINDS.forEach(k=>Object.entries(k.schema?.properties||{}).forEach(([name,p])=>{
    if(!p["x-search"]||p.writeOnly||seen.has(name))return;
    seen.add(name);SEARCH_FIELDS.push([name,propLabel(p,name)]);FIELD_LABELS[name]=propLabel(p,name);
  }));
  // Чипы видов: виды без ручного экрана — к срезам «Оборудование» и «Камеры»
  const chips=[...KINDS.values()].filter(k=>isSchemaKind(k.kind)&&CAPS.deviceTypes.has(k.kind)&&(k.parents||[]).length&&k.shape!=="document"&&!(k.implements||[]).includes("vms.subdetector/1")).map(k=>[k.kind,textOf(k.label)]);
  ["all","cam"].forEach(s=>{TYPE_FILTERS[s]=TYPE_FILTERS_BASE[s].concat(chips)});
  ruleCatFromKinds();accClassesFromKinds();
  kindsRefApply();
  if(REF_LAST)autoRefLists(REF_LAST,KINDS);
}
// Поле поиска экрана → параметр fields= у GET /units
// «ID» экрана — номер устройства (identifier)
function searchFieldApi(k){return k==="id"?"identifier":k}
// Пределы контракта — из reference.limits, не вшиваются
let refScenKinds=null;
function refScenKindsSet(v){return refScenKinds=v}
const LIM={pageMax:1000,idsMax:200,selectMax:500,watchMax:200};
const servers=[],domains=[];
// Индекс кэша для find и сторож индекса — у hwIdxBuild
let hwIdx=null,hwIdxGen=0;
function hwIdxGenSet(v){return hwIdxGen=v}
function hwIdxSet(v){return hwIdx=v}
const IDX_GUARD={on:/[?&]selftest\b/.test(location.search),ok:null,bad:[],n:0,k:0};
try{
  let uc;
  Object.defineProperty(window,"UiCheck",{configurable:true,get:()=>uc,set(f){
    IDX_GUARD.on=true;
    uc=fn=>f(async h=>{IDX_GUARD.ok=h.ok;idxGuardFlush();try{return await fn(h)}finally{idxGuardFlush();if(IDX_GUARD.n>5)h.ok(false,`сторож индекса: всего расхождений ${IDX_GUARD.n}`);IDX_GUARD.ok=null}});
  }});
}catch(e){}
// Версия записи — для If-Match и плана операции. В объекты кэша не кладётся:
// иначе она попала бы в «было → станет» карточки.
const hwVer=new Map();
const SERVER_DISKS={};
// Сервер отдаёт коды и числа, интерфейс показывает их так же, как показывал
// свои данные: «4 ТБ», «Движение», «55.751244».
const GB=1024**3,TB=1024**4;
function bytesText(b){return b%TB===0?`${b/TB} ТБ`:`${Math.round(b/GB)} ГБ`}
const DET_KIND_RU={motion:"Движение",linecross:"Пересечение линии",abandoned:"Оставленный предмет",disappeared:"Исчезновение предмета",crowd:"Скопление людей",lpr:"Номер",other:"Другой"};
const DET_KIND_CODE=Object.fromEntries(Object.entries(DET_KIND_RU).map(([k,v])=>[v,k]));
// Серверные виды аналитики вне detectorKind (analyticsKind вида det, с 0.17.0): мета-детектор и детекторы лиц.
// Несовместимые виды (с 0.21.0) — x-conflicts у analyticsKind вида детектора: пакеты распознавания лиц TV, VA и VL не работают вместе
// на одном сервере. Сервер отказывает сам (409 BUSY, reason: incompatible); консоль заранее показывает причину
const DET_AK={meta:"Мета-детектор",faceTV:"Лица TV",faceVA:"Лица VA",faceVL:"Лица VL"};
// Семейства серверных детекторов Axxon One (контракт 0.40.0, vms.detector/1 1.3): значения analyticsKind вида детектора
// с подписью из x-enum-labels, события камеры — x-events. Консоль добавляет их в DET_AK при чтении /kinds (detAkFamSet)
const DET_AK_OWN=new Set(["tracker","neural",...Object.keys(DET_AK)]),DET_AK_EV={};
function detAkFamSet(ks){
  ks.forEach(k=>{const p=k.schema?.properties?.analyticsKind;if(!p)return;
    (p.enum||[]).filter(v=>!DET_AK_OWN.has(v)).forEach(v=>{const l=p["x-enum-labels"]?.[v];DET_AK[v]=l?textOf(l):v;DET_AK_EV[v]=(p["x-events"]||{})[v]||[]})});
}
// Подпись под семейством в мастере: какие события камеры поднимает детектор
function detAkEvText(ak){
  const ev=DET_AK_EV[ak];if(!ev)return"";
  if(!ev.length)return i18n("Правило: не поддерживается. Детектор не поднимает событий.");
  const cam=[...KINDS.values()].find(k=>(k.implements||[]).includes("vms.camera/1"));
  return`${i18n("События")}: ${ev.map(c=>{const e=(cam?.events||[]).find(x=>x.id===c);return e?textOf(e.label):c}).join(", ")}`;
}
// Вид аналитики есть в мастере, только если схема вида детектора на сервере знает это значение analyticsKind
// n — узел детектора или, в мастере создания, камера, на которой консоль создаст детектор (null — любая камера):
// схема — вида детектора, которого консоль создаст под этой камерой (kindToCreate)
function detAkOn(ak,n){
  const k=n&&!isSchemaNode(n)&&handOf(n,"det")?nodeKind(n):kindToCreate("det",n?nodeKind(n):"camera");
  return!!DET_AK[ak]&&(kindProps(k).analyticsKind?.enum||[]).includes(ak);
}
// Вид → несовместимые виды, в обе стороны. Заполняет autoRef из справочника
let DET_AK_CLASH={};
function detAkClashSet(list){
  const m={};
  (list||[]).forEach(c=>(c.conflicts||[]).forEach(x=>{(m[c.analyticsKind]??=new Set()).add(x);(m[x]??=new Set()).add(c.analyticsKind)}));
  DET_AK_CLASH=Object.fromEntries(Object.entries(m).map(([k,v])=>[k,[...v]]));
}
// Сервер расчёта детектора: свой serverId или сервер камеры
function detSrvOf(n){return n?.srvId||srv(n?.id)?.id||null}
// Детекторы несовместимого вида на том же сервере: включённые, кроме самого детектора. sid — сервер; без него — сервер детектора selfId
function detAkClash(ak,selfId,withOff,sid){
  const bad=DET_AK_CLASH[ak];if(!bad)return[];
  const at=sid||detSrvOf(selfId&&find(selfId)?.n);if(!at)return[];
  return allNodes().filter(n=>handOf(n,"det")&&n.id!==selfId&&bad.includes(n.analyticsKind)&&(withOff||n.enabled!==false)&&detSrvOf(n)===at);
}
// Причина называет камеры мешающих детекторов: без них человек не знает, где их искать (проход за человека, 2026-12-10)
function detAkClashText(ak,list){
  const other=DET_AK[list[0].analyticsKind],cams=[...new Set(list.map(d=>find(d.id)?.p).filter(Boolean).map(locName))];
  const at=cams.length?` ${i18n(cams.length===1?"Камера":"Камеры")}: «${cams.slice(0,2).join("», «")}»${cams.length>2?` +${cams.length-2}`:""}.`:"";
  return`${i18n("Нельзя вместе с")} «${i18n(other)}»: ${i18n("на сервере уже работает")} ${list.length} ${i18n(plural(list.length,"детектор|детектора|детекторов"))}.${at}`;
}
const EMAIL_MODE_RU={axxonnet:"Облачный AxxonNet",smtp:"SMTP сервер"};
const EMAIL_MODE_CODE={"AxxonNet":"axxonnet","Облачный AxxonNet":"axxonnet","SMTP сервер":"smtp"};
// Поле API → свойство объекта кэша
const DEV_KEY={serverId:"srvId",archiveId:"arch",recordMode:"rec",recordDetectorIds:"recDets",fault:"err",disabledByRuleId:"ruleOff",
  videoChannel:"vch",channel:"ch",cameraId:"camera",login:"user",preRecordSec:"pre"};
const DEV_API=Object.fromEntries(Object.entries(DEV_KEY).map(([k,v])=>[v,k]));
// Поля, у которых в объекте нет своего свойства: карточка хранит их в n._f по подписи поля
const DEV_FLD={rtspUrl:"RTSP",codec:"Кодек",res:"Разрешение",fps:"к/с",overlayDelayMs:"Задержка, мс",overlayDurationSec:"Длительность, с"};
const DEV_FLD_API=Object.fromEntries(Object.entries(DEV_FLD).map(([k,v])=>[v,k]));
const DEV_NUM=new Set(["retentionDays","minDepthDays","port","fps","preRecordSec","channel","videoChannel","sensitivity","overlayDelayMs","overlayDurationSec"]);
const DEV_SKIP=new Set(["id","type","parentId","domainId","version","hasPassword","folderIds","hasChildren"]);
const NORM_RU={open:"Разомкнуто",closed:"Замкнуто"};
const NORM_CODE={"Разомкнуто":"open","Замкнуто":"closed"};
const SVC_TYPES=new Set(["export","email","sms"]);
// У этих видов список дочерних есть всегда, даже пустой
const DEV_WITH_KIDS=new Set(["camera","ipsrv","channel","acfa","acfa_lock","storage"]);
function devNode(r){
  const n={id:r.id,type:r.type};
  Object.entries(r).forEach(([k,v])=>{
    if(DEV_SKIP.has(k))return;
    if(k in DEV_FLD){(n._f||(n._f={}))[DEV_FLD[k]]=String(v);return}
    // Служба лежит в списке своего сервера, а не ссылается на него
    if(k==="serverId"&&SVC_TYPES.has(r.type))return;
    if(k==="enabled"){if(v===false)n.enabled=false;return}
    if(k==="detectorKind")n.kind=DET_KIND_RU[v]||v;
    else if(k==="sensitivity")n.sens=String(v);
    else if(k==="sizeBytes"){n.size=bytesText(v);n.bytes=v}
    else if(k==="lat"||k==="lon")n[k]=v==null?"":v.toFixed(6);
    else if(k==="azimuth")n[k]=v==null?"":String(v);
    else if(k==="extraArchives")n.archx=v.map(x=>({arch:x.archiveId,rec:x.recordMode,stream:x.stream,...(x.labels?{labels:x.labels}:{}),...(x.state?{state:x.state}:{}),...(x.reason?{reason:x.reason}:{}),...(x.readOnly?{ro:true}:{}),...("replicaFrom" in x?{replicaFrom:x.replicaFrom}:{}),...(x.replicaOnDemand?{replicaOnDemand:true}:{}),...(x.replicaLagSec!=null?{lag:x.replicaLagSec}:{}),...(x.retentionDays!=null?{retentionDays:x.retentionDays}:{}),...(x.minDepthDays!=null?{minDepthDays:x.minDepthDays}:{}),...(x.preRecordSec!=null?{pre:x.preRecordSec}:{}),...(x.decimation!=null?{decimation:x.decimation}:{}),...(x.depthDays!=null?{depthDays:x.depthDays}:{})}));
    else if(k==="mode"&&handOf(r,"email"))n.mode=EMAIL_MODE_RU[v]||v;
    else if(k==="norm")n.norm=NORM_RU[v]||v;
    else if(k==="disabledByRuleAt")n.ruleOffAt=v?clockText(v,true):"";
    else n[DEV_KEY[k]||k]=v;
  });
  if(DEV_WITH_KIDS.has(r.type))n.devices=[];
  return n;
}
const ROLE_RU={primary:"Основной",node:"Узел",standby:"Резервный"};
const ROLE_CODE=Object.fromEntries(Object.entries(ROLE_RU).map(([k,v])=>[v,k]));
// Сеть сервера в карточке — поля без своего свойства (n._f по подписи)
const SRV_FLD={netmask:"Маска",gateway:"Шлюз",dns:"DNS",networkInterface:"Сетевой интерфейс",portRangeSize:"Размер диапазона портов",publicIp:"Публичный IP"};
const SRV_FLD_API=Object.fromEntries(Object.entries(SRV_FLD).map(([k,v])=>[v,k]));
function srvNode(r){
  const s={id:r.id,type:"server",name:r.name,ip:r.ip};
  if(r.port!==20111)s.port=r.port;
  s.online=r.online;s.role=ROLE_RU[r.role]||r.role;
  if(r.fingerprint)s.fingerprint=r.fingerprint;
  // Что создали на сервере и что удалит исключение из домена (vms.server/1 1.2, status.observed.ownConfig). Нет поля — система не сообщает
  if(r.ownConfig)s.ownCfg={...r.ownConfig};
  if(r.class)s.cls=r.class;
  if(r.labels?.length)s.labels=r.labels;
  Object.assign(s,r.telemetry);s.devices=[];
  Object.entries(SRV_FLD).forEach(([k,l])=>{if(k in r)(s._f||(s._f={}))[l]=r[k]});
  if(r.gpu)SERVER_GPU[r.id]={model:r.gpu.model,mem:bytesText(r.gpu.memoryBytes),load:r.gpu.load};else delete SERVER_GPU[r.id];
  SERVER_DISKS[r.id]=r.disks.map(d=>({disk:d.disk,size:bytesText(d.sizeBytes),sys:d.system,...(d.freeBytes!=null?{free:d.freeBytes/TB}:{})}));
  // Веб-сервер (vms.webserver/1): настройки, сертификат HTTPS (без ключа) и порты видео
  if(r.webServer)s.web={...r.webServer};
  if(r.webCertificate)s.webCert={...r.webCertificate};
  if(r.webReservedPorts)s.webRes={...r.webReservedPorts};
  return s;
}
// Состав папки в кэше неполный: только то, что уже читали
function folderNode(r){return{id:r.id,type:"folder",name:r.name,domain:r.parentId?null:r.domainId,items:[],folders:[]}}
function archNode(r){
  const a={id:r.id,type:"archive",name:r.name};
  if(r.serverId)a.server=r.serverId;else a.domain=r.domainId;
  Object.assign(a,{days:r.retentionDays,enc:r.encrypted,vols:[],kind:r.kind,storage:r.storage});
  if(r.provider)a.provider=r.provider;
  if(r.recordMode)a.recordMode=r.recordMode;
  if(r.admits===false)a.admits=false;
  return a;
}
const VOL_COPY=["mode","dir","file","bucket","region","path","keyId","host","port","proto","endpoint","style","account"];
function volNode(r){
  const v={id:r.id,type:"vol",name:r.name,disk:r.disk,size:bytesText(r.sizeBytes),used:r.usedPercent+"%",archId:r.archiveId,online:r.online};
  VOL_COPY.forEach(k=>{if(k in r)v[k]=r[k]});
  if(r.state!=="ready")v.state=r.state;
  if("login" in r)v.user=r.login;
  v.bytes=r.sizeBytes;
  if(r.enabled===false)v.enabled=false;
  if(r.writeStopped===true)v.writeStopped=true;
  if(r.shrinkPendingBytes!=null)v.shrink=r.shrinkPendingBytes;
  if(r.recordsFrom)v.recFrom=r.recordsFrom;
  if(r.recordsTo)v.recTo=r.recordsTo;
  return v;
}
// ── Шов кэша: объект ядра (Unit) ↔ узел экрана ─────────────────────────────
// Сервер отдаёт объекты любого вида одной формой: GET /units, /units/{uid}. Экраны «Оборудования» читают свои узлы
// ({type,…}): unitNode(u) переводит объект в узел своего экрана, nodeToUnit(n) — узел в новый объект для POST /units.
// unitRec(u) — объект в запись ручного экрана, по полям, которые читают сборщики узлов (devNode, srvNode…):
// id ↔ uid, type ↔ вид (экран), online ↔ status.link, status.observed — рядом со свойствами, secrets → hasPassword/
// hasSecret, папки → folderIds; у хранилища serverId ↔ parentId, у тома archiveId ↔ parentId. Версия — в hwVer.
function unitRec(u){
  if(!u._brief&&u.properties){unitProps.set(u.uid,u.properties);unitAbsentMeta.set(u.uid,{obs:u.status?.observed||{},writable:Array.isArray(u.writable)?u.writable:null})}
  // Форма записи — по ручному экрану (handScreen), а не по коду: сервер или папка без своего профиля — запись формы по схеме
  const h=handScreen(u.kind),t=h||u.kind,p=u.properties||{},obs=u.status?.observed||{},sec=u.secrets||{};
  const link=u.status&&"link" in u.status?{online:u.status.link==="online"}:{};
  const ver={version:u.version};
  if(h==="domain")return{id:u.uid,name:u.name,...p,...link,...obs,...ver};
  if(h==="server")return{id:u.uid,name:u.name,domainId:u.domainId,...p,...link,...obs,...ver};
  if(h==="folder")return{id:u.uid,name:u.name,domainId:u.domainId,parentId:u.parentId||null,...ver};
  if(h==="archive")return{id:u.uid,name:u.name,kind:String(u.kind).replace(/^archive\./,""),...p,serverId:u.parentId||null,domainId:u.parentId?null:u.domainId,...ver};
  if(h==="vol")return{id:u.uid,archiveId:u.parentId,name:u.name,...p,...link,...obs,...(sec.password?{hasPassword:true}:{}),...(sec.secret?{hasSecret:true}:{}),...ver};
  if(h==="stream")return streamRec(u);
  // Unit.writable — что правится у этого объекта сейчас (нет поля — решает схема вида, CAPS.writable)
  return Object.assign({id:u.uid,type:t,parentId:u.parentId||null,domainId:u.domainId,name:u.name},link,p,obs,sec.password?{hasPassword:true}:{},ver,
    Array.isArray(u.writable)?{writableFields:u.writable.slice()}:{},
    // Что можно сейчас (Unit.capabilities): отметка setupUi включает свою страницу подсистемы и у ручного экрана
    // Полный Unit без capabilities — отметок нет: прежняя отметка не остаётся
    !u._brief?{_caps:Array.isArray(u.capabilities)?u.capabilities.slice():[]}:{},
    u._brief?{}:{folderIds:u.folders||[]},u.hasChildren!=null?{hasChildren:!!u.hasChildren}:{});
}
// Поток камеры — дочерний объект вида stream; в записи камеры — строка streams[] с кодом потока
function streamRec(u){
  const p=Object.assign({},u.properties||{}),id=p.streamId;delete p.streamId;
  return Object.assign({id,name:u.name},p,u.status&&"link" in u.status?{online:u.status.link==="online"}:{},{uid:u.uid});
}
function domNode(r){return{id:r.id,type:"domain",name:r.name,online:r.online,summary:r.stateSummary||null,servers:[],unallocServers:[]}}
// Узел вида без ручного экрана: свойства — в props (правятся формой по схеме), наблюдаемое и секреты — служебными полями
function schemaNode(u){
  const n={id:u.uid,type:screenType(u.kind),_kind:u.kind,_schema:true,name:u.name,online:u.status?.link!=="offline",props:cardClone(u.properties||{})};
  // Включение — общее свойство enabled (как у устройств): по нему фильтр «Выключено» и значок строки
  if(n.props.enabled===false)n.enabled=false;
  if(u.status)n._st=cardClone(u.status);
  if(u.secrets)n._sec=Object.assign({},u.secrets);
  if(u.inherited)n._inh=cardClone(u.inherited);
  if(!u._brief)n._caps=Array.isArray(u.capabilities)?u.capabilities.slice():[];
  if((KINDS.get(u.kind)?.children||[]).length||u.hasChildren)n.devices=[];
  return n;
}
// Узел ручного экрана хранит вид объекта (_kind), если вид — не код экрана: вид плагина с vms.server/1 читает свою схему
function unitNode(u){
  const t=handScreen(u.kind);
  if(!t)return schemaNode(u);
  const r=unitRec(u);
  const n=t==="domain"?domNode(r):t==="server"?srvNode(r):t==="folder"?folderNode(r):t==="archive"?archNode(r):t==="vol"?volNode(r):devNode(r);
  // Хранилище и том узнают вид по своему полю (archive.<kind>, volume): _kind — только если вид другой
  if(u.kind!==t&&nodeKind(n)!==u.kind)n._kind=u.kind;
  return n;
}
// Узел дерева (TreeNode) → объект: краткий Unit узла, строка row — пока сервер её отдаёт (у строки — сервер, включение,
// сбой; в кратком объекте их пока нет)
// Строка перечня ручного экрана — то же, что строка перечня в базе (DeviceRow): имя, связь, включение, сервер, подвид,
// сбой, лицензия, есть ли дети. Остальное (короткое имя, IP, модель, хранилище и режим записи, канал регистратора, выход
// реле…) сервер кладёт в brief и в полные объекты списков, но строка их не держит: экраны по ним считают и подписывают
// (счётчик хранилища, «кан. N», «выход N»), а в базе это появляется только с полной записью (открытие карточки).
// Иначе один и тот же экран показывает разное в зависимости от того, какими запросами объект попал в кэш.
// Инфраструктура (сервер, папка, хранилище, том) и вид без ручного экрана — как есть
const ROW_PROPS=["enabled","serverId","subtype"];
function rowTrim(u){
  const t=handScreen(u.kind);
  if(!t||INFRA_SCREENS.has(t))return u;
  const p=u.properties||{},props={},obs=u.status?.observed||{},seen={};
  ROW_PROPS.forEach(k=>{if(k in p)props[k]=p[k]});
  if(obs.fault)seen.fault=obs.fault;
  if(obs.licenseExceeded)seen.licenseExceeded=true;
  const out=Object.assign({},u,{properties:props,_brief:true});
  delete out.folders;delete out.secrets;delete out.inherited;delete out.writable;
  if(u.status)out.status=Object.assign("link" in u.status?{link:u.status.link}:{},Object.keys(seen).length?{observed:seen}:{});
  return out;
}
function treeUnit(x){
  const b=x.unit||{uid:x.id,kind:x.kind,name:x.name,parentId:x.parentId};
  const u={uid:b.uid,kind:b.kind,name:b.name,parentId:b.parentId??null,domainId:b.domainId??null,version:b.version,_brief:true,hasChildren:!!x.hasChildren};
  if(x.row){
    const r=x.row;
    u.domainId=r.domainId;u.version=r.version;u.parentId=r.parentId||null;
    u.properties=Object.assign({},r.enabled===false?{enabled:false}:r.enabled===true?{enabled:true}:{},r.serverId?{serverId:r.serverId}:{});
    u.status={link:r.online===false?"offline":"online",observed:Object.assign({},r.fault?{fault:r.fault}:{},r.licenseExceeded?{licenseExceeded:true}:{})};
  }else{
    u.properties=Object.assign({},b.brief||{});
    if(b.status)u.status=Object.assign({},b.status);
  }
  return rowTrim(u);
}
// Узел → новый объект (POST /units): поля — свойства по схеме вида, дочерние — в children; uid выдаст сервер
function nodeToUnit(n){
  if(isSchemaNode(n)){
    const out={kind:nodeKind(n),properties:cardClone(n.props||{})};
    if(n.name)out.name=n.name;
    const kids=(n.devices||[]).map(nodeToUnit);if(kids.length)out.children=kids;
    return out;
  }
  const d=nodeCreate(n);
  return deviceToUnit(d,nodeKind(n)||d.type);
}
// Новое устройство в форме записи экрана (DeviceCreate плана карточки) → UnitCreate. Свойства — только те, что знает
// схема вида kind (вид узла: вид плагина на ручном экране — своя схема): поле формы, которого у вида нет (режим настройки
// у регистратора), не уходит. Вид дочернего — тот, что умеет create под этим видом (kindToCreate)
function deviceToUnit(d,kind){
  kind=kind||d.type;
  const out={kind,properties:{}};
  Object.entries(d).forEach(([k,v])=>{
    if(k==="type")return;
    if(k==="name")out.name=v;
    else if(k==="children")out.children=v.map(c=>deviceToUnit(c,kindToCreate(c.type,kind)));
    else if(kindHasProp(kind,k))out.properties[k]=v;
  });
  return out;
}
function kindHasProp(kind,k){
  const s=KINDS.get(kind)?.schema;
  return!s||s.additionalProperties!==false||k in(s.properties||{});
}
// Правка записи экрана (имена полей записи) → JSON Merge Patch объекта: имя — сверху, папки — folders, остальное — свойства
function setToPatch(set){
  const patch={};
  Object.entries(set||{}).forEach(([k,v])=>{
    if(k==="name")patch.name=v;
    else if(k==="folderIds")patch.folders=v;
    else (patch.properties||(patch.properties={}))[k]=v;
  });
  return patch;
}
// Шаги операции: правка, папки, новое дочернее — по uid (OperationItemRequest), из формы записи экрана
function opItem(x){
  if(x.uid)return x;
  if(x.set){
    const kind=nodeKind(find(x.targetId)?.n),set={};
    Object.entries(x.set).forEach(([k,v])=>{if(k==="name"||k==="folderIds"||!kind||kindHasProp(kind,k))set[k]=v});
    return{uid:x.targetId,patch:setToPatch(set)};
  }
  if(x.folderIds)return{uid:x.targetId,folders:x.folderIds};
  if(x.create)return{uid:x.targetId,createUnit:deviceToUnit(x.create,kindToCreate(x.create.type,nodeKind(find(x.targetId)?.n)))};
  return x;
}
function opItems(items){return items.map(opItem)}
// Флаг autoRules=true (контракт 0.50.0) у POST /operations и POST /units: после правки или создания камеры сервер сам создаёт
// и снимает правило записи по движению (автоправило). С 0.57.0 — только у системы с возможностью autoRules (autoRulesOn):
// без неё консоль флаг не шлёт и создаёт правило сама — шагом createRule (возможность ruleSteps) или POST /rules после операции.
// Флаг добавляет обёртка API.post: места вызова и проверки, которые смотрят путь запроса, остаются прежними
const AUTO_RULES_PATHS=new Set(["/operations","/units"]);
function autoRulesPath(path){return AUTO_RULES_PATHS.has(path)&&autoRulesOn()?`${path}?autoRules=true`:path}
{const post=API.post;API.post=(path,...a)=>post(autoRulesPath(path),...a)}
const opTarget=x=>x.uid||x.targetId;
// Объект пришёл с сервера (ответ, событие): узел меняется на месте
function hwApplyUnit(u){
  const t=handScreen(u.kind);
  if(!t)return hwApplySchema(u);
  if(t==="stream")return hwStreamsRead(u.parentId);
  const r=unitRec(u);
  if(t==="domain")return hwApplyDomain(r);
  if(t==="server")return hwApplyServer(r);
  if(t==="folder")return hwApplyFolder(r);
  if(t==="archive")return hwApplyArchive(r);
  if(t==="vol")return hwApplyVolume(r);
  // Потоки камеры — отдельные объекты: в записи без них кэш держит прочитанные
  // Потоки черновика карточки — не серверные: в запись идут потоки снимка «до»
  const n=find(u.uid)?.n,sb=draftOwn(u.uid)?.snap||null,ks=sb?sb.streams:n?.streams;
  if(n&&!("streams" in r)&&ks)r.streams=cardClone({v:ks}).v;
  return hwApplyDevice(r);
}
const KEEP_SCHEMA=new Set(["devices","_more","_nf","_nr","_row","_schemaOwn","props"]);
function hwApplySchema(u){
  const was=find(u.uid),n=was?.n;if(!n)return;
  if((was.p?.id||null)!==(u.parentId||null))hwReparent(n,u.parentId,u.domainId);
  const fresh=schemaNode(u);
  // Свойства — по одному: тронутое черновиком остаётся, остальное берётся с сервера, снимок «до» — серверный
  const own=draftOwn(n.id),base=own?.snap||null,np=n.props||{},bp=base?.props||{},fp=fresh.props||{},props={},nb={},kids=draftKidSnaps(n.id),J=JSON.stringify;
  // Прототип 124: база тронутого свойства остаётся, значение с сервера — в cardBase.srv["props.<поле>"]
  new Set([...Object.keys(np),...Object.keys(fp),...Object.keys(bp)]).forEach(f=>{
    const touched=!!base&&JSON.stringify(np[f])!==JSON.stringify(bp[f]);
    if(touched){if(f in np)props[f]=np[f];if(f in bp)nb[f]=bp[f];draftSrvSet(own,"props."+f,bp[f],fp[f])}
    else if(kids.some(s=>J(s.props?.[f])!==J(np[f]))){if(f in np)props[f]=np[f];if(f in bp)nb[f]=bp[f]}
    else{if(f in fp){props[f]=cardClone({v:fp[f]}).v;nb[f]=cardClone({v:fp[f]}).v}if(own?.srv)delete own.srv["props."+f]}
  });
  if(base)base.props=nb;
  // Снимки «до» чужих черновиков (камеры, хранилища) получают значения сервера, правка вложенного объекта остаётся в узле
  kids.forEach(s=>{s.props=cardClone(fp)});
  n.props=props;
  hwFresh(n,fresh,KEEP_SCHEMA);
  hwFolderIds({id:u.uid,folderIds:u.folders||[]});
  hwVer.set(u.uid,u.version);
}
// Потоки камеры: перечень дочерних объектов vms.stream/1
async function hwStreamsGet(id){
  const out=[];let cursor=null;
  do{const r=await API.get("/units",{parentId:id,implements:"vms.stream/1",limit:LIM.pageMax,cursor});out.push(...r.items);cursor=r.nextCursor||null}while(cursor);
  // Версия потока — в hwVer: правка и удаление потока идут с If-Match
  out.forEach(u=>hwVer.set(u.uid,u.version));
  return out.sort((a,b)=>a.uid<b.uid?-1:1).map(streamRec);
}
function hasStreams(kind){return(KINDS.get(kind)?.children||[]).some(k=>handScreen(k)==="stream")}
function hwSetStreams(id,list){
  const n=find(id)?.n;if(!n)return;
  const base=draftOwn(id)?.snap||null,kidEd=draftKidSet(draftKidSnaps(id),n,"streams",list.length?list:undefined);
  const touched=!!base&&JSON.stringify(n.streams)!==JSON.stringify(base.streams);
  if(touched){
    // Черновик потоков: тронутый поток остаётся как в черновике, нетронутый — как на сервере; поток, который добавили
    // или удалили в другом месте, появляется или пропадает, а не становится строкой «Удалить: поток» плана
    const was=new Map((base.streams||[]).map(x=>[x.id,x])),srvM=new Map(list.map(x=>[x.id,x])),live=[];
    (n.streams||[]).forEach(x=>{const w=was.get(x.id),f=srvM.get(x.id);
      if(x._new){live.push(x);return}
      if(!f)return;
      live.push(w&&JSON.stringify(x)===JSON.stringify(w)?cardClone(f):x)});
    const at=live.findIndex(x=>x._new);
    list.forEach(f=>{if(!was.has(f.id)&&!live.some(x=>x.id===f.id))live.splice(at<0?live.length:at,0,cardClone(f))});
    n.streams=live;
  }
  if(base){if(list.length)base.streams=cardClone({v:list}).v;else delete base.streams}
  if(touched||kidEd)return;
  if(list.length)n.streams=list;else delete n.streams;
}
function hwStreamsRead(id){
  if(!id||!find(id))return Promise.resolve();
  return hwStreamsGet(id).then(list=>{hwSetStreams(id,list);if(sel===id&&app==="hw")gear()}).catch(()=>{});
}
// Полная запись объекта: сам объект, у камеры — её потоки
async function unitFullGet(id){
  const u=await API.get(`/units/${id}`);
  if(hasStreams(u.kind))u._streams=await hwStreamsGet(id);
  // Схема на объект (schemaPerUnit): форма читает её, а не схему вида
  if(KINDS.get(u.kind)?.schemaPerUnit&&can("getUnitSchema"))u._schemaOwn=await API.get(`/units/${id}/schema`).catch(()=>null);
  return u;
}
// Схема объекта детектора (контракт 0.43.0, пробел F125) по версии объекта: её читает полная запись объекта (unitFullGet)
const detSchemaGot=new Map();   // uid → {ver, s}
function unitFullApply(u){
  const n=find(u.uid)?.n;if(!n)return null;
  if(u.kind==="det"&&u._schemaOwn)detSchemaGot.set(u.uid,{ver:u.version,s:u._schemaOwn});
  if(isSchemaNode(n)){hwApplySchema(u);if(u._schemaOwn)n._schemaOwn=u._schemaOwn}
  else{const r=unitRec(u);if(u._streams)r.streams=u._streams;else if(n.streams)r.streams=n.streams;hwApplyDevice(r)}
  delete n._row;draftKidMeta(n);hwVer.set(u.uid,u.version);
  return n;
}
// Перечень объектов по отбору — страницами, до конца
async function unitsAll(q){
  const out=[];let cursor=null;
  do{const r=await API.get("/units",Object.assign({limit:LIM.pageMax},q,{cursor}));out.push(...r.items);cursor=r.nextCursor||null}while(cursor);
  return out;
}
// ── Запись по uid: операция ядра, удаление, перенос ────────────────────────
// Быстрые правки (переключатели дерева, привязки, состав папки, приём сервера) — шагами patch, folders и move одной
// операцией POST /operations с wait: шаги мгновенные, сервер выполняет их в запросе и отвечает законченной операцией (200),
// как база одним синхронным запросом. Ответ не законченный (202: сервер так не умеет) — итог читается опросом
// GET /operations/{id}. Итог отдаётся прежней формой {done, failed}. Удаление — как база, POST /objects/delete
const OP_POLL_MS=300;
// waitOk — шаг, который ждёт связи (waitsFor "link"), конца не дожидаемся: операция идёт, пока связь не появится или её не отменят
async function opRun(items,expected,waitOk){
  const op=await API.post("/operations",{idempotencyKey:opKey(),items,expectedVersions:expected||{},wait:true});
  let cur=op;
  const lnk=o=>waitOk&&(o.items||[]).some(it=>it.state==="wait"&&it.waitsFor==="link");
  while(cur.state!=="done"){
    if(lnk(cur))return cur;
    await new Promise(r=>setTimeout(r,OP_POLL_MS));cur=await API.get(`/operations/${op.id}`);
  }
  return cur;
}
// Шаги с итогом по строкам, как групповые пути базы (/devices/update судил строки по отдельности): операцию целиком
// отклонили из-за одного объекта (params.targetId: версия, занят) — отказ его строк, остальные уходят снова. Отказ без
// объекта (права, связь) — исключением, как отказ всего запроса базы. Итог — [{x: шаг, state, code, params, createdId}]
async function opRunRows(steps,expected){
  let left=steps.slice();const rows=[];
  while(left.length){
    let op;
    try{op=await opRun(left,Object.fromEntries(left.filter(x=>x.uid in expected).map(x=>[x.uid,expected[x.uid]])))}
    catch(e){
      const t=e?.problem?.params?.targetId;
      if(!(e?.status>=400&&e.status<500&&t&&left.some(x=>x.uid===t)))throw e;
      left.filter(x=>x.uid===t).forEach(x=>rows.push({x,state:"fail",code:e.problem.code||"UNKNOWN",params:e.problem.params}));
      left=left.filter(x=>x.uid!==t);continue;
    }
    (op.items||[]).forEach(it=>{const x=left[it.index];if(x)rows.push(Object.assign({},it,{x}))});
    break;
  }
  return rows;
}
async function unitsByIds(ids){
  const out=[];
  for(let i=0;i<ids.length;i+=LIM.idsMax)out.push(...(await API.get("/units",{ids:ids.slice(i,i+LIM.idsMax).join(",")})).items);
  return out;
}
// Шаги по uid → {done: объекты после шага, failed: [{deviceId, code, params}]}
let unitsStepsNow=async function(items){
  if(!items.length)return{done:[],failed:[]};
  const ids=[...new Set(items.map(x=>x.uid))];
  const rows=await opRunRows(items,Object.fromEntries(ids.filter(id=>hwVer.has(id)).map(id=>[id,hwVer.get(id)])));
  const ok=new Set(),failed=[];
  rows.forEach(r=>{if(r.state==="ok")ok.add(r.x.uid);else failed.push({deviceId:r.x.uid,targetId:r.x.uid,code:r.code,params:r.params})});
  return{done:ok.size?await unitsByIds([...ok]):[],failed};
};
function unitsStepsNowSet(f){return unitsStepsNow=f}
// Удалить выбранное одним групповым запросом, как база: POST /objects/delete (до selectMax за раз, больше — пачками).
// Каскад — у сервера; уже удалённый вместе с родителем из того же запроса — удалён. Итог — {done: uid, failed: [{id, code}]}
// opts — параметры удаления по uid ({[uid]: {keepFiles}}, UnitKind.deleteOptions вида): уходят в items[].options
async function unitsDelete(ids,opts){
  const done=[],failed=[];
  if(!can("deleteObjects")){
    // Групповой операции нет — по одному. 404 — объект уже удалён (каскадом родителя из того же выбора); сбой связи
    // останавливает проход: остальные — в отказах с той же причиной
    let stop=null;
    for(const id of ids){
      if(stop){failed.push({id,code:stop});continue}
      const q=new URLSearchParams(Object.entries(opts?.[id]||{})).toString();
      try{await API.del(`/units/${encodeURIComponent(id)}${q?"?"+q:""}`,hwVer.get(id));done.push(id)}
      catch(e){
        if(e?.status===404){done.push(id);continue}
        const code=e?.problem?.code||"UNKNOWN";
        failed.push({id,code,params:e?.problem?.params});
        if(!(e?.status>=400&&e.status<500))stop=code;
      }
    }
    done.forEach(id=>hwVer.delete(id));
    return{done,failed};
  }
  for(let i=0;i<ids.length;i+=LIM.selectMax){
    const items=ids.slice(i,i+LIM.selectMax).map(id=>({id,version:hwVer.get(id),...(opts?.[id]?{options:opts[id]}:{})}));
    const r=await API.post("/objects/delete",{idempotencyKey:opKey(),items});
    done.push(...r.done);failed.push(...r.failed);
  }
  done.forEach(id=>hwVer.delete(id));
  return{done,failed};
}
// Создать объекты (POST /units): строки UnitCreate → созданные объекты, отказ — исключением с указателем поля
async function unitsCreate(items){
  const r=await API.post("/units",{idempotencyKey:opKey(),items});
  if(r.failed?.length){const f=r.failed[0];throw{status:422,problem:{code:f.code,field:f.field,params:f.params}}}
  const units=r.done.flatMap(d=>d.units||[]);
  units.forEach(u=>hwVer.set(u.uid,u.version));
  return units;
}
// Команда объекта (POST /units/{uid}/actions/{id}) → result. Долгая команда отвечает операцией (202): тогда консоль ждёт
// её итог (opSettle), а отказ шага отдаёт ошибкой с кодом шага, например SERVER_OFFLINE. Так «выполнено» не приходит раньше
// итога (запрос 111531Z, сверх запроса). o.started(op) — операция началась, итога ещё нет
function unitAction(uid,id,params,o){
  return API.post(`/units/${uid}/actions/${encodeURIComponent(id)}`,Object.assign({idempotencyKey:opKey()},params?{params}:{})).then(r=>{
    if(!isOpReply(r))return r?.result??r;
    o?.started?.(r);
    return opSettle(r);
  });
}
// Ответ — операция: id, state и шаги items, а result нет
function isOpReply(r){return!!r&&typeof r==="object"&&!("result"in r)&&typeof r.id==="string"&&typeof r.state==="string"&&Array.isArray(r.items)}
// Первый шаг операции с отказом: из ответа или из GET /operations/{id}
function opFailItem(op){
  const bad=x=>(x?.items||[]).find(y=>y.state==="fail"&&y.code)||null,own=bad(op);
  if(own||!can("getOperation"))return Promise.resolve(own);
  return API.get(`/operations/${op.id}`).then(bad,()=>null);
}
// Итог операции команды: успех — итог, отказ — ошибка с кодом и параметрами первого шага с отказом. Команда не держит
// объект занятым (free): сервер правит объект и во время долгой команды (том на время форматирования)
function opSettle(op){
  return new Promise((res,rej)=>opFollow(op,p=>{
    if(!p.failed&&!p.cancelled){res(p);return}
    opFailItem(op).then(x=>rej({problem:{code:x?.code||(p.cancelled?"CANCELLED":"FAILED"),params:x?.params}}));
  },{free:true}));
}
// Команда вида без объекта (ActionDescriptor.scope ∋ kind; POST /kinds/{kind}/actions/{id}) → result: опрос модели и
// серверов по адресу, проверка подключения хранилища — объекта ещё нет, исполняет система. С 0.72.0 долгая команда вида
// (execution longRunning, обход дисков findVolumes) отвечает операцией (202): консоль ждёт её, итог — result шага
// (запрос w2c 134653Z, п. 7); без getOperation итог — только тот, что пришёл в ответе 202; отказ шага — ошибка с кодом шага, а указатель params.field — ещё и в problem.field, как у 422
let kindAction=function(kind,id,params){return API.post(`/kinds/${encodeURIComponent(kind)}/actions/${encodeURIComponent(id)}`,Object.assign({idempotencyKey:opKey()},params?{params}:{})).then(r=>{
  if(!isOpReply(r))return r?.result??r;
  return opSettle(r).then(()=>can("getOperation")?API.get(`/operations/${r.id}`):r).then(op=>op?.items?.[0]?.result??{},e=>{
    const p=e?.problem;if(p&&p.params?.field&&!p.field)p.field=p.params.field;
    throw e;
  });
})};
function kindActionSet(f){return kindAction=f}
// Объявил ли вид команду для вида: есть в описании, scope ∋ kind, система её исполняет
function kindActionOn(kind,id){return can("runKindAction")&&(KINDS.get(kind)?.actions||[]).some(a=>a.id===id&&(a.scope||["unit"]).includes("kind"))}
// Завести и удалить объект вида: операция системы (createUnits, deleteUnit) и возможность вида (UnitKind.capabilities
// create, delete) — у любого вида того же ручного экрана (kindsLike). Профиль системы сужает виды описаниями, а не
// кодами операций.
// Виды того же ручного экрана (хранилище — все archive.*, домен — и вид плагина с core.domain/1); вид формы по схеме и
// описаний нет — сам вид
function kindsLike(kind){const t=KINDS.size?handScreen(kind):null;return t?kindsOfScreen(t):[kind]}
function canCreateKind(kind){return can("createUnits")&&(!KINDS.size||kindsLike(kind).some(k=>kindCan(k,"create")))}
function canDeleteKind(kind){return can("deleteUnit")&&(!KINDS.size||kindsLike(kind).some(k=>kindCan(k,"delete")))}
// ── Форма по схеме вида ────────────────────────────────────────────────────
// Вид без ручного экрана показывается и правится по своей схеме из /kinds: вкладки — x-ui-tab, группы — x-ui-group,
// порядок — x-ui-order, подписи — x-label и x-enum-labels, единицы — x-ui-unit, виджет — x-ui-widget (иначе — по типу).
// Поле, которое форма показать не умеет (виджет новой версии, объект без виджета, x-future), — текст только для чтения:
// карточка не падает, значение не теряется. Правка — тот же черновик карточки, план и /operations, что у ручных экранов;
// перед планом сервер проверяет правку (POST /units/validate), ошибка подсвечивает поле по указателю /properties/<имя>.
const SF_WIDGETS=new Set(["text","textarea","switch","select","multiselect","number","password","ref","schedule","file","polygon","line","point","mask"]);
// Поля — геометрия и прочие массивы чисел: правятся текстом JSON
const SF_JSON=new Set(["polygon","line","point"]);
// Прототип 147: dcf — свойства вида в мастере «Добавить детекторы», dcr — настройки правила ONVIF Profile M там же
const SF_ATTR={card:"sf",xcard:"sf",wiz:"sw",act:"ap",rule:"rp",drv:"sd",mdl:"sm",dcf:"sx",dcr:"sy",dwr:"sz"};
const SF_MAIN="Основные",SF_GROUP="Параметры";
// Ошибки проверки по объектам: uid → {поле: текст}; снимаются правкой поля
const schemaErrs=new Map();
// Ошибки проверки как отдал сервер (uid → errors[]): пульт читает из них params.reason и params.other
const schemaErrRaw=new Map();
function schemaOf(n){return n?n._schemaOwn||KINDS.get(nodeKind(n))?.schema||null:null}
function sfType(p){const t=Array.isArray(p.type)?p.type.find(x=>x!=="null"):p.type;return t||(p.enum?"string":"")}
function sfNullable(p){return Array.isArray(p.type)&&p.type.includes("null")}
// Поля формы по порядку x-ui-order. Поле с x-hidden форма не рисует: сервер его отдаёт, а правка без него значение не меняет
function sfEntries(schema){
  return Object.entries(schema?.properties||{}).filter(([,p])=>!p?.["x-hidden"]).sort(([a,x],[b,y])=>(x["x-ui-order"]??1e9)-(y["x-ui-order"]??1e9)||(a<b?-1:a>b?1:0));
}
function sfRef(p){return p["x-ref"]||p.items?.["x-ref"]||null}
// Виджет поля: объявленный в схеме, иначе по типу; null — показать нечем
function sfWidget(p){
  if(p["x-ui-widget"])return p["x-ui-widget"];
  const t=sfType(p);
  if(p.writeOnly)return"password";
  if(sfRef(p))return"ref";
  if(p.enum)return"select";
  if(t==="array"&&p.items?.enum)return"multiselect";
  if(t==="boolean")return"switch";
  if(t==="integer"||t==="number")return"number";
  if(t==="string")return"text";
  return null;
}
// Только чтение: поле заполняет сервер, задаётся при создании (x-immutable) или его нечем показать
function sfReadOnly(p,create){
  if(p.readOnly||p["x-future"])return true;
  if(p["x-immutable"]&&!create)return true;
  const w=sfWidget(p);
  return!w||!SF_WIDGETS.has(w);
}
function sfTab(p){return p["x-ui-tab"]?textOf(p["x-ui-tab"]):i18n(SF_MAIN)}
function sfGroup(p){return p["x-ui-group"]?textOf(p["x-ui-group"]):i18n(SF_GROUP)}
// Значения по умолчанию из схемы: для мастера и формы параметров команды
function sfDefaults(schema){
  const out={};
  sfEntries(schema).forEach(([f,p])=>{if("default"in p&&!p.readOnly&&!p.writeOnly)out[f]=cardClone({v:p.default}).v});
  return out;
}
function sfEnumText(p,x){return p?.["x-enum-labels"]?.[x]?textOf(p["x-enum-labels"][x]):String(x)}
function sfRefName(id){return locName(find(id)?.n||{name:String(id)})}
// Объект со своими полями и без виджета (опции домена `ptz`): форма «Все параметры» показывает его поля, а не JSON
function sfSubForm(p){return sfType(p)==="object"&&!p["x-ui-widget"]&&!!p.properties&&sfEntries(p).length>0}
// Поле объекта по пути «ptz.idleSec»: схема и значение (нет значения — умолчание схемы)
function sfSub(schema,f){return f.split(".").reduce((p,k)=>p?.properties?.[k],{properties:schema?.properties})}
function sfSubGet(vals,f,p){const [k,...r]=f.split(".");let v=vals[k];r.forEach(x=>{v=v?.[x]});return v===undefined&&p?p.default:v}
// Запись поля объекта в черновик: очищенное поле, у которого есть значение сервера, уходит как null (Merge Patch), как у
// поля верхнего уровня; поля только для чтения в правку не идут; пустой объект без значения сервера из черновика уходит
function sfSubSet(tg,f,v,owner){
  const [k,x]=f.split("."),vals=tg.vals,cur=cardClone({v:vals[k]||{}}).v,props=sfSub(tg.schema,k)?.properties||{},srv=unitProps.get(owner)?.[k];
  Object.keys(cur).forEach(y=>{if(props[y]?.readOnly)delete cur[y]});
  if(v===undefined){if(srv?.[x]!==undefined)cur[x]=null;else delete cur[x]}else cur[x]=v;
  if(!Object.keys(cur).length&&srv===undefined)delete vals[k];else vals[k]=cur;
}
// Значение поля словами: для плана «было → станет» и полей только для чтения
function sfText(p,v,isSet){
  if(p.writeOnly)return v!=null&&v!==""?"••••••••":isSet?i18n("задан"):"—";
  if(v===undefined||v===null||v==="")return"—";
  if(sfType(p)==="boolean")return v?i18n("да"):i18n("нет");
  if(p.enum)return sfEnumText(p,v);
  if(Array.isArray(v)&&p.items?.enum)return v.map(x=>sfEnumText(p.items,x)).join(", ")||"—";
  if(sfRef(p))return Array.isArray(v)?v.map(sfRefName).join(", ")||"—":sfRefName(v);
  if(sfWidget(p)==="schedule")return SCHEDS.find(s=>s.id===v)?.name||String(v);
  if(typeof v==="object"&&sfSubForm(p))return sfEntries(p).map(([k,sp])=>`${propLabel(sp,k)}: ${sfText(sp,v[k]===undefined?sp.default:v[k])}`).join("; ");
  if(typeof v==="object")return JSON.stringify(v);
  return String(v)+(p["x-ui-unit"]?" "+i18n(p["x-ui-unit"]):"");
}
// Указатель ошибки → поле формы: /properties/port → port, /params/count → count, /name → name
// schema — схема объекта: указатель в поле объекта, которое форма показывает полями (sfSubForm), даёт путь «ptz.idleSec»
function sfPointer(field,schema){
  const m=String(field||"").match(/^\/(?:properties|params)\/([^/]+(?:\/[^/]+)*)/);
  if(m){
    const seg=m[1].split("/").map(x=>x.replace(/~1/g,"/").replace(/~0/g,"~")),out=[seg[0]];
    let p=schema?.properties?.[seg[0]];
    for(let i=1;i<seg.length&&p&&sfSubForm(p)&&p.properties[seg[i]];i++){out.push(seg[i]);p=p.properties[seg[i]]}
    return out.join(".");
  }
  return String(field||"").replace(/^\//,"").split("/")[0];
}
function sfErrText(schema,e){
  const f=sfPointer(e.field,schema),p=sfSub(schema,f),lb=f==="name"?i18n("Имя"):propLabel(p,f),x=e.params||{};
  const why={maximum:`${i18n("не больше")} ${x.limit}`,exclusiveMaximum:`${i18n("меньше")} ${x.limit}`,minimum:`${i18n("не меньше")} ${x.limit}`,
    exclusiveMinimum:`${i18n("больше")} ${x.limit}`,maxLength:`${i18n("не длиннее")} ${x.limit} ${i18n("симв.")}`,minLength:`${i18n("не короче")} ${x.limit} ${i18n("симв.")}`,
    maxItems:`${i18n("не больше")} ${x.limit} ${i18n("шт.")}`,minItems:`${i18n("не меньше")} ${x.limit} ${i18n("шт.")}`,pattern:i18n("не по образцу"),
    required:i18n("обязательно"),enum:i18n("нет в списке"),type:i18n("не того типа")}[x.keyword];
  return`${lb}: ${why||e.message||problemText(e.code)}`;
}
// Кандидаты для ссылки x-ref {implements} или {kinds}: объекты кэша этих профилей или этих видов (считыватели зоны СКУД,
// зоны группы); текущее значение — даже если его в кэше нет
// self — объект формы: ссылка на себя не предлагается, scope: domain — только объекты его области
function sfRefOpts(p,v,self){
  const r=sfRef(p),want=r?.implements||[],kinds=r?.kinds||[],cur=new Set(v==null?[]:[].concat(v)),out=[],dom=self&&r?.scope==="domain"?nodeDomainId(self):null;
  walkAll(n=>{const kn=nodeKind(n),k=KINDS.get(kn);if(k&&(want.some(x=>(k.implements||[]).includes(x))||kinds.includes(kn))&&n!==self&&(!dom||nodeDomainId(n)===dom))out.push([n.id,locName(n)])});
  cur.forEach(id=>{if(!out.some(([x])=>x===id))out.push([id,sfRefName(id)])});
  return out;
}
// Поля этих форм принадлежат объекту owner: ссылка не предлагает сам объект
const SF_OWNER_SCOPES=new Set(["card","xcard","drv"]);
// Поле формы. scope: card — карточка объекта (data-sf), wiz — мастер (data-sw), act — параметры команды (data-ap)
function sfFieldHtml(scope,owner,f,p,v,o={}){
  const at="data-"+SF_ATTR[scope],ev=(e)=>onEv(e,["sfInput",scope,owner,f,onEv.el]);
  const unit=p["x-ui-unit"]?` <span class="sub">${escHtml(i18n(p["x-ui-unit"]))}</span>`:"";
  const lab=`<label>${escHtml(o.label||propLabel(p,f))}${o.req?" *":""}${unit}</label>`;
  const bad=o.err?` class="bad sf-bad" data-tip="${escHtml(o.err)}"`:"";
  const notes=[];
  if(o.err)notes.push(`<span class="bk-bad">${escHtml(o.err)}</span>`);
  if(o.inh)notes.push(`${i18n("унаследовано")}: ${escHtml(i18n({unit:"от объекта",domain:"от домена",default:"по умолчанию"}[o.inh.from]||o.inh.from))}`);
  if(p["x-bound-to"]){const b=o.schema?.properties?.[p["x-bound-to"]];notes.push(`${i18n("смена сбросит")} «${escHtml(propLabel(b,p["x-bound-to"]))}»`)}
  if(p["x-ui-advanced"])notes.push(i18n("для опытных"));
  if(o.only)notes.push(`<span data-only-here>${i18n("сверх профиля")}</span>`);
  if(o.newer)notes.push(`<span data-prof-newer>${i18n("новое в версии профиля")} ${escHtml(o.newer)}</span>`);
  if(o.manual)notes.unshift(`<span class="sf-manual">${lu("triangle-alert",12)} ${i18n(o.ro?"Не задано. Задать значение в окне детектора.":"Не задано. Задать значение вручную.")}</span>`);
  if(o.kindNote)notes.push(i18n("Вид детектора меняют в настройке"));
  const desc=o.desc&&p.description?`<small class="sub cs-hint">${escHtml(i18n(p.description))}</small>`:"";
  const hint=desc+(notes.length?`<small class="sub">${notes.join(" · ")}</small>`:"");
  const w=sfWidget(p),t=sfType(p);
  if(o.ro){
    const txt=typeof v==="object"&&v!==null?JSON.stringify(v):sfText(p,v,o.set);
    const big=txt.length>60;
    return`<div>${lab}${big?`<textarea ${at}-ro="${escHtml(f)}" rows="2" readonly disabled>${escHtml(txt)}</textarea>`
      :`<input type="text" ${at}-ro="${escHtml(f)}" value="${escHtml(txt)}" readonly disabled>`}${hint}</div>`;
  }
  if(w==="switch")return`<div class="ln ln-sw"><div>${escHtml(propLabel(p,f))}${hint}</div><div class="sw ${v?"on":""}" role="switch" tabindex="0" aria-checked="${v?"true":"false"}" ${at}="${escHtml(f)}" ${onEv("click",["sfToggle",scope,owner,f])}></div></div>`;
  if(w==="select"||(w==="ref"&&t!=="array")||w==="schedule"){
    const opts=w==="ref"?sfRefOpts(p,v,SF_OWNER_SCOPES.has(scope)?find(owner)?.n:null):w==="schedule"?SCHEDS.map(s=>[s.id,s.name]):(p.enum||[]).map(x=>[x,sfEnumText(p,x)]);
    const none=w!=="select"||sfNullable(p)||v==null||o.emptyLabel?`<option value="" ${v==null||v===""?"selected":""}>${o.emptyLabel?escHtml(i18n(o.emptyLabel)):"—"}</option>`:"";
    return`<div>${lab}<select ${at}="${escHtml(f)}"${bad} ${ev("change")}>${none}${opts.map(([x,l])=>`<option value="${escHtml(x)}" ${x===v?"selected":""}>${escHtml(l)}</option>`).join("")}</select>${hint}</div>`;
  }
  if(w==="ref"){
    const cur=new Set(v||[]);
    return`<div>${lab}<select multiple size="4" ${at}="${escHtml(f)}"${bad} ${ev("change")}>${sfRefOpts(p,v,SF_OWNER_SCOPES.has(scope)?find(owner)?.n:null).map(([x,l])=>`<option value="${escHtml(x)}" ${cur.has(x)?"selected":""}>${escHtml(l)}</option>`).join("")}</select>${hint}</div>`;
  }
  if(w==="multiselect"){
    const cur=new Set(v||[]),it=p.items||{};
    // Класс одной строкой: второй атрибут class браузер отбрасывает, и подсветка ошибки (.sf-multi.sf-bad) пропадала
    return`<div>${lab}<div class="sf-multi${o.err?" bad sf-bad":""}" ${at}="${escHtml(f)}"${o.err?` data-tip="${escHtml(o.err)}"`:""}>${(it.enum||[]).map(x=>`<label class="chk"><input type="checkbox" value="${escHtml(x)}" ${cur.has(x)?"checked":""} ${ev("change")}> ${escHtml(sfEnumText(it,x))}</label>`).join("")}</div>${hint}</div>`;
  }
  if(w==="textarea")return`<div class="sf-wide">${lab}<textarea rows="3" ${at}="${escHtml(f)}"${bad} ${p.maxLength?`maxlength="${p.maxLength}"`:""} ${ev("input")}>${escHtml(v??"")}</textarea>${hint}</div>`;
  if(w==="password")return`<div>${lab}<input type="password" autocomplete="new-password" ${at}="${escHtml(f)}"${bad} value="${escHtml(v??"")}" placeholder="${escHtml(o.set?i18n("задан. Чтобы изменить, ввести новый"):"")}" ${ev("input")}>${hint}</div>`;
  if(w==="number"){
    const lim=[["min",p.minimum],["max",p.maximum]].filter(([,x])=>x!=null).map(([k,x])=>`${k}="${x}"`).join(" ");
    return`<div>${lab}<input type="number" step="${t==="integer"?1:"any"}" ${lim} ${at}="${escHtml(f)}"${bad} value="${escHtml(v??"")}" ${ev("input")}>${hint}</div>`;
  }
  if(SF_JSON.has(w)||t==="array"||t==="object")return`<div>${lab}<input type="text" ${at}="${escHtml(f)}"${bad} value="${escHtml(v==null?"":JSON.stringify(v))}" ${ev("input")}>${hint}</div>`;
  // Метка format: server-folder и server-file — путь на сервере, у поля «Обзор…» (окно выбора файла и папки на сервере)
  const pick=p.format==="server-folder"||p.format==="server-file"?spBtn({mode:p.format==="server-file"?"file":"folder",allowNew:p.format==="server-folder",sid:SF_OWNER_SCOPES.has(scope)?String(srv(owner)?.id||""):""}):"";
  const inp=`<input type="text" ${at}="${escHtml(f)}"${bad} value="${escHtml(v??"")}"${o.ph?` placeholder="${escHtml(o.ph)}"`:""} ${p.maxLength?`maxlength="${p.maxLength}"`:""} ${pick?`data-sp="sf:${escHtml(scope)}:${escHtml(owner)}:${escHtml(f)}"`:""} ${ev("input")}>`;
  return`<div>${lab}${pick?`<div class="gb-in">${inp}${pick}</div>`:inp}${hint}</div>`;
}
// Значение из поля формы по схеме; бросает, если текст JSON не разобрать
function sfParse(p,el){
  const w=sfWidget(p),t=sfType(p);
  if(w==="multiselect"){const box=el.closest(".sf-multi");return[...box.querySelectorAll("input:checked")].map(x=>x.value)}
  if(el.multiple)return[...el.selectedOptions].map(o=>o.value);
  const s=el.value;
  if(w==="password")return s===""?undefined:s;
  if(s===""&&(sfNullable(p)||w==="ref"||w==="schedule"||t==="integer"||t==="number"))return sfNullable(p)||w==="ref"||w==="schedule"?null:undefined;
  if(s===""&&w==="select"&&!(p.enum||[]).includes(""))return undefined;
  if(t==="integer"||t==="number")return Number(s);
  if(SF_JSON.has(w)||t==="array"||t==="object")return s.trim()===""?undefined:JSON.parse(s);
  return s;
}
// Куда пишет поле: свойства узла (черновик карточки), значения мастера, параметры команды
function sfTarget(scope,owner){
  if(scope==="card"){const n=find(owner)?.n;return n?{schema:schemaOf(n),vals:n.props||(n.props={})}:null}
  if(scope==="xcard"){const n=find(owner)?.n;return n?{schema:KINDS.get(nodeKind(n))?.schema,vals:xpropsVals(n)}:null}
  if(scope==="drv")return drvTarget(owner);
  if(scope==="wiz")return swd?{schema:swdSchema(),vals:swd.props}:null;
  if(scope==="dcf"||scope==="dcr")return dcFormTarget(scope,owner);
  if(scope==="dwr")return dwRuleTarget(owner);
  // Поля модели в форме «По адресу»: значения — m.kp, пока поле не тронули, переключатель берёт умолчание схемы
  if(scope==="mdl"){
    const m=wizd?.manual;if(!m)return null;
    const ps=modelSchema(m),kp=m.kp||(m.kp={});
    return{schema:{properties:ps},vals:new Proxy(kp,{get:(t,f)=>t[f]??(typeof f==="string"?ps[f]?.default:undefined)})};
  }
  if(scope==="act")return actd?{schema:actd.desc.params,vals:actd.params}:null;
  if(scope==="rule"){const a=curRule()&&ruleThenAt(curRule(),owner),k=a&&actionKind(a);return k?.params?{schema:k.params,vals:a.args||{}}:null}
  return null;
}
function sfChanged(scope,owner,f){
  if(scope==="card"||scope==="xcard"){
    const e=schemaErrs.get(owner);if(e){delete e[f];delete e[f.split(".")[0]]}
    setD(true);cancelAnimationFrame(cardFootRaf);cardFootRefresh();
  }else if(scope==="drv")drvChanged(owner,f);
  else if(scope==="wiz")delete swd.errs[f];
  else if(scope==="mdl")modelChanged(f);
  else if(scope==="act")delete actd.errs[f];
  else if(scope==="dcf"||scope==="dcr")dcFormChanged(owner,f);
  else if(scope==="dwr")dwSoon();
}
function sfInput(scope,owner,f,el){
  const tg=sfTarget(scope,owner);if(!tg)return;
  const p=sfSub(tg.schema,f)||{};
  let v;
  try{v=sfParse(p,el)}catch(e){el.classList.add("bad","sf-bad");el.dataset.tip=i18n("Не разобрать: нужен JSON");return}
  el.classList.remove("bad","sf-bad");el.removeAttribute("data-tip");
  if(scope==="rule"){ruleParamSet(owner,f,v);return}
  if(f.includes("."))sfSubSet(tg,f,v,owner);
  else if(v===undefined)delete tg.vals[f];else tg.vals[f]=v;
  sfChanged(scope,owner,f);
}
function sfToggle(scope,owner,f){
  const tg=sfTarget(scope,owner);if(!tg)return;
  if(scope==="rule"){ruleParamSet(owner,f,!tg.vals[f]);return}
  const on=f.includes(".")?!sfSubGet(tg.vals,f,sfSub(tg.schema,f)):!tg.vals[f];
  if(f.includes("."))sfSubSet(tg,f,on,owner);else tg.vals[f]=on;
  document.querySelectorAll(`[data-${SF_ATTR[scope]}="${CSS.escape(f)}"]`).forEach(el=>{el.classList.toggle("on",on);el.setAttribute("aria-checked",on?"true":"false")});
  sfChanged(scope,owner,f);
}
function schemaName(el){
  const n=find(sel)?.n;if(!n)return;
  n.name=el.value;
  const e=schemaErrs.get(n.id);if(e)delete e.name;
  setD(true);cancelAnimationFrame(cardFootRaf);cardFootRefresh();
}
// Вкладки карточки: x-ui-tab в порядке полей; первая — «gen», как у ручных экранов
function schemaTabs(n){
  const labels=[];
  sfEntries(schemaOf(n)).forEach(([,p])=>{if(p["x-transient"])return;const l=sfTab(p);if(!labels.includes(l))labels.push(l)});
  if(!labels.length)labels.push(i18n(SF_MAIN));
  return labels.map((l,i)=>[i?"sf"+i:"gen",l]);
}
// «Страница плагина»: setupUi {url?, kinds, mode}. mode tab — новая вкладка. Ссылка — только с отметкой setupUi в
// Unit.capabilities (у человека есть право edit). Есть url — постоянный адрес с ?type=&id=&lang=; нет url — адрес на одно
// открытие из POST /units/{uid}/setup-ui
function schemaPluginLink(n){
  const kind=nodeKind(n),su=KINDS.get(kind)?.setupUi;
  if(!su||(su.mode&&su.mode!=="tab")||(su.kinds&&!su.kinds.includes(kind))||!(n._caps||[]).includes("setupUi"))return"";
  if(!su.url)return`<button type="button" class="btn s" data-plugin ${onEv("click",["schemaPluginOpen",n.id])}>${lu("external-link")}${i18n("Страница плагина")}</button>`;
  const url=String(su.url);
  if(/^\s*(javascript|data|vbscript):/i.test(url))return"";
  const q=new URLSearchParams({type:kind,id:n.id,lang:uiLang}).toString();
  return`<a class="btn s" data-plugin href="${escHtml(url+(url.includes("?")?"&":"?")+q)}" target="_blank" rel="noopener">${lu("external-link")}${i18n("Страница плагина")}</a>`;
}
// Вкладку открывают сразу, по клику: после ответа сервера браузер её уже не откроет. Адрес приходит позже
async function schemaPluginOpen(id){
  const w=window.open("about:blank","_blank");
  if(w)w.opener=null;
  let r;
  try{r=await API.post(`/units/${encodeURIComponent(id)}/setup-ui`,{})}catch(e){if(w)w.close();toast(problemText(e));return}
  if(/^\s*(javascript|data|vbscript):/i.test(String(r.url))){if(w)w.close();toast(i18n("Сервер прислал адрес, который консоль не открывает"));return}
  if(w)w.location.href=r.url;else window.open(r.url,"_blank","noopener");
}
function schemaHeadHtml(n,k){
  const o=k?.origin||{},from=o.plugin?`${i18n("плагин")} ${escHtml(o.plugin)}${o.pluginVersion?" "+escHtml(o.pluginVersion):""}`:"";
  const plug=schemaPluginLink(n);
  return`<div class="nt" data-schema-head>${i18n("Вид")}: <b>${escHtml(kindText(nodeKind(n)))}</b>${from?` · ${from}`:""}${k?"":` · ${i18n("описания вида нет, поэтому только просмотр")}`}${plug?` <span class="tfoot-gap"></span>${plug}`:""}</div>`;
}
// Наблюдаемое состояние (status.observed): только просмотр, по ключам
function schemaStateHtml(n){
  const st=n._st||{},obs=st.observed||{},rows=[];
  // Код связи сервер отдаёт как есть: «unknown» — связь ещё не проверяли
  if(st.link)rows.push([i18n("Связь"),i18n(st.link==="online"?"на связи":st.link==="offline"?"нет связи":st.link==="unknown"?"нет данных":st.link)]);
  const ss=KINDS.get(nodeKind(n))?.statusSchema?.properties||{};
  Object.entries(obs).forEach(([k,v])=>rows.push([propLabel(ss[k],k),typeof v==="boolean"?(v?i18n("да"):i18n("нет")):typeof v==="object"?JSON.stringify(v):String(v)]));
  // Условие Applied: сервер применил последнюю правку или ещё нет. Другие условия — как пришли
  (st.conditions||[]).forEach(c=>{
    if(c.type==="Applied"&&!c.message&&(c.status==="true"||c.status==="false"))rows.push([i18n("Настройки применены"),i18n(c.status==="true"?"да":"нет")]);
    else rows.push([c.type||c.code||"",c.message||c.status||""]);
  });
  if(!rows.length)return"";
  return`<div class="card" data-schema-state><div class="ch">${i18n("Состояние")}</div><div class="cb">${rows.map(([k,v])=>`<div class="ln"><span class="sub">${escHtml(k)}</span><b>${escHtml(v)}</b></div>`).join("")}</div></div>`;
}
function schemaFormHtml(n,tabId){
  const kind=nodeKind(n),k=KINDS.get(kind),schema=schemaOf(n);
  const tabs=schemaTabs(n),cur=(tabs.find(([id])=>id===tabId)||tabs[0])[1],first=cur===tabs[0][1];
  // Без описания вида: свойства — только для чтения, как пришли
  const list=schema?sfEntries(schema):Object.keys(n.props||{}).sort().map(f=>[f,{}]);
  const groups=new Map();
  list.forEach(([f,p])=>{
    if(p["x-transient"]||(kind===TRK_KIND&&(f==="sources"||f==="mapIds"))||(schema&&sfTab(p)!==cur))return;
    const g=sfGroup(p);(groups.get(g)||groups.set(g,[]).get(g)).push([f,p]);
  });
  const err=schemaErrs.get(n.id)||{},req=new Set(schema?.required||[]);
  const nameH=first&&kindCan(kind,"rename")&&can("patchUnit")?`<div><label>${i18n("Имя")}</label><input type="text" data-sf-name value="${escHtml(n.name??"")}"${err.name?` class="bad sf-bad" data-tip="${escHtml(err.name)}"`:""} ${onEv("input",["schemaName",onEv.el])}></div>`:"";
  let out=first?schemaHeadHtml(n,k):"",lead=nameH;
  if(!groups.size&&first)groups.set(i18n(SF_GROUP),[]);
  groups.forEach((fs,g)=>{
    const fh=([f,p])=>sfFieldHtml("card",n.id,f,p,n.props?.[f],{ro:!k||!!n.derived||!can("patchUnit")||sfReadOnly(p),set:!!n._sec?.[f],err:err[f],inh:n._inh?.[f],req:req.has(f),schema});
    // «Включён» — первым в первой карточке, до имени (docs/design-rules.md, «Переключатель «Включён» — первым…»)
    const en=lead?fs.filter(([f])=>f==="enabled"):[],enH=en.map(fh).join(""),body=fs.filter(x=>!en.includes(x)).map(fh).join("");
    out+=`<div class="card" data-schema-card><div class="ch">${escHtml(g)}</div><div class="cb"><div class="g g-form">${enH}${lead}${body||(lead?"":`<span class="sub">${i18n("Полей нет")}</span>`)}</div></div></div>`;
    lead="";
  });
  if(first)out+=(kind===TRK_KIND?trkSourcesHtml(n):"")+unitActionsHtml(n)+kindActionsHtml(n)+discoverHtml(n)+schemaStateHtml(n);
  return out;
}
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({cardRegister,kindsRescreen,partNoteToggle,schemaName,schemaPluginOpen,sfInput,sfToggle,unitAction});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,DET_SRV_KINDS,FIELD_LABELS,i18n,layoutsApply,LB,locName,lu,onEv,onReg,open,SEARCH_FIELDS,
  SEARCH_FIELDS_BASE,searchMatchCache,sel,SRV_SVC_TYPES,treeMatchCache,TYPE_FILTERS,TYPE_FILTERS_BASE,uiLang,WIZ,
  WIZ_KIND_TEXT} from "./boot.js";
import {actd,discoverHtml,draftKidMeta,draftKidSet,draftKidSnaps,draftSrvSet,hwApplyArchive,hwApplyDevice,
  hwApplyDomain,hwApplyFolder,hwApplyServer,hwApplyVolume,hwFolderIds,hwFresh,hwFull,hwReparent,KIND_PROFILES,
  kindActionsHtml,nodeCreate,pfw,problemText,profHideRefresh,swd,swdSchema,TRK_KIND,trkSourcesHtml,unitAbsentMeta,
  unitActionsHtml,unitProps,xpropsVals} from "./schema-forms.js";
import {SUI_PROTO} from "./subsystem-pages.js";
import {arch,CAPS_SECTIONSSet,clockText,nodeDomainId,refArchKindsSet,ruleThenAt,SERVER_GPU,
  sysOptsApply} from "./system-model.js";
import {autoRef,autoRefLists,cam,DET_TRIG_OWNSet,DET_TYPESSet,expRefReset,find,hwIdxDrop,idxGuardFlush,isUnallocated,
  kids,path,refDetKinds,refDetKindsSet,refStorageSet,remakeAcfa,srv,walkAll} from "./automation-server.js";
import {cardBaseSet,cardClone,cardDiff,cardDraft,cardFolders,cardFootRaf,cardFootRefresh,cardRestore,
  draftOwn} from "./drafts.js";
import {aside,escHtml,setD,toast,toastDrop,toastList} from "./nav-toasts.js";
import {fld,fldRo,fs,mainSeen,pick,renderTreeSoon,treeReset} from "./tree.js";
import {archScope} from "./arch-table.js";
import {gear} from "./card-tabs.js";
import {plural} from "./pager.js";
import {drvChanged,drvTarget} from "./devices.js";
import {dwRuleTarget,dwSoon} from "./detectors.js";
import {dcFormChanged,dcFormTarget} from "./detector-wizard.js";
import {allNodes} from "./camera-frame.js";
import {actionKind,curRule,ruleCatFromKinds,ruleParamSet} from "./rules.js";
import {SCHEDS} from "./schedules-modes.js";
import {accClassesFromKinds,accRefApply} from "./access-roles.js";
import {wizd} from "./journal.js";
import {autoRulesOn,spBtn} from "./storage.js";
import {modelChanged,modelSchema} from "./device-add.js";
import {opFollow} from "./shell.js";
import {ARCHIVE_PATCH,cp,DEVICE_PATCH,DOMAIN_PATCH,opKey,SERVER_PATCH,VOLUME_PATCH} from "./queue.js";
export {ACS_TYPES,API,apiLoggedOut,apiLoggedOutSet,apiPartial,apiStarting,apiUnauthorized,archNode,AUTO_RULES_PATHS,
  autoRulesPath,bytesText,can,canAdd,canCreateKind,canDeleteAny,canDeleteKind,canDeleteNode,canSet,canWrite,CAPS,
  capsApply,capsLoad,CARD_KEYS,CARD_PROFILES,CARD_SCREENS,cardCallOf,cardCallRun,cardCoreView,cardFn,cardFns,cardFor,
  cardForm,cardHas,cardMissing,cardOp,cardRegister,cardRegistered,CARDS,cardTabs,cardText,CODE_SCREENS,CREATE_PROFILE,
  DET_AK,DET_AK_CLASH,DET_AK_EV,DET_AK_OWN,DET_KIND_CODE,DET_KIND_RU,detAkClash,detAkClashSet,detAkClashText,
  detAkEvText,detAkFamSet,detAkOn,detSchemaGot,detSrvOf,DEV_API,DEV_FLD,DEV_FLD_API,DEV_KEY,DEV_NUM,DEV_SKIP,
  DEV_WITH_KIDS,devFld,deviceToUnit,devNode,domains,domNode,draftCarry,EMAIL_MODE_CODE,EMAIL_MODE_RU,folderNode,GB,
  HAND_SCREENS,handCam,handOf,handScreen,handScreenOf,hasStreams,hwApplySchema,hwApplyUnit,hwIdx,hwIdxGen,hwIdxGenSet,
  hwIdxSet,hwSetStreams,hwStreamsGet,hwStreamsRead,hwVer,IDX_GUARD,inFolders,INFRA_SCREENS,isOpReply,isSchemaKind,
  isSchemaNode,isUnitNode,KEEP_SCHEMA,kindAction,kindActionOn,kindActionSet,kindCan,kindHasProp,kindProps,KINDS,
  kindsApply,kindsBusy,kindsChanged,kindsEtag,kindsLike,kindsLoad,kindsOfScreen,kindsRefApply,kindsRescreen,
  kindsSlicesChanged,kindText,kindToCreate,LIM,nodeKind,nodeProps,nodeRescreen,nodeToUnit,NORM_CODE,NORM_RU,
  OP_POLL_MS,opFailItem,opItem,opItems,opRun,opRunRows,opSettle,opTarget,pageMeta,PART_WHAT,partCardHtml,partGone,
  partGoneOf,partNoteHtml,partNotePaint,partNoteToggle,partNoteWords,partOpen,partTableHtml,profileKinds,
  PROFILES_KNOWN,propLabel,REF_LAST,refDeviceTypes,refScenKinds,refScenKindsSet,refWritable,rescreenNote,ROLE_CODE,
  ROLE_RU,ROW_PROPS,rowTrim,schemaErrRaw,schemaErrs,schemaFormHtml,schemaHeadHtml,schemaName,schemaNode,schemaOf,
  schemaPluginLink,schemaPluginOpen,schemaStateHtml,schemaTabs,SCREEN_OF_PROFILE,screenActionKind,screenActionOn,
  screenFor,screenPageStep,screenPageStepSet,screenType,searchFieldApi,SERVER_DISKS,servers,setToPatch,SF_ATTR,
  SF_GROUP,SF_JSON,SF_MAIN,SF_OWNER_SCOPES,SF_WIDGETS,sfChanged,sfDefaults,sfEntries,sfEnumText,sfErrText,sfFieldHtml,
  sfGroup,sfInput,sfNullable,sfParse,sfPointer,sfReadOnly,sfRef,sfRefName,sfRefOpts,sfSub,sfSubForm,sfSubGet,sfSubSet,
  sfTab,sfTarget,sfText,sfToggle,sfType,sfWidget,SRV_FLD,SRV_FLD_API,srvNode,streamRec,SVC_TYPES,TB,TEXT_KEYS,textOf,
  treeUnit,typeIn,unitAction,unitFullApply,unitFullGet,unitNode,unitRec,unitsAll,unitsByIds,unitsCreate,unitsDelete,
  unitsStepsNow,unitsStepsNowSet,VOL_COPY,volNode,wizKind};
