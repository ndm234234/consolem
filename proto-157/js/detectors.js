// ── Окно детектора: что настраиваю и что получу (из прототипа 55) ───────────────
// Настройки и поддетекторы окно читает из объекта детектора и его дочерних объектов вида subdet (контракт 0.12.0) и
// пишет одной операцией через план «Применить». ЗАГЛУШКА — только кадр: сцену (объекты за последний час) и превью
// сработок, в том числе «Сработки до и после новых настроек», считает браузер, сервер их не отдаёт.
// Карточка: слева кадр с зонами и объектами, под ним превью сработок за час; справа настройки по типам.
// Кадр показывает рамки по черновику сразу. Вкладка «Сработки до и после новых настроек» сравнивает прежние настройки
// с новыми только после «Применить»: верхний ряд — эталон до «Применить», нижний заполняется после.
const DW_T=3600,DW_X=160,DW_Y=90,DW_T0=Date.now()-1800*1000;
const DW_KINDS=[["motion","Движение"],["linecross","Пересечение линии"],["tracker","Трекер объектов"],["neural","Нейросетевой трекер"],["lpr","Номер"],["crowd","Скопление людей"],["abandoned","Оставленный предмет"],["visitors","Счётчик посетителей"]];
const DW_CLS={person:"Человек",car:"Машина",bike:"Велосипед",bag:"Предмет",noise:"Помеха"};
const DW_SUBC=["#c084fc","#f59e0b","#22d3ee","#f472b6"];
// ── Поддетекторы, как в Axxon One: детектор находит объекты, поддетектор решает, когда сработать ──
// Поддетектор — объект вида subdet под детектором (профиль vms.subdetector/1): свой uid, версия, события и удаление
// Виды окна (dwKindOf), у которых тонкая настройка ведёт поддетекторы: кто их принимает, решает dwHasSubs
// Пункт F122: и лица (face), номера (lpr), серверные семейства (other: позы, СИЗ, штрихкод)
const DW_SUBP=new Set(["motion","tracker","neural","operatorControl","face","lpr","other"]);
// Родители поддетекторов по профилю vms.subdetector/1 1.2 — пока сервер не ответил GET /units/{uid}/creatable
// humanTracker — трекер людей (Human tracker VL в Axxon One), профиль vms.detector/1 1.7 и vms.subdetector/1 1.3
const DW_SUBH=new Set(["tracker","neural","operatorControl","pose","ppe","barcode","faceTV","faceVA","faceVL","humanTracker"]);
// Сервер с профилем ниже 1.2 — прежние родители: движение, трекер, нейросетевой трекер, контроль оператора
function dwSubHost(d){
  const code=DET_KIND_CODE[d.kind],v=profileVer(KIND_PROFILES.get("vms.subdetector/1"));
  if(code==="motion")return true;
  if(v&&profileVerCmp(v,"1.2")<0)return code==="other"&&["tracker","neural","operatorControl"].includes(d.analyticsKind);
  return code==="lpr"||(code==="other"&&DW_SUBH.has(d.analyticsKind));
}
// Без окна и сработок: вид окна other (семейство без своего окна), если у детектора нет поддетекторов
function dwNoFrame(d,k){return k==="other"&&!dwHasSubs(d)&&!dwZm(d)}
const DW_SUBK=[
  ["line","Пересечение линии","Объект пересёк линию в выбранном направлении."],
  ["stripe","Пересечение полосы","Объект прошёл полосу поперёк, с одного края на другой."],
  ["enter","Вход в область","Объект вошёл в область."],
  ["exit","Выход из области","Объект вышел из области."],
  ["dwell","Пребывание в области","Объект находится в области дольше или меньше заданного времени."],
  ["stop","Остановка в области","Объект остановился в области и стоит дольше заданного времени."],
  ["move","Движение в области","Объект движется в области."],
  ["multi","Множество объектов","В области одновременно находится не меньше заданного числа объектов."],
  ["a2a","Переход из области в область","Объект перешёл из первой области во вторую."],
  ["abandoned","Оставленный предмет","Предмет лежит в области без движения дольше заданного времени. Есть только у трекера объектов."],
  ["mask","Маскирование треков","Детектор не ведёт объекты в области. Поддетектор не создаёт событий."]];
const DW_SUBN=Object.fromEntries(DW_SUBK.map(([k,n])=>[k,n]));
// Виды поддетектора — из GET /units/{uid}/creatable (schema вида subdet, суженная под детектор, контракт 0.40.0).
// Ответа ещё нет или сервер схему не сузил — прежнее правило: «Оставленный предмет» только у трекера.
// Строка subdet с allowed: false (профиль vms.subdetector/1 1.2) — пустой перечень: детектор поддетекторов не принимает
// Ответ — по виду детектора в момент запроса: вид сменили — ответ устарел, его спрашивают снова (id → {key, en})
const DW_SUB_OK=new Map();
function dwSubOkKey(d){return`${d.kind}|${d.analyticsKind||""}`}
function dwSubOkOf(d){const e=d&&DW_SUB_OK.get(d.id);return e&&e.key===dwSubOkKey(d)?e.en:null}
async function dwSubOkLoad(id){
  const d=id&&detNodeOf(id);if(!d||dwSubOkOf(d))return;
  const key=dwSubOkKey(d);
  try{
    const row=((await API.get(`/units/${id}/creatable`)).items||[]).find(x=>isSubdetKind(x.kind));
    const en=row&&row.allowed===false?[]:row?.schema?.properties?.subdetectorKind?.enum;
    if(!Array.isArray(en))return;
    const n=detNodeOf(id)||d,was=dwHasSubs(n);
    DW_SUB_OK.set(id,{key,en});
    if(sel===id&&(dw.subNew||was!==dwHasSubs(n)))gear();
  }catch(e){}
}
// Поддетекторы есть, если сервер знает вид с vms.subdetector/1 и его можно создавать, а детектор их принимает: по ответу
// creatable, а до ответа — по профилю (dwSubHost)
function dwSubsOk(){return profileKinds("vms.subdetector/1").some(k=>kindCan(k,"create"))}
// Вид поддетектора — по профилю; описаний нет — по коду subdet
function isSubdetKind(kind){return KINDS.size?profileKinds("vms.subdetector/1").includes(kind):kind==="subdet"}
function dwHasSubs(d){const ok=dwSubOkOf(d);return(ok?ok.length>0:dwSubHost(d))&&dwSubsOk()}
// Виды, которые у детектора можно создать — те же, что даёт кнопка «Создать поддетектор»: ответ сервера (creatable), до ответа — по
// виду детектора (у лиц и контроля оператора только линия, вход и пребывание; «Оставленный предмет» — только у трекера)
// Правило одно на ядро и карточку: меню «Создать поддетектор» (cards/vms.detector.js, dwSubKinds) зовёт dwSubKindsOf
const DW_SUB_ONLY={operatorControl:["line","enter","dwell"],face:["line","enter","dwell"]};
function dwSubKindsOf(d,k){const ok=dwSubOkOf(d);return DW_SUBK.filter(([x])=>ok?ok.includes(x):DW_SUB_ONLY[k]?DW_SUB_ONLY[k].includes(x):x!=="abandoned"||k==="tracker")}
function dwSubCreatable(d){return dwHasSubs(d)?dwSubKindsOf(d,dwKindOf(d)):[]}
// Поддетекторы в кэше — дочерние узлы детектора вида с vms.subdetector/1 (узел по схеме вида: свойства в props)
function dwSubUnits(d){return(d.devices||[]).filter(x=>isSubdetKind(nodeKind(x)))}
// Линия из двух точек: у «Пересечения линии» и «Пересечения полосы» (zone — shape: line)
// Все области подсчёта поддетектора: первая и «Область 2…N»
function dwSubAreas(s){return[s.area.pts,...(s.xin||[]).map(x=>x.pts)]}
function dwSubLn(s){return s.kind==="line"||s.kind==="stripe"}
// Область «Область 2…N» (subi) и исключения (subx) поддетектора — два списка одной фигуры extraZones
function dwSubXList(s,kd){return kd==="subi"?s.xin:s.ex}
function dwSubNew(kind,name,id){
  const r=(x0,y0,x1,y1)=>[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
  // «Оставленный предмет»: новый ищет любой предмет, как в Axxon One; своих исключений нет
  return{id,kind,name,on:true,classes:["person","car","bike"],lost:"any",ex:[],xin:[],xraw:[],
    area:{pts:kind==="mask"?r(.02,.3,.18,.62):kind==="stop"||kind==="abandoned"?r(.72,.66,.97,.88):kind==="multi"?r(.05,.6,.95,.98):r(.55,.6,.75,.8)},area2:kind==="a2a"?{pts:r(.78,.6,.96,.8)}:null,
    line:kind==="line"?[[.6,.6],[.6,.95]]:kind==="stripe"?[[.5,.3],[.5,.9]]:null,dir:kind==="a2a"?"ab":"both",
    // Нет поля — ширина полосы 5 %, линия видна, «В диапазоне», без верхней границы, пауза 1 с, 1 кадр
    width:5,show:true,rmode:"in",maxc:null,cool:1,cf:1,
    time:kind==="dwell"?30:kind==="stop"||kind==="abandoned"?10:0,mode:"gt",count:3,
    spd:[0,500],grp:false,gn:2,gh:2,off:[15,10],size:null};
}
function dwMasked(c,[x,y]){return c.subs.some(s=>s.on&&s.kind==="mask"&&dwIn(s.area.pts,x,y))}
const DW_PIX=new Set(["motion","tracker","abandoned"]);
const DW_SIZE=new Set(["motion","linecross","tracker","neural","abandoned"]);
// T — время живого видео (секунды сцены, растёт без конца),
// ap — когда применили настройки и какие были до этого
// Сцена: улица у входа в здание. Люди идут по тротуару, часть заходит в дверь или ждёт у неё; машины едут
// и паркуются; листва и тени дают помехи. Путь объекта — точки [время, x, y] нижней середины рамки в долях кадра
let dwSceneCache=null;
function dwScene(){
  if(dwSceneCache)return dwSceneCache;
  const r=dwRng(53),tr=[];let id=0;
  const add=o=>{o.id="o"+(++id);o.t0=o.p[0][0];o.t1=o.p[o.p.length-1][0];tr.push(o)};
  const PL="АВЕКМНОРСТУХ",plate=()=>`${PL[r()*12|0]} ${100+(r()*899|0)} ${PL[r()*12|0]}${PL[r()*12|0]} ${[77,99,177,197,750][r()*5|0]}`;
  for(let i=0;i<46;i++){
    const t0=r()*(DW_T-80),dir=r()<.5,y=.66+r()*.06,sp=18+r()*10,door=r()<.3,h=.11+r()*.05;
    const x0=dir?-.04:1.04,x1=dir?1.04:-.04,p=[[t0,x0,y]];
    if(door){const tD=t0+Math.abs(.3-x0)*sp;p.push([tD,.3,y],[tD+3,.31,.61]);p.push([tD+4+(r()<.4?15+r()*45:0),.32,.6])}
    else p.push([t0+sp,x1,y+(r()-.5)*.04]);
    add({cls:"person",p,w:h*.38,h,conf:.42+r()*.56,str:.45+r()*.5});
  }
  [700,2300,3150].forEach((tg,gi)=>{
    const n=4+gi+(r()*2|0);
    for(let k=0;k<n;k++){const x=.2+r()*.18,y=.62+r()*.08,h=.12+r()*.04,t0=tg+r()*15,st=40+r()*25;
      add({cls:"person",p:[[t0,x-.12,y],[t0+6,x,y],[t0+st,x+.01,y],[t0+st+10,x+.16,y+.02]],w:h*.38,h,conf:.6+r()*.38,str:.5+r()*.4})}
  });
  for(let i=0;i<30;i++){
    const t0=r()*(DW_T-60),dir=r()<.5,y=dir?.9:.83,sp=7+r()*5,h=.1+r()*.04,w=h*1.7,park=r()<.18;
    const x0=dir?-.14:1.14,x1=dir?1.14:-.14,st=120+r()*300;
    const p=park?[[t0,x0,y],[t0+sp*.6,.84,.76],[t0+sp*.6+st,.84,.76],[t0+sp*.6+st+8,1.14,.83]]:[[t0,x0,y],[t0+sp,x1,y]];
    add({cls:"car",p,w,h,conf:.55+r()*.44,str:.7+r()*.3,plate:plate(),pw:.018+r()*.04,hue:r()*360|0});
  }
  for(let i=0;i<8;i++){const t0=r()*(DW_T-30),dir=r()<.5,y=.78;add({cls:"bike",p:[[t0,dir?-.05:1.05,y],[t0+10+r()*6,dir?1.05:-.05,y]],w:.06,h:.09,conf:.4+r()*.5,str:.55+r()*.35})}
  for(let i=0;i<70;i++){const t0=r()*(DW_T-8),x=.05+r()*.1,y=.32+r()*.22,h=.04+r()*.08;add({cls:"noise",src:"leaf",p:[[t0,x,y],[t0+3+r()*5,x+(r()-.5)*.02,y]],w:h*.9,h,conf:.1+r()*.3,str:.12+r()*.42})}
  for(let i=0;i<12;i++){const t0=r()*(DW_T-20),x=.3+r()*.55,y=.72+r()*.2,h=.1+r()*.1;add({cls:"noise",src:"shadow",p:[[t0,x,y],[t0+8+r()*8,x+.05,y]],w:h*2,h,conf:.1,str:.25+r()*.25})}
  add({cls:"bag",p:[[1820,.62,.7],[2420,.62,.7]],w:.025,h:.035,conf:.7,str:.3});
  // Прототип 108: люди выходят из двери на тротуар — у счётчика посетителей есть и вход, и выход
  const rx=dwRng(108);for(let i=0;i<14;i++){const t0=rx()*(DW_T-60),dir=rx()<.5,y=.66+rx()*.06,h=.11+rx()*.05,sp=18+rx()*10;
    add({cls:"person",p:[[t0,.32,.6],[t0+1,.31,.61],[t0+4,.3,y],[t0+4+Math.abs((dir?1.04:-.04)-.3)*sp,dir?1.04:-.04,y]],w:h*.38,h,conf:.5+rx()*.45,str:.45+rx()*.5})}
  tr.sort((a,b)=>a.t0-b.t0);
  dwSceneCache=tr;return tr;
}
function dwAt(o,t){
  const p=o.p;if(t<o.t0||t>o.t1)return null;
  for(let i=1;i<p.length;i++)if(t<=p[i][0]){const a=p[i-1],b=p[i],k=b[0]===a[0]?0:(t-a[0])/(b[0]-a[0]);return[a[1]+(b[1]-a[1])*k,a[2]+(b[2]-a[2])*k]}
  return null;
}
function dwIn(pts,x,y){let r=false;for(let i=0,j=pts.length-1;i<pts.length;j=i++){const[xi,yi]=pts[i],[xj,yj]=pts[j];if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)r=!r}return r}
function dwSide(l,x,y){const[[ax,ay],[bx,by]]=l;return Math.sign((bx-ax)*(y-ay)-(by-ay)*(x-ax))}
// Пересёк ли путь p→q отрезок l: +1 — со стороны A на сторону B, −1 — обратно, 0 — не пересёк
function dwCross(l,p,q){
  const s1=dwSide(l,p[0],p[1]),s2=dwSide(l,q[0],q[1]);if(!s1||!s2||s1===s2)return 0;
  const m=[p,q];if(dwSide(m,l[0][0],l[0][1])===dwSide(m,l[1][0],l[1][1]))return 0;
  return s1<0?1:-1;
}
// ── Настройки: черновик и сохранённые — из объекта детектора и его поддетекторов ──
// Окно хранит модель настроек (areas, min, max, subs…). Сохранённая модель строится из объекта; черновик — её копия, которую
// правит пользователь. Объект изменился (событие, «Применить») — сохранённая модель строится заново (dwSync), а правки
// пользователя в черновике остаются.
const DW_CODES=new Set(DW_KINDS.map(([k])=>k));
const DW_ALL=["person","car","bike"];
// Вид окна: трекер и нейросетевой трекер — detectorKind other с analyticsKind; незнакомый analyticsKind — как other
function dwKindOf(d){
  const code=DET_KIND_CODE[d.kind];
  if(code==="other"&&(d.analyticsKind==="tracker"||d.analyticsKind==="neural"))return d.analyticsKind;
  if(code==="other"&&d.analyticsKind==="meta")return"meta";
  if(code==="other"&&d.analyticsKind==="operatorControl")return"operatorControl";
  // Счётчик посетителей (профиль vms.detector/1 1.8): секторы zone и zoneTo, счёт людей в помещении
  if(code==="other"&&d.analyticsKind==="visitorsCounter")return"visitors";
  // Уровень воды и счётчик людей (профиль vms.detector/1 1.15): шкала waterGauge, прямоугольник с секторами peopleZone
  if(code==="other"&&d.analyticsKind==="waterLevel")return"water";
  if(code==="other"&&d.analyticsKind==="peopleCounter")return"people";
  if(code==="other"&&DET_AK_CLASH[d.analyticsKind])return"face";
  return DW_CODES.has(code)?code:"other";
}
// ── Зоны других видов: режим окна по analyticsKind (пробелы F129, F180, F226, F134, F135) ──
// Вид окна у этих семейств other; какие зоны им рисовать, говорит режим. sec — заголовок раздела панели; ex — зоны игнорирования;
// one — одна область, новая заменяет прежнюю; rect — прямоугольники: only — только прямоугольник, pick — прямоугольник или многоугольник
// на выбор; line — линия A–B (zone) с направлением, область — extraZones in; area — зона называется «Область N», а не «Зона N» (ar у зоны)
const DW_ZMODE={
  pose:{sec:"Зоны детектирования",ex:true},
  stoppedObject:{sec:"Зоны детектирования",ex:true},
  fight:{sec:"Область детектирования",one:true,rect:"only",area:true},
  objectPresence:{sec:"Области детектирования",rect:"pick",area:true},
  wrongDirection:{sec:"Линия и область",one:true,line:true,area:true}
};
// Режим зон детектора d; нет режима или у схемы вида нет поля zone — зон окно не рисует
function dwZm(d){return d&&DET_KIND_CODE[d.kind]==="other"&&dwHas(d,"zone")?DW_ZMODE[d.analyticsKind]||null:null}
// Прямоугольник по осям: четыре угла по порядку — левый верхний, правый верхний, правый нижний, левый нижний
function dwRectPts(pts){
  const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),x0=Math.min(...xs),y0=Math.min(...ys),x1=Math.max(...xs),y1=Math.max(...ys);
  return[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
}
// Угол i тянут в точку q: противоположный угол стоит, соседние идут за ним, фигура остаётся прямоугольником.
// Ширина и высота — не меньше 1 % кадра. Порядок углов не меняется (после протяжки его приводит в порядок dwRectPts)
function dwRectCorner(pts,i,q){
  const o=pts[(i+2)%4],n=(i+1)%4,m=(i+3)%4,fit=(v,f)=>+Math.min(1,Math.max(0,Math.abs(v-f)<.01?f+(v<f?-.01:.01):v)).toFixed(4);
  const x=fit(q[0],o[0]),y=fit(q[1],o[1]);
  pts[i]=[x,y];
  if(i%2===0){pts[n]=[o[0],y];pts[m]=[x,o[1]]}else{pts[n]=[x,o[1]];pts[m]=[o[0],y]}
}
// Свойство есть в схеме вида детектора d (вид плагина — своя схема): раздела окна без него нет
// Правило 2 версии профиля: поля нет в версии сервера — окно детектора его не показывает, как поле вне схемы вида
const dwHas=(d,p)=>kindHasProp(nodeKind(d)||"det",p)&&!kindFieldOff(nodeKind(d)||"det",p);
const dwCls=a=>Array.isArray(a)?DW_ALL.filter(x=>a.includes(x)):DW_ALL.slice();
const dwCopy=pts=>pts.map(q=>[q[0],q[1]]);
function dwPolyOf(z){if(!z||!z.points?.length)return null;if(z.shape==="rect"){const[[x0,y0],[x1,y1]]=z.points;return[[x0,y0],[x1,y0],[x1,y1],[x0,y1]]}return dwCopy(z.points)}
// Имя зоны на кадре и в списке: язык — на момент показа
function dwAreaName(a){return a.name?a.name:a.sec?`${i18n("Область")} ${a.sec}`:`${i18n(a.type==="ex"?"Исключение":a.ar?"Область":"Зона")} ${a.n}`}
// Чувствительность, которую окно показывает, когда у объекта её нет: 50, у встроенного — в границах шаблона камеры
function dwSensDef(d){const o=d._opt||detOption(find(d.id)?.p,d);return Math.min(o?.sensitivityMax??100,Math.max(o?.sensitivityMin??1,50))}
// Пробелы F130–F133, F202: название, описание, передняя сторона и пересечение границы зоны (контракт 0.15.0).
// Нет поля — пусто: без названия, без передней стороны, зона — область
function dwZoneMetaOf(z){return{name:z?.name||"",desc:z?.description||"",front:Number.isInteger(z?.frontEdge)?z.frontEdge:null,cross:z?.crossing||null}}
// Модель → поля зоны: уходит только заданное. Передняя сторона и пересечение — только у многоугольника
function dwZoneMetaPut(o,m){
  // Сначала убрать прежние поля (копия zraw несёт их с сервера): пустое поле не уходит, и сервер его снимает
  delete o.name;delete o.description;delete o.frontEdge;delete o.crossing;
  if(m?.name)o.name=m.name;if(m?.desc)o.description=m.desc;
  if(o.shape!=="line"&&o.shape!=="polyline"&&o.shape!=="rect"&&m?.front!=null&&m.front<o.points.length)o.frontEdge=m.front;
  if(o.shape!=="line"&&o.shape!=="polyline"&&o.shape!=="rect"&&m?.cross)o.crossing=m.cross;
  return o;
}
// ── Пробел F142: правило ONVIF Profile M встроенного детектора ──
// Шаблон камеры с profileM и ruleSchema: настройки правила задаёт устройство, окно показывает их формой по этой схеме
function dwRuleOpt(d){
  const o=d.builtin?(d._opt||detOption(find(d.id)?.p,d)):null;
  return o?.profileM&&o.ruleSchema?o:null;
}
// Схема правила: подпись поля — title схемы устройства
function dwRuleSchemaOf(o){
  const ps=Object.fromEntries(Object.entries(o?.ruleSchema?.properties||{}).map(([f,p])=>[f,{...p,"x-label":p["x-label"]||p.title||f}]));
  return{...o.ruleSchema,properties:ps};
}
// Значения правила: тронутые поля — свои, остальные — умолчание схемы
function dwRuleVals(own,schema){return new Proxy(own,{get:(t,f)=>t[f]??(typeof f==="string"?schema.properties[f]?.default:undefined)})}
// Модель окна: значения правила с сервера (ruleParams) поверх умолчаний схемы. Нет правила Profile M — null, прежнее поведение
function dwRuleOf(d){
  const o=dwRuleOpt(d);if(!o)return null;
  const sc=dwRuleSchemaOf(o);
  return Object.fromEntries(Object.entries(sc.properties).map(([f,p])=>[f,d.ruleParams?.[f]??p.default]).filter(([,v])=>v!==undefined));
}
function dwRuleRows(d,c,s,row){
  if(!c.rule||!s.rule)return;
  const sc=dwRuleSchemaOf(dwRuleOpt(d));
  Object.entries(sc.properties).forEach(([f,p])=>{if(JSON.stringify(c.rule[f])!==JSON.stringify(s.rule[f]))row(["rule"],propLabel(p,f),sfText(p,s.rule[f]),sfText(p,c.rule[f]))});
}
// Поля формы правила в окне детектора; значения пишет sfInput по scope dwr (владелец — id детектора)
function dwRuleSecHtml(d){
  const o=dwRuleOpt(d);if(!o)return"";
  const sc=dwRuleSchemaOf(o),vals=dwRuleVals(dwC(d).rule||{},sc),list=Object.entries(sc?.properties||{});   // порядок полей — как у устройства
  return dwSec("Настройки правила ONVIF Profile M",`<p class="sub dw-help">${i18n("Устройство сообщает, какие правила оно умеет. Настройки правила задаёт устройство.")}</p>${list.length?`<div class="dc-form">${list.map(([f,p])=>sfFieldHtml("dwr",d.id,f,p,vals[f],{desc:true,schema:sc})).join("")}</div>`:`<p class="sub">${i18n("Устройство не назвало настройки этого правила.")}</p>`}`);
}
// Модель правила для sfInput и sfToggle (scope dwr)
function dwRuleTarget(id){
  const d=detNodeOf(id),o=d&&dwRuleOpt(d);if(!o)return null;
  const sc=dwRuleSchemaOf(o),c=dwC(d);c.rule=c.rule||{};
  return{schema:sc,vals:dwRuleVals(c.rule,sc)};
}
// Объект детектора → модель окна. Нет поля — прежнее поведение: без ограничения размера, все классы, умолчания сервера
function dwFromUnit(d){
  const z=d.zone,line=(z?.shape==="line"||z?.shape==="polyline")&&z.points?.length>1,zm=dwZm(d),lc=dwKindOf(d)==="linecross"||!!zm?.line,vc=dwKindOf(d)==="visitors",poly=z&&!line&&!lc?dwPolyOf(z):null,areas=[];
  // Запрещённое направление: область из мастера лежит в zone (прямоугольник или многоугольник) — окно показывает её областью, линии нет;
  // есть своя область в extraZones — она одна, zone-область не добавляется. Драка: многоугольник из мастера окно берёт охватывающим прямоугольником
  const wdz=zm?.line&&z&&!line&&z.points?.length>1&&!(d.extraZones||[]).some(x=>x.type==="in")?dwPolyOf(z):null;
  let fz=null;
  if(zm?.rect==="only"&&poly&&z.shape!=="rect"){const xs=poly.map(q=>q[0]),ys=poly.map(q=>q[1]),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);fz=[[x0,y0],[x1,y0],[x1,y1],[x0,y1]]}
  // Режим «прямоугольники»: прямоугольник помнит, что он прямоугольник (rect), углы идут по порядку
  const rc=(x,p)=>({...(zm?.area?{ar:true}:{}),...(zm?.rect&&x?.shape==="rect"?{rect:true,pts:dwRectPts(p)}:{})});
  if(wdz)areas.push({id:"z0",type:"in",n:1,adj:{zother:z},pts:wdz,...dwZoneMetaOf(z),...rc({shape:"polygon"},wdz)});
  else if(fz)areas.push({id:"z0",type:"in",n:1,adj:{pts:poly},pts:fz,...dwZoneMetaOf(z),...rc({shape:"rect"},fz)});
  else if(poly)areas.push(vc?{id:"z0",type:"in",n:1,sec:1,pts:poly}:{id:"z0",type:"in",n:1,pts:poly,...dwZoneMetaOf(z),...rc(z,poly)});
  // Счётчик посетителей: zone — область 1, zoneTo — область 2; зон сверх них у счётчика нет
  if(vc&&d.zoneTo?.points?.length)areas.push({id:"z2",type:"s2",n:1,sec:2,pts:dwCopy(d.zoneTo.points)});
  if(!vc)(d.extraZones||[]).forEach((x,i)=>{
    const n=areas.filter(a=>a.type===x.type).length+1;
    areas.push({id:"z"+(i+1),type:x.type,n,pts:dwCopy(x.points),...dwZoneMetaOf(x),...rc(x,x.points)});
  });
  const os=d.objectSize||{},pw=d.plateWidth||{},has=d.sens!=null&&d.sens!==""&&Number.isFinite(+d.sens),sd=dwSensDef(d);
  // Зона, которую окно этого вида не показывает (у линии — область, у остальных — линия), остаётся как есть (zother)
  return{areas,zraw:z?.shape==="rect"?JSON.parse(JSON.stringify(z)):null,zother:z&&!wdz&&(lc?!line:line)?JSON.parse(JSON.stringify(z)):null,line:line?dwCopy(z.points):null,lmeta:line?dwZoneMetaOf(z):{name:"",desc:""},dir:d.direction||"both",
    min:(os.min||[0,0]).slice(),max:(os.max||[1,1]).slice(),minAt:[.1,.97],maxAt:[.5,.97],
    sens:has?+d.sens:sd,sensNo:!has,sensDef:sd,delay:d.minDurationSec??0,classes:dwCls(d.classes),conf:d.confidence??60,
    count:d.crowdMin??4,hold:d.crowdHoldSec??10,stay:d.stillSec??60,pw:[pw.min??0,pw.max??1],arc:dwArcOf(d),rule:dwRuleOf(d),
    subs:dwSubUnits(d).filter(s=>DW_SUBN[s.props?.subdetectorKind]).map(dwSubFromUnit),
    // Счёт людей в помещении: нет поля — выключен, порог 10000, начальное число 0
    vc:{on:d.indoorCount===true,max:d.indoorMax??10000,start:d.indoorStart??0},
    // Рейки и расчёт по рейкам (профиль 1.10); место рамки человека на кадре — только окно; сектора и шкала (профиль 1.15): нет поля — null
    rods:dwRodsOf(d),ocal:d.objectCalibration===true,hsAt:[.3,.96],pc:dwPcOf(d),wl:dwWlOf(d),
    // Тонкая настройка: поля схемы как есть; нет поля — undefined
    fine:Object.fromEntries(["cameraPosition","detectUnattendedObjects","minTriggers","scanWindow","similarSearch","similarTrackSec","humanSize","speedCalibArea","analysisFps","alarmEndSec","frameWidth","abandonedSensitivity","objectSpeed","autoSensitivity","longTimeUnattended","longTimeIdleSec","stopTimeSec","stopWaitSec","checkLists","lists","externalRecognizer","biometricData"].map(f=>[f,d[f]==null?undefined:JSON.parse(JSON.stringify(d[f]))]))};
}
// Поля зоны сверх shape и points (название, описание, передняя сторона…): остаются у зоны при правке
function dwZoneRaw(z){if(!z)return null;const r=JSON.parse(JSON.stringify(z));delete r.shape;delete r.points;delete r.type;return Object.keys(r).length?r:null}
// Поддетектор: объект → модель. Нет поля — без группы, направление в обе стороны, скорость 0–500, смещение 15 × 10 %
function dwSubFromUnit(n){
  const p=n.props||{},kind=p.subdetectorKind,z=p.zone,ln=kind==="line"||kind==="stripe",def=dwSubNew(kind,n.name,n.id),xz=kind==="mask"?[]:p.extraZones||[];
  return{id:n.id,kind,name:n.name||"",on:p.enabled!==false,classes:dwCls(p.classes),
    area:{pts:!ln&&z?dwPolyOf(z)||def.area.pts:def.area.pts,raw:dwZoneRaw(z)},area2:kind==="a2a"?{pts:p.zoneTo?.points?dwCopy(p.zoneTo.points):def.area2.pts}:null,
    line:ln?(z?.shape==="line"&&z.points?.length>1?dwCopy(z.points):def.line):null,dir:p.direction||def.dir,
    width:p.width??5,show:p.showLine!==false,rmode:p.rangeMode||"in",maxc:p.maxObjects??null,cool:p.cooldownSec??1,cf:p.confirmFrames??1,
    time:p.timeSec??0,mode:p.timeMode||"gt",count:p.minObjects??3,
    spd:[p.speed?.min??0,p.speed?.max??500],grp:!!p.group,gn:p.group?.count??2,gh:p.group?.waitSec??2,off:[p.offset?.x??15,p.offset?.y??10],
    // Пробел F123: свой размер объекта (objectSize поддетектора); нет поля — размер детектора (size: null)
    size:p.objectSize?{min:(p.objectSize.min||[0,0]).slice(),max:(p.objectSize.max||[1,1]).slice()}:null,
    // Пробелы F119, F120, F137, F221: что искать (нет поля — оставленный, как в контракте); extraZones — «Область 2…N» (in) и
    // свои исключения (ex) у всех видов, кроме mask; остальные поля зоны (название, описание) остаются в raw
    lost:p.lostObjectType||"left",
    ex:xz.filter(x=>x.type==="ex").map((x,j)=>({id:"x"+(j+1),pts:dwCopy(x.points),raw:JSON.parse(JSON.stringify(x))})),
    // «Область 2…N» (in) — только у multi; у других видов in с сервера окно не показывает: xraw хранит их как были и отправляет назад
    xin:kind!=="multi"?[]:xz.filter(x=>x.type!=="ex").map((x,j)=>({id:"i"+(j+1),pts:dwCopy(x.points),raw:JSON.parse(JSON.stringify(x))})),
    xraw:kind==="multi"?[]:xz.filter(x=>x.type!=="ex").map(x=>JSON.parse(JSON.stringify(x))),lraw:ln?dwZoneRaw(z):null};
}
// Модель → свойства объекта. Лишнего нет: свойство, которое у вида не нужно или равно умолчанию, не уходит
// Сохранённая модель такой, какой её отдал сервер: области, которые окно привело к своей фигуре (adj), возвращаются к исходной зоне
function dwRawModel(s){
  if(!s.areas.some(a=>a.adj))return s;
  const m=dwClone(s);
  m.areas=m.areas.flatMap(a=>{if(!a.adj)return[a];if(a.adj.zother){m.zother=dwClone(a.adj.zother);return[]}const b={...a,pts:dwCopy(a.adj.pts)};delete b.adj;delete b.rect;return[b]});
  return m;
}
function dwDetProps(c,k,d){
  const o={};
  // Пробел F142: правило ONVIF Profile M — все значения формы одним объектом ruleParams
  if(c.rule)o.ruleParams={...c.rule};
  const zm=dwZm(d);
  if(k==="other"&&!zm)return o;
  if(k==="visitors")return dwVcProps(c,d);
  if(k==="people"){if(dwHas(d,"peopleZone")&&(c.pc||d.peopleZone!=null))o.peopleZone=c.pc?{rect:dwCopy(c.pc.rect),entryDeg:c.pc.a.slice()}:null;return o}
  if(k==="water"){const w=c.wl;if(dwHas(d,"waterGauge")&&(w||d.waterGauge!=null))o.waterGauge=w?{scale:dwCopy(w.scale),eventLine:dwCopy(w.top),warningLine:dwCopy(w.bot),max:w.maxTop,min:w.minBot,step:w.step,visibleMin:w.visLo,visibleMax:w.visHi}:null;return o}
  // Линия A–B в zone — у пересечения линии и у запрещённого направления (область — extraZones in)
  const ln=k==="linecross"||!!zm?.line,ins=c.areas.filter(a=>a.type==="in"),first=ln?null:ins[0],rest=c.areas.filter(a=>a!==first);
  // Прямоугольник, который не трогали, остаётся прямоугольником; нарисованный в режиме «прямоугольники» уходит как rect из двух углов
  const box=a=>{const[[x0,y0],,[x1,y1]]=dwRectPts(a.pts);return[[x0,y0],[x1,y1]]};
  const zone=ln?(c.line?dwZoneMetaPut({shape:c.line.length>2?"polyline":"line",points:dwCopy(c.line)},c.lmeta):c.zother?JSON.parse(JSON.stringify(c.zother)):null)
    :first?dwZoneMetaPut(c.zraw&&first.front==null&&!first.cross&&JSON.stringify(dwPolyOf(c.zraw))===JSON.stringify(first.pts)?JSON.parse(JSON.stringify(c.zraw)):first.rect?{shape:"rect",points:box(first)}:{shape:"polygon",points:dwCopy(first.pts)},first):c.zother?JSON.parse(JSON.stringify(c.zother)):null;
  o.zone=zone;
  // extraZones.shape (профиль 1.18): у нейроклассификатора каждая область называет фигуру; прямоугольник — четыре угла по осям
  if(dwHas(d,"extraZones"))o.extraZones=rest.length?rest.map(a=>dwZoneMetaPut(zm?.rect==="pick"?{type:a.type,shape:a.rect?"rect":"polygon",points:a.rect?dwRectPts(a.pts):dwCopy(a.pts)}:{type:a.type,points:dwCopy(a.pts)},a)):null;
  if(ln&&dwHas(d,"direction"))o.direction=c.dir;
  // Остальное у семейств вида other окно по-прежнему не пишет; исключение — поля тонкой настройки своего analyticsKind (ak)
  if(k==="other"){if(c.fine)DW_FINE.forEach(x=>{if(!x.ak||x.ak!==d.analyticsKind||!x.fam.includes(k)||!dwHas(d,x.f))return;const v=c.fine[x.f];if(v!==undefined)o[x.f]=v;else if(d[x.f]!=null)o[x.f]=null});return o}
  if(DW_SIZE.has(k)&&dwHas(d,"objectSize")){
    const s={};if(c.min[0]||c.min[1])s.min=c.min.slice();if(c.max[0]!==1||c.max[1]!==1)s.max=c.max.slice();
    o.objectSize=Object.keys(s).length?s:null;
  }
  // Чувствительности у объекта нет: она уходит, только когда пользователь сдвинул ползунок с показанного умолчания
  if((k==="motion"||k==="tracker")&&!(c.sensNo&&c.sens===c.sensDef))o.sensitivity=Math.round(c.sens);
  if(k==="motion"&&dwHas(d,"minDurationSec"))o.minDurationSec=c.delay;
  if((k==="linecross"||k==="neural")&&dwHas(d,"classes"))o.classes=c.classes.slice();
  if((k==="neural"||k==="lpr")&&dwHas(d,"confidence"))o.confidence=c.conf;
  if(k==="lpr"&&dwHas(d,"plateWidth")){const s={};if(c.pw[0]>0)s.min=c.pw[0];if(c.pw[1]<1)s.max=c.pw[1];o.plateWidth=Object.keys(s).length?s:null}
  if(k==="crowd"){if(dwHas(d,"crowdMin"))o.crowdMin=c.count;if(dwHas(d,"crowdHoldSec"))o.crowdHoldSec=c.hold}
  if(k==="abandoned"&&dwHas(d,"stillSec"))o.stillSec=c.stay;
  // Рейки: пустой список снимает поле, расчёт по рейкам уходит, когда он включён или уже есть на сервере
  if(dwRodsOn(d)){if(c.rods.length||d.levelingRods!=null)o.levelingRods=c.rods.length?c.rods.map(r=>({points:dwCopy(r.pts),heightM:r.h})):null;if(dwHas(d,"objectCalibration")&&(c.ocal||d.objectCalibration!=null))o.objectCalibration=c.ocal}
  // «Архив и показ» (0.13.0): уходит только значение не по умолчанию; возврат к умолчанию снимает поле (null в правке)
  if(c.arc)DW_ARC_F.forEach(([f,,,def])=>{if(DW_ARC_K.has(k)&&dwHas(d,f)&&c.arc[f]!==def)o[f]=c.arc[f]});
  // Тонкая настройка: поле семейства уходит, когда задано; снятое — null
  if(c.fine)DW_FINE.forEach(x=>{if(x.t==="stream"||!x.fam.includes(k)||!dwHas(d,x.f))return;const v=c.fine[x.f];if(v!==undefined)o[x.f]=v;else if(d[x.f]!=null)o[x.f]=null});
  return o;
}
// Счётчик посетителей: модель → свойства. Область 1 — zone (прямоугольник, который не трогали, остаётся прямоугольником),
// область 2 — zoneTo; счёт людей — indoorCount, indoorMax, indoorStart
function dwVcProps(c,d){
  const o={},a=c.areas.find(x=>x.sec===1),b=c.areas.find(x=>x.sec===2);
  o.zone=a?(c.zraw&&JSON.stringify(dwPolyOf(c.zraw))===JSON.stringify(a.pts)?dwClone(c.zraw):{shape:"polygon",points:dwCopy(a.pts)}):c.zother?dwClone(c.zother):null;
  if(dwHas(d,"zoneTo"))o.zoneTo=b?{points:dwCopy(b.pts)}:null;
  if(dwHas(d,"indoorCount"))o.indoorCount=c.vc.on;
  if(dwHas(d,"indoorMax"))o.indoorMax=c.vc.max;
  if(dwHas(d,"indoorStart"))o.indoorStart=c.vc.start;
  return o;
}
// Сектор точки: 1 или 2; вне обоих — 0
function dwVcSec(c,[x,y]){for(const a of c.areas)if(a.sec&&dwIn(a.pts,x,y))return a.sec;return 0}
// Пробел F136: у «Множества объектов» начало диапазона не выше конца. Ошибка — под полем, «Применить» с ней не отправляет (как nnProblem)
function dwSubRangeBad(s){return s.kind==="multi"&&s.maxc!=null&&s.count>s.maxc}
// Число выше trackedObjectsMax родителя (пришло с сервера) тоже не пускает «Применить»
function dwCapPhrase(cap,fix){const one=cap%10===1&&cap%100!==11;return i18n(fix?(one?"Детектор следит не больше чем за {n} объектом одновременно. Уменьшить число до {n}.":"Детектор следит не больше чем за {n} объектами одновременно. Уменьшить число до {n}."):(one?"Детектор следит не больше чем за {n} объектом одновременно. Консоль поставила {n}.":"Детектор следит не больше чем за {n} объектами одновременно. Консоль поставила {n}.")).replaceAll("{n}",cap)}
function dwSubProblem(n){
  if(dwC(n).subs.some(dwSubRangeBad))return{t:"Начало диапазона больше конца."};
  const cap=Number.isInteger(n.trackedObjectsMax)?n.trackedObjectsMax:null;
  if(cap!=null&&dwC(n).subs.some(s=>s.kind==="multi"&&(s.count>cap||(s.maxc??0)>cap)))return{t:dwCapPhrase(cap,true)};
  return null;
}
function dwSubProps(s,k){
  const o={enabled:s.on};
  o.zone=dwSubLn(s)?{...(s.lraw||{}),shape:"line",points:dwCopy(s.line)}:{...(s.area.raw||{}),shape:"polygon",points:dwCopy(s.area.pts)};
  if(s.kind==="a2a")o.zoneTo={points:dwCopy(s.area2.pts)};
  // Умолчание не уходит: нет поля — у полосы both, у перехода из области в область ab, ширина 5, линия видна
  if(s.kind==="line"||s.kind==="stripe"&&s.dir!=="both"||s.kind==="a2a"&&s.dir!=="ab")o.direction=s.dir;
  if(s.kind==="stripe"&&s.width!==5)o.width=s.width;
  if(dwSubLn(s)&&s.show===false)o.showLine=false;
  if(s.kind==="dwell"||s.kind==="a2a")o.timeMode=s.mode;
  if(["dwell","a2a","stop","abandoned"].includes(s.kind))o.timeSec=s.time;
  if(s.kind==="multi"){
    o.minObjects=s.count;
    // Нет поля — без верхней границы, «В диапазоне», пауза 1 с, 1 кадр
    if(s.maxc!=null)o.maxObjects=s.maxc;
    if(s.rmode!=="in")o.rangeMode=s.rmode;
    if(s.cool!==1)o.cooldownSec=s.cool;
    if(s.cf!==1)o.confirmFrames=s.cf;
  }
  // Пробел F123: классы объектов — и у поддетектора детектора движения, как в Axxon One
  if(s.kind!=="mask")o.classes=s.classes.slice();
  if(s.kind==="abandoned")o.lostObjectType=s.lost;
  if(s.kind!=="mask"){
    const xz=[...(s.xraw||[]),...(s.xin||[]).map(x=>({...(x.raw||{}),type:"in",points:dwCopy(x.pts)})),...(s.ex||[]).map(x=>({...(x.raw||{}),type:"ex",points:dwCopy(x.pts)}))];if(xz.length)o.extraZones=xz;
  }
  if(s.kind!=="mask"){
    if(s.spd[0]!==0||s.spd[1]!==500)o.speed={min:s.spd[0],max:s.spd[1]};
    if(s.off[0]!==15||s.off[1]!==10)o.offset={x:s.off[0],y:s.off[1]};
    if(s.grp)o.group={count:s.gn,waitSec:s.gh};
    if(s.size)o.objectSize={min:s.size.min.slice(),max:s.size.max.slice()};
  }
  return o;
}
// Что изменилось: свойство из новой модели, которое отличается от сохранённой, или null — убрать. Merge Patch
// Вложенный объект (objectSize, plateWidth, speed…) сливается по ключам: убранный ключ уходит как null, массив заменяется целиком.
// Тот же помощник считает правку своей страницы подсистемы (suiDiff)
function dwPropsPatch(now,was){
  const out={},ne=(a,b)=>JSON.stringify(a)!==JSON.stringify(b),obj=x=>x!==null&&typeof x==="object"&&!Array.isArray(x),own=(o,f)=>Object.prototype.hasOwnProperty.call(o,f);
  new Set([...Object.keys(now),...Object.keys(was)]).forEach(f=>{
    if(!ne(now[f],was[f]))return;
    if(!own(now,f)||now[f]===undefined){out[f]=null;return}
    if(obj(now[f])&&obj(was[f])){const d=dwPropsPatch(now[f],was[f]);if(Object.keys(d).length)out[f]=d;return}
    out[f]=now[f];
  });
  return out;
}
const dw={cfg:{},saved:{},sig:{},sent:{},T:1800,tsp:1,per:15,ap:{},now:null,shown:-1,sj:"",
  lay:{geo:true,obj:true,trk:true,why:true,size:false},freeze:false,sel:null,tool:null,drag:false,raf:0,last:0,id:null,memo:new Map(),soon:0};
const dwClone=x=>JSON.parse(JSON.stringify(x));
function dwRng(seed){let s=seed>>>0;return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296}}
// Подпись состояния объекта: меняется, когда пришла новая версия детектора или поддетектора, или записи дочитаны
function dwSig(d){return[hwVer.get(d.id),dwKindOf(d),d._row?1:0,dwSubUnits(d).map(s=>s.id+":"+hwVer.get(s.id)+(s._row?"r":"")).join(",")].join("|")}
// Что сервер знает о записи, а пользователь не правит: всегда из свежей модели. Что только у окна (рамки размеров) — из черновика
const DW_SRV=new Set(["zraw","zother","sensNo","sensDef"]),DW_UI=new Set(["minAt","maxAt","hsAt"]);
// Черновик c поверх свежей модели, как hwFresh у карточки: поле, которое пользователь изменил (c ≠ base), остаётся из
// черновика, остальное берёт свежее значение. Поддетекторы — по id: новый на сервере добавляется; ушедший с сервера уходит,
// если пользователь его не трогал; удалённый пользователем остаётся удалённым; созданный в черновике остаётся.
// Черновик меняется на месте: на него ссылаются открытая правка на кадре и поля панели
function dwRebase(c,base,fresh){
  const ne=(a,b)=>JSON.stringify(a)!==JSON.stringify(b),cp=v=>v===undefined?undefined:dwClone(v);
  Object.keys(fresh).forEach(k=>{if(k!=="subs"&&!DW_UI.has(k)&&(DW_SRV.has(k)||!ne(c[k],base[k])))c[k]=cp(fresh[k])});
  const B=new Map(base.subs.map(x=>[x.id,x])),F=new Map(fresh.subs.map(x=>[x.id,x])),out=[];
  c.subs.forEach(x=>{
    const b=B.get(x.id),f=F.get(x.id);
    if(!b){out.push(x);return}
    const touched=ne(x,b);
    // Поле, которое пользователь изменил, — из черновика, остальные — с сервера
    if(f){if(!touched){out.push(dwClone(f));return}const y=dwClone(f);Object.keys(x).forEach(key=>{if(ne(x[key],b[key]))y[key]=cp(x[key])});out.push(y)}
    else if(touched)out.push(x);
  });
  fresh.subs.forEach(f=>{if(!B.has(f.id)&&!out.some(x=>x.id===f.id))out.push(dwClone(f))});
  c.subs=out;
}
function dwSync(d){
  const id=d.id,sig=dwSig(d),sent=dw.sent[id],old=dw.cfg[id];
  // Операция плана кончилась. Все шаги прошли — черновик берёт то, что на сервере (поддетектор, который создаёт шаг, кэш
  // может получить позже: тогда он придёт как новый). Не все — черновик с «Применить» возвращается поверх того, что теперь
  // на сервере: что операция успела записать, совпадает с сервером, а что не записала, снова в плане
  if(sent&&sent.q.finished&&old){
    delete dw.sent[id];
    const q=sent.q,bad=q.fail>0||q.steps.some(s=>s.ops.some(o=>o.state==="cancel")),fresh=dwFromUnit(d),prev=dw.saved[id];
    fresh.minAt=old.minAt;fresh.maxAt=old.maxAt;
    dw.sig[id]=sig;dw.saved[id]=fresh;
    if(!bad){dwRebase(old,dwClone(old),fresh);return}
    const ops=q.apiOps||[],draft=dwClone(sent.draft),ne=(a,b)=>JSON.stringify(a)!==JSON.stringify(b);
    // Шаг создал поддетектор: он придёт с uid сервера, его черновик под временным id больше не нужен
    draft.subs=draft.subs.filter(x=>!sent.made.some(([i,sid])=>sid===x.id&&ops[i]?.state==="ok"));
    // Черновик с «Применить» возвращается в поля, которые с тех пор не правили (в них сейчас то, что отдавал сервер)
    Object.keys(draft).forEach(k=>{if(!DW_UI.has(k)&&(!prev||!ne(old[k],prev[k])))old[k]=draft[k]});
    dwRebase(old,sent.base,fresh);
    return;
  }
  if(old&&dw.sig[id]===sig)return;
  const fresh=dwFromUnit(d),was=dw.saved[id];
  if(old){fresh.minAt=old.minAt;fresh.maxAt=old.maxAt}
  dw.sig[id]=sig;dw.saved[id]=fresh;
  // Область, которую окно привело к своей фигуре (adj), в сохранённой модели помечена, в черновике — нет: так «Применить» видит правку
  if(!old||!was){dw.cfg[id]=dwClone(fresh);dw.cfg[id].areas.forEach(a=>{delete a.adj});return}
  // Идёт операция плана: окно только для чтения, черновик берёт то, что отдал сервер (создаваемый поддетектор
  // получит uid сервера). Иначе правки
  // пользователя остаются поверх новой сохранённой модели, а чужие изменения других полей приходят в черновик
  dwRebase(old,dw.sent[id]?dwClone(old):was,fresh);
}
// Поддетекторы детектора читаются полными записями: в строке дерева — только краткие свойства. Одно чтение на детектор;
// дочитывание — и когда в кэше появились новые краткие записи
const dwLoaded=new Set(),dwBusy=new Set();
async function dwSubsEnsure(id){
  const d=detNodeOf(id);if(!d||!dwHasSubs(d)||dwBusy.has(id))return;
  if(dwLoaded.has(id)&&!dwSubUnits(d).some(s=>s._row))return;
  dwBusy.add(id);
  try{
    const list=await unitsAll({parentId:id,implements:"vms.subdetector/1"});
    list.forEach(u=>{const f=find(u.uid);if(f){hwApplySchema(u);delete f.n._row}else hwAddUnits([u])});
    if(!dwSubUnits(d).length)d._more=false;
  }catch(e){}
  dwLoaded.add(id);dwBusy.delete(id);
  treeMatchCache.clear();searchMatchCache.clear();renderTreeSoon();
  if(sel===id&&app==="hw")gear();
}
function dwC(d){if(d._dcv)return dcVirtModel(d);dwSync(d);return dw.cfg[d.id]}
function dwSaved(d){if(d._dcv)return dcVirtBase(d);dwSync(d);return dw.saved[d.id]}
// Правки самого детектора: строка правила детектора (пункт D9) ленту сработок не меняет
function dwChanged(d){return dwDiffRows(d).some(r=>r.keys[0]!=="drule")}
// ── Почему объект не считается: первая причина по порядку проверок ──
// Проверки детектора по порядку: на них строятся причина на рамке (вариант A) и воронка отсева (вариант B)
function dwChecks(c,k){
  const L=[],ins=c.areas.filter(a=>a.type==="in"),exs=c.areas.filter(a=>a.type==="ex");
  // Счётчик посетителей считает людей в двух секторах
  if(k==="visitors")return[{key:"zone",out:"вне областей",pass:"В области",fail:()=>"вне областей",f:(o,p)=>dwVcSec(c,p)>0},{key:"cls",out:"не человек",pass:"Человек",fail:()=>"не человек",f:o=>o.cls==="person"}];
  if(ins.length)L.push({key:"zone",out:"вне зоны",pass:"В зоне",fail:()=>"вне зоны",f:(o,[x,y])=>ins.some(a=>dwIn(a.pts,x,y))});
  if(exs.length)L.push({key:"ex",out:"в зоне исключения",pass:"Не в исключении",fail:()=>"в зоне исключения",f:(o,[x,y])=>!exs.some(a=>dwIn(a.pts,x,y))});
  if(k==="lpr")L.push({key:"size",out:"номер не той ширины",pass:"Номер нужной ширины",fail:o=>o.pw<c.pw[0]?"номер мельче минимума":"номер крупнее максимума",f:o=>o.pw>=c.pw[0]&&o.pw<=c.pw[1]});
  else if(DW_SIZE.has(k))L.push({key:"size",out:"не того размера",pass:"Нужного размера",fail:o=>o.w<c.min[0]||o.h<c.min[1]?"меньше мин. размера":"больше макс. размера",f:o=>!(o.w<c.min[0]||o.h<c.min[1]||o.w>c.max[0]||o.h>c.max[1])});
  if(k==="motion"||k==="tracker")L.push({key:"sens",out:"слабое движение",pass:"Движение сильнее порога",fail:()=>"слабое движение",f:o=>o.str>=1-c.sens/100});
  if(k==="linecross"||k==="neural")L.push({key:"cls",out:"класс не выбран",pass:"Нужный класс",fail:()=>"класс не выбран",f:o=>c.classes.includes(o.cls)});
  if(k==="crowd")L.push({key:"cls",out:"не человек",pass:"Человек",fail:()=>"не человек",f:o=>o.cls==="person"});
  if(k==="neural"||k==="lpr")L.push({key:"conf",out:"нейросеть не уверена",pass:"Нейросеть уверена",fail:o=>`уверенность ${Math.round(o.conf*100)}% < ${c.conf}%`,f:o=>o.conf*100>=c.conf});
  return L;
}
function dwHidden(k,o){return(!DW_PIX.has(k)&&o.cls==="noise")||(k==="lpr"&&o.cls!=="car")}
function dwFail(c,k,o,pos){if(dwHidden(k,o))return{key:"hide",text:"hide"};for(const ch of dwChecks(c,k))if(!ch.f(o,pos))return{key:ch.key,text:ch.fail(o)};return null}
function dwWhy(c,k,o,pos){return dwFail(c,k,o,pos)?.text||""}
function dwDirOk(dir,s){return dir&&(s==="both"||(s==="ab")===(dir>0))}
function dwObjFires(c,k,o){
  const out=[];let run=0,prev=null,fired=false,still=0;const ss={};
  for(let t=Math.ceil(o.t0);t<=o.t1;t++){
    const pos=dwAt(o,t);if(!pos)continue;
    const why=dwWhy(c,k,o,pos);
    if(k==="motion"){run=why?0:run+1;if(!fired&&run>=Math.max(1,c.delay)){fired=true;out.push({t})}}
    else if(k==="neural"||k==="lpr"){if(!why&&!fired){fired=true;out.push({t})}}
    else if(k==="linecross"){if(prev&&!why&&c.line&&dwDirOk(dwCross(c.line,prev,pos),c.dir))out.push({t})}
    // Переход из области 1 в область 2 — выход, из области 2 в область 1 — вход
    else if(k==="visitors"){if(!why){const s=dwVcSec(c,pos);if(s&&ss.vs&&s!==ss.vs)out.push({t,vc:s===2?"out":"in"});if(s)ss.vs=s}}
    else if(k==="abandoned"){const mv=prev?Math.hypot(pos[0]-prev[0],pos[1]-prev[1]):1;still=!why&&mv<.002?still+1:0;if(!fired&&still>=c.stay){fired=true;out.push({t})}}
    if(DW_SUBP.has(k)&&!why&&c.subs.length)dwSubStep(c,k,o,t,pos,prev,ss,out);
    prev=pos;
  }
  return out;
}
// Шаг поддетекторов за одну секунду: у каждого поддетектора своё состояние по объекту
function dwSubStep(c,k,o,t,pos,prev,ss,out){
  if(dwMasked(c,pos))return;
  const[x,y]=pos,v=prev?Math.hypot(x-prev[0],y-prev[1])*100:0;
  c.subs.forEach(s=>{
    if(!s.on||s.kind==="mask"||s.kind==="multi")return;
    // Объект в исключении поддетектора не считается — у всех видов, кроме mask
    if(s.ex?.some(q=>dwIn(q.pts,x,y)))return;
    if(s.kind==="abandoned"?DW_ALL.includes(o.cls)&&!s.classes.includes(o.cls)||c.fine?.detectUnattendedObjects===false||s.lost==="taken":DW_ALL.includes(o.cls)&&!s.classes.includes(o.cls))return;
    if(prev&&(v<s.spd[0]||v>s.spd[1]))return;
    if(s.size&&(o.w<s.size.min[0]||o.h<s.size.min[1]||o.w>s.size.max[0]||o.h>s.size.max[1]))return;
    const st=ss[s.id]||(ss[s.id]={in:null,run:0,done:false,a1:null,in2:false});
    const fire=()=>out.push({t,sub:s.id});
    if(s.kind==="stripe"&&s.width>0){
      // Полоса: объект вошёл в полосу с одной стороны оси и вышел с другой — от края до края; полоса — width % высоты кадра
      const[a,b]=s.line.map(([px,py])=>[px*DW_X,py*DW_Y]),dx=b[0]-a[0],dy=b[1]-a[1],L=Math.hypot(dx,dy)||1,qx=x*DW_X-a[0],qy=y*DW_Y-a[1];
      const dist=(dx*qy-dy*qx)/L,tt=(dx*qx+dy*qy)/(L*L),hw=s.width/100*DW_Y/2,tin=tt>=0&&tt<=1,inb=tin&&Math.abs(dist)<=hw,was=!!st.inb;
      if(inb)st.inb=true;
      else if(!tin){st.inb=false;st.side=0}
      else{const cur=Math.sign(dist);
        if(was&&st.side&&cur!==st.side){if(dwDirOk(st.side<0?1:-1,s.dir))fire()}
        else if(!was&&prev&&dwDirOk(dwCross(s.line,prev,pos),s.dir))fire();
        st.inb=false;st.side=cur}
      return;
    }
    if(dwSubLn(s)){if(prev&&dwDirOk(dwCross(s.line,prev,pos),s.dir))fire();return}
    const inA=dwIn(s.area.pts,x,y);
    if(s.kind==="a2a"){
      // Направление: ab — из области 1 в 2, ba — обратно, both — в обе стороны
      const dirs=s.dir==="ba"?[[s.area2,s.area]]:s.dir==="both"?[[s.area,s.area2],[s.area2,s.area]]:[[s.area,s.area2]];
      dirs.forEach(([A,B],i)=>{
        const ia=dwIn(A.pts,x,y),ib=dwIn(B.pts,x,y);if(ia)st["a"+i]=t;
        if(ib&&!st["b"+i]&&!ia&&st["a"+i]!=null){const dt=t-st["a"+i];if(!s.time||(s.mode==="lt"?dt<s.time:dt>s.time))fire();st["a"+i]=null}
        st["b"+i]=ib;
      });
      return;
    }
    if(s.kind==="enter"&&inA&&st.in===false)fire();
    if(s.kind==="exit"&&!inA&&st.in===true)fire();
    if(s.kind==="move"){if(inA&&v>.05&&!st.done){st.done=true;fire()}if(!inA)st.done=false}
    if(s.kind==="stop"||s.kind==="abandoned"){st.run=inA&&prev&&v<.2?st.run+1:0;if(st.run>=Math.max(1,s.time)&&!st.done){st.done=true;fire()}if(!st.run)st.done=false}
    if(s.kind==="dwell"){
      if(inA){st.run++;if(s.mode==="gt"&&st.run===Math.max(1,s.time))fire()}
      else if(st.in){if(s.mode==="lt"&&st.run<s.time)fire();if(s.mode==="eq"&&Math.abs(st.run-s.time)<=1)fire();st.run=0}
    }
    st.in=inA;
  });
}
// Сработки за час: память на 6 последних наборов настроек, чтобы ползунок не пересчитывал одно и то же
function dwEval(c,k){
  const key=k+JSON.stringify(c);if(dw.memo.has(key))return dw.memo.get(key);
  const sc=dwScene(),fires=[],byObj=new Map();
  if(k==="crowd"){
    let run=0,armed=true;
    for(let t=0;t<DW_T;t++){
      let n=0;for(const o of sc){if(o.t0>t)break;if(o.cls!=="person"||t>o.t1)continue;const pos=dwAt(o,t);if(pos&&!dwWhy(c,k,o,pos))n++}
      if(n>=c.count){run++;if(armed&&run>=c.hold){armed=false;fires.push({t,n})}}else{run=0;armed=true}
    }
  }else if(k!=="other"||c.subs.length)sc.forEach(o=>dwObjFires(c,k,o).forEach(f=>{f.o=o;fires.push(f);if(!byObj.has(o.id))byObj.set(o.id,[]);byObj.get(o.id).push(f)}));
  // «Множество объектов» считает объекты всей сцены, а не один объект
  if(DW_SUBP.has(k))c.subs.filter(s=>s.on&&s.kind==="multi").forEach(s=>{
    let armed=true;
    for(let t=0;t<DW_T;t++){
      let n=0;for(const o of sc){if(o.t0>t)break;if(t>o.t1||(k!=="motion"&&!s.classes.includes(o.cls)))continue;const pos=dwAt(o,t);if(pos&&dwSubAreas(s).some(p=>dwIn(p,pos[0],pos[1]))&&!s.ex.some(q=>dwIn(q.pts,pos[0],pos[1]))&&!dwMasked(c,pos)&&!dwWhy(c,k,o,pos))n++}
      // «В диапазоне»: от count до maxc (нет верхней границы — без неё); «Вне диапазона» — наоборот
      const inR=n>=s.count&&(s.maxc==null||n<=s.maxc);
      if(s.rmode==="out"?!inR:inR){if(armed){armed=false;fires.push({t,n,sub:s.id})}}else armed=true;
    }
  });
  fires.sort((a,b)=>a.t-b.t);
  // Счёт людей в помещении: от начального числа, вход +1, выход −1; число стало выше порога — событие indoor.over
  if(k==="visitors"&&c.vc.on){let n=c.vc.start;const over=[];fires.forEach(f=>{if(!f.vc)return;const was=n;n=Math.max(0,n+(f.vc==="in"?1:-1));if(n>c.vc.max&&was<=c.vc.max)over.push({t:f.t,n,over:true})});fires.push(...over);fires.sort((a,b)=>a.t-b.t)}
  const r={fires,byObj};
  dw.memo.set(key,r);if(dw.memo.size>6)dw.memo.delete(dw.memo.keys().next().value);
  return r;
}
function dwClock(t){return new Date(DW_T0+t*1000).toLocaleTimeString("ru-RU",{hour12:false})}
// ── Карточка ──
// Фокус кадра — объект, открытый в панели: детектор, поддетектор или список поддетекторов («subs»)
function dwFocusKey(d,c){if(!dwHasSubs(d)||!c.subs.length)return"det";if(dw.subSel&&c.subs.some(s=>s.id===dw.subSel))return dw.subSel;return dwPtab()==="sub"?"subs":"det"}
// Наведение на чип подсвечивает бледные зоны этого объекта на кадре: видно, что он даёт, без смены фокуса
function dwFocusHov(k){dw.foHov=k||null;dwRoot()?.querySelectorAll(".dw-ov .dim.hov").forEach(e=>e.classList.remove("hov"));if(k)dwRoot()?.querySelectorAll(`.dw-ov .dim[data-fo="${CSS.escape(k)}"]`).forEach(e=>e.classList.add("hov"))}
// Кадр-заглушка: здание с дверью, дерево слева, тротуар, дорога и парковка справа
function dwSceneSvg(){return`<svg class="dw-scene" viewBox="0 0 ${DW_X} ${DW_Y}" preserveAspectRatio="none" aria-hidden="true">${dwSceneInner()}</svg>`}
function dwSceneInner(){
  return`
    <rect width="160" height="52" fill="#2b3647"/><rect x="0" y="0" width="160" height="14" fill="#3a475c"/>
    <rect x="30" y="12" width="70" height="42" fill="#4a586d"/><rect x="44" y="40" width="8" height="15" fill="#20262f"/>
    ${[36,58,70,82,92].map(x=>`<rect x="${x}" y="20" width="6" height="7" fill="#8ea3bc" opacity=".55"/><rect x="${x}" y="31" width="6" height="6" fill="#8ea3bc" opacity=".4"/>`).join("")}
    <rect x="108" y="22" width="40" height="32" fill="#53627a"/>
    <rect y="52" width="160" height="16" fill="#5a6370"/><rect y="68" width="160" height="22" fill="#363c45"/>
    <path d="M0 79 H160" stroke="#c8ced6" stroke-width=".6" stroke-dasharray="6 5"/>
    <rect x="124" y="64" width="36" height="12" fill="#3f4651"/>${[128,136,144,152].map(x=>`<path d="M${x} 64 v12" stroke="#c8ced6" stroke-width=".4"/>`).join("")}
    <rect x="95" y="59" width="12" height="2" fill="#7a5b3c"/><rect x="96" y="61" width="1" height="3" fill="#7a5b3c"/><rect x="105" y="61" width="1" height="3" fill="#7a5b3c"/>
    <rect x="13" y="38" width="3" height="18" fill="#5b4632"/><ellipse cx="14.5" cy="34" rx="12" ry="11" fill="#3f6b45"/><ellipse cx="9" cy="40" rx="7" ry="6" fill="#4c7d52"/><ellipse cx="20" cy="29" rx="7" ry="6" fill="#4c7d52"/>`;
}
const dwP=([x,y])=>`${(x*DW_X).toFixed(1)},${(y*DW_Y).toFixed(1)}`;
// dir "off" — направления нет в версии сервера (правило 2 версии профиля): только линия, без стрелки и сторон A и B.
// Пробелы F131, F132, F200, F201: линия из 2 и больше точек (zone.shape polyline). Стрелки направления — у каждого
// отрезка, стороны A и B подписаны у каждого отрезка: так видно, куда «вперёд» на каждом изгибе. У выбранной линии детектора — «+» в середине каждого отрезка
// st — состояние редактора вне окна (мастер: dweHtml карточки детектора): sel — ключ выбранной фигуры, pt — {b,i}, tool, noMid.
// Без st — окно детектора (dw)
function dwLineSvg(l,dir,id,col,name,st){
  const S=st||dw;
  const P=l.map(([x,y])=>[x*DW_X,y*DW_Y]),s=7;
  const head=(p,q)=>{const L=Math.hypot(q[0]-p[0],q[1]-p[1])||1,ux=(q[0]-p[0])/L,uy=(q[1]-p[1])/L;return`<path d="M${q[0]-ux*3-uy*2} ${q[1]-uy*3+ux*2} L${q[0]} ${q[1]} L${q[0]-ux*3+uy*2} ${q[1]-uy*3-ux*2}" fill="none" stroke="${col}" stroke-width=".9"/>`};
  let dirs="";
  if(dir!=="off")for(let i=0;i<P.length-1;i++){
    const a=P[i],b=P[i+1],dx=b[0]-a[0],dy=b[1]-a[1],L=Math.hypot(dx,dy)||1,nx=-dy/L,ny=dx/L,ss=P.length>2?Math.min(s,L*.8):s,m=[(a[0]+b[0])/2,(a[1]+b[1])/2],p0=[m[0]-nx*ss,m[1]-ny*ss],p1=[m[0]+nx*ss,m[1]+ny*ss];
    const arr=dir==="ba"?head(p1,p0):dir==="both"?head(p0,p1)+head(p1,p0):head(p0,p1);
    const lb=(p,t,sg)=>`<text class="dw-tx" x="${(p[0]+sg*nx*3).toFixed(1)}" y="${(p[1]+sg*ny*3+1).toFixed(1)}" text-anchor="middle">${t}</text>`;
    dirs+=`<line x1="${p0[0]}" y1="${p0[1]}" x2="${p1[0]}" y2="${p1[1]}" stroke="${col}" stroke-width=".9" stroke-dasharray="1.5 1"/>${arr}${lb(p0,"A",-1)+lb(p1,"B",1)}`;
  }
  const z=P[P.length-1],lsel=st?st.sel===id:id==="line"&&dw.sel==="line",pk=st||id!=="line"?id:"line:L";
  const mids=lsel&&!S.tool&&!S.noMid&&l.length<DW_PMAX?P.slice(0,-1).map((p,i)=>{const q=P[i+1],x=(p[0]+q[0])/2,y=(p[1]+q[1])/2;
    return`<g class="dw-mid" data-m="${st?pk:"line:L"}:${i}" style="--c:${col}"><title>${i18n("Добавить точку: щёлкнуть или тянуть")}</title><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.3"/><path d="M${(x-.75).toFixed(2)} ${y.toFixed(2)}h1.5M${x.toFixed(2)} ${(y-.75).toFixed(2)}v1.5"/></g>`}).join(""):"";
  return`<polyline class="dw-l${lsel?" sel":""}" data-b="${id}" points="${P.map(p=>p[0].toFixed(1)+","+p[1].toFixed(1)).join(" ")}" fill="none" stroke="${col}"/>
    ${dirs}
    ${name?`<text class="dw-tx" x="${(z[0]+1.5).toFixed(1)}" y="${(z[1]-1).toFixed(1)}">${escHtml(name)}</text>`:""}${mids}
    ${S.tool?"":P.map((p,i)=>{const on=S.pt&&S.pt.b===pk&&S.pt.i===i;return`<circle class="dw-hd${on?" on":""}" data-h="${pk}:${i}" cx="${p[0]}" cy="${p[1]}" r="${on?2.3:1.7}" style="--c:${col}"/>`}).join("")}`;
}
// Правка точек зоны (пробел C2 против Axxon One). Точек — от 3 до 64: столько принимает схема вида det (extraZones)
const DW_PMAX=64;
function dwHdSvg(b,i,p,col,r,st){
  const S=st||dw,on=S.pt&&S.pt.b===b&&S.pt.i===i;
  return`<circle class="dw-hd${on?" on":""}" data-h="${b}:${i}" cx="${(p[0]*DW_X).toFixed(1)}" cy="${(p[1]*DW_Y).toFixed(1)}" r="${on?r+.6:r}" style="--c:${col}"><title>${i18n("Точка")} ${i+1}. ${i18n("Правый щелчок удаляет точку.")}</title></circle>`;
}
// «+» в середине каждой стороны выбранной зоны: щелчок или протяжка добавляет точку
function dwMidSvg(pts,b,col){
  if(pts.length>=DW_PMAX)return"";
  return pts.map((p,i)=>{const q=pts[(i+1)%pts.length],x=(p[0]+q[0])/2*DW_X,y=(p[1]+q[1])/2*DW_Y;
    return`<g class="dw-mid" data-m="${b}:${i}" style="--c:${col}"><title>${i18n("Добавить точку: щёлкнуть или тянуть")}</title><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.3"/><path d="M${(x-.75).toFixed(2)} ${y.toFixed(2)}h1.5M${x.toFixed(2)} ${(y-.75).toFixed(2)}v1.5"/></g>`}).join("");
}
// Многоугольник, который пользователь рисует щелчками: точки, стороны и сторона к курсору
function dwPolySvg(st){
  const p=(st||dw).poly,col=p.type==="line"?"var(--dw-ln)":p.type==="ex"||p.type==="subx"?"var(--dw-ex)":p.type==="cal"?"var(--dw-cal)":p.type==="s2"?"var(--dw-s2)":"var(--dw-in)",all=p.q?[...p.pts,p.q]:p.pts,close=p.type!=="cal"&&p.type!=="line"&&p.pts.length>=3;
  return`<polyline class="dw-pl" points="${all.map(dwP).join(" ")}" style="--c:${col}"/>`+
    p.pts.map((q,i)=>`<circle class="dw-pd${i===0&&close?" first":""}" cx="${(q[0]*DW_X).toFixed(1)}" cy="${(q[1]*DW_Y).toFixed(1)}" r="${i===0&&close?2.2:1.3}" style="--c:${col}"/>`).join("");
}
// Пробелы F133, F202: передняя сторона — уголок от середины стороны к серединам соседних сторон, как в Axxon One
// (веб-клиент, frontEdge.ts); пересечение границы — стрелки поперёк каждой стороны: внутрь, наружу или в обе стороны
function dwZoneDecoSvg(a,col){
  const P=a.pts.map(([x,y])=>[x*DW_X,y*DW_Y]),n=P.length;if(n<3)return"";
  const at=i=>P[((i%n)+n)%n],mid=(p,q)=>[(p[0]+q[0])/2,(p[1]+q[1])/2];let h="";
  if(a.front!=null&&a.front<n){
    const f=a.front,m=mid(at(f),at(f+1)),pr=mid(at(f-1),at(f)),nx=mid(at(f+1),at(f+2)),p=at(f),q=at(f+1);
    h+=`<line x1="${p[0]}" y1="${p[1]}" x2="${q[0]}" y2="${q[1]}" stroke="${col}" stroke-width="1.6" pointer-events="none"/>`;
    h+=`<path d="M${pr[0].toFixed(1)} ${pr[1].toFixed(1)}L${m[0].toFixed(1)} ${m[1].toFixed(1)}L${nx[0].toFixed(1)} ${nx[1].toFixed(1)}" fill="none" stroke="${col}" stroke-width=".8" stroke-dasharray="2 1" pointer-events="none"/>`;
    // Подпись «передняя» у середины стороны, внутри зоны: по одному уголку человек сторону не находит (проход за человека)
    const cx=P.reduce((s,p)=>s+p[0],0)/n,cy=P.reduce((s,p)=>s+p[1],0)/n,dx=cx-m[0],dy=cy-m[1],L=Math.hypot(dx,dy)||1;
    h+=`<text class="dw-tx" x="${(m[0]+dx/L*5).toFixed(1)}" y="${(m[1]+dy/L*5+1).toFixed(1)}" text-anchor="middle" style="fill:${col}">${i18n("передняя")}</text>`;
  }
  if(a.cross){
    const inside=(x,y)=>{let r=false;for(let i=0,j=n-1;i<n;j=i++){const[xi,yi]=P[i],[xj,yj]=P[j];if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)r=!r}return r};
    // Стрелки — как у линии (dwLineSvg): пунктир поперёк стороны длиной до 14 единиц кадра, наконечник 3 × 2
    const head=(p,q)=>{const L=Math.hypot(q[0]-p[0],q[1]-p[1])||1,ux=(q[0]-p[0])/L,uy=(q[1]-p[1])/L;return`<path d="M${(q[0]-ux*3-uy*2).toFixed(2)} ${(q[1]-uy*3+ux*2).toFixed(2)}L${q[0].toFixed(2)} ${q[1].toFixed(2)}L${(q[0]-ux*3+uy*2).toFixed(2)} ${(q[1]-uy*3-ux*2).toFixed(2)}" fill="none" stroke="${col}" stroke-width=".9"/>`};
    // Короткая сторона (меньше 8 единиц) — без стрелок, но самая длинная сторона — всегда со стрелками: малая зона тоже показывает направление
    const len=i=>Math.hypot(at(i+1)[0]-at(i)[0],at(i+1)[1]-at(i)[1]);let lg=0;for(let i=1;i<n;i++)if(len(i)>len(lg))lg=i;
    for(let i=0;i<n;i++){
      const p=at(i),q=at(i+1),L=len(i);if(L<8&&i!==lg)continue;
      let nx=-(q[1]-p[1])/L,ny=(q[0]-p[0])/L;const m=mid(p,q);if(!inside(m[0]+nx*.5,m[1]+ny*.5)){nx=-nx;ny=-ny}
      const s=Math.min(7,L*.4),o=[m[0]-nx*s,m[1]-ny*s],ii=[m[0]+nx*s,m[1]+ny*s];
      h+=`<g pointer-events="none"><line x1="${o[0].toFixed(2)}" y1="${o[1].toFixed(2)}" x2="${ii[0].toFixed(2)}" y2="${ii[1].toFixed(2)}" stroke="${col}" stroke-width=".9" stroke-dasharray="1.5 1"/>${a.cross==="out"?head(ii,o):a.cross==="both"?head(o,ii)+head(ii,o):head(o,ii)}</g>`;
    }
  }
  return h;
}
// Номера точек выбранной зоны: по ним человек находит «Сторону 2–3» в панели
function dwPtNumSvg(pts){return pts.map((p,i)=>`<text class="dw-tx" x="${(p[0]*DW_X+2).toFixed(1)}" y="${(p[1]*DW_Y-1.6).toFixed(1)}" style="fill:var(--dw-ln)">${i+1}</text>`).join("")}
// Пробел F221: полоса вокруг оси — по половине width % высоты кадра с каждой стороны (как в Axxon One: ширину делят на соотношение сторон); заливка цвета поддетектора, клики проходят сквозь неё
function dwBandSvg(s,col,dim){
  const[a,b]=s.line.map(([x,y])=>[x*DW_X,y*DW_Y]),dx=b[0]-a[0],dy=b[1]-a[1],L=Math.hypot(dx,dy)||1,hw=Math.max(0,+s.width||0)/100*DW_Y/2,nx=-dy/L*hw,ny=dx/L*hw;
  const pts=[[a[0]+nx,a[1]+ny],[b[0]+nx,b[1]+ny],[b[0]-nx,b[1]-ny],[a[0]-nx,a[1]-ny]].map(p=>p[0].toFixed(1)+","+p[1].toFixed(1)).join(" ");
  return`<polygon class="dw-sa dw-band${dim?" dim":""}" data-band="${escHtml(s.id)}" points="${pts}" style="--c:${col};pointer-events:none"/>`;
}
// Пробел F240: стрелка от центра области 1 к центру области 2 (в обе стороны — стрелка в каждую)
function dwA2aSvg(s,col){
  const mid=pts=>[pts.reduce((m,p)=>m+p[0],0)/pts.length*DW_X,pts.reduce((m,p)=>m+p[1],0)/pts.length*DW_Y],a=mid(s.area.pts),b=mid(s.area2.pts);
  const head=(p,q)=>{const L=Math.hypot(q[0]-p[0],q[1]-p[1])||1,ux=(q[0]-p[0])/L,uy=(q[1]-p[1])/L;return`<path d="M${(q[0]-ux*3-uy*2).toFixed(1)} ${(q[1]-uy*3+ux*2).toFixed(1)} L${q[0].toFixed(1)} ${q[1].toFixed(1)} L${(q[0]-ux*3+uy*2).toFixed(1)} ${(q[1]-uy*3-ux*2).toFixed(1)}" fill="none" stroke="${col}" stroke-width=".9"/>`};
  return`<g class="dw-a2a" data-a2a="${escHtml(s.id)}" style="pointer-events:none"><line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}" stroke="${col}" stroke-width=".9" stroke-dasharray="1.5 1"/>${s.dir==="ba"?"":head(a,b)}${s.dir==="ab"?"":head(b,a)}</g>`;
}
function dwGeoSvg(d){
  const k=dwKindOf(d);if(dwNoFrame(d,k))return"";
  const c=dwC(d);let h="";
  // Фокус кадра: ярко и с ручками — объект, открытый в панели; остальные — бледно, без подписей, щелчок не ловят
  const fo=dwFocusKey(d,c),dd=fo!=="det";
  // Подсветку наведения на чип держит dw.foHov: перерисовка кадра её не теряет
  setTimeout(()=>{if(dw.foHov)dwFocusHov(dw.foHov)},0);
  // Правило 2 версии профиля: зону детектора, зону и направление поддетектора, которых нет в версии сервера, кадр не рисует
  // У счётчика людей и уровня воды своя фигура вместо зоны: зону окно не рисует и не отправляет
  const zOff=k==="people"||k==="water"||nodeFieldOff(d,"zone"),sOff=(x,f)=>{if(!profHideSet.size)return false;const u=dwSubUnits(d).find(y=>y.id===x.id);return kindFieldOff(u?nodeKind(u):"subdet",f)};
  if(!zOff)c.areas.forEach(a=>{
    const ex=a.type==="ex";
    h+=`<polygon class="dw-a${ex?" ex":""}${a.type==="s2"?" s2":""}${dw.sel===a.id?" sel":""}${dd?" dim":""}" data-fo="det" data-b="area:${a.id}" points="${a.pts.map(dwP).join(" ")}"/>`;
    if(dd)return;
    const top=a.pts.reduce((m,p)=>p[1]<m[1]||(p[1]===m[1]&&p[0]<m[0])?p:m,a.pts[0]);
    h+=`<text class="dw-tx" x="${(top[0]*DW_X+1.5).toFixed(1)}" y="${(top[1]*DW_Y+4).toFixed(1)}">${escHtml(dwAreaName(a))}</text>`;
    const col=ex?"var(--dw-ex)":a.type==="s2"?"var(--dw-s2)":"var(--dw-in)";
    if(a.type==="in")h+=dwZoneDecoSvg(a,col);
    if(!dw.tool){if(dw.sel===a.id&&!a.rect)h+=dwMidSvg(a.pts,`area:${a.id}`,col);a.pts.forEach((p,i)=>h+=dwHdSvg(`area:${a.id}`,i,p,col,1.7))}
    if(!dw.tool&&dw.sel===a.id&&!a.rect)h+=dwPtNumSvg(a.pts);
  });
  if(c.line&&!zOff)h+=dd?`<polyline class="dw-l dim" data-fo="det" points="${c.line.map(dwP).join(" ")}" fill="none" stroke="var(--dw-ln)"/>`:dwLineSvg(c.line,c.dir,"line","var(--dw-ln)",c.lmeta?.name);
  // Область калибровки скорости (speedCalibArea): углы тянут по одному, область — целиком
  const cal=dwCalOn(d)&&c.fine?.speedCalibArea;
  if(cal){
    const top=cal.reduce((m,p)=>p[1]<m[1]?p:m,cal[0]);
    h+=`<polygon class="dw-cal" data-b="cal" points="${cal.map(dwP).join(" ")}"/><text class="dw-tx" x="${(top[0]*DW_X+1.5).toFixed(1)}" y="${(top[1]*DW_Y+4).toFixed(1)}" style="fill:var(--dw-cal)">${i18n("Калибровка скорости")}</text>`;
    if(!dw.tool)cal.forEach((p,i)=>h+=`<circle class="dw-hd" data-h="cal:${i}" cx="${(p[0]*DW_X).toFixed(1)}" cy="${(p[1]*DW_Y).toFixed(1)}" r="1.7" style="--c:var(--dw-cal)"><title>${i18n("Угол")} ${i+1}</title></circle>`);
  }
  if(dw.poly)h+=dwPolySvg();
  const subSel=c.subs.some(s=>s.id===dw.subSel)?dw.subSel:null;
  if(DW_SUBP.has(k))c.subs.forEach((s,i)=>{
    if(!s.on||sOff(s,"zone"))return;
    const col=DW_SUBC[i%DW_SUBC.length],on=subSel===s.id,lit=fo===s.id||fo==="subs",hd=!dw.tool&&lit;
    if(!lit){const cl=`dw-sa${s.kind==="mask"?" mask":""} dim`;
      if(dwSubLn(s)){if(s.kind==="stripe")h+=dwBandSvg(s,col,true);h+=`<line class="dw-l dim" data-fo="${escHtml(s.id)}" x1="${s.line[0][0]*DW_X}" y1="${s.line[0][1]*DW_Y}" x2="${s.line[1][0]*DW_X}" y2="${s.line[1][1]*DW_Y}" stroke="${col}"/>`}
      else[s.area,...(s.kind==="a2a"?[s.area2]:[]),...(s.xin||[])].forEach(a=>h+=`<polygon class="${cl}" data-fo="${escHtml(s.id)}" points="${a.pts.map(dwP).join(" ")}" style="--c:${col}"/>`);
      (s.ex||[]).forEach(x=>h+=`<polygon class="dw-a ex dim" data-fo="${escHtml(s.id)}" points="${x.pts.map(dwP).join(" ")}"/>`);
      return}
    const cls=`dw-sa${s.kind==="mask"?" mask":""}${on?" sel":""}`;
    const poly=(pts,b,lb)=>{h+=`<polygon class="${cls}${dw.sel===`${b}:${s.id}`?" zf":""}" data-b="${b}:${s.id}" points="${pts.map(dwP).join(" ")}" style="--c:${col}"/><text class="dw-tx" x="${(pts[0][0]*DW_X+1).toFixed(1)}" y="${(pts[0][1]*DW_Y-1.2).toFixed(1)}" style="fill:${col}">${escHtml(lb)}</text>`;
      if(hd){if(dw.sel===`${b}:${s.id}`)h+=dwMidSvg(pts,`${b}:${s.id}`,col);pts.forEach((p,j)=>h+=dwHdSvg(`${b}:${s.id}`,j,p,col,1.5))}};
    if(dwSubLn(s)){if(s.kind==="stripe")h+=dwBandSvg(s,col,false);h+=dwLineSvg(s.line,sOff(s,"direction")?"off":s.dir,`subl:${s.id}`,col,s.name)}
    else{poly(s.area.pts,"sub",s.kind==="a2a"?`1 · ${s.name}`:s.name);if(s.kind==="a2a")poly(s.area2.pts,"sub2","2")}
    // Пробел F240: стрелка от области 1 к области 2; «В обе стороны» — две стрелки
    if(s.kind==="a2a")h+=dwA2aSvg(s,col);
    // Пробел F137: «Область 2…N» поддетектора — тем же цветом, правятся тем же редактором (subi)
    if(!dwSubLn(s))(s.xin||[]).forEach((x,j)=>{const b=`subi:${s.id}~${x.id}`;
      h+=`<polygon class="${cls}${dw.sel===b?" zf":""}" data-b="${b}" points="${x.pts.map(dwP).join(" ")}" style="--c:${col}"/><text class="dw-tx" x="${(x.pts[0][0]*DW_X+1).toFixed(1)}" y="${(x.pts[0][1]*DW_Y-1.2).toFixed(1)}" style="fill:${col}">${escHtml(`${i18n("Область")} ${j+2} · ${s.name}`)}</text>`;
      if(hd){if(dw.sel===b)h+=dwMidSvg(x.pts,b,col);x.pts.forEach((q,k2)=>h+=dwHdSvg(b,k2,q,col,1.5))}});
    // Пробел F120: свои исключения поддетектора — штриховка, как у исключений детектора; яркие, когда поддетектор в фокусе; иначе бледные (ветка !lit)
    if(s.ex?.length)s.ex.forEach((x,j)=>{const zid=`${s.id}~${x.id}`,b=`subx:${zid}`;
      h+=`<polygon class="dw-a ex${dw.sel===b?" sel":""}" data-b="${b}" points="${x.pts.map(dwP).join(" ")}"/>${(()=>{const lx=Math.min(...x.pts.map(q=>q[0])),rx=Math.max(...x.pts.map(q=>q[0])),ly=Math.max(...x.pts.map(q=>q[1])),end=lx>.5;
        // Справа подпись выровнена по правому краю исключения: длинное имя поддетектора не уходит за кадр
        return`<text class="dw-tx" x="${(end?rx*DW_X:lx*DW_X+1).toFixed(1)}"${end?' text-anchor="end"':""} y="${(Math.min(ly*DW_Y+3.6,DW_Y-1)).toFixed(1)}" style="fill:var(--dw-ex)">${escHtml(i18n("Исключение")+" "+(j+1)+" · "+s.name)}</text>`})()}`;
      if(hd){if(dw.sel===b)h+=dwMidSvg(x.pts,b,"var(--dw-ex)");x.pts.forEach((q,k2)=>h+=dwHdSvg(b,k2,q,"var(--dw-ex)",1.5))}});
  });
  h+=dwShapesSvg(d,k,c);
  // Рамки размеров — свой слой «Показать»: видны при любом фокусе чипов
  if(dw.lay.size&&DW_SIZE.has(k))["min","max"].forEach(m=>{
    const[w,hh]=c[m],[x,y]=c[m+"At"],X=(x-w/2)*DW_X,Y=(y-hh)*DW_Y;
    h+=`<rect class="dw-sz" data-b="${m}" x="${X.toFixed(1)}" y="${Y.toFixed(1)}" width="${(w*DW_X).toFixed(1)}" height="${(hh*DW_Y).toFixed(1)}"/>
      <text class="dw-tx" x="${(X+1).toFixed(1)}" y="${(Y-1.2).toFixed(1)}">${i18n(m==="min"?"мин.":"макс.")}</text>
      <circle class="dw-hd" data-h="${m}" cx="${(X+w*DW_X).toFixed(1)}" cy="${Y.toFixed(1)}" r="1.7" style="--c:#fde047"/>`;
  });
  return h;
}
function dwSilSvg(o,pos){
  const x=pos[0]*DW_X,y=pos[1]*DW_Y,w=o.w*DW_X,h=o.h*DW_Y;
  if(o.cls==="person")return`<rect x="${(x-w*.32).toFixed(1)}" y="${(y-h*.78).toFixed(1)}" width="${(w*.64).toFixed(1)}" height="${(h*.78).toFixed(1)}" rx="1" fill="#b9a68a"/><circle cx="${x.toFixed(1)}" cy="${(y-h*.87).toFixed(1)}" r="${(h*.11).toFixed(2)}" fill="#e2c9a6"/>`;
  if(o.cls==="car")return`<rect x="${(x-w/2).toFixed(1)}" y="${(y-h*.7).toFixed(1)}" width="${w.toFixed(1)}" height="${(h*.55).toFixed(1)}" rx="1.5" fill="hsl(${o.hue} 35% 52%)"/><rect x="${(x-w*.3).toFixed(1)}" y="${(y-h).toFixed(1)}" width="${(w*.6).toFixed(1)}" height="${(h*.35).toFixed(1)}" rx="1.5" fill="hsl(${o.hue} 30% 42%)"/><circle cx="${(x-w*.3).toFixed(1)}" cy="${(y-h*.13).toFixed(1)}" r="${(h*.13).toFixed(2)}" fill="#111"/><circle cx="${(x+w*.3).toFixed(1)}" cy="${(y-h*.13).toFixed(1)}" r="${(h*.13).toFixed(2)}" fill="#111"/>`;
  if(o.cls==="bike")return`<circle cx="${(x-w*.3).toFixed(1)}" cy="${(y-h*.2).toFixed(1)}" r="${(h*.2).toFixed(2)}" fill="none" stroke="#ddd" stroke-width=".5"/><circle cx="${(x+w*.3).toFixed(1)}" cy="${(y-h*.2).toFixed(1)}" r="${(h*.2).toFixed(2)}" fill="none" stroke="#ddd" stroke-width=".5"/><rect x="${(x-w*.12).toFixed(1)}" y="${(y-h).toFixed(1)}" width="${(w*.24).toFixed(1)}" height="${(h*.6).toFixed(1)}" fill="#9fb7c9"/>`;
  if(o.cls==="bag")return`<rect x="${(x-w/2).toFixed(1)}" y="${(y-h).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx=".5" fill="#2f2419"/>`;
  if(o.src==="leaf")return`<ellipse cx="${x.toFixed(1)}" cy="${(y-h/2).toFixed(1)}" rx="${(w*.6).toFixed(1)}" ry="${(h*.45).toFixed(1)}" fill="#5f9466" opacity=".55"/>`;
  return`<ellipse cx="${x.toFixed(1)}" cy="${(y-h/3).toFixed(1)}" rx="${(w*.5).toFixed(1)}" ry="${(h*.25).toFixed(1)}" fill="#000" opacity=".22"/>`;
}
// Сколько секунд подряд объект уже выполняет условие: для подписи «в зоне 8 с из 20»
function dwRun(o,t,test,max){let n=0;for(let s=Math.floor(t);s>=o.t0&&n<=max;s--){const p=dwAt(o,s);if(!p||!test(p,s))break;n++}return n}
function dwObjSvg(d,t){
  const k=dwKindOf(d);if(dwNoFrame(d,k))return"";
  const c=dwC(d),E=dwEval(c,k);let sil="",box="",inZone=0,nOk=0;
  for(const o of dwScene()){
    if(o.t0>t)break;if(t>o.t1)continue;
    const pos=dwAt(o,t);if(!pos)continue;
    sil+=dwSilSvg(o,pos);
    const fl=dwFail(c,k,o,pos),why=fl?.text||"";
    if(k==="crowd"&&!why)inZone++;
    // Детектор отдаёт только найденные объекты: отсеянные объекты на кадре не видны
    if(why)continue;
    if(DW_SUBP.has(k)&&c.subs.length&&dwMasked(c,pos))continue;
    nOk++;
    if(!dw.lay.obj)continue;
    const f=E.byObj.get(o.id)||[],hot=f.find(x=>t>=x.t&&t-x.t<3);
    const st=hot?"hot":"ok";
    const X=(pos[0]-o.w/2)*DW_X,Y=(pos[1]-o.h)*DW_Y,W=o.w*DW_X,H=o.h*DW_Y;
    if(dw.lay.trk&&o.cls!=="noise"){const pts=[];for(let s=Math.max(o.t0,t-8);s<=t;s+=1){const p=dwAt(o,s);if(p)pts.push(dwP(p))}pts.push(dwP(pos));box+=`<polyline class="dw-trk ${st}" points="${pts.join(" ")}"/>`}
    let lb="";
    if(hot){const sub=hot.sub?c.subs.find(s=>s.id===hot.sub):null;lb=hot.vc?i18n(hot.vc==="in"?"Вошёл":"Вышел"):sub?`${i18n("Сработка")}: ${sub.name}`:i18n("Сработка")}
    else if(k==="lpr")lb=o.plate;
    else if(k==="neural")lb=`${i18n(DW_CLS[o.cls])} ${Math.round(o.conf*100)}%`;
    else if(k==="abandoned"){const n=dwRun(o,t,(p,s)=>{const q=dwAt(o,s-1);return!dwWhy(c,k,o,p)&&q&&Math.hypot(p[0]-q[0],p[1]-q[1])<.002},c.stay);lb=`${i18n("лежит")} ${n} ${i18n("с из")} ${c.stay}`}
    else if(k==="motion"&&c.delay>1&&!f.some(x=>x.t<=t)){const n=dwRun(o,t,p=>!dwWhy(c,k,o,p),c.delay);lb=`${n} ${i18n("с из")} ${c.delay}`}
    if(!lb&&DW_SUBP.has(k)){const s=c.subs.find(s=>s.on&&(s.kind==="dwell"||s.kind==="stop")&&s.time&&(k==="motion"||s.classes.includes(o.cls))&&dwIn(s.area.pts,pos[0],pos[1]));
      if(s){const n=dwRun(o,t,p=>dwIn(s.area.pts,p[0],p[1]),s.time);lb=`${s.name}: ${n} ${i18n("с из")} ${s.time}`}}
    box+=`<rect class="dw-box ${st}" x="${X.toFixed(1)}" y="${Y.toFixed(1)}" width="${W.toFixed(1)}" height="${H.toFixed(1)}"/>`;
    // Время жизни трека («Архив и показ»): сколько секунд прошло с момента, когда детектор нашёл объект
    if(c.arc?.showTracks&&c.arc.showTrackLifespan&&DW_ARC_K.has(k)&&o.cls!=="noise"){const life=`${Math.max(0,Math.round(t-o.t0))} ${i18n("с")}`;lb=lb?`${lb} · ${life}`:life}
    if(lb){const end=X+W/2>DW_X*.7;box+=`<text class="dw-lb ${st}" x="${Math.min(DW_X-1,Math.max(1,end?X+W:X)).toFixed(1)}" y="${Math.max(3,Y-1).toFixed(1)}" text-anchor="${end?"end":"start"}">${escHtml(lb)}</text>`}
  }
  if(k==="crowd"&&c.areas[0]){const a=c.areas[0].pts,x=Math.max(...a.map(p=>p[0]))*DW_X,y=Math.min(...a.map(p=>p[1]))*DW_Y;
    box+=`<text class="dw-lb ${inZone>=c.count?"hot":"ok"}" x="${(x-1).toFixed(1)}" y="${(y+4).toFixed(1)}" text-anchor="end">${i18n("Людей в зоне")}: ${inZone} ${i18n("из")} ${c.count}</text>`}
  // Счётчик посетителей: сколько вошли и вышли за час до этой секунды; при счёте людей — сколько сейчас в помещении
  if(k==="visitors"&&c.areas.length){const a=c.areas.flatMap(x=>x.pts),x=Math.max(...a.map(p=>p[0]))*DW_X,y=Math.max(...a.map(p=>p[1]))*DW_Y,F=E.fires.filter(f=>f.t<=t&&f.vc),ni=F.filter(f=>f.vc==="in").length,no=F.length-ni;
    let inner="";if(c.vc.on){let n=c.vc.start;F.forEach(f=>{n=Math.max(0,n+(f.vc==="in"?1:-1))});inner=` · ${i18n("В помещении")}: ${n}`}
    box+=`<text class="dw-lb ok" x="${Math.min(DW_X-1,x).toFixed(1)}" y="${Math.min(DW_Y-1,y+4).toFixed(1)}" text-anchor="end">${i18n("Вошли")}: ${ni} · ${i18n("Вышли")}: ${no}${inner}</text>`}
  dw.now=nOk;
  return sil+box;
}
// ── Превью сработок ──
function dwFireLabel(f,c,k){
  if(f.over)return`${i18n("Людей в помещении больше порога")}: ${f.n}`;
  if(f.vc)return i18n(f.vc==="in"?"Посетитель вошёл":"Посетитель вышел");
  const sub=f.sub?c.subs.find(s=>s.id===f.sub):null;
  if(f.n)return sub?`${sub.name} · ${f.n} ${i18n("объектов в области")}`:`${f.n} ${i18n("человек в зоне")}`;
  const o=f.o;
  const what=o.cls==="noise"?`${i18n("Помеха")}: ${i18n(o.src==="leaf"?"листва":"тень")}`:k==="lpr"?o.plate:i18n(DW_CLS[o.cls]);
  return sub?`${sub.name} · ${what}`:what;
}
function dwFireColor(f,c){if(!f.sub)return"var(--rd)";const i=c.subs.findIndex(s=>s.id===f.sub);return DW_SUBC[i%DW_SUBC.length]}
// Кадр сработки: кусок сцены вокруг объекта в момент сработки, рамка объекта — красная
function dwThumb(f,c,k){
  const o=f.o;let cx=80,cy=60,bx="";
  if(o){const p=dwAt(o,f.t)||[o.p[0][1],o.p[0][2]];cx=p[0]*DW_X;cy=(p[1]-o.h/2)*DW_Y;
    bx=`<rect x="${((p[0]-o.w/2)*DW_X).toFixed(1)}" y="${((p[1]-o.h)*DW_Y).toFixed(1)}" width="${(o.w*DW_X).toFixed(1)}" height="${(o.h*DW_Y).toFixed(1)}" fill="none" stroke="${dwFireColor(f,c)}" stroke-width="1"/>`}
  else{const a=(f.sub&&c.subs.find(s=>s.id===f.sub)?.area?.pts)||c.areas[0]?.pts;if(a)cx=a.reduce((s,p)=>s+p[0],0)/a.length*DW_X;if(a)cy=a.reduce((s,p)=>s+p[1],0)/a.length*DW_Y}
  const W=o?Math.max(36,o.w*DW_X*3):64,H=W*9/16,x=Math.min(DW_X-W,Math.max(0,cx-W/2)),y=Math.min(DW_Y-H,Math.max(0,cy-H/2));
  let sil="";for(const q of dwScene()){if(q.t0>f.t)break;if(f.t>q.t1)continue;const p=dwAt(q,f.t);if(p)sil+=dwSilSvg(q,p)}
  return`<svg viewBox="${x.toFixed(1)} ${y.toFixed(1)} ${W.toFixed(1)} ${H.toFixed(1)}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${dwSceneInner()}${sil}${bx}</svg>`;
}
function dwStripHtml(fires,c,k,max){
  return`<div class="dw-strip">${fires.slice(0,max).map(f=>`<div class="dw-th">${dwThumb(f,c,k)}<span><b>${dwClock(f.at)}</b>${escHtml(dwFireLabel(f,c,k))}</span></div>`).join("")}
    ${fires.length>max?`<span class="sub dw-more">${i18n("и ещё")} ${fires.length-max}</span>`:""}</div>`;
}
// Сработки настроек c за отрезок [A,B) живого времени: сцена повторяется каждый час
function dwFiresIn(c,k,A,B){
  const E=dwEval(c,k),r=[];
  for(let h=Math.floor(A/DW_T);h<=Math.floor((B-1e-6)/DW_T);h++)for(const f of E.fires){const at=h*DW_T+f.t;if(at>=A&&at<B)r.push({...f,at})}
  return r.sort((a,b)=>a.at-b.at);
}
function dwPv(v){dw.pv=v;const p=dwRoot()?.querySelector("[data-dw-prev]"),d=dwD();if(p&&d)p.innerHTML=dwPrevHtml(d)}
function dwPrevHtml(d){
  const k=dwKindOf(d);
  if(dwNoFrame(d,k))return`<div class="dw-prev-h"><b>${i18n("Сработки")}</b></div><p class="sub">${i18n("Для этого вида превью пока нет.")}</p>`;
  const pv=dw.pv||"cmp";
  const tabs=`<span class="dw-seg dw-pv">${[["cmp","Сработки до и после новых настроек"],["live","Лента сработок"]].map(([v,l])=>`<button type="button" class="${pv===v?"on":""}" ${onEv("click",["dwPv",v])}>${i18n(l)}</button>`).join("")}</span>`;
  if(pv==="live"){
    const s=dwSaved(d),last=dwFiresIn(s,k,dw.T-DW_T,dw.T).reverse();
    return`<div class="dw-prev-h">${tabs}<span class="sub">${i18n("Сработки детектора с применёнными настройками за последний час. Новые сработки появляются слева.")}</span></div>
      <div data-dw-strip="${last.length}">${last.length?dwStripHtml(last,s,k,14):`<p class="sub">${i18n("За последний час детектор не сработал.")}</p>`}</div>
      ${dwChanged(d)?`<div class="nt dw-nt">${i18n("Лента показывает применённые настройки. Детектор начнёт работать с новыми настройками после «Применить».")}</div>`:""}`;
  }
  const C=dwCmpData(d);
  return`<div class="dw-prev-h">${tabs}<span class="dw-seg">${[5,10,15,30,60].map(v=>`<button type="button" class="${dw.per===v?"on":""}" ${onEv("click",["dwPer",v])}>${v} ${i18n("мин")}</button>`).join("")}</span></div>
    <div data-dw-cmp>${dwCmpHtml(d,C)}</div>
    <div data-dw-cstrip="${C.strip.length}">${dwCmpStripHtml(d,C)}</div>`;
}
// «Сработки до и после новых настроек». Верхний ряд — сработки прежних настроек за период до «Применить»: эталон, он не
// меняется. Нижний ряд заполняется сработками новых настроек с момента «Применить». Одна пара терминов во всей вкладке:
// «прежние» (до «Применить» — «текущие») и «новые» настройки. Прогноз: число сработок / прошедшее время × период
function dwCmpData(d){
  const k=dwKindOf(d),ap=dw.ap[d.id],s=dwSaved(d),P=dw.per*60,T=dw.T;
  const A0=(ap?ap.T:T)-P,before=dwFiresIn(ap?ap.prev:s,k,A0,A0+P);
  let after=[],el=0,fc=null;
  if(ap){el=Math.min(P,T-ap.T);after=dwFiresIn(s,k,ap.T,ap.T+el);
    if(el>=P)fc=after.length;else if(el>=30)fc=Math.round(after.length/el*P)}
  return{k,ap,s,P,A0,A1:ap?ap.T:null,before,after,el,fc,strip:(ap?after:before).slice().reverse()};
}
function dwCmpHtml(d,C){
  C=C||dwCmpData(d);const{ap,P,A0,A1,before,after,el,fc}=C,nb=before.length,per=dw.per;
  const x=(at,A)=>((at-A)/P*100).toFixed(2);
  const ticks=(fs,A,col)=>fs.map(f=>`<line x1="${x(f.at,A)}%" x2="${x(f.at,A)}%" y1="4" y2="28" stroke="${col}" stroke-width="2"/>`).join("");
  const sp=A=>`${dwClock(A).slice(0,5)}–${dwClock(A+P).slice(0,5)}`;
  const sw=n=>i18n(plural(n,"сработка|сработки|сработок"));
  const dl=fc==null?null:fc-nb;
  // Плитки: цвет полосы слева — тот же, что у ряда на шкале
  // Подпись под числом лежит поверх невидимой самой длинной подписи прогноза: плитки одной высоты в любом состоянии
  const gh=[i18n("столько же, сколько с прежними настройками"),i18n("больше, чем с прежними настройками"),i18n("меньше, чем с прежними настройками"),i18n("Появится после «Применить»"),`${i18n("Появится через")} 30 ${i18n("с")}`,i18n("Применить настройки через план")].map(s=>`<span class="dw-k-gh" aria-hidden="true">${s}</span>`).join("");
  // Заголовок плитки — так же, поверх невидимых заголовков всех состояний («Прогноз на» → «Итог за»)
  const lgh=[i18n("Прежние настройки"),i18n("Текущие настройки"),i18n("Новые настройки"),`${i18n("Прогноз на")} ${per} ${i18n("мин")}`,`${i18n("Итог за")} ${per} ${i18n("мин")}`].map(s=>`<span class="dw-k-gh" aria-hidden="true">${s}</span>`).join("");
  const tile=(cls,l,n,s,x="")=>`<div class="dw-k ${cls}"><span class="dw-k-l"><span>${l}</span>${lgh}</span><span class="dw-k-v"><b>${n}</b>${x||`<span class="dw-dl dw-k-gh" aria-hidden="true">±0</span>`}</span><span class="dw-k-s"><span>${s}</span>${gh}</span></div>`;
  const kpi=`<div class="dw-kpi">
    ${tile("b0",i18n(ap?"Прежние настройки":"Текущие настройки"),nb,`${sw(nb)} ${i18n("за")} ${per} ${i18n("мин")}`)}
    ${ap?tile("b1",i18n("Новые настройки"),after.length,`${sw(after.length)} ${i18n("за")} ${dwDur(el)}`):tile("b1 off",i18n("Новые настройки"),"—",i18n("Применить настройки через план"))}
    ${!ap?tile("fc off",`${i18n("Прогноз на")} ${per} ${i18n("мин")}`,"—",i18n("Появится после «Применить»"))
      :fc==null?tile("fc off",`${i18n("Прогноз на")} ${per} ${i18n("мин")}`,"…",`${i18n("Появится через")} ${Math.ceil(30-el)} ${i18n("с")}`)
      :tile("fc",`${i18n(el<P?"Прогноз на":"Итог за")} ${per} ${i18n("мин")}`,(el<P?"≈":"")+fc,i18n(dl<0?"меньше, чем с прежними настройками":dl>0?"больше, чем с прежними настройками":"столько же, сколько с прежними настройками"),
        `<span class="dw-dl ${dl<0?"dn":dl>0?"up":""}">${dl>0?"+":dl<0?"−":"±"}${Math.abs(dl)}</span>`)}
  </div>`;
  const nowX=ap&&el<P?+(el/P*100).toFixed(2):null;
  const fcBand=nowX!=null?`<rect x="${nowX}%" width="${(100-nowX).toFixed(2)}%" y="0" height="32" fill="url(#dwFc)"/><line x1="${nowX}%" x2="${nowX}%" y1="0" y2="32" stroke="var(--tx)" stroke-width="2"/>`:"";
  const row=(cls,l,range,A,body,empty)=>`<div class="dw-rl ${cls}"><b>${l}</b><span>${range}</span></div>
    <div class="dw-rt${empty?" off":""}"><svg width="100%" height="32" preserveAspectRatio="none">
      <defs><pattern id="dwFc" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="2" height="6" fill="var(--rd)" opacity=".28"/></pattern></defs>${body}</svg></div>`;
  return kpi+`<div class="dw-rows">
    ${row("b0",i18n(ap?"Прежние":"Текущие"),sp(A0),A0,ticks(before,A0,"var(--mu)"))}
    ${row("b1",i18n("Новые"),ap?sp(A1):"—",ap?A1:null,ap?ticks(after,A1,"var(--rd)")+fcBand:"",!ap)}
    <span></span><div class="dw-tl-x">${[0,.25,.5,.75,1].map(p=>`<span>${p?`+${Math.round(p*per)} ${i18n("мин")}`:"0"}</span>`).join("")}</div>
  </div>
  <div class="dw-lg"><span><i class="b0"></i>${i18n(ap?"сработка с прежними настройками":"сработка с текущими настройками")}</span><span><i class="b1"></i>${i18n("сработка с новыми настройками")}</span>${nowX!=null?`<span><i class="fc"></i>${i18n("прогноз до конца периода")}</span>`:""}${ap?"":`<span class="sub">${i18n("Нажать «Применить», чтобы сравнить сработки текущих и новых настроек.")}</span>`}</div>`;
}
function dwCmpStripHtml(d,C){
  const{k,ap,s,strip}=C;
  const h=`<h4 class="dw-cs-h">${ap?i18n("Сработки с новыми настройками"):`${i18n("Сработки за последние")} ${dw.per} ${i18n("мин")}`}<span class="sub">${i18n("новые слева")}</span></h4>`;
  return`<section class="dw-cs">${h}${strip.length?dwStripHtml(strip,s,k,20):`<p class="sub">${i18n(ap?"С новыми настройками детектор ещё не сработал.":"За этот период детектор не сработал.")}</p>`}</section>`;
}
function dwDur(sec){sec=Math.floor(sec);return sec<60?`${sec} ${i18n("с")}`:`${Math.floor(sec/60)} ${i18n("мин")}${sec%60?` ${sec%60} ${i18n("с")}`:""}`}
// ── Архив и показ: запись маски и треков, показ на кадре (контракт 0.13.0) ──
// Как в Axxon One: Record mask to archive, Record objects tracking, Motion mask, Object tracking, Track lifespan.
// Свойства det: recordMask, recordTracks, showMask, showTracks, showTrackLifespan. Поиск в архиве (VMDA) ищет только по записанным трекам; записанную маску клиент показывает на кадре архива
const DW_ARC_K=new Set(["motion","tracker","neural"]);
// [свойство, подпись, только у движения, умолчание — нет поля]
const DW_ARC_F=[["recordMask","Записывать маску движения",1,true],["recordTracks","Записывать треки объектов",0,true],["showMask","Показывать маску движения",1,true],["showTracks","Показывать треки объектов",0,false],["showTrackLifespan","Показывать время жизни трека в секундах",0,false]];
// Значения объекта; нет поля — умолчание Axxon One
function dwArcOf(d){return Object.fromEntries(DW_ARC_F.map(([f,,,def])=>[f,typeof d[f]==="boolean"?d[f]:def]))}
// Поле есть у вида детектора и в схеме системы (у системы без 0.13.0 блока нет)
function dwArcHas(d,f){const k=dwKindOf(d),x=DW_ARC_F.find(y=>y[0]===f);return DW_ARC_K.has(k)&&!!x&&dwHas(d,f)&&(x[2]?k==="motion":true)}
// Показ треков выключили — время жизни трека без треков не видно, оно тоже выключается
function dwArcSet(id,f){const c=dwC(detNodeOf(id));c.arc[f]=!c.arc[f];if(f==="showTracks"&&!c.arc.showTracks)c.arc.showTrackLifespan=false;gear()}
function dwArcSw(id,c,f,help,dis){
  const on=!!c.arc[f],l=DW_ARC_F.find(x=>x[0]===f)[1].replace(/^(Записывать|Показывать) /,"");
  if(!dwArcHas(detNodeOf(id),f))return"";
  return`<div class="dw-f dw-arc-f${dis?" dis":""}" data-dw-arc="${f}"${pfa(detNodeOf(id),f)}><label class="dw-swl"${dis?` data-tip="${i18n(dis)}"`:""}><span class="sw ${on?"on":""}${dis?" dis":""}" role="switch" aria-checked="${on}"${dis?` aria-disabled="true"`:` ${onEv("click",["dwArcSet",id,f])}`} aria-label="${i18n(DW_ARC_F.find(x=>x[0]===f)[1])}"></span>${i18n(l[0].toUpperCase()+l.slice(1))}</label>${help?dwHelp(help):""}</div>`;
}
// Срок хранения метаданных — у домена детектора, страница «Хранение» опций
// Домен детектора: по серверу, а без сервера — домен устройства (камеры) из записи
function dwArcDomain(id){
  const sv=srv(id);if(sv)return domainOf(sv.id);
  // Вверх по родителям: камера в пуле домена знает свой домен (DEVICE_DOMAIN); родитель-домен — он сам
  let n=find(id)?.n;
  for(let i=0;n&&i<8;i++){if(domains.includes(n))return n;const did=DEVICE_DOMAIN[n.id];if(did)return domains.find(y=>y.id===did)||null;n=find(n.id)?.p}
  return null;
}
function dwArcDays(d){const st=SETTINGS.find(x=>x.id==="keep.metaDays"),dm=dwArcDomain(d.id);let v;try{v=st&&dm?optVal(st,dm):undefined}catch(e){}return st?optText(st,v??st.def):""}
function dwArcGoKeep(id){
  const d=dwArcDomain(id);
  navMark();goApp("sys");sysSet("keep");tabSet("gen");
  if(d)domainFilterSet(d.id);
  renderDomainMenu();paint();
  accFlash(()=>[...document.querySelectorAll('#main .op-row[data-set="keep.metaDays"], #main .hd h1, #main h1, [data-go="opt:keep"]')].filter((e,i,a)=>a.indexOf(e)===i));
}
function dwArcHtml(d,k,c){
  if(!DW_ARC_K.has(k)||!dwArcHas(d,"recordTracks"))return"";
  const a=c.arc,noRec=!a.recordTracks;
  const rec=dwArcSw(d.id,c,"recordMask","Сервер записывает маску движения в архив. Оператор видит сетку маски при просмотре архива.")+dwArcSw(d.id,c,"recordTracks","Поиск в архиве по объектам ищет по этим трекам. Сервер разбирает видео, поэтому нагрузка на сервер растёт.");
  const warn=noRec?`<div class="nt dw-arc-nt" role="status">${i18n("Детектор не записывает треки. Поиск в архиве не найдёт объекты этой камеры.")}</div>`:"";
  // Мастер детекторов: детектора ещё нет, домена у него нет — срока хранения не показываем
  const keep=d._dcv?"":`<p class="sub dw-arc-keep">${i18n("Сервер хранит метаданные")}: <b>${escHtml(dwArcDays(d))}</b>. ${i18n("Срок задаёт домен.")} <button type="button" class="lk" ${onEv("click",["dwArcGoKeep",`${d.id}`])}>${i18n("Срок хранения метаданных")}</button></p>`;
  const show=dwArcSw(d.id,c,"showMask","Оператор видит сетку на кадре. Зелёная клетка показывает движение без сработки. Красная клетка показывает сработку.")
    +dwArcSw(d.id,c,"showTracks","Оператор видит рамку объекта и линию его пути. Эта линия называется трек.")
    +dwArcSw(d.id,c,"showTrackLifespan","Над рамкой объекта оператор видит число секунд с момента, когда детектор нашёл объект. Превью кадра показывает это число.",a.showTracks?"":"Сначала включить «Показывать треки объектов».");
  return dwSec("Архив и показ",`<h5 class="dw-arc-h">${i18n("Записывать в архив")}</h5>${rec}${warn}${keep}<h5 class="dw-arc-h">${i18n("Показывать на кадре")}</h5>${show}`,"",` data-dw-arc-sec`);
}
// ── Файл нейросети (ЗАГЛУШКА до ответа на запрос api/requests/2026-11-16-142354Z-mockup-neural-model-file-request.md: в контракте 0.13.0 полей нет, данные живут в памяти страницы) ──
const NN_PROC=[["cpu","CPU"],["gpu","GPU NVIDIA"],["npu","NPU Intel"]];
// Стандартная нейросеть, как «Detection neural network» в Axxon One: что ищет; файл сервер подбирает по процессору
const NN_STDK=[["person","Человек","Человек","person"],["persontop","Человек (вид сверху)","Человек (вид сверху)","person_top"],["vehicle","Машина","Машина","vehicle"],["pv","Человек и машина","Человек, машина","person_vehicle"]];
// Файлы в папке моделей сервера: slot net — нейросеть трекера, flt — нейрофильтр
const NN_FILES=[
  {name:"people_topview_v3.ann",slot:"net",size:46,date:"02.10.2026",cls:"Человек (вид сверху)",proc:["gpu"],inp:"640 × 640"},
  {name:"warehouse_forklift_v2.ann",slot:"net",size:52,date:"14.09.2026",cls:"Человек, погрузчик",proc:["gpu","npu"],inp:"640 × 640"},
  {name:"parking_cars_v1.ann",slot:"net",size:38,date:"21.07.2026",cls:"Машина",proc:["cpu","gpu"],inp:"512 × 512"},
  {name:"moving_filter_v2.ann",slot:"flt",size:12,date:"30.08.2026",cls:"Человек, машина",proc:["cpu","gpu","npu"],inp:"224 × 224"},
  {name:"moving_filter_night_v1.ann",slot:"flt",size:12,date:"11.06.2026",cls:"Человек, машина (ночь)",proc:["gpu"],inp:"224 × 224"}];
const nn={draft:{},saved:{},chk:{},scan:{}};
const nnSlotOf=k=>k==="neural"?"net":k==="tracker"?"flt":null;
const nnFile=name=>NN_FILES.find(f=>f.name===name);
const nnBase=p=>String(p||"").split(/[\\/]/).pop();
function nnInit(id){return{proc:"gpu",net:{src:"std",std:"person",file:"",path:""},flt:{on:false,file:"",path:""}}}
function nnD(id){if(!nn.saved[id])nn.saved[id]=nnInit(id);if(!nn.draft[id])nn.draft[id]=JSON.parse(JSON.stringify(nn.saved[id]));return nn.draft[id]}
function nnS(id){nnD(id);return nn.saved[id]}
function nnCommit(id){if(nn.draft[id])nn.saved[id]=JSON.parse(JSON.stringify(nn.draft[id]))}
function nnRevert(id){if(nn.saved[id])nn.draft[id]=JSON.parse(JSON.stringify(nn.saved[id]));delete nn.chk[id]}
const nnProcName=p=>(NN_PROC.find(x=>x[0]===p)||[,p])[1];
// Что выбрано, текстом для плана: «Стандартная нейросеть» или имя файла
function nnPickText(s,slot){
  if(slot==="net"&&s.net.src==="std")return`${i18n("Стандартная нейросеть")}: ${i18n((NN_STDK.find(x=>x[0]===s.net.std)||NN_STDK[0])[1])}`;
  const f=s[slot].file;return f?nnBase(f):"—";
}
function nnDiffRows(d,k,row){
  const slot=nnSlotOf(k);if(!slot)return;
  const c=nnD(d.id),s=nnS(d.id);
  if(c.proc!==s.proc)row(["nn"],"Процессор нейросети",nnProcName(s.proc),nnProcName(c.proc));
  if(slot==="flt"&&c.flt.on!==s.flt.on)row(["nn"],"Нейрофильтр",i18n(s.flt.on?"вкл":"выкл"),i18n(c.flt.on?"вкл":"выкл"));
  const a=nnPickText(s,slot),b=nnPickText(c,slot);
  if(a!==b)row(["nn"],slot==="net"?"Файл нейросети":"Файл нейрофильтра",a,b);
}
// Ошибка выбора: файла нет, файл не для этого процессора, у включённого нейрофильтра нет файла
function nnProblem(d,k){
  const slot=nnSlotOf(k);if(!slot)return null;
  const c=nnD(d.id),x=c[slot];
  if(slot==="flt"&&!x.on)return null;
  if(slot==="net"&&x.src==="std")return null;
  if(!x.file)return{t:x.src==="path"?"Ввести путь к файлу на сервере.":slot==="flt"?"Выбрать файл нейрофильтра. Без файла нейрофильтр не работает.":"Выбрать файл нейросети или стандартную нейросеть."};
  // Путь вручную: «Применить» — только после проверки этого пути на сервере
  if(x.src==="path"){const r=nn.chk[d.id];
    if(!r||r.file!==x.file)return{t:"Нажать «Проверить файл». Консоль применит путь только после проверки на сервере."};
    if(r.bad)return{t:r.bad,raw:true}}
  const f=nnFile(nnBase(x.file));
  if(f&&!f.proc.includes(c.proc)){const p=f.proc.map(nnProcName).join(", ");return{t:`${i18n("Файл")} ${f.name} ${i18n("работает только на")} ${p}. ${i18n("Выбрать другой процессор или другой файл.")}`,fix:f.proc[0]}}
  return null;
}
// ── Панель настроек ──
function dwSec(title,body,x="",attr=""){return`<section class="dw-sec"${attr}><h4>${i18n(title)}${x}</h4>${body}</section>`}
function dwHelp(t){return`<p class="sub dw-help">${i18n(t)}</p>`}
// Нет ограничения: размер объекта от 0 × 0 % и до 100 × 100 % кадра, ширина номера от 0 до 100 %
const dwNoMin=c=>c.min[0]===0&&c.min[1]===0,dwNoMax=c=>c.max[0]===1&&c.max[1]===1;
function dwPwText(c){return c.pw[0]===0&&c.pw[1]===1?i18n("без ограничения"):`${(c.pw[0]*100).toFixed(1)}–${(c.pw[1]*100).toFixed(1)}%`}
function dwRange(id,key,l,min,max,step,unit,help){
  const c=dwC(detNodeOf(id)),v=key.includes(".")?c[key.split(".")[0]][+key.split(".")[1]]:c[key];
  const shown=unit==="%f"?Math.round(v*100):v;
  return`<div class="dw-f"><label>${i18n(l)} <b data-dw-out="${key}">${shown}${unit==="%f"?"%":unit?" "+i18n(unit):""}</b></label>
    <input type="range" min="${min}" max="${max}" step="${step}" value="${unit==="%f"?Math.round(v*1000)/10:v}" ${onEv("input",["dwSet",id,key,onEv.value,onEv.el])}>
    ${help?dwHelp(help):""}</div>`;
}
function dwNum(id,key,l,min,max,unit,help){
  const c=dwC(detNodeOf(id));
  return`<div class="dw-f dw-num"><label>${i18n(l)}</label><span class="dw-in"><input type="number" min="${min}" max="${max}" value="${c[key]}" ${onEv("input",["dwSet",id,key,onEv.value,onEv.el])}><span>${i18n(unit)}</span></span>${help?dwHelp(help):""}</div>`;
}
function dwChips(id,list,cur,fn,sid=""){
  return`<div class="dw-chips">${list.map(cl=>`<button type="button" class="dw-chip${cur.includes(cl)?" on":""}" aria-pressed="${cur.includes(cl)}" ${onEv("click",sid?[fn,id,sid,cl]:[fn,id,cl])}>${cur.includes(cl)?lu("check",12):""}${i18n(DW_CLS[cl])}</button>`).join("")}</div>`;
}
function dwSizeHtml(id){
  const c=dwC(detNodeOf(id)),p=v=>Math.round(v*1000)/10;
  const row=(m,l)=>`<div class="dw-sz-r"><span>${i18n(l)}</span><span class="dw-in"><input type="number" min="0" max="100" step="0.5" value="${p(c[m][0])}" data-dw-size="${m}.0" ${onEv("input",["dwSet",id,m+".0",onEv.value,onEv.el])}><span>×</span><input type="number" min="0" max="100" step="0.5" value="${p(c[m][1])}" data-dw-size="${m}.1" ${onEv("input",["dwSet",id,m+".1",onEv.value,onEv.el])}><span>% ${i18n("кадра")}</span></span><span class="sub dw-nolim" data-dw-nolim="${m}"${(m==="min"?dwNoMin(c):dwNoMax(c))?"":" hidden"}>${i18n("без ограничения")}</span></div>`;
  return`<div class="dw-f">${row("min","Не меньше")}${row("max","Не больше")}
    ${dwHelp(dw.lay.size&&!id.startsWith(DC_V)?"Кадр показывает рамки размеров. Чтобы изменить размер, тянуть угол рамки мышью.":"Детектор не замечает объекты меньше и больше этих размеров. Консоль считает ширину и высоту в процентах кадра.")}</div>`;
}
// Исключение (subx) и дополнительная область (subi) поддетектора на кадре: «subx:<id поддетектора>~<id исключения>»
function dwSubX(c,zid,kd="subx"){const[sid,xid]=String(zid).split("~"),s=c.subs.find(y=>y.id===sid);return{s,x:s?dwSubXList(s,kd)?.find(y=>y.id===xid)||null:null}}
// Куда идёт объект на кадре при направлении v (ab или ba) у линии pts: слова по вектору от стороны A к стороне B.
// Сторона A — где (p1−p0)×(x−p0) < 0, объект идёт от неё к стороне B. Считаем в пикселях кадра 16:9.
// Нет линии — пустая строка
function dwDirWords(pts,v){
  if(!pts||pts.length<2||(v!=="ab"&&v!=="ba"))return"";
  const dx=(pts[pts.length-1][0]-pts[0][0])*16,dy=(pts[pts.length-1][1]-pts[0][1])*9,k=v==="ab"?1:-1,mx=-dy*k,my=dx*k;
  if(!mx&&!my)return"";
  return Math.abs(mx)>=Math.abs(my)?(mx>0?"слева направо":"справа налево"):(my>0?"сверху вниз":"снизу вверх");
}
// Направление: сначала слова, буквы в скобках — «Справа налево (A → B)»; нет линии — «A → B»; «В обе стороны» без изменений.
// low — со строчной буквы, внутри фразы. У перехода между областями (a2a) — подписи окна: «Из 1 в 2»
function dwDirText(pts,v,low,a2a){
  const lc=t=>low?t.charAt(0).toLowerCase()+t.slice(1):t;
  if(a2a)return lc(i18n({ab:"Из 1 в 2",ba:"Из 2 в 1",both:"В обе стороны"}[v]));
  const l=DW_DIR_RU[v],w=dwDirWords(pts,v);
  if(!w)return v==="both"?lc(i18n(l)):i18n(l);
  const t=i18n(w);
  return`${low?t:t.charAt(0).toUpperCase()+t.slice(1)} (${l})`;
}
// Три кнопки направления; line — точки линии A–B: тогда у «A → B» и «B → A» слова идут первыми, куда идёт объект на кадре
function dwDirHtml(id,cur,fn,sid="",line=null){
  return`<span class="dw-seg">${["ab","ba","both"].map(v=>`<button type="button" class="${cur===v?"on":""}" ${onEv("click",sid?[fn,id,sid,v]:[fn,id,v])}>${dwDirText(line,v)}</button>`).join("")}</span>`;
}
// Вкладка карточки: «Поддетекторы», если поддетектор выбран или создаётся; иначе — что выбрал пользователь
function dwPtab(){return dw.subSel||dw.subNew?"sub":(dw.ptab||"det")}
function dwPtabSet(v){
  if(v!=="sub"||dwPtab()==="sub"){dw.subSel=null;dw.subNew=false}
  dw.ptab=v;dwSubToolDrop();gear();renderTree();
  const r=document.getElementById("dwRight");if(r)r.scrollTop=0;
}
function dwStateHtml(d){
  const n=dwDiffRows(d).length,no=licDetNo(d);
  const st=n?`<span class="dw-dirty">${i18n("Не применено")}: ${n} ${i18n(plural(n,"изменение|изменения|изменений"))}</span>`
    :no?"":`<span class="sub">${i18n("Детектор работает с этими настройками")}</span>`;
  return dwLicHtml(d,no)+st;
}
// Лицензия детектора (пункт C19): функция ключа, занято в домене, переход к лицензиям. Детектор без лицензии — ещё и заметка
function dwLicHtml(d,no){
  const i=licDetInfo(d);if(!i)return"";
  const r=i.row,use=r?`${i18n("Занято")}: ${r.used} ${i18n("из")} ${licTot(r.cap==null?Infinity:r.cap)}`:i.wait?i18n("Загрузка…"):"";
  const go=licPageOn()?`<button type="button" class="lk lk-act" ${onEv("click",["dwLicGo",`${d.id}`])}>${i18n("Открыть лицензии")}</button>`:"";
  return(no?`<div class="nt err" role="status" data-dw-lic-no>${i18n("Нет свободной лицензии «{функция}», поэтому детектор не работает. Чтобы детектор работал, освободить лицензию или добавить ключ.").replace("{функция}",escHtml(i18n(i.name)))}</div>`:"")
    +`<p class="dw-lic" data-dw-lic><span class="dw-lic-t"><span class="sub">${i18n("Лицензия")}</span> <b>${escHtml(i18n(i.name))}</b>${use?` · ${use}`:""}</span>${go}</p>`;
}
// Переход на страницу «Лицензии» домена детектора (правило «Моргание при переходе по ссылке»): моргают заголовок,
// пункт «Лицензии» меню опций и карточка ключа домена (licGoKey прокручивает к ней)
function dwLicGo(id){
  const d=detNodeOf(id);if(!d)return;
  const dom=nodeDomainId(d),key=LIC_KEYS.find(k=>k.api.domainIds.includes(dom));
  licGoAll(dom,key?.id);
  if(licPageOn())accFlash(()=>[...document.querySelectorAll('#main .hd h1, [data-go="opt:lic"]')]);
}
// ── План и «Применить»: как у карточки объекта (cardFootHtml → cardPlanOpen → очередь) ──
const DW_DIR_RU={ab:"A → B",ba:"B → A",both:"В обе стороны"};
const DW_CROSS_RU={"":"Нет","in":"Внутрь","out":"Наружу","both":"В обе стороны"};
function dwFrontText(a){return a.front==null?i18n("Нет"):`${i18n("Сторона")} ${a.front+1}–${(a.front+1)%a.pts.length+1}`}
// Что добавит консоль: вид поддетектора всегда, остальное — только значения, которые отличаются от умолчаний схемы (dwSubNew):
// диапазон, области, пауза и кадры у «Множества объектов»; направление, ширина полосы, время и режим, что искать, исключения, классы
function dwSubAddText(x){
  const lc=t=>t.charAt(0).toLowerCase()+t.slice(1),n=(v,f)=>`${v} ${i18n(plural(v,f))}`,def=dwSubNew(x.kind,x.name,x.id),p=[];
  p.push(i18n(DW_SUBN[x.kind]||x.kind));
  if(x.kind==="multi"){
    if(x.rmode!==def.rmode||x.count!==def.count||x.maxc!==def.maxc)p.push(i18n(x.rmode==="out"?"вне диапазона {от}–{до}":"в диапазоне {от}–{до}").replace("{от}",x.count).replace("{до}",x.maxc??"∞"));
    if((x.xin||[]).length)p.push(n(1+x.xin.length,"область|области|областей"));
    if(x.cool!==def.cool)p.push(`${lc(i18n("Пауза между событиями"))} ${x.cool} ${i18n("с")}`);
    if(x.cf!==def.cf)p.push(`${lc(i18n("Кадров подряд"))} ${x.cf}`);
  }
  if((dwSubLn(x)||x.kind==="a2a")&&x.dir!==def.dir)p.push(`${lc(i18n("Направление"))}: ${dwDirText(x.line,x.dir,true,x.kind==="a2a")}`);
  if(x.kind==="stripe"&&x.width!==def.width)p.push(`${lc(i18n("Ширина полосы"))} ${x.width} ${i18n("% высоты кадра")}`);
  if(["dwell","stop","abandoned"].includes(x.kind)&&(x.time!==def.time||x.mode!==def.mode))p.push(`${i18n({gt:"дольше",lt:"меньше",eq:"ровно"}[x.mode]||x.mode)} ${x.time} ${i18n("с")}`);
  if(x.kind==="abandoned"&&x.lost!==def.lost)p.push(`${lc(i18n("Что искать"))}: ${lc(i18n({left:"Оставленный",taken:"Унесённый",any:"Любой"}[x.lost]||x.lost))}`);
  if(x.kind!=="mask"&&(x.ex||[]).length)p.push(n(x.ex.length,"исключение|исключения|исключений"));
  if(JSON.stringify([...x.classes].sort())!==JSON.stringify([...def.classes].sort()))p.push(`${lc(i18n("Классы объектов"))}: ${x.classes.map(k=>i18n(DW_CLS[k])).join(", ")||"—"}`);
  return`${i18n("консоль добавит")}: ${p.join(", ")}`;
}
function dwDiffRows(d){
  const c=dwC(d),s=dwSaved(d),out=[];
  const ne=(a,b)=>JSON.stringify(a)!==JSON.stringify(b),pc=v=>(v*100).toFixed(1).replace(/\.0$/,"");
  const row=(keys,label,fromT,toT)=>out.push({keys,label,fromT:String(fromT),toT:String(toT)});
  // Число зон словами в правильной форме: «1 зона, 2 исключения»; у видов с областями — «2 области»
  const zn=a=>{
    const ins=a.filter(x=>x.type==="in").length,ex=a.filter(x=>x.type==="ex").length,t=(n,f)=>`${n} ${i18n(plural(n,f))}`;
    return[t(ins,dwZm(d)?.area?"область|области|областей":"зона|зоны|зон"),...(ex?[t(ex,"исключение|исключения|исключений")]:[])].join(", ");
  };
  // Зоны, у которых точки другие, по именам: «Зона 1, Исключение 2: другие точки»
  // Область, нарисованная заново, получает новый id: тогда зоны сравниваются по порядку, а id — только когда числа разные
  const movedAreas=(c2,s2)=>c2.filter((x,i)=>{const o=c2.length===s2.length?s2[i]:s2.find(y=>y.id===x.id);return o&&JSON.stringify(o.pts)!==JSON.stringify(x.pts)}).map(dwAreaName);
  if(dwKindOf(d)==="visitors"){
    // Счётчик посетителей: области 1 и 2; обмен точками — «области поменялись местами»
    const P=(a,n)=>JSON.stringify(a.find(x=>x.sec===n)?.pts||null),sw=P(c.areas,1)===P(s.areas,2)&&P(c.areas,2)===P(s.areas,1)&&P(c.areas,1)!=="null"&&P(c.areas,2)!=="null";
    const nm=a=>[1,2].filter(n=>a.some(x=>x.sec===n)).map(n=>`${i18n("Область")} ${n}`).join(", ")||"—";
    if(ne(c.areas,s.areas))row(["areas"],"Области",nm(s.areas),sw?i18n("области поменялись местами"):nm(c.areas)===nm(s.areas)?(()=>{const m=[1,2].filter(n=>P(c.areas,n)!==P(s.areas,n)).map(n=>`${i18n("Область")} ${n}`);return m.length?`${m.join(", ")}: ${i18n("другие точки")}`:i18n("другие точки на кадре")})():nm(c.areas));
    if(c.vc.on!==s.vc.on)row(["vc"],"Считать людей в помещении",i18n(s.vc.on?"вкл":"выкл"),i18n(c.vc.on?"вкл":"выкл"));
    if(c.vc.max!==s.vc.max)row(["vc"],"Порог людей в помещении",s.vc.max,c.vc.max);
    if(c.vc.start!==s.vc.start)row(["vc"],"Людей в помещении сейчас",s.vc.start,c.vc.start);
  }else if(ne(c.areas,s.areas)){const a=zn(s.areas),b=zn(c.areas),pt=x=>JSON.stringify(x.map(y=>y.pts));if(a!==b||pt(c.areas)!==pt(s.areas)||s.areas.some(x=>x.adj)){const m=a===b?movedAreas(c.areas,s.areas):[];row(["areas"],"Зоны",a,a!==b?b:m.length?`${m.join(", ")}: ${i18n("другие точки")}`:i18n("другие точки на кадре"))}}
  // Название, описание, передняя сторона и пересечение границы — строка плана на каждое поле зоны: человек видит, что уйдёт
  if(dwKindOf(d)!=="visitors")c.areas.forEach(a=>{const o=s.areas.find(x=>x.id===a.id);if(!o)return;const zl=`${i18n("Зона")} «${dwAreaName(a)}»`;
    if((o.name||"")!==(a.name||""))row(["areas"],`${zl}: ${i18n("название")}`,o.name||"—",a.name||"—");
    if((o.desc||"")!==(a.desc||""))row(["areas"],`${zl}: ${i18n("описание")}`,o.desc||"—",a.desc||"—");
    if(o.front!==a.front)row(["areas"],`${zl}: ${i18n("передняя сторона")}`,dwFrontText(o),dwFrontText(a));
    if((o.cross||null)!==(a.cross||null))row(["areas"],`${zl}: ${i18n("пересечение границы")}`,i18n(DW_CROSS_RU[o.cross||""]),i18n(DW_CROSS_RU[a.cross||""]))});
  if(ne(c.line,s.line))row(["line"],"Линия A → B",s.line?`${s.line.length} ${i18n(plural(s.line.length,"точка|точки|точек"))}`:"—",c.line?`${c.line.length} ${i18n(plural(c.line.length,"точка|точки|точек"))}, ${i18n("другие точки на кадре")}`:"—");
  if(ne(c.lmeta?.name||"",s.lmeta?.name||""))row(["lmeta"],"Название линии",s.lmeta?.name||"—",c.lmeta?.name||"—");
  if(ne(c.lmeta?.desc||"",s.lmeta?.desc||""))row(["lmeta"],"Описание линии",s.lmeta?.desc||"—",c.lmeta?.desc||"—");
  if(c.dir!==s.dir)row(["dir"],"Направление",dwDirText(s.line,s.dir),dwDirText(c.line,c.dir));
  const sz=(a,none)=>a[0]===none&&a[1]===none?i18n("без ограничения"):`${pc(a[0])} × ${pc(a[1])} % ${i18n("кадра")}`;
  if(ne(c.min,s.min))row(["min","minAt"],"Размер объекта не меньше",sz(s.min,0),sz(c.min,0));
  if(ne(c.max,s.max))row(["max","maxAt"],"Размер объекта не больше",sz(s.max,1),sz(c.max,1));
  if(c.sens!==s.sens)row(["sens"],"Чувствительность",s.sens,c.sens);
  if(c.delay!==s.delay)row(["delay"],"Движение длится не меньше",`${s.delay} ${i18n("с")}`,`${c.delay} ${i18n("с")}`);
  if(ne(c.classes,s.classes)){const t=a=>a.map(x=>i18n(DW_CLS[x])).join(", ")||"—";row(["classes"],"Классы объектов",t(s.classes),t(c.classes))}
  if(c.conf!==s.conf)row(["conf"],"Уверенность нейросети не ниже",`${s.conf}%`,`${c.conf}%`);
  if(ne(c.pw,s.pw))row(["pw"],"Ширина номера",dwPwText(s),dwPwText(c));
  if(c.count!==s.count)row(["count"],"Людей в зоне не меньше",s.count,c.count);
  if(c.hold!==s.hold)row(["hold"],"Группа стоит дольше",`${s.hold} ${i18n("с")}`,`${c.hold} ${i18n("с")}`);
  if(c.stay!==s.stay)row(["stay"],"Предмет лежит дольше",`${s.stay} ${i18n("с")}`,`${c.stay} ${i18n("с")}`);
  nnDiffRows(d,dwKindOf(d),row);
  dwRuleRows(d,c,s,row);
  dwShapeRows(d,c,s,row);
  // Тонкая настройка: поле семейства — строка плана, когда значение изменилось
  if(c.fine&&s.fine)DW_FINE.forEach(x=>{if(x.t==="stream"||!x.fam.includes(dwKindOf(d)))return;if(ne(c.fine[x.f],s.fine[x.f])){const t=v=>{const o={...c.fine};c.fine[x.f]=v;const r=dwFineText(d,x);c.fine=o;return r};row(["fine"],x.l,t(s.fine[x.f]),dwFineText(d,x))}});
  if(dwKindOf(d)==="meta")metaDiffRows(d,row);
  if(c.arc&&s.arc)DW_ARC_F.forEach(([f,l])=>{if(dwArcHas(d,f)&&c.arc[f]!==s.arc[f])row(["arc"],l,i18n(s.arc[f]?"вкл":"выкл"),i18n(c.arc[f]?"вкл":"выкл"))});
  if(ne(c.subs,s.subs)){
    const was=new Map(s.subs.map(x=>[x.id,x]));
    c.subs.forEach(x=>{const o=was.get(x.id);if(!o)row(["subs"],`${i18n("Поддетектор")} «${x.name}»`,"—",dwSubAddText(x));
      else if(ne(o,x))row(["subs"],`${i18n("Поддетектор")} «${x.name}»`,i18n(o.on?"вкл":"выкл"),o.on!==x.on?i18n(x.on?"вкл":"выкл"):i18n("другие настройки"))});
    s.subs.forEach(o=>{if(!c.subs.some(x=>x.id===o.id))row(["subs"],`${i18n("Поддетектор")} «${o.name}»`,i18n(o.on?"вкл":"выкл"),i18n("консоль удалит"))});
  }
  // Правило детектора (пункт D9): строка после строк детектора — создать, изменить или удалить правило
  out.push(...drlRows(d));
  return out;
}
// Нижняя полоса карточки: та же, что у карточки объекта — «Не применено: N · Сбросить · Показать план»
function dwFootHtml(){
  if(app!=="hw")return null;
  // Детектор без кадра — полоса карточки; есть строка правила детектора (пункт D9) — эта полоса
  const n=find(sel)?.n;if(!n||!handOf(n,"det")||dwNoFrame(n,dwKindOf(n))&&!drlRows(n).length)return null;
  // Правки полей контракта («Включён», «Дополнительно») идут прежним черновиком карточки (cardDiff) — их строки тоже здесь
  const d=[...dwDiffRows(n),...dwCardRows(n)];
  if(dw.sent[n.id]||drlBusy.has(n.id))return`<div class="main-actions bk-foot card-foot" id="cardFoot"><span class="sub bk-foot-text">${i18n("Консоль применяет изменения. Править настройки можно после конца операции.")}</span></div>`;
  if(!d.length)return`<div id="cardFoot" hidden></div>`;
  const busy=bq&&!bq.finished;
  // Полоса появляется только с первой правкой — плавно, а не рывком
  const appear=document.getElementById("cardFoot")?.hidden?" dw-foot-in":"";
  return`<div class="main-actions bk-foot card-foot${appear}" id="cardFoot"><span class="sub bk-foot-text">${i18n("Не применено")}: <b>${d.length}</b> ${i18n(plural(d.length,"изменение|изменения|изменений"))} — ${escHtml(d.slice(0,2).map(r=>i18n(r.label)).join(", "))}${d.length>2?"…":""}</span><span class="tfoot-gap"></span>
    <button type="button" class="btn s" ${onEv("click",["dwRevert",`${n.id}`])}>${i18n("Сбросить")}</button>
    <button type="button" class="btn s pri" ${busy?`data-loading aria-busy="true" aria-disabled="true" data-tip="${i18n("Консоль выполняет групповую операцию. План можно применить после конца операции")}"`:""} ${onEv("click",["dwPlan",`${n.id}`])}>${i18n("Показать план")} (${d.length})</button></div>`;
}
function dwCardRows(n){return cardDraft&&cardDraft.id===n.id?cardDiff():[]}
function dwPlan(id){
  const n=detNodeOf(id),d=[...dwDiffRows(n),...dwCardRows(n)];if(!d.length){toast("Нечего применять");return}
  if(bq&&!bq.finished){toast("Групповая операция ещё не закончена. Подождать её конца");return}
  const rows=d.map((r,i)=>`<tr><td class="bk-num">${i+1}</td><td>${escHtml(i18n(r.label))}</td><td class="bk-note">${escHtml(r.fromT)}</td><td><b>${escHtml(r.toT)}</b></td></tr>`).join("");
  const k=dwKindOf(n),P=dw.per*60,nb=dwFiresIn(dwSaved(n),k,dw.T-P,dw.T).length;
  // Правило детектора (пункт D9): своя строка плана и свой запрос; только правило — без слов о сработках и операции
  const dr=d.some(r=>r.keys?.[0]==="drule"),onlyR=d.every(r=>r.keys?.[0]==="drule");
  openBulkModal(`${i18n("План")}: «${escHtml(locName(n))}», ${d.length} ${i18n(plural(d.length,"изменение|изменения|изменений"))}`,
    `<table class="bk-table"><thead><tr><th>#</th><th>${i18n("Параметр")}</th><th>${i18n("Было")}</th><th>${i18n("Станет")}</th></tr></thead><tbody>${rows}</tbody></table>
     ${onlyR?"":`<p class="sub" style="margin:10px 0 0">${i18n("Детектор начнёт работать с новыми настройками после «Применить». Вкладка «Сработки до и после новых настроек» под кадром покажет сработки прежних и новых настроек.")} ${i18n("За последние")} ${dw.per} ${i18n("мин")}: ${nb} ${i18n(plural(nb,"сработка|сработки|сработок"))}.</p>
     <p class="sub">${i18n("Консоль отправит изменения детектора и его поддетекторов на сервер одной операцией. Итог будет в отчёте. Чтобы вернуть прежние настройки, нажать «Отменить» в уведомлении.")}</p>`}
     ${dr?`<p class="sub" data-plan-drule${onlyR?` style="margin:10px 0 0"`:""}>${i18n("Консоль отправит правило детектора на сервер отдельным запросом. Итог будет в отчёте. Чтобы вернуть прежнее правило, нажать «Отменить» в уведомлении.")}</p>`:""}
     ${onlyR?"":`<p class="sub" data-plan-stub>${i18n("Заглушка: превью сработок консоль считает в браузере, сервер его не отдаёт.")}</p>`}`,
    `<button type="button" class="btn" ${onEv("click",["closeBulkModal"])}>${i18n("Назад")}</button><button type="button" class="btn pri" ${onEv("click",["closeBulkModal"],["dwApply",`${id}`])}>${i18n("Применить")} (${d.length})</button>`,"bbox-wide");
}
// «Применить»: ОДНА операция POST /operations. Шаги: patch детектора (настройки окна и поля карточки вместе), createUnit
// для новых поддетекторов, patch изменённых, delete убранных. «Отменить» в уведомлении откатывает операцию целиком
function dwSteps(n,cr){
  const id=n.id,k=dwKindOf(n),c=dwC(n),s=dwSaved(n);
  // Свойства детектора: что отличается от сохранённых. Зоны уходят вместе: zone — первая зона, extraZones — остальные
  const np=dwDetProps(c,k,n),pp=dwPropsPatch(np,dwDetProps(dwRawModel(s),k,n));
  if("zone" in pp||"extraZones" in pp){pp.zone=np.zone;if("extraZones" in np)pp.extraZones=np.extraZones}
  // Сервер сливает zone по JSON Merge Patch: поле, которое было у зоны и которого теперь нет (пустое название), уходит как null
  const sz=dwDetProps(dwRawModel(s),k,n).zone;if(pp.zone&&sz)Object.keys(sz).forEach(f=>{if(!(f in pp.zone))pp.zone[f]=null});
  if("zoneTo" in pp)pp.zoneTo=np.zoneTo;
  if(k==="meta")Object.assign(pp,metaPatch(n));
  const items=[],names=[],made=[];
  // Поля карточки (имя, «Включён», метки, вид…) идут тем же шагом patch
  const ci=cr.length?cardApiItems(n,cr):[];
  if(!ci)return null;
  const base=opItems(ci);
  let dp=base.find(x=>x.uid===id&&x.patch);
  if(Object.keys(pp).length){
    if(!dp){dp={uid:id,patch:{}};base.unshift(dp)}
    dp.patch.properties=Object.assign(dp.patch.properties||{},pp);
  }
  // Вид сменили на встроенный: analyticsKind действует только при other
  const dk=dp?.patch.properties?.detectorKind;
  if(dk&&dk!=="other"&&n.analyticsKind)dp.patch.properties.analyticsKind=null;
  base.forEach(x=>{items.push(x);names.push(x.uid===id&&x.patch?i18n("Настройки детектора"):x.folders?i18n("Папки"):i18n("Настройки детектора"))});
  const was=new Map(s.subs.map(x=>[x.id,x]));
  c.subs.forEach(x=>{
    const o=was.get(x.id);
    if(!o){made.push([items.length,x.id]);items.push({uid:id,createUnit:{kind:kindToCreate("subdet",nodeKind(n)),name:x.name,properties:{subdetectorKind:x.kind,...dwSubProps(x,k)}}});names.push(`${i18n("Поддетектор")} «${x.name}»: ${i18n("создать")}`);return}
    const patch={},xp=dwSubProps(x,k),sp=dwPropsPatch(xp,dwSubProps(o,k));
    // Зона уходит целиком, с shape: слияние по точкам оставило бы на сервере прежнюю форму (rect с четырьмя точками)
    ["zone","zoneTo"].forEach(f=>{if(f in sp)sp[f]=xp[f]??null});
    // Поле, которое было у зоны и которого теперь нет (удалили первую область с названием), уходит как null
    const oz=dwSubProps(o,k).zone;if(sp.zone&&oz)Object.keys(oz).forEach(f=>{if(!(f in sp.zone))sp.zone[f]=null});
    if(Object.keys(sp).length)patch.properties=sp;
    if(x.name!==o.name)patch.name=x.name;
    if(Object.keys(patch).length){items.push({uid:x.id,patch});names.push(`${i18n("Поддетектор")} «${x.name}»: ${i18n("изменить")}`)}
  });
  s.subs.forEach(o=>{if(!c.subs.some(x=>x.id===o.id)){items.push({uid:o.id,delete:true});names.push(`${i18n("Поддетектор")} «${o.name}»: ${i18n("удалить")}`)}});
  return{items,names,made};
}
// Правило детектора после очереди карточки, которую только что начал cardApply: шаг после операции (o.late) в той же
// очереди, «Отменить» откатывает и его. Очередь не началась (карточка отказала) — правило ждёт в черновике, тост говорит об этом
function drlAfter(n,q0){
  // Шаг после операции идёт только в очереди операции на сервере (apiQueue): очередь без сервера его не выполнила бы
  if(!bq||bq===q0||bq.finished||!bq.api){toast(i18n("Правило детектора не применено. Нажать «Применить» ещё раз."));return}
  const ro=drlOps(n);if(!ro.length)return;
  ro.forEach(o=>o.late=true);
  const q=bq;q.steps[q.steps.length-1].ops.push(...ro);q.total+=ro.length;
  const u=q.afterUndo;q.afterUndo=()=>{u?.();if(ro[0].state==="ok")ro[0].undo?.()};
  renderRailStatus();
}
function dwApply(id){
  // Строка правила детектора (пункт D9) — не шаг операции: отдельный запрос (drlOps), своя очередь после операции детектора
  const n=detNodeOf(id),all=dwDiffRows(n),d=all.filter(r=>r.keys[0]!=="drule"),rr=all.length-d.length,cr=dwCardRows(n);if(!all.length&&!cr.length)return;
  // Файл нейросети — заглушка в странице. Ошибка выбора не пускает «Применить»; только эти правки — без операции
  const nnP=nnProblem(n,dwKindOf(n));if(nnP){toast(nnP.t);return}
  const subP=dwSubProblem(n);if(subP){toast(subP.t);return}
  // Только правки нейросети (и, может быть, поля карточки): выбор нейросети сохраняется в странице, карточка — своей операцией
  // Поле карточки и правило вместе: правило — после очереди карточки, без второго «Применить» (ревью прототипа 153)
  if(d.length&&d.every(r=>r.keys[0]==="nn")){nnCommit(id);toast("Консоль сохранила выбор нейросети. Заглушка: сервер его не получил.");if(cr.length){const q0=bq;cardApply();if(rr)drlAfter(n,q0)}else if(rr)drlApply(n);else gear();return}
  // Вместе с настройками детектора выбор нейросети сохраняется, только когда операция прошла (afterOk)
  const nnSnap=JSON.parse(JSON.stringify(nnD(id)));
  if(bq&&!bq.finished){toast("Групповая операция ещё не закончена. Подождать её конца");return}
  if(!d.length&&!cr.length){drlApply(n);return}
  if(!d.length&&!rr){cardApply();return}
  if(busyRefuse(id))return;
  // Детектора ещё нет на сервере (черновик «Новый детектор»): настройки окна уходят после его создания
  if(!hwVer.has(id)){
    if(!cr.length){toast("Детектора ещё нет на сервере. Сначала применить новый детектор");return}
    toast("Консоль применит новый детектор. Потом нажать «Применить» ещё раз, чтобы отправить настройки окна.");cardApply();return}
  const st=dwSteps(n,cr);
  if(!st||!st.items.length){toast("Консоль не может отправить эти изменения одной операцией. Применить изменения карточки отдельно или нажать «Сбросить».");return}
  const s=dwSaved(n),prev=dwClone(s),T0=dw.T,rows=[...d,...cr].filter(r=>r.keys?.[0]!=="nn"),own=rows.filter(r=>r.keys?.[0]!=="subs"),q0=bq,ro=drlOps(n);
  // Черновик и сохранённое на момент «Применить»: если операция пройдёт не целиком, черновик вернётся (dwSync)
  const draft=dwClone(dwC(n));
  dw.pv="cmp";
  if(cr.length){cardFns("plan.commit").forEach(f=>f(n.id));cardRestore()}
  const label=r=>`${i18n(r.label)}: ${r.toT}`;
  // Шаг очереди на шаг операции, по порядку: ход операции приходит по номеру шага
  const ops=st.items.map((it,i)=>({...mkOp(n,it.uid===id&&it.patch&&own.length?`${st.names[i]}: ${own.slice(0,2).map(label).join("; ")}${own.length>2?"…":""}`:st.names[i],"param"),state:"wait",msg:"",done:false}));
  // Новый поддетектор открыт под временным id: шаг create помнит его, и выбор переходит на uid сервера
  (st.made||[]).forEach(([i,sid])=>{if(ops[i])ops[i].dwTemp=sid});
  // «Отменить» удаления поддетектора из черновика после «Применить» уже не к месту: откат — «Отменить» операции
  removeToastAction("dwsub");
  const targets=[...new Set([id,...st.items.map(opTarget)])].filter(x=>hwVer.has(x));
  // Шаг правила детектора — в той же строке очереди, после операции детектора и только когда она прошла (o.late,
  // js/queue.js): операция не прошла — правило не меняется (ревью прототипа 153: правило уходило до операции)
  ro.forEach(o=>o.late=true);
  const k=rows.length+ro.length;
  apiQueue([{label:`«${locName(n)}»: ${k} ${plural(k,"изменение|изменения|изменений")}`,ops:[...ops,...ro]}],`«${locName(n)}»`,{undo:true,afterOk:()=>{dw.ap[id]={T:T0,prev};nn.saved[id]=nnSnap;metaDrop(id)}},
    bump=>API.post("/operations",{idempotencyKey:opKey(),items:st.items,expectedVersions:{...Object.fromEntries(targets.map(x=>[x,hwVer.get(x)])),...bump}}),ops);
  if(bq&&bq!==q0){dw.sent[id]={q:bq,draft,base:prev,made:st.made};
    // «Отменить» откатывает операцию детектора; правило возвращает свой обратный запрос
    if(ro.length)bq.afterUndo=()=>{if(ro[0].state==="ok")ro[0].undo?.()}}
  gear();
}
// ── Мета-детектор (C28) ──
// Поля meta… вида det (с 0.17.0). Правка идёт в черновик META_DRAFT; «Применить» окна детектора отправляет её
// тем же шагом patch, что и остальные настройки детектора (dwDiffRows, dwSteps). Нет поля — умолчание META_DEF
const META_DRAFT={};
const META_DEF={metaQueries:["","",""],metaThreshold:20,metaFrames:15,metaFps:1,metaSearch:false,metaSkipSimilar:true,metaDiff:25};
// Сохранённые значения: поля узла (devNode копирует свойства объекта), три строки запроса
function metaSaved(d){const m={};Object.keys(META_DEF).forEach(k=>m[k]=JSON.parse(JSON.stringify(d[k]!==undefined&&d[k]!==null?d[k]:META_DEF[k])));m.metaQueries=m.metaQueries.slice(0,3);while(m.metaQueries.length<3)m.metaQueries.push("");return m}
// META_BASE — сохранённые значения, от которых начат черновик. Чужая правка поля, которое здесь не трогали, приходит
// в черновик (как dwRebase у других детекторов): иначе «Применить» вернуло бы прежнее значение
const META_BASE={};
function metaRebase(d){
  const m=META_DRAFT[d.id],b=META_BASE[d.id],s=metaSaved(d);if(!m)return;
  Object.keys(META_DEF).forEach(k=>{if(b&&JSON.stringify(m[k])===JSON.stringify(b[k]))m[k]=JSON.parse(JSON.stringify(s[k]))});
  META_BASE[d.id]=s;
}
function metaDrop(id){delete META_DRAFT[id];delete META_BASE[id]}
// Запросы на сервер — без пустых строк
const metaQs=m=>m.metaQueries.map(x=>x.trim()).filter(Boolean);
// Что отличается от сохранённого: {поле: значение для patch}
function metaPatch(d){
  if(!META_DRAFT[d.id])return{};
  metaRebase(d);
  const c=META_DRAFT[d.id],s=metaSaved(d),out={};
  Object.keys(META_DEF).forEach(k=>{
    if(k==="metaQueries"){const a=metaQs(c);if(JSON.stringify(a)!==JSON.stringify(metaQs(s)))out[k]=a;return}
    if(c[k]!==s[k])out[k]=c[k];
  });
  return out;
}
// Подписи — как в окне (metaPanelHtml)
const META_LBL={metaQueries:"Что искать",metaThreshold:"Совпадение с запросом не ниже",metaFrames:"Совпадение подряд не меньше",metaFps:"Детектор проверяет",metaSearch:"Сохранять описания кадров",metaSkipSimilar:"Пропускать похожие кадры",metaDiff:"Кадр отличается от предыдущего больше чем на"};
const META_UNIT={metaFrames:"кадров",metaFps:"кадров в секунду"};
function metaVal(k,v){return k==="metaQueries"?(v.length?v.map(x=>`«${x}»`).join(", "):"—"):typeof v==="boolean"?i18n(v?"вкл":"выкл"):k==="metaThreshold"||k==="metaDiff"?`${v}%`:META_UNIT[k]?`${v} ${i18n(META_UNIT[k])}`:String(v)}
function metaDiffRows(d,row){
  const p=metaPatch(d),s=metaSaved(d);
  Object.keys(p).forEach(k=>row(["meta"],META_LBL[k],metaVal(k,k==="metaQueries"?metaQs(s):s[k]),metaVal(k,p[k])));
}
// ── Списки лиц и номеров (пробел C17; контракт 0.41.0, записи — 0.42.0) ──
// Списки ведут в облаке (AxxonNet, AxxonData, Axxon Datacenter), облако синхронизирует их с доменом. Консоль их только
// показывает: виды facelist и platelist без create, rename, delete, все свойства — только для чтения. В дереве списков нет
// (раскладка by: none): их читает GET /units?kind=, один раз за загрузку страницы
const LST_KINDS=["facelist","platelist"];
const LST_T={facelist:{title:"Списки лиц",one:"Список лиц",ent:"лицо|лица|лиц",det:"Детектор лиц"},platelist:{title:"Списки номеров",one:"Список номеров",ent:"номер|номера|номеров",det:"Детектор номеров"}};
const LST_SRC={axxonnet:"AxxonNet",axxondata:"AxxonData",datacenter:"Axxon Datacenter"};
const lstStore={load:null,done:false,failed:false,items:{facelist:[],platelist:[]},sel:{},kind:"facelist"};

function lstKindSet(k){lstStore.kind=k;paint()}
function lstOn(){return LST_KINDS.some(k=>KINDS.has(k))}
function lstEnsure(){
  if(lstStore.load||!lstOn())return lstStore.load;
  lstStore.load=Promise.all(LST_KINDS.filter(k=>KINDS.has(k)).map(k=>unitsAll({kind:k}).then(r=>{lstStore.items[k]=r})))
    .then(()=>{lstStore.done=true;ruleIdxDrop();paint()}).catch(()=>{lstStore.failed=true;paint()});
  return lstStore.load;
}
const LST_PL="АВЕКМНОРСТУХ",LST_LAT="ABEKMHOPCTYX";
// ── Записи списка: путь GET /units/{uid}/entries (контракт 0.42.0) ──
// Записей у списка — десятки тысяч, поэтому страницу, поиск и итог считает сервер. Бэкенд без операции listUnitEntries
// (контракт 0.41.0) — записи из поля entries, страницы и поиск на стороне страницы, как раньше.
// lstEnt — ответы по ключу «uid|q|offset|limit»: {items,total} | "wait" | "fail"; lstEntLast — последняя страница
// списка: пока сервер читает новую, видна она, а не пустая карточка. lstEntNm — подписи записей по id (для правила)
const lstEnt={},lstEntLast={},lstEntNm={};
function lstEntPath(){return can("listUnitEntries")}
function lstEntGet(uid,q,offset,limit){
  const k=[uid,q,offset,limit].join("|");
  if(lstEnt[k])return lstEnt[k];
  lstEnt[k]="wait";
  const qs={offset,limit};if(q)qs.q=q;
  API.get(`/units/${encodeURIComponent(uid)}/entries`,qs)
    .then(r=>{lstEnt[k]=r;lstEntLast[uid]={...r,q};(r.items||[]).forEach(e=>{lstEntNm[uid+"|"+e.id]=e});paint()})
    .catch(()=>{lstEnt[k]="fail";paint()});
  return"wait";
}
// Запись по id — для подписи выбранной записи в правиле: одна запись, а не весь список
function lstEntOne(uid,id){
  const k=uid+"|"+id;
  if(k in lstEntNm)return lstEntNm[k];
  lstEntNm[k]=undefined;
  API.get(`/units/${encodeURIComponent(uid)}/entries`,{ids:id,limit:1})
    .then(r=>{lstEntNm[k]=(r.items||[])[0]||null;paint()}).catch(()=>{lstEntNm[k]="fail";paint()});
  return undefined;
}
function lstCount(u){const p=u.properties||{};return Number.isFinite(p.entryCount)?p.entryCount:(p.entries||[]).length}
function lstComboRows(u,ents){return(ents||[]).map(e=>u.kind==="platelist"?{v:e.id,l:e.plate||e.id,sub:e.name||"",k:lstPlateKeys(e.plate).join(" ")}:{v:e.id,l:e.name||e.id})}
// Поле записи в правиле: варианты — первые COMBO_MAX записей по введённому тексту, ищет сервер
// Пока сервер ищет, в списке — «Консоль читает записи…»; запрос уходит после паузы в наборе (LST_COMBO_MS).
// Пункт «любая» — только без текста поиска: иначе Enter взял бы его, а не первую найденную запись
const LST_COMBO_MS=250;
function lstComboFetch(c){
  const u=lstById(c.spec.ctx?.listId);if(!u)return;
  const q=String(c.q||"").trim();
  c.srv=true;c.wait=true;c.err=false;
  clearTimeout(c.tm);
  c.tm=setTimeout(()=>{
    const qs={limit:COMBO_MAX};if(q)qs.q=q;
    API.get(`/units/${encodeURIComponent(u.uid)}/entries`,qs).then(r=>{
      if(combo!==c||String(c.q||"").trim()!==q)return;
      (r.items||[]).forEach(e=>{lstEntNm[u.uid+"|"+e.id]=e});
      c.all=[...(q?[]:(c.spec.head||[]).map(([v,l])=>({v,l}))),...lstComboRows(u,r.items)];c.total=r.total;c.wait=false;
      if(c.idx>=0&&q)c.idx=c.all.length?0:-1;
      comboRender();
    }).catch(()=>{if(combo!==c)return;c.wait=false;c.err=true;c.all=[];comboRender()});
  },q?LST_COMBO_MS:0);
}
// Номер ищут без пробелов и без разницы, латиница или кириллица: «А123ВС», «a123bc» и «а 123 вс» — один номер
function lstPlateKeys(pl){
  const s=String(pl||"").toUpperCase().replace(/\s+/g,"");
  const lat=[...s].map(c=>{const i=LST_PL.indexOf(c);return i<0?c:LST_LAT[i]}).join(""),cyr=[...s].map(c=>{const i=LST_LAT.indexOf(c);return i<0?c:LST_PL[i]}).join("");
  return[s,lat,cyr];
}
function lstNum(n){return Number(n||0).toLocaleString("ru-RU")}
// dom — только списки этого домена: облако синхронизирует список с доменом
function lstOf(kind,dom){lstEnsure();const a=lstStore.items[kind]||[];return dom?a.filter(u=>u.domainId===dom):a}
function lstById(uid){for(const k of LST_KINDS){const u=(lstStore.items[k]||[]).find(x=>x.uid===uid);if(u)return u}return null}
function lstEntText(kind,e){return kind==="platelist"?`${e.plate||""}${e.name?` · ${e.name}`:""}`:e.name||e.id}
// Записи для выбора: одного списка или всех списков вида (подпись выбранного в тексте правила)
function lstEntryOpts(kind,listId){
  const ls=listId?[lstById(listId)].filter(Boolean):LST_KINDS.filter(k=>!kind||k===kind).flatMap(k=>lstOf(k));
  // С путём записей (0.42.0) — только прочитанные записи (lstEntNm): весь список не читаем
  if(lstEntPath())return ls.flatMap(u=>Object.keys(lstEntNm).filter(k=>k.startsWith(u.uid+"|")&&lstEntNm[k]&&typeof lstEntNm[k]==="object").map(k=>[lstEntNm[k].id,lstEntText(u.kind,lstEntNm[k])]));
  return ls.flatMap(u=>(u.properties?.entries||[]).map(e=>[e.id,lstEntText(u.kind,e)]));
}
// Вид списков детектора: лица — face (analyticsKind faceTV, faceVA, faceVL), номера — lpr
function lstKindOfDet(d){const k=dwKindOf(d);return k==="lpr"?"platelist":k==="face"?"facelist":null}
// Детекторы, которые сверяют со списком: выбран явно или «все списки своего вида» (checkLists без lists)
function lstUsers(u){
  const out=[];
  walkAll(n=>{if(!handOf(n,"det")||n.checkLists!==true||lstKindOfDet(n)!==u.kind)return;const ls=n.lists||[];if(!ls.length||ls.includes(u.uid))out.push(n)});
  return out;
}
function lstWhen(iso){const ms=Date.parse(iso||"");return Number.isFinite(ms)?expTimeText(ms):i18n("нет данных")}
function lstPick(uid){const u=lstById(uid);if(u)lstStore.sel[u.kind]=uid;paint()}
function lstRowHtml(u){
  const p=u.properties||{},n=lstCount(u),us=lstUsers(u).length,on=lstStore.sel[u.kind]===u.uid;
  return`<div class="it lst-row${on?" on":""}" data-lst="${escHtml(u.uid)}" ${onEv("click",["lstPick",u.uid])}><span>${lu("list",16)}</span><span>${escHtml(u.name||u.uid)}<small>${lstNum(n)} ${i18n(plural(n,LST_T[u.kind].ent))} · ${escHtml(LST_SRC[p.source]||p.source||"")} · ${i18n("детекторов")}: ${us}</small></span></div>`;
}
function lstEntRow(kind,e){return`<div class="it lst-ent"><span>${lu(kind==="platelist"?"car":"user",16)}</span><span class="lst-ent-m">${escHtml(kind==="platelist"?e.plate||e.id:e.name||e.id)}</span>${kind==="platelist"?`<span class="lst-ent-s">${escHtml(e.name||"—")}</span>`:""}</div>`}
// Записи через путь: та же разметка, что у listCard (поиск, строки .pg-rows, подвал .tfoot), но страницу и итог дал сервер
function lstEntriesSrv(u,title,mid,ph){
  const kind=u.kind,key="lstent:"+u.uid,q=String(listQ[key]||"").trim(),total0=lstCount(u);
  // Номер страницы не дальше последней: после смены размера страницы прежний номер мог уйти за конец списка
  const known=q?(lstEntLast[u.uid]?.q===q?lstEntLast[u.uid].total:null):total0;
  let page=Math.max(1,pageNo[key]||1);
  if(known!=null&&page>pageLast(known)){page=pageLast(known);pageNo[key]=page}
  let r=lstEntGet(u.uid,q,(page-1)*pageSize,pageSize);
  if(typeof r==="object"&&r.total>0&&r.offset>=r.total){pageNo[key]=pageLast(r.total);r=lstEntGet(u.uid,q,(pageNo[key]-1)*pageSize,pageSize)}
  const got=typeof r==="object"?r:null,show=got||(r==="wait"&&lstEntLast[u.uid])||null;
  const total=show?show.total:q?0:total0;
  let rows;
  if(r==="fail")rows=`<p class="sub">${i18n("Консоль не прочитала записи. Чтобы повторить, обновить страницу.")}</p>`;
  else if(!show)rows=`<p class="sub">${i18n("Консоль читает записи…")}</p>`;
  else rows=(show.items||[]).map(e=>lstEntRow(kind,e)).join("")||`<p class="sub">${i18n(q?"Ничего не найдено":"В списке нет записей")}</p>`;
  const body=listSearchHtml(key,ph,"list")+mid+`<div class="pg-rows${r==="wait"&&show?" lst-wait":""}">${rows}</div>`
    +(total||pgAvg[key]?`<div class="tfoot">${pagerHtml(key,total,"list",LST_T[kind].ent)}</div>`:"");
  return card(title,body);
}
function lstEntriesCard(u){
  const p=u.properties||{},ents=p.entries||[],kind=u.kind,link="";
  const us=lstUsers(u);
  const usT=us.length?us.map(d=>`<a href="#" ${onEv("click",["openNode",d.id,{app:"hw"}])}>${escHtml(locName(d))}</a>`).join(", "):i18n("ни один детектор не сверяет с этим списком");
  const cnt=lstCount(u),title=`«${escHtml(u.name||u.uid)}» · ${lstNum(cnt)} ${i18n(plural(cnt,LST_T[kind].ent))}`;
  const mid=`<p class="sub lst-use">${escHtml(LST_SRC[p.source]||p.source||"")} · ${i18n("синхронизирован")}: ${escHtml(lstWhen(p.syncedAt))}<br>${i18n("Сверяют")}: ${usT}</p>`;
  const ph=kind==="platelist"?"Номер или владелец: А123ВС, a123bc…":"Фамилия или имя…";
  if(lstEntPath())return lstEntriesSrv(u,title,mid,ph);
  return listCard({key:"lstent:"+u.uid,title,head:link,items:ents,
    text:e=>[e.name,...(kind==="platelist"?lstPlateKeys(e.plate):[]),e.id],
    row:e=>lstEntRow(kind,e),mid:()=>mid,empty:"В списке нет записей",ph,unit:LST_T[kind].ent});
}
// Вкладка домена «Списки»: переключатель вида «Списки лиц | Списки номеров» (уровень ниже вкладок карточки, не второй
// ряд вкладок), под ним — список и записи (list–detail): слева узкий перечень списков вида с поиском, справа записи
// выбранного списка. Виды не смешиваются. Выбор списка помнится по виду
function listsTabHtml(n){
  lstEnsure();
  const kinds=LST_KINDS.filter(k=>KINDS.has(k));if(!kinds.includes(lstStore.kind))lstStore.kind=kinds[0];
  const kind=lstStore.kind;
  const dom=handOf(n,"domain")?n:find(nodeDomainId(n))?.n,T=LST_T[kind];
  let lead=`<p class="sub lst-lead">${i18n(kind==="platelist"?"Списки номеров создают в облаке: AxxonNet, AxxonData или Axxon Datacenter. Облако синхронизирует их с доменом. Консоль показывает списки и не меняет их.":"Списки лиц создают в облаке: AxxonNet, AxxonData или Axxon Datacenter. Облако синхронизирует их с доменом. Консоль показывает списки и не меняет их.")}</p>`;
  if(!lstStore.done&&!lstStore.failed)return lead+`<p class="sub">${i18n("Консоль читает списки…")}</p>`;
  if(lstStore.failed)return lead+`<p class="sub">${i18n("Консоль не прочитала списки. Чтобы повторить, обновить страницу.")}</p>`;
  const did=dom?.id||nodeDomainId(n),ls=lstOf(kind,did);
  const seg=kinds.length>1?`<div class="rl-seg lst-seg" role="radiogroup" aria-label="${i18n("Вид списков")}">${kinds.map(k=>`<button type="button" role="radio" aria-checked="${k===kind}" class="${k===kind?"on":""}" ${onEv("click",["lstKindSet",k])}>${i18n(LST_T[k].title)} · ${lstOf(k,did).length}</button>`).join("")}</div>`:"";
  lead=seg+lead;
  if(!ls.length)return lead+card(T.title,`<p class="sub">${i18n("Списков пока нет. Чтобы добавить список, создать его в облаке и синхронизировать с доменом.")}</p>`);
  if(!ls.some(u=>u.uid===lstStore.sel[kind]))lstStore.sel[kind]=ls[0].uid;
  const left=listCard({key:"lst:"+kind,title:i18n(T.title),items:ls,text:u=>[u.name],row:lstRowHtml,ph:"Имя списка…",unit:"список|списка|списков"});
  const sel=lstById(lstStore.sel[kind]);
  // Высота столбцов — по содержимому: пустого места под строками нет, столбцы могут быть разной высоты (docs/design-rules.md, «Список и подробности»)
  return lead+`<div class="lst-wrap"><div class="lst-grid"><div class="lst-col">${left}</div><div class="lst-col">${sel?lstEntriesCard(sel):card(T.one,`<p class="sub">${i18n("Выбрать список слева.")}</p>`)}</div></div></div>`;
}
// ── Внешний сервер распознавания в окне детектора лиц (F63) ──
// Внешний распознаватель стоит под сервером детектора. Список — из прочитанных объектов сервера (detLoad читает их с детекторами и
// держит в дереве по событиям создания и удаления), своего кэша нет; пока объекты не прочитаны, окно так и пишет
function recExtList(d){
  const sid=detServerId(find(d.id)?.p,d);if(!sid)return[];
  if(detLoadState<2){detLoad();return null}
  return(find(sid)?.n.devices||[]).filter(x=>handOf(x,"recognizer.ext")).map(x=>({id:x.id,name:locName(x)}));
}
function recExtName(d,uid){
  if(!uid)return i18n("встроенный распознаватель");
  const l=recExtList(d);return(Array.isArray(l)&&l.find(x=>x.id===uid)?.name)||find(uid)?.n.name||uid;
}
function dwListsText(d,x){
  const c=dwC(d);
  if(x.f==="checkLists")return i18n(c.fine?.checkLists===true?"вкл":"выкл");
  const ls=c.fine?.lists||[];return ls.length?ls.map(u=>lstById(u)?.name||u).join(", "):i18n("все списки своего вида");
}

// ── Тонкая настройка детектора и вход во «Все параметры» (пробел C1) ──
// Окно детектора показывает сразу частые поля семейства. Глубокие поля семейства — в группе «Тонкая настройка»:
// свёрнутая группа в окне с правкой на месте (как «Дополнительные настройки» в Axxon One), а не список с
// текущими значениями и переход во «Все параметры» к полю — пользователь выбрал A (раунд 2). Редкое для всех семейств (метки серверов, тревожные виды,
// строка настроек) — только во «Все параметры»; вход туда — видимая карточка внизу окна.
// Задержка конца тревоги, кадров в секунду, сжатие кадра, вторая чувствительность и скорость объекта — с профиля
// vms.detector/1 1.4 (alarmEndSec, analysisFps, frameWidth, abandonedSensitivity, objectSpeed); нет поля в схеме вида — поле не видно
const DW_FINE=[
  {f:"stream",l:"Поток",fam:["motion","tracker","neural","linecross","lpr","crowd","abandoned","operatorControl"],t:"stream",help:"Детектор разбирает этот поток камеры. Поток с меньшим разрешением снижает нагрузку на сервер."},
  {f:"analysisFps",l:"Кадров в секунду",fam:["neural"],basic:true,t:"num",min:0.1,max:100,step:0.1,def:6,unit:"кадр/с",help:"Нейросеть разбирает столько кадров в секунду. Для быстрых объектов, например машин, нужно 12 и больше."},
  {f:"analysisFps",l:"Кадров в секунду",fam:["motion","tracker"],t:"num",min:0.1,max:100,step:0.1,def:12,unit:"кадр/с",help:"Детектор разбирает столько кадров в секунду. Меньше кадров — меньше нагрузка на сервер."},
  {f:"alarmEndSec",l:"Задержка конца тревоги",fam:["motion","abandoned","crowd"],t:"num",min:0,max:600,def:10,unit:"с",help:"Тревога кончается через столько секунд после конца события. Короткая пауза не делит тревогу на две."},
  {f:"frameWidth",l:"Сжатие кадра",fam:["motion","tracker","neural"],t:"sel",def:1280,opts:[["0","Без сжатия"],["1920","До 1920 точек по ширине"],["1280","До 1280 точек по ширине"],["640","До 640 точек по ширине"]],help:"Сервер уменьшает кадр перед разбором. Меньше кадр — меньше нагрузка, но детектор хуже видит мелкие объекты."},
  {f:"cameraPosition",l:"Положение камеры",fam:["tracker","neural"],t:"sel",def:"wall",opts:[["wall","На стене"],["ceiling","На потолке"]],help:"От положения камеры зависит, как поддетекторы считают смещение объекта."},
  {f:"detectUnattendedObjects",l:"Искать оставленные предметы",fam:["tracker"],t:"sw",def:true,help:"Трекер ищет оставленные и унесённые предметы для поддетекторов «Оставленный предмет»."},
  {f:"autoSensitivity",l:"Авточувствительность",fam:["tracker"],t:"sw",def:false,help:"Трекер сам подбирает чувствительность к движению и к оставленным предметам. Ручная чувствительность тогда не действует."},
  {f:"abandonedSensitivity",l:"Чувствительность к оставленным предметам",fam:["tracker"],t:"num",min:1,max:100,def:9,unit:"",dep:"detectUnattendedObjects",off:"autoSensitivity",help:"Чем выше значение, тем меньший предмет трекер замечает."},
  {f:"longTimeUnattended",l:"Надолго оставленные предметы",fam:["tracker"],t:"sw",def:false,dep:"detectUnattendedObjects",help:"Трекер ищет и предметы, которые лежат без движения дольше максимального времени покоя. Так ложных срабатываний меньше."},
  {f:"longTimeIdleSec",l:"Максимальное время покоя",fam:["tracker"],t:"num",min:15,max:1800,def:60,unit:"с",dep:"longTimeUnattended",help:"Трекер считает предмет надолго оставленным, если предмет лежит без движения дольше этого времени. Значение — от 15 до 1800 с."},
  // Детектор остановившегося объекта (профиль 1.20): ak — поле только у этого analyticsKind, остальным видам other оно не нужно
  {f:"stopTimeSec",l:"Время остановки",fam:["other"],ak:"stoppedObject",basic:true,t:"num",min:1,max:60,def:5,unit:"с",help:"Объект считается остановившимся, если стоит на месте столько секунд. Детектор сработает после этого времени. Можно задать от 1 до 60 с."},
  {f:"stopWaitSec",l:"Время ожидания",fam:["other"],ak:"stoppedObject",basic:true,t:"num",min:1,max:60,def:3,unit:"с",help:"Остановившийся объект мог пропасть из кадра. Детектор ждёт столько секунд, пока объект появится снова."},
  {f:"objectSpeed",l:"Скорость объекта",fam:["tracker","neural","linecross"],t:"rng",min:0,max:500,def:[0,500],unit:"усл. ед.",help:"Детектор пропускает объекты медленнее и быстрее. Скорость — в условных единицах. Подобрать её помогает поиск в архиве."},
  {f:"minTriggers",l:"Срабатываний до трека",fam:["neural"],t:"num",min:2,max:100,def:6,unit:"раз",help:"Сколько раз подряд нейросеть должна найти объект, чтобы трекер завёл трек. Больше значение — меньше ложных треков."},
  {f:"scanWindow",l:"Сканирующее окно",fam:["neural"],t:"wh",unit:"пикс.",help:"Сервер разбирает кадр окнами этого размера, чтобы найти мелкие и дальние объекты. Пустые поля выключают окно."},
  {f:"similarSearch",l:"Поиск похожих",fam:["neural"],t:"sw",def:false,help:"Трекер собирает признаки людей для поиска похожих. Нагрузка на сервер растёт."},
  {f:"similarTrackSec",l:"Время обработки похожих треков",fam:["neural"],t:"num",min:0,max:3600,def:0,unit:"с",dep:"similarSearch"},
  {f:"humanSize",l:"Размер человека",fam:["crowd"],t:"whf",own:true,unit:"% кадра",help:"Средний размер человека в кадре. По нему детектор считает людей в группе. Пустые поля выключают калибровку."},
  // Списки (пробел C17): свой раздел окна «Проверка по спискам», не «Тонкая настройка»
  {f:"checkLists",l:"Проверять по спискам",fam:["face","lpr"],t:"lst",own:true,def:false},
  {f:"lists",l:"Списки",fam:["face","lpr"],t:"lst",own:true},
  // Внешний сервер распознавания (F63): служба recognizer.ext этого сервера; пусто — встроенный распознаватель
  {f:"externalRecognizer",l:"Внешний сервер распознавания",fam:["face"],t:"rec",own:true},
  // Биометрические данные (профиль 1.17, F233): без них детектор лиц не годится в источник мультикамерного трекера
  {f:"biometricData",l:"Биометрические данные",fam:["face"],t:"sw",def:true,help:"Детектор собирает признаки лиц для поиска лиц и для мультикамерного трекера. Выключить, чтобы не собирать биометрию."},
  {f:"speedCalibArea",l:"Область калибровки скорости",fam:["lpr"],t:"quad",help:"Четырёхугольник на дороге. По нему сервер оценивает скорость машины. Без области скорость не оценивается."}
];
// Встроенный детектор считает на камере: серверной тонкой настройки у него нет
function dwFineList(d,k,basic){return d.builtin?[]:DW_FINE.filter(x=>!x.own&&!(d._dcv&&x.t==="quad")&&x.fam.includes(k)&&(!x.ak||x.ak===d.analyticsKind)&&!!x.basic===!!basic&&(x.t==="stream"?dwHas(d,"stream")&&!!find(d.id)?.p:dwHas(d,x.f)))}
function dwFineGet(d,x){
  if(x.t==="stream")return d.stream||"";
  const c=dwC(d),v=c.fine?.[x.f];
  // objectSpeed в API — {min, max}, поле окна — пара [не меньше, не больше]; нет части — без ограничения
  return x.t==="rng"&&v?[v.min??x.def[0],v.max??x.def[1]]:v;
}
// Значение не по умолчанию: поле задано и отличается от умолчания
function dwFineChanged(d,x){
  const v=dwFineGet(d,x);
  if(x.t==="stream")return false;
  if(v===undefined||v===null)return false;
  return JSON.stringify(v)!==JSON.stringify(x.def);
}
function dwFineText(d,x){
  if(x.t==="lst")return dwListsText(d,x);
  if(x.t==="rec")return recExtName(d,dwC(d).fine?.[x.f]);
  const v=dwFineGet(d,x),pc=n=>Math.round(n*1000)/10;
  if(x.t==="stream")return v||i18n("основной");
  if(v===undefined||v===null){
    if(x.def===undefined)return i18n(x.t==="quad"?"не задана":"выключено");
    return x.t==="sel"?i18n(x.opts.find(o=>o[0]===String(x.def))?.[1]||""):x.t==="sw"?i18n(x.def?"вкл":"выкл"):x.t==="rng"?i18n("без ограничения"):`${x.def} ${i18n(x.unit||"")}`.trim();
  }
  if(x.t==="sel")return i18n(x.opts.find(o=>o[0]===String(v))?.[1]||String(v));
  if(x.t==="sw")return i18n(v?"вкл":"выкл");
  if(x.t==="rng")return v[0]===x.def[0]&&v[1]===x.def[1]?i18n("без ограничения"):`${v[0]}–${v[1]} ${i18n(x.unit)}`;
  if(x.t==="wh")return`${v.width} × ${v.height} ${i18n("пикс.")}`;
  if(x.t==="whf")return`${pc(v[0])} × ${pc(v[1])} % ${i18n("кадра")}`;
  // Углы в процентах кадра: план видит, что область сдвинули, а не только «задана»
  if(x.t==="quad")return v.map(p=>`${pc(p[0])}×${pc(p[1])}`).join(", ")+" %";
  return`${v} ${i18n(x.unit||"")}`.trim();
}
// Значение по умолчанию у поля, которого нет на сервере, черновик не держит: иначе план покажет пустую строку
function dwFinePut(d,f,v){
  const c=dwC(d),x=DW_FINE.find(y=>y.f===f&&y.fam.includes(dwKindOf(d)))||DW_FINE.find(y=>y.f===f);c.fine=c.fine||{};
  const none=v===null||v===undefined||x.def!==undefined&&JSON.stringify(v)===JSON.stringify(x.def);
  c.fine[f]=none&&dwSaved(d).fine?.[f]===undefined?undefined:v;
}
function dwFineSet(id,f,v){
  const d=detNodeOf(id);if(!d)return;
  if(f==="stream"){d.stream=v;setD(true)}
  else{const x=DW_FINE.find(y=>y.f===f);dwFinePut(d,f,x?.t==="sel"&&typeof x.def==="number"?Number(v):v)}// frameWidth в API — число
  gear();
}
function dwFineNum(id,f,v,el){
  // Поле с шагом (кадров в секунду) берёт дробь, остальные — целое
  if(v===""||v==null)return;let n=el?.step&&el.step!=="any"&&+el.step<1?Math.round(+v*10)/10:Math.round(+v);if(!Number.isFinite(n))return;
  if(el&&el.min!==""&&n<+el.min)n=+el.min;if(el&&el.max!==""&&n>+el.max)n=+el.max;
  const d=detNodeOf(id);if(!d)return;
  dwFinePut(d,f,n);
  dwSoon();dwFineCountPaint();
}
function dwFineSw(id,f){const d=detNodeOf(id),x=DW_FINE.find(y=>y.f===f);const v=dwFineGet(d,x);dwFineSet(id,f,!(v??x.def))}
// Пара «не меньше – не больше» уходит, только когда обе границы заданы и меньшая не выше большей: пока человек
// набирает число, черновик пару не берёт и другую границу не трогает. Граница, равная умолчанию, не уходит
function dwFineRng(id,f){
  const d=detNodeOf(id),x=DW_FINE.find(y=>y.f===f),ins=[...(dwRoot()?.querySelectorAll(`[data-dw-fine="${f}"] input`)||[])];
  if(!d||ins.length!==2||ins.some(el=>el.value===""))return;
  const a=ins.map(el=>Math.max(x.min,Math.min(x.max,Math.round(+el.value))));
  if(a.some(n=>!Number.isFinite(n))||a[0]>a[1])return;
  const o={...(a[0]!==x.def[0]?{min:a[0]}:{}),...(a[1]!==x.def[1]?{max:a[1]}:{})};
  dwFinePut(d,f,Object.keys(o).length?o:null);
  dwSoon();dwFineCountPaint();
}
// Пара (ширина и высота) уходит только целиком: половина пары остаётся в поле ввода, черновик её не берёт.
// Обе пустые — поле снято
function dwFineWh(id,f,key,v){
  const d=detNodeOf(id),root=dwRoot(),ins=[...(root?.querySelectorAll(`[data-dw-fine="${f}"] input`)||[])].map(i=>i.value===""?null:+i.value);
  if(ins.length!==2)return;
  const[a,b]=ins,ok=x=>x!=null&&x>0;
  if(a==null&&b==null)dwFinePut(d,f,null);
  else if(ok(a)&&ok(b))dwFinePut(d,f,f==="scanWindow"?{...(dwC(d).fine?.scanWindow||{}),width:Math.round(a),height:Math.round(b)}:[Math.min(1,a/100),Math.min(1,b/100)]);
  else return;
  dwSoon();dwFineCountPaint();
}
// «Убрать область» — снять speedCalibArea; нарисовать — dwCalDraw (четыре щелчка по кадру)
function dwFineQuad(id){
  const d=detNodeOf(id);if(!d||dwRoRefuse(id))return;
  dwFinePut(d,"speedCalibArea",null);gear();
}
// Поле тонкой настройки: правка в окне (вариант A)
function dwFineFieldHtml(d,x){
  const id=d.id,v=dwFineGet(d,x),lab=`<label>${i18n(x.l)}</label>`,help=x.help?dwHelp(x.help):"",at=` data-dw-fine="${x.f}"`;
  for(let y=x,n=0;y.dep&&n<4;n++){const dx=DW_FINE.find(z=>z.f===y.dep);if(!dx||!(dwFineGet(d,dx)??dx.def))return"";y=dx}
  if(x.off){const dx=DW_FINE.find(y=>y.f===x.off);if(dwHas(d,x.off)&&(dwFineGet(d,dx)??dx.def))return""}
  if(x.t==="stream"){const cam=find(d.id)?.p,ss=cam?camStreams(cam):[];
    return`<div class="dw-f"${at}${pfa(d,"stream")}>${lab}<select ${onEv("change",["dwFineSet",id,x.f,onEv.value])}>${ss.map(s=>`<option value="${escHtml(s.id)}" ${s.id===(d.stream||ss[0]?.id)?"selected":""}>${escHtml(s.name||s.id)}</option>`).join("")}</select>${help}</div>`}
  if(x.t==="sel")return`<div class="dw-f"${at}>${lab}<select ${onEv("change",["dwFineSet",id,x.f,onEv.value])}>${x.opts.map(([o,t])=>`<option value="${o}" ${o===String(v??x.def)?"selected":""}>${i18n(t)}</option>`).join("")}</select>${help}</div>`;
  if(x.t==="sw"){const on=!!(v??x.def);return`<div class="dw-f"${at}><label class="dw-swl"><span class="sw ${on?"on":""}" role="switch" aria-checked="${on}" ${onEv("click",["dwFineSw",id,x.f])}></span>${i18n(x.l)}</label>${help}</div>`}
  if(x.t==="num")return`<div class="dw-f dw-num"${at}>${lab}<span class="dw-in"><input type="number" min="${x.min}" max="${x.max}"${x.step?` step="${x.step}"`:""} value="${v??x.def}" ${onEv("input",["dwFineNum",id,x.f,onEv.value,onEv.el])}><span>${i18n(x.unit)}</span></span>${help}</div>`;
  if(x.t==="rng"){const a=v||x.def;return`<div class="dw-f dw-num"${at}>${lab}<span class="dw-in"><input type="number" min="${x.min}" max="${x.max}" value="${a[0]}" aria-label="${i18n("Не меньше")}" ${onEv("input",["dwFineRng",id,x.f])}><span>–</span><input type="number" min="${x.min}" max="${x.max}" value="${a[1]}" aria-label="${i18n("Не больше")}" ${onEv("input",["dwFineRng",id,x.f])}><span>${i18n(x.unit)}</span></span>${help}</div>`}
  if(x.t==="wh"){const o=v||{};return`<div class="dw-f dw-num"${at}>${lab}<span class="dw-in"><input type="number" min="1" max="10000" value="${o.width??""}" placeholder="—" aria-label="${i18n("Ширина")}" ${onEv("input",["dwFineWh",id,x.f,"width",onEv.value])}><span>×</span><input type="number" min="1" max="10000" value="${o.height??""}" placeholder="—" aria-label="${i18n("Высота")}" ${onEv("input",["dwFineWh",id,x.f,"height",onEv.value])}><span>${i18n(x.unit)}</span></span>${help}</div>`}
  if(x.t==="whf"){const a=v||[null,null],pc=n=>n==null?"":Math.round(n*1000)/10;return`<div class="dw-f dw-num"${at}>${lab}<span class="dw-in"><input type="number" min="0" max="100" step="0.5" value="${pc(a[0])}" placeholder="—" aria-label="${i18n("Ширина")}" ${onEv("input",["dwFineWh",id,x.f,0,onEv.value])}><span>×</span><input type="number" min="0" max="100" step="0.5" value="${pc(a[1])}" placeholder="—" aria-label="${i18n("Высота")}" ${onEv("input",["dwFineWh",id,x.f,1,onEv.value])}><span>${i18n(x.unit)}</span></span>${help}</div>`}
  if(x.t==="quad")return`<div class="dw-f"${at}>${lab}<div class="dw-row"><span class="sub">${escHtml(dwFineText(d,x))}</span><button type="button" class="btn s" data-dw-cal-draw ${onEv("click",["dwCalDraw",id])}>${lu("plus",14)}${i18n(v?"Нарисовать заново":"Нарисовать на кадре")}</button>${v?`<button type="button" class="btn s" data-dw-cal-off ${onEv("click",["dwFineQuad",id])}>${lu("trash",14)}${i18n("Убрать область")}</button>`:""}</div>${help}</div>`;
  return"";
}
// Сколько полей тонкой настройки не по умолчанию: число в заголовке группы видно и у свёрнутой группы
function dwFineCount(d,k){return dwFineList(d,k).filter(x=>dwFineChanged(d,x)).length}
function dwFineCountPaint(){const d=dwD();if(!d)return;const n=dwFineCount(d,dwKindOf(d));(dwRoot()||document).querySelectorAll("[data-dw-fine-n]").forEach(el=>{el.textContent=n?`${i18n("изменено")}: ${n}`:"";el.hidden=!n})}
const DW_FINE_KEY="cfg.dwFineOpen";
function dwFineOpenGet(){try{return localStorage.getItem(DW_FINE_KEY)==="1"}catch(e){return false}}
// Щелчок по заголовку: <details> ещё в прежнем состоянии, поэтому запоминается обратное (toggle onEv не слушает)
function dwFineToggle(el){const o=!el.closest("details")?.open;try{localStorage.setItem(DW_FINE_KEY,o?"1":"0")}catch(e){}}
function dwFineHtml(d,k){
  // Пробел F142: у правила ONVIF Profile M перед тонкой настройкой стоит блок настроек правила (карточка берёт его через это имя)
  const rsec=dwRuleSecHtml(d);
  const L=dwFineList(d,k);if(!L.length)return rsec;
  const n=dwFineCount(d,k),kt=i18n(DW_KINDS.find(x=>x[0]===k)?.[1]||"");
  const badge=`<span class="dw-fine-n" data-dw-fine-n${n?"":" hidden"}>${n?`${i18n("изменено")}: ${n}`:""}</span>`;
  return rsec+`<details class="dw-sec dw-fine" data-dw-fine-sec${dwFineOpenGet()?" open":""}><summary ${onEv("click",["dwFineToggle",onEv.el])}><h4>${i18n("Тонкая настройка")}${kt?` · ${escHtml(kt)}`:""}${badge}</h4></summary>
    <p class="sub dw-fine-lead">${i18n("Обычно эти значения не меняют. Их меняют, если детектор пропускает объекты, даёт ложные сработки или сильно нагружает сервер.")}</p>${L.map(x=>dwFineFieldHtml(d,x)).join("")}</details>`;
}
// Условия срабатывания — общие для окна детектора и шага «Настройка» мастера (у вида в мастере камеры нет: границы чувствительности — из шаблона, d._opt)
function dwSensUi(cam,d,k){const opt=d._opt||detOption(cam,d);return(k==="motion"||k==="tracker")&&!(opt&&opt.sensitivityMin==null)&&!nodeFieldOff(d,"sensitivity")}
function dwWhenList(cam,d,k,c){
  const id=d.id,when=[],opt=d._opt||detOption(cam,d),sensUi=dwSensUi(cam,d,k);
  // Встроенный детектор: границы ползунка — из шаблона камеры, а без чувствительности в шаблоне ползунка нет
  // Чувствительности у объекта нет — ползунок показывает умолчание (dwSensDef), а поле в «Дополнительно» не нужно
  const auto=k==="tracker"&&dwHas(d,"autoSensitivity")&&c.fine?.autoSensitivity===true;
  if(sensUi&&auto)when.push(`<div class="dw-f" data-dw-auto-sens><label>${i18n("Чувствительность")}</label><p class="sub">${i18n("Трекер сам подбирает чувствительность: включена «Авточувствительность» в «Тонкой настройке». Чтобы задать чувствительность вручную, выключить авточувствительность.")}</p></div>`);
  else if(sensUi)when.push(dwRange(id,"sens","Чувствительность",opt?.sensitivityMin??1,opt?.sensitivityMax??100,1,"","Чем выше чувствительность, тем более слабое движение замечает детектор."));
  if((k==="neural"||k==="lpr")&&dwHas(d,"confidence"))when.push(dwRange(id,"conf","Уверенность нейросети не ниже",10,99,1,"%","Детектор сработает, только если нейросеть уверена в объекте не меньше этого значения.","conf"));
  if(k==="lpr"&&dwHas(d,"plateWidth"))when.push(`<div class="dw-f"><label>${i18n("Ширина номера")} <b data-dw-out="pw">${dwPwText(c)}</b></label>
      <div class="dw-2r"><input type="range" min="0" max="100" step="0.5" value="${c.pw[0]*100}" ${onEv("input",["dwSet",id,"pw.0",onEv.value,onEv.el])}><input type="range" min="0" max="100" step="0.5" value="${c.pw[1]*100}" ${onEv("input",["dwSet",id,"pw.1",onEv.value,onEv.el])}></div>
      ${dwHelp("Консоль показывает ширину номера в процентах от ширины кадра. Номера уже или шире детектор пропускает. Если ширина от 0 до 100 %, детектор не ограничивает номера по ширине.")}</div>`);
  if(k==="linecross"&&dwHas(d,"direction"))when.push(`<div class="dw-f"><label>${i18n("Направление")}</label>${dwDirHtml(id,c.dir,"dwDir","",c.line)}${dwHelp("Детектор сработает, только когда объект пересечёт линию в этом направлении.")}</div>`);
  if(k==="motion"&&dwHas(d,"minDurationSec"))when.push(dwNum(id,"delay","Сработать, если движение длится не меньше",0,30,"с","Короткое движение, например блик или птица, детектор пропустит."));
  if(k==="crowd"&&dwHas(d,"crowdMin")&&dwHas(d,"crowdHoldSec"))when.push(dwNum(id,"count","Людей в зоне не меньше",2,50,"чел."),dwNum(id,"hold","Дольше",1,600,"с","Детектор сработает, когда в зоне долго стоит группа людей. Следующая сработка — после того, как группа разойдётся."));
  if(k==="abandoned"&&dwHas(d,"stillSec"))when.push(dwNum(id,"stay","Предмет лежит без движения дольше",5,1800,"с"));
  dwFineList(d,k,true).forEach(x=>when.push(dwFineFieldHtml(d,x)));
  return when;
}
// ── Действия ──
function dwRoot(){return dc?._vAct&&dcVirtRoot()||document.querySelector("[data-dw]:not([data-dw^='dcv~'])")}
function dwD(){const r=dwRoot();return r?detNodeOf(r.dataset.dw):null}
function dwRefresh(){
  const root=dwRoot(),d=dwD();if(!root||!d)return;
  const c=dwC(d);
  root.querySelectorAll("[data-dw-out]").forEach(el=>{const k=el.dataset.dwOut;el.textContent=k==="pw"?dwPwText(c):k==="conf"?c.conf+"%":String(c[k])});
  root.querySelectorAll("[data-dw-nolim]").forEach(el=>{el.hidden=!(el.dataset.dwNolim==="min"?dwNoMin(c):dwNoMax(c))});
  root.querySelectorAll("[data-dw-size]").forEach(el=>{if(el===document.activeElement)return;const[a,i]=el.dataset.dwSize.split(".");el.value=Math.round(c[a][+i]*1000)/10});
  root.querySelectorAll("[data-dw-pt]").forEach(el=>{if(el===document.activeElement)return;const[kd,zid,i,ax]=el.dataset.dwPt.split(":"),p=dwPtsOf(c,kd,zid)?.[+i];if(p)el.value=Math.round(p[+ax]*1000)/10});
  dwShapeLive(root,c);
  const p=root.querySelector("[data-dw-prev]");if(p)p.innerHTML=dwPrevHtml(d);
  const s=root.querySelector("[data-dw-st]");if(s)s.innerHTML=dwStateHtml(d);
  root.querySelectorAll("[data-dw-sub]").forEach(el=>{const sb=c.subs.find(x=>x.id===el.dataset.dwSub),nn=el.querySelector(".dw-sub-n");if(sb&&nn&&sb.kind!=="mask")nn.textContent=`${dwEval(c,dwKindOf(d)).fires.filter(f=>f.sub===sb.id).length} ${i18n("сраб.")}`});
  dwPaintGeo();dwPaintObj();cardFootRefresh();
  const b=root.querySelector("[data-dw-bar]");if(b)b.innerHTML=dwBarHtml();
}
function dwSoon(){if(dc?._vAct){dcVirtSoon();return}if(dw.soon)return;dw.soon=setTimeout(()=>{dw.soon=0;dwRefresh()},30)}
function dwPaintGeo(){const g=dwRoot()?.querySelector("[data-dw-geo]"),d=dwD();if(g&&d)g.innerHTML=dwGeoSvg(d)}
function dwPaintObj(){
  const root=dwRoot(),d=dwD();if(!root||!d)return;
  const t=dw.T,g=root.querySelector("[data-dw-obj]");if(g)g.innerHTML=dwObjSvg(d,((t%DW_T)+DW_T)%DW_T);
  const ck=root.querySelector("[data-dw-clock]");if(ck)ck.textContent=dwClock(t);
  const nw=root.querySelector("[data-dw-now]");if(nw)nw.textContent=dw.now!=null&&dwKindOf(d)!=="other"&&dwKindOf(d)!=="meta"?`${i18n("Детектор видит в кадре")}: ${dw.now}`:"";
  // Раз в секунду живого времени: графики «до и после», лента, итог плана после очереди
  const sec=Math.floor(dw.T);if(sec!==dw.shown){dw.shown=sec;
    const sk=d.id,sj=JSON.stringify(dwSaved(d)),was=(dw.sjm||(dw.sjm={}))[sk];if(sj!==was){dw.sjm[sk]=sj;if(was!=null){gear();renderTree();return}}
    const cm=root.querySelector("[data-dw-cmp]");if(cm){const C=dwCmpData(d);cm.innerHTML=dwCmpHtml(d,C);
      const cs=root.querySelector("[data-dw-cstrip]");if(cs&&+cs.dataset.dwCstrip!==C.strip.length){cs.dataset.dwCstrip=C.strip.length;cs.innerHTML=dwCmpStripHtml(d,C)}}
    const st=root.querySelector("[data-dw-strip]");if(st){const n=dwFiresIn(dwSaved(d),dwKindOf(d),dw.T-DW_T,dw.T).length;if(+st.dataset.dwStrip!==n)dwPv("live")}}
}
function dwBarHtml(){
  return`<span class="dw-live">${dw.freeze?`${lu("pause",12)}${i18n("Стоп-кадр")}`:`<i class="dw-rec"></i>${i18n("Живое видео")}`}</span><b data-dw-clock>${dwClock(dw.T)}</b>`;
}
function dwPer(v){dw.per=+v;dw.shown=-1;dwPv("cmp")}
function dwSet(id,key,v,el){
  const c=dwC(detNodeOf(id));if(v===""||v==null)return;v=+v;if(!Number.isFinite(v))return;
  // Целые — все значения, кроме долей кадра (размер объекта и ширина номера)
  if(!["pw","min","max"].includes(key.split(".")[0]))v=Math.round(v);
  if(el&&el.min!==""&&v<+el.min)v=+el.min;if(el&&el.max!==""&&v>+el.max)v=+el.max;
  if(key.includes(".")){const[a,i]=key.split(".");c[a][+i]=a==="pw"||a==="min"||a==="max"?v/100:v;if(a==="pw"&&c.pw[0]>c.pw[1])c.pw[+i?0:1]=c.pw[+i];
    if(a==="min"&&c.min[+i]>c.max[+i])c.max[+i]=c.min[+i];if(a==="max"&&c.max[+i]<c.min[+i])c.min[+i]=c.max[+i]}
  else c[key]=v;
  dwSoon();
}
function dwClass(id,cl){const c=dwC(detNodeOf(id)),i=c.classes.indexOf(cl);if(i<0)c.classes.push(cl);else c.classes.splice(i,1);gear()}
function dwDir(id,v){dwC(detNodeOf(id)).dir=v;gear()}
function dwSubOf(id,sid){return dwC(detNodeOf(id)).subs.find(s=>s.id===sid)}
// Пока идёт операция плана, черновик окна не меняется и из дерева: строка дерева — вне окна только для чтения
function dwRoRefuse(id){if(!dw.sent[id])return false;toast("Консоль применяет изменения. Править настройки можно после конца операции.");return true}
function dwSubOn(id,sid){if(dwRoRefuse(id))return;const s=dwSubOf(id,sid);if(s)s.on=!s.on;gear()}
// Инструмент «Исключение» поддетектора живёт, пока открыт его поддетектор
function dwSubToolDrop(){if((dw.tool==="subx"||dw.tool==="subi")&&dw.subSel!==dw.toolSub){dw.tool=null;dw.poly=null;dw.toolSub=null}}
function dwSubDel(id,sid){
  if(dwRoRefuse(id))return;
  const d=detNodeOf(id),c=dwC(d),s=c.subs.find(x=>x.id===sid);if(!s)return;
  const saved=dwSaved(d).subs.some(x=>x.id===sid);
  askConfirm(`${i18n("Удалить поддетектор")} «${s.name}»?`,`<ul class="bk-del">
      <li>${i18n(dwSubLn(s)?"Пропадут линия и настройки поддетектора.":s.kind==="a2a"?"Пропадут две области и настройки поддетектора.":"Пропадут область и настройки поддетектора.")}</li>
      <li>${i18n(saved?"Детектор перестанет создавать события этого поддетектора после «Применить».":"Детектор ещё не работает с этим поддетектором: его нет в применённых настройках.")}</li>
      <li>${i18n("Останутся")}: ${i18n("детектор")} «${escHtml(locName(d))}», ${i18n("другие поддетекторы, события в архиве")}.</li></ul>`,"","Удалить",()=>{
    if(dwRoRefuse(id))return;
    const i=c.subs.indexOf(s);if(i<0)return;c.subs.splice(i,1);if(dw.subSel===sid)dw.subSel=null;gear();
    toastAction("dwsub",`${i18n("Консоль убрала поддетектор из черновика")}: «${s.name}»`,i18n("Отменить"),()=>{const cc=dwC(detNodeOf(id));if(!cc||dw.sent[id]||cc.subs.some(x=>x.id===sid))return;if(saved&&!dwSaved(detNodeOf(id)).subs.some(x=>x.id===sid))return;cc.subs.splice(Math.min(i,cc.subs.length),0,s);if(sel===id)dw.subSel=sid;gear();renderTree()},10000);
  },{html:true,rawTitle:true,typeCount:1});
}
// Из дерева и со вкладки камеры: открыть детектор, раскрыть поддетектор; переход по ссылке моргает карточкой поддетектора
function dwSubPick(did,sid,link){
  const d=detNodeOf(did);if(!d)return;
  dw.id=did+dwKindOf(d);dw.sel=null;dw.tool=null;dw.pt=null;dw.poly=null;dw.subNew=false;dw.subAdv=false;dw.subSel=sid;dw.subFlash=!!link;
  if(link)detFromCam(did);else if(sel===did){gear();renderTree()}else pick(did);
}
// Меню поддетектора — по «⋮» в строке дерева и по правой кнопке: те же действия, что в карточке
function dwSubCtx(did,sid,xy,el){
  const d=detNodeOf(did);if(!d)return;
  const s=dwC(d).subs.find(x=>x.id===sid);
  if(!s){const o=dwSaved(d).subs.find(x=>x.id===sid);if(!o)return;
    rcShow([tctxItem(i18n("Открыть детектор"),["rcRun","pick",did],null,false,"tctx-default"),tctxItem(i18n("Вернуть поддетектор"),["dwSubBack",did,sid])].join(tctxSep()),xy);rcMark(el);return}
  const open=sel===did&&dw.subSel===sid?[]:[tctxItem(i18n("Открыть"),["rcRun","dwSubPick",did,sid],null,false,"tctx-default")];
  const g=[open,[tctxItem(i18n(s.on?"Выключить":"Включить"),["dwSubTreeOn",did,sid])],[tctxDanger(i18n("Удалить поддетектор…"),["dwSubTreeDel",did,sid])]];
  rcShow(g.filter(x=>x.length).map(x=>x.join("")).join(tctxSep()),xy);rcMark(el);
}
function dwSubBack(did,sid){
  closeTreeCtx();if(dwRoRefuse(did))return;const d=detNodeOf(did),c=dwC(d),o=dwSaved(d).subs.find(x=>x.id===sid);
  if(!o||c.subs.some(x=>x.id===sid))return;c.subs.push(dwClone(o));dwSubPick(did,sid);renderTree();
}
function dwSubMenu(e,did,sid){
  e.preventDefault();e.stopPropagation();
  const b=e.currentTarget,r=b.getBoundingClientRect();
  dwSubCtx(did,sid,{x:r.left,y:r.bottom+4},b.closest(".n"));
}
function dwSubTreeOn(did,sid){closeTreeCtx();dwSubPick(did,sid);dwSubOn(did,sid);renderTree()}
function dwSubTreeDel(did,sid){closeTreeCtx();dwSubPick(did,sid);dwSubDel(did,sid)}
function dwSubCreate(did){
  const d=detNodeOf(did);if(!d||dw.sent[did])return;
  dw.id=did+dwKindOf(d);dw.sel=null;dw.tool=null;dw.pt=null;dw.poly=null;dw.subSel=null;dw.subNew=true;dwSubOkLoad(did);
  if(sel===did){gear();renderTree()}else pick(did);
}
function dwRevert(id){if(dw.sent[id]||drlBusy.has(id))return;nnRevert(id);metaDrop(id);drlRevert(id);const d=detNodeOf(id);dw.cfg[id]=dwClone(dwSaved(d));if(dwCardRows(d).length)cardRestore();gear();toast("Консоль сбросила изменения")}
// Рисование и правка на кадре: инструмент — протяжкой; без инструмента — точки и фигуры тянутся мышью
function dwXY(st,e){const r=st.getBoundingClientRect();if(!r.width||!r.height)return null;return[+Math.min(1,Math.max(0,(e.clientX-r.left)/r.width)).toFixed(4),+Math.min(1,Math.max(0,(e.clientY-r.top)/r.height)).toFixed(4)]}
// Точки зоны: area — зона детектора, sub и sub2 — области поддетектора (line — точки линии детектора)
function dwPtsOf(c,kd,id){
  if(kd==="line")return c.line||null;
  if(kd==="area")return c.areas.find(x=>x.id===id)?.pts||null;
  if(kd==="subx"||kd==="subi")return dwSubX(c,id,kd).x?.pts||null;
  const s=c.subs.find(x=>x.id===id);if(!s||dwSubLn(s))return null;
  return kd==="sub"?s.area.pts:kd==="sub2"?s.area2?.pts||null:null;
}
// Область калибровки скорости — четыре щелчка по кадру; четвёртый щелчок кладёт область в черновик
function dwCalOn(d){return!!d&&!d.builtin&&dwKindOf(d)==="lpr"&&dwHas(d,"speedCalibArea")}
// Кнопка панели «Нарисовать» (bar) включает и выключает рисование, как другие кнопки панели; кнопка в «Тонкой настройке» начинает заново
function dwCalDraw(id,bar){const d=detNodeOf(id);if(!dwCalOn(d)||dwRoRefuse(id))return;if(bar&&dw.tool==="cal"){dw.tool=null;dw.poly=null;gear();return}dw.sel=null;dw.pt=null;dw.tool="cal";dw.poly={type:"cal",pts:[]};gear()}
// Esc отменяет рисование — слой ESC_LAYERS после диалогов и всплывающих окон (до сужения дерева, pr 1600):
// открытый диалог закрывается первым
const DW_ESC={is:()=>!!dwRoot()&&!!(dw.poly||dw.tool),off(){dw.poly=null;dw.tool=null;gear()}};
onStart(()=>escLayerAdd(1550,DW_ESC));
// Открыт слой выше окна детектора (диалог, меню, список): клавиши окна молчат
function dwLayerAbove(){const i=ESC_LAYERS.indexOf(DW_ESC);return ESC_LAYERS.slice(0,i).some(x=>{try{return x.is()}catch(err){return false}})}
// ── Фигуры на кадре (прототип 144, профиль vms.detector/1 1.15): нивелирные рейки, размер человека, сектора счётчика людей, шкала уровня воды ──
// Рейка (C7, F199): вертикальный отрезок, первая точка — основание, вторая — верх, X у обеих общий; высота — в метрах.
// Счётчик людей (peopleZone) и уровень воды (waterGauge) — профиль vms.detector/1 1.15
const DW_ROD_MAX=32,DW_ROD_AT=[[.22,.95],[.5,.8],[.76,.92],[.36,.86],[.64,.98],[.12,.84]];
// Основания реек на одной прямой — как sameLine сервера (api/profiles.js)
function dwRodsLine(rods){const p=rods.map(r=>r.pts[0]);return p.length>=3&&p.every(q=>Math.abs((p[1][0]-p[0][0])*(q[1]-p[0][1])-(p[1][1]-p[0][1])*(q[0]-p[0][0]))<1e-9)}
function dwRodsOn(d){const k=dwKindOf(d);return(k==="tracker"||k==="neural")&&!d.builtin&&dwHas(d,"levelingRods")}
function dwRodsOf(d){return(d.levelingRods||[]).map(r=>({pts:dwCopy(r.points),h:r.heightM}))}
// Углы лучей — от направления вверх по часовой стрелке, как в Axxon One (SectoredRectangle). «Вход» — от луча 1 до луча 2
function dwPcDef(){return{rect:[[.3,.6],[.62,.97]],a:[270,90]}}
function dwWlDef(){return{scale:[[.8,.26],[.84,.26],[.84,.62],[.8,.62]],top:[[.72,.34],[.92,.34]],bot:[[.72,.47],[.92,.47]],maxTop:20,minBot:0,step:1,visLo:0,visHi:1}}
const dwM=v=>`${v} ${i18n("м")}`;
// Объект → модель окна; нет поля — null: на кадре ничего, в панели — «Задать на кадре»
function dwPcOf(d){const z=d.peopleZone;return z?.rect?.length===2?{rect:dwCopy(z.rect),a:(z.entryDeg||[270,90]).slice()}:null}
// Отметка линии в единицах шкалы: верх шкалы — max, низ — min, по середине линии; шкала без высоты — null
function dwWlLevel(w,l){const t=(w.scale[0][1]+w.scale[1][1])/2,b=(w.scale[2][1]+w.scale[3][1])/2,y=(l[0][1]+l[1][1])/2;return Math.abs(b-t)<1e-6?null:Math.round((w.minBot+(b-y)/(b-t)*(w.maxTop-w.minBot))*100)/100}
function dwWlOf(d){const g=d.waterGauge;return g?.scale?.length===4?{scale:dwCopy(g.scale),top:dwCopy(g.eventLine),bot:dwCopy(g.warningLine),maxTop:g.max??20,minBot:g.min??0,step:g.step??1,visLo:g.visibleMin??0,visHi:g.visibleMax??1}:null}
// Фигуры вида на кадре: рисует dwGeoSvg после зон
function dwShapesSvg(d,k,c){
  let h="";const X=p=>(p[0]*DW_X).toFixed(1),Y=p=>(p[1]*DW_Y).toFixed(1);
  const hd=(id,p,col,t)=>dw.tool?"":`<circle class="dw-hd" data-h="${id}" cx="${X(p)}" cy="${Y(p)}" r="1.7" style="--c:${col}"><title>${i18n(t)}</title></circle>`;
  const tx=(p,t,col,end)=>`<text class="dw-tx" x="${X(p)}" y="${Y(p)}"${end?' text-anchor="end"':""} style="fill:${col}">${escHtml(t)}</text>`;
  if(dwRodsOn(d))c.rods.forEach((r,i)=>{
    const[b,t]=r.pts,top=[b[0],t[1]],on=dw.sel===`rod:${i}`;
    h+=`<line class="dw-rod${on?" sel":""}" data-b="rod:${i}" x1="${X(b)}" y1="${Y(b)}" x2="${X(b)}" y2="${Y(top)}"/>`
      +`<line class="dw-rod-t" x1="${(b[0]*DW_X-1.6).toFixed(1)}" y1="${Y(b)}" x2="${(b[0]*DW_X+1.6).toFixed(1)}" y2="${Y(b)}"/>`
      +tx([b[0]+.012,t[1]+.04],`${i18n("Рейка")} ${i+1} · ${dwM(r.h)}`,"var(--dw-cal)")
      +hd(`rod:${i}:0`,b,"var(--dw-cal)","Основание рейки")+hd(`rod:${i}:1`,top,"var(--dw-cal)","Верх рейки");
  });
  const hs=k==="crowd"&&!d.builtin&&dwHas(d,"humanSize")?c.fine?.humanSize:null;
  if(hs){const[w,hh]=hs,[x,y]=c.hsAt,x0=x-w/2,y0=y-hh;
    h+=`<rect class="dw-hs" data-b="hs" x="${X([x0])}" y="${Y([0,y0])}" width="${(w*DW_X).toFixed(1)}" height="${(hh*DW_Y).toFixed(1)}"/>`
      +tx([x0,y0-.015],i18n("Человек"),"var(--dw-ln)")+hd("hs:c",[x0+w,y0],"var(--dw-ln)","Тянуть угол, чтобы изменить размер");}
  if(k==="people"&&c.pc){
    const[[x0,y0],[x1,y1]]=c.pc.rect,cx=(x0+x1)/2*DW_X,cy=(y0+y1)/2*DW_Y,R=Math.min(Math.abs(x1-x0)*DW_X,Math.abs(y1-y0)*DW_Y)*.46;
    const pt=(a,r=R)=>[cx+r*Math.sin(a*Math.PI/180),cy-r*Math.cos(a*Math.PI/180)],f=v=>v.toFixed(1);
    const wedge=(a,b,cls,lb)=>{const s=((b-a)%360+360)%360||360,p=pt(a),q=pt(b),m=pt(a+s/2,R*.6);
      return`<path class="dw-pcs ${cls}" d="M${f(cx)} ${f(cy)} L${f(p[0])} ${f(p[1])} A${f(R)} ${f(R)} 0 ${s>180?1:0} 1 ${f(q[0])} ${f(q[1])} Z"/><text class="dw-tx dw-pct" x="${f(m[0])}" y="${f(m[1]+1)}" text-anchor="middle">${i18n(lb)}</text>`};
    const[a0,a1]=c.pc.a;
    h+=`<rect class="dw-pcr${dw.sel==="pc"?" sel":""}" data-b="pc" x="${X([Math.min(x0,x1)])}" y="${Y([0,Math.min(y0,y1)])}" width="${(Math.abs(x1-x0)*DW_X).toFixed(1)}" height="${(Math.abs(y1-y0)*DW_Y).toFixed(1)}"/>`
      +wedge(a0,a1,"in","Входят")+wedge(a1,a0,"out","Выходят")
      +[a0,a1].map((a,i)=>{const p=pt(a);return`<line class="dw-pcl" x1="${f(cx)}" y1="${f(cy)}" x2="${f(p[0])}" y2="${f(p[1])}"/>`+(dw.tool?"":`<circle class="dw-hd" data-h="pc:a${i}" cx="${f(p[0])}" cy="${f(p[1])}" r="1.7" style="--c:var(--dw-ln)"><title>${i18n("Луч")} ${i+1}: ${a}°</title></circle>`)}).join("")
      +tx([Math.min(x0,x1),Math.min(y0,y1)-.015],i18n("Счётчик людей"),"var(--dw-in)")
      +hd("pc:c0",[x0,y0],"var(--dw-in)","Угол области")+hd("pc:c1",[x1,y1],"var(--dw-in)","Угол области");
  }
  if(k==="water"&&c.wl){
    const w=c.wl,[p0,p1,p2,p3]=w.scale,L=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
    h+=`<polygon class="dw-wls${dw.sel==="wl:s"?" sel":""}" data-b="wl:s" points="${w.scale.map(dwP).join(" ")}"/>`;
    for(let i=0;i<=10;i++){const l=L(p0,p3,i/10),r=L(l,L(p1,p2,i/10),i%5?.35:.7);h+=`<line class="dw-wlk" x1="${X(l)}" y1="${Y(l)}" x2="${X(r)}" y2="${Y(r)}"/>`}
    h+=tx([p0[0],p0[1]-.015],i18n("Мерная шкала"),"var(--dw-cal)");
    [["t",w.top,"ev","Верхняя линия: событие"],["b",w.bot,"warn","Нижняя линия: предупреждение"]].forEach(([n,l,cls,lb])=>{
      h+=`<line class="dw-wll ${cls}${dw.sel==="wl:"+n?" sel":""}" data-b="wl:${n}" x1="${X(l[0])}" y1="${Y(l[0])}" x2="${X(l[1])}" y2="${Y(l[1])}"/>`
        +tx([Math.min(l[0][0],l[1][0])-.01,(l[0][1]+l[1][1])/2+.012],`${i18n(lb)} · ${dwWlLevel(w,l)??"—"}`,cls==="ev"?"var(--dw-ex)":"var(--dw-s2)",true)});
    w.scale.forEach((p,i)=>h+=hd(`wl:s:${i}`,p,"var(--dw-cal)","Угол шкалы"));
    w.top.forEach((p,i)=>h+=hd(`wl:t:${i}`,p,"var(--dw-ex)","Конец верхней линии"));
    w.bot.forEach((p,i)=>h+=hd(`wl:b:${i}`,p,"var(--dw-s2)","Конец нижней линии"));
  }
  return h;
}
// Протяжка фигуры: ручка (h) или вся фигура (b). Ответ — функция движения или null
function dwShapeMove(d,c,h,b,p0){
  const cl=v=>+Math.min(1,Math.max(0,v)).toFixed(4),key=h||b,[kd,a,i]=key.split(":");
  const shift=(get,set)=>{const o=JSON.parse(JSON.stringify(get()));return q=>{const dx=q[0]-p0[0],dy=q[1]-p0[1];set(o.map(p=>[cl(p[0]+dx),cl(p[1]+dy)]))}};
  if(kd==="rod"){const r=c.rods[+a];if(!r)return null;dw.sel=`rod:${a}`;
    if(h&&i==="0")return q=>{const x=cl(q[0]),y=Math.max(.04,cl(q[1]));r.pts[0]=[x,y];r.pts[1]=[x,Math.min(r.pts[1][1],y-.03)]};
    if(h&&i==="1")return q=>{r.pts[1]=[r.pts[0][0],Math.max(0,Math.min(cl(q[1]),r.pts[0][1]-.03))]};
    return shift(()=>r.pts,v=>{r.pts=[v[0],[v[0][0],v[1][1]]]})}
  if(kd==="hs"){const at=c.hsAt;dw.sel="hs";
    if(h)return q=>{c.fine.humanSize=[Math.abs(q[0]-at[0])*2,at[1]-q[1]].map(x=>+Math.min(1,Math.max(.01,x)).toFixed(4))};
    return shift(()=>[c.hsAt],v=>{c.hsAt=v[0]})}
  if(kd==="pc"){if(!c.pc)return null;dw.sel="pc";
    if(h&&a==="c0")return q=>{c.pc.rect[0]=[cl(q[0]),cl(q[1])]};
    if(h&&a==="c1")return q=>{c.pc.rect[1]=[cl(q[0]),cl(q[1])]};
    if(h&&(a==="a0"||a==="a1"))return q=>{const[[x0,y0],[x1,y1]]=c.pc.rect,dx=(q[0]-(x0+x1)/2)*DW_X,dy=(q[1]-(y0+y1)/2)*DW_Y;
      c.pc.a[+a[1]]=(Math.round(Math.atan2(dx,-dy)*180/Math.PI)+360)%360};
    return shift(()=>c.pc.rect,v=>{c.pc.rect=v})}
  if(kd==="wl"){if(!c.wl)return null;const f={s:"scale",t:"top",b:"bot"}[a];if(!f)return null;dw.sel=`wl:${a}`;
    if(h)return q=>{c.wl[f][+i]=[cl(q[0]),cl(q[1])]};
    return shift(()=>c.wl[f],v=>{c.wl[f]=v})}
  return null;
}
// ── Фигуры на кадре: разделы панели ──
function dwRodsSec(d,c){
  if(!dwRodsOn(d))return"";
  const id=d.id,n=c.rods.length;
  const sw=dwHas(d,"objectCalibration")?`<div class="dw-f"><label class="dw-swl"><span class="sw ${c.ocal?"on":""}" role="switch" aria-checked="${c.ocal}" ${onEv("click",["dwOcal",id])}></span>${i18n("Считать размер объектов по рейкам")}</label>${dwHelp("Детектор считает размер объекта в метрах по рейкам, а не по рамкам «Размер объекта».")}</div>`:"";
  const warn=n&&n<3?`<div class="nt part" role="status" data-dw-rods-few>${i18n("Сервер не примет одну или две рейки. Добавить рейки, чтобы их было не меньше трёх, или удалить все рейки.")}</div>`
    :dwRodsLine(c.rods)?`<div class="nt part" role="status" data-dw-rods-line>${i18n("Основания реек лежат на одной прямой: сервер не примет такие рейки. Сдвинуть основание одной рейки.")}</div>`
    :c.ocal&&!n?`<div class="nt part" role="status" data-dw-rods-few>${i18n("Детектор не ведёт треки, пока реек меньше трёх. Добавить рейки или выключить расчёт по рейкам.")}</div>`:"";
  const rows=c.rods.map((r,i)=>`<div class="dw-rod-r${dw.sel===`rod:${i}`?" on":""}" data-dw-rod="${i}"><button type="button" class="lk" ${onEv("click",["dwRodPick",id,i])}>${i18n("Рейка")} ${i+1}</button><span class="dw-in"><input type="number" min="0.1" max="10" step="0.1" value="${r.h}" aria-label="${i18n("Высота рейки")}" ${onEv("input",["dwRodH",id,i,onEv.value])}><span>${i18n("м")}</span></span><button type="button" class="btn s dw-del" aria-label="${i18n("Удалить рейку")}" data-tip="${i18n("Удалить рейку")}" ${onEv("click",["dwRodDel",id,i])}>${lu("trash",14)}</button></div>`).join("");
  const add=n<DW_ROD_MAX?`<button type="button" class="btn s" data-dw-rod-add ${onEv("click",["dwRodAdd",id])}>${lu("plus",14)}${i18n("Рейка")}</button>`:"";
  return dwSec("Калибровка перспективы",sw+warn+dwHelp("Рейка — объект известной высоты в кадре. Поставить основание рейки на землю, а верх — на верх объекта, и ввести высоту. Рейки ставят в разных местах кадра, ближе к камере и дальше. Основания не должны лежать на одной прямой.")
    +(n?`<div class="dw-rods">${rows}</div>`:`<p class="sub">${i18n("Реек нет.")}</p>`)+`<div class="dw-row">${add}</div>`,"",` data-dw-rods-sec`);
}
function dwOcal(id){const d=detNodeOf(id);if(!d||dwRoRefuse(id))return;const c=dwC(d);c.ocal=!c.ocal;gear()}
function dwRodPick(id,i){dw.sel=`rod:${i}`;gear()}
function dwRodAdd(id){
  const d=detNodeOf(id);if(!d||dwRoRefuse(id))return;const c=dwC(d),n=c.rods.length;if(n>=DW_ROD_MAX)return;
  // Места по умолчанию: основания не на одной прямой (иначе сервер откажет: collinear), дальняя рейка короче
  const at=DW_ROD_AT[n%DW_ROD_AT.length],x=+(at[0]+Math.floor(n/DW_ROD_AT.length)*.03).toFixed(3),y=at[1],hh=+(.12+(y-.75)*.9).toFixed(3);
  c.rods.push({pts:[[x,y],[x,+(y-hh).toFixed(3)]],h:1.7});dw.sel=`rod:${n}`;gear();dwStageShow();
}
function dwRodDel(id,i){const d=detNodeOf(id);if(!d||dwRoRefuse(id))return;dwC(d).rods.splice(i,1);dw.sel=null;gear()}
function dwRodH(id,i,v){
  const n=Math.round(+v*10)/10,d=detNodeOf(id);if(!d||v===""||!Number.isFinite(n)||n<.1||n>10)return;
  const r=dwC(d).rods[i];if(!r)return;r.h=n;dwPaintGeo();dwSoon();
}
function dwHsSec(d,c){
  if(dwKindOf(d)!=="crowd"||d.builtin||!dwHas(d,"humanSize"))return"";
  const id=d.id,v=c.fine?.humanSize,pc=n=>n==null?"":Math.round(n*1000)/10,a=v||[null,null];
  return dwSec("Размер человека",`<div class="dw-f" data-dw-fine="humanSize"><div class="dw-sz-r"><span>${i18n("Ширина × высота")}</span><span class="dw-in"><input type="number" min="0" max="100" step="0.5" value="${pc(a[0])}" placeholder="—" aria-label="${i18n("Ширина")}" data-dw-hs-i="0" ${onEv("input",["dwFineWh",id,"humanSize",0,onEv.value])}><span>×</span><input type="number" min="0" max="100" step="0.5" value="${pc(a[1])}" placeholder="—" aria-label="${i18n("Высота")}" data-dw-hs-i="1" ${onEv("input",["dwFineWh",id,"humanSize",1,onEv.value])}><span>% ${i18n("кадра")}</span></span></div>
    ${dwHelp(v?"Средний человек в кадре. По этому размеру детектор считает людей в группе. Чтобы изменить размер, тянуть угол рамки на кадре.":"Размер не задан: детектор считает людей без калибровки. Задать средний размер человека в кадре.")}
    <div class="dw-row">${v?`<button type="button" class="btn s" data-dw-hs-off ${onEv("click",["dwHsSet",id,0])}>${lu("trash",14)}${i18n("Убрать с кадра")}</button>`:`<button type="button" class="btn s" data-dw-hs-on ${onEv("click",["dwHsSet",id,1])}>${lu("plus",14)}${i18n("Задать на кадре")}</button>`}</div></div>`,"",` data-dw-hs-sec`);
}
// Новая фигура выбрана и видна: кадр уходит вверх при прокрутке формы, без этого «Задать на кадре» не даёт видимого отклика
function dwStageShow(){requestAnimationFrame(()=>document.getElementById("main")?.querySelector(".dw-stage")?.scrollIntoView({block:"nearest"}))}
function dwHsSet(id,on){const d=detNodeOf(id);if(!d||dwRoRefuse(id))return;dwFinePut(d,"humanSize",on?[.05,.28]:null);dw.sel=on?"hs":null;gear();if(on)dwStageShow()}
// Нет поля — пояснение и «Задать на кадре»; есть — «Убрать с кадра» под полями
function dwShapeBtn(id,f,on,what){return`<div class="dw-row">${on?`<button type="button" class="btn s" data-dw-shape-off="${f}" ${onEv("click",["dwShapeSet",id,f,0])}>${lu("trash",14)}${i18n("Убрать с кадра")}</button>`:`<button type="button" class="btn s" data-dw-shape-on="${f}" ${onEv("click",["dwShapeSet",id,f,1])}>${lu("plus",14)}${i18n("Задать на кадре")}</button>`}</div>`}
function dwShapeSet(id,f,on){const d=detNodeOf(id);if(!d||dwRoRefuse(id))return;const c=dwC(d);c[f]=on?(f==="pc"?dwPcDef():dwWlDef()):null;dw.sel=on?(f==="pc"?"pc":"wl:s"):null;gear();if(on)dwStageShow()}
function dwPcHtml(d,c){
  if(!c.pc)return`<p class="sub" data-dw-pc-none>${i18n("Прямоугольника нет: счётчик не считает людей. Задать прямоугольник и сектора на кадре.")}</p>`+dwShapeBtn(d.id,"pc",false);
  const id=d.id,[a0,a1]=c.pc.a,num=(i,v,l)=>`<span class="dw-in"><input type="number" min="0" max="359" value="${v}" aria-label="${i18n(l)}" ${onEv("input",["dwPcA",id,i,onEv.value])}><span>°</span></span>`;
  return`<div class="dw-f"><div class="dw-sz-r"><span class="dw-pc-k in">${i18n("Сектор «Вход»")}</span><span class="dw-in-g">${num(0,a0,"Луч 1")} – ${num(1,a1,"Луч 2")}</span></div>
    <div class="dw-sz-r"><span class="dw-pc-k out">${i18n("Сектор «Выход»")}</span><span class="sub" data-dw-pc-out>${a1}° – ${a0}°</span></div>
    <div data-dw-shape-warn="pc">${dwShapeWarn(c,"pc")}</div>
    ${dwHelp("Счётчик считает людей, которые проходят через прямоугольник. Человек идёт в направлении сектора «Вход» — это вход, в направлении сектора «Выход» — выход. Сектор «Вход» идёт от луча 1 до луча 2 по часовой стрелке. Угол луча — от направления вверх по часовой стрелке. Лучи и углы прямоугольника тянуть мышью на кадре.")}</div>`+dwShapeBtn(id,"pc",true);
}
function dwPcA(id,i,v){const n=Math.round(+v),d=detNodeOf(id);if(!d||v===""||!Number.isFinite(n))return;dwC(d).pc.a[i]=((n%360)+360)%360;dwPaintGeo();dwSoon()}
const DW_WL_F=[["maxTop","Наибольшее значение шкалы",-1000,1000,"any"],["minBot","Наименьшее значение шкалы",-1000,1000,"any"],["step","Цена деления",.001,1000,"any"],["visLo","Видимый низ шкалы",-1000,1000,"any"],["visHi","Видимый верх шкалы",-1000,1000,"any"]];
function dwWlHtml(d,c){
  if(!c.wl)return`<p class="sub" data-dw-wl-none>${i18n("Шкалы нет: детектор не меряет уровень воды. Задать шкалу и линии на кадре.")}</p>`+dwShapeBtn(d.id,"wl",false);
  const id=d.id,w=c.wl;
  return`<div class="dw-f"><div class="dw-wl-k"><span class="dw-wl-sw ev"></span>${i18n("Вода выше верхней линии — событие.")}</div><div class="dw-wl-k"><span class="dw-wl-sw warn"></span>${i18n("Вода выше нижней линии — предупреждение.")}</div>
    ${dwHelp("Поставить четыре угла шкалы по мерной рейке в кадре. Линию тянуть за конец или за середину, или ввести её отметку: консоль ставит линию на эту отметку шкалы.")}</div>
    ${[["top","Отметка верхней линии"],["bot","Отметка нижней линии"]].map(([n,l])=>`<div class="dw-f dw-num" data-dw-wl-lv="${n}"><label>${i18n(l)}</label><span class="dw-in"><input type="number" step="any" min="${Math.min(w.minBot,w.maxTop)}" max="${Math.max(w.minBot,w.maxTop)}" value="${dwWlLevel(w,w[n])??""}" ${onEv("input",["dwWlLv",id,n,onEv.value])}></span></div>`).join("")}
    ${DW_WL_F.map(([k,l,mn,mx,st])=>`<div class="dw-f dw-num" data-dw-wl="${k}"><label>${i18n(l)}</label><span class="dw-in"><input type="number" min="${mn}" max="${mx}" step="${st}" value="${w[k]}" ${onEv("input",["dwWlN",id,k,onEv.value])}></span></div>`).join("")}
    <div data-dw-shape-warn="wl">${dwShapeWarn(c,"wl")}</div>
    ${dwHelp("Значения — в единицах шкалы, как на рейке в кадре. Видимый низ и верх — значения, которые видно в кадре при обычном уровне воды.")}${dwShapeBtn(id,"wl",true)}`;
}
// Отказы сервера до «Применить»: равные лучи, прямоугольник без ширины, границы шкалы (profiles.js, detB2Err)
function dwShapeWarn(c,f){
  const w=t=>`<div class="nt part" role="status">${i18n(t)}</div>`;
  if(f==="pc"&&c.pc){const[[x0,y0],[x1,y1]]=c.pc.rect;return(c.pc.a[0]===c.pc.a[1]?w("Лучи совпадают: секторов нет, сервер не примет. Повернуть один луч."):"")+(x0===x1||y0===y1?w("У прямоугольника нет ширины или высоты: сервер не примет. Растянуть прямоугольник."):"")}
  if(f==="wl"&&c.wl)return(c.wl.minBot>=c.wl.maxTop?w("Наименьшее значение шкалы не меньше наибольшего: сервер не примет."):"")+(c.wl.visLo>c.wl.visHi?w("Видимый низ шкалы выше видимого верха: сервер не примет."):"");
  return"";
}
// Поля панели идут за кадром: размер человека при перетаскивании, сектор «Выход», отметки линий, предупреждения
function dwShapeLive(root,c){
  const hs=c.fine?.humanSize;root.querySelectorAll("[data-dw-hs-i]").forEach(el=>{if(el!==document.activeElement&&hs)el.value=Math.round(hs[+el.dataset.dwHsI]*1000)/10});
  const po=root.querySelector("[data-dw-pc-out]");if(po&&c.pc)po.textContent=`${c.pc.a[1]}° – ${c.pc.a[0]}°`;
  const w=c.wl;if(w)root.querySelectorAll("[data-dw-wl-lv] input").forEach(el=>{if(el===document.activeElement)return;const v=dwWlLevel(w,w[el.closest("[data-dw-wl-lv]").dataset.dwWlLv]);el.value=v??"";el.min=Math.min(w.minBot,w.maxTop);el.max=Math.max(w.minBot,w.maxTop)});
  root.querySelectorAll("[data-dw-shape-warn]").forEach(el=>{const h=dwShapeWarn(c,el.dataset.dwShapeWarn);if(el.innerHTML!==h)el.innerHTML=h});
}
function dwWlLv(id,n,v){
  const d=detNodeOf(id),x=+v;if(!d||v===""||!Number.isFinite(x)||dwRoRefuse(id))return;const w=dwC(d).wl;if(!w||!w[n]||w.maxTop===w.minBot)return;
  const t=(w.scale[0][1]+w.scale[1][1])/2,b=(w.scale[2][1]+w.scale[3][1])/2,y=+Math.min(1,Math.max(0,b-(x-w.minBot)/(w.maxTop-w.minBot)*(b-t))).toFixed(4);
  w[n]=w[n].map(p=>[p[0],y]);dwSoon();
}
function dwWlN(id,k,v){const x=DW_WL_F.find(y=>y[0]===k),n=+v,d=detNodeOf(id);if(!d||!x||v===""||!Number.isFinite(n)||n<x[2]||n>x[3])return;dwC(d).wl[k]=n;dwSoon()}
// Строки плана фигур: рейки и расчёт по рейкам, сектора счётчика людей, шкала уровня воды
function dwShapeRows(d,c,s,row){
  const ne=(a,b)=>JSON.stringify(a)!==JSON.stringify(b),k=dwKindOf(d);
  if(dwRodsOn(d)){
    const t=a=>a.length?`${a.length} ${i18n(plural(a.length,"рейка|рейки|реек"))}`:"—";
    if(ne(c.rods,s.rods))row(["rods"],"Рейки калибровки",t(s.rods),t(c.rods)===t(s.rods)?i18n("другие точки или высоты"):t(c.rods));
    if(c.ocal!==s.ocal)row(["ocal"],"Размер объектов по рейкам",i18n(s.ocal?"вкл":"выкл"),i18n(c.ocal?"вкл":"выкл"));
  }
  if(k==="people"&&ne(c.pc,s.pc)&&(!c.pc||!s.pc))row(["pc"],"Прямоугольник и сектора",s.pc?i18n("есть"):"—",c.pc?i18n("консоль добавит"):"—");
  else if(k==="people"&&c.pc&&s.pc){
    if(ne(c.pc.rect,s.pc.rect))row(["pc"],"Область счётчика",i18n("есть"),i18n("другие точки на кадре"));
    if(ne(c.pc.a,s.pc.a))row(["pc"],"Сектор «Вход»",`${s.pc.a[0]}°–${s.pc.a[1]}°`,`${c.pc.a[0]}°–${c.pc.a[1]}°`);
  }
  if(k==="water"&&ne(c.wl,s.wl)&&(!c.wl||!s.wl))row(["wl"],"Шкала и линии",s.wl?i18n("есть"):"—",c.wl?i18n("консоль добавит"):"—");
  else if(k==="water"&&c.wl&&s.wl){
    [["scale","Мерная шкала"],["top","Верхняя линия"],["bot","Нижняя линия"]].forEach(([f,l])=>{if(!ne(c.wl[f],s.wl[f]))return;
      const a=f==="scale"?null:dwWlLevel(s.wl,s.wl[f]),b=f==="scale"?null:dwWlLevel(c.wl,c.wl[f]);
      if(a!=null&&b!=null&&a!==b)row(["wl"],f==="top"?"Отметка верхней линии":"Отметка нижней линии",a,b);else row(["wl"],l,i18n("есть"),i18n("другие точки на кадре"))});
    DW_WL_F.forEach(([f,l])=>{if(c.wl[f]!==s.wl[f])row(["wl"],l,s.wl[f],c.wl[f])});
  }
}
// ── Срез «Детекторы»: главный объект — детектор ──────────────────────────────
// Строка перечня (DeviceRow) не называет вид, зону и модель камеры, поэтому список читает полные записи
// детекторов и их камер; на большом домене это много запросов (нужен запрос к API).
const dl={f:{},more:new Set(),sort:"",dir:1,kind:null};
// detAll — перечень детекторов дочитан до конца (не упёрся в selectMax): число на кнопке «Детекторы» полное
let detLoadState=0,detAll=false;
async function detLoad(){
  if(detLoadState)return;
  detLoadState=1;
  try{
    const rows=[];let cursor=null;
    // Детекторы — по профилю vms.detector/1, не по коду вида
    do{const r=await API.get("/units",{implements:"vms.detector/1",cursor,limit:LIM.pageMax});rows.push(...r.items);cursor=r.nextCursor||null}while(cursor&&rows.length<LIM.selectMax);
    await hwEnsure(rows.map(r=>r.parentId));
    rows.forEach(hwAddRow);
    await hwFullAll([...new Set(rows.map(r=>r.parentId).filter(Boolean)),...rows.map(r=>r.uid)]);
    // Объекты сервера в срезе: внешние распознаватели и мультикамерные трекеры — страницами по курсору
    const srvObjs=(await Promise.all(DET_SRV_KINDS.filter(k=>KINDS.has(k)).map(kind=>unitsAll({kind})))).flat();
    hwAddUnits(srvObjs);
    await detInputsLoad();
    detAll=!cursor;detLoadState=2;
  }catch(e){detLoadState=0;toast(problemText(e));return}
  treeMatchCache.clear();searchMatchCache.clear();
  if(app==="hw"){aside();gear()}
}
// Строка дерева или список: домен, папка и группа дерева — места, детектор и камера — объекты
function detListOn(){return app==="hw"&&slice==="det"&&["domain","server","unalloc","folder","nofolder","norec"].includes(find(sel)?.n?.type)}
function detEnter(){
  dl.kind=null;
  if(handOf(find(sel)?.n,"det"))return;
  const d=scopedDomains()[0];if(d)selSet(d.id);
}
function detRows(){
  const out=[],seen=new Set();
  // Внешний распознаватель и мультикамерный трекер (F63) стоят под сервером: у них вместо камеры — сервер
  walkSliceObjects((n,p)=>{if((handOf(n,"det")||detSrvObj(n))&&!seen.has(n.id)){seen.add(n.id);out.push(detSrvObj(n)?{d:n,cam:null,srv:p}:{d:n,cam:p})}});
  return out;
}
function detKindLabel(d,cam){return detSrvObj(d)?i18n(WIZ_KIND_TEXT[d.type][0]):detKindText(d,cam)}
function detPlaceText(d,cam){
  if(detSrvObj(d))return locName(srv(d.id)||{name:""})||i18n("Серверный");
  if(d.builtin)return i18n("Встроенный");
  const sid=detServerId(cam,d),sv=sid?servers.find(x=>x.id===sid):null;
  return sv?locName(sv):i18n("Серверный");
}
// Без зоны детектор смотрит всю картинку (контракт), а детектору линии без линии смотреть нечего
function detNeedsLine(d){return d.kind==="Пересечение линии"&&d.zone?.shape!=="line"}
// Подпись зон в списке: «Вся картинка», «Область», «2 области», «Зона и 1 исключение», «Линия и область»
function detZoneText(d){
  if(detSrvObj(d))return"";
  if(detNeedsLine(d))return i18n("Нет линии");
  const z=d.zone,ln=z?.shape==="line"||z?.shape==="polyline",xs=d.extraZones||[],ex=xs.filter(x=>x.type==="ex").length,
    ar=(z&&!ln?1:0)+xs.filter(x=>x.type!=="ex").length+(d.zoneTo?.points?.length?1:0),parts=[];
  // Первое слово — с большой буквы, остальные — со строчной; с исключениями область зовётся зоной, как в окне детектора
  const one=w=>i18n(parts.length?w.toLowerCase():w),many=(n,f)=>`${n} ${i18n(plural(n,f))}`;
  if(ln)parts.push(one("Линия"));
  if(ar)parts.push(ar===1?one(ex?"Зона":"Область"):many(ar,ex?"зона|зоны|зон":"область|области|областей"));
  if(ex)parts.push(many(ex,"исключение|исключения|исключений"));
  if(!parts.length)return i18n("Вся картинка");
  return parts.length>1?`${parts.slice(0,-1).join(", ")} ${i18n("и")} ${parts[parts.length-1]}`:parts[0];
}
// Фильтр как «Применить к» в карточке выборки: строка на измерение, чипы со счётчиком при остальных
// выбранных значениях, второй клик снимает чип. fn отдаёт значение или список значений
function facetHit(dims,x,f,skip){return dims.every(([k,,fn])=>k===skip||!f[k]||[].concat(fn(x)).includes(f[k]))}
// Блок «Показать все N или уточните:» — один на окно «Применить к…» и вкладку «Устройства»: чип «все», строки уточнений, итог.
// items — то, по чему считают чипы; shown из of — итог при отборе или поиске
function scopeBlockHtml(o){
  const f=o.f,on=Object.values(f).some(Boolean),facets=facetRowsHtml(o.dims,o.items,f,o.setFn,o.more,o.moreFn,o.max||4);
  const said=o.dims.filter(([d])=>f[d]).map(([d,,,lab])=>lab?lab(f[d]):f[d]).join(" · ");
  return`<div class="bk-sum bk-scope ${o.cls||""}" ${o.attr||""}><div class="bk-scope-h"><span class="bk-scope-l">${i18n("Показать")}</span><button type="button" data-fk="all" class="stchip ${on?"":"on"}" ${onEv("click",[o.clearFn])}><span class="stchip-lab">${i18n("все")}</span><span class="stchip-cnt">${o.total}</span></button>${facets?`<span class="sub bk-scope-or" data-fk="or">${i18n("или уточните")}:</span>`:""}</div>${facets}${on||o.q?`<div class="bk-scope-sum on" data-fk="sum">${i18n("Показано")} <b>${o.shown} ${i18n("из")} ${o.of}</b>${said?`: ${escHtml(said)}`:""}</div>`:""}</div>`;
}
function facetRowsHtml(dims,items,f,setFn,more,moreFn,max=6){
  return dims.map(([d,label,fn,lab])=>{
    const m=new Map();
    items.filter(x=>facetHit(dims,x,f,d)).forEach(x=>[].concat(fn(x)).forEach(v=>{if(v!=null&&v!=="")m.set(v,(m.get(v)||0)+1)}));
    const ent=[...m.entries()].sort((a,b)=>b[1]-a[1]||String(a[0]).localeCompare(String(b[0]),"ru",{numeric:true}));
    if(ent.length<2&&!f[d])return"";
    const shown=more.has(d)||ent.length<=max+1?ent:ent.filter(([k],i)=>i<max||f[d]===k);
    return`<div class="bk-sum-row bk-facet"><span class="bk-facet-l" data-fk="row:${d}">${i18n(label)}</span>${shown.map(([k,c])=>`<button type="button" data-fk="${d}:${escHtml(k)}" class="stchip bk-chip ${f[d]===k?"on":""}" ${onEv("click",[setFn,`${d}`,`${k}`])}><span class="stchip-lab">${escHtml(lab?lab(k):k)}</span><span class="stchip-cnt">${c}</span></button>`).join("")}${ent.length>shown.length?`<button type="button" class="lk dl-more" ${onEv("click",[moreFn,`${d}`])}>${i18n("ещё")} ${ent.length-shown.length}</button>`:""}</div>`;
  }).join("");
}
const DL_DIMS=[["kind","виды",x=>detKindLabel(x.d,x.cam)],["place","размещение",x=>x.d.builtin?"Встроенный":"Серверный",i18n],["srv","серверы",x=>x.cam||x.srv?serverNameOf(x.cam||x.srv):""],["model","модели",x=>modelOf(x.cam||{})],["state","состояние",x=>detStateWord(x.d)],["zone","зона",x=>detZoneText(x.d)]];
function detF(){return{...dl.f,kind:dl.kind||""}}
function detScope(){
  const n=find(sel)?.n,q=(listQ.dets||"").trim().toLowerCase();
  const inFolder=group()==="folder"&&handOf(n,"folder")?folderDeviceIds(n):null;
  return detRows().filter(x=>{
    if(!matchesStatus(x.d))return false;
    if(group()==="folder"&&handOf(n,"domain")&&nodeDomainId(x.d)!==n.id)return false;
    if(inFolder&&!inFolder.has(x.cam?.id))return false;
    if(!q)return true;
    return[locName(x.d),detKindLabel(x.d,x.cam),locName(x.cam||{name:""}),modelOf(x.cam||{})].join(" ").toLowerCase().includes(q);
  });
}
function detFound(scope){const f=detF();return scope.filter(x=>facetHit(DL_DIMS,x,f))}
function detFacetPaint(){const snap=bulkScopeSnap();aside();gear();bulkScopeFlip(snap)}
function detFacet(d,v){
  if(d==="kind")dl.kind=dl.kind===v?null:v;
  else if(dl.f[d]===v)delete dl.f[d];else dl.f[d]=v;
  detFacetPaint();
}
function detFacetClear(){dl.f={};dl.kind=null;detFacetPaint()}
function detFacetMore(d){dl.more.add(d);gear()}
// Вид выбран — колонка вида лишняя, а строки отличает камера: это список камер с таким детектором
function detCols(){return dl.kind?["cam","name","place","zone","state"]:["name","kind","cam","place","zone","state"]}
const DL_COL={name:["Имя","dl-c-nm"],kind:["Вид","dl-c-k"],cam:["Камера","dl-c-cam"],place:["Размещение","dl-c-pl"],zone:["Зона","dl-c-z"],state:["Состояние","dl-c-st"]};
const DL_SORT={name:x=>locName(x.d),kind:x=>detKindLabel(x.d,x.cam),cam:x=>locName(x.cam||{name:""}),place:x=>detPlaceText(x.d,x.cam),zone:x=>detZoneText(x.d),state:x=>detStateWord(x.d)};
function detSortKey(){return detCols().includes(dl.sort)?dl.sort:detCols()[0]}
function detSort(k){
  if(detSortKey()===k)dl.dir=-dl.dir;else dl.dir=1;
  dl.sort=k;gear();
}
function detSorted(rows){
  const fn=DL_SORT[detSortKey()],cmp=(a,b)=>a.localeCompare(b,"ru",{numeric:true});
  return rows.slice().sort((a,b)=>dl.dir*cmp(fn(a),fn(b))||cmp(locName(a.d),locName(b.d)));
}
// back — камера, с вкладки которой пришли: ссылка «назад» в карточке ведёт туда, а не в список
let detBackCam=null;
// Запись из карточки детектора — только через эту функцию: карточка не присваивает let ядра
function detBackSet(v){detBackCam=v}
// «Добавить на сервер…» из меню строки: сначала выбираем сервер, чтобы мастер взял его
function detSrvAdd(id){if(sel!==id)pick(id);openW("detsrv")}
function detOpen(id,back){
  detBackCam=back||null;
  hwJumpFlashSet(true);pick(id);hwJumpFlashSet(false);
}
function detFromCam(id){detOpen(id,find(id)?.p?.id)}
// Камера в дереве стоит в каждой своей папке: строка без контекста не подсвечивается
function camTreeCtx(id){
  const own=treeFoldersOf(id),fd=own.find(x=>x.id===selFolder)||own[0];
  return group()==="folder"&&fd?"f:"+fd.id:null;
}
function detToCam(id){hwJumpFlashSet(true);pick(id,{tab:"det",ctx:camTreeCtx(id)});hwJumpFlashSet(false)}
// В узкой колонке — одно состояние, самое важное
function detStateWord(d){
  const st=nodeStatus(d);
  return i18n(st.license||licDetNo(d)?"Лицензия":st.off||d.enabled===false?"Выключен":st.nosignal?"Нет сигнала":"Работает");
}
function detStateHtml(d){return`<span class="bd ${detStateWord(d)===i18n("Работает")?"":"off"}">${detStateWord(d)}</span>`}
// Раскрытые детекторы списка: под строкой детектора — строки его поддетекторов
dl.subOpen=new Set();
function detSubToggle(id){
  // Строки проявляются только при раскрытии: список перерисовывается часто, и анимация не должна повторяться
  if(dl.subOpen.has(id))dl.subOpen.delete(id);else{dl.subOpen.add(id);dl.subJust=id;dwSubsEnsure(id).then(()=>{if(slice==="det"&&detListOn())gear()})}
  gear();setTimeout(()=>{if(dl.subJust===id)dl.subJust=null},400);
}
function detSubOpen(did,sid){hwJumpFlashSet(true);dwSubPick(did,sid);dw.subFlash=true;hwJumpFlashSet(false)}
function detSubRowsHtml(d){
  const subs=dwSubUnits(d);
  if(!subs.length)return`<tr class="gtbl-r dl-r dl-sr"><td class="lan-chk"></td><td colspan="${detCols().length}"><span class="dl-sr-in sub">${i18n(d._more===false?"Поддетекторов нет":"Загрузка…")}</span></td></tr>`;
  return subs.map((n,i)=>{const s=dwSubLite(n),t=s.kind?i18n(DW_SUBN[s.kind]||s.kind):"";
    return`<tr class="gtbl-r dl-r dl-sr${dl.subJust===d.id?" dl-sr-new":""}${sel===d.id&&dw.subSel===s.id?" on":""}${s.on?"":" off"}" ${onEv("click",["detSubOpen",d.id,s.id])}>
    <td class="lan-chk"></td>
    ${detCols().map(c=>({
      name:`<td><span class="dl-nm dl-sr-in"><i class="dw-tdot" style="background:${DW_SUBC[i%DW_SUBC.length]}"></i><button type="button" class="lk dl-link" data-tip="${escHtml(s.name)}" ${onEv("click",onEv.stop,["detSubOpen",d.id,s.id])}>${escHtml(s.name)}</button></span></td>`,
      kind:`<td class="sub">${escHtml(t)}</td>`,
      state:`<td><span class="bd ${s.on?"":"off"}">${i18n(s.on?"Включён":"Выключен")}</span></td>`
    })[c]||`<td></td>`).join("")}</tr>`}).join("");
}
function detRowHtml(x){
  const{d,cam}=x,id=d.id,name=locName(d),on=tsOn(id),gone=pendingDelHas(id),noLine=detNeedsLine(d);
  const has=dwHasSubs(d),n=has?dwSubUnits(d).length:0,can=n>0||(has&&!!d._more),op=can&&dl.subOpen.has(id);
  const tw=can?`<button type="button" class="dl-tw" aria-expanded="${op}" aria-label="${i18n(op?"Скрыть поддетекторы":"Показать поддетекторы")}" data-tip="${i18n(op?"Скрыть поддетекторы":"Показать поддетекторы")}" ${onEv("click",onEv.stop,["detSubToggle",`${id}`])}>${op?TW_OPEN:TW_SHUT}</button>`:`<span class="dl-tw"></span>`;
  const badge=n?`<span class="dw-tsub" data-tip="${n} ${i18n(plural(n,"поддетектор|поддетектора|поддетекторов"))}">${lu("list-tree",12)}${n}</span>`:"";
  return`<tr class="gtbl-r dl-r ${on?"on ts-on":""} ${d.enabled===false?"off":""}" ${onEv("click",["detOpen",`${id}`])}>
    <td class="lan-chk">${tsChk(id,name)}</td>
    ${detCols().map(c=>({
      name:`<td><span class="dl-nm">${tw}${ic("det")}<button type="button" class="lk dl-link" data-tip="${escHtml(name)}" ${onEv("click",onEv.stop,["detOpen",`${id}`])}>${escHtml(name)}</button>${badge}</span></td>`,
      kind:`<td>${escHtml(detKindLabel(d,cam))}</td>`,
      cam:`<td>${x.srv?`<span class="dl-nm">${ic("server")}<span class="dl-link">${escHtml(locName(x.srv))}</span></span>`:cam?`<span class="dl-nm">${dl.kind?ic("camera"):""}<button type="button" class="lk dl-link" data-tip="${escHtml(locName(cam))}" ${onEv("click",onEv.stop,["detOpen",`${id}`])}>${escHtml(locName(cam))}</button></span>`:`<span class="fl-none">—</span>`}</td>`,
      place:`<td data-tip="${escHtml(d.builtin?modelOf(cam||{}):detPlaceText(d,cam))}"><span class="dl-nm">${ic(d.builtin?"camera":"server")}<span class="dl-link">${escHtml(detPlaceText(d,cam))}</span></span></td>`,
      zone:`<td>${noLine?`<span class="dl-warn">${lu("triangle-alert",12)} ${i18n("Нет линии")}</span>`:escHtml(detZoneText(d))}</td>`,
      state:`<td>${gone?`<span class="bd off">${i18n("удаляется")}</span>`:detStateHtml(d)}</td>`
    })[c]).join("")}
  </tr>${op?detSubRowsHtml(d):""}`;
}
function detListHtml(){
  // Внешний распознаватель и мультикамерный трекер заводят у сервера: отдельная кнопка рядом с детекторами (F63)
  const addSrv=WIZ.detsrv&&handOf(find(sel)?.n,"server")?`<button type="button" class="btn" ${onEv("click",["openW","detsrv"])}>${lu("plus")}${i18n("Добавить на сервер")}</button>`:"";
  const add=addSrv+`<button type="button" class="btn pri" ${onEv("click",["detCreateOpen"])}>${lu("plus")}${i18n(dc||dcPeek()?"Продолжить создание":"Добавить детекторы")}</button>`;
  const head=mainHd(bulkPeekCrumbHtml(),`${i18n("Детекторы")}${dl.kind?`<span class="dl-ti-k"> · ${escHtml(dl.kind)}</span>`:""}`,"","",add);
  if(detLoadState<2)return head+`<div class="sc sub">${i18n("Загрузка…")}</div>`;
  const scope=detScope(),found=detFound(scope),f=detF(),on=Object.values(f).some(Boolean);
  if(!detRows().length)return head+`<div class="sc"><div class="fl-empty"><div class="fl-empty-ic">${ic("det")}</div><p>${i18n("Детекторов пока нет. Добавить их сразу на нужные камеры.")}</p><div class="fl-empty-act">${add}</div></div></div>`;
  const facets=facetRowsHtml(DL_DIMS,scope,f,"detFacet",dl.more,"detFacetMore");
  const said=DL_DIMS.filter(([d])=>f[d]).map(([d,,,lab])=>lab?lab(f[d]):f[d]).join(" · ");
  const sorted=detSorted(found),body=sorted.map(detRowHtml).join(""),rowIds=sorted.map(x=>x.d.id),chkHead=tsHead("dets",rowIds,rowIds);
  requestAnimationFrame(()=>{
    const b=document.querySelector('.ph-choice[data-slice="det"]');if(b)sliceCntPaint(b);
  });
  return head+`<div class="sc"><div class="dl-tools">${listSearchHtml("dets","Имя, вид, камера или модель…","list")}</div>
    <div class="bk-sum bk-scope"><div class="bk-scope-h"><span class="bk-scope-l">${i18n("Показать")}</span><button type="button" data-fk="all" class="stchip ${on?"":"on"}" ${onEv("click",["detFacetClear"])}><span class="stchip-lab">${i18n("все")}</span><span class="stchip-cnt">${scope.length}</span></button>${facets?`<span class="sub bk-scope-or" data-fk="or">${i18n("или уточните")}:</span>`:""}</div>${facets}${on?`<div class="bk-scope-sum on" data-fk="sum">${i18n("Показано")} <b>${found.length} ${i18n("из")} ${scope.length}</b>: ${escHtml(said)}</div>`:""}</div>
    ${tsBanner("dets")}
    <div class="gtbl gtbl-cams-wrap"><table class="gtbl-cams dl-tbl"><thead><tr class="gtbl-h"><th class="dl-c-chk lan-chk">${chkHead}</th>${detCols().map(c=>{const on=detSortKey()===c,[l,cl]=DL_COL[c];return`<th class="lan-th ${cl||""} ${on?"on":""}" aria-sort="${on?(dl.dir>0?"ascending":"descending"):"none"}" ${onEv("click",["detSort",`${c}`])}><span class="gtbl-th-txt">${i18n(l)}${on?lu(dl.dir>0?"arrow-up":"arrow-down",12):""}</span></th>`}).join("")}</tr></thead>
    <tbody>${body||`<tr><td class="empty" colspan="${detCols().length+1}">${i18n("Ничего не найдено")}</td></tr>`}</tbody></table></div></div>`;
}
// Дерево среза: виды детекторов, под ними детекторы. Камера подписана рядом с именем
function detKindIds(k){
  const q=qval();
  return detRows().filter(x=>!x.srv&&matchesStatus(x.d)&&detSliceHit(x.d,x.cam,q)&&(!k||detKindLabel(x.d,x.cam)===k)&&!blockedId(x.d.id)).map(x=>x.d.id);
}
// Галочка вида — как галочка папки: отмечает всё, что под ней.
function detKindChk(k){
  const ids=detKindIds(k);if(!ids.length){toast("Здесь нечего отметить");return}
  if(!selMode){treeSel.clear();treeAnchorSet(null)}
  selModeSet(true);
  const all=ids.every(id=>treeSel.has(id));
  ids.forEach(id=>{if(all)treeSel.delete(id);else treeSel.add(id,null)});
  if(k&&!all)open.add("detk:"+k);
  treeAnchorSet(ids[0]);
  afterSelChange(all?null:ids[0]);
}
function detKindPick(k){
  dl.kind=k;bulkPeekSet(bulkActive());
  const d=scopedDomains()[0];
  if(d&&!handOf(find(sel)?.n,"domain"))pick(d.id);else paint();
}
function treeDetKinds(){
  // Детекторы, которые принёс поиск, без отбора не показываем: виды строятся по кэшу, а не обходом дерева (treeHidQUp)
  const q=qval(),rows=detRows().filter(x=>matchesStatus(x.d)&&detSliceHit(x.d,x.cam,q)&&!treeHidQUp(x.d));
  if(!rows.length&&hasActiveFilters())return"";
  const by=new Map();
  rows.forEach(x=>{const k=detKindLabel(x.d,x.cam);if(!by.has(k))by.set(k,[]);by.get(k).push(x)});
  const onAll=detListOn()&&!dl.kind;
  const all=`<div class="n srv ${onAll?"on":""}" style="--l:0" data-detk="*"><span class="tw"></span>${ic("det")}<span class="nm">${i18n("Все детекторы")}</span>${treeTail({cnt:treeCntHtml(rows.length),rowAct:" "})}</div>`;
  return all+[...by.entries()].sort((a,b)=>a[0].localeCompare(b[0],"ru")).map(([k,list])=>{
    const key="detk:"+k,hasSel=list.some(x=>x.d.id===sel),op=open.has(key)||hasSel||!!q;
    // Камера — главное в строке. Имя детектора нужно, только когда камера повторяется под этим видом
    const camN=new Map();list.forEach(x=>camN.set(x.cam?.id,(camN.get(x.cam?.id)||0)+1));
    const cmp=(a,b)=>a.localeCompare(b,"ru",{numeric:true});
    // Поддетекторы — под детектором: метка числа, раскрытие и «+», как в дереве «Оборудование» (dwTreeDet)
    const kids=op?list.sort((a,b)=>cmp(locName(a.cam||{name:""}),locName(b.cam||{name:""}))||cmp(locName(a.d),locName(b.d))).map(({d,cam,srv:sv})=>{
      // Объект сервера: сервер вместо камеры, поддетекторов нет
      if(sv)return`<div class="n ${rowOn(d.id)}" style="--l:1"${treeRowPick(d.id)} data-tip="${escHtml(locName(sv))} · ${escHtml(locName(d))}"><span class="tw"></span>${ic("server")}<span class="nm">${hlText(locName(d),q)}<span class="dl-nm-cam"> · ${hlText(locName(sv),q)}</span></span>${treeTail({status:treeStatusSlot(d),rowAct:" "})}</div>`;
      const t=dwTreeDet(d);
      return`<div class="n ${rowOn(d.id)}" style="--l:1"${treeRowPick(d.id)}${treeExpandMeta(t.ok,"node",t.sp)} data-tip="${escHtml(locName(cam||{name:""}))} · ${escHtml(locName(d))}">${treeChevron(t.ok,"node",t.sp,t.op)}${ic("camera")}<span class="nm">${cam?hlText(locName(cam),q):hlText(locName(d),q)}${cam&&camN.get(cam.id)>1?`<span class="dl-nm-cam"> · ${hlText(locName(d),q)}</span>`:""}</span>${t.badge}${treeTail({tags:t.plus,status:treeStatusSlot(d),rowAct:" "})}</div>${t.op?t.kids(2):""}`}).join(""):"";
    return`<div class="n srv ${detListOn()&&dl.kind===k?"on":""}" style="--l:0" data-detk="${escHtml(k)}" data-tid="${escHtml(key)}">${treeChevron(key,"node",true,op)}<span class="nm">${hlText(k,q)}</span>${treeTail({cnt:treeCntHtml(list.length),rowAct:" "})}</div>${kids}`;
  }).join("")+treeDetInputs(q);
}
// ── Срез «Детекторы»: группа «Входы» (пробел F214) ──
// Датчики камер и каналов, как узел «Датчики» в дереве детекторов Axxon One. Группа не вид детектора: строка группы
// не открывает список детекторов, а только раскрывается; строка датчика открывает его карточку.
// Датчики читает срез страницами по курсору, не больше LIM.selectMax, вместе с детекторами (detLoad)
// Датчики не прочитались (права, сеть) — группы «Входы» нет, остальной срез работает
async function detInputsLoad(){
  if(!KINDS.has("sensor"))return;
  try{
    const rows=[];let cursor=null;
    do{const r=await API.get("/units",{kind:"sensor",cursor,limit:LIM.pageMax});rows.push(...r.items);cursor=r.nextCursor||null}while(cursor&&rows.length<LIM.selectMax);
    await hwEnsure(rows.map(r=>r.parentId));
    rows.forEach(hwAddRow);
  }catch(e){console.warn("detInputsLoad",e)}
}
function detInputRows(q){
  const out=[],seen=new Set();
  walkSliceObjects((n,p)=>{if(handOf(n,"sensor")&&p&&!seen.has(n.id)&&matchesStatus(n)&&(!q||matchesSearch(n,q)||matchesSearch(p,q))&&!treeHidQUp(n)){seen.add(n.id);out.push({s:n,p})}});
  return out;
}
function treeDetInputs(q){
  const rows=detInputRows(q);
  if(!rows.length)return"";
  const key="detk:#inputs",op=open.has(key)||rows.some(x=>x.s.id===sel)||!!q;
  const cmp=(a,b)=>a.localeCompare(b,"ru",{numeric:true});
  const kids=op?rows.sort((a,b)=>cmp(locName(a.p),locName(b.p))||cmp(locName(a.s),locName(b.s))).map(({s,p})=>`<div class="n ${rowOn(s.id)}" style="--l:1"${treeRowPick(s.id)} data-tip="${escHtml(locName(p))} · ${escHtml(locName(s))}"><span class="tw"></span>${ic(handCam(p)?"camera":"channel")}<span class="nm">${hlText(locName(p),q)}<span class="dl-nm-cam"> · ${hlText(locName(s),q)}</span></span>${treeTail({status:treeStatusSlot(s),rowAct:" "})}</div>`).join(""):"";
  return`<div class="n srv" style="--l:0" data-tid="${escHtml(key)}" data-tkind="node" ${onEv("click",["treeToggleId",key])}>${treeChevron(key,"node",true,op)}${ic("sensor")}<span class="nm">${i18n("Входы")}</span>${treeTail({cnt:treeCntHtml(rows.length),rowAct:" "})}</div>${kids}`;
}
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({detFacet,detFacetClear,detFacetMore,detFromCam,detInputsLoad,detKindPick,detOpen,detSort,detSrvAdd,detSubOpen,
  detSubToggle,detToCam,dwApply,dwArcGoKeep,dwArcSet,dwCalDraw,dwClass,dwDir,dwFineNum,dwFineQuad,dwFineRng,dwFineSet,
  dwFineSw,dwFineToggle,dwFineWh,dwFocusHov,dwHsSet,dwLicGo,dwOcal,dwPcA,dwPer,dwPlan,dwPtabSet,dwPv,dwRevert,
  dwRodAdd,dwRodDel,dwRodH,dwRodPick,dwSet,dwShapeSet,dwSubBack,dwSubCreate,dwSubDel,dwSubMenu,dwSubOn,dwSubPick,
  dwSubTreeDel,dwSubTreeOn,dwWlLv,dwWlN,lstKindSet,lstPick});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,DET_SRV_KINDS,detSrvObj,domainFilterSet,group,i18n,ic,locName,lu,onEv,onReg,onStart,open,searchMatchCache,
  sel,selFolder,selSet,slice,sysSet,tabSet,treeAnchorSet,treeMatchCache,treeSel,TW_OPEN,TW_SHUT,WIZ,
  WIZ_KIND_TEXT} from "./boot.js";
import {API,can,cardFns,DET_AK_CLASH,DET_KIND_CODE,domains,handCam,handOf,hwApplySchema,hwVer,kindCan,kindHasProp,
  KINDS,kindToCreate,LIM,nodeKind,opItems,opTarget,profileKinds,propLabel,servers,sfFieldHtml,sfText,
  unitsAll} from "./data-kinds.js";
import {hwAddRow,hwAddUnits,hwEnsure,hwFullAll,KIND_PROFILES,kindFieldOff,nodeFieldOff,pfa,problemText,profHideSet,
  profileVer,profileVerCmp,treeHidQUp} from "./schema-forms.js";
import {detServerId,DEVICE_DOMAIN,nodeDomainId,scopedDomains,treeFoldersOf} from "./system-model.js";
import {cam,domainOf,find,kids,srv,walkAll} from "./automation-server.js";
import {cardApply,cardDiff,cardDraft,cardFootRefresh,cardRestore} from "./drafts.js";
import {matchesStatus,nodeStatus} from "./net-poll.js";
import {aside,askConfirm,closeTreeCtx,ESC_LAYERS,escHtml,escLayerAdd,goApp,hasActiveFilters,hlText,mainHd,
  matchesSearch,qval,renderDomainMenu,setD,toast,walkSliceObjects} from "./nav-toasts.js";
import {fs,hwJumpFlashSet,pick,renderTree,renderTreeSoon,sliceCntPaint,treeTail} from "./tree.js";
import {rowOn,treeChevron,treeCntHtml,treeExpandMeta,treeRowPick,treeStatusSlot} from "./tree-rows.js";
import {tctxDanger,tctxItem,tctxSep} from "./tree-menu.js";
import {card} from "./export-template.js";
import {detSliceHit,dwSubLite,dwTreeDet,folderDeviceIds,found} from "./tree-slices.js";
import {gear} from "./card-tabs.js";
import {pageLast,pageNo,pagerHtml,pageSize,pgAvg,plural} from "./pager.js";
import {listCard,listQ,listSearchHtml} from "./tables.js";
import {detKindText,detNodeOf,detOption,fl} from "./folders.js";
import {dc,DC_V,dcPeek,dcVirtBase,dcVirtModel,dcVirtRoot,dcVirtSoon} from "./detector-wizard.js";
import {camStreams,expTimeText} from "./video.js";
import {licGoAll,licPageOn} from "./server-props.js";
import {ruleIdxDrop} from "./rules.js";
import {drlApply,drlBusy,drlOps,drlRevert,drlRows} from "./det-rule.js";
import {accFlash} from "./access-roles.js";
import {optVal,SETTINGS} from "./access-groups.js";
import {LIC_KEYS,licDetInfo,licDetNo,licTot,optText} from "./system-pages.js";
import {combo,COMBO_MAX,comboRender} from "./combo.js";
import {openW} from "./add-wizard.js";
import {paint} from "./paint.js";
import {afterSelChange,blockedId,bulkActive,bulkPeekCrumbHtml,bulkPeekSet,busyRefuse,navMark,rcMark,rcShow,selMode,
  selModeSet,tsBanner,tsChk,tsHead,tsOn} from "./shell.js";
import {bulkScopeFlip,bulkScopeSnap,mkOp,modelOf,openBulkModal,serverNameOf} from "./bulk-ops.js";
import {bq} from "./assistant.js";
import {apiQueue,cardApiItems,cp,opKey,pendingDelHas,removeToastAction,renderRailStatus,
  toastAction} from "./queue.js";
export {camTreeCtx,detAll,detBackCam,detBackSet,detCols,detEnter,detF,detFacet,detFacetClear,detFacetMore,
  detFacetPaint,detFound,detFromCam,detInputRows,detInputsLoad,detKindChk,detKindIds,detKindLabel,detKindPick,
  detListHtml,detListOn,detLoad,detLoadState,detNeedsLine,detOpen,detPlaceText,detRowHtml,detRows,detScope,detSort,
  detSorted,detSortKey,detSrvAdd,detStateHtml,detStateWord,detSubOpen,detSubRowsHtml,detSubToggle,detToCam,
  detZoneText,dl,DL_COL,DL_DIMS,DL_SORT,drlAfter,dw,DW_ALL,DW_ARC_F,DW_ARC_K,DW_CLS,DW_CODES,DW_CROSS_RU,DW_DIR_RU,
  DW_ESC,DW_FINE,DW_FINE_KEY,DW_KINDS,DW_PIX,DW_PMAX,DW_ROD_AT,DW_ROD_MAX,DW_SIZE,DW_SRV,DW_SUB_OK,DW_SUB_ONLY,
  DW_SUBC,DW_SUBH,DW_SUBK,DW_SUBN,DW_SUBP,DW_T,DW_T0,DW_UI,DW_WL_F,DW_X,DW_Y,DW_ZMODE,dwA2aSvg,dwApply,dwArcDays,
  dwArcDomain,dwArcGoKeep,dwArcHas,dwArcHtml,dwArcOf,dwArcSet,dwArcSw,dwAreaName,dwAt,dwBandSvg,dwBarHtml,dwBusy,dwC,
  dwCalDraw,dwCalOn,dwCapPhrase,dwCardRows,dwChanged,dwChecks,dwChips,dwClass,dwClock,dwClone,dwCls,dwCmpData,
  dwCmpHtml,dwCmpStripHtml,dwCopy,dwCross,dwD,dwDetProps,dwDiffRows,dwDir,dwDirHtml,dwDirOk,dwDirText,dwDirWords,
  dwDur,dwEval,dwFail,dwFineChanged,dwFineCount,dwFineCountPaint,dwFineFieldHtml,dwFineGet,dwFineHtml,dwFineList,
  dwFineNum,dwFineOpenGet,dwFinePut,dwFineQuad,dwFineRng,dwFineSet,dwFineSw,dwFineText,dwFineToggle,dwFineWh,
  dwFireColor,dwFireLabel,dwFiresIn,dwFocusHov,dwFocusKey,dwFootHtml,dwFromUnit,dwFrontText,dwGeoSvg,dwHas,dwHasSubs,
  dwHdSvg,dwHelp,dwHidden,dwHsSec,dwHsSet,dwIn,dwKindOf,dwLayerAbove,dwLicGo,dwLicHtml,dwLineSvg,dwListsText,dwLoaded,
  dwM,dwMasked,dwMidSvg,dwNoFrame,dwNoMax,dwNoMin,dwNum,dwObjFires,dwObjSvg,dwOcal,dwP,dwPaintGeo,dwPaintObj,dwPcA,
  dwPcDef,dwPcHtml,dwPcOf,dwPer,dwPlan,dwPolyOf,dwPolySvg,dwPrevHtml,dwPropsPatch,dwPtab,dwPtabSet,dwPtNumSvg,dwPtsOf,
  dwPv,dwPwText,dwRange,dwRawModel,dwRebase,dwRectCorner,dwRectPts,dwRefresh,dwRevert,dwRng,dwRodAdd,dwRodDel,dwRodH,
  dwRodPick,dwRodsLine,dwRodsOf,dwRodsOn,dwRodsSec,dwRoot,dwRoRefuse,dwRuleOf,dwRuleOpt,dwRuleRows,dwRuleSchemaOf,
  dwRuleSecHtml,dwRuleTarget,dwRuleVals,dwRun,dwSaved,dwScene,dwSceneCache,dwSceneInner,dwSceneSvg,dwSec,dwSensDef,
  dwSensUi,dwSet,dwShapeBtn,dwShapeLive,dwShapeMove,dwShapeRows,dwShapeSet,dwShapesSvg,dwShapeWarn,dwSide,dwSig,
  dwSilSvg,dwSizeHtml,dwSoon,dwStageShow,dwStateHtml,dwSteps,dwStripHtml,dwSubAddText,dwSubAreas,dwSubBack,
  dwSubCreatable,dwSubCreate,dwSubCtx,dwSubDel,dwSubFromUnit,dwSubHost,dwSubKindsOf,dwSubLn,dwSubMenu,dwSubNew,
  dwSubOf,dwSubOkKey,dwSubOkLoad,dwSubOkOf,dwSubOn,dwSubPick,dwSubProblem,dwSubProps,dwSubRangeBad,dwSubsEnsure,
  dwSubsOk,dwSubStep,dwSubToolDrop,dwSubTreeDel,dwSubTreeOn,dwSubUnits,dwSubX,dwSubXList,dwSync,dwThumb,dwVcProps,
  dwVcSec,dwWhenList,dwWhy,dwWlDef,dwWlHtml,dwWlLevel,dwWlLv,dwWlN,dwWlOf,dwXY,dwZm,dwZoneDecoSvg,dwZoneMetaOf,
  dwZoneMetaPut,dwZoneRaw,facetHit,facetRowsHtml,isSubdetKind,listsTabHtml,LST_COMBO_MS,LST_KINDS,LST_LAT,LST_PL,
  LST_SRC,LST_T,lstById,lstComboFetch,lstComboRows,lstCount,lstEnsure,lstEnt,lstEntGet,lstEntLast,lstEntNm,lstEntOne,
  lstEntPath,lstEntriesCard,lstEntriesSrv,lstEntRow,lstEntryOpts,lstEntText,lstKindOfDet,lstKindSet,lstNum,lstOf,
  lstOn,lstPick,lstPlateKeys,lstRowHtml,lstStore,lstUsers,lstWhen,META_BASE,META_DEF,META_DRAFT,META_LBL,META_UNIT,
  metaDiffRows,metaDrop,metaPatch,metaQs,metaRebase,metaSaved,metaVal,nn,NN_FILES,NN_PROC,NN_STDK,nnBase,nnCommit,nnD,
  nnDiffRows,nnFile,nnInit,nnPickText,nnProblem,nnProcName,nnRevert,nnS,nnSlotOf,recExtList,recExtName,scopeBlockHtml,
  treeDetInputs,treeDetKinds};
