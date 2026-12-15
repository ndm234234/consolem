// ── Сработки детектора с сервера (прототип 157: C22) ──
// Один модуль читает журнал для двух вкладок под кадром окна детектора: «Лента сработок» и «Сработки до и после новых
// настроек». Сработка — запись журнала det.triggered с deviceId детектора (deviceMatch=exact). Страницы идут по курсору
// (nextCursor); у каждого детектора свой кэш; новые записи приходят в потоке journal.event (хук в schema-forms.js:
// djLive); поток потерян или стенд сброшен — кэш читается заново (djStreamLost). Консоль сработки не считает: счёт и
// прогноз — по записям сервера. Сцена окна остаётся только фоном кадра: картинки архива у макета нет.
const DJ_HOUR=3600e3;
const DJ_PAGES=8;       // страниц по 200 записей на одно чтение: за час хватает с запасом
const DJ_FEED=14;       // сколько сработок показывает лента
const DJ=new Map();     // uid детектора → {st: idle|load|ok|err|deny, items, from, gen, err, more}
const DJ_REC=new Map(); // uid камеры → {st, from, spans}: куски архива за час, для плитки «Нет записи»
const djMs=e=>e.ms??Date.parse(e.at);
function djOf(id){let s=DJ.get(id);if(!s){s={st:"idle",items:[],from:0,gen:0,err:null,more:false,hid:0};DJ.set(id,s)}return s}
// Окно чтения: час назад, а после «Применить» — ещё и период до него (до часа)
function djFromFor(id){const ap=dw.ap[id];return Math.min(Date.now()-DJ_HOUR,ap?.ms?ap.ms-DJ_HOUR:Infinity)}
function djState(id){
  const s=djOf(id);
  if(s.st==="idle"||(s.st==="ok"&&djFromFor(id)<s.from-1000))djLoad(id);
  return djOf(id).st;
}
async function djLoad(id){
  const s=djOf(id),g=++s.gen,from=djFromFor(id);
  s.st="load";s.err=null;
  if(!can("listJournal")){s.st="deny";return djPaint(id)}
  try{
    const got=[];let cursor,hid=0;
    for(let i=0;i<DJ_PAGES;i++){
      const r=await API.get("/journal",{deviceId:id,deviceMatch:"exact",kind:"det.triggered",from:new Date(from).toISOString(),limit:200,...(cursor?{cursor}:{})});
      if(s.gen!==g)return;
      got.push(...r.items);hid+=r.withheldCount||0;cursor=r.nextCursor;s.more=!!cursor&&i===DJ_PAGES-1;
      if(!cursor)break;
    }
    // Записи потока, пришедшие за время чтения, остаются
    const by=new Map();[...s.items,...got].forEach(e=>by.set(e.id,e));
    s.items=[...by.values()].sort((a,b)=>djMs(b)-djMs(a)||(a.id<b.id?-1:1));
    s.from=from;s.hid=hid;s.st="ok";djTrim(id);
  }catch(e){if(s.gen!==g)return;s.st=e?.status===403?"deny":"err";s.err=e}
  djPaint(id);
  djRecLoad(s.items.slice(0,DJ_FEED));
}
function djRetry(id){const s=djOf(id);s.st="idle";djLoad(id);djPaint(id)}
// Записи старше окна чтения (с запасом 5 минут) вкладкам не нужны: кэш не растёт, пока страница открыта
function djTrim(id){
  const s=djOf(id),from=djFromFor(id)-300e3;
  while(s.items.length&&djMs(s.items[s.items.length-1])<from)s.items.pop();
  if(s.st==="ok")s.from=Math.max(s.from,from);
}
// Запись потока: только сработки известного детектора, уже прочитанного или читаемого
function djLive(e){
  if(!e||e.kind!=="det.triggered"||!DJ.has(e.deviceId))return;
  const s=DJ.get(e.deviceId);
  if(s.st==="idle"||s.st==="deny"||s.items.some(x=>x.id===e.id))return;
  // Новая запись почти всегда последняя: сортировка нужна, только если она пришла не по порядку
  if(!s.items.length||djMs(e)>=djMs(s.items[0]))s.items.unshift(e);else{s.items.push(e);s.items.sort((a,b)=>djMs(b)-djMs(a)||(a.id<b.id?-1:1))}
  djTrim(e.deviceId);
  if(s.st==="ok"){djPaint(e.deviceId);djRecLoad([e])}
}
// Поток потерян, переоткрыт или стенд сброшен: записи могли пройти мимо — читаем заново, что уже было открыто
function djStreamLost(reset){
  DJ.forEach((s,id)=>{if(reset){s.items=[]}s.st="idle";s.more=false});
  DJ_REC.clear();
  const d=dwD?.();if(d&&DJ.has(d.id))djLoad(d.id);
}
function djPaint(id){const d=dwRoot()?dwD():null;if(d&&d.id===id)dwPv(dw.pv||"cmp")}
// ── Выборки для вкладок ──
const djIn=(id,a,b)=>djOf(id).items.filter(e=>{const t=djMs(e);return t>=a&&t<b});
// Лента: последний час, новые первыми
function djFeed(id){return djIn(id,Date.now()-DJ_HOUR,Infinity)}
// Данные вкладки «до и после». Время — секунды эпохи. До «Применить» только «текущие»: период P до сейчас
function djCmp(id){
  const P=dw.per*60,ap=dw.ap[id],now=Date.now()/1000,s=ap?.ms?ap.ms/1000:now;
  const sec=e=>djMs(e)/1000;
  const before=djIn(id,(s-P)*1000,s*1000).map(e=>({...e,ms:djMs(e),at:sec(e)})).sort((a,b)=>a.at-b.at);
  let after=[],el=0,fc=null;
  if(ap?.ms){
    el=Math.min(P,Math.max(0,now-s));
    after=djIn(id,s*1000,(s+P)*1000).map(e=>({...e,ms:djMs(e),at:sec(e)})).sort((a,b)=>a.at-b.at);
    // Прогноз — по записям сервера: число сработок на прошедшее время; сработок не было — прогнозировать нечего
    if(el>=P)fc=after.length;else if(el>=30&&after.length)fc=Math.round(after.length/el*P);
  }
  return{P,ap,A0:s-P,A1:ap?.ms?s:null,before,after,el,fc};
}
// ── Кадр и подписи ──
function djLabel(e){
  const ev=(KINDS.get("camera")?.events||[]).find(x=>x.id===e.fields?.event);
  return ev?.label?.text||e.text||i18n("Детектор сработал");
}
// Кусок сцены окна в момент записи; сцена повторяется каждый час и заменяет картинку архива
function djFrame(e){
  const t=(((djMs(e)-DW_T0)/1000)%DW_T+DW_T)%DW_T;
  let sil="";for(const q of dwScene()){if(q.t0>t)break;if(t>q.t1)continue;const p=dwAt(q,t);if(p)sil+=dwSilSvg(q,p)}
  return`<svg viewBox="0 0 ${DW_X} ${DW_Y}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${dwSceneInner()}${sil}</svg>`;
}
// Куски архива камеры за два часа (запись, которая идёт сейчас, не кончается):  у камеры нет записи на этот момент — плитка «Нет записи»
// Сработка позже чтения, а кусков на её время нет — запись могла начаться потом: куски читаются ещё раз
function djRecLoad(evs){
  const last=new Map();evs.forEach(e=>{if(e.cameraId)last.set(e.cameraId,Math.max(last.get(e.cameraId)||0,djMs(e)))});
  last.forEach((t,c)=>{
    const r=DJ_REC.get(c);if(r&&(r.st==="load"||r.st==="ok"&&(t<=r.at||r.spans.some(([a,b])=>t>=a&&t<=b))))return;
    DJ_REC.set(c,{st:"load",spans:[]});
    const now=Date.now();
    API.get(`/units/${c}/timeline`,{from:new Date(now-2*DJ_HOUR).toISOString(),to:new Date(now+60000).toISOString()}).then(x=>{
      DJ_REC.set(c,{st:"ok",at:now,spans:(x.items||[]).map(s=>[Date.parse(s.start),Date.parse(s.end)>=now-120e3?Infinity:Date.parse(s.end)])});
      const d=dwRoot()?dwD():null;if(d&&DJ.has(d.id))dwPv(dw.pv||"cmp");
    }).catch(()=>DJ_REC.set(c,{st:"err",spans:[]}));
  });
}
// Запись есть, нет или неизвестно (ещё читаем, не прочитали): неизвестное рисуем кадром, ложного «Нет записи» нет
function djHasRec(e){
  const r=DJ_REC.get(e.cameraId);if(!r||r.st!=="ok")return null;
  const t=djMs(e);return r.spans.some(([a,b])=>t>=a&&t<=b);
}
const djClock=ms=>new Date(ms).toLocaleTimeString("ru-RU",{hour12:false});
function djStripHtml(list,max){
  return`<div class="dw-strip">${list.slice(0,max).map(e=>{
    const has=djHasRec(e);
    const th=has===false?`<div class="dw-th dj-norec"><div class="dj-nr">${lu("eye-off",14)}<b>${i18n("Нет записи")}</b></div><span><b>${djClock(djMs(e))}</b>${escHtml(djLabel(e))}</span></div>`
      :`<div class="dw-th">${djFrame(e)}<span><b>${djClock(djMs(e))}</b>${escHtml(djLabel(e))}</span></div>`;
    return th}).join("")}
    ${list.length>max?`<span class="sub dw-more">${i18n("и ещё")} ${list.length-max}</span>`:""}</div>${list.length?`<p class="sub" data-dj-stub>${i18n("Заглушка: картинку кадра рисует консоль. Время и вид сработки — с сервера.")}</p>`:""}`;
}
// Журнал отдал не всё: страниц больше предела или часть записей скрыли права
function djNoteHtml(id){
  const s=djOf(id),t=[s.more?`${i18n("Показаны не все сработки: консоль читает последние")} ${DJ_PAGES*200}.`:"",s.hid?`${i18n("Скрыто правами")}: ${s.hid}.`:""].filter(Boolean).join(" ");
  return t?`<p class="sub" role="status" data-dj-note>${t}</p>`:"";
}
// Состояния чтения вместо вкладки: пусто возвращает "" (вкладка рисует «нет сработок» сама)
function djGateHtml(id){
  const st=djState(id);
  if(st==="ok")return"";
  if(st==="deny")return`<p class="sub" role="status">${i18n("Нет права читать журнал событий. Сработки детектора недоступны.")}</p>`;
  if(st==="err")return`<p class="sub" role="alert">${i18n("Журнал не ответил. Сработки не показаны.")} <button type="button" class="btn sm" ${onEv("click",["djRetry",id])}>${i18n("Повторить")}</button></p>`;
  return`<p class="sub" role="status">${i18n("Загрузка…")}</p>`;
}

// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({djRetry});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {i18n,lu,onEv,onReg} from "./boot.js";
import {API,can,KINDS} from "./data-kinds.js";
import {escHtml} from "./nav-toasts.js";
import {dw,DW_T,DW_T0,DW_X,DW_Y,dwAt,dwD,dwPv,dwRoot,dwScene,dwSceneInner,dwSilSvg} from "./detectors.js";
export {DJ,DJ_FEED,DJ_HOUR,DJ_PAGES,DJ_REC,djClock,djCmp,djFeed,djFrame,djFromFor,djGateHtml,djHasRec,djIn,djLabel,
  djLive,djLoad,djMs,djNoteHtml,djOf,djPaint,djRecLoad,djRetry,djState,djStreamLost,djStripHtml,djTrim};
