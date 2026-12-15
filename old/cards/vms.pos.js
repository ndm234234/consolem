// ── Карточка POS-устройства (vms.pos/1) ──
// Ручной экран «eventsrc» (источник событий): вкладки «Подключение» (сервер источника, драйвер, протокол, камеры) и «Титры»
// (просмотр, вид, счёт, показ, слова, сырые строки). План и протокол (posFmt, posMergeProto, posProtoSet, POS_PROTO_KEYS),
// список драйверов (posDrivers) и замена вкладки words → overlay — в ядре: их зовут черновик, очередь и мастер. Из ядра
// карточка берёт только имена tools/cards_api.json (долг — tools/cards.allow.json); ядро обращается к ней только через
// cardRegister в конце файла. Без этого файла источник событий показывает форма по схеме.
// ── Карточка POS-устройства: Камера: общее ядра рядом с карточкой камеры ──
// Источник событий: сервер, камера титров, слова
function sourceServerHtml(n){
  const list=allocatedServers(nodeDomainId(n));
  return`<div><label>${i18n("Сервер")}</label><select ${onEv("change",["sourceSetServer",`${n.id}`,onEv.value])}>${n.srvId?"":`<option value="" selected>${i18n("Выберет система")}</option>`}${list.map(s=>`<option value="${s.id}" ${s.id===n.srvId?"selected":""}>${escHtml(locName(s))}</option>`).join("")}</select></div>`;
}
function sourceSetServer(id,v){const n=find(id)?.n;if(!n||!v)return;n.srvId=v;setD(true);gear()}
function overlayCameras(n){const out=[],did=nodeDomainId(n);walkAll(x=>{if(handCam(x)&&nodeDomainId(x)===did)out.push(x)});return out}
// ── Карточка POS-устройства: Карточка POS-устройства (источник событий, профиль vms.pos/1) ──
// Поля — свойства вида eventsrc: overlays (камеры титров и зона на каждой; cameraId устарел, сервер держит его равным первой
// камере), вид титров, разбор чека, words[] с флажками, приём и разбор данных. Умолчания — default схемы вида.
// Строки от кассы читает GET /units/{uid}/pos/raw (listUnitPosRaw), слова и зона настраиваются по ним
const POS_AREA0={x:.02,y:.04,w:.52,h:.74};
const POS_PRESETS=[["tl","Слева вверху",{x:.02,y:.04,w:.52,h:.74}],["tr","Справа вверху",{x:.46,y:.04,w:.52,h:.74}],
  ["bl","Слева внизу",{x:.02,y:.22,w:.52,h:.74}],["br","Справа внизу",{x:.46,y:.22,w:.52,h:.74}],["bottom","Полосой внизу",{x:.03,y:.72,w:.94,h:.25}]];
const POS_TERMINALS=["XML PROTOCOL","DOS TO WIN","RUSSIAN SIEMENS","SUPERMAG UKM","CRYSTAL UKM 323","KKM","ALOHA","MICROS XML","MICROS 9700","NCR USA","IBM LAN","EPSON","SHARP","CASIOHQT2100","WINCOR SPANISH","WINCOR BA63","POSITOUCH","VECTRON","DEBUG POS"];
const POS_RAW_LIMIT=50;
// Схема — вида узла: касса плагина с vms.pos/1 читает свои умолчания и перечни
// Чек делится только по словам начала (receiptSplit none). Поля нет в версии сервера (правило 2) — умолчание сервера: по
// словам начала и конца
function posByStart(n){return posVal(n,"receiptSplit")==="none"&&!nodeFieldOff(n,"receiptSplit")}
function posDef(n,k){return nodeProps(n)[k]?.default}
function posVal(n,k){return n[k]!==undefined?n[k]:posDef(n,k)}
// Камеры титров: список overlays; у системы без него — одна камера из cameraId (n.camera)
function posOverlays(n){return posMulti(n)&&Array.isArray(n.overlays)?n.overlays:n.camera?[{cameraId:n.camera,area:{...POS_AREA0}}]:[]}
const posCurMap=new Map();
function posCur(n){const l=posOverlays(n),c=posCurMap.get(n.id);return l.some(o=>o.cameraId===c)?c:l[0]?.cameraId||""}
// Система без overlays в схеме вида (неполный контракт): одна камера — cameraId, зоны, пресетов и списка нет
function posMulti(n){return!!nodeProps(n).overlays}
function posEdit(id,fn){
  const n=find(id)?.n;if(!n)return;
  n.overlays=fn(posOverlays(n).map(o=>({cameraId:o.cameraId,area:{x:o.area.x,y:o.area.y,w:o.area.w,h:o.area.h}})));
  setD(true);gear();
}
function overlaySetCam(id,v){
  const n=find(id)?.n;if(!n)return;
  // Система без overlays (неполный контракт): одна камера — cameraId, как раньше
  if(!posMulti(n)){if(v)n.camera=v;else delete n.camera;setD(true);gear();return}
  posEdit(id,l=>{const a=l[0]?.area||{...POS_AREA0};return v?[{cameraId:v,area:{...a}}].concat(l.slice(1).filter(o=>o.cameraId!==v)):[]});
}
function posCamAdd(id,v){
  const n=find(id)?.n;
  if(n&&!posMulti(n))return overlaySetCam(id,v);
  if(!n||!v||posOverlays(n).some(o=>o.cameraId===v))return;
  const a=posOverlays(n).find(o=>o.cameraId===posCur(n))?.area||{...POS_AREA0};
  posCurMap.set(id,v);posEdit(id,l=>l.concat({cameraId:v,area:{...a}}));
}
function posCamDel(id,c){if(!posMulti(find(id)?.n))return overlaySetCam(id,"");posEdit(id,l=>l.filter(o=>o.cameraId!==c))}
function posCamPick(id,c){posCurMap.set(id,c);gear()}
function posAreaSet(id,c,a){posEdit(id,l=>l.map(o=>o.cameraId===c?{cameraId:c,area:a}:o))}
function posPreset(id,k){const n=find(id)?.n,pr=POS_PRESETS.find(x=>x[0]===k);if(!n||!pr||!posCur(n))return;posAreaSet(id,posCur(n),{...pr[2]})}
function posAreaAll(id){
  const n=find(id)?.n;if(!n||!posCur(n))return;
  const a=posOverlays(n).find(o=>o.cameraId===posCur(n)).area;
  posEdit(id,l=>l.map(o=>({cameraId:o.cameraId,area:{...a}})));toast(i18n("Консоль задала эту зону для всех камер титров"));
}
function posAreaNum(id,k,v){
  const n=find(id)?.n,c=n&&posCur(n);if(!c)return;
  const a={...posOverlays(n).find(o=>o.cameraId===c).area},f=Math.min(100,Math.max(0,+v||0))/100;
  a[k]=f;if(k==="x")a.x=Math.min(a.x,1-a.w);if(k==="y")a.y=Math.min(a.y,1-a.h);
  if(k==="w"){a.w=Math.max(.08,Math.min(a.w,1-a.x));a.x=Math.min(a.x,1-a.w)}
  if(k==="h"){a.h=Math.max(.08,Math.min(a.h,1-a.y));a.y=Math.min(a.y,1-a.h)}
  posAreaSet(id,c,{x:+a.x.toFixed(4),y:+a.y.toFixed(4),w:+a.w.toFixed(4),h:+a.h.toFixed(4)});
}
// Зона: тянуть за рамку — сдвиг, за угол — размер. Доли кадра, как у зоны детектора; в карточку зона попадает, когда кнопку отпустили
function posAreaDown(el,e,id){
  const n=find(id)?.n,c=n&&posCur(n);if(!c||e.button!==0)return;
  e.preventDefault();
  const box=el.parentElement.getBoundingClientRect(),hd=e.target.dataset.h||"move",a0={...posOverlays(n).find(o=>o.cameraId===c).area},x0=e.clientX,y0=e.clientY;
  const MIN=.08,cl=(v,lo,hi)=>Math.min(hi,Math.max(lo,v)),r=v=>+v.toFixed(4);
  let last={...a0};
  el.classList.add("drag");
  const move=ev=>{
    const dx=(ev.clientX-x0)/box.width,dy=(ev.clientY-y0)/box.height;let{x,y,w,h}=a0;
    if(hd==="move"){x=cl(x+dx,0,1-w);y=cl(y+dy,0,1-h)}
    else{
      if(hd.includes("w")){const nx=cl(x+dx,0,x+w-MIN);w+=x-nx;x=nx}
      if(hd.includes("e"))w=cl(w+dx,MIN,1-x);
      if(hd.includes("n")){const ny=cl(y+dy,0,y+h-MIN);h+=y-ny;y=ny}
      if(hd.includes("s"))h=cl(h+dy,MIN,1-y);
    }
    last={x:r(x),y:r(y),w:r(w),h:r(h)};
    Object.assign(el.style,{left:x*100+"%",top:y*100+"%",width:w*100+"%",height:h*100+"%"});posFit();
  };
  const up=()=>{removeEventListener("mousemove",move);removeEventListener("mouseup",up);el.classList.remove("drag");posAreaSet(id,c,last)};
  addEventListener("mousemove",move);addEventListener("mouseup",up);
}
// Строки от кассы: читаются при открытии вкладки и по «Обновить»; кэш — на объект
const posRaw=new Map();
let posRawLast="";
function posRawLoad(id,force){
  let e=posRaw.get(id);
  if(e&&(e.load||!force&&(e.err||e.items)))return;
  if(!can("listUnitPosRaw"))return;
  if(!e)posRaw.set(id,e={items:null,err:false,load:false});
  e.load=true;
  API.get(`/units/${id}/pos/raw`,{limit:POS_RAW_LIMIT}).then(r=>{e.items=r.items||[];e.err=false}).catch(()=>{e.err=true}).finally(()=>{e.load=false;if(app==="hw"&&sel===id&&tab==="overlay")gear()});
}
function posRawLines(n){return(posRaw.get(n.id)?.items||[]).map(x=>x.text)}
// Чек в предпросмотре: строки от кассы → границы чека → подсветка. Совпадение — посимвольно, как на сервере
function posHas(line,w,cs){return cs?line.includes(w):line.toLowerCase().includes(w.toLowerCase())}
function posBounds(n,lines){
  const cs=posVal(n,"ignoreCase")===false,find1=(posWs,from)=>lines.findIndex((t,i)=>i>=from&&posWs.some(w=>w&&posHas(t,w,cs)));
  const start=n.receiptStartWords||[],end=n.receiptEndWords||[];
  const s=start.length?find1(start,0):-1,e=end.length&&!posByStart(n)?find1(end,Math.max(0,s)):-1;
  return{s,e};
}
function posLines(n,lines){
  const{s,e}=posBounds(n,lines);let out=lines.map((t,i)=>({t,i}));
  if(posVal(n,"billsOnly")&&s>=0)out=out.filter(l=>l.i>=s&&(e<0||l.i<=e));
  if(posVal(n,"eraseOnEnd")&&e>=0)out=out.filter(l=>l.i<=e);
  return out;
}
function posHi(n,t){
  const posWs=(n.words||[]).filter(w=>w.msg),cs=w=>!!w.caseSensitive;
  const bgOf=w=>w.bgEnabled===false?"transparent":colorFull(w.bg);
  const whole=posWs.find(w=>w.wholeLine&&posHas(t,w.msg,cs(w)));
  if(whole)return`<mark style="color:${colorFull(whole.color)};background:${bgOf(whole)}">${escHtml(t)}</mark>`;
  // Совпадения ищем в простом тексте, HTML собираем один раз: иначе следующее слово найдётся внутри разметки предыдущего.
  // При наложении побеждает слово выше в списке
  const own=new Array(t.length).fill(null);
  posWs.forEach(w=>{
    const hay=cs(w)?t:t.toLowerCase(),nd=cs(w)?w.msg:w.msg.toLowerCase();
    for(let at=hay.indexOf(nd);at>=0;at=hay.indexOf(nd,at+nd.length))
      if(own.slice(at,at+nd.length).every(x=>!x))own.fill(w,at,at+nd.length);
  });
  let out="";
  for(let i=0;i<t.length;){let j=i;while(j<t.length&&own[j]===own[i])j++;const w=own[i],seg=escHtml(t.slice(i,j));
    out+=w?`<mark style="color:${colorFull(w.color)};background:${bgOf(w)}">${seg}</mark>`:seg;i=j}
  return out;
}
function posTxtStyle(n){
  const a=(100-(+posVal(n,"overlayBgTransparency")||0))/100,hex=colorFull(posVal(n,"overlayBg")),rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)).join(",");
  const st=posVal(n,"overlayFontStyle")||[],dec=[st.includes("underline")?"underline":"",st.includes("strikeout")?"line-through":""].filter(Boolean).join(" ");
  return`font-family:'${String(posVal(n,"overlayFont")||"").replace(/['"\\<>;{}]/g,"")}',monospace;font-size:calc(${posFontHeight(n)} * 45cqw);font-weight:${st.includes("bold")?700:400};font-style:${st.includes("italic")?"italic":"normal"};text-decoration:${dec||"none"};color:${colorFull(posVal(n,"overlayColor"))};background:rgba(${rgb},${a})`;
}
function posFit(){
  const t=document.querySelector("#main [data-pos-txt]"),note=document.querySelector("#main [data-pos-fit]");if(!t||!note)return;
  const over=t.scrollHeight>t.clientHeight+1||t.scrollWidth>t.clientWidth+1;
  note.hidden=!over;t.parentElement.classList.toggle("over",over);
}
// Кадр с зоной: зона одна на камеру, на кадре — только зона выбранной камеры
function posFrameHtml(n){
  const cur=posCur(n),cam=cur?find(cur)?.n:null;
  if(!cur)return`<div class="vid pos-vid"><span class="sub">${i18n("Добавить камеру, на которой оператор увидит титры")}</span></div>`;
  if(!cam)return`<div class="vid pos-vid"><span class="sub">${i18n("Кадр этой камеры недоступен")}</span></div>`;
  const a=posOverlays(n).find(o=>o.cameraId===cur).area;
  const lines=posLines(n,posRawLines(n));
  const area=`<div class="pos-area" data-pos-area style="left:${a.x*100}%;top:${a.y*100}%;width:${a.w*100}%;height:${a.h*100}%${posMulti(n)?"":";cursor:default"}" ${posMulti(n)?onEv("mousedown",["posAreaDown",onEv.el,onEv.event,`${n.id}`]):""}>
    <div class="pos-txt" data-pos-txt style="${posTxtStyle(n)}">${lines.map(l=>`<div>${posHi(n,l.t)||"&nbsp;"}</div>`).join("")}</div>
    ${posMulti(n)?["nw","ne","sw","se"].map(h=>`<i class="pos-h pos-h-${h}" data-h="${h}"></i>`).join(""):""}</div>`;
  setTimeout(posFit,0);
  return liveFrameHtml(cam,`<div class="pos-layer">${area}<div class="pos-fit" data-pos-fit role="status" hidden>${i18n("Строки чека не помещаются в зону. Увеличить зону или уменьшить шрифт.")}</div></div>`).replace('class="vid live-frame"','class="vid live-frame pos-vid"');
}
function posCamsHtml(n){
  const list=posOverlays(n),cur=posCur(n),free=list.length<(posMulti(n)?16:1)?overlayCameras(n).filter(c=>!list.some(o=>o.cameraId===c.id)):[];
  return`<div class="pos-cams"${pfa(n,posMulti(n)?"overlays":"cameraId")}>${list.map(o=>{const c=o.cameraId,cn=find(c)?.n;return`<span class="pos-cam${c===cur?" on":""}"><button type="button" class="pos-cam-b" ${onEv("click",["posCamPick",`${n.id}`,c])}>${escHtml(cn?locName(cn):c)}</button><button type="button" class="pos-cam-x" aria-label="${i18n("Убрать камеру")}" data-tip="${i18n("Убрать камеру")}" ${onEv("click",["posCamDel",`${n.id}`,c])}>×</button></span>`}).join("")}
    ${free.length?`<select class="pos-cam-add" aria-label="${i18n("Добавить камеру")}" ${onEv("change",["posCamAdd",`${n.id}`,onEv.value])}><option value="">${i18n("+ Камера")}</option>${free.map(c=>`<option value="${escHtml(c.id)}">${escHtml(locName(c))}</option>`).join("")}</select>`:""}</div>`;
}
function posPreviewCard(n){
  const cur=posCur(n),a=cur&&posMulti(n)?posOverlays(n).find(o=>o.cameraId===cur).area:null,pc=v=>Math.round(v*100);
  const nums=a?`<div class="pos-nums">${[["x","Слева"],["y","Сверху"],["w","Ширина"],["h","Высота"]].map(([k,l])=>`<label>${i18n(l)}, %<input type="number" min="0" max="100" value="${pc(a[k])}" ${onEv("change",["posAreaNum",`${n.id}`,k,onEv.value])}></label>`).join("")}</div>`:"";
  return card("Титры на камере",`${posCamsHtml(n)}
    ${posFrameHtml(n)}
    ${a?`<p class="sub">${i18n("Перетащить зону на кадре. Чтобы изменить размер, тянуть за угол.")}</p>
    <div class="pos-presets">${POS_PRESETS.map(([k,l])=>`<button type="button" class="btn s" ${onEv("click",["posPreset",`${n.id}`,k])}>${i18n(l)}</button>`).join("")}${posOverlays(n).length>1?`<button type="button" class="btn s" ${onEv("click",["posAreaAll",`${n.id}`])}>${i18n("Эту зону — всем камерам")}</button>`:""}</div>${nums}`:""}
    <p class="sub">${i18n("В зоне показан пример. Консоль берёт последние строки от кассы и ваши настройки. Оператор видит титры поверх живого видео и архива. Консоль не добавляет текст в само видео.")}</p>`);
}
// Поле карточки: значение — свойство объекта, пустое снимает его (сервер вернёт умолчание). Число — по типу поля в схеме вида
function posSet(id,k,v){
  const n=find(id)?.n;if(!n)return;
  const t=nodeProps(n)[k]?.type;
  if(v===""||v==null||(t==="integer"||t==="number")&&Number.isNaN(Number(v)))delete n[k];
  else n[k]=t==="integer"||t==="number"?Number(v):v;
  if(k==="protocol")posProto(n);
  setD(true);gear();
}
// Поля RS-232 и UDP живут только у своего протокола: сервер без них отказал бы, с чужими
function posProto(n){
  const p=posVal(n,"protocol");
  if(p==="rs232"){if(n.comPort===undefined)n.comPort="COM1";if(n.baudRate===undefined)n.baudRate=posDef(n,"baudRate")||9600}
  else{delete n.comPort;delete n.baudRate;delete n.parity}
  if(p!=="udp")delete n.udpMaxPacket;
}
function posTog(id,k){const n=find(id)?.n;if(!n)return;n[k]=!posVal(n,k);setD(true);gear()}
// Поля кассы по ключу k: метка правила 2 версии профиля (pfa) — у всех полей posChk, posSel и posNum сразу
function posChk(id,n,k,label,hint=""){return`<label class="chk pos-chk"${pfa(n,k)}><input type="checkbox" ${posVal(n,k)?"checked":""} ${onEv("change",["posTog",`${id}`,k])}> ${i18n(label)}${hint?`<span class="sub">${i18n(hint)}</span>`:""}</label>`}
function posSel(id,k,label,opts,cur){
  return`<div${pfa(find(id)?.n,k)}><label>${i18n(label)}</label><select ${onEv("change",["posSet",`${id}`,k,onEv.value])}>${opts.map(o=>{const[v,t]=Array.isArray(o)?o:[o,o];return`<option value="${escHtml(v)}" ${String(v)===String(cur)?"selected":""}>${escHtml(i18n(t))}</option>`}).join("")}</select></div>`;
}
function posNum(id,n,k,label){
  const p=nodeProps(n)[k]||{},v=posVal(n,k);
  return`<div${pfa(n,k)}><label>${i18n(label)}</label><input type="number" value="${escHtml(v??"")}" ${p.minimum!=null?`min="${p.minimum}"`:""} ${p.maximum!=null?`max="${p.maximum}"`:""} ${onEv("change",["posSet",`${id}`,k,onEv.value])}></div>`;
}
// Высота текста титров — доля высоты кадра (overlayFontHeight, vms.pos/1 1.5); поле не задано — по размеру в пунктах (строка = 1,25 высоты шрифта)
function posFontHeight(n){const h=posVal(n,"overlayFontHeight");return h!=null&&h!==""?+h:+((+posVal(n,"overlayFontSize")||12)*1.667/360).toFixed(3)}
function posStyleHtml(n){
  const cur=posVal(n,"overlayFontStyle")||[],en=nodeProps(n).overlayFontStyle?.items?.enum||POS_STYLES.map(x=>x[0]);
  return`<div class="pos-sty-w"${pfa(n,"overlayFontStyle")}><label>${i18n("Начертание")}</label><div class="pos-sty" role="group" aria-label="${i18n("Начертание")}">${POS_STYLES.filter(x=>en.includes(x[0])).map(([v,l,t])=>`<button type="button" class="btn s pos-sty-${v}${cur.includes(v)?" on":""}" aria-pressed="${cur.includes(v)}" aria-label="${i18n(t)}" data-tip="${i18n(t)}" ${onEv("click",["posStyleTog",`${n.id}`,v])}>${i18n(l)}</button>`).join("")}</div></div>`;
}
function posStyleTog(id,v){
  const n=find(id)?.n;if(!n)return;
  const en=nodeProps(n).overlayFontStyle?.items?.enum||POS_STYLES.map(x=>x[0]),cur=posVal(n,"overlayFontStyle")||[],
    list=en.filter(x=>x===v?!cur.includes(v):cur.includes(x));
  // Пустой список — «обычное»: у объекта без свойства правка не оставляет пустой список
  if(!list.length&&cardDraft?.snap?.overlayFontStyle===undefined)delete n.overlayFontStyle;else n.overlayFontStyle=list;
  setD(true);gear();
}
function posHeightHtml(n){
  const p=nodeProps(n).overlayFontHeight||{},lo=Math.round((p.minimum??.02)*100),hi=Math.round((p.maximum??.5)*100);
  return`<div${pfa(n,"overlayFontHeight")}><label>${i18n("Высота текста, % кадра")}</label><input type="number" min="${lo}" max="${hi}" step="1" value="${Math.round(posFontHeight(n)*100)}" ${onEv("change",["posHeightSet",`${n.id}`,onEv.value])}></div>`;
}
function posHeightSet(id,v){
  const n=find(id)?.n;if(!n)return;
  const p=nodeProps(n).overlayFontHeight||{},x=Number(v)/100;
  if(v===""||Number.isNaN(x))delete n.overlayFontHeight;else n.overlayFontHeight=+Math.min(p.maximum??.5,Math.max(p.minimum??.02,x)).toFixed(3);
  setD(true);gear();
}
function posLookCard(n){
  const font=posVal(n,"overlayFont"),fonts=fontOpts(n,font),clear=posVal(n,"overlayBgTransparency"),byHeight=!!nodeProps(n).overlayFontHeight;
  return card("Вид титров",`<div class="g">${posSel(n.id,"overlayFont","Шрифт",fonts,font)}${byHeight?posHeightHtml(n):posNum(n.id,n,"overlayFontSize","Размер, пт")}${posStyleHtml(n)}
    <div${pfa(n,"overlayColor")}><label>${i18n("Цвет текста")}</label><input type="color" value="${escHtml(colorFull(posVal(n,"overlayColor")))}" ${onEv("change",["posSet",`${n.id}`,"overlayColor",onEv.value])}></div>
    <div${pfa(n,"overlayBg")}><label>${i18n("Цвет фона")}</label><input type="color" value="${escHtml(colorFull(posVal(n,"overlayBg")))}" ${onEv("change",["posSet",`${n.id}`,"overlayBg",onEv.value])}></div>
    <div class="pos-range"${pfa(n,"overlayBgTransparency")}><label>${i18n("Прозрачность фона")}: ${escHtml(clear)} %</label><input type="range" min="0" max="100" step="5" value="${escHtml(clear)}" ${onEv("input",["posClear",`${n.id}`,onEv.el])} ${onEv("change",["posSet",`${n.id}`,"overlayBgTransparency",onEv.value])}></div></div>`);
}
function posClear(id,el){
  const n=find(id)?.n;if(!n)return;
  const keep=n.overlayBgTransparency;n.overlayBgTransparency=Number(el.value);
  const t=document.querySelector("#main [data-pos-txt]");if(t)t.setAttribute("style",posTxtStyle(n));
  n.overlayBgTransparency=keep;
  const l=el.previousElementSibling;if(l)l.textContent=`${i18n("Прозрачность фона")}: ${el.value} %`;
}
function posListHtml(n,k,ph,off=false){
  return`<div class="pos-list${off?" is-off":""}" ${off?`aria-disabled="true"`:""}>${(n[k]||[]).map((w,i)=>`<span class="chip on">${escHtml(w)}${off?"":`<button type="button" class="pos-chip-x" aria-label="${i18n("Убрать")}" ${onEv("click",["posListDel",`${n.id}`,k,i])}>×</button>`}</span>`).join("")}
    <input class="pos-list-in" placeholder="${i18n(off?"Не нужны":ph)}" ${off?"disabled":""} ${onEv("keydown",["posListKey",onEv.event,`${n.id}`,k,onEv.el])} ${onEv("change",["posListAdd",`${n.id}`,k,onEv.value,false])}></div>`;
}
function posListKey(e,id,k,el){if(e.key!=="Enter")return;e.preventDefault();posListAdd(id,k,el.value)}
function posListAdd(id,k,v,focus=true){
  const n=find(id)?.n;v=String(v||"").trim();if(!n||!v)return;
  const l=n[k]||[];
  if(!l.includes(v)&&l.length>=32)toast(i18n("В списке уже 32 слова. Удалить слово из списка, чтобы добавить новое."));
  else if(!l.includes(v)){n[k]=l.concat(v);setD(true)}
  gear();if(focus)setTimeout(()=>document.querySelector(`#main [data-pos-list="${k}"] .pos-list-in`)?.focus(),0);
}
function posListDel(id,k,i){const n=find(id)?.n;if(!n)return;const l=(n[k]||[]).filter((w,j)=>j!==i);if(l.length)n[k]=l;else delete n[k];setD(true);gear()}
function posBillCard(n){
  const lines=posRawLines(n),{s,e}=posBounds(n,lines),start=n.receiptStartWords||[],end=n.receiptEndWords||[];
  const byStart=posByStart(n);
  const warn=byStart&&!start.length?`<div class="nt">${i18n("Нет слов начала чека. Без них сервер не делит строки на чеки, и поиск по чекам в архиве не работает.")}</div>`
    :!start.length||!end.length&&!byStart?`<div class="nt">${i18n("Нет слов начала или конца чека. Без них сервер не делит строки на чеки, и поиск по чекам в архиве не работает.")}</div>`
    :!lines.length?""
    :s<0?`<div class="nt">${i18n("В последних строках от кассы нет слова начала чека. Проверить написание: сервер сравнивает слова посимвольно.")}</div>`
    :e<0&&!byStart?`<div class="nt">${i18n("В последних строках от кассы нет слова конца чека. Проверить написание: сервер сравнивает слова посимвольно.")}</div>`
    :`<p class="sub pos-ok">${i18n("Пример: консоль взяла строки {from}–{to} из {total} как чек.").replace("{from}",s+1).replace("{to}",e<0?lines.length:e+1).replace("{total}",lines.length)}</p>`;
  return card("Чек",`<div class="pos-wide">${posSel(n.id,"receiptSplit","Как делить строки на чеки",[["skip","По словам начала и конца"],["none","Только по словам начала"]],posVal(n,"receiptSplit"))}</div>
    <div class="pos-two"><div data-pos-list="receiptStartWords"${pfa(n,"receiptStartWords")}><label class="sub">${i18n("Слова начала чека")}</label>${posListHtml(n,"receiptStartWords","Слово и Enter")}</div>
      <div data-pos-list="receiptEndWords"${pfa(n,"receiptEndWords")}><label class="sub">${i18n("Слова конца чека")}</label>${posListHtml(n,"receiptEndWords","Слово и Enter",byStart)}</div></div>
    ${byStart?`<p class="sub">${i18n("Новый чек начинается со слова начала. Слова конца сервер не проверяет.")}</p>`:""}
    ${warn}
    <div class="pos-chks">${posChk(n.id,n,"ignoreCase","Не учитывать регистр слов начала и конца")}
      ${posChk(n.id,n,"billsOnly","Показывать только строки чека","Строки между словами начала и конца")}
      ${posChk(n.id,n,"eraseOnEnd","Убирать строки после конца чека")}</div>`);
}
function posShowCard(n){
  return card("Показ чека",`<div class="g">${pfw(n,"overlayDelayMs",fld("Задержка, мс","","number"))}</div>${pfw(n,"overlayDurationSec",posDurHtml())}`);
}
function posWordsCard(n){
  const posWs=n.words||[];
  return card("Подсветка слов",`<table class="ca-tbl pos-wtbl"><colgroup><col><col style="width:46px"><col style="width:74px"><col style="width:38px"></colgroup>
    <thead><tr><th>${i18n("Слово")}</th><th>${i18n("Цвет")}</th><th>${i18n("Фон")}</th><th></th></tr></thead><tbody>
    ${posWs.map((w,i)=>{const bg=w.bgEnabled!==false;return`<tr data-word="${i}"><td><input value="${escHtml(w.msg)}" aria-label="${i18n("Слово")}" ${onEv("change",["wordSet",`${n.id}`,i,"msg",onEv.value])}>
        <div class="pos-wopt"><label class="chk" data-tip="${i18n("Различать заглавные и строчные буквы")}"><input type="checkbox" ${w.caseSensitive?"checked":""} ${onEv("change",["wordFlag",`${n.id}`,i,"caseSensitive"])}> ${i18n("С учётом регистра")}</label>
        <label class="chk" data-tip="${i18n("Выделить цветом всю строку чека, в которой есть слово")}"><input type="checkbox" ${w.wholeLine?"checked":""} ${onEv("change",["wordFlag",`${n.id}`,i,"wholeLine"])}> ${i18n("Вся строка")}</label></div></td>
      <td><input type="color" class="pos-sw" value="${escHtml(colorFull(w.color))}" aria-label="${i18n("Цвет текста")}" data-tip="${i18n("Выбрать цвет текста")}" ${onEv("change",["wordSet",`${n.id}`,i,"color",onEv.value])}></td>
      <td><div class="pos-bgw"><input type="checkbox" ${bg?"checked":""} aria-label="${i18n("Менять фон")}" data-tip="${i18n("Менять фон")}" ${onEv("change",["wordFlag",`${n.id}`,i,"bgEnabled"])}><input type="color" class="pos-sw" value="${escHtml(colorFull(w.bg))}" aria-label="${i18n("Цвет фона")}" data-tip="${i18n("Выбрать цвет фона")}" ${bg?"":"disabled"} ${onEv("change",["wordSet",`${n.id}`,i,"bg",onEv.value])}></div></td>
      <td class="ca-x"><button type="button" class="btn s pos-x" aria-label="${i18n("Убрать")}" data-tip="${i18n("Убрать")}" ${onEv("click",["wordDel",`${n.id}`,i])}>×</button></td></tr>`}).join("")}</tbody></table>
    <div class="ca-foot"><button class="btn s" ${onEv("click",["wordAdd",`${n.id}`])}>${lu("plus")}${i18n("Слово")}</button></div>
    <p class="sub">${i18n("Оператор видит слово в титрах этим цветом.")}<br>${i18n("«С учётом регистра»: слово «Отмена» не совпадает с «ОТМЕНА». Без флажка совпадает.")}<br>${i18n("«Вся строка»: консоль выделяет цветом всю строку чека, а не только слово.")}</p>`);
}
function wordFlag(id,i,k){wordsEdit(id,l=>{if(l[i])l[i][k]=k==="bgEnabled"?l[i][k]===false:!l[i][k];return l})}
// Строки от кассы: первая настройка — по живым данным. Выделить слово в строке и нажать кнопку; без выделения — вся строка
let posPick=null;
function posRawSel(el){const ln=el.closest("[data-raw]"),sel=getSelection(),t=String(sel||"").trim();posPick=ln&&t&&ln.contains(sel.anchorNode)?{i:+ln.dataset.raw,t}:null}
function posRawUse(id,i,k){
  const n=find(id)?.n;if(!n)return;
  const t=posPick&&posPick.i===i?posPick.t:posRawLines(n)[i]?.trim();posPick=null;
  if(!t)return;
  if(k!=="word"&&t.length>128){toast(i18n("Слово начала или конца чека длиннее 128 символов. Выделить в строке одно слово."));return}
  if(k==="word"){
    if((n.words||[]).some(w=>w.msg===t)){toast(`${i18n("Слово уже есть в списке")}: «${t}»`);return}
    wordsEdit(id,l=>l.concat({msg:t,color:"#ff4444",bg:"#000000"}));toast(`${i18n("Консоль добавила слово в подсветку")}: «${t}»`);return;
  }
  const key=k==="start"?"receiptStartWords":"receiptEndWords";
  if(k==="end"&&posByStart(n))return;
  if((n[key]||[]).includes(t)){toast(`${i18n("Слово уже есть в списке")}: «${t}»`);return}
  if((n[key]||[]).length>=32){toast(i18n("В списке уже 32 слова. Удалить слово из списка, чтобы добавить новое."));return}
  n[key]=(n[key]||[]).concat(t);setD(true);gear();toast(`${i18n(k==="start"?"Консоль добавила слово начала чека":"Консоль добавила слово конца чека")}: «${t}»`);
}
function posRawCard(n){
  if(!can("listUnitPosRaw"))return"";
  const e=posRaw.get(n.id)||{},items=e.items||[],lines=items.map(x=>x.text),{s,e:end}=posBounds(n,lines);
  const refresh=`<button type="button" class="btn s" ${e.load?"disabled":""} ${onEv("click",["posRawLoad",`${n.id}`,true])}>${i18n("Обновить")}</button>`;
  const head=e.err?i18n("Консоль не смогла прочитать строки от кассы.")
    :!e.items?i18n("Консоль читает строки от кассы…")
    :items.length?`${i18n("Последняя строка пришла в")} ${clockText(items[items.length-1].at,true)}.`
    :i18n("Строк от кассы пока нет. Проверить адрес, порт и протокол на вкладке «Подключение».");
  return card("Строки от кассы",`<p class="sub" data-pos-raw-head role="status">${head} ${refresh}</p>
    <div class="pos-raw">${items.map((x,i)=>`<div class="pos-raw-ln${i===s?" is-s":""}${i===end?" is-e":""}" data-raw="${i}"><time>${clockText(x.at,true)}</time><span class="pos-raw-t">${escHtml(x.text)}</span>
      <span class="pos-raw-acts">${[["start","Начало чека"],...(posByStart(n)?[]:[["end","Конец чека"]]),["word","Подсветить"]].map(([k,l])=>`<button type="button" class="btn s" ${onEv("mousedown",onEv.prevent,["posRawSel",onEv.el])} ${onEv("click",["posRawUse",`${n.id}`,i,k])}>${i18n(l)}</button>`).join("")}</span></div>`).join("")}</div>
    <p class="sub">${i18n("Выделить слово в строке и нажать кнопку. Без выделения кнопка берёт строку целиком. Так слово совпадёт с тем, что передаёт касса, вплоть до символа.")}</p>`);
}
// Левая колонка (кадр) прилипает к верху и не выше видимой области прокрутки: иначе её низ виден только в конце правой
// колонки. Высота области меняется со строкой плана и окном — её ловит ResizeObserver
let posColRO=null;
function posColFit(){
  const sc=document.querySelector("#main .sc");if(!sc||!sc.querySelector(".pos-l"))return;
  const set=()=>{const cs=getComputedStyle(sc);document.documentElement.style.setProperty("--pos-sc-h",sc.clientHeight-parseFloat(cs.paddingTop)-parseFloat(cs.paddingBottom)+"px")};set();
  posColRO?.disconnect();posColRO=new ResizeObserver(set);posColRO.observe(sc);
}
function posTitlesHtml(n){
  setTimeout(posColFit,0);
  // Другой источник, чем в прошлый раз: строки читаются заново, у того же — берутся из кэша, обновляет «Обновить»
  posRawLoad(n.id,posRawLast!==n.id);posRawLast=n.id;
  return`<div class="pos-grid"><div class="pos-l">${posPreviewCard(n)}</div><div class="pos-r">${posLookCard(n)}${posBillCard(n)}${posShowCard(n)}${pfw(n,"words",posWordsCard(n))}${posRawCard(n)}</div></div>`;
}
// Подключение: драйвер, приём данных, кодировка; разбор — в «Дополнительно». Поля POSLegacy — только у него
function posDriverSet(el){cardFld(el);gear()}
const posAdvOpen=new Set();
function posAdvTog(id,el){if(el.parentElement.open)posAdvOpen.delete(id);else posAdvOpen.add(id)}
function posConnHtml(n){
  const drv=cardFldVal("Производитель",cardFldOrig("Производитель",n.vendor))||"PosXml",legacy=drv==="POSLegacy",proto=posVal(n,"protocol")||"tcp";
  const drvSel=`<div><label>${i18n("Драйвер")}</label><select data-df="Производитель" data-orig="${escHtml(cardFldOrig("Производитель",n.vendor)||"")}" ${onEv("change",["posDriverSet",onEv.el])}>${(posDrivers().includes(drv)?posDrivers():[drv,...posDrivers()]).map(d=>`<option value="${escHtml(d)}" ${d===drv?"selected":""}>${escHtml(d)}${d==="PosXml"?` · ${i18n("рекомендуем")}`:""}</option>`).join("")}</select></div>`;
  const com=proto==="rs232"?`${posSel(n.id,"comPort","COM-порт",[...new Set([n.comPort||"COM1","COM1","COM2","COM3","COM4"])],n.comPort||"COM1")}${posSel(n.id,"baudRate","Скорость, бит/с",nodeProps(n).baudRate?.enum||[9600],posVal(n,"baudRate"))}${posSel(n.id,"parity","Чётность",["none","even","odd"].map(k=>[k,POS_ENUM_RU.parity[k]]),posVal(n,"parity"))}`:"";
  const udp=proto==="udp"?posNum(n.id,n,"udpMaxPacket","Наибольший пакет, байт"):"";
  const enc=posSel(n.id,"encoding","Кодировка",["auto","dos2win","utf8"].map(k=>[k,POS_ENUM_RU.encoding[k]]),posVal(n,"encoding"));
  const terms=n.terminalType&&!POS_TERMINALS.includes(n.terminalType)?[n.terminalType,...POS_TERMINALS]:POS_TERMINALS;
  return card("Подключение",`${bdg(n)}${enabledToggleHtml(n)}<div class="g pos-g" style="margin-top:10px">${fld("Имя",n.name)}${pfw(n,"vendor",drvSel)}${pfw(n,"model",fld("Модель",n.model))}
      ${proto==="rs232"?"":pfw(n,"ip",fld("Адрес кассы или сервера",n.ip))}${proto==="rs232"?"":pfw(n,"port",fld("Порт",n.port,"number"))}${pfw(n,"serverId",sourceServerHtml(n))}${fldRo("MAC",n.mac||"—")}</div>
      <p class="sub">${i18n("Получает события от внешних систем (POS, кассы). Источник работает на одном сервере. Если сервер не работает, источник не переходит на другой сервер. Адрес — адрес сервера или имя кассы, не 0.0.0.0.")}</p>
      ${drv==="PosXml"||nodeFieldOff(n,"vendor")?"":`<div class="nt">${i18n("Без PosXml источник не работает на сервере с Linux, а отчёты по чекам недоступны.")}</div>`}`)
    +card("Приём данных",`<div class="g pos-g">${posSel(n.id,"protocol","Протокол",["tcp","udp","rs232"].map(k=>[k,POS_ENUM_RU.protocol[k]]),proto)}${com}${udp}${enc}</div>
      <details class="pos-adv"${posAdvOpen.has(n.id)?" open":""}><summary ${onEv("click",["posAdvTog",`${n.id}`,onEv.el])}>${i18n("Дополнительно: разбор данных")}</summary>
        <div class="g pos-g" style="margin-top:8px">
          ${legacy?posSel(n.id,"terminalType","Тип терминала",[["","Нет"],...terms.map(t=>[t,t])],n.terminalType||""):""}
          <div${pfa(n,"parserFile")}><label>${i18n("Файл парсера")}</label><div class="gb-in"><input data-sp="pos:${escHtml(n.id)}:parserFile" value="${escHtml(n.parserFile||"")}" placeholder="pos_kassa.prl" ${onEv("change",["posSet",`${n.id}`,"parserFile",onEv.value])}>${spBtn({mode:"file",sid:String(srv(n.id)?.id||""),type:"parser",val:n.parserFile||""})}</div></div>
          ${posSel(n.id,"processing","Обработка строк",["line","event","json"].map(k=>[k,POS_ENUM_RU.processing[k]]),posVal(n,"processing"))}
          ${posNum(n.id,n,"timeoutMs","Таймаут, мс")}
          ${posNum(n.id,n,"timeOffsetMs","Сдвиг времени, мс")}
        </div>
        ${legacy?`<div class="pos-chks">${posChk(n.id,n,"retalix","Касса Retalix")}</div>`:""}
        <p class="sub">${i18n("Парсер нужен, когда касса передаёт данные в своём формате. Файл .txt — парсер XML, файл .prl — парсер POS. Сдвиг времени нужен, когда титры отстают от видео или опережают его.")}</p>
      </details>`)
    +deviceFoldersCardHtml(n);
}
// Длительность: 0 — отдельный вариант, а не число. Одно поле с data-df — число секунд; «Держать до следующей строки» пишет в него 0.
// Пустое значение — тоже «держать» (описание overlayDurationSec): клиент просмотра (liveTitle) без длительности не убирает титры
function posDurHtml(){
  const orig=cardFldOrig("Длительность, с",""),d=String(cardFldVal("Длительность, с",orig)??""),zero=d==="0"||d===""||d==="null",sec=zero?(+orig>0?String(orig):"10"):d;
  return`<div class="pos-dur"><label class="sub">${i18n("Когда убирать чек с экрана оператора")}</label>
    <label class="pos-opt"><input type="radio" name="posdur" ${zero?"":"checked"} ${onEv("change",["posDurMode",onEv.el,"sec"])}><span>${i18n("Через")}</span><input type="number" min="1" class="pos-dur-n" aria-label="${i18n("Длительность, с")}" value="${escHtml(sec)}" ${zero?"disabled":""} data-df="Длительность, с" data-orig="${escHtml(orig??"")}" ${onEv("input",["cardFld",onEv.el])} ${onEv("change",["posDurSet",onEv.el])}><span>${i18n("с после последней строки")}</span></label>
    <label class="pos-opt"><input type="radio" name="posdur" ${zero?"checked":""} ${onEv("change",["posDurMode",onEv.el,"hold"])}><span>${i18n("Держать до следующей строки")}</span></label>
    <p class="sub pos-opt-hint">${i18n("Чек остаётся на экране, пока касса не пришлёт новую строку. Если касса молчала больше 10 секунд, новая строка начинает экран заново.")}</p></div>`;
}
function posDurSet(el){cardFld(el);gear()}
function posDurMode(el,m){const f=el.closest(".pos-dur")?.querySelector(".pos-dur-n");if(!f)return;cardFld({dataset:f.dataset,value:m==="hold"?"0":(f.value||"10")});gear()}
function wordsEdit(id,fn){const n=find(id)?.n;if(!n)return;n.words=fn((n.words||[]).map(w=>({...w})));setD(true);gear()}
function wordSet(id,i,k,v){wordsEdit(id,l=>{if(l[i])l[i][k]=k==="msg"?String(v).trim():v;return l})}
function wordAdd(id){wordsEdit(id,l=>l.concat({msg:`${i18n("Слово")} ${l.length+1}`,color:"#ff4444",bg:"#000000"}))}
function wordDel(id,i){wordsEdit(id,l=>l.filter((w,j)=>j!==i))}
// ── Карточка POS-устройства (vms.pos/1): вкладки и тело вкладок ──
// Вкладки источника событий: «Подключение» и «Титры»
function posTabs(n){return[["gen","Подключение"],["overlay","Титры"]];}
// Тело вкладок источника событий в formBase (ключ base): «Титры» и «Подключение»
function posFormBase(n){
  if(tab==="overlay")return posTitlesHtml(n);
  return posConnHtml(n)
}
// ── Регистрация карточки (cardRegister, js/data-kinds.js) ──
cardRegister("vms.pos/1",{screen:"eventsrc",tabs:posTabs,base:posFormBase});
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({posAdvTog,posAreaAll,posAreaDown,posAreaNum,posCamAdd,posCamDel,posCamPick,posClear,posDriverSet,posDurMode,
  posDurSet,posHeightSet,posListAdd,posListDel,posListKey,posPreset,posRawLoad,posRawSel,posRawUse,posSet,posStyleTog,
  posTog,sourceSetServer,wordAdd,wordDel,wordFlag,wordSet});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,i18n,locName,lu,onEv,onReg,sel,tab} from "../js/boot.js";
import {API,can,cardRegister,handCam,nodeProps} from "../js/data-kinds.js";
import {nodeFieldOff,pfa,pfw} from "../js/schema-forms.js";
import {clockText,nodeDomainId} from "../js/system-model.js";
import {cam,find,srv,walkAll} from "../js/automation-server.js";
import {cardDraft,cardFld,cardFldOrig,cardFldVal} from "../js/drafts.js";
import {allocatedServers,enabledToggleHtml} from "../js/net-poll.js";
import {escHtml,setD,toast} from "../js/nav-toasts.js";
import {fld,fldRo} from "../js/tree.js";
import {bdg,card} from "../js/export-template.js";
import {gear} from "../js/card-tabs.js";
import {deviceFoldersCardHtml} from "../js/devices.js";
import {liveFrameHtml} from "../js/video.js";
import {colorFull,fontOpts} from "../js/camera-frame.js";
import {POS_ENUM_RU,POS_STYLES,posDrivers} from "../js/server-props.js";
import {spBtn} from "../js/storage.js";
export {overlayCameras,overlaySetCam,POS_AREA0,POS_PRESETS,POS_RAW_LIMIT,POS_TERMINALS,posAdvOpen,posAdvTog,
  posAreaAll,posAreaDown,posAreaNum,posAreaSet,posBillCard,posBounds,posByStart,posCamAdd,posCamDel,posCamPick,
  posCamsHtml,posChk,posClear,posColFit,posColRO,posConnHtml,posCur,posCurMap,posDef,posDriverSet,posDurHtml,
  posDurMode,posDurSet,posEdit,posFit,posFontHeight,posFormBase,posFrameHtml,posHas,posHeightHtml,posHeightSet,posHi,
  posLines,posListAdd,posListDel,posListHtml,posListKey,posLookCard,posMulti,posNum,posOverlays,posPick,posPreset,
  posPreviewCard,posProto,posRaw,posRawCard,posRawLast,posRawLines,posRawLoad,posRawSel,posRawUse,posSel,posSet,
  posShowCard,posStyleHtml,posStyleTog,posTabs,posTitlesHtml,posTog,posTxtStyle,posVal,posWordsCard,sourceServerHtml,
  sourceSetServer,wordAdd,wordDel,wordFlag,wordsEdit,wordSet};
