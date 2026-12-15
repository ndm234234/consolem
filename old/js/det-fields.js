// ── Поля детектора по схеме: лица и номера, нейросеть, сканирующее окно (прототип 157: C18, CX2, F205) ──
// Окно детектора правит эти поля через свой черновик DFX: значения копируются из объекта, правка меняет копию, «Применить»
// отправляет разницу тем же шагом patch, что остальные настройки окна (dwSteps). Пределы, списки и умолчания — из схемы
// объекта (GET /units/{uid}/schema); умолчание, которого в схеме нет, берёт DFX_DEF (значение из описания поля профиля).
// Какому виду детектора подходит поле — DFX_WHO: ответ владельца 2026-12-14, как в Axxon One.
const DFX={};          // uid детектора → {cur, base}: черновик и значения, от которых он начат
const DFXS={};         // uid детектора → состояние окна: поиск стран, ручной путь, итог проверки файла
const DFX_SRV=new Map();// uid сервера → {state, os, devices, models:{state,items,err}}
// Поля видов аналитики (прототип 158, js/det-kinds.js): какому виду они подходят, говорит таблица DK, а прячет их у чужого вида схема
const DFX_KIND_FIELDS=["maskParts","fireTarget","scanMode","ignoreMonochrome","confirmFrames","analysisSensitivity","poseModel","alarmCount","countTrigger","recognitionThreshold",
  "objectClasses","showObjects","onePerItem","ppeNets","minPersonSize","trackingFps","repeatPauseSec","fightThreshold","distanceSensitivity","soundEvent","noiseShare",
  "queueMax","reportSec","personSizePct","codeType","waterNeural","sceneChecks","sceneHoldSec","keyFramesOnly","lostFrames","gapFrames","minDetections","personAwaySec",
  "colorThreshold","colorOnly","objectColor","sendFaceImages","recordMask","showMask","recordTracks","showTrackLifespan","frameWidth","alarmEndSec","analysisFps","decoder"];
const DFX_PROPS=["liveness","faceAttributes","countries","vehicleAttributes","repeatFilter","processor","scanWindow","neuralNet","neuralFilter",...DFX_KIND_FIELDS];
const DFX_FACE=["faceTV","faceVA","faceVL"];
const dfxAk=d=>DET_KIND_CODE[d.kind]==="other"?d.analyticsKind||"":DET_KIND_CODE[d.kind]==="privacy"?"privacy":"";
const dfxLpr=d=>DET_KIND_CODE[d.kind]==="lpr";
const DFX_WHO={
  liveness:d=>DFX_FACE.includes(dfxAk(d)),
  faceAttributes:d=>DFX_FACE.includes(dfxAk(d)),
  repeatFilter:d=>DFX_FACE.includes(dfxAk(d))||dfxLpr(d),
  countries:d=>dfxLpr(d)||dfxAk(d)==="vehicleRR",
  vehicleAttributes:d=>dfxLpr(d),
  processor:d=>dfxAk(d)==="meta"||dkWants(d,"processor"),
  scanWindow:d=>["neural","pose","neuralCounter"].includes(dfxAk(d))||dkWants(d,"scanWindow"),
  neuralNet:d=>["neural","pose","neuralCounter","stoppedObject"].includes(dfxAk(d))||dkWants(d,"neuralNet"),
  neuralFilter:d=>["tracker","neural","pose"].includes(dfxAk(d))
};
DFX_KIND_FIELDS.forEach(f=>{DFX_WHO[f]=d=>f==="sendFaceImages"?DFX_FACE.includes(dfxAk(d)):dkOn(d)});
// Умолчания, которых нет в схеме: «нет поля» в описании поля профиля vms.detector/1 1.10
const DFX_DEF={"liveness.algorithm":"none","liveness.threshold":30,"faceAttributes.ageGender":false,"faceAttributes.algorithm":"none",
  "repeatFilter.enabled":false,"repeatFilter.similarity":85,"repeatFilter.periodSec":120,vehicleAttributes:false,processor:"cpu",
  "neuralFilter.enabled":false,"neuralFilter.processor":"cpu"};
// Подписи значений, которых схема не называет (у neuralNet.standard они есть в x-enum-labels)
const DFX_LAB={
  "liveness.algorithm":{none:"Нет",photo1:"Фото I",photo2:"Фото I, текстуры I",photo3:"Фото II, текстуры II",complex:"Комплексный"},
  "faceAttributes.algorithm":{none:"Нет",fast:"Быстрое",accurate:"Точное"},
  processor:{cpu:"CPU",gpu:"GPU NVIDIA",npu:"NPU Intel"}
};
const DFX_CLS={person:"человек",car:"машина",truck:"грузовик",bus:"автобус",motorcycle:"мотоцикл",fire:"огонь",smoke:"дым",helmet:"каска"};
const dfxCopy=v=>v===undefined?undefined:JSON.parse(JSON.stringify(v));
const dfxEq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const dfxObj=v=>v&&typeof v==="object"&&!Array.isArray(v);
function dfxSavedOf(d){const m={};DFX_PROPS.forEach(f=>{m[f]=d[f]===null?undefined:dfxCopy(d[f])});return m}
// Значения черновика; нет правок — сохранённые. Поле, которое пользователь не трогал, берёт свежее значение с сервера
function dfxCur(d){
  const e=DFX[d.id];if(!e)return dfxSavedOf(d);
  const s=dfxSavedOf(d);
  DFX_PROPS.forEach(f=>{
    const c=e.cur[f],b=e.base[f],v=s[f];
    if(dfxEq(c,b)){e.cur[f]=v;return}
    // Объект: ключ, который пользователь не трогал, тоже берёт значение сервера — чужая правка другого ключа остаётся
    if(dfxObj(c)&&dfxObj(b)&&dfxObj(v))new Set([...Object.keys(b),...Object.keys(v)]).forEach(k=>{
      if(!dfxEq(c[k],b[k]))return;
      if(v[k]===undefined)delete c[k];else c[k]=dfxCopy(v[k]);
    });
  });
  e.base=s;return e.cur;
}
function dfxEdit(d){if(!DFX[d.id])DFX[d.id]={cur:dfxSavedOf(d),base:dfxSavedOf(d)};else dfxCur(d);return DFX[d.id].cur}
function dfxDrop(id){delete DFX[id];delete DFXS[id]}
const dfxSt=id=>DFXS[id]||(DFXS[id]={q:"",chk:{},manual:{}});
// Поле схемы, которое окно показывает этому детектору: вид подходит, поле есть в схеме объекта и сервер его не прячет
function dfxProp(d,f){
  if(!d||d.builtin||d._dcv||!DFX_WHO[f]?.(d))return null;
  const k=nodeKind(d)||"det",s=detUnitSchema(d),p=(s?.properties||kindProps(k))[f];
  return p&&!p["x-hidden"]&&!kindFieldOff(k,f)?p:null;
}
// Свойство вложенного объекта схемы: «liveness.threshold» → схема порога
function dfxSub(d,path){const[f,k]=path.split(".");const p=dfxProp(d,f);return k?p?.properties?.[k]||null:p}
function dfxDef(d,path){const s=dfxSub(d,path);return s&&s.default!==undefined?s.default:DFX_DEF[path]}
function dfxVal(d,path){
  const[f,k]=path.split("."),c=dfxCur(d)[f];
  const v=k?(dfxObj(c)?c[k]:undefined):c;
  return v===undefined||v===null?dfxDef(d,path):v;
}
function dfxLab(d,path,v){
  const s=dfxSub(d,path),l=s?.["x-enum-labels"]?.[v]?.text;
  if(l)return l;
  const t=DFX_LAB[path]||DFX_LAB[path.split(".")[1]];
  return t?.[v]??String(v);
}
// ── Правка черновика ──
function dfxPut(id,path,v){
  const d=detNodeOf(id);if(!d||dwRoRefuse(id))return false;
  const c=dfxEdit(d),[f,k]=path.split(".");
  if(!k){c[f]=v}else{if(!dfxObj(c[f]))c[f]={};if(v===undefined||v===null)delete c[f][k];else c[f][k]=v;if(!Object.keys(c[f]).length&&f!=="scanWindow")c[f]=undefined}
  return true;
}
function dfxSet(id,path,v){if(dfxPut(id,path,v))gear()}
function dfxSw(id,path){const d=detNodeOf(id);if(d)dfxSet(id,path,!dfxVal(d,path))}
// Число: значение вне границ схемы в черновик не идёт, при уходе из поля консоль ставит ближайшую границу
function dfxNum(id,path,v,el){
  const d=detNodeOf(id),s=d&&dfxSub(d,path);if(!s)return;
  // Поле без умолчания можно очистить: сервер тогда сам выбирает значение (порог драки)
  if(v===""){if(DFX_KIND_FIELDS.includes(path)&&dfxDef(d,path)===undefined&&dfxPut(id,path,undefined))dfxPaint(d);return}
  const n=dkFloat(d,path)?+v:Math.round(+v);if(!Number.isFinite(n)||n<(s.minimum??-Infinity)||n>(s.maximum??Infinity))return;
  if(dfxPut(id,path,n))dfxPaint(d);
}
function dfxFix(id,path,el){
  const d=detNodeOf(id),s=d&&dfxSub(d,path);if(!s)return;
  let n=dkFloat(d,path)?+el.value:Math.round(+el.value);
  if(el.value===""&&DFX_KIND_FIELDS.includes(path)&&dfxDef(d,path)===undefined)return;
  if(el.value===""||!Number.isFinite(n)){const o=dfxVal(d,path);n=o===undefined?(s.minimum??1):o}
  n=Math.min(s.maximum??n,Math.max(s.minimum??n,n));el.value=n;
  // Без перерисовки окна: иначе щелчок, которым ушли из поля, теряется — переключатель под мышью уже другой
  if(dfxPut(id,path,n))dfxPaint(d);
}
// Ввод числа не перерисовывает окно: курсор остаётся в поле, меняются строка состояния и подвал
function dfxPaint(d){
  const st=document.querySelector("[data-dw-st]");if(st)st.innerHTML=dwStateHtml(d);
  cardFootRefresh();dfxHints(d);
}
function dfxSel(id,path,v){const d=detNodeOf(id),s=d&&dfxSub(d,path);if(!s)return;dfxSet(id,path,v==="undefined"?undefined:s.type==="integer"||s.type==="number"?+v:v)}
// ── Разметка полей ──
function dfxSwHtml(id,path,label,on,help,dis,fn){
  return`<div class="dw-f dw-arc-f${dis?" dis":""}" data-dfx="${path}"><label class="dw-swl"><span class="sw ${on?"on":""}${dis?" dis":""}" role="switch" aria-checked="${on}" aria-label="${i18n(label)}"${dis?` aria-disabled="true"`:` ${onEv("click",[fn||"dfxSw",id,path])}`}></span>${i18n(label)}</label>${help?dwHelp(help):""}</div>`;
}
function dfxSelHtml(d,path,label,opts,help){
  const cur=String(dfxVal(d,path));
  return`<div class="dw-f" data-dfx="${path}"><label>${i18n(label)}</label><select ${onEv("change",["dfxSel",`${d.id}`,path,onEv.value])}>${opts.map(([v,t])=>`<option value="${escHtml(String(v))}"${String(v)===cur?" selected":""}>${escHtml(i18n(t))}</option>`).join("")}</select>${help?dwHelp(help):""}</div>`;
}
function dfxNumHtml(d,path,label,unit,help){
  const s=dfxSub(d,path)||{},v=dfxVal(d,path);
  return`<div class="dw-f dw-num" data-dfx="${path}"><label>${i18n(label)}</label><span class="dw-in"><input type="number" min="${s.minimum??""}" max="${s.maximum??""}" step="${dkFloat(d,path)?"any":1}" value="${v??""}" ${onEv("input",["dfxNum",`${d.id}`,path,onEv.value,onEv.el])} ${onEv("change",["dfxFix",`${d.id}`,path,onEv.el])}><span>${i18n(unit)}</span></span>${help?dwHelp(help):""}</div>`;
}
function dfxEnumOpts(d,path){return(dfxSub(d,path)?.enum||[]).map(v=>[v,dfxLab(d,path,v)])}
// ── C18: лица ──
function dfxLiveHtml(d){
  if(!dfxProp(d,"liveness"))return"";
  const none=dfxVal(d,"liveness.algorithm")==="none";
  return dwSec("Живость лица",dfxSelHtml(d,"liveness.algorithm","Алгоритм",dfxEnumOpts(d,"liveness.algorithm"),"Детектор отличает живое лицо от фотографии.")
    +(none?"":dfxNumHtml(d,"liveness.threshold","Порог живости, %","%","Лицо с оценкой не выше порога детектор считает неживым.")),"",` data-dfx-sec="liveness"`);
}
function dfxFaceAttrHtml(d){
  if(!dfxProp(d,"faceAttributes"))return"";
  return dwSec("Атрибуты лица",dfxSwHtml(`${d.id}`,"faceAttributes.ageGender","Возраст и пол",!!dfxVal(d,"faceAttributes.ageGender"),"Сервер сохраняет возраст и пол каждого лица. Средняя ошибка возраста около 5 лет.")
    +dfxSelHtml(d,"faceAttributes.algorithm","Атрибуты",dfxEnumOpts(d,"faceAttributes.algorithm"),"«Быстрое» нагружает сервер меньше, «Точное» ошибается реже."),"",` data-dfx-sec="faceAttributes"`);
}
function dfxRepeatHtml(d){
  if(!dfxProp(d,"repeatFilter"))return"";
  const on=!!dfxVal(d,"repeatFilter.enabled"),plate=dfxLpr(d);
  return dwSec("Фильтр повторов",dfxSwHtml(`${d.id}`,"repeatFilter.enabled","Не повторять событие",on,plate?"Детектор не создаёт новое событие, если тот же номер пришёл снова за этот период.":"Детектор не создаёт новое событие, если то же лицо пришло снова за этот период.")
    +(on?(plate?"":dfxNumHtml(d,"repeatFilter.similarity","Сходство, %","%","Чем выше сходство, тем точнее лицо должно совпасть с прежним, чтобы считаться повтором."))+dfxNumHtml(d,"repeatFilter.periodSec","Период, с","с"):""),"",` data-dfx-sec="repeatFilter"`);
}
// ── C18: номера ──
// Названия стран — из браузера (Intl.DisplayNames): сервер отдаёт только двухбуквенные коды ISO 3166-1
// Список — действующие коды ISO 3166-1 alpha-2 (249); устаревшие коды (DD, VD, YD…) и не страны (EU, EZ, QO…) в него не входят
const DFX_ISO="AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(" ");
let dfxCountryMemo=null;
const DFX_ORD={id:"",set:null};   // порядок списка стран: коды, выбранные на сервере к открытию окна
function dfxCountries(){
  if(dfxCountryMemo)return dfxCountryMemo;
  let dn=null;try{dn=new Intl.DisplayNames([document.documentElement.lang||"ru"],{type:"region"})}catch(e){}
  const out=[];
  if(dn)DFX_ISO.forEach(c=>{let n="";try{n=dn.of(c)}catch(e){}if(n&&n!==c)out.push([c,n])});
  out.sort((x,y)=>x[1].localeCompare(y[1],"ru"));
  return dfxCountryMemo=out;
}
const dfxCName=c=>dfxCountries().find(x=>x[0]===c)?.[1]||c;
function dfxCListHtml(d){
  const id=`${d.id}`,sel=new Set(dfxVal(d,"countries")||[]),q=normText(dfxSt(id).q.trim());
  // Порядок строк не меняется, пока раздел открыт: выбранные на сервере к моменту открытия — первыми, щелчок строки не двигает
  if(DFX_ORD.id!==id){DFX_ORD.id=id;DFX_ORD.set=null}
  if(!DFX_ORD.set)DFX_ORD.set=new Set(DFX[id]?DFX[id].base.countries||[]:dfxSavedOf(d).countries||[]);
  const first=DFX_ORD.set;
  const all=dfxCountries(),codes=[...new Set([...sel,...first])].filter(c=>!all.some(x=>x[0]===c)).map(c=>[c,`${c} — ${i18n("код вне списка ISO")}`]);
  const rows=[...codes,...all].filter(([c,n])=>!q||normText(n).includes(q)||c.toLowerCase().includes(q)).sort((a,b)=>(first.has(b[0])?1:0)-(first.has(a[0])?1:0)||a[1].localeCompare(b[1],"ru"));
  return rows.map(([c,n])=>`<label class="dfx-c"><input type="checkbox" ${sel.has(c)?"checked":""} ${onEv("change",["dfxCountry",id,c,onEv.checked])}><span>${hlText(n,q)}</span><small>${escHtml(c)}</small></label>`).join("")
    ||`<p class="sub">${i18n("Ничего не найдено")}</p>`;
}
function dfxCountriesHtml(d){
  if(!dfxProp(d,"countries"))return"";
  const id=`${d.id}`,n=(dfxVal(d,"countries")||[]).length,mx=dfxSub(d,"countries")?.maxItems;
  const dnOk=dfxCountries().length>0;
  return dwSec("Страны номеров",`<div class="dw-f" data-dfx="countries">
    <div class="dfx-ch"><span>${i18n("Выбрано")}: <b data-dfx-cn>${n}</b>${n?"":` · ${i18n("все страны")}`}</span><button type="button" class="btn s" data-dfx-cclear ${n?"":"disabled"} ${onEv("click",["dfxCountriesClear",id])}>${i18n("Снять все")}</button></div>
    <div class="sq dfx-cq"><input value="${escHtml(dfxSt(id).q)}" placeholder="${i18n("Найти страну или код")}" aria-label="${i18n("Найти страну или код")}" ${onEv("input",["dfxCountryQ",id,onEv.value])}></div>
    <div class="dfx-cl" data-dfx-clist>${dnOk?dfxCListHtml(d):`<p class="sub">${i18n("Браузер не назвал страны. Коды стран можно ввести только во «Все параметры».")}</p>`}</div>
    ${dwHelp("Если страны не выбраны, детектор ищет номера всех стран. Чем больше стран, тем медленнее работа и больше ошибок.")}
    ${mx&&n>=mx?dwHelp(`Можно выбрать не больше ${mx} стран.`):""}</div>`,"",` data-dfx-sec="countries"`);
}
function dfxCountry(id,c,on){
  const d=detNodeOf(id);if(!d)return;
  const mx=dfxSub(d,"countries")?.maxItems,cur=new Set(dfxVal(d,"countries")||[]);
  if(on&&mx&&cur.size>=mx){toast("Консоль не добавила страну: достигнут предел списка");gear();return}
  on?cur.add(c):cur.delete(c);
  if(dfxPut(id,"countries",cur.size?[...cur].sort():undefined)){
    const n=cur.size,b=document.querySelector("[data-dfx-cn]");
    if(b){b.textContent=n;b.parentElement.lastChild.textContent=n?"":` · ${i18n("все страны")}`}
    const cl=document.querySelector("[data-dfx-cclear]");if(cl)cl.disabled=!n;
    dfxPaint(d);
  }
}
function dfxCountriesClear(id){if(dfxPut(id,"countries",undefined))gear()}
function dfxCountryQ(id,v){
  dfxSt(id).q=v;const d=detNodeOf(id),el=document.querySelector("[data-dfx-clist]");
  if(d&&el)el.innerHTML=dfxCListHtml(d);
}
function dfxPlateAttrHtml(d){
  if(!dfxProp(d,"vehicleAttributes"))return"";
  return dwSec("Признаки автомобиля",dfxSwHtml(`${d.id}`,"vehicleAttributes","Определять марку, цвет и тип",!!dfxVal(d,"vehicleAttributes"),"Сервер определяет марку, цвет и тип автомобиля и добавляет их в событие номера."),"",` data-dfx-sec="vehicleAttributes"`);
}
// Разделы C18, которые подходят детектору, по порядку. Лица и номера не пересекаются; фильтр повторов — общий
function dfxSecsHtml(d){return dfxLiveHtml(d)+dfxFaceAttrHtml(d)+dfxCountriesHtml(d)+dfxPlateAttrHtml(d)+dfxRepeatHtml(d)}
// ── F205: сканирующее окно ──
const DFX_WIN=[[4,2,2],[6,3,2],[8,4,2]];
// Кадр потока детектора: ширина и высота из объекта потока камеры; потока нет — не знаем
function dfxFrame(d){
  const cam=find(d.id)?.p,ss=cam?camStreams(cam):[],s=ss.find(x=>x.id===d.stream)||ss[0];
  return s&&s.width&&s.height?{w:s.width,h:s.height,name:s.name||s.id}:null;
}
function dfxWinCount(sw,fr){
  if(!sw||!fr||!(sw.width>0)||!(sw.height>0))return null;
  const nx=sw.width>=fr.w?1:Math.ceil((fr.w-sw.width)/(sw.stepWidth||sw.width))+1,ny=sw.height>=fr.h?1:Math.ceil((fr.h-sw.height)/(sw.stepHeight||sw.height))+1;
  return nx*ny;
}
// Ошибка поля: шаг не больше окна (так судит сервер: stepAboveWindow)
function dfxWinErr(sw){
  if(!sw)return{};
  const e={};
  if(sw.stepWidth>sw.width)e.stepWidth="Шаг по ширине не больше ширины окна.";
  if(sw.stepHeight>sw.height)e.stepHeight="Шаг по высоте не больше высоты окна.";
  return e;
}
// Пределы размера и шага — из схемы объекта; схема молчит — пределы профиля vms.detector/1
const dfxLim=(d,path)=>{const p=dfxSub(d,path);return[p?.minimum??1,p?.maximum??10000]};
function dfxScanHtml(d){
  if(!dfxProp(d,"scanWindow"))return"";
  const id=`${d.id}`,sw=dfxCur(d).scanWindow,on=!!sw,fr=dfxFrame(d);
  let body=dfxSwHtml(id,"scanWindow","Смотреть кадр по частям",on,"Сервер разбирает кадр окнами этого размера. Так нейросеть находит мелкие и дальние объекты. Чем больше окон, тем выше нагрузка на сервер.",false,"dfxScanOn");
  if(on)body+=dfxScanBody(d,sw,fr);
  return dwSec("Сканирующее окно",body,"",` data-dfx-sec="scanWindow"`);
}
function dfxScanIn(d,path,v,ph,err,label){
  const id=`${d.id}`,[mn,mx]=dfxLim(d,path);
  return`<label class="dfx-wl"><span>${i18n(label)}</span><span class="dw-in"><input type="number" min="${mn}" max="${mx}" step="1" value="${v??""}" placeholder="${ph??""}" aria-label="${i18n(label)}"${err?` aria-invalid="true" class="dfx-bad"`:""} data-dfx-sw="${path}" ${onEv("input",["dfxWin",id,path,onEv.value])}><span>${i18n("пикс.")}</span></span>${err?`<small class="dfx-err" role="alert">${i18n(err)}</small>`:""}</label>`;
}
function dfxScanBody(d,sw,fr){
  const id=`${d.id}`,er=dfxWinErr(sw);
  const size=`<div class="dfx-wp" data-dfx="scanWindow.size"><b>${i18n("Размер окна")}</b>${dfxScanIn(d,"scanWindow.width",sw.width,"",null,"Ширина")}${dfxScanIn(d,"scanWindow.height",sw.height,"",null,"Высота")}</div>`;
  const step=`<div class="dfx-wp" data-dfx="scanWindow.step"><b>${i18n("Шаг окна")}</b>${dfxScanIn(d,"scanWindow.stepWidth",sw.stepWidth,sw.width,er.stepWidth,"По ширине")}${dfxScanIn(d,"scanWindow.stepHeight",sw.stepHeight,sw.height,er.stepHeight,"По высоте")}</div>
    ${dwHelp("Шаг не больше окна. Пустой шаг равен окну: окна лежат рядом без перекрытия.")}`;
  return size+step+`<div data-dfx-wc>${dfxWinCountHtml(d,sw,fr)}</div>`;
}
function dfxWinCountHtml(d,sw,fr){
  if(!fr)return`<p class="sub">${i18n("Консоль не знает разрешение потока детектора, поэтому не считает окна.")}</p>`;
  const n=dfxWinCount(sw,fr),pre=DFX_WIN.map(([k])=>`<button type="button" class="btn s" data-dfx-win="${k}" ${onEv("click",["dfxWinPreset",`${d.id}`,k])}>${k} ${i18n(plural(k,"окно|окна|окон"))}</button>`).join("");
  const warn=n!=null&&(n<4||n>8)?`<div class="nt dfx-wn" role="status">${i18n(n<4?"Окон меньше 4: мелкие и дальние объекты можно пропустить. Лучше 4–8 окон.":"Окон больше 8: нагрузка на сервер растёт. Лучше 4–8 окон.")}</div>`:"";
  return`<p class="dfx-cnt">${i18n("Окон на кадре")}: <b>${n??"—"}</b> <span class="sub">${i18n("Поток")} «${escHtml(fr.name)}», ${fr.w} × ${fr.h}</span></p>${warn}<div class="dw-row dfx-pre"><span class="sub">${i18n("Подобрать окно")}:</span>${pre}</div>`;
}
function dfxWin(id,path,v){
  const d=detNodeOf(id);if(!d)return;
  const k=path.split(".")[1],n=Math.round(+v);
  if(v===""){if(k==="stepWidth"||k==="stepHeight"){dfxPut(id,path,undefined);dfxWinPaint(d)}return}
  const[mn,mx]=dfxLim(d,path);if(!Number.isFinite(n)||n<mn||n>mx)return;
  dfxPut(id,path,n);dfxWinPaint(d);
}
function dfxWinPaint(d){
  const sw=dfxCur(d).scanWindow,er=dfxWinErr(sw),root=document.querySelector("[data-dfx-sec='scanWindow']");
  if(root){
    const c=root.querySelector("[data-dfx-wc]");if(c)c.innerHTML=dfxWinCountHtml(d,sw,dfxFrame(d));
    ["stepWidth","stepHeight"].forEach(k=>{
      const inp=root.querySelector(`[data-dfx-sw="scanWindow.${k}"]`);if(!inp)return;
      const lab=inp.closest("label");let e=lab.querySelector(".dfx-err");
      inp.classList.toggle("dfx-bad",!!er[k]);inp.setAttribute("aria-invalid",er[k]?"true":"false");inp.placeholder=sw[k==="stepWidth"?"width":"height"]??"";
      if(er[k]){if(!e){e=document.createElement("small");e.className="dfx-err";e.setAttribute("role","alert");lab.appendChild(e)}e.textContent=i18n(er[k])}else if(e)e.remove();
    });
  }
  dfxPaint(d);
}
// Кнопка «4 окна»: окна без перекрытия и шага — по столбцам и строкам, ближе всего к форме кадра
function dfxWinPreset(id,k){
  const d=detNodeOf(id),fr=d&&dfxFrame(d),p=DFX_WIN.find(x=>x[0]===k);if(!fr||!p)return;
  const[,nx,ny]=p;
  dfxPut(id,"scanWindow",{width:Math.ceil(fr.w/nx),height:Math.ceil(fr.h/ny)});gear();
}
// Включить окно: сначала 4 окна, если кадр известен
function dfxScanOn(id){
  const d=detNodeOf(id),fr=d&&dfxFrame(d),on=!!dfxCur(d).scanWindow;
  if(on)return dfxSet(id,"scanWindow",undefined);
  dfxSet(id,"scanWindow",fr?{width:Math.ceil(fr.w/2),height:Math.ceil(fr.h/2)}:{width:640,height:640});
}
// ── F386: режим мета-детектора — устройство сервера, на котором считает нейросеть ──
function dfxDevName(d,v){const e=dfxSrvOf(d),x=(e?.devs||[]).find(y=>y.id===v);return x?x.name:String(v)}
function dfxProcSecHtml(d){
  if(!dfxProp(d,"processor"))return"";
  const en=dfxSub(d,"processor")?.enum||[],cur=dfxVal(d,"processor");
  dfxSrvOf(d);
  const opts=[...new Set([...en,cur])].map(v=>`<option value="${escHtml(v)}"${v===cur?" selected":""}${en.includes(v)?"":" disabled"}>${escHtml(dfxDevName(d,v))}</option>`).join("");
  return dwSec("Режим",`<div class="dw-f" data-dfx="processor"><label>${i18n("Устройство сервера")}</label><select ${onEv("change",["dfxSel",`${d.id}`,"processor",onEv.value])}>${opts}</select>
    ${dwHelp("Нейросеть мета-детектора считает на этом устройстве. Список берёт сервер детектора. Чем мощнее устройство, тем больше запросов оно успевает проверить.")}</div>`,"",` data-dfx-sec="processor"`);
}
// ── CX2: нейросеть и нейрофильтр ──
// Сервер детектора: ОС, устройства и файлы нейросетей из папки моделей — ответ сервера, не константы страницы
const dfxNnCmd=(kind,id)=>can("runUnitAction")&&(KINDS.get(kind)?.actions||[]).some(a=>a.id===id);
function dfxSrvOf(d){
  const sid=detSrvOf(d);if(!sid)return null;
  let e=DFX_SRV.get(sid);
  if(!e){e={id:sid,state:"load",models:{state:"idle",items:[],err:null}};DFX_SRV.set(sid,e);dfxSrvLoad(e)}
  return e;
}
async function dfxSrvLoad(e){
  try{
    const u=await API.get(`/units/${e.id}`),p=u.properties||{};
    e.os=p.os||"linux";e.devs=(p.computeDevices||[]).map(x=>({id:x.id,name:x.name||x.id}));e.devices=e.devs.map(x=>x.id);e.kind=u.kind;e.name=u.name;e.state="ok";
    e.cmd=dfxNnCmd(u.kind,"neural.listModels");
  }catch(x){e.state="err";e.err=problemText(x)}
  dfxRepaint();
}
async function dfxModelsLoad(e){
  e.models.state="load";dfxRepaint();
  try{
    const r=await unitAction(e.id,"neural.listModels",{});
    e.models.items=(r?.items||[]).slice();e.models.state="ok";e.models.err=null;
  }catch(x){e.models.state="err";e.models.err=problemText(x)}
  dfxRepaint();
}
// Список файлов читается, когда поле файла видно: выключенному нейрофильтру и другим видам он не нужен
function dfxModelsNeed(e){
  if(e.models.state!=="idle"||!e.cmd||e.os==="windows")return;
  e.models.state="load";queueMicrotask(()=>dfxModelsLoad(e));
}
function dfxRepaint(){const r=dwRoot();if(r&&r.querySelector("[data-dfx-nn],[data-dfx-sec='processor']"))gear()}
function dfxModelsRefresh(id){const d=detNodeOf(id),e=d&&dfxSrvOf(d);if(e&&e.state==="ok")dfxModelsLoad(e)}
const dfxDir=p=>String(p||"").replace(/[\\/][^\\/]*$/,"");
const dfxBase=p=>String(p||"").split(/[\\/]/).pop();
function dfxFolder(e){
  const dirs=[...new Set((e?.models.items||[]).map(m=>dfxDir(m.path)))];
  return dirs.length===1?dirs[0]:"";
}
const dfxMB=b=>Math.max(1,Math.round(b/1048576));
function dfxModelAt(e,p){return(e?.models.items||[]).find(m=>m.path===p)||dfxSt(e?.id).chk?.[p]?.model||null}
// Свой файл разрешён, если схема объекта даёт поле file (на сервере Windows поля нет)
const dfxFileOk=(d,blk)=>!!dfxSub(d,`${blk}.file`);
function dfxProcOpts(d,blk,e){
  const en=dfxSub(d,`${blk}.processor`)?.enum||[];
  return en.map(v=>{
    const dev=e?.devices;
    const has=!dev||(v==="cpu"?true:v==="gpu"?dev.some(x=>/^gpu/.test(x)):dev.includes(v));
    return[v,DFX_LAB.processor[v]||v,has];
  });
}
function dfxProcHtml(d,blk,e){
  const cur=dfxVal(d,`${blk}.processor`),o=dfxProcOpts(d,blk,e);
  return`<div class="dw-f" data-dfx="${blk}.processor"><label>${i18n("Процессор")}</label><select ${onEv("change",["dfxSel",`${d.id}`,`${blk}.processor`,onEv.value])}>${o.map(([v,t,has])=>`<option value="${escHtml(v)}"${v===cur?" selected":""}${has?"":" disabled"}>${escHtml(t)}${has?"":` — ${escHtml(i18n("нет на сервере"))}`}</option>`).join("")}</select>
    ${dwHelp("Процессор выполняет нейросеть. Список берёт сервер детектора. На GPU NVIDIA детектор запускается несколько минут после «Применить».")}</div>`;
}
// Причина, по которой «Применить» не пустит: поле, её текст и кнопка исправления
function dfxNnProblems(d){
  const out=[];
  ["neuralNet","neuralFilter"].forEach(blk=>{
    if(!dfxProp(d,blk))return;
    const p=dfxCur(d)[blk]||{},e=dfxSrvOf(d),st=dfxSt(d.id);
    if(blk==="neuralFilter"&&!p.enabled)return;
    if(p.file&&e?.os==="windows")return out.push({blk,t:"Свой файл нейросети есть только у сервера Linux. Выбрать стандартную нейросеть."});
    if(blk==="neuralFilter"&&!p.file)return out.push({blk,t:"Выбрать файл нейрофильтра. Без файла нейрофильтр не работает."});
    if(!p.file)return;
    const m=dfxModelAt(e,p.file),chk=st.chk[p.file];
    if(!m&&!(chk&&chk.ok))return out.push({blk,t:chk?.bad||"Нажать «Проверить файл». Консоль применит путь только после проверки на сервере."});
    const proc=dfxVal(d,`${blk}.processor`);
    if(m?.processors&&!m.processors.includes(proc)){
      const fix=m.processors.find(x=>dfxProcOpts(d,blk,e).some(o=>o[0]===x&&o[2]));
      out.push({blk,t:`${i18n("Файл")} ${m.name||dfxBase(p.file)} ${i18n("работает только на")} ${m.processors.map(x=>DFX_LAB.processor[x]||x).join(", ")}. ${i18n("Выбрать другой процессор или другой файл.")}`,raw:true,fix,path:`${blk}.processor`});
    }
  });
  return out.concat(dkNnProblems(d));
}
function dfxProblem(d){const p=dfxNnProblems(d)[0];return p?{t:p.raw?p.t:i18n(p.t)}:null}
function dfxErrHtml(d,blk){
  return dfxNnProblems(d).filter(p=>p.blk===blk).map(p=>`<div class="nt err nn-err" role="alert" data-dfx-err>${escHtml(p.raw?p.t:i18n(p.t))}${p.fix?` <button type="button" class="lk" ${onEv("click",["dfxSet",`${d.id}`,p.path,p.fix])}>${i18n("Выбрать")} ${escHtml(DFX_LAB.processor[p.fix]||p.fix)}</button>`:""}</div>`).join("");
}
function dfxModelCardHtml(d,blk,e){
  const p=dfxCur(d)[blk]||{};
  if(!p.file)return"";
  const m=dfxModelAt(e,p.file);if(!m)return"";
  const cls=(m.classes||[]).map(c=>i18n(DFX_CLS[c]||c)).join(", ");
  const dir=dfxDir(m.path);
  return`<div class="nn-card" data-dfx-card><div class="nn-card-h">${lu("file-text",14)}<b>${escHtml(m.name||dfxBase(m.path))}</b><span class="sub">${escHtml(dir)}</span></div>
    <dl class="nn-dl">${cls?`<dt>${i18n("Объекты")}</dt><dd>${escHtml(cls)}</dd>`:""}${m.processors?`<dt>${i18n("Процессор")}</dt><dd>${escHtml(m.processors.map(x=>DFX_LAB.processor[x]||x).join(", "))}</dd>`:""}${m.input?`<dt>${i18n("Вход нейросети")}</dt><dd>${escHtml(String(m.input).replace("x"," × "))}</dd>`:""}${m.size?`<dt>${i18n("Файл")}</dt><dd>${dfxMB(m.size)} ${i18n("МБ")}${m.modifiedAt?` · ${escHtml(new Date(m.modifiedAt).toLocaleDateString("ru-RU"))}`:""}</dd>`:""}</dl></div>`;
}
function dfxStdHtml(d){
  const s=dfxSub(d,"neuralNet.standard");if(!s)return"";
  return dfxSelHtml(d,"neuralNet.standard","Что ищет нейросеть",(s.enum||[]).map(v=>[v,dfxLab(d,"neuralNet.standard",v)]),"Стандартную нейросеть сервер подбирает по процессору.");
}
// Список файлов и путь вручную. Windows: только стандартная нейросеть
function dfxFileHtml(d,blk,e){
  const id=`${d.id}`,p=dfxCur(d)[blk]||{},st=dfxSt(id),label=blk==="neuralNet"?"Файл нейросети":"Файл нейрофильтра";
  if(!dfxFileOk(d,blk)){
    const why=e?.os==="windows"?`${i18n("Свой файл нейросети есть только у сервера Linux.")} ${i18n("Сервер")} «${escHtml(e.name||"")}» ${i18n("работает на Windows, поэтому консоль предлагает стандартную нейросеть.")}`:i18n("Система не принимает свой файл нейросети.");
    return`<div class="dw-f" data-dfx="${blk}.file"><label>${i18n(label)}</label><p class="sub" data-dfx-nofile>${why}</p></div>`;
  }
  if(!e||e.state==="load")return`<div class="dw-f"><label>${i18n(label)}</label><p class="sub">${i18n("Загрузка…")}</p></div>`;
  if(e.state==="err")return`<div class="nt err" role="alert">${escHtml(e.err)}</div>`;
  dfxModelsNeed(e);
  const items=e.models.items,dir=dfxFolder(e),manual=st.manual[blk]||(p.file&&!items.some(m=>m.path===p.file));
  const cur=manual?"@path":p.file||(blk==="neuralNet"?"std":"");
  const opts=(blk==="neuralNet"?`<option value="std"${cur==="std"?" selected":""}>${i18n("Стандартная нейросеть (подбирает сервер)")}</option>`:`<option value=""${cur?"":" selected"}>${i18n("Выбрать файл…")}</option>`)
    +(items.length?`<optgroup label="${escHtml(dir?`${i18n("Файлы в папке")} ${dir}`:i18n("Файлы на сервере"))}">${items.map(m=>`<option value="${escHtml(m.path)}"${cur===m.path?" selected":""}>${escHtml(m.name)}${m.classes?` — ${escHtml(m.classes.map(c=>i18n(DFX_CLS[c]||c)).join(", "))}`:""}</option>`).join("")}</optgroup>`:"")
    +`<option value="@path"${cur==="@path"?" selected":""}>${i18n("Указать путь вручную…")}</option>`;
  const st2=e.models.state==="load"?i18n("Загрузка…"):e.models.state==="err"?"":items.length?`${i18n("Сервер нашёл файлов")}: ${items.length}${dir?` ${i18n("в папке")} ${escHtml(dir)}`:""}.`:i18n(!can("runUnitAction")?"Нет права читать список файлов на сервере.":!e.cmd?"Сервер не отдаёт список файлов.":"Сервер не нашёл файлов *.ann в папке моделей.");
  const man=manual?`<div class="nn-path"><input type="text" class="dw-txt nn-path-in" spellcheck="false" placeholder="${escHtml(dir||"/path")}/model.ann" value="${escHtml(st.path??p.file??"")}" aria-label="${i18n("Путь к файлу на сервере")}" ${onEv("input",["dfxPath",id,blk,onEv.value])}>
    <button type="button" class="btn s" data-dfx-check ${onEv("click",["dfxCheck",id,blk])}>${i18n("Проверить файл")}</button></div>`:"";
  const chk=p.file&&st.chk[p.file];
  const res=chk?.ok?`<div class="nt ok nn-err" role="status">${i18n("Сервер нашёл файл.")}</div>`:chk?.bad?`<div class="nt err nn-err" role="alert" data-dfx-chk-bad>${escHtml(chk.bad)}</div>`:"";
  return`<div class="dw-f" data-dfx="${blk}.file"><label>${i18n(label)}</label><div class="sp-inl"><select class="nn-sel" ${onEv("change",["dfxPick",id,blk,onEv.value])}>${opts}</select>${spBtn({mode:"file",sid:String(e.id),type:"ann",key:`dfx:${id}:${blk}`,onChoose:["dfxBrowsed",id,blk],cur:["dfxCurFile",id,blk],dir:dfxFolder(e)})}<button type="button" class="btn s" data-dfx-scan ${e.models.state==="load"?"disabled":""} ${onEv("click",["dfxModelsRefresh",id])}>${i18n("Обновить список")}</button></div>
    ${e.models.state==="err"?`<div class="nt err nn-err" role="alert" data-dfx-list-err>${escHtml(e.models.err)}</div>`:`<p class="sub dw-help">${st2}</p>`}${man}${res}</div>`;
}
function dfxPick(id,blk,v){
  const d=detNodeOf(id);if(!d)return;
  const st=dfxSt(id);
  if(v==="@path"){st.manual[blk]=true;st.path=dfxCur(d)[blk]?.file||"";gear();return}
  st.manual[blk]=false;
  dfxPut(id,`${blk}.file`,v==="std"||v===""?(blk==="neuralNet"?null:undefined):v);
  gear();
}
// «Обзор…»: файл с сервера детектора (боковое окно файлов, тип *.ann). Путь идёт как путь вручную, его проверяет сервер
function dfxCurFile(id,blk){const d=detNodeOf(id);return d?dfxCur(d)[blk]?.file||"":""}
function dfxBrowsed(id,blk,file){
  const d=detNodeOf(id);if(!d)return;
  dfxPick(id,blk,"@path");dfxPath(id,blk,file);gear();dfxCheck(id,blk);
}
// Путь вручную: черновик берёт путь, «Применить» ждёт проверки (neural.checkModel)
function dfxPath(id,blk,v){
  const d=detNodeOf(id);if(!d)return;
  const st=dfxSt(id);st.path=v;
  dfxPut(id,`${blk}.file`,v.trim()||undefined);
  document.querySelectorAll("[data-dfx-nn] .nn-card,[data-dfx-nn] .nn-err").forEach(x=>x.remove());
  dfxPaint(d);
}
async function dfxCheck(id,blk){
  const d=detNodeOf(id),e=d&&dfxSrvOf(d),p=dfxCur(d)?.[blk]?.file;if(!e||e.state!=="ok")return;
  const st=dfxSt(id),done=r=>{st.chk[p]=r;gear()};
  if(!p)return done({bad:i18n("Ввести путь к файлу на сервере.")});
  if(!/\.ann$/i.test(p))return done({bad:i18n("Файл должен быть в формате *.ann. Выбрать файл *.ann.")});
  if(!can("runUnitAction"))return done({bad:i18n("Нет права проверять файлы на сервере.")});
  if(!dfxNnCmd(e.kind,"neural.checkModel"))return done({bad:i18n("Сервер не умеет проверять файлы. Выбрать файл из списка.")});
  try{const m=await unitAction(e.id,"neural.checkModel",{path:p});done({ok:true,model:m?.path?m:m?.result||m})}
  catch(x){
    const rs=x?.problem?.params?.reason;
    done({bad:rs==="notFound"?`${i18n("Сервер")} «${e.name||""}» ${i18n("не нашёл файл. Проверить путь. Файл должен лежать на сервере детектора, а не на этом компьютере.")}`:rs==="badFormat"?i18n("Файл должен быть в формате *.ann. Выбрать файл *.ann."):problemText(x,d)});
  }
}
function dfxNnHtml(d,pre=""){
  const nn=dfxProp(d,"neuralNet"),nf=dfxProp(d,"neuralFilter");
  if(!nn&&!nf)return"";
  const e=dfxSrvOf(d);
  let h="";
  if(nn){
    const p=dfxCur(d).neuralNet||{},std=!p.file;
    h+=dwSec("Нейросеть",`<div data-dfx-nn="neuralNet">${pre}${dfxFileHtml(d,"neuralNet",e)}${std&&dfxAk(d)!=="pose"?dfxStdHtml(d):""}${dfxErrHtml(d,"neuralNet")}${dfxModelCardHtml(d,"neuralNet",e)}${dfxProcHtml(d,"neuralNet",e)}</div>`,"",` data-nn-sec`);
  }
  if(nf){
    const on=!!dfxVal(d,"neuralFilter.enabled");
    h+=dwSec("Нейрофильтр",`<div data-dfx-nn="neuralFilter">${dfxSwHtml(`${d.id}`,"neuralFilter.enabled","Отсеивать лишние объекты нейросетью",on,"Нейрофильтр проверяет каждый трек нейросетью и отбрасывает ложные: тени, листву, блики. Стандартного файла у нейрофильтра нет: нужен свой файл.")}${on?dfxFileHtml(d,"neuralFilter",e)+dfxErrHtml(d,"neuralFilter")+dfxModelCardHtml(d,"neuralFilter",e)+dfxProcHtml(d,"neuralFilter",e):""}</div>`,"",` data-nn-sec`);
  }
  return h;
}
// Блокирующая ошибка поля вне CX2: шаг окна больше окна
function dfxScanProblem(d){
  if(!dfxProp(d,"scanWindow"))return null;
  const er=dfxWinErr(dfxCur(d).scanWindow),k=Object.keys(er)[0];
  return k?{t:er[k]}:null;
}
// Подсказки полей без перерисовки: пока меняются только строки состояния; здесь — «Применить» не пустит
function dfxHints(d){}
// ── План и операция ──
function dfxLeafs(f,a,b){
  const keys=dfxObj(a)||dfxObj(b)?[...new Set([...Object.keys(a||{}),...Object.keys(b||{})])]:[null];
  return keys.filter(k=>!dfxEq(k===null?a:a?.[k],k===null?b:b?.[k])).map(k=>k===null?f:`${f}.${k}`);
}
const DFX_L={
  "liveness.algorithm":"Живость лица: алгоритм","liveness.threshold":"Живость лица: порог","faceAttributes.ageGender":"Возраст и пол лица","faceAttributes.algorithm":"Атрибуты лица",
  "repeatFilter.enabled":"Фильтр повторов","repeatFilter.similarity":"Фильтр повторов: сходство","repeatFilter.periodSec":"Фильтр повторов: период",countries:"Страны номеров",vehicleAttributes:"Признаки автомобиля",
  scanWindow:"Сканирующее окно","scanWindow.width":"Сканирующее окно: ширина","scanWindow.height":"Сканирующее окно: высота","scanWindow.stepWidth":"Сканирующее окно: шаг по ширине","scanWindow.stepHeight":"Сканирующее окно: шаг по высоте",
  "neuralNet.standard":"Что ищет стандартная нейросеть","neuralNet.file":"Файл нейросети","neuralNet.processor":"Процессор нейросети",
  processor:"Режим","neuralFilter.enabled":"Нейрофильтр","neuralFilter.file":"Файл нейрофильтра","neuralFilter.processor":"Процессор нейрофильтра"
};
// Подпись строки плана: прежние поля — DFX_L, поля видов аналитики — из схемы объекта
const dfxLbl=(d,path)=>DFX_L[path]||dkPathLabel(d,path);
function dfxText(d,path,v){
  const kt=dkText(d,path,v);if(kt!==undefined)return kt;
  if(path==="countries"){
    const a=Array.isArray(v)?v:[];if(!a.length)return i18n("все страны");
    const n=a.map(dfxCName);return n.length>3?`${n.slice(0,3).join(", ")} ${i18n("и ещё")} ${n.length-3}`:n.join(", ");
  }
  if(path==="scanWindow"){
    if(!v)return i18n("выключено");
    const fr=dfxFrame(d),n=dfxWinCount(v,fr);
    return`${v.width} × ${v.height} ${i18n("пикс.")}${n!=null?`, ${i18n("окон на кадре")}: ${n}`:""}${v.stepWidth||v.stepHeight?`, ${i18n("шаг")} ${v.stepWidth||v.width} × ${v.stepHeight||v.height} ${i18n("пикс.")}`:""}`;
  }
  if(v===undefined||v===null){
    if(path.endsWith(".file"))return path.startsWith("neuralNet")?i18n("стандартная нейросеть"):"—";
    const df=dfxDef(d,path);if(df===undefined)return path.startsWith("scanWindow.step")?i18n("равен окну"):"—";v=df;
  }
  if(typeof v==="boolean")return i18n(v?"вкл":"выкл");
  if(path.endsWith(".file"))return dfxBase(v);
  if(path.endsWith(".threshold")||path.endsWith(".similarity"))return`${v}%`;
  if(path.endsWith("periodSec"))return`${v} ${i18n("с")}`;
  if(/^scanWindow\./.test(path))return`${v} ${i18n("пикс.")}`;
  if(path==="neuralNet.standard")return i18n(dfxLab(d,path,v));
  if(path==="processor")return dfxDevName(d,v);
  const t=dfxSub(d,path);
  if(t?.enum||DFX_LAB[path]||path.endsWith(".processor"))return i18n(dfxLab(d,path,v));
  return String(v);
}
function dfxDiffRows(d,row){
  if(!DFX[d.id])return;
  const c=dfxCur(d),s=dfxSavedOf(d);
  DFX_PROPS.forEach(f=>{
    if(!dfxProp(d,f)||dfxEq(c[f],s[f])||!dkShown(d,f))return;   // скрытое зависимое поле в план и запрос не идёт
    // Сканирующее окно: «выключено» ↔ размер, остальное — по полям
    const leafs=f==="scanWindow"&&(!c[f]||!s[f])?[f]:dfxLeafs(f,c[f],s[f]);
    leafs.forEach(p=>{
      const get=(o)=>{const k=p.split(".")[1];return k?o?.[k]:o};
      row(["dfx"],dfxLbl(d,p),dfxText(d,p,get(s[f])),dfxText(d,p,get(c[f])));
    });
  });
}
// Что отличается от сохранённого: поля для patch; объект уходит только изменёнными ключами (слияние JSON Merge Patch)
function dfxPatch(d){
  if(!DFX[d.id])return{};
  const c=dfxCur(d),s=dfxSavedOf(d),out={};
  DFX_PROPS.forEach(f=>{
    if(!dfxProp(d,f)||dfxEq(c[f],s[f])||!dkShown(d,f))return;   // скрытое зависимое поле в план и запрос не идёт
    const a=c[f],b=s[f];
    if(a===undefined){out[f]=null;return}
    if(dfxObj(a)&&dfxObj(b)&&f!=="scanWindow"||dfxObj(a)&&dfxObj(b)&&f==="scanWindow"){
      const o={};[...new Set([...Object.keys(a),...Object.keys(b)])].forEach(k=>{if(!dfxEq(a[k],b[k]))o[k]=a[k]===undefined?null:a[k]});
      // Размер окна обязателен вместе: width и height уходят оба
      if(f==="scanWindow"){o.width=a.width;o.height=a.height}
      out[f]=o;return;
    }
    out[f]=a;
  });
  return out;
}
const dfxDirty=d=>!!DFX[d.id]&&Object.keys(dfxPatch(d)).length>0;
// Причина, по которой «Применить» не пустит: нейросеть, шаг окна
function dfxBlock(d){return dfxProblem(d)||dfxScanProblem(d)&&{t:i18n(dfxScanProblem(d).t)}||dkProblem(d)}
// ── F144: вкладка «Автоматизация» только у детектора с собственными событиями ──
// Данные вида: x-events у analyticsKind — события детектора. Пустой список (тепловая карта, контроль оператора, трекер людей)
// значит «событий нет»; нет ключа значит «сервер не говорит» — вкладка остаётся (остановившийся объект и запрещённое
// направление срабатывают и без ключа). Исключение — трекер объектов: ключа у него нет, но событий он не создаёт сам, их
// создают поддетекторы (DFX_NO_EVENTS). Правило с этим детектором уже есть — вкладка остаётся, чтобы его можно было открыть
const DFX_NO_EVENTS=new Set(["tracker"]);
function dfxHasEvents(d){
  if(!d||d.builtin||DET_KIND_CODE[d.kind]!=="other"||!d.analyticsKind)return true;
  const xe=KINDS.get(nodeKind(d)||"det")?.schema?.properties?.analyticsKind?.["x-events"]?.[d.analyticsKind];
  const none=Array.isArray(xe)?xe.length===0:DFX_NO_EVENTS.has(d.analyticsKind);
  return!none||ruleUsersOfId(d.id).length>0;
}

// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({dfxBrowsed,dfxCheck,dfxCountriesClear,dfxCountry,dfxCountryQ,dfxCurFile,dfxFix,dfxModelsRefresh,dfxNum,dfxPath,
  dfxPick,dfxScanOn,dfxSel,dfxSet,dfxSw,dfxWin,dfxWinPreset});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {i18n,lu,onEv,onReg,sel} from "./boot.js";
import {API,can,DET_KIND_CODE,detSrvOf,kindProps,KINDS,nodeKind,unitAction} from "./data-kinds.js";
import {detUnitSchema,kindFieldOff,problemText} from "./schema-forms.js";
import {cam,find,path} from "./automation-server.js";
import {cardFootRefresh} from "./drafts.js";
import {escHtml,hlText,normText,toast} from "./nav-toasts.js";
import {gear} from "./card-tabs.js";
import {plural} from "./pager.js";
import {detNodeOf} from "./folders.js";
import {dwHelp,dwRoot,dwRoRefuse,dwSec,dwStateHtml,nn} from "./detectors.js";
import {dkFloat,dkNnProblems,dkOn,dkPathLabel,dkProblem,dkShown,dkText,dkWants} from "./det-kinds.js";
import {camStreams} from "./video.js";
import {ruleUsersOfId} from "./rules.js";
import {spBtn} from "./storage.js";
export {DFX,DFX_CLS,DFX_DEF,DFX_FACE,DFX_ISO,DFX_KIND_FIELDS,DFX_L,DFX_LAB,DFX_NO_EVENTS,DFX_ORD,DFX_PROPS,DFX_SRV,
  DFX_WHO,DFX_WIN,dfxAk,dfxBase,dfxBlock,dfxBrowsed,dfxCheck,dfxCListHtml,dfxCName,dfxCopy,dfxCountries,
  dfxCountriesClear,dfxCountriesHtml,dfxCountry,dfxCountryMemo,dfxCountryQ,dfxCur,dfxCurFile,dfxDef,dfxDevName,
  dfxDiffRows,dfxDir,dfxDirty,dfxDrop,dfxEdit,dfxEnumOpts,dfxEq,dfxErrHtml,dfxFaceAttrHtml,dfxFileHtml,dfxFileOk,
  dfxFix,dfxFolder,dfxFrame,dfxHasEvents,dfxHints,dfxLab,dfxLbl,dfxLeafs,dfxLim,dfxLiveHtml,dfxLpr,dfxMB,dfxModelAt,
  dfxModelCardHtml,dfxModelsLoad,dfxModelsNeed,dfxModelsRefresh,dfxNnCmd,dfxNnHtml,dfxNnProblems,dfxNum,dfxNumHtml,
  dfxObj,dfxPaint,dfxPatch,dfxPath,dfxPick,dfxPlateAttrHtml,dfxProblem,dfxProcHtml,dfxProcOpts,dfxProcSecHtml,dfxProp,
  dfxPut,dfxRepaint,dfxRepeatHtml,DFXS,dfxSavedOf,dfxScanBody,dfxScanHtml,dfxScanIn,dfxScanOn,dfxScanProblem,
  dfxSecsHtml,dfxSel,dfxSelHtml,dfxSet,dfxSrvLoad,dfxSrvOf,dfxSt,dfxStdHtml,dfxSub,dfxSw,dfxSwHtml,dfxText,dfxVal,
  dfxWin,dfxWinCount,dfxWinCountHtml,dfxWinErr,dfxWinPaint,dfxWinPreset};
