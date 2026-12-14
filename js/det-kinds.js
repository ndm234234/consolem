// ── Внешний распознаватель в мастере «Добавить на сервер» (прототип 158: F147, F148) ──
// Шаг «Куда и параметры» показывает поля схемы вида recognizer.ext: умолчания, пределы и подписи берёт из схемы объекта.
// Значения полей живут в wizd.vals под ключом wizRec_<поле>; переключатель хранит true или false, остальные поля — текст.
const REC_KIND="recognizer.ext";
function recWizOn(){return!!wizd&&!!wizd.type&&wizKind(wizd.type)===REC_KIND}
function recWizSchema(){return KINDS.get(REC_KIND)?.schema||null}
function recWizKey(f){return"wizRec_"+f}
// Значение поля в мастере: введённое, иначе умолчание схемы
function recWizVal(f,p){
  const v=wizd.vals?.[recWizKey(f)];
  // Новый распознаватель добавляют, чтобы подключить: мастер предлагает «включён», хотя умолчание схемы — «выключен»
  return v===undefined?(f==="enabled"?true:p.default):v;
}
function recWizFieldHtml(f,p,err){
  const key=recWizKey(f),t=sfType(p),label=f==="enabled"?"Подключаться к распознавателю":propLabel(p,f),v=recWizVal(f,p);
  const warn=err?`<p class="sub dev-addr-warn" data-wrec-err="${escHtml(f)}">${escHtml(err)}</p>`:"";
  const bad=err?` class="dev-bad" aria-invalid="true"`:"";
  if(t==="boolean")return dfxSwHtml("rec",f,label,!!v,"Пока переключатель выключен, детекторы лиц не используют этот распознаватель.",false,"recWizSw");
  if(p.enum){
    const cur=v==null?"":String(v);
    return`<div><label for="${key}">${escHtml(i18n(label))}</label><select id="${key}" data-wrec="${escHtml(f)}" ${onEv("change",["recWizInput",f])}>${p.enum.map(x=>`<option value="${escHtml(String(x))}"${String(x)===cur?" selected":""}>${escHtml(textOf(p["x-enum-labels"]?.[x])||String(x))}</option>`).join("")}</select></div>`;
  }
  if(t==="integer"||t==="number"){
    const lim=[["min",p.minimum],["max",p.maximum]].filter(([,x])=>x!=null).map(([k,x])=>`${k}="${x}"`).join(" ");
    return`<div><label for="${key}">${escHtml(i18n(label))}</label><input id="${key}" data-wrec="${escHtml(f)}" type="number" step="${t==="integer"?1:"any"}" ${lim} value="${escHtml(v??"")}"${bad} ${onEv("input",["recWizInput",f])}>${warn}</div>`;
  }
  const pw=p.writeOnly;
  return`<div><label for="${key}">${escHtml(i18n(label))}</label><input id="${key}" data-wrec="${escHtml(f)}" type="${pw?"password":"text"}"${pw?` autocomplete="new-password"`:""}${p.maxLength?` maxlength="${p.maxLength}"`:""} value="${escHtml(v??"")}"${bad} ${onEv("input",["recWizInput",f])}>${pw?`<p class="sub">${i18n("Если поле пустое, сервер не задаёт пароль.")}</p>`:""}${warn}</div>`;
}
// «Включён» — первым, до имени (docs/design-rules.md, «Переключатель «Включён» — первым…»): отдельная разметка
function recWizHeadHtml(){
  const p=recWizSchema()?.properties?.enabled;
  return p?recWizFieldHtml("enabled",p,""):"";
}
function recWizFieldsHtml(){
  const sc=recWizSchema(),err=wizd.recErr||{};
  return sfEntries(sc).filter(([f,p])=>f!=="enabled"&&!p.readOnly&&!p["x-transient"]).map(([f,p])=>recWizFieldHtml(f,p,err[f])).join("");
}
function recWizSw(id,f){
  const p=recWizSchema()?.properties?.[f]||{};
  (wizd.vals||(wizd.vals={}))[recWizKey(f)]=!recWizVal(f,p);
  wd();
}
// Ввод в поле снимает его ошибку: поле не перерисовывается, курсор остаётся
function recWizInput(f,el){
  if(wizd.recErr)delete wizd.recErr[f];
  el?.classList.remove("dev-bad");el?.removeAttribute("aria-invalid");
  el?.parentElement?.querySelector("[data-wrec-err]")?.remove();
}
// Пределы — из схемы: адрес и порт проверяет консоль до запроса, остальные поля — по тем же пределам
function recWizCheck(){
  const sc=recWizSchema(),out={};
  sfEntries(sc).forEach(([f,p])=>{
    const t=sfType(p);if(t==="boolean"||p.enum||p.readOnly)return;
    const raw=String(wizd.vals?.[recWizKey(f)]??p.default??"").trim();
    if(t==="integer"||t==="number"){
      const n=Number(raw),lo=p.minimum,hi=p.maximum;
      if(raw===""||!Number.isFinite(n)||(t==="integer"&&!Number.isInteger(n))||(lo!=null&&n<lo)||(hi!=null&&n>hi))
        out[f]=lo!=null&&hi!=null?i18n("Ввести число от {lo} до {hi}.").replace("{lo}",lo).replace("{hi}",hi):i18n("Ввести число.");
    }else if(f==="address"){
      if(raw==="")out[f]=i18n("Ввести адрес сервера распознавателя.");
      else if(p.maxLength&&raw.length>p.maxLength)out[f]=i18n("Адрес не длиннее {n} символов.").replace("{n}",p.maxLength);
    }else if(p.maxLength&&raw.length>p.maxLength)out[f]=i18n("Ввести не больше {n} символов.").replace("{n}",p.maxLength);
  });
  return Object.keys(out).length?out:null;
}
// Свойства нового объекта: все поля схемы, как задал оператор. Пароль уходит, только если его ввели
function recWizProps(){
  const out={};
  sfEntries(recWizSchema()).forEach(([f,p])=>{
    if(p.readOnly||p["x-transient"])return;
    const t=sfType(p),v=recWizVal(f,p);
    if(t==="boolean")out[f]=!!v;
    else if(p.writeOnly){if(String(v??"")!=="")out[f]=String(v)}
    else if(t==="integer"||t==="number")out[f]=Number(v);
    else if(p.enum)out[f]=t==="integer"||t==="number"?Number(v):String(v);
    else out[f]=String(v??"").trim();
  });
  return out;
}
// Ошибка сервера по полю вида — под полем; true — отказ разобран
function recWizServerErr(f){
  const fk=sfPointer(f?.field);
  if(!fk||!recWizSchema()?.properties?.[fk])return false;
  wizd.recErr={[fk]:sfErrText(recWizSchema(),f)};
  return true;
}
function recWizFocus(){
  const f=Object.keys(wizd.recErr||{})[0];
  if(f)document.getElementById(recWizKey(f))?.focus();
}

// ── Свойства видов аналитики в окне детектора (прототип 158: F388) ──
// Таблица «вид → разделы → поля» хранит только порядок и подсказки. Элемент поля, подпись, предел, шаг, умолчание и варианты
// берёт из схемы объекта (решённая схема вида: GET /units/{uid}/schema). Поле, которое схема прячет у вида, окно не показывает.
// Черновик, план и отправка — механизм DFX (js/det-fields.js): поля из DFX_KIND_FIELDS входят в DFX_PROPS.
// Ключ вида: analyticsKind при detectorKind other, у маскирования по людям — privacy.
// when — «Условия срабатывания», nn — поля «Нейросети» до файла и процессора, show — «Показ и архив», load — «Поток и нагрузка»
const DK={
  fireSmoke:{when:["fireTarget","analysisSensitivity","confirmFrames","ignoreMonochrome"],nn:["scanMode"],files:true,show:["recordMask"],load:["decoder","analysisFps"]},
  objectPresence:{when:["analysisSensitivity","confirmFrames","objectClasses"],nn:["scanMode"],files:true,show:["recordMask"],load:["decoder","analysisFps"]},
  pose:{when:[],nn:["poseModel"],files:true,scan:true,show:["recordTracks","showTrackLifespan"],load:["decoder","analysisFps"]},
  neuralCounter:{when:["alarmCount","countTrigger","recognitionThreshold","confirmFrames","objectClasses"],nn:[],files:true,scan:true,show:["showObjects"],load:["decoder","analysisFps"]},
  ppe:{when:["minPersonSize","confirmFrames","onePerItem"],nn:["ppeNets"],show:["recordMask","showMask","recordTracks","showTrackLifespan"],load:["decoder","analysisFps"]},
  fight:{when:["fightThreshold","recognitionThreshold","distanceSensitivity","trackingFps","repeatPauseSec"],nn:["processor"],show:["recordTracks"],load:["decoder","analysisFps"]},
  audio:{when:["soundEvent","noiseShare","alarmEndSec"],nn:[],show:[],load:[]},
  queue:{when:["queueMax","reportSec","personSizePct","analysisSensitivity"],nn:[],show:["showMask"],load:["decoder","frameWidth","analysisFps"]},
  barcode:{when:["codeType"],nn:[],files:true,show:["recordTracks","showTrackLifespan"],load:["decoder","analysisFps"]},
  sceneChange:{when:["sceneChecks","sceneHoldSec","analysisSensitivity","keyFramesOnly"],nn:[],show:[],load:["decoder","analysisFps"]},
  humanTracker:{when:["recognitionThreshold","lostFrames","gapFrames","minDetections"],nn:["processor"],show:["recordTracks","showTrackLifespan"],load:["decoder","frameWidth","analysisFps"]},
  unattendedMoney:{when:["recognitionThreshold","personAwaySec","repeatPauseSec"],nn:[],files:true,show:["showObjects","showMask"],load:["decoder","analysisFps"]},
  floatingObjects:{when:["recognitionThreshold","objectColor","colorThreshold","colorOnly"],nn:[],show:[],load:["decoder","analysisFps"]},
  heatmap:{when:[],nn:[],show:[],load:["decoder","analysisFps"]},
  privacy:{mask:["maskParts"],when:["confirmFrames"],nn:[],files:true,show:["recordMask"],load:["decoder","analysisFps"]},
  waterLevel:{when:[],nn:["waterNeural"],files:true,show:["recordMask"],load:["decoder","frameWidth","analysisFps"]}
};
// Ключ вида детектора в таблице; пустая строка — у вида нет разделов из таблицы
function dkKey(d){
  if(!d||d.builtin||d._dcv)return"";
  const c=DET_KIND_CODE[d.kind];
  const k=c==="other"?d.analyticsKind||"":c==="privacy"?"privacy":"";
  return DK[k]?k:"";
}
// Поле в какой-либо секции вида: так окно узнаёт, что поле старого механизма (нейросеть, процессор) вид тоже показывает
function dkWants(d,f){
  const t=DK[dkKey(d)];
  return!!t&&((t.mask||[]).includes(f)||t.when.includes(f)||t.nn.includes(f)||t.show.includes(f)||t.load.includes(f)||(f==="neuralNet"&&!!t.files)||(f==="scanWindow"&&!!t.scan));
}
// Окно строит свои разделы у вида из таблицы; уровень воды окно рисует своей панелью (k = water), остальные — как «other»
const dkOn=d=>!!dkKey(d);
// ── Подписи, подсказки, единицы ──
// Подпись переключателя называет действие. У старых полей архива и показа подпись схемы — «маска движения», поэтому своя
const DK_LABEL={recordMask:"Записывать маску в архив",recordTracks:"Записывать треки в архив",showMask:"Показывать маску на кадре",
  showTrackLifespan:"Показывать время жизни трека",showObjects:"Показывать найденные объекты на кадре",onePerItem:"Создавать одно событие на каждое средство защиты",
  scanMode:"Искать мелкие объекты по частям кадра",ignoreMonochrome:"Не реагировать на чёрно-белое изображение",keyFramesOnly:"Разбирать только ключевые кадры",
  colorOnly:"Искать только по цвету",waterNeural:"Искать уровень нейросетью",sendFaceImages:"Отправлять изображения лиц",
  poseModel:"Нейросеть поз",ppeNets:"Нейросети средств защиты",processor:"Процессор нейросети",decoder:"Декодер",analysisFps:"Кадров в секунду",
  frameWidth:"Сжатие кадра"};
const DK_KIND_LABEL={fight:{analysisFps:"Оценка драки, кадров в секунду"}};
const DK_UNIT={recognitionThreshold:"%",noiseShare:"%",fightThreshold:"%",personSizePct:"%",colorThreshold:"%",analysisSensitivity:"",confirmFrames:"раз",
  trackingFps:"кадр/с",analysisFps:"кадр/с",repeatPauseSec:"с",reportSec:"с",sceneHoldSec:"с",personAwaySec:"с",alarmEndSec:"с",queueMax:"чел.",alarmCount:"объектов",
  lostFrames:"кадров",gapFrames:"кадров",minDetections:"раз",distanceSensitivity:""};
// Подсказки: что делает поле. Тексты — по docs/TEXTS.md
const DK_HELP={
  maskParts:"Сервер находит людей и закрывает маской выбранные части тела. Одна часть должна быть выбрана.",
  fireTarget:"Детектор ищет только выбранное. «Дым и огонь» ищет и то и другое.",
  analysisSensitivity:"Чем выше чувствительность, тем слабее признак, на который реагирует детектор. Ложных сработок становится больше.",
  confirmFrames:"Детектор сработает, когда признак подтвердят столько измерений подряд. Больше измерений — меньше ложных сработок.",
  ignoreMonochrome:"Детектор не сработает, если камера передаёт чёрно-белое изображение, например ночью.",
  scanMode:"Детектор разбирает кадр по частям. Так он находит мелкие объекты. Нагрузка на сервер растёт.",
  objectClasses:"Номера классов нейросети через запятую, например 1, 10. Если поле пустое, детектор ищет объекты всех классов.",
  poseModel:"Большая нейросеть точнее, но сильнее нагружает сервер.",
  alarmCount:"Сколько объектов нужно, чтобы детектор сработал.",
  countTrigger:"Когда детектор срабатывает: по числу объектов в кадре или при изменении этого числа.",
  recognitionThreshold:"Нейросеть принимает объект за найденный, если её уверенность не ниже порога. Чем выше порог, тем меньше ложных сработок.",
  showObjects:"Оператор видит рамки найденных объектов на кадре.",
  onePerItem:"Пока человек в кадре, детектор сообщает о каждом средстве защиты один раз. Если выключить, он сообщает о каждом новом нарушении.",
  minPersonSize:"Меньше этого размера человека детектор не разбирает. Размер задан в процентах от кадра.",
  fightThreshold:"Детектор признаёт драку, если оценка не ниже порога.",
  distanceSensitivity:"Чем выше значение, тем дальше друг от друга могут стоять люди, чтобы детектор признал драку.",
  trackingFps:"Сколько кадров в секунду детектор тратит на слежение за людьми.",
  repeatPauseSec:"Детектор не создаёт новое событие, пока не прошла эта пауза.",
  soundEvent:"Какое звуковое событие слушает детектор.",
  noiseShare:"Доля шума в звуке, начиная с которой детектор считает звук шумом.",
  alarmEndSec:"Тревога кончается через столько секунд после конца события.",
  queueMax:"Детектор сработает, когда в очереди будет не меньше этого числа людей.",
  reportSec:"Как часто детектор присылает отчёт об очереди. Если указать 0, отчёты выключены.",
  personSizePct:"Средний размер человека в кадре. По нему детектор считает людей в очереди.",
  codeType:"Детектор распознаёт код этого типа.",
  waterNeural:"Нейросеть ищет уровень воды сама. Если выключить, нейросеть не работает и файл не действует.",
  sceneChecks:"Детектор сработает, если нарушена хотя бы одна из выбранных проверок.",
  sceneHoldSec:"Детектор сработает, если нарушение длится не меньше этого времени.",
  keyFramesOnly:"Детектор разбирает только ключевые кадры. Нагрузка на сервер падает, но реакция медленнее.",
  lostFrames:"Сколько кадров без обнаружения нужно, чтобы трек закончился.",
  gapFrames:"Сколько кадров между обнаружениями допустимо внутри одного трека.",
  minDetections:"Сколько обнаружений нужно, чтобы завести трек.",
  personAwaySec:"Детектор сработает, если человек не появляется в кадре дольше этого времени после того, как оставил деньги.",
  colorThreshold:"Чем выше порог, тем точнее цвет объекта должен совпасть с выбранным.",
  colorOnly:"Детектор ищет объекты только по цвету, без нейросети.",
  objectColor:"Цвет объекта, который ищет детектор. Если выбрать «Нет», цвет не учитывается.",
  recordMask:"Сервер записывает маску в архив. Оператор видит её при просмотре архива.",
  recordTracks:"Сервер записывает треки объектов в архив. Поиск в архиве по объектам ищет по этим трекам.",
  showMask:"Оператор видит маску на кадре.",
  showTrackLifespan:"Над рамкой объекта оператор видит число секунд с момента, когда детектор нашёл объект.",
  decoder:"Декодер распаковывает видео потока. Аппаратный декодер снижает нагрузку на процессор.",
  analysisFps:"Детектор разбирает столько кадров в секунду. Меньше кадров — меньше нагрузка на сервер.",
  frameWidth:"Сервер уменьшает кадр перед разбором. Меньше кадр — меньше нагрузка, но детектор хуже видит мелкие объекты.",
  processor:"Процессор выполняет нейросеть. Список берёт сервер детектора.",
  sendFaceImages:"Детектор отправляет внешнему распознавателю изображения лиц. Если выключить, он отправляет только признаки."
};
// Подпись переключателя называет действие: своя подпись, схема — у остальных полей
const DK_VERB=["recordMask","recordTracks","showMask","showTrackLifespan","showObjects","onePerItem","scanMode","ignoreMonochrome","keyFramesOnly","colorOnly","waterNeural","sendFaceImages"];
function dkLabel(d,f){
  const own=DK_KIND_LABEL[dkKey(d)]?.[f];if(own)return own;
  return DK_VERB.includes(f)?DK_LABEL[f]:propLabel(dfxProp(d,f),"")||DK_LABEL[f]||f;
}
const dkUnit=(d,f)=>{const p=dfxProp(d,f);return p?.["x-ui-unit"]||DK_UNIT[f]||""};
// Дробное число хранится без округления: так решает схема (type number); у старых полей — прежнее округление
const dkFloat=(d,f)=>DFX_KIND_FIELDS.includes(f)&&sfType(dfxProp(d,f)||{})==="number";
// ── Зависимости: поле показано, только когда оно нужно ──
function dkShown(d,f){
  const k=dkKey(d),v=p=>dfxVal(d,p);
  if(f==="noiseShare"||f==="alarmEndSec"&&k==="audio")return v("soundEvent")!=="lost";
  if(f==="colorThreshold"||f==="colorOnly")return v("objectColor")!=="none"&&v("objectColor")!==undefined;
  return true;
}
// ── Разметка полей по схеме ──
function dkFieldHtml(d,f){
  const p=dfxProp(d,f);if(!p||!dkShown(d,f))return"";
  const id=`${d.id}`,help=DK_HELP[f]||"",lab=dkLabel(d,f),t=sfType(p);
  if(f==="objectClasses")return dkClassesHtml(d,f,lab,help);
  if(f==="minPersonSize")return dkSizeHtml(d,f,lab,help);
  if(f==="ppeNets")return dkPpeHtml(d);
  if(t==="array"&&p.items?.enum)return dkChipsHtml(d,f,p,lab,help);
  if(t==="boolean")return dfxSwHtml(id,f,lab,!!dfxVal(d,f),help);
  if(p.enum)return dfxSelHtml(d,f,lab,(DK_ANY[f]?[["undefined",DK_ANY[f]]]:[]).concat(dfxEnumOpts(d,f)),help);
  if(t==="integer"||t==="number")return dfxNumHtml(d,f,lab,dkUnit(d,f),help);
  return"";
}
const dkFieldsHtml=(d,list)=>list.map(f=>dkFieldHtml(d,f)).join("");
// Номера классов: текст «1, 10». Пока текст не разобрать, черновик хранит прежнее значение, а ошибка стоит у поля
function dkClassesParse(p,raw){
  const lim=p.items||{},lo=lim.minimum??0,hi=lim.maximum??9999,max=p.maxItems??32;
  const parts=String(raw).split(/[,;\s]+/).filter(Boolean),out=[];
  for(const s of parts){
    if(!/^\d+$/.test(s)||+s<lo||+s>hi)return{err:i18n("Ввести номера классов через запятую. Номер — целое число от {lo} до {hi}.").replace("{lo}",lo).replace("{hi}",hi)};
    if(!out.includes(+s))out.push(+s);
  }
  if(out.length>max)return{err:i18n("Классов не больше {n}.").replace("{n}",max)};
  return{v:out};
}
function dkClassesHtml(d,f,lab,help){
  const st=dfxSt(d.id),raw=st.cls?.[f],err=raw?.err,cur=raw?raw.text:(dfxVal(d,f)||[]).join(", ");
  return`<div class="dw-f" data-dfx="${f}"><label for="dk-${f}">${i18n(lab)}</label><input id="dk-${f}" type="text" class="dw-txt${err?" dfx-bad":""}" spellcheck="false" placeholder="1, 10" value="${escHtml(cur)}"${err?` aria-invalid="true"`:""} ${onEv("input",["dkClasses",`${d.id}`,f,onEv.value,onEv.el])}>${err?`<small class="dfx-err" role="alert">${escHtml(err)}</small>`:""}${help?dwHelp(help):""}</div>`;
}
function dkClasses(id,f,v,el){
  const d=detNodeOf(id),p=d&&dfxProp(d,f);if(!p)return;
  const st=dfxSt(id);(st.cls||(st.cls={}));
  const r=dkClassesParse(p,v);
  if(r.err){st.cls[f]={text:v,err:r.err};dkErrPaint(el,r.err);dfxPaint(d);return}
  delete st.cls[f];dkErrPaint(el,"");
  if(dfxPut(id,f,r.v.length?r.v:undefined))dfxPaint(d);
}
// Ошибка у поля без перерисовки: курсор остаётся в поле
function dkErrPaint(el,text){
  if(!el)return;
  const box=el.closest(".dw-f,label"),old=box?.querySelector(".dfx-err");
  el.classList.toggle("dfx-bad",!!text);el.setAttribute("aria-invalid",text?"true":"false");
  if(old)old.remove();
  if(text){const e=document.createElement("small");e.className="dfx-err";e.setAttribute("role","alert");e.textContent=text;el.insertAdjacentElement("afterend",e)}
}
// Размер человека: ширина и высота кадра в процентах; в объекте — доли от 0 до 1
const dkPc=n=>n==null||n===""?"":Math.round(n*10000)/100;
function dkSizeHtml(d,f,lab,help){
  const v=dfxVal(d,f)||[0,0],p=dfxProp(d,f),lo=p?.items?.minimum??0,hi=p?.items?.maximum??1;
  const inp=(i,l)=>`<input type="number" min="${lo*100}" max="${hi*100}" step="any" value="${dkPc(v[i])}" aria-label="${i18n(l)}" ${onEv("input",["dkSize",`${d.id}`,f,`${i}`,onEv.value])}>`;
  return`<div class="dw-f dw-num" data-dfx="${f}"><label>${i18n(lab)}</label><span class="dw-in">${inp(0,"Ширина")}<span>×</span>${inp(1,"Высота")}<span>%</span></span>${help?dwHelp(help):""}</div>`;
}
function dkSize(id,f,i,v){
  const d=detNodeOf(id),p=d&&dfxProp(d,f);if(!p||v==="")return;
  const lo=p.items?.minimum??0,hi=p.items?.maximum??1,n=+v/100;
  if(!Number.isFinite(n)||n<lo||n>hi)return;
  const cur=(dfxVal(d,f)||[0,0]).slice();cur[+i]=Math.round(n*1e6)/1e6;
  if(dfxPut(id,f,cur))dfxPaint(d);
}
// Список вариантов — чипы: порядок и подписи из схемы
function dkChipsHtml(d,f,p,lab,help){
  const cur=dkChipsCur(d,f,p),en=dkChipsOrder(f,p.items.enum);
  return`<div class="dw-f" data-dfx="${f}"><label>${i18n(lab)}</label><div class="dw-chips">${en.map(v=>`<button type="button" class="dw-chip${cur.includes(v)?" on":""}" aria-pressed="${cur.includes(v)}" ${onEv("click",["dkChip",`${d.id}`,f,v])}>${cur.includes(v)?lu("check",12):""}${escHtml(i18n(textOf(p.items["x-enum-labels"]?.[v])||v))}</button>`).join("")}</div>${help?dwHelp(help):""}</div>`;
}
// Нет поля — все варианты выбраны (sceneChecks) или умолчание вида (maskParts: голова). Последний вариант снять нельзя
// Поле без умолчания: нет поля — особый смысл, у списка для него своя строка
const DK_ANY={soundEvent:"Все события звука"};
const DK_CHIPS_ALL=["sceneChecks"],DK_CHIPS_DEF={maskParts:["head"]};
const dkChipsOrder=(f,en)=>f==="maskParts"?DC_MASK_ORDER.filter(x=>en.includes(x)).concat(en.filter(x=>!DC_MASK_ORDER.includes(x))):en;
function dkChipsCur(d,f,p){
  const v=dfxVal(d,f);
  return Array.isArray(v)?v:DK_CHIPS_ALL.includes(f)?p.items.enum:DK_CHIPS_DEF[f]||[];
}
function dkChip(id,f,v){
  const d=detNodeOf(id),p=d&&dfxProp(d,f);if(!p)return;
  const cur=dkChipsCur(d,f,p),next=cur.includes(v)?cur.filter(x=>x!==v):[...cur,v];
  if(DK_CHIPS_ALL.includes(f)||DK_CHIPS_DEF[f]){
    if(!next.length){toast(i18n("Оставить хотя бы один вариант."));return}
    const en=dkChipsOrder(f,p.items.enum),val=en.filter(x=>next.includes(x));
    const same=DK_CHIPS_ALL.includes(f)?val.length===en.length:JSON.stringify(val)===JSON.stringify(DK_CHIPS_DEF[f]);
    dfxSet(id,f,same?undefined:val);return;
  }
  dfxSet(id,f,p.items.enum.filter(x=>next.includes(x)));
}
// ── Разделы окна ──
// «Условия срабатывания»
// «Что закрывать маской»: части тела чипами, первым разделом (маскирование по людям)
function dkMaskHtml(d){
  const t=DK[dkKey(d)],h=dkFieldsHtml(d,t.mask||[]);
  return h?dwSec("Что закрывать маской",h):"";
}
function dkWhenHtml(d){
  const t=DK[dkKey(d)],h=dkFieldsHtml(d,t.when);
  return h?dwSec("Условия срабатывания",h):"";
}
// «Нейросеть»: свои поля вида, затем файл и процессор нейросети (dfxNnHtml). waterNeural выключен — файла нет
function dkNnHtml(d){
  const t=DK[dkKey(d)];
  const pre=dkFieldsHtml(d,t.nn.filter(f=>f!=="processor"&&f!=="ppeNets"));
  const ppe=t.nn.includes("ppeNets")?dkFieldHtml(d,"ppeNets"):"";
  const proc=t.nn.includes("processor")?dkProcHtml(d):"";
  const off=t.nn.includes("waterNeural")&&!dfxVal(d,"waterNeural");
  const net=t.files&&!off?dfxNnHtml(d,pre):"";
  if(net)return net;
  const body=pre+ppe+proc;
  return body?dwSec("Нейросеть",body):"";
}
// Процессор нейросети у видов без файла: список устройств сервера детектора
function dkProcHtml(d){
  const p=dfxProp(d,"processor");if(!p)return"";
  const en=p.enum||[],cur=dfxVal(d,"processor");
  dfxSrvOf(d);
  const opts=[...new Set([...en,cur].filter(x=>x!==undefined))].map(v=>`<option value="${escHtml(v)}"${v===cur?" selected":""}${en.includes(v)?"":" disabled"}>${escHtml(dfxDevName(d,v))}</option>`).join("");
  return`<div class="dw-f" data-dfx="processor"><label>${i18n(dkLabel(d,"processor"))}</label><select ${onEv("change",["dfxSel",`${d.id}`,"processor",onEv.value])}>${opts}</select>${dwHelp(DK_HELP.processor)}</div>`;
}
// «Показ и архив»
function dkShowHtml(d){
  const t=DK[dkKey(d)],h=dkFieldsHtml(d,t.show);
  return h?dwSec("Показ и архив",h):"";
}
// «Поток и нагрузка»: поток камеры, декодер, кадров в секунду, сжатие кадра
function dkLoadHtml(d){
  const t=DK[dkKey(d)],cm=find(d.id)?.p;
  const x=DW_FINE.find(y=>y.f==="stream");
  const sp=detUnitSchema(d)?.properties?.stream,stream=cm&&dwHas(d,"stream")&&sp&&!sp["x-hidden"]?dwFineFieldHtml(d,x):"";
  const h=stream+dkFieldsHtml(d,t.load);
  return h?dwSec("Поток и нагрузка",h):"";
}
// Тело окна вида из таблицы: после зон. params — раздел «Параметры» (имя, размещение, тип, метки, тревоги), его рисует карточка:
// поток уже в «Потоке и нагрузке»
function dkBodyHtml(d,params){
  return dkMaskHtml(d)+dkWhenHtml(d)+dkNnHtml(d)+dfxScanHtml(d)+dkShowHtml(d)+dkLoadHtml(d)+params;
}
// Лица: «Отправлять изображения лиц» рядом с внешним распознавателем, когда он выбран
function dkFaceImagesHtml(d){
  if(!dwC(d).fine?.externalRecognizer||!dfxProp(d,"sendFaceImages"))return"";
  return dfxSwHtml(`${d.id}`,"sendFaceImages",dkLabel(d,"sendFaceImages"),!!dfxVal(d,"sendFaceImages"),DK_HELP.sendFaceImages);
}
// ── Нейросети средств защиты (ppeNets): файл сегментации, до пяти файлов классификации, инверсия, процессор ──
const DK_PPE_MAX=5,DK_PPE_INV=4;   // у первых четырёх файлов есть инверсия
const dkPpeCur=d=>dfxObj(dfxCur(d).ppeNets)?dfxCur(d).ppeNets:{};
// Схема отдаёт сегментацию строкой пути или объектом {file}; сервер Windows свои файлы не принимает и поле прячет
const dkPpeSegObj=d=>dfxProp(d,"ppeNets")?.properties?.segmentation?.type==="object";
const dkPpeSegFile=(d,v)=>dkPpeSegObj(d)?v?.file||"":typeof v==="string"?v:"";
const dkPpeFileOk=d=>!!dfxProp(d,"ppeNets")?.properties?.segmentation||!!dfxProp(d,"ppeNets")?.properties?.classification;
function dkPpePut(id,patch){
  const d=detNodeOf(id);if(!d)return false;
  const next={...dkPpeCur(d),...patch};
  Object.keys(next).forEach(k=>{if(next[k]===undefined)delete next[k]});
  return dfxPut(id,"ppeNets",Object.keys(next).length?next:undefined);
}
// Строка файла: тот же элемент, что у файла neuralNet (dfxFileHtml): список файлов сервера, «Обзор…», путь вручную с проверкой.
// Ключ строки: seg — сегментация, c<N> — файл классификации N (с нуля)
function dkPpeSlotHtml(d,e,key,file,invert){
  const id=`${d.id}`,items=e?.models?.items||[],cls=key!=="seg",i=cls?+key.slice(1):0,st=dfxSt(id);
  const lab=cls?`${i18n("Файл классификации")} ${i+1}`:i18n("Файл сегментации");
  const manual=!!st.manual["ppe."+key]||(file&&!items.some(m=>m.path===file));
  const cur=manual?"@path":file||(cls?"":"std"),dir=dfxFolder(e);
  const opts=(cls?`<option value=""${cur?"":" selected"}>${i18n("Выбрать файл…")}</option>`:`<option value="std"${cur==="std"?" selected":""}>${i18n("Стандартная нейросеть (подбирает сервер)")}</option>`)
    +(items.length?`<optgroup label="${escHtml(dir?`${i18n("Файлы в папке")} ${dir}`:i18n("Файлы на сервере"))}">${items.map(m=>`<option value="${escHtml(m.path)}"${cur===m.path?" selected":""}>${escHtml(m.name)}${m.classes?` — ${escHtml(m.classes.map(c=>i18n(DFX_CLS[c]||c)).join(", "))}`:""}</option>`).join("")}</optgroup>`:"")
    +`<option value="@path"${cur==="@path"?" selected":""}>${i18n("Указать путь вручную…")}</option>`;
  const man=manual?`<div class="nn-path"><input type="text" class="dw-txt nn-path-in" spellcheck="false" placeholder="${escHtml(dir||"/path")}/model.ann" value="${escHtml((st.dkpath||{})[key]??file)}" aria-label="${i18n("Путь к файлу на сервере")}" ${onEv("input",["dkPpePath",id,key,onEv.value])}>
    <button type="button" class="btn s" data-dfx-check ${onEv("click",["dkPpeCheck",id,key])}>${i18n("Проверить файл")}</button></div>`:"";
  const chk=file&&st.chk[file],checked=chk?.ok?`<div class="nt ok nn-err" role="status">${i18n("Сервер нашёл файл.")}</div>`:chk?.bad?`<div class="nt err nn-err" role="alert" data-dfx-chk-bad>${escHtml(chk.bad)}</div>`:"";
  const inv=cls&&i<DK_PPE_INV?`<label class="dw-swl dk-inv"><span class="sw ${invert?"on":""}" role="switch" aria-checked="${!!invert}" aria-label="${i18n("Сообщать, когда средство надето")}" ${onEv("click",["dkPpeInv",id,`${i}`])}></span>${i18n("Сообщать, когда средство надето")}</label>`:"";
  const del=cls?`<button type="button" class="btn s" aria-label="${i18n("Убрать файл")}" ${onEv("click",["dkPpeDel",id,`${i}`])}>${lu("trash",14)}${i18n("Убрать")}</button>`:"";
  return`<div class="dw-f dk-slot" data-dfx="ppeNets.${cls?"classification."+i:"segmentation"}"><label>${lab}</label><div class="sp-inl"><select class="nn-sel" ${onEv("change",["dkPpePick",id,key,onEv.value])}>${opts}</select>${spBtn({mode:"file",sid:String(e.id),type:"ann",key:`dkppe:${id}:${key}`,onChoose:["dkPpeBrowsed",id,key],cur:["dkPpeCurFile",id,key],dir:dfxFolder(e)})}${del}</div>${man}${checked}${dkPpeCardHtml(d,e,file)}${cls?"":dkPpeSegNote(d,e,file)+dwHelp("Нейросеть сегментации находит на кадре части тела человека.")}${inv}</div>`;
}
// Карточка файла из ответа сервера (как dfxModelCardHtml)
function dkPpeCardHtml(d,e,file){
  const m=file&&((e?.models.items||[]).find(x=>x.path===file)||dfxSt(d.id).chk[file]?.model);if(!m)return"";
  const cls=(m.classes||[]).map(c=>i18n(DFX_CLS[c]||c)).join(", ");
  return`<div class="nn-card" data-dfx-card><div class="nn-card-h">${lu("file-text",14)}<b>${escHtml(m.name||dfxBase(m.path||file))}</b><span class="sub">${escHtml(dfxDir(m.path||file))}</span></div>
    <dl class="nn-dl">${cls?`<dt>${i18n("Объекты")}</dt><dd>${escHtml(cls)}</dd>`:""}${m.processors?`<dt>${i18n("Процессор")}</dt><dd>${escHtml(m.processors.map(x=>DFX_LAB.processor[x]||x).join(", "))}</dd>`:""}${m.input?`<dt>${i18n("Вход нейросети")}</dt><dd>${escHtml(String(m.input).replace("x"," × "))}</dd>`:""}${m.size?`<dt>${i18n("Файл")}</dt><dd>${dfxMB(m.size)} ${i18n("МБ")}</dd>`:""}</dl></div>`;
}
// Файл строки: запись в черновик (путь не пустой — файл, пустой — стандартная нейросеть или пустая строка)
function dkPpeCurFile(id,key){
  const d=detNodeOf(id);if(!d)return"";
  const c=dkPpeCur(d);
  return key==="seg"?dkPpeSegFile(d,c.segmentation):(c.classification||[])[+key.slice(1)]?.file||"";
}
// Классы файла — средства защиты: в поле сегментации такой файл не нужен (проход 2026-12-14: новичок поставил туда нейросеть каски)
const DK_PPE_GEAR=["helmet"];
function dkPpeSegNote(d,e,file){
  const m=file&&(e?.models.items||[]).find(x=>x.path===file),c=m?.classes||[];
  return c.length&&c.every(x=>DK_PPE_GEAR.includes(x))?`<div class="nt part nn-err" role="status" data-dk-seg-note>${i18n("Этот файл ищет средство защиты, а не части тела. Указать его как файл классификации.")}</div>`:"";
}
const dkPpeSetFile=(id,key,v)=>key==="seg"?dkPpeSeg(id,v):dkPpeCls(id,key.slice(1),v);
function dkPpePick(id,key,v){
  const st=dfxSt(id);
  if(v==="@path"){st.manual["ppe."+key]=true;(st.dkpath||(st.dkpath={}))[key]=dkPpeCurFile(id,key);gear();return}
  st.manual["ppe."+key]=false;
  dkPpeSetFile(id,key,v==="std"?"":v);gear();
}
function dkPpeBrowsed(id,key,file){
  const st=dfxSt(id);st.manual["ppe."+key]=true;(st.dkpath||(st.dkpath={}))[key]=file;
  dkPpeSetFile(id,key,file);gear();dkPpeCheck(id,key);
}
function dkPpePath(id,key,v){(dfxSt(id).dkpath||(dfxSt(id).dkpath={}))[key]=v;dkPpeSetFile(id,key,v)}
function dkPpeHtml(d){
  const p=dfxProp(d,"ppeNets");if(!p)return"";
  const e=dfxSrvOf(d),cur=dkPpeCur(d),id=`${d.id}`;
  if(!dkPpeFileOk(d)||e?.os==="windows"){
    const why=e?.os==="windows"?`${i18n("Свой файл нейросети есть только у сервера Linux.")} ${i18n("Сервер")} «${escHtml(e.name||"")}» ${i18n("работает на Windows, поэтому консоль предлагает стандартную нейросеть.")}`:i18n("Система не принимает свой файл нейросети.");
    return`<div class="dw-f" data-dfx="ppeNets"><p class="sub" data-dfx-nofile>${why}</p></div>`+dkPpeStdHtml(d,p);
  }
  if(!e||e.state==="load")return`<div class="dw-f"><p class="sub">${i18n("Загрузка…")}</p></div>`;
  if(e.state==="err")return`<div class="nt err" role="alert">${escHtml(e.err)}</div>`;
  dfxModelsNeed(e);
  const cls=Array.isArray(cur.classification)?cur.classification:[];
  const rows=cls.map((x,i)=>dkPpeSlotHtml(d,e,"c"+i,x?.file||"",!!x?.invert)).join("");
  const add=`<div class="dw-f">${cls.length<DK_PPE_MAX?`<button type="button" class="btn s" ${onEv("click",["dkPpeAdd",id])}>${lu("plus",14)}${i18n("Добавить файл классификации")}</button>${dwHelp("Нейросеть классификации проверяет, надето ли средство защиты на часть тела. Свою нейросеть каски или жилета добавить здесь.")}`:`<p class="sub">${i18n("Файлов классификации не больше")} ${DK_PPE_MAX}.</p>`}</div>`;
  const list=`<div class="dw-f"><button type="button" class="btn s" data-dfx-scan ${e.models.state==="load"?"disabled":""} ${onEv("click",["dfxModelsRefresh",id])}>${i18n("Обновить список")}</button>${e.models.state==="err"?`<div class="nt err nn-err" role="alert" data-dfx-list-err>${escHtml(e.models.err)}</div>`:`<p class="sub dw-help">${e.models.state==="load"?i18n("Загрузка…"):(e.models.items.length?`${i18n("Сервер нашёл файлов")}: ${e.models.items.length}.`:i18n(!can("runUnitAction")?"Нет права читать список файлов на сервере.":!e.cmd?"Сервер не отдаёт список файлов.":"Сервер не нашёл файлов *.ann в папке моделей."))}</p>`}</div>`;
  const proc=dfxSub(d,"ppeNets.processor")?`<div class="dw-f" data-dfx="ppeNets.processor"><label>${i18n("Процессор")}</label><select ${onEv("change",["dfxSel",id,"ppeNets.processor",onEv.value])}>${dfxProcOpts(d,"ppeNets",e).map(([v,t,has])=>`<option value="${escHtml(v)}"${v===dfxVal(d,"ppeNets.processor")?" selected":""}${has?"":" disabled"}>${escHtml(t)}${has?"":` — ${escHtml(i18n("нет на сервере"))}`}</option>`).join("")}</select>${dwHelp(DK_HELP.processor)}</div>`:"";
  return`<div data-dfx-nn="ppeNets">${dkPpeSlotHtml(d,e,"seg",dkPpeSegFile(d,cur.segmentation),false)}${rows}${add}${list}${dkPpeStdHtml(d,p)}${proc}${dkPpeErrHtml(d)}</div>`;
}
function dkPpeStdHtml(d,p){
  if(!p.properties?.standardInvert)return"";
  return dfxSelHtml(d,"ppeNets.standardInvert","Сообщать о надетых средствах стандартной нейросети",dfxEnumOpts(d,"ppeNets.standardInvert"),"Стандартная нейросеть ищет каску и жилет. Здесь выбрать, какие надетые средства детектор сообщает.");
}
function dkPpeSeg(id,v){
  const d=detNodeOf(id);if(!d)return;
  const t=v.trim();
  if(dkPpePut(id,{segmentation:t?(dkPpeSegObj(d)?{file:t}:t):undefined}))dfxPaint(d);
}
function dkPpeCls(id,i,v){
  const d=detNodeOf(id);if(!d)return;
  const cls=(dkPpeCur(d).classification||[]).map(x=>({...x}));if(!cls[+i])return;
  cls[+i].file=v.trim();
  if(dkPpePut(id,{classification:cls}))dfxPaint(d);
}
function dkPpeInv(id,i){
  const d=detNodeOf(id);if(!d)return;
  const cls=(dkPpeCur(d).classification||[]).map(x=>({...x}));if(!cls[+i])return;
  cls[+i].invert=!cls[+i].invert;
  if(dkPpePut(id,{classification:cls}))gear();
}
function dkPpeAdd(id){
  const d=detNodeOf(id);if(!d)return;
  const cls=(dkPpeCur(d).classification||[]).map(x=>({...x}));if(cls.length>=DK_PPE_MAX)return;
  cls.push({file:""});
  if(dkPpePut(id,{classification:cls}))gear();
}
function dkPpeDel(id,i){
  const d=detNodeOf(id);if(!d)return;
  const cls=(dkPpeCur(d).classification||[]).filter((_,j)=>j!==+i);
  if(dkPpePut(id,{classification:cls.length?cls:undefined}))gear();
}
// Поле потеряло фокус: показываем проблемы файлов. Пока человек печатает, поле не перерисовывается
function dkPpeRepaint(){gear()}
async function dkPpeCheck(id,key){
  const d=detNodeOf(id),e=d&&dfxSrvOf(d);if(!e||e.state!=="ok")return;
  const file=dkPpeCurFile(id,key);
  if(!file)return;
  const st=dfxSt(id),done=r=>{st.chk[file]=r;gear()};
  if(!/\.ann$/i.test(file))return done({bad:i18n("Файл должен быть в формате *.ann. Выбрать файл *.ann.")});
  if(!can("runUnitAction"))return done({bad:i18n("Нет права проверять файлы на сервере.")});
  if(!dfxNnCmd(e.kind,"neural.checkModel"))return done({bad:i18n("Сервер не умеет проверять файлы. Выбрать файл из списка.")});
  try{const m=await unitAction(e.id,"neural.checkModel",{path:file});done({ok:true,model:m?.path?m:m?.result||m})}
  catch(x){
    const rs=x?.problem?.params?.reason;
    done({bad:rs==="notFound"?`${i18n("Сервер")} «${e.name||""}» ${i18n("не нашёл файл. Проверить путь. Файл должен лежать на сервере детектора, а не на этом компьютере.")}`:rs==="badFormat"?i18n("Файл должен быть в формате *.ann. Выбрать файл *.ann."):problemText(x,d)});
  }
}
// Пути файлов из значения ppeNets: сегментация (строка или {file}) и файлы классификации
const dkPpePaths=v=>[v?.segmentation?.file??v?.segmentation,...(v?.classification||[]).map(c=>c?.file)].filter(x=>typeof x==="string"&&x);
// Файлы ppeNets в порядке окна: путь, номер строки
function dkPpeFiles(d){
  const c=dkPpeCur(d),out=[];
  const seg=dkPpeSegFile(d,c.segmentation);if(seg)out.push([seg,i18n("Файл сегментации")]);
  (c.classification||[]).forEach((x,i)=>out.push([x?.file||"",`${i18n("Файл классификации")} ${i+1}`]));
  return out;
}
// Причины, по которым «Применить» не пустит: как у файла neuralNet (dfxNnProblems)
function dkNnProblems(d){
  const p=dfxProp(d,"ppeNets");if(!p||!dkPpeFileOk(d))return[];
  const e=dfxSrvOf(d),st=dfxSt(d.id),out=[],c=dkPpeCur(d);
  dkPpeFiles(d).forEach(([file,name])=>{
    if(!file)return out.push({blk:"ppeNets",t:`${name}: ${i18n("указать файл или убрать строку.")}`,raw:true});
    if(e?.os==="windows")return out.push({blk:"ppeNets",t:"Свой файл нейросети есть только у сервера Linux. Выбрать стандартную нейросеть."});
    const m=(e?.models.items||[]).find(x=>x.path===file)||st.chk[file]?.model||null,chk=st.chk[file];
    if(!m&&!(chk&&chk.ok))return out.push({blk:"ppeNets",t:chk?.bad?`${name}: ${chk.bad}`:`${name}: ${i18n("нажать «Проверить файл». Консоль применит путь только после проверки на сервере.")}`,raw:true});
    const proc=dfxVal(d,"ppeNets.processor");
    if(m?.processors&&proc&&!m.processors.includes(proc)){
      const fix=m.processors.find(x=>dfxProcOpts(d,"ppeNets",e).some(o=>o[0]===x&&o[2]));
      out.push({blk:"ppeNets",t:`${i18n("Файл")} ${m.name||dfxBase(file)} ${i18n("работает только на")} ${m.processors.map(x=>DFX_LAB.processor[x]||x).join(", ")}. ${i18n("Выбрать другой процессор или другой файл.")}`,raw:true,fix,path:"ppeNets.processor"});
    }
  });
  return out;
}
function dkPpeErrHtml(d){return dkNnProblems(d).map(p=>`<div class="nt err nn-err" role="alert" data-dfx-err>${escHtml(p.raw?p.t:i18n(p.t))}${p.fix?` <button type="button" class="lk" ${onEv("click",["dfxSet",`${d.id}`,p.path,p.fix])}>${i18n("Выбрать")} ${escHtml(DFX_LAB.processor[p.fix]||p.fix)}</button>`:""}</div>`).join("")}
// Ошибка поля, которое не даёт нажать «Применить»: текст номеров классов не разобрать
function dkProblem(d){
  const st=DFXS[d.id];
  const bad=Object.values(st?.cls||{}).find(x=>x.err);
  return bad?{t:bad.err}:null;
}
// ── Слова плана и подписи ──
// Подпись строки плана и «Применить к другим»: поле схемы; вложенные пути ppeNets — свои
const DK_PATH_L={"ppeNets.segmentation":"Файл сегментации","ppeNets.classification":"Файлы классификации","ppeNets.standardInvert":"Средства стандартной нейросети","ppeNets.processor":"Процессор нейросетей средств защиты"};
function dkPathLabel(d,pth){
  if(DK_PATH_L[pth])return DK_PATH_L[pth];
  return DFX_KIND_FIELDS.includes(pth)?dkLabel(d,pth):pth;
}
// Значение словами окна; undefined — поле не из таблицы вида, текст даёт det-fields.js
function dkText(d,pth,v){
  const f=pth.split(".")[0];
  if(!DFX_KIND_FIELDS.includes(f))return undefined;
  if((v===undefined||v===null)&&DK_ANY[f])return i18n(DK_ANY[f]);
  if(pth==="ppeNets.segmentation")return v?dfxBase(dkPpeSegFile(d,v)):i18n("стандартная нейросеть");
  if(pth==="ppeNets.classification")return Array.isArray(v)&&v.length?v.map(x=>dfxBase(x?.file||"")+(x?.invert?` (${i18n("сообщать, когда надето")})`:"")).join(", "):i18n("нет");
  if(pth==="ppeNets")return i18n(v?"задано":"нет");
  if(pth==="ppeNets.processor")return v?i18n(dfxLab(d,pth,v)):i18n("по умолчанию");
  if((v===undefined||v===null)&&(DK_CHIPS_ALL.includes(f)||DK_CHIPS_DEF[f])){
    const pp=dfxProp(d,f),en=pp?.items?.enum||[];v=DK_CHIPS_ALL.includes(f)?en:DK_CHIPS_DEF[f];
  }
  if(v===undefined||v===null){
    const df=dfxDef(d,pth);
    if(df===undefined)return f==="objectClasses"?i18n("все классы"):i18n("по умолчанию");
    v=df;
  }
  const p=dfxProp(d,f)||{};
  if(typeof v==="boolean")return i18n(v?"вкл":"выкл");
  if(f==="objectClasses")return v.length?v.join(", "):i18n("все классы");
  if(f==="minPersonSize")return`${dkPc(v[0])} × ${dkPc(v[1])} %`;
  if(Array.isArray(v))return v.length?v.map(x=>i18n(textOf(p.items?.["x-enum-labels"]?.[x])||String(x))).join(", "):i18n("нет");
  if(p.enum||pth.includes("."))return i18n(dfxLab(d,pth,v));
  const u=dkUnit(d,f);
  return`${v}${u?(u==="%"?" ":" ")+i18n(u):""}`;
}
// ── Шаг «Настройка» мастера «Добавить детекторы»: те же поля схемы, что в окне ──
// Форма берёт все поля схемы вида сама (dcFormInfo). Здесь — то, чего форма по схеме не умеет: сложные поля пропускаются со строкой
// о них, зависимые поля показываются, только когда они нужны (как в окне)
const DK_WIZ_SKIP=["ppeNets","minPersonSize","objectClasses"];
const DK_WIZ_DEP=["soundEvent","objectColor","externalRecognizer"];
const dkWizSkip=f=>DK_WIZ_SKIP.includes(f);
// Порядок полей формы — как разделы окна: условия, нейросеть, показ, поток; остальное — в порядке схемы
function dkWizSort(key,list){
  const t=DK[key.startsWith("a:")?key.slice(2):""];if(!t)return list;
  const order=[...t.when,...t.nn,...t.show,...t.load],at=f=>{const i=order.indexOf(f);return i<0?1e3:i};
  return list.map((x,i)=>[x,i]).sort((a,b)=>at(a[0][0])-at(b[0][0])||a[1]-b[1]).map(x=>x[0]);
}
// vals — значения формы (с умолчаниями схемы); key — ключ вида в мастере: a:<analyticsKind>
function dkWizShown(key,f,vals){
  if(f==="noiseShare"||f==="alarmEndSec"&&key==="a:audio")return vals.soundEvent!=="lost";
  if(f==="colorThreshold"||f==="colorOnly")return!!vals.objectColor&&vals.objectColor!=="none";
  if(f==="sendFaceImages")return!!vals.externalRecognizer;
  return true;
}
// Подпись поля в форме мастера: как в окне (переключатель называет действие)
function dkWizLabel(key,f){
  const k=key.startsWith("a:")?key.slice(2):"";
  const t=DK_KIND_LABEL[k]?.[f]||(DK_VERB.includes(f)?DK_LABEL[f]:"");
  return t?i18n(t):undefined;
}
// Умолчание поля формы: у «Что проверять» нет поля — выбраны все проверки
const dkWizDef=(f,p)=>p?.default??(DK_CHIPS_ALL.includes(f)&&p?.items?.enum?p.items.enum.slice():undefined);
// Последнюю отмеченную проверку снять нельзя: форма возвращает прежний выбор. true — форма рисуется заново
const dkWizPrev={};
function dkWizGuard(own,f,sub){
  if(!DK_CHIPS_ALL.includes(f))return false;
  const p=sub(),cur=own[f];
  if(Array.isArray(cur)&&!cur.length){
    own[f]=dkWizPrev[f]||dkWizDef(f,p);toast(i18n("Оставить хотя бы один вариант."));return true;
  }
  dkWizPrev[f]=Array.isArray(cur)?cur.slice():undefined;
  return false;
}
// Поле, от которого зависят другие: после его правки форма рисуется заново
const dkWizRepaint=f=>DK_WIZ_DEP.includes(f);
// Строка о пропущенных полях: они есть в окне детектора
function dkWizNote(schema){
  const names=DK_WIZ_SKIP.filter(f=>schema.properties?.[f]&&!schema.properties[f]["x-hidden"]).map(f=>"«"+i18n(propLabel(schema.properties[f],f))+"»");
  return names.length?`<p class="sub dc-skip">${names.join(", ")} ${i18n("задают в окне детектора после создания.")}</p>`:"";
}
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({dkChip,dkClasses,dkPpeAdd,dkPpeBrowsed,dkPpeCheck,dkPpeCurFile,dkPpeDel,dkPpeInv,dkPpePath,dkPpePick,dkSize,
  recWizInput,recWizSw});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {i18n,lu,onEv,onReg} from "./boot.js";
import {can,DET_KIND_CODE,KINDS,propLabel,sfEntries,sfErrText,sfPointer,sfType,textOf,unitAction,
  wizKind} from "./data-kinds.js";
import {detUnitSchema,problemText} from "./schema-forms.js";
import {find} from "./automation-server.js";
import {escHtml,toast} from "./nav-toasts.js";
import {gear} from "./card-tabs.js";
import {detNodeOf} from "./folders.js";
import {DW_FINE,dwC,dwFineFieldHtml,dwHas,dwHelp,dwSec} from "./detectors.js";
import {DFX_CLS,DFX_KIND_FIELDS,DFX_LAB,dfxBase,dfxCur,dfxDef,dfxDevName,dfxDir,dfxEnumOpts,dfxFolder,dfxLab,dfxMB,
  dfxModelsNeed,dfxNnCmd,dfxNnHtml,dfxNumHtml,dfxObj,dfxPaint,dfxProcOpts,dfxProp,dfxPut,DFXS,dfxScanHtml,dfxSelHtml,
  dfxSet,dfxSrvOf,dfxSt,dfxSub,dfxSwHtml,dfxVal} from "./det-fields.js";
import {DC_MASK_ORDER} from "./detector-wizard.js";
import {wizd} from "./journal.js";
import {spBtn} from "./storage.js";
import {wd} from "./add-wizard.js";
export {DK,DK_ANY,DK_CHIPS_ALL,DK_CHIPS_DEF,DK_HELP,DK_KIND_LABEL,DK_LABEL,DK_PATH_L,DK_PPE_GEAR,DK_PPE_INV,
  DK_PPE_MAX,DK_UNIT,DK_VERB,DK_WIZ_DEP,DK_WIZ_SKIP,dkBodyHtml,dkChip,dkChipsCur,dkChipsHtml,dkChipsOrder,dkClasses,
  dkClassesHtml,dkClassesParse,dkErrPaint,dkFaceImagesHtml,dkFieldHtml,dkFieldsHtml,dkFloat,dkKey,dkLabel,dkLoadHtml,
  dkMaskHtml,dkNnHtml,dkNnProblems,dkOn,dkPathLabel,dkPc,dkPpeAdd,dkPpeBrowsed,dkPpeCardHtml,dkPpeCheck,dkPpeCls,
  dkPpeCur,dkPpeCurFile,dkPpeDel,dkPpeErrHtml,dkPpeFileOk,dkPpeFiles,dkPpeHtml,dkPpeInv,dkPpePath,dkPpePaths,
  dkPpePick,dkPpePut,dkPpeRepaint,dkPpeSeg,dkPpeSegFile,dkPpeSegNote,dkPpeSegObj,dkPpeSetFile,dkPpeSlotHtml,
  dkPpeStdHtml,dkProblem,dkProcHtml,dkShowHtml,dkShown,dkSize,dkSizeHtml,dkText,dkUnit,dkWants,dkWhenHtml,dkWizDef,
  dkWizGuard,dkWizLabel,dkWizNote,dkWizPrev,dkWizRepaint,dkWizShown,dkWizSkip,dkWizSort,REC_KIND,recWizCheck,
  recWizFieldHtml,recWizFieldsHtml,recWizFocus,recWizHeadHtml,recWizInput,recWizKey,recWizOn,recWizProps,recWizSchema,
  recWizServerErr,recWizSw,recWizVal};
