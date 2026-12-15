// ── Права ──────────────────────────────────────────────────────────────────
// Раздел перенесён из модуля Access веб-конфигуратора и доработан по образцу
// корпоративных систем управления доступом и модели прав Axxon
// (axxonsoft/bl/security): карточка пользователя, проверка «кто видит
// объект», наследование прямо в матрице, копирование и
// сравнение ролей, история, проверка, сроки, защита от самоблокировки и
// последствия в людях перед применением.
// Права выдаются на папки «Оборудования»; корневая папка — сам домен.
// Все правки — в черновик, на «сервер» они уходят только через «Применить…».
// Кто вошёл — с сервера (GET /me): appLoad
let ACC_ME="";
function ACC_MESet(v){return ACC_ME=v}
// Сервер, через который вошла сессия (Me.serverId, контракт 0.39.0): его исключение из домена закрывает сессию. null — система не сообщает
let ME_SERVER=null;
function ME_SERVERSet(v){return ME_SERVER=v}
// Доступ к функциям — по группам, как их читает администратор, а не как они
// лежат в EFeatureAccess.
// Подписи и группы функций по коду. Что есть в системе — reference.access.features
const ACC_FEATURE_TEXT=[
  ["WEB_UI_LOGIN","Вход в веб-интерфейс","Вход и клиент"],["IS_GUARD_ROLE","Роль охранника: клиент в режиме поста","Вход и клиент"],
  ["MINMAX_BUTTON_ALLOWED","Сворачивать клиент в трей","Вход и клиент"],["SHOW_ERROR_MESSAGES","Показывать системные сообщения","Вход и клиент"],
  ["ALLOW_BUTTON_MENU_CAMERA","Меню камеры","Вход и клиент"],["ALLOW_SHOW_TITLES","Показывать титры","Вход и клиент"],
  ["GROUP_PANEL","Панель папок","Вход и клиент"],["OBJECT_PANEL_AND_CAMERA_SEARCH_PANEL","Панель объектов и поиск камер","Вход и клиент"],
  ["DEVICES_SETUP","Настройка устройств","Настройка"],["ARCHIVES_SETUP","Настройка архивов","Настройка"],["DETECTORS_SETUP","Настройка детекторов","Настройка"],
  ["REALTIME_RECOGNITION_SETUP","Настройка распознавания в реальном времени","Настройка"],["PROGRAMMING_SETUP","Настройка автоматизации","Настройка"],
  ["USERS_RIGHTS_SETUP","Настройка прав пользователей","Настройка"],["SETTINGS_SETUP","Настройки системы","Настройка"],["DOMAIN_MANAGING_OPS","Управление доменом","Настройка"],
  ["LAYOUTS_TAB","Раскладки","Раскладки и PTZ"],["CHANGING_LAYOUTS","Редактировать раскладки","Раскладки и PTZ"],
  ["ADD_CAMERA_TO_LAYOUT_IN_MONITORING","Добавлять камеру на раскладку в реальном времени","Раскладки и PTZ"],["EDIT_PTZ_PRESETS","Править предустановки PTZ","Раскладки и PTZ"],
  ["SEARCH","Поиск в архиве","Архив и экспорт"],["COMMENT","Комментарии в архиве","Архив и экспорт"],["EXPORT","Экспорт","Архив и экспорт"],
  ["ALLOW_UNPROTECTED_EXPORT","Экспорт без защиты","Архив и экспорт"],["ALLOW_DELETE_RECORDS","Удалять записи","Архив и экспорт"],
  ["ALLOW_SHOW_PRIVACY_VIDEO_IN_ARCHIVE","Просмотр видео без масок приватности","Архив и экспорт"],["ALLOW_SHOW_FACES_IN_LIVE","Лица в реальном времени","Архив и экспорт"],
  ["CONFIDENTIAL_BOOKMARKS","Конфиденциальные закладки","Архив и экспорт"],
  ["SYSTEM_JOURNAL","Журнал событий","Журнал"]
];
let ACC_FEATURES=ACC_FEATURE_TEXT;
const ACC_FEAT_GROUPS=["Вход и клиент","Настройка","Раскладки и PTZ","Архив и экспорт","Журнал","Прочее"];
const ACC_FEAT_SHORT={WEB_UI_LOGIN:"Вход в веб",DEVICES_SETUP:"Устройства",ARCHIVES_SETUP:"Архивы",DETECTORS_SETUP:"Детекторы",USERS_RIGHTS_SETUP:"Права",PROGRAMMING_SETUP:"Автоматизация",SETTINGS_SETUP:"Настройки",SYSTEM_JOURNAL:"Журнал",DOMAIN_MANAGING_OPS:"Домен",EXPORT:"Экспорт",SEARCH:"Поиск",LAYOUTS_TAB:"Раскладки"};
// Подписи уровней по коду. Сами уровни и их порядок — reference.access.levels:
// от наименьшего доступа к наибольшему, «наибольший» считается по этому порядку.
// Пустое значение — «Не задано».
const ACC_LV_TEXT={
  cam:[["FORBID","Нет"],["ONLY_ARCHIVE","Просмотр архива"],["MON_PROT","Просмотр на охране"],["MON","Просмотр"],["ARCHIVE","Просмотр и архив"],["ARCH_MANAGE","Просмотр и управление архивом"],["FULL","Полный"]],
  tel:[["NO","Нет"],["LOWEST","Самый низкий приоритет"],["LOW","Низкий приоритет"],["NORMAL","Обычный приоритет"],["HIGH","Высокий приоритет"],["HIGHEST","Самый высокий приоритет"]],
  mic:[["FORBID","Нет"],["MON","Прослушивание"],["FULL","Прослушивание и архив"]],
  spk:[["FORBID","Нет"],["PLAY","Воспроизведение"]],
  sens:[["FORBID","Нет"],["VIEW","Состояние"],["MANAGE","Управление"]],
  relay:[["FORBID","Нет"],["VIEW","Состояние"],["MANAGE","Управление"]],
  pos:[["FORBID","Нет"],["TITLES","Титры"],["SEARCH","Титры и поиск по чекам"]],
  acfa:[["FORBID","Нет"],["VIEW","Просмотр"],["MANAGE","Просмотр и управление"],["CONF","Просмотр, управление и настройка"]],
  arch:[["FORBID","Нет"],["FULL","Полный"]],
  vw:[["FORBID","Нет"],["FULL","Управление"]],
  plug:[["FORBID","Нет"],["READ","Чтение"],["WRITE","Чтение и запись"]],
  macro:[["FORBID","Нет"],["FULL","Выполнение"]],
  map:[["FORBID","Нет"],["VIEW","Просмотр"],["SCALE","Просмотр и масштаб"],["FULL","Полный"]],
  alert:[["FORBID","Нет"],["VIEW","Просмотр"],["FULL","Обработка"]],
  bm:[["NO","Нет"],["CREATE","Создавать"],["PROTECT","Создавать и защищать"],["EDIT","Создавать, защищать, править и удалять"]],
  ur:[["NO","Нет"],["DEV","Права на папки и объекты"],["ALL","Все"]]
};
let ACC_LV=ACC_LV_TEXT;
const ACC_LV_HINT={cam:{FORBID:"Камеры нет в списке",ONLY_ARCHIVE:"Только записи, без живого видео",MON_PROT:"Живое видео, пока камера на охране",MON:"Живое видео",ARCHIVE:"Живое видео и записи",ARCH_MANAGE:"Записи можно защищать и удалять",FULL:"Всё, включая PTZ и настройки"},
  sens:{VIEW:"Видеть состояние и события",MANAGE:"Ставить на охрану и снимать"},relay:{VIEW:"Видеть состояние",MANAGE:"Включать и выключать"},
  pos:{TITLES:"Титры поверх живого видео",SEARCH:"Титры и поиск по чекам в архиве"},plug:{READ:"Смотреть данные плагина",WRITE:"Менять настройки и данные"}};
// Типы доступа: колонки матрицы на папки, у каждого — умолчание в роли и
// порог, с которого объект вообще показывается пользователю. Архивы,
// видеостены, плагины и правила автоматизации в папках не лежат — только умолчание и
// права на объект.
const ACC_GF_TEXT=[["cam","Камеры","Видео"],["tel","Телеметрия","Видео"],["mic","Микрофоны","Звук"],["spk","Динамики","Звук"],["sens","Датчики","Автоматика"],["relay","Реле","Автоматика"],["pos","POS и события","Автоматика"],["acfa","СКУД","Безопасность"]];
let ACC_GF=ACC_GF_TEXT;
// Умолчание роли на класс доступа (Role.kindAccess) живёт среди глобальных прав роли под ключом «k:<класс>»: так его
// читают формы, план и сравнение ролей; в запрос оно уходит отдельно — kindAccess (accSplitOwn)
const accDefKey=c=>"k:"+c;
function accSplitOwn(o){
  const g={},ka={};
  Object.entries(o||{}).forEach(([k,v])=>{if(k.startsWith("k:")){if(v)ka[k.slice(2)]=v}else g[k]=v});
  return{g,ka};
}
let ACC_VIS={cam:"ONLY_ARCHIVE",tel:"LOWEST",mic:"MON",spk:"PLAY",sens:"VIEW",relay:"VIEW",pos:"TITLES",acfa:"VIEW",arch:"FULL",vw:"FULL",plug:"READ",macro:"FULL"};
const ACC_DEF_TEXT=[["k:cam","Камеры","cam","Видео"],["k:tel","Телеметрия","tel","Видео"],["k:arch","Архивы","arch","Видео"],
  ["k:mic","Микрофоны","mic","Звук"],["k:spk","Динамики","spk","Звук"],
  ["k:sens","Датчики","sens","Автоматика"],["k:relay","Реле","relay","Автоматика"],["k:pos","POS и источники событий","pos","Автоматика"],["k:macro","Правила автоматизации","macro","Автоматика"],
  ["k:acfa","СКУД","acfa","Безопасность"],["k:vw","Видеостены","vw","Клиент"],["k:plug","Плагины","plug","Клиент"]];
let ACC_DEFS=ACC_DEF_TEXT;
const ACC_DEF_GROUPS=["Видео","Звук","Автоматика","Безопасность","Клиент","Прочее"];
const ACC_GLOB_TEXT=[["map","Карты","map"],["alert","Тревоги","alert"],["bm","Закладки в архиве","bm"]];
let ACC_GLOB=ACC_GLOB_TEXT;
const ACC_RESTR_TEXT=[["watermark","Водяной знак с логином на видео"],["noFaces","Запрет распознавания лиц"],["noLpr","Запрет распознавания номеров"],["noVehicles","Запрет распознавания транспорта"],["noSimilar","Запрет поиска похожих"],["noPwdChange","Запрет смены пароля"],["noClientOpts","Запрет спецнастроек клиента"]];
let ACC_RESTR=ACC_RESTR_TEXT;
// Подсказки к правам и ограничениям о масках
const ACC_FEAT_NOTE={
  ALLOW_SHOW_PRIVACY_VIDEO_IN_ARCHIVE:"Право снимает все маски: маски приватности камер, маски детекторов и маски лиц, номеров и транспорта по ограничениям роли. Без права Client показывает маски на живом видео, в архиве, при экспорте и на снимках.",
  ALLOW_SHOW_FACES_IN_LIVE:"Без права Client закрывает лица на живом видео. Сервер находит лица детектором лиц, поэтому на камере должен быть детектор лиц."
};
const ACC_RESTR_NOTE={
  noFaces:"Сервер находит лица детектором лиц. Если на камере нет детектора лиц, ограничение на этой камере не действует.",
  noLpr:"Действует на камерах с детектором номеров.",
  noVehicles:"Действует на камерах с детектором транспорта."
};
const ACC_FIELD_NAME=Object.fromEntries([...ACC_GF_TEXT.map(([k,t])=>[k,t]),["arch","Архив"],["vw","Видеостена"],["plug","Плагин"],["macro","Правило автоматизации"]]);
// Подпись типа доступа: известные — словарём, классы из описаний видов — подписью строки умолчаний или колонки папок
function accFieldName(f){return ACC_FIELD_NAME[f]||ACC_DEFS.find(d=>d[2]===f)?.[1]||ACC_GF.find(x=>x[0]===f)?.[1]||f}
// Подписи уровней вида без своего класса (view < edit < admin) и классов, чьи уровни описание не подписало
const ACC_LV_GENERIC={view:"Просмотр",edit:"Правка",admin:"Администрирование"};
// Классы доступа вида из описания (UnitKind.access): основной и also. Подпись класса — его label, иначе подпись первого
// вида класса (labelPlural, label). Вид без класса — класс своим кодом, уровни view < edit < admin; строку в ролях такой
// вид получает, если ручного экрана у него нет (объекты плагинов): у остальных видов без класса прав в базе не было
function accKindClasses(kind){
  const k=KINDS.get(kind);if(!k)return null;
  const own=textOf(k.labelPlural)||textOf(k.label)||kind;
  if(k.access?.class)return[{class:k.access.class,levels:k.access.levels||[],levelLabels:k.access.levelLabels,label:textOf(k.access.label)||own},
    ...(k.access.also||[]).map(c=>({class:c.class,levels:c.levels||[],levelLabels:c.levelLabels,label:textOf(c.label)||c.class}))];
  if(isSchemaKind(kind)&&k.shape!=="document"&&(k.parents||[]).length)return[{class:kind,levels:["view","edit","admin"],label:own}];
  return null;
}
function accClassOfUnit(uid){return accKindClasses(nodeKind(find(uid)?.n))?.[0]?.class||null}
// Строки умолчаний роли и уровни — справочник (reference.access) и классы из описаний видов: известный класс — со своей
// подписью и подписями уровней, как были; новый — подписью класса, уровни — access.levels с levelLabels. Уровни не беднеют:
// уровни класса — упорядоченное объединение справочника и всех видов класса. Порядок — справочника, уровень, которого
// там нет, встаёт после, в порядке вида (первого, где он встретился). Вид с урезанным набором уровней ничего не убирает
// Колонки матрицы папок — reference.access.folderFields и классы видов, чьи объекты кладутся в папки (capability folders):
// folderAccess — уровень класса объекта, значит у каждого такого класса своя колонка. Новые — в группе «Прочее», в конце
let accRefA=null,accGfRef=null;
function accClassesFromKinds(){
  const a=accRefA;
  const lv=a?Object.fromEntries(Object.entries(a.levels).map(([k,v])=>[k,v.map(c=>[c,ACC_LV_TEXT[k]?.find(x=>x[0]===c)?.[1]||c])])):Object.fromEntries(Object.entries(ACC_LV_TEXT).map(([k,v])=>[k,v.map(x=>x.slice())]));
  const df=Object.fromEntries(ACC_DEF_TEXT.map(x=>[x[2],x]));
  const defs=a?a.defaults.filter(d=>a.levels[d.levels]).map(d=>df[d.key]||[accDefKey(d.key),d.key,d.levels,"Прочее"]):ACC_DEF_TEXT.slice();
  const seen=new Set(defs.map(d=>d[2]));
  KINDS.forEach((k,kind)=>(accKindClasses(kind)||[]).forEach(c=>{
    const cur=lv[c.class]||(lv[c.class]=[]);
    c.levels.forEach(x=>{
      const label=ACC_LV_TEXT[c.class]?.find(y=>y[0]===x)?.[1]||(c.levelLabels?.[x]?textOf(c.levelLabels[x]):"")||ACC_LV_GENERIC[x]||x,
        had=cur.find(y=>y[0]===x);
      if(!had)cur.push([x,label]);
      else if(had[1]===x&&label!==x)had[1]=label;
    });
    if(!seen.has(c.class)){seen.add(c.class);defs.push([accDefKey(c.class),c.label,c.class,"Прочее"])}
  }));
  const gfs=(accGfRef||ACC_GF_TEXT).slice(),inGf=new Set(gfs.map(f=>f[0]));
  KINDS.forEach((k,kind)=>{if(kindCan(kind,"folders"))(accKindClasses(kind)||[]).forEach(c=>{if(!inGf.has(c.class)&&lv[c.class]){inGf.add(c.class);gfs.push([c.class,c.label,"Прочее"])}})});
  ACC_LV=lv;ACC_DEFS=defs;ACC_GF=gfs;
  accObjCache.clear();
}
// Объект → какие типы доступа к нему применимы; первый — главный, по нему
// считается «видит / не видит». Объекты видов — классы из описания вида
function accObjFieldsAll(n){
  if(handOf(n,"stream"))return null;
  if(KINDS.size&&!["videowall","plugin","macro"].includes(n.type)){const k=nodeKind(n);if(KINDS.has(k))return accKindClasses(k)?.map(c=>c.class)||null}
  switch(n.type){
    case"camera":return["cam","tel"];
    case"mic":return["mic"];
    case"spk":return["spk"];
    case"sensor":return["sens"];
    case"relay":return["relay"];
    case"eventsrc":return["pos"];
    case"archive":return["arch"];
    case"videowall":return["vw"];
    case"plugin":return["plug"];
    case"macro":return["macro"];
  }
  if(handOf(n,"acfa")||n.type.startsWith("acfa_"))return["acfa"];
  return null;
}
// Что не лежит в папках, наследует только умолчание роли.
function accObjFields(n){const f=accObjFieldsAll(n)?.filter(x=>ACC_LV[x]);return f&&f.length?f:null}
const ACC_NOFOLDER=new Set(["archive","videowall","plugin","macro"]);
const ACC_PLUGIN_TEXT=[["faces","Распознавание лиц"],["lpr","Распознавание номеров"],["pos","Отчёты POS"],["maps","Карты и планы"],["bi","Дашборды"]];
let ACC_PLUGINS=ACC_PLUGIN_TEXT;
const ACC_TZ=["В любое время","Рабочие дни 08:00–20:00","Ночная смена 20:00–08:00"];
// Шаблоны мастера «Новая роль» встроены в продукт: списка, страницы и истории
// у них нет, править их из интерфейса нельзя. Мастер лишь заполняет по ним права.
const ACC_TPL_NAME={commissioner:"Пусконаладчик",operator:"Оператор",viewer:"Только просмотр"};
let ACC_TPL={};
let ACC_TZ_CODES=[0,1,2];
let ACC_JOINS=[];
let ACC_PWD={minLength:8,letter:true,digit:true,notLogin:true};
function accTzText(c){return ACC_TZ[c]!=null?i18n(ACC_TZ[c]):String(c)}
let ACC_STALE=90;      // дней без входа — учётная запись считается забытой
let ACC_SOON=7;        // дней до конца срока — предупреждаем заранее
// Флажки-фильтры включены по умолчанию: человек открывает вкладку, чтобы
// увидеть исключения и то, что пользователь видит, а не весь домен.
let ACC=null,accSel="roles",accTab="global";
function accSelSet(v){return accSel=v}
function accTabSet(v){return accTab=v}
let accFoc={r:0,c:0,scope:""},accMxRows=[],accUserFilt="all",accCmp=["op","gd"],accCmpOnly=true;
function accFocSet(v){return accFoc=v}
function accCmpOnlySet(v){return accCmpOnly=v}
// Список пользователей: выбранные строки, срезы «Роль» и «Источник», окна массовых правок.
let accUserSel=new Set(),accMemSel=new Set(),accSelMe=false,accUserRoleFilt="",accUserSrcFilt="",accUserGrpFilt="",accUserO=null,accMemO=null,accBk=null,accAd=null;
function accAdSet(v){return accAd=v}
function accBkSet(v){return accBk=v}
function accSelMeSet(v){return accSelMe=v}
const accSetting={};
function accClone(x){return JSON.parse(JSON.stringify(x))}
function accNoRights(){const o={unr:false,feat:[],ur:"NO",map:"FORBID",alert:"FORBID",bm:"NO",depth:0,restr:{}};ACC_DEFS.forEach(([k,,kind])=>o[k]=ACC_LV[kind]?.[0]?.[0]);return o}
// Шаблон — из справочника; чего система не объявила, в роль не попадает
function accTplOwn(t){
  const o=accClone(ACC_TPL[t][1]),kinds=Object.fromEntries([...ACC_DEFS,...ACC_GLOB].map(x=>[x[0],x[2]]));
  Object.entries(o.kindAccess||{}).forEach(([c,l])=>{o[accDefKey(c)]=l});delete o.kindAccess;
  o.feat=(o.feat||[]).filter(k=>ACC_FEATURES.some(f=>f[0]===k));
  Object.keys(o).forEach(k=>{if(k!=="feat"&&!(ACC_LV[kinds[k]]||[]).some(l=>l[0]===o[k]))delete o[k]});
  return{...accNoRights(),...o};
}
// Справочник прав: что есть в этой системе. Подписи — у формы по коду, незнакомый код показывается как есть
function accRefApply(a){
  if(!a)return;
  const by=list=>Object.fromEntries(list.map(x=>[x[0],x]));
  const ft=by(ACC_FEATURE_TEXT),gf=by(ACC_GF_TEXT),gl=by(ACC_GLOB_TEXT),rs=by(ACC_RESTR_TEXT),pl=by(ACC_PLUGIN_TEXT);
  accGfRef=a.folderFields.filter(f=>a.levels[f]).map(f=>gf[f]||[f,f,"Прочее"]);
  accRefA=a;accClassesFromKinds();
  ACC_FEATURES=a.features.map(c=>ft[c]||[c,c,"Прочее"]);
  ACC_VIS={...a.visibleFrom};
  ACC_GLOB=a.globals.filter(d=>a.levels[d.levels]).map(d=>gl[d.key]||[d.key,d.key,d.levels]);
  ACC_RESTR=a.restrictions.map(c=>rs[c]||[c,c]);
  ACC_PLUGINS=a.plugins.map(c=>pl[c]||[c,c]);
  ACC_TZ_CODES=a.loginSchedules.slice();
  ACC_TPL=Object.fromEntries(a.roleTemplates.map(t=>[t.id,[ACC_TPL_NAME[t.id]||t.id,t.rights]]));
  ACC_STALE=a.staleDays;ACC_SOON=a.expiringSoonDays;ACC_PWD=a.passwordPolicy;ACC_JOINS=a.joins||[];
}
// Без возможности accessUserRights выбора нет: ur следует за функцией «Настройка прав пользователей»
function accOwnOut(o){const c=accClone(o);if(!c.unr&&!can("feature:accessUserRights"))c.ur=c.feat.includes("USERS_RIGHTS_SETUP")?"ALL":"NO";return c}
// Сравнение без учёта порядка ключей и пустых значений: «не задано» и
// отсутствующий ключ — одно и то же.
function accCanon(o){
  if(Array.isArray(o))return JSON.stringify([...o].sort());
  if(o&&typeof o==="object")return JSON.stringify(Object.keys(o).sort().filter(k=>o[k]!==""&&o[k]!=null&&o[k]!==false&&!(Array.isArray(o[k])&&!o[k].length)&&!(typeof o[k]==="object"&&!Array.isArray(o[k])&&accCanon(o[k])==="[]")).map(k=>[k,typeof o[k]==="object"?accCanon(o[k]):o[k]]));
  return JSON.stringify(o);
}
// ── Даты ──
// Тестовые даты считаются от сегодняшнего дня, чтобы макет не старел.
function accLocalIso(d){return`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`}
function accIso(off){const d=new Date();d.setHours(12,0,0,0);d.setDate(d.getDate()+off);return accLocalIso(d)}
function accDays(iso){if(!iso)return null;const a=new Date(iso+"T12:00:00"),b=new Date();b.setHours(12,0,0,0);return Math.round((a-b)/864e5)}
function accFmt(iso){if(!iso)return"";const[y,m,d]=iso.slice(0,10).split("-");return`${d}.${m}.${y}`}
function accFmtT(t){return`${accFmt(t)} ${t.slice(11)}`}
function accAgo(iso){
  if(!iso)return i18n("никогда");
  const n=-accDays(iso);
  if(n<=0)return i18n("сегодня");if(n===1)return i18n("вчера");
  return`${n} ${plural(n,"день|дня|дней")} ${i18n("назад")}`;
}
// Кто ни разу не входил, забыт, если создан давно; у новых есть «created».
function accStale(u){return u.last?-accDays(u.last)>=ACC_STALE:!u.created||-accDays(u.created)>=ACC_STALE}
// Срок роли у пользователя: личный, если роль назначена напрямую, иначе срок группы
// (из нескольких групп — самый поздний; пусто — бессрочно). Действует роль, пока
// не истёк срок хотя бы одного из источников, поэтому «действующий» срок — наибольший.
function accDirUntil(u,rid){return u.until?.[rid]||""}
function accUntils(u,rid,st){
  const a=u.roles.includes(rid)?[accDirUntil(u,rid)]:[];
  accGroupsOf(u,st).forEach(g=>{if(g.roles.includes(rid))a.push(g.until||"")});
  return a;
}
function accEffUntil(u,rid,st){const a=accUntils(u,rid,st);return!a.length||a.includes("")?"":a.reduce((x,y)=>x>y?x:y)}
function accUntil(u,rid,st){return u.roles.includes(rid)?accDirUntil(u,rid):accEffUntil(u,rid,st)}
function accExpired(u,rid,st){const t=accEffUntil(u,rid,st);return!!t&&accDays(t)<0}
function accSoon(u,rid,st){const t=accEffUntil(u,rid,st);return!!t&&accDays(t)>=0&&accDays(t)<=ACC_SOON}
function accDirExpired(u,rid){const t=accDirUntil(u,rid);return!!t&&accDays(t)<0}
function accDirSoon(u,rid){const t=accDirUntil(u,rid);return!!t&&accDays(t)>=0&&accDays(t)<=ACC_SOON}
// Срок самой учётной записи (date_expires у Axxon) — отдельно от сроков назначений.
function accAcctExpired(u){return!!u.expires&&accDays(u.expires)<0}
function accAcctSoon(u){return!!u.expires&&accDays(u.expires)>=0&&accDays(u.expires)<=ACC_SOON}
function accNow(){const d=new Date();return`${accLocalIso(d)} ${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`}

// ── Тестовые данные ──
// Права — с сервера (GET /access): снимок srv и черновик ed поверх него.
// «Применить» уходит пакетом (POST /access/apply), версия — та, от которой строился черновик
let accVer=null;
function accData(){return ACC}
// id новых ролей, пользователей, групп и каталогов — UUID: сервер принимает их как есть
function accNewId(){
  if(window.crypto?.randomUUID)return crypto.randomUUID();
  return"xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g,()=>(Math.random()*16|0).toString(16));
}
// Время прав — «ГГГГ-ММ-ДД ЧЧ:ММ» в часовом поясе системы; на сервере — UTC
function localStamp(iso){
  if(!iso)return"";
  const p=new Intl.DateTimeFormat("en-CA",{timeZone:sysTz,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date(iso));
  const g=k=>p.find(x=>x.type===k)?.value;
  return`${g("year")}-${g("month")}-${g("day")} ${g("hour")}:${g("minute")}`;
}
function stampIso(s){
  if(!s)return null;
  const guess=Date.parse(s.replace(" ","T")+":00Z");
  const off=Date.parse(localStamp(new Date(guess).toISOString()).replace(" ","T")+":00Z")-guess;
  return new Date(guess-off).toISOString().replace(/\.\d{3}Z$/,"Z");
}
// Снимок прав: API → состояние, по которому рисует раздел, и обратно
function accFromApi(a){
  const catName=Object.fromEntries(a.catalogs.map(c=>[c.id,c.name]));
  const st={
    roles:a.roles.map(r=>({id:r.id,n:r.name,comment:r.comment,tz:r.loginSchedule,sup:{role:r.supervision.roleId||"",login:r.supervision.login,export:r.supervision.export},
      own:Object.assign(accClone(r.global),Object.fromEntries(Object.entries(r.kindAccess||{}).map(([c,l])=>[accDefKey(c),l]))),groups:accClone(r.folderAccess),objs:accClone(r.objectAccess)})),
    users:a.users.map(u=>Object.assign({id:u.id,login:u.login,name:u.name,email:u.email,on:u.enabled,roles:u.roleIds.slice(),last:u.lastLoginDate,until:{...u.roleUntil},
      expires:u.expiresDate||"",web:u.webSessions,mobile:u.mobileSessions,ldap:u.catalogId?catName[u.catalogId]||"":"",hasPw:u.hasPassword,pwAdmin:u.passwordByAdmin},u.syncedGroupId?{synced:u.syncedGroupId}:{},u.createdDate?{created:u.createdDate}:{})),
    log:a.history.map(h=>Object.assign({t:localStamp(h.at),who:h.actor,text:h.text},h.roleId?{role:h.roleId}:{},h.roleIds?{roles:h.roleIds.slice()}:{},h.userId?{user:h.userId}:{},h.groupId?{group:h.groupId}:{},{h:localStamp(h.at).slice(11)})),
    groups:a.groups.map(g=>({id:g.id,n:g.name,comment:g.comment,roles:g.roleIds.slice(),until:g.rolesUntil||"",
      src:g.source?{cat:g.source.catalogId,dn:g.source.dn,kind:g.source.kind,status:g.source.status,at:localStamp(g.source.at),msg:g.source.message}:null,members:g.memberIds.slice()})),
    cats:a.catalogs.map(c=>({id:c.id,n:c.name,server:c.host,port:c.port,ssl:c.ssl,bind:c.bindDn,baseDn:c.baseDn,filter:c.filter,attrLogin:c.loginAttr,attrName:c.nameAttr,
      importOthers:c.importOthers,schedule:accClone(c.schedule),status:c.status,at:localStamp(c.lastSyncAt),next:localStamp(c.nextSyncAt),dur:c.durationSec,msg:c.message,
      avail:c.entries.map(e=>({dn:e.dn,n:e.name,kind:e.kind,logins:e.logins.slice()}))}))
  };
  accResolveAll(st);
  return st;
}
function accToApi(st){
  const catId=Object.fromEntries(st.cats.map(c=>[c.n,c.id]));
  return{
    roles:st.roles.map(r=>({id:r.id,name:r.n,comment:r.comment||"",loginSchedule:r.tz||0,supervision:{roleId:r.sup?.role||null,login:!!r.sup?.login,export:!!r.sup?.export},
      global:accOwnOut(accSplitOwn(r.own).g),kindAccess:accSplitOwn(r.own).ka,folderAccess:accClone(r.groups||{}),objectAccess:accClone(r.objs||{})})),
    users:st.users.map(u=>Object.assign({id:u.id,login:u.login,name:u.name,email:u.email||"",enabled:!!u.on,roleIds:u.roles.slice(),roleUntil:{...(u.until||{})},
      lastLoginDate:u.last||null,expiresDate:u.expires||null,webSessions:u.web||0,mobileSessions:u.mobile||0,catalogId:u.ldap?catId[u.ldap]||null:null},
      u.synced?{syncedGroupId:u.synced}:{},u.created?{createdDate:u.created}:{},u.pwd?{password:u.pwd}:{})),
    groups:st.groups.map(g=>({id:g.id,name:g.n,comment:g.comment||"",roleIds:g.roles.slice(),rolesUntil:g.until||null,memberIds:g.members.slice(),
      source:g.src?{catalogId:g.src.cat,dn:g.src.dn,kind:g.src.kind,status:g.src.status,at:stampIso(g.src.at),message:g.src.msg||""}:null})),
    catalogs:st.cats.map(c=>({id:c.id,name:c.n,host:c.server,port:c.port,ssl:!!c.ssl,bindDn:c.bind,hasPassword:true,baseDn:c.baseDn,filter:c.filter,loginAttr:c.attrLogin,
      nameAttr:c.attrName,importOthers:!!c.importOthers,schedule:accClone(c.schedule),status:c.status,lastSyncAt:stampIso(c.at),nextSyncAt:stampIso(c.next),
      durationSec:c.dur||0,message:c.msg||"",entries:(c.avail||[]).map(e=>({dn:e.dn,name:e.n,kind:e.kind,logins:e.logins.slice()}))}))
  };
}
// При старте — только версия, роли и каталоги. Люди, группы, история и объекты ролей читаются при заходе в раздел
function accSkeleton(a){
  return Object.assign({users:[],groups:[],history:[],cellHistory:[]},a,{roles:(a.roles||[]).map(({objectAccessCount,...r})=>Object.assign({objectAccess:{}},r))});
}
let accShown=false,accApplying=false;
// Полная загрузка «Прав» прошла: при запуске консоль читает только роли (accSkeleton), пользователей в accLast ещё нет
let accFullOk=false;
function accFullOkSet(v){return accFullOk=v}
const accCursor={users:null,groups:null,history:null};
// Снимок и первые страницы перечней: история и люди растут, до конца не дочитываются
async function accFetch(){
  const a=accSkeleton(await API.get("/access"));
  const page=(k,field)=>API.get(`/access/${k}`,{limit:LIM.pageMax}).then(r=>{a[field]=r.items;accCursor[field]=r.nextCursor||null});
  await Promise.all([page("users","users"),page("groups","groups"),page("history","history"),page("cell-history","cellHistory")]);
  const raw=await API.get("/access");
  await Promise.all(raw.roles.filter(r=>r.objectAccessCount).map(r=>API.get(`/access/roles/${r.id}/objects`,{limit:LIM.pageMax}).then(l=>{
    a.roles.find(x=>x.id===r.id).objectAccess=Object.fromEntries(l.items.map(x=>[x.objectId,x.levels]));
  })));
  return a;
}
async function accLoad(){
  if(accDenied||!can("getAccess"))return;
  accShown=true;
  try{const a=await accFetch();accDownSet(false);if(!accPlanLines().length)accSetSnapshot(a);accLast=a;accFullOk=true}
  catch(e){if(e?.status===403)accDeniedSet(true);else accDownSet(true)}
}
// Вкладка «Доступ» камеры: «Права» ещё не открывали — консоль загружает их сама. Пока данных нет, вкладка пишет об этом,
// а не «0 из 0» (проход за человека 2026-12-10). true — данных ещё нет
let accCamAsked=false;
function accCamWait(){
  if(accFullOk||accDenied||accDown||!can("getAccess"))return false;
  if(!accCamAsked){accCamAsked=true;accLoad().finally(()=>{accCamAsked=false;if(app==="hw"||app==="rules")paint()})}
  return true;
}
// Роль на весь домен: итог по кластерам. Отказ одного кластера не откатывает прочие, повтор идёт только туда
let accNotApplied=[];
function accSpreadRows(){
  const out=[];
  (accLast?.roles||[]).forEach(r=>(r.spread||[]).forEach(x=>out.push({role:r,cluster:x.cluster,state:x.state})));
  return out;
}
const ACC_SPREAD_RU={local:"правлены на месте",pending:"ещё не дошли",refused:"не применены"};
function accSpreadHtml(){
  const rows=accSpreadRows();if(!rows.length)return"";
  return`<div class="nt bk-warn" id="accSpread"><b>${i18n("Применено не везде")}</b>${rows.map(x=>`<div>${escHtml(x.role.name)} · ${i18n("кластер")} ${escHtml(x.cluster)}: ${i18n(ACC_SPREAD_RU[x.state]||x.state)}</div>`).join("")}
    <button type="button" class="btn s" id="accRetry" ${onEv("click",["accRetry"])}>${i18n("Повторить")}</button></div>`;
}
async function accRetry(){
  const clusters=[...new Set(accSpreadRows().map(x=>x.cluster))];
  if(!clusters.length)return;
  accApplying=true;
  try{
    const res=await API.post("/access/apply",{version:accVer,changes:[],history:[],cellHistory:[],retryClusters:clusters});
    accNotApplied=res.notApplied||[];
    const a=await accFetch();accSetSnapshot(a);accLast=a;accFullOk=true;
    toast(accNotApplied.length?i18n("Применено не везде"):i18n("Изменения применены"));
  }catch(e){toast(problemText(e))}
  finally{accApplying=false;paint()}
}
// Изменения вместо снимка: сравниваются записи, которые форма читала и правила
function accChanges(from,to){
  const out=[];
  const row=r=>{const{objectAccess,...x}=r;return Object.assign(x,{objectAccessCount:Object.keys(objectAccess||{}).length})};
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const list=(kind,a,b,show)=>{
    const was=new Map(a.map(x=>[x.id,x]));
    b.forEach(x=>{if(!was.has(x.id)||!same(show(was.get(x.id)),show(x)))out.push({kind,id:x.id,op:"set",value:show(x)})});
    a.forEach(x=>{if(!b.some(y=>y.id===x.id))out.push({kind,id:x.id,op:"delete"})});
  };
  list("role",from.roles,to.roles,r=>r&&row(r));
  to.roles.forEach(r=>{
    const a=from.roles.find(x=>x.id===r.id)?.objectAccess||{},b=r.objectAccess||{};
    Object.keys(b).forEach(k=>{if(!same(a[k],b[k]))out.push({kind:"roleObject",id:r.id,op:"set",value:{objectId:k,levels:b[k]}})});
    Object.keys(a).forEach(k=>{if(!(k in b))out.push({kind:"roleObject",id:r.id,op:"set",value:{objectId:k,levels:null}})});
  });
  list("user",from.users,to.users,u=>u);
  list("group",from.groups,to.groups,g=>g);
  list("catalog",from.catalogs,to.catalogs,c=>c);
  return out;
}
function accSetSnapshot(a){
  accVer=a.version;
  const srv=accFromApi(a);
  ACC={srv,ed:accClone(srv),cellLog:(a.cellHistory||[]).map(c=>({t:localStamp(c.at),who:c.actor,rid:c.roleId,gid:c.key,f:c.field,from:c.from,to:c.to}))};
}
// Снимок с сервера без того, что ведёт сам сервер (синхронизация каталогов и групп)
function accNoSync(a){
  const x=accClone(a);delete x.version;delete x.history;delete x.cellHistory;
  x.catalogs.forEach(c=>{["status","lastSyncAt","nextSyncAt","durationSec","message","entries"].forEach(k=>delete c[k])});
  x.groups.forEach(g=>{if(g.source)["status","at","message"].forEach(k=>delete g.source[k])});
  return JSON.stringify(x);
}
// Права изменились на сервере: синхронизация — переносится и в черновик; чужое
// «Применить» при открытом черновике — только в снимок, черновик потом получит 412
let accLast=null;
function accLastSet(v){return accLast=v}
const accSyncWait=new Map();
function accRefresh(){
  return(accShown?accFetch():API.get("/access").then(accSkeleton)).then(a=>{
    const clean=!accPlanLines().length,onlySync=accLast&&accNoSync(accLast)===accNoSync(a);
    if(clean)accSetSnapshot(a);
    else{
      const fresh=accFromApi(a);
      accBoth(st=>{
        st.cats.forEach(c=>{const x=fresh.cats.find(y=>y.id===c.id);if(x)["status","at","next","dur","msg","avail"].forEach(k=>c[k]=accClone({v:x[k]}).v)});
        (st.groups||[]).forEach(g=>{const x=fresh.groups.find(y=>y.id===g.id);if(x&&g.src&&x.src)["status","at","msg"].forEach(k=>g.src[k]=x.src[k])});
      });
      if(onlySync)accVer=a.version;
    }
    accLast=a;accFullOk=true;
    accSyncWait.forEach((w,cid)=>{
      const c=accCat(cid),g=w.gid&&accUG(w.gid);
      if((g?g.src?.status:c?.status)==="run")return;
      accSyncWait.delete(cid);
      toast(w.gid?`${i18n("Синхронизация группы")} «${accUGName(w.gid)}» ${i18n("завершена: изменений нет")}`:`${i18n("Синхронизация")} ${w.name} ${i18n("завершена: изменений нет")}`);
    });
    if(app==="acc")paint();
  });
}
function accSt(){return accData().ed}
function accSrv(){return accData().srv}
function accRoles(st){return(st||accSt()).roles}
function accUsers(st){return(st||accSt()).users}
function accRole(id,st){return accRoles(st).find(r=>r.id===id)||null}
function accSrvRole(id){return accRole(id,accSrv())}
function accRoleName(id){return accRole(id)?.n||accSrvRole(id)?.n||id}
function accUser(id,st){return accUsers(st).find(u=>u.id===id)||null}
// Действующие роли — без истёкших назначений; выключенный пользователь или
// истёкшая учётная запись не имеет ни одной. Везде, где считаются люди,
// считаются действующие.
function accUserActive(u){return u.on&&!accAcctExpired(u)}
// Роли пользователя = личные ∪ роли его групп; везде, где считаются люди и
// доступ, берутся они. Личные (u.roles) правят только пути назначения и снятия.
function accGroupsAll(st){return(st||accSt()).groups||[]}
function accUG(id,st){return accGroupsAll(st).find(g=>g.id===id)||null}
function accUGName(id){return accUG(id)?.n||accUG(id,accSrv())?.n||id}
// Группы пользователя: карта «пользователь → группы» строится один раз на состояние
// и сбрасывается в accResolveAll, который зовут после любой правки.
const accGMap=new WeakMap();
function accGroupsOf(u,st){
  st=st||accSt();
  let m=accGMap.get(st);
  if(!m){m=new Map();(st.groups||[]).forEach(g=>g.members.forEach(id=>{(m.get(id)||m.set(id,[]).get(id)).push(g)}));accGMap.set(st,m)}
  return m.get(u.id)||[];
}
function accUserRoles(u,active,st){
  const all=[...new Set([...u.roles,...accGroupsOf(u,st).flatMap(g=>g.roles)])];
  return active?(accUserActive(u)?all.filter(id=>!accExpired(u,id,st)):[]):all;
}
// Откуда у пользователя каждая роль: [{rid, via: null|groupId, until, alsoVia:[groupId]}];
// личные первыми, затем роли групп. Роль, выданная и лично, и группой, — одна запись с via:null.
function accUserRoleSrcs(u,st){
  const out=[],by=new Map();
  u.roles.forEach(rid=>{const o={rid,via:null,until:accDirUntil(u,rid),alsoVia:[]};out.push(o);by.set(rid,o)});
  accGroupsOf(u,st).forEach(g=>g.roles.forEach(rid=>{
    let o=by.get(rid);
    if(!o){o={rid,via:g.id,until:"",alsoVia:[]};out.push(o);by.set(rid,o)}else o.alsoVia.push(g.id);
  }));
  out.forEach(o=>{if(o.via)o.until=accEffUntil(u,o.rid,st)});
  return out;
}
// Подпись «что действует у человека»: роли и их сроки с учётом групп.
function accEffSig(u,st){return accUserRoles(u,false,st).map(id=>id+"|"+accEffUntil(u,id,st)).sort().join(",")}
function accRoleUsers(rid,active,st){return accUsers(st).filter(u=>accUserRoles(u,active,st).includes(rid))}
// Свои роли — по тому, что на сервере: черновик их ещё не поменял.
function accMe(st){return accUsers(st||accSrv()).find(u=>u.login===ACC_ME)}
function accIsOwn(rid){const m=accMe();return!!m&&accUserRoles(m,false,accSrv()).includes(rid)}
function accHasNo(g){return!g.unr&&!g.feat.length}
function accCanSignIn(g){return g.unr||g.feat.includes("WEB_UI_LOGIN")}
function accForbidsDef(g){const c=g[accDefKey("cam")];return!g.unr&&(!c||c==="FORBID")}
function accSummary(g){
  if(g.unr)return i18n("Всё — встроенная роль");
  if(accHasNo(g))return i18n("Права не заданы");
  const keys=ACC_FEATURES.filter(f=>g.feat.includes(f[0])).map(f=>f[0]);
  const main=keys.filter(k=>ACC_FEAT_SHORT[k]).map(k=>i18n(ACC_FEAT_SHORT[k]));
  const rest=keys.length-main.length;
  return main.join(", ")+(rest?` ${i18n("и ещё")} ${rest}`:"");
}
function accLv(kind,v){if(!v)return i18n("Не задано");const x=ACC_LV[kind]?.find(l=>l[0]===v);return x?i18n(x[1]):v}
function accRank(kind,v){return v&&ACC_LV[kind]?ACC_LV[kind].findIndex(l=>l[0]===v):-1}
function accMax(kind,vals){let b="";vals.forEach(v=>{if(v&&accRank(kind,v)>accRank(kind,b))b=v});return b}
// Что дают уровни вместе: наибольший по порядку, а особые пары (reference.access.joins) — уровень
// выше обоих. Так считает сервер: каждая часть системы отдельно, поэтому «Просмотр» и «Просмотр
// архива» вместе — «Просмотр и архив», а не «Просмотр» без архива
function accJoin(kind,vals){
  const set=new Set(vals.filter(Boolean)),all=[...set];
  ACC_JOINS.forEach(j=>{if(j.kind===kind&&j.levels.every(v=>set.has(v)))all.push(j.level)});
  return accMax(kind,all);
}
function accVisible(field,lv){return accRank(field,lv)>=accRank(field,ACC_VIS[field])}
function accDepthText(h){return!h?i18n("без ограничения"):h%24===0?`${h/24} ${plural(h/24,"день|дня|дней")}`:`${h} ${plural(h,"час|часа|часов")}`}
// Итоговые глобальные права роли — её собственные; отдельная копия `g` нужна,
// чтобы остальной код читал одно и то же поле. Пересчитываем после каждой правки.
function accResolve(r){
  const o=r.own;
  r.g={...accNoRights(),...accClone(o),unr:!!o.unr,depth:o.depth||0,restr:{...(o.restr||{})}};
}
function accResolveAll(st){st=st||accSt();accGMap.delete(st);st.roles.forEach(r=>accResolve(r))}

// ── Папки и объекты домена ──
const accGroupCache=new Map(),accObjGroupCache=new Map(),accObjCache=new Map();
function accGroups(dom){
  if(!dom)return domains.flatMap(d=>accGroups(d.id));
  if(accGroupCache.has(dom))return accGroupCache.get(dom);
  const d=domains.find(x=>x.id===dom);
  const rows=[{id:dom,name:d?locName(d):dom,root:true,depth:0,parent:"",dom}];
  const add=(list,depth,parent)=>list.forEach(f=>{rows.push({id:f.id,name:locName(f),depth,parent,dom});add(f.folders||[],depth+1,f.id)});
  add(domainFolders(dom),1,dom);
  accGroupCache.set(dom,rows);return rows;
}
function accGroupRow(id){for(const d of domains){const g=accGroups(d.id).find(r=>r.id===id);if(g)return{...g,dom:d.id}}return null}
function accGroupName(id){const g=accGroupRow(id);return g?(g.root?`${g.name} (${i18n("корневая")})`:g.name):id}
// Папка и папки над ней, ближайшая первой.
function accChain(gid,dom){
  const rows=accGroups(dom),out=[];let id=gid;
  while(id&&!out.includes(id)){out.push(id);id=rows.find(r=>r.id===id)?.parent||""}
  return out;
}
// Объекты, на которые выдаются права: устройства из папок плюс то, что в
// папках не лежит — архивы, видеостены серверов, плагины, правила автоматизации.
function accObjects(dom){
  if(!dom){
    const seen=new Set();
    return domains.flatMap(d=>accObjects(d.id)).filter(n=>!seen.has(n.id)&&seen.add(n.id));
  }
  if(accObjCache.has(dom))return accObjCache.get(dom);
  const out=[];
  walkAll(n=>{if(accObjFields(n)&&n.type!=="archive"&&deviceDomain(n.id)===dom)out.push(n)});
  arch.filter(a=>archDomainId(a)===dom).forEach(a=>out.push(a));
  (domains.find(d=>d.id===dom)?.servers||[]).forEach(s=>out.push({id:"vw:"+s.id,type:"videowall",name:`${i18n("Видеостена")} · ${locName(s)}`}));
  ACC_PLUGINS.forEach(([k,n])=>out.push({id:"plug:"+k,type:"plugin",name:n}));
  rules.forEach(r=>out.push({id:"macro:"+r.id,type:"macro",name:r.name}));
  const known=out.filter(n=>accObjFields(n));
  accObjCache.set(dom,known);return known;
}
function accCams(dom){return accObjects(dom).filter(n=>handCam(n))}
function accObj(id){for(const d of domains){const o=accObjects(d.id).find(x=>x.id===id);if(o)return o}return null}
function accObjDom(id){for(const d of domains){if(accObjects(d.id).some(x=>x.id===id))return d.id}return null}
// Папки объекта: где лежит он сам или его родитель (канал IP-сервера,
// контроллер СКУД). Объект вне папок сидит только в корневой.
function accObjGroups(id,dom){
  dom=dom||accObjDom(id);
  if(!accObjGroupCache.has(dom)){
    const m=new Map();
    const mark=(n,fid)=>{if(!n)return;if(!m.has(n.id))m.set(n.id,new Set());m.get(n.id).add(fid);(n.devices||[]).forEach(d=>mark(d,fid))};
    walkFolders(f=>{if(folderDomain(f.id)!==dom)return;(f.items||[]).forEach(x=>mark(find(x)?.n,f.id))});
    accObjGroupCache.set(dom,m);
  }
  const s=accObjGroupCache.get(dom).get(id);
  return s&&s.size?[...s]:[dom];
}
function accDomName(dom){return escHtml(domainLabel(dom))}
function accObjKind(n){return{camera:"Камера",mic:"Микрофон",spk:"Динамик",sensor:"Датчик",relay:"Реле",eventsrc:"POS / источник событий",archive:"Хранилище",videowall:"Видеостена",plugin:"Плагин",macro:"Правило автоматизации"}[n.type]||LB[n.type]||n.type}
function accObjIc(n){return ic(n.type==="videowall"?"videowall":n.type==="plugin"?"plugin":n.type==="macro"?"macro":n.type)}

// ── Расчёт: права на папки и итоговый доступ ──
function accGv(rid,gid,f,st){return accRole(rid,st)?.groups[gid]?.[f]||""}
function accGvSrv(rid,gid,f){return accGv(rid,gid,f,accSrv())}
// Что действует на объекты папки, когда своего значения нет: значение
// ближайшей папки выше, где оно задано, иначе право роли по умолчанию.
function accInh(rid,gid,f,dom,st){
  const r=accRole(rid,st);if(!r)return{v:"",k:"def"};
  let best=null;
  for(const id of accChain(gid,dom).slice(1)){const v=accGv(rid,id,f,st);if(v){best={id,v};break}}
  if(best)return{v:best.v,k:"grp",g:best.id};
  return{v:r.g[accDefKey(f)]||ACC_LV[f][0][0],k:"def"};
}
// Право на объект → по каждой папке объекта ближайшее заданное значение (сама
// папка, иначе папка над ней и выше), из нескольких папок — наибольшее →
// право роли по умолчанию. Встроенная роль «Администратор» (unr) обходит всё.
// Это ярусы договора may: роль берёт первый ярус, где у неё есть значение.
function accRoleLevel(r,id,field,dom,skipObj){
  dom=dom||accObjDom(id);
  if(r.g.unr)return{lv:ACC_LV[field].at(-1)[0],src:{k:"unr"}};
  const ex=r.objs[id]?.[field];
  if(ex&&!skipObj)return{lv:ex,src:{k:"obj",oid:id,dom}};
  const hits=[],o=accObj(id);
  if(!o||!ACC_NOFOLDER.has(o.type))accObjGroups(id,dom).forEach(via=>{
    const gid=accChain(via,dom).find(g=>r.groups[g]?.[field]);if(!gid)return;
    hits.push({lv:r.groups[gid][field],src:{k:"grp",g:gid,via,dom}});
  });
  if(hits.length){const lv=accJoin(field,hits.map(h=>h.lv));return hits.find(h=>h.lv===lv)||{lv,src:{...hits[0].src,join:hits.map(h=>h.src.g)}}}
  return{lv:r.g[accDefKey(field)]||ACC_LV[field][0][0],src:{k:"def",dom}};
}
function accRoleCam(r,cid,dom){return accRoleLevel(r,cid,"cam",dom)}
// Ссылка «откуда значение»: переход к месту, где оно задано, с подсветкой —
// как переход из поиска по настройкам.
// Переход из «откуда это право» к ячейке: раскрыть домен, открыть вкладку, моргнуть ячейкой
function accJumpRoleGroups(dom,rid,gid,f){accMenuClose();accRevealDomain(dom);accGo("role:"+rid,"groups");accFlashCell(x=>x.gid===gid,f)}
function accJumpGrpRights(gid,rid,f){accMenuClose();accGo("grp:"+gid,"rights");accFlashCell(x=>x.rid===rid,f)}
function accSrcLink(rid,s,f,label){
  const dom=s.dom||domainFilter;
  const go=s.k==="grp"?`accJumpGrp('${rid}','${s.g}','${f}','${dom}')`:s.k==="obj"?`accJumpObj('${rid}','${s.oid}','${dom}')`:`accJumpDef('${rid}','${f}')`;
  return`<button type="button" class="lk acc-src" ${onEv("click",onEv.stop,["accMenuClose"],go)}>${label}</button>`;
}
var accFlashReq=0;
function accFlash(find,keepScroll){
  accFlashReq++;
  // Ожидающая перерисовка дерева — до поиска мест: иначе она заменила бы строку сразу после вспышки
  setTimeout(()=>{renderTreeFlush();const els=find();if(!els||!els.length)return;
    if(!keepScroll)els[0].scrollIntoView({block:"center",inline:"center",behavior:"smooth"});
    els.forEach(el=>{el.classList.remove("acc-flash");el.style.animationDelay="";el._fk=null;el._fc=null;void el.offsetWidth;el.classList.add("acc-flash")});
    setTimeout(()=>els.forEach(el=>el.classList.remove("acc-flash")),2600);
  },30);
}
// Куда попали по ссылке: заголовок открытой страницы, активная вкладка и шаг,
// выбранный пункт дерева. Если переход знает точное место (ячейку, поле,
// строку), подсвечивается только оно.
function accFlashLanding(){
  const at=accFlashReq;
  setTimeout(()=>{if(accFlashReq!==at)return;
    renderTreeFlush();
    const at2=[".hd h1",".hd .tabs .tab.on",".acc-subnav .acc-pill.on","#tree .n.on"],els=()=>at2.map(q=>document.querySelector(q)).filter(Boolean);
    document.querySelector("#tree .n.on")?.scrollIntoView({block:"nearest"});
    if(els().length){accFlash(els,true);flashKeepFor(at2)}
  },40);
}
// Вспышка места прихода переживает перерисовку: paintInto заменяет заголовок, вкладку и строку дерева, и новые
// элементы получают ту же вспышку с того же мига. Ушли на другую страницу (mainKey) или вспышка кончилась — не трогаем
function flashKeepFor(sels){flashKeepSet({sels,key:mainKey(),t0:performance.now()+30})}
function flashReapply(){
  const k=flashKeep;if(!k)return;
  const t=performance.now()-k.t0;
  if(t>=FLASH_MS||k.key!==mainKey()){flashKeepSet(null);return}
  k.sels.forEach(q=>{
    const el=document.querySelector(q);
    if(!el||el.classList.contains("acc-flash"))return;
    el.style.animationDelay=`${-Math.max(0,t)}ms`;el._fk=k;el.classList.add("acc-flash");
    // Снимаем только свою вспышку: новая (accFlash) сбрасывает метку
    setTimeout(()=>{if(el._fk!==k)return;el._fk=null;el.classList.remove("acc-flash");el.style.animationDelay=""},FLASH_MS-t+200);
  });
}
// Переход по ссылке — не по дереву, вкладкам и шагам: им подсветка не нужна,
// место и так под рукой.
function accFromLink(){
  const ev=window.event;if(!ev||ev.type!=="click"||!ev.target?.closest)return false;
  const t=ev.target;
  if(t.closest("#tree,.tabs,.acc-subnav,.rail-tabs,.asw"))return false;
  return!!t.closest(".lk,.cr-link,.mi,tr.click,.acc-chip button,.ch-act");
}
function accFlashCell(pick,f){
  accFlash(()=>{const i=accMxRows.findIndex(pick),j=ACC_GF.findIndex(x=>x[0]===f);if(i<0||j<0)return null;
    const c=accCellAt(i,j);if(!c)return null;accFoc.r=i;accFoc.c=j;return[c,c.parentElement.firstElementChild]});
}
function accJumpGrp(rid,gid,f,dom){
  const inGrp=app==="acc"&&accSel.startsWith("grp:");
  if(app!=="acc")goApp("acc");accRevealDomain(dom);
  if(inGrp){accGo("grp:"+gid,"rights");accFlashCell(x=>x.rid===rid,f)}
  else{accGo("role:"+rid,"groups");accFlashCell(x=>x.gid===gid,f)}
}
function accJumpDef(rid,f){
  if(app!=="acc")goApp("acc");accGo("role:"+rid,"defs");
  accFlash(()=>{const el=document.querySelector(`[data-def="${CSS.escape(accDefKey(f))}"]`);return el?[el]:null});
}
function accJumpObj(rid,oid,dom){
  if(app!=="acc")goApp("acc");accRevealDomain(dom);
  const r=accRole(rid);if(r){listQ.accobj="";const at=accExObjs(r,domainFilter).findIndex(o=>o.id===oid);if(at>=0)pageNo.accobj=Math.floor(at/pageSize)+1}
  accGo("role:"+rid,"objects");
  accFlash(()=>{const el=document.querySelector(`tr[data-oid="${CSS.escape(oid)}"]`);return el?[el]:null});
}
// Между ролями — наибольшее (договор may, шаг 7а): исключение действует только внутри своей роли и
// не отнимает того, что даёт другая роль. Встроенная роль «Администратор» (unr) решает раньше всех.
// by — какое правило решило: "unr", "max", "join" (пара из joins) или "none" (нет ролей).
// noEx — id роли, чьё исключение на этот объект не считать: что было бы без него.
function accEffIn(st,u,id,dom,field="cam",noEx){
  const levels=accUserRoles(u,true,st).map(rid=>accRole(rid,st)).filter(Boolean).map(r=>({r,...accRoleLevel(r,id,field,dom,r.id===noEx)}));
  let top=null;
  levels.forEach(x=>{if(!top||accRank(field,x.lv)>accRank(field,top.lv))top=x});
  const unr=levels.find(x=>x.src.k==="unr"),lv=unr?unr.lv:accJoin(field,levels.map(x=>x.lv))||ACC_LV[field][0][0];
  return{lv,best:unr||top,levels,field,by:unr?"unr":!levels.length?"none":levels.some(x=>x.lv===lv)?"max":"join"};
}
// Строки «Почему так»: уровень каждой роли и итог с правилом, которое решило. Зачёркнуты роли, не
// повлиявшие на итог: другая роль даёт больше, или пользователь — администратор
function accEffWhyHtml(e,field){
  const off=l=>e.by==="unr"?l.src.k!=="unr":e.by==="max"&&accRank(field,l.lv)<accRank(field,e.lv);
  const note=e.by==="unr"?"не учитывается: пользователь — администратор":"не учитывается: другая роль даёт больше прав";
  const lines=e.levels.map(l=>`<li class="${off(l)?"acc-why-off":""}">${i18n("Роль")} «${escHtml(l.r.n)}»: <b>${accLv(field,l.lv)}</b> — ${accSrcText(l,field)}${off(l)?` <span class="sub">(${i18n(note)})</span>`:""}</li>`).join("");
  const how=e.by==="unr"?`${i18n("Итог — встроенная роль")} «${escHtml(e.best.r.n)}» ${i18n("сильнее всего")}:`
    :e.by==="join"?i18n("Итог складывается из двух ролей. Одна роль даёт живое видео, другая — архив:")
    :e.levels.length>1?i18n("Итог — наибольшее значение из всех ролей. Исключение действует только внутри своей роли:")
    :i18n("Итог — значение единственной роли:");
  return{lines,foot:`<p>${how} <b>${accLv(field,e.lv)}</b></p>`};
}
function accEff(u,id,dom,field="cam"){return accEffIn(accSt(),u,id,dom,field)}
function accUserSignIn(u,st){return accUserActive(u)&&accUserRoles(u,true,st).some(id=>{const r=accRole(id,st);return r&&accCanSignIn(r.g)})}
function accSrcText(x,field="cam"){
  if(!x)return i18n("нет действующих ролей");
  const s=x.src,rid=x.r.id;
  if(s.k==="unr")return i18n("встроенная роль: всё");
  if(s.k==="obj")return accSrcLink(rid,s,field,i18n("исключение для объекта"));
  if(s.join)return`${i18n("вместе из папок устройств")} ${s.join.map(g=>accSrcLink(rid,{...s,g,join:null},field,"«"+escHtml(accGroupName(g))+"»")).join(", ")}`;
  if(s.k==="grp")return`${i18n("из папки устройств")} ${accSrcLink(rid,s,field,"«"+escHtml(accGroupName(s.g))+"»")}`+(s.g!==s.via?` <span class="sub">(${i18n("объект лежит в")} «${escHtml(accGroupName(s.via))}»)</span>`:"");
  return accSrcLink(rid,s,field,i18n("право по умолчанию"));
}
// Своё значение одно и то же в двух местах: в роли (Папки устройств) и в
// карточке папки устройств (Права ролей). Где менять — неважно; здесь же —
// кто и когда его поменял.
function accWhyOwnMeta(rid,gid,f,dom){
  const inGrp=accSel.startsWith("grp:"),rn=`«${escHtml(accRoleName(rid))}»`,gn=`«${escHtml(accGroupName(gid))}»`;
  const there=inGrp
    ?`<button type="button" class="lk acc-src" ${onEv("click",onEv.stop,["accJumpRoleGroups",dom,rid,gid,f])}>${i18n("в роли")} ${rn} → ${i18n("Папки устройств")}</button>`
    :`<button type="button" class="lk acc-src" ${onEv("click",onEv.stop,["accJumpGrpRights",gid,rid,f])}>${i18n("в карточке папки устройств")} ${gn} → ${i18n("Права ролей")}</button>`;
  const srvV=accGv(rid,gid,f,accSrv()),edV=accGv(rid,gid,f);
  const last=(accData().cellLog||[]).find(e=>e.rid===rid&&e.gid===gid&&e.f===f);
  const dash=i18n("не задано"),lv=v=>v?accLv(f,v):dash;
  const when=srvV!==edV?`${i18n("Изменено в черновике. Изменение ещё не применено")}: ${lv(srvV)} → ${lv(edV)}`
    :last?`${i18n("Изменил")} ${escHtml(last.who)} ${escHtml(accFmtT(last.t))}: ${lv(last.from)} → ${lv(last.to)}`:"";
  return`<p class="sub">${i18n("Эту настройку также можно увидеть и изменить")} ${there}.${when?`<br>${when}`:""}</p>`;
}
function accWhyGroup(rid,gid,f,dom){
  const r=accRole(rid),gn=`«${escHtml(accGroupName(gid))}»`,own=accGv(rid,gid,f);
  if(r.g.unr)return`<p>${i18n("Это встроенная роль. У неё есть все права, поэтому консоль не проверяет значения папок устройств")}</p>`;
  const h=accInh(rid,gid,f,dom);
  const up=()=>accSrcLink(rid,{k:"grp",g:h.g,dom},f,"«"+escHtml(accGroupName(h.g))+"»");
  const many=`<p class="sub">${i18n("Если камера есть ещё в одной папке устройств, камера получает наибольшее значение из этих папок")}</p>`;
  if(own&&h.k==="grp"&&h.v!==own)return`<p>${i18n("У папки устройств")} ${gn} ${i18n("своё значение")}: <b>${accLv(f,own)}</b>.</p><p>${i18n("В папке устройств выше")}, ${up()}, ${i18n("задано")} ${accLv(f,h.v)}. ${i18n("Для")} ${gn} ${i18n("и её содержимого действует своё значение. Действует значение папки устройств, ближайшей к объекту")}</p>${accWhyOwnMeta(rid,gid,f,dom)}`+many;
  if(own)return`<p>${i18n("У папки устройств")} ${gn} ${i18n("своё значение")}: <b>${accLv(f,own)}</b>. ${i18n("Это значение получают её объекты и вложенные папки устройств без своего значения")}</p>${accWhyOwnMeta(rid,gid,f,dom)}`+many;
  if(h.k==="grp")return`<p>${i18n("У папки устройств")} ${gn} ${i18n("своего значения нет. Значение")} <b>${accLv(f,h.v)}</b> ${i18n("взято из папки устройств выше")}: ${up()}</p>`+many;
  const def=`${accSrcLink(rid,{k:"def"},f,i18n("право по умолчанию"))}: <b>${accLv(f,h.v)}</b>`;
  if(accChain(gid,dom).length<2)return`<p>${i18n("Для")} ${gn} ${i18n("ничего не задано. Действует")} ${def}</p>`+many;
  return`<p>${i18n("Ни для")} ${gn}, ${i18n("ни для папок устройств выше значение не задано. Действует")} ${def}</p>`+many;
}

// ── Черновик ──
function accRoleDiff(rid){
  const a=accRole(rid),b=accSrvRole(rid);
  if(a&&!b)return{isNew:true,global:true,rights:true,card:false,groups:Object.keys(a.groups).length,objs:Object.keys(a.objs).length,users:accRoleUsers(rid).length,any:true};
  if(!a&&b)return{gone:true,any:true,global:false,groups:0,objs:0,users:0};
  if(!a)return{any:false,global:false,groups:0,objs:0,users:0};
  const gids=new Set([...Object.keys(a.groups),...Object.keys(b.groups)]);
  const groups=[...gids].filter(id=>accCanon(a.groups[id])!==accCanon(b.groups[id])).length;
  const oids=new Set([...Object.keys(a.objs),...Object.keys(b.objs)]);
  const objs=[...oids].filter(id=>accCanon(a.objs[id])!==accCanon(b.objs[id])).length;
  const srv=accSrv(),ed=accSt(),srvUsers=srv.users,sb=new Map(srvUsers.map(x=>[x.id,x]));
  const has=(u,st)=>accUserRoles(u,false,st).includes(rid);
  const users=accUsers().filter(u=>{const s=sb.get(u.id);return!s?has(u,ed):(has(u,ed)!==has(s,srv)||accEffUntil(u,rid,ed)!==accEffUntil(s,rid,srv))}).length
    +srvUsers.filter(u=>!accUser(u.id)&&has(u,srv)).length;
  const rights=accCanon(a.g)!==accCanon(b.g)||accCanon(a.own)!==accCanon(b.own);
  const card=a.n!==b.n||a.comment!==b.comment||a.tz!==b.tz||accCanon(a.sup)!==accCanon(b.sup);
  const global=rights||card;
  return{global,rights,card,groups,objs,users,any:global||!!groups||!!objs||!!users};
}
function accUserDiff(uid){
  const a=accUser(uid),b=accUser(uid,accSrv());
  if(!b||!a)return!!a!==!!b;
  return accCanon(a.roles)!==accCanon(b.roles)||accCanon(a.until)!==accCanon(b.until)||accEffSig(a,accSt())!==accEffSig(b,accSrv())||a.on!==b.on||a.name!==b.name||a.email!==b.email||!!a.pwd
    ||(a.expires||"")!==(b.expires||"")||(a.web||0)!==(b.web||0)||(a.mobile||0)!==(b.mobile||0);
}
function accRolesText(u){return u.roles.length?u.roles.map(id=>"«"+escHtml(accRoleName(id))+"»"+(accDirUntil(u,id)?` ${i18n("до")} ${accFmt(accDirUntil(u,id))}`:"")).join(", "):i18n("нет")}
function accSupText(r,raw){const s=r.sup||{};if(!s.role||(!s.login&&!s.export))return i18n("без подтверждения");const n=accRoleName(s.role);return`${[s.login?i18n("вход"):"",s.export?i18n("экспорт"):""].filter(Boolean).join(` ${i18n("и")} `)} ${i18n("подтверждает")} «${raw?n:escHtml(n)}»`}
function accCardText(r){return`«${escHtml(r.n)}»${r.comment?" — "+escHtml(r.comment):""}${can("feature:accessLoginSchedule")?`; ${i18n("вход")}: ${accTzText(r.tz||0).toLowerCase()}`:""}${can("feature:accessSupervision")?`; ${accSupText(r)}`:""}`}
const ACC_TREE_USERS=12;  // сколько пользователей перечисляет дерево слева без запроса
let accPlanMeta=[];       // для строк плана-«массовок»: кого они затрагивают (нужно журналу)
const ACC_AGG=5;  // сколько пользователей с одной и той же правкой ещё перечисляются по одному
// Что изменилось в ролях пользователя против сервера: [«add»|«upd»|«rem», роль, срок].
function accRoleAtoms(s,u){
  const out=[];
  u.roles.forEach(id=>{if(!s.roles.includes(id))out.push(["add",id,accDirUntil(u,id)]);else if(accDirUntil(u,id)!==accDirUntil(s,id))out.push(["upd",id,accDirUntil(u,id)])});
  s.roles.forEach(id=>{if(!u.roles.includes(id))out.push(["rem",id,""])});
  return out;
}
function accLogins(list,k=3){return list.slice(0,k).map(escHtml).join(", ")+(list.length>k?` ${i18n("и ещё")} ${list.length-k}`:"")}
// Какие ячейки роли изменились против сервера: папки устройств и исключения.
function accCellDiff(rid,kind){
  const a=accRole(rid),b=accSrvRole(rid),A=(a?.[kind])||{},B=(b?.[kind])||{},out=[];
  new Set([...Object.keys(A),...Object.keys(B)]).forEach(id=>{const x=A[id]||{},y=B[id]||{};
    new Set([...Object.keys(x),...Object.keys(y)]).forEach(f=>{if((x[f]||"")!==(y[f]||""))out.push({id,f,from:y[f]||"",to:x[f]||""})})});
  return out;
}
function accCellDiffText(rid,kind){
  const cs=accCellDiff(rid,kind),dash=kind==="groups"?i18n("не задано"):i18n("без исключения");
  const nm=c=>kind==="groups"?accGroupName(c.id):locName(accObj(c.id)||{name:c.id});
  const one=c=>`«${escHtml(nm(c))}», ${i18n(accFieldName(c.f)).toLowerCase()}: ${c.from?accLv(c.f,c.from):dash} → ${c.to?accLv(c.f,c.to):dash}`;
  return cs.slice(0,3).map(one).join("; ")+(cs.length>3?`; ${i18n("и ещё")} ${cs.length-3}`:"");
}
function accPlanLines(){
  const out=[],srv=accSrv();
  accPlanMeta=[];
  accRoles().forEach(r=>{
    const d=accRoleDiff(r.id),n=`«${escHtml(r.n)}»`;
    if(d.isNew){out.push(`${i18n("Создать роль")} ${accCardText(r)}: ${escHtml(accSummary(r.g))}`);
      if(d.groups)out.push(`${i18n("Права роли")} ${n} ${i18n("на папки")}: ${d.groups} ${plural(d.groups,"папка|папки|папок")}`);
      if(d.objs)out.push(`${i18n("Права роли")} ${n} ${i18n("на объекты")}: ${d.objs} ${plural(d.objs,"объект|объекта|объектов")}`);return}
    if(d.card)out.push(`${i18n("Карточка роли")} ${accCardText(r)}`);
    // Как в базе — без умолчаний классов базы. Классы незнакомых видов (их в базе нет) названы: какой класс и какой уровень
    if(d.rights){const sr=accSrvRole(r.id),base=new Set(accRefA?accRefA.defaults.map(x=>x.key):ACC_DEF_TEXT.map(x=>x[2])),
        defs=sr?ACC_DEFS.filter(([k,,c])=>!base.has(c)&&(r.own[k]||"")!==(sr.own[k]||"")).map(([k,t,kind])=>`${i18n(t)} — ${accLv(kind,r.own[k])}`):[];
      out.push(`${i18n("Глобальные права роли")} ${n}: ${escHtml(accSummary(r.g))}${defs.length?`; ${i18n("по умолчанию")}: ${escHtml(defs.join(", "))}`:""}`)}
    if(d.groups)out.push(`${i18n("Роль")} ${n}, ${i18n("папки устройств")}: ${accCellDiffText(r.id,"groups")}`);
    if(d.objs)out.push(`${i18n("Роль")} ${n}, ${i18n("исключения")}: ${accCellDiffText(r.id,"objs")}`);
  });
  srv.roles.forEach(r=>{if(!accRole(r.id))out.push(`${i18n("Удалить роль")} «${escHtml(r.n)}»`)});
  // Одинаковая правка у многих пользователей — одна строка, а не сто: черновик
  // после массового действия остаётся читаемым, а счётчик в шапке — честным.
  const srvBy=new Map(srv.users.map(x=>[x.id,x])),atomsOf=new Map(),grp=new Map();
  const add=(k,u)=>{(grp.get(k)||grp.set(k,[]).get(k)).push(u)};
  const impNew=[],impUpd=[];  // пришли из CSV: одна строка на всех, а не по строке на каждого
  // У обновлённых из CSV поля, которых коснулся импорт, учтены общей строкой; всё остальное — как у всех.
  const tc=(u,f)=>!!u.impUpd&&(u.impTouched||[]).includes(f);
  accUsers().forEach(u=>{
    const s=srvBy.get(u.id);if(!s)return;
    const atoms=tc(u,"roles")?[]:accRoleAtoms(s,u);atomsOf.set(u.id,atoms);
    atoms.forEach(a=>add("r|"+a.join("|"),u));
    if(s.on!==u.on&&!tc(u,"on"))add(u.on?"on":"off",u);
    if((s.expires||"")!==(u.expires||"")&&!tc(u,"expires"))add("exp|"+(u.expires||""),u);
  });
  const big=k=>(grp.get(k)?.length||0)>ACC_AGG;
  accUsers().forEach(u=>{
    const s=srvBy.get(u.id);
    if(!s&&u.imported){impNew.push(u);return}
    if(s&&u.impUpd)impUpd.push(u);
    if(!s&&u.synced&&accUG(u.synced)&&!accUG(u.synced,srv))return;  // создан подключением группы каталога: строка группы
    if(!s){out.push(`${i18n("Создать пользователя")} ${escHtml(u.login)}${u.name?` (${escHtml(u.name)})`:""}${u.email?", "+escHtml(u.email):""}, ${i18n(u.on?"включён":"выключен")}${u.expires?`, ${i18n("учётная запись до")} ${accFmt(u.expires)}`:""}${u.web||u.mobile?`, ${i18n("лимит подключений: веб")} — ${u.web||i18n("без лимита")}, ${i18n("мобильные")} — ${u.mobile||i18n("без лимита")}`:""}`);
      if(u.pwd)out.push(`${i18n("Задать пароль пользователю")} ${escHtml(u.login)}`);
      if(u.roles.length)out.push(`${i18n("Роли пользователя")} ${escHtml(u.login)}: ${accRolesText(u)}`);
      return}
    if(s.on!==u.on&&!tc(u,"on")&&!big(u.on?"on":"off"))out.push(`${i18n("Пользователь")} ${escHtml(u.login)}: ${i18n(u.on?"включить":"выключить")}`);
    if((s.name!==u.name&&!tc(u,"name"))||(s.email!==u.email&&!tc(u,"email")))out.push(`${i18n("Карточка пользователя")} ${escHtml(u.login)}: ${escHtml(u.name)}${u.email?", "+escHtml(u.email):""}`);
    if((s.expires||"")!==(u.expires||"")&&!tc(u,"expires")&&!big("exp|"+(u.expires||"")))out.push(`${i18n("Срок учётной записи")} ${escHtml(u.login)}: ${u.expires?i18n("до")+" "+accFmt(u.expires):i18n("бессрочно")}`);
    if(((s.web||0)!==(u.web||0)&&!tc(u,"web"))||((s.mobile||0)!==(u.mobile||0)&&!tc(u,"mobile")))out.push(`${i18n("Лимит подключений")} ${escHtml(u.login)}: ${i18n("веб")} — ${u.web||i18n("без лимита")}, ${i18n("мобильные")} — ${u.mobile||i18n("без лимита")}`);
    if(u.pwd)out.push(`${i18n("Сменить пароль пользователю")} ${escHtml(u.login)}`);
    const atoms=atomsOf.get(u.id),left=atoms.filter(a=>!big("r|"+a.join("|")));
    if(left.length||(!atoms.length&&!tc(u,"roles")&&(accCanon(s.roles)!==accCanon(u.roles)||accCanon(s.until)!==accCanon(u.until))))
      out.push(`${i18n("Роли пользователя")} ${escHtml(u.login)}: ${accRolesText(u)}`);
  });
  grp.forEach((us,k)=>{
    const n=us.length;if(n<=ACC_AGG)return;
    const [t,a,rid,d]=k.split("|");
    const mass=`(${i18n("массово")})`,ids=us.map(u=>u.id),dt=x=>x?i18n("до")+" "+accFmt(x):i18n("бессрочно");
    if(t==="r"){
      const rn=`«${escHtml(accRoleName(rid))}»`,rp=`«${accRoleName(rid)}»`;
      accPlanMeta[out.length]={ids,short:a==="add"?`${i18n("Назначена роль")} ${rp}${d?" "+dt(d):""} ${mass}`:a==="rem"?`${i18n("Снята роль")} ${rp} ${mass}`:`${i18n("Срок роли")} ${rp} — ${dt(d)} ${mass}`};
      if(a==="add")out.push(`${i18n("Роль")} ${rn} ${i18n("назначена")} ${n} ${plural(n,"пользователю|пользователям|пользователям")}${d?` (${i18n("срок до")} ${accFmt(d)})`:""}`);
      else if(a==="rem")out.push(`${i18n("Снята роль")} ${rn} ${i18n("у")} ${accWhoGen(n)}`);
      else out.push(`${i18n("Срок роли")} ${rn} — ${d?i18n("до")+" "+accFmt(d):i18n("бессрочно")} ${i18n("у")} ${accWhoGen(n)}`);
    }else if(t==="exp"){
      accPlanMeta[out.length]={ids,short:`${a?`${i18n("Срок учётной записи до")} ${accFmt(a)}`:i18n("Срок учётной записи снят")} ${mass}`};
      out.push(`${a?`${i18n("Срок учётной записи до")} ${accFmt(a)}`:i18n("Срок учётной записи снят")} ${i18n("у")} ${accWhoGen(n)}`);
    }else{
      accPlanMeta[out.length]={ids,short:`${i18n(t==="on"?"Включён":"Выключен")} ${mass}`};
      out.push(`${i18n(plural(n,t==="on"?"Включён|Включены|Включены":"Выключен|Выключены|Выключены"))} ${accWho(n)}: ${accLogins(us.map(u=>u.login))}`);
    }
  });
  if(impNew.length){
    const n=impNew.length,rids=[...new Set(impNew.flatMap(u=>u.roles))];
    const rt=rids.length?`${i18n("роли")} ${rids.slice(0,3).map(id=>`«${escHtml(accRoleName(id))}»`).join(", ")}${rids.length>3?` ${i18n("и ещё")} ${rids.length-3}`:""}`:i18n("без ролей");
    accPlanMeta[out.length]={ids:impNew.map(u=>u.id),short:i18n("Создан импортом из CSV")};
    out.push(`${i18n(plural(n,"Импортирован|Импортированы|Импортированы"))} ${accWho(n)}: ${accLogins(impNew.map(u=>u.login))} (${rt}); ${i18n("консоль создаст пароли, пользователи изменят их при первом входе")}${impNew.some(u=>!u.on)?`; ${i18n("выключены")}: ${impNew.filter(u=>!u.on).length}`:""}`);
  }
  if(impUpd.length){
    const n=impUpd.length;
    accPlanMeta[out.length]={ids:impUpd.map(u=>u.id),short:i18n("Обновлён импортом из CSV")};
    out.push(`${i18n("Обновлено из CSV")}: ${accWho(n)} (${accLogins(impUpd.map(u=>u.login))})`);
  }
  accPlanGroups(out);
  const gone=srv.users.filter(u=>!accUser(u.id)&&!(u.synced&&accUG(u.synced,srv)&&!accUG(u.synced)));  // созданные группой каталога уходят вместе с ней
  if(gone.length>ACC_AGG){
    accPlanMeta[out.length]={ids:gone.map(u=>u.id),short:`${i18n("Удалён")} (${i18n("массово")})`};
    out.push(`${i18n(plural(gone.length,"Удалён|Удалены|Удалены"))} ${accWho(gone.length)}: ${accLogins(gone.map(u=>u.login))}`);
  }
  else gone.forEach(u=>out.push(`${i18n("Удалить пользователя")} ${escHtml(u.login)}`));
  return out;
}
// Последствия в людях: кто перестанет или начнёт видеть объекты, кто
// потеряет вход. Считается по всем доменам тем же расчётом, что и
// итоговый доступ, по главному типу доступа каждого объекта.
function accImpact(){
  const srv=accSrv(),ed=accSt(),out=[];
  // Плагины и правила автоматизации общие для всех доменов — каждый объект считается один раз.
  const seen=new Set(),objs=[];
  domains.forEach(d=>accObjects(d.id).forEach(n=>{if(seen.has(n.id))return;seen.add(n.id);objs.push([n.id,d.id,accObjFields(n)[0]])}));
  // Расчёт дорогой, а при массовой правке большинство из сотен пользователей не
  // меняется: пропускаем тех, у кого те же роли, сроки и состояние, а роли
  // не тронуты — их итог совпадает с серверным по построению.
  const touched=new Set([...accRoles().filter(x=>{const d=accRoleDiff(x.id);return d.global||d.groups||d.objs}).map(x=>x.id),...srv.roles.filter(x=>!accRole(x.id)).map(x=>x.id)]);
  const srvBy=new Map(srv.users.map(x=>[x.id,x]));
  accUsers().forEach(u=>{
    const old=srvBy.get(u.id);
    if(old&&accEffSig(old,srv)===accEffSig(u,ed)&&old.on===u.on&&(old.expires||"")===(u.expires||"")&&![...accUserRoles(old,false,srv),...accUserRoles(u,false,ed)].some(id=>touched.has(id)))return;
    const s=old||{...u,roles:[],on:false,until:{}};
    let lose=0,gain=0;
    objs.forEach(([id,dom,f])=>{
      const a=accVisible(f,accEffIn(srv,s,id,dom,f).lv),b=accVisible(f,accEffIn(ed,u,id,dom,f).lv);
      if(a&&!b)lose++;else if(!a&&b)gain++;
    });
    const inA=accUserSignIn(s,srv),inB=accUserSignIn(u,ed);
    const bits=[];
    if(inA&&!inB)bits.push(i18n("не сможет войти"));
    if(!inA&&inB)bits.push(i18n("сможет войти"));
    // Потеря входа важнее: что он «начнёт видеть», уже не имеет значения.
    if(lose&&!(inA&&!inB))bits.push(`${i18n("перестанет видеть")} ${lose} ${plural(lose,"объект|объекта|объектов")}`);
    if(gain&&inB)bits.push(`${i18n("начнёт видеть")} ${gain} ${plural(gain,"объект|объекта|объектов")}`);
    if(bits.length)out.push({u,text:bits.join(", "),bad:(inA&&!inB)||lose>0,inNew:!inA&&inB,inLost:inA&&!inB,vis:(lose>0&&!(inA&&!inB))||(gain>0&&inB)});
  });
  srv.users.forEach(u=>{if(!accUser(u.id))out.push({u,text:i18n("учётная запись будет удалена"),bad:true,inLost:accUserSignIn(u,srv)})});
  return out;
}
function accActsHtml(){
  const n=accPlanLines().length;
  if(!n)return"";
  return`<div class="hdacts"><span class="acc-dirty">${i18n("Черновик:")} ${n} ${plural(n,"изменение|изменения|изменений")}</span>
    <button type="button" class="btn s" ${onEv("click",["accRevert"])}>${i18n("Сбросить")}</button>
    <button type="button" class="btn s pri" ${onEv("click",["accPlan"])}>${i18n("Применить…")}</button></div>`;
}
function accPlan(){
  const lines=accPlanLines(),imp=accImpact();
  const shown=imp.slice(0,8);
  const cnt=[[imp.filter(x=>x.inNew).length,"получат вход впервые"],[imp.filter(x=>x.inLost).length,"потеряют вход"],[imp.filter(x=>x.vis).length,"изменится набор видимых объектов"]];
  const summary=cnt.some(c=>c[0])?`<p class="acc-impact-sum">${cnt.filter(c=>c[0]).map(([n,t])=>`<b>${n}</b> ${i18n(t)}`).join(" · ")}</p>`:"";
  const impHtml=imp.length?`<div class="acc-plan-h">${i18n("Последствия для людей")}</div>${summary}<ul class="acc-impact">${shown.map(x=>`<li class="${x.bad?"bad":"good"}"><b>${escHtml(x.u.login)}</b> ${x.text}</li>`).join("")}${imp.length>shown.length?`<li class="sub">${i18n("и ещё")} ${imp.length-shown.length}</li>`:""}</ul>`
    :`<p class="sub">${i18n("Изменения не затрагивают вход пользователей и видимые им объекты")}</p>`;
  askConfirm("План изменений",`<div class="acc-plan-h">${i18n("Что будет записано")}</div><ol class="acc-plan">${lines.map(l=>`<li>${l}</li>`).join("")}</ol>${impHtml}`,"","Применить",()=>{
    const history=accLogPlan(lines);
    const cellHistory=[];accRoles().forEach(r=>accCellDiff(r.id,"groups").forEach(c=>cellHistory.unshift({roleId:r.id,key:c.id,field:c.f,from:c.from??null,to:c.to??null})));
    // Черновик целиком — одним пакетом; новый снимок прав приходит в ответе
    // Событие своей записи не должно обогнать чтение снимка: пока идёт применение, поток прав молчит
    accApplying=true;
    let notApplied=[],total=0;
    API.post("/access/apply",{version:accVer,changes:accChanges(accToApi(accData().srv),accToApi(accSt())),history,cellHistory}).then(res=>{notApplied=res.notApplied||[];total=res.clusters||0;return accFetch()}).finally(()=>{accApplying=false}).then(a=>{
      accSetSnapshot(a);accLast=a;accFullOk=true;if(accKeys)accKeysLoad();Object.keys(accCatPwd).forEach(k=>delete accCatPwd[k]);
      accOvNote=null;accNotApplied=notApplied;
      // Роль одна на весь домен, но расходится по кластерам: «применено» говорим только когда применено везде
      toast(notApplied.length?`${i18n("Применено не везде")}: ${new Set(notApplied.map(x=>x.cluster)).size} ${i18n("из")} ${total} ${i18n("кластеров")}`:i18n("Изменения применены"));paint();
    }).catch(e=>{toast(problemText(e));paint()});
  },{html:true,cancelLabel:"Закрыть"});
}
function accRevert(){
  const n=accPlanLines().length;
  askConfirm("Сбросить черновик?",`${n} ${plural(n,"изменение будет потеряно|изменения будут потеряны|изменений будут потеряны")}. ${i18n("На сервере ничего не изменится")}`,"","Сбросить",()=>{
    accData().ed=accClone(accData().srv);Object.keys(accCatPwd).forEach(k=>delete accCatPwd[k]);accOvNote=null;toast(i18n("Черновик сброшен"));accMenuClose();paint();
  },{rawMsg:true});
}
function accEdited(){accResolveAll();afterPress(accRepaint)}
function accRepaint(){paint();accRefocus()}
// История пишется при применении: что именно записали и кто.
// Записи истории о применённом — для сервера: текст строки плана и кого она касается
function accLogPlan(lines){
  const out=[];
  const tmp=document.createElement("div");
  accPlanLines();const meta=accPlanMeta;  // кого затрагивают строки-«массовки»
  lines.forEach((h,i)=>{tmp.innerHTML=h;const text=tmp.textContent,m=meta[i];
    // Роль записи — та, что названа первой; остальные упомянутые тоже видят её в истории.
    const all=[...accRoles(),...accSrv().roles.filter(r=>!accRole(r.id))];
    const hits=all.map(r=>({id:r.id,at:text.indexOf(`«${r.n}»`)})).filter(x=>x.at>=0).sort((a,b)=>a.at-b.at);
    const role=hits[0]?.id,roles=[...new Set(hits.map(x=>x.id))];
    const words=text.split(/[\s:,()]+/);
    const user=m?null:[...accUsers(),...accSrv().users].find(u=>words.includes(u.login))?.id;
    out.push(Object.assign({text},role?{roleId:role,roleIds:roles}:{},user?{userId:user}:{},m?.group?{groupId:m.group}:{}));
    // Массовая правка: у роли одна запись (она выше), а у каждого затронутого —
    // своя короткая, чтобы история пользователя не молчала. У группы — одна запись.
    if(m)(m.users||[{ids:m.ids,short:m.short}]).forEach(x=>x.ids.forEach(id=>out.push({text:x.short,userId:id})));
  });
  // Сервер ставит новые записи сверху в порядке запроса — как раньше их ставил unshift
  return out.reverse();
}
// ── Защита от самоблокировки ──
// Администратор (пользователь встроенной роли, unr) должен остаться хотя бы один —
// включённый, с действующим назначением. Иначе правку не принимаем.
// Считается только бессрочный включённый администратор: срок учётной записи или назначения
// последним не считается, иначе система запиралась бы сама. Сервер судит так же
function accProven(u,st){
  const adm=id=>accRole(id,st)?.g.unr;
  return u.on&&!u.expires&&(u.roles.some(id=>adm(id)&&!accDirUntil(u,id))||accGroupsOf(u,st).some(g=>!g.until&&g.roles.some(adm)));
}
function accAdminCount(st){return accUsers(st).filter(u=>accProven(u,st)).length}
function accMeAdmin(){return accHasUnr(accMe(accSrv()),accSrv())}
function accHasUnr(u,st){return!!u&&accUserRoles(u,true,st).some(id=>accRole(id,st)?.g.unr)}
function accGuard(mutate){
  const trial=accClone(accSt());
  mutate(trial);accResolveAll(trial);
  if(accAdminCount(trial)===0){toast(i18n("Это запрещено. В системе не останется администратора без срока действия"));return false}
  // Свой неограниченный доступ, в том числе полученный через группу, не отнять.
  const me=accMe(accSt());
  if(accHasUnr(me,accSt())&&!accHasUnr(accUser(me.id,trial),trial)){toast(i18n("Это запрещено. Вы перестанете быть администратором"));return false}
  mutate(accSt());return true;
}

// ── Навигация ──
function accRevealDomain(dom){if(domainFilter&&dom)domainFilterSet(dom)}
function accGo(s,t){
  accTipClose();
  if(accFromLink()){accFlashLanding();navMark()}
  if(s!==accSel)accOvNote=null;
  accSel=s;if(t)accTab=t;
  accUserSel.clear();accMemSel.clear();accGSel.clear();accSelMe=false;
  if(t==="members"&&s.startsWith("role:"))resetPage("accmem:"+s.slice(5));
  if(s.startsWith("role:"))roleSet(s.slice(5));
  if(s.startsWith("grp:")){const g=accGroupRow(s.slice(4));if(g){accRevealDomain(g.dom);open.delete("acc-x:groups");accChain(g.id,g.dom).slice(1).forEach(id=>open.add("accg:"+id))}}
  if(s.startsWith("user:"))open.delete("acc-x:users");
  accMenuClose();paint();
}
function accSelRole(){return accSel.startsWith("role:")?accRole(accSel.slice(5)):null}
function accTreeToggle(key){open.has(key)?open.delete(key):open.add(key);renderTree()}
function treeRoles(){
  const q=qval(),rs=accRoles(),us=accUsers();
  const sec=(key,label,icon,cnt,target)=>{const op=!open.has("acc-x:"+key);
    return`<div class="n srv ${accSel===target?"on":""}" data-go="acc:${key}" ${onEv("click",["accGo",`${target}`])}><span class="tw" ${onEv("click",onEv.stop,["accTreeToggle",`acc-x:${key}`])}>${op?TW_OPEN:TW_SHUT}</span>${ic(icon)}<span class="nm"><b>${i18n(label)}</b></span>${treeTail({cnt:treeCntHtml(cnt)})}</div>`};
  let h=sec("roles","Роли","acc_role",rs.length,"roles");
  if(!open.has("acc-x:roles"))h+=rs.filter(r=>matchesText(q,r.n,...accRoleUsers(r.id).map(u=>u.login))).map(r=>{
    const d=accRoleDiff(r.id);
    return`<div class="n ${accSel==="role:"+r.id?"on":""}" style="--l:1" data-go="role:${r.id}" ${onEv("click",["accGo",`role:${r.id}`])} data-tip="${escHtml(accSummary(r.g))}"><span class="tw"></span>${ic(r.g.unr?"acc_admin":"acc_role")}<span class="nm">${hlText(r.n,q)}${accIsOwn(r.id)?` <span class="acc-own-t">${i18n("ваша")}</span>`:""}</span>${d.any?`<span class="acc-mod" data-tip="${i18n(d.isNew?"Новая, в черновике":"Изменено в черновике")}">●</span>`:""}${treeTail({cnt:treeCntHtml(accRoleUsers(r.id,true).length)})}</div>`}).join("");
  h+=sec("users","Пользователи","acc_user",us.length,"users");
  // Без запроса — первые 12: сотни узлов дерево не читает. Запрос ищет среди всех.
  if(!open.has("acc-x:users")){const uf=us.filter(u=>matchesText(q,u.login,u.name)),cap=q?uf.length:ACC_TREE_USERS,shown=uf.slice(0,cap),cur=accSel.startsWith("user:")?uf.find(u=>"user:"+u.id===accSel):null;
    if(cur&&!shown.includes(cur))shown.push(cur);  // открытый пользователь остаётся на виду
    h+=shown.map(u=>
    `<div class="n ${accUserActive(u)?"":"off"} ${accSel==="user:"+u.id?"on":""}" style="--l:1" data-go="user:${u.id}" ${onEv("click",["accGo",`user:${u.id}`])} data-tip="${escHtml(u.name)} · ${i18n("вход:")} ${accAgo(u.last)}"><span class="tw"></span>${ic("acc_user")}<span class="nm">${hlText(u.login,q)}</span>${accUserDiff(u.id)?`<span class="acc-mod">●</span>`:""}${treeTail({})}</div>`).join("");
    if(uf.length>shown.length)h+=`<div class="n" style="--l:1" data-go="acc:users" ${onEv("click",["accGo","users"])}><span class="tw"></span><span class="nm sub">${i18n("и ещё")} ${uf.length-shown.length} — ${i18n("открыть список")}</span>${treeTail({})}</div>`;}
  const ugs=accGroupsAll(),cats=accCats();
  h+=sec("ugroups","Группы пользователей","acc_group",ugs.length,"ugroups");
  if(!open.has("acc-x:ugroups")){
    h+=ugs.filter(g=>matchesText(q,g.n)).map(g=>`<div class="n ${accSel==="ug:"+g.id?"on":""}" style="--l:1" data-go="ug:${g.id}" ${onEv("click",["accGo",`ug:${g.id}`])} data-tip="${escHtml(g.src?`${i18n("Из каталога")} ${accCat(g.src.cat)?.n||""}`:i18n("Вручную"))} · ${g.members.length} ${i18n(plural(g.members.length,"участник|участника|участников"))}"><span class="tw"></span>${ic(g.src?"acc_cat":"acc_group")}<span class="nm">${hlText(g.n,q)}</span>${accUGDiff(g.id)?`<span class="acc-mod">●</span>`:""}${treeTail({cnt:treeCntHtml(g.members.length)})}</div>`).join("");
    if(can("feature:accessCatalogs")&&(!q||matchesText(q,"Каталоги")))h+=`<div class="n ${accSel==="cats"||accSel.startsWith("cat:")?"on":""}" style="--l:1" data-go="acc:cats" ${onEv("click",["accGo","cats"])}><span class="tw"></span>${ic("acc_cat")}<span class="nm">${i18n("Каталоги")}</span>${treeTail({cnt:treeCntHtml(cats.length)})}</div>`;
    if(accKeysOn()&&(!q||matchesText(q,"Ключи доступа")))h+=`<div class="n ${accSel==="keys"?"on":""}" style="--l:1" data-go="acc:keys" ${onEv("click",["accGo","keys"])}><span class="tw"></span>${lu("key-round")}<span class="nm">${i18n("Ключи доступа")}</span>${treeTail({cnt:treeCntHtml(accKeys?accKeys.items.length:"")})}</div>`;
  }
  const gs=accGroups(domainFilter);
  h+=sec("groups","Папки устройств","folder",gs.filter(g=>!g.root).length,"groups");
  if(!open.has("acc-x:groups")){
    const hidden=new Set();
    gs.forEach(g=>{if(g.parent&&(hidden.has(g.parent)||!open.has("accg:"+g.parent)))hidden.add(g.id)});
    h+=gs.filter(g=>!hidden.has(g.id)&&(!q||matchesText(q,g.name))).map(g=>{
      const kids=gs.some(x=>x.parent===g.id),op=open.has("accg:"+g.id);
      return`<div class="n ${accSel==="grp:"+g.id?"on":""}" style="--l:${g.depth+1}" data-go="grp:${g.id}" ${onEv("click",["accGo",`grp:${g.id}`])}><span class="tw" ${onEv("click",onEv.stop,kids?["accTreeToggle",`accg:${g.id}`]:null)}>${kids?(op?TW_OPEN:TW_SHUT):""}</span>${ic(g.root?"domain":op&&kids?"folderOpen":"folder")}<span class="nm">${hlText(g.root?accGroupName(g.id):g.name,q)}</span>${treeTail({})}</div>`}).join("");
  }
  const iss=accIssues().length;
  h+=`<div class="n srv ${accSel==="check"?"on":""}" data-go="acc:check" ${onEv("click",["accGo","check"])}><span class="tw"></span>${ic(iss?"acc_check":"acc_ok")}<span class="nm"><b>${i18n("Проверка")}</b></span>${treeTail({cnt:treeCntHtml(iss||"")})}</div>`;
  return h;
}
function accUserFind(id){accGo("user:"+id)}
// ── Страницы ──
// ── Ключи доступа к потоку (контракт 0.53.0, x-layer video, запрос владельца 155540Z) ──
// Ключ — имя и пароль внешней программы (видеостена, регистратор) для потока RTSPS или HTTPS. Своих прав у ключа нет: программа
// видит те камеры, что видит пользователь. Секрет сервер отдаёт один раз — в ответе выпуска. Список, выпуск и отзыв — только при
// listAccessKeys, createAccessKey, revokeAccessKey в capabilities.operations. Предупреждение о конце срока — консоль, за 14 дней
const KEY_SOON_DAYS=14;
let accKeys=null;   // {items, max, err, busy, again}
function accKeysOn(){return can("listAccessKeys")}
// Перерисовка после чтения: раздел, «Проверка», вкладка пользователя; фокус в поле имени ключа остаётся
function accKeysRepaint(){
  if(app!=="acc")return;
  if(!(accSel==="keys"||accSel==="check"||accTab==="keys")){renderTree();return}
  const f=document.activeElement,id=f?.id==="accKeyName"?f.id:null,s=id?[f.selectionStart,f.selectionEnd]:null;
  accUI();
  const g=id&&document.getElementById(id);if(g&&!g.disabled){g.focus();try{g.setSelectionRange(s[0],s[1])}catch(_){}}
}
function accKeysLoad(){
  if(!accKeysOn())return Promise.resolve();
  const k=accKeys||(accKeys={items:[],max:null,err:null,busy:false,again:false});
  // Чтение уже идёт: событие пришло посередине — ещё одно чтение после него
  if(k.busy){k.again=true;return k.busy}
  const out=[];let restarted=false;
  const page=cursor=>API.get("/access/keys",{limit:LIM.pageMax,...(cursor?{cursor}:{})}).then(r=>{out.push(...r.items);if(r.maxPerUser!=null)k.max=r.maxPerUser;return r.nextCursor?page(r.nextCursor):null},
    e=>{if(e?.problem?.code==="INVALID_CURSOR"&&!restarted){restarted=true;out.length=0;return page(null)}throw e});
  k.again=false;
  k.busy=page(null).then(()=>{k.items=out;k.err=null},e=>{k.err=e}).then(()=>{k.busy=false;accKeysRepaint();if(k.again)return accKeysLoad()});
  return k.busy;
}
function accKeysLive(){return(accKeys?.items||[]).filter(k=>!pendingDelHas("akey:"+k.id))}
function accKeysOf(uid){return accKeysLive().filter(k=>k.userId===uid)}
// Даты ключа — в поясе системы (sysTz), как часы консоли
function accKeyDay(iso){return new Intl.DateTimeFormat("en-CA",{timeZone:sysTz,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(iso))}
function accKeyDate(iso){return accFmt(accKeyDay(iso))}
// Конец дня day (ГГГГ-ММ-ДД) в поясе системы — момент для expiresAt
function accKeyEndOfDay(day){
  const g=Date.parse(day+"T23:59:59Z");
  const p=new Intl.DateTimeFormat("en-CA",{timeZone:sysTz,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).formatToParts(new Date(g));
  const v=t=>+p.find(x=>x.type===t).value;
  return new Date(g-(Date.UTC(v("year"),v("month")-1,v("day"),v("hour"),v("minute"),v("second"))-g)).toISOString();
}
function accKeyDays(k){return k.expiresAt?accDays(accKeyDay(k.expiresAt)):null}
function accKeySoon(k){const d=accKeyDays(k);return k.state==="active"&&d!=null&&d>=0&&d<=KEY_SOON_DAYS}
// Состояние ключа: работает; срок кончился; пользователь выключен (ключ снова работает, когда пользователя включат);
// незнакомое состояние — «Не работает»: консоль не знает, примет ли сервер такой ключ
function accKeyStateHtml(k){
  if(k.state==="active")return`<span class="acc-key-st">${i18n("Работает")}</span>`;
  if(k.state==="expired")return`<span class="acc-key-st off">${i18n("Срок кончился")}</span>`;
  if(k.state==="userDisabled")return`<span class="acc-key-st off" data-tip="${i18n("Ключ снова работает, когда администратор включает пользователя")}">${i18n("Пользователь выключен")}</span>`;
  return`<span class="acc-key-st off" data-key-unknown="${escHtml(k.state||"")}">${i18n("Не работает")}</span>`;
}
function accKeyExpHtml(k){
  if(!k.expiresAt)return`<span class="sub">${i18n("без срока")}</span>`;
  if(k.state==="expired")return`<span class="sub">${accKeyDate(k.expiresAt)}</span>`;
  const d=accKeyDays(k),soon=accKeySoon(k);
  const left=!soon?"":d===0?i18n("сегодня"):uiLang==="ru"?`через ${d} ${plural(d,"день|дня|дней")}`:`in ${d} ${d===1?"day":"days"}`;
  return`<span class="${soon?"acc-key-soon":"sub"}" ${soon?`data-key-soon`:""}>${i18n("до")} ${accKeyDate(k.expiresAt)}${left?` · ${left}`:""}</span>`;
}
function accKeyUsedHtml(k){return k.lastUsedAt?`${accKeyDate(k.lastUsedAt)} ${clockText(k.lastUsedAt)}`:`<span class="sub">${i18n("никогда")}</span>`}
// Администратор — как holdsAdmin сервера: действующая роль без ограничений, включён пользователь или нет
function accKeyAdmin(u){const st=accSrv();return!!u&&accUserRoles(u,false,st).filter(id=>!accExpired(u,id,st)).some(id=>accRole(id,st)?.g.unr)}
// Кто может выпускать: администратор или роль с правом «Настройка прав пользователей»; ключ администратора — только администратор
let accMeManagesUsers=function(){const me=accMe(accSrv());return accKeyAdmin(me)||!!me&&accUserRoles(me,false,accSrv()).filter(id=>!accExpired(me,id,accSrv())).some(id=>(accRole(id,accSrv())?.g.feat||[]).includes("USERS_RIGHTS_SETUP"))};
function accMeManagesUsersSet(f){return accMeManagesUsers=f}
// Фраза с числом: в словаре её нет, английский — здесь же
function accKeyLimitText(n){return uiLang==="ru"?`У пользователя уже ${n} ${plural(n,"ключ|ключа|ключей")}. Отзовите ненужный ключ, чтобы выпустить новый.`:`The user already has ${n} ${n===1?"key":"keys"}. Revoke a key that you do not need, then issue a new key.`}
function accKeyIssueWhy(u){
  if(!can("createAccessKey"))return"";
  if(!accMeManagesUsers())return i18n("Ключи выпускает администратор или пользователь с правом «Настройка прав пользователей».");
  if(accKeyAdmin(accUser(u.id,accSrv()))&&!accKeyAdmin(accMe(accSrv())))return i18n("Ключ администратора выпускает только администратор.");
  if(accKeys?.max!=null&&accKeysOf(u.id).length>=accKeys.max)return accKeyLimitText(accKeys.max);
  return"";
}
function accKeyCanRevoke(k){
  if(!can("revokeAccessKey"))return false;
  if(k.userId===accMeId())return true;
  return accMeManagesUsers()&&(!accKeyAdmin(accUser(k.userId,accSrv()))||accKeyAdmin(accMe(accSrv())));
}
function accKeyRowHtml(k,owner){
  const u=accUser(k.userId);
  return`<tr data-key="${escHtml(k.id)}"${k.state==="active"?"":` class="acc-key-dim"`}>${owner?`<td>${u?`<button type="button" class="lk" ${onEv("click",["accGo",`user:${k.userId}`,"keys"])}>${escHtml(u.login)}</button>`:`<span class="sub">${escHtml(k.userId)}</span>`}</td>`:""}
      <td><b>${escHtml(k.name)}</b><small class="sub acc-key-id">${escHtml(k.id)}</small><small class="sub">${i18n("выпущен")} ${accKeyDate(k.createdAt)}${k.createdBy?`, ${escHtml(k.createdBy)}`:""}</small></td>
      <td>${accKeyStateHtml(k)}<small>${accKeyExpHtml(k)}</small></td><td>${accKeyUsedHtml(k)}</td>
      <td class="ca-x">${accKeyCanRevoke(k)?`<button type="button" class="btn s btn-icon" data-needs="revokeAccessKey" data-key-revoke data-tip="${i18n("Отозвать ключ")}" aria-label="${i18n("Отозвать ключ")} «${escHtml(k.name)}»" ${onEv("click",["accKeyRevoke",`${k.id}`])}>${lu("trash")}</button>`:""}</td></tr>`;
}
function accKeyHead(owner){return`<thead><tr>${owner?`<th>${i18n("Пользователь")}</th>`:""}<th>${i18n("Ключ")}</th><th>${i18n("Состояние и срок")}</th><th>${i18n("Последний вход")}</th><th></th></tr></thead>`}
function accKeyTable(owner){return rows=>`<table class="ca-tbl acc-key-tbl">${accKeyHead(owner)}<tbody>${rows}</tbody></table>`}
function accKeyText(k){const u=accUser(k.userId);return[k.name,k.id,u?.login,k.createdBy]}
function accKeysStateHtml(){
  if(!accKeys||accKeys.busy&&!accKeys.items.length)return`<p class="sub" data-keys-loading>${i18n("Консоль читает ключи…")}</p>`;
  if(accKeys.err)return`<div class="nt err" data-keys-err>${i18n("Консоль не прочитала ключи")}: ${escHtml(problemText(accKeys.err))} <button type="button" class="btn s" ${onEv("click",["accKeysLoad"])}>${i18n("Повторить")}</button></div>`;
  return"";
}
// Вкладка «Ключи доступа» в карточке пользователя: выпуск и отзыв. Черновик — одного пользователя: смена пользователя его сбрасывает
let accKeyDraft={uid:null,name:"",until:""};
function accUserKeysHtml(u){
  if(!accKeys)accKeysLoad();
  if(accKeyDraft.uid!==u.id)accKeyDraft={uid:u.id,name:"",until:""};
  // Без права на чужие ключи сервер отдаёт только свои: про ключи другого пользователя консоль ничего не знает
  if(u.id!==accMeId()&&!accMeManagesUsers())return`<div class="nt" data-keys-foreign>${i18n("Ключи этого пользователя видит только администратор или пользователь с правом «Настройка прав пользователей».")}</div>`;
  const st=accKeysStateHtml(),mine=accKeysOf(u.id),why=accKeyIssueWhy(u),max=accKeys?.max;
  const cnt=max!=null?`<span class="sub" data-keys-count>${i18n("Ключей")}: ${mine.length} ${i18n("из")} ${max}</span>`:"";
  const hint=`<p class="acc-hint">${i18n("Внешней программе нужен ключ доступа. Это видеостена, регистратор или плеер. Программа берёт поток по RTSPS или HTTPS. В адресе потока стоят идентификатор и секрет ключа, а не имя и пароль пользователя. Программа видит те же камеры, что и пользователь")} ${escHtml(u.login)}. ${i18n("Когда вы отзываете ключ, программа перестаёт получать видео не позже чем через минуту.")}</p>`;
  const form=can("createAccessKey")?`<div class="ca-foot acc-key-new" data-needs="createAccessKey">
      <input id="accKeyName" maxlength="100" placeholder="${i18n("Имя ключа, например «Видеостена дежурной части»")}" aria-label="${i18n("Имя ключа")}" value="${escHtml(accKeyDraft.name)}" ${why?"disabled":""} ${onEv("input",["accKeyDraftSet","name",onEv.value])}>
      <label class="acc-key-until">${i18n("Действует до")} <input type="date" id="accKeyUntil" value="${escHtml(accKeyDraft.until)}" min="${accIso(1)}" ${why?"disabled":""} aria-label="${i18n("Действует до")}" ${onEv("change",["accKeyDraftSet","until",onEv.value])}></label>
      <button type="button" class="btn s pri" id="accKeyIssue" ${why?`disabled data-tip="${escHtml(why)}"`:""} ${onEv("click",["accKeyIssue",`${u.id}`])}>${i18n("Выпустить ключ")}</button></div>
      <p class="sub acc-key-why" data-key-why>${escHtml(why)||i18n("Если поле «Действует до» пустое, ключ работает без срока.")}</p>`:"";
  return`${hint}${st}${listCard({key:"akeys:"+u.id,title:"Ключи доступа",head:cnt,items:mine,text:accKeyText,row:k=>accKeyRowHtml(k,false),wrap:accKeyTable(false),
    empty:"У пользователя нет ключей доступа",ph:"Имя или идентификатор ключа…",unit:"ключ|ключа|ключей",extra:form})}`;
}
function accKeyDraftSet(f,v){accKeyDraft[f]=v}
function accKeyIssue(uid){
  const u=accUser(uid),name=accKeyDraft.name.trim();
  if(!u)return;
  if(!name){toast(i18n("Введите имя ключа."));document.getElementById("accKeyName")?.focus();return}
  const body={name};
  if(accKeyDraft.until)body.expiresAt=accKeyEndOfDay(accKeyDraft.until);
  const b=document.getElementById("accKeyIssue");if(b)b.disabled=true;
  API.post(`/access/users/${encodeURIComponent(uid)}/keys`,body).then(r=>{
    accKeyDraft={uid,name:"",until:""};
    accKeySecretShow(r,u);
    return accKeysLoad();
  }).catch(e=>{if(b)b.disabled=false;toast(accKeyProblem(e))});
}
function accKeyProblem(e){
  const p=e?.problem||{},c=p.code,f=p.field||p.params?.field;
  if(c==="NAME_TAKEN")return i18n("У пользователя уже есть ключ с таким именем. Введите другое имя.");
  if(c==="NAME_REQUIRED")return i18n("Введите имя ключа.");
  if(c==="LIMIT_EXCEEDED")return accKeyLimitText(p.params?.max??accKeys?.max??"");
  if(c==="VALIDATION_FAILED"&&f==="expiresAt")return i18n("Дата «Действует до» должна быть позже сегодняшней. Выберите другую дату.");
  if(c==="VALIDATION_FAILED"&&f==="name")return i18n("Имя ключа должно быть не длиннее 100 знаков.");
  if(c==="PERMISSION_DENIED")return i18n("У вас нет права выпускать или отзывать этот ключ.");
  return problemText(e);
}
// Адрес потока с ключом — образец, как в карточке RTSP-сервера: адрес первого сервера
function accKeySrv(){return servers.find(x=>x.ip&&!nodeFieldOff(x,"ip"))||servers[0]}
function accKeyCam(){return`${i18n("ИМЯ-СЕРВЕРА")}/DeviceIpint.N/SourceEndpoint.video:0:0`}
function accKeyCred(r){return`${encodeURIComponent(r.id)}:${encodeURIComponent(r.secret)}`}
function accKeyUrl(r){
  const s=accKeySrv(),host=(s&&s.ip)||"localhost";
  return`rtsps://${accKeyCred(r)}@${host}/hosts/${accKeyCam()}`;
}
// Прототип 135: адрес HTTP API веб-сервера по HTTPS — порт HTTPS и префикс из настроек веб-сервера (vms.webserver/1, умолчания 443 и «/»).
// Веб-сервер выключен — адреса нет
function accKeyHttpsUrl(r){
  const s=accKeySrv(),w=s?.web||{};
  if(w.enabled===false)return null;
  const host=(s&&s.ip)||"localhost",port=w.httpsPort??443,pre=String(w.urlPrefix||"/").trim()||"/";
  return`https://${accKeyCred(r)}@${host}${Number(port)===443?"":":"+port}${pre.endsWith("/")?pre:pre+"/"}live/media/${accKeyCam()}`;
}
// Окно с секретом закрывает только «Готово»: щелчок мимо окна и Escape его не закрывают. После закрытия секрета нет в странице
function accKeySecretShow(r,u){
  const https=accKeyHttpsUrl(r);
  openBulkModal(`${i18n("Ключ")} «${escHtml(r.name)}»`,`<div data-key-secret>
    <div class="nt bk-warn">${lu("triangle-alert")} ${i18n("Консоль показывает секрет только один раз. Скопируйте секрет сейчас. После закрытия окна никто не увидит секрет.")}</div>
    <div class="acc-key-sec"><span class="sub">${i18n("Пользователь")}</span><b>${escHtml(u.login)}</b>
      <span class="sub">${i18n("Идентификатор ключа")}</span>${copyChipHtml(r.id,"Идентификатор ключа")}
      <span class="sub">${i18n("Секрет")}</span><span data-key-secret-val>${copyChipHtml(r.secret,"Секрет")}</span>
      <span class="sub">${i18n("Адрес потока по RTSPS")}</span>${copyChipHtml(accKeyUrl(r),"Адрес")}
      <span class="sub">${i18n("Адрес потока по HTTPS")}</span>${https?`<span data-key-https>${copyChipHtml(https,"Адрес")}</span>`:`<span class="sub" data-key-https-off>${i18n("Веб-сервер выключен. Чтобы получить адрес HTTPS, включите веб-сервер в карточке сервера.")}</span>`}</div>
    <p class="sub">${i18n("В адресах замените N на номер камеры, а ИМЯ-СЕРВЕРА на имя сервера заглавными буквами. По HTTPS сервер отдаёт видео в формате MJPEG. Ключ работает только по RTSPS и HTTPS. По открытому RTSP и HTTP сервер ключ не принимает.")}</p></div>`,
    `<button type="button" class="btn s pri" ${onEv("click",["accKeySecretClose"])}>${i18n("Готово")}</button>`);
}
function accKeySecretClose(){
  const m=document.getElementById("bmodal");
  if(m?.querySelector("[data-key-secret]")){document.getElementById("bmBody").innerHTML="";document.getElementById("bmFoot").innerHTML="";document.getElementById("bmTitle").innerHTML=""}
  closeBulkModal();
}
// Отзыв: ввод числа, затем отсчёт с «Отменить» — запрос уходит, когда отсчёт кончился
function accKeyRevoke(id){
  const k=accKeysLive().find(x=>x.id===id);if(!k)return;
  const u=accUser(k.userId);
  askConfirm("Отозвать ключ?",`<ul class="bk-del"><li>${i18n("Консоль отзовёт ключ")} «${escHtml(k.name)}»${u?` ${i18n("пользователя")} ${escHtml(u.login)}`:""}.</li><li>${i18n("Программа с этим ключом перестанет получать видео не позже чем через минуту.")}</li><li>${i18n("Отозванный ключ вернуть нельзя. Для программы выпустите новый ключ.")}</li></ul>`,"",i18n("Отозвать"),()=>{
    scheduleDelete(["akey:"+id],{label:`${i18n("Ключ")} «${k.name}»`,when:"отзыв через",commit:()=>{
      API.del(`/access/keys/${encodeURIComponent(id)}`).then(()=>{toast(`${i18n("Консоль отозвала ключ")} «${k.name}».`);return accKeysLoad()}).catch(e=>{toast(accKeyProblem(e));accKeysRepaint()});
    },cancel:()=>accKeysRepaint()});
    accKeysRepaint();
  },{html:true,typeCount:1});
}
// Раздел «Ключи доступа» в «Правах»: все ключи системы — при утечке и для аудита. Выпуск — только из карточки пользователя
let accKeyFilt="all";
function accKeyFiltSet(v){accKeyFilt=v;accUI()}
function accKeysUI(){
  if(!accKeys)accKeysLoad();
  const all=accKeysLive(),soon=all.filter(accKeySoon),off=all.filter(k=>k.state!=="active"),never=all.filter(k=>!k.lastUsedAt);
  const sets={all,soon,off,never};
  if(accKeyFilt!=="all"&&!sets[accKeyFilt]?.length)accKeyFilt="all";
  const list=sets[accKeyFilt]||all;
  const chips=[["all","Все"],["soon","Срок кончается"],["off","Не работают"],["never","Ни разу не входили"]].map(([id,t])=>`<button type="button" class="acc-filt ${accKeyFilt===id?"on":""}" data-key-filt="${id}" ${id!=="all"&&!sets[id].length?"disabled":""} ${onEv("click",["accKeyFiltSet",id])}>${i18n(t)} <b>${sets[id].length}</b></button>`).join("");
  const sub=accMeManagesUsers()?i18n("Здесь консоль показывает все ключи доступа к потоку. Новый ключ выпускают в карточке пользователя, на вкладке «Ключи доступа»."):i18n("Здесь консоль показывает ваши ключи доступа к потоку. Ключи других пользователей видит администратор или пользователь с правом «Настройка прав пользователей».");
  paintMain(mainHd("",i18n("Ключи доступа"),sub,accListTabs(),accActsHtml())+
    `<div class="sc">${accKeysStateHtml()}<div class="acc-filts" data-key-filts>${chips}</div>${listCard({key:"akeys",title:"Ключи доступа",head:`<span class="sub">${i18n("Показано")} ${list.length} ${i18n("из")} ${all.length}</span>`,items:list,text:accKeyText,row:k=>accKeyRowHtml(k,true),wrap:accKeyTable(true),
      empty:all.length?"Ключей с этим отбором нет":"В системе нет ключей доступа",ph:"Имя ключа, идентификатор или пользователь…",unit:"ключ|ключа|ключей"})}</div>`);
}
// Снимок прав не пришёл: строка вместо раздела, запрос повторяется при новом заходе
function accDownUI(){
  paintMain(mainHd("",i18n("Права"),ACC_SUB,"","")+`<div class="sc"><div class="nt err" data-acc-down>${i18n("Права сейчас недоступны")}</div></div>`);
  if(accRetrying)return;
  accRetryingSet(true);
  accFetch().then(a=>{accDownSet(false);accSetSnapshot(a);accLast=a;accFullOk=true;if(app==="acc")paint()}).catch(e=>{if(e?.status===403){accDeniedSet(true);accDownSet(false);if(app==="acc")setApp("hw");else renderRail()}}).then(()=>{accRetryingSet(false)});
}
function accUI(){
  if(accDown)return accDownUI();
  accGroupCache.clear();accObjGroupCache.clear();accObjCache.clear();accData();
  if(accKeysOn()&&!accKeys)accKeysLoad();
  accUIBody();
  // Расхождение роли видно в разделе всегда, пока оно есть
  const sc=document.querySelector("#main .sc");
  if(sc&&accSpreadRows().length&&!document.getElementById("accSpread"))sc.insertAdjacentHTML("afterbegin",accSpreadHtml());
}
function accUIBody(){
  if(accSel.startsWith("role:")&&accSelRole())return accRoleUI(accSelRole());
  if(accSel.startsWith("user:")&&accUser(accSel.slice(5)))return accUserUI(accUser(accSel.slice(5)));
  if(accSel.startsWith("grp:")&&accGroupRow(accSel.slice(4)))return accGroupUI(accSel.slice(4));
  if(accSel.startsWith("ug:")&&accUG(accSel.slice(3)))return accUGroupUI(accUG(accSel.slice(3)));
  if(accSel.startsWith("cat:")&&accCat(accSel.slice(4)))return accCatUI(accCat(accSel.slice(4)));
  if(accSel==="keys"&&accKeysOn())return accKeysUI();
  if(accSel==="ugroups")return accUGroupsUI();
  if(accSel==="cats"&&can("feature:accessCatalogs"))return accCatsUI();
  if(accSel==="users")return accUsersUI();
  if(accSel==="groups")return accGroupsUI();
  if(accSel==="check")return accCheckUI();
  if(accSel==="compare")return accCmpUI();
  accSel="roles";accRolesUI();
}
const ACC_SUB="Роли, пользователи и группы пользователей домена. Роль получает права на папки устройств (те же, что в «Оборудовании») и на отдельные объекты. Пользователь получает наибольшее значение из всех своих действующих ролей: личных и полученных через группы";
function accListTabs(){
  const cur=accSel.startsWith("grp:")?"groups":/^(ugroups|ug:|cats|cat:)/.test(accSel)?"ugroups":accSel;
  return[["roles","Роли"],["users","Пользователи"],["ugroups","Группы пользователей"],["groups","Папки устройств"],...(accKeysOn()?[["keys","Ключи доступа"]]:[]),["check","Проверка"]].map(([id,x])=>`<button class="tab ${cur===id?"on":""}" ${onEv("click",["accGo",`${id}`])}>${i18n(x)}${id==="check"&&accIssues().length?` <span class="acc-tabcnt warn">${accIssues().length}</span>`:""}</button>`).join("");
}
function accGroupsUI(){
  const items=accGroups(domainFilter);
  const body=listCard({key:"accgroups",how:"acc",title:`${i18n("Папки устройств")} · ${accDomName(domainFilter)}`,items,
    text:g=>[g.name,domainLabel(g.dom)],
    row:g=>`<div class="it" ${onEv("click",["accGo",`grp:${g.id}`,"rights"])}>${ic(g.root?"domain":"folder")}<span>${escHtml(g.root?accGroupName(g.id):g.name)}${g.root?"":`<small>${escHtml(domainLabel(g.dom))}</small>`}</span></div>`,
    ph:"Поиск…",unit:"папка|папки|папок",empty:"Нет папок"});
  paintMain(mainHd("",i18n("Права"),ACC_SUB,accListTabs(),accActsHtml())+`<div class="sc">${body}</div>`);
}
function accCompareWith(rid){if(rid)accCmp[0]=rid;accGo("compare")}
function accRoleActionsHtml(rid=""){
  return accActsHtml()+`<button type="button" class="btn s" ${onEv("click",["accCompareWith",rid])}>${i18n("Сравнить роли")}</button><button type="button" class="btn s pri" ${onEv("click",["accWzOpen"])}>${i18n("Новая роль")}</button>`;
}
function accRolesUI(){
  const rs=accRoles(),ordinary=rs.filter(r=>!r.g.unr);
  const rows=rs.map(r=>{
    const us=accRoleUsers(r.id,true),shown=us.slice(0,4).map(u=>escHtml(u.login)).join(", "),d=accRoleDiff(r.id);
    return`<tr class="click" ${onEv("click",["accGo",`role:${r.id}`])}><td><button type="button" class="lk">${escHtml(r.n)}</button>${accIsOwn(r.id)?` · <span class="sub">${i18n("ваша роль")}</span>`:""}${d.any?` <span class="acc-mod">●</span>`:""}<small class="acc-cmt">${escHtml(r.comment||"")}</small></td>
      <td>${us.length?shown+(us.length>4?` <span class="sub">${i18n("и ещё")} ${us.length-4}</span>`:""):`<span class="sub">${i18n("никому не назначена")}</span>`}</td>
      <td class="${r.g.unr||accHasNo(r.g)?"acc-em":""}">${escHtml(accSummary(r.g))}</td></tr>`}).join("");
  paintMain(mainHd("",i18n("Права"),ACC_SUB,accListTabs(),
    accRoleActionsHtml())
    +`<div class="sc">${ordinary.length?"":`<div class="nt">${i18n("Ролей нет, кроме администратора. Создать роль")}</div>`}
      ${card("Роли",`<table class="acc-tbl"><tr><th>${i18n("Роль")}</th><th>${i18n("Действующие пользователи")}</th><th>${i18n("Функции")}</th></tr>${rows}</table>`)}</div>`);
}
const ACC_UFILT_ALL=[["all","Все"],["noroles","Без действующих ролей"],["off","Выключены"],["stale","Не входили 90 дней"],["expired","Срок истёк"],["soon","Срок истекает"],["ldap","Из LDAP"],["multi","Несколько ролей"]];
function accUFilt(){return ACC_UFILT_ALL.filter(([id])=>id!=="ldap"||can("feature:accessCatalogs"))}
function accUserMatch(u,f){
  switch(f){
    case"noroles":return!accUserRoles(u,true).length;
    case"off":return!u.on;
    case"stale":return accStale(u);
    case"expired":return accAcctExpired(u)||accUserRoles(u,false).some(id=>accExpired(u,id));
    case"soon":return accAcctSoon(u)||accUserRoles(u,false).some(id=>accSoon(u,id));
    case"ldap":return!!u.ldap;
    case"multi":return accUserRoles(u,true).length>1;
    default:return true;
  }
}
function accUserRolesHtml(u,linkTab){
  const srcs=accUserRoleSrcs(u);
  if(!srcs.length)return`<span class="sub">${i18n("нет ролей, поэтому вход невозможен")}</span>`;
  return srcs.map(e=>{const id=e.rid,t=accEffUntil(u,id),ex=accExpired(u,id),soon=accSoon(u,id);
    const via=e.via?`<span class="acc-chip sm grp" data-tip="${i18n("через группу")} ${[e.via,...e.alsoVia].map(g=>"«"+escHtml(accUGName(g))+"»").join(", ")}">${escHtml(accUGName(e.via))}</span>`:"";
    return`<span class="acc-chip ${ex?"exp":soon?"warn":""}" data-tip="${ex?i18n("Срок истёк"):t?i18n("Действует до")+" "+accFmt(t):""}"><button type="button" class="lk" ${onEv("click",onEv.stop,["accGo",`role:${id}`,`${linkTab||"global"}`])}>${escHtml(accRoleName(id))}</button>${t?` <small>${ex?i18n("истёк"):i18n("до")+" "+accFmt(t)}</small>`:""}</span>${via}`}).join("");
}
function accUserStateHtml(u){
  if(!u.on)return`<span class="bd off">${i18n("выключен")}</span>`;
  if(accAcctExpired(u))return`<span class="bd off">${i18n("срок истёк")} ${accFmt(u.expires)}</span>`;
  if(accAcctSoon(u))return`<span class="bd">${i18n("до")} ${accFmt(u.expires)}</span>`;
  return`<span class="bd">${i18n("включён")}</span>`;
}
function accUserMatchAll(u){
  return accUserMatch(u,accUserFilt)&&accUserRSMatch(u);
}
function accUserRSMatch(u){
  return(!accUserRoleFilt||accUserRoles(u,false).includes(accUserRoleFilt))&&(!accUserSrcFilt||(accUserSrcFilt==="ldap")===!!u.ldap)&&(!accUserGrpFilt||accGroupsOf(u).some(g=>g.id===accUserGrpFilt));
}
function accMeId(){return accUsers().find(u=>u.login===ACC_ME)?.id}
// Фильтры списка пользователей: выбор сбрасывается, список — с первой страницы
function accUserFiltSet(k,v){
  if(k==="filt")accUserFilt=v;else if(k==="role")accUserRoleFilt=v;else if(k==="src")accUserSrcFilt=v;else accUserGrpFilt=v;
  accUserSel.clear();accSelMe=false;resetPage("accusers");accUI();
}
function accUsersUI(){
  const all=accUsers(),meId=accMeId();
  if(accUserRoleFilt&&!accRole(accUserRoleFilt))accUserRoleFilt="";
  if(accUserGrpFilt&&!accUG(accUserGrpFilt))accUserGrpFilt="";
  // Выбор переживает страницы и поиск, но не пользователей, которых уже нет.
  const alive=new Set(all.map(u=>u.id));
  [...accUserSel].forEach(id=>{if(!alive.has(id)||id===meId)accUserSel.delete(id)});
  const us=all.filter(accUserMatchAll),base=all.filter(accUserRSMatch);  // чипы считают с учётом селектов «Роль» и «Источник»
  const chips=accUFilt().map(([id,t])=>{const n=id==="all"?base.length:base.filter(u=>accUserMatch(u,id)).length;
    return`<button type="button" class="acc-filt ${accUserFilt===id?"on":""}" ${n||id==="all"?"":"disabled"} ${onEv("click",["accUserFiltSet","filt",id])}>${i18n(t)} <b>${n}</b></button>`}).join("");
  const sels=`<select class="acc-fsel" aria-label="${i18n("Роль")}" ${onEv("change",["accUserFiltSet","role",onEv.value])}><option value="">${i18n("Роль: все")}</option>${accRoles().map(r=>`<option value="${r.id}" ${accUserRoleFilt===r.id?"selected":""}>${i18n("Роль")}: ${escHtml(r.n)}</option>`).join("")}</select>
    <select class="acc-fsel" aria-label="${i18n("Источник")}" ${onEv("change",["accUserFiltSet","src",onEv.value])}>${[["","Источник: все"],["local","Источник: локальные"],["ldap","Источник: LDAP"]].map(([v,t])=>`<option value="${v}" ${accUserSrcFilt===v?"selected":""}>${i18n(t)}</option>`).join("")}</select>
    <select class="acc-fsel" aria-label="${i18n("Группа")}" ${onEv("change",["accUserFiltSet","grp",onEv.value])}><option value="">${i18n("Группа: все")}</option>${accGroupsAll().map(g=>`<option value="${g.id}" ${accUserGrpFilt===g.id?"selected":""}>${i18n("Группа")}: ${escHtml(g.n)}</option>`).join("")}</select>`;
  const cleanFilt=accUserFilt==="all"&&!accUserRoleFilt&&!accUserSrcFilt&&!accUserGrpFilt;
  accUserO={
    key:"accusers",how:"acc",title:"Пользователи",items:us,
    text:u=>[u.login,u.name,u.ldap,...accUserRoles(u,false).map(id=>accRoleName(id)),...accGroupsOf(u).map(g=>g.n)],
    mid:accBulkBar,
    row:u=>{const me=u.login===ACC_ME;
      return`<tr data-uid="${u.id}" class="click ${accUserActive(u)?"":"off"} ${accUserSel.has(u.id)?"sel":""}" ${onEv("click",["accGo",`user:${u.id}`])}><td class="acc-ck" ${onEv("click",onEv.stop)}><input type="checkbox" class="acc-rowchk" ${accUserSel.has(u.id)?"checked":""} ${me?"disabled":""} aria-label="${i18n("Выбрать")} ${escHtml(u.login)}" data-tip="${me?i18n("Свои роли и состояние изменить нельзя"):""}" ${onEv("change",["accUserPick",`${u.id}`,onEv.checked])}></td><td><button type="button" class="lk">${escHtml(u.login)}</button>${me?` · <span class="sub">${i18n("это вы")}</span>`:""}${u.ldap?` <span class="acc-chip sm" data-tip="LDAP ${escHtml(u.ldap)}">LDAP</span>`:""}${accUserDiff(u.id)?` <span class="acc-mod">●</span>`:""}</td><td>${escHtml(u.name)}</td>
        <td>${accUserRolesHtml(u)}</td>
        <td class="${accStale(u)?"acc-warn":"sub"}">${accAgo(u.last)}</td>
        <td>${accUserStateHtml(u)}</td></tr>`},
    wrap:rows=>`<table class="acc-tbl"><tr><th class="acc-ck"><input type="checkbox" id="accPageChk" aria-label="${i18n("Выбрать все на странице")}" data-tip="${i18n("Выбрать все на странице")}" ${onEv("change",["accUserPage",onEv.checked])}></th><th>${i18n("Логин")}</th><th>${i18n("Имя")}</th><th>${i18n("Роли")}</th><th>${i18n("Последний вход")}</th><th>${i18n("Состояние")}</th></tr>${rows}</table>`,
    ph:"Поиск по логину, имени и роли",unit:"пользователь|пользователя|пользователей",empty:cleanFilt?"Пользователей нет":"Таких пользователей нет"
  };
  paintMain(mainHd("",i18n("Права"),ACC_SUB,accListTabs(),accActsHtml()+`<button type="button" class="btn s" ${onEv("click",["accImpOpen"])}>${i18n("Импорт CSV…")}</button><button type="button" class="btn s pri" ${onEv("click",["accUserDlgOpen"])}>${i18n("Новый пользователь")}</button>`)
    +`<div class="sc"><div class="acc-filts">${chips}${sels}</div>${listCard(accUserO)}</div>`);
  accSelHead();
}
// ── Выбор и массовые правки ──
// Выбор живёт в accUserSel (список) и accMemSel (вкладка «Пользователи» роли).
// Текущий администратор в выбор не попадает: свои роли и состояние он менять
// не может, и защита от самоблокировки всё равно отказала бы.
function accSelUsers(){return accUsers().filter(u=>accUserSel.has(u.id)&&u.login!==ACC_ME)}
function accBulkIds(sc){const me=accMeId();return[...(sc==="m"?accMemSel:accUserSel)].filter(id=>id!==me&&accUser(id))}
function accWho(n){return`${n} ${i18n(plural(n,"пользователь|пользователя|пользователей"))}`}
function accWhoGen(n){return`${n} ${i18n(plural(n,"пользователя|пользователей|пользователей"))}`}
function accBulkBar(found){
  const n=accUserSel.size,pool=found.filter(u=>u.login!==ACC_ME),all=pool.length>0&&pool.every(u=>accUserSel.has(u.id));
  const inList=new Set(found.map(u=>u.id)),hid=[...accUserSel].filter(id=>!inList.has(id)).length;
  const b=(label,act,cls)=>`<button type="button" class="btn s ${cls||""}" ${n?"":"disabled"} ${onEv("click",act)}>${i18n(label)}</button>`;
  const pick=all?"":pool.length?`<button type="button" class="btn s" ${onEv("click",["accUserSelAll",true])}>${i18n("Выбрать всех найденных")} (${pool.length})</button>`:"";
  const clear=n?`<button type="button" class="btn s" ${onEv("click",["accUserSelAll",false])}>${i18n("Снять выделение")}</button>`:"";
  return`<div class="acc-bulk" id="accBulkBar" role="toolbar" aria-label="${i18n("Действия над выбранными")}"><div class="l"><span class="cnt">${n?`${i18n("Выбрано")} ${n}`:i18n("Ничего не выбрано")}${hid?` <span class="sub" style="font-weight:400">· ${i18n("из них")} ${hid} ${i18n("не в списке")}</span>`:""}</span>${pick}${clear}${accSelMe?`<span class="hint">${i18n("Консоль убрала вас из выборки. Свои роли и состояние изменить нельзя")}</span>`:""}</div>
    <div class="r">${b("Назначить роль…","accBulkMenu(this,'assign','u')")}${b("Снять роль…","accBulkMenu(this,'remove','u')")}${b("Срок роли…","accBulkOpen('until','','u')")}${b("Включить","accBulkOn(true)")}${b("Выключить","accBulkOn(false)")}${b("Срок учётной записи…","accBulkOpen('acct','','u')")}${b("В группу…","accBulkGrpMenu(this,'in')")}${b("Из группы…","accBulkGrpMenu(this,'out')")}
      <button type="button" class="btn s" data-tip="${n?`${i18n("выбранных")} ${n}`:`${i18n("всех найденных")} ${found.length}`}" ${onEv("click",["accUserExport"])}>${i18n("Экспорт CSV")}</button>${b("Удалить…","accUserDelete()","danger")}</div></div>`;
}
// Перерисовка на месте: страница не прыгает и поиск не теряет фокус.
function accSelCur(){return accSel.startsWith("role:")?accMemSel:accSel.startsWith("ug:")?accGSel:accUserSel}
function accSelHead(){
  const sel=accSelCur(),h=document.getElementById("accPageChk");
  if(!h)return;
  const rows=[...document.querySelectorAll("#main tr[data-uid]")].filter(tr=>tr.querySelector("input.acc-rowchk:not(:disabled)"));
  const k=rows.filter(tr=>sel.has(tr.dataset.uid)).length;
  h.checked=rows.length>0&&k===rows.length;h.indeterminate=k>0&&k<rows.length;
}
function accSelPaint(){
  const sel=accSelCur(),bar=document.getElementById("accBulkBar");
  if(bar)bar.outerHTML=accSel.startsWith("role:")?accMemBar(accSelRole(),listFound(accMemO)):accSel.startsWith("ug:")?accGmBar(accUG(accSel.slice(3)),listFound(accGmO)):accBulkBar(listFound(accUserO));
  document.querySelectorAll("#main tr[data-uid]").forEach(tr=>{const on=sel.has(tr.dataset.uid);tr.classList.toggle("sel",on);const c=tr.querySelector("input.acc-rowchk");if(c)c.checked=on});
  accSelHead();
}
function accSelToggle(set,id,on){on?set.add(id):set.delete(id);if(!set.size)accSelMe=false;accSelPaint()}
function accUserPick(id,on){accSelToggle(accUserSel,id,on)}
function accSelPage(set,on){
  const me=accMeId();
  document.querySelectorAll("#main tr[data-uid]").forEach(tr=>{const id=tr.dataset.uid;if(id===me){if(on)accSelMe=true;return}
    if(!tr.querySelector("input.acc-rowchk"))return;  // строка без галочки (роль или группа выдана не напрямую) в выбор не входит
    on?set.add(id):set.delete(id)});
  if(!on||!set.size)accSelMe=false;accSelPaint();
}
function accUserPage(on){accSelPage(accUserSel,on)}
function accUserSelAll(on){
  if(on)listFound(accUserO).forEach(u=>{if(u.login===ACC_ME)accSelMe=true;else accUserSel.add(u.id)});
  else{accUserSel.clear();accSelMe=false}
  accSelPaint();
}
// Все действия идут в черновик одним accGuard: либо применяются ко всем, либо
// ни к одному, если администратор остался бы один без входа.
// Удалённый пользователь уходит и из составов групп, иначе в них остаются призраки.
function accDropUsers(st,set){st.users=st.users.filter(u=>!set.has(u.id));(st.groups||[]).forEach(g=>{g.members=g.members.filter(id=>!set.has(id))})}
function accBulkRun(ids,fn,del){
  const set=new Set(ids);
  const ok=accGuard(st=>{if(del)accDropUsers(st,set);else st.users.forEach(u=>{if(set.has(u.id))fn(u)})});
  if(ok)accEdited();
  return ok;
}
function accAssignFn(rid,date){
  return u=>{u.roles=[...new Set([...u.roles,rid])];u.until=u.until||{};if(date)u.until[rid]=date;else delete u.until[rid]};
}
function accBulkMenu(el,kind,sc){
  const ids=accBulkIds(sc),us=ids.map(id=>accUser(id));if(!us.length)return;
  let html;
  if(kind==="assign")html=accRoles().map(r=>`<button type="button" class="mi" ${onEv("click",["accBulkOpen","assign",`${r.id}`,`${sc}`])}>${escHtml(r.n)}<small>${escHtml(accSummary(r.g))}</small></button>`).join("");
  else{
    const via=r=>us.filter(u=>!u.roles.includes(r.id)&&accUserRoles(u,false).includes(r.id)).length;
    const rs=accRoles().map(r=>[r,us.filter(u=>u.roles.includes(r.id)).length,via(r)]).filter(x=>x[1]||x[2]);
    html=rs.length?rs.map(([r,k,v])=>`<button type="button" class="mi" ${k?"":"disabled"} ${onEv("click",["accBulkRemove",`${r.id}`,`${sc}`])}>${escHtml(r.n)}<small>${i18n("у")} ${k} ${i18n("из")} ${us.length}${v?` · ${i18n("у")} ${v} ${i18n("только через группу, здесь роль снять нельзя")}`:""}</small></button>`).join("")
      :`<div class="acc-why">${i18n("У выбранных нет ролей")}</div>`;
  }
  accMenuOpen(el,html);
}
function accBulkRemove(rid,sc){
  accMenuClose();
  const ids=accBulkIds(sc),k=ids.filter(id=>accUser(id).roles.includes(rid)).length;
  if(!k)return;
  if(accBulkRun(ids,u=>{u.roles=u.roles.filter(x=>x!==rid);if(u.until)delete u.until[rid]}))
    toast(`${i18n("Роль")} «${accRoleName(rid)}» ${i18n("снята у")} ${accWhoGen(k)} — ${i18n("в черновике")}`);
}
function accBulkOn(on){
  const ids=accBulkIds("u"),n=ids.length;if(!n)return;
  const run=()=>{if(accBulkRun(ids,u=>{u.on=on}))toast(`${i18n(on?"Включено":"Выключено")}: ${accWho(n)} — ${i18n("в черновике")}`)};
  if(on)run();
  else askConfirm(`${i18n("Выключить")} ${accWhoGen(n)}?`,i18n("Пользователи не смогут войти. Консоль добавит изменение в черновик"),"","Выключить",run,{rawMsg:true,rawTitle:true});
}
function accUserDelete(){
  const ids=accBulkIds("u"),n=ids.length;if(!n)return;
  const logins=ids.slice(0,5).map(id=>escHtml(accUser(id).login)).join(", ")+(n>5?` ${i18n("и ещё")} ${n-5}`:"");
  if(ids.some(pendingDelHas)){toast("Консоль удалит выбранное после отсчёта. Чтобы отменить, нажать «Отменить» в уведомлении");return}
  askConfirm(`${i18n("Удалить")} ${accWhoGen(n)}?`,`<p>${logins}</p><p class="sub">${i18n("Консоль добавит изменение в черновик. Пользователи останутся на сервере, пока вы не примените изменения")}</p>`,"","Удалить",()=>scheduleDelete(ids,{label:accWho(n),commit:()=>{
    if(accBulkRun(ids,null,true)){accSelMe=false;toast(`${i18n("Удалено")}: ${accWho(n)} — ${i18n("в черновике")}`)}
  }}),{html:true,rawTitle:true,typeCount:n});
}
// Выгрузка пользователей в CSV: заголовок — английские идентификаторы, они же
// служат шаблоном импорта (см. «Импорт пользователей из CSV»).
const ACC_CSV_COLS=["login","name","email","enabled","roles","role_until","groups","account_until","web_limit","mobile_limit","source","last_login"];
function accCsvQ(v){v=String(v??"");if(/^[=+\-@]/.test(v))v="'"+v;  // не даём Excel принять значение за формулу
  return/[;"\r\n]/.test(v)?`"${v.replace(/"/g,'""')}"`:v}
function accUserCsvRow(u){
  const nm=id=>accRoleName(id);
  return[u.login,u.name,u.email,u.on?1:0,u.roles.map(nm).join("|"),u.roles.filter(id=>accDirUntil(u,id)).map(id=>nm(id)+"="+accDirUntil(u,id)).join("|"),
    accGroupsOf(u).map(g=>g.n).join("|"),u.expires||"",u.web||0,u.mobile||0,u.ldap||"local",u.last||""];
}
function accCsvSave(text,file){
  const blob=new Blob(["\ufeff"+text],{type:"text/csv;charset=utf-8"});
  const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=file;
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
function accUsersCsv(us){return[ACC_CSV_COLS.join(";"),...us.map(u=>accUserCsvRow(u).map(accCsvQ).join(";"))].join("\r\n")}
function accCsvFile(prefix,name){const n=String(name).trim().replace(/[\\\/:*?"<>|\s]+/g,"_").replace(/^_+|_+$/g,"");return(n?prefix+n:prefix.replace(/-$/,""))+".csv"}
function accUsersExport(us,file){
  if(!us.length){toast("Нечего экспортировать");return}
  accCsvSave(accUsersCsv(us),file);
  toast(`${i18n("Экспортировано")} ${accWho(us.length)}`);
}
function accUserExport(){accUsersExport(accUserSel.size?accSelUsers():listFound(accUserO),"users.csv")}
function accGmExport(gid){const g=accUG(gid);if(g)accUsersExport(g.members.map(id=>accUser(id)).filter(Boolean),accCsvFile("group-",g.n))}
function accMemExport(rid){const r=accRole(rid);if(r)accUsersExport(accRoleUsers(rid),accCsvFile("role-",r.n))}
// Окно «Назначить роль…», «Срок роли…», «Срок учётной записи…» над выбранными.
// В карточке роли (sc="m") роль задана и не выбирается.
function accBulkOpen(kind,rid,sc){
  accMenuClose();
  const ids=accBulkIds(sc||"u");if(!ids.length)return;
  const fixed=sc==="m";
  accBk={kind,rid:fixed?accSel.slice(5):rid,fixed,ids,date:""};
  accDrawer("accBulk",kind==="assign"?"Назначить роль":kind==="until"?"Срок роли":"Срок учётной записи");
  document.getElementById("accBulkSt").innerHTML="";document.getElementById("accBulkN").textContent="";
  accBulkRender();
}
function accBulkTargets(){
  const b=accBk,us=b.ids.map(id=>accUser(id)).filter(Boolean);
  return b.kind==="until"?us.filter(u=>u.roles.includes(b.rid)):us;
}
function accBkDate(v){accBk.date=v;accBulkCheck()}
function accBkRid(v){accBk.rid=v;accBulkRender()}
function accBulkRender(){
  const b=accBk;if(!b)return;
  const us=b.ids.map(id=>accUser(id)).filter(Boolean),n=us.length;
  const rs=accRoles().filter(r=>us.some(u=>u.roles.includes(r.id)));
  if(b.kind==="until"&&!b.fixed&&!rs.some(r=>r.id===b.rid))b.rid=rs[0]?.id||"";
  const r=accRole(b.rid);
  const date=label=>`<div class="acc-wz-f" style="margin-top:12px"><label>${i18n(label)}</label><div class="acc-pwd"><input type="date" value="${b.date}" style="max-width:200px" ${onEv("change",["accBkDate",onEv.value])}><span class="sub" style="align-self:center">${i18n("пусто — бессрочно")}</span></div><div class="fld-err" id="accBulkE"></div></div>`;
  const who=`<p class="acc-hint">${i18n("Выбрано")}: ${accWho(n)}</p>`;
  let body,k=n;
  if(b.kind==="assign"){
    const has=us.filter(u=>u.roles.includes(b.rid)).length,viaK=us.filter(u=>!u.roles.includes(b.rid)&&accUserRoles(u,false).includes(b.rid)).length;
    body=`${who}<div class="wsec">${i18n("Роль")} «${escHtml(r?.n||"")}»</div><p class="sub">${escHtml(r?accSummary(r.g):"")}</p>${date("Роль действует до")}${has?`<p class="acc-hint">${i18n("Роль уже есть у")} ${has}, ${i18n("им срок будет обновлён")}</p>`:""}${viaK?`<p class="acc-hint">${i18n("Уже есть через группу у")} ${viaK}: ${i18n("консоль добавит личное назначение к групповому")}</p>`:""}`;
  }else if(b.kind==="until"){
    k=us.filter(u=>u.roles.includes(b.rid)).length;
    const pick=b.fixed?`<div class="wsec">${i18n("Роль")} «${escHtml(r?.n||"")}»</div>`
      :!rs.length?`<p class="sub">${i18n("У выбранных нет ролей")}</p>`:`<div class="wsec">${i18n("Роль")}</div><select ${onEv("change",["accBkRid",onEv.value])}>${rs.map(x=>`<option value="${x.id}" ${x.id===b.rid?"selected":""}>${escHtml(x.n)} — ${i18n("у")} ${us.filter(u=>u.roles.includes(x.id)).length} ${i18n("из")} ${n}</option>`).join("")}</select>`;
    body=`${who}${pick}${rs.length?date("Роль действует до"):""}${rs.length?`<p class="acc-hint">${i18n("Срок получат только те, у кого есть эта роль")}: ${k} ${i18n("из")} ${n}. ${i18n("Если поле пустое, консоль снимет срок")}${(()=>{const v=us.filter(u=>!u.roles.includes(b.rid)&&accUserRoles(u,false).includes(b.rid)).length;return v?`. ${i18n("У")} ${v} ${i18n("роль только через группу. Срок для них задают у группы")}`:""})()}</p>`:""}`;
  }else body=`${who}${date("Учётная запись действует до")}`;
  document.getElementById("accBulkBd").innerHTML=body;
  document.getElementById("accBulkFt").innerHTML=`<button class="btn" ${onEv("click",["accDrawerClose","accBulk"])}>${i18n("Отмена")}</button><button class="btn pri" style="margin-left:auto" ${k?"":"disabled"} ${onEv("click",["accBulkApply"])}>${i18n("В черновик")} (${k})</button>`;
}
function accBulkCheck(){
  const b=accBk,e=document.getElementById("accBulkE"),bad=!!b.date&&accDays(b.date)<0;
  if(e)e.textContent=bad?i18n("Срок уже прошёл"):"";
  return!bad;
}
function accBulkApply(){
  const b=accBk;if(!b||!accBulkCheck())return;
  const k=accBulkTargets().length;
  const fn=b.kind==="assign"?accAssignFn(b.rid,b.date)
    :b.kind==="until"?(u=>{if(!u.roles.includes(b.rid))return;u.until=u.until||{};if(b.date)u.until[b.rid]=b.date;else delete u.until[b.rid]})
    :(u=>{u.expires=b.date});
  if(!accBulkRun(b.ids,fn))return;
  accDrawerClose("accBulk");
  toast(`${i18n(b.kind==="assign"?"Роль назначена":b.kind==="until"?"Срок роли изменён":"Срок учётной записи изменён")}: ${accWho(k)} — ${i18n("в черновике")}`);
}
// ── Роль ──
// Два блока: что роль даёт (права) и кому она выдана. История — про оба.
// Права: функции отдельно, доступ к устройствам — цепочкой «по умолчанию →
// папки → исключения»: каждый шаг перекрывает предыдущий.
const ACC_RPERM=[["global","Функции"],["defs","По умолчанию"],["groups","Папки устройств"],["objects","Исключения"]];
const ACC_RTABS=[["perm","Права"],["members","Назначения"],["history","История"]];
let accPermLast="global";
// Вкладка карточки «Прав»; page — список, который начать с первой страницы; clearG — снять выбор участников группы
function accTabGo(id,page,clearG){accTab=id;if(page)resetPage(page);if(clearG)accGSel.clear();accMenuClose();accUI()}
function accRoleUI(r){
  // Встроенная роль «Администратор» (unr): права не меняются, назначать её можно.
  const own=accIsOwn(r.id),fixed=!!r.g.unr,ro=own||fixed,d=accRoleDiff(r.id);
  if(accTab==="perm")accTab=accPermLast;
  if(!ACC_RPERM.some(t=>t[0]===accTab)&&!ACC_RTABS.some(t=>t[0]===accTab))accTab="global";
  const inPerm=ACC_RPERM.some(t=>t[0]===accTab);if(inPerm)accPermLast=accTab;
  const sr=accSrvRole(r.id),defKeys=ACC_DEFS.map(x=>x[0]),strip=o=>{const c={...(o||{})};defKeys.forEach(k=>delete c[k]);return accCanon(c)};
  const defMod=d.isNew||!!sr&&defKeys.some(k=>(r.own[k]||"")!==(sr.own[k]||"")),funcMod=d.isNew||d.card||!!sr&&strip(r.own)!==strip(sr.own);
  const mark={global:funcMod,defs:defMod,groups:d.groups,objects:d.objs,members:d.users};mark.perm=mark.global||mark.defs||mark.groups||mark.objects;
  const top=inPerm?"perm":accTab,mod=id=>mark[id]?` <span class="acc-mod" data-tip="${i18n("Есть изменения в черновике")}">●</span>`:"";
  const tabsH=ACC_RTABS.map(([id,x])=>`<button class="tab ${top===id?"on":""}" ${onEv("click",["accTabGo",id,id==="members"?`accmem:${r.id}`:null])}>${i18n(x)}${id==="members"?` <span class="acc-tabcnt">${accRoleUsers(r.id,true).length}</span>`:""}${mod(id)}</button>`).join("");
  const exN=inPerm&&!r.g.unr?accExObjs(r,domainFilter).length:0;
  const pill=([id,x],i)=>`<button type="button" role="tab" aria-selected="${accTab===id}" class="acc-pill ${accTab===id?"on":""}" ${onEv("click",["accTabGo",id])}>${i?`<span class="acc-pill-n">${i}</span>`:""}${i18n(x)}${id==="objects"?` <span class="acc-tabcnt">${exN}</span>`:""}${mod(id)}</button>`;
  const seg=inPerm?`<div class="acc-subnav" role="tablist" aria-label="${i18n("Права роли")}">${pill(ACC_RPERM[0],0)}<span class="acc-subnav-sep"></span><span class="acc-subnav-lb">${i18n("Доступ к устройствам")}:</span>${ACC_RPERM.slice(1).map((t,i)=>pill(t,i+1)).join(`<span class="acc-subnav-ar" aria-hidden="true">→</span>`)}</div>`:"";
  const cr=`<button type="button" class="cr-link" ${onEv("click",["accGo","roles"])}>${i18n("Права")}</button><span class="cr-sep">/</span><button type="button" class="cr-link" ${onEv("click",["accGo","roles"])}>${i18n("Роли")}</button>`;
  const title=`<span class="hd-ic">${ic(r.g.unr?"acc_admin":"acc_role")}</span>${i18n("Роль")} «${escHtml(r.n)}»${own?` <span class="acc-own">${i18n("ваша роль")}</span>`:""}${d.isNew?` <span class="acc-own">${i18n("в черновике")}</span>`:""}`;
  const sub=[escHtml(r.comment),can("feature:accessLoginSchedule")?`${i18n("вход:")} ${accTzText(r.tz||0).toLowerCase()}`:"",r.sup?.role&&(r.sup.login||r.sup.export)?accSupText(r):""].filter(Boolean).join(" · ");
  const note=(fixed?`<div class="nt">${i18n("Это встроенная роль. У неё есть все права. Её права нельзя изменить, а роль нельзя удалить. Исключения других ролей не действуют на её пользователей. Пользователь становится администратором, когда получает эту роль")}</div>`:"")
    +(own&&!fixed?`<div class="nt">${i18n("Вы не можете изменить права своей роли")}</div>`:"");
  const acts=accRoleActionsHtml(r.id);
  const body={global:accGlobalHtml,defs:accDefsHtml,groups:accGroupsTabHtml,objects:accObjectsHtml,members:accMembersHtml,history:accRoleHistoryHtml}[accTab](r,accTab==="members"?own||(fixed&&!accMeAdmin()):ro);
  paintMain(mainHd(cr,title,sub,tabsH,acts)+`<div class="sc">${note}${seg}${body}</div>`);
}
function accDeleteRole(rid,stay){
  const r=accRole(rid),us=accRoleUsers(rid);
  if(r?.g.unr){toast(i18n("Встроенную роль «Администратор» удалить нельзя"));return}
  if(pendingDelHas(rid)){toast("Консоль удалит роль после отсчёта. Чтобы отменить, нажать «Отменить» в уведомлении");return}
  askConfirm("Удалить роль?",`${i18n("Роль")} «${r.n}» ${i18n("будет удалена")}${us.length?`, ${us.length} ${plural(us.length,"пользователь потеряет|пользователя потеряют|пользователей потеряют")} ${i18n("её права")}`:""}. ${i18n("Консоль добавит изменение в черновик")}`,"","Удалить",()=>scheduleDelete([rid],{label:`${i18n("Роль")} «${r.n}»`,commit:()=>{
    const ok=accGuard(st=>{st.roles=st.roles.filter(x=>x.id!==rid);st.users.forEach(u=>{u.roles=u.roles.filter(x=>x!==rid);if(u.until)delete u.until[rid]});(st.groups||[]).forEach(g=>{g.roles=g.roles.filter(x=>x!==rid)});st.roles.forEach(x=>{if(x.sup?.role===rid)x.sup={role:"",login:false,export:false}})});
    if(ok){accResolveAll();if(stay)accUI();else accGo("roles")}
  }}),{rawMsg:true,typeCount:1});
}
function accSw(on,act,ro,label,title){
  return`<div class="sw ${on?"on":""} ${ro?"dis":""}" role="switch" aria-checked="${on}" aria-label="${escHtml(label||"")}" ${title?`data-tip="${escHtml(title)}"`:""} ${ro?'aria-disabled="true"':`tabindex="0" ${onEv("click",act)} ${onEv("keydown",onEv.key(" ","Enter"),onEv.prevent,act)}`}></div>`;
}
function accSelect(kind,v,act,ro,withUnset,label){
  const opts=(withUnset?[["","Не задано"]]:[]).concat(ACC_LV[kind]);
  return`<select ${ro?"disabled":""} aria-label="${escHtml(label||"")}" ${onEv("change",act)}>${opts.map(([k,t])=>`<option value="${k}" ${k===(v||"")?"selected":""} data-tip="${escHtml(ACC_LV_HINT[kind]?.[k]||"")}">${i18n(t)}</option>`).join("")}</select>`;
}
// «Глобальные»: функции разделов по группам, карты, тревоги, закладки,
// управление правами, права по умолчанию и ограничения.
function accSettingOpen(rid){accSetting[rid]=1;accUI()}
// Глубина просмотра архива — в днях на экране, в часах в записи
function accDepthSet(rid,v){accSetOwnField(rid,"depth",Math.max(0,Math.round(+v||0))*24)}
function accGlobalHtml(r,ro){
  const g=r.g;
  if(g.unr)return`<div class="nt">${i18n("Все функции, все карты, тревоги и закладки, управление правами и доступ ко всем устройствам")}</div>`;
  if(accHasNo(g)&&!accSetting[r.id]&&!ro&&!accRoleDiff(r.id).global)
    return`<div class="card"><div class="cb acc-empty"><p>${i18n("Права не заданы. С этой ролью пользователь не сможет войти")}</p>
      <button type="button" class="btn pri" ${onEv("click",["accSettingOpen",r.id])}>${i18n("Задать")}</button></div></div>`;
  const dis=ro||g.unr;
  const warn=[];
  if(!accCanSignIn(g))warn.push(`<div class="nt err">${i18n("Без права «Вход в веб-интерфейс» пользователи роли не смогут войти")}</div>`);
  const featGroups=ACC_FEAT_GROUPS.filter(gr=>ACC_FEATURES.some(f=>f[2]===gr)).map(gr=>`<div class="acc-fgrp"><div class="acc-fgrp-h">${i18n(gr)}</div>${ACC_FEATURES.filter(f=>f[2]===gr).map(([k,t])=>{
    return`<div class="ln ln-sw">${accSw(g.feat.includes(k),`accFeat('${r.id}','${k}')`,dis||(k==="USERS_RIGHTS_SETUP"&&!accMeAdmin()),t)}<div>${i18n(t)}${k==="DEVICES_SETUP"?`<small>${i18n("Одно право разрешает и просмотр, и изменение камер. Право действует, где уровень камеры не «Нет». Если право по умолчанию «Нет», камеру вне папок создать нельзя")}</small>`:k==="ARCHIVES_SETUP"?`<small>${i18n("Действует, где уровень камеры даёт доступ к архиву")}</small>`:ACC_FEAT_NOTE[k]?`<small>${i18n(ACC_FEAT_NOTE[k])}</small>`:""}</div></div>`}).join("")}</div>`).join("");
  const sel=(k,t,kind)=>`<div><label>${i18n(t)}</label>${accSelect(kind,g[k],`accSetOwnField('${r.id}','${k}',this.value)`,dis,false,t)}</div>`;

  const sup=r.sup||{role:"",login:false,export:false};
  const supRoles=accRoles().filter(x=>x.id!==r.id);
  const restr=ACC_RESTR.map(([k,t])=>`<div class="ln ln-sw">${accSw(!!g.restr?.[k],`accRestr('${r.id}','${k}')`,ro,t)}<div>${i18n(t)}${ACC_RESTR_NOTE[k]?`<small>${i18n(ACC_RESTR_NOTE[k])}</small>`:""}</div></div>`).join("");
  const parts=[can("feature:accessDepth")?`<div><label>${i18n("Глубина просмотра архива")}</label><div class="acc-pwd"><input type="number" min="0" step="1" value="${g.depth?Math.round(g.depth/24):0}" ${ro?"disabled":""} style="max-width:120px" ${onEv("change",["accDepthSet",r.id,onEv.value])}><span class="sub" style="align-self:center">${i18n("дней; 0 — без ограничения")}</span></div></div>`:"",can("feature:accessSupervision")?(sup.role||!ro?`<div><label>${i18n("Подтверждение супервизором")}</label><select ${ro?"disabled":""} ${onEv("change",["accSup",`${r.id}`,"role",onEv.value])}><option value="">${i18n("не требуется")}</option>${supRoles.map(x=>`<option value="${x.id}" ${x.id===sup.role?"selected":""}>${i18n("роль")} «${escHtml(x.n)}»</option>`).join("")}</select>
        <div class="acc-chips" style="margin-top:6px"><label class="acc-chk"><input type="checkbox" ${sup.login?"checked":""} ${ro||!sup.role?"disabled":""} ${onEv("change",["accSup",`${r.id}`,"login",onEv.checked])}> ${i18n("вход")}</label><label class="acc-chk"><input type="checkbox" ${sup.export?"checked":""} ${ro||!sup.role?"disabled":""} ${onEv("change",["accSup",`${r.id}`,"export",onEv.checked])}> ${i18n("экспорт")}</label></div></div>`:""):""].filter(Boolean).join("");
  const showRestr=can("feature:accessRestrictions")&&ACC_RESTR.length;
  const limits=parts||showRestr?card("Ограничения",`${parts?`<div class="g">${parts}</div>`:""}${showRestr?`<div class="acc-feats" style="margin-top:10px">${restr}</div>`:""}`):"";
  return`${warn.join("")}

    ${card("Доступ к функциям",`<div class="acc-feats acc-g2">${featGroups}</div>`)}
    ${card("Карты, тревоги, закладки",`<div class="g acc-g3">${ACC_GLOB.map(([k,t,kind])=>sel(k,t,kind)).join("")}</div>`)}
    ${can("feature:accessUserRights")?card("Права на управление правами",`<div class="g"><div><label>${i18n("Уровень")}</label>${accSelect("ur",g.ur,`accSetOwnField('${r.id}','ur',this.value)`,dis,false,"Права на управление правами")}</div>
      <p class="sub" style="margin:22px 0 0">${i18n("«Права на папки и объекты» дают только доступ к устройствам: папки устройств и исключения. «Все» дают также доступ к ролям и пользователям")}</p></div>`):""}
    ${limits}`;
}
function accFeat(rid,k){
  const r=accRole(rid);if(!r)return;
  const has=r.own.feat.includes(k),next=has?r.own.feat.filter(x=>x!==k):[...r.own.feat,k];
  const doIt=()=>{r.own.feat=next;accEdited()};
  if(has&&k==="WEB_UI_LOGIN"&&!r.g.unr){
    askConfirm("Запретить вход в веб-интерфейс?",`${i18n("Роль")} «${r.n}» ${i18n("потеряет право «Вход в веб-интерфейс». Её пользователи не смогут войти. Консоль добавит изменение в черновик")}`,"","Запретить",doIt,{rawMsg:true});
    return;
  }
  doIt();
}

function accSetOwnField(rid,k,v){const r=accRole(rid);if(!r)return;r.own[k]=v;accEdited()}
function accRestr(rid,k){const r=accRole(rid);if(!r)return;r.own.restr=r.own.restr||{};r.own.restr[k]=!r.own.restr[k];if(!r.own.restr[k])delete r.own.restr[k];accEdited()}
function accSup(rid,k,v){const r=accRole(rid);if(!r)return;r.sup=r.sup||{role:"",login:false,export:false};r.sup[k]=v;if(k==="role"&&!v){r.sup.login=false;r.sup.export=false}if(k==="role"&&v&&!r.sup.login&&!r.sup.export)r.sup.login=true;accEdited()}

// Шаг 1 цепочки: что роль даёт на объект, если ни папка, ни исключение не задали своего.
function accDefsHtml(r,ro){
  const g=r.g,dis=ro||g.unr;
  const sel=(k,t,kind)=>`<div data-def="${k}"><label>${i18n(t)}</label>${accSelect(kind,g[k],`accSetOwnField('${r.id}','${k}',this.value)`,dis,false,t)}</div>`;
  const defGroups=ACC_DEF_GROUPS.filter(gr=>ACC_DEFS.some(d=>d[3]===gr)).map(gr=>`<div class="acc-fgrp-h">${i18n(gr)}</div><div class="g acc-g3">${ACC_DEFS.filter(d=>d[3]===gr).map(([k,t,kind])=>sel(k,t,kind)).join("")}</div>`).join("");
  return`${g.unr?`<div class="nt">${i18n("Это встроенная роль. У неё есть все права, поэтому консоль не проверяет права на устройства")}</div>`:""}
    ${accForbidsDef(g)?`<div class="nt">${i18n("Право на камеры по умолчанию — «Нет». Роль не будет видеть новые камеры. Выдать права на папку или изменить право по умолчанию")}</div>`:""}
    <p class="acc-hint">${i18n("Действует на объект, если его папки устройств и исключение не задают своё значение")}</p>
    ${card("Права по умолчанию",defGroups)}`;
}
// «На папки»: матрица «папка × тип доступа», колонки собраны в группы.
// Унаследованное видно сразу: серым, со стрелкой — от ближайшей папки выше,
// где задано, без стрелки — право роли по умолчанию; уголок — своё значение
// заменяет значение папки выше.
function accGroupsTabHtml(r,ro){
  const rows=accGroups(domainFilter).map(g=>({rid:r.id,gid:g.id,label:g.root?accGroupName(g.id):g.name,depth:g.depth,ro:ro||r.g.unr,unr:r.g.unr,dom:g.dom}));
  const n=Object.keys(r.groups).filter(id=>accGroups(domainFilter).some(g=>g.id===id)).length;
  return`${r.g.unr?`<div class="nt">${i18n("Это встроенная роль. У неё есть все права, поэтому консоль не проверяет права на папки")}</div>`:""}
    ${card(`${i18n("Права роли на папки устройств")} · ${accDomName(domainFilter)}`,accMatrixHtml(rows,i18n("Папка"),"role:"+r.id),`<span class="ch-cams-cnt">${i18n("задано для")} <b>${n}</b> ${plural(n,"папки|папок|папок")}</span>`)}`;
}
function accFocAt(i,j){accFoc.r=i;accFoc.c=j}
function accMatrixHtml(rows,first,scope){
  if(accFoc.scope!==scope+"|"+domainFilter)accFoc={r:0,c:0,scope:scope+"|"+domainFilter};
  accFoc.r=Math.min(accFoc.r,rows.length-1);
  accMxRows=rows;
  const groups=[];ACC_GF.forEach(([,,gr])=>{const l=groups.at(-1);if(l&&l.n===gr)l.c++;else groups.push({n:gr,c:1})});
  const head=`<tr class="acc-mx-g"><th rowspan="2" class="rh">${first}</th>${groups.map(g=>`<th colspan="${g.c}">${i18n(g.n)}</th>`).join("")}</tr><tr>${ACC_GF.map(f=>`<th>${i18n(f[1])}</th>`).join("")}</tr>`;
  const body=rows.map((row,i)=>`<tr><th scope="row" class="rh" style="padding-left:${8+row.depth*16}px">${escHtml(row.label)}</th>${ACC_GF.map(([f,ft],j)=>{
    const v=accGv(row.rid,row.gid,f),chg=v!==accGvSrv(row.rid,row.gid,f);
    let txt,cls="",title="";
    if(row.unr){txt="—";cls="unset";title=i18n("Встроенная роль: всё")}
    else if(v){txt=accLv(f,v);const h=accInh(row.rid,row.gid,f,row.dom);const gn=accGroupName(row.gid);title=`${i18n("Своё значение папки устройств")} «${gn}»`;if(h.k==="grp"&&h.v!==v){cls="ovr";title=`${i18n("Своё значение папки устройств")} «${gn}». ${i18n("Для неё действует это значение, а не значение")} «${accLv(f,h.v)}» ${i18n("из папки устройств выше")}, «${accGroupName(h.g)}»`}}
    else{const h=accInh(row.rid,row.gid,f,row.dom);cls=h.k==="grp"?"inh":"def";txt=(h.k==="grp"?"↑ ":"")+accLv(f,h.v);
      title=h.k==="grp"?`${i18n("У папки устройств")} «${accGroupName(row.gid)}» ${i18n("своего значения нет. Значение взято из папки устройств выше")}, «${accGroupName(h.g)}»`:i18n("Значение нигде не задано. Действует право по умолчанию")}
    return`<td class="c ${cls} ${chg?"chg":""} ${row.ro?"ro":""}" role="gridcell" tabindex="${i===accFoc.r&&j===accFoc.c?0:-1}" data-mx="${i}:${j}" ${onEv("mouseenter",["accTipShow",onEv.el,i,j])} ${onEv("mouseleave",["accTipLeave"])} aria-label="${escHtml(row.label)}, ${i18n(ft)}: ${txt}" ${onEv("click",["accCellClick",onEv.event,i,j])} ${onEv("keydown",["accCellKey",onEv.event,i,j])} ${onEv("focus",["accFocAt",i,j])}>${txt}</td>`}).join("")}</tr>`).join("");
  const lg=(cls,txt,t)=>`<span class="acc-lg-i"><span class="acc-lg ${cls}">${txt.replace("Полный",i18n("Полный"))}</span>${i18n(t)}</span>`;
  return`<div class="acc-legend">${lg("","Полный","своё значение папки устройств")}${lg("inh","↑ Полный","своего значения нет, значение взято из папки устройств выше")}${lg("def","Полный","значение нигде не задано, действует право по умолчанию")}${lg("ovr","Полный","своё значение вместо значения папки устройств выше")}</div>
    <p class="acc-hint">${i18n("Если камера есть в нескольких папках устройств, камера получает наибольшее значение из этих папок. Архивы, видеостены, плагины и правила автоматизации не входят в папки устройств. Для них есть «По умолчанию» и «Исключения». Чтобы узнать источник значения, навести указатель на ячейку. Чтобы изменить значение или перейти к источнику, нажать на ячейку. Клавиши: стрелки — переход, Пробел — следующее значение, Enter — источник значения")}</p>
    ${accOvNoteHtml(rows)}<div class="acc-wrap"><table class="acc-mx" role="grid">${head}${body}</table></div>`;
}
function accCellAt(i,j){return document.querySelector(`[data-mx="${i}:${j}"]`)}
function accRefocus(){
  if(!accMxRows.length||document.activeElement&&document.activeElement!==document.body&&!document.activeElement.closest?.(".acc-mx"))return;
  requestAnimationFrame(()=>accCellAt(accFoc.r,accFoc.c)?.focus({preventScroll:true}));
}
// Последняя правка папки: если ниже есть папки со своим значением, они важнее
// и не меняются — над матрицей об этом говорится, с кнопкой «Сбросить у вложенных».
var accOvNote=null;
function accDescOwn(rid,gid,f,dom){const nv=accGv(rid,gid,f);return accGroups(dom).filter(g=>g.id!==gid&&accChain(g.id,dom).includes(gid)&&accGv(rid,g.id,f)&&accGv(rid,g.id,f)!==nv)}
function accOvNoteClose(){accOvNote=null;accUI()}
function accOvNoteHtml(rows){
  const n=accOvNote;if(!n||!rows.some(x=>x.rid===n.rid&&x.gid===n.gid&&x.dom===n.dom))return"";
  const ds=accDescOwn(n.rid,n.gid,n.f,n.dom);if(!ds.length)return"";
  const fn=i18n(accFieldName(n.f)),gn=`«${escHtml(accGroupName(n.gid))}»`,nv=accGv(n.rid,n.gid,n.f);
  const list=ds.slice(0,4).map(g=>`${accSrcLink(n.rid,{k:"grp",g:g.id,dom:n.dom},n.f,"«"+escHtml(g.root?accGroupName(g.id):g.name)+"»")} — ${accLv(n.f,accGv(n.rid,g.id,n.f))}`).join(", ")+(ds.length>4?` ${i18n("и ещё")} ${ds.length-4}`:"");
  const what=nv?`${i18n("для")} ${gn} ${i18n("теперь")} «${accLv(n.f,nv)}»`:`${i18n("у")} ${gn} ${i18n("снято своё значение")}`;
  return`<div class="nt acc-ovnote"><div><b>${fn}</b>: ${what}. ${i18n("Но внутри")} ${gn} ${i18n("есть")} ${ds.length} ${plural(ds.length,"папка устройств|папки устройств|папок устройств")} ${i18n(ds.length===1?"со своим значением. Для её объектов значение не изменилось":"со своим значением. Для их объектов значение не изменилось")}: ${list}</div>
    <div class="acc-ovnote-a"><button type="button" class="btn s" ${onEv("click",["accOvReset"])}>${nv?`${i18n("Пусть тоже берут")} «${accLv(n.f,nv)}»`:i18n("Снять и у них")}</button><button type="button" class="btn s" ${onEv("click",["accOvNoteClose"])}>${i18n("Оставить как есть")}</button></div></div>`;
}
function accOvReset(){
  const n=accOvNote,r=n&&accRole(n.rid);if(!r)return;
  accDescOwn(n.rid,n.gid,n.f,n.dom).forEach(g=>{const c={...r.groups[g.id]};delete c[n.f];if(Object.keys(c).length)r.groups[g.id]=c;else delete r.groups[g.id]});
  accOvNote=null;accEdited();
}
function accSetCell(i,j,v){
  const row=accMxRows[i],f=ACC_GF[j][0],r=accRole(row.rid);if(!r||row.ro)return;
  accOvNote={rid:row.rid,gid:row.gid,f,dom:row.dom};
  const cur={...(r.groups[row.gid]||{})};
  if(v)cur[f]=v;else delete cur[f];
  if(Object.keys(cur).length)r.groups[row.gid]=cur;else delete r.groups[row.gid];
  accFoc.r=i;accFoc.c=j;accEdited();
}
function accCellClick(e,i,j){
  accFoc.r=i;accFoc.c=j;accTipClose();
  const row=accMxRows[i],f=ACC_GF[j][0],v=accGv(row.rid,row.gid,f),el=e.currentTarget;
  if(row.ro){accWhy(el,i,j);return}
  accMenuOpen(el,[["","Не задано"],...ACC_LV[f]].map(([k,t])=>`<button type="button" class="mi ${k===v?"on":""}" data-tip="${escHtml(ACC_LV_HINT[f]?.[k]||"")}" ${onEv("click",["accMenuClose"],["accSetCell",i,j,`${k}`])}>${i18n(t)}</button>`).join("")
    +`<div class="acc-sep"></div>${accSrcMenuItem(i,j)}`);
}
// Откуда значение ячейки: своё — где ещё эта настройка; иначе — папка
// устройств выше или право по умолчанию.
function accCellSrc(i,j){
  const row=accMxRows[i],f=ACC_GF[j][0];if(!row||row.unr)return null;
  const inGrp=accSel.startsWith("grp:");
  if(accGv(row.rid,row.gid,f))return inGrp
    ?{label:`${i18n("Где ещё эта настройка")} → ${i18n("роль")} «${escHtml(accRoleName(row.rid))}»`,go:()=>{accRevealDomain(row.dom);accGo("role:"+row.rid,"groups");accFlashCell(x=>x.gid===row.gid,f)}}
    :{label:`${i18n("Где ещё эта настройка")} → ${i18n("карточка папки устройств")} «${escHtml(accGroupName(row.gid))}»`,go:()=>{accGo("grp:"+row.gid,"rights");accFlashCell(x=>x.rid===row.rid,f)}};
  const h=accInh(row.rid,row.gid,f,row.dom);
  if(h.k==="grp")return{label:`${i18n("Откуда значение")} → «${escHtml(accGroupName(h.g))}»`,go:()=>accJumpGrp(row.rid,h.g,f,row.dom)};
  return{label:`${i18n("Откуда значение")} → ${i18n("право по умолчанию")}`,go:()=>accJumpDef(row.rid,f)};
}
function accCellSrcGo(i,j){accCellSrc(i,j).go()}
function accSrcMenuItem(i,j){
  const x=accCellSrc(i,j);if(!x)return"";
  return`<div class="acc-sep"></div><button type="button" class="mi" ${onEv("click",["accMenuClose"],["accCellSrcGo",i,j])}>${x.label}</button>`;
}
// Подсказка при наведении: то же объяснение, что по Enter. Окно не мешает
// меню, в него можно перевести мышь и нажать ссылку.
var accTipT=0,accTipH=0;
function accTipShow(el,i,j){
  clearTimeout(accTipT);clearTimeout(accTipH);
  if(document.getElementById("accMenu"))return;
  accTipT=setTimeout(()=>{
    if(document.getElementById("accMenu")||!el.isConnected)return;
    accTipClose();
    const row=accMxRows[i],f=ACC_GF[j][0];if(!row)return;
    const t=document.createElement("div");t.className="acc-menu acc-tip";t.id="accTip";
    t.innerHTML=`<div class="acc-why"><b>${i18n("Откуда значение")}</b>${accWhyGroup(row.rid,row.gid,f,row.dom)}</div>`;
    t.onmouseenter=()=>clearTimeout(accTipH);t.onmouseleave=accTipLeave;
    t.addEventListener("click",()=>accTipClose());
    document.body.appendChild(t);
    const b=el.getBoundingClientRect(),th=t.offsetHeight,tw=t.offsetWidth;
    let top=b.bottom+4,left=b.left;
    if(top+th>innerHeight-8)top=Math.max(8,b.top-th-4);
    if(left+tw>innerWidth-8)left=Math.max(8,innerWidth-tw-8);
    t.style.top=top+"px";t.style.left=left+"px";
  },450);
}
function accTipLeave(){clearTimeout(accTipT);clearTimeout(accTipH);accTipH=setTimeout(accTipClose,250)}
function accTipClose(){clearTimeout(accTipT);document.getElementById("accTip")?.remove()}
function accWhy(el,i,j){
  const row=accMxRows[i],f=ACC_GF[j][0];
  accMenuOpen(el,`<div class="acc-why"><b>${i18n("Откуда значение")}</b>${accWhyGroup(row.rid,row.gid,f,row.dom)}</div>`);
}
function accCellKey(e,i,j){
  const move=(r,c)=>{accFoc.r=Math.max(0,Math.min(accMxRows.length-1,r));accFoc.c=Math.max(0,Math.min(ACC_GF.length-1,c));accCellAt(accFoc.r,accFoc.c)?.focus()};
  const row=accMxRows[i],f=ACC_GF[j][0];
  switch(e.key){
    case"ArrowUp":move(i-1,j);break;case"ArrowDown":move(i+1,j);break;
    case"ArrowLeft":move(i,j-1);break;case"ArrowRight":move(i,j+1);break;
    case"Home":move(i,0);break;case"End":move(i,ACC_GF.length-1);break;
    case" ":{if(row.ro){toast(i18n("Только для чтения"));break}const vals=["",...ACC_LV[f].map(l=>l[0])],at=vals.indexOf(accGv(row.rid,row.gid,f));accSetCell(i,j,vals[(at+1)%vals.length]);break}
    case"Enter":accWhy(e.currentTarget,i,j);break;
    default:return;
  }
  e.preventDefault();
}
function accMenuOpen(anchor,html){
  accMenuClose();accTipClose();
  if(!anchor)return;
  const m=document.createElement("div");m.className="acc-menu";m.id="accMenu";m.innerHTML=html;
  document.body.appendChild(m);
  const b=anchor.getBoundingClientRect(),mh=m.offsetHeight,mw=m.offsetWidth;
  let top=b.bottom+4,left=b.left;
  if(top+mh>innerHeight-8)top=Math.max(8,b.top-mh-4);
  if(left+mw>innerWidth-8)left=Math.max(8,innerWidth-mw-8);
  m.style.top=top+"px";m.style.left=left+"px";
  setTimeout(()=>document.addEventListener("mousedown",accMenuOutside),0);
}
function accMenuOutside(e){if(!document.getElementById("accMenu")?.contains(e.target))accMenuClose()}
function accMenuClose(){
  const m=document.getElementById("accMenu");
  rcCloseMark(m);
  document.removeEventListener("mousedown",accMenuOutside);
  if(!m)return;m.remove();
}
// «На объекты»: права роли на отдельные объекты по каждому применимому типу
// доступа. «Не задано» снимает своё право, и объект снова получает права
// папок или по умолчанию.
// Шаг 3 цепочки: исключения — своё право на отдельный объект. Оно заменяет
// то, что дают папки (и вверх, и вниз), но только внутри этой роли: другие
// роли пользователя складываются с ней по «наибольшему», так что понижение —
// не запрет. Так решил договор may: прототип 11 с исключением сильнее других
// ролей не перенесён, ADR-0099.
const accExAdd={};
function accExObjs(r,dom){const a=accExAdd[r.id]||new Set();return accObjects(dom).filter(o=>accObjFields(o).some(f=>r.objs[o.id]?.[f])||a.has(o.id))}
// Для кого исключение-понижение не работает: другая роль даёт больше.
function accExOverridden(r,oid,f,dom,st){
  const ex=r.objs[oid]?.[f];if(!ex||r.g.unr)return[];
  const inh=accRoleLevel(r,oid,f,dom,true);if(accRank(f,ex)>=accRank(f,inh.lv))return[];
  return accRoleUsers(r.id,true,st).map(u=>({u,e:accEffIn(st||accSt(),u,oid,dom,f)})).filter(x=>accRank(f,x.e.lv)>accRank(f,ex)&&x.e.best&&x.e.best.r.id!==r.id);
}
// Кто теряет права из-за этого исключения: без него итог был бы выше. Другая роль, которая даёт
// столько же, права сохраняет: такие сюда не попадают
function accExCuts(r,oid,f,dom,st){
  const ex=r.objs[oid]?.[f];if(!ex||r.g.unr)return[];
  const S=st||accSt();
  return accRoleUsers(r.id,true,S).map(u=>({u,e:accEffIn(S,u,oid,dom,f),o:accEffIn(S,u,oid,dom,f,r.id)})).filter(x=>accRank(f,x.o.lv)>accRank(f,x.e.lv));
}
// Исключение для объекта: запомнить, что его добавили в этом черновике, и задать уровень
function accExSet(rid,oid,f,v){(accExAdd[rid]=accExAdd[rid]||new Set()).add(oid);accSetObj(rid,oid,f,v)}
function accObjectsHtml(r,ro){
  if(r.g.unr)return`<div class="nt">${i18n("Это встроенная роль. У неё есть все права, поэтому исключений нет")}</div>`;
  const items=accExObjs(r,domainFilter),srv=accSrvRole(r.id),dis=ro;
  const hint=`<p class="acc-hint">${i18n("Исключение задаёт значение для одного объекта вместо значения его папок устройств. Значение может быть больше или меньше. Исключение действует только внутри этой роли. Если другая роль пользователя даёт больше, пользователь получит больше")}</p>`;
  const add=ro?"":`<button type="button" class="btn s pri" ${onEv("click",["accExPick",onEv.el,`${r.id}`])}>+ ${i18n("Исключение")}…</button>`;
  if(!items.length)return hint+`<div class="card"><div class="cb acc-empty"><p>${i18n("Исключений нет. Объекты получают значения своих папок устройств или права по умолчанию")}</p>${add}</div></div>`;
  const srcShort=x=>x.src.k==="grp"?`${i18n("папка устройств")} «${escHtml(accGroupName(x.src.g))}»`:i18n("право по умолчанию");
  return hint+listCard({
    key:"accobj",how:"acc",title:`${i18n("Исключения")} · ${accDomName(domainFilter)}`,items,head:add,
    text:o=>[o.short!=null?String(o.short):"",locName(o),accObjKind(o)],
    row:o=>{const chg=accCanon(r.objs[o.id])!==accCanon(srv?.objs[o.id]);
      const cells=accObjFields(o).map(f=>{const v=r.objs[o.id]?.[f]||"",inh=accRoleLevel(r,o.id,f,domainFilter,true);
        const dir=!v?"":accRank(f,v)>accRank(f,inh.lv)?`<span class="acc-exdir up" data-tip="${i18n("Выше, чем без исключения")}">↑</span>`:accRank(f,v)<accRank(f,inh.lv)?`<span class="acc-exdir dn" data-tip="${i18n("Ниже, чем без исключения")}">↓</span>`:`<span class="acc-exdir eq" data-tip="${i18n("Значение уже действует без исключения. Исключение не нужно")}">=</span>`;
        const ov=v?accExOverridden(r,o.id,f,domainFilter):[],cut=v?accExCuts(r,o.id,f,domainFilter):[];
        const cutH=cut.length?`<div class="acc-excut" data-tip="${escHtml(cut.slice(0,8).map(x=>`${x.u.login}: ${accLv(f,x.o.lv)} → ${accLv(f,x.e.lv)}`).join("\n"))}">${i18n("Снимает права у")} ${cut.length} ${plural(cut.length,"пользователя|пользователей|пользователей")}: ${i18n("без исключения у них было бы больше прав")}</div>`:"";
        const ovH=ov.length?`<div class="acc-exov" data-tip="${escHtml(ov.slice(0,8).map(x=>`${x.u.login}: ${accLv(f,x.e.lv)} — ${i18n("роль")} «${x.e.best.r.n}»`).join("\n"))}">${i18n("Не действует для")} ${ov.length} ${plural(ov.length,"пользователя|пользователей|пользователей")}: ${i18n("их другая роль даёт больше, или они администраторы. Исключение уменьшает значение, но не запрещает доступ")}</div>`:"";
        const opts=[["",`${i18n("Без исключения")} (${accLv(f,inh.lv)})`]].concat(ACC_LV[f].map(([k,t])=>[k,i18n(t)]));
        const selH=`<select ${dis?"disabled":""} aria-label="${escHtml(i18n("Исключение для")+" «"+locName(o)+"»")}" ${onEv("change",["accExSet",r.id,o.id,f,onEv.value])}>${opts.map(([k,t])=>`<option value="${k}" ${k===v?"selected":""}>${escHtml(t)}</option>`).join("")}</select>`;
        return`<div class="acc-exrow"><span class="acc-exf">${i18n(accFieldName(f))}</span><span class="sub acc-exwo" data-tip="${i18n("Что действует без исключения")}: ${srcShort(inh)}">${accLv(f,inh.lv)} <small>· ${accSrcLink(r.id,inh.src,f,inh.src.k==="grp"?"«"+escHtml(accGroupName(inh.src.g))+"»":i18n("по умолчанию"))}</small></span><span class="acc-exarr">→</span>${selH}${dir}</div>${ovH}${cutH}`}).join("");
      return`<tr class="${chg?"chg":""}" data-oid="${escHtml(o.id)}"><td class="acc-num">${escHtml(o.short??"")}</td><td class="acc-cam">${accObjIc(o)} ${escHtml(locName(o))}<small class="acc-cmt">${i18n(accObjKind(o))}</small></td>
        <td class="acc-ex">${cells}</td><td style="text-align:right">${dis?"":`<button type="button" class="btn s" data-tip="${i18n("Вернуть объекту значение его папок устройств")}" ${onEv("click",["accExDrop",`${r.id}`,`${o.id}`])}>${i18n("Убрать")}</button>`}</td></tr>`},
    wrap:rows=>`<table class="acc-tbl"><tr><th>№</th><th>${i18n("Объект")}</th><th>${i18n("Тип доступа · без исключения → исключение")}</th><th></th></tr>${rows}</table>`,
    ph:"Поиск объекта",unit:"исключение|исключения|исключений",empty:"Ничего не найдено"
  });
}
function accExDrop(rid,oid){
  const r=accRole(rid);if(!r)return;accExAdd[rid]?.delete(oid);
  if(r.objs[oid]){delete r.objs[oid];accEdited()}else accUI();
}
// «+ Исключение…»: выбор объекта без исключения; строка появляется со значениями «как в папках».
function accExPick(el,rid){
  accMenuOpen(el,`<div class="acc-expick"><input type="search" placeholder="${i18n("Найти объект")}" ${onEv("input",["accExPickType",`${rid}`,onEv.value])} aria-label="${i18n("Найти объект")}"><div id="accExPickL">${accExPickItems(rid,"")}</div></div>`);
  document.querySelector("#accMenu input")?.focus();
}
function accExPickType(rid,q){typeLater("accEx",()=>accExPickList(rid,q),!String(q||"").trim())}
function accExPickList(rid,q){const box=document.getElementById("accExPickL");if(box)box.innerHTML=accExPickItems(rid,q)}
function accExPickItems(rid,q){
  const r=accRole(rid);if(!r)return"";
  const have=new Set(accExObjs(r,domainFilter).map(o=>o.id)),qq=q.trim().toLowerCase();
  const all=accObjects(domainFilter).filter(o=>!have.has(o.id)&&(!qq||[locName(o),String(o.short??""),accObjKind(o)].some(t=>String(t).toLowerCase().includes(qq))));
  return all.slice(0,40).map(o=>`<button type="button" class="mi" ${onEv("click",["accExAddObj",`${rid}`,`${o.id}`])}>${escHtml((o.short!=null?o.short+". ":"")+locName(o))}<small>${i18n(accObjKind(o))}${ACC_NOFOLDER.has(o.type)?"":" · "+accObjGroups(o.id,domainFilter).map(id=>escHtml(accGroupName(id))).join(", ")}</small></button>`).join("")
    +(all.length>40?`<div class="acc-mi-h">${i18n("Ещё")} ${all.length-40} — ${i18n("уточните поиск")}</div>`:"")+(!all.length?`<div class="acc-mi-h">${i18n("Ничего не найдено")}</div>`:"");
}
function accExAddObj(rid,oid){
  const r=accRole(rid);if(!r)return;(accExAdd[rid]=accExAdd[rid]||new Set()).add(oid);
  listQ.accobj="";pageNo.accobj=Math.floor(accExObjs(r,domainFilter).findIndex(o=>o.id===oid)/pageSize)+1;
  accMenuClose();accUI();
}
function accSetObj(rid,oid,f,v){
  const r=accRole(rid);if(!r)return;
  const cur={...(r.objs[oid]||{})};
  if(v)cur[f]=v;else delete cur[f];
  if(Object.keys(cur).length)r.objs[oid]=cur;else delete r.objs[oid];
  accEdited();
}
// «Итоговый доступ»: что получает пользователь на каждом объекте с учётом
// всех своих действующих ролей: внутри роли — исключение, папки устройств
// (ближайшая заданная, из нескольких — наибольшее) или по умолчанию; между
// ролями — наибольшее. Считает интерфейс, решает
// сервер — так и написано. Та же таблица — в карточке пользователя.
// Итоговый доступ, из прототипа 24: два вида одного и того же расчёта. Строка считается один раз,
// виды отличаются только тем, как её показывают.
var accEffView="tree",accEffF={},accEffMore=new Set(),accEffOpen=new Set(),accEffUid="",accEffFlat=true;
const ACC_EFF_NOFOLDER="__none";
const ACC_EFF_DIMS=[
  ["vis","виден",x=>x.vis?"Видит":"Не видит",i18n],
  ["type","тип",x=>accObjKind(x.o),i18n],
  ["lv","доступ",x=>accLv(x.f,x.lv)],
  // Роль, а не «решающая роль»: при равных уровнях итог дают сразу несколько ролей.
  ["role","даёт итог",x=>accEffGivers(x).map(l=>l.r.n)],
  ["src","откуда",x=>accEffSrcWord(x.e[x.f]),i18n],
  ["dom","домен",x=>x.folderable?x.dom:"",k=>domainLabel(k)],
  ["folder","папка",x=>x.fids,k=>k===ACC_EFF_NOFOLDER?i18n("Без папки"):accEffFolderName(k)],
];
function accEffSrcWord(e){const k=e.best?.src.k;return k==="unr"?"Встроенная роль":k==="obj"?"Исключение":k==="grp"?"Папка устройств":k==="def"?"По умолчанию":"Нет ролей"}
// Роли, которые дают итог объекта. Несколько при равных уровнях; при уровне «вместе» (join) ни у одной
// роли его нет — итог дают роли с уровнями этой пары.
function accEffGivers(x){
  const e=x.e[x.f];if(!x.vis)return[];
  if(e.by==="join"){const parts=new Set(ACC_JOINS.filter(j=>j.kind===x.f&&j.level===e.lv).flatMap(j=>j.levels));return e.levels.filter(l=>parts.has(l.lv))}
  return e.levels.filter(l=>l.lv===x.lv);
}
function accEffRowsOf(u){
  const domOf=new Map();
  (domainFilter?[domainFilter]:domains.map(d=>d.id)).forEach(d=>accObjects(d).forEach(o=>{if(!domOf.has(o.id))domOf.set(o.id,d)}));
  return accObjects(domainFilter).map((o,i)=>{
    const fs=accObjFields(o),f=fs[0],dom=domOf.get(o.id),e=Object.fromEntries(fs.map(k=>[k,accEff(u,o.id,dom,k)])),lv=e[f].lv;
    const folderable=!ACC_NOFOLDER.has(o.type),gs=folderable?accObjGroups(o.id,dom):[];
    const fids=[];if(folderable){gs.forEach(g=>{if(g===dom)fids.push(ACC_EFF_NOFOLDER);else accChain(g,dom).forEach(id=>{if(id!==dom&&!fids.includes(id))fids.push(id)})})}
    return{i,o,fs,f,e,lv,dom,gs,fids,folderable,vis:accVisible(f,lv)};
  });
}
// Чем выше уровень в своём ряду, тем насыщеннее цвет; «Нет» — без цвета.
function accEffTint(f,lv){
  const n=ACC_LV[f].length-1,r=accRank(f,lv);
  return r<=0?"var(--one-surface-muted)":`color-mix(in srgb,var(--bl) ${Math.round(18+47*r/n)}%,var(--one-surface))`;
}
function accEffCounts(list){
  const m=new Map();
  list.forEach(x=>{const k=accLv(x.f,x.lv);if(!m.has(k))m.set(k,{f:x.f,lv:x.lv,n:0});m.get(k).n++});
  return[...m.values()].sort((a,b)=>accRank(b.f,b.lv)/(ACC_LV[b.f].length-1)-accRank(a.f,a.lv)/(ACC_LV[a.f].length-1));
}
function accEffBar(list){
  const c=accEffCounts(list),tot=list.length;
  return`<div class="eff-bar" role="img" aria-label="${escHtml(c.map(z=>`${escHtml(accLv(z.f,z.lv))}: ${z.n}`).join(", "))}">${c.map(z=>`<span style="width:${z.n/tot*100}%;background:${accEffTint(z.f,z.lv)}" data-tip="${escHtml(accLv(z.f,z.lv))}: ${z.n}"></span>`).join("")}</div>`;
}
// Фильтр стандартный: чипы съезжают плавно, потому что блок — .bk-scope (плавность даёт paintMain).
function accEffSet(f){accEffF=f;resetPage("acceff");accUI()}
function accEffFacet(d,v){const f={...accEffF};if(f[d]===v)delete f[d];else f[d]=v;accEffSet(f)}
function accEffFacetAll(){accEffSet({})}
function accEffFacetMore(d){accEffMore.add(d);accUI()}
function accEffClear(){listQ.acceff="";accEffSet({})}
// Щелчок по ссылке в выводе или по ячейке матрицы ведёт к списку, суженному до этих объектов.
function accEffPick(...pairs){
  const f={};for(let i=0;i<pairs.length;i+=2)f[pairs[i]]=pairs[i+1];
  accEffView="tree";accEffFlat=true;listQ.acceff="";accEffSet(f);
  accFlash(()=>{const el=document.querySelector("#accEffList .ch");return el?[el]:null});
}
function accEffViewSet(v){
  accEffView=v;accUI();
}
function accEffFlatSet(on){accEffFlat=on;accUI()}
// Где лежит объект: при плоском списке результата это заменяет дерево.
function accEffFolderName(id){
  const g=accGroupRow(id);if(!g)return id;
  return!domainFilter&&accGroups("").filter(r=>r.name===g.name).length>1?`${g.name} · ${domainLabel(g.dom)}`:g.name;
}
function accEffPlace(x){return x.folderable?x.gs.map(g=>g===x.dom?i18n("Без папки"):accEffFolderName(g)).join(", "):""}
// Раскрытие папки: строки ниже плавно съезжают, новые проявляются. Строки вне экрана не анимируем.
function accEffRowsSnap(){
  const m=new Map();
  document.querySelectorAll(".eff-tree tr[data-ek]").forEach(tr=>m.set(tr.dataset.ek,tr.getBoundingClientRect().top));
  return m;
}
function accEffRowsFlip(m){
  if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  const ease="cubic-bezier(.2,.8,.3,1)",vh=innerHeight;
  document.querySelectorAll(".eff-tree tr[data-ek]").forEach(tr=>{
    const r=tr.getBoundingClientRect();if(r.bottom<0||r.top>vh||!tr.animate)return;
    const was=m.get(tr.dataset.ek);
    if(was==null)tr.animate([{opacity:0},{opacity:1}],{duration:220,delay:60,easing:"ease-out",fill:"backwards"});
    else if(Math.abs(was-r.top)>.5)tr.animate([{transform:`translateY(${was-r.top}px)`},{transform:"none"}],{duration:240,easing:ease});
  });
}
function accEffTreeRepaint(fn){const m=accEffRowsSnap();fn();accUI();accEffRowsFlip(m)}
function accEffToggle(k){accEffTreeRepaint(()=>{accEffOpen.has(k)?accEffOpen.delete(k):accEffOpen.add(k)})}
function accEffOpenAll(on,keys){accEffTreeRepaint(()=>{accEffOpen=new Set(on?String(keys).split("\n"):[])})}
function accEffUnit(n){return plural(n,"объект|объекта|объектов")}
// Вывод словами: сколько видит и какая роль что добавляет.
function accEffDigest(u,rows){
  const seen=rows.filter(x=>x.vis),ex=rows.filter(x=>x.e[x.f].best?.src.k==="obj").length;
  const rs=accUserRoles(u,true).map(id=>accRole(id)).filter(Boolean);
  if(!rs.length)return`<div class="eff-digest"><b>${i18n("Нет действующих ролей")}</b>: ${i18n("пользователь не будет видеть объекты")}</div>`;
  if(rs.some(r=>r.g.unr))return`<div class="eff-digest"><b>${i18n("Доступ ко всему")}</b>: ${i18n("встроенная роль")} «${escHtml(rs.find(r=>r.g.unr).n)}»${rs.length>1?` ${i18n("сильнее остальных ролей")}`:""}</div>`;
  const roles=rs.length>1?rs.map(r=>{
    const give=seen.filter(x=>accEffGivers(x).some(l=>l.r.id===r.id));
    const only=give.filter(x=>accEffGivers(x).length===1).length,join=give.filter(x=>x.e[x.f].by==="join").length;
    return`<li><button type="button" class="lk lk-act" ${onEv("click",["accEffPick","role",r.n])}>«${escHtml(r.n)}»</button> — ${only?`${i18n("только она даёт итог")}: ${only} ${accEffUnit(only)}`:join?i18n("даёт итог вместе с другими ролями"):`<span class="eff-warn">${i18n("не добавляет права к другим ролям")}</span>`}${only&&give.length>only?` <span class="sub">(${i18n("вместе с другими")}: ${give.length-only})</span>`:""}</li>`;
  }).join(""):"";
  return`<div class="eff-digest"><div><b>${escHtml(u.login)}</b> ${i18n("видит")} <b>${seen.length}</b> ${i18n("из")} ${rows.length} ${plural(rows.length,"объекта|объектов|объектов")}${ex?` · <button type="button" class="lk lk-act" ${onEv("click",["accEffPick","src","Исключение"])}>${i18n("исключение даёт итог")}: ${ex}</button>`:""}</div>${roles?`<ul>${roles}</ul>`:""}</div>`;
}
var accEffFacetsOpen=false;
function accEffFacetsOpenSet(v){return accEffFacetsOpen=v}
// Панель фильтра открывается и закрывается по высоте: содержимое ниже не прыгает.
function accEffFacetsToggle(){
  const old=document.querySelector("#main .eff-facets"),hOld=old?.offsetHeight||0,html=old?.innerHTML||"";
  accEffFacetsOpen=!accEffFacetsOpen;accUI();
  if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  const folded={height:"0px",paddingTop:"0px",paddingBottom:"0px",marginBottom:"0px",borderTopWidth:"0px",borderBottomWidth:"0px",opacity:0,overflow:"hidden",boxSizing:"border-box"};
  const full=(el,h)=>{const c=getComputedStyle(el);return{height:h+"px",paddingTop:c.paddingTop,paddingBottom:c.paddingBottom,marginBottom:c.marginBottom,borderTopWidth:c.borderTopWidth,borderBottomWidth:c.borderBottomWidth,opacity:1,overflow:"hidden",boxSizing:"border-box"}};
  const ease="cubic-bezier(.2,.8,.3,1)";
  if(accEffFacetsOpen){
    const el=document.querySelector("#main .eff-facets");
    if(el?.animate)el.animate([folded,full(el,el.offsetHeight)],{duration:240,easing:ease});
    return;
  }
  // Панели уже нет в разметке: схлопывается её неактивная копия.
  const bar=document.querySelector("#main .eff-facet-bar");if(!old||!bar?.after)return;
  const g=document.createElement("div");g.className="bk-sum";g.setAttribute("aria-hidden","true");g.inert=true;g.innerHTML=html;
  g.style.cssText="position:relative;padding:10px 12px;border:1px solid var(--ln);border-radius:8px;background:var(--p2);margin-bottom:12px;pointer-events:none";
  bar.after(g);
  if(!g.animate){g.remove();return}
  g.animate([full(g,hOld),folded],{duration:200,easing:ease,fill:"forwards"}).onfinish=()=>g.remove();
}
function accEffFacets(rows){
  const fk=Object.keys(accEffF),any=fk.length>0;
  // В дереве чипы свёрнуты: иначе шесть строк фильтра уводят само дерево за край экрана.
  if(!accEffFacetsOpen)return`<div class="eff-facet-bar"><button type="button" class="btn s" aria-expanded="false" ${onEv("click",["accEffFacetsToggle"])}>${i18n("Фильтр")}${fk.length?` · ${fk.length}`:""}</button>${any?`<button type="button" class="lk lk-act" ${onEv("click",["accEffClear"])}>${i18n("Сбросить фильтр")}</button>`:""}</div>`;
  return`<div class="eff-facet-bar"><button type="button" class="btn s" aria-expanded="true" ${onEv("click",["accEffFacetsToggle"])}>${i18n("Скрыть фильтр")}</button></div>${(()=>{
    // Те же части, что у фильтра детекторов: «все», чипы, итог «Показано N из M».
    const facets=facetRowsHtml(ACC_EFF_DIMS,rows,accEffF,"accEffFacet",accEffMore,"accEffFacetMore");
    const found=rows.filter(x=>facetHit(ACC_EFF_DIMS,x,accEffF)).length,said=ACC_EFF_DIMS.filter(([d])=>accEffF[d]).map(([d,,,lab])=>lab?lab(accEffF[d]):accEffF[d]).join(" · ");
    return`<div class="bk-sum bk-scope eff-facets"><div class="bk-scope-h"><span class="bk-scope-l">${i18n("Показать")}</span><button type="button" data-fk="all" class="stchip ${fk.length?"":"on"}" ${onEv("click",["accEffFacetAll"])}><span class="stchip-lab">${i18n("все")}</span><span class="stchip-cnt">${rows.length}</span></button>${facets?`<span class="sub bk-scope-or" data-fk="or">${i18n("или уточните")}:</span>`:""}</div>${facets}${fk.length?`<div class="bk-scope-sum on" data-fk="sum">${i18n("Показано")} <b>${found} ${i18n("из")} ${rows.length}</b>: ${escHtml(said)}</div>`:""}</div>`;
  })()}`;
}
function accEffRowCells(x,many,place){
  const f=x.f,e=x.e[f],others=accEffGivers(x).filter(l=>l.r.id!==e.best?.r.id),extra=x.fs.slice(1).map(f2=>`<small class="acc-cmt">${i18n(accFieldName(f2))}: ${escHtml(accLv(f2,x.e[f2].lv))}</small>`).join("");
  return`<td class="acc-cam">${accObjIc(x.o)} ${escHtml(locName(x.o))}<small class="acc-cmt">${i18n(accObjKind(x.o))}${place&&accEffPlace(x)?` · ${escHtml(accEffPlace(x))}`:""}</small></td>
    <td><span class="acc-lv ${x.vis?"":"no"}" data-tip="${escHtml(ACC_LV_HINT[f]?.[e.lv]||"")}"><i class="eff-dot" style="background:${accEffTint(f,e.lv)}"></i>${escHtml(accLv(f,e.lv))}</span>${extra}</td>
    <td class="sub">${e.best&&many?`${i18n("роль")} «${escHtml(e.best.r.n)}»: `:""}${accSrcText(e.best,f)}${others.length?` <span class="sub">· ${i18n(e.by==="join"?"вместе с":"то же даёт")} ${others.map(l=>`«${escHtml(l.r.n)}»`).join(", ")}</span>`:""}</td>
    <td><button type="button" class="ch-act" ${onEv("click",["accEffWhy",onEv.el,x.i])}>${i18n("Почему так")}</button></td>`;
}
// ── Вид «По папкам» ──
const ACC_EFF_KINDS={archive:"Хранилища",videowall:"Видеостены",plugin:"Плагины",macro:"Правила автоматизации"};
function accEffTreeModel(rows){
  const doms=domainFilter?[domainFilter]:domains.map(d=>d.id),out=[];
  const inTree=(id,dom)=>rows.filter(x=>x.dom===dom&&x.fids.includes(id));
  const folder=(g,dom)=>{
    const all=inTree(g.id,dom);if(!all.length)return null;
    const kids=accGroups(dom).filter(c=>c.parent===g.id).map(c=>folder(c,dom)).filter(Boolean);
    return{k:"f:"+g.id,name:g.name,all,kids,own:rows.filter(x=>x.dom===dom&&x.gs.includes(g.id)),fv:g.id};
  };
  doms.forEach(dom=>{
    const kids=accGroups(dom).filter(g=>g.parent===dom).map(g=>folder(g,dom)).filter(Boolean);
    const loose=rows.filter(x=>x.dom===dom&&x.fids.includes(ACC_EFF_NOFOLDER));
    if(loose.length)kids.push({k:"none:"+dom,name:i18n("Без папки"),all:loose,kids:[],own:loose,fv:ACC_EFF_NOFOLDER,dom});
    if(doms.length>1){const all=rows.filter(x=>x.dom===dom&&x.folderable);if(all.length)out.push({k:"d:"+dom,name:domainLabel(dom),all,kids,own:[],isDom:true,dom})}
    else out.push(...kids);
  });
  Object.keys(ACC_EFF_KINDS).forEach(t=>{const all=rows.filter(x=>x.o.type===t);if(all.length)out.push({k:"t:"+t,name:i18n(ACC_EFF_KINDS[t]),all,kids:[],own:all,type:t})});
  return out;
}
function accEffSummaryText(list){
  const c=accEffCounts(list);
  if(c.length===1)return`<b>${escHtml(accLv(c[0].f,c[0].lv))}</b> <span class="sub">— ${i18n("всё")}</span>`;
  return`<span class="eff-mix">${i18n("Разный доступ")}:</span> ${c.slice(0,3).map(z=>`${escHtml(accLv(z.f,z.lv))} <b>${z.n}</b>`).join(" · ")}${c.length>3?` <span class="sub">${i18n("ещё")} ${c.length-3}</span>`:""}`;
}
function accEffTreeHtml(rows,many){
  const q=(listQ.acceff||"").trim(),o={key:"acceff",items:rows,text:x=>[x.o.short!=null?String(x.o.short):"",locName(x.o),accObjKind(x.o)]};
  const hit=new Set(listFound(o).filter(x=>facetHit(ACC_EFF_DIMS,x,accEffF)).map(x=>x.i));
  const filtering=!!q||Object.keys(accEffF).length>0,keys=[];
  const asSeg=filtering?`<span class="eff-treeact"><button type="button" class="lk lk-act" ${accEffFlat?"disabled":""} ${onEv("click",["accEffFlatSet",true])}>${i18n("Списком")}</button> · <button type="button" class="lk lk-act" ${accEffFlat?"":"disabled"} ${onEv("click",["accEffFlatSet",false])}>${i18n("В дереве")}</button></span>`:"";
  // Фильтр или поиск нашли объекты: дерево уже не нужно для обзора, результат читается списком.
  // Счётчики и итог фильтра считаем по найденному поиском, как в списке детекторов.
  const scope=listFound(o);
  if(filtering&&accEffFlat)return`${accEffFacets(scope)}<div id="accEffList">${listCard({
    key:"acceff",how:"acc",title:`${i18n("Найденные объекты")} · ${accDomName(domainFilter)}`,head:asSeg,items:rows.filter(x=>facetHit(ACC_EFF_DIMS,x,accEffF)),text:o.text,
    row:x=>`<tr>${accEffRowCells(x,many,true)}</tr>`,
    wrap:r=>`<table class="acc-tbl eff-tbl"><tr><th>${i18n("Объект")}</th><th>${i18n("Доступ")}</th><th>${i18n("Откуда")}</th><th></th></tr>${r}</table>`,
    ph:"Проверить объект…",unit:"объект|объекта|объектов",empty:"Нет объектов, которые подходят под фильтр"
  })}</div>`;
  const line=(n,depth)=>{
    if(!n.all.some(x=>hit.has(x.i)))return"";
    const open=filtering||accEffOpen.has(n.k),seen=n.all.filter(x=>x.vis).length;
    const inner=open?n.kids.map(c=>line(c,depth+1)).join("")+n.own.filter(x=>hit.has(x.i)).map(x=>`<tr class="eff-obj" data-ek="o:${escHtml(n.k)}:${x.i}">${accEffRowCells(x,many).replace('<td class="acc-cam">',`<td class="acc-cam" style="padding-left:${depth*18+34}px">`)}</tr>`).join(""):"";
    const sumHtml=accEffSummaryText(n.all);
    return`<tr class="eff-node ${filtering?"":"click"}" data-ek="${escHtml(n.k)}" ${filtering?"":onEv("click",["accEffToggle",n.k])}><td style="padding-left:${depth*18+8}px"><button type="button" class="eff-chev ${open?"open":""}" ${filtering?"disabled":""} aria-expanded="${open}" aria-label="${i18n(open?"Свернуть":"Развернуть")}">${lu("chevron-right")}</button>${n.type?accObjIc(n.all[0].o):""} <span class="eff-node-n" data-tip="${escHtml(n.name)}">${escHtml(n.name)}</span></td><td colspan="3"><div class="eff-node-r">${accEffBar(n.all)}<span class="eff-node-c">${seen} ${i18n("из")} ${n.all.length}</span><span class="eff-node-s" data-tip="${sumHtml.replace(/<[^>]+>/g,"")}">${sumHtml}</span></div></td></tr>${inner}`;
  };
  const model=accEffTreeModel(rows),walk=n=>{keys.push(n.k);n.kids.forEach(walk)};model.forEach(walk);
  const body=model.map(n=>line(n,0)).join("");
  return`${accEffFacets(scope)}<div class="card"><div class="ch">${i18n("Папки и объекты")} · ${accDomName(domainFilter)}${asSeg||`<span class="eff-treeact"><button type="button" class="lk lk-act" ${onEv("click",["accEffOpenAll",true,keys.join("\n")])}>${i18n("Раскрыть всё")}</button> · <button type="button" class="lk lk-act" ${onEv("click",["accEffOpenAll",false,""])}>${i18n("Свернуть")}</button></span>`}</div><div class="cb">${listSearchHtml("acceff","Проверить объект…","acc")}${body?`<table class="acc-tbl eff-tbl eff-tree"><tr><th>${i18n("Папка или объект")}</th><th>${i18n("Доступ")}</th><th>${i18n("Откуда")}</th><th></th></tr>${body}</table>`:`<p class="sub">${i18n("Ничего не найдено")}</p>`}</div></div>`;
}
// ── Вид «Матрица» ──
function accEffMxRows(rows){
  const out=[],walk=(n,d)=>{out.push({n,d});n.kids.forEach(c=>walk(c,d+1))};
  accEffTreeModel(rows).forEach(n=>walk(n,0));
  return out;
}
function accEffMxHtml(u,rows){
  const rs=accUserRoles(u,true).map(id=>accRole(id)).filter(Boolean),mrows=accEffMxRows(rows);
  const nameCell=(n,d)=>`<td class="eff-mx-n" style="padding-left:${d*14+8}px">${n.type?accObjIc(n.all[0].o)+" ":""}${escHtml(n.name)} <small class="sub">${n.all.length}</small></td>`;
  const scope=n=>n.type?["type",accObjKind(n.all[0].o)]:n.isDom?["dom",n.dom]:n.fv===ACC_EFF_NOFOLDER?["dom",n.dom,"folder",n.fv]:["folder",n.fv];
  // Ячейка: что даёт эта роль на объектах строки. Одно значение — словом, разные — наибольшее.
  const cell=(n,get,total)=>{
    const m=new Map();n.all.forEach(x=>{const k=get(x);if(!k)return;const id=accLv(x.f,k);if(!m.has(id))m.set(id,{f:x.f,lv:k,n:0});m.get(id).n++});
    const v=[...m.values()],args=scope(n);
    if(!v.length)return`<td class="eff-mx-c sub">—</td>`;
    if(v.length===1)return`<td class="eff-mx-c ${total?"tot":""}" style="background:${accEffTint(v[0].f,v[0].lv)}"><button type="button" ${onEv("click",["accEffPick",...args,...(total?["lv",accLv(v[0].f,v[0].lv)]:[])])}>${escHtml(accLv(v[0].f,v[0].lv))}</button></td>`;
    const top=new Set(n.all.map(x=>x.f)).size===1?v.slice().sort((a,b)=>accRank(b.f,b.lv)-accRank(a.f,a.lv))[0]:null;
    return`<td class="eff-mx-c mix ${total?"tot":""}" data-tip="${escHtml(v.map(z=>`${escHtml(accLv(z.f,z.lv))}: ${z.n}`).join(", "))}"><button type="button" ${onEv("click",["accEffPick",...args])}>${i18n("Разный")}${top?`, ${i18n("наибольший")}: ${escHtml(accLv(top.f,top.lv))}`:""}</button></td>`;
  };
  const head=`<th>${i18n("Папка")}</th>${rs.map(r=>`<th>${escHtml(r.n)}</th>`).join("")}<th class="tot">${i18n("Итог")}</th>`;
  const body=mrows.map(({n,d})=>`<tr>${nameCell(n,d)}${rs.map(r=>cell(n,x=>x.e[x.f].levels.find(l=>l.r.id===r.id)?.lv,false)).join("")}${cell(n,x=>x.lv,true)}</tr>`).join("");
  return`<p class="sub eff-mx-hint">${i18n("Чтобы открыть эти объекты в списке, нажать на ячейку")}</p><div class="card"><div class="cb" style="overflow:auto;padding:0"><table class="acc-tbl eff-mx"><tr>${head}</tr>${body}</table></div></div>`;
}
function accEffTableHtml(u){
  if(accEffUid!==u.id+"|"+domainFilter){accEffUid=u.id+"|"+domainFilter;accEffFlat=true;accEffF={};accEffMore=new Set();accEffOpen=new Set(domains.map(d=>"d:"+d.id));listQ.acceff="";resetPage("acceff");}
  const rows=accEffRowsOf(u);
  window._accEff=rows;
  const many=accUserRoles(u,true).length>1;
  const tzs=[...new Set(accUserRoles(u,true).map(id=>accRole(id)?.tz||0))].filter(t=>t);
  // Сравнивать можно только несколько ролей: при одной роли этот вид ничего не добавляет.
  const views=[["tree","По папкам"],["mx","Вклад ролей"]];
  return`${accEffDigest(u,rows)}
    ${many?`<div class="acc-subnav eff-views" role="tablist" aria-label="${i18n("Вид")}">${views.map(([v,t])=>`<button type="button" role="tab" aria-selected="${accEffView===v}" class="acc-pill ${accEffView===v?"on":""}" ${onEv("click",["accEffViewSet",v])}>${i18n(t)}</button>`).join("")}</div>`:""}
    ${many&&accEffView==="mx"?accEffMxHtml(u,rows):accEffTreeHtml(rows,many)}
    <details class="eff-rule"><summary>${i18n("Как считается итог")}</summary><div class="nt">${i18n("Итог — наибольшее значение из всех действующих ролей. Исключение действует только внутри своей роли и не забирает права другой роли. Внутри роли консоль берёт значение в таком порядке: исключение для объекта, значение ближайшей папки устройств, право по умолчанию. Если папок несколько, консоль берёт наибольшее значение. «Просмотр» и «Просмотр архива» вместе дают «Просмотр и архив». Встроенная роль «Администратор» важнее всех. Консоль вычисляет итог по правилам сервера, но окончательно решает сервер")}${tzs.length?`. ${i18n("Вход ограничен расписанием ролей:")} ${tzs.map(t=>i18n(ACC_TZ[t]).toLowerCase()).join("; ")}`:""}</div></details>`;
}
function accEffWhy(el,i){
  const x=(window._accEff||[])[i];if(!x)return;
  const blocks=x.fs.map(f=>{const w=accEffWhyHtml(x.e[f],f);
    return`<div class="acc-why-f">${i18n(accFieldName(f))}</div><ul>${w.lines||`<li>${i18n("нет действующих ролей")}</li>`}</ul>${w.lines?w.foot:""}`}).join("");
  accMenuOpen(el,`<div class="acc-why"><b>${i18n("Почему так")}: «${escHtml(locName(x.o))}»</b>${blocks}</div>`);
}
// Срок живёт на назначении «пользователь × роль», а не на роли. У истёкшего —
// быстрые действия, чтобы не искать, где его продлить.
function accSetUntil30(uid,rid){accSetUntil(uid,rid,accIso(30))}
function accUntilInput(u,rid,ro){
  const t=accUntil(u,rid);
  if(!u.roles.includes(rid)){  // роль только из группы: срок задаётся у группы
    const e=accUserRoleSrcs(u).find(x=>x.rid===rid);
    return`<input type="date" class="acc-date ${accExpired(u,rid)?"gone":accSoon(u,rid)?"warn":""}" value="${t}" disabled data-tip="${i18n("Роль из группы")} «${escHtml(e?.via?accUGName(e.via):"")}»: ${i18n("срок задаётся у группы")}" aria-label="${i18n("Срок")}">`;
  }
  const ex=accDirExpired(u,rid);
  const inp=`<input type="date" class="acc-date ${ex?"gone":accDirSoon(u,rid)?"warn":""}" value="${t}" ${ro?"disabled":""} data-tip="${i18n("Срок действия назначения. Если поле пустое, срока нет")}" aria-label="${i18n("Срок")}" ${onEv("change",["accSetUntil",`${u.id}`,`${rid}`,onEv.value,onEv.el])}>`;
  if(!ex||ro)return inp;
  return`${inp}<div class="acc-until-act">${i18n("истёк")} ${accFmt(t)} · <button type="button" class="lk lk-act" ${onEv("click",["accSetUntil30",u.id,rid])}>${i18n("+30 дней")}</button> · <button type="button" class="lk lk-act" ${onEv("click",["accSetUntil",`${u.id}`,`${rid}`,""])}>${i18n("бессрочно")}</button></div>`;
}
function accSetUntil(uid,rid,v,el){
  const ok=accGuard(st=>{const u=st.users.find(x=>x.id===uid);if(!u)return;u.until=u.until||{};if(v)u.until[rid]=v;else delete u.until[rid]});
  if(ok)accEdited();
  else if(el)el.value=accDirUntil(accUser(uid)||{},rid);  // отказ — поле возвращается к черновику
}
function accMembersHtml(r,ro){
  const us=accRoleUsers(r.id),act=accRoleUsers(r.id,true),srv=accSrv(),ed=accSt(),sb=new Map(srv.users.map(x=>[x.id,x]));
  // Выбор — только среди тех, у кого роль назначена напрямую: роль из группы снимается у группы.
  const alive=new Set(us.filter(u=>u.login!==ACC_ME&&u.roles.includes(r.id)).map(u=>u.id));
  [...accMemSel].forEach(id=>{if(!alive.has(id))accMemSel.delete(id)});
  const ck=!ro;
  const row=u=>{const s=sb.get(u.id),was=!!s&&accUserRoles(s,false,srv).includes(r.id)&&accEffUntil(s,r.id,srv)===accEffUntil(u,r.id,ed),ex=accExpired(u,r.id),me=u.login===ACC_ME;
    const e=accUserRoleSrcs(u).find(x=>x.rid===r.id),direct=u.roles.includes(r.id),via=e&&e.via?accUGName(e.via):"";
    return`<tr data-uid="${u.id}" class="${was?"":"chg"} ${ex||!accUserActive(u)?"off":""} ${accMemSel.has(u.id)?"sel":""}">${ck?`<td class="acc-ck">${me||!direct?"":`<input type="checkbox" class="acc-rowchk" ${accMemSel.has(u.id)?"checked":""} aria-label="${i18n("Выбрать")} ${escHtml(u.login)}" ${onEv("change",["accMemPick",`${u.id}`,onEv.checked])}>`}</td>`:""}<td><button type="button" class="lk" ${onEv("click",["accGo",`user:${u.id}`])}>${escHtml(u.login)}</button>${ex?` <span class="acc-chip exp sm">${i18n("срок истёк")}</span>`:accSoon(u,r.id)?` <span class="acc-chip warn sm">${i18n("истекает")}</span>`:""}</td><td>${escHtml(u.name)}</td><td>${accUserStateHtml(u)}</td>
      <td class="sub">${e?accViaHtml(e):""}</td>
      <td>${accUntilInput(u,r.id,ro||me)}</td>
      <td class="sub">${accUserRoles(u,false).filter(id=>id!==r.id).map(id=>escHtml(accRoleName(id))).join(", ")}</td>
      <td style="text-align:right;white-space:nowrap">${accUserActive(u)&&!ex?`<button type="button" class="lk lk-act acc-effl" data-tip="${i18n("Что пользователь видит и может делать со всеми своими ролями")}" ${onEv("click",["accGo",`user:${u.id}`,"access"])}>${i18n("Итоговый доступ")} →</button>`:""}${ro||me?"":direct?`<button type="button" class="btn s" ${onEv("click",["accAssign",`${u.id}`,`${r.id}`,false])}>${i18n("Снять")}</button>`:`<button type="button" class="btn s" disabled data-tip="${i18n("Роль выдана группой")} «${escHtml(via)}»: ${i18n("снять её у группы или исключить участника")}">${i18n("Снять")}</button>`}</td></tr>`};
  const add=ro?"":`<button type="button" class="btn s pri" ${onEv("click",["accAdOpen",`${r.id}`])}>${i18n("Добавить пользователей…")}</button>`;
  const title=`${i18n("Действующие")}: ${act.length}${us.length>act.length?` · ${i18n("истёкшие или выключенные")}: ${us.length-act.length}`:""}`;
  const wrap=rows=>`<table class="acc-tbl"><tr>${ck?`<th class="acc-ck"><input type="checkbox" id="accPageChk" aria-label="${i18n("Выбрать всех")}" data-tip="${i18n("Выбрать всех")}" ${onEv("change",["accMemPage",onEv.checked])}></th>`:""}<th>${i18n("Логин")}</th><th>${i18n("Имя")}</th><th>${i18n("Состояние")}</th><th>${i18n("Откуда")}</th><th>${i18n("Роль действует до")}</th><th>${i18n("Другие роли")}</th><th></th></tr>${rows}</table>`;
  setTimeout(accSelHead,0);
  accMemO={key:"accmem:"+r.id,how:"acc",title,items:us,text:u=>[u.login,u.name],head:add,row,wrap,
    mid:ck&&alive.size?found=>accMemBar(r,found):null,ph:"Поиск по логину и имени",unit:"пользователь|пользователя|пользователей",empty:"В роли нет пользователей"};
  // Группы, дающие роль: их состав — отдельным списком над людьми.
  const gs=accGroupsAll().filter(g=>g.roles.includes(r.id));
  const gcard=gs.length?card(`${i18n("Через группы")} (${gs.length})`,`<table class="acc-tbl"><tr><th>${i18n("Группа")}</th><th>${i18n("Участников")}</th><th>${i18n("Состав")}</th><th>${i18n("Синхронизация")}</th></tr>${gs.map(g=>`<tr class="click" ${onEv("click",["accGo",`ug:${g.id}`])}><td><button type="button" class="lk">${escHtml(g.n)}</button></td><td>${g.members.length}</td><td>${accSrcChip(g)}</td><td>${g.src?accSyncHtml(g.src):`<span class="sub">—</span>`}</td></tr>`).join("")}</table>`):"";
  return`<p class="acc-hint">${i18n("Срок действия задают каждому назначению отдельно: в колонке «Роль действует до» или через «Срок роли…» для выбранных. У роли нет своего срока. Для ролей из групп срок задаёт группа")}</p>`+gcard+listCard(accMemO);
}
function accMemBar(r,found){
  const n=accMemSel.size,pool=found.filter(u=>u.login!==ACC_ME&&u.roles.includes(r.id)),all=pool.length>0&&pool.every(u=>accMemSel.has(u.id));
  const pick=all?"":pool.length?`<button type="button" class="btn s" ${onEv("click",["accMemSelAll",true])}>${i18n("Выбрать всех найденных")} (${pool.length})</button>`:"";
  const clear=n?`<button type="button" class="btn s" ${onEv("click",["accMemSelAll",false])}>${i18n("Снять выделение")}</button>`:"";
  const b=(label,act)=>`<button type="button" class="btn s" ${n?"":"disabled"} ${onEv("click",act)}>${i18n(label)}</button>`;
  return`<div class="acc-bulk" id="accBulkBar" role="toolbar" aria-label="${i18n("Действия над выбранными")}"><div class="l"><span class="cnt">${n?`${i18n("Выбрано")} ${n}`:i18n("Ничего не выбрано")}</span>${pick}${clear}</div>
    <div class="r">${b("Снять роль",`accBulkRemove('${r.id}','m')`)}${b("Срок роли…",`accBulkOpen('until','${r.id}','m')`)}<button type="button" class="btn s" data-tip="${i18n("Все пользователи роли")}: ${accRoleUsers(r.id).length}" ${onEv("click",["accMemExport",`${r.id}`])}>${i18n("Экспорт CSV")}</button></div></div>`;
}
function accMemPick(id,on){accSelToggle(accMemSel,id,on)}
function accMemPage(on){accSelPage(accMemSel,on)}
function accMemSelAll(on){
  if(on)listFound(accMemO).forEach(u=>{if(u.login!==ACC_ME&&u.roles.includes(accSel.slice(5)))accMemSel.add(u.id)});else accMemSel.clear();
  accSelPaint();
}
// «Добавить пользователей…»: окно с поиском и галочками для роли. Список
// может быть на сотни строк, поэтому он прокручивается, а при вводе
// перерисовывается только он — поле поиска фокус не теряет.
function accAdPut(k,v){accAd[k]=v;typeLater("accAd",accAdLive,k!=="q"||!String(v||"").trim())}
function accAdUntil(v){accAd.until=v;accAdCheck()}
function accAdOpen(rid){
  const r=accRole(rid);if(!r)return;
  accMenuClose();
  accAd={rid,q:"",chip:"all",sel:new Set(),until:""};
  accDrawer("accAdd",`${i18n("Добавить пользователей в роль")} «${r.n}»`,true);
  document.getElementById("accAddSt").innerHTML="";document.getElementById("accAddN").textContent="";
  document.getElementById("accAddBd").innerHTML=`<div class="sq lst-sq" style="margin:0 0 8px"><span class="sq-lead">${IC_FIND}</span><input type="text" placeholder="${i18n("Логин или имя…")}" autocomplete="off" ${onEv("input",["accAdPut","q",onEv.value])}></div>
    <div class="acc-filts" id="accAdChips" style="margin-bottom:8px"></div>
    <div class="acc-ad-h"><span class="sub" id="accAdCnt"></span><button type="button" class="lk lk-act" id="accAdAll" ${onEv("click",["accAdAll"])}></button></div>
    <div class="acc-ulist tall" id="accAdUl"></div>
    <div class="acc-wz-f" style="margin-top:12px"><label>${i18n("Роль действует до")}</label><div class="acc-pwd"><input type="date" style="max-width:200px" ${onEv("change",["accAdUntil",onEv.value])}><span class="sub" style="align-self:center">${i18n("пусто — бессрочно")}</span></div><div class="fld-err" id="accAdE"></div></div>`;
  document.getElementById("accAddFt").innerHTML=`<button class="btn" ${onEv("click",["accDrawerClose","accAdd"])}>${i18n("Отмена")}</button><button class="btn pri" id="accAdOk" style="margin-left:auto" ${onEv("click",["accAdApply"])}></button>`;
  accAdLive();
}
function accAdPool(){return accUsers().filter(u=>u.login!==ACC_ME&&!u.roles.includes(accAd.rid))}
function accAdFound(){
  const a=accAd,q=a.q.trim().toLowerCase();
  return accAdPool().filter(u=>(a.chip==="all"||(a.chip==="none"?!accUserRoles(u,false).length:!!u.ldap))&&(!q||u.login.toLowerCase().includes(q)||u.name.toLowerCase().includes(q)));
}
function accAdLive(){
  const a=accAd;if(!a)return;
  const pool=accAdPool(),list=accAdFound();
  document.getElementById("accAdChips").innerHTML=[["all","Все",pool.length],["none","Без ролей",pool.filter(u=>!accUserRoles(u,false).length).length],["ldap","LDAP",pool.filter(u=>u.ldap).length]]
    .map(([id,t,n])=>`<button type="button" class="acc-filt ${a.chip===id?"on":""}" ${onEv("click",["accAdPut","chip",id])}>${i18n(t)} <b>${n}</b></button>`).join("");
  document.getElementById("accAdUl").innerHTML=list.length?list.map(u=>`<label class="acc-chk"><input type="checkbox" ${a.sel.has(u.id)?"checked":""} ${onEv("change",["accAdPick",`${u.id}`,onEv.checked])}>
    <span>${escHtml(u.login)}${u.ldap?` <span class="acc-chip sm">LDAP</span>`:""} <span class="sub">— ${escHtml(u.name)}${accUserRoles(u,false).length?" · "+accUserRoles(u,false).map(id=>escHtml(accRoleName(id))).join(", "):""}</span></span></label>`).join("")
    :`<p class="sub">${i18n(pool.length?"Ничего не найдено":"Все остальные пользователи уже в этой роли")}</p>`;
  accAdFoot();
}
function accAdFoot(){
  const a=accAd;if(!a)return;
  const list=accAdFound(),all=list.length>0&&list.every(u=>a.sel.has(u.id));
  document.getElementById("accAdCnt").textContent=`${i18n("Найдено")}: ${list.length}`;
  const l=document.getElementById("accAdAll");
  l.textContent=all?i18n("Снять выделение"):`${i18n("Выбрать всех найденных")} (${list.length})`;l.hidden=!list.length;
  const ok=document.getElementById("accAdOk");ok.textContent=`${i18n("В черновик")} (${a.sel.size})`;ok.disabled=!a.sel.size;
}
function accAdPick(id,on){on?accAd.sel.add(id):accAd.sel.delete(id);accAdFoot()}
function accAdAll(){
  const a=accAd,list=accAdFound(),all=list.length>0&&list.every(u=>a.sel.has(u.id));
  list.forEach(u=>all?a.sel.delete(u.id):a.sel.add(u.id));
  accAdLive();
}
function accAdCheck(){
  const a=accAd,e=document.getElementById("accAdE"),bad=!!a.until&&accDays(a.until)<0;
  if(e)e.textContent=bad?i18n("Срок уже прошёл"):"";
  return!bad;
}
function accAdApply(){
  const a=accAd;if(!a||!a.sel.size||!accAdCheck())return;
  const ids=[...a.sel],n=ids.length,name=accRoleName(a.rid);
  if(!accBulkRun(ids,accAssignFn(a.rid,a.until)))return;
  accDrawerClose("accAdd");
  toast(`${i18n("Роль")} «${name}» ${i18n("назначена")}: ${accWho(n)} — ${i18n("в черновике")}`);
}
function accAssign(uid,rid,on){
  const who=accUser(uid);
  if(on&&accRole(rid)?.g.unr&&who?.pwAdmin===false&&!who.pwd)toast(i18n("Пароль этого пользователя задал не администратор. Сначала изменить пароль, иначе сервер отклонит изменение"));
  const ok=accGuard(st=>{const u=st.users.find(x=>x.id===uid);if(!u)return;
    u.roles=on?[...new Set([...u.roles,rid])]:u.roles.filter(x=>x!==rid);if(!on&&u.until)delete u.until[rid]});
  if(ok)accEdited();
}
function accHistoryRows(filter,key){
  const items=accSt().log.filter(filter);
  return listCard({key,how:"acc",title:"История изменений",items,
    text:e=>[accFmtT(e.t),e.who,e.text],
    row:e=>`<tr><td class="sub acc-num" style="width:140px">${escHtml(accFmtT(e.t))}</td><td class="sub">${escHtml(e.who)}</td><td>${escHtml(e.text)}</td></tr>`,
    wrap:rows=>`<table class="acc-tbl"><tr><th>${i18n("Когда")}</th><th>${i18n("Кто")}</th><th>${i18n("Что")}</th></tr>${rows}</table>`,
    ph:"Поиск по истории",unit:"запись|записи|записей",empty:"Изменений ещё не было"});
}
function accRoleHistoryHtml(r){return accHistoryRows(e=>e.role===r.id||(e.roles||[]).includes(r.id),"acchist:"+r.id)}

// ── Пользователь ──
// Карточка отвечает на вопросы о человеке: что у него за роли, когда входил,
// что он увидит. Проверка доступа — поиск объекта в «Итоговом доступе».
const ACC_UTABS=[["gen","Учётная запись"],["access","Итоговый доступ"],["keys","Ключи доступа"],["history","История"]];
// Вкладка «Ключи доступа» — только при listAccessKeys (контракт 0.53.0)
// Пользователя ещё нет на сервере (только в черновике) — ключей у него быть не может, вкладки нет
function accUTabs(u){return ACC_UTABS.filter(t=>t[0]!=="keys"||accKeysOn()&&!!u&&!!accUser(u.id,accSrv()))}
function accUserUI(u){
  if(!accUTabs(u).some(t=>t[0]===accTab))accTab="gen";
  const me=u.login===ACC_ME,chg=accUserDiff(u.id),isNew=!accUser(u.id,accSrv());
  const tabsH=accUTabs(u).map(([id,x])=>`<button class="tab ${accTab===id?"on":""}" ${onEv("click",["accTabGo",id])}>${i18n(x)}${id==="gen"&&chg?` <span class="acc-mod">●</span>`:""}</button>`).join("");
  const cr=`<button type="button" class="cr-link" ${onEv("click",["accGo","roles"])}>${i18n("Права")}</button><span class="cr-sep">/</span><button type="button" class="cr-link" ${onEv("click",["accGo","users"])}>${i18n("Пользователи")}</button>`;
  const title=`<span class="hd-ic">${ic("acc_user")}</span>${escHtml(u.login)}${me?` <span class="acc-own">${i18n("это вы")}</span>`:""}${u.ldap?` <span class="acc-own" data-tip="${i18n("Учётная запись из каталога")} ${escHtml(u.ldap)}">LDAP</span>`:""}${isNew?` <span class="acc-own">${i18n("в черновике")}</span>`:""} ${accUserStateHtml(u)}`;
  const sub=`${escHtml(u.name)}${u.email?" · "+escHtml(u.email):""} · ${i18n("последний вход:")} ${accAgo(u.last)}`;
  const acts=accActsHtml()+`<button type="button" class="btn s" ${onEv("click",["accUserMenu",onEv.el,`${u.id}`])}>${i18n("Действия")}${CHEV_BTN}</button>`;
  const body={gen:accUserGenHtml,access:accUserAccessHtml,keys:accUserKeysHtml,history:accUserHistoryHtml}[accTab](u);
  paintMain(mainHd(cr,title,sub,tabsH,acts)+`<div class="sc">${body}</div>`);
}
function accUserMenu(el,uid){
  const u=accUser(uid),me=u.login===ACC_ME;
  accMenuOpen(el,`<button type="button" class="mi" ${u.ldap?"disabled":""} data-tip="${u.ldap?i18n("Пароль хранится в каталоге LDAP"):""}" ${onEv("click",["accMenuClose"],["accPwdOpen",`${uid}`])}>${i18n(u.ldap?"Пароль — в каталоге LDAP":u.hasPw||u.pwd?"Сменить пароль":"Задать пароль")}…</button>
    <div class="acc-sep"></div><button type="button" class="mi danger" ${me?"disabled":""} ${onEv("click",["accMenuClose"],["accDeleteUser",`${uid}`])}>${i18n("Удалить пользователя")}…</button>`);
}
// Смена пароля: то же поле password, что у нового пользователя; значение живёт только в черновике
let accPw=null;
function accPwdOpen(uid){
  const u=accUser(uid);if(!u||u.ldap)return;
  accPw={uid,login:u.login,pwd:"",show:false,tried:false};accPwdPaint();
}
function accPwdErr(k){return`<div class="fld-err" id="accE_${k}">${accPw?.tried&&accPwdIssue(accPw.pwd,accPw.login)?i18n(accPwdIssue(accPw.pwd,accPw.login)):""}</div>`}
function accPwdPaint(){
  const w=accPw;if(!w)return;
  openBulkModal(`${i18n("Пароль пользователя")} ${escHtml(w.login)}`,accPwdFieldHtml(w,"accPwSet(this.value)","accPwGen()","accPwShow()",accPwdErr),`<button type="button" class="btn" ${onEv("click",["closeBulkModal"])}>${i18n("Отмена")}</button><button type="button" class="btn pri" ${onEv("click",["accPwSave"])}>${i18n("В черновик")}</button>`);
}
function accPwSet(v){accPw.pwd=v;const r=document.getElementById("accPwdRules");if(r)r.innerHTML=accPwdRulesHtmlOf(accPw.pwd,accPw.login)}
function accPwGen(){accPw.pwd=accGenPwd();accPw.show=true;accPwdPaint()}
function accPwShow(){accPw.show=!accPw.show;accPwdPaint()}
function accPwSave(){
  const w=accPw;w.tried=true;
  if(accPwdIssue(w.pwd,w.login)){accPwdPaint();return}
  const u=accUser(w.uid);if(u)u.pwd=w.pwd;
  accPw=null;closeBulkModal();toast(i18n("Консоль добавила новый пароль в черновик"));accEdited();
}
function accDeleteUser(uid){
  const u=accUser(uid);
  if(pendingDelHas(uid)){toast("Консоль удалит пользователя после отсчёта. Чтобы отменить, нажать «Отменить» в уведомлении");return}
  askConfirm("Удалить пользователя?",`${i18n("Учётная запись")} ${u.login} (${u.name}) ${i18n("будет удалена вместе с назначениями ролей. Консоль добавит изменение в черновик")}`,"","Удалить",()=>scheduleDelete([uid],{label:u.login,commit:()=>{
    const ok=accGuard(st=>accDropUsers(st,new Set([uid])));
    if(ok)accGo("users");
  }}),{rawMsg:true,typeCount:1});
}
function accUserGenHtml(u){
  const me=u.login===ACC_ME;
  const warn=[];
  if(!accMeAdmin()&&accHasUnr(u,accSrv()))warn.push(`<div class="nt err">${i18n("Это администратор. Изменить его может только администратор, иначе сервер отклонит изменение")}</div>`);
  if(!u.on)warn.push(`<div class="nt">${i18n("Учётная запись выключена. Вход невозможен, роли не действуют")}</div>`);
  else if(accAcctExpired(u))warn.push(`<div class="nt err">${i18n("Срок учётной записи истёк")} ${accFmt(u.expires)}: ${i18n("вход невозможен, роли не действуют. Продлить срок или удалить учётную запись")}</div>`);
  else if(!accUserRoles(u,true).length){
    const ex=accUserRoles(u,false).filter(id=>accExpired(u,id));
    if(ex.length)warn.push(`<div class="nt err">${ex.length>1?i18n("Срок всех ролей истёк"):`${i18n("Срок роли")} «${escHtml(accRoleName(ex[0]))}» ${i18n("истёк")} ${accFmt(accUntil(u,ex[0]))}`}: ${i18n("пользователь не сможет войти. Продлить срок в колонке «Роль действует до» или снять роль")}</div>`);
    else warn.push(`<div class="nt err">${i18n("Роли не назначены. Пользователь не сможет войти")}</div>`);
  }
  else if(!accUserSignIn(u,accSt()))warn.push(`<div class="nt err">${i18n("Ни одна роль не даёт право входа в веб-интерфейс")}</div>`);
  if(accUserActive(u)&&accAcctSoon(u))warn.push(`<div class="nt">${i18n("Срок учётной записи истекает")} ${accFmt(u.expires)}</div>`);
  if(u.on&&accStale(u))warn.push(`<div class="nt">${i18n("Не входил")} ${accAgo(u.last)}. ${i18n("Если доступ больше не нужен, выключить учётную запись")}</div>`);
  const others=accRoles().filter(r=>!u.roles.includes(r.id)&&(!r.g.unr||accMeAdmin()));
  const srcs=accUserRoleSrcs(u).filter(e=>accRole(e.rid));
  const rows=srcs.map(e=>{const id=e.rid,r=accRole(id),ex=accExpired(u,id),direct=!e.via;
    return`<tr class="${ex?"off":""}"><td><button type="button" class="lk" ${onEv("click",["accGo",`role:${id}`,"global"])}>${escHtml(r.n)}</button>${ex?` <span class="acc-chip exp sm">${i18n("срок истёк")}</span>`:accSoon(u,id)?` <span class="acc-chip warn sm">${i18n("истекает")}</span>`:""}</td>
      <td class="sub">${accViaHtml(e)}</td>
      <td class="sub">${escHtml(accSummary(r.g))}</td><td class="sub">${can("feature:accessLoginSchedule")?accTzText(r.tz||0):""}${r.sup?.role&&(r.sup.login||r.sup.export)?`<br>${accSupText(r)}`:""}</td><td>${accUntilInput(u,id,me)}</td>
      <td style="text-align:right">${me||!direct?"":`<button type="button" class="btn s" ${onEv("click",["accAssign",`${u.id}`,`${id}`,false])}>${i18n("Снять")}</button>`}</td></tr>`}).join("");
  const add=me?"":`<select style="width:auto;min-width:220px" ${onEv("change",onEv.ifValue,["accAssign",u.id,onEv.value,true])}><option value="">${i18n("Назначить роль…")}</option>${others.map(r=>`<option value="${r.id}">${escHtml(r.n)}</option>`).join("")}</select>`;
  const mine=accGroupsOf(u),addable=accGroupsAll().filter(g=>!g.src&&!g.members.includes(u.id));
  const grows=mine.map(g=>`<tr><td><button type="button" class="lk" ${onEv("click",["accGo",`ug:${g.id}`])}>${escHtml(g.n)}</button></td><td>${accSrcChip(g)}</td><td>${accGRoleChips(g)}</td><td>${accGUntilText(g)}</td>
      <td style="text-align:right">${me?`<button type="button" class="btn s" disabled data-tip="${i18n("Свои группы менять нельзя")}">${i18n("Исключить")}</button>`:g.src?`<button type="button" class="btn s" disabled data-tip="${i18n("Состав управляется каталогом")} ${escHtml(accCat(g.src.cat)?.n||"")}: ${i18n("участника можно исключить только в каталоге")}">${i18n("Исключить")}</button>`:`<button type="button" class="btn s" ${onEv("click",["accUserFromGroup",`${u.id}`,`${g.id}`])}>${i18n("Исключить")}</button>`}</td></tr>`).join("");
  const gadd=me?"":`<select style="width:auto;min-width:220px" ${onEv("change",onEv.ifValue,["accUserToGroup",u.id,onEv.value])}><option value="">${i18n("Добавить в группу…")}</option>${addable.map(g=>`<option value="${g.id}">${escHtml(g.n)}</option>`).join("")}</select>`;
  return`${warn.join("")}
    ${card("Учётная запись",`<div class="g acc-g3">
      <div><label>${i18n("Логин")}</label><input type="text" value="${escHtml(u.login)}" readonly disabled></div>
      <div><label>${i18n("Имя")}</label><input type="text" value="${escHtml(u.name)}" ${u.ldap?"disabled":""} ${onEv("change",["accSetUser",`${u.id}`,"name",onEv.value,onEv.el])}></div>
      <div><label>E-mail</label><input type="text" value="${escHtml(u.email)}" ${u.ldap?"disabled":""} ${onEv("change",["accSetUser",`${u.id}`,"email",onEv.value,onEv.el])}></div>
      <div><label>${i18n("Источник")}</label><input type="text" value="${u.ldap?"LDAP · "+escHtml(u.ldap):i18n("локальная учётная запись")}" readonly disabled></div>
      <div><label>${i18n("Последний вход")}</label><input type="text" value="${u.last?accFmt(u.last)+" · "+accAgo(u.last):i18n("никогда")}" readonly disabled></div>
      <div><label>${i18n("Учётная запись действует до")}</label><input type="date" class="acc-date ${accAcctExpired(u)?"gone":accAcctSoon(u)?"warn":""}" style="width:100%" value="${u.expires||""}" ${me?"disabled":""} data-tip="${i18n("Пусто — бессрочно")}" ${onEv("change",["accSetExpires",`${u.id}`,onEv.value,onEv.el])}></div>
    </div>
    ${u.ldap?`<p class="acc-hint" style="margin:8px 0 0">${i18n("Имя, e-mail и пароль приходят из каталога")} ${escHtml(u.ldap)}; ${i18n("здесь можно изменить только роли, сроки и лимиты")}</p>`:""}
    <div class="ln ln-sw" style="margin-top:8px">${accSw(u.on,`accUserOn('${u.id}')`,me,"Включён",me?i18n("Себя выключить нельзя"):"")}<div>${i18n(u.on?"Включён":"Выключен")}${me?`<small>${i18n("Себя выключить нельзя")}</small>`:""}</div></div>
    ${u.pwd?`<div class="nt" style="margin:10px 0 0">${i18n("Новый пароль в черновике. Сервер получит его после «Применить»")}</div>`:u.ldap?"":u.hasPw?"":`<div class="nt err" style="margin:10px 0 0">${i18n("Пароль не задан. Пользователь не сможет войти")}</div>`}`)}
    ${can("feature:accessSessions")?card("Одновременные подключения",`<p class="acc-hint">${i18n("Сколько сеансов может быть открыто одновременно. 0 — без лимита. Лимит не даёт нескольким людям использовать одну учётную запись")}</p>
      <div class="g"><div><label>${i18n("Веб-клиент и настольный клиент")}</label><input type="number" min="0" max="99" value="${u.web||0}" ${onEv("change",["accSetUser",`${u.id}`,"web",onEv.value,onEv.el])}></div><div><label>${i18n("Мобильные приложения")}</label><input type="number" min="0" max="99" value="${u.mobile||0}" ${onEv("change",["accSetUser",`${u.id}`,"mobile",onEv.value,onEv.el])}></div></div>`):""}
    ${card(`${i18n("Роли")} (${srcs.length})`,srcs.length?`<table class="acc-tbl"><tr><th>${i18n("Роль")}</th><th>${i18n("Откуда")}</th><th>${i18n("Функции")}</th><th>${i18n("Расписание и подтверждение")}</th><th>${i18n("Роль действует до")}</th><th></th></tr>${rows}</table>`:`<p class="sub">${i18n("Ролей нет")}</p>`,add)}
    ${card(`${i18n("Группы пользователей")} (${mine.length})`,mine.length?`<table class="acc-tbl"><tr><th>${i18n("Группа")}</th><th>${i18n("Состав")}</th><th>${i18n("Роли группы")}</th><th>${i18n("Срок")}</th><th></th></tr>${grows}</table>`:`<p class="sub">${i18n("Не состоит ни в одной группе")}</p>`,gadd)}`;
}
function accSetUser(uid,k,v,el){
  const u=accUser(uid);if(!u)return;
  if(k==="web"||k==="mobile"){u[k]=Math.max(0,Math.min(99,+v||0));accEdited();return}
  const bad=k==="email"?accEmailIssue(v):k==="name"&&!v.trim()?"Заполните поле":null;
  if(bad){if(el)el.value=u[k];toast(i18n(bad));return}
  u[k]=v.trim();accEdited();
}
function accSetExpires(uid,v,el){
  const ok=accGuard(st=>{const u=st.users.find(x=>x.id===uid);if(u)u.expires=v||""});
  if(ok)accEdited();else if(el)el.value=accUser(uid)?.expires||"";
}
function accUserOn(uid){
  const u=accUser(uid);if(!u||u.login===ACC_ME)return;
  const ok=accGuard(st=>{const x=st.users.find(y=>y.id===uid);x.on=!x.on});
  if(ok)accEdited();
}
function accUserAccessHtml(u){
  const rs=accUserRoles(u,true);
  return`<div class="acc-bar"><div class="acc-roles-of"><label>${i18n("Действующие роли")}</label>${rs.length?rs.map(id=>`<span class="acc-chip"><button type="button" class="lk" ${onEv("click",["accGo",`role:${id}`,"global"])}>${escHtml(accRoleName(id))}</button></span>`).join(""):`<span class="sub">${i18n("нет")}</span>`}</div>
    <span class="sub">${i18n("Домен")}: ${accDomName(domainFilter)} — ${i18n("меняется в панели слева")}</span></div>
    ${accEffTableHtml(u)}`;
}
function accUserHistoryHtml(u){return accHistoryRows(e=>e.user===u.id,"acchist:"+u.id)}

// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({accAdAll,accAdApply,accAdOpen,accAdPick,accAdPut,accAdUntil,accAssign,accBkDate,accBkRid,accBulkApply,
  accBulkBar,accBulkMenu,accBulkOn,accBulkOpen,accBulkRemove,accCellClick,accCellKey,accCellSrcGo,accCompareWith,
  accDeleteRole,accDeleteUser,accDepthSet,accEffClear,accEffFacet,accEffFacetAll,accEffFacetMore,accEffFacetsToggle,
  accEffFlatSet,accEffOpenAll,accEffPick,accEffToggle,accEffViewSet,accEffWhy,accExAddObj,accExDrop,accExPick,
  accExPickType,accExSet,accFeat,accFlash,accFocAt,accGmExport,accGo,accJumpDef,accJumpGrp,accJumpGrpRights,
  accJumpObj,accJumpRoleGroups,accKeyDraftSet,accKeyFiltSet,accKeyIssue,accKeyRevoke,accKeySecretClose,accKeysLoad,
  accMemExport,accMemPage,accMemPick,accMemSelAll,accMenuClose,accOvNoteClose,accOvReset,accPlan,accPwdOpen,accPwGen,
  accPwSave,accPwSet,accPwShow,accRestr,accRetry,accRevealDomain,accRevert,accSetCell,accSetExpires,accSetOwnField,
  accSettingOpen,accSetUntil,accSetUntil30,accSetUser,accSup,accTabGo,accTipLeave,accTipShow,accTreeToggle,
  accUserDelete,accUserExport,accUserFiltSet,accUserMenu,accUserOn,accUserPage,accUserPick,accUserSelAll});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {afterPress,app,CHEV_BTN,domainFilter,domainFilterSet,i18n,ic,LB,locName,lu,onEv,onReg,open,role,roleSet,sel,
  TW_OPEN,TW_SHUT,typeLater,uiLang} from "./boot.js";
import {API,can,domains,handCam,handOf,isSchemaKind,kindCan,KINDS,LIM,nodeKind,servers,textOf} from "./data-kinds.js";
import {nodeFieldOff,problemText} from "./schema-forms.js";
import {accDenied,accDeniedSet,accDown,accDownSet,accRetrying,accRetryingSet,arch,archDomainId,clockText,deviceDomain,
  domainFolders,folderDomain,rules,sysTz,walkFolders} from "./system-model.js";
import {find,kids,srv,walk,walkAll} from "./automation-server.js";
import {askConfirm,escHtml,goApp,hlText,mainHd,matchesText,qval,renderRail,setApp,toast} from "./nav-toasts.js";
import {domainLabel,FLASH_MS,flashKeep,flashKeepSet,fs,mainKey,paintMain,pick,renderTree,renderTreeFlush,
  treeTail} from "./tree.js";
import {treeCntHtml} from "./tree-rows.js";
import {card} from "./export-template.js";
import {found} from "./tree-slices.js";
import {pageNo,pageSize,plural,resetPage} from "./pager.js";
import {copyChipHtml,IC_FIND,listCard,listFound,listQ,listSearchHtml} from "./tables.js";
import {facetHit,facetRowsHtml} from "./detectors.js";
import {lv} from "./video.js";
import {form} from "./server-props.js";
import {accBoth,accCat,accCatPwd,accCats,accCatsUI,accCatUI,accCheckUI,accCmpUI,accDrawer,accDrawerClose,
  accEmailIssue,accGenPwd,accGmBar,accGmO,accGRoleChips,accGroupUI,accGSel,accGUntilText,accIssues,accPlanGroups,
  accPwdFieldHtml,accPwdIssue,accPwdRulesHtmlOf,accSrcChip,accSyncHtml,accUGDiff,accUGroupsUI,accUGroupUI,
  accViaHtml} from "./access-groups.js";
import {paint} from "./paint.js";
import {navMark,rcCloseMark} from "./shell.js";
import {closeBulkModal,openBulkModal} from "./bulk-ops.js";
import {pendingDelHas,scheduleDelete} from "./queue.js";
export {ACC,ACC_AGG,ACC_CSV_COLS,ACC_DEF_GROUPS,ACC_DEF_TEXT,ACC_DEFS,ACC_EFF_DIMS,ACC_EFF_KINDS,ACC_EFF_NOFOLDER,
  ACC_FEAT_GROUPS,ACC_FEAT_NOTE,ACC_FEAT_SHORT,ACC_FEATURE_TEXT,ACC_FEATURES,ACC_FIELD_NAME,ACC_GF,ACC_GF_TEXT,
  ACC_GLOB,ACC_GLOB_TEXT,ACC_JOINS,ACC_LV,ACC_LV_GENERIC,ACC_LV_HINT,ACC_LV_TEXT,ACC_ME,ACC_MESet,ACC_NOFOLDER,
  ACC_PLUGIN_TEXT,ACC_PLUGINS,ACC_PWD,ACC_RESTR,ACC_RESTR_NOTE,ACC_RESTR_TEXT,ACC_RPERM,ACC_RTABS,ACC_SOON,
  ACC_SPREAD_RU,ACC_STALE,ACC_SUB,ACC_TPL,ACC_TPL_NAME,ACC_TREE_USERS,ACC_TZ,ACC_TZ_CODES,ACC_UFILT_ALL,ACC_UTABS,
  ACC_VIS,accAcctExpired,accAcctSoon,accActsHtml,accAd,accAdAll,accAdApply,accAdCheck,accAdFoot,accAdFound,accAdLive,
  accAdminCount,accAdOpen,accAdPick,accAdPool,accAdPut,accAdSet,accAdUntil,accAgo,accApplying,accAssign,accAssignFn,
  accBk,accBkDate,accBkRid,accBkSet,accBulkApply,accBulkBar,accBulkCheck,accBulkIds,accBulkMenu,accBulkOn,accBulkOpen,
  accBulkRemove,accBulkRender,accBulkRun,accBulkTargets,accCamAsked,accCams,accCamWait,accCanon,accCanSignIn,
  accCardText,accCellAt,accCellClick,accCellDiff,accCellDiffText,accCellKey,accCellSrc,accCellSrcGo,accChain,
  accChanges,accClassesFromKinds,accClassOfUnit,accClone,accCmp,accCmpOnly,accCmpOnlySet,accCompareWith,accCsvFile,
  accCsvQ,accCsvSave,accCursor,accData,accDays,accDefKey,accDefsHtml,accDeleteRole,accDeleteUser,accDepthSet,
  accDepthText,accDescOwn,accDirExpired,accDirSoon,accDirUntil,accDomName,accDownUI,accDropUsers,accEdited,accEff,
  accEffBar,accEffClear,accEffCounts,accEffDigest,accEffF,accEffFacet,accEffFacetAll,accEffFacetMore,accEffFacets,
  accEffFacetsOpen,accEffFacetsOpenSet,accEffFacetsToggle,accEffFlat,accEffFlatSet,accEffFolderName,accEffGivers,
  accEffIn,accEffMore,accEffMxHtml,accEffMxRows,accEffOpen,accEffOpenAll,accEffPick,accEffPlace,accEffRowCells,
  accEffRowsFlip,accEffRowsOf,accEffRowsSnap,accEffSet,accEffSig,accEffSrcWord,accEffSummaryText,accEffTableHtml,
  accEffTint,accEffToggle,accEffTreeHtml,accEffTreeModel,accEffTreeRepaint,accEffUid,accEffUnit,accEffUntil,
  accEffView,accEffViewSet,accEffWhy,accEffWhyHtml,accExAdd,accExAddObj,accExCuts,accExDrop,accExObjs,accExOverridden,
  accExPick,accExPickItems,accExPickList,accExPickType,accExpired,accExSet,accFeat,accFetch,accFieldName,accFlash,
  accFlashCell,accFlashLanding,accFlashReq,accFmt,accFmtT,accFoc,accFocAt,accFocSet,accForbidsDef,accFromApi,
  accFromLink,accFullOk,accFullOkSet,accGfRef,accGlobalHtml,accGMap,accGmExport,accGo,accGroupCache,accGroupName,
  accGroupRow,accGroups,accGroupsAll,accGroupsOf,accGroupsTabHtml,accGroupsUI,accGuard,accGv,accGvSrv,accHasNo,
  accHasUnr,accHistoryRows,accImpact,accInh,accIso,accIsOwn,accJoin,accJumpDef,accJumpGrp,accJumpGrpRights,accJumpObj,
  accJumpRoleGroups,accKeyAdmin,accKeyCam,accKeyCanRevoke,accKeyCred,accKeyDate,accKeyDay,accKeyDays,accKeyDraft,
  accKeyDraftSet,accKeyEndOfDay,accKeyExpHtml,accKeyFilt,accKeyFiltSet,accKeyHead,accKeyHttpsUrl,accKeyIssue,
  accKeyIssueWhy,accKeyLimitText,accKeyProblem,accKeyRevoke,accKeyRowHtml,accKeys,accKeySecretClose,accKeySecretShow,
  accKeysLive,accKeysLoad,accKeysOf,accKeysOn,accKeySoon,accKeysRepaint,accKeySrv,accKeysStateHtml,accKeyStateHtml,
  accKeysUI,accKeyTable,accKeyText,accKeyUrl,accKeyUsedHtml,accKindClasses,accLast,accLastSet,accListTabs,accLoad,
  accLocalIso,accLogins,accLogPlan,accLv,accMatrixHtml,accMax,accMe,accMeAdmin,accMeId,accMeManagesUsers,
  accMeManagesUsersSet,accMemBar,accMembersHtml,accMemExport,accMemO,accMemPage,accMemPick,accMemSel,accMemSelAll,
  accMenuClose,accMenuOpen,accMenuOutside,accMxRows,accNewId,accNoRights,accNoSync,accNotApplied,accNow,accObj,
  accObjCache,accObjDom,accObjects,accObjectsHtml,accObjFields,accObjFieldsAll,accObjGroupCache,accObjGroups,accObjIc,
  accObjKind,accOvNote,accOvNoteClose,accOvNoteHtml,accOvReset,accOwnOut,accPermLast,accPlan,accPlanLines,accPlanMeta,
  accProven,accPw,accPwdErr,accPwdOpen,accPwdPaint,accPwGen,accPwSave,accPwSet,accPwShow,accRank,accRefA,accRefApply,
  accRefocus,accRefresh,accRepaint,accResolve,accResolveAll,accRestr,accRetry,accRevealDomain,accRevert,accRole,
  accRoleActionsHtml,accRoleAtoms,accRoleCam,accRoleDiff,accRoleHistoryHtml,accRoleLevel,accRoleName,accRoles,
  accRolesText,accRolesUI,accRoleUI,accRoleUsers,accSel,accSelCur,accSelect,accSelHead,accSelMe,accSelMeSet,
  accSelPage,accSelPaint,accSelRole,accSelSet,accSelToggle,accSelUsers,accSetCell,accSetExpires,accSetObj,
  accSetOwnField,accSetSnapshot,accSetting,accSettingOpen,accSetUntil,accSetUntil30,accSetUser,accShown,accSkeleton,
  accSoon,accSplitOwn,accSpreadHtml,accSpreadRows,accSrcLink,accSrcMenuItem,accSrcText,accSrv,accSrvRole,accSt,
  accStale,accSummary,accSup,accSupText,accSw,accSyncWait,accTab,accTabGo,accTabSet,accTipClose,accTipH,accTipLeave,
  accTipShow,accTipT,accToApi,accTplOwn,accTreeToggle,accTzText,accUFilt,accUG,accUGName,accUI,accUIBody,accUntil,
  accUntilInput,accUntils,accUser,accUserAccessHtml,accUserActive,accUserCsvRow,accUserDelete,accUserDiff,
  accUserExport,accUserFilt,accUserFiltSet,accUserFind,accUserGenHtml,accUserGrpFilt,accUserHistoryHtml,
  accUserKeysHtml,accUserMatch,accUserMatchAll,accUserMenu,accUserO,accUserOn,accUserPage,accUserPick,accUserRoleFilt,
  accUserRoles,accUserRolesHtml,accUserRoleSrcs,accUserRSMatch,accUsers,accUsersCsv,accUserSel,accUserSelAll,
  accUsersExport,accUserSignIn,accUserSrcFilt,accUserStateHtml,accUsersUI,accUserUI,accUTabs,accVer,accVisible,accWho,
  accWhoGen,accWhy,accWhyGroup,accWhyOwnMeta,flashKeepFor,flashReapply,KEY_SOON_DAYS,localStamp,ME_SERVER,
  ME_SERVERSet,stampIso,treeRoles};
