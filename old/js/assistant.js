// ── Ассистент ───────────────────────────────────────────────────────────
// Модель и проверка плана — на бэкенде, здесь только разговор и показ плана. Разговор держит клиент:
// context возвращается как есть, секреты живут в памяти до конца разговора и никуда не сохраняются.
// Без «Применить» ничего не пишется.
// Прототип 22: разговоров много, asst — открытый сейчас. Ход принадлежит своему разговору: закрытие панели, переход
// и другой разговор его не снимают. Лента — log плюс живые поля последнего хода.
let asst=null,asstChats=[],asstDockOpen=false,asstHist=false,asstVariant="auto",asstWidth=400,asstSeq=0,asstLiveWas="",asstScrollEnd=false;
function asstSet(v){return asst=v}
function asstChatsSet(v){return asstChats=v}
function asstHistSet(v){return asstHist=v}
const ASST_STORE="consolem-proto22-chats",ASST_VAR_KEY="consolem-proto22-pos",ASST_W_KEY="consolem-proto22-width";
// Меньше этого форма начинает ломаться: «Авто» кладёт панель поверх
const ASST_FORM_MIN=700,ASST_W_MIN=320,ASST_W_MAX=720;
const ASST_END=new Set(["question","plan","refused","answer","found","error"]);
const asstEnds=m=>ASST_END.has(m.type);
/* ----- Служба ассистента демо-страницы -----
   Страница статическая, сервер живёт в браузере, а модель — за службой. Адрес — ?assist=URL или метка
   consolem-assist; без адреса, с бэкендом (?api=, consolem-api) и на другом наборе, чем demo, службы нет.
   Служба открыта всем: при заданном адресе ход сразу идёт в неё, поля кода нет. Служба ответила 401 — её закрыли:
   тогда поле появляется, а пока кода нет, отвечает прежняя заглушка. Код живёт в памяти вкладки и sessionStorage, не в
   localStorage, не в адресе, не в журнале, и привязан к адресу: ссылка с чужим ?assist= сохранённого кода не получит.
   Ход ничего не пишет, «Применить» — как обычно, встроенному серверу. Паролей служба не получает. */
const ASST_CODE_KEY="consolem-assist-code";
// Просьба о пароле: и слова просьбы, и ответ на вопрос о пароле — сам пароль
const ASST_PASS=/парол|(?<![а-яё])пасс(?![а-яё])|секрет|passw|\bpwd\b|secret/i;
let asstCodeNow=null,asstCodeWanted=false;
function asstCodeNowSet(v){return asstCodeNow=v}
function asstCodeWantedSet(v){return asstCodeWanted=v}
function asstServiceUrl(){return asstServiceUrlOf(location.search,location.hostname,pageMeta,!!window.Tour?.demo)}
// Адрес службы по адресу страницы, её меткам (meta(name)) и учебному режиму: отдельной функцией, чтобы проверить любой адрес
function asstServiceUrlOf(search,host,meta,demo){
  // Учебный режим — только встроенная заглушка: внешней службы нет ни из ?assist=, ни из меток, ни из публичной метки
  if(demo)return"";
  // consolem-assist-public — служба только этой демо-страницы: тесты, стенды и чужие копии в неё не ходят
  const q=new URLSearchParams(search),raw=q.get("assist")||meta("consolem-assist")||(host==="altumur.github.io"?meta("consolem-assist-public"):"");
  if(!raw||q.get("api")||meta("consolem-api"))return"";
  try{const u=new URL(raw);return/^https?:$/.test(u.protocol)?u.href.replace(/\/+$/,""):""}catch(e){return""}
}
function asstCodeGet(url){
  if(!asstCodeNow)try{const s=JSON.parse(sessionStorage.getItem(ASST_CODE_KEY)||"null");if(s?.url&&s.code)asstCodeNow=s}catch(e){}
  return asstCodeNow?.url===url?asstCodeNow.code:"";
}
function asstCodeSave(url,code){
  asstCodeNow={url,code};
  try{sessionStorage.setItem(ASST_CODE_KEY,JSON.stringify(asstCodeNow))}catch(e){}
}
function asstCodeDrop(){
  asstCodeNow=null;
  try{sessionStorage.removeItem(ASST_CODE_KEY)}catch(e){}
}
// Кто отвечает в этом окне. off — службы нет, панель как без неё; fixture — снимок только набора demo;
// nocode — служба просит код, а его нет; stub — посетитель сам ушёл на заглушку; on — служба
let asstMode=function(a){
  const url=asstServiceUrl();if(!url)return"off";
  const fx=new URLSearchParams(location.search).get("fixture");
  if(fx&&fx!=="demo"&&window.CONSOLEM_FIXTURES?.[fx])return"fixture";
  if(asstCodeWanted&&!asstCodeGet(url))return"nocode";
  return a?.stub?"stub":"on";
};
function asstModeSet(f){return asstMode=f}
function asstSvcHtml(a,mode){
  // Отвечает модель — обычный случай, отдельной строки нет. Пишется только то, что отличается
  if(mode==="off"||mode==="on"&&!asstCodeGet(asstServiceUrl()))return"";
  const word={fixture:"Служба работает только с демо-набором. Здесь отвечает заглушка, а не модель",
    nocode:"Сейчас отвечает заглушка, а не модель. Модель отвечает после ввода кода доступа",
    stub:"В этом окне отвечает заглушка, а не модель",
    on:"Отвечает модель. Консоль отправляет в службу просьбу и снимок демо-данных. Пароли консоль не отправляет"}[mode];
  return`<div class="asst-svc" id="asstSvc" data-asst-mode="${mode}">${i18n(word)}${
    mode==="nocode"?`<div class="asst-code"><input id="asstCode" type="password" autocomplete="off" aria-label="${i18n("Код доступа")}" placeholder="${i18n("Код доступа")}" ${onEv("input",["asstCodeInput",onEv.value])} ${onEv("keydown",["asstCodeKey",onEv.event])}><button type="button" class="btn s" id="asstCodeSet" ${onEv("click",["asstCodeApply"])}>${i18n("Подключить")}</button></div>`:""}${
    mode==="on"&&asstCodeGet(asstServiceUrl())?`<div><button type="button" class="btn s" id="asstCodeForget" ${onEv("click",["asstCodeForget"])}>${i18n("Забыть код")}</button></div>`:""}${
    mode==="stub"?`<div><button type="button" class="btn s" id="asstBack" ${onEv("click",["asstBack"])}>${i18n("Вернуться к службе")}</button></div>`:""}</div>`;
}
function asstCodeInput(v){if(asst)asst.codeDraft=v}
function asstCodeKey(e){
  if(e.key==="Enter"){e.preventDefault();asstCodeApply()}
}
// Разговор заглушки и разговор службы — разные: context одного другому не годится
function asstModeChanged(a){a.log=a.log.concat(asstLiveItems({ask:a.ask,answer:a.answer,learn:a.learn,err:a.err,info:a.info}));Object.assign(a,{context:null,ask:"",answer:"",learn:null,err:"",info:"",down:false,stub:false})}
function asstCodeApply(){
  const a=asst,url=asstServiceUrl();if(!a||!url)return;
  const code=(a.codeDraft||"").trim();
  if(!code){toast("Ввести код доступа");return}
  // Заголовок запроса несёт только латиницу: иначе fetch откажет и это выглядело бы как обрыв связи
  if(/[^\x20-\x7e]/.test(code)){toast("Код доступа: латинские буквы и цифры");return}
  asstCodeSave(url,code);
  a.codeDraft="";asstModeChanged(a);asstRender();
}
function asstCodeForget(){
  const a=asst;
  asstCodeDrop();
  if(!a)return;
  a.abort?.abort();a.codeDraft="";asstModeChanged(a);asstRender();
}
function asstBack(){if(asst){asstModeChanged(asst);asstRender()}}
function asstCancel(){
  const a=asst;
  if(a?.busy){a.info=i18n("Ход отменён");a.abort?.abort()}
}
// Служба недоступна: тот же вопрос — заглушке, в этом окне
function asstToStub(){
  const a=asst;if(!a||a.busy)return;
  asstModeChanged(a);a.stub=true;
  asstSend(a.last);
}
function asstWhen(sec){
  const m=Math.ceil(sec/60);
  if(sec<60)return`${sec} ${i18n("с")}`;
  return m<60?`${m} ${i18n("мин")}`:`${Math.floor(m/60)} ${i18n("ч")}${m%60?` ${m%60} ${i18n("мин")}`:""}`;
}
function asstDown(a){a.err=i18n("Служба ассистента недоступна. Можно продолжить с заглушкой. Заглушка не является моделью");a.down=true}
// Отказ службы: коды не общие problemText — там BUSY про групповую операцию, а 401 — про вход
function asstServiceFail(a,e){
  if(e?.status===401){
    const had=!!asstCodeGet(asstServiceUrl());
    asstCodeDrop();
    asstCodeWanted=true;
    asstModeChanged(a);
    a.err=i18n(had?"Неправильный код доступа. Консоль сбросила код, и теперь отвечает заглушка. Ввести код снова":"Служба запрашивает код доступа. Пока кода нет, отвечает заглушка");
  }else if(e?.status===429){
    const word=e.problem?.message||i18n("Служба занята, повторите позже");
    a.err=e.retryAfter?`${word} ${i18n("Повторить можно через")} ${asstWhen(e.retryAfter)}`:word;
  }else if(e?.status===413)a.err=i18n("Снимок демо-данных больше лимита службы. Служба отклонила запрос");
  else if(e?.status===422)a.err=i18n("Служба отклонила запрос: просьба или разговор слишком длинные. Сократить просьбу или начать новый разговор");
  else asstDown(a);
}
function asstServiceError(a,m){
  if(m.code==="BUSY")a.err=m.message||i18n("Ассистент занят, повторите позже");
  // Служба ответила, но ход не вышел: её слово точнее «недоступна»
  else if(m.message){a.err=m.message;a.down=true}
  else asstDown(a);
}
// Снимок встроенного сервера (AssistWorld) теми же обработчиками, что у интерфейса: массивы целиком, описания видов как
// GET /kinds, объекты — полными записями GET /units/{uid}. Устройств, папок и серверов отдельно нет: это объекты своих видов
async function asstWorld(){
  const all=async path=>{
    const out=[];let cursor=null;
    do{const r=await API.get(path,{cursor,limit:LIM.pageMax});out.push(...r.items);cursor=r.nextCursor||null}while(cursor);
    return out;
  };
  // Чего читать нельзя, того в снимке нет: ход идёт и без этого ключа. Окна обслуживания устарели (0.4.0): система их может
  // не объявлять (0.35.0), тогда в снимке пустой список — AssistWorld.maintenanceWindows обязателен
  const opt=(need,path)=>can(need)?API.get(path).catch(()=>null):null;
  const[reference,kinds,rows,rules,schedules,modes,windows,me,access,licenses]=await Promise.all([API.get("/reference"),API.get("/kinds"),all("/units"),API.get("/rules"),API.get("/schedules"),API.get("/modes"),opt("listMaintenanceWindows","/maintenance-windows"),API.get("/me"),opt("getAccess","/access"),opt("listLicenses","/licenses")]);
  const units=await Promise.all(rows.map(x=>API.get(`/units/${x.uid}`)));
  const world={reference,kinds:kinds.items,units,rules:rules.items,schedules:schedules.items,modes,maintenanceWindows:windows?.items||[],me};
  // Только имя и id: права и объекты ролей в службу не уходят
  if(access?.roles)world.roles=access.roles.map(({id,name})=>({id,name}));
  if(licenses)world.licenses=licenses.items;
  return world;
}
let asstServiceTurn=async function(a,body){
  const url=asstServiceUrl(),world=await asstWorld();
  if(a.abort.signal.aborted)throw{name:"AbortError"};
  // Вид объекта плана и отбора — по снимку: подписи полей и команд берутся из описания вида, даже пока дерево его не дочитало
  a.unitKinds=new Map(world.units.map(u=>[u.uid,u.kind]));
  await ConsolemApi.assistTurn(url,asstCodeGet(url),{...body,world},m=>asstEvent(a,m),{ends:asstEnds,signal:a.abort.signal});
};
function asstServiceTurnSet(f){return asstServiceTurn=f}
// Отбор ассистента (found): дерево показывает отобранное тегом над деревом, условия словами. Ничего не пишет.
// ids — список готов; filter — AssistFoundFilter, фильтры GET /units, форма листает их сама. Выбрать разом — для групповой правки
function asstFoundToTree(m){
  asstPickSet({ids:m.filter?[]:(m.ids||[]).slice(0,LIM.selectMax),filter:m.filter||null,total:m.total??null,truncated:!!m.truncated,conditions:m.conditions||[],src:m,
    loaded:()=>{if(asst?.found===m)asstRender()}});
}
function asstFoundCount(m){return m.filter?(asstPick?.src===m&&fs?.pick?fs.hits.size:0):(m.ids||[]).length}
function asstFoundHtml(m){
  const k=asstFoundCount(m),n=m.filter?`${i18n("Отбор по фильтру. Консоль показывает результаты в дереве")}${k?`. ${i18n("Число результатов")}: ${k}`:""}`
    :`${i18n("В дереве")}: ${k}${m.total!=null&&m.total>k?` ${i18n("из")} ${m.total}`:m.truncated?` (${i18n("первые; всего больше")})`:""}`;
  return`<div class="asst-note" id="asstFoundNote">${i18n("Отбор ассистента. Условия находятся над деревом. Проверить их")}</div>`+
    (m.text?`<div class="asst-msg" id="asstFound">${escHtml(m.text)}</div>`:"")+
    `<div class="asst-line" id="asstFoundCount">${n}</div>`+
    // Команда отбора — подписью из описания вида; выполняет её человек из карточки, ход ничего не выполняет
    (m.action?`<div class="asst-line" id="asstFoundAction">${i18n("Команда")}: «${escHtml(asstActionText(m))}» — ${i18n("отметить объекты и выполнить её в карточке")}</div>`:"")+
    ((m.conditions||[]).length?`<div class="asst-line" id="asstFoundWhy">${m.conditions.map(escHtml).join(" · ")}</div>`:"");
}
// Человек снял тег или ушёл из раздела: отбор возвращается в дерево
function asstFoundOpen(){const m=asst?.found;if(m){asstFoundToTree(m);hwFlashLanding()}}
// Всё отобранное — в выбор для групповой правки, не больше selectMax. Записи сперва дочитываются
async function asstFoundPick(){
  const a=asst,m=a?.found;if(!m)return;
  if(asstPick?.src!==m)asstFoundToTree(m);
  const ids=(m.filter?(fs?.pick?fs.order:[]):(m.ids||[])).slice(0,LIM.selectMax);
  if(!ids.length)return;
  try{await hwEnsure(ids)}catch(e){toast(problemText(e));return}
  if(asst!==a)return;
  treeSel.clear();ids.forEach(id=>find(id)&&treeSel.add(id));
  selModeSet(treeSel.size>1);bulkPeekSet(false);treeAnchorSet(ids[0]);
  if(treeSel.size===1){tabSet(tabOpen(find(ids[0])?.n));selSet(ids[0])}
  aside();gear();
  toast(`${i18n("Отмечено")}: ${treeSel.size}`);
}
// Пароль наружу не уходит: ни полем секрета, ни в словах просьбы, ни ответом на вопрос о пароле. Разговор о нём
// окончен: следующее сообщение начинает новый, иначе ответ на вопрос ушёл бы со второй попытки
function asstHoldSecret(a){
  a.log=a.log.concat(asstLiveItems(a));
  Object.assign(a,{text:"",ask:"",answer:"",learn:null,found:null,context:null,secrets:[],refused:"",plan:null,result:null,down:false,info:"",err:i18n("Консоль не отправила в службу просьбу о пароле. Пароли остаются на этой странице. Задать пароль в карточке устройства")});
  asstRender();
}
// Вход из строки поиска — Enter или строка «Спросить ассистента». Запрос поиска снимается: он сузил бы дерево до
// пустого. Это новый разговор: прежний остаётся в истории, его ход продолжается
function asstFromSearch(){
  const inp=document.getElementById("gq"),text=(inp?.value||"").trim();
  if(!text){toast("Напишите просьбу");return}
  const from=inp?asstFlyFrom(inp):null;
  if(inp)inp.value="";
  clearTreeQ();
  goClose();
  // Пока копия летит, реплика в ленте скрыта и при перерисовке панели (ответ может прийти раньше конца полёта)
  if(from)asstFlyText=text;
  asstOpen(text);
  if(from)asstFly(from,text);
}
// Текст просьбы быстро и плавно переезжает из строки поиска в окно ассистента (слово владельца): копия текста летит
// от поля поиска к реплике человека, реплика проявляется к концу полёта. Без анимации — если её просят выключить
const ASST_FLY_MS=320;
let asstFlyText=null;
function asstFlyEnd(g){
  g?.remove();
  asstFlyText=null;
  document.querySelectorAll(".asst-u-fly").forEach(e=>e.classList.remove("asst-u-fly"));
}
function asstFlyFrom(inp){
  if(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)return null;
  const r=inp.getBoundingClientRect(),cs=getComputedStyle(inp);
  if(!r.width||!r.height)return null;
  return{left:r.left+parseFloat(cs.paddingLeft||0),top:r.top,h:r.height,w:r.right-r.left-parseFloat(cs.paddingLeft||0)-parseFloat(cs.paddingRight||0),font:cs.font,color:cs.color};
}
function asstFly(f,text){
  const us=document.querySelectorAll("#asstDock .asst-u-fly"),to=us[us.length-1];
  if(!to||to.textContent!==text||!to.animate){asstFlyEnd(null);return}
  const t=to.getBoundingClientRect(),ts=getComputedStyle(to);
  if(!t.width){asstFlyEnd(null);return}
  const g=document.createElement("div");
  g.className="asst-fly";g.textContent=text;g.setAttribute("aria-hidden","true");
  Object.assign(g.style,{left:`${f.left}px`,top:"0px",maxWidth:`${f.w}px`,font:f.font,color:f.color});
  document.body.appendChild(g);
  const gh=g.getBoundingClientRect().height,top=f.top+(f.h-gh)/2;
  g.style.top=`${top}px`;
  const s=(parseFloat(ts.fontSize)||13)/(parseFloat(getComputedStyle(g).fontSize)||13);
  const dx=t.left+parseFloat(ts.paddingLeft||0)-f.left,dy=t.top+parseFloat(ts.paddingTop||0)-top;
  const end=`translate(${dx}px,${dy}px) scale(${s})`;
  const fly=g.animate([{transform:"none",opacity:1},{transform:end,opacity:1,offset:.85},{transform:end,opacity:.4}],{duration:ASST_FLY_MS,easing:"cubic-bezier(.2,.7,.2,1)"});
  // Реплика проявляется на последних кадрах полёта, копия уходит после
  setTimeout(()=>{if(asstFlyText===text)document.querySelectorAll(".asst-u-fly").forEach(e=>e.classList.remove("asst-u-fly"))},ASST_FLY_MS*.75);
  fly.finished.then(()=>asstFlyEnd(g),()=>asstFlyEnd(g));
  // Вкладка ушла в фон и анимация встала — копия всё равно убирается, реплика показывается
  setTimeout(()=>asstFlyEnd(g),ASST_FLY_MS*4);
}
function asstNewChat(){
  return{id:`c${Date.now()}-${++asstSeq}`,title:"",at:Date.now(),log:[],unread:false,noStore:false,interrupted:false,text:"",context:null,secrets:[],files:[],busy:false,line:"",ask:"",answer:"",found:null,refused:"",err:"",plan:null,result:null,last:"",abort:null,live:false,stub:false,down:false,info:"",codeDraft:""};
}
function asstOpen(text){
  if(!can("feature:assist"))return;
  // Пустой разговор не копится: новый занимает его место. Набранный текст и файлы — уже не пусто
  asstChats=asstChats.filter(c=>c.log.length||c.busy||c.text.trim()||c.files.length);
  asst=asstNewChat();asstChats.unshift(asst);
  asstDockOpen=true;asstHist=false;promptPanel(false);
  const t=String(text||"").trim();
  if(t){asstSend(null,t);return}
  asstRender();
  document.getElementById("asstText")?.focus();
}
// Кнопка шапки ведёт туда, где есть что смотреть: готовый ответ, идущий ход, затем последний разговор
function asstPreferred(){
  return asstChats.find(c=>c.unread)||asstChats.find(c=>c.busy)||asst||asstChats[0]||null;
}
function asstToggle(){
  if(asstDockOpen){asstClose();return}
  const a=asstPreferred();
  if(!a){asstOpen("");return}
  asst=a;asstDockOpen=true;asstHist=false;asstScrollEnd=true;promptPanel(false);
  asstRender();
  document.getElementById("asstText")?.focus();
}
// «Авто» — панель на время: клик мимо неё прячет её, как всплывающее окно (слово владельца). «Рядом» и «Поверх»
// закреплены и закрываются только крестиком, кнопкой шапки или Escape. Мимо — не панель, не кнопка шапки, не поиск
// (из него Enter начинает разговор) и не верхний слой: диалог, окно, тост с «Отменить», меню
function asstOutside(e){
  if(!asstDockOpen||asstVariant!=="auto")return;
  const t=e.target;if(!t?.closest||!t.isConnected)return;
  if(t.closest("#asstDock,#hdAsst,#gq,#gopop,#tt,#tst,#confirm,#bmodal,.mask.open,[role=menu],[role=dialog]"))return;
  // Фокус не уводим на кнопку шапки: он уходит туда, куда кликнули
  asstDockOpen=false;asstHist=false;asstRender();
}
onListen(import.meta.url,document,"pointerdown",asstOutside,true);
// Закрытие только прячет панель: разговор и ход живут
function asstClose(){
  asstDockOpen=false;asstHist=false;
  asstRender();
  document.getElementById("hdAsst")?.focus();
}
function asstSwitch(id){
  const a=asstChats.find(c=>c.id===id);if(!a)return;
  asst=a;asstHist=false;asstScrollEnd=true;
  asstRender();
  document.getElementById("asstText")?.focus();
}
function asstHistToggle(){asstHist=!asstHist;asstScrollEnd=!asstHist;asstRender()}
function asstNewPress(){asstOpen("")}
function asstVariantSet(v){
  asstVariant=v;
  try{localStorage.setItem(ASST_VAR_KEY,v)}catch(e){}
  asstRender();
}
// Положение панели сейчас. Место под форму меряется до панели: сдвиг от самой панели на выбор не влияет
function asstPos(){
  if(window.innerWidth<=860)return"over";
  if(asstVariant!=="auto")return asstVariant;
  const ws=document.getElementById("ws")?.getBoundingClientRect(),main=document.getElementById("main")?.getBoundingClientRect();
  if(!ws||!main)return"over";
  return ws.right-main.left-asstWidth>=ASST_FORM_MIN?"side":"over";
}
function asstLayout(){
  const dock=document.getElementById("asstDock");if(!dock)return;
  const pos=asstPos();
  dock.dataset.variant=pos;
  document.getElementById("ws")?.classList.toggle("asst-side",asstDockOpen&&pos==="side");
  const auto=document.getElementById("asstVarAuto");
  if(auto)auto.dataset.tip=`${i18n("Консоль выбирает положение по ширине окна")}. ${i18n("Сейчас")}: ${i18n(pos==="side"?"рядом":"поверх")}`;
}
function asstWidthClamp(w){return Math.max(ASST_W_MIN,Math.min(ASST_W_MAX,window.innerWidth-120,Math.round(w)))}
function asstWidthSet(w,save){
  asstWidth=asstWidthClamp(w);
  document.documentElement.style.setProperty("--asst-w",`${asstWidth}px`);
  const grip=document.getElementById("asstGrip");
  if(grip){grip.setAttribute("aria-valuenow",String(asstWidth));grip.setAttribute("aria-valuemin",String(ASST_W_MIN));grip.setAttribute("aria-valuemax",String(ASST_W_MAX))}
  if(save)try{localStorage.setItem(ASST_W_KEY,String(asstWidth))}catch(e){}
  asstLayout();
}
function asstGripInit(){
  const grip=document.getElementById("asstGrip");if(!grip)return;
  grip.addEventListener("pointerdown",e=>{e.preventDefault();grip.setPointerCapture(e.pointerId);grip.classList.add("on")});
  grip.addEventListener("pointermove",e=>{if(grip.classList.contains("on"))asstWidthSet(document.getElementById("asstDock").getBoundingClientRect().right-e.clientX,false)});
  const end=()=>{if(grip.classList.contains("on")){grip.classList.remove("on");asstWidthSet(asstWidth,true)}};
  grip.addEventListener("pointerup",end);grip.addEventListener("pointercancel",end);
  grip.addEventListener("keydown",e=>{
    if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();e.stopPropagation();asstWidthSet(asstWidth+(e.key==="ArrowLeft"?20:-20),true)}
  });
  // Окно, дерево и разделы меняют место под форму: «Авто» выбирает заново
  window.addEventListener("resize",()=>asstWidthSet(asstWidth,false));
  const aside=document.getElementById("aside"),rail=document.getElementById("rail");
  if(window.ResizeObserver){const ro=new ResizeObserver(asstLayout);[aside,rail].forEach(x=>x&&ro.observe(x))}
}
/* Голос. Текст распознаёт браузер и кладёт в поле просьбы, отправляет человек. Служба распознавания — браузера:
   без связи с ней голос не работает. Записи голоса страница не держит */
let asstMic=null;
const ASST_MIC_ERR={"no-speech":"Браузер не услышал речь. Проверить микрофон","not-allowed":"Браузер не разрешил доступ к микрофону","service-not-allowed":"Браузер не разрешает распознавание речи","audio-capture":"Микрофон не найден","network":"Нет связи со службой распознавания браузера. Написать просьбу текстом"};
function asstMicCtor(){return window.SpeechRecognition||window.webkitSpeechRecognition||null}
function asstMicPress(){if(asstMicOn(asst))asstMicStop();else{asstMicDrop();asstMicStart()}}
function asstMicStart(){
  const a=asst,Ctor=asstMicCtor();if(!a||!Ctor)return;
  const rec=new Ctor(),m={rec,chat:a,base:a.text,stopping:false};
  rec.lang=document.documentElement.lang||"ru";rec.continuous=true;rec.interimResults=true;
  rec.onresult=e=>{
    if(asstMic!==m)return;
    const said=[...e.results].map(r=>r[0].transcript).join("").trim();
    a.text=[m.base.trimEnd(),said].filter(Boolean).join(" ");
    if(asst===a){const ta=document.getElementById("asstText");if(ta)ta.value=a.text}
  };
  rec.onerror=e=>{
    if(asstMic!==m||e.error==="aborted")return;
    toast(i18n(ASST_MIC_ERR[e.error]||"Браузер не распознал голос. Написать просьбу текстом"));
  };
  rec.onend=()=>{if(asstMic===m){asstMic=null;asstRender()}};
  asstMic=m;
  try{rec.start()}catch(e){asstMic=null;toast(i18n("Браузер не распознал голос. Написать просьбу текстом"))}
  asstRender();
}
// Договорить: браузер ещё отдаст последний итог и закончит сам
function asstMicStop(){
  const m=asstMic;if(!m||m.stopping)return;
  m.stopping=true;m.rec.stop();
  setTimeout(()=>{if(asstMic===m)asstMicDrop()},3000);
  asstRender();
}
// Текст уже не его: просьбу отправили или человек правит поле. Поздний итог поле не перепишет
function asstMicDrop(){const m=asstMic;if(m){asstMic=null;m.rec.abort();asstRender()}}
function asstMicOn(a){return!!asstMic&&asstMic.chat===a&&!asstMic.stopping}
function asstMicBtnHtml(a){
  if(!asstMicCtor())return`<button type="button" class="asst-ib" id="asstMicBtn" disabled aria-label="${i18n("Этот браузер не распознаёт речь")}" data-tip="${i18n("Этот браузер не распознаёт речь")}">${lu("mic")}</button>`;
  const on=asstMicOn(a),word=i18n(on?"Выключить микрофон":"Сказать голосом. Служба браузера распознаёт звук. Не говорить пароли вслух");
  return`<button type="button" class="asst-ib${on?" asst-mic-on":""}" id="asstMicBtn" aria-pressed="${on}" aria-label="${word}" data-tip="${word}" ${onEv("click",["asstMicPress"])}>${lu("mic")}</button>`;
}
/* Файлы. В контракте их передать нельзя (запрос mockup assist-files): разговор показывает имена, содержимое никуда
   не уходит и страница его не читает */
const ASST_FILE_MAX=5,ASST_FILE_MB=10;
function asstFileSize(b){return b<1048576?`${Math.max(1,Math.round(b/1024))} ${i18n("КБ")}`:`${(b/1048576).toFixed(1)} ${i18n("МБ")}`}
function asstFilePress(){document.getElementById("asstFilePick")?.click()}
function asstFilePicked(e){asstFileAdd([...e.target.files]);e.target.value=""}
function asstFileAdd(list){
  const a=asst;if(!a)return;
  for(const f of list){
    if(a.files.some(x=>x.name===f.name&&x.size===f.size))continue;
    if(a.files.length>=ASST_FILE_MAX){toast(`${i18n("Не больше файлов")}: ${ASST_FILE_MAX}`);break}
    if(f.size>ASST_FILE_MB*1048576){toast(`${f.name}: ${i18n("больше")} ${ASST_FILE_MB} ${i18n("МБ")}`);continue}
    a.files.push({name:f.name,size:f.size});
  }
  asstRender();
}
function asstFileDrop(i){
  const a=asst;if(!a)return;
  a.files.splice(i,1);asstRender();
  document.getElementById("asstFilePress")?.focus();
}
function asstFilesHtml(a){
  return a.files.map((f,i)=>`<div class="asst-file"><span data-tip="${escHtml(f.name)}">${escHtml(f.name)}</span><small>${asstFileSize(f.size)}</small><button type="button" class="asst-ib" aria-label="${i18n("Убрать файл")} ${escHtml(f.name)}" data-tip="${i18n("Убрать файл")}" ${onEv("click",["asstFileDrop",i])}>${lu("x")}</button></div>`).join("");
}
function asstDropInit(){
  const dock=document.getElementById("asstDock");if(!dock)return;
  const files=e=>[...(e.dataTransfer?.types||[])].includes("Files");
  // Файл, брошенный мимо панели, браузер открыл бы вместо страницы: разговоры и данные макета пропали бы
  document.addEventListener("dragover",e=>{if(files(e)&&!e.defaultPrevented)e.preventDefault()});
  document.addEventListener("drop",e=>{if(files(e)&&!e.defaultPrevented)e.preventDefault()});
  dock.addEventListener("dragover",e=>{if(files(e)&&!asstHist){e.preventDefault();dock.classList.add("asst-drop")}});
  dock.addEventListener("dragleave",e=>{if(!dock.contains(e.relatedTarget))dock.classList.remove("asst-drop")});
  dock.addEventListener("drop",e=>{
    dock.classList.remove("asst-drop");
    if(files(e)&&!asstHist){e.preventDefault();asstFileAdd([...e.dataTransfer.files])}
  });
}
function asstExample(t){if(asst&&!asst.busy)asstSend(null,t)}
// Панель смотрят сейчас: тогда отбор и план сразу идут в дерево. Иначе дерево не меняется под руками,
// их возвращают кнопки «Показать в дереве» и «Открыть в дереве»
function asstSeen(a){return asstDockOpen&&asst===a&&!asstHist&&!document.querySelector(".mask.wz-mask.open,#bmodal.open")}
// Что показать о разговоре: класс и слова
function asstState(a){
  if(a.busy)return["run",i18n("отвечает…")];
  if(a.unread&&(a.ask||a.plan))return["wait",i18n("ждёт вашего ответа")];
  if(a.unread&&(a.err||a.refused))return["err",i18n("ошибка")];
  if(a.unread)return["ready",i18n("готов ответ")];
  return["",asstWhenAt(a.at)];
}
function asstWhenAt(t){
  const d=new Date(t),now=new Date();
  const hm=d.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit",hour12:false});
  return d.toDateString()===now.toDateString()?hm:`${d.toLocaleDateString([],{day:"numeric",month:"short"})}, ${hm}`;
}
// Кнопка в шапке — всегда на месте и всегда со словами. Готовое важнее идущего: на него пора смотреть
function asstHeadSync(){
  const b=document.getElementById("hdAsst");if(!b)return;
  const un=asstChats.filter(c=>c.unread&&!c.busy),st=un.map(c=>asstState(c)[0]);
  const run=asstChats.filter(c=>c.busy).length;
  const[cls,word]=st.includes("wait")?["wait","Ждёт ответа"]:st.includes("err")?["err","Ошибка ассистента"]:st.includes("ready")?["ready",un.length>1?`Готовы ответы: ${un.length}`:"Готов ответ"]:run?["run","Отвечает…"]:["","Ассистент"];
  const label=i18n(word),html=`${cls==="run"?`<i class="asst-spin" aria-hidden="true"></i>`:lu("message-square")}<span>${escHtml(label)}</span>`;
  if(b._h!==html){b.innerHTML=html;b._h=html}
  b.className=`hd-asst ${cls}`;
  b.setAttribute("aria-expanded",String(asstDockOpen));
  // Сообщение о статусе без переноса фокуса
  if(label!==asstLiveWas){
    asstLiveWas=label;
    const live=document.getElementById("asstLive");
    if(live)live.textContent=cls?`${i18n("Ассистент")}: ${label}`:"";
  }
}
// Живые поля хода — в строки ленты: текст, без кнопок. Так разговор виден целиком и переживает перезагрузку
function asstLiveItems(a){
  const out=[];
  if(a.ask)out.push({k:"ask",t:a.ask});
  if(a.answer)out.push({k:"answer",t:a.answer});
  if(a.learn?.length)out.push({k:"info",t:`${i18n("Ассистент предложил учебный пример")}: ${a.learn.map(l=>{const r=learnResolve(l);return r.state==="ok"?i18n(r.ch.title):l.chapter}).join(", ")}`});
  if(a.found)out.push({k:"found",t:[a.found.text,`${i18n("Отобрано")}: ${a.found.total??(a.found.ids||[]).length}`].filter(Boolean).join("\n")});
  if(a.refused)out.push({k:"err",t:a.refused});
  if(a.err)out.push({k:"err",t:a.err});
  if(a.info)out.push({k:"info",t:a.info});
  if(a.plan)out.push({k:"plan",t:[a.plan.summary||i18n("План"),...(a.plan.items||a.plan.rules||[]).map(x=>`· ${x.name||x.view?.name||""}`)].join("\n")});
  if(a.result)out.push({k:"plan",t:a.result.rows.map(x=>`${x.name}: ${x.ok?x.note||i18n("применено"):x.why}`).join("\n")});
  return out;
}
function asstItemHtml(x){
  if(x.u!==undefined)return`<div class="asst-u${asstFlyText!==null&&x.u===asstFlyText?" asst-u-fly":""}">${escHtml(x.u)}</div>${x.files?.length?`<div class="asst-u-files">${x.files.map(f=>`<div class="asst-file"><span data-tip="${escHtml(f.name)}">${escHtml(f.name)}</span><small>${asstFileSize(f.size)}</small></div>`).join("")}</div>`:""}`;
  if(x.k==="info")return`<div class="asst-line">${escHtml(x.t)}</div>`;
  if(x.k==="err")return`<div class="asst-msg err">${escHtml(x.t)}</div>`;
  return`<div class="asst-who">${i18n(x.k==="answer"?"Ассистент · проверить по разделу":"Ассистент")}</div><div class="asst-msg asst-answer">${escHtml(x.t)}</div>`;
}
// Хранение макета: браузер, не больше 30 разговоров. Значение пароля может прозвучать в любой реплике и в ответе,
// поэтому от разговора о пароле сохраняется только след: ни слов, ни контекста
function asstSave(){
  try{
    localStorage.setItem(ASST_STORE,JSON.stringify(asstChats.filter(c=>c.log.length).slice(0,30).map(c=>{
      if(ASST_PASS.test(c.ask)||c.log.some(x=>ASST_PASS.test(x.t||""))||asstLiveItems(c).some(x=>ASST_PASS.test(x.t||"")))c.noStore=true;
      const base={id:c.id,at:c.at,unread:c.unread,running:c.busy};
      if(c.noStore)return Object.assign(base,{noStore:true,title:i18n("Разговор с паролем"),last:"",context:null,log:[{k:"info",t:i18n("Консоль не сохранила реплики разговора с паролем")}]});
      return Object.assign(base,{title:c.title,last:c.last,context:c.context,ctxLive:!!c.ctxLive,log:c.log.concat(c.busy?[]:asstLiveItems(c)).map(({u,k,t,files})=>({u,k,t,files}))});
    })));
  }catch(e){}
}
function asstLoad(){
  try{const v=localStorage.getItem(ASST_VAR_KEY);if(["auto","side","over"].includes(v))asstVariant=v;asstWidth=parseInt(localStorage.getItem(ASST_W_KEY),10)||asstWidth}catch(e){}
  asstGripInit();
  asstDropInit();
  asstWidthSet(asstWidth,false);
  let saved=[];
  try{saved=JSON.parse(localStorage.getItem(ASST_STORE)||"[]")}catch(e){}
  if(!Array.isArray(saved))return;
  asstChats=saved.map(c=>{
    // Вопрос ассистента без ответа остаётся вопросом: ответ на него уйдёт с контекстом
    const log=c.log||[],tail=log[log.length-1],ask=!c.running&&tail?.k==="ask"?tail.t:"";
    return Object.assign(asstNewChat(),{id:c.id,title:c.title,at:c.at,log:ask?log.slice(0,-1):log,ask,unread:!!c.unread||!!c.running,noStore:!!c.noStore,context:c.context||null,ctxLive:!!c.ctxLive,last:c.last||""},
      // Поток не продолжить после перезагрузки: для этого нужен запрос к API
      c.running?{err:i18n("Страница перезагрузилась во время хода, и ответ потерян. Спросить снова"),interrupted:true}:{});
  });
  asst=asstChats[0]||null;
  asstHeadSync();
}
function asstVal(v){return v===undefined||v===null?"—":typeof v==="object"?JSON.stringify(v):String(v)}
// Вид объекта плана: по снимку хода, иначе по кэшу дерева
function asstUnitKind(uid){return asst?.unitKinds?.get(uid)||nodeKind(find(uid)?.n)||null}
// Поле плана — JSON Pointer в объекте (AssistChange.field): /properties/<имя> — свойство схемы вида, /<имя> — поле записи
const ASST_TOP={name:"Имя",short:"Короткое имя",parentId:"Родитель",folders:"Папки"};
function asstField(uid,ptr){
  const parts=String(ptr||"").split("/").slice(1).map(x=>x.replace(/~1/g,"/").replace(/~0/g,"~"));
  if(parts[0]==="properties"&&parts.length===2)return{name:parts[1],p:kindProps(asstUnitKind(uid))[parts[1]]};
  return parts.length===1?{name:parts[0],top:true}:null;
}
// Вид с ручным экраном (он есть в базе) — поле кодом и значения как пришли, как в базе (recordMode: none → always).
// Незнакомый вид — подписями его схемы: x-label поля, x-enum-labels значения
const asstCoded=uid=>{const k=asstUnitKind(uid);return!k||!!handScreen(k)};
function asstFieldText(uid,ptr){const f=asstField(uid,ptr);return!f?String(ptr):asstCoded(uid)?f.name:f.top?(ASST_TOP[f.name]?i18n(ASST_TOP[f.name]):f.name):propLabel(f.p,f.name)}
function asstValText(uid,ptr,v){const p=asstCoded(uid)?null:asstField(uid,ptr)?.p;return p?.["x-enum-labels"]&&v!=null&&typeof v!=="object"?sfEnumText(p,v):asstVal(v)}
// Команда отбора (found.action) — подписью из описания вида отобранного
function asstActionText(m){
  const ks=m.filter?.kinds?.length?m.filter.kinds:[...new Set((m.ids||[]).map(asstUnitKind).filter(Boolean))];
  for(const k of ks){const d=(KINDS.get(k)?.actions||[]).find(x=>x.id===m.action);if(d)return textOf(d.label)}
  return String(m.action);
}
// План настройки применяется в дереве: что не легло в групповую карточку, сказано словами, обхода нет
function asstPlanTreeNote(a){
  if(!asstPickShown(a.plan))return"";
  const lost=a.planLost||[];
  return`<div class="asst-line" id="asstPlanNote">${i18n("Консоль отметила объекты плана в дереве. Значения находятся в групповой карточке. Проверить, изменить и применить их там")}</div>`+
    (lost.length?`<div class="asst-msg err" id="asstPlanLost">${i18n("Не перенесено в карточку")}: ${[...new Set(lost.map(l=>asstFieldText(l.uid,l.ptr)))].map(escHtml).join(", ")}. ${i18n("Эти поля нельзя изменить для всех сразу. Изменить их в карточке объекта или задать просьбу иначе")}</div>`:"");
}
function asstPlanHtml(p){
  return`<div class="asst-sum">${escHtml(p.summary)}</div>${p.items.map(x=>`<div class="asst-dev">${escHtml(x.name)}</div>${
    x.changes.map(c=>`<div class="asst-chg">${escHtml(asstFieldText(x.uid,c.field))}: ${escHtml(asstValText(x.uid,c.field,c.before))} → ${escHtml(asstValText(x.uid,c.field,c.after))} · ${escHtml(c.why)}</div>`).join("")}`).join("")}`;
}
function asstResultHtml(r){
  return r.rows.map(x=>`<div class="asst-dev">${escHtml(x.name)}</div><div class="asst-chg ${x.ok?"":"bad"}" data-asst-row="${x.ok?"ok":"fail"}">${x.ok?escHtml(x.note||i18n("применено")):escHtml(x.why)}</div>`).join("");
}
/* ----- Вопросы операторам: шаги ask и уровни escalate (ADR-0093 доп. (9), ADR-0112 доп. (9)) -----
   Колокольчик в шапке, с любого экрана. Список — GET /rule-prompts, всех ролей; счётчик — только то, на что этот человек
   может ответить (canAnswer). Новое и закрытое приходит потоком: prompt.opened — перечитать список, в событии нет текста;
   prompt.closed — снять строку. Опроса нет. Часы панели — только счёт до until по часам сервера. Ответ принят (202) — строка
   ждёт prompt.closed: итог решает сервер. Панель стоит там же, где панель ассистента по смыслу: открыта одна из двух,
   клик мимо её не закрывает, закрывают «Закрыть» и Esc. Звук — только новый уровень escalate, на который можно ответить. */
const PROMPT={list:[],open:false,notes:[],gone:new Set(),sent:new Map(),seen:null,seq:0,skew:null,timer:null,audio:null,mute:false};
const PROMPT_SOUND_KEY="consolem-prompt-sound";
const PROMPT_WORD={yes:"Да",no:"Нет",ack:"Квитировано"};
try{PROMPT.mute=localStorage.getItem(PROMPT_SOUND_KEY)==="off"}catch(e){}
// Поправка к своим часам. Запаздывание только уменьшает разницу, поэтому верна наибольшая из виденных: и дошедшее
// с опозданием событие потока, и повтор по Last-Event-ID её не портят
function promptClock(at){
  const t=Date.parse(at);if(!t)return;
  const d=t-Date.now();
  if(PROMPT.skew===null||d>PROMPT.skew)PROMPT.skew=d;
}
function promptNow(){return Date.now()+(PROMPT.skew||0)}
function promptLeft(p){return Date.parse(p.until)-promptNow()}
function promptLeftText(ms){
  const s=Math.max(0,Math.ceil(ms/1000));
  return`${Math.floor(s/60)}:${String(s%60).padStart(2,"0")}`;
}
function promptRuleName(p){return rules.find(r=>r.id===p.ruleId)?.name||""}
// Роли читаются с правами: нет чтения прав — имени нет, слово обойдётся без него
function promptRoleName(p){try{return accRoles().find(x=>x.id===p.roleId)?.n||""}catch(e){return""}}
function promptText(p){return p.kind==="ask"?p.text:`${i18n("Эскалация, уровень")} ${p.level}: ${i18n("квитируйте, чтобы остановить")}`}
function promptNote(text,key){
  if(key&&PROMPT.notes.some(x=>x.key===key))return;
  PROMPT.notes=PROMPT.notes.concat({text,key}).slice(-4);
}
function promptRowHtml(p){
  const sent=PROMPT.sent.has(p.id),may=p.canAnswer&&can("answerRulePrompt"),role=promptRoleName(p),rule=promptRuleName(p);
  const btn=(answer,label)=>`<button type="button" class="btn s" data-prompt-answer="${answer}" ${sent?"disabled":""} ${onEv("click",["promptAnswer",p.id,answer])}>${i18n(label)}</button>`;
  return`<div class="pr-row" data-prompt="${escHtml(p.id)}" data-prompt-kind="${escHtml(p.kind)}">
    <div class="pr-text">${escHtml(promptText(p))}</div>
    ${rule?`<div class="pr-rule">${i18n("Правило")} «${escHtml(rule)}»</div>`:""}
    <div class="pr-left">${i18n("Осталось")} <span data-prompt-left="${escHtml(p.until)}">${promptLeftText(promptLeft(p))}</span></div>
    ${may?`<div class="pr-act">${p.kind==="ask"?btn("yes","Да")+btn("no","Нет"):btn("ack","Квитировать")}${sent?`<span class="pr-who" data-prompt-sent="1">${i18n("Ответ отправлен")}</span>`:""}</div>`
      :`<div class="pr-who" data-prompt-other="1">${role?`${i18n("Отвечает роль")} «${escHtml(role)}»`:i18n("Отвечает другая роль")}: ${i18n("у вас её нет")}</div>`}
  </div>`;
}
function promptsRender(){
  const n=PROMPT.list.filter(p=>p.canAnswer).length,bell=document.getElementById("promptBell"),cnt=document.getElementById("promptCount"),pop=document.getElementById("promptPop");
  if(cnt){cnt.textContent=n>99?"99+":String(n);cnt.hidden=!n}
  if(bell){
    const word=n?`${i18n("Вопросы операторам")}: ${n}`:i18n("Вопросы операторам");
    bell.dataset.tip=word;bell.setAttribute("aria-label",word);bell.setAttribute("aria-expanded",String(PROMPT.open));
  }
  if(pop){
    pop.classList.toggle("open",PROMPT.open);
    if(PROMPT.open){
      const top=pop.scrollTop;
      pop.innerHTML=`<div class="pr-head">${i18n("Вопросы операторам")}</div>
        ${PROMPT.notes.map(x=>`<div class="pr-note" data-prompt-note="1">${escHtml(x.text)}</div>`).join("")}
        ${PROMPT.list.map(promptRowHtml).join("")||`<div class="pr-note" id="promptEmpty">${i18n("Открытых вопросов нет")}</div>`}
        <div class="asst-act"><span class="asst-gap"></span><button type="button" class="btn s" id="promptClose" ${onEv("click",["promptClosePress"])}>${i18n("Закрыть")}</button></div>`;
      pop.scrollTop=top;
    }
  }
  promptTicker();
}
function promptsMount(){
  const el=document.getElementById("hdBell");if(!el)return;
  el.hidden=!can("listRulePrompts");
  if(el.hidden)return;
  el.innerHTML=`<button type="button" id="promptBell" aria-haspopup="dialog" aria-controls="promptPop" ${onEv("click",["promptPanelToggle"])}>${lu("bell")}<span class="hd-bell-n" id="promptCount" hidden></span></button>
    <button type="button" id="promptSound" aria-pressed="${!PROMPT.mute}" data-tip="${i18n(PROMPT.mute?"Звук эскалаций выключен":"Звук эскалаций включён")}" aria-label="${i18n(PROMPT.mute?"Звук эскалаций выключен":"Звук эскалаций включён")}" ${onEv("click",["promptSoundToggle"])}>${lu(PROMPT.mute?"volume-x":"volume-2")}</button>
    <div class="pr-pop" id="promptPop" role="dialog" aria-label="${i18n("Вопросы операторам")}"></div>`;
  promptsRender();
}
function promptPanel(on){
  if(PROMPT.open===on)return;
  PROMPT.open=on;
  // Панель вопросов открывается из шапки под панелью ассистента: на экране одна из двух, разговор и ход живут
  if(on){goClose();if(asstDockOpen){asstDockOpen=false;asstHist=false;asstRender()}}else PROMPT.notes=[];
  promptsRender();
}
function promptPanelToggle(){promptPanel(!PROMPT.open)}
function promptClosePress(){promptPanel(false)}
// Выключение звука переживает перезагрузку, если хранилище доступно; нет — действует до конца вкладки
function promptSoundToggle(){
  PROMPT.mute=!PROMPT.mute;
  try{
    if(PROMPT.mute)localStorage.setItem(PROMPT_SOUND_KEY,"off");
    else localStorage.removeItem(PROMPT_SOUND_KEY);
  }catch(e){}
  promptsMount();
}
// Браузер может запретить звук до первого действия человека: тогда сигнал просто не прозвучит, запоздалый не нужен
function promptBeep(){
  if(PROMPT.mute)return;
  try{
    const Ctx=window.AudioContext||window.webkitAudioContext;if(!Ctx)return;
    const c=PROMPT.audio||(PROMPT.audio=new Ctx()),at=Date.now();
    const play=()=>{
      const o=c.createOscillator(),g=c.createGain(),t=c.currentTime;
      o.frequency.value=880;g.gain.value=.08;
      o.connect(g);g.connect(c.destination);
      o.start(t);o.stop(t+.18);
    };
    if(c.state==="running"){play();return}
    Promise.resolve(c.resume()).then(()=>{if(c.state==="running"&&Date.now()-at<2000)play()}).catch(()=>{});
  }catch(e){}
}
async function promptsLoad(){
  if(!can("listRulePrompts"))return;
  const seq=++PROMPT.seq;
  let res;
  try{res=await API.get("/rule-prompts")}catch(e){return}
  if(seq!==PROMPT.seq)return;
  const list=res.items.filter(p=>!PROMPT.gone.has(p.id)&&promptLeft(p)>0),seen=PROMPT.seen;
  PROMPT.seen=new Set(res.items.map(p=>p.id));
  PROMPT.list=list;
  promptsRender();
  // То, что уже было открыто при старте, не звенит
  if(seen&&list.some(p=>p.kind==="escalate"&&p.canAnswer&&!seen.has(p.id)))promptBeep();
}
// Стенд сброшен: прежних вопросов нет, id ничего не значат. Часы могли уйти назад
function promptsDrop(){
  Object.assign(PROMPT,{list:[],notes:[],seen:null,skew:null});
  PROMPT.gone.clear();PROMPT.sent.clear();
  promptsRender();
}
let promptEvent=function(m){
  if(!can("listRulePrompts"))return;
  if(m.type==="prompt.opened")promptsLoad();
  if(m.type==="prompt.closed")promptGone(m.entityId,m.payload||{});
};
function promptEventSet(f){return promptEvent=f}
function promptClosedWord(p,x,mine){
  const ans=x.answer?i18n(PROMPT_WORD[x.answer]||x.answer):"";
  if(x.reason==="answered")return mine?`${i18n("Ответ принят")}: ${ans}`:`${i18n("Ответил другой оператор")}${x.by?` (${x.by})`:""}: ${ans}`;
  if(x.reason==="expired")return i18n(p.kind==="ask"?"Срок истёк. Правило выполнило ветку по умолчанию":"Срок эскалации вышел");
  if(x.reason==="reset")return i18n("Событие кончилось: эскалация снята");
  return i18n("Запуск отменён. Вопрос больше не действует");
}
function promptGone(id,x){
  PROMPT.gone.add(id);
  const p=PROMPT.list.find(q=>q.id===id);if(!p)return;
  promptNote(`${promptTitle(p)}: ${promptClosedWord(p,x,PROMPT.sent.has(id))}`,`${p.fireId}:${x.reason}`);
  promptDrop(id);
}
function promptDrop(id){
  PROMPT.gone.add(id);PROMPT.sent.delete(id);
  PROMPT.list=PROMPT.list.filter(q=>q.id!==id);
  promptsRender();
}
function promptTitle(p){const r=promptRuleName(p);return r?`«${r}»`:i18n("Вопрос")}
// Отказ двери словами: строка снимается, когда ответ уже ничего не решает
function promptRefused(p,e){
  const code=e?.problem?.code,st=e?.status;
  if(st===404)return i18n("Запуск отменён. Вопрос больше не действует");
  if(st===409&&code==="BUSY")return i18n("Другой оператор уже ответил на вопрос. Консоль не учла ваш ответ");
  if(st===409&&code==="NOT_RUNNABLE")return i18n("Срок истёк. Ответ не действует");
  return"";
}
function promptAnswer(id,answer){
  const p=PROMPT.list.find(q=>q.id===id);
  if(!p||PROMPT.sent.has(id))return;
  PROMPT.sent.set(id,answer);promptsRender();
  API.post(`/rule-prompts/${id}/answer`,{answer}).catch(e=>{
    // Поток успел раньше: строка уже снята своими словами
    if(!PROMPT.list.some(q=>q.id===id))return;
    const word=promptRefused(p,e);
    if(word){
      promptNote(`${promptTitle(p)}: ${word}`);
      promptDrop(id);
      return;
    }
    PROMPT.sent.delete(id);
    if(e?.status===403){promptNote(`${promptTitle(p)}: ${i18n("Отвечает пользователь с ролью шага")}`);promptsLoad()}
    else promptNote(`${promptTitle(p)}: ${problemText(e)}`);
    promptsRender();
  });
}
// Счёт идёт, только пока есть открытые вопросы. Запроса здесь нет: это часы, а не опрос
function promptTicker(){
  if(PROMPT.list.length&&!PROMPT.timer)PROMPT.timer=setInterval(promptTick,1000);
  if(!PROMPT.list.length&&PROMPT.timer){clearInterval(PROMPT.timer);PROMPT.timer=null}
}
function promptTick(){
  const out=PROMPT.list.filter(p=>promptLeft(p)<=0);
  if(out.length){
    out.forEach(p=>{
      promptNote(`${promptTitle(p)}: ${promptClosedWord(p,{reason:"expired"})}`,`${p.fireId}:expired`);
      promptDrop(p.id);
    });
    return;
  }
  document.querySelectorAll("[data-prompt-left]").forEach(el=>{el.textContent=promptLeftText(Date.parse(el.dataset.promptLeft)-promptNow())});
}
/* ----- План правил (V/10.7 Н1.7, Н1.8) -----
   Предложение: ход ничего не пишет, запись — нажатие человека, контрактными дверями, его сессией. Показ читает
   записи плана, а не summary модели: у правки «было → станет», выпавшее названо. Новое правило заводится
   наблюдающим или выключенным, никогда — действующим. Правка наблюдения не заводит: это предел, поэтому разница. */
const RULE_WRITE=["name","enabled","logOnly","logOnlySince","start","runMode","operatorMenu","ratePerMinute","windowSec","runAt","repeat","triggers","conditions","steps","owner","purpose","serverId","runAsRoleId","allowChain","labels","validForSec"];
// Умолчания перевода: поля, которых строка плана не несёт
const RULE_WRITE_DEF={enabled:true,logOnly:false,logOnlySince:null,start:"event",runMode:"always",operatorMenu:false,ratePerMinute:6,windowSec:0,runAt:null,repeat:"skip",triggers:[],conditions:[],steps:[],owner:"",purpose:"",serverId:null,runAsRoleId:null,allowChain:true};
const ASST_DOOR={scenarios:"/rules",schedules:"/schedules"};
const ASST_ONLY_NEW="План только создаёт расписание. Изменений нет";
const ASST_TABLE={scenarios:["Новое правило","Правило"],schedules:["Новое расписание","Расписание"]};
// День записи в поясе системы: logOnlySince — дата, момент записи в поле не помещается
const asstDay=iso=>localStamp(iso).slice(0,10);
// Новое правило: включённое — только наблюдает, что бы ни пришло в плане; просили выключенным — выключенное
function asstNewRule(body,day){
  const r={...RULE_WRITE_DEF,...body};
  if(r.enabled===false)return{...r,logOnlySince:r.logOnly?day:null};
  return{...r,enabled:true,logOnly:true,logOnlySince:day};
}
// Тело записи: новое — как в плане, правка правила — чтение поверх изменённых полей. Чужих полей чтения PUT не шлёт
function asstWriteBody(e,rows,day){
  if(e.op==="update")return{...Object.fromEntries(RULE_WRITE.filter(k=>k in e.read).map(k=>[k,e.read[k]])),...e.body};
  return e.table==="scenarios"?asstNewRule(e.body,day):e.body;
}
const asstRefsOf=v=>typeof v==="string"?(/^@./.test(v)?[v.slice(1)]:[]):Array.isArray(v)?v.flatMap(asstRefsOf):v&&typeof v==="object"?Object.values(v).flatMap(asstRefsOf):[];
function asstRefsPut(v,made){
  if(typeof v==="string")return/^@./.test(v)&&made.has(v.slice(1))?made.get(v.slice(1)):v;
  if(Array.isArray(v))return v.map(x=>asstRefsPut(x,made));
  return v&&typeof v==="object"?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,asstRefsPut(x,made)])):v;
}
// Что покажет запись плана: заголовок, строки «было → станет», что будет с правилом
function asstRuleView(e,all){
  const[lNew,lOld]=ASST_TABLE[e.table]||[e.table,e.table],name=e.body.name||e.read?.name||e.ref||"—";
  const v={name:`${i18n(e.op==="create"?lNew:lOld)} «${name}»`,rows:[],note:"",warn:""};
  if(e.op==="update"&&!e.read)return{...v,warn:e.readWhy};
  if(e.table==="scenarios"){
    const after=ruleContentNode(asstWriteBody(e,all,asstDay(new Date().toISOString())),e.id||"new");
    const before=e.op==="create"?{name:"",on:false,watch:false,repeat:"skip",start:after.start,run:{mode:after.run.mode,modes:[]},menu:false,rate:after.rate,within:0,sched:null,when:[],cond:[],then:[],owner:after.owner,purpose:"",server:after.server,runAs:after.runAs}:ruleContentNode(e.read,e.id);
    v.rows=ruleDiffOf(before,after,e.op==="create").filter(x=>x.label!==i18n("Создание")&&!(e.op==="create"&&x.label===i18n("Состояние"))).map(x=>({label:x.label,from:x.fromT,to:x.toT,gone:e.op==="update"&&x.toT==="—"}));
    if(e.op==="create"){
      v.summary=ruleSummary(after);
      v.note=i18n(after.on?"Консоль создаст правило в состоянии «Только журнал». Включает его пользователь":"Консоль создаст правило выключенным. Включает его пользователь");
    }else{
      v.note=i18n("Консоль применяет изменение сразу, без режима «Только журнал». Сравнить, что было и что будет");
      if(!v.rows.length)v.note=i18n("Изменений нет");
      if(v.rows.some(x=>x.gone))v.warn=i18n("Консоль уберёт из правила отмеченное");
    }
  }else{
    const sc=e.body;
    try{v.summary=schText(schNode({id:"",...sc}))}catch(x){}
  }
  return v;
}
// Новые расписания плана видны его правилам: на время показа — в списке, под именем «@ref»
function asstRulesViews(rows){
  const tmp=rows.filter(e=>e.table==="schedules"&&e.op==="create"&&e.ref).flatMap(e=>{try{return[schNode({id:"@"+e.ref,...e.body})]}catch(x){return[]}});
  SCHEDS.push(...tmp);
  try{rows.forEach(e=>{e.view=asstRuleView(e,rows)})}finally{tmp.forEach(n=>SCHEDS.splice(SCHEDS.indexOf(n),1))}
}
async function asstRulesLoad(a,m){
  // План уже уточняют: старое чтение его не вернёт
  const turn=a.abort;
  a.line=i18n("читаю, что есть сейчас…");asstRender();
  const rows=await Promise.all(m.rules.map(e=>e.op!=="update"?{...e}:e.table!=="scenarios"?{...e,read:null,readWhy:i18n(ASST_ONLY_NEW)}
    :API.get(`/rules/${e.id}`).then(read=>({...e,read}),x=>({...e,read:null,readWhy:problemText(x)}))));
  if(a.abort!==turn)return;
  asstRulesViews(rows);
  a.plan={...m,rules:rows};a.line="";asstRender();
}
function asstRulesHtml(p){
  return`${p.summary?`<div class="asst-chg" id="asstModelWords">${i18n("Слова модели")}: ${escHtml(p.summary)}</div>`:""}${p.rules.map(e=>{const v=e.view;return`<div class="asst-dev" data-asst-rule="${escHtml(e.op)}">${escHtml(v.name)}</div>
    ${v.summary?`<div class="asst-chg">${escHtml(v.summary)}</div>`:""}
    ${v.rows.map(x=>`<div class="asst-chg ${x.gone?"bad":""}" ${x.gone?`data-asst-gone="1"`:""}>${escHtml(x.label)}: ${x.from==="—"?"":`${escHtml(x.from)} → `}${x.gone?i18n("выпадает"):escHtml(x.to)}</div>`).join("")}
    ${v.warn?`<div class="asst-chg bad">${escHtml(v.warn)}</div>`:""}
    ${v.note?`<div class="asst-note">${escHtml(v.note)}</div>`:""}`}).join("")}`;
}
// Записи по порядку. Отказ стоит за своей строкой: записанное остаётся, зависящее от незаписанного не идёт, ничего не пропущено молча
async function asstRulesApply(a,p){
  if(a.saving)return;
  a.saving=true;asstRender();
  const made=new Map(),rows=[];
  // Момент записи — по часам сервера. Ответа нет — по своим: запись важнее пометки
  const day=await API.get("/me").then(me=>asstDay(me.serverTime),()=>asstDay(new Date().toISOString()));
  for(const e of p.rules){
    const name=e.view.name;
    const lost=asstRefsOf(e.body).find(r=>!made.has(r));
    if(lost){rows.push({name,ok:false,why:`${i18n("не записано: не создано")} «${lost}»`});continue}
    if(e.op==="update"&&!e.read){rows.push({name,ok:false,why:e.readWhy});continue}
    try{
      const body=asstRefsPut(asstWriteBody(e,p.rules,day),made),door=ASST_DOOR[e.table];
      const res=await(e.op==="create"?API.post(door,body):API.put(`/rules/${e.id}`,body,e.read.version));
      if(e.ref)made.set(e.ref,res.id);
      rows.push({name,ok:true,note:e.op==="create"&&e.table!=="schedules"?i18n(body.enabled&&e.table==="scenarios"?"заведено: «Только журнал»":"заведено выключенным"):""});
    }catch(x){rows.push({name,ok:false,why:x?.problem?.params?.issue?.code?`${problemText(x)}: ${x.problem.params.issue.code}`:problemText(x)})}
  }
  a.saving=false;
  a.log=a.log.concat(asstLiveItems({plan:a.plan}));
  a.plan=null;a.result={rows,again:rows.some(x=>!x.ok),undo:null};
  a.unread=!asstSeen(a);
  asstSave();
  asstRender();
}
function asstSetHtml(el,html){if(el&&el._h!==html){el.innerHTML=html;el._h=html}}
function asstHeadHtml(a){
  const other=asstChats.some(c=>c!==a&&c.unread&&!c.busy);
  return`<div class="asst-title" id="asstTitle" data-tip="${escHtml(a.title)}">${escHtml(asstHist?i18n("История разговоров"):a.title||i18n("Новый разговор"))}</div>
    <div class="asst-var" role="group" aria-label="${i18n("Положение панели")}">
      <button type="button" id="asstVarAuto" aria-pressed="${asstVariant==="auto"}" data-tip="${i18n("Консоль сама ставит панель рядом или поверх. Нажатие вне панели закрывает её")}" ${onEv("click",["asstVariantSet","auto"])}>${i18n("Авто")}</button>
      <button type="button" id="asstVarSide" aria-pressed="${asstVariant==="side"}" data-tip="${i18n("Панель сужает рабочую область")}" ${onEv("click",["asstVariantSet","side"])}>${i18n("Рядом")}</button>
      <button type="button" id="asstVarOver" aria-pressed="${asstVariant==="over"}" data-tip="${i18n("Панель находится поверх рабочей области")}" ${onEv("click",["asstVariantSet","over"])}>${i18n("Поверх")}</button>
    </div>
    <button type="button" class="asst-ib" id="asstHistBtn" aria-pressed="${asstHist}" aria-label="${i18n("История разговоров")}" data-tip="${i18n("История разговоров")}" ${onEv("click",["asstHistToggle"])}>${lu("clock")}${other?`<i class="asst-dot"></i>`:""}</button>
    <button type="button" class="asst-ib" id="asstNew" aria-label="${i18n("Новый разговор")}" data-tip="${i18n("Новый разговор")}" ${onEv("click",["asstNewPress"])}>${lu("plus")}</button>
    <button type="button" class="asst-ib" id="asstCloseBtn" aria-label="${i18n("Закрыть")}" data-tip="${i18n("Закрыть. Разговор и ход не остановятся")}" ${onEv("click",["asstClose"])}>${lu("x")}</button>`;
}
function asstHistHtml(a){
  const rows=asstChats.filter(c=>c.log.length||c===a||c.text.trim()||c.files.length);
  return rows.map(c=>{const[cls,word]=asstState(c);
    return`<button type="button" class="asst-hrow ${c===a?"cur":""}" data-asst-chat="${escHtml(c.id)}" ${onEv("click",["asstSwitch",c.id])}><b>${escHtml(c.title||i18n("Новый разговор"))}</b><span class="asst-hmeta ${cls}">${cls==="ready"||cls==="wait"?`<i class="asst-dot"></i>`:""}${escHtml(word)}</span></button>`}).join("")+
    `<div class="asst-hnote">${i18n("Макет: этот браузер хранит историю. Консоль не сохраняет разговор со словом «пароль». Без этого слова консоль не может найти пароль в тексте. Не писать пароль сюда")}</div>`;
}
/* Учебные ссылки ответа (answer.learn, AssistLearnLink): только ID главы каталога и его версия. Консоль сверяет их со своим
   каталогом (Tour.catalog) и рисует карточку из него: название, цель, язык. Чужие поля, адреса, разметку и код из ответа
   не берёт и не исполняет; запуск — кнопкой человека (learnPlay), приход события ничего не открывает */
function asstLearnLinks(raw){
  if(!Array.isArray(raw))return null;
  const out=raw.filter(l=>l&&typeof l==="object"&&["catalog","topic","chapter"].every(k=>typeof l[k]==="string")).slice(0,3).map(l=>({catalog:l.catalog,topic:l.topic,chapter:l.chapter}));
  return out.length?out:null;
}
// ok — глава есть в каталоге этой версии; version — каталог другой версии; unknown — такой главы нет; nocat — обучения нет
function learnResolve(l){
  if(!learnShown())return{state:"nocat"};
  if(l.catalog!==window.Tour.catalog().version)return{state:"version"};
  const{tp,ch}=learnParse(l.chapter);
  return tp&&ch&&ch.stable&&tp.id===l.topic?{state:"ok",tp,ch}:{state:"unknown"};
}
function asstLearnHtml(links){
  const res=links.map(learnResolve),seen=new Set();
  const cards=res.filter(r=>r.state==="ok"&&!seen.has(r.ch.id)&&seen.add(r.ch.id)).map(({tp,ch})=>`<div class="asst-learn" data-learn="${escHtml(ch.id)}">
    <div class="asst-learn-t">${escHtml(i18n(ch.title))}</div><div class="sub">${escHtml(i18n(tp.title))}</div>
    <div class="asst-learn-goal">${escHtml(i18n(ch.why))}</div>
    <div class="sub">${i18n("на учебных данных")} · ${learnMins(ch.secs)}${(ch.lang||tp.lang||"ru")!==uiLang?` · ${i18n((ch.lang||tp.lang||"ru")==="ru"?"показ на русском языке":"показ на другом языке")}`:""}</div>
    <button type="button" class="btn s pri" ${onEv("click",["learnPlay",tp.id,ch.id])}>${lu("play")}${i18n("Открыть учебный пример")}</button></div>`);
  const word={nocat:"Ассистент предложил учебный пример. В этой консоли нет раздела «Обучение», поэтому показа нет.",
    version:"Ассистент сослался на другую версию учебного каталога. Консоль не запустила пример: глава могла измениться. Выбрать главу в каталоге этой консоли.",
    unknown:"Такой главы нет в учебном каталоге этой консоли. Консоль не запустила пример. Выбрать главу в каталоге."};
  const notes=[...new Set(res.map(r=>r.state).filter(s=>s!=="ok"))].map(st=>`<div class="asst-line" data-learn-state="${st}"><span>${i18n(word[st])}</span>${st==="nocat"?"":`<button type="button" class="btn s" ${onEv("click",["learnLink","home"])}>${i18n("Открыть каталог")}</button>`}</div>`);
  return`<div id="asstLearn">${cards.join("")}${notes.join("")}</div>`;
}
function asstThreadHtml(a,mode){
  const empty=!a.log.length&&!a.busy&&!a.err&&!a.answer&&!a.ask;
  return[
    asstSvcHtml(a,mode),
    // Учебный режим: отвечает встроенная заглушка, внешней службы нет (asstServiceUrlOf) — сказать об этом прямо
    window.Tour?.demo?`<div class="asst-svc" id="asstLearnNote" data-asst-mode="learn">${i18n("Учебный пример: отвечает заглушка, а не живая модель. Заглушка всегда отвечает одинаково. Ответ живой модели нужно проверять.")}</div>`:"",
    empty?`<div class="asst-empty" id="asstEmpty"><div>${i18n("Задать вопрос о системе или попросить изменить настройку. Без «Применить» консоль ничего не записывает. Панель можно закрыть, ход не остановится")}</div>${
      ["сколько камер без связи","выключи запись на камере Главный вход","покажи камеры без детектора движения"].map(t=>`<button type="button" class="btn s" ${onEv("click",["asstExample",t])}>${escHtml(i18n(t))}</button>`).join("")}</div>`:"",
    a.log.map(asstItemHtml).join(""),
    // Строка хода; пока ход идёт — со значком в начале
    a.line||a.busy?`<div class="asst-line" id="asstLine">${a.busy?`<i class="dev-spin" role="status" aria-label="${i18n("Ассистент отвечает")}"></i>`:""}<span>${escHtml(a.line)}</span></div>`:"",
    a.ask?`<div class="asst-who">${i18n("Ассистент")}</div><div class="asst-msg" id="asstAsk">${escHtml(a.ask)}</div>`:"",
    // Ответ модели, а не данные системы: в замере Пилота бывают уверенно неверные числа
    a.answer?`<div class="asst-who" id="asstAnswerNote">${i18n("Ассистент · проверить по разделу")}</div><div class="asst-msg asst-answer" id="asstAnswer">${escHtml(a.answer)}</div>`:"",
    a.answer&&a.learn?.length?asstLearnHtml(a.learn):"",
    a.found?asstFoundHtml(a.found):"",
    a.refused?`<div class="asst-msg err" id="asstRefused">${escHtml(a.refused)}</div>`:"",
    a.err?`<div class="asst-msg err" id="asstErr">${escHtml(a.err)}</div>`:"",
    // Модель не ответила: готовые главы и поиск работают без неё
    (a.err||a.down)&&!a.busy&&learnShown()?`<div class="asst-line" id="asstLearnAlt"><span>${i18n("Готовые учебные главы работают без ассистента: раздел «Обучение» и поиск в шапке.")}</span><button type="button" class="btn s" ${onEv("click",["learnLink","home"])}>${i18n("Открыть «Обучение»")}</button></div>`:"",
    a.info?`<div class="asst-line" id="asstInfo">${escHtml(a.info)}</div>`:"",
    a.plan?`<div>${a.plan.rules?asstRulesHtml(a.plan):a.plan.export?asstExportHtml(a.plan):asstPlanHtml(a.plan)+asstPlanTreeNote(a)}</div>`:"",
    a.result?`<div>${asstResultHtml(a.result)}</div>`:""
  ].join("");
}
function asstActsHtml(a,mode){
  return[
    a.secrets.map((v,i)=>`<div class="asst-sec"><input type="password" id="asstSec${i}" autocomplete="off" aria-label="${i18n("Секрет")} № ${i+1}" placeholder="${i18n("Секрет")} № ${i+1}" value="${escHtml(v)}" ${onEv("input",["asstSecret",i,onEv.value])}></div>`).join(""),
    `<div class="asst-act">`,
    asstMicBtnHtml(a),
    `<button type="button" class="asst-ib" id="asstFilePress" aria-label="${i18n("Приложить файл")}" data-tip="${i18n("Приложить файл. Файлы можно также перетащить на панель")}" ${onEv("click",["asstFilePress"])}>${lu("paperclip")}</button>`,
    a.plan||mode==="on"?"":`<button type="button" class="btn s" data-tip="${i18n("Вводить пароль только сюда, не в текст просьбы")}" ${onEv("click",["asstSecretAdd"])}>＋ ${i18n("Секрет")}</button>`,
    `<span class="asst-gap"></span>`,
    a.busy&&a.live?`<button type="button" class="btn s" id="asstCancel" ${onEv("click",["asstCancel"])}>${i18n("Отменить ход")}</button>`:"",
    a.down&&!a.busy?`<button type="button" class="btn s" id="asstToStub" ${onEv("click",["asstToStub"])}>${i18n("Работать с заглушкой")}</button>`:"",
    a.found&&!a.busy&&!asstPickShown(a.found)?`<button type="button" class="btn s" id="asstFoundOpen" ${onEv("click",["asstFoundOpen"])}>${i18n("Показать в дереве")}</button>`:"",
    a.found&&!a.busy?`<button type="button" class="btn s" id="asstFoundPick" ${asstFoundCount(a.found)?"":"disabled"} ${onEv("click",["asstFoundPick"])}>${i18n("Выбрать всё")}</button>`:"",
    (a.result?.again||a.interrupted&&a.last)&&!a.busy?`<button type="button" class="btn s" id="asstAgain" ${onEv("click",["asstAgain"])}>${i18n("Спросить заново")}</button>`:"",
    a.plan?.export?`<button type="button" class="btn s" id="asstDecline" ${onEv("click",["asstDecline"])}>${i18n("Отказаться")}</button><button type="button" class="btn s" id="asstSend" ${onEv("click",["asstSendText"])}>${i18n("Уточнить")}</button>${expShown()?`<button type="button" class="btn s pri" id="asstExportOpen" ${onEv("click",["asstExportOpen"])}>${i18n("Открыть выгрузку")}</button>`:""}`
    :a.plan?.items?`${asstPickShown(a.plan)?"":`<button type="button" class="btn s" id="asstPlanOpen" ${onEv("click",["asstPlanOpen"])}>${i18n("Открыть в дереве")}</button>`}<button type="button" class="btn s pri" id="asstSend" ${onEv("click",["asstSendText"])}>${i18n("Уточнить")}</button>`
    :a.plan?`<button type="button" class="btn s" id="asstDecline" ${onEv("click",["asstDecline"])}>${i18n("Отказаться")}</button><button type="button" class="btn s" id="asstSend" ${a.saving?"disabled":""} ${onEv("click",["asstSendText"])}>${i18n("Уточнить")}</button><button type="button" class="btn s pri" id="asstApply" ${a.saving?"disabled":""} ${onEv("click",["asstApply"])}>${i18n("Применить")}</button>`
      :`<button type="button" class="btn s pri" id="asstSend" ${a.busy?"disabled":""} ${onEv("click",["asstSendText"])}>${i18n("Отправить")}</button>`,
    `</div>`
  ].join("");
}
// Панель ассистента: заголовок, лента, поле ввода. Строки хода приходят и пока человек печатает или читает выше:
// поле не перерисовывается, лента не прыгает, ответ не забирает курсор из карточки или строки поиска
function asstRender(){
  asstHeadSync();
  const dock=document.getElementById("asstDock"),block=document.getElementById("asstBlock");if(!dock||!block)return;
  dock.hidden=!asstDockOpen;
  document.body.classList.toggle("asst-open",asstDockOpen);
  const a=asst;
  // Панель не показывает разговор, который слушает микрофон: микрофон не работает незаметно
  if(asstMic&&!asstMic.stopping&&(!asstDockOpen||asstHist||a!==asstMic.chat))asstMicStop();
  if(!asstDockOpen||!a){asstLayout();return}
  const act=document.activeElement,keep=act?.id;
  asstSetHtml(document.getElementById("asstHead"),asstHeadHtml(a));
  asstLayout();
  const foot=document.getElementById("asstFoot"),mode=asstMode(a);
  foot.hidden=asstHist;
  if(asstHist){asstSetHtml(block,asstHistHtml(a));asstFocusBack(act,keep);return}
  if(!a.busy&&a.unread){a.unread=false;asstHeadSync();asstSave()}
  const atEnd=block.scrollHeight-block.scrollTop-block.clientHeight<40,top=block.scrollTop;
  asstSetHtml(block,asstThreadHtml(a,mode));
  block.scrollTop=asstScrollEnd||atEnd?block.scrollHeight:top;
  asstScrollEnd=false;
  asstSetHtml(document.getElementById("asstActs"),asstActsHtml(a,mode));
  asstSetHtml(document.getElementById("asstFiles"),asstFilesHtml(a));
  const ta=document.getElementById("asstText"),word=i18n(asstMicOn(a)?"Говорите…":a.plan?"Уточнить":a.ask?"Ваш ответ":"Просьба");
  if(ta.value!==a.text)ta.value=a.text;
  ta.placeholder=word;ta.setAttribute("aria-label",word);
  const code=document.getElementById("asstCode");
  if(code)code.value=a.codeDraft;
  asstFocusBack(act,keep);
}
// Отрисовка заменила элемент с фокусом: фокус возвращается на такой же или в поле панели. Чужой фокус она не трогает:
// ход другого разговора не уводит курсор из поля пароля, строки поиска или дерева
function asstFocusBack(act,keep){
  if(!act||act===document.body||act.isConnected)return;
  const e=keep&&document.getElementById(keep);
  e?.focus();
  if(document.activeElement===e&&e?.tagName==="INPUT")e.setSelectionRange(e.value.length,e.value.length);
  if(document.activeElement!==e)document.getElementById(asstHist?"asstHistBtn":"asstText")?.focus();
}
function asstKey(e){
  if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();asstSendText()}
}
function asstInput(v){if(asst){asst.text=v;asstMicDrop()}}
function asstSendText(){if(asst)asst.text.trim()?asstSend(null,asst.text):toast("Напишите просьбу")}
function asstSecret(i,v){if(asst)asst.secrets[i]=v}
function asstSecretAdd(){if(asst){asst.secrets.push("");asstRender()}}
function asstEvent(a,m){
  // Окно обслуживания устарело (контракт 0.4.0): окно — это режим. Консоль окон не заводит; расписания, нужные только окну, тоже
  if(m.type==="plan"&&m.rules?.some(e=>e.table==="windows")){
    const refs=new Set(m.rules.filter(e=>e.table==="windows").flatMap(e=>asstRefsOf(e.body))),byRule=new Set(m.rules.filter(e=>e.table==="scenarios").flatMap(e=>asstRefsOf(e.body)));
    const keep=m.rules.filter(e=>e.table!=="windows"&&!(e.table==="schedules"&&e.op==="create"&&refs.has(e.ref)&&!byRule.has(e.ref)));
    m=keep.length?{...m,rules:keep}:{type:"refused",text:i18n("Консоль не заводит окна обслуживания. Окно стало режимом. Создать режим на странице «Режимы».")};
  }
  if(m.type==="progress")a.line=m.text;
  // Тип хода служба держит в себе: в событиях его нет, лишнее поле (мост Пилота шлёт kind в progress) форма пропускает
  if("context" in m){a.context=m.context;a.ctxLive=a.live}
  if(m.type==="question")a.ask=m.text;
  if(m.type==="answer"){a.answer=m.text;a.learn=asstLearnLinks(m.learn)}
  if(m.type==="found"){a.found=m;if(asstSeen(a))asstFoundToTree(m)}
  if(m.type==="refused")a.refused=m.text;
  if(m.type==="error"){
    if(a.live)asstServiceError(a,m);
    else a.err=problemText(m.code);
  }
  if(m.type==="plan"){
    if(m.rules?.length){asstRulesLoad(a,m);return}
    a.plan=m;
    if(m.export){asstRender();if(expShown()&&asstSeen(a))asstToExport(m.export);return}
    if(m.items?.length&&asstSeen(a)&&!asstDraftEdits()){asstPlanToTree(a,m);return}
  }
  asstRender();
}
// again — повтор прежней просьбы без context, said — новая реплика разговора
function asstSend(again,said){
  const a=asst;if(!a||a.busy||a.saving)return;
  const text=(again||said||"").trim();
  if(!text){toast("Напишите просьбу");return}
  asstMicDrop();
  const live=asstMode(a)==="on";
  if(live&&(a.secrets.some(Boolean)||ASST_PASS.test(text)||ASST_PASS.test(a.ask))){asstHoldSecret(a);return}
  const body={text};
  // Поля типа нет: что за реплика — вопрос, правка, правило, — решает тот, кто отвечает, по каждой реплике. Раздел не решает
  // Контекст заглушки службе не годится, контекст службы — заглушке: код могли ввести в другом разговоре
  if(a.context&&a.ctxLive!==live)a.context=null;
  if(a.context&&!again)body.context=a.context;
  if(a.secrets.some(Boolean))body.secrets=a.secrets;
  // Прошлый ход уходит в ленту, а не пропадает. Уточнение плана: прежний план снят сразу и не вернётся, что бы ни ответила модель
  if(a.secrets.some(Boolean)||ASST_PASS.test(text)||ASST_PASS.test(a.ask)||!again&&a.files.some(f=>ASST_PASS.test(f.name)))a.noStore=true;
  // Имена файлов — в ленте. Содержимое ассистенту не уходит: в контракте для него нет поля
  const files=again?[]:a.files;
  if(!again)a.files=[];
  a.log=a.log.concat(asstLiveItems(a),a.plan?[{k:"info",t:i18n("План снят")}]:[],[files.length?{u:text,files}:{u:text}],
    files.length?[{k:"info",t:i18n("Макет: ассистент видит только текст просьбы. Консоль не отправила ему файлы")}]:[]);
  if(!a.title)a.title=text;
  a.at=Date.now();a.unread=false;a.interrupted=false;
  if(a.plan?.items)asstPlanDrop(a.plan);
  asstScrollEnd=true;
  Object.assign(a,{last:text,text:"",busy:true,line:i18n("думаю…"),ask:"",answer:"",learn:null,found:null,refused:"",err:"",plan:null,planLost:[],result:null,abort:new AbortController(),live,down:false,info:""});
  asstRender();
  asstSave();
  (live?asstServiceTurn(a,body):API.stream("/assist/turns",body,m=>asstEvent(a,m),{ends:asstEnds,signal:a.abort.signal}))
    .catch(e=>{if(e?.name!=="AbortError"){if(live)asstServiceFail(a,e);else a.err=problemText(e)}})
    .then(()=>{
      a.busy=false;a.line="";
      // Панель закрыта или открыт другой разговор: ответ ждёт, кнопка в шапке говорит о нём
      a.unread=!asstSeen(a);
      asstSave();
      asstRender();
    });
}
function asstAgain(){asstSend(asst?.last)}
function asstDecline(){const a=asst;if(a){a.log=a.log.concat(asstLiveItems({plan:a.plan}));a.plan=null;asstSave();asstRender()}}
// «Применить» в панели — только у плана правил. План настройки применяется черновиком групповой карточки
function asstApply(){
  const a=asst,p=a?.plan;if(!p?.rules)return;
  asstRulesApply(a,p);
}
// План настройки — в дерево: отбор тегом, все объекты отмечены, групповая карточка заполнена значениями плана как
// правка человека. Версии плана уходят с «Применить»: чужая правка после плана — обычный отказ версии
const ASST_DRAFT={enabled:v=>["enabled",v?"on":"off"],recordMode:v=>["rec",v],preRecordSec:v=>["pre",String(v)],login:v=>["user",v],
  password:v=>["pass",v],archiveId:v=>["arch",v||"__none__"],res:v=>["res",v],fps:v=>["fps",String(v)]};
// Шаг плана — AssistPlanItem {uid, version, patch}: свойства patch.properties с полем карточки ложатся в черновик,
// остальное (свойство без поля карточки, поле записи вне properties) — в «Не перенесено»: у вида базы кодом поля, как в
// базе, у незнакомого — подписью схемы (asstFieldText)
function asstPlanDraft(p){
  const plan={},ver={},lost=new Map();
  p.items.forEach(x=>{
    ver[x.uid]=x.version;
    const{properties,...top}=x.patch||{};
    Object.keys(top).forEach(k=>lost.has("/"+k)||lost.set("/"+k,x.uid));
    Object.entries(properties||{}).forEach(([k,v])=>{
      const f=ASST_DRAFT[k],ptr="/properties/"+k.replace(/~/g,"~0").replace(/\//g,"~1");
      if(!f){lost.has(ptr)||lost.set(ptr,x.uid);return}
      const[dk,dv]=f(v);(plan[dk]||(plan[dk]={}))[x.uid]=dv;
    });
  });
  return{plan,ver,lost:[...lost].map(([ptr,uid])=>({ptr,uid}))};
}
function asstPlanToTree(a,p,fromLink){
  const ids=[...new Set(p.items.map(x=>x.uid))].slice(0,LIM.selectMax);
  const{plan,ver,lost}=asstPlanDraft(p);
  a.planLost=lost;
  // Переход в дерево — после записей: без них нечего отмечать
  asstPickSet({ids,total:ids.length,src:p,loaded:()=>{
    if(a.plan!==p)return;
    treeSel.clear();ids.forEach(id=>treeSel.add(id));
    selModeSet(true);bulkPeekSet(false);bulkFiltSet({kind:"",srv:"",model:""});
    // Черновик этого плана уже есть — с правками человека он остаётся
    if(bulkDraft.planOf!==p)bulkDraftSet({plan,planVer:ver,planOf:p});
    if(ids[0]){treeAnchorSet(ids[0]);ids.forEach(id=>find(id)&&expandTo(id))}
    tabSet(["rec","pre","arch"].some(k=>plan[k])&&bulkTabs(bulkFieldNodes()).some(([t])=>t==="rec")?"rec":"gen");
    aside();gear();
    // Записи дочитаны: подписи полей плана — по их видам
    asstRender();
    if(fromLink)hwFlashLanding();
  }});
  // Панель поверх закрыла бы карточку плана: она уходит, разговор и уточнение ждут в кнопке шапки
  if(asstDockOpen&&asstPos()==="over"){
    asstDockOpen=false;asstHist=false;
    toast(i18n("План находится в групповой карточке. Чтобы уточнить его, нажать «Ассистент»"));
  }
  asstRender();
}
// Человек закрыл тег или ушёл: «Открыть в дереве» возвращает отбор, выбор и черновик. Свои правки в черновике остаются
// План выгрузки: заказ уже в окне «Экспорт», запускает его человек оттуда — проверка, пароль, супервизор, «Экспорт»
function asstExportHtml(p){
  const e=p.export,per=e.periods?.[0],when=e.source==="live"?i18n("кадр сейчас"):e.at?tlDate(Date.parse(e.at)):per?`${tlDate(Date.parse(per.from))}–${tlClock(Date.parse(per.to))}`:"";
  return`${p.summary?`<div class="asst-sum">${escHtml(p.summary)}</div>`:""}<div class="asst-dev" data-asst-exp="${e.cameras.length}">${i18n("Камер")}: ${e.cameras.length}</div>
    <div class="asst-chg">${escHtml(i18n(e.mode==="frame"?"Кадр":"Видео"))}${when?` · ${escHtml(when)}`:""} · ${escHtml(String(e.format).toUpperCase())}</div>
    <div class="asst-note">${i18n(expShown()?"Заказ открыт в разделе «Экспорт». Проверить его, ввести пароль, если нужно, и нажать «Экспорт»":"В этой системе нет выгрузки")}</div>`;
}
// Форма перерисовывается ответом /exports/check: моргает то, что на экране после него (не дождались за 2 с — что есть)
function asstExportLanding(){
  let n=0;const t=setInterval(()=>{if(!can("checkExport")||expChk||++n>40){clearInterval(t);hwFlashLanding()}},50);
}
function asstExportOpen(){const a=asst;if(a?.plan?.export)asstToExport(a.plan.export)}
// Панель поверх закрыла бы форму: она уходит, разговор и уточнение ждут в кнопке шапки — как у плана настройки.
// Переход из панели — по ссылке: место, куда пришли (заголовок, вкладка, строка «Новая выгрузка»), моргает (правила интерфейса)
function asstToExport(body){
  expFromAssist(body);
  asstExportLanding();
  if(asstDockOpen&&asstPos()==="over"){
    asstDockOpen=false;asstHist=false;
    toast(i18n("Заказ находится в разделе «Экспорт». Чтобы уточнить его, нажать «Ассистент»"));
    asstRender();
  }
}
function asstPlanOpen(){
  const a=asst,p=a?.plan;if(!p?.items)return;
  if(!asstDraftEdits()||bulkDraft.planOf===p){asstPlanToTree(a,p,true);return}
  askConfirm("Заменить черновик карточки?",i18n("В групповой карточке есть изменения, которые вы не применили. План ассистента заменит их."),"",i18n("Заменить"),()=>asstPlanToTree(a,p,true));
}
// В групповой карточке есть правки человека, а не только значения плана
function asstDraftEdits(){return Object.keys(bulkDraft).some(k=>!["plan","planVer","planOf"].includes(k))}
// План применён черновиком карточки: в панели его больше нет, итог — в очереди операций
function asstPlanDone(p){
  const a=asstChats.find(c=>c.plan===p);if(!a)return;
  a.log=a.log.concat(asstLiveItems({plan:p}));
  a.plan=null;a.planLost=[];a.info=i18n("План применён через карточку. Ход и итог есть в очереди операций");
  asstSave();
  asstRender();
}
// Уточнение снимает план: слой плана в черновике уходит вместе с ним, правки человека остаются
function asstPlanDrop(p){
  if(bulkDraft.planOf===p){delete bulkDraft.plan;delete bulkDraft.planVer;delete bulkDraft.planOf;if(app==="hw")gear()}
}
function bulkBusyGuard(){
  if(bq&&!bq.finished){toast("Групповая операция ещё не закончена. Подождать её конца");return true}
  const busy=busyIds();
  if(bulkScopeNodes().some(n=>busy.has(n.id)||pendingDelHas(n.id))){toast("В выборке есть объекты, над которыми консоль выполняет операцию или которые консоль удалит после отсчёта");return true}
  return false;
}
// План по выборке дерева; «Применить к другим» для устройств без галочек
// передаёт свои шаги, объекты и что делать по кнопкам.
function bulkShowPlan(chIn,nodesIn,applyJs,backJs){
  const ch=chIn||bulkChanges(),nodes=nodesIn||bulkScopeNodes();
  if(!ch.length){toast("Нечего применять");return}
  if(chIn?(bq&&!bq.finished&&(toast("Групповая операция ещё не закончена. Подождать её конца"),true)):bulkBusyGuard())return;
  const st=bulkStats(nodes);
  const excluded=new Set(st.offline.map(n=>n.id));
  let total=0,skip=0;
  const rows=ch.map((c,i)=>{
    const live=c.ops.filter(o=>!excluded.has(o.n.id)&&!o.skip);
    total+=live.length;skip+=c.ops.length-live.length;
    const servers=[...new Set(live.map(o=>serverNameOf(o.n)))];
    return`<tr><td class="bk-num">${i+1}</td><td>${escHtml(i18n(c.label))}</td><td class="bk-num">${live.length}${c.ops.length!==live.length?` <span class="bk-mixed">/ ${c.ops.length}</span>`:""}</td><td>${servers.map(escHtml).join(", ")||"—"}</td><td class="bk-note">${escHtml(c.note)}</td></tr>`;
  }).join("");
  const secs=Math.max(1,Math.round(total*0.25));
  const warn=[];
  if(excluded.size)warn.push(`${excluded.size} ${i18n(plural(excluded.size,"объект|объекта|объектов"))} ${i18n("на сервере без связи. Консоль убрала их из плана")}`);
  if(skip-excluded.size>0)warn.push(`${i18n("пропущено операций")}: ${skip-excluded.size} (${i18n("причины в отчёте")})`);
  if(ch.some(c=>c.key==="arch"))warn.push(i18n("смена архива: новые записи будут идти в выбранное хранилище, старые останутся в старом. Камеры другого сервера нельзя привязать к хранилищу сервера"));
  openBulkModal(`${i18n("План")}: ${nodes.length} ${i18n(plural(nodes.length,"объект|объекта|объектов"))}, ${ch.length} ${i18n(plural(ch.length,"шаг|шага|шагов"))}, ≈ ${secs} ${i18n("с")}`,
    `<table class="bk-table"><thead><tr><th>#</th><th>${i18n("Шаг")}</th><th>${i18n("Объектов")}</th><th>${i18n("Сервер")}</th><th>${i18n("Что ещё произойдёт")}</th></tr></thead><tbody>${rows}</tbody></table>
     ${warn.map(w=>`<div class="nt bk-warn">${lu("triangle-alert")} ${w}</div>`).join("")}
     <p class="sub" style="margin:10px 0 0">${i18n("Консоль применяет параметры к каждому объекту отдельно и выполняет шаги по порядку. Итог по каждому объекту есть в отчёте.")}</p>`,
    `<button type="button" class="btn" ${onEv("click",backJs||["closeBulkModal"])}>${i18n("Назад")}</button><button type="button" class="btn pri" ${onEv("click",applyJs||[["closeBulkModal"],["bulkApply"]])} ${total?"":"disabled"}>${i18n("Применить")} (${total})</button>`,"bbox-wide");
}
let bq=null,bqTimer=null;
function bqTimerSet(v){return bqTimer=v}
function bqSet(v){return bq=v}
function bulkApply(opts){
  const ch=bulkChanges();
  if(!ch.length){toast("Нечего применять");return}
  if(bulkBusyGuard())return;
  // Версии плана ассистента: объект, изменённый после плана, — обычный отказ версии
  const p=bulkDraft.planOf;
  bulkRun(ch,Object.assign({},opts,bulkDraft.planVer?{ver:bulkDraft.planVer}:{}));
  bulkDraftSet({});
  if(p)asstPlanDone(p);
  gear();
}
// Шаги очереди (замыкания run) → шаги операции на сервере. Шаги прогоняются по
// порядку на объектах кэша: что поменял каждый, то и уходит (поля, папки или
// новый дочерний объект); затем кэш возвращается к «до» — итог придёт с сервера.
// null — какой-то шаг так не выразить; {noop:true} — шаг ничего не меняет (имя уже по шаблону,
// видео уже такое): на сервер не уходит, в очереди сразу выполнен — как в очереди браузера; {noop:true,refused} — сервер
// поле не меняет (canWrite, схема вида): на сервер не уходит, в очереди сразу отказ с причиной
function opsToItems(ops){
  const snaps=new Map(),folderItems=new Map(flatFolders().map(f=>[f.id,[...(f.items||[])]]));
  const items=[];
  try{
    for(const o of ops){
      const n=o.n;if(!isApiTarget(n))return null;
      if(o.api){items.push(o.api.set&&!Object.keys(o.api.set).length?{noop:true}:{targetId:n.id,...o.api});continue}
      if(!snaps.has(n.id))snaps.set(n.id,[n,cardClone(n)]);
      const before=cardClone(n),fBefore=cardFolders(n.id);
      o.run();
      const set={};
      for(const k of new Set([...Object.keys(n),...Object.keys(before)])){
        if(k==="devices"||k.startsWith("_")||CARD_SKIP.has(k)||JSON.stringify(n[k])===JSON.stringify(before[k]))continue;
        const one=isApiDevice(n)?keyToApi(n,k,n[k]):hwKeyToApi(n,k,n[k]);if(!one)return null;
        Object.assign(set,one);
      }
      // Что у записи не правится, в операцию не идёт: выборка смешанная, запись остаётся как есть
      const asked=Object.keys(set);
      if(isApiDevice(n))asked.forEach(k=>{if(!canWrite(n,k))delete set[k]});
      // Схема вида без поля: opItem его не отправит
      {const kind=nodeKind(n);if(kind&&KINDS.has(kind))Object.keys(set).forEach(k=>{if(k!=="name"&&k!=="folderIds"&&!kindHasProp(kind,k))delete set[k]})}
      const was=new Set((before.devices||[]).map(x=>x.id)),made=(n.devices||[]).filter(x=>!was.has(x.id));
      const fNow=cardFolders(n.id),moved=JSON.stringify(fNow)!==JSON.stringify(fBefore);
      const kinds=[Object.keys(set).length>0,made.length>0,moved].filter(Boolean).length;
      // Все поля шага выброшены: сервер их не меняет. Это отказ, а не «значение уже такое»
      if(!kinds&&asked.length){items.push({noop:true,refused:asked.includes("name")&&renameWhy(n,"name")||"Сервер не меняет это поле у этого объекта."});continue}
      if(!kinds){items.push({noop:true});continue}
      if(kinds!==1||made.length>1)return null;
      items.push(made.length?{targetId:n.id,create:nodeCreate(made[0])}:moved?{targetId:n.id,folderIds:fNow}:{targetId:n.id,set});
    }
    return items;
  }finally{
    snaps.forEach(([n,s])=>cardRestoreNode(n,s));
    flatFolders().forEach(f=>{if(folderItems.has(f.id))f.items=folderItems.get(f.id)});
    treeMatchCache.clear();searchMatchCache.clear();
  }
}
function bulkRun(ch,opts,nodesIn){
  const nodes=nodesIn||bulkScopeNodes();
  // Группа правит полные записи: у строки камеры-кластера нет Device.version
  if(nodes.some(n=>n._row)){hwFullAll(nodes.filter(n=>n._row).map(n=>n.id)).then(()=>bulkRun(ch,opts,nodes)).catch(e=>toast(problemText(e)));return}
  const excluded=new Set(bulkStats(nodes).offline.map(n=>n.id));
  const steps=ch.map(c=>({label:c.label,ops:c.ops.map(o=>({...o,state:o.skip?"skip":excluded.has(o.n.id)?"excl":"wait",msg:o.skip||(excluded.has(o.n.id)?i18n("сервер без связи"):""),done:!!o.skip||excluded.has(o.n.id)}))}));
  const title=`${nodes.length} ${i18n(plural(nodes.length,"объект|объекта|объектов"))}`;
  // Выполняет сервер: одна операция, ход — в потоке; пропущенные и исключённые не уходят
  const live=steps.flatMap(s=>s.ops).filter(o=>!o.done);
  const all=live.length?opsToItems(live):null;
  const items=all&&all.filter(x=>!x.noop);
  if(all)live.forEach((o,i)=>{if(all[i].refused)o.refuse=i18n(all[i].refused)});
  // Есть отказы, а шагов операции нет: очередь без запроса, отказы — отказами (локально прогонять их нельзя)
  if(items&&!items.length&&all.some(x=>x.refused)){apiQueue(steps,title,opts||{},null,[],live);return}
  if(items&&items.length){
    const targets=[...new Set(items.map(opTarget))];
    const ver=opts?.ver||{};
    apiQueue(steps,title,opts||{},bump=>API.post("/operations",{idempotencyKey:opKey(),items:opItems(items),expectedVersions:Object.fromEntries(targets.map(x=>[x,bump?.[x]??ver[x]??hwVer.get(x)]))}),
      live.filter((o,i)=>!all[i].noop),live.filter((o,i)=>all[i].noop));
    return;
  }
  // Все шаги ничего не меняют — серверу нечего делать, очередь браузера их просто отметит
  startQueue(steps,title,opts);
}
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({asstAgain,asstApply,asstBack,asstCancel,asstClose,asstCodeApply,asstCodeForget,asstCodeInput,asstCodeKey,
  asstDecline,asstExample,asstExportOpen,asstFileDrop,asstFilePicked,asstFilePress,asstFoundOpen,asstFoundPick,
  asstHistToggle,asstInput,asstKey,asstMicPress,asstNewPress,asstPlanOpen,asstSecret,asstSecretAdd,asstSendText,
  asstSwitch,asstToggle,asstToStub,asstVariantSet,bulkApply,bulkShowPlan,promptAnswer,promptClosePress,
  promptPanelToggle,promptSoundToggle});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,i18n,lu,onEv,onListen,onReg,role,rule,searchMatchCache,selSet,tabSet,treeAnchorSet,treeMatchCache,treeSel,
  uiLang} from "./boot.js";
import {API,can,canWrite,handScreen,hwVer,kindHasProp,kindProps,KINDS,LIM,nodeKind,opItems,opTarget,pageMeta,
  propLabel,servers,sfEnumText,textOf} from "./data-kinds.js";
import {hwEnsure,hwFullAll,nodeCreate,problemText} from "./schema-forms.js";
import {flatFolders,licenses,rules} from "./system-model.js";
import {find,path,ruleContentNode,schNode} from "./automation-server.js";
import {CARD_SKIP,cardClone,cardFolders,cardRestoreNode} from "./drafts.js";
import {aside,askConfirm,clearTreeQ,escHtml,goClose,toast} from "./nav-toasts.js";
import {asstPick,asstPickSet,asstPickShown,fs,hwFlashLanding} from "./tree.js";
import {expandTo} from "./tree-nav.js";
import {renameWhy} from "./tree-menu.js";
import {learnMins,learnParse,learnShown} from "./learn.js";
import {gear,tabOpen} from "./card-tabs.js";
import {plural} from "./pager.js";
import {expChk,expFromAssist,expShown,tlClock,tlDate} from "./video.js";
import {ruleDiffOf,ruleSummary} from "./rules.js";
import {SCHEDS,schText} from "./schedules-modes.js";
import {accRoles,localStamp} from "./access-roles.js";
import {ws} from "./journal.js";
import {bulkPeekSet,busyIds,selModeSet} from "./shell.js";
import {bulkChanges,bulkDraft,bulkDraftSet,bulkFieldNodes,bulkFiltSet,bulkScopeNodes,bulkStats,bulkTabs,openBulkModal,
  serverNameOf} from "./bulk-ops.js";
import {apiQueue,hwKeyToApi,isApiDevice,isApiTarget,keyToApi,opKey,pendingDelHas,startQueue} from "./queue.js";
export {asst,ASST_CODE_KEY,ASST_DOOR,ASST_DRAFT,ASST_END,ASST_FILE_MAX,ASST_FILE_MB,ASST_FLY_MS,ASST_FORM_MIN,
  ASST_MIC_ERR,ASST_ONLY_NEW,ASST_PASS,ASST_STORE,ASST_TABLE,ASST_TOP,ASST_VAR_KEY,ASST_W_KEY,ASST_W_MAX,ASST_W_MIN,
  asstActionText,asstActsHtml,asstAgain,asstApply,asstBack,asstCancel,asstChats,asstChatsSet,asstClose,asstCodeApply,
  asstCoded,asstCodeDrop,asstCodeForget,asstCodeGet,asstCodeInput,asstCodeKey,asstCodeNow,asstCodeNowSet,asstCodeSave,
  asstCodeWanted,asstCodeWantedSet,asstDay,asstDecline,asstDockOpen,asstDown,asstDraftEdits,asstDropInit,asstEnds,
  asstEvent,asstExample,asstExportHtml,asstExportLanding,asstExportOpen,asstField,asstFieldText,asstFileAdd,
  asstFileDrop,asstFilePicked,asstFilePress,asstFilesHtml,asstFileSize,asstFly,asstFlyEnd,asstFlyFrom,asstFlyText,
  asstFocusBack,asstFoundCount,asstFoundHtml,asstFoundOpen,asstFoundPick,asstFoundToTree,asstFromSearch,asstGripInit,
  asstHeadHtml,asstHeadSync,asstHist,asstHistHtml,asstHistSet,asstHistToggle,asstHoldSecret,asstInput,asstItemHtml,
  asstKey,asstLayout,asstLearnHtml,asstLearnLinks,asstLiveItems,asstLiveWas,asstLoad,asstMic,asstMicBtnHtml,
  asstMicCtor,asstMicDrop,asstMicOn,asstMicPress,asstMicStart,asstMicStop,asstMode,asstModeChanged,asstModeSet,
  asstNewChat,asstNewPress,asstNewRule,asstOpen,asstOutside,asstPlanDone,asstPlanDraft,asstPlanDrop,asstPlanHtml,
  asstPlanOpen,asstPlanToTree,asstPlanTreeNote,asstPos,asstPreferred,asstRefsOf,asstRefsPut,asstRender,asstResultHtml,
  asstRulesApply,asstRulesHtml,asstRulesLoad,asstRulesViews,asstRuleView,asstSave,asstScrollEnd,asstSecret,
  asstSecretAdd,asstSeen,asstSend,asstSendText,asstSeq,asstServiceError,asstServiceFail,asstServiceTurn,
  asstServiceTurnSet,asstServiceUrl,asstServiceUrlOf,asstSet,asstSetHtml,asstState,asstSvcHtml,asstSwitch,
  asstThreadHtml,asstToExport,asstToggle,asstToStub,asstUnitKind,asstVal,asstValText,asstVariant,asstVariantSet,
  asstWhen,asstWhenAt,asstWidth,asstWidthClamp,asstWidthSet,asstWorld,asstWriteBody,bq,bqSet,bqTimer,bqTimerSet,
  bulkApply,bulkBusyGuard,bulkRun,bulkShowPlan,learnResolve,opsToItems,PROMPT,PROMPT_SOUND_KEY,PROMPT_WORD,
  promptAnswer,promptBeep,promptClock,promptClosedWord,promptClosePress,promptDrop,promptEvent,promptEventSet,
  promptGone,promptLeft,promptLeftText,promptNote,promptNow,promptPanel,promptPanelToggle,promptRefused,
  promptRoleName,promptRowHtml,promptRuleName,promptsDrop,promptsLoad,promptsMount,promptSoundToggle,promptsRender,
  promptText,promptTick,promptTicker,promptTitle,RULE_WRITE,RULE_WRITE_DEF};
