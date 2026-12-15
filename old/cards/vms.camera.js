// ── Карточка камеры (vms.camera/1, vms.ptz/1) ──
// Ручной экран «camera»: вкладки, карточка объекта, черновик и план, PTZ, маска приватности, надписи на кадре, «рыбий глаз»,
// периферия, доступ. Поток (vms.stream/1) вынесен в составе этой карточки (Р1, docs/split-plan.md, раздел 5): узла дерева
// у потока нет, его записи (streamRec) рисует карточка камеры (cvStreamColHtml), своего файла у него нет.
// Из ядра карточка берёт только имена tools/cards_api.json (долг — tools/cards.allow.json); ядро
// обращается к ней только через cardRegister в конце файла. Без этого файла камеру показывает форма по схеме.
// ── Вкладка «PTZ»: поворотное устройство камеры (пробел F38) ──
// Всё о повороте — на одной вкладке: управление (видео, джойстик, пресеты, туры), «Поворотное устройство»
// (включено ли, откуда идёт телеметрия), «Патрулирование и предустановки» (параметры драйвера), «Слежение Tag&Track Pro».
// В Axxon One PTZ — отдельный объект под камерой (Enable, Name, Camera); у Genetec, Avigilon и Milestone — настройки
// камеры. Консоль показывает его вкладкой камеры: администратор ищет поворот у камеры, а не в дереве.
// Включение и телеметрия — свойства профиля vms.ptz/1 1.1: ptzEnabled, ptzSource, ptzPort {unitId, port}, ptzProtocol,
// ptzAddress. Правка идёт черновиком карточки (n.xprops) и планом, как параметры драйвера. Скорость и чётность — у порта:
// они общие для всех поворотных устройств на одной линии RS-485.
const PTZ_PROPS=["ptzEnabled","ptzSource","ptzPort","ptzProtocol","ptzAddress"];
// Поле блока → свойство объекта; значение порта в списке — "uid|порт"
// Умолчания профиля: нет поля — так
const PTZ_DEF={ptzEnabled:true,ptzSource:"self",ptzAddress:1};
const PTZ_PROP_OF={on:"ptzEnabled",src:"ptzSource",port:"ptzPort",proto:"ptzProtocol",addr:"ptzAddress"};
const ptzPortKey=v=>v?.unitId?`${v.unitId}|${v.port}`:"";
function ptzPortVal(k){const i=String(k||"").indexOf("|");return i<0?null:{unitId:k.slice(0,i),port:k.slice(i+1)}}
function ptzDevFrom(v){return{on:v.ptzEnabled!==false,src:v.ptzSource||"self",port:ptzPortKey(v.ptzPort),proto:v.ptzProtocol||"",addr:v.ptzAddress??1}}
// Схема свойства PTZ у вида камеры: подсказки протокола и портов — examples сервера
function ptzSchema(n,f){return KINDS.get(nodeKind(n))?.schema?.properties?.[f]||{}}
function ptzProtoOpts(n,cur){const ex=ptzSchema(n,"ptzProtocol").examples||[];return[...(cur?[]:[["","Выбрать протокол"]]),...[...new Set([...ex,cur].filter(Boolean))].map(x=>[x,x])]}
// Сервер старше профиля 1.1 (полей нет) — блока «Поворотное устройство» нет: правку сервер не примет (правило 2)
function ptzDevOk(n){return!nodeFieldOff(n,"ptzEnabled")&&!!ptzSchema(n,"ptzEnabled").type}
// Значения блока: черновик карточки поверх значений сервера; нет поля — умолчание профиля
function ptzDevOf(n){return ptzDevFrom(drvVals(n))}
function ptzSrvOf(n){return ptzDevFrom(unitProps.get(n.id)||{})}
// Камера поворачивается: сама (ptz) или через телеметрию другого устройства
function ptzHas(n){const d=ptzDevOf(n);return!!n.ptz&&!nodeFieldOff(n,"ptz")||d.src==="port"&&!!d.port}
function ptzLive(n){return ptzHas(n)&&ptzDevOf(n).on&&can("putUnitPtz")}
// Порты телеметрии: каналы IP-серверов (RS-485 кодера) и COM-порты серверов. Имена портов — examples схемы
// (ptzPort.port); выбранный порт есть в списке, даже если его нет в подсказках
function ptzPorts(n,cur){
  const ex=n?ptzSchema(n,"ptzPort").properties?.port?.examples||[]:[],com=ex.filter(x=>/^COM/.test(x)),out=[];
  allNodes().forEach(x=>{
    if(handOf(x,"channel")){const o=ipsrvOwnerNode(x)||find(x.parentId||"")?.n;out.push([`${x.id}|RS-485`,`${o?.name?o.name+" · ":""}${x.name} (RS-485)`])}
    else if(handOf(x,"server"))(com.length?com:["COM1"]).forEach(c=>out.push([`${x.id}|${c}`,`${x.name} · ${c}`]));
  });
  if(cur&&!out.some(([v])=>v===cur))out.push([cur,ptzPortText(cur)]);
  return out;
}
function ptzPortText(k){
  if(!k)return"—";const i=k.indexOf("|"),u=find(k.slice(0,i))?.n,port=k.slice(i+1);
  if(!u)return port;const o=handOf(u,"channel")?ipsrvOwnerNode(u)||find(u.parentId||"")?.n:null;
  return handOf(u,"channel")?`${o?.name?o.name+" · ":""}${u.name} (${port})`:`${u.name} · ${port}`;
}
// Текст значения в строке плана
function ptzValText(f,v){
  if(f==="ptzEnabled")return i18n(v===false?"выключен":"включён");
  if(f==="ptzSource")return i18n(v==="port"?"Порт другого устройства":"Сама камера (ONVIF)");
  if(f==="ptzPort")return v?ptzPortText(ptzPortKey(v)):i18n("не выбран");
  if(f==="ptzAddress")return String(v??1);
  return v==null||v===""?"—":String(v);
}
function ptzSrcText(n){const d=ptzDevOf(n);return d.src==="port"?`${ptzPortText(d.port)} · ${d.proto||"—"} · ${i18n("адрес")} ${d.addr}`:i18n("Сама камера (ONVIF)")}
function camPtzHtml(n){
  const d=ptzDevOf(n),ed=csEditOn(n.id,"ptzdev");
  if(!ptzHas(n)&&!ed)return ptzEmptyHtml(n);
  let ctl="";
  if(ptzLive(n)&&n.ptz){
    const main=`<div class="card cv-main"><div class="ch cv-h"><span>${i18n("Управление")}</span>${bdg(n)}${ptzTestBtn(n)}</div>
      <div class="cb">${liveFrameHtml(n,cvSimHtml(n)+cvTourOvHtml(n)+cvOnVidHtml(n))}</div></div>`;
    const side=`<aside class="card cv-side" data-cv-side><div class="cv-side-in">${cvTourEdit?.id===n.id?"":cvPtzHtml(n)}${cvPresetsHtml(n)}</div></aside>`;
    ctl=`<div class="cv-cq"><div class="cv cv-has-ptz ${cvTourEdit?.id===n.id?"cv-editing":""}">${main}${side}</div></div>`;
  }else if(!d.on)ctl=`<div class="nt ptz-off">${lu("triangle-alert",14)}<span>${i18n("PTZ выключен. Оператор не может поворачивать камеру, туры и патрулирование не работают.")}</span></div>`;
  else if(!n.ptz)ctl=`<div class="nt">${i18n("Управление появится, когда сервер применит подключение поворотного устройства.")}</div>`;
  return ctl+(ptzDevOk(n)?ptzDevCardHtml(n):"");
}
function ptzEmptyHtml(n){
  if(!ptzDevOk(n))return`<div class="card ptz-empty"><div class="ch">${i18n("Поворотное устройство")}</div><div class="cb"><p>${i18n("Камера не сообщает, что умеет поворачиваться.")}</p></div></div>`;
  return`<div class="card ptz-empty" data-sec="ptzdev"><div class="ch">${i18n("Поворотное устройство")}</div><div class="cb">
    <p>${i18n("Камера не сообщает, что умеет поворачиваться.")}</p>
    <p class="sub">${i18n("Если поворотом управляет другое устройство (порт RS-485 IP-сервера или COM-порт сервера), подключить его здесь.")}</p>
    <button type="button" class="btn s" ${onEv("click",["ptzConnect",`${n.id}`])}>${lu("plus",14)}${i18n("Подключить поворотное устройство")}</button></div></div>`;
}
function ptzDevCardHtml(n){
  const d=ptzDevOf(n),ed=csEditOn(n.id,"ptzdev"),w=ptzSrvOf(n),chg=f=>w[f]!==d[f];
  let body;
  if(!ed){
    body=`<div class="cs-state">${i18n("Сейчас")} <b>${i18n(d.on?"включено":"выключено")}</b>${chg("on")?`<span class="cs-chg">${i18n("изменено")}</span>`:""}</div>`+
      csDl([["Телеметрия",escHtml(ptzSrcText(n)),chg("src")||chg("port")||chg("proto")||chg("addr")]])+
      "";
  }else{
    const sw=`<div class="ptz-sw">${accSw(d.on,["ptzSet",`${n.id}`,"on",!d.on],false,i18n("Включить"))}<span>${i18n("Включить")}</span></div>`;
    const rb=(v,l)=>`<label class="ptz-rb"><input type="radio" name="ptz-src" value="${v}" ${d.src===v?"checked":""} ${onEv("change",["ptzSet",`${n.id}`,"src",v])}>${i18n(l)}</label>`;
    const srcs=`<div class="ptz-fld"><label>${i18n("Телеметрия")}</label><div class="ptz-rbs">${n.ptz?rb("self","Сама камера (ONVIF)"):""}${rb("port","Порт другого устройства")}</div></div>`;
    const port=d.src!=="port"?"":`<div class="g ptz-g">
      <div><label>${i18n("Порт")}</label>${selHtml([["","Выбрать порт"],...ptzPorts(n,d.port)],d.port,["ptzSetV",`${n.id}`,"port",onEv.value],"Порт")}</div>
      <div><label>${i18n("Протокол")}</label>${selHtml(ptzProtoOpts(n,d.proto),d.proto,["ptzSetV",`${n.id}`,"proto",onEv.value],"Протокол")}</div>
      <div><label>${i18n("Адрес")}</label><input type="number" min="0" max="255" value="${d.addr}" aria-label="${i18n("Адрес")}" ${onEv("change",["ptzSetV",`${n.id}`,"addr",onEv.value])}></div>
    </div><small class="sub cs-hint">${i18n("Адрес совпадает с переключателями на поворотном устройстве. Скорость и чётность задают у порта: они общие для всех устройств на линии.")}</small>`;
    body=sw+srcs+port;
  }
  const acts=!can("patchUnit")?"":ed?`<button type="button" class="btn s" ${onEv("click",["ptzCancel",`${n.id}`])}>${i18n("Отменить")}</button><button type="button" class="btn pri s" ${onEv("click",["csEditSet",`${n.id}`,"ptzdev",false])}>${i18n("Добавить в план")}</button>`
    :`<button type="button" class="btn s" ${onEv("click",["ptzEdit",`${n.id}`])}>${i18n("Изменить")}</button>`;
  return`<div class="card ptz-dev" data-sec="ptzdev" data-cs-sum="${escHtml(i18n(d.on?"включено":"выключено"))}"><div class="ch">${i18n("Поворотное устройство")}<span class="cs-acts">${acts}</span></div><div class="cb">${body}</div></div>`;
}
// Под «Патрулированием и предустановками»: чем патруль отличается от тура — туры стоят рядом, в управлении
function ptzDrvAfterHtml(n){
  return`<p class="sub ptz-pt">${i18n("Патрулирование обходит все пресеты по номерам через «Интервал переключения». Свой порядок пресетов, время и скорость на каждом — в турах.")}
    ${ptzLive(n)&&n.ptz?`<button type="button" class="lk" ${onEv("click",["ptzToTours",`${n.id}`])}>${i18n("Открыть туры")}</button>`:""}</p>`;
}
const ptzSnap=new Map();
// Снимок полей блока в черновике при «Изменить»: «Отменить» возвращает черновик к нему
function ptzTake(n){const x=n.xprops||{},o={};PTZ_PROPS.forEach(f=>{if(Object.prototype.hasOwnProperty.call(x,f))o[f]=cardClone({v:x[f]}).v});return o}
function ptzEdit(id){const n=find(id)?.n;if(!n)return;ptzSnap.set(id,ptzTake(n));csEditSet(id,"ptzdev",true)}
function ptzConnect(id){const n=find(id)?.n;if(!n)return;ptzSnap.set(id,ptzTake(n));ptzPut(n,"src","port");ptzPut(n,"on",true);setD(true);csEditSet(id,"ptzdev",true)}
function ptzCancel(id){
  const n=find(id)?.n,w=ptzSnap.get(id);
  if(n&&w){const x=n.xprops||(n.xprops={});PTZ_PROPS.forEach(f=>{if(f in w)x[f]=w[f];else delete x[f]})}
  ptzSnap.delete(id);setD(true);csEditSet(id,"ptzdev",false);
}
// Значение блока в черновик: равное значению сервера уходит из черновика. Порт выбран впервые — протокол идёт вместе
// с ним: у протокола нет умолчания, а устройство на линии без него не ответит. Адрес без поля — 1
function ptzPut(n,k,v){
  const f=PTZ_PROP_OF[k],x=n.xprops||(n.xprops={}),fromSrv=(unitProps.get(n.id)||{})[f]??PTZ_DEF[f]??null;
  const val=k==="port"?ptzPortVal(v):v;
  x[f]=val;if(JSON.stringify(val??null)===JSON.stringify(fromSrv))delete x[f];
  if(k==="port"&&val&&drvVals(n).ptzProtocol==null){const p0=ptzSchema(n,"ptzProtocol").examples?.[0];if(p0)x.ptzProtocol=p0}
}
function ptzSet(id,k,v){const n=find(id)?.n;if(!n)return;ptzPut(n,k,v);setD(true);gear()}
// Пустое поле адреса — без правки: 0 тоже адрес
function ptzSetV(id,k,v){if(k==="addr"){const a=parseInt(v,10);if(!Number.isFinite(a)){gear();return}v=Math.max(0,Math.min(255,a))}ptzSet(id,k,v)}
// «Проверить поворот» (пробел A12): команда камеры ptz.test. Кнопка — в заголовке блока; недоступна с причиной, пока есть
// черновик карточки или камера без связи. На стенде камеры нет: после ответа сервера кадр ведёт симуляция
const ptzTesting=new Set();
function ptzTestWhy(n){
  if(ptzTesting.has(n.id))return"";
  if(cardDraft?.id===n.id&&cardDiff().length)return i18n("Сначала применить изменения.");
  if(n.online===false)return i18n("Камера без связи");
  return"";
}
function ptzTestBtn(n){
  if(!n.ptz||!camCmdOn(n,"ptz.test"))return"";
  const busy=ptzTesting.has(n.id),why=ptzTestWhy(n);
  return`<button type="button" class="btn s" ${busy?`data-loading aria-busy="true" aria-disabled="true"`:why?"disabled":""} data-tip="${escHtml(busy?i18n("Камера поворачивается…"):why||i18n("Камера повернётся на один шаг и вернётся. Так консоль проверит управление."))}" ${onEv("click",["ptzTest",`${n.id}`])}>${i18n(busy?"Камера поворачивается…":"Проверить поворот")}</button>`;
}
async function ptzTest(id){
  const n=find(id)?.n;if(!n||ptzTesting.has(id)||ptzTestWhy(n))return;
  ptzTesting.add(id);gear();
  try{await unitAction(id,"ptz.test");cvSimTest(id);toast(i18n("Камера повернулась и вернулась."))}
  catch(e){toast(i18n("Камера не повернулась: {why}.").replace("{why}",String(problemText(e,n)).replace(/\.$/,"")))}
  finally{ptzTesting.delete(id);if(sel===id)gear()}
}
// Симуляция проверки: кадр стенда идёт на шаг и назад, как при движении джойстиком (cvMove без аренды)
let cvTestT=null;
function cvSimTest(id){
  if(cvMove||cvTestT)return;
  cvMove={id,body:{pan:.6},sent:0,timer:null};
  cvTestT=setTimeout(()=>{
    if(cvMove&&!cvMove.timer)cvMove={id,body:{pan:-.6},sent:0,timer:null};
    cvTestT=setTimeout(()=>{if(cvMove&&!cvMove.timer)cvMove=null;cvTestT=null},700);
  },700);
}
function ptzToTours(id){cvSideTabSet(id,"tours");document.querySelector("#main [data-cv-side]")?.scrollIntoView({behavior:"smooth",block:"nearest"})}
// Под видео — потоки камеры списком: строка на поток (имя, разрешение, к/с, кодек, битрейт), выбранная строка — поток
// в просмотре. Список растёт вниз, поэтому третий и следующие потоки помещаются при любой ширине
function cvStreamPickHtml(n,cur){
  const c=cvCfgOf(n),ss=camStreams(n),on=ss.filter(s=>s.online!==false);
  // Выбран поток с сигналом: если cur без сигнала, отмечен первый живой. В Tab — одна остановка, стрелки ходят по живым
  const pick=on.some(s=>s.id===cur)?cur:(on[0]?.id||cur);
  const rows=ss.map((s,i)=>{const p=c.streams[s.id],res=cvStreamRes(n,s,i),fps=cvStreamFps(n,s,i),off=s.online===false;
    // Правило 2 версии профиля: поле потока, которого нет в версии сервера, строка пропускает
    const so=f=>kindFieldOff("stream",f),t=[so("res")?"":(res||"—").replace("x","×"),so("fps")?"":`${fps??"—"} ${i18n("к/с")}`,so("codec")?"":drvSend(n)?p.codec:s.codec||"—",cvKbpsText(p.kbps)].filter(Boolean).join(" · ");
    return`<button type="button" role="radio" class="cv-sp" aria-checked="${s.id===pick}" tabindex="${s.id===pick?0:-1}" data-tip="${escHtml(`${s.name}: ${t}${off?`. ${i18n("Нет сигнала")}`:""}`)}" data-cv-stream="${escHtml(s.id)}" ${off?"disabled":""} ${onEv("click",["cvStreamSet",`${n.id}`,`${s.id}`])}><span class="cv-sp-r" aria-hidden="true"></span><b>${escHtml(s.name)}</b><span class="cv-sp-t">${escHtml(t)}</span>${off?`<span class="pf-st bad">${i18n("нет сигнала")}</span>`:""}</button>`}).join("");
  return`<div class="cv-sps" role="radiogroup" aria-label="${i18n("Поток в просмотре")}" ${onEv("keydown",["cvStreamKey",`${n.id}`])}><div class="cv-sps-h">${i18n("Поток в просмотре")}</div>${rows}</div>`;
}
// Стрелки вверх и вниз (и влево, вправо) выбирают соседний поток с сигналом, как в обычной группе радиокнопок
function cvStreamKey(id){
  const e=onEv.now,d={ArrowDown:1,ArrowRight:1,ArrowUp:-1,ArrowLeft:-1}[e.key];if(!d)return;
  e.preventDefault();
  const bs=[...document.querySelectorAll("#main .cv-sps [data-cv-stream]:not(:disabled)")];if(!bs.length)return;
  const i=bs.findIndex(b=>b.getAttribute("aria-checked")==="true"),b=bs[(i+d+bs.length)%bs.length];
  cvStreamSet(id,b.dataset.cvStream);b.focus();
}
function cvStreamSet(id,sid){
  document.querySelectorAll("#main [data-cv-stream]").forEach(b=>{const on=b.dataset.cvStream===sid;b.setAttribute("aria-checked",String(on));b.tabIndex=on?0:-1});
  if(!lv||lv.id!==id)return;
  liveStreamSet(sid);
}

// ── Джойстик ──────────────────────────────────────────────────────────────
// Круг: ручку тянут мышью — скорость растёт с отклонением (как виртуальный джойстик Axxon One); восемь стрелок
// по кругу держат нажатыми — скорость задаёт ползунок (замена перетаскиванию, WCAG 2.5.7); с фокусом на круге —
// стрелки клавиатуры, + и − для зума. Зум и фокус — кнопки «держать». Аренда та же: PUT каждые PTZ_RENEW_MS, отпустили — DELETE
const CV_DIRS=[[0,1,"Вверх"],[1,1,"Вверх и вправо"],[1,0,"Вправо"],[1,-1,"Вниз и вправо"],[0,-1,"Вниз"],[-1,-1,"Вниз и влево"],[-1,0,"Влево"],[-1,1,"Вверх и влево"]];
let cvMove=null,cvSpeed=5,cvKnob=null;
function cvPtzHtml(n){
  const off=n.online===false||n.direct===false;
  const dirs=CV_DIRS.map(([x,y,l],i)=>`<button type="button" class="joy-dir" data-joy-dir="${i}" style="--a:${i*45}deg" data-tip="${i18n(l)}" aria-label="${i18n(l)}" ${off?"disabled":""} ${onEv("mousedown",["cvDirDown",`${n.id}`,i])}><span>${lu("chevron-right",18)}</span></button>`).join("");
  const hold=(axis,sign,label,txt)=>`<button type="button" class="btn s cv-hold" data-cv-hold="${axis}${sign>0?"+":"-"}" data-tip="${i18n(label)}" aria-label="${i18n(label)}" ${off?"disabled":""} ${onEv("mousedown",["cvHoldDown",`${n.id}`,axis,sign])}>${txt}</button>`;
  // «Поворот» сворачивается в строку заголовка, список пресетов получает место. Сворачивание плавное:
  // тело блока — сетка, у которой высота строки идёт от 1fr к 0fr (cvPtzFoldSet меняет только класс, без перерисовки)
  const fold=cvPtzFold;
  return`<section class="cv-sec cv-ptz ${fold?"folded":""}"><div class="cv-sec-h"><button type="button" class="cv-fold" aria-expanded="${!fold}" data-tip="${i18n(fold?"Показать джойстик и кнопки поворота":"Скрыть джойстик и кнопки поворота. Камеру можно поворачивать мышью по кадру")}" ${onEv("click",["cvPtzFoldSet"])}>${lu("chevron-right",14)}${i18n("Поворот")}</button><span class="cv-fold-hint sub" aria-hidden="${!fold}" data-tip="${i18n("Тянуть кадр мышью — поворот, колесо — зум")}">${i18n("Тянуть кадр мышью — поворот, колесо — зум")}</span><span class="cv-ptz-say sub" data-cv-say aria-live="polite"></span></div>
    <div class="cv-ptz-body" ${fold?"inert":""}><div class="cv-ptz-in">
    <div class="cv-ptz-row">
      <div class="joy ${off?"off":""}" data-joy="${escHtml(n.id)}" tabindex="${off?-1:0}" role="application" aria-label="${i18n(ptzIrisOn()?"Джойстик поворота. Стрелки поворачивают камеру. Плюс и минус меняют зум. Home и End меняют фокус. PageUp и PageDown меняют диафрагму":"Джойстик поворота. Стрелки поворачивают камеру. Плюс и минус меняют зум. Home и End меняют фокус")}" data-tip="${i18n(ptzIrisOn()?"Клавиши: стрелки или NumPad 8, 2, 4, 6 — поворот; + и − или NumPad 9, 3 — зум; Home и End — фокус; PageUp и PageDown — диафрагма":"Клавиши: стрелки или NumPad 8, 2, 4, 6 — поворот; + и − или NumPad 9, 3 — зум; Home и End — фокус")}" ${onEv("keydown",["cvJoyKey",`${n.id}`])}>
        ${dirs}<div class="joy-well"><button type="button" class="joy-knob" data-joy-knob data-tip="${i18n("Тянуть ручку: чем дальше, тем быстрее")}" aria-label="${i18n("Ручка джойстика")}" ${off?"disabled":""} ${onEv("mousedown",["cvKnobDown",`${n.id}`])}></button></div>
      </div>
      <div class="cv-zf">
        <div class="cv-zf-g"><span>${i18n("Зум")}</span>${hold("zoom",1,"Приблизить",lu("plus",14))}${hold("zoom",-1,"Отдалить",lu("minus",14))}</div>
        <div class="cv-zf-g"><span>${i18n("Фокус")}</span>${hold("focus",1,"Фокус ближе",lu("plus",14))}${hold("focus",-1,"Фокус дальше",lu("minus",14))}</div>
        ${ptzIrisOn()?`<div class="cv-zf-g" data-cv-iris><span>${i18n("Диафрагма")}</span>${hold("iris",1,"Открыть диафрагму",lu("plus",14))}${hold("iris",-1,"Закрыть диафрагму",lu("minus",14))}</div>`:""}
      </div>
    </div>
    <label class="cv-speed">${i18n("Скорость стрелок")}<input type="range" min="1" max="10" value="${cvSpeed}" data-cv-speed ${off?"disabled":""} ${onEv("input",["cvSpeedSet",onEv.value])}><output data-cv-speed-v>${cvSpeed}</output></label>
    ${off?`<p class="sub cv-ptz-off">${i18n(n.direct===false?"Камера за NAT. Связи с ней нет, поэтому отсюда нельзя поворачивать камеру":"Камера без связи. Поворот недоступен")}</p>`:""}
    </div></div>
  </section>`;
}
// Диафрагма (PtzMove.iris) — с профиля vms.ptz/1 1.2: сервер старше — кнопок нет (правило 2, docs/design-rules.md, раздел 5)
function ptzIrisOn(){const v=profileVer(KIND_PROFILES.get("vms.ptz/1"));return!v||profileVerCmp(v,"1.2")>=0}
// ── Сворачивание «Поворота»: место под пресеты ──
// Свёрнутый блок — одна строка заголовка с подсказкой: камеру поворачивают мышью по кадру, колесо — зум.
// Состояние держит страница (cvPtzFold), перерисовка панели его сохраняет.
let cvPtzFold=false;
function cvPtzFoldSet(){
  cvPtzFold=!cvPtzFold;
  const sec=document.querySelector("#main .cv-ptz");if(!sec)return;
  sec.classList.toggle("folded",cvPtzFold);
  sec.querySelector(".cv-ptz-body")?.toggleAttribute("inert",cvPtzFold);
  sec.querySelector(".cv-fold-hint")?.setAttribute("aria-hidden",String(!cvPtzFold));
  const b=sec.querySelector(".cv-fold");
  if(b){b.setAttribute("aria-expanded",String(!cvPtzFold));b.dataset.tip=i18n(cvPtzFold?"Показать джойстик и кнопки поворота":"Скрыть джойстик и кнопки поворота. Камеру можно поворачивать мышью по кадру")}
  mainSeen.html=null;
}
function cvSpeedSet(v){cvSpeed=Math.max(1,Math.min(10,+v||5));const o=document.querySelector("#main [data-cv-speed-v]");if(o)o.textContent=cvSpeed}
function cvSay(body){
  const el=document.querySelector("#main [data-cv-say]");if(!el)return;
  if(!body){el.textContent="";return}
  const p=body.pan||0,t=body.tilt||0,z=body.zoom||0,f=body.focus||0,ir=body.iris||0,bits=[];
  if(p||t){const dir=CV_DIRS.find(([x,y])=>x===Math.sign(Math.round(p*2)/2||0)&&y===Math.sign(Math.round(t*2)/2||0));bits.push(`${dir?i18n(dir[2]).toLowerCase():i18n("поворот")} · ${Math.round(Math.hypot(p,t)/Math.SQRT2*100*(p&&t?1:Math.SQRT2))}%`)}
  if(z)bits.push(i18n(z>0?"приближаю":"отдаляю"));
  if(f)bits.push(i18n(f>0?"фокус ближе":"фокус дальше"));
  if(ir)bits.push(i18n(ir>0?"открываю диафрагму":"закрываю диафрагму"));
  el.textContent=bits.join(", ");
}
function cvPut(){
  const m=cvMove;if(!m)return;m.sent=Date.now();
  const n=find(m.id)?.n;
  API.put(`/units/${m.id}/ptz`,{...m.body,ttlSec:PTZ_TTL}).catch(e=>{toast(problemText(e,n));cvStop()});
}
// Начать или сменить движение; при перетаскивании PUT уходит не чаще раза в 200 мс
function cvRun(id,body){
  // Короткий зум колесом кончается по таймеру; новое движение (кнопка, ручка, тяга по видео) этот таймер снимает
  clearTimeout(cvWheelT);cvWheelT=0;
  cvTourManual(id);
  // Сменилась ось (зум колесом → фокус кнопкой): PUT сразу, без паузы в 200 мс — иначе камера ещё секунду делала бы прежнее
  if(cvMove&&cvMove.id===id){const axes=Object.keys(body).join()!==Object.keys(cvMove.body).join();cvMove.body=body;cvSay(body);if(axes||Date.now()-cvMove.sent>200)cvPut();return}
  cvLeaseEnd();
  cvMove={id,body,sent:0,timer:setInterval(cvPut,PTZ_RENEW_MS)};
  cvSay(body);cvPut();
  window.addEventListener("blur",cvStop,{once:true});
  document.addEventListener("visibilitychange",cvStop,{once:true});
}
// Кнопка, которую держат: курсор ушёл с неё — камера останавливается, как при отпускании
let cvHoldEl=null;
function cvHoldWatch(el){if(!el)return;cvHoldEl=el;el.addEventListener("mouseleave",cvStop,{once:true})}
function cvStop(){
  document.removeEventListener("mousemove",cvKnobMove);
  cvVidEnd();
  if(cvHoldEl){cvHoldEl.removeEventListener("mouseleave",cvStop);cvHoldEl=null}
  const k=document.querySelector("#main [data-joy-knob]");if(k){k.style.transform="";k.classList.remove("on")}
  document.querySelectorAll("#main .joy-dir.on,#main .cv-hold.on").forEach(b=>b.classList.remove("on"));
  cvSay(null);cvKnob=null;
  cvLeaseEnd();
}
// Только аренда: снять таймер и попросить камеру остановиться; вид джойстика не трогает
function cvLeaseEnd(){
  if(!cvMove)return;
  clearInterval(cvMove.timer);const{id}=cvMove;cvMove=null;
  API.del(`/units/${id}/ptz`).catch(()=>{});
}
function cvDirDown(id,i){
  const e=onEv.now;if(e&&e.button!==0)return;e?.preventDefault();
  const[x,y]=CV_DIRS[i],s=cvSpeed/10,k=x&&y?Math.SQRT1_2:1;
  this?.classList.add("on");
  cvRun(id,{pan:+(x*s*k).toFixed(2),tilt:+(y*s*k).toFixed(2)});
  window.addEventListener("mouseup",cvStop,{once:true});cvHoldWatch(this);
}
function cvHoldDown(id,axis,sign){
  const e=onEv.now;if(e&&e.button!==0)return;e?.preventDefault();
  this?.classList.add("on");
  cvRun(id,{[axis]:sign*Math.max(.3,cvSpeed/10)});
  window.addEventListener("mouseup",cvStop,{once:true});cvHoldWatch(this);
}
function cvKnobDown(id){
  const e=onEv.now;if(e&&e.button!==0)return;e?.preventDefault();
  const well=this.closest(".joy").getBoundingClientRect();
  cvKnob={id,cx:well.left+well.width/2,cy:well.top+well.height/2,r:well.width/2-30};
  this.classList.add("on");
  document.addEventListener("mousemove",cvKnobMove);
  window.addEventListener("mouseup",cvStop,{once:true});
  cvKnobMove(e);
}
function cvKnobMove(e){
  if(!cvKnob)return;
  let dx=e.clientX-cvKnob.cx,dy=e.clientY-cvKnob.cy;const d=Math.hypot(dx,dy),r=cvKnob.r;
  if(d>r){dx*=r/d;dy*=r/d}
  const k=document.querySelector("#main [data-joy-knob]");if(k)k.style.transform=`translate(${dx}px,${dy}px)`;
  const dead=.12,pan=Math.abs(dx/r)<dead?0:+(dx/r).toFixed(2),tilt=Math.abs(dy/r)<dead?0:+(-dy/r).toFixed(2);
  if(!pan&&!tilt){if(cvMove){cvMove.body={pan:0,tilt:0};cvSay(null);cvPut()}return}
  cvRun(cvKnob.id,{pan,tilt});
}
// ── Поворот на видео ──────────────────────────────────────────────────────
// Нажать на кадр и тянуть: направление и скорость — от точки нажатия до курсора (r — половина меньшей стороны кадра),
// как ручка джойстика. Нажатие без движения камеру не двигает. Колесо — короткий зум, пока крутят; «+ −» в углу держат,
// как кнопки «Зум». Путь к камере тот же, что у джойстика: cvRun и аренда, отпустили — cvStop
let cvVid=null,cvWheelT=0;
function cvOnVidHtml(n){
  if(n.online===false||n.direct===false)return"";
  const z=(sign,label,ic)=>`<button type="button" class="btn s cv-hold" tabindex="-1" data-tip="${i18n(label)}" aria-label="${i18n(label)}" ${onEv("mousedown",["cvHoldDown",`${n.id}`,"zoom",sign])}>${lu(ic,16)}</button>`;
  return`<div class="cv-onvid" data-cv-onvid="${escHtml(n.id)}" ${onEv("pointerdown",["cvVidDown",`${n.id}`])}>
    <svg class="cv-onvid-arr" data-cv-onvid-arr hidden aria-hidden="true"><g><circle r="7"/><line/><polygon/></g></svg>
    <span class="cv-onvid-hint">${i18n("Тянуть по видео, чтобы повернуть камеру. Колесо мыши меняет зум.")}</span>
    <span class="cv-onvid-z">${z(1,"Приблизить","plus")}${z(-1,"Отдалить","minus")}</span>
  </div>`;
}
function cvVidDown(id){
  const e=onEv.now;if(!e||e.button!==0||e.target.closest("button"))return;
  // Без preventDefault: иначе нет mousedown, и меню, которые закрывает щелчок снаружи, остались бы открытыми.
  // Выделение текста и прокрутку пальцем уже запрещают user-select и touch-action у кадра
  clearTimeout(cvWheelT);cvWheelT=0;
  const r=this.getBoundingClientRect();
  cvVid={id,x0:e.clientX,y0:e.clientY,r:Math.max(40,Math.min(r.width,r.height)/2)};
  this.classList.add("on");
  document.addEventListener("pointermove",cvVidMove);
  window.addEventListener("pointerup",cvStop,{once:true});window.addEventListener("pointercancel",cvStop,{once:true});
  cvVidArrow(e.clientX,e.clientY);
}
function cvVidMove(e){
  if(!cvVid)return;
  cvVidArrow(e.clientX,e.clientY);
  // Скорость ограничена кругом, как ход ручки джойстика: по диагонали не быстрее, чем по прямой
  const{r}=cvVid;let dx=e.clientX-cvVid.x0,dy=e.clientY-cvVid.y0;const d=Math.hypot(dx,dy);if(d>r){dx*=r/d;dy*=r/d}
  const dead=.08,pan=Math.abs(dx/r)<dead?0:+(dx/r).toFixed(2),tilt=Math.abs(dy/r)<dead?0:+(-dy/r).toFixed(2);
  if(!pan&&!tilt){if(cvMove){cvMove.body={pan:0,tilt:0};cvSay(null);cvPut()}return}
  cvRun(cvVid.id,{pan,tilt});
}
// Стрелка в координатах кадра: кадр могли перерисовать, поэтому его ищем при каждом движении
function cvVidArrow(x,y){
  const ov=document.querySelector("#main [data-cv-onvid]"),svg=ov?.querySelector("[data-cv-onvid-arr]");if(!svg)return;
  const b=ov.getBoundingClientRect(),x0=cvVid.x0-b.left,y0=cvVid.y0-b.top,x1=x-b.left,y1=y-b.top,d=Math.hypot(x1-x0,y1-y0);
  svg.hidden=false;
  svg.querySelector("circle").setAttribute("cx",x0);svg.querySelector("circle").setAttribute("cy",y0);
  const ln=svg.querySelector("line"),pg=svg.querySelector("polygon");
  if(d<10){ln.setAttribute("x1",x0);ln.setAttribute("y1",y0);ln.setAttribute("x2",x0);ln.setAttribute("y2",y0);pg.setAttribute("points","");return}
  const ux=(x1-x0)/d,uy=(y1-y0)/d,h=10;
  ln.setAttribute("x1",x0+ux*7);ln.setAttribute("y1",y0+uy*7);ln.setAttribute("x2",x1-ux*h);ln.setAttribute("y2",y1-uy*h);
  pg.setAttribute("points",`${x1},${y1} ${x1-ux*h*1.4-uy*h*.8},${y1-uy*h*1.4+ux*h*.8} ${x1-ux*h*1.4+uy*h*.8},${y1-uy*h*1.4-ux*h*.8}`);
}
function cvVidEnd(){
  document.removeEventListener("pointermove",cvVidMove);
  window.removeEventListener("pointerup",cvStop);window.removeEventListener("pointercancel",cvStop);
  cvVid=null;clearTimeout(cvWheelT);cvWheelT=0;
  const ov=document.querySelector("#main [data-cv-onvid]");if(!ov)return;
  ov.classList.remove("on");const a=ov.querySelector("[data-cv-onvid-arr]");if(a)a.hidden=true;
}
// Колесо над кадром: вверх — приблизить, вниз — отдалить; зум идёт, пока крутят, и стоит через 350 мс после последнего
// щелчка. Слушатель не пассивный: иначе колесо прокрутило бы страницу. Пока держат другой орган поворота, колесо молчит.
// Непассивный слушатель висит только на самом кадре (вешаем при первом наведении): на документе он тормозил бы прокрутку
// дерева и списков, потому что браузер ждал бы его перед каждой прокруткой
// Колесо, которое только что прокручивало страницу и доехало до кадра, прокручивает дальше, а не зумит
let cvScrollAt=0;
onListen(import.meta.url,document,"scroll",()=>{cvScrollAt=performance.now()},{capture:true,passive:true});
function cvOnVidWheel(e){
  const ov=e.currentTarget;if(!ov.isConnected||!e.deltaY)return;
  if(!cvWheelT&&performance.now()-cvScrollAt<300)return;
  e.preventDefault();
  if(cvVid||(cvMove&&!cvWheelT))return;
  clearTimeout(cvWheelT);
  cvRun(ov.dataset.cvOnvid,{zoom:(e.deltaY<0?1:-1)*Math.max(.3,cvSpeed/10)});
  cvWheelT=setTimeout(cvStop,350);
}
onListen(import.meta.url,document,"pointerover",e=>{
  const ov=e.target.closest?.("#main [data-cv-onvid]");if(!ov||ov._cvWheel)return;
  ov._cvWheel=true;ov.addEventListener("wheel",cvOnVidWheel,{passive:false});
},{passive:true});
// ── Симуляция PTZ на стенде ───────────────────────────────────────────────
// ЗАГЛУШКА: на стенде нет камеры, а подставной WHEP (api/whep-stub.js) даёт неподвижную тестовую картинку. Поэтому у
// PTZ-камеры поверх неё страница рисует панораму 360° и сама поворачивает «камеру». Скорость берётся из тех же команд,
// которые уходят в PUT /units/{uid}/ptz (тело cvMove), пока идёт аренда: джойстик, стрелки, тяга по кадру, колесо, кнопки.
// Поворот медленнее на большом зуме, как у настоящей камеры. «Перейти» в пресет и шаг тура ведут камеру к положению пресета.
// Положение пресета (pan, tilt, zoom) контракт отдаёт с профиля vms.ptz/1 1.2, но панорама берёт своё: запоминает его сама при «Запомнить» (cvSimPre), а для старых пресетов
// берёт положение по номеру. С настоящим шлюзом (lv.stub — нет) панорамы нет: картинку двигает сама камера
const CV_SIM={pan:80,tilt:40,zoom:1.4,focus:.6,goPan:120,goTilt:60,goZoom:1.5,fov:64,zMax:20,tMin:-80,tMax:12};
const cvSimPos=new Map(),cvSimPre=new Map();
let cvSimLast=0;
function cvSimOf(id){if(!cvSimPos.has(id))cvSimPos.set(id,{p:0,t:3,z:1,f:0,go:null,tour:""});return cvSimPos.get(id)}
// Пресет без запомненного положения: по номеру. Первые два у «Главного входа» смотрят на вход и на парковку
function cvSimPreOf(id,no){return cvSimPre.get(`${id}:${no}`)||{p:[0,125,215,300,40,170,255,330][(no-1)%8],t:no===1?-1:-3.5,z:2.2}}
function cvSimSnap(id){const s=cvSimOf(id);return{p:s.p,t:s.t,z:s.z}}
function cvSimRemember(id,no,at){cvSimPre.set(`${id}:${no}`,at||cvSimSnap(id))}
function cvSimForget(id,no){cvSimPre.delete(`${id}:${no}`)}
function cvSimGo(id,no){const s=cvSimOf(id);s.go=cvSimPreOf(id,no)}
function cvSimHtml(n){return n.online===false||n.direct===false?"":`<canvas class="cv-sim" data-cv-sim="${escHtml(n.id)}" width="640" height="360" hidden aria-hidden="true"></canvas>`}
const cvSimWrap=d=>((d%360)+540)%360-180;
// Один шаг движения: аренда — скорость из тела команды; иначе — к цели пресета, у цели плавно
function cvSimStep(id,s,dt){
  const st=cvTourState.get(id)?.run,key=st?`${st.tid}:${st.step}:${st.paused}`:"";
  if(key!==s.tour){s.tour=key;if(st&&!st.paused){const no=cvTourOfRun(cvTourState.get(id))?.steps[st.step]?.n;if(no!=null)cvSimGo(id,no)}}
  const m=cvMove?.id===id?cvMove.body:null;
  if(m){
    s.go=null;
    s.p=(s.p+(m.pan||0)*CV_SIM.pan/Math.sqrt(s.z)*dt+360)%360;
    s.t=Math.max(CV_SIM.tMin,Math.min(CV_SIM.tMax,s.t+(m.tilt||0)*CV_SIM.tilt/Math.sqrt(s.z)*dt));
    s.z=Math.max(1,Math.min(CV_SIM.zMax,s.z*Math.exp((m.zoom||0)*CV_SIM.zoom*dt)));
    s.f=Math.max(-1,Math.min(1,s.f+(m.focus||0)*CV_SIM.focus*dt));
    return true;
  }
  if(!s.go)return false;
  const g=s.go,near=(v,max)=>Math.sign(v)*Math.min(Math.abs(v),Math.max(max*.08,Math.min(max,Math.abs(v)*4))*dt);
  const dp=cvSimWrap(g.p-s.p),dtl=g.t-s.t,dZoom=Math.log(g.z/s.z);
  s.p=(s.p+near(dp,CV_SIM.goPan)+360)%360;s.t+=near(dtl,CV_SIM.goTilt);s.z*=Math.exp(near(dZoom,CV_SIM.goZoom));s.f*=Math.max(0,1-dt*3);
  if(Math.abs(dp)<.05&&Math.abs(dtl)<.05&&Math.abs(dZoom)<.002){s.p=g.p;s.t=g.t;s.z=g.z;s.f=0;s.go=null}
  return true;
}
// Панорама: здание со входом на азимуте 0°, парковка около 125°, дорога, деревья. Кадр — линейная проекция угла
function cvSimDraw(c,n,s,now){
  const g=c.getContext("2d"),W=c.width,H=c.height,hf=CV_SIM.fov/s.z,vf=hf*H/W;
  const X=a=>W/2+cvSimWrap(a-s.p)/hf*W,Y=e=>H/2-(e-s.t)/vf*H,px=d=>d/hf*W;
  const box=(a0,a1,e0,e1,col)=>{const w=px(a1-a0),y0=Y(e1),h=Y(e0)-y0;if(y0>H||y0+h<0)return;g.fillStyle=col;
    for(const k of[-360,0,360]){const x=W/2+(cvSimWrap(a0-s.p)+k)/hf*W;if(x<W&&x+w>0)g.fillRect(x,y0,w,h)}};
  const text=(a,e,size,str,col)=>{const x=X(a);if(x<-W||x>2*W)return;g.fillStyle=col;g.font=`bold ${Math.max(4,px(size))}px sans-serif`;g.textAlign="center";g.fillText(str,x,Y(e))};
  const bl=Math.abs(s.f)>.05?`blur(${(Math.abs(s.f)*4).toFixed(1)}px)`:"";if(c.style.filter!==bl)c.style.filter=bl;
  const sky=g.createLinearGradient(0,Y(40),0,Y(0));sky.addColorStop(0,"#1d3b5c");sky.addColorStop(1,"#6d8fb0");
  g.fillStyle=sky;g.fillRect(0,0,W,H);
  const yh=Y(0);if(yh<H){g.fillStyle="#4b5159";g.fillRect(0,Math.max(0,yh),W,H)}
  // Плитка площади: полосы чаще у горизонта — так видно наклон камеры
  for(const e of[-1.5,-3,-5,-8,-12,-18,-26,-38,-55,-75]){const y=Y(e);if(y>0&&y<H){g.fillStyle="#5a616b";g.fillRect(0,y,W,Math.max(1,px(.15)))}}
  for(let a=0;a<360;a+=30){box(a,a+.15,-90,-1,"#5a616b")}
  for(let i=0;i<6;i++){const a=(i*61+now/1000*.6)%360;box(a,a+14,22+i%3*5,24+i%3*5,"#9fb3c8aa")}
  // Здание со входом
  box(-48,48,0,26,"#56677d");box(-48,48,26,27.5,"#3d4b5c");
  for(let a=-44;a<44;a+=6)for(let e=5;e<24;e+=6)if(Math.abs(a+1.5)>8||e>12)box(a,a+3.2,e,e+3.4,(a*7+e*3)%5?"#93a9c2":"#e8d27a");
  box(-7,7,0,10,"#2b3644");box(-6,-.25,0,9.3,"#7fa7c9");box(.25,6,0,9.3,"#7fa7c9");box(-10,10,11,14,"#1f6f43");text(0,11.7,2.2,i18n("ВХОД"),"#fff");
  // Человек идёт по площади к входу и обратно
  const wa=-22+Math.abs(((now/1000*3)%60)-30)*1.3;box(wa,wa+1.1,-3.2,1.2,"#c45d3c");box(wa+.15,wa+.95,1.2,2.4,"#e9c29c");
  // Парковка: разметка и машины, одна выезжает
  box(92,160,-6,-.6,"#3c4148");for(let a=94;a<160;a+=6)box(a,a+.25,-6,-1,"#d8dde3");
  ["#b03a2e","#d4d8dd","#2e5e8e","#1c1f24","#c9a227","#6c7a89","#8e3b6a","#d4d8dd","#2f6b3f","#b03a2e"].forEach((col,i)=>{if(i===4)return;const a=95.5+i*6;box(a,a+4,-4.8,-2.2,col);box(a+.6,a+3.4,-2.2,-1.2,"#1c2a38")});
  const ca=110+((now/1000*4)%120);box(ca,ca+5,-9,-6.4,"#c9a227");box(ca+.8,ca+4.2,-6.4,-5.2,"#1c2a38");
  box(123.4,126.6,1.2,5,"#2471a3");text(125,2,2.4,"P","#fff");
  // Дорога, фонари, деревья
  box(170,350,-14,-8,"#33373d");for(let a=172;a<350;a+=8)box(a,a+3,-11.2,-10.8,"#e6e6e6");
  for(const a of[60,75,180,240,300,335])box(a,a+.4,0,14,"#2b2f35"),box(a-.6,a+1,14,15,"#f4e7a1");
  for(const a of[190,205,222,262,278,315]){box(a,a+1,0,5,"#4a3624");box(a-4,a+5,5,16,"#2f5d3a");box(a-2.5,a+3.5,13,19,"#3b7046")}
  // OSD как у камеры: имя и время, ниже положение
  const t=new Date(),pad=v=>String(v).padStart(2,"0");
  g.font="bold 15px monospace";g.textAlign="right";g.fillStyle="#fff";g.shadowColor="#000";g.shadowBlur=3;
  g.fillText(`${n.name} ${pad(t.getHours())}:${pad(t.getMinutes())}:${pad(t.getSeconds())}`,W-10,22);
  g.font="14px monospace";
  g.fillText(`${i18n("Пан")} ${Math.round(s.p)}°  ${i18n("Наклон")} ${s.t.toFixed(0).replace("-","−")}°  ${i18n("Зум")} ${s.z.toFixed(1).replace(".",",")}×`,W-10,42);
  g.shadowBlur=0;
}
// Цикл: пока на экране кадр PTZ-камеры с тестовой картинкой — кадр анимации; иначе проверка раз в полсекунды
function cvSimTick(now){
  const c=document.querySelector("#main canvas[data-cv-sim]"),id=c?.dataset.cvSim,n=id&&find(id)?.n;
  const on=!!n&&lv?.id===id&&lv.stub&&lv.state==="live"&&!!liveEl?.srcObject;
  if(c&&c.hidden===on)c.hidden=!on;
  if(!on){cvSimLast=0;setTimeout(()=>requestAnimationFrame(cvSimTick),500);return}
  const dt=cvSimLast?Math.min(.1,(now-cvSimLast)/1000):0;cvSimLast=now;
  try{const s=cvSimOf(id);cvSimStep(id,s,dt);cvSimDraw(c,n,s,now)}finally{requestAnimationFrame(cvSimTick)}
}
requestAnimationFrame(cvSimTick);
// ── Джойстик: клавиатура ──────────────────────────────────────────────────
// Клавиатура: стрелка — движение, пока клавиша нажата; + и − — зум; отпустили или ушли с круга — стоп
// Как горячие клавиши Axxon One: NumPad 8/2/4/6 — поворот, 9/3 — зум, Home/End — фокус; PageUp/PageDown — диафрагма (профиль 1.2)
const CV_KEYS={ArrowUp:[0,1],ArrowDown:[0,-1],ArrowLeft:[-1,0],ArrowRight:[1,0],Numpad8:[0,1],Numpad2:[0,-1],Numpad4:[-1,0],Numpad6:[1,0]};
const CV_ZKEYS={"+":["zoom",1],"=":["zoom",1],"-":["zoom",-1],Numpad9:["zoom",1],Numpad3:["zoom",-1],NumpadAdd:["zoom",1],NumpadSubtract:["zoom",-1],Home:["focus",1],End:["focus",-1],PageUp:["iris",1],PageDown:["iris",-1]};
function cvJoyKey(id){
  const e=onEv.now,d=CV_KEYS[e.code]||CV_KEYS[e.key],z=CV_ZKEYS[e.code]||CV_ZKEYS[e.key],s=cvSpeed/10;
  if(!d&&!z||z&&z[0]==="iris"&&!ptzIrisOn())return;
  // Клавиши джойстика не уходят дереву: оно слушает стрелки на window и сменило бы камеру
  e.stopPropagation();
  if(this?.classList.contains("off"))return;// камера не на связи: джойстик не двигает её
  if(e.repeat){e.preventDefault();return}
  const body=d?{pan:d[0]*s,tilt:d[1]*s}:{[z[0]]:z[1]*Math.max(.3,s)};
  e.preventDefault();
  cvRun(id,body);
  const up=()=>{document.removeEventListener("keyup",up);cvStop()};
  document.addEventListener("keyup",up);
  this.addEventListener("blur",cvStop,{once:true});
}

// ── Пресеты рядом с видео ─────────────────────────────────────────────────
// Строка: номер, имя (правится на месте), «Перейти», «Запомнить сюда», удалить. Внизу — новый пресет: имя и
// «Запомнить положение» (следующий свободный номер, нынешнее положение камеры)
// Пресеты и туры — вкладки одной панели: тур собирают из пресетов, поэтому они рядом.
// Редактор тура занимает всю боковую панель без вкладок (видео остаётся на экране) и уходит по «Добавить в план» или «Отмена».
let cvSideTab="pre";
function cvPresetsHtml(n){
  if(cvTourEdit?.id===n.id)return`<section class="cv-sec cv-pre cv-ed">${cvTourEditorHtml(n,cvTourEdit.t)}</section>`;
  return`<section class="cv-sec cv-pre">${cvSideTabsHtml(n)}<div class="cv-tab-body" data-cv-tab-body>${cvSideTab==="tours"&&cvToursOn(n)?cvToursHtml(n):cvPresetListHtml(n)}</div></section>`;
}
function cvSideTabsHtml(n){
  const st=cvToursOf(n),run=st.run,pl=presetRows(n).length;
  const cur=cvSideTab==="tours"&&!cvToursOn(n)?"pre":cvSideTab;
  const tab=(k,l,c,extra="",pf="")=>`<button type="button" role="tab" id="cv-tab-${k}" aria-selected="${cur===k}" tabindex="${cur===k?0:-1}" data-cv-tab="${k}"${pf} ${onEv("click",["cvSideTabSet",`${n.id}`,k])} ${onEv("keydown",["cvSideTabKey",`${n.id}`])}>${i18n(l)}<span>${c}</span>${extra}</button>`;
  return`<div class="cv-tabs" role="tablist" aria-label="${i18n("Пресеты и туры")}">${tab("pre","Пресеты",`${nodeFieldOff(n,"presets")?"":pl}${n.presetMax&&!nodeFieldOff(n,"presetMax")?`<span data-preset-max> ${i18n("из")} ${n.presetMax}</span>`:""}`)}${cvToursOn(n)?tab("tours","Туры",st.tours.length,`<i class="cv-dot ${run?.paused?"pause":""}" data-cv-tour-dot ${run?"":"hidden"} data-tip="${i18n(run?.paused?"Тур на паузе":"Тур идёт")}"></i>`,pfa(n,"tours")):""}</div>`;
}
// Смена вкладки — только содержимое панели, с проявлением; видео и джойстик не трогает
function cvSideTabSet(id,k){
  if(cvSideTab===k)return;cvSideTab=k;
  const n=find(id)?.n;if(!n)return;
  const body=document.querySelector("#main [data-cv-tab-body]"),tabs=document.querySelector("#main .cv-tabs");
  if(!body||!tabs){cvSidePaint(n,true);return}
  tabs.outerHTML=cvSideTabsHtml(n);
  body.innerHTML=k==="tours"?cvToursHtml(n):cvPresetListHtml(n);
  body.classList.remove("cv-in");void body.offsetWidth;body.classList.add("cv-in");
  document.getElementById("cv-tab-"+k)?.focus();mainSeen.html=null;
}
// Стрелки влево и вправо переключают вкладки, как в обычном tablist
function cvSideTabKey(id){const e=onEv.now;if(e.key!=="ArrowLeft"&&e.key!=="ArrowRight")return;e.preventDefault();e.stopPropagation();const n=find(id)?.n;if(n&&!cvToursOn(n))return;cvSideTabSet(id,cvSideTab==="pre"?"tours":"pre")}
// Боковая панель без перерисовки вкладки: тот же блок .cv, поэтому ширина колонки меняется плавно (transition),
// а видео не перезапускается. anim — новое содержимое проявляется; без него (правка в редакторе) — сразу.
function cvSidePaint(n,anim){
  const cv=document.querySelector("#main .cv"),inn=cv?.querySelector(".cv-side-in");
  if(document.querySelector("#main [data-live]")?.dataset.live!==n.id)return;// на экране другая камера: её вкладка нарисует своё
  if(!inn){gear();return}
  const ae=document.activeElement&&inn.contains(document.activeElement)?document.activeElement:null;
  const ed=cvTourEdit?.id===n.id,fk=ae?(ae.dataset.cvFk?`[data-cv-fk="${CSS.escape(ae.dataset.cvFk)}"]`:ae.getAttribute("aria-label")?`[aria-label="${CSS.escape(ae.getAttribute("aria-label"))}"]`:null):null;
  const keep=[...inn.querySelectorAll("[data-keep-scroll]")].map(el=>el.scrollTop);
  cv.classList.toggle("cv-editing",ed);
  inn.innerHTML=(ed?"":cvPtzHtml(n))+cvPresetsHtml(n);
  if(!anim)inn.querySelectorAll("[data-keep-scroll]").forEach((el,i)=>{if(keep[i]!=null)el.scrollTop=keep[i]});
  if(anim){inn.classList.remove("cv-in");void inn.offsetWidth;inn.classList.add("cv-in")}
  if(fk)inn.querySelector(fk)?.focus();
  mainSeen.html=null;
}
// Подсказка номера: переход и записанное положение (профиль vms.ptz/1 1.2: pan, tilt, zoom; полей нет — камера не сообщила)
function presetTip(p){
  if(p.savedOnDevice===false)return i18n("У пресета есть только имя. Камера не записала положение. Повернуть камеру и записать положение");
  const num=v=>(Math.round(v*100)/100||0).toLocaleString(uiLang==="en"?"en-US":"ru-RU"),pos=["pan","tilt","zoom"].every(k=>typeof p[k]==="number");
  return`${i18n("Повернуть камеру в этот пресет")}${pos?`. ${i18n("Положение")}: ${i18n("поворот по горизонтали")} ${num(p.pan)}, ${i18n("наклон")} ${num(p.tilt)}, ${i18n("зум")} ${num(p.zoom)}`:""}${p.savedOnDevice===true?`. ${i18n("Положение записано в камере")}`:""}`;
}
function cvPresetListHtml(n){
  const list=presetRows(n),nat=n.direct===false,off=n.online===false||nat,full=presetFree(n)==null;
  const rows=list.map(p=>`<li data-preset="${p.n}">
      <button type="button" class="cv-pn" ${p.savedOnDevice===false?"data-preset-nopos":""} ${off?"disabled":""} data-tip="${escHtml(presetTip(p))}" ${onEv("click",["cvPresetGo",`${n.id}`,p.n])}>${p.n}</button>
      <input value="${escHtml(p.name)}" placeholder="${escHtml(`${i18n("Пресет")} ${p.n}`)}" aria-label="${i18n("Имя пресета")} ${p.n}" ${onEv("change",["presetName",`${n.id}`,p.n,onEv.value])}>
      <button type="button" class="btn s btn-icon" data-preset-save ${off?"disabled":""} data-tip="${escHtml(nat?i18n("Камера за NAT. Связи с ней нет, поэтому здесь нельзя запомнить положение"):i18n("Записать в этот пресет нынешнее положение камеры"))}" aria-label="${i18n("Записать нынешнее положение")} ${p.n}" ${onEv("click",["cvPresetOverwrite",`${n.id}`,p.n])}>${lu("crosshair",14)}</button>
      <button type="button" class="btn s btn-icon" data-tip="${i18n("Удалить пресет")}" aria-label="${i18n("Удалить пресет")} ${p.n}" data-needs="deleteUnitPreset" ${onEv("click",["presetDel",`${n.id}`,p.n])}>${lu("trash",14)}</button></li>`).join("");
  // Правило 2 версии профиля: метка presets на каждом верхнем элементе списка — список рисуют и карточка, и смена вкладки
  const pf=pfa(n,"presets");
  return`${nat?`<p class="sub cv-nat" data-preset-nat${pf}>${i18n("Камера за NAT. Связи с ней нет, поэтому отсюда нельзя двигать камеру и запоминать положение. Подпись пресета можно")}</p>`:""}${list.length?`<ul class="cv-pl" data-cv-pl data-keep-scroll${pf}>${rows}</ul>`:`<p class="sub cv-pl-empty"${pf}>${i18n("Пресетов нет. Повернуть камеру и запомнить положение")}</p>`}
    <div class="cv-pre-add"${pf}><input data-cv-newname placeholder="${escHtml(full?i18n("Все номера заняты"):`${i18n("Пресет")} ${presetFree(n)}`)}" aria-label="${i18n("Имя нового пресета")}" ${full||off?"disabled":""} ${onEv("keydown",[".key","Enter"],["cvPresetNew",`${n.id}`])}>
      <button type="button" class="btn s pri" data-cv-preset-new ${full||off?"disabled":""} data-tip="${escHtml(full?i18n("Все номера заняты"):nat?i18n("Камера за NAT. Связи с ней нет, поэтому здесь нельзя запомнить положение"):i18n("Запомнить нынешнее положение камеры под следующим свободным номером"))}" data-needs="putUnitPreset" ${onEv("click",["cvPresetNew",`${n.id}`])}>${lu("plus",14)}${i18n("Запомнить")}</button></div>`;
}
// ── Туры PTZ: свойство tours камеры (профиль vms.ptz/1 1.3, пробел F40) ─────────────────────
// Тур — список точек «пресет, сколько стоять, скорость переезда», как PresetTour / TourSpot в ONVIF PTZ и туры Axxon One.
// Тур собирают из уже сохранённых пресетов, рядом с видео: пробный запуск видно в кадре.
// Значение сервера — unitProps.get(id).tours, значение черновика карточки — n.xprops.tours (строка плана «Туры PTZ»,
// «Применить» шлёт весь список шагом patch). Рабочий список st.tours собирается из значения черновика или сервера и
// пересобирается, когда оно изменилось не здесь: «Сбросить», ответ сервера. Поля консоли: точка {n, dwell, speed},
// afterManual resume|stop; запуск без оператора — idleTour и idleSec (на сервере — idleStartSec у одного тура).
// ЗАГЛУШКА: пуска, паузы и состояния тура в контракте нет (ждут API видео, ответ на запрос
// api/requests/2026-11-08-174207Z-mockup-camera-video-streams-tours-request.md, п. 4). Пуск и пробный круг — симуляция
// страницы (st.run); оператор взял джойстик — тур на паузе, через resumeSec без движения продолжает.
let cvTourEdit=null;
const cvTourState=new Map();
const CV_TOUR_KEYS=["id","name","steps","order","pauseSec","onManual","resumeSec","resumeFrom","idleStartSec"];
function cvToursSchema(n){return nodeProps(n).tours||null}
// Вкладка «Туры»: вид камеры объявил tours, и сервер отдаёт поле этой версии профиля
function cvToursOn(n){return!!cvToursSchema(n)&&!nodeFieldOff(n,"tours")}
// Только чтение: сервер не принимает правку свойства (Unit.writable через canWrite или readOnly в схеме вида)
function cvToursRo(n){return!canWrite(n,"tours")||!!cvToursSchema(n)?.readOnly}
function cvToursMax(n){const v=unitProps.get(n.id)?.tourMax;return Number.isInteger(v)?v:null}
function cvStepsMax(n){const v=unitProps.get(n.id)?.tourStepsMax;return Number.isInteger(v)?v:null}
// Значение черновика, а без него — сервера
function cvToursSrc(n){const x=n.xprops;return x&&Object.prototype.hasOwnProperty.call(x,"tours")?x.tours:unitProps.get(n.id)?.tours}
// Сервер → поля консоли. Поля тура, которых консоль не знает (новее профиля), лежат в _extra и уходят на сервер как есть
function cvTourFromWire(w){
  const extra={};Object.keys(w||{}).forEach(k=>{if(!CV_TOUR_KEYS.includes(k))extra[k]=w[k]});
  const t={id:String(w?.id??""),name:String(w?.name??""),order:w?.order==="random"?"random":"seq",pauseSec:Number.isInteger(w?.pauseSec)?w.pauseSec:0,
    afterManual:w?.onManual==="stop"?"stop":"resume",resumeSec:Number.isInteger(w?.resumeSec)?w.resumeSec:15,resumeFrom:w?.resumeFrom==="first"?"first":"same",
    steps:(Array.isArray(w?.steps)?w.steps:[]).map(x=>({n:+x?.preset||1,dwell:+x?.dwellSec||10,...(x?.speed!=null?{speed:+x.speed}:{})}))};
  if(Object.keys(extra).length)t._extra=extra;
  return t;
}
// Поля консоли → свойство схемы: поля в одном порядке (по нему сравнивают с сервером)
function cvTourWire(t,idleSec){
  const o={id:t.id,name:t.name.trim(),steps:t.steps.map(s=>({preset:s.n,dwellSec:s.dwell,...(s.speed!=null?{speed:s.speed}:{})})),
    order:t.order,pauseSec:Number.isFinite(+t.pauseSec)?+t.pauseSec:0,onManual:t.afterManual==="stop"?"stop":"pause",resumeSec:Number.isFinite(+t.resumeSec)?+t.resumeSec:15,resumeFrom:t.resumeFrom==="first"?"first":"same"};
  if(idleSec!=null)o.idleStartSec=idleSec;
  return t._extra?Object.assign(o,JSON.parse(JSON.stringify(t._extra))):o;
}
function cvToursWire(st){return st.tours.map(t=>cvTourWire(t,st.idleTour===t.id?st.idleSec:null))}
// Список со стороны сервера в виде консоли: по нему черновик решает, есть ли правка
function cvToursServer(n){return cvToursWire(cvToursSplit(unitProps.get(n.id)?.tours))}
function cvToursSplit(v){
  const list=(Array.isArray(v)?v:[]),tours=list.map(cvTourFromWire),idle=list.find(x=>x?.idleStartSec!=null);
  return{tours,idleTour:idle?String(idle.id):"",idleSec:idle?+idle.idleStartSec:120};
}
function cvToursOf(n){
  const raw=JSON.stringify(cvToursSrc(n)??null);let st=cvTourState.get(n.id);
  if(!st||st.raw!==raw){
    const run=st?.run;st=Object.assign({raw,run:null},cvToursSplit(cvToursSrc(n)));
    // Список собран заново (сброс, ответ сервера): идущий тур остаётся, если он ещё есть
    if(run){if(run.trial||st.tours.some(t=>t.id===run.tid))st.run=run;else if(run.timer)clearInterval(run.timer)}
    cvTourState.set(n.id,st);
  }
  return st;
}
// Список → черновик карточки: равный серверному значению снимает ключ (строки плана нет)
function cvToursCommit(n,st){
  const w=cvToursWire(st),x=n.xprops||(n.xprops={});
  if(JSON.stringify(w)===JSON.stringify(cvToursServer(n)))delete x.tours;else x.tours=w;
  st.raw=JSON.stringify(cvToursSrc(n)??null);
  // Редактор перерисовывает только боковую панель: подвал «Не применено» — сразу, не ждать кадра
  setD(true);cardFootRefresh();
}
// Строка плана «Туры PTZ»: что добавили, изменили, удалили; запуск без оператора
function cvToursDiffText(from,to){
  const a=cvToursSplit(from),b=cvToursSplit(to),was=new Map(a.tours.map(t=>[t.id,t])),out=[];
  b.tours.forEach(t=>{const w=was.get(t.id);
    if(!w)out.push(`${i18n("добавит")} «${t.name}»`);
    else if(JSON.stringify(w)!==JSON.stringify(t))out.push(`${i18n("изменит")} «${w.name}»${w.name!==t.name?` → «${t.name}»`:""}`)});
  a.tours.forEach(t=>{if(!b.tours.some(x=>x.id===t.id))out.push(`${i18n("удалит")} «${t.name}»`)});
  const idle=x=>{const t=x.tours.find(y=>y.id===x.idleTour);return t?`«${t.name}», ${i18n("через")} ${cvDur(x.idleSec)}`:"—"};
  if(idle(a)!==idle(b))out.push(`${i18n("сам, когда камерой не управляют")}: ${idle(b)}`);
  return out.join("; ")||i18n("без изменений");
}
function cvToursCount(v){const k=Array.isArray(v)?v.length:0;return k?`${k} ${i18n(plural(k,"тур|тура|туров"))}`:i18n("нет туров")}
function cvDur(s){s=Math.round(s);const m=Math.floor(s/60),r=s%60;return m?`${m} ${i18n("мин")}${r?` ${r} ${i18n("с")}`:""}`:`${r} ${i18n("с")}`}
function cvTourCycle(t){return t.steps.reduce((a,s)=>a+(+s.dwell||0),0)+(+t.pauseSec||0)}
function cvPresetLabel(n,no){const p=presetRows(n).find(x=>x.n===no);return p?(p.name||`${i18n("Пресет")} ${no}`):`${i18n("Пресет")} ${no} (${i18n("пресета нет")})`}
function cvTourProblems(n,t){
  const out=[],have=new Set(presetRows(n).map(p=>p.n));
  if(t.steps.length<2)out.push(i18n("В туре нужно не меньше двух точек"));
  t.steps.forEach((s,i)=>{
    if(!have.has(s.n))out.push(`${i18n("Точка")} ${i+1}: ${i18n("пресета")} ${s.n} ${i18n("больше нет")}`);
  });
  const mx=cvStepsMax(n);if(mx!=null&&t.steps.length>mx)out.push(`${i18n("Камера позволяет не больше")} ${mx} ${i18n(plural(mx,"точки|точек|точек"))} ${i18n("в туре")}`);
  if(!t.name.trim())out.push(i18n("Задать имя тура"));
  return out;
}
function cvToursHtml(n){
  const st=cvToursOf(n),off=n.online===false||n.direct===false,few=presetRows(n).length<2,ro=cvToursRo(n),mx=cvToursMax(n),full=mx!=null&&st.tours.length>=mx;
  if(mx===0)return`<p class="sub cv-pl-empty" data-tours-none>${i18n("Камера не поддерживает туры.")}</p>`;
  const run=st.run,why=ro?i18n("Сервер не принимает правку туров этой камеры"):full?`${i18n("Камера позволяет не больше")} ${mx} ${i18n(plural(mx,"тура|туров|туров"))}`:few?i18n("Нужно не меньше двух пресетов"):i18n("Собрать новый тур из пресетов");
  const rows=st.tours.map(t=>{
    const on=run?.tid===t.id,bad=cvTourProblems(n,t).length;
    return`<li class="cv-tr ${on?"on":""}" data-tour="${t.id}">
      <button type="button" class="btn s btn-icon cv-tr-go ${on?"pri":""}" ${off||bad?"disabled":""} data-tip="${escHtml(bad?i18n("Тур с ошибкой. Открыть и исправить"):on?i18n("Остановить тур"):i18n("Запустить тур"))}" aria-label="${escHtml(`${i18n(on?"Остановить тур":"Запустить тур")} ${t.name}`)}" ${onEv("click",["cvTourToggle",`${n.id}`,t.id])}>${on?lu("square",13):lu("circle-play",15)}</button>
      <button type="button" class="cv-tr-name" data-tip="${i18n("Изменить тур")}" ${onEv("click",["cvTourOpen",`${n.id}`,t.id])}><b>${escHtml(t.name)}</b>
        <small>${on?cvTourRunText(n,t,run):`${t.steps.length} ${i18n(plural(t.steps.length,"точка|точки|точек"))} · ${i18n("круг")} ${cvDur(cvTourCycle(t))}${t.order==="random"?` · ${i18n("случайно")}`:""}${st.idleTour===t.id?` · ${i18n("сам через")} ${cvDur(st.idleSec)}`:""}`}${bad?` · <span class="cv-bad">${i18n("ошибка")}</span>`:""}</small></button>
      <button type="button" class="btn s btn-icon" data-tip="${i18n("Удалить тур")}" aria-label="${escHtml(`${i18n("Удалить тур")} ${t.name}`)}" ${ro||pendingDelHas(`camtour:${n.id}/${t.id}`)?"disabled":""} ${onEv("click",["cvTourDel",`${n.id}`,t.id])}>${lu("trash",14)}</button>
      <button type="button" class="lk cv-tr-resume" data-tour-resume ${on&&run.paused?"":"hidden"} ${onEv("click",["cvTourResume",`${n.id}`])}>${lu("circle-play",13)}${i18n("Продолжить тур сейчас")}</button></li>`}).join("");
  return`${st.tours.length?`<ul class="cv-pl cv-trl" data-keep-scroll>${rows}</ul>`:`<p class="sub cv-pl-empty">${i18n(few?"Тур собирают из пресетов. Сначала запомнить хотя бы два пресета":"Туров нет. Тур водит камеру по пресетам по очереди")}</p>`}
    <div class="cv-pre-add"><button type="button" class="btn s pri" ${few||ro||full?"disabled":""} data-tip="${escHtml(why)}" ${onEv("click",["cvTourNew",`${n.id}`])}>${lu("plus",14)}${i18n("Тур")}</button></div>`;
}
function cvTourRunText(n,t,run){
  const s=t.steps[run.step];
  if(run.paused)return`<span class="cv-run pause">${i18n("пауза: камерой управляет оператор")}${run.resumeIn!=null?`. ${i18n("Продолжит через")} ${run.resumeIn} ${i18n("с")}`:""}</span>`;
  return`<span class="cv-run">${i18n("точка")} ${run.step+1} ${i18n("из")} ${t.steps.length} · «${escHtml(cvPresetLabel(n,s?.n))}» · ${i18n("ещё")} ${run.left} ${i18n("с")}</span>`;
}
// Запуск тура (и пробный запуск из редактора): тик раз в секунду двигает точки; переход — только подпись
// Тур у каждой камеры свой: таймер живёт в st.run.timer, а рисует тик только вкладку своей камеры
function cvTourOnScreen(id){return document.querySelector("#main [data-live]")?.dataset.live===id&&!!document.querySelector("#main .cv")}
function cvTourToggle(id,tid){
  const n=find(id)?.n;if(!n)return;const st=cvToursOf(n);
  if(st.run?.tid===tid){cvTourHalt(st);toast(i18n("Консоль остановила тур"));cvSidePaint(n);cvTourOvSync(n);return}
  const t=st.tours.find(x=>x.id===tid);if(!t)return;
  cvTourStart(n,st,t);
  toast(`${i18n("Консоль запустила тур")} «${t.name}». ${i18n("В API нет пуска тура и перехода в пресет. На стенде камеру по точкам ведёт симуляция")}`);
}
function cvTourStart(n,st,t,trial){
  cvTourHalt(st);
  st.run={tid:t.id,step:0,left:+t.steps[0].dwell||10,paused:false,resumeIn:null,trial:!!trial,id:n.id,tour:trial?t:null};
  st.run.timer=setInterval(()=>cvTourTick(n.id),1000);
  cvSidePaint(n);cvTourOvSync(n);
}
function cvTourHalt(st){if(st?.run?.timer)clearInterval(st.run.timer);if(st)st.run=null}
function cvTourOfRun(st){return st.run?.tour||st.tours.find(x=>x.id===st.run?.tid)}
function cvTourTick(id){
  const n=find(id)?.n,st=n&&cvToursOf(n),r=st?.run;if(!r)return;
  const t=cvTourOfRun(st),here=cvTourOnScreen(id);
  // Точек не осталось (их убрали в редакторе во время пробного круга) — тур останавливается
  if(!t||!t.steps.length){cvTourHalt(st);cvSidePaint(n);cvTourOvSync(n);return}
  if(r.paused){
    if(cvMove?.id===id)r.resumeIn=null;
    else if(r.resumeIn==null){if(t.afterManual==="stop"){cvTourHalt(st);if(here)toast(i18n("Консоль остановила тур: камерой управлял оператор"));cvSidePaint(n);cvTourOvSync(n);return}r.resumeIn=+t.resumeSec||15}
    else if(--r.resumeIn<=0){r.paused=false;r.resumeIn=null;if(t.resumeFrom==="first"){r.step=0;r.left=+t.steps[0].dwell||10}}
  }else if(--r.left<=0){
    if(r.trial&&r.step>=t.steps.length-1){cvTourHalt(st);if(here)toast(i18n("Камера прошла пробный круг"));cvSidePaint(n);cvTourOvSync(n);return}
    r.step=t.order==="random"?Math.floor(Math.random()*t.steps.length):(Math.min(r.step,t.steps.length-1)+1)%t.steps.length;
    r.left=(+t.steps[r.step].dwell||10)+(r.step===0?+t.pauseSec||0:0);
  }
  cvTourPaintRun(n,st,t);
}
// Тик не перерисовывает всю вкладку: только строку тура, строку редактора и подпись на видео
function cvTourPaintRun(n,st,t){
  if(!cvTourOnScreen(n.id))return;
  const r=st.run;
  const sm=document.querySelector(`#main [data-tour="${t.id}"] .cv-tr-name small`);if(sm&&r)sm.innerHTML=cvTourRunText(n,t,r);
  document.querySelectorAll("#main [data-tstep]").forEach(li=>li.classList.toggle("on",!!r&&+li.dataset.tstep===r.step&&!r.paused));
  const ov=document.querySelector("#main [data-cv-tour-ov]");
  if(ov){ov.hidden=!r;ov.classList.toggle("pause",!!r?.paused);ov.textContent=cvTourOvText(n,st)}
  const rb=document.querySelector(`#main [data-tour="${t.id}"] [data-tour-resume]`);if(rb)rb.hidden=!r?.paused;
  const dot=document.querySelector("#main [data-cv-tour-dot]");if(dot){dot.hidden=!r;dot.classList.toggle("pause",!!r?.paused)}
}
function cvTourResume(id){const n=find(id)?.n,st=n&&cvTourState.get(n.id),r=st?.run;if(!r||!r.paused||cvMove?.id===id)return;r.paused=false;r.resumeIn=null;const t=cvTourOfRun(st);if(t)cvTourPaintRun(n,st,t)}
// Подпись в углу видео: какой тур идёт и где камера сейчас
function cvTourOvText(n,st){
  const r=st.run,t=r&&cvTourOfRun(st);if(!t)return"";
  if(r.paused)return`${i18n("Тур на паузе")}${r.resumeIn!=null?`. ${i18n("Продолжит через")} ${r.resumeIn} ${i18n("с")}`:""}`;
  return`${r.trial?i18n("Пробный круг"):i18n("Тур")} «${t.name}» · ${r.step+1}/${t.steps.length} ${cvPresetLabel(n,t.steps[r.step]?.n)} · ${r.left} ${i18n("с")}`;
}
function cvTourOvSync(n){if(!cvTourOnScreen(n.id))return;const ov=document.querySelector("#main [data-cv-tour-ov]"),st=cvToursOf(n);if(ov){ov.hidden=!st.run;ov.classList.toggle("pause",!!st.run?.paused);ov.textContent=cvTourOvText(n,st)}}
function cvTourOvHtml(n){const st=cvToursOf(n),r=st.run;return`<span class="cv-tour-ov ${r?.paused?"pause":""}" data-cv-tour-ov ${r?"":"hidden"}>${escHtml(cvTourOvText(n,st))}</span>`}
// Джойстик во время тура: пауза; отпустили — отсчёт до продолжения
function cvTourManual(id){
  const n=find(id)?.n,st=n&&cvTourState.get(n.id),r=st?.run;if(!r||r.paused)return;
  r.paused=true;r.resumeIn=null;const t=cvTourOfRun(st);if(t)cvTourPaintRun(n,st,t);
}

// ── Редактор тура: в той же панели, видео остаётся на экране ───────────────
function cvTourNew(id){
  const n=find(id)?.n;if(!n)return;const st=cvToursOf(n),p=presetRows(n);
  // id — имя тура для команды правила ptz.tour: новый тур не берёт id удалённого, иначе правило запустит не тот тур
  const k=Date.now().toString(36);
  cvTourEditStart(n,{id:"t"+k,name:`${i18n("Тур")} ${st.tours.length+1}`,order:"seq",pauseSec:0,afterManual:"resume",resumeSec:15,resumeFrom:"same",steps:p.slice(0,2).map(x=>({n:x.n,dwell:10,speed:50}))},true);
  requestAnimationFrame(()=>document.querySelector("#main [data-tour-name]")?.select());
}
function cvTourOpen(id,tid){const n=find(id)?.n,t=n&&cvToursOf(n).tours.find(x=>x.id===tid);if(!t)return;cvTourEditStart(n,JSON.parse(JSON.stringify(t)),false)}
// Копия тура и настройка «сам, когда камерой не управляют»; orig — чтобы «Отмена» спросила только при правках
function cvTourEditStart(n,t,isNew){
  const st=cvToursOf(n);
  cvTourEdit={id:n.id,isNew,t,idle:st.idleTour===t.id,idleSec:st.idleSec};
  cvTourEdit.orig=cvTourEditSnap();
  cvSidePaint(n,true);
}
function cvTourEditSnap(){const e=cvTourEdit;return JSON.stringify([e.t,e.idle,e.idleSec])}
function cvTourEditorHtml(n,t){
  const pre=presetRows(n),st=cvToursOf(n),trial=st.run?.trial&&st.run.tid===t.id,probs=cvTourProblems(n,t),smx=cvStepsMax(n),ro=cvToursRo(n);
  const opt=(cur)=>pre.map(p=>`<option value="${p.n}" ${p.n===cur?"selected":""}>${p.n} · ${escHtml(p.name||`${i18n("Пресет")} ${p.n}`)}</option>`).join("")+(pre.some(p=>p.n===cur)?"":`<option value="${cur}" selected>${cur} · ${i18n("пресета нет")}</option>`);
  const steps=t.steps.map((s,i)=>`<li data-tstep="${i}" class="${trial&&st.run.step===i?"on":""}">
      <span class="cv-ts-no">${i+1}</span>
      <select aria-label="${i18n("Пресет точки")} ${i+1}" ${onEv("change",["cvStepSet",i,"n",onEv.value])}>${opt(s.n)}</select>
      <span class="cv-num"><input type="number" min="${cvTourLim(n,"dwellSec",true)[0]}" max="${cvTourLim(n,"dwellSec",true)[1]??""}" value="${s.dwell}" aria-label="${i18n("Сколько секунд стоять в точке")} ${i+1}" ${onEv("change",["cvStepSet",i,"dwell",onEv.value])}><small>${i18n("с")}</small></span>
      <select aria-label="${i18n("Скорость переезда в точку")} ${i+1}" ${onEv("change",["cvStepSet",i,"speed",onEv.value])}>${`<option value="" ${s.speed==null?"selected":""}>${i18n("скорость камеры")}</option>`+[[25,"медленно"],[50,"средне"],[100,"быстро"]].map(([v,l])=>`<option value="${v}" ${+s.speed===v?"selected":""}>${i18n(l)}</option>`).join("")+(s.speed==null||[25,50,100].includes(+s.speed)?"":`<option value="${+s.speed}" selected>${+s.speed} %</option>`)}</select>
      <span class="cv-ts-mv"><button type="button" class="btn s btn-icon" ${i?"":"disabled"} data-tip="${i18n("Выше")}" aria-label="${i18n("Точку")} ${i+1} ${i18n("выше")}" ${onEv("click",["cvStepMove",i,-1])}>${lu("arrow-up",13)}</button><button type="button" class="btn s btn-icon" ${i<t.steps.length-1?"":"disabled"} data-tip="${i18n("Ниже")}" aria-label="${i18n("Точку")} ${i+1} ${i18n("ниже")}" ${onEv("click",["cvStepMove",i,1])}>${lu("arrow-down",13)}</button><button type="button" class="btn s btn-icon" data-tip="${i18n("Убрать точку")}" aria-label="${i18n("Убрать точку")} ${i+1}" ${onEv("click",["cvStepDel",i])}>${lu("x",13)}</button></span>
    </li>`).join("");
  return`<div class="cv-te" data-cv-te>
    <div class="cv-te-h"><button type="button" class="lk" ${onEv("click",["cvTourClose"])}>${lu("chevron-left",13)}${i18n("Туры")}</button><input data-tour-name value="${escHtml(t.name)}" aria-label="${i18n("Имя тура")}" ${onEv("input",["cvTourSetF","name",onEv.value])}></div>
    <div class="cv-ts-hd" aria-hidden="true"><span></span><span>${i18n("Пресет")}</span><span>${i18n("Стоять")}</span><span>${i18n("Переезд")}</span><span></span></div>
    <ol class="cv-ts" data-keep-scroll>${steps}</ol>
    <div class="cv-ts-foot"><button type="button" class="btn s cv-ts-add" ${pre.length&&!(smx!=null&&t.steps.length>=smx)?"":"disabled"} ${smx!=null&&t.steps.length>=smx?`data-tip="${escHtml(`${i18n("Камера позволяет не больше")} ${smx} ${i18n(plural(smx,"точки|точек|точек"))} ${i18n("в туре")}`)}"`:""} ${onEv("click",["cvStepAdd"])}>${lu("plus",13)}${i18n("Точка")}</button><span class="sub">${t.steps.length} ${i18n(plural(t.steps.length,"точка|точки|точек"))} · ${i18n("круг")} ${cvDur(cvTourCycle(t))} ${i18n("без учёта переездов")}</span></div>
    <div class="cv-te-more ${cvTourEdit.more?"open":""}" data-cv-more>
      <button type="button" class="cv-te-mh" aria-expanded="${!!cvTourEdit.more}" aria-controls="cv-te-g" data-tip="${i18n(cvTourEdit.more?"Свернуть параметры тура":"Показать параметры тура")}" ${onEv("click",["cvTourMore"])}>${lu("chevron-right",14)}<span><b>${i18n("Параметры тура")}</b><small data-cv-more-sum>${escHtml(cvTourSumText(t))}</small></span></button>
      <div class="cv-te-mb" data-keep-scroll="te-more"><div class="cv-te-mi">
    <div class="cv-te-g" id="cv-te-g">
      <label>${i18n("Порядок")}<select data-cv-fk="te-order" ${onEv("change",["cvTourSetF","order",onEv.value])}><option value="seq" ${t.order==="seq"?"selected":""}>${i18n("по списку")}</option><option value="random" ${t.order==="random"?"selected":""}>${i18n("случайно")}</option></select></label>
      <label>${i18n("Пауза между кругами")}<span class="cv-num"><input type="number" min="0" value="${t.pauseSec}" data-cv-fk="te-pauseSec" ${onEv("change",["cvTourSetF","pauseSec",onEv.value])}><small>${i18n("с")}</small></span></label>
      <label>${i18n("Оператор взял управление")}<select data-cv-fk="te-afterManual" ${onEv("change",["cvTourSetF","afterManual",onEv.value])}><option value="resume" ${t.afterManual==="resume"?"selected":""}>${i18n("пауза, потом продолжить")}</option><option value="stop" ${t.afterManual==="stop"?"selected":""}>${i18n("остановить тур")}</option></select></label>
      ${t.afterManual==="resume"?`<label>${i18n("Продолжить, когда камерой не управляют")}<span class="cv-num"><input type="number" min="5" value="${t.resumeSec}" data-cv-fk="te-resumeSec" ${onEv("change",["cvTourSetF","resumeSec",onEv.value])}><small>${i18n("с")}</small></span></label>
      <label>${i18n("Продолжить с")}<select data-cv-fk="te-resumeFrom" ${onEv("change",["cvTourSetF","resumeFrom",onEv.value])}><option value="same" ${t.resumeFrom!=="first"?"selected":""}>${i18n("той же точки")}</option><option value="first" ${t.resumeFrom==="first"?"selected":""}>${i18n("первой точки")}</option></select></label>`:""}
      ${cvTourIdleHtml(n,t)}
    </div>
      </div></div>
    </div>
    ${probs.length?`<ul class="cv-warn">${probs.map(x=>`<li>${escHtml(x)}</li>`).join("")}</ul>`:""}
    <div class="cv-te-f"><button type="button" class="btn s" ${probs.length?"disabled":""} data-tip="${i18n("Пройти один круг и остановиться. Камера идёт по точкам, видно в кадре")}" ${onEv("click",["cvTourTrial"])}>${trial?lu("square",13):lu("circle-play",14)}${i18n(trial?"Остановить":"Проверить круг")}</button><span class="cv-h-sp"></span><button type="button" class="btn s" ${onEv("click",["cvTourClose"])}>${i18n("Отмена")}</button><button type="button" class="btn s pri" ${probs.length||ro?"disabled":""} ${ro?`data-tip="${i18n("Сервер не принимает правку туров этой камеры")}"`:""} ${onEv("click",["cvTourSave"])}>${i18n("Добавить в план")}</button></div>
  </div>`;
}
// Сам, когда камерой не управляют: так может запускаться только один тур камеры (как AutoStart в ONVIF)
function cvTourIdleHtml(n,t){
  const e=cvTourEdit,st=cvToursOf(n),other=st.idleTour&&st.idleTour!==t.id?st.tours.find(x=>x.id===st.idleTour):null;
  return`<label class="cv-te-idle"><span class="cv-chk"><input type="checkbox" ${e.idle?"checked":""} data-cv-fk="te-idle" ${onEv("change",["cvTourIdleSet","idle",onEv.checked])}>${i18n("Запускать сам, когда камерой не управляют")}</span>${e.idle?`<span class="cv-num"><input type="number" min="10" value="${e.idleSec}" aria-label="${i18n("Через сколько секунд без управления запускать тур")}" ${onEv("change",["cvTourIdleSet","idleSec",onEv.value])}><small>${i18n("с")}</small></span>`:""}</label>
    ${e.idle&&other?`<p class="sub cv-te-note">${i18n("Сейчас так запускается тур")} «${escHtml(other.name)}». ${i18n("Этот тур заменит его")}</p>`:""}`;
}
function cvTourIdleSet(k,v){const e=cvTE();if(!e)return;cvTourEdit[k]=k==="idleSec"?Math.max(10,Math.round(+v)||cvTourEdit.idleSec):!!v;cvSidePaint(e.n)}
// Сводка параметров тура одной строкой: видно, что настроено, и поля не занимают место точек
function cvTourSumText(t){
  const e=cvTourEdit,p=[i18n(t.order==="random"?"случайно":"по списку"),+t.pauseSec?`${i18n("пауза между кругами")} ${cvDur(+t.pauseSec)}`:i18n("без паузы между кругами"),
    t.afterManual==="stop"?i18n("оператор останавливает тур"):`${i18n("оператор: пауза")} ${cvDur(+t.resumeSec)}, ${i18n(t.resumeFrom==="first"?"потом с первой точки":"потом с той же точки")}`];
  if(e?.idle)p.push(`${i18n("сам через")} ${cvDur(e.idleSec)}`);
  return p.join(" · ");
}
// Раскрыть или свернуть параметры: класс на том же блоке, поэтому высота меняется плавно
function cvTourMore(){
  if(!cvTourEdit)return;cvTourEdit.more=!cvTourEdit.more;
  const box=document.querySelector("#main [data-cv-more]");if(!box){const e=cvTE();if(e)cvSidePaint(e.n);return}
  box.classList.toggle("open",cvTourEdit.more);
  const b=box.querySelector(".cv-te-mh");b.setAttribute("aria-expanded",String(cvTourEdit.more));b.dataset.tip=i18n(cvTourEdit.more?"Свернуть параметры тура":"Показать параметры тура");
  mainSeen.html=null;
}
function cvTE(){const n=cvTourEdit&&find(cvTourEdit.id)?.n;return n?{n,t:cvTourEdit.t}:null}
// Пределы чисел тура — из схемы tours вида камеры (профиль vms.ptz/1 1.3): консоль не шлёт то, что сервер отклонит
function cvTourLim(n,k,step){const ps=cvToursSchema(n)?.items?.properties||{},p=step?ps.steps?.items?.properties?.[k]:ps[k];
  const d={pauseSec:[0,null],resumeSec:[5,null],dwellSec:[1,3600]}[k]||[0,null];return[p?.minimum??d[0],p?.maximum??d[1]]}
function cvTourClamp(n,k,v,old,step){const[lo,hi]=cvTourLim(n,k,step),x=Math.round(+v);if(!Number.isFinite(x)||String(v).trim()==="")return old;return Math.min(hi??Infinity,Math.max(lo,x))}
function cvTourSetF(k,v){const e=cvTE();if(!e)return;e.t[k]=["pauseSec","resumeSec"].includes(k)?cvTourClamp(e.n,k,v,e.t[k]):v;if(k!=="name")cvSidePaint(e.n);else{const b=document.querySelector("#main .cv-te-f .pri");const p=cvTourProblems(e.n,e.t);if(b)b.disabled=!!p.length||cvToursRo(e.n)}}
function cvStepSet(i,k,v){const e=cvTE();if(!e||!e.t.steps[i])return;const was=e.t.steps[i][k];e.t.steps[i][k]=k==="dwell"?cvTourClamp(e.n,"dwellSec",v,was,true):k==="speed"&&v===""?undefined:+v;if(k==="speed"&&v==="")delete e.t.steps[i].speed;cvSidePaint(e.n)}
function cvStepMove(i,by){const e=cvTE();if(!e)return;const s=e.t.steps,j=i+by;if(j<0||j>=s.length)return;[s[i],s[j]]=[s[j],s[i]];cvSidePaint(e.n);requestAnimationFrame(()=>{const li=document.querySelector(`#main [data-tstep="${j}"]`);li?.classList.add("acc-flash");li?.querySelector(by<0?".cv-ts-mv button:first-child":".cv-ts-mv button:nth-child(2)")?.focus()})}
function cvStepDel(i){const e=cvTE();if(!e)return;e.t.steps.splice(i,1);cvSidePaint(e.n)}
function cvStepAdd(){
  const e=cvTE();if(!e)return;const p=presetRows(e.n),last=e.t.steps[e.t.steps.length-1];
  const next=p.find(x=>x.n>(last?.n??0))||p.find(x=>x.n!==last?.n)||p[0];if(!next)return;
  e.t.steps.push({n:next.n,dwell:last?.dwell||10,speed:last?.speed||50});cvSidePaint(e.n);
  requestAnimationFrame(()=>document.querySelector(`#main [data-tstep="${e.t.steps.length-1}"]`)?.scrollIntoView({block:"nearest"}));
}
function cvTourTrial(){
  const e=cvTE();if(!e)return;const st=cvToursOf(e.n);
  if(st.run?.trial){cvTourHalt(st);cvSidePaint(e.n);cvTourOvSync(e.n);return}
  cvTourStart(e.n,st,e.t,true);
}
// Закрыть редактор. Есть несохранённые правки — сначала спросить
function cvTourClose(){
  const e=cvTE();if(!e){cvTourEdit=null;gear();return}
  const go=()=>{const st=cvToursOf(e.n);if(st.run?.trial)cvTourHalt(st);cvTourEdit=null;cvSidePaint(e.n,true);cvTourOvSync(e.n)};
  if(cvTourEditSnap()===cvTourEdit.orig){go();return}
  askConfirm("Закрыть без правок?",i18n("Консоль не добавит правки тура в план"),"",i18n("Закрыть"),go,{cancelLabel:"Вернуться"});
}
function cvTourSave(){
  const e=cvTE();if(!e||cvTourProblems(e.n,e.t).length||cvToursRo(e.n))return;const st=cvToursOf(e.n);
  if(st.run?.trial){cvTourHalt(st);cvTourOvSync(e.n)}
  const i=st.tours.findIndex(x=>x.id===e.t.id);if(i<0)st.tours.push(e.t);else st.tours[i]=e.t;
  if(cvTourEdit.idle){st.idleTour=e.t.id;st.idleSec=cvTourEdit.idleSec}else if(st.idleTour===e.t.id)st.idleTour="";
  cvTourEdit=null;cvToursCommit(e.n,st);cvSidePaint(e.n,true);toast(`${i18n("Консоль добавила в план тур")} «${e.t.name}»`);
  requestAnimationFrame(()=>{const li=document.querySelector(`#main [data-tour="${e.t.id}"]`);li?.classList.add("acc-flash")});
}
// Удаление тура: подтверждение, затем отсчёт с «Отменить»; после отсчёта тур уходит из черновика, и удаление ждёт «Применить»
function cvTourDel(id,tid){
  const n=find(id)?.n,st=n&&cvToursOf(n),t=st?.tours.find(x=>x.id===tid);if(!t)return;
  const key=`camtour:${id}/${tid}`;
  if(pendingDelHas(key)){toast("Консоль удалит тур после отсчёта. Чтобы отменить, нажать «Отменить» в уведомлении");return}
  askConfirm("Удалить тур?",`<ul class="bk-del"><li>${i18n("Консоль удалит тур")} «${escHtml(t.name)}» ${i18n("после «Применить»")}</li>${st.idleTour===tid?`<li>${i18n("Когда камерой не управляют, камера останется на месте")}</li>`:""}<li>${i18n("Пресеты и другие туры останутся")}</li><li>${i18n("До «Применить» тур вернёт «Сбросить» внизу")}</li></ul>`,"",i18n("Удалить"),()=>scheduleDelete([key],{label:`${i18n("Тур")} «${t.name}»`,cancel:paint,commit:()=>{
    const n2=find(id)?.n,st2=n2&&cvToursOf(n2);if(!st2||!st2.tours.some(x=>x.id===tid)){paint();return}
    if(cvToursRo(n2)){toast(`${i18n("Консоль не удалила тур")} «${t.name}». ${i18n("Сервер не принимает правку туров этой камеры")}`);paint();return}
    if(!camCardOpenFor(id)){toast(`${i18n("Консоль не удалила тур")} «${t.name}». ${i18n("Карточка камеры закрыта. Чтобы удалить, открыть камеру и удалить снова")}`);paint();return}
    if(st2.run?.tid===tid)cvTourHalt(st2);st2.tours=st2.tours.filter(x=>x.id!==tid);if(st2.idleTour===tid)st2.idleTour="";cvToursCommit(n2,st2);paint();
    toast(`${i18n("Консоль удалит тур")} «${t.name}» ${i18n("после «Применить»")}. ${i18n("До «Применить» тур вернёт «Сбросить» внизу")}`);
  }}),{html:true,typeCount:1});
}
function cvPresetNew(id){
  const n=find(id)?.n;if(!n||n.direct===false||n.online===false)return;
  const no=presetFree(n);if(no==null){toast(i18n("Все номера заняты"));return}
  const name=String(document.querySelector("#main [data-cv-newname]")?.value||"").trim();
  const at=cvSimSnap(id);API.put(`/units/${id}/presets/${no}`,{}).then(r=>{hwApplyUnit(r);cvSimRemember(id,no,at);return name?API.put(`/units/${id}/presets/${no}`,{name}).then(hwApplyUnit):null}).then(()=>{gear();toast(`${i18n("Пресет")} ${no}${name?` «${name}»`:""}: ${i18n("положение запомнено")}`);requestAnimationFrame(()=>cvPresetFlash(no))}).catch(e=>{toast(problemText(e,n));gear()});
}
function cvPresetFlash(no){const li=document.querySelector(`#main [data-cv-pl] [data-preset="${no}"]`);if(!li)return;li.scrollIntoView({block:"nearest"});li.classList.remove("acc-flash");void li.offsetWidth;li.classList.add("acc-flash")}
function cvPresetOverwrite(id,no){
  const n=find(id)?.n,p=n&&presetRows(n).find(x=>x.n===no);if(!p)return;
  // Положения у пресета нет (профиль 1.2, savedOnDevice: false) — терять нечего, вопрос не нужен
  if(p.savedOnDevice===false){presetSave(id,no);return}
  const name=p.name||`${i18n("Пресет")} ${no}`;
  askConfirm("Записать новое положение?",`<ul class="bk-del"><li>${i18n("Консоль запишет в пресет")} «${escHtml(name)}» ${i18n("нынешнее положение камеры")}</li><li>${i18n("Прежнее положение пресета пропадёт")}</li><li>${i18n("Правила с этим номером будут наводить камеру в новое положение")}</li></ul>`,"",i18n("Записать"),()=>presetSave(id,no),{html:true});
}
// ЗАГЛУШКА: команда камеры preset — только шагом правила (ruleOnly, POST /units/{uid}/actions/preset → 404)
function cvPresetGo(id,no){
  const n=find(id)?.n,p=n&&presetRows(n).find(x=>x.n===no);if(!p)return;
  // Пресет только с именем (vms.ptz/1 1.2, savedOnDevice: false): положения нет — поворачивать некуда
  if(p.savedOnDevice===false){toast(i18n("У пресета нет положения. Сначала записать положение"));return}
  document.querySelectorAll("#main [data-cv-pl] li").forEach(li=>li.classList.toggle("on",+li.dataset.preset===no));
  cvSimGo(id,no);
  toast(`${i18n("Камера поворачивается в пресет")} «${p.name||`${i18n("Пресет")} ${no}`}». ${i18n("Прототип: в API нет такой команды. На стенде камеру поворачивает симуляция")}`);
}

// ── Tag&Track Pro: обзорные камеры и калибровка (свойство tagTrack камеры, профиль vms.ptz/1 1.4, пробел A10) ──
// Как в Axxon One (документы PTZ и Tag&Track Pro): к PTZ-камере привязывают обзорные камеры; у каждой — точки
// калибровки: PTZ навели на место, на кадре обзорной камеры нажали то же место. Точек нужно не меньше 6 (лучше 6–10),
// не на одной линии, по всему кадру, на одной плоскости (пол, земля). Без 6 точек камера не привязана.
// Режим слежения («Приоритет» в Axxon One) и время на одном объекте («Switch Frequency») — у PTZ-камеры.
// Значение — свойство камеры tagTrack: правки идут в черновик карточки (n.xprops) и в план, как туры. Рабочий вид страницы
// (ttOf) собирается из черновика или значения сервера и пересобирается, когда они меняются.
// Кадр обзорной камеры на стенде — та же панорама, что у симуляции PTZ (cvSimDraw): камеры стоят рядом, поэтому
// точка обзорного кадра соответствует углу поворота PTZ, и проверку калибровки видно в кадре PTZ.
const TT_MODES=[
  ["off","Выключено","Камера не следит за объектами. Оператор поворачивает камеру сам"],
  ["manual","Вручную","Оператор выбирает трек объекта в окне видео. Камера следит только за этим объектом"],
  ["auto","Автоматически","Камера следит за всеми объектами в кадре обзорных камер по очереди"],
  ["userPriority","Приоритет оператора","Камера следит за всеми объектами по очереди. Если оператор выбрал трек, камера следит только за ним. Рекомендуем этот порядок"],
  ["ptzPriority","Ручное управление PTZ","Камера следит за объектами сама. Если оператор взял управление, камера ждёт, потом снова следит"]
];
// Число точек калибровки — из схемы (tagTrack.overviews[].points: minItems, maxItems); пока схемы нет — 6 и 10
let TT_MIN=6,TT_REC=10;
function ttLimSync(n){const p=nodeProps(n).tagTrack?.properties?.overviews?.items?.properties?.points;if(p){TT_MIN=p.minItems??TT_MIN;TT_REC=p.maxItems??TT_REC}}
const ttState=new Map();   // uid камеры → {key: JSON значения, st: рабочий вид}
let cvCalib=null;
// Вид обзорной камеры на стенде: куда смотрит и какой угол охватывает (широкий, как у обзорной камеры). Учебные камеры
// смотрят туда, где стоят их точки в наборе (api/fixtures/demo.json); остальные — по хешу uid
const ttViews=new Map(),TT_VIEW_AT={"Парковка":125,"Переговорная":250,"Склад офиса":30};
function ttOvView(uid){
  if(ttViews.has(uid))return ttViews.get(uid);
  const at=TT_VIEW_AT[find(uid)?.n?.name];
  let h=0;for(const c of String(uid))h=(h*31+c.charCodeAt(0))%360;
  return{p:at??h,t:-5,z:64/90,f:0};
}
// Точка кадра (доли ширины и высоты) → угол на панораме стенда: обратная проекция cvSimDraw
function ttOvAngle(v,x,y){const hf=CV_SIM.fov/v.z,vf=hf*360/640;return{p:(v.p+(x-.5)*hf+360)%360,t:v.t-(y-.5)*vf}}
// Единицы точки: страница хранит углы панорамы стенда (p 0–360°, t в градусах, z — кратность), контракт — доли
// (pan и tilt −1…1, zoom 0…1). Одна пара функций на всё: чтение значения сервера и запись в черновик
const ttR4=v=>Math.round(v*1e4)/1e4,TT_TILT_DEG=80;
function ttPtToWire(q){return{x:ttR4(q.x),y:ttR4(q.y),pan:ttR4(cvSimWrap(q.p)/180),tilt:ttR4(Math.max(-1,Math.min(1,q.t/TT_TILT_DEG))),zoom:ttR4(Math.max(0,Math.min(1,Math.log(q.z)/Math.log(CV_SIM.zMax))))}}
function ttPtFromWire(w){return{x:w.x,y:w.y,p:(w.pan*180+360)%360,t:w.tilt*TT_TILT_DEG,z:Math.exp(w.zoom*Math.log(CV_SIM.zMax))}}
// Рабочий вид: tested — «калибровку проверили» (checkedAt), at — когда
function ttFromWire(w){
  const t=w||{};
  return{mode:t.mode||"off",freq:t.objectTimeSec??null,ovs:(t.overviews||[]).map(o=>({cam:o.uid,tested:!!o.checkedAt,at:o.checkedAt||null,pts:(o.points||[]).map(ttPtFromWire)}))};
}
function ttToWire(st){
  return{mode:st.mode,...(st.freq!=null?{objectTimeSec:st.freq}:{}),overviews:st.ovs.map(o=>({uid:o.cam,points:o.pts.map(ttPtToWire),...(o.tested?{checkedAt:o.at||(o.at=new Date().toISOString())}:{})}))};
}
// Значение камеры сейчас: черновик карточки, а без него — значение сервера
function ttWireNow(n){
  const x=n.xprops;
  return x&&Object.prototype.hasOwnProperty.call(x,"tagTrack")?x.tagTrack:unitProps.get(n.id)?.tagTrack;
}
function ttOf(n){
  ttLimSync(n);
  const w=ttWireNow(n),key=JSON.stringify(w??null),c=ttState.get(n.id);
  if(c&&c.key===key)return c.st;
  const st=ttFromWire(w);ttState.set(n.id,{key,st});return st;
}
// Правка рабочего вида → черновик карточки. Значение, равное значению сервера, из черновика уходит
function ttCommit(n){
  const st=ttOf(n),w=ttToWire(st),fromSrv=unitProps.get(n.id)?.tagTrack;
  xpropsEnsure(n);
  if(JSON.stringify(w)===JSON.stringify(ttToWire(ttFromWire(fromSrv))))delete n.xprops.tagTrack;else n.xprops.tagTrack=w;
  ttState.set(n.id,{key:JSON.stringify(ttWireNow(n)??null),st});
  ttErrs.delete(n.id);
  setD(true);
}
// Отказы сервера при проверке правки (POST /units/validate): указатель /properties/tagTrack/overviews/<i>/uid или …/points
const ttSchema=n=>nodeProps(n).tagTrack?.properties||{};
const ttErrs=new Map();   // uid камеры → [{uid: обзорная камера, at: uid | points, text}]
// Отказ сервера у обзорной камеры или у её точек — текстом на карточке и в калибровке
function ttErrLines(n,peer){return(ttErrs.get(n.id)||[]).filter(e=>e.uid===peer).map(e=>`<div class="tt-card-t cv-bad" role="alert" data-tt-err="${e.at}">${escHtml(e.text)}</div>`).join("")}
function ttErrText(n,e){
  const m=/^\/properties\/tagTrack\/overviews\/(\d+)\/(uid|points)/.exec(e.field||"");
  if(!m)return null;
  const o=ttOf(n).ovs[+m[1]],k=e.params?.keyword,r=e.params?.reason,sp=e.params?.space;
  const why=m[2]==="uid"?i18n(r==="unknown"?"Камеры нет. Выбрать другую камеру.":"Эта камера не может быть обзорной: она поворачивается или это та же камера."):
    r==="collinear"?i18n(sp==="ptz"?"Положения PTZ лежат на одной линии. Навести камеру в точки по всему кадру.":"Точки стоят на одной линии. Поставить точки по всему кадру."):
    (k==="minItems"||k==="maxItems")?i18n("Поставить от {lo} до {hi} точек. Сейчас точек: {n}.").replace("{lo}",TT_MIN).replace("{hi}",TT_REC).replace("{n}",o?.pts.length??0):(e.message||problemText(e.code));
  const l=ttErrs.get(n.id)||[];l.push({uid:o?.cam,at:m[2],text:why});ttErrs.set(n.id,l);
  return why;
}
// Обзорной может быть любая другая камера системы, кроме PTZ-камер (у них свой поворот). Камера — обзорная для
// нескольких PTZ, это можно (Axxon One не запрещает)
function ttCandidates(n){return allNodes().filter(x=>handCam(x)&&x.id!==n.id&&!x.ptz)}
// Аффинное соответствие «точка кадра → пан и наклон PTZ» методом наименьших квадратов: так консоль оценивает
// погрешность каждой точки. Настоящий расчёт делает сервер Axxon One; здесь — чтобы показать «далеко от остальных»
function ttFit(pts){
  if(pts.length<3)return null;
  const p0=pts[0].p,P=pts.map(q=>({x:q.x,y:q.y,p:p0+cvSimWrap(q.p-p0),t:q.t}));
  const A=[[0,0,0],[0,0,0],[0,0,0]],bp=[0,0,0],bt=[0,0,0];
  P.forEach(q=>{const r=[q.x,q.y,1];for(let i=0;i<3;i++){for(let j=0;j<3;j++)A[i][j]+=r[i]*r[j];bp[i]+=r[i]*q.p;bt[i]+=r[i]*q.t}});
  const solve=(M,b)=>{const m=M.map((r,i)=>[...r,b[i]]);for(let c=0;c<3;c++){let k=c;for(let r=c+1;r<3;r++)if(Math.abs(m[r][c])>Math.abs(m[k][c]))k=r;[m[c],m[k]]=[m[k],m[c]];if(Math.abs(m[c][c])<1e-9)return null;for(let r=0;r<3;r++)if(r!==c){const f=m[r][c]/m[c][c];for(let j=c;j<4;j++)m[r][j]-=f*m[c][j]}}return m.map((r,i)=>r[3]/r[i])};
  const cp=solve(A,bp),ct=solve(A,bt);if(!cp||!ct)return null;
  const at=(x,y)=>({p:((cp[0]*x+cp[1]*y+cp[2])%360+360)%360,t:ct[0]*x+ct[1]*y+ct[2]});
  const res=P.map(q=>{const f=at(q.x,q.y);return Math.hypot(cvSimWrap(f.p-q.p),f.t-q.t)});
  return{at,res};
}
// Проверка точек: что мешает привязке (block) и что стоит поправить (warn)
function ttCheck(pts){
  const n=pts.length,block=[],warn=[];
  if(n<TT_MIN)block.push(i18n("Мало точек: {n} из {lo}. Консоль привяжет камеру, когда точек будет не меньше {lo}.").replace("{n}",n).replace(/\{lo\}/g,TT_MIN));
  if(n>=3){
    // На одной линии — в любом из двух кадров: на обзорном (доли кадра) или в положениях PTZ (пан и наклон)
    // eps — разброс, меньше которого точки стоят на одном месте: 2 % кадра, 1° поворота
    const p0=pts[0].p,line=(xs,ys,eps)=>{const mx=xs.reduce((a,b)=>a+b,0)/n,my=ys.reduce((a,b)=>a+b,0)/n;let sxx=0,syy=0,sxy=0;
      xs.forEach((x,i)=>{sxx+=(x-mx)**2;syy+=(ys[i]-my)**2;sxy+=(x-mx)*(ys[i]-my)});
      const tr=sxx+syy,det=sxx*syy-sxy*sxy,d=Math.sqrt(Math.max(0,tr*tr/4-det)),l1=tr/2+d,l2=tr/2-d;return l1/n<eps||l2/l1<.03};
    if(line(pts.map(q=>q.x),pts.map(q=>q.y),4e-4))block.push(i18n("Точки на обзорном кадре лежат почти на одной линии. Поставить точки выше и ниже по кадру"));
    else if(line(pts.map(q=>p0+cvSimWrap(q.p-p0)),pts.map(q=>q.t),1))block.push(i18n("Положения PTZ лежат почти на одной линии. Навести PTZ на места выше и ниже"));
    const w=Math.max(...pts.map(q=>q.x))-Math.min(...pts.map(q=>q.x)),h=Math.max(...pts.map(q=>q.y))-Math.min(...pts.map(q=>q.y));
    if(!block.length&&(w<.3||h<.08))warn.push(i18n("Точки собраны в одной части кадра. Поставить точки по всему кадру, где ходят люди"));
  }
  if(n>TT_REC)block.push(i18n("Точек больше {hi}. Удалить лишние точки.").replace("{hi}",TT_REC));
  const fit=n>=4?ttFit(pts):null,bad=[];
  // «Далеко от остальных»: ищем точку, без которой остальные точки ложатся на оценку ровно, а сама она от этой оценки
  // далеко. Оценка по всем точкам делит ошибку плохой точки с соседями: сдвиг на 9° там выглядит как 4°
  if(fit&&n>=TT_MIN){
    let best=null;
    pts.forEach((q,k)=>{const rest=pts.filter((_,j)=>j!==k),f=ttFit(rest);if(!f)return;const a=f.at(q.x,q.y),loo=Math.hypot(cvSimWrap(a.p-q.p),a.t-q.t),rmax=Math.max(...f.res);
      if(!best||rmax<best.rmax)best={k,loo,rmax}});
    if(best&&best.loo>3&&best.loo>4*Math.max(best.rmax,.5))bad.push(best.k);
  }
  if(bad.length)warn.push(`${i18n(bad.length>1?"Точки":"Точка")} ${bad.map(i=>i+1).join(", ")}: ${i18n("далеко от остальных. Навести PTZ точнее и переснять")}`);
  return{block,warn,fit,bad,avg:fit?fit.res.reduce((a,b)=>a+b,0)/fit.res.length:null};
}
const ttDeg=v=>`${v.toFixed(1).replace(".",",")}°`;
function ttOvStatus(o){
  const c=ttCheck(o.pts);
  if(c.block.length)return{cls:"bad",ic:"triangle-alert",t:o.pts.length<TT_MIN?`${o.pts.length} ${i18n("из")} ${TT_MIN} ${i18n("точек")} · ${i18n("нет привязки")}`:`${i18n("точки на одной линии")} · ${i18n("нет привязки")}`};
  return{cls:o.tested?"ok":"",ic:o.tested?"circle-check":"clock",t:`${o.pts.length} ${i18n(plural(o.pts.length,"точка|точки|точек"))}${c.avg!=null?` · ${i18n("погрешность")} ${ttDeg(c.avg)}`:""} · ${i18n(o.tested?"калибровку проверили":"калибровку не проверяли")}`};
}
function ttReady(st){return st.ovs.filter(o=>!ttCheck(o.pts).block.length)}
// Лицензии Tag-n-Track: ключ домена (LIC_KEYS, заглушка). Занято — PTZ-камеры, у которых слежение включено
function ttLicHtml(n){
  // Лицензии читаются один раз (licLoad), пока их нет — строки нет: «нет лицензий» до ответа сервера была бы неправдой
  if(!can("listLicenses"))return`<p class="sub tt-lic">${i18n("Консоль не знает, сколько лицензий Tag-n-Track в ключе.")}</p>`;
  if(!licReady&&licErr)return`<p class="sub tt-lic bad" data-lic-fail>${i18n("Консоль не прочитала лицензии.")} <button type="button" class="lk" ${onEv("click",["licRetry"])}>${i18n("Повторить")}</button></p>`;
  if(!licReady){if(!licLoaded)licLoad().then(()=>{if(app==="hw")paint()});return""}
  const k=licenses.find(x=>x.kind==="tagTrackPro");if(!k)return`<p class="sub tt-lic bad">${i18n("В ключе нет лицензий Tag-n-Track. Слежение не заработает")}</p>`;
  return`<p class="sub tt-lic">${lu("lock",13)}${i18n("Лицензии Tag-n-Track")}: ${i18n("занято")} ${k.used} ${i18n("из")} ${k.total}</p>`;
}
// ── Кадр редактора: снимок и живое видео ──
// Маска приватности и круг объектива рисуют на кадре камеры. Живой клиент на странице один (liveBox) и держит основное видео
// вкладки, поэтому кадр редактора берёт у него снимок (по умолчанию стоп-кадр, как на шаге «Зоны» мастера детектора) или
// показывает тот же поток вторым элементом video («Живое видео»). Рисовать можно в обоих режимах: кадр под рисунком не ловит мышь.
// Ключ кадра — часть и камера: «pm:<uid>» (маска), «fc:<uid>» (круг объектива)
const edShot=new Map(),edLive=new Map(),edVid=new Map(),edTry=new Map(),ED_TRIES=20,ED_TRY_MS=500;
function edKey(part,n){return part+":"+n.id}
function edTime(key){const s=edShot.get(key);return s?new Date(s.at).toLocaleTimeString(uiLang==="en"?"en-GB":"ru-RU"):""}
// Снимок текущего кадра основного видео; нет видео этой камеры — false
function edGrab(key,id){
  const v=liveEl;if(!lv||lv.id!==id||!v||!v.srcObject||!v.videoWidth||v.readyState<2)return false;
  try{
    const w=Math.min(v.videoWidth,960),h=Math.round(w*v.videoHeight/v.videoWidth),c=document.createElement("canvas");
    c.width=w;c.height=h;c.getContext("2d").drawImage(v,0,0,w,h);
    edShot.set(key,{url:c.toDataURL("image/jpeg",.8),at:Date.now()});return true;
  }catch(e){return false}
}
// Взять кадр, как только видео будет: до ED_TRIES попыток; прежний кадр остаётся, пока нового нет
function edWant(key,id){
  const t=edTry.get(key)||{};clearTimeout(t.timer);t.left=ED_TRIES;edTry.set(key,t);
  const go=()=>{
    if(edGrab(key,id)){edTry.delete(key);edShotPaint(key);return}
    if(--t.left>0&&edTry.get(key)===t)t.timer=setTimeout(go,ED_TRY_MS);else edTry.delete(key);
  };
  go();
}
function edShotPaint(key){
  const s=edShot.get(key);if(!s)return;
  document.querySelectorAll(`#main [data-ed-back="${key}"]`).forEach(el=>{
    let i=el.querySelector(".ed-shot");if(!i){i=document.createElement("img");i.className="ed-shot";i.alt="";el.appendChild(i)}
    i.src=s.url;
  });
  document.querySelectorAll(`#main [data-ed-time="${key}"]`).forEach(t=>{t.textContent=` · ${edTime(key)}`});
}
function edBackHtml(key){
  const s=edShot.get(key);
  return`<div class="ed-back${edLive.get(key)?" live":""}" data-ed-back="${key}">${dwSceneSvg()}${s?`<img class="ed-shot" src="${s.url}" alt="">`:""}</div>`;
}
function edCapHtml(key){
  return edLive.get(key)?i18n("Живое видео"):`${i18n("Стоп-кадр")}<span data-ed-time="${key}">${edShot.has(key)?` · ${escHtml(edTime(key))}`:""}</span>`;
}
// Переключатель «Стоп-кадр / Живое видео»; у камеры без связи живого видео нет
function edModeHtml(n,key,fn){
  const live=!!edLive.get(key),off=n.online===false;
  const b=(v,l)=>`<button type="button" class="btn s${live===v?" on":""}" aria-pressed="${live===v}" ${v&&off?`disabled data-tip="${i18n("Камера не на связи")}"`:""} ${onEv("click",[fn,n.id,v])}>${i18n(l)}</button>`;
  return`<span class="ed-seg" role="group" aria-label="${i18n("Кадр")}">${b(false,"Стоп-кадр")}${b(true,"Живое видео")}</span>`;
}
function edModeSet(key,id,live){
  const was=!!edLive.get(key);edLive.set(key,!!live);
  if(was&&!live)edWant(key,id);   // назад к стоп-кадру — свежий кадр
}
// После каждой отрисовки: стоп-кадр без снимка просит снимок, «Живое видео» подключает поток основного видео
function edSync(){
  document.querySelectorAll("#main [data-ed-back]").forEach(el=>{
    const key=el.dataset.edBack,id=key.slice(key.indexOf(":")+1);
    if(edLive.get(key)){
      let v=edVid.get(key);
      if(!v){v=document.createElement("video");v.className="ed-live";v.muted=true;v.playsInline=true;v.autoplay=true;edVid.set(key,v)}
      if(v.parentNode!==el)el.appendChild(v);
      const src=lv?.id===id&&liveEl?.srcObject||null;
      if((v.srcObject||null)!==src)v.srcObject=src;
      v.hidden=!src;if(src)v.play().catch(()=>{});
    }else if(!edShot.has(key)&&find(id)?.n?.online!==false&&!edTry.has(key))edWant(key,id);
  });
  edVid.forEach((v,k)=>{if(!v.isConnected){v.srcObject=null;edVid.delete(k)}});
}

// ── Маска приватности камеры: области на кадре ──
// Сохранённые области — свойство камеры privacyMasks (с 0.17.0): [{points:[[x,y],…]}], в долях кадра, как зоны детектора.
// Пределы (число областей и точек) — из схемы вида камеры (nodeProps: вид плагина — своя схема). Правка идёт в черновик камеры pmDrafts (свой у каждой камеры:
// переход на другую камеру его не теряет); pm — только инструмент, выбор и рисование на кадре одной камеры.
// Прототип 124: «Добавить в план» кладёт области в черновик вкладки (n.privacyMasks), на сервер их отправляет «Применить»;
// «Отменить правки» сбрасывает области редактора
const PM_C="#fbbf24";
const pmDrafts=new Map(),pmSending=new Set();
function pmSchema(n){return nodeProps(n).privacyMasks||null}
function pmMaxPts(n){return pmSchema(n)?.items?.properties?.points?.maxItems||64}
function pmMaxAreas(n){return pmSchema(n)?.maxItems||16}
// Области с сервера: номер и id — по порядку в списке, поэтому черновик сравнивается с сохранённым по JSON
// Прототип 124: маска в черновике (n.privacyMasks) — то, от чего редактор считает правки; без черновика — с сервера
function pmSavedOf(n){return((n.privacyMasks!==undefined?n.privacyMasks:unitProps.get(n.id)?.privacyMasks)||[]).map((m,i)=>({id:"s"+i,n:i+1,pts:(m.points||[]).map(p=>p.slice())}))}
let camPm={id:null,tool:null,poly:null,rect:null,sel:null,pt:null,view:false};
function pmNode(id){return find(id)?.n||null}
function pmCur(n){return camPm.id===n.id?camPm:{tool:null,poly:null,rect:null,sel:null,view:false}}
function pmAreas(n){return pmDrafts.get(n.id)||pmSavedOf(n)}
function pmDirty(n){return pmDrafts.has(n.id)&&JSON.stringify(pmDrafts.get(n.id).map(a=>a.pts))!==JSON.stringify(pmSavedOf(n).map(a=>a.pts))}
function pmFocus(n){if(camPm.id!==n.id)camPm={id:n.id,tool:null,poly:null,rect:null,sel:null,pt:null,view:false};return camPm}
function pmEdit(n){pmFocus(n);if(!pmDrafts.has(n.id))pmDrafts.set(n.id,pmSavedOf(n));return pmDrafts.get(n.id)}
// Вид маски задаёт опция домена sec.mask: мозаика или чёрная заливка
function pmDomain(n){return domains.find(x=>x.id===nodeDomainId(n))||null}
function pmLook(n){
  const st=SETTINGS.find(x=>x.id==="sec.mask"),d=pmDomain(n);let v=null;
  try{v=st&&d?optVal(st,d):null}catch(e){}
  return v==="black"?"black":"mosaic";
}
function pmLookText(n){return i18n(pmLook(n)==="black"?"чёрная заливка":"мозаика")}
function pmName(a){return`${i18n("Область")} ${a.n}`}
function pmSum(n){const k=pmAreas(n).length;return k?`${k} ${i18n(plural(k,"область|области|областей"))} · ${pmLookText(n)}`:i18n("нет областей")}

function pmSecHtml(n){
  const sum=pmSum(n);
  return`<div class="card pm-sec" data-sec="pm"${pfa(n,"privacyMasks")} data-cs-sum="${escHtml(sum)}"><div class="ch">${i18n("Маска приватности")}<span class="sub" style="font-weight:400" data-pm-sum>${escHtml(sum)}</span></div><div class="cb"><div data-pm-body>${pmBodyHtml(n)}</div></div></div>`;
}
function pmBodyHtml(n){
  const c=pmCur(n),areas=pmAreas(n),dirty=pmDirty(n),d=pmDomain(n),pmk=edKey("pm",n),off=n.online===false;
  const sw=`<i class="dw-sw" style="background:${PM_C}"></i>`;
  const tb=(t,l)=>`<button type="button" class="btn s${c.tool===t?" on":""}" aria-pressed="${c.tool===t}" ${onEv("click",["pmTool",n.id,t])}>${sw}${i18n(l)}</button>`;
  const tools=`<div class="dw-tools"><span class="sub dw-tools-l">${i18n("Нарисовать")}:</span>${tb("poly","Многоугольник")}${tb("rect","Прямоугольник")}
    ${edModeHtml(n,pmk,"pmMode")}<span class="dw-lay"><button type="button" class="btn s${c.view?" on":""}" aria-pressed="${c.view}" data-tip="${i18n("Показать кадр так, как его видит оператор без права «Просмотр видео без масок приватности»")}" ${onEv("click",["pmView",n.id])}>${lu(c.view?"eye-off":"eye")}${i18n("Как видит оператор")}</button></span></div>`;
  const stage=`<div class="dw-stage pm-stage${c.tool?" draw":""}" tabindex="0" role="application" aria-label="${i18n("Кадр камеры: области маски приватности")}" data-pm-stage="${escHtml(n.id)}" ${onEv("mousedown",["pmDown",n.id,onEv.el,onEv.event])} ${onEv("contextmenu",["pmCtx",n.id,onEv.el,onEv.event])} ${onEv("dblclick",["pmDbl",n.id,onEv.event])} ${onEv("keydown",["pmKey",n.id,onEv.event])}>
      ${edBackHtml(pmk)}<svg class="pm-ov" viewBox="0 0 ${DW_X} ${DW_Y}" preserveAspectRatio="none" data-pm-geo>${pmGeoSvg(n)}</svg>
      <span class="pm-frame-t">${edCapHtml(pmk)}</span></div>`;
  const under=`${off?`<p class="sub pm-off">${i18n("Камера не на связи. Области можно править на последнем кадре.")}</p>`:""}<div class="pm-under"><p class="sub dw-hint" data-pm-hint>${i18n(pmHint(n))}</p>${edLive.get(pmk)?"":`<button type="button" class="btn s" ${off?`disabled data-tip="${i18n("Камера не на связи")}"`:`data-tip="${i18n("Взять с камеры новый кадр. Области остаются на своих местах кадра.")}"`} ${onEv("click",["pmShot",n.id])}>${lu("refresh-cw")}${i18n("Взять новый кадр")}</button>`}</div>`;
  const rows=areas.length?areas.map(a=>`<div class="pm-row${c.sel===a.id?" on":""}"><i class="dw-sw" style="background:${PM_C}"></i><button type="button" class="lk" aria-pressed="${c.sel===a.id}" ${onEv("click",["pmSel",n.id,a.id])}>${escHtml(pmName(a))}</button><span class="sub">${a.pts.length} ${i18n(plural(a.pts.length,"точка|точки|точек"))}</span><span class="tfoot-gap"></span><button type="button" class="btn s pm-del" data-tip="${i18n("Убрать область")}" aria-label="${i18n("Убрать область")}: ${escHtml(pmName(a))}" ${onEv("click",["pmDel",n.id,a.id])}>${lu("trash")}</button></div>`).join("")
    :`<p class="sub pm-empty">${i18n("Областей нет. Client показывает кадр целиком.")}</p>`;
  const list=`<div class="pm-h">${i18n("Области")}${areas.length>1?`<button type="button" class="lk pm-clr" ${onEv("click",["pmClear",n.id])}>${i18n("Убрать все")}</button>`:""}</div><div class="pm-list">${rows}</div>`;
  const who=`<div class="nt pm-who"><div class="pm-h">${i18n("Кто и где видит маску")}</div><ul>
      <li>${i18n("Client закрывает эти области на живом видео, в архиве, при экспорте и на снимках.")}</li>
      <li>${i18n("Маску видят пользователи, у роли которых нет права «Просмотр видео без масок приватности».")}</li>
      <li>${i18n("Вид маски задаёт опция домена")}${d?` «${escHtml(locName(d))}»`:""}: <b>${pmLookText(n)}</b>. <button type="button" class="lk" ${onEv("click",["pmOptGo"])}>${i18n("Открыть опцию «Маска приватности»")}</button></li>
    </ul></div>`;
  // Сервер без свойства privacyMasks маску не хранит: сохранить нечего. Пока запрос идёт, второй не уходит
  const can=!!pmSchema(n),busy=pmSending.has(n.id);
  const acts=`${can?"":`<p class="sub pm-none">${i18n("Сервер не хранит маску приватности камеры. Добавить маску в план нельзя.")}</p>`}<div class="pm-acts"><button type="button" class="btn pri" ${dirty&&can&&!busy?"":"disabled"} ${onEv("click",["pmSave",n.id])}>${i18n("Добавить в план")}</button><button type="button" class="btn" ${dirty?"":"disabled"} ${onEv("click",["pmCancel",n.id])}>${i18n("Отменить правки")}</button></div>`;
  return`<div class="pm-grid"><div class="pm-left">${tools}${stage}${under}</div><div class="pm-right">${list}${who}${acts}</div></div>`;
}
function pmHint(n){
  const c=pmCur(n);
  if(c.view)return"Так кадр видит оператор без права «Просмотр видео без масок приватности». Чтобы изменить маску, нажать «Как видит оператор» ещё раз.";
  if(c.tool==="poly"&&c.poly)return"Чтобы добавить точку, щёлкнуть по кадру. Чтобы замкнуть область, щёлкнуть первую точку, дважды щёлкнуть или нажать Enter. Backspace или правый щелчок убирает последнюю точку. Esc отменяет область.";
  if(c.tool==="poly")return"Щёлкнуть по кадру, чтобы поставить первую точку области.";
  if(c.tool==="rect"&&c.rect)return"Щёлкнуть противоположный угол. Esc отменяет прямоугольник.";
  if(c.tool==="rect")return"Протянуть мышью по кадру. Или щёлкнуть один угол, потом противоположный угол.";
  if(c.pt)return"Щёлкнуть по кадру, чтобы поставить туда выбранную точку. Delete убирает точку, Esc отменяет выбор точки.";
  if(c.sel)return"Чтобы сдвинуть точку, тянуть её или щёлкнуть её, потом новое место. Чтобы добавить точку, щёлкнуть «+» на стороне. Чтобы убрать точку, щёлкнуть её правой кнопкой. Стрелки сдвигают область, Delete убирает её.";
  if(pmAreas(n).length)return"Щёлкнуть область, чтобы изменить её. Чтобы добавить область, выбрать «Многоугольник» или «Прямоугольник».";
  return"Выбрать «Многоугольник» или «Прямоугольник» и закрыть на кадре то, что операторы не должны видеть: монитор, окно, пульт.";
}
// Мозаика — крупные квадраты разных тонов; чёрная заливка — сплошная
function pmGeoSvg(n){
  const c=pmCur(n),areas=pmAreas(n),fill=pmLook(n)==="black"?"#000":"url(#pmMos)";
  const mos=[["#6b7686",0,0],["#8a94a3",3,0],["#4f5866",0,3],["#77808e",3,3]].map(([f,x,y])=>`<rect x="${x}" y="${y}" width="3" height="3" fill="${f}"/>`).join("");
  let h=`<defs><pattern id="pmMos" width="6" height="6" patternUnits="userSpaceOnUse">${mos}</pattern></defs>`;
  areas.forEach(a=>{
    const on=c.sel===a.id;
    h+=`<polygon class="pm-a${on?" sel":""}${c.view?" view":""}" data-b="${a.id}" points="${a.pts.map(dwP).join(" ")}" fill="${fill}"/>`;
    if(c.view)return;
    const top=a.pts.reduce((m,p)=>p[1]<m[1]||(p[1]===m[1]&&p[0]<m[0])?p:m,a.pts[0]);
    h+=`<text class="dw-tx" x="${(top[0]*DW_X+1.5).toFixed(1)}" y="${(top[1]*DW_Y+4).toFixed(1)}">${escHtml(pmName(a))}</text>`;
    if(c.tool)return;
    if(on&&a.pts.length<pmMaxPts(n))a.pts.forEach((p,i)=>{const q=a.pts[(i+1)%a.pts.length],x=(p[0]+q[0])/2*DW_X,y=(p[1]+q[1])/2*DW_Y;
      h+=`<g class="dw-mid" data-m="${a.id}:${i}" style="--c:${PM_C}"><title>${i18n("Добавить точку: щёлкнуть или тянуть")}</title><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.3"/><path d="M${(x-.75).toFixed(2)} ${y.toFixed(2)}h1.5M${x.toFixed(2)} ${(y-.75).toFixed(2)}v1.5"/></g>`});
    if(on)a.pts.forEach((p,i)=>h+=`<circle class="dw-hd${c.pt&&c.pt.a===a.id&&c.pt.i===i?" on":""}" data-h="${a.id}:${i}" cx="${(p[0]*DW_X).toFixed(1)}" cy="${(p[1]*DW_Y).toFixed(1)}" r="1.7" style="--c:${PM_C}"><title>${i18n("Точка")} ${i+1}. ${i18n("Правый щелчок убирает точку.")}</title></circle>`);
  });
  if(c.view)return h;
  if(c.poly){
    const all=c.poly.q?[...c.poly.pts,c.poly.q]:c.poly.pts,close=c.poly.pts.length>=3;
    h+=`<polyline class="dw-pl" points="${all.map(dwP).join(" ")}" style="--c:${PM_C}"/>`+c.poly.pts.map((q,i)=>`<circle class="dw-pd${i===0&&close?" first":""}" cx="${(q[0]*DW_X).toFixed(1)}" cy="${(q[1]*DW_Y).toFixed(1)}" r="${i===0&&close?2.2:1.3}" style="--c:${PM_C}"/>`).join("");
  }
  if(c.rect){const a=c.rect.a,b=c.rect.b||c.rect.q||a,pts=[a,[b[0],a[1]],b,[a[0],b[1]]];h+=`<polygon class="pm-a pm-draft" points="${pts.map(dwP).join(" ")}" fill="${fill}"/>`}
  return h;
}
function pmStageEl(){return document.querySelector("#main [data-pm-stage]")}
function pmPaintGeo(n){const g=document.querySelector("#main [data-pm-geo]");if(g)g.innerHTML=pmGeoSvg(n);const t=document.querySelector("#main [data-pm-hint]");if(t)t.textContent=i18n(pmHint(n))}
function pmRepaint(n){
  const b=document.querySelector("#main [data-pm-body]");if(!b){paint();return}
  const had=document.activeElement===pmStageEl();
  b.innerHTML=pmBodyHtml(n);edSync();
  const s=document.querySelector("#main [data-pm-sum]");if(s)s.textContent=pmSum(n);
  b.closest("[data-sec]")?.setAttribute("data-cs-sum",pmSum(n));
  if(had)pmStageEl()?.focus({preventScroll:true});
}
// Сторона к курсору у многоугольника и второй угол прямоугольника — по движению мыши над кадром
// Один слушатель на документ: кадр после любой перерисовки (paint, pmRepaint) работает без своей привязки
onListen(import.meta.url,document,"mousemove",e=>{
  if((!camPm.poly&&!camPm.rect)||camPm.drag)return;
  const st=e.target.closest?.("[data-pm-stage]"),m=pmNode(camPm.id);if(!m)return;
  const q=st&&st.dataset.pmStage===camPm.id?dwXY(st,e):null,r=camPm.poly||camPm.rect;
  if(!q&&!r.q)return;
  r.q=q;pmPaintGeo(m);
});
// Как поиск по настройкам: раздел «Опции», страница «Безопасность», опция sec.mask подсвечена
function pmOptGo(){goApp("sys");sysSet("sec");settingHighlightSet("sec.mask");paint()}
function pmTool(id,t){const n=pmNode(id);if(!n)return;pmFocus(n);camPm.pt=null;camPm.tool=camPm.tool===t?null:t;camPm.poly=null;camPm.rect=null;camPm.view=false;if(camPm.tool)camPm.sel=null;pmRepaint(n);pmStageEl()?.focus({preventScroll:true})}
function pmView(id){const n=pmNode(id);if(!n)return;pmFocus(n);camPm.view=!camPm.view;camPm.tool=null;camPm.poly=null;camPm.rect=null;camPm.sel=null;camPm.pt=null;pmRepaint(n)}
function pmSel(id,aid){const n=pmNode(id);if(!n)return;pmFocus(n);camPm.view=false;camPm.tool=null;camPm.poly=null;camPm.rect=null;camPm.pt=null;camPm.sel=camPm.sel===aid?null:aid;pmRepaint(n);pmStageEl()?.focus({preventScroll:true})}
function pmDel(id,aid){const n=pmNode(id);if(!n)return;const a=pmEdit(n),i=a.findIndex(x=>x.id===aid);if(i<0)return;a.splice(i,1);if(camPm.sel===aid)camPm.sel=null;if(camPm.pt?.a===aid)camPm.pt=null;pmRepaint(n)}
function pmClear(id){const n=pmNode(id);if(!n)return;pmEdit(n).length=0;camPm.sel=null;camPm.pt=null;pmRepaint(n)}
// Прототип 124: области — в черновик вкладки, как любая настройка камеры; на сервер их отправляет «Применить»
function pmSave(id){const n=pmNode(id);if(!n||!pmDirty(n)||!pmSchema(n))return;
  const d=pmDrafts.get(n.id),k=d.length;
  draftFor(n);
  n.privacyMasks=d.map(a=>({points:a.pts.map(p=>p.slice())}));
  pmDrafts.delete(id);
  if(sel===id&&cardDraft?.id===id)dirtySet(true);
  if(camPm.id===id){camPm.sel=null;camPm.pt=null}
  toast(k?`${i18n("Маска приватности в плане")}: ${k} ${i18n(plural(k,"область|области|областей"))}`:i18n("Снятие маски приватности в плане"));
  gear();
}
function pmCancel(id){const n=pmNode(id);if(!n)return;pmFocus(n);pmDrafts.delete(n.id);camPm.sel=null;camPm.pt=null;camPm.poly=null;camPm.rect=null;pmRepaint(n)}
function pmShot(id){const n=pmNode(id);if(!n)return;edWant(edKey("pm",n),id)}
function pmMode(id,live){const n=pmNode(id);if(!n)return;edModeSet(edKey("pm",n),id,live);pmRepaint(n)}
function pmAdd(n,pts){
  if(pmEdit(n).length>=pmMaxAreas(n)){camPm.poly=null;camPm.rect=null;camPm.tool=null;pmRepaint(n);toast(`${i18n("В маске не больше")} ${pmMaxAreas(n)} ${i18n(plural(pmMaxAreas(n),"область|области|областей"))}`);return}
  const a=pmEdit(n),k=a.reduce((m,x)=>Math.max(m,x.n),0)+1,z={id:"m"+(Date.now()%1e7)+"_"+k,n:k,pts:pts.map(p=>p.slice())};
  a.push(z);camPm.sel=z.id;camPm.tool=null;camPm.poly=null;camPm.rect=null;pmRepaint(n);
}
const pmFar=(p,q,r)=>Math.hypot((p[0]-q[0])*DW_X,(p[1]-q[1])*DW_Y)>r;
function pmPolyClick(n,p){
  if(!camPm.poly){camPm.poly={pts:[p],q:null};pmPaintGeo(n);return}
  const P=camPm.poly.pts;
  if(P.length>=3&&!pmFar(p,P[0],3)){pmPolyClose(n);return}
  if(!pmFar(p,P[P.length-1],1))return;   // второй щелчок двойного щелчка
  if(P.length>=pmMaxPts(n)){toast(`${i18n("В области не больше")} ${pmMaxPts(n)} ${i18n("точек")}`);return}
  P.push(p);pmPaintGeo(n);
}
function pmPolyClose(n){if(!camPm.poly)return;if(camPm.poly.pts.length<3){toast(i18n("В области должно быть не меньше 3 точек"));return}pmAdd(n,camPm.poly.pts)}
function pmRectEnd(n,a,b){
  const x0=Math.min(a[0],b[0]),x1=Math.max(a[0],b[0]),y0=Math.min(a[1],b[1]),y1=Math.max(a[1],b[1]);
  if(x1-x0<.02||y1-y0<.02){camPm.rect=null;pmPaintGeo(n);return}
  pmAdd(n,[[x0,y0],[x1,y0],[x1,y1],[x0,y1]]);
}
function pmDown(id,st,e){
  const n=pmNode(id);if(!n||e.button)return;
  pmFocus(n);
  // preventDefault ниже не даёт кадру фокус: ставим его сами, иначе стрелки и Delete уходят дереву
  (pmStageEl()||st).focus({preventScroll:true});
  if(camPm.view)return;
  const p0=dwXY(st,e);if(!p0)return;
  const t=e.target,h=t.dataset?.h,b=t.dataset?.b,mid=t.closest?.("[data-m]")?.dataset.m;
  let move=null,done=null;
  if(camPm.tool==="poly"){e.preventDefault();pmPolyClick(n,p0);return}
  if(camPm.tool==="rect"){
    e.preventDefault();
    if(camPm.rect){pmRectEnd(n,camPm.rect.a,p0);return}
    camPm.rect={a:p0,b:null,q:null};
    move=q=>{camPm.rect.b=q};
    // Щелчок без протяжки ставит первый угол: второй щелчок поставит противоположный (без перетаскивания, WCAG 2.5.7)
    done=()=>{const r=camPm.rect;if(!r)return;if(r.b&&pmFar(r.b,r.a,2))pmRectEnd(n,r.a,r.b);else{r.b=null;pmPaintGeo(n)}};
  }else if(mid){
    e.preventDefault();
    const[aid,i]=mid.split(":"),a=pmEdit(n).find(x=>x.id===aid);if(!a)return;
    const j=+i+1;a.pts.splice(j,0,p0);camPm.pt=null;move=q=>{a.pts[j]=q};
  }else if(h){
    e.preventDefault();
    const[aid,i]=h.split(":"),a=pmEdit(n).find(x=>x.id===aid);if(!a)return;
    camPm.pt={a:aid,i:+i};let moved=false;
    move=q=>{moved=true;a.pts[+i]=q};
    done=()=>{if(moved)camPm.pt=null};
  }else if(b){
    e.preventDefault();
    const a=pmEdit(n).find(x=>x.id===b);if(!a)return;
    if(camPm.sel!==b){camPm.sel=b;camPm.pt=null;pmRepaint(n)}
    const orig=a.pts.map(p=>p.slice());
    move=q=>{const dx=q[0]-p0[0],dy=q[1]-p0[1];orig.forEach((p,i)=>{a.pts[i]=[+Math.min(1,Math.max(0,p[0]+dx)).toFixed(4),+Math.min(1,Math.max(0,p[1]+dy)).toFixed(4)]})};
  }else{
    // Выбранная точка без перетаскивания (WCAG 2.5.7): щелчок по кадру ставит её сюда
    const a=camPm.pt&&pmEdit(n).find(x=>x.id===camPm.pt.a);
    if(a&&a.pts[camPm.pt.i]){e.preventDefault();a.pts[camPm.pt.i]=p0;camPm.pt=null;pmRepaint(n);return}
    if(camPm.sel){camPm.sel=null;camPm.pt=null;pmRepaint(n)}
    return;
  }
  const stage=pmStageEl()||st;
  camPm.drag=true;
  const mm=ev=>{const q=dwXY(stage,ev);if(!q)return;move(q);pmPaintGeo(n)};
  const up=()=>{window.removeEventListener("mousemove",mm);window.removeEventListener("mouseup",up);camPm.drag=false;done?.();if(!camPm.rect)pmRepaint(n)};
  window.addEventListener("mousemove",mm);window.addEventListener("mouseup",up);
}
function pmDbl(id,e){const n=pmNode(id);if(!n||camPm.id!==n.id||!camPm.poly)return;e.preventDefault();pmPolyClose(n)}
function pmCtx(id,st,e){
  const n=pmNode(id);if(!n)return;e.preventDefault();pmFocus(n);
  if(camPm.poly){camPm.poly.pts.pop();if(!camPm.poly.pts.length)camPm.poly=null;pmPaintGeo(n);return}
  const h=e.target.dataset?.h;if(!h)return;
  const[aid,i]=h.split(":"),a=pmEdit(n).find(x=>x.id===aid);if(!a)return;
  if(a.pts.length<=3){toast(i18n("В области должно быть не меньше 3 точек"));return}
  a.pts.splice(+i,1);camPm.pt=null;pmRepaint(n);
}
function pmKey(id,e){
  const n=pmNode(id);if(!n)return;
  const k=e.key,stop=()=>{e.preventDefault();e.stopPropagation()},arrow=/^Arrow/.test(k);
  // Стрелки на кадре не уходят дереву: иначе они переключают камеру и бросают начатую область
  if(arrow)stop();
  if(camPm.id!==n.id)return;
  if(k==="Escape"&&camPm.pt){stop();camPm.pt=null;pmRepaint(n);return}
  if(k==="Escape"&&(camPm.poly||camPm.rect||camPm.tool)){stop();camPm.poly=null;camPm.rect=null;camPm.tool=null;pmRepaint(n);return}
  if(k==="Enter"&&camPm.poly){stop();pmPolyClose(n);return}
  if(k==="Backspace"&&camPm.poly){stop();camPm.poly.pts.pop();if(!camPm.poly.pts.length)camPm.poly=null;pmPaintGeo(n);return}
  // Delete: выбрана точка — убрать точку (не меньше 3), иначе — выбранную область
  const pa=camPm.pt&&pmAreas(n).find(x=>x.id===camPm.pt.a);
  if((k==="Delete"||k==="Backspace")&&pa){stop();
    if(pa.pts.length<=3){toast(i18n("В области должно быть не меньше 3 точек"));return}
    pmEdit(n).find(x=>x.id===pa.id).pts.splice(camPm.pt.i,1);camPm.pt=null;pmRepaint(n);return}
  const a=camPm.sel&&pmAreas(n).find(x=>x.id===camPm.sel);if(!a)return;
  if(k==="Delete"||k==="Backspace"){stop();pmDel(id,a.id);return}
  const d=e.shiftKey?.05:.01,v={ArrowLeft:[-d,0],ArrowRight:[d,0],ArrowUp:[0,-d],ArrowDown:[0,d]}[k];if(!v)return;
  const z=pmEdit(n).find(x=>x.id===a.id),xs=z.pts.map(p=>p[0]),ys=z.pts.map(p=>p[1]);
  const dx=Math.min(Math.max(v[0],-Math.min(...xs)),1-Math.max(...xs)),dy=Math.min(Math.max(v[1],-Math.min(...ys)),1-Math.max(...ys));
  z.pts=z.pts.map(p=>[+(p[0]+dx).toFixed(4),+(p[1]+dy).toFixed(4)]);pmRepaint(n);
}
// ── Круг объектива: ручная калибровка «рыбьего глаза» (свойство fisheyeCircles, профиль vms.camera/1 1.11, пробел A13) ──
// Свойство — список {streamId, x, y, r}: центр и радиус окружности изображения на кадре потока, доли кадра (r — доля ширины).
// Блок стоит в группе «Панорамный обзор» вкладки «Видео» и виден, когда панорама включена, а «Вписать в кадр» выключено.
// Правка идёт в черновик карточки (n.xprops.fisheyeCircles, одна строка плана «Круг объектива»); пределы — из схемы вида камеры.
// Круг не задан — на кадре вписанный круг (пунктиром): калибровки нет, драйвер берёт его сам
const fcStreamSel=new Map();
function fcSchema(n){return nodeProps(n).fisheyeCircles||null}
function fcRo(n){return!canWrite(n,"fisheyeCircles")||!!fcSchema(n)?.readOnly}
function fcLim(n){const p=fcSchema(n)?.items?.properties||{},r=k=>({min:p[k]?.minimum??0,max:p[k]?.maximum??1});return{x:r("x"),y:r("y"),r:r("r"),items:fcSchema(n)?.maxItems||8}}
function fcSrc(n){const x=n.xprops;return x&&Object.prototype.hasOwnProperty.call(x,"fisheyeCircles")?x.fisheyeCircles:unitProps.get(n.id)?.fisheyeCircles}
function fcWire(l){return(Array.isArray(l)?l:[]).map(c=>({streamId:String(c.streamId),x:+c.x,y:+c.y,r:+c.r}))}
function fcList(n){return fcWire(fcSrc(n))}
function fcStream(n){const l=camStreams(n),c=fcStreamSel.get(n.id);return l.some(x=>x.id===c)?c:l[0]?.id||""}
// Вписанный в кадр круг: центр кадра, диаметр — высота кадра
const fcInscribed=()=>({x:.5,y:.5,r:+(DW_Y/DW_X/2).toFixed(4)});
function fcCircle(n,sid){const c=fcList(n).find(x=>x.streamId===sid);return c||{streamId:sid,...fcInscribed()}}
// Круг потока → черновик; null — убрать круг потока. Равный серверному значению снимает ключ (строки плана нет)
function fcPut(n,sid,c){
  const l=fcList(n),i=l.findIndex(x=>x.streamId===sid);
  if(!c){if(i>=0)l.splice(i,1)}else if(i>=0)l[i]=c;else l.push(c);
  const x=n.xprops||(n.xprops={});
  if(JSON.stringify(l)===JSON.stringify(fcWire(unitProps.get(n.id)?.fisheyeCircles)))delete x.fisheyeCircles;else x.fisheyeCircles=l;
  setD(true);
}
function fcOn(n){
  const v=drvVals(n),ps=drvEveryProps(n),g=f=>v[f]===undefined?ps.get(f)?.default:v[f];
  return{pan:!!g("isPanomorphOn"),fit:!!g("panomorphFitToFrame")};
}
const fcNum=v=>v.toFixed(2).replace(".",",");
function fcText(n,l){
  l=fcWire(l);if(!l.length)return i18n("не задан");
  const nm=id=>camStreams(n).find(x=>x.id===id)?.name||id;
  return l.map(c=>`«${nm(c.streamId)}»: ${i18n("центр")} ${fcNum(c.x)} × ${fcNum(c.y)}, ${i18n("радиус")} ${fcNum(c.r)}`).join("; ");
}
let fcSecHtml=function(n){
  if(!fcSchema(n))return"";
  const o=fcOn(n);if(!o.pan)return"";
  if(o.fit)return`<div class="nt fc-note">${i18n("Круг виден, когда «Вписать в кадр» выключено.")}</div>`;
  return`<div class="fc" data-fc="${escHtml(n.id)}"><div class="fc-h">${i18n("Круг объектива")}</div><div data-fc-body>${fcBodyHtml(n)}</div></div>`;
};
function fcSecHtmlSet(f){return fcSecHtml=f}
function fcBodyHtml(n){
  const key=edKey("fc",n),sid=fcStream(n),c=fcCircle(n,sid),ro=fcRo(n),L=fcLim(n),has=fcList(n).some(x=>x.streamId===sid),streams=camStreams(n);
  const pick=streams.length>1?`<label class="fc-pick">${i18n("Поток")}: <select ${onEv("change",["fcStreamPick",n.id,onEv.value])}>${streams.map(x=>`<option value="${escHtml(x.id)}" ${x.id===sid?"selected":""}>${escHtml(x.name)}</option>`).join("")}</select></label>`:"";
  const tools=`<div class="dw-tools">${pick}${edModeHtml(n,key,"fcMode")}<span class="dw-lay"><button type="button" class="btn s" ${ro||!has?"disabled":""} ${onEv("click",["fcReset",n.id])}>${lu("rotate-ccw")}${i18n("Сбросить круг")}</button></span></div>`;
  const stage=`<div class="dw-stage fc-stage" tabindex="0" role="application" aria-label="${i18n("Кадр камеры: круг объектива")}" data-fc-stage="${escHtml(n.id)}"${ro?"":` ${onEv("mousedown",["fcDown",n.id,onEv.el,onEv.event])} ${onEv("keydown",["fcKey",n.id,onEv.event])}`}>
    ${edBackHtml(key)}<svg class="pm-ov" viewBox="0 0 ${DW_X} ${DW_Y}" preserveAspectRatio="none" data-fc-geo>${fcGeoSvg(n)}</svg>
    <span class="pm-frame-t">${edCapHtml(key)}</span></div>`;
  const f=(k,l,lim)=>`<label>${i18n(l)}<input type="number" min="${lim.min}" max="${lim.max}" step="0.01" value="${c[k].toFixed(2)}" data-fc-n="${k}" ${ro?"disabled":""} ${onEv("change",["fcNumSet",n.id,k,onEv.value])}></label>`;
  const nums=`<div class="fc-nums">${f("x","Центр X",L.x)}${f("y","Центр Y",L.y)}${f("r","Радиус",L.r)}</div>`;
  const off=n.online===false?`<p class="sub pm-off">${i18n("Камера не на связи. Круг можно править на последнем кадре.")}</p>`:"";
  return`${tools}${stage}${off}${nums}<p class="sub dw-hint">${i18n("Перетащить круг, чтобы сдвинуть его. Перетащить точку на круге, чтобы изменить диаметр.")}</p>`;
}
function fcGeoSvg(n){
  const c=fcCircle(n,fcStream(n)),has=fcList(n).some(x=>x.streamId===fcStream(n)),cx=c.x*DW_X,cy=c.y*DW_Y,r=c.r*DW_X;
  return`<circle class="fc-c${has?"":" def"}" data-c="1" cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${r.toFixed(2)}"/>
    <path class="fc-x" d="M${(cx-1.5).toFixed(2)} ${cy.toFixed(2)}h3M${cx.toFixed(2)} ${(cy-1.5).toFixed(2)}v3"/>
    <circle class="fc-hd" data-h="1" cx="${(cx+r).toFixed(2)}" cy="${cy.toFixed(2)}" r="1.7"><title>${i18n("Тянуть, чтобы изменить диаметр")}</title></circle>`;
}
function fcNode(id){return find(id)?.n||null}
function fcRepaint(n){const b=document.querySelector(`#main [data-fc="${n.id}"] [data-fc-body]`);if(!b){paint();return}const had=document.activeElement?.matches?.("[data-fc-stage]");b.innerHTML=fcBodyHtml(n);mainSeen.html=null;edSync();if(had)document.querySelector("#main [data-fc-stage]")?.focus({preventScroll:true})}
function fcPaint(n){
  const g=document.querySelector("#main [data-fc-geo]");if(g)g.innerHTML=fcGeoSvg(n);
  const c=fcCircle(n,fcStream(n));document.querySelectorAll("#main [data-fc-n]").forEach(i=>{i.value=c[i.dataset.fcN].toFixed(2)});
}
function fcSet(n,c){fcPut(n,fcStream(n),{streamId:fcStream(n),x:+c.x.toFixed(4),y:+c.y.toFixed(4),r:+c.r.toFixed(4)})}
function fcFit(n,c){const L=fcLim(n),cl=(v,l)=>Math.min(l.max,Math.max(l.min,v));return{x:cl(c.x,L.x),y:cl(c.y,L.y),r:cl(Math.max(c.r,1/DW_X),L.r)}}
// Новый круг (первая правка потока) не больше числа потоков в схеме
function fcRoom(n){const sid=fcStream(n);if(fcList(n).some(x=>x.streamId===sid)||fcList(n).length<fcLim(n).items)return true;toast(`${i18n("Кругов не больше")} ${fcLim(n).items}`);return false}
function fcStreamPick(id,v){const n=fcNode(id);if(!n)return;fcStreamSel.set(id,v);fcRepaint(n)}
function fcMode(id,live){const n=fcNode(id);if(!n)return;edModeSet(edKey("fc",n),id,live);fcRepaint(n)}
function fcReset(id){const n=fcNode(id);if(!n||fcRo(n))return;fcPut(n,fcStream(n),null);fcRepaint(n)}
function fcNumSet(id,k,v){
  const n=fcNode(id);if(!n||fcRo(n)||!fcRoom(n))return;
  const c=fcCircle(n,fcStream(n));if(v===""||Number.isNaN(Number(v))){fcRepaint(n);return}
  fcSet(n,fcFit(n,{...c,[k]:Number(v)}));fcRepaint(n);
}
// Тянуть круг — сдвиг, точку на круге — диаметр; стрелки двигают круг, «+» и «−» меняют радиус
function fcDown(id,st,e){
  const n=fcNode(id);if(!n||e.button||fcRo(n))return;
  const t=e.target,h=t.dataset?.h,body=t.dataset?.c,p0=dwXY(st,e);if(!p0||(!h&&!body)||!fcRoom(n))return;
  e.preventDefault();st.focus({preventScroll:true});
  const c0=fcCircle(n,fcStream(n)),move=h
    ?q=>fcSet(n,fcFit(n,{...c0,r:Math.hypot((q[0]-c0.x)*DW_X,(q[1]-c0.y)*DW_Y)/DW_X}))
    :q=>fcSet(n,fcFit(n,{...c0,x:c0.x+q[0]-p0[0],y:c0.y+q[1]-p0[1]}));
  const mm=ev=>{const q=dwXY(st,ev);if(!q)return;move(q);fcPaint(n)};
  const up=()=>{window.removeEventListener("mousemove",mm);window.removeEventListener("mouseup",up);fcRepaint(n)};
  window.addEventListener("mousemove",mm);window.addEventListener("mouseup",up);
}
function fcKey(id,e){
  const n=fcNode(id);if(!n||fcRo(n))return;
  const k=e.key,d=e.shiftKey?.05:.01,v={ArrowLeft:[-d,0,0],ArrowRight:[d,0,0],ArrowUp:[0,-d,0],ArrowDown:[0,d,0],"+":[0,0,d],"=":[0,0,d],"-":[0,0,-d]}[k];
  if(/^Arrow/.test(k)){e.preventDefault();e.stopPropagation()}
  if(!v||!fcRoom(n))return;e.preventDefault();
  const c=fcCircle(n,fcStream(n));fcSet(n,fcFit(n,{x:c.x+v[0],y:c.y+v[1],r:c.r+v[2]}));fcRepaint(n);
}

// ── Наложение текста на видео камеры: свойство overlayTexts (профиль vms.camera/1 1.5, пробел F37, PMD-5967) ──
// Надпись — точка привязки pos (левый верхний угол, доли кадра), текст и вид: шрифт, начертание, размер в пунктах для кадра
// высотой 1080, цвет, обводка, фон. Окно надписи берёт размер текста: размер букв задаёт поле «Размер», а не рамка.
// Поля вида — как у титров кассы (posLookCard): overlayFont, overlayFontSize, overlayColor, overlayBg, overlayBgTransparency.
// Значение сервера — unitProps.get(id).overlayTexts, значение черновика карточки — n.xprops.overlayTexts (шаг плана
// «Надписи на кадре», «Применить» шлёт весь список). Рабочий список otStore (с id для выбора и плана) собирается из
// значения черновика или сервера и пересобирается, когда оно изменилось не здесь: «Сбросить», ответ сервера.
// Предел числа надписей и размера — из схемы вида камеры (nodeProps); нет свойства — блока нет
// Начертания — значения enum схемы вида (otStyles), здесь их подписи. Шрифты — список fonts сервера камеры (serverFonts)
const OT_STYLE_RU={normal:"Обычный",bold:"Жирный",italic:"Курсив","bold-italic":"Жирный курсив",underline:"Подчёркнутый",strikeout:"Зачёркнутый"};
// Цвета — данные примера (как цвет титров кассы): быстрый выбор; «Другой цвет» открывает полную палитру
const OT_COLORS=[["#ffffff","Белый"],["#ffd60a","Жёлтый"],["#3ddc84","Зелёный"],["#22d3ee","Голубой"],["#ff4d4f","Красный"],["#000000","Чёрный"]];
const OT_KEYS=["text","pos","font","fontName","style","underline","strikeout","size","height","color","outline","outlineColor","outlineW","bg","bgColor","bgClear"];
const otStore=new Map(),otShots=new Map();let otSeq=0;
let ot={id:null,tool:false,sel:null,view:false,drag:false,inl:null};
// Шрифт надписи: fontName (любой шрифт сервера, vms.camera/1 1.11) главнее font (перечень имён профиля 1.5);
// font держит имя из перечня — его читают клиенты, которые fontName не знают
const otFont=a=>a.fontName||a.font;
// Подчёркивание и зачёркивание — флажки underline, strikeout (1.11) поверх начертания style
const otDeco=a=>[a.underline&&"underline",a.strikeout&&"line-through"].filter(Boolean).join(" ");
const otHas=(n,k)=>!!otSchema(n)?.items?.properties?.[k];
// Умолчания надписи — default схемы вида (otDef): новая надпись берёт их, а не константы страницы
function otDef(n){const p=otSchema(n)?.items?.properties||{},o={};OT_KEYS.forEach(k=>{if(p[k]?.default!==undefined)o[k]=p[k].default});return o}
// Высота текста — доля высоты кадра; size в пунктах для кадра высотой 1080 держится рядом (size = height × 1080 / 1,73)
const otHeightOfSize=v=>+(Math.round(+v)*1.73/1080).toFixed(3);
const otSizeOfHeight=v=>Math.round(+v*1080/1.73);
function otNew(id,text,pos,o,n){
  const d=otDef(n),a=Object.assign({id,text,pos},d,o||{},{id});
  if(o?.height===undefined)a.height=o?.size!==undefined?otHeightOfSize(o.size):d.height??otHeightOfSize(d.size??56);
  if(o?.size===undefined)a.size=otSizeOfHeight(a.height);
  return a;
}
function otSchema(n){return nodeProps(n).overlayTexts||null}
function otMax(n){return otSchema(n)?.maxItems||8}
function otSize(n){const s=otSchema(n)?.items?.properties?.size;return{min:s?.minimum??8,max:s?.maximum??200}}
function otHeight(n){const s=otSchema(n)?.items?.properties?.height;return s?{min:s.minimum??.05,max:s.maximum??1}:null}
function otTextMax(n){return otSchema(n)?.items?.properties?.text?.maxLength||128}
function otFontMax(n){return otSchema(n)?.items?.properties?.fontName?.maxLength||64}
// Начертания — из enum схемы вида; подпись неизвестного значения — его код
function otStyles(n){return(otSchema(n)?.items?.properties?.style?.enum||Object.keys(OT_STYLE_RU)).map(v=>[v,OT_STYLE_RU[v]||v])}
// Только чтение: сервер не принимает правку свойства (Unit.writable через canWrite или readOnly в схеме вида)
function otRo(n){return!canWrite(n,"overlayTexts")||!!otSchema(n)?.readOnly}
// Список со стороны сервера: значения по умолчанию заполнены, id — по порядку ("s0", "s1", …)
// Поля надписи, которых консоль не знает (новее профиля), лежат в _extra и уходят на сервер как есть
function otNorm(v,n){return(Array.isArray(v)?v:[]).map((x,i)=>{
  const text=String(x?.text??""),pos=Array.isArray(x?.pos)?[+x.pos[0],+x.pos[1]]:[0,0],known={},extra={};
  Object.keys(x||{}).forEach(k=>{if(OT_KEYS.includes(k))known[k]=x[k];else if(k!=="id")extra[k]=x[k]});
  const a=otSafe(otNew("s"+i,text,pos,Object.assign(known,{text,pos}),n),n);
  if(Object.keys(extra).length)a._extra=extra;
  return a})}
// Надпись в виде свойства схемы: без id, поля в одном порядке (по нему сравнивают с сервером)
function otWire(a){const o={};OT_KEYS.forEach(k=>{o[k]=k==="pos"?a.pos.slice():a[k]});return a._extra?Object.assign(o,JSON.parse(JSON.stringify(a._extra))):o}
function otServer(n){return otNorm(unitProps.get(n.id)?.overlayTexts,n).map(otWire)}
// Значение черновика, а без него — сервера
function otSrc(n){const x=n.xprops;return x&&Object.prototype.hasOwnProperty.call(x,"overlayTexts")?x.overlayTexts:unitProps.get(n.id)?.overlayTexts}
function otOf(n){
  const raw=JSON.stringify(otSrc(n)??null),st=otStore.get(n.id);
  if(!st||st.raw!==raw){
    otStore.set(n.id,{raw,list:otNorm(otSrc(n),n)});
    // Список собран заново (сброс, ответ сервера): выбор, ввод на кадре и инструмент относились к прежнему
    if(ot.id===n.id){ot.sel=null;ot.inl=null;ot.tool=false}
  }
  return otStore.get(n.id).list;
}
function otNode(id){return find(id)?.n||null}
function otCur(n){return ot.id===n.id?ot:{tool:false,sel:null,view:false,inl:null}}
function otFocus(n){if(ot.id!==n.id)ot={id:n.id,tool:false,sel:null,view:false,drag:false,inl:null};return ot}
function otColorName(c){const x=OT_COLORS.find(x=>x[0]===c);return x?i18n(x[1]):c}
function otCount(k){return k?`${k} ${i18n(plural(k,"надпись|надписи|надписей"))}`:i18n("нет надписей")}
function otSum(n){return otCount(otOf(n).length)}
function otShotAt(n){if(!otShots.has(n.id))otShots.set(n.id,Date.now());return new Date(otShots.get(n.id)).toLocaleTimeString(uiLang==="en"?"en-GB":"ru-RU")}
// Окно надписи по тексту: размер букв в единицах кадра (DW_Y — высота кадра), ширина — оценка по средней ширине буквы шрифта
const OT_W={"Arial":.55,"Segoe UI":.54,"Verdana":.63,"Courier New":.6,"Consolas":.55};
function otFs(a){return a.height*DW_Y/1.3}
function otBox(a){const fsz=otFs(a),pad=fsz*.25,w=Math.max(1,(a.text||" ").length)*fsz*(OT_W[otFont(a)]||.56)*(/bold/.test(a.style)?1.07:1)+pad*2;
  return{x:a.pos[0]*DW_X,y:a.pos[1]*DW_Y,w,h:fsz*1.3,fs:fsz,pad}}
function otFits(a){const b=otBox(a);return b.x+b.w<=DW_X+.01&&b.y+b.h<=DW_Y+.01}
// Значения вида проверены: цвет — #rrggbb, шрифт и начертание — из списков (значения уходят в атрибуты style и SVG)
const OT_HEX=/^#[0-9a-f]{6}$/i;
const otNum=(v,lo,hi,d)=>{v=Math.round(+v);return Number.isFinite(v)?Math.min(hi,Math.max(lo,v)):d};
function otSafe(a,n){
  const sz=n?otSize(n):{min:8,max:200},ht=(n&&otHeight(n))||{min:.05,max:1},d=n?otDef(n):{};
  a.size=otNum(a.size,sz.min,sz.max,d.size??56);
  a.height=Number.isFinite(+a.height)?+Math.min(ht.max,Math.max(ht.min,+a.height)).toFixed(3):d.height??ht.min;a.outlineW=otNum(a.outlineW,1,4,2);a.bgClear=otNum(a.bgClear,0,90,40);
  a.outline=!!a.outline;a.bg=!!a.bg;
  a.pos=(Array.isArray(a.pos)?a.pos:[0,0]).slice(0,2).map(v=>Number.isFinite(+v)?+Math.min(1,Math.max(0,+v)).toFixed(4):0);
  ["color","outlineColor","bgColor"].forEach(k=>{if(!OT_HEX.test(a[k]||""))a[k]=d[k]||"#000000"});
  // Имя шрифта идёт в атрибуты и стиль: кавычки, скобки, обратная косая и точка с запятой из него убраны
  const clean=v=>String(v||"").replace(/['"\\<>;{}]/g,"").slice(0,n?otFontMax(n):64);
  // Данные 1.11 до флажков: style underline или strikeout — обычное начертание и флажок
  if(a.style==="underline"||a.style==="strikeout"){a[a.style]=true;a.style="normal"}
  const fe=n&&otSchema(n)?.items?.properties?.font?.enum;
  if(n&&otHas(n,"fontName")){
    // Шрифт вне перечня font уходит в fontName; font — прежнее имя из перечня или умолчание
    const want=clean(a.fontName||a.font);
    if(fe?fe.includes(want):want)a.font=want;else if(fe&&!fe.includes(a.font))a.font=d.font||fe[0];
    if(want&&want!==a.font)a.fontName=want;else delete a.fontName;
  }else{a.font=clean(a.font)||d.font||"";if(fe&&!fe.includes(a.font))a.font=d.font||fe[0];delete a.fontName}
  ["underline","strikeout"].forEach(k=>{if(n&&otHas(n,k))a[k]=!!a[k];else delete a[k]});
  if(!(n?otStyles(n):Object.entries(OT_STYLE_RU)).some(x=>x[0]===a.style))a.style=d.style||"normal";
  return a}
function otEdit(n){otFocus(n);return otOf(n)}
// Список → черновик карточки: равный серверному значению снимает ключ (строки плана нет)
function otCommit(n){
  const st=otStore.get(n.id);if(!st)return;
  const w=st.list.map(otWire),x=n.xprops||(n.xprops={});
  if(JSON.stringify(w)===JSON.stringify(otServer(n)))delete x.overlayTexts;else x.overlayTexts=w;
  st.raw=JSON.stringify(otSrc(n)??null);
  setD(true);
}

function otSecHtml(n){
  if(!otSchema(n))return"";
  const sum=otSum(n);
  return`<div class="card ot-sec" data-sec="ot"${pfa(n,"overlayTexts")} data-cs-sum="${escHtml(sum)}"><div class="ch">${i18n("Наложение текста")}<span class="sub" style="font-weight:400" data-ot-sum>${escHtml(sum)}</span></div><div class="cb"><div data-ot-body>${otBodyHtml(n)}</div></div></div>`;
}
function otBodyHtml(n){
  const c=otCur(n),list=otOf(n),max=otMax(n),full=list.length>=max,ro=otRo(n);
  const add=`<button type="button" id="ot-add" class="btn s${c.tool?" on":""}" aria-pressed="${c.tool}" ${ro?`disabled data-tip="${i18n("Сервер не принимает правку надписей")}"`:full?`disabled data-tip="${i18n("Надписей уже")} ${max}. ${i18n("Сначала убрать одну надпись.")}"`:""} ${onEv("click",["otTool",n.id])}>${lu("plus")}${i18n("Добавить надпись")}</button>`;
  const tools=`<div class="dw-tools">${add}<span class="dw-lay"><button type="button" id="ot-view" class="btn s${c.view?" on":""}" aria-pressed="${c.view}" data-tip="${i18n("Показать кадр так, как его видит оператор: без рамок")}" ${onEv("click",["otView",n.id])}>${lu(c.view?"eye-off":"eye")}${i18n("Как видит оператор")}</button></span></div>`;
  const inl=c.inl&&list.find(a=>a.id===c.inl),ib=inl&&otBox(inl);
  const inlEl=inl?`<input type="text" class="ot-inl" maxlength="${otTextMax(n)}" value="${escHtml(inl.text)}" aria-label="${i18n("Текст надписи")}" style="left:${(ib.x/DW_X*100).toFixed(2)}%;top:${(ib.y/DW_Y*100).toFixed(2)}%;font-size:${(ib.fs/DW_X*100).toFixed(3)}cqw;font-family:'${escHtml(otFont(inl))}';${otDeco(inl)?`text-decoration:${otDeco(inl)};`:""}color:${escHtml(inl.color)}" ${onEv("keydown",["otInlKey",n.id,inl.id,onEv.event])} ${onEv("blur",["otInlEnd",n.id,inl.id,onEv.value])}>`:"";
  const stage=`<div class="dw-stage ot-stage${c.tool?" draw":""}" tabindex="0" role="application" aria-label="${i18n("Кадр камеры: надписи поверх видео")}" data-ot-stage="${escHtml(n.id)}"${ro?"":` ${onEv("mousedown",["otDown",n.id,onEv.el,onEv.event])} ${onEv("dblclick",["otDbl",n.id,onEv.event])} ${onEv("keydown",["otKey",n.id,onEv.event])}`}>
      ${dwSceneSvg()}<svg class="ot-ov" viewBox="0 0 ${DW_X} ${DW_Y}" preserveAspectRatio="none" data-ot-geo>${otGeoSvg(n)}</svg>${inlEl}
      <span class="pm-frame-t ot-frame-t">${i18n("Стоп-кадр")} · ${escHtml(otShotAt(n))}</span></div>`;
  const under=`<div class="pm-under"><p class="sub dw-hint" data-ot-hint>${i18n(otHint(n))}</p><button type="button" class="btn s" data-tip="${i18n("Взять с камеры новый кадр. Надписи остаются на своих местах кадра.")}" ${onEv("click",["otShot",n.id])}>${lu("refresh-cw")}${i18n("Новый кадр")}</button></div>`;
  const rows=list.length?list.map((a,i)=>{
      const on=c.sel===a.id,bad=!otFits(a),nm=a.text||i18n("Пустая надпись");
      return`<div class="ot-row${on?" on":""}"><div class="ot-rh"><i class="dw-sw ot-sw" style="background:${escHtml(a.color)}"></i><button type="button" id="ot-r-${escHtml(a.id)}" class="lk ot-name" aria-expanded="${on}"${on?` aria-controls="ot-f-${i}"`:""} data-tip="${escHtml(nm)}" ${onEv("click",["otSel",n.id,a.id])}>${escHtml(nm)}</button>${bad?`<span class="ot-warn" data-tip="${i18n("Надпись выходит за край кадра")}" aria-label="${i18n("Надпись выходит за край кадра")}">${lu("triangle-alert")}</span>`:""}<span class="sub ot-meta">${escHtml(otFont(a))}, ${otHeight(n)&&a.height!=null?`${Math.round(a.height*100)} %`:a.size}</span><button type="button" class="btn s pm-del"${ro?" disabled":""} data-tip="${i18n("Убрать надпись")}" aria-label="${i18n("Убрать надпись")}: ${escHtml(nm)}" ${onEv("click",["otDel",n.id,a.id])}>${lu("trash")}</button></div>${on?otFormHtml(n,a,i,ro):""}</div>`}).join("")
    :`<p class="sub pm-empty">${i18n("Надписей нет. Client показывает кадр без текста.")}</p>`;
  const head=`<div class="pm-h">${i18n("Надписи")}<span class="sub ot-cnt">${list.length} ${i18n("из")} ${max}</span>${list.length>1&&!ro?`<button type="button" class="lk pm-clr" ${onEv("click",["otClear",n.id])}>${i18n("Убрать все")}</button>`:""}</div>`;
  const copy=list.length&&!ro&&cpCanCopy(n)?`<div class="ot-copy"><button type="button" class="btn s" data-tip="${i18n("Поставить такие же надписи на другие камеры")}" ${onEv("click",["otCopy",n.id])}>${i18n("Применить к другим")}…</button></div>`:"";
  const who=`<div class="nt pm-who"><div class="pm-h">${i18n("Кто и где видит надписи")}</div><ul>
      <li>${i18n("Client показывает надписи поверх видео этой камеры всем операторам: в раскладках, на видеостене и в архиве.")}</li>
      <li>${i18n("Камера не записывает надписи в видео. В экспорт и на снимки надписи не попадают.")}</li>
    </ul></div>`;
  const rod=ro?`<p class="sub ot-ro">${i18n("Сервер не принимает правку надписей. Надписи только для просмотра.")}</p>`:"";
  return`<div class="pm-grid"><div class="pm-left">${tools}${stage}${under}</div><div class="pm-right">${head}<div class="pm-list ot-list">${rows}</div>${copy}${who}</div></div>${rod}`;
}
function otFormHtml(n,a,i,ro){
  const bad=!otFits(a),fid=`ot-${i}`,id=n.id,ev=(k,v)=>onEv("change",["otSet",id,a.id,k,v]);
  const sel=(k,opts,cur=a[k])=>`<select id="${fid}-${k}" ${ev(k,onEv.value)}>${opts.map(([v,t])=>`<option value="${escHtml(v)}" ${String(v)===String(cur)?"selected":""}>${escHtml(i18n(t))}</option>`).join("")}</select>`;
  const other=!OT_COLORS.some(x=>x[0]===a.color);
  const quick=OT_COLORS.map(([c,l],j)=>{const on=a.color===c,tab=on||other&&j===0;return`<button type="button" id="${fid}-c${j}" class="ot-c${on?" on":""}" role="radio" aria-checked="${on}" tabindex="${tab?0:-1}" aria-label="${i18n(l)}" data-tip="${i18n(l)}" style="--c:${c}" ${onEv("click",["otSet",id,a.id,"color",c])} ${onEv("keydown",["otColorKey",id,a.id,j,onEv.event])}></button>`}).join("");
  const sz=otSize(n),ht=otHeight(n);
  return`<div class="ot-form" id="ot-f-${i}"><fieldset class="ot-fs"${ro?" disabled":""}>
    <div class="g ot-g">
      <div class="sf-wide"><label for="${fid}-t">${i18n("Текст")}</label><input id="${fid}-t" class="ot-inp" type="text" maxlength="${otTextMax(n)}" value="${escHtml(a.text)}" ${onEv("input",["otSet",id,a.id,"text",onEv.value])}><p class="sub ot-msg ot-rule" data-ot-empty style="display:none">${i18n("Пустой текст не сохраняется. Чтобы убрать надпись, нажать корзину.")}</p></div>
      <div><label for="${fid}-font">${i18n("Шрифт")}</label>${sel("font",fontOpts(n,otFont(a)).map(f=>[f,f]),otFont(a))}</div>
      <div><label for="${fid}-style">${i18n("Начертание")}</label>${sel("style",otStyles(n))}</div>
      ${ht?`<div><label for="${fid}-height">${i18n("Высота текста, % кадра")}</label><input id="${fid}-height" type="number" min="${Math.round(ht.min*100)}" max="${Math.round(ht.max*100)}" step="1" value="${Math.round(a.height*100)}" ${ev("height",onEv.value)}></div>`
      :`<div><label for="${fid}-size">${i18n("Размер, пт")}</label><input id="${fid}-size" type="number" min="${sz.min}" max="${sz.max}" step="2" value="${a.size}" ${ev("size",onEv.value)}></div>`}
      ${otHas(n,"underline")||otHas(n,"strikeout")?`<div class="ot-deco">${["underline","strikeout"].filter(k=>otHas(n,k)).map(k=>`<label class="chk"><input type="checkbox" id="${fid}-${k}" ${a[k]?"checked":""} ${ev(k,onEv.checked)}> ${i18n(k==="underline"?"Подчёркнутый":"Зачёркнутый")}</label>`).join("")}</div>`:""}
      <div class="sf-wide"><label id="${fid}-cl">${i18n("Цвет текста")}</label><div class="ot-cs" role="radiogroup" aria-labelledby="${fid}-cl">${quick}<label class="ot-more${other?" on":""}" data-tip="${i18n("Другой цвет: полная палитра")}"><input type="color" id="${fid}-color" value="${escHtml(colorFull(a.color))}" aria-label="${i18n("Другой цвет")}" ${ev("color",onEv.value)}>${i18n("Другой")}</label></div></div>
      <div class="sf-wide ot-pair"><label class="chk"><input type="checkbox" id="${fid}-ol" ${a.outline?"checked":""} ${ev("outline",onEv.checked)}> ${i18n("Обводка")}</label>${a.outline?`<input type="color" id="${fid}-oc" class="exp-swatch" value="${escHtml(colorFull(a.outlineColor))}" aria-label="${i18n("Цвет обводки")}" data-tip="${i18n("Цвет обводки")}" ${ev("outlineColor",onEv.value)}><select id="${fid}-ow" aria-label="${i18n("Толщина обводки")}" ${ev("outlineW",onEv.value)}>${[1,2,3,4].map(w=>`<option value="${w}" ${a.outlineW===w?"selected":""}>${w} ${i18n("пт")}</option>`).join("")}</select>`:""}</div>
      <div class="sf-wide ot-pair"><label class="chk"><input type="checkbox" id="${fid}-bg" ${a.bg?"checked":""} ${ev("bg",onEv.checked)}> ${i18n("Фон")}</label>${a.bg?`<input type="color" id="${fid}-bc" class="exp-swatch" value="${escHtml(colorFull(a.bgColor))}" aria-label="${i18n("Цвет фона")}" data-tip="${i18n("Цвет фона")}" ${ev("bgColor",onEv.value)}><span class="pos-range ot-range"><label for="${fid}-clr">${i18n("Прозрачность")}: ${a.bgClear} %</label><input id="${fid}-clr" type="range" min="0" max="90" step="5" value="${a.bgClear}" ${ev("bgClear",onEv.value)}></span>`:""}</div>
      <div><label for="${fid}-x">${i18n("Слева, %")}</label><input id="${fid}-x" type="number" min="0" max="100" step="1" value="${Math.round(a.pos[0]*100)}" ${ev("x",onEv.value)}></div>
      <div><label for="${fid}-y">${i18n("Сверху, %")}</label><input id="${fid}-y" type="number" min="0" max="100" step="1" value="${Math.round(a.pos[1]*100)}" ${ev("y",onEv.value)}></div>
    </div>
    ${bad?`<p class="sub ot-msg bad">${lu("triangle-alert")}${i18n("Надпись выходит за край кадра. Client обрежет текст. Уменьшить размер, сократить текст или сдвинуть надпись.")}</p>`:""}
  </fieldset></div>`;
}
function otHint(n){
  const c=otCur(n);
  if(c.view)return"Так кадр видит оператор. Чтобы изменить надписи, нажать «Как видит оператор» ещё раз.";
  if(c.inl)return"Ввести текст. Enter сохраняет текст, Esc отменяет правку.";
  if(c.tool)return"Щёлкнуть по кадру там, где начинается надпись, или нажать Enter: надпись встанет в левый верхний угол. Esc отменяет.";
  if(c.sel)return"Чтобы сдвинуть надпись, тянуть её за любое место или нажимать стрелки. Двойной щелчок по надписи изменяет текст. Delete убирает надпись.";
  if(otOf(n).length)return"Щёлкнуть надпись на кадре или в списке, чтобы изменить её. Двойной щелчок изменяет текст сразу на кадре.";
  return"Нажать «Добавить надпись» и щёлкнуть по кадру: например, там, где написать название улицы или направление взгляда камеры.";
}
function otGeoSvg(n){
  const c=otCur(n);let h=`<defs><clipPath id="otc-frame"><rect width="${DW_X}" height="${DW_Y}"/></clipPath></defs><g clip-path="url(#otc-frame)">`;
  otOf(n).forEach(a=>{
    const b=otBox(a),on=c.sel===a.id,bad=!otFits(a),st=a.style;
    if(a.bg)h+=`<rect x="${b.x.toFixed(2)}" y="${b.y.toFixed(2)}" width="${b.w.toFixed(2)}" height="${b.h.toFixed(2)}" fill="${escHtml(a.bgColor)}" fill-opacity="${(1-a.bgClear/100).toFixed(2)}"/>`;
    if(c.inl!==a.id)h+=`<text class="ot-tx" x="${(b.x+b.pad).toFixed(2)}" y="${(b.y+b.h*.52).toFixed(2)}" font-family="${escHtml(otFont(a))}" font-weight="${/bold/.test(st)?700:400}" font-style="${/italic/.test(st)?"italic":"normal"}"${otDeco(a)?` text-decoration="${otDeco(a)}"`:""} font-size="${b.fs.toFixed(2)}" fill="${escHtml(a.color)}"${a.outline?` stroke="${escHtml(a.outlineColor)}" stroke-width="${(a.outlineW*b.fs/18).toFixed(2)}"`:""}>${escHtml(a.text)}</text>`;
    if(!c.view)h+=`<rect class="ot-a${on?" sel":""}${bad?" bad":""}" data-o="${escHtml(a.id)}" x="${b.x.toFixed(2)}" y="${b.y.toFixed(2)}" width="${b.w.toFixed(2)}" height="${b.h.toFixed(2)}"><title>${escHtml(a.text)}</title></rect>`;
  });
  return h+"</g>";
}
function otStageEl(){return document.querySelector("#main [data-ot-stage]")}
function otPaintGeo(n){const g=document.querySelector("#main [data-ot-geo]");if(g)g.innerHTML=otGeoSvg(n);const t=document.querySelector("#main [data-ot-hint]");if(t)t.textContent=i18n(otHint(n))}
function otRepaint(n,keepFocus){
  const b=document.querySelector("#main [data-ot-body]");if(!b){paint();return}
  const ae=document.activeElement,had=ae===otStageEl(),fid=ae?.id,pos=ae?.selectionStart;
  b.innerHTML=otBodyHtml(n);
  const s=document.querySelector("#main [data-ot-sum]");if(s)s.textContent=otSum(n);
  b.closest("[data-sec]")?.setAttribute("data-cs-sum",otSum(n));
  const inl=b.querySelector(".ot-inl");
  if(inl){inl.focus({preventScroll:true});inl.select();return}
  if(had)otStageEl()?.focus({preventScroll:true});
  else if(keepFocus&&fid){const el=document.getElementById(fid);if(el){el.focus({preventScroll:true});try{el.setSelectionRange(pos,pos)}catch(e){}}}
}
function otTool(id){const n=otNode(id);if(!n||otRo(n))return;otFocus(n);ot.tool=!ot.tool;ot.view=false;ot.inl=null;if(ot.tool)ot.sel=null;otRepaint(n);otStageEl()?.focus({preventScroll:true})}
function otView(id){const n=otNode(id);if(!n)return;otFocus(n);ot.view=!ot.view;ot.tool=false;ot.sel=null;ot.inl=null;otRepaint(n,true)}
function otSel(id,aid){const n=otNode(id);if(!n)return;otFocus(n);ot.view=false;ot.tool=false;ot.inl=null;ot.sel=ot.sel===aid?null:aid;otRepaint(n,true)}
function otDel(id,aid){const n=otNode(id);if(!n||otRo(n))return;const l=otEdit(n),i=l.findIndex(x=>x.id===aid);if(i<0)return;l.splice(i,1);otCommit(n);if(ot.sel===aid)ot.sel=null;if(ot.inl===aid)ot.inl=null;otRepaint(n)}
function otClear(id){const n=otNode(id);if(!n||otRo(n))return;otEdit(n).length=0;otCommit(n);ot.sel=null;ot.inl=null;otRepaint(n)}
function otShot(id){const n=otNode(id);if(!n)return;otShots.set(n.id,Date.now());otRepaint(n)}
const otClamp=v=>+Math.min(1,Math.max(0,v)).toFixed(4);
function otSet(id,aid,k,v){
  const n=otNode(id);if(!n||otRo(n))return;const a=otEdit(n).find(x=>x.id===aid);if(!a)return;
  const sz=otSize(n);
  // Пустой текст не сохраняется: поле показывает ввод, под ним правило, в список и в план текст не идёт
  if(k==="text"){
    const empty=!String(v??"").trim(),m=document.querySelector("#main [data-ot-empty]");
    if(m)m.style.display=empty?"":"none";
    if(empty)return;
    v=String(v).slice(0,otTextMax(n));
  }
  const ht=otHeight(n);
  if(k==="size")a.size=Math.max(sz.min,Math.min(sz.max,Math.round(+v)||a.size));
  else if(k==="height"){a.height=Math.max(ht.min,Math.min(ht.max,(+v||0)/100));a.size=otSizeOfHeight(a.height)}
  else if(k==="outlineW"||k==="bgClear")a[k]=+v;
  else if(k==="x"||k==="y"){const j=k==="x"?0:1,p=a.pos.slice(),b=otBox(a),lim=j?Math.max(0,1-b.h/DW_Y):Math.max(0,1-b.w/DW_X);p[j]=otClamp(Math.min(lim,(+v||0)/100));a.pos=p}
  else if(k==="outline"||k==="bg"||k==="underline"||k==="strikeout")a[k]=!!v;
  else if(k==="font"){if(otHas(n,"fontName"))a.fontName=v;else a.font=v}
  else if(k in a)a[k]=v;
  otSafe(a,n);otCommit(n);
  // Текст — сразу, с фокусом в поле. Остальное — кадр сразу, блок после смены фокуса: Tab или щелчок по соседнему полю
  // не теряется, фокус возвращается по id
  if(k==="text")otRepaint(n,true);else{otPaintGeo(n);setTimeout(()=>{if(otNode(id))otRepaint(n,true)},0)}
}
// Новая надпись — чёрная, как в Axxon One (web-configurator overlayText.ts). Умолчание цвета в схеме (#ffffff) —
// для надписей, у которых цвет не задан: так их показывали и раньше
const OT_NEW_COLOR="#000000";
function otAdd(n,p){
  const l=otEdit(n);if(l.length>=otMax(n)){ot.tool=false;otRepaint(n);toast(`${i18n("Надписей не больше")} ${otMax(n)}`);return}
  const a=otSafe(otNew("n"+(Date.now()%1e7)+"_"+(++otSeq),String(n.name||i18n("Надпись")).slice(0,otTextMax(n)),[otClamp(p[0]),otClamp(p[1])],{color:OT_NEW_COLOR},n),n);
  l.push(a);otCommit(n);ot.sel=a.id;ot.tool=false;ot.inl=a.id;otRepaint(n);
}
function otDown(id,st,e){
  const n=otNode(id);if(!n||e.button||otRo(n))return;
  if(e.target.closest?.(".ot-inl"))return;
  otFocus(n);
  if(ot.inl){const el=document.querySelector("#main .ot-inl");if(el)otInlEnd(id,ot.inl,el.value)}
  (otStageEl()||st).focus({preventScroll:true});
  if(ot.view)return;
  const p0=dwXY(st,e);if(!p0)return;
  // Добавление: щелчок ставит надпись по умолчанию и сразу открывает ввод текста на кадре (PMD-5967, п. 3)
  if(ot.tool){e.preventDefault();otAdd(n,p0);return}
  const o=e.target.dataset?.o;
  if(!o){if(ot.sel){ot.sel=null;otRepaint(n)}return}
  e.preventDefault();
  const a=otOf(n).find(x=>x.id===o);if(!a)return;
  if(ot.sel!==o){ot.sel=o;otRepaint(n)}
  // Тянуть можно за любое место окна надписи (PMD-5967, п. 1)
  const orig=a.pos.slice(),b=otBox(a),mw=Math.max(0,1-b.w/DW_X),mh=Math.max(0,1-b.h/DW_Y),stage=otStageEl()||st;
  ot.drag=true;let moved=false;
  const mm=ev=>{const q=dwXY(stage,ev);if(!q)return;if(!moved)otEdit(n);moved=true;a.pos=[otClamp(Math.min(mw,Math.max(0,orig[0]+q[0]-p0[0]))),otClamp(Math.min(mh,Math.max(0,orig[1]+q[1]-p0[1])))];otCommit(n);otPaintGeo(n)};
  const up=()=>{window.removeEventListener("mousemove",mm);window.removeEventListener("mouseup",up);ot.drag=false;if(moved)otRepaint(n)};
  window.addEventListener("mousemove",mm);window.addEventListener("mouseup",up);
}
// Двойной щелчок по надписи — ввод текста прямо на кадре (PMD-5967, п. 2)
function otDbl(id,e){const n=otNode(id);if(!n||ot.view||otRo(n))return;const o=e.target.dataset?.o;if(!o)return;e.preventDefault();otFocus(n);ot.sel=o;ot.inl=o;otRepaint(n)}
function otInlKey(id,aid,e){
  e.stopPropagation();
  if(e.key==="Enter"){e.preventDefault();otInlEnd(id,aid,e.target.value,true)}
  else if(e.key==="Escape"){e.preventDefault();const n=otNode(id);if(!n)return;ot.inl=null;otRepaint(n);otStageEl()?.focus({preventScroll:true})}
}
// Enter — весь блок заново, фокус на кадре. Уход фокуса — без перестройки блока: щелчок по другой кнопке не теряется
// (и paint() во время ввода не оставляет второе поле). Пустой текст не сохраняется: надпись убирают корзиной
function otInlEnd(id,aid,v,full){
  const n=otNode(id);if(!n||ot.inl!==aid)return;
  if(!otOf(n).some(x=>x.id===aid)){ot.inl=null;return}
  ot.inl=null;
  const a=otOf(n).find(x=>x.id===aid);if(!a)return;
  const t=String(v??"").trim()?String(v).slice(0,otTextMax(n)):a.text;
  if(a.text!==t){otEdit(n);a.text=t;otCommit(n)}
  if(full){otRepaint(n);otStageEl()?.focus({preventScroll:true});return}
  document.querySelectorAll("#main .ot-inl").forEach(el=>el.remove());
  otPaintGeo(n);
  const nm=a&&document.getElementById("ot-r-"+a.id);if(nm){nm.textContent=a.text;nm.dataset.tip=a.text}
  const f=a&&document.querySelector("#main .ot-row.on .ot-inp");if(f&&document.activeElement!==f)f.value=a.text;
}
function otKey(id,e){
  const n=otNode(id);if(!n)return;
  if(e.target.closest?.(".ot-inl"))return;
  const k=e.key,stop=()=>{e.preventDefault();e.stopPropagation()};
  if(/^Arrow/.test(k))stop();
  if(ot.id!==n.id)return;
  if(k==="Escape"&&ot.tool){stop();ot.tool=false;otRepaint(n);return}
  // Добавление с клавиатуры (WCAG 2.1.1): Enter или пробел ставит надпись в левый верхний угол и открывает ввод
  if((k==="Enter"||k===" ")&&ot.tool){stop();otAdd(n,[.03,.04]);return}
  const a=ot.sel&&otOf(n).find(x=>x.id===ot.sel);if(!a)return;
  if(k==="Enter"||k==="F2"){stop();ot.inl=a.id;otRepaint(n);return}
  if(k==="Delete"||k==="Backspace"){stop();otDel(id,a.id);return}
  const d=e.shiftKey?.05:.01,v={ArrowLeft:[-d,0],ArrowRight:[d,0],ArrowUp:[0,-d],ArrowDown:[0,d]}[k];if(!v)return;
  const z=otEdit(n).find(x=>x.id===a.id),b=otBox(z);
  z.pos=[otClamp(Math.min(Math.max(0,1-b.w/DW_X),z.pos[0]+v[0])),otClamp(Math.min(Math.max(0,1-b.h/DW_Y),z.pos[1]+v[1]))];otCommit(n);otRepaint(n);
}
// Быстрые цвета — группа radio: стрелки выбирают соседний цвет, Tab уходит из группы
function otColorKey(id,aid,j,e){
  const d={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key];if(!d)return;
  e.preventDefault();const k=(j+d+OT_COLORS.length)%OT_COLORS.length,fid=e.target.id.replace(/-c\d+$/,"");
  otSet(id,aid,"color",OT_COLORS[k][0]);setTimeout(()=>document.getElementById(`${fid}-c${k}`)?.focus({preventScroll:true}),0);
}
// «Применить к другим…»: окно камеры с отмеченной группой «Надписи на кадре» (PMD-5967, п. 1)
function otCopy(id){openCopyDialog(id);if(cp&&cp.src.id===id){cp.groups.add("osd");renderCopyDialog()}}
function otCopyText(src){const l=otOf(src);return l.length?l.map(a=>`«${a.text}»`).join(", "):i18n("нет надписей")}
// Получатель группы «Надписи на кадре»: у вида камеры есть свойство overlayTexts
function otCanGet(n){return handCam(n)&&!!otSchema(n)&&!otRo(n)}
// Строка плана карточки: одна строка «Надписи на кадре». «Было» — число надписей, «Станет» — что добавили, изменили, убрали
const OT_KEY_RU={text:"текст",font:"шрифт",fontName:"шрифт",style:"начертание",underline:"подчёркивание",strikeout:"зачёркивание",size:"размер",height:"высота текста",color:"цвет",outline:"обводка",outlineColor:"цвет обводки",outlineW:"толщина обводки",bg:"фон",bgColor:"цвет фона",bgClear:"прозрачность фона",pos:"место"};
// Значение ключа для строки плана
function otVal(a,k){
  const on=v=>i18n(v?"вкл.":"выкл.");
  if(k==="text")return`«${a.text}»`;
  if(k==="size")return`${a.size} ${i18n("пт")}`;
  if(k==="height")return`${Math.round(a.height*100)} %`;
  if(k==="color")return otColorName(a.color).toLowerCase();
  if(k==="style")return i18n(OT_STYLE_RU[a.style]||a.style).toLowerCase();
  if(k==="pos")return`${i18n("слева")} ${Math.round(a.pos[0]*100)} %, ${i18n("сверху")} ${Math.round(a.pos[1]*100)} %`;
  if(k==="outline"||k==="underline"||k==="strikeout")return on(a[k]);
  if(k==="font"||k==="fontName")return otFont(a);
  if(k==="outlineW")return`${a.outlineW} ${i18n("пт")}`;
  if(k==="bg")return on(a.bg);
  if(k==="bgClear")return`${a.bgClear} %`;
  return String(a[k]);
}
// «Было → станет» одного ключа; единица измерения — один раз, после нового значения
function otChange(w,a,k){
  const unit={size:i18n("пт"),outlineW:i18n("пт"),bgClear:"%"}[k];
  return unit?`${w[k]} → ${a[k]} ${unit}`:`${otVal(w,k)} → ${otVal(a,k)}`;
}
// Что изменилось между значением сервера from и значением черновика to: надписи сравниваются по id рабочего списка
function otDiffText(n,from,to){
  const was=new Map(otNorm(from,n).map(a=>[a.id,a])),st=otStore.get(n.id);
  const now=st&&JSON.stringify(st.list.map(otWire))===JSON.stringify(to)?st.list:otNorm(to,n);
  const out=[];
  now.forEach(a=>{const w=was.get(a.id);
    if(!w){out.push(`${i18n("добавлена")} «${a.text}»`);return}
    // Размер в пунктах идёт за высотой текста: в плане одна строка «высота текста»
    // Шрифт — одна строка по видимому имени (fontName или font)
    const ch=OT_KEYS.filter(k=>k==="fontName"?false:k==="font"?otFont(w)!==otFont(a):JSON.stringify(w[k])!==JSON.stringify(a[k])&&!(k==="size"&&w.height!==a.height));
    if(ch.length)out.push(`«${w.text}»: ${ch.map(k=>`${i18n(OT_KEY_RU[k])} — ${otChange(w,a,k)}`).join(", ")}`)});
  was.forEach((a,id)=>{if(!now.some(x=>x.id===id))out.push(`${i18n("убрана")} «${a.text}»`)});
  return out.join("; ")
}
// ── Раздел «Слежение Tag&Track Pro» на вкладке «PTZ»: после «Патрулирования и предустановок» ──
// Раздел во всю ширину: режим и время на объекте, карточки обзорных камер (кадр с точками и сеткой, состояние),
// калибровка — на месте карточек: кадр PTZ и кадр обзорной камеры рядом, под ними таблица точек
function ttSecHtml(n){
  if(!n.ptz||nodeFieldOff(n,"ptz"))return"";
  const st=ttOf(n),m=TT_MODES.find(x=>x[0]===st.mode)||TT_MODES[0],ready=ttReady(st).length;
  const sum=`${i18n(m[1])} · ${i18n("обзорных камер с привязкой")}: ${ready} ${i18n("из")} ${st.ovs.length}`;
  return`<div class="card tt-sec" data-sec="tt" data-cs-sum="${escHtml(sum)}"><div class="ch">${i18n("Слежение Tag&Track Pro")}<span class="sub" style="font-weight:400">${escHtml(sum)}</span></div><div class="cb"><div data-tt-body>${ttBodyHtml(n)}</div></div></div>`;
}
function ttBodyHtml(n){return cvCalib?.id===n.id?ttCalibHtml(n):ttOverviewHtml(n)}
function ttRepaint(n){const b=document.querySelector("#main [data-tt-body]");if(!b){paint();return}
  // Перерисовка без дрожания: старые кадры (canvas) переносим в новую разметку — кадр не мигает пустым, страница не
  // прокручивается; прокрутку таблицы точек и фокус на обзорном кадре сохраняем
  const key=c=>c.dataset.ttPtz?"p"+c.dataset.ttPtz:c.dataset.ttOv?"o"+c.dataset.ttOv:"t"+c.dataset.ttThumb;
  const old=new Map([...b.querySelectorAll("canvas")].map(c=>[key(c),c])),tw=b.querySelector(".tt-tw")?.scrollTop,foc=document.activeElement?.matches?.("#main .tt-ov-f");
  b.innerHTML=ttBodyHtml(n);
  b.querySelectorAll("canvas").forEach(c=>{const o=old.get(key(c));if(o)c.replaceWith(o)});
  if(tw!=null){const w=b.querySelector(".tt-tw");if(w)w.scrollTop=tw}
  if(foc)b.querySelector(".tt-ov-f")?.focus({preventScroll:true});const s=b.closest(".tt-sec"),st=ttOf(n);if(s){const m=TT_MODES.find(x=>x[0]===st.mode),t=`${i18n(m[1])} · ${i18n("обзорных камер с привязкой")}: ${ttReady(st).length} ${i18n("из")} ${st.ovs.length}`;s.dataset.csSum=t;const h=s.querySelector(":scope>.ch>.sub");if(h)h.textContent=t}}
function ttOverviewHtml(n){
  const st=ttOf(n),m=TT_MODES.find(x=>x[0]===st.mode)||TT_MODES[0],ready=ttReady(st).length;
  const used=new Set(st.ovs.map(o=>o.cam)),cand=ttCandidates(n).filter(c=>!used.has(c.id));
  const freqOn=["auto","userPriority","ptzPriority"].includes(st.mode);
  const cards=st.ovs.map(o=>{const c=find(o.cam)?.n,s=ttOvStatus(o),chk=ttCheck(o.pts),bound=!chk.block.length;
    return`<li class="tt-card ${bound?"":"off"}" data-tt-ov-row="${escHtml(o.cam)}">
      <button type="button" class="tt-thumb" data-tip="${i18n("Открыть калибровку")}" aria-label="${escHtml(`${i18n("Открыть калибровку")} ${c?.name||""}`)}" ${onEv("click",["ttCalibOpen",`${n.id}`,`${o.cam}`])}><canvas data-tt-thumb="${escHtml(o.cam)}" data-tt-ptzid="${escHtml(n.id)}" width="480" height="270" aria-hidden="true"></canvas></button>
      <div class="tt-card-b">
        <div class="tt-card-h"><span class="tt-st ${s.cls}" aria-hidden="true">${lu(s.ic,14)}</span><b data-tip="${escHtml(c?.name||"")}">${escHtml(c?.name||o.cam)}</b><span class="tt-chip ${bound?"ok":"bad"}">${i18n(bound?"есть привязка":"нет привязки")}</span></div>
        <div class="tt-card-t ${s.cls==="bad"?"cv-bad":""}">${escHtml(s.t)}</div>
        ${chk.warn.length&&bound?`<div class="tt-card-t cv-bad">${escHtml(chk.warn[0])}</div>`:""}${ttErrLines(n,o.cam)}
        <div class="tt-card-a"><button type="button" class="btn s ${bound?"":"pri"}" ${onEv("click",["ttCalibOpen",`${n.id}`,`${o.cam}`])}>${lu("crosshair",14)}${i18n(bound?"Изменить калибровку":"Продолжить калибровку")}</button>
        <button type="button" class="btn s btn-icon" data-tip="${i18n("Отвязать обзорную камеру")}" aria-label="${escHtml(`${i18n("Отвязать обзорную камеру")} ${c?.name||""}`)}" ${pendingDelHas(`tt:${n.id}/${o.cam}`)?"disabled":""} ${onEv("click",["ttOvDel",`${n.id}`,`${o.cam}`])}>${lu("trash",14)}</button></div>
      </div></li>`}).join("");
  const add=`<li class="tt-card tt-card-add"><div class="tt-card-b"><b>${i18n("Обзорная камера")}</b><p class="sub">${i18n("Обзорная камера видит объекты, PTZ-камера поворачивается к ним. Камере нужен детектор с трекером объектов")}</p>
    <select data-tt-add aria-label="${i18n("Добавить обзорную камеру")}" ${cand.length?"":"disabled"} ${onEv("change",["ttOvAdd",`${n.id}`,onEv.value])}><option value="">${i18n(cand.length?"Добавить обзорную камеру…":"Других камер нет")}</option>${cand.map(c=>`<option value="${escHtml(c.id)}">${escHtml(c.name)}</option>`).join("")}</select></div></li>`;
  const warn=st.mode!=="off"&&!ready?`<p class="nt tt-note">${lu("triangle-alert",14)}${i18n(st.ovs.length?"Слежение не работает: нет привязки ни у одной обзорной камеры. Поставить у камеры не меньше шести точек":"Слежение не работает: нет обзорной камеры")}</p>`:"";
  return`<div class="tt-top">
      <label class="tt-f">${i18n("Порядок слежения")}<select data-cv-fk="tt-mode" ${onEv("change",["ttSet",`${n.id}`,"mode",onEv.value])}>${TT_MODES.map(([v,l])=>`<option value="${v}" ${v===st.mode?"selected":""}>${i18n(l)}</option>`).join("")}</select><small>${i18n(m[2])}</small></label>
      <label class="tt-f ${freqOn?"":"dim"}">${i18n("Время на одном объекте")}<span class="cv-num"><input type="number" min="${ttSchema(n).objectTimeSec?.minimum??1}" max="${ttSchema(n).objectTimeSec?.maximum??600}" value="${st.freq??""}" placeholder="—" ${freqOn?"":"disabled"} data-cv-fk="tt-freq" ${onEv("change",["ttSet",`${n.id}`,"freq",onEv.value])}><small>${i18n("с")}</small></span><small>${i18n(freqOn?"Столько камера смотрит на объект, потом переходит к следующему":"Нужно в режимах, где камера переходит от объекта к объекту")}</small></label>
      <div class="tt-f">${i18n("Лицензии")}${ttLicHtml(n)}</div>
    </div>
    ${warn}
    <div class="tt-ovh">${i18n("Обзорные камеры")}<span>${i18n("привязка есть у")} ${ready} ${i18n("из")} ${st.ovs.length}</span></div>
    <ul class="tt-cards">${cards}${add}</ul>
    <p class="sub cv-stub">${i18n("Прототип: кадр обзорной камеры и поворот PTZ показывает симуляция стенда. Положение PTZ и поворот в точку ждут API видео")}</p>`;
}
function ttSet(id,k,v){
  const n=find(id)?.n;if(!n)return;const st=ttOf(n);
  if(k==="freq"){const p=ttSchema(n).objectTimeSec||{};const q=Math.round(+v);st.freq=Number.isFinite(q)&&String(v).trim()!==""?Math.max(p.minimum??1,Math.min(p.maximum??600,q)):st.freq}else st.mode=v;
  ttCommit(n);ttRepaint(n);
}
function ttOvAdd(id,peer){
  const n=find(id)?.n;if(!n||!peer)return;const st=ttOf(n);if(st.ovs.some(o=>o.cam===peer))return;
  ttCalibStart(n,{cam:peer,tested:false,pts:[]},true);
}
function ttOvDel(id,peer){
  const n=find(id)?.n,st=n&&ttOf(n),o=st?.ovs.find(x=>x.cam===peer);if(!o)return;
  const key=`tt:${id}/${peer}`,c=find(peer)?.n,nm=c?.name||peer;
  if(pendingDelHas(key)){toast("Консоль отвяжет камеру после отсчёта. Чтобы отменить, нажать «Отменить» в уведомлении");return}
  askConfirm("Отвязать обзорную камеру?",`<ul class="bk-del"><li>${i18n("Консоль отвяжет камеру")} «${escHtml(nm)}» ${i18n("от PTZ-камеры после «Применить»")}</li><li>${i18n("Консоль удалит точки калибровки")}: ${o.pts.length}</li><li>${i18n("Камера")} «${escHtml(nm)}», ${i18n("её видео и детекторы останутся")}</li><li>${i18n("До «Применить» камеру вернёт «Сбросить» внизу")}</li></ul>`,"",i18n("Отвязать"),()=>scheduleDelete([key],{label:`${i18n("Обзорная камера")} «${nm}»`,when:"консоль отвяжет через",cancel:paint,commit:()=>{
    const n2=find(id)?.n,st2=n2&&ttOf(n2);if(!st2||!st2.ovs.some(x=>x.cam===peer)){paint();return}
    if(!camCardOpenFor(id)){toast(`${i18n("Консоль не отвязала камеру")} «${nm}». ${i18n("Карточка камеры закрыта. Чтобы отвязать, открыть камеру и отвязать снова")}`);paint();return}
    st2.ovs=st2.ovs.filter(x=>x.cam!==peer);ttCommit(n2);paint();
    toast(`${i18n("Консоль отвяжет камеру")} «${nm}» ${i18n("после «Применить»")}`);
  }}),{html:true,typeCount:1,countLabel:"Чтобы подтвердить, ввести число камер, которые консоль отвяжет"});
}
// ── Калибровка: на месте карточек. Слева кадр PTZ (навести центр: тянуть по кадру или стрелки), справа обзорный ──
function ttCalibOpen(id,peer){const n=find(id)?.n,o=n&&ttOf(n).ovs.find(x=>x.cam===peer);if(o)ttCalibStart(n,JSON.parse(JSON.stringify(o)),false)}
function ttCalibStart(n,o,isNew){
  cvCalib={id:n.id,isNew,o,sel:-1,test:false,hit:null};cvCalib.orig=JSON.stringify(o.pts);
  ttRepaint(n);requestAnimationFrame(()=>{const s=document.querySelector("#main .tt-sec");s?.scrollIntoView({block:"start",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});s?.querySelector(".tt-ed")?.classList.add("tt-in")});
}
function ttCalibHtml(n){
  const e=cvCalib,o=e.o,c=find(o.cam)?.n,chk=ttCheck(o.pts),cnt=o.pts.length,off=n.online===false||n.direct===false;
  const seg=Array.from({length:TT_REC},(_,i)=>`<i class="${i<cnt?(i<TT_MIN?"on":"on ok"):""} ${i===TT_MIN-1?"min":""}"></i>`).join("");
  const marks=o.pts.map((q,i)=>`<button type="button" class="tt-pt ${i===e.sel?"sel":""} ${chk.bad.includes(i)?"bad":""}" style="left:${(q.x*100).toFixed(2)}%;top:${(q.y*100).toFixed(2)}%" data-tip="${escHtml(`${i18n("Точка")} ${i+1}`)}" aria-label="${escHtml(`${i18n("Точка")} ${i+1}`)}" ${onEv("click",["ttPtPick",i])}>${i+1}</button>`).join("");
  const kc=e.kc?`<span class="tt-kc" style="left:${(e.kc.x*100).toFixed(2)}%;top:${(e.kc.y*100).toFixed(2)}%" aria-hidden="true"></span>`:"";
  const hit=e.hit?`<span class="tt-hit" style="left:${(e.hit.x*100).toFixed(2)}%;top:${(e.hit.y*100).toFixed(2)}%" aria-hidden="true"></span>`:"";
  const rows=o.pts.map((q,i)=>`<tr data-tt-pt="${i}" class="${i===e.sel?"on":""} ${chk.bad.includes(i)?"bad":""}">
      <td><button type="button" class="cv-pn" data-tip="${i18n("Повернуть PTZ в положение этой точки")}" ${onEv("click",["ttPtGo",i])}>${i+1}</button></td>
      <td class="num">${Math.round(q.x*100)} % · ${Math.round(q.y*100)} %</td>
      <td class="num">${i18n("пан")} ${Math.round(q.p)}° · ${i18n("наклон")} ${q.t.toFixed(0).replace("-","−")}° · ${i18n("зум")} ${q.z.toFixed(1).replace(".",",")}×</td>
      <td class="num ${chk.bad.includes(i)?"cv-bad":""}">${chk.fit?ttDeg(chk.fit.res[i]):"—"}${chk.bad.includes(i)?` · ${i18n("далеко от остальных")}`:""}</td>
      <td class="act"><div><button type="button" class="btn s" data-tip="${i18n("Записать в точку нынешнее положение PTZ")}" ${onEv("click",["ttPtRetake",i])}>${lu("crosshair",14)}${i18n("Переснять")}</button><button type="button" class="btn s btn-icon" data-tip="${i18n("Удалить точку")}" aria-label="${i18n("Удалить точку")} ${i+1}" ${onEv("click",["ttPtDel",i])}>${lu("trash",14)}</button></div></td></tr>`).join("");
  const dir=(i,ic,l)=>`<button type="button" class="btn s btn-icon cv-hold" data-tip="${i18n(l)}" aria-label="${i18n(l)}" ${off?"disabled":""} ${onEv("mousedown",["cvDirDown",`${n.id}`,i])} ${onEv("click",["ttPadKey",`${n.id}`,"dir",i])}>${lu(ic,14)}</button>`;
  const zm=(sg,ic,l)=>`<button type="button" class="btn s btn-icon cv-hold" data-tip="${i18n(l)}" aria-label="${i18n(l)}" ${off?"disabled":""} ${onEv("mousedown",["cvHoldDown",`${n.id}`,"zoom",sg])} ${onEv("click",["ttPadKey",`${n.id}`,"zoom",sg])}>${lu(ic,14)}</button>`;
  const hint=e.test?i18n("Нажать точку или любое место на обзорном кадре. PTZ-камера повернётся туда. Если центр кадра PTZ стоит точно на этом месте, калибровка верна")
    :i18n("Навести центр кадра PTZ на заметное место на полу, потом нажать то же место на обзорном кадре. Точки ставить по всей зоне, у дальнего края тоже: за точками PTZ наводится хуже");
  return`<div class="tt-ed" data-tt-cal>
    <div class="tt-ed-h"><button type="button" class="lk" ${onEv("click",["ttCalibClose"])}>${lu("chevron-left",13)}${i18n("Обзорные камеры")}</button><b>${i18n("Калибровка")}: «${escHtml(c?.name||o.cam)}» → «${escHtml(n.name)}»</b>
      <span class="tt-seg" role="radiogroup" aria-label="${i18n("Обзорный кадр: ставить точки или проверить")}">
        <button type="button" role="radio" aria-checked="${!e.test}" ${onEv("click",["ttTestSet",false])}>${lu("plus",13)}${i18n("Ставить точки")}</button>
        <button type="button" role="radio" aria-checked="${e.test}" ${chk.block.length?"disabled":""} data-tip="${escHtml(chk.block.length?i18n("Чтобы проверить калибровку, нужно шесть точек не на одной линии"):i18n("Нажать на обзорный кадр, чтобы повернуть PTZ-камеру"))}" ${onEv("click",["ttTestSet",true])}>${lu("scan-eye",13)}${i18n("Проверить")}</button>
      </span></div>
    <div class="tt-two">
      <figure class="tt-fig"><figcaption>${i18n("PTZ")} «${escHtml(n.name)}»<small>${i18n("тянуть по кадру или нажать стрелки")}</small></figcaption>
        <div class="tt-ptz-f" ${off?"":`tabindex="0" role="application" aria-label="${escHtml(`${i18n("Кадр PTZ-камеры")} «${n.name}». ${i18n("Стрелки поворачивают камеру, плюс и минус меняют зум")}`)}" ${onEv("pointerdown",["ttPtzDown",`${n.id}`])} ${onEv("keydown",["cvJoyKey",`${n.id}`])}`}><canvas data-tt-ptz="${escHtml(n.id)}" width="640" height="360" aria-hidden="true"></canvas><span class="tt-cross" aria-hidden="true"></span></div>
        <div class="tt-pad">${dir(6,"chevron-left","Влево")}${dir(0,"arrow-up","Вверх")}${dir(4,"arrow-down","Вниз")}${dir(2,"chevron-right","Вправо")}<span class="tt-pad-s"></span>${zm(1,"plus","Приблизить")}${zm(-1,"minus","Отдалить")}</div></figure>
      <figure class="tt-fig"><figcaption>${i18n("Обзорная")} «${escHtml(c?.name||"")}»<small>${i18n(e.test?"нажать, чтобы повернуть PTZ":"нажать то же место")}</small></figcaption>
        <div class="tt-ov-f ${e.test?"test":""}" tabindex="0" role="application" aria-label="${escHtml(`${i18n("Кадр обзорной камеры")} «${c?.name||""}». ${e.test?i18n("Нажать или Enter, чтобы повернуть PTZ-камеру. Стрелки двигают метку"):i18n("Нажать или Enter, чтобы поставить точку. Стрелки двигают метку, Delete удаляет выбранную точку")}`)}" ${onEv("click",["ttOvClick"])} ${onEv("keydown",["ttOvKey"])}>
          <canvas data-tt-ov="${escHtml(o.cam)}" data-tt-ptzid="${escHtml(n.id)}" width="640" height="360" aria-hidden="true"></canvas>${marks}${hit}${kc}</div></figure>
    </div>
    <p class="sub tt-hint">${hint}</p>
    <div class="tt-meter" data-tip="${i18n("Нужно не меньше 6 точек, лучше 6–10")}"><span class="tt-seg-b">${seg}</span><span><b>${cnt}</b> ${i18n(plural(cnt,"точка|точки|точек"))} · ${i18n("нужно 6–10")}${chk.avg!=null?` · ${i18n("погрешность в среднем")} ${ttDeg(chk.avg)}`:""}</span></div>
    ${chk.block.length||chk.warn.length?`<ul class="cv-warn">${[...chk.block,...chk.warn].map(x=>`<li>${escHtml(x)}</li>`).join("")}</ul>`:""}${ttErrLines(n,o.cam)}
    ${cnt?`<div class="tt-tw"><table class="tt-tbl"><thead><tr><th>№</th><th>${i18n("На обзорном кадре")}</th><th>${i18n("Положение PTZ")}</th><th>${i18n("Погрешность")}</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`:`<p class="sub">${i18n("Точек нет. Ставить все точки на одной плоскости: на полу или на земле, не на стенах и столбах")}</p>`}
    <div class="cv-te-f"><button type="button" class="btn s pri" ${chk.block.length?"disabled":""} data-tip="${escHtml(chk.block[0]||i18n("Добавить калибровку в план карточки"))}" ${onEv("click",["ttCalibSave"])}>${i18n("Добавить в план")}</button><button type="button" class="btn s" ${onEv("click",["ttCalibClose"])}>${i18n("Отмена")}</button>${chk.block.length&&cnt?`<span class="sub">${escHtml(chk.block[0])}</span>`:""}</div>
  </div>`;
}
function ttCE(){const n=cvCalib&&find(cvCalib.id)?.n;return n?{n,e:cvCalib}:null}
function ttCalibRepaint(){const x=ttCE();if(x)ttRepaint(x.n)}
// Тянуть по кадру PTZ — поворот, как «Поворот на видео» вверху вкладки: направление и скорость от точки нажатия
let ttDrag=null;
function ttPtzDown(id){
  const e=onEv.now;if(!e||e.button!==0)return;
  const r=this.getBoundingClientRect();ttDrag={id,x0:e.clientX,y0:e.clientY,r:Math.max(40,Math.min(r.width,r.height)/2)};this.classList.add("on");
  document.addEventListener("pointermove",ttPtzMove);window.addEventListener("pointerup",ttPtzUp);window.addEventListener("pointercancel",ttPtzUp);
}
function ttPtzMove(e){
  if(!ttDrag)return;const{r}=ttDrag;let dx=e.clientX-ttDrag.x0,dy=e.clientY-ttDrag.y0;const d=Math.hypot(dx,dy);if(d>r){dx*=r/d;dy*=r/d}
  const dead=.08,pan=Math.abs(dx/r)<dead?0:+(dx/r).toFixed(2),tilt=Math.abs(dy/r)<dead?0:+(-dy/r).toFixed(2);
  if(!pan&&!tilt){if(cvMove){cvMove.body={pan:0,tilt:0};cvPut()}return}
  cvRun(ttDrag.id,{pan,tilt});
}
function ttPtzUp(){document.removeEventListener("pointermove",ttPtzMove);window.removeEventListener("pointerup",ttPtzUp);window.removeEventListener("pointercancel",ttPtzUp);ttDrag=null;document.querySelector("#main .tt-ptz-f")?.classList.remove("on");cvStop()}
function ttOvClick(){
  const x=ttCE();if(!x)return;const ev=onEv.now;if(ev.target.closest(".tt-pt"))return;
  const r=this.getBoundingClientRect(),px=Math.max(0,Math.min(1,(ev.clientX-r.left)/r.width)),py=Math.max(0,Math.min(1,(ev.clientY-r.top)/r.height));
  if(x.e.test){ttAim(x,px,py);return}
  if(x.e.o.pts.length>=TT_REC){toast(i18n("Больше точек не поставить: предел {hi}.").replace("{hi}",TT_REC));return}
  const s=cvSimSnap(x.n.id);x.e.o.pts.push({x:px,y:py,p:s.p,t:s.t,z:s.z});x.e.sel=x.e.o.pts.length-1;x.e.o.tested=false;
  ttCalibRepaint();requestAnimationFrame(()=>{const tr=document.querySelector(`#main [data-tt-pt="${x.e.sel}"]`);tr?.classList.add("acc-flash")});
}
// Проверка: PTZ поворачивается туда, куда ведёт калибровка (ttMap). Отметка нажатия видна на обзорном кадре
function ttAim(x,px,py){
  if(ttCheck(x.e.o.pts).block.length)return;const m=ttMap(x.e.o.pts);if(!m)return;const a=m(px,py),s=cvSimOf(x.n.id);
  s.go={p:(a.p%360+360)%360,t:a.t,z:Math.max(2,s.z)};x.e.hit={x:px,y:py};x.e.o.tested=true;x.e.o.at=new Date().toISOString();ttCalibRepaint();
}
function ttPtPick(i){const x=ttCE();if(!x)return;const q=x.e.o.pts[i];if(x.e.test){ttAim(x,q.x,q.y);return}x.e.sel=x.e.sel===i?-1:i;ttCalibRepaint();document.querySelector("#main .tt-ov-f")?.focus()}
function ttPtGo(i){const x=ttCE(),q=x?.e.o.pts[i];if(!q)return;cvSimOf(x.n.id).go={p:q.p,t:q.t,z:q.z};x.e.sel=i;ttCalibRepaint()}
function ttPtRetake(i){const x=ttCE(),q=x?.e.o.pts[i];if(!q)return;Object.assign(q,cvSimSnap(x.n.id));x.e.o.tested=false;x.e.sel=i;ttCalibRepaint();requestAnimationFrame(()=>document.querySelector(`#main [data-tt-pt="${i}"]`)?.classList.add("acc-flash"))}
function ttPtDel(i){const x=ttCE();if(!x)return;x.e.o.pts.splice(i,1);x.e.o.tested=false;x.e.sel=-1;if(ttCheck(x.e.o.pts).block.length){x.e.test=false;x.e.hit=null}ttCalibRepaint()}
function ttTestSet(v){const x=ttCE();if(!x)return;x.e.test=!!v;x.e.hit=null;ttCalibRepaint()}
// Клавиатура на кадре: Delete удаляет выбранную точку. Точку не двигают: сдвиг обзорной точки без нового положения PTZ
// портит пару (ресёрч 2026-11-16). Неточную точку переснимают или удаляют
function ttOvKey(){
  const x=ttCE(),ev=onEv.now;if(!x)return;const q=x.e.o.pts[x.e.sel];
  if((ev.key==="Delete"||ev.key==="Backspace")&&q){ev.preventDefault();ttPtDel(x.e.sel);return}
  const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[ev.key];
  // Стрелки — не дереву: оно слушает их на window и сменило бы камеру
  if(d){ev.preventDefault();ev.stopPropagation();const k=x.e.kc||{x:.5,y:.5},s=ev.shiftKey?.1:.02;x.e.kc={x:Math.max(0,Math.min(1,k.x+d[0]*s)),y:Math.max(0,Math.min(1,k.y+d[1]*s))};ttCalibRepaint();return}
  if(ev.key==="Enter"||ev.key===" "){ev.preventDefault();const k=x.e.kc||{x:.5,y:.5};x.e.kc=k;
    if(x.e.test){ttAim(x,k.x,k.y);return}
    if(x.e.o.pts.length>=TT_REC){toast(i18n("Больше точек не поставить: предел {hi}.").replace("{hi}",TT_REC));return}
    const s=cvSimSnap(x.n.id);x.e.o.pts.push({x:k.x,y:k.y,p:s.p,t:s.t,z:s.z});x.e.sel=x.e.o.pts.length-1;x.e.o.tested=false;ttCalibRepaint()}
}
// Кнопки поворота с клавиатуры (Enter, пробел): короткий поворот. Мышью их держат (mousedown), щелчок мыши здесь не нужен
function ttPadKey(id,kind,v){
  if(onEv.now?.detail!==0)return;
  cvRun(id,kind==="zoom"?{zoom:v*Math.max(.3,cvSpeed/10)}:(()=>{const[x,y]=CV_DIRS[v],s=cvSpeed/10;return{pan:+(x*s).toFixed(2),tilt:+(y*s).toFixed(2)}})());
  setTimeout(cvStop,350);
}
function ttCalibClose(){
  const x=ttCE();if(!x){cvCalib=null;paint();return}
  const peer=x.e.o.cam,go=()=>{cvCalib=null;ttRepaint(x.n);requestAnimationFrame(()=>{const li=document.querySelector(`#main [data-tt-ov-row="${CSS.escape(peer)}"]`);li?.scrollIntoView({block:"nearest"});li?.classList.add("acc-flash")})};
  if((JSON.stringify(x.e.o.pts)===x.e.orig&&!x.e.isNew)||(x.e.isNew&&!x.e.o.pts.length)){go();return}
  askConfirm("Закрыть без правок?",i18n("Консоль не добавит калибровку в план"),"",i18n("Закрыть"),go,{cancelLabel:"Вернуться"});
}
function ttCalibSave(){
  const x=ttCE();if(!x||ttCheck(x.e.o.pts).block.length)return;const st=ttOf(x.n),o=x.e.o,nm=find(o.cam)?.n?.name||o.cam;
  const i=st.ovs.findIndex(v=>v.cam===o.cam);if(i<0)st.ovs.push(o);else st.ovs[i]=o;
  if(st.mode==="off")st.mode="userPriority";
  cvCalib=null;ttCommit(x.n);ttRepaint(x.n);toast(`${i18n("Консоль добавила в план калибровку")} «${nm}»`);
  requestAnimationFrame(()=>{const li=document.querySelector(`#main [data-tt-ov-row="${CSS.escape(o.cam)}"]`);li?.scrollIntoView({block:"nearest"});li?.classList.add("acc-flash")});
}
// Куда повернуть PTZ для точки обзорного кадра (режим «Проверить»): аффинная оценка по всем точкам плюс поправка,
// которая проходит точно через каждую точку. Настоящий расчёт делает сервер Axxon One
function ttMap(pts){
  const f=ttFit(pts);if(!f)return null;const p0=pts[0].p;
  const R=pts.map(q=>{const a=f.at(q.x,q.y);return{x:q.x,y:q.y,dp:cvSimWrap(q.p-a.p),dt:q.t-a.t}});
  return(x,y)=>{const a=f.at(x,y);let w=0,dp=0,dt=0;for(const r of R){const d2=(x-r.x)**2+((y-r.y)*.5625)**2;if(d2<1e-9)return{p:a.p+r.dp,t:a.t+r.dt};const k=1/d2;w+=k;dp+=k*r.dp;dt+=k*r.dt}
    return{p:p0+cvSimWrap(a.p+dp/w-p0),t:a.t+dt/w}};
}
function ttDotsDraw(g,W,H,pts,bad){
  pts.forEach((q,i)=>{const x=q.x*W,y=q.y*H,b=bad.includes(i);g.beginPath();g.arc(x,y,11,0,7);g.fillStyle=b?"#d97706":"#0a6cff";g.fill();g.lineWidth=2;g.strokeStyle="#fff";g.stroke();
    g.fillStyle="#fff";g.font="bold 12px sans-serif";g.textAlign="center";g.textBaseline="middle";g.fillText(String(i+1),x,y+.5)});
  g.textBaseline="alphabetic";
}
// Кадры раздела рисуются, пока они на экране: обзорные (с сеткой) и кадр PTZ в калибровке. Если кадр PTZ вверху вкладки
// не крутит симуляцию (видео не идёт или вкладка прокручена), шаг симуляции делает этот цикл
let ttLast=0,ttThumbAt=0;
function ttTick(now){
  const cs=document.querySelectorAll("#main canvas[data-tt-ov],#main canvas[data-tt-thumb],#main canvas[data-tt-ptz]");
  if(!cs.length){ttLast=0;setTimeout(()=>requestAnimationFrame(ttTick),500);return}
  const dt=ttLast?Math.min(.1,(now-ttLast)/1000):0;ttLast=now;
  try{
    // Кадр в свёрнутом разделе или вне экрана не рисуем. Карточки обзорных камер — 6 раз в секунду: кадр там спокойный
    const vh=innerHeight,thumbs=now-ttThumbAt>160;if(thumbs)ttThumbAt=now;
    cs.forEach(c=>{
      if(c.closest(".cs-sec.closed"))return;
      const r=c.getBoundingClientRect();if(r.bottom<0||r.top>vh||!r.width)return;
      if(c.dataset.ttThumb&&!thumbs)return;
      const g=c.getContext("2d"),W=c.width,H=c.height;
      if(c.dataset.ttPtz){const id=c.dataset.ttPtz,n=find(id)?.n;if(!n)return;const s=cvSimOf(id);
        const top=lv?.id===id&&lv.stub&&lv.state==="live"&&!!liveEl?.srcObject&&!!document.querySelector("#main canvas[data-cv-sim]:not([hidden])");
        if(!top)cvSimStep(id,s,dt);cvSimDraw(c,n,s,now);return}
      const peer=c.dataset.ttOv||c.dataset.ttThumb,n=find(peer)?.n||{name:""};
      cvSimDraw(c,n,ttOvView(peer),now);
      const ptz=find(c.dataset.ttPtzid)?.n,o=c.dataset.ttOv?cvCalib?.o:ptz&&ttOf(ptz).ovs.find(x=>x.cam===peer);if(!o)return;
      if(c.dataset.ttThumb)ttDotsDraw(g,W,H,o.pts,ttCheck(o.pts).bad);
    });
  }finally{requestAnimationFrame(ttTick)}
}
requestAnimationFrame(ttTick);
// Строка плана «Слежение Tag&Track Pro»: что изменилось — порядок, время на объекте, обзорные камеры и их точки
function ttPlanText(n,from,to){
  const a=ttFromWire(from),b=ttFromWire(to),ml=v=>i18n((TT_MODES.find(x=>x[0]===v)||[,v])[1]),out=[];
  if(a.mode!==b.mode)out.push(i18n("Порядок слежения: {mode}.").replace("{mode}",ml(b.mode)));
  if(a.freq!==b.freq)out.push(b.freq==null?i18n("Время на одном объекте: не задано."):i18n("Время на одном объекте: {n} с.").replace("{n}",b.freq));
  const was=new Map(a.ovs.map(o=>[o.cam,o])),now=new Map(b.ovs.map(o=>[o.cam,o])),cn=c=>find(c)?.n?.name||c;
  now.forEach((o,c)=>{const p=was.get(c);
    if(!p)out.push(i18n("Обзорная камера «{cam}»: консоль привяжет, точек {n}.").replace("{cam}",cn(c)).replace("{n}",o.pts.length));
    else if(JSON.stringify(p.pts)!==JSON.stringify(o.pts)||p.tested!==o.tested)out.push(i18n("Обзорная камера «{cam}»: калибровка, точек {n}.").replace("{cam}",cn(c)).replace("{n}",o.pts.length))});
  was.forEach((o,c)=>{if(!now.has(c))out.push(i18n("Обзорная камера «{cam}»: консоль отвяжет.").replace("{cam}",cn(c)))});
  return out.join(" ")||"—";
}
function ttWireText(n,w){
  if(!w)return i18n("нет");
  const st=ttFromWire(w);return i18n("{mode}, обзорных камер: {n}").replace("{mode}",i18n((TT_MODES.find(x=>x[0]===st.mode)||TT_MODES[0])[1])).replace("{n}",st.ovs.length);
}
// ── Параметры потоков ─────────────────────────────────────────────────────
// «Параметры потоков» — как другие блоки вкладок: значения текстом, «Изменить» открывает поля, «Добавить в план» закрывает.
// Поток — объект сервера (вид stream, профиль vms.stream/1 1.2): имя, разрешение, к/с, кодек, битрейт, качество, опорный
// кадр, умный кодек, профиль потока камеры, «Поток включён» и «В просмотре» — правка потока в черновике карточки (n.streams):
// «Применить» отправляет их одним PATCH потока (camCallRun), новый и удалённый поток — отдельными запросами.
// Параметры устройства (x-dev: кодек, профиль кодека, битрейт, качество, опорный кадр, умный кодек; разрешение и к/с — как раньше) правятся, только когда включено «Отправлять настройки устройству»; имя, «Поток
// включён», «В просмотре» и профиль потока камеры — поля консоли, их правят всегда.
// Заглушка cvCfg осталась для камеры без объектов потоков (основной поток — сама камера) и для флажка режима
const cvSnap=new Map();   // uid камеры → значения при «Изменить»: для «Отменить»
function cvPend(id,sid,k,v){
  const n=find(id)?.n;if(!n)return;const val=k==="fps"?Number(v):String(v).trim();
  if(k==="fps"?!(val>0):!val){mainSeen.html=null;gear();return}
  const s=(n.streams||[]).find(x=>x.id===sid);if(s)s[k]=val;else n[k]=val;   // без объектов потоков основной поток — это сама камера
  setD(true);mainSeen.html=null;gear();
}
function cvSnapOf(n){return cardClone({cfg:cvCfgOf(n).streams,streams:n.streams,res:n.res,fps:n.fps})}
function cvEditStart(id){const n=find(id)?.n;if(!n)return;cvSnap.set(id,cvSnapOf(n));camPlanTouch(n,"cv");csEditSet(id,"streams",true)}
function cvRestore(n,snap){
  cvCfgOf(n).streams=cardClone({v:snap.cfg}).v;
  ["streams","res","fps"].forEach(k=>{if(snap[k]===undefined)delete n[k];else n[k]=cardClone({v:snap[k]}).v});
}
function cvDirty(n){const snap=cvSnap.get(n.id);return!!snap&&JSON.stringify(cvSnapOf(n))!==JSON.stringify(snap)}
function cvEditCancel(id){const n=find(id)?.n;if(n&&cvSnap.has(id))cvRestore(n,cvSnap.get(id));cvSnap.delete(id);setD(true);csEditSet(id,"streams",false)}
function cvEditDone(id){cvSnap.delete(id);setD(true);csEditSet(id,"streams",false)}
function cvStreamsCardHtml(n){
  const c=cvCfgOf(n),con=drvSend(n),objs=!!n.streams?.some(x=>x.uid),ed=(con||objs)&&csEditOn(n.id,"streams");
  const acts=!con&&!objs||!can("patchUnit")?"":ed?`<button type="button" class="btn s" ${onEv("click",["cvEditCancel",`${n.id}`])}>${i18n("Отменить")}</button><button type="button" class="btn pri s" ${onEv("click",["cvEditDone",`${n.id}`])}>${i18n("Добавить в план")}</button>`
    :`<button type="button" class="btn s" ${onEv("click",["cvEditStart",`${n.id}`])}>${i18n("Изменить")}</button>`;
  const note=ed?`<div class="nt cv-push">${lu("triangle-alert",14)}${i18n("После изменения камера может перезапустить поток. Тогда видео и запись прервутся на несколько секунд.")}</div>`
    :"";
  const cols=camStreams(n).map((s,i)=>cvStreamColHtml(n,s,i,c,ed,con)).join("");
  return`<div class="card cv-streams" data-cv-streams data-sec="streams"><div class="ch">${i18n("Параметры потоков")}<span class="sub" style="font-weight:400">${camStreams(n).length}</span>${con?"":csLockHtml()}<span class="cs-acts">${acts}</span></div><div class="cb">
    ${note}<div class="cv-cols">${cols}</div>
    ${ed&&con?`<div class="ca-foot"><button type="button" class="btn s" ${onEv("click",["streamAdd",`${n.id}`])}>${lu("plus")}${i18n("Поток")}</button></div>`:""}
    ${ed&&!con?`<p class="sub" data-cv-dev-off>${lu("lock",13)} ${i18n("Камера сама хранит кодек, битрейт, качество, опорный кадр, умный кодек, разрешение и к/с. Консоль изменит их, только когда включено «Отправлять настройки устройству».")}</p>`:""}
    <p class="sub cv-stub">${i18n(objs?"Параметры потоков и «Отправлять настройки устройству» консоль записывает на сервер. Если сервер не сообщает параметр потока, консоль показывает значение по умолчанию."
      :"Прототип: у этой камеры нет объектов потоков. Кодек, битрейт, качество и опорный кадр консоль пока хранит только в этой странице. Разрешение, к/с и «Отправлять настройки устройству» консоль записывает на сервер.")}</p>
    <p class="sub">${i18n("Детекторы видеоаналитики — на вкладке")} <button class="lk" ${onEv("click",["goTab","det"])}>${i18n("Детекторы")}</button>.</p>
  </div></div>`;
}
// Номер потока на устройстве (streamingId, vms.stream/1 1.4): номера — из streamingIdOptions потока. Номер, который занят другим потоком
// камеры, сервер меняет местами в той же правке: в черновике меняется только этот поток, строка плана одна, второй поток
// получает прежний номер по событию сервера
function cvSidBusy(n,s){
  // Значения сервера — снимок карточки до правок (cardBase, после первой правки cardDraft)
  const snap=cardDraft?.id===n.id?cardDraft.snap:cardBase?.id===n.id?cardBase.snap:null,was=snap?.streams||[];
  const mine=was.find(x=>x.id===s.id)?.streamingId;if(s.streamingId==null||s.streamingId===mine)return null;
  return was.find(x=>x.id!==s.id&&x.uid&&x.streamingId===s.streamingId)||null;
}
function cvSidHtml(n,s,ed){
  const opts=s.uid&&cvSrvOk("streamingId")&&s.streamingIdOptions?.length?[...new Set([...s.streamingIdOptions,...(s.streamingId!=null?[s.streamingId]:[])])].sort((a,b)=>a-b):null;
  if(!opts)return"";
  const lbl=i18n("Поток камеры"),hint=i18n("Номер потока на устройстве.");
  if(!ed)return`<div class="cv-f"${pfa("stream","streamingId")}><label>${lbl}</label><div class="cv-ro">${escHtml(s.streamingId??"—")}</div></div>`;
  const b=cvSidBusy(n,s);
  return`<div class="cv-f cv-f-sid"${pfa("stream","streamingId")}><label>${lbl}</label><select data-cv-sid ${onEv("change",["cvStubSet",`${n.id}`,`${s.id}`,"sid",onEv.value])}>${opts.map(o=>`<option value="${o}" ${o===s.streamingId?"selected":""}>${o}</option>`).join("")}</select>
    <small class="sub">${hint}</small>${b?`<small class="sub cv-sid-swap" role="status" style="display:block">${i18n("Номер {N} занят потоком «{имя}». Потоки поменяются номерами.").replace("{N}",s.streamingId).replace("{имя}",escHtml(b.name))}</small>`:""}</div>`;
}
function cvStreamColHtml(n,s,i,c,ed,dev){
  const sid=s.id,id=n.id,p=c.streams[sid],res=cvStreamRes(n,s,i),fps=cvStreamFps(n,s,i),obj=(n.streams||[]).some(x=>x.id===sid);
  const con=ed;   // поля открыты: «Изменить»
  const set=(k)=>["cvStubSet",`${id}`,`${sid}`,k,onEv.value];
  const ro=(l,v)=>`<div class="cv-f"><label>${i18n(l)}</label><div class="cv-ro">${escHtml(v)}</div></div>`;
  const sel=(l,k,opts,cur)=>`<div class="cv-f"><label>${i18n(l)}</label><select ${onEv("change",set(k))}>${opts.map(o=>{const[v,t]=Array.isArray(o)?o:[o,o];return`<option value="${escHtml(v)}" ${String(v)===String(cur)?"selected":""}>${escHtml(i18n(t))}</option>`}).join("")}</select></div>`;
  const num=(l,k,v,min,unit)=>`<div class="cv-f"><label>${i18n(l)}</label><span class="cv-num"><input type="number" min="${min}" value="${escHtml(v??"")}" ${onEv("change",set(k))}>${unit?`<small>${i18n(unit)}</small>`:""}</span></div>`;
  const gopSec=fps?(p.gop/fps):0;
  const warn=[];
  if(con&&dev){
    const mp=cvMp(res);
    if(mp&&p.kbps<mp*700)warn.push(`${i18n("Битрейт низкий для")} ${res.replace("x","×")}: ${i18n("совет — около")} ${cvKbpsText(Math.round(mp*1000))}`);
    if(gopSec>2)warn.push(`${i18n("Опорный кадр реже чем раз в 2 с. Перемотка архива станет грубее")}`);
    if(i&&fps&&fps<6)warn.push(i18n("Меньше 6 к/с: детекторы на этом потоке могут работать плохо"));
    const m=/^(\d+)x(\d+)$/.exec(res||"");
    if(i&&m&&(+m[1]<640||+m[1]>1280))warn.push(i18n("Для детекторов на этом потоке лучше разрешение от 640×360 до 1280×720"));
  }
  const off=p.on===false;
  // Адрес RTSP потока (пробел AX1, vms.stream/1 1.3): у основного — адрес камеры, у остальных — свой или адрес камеры
  const camUrl=camConnVal(n,"RTSP",cardFldOrig("RTSP","")),urlOk=cvSrvOk("rtspUrl")&&(camRtsp(n)||!!camUrl||(n.streams||[]).some(x=>x.rtspUrl));
  const roU=v=>`<div class="cv-f cv-f-url"><label>${i18n("Адрес RTSP")}</label><div class="cv-ro cv-ro-url">${escHtml(v)}</div></div>`;
  const urlF=!urlOk?"":!i?roU(camUrl||"—"):!con||!obj?roU(p.url||i18n("адрес камеры")):`<div class="cv-f cv-f-url"><label>${i18n("Адрес RTSP")}</label><input data-cv-url value="${escHtml(p.url||"")}" placeholder="${escHtml(camUrl||"rtsp://адрес:554/поток")}" spellcheck="false" autocomplete="off" ${onEv("change",["cvStubSet",`${id}`,`${sid}`,"url",onEv.value])}><small class="sub">${i18n("Пустое поле — поток идёт по адресу камеры.")}</small></div>`;
  const nameH=con&&obj?`<input class="cv-name" value="${escHtml(s.name)}" aria-label="${i18n("Имя потока")}" ${onEv("change",["cvName",`${id}`,`${sid}`,onEv.value])}>`:`<b>${escHtml(s.name)}</b>`;
  const head=`<div class="cv-col-h">${nameH}${i?"":`<span class="sub">${i18n("основной")}</span>`}${off?`<span class="pf-st">${i18n("выключен")}</span>`:s.online===false?`<span class="pf-st bad">${i18n("нет сигнала")}</span>`:`<span class="pf-st ok">${i18n("работает")}</span>`}
    ${con&&dev&&i?`<button type="button" class="btn s btn-icon" data-tip="${i18n("Удалить поток")}" aria-label="${i18n("Удалить поток")} ${escHtml(s.name)}" ${pendingDelHas(`camstream:${id}/${sid}`)?"disabled":""} ${onEv("click",["streamDel",`${id}`,`${sid}`])}>${lu("trash",14)}</button>`:""}</div>`;
  const sidF=cvSidHtml(n,s,con);
  const dprofOpts=cvSrvOk("deviceProfile")&&s.deviceProfileOptions?.length?[...new Set([...s.deviceProfileOptions,...(p.dprof?[p.dprof]:[])])]:null,onOk=obj&&cvSrvOk("enabled"),smOk=!obj||cvSrvOk("smartCodec");
  if(!con)return`<div class="cv-col" data-stream="${escHtml(sid)}">${head}<div class="cv-g">${sidF}${urlF}${onOk?ro("Поток включён",i18n(off?"нет":"да")):""}${pfw("stream","codec",ro("Кодек",`${p.codec}${p.profile&&p.codec!=="MJPEG"?` · ${p.profile}`:""}${p.smart?` · ${i18n("умный кодек")}`:""}`))}${pfw("stream","res",ro("Разрешение",(res||"—").replace("x","×")))}${pfw("stream","fps",ro("Кадров в секунду",fps??"—"))}${ro("Битрейт",`${p.brc==="cbr"?i18n("постоянный"):i18n("переменный, до")} ${cvKbpsText(p.kbps)}`)}${ro("Опорный кадр",`${i18n("каждые")} ${p.gop} ${i18n("кадров")}`)}${dprofOpts?.length?ro("Профиль потока камеры",p.dprof||i18n("выбирает драйвер")):""}${ro("В просмотре",i18n(p.live?"да":"нет"))}</div></div>`;
  if(!dev){
    // Поля консоли открыты, параметры устройства — текстом
    const prof=dprofOpts?.length?sel("Профиль потока камеры","dprof",[["",i18n("выбирает драйвер")],...dprofOpts],p.dprof||""):"";
    return`<div class="cv-col" data-stream="${escHtml(sid)}">${head}<div class="cv-g">${sidF}${urlF}
    ${onOk?`<div class="cv-f cv-f-chk"><label><input type="checkbox" data-cv-on ${off?"":"checked"} ${onEv("change",["cvStubSet",`${id}`,`${sid}`,"on",onEv.checked])}>${i18n("Поток включён")}</label><small class="sub">${i18n("Если поток выключен, сервер не берёт его с камеры. Тогда у потока нет видео, записи и детекторов.")}</small></div>`:""}
    ${prof}
    ${pfw("stream","codec",ro("Кодек",`${p.codec}${p.profile&&p.codec!=="MJPEG"?` · ${p.profile}`:""}${p.smart?` · ${i18n("умный кодек")}`:""}`))}${pfw("stream","res",ro("Разрешение",(res||"—").replace("x","×")))}${pfw("stream","fps",ro("Кадров в секунду",fps??"—"))}${ro("Битрейт",`${p.brc==="cbr"?i18n("постоянный"):i18n("переменный, до")} ${cvKbpsText(p.kbps)}`)}${ro("Опорный кадр",`${i18n("каждые")} ${p.gop} ${i18n("кадров")}`)}
    <div class="cv-f cv-f-chk"><label><input type="checkbox" ${p.live?"checked":""} ${onEv("change",["cvStubSet",`${id}`,`${sid}`,"live",onEv.checked])}>${i18n("В просмотре")}</label><small class="sub">${i18n("Поток можно выбрать над видео")}</small></div>
  </div></div>`;
  }
  const resOpts=s.resOptions||(i?null:n.resOptions);
  const resF=`<div class="cv-f"${pfa("stream","res")}><label>${i18n("Разрешение")}</label>${resInput(resOpts,res,["cvPend",`${id}`,`${sid}`,"res",onEv.value]).replace(/^<(select|input) /,`<$1 data-df="Разрешение" `)}</div>`;
  const fpsF=`<div class="cv-f"${pfa("stream","fps")}><label>${i18n("Кадров в секунду")}</label><span class="cv-num"><input type="number" min="1" value="${escHtml(fps??"")}" ${onEv("change",["cvPend",`${id}`,`${sid}`,"fps",onEv.value])}><small>${i18n("к/с")}</small></span></div>`;
  const chk=(k,l,hint,on)=>`<div class="cv-f cv-f-chk"><label><input type="checkbox" data-cv-${k} ${on?"checked":""} ${onEv("change",["cvStubSet",`${id}`,`${sid}`,k,onEv.checked])}>${i18n(l)}</label>${hint?`<small class="sub">${i18n(hint)}</small>`:""}</div>`;
  return`<div class="cv-col" data-stream="${escHtml(sid)}">${head}<div class="cv-g">${sidF}${urlF}
    ${onOk?`<div class="cv-f cv-f-chk"><label><input type="checkbox" data-cv-on ${off?"":"checked"} ${onEv("change",["cvStubSet",`${id}`,`${sid}`,"on",onEv.checked])}>${i18n("Поток включён")}</label><small class="sub">${i18n("Если поток выключен, сервер не берёт его с камеры. Тогда у потока нет видео, записи и детекторов.")}</small></div>`:""}
    ${dprofOpts?.length?sel("Профиль потока камеры","dprof",[["",i18n("выбирает драйвер")],...dprofOpts],p.dprof||""):""}
    ${pfw("stream","codec",sel("Кодек","codec",CV_CODECS,p.codec))}${p.codec==="MJPEG"?"":sel("Профиль кодека","profile",CV_PROFILES,p.profile)}
    ${p.codec==="MJPEG"||!smOk?"":chk("smart","Умный кодек","Режимы H.264+ и H.265+ уменьшают битрейт на спокойной сцене. Этот режим есть не у всех камер.",p.smart)}
    ${resF}${fpsF}
    ${sel("Режим битрейта","brc",[["vbr","Переменный (VBR)"],["cbr","Постоянный (CBR)"]],p.brc)}
    ${num(p.brc==="cbr"?"Битрейт":"Наибольший битрейт","kbps",p.kbps,64,"кбит/с")}
    ${p.brc==="vbr"?sel("Качество","quality",CV_QUALITY,p.quality):""}
    ${num("Опорный кадр каждые","gop",p.gop,1,gopSec?`${i18n("кадров")} · ${String(+gopSec.toFixed(1)).replace(".",",")} ${i18n("с")}`:"кадров")}
    <div class="cv-f cv-f-chk"><label><input type="checkbox" ${p.live?"checked":""} ${onEv("change",["cvStubSet",`${id}`,`${sid}`,"live",onEv.checked])}>${i18n("В просмотре")}</label><small class="sub">${i18n("Поток можно выбрать над видео")}</small></div>
  </div>${warn.length?`<ul class="cv-warn">${warn.map(w=>`<li>${escHtml(w)}</li>`).join("")}</ul>`:""}</div>`;
}
function cvModeSet(id,mode){
  const n=find(id)?.n;if(!n)return;
  // Камера регистратора своего признака не имеет: переключатель — у регистратора, он действует на все его камеры
  const o=handCam(n)&&ipsrvOwnerNode(n);if(o){ipsModeSet(o.id,mode);return}
  // Выключение: открытые правки параметров устройства закрываются с возвратом значений, иначе поля остались бы открыты
  if(mode!=="console"){
    const l=csDirtyList(id,true);
    if(l.length&&!cvModeSet.ok){askConfirm("Выключить «Отправлять настройки устройству»?",`<p>${i18n("Консоль не сохранила изменения камеры")} «${escHtml(locName(n))}» ${i18n("в блоках:")}</p><ul class="bk-del">${l.map(x=>`<li>${escHtml(x)}</li>`).join("")}</ul><p>${i18n("Консоль вернёт прежние значения этих блоков.")}</p>`,"",i18n("Выключить"),()=>{cvModeSet.ok=true;try{cvModeSet(id,mode)}finally{cvModeSet.ok=false}},{html:true,cancelLabel:"Остаться"});return}
    streamsModeWrite(n,mode);
    if(csEditOn(id,"streams")||cvSnap.has(id))cvEditCancel(id);
    Object.keys(drvSnap.get(id)||{}).forEach(g=>{if(drvGroupDev(n,g))drvEditCancel(id,g)});
    devDraftDrop(n);
    gear();return;
  }
  mainSeen.html=null;gear();// радиокнопка вернётся к «Настройки камеры», пока не подтвердили
  askConfirm("Включить «Отправлять настройки устройству»?",`<ul class="bk-del"><li>${i18n("Консоль запишет в камеру значения, которые показывает сейчас:")}<ul class="cs-send-prev">${cvSendPreview(n).map(x=>`<li>${x}</li>`).join("")}</ul></li><li>${i18n("Консоль запишет и другие настройки в блоках с замком.")}</li><li>${i18n("Если кто-то изменит настройки в веб-интерфейсе камеры, консоль заменит их своими.")}</li><li>${i18n("Камера может перезапустить поток. Тогда видео и запись прервутся на несколько секунд.")}</li></ul>`,"",i18n("Включить"),()=>{streamsModeWrite(n,"console");gear()},{html:true});
}
function cvStubSet(id,sid,k,v){
  const n=find(id)?.n;if(!n)return;const p=cvCfgOf(n).streams[sid];if(!p)return;
  if(k==="url")v=String(v).trim();
  cvParamPut(n,sid,k,k==="kbps"||k==="gop"?Math.max(k==="kbps"?64:1,Math.round(+v)||p[k]):v);   // kbps: minimum 64 в схеме потока
  if((n.streams||[]).some(x=>x.id===sid))setD(true);
  mainSeen.html=null;gear();// поле покажет значение после поправки, даже если разметка та же
}
// Имя потока — общее поле объекта (name, вид stream объявляет rename): «Применить» отправит его тем же PATCH потока
function cvName(id,sid,v){
  const n=find(id)?.n,s=(n?.streams||[]).find(x=>x.id===sid),val=String(v).trim();if(!s)return;
  if(val)s.name=val;setD(true);mainSeen.html=null;gear();
}
// ── Пресеты камеры и срок аренды движения ───────────────────────────────────
// Камеру наводят по кадру и запоминают положение. Пока кнопка нажата, аренда продлевается раньше срока;
// отпустили — стоп. Страницу закрыли или связь оборвалась — камера остановится по сроку
const PTZ_TTL=3,PTZ_RENEW_MS=1500;
function presetPut(id,no,body){
  const n=find(id)?.n;
  return API.put(`/units/${id}/presets/${no}`,body).then(r=>{hwApplyUnit(r);gear();return true}).catch(e=>{toast(problemText(e,n));gear();return false});
}
// Device.presets — все сохранённые номера: без подписи имя пустое, форма показывает номер
function presetRows(n){return[...(n.presets||[])].sort((a,b)=>a.n-b.n)}
// Первый свободный номер до presetMax, занятые без подписи тоже считаются; null — номеров нет
function presetFree(n){
  const list=presetRows(n);let no=1;
  while(list.some(p=>p.n===no))no++;
  return n.presetMax&&no>n.presetMax?null:no;
}
function presetSave(id,no){if(find(id)?.n?.direct===false)return;const at=cvSimSnap(id);presetPut(id,no,{}).then(ok=>{if(!ok)return;cvSimRemember(id,no,at);toast(`${i18n("Пресет")} ${no}: ${i18n("положение запомнено")}`)})}
function presetName(id,no,v){presetPut(id,no,{name:String(v).trim()})}
function presetDel(id,no){
  const n=find(id)?.n,p=n&&presetRows(n).find(x=>x.n===no);if(!p)return;
  const name=p.name||`${i18n("Пресет")} ${no}`;
  askConfirm("Удалить пресет?",`<ul class="bk-del"><li>${i18n("Будет удалён пресет")} «${escHtml(name)}»</li><li>${i18n("Правила с этим номером больше не будут наводить камеру")}</li><li>${i18n("Камера и другие пресеты останутся")}</li></ul>`,"",i18n("Удалить"),()=>scheduleDelete([`${id}#${no}`],{label:`«${name}»`,commit:()=>{
    API.del(`/units/${id}/presets/${no}`).then(r=>{hwApplyUnit(r);cvSimForget(id,no);gear();toast(i18n("Пресет удалён"))}).catch(e=>toast(problemText(e,n)));
  }}),{html:true,typeCount:1});
}
// ── Карточка камеры: ответы ядру (cardRegister) ──
// Вкладки, карточка объекта и ответы на вопросы мест ядра — регистрация vms.camera/1 (js/data-kinds.js, «Карточки профилей»)
function camTabs(n){return (can("startUnitLive")?[["view","Просмотр"]]:[]).concat([["gen","Подключение"],["vid","Видео"],["ptz","PTZ"],["rec","Архив"],["det","Детекторы"],["io","Периферия"],["acc","Доступ"]])}
// Карточка объекта: строка режима, блоки вкладки, параметры драйвера, маска и надписи на «Видео», слежение на «PTZ», правила
function camForm(n,tab){return `<div class="cs-cq">${csModeLine(n,tab)}${csTabWrap(n,formBase(n)+(tab==="gen"?"":drvSecsHtml(n,tab)+(tab==="vid"?pmSecHtml(n)+otSecHtml(n):tab==="ptz"&&ptzHas(n)?ttSecHtml(n):"")+ruleUsesFor(n)))}</div>`;}
// Тело вкладки в formBase
function camFormBase(n,tab){
  if(tab==="view")return camViewHtml(n);
  if(tab==="vid")return camVideoHtml(n);
  if(tab==="ptz")return camPtzHtml(n);
  if(tab==="det")return camDetectorsHtml(n);
  if(tab==="io")return periphCardHtml(n);
  if(tab==="acc")return accCamAccessHtml(n);
  if(tab==="rec"){
    const noRec=!isRecording(n),edge=recEdge(n),list=camArchs(n);
    return recTargetCardHtml(n)+camArchsCardHtml(n,`${recMicHtml(n)?`<div class="g">${recMicHtml(n)}</div>`:""}
    ${edge?"":`<p class="sub">${i18n("Встроенного хранилища нет. Репликация берёт записи только из другого архива этой камеры.")}</p>`}
    ${list.some(x=>x.rec==="replica"&&!(x.main&&nodeFieldOff(n,"recordMode")))?`<div class="nt" data-replica-note>${!edgeStorage(n)&&edge&&list.some(x=>x.rec==="replica"&&!x.replicaFrom)?`${i18n("Записи этой камеры находятся на диске регистратора")} «${escHtml(locName(ipsrvOwnerNode(n)))}» — ${i18n("сервер берёт их оттуда.")} `:""}${i18n("Сервер берёт записи без постоянного потока: из встроенного хранилища или из другого архива этой камеры. Сервер сам выбирает период. Строка записи показывает отставание. Если источник стёр минуты записи раньше, чем сервер их взял, эти минуты пропадают. Строка и журнал сообщают об этом.")}${list.some(x=>x.rec==="replica"&&x.replicaFrom&&x.replicaOnDemand)?` ${i18n("У записи «По запросу» сервер забирает записи только по правилу или по кнопке «Забрать период», поэтому отставания у неё нет.")}`:""}</div>`:""}
    ${list.some(x=>x.rec==="backup"&&!(x.main&&nodeFieldOff(n,"recordMode")))?`<div class="nt" data-backup-note>${i18n("Резерв при сбое. Сервер записывает сюда живой поток, только когда основная запись должна идти, но не идёт из-за сбоя.")}</div>`:""}
    <p class="sub">${noRec?(cameraTreeServer(n.id)?i18n("Чтобы включить запись, привязать камеру к хранилищу. Без хранилища камера остаётся у своего сервера, но не записывает видео.")
        :i18n("Чтобы включить запись, привязать камеру к хранилищу. Камера ещё не подключена к серверу. Камера подключится к серверу выбранного хранилища."))
      :i18n("Основное хранилище задаёт сервер камеры. Дополнительные хранилища записывают тот же поток или второй поток. Пример: основной поток — в локальное хранилище, второй — в облако.")}</p>
    ${ipsrvOwnerNode(n)?`<p class="sub">${i18n("Камера входит в регистратор")} <button class="lk" ${onEv("click",["pick",`${ipsrvOwnerNode(n).id}`],["goTab","rec"])}>${escHtml(locName(ipsrvOwnerNode(n)))}</button> — ${i18n("там режим задают сразу для всех его камер.")}</p>`:""}`)
    +edgeStorageCardHtml(n)+camRecRulesHtml(n)+rwCardsHtml(n);
  }
  const ips=ipsrvOwnerNode(n);
  const underIpsrv=!!ips;
  const camIdFld=fldRo("ID",deviceIdentifierValue(n)||"—");
  const vchFld="";
  const parts={ident:card("Идентификация объекта",`${bdg(n)}${enabledToggleHtml(n)}<div class="g" style="margin-top:10px">${renameWhy(n,"name")?fldRo("Имя",n.name):fld("Имя",n.name)}${pfw(n,"short",renameWhy(n,"short")?fldRo("Короткое имя",n.short??""):fld("Короткое имя",n.short??""))}${camIdFld}${vchFld}</div>`)
    ,conn:(underIpsrv&&!n.ip?card("Подключение",`<div class="g">${fldRo("Регистратор",locName(ips))}${fldRo("IP регистратора",ips.ip||"—")}${fldRo("RTSP",cardFldOrig("RTSP","")||"—")}</div>
      <p class="sub">${i18n("У камеры регистратора нет своего IP. Сервер берёт её видео через регистратор по номеру канала. Адрес и учётные данные есть в карточке")} <button class="lk" ${onEv("click",["pick",`${ips.id}`])}>${escHtml(locName(ips))}</button>.</p>`)
      :card("Подключение",camConnHtml(n))),folders:deviceFoldersCardHtml(n),place:placeCardHtml(n),periph:periphSummaryHtml(n),rules:ruleUsesFor(n)};
  return camGenLayout(n,parts,ips)
}
// Строка плана для свойства камеры — словами блока, а не JSON; p — схема свойства
function camText(n,f,from,to,p){
  if(PTZ_PROPS.includes(f))return{label:`${i18n("Поворотное устройство")}: `+propLabel(p,f),fromT:ptzValText(f,from),toT:ptzValText(f,to)};
  if(f==="tours")return{label:i18n("Туры PTZ"),fromT:cvToursCount(from),toT:cvToursDiffText(from,to)};
  if(f==="tagTrack")return{label:i18n("Слежение Tag&Track Pro"),fromT:ttWireText(n,from),toT:ttPlanText(n,from,to)};
  if(f==="overlayTexts")return{label:i18n("Надписи на кадре"),fromT:otCount((from||[]).length),toT:otDiffText(n,from,to)};
  if(f==="fisheyeCircles")return{label:i18n("Круг объектива"),fromT:fcText(n,from),toT:fcText(n,to)};
  return null;
}
// Проверка правки сервером: ошибки слежения Tag&Track — словами раздела, раздел перерисовывается
function camCheckBegin(n){ttErrs.delete(n.id)}
function camCheckErr(n,e){return/^\/properties\/tagTrack\//.test(e.field||"")?ttErrText(n,e):null}
function camCheckEnd(n){if(ttErrs.has(n.id)&&cvCalib?.id!==n.id&&document.querySelector("#main [data-tt-body]"))ttRepaint(n)}
// Под группой параметров драйвера: «рыбий глаз», время камеры, патрулирование и пресеты, омыватель
function camDrvAfter(n,g,flds){
  if(flds.some(([,p])=>p["x-ui-group"]?.key===WASH_DRV_GROUP))return washAfterHtml(n,flds);
  const a=flds.some(([f])=>f==="panomorphFitToFrame")?fcSecHtml(n):flds.some(([f])=>f==="natRemap")?camTimeHtml(n):"";
  return a||(flds.some(([,p])=>p["x-ui-group"]?.key===PTZ_DRV_GROUP)?ptzDrvAfterHtml(n):"");
}
// Ушли с камеры: значения потоков возвращаются
function camLeave(id){const n=find(id)?.n;if(n&&cvSnap.has(id))cvRestore(n,cvSnap.get(id));cvSnap.delete(id)}
// «Отправлять настройки устройству» выключено: открытая правка потоков закрывается
function camSendOff(id){if(csEditOn(id,"streams")||cvSnap.has(id))cvEditCancel(id)}
// Правый клик: сброс к умолчаниям модели и загрузка настроек с устройства (Axxon One: Reset). Недоступный пункт называет причину
function camCtx(n,act,edit){
  const resetWhy=camResetWhy(n),loadWhy=camLoadWhy(n),id=n.id;
  edit.push(tctxItem(tctxWhy(i18n("Сбросить к умолчаниям…"),resetWhy),act("camResetOpen",id),`<span class="tctx-ic">${lu("rotate-ccw",14)}</span>`,!!resetWhy));
  edit.push(tctxItem(tctxWhy(i18n("Загрузить настройки с устройства…"),loadWhy),act("camLoadOpen",id),`<span class="tctx-ic">${lu("download",14)}</span>`,!!loadWhy));
}
function camViewHtml(n){
  const streams=camStreams(n).map(s=>`<option value="${escHtml(s.id)}" ${s.online===false?"disabled":""}>${escHtml(s.name)}${s.res&&!kindFieldOff("stream","res")?` · ${escHtml(s.res)}`:""}${s.online===false?` · ${i18n("нет сигнала")}`:""}</option>`).join("");
  const ptz=!!n.ptz&&!nodeFieldOff(n,"ptz")&&can("putUnitPtz");
  // Экспорт — одной группой, «Экспорт…» первой: по ней видно, что «Кадр» и «Область» — тоже выгрузка (раунд 5)
  const exp=can("createExport")?`<span class="vw-sep" aria-hidden="true"></span><span class="vw-expg" role="group" aria-label="${i18n("Экспорт")}"><button type="button" class="btn s" data-exp-cam-go data-tip="${i18n("Выгрузить запись или живое видео в файл")}" ${onEv("click",["expFromCam",n.id,"video"])}>${lu("download",14)}${i18n("Экспорт…")}</button>${can("feature:exportLiveFrame")?`<button type="button" class="btn s" data-exp-live data-tip="${i18n("Сохранить текущий кадр в файл")}" ${onEv("click",["vwFrameExp",n.id])}>${lu("camera",14)}${i18n("Кадр")}</button>`:""}${can("feature:exportArea")?`<button type="button" class="btn s" data-exp-area-go data-tip="${i18n("Выбрать область кадра и сохранить её в файл")}" ${onEv("click",["expCropStart",n.id])}>${lu("crop",14)}${i18n("Область")}</button>`:""}</span>`:"";
  const mark=can("createUnitBookmark")&&can("listUnitBookmarks")?`<button type="button" class="btn s" data-vw-mark ${onEv("click",["vwMarkGo"])}>${i18n("Отметить")}</button>`:"";
  const player=`<div class="vw-player">
    <div class="vid live-frame live-view vw-vid vw-idle" data-live="${escHtml(n.id)}" data-live-view="1" tabindex="0" aria-label="${i18n("Видео. Пробел ставит на паузу, стрелки перематывают на 10 с")}" ${vwH?`style="width:min(100%,${Math.round(vwH*16/9)}px)"`:""} ${onEv("keydown",["vwKey"])} ${onEv("click",["vwVidClick"])} ${onEv("dblclick",["vwVidDbl"])}>${ptz?cvSimHtml(n)+cvOnVidHtml(n):""}<div class="live-titles" data-live-titles hidden></div><span class="live-note"></span><span class="vw-mode" data-vw-mode hidden></span>${vwCtlHtml()}${liveActsHtml()}</div>
    <div class="vw-size" role="separator" aria-orientation="horizontal" tabindex="0" aria-label="${i18n("Размер видео")}" data-tip="${i18n("Тянуть вверх или вниз, чтобы изменить размер видео. Двойной щелчок возвращает размер по окну")}" ${onEv("pointerdown",["vwSizeDown"])} ${onEv("dblclick",["vwSizeReset"])} ${onEv("keydown",["vwSizeKey"])}><i aria-hidden="true"></i><span class="vw-size-t" data-vw-size-t hidden></span></div>
    <div class="vw-bar live-row">
      <button type="button" class="btn s pri" data-live-go ${onEv("click",["liveToggle"])}>${i18n("Смотреть")}</button>
      <label>${i18n("Поток")} <select data-live-stream ${onEv("change",["liveStreamSet",onEv.value])}><option value="">${i18n("Под размер окна")}</option>${streams}</select></label>
      <label>${i18n("Сеть")} <select data-live-net ${onEv("change",["liveNetSet",onEv.value])}><option value="local">${i18n("Из локальной сети")}</option><option value="outside">${i18n("Извне")}</option></select></label>
      <button type="button" class="btn s" data-talk hidden ${onEv("click",["talkToggle",`${n.id}`])}>${lu("mic",14)}${i18n("Говорить")}</button><span class="sub" data-talk-state></span><span class="rl-sr" data-live-state role="status" aria-live="polite"></span>
      <span class="vw-grow"></span>${mark}${exp}<span class="vw-sep" aria-hidden="true"></span><button type="button" class="btn s" data-vw-keys data-tip="${i18n("Показать горячие клавиши проигрывателя (?)")}" aria-pressed="false" ${onEv("click",["vwKeysToggle"])}>${lu("keyboard",14)}${i18n("Горячие клавиши")}</button>
    </div>
    ${can("getUnitTimeline")?`<div class="vw-tl" data-tl></div>`:""}
  </div>`;
  const tabs=[["ev","События",can("listJournal")],["marks","Отметки",can("listUnitBookmarks")],["holds","Удержания",can("listUnitHolds")],["relay","Реле",can("runUnitAction")]].filter(t=>t[2]);
  if(!tabs.some(t=>t[0]===vwTab))vwTab=tabs[0]?.[0]||"ev";
  const pane=(k,html)=>`<div class="vw-pane" role="tabpanel" data-vw-pane="${k}" ${vwTab===k?"":"hidden"}>${html}</div>`;
  const panel=tabs.length?`<section class="vw-panel" aria-label="${i18n("События и действия")}">
    <div class="vw-tabs" role="tablist">${tabs.map(([k,l])=>`<button type="button" role="tab" class="vw-tab" data-vw-tab="${k}" aria-selected="${vwTab===k}" ${onEv("click",["vwTabSet",k])}>${i18n(l)} <span class="vw-cnt" data-vw-cnt="${k}"></span></button>`).join("")}</div>
    <div class="vw-panes">
    ${pane("ev",`<div class="vw-live-feed" data-vw-feed-wrap hidden><div class="vw-ph">${i18n("Пока вы смотрите")}</div><div data-feed></div></div><div class="vw-ph" data-vw-tlev-h>${i18n("За период на шкале")}</div><div data-tl-ev></div>`)}
    ${pane("marks",`<div data-marks></div>`)}
    ${pane("holds",`<div data-holds></div>`)}
    ${pane("relay",`<div data-relay-card></div>`)}
    </div></section>`:"";
  return`<div class="vw vw-${VW_LAYOUT}" data-vw>${player}${panel}</div>`;
}
// ── Вкладка «Видео»: видео и потоки (поворот и пресеты — на вкладке «PTZ») ──
// Слева видео с выбором потока, справа джойстик и пресеты: камеру наводят и запоминают, не теряя кадр из виду.
// Ниже — «Параметры потоков»: режим «Настройки камеры» (по умолчанию, консоль ничего не меняет в камере) или
// «Настройки консоли» (консоль передаёт параметры в камеру, как «Send settings to device» в Axxon One).
// Режим — свойство записи streamsMode (streamsModeOf, ответ владельца на запрос 174207Z, п. 1).
// Параметры потока — свойства потока на сервере (вид stream, профиль vms.stream/1 1.2; прототип 94). ЗАГЛУШКА (запрос
// api/requests/2026-11-08-174207Z-mockup-camera-video-streams-tours-request.md, п. 3): «Перейти» на пресет — только в этой
// странице; cvCfg хранит параметры потоков камеры без объектов потоков и поля, которых сервер не знает.
const CV_CODECS=["H.264","H.265","MJPEG"],CV_PROFILES=["Baseline","Main","High"];
const CV_QUALITY=[["6","Наивысшее"],["5","Высокое"],["4","Выше среднего"],["3","Среднее"],["2","Ниже среднего"],["1","Низкое"]];
function cvCfgOf(n){
  if(!cvCfg.has(n.id)){
    const streams={};
    camStreams(n).forEach((s,i)=>{const mp=cvMp(s.res||n.res);streams[s.id]={codec:s.codec||n.codec||"H.264",profile:i?"Main":"High",brc:"vbr",kbps:Math.max(256,Math.round(mp*1000/128)*128)||2048,quality:"5",gop:2*(s.fps||n.fps||25),live:true}});
    cvCfg.set(n.id,{streams});
  }
  const c=cvCfg.get(n.id);
  camStreams(n).forEach((s,i)=>{if(!c.streams[s.id])c.streams[s.id]={codec:s.codec||"H.264",profile:"Main",brc:"vbr",kbps:1024,quality:"5",gop:2*(s.fps||12),live:true}});
  // Поток — объект сервера: его свойства (вид stream, профиль vms.stream/1 1.2) поверх значений страницы. Правка пишет
  // и в cvCfg, и в запись потока (cvParamPut), поэтому здесь значения всегда совпадают с черновиком карточки
  // Поле, которое сервер принимает, но не хранит у потока, — значение по умолчанию (cvDefOf), а не прежнее значение страницы:
  // иначе после отказа PATCH окно показало бы то, чего на сервере нет
  camStreams(n).forEach((s,i)=>{const p=c.streams[s.id],d=s.uid?cvDefOf(n,s,i):null;
    Object.entries(CV_SRV).forEach(([k,f])=>{if(s[f]!==undefined)p[k]=cvFromSrv(k,s[f]);else if(d&&cvSrvOk(f))p[k]=d[k]})});
  return c;
}
// Поле окна потоков → свойство потока на сервере. Нет в списке — только у камеры без объектов потоков (заглушка)
const CV_SRV={codec:"codec",profile:"codecProfile",brc:"bitrateMode",kbps:"bitrateKbps",quality:"quality",gop:"gopFrames",smart:"smartCodec",dprof:"deviceProfile",sid:"streamingId",on:"enabled",live:"liveUse",url:"rtspUrl"};
// Значения потока по умолчанию: поля нет у потока на сервере — окно показывает их
function cvDefOf(n,s,i){const mp=cvMp(s.res||(i?"":n.res));return{codec:"H.264",profile:i?"Main":"High",brc:"vbr",kbps:Math.max(256,Math.round(mp*1000/128)*128)||(i?1024:2048),quality:"5",gop:2*(s.fps||(i?12:n.fps)||25),smart:false,dprof:"",on:true,live:true,url:""}}
// Поля нет у потока — это значение по умолчанию: строку плана сравнивают с ним
const CV_SRV_DEF={enabled:true,liveUse:true,smartCodec:false};
function cvSrvNorm(f,v){return v===undefined?CV_SRV_DEF[f]:v}
function cvToSrv(k,v){return k==="profile"?String(v).toLowerCase():k==="quality"||k==="sid"?Number(v):v}
function cvFromSrv(k,v){return k==="profile"?String(v).replace(/^./,x=>x.toUpperCase()):k==="quality"?String(v):v}
// Правка поля потока: значение в окне (cvCfg) и в записи потока — её отправит «Применить» одним PATCH потока
function cvParamPut(n,sid,k,v){
  const p=cvCfgOf(n).streams[sid];if(!p)return;p[k]=v;
  const s=(n.streams||[]).find(x=>x.id===sid);
  if(s&&CV_SRV[k]&&cvSrvOk(CV_SRV[k])){if(v===""||v==null)delete s[CV_SRV[k]];else s[CV_SRV[k]]=cvToSrv(k,v)}
}
function cvMp(res){const m=/^(\d+)x(\d+)$/.exec(res||"");return m?(+m[1])*(+m[2])/1e6:0}
function cvStreamRes(n,s,i){return s.res||(i?"":n.res)||""}
function cvStreamFps(n,s,i){return s.fps??(i?null:n.fps)}
function cvKbpsText(k){return k>=1000?`${(k/1000).toFixed(k%1000?1:0).replace(".",",")} ${i18n("Мбит/с")}`:`${k} ${i18n("кбит/с")}`}

function camVideoHtml(n){
  // Поворот, пресеты, туры и слежение — на вкладке «PTZ» (пробел F38). Здесь — видео и потоки
  const cur=(lv?.id===n.id&&lv.stream)||camStreams(n)[0]?.id||"";
  const main=`<div class="card cv-main"><div class="ch cv-h"><span>${i18n("Видео")}</span>${bdg(n)}</div>
    <div class="cb">${liveFrameHtml(n)}${cvStreamPickHtml(n,cur)}</div></div>`;
  const to=ptzHas(n)?`<div class="nt ptz-to">${lu("crosshair",14)}<span>${i18n("Поворот, пресеты, туры и слежение настраивают на вкладке «PTZ».")}</span><button type="button" class="lk" ${onEv("click",["goTab","ptz"])}>${i18n("Открыть вкладку «PTZ»")}</button></div>`:"";
  return`${to}<div class="cv-cq"><div class="cv">${main}</div></div>${cvStreamsCardHtml(n)}`;
}
// Что человек тронул переключателем, запоминается: «Отменить» возвращает только это, а не всё, что успел поменять сервер
function csSwTouch(id,k){csSwSnap.get(id)?.t.add(k)}
function camGenLayout(n,p,ips){
  const val=(l,v)=>camConnVal(n,l,v);
  const txt=v=>v===""||v==null?`<span class="cs-empty">—</span>`:escHtml(String(v));
  let ident=p.ident,conn=p.conn,place=p.place;
  if(!csEditOn(n.id,"ident")){
    const rows=[["Имя",txt(val("Имя",n.name)),csChanged("Имя")],["Короткое имя",txt(val("Короткое имя",n.short??"")),csChanged("Короткое имя")],["ID",txt(deviceIdentifierValue(n)||"—")]];
    rows.push(...csIdentDrvRows(n));
    ident=card("Идентификация объекта",camIdentSwPut(n,`${bdg(n)}${enabledToggleHtml(n)}`,false)+`<div>${csDl(rows,n)}</div>`);
  }else ident=camIdentSwPut(n,ident,true).replace(/<\/div><\/div>$/,`${csIdentDrvFields(n)}</div></div>`);
  ident=csHead(csWrap("ident",ident),csEditBtns(n,"ident"));
  if(ips&&!n.ip)conn=ipsCamConnHtml(n,ips);
  else{
    if(!csEditOn(n.id,"conn")){
      const vendor=val("Производитель",n.vendor||""),rtsp=isRtspVendor(vendor);
      // Пробел A36: ветка модели скрыла ip (виртуальная камера) — строки адреса нет
      const noAddr=cardNoAddr(n);
      const addr=rtsp?txt(cardFldOrig("RTSP","")):txt(val("IP",n.ip||"")?`${val("IP",n.ip||"")}${nodeFieldOff(n,"port")?"":`:${val("Порт",n.port||80)}`}`:"");
      // Пароль сервер не отдаёт (writeOnly): задан ли он — hasPassword или правка в черновике
      const pd=cardDraft&&cardDraft.id===n.id?cardDraft.fields["Пароль"]:null,pass=pd?pd.to:(n.pass||n.hasPassword);
      conn=card("Подключение",csDl([["Производитель",txt(vendor),csChanged("Производитель")],["Модель",txt(val("Модель",n.model||"")),csChanged("Модель")],
        ...(noAddr?[]:[[rtsp?"RTSP":"IP-адрес и порт",addr,csChanged("IP")||csChanged("Порт")||csChanged("RTSP")]]),
        ["Имя пользователя",txt(val("Имя пользователя",n.user||"")||i18n("Авто")),csChanged("Имя пользователя")],
        ["Пароль",pass?"••••":`<span class="cs-empty">${i18n("не задан")}</span>`,csChanged("Пароль")],["MAC",txt(n.mac||"—")]],n));
    }
    conn=csHead(csWrap("conn",conn),csEditBtns(n,"conn"));
  }
  if(!csEditOn(n.id,"place")){
    const chips=l=>l&&l.length?`<div class="cs-chips">${l.map(x=>`<span class="cs-tag">${escHtml(i18n(x))}</span>`).join("")}</div>`:`<span class="cs-empty">${i18n("не заданы")}</span>`;
    place=card("Размещение и тревоги",csDl([["Метки серверов: где работает",chips(n.labels)],["Что считать тревогой",chips(n.alarmKinds)]],n));
  }
  place=csHead(csWrap("place",place),csEditBtns(n,"place"));
  // Частые блоки выше: «Расположение» и «Размещение и тревоги» нужны при каждой установке, параметры драйвера — реже
  // «Периферия» — на своей вкладке, здесь её нет
  return ident+conn+csWrap("folders",p.folders)+place+csGeoHtml(n)+drvSecsHtml(n,"gen")+csWrap("rules",p.rules);
}
// ── Переключатели камеры в карточке «Идентификация объекта» (прототип 121) ────────────────────────────────────────────────
// Шесть настроек, которые в Axxon One стоят в упрощённом редакторе камеры: камера включена, отправлять настройки устройству,
// микрофон и тип его входа, динамик, встроенное хранилище. Они в первой карточке вкладки «Подключение» и меняются только после
// «Изменить» у неё. Новых путей записи нет: каждая настройка пишет в черновик карточки тем путём, каким её пишет прежний блок
// (toggleNodeEnabled, drvSendToggle, periphEnable, параметр драйвера edgeStorage, n.xprops у микрофона). «Отменить» возвращает
// только то, что тронули (csSwRestore); «Добавить в план» оставляет правку в черновике
function camMainDev(n,code){return(n.devices||[]).find(d=>handOf(d,code))||null}
// Микрофон и динамик камеры приходят в дерево, когда его раскрывают; карточка, открытая по ссылке, ждёт их здесь один раз.
// Новые объекты входят и в снимок «до» карточки: без этого правка микрофона не попала бы в план
const camKidsAsked=new Set();
function camKidsLoad(n){
  if(camKidsAsked.has(n.id)||!handCam(n))return;
  camKidsAsked.add(n.id);
  unitsAll({parentId:n.id}).then(rows=>{
    const ids=rows.filter(r=>r.kind==="mic"||r.kind==="spk").map(r=>r.uid);
    return hwEnsure(ids).then(()=>{
      const m=find(n.id)?.n,sn=cardBase&&cardBase.id===n.id?cardBase.snap:null;
      if(sn){const have=new Set((sn.devices||[]).map(d=>d.id));(m?.devices||[]).forEach(d=>{if(ids.includes(d.id)&&!have.has(d.id))(sn.devices||(sn.devices=[])).push(cardClone(d))})}
      if(app==="hw"&&sel===n.id&&tab==="gen"&&ids.length)gear();
    });
  }).catch(()=>camKidsAsked.delete(n.id));
}
// Ячейка сетки: переключатель, затем подпись в одну строку. Переключатель стоит у левого края столбца, поэтому в обеих
// строках столбца он на одной вертикали
// Space и Enter на переключателе вызывают то же действие, что и щелчок
function camKey(e,fn,...args){if(e.key===" "||e.key==="Enter"){e.preventDefault();onFn(fn)(...args)}}
function camCell(label,on,call,tip,cls="",ro=false){
  const t=escHtml(i18n("Нажмите «Изменить», чтобы поменять."));
  // Просмотр: переключатель получает фокус с клавиатуры и показывает подсказку, но ничего не меняет
  if(ro)return`<div class="cm-c cm-ro ${cls}" data-tip="${t}"><div class="sw cs-sw-ro ${on?"on":""}" role="switch" tabindex="0" aria-checked="${on}" aria-disabled="true" aria-label="${escHtml(i18n(label))}" data-tip="${t}"></div><span>${i18n(label)}</span></div>`;
  return`<div class="cm-c ${cls}"><div class="sw ${on?"on":""}" role="switch" tabindex="0" aria-checked="${on}" aria-label="${escHtml(i18n(label))}"${tip?` data-tip="${escHtml(tip)}"`:""} ${onEv("click",call)} ${onEv("keydown",["camKey",onEv.event,...call])}></div><span>${i18n(label)}</span></div>`;
}
// Щелчок по переключателю: сначала запоминается, что его тронули, потом идёт прежнее действие
function camSwEnabled(id,el){csSwTouch(id,"en");toggleNodeEnabled(id,el)}
function camSwSend(id){csSwTouch(id,"xp:streamsMode");drvSendToggle(id)}
// Переключатели камеры в первой карточке «Идентификация объекта» — одна сетка с теми же столбцами, что у полей ниже
// (просмотр — как .cs-dl, правка — как .g). Строка 1: «Включён», «Отправлять настройки устройству». Строка 2: «Микрофон» с
// типом входа, «Динамик», «Встроенное хранилище». Пояснений в строке нет (docs/design-rules.md, «Поля формы — на одной линии»,
// «Подсказка переключателя — ниже»). Нет объекта или права записи — ячейки нет
function camIdentSw(n,edit){
  camKidsLoad(n);
  const e=enabledToggleHtml(n),cells=[],ro=!edit;
  let row2=true;   // первая ячейка второй строки начинает строку сетки (cm-new)
  const nw=()=>{const c=row2?"cm-new":"";row2=false;return c};
  if(e)cells.push(camCell("Включён",n.enabled!==false,["camSwEnabled",`${n.id}`,onEv.el],"","",ro));
  // У камеры RTSP и у камеры регистратора своего переключателя нет (csModeLine): консоль не меняет настройки такой камеры,
  // а у камеры регистратора признак ставит регистратор
  if(drvOn(n)&&handCam(n)&&!camRtsp(n)&&!ipsrvOwnerNode(n)&&camSmHas(n))
    cells.push(camCell("Отправлять настройки устройству",drvSend(n),["camSwSend",`${n.id}`],
      i18n("Включено: консоль передаёт в камеру параметры потоков и изображения. Выключено: консоль показывает настройки так, как их сообщила камера, и не меняет их."),"cm-2",ro));
  const mic=camMainDev(n,"mic"),spk=camMainDev(n,"spk");
  if(mic&&canWrite(mic,"enabled"))cells.push(`<div class="cm-mic ${nw()}">${camCell("Микрофон",mic.enabled!==false,["camMainPeriph",`${mic.id}`],"","",ro)}${micTypeFieldHtml(mic,ro)}</div>`);
  if(spk&&canWrite(spk,"enabled"))cells.push(camCell("Динамик",spk.enabled!==false,["camMainPeriph",`${spk.id}`],"",nw(),ro));
  const ep=drvOn(n)?drvEveryProps(n).get("edgeStorage"):null;
  if(ep&&ep.type==="boolean")cells.push(camCell("Встроенное хранилище",!!drvVal(n,"edgeStorage",ep),["camMainEdge",`${n.id}`],"",nw(),ro));
  return cells.length?`<div class="cm-grid${edit?" cm-grid-2":""}">${cells.join("")}</div><hr class="cm-hr">`:"";
}
// Подставляет сетку вместо «Включён» и черту после неё
function camIdentSwPut(n,html,edit){
  const e=enabledToggleHtml(n),blk=camIdentSw(n,edit);
  if(!blk)return html;
  if(e&&html.includes(e))return html.replace(e,()=>blk);
  const b=bdg(n);return html.replace(b,()=>b+blk);
}
function camMainPeriph(id){csSwTouchKid(id,"kid:");periphEnable(id);gear()}
// Параметр драйвера edgeStorage — главный переключатель группы «Встроенное хранилище»: правка в n.xprops, как у drvChanged
function camMainEdge(id){
  const n=find(id)?.n,p=n&&drvEveryProps(n).get("edgeStorage");if(!n||!p)return;
  const x=n.xprops||(n.xprops={}),v=!drvVal(n,"edgeStorage",p);
  csSwTouch(id,"xp:edgeStorage");x.edgeStorage=v;drvChanged(id,"edgeStorage");if(!drvConds(n).has("edgeStorage"))gear();
}
// Строка «Время камеры» в группе параметров ONVIF: время камеры задаёт домен («Время», «Также на IP-устройствах»), а не камера
function camTimeHtml(n){
  const dm=dwArcDomain(n.id),st=SETTINGS.find(x=>x.id==="ntp.devices");
  let on;try{on=st&&dm?optVal(st,dm):undefined}catch(e){}
  if(on===undefined)on=st?.def;
  return csDl([["Время камеры",`${i18n(on?"Синхронизирует домен · на IP-устройствах: вкл":"Синхронизирует домен · на IP-устройствах: выкл")} <button type="button" class="btn s" ${onEv("click",["camTimeOpen",`${n.id}`])}>${i18n("Открыть")}</button>`]]);
}
function camTimeOpen(id){
  const d=dwArcDomain(id);
  navMark();goApp("sys");sysSet("ntp");tabSet("gen");
  if(d)domainFilterSet(d.id);
  renderDomainMenu();paint();
  accFlash(()=>[...document.querySelectorAll('#main .op-row[data-set="ntp.devices"], #main .hd h1, #main h1, [data-go="opt:ntp"]')].filter((e,i,a)=>a.indexOf(e)===i));
}
// Режим «Отправлять настройки устройству» есть, только если система объявила streamsMode у вида (запрос владельца 134653Z, п. 5)
function camSmHas(n){return!!n&&"streamsMode" in kindProps(nodeKind(n))&&!nodeFieldOff(n,"streamsMode")}
// Окно подтверждения открывается после клика: иначе тот же клик закроет его как клик мимо окна
function drvSendToggle(id){const n=find(id)?.n;if(!n)return;const m=drvSend(n)?"device":"console";setTimeout(()=>cvModeSet(id,m),0)}
function drvSendKey(id,e){if(e.key===" "||e.key==="Enter"){e.preventDefault();drvSendToggle(id)}}
// «Отправлять настройки устройству» — одна строка слева над блоками: переключатель и что он сейчас значит. Раньше переключатель
// стоял справа под вкладками, а ниже была отдельная заметка о замках со ссылкой «Включить…» — два места об одном.
// Строка есть, только если на вкладке есть настройки самой камеры (блок с замком); на «Подключении» и «Доступе» её нет.
// У камеры RTSP переключателя нет: консоль не меняет настройки такой камеры
function csModeLine(n,tabId){
  if(!["vid","ptz","io","det","rec"].includes(tabId))return"";
  const rtsp=camRtsp(n);
  if(rtsp)return tabId==="vid"?`<div class="cs-mode">${lu("lock",14)}<span>${i18n("Консоль показывает параметры потоков так, как их сообщила камера. У камеры RTSP их меняют в веб-интерфейсе камеры.")}</span></div>`:"";
  const dev=tabId==="vid"||[...drvGroups(n,tabId).values()].some(flds=>flds.some(([,p])=>p["x-dev"]));
  if(!dev)return"";
  const ips=ipsrvOwnerNode(n);
  // Система не объявила streamsMode (ни у камеры, ни у регистратора): режима нет — строки режима нет, поля решает схема
  if(!camSmHas(n)&&!(ips&&camSmHas(ips)))return"";
  if(ips){const on=drvSend(n),late=ipsSendOn(ips)&&!on;
    // Признак включён в черновике регистратора: камера получит его от сервера, когда консоль применит план регистратора
    return`<div class="cs-mode cs-mode-inh ${on?"on":""}">${on?"":lu("lock",13)}<span class="cs-mode-t"><b>${i18n("Отправлять настройки устройству")}</b>: ${i18n(on||late?"включено":"выключено")} ${i18n("у регистратора")} <button type="button" class="lk" ${onEv("click",["pick",`${ips.id}`])}>${escHtml(locName(ips))}</button>. ${on?i18n("Консоль передаёт в камеру параметры потоков и изображения."):late?i18n("Камера получит этот признак, когда консоль применит изменения регистратора."):i18n("Блоки с замком содержат настройки самой камеры. Консоль показывает их так, как их сообщил регистратор, и не меняет их.")} ${i18n("Переключатель находится в окне регистратора и действует на все его камеры.")}</span></div>`}
  const on=drvSend(n),t=i18n("Включено: консоль передаёт в камеру параметры потоков и изображения. Выключено: консоль показывает настройки так, как их сообщила камера, и не меняет их.");
  const sw=`<span class="cs-send" data-tip="${escHtml(t)}" ${onEv("click",["drvSendToggle",`${n.id}`])}><span class="sw ${on?"on":""}" role="switch" tabindex="0" aria-checked="${on}" aria-label="${i18n("Отправлять настройки устройству")}" ${onEv("keydown",["drvSendKey",`${n.id}`,onEv.event])}></span><b>${i18n("Отправлять настройки устройству")}</b></span>`;
  const txt=on?i18n("Консоль передаёт в камеру параметры потоков и изображения."):`${lu("lock",13)} ${i18n("Блоки с замком содержат настройки самой камеры. Консоль показывает их так, как их сообщила камера, и не меняет их.")}`;
  return`<div class="cs-mode cs-mode-sw ${on?"on":""}">${sw}<span class="cs-mode-t">${txt}</span></div>`;
}
// Что консоль запишет в камеру при включении: потоки и настройки самой камеры (x-dev) на «Видео» — как их показывает карточка сейчас
function cvSendPreview(n){
  const c=cvCfgOf(n),out=camStreams(n).map((s,i)=>{const p=c.streams[s.id]||{},res=(cvStreamRes(n,s,i)||"—").replace(/x/g,"×"),fps=cvStreamFps(n,s,i);
    return`<b>${escHtml(s.name)}</b>: ${escHtml(`${s.codec||p.codec||"—"}, ${res}, ${fps?`${fps} ${i18n("к/с")}`:"—"}, ${p.brc==="cbr"?i18n("постоянный"):i18n("переменный, до")} ${cvKbpsText(p.kbps)}`)}`});
  drvGroups(n,"vid").forEach((flds,g)=>{const d=flds.filter(([,p])=>p["x-dev"]);
    if(d.length)out.push(`<b>${escHtml(i18n(g))}</b>: ${escHtml(d.map(([f,p])=>`${propLabel(p,f)} ${sfText(p,drvVal(n,f,p))}`).join(", "))}`)});
  return out;
}
// ── Камера: правки всех вкладок — в одном плане ──
// Ни один блок камеры не пишет сразу: «Добавить в план» оставляет правку в черновике карточки, подвал «Не применено»
// считает правки всех вкладок, «Применить» отправляет их вместе: «Сервер записи» и потоки — отдельными запросами до
// операции (camCallOf), остальное — шагами одной операции.
// Параметры драйвера — свойства схемы объекта (drvSchema): их строки плана — строки базовой формы (key "xprops"), шаги patch.
// ЗАГЛУШКА: кодек и битрейт потоков (cvCfg) живут только в этой странице
// (запрос api/requests/2026-11-08-174207Z-mockup-camera-video-streams-tours-request.md). Туры — свойство tours камеры (строка
// плана в schemaDiffX):
// их строки плана помечены stub, «Применить» оставляет значения, «Сбросить» возвращает значения до плана
const camPlanBase=new Map();   // uid камеры → {cv: cvCfg потоков до плана}
function camPlanTouch(n,part){
  const b=camPlanBase.get(n.id)||{};
  if(part==="cv"&&!b.cv)b.cv=cardClone({v:cvCfgOf(n).streams}).v;
  camPlanBase.set(n.id,b);
}
const CV_KEY_RU={codec:"Кодек",profile:"Профиль кодека",brc:"Режим битрейта",kbps:"Битрейт",quality:"Качество",gop:"Опорный кадр каждые",smart:"Умный кодек",dprof:"Профиль потока камеры",sid:"Поток камеры",on:"Поток включён",live:"В просмотре",url:"Адрес RTSP"};
function cvValText(k,v){
  if(k==="dprof"&&!v)return i18n("выбирает драйвер");
  if(k==="url")return v||i18n("адрес камеры");
  if(v===undefined||v===null||v==="")return"—";
  if(k==="live")return i18n(v?"да":"нет");
  if(k==="on"||k==="smart")return i18n(v?"включён":"выключен");
  if(k==="brc")return i18n(v==="cbr"?"постоянный":"переменный");
  if(k==="kbps")return cvKbpsText(v);
  if(k==="quality")return i18n((CV_QUALITY.find(([x])=>x===String(v))||[,String(v)])[1]);
  if(k==="gop")return`${v} ${i18n("кадров")}`;
  return String(v);
}
function cvSrvKey(f){return Object.keys(CV_SRV).find(k=>CV_SRV[k]===f)}
function camStreamText(s,keys){return keys.map(k=>k==="res"?(s.res||"—").replace("x","×"):k==="fps"?`${s.fps??"—"} ${i18n("к/с")}`:k==="name"?`«${s.name}»`
  :cvValText(cvSrvKey(k),s[k]===undefined?CV_SRV_DEF[k]:cvFromSrv(cvSrvKey(k),s[k]))).join(", ")}   // поля нет — значение по умолчанию
function camStreamKeyRu(k){return k==="rtspUrl"?i18n("адрес RTSP"):i18n(k==="res"?"разрешение":k==="fps"?"к/с":k==="name"?"имя":CV_KEY_RU[cvSrvKey(k)]).toLowerCase()}
// Потоки камеры в плане: строка на поток — разрешение и к/с одним PATCH потока, новый поток — POST /units, удалённый — DELETE
function camStreamsDiff(live,snap,out){
  const was=new Map((snap.streams||[]).map(x=>[x.id,x])),now=live.streams||[];
  now.forEach(x=>{
    const w=was.get(x.id);
    if(!w){const ks=["res","fps",...Object.values(CV_SRV)].filter(k=>x[k]!=null&&x[k]!=="");
      if(x._new)out.push({node:live,streamAdd:x,label:`${i18n("Добавить")}: ${i18n("поток")} «${x.name}»`,fromT:"—",toT:i18n("консоль добавит")+(ks.length?`: ${camStreamText(x,ks)}`:"")});return}
    if(!x.uid)return;
    const keys=["name","res","fps",...Object.values(CV_SRV)].filter(k=>JSON.stringify(cvSrvNorm(k,x[k]))!==JSON.stringify(cvSrvNorm(k,w[k])));if(!keys.length)return;
    // Снятое поле (профиль потока камеры «выбирает драйвер») — null: правка слиянием снимает его на сервере
    const props=Object.fromEntries(keys.filter(k=>k!=="name").map(k=>[k,x[k]===undefined?null:x[k]]));
    out.push({node:live,streamSet:{uid:x.uid,props,...(keys.includes("name")?{name:x.name}:{})},label:`«${w.name}»: ${keys.map(camStreamKeyRu).join(", ")}`,fromT:camStreamText(w,keys),toT:camStreamText(x,keys)});
  });
  const ids=new Set(now.map(x=>x.id));
  (snap.streams||[]).forEach(w=>{if(!ids.has(w.id)&&w.uid)out.push({node:live,streamDel:w,label:`${i18n("Удалить")}: ${i18n("поток")} «${w.name}»`,fromT:"—",toT:i18n("будет удалён")})});
}
// Строки плана, которые «Применить» отправляет отдельными запросами, а не шагами операции. «Сервер записи» в /operations нет.
// Потоки: шаг createUnit потока сервер отклоняет BUSY всегда, patch и delete потока — когда шаг по камере стоит позже в той же
// операции (хуки потока проверяют блокировку камеры без своей операции) — запрос api/requests/2026-11-10-103516Z-mockup-stream-steps-in-operations-request.md
// Заметка под таблицей плана: строки камеры — отдельные запросы до операции
function camPlanNote(n,d){return d.some(camCallOf)?`<p class="sub" data-plan-rt>${i18n("«Сервер записи» и потоки консоль запишет отдельными запросами до операции. «Отменить» после применения их не вернёт.")}</p>`:""}
function camCallOf(r){return r.key==="recordingTarget"||!!(r.streamSet||r.streamAdd||r.streamDel)}
function camCallRun(n,r){
  if(r.key==="recordingTarget")return API.put(`/units/${n.id}/recording-target`,{serverId:r.to?.serverId||null,copies:r.to?.copies||[]}).then(u=>{hwApplyUnit(u);treeMatchCache.clear();searchMatchCache.clear();renderTreeSoon()});
  if(r.streamSet){const{uid,props,name}=r.streamSet,body={...(Object.keys(props).length?{properties:props}:{}),...(name!=null?{name}:{})};
    // Обмен номерами потоков (streamingId) поднимает версию второго потока: версии потоков камеры перечитываются,
    // иначе следующий шаг плана по второму потоку уйдёт с прежним If-Match и получит 412
    return API.patch(`/units/${uid}`,body,hwVer.get(uid)).then(u=>{if(u?.version!=null)hwVer.set(uid,u.version);if("streamingId" in props)return hwStreamsGet(n.id)})}
  if(r.streamAdd){
    const x=r.streamAdd,props=Object.fromEntries(["res","fps",...Object.values(CV_SRV)].filter(k=>x[k]!=null&&x[k]!=="").map(k=>[k,x[k]]));
    return unitsCreate([{kind:kindToCreate("stream",nodeKind(n)),parentId:n.id,name:x.name,properties:props}]).then(([u])=>{
      const c=cvCfg.get(n.id),sid=u&&streamRec(u).id;if(c&&sid&&c.streams[x.id]){c.streams[sid]=c.streams[x.id];delete c.streams[x.id]}});
  }
  if(r.streamDel){const uid=r.streamDel.uid;return API.del(`/units/${uid}`,hwVer.get(uid)).then(()=>hwVer.delete(uid))}
  return Promise.resolve();
}
// Строки плана из заглушек камеры: кодек и битрейт потоков
function camPlanRows(n,out){
  if(isSchemaNode(n)||n.type!=="camera"&&!handOf(n,"ipsrv"))return;
  const b=camPlanBase.get(n.id);
  // Сброс и загрузка с устройства: строка-метка действия — первой в плане. «Отправлять настройки устройству» — строка
  // свойства streamsMode (schemaDiffX), шаг patch
  if(b?.act)out.unshift({node:n,stub:"act",label:i18n(b.act==="reset"?"Сбросить к умолчаниям модели":"Загрузить настройки с устройства"),fromT:"—",
    toT:i18n(b.act==="reset"?"консоль запишет значения в камеру":"консоль возьмёт значения камеры")});
  if(b?.cv){
    const cur=cvCfgOf(n).streams,names=new Map(camStreams(n).map(x=>[x.id,x.name]));
    const fromSrv=new Set((n.streams||[]).map(x=>x.id));   // объект потока: поля, которые сервер принимает, идут строкой PATCH потока (camStreamsDiff)
    Object.entries(cur).forEach(([sid,o])=>{const w=b.cv[sid];if(!w||!names.has(sid))return;   // новый поток — строка «Добавить: поток»
      Object.keys(CV_KEY_RU).forEach(k=>{if(fromSrv.has(sid)&&cvSrvOk(CV_SRV[k]))return;if(JSON.stringify(o[k])!==JSON.stringify(w[k]))out.push({node:n,stub:"cv",label:`«${names.get(sid)}»: ${i18n(CV_KEY_RU[k])}`,fromT:cvValText(k,w[k]),toT:cvValText(k,o[k])})})});
  }
}
// «Применить»: заглушки остаются как есть, база плана забывается
function camPlanCommit(id){
  // После применённого сброса камера сообщает то, что консоль в неё записала (заглушка camDevStub; сервер без полей профиля vms.camera/1 1.6)
  const n=find(id)?.n;if(n&&camPlanBase.get(id)?.act==="reset")camDevRep.set(id,{cv:cardClone({v:cvCfgOf(n).streams}).v,drv:{}});
  camPlanBase.delete(id);
}
// «Сбросить» и уход с черновиком: заглушки — к значениям до плана, открытые блоки камеры закрываются
function camPlanRestore(id){
  const n=find(id)?.n,b=camPlanBase.get(id);
  if(n&&b?.cv){const cur=cvCfgOf(n).streams;Object.keys(b.cv).forEach(sid=>{cur[sid]=b.cv[sid]})}
  if(cvCalib?.id===id)cvCalib=null;
  ttErrs.delete(id);
  camPlanBase.delete(id);cvSnap.delete(id);
}
// ── Камера: сброс к умолчаниям и загрузка настроек с устройства ──
// Axxon One: кнопка Reset в карточке устройства → «Reset parameters to default values» или «Download configuration from device» → Apply.
// Здесь — два пункта меню «Ещё» карточки камеры (то же меню открывает правая кнопка на строке дерева). Пункт спрашивает сервер
// (команды камеры defaults и readConfig, контракт 0.10.0: обе только читают) и открывает окно «Параметр — Сейчас — Станет»;
// «Добавить в план» меняет значения в черновике карточки, строки попадают в общий план, «Применить» отправляет их вместе
// с другими правками камеры (разрешение, к/с, кодек и битрейт — PATCH потока), «Сбросить» в подвале возвращает всё.
// Кодек, битрейт и опорный кадр потока сообщают обе команды, параметры драйвера (x-dev) — readConfig в result.properties
// (профиль vms.camera/1 1.6). Умолчания параметров драйвера — default в схеме объекта.
// ЗАГЛУШКА только у сервера с профилем vms.camera/1 до 1.6: полей нет в ответе — их строит страница (строка окна «заглушка»)
const CAM_DEF_CV=[{kbps:4096,gop:25},{kbps:512,gop:50}];
const CAM_CV_KEYS=["codec","profile","brc","kbps","quality","gop"];
const CAM_ACT_CMD={reset:"defaults",load:"readConfig"};
function camModelText(n){return[camConnVal(n,"Производитель",n.vendor||""),camConnVal(n,"Модель",n.model||"")].filter(Boolean).join(" ")}
// Команду камеры объявил вид и её можно дать (runUnitAction)
function camCmdOn(n,id){return can("runUnitAction")&&(KINDS.get(nodeKind(n))?.actions||[]).some(a=>a.id===id&&!a.ruleOnly)}
function camResetWhy(n){
  if(camRtsp(n))return"У камеры RTSP настройки задают на самой камере";
  // Сброс сам включает признак, но у камеры регистратора переключатель — у регистратора
  const ips=handCam(n)&&ipsrvOwnerNode(n);
  if(ips&&!drvSend(n))return ipsSendOn(ips)?"«Отправлять настройки устройству» включено в черновике регистратора. Камера получит признак, когда консоль применит изменения регистратора":"«Отправлять настройки устройству» выключено у регистратора. Включить его в окне регистратора";
  if(!camCmdOn(n,"defaults"))return"Система не сообщает значения модели по умолчанию";
  if(!camConnVal(n,"Модель",n.model||""))return"Модель камеры не задана: консоль не знает значений по умолчанию";
  if(hasNoSignal(n)||n.enabled===false)return"Камера без связи";
  return"";
}
function camLoadWhy(n){
  if(camRtsp(n))return"У камеры RTSP настройки задают на самой камере";
  if(!camCmdOn(n,"readConfig"))return"Система не умеет читать настройки с устройства";
  if(hasNoSignal(n)||n.enabled===false)return"Камера без связи";
  const ips=handCam(n)&&ipsrvOwnerNode(n);
  if(ips&&!drvSend(n)&&ipsSendOn(ips))return"«Отправлять настройки устройству» включено в черновике регистратора. Камера получит признак, когда консоль применит изменения регистратора";
  if(!drvSend(n))return"Консоль уже показывает настройки камеры: «Отправлять настройки устройству» выключено";
  return"";
}
// Параметры драйвера, которые камера хранит у себя (x-dev) и которые можно изменить. Сброс сам включает
// «Отправлять настройки устройству», поэтому «только для чтения» — по схеме в режиме "console", а не по режиму сейчас
function camDevFields(n){
  const k=KINDS.get(nodeKind(n))?.schema,c=k?drvSolve(k,{...drvVals(n),streamsMode:"console"}).properties||{}:{};
  return drvParams(n,drvSchema(n)).filter(([f,p])=>p["x-dev"]&&!(drvSend(n)||!(f in c)?p.readOnly:c[f].readOnly));
}
// Строка ответа сервера (result.streams) для потока карточки: по uid, у камеры без объектов потоков — по streamId
function camSrvRow(s,rows){return(rows||[]).find(x=>s.uid?x.uid===s.uid:x.streamId===s.id)}
function camSrvStreams(n,rows){
  const out={};
  camStreams(n).forEach(s=>{const r=camSrvRow(s,rows);if(r)out[s.id]={res:r.res,fps:r.fps}});
  return out;
}
// Кодек, битрейт и опорный кадр из ответа сервера — в полях окна потоков (CV_SRV). Поля нет — undefined: сервер его не сообщил.
// Поле, которое поток на сервере не принимает (cvSrvOk, профиль vms.stream/1 до 1.2), окно не берёт: план его не отправит
function camSrvCv(n,rows){
  const out={};
  camStreams(n).forEach(s=>{const r=camSrvRow(s,rows);if(!r)return;const cv={};
    CAM_CV_KEYS.forEach(k=>{const f=CV_SRV[k];if(r[f]!==undefined&&(!s.uid||cvSrvOk(f)))cv[k]=cvFromSrv(k,r[f])});
    if(Object.keys(cv).length)out[s.id]=cv});
  return out;
}
// Сервер не сообщил кодек потока (профиль до 1.6): поток берёт значения страницы, его строки окна — заглушка
function camCvFill(n,t,stub){camStreams(n).forEach((s,i)=>{if(!t.cv[s.id]){t.cv[s.id]=stub(s,i);t.cvStub[s.id]=true}})}
function camResetTarget(n,fromSrv){
  const out={streams:camSrvStreams(n,fromSrv?.streams),cv:camSrvCv(n,fromSrv?.streams),cvStub:{},drv:{},drvStub:false};
  camCvFill(n,out,(s,i)=>{const d=CAM_DEF_CV[Math.min(i,1)];return{codec:"H.264",profile:i?"Main":"High",brc:"vbr",kbps:d.kbps,quality:"5",gop:d.gop}});
  camDevFields(n).forEach(([f,p])=>{if("default"in p)out.drv[f]=p.default});
  return out;
}
// Что камера сообщила: потоки — result.streams, параметры драйвера — result.properties (только x-dev, которые можно изменить).
// ЗАГЛУШКА для сервера без этих полей: страница один раз берёт значения консоли и меняет часть — так выглядит камера,
// которую перенастроили в её веб-интерфейсе (режим и битрейт основного потока, один параметр драйвера)
const camDevRep=new Map();
function camDevStub(n){
  if(!camDevRep.has(n.id)){
    const c=cvCfgOf(n),rep={cv:{},drv:{}};
    camStreams(n).forEach((s,i)=>{const p=c.streams[s.id]||{};rep.cv[s.id]=i?{...p}:{...p,brc:"cbr",kbps:Math.max(256,Math.round((p.kbps||2048)*0.75/128)*128)}});
    const e=camDevFields(n).find(([,p])=>Array.isArray(p.enum)&&p.enum.length>1);
    if(e){const[f,p]=e;rep.drv[f]=p.enum.find(v=>v!==drvVal(n,f,p))}
    camDevRep.set(n.id,rep);
  }
  return camDevRep.get(n.id);
}
function camDevReported(n,fromSrv){
  const out={streams:camSrvStreams(n,fromSrv?.streams),cv:camSrvCv(n,fromSrv?.streams),cvStub:{},drv:{},drvStub:false};
  camCvFill(n,out,s=>({...(camDevStub(n).cv[s.id]||{})}));
  const told=fromSrv?.properties;
  if(told&&typeof told==="object")camDevFields(n).forEach(([f])=>{if(told[f]!==undefined)out.drv[f]=told[f]});
  else{out.drv={...camDevStub(n).drv};out.drvStub=true}
  return out;
}
function camStreamPut(n,sid,k,v){const o=(n.streams||[]).find(x=>x.id===sid);if(o)o[k]=v;else n[k]=v}
// Строки окна: что изменится; set() меняет значение в черновике карточки
function camTargetRows(n,t){
  const c=cvCfgOf(n),rows=[];
  camStreams(n).forEach((s,i)=>{
    const ts=t.streams[s.id],cur={res:cvStreamRes(n,s,i),fps:cvStreamFps(n,s,i)};
    if(ts)["res","fps"].forEach(k=>{if(ts[k]!=null&&String(ts[k])!==String(cur[k]??""))
      rows.push({label:`«${s.name}»: ${i18n(k==="res"?"разрешение":"к/с")}`,fromT:camStreamText(cur,[k]),toT:camStreamText(ts,[k]),set:()=>camStreamPut(n,s.id,k,ts[k])})});
    const tc=t.cv[s.id],cc=c.streams[s.id]||{};
    if(tc)CAM_CV_KEYS.forEach(k=>{if(tc[k]!==undefined&&JSON.stringify(tc[k])!==JSON.stringify(cc[k]))
      rows.push({stub:!!t.cvStub?.[s.id],label:`«${s.name}»: ${i18n(CV_KEY_RU[k])}`,fromT:cvValText(k,cc[k]),toT:cvValText(k,tc[k]),set:()=>{camPlanTouch(n,"cv");cvParamPut(n,s.id,k,tc[k])}})});
  });
  const props=new Map(camDevFields(n));
  // Параметры драйвера — правка черновика карточки (шаг patch при «Применить»). При загрузке значения сообщает камера
  // (result.properties); у сервера без этого поля их строит страница — строка окна заглушка. Умолчания сброса — из схемы
  Object.entries(t.drv).forEach(([f,v])=>{const p=props.get(f);if(!p||JSON.stringify(drvVal(n,f,p))===JSON.stringify(v))return;
    rows.push({stub:!!t.drvStub,label:`${i18n(drvGroupOf(p))}: ${propLabel(p,f)}`,fromT:drvValText(p,drvVal(n,f,p)),toT:drvValText(p,v),
      set:()=>{(n.xprops||(n.xprops={}))[f]=v;if(JSON.stringify(v)===JSON.stringify(drvSrvVal(n,f,p)))delete n.xprops[f]}})});
  return rows;
}
function camResetOpen(id){camActOpen(id,"reset")}
function camLoadOpen(id){camActOpen(id,"load")}
// Ответ сервера, по которому открыто окно: «Добавить в план» берёт значения из него, а не спрашивает заново
let camActLast=null;
function camActLastSet(v){return camActLast=v}
async function camActOpen(id,act){
  const n=find(id)?.n;if(!n||!handCam(n))return;
  const reset=act==="reset",why=reset?camResetWhy(n):camLoadWhy(n);if(why){toast(why);return}
  if([...csEdit].some(k=>k.startsWith(id+":"))){toast("Закончить правку блоков карточки: нажать «Добавить в план» или «Отменить»");return}
  let fromSrv;
  // Ответ — операция (долгая команда): консоль ждёт её итог, значений у операции нет
  try{const r=await API.post(`/units/${id}/actions/${CAM_ACT_CMD[act]}`,{idempotencyKey:opKey(),params:{}});fromSrv=isOpReply(r)?(await opSettle(r),{}):r?.result||{}}
  catch(e){toast(`${i18n(reset?"Сбросить к умолчаниям":"Загрузить настройки с устройства")}: ${problemText(e,n)}`);return}
  // Пока сервер отвечал, могли открыть другой объект, начать правку блока или потерять связь: проверить заново
  const n2=find(id)?.n;if(sel!==id||!n2)return;
  const why2=reset?camResetWhy(n2):camLoadWhy(n2);if(why2){toast(why2);return}
  if([...csEdit].some(k=>k.startsWith(id+":"))){toast("Закончить правку блоков карточки: нажать «Добавить в план» или «Отменить»");return}
  camActLast={id,act,srv:fromSrv};
  const rows=camTargetRows(n2,reset?camResetTarget(n2,fromSrv):camDevReported(n2,fromSrv)),modeOff=reset&&!drvSend(n2);
  const all=modeOff?[{label:i18n("Отправлять настройки устройству"),fromT:i18n("выключено"),toT:i18n("включено")},...rows]:rows;
  const intro=reset?`<p>${i18n("Консоль заменит настройки камеры значениями по умолчанию для модели")} «${escHtml(camModelText(n2))}». ${i18n("Затем консоль запишет эти значения в камеру.")}</p>`
    :`<p>${i18n("Камера сообщила свои настройки. Консоль заменит ими свои значения. Камера не изменится.")}</p>`;
  const tbl=all.length?`<table class="bk-table cam-act-tbl"><thead><tr><th>#</th><th>${i18n("Параметр")}</th><th>${i18n(reset?"Сейчас":"В консоли")}</th><th>${i18n(reset?"Станет":"На камере")}</th></tr></thead><tbody>${
      all.map((r,i)=>`<tr${r.stub?" data-cam-act-stub-row":""}><td class="bk-num">${i+1}</td><td>${escHtml(r.label)}</td><td class="bk-note">${escHtml(r.fromT)}</td><td><b>${escHtml(r.toT)}</b></td></tr>`).join("")}</tbody></table>`
    :`<div class="nt" data-cam-act-same>${lu("check",14)} ${i18n(reset?"Настройки камеры уже совпадают со значениями модели по умолчанию.":"Настройки в консоли и на камере совпадают.")}</div>`;
  const notes=(modeOff?`<div class="nt" data-cam-act-mode>${lu("triangle-alert",14)} ${i18n("Консоль включит «Отправлять настройки устройству»: иначе консоль не запишет значения в камеру.")}</div>`:"")
    +(reset&&all.length?`<div class="nt bk-warn">${lu("triangle-alert",14)} ${i18n("После сброса камера может перезапустить потоки. Тогда видео и запись прервутся на несколько секунд.")}</div>`:"")
    +`<p class="sub" style="margin:10px 0 0">${i18n("Не изменятся: имя, адрес, учётные данные, архив, детекторы, папки и права.")}</p>`
    +(all.length?`<p class="sub" style="margin:6px 0 0">${i18n(reset?"Консоль изменит камеру, только когда вы нажмёте «Применить» в плане карточки.":"Консоль заменит значения, только когда вы нажмёте «Применить» в плане карточки.")}</p>`:"")
    +(all.some(r=>r.stub)?`<p class="sub" data-cam-act-stub style="margin:6px 0 0">${i18n(reset?"Заглушка: система не сообщает умолчания кодека и битрейта. Их строит страница."
      :"Заглушка: система не сообщает кодек, битрейт или параметры драйвера с камеры. Их строит страница.")}</p>`:"");
  const title=`${i18n(reset?"Сбросить к умолчаниям":"Загрузить настройки с устройства")}: «${escHtml(locName(n2))}»`;
  const foot=all.length?`<button type="button" class="btn" ${onEv("click",["closeBulkModal"])}>${i18n("Отменить")}</button><button type="button" class="btn pri" data-cam-act-ok ${onEv("click",["camActAdd",`${id}`,act])}>${i18n("Добавить в план")} (${all.length})</button>`
    :`<button type="button" class="btn" ${onEv("click",["closeBulkModal"])}>${i18n("Закрыть")}</button>`;
  openBulkModal(title,intro+tbl+notes,foot,"bbox-wide");
}
function camActAdd(id,act){
  const n=find(id)?.n;closeBulkModal();if(!n||camActLast?.id!==id||camActLast.act!==act)return;
  const reset=act==="reset",fromSrv=camActLast.srv,rows=camTargetRows(n,reset?camResetTarget(n,fromSrv):camDevReported(n,fromSrv));
  camActLast=null;
  // Сброс пишет значения в камеру: нужен режим «Отправлять настройки устройству». У камеры регистратора режим ставит
  // сервер по регистратору (профиль vms.camera/1 1.12), поэтому консоль просит включить его у регистратора
  const ips=handCam(n)&&ipsrvOwnerNode(n);
  if(reset&&!drvSend(n)&&ips){toast(`${i18n("Чтобы сбросить камеру к умолчаниям, включить «Отправлять настройки устройству» у регистратора")} «${locName(ips)}». ${i18n("Затем применить изменения.")}`);return}
  if(reset&&!drvSend(n))streamsModeWrite(n,"console");
  rows.forEach(r=>r.set());
  const b=camPlanBase.get(n.id)||{};b.act=act;camPlanBase.set(n.id,b);
  setD(true);mainSeen.html=null;gear();
  toast(reset?"Консоль добавила сброс в план карточки. Чтобы записать значения в камеру, нажать «Показать план» внизу карточки":"Консоль добавила загрузку в план карточки. Чтобы заменить значения, нажать «Показать план» внизу карточки");
}
// «Омыватель и дворник» (параметры washWiper101…104, пробел A11): под полями — подсказка блока, предупреждение, когда
// камера не получит команды, и пресеты 101–104, которых ещё нет
// Переключатель «Отправлять настройки устройству» стоит над блоками вкладки, где есть настройки самой камеры; нет его здесь —
// открывается вкладка «Общие»
function washToSend(id){
  const sw=document.querySelector("#main .cs-send .sw");
  if(sw){sw.scrollIntoView({block:"center",behavior:"smooth"});sw.focus({preventScroll:true});return}
  // Камера регистратора: переключатель у регистратора, строка режима на вкладке говорит об этом
  document.querySelector("#main .cs-mode")?.scrollIntoView({block:"center",behavior:"smooth"})
}
function washAfterHtml(n,flds){
  const have=new Set(presetRows(n).map(p=>p.n)),cmds=flds.map(([f])=>[Number(f.replace(/\D/g,"")),drvVal(n,f,{})]).filter(([,c])=>c);
  const miss=cmds.filter(([no])=>!have.has(no));
  return`<p class="sub">${i18n("Камера выполняет команду HTTP-CGI, когда переходит в пресет с этим номером.")}</p>`
    +(drvSend(n)?"":`<p class="nt">${lu("triangle-alert",14)}<span>${i18n("Включить «Отправлять настройки устройству» вверху вкладки. Иначе камера не получит команды.")} <button type="button" class="lk" ${onEv("click",["washToSend",`${n.id}`])}>${i18n("Перейти к переключателю")}</button></span></p>`)
    +miss.map(([no])=>`<p class="nt">${lu("triangle-alert",14)}<span>${i18n("Пресета {n} нет. Сохранить пресет {n}, иначе команда не выполнится.").replace(/\{n\}/g,no)}</span></p>`).join("");
}
// ── Периферия камеры ──────────────────────────────────────────────────────
// Списком, как вкладка Peripherals у Genetec и Setup у Avigilon: всё сразу
// видно, включают и выключают пачкой, а в дерево отдают, когда нужна
// групповая правка. Отметка в списке своя и живёт, пока открыта камера.
let periphSel={owner:null,ids:new Set(),f:{},more:new Set()};
// Встроенное хранилище камеры — тоже периферия; строка ведёт на его вкладку «Репликация»
function periphItems(n){if(handCam(n)&&tab==="io"&&edgeOn())edgeLoadOwn(n);return(n.devices||[]).filter(d=>!handOf(d,"det"))}
function periphIds(n){
  if(periphSel.owner!==n.id)periphSel={owner:n.id,ids:new Set(),f:{},more:new Set()};
  // Отмечены только видимые строки: фильтр скрыл строку — отметка с неё снята, действие её не коснётся
  const items=periphShown(n);
  [...periphSel.ids].forEach(id=>{if(!items.some(d=>d.id===id))periphSel.ids.delete(id)});
  return periphSel.ids;
}
// Фильтр над списком — стандартный блок .bk-scope: «Показать» → «все» → типы и состояние, итог «Показано N из M»
const PF_DIMS=[["type","типы",d=>markTypeLabel(d.type)],["state","состояние",d=>periphStateWord(d),i18n]];
function periphFilt(n){if(periphSel.owner!==n.id)periphIds(n);return periphSel.f}
function periphShown(n){const f=periphSel.owner===n.id?periphSel.f:{};return periphItems(n).filter(d=>facetHit(PF_DIMS,d,f))}
function periphTypes(items){return[...new Set(items.map(d=>d.type))].sort((a,b)=>markTypeRank(a)-markTypeRank(b))}
function periphStateHtml(d){
  if(nodeOffByField(d))return`<span class="pf-st off">${i18n("выключен")}</span>`;
  if(d.online===false)return`<span class="pf-st bad">${i18n("нет сигнала")}</span>`;
  return`<span class="pf-st ok">${i18n("работает")}</span>`;
}
function periphCardHtml(n){
  const items=periphItems(n);
  if(!items.length)return card("Периферия",`<p class="sub">${i18n("У камеры нет датчиков, реле, микрофонов, динамиков и встроенного хранилища.")}</p>`);
  const f=periphFilt(n),shown=periphShown(n),ids=periphIds(n),on=Object.values(f).some(Boolean);
  const facets=facetRowsHtml(PF_DIMS,items,f,"periphFacet",periphSel.more,"periphFacetMore");
  const said=PF_DIMS.filter(([d])=>f[d]).map(([d,,,lab])=>lab?lab(f[d]):f[d]).join(" · ");
  const scope=facets||on?`<div class="bk-sum bk-scope pf-scope"><div class="bk-scope-h"><span class="bk-scope-l">${i18n("Показать")}</span><button type="button" data-fk="all" class="stchip ${on?"":"on"}" ${onEv("click",["periphFacetClear",`${n.id}`])}><span class="stchip-lab">${i18n("все")}</span><span class="stchip-cnt">${items.length}</span></button>${facets?`<span class="sub bk-scope-or" data-fk="or">${i18n("или уточните")}:</span>`:""}</div>${facets}${on?`<div class="bk-scope-sum on" data-fk="sum">${i18n("Показано")} <b>${shown.length} ${i18n("из")} ${items.length}</b>: ${escHtml(said)}</div>`:""}</div>`:"";
  const k=ids.size,allOn=!!shown.length&&k===shown.length;
  const bar=k?`<span class="sub">${i18n("Выбрано:")} <b>${k}</b></span>
      <button class="btn s" ${onEv("click",["periphBulkEnable",`${n.id}`,true])}>${i18n("Включить")}</button>
      <button class="btn s" ${onEv("click",["periphBulkEnable",`${n.id}`,false])}>${i18n("Выключить")}</button>
      <button class="btn s" ${onEv("click",["periphToTree",`${n.id}`])}>${i18n("Отметить в дереве")}</button>
      <button class="lk lk-act" ${onEv("click",["periphClear",`${n.id}`])}>${i18n("Снять")}</button>`
    :`<span class="sub">${i18n("Отметить строки, чтобы включить или выключить сразу несколько объектов.")}</span>`;
  const rows=shown.map(d=>{
    const on=d.enabled!==false,chk=ids.has(d.id);
    return`<tr class="${chk?"pf-on":""}">
      <td class="pf-c"><input type="checkbox" ${chk?"checked":""} ${onEv("change",["periphToggle",`${n.id}`,`${d.id}`])} aria-label="${escHtml(locName(d))}"></td>
      <td><button type="button" class="pf-nm" ${handOf(d,"storage")&&edgeOn()?onEv("click",["edgeOpen",`${d.id}`]):onEv("click",["pick",`${d.id}`])}>${ic(d.type)}<span>${escHtml(locName(d))}</span></button></td>
      <td class="sub">${escHtml(i18n(LB[d.type]||d.type))}</td>
      <td>${periphStateHtml(d)}${handOf(d,"storage")&&!nodeOffByField(d)&&edgePeriphText(d)?` <span class="sub">· ${escHtml(edgePeriphText(d))}</span>`:""}</td>
      <td class="pf-c"${pfa(d,"enabled")}>${canWrite(d,"enabled")?`<div class="sw ${on?"on":""}" role="switch" aria-checked="${on}" data-tip="${on?i18n("Выключить"):i18n("Включить")}" ${onEv("click",["periphEnable",`${d.id}`])}></div>`:""}</td></tr>`;
  }).join("");
  return card("Периферия",`${scope}
    <div class="pf-bar">${bar}</div>
    <table class="pf-tbl"><tr><th class="pf-c"><input type="checkbox" ${allOn?"checked":""} ${shown.length?"":"disabled"} ${onEv("change",["periphAll",`${n.id}`,onEv.checked])} aria-label="${i18n(on?"Выбрать все показанные":"Выбрать все")}"></th><th>${i18n("Имя")}</th><th>${i18n("Тип")}</th><th>${i18n("Состояние")}</th><th class="pf-c"${shown.length&&new Set(shown.map(nodeKind)).size===1?pfa(shown[0],"enabled"):shown.length&&shown.every(d=>nodeFieldOff(d,"enabled"))?` data-prof-off hidden`:""}>${i18n("Вкл.")}</th></tr>${rows}</table>
    <p class="sub" style="margin-top:8px">${i18n("Флажок камеры в дереве не отмечает её периферию. Чтобы изменить её вместе с периферией других камер, нажать «Отметить в дереве».")}</p>`,
    `<span class="sub" style="font-weight:400">${items.length}</span>`);
}
// Сводка на первой вкладке: сколько чего, а сам список — во вкладке «Периферия».
function periphSummaryHtml(n){
  const items=periphItems(n);if(!items.length)return"";
  const parts=periphTypes(items).map(t=>`${markTypeLabel(t)} ${items.filter(d=>d.type===t).length}`).join(" · ");
  const off=items.filter(d=>d.enabled===false).length;
  return card("Периферия",`<div class="it" ${onEv("click",["goTab","io"])}><span>${ic(items[0].type)}</span><span>${escHtml(parts)}<small>${off?`${i18n("выключено:")} ${off} · `:""}${i18n("открыть список →")}</small></span></div>`);
}
function periphCam(id){const f=find(id);return f?f.n:null}
function periphToggle(cid,id){const n=periphCam(cid);if(!n)return;const ids=periphIds(n);ids.has(id)?ids.delete(id):ids.add(id);gear()}
function periphAll(cid,on){const n=periphCam(cid);if(!n)return;const ids=periphIds(n);ids.clear();if(on)periphShown(n).forEach(d=>ids.add(d.id));gear()}
function periphClear(cid){periphAll(cid,false)}
// Чип фильтра: paintMain сам двигает чипы .bk-scope плавно (bulkScopeSnap / bulkScopeFlip)
function periphFacet(d,v){const f=periphSel.f;if(f[d]===v)delete f[d];else f[d]=v;gear()}
function periphFacetClear(cid){const n=periphCam(cid);if(!n)return;periphFilt(n);periphSel.f={};gear()}
function periphFacetMore(d){periphSel.more.add(d);gear()}
function periphEnable(id){
  const f=find(id);if(!f||!canWrite(f.n,"enabled"))return;
  f.n.enabled=f.n.enabled===false;
  setD(true);applyFiltersFromState();
}
function periphBulkEnable(cid,on){
  const n=periphCam(cid);if(!n)return;
  const list=periphItems(n).filter(d=>periphIds(n).has(d.id)&&canWrite(d,"enabled"));
  list.forEach(d=>d.enabled=on);
  setD(true);
  toast(`${on?i18n("Включено:"):i18n("Выключено:")} ${list.length}`);
  applyFiltersFromState();
}
function periphToTree(cid){
  const n=periphCam(cid);if(!n)return;
  const list=periphItems(n).filter(d=>periphIds(n).has(d.id)&&canMultiPick(d));
  if(!list.length){toast("Консоль не отмечает эти объекты в дереве");return}
  selModeSet(true);treeSel.clear();
  list.forEach(d=>{treeSel.add(d.id,null);expandTo(d.id)});
  open.add(n.id);
  treeAnchorSet(list[0].id);
  afterSelChange(list[0].id,null);
}

// ── Вкладка «Доступ» в карточке камеры («Оборудование») ──
// Обратный вопрос: кто видит эту камеру и почему. Считается по действующим
// ролям каждого пользователя.
// Галочка «Только те, кто видит»: состояние вкладки, ядро его не читает
let accCamOnly=true;
function accCamOnlySet(on){accCamOnly=on;gear()}
function accCamAccessHtml(n){
  accData();accGroupCache.clear();accObjGroupCache.clear();accObjCache.clear();
  const dom=deviceDomain(n.id);
  if(!dom)return`<div class="nt">${i18n("Камера не в домене. Консоль не вычисляет права на неё")}</div>`;
  if(accCamWait())return`<div class="nt">${i18n("Консоль загружает права пользователей…")}</div>`;
  // Права не загрузились: счёт по пустому снимку дал бы «0 из 0»
  if(!accFullOk&&(accDown||accDenied))return`<div class="nt">${i18n(accDenied?"Нет права на просмотр прав пользователей. Консоль не считает, кто видит камеру.":"Права пользователей сейчас недоступны. Консоль не считает, кто видит камеру.")}</div>`;
  const rows=accUsers().map(u=>({u,e:accEff(u,n.id,dom)}));
  const visRows=rows.filter(x=>accUserActive(x.u)&&accVisible("cam",x.e.lv));
  const items=(accCamOnly?visRows:rows).sort((a,b)=>accRank("cam",b.e.lv)-accRank("cam",a.e.lv)||a.u.login.localeCompare(b.u.login));
  window._accCam=items;
  const gs=accObjGroups(n.id,dom);
  const roleRows=accRoles().map(r=>({r,x:accRoleCam(r,n.id,dom)}));
  return`<div class="nt">${i18n("Папки камеры:")} ${gs.map(id=>`<button type="button" class="lk" ${onEv("click",["goApp","acc"],["accGo",`grp:${id}`,"rights"])}>${escHtml(accGroupName(id))}</button>`).join(", ")}. ${i18n("Видят")} <b>${visRows.length}</b> ${i18n("из")} ${rows.length} ${plural(rows.length,"пользователя|пользователей|пользователей")}</div>
    ${card("Кто видит камеру",`<div class="acc-bar" style="margin-bottom:8px"><label class="acc-chk"><input type="checkbox" ${accCamOnly?"checked":""} ${onEv("change",["accCamOnlySet",onEv.checked])}> ${i18n("Только те, кто видит")}</label></div>
      ${items.length?`<table class="acc-tbl"><tr><th>${i18n("Пользователь")}</th><th>${i18n("Доступ")}</th><th>${i18n("Откуда")}</th><th></th></tr>${items.map((x,i)=>`<tr class="${accUserActive(x.u)?"":"off"}"><td><button type="button" class="lk" ${onEv("click",["goApp","acc"],["accGo",`user:${x.u.id}`,"access"])}>${escHtml(x.u.login)}</button> <span class="sub">${escHtml(x.u.name)}</span>${accUserActive(x.u)?"":` ${accUserStateHtml(x.u)}`}</td>
        <td><span class="acc-lv ${accVisible("cam",x.e.lv)?"":"no"}">${accLv("cam",x.e.lv)}</span></td><td class="sub">${x.e.best?`${i18n("роль")} «${escHtml(x.e.best.r.n)}»: `:""}${accSrcText(x.e.best)}</td>
        <td><button type="button" class="ch-act" ${onEv("click",["accCamWhy",onEv.el,i])}>${i18n("Почему так")}</button></td></tr>`).join("")}</table>`:`<p class="sub">${i18n("Камеру не видит никто")}</p>`}`)}
    ${card("По ролям",`<table class="acc-tbl"><tr><th>${i18n("Роль")}</th><th>${i18n("Доступ")}</th><th>${i18n("Откуда")}</th></tr>${roleRows.map(({r,x})=>`<tr><td><button type="button" class="lk" ${onEv("click",["goApp","acc"],["accRevealDomain",`${dom}`],["accGo",`role:${r.id}`,`${x.src.k==="obj"?"objects":x.src.k==="grp"?"groups":x.src.k==="def"?"defs":"global"}`])}>${escHtml(r.n)}</button></td><td><span class="acc-lv ${accVisible("cam",x.lv)?"":"no"}">${accLv("cam",x.lv)}</span></td><td class="sub">${accSrcText({r,...x})}</td></tr>`).join("")}</table>`)}`;
}
function accCamWhy(el,i){
  const x=(window._accCam||[])[i];if(!x)return;
  const w=accEffWhyHtml(x.e,"cam");
  accMenuOpen(el,`<div class="acc-why"><b>${escHtml(x.u.login)}</b><ul>${w.lines||`<li>${i18n(accUserActive(x.u)?"нет действующих ролей":"учётная запись не действует")}</li>`}</ul>${w.lines?w.foot:""}</div>`);
}
// Правила ONVIF Profile M, которые камера умеет, а детектора по ним ещё нет: карточка говорит, где их включить (проход за человека, 2026-12-10)
function camPmNote(n,dets){
  const pm=(n.detectorOptions||[]).filter(o=>o.profileM&&!dets.some(d=>d.template===o.template));
  return pm.length?`<p class="sub">${i18n("Камера умеет правила ONVIF Profile M")}: ${pm.map(o=>`«${escHtml(o.name)}»`).join(", ")}. ${i18n("Чтобы включить правило, нажать «Детектор».")}</p>`:"";
}
// Поиск в списке детекторов находит и поддетекторы: имена видов, которые у детектора можно создать, и виды готовых
// поддетекторов. Что строка и так показывает (имя, вид детектора, имена поддетекторов), — camDetBase
function camDetBase(d){
  const sb=dwHasSubs(d)?dwSubUnits(d):[];
  return[detTitle(d),i18n(d.kind||DET_TYPES[0]),...sb.map(s=>s.name),...sb.map(dwSubLite).map(s=>s.kind?i18n(DW_SUBN[s.kind]||s.kind):"").filter(Boolean)];
}
// Виды поддетекторов идут в поиск, только когда запрос не совпал ни с одной строкой camDetBase; текст списка — и то, и другое
function camDetSubKinds(d){return dwHasSubs(d)?dwSubCreatable(d).map(x=>i18n(x[1])):[]}
// Строку нашли только по виду поддетектора, которого ещё нет: подсказка называет подходящие виды и говорит, где их создают
function camDetSubHint(d,key){
  const q=(listQ[key]||"").trim();if(!q||!dwHasSubs(d)||matchesText(q,...camDetBase(d)))return"";
  const hit=dwSubCreatable(d).filter(x=>matchesText(q,i18n(x[1]))).map(x=>i18n("«{вид}»").replace("{вид}",escHtml(i18n(x[1]))));
  return hit.length?`<small data-cam-sub-hint>${i18n(hit.length>1?"Поддетекторы {вид} создают в этом детекторе: вкладка «Поддетекторы».":"Поддетектор {вид} создают в этом детекторе: вкладка «Поддетекторы».").replace("{вид}",hit.join(", "))}</small>`:"";
}
function camDetectorsHtml(n){
  const dets=camDetectors(n);
  const addBtn=`<button type="button" class="btn s" ${onEv("click",["detCreateOpen",`${n.id}`])}>${lu("plus")}${i18n("Детектор")}</button>`;
  if(!dets.length)return card("Детекторы камеры",
    `<p class='sub'>${i18n("У камеры нет детекторов")}</p>${camPmNote(n,dets)}
     <p class="sub">${i18n("Детектор работает на сервере, который записывает видео, или на камере, если камера это умеет. События детектора можно использовать в")} <button class="lk" ${onEv("click",["goApp","rules"])}>${i18n("Автоматизации")}</button>. <button type="button" class="lk lk-act" ${onEv("click",["ruleFromDevice",`${n.id}`])}>${i18n("Создать правило по событию…")}</button></p>`,addBtn);
  return listCard({
    key:"det:"+n.id,
    title:"Детекторы камеры",
    items:dets,
    text:d=>{const b=camDetBase(d),q=(listQ["det:"+n.id]||"").trim();return q&&!matchesText(q,...b)?[...b,...camDetSubKinds(d)]:b},
    row:d=>{const sb=dwHasSubs(d)?dwSubUnits(d).map(dwSubLite):[];return`<div class="it" ${onEv("click",["detFromCam",d.id])}><span>${ic("det")}</span><span>${escHtml(detTitle(d))}<small>${escHtml(detKindText(d,n))} · ${i18n(d.builtin?"встроенный":"серверный")}${nodeFieldOff(d,"zone")?"":` · ${escHtml(detZoneText(d))}`}${sb.length?` · ${sb.length} ${i18n(plural(sb.length,"поддетектор|поддетектора|поддетекторов"))}`:""}</small>${camDetSubHint(d,"det:"+n.id)}</span>${pendingDelHas(d.id)?`<span class="bd off">${i18n("удаляется")}</span>`:`${bdg(d)}<button type="button" class="btn s det-row-del" ${onEv("click",onEv.stop,["deleteDetector",`${n.id}`,`${d.id}`])}>${i18n("Удалить")}…</button>`}</div>`
      +(sb.length?`<div class="dw-csub">${sb.map((s,i)=>`<button type="button" class="dw-csub-r" ${onEv("click",["dwSubPick",d.id,s.id,1])}><i class="dw-tdot" style="background:${DW_SUBC[i%DW_SUBC.length]}"></i><span>${escHtml(s.name)}</span><small>${escHtml(s.kind?i18n(DW_SUBN[s.kind]||s.kind):"")}${s.on?"":` · ${i18n("выкл")}`}</small></button>`).join("")}</div>`:"")},
    ph:"Имя или тип детектора…",
    unit:"детектор|детектора|детекторов",
    head:addBtn,
    note:camPmNote(n,dets)
  });
}
// ── Карточка камеры: повтор чтения лицензий (Tag-n-Track) ──
function licRetry(){licLoad().then(()=>paint());paint()}
// ── Карточка камеры: «Кадр» в плеере — выгрузка кадра ──
// «Кадр»: в архиве — кадр записи на моменте, в живом — живой кадр
function vwFrameExp(id){expFromCam(id,lv?.id===id&&lv.pb?"frame":"live")}
// ── Карточка камеры: вкладки панели плеера на «Просмотре» ──
// Закладка «Просмотр»: одна камера, старт и стоп рукой. Выбор потока и сети не хранится
// Вкладка «Просмотр»: один проигрыватель для живого и архива. Шкала — сразу под видео, щелчок по шкале — архив,
// «Смотреть живое» — назад. События, отметки, удержания и реле — вкладками в панели (VW_LAYOUT: "a" — под шкалой,
// "b" — справа от видео). Разметка постоянна, данные пишет viewFill — как раньше
const VW_LAYOUT="a";
let vwTab="ev";
function vwTabSet(k){
  vwTab=k;
  document.querySelectorAll("#main [data-vw-tab]").forEach(b=>b.setAttribute("aria-selected",String(b.dataset.vwTab===k)));
  document.querySelectorAll("#main [data-vw-pane]").forEach(p=>p.hidden=p.dataset.vwPane!==k);
}
function vwMarkGo(){vwTabSet("marks");const i=document.querySelector("#main [data-mark-note]");if(i){i.focus();i.closest(".vw-pane")?.scrollIntoView({block:"nearest",behavior:"smooth"})}}
// ── Карточка камеры: поле разрешения потока ──
function resInput(opts,cur,on){
  return opts?.length?`<select ${onEv("change",on)}>${[...new Set(["",cur||"",...opts])].map(o=>`<option value="${escHtml(o)}" ${o===(cur||"")?"selected":""}>${escHtml(o||"—")}</option>`).join("")}</select>`
    :`<input value="${escHtml(cur||"")}" placeholder="1920x1080" ${onEv("change",on)}>`;
}
// ── Карточка камеры: размещение и тревоги; удаление потока ──
function placeCardHtml(n){
  return card("Размещение и тревоги",`<label class="sub">${i18n("Метки серверов: где работает")}</label>${chipsHtml(refLabels,n.labels,"listToggle",`${n.id}`,"labels")}
    <label class="sub" style="display:block;margin-top:10px">${i18n("Что считать тревогой")}</label>${chipsHtml(refEvents,n.alarmKinds,"listToggle",`${n.id}`,"alarmKinds")}`);
}
function streamDel(id,sid){
  const n=find(id)?.n,s=camStreams(n).find(x=>x.id===sid);if(!s)return;
  // Новый поток ещё не создан на сервере: он просто уходит из черновика
  if(s._new){n.streams=n.streams.filter(x=>x.id!==sid);setD(true);gear();return}
  const key=`camstream:${id}/${sid}`;
  if(pendingDelHas(key)){toast("Консоль удалит поток после отсчёта. Чтобы отменить, нажать «Отменить» в уведомлении");return}
  // Удаление: подтверждение, затем отсчёт с «Отменить»; после отсчёта поток уходит из черновика карточки, и «Применить» удалит
  // его (camCallRun). До «Применить» поток вернут «Отменить» в блоке и «Сбросить»
  askConfirm("Удалить поток?",`<ul class="bk-del"><li>${i18n("Консоль удалит поток")} «${escHtml(s.name)}» ${i18n("после «Применить»")}</li><li>${i18n("Камера и основной поток останутся")}</li><li>${i18n("До «Применить» поток вернут «Отменить» в блоке и «Сбросить» внизу")}</li></ul>`,"",i18n("Удалить"),()=>scheduleDelete([key],{label:`${i18n("Поток")} «${s.name}»`,cancel:paint,commit:()=>{
    const n2=find(id)?.n;if(!n2||!(n2.streams||[]).some(x=>x.id===sid)){paint();return}
    if(!camCardOpenFor(id)){toast(`${i18n("Консоль не удалила поток")} «${s.name}». ${i18n("Карточка камеры закрыта. Чтобы удалить, открыть камеру и удалить снова")}`);paint();return}
    n2.streams=n2.streams.filter(x=>x.id!==sid);setD(true);paint();
    toast(`${i18n("Консоль удалит поток")} «${s.name}» ${i18n("после «Применить»")}. ${i18n("До «Применить» поток вернут «Отменить» в блоке и «Сбросить» внизу")}`);
  }}),{html:true,typeCount:1});
}
// ── Карточка камеры: порядок и подписи типов периферии ──
// Порядок и подписи типов в карточке «Периферия».
const MARK_TYPE_ORDER=["camera","ipsrv","channel","relay","sensor","mic","spk","eventsrc","storage"];
const MARK_TYPE_RU={camera:"Камеры",ipsrv:"IP-серверы",channel:"Каналы",relay:"Реле",sensor:"Датчики",mic:"Микрофоны",spk:"Динамики",eventsrc:"Источники событий",storage:"Встроенные хранилища"};
function markTypeLabel(t){return i18n(MARK_TYPE_RU[t]||LB[t]||t)}
function markTypeRank(t){const i=MARK_TYPE_ORDER.indexOf(t);return i<0?99:i}
// ── Регистрация карточки (cardRegister, js/data-kinds.js) ──
cardRegister("vms.camera/1",{screen:"camera",tabs:camTabs,form:camForm,base:camFormBase,text:{diff:camText},
  check:{begin:camCheckBegin,err:camCheckErr,end:camCheckEnd},
  plan:{rows:camPlanRows,commit:camPlanCommit,restore:camPlanRestore,leave:camLeave,callOf:camCallOf,callRun:camCallRun,note:camPlanNote,streams:camStreamsDiff,dirty:cvDirty,sendOff:camSendOff},
  ops:{osd:{canGet:otCanGet,max:otMax,server:otServer,norm:otNorm,wire:otWire,schema:otSchema,copyText:otCopyText,of:otOf}},
  acts:{ctx:camCtx},frame:{sync:edSync,stop:cvStop},drv:{after:camDrvAfter},has:{ptz:ptzHas}});
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({accCamOnlySet,accCamWhy,camActAdd,camKey,camLoadOpen,camMainEdge,camMainPeriph,camResetOpen,camSwEnabled,
  camSwSend,camTimeOpen,cvDirDown,cvEditCancel,cvEditDone,cvEditStart,cvHoldDown,cvJoyKey,cvKnobDown,cvName,cvPend,
  cvPresetGo,cvPresetNew,cvPresetOverwrite,cvPtzFoldSet,cvSideTabKey,cvSideTabSet,cvSpeedSet,cvStepAdd,cvStepDel,
  cvStepMove,cvStepSet,cvStreamKey,cvStreamSet,cvStubSet,cvTourClose,cvTourDel,cvTourIdleSet,cvTourMore,cvTourNew,
  cvTourOpen,cvTourResume,cvTourSave,cvTourSetF,cvTourToggle,cvTourTrial,cvVidDown,drvSendKey,drvSendToggle,fcDown,
  fcKey,fcMode,fcNumSet,fcReset,fcStreamPick,licRetry,otClear,otColorKey,otCopy,otDbl,otDel,otDown,otInlEnd,otInlKey,
  otKey,otSel,otSet,otShot,otTool,otView,periphAll,periphBulkEnable,periphClear,periphEnable,periphFacet,
  periphFacetClear,periphFacetMore,periphToggle,periphToTree,pmCancel,pmClear,pmCtx,pmDbl,pmDel,pmDown,pmKey,pmMode,
  pmOptGo,pmSave,pmSel,pmShot,pmTool,pmView,presetDel,presetName,ptzCancel,ptzConnect,ptzEdit,ptzSet,ptzSetV,ptzTest,
  ptzToTours,streamDel,ttCalibClose,ttCalibOpen,ttCalibSave,ttOvAdd,ttOvClick,ttOvDel,ttOvKey,ttPadKey,ttPtDel,ttPtGo,
  ttPtPick,ttPtRetake,ttPtzDown,ttSet,ttTestSet,vwFrameExp,vwMarkGo,vwTabSet,washToSend});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,dirty,dirtySet,domainFilterSet,i18n,ic,LB,locName,lu,onEv,onFn,onListen,onReg,open,searchMatchCache,sel,
  sysSet,tab,tabSet,treeAnchorSet,treeMatchCache,treeSel,uiLang} from "../js/boot.js";
import {API,can,canWrite,cardRegister,domains,handCam,handOf,hwApplyUnit,hwStreamsGet,hwVer,isOpReply,isSchemaNode,
  kindProps,KINDS,kindToCreate,nodeKind,nodeProps,opSettle,propLabel,sfText,streamRec,unitAction,unitsAll,
  unitsCreate} from "../js/data-kinds.js";
import {hwEnsure,KIND_PROFILES,kindFieldOff,nodeFieldOff,pfa,pfw,problemText,profileVer,profileVerCmp,unitProps,
  xpropsEnsure} from "../js/schema-forms.js";
import {accDenied,accDown,camArchs,deviceDomain,isRecording,licenses,licErr,licLoad,licLoaded,licReady,
  nodeDomainId} from "../js/system-model.js";
import {cameraTreeServer,DET_TYPES,find,ipsrvOwnerNode,refEvents,refLabels} from "../js/automation-server.js";
import {cardBase,cardClone,cardDiff,cardDraft,cardFldOrig,cardFootRefresh,draftFor} from "../js/drafts.js";
import {enabledToggleHtml,hasNoSignal,toggleNodeEnabled} from "../js/net-poll.js";
import {applyFiltersFromState,askConfirm,escHtml,goApp,matchesText,renderDomainMenu,setD,
  toast} from "../js/nav-toasts.js";
import {fld,fldRo,mainSeen,pick,renderTreeSoon} from "../js/tree.js";
import {canMultiPick} from "../js/tree-rows.js";
import {expandTo} from "../js/tree-nav.js";
import {renameWhy,tctxItem} from "../js/tree-menu.js";
import {bdg,card} from "../js/export-template.js";
import {dwSubLite} from "../js/tree-slices.js";
import {gear} from "../js/card-tabs.js";
import {plural} from "../js/pager.js";
import {listCard,listQ,nodeOffByField,periphStateWord} from "../js/tables.js";
import {camConnHtml,camConnVal,camRtsp,cardNoAddr,csChanged,csDirtyList,csDl,csEdit,csEditBtns,csEditOn,csEditSet,
  csGeoHtml,csHead,csIdentDrvFields,csIdentDrvRows,csLockHtml,csSwSnap,csSwTouchKid,csTabWrap,csWrap,devDraftDrop,
  deviceFoldersCardHtml,drvChanged,drvConds,drvEditCancel,drvEveryProps,drvGroupDev,drvGroupOf,drvGroups,drvOn,
  drvParams,drvSchema,drvSecsHtml,drvSend,drvSnap,drvSolve,drvSrvVal,drvVal,drvVals,drvValText,ipsCamConnHtml,
  ipsModeSet,ipsSendOn,micTypeFieldHtml,streamsModeWrite,tctxWhy} from "../js/devices.js";
import {camDetectors,detKindText,detTitle} from "../js/folders.js";
import {detZoneText,DW_SUBC,DW_SUBN,DW_X,DW_Y,dwArcDomain,dwHasSubs,dwP,dwSceneSvg,dwSubCreatable,dwSubUnits,dwXY,
  facetHit,facetRowsHtml} from "../js/detectors.js";
import {camStreams,cvCfg,cvSrvOk,expFromCam,liveActsHtml,liveEl,liveFrameHtml,liveStreamSet,lv,recTargetCardHtml,
  vwCtlHtml,vwH} from "../js/video.js";
import {allNodes,camCardOpenFor,colorFull,fontOpts,PTZ_DRV_GROUP,WASH_DRV_GROUP} from "../js/camera-frame.js";
import {chipsHtml,formBase} from "../js/server-props.js";
import {ruleUsesFor,selHtml} from "../js/rules.js";
import {accCamWait,accData,accEff,accEffWhyHtml,accFlash,accFullOk,accGroupCache,accGroupName,accLv,accMenuOpen,
  accObjCache,accObjGroupCache,accObjGroups,accRank,accRoleCam,accRoles,accSrcText,accSw,accUserActive,accUsers,
  accUserStateHtml,accVisible} from "../js/access-roles.js";
import {optVal,settingHighlightSet,SETTINGS} from "../js/access-groups.js";
import {camArchsCardHtml,camRecRulesHtml,edgeLoadOwn,edgeOn,edgePeriphText,edgeStorage,edgeStorageCardHtml,recEdge,
  recMicHtml,rwCardsHtml} from "../js/storage.js";
import {deviceIdentifierValue,isRtspVendor} from "../js/device-add.js";
import {paint} from "../js/paint.js";
import {afterSelChange,navMark,selModeSet} from "../js/shell.js";
import {closeBulkModal,openBulkModal} from "../js/bulk-ops.js";
import {cp,cpCanCopy,openCopyDialog,opKey,pendingDelHas,renderCopyDialog,scheduleDelete} from "../js/queue.js";
export {accCamAccessHtml,accCamOnly,accCamOnlySet,accCamWhy,CAM_ACT_CMD,CAM_CV_KEYS,CAM_DEF_CV,camActAdd,camActLast,
  camActLastSet,camActOpen,camCallOf,camCallRun,camCell,camCheckBegin,camCheckEnd,camCheckErr,camCmdOn,camCtx,
  camCvFill,camDetBase,camDetectorsHtml,camDetSubHint,camDetSubKinds,camDevFields,camDevRep,camDevReported,camDevStub,
  camDrvAfter,camForm,camFormBase,camGenLayout,camIdentSw,camIdentSwPut,camKey,camKidsAsked,camKidsLoad,camLeave,
  camLoadOpen,camLoadWhy,camMainDev,camMainEdge,camMainPeriph,camModelText,camPlanBase,camPlanCommit,camPlanNote,
  camPlanRestore,camPlanRows,camPlanTouch,camPm,camPmNote,camPtzHtml,camResetOpen,camResetTarget,camResetWhy,
  camSendOff,camSmHas,camSrvCv,camSrvRow,camSrvStreams,camStreamKeyRu,camStreamPut,camStreamsDiff,camStreamText,
  camSwEnabled,camSwSend,camTabs,camTargetRows,camText,camTimeHtml,camTimeOpen,camVideoHtml,camViewHtml,csModeLine,
  csSwTouch,CV_CODECS,CV_DIRS,CV_KEY_RU,CV_KEYS,CV_PROFILES,CV_QUALITY,CV_SIM,CV_SRV,CV_SRV_DEF,CV_TOUR_KEYS,CV_ZKEYS,
  cvCalib,cvCfgOf,cvDefOf,cvDirDown,cvDirty,cvDur,cvEditCancel,cvEditDone,cvEditStart,cvFromSrv,cvHoldDown,cvHoldEl,
  cvHoldWatch,cvJoyKey,cvKbpsText,cvKnob,cvKnobDown,cvKnobMove,cvLeaseEnd,cvModeSet,cvMove,cvMp,cvName,cvOnVidHtml,
  cvOnVidWheel,cvParamPut,cvPend,cvPresetFlash,cvPresetGo,cvPresetLabel,cvPresetListHtml,cvPresetNew,
  cvPresetOverwrite,cvPresetsHtml,cvPtzFold,cvPtzFoldSet,cvPtzHtml,cvPut,cvRestore,cvRun,cvSay,cvScrollAt,
  cvSendPreview,cvSidBusy,cvSidePaint,cvSideTab,cvSideTabKey,cvSideTabSet,cvSideTabsHtml,cvSidHtml,cvSimDraw,
  cvSimForget,cvSimGo,cvSimHtml,cvSimLast,cvSimOf,cvSimPos,cvSimPre,cvSimPreOf,cvSimRemember,cvSimSnap,cvSimStep,
  cvSimTest,cvSimTick,cvSimWrap,cvSnap,cvSnapOf,cvSpeed,cvSpeedSet,cvSrvKey,cvSrvNorm,cvStepAdd,cvStepDel,cvStepMove,
  cvStepSet,cvStepsMax,cvStop,cvStreamColHtml,cvStreamFps,cvStreamKey,cvStreamPickHtml,cvStreamRes,cvStreamsCardHtml,
  cvStreamSet,cvStubSet,cvTE,cvTestT,cvToSrv,cvTourClamp,cvTourClose,cvTourCycle,cvTourDel,cvTourEdit,
  cvTourEditorHtml,cvTourEditSnap,cvTourEditStart,cvTourFromWire,cvTourHalt,cvTourIdleHtml,cvTourIdleSet,cvTourLim,
  cvTourManual,cvTourMore,cvTourNew,cvTourOfRun,cvTourOnScreen,cvTourOpen,cvTourOvHtml,cvTourOvSync,cvTourOvText,
  cvTourPaintRun,cvTourProblems,cvTourResume,cvTourRunText,cvTourSave,cvToursCommit,cvToursCount,cvToursDiffText,
  cvTourSetF,cvToursHtml,cvToursMax,cvToursOf,cvToursOn,cvToursRo,cvToursSchema,cvToursServer,cvToursSplit,cvToursSrc,
  cvTourStart,cvTourState,cvTourSumText,cvToursWire,cvTourTick,cvTourToggle,cvTourTrial,cvTourWire,cvValText,cvVid,
  cvVidArrow,cvVidDown,cvVidEnd,cvVidMove,cvWheelT,drvSendKey,drvSendToggle,ED_TRIES,ED_TRY_MS,edBackHtml,edCapHtml,
  edGrab,edKey,edLive,edModeHtml,edModeSet,edShot,edShotPaint,edSync,edTime,edTry,edVid,edWant,fcBodyHtml,fcCircle,
  fcDown,fcFit,fcGeoSvg,fcInscribed,fcKey,fcLim,fcList,fcMode,fcNode,fcNum,fcNumSet,fcOn,fcPaint,fcPut,fcRepaint,
  fcReset,fcRo,fcRoom,fcSchema,fcSecHtml,fcSecHtmlSet,fcSet,fcSrc,fcStream,fcStreamPick,fcStreamSel,fcText,fcWire,
  licRetry,MARK_TYPE_ORDER,MARK_TYPE_RU,markTypeLabel,markTypeRank,ot,OT_COLORS,OT_HEX,OT_KEY_RU,OT_KEYS,OT_NEW_COLOR,
  OT_STYLE_RU,OT_W,otAdd,otBodyHtml,otBox,otCanGet,otChange,otClamp,otClear,otColorKey,otColorName,otCommit,otCopy,
  otCopyText,otCount,otCur,otDbl,otDeco,otDef,otDel,otDiffText,otDown,otEdit,otFits,otFocus,otFont,otFontMax,
  otFormHtml,otFs,otGeoSvg,otHas,otHeight,otHeightOfSize,otHint,otInlEnd,otInlKey,otKey,otMax,otNew,otNode,otNorm,
  otNum,otOf,otPaintGeo,otRepaint,otRo,otSafe,otSchema,otSecHtml,otSel,otSeq,otServer,otSet,otShot,otShotAt,otShots,
  otSize,otSizeOfHeight,otSrc,otStageEl,otStore,otStyles,otSum,otTextMax,otTool,otVal,otView,otWire,periphAll,
  periphBulkEnable,periphCam,periphCardHtml,periphClear,periphEnable,periphFacet,periphFacetClear,periphFacetMore,
  periphFilt,periphIds,periphItems,periphSel,periphShown,periphStateHtml,periphSummaryHtml,periphToggle,periphToTree,
  periphTypes,PF_DIMS,placeCardHtml,PM_C,pmAdd,pmAreas,pmBodyHtml,pmCancel,pmClear,pmCtx,pmCur,pmDbl,pmDel,pmDirty,
  pmDomain,pmDown,pmDrafts,pmEdit,pmFar,pmFocus,pmGeoSvg,pmHint,pmKey,pmLook,pmLookText,pmMaxAreas,pmMaxPts,pmMode,
  pmName,pmNode,pmOptGo,pmPaintGeo,pmPolyClick,pmPolyClose,pmRectEnd,pmRepaint,pmSave,pmSavedOf,pmSchema,pmSecHtml,
  pmSel,pmSending,pmShot,pmStageEl,pmSum,pmTool,pmView,presetDel,presetFree,presetName,presetPut,presetRows,
  presetSave,presetTip,PTZ_DEF,PTZ_PROP_OF,PTZ_PROPS,PTZ_RENEW_MS,PTZ_TTL,ptzCancel,ptzConnect,ptzDevCardHtml,
  ptzDevFrom,ptzDevOf,ptzDevOk,ptzDrvAfterHtml,ptzEdit,ptzEmptyHtml,ptzHas,ptzIrisOn,ptzLive,ptzPortKey,ptzPorts,
  ptzPortText,ptzPortVal,ptzProtoOpts,ptzPut,ptzSchema,ptzSet,ptzSetV,ptzSnap,ptzSrcText,ptzSrvOf,ptzTake,ptzTest,
  ptzTestBtn,ptzTesting,ptzTestWhy,ptzToTours,ptzValText,resInput,streamDel,TT_MIN,TT_MODES,TT_REC,TT_TILT_DEG,
  TT_VIEW_AT,ttAim,ttBodyHtml,ttCalibClose,ttCalibHtml,ttCalibOpen,ttCalibRepaint,ttCalibSave,ttCalibStart,
  ttCandidates,ttCE,ttCheck,ttCommit,ttDeg,ttDotsDraw,ttDrag,ttErrLines,ttErrs,ttErrText,ttFit,ttFromWire,ttLast,
  ttLicHtml,ttLimSync,ttMap,ttOf,ttOvAdd,ttOvAngle,ttOvClick,ttOvDel,ttOverviewHtml,ttOvKey,ttOvStatus,ttOvView,
  ttPadKey,ttPlanText,ttPtDel,ttPtFromWire,ttPtGo,ttPtPick,ttPtRetake,ttPtToWire,ttPtzDown,ttPtzMove,ttPtzUp,ttR4,
  ttReady,ttRepaint,ttSchema,ttSecHtml,ttSet,ttState,ttTestSet,ttThumbAt,ttTick,ttToWire,ttViews,ttWireNow,ttWireText,
  VW_LAYOUT,vwFrameExp,vwMarkGo,vwTab,vwTabSet,washAfterHtml,washToSend};
