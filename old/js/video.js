// ── Живое видео ───────────────────────────────────────────────────────────
// Один клиент на страницу и одна камера: закладка «Просмотр», вкладки «Видео» и «PTZ», «Зона» детектора, область титров.
// POST /devices/{id}/live даёт дверь и токен, офер WHEP идёт прямо на шлюз; порядок повторов и отбоя — V/08.3 Н1.2.
// Разметка рамки постоянна, состояние пишет liveShow, поэтому смена слов не перерисовывает карточку.
// Элемент видео один и живёт вне разметки: перерисовка карточки его не убивает, liveSync возвращает его в рамку.
const LIVE_RETRY_MS=1500,LIVE_OFFERS=21,LIVE_ICE_WAIT=5000,LIVE_TOKEN_MARGIN=5000;
let lv=null,liveEl=null;
function liveNew(id){return{id,gen:0,net:"local",stream:"",state:"idle",words:"",retry:0,pc:null,sess:null,door:null,lost:null,wait:null,gateway:"",stub:false,move:null,open:"",auto:false}}
function liveBox(){return document.querySelector("#bmodal.open [data-live]")||document.querySelector("#main [data-live]")}
function liveVideoEl(){
  if(!liveEl){liveEl=document.createElement("video");liveEl.className="live-video";liveEl.playsInline=true;liveEl.autoplay=true;liveEl.hidden=true;liveEl.addEventListener("loadeddata",()=>cardFns("frame.sync").forEach(f=>f()))}
  return liveEl;
}
// Звук — дорожка того же потока; браузер отказал в автозапуске со звуком — без звука, зритель включит сам (V/08.3 п. 8)
function livePlay(){
  const v=liveEl;if(!v?.srcObject&&!v?.hasAttribute("src"))return;
  const view=!!v.closest?.("[data-live-view]");
  v.controls=false;v.muted=!view||vwMuted;
  if(view&&lv?.pbPaused)return;
  // Стоп-кадр (CX3) на шаге «Зоны» мастера — видео, которое пришло позже, тоже стоит
  if(v.closest?.(".lf-wrap.frz")){v.pause();return}
  v.play().catch(()=>{if(lv&&!v.muted){v.muted=true;v.play().catch(()=>{})}});
}
// После каждой отрисовки: ушли с рамки или на другую камеру — соединение закрыто; та же камера — видео в новой рамке
function liveSync(){
  const box=liveBox(),id=box?.dataset.live||null;
  if(lv&&lv.id!==id)liveClose();
  if(!id)return;
  if(!lv)lv=liveNew(id);
  // Вкладка «Видео» начинает с основного потока, а не с потока «под размер окна»
  if(box.closest(".cv")&&!lv.stream)lv.stream=camStreams(find(id)?.n)[0]?.id||"";
  const v=liveVideoEl();
  if(v.parentNode!==box){box.insertBefore(v,box.querySelector(".zone-svg,.live-titles,.live-note"));livePlay()}
  if(box.dataset.liveAuto&&!lv.auto){lv.auto=true;if(lv.state==="idle"&&liveCanStart(find(id)?.n))liveStart()}
  if(box.dataset.liveView)viewOpen(lv);
  liveShow();
}
function liveCanStart(n){return!!n&&n.online!==false&&can("startUnitLive")&&hwVer.has(n.id)}
const LIVE_STUB_NOTE="Тестовая картинка. На стенде нет настоящего видео";
function liveWordsOf(v,n){
  if(n?.online===false)return i18n("Камера без связи");
  if(!can("startUnitLive"))return i18n("Живое видео недоступно");
  const via=v.gateway?` · ${i18n("через")} ${v.gateway}`:"";
  return{idle:i18n("Остановлено"),conn:i18n("Подключаюсь…"),live:`${i18n("Идёт")}${via}`,
    retry:`${i18n("Повторяю…")} (${v.retry} ${i18n("из")} ${LIVE_OFFERS-1})`,lost:`${i18n("Нет связи")}, ${i18n("повторяю…")}`,refused:v.words,archive:v.words,retry2:v.words}[v.state]??"";
}
function liveShow(){
  cardFns("frame.sync").forEach(f=>f());
  const box=liveBox();if(!box||!lv||lv.id!==box.dataset.live)return;
  const n=find(lv.id)?.n,words=liveWordsOf(lv,n),going=lv.state!=="idle"&&lv.state!=="refused";
  const note=box.querySelector(".live-note");
  if(note)note.textContent=lv.stub&&going?`${words} · ${i18n(lv.pb?PB_STUB_NOTE:LIVE_STUB_NOTE)}`:words;
  const say=document.querySelector("#main [data-live-state]");if(say)say.textContent=words;
  const go=document.querySelector("#main [data-live-go]");
  if(go){go.textContent=i18n(going?"Остановить":"Смотреть");go.disabled=!going&&!liveCanStart(n);go.classList.toggle("pri",!going)}
  const mv=box.querySelector("[data-live-move]");if(mv)mv.hidden=!lv.move||!can("moveUnitLive");
  const op=box.querySelector("[data-live-open]");if(op)op.hidden=!lv.open;
  const st=document.querySelector("#main [data-live-stream]");if(st&&st.value!==lv.stream)st.value=lv.stream;
  const nt=document.querySelector("#main [data-live-net]");if(nt&&nt.value!==lv.net)nt.value=lv.net;
  if(liveEl)liveEl.hidden=!liveEl.srcObject&&!liveEl.hasAttribute("src");
  viewFill();
}
function liveSay(v,state,words=""){v.state=state;v.words=words;if(state==="live")liveFeedStart(v);if(lv===v)liveShow()}
function liveRefuse(v,words){liveDrop(v);liveSay(v,"refused",words)}
// H.265 — как отдаёт камера: шлюз не перекодирует. Браузер без него получает отказ словами, а не чёрный кадр
function liveH265Ok(){try{return RTCRtpReceiver.getCapabilities("video").codecs.some(c=>/h265|hevc/i.test(c.mimeType))}catch(e){return false}}
function liveNeedsH265(n,streamId){
  const list=streamId?camStreams(n).filter(s=>s.id===streamId):camStreams(n),is=x=>/265|hevc/i.test(x?.codec||"");
  return list.length?list.every(s=>is(s)||(!s.codec&&is(n))):is(n);
}
// Chrome нумерует H.265 ниже 96, а шлюз принимает только 96–127 (V/03.4 Н1.2): номера и их rtx переносятся до отправки
function liveH265Dynamic(sdp){
  const used=new Set([...sdp.matchAll(/a=rtpmap:(\d+) /g)].map(m=>+m[1])),free=[];
  for(let k=96;k<=127;k++)if(!used.has(k))free.push(k);
  const map={};
  for(const m of sdp.matchAll(/a=rtpmap:(\d+) H265\/90000/g)){const pt=+m[1];if(pt<96&&free.length)map[pt]=free.shift()}
  for(const[from,to]of Object.entries(map)){
    sdp=sdp.replace(new RegExp("a=(rtpmap|fmtp|rtcp-fb):"+from+" ","g"),(m,k)=>`a=${k}:${to} `)
      .replace(new RegExp("apt="+from+"(\\r|;|$)","gm"),`apt=${to}$1`)
      .replace(/^(m=video \d+ [A-Z\/]+)((?: \d+)+)/m,(m,h,l)=>h+l.split(" ").map(x=>x===from?String(to):x).join(" "));
  }
  return sdp;
}
function whepFetch(url,opts){return url.startsWith("stub://")?window.ConsolemWhepStub.fetch(url,opts):fetch(url,opts)}
const whepAuth=t=>({Authorization:`Bearer ${t}`});
// Адрес отбоя: Location — от двери шлюза, дверь — начало whepUrl до /whep/
function whepSessionUrl(whepUrl,loc){
  if(/^[a-z]+:\/\//i.test(loc))return loc;
  const m=whepUrl.match(/^(.*)\/(?:whep|talk)\//);
  return(m?m[1]:new URL(whepUrl).origin)+"/"+loc.replace(/^\/+/,"");
}
function liveBody(v){
  const box=liveBox(),k=window.devicePixelRatio||1;
  const width=Math.round((box?.clientWidth||0)*k)||640,height=Math.round((box?.clientHeight||0)*k)||360;
  return Object.assign({width,height,network:v.net},v.stream?{streamId:v.stream}:{});
}
// Дверь и токен. {door} — есть, {again:true} — шлюза нет или сбой сети, повторить; {} — отказ, слова уже сказаны
async function liveAsk(v,gen,body){
  try{return{door:await API.post(`/units/${v.id}/live`,body)}}
  catch(e){
    if(lv!==v||v.gen!==gen)return{};
    const p=e?.problem;
    if(!e?.status||e.status>=500)return{again:true};
    if(p?.code==="OTHER_CLUSTER"){v.open=p.params?.url||"";liveRefuse(v,i18n(find(v.id)?.n?.direct===false?"Камера за NAT. Видео идёт через её кластер":"Камера другого кластера"));return{}}
    if(p?.code==="OTHER_NETWORK"){v.move=p.params?.labels||[];liveRefuse(v,i18n("Раздачу создали для другой сети"));return{}}
    liveRefuse(v,problemText(e,find(v.id)?.n));return{};
  }
}
const whepRetryable=(r,d)=>!r||r.status===500||r.status===503||(r.status===404&&d.error!=="stream refused");
async function whepPost(door,sdp){
  let r=null,d={};
  try{r=await whepFetch(door.whepUrl,{method:"POST",headers:{"Content-Type":"application/sdp",...whepAuth(door.token)},body:sdp})}catch(e){r=null}
  if(r&&r.status!==201)try{d=await r.clone().json()}catch(e){}
  return{r,d};
}
function liveStart(){
  const v=lv;if(!v)return;
  v.pbPaused=false;if(liveEl){liveEl.autoplay=true;liveEl.defaultPlaybackRate=liveEl.playbackRate=1}
  const gen=++v.gen;liveDrop(v);v.move=null;v.open="";v.stub=false;v.gateway="";
  liveGo(v,gen).catch(()=>{if(lv===v&&v.gen===gen)liveRefuse(v,i18n("Не удалось подключиться"))});
}
async function liveGo(v,gen){
  const alive=()=>lv===v&&v.gen===gen,n=find(v.id)?.n;
  liveSay(v,"conn");
  if(typeof RTCPeerConnection!=="function")return liveRefuse(v,i18n("Браузер не умеет WebRTC"));
  if(liveNeedsH265(n,v.stream)&&!liveH265Ok())return liveRefuse(v,i18n("Камера отправляет H.265. Этот браузер не показывает H.265"));
  let pc;
  try{pc=new RTCPeerConnection()}catch(e){return liveRefuse(v,i18n("Браузер не умеет WebRTC"))}
  v.pc=pc;
  pc.addTransceiver("video",{direction:"recvonly"});
  pc.addTransceiver("audio",{direction:"recvonly"});
  // Обе дорожки — один поток браузера; ответ без msid потока не назвал — поток из дорожки, дальше она в него и добавляется
  pc.ontrack=e=>{
    if(v.pc!==pc)return;
    const el=liveVideoEl(),had=el.srcObject;
    if(e.streams[0]){if(had===e.streams[0])return;el.srcObject=e.streams[0]}
    else if(had)had.addTrack(e.track);else el.srcObject=new MediaStream([e.track]);
    liveShow();livePlay();
  };
  pc.onconnectionstatechange=()=>liveConn(v,pc);
  const offer=await pc.createOffer();
  await pc.setLocalDescription({type:"offer",sdp:liveH265Dynamic(offer.sdp)});
  if(!alive())return;
  const sdp=pc.localDescription.sdp,body=liveBody(v);   // размер берётся один раз на попытку показа
  const spent=()=>liveRefuse(v,i18n("Шлюз не взял поток"));
  const pause=async c=>{v.retry=c;liveSay(v,"retry");await new Promise(r=>{v.wait=setTimeout(r,LIVE_RETRY_MS)});return alive()};
  let offers=0,door=null,again403=false,renewed=false;
  for(;;){
    if(!door){
      const a=await liveAsk(v,gen,body);
      if(!alive()||(!a.door&&!a.again))return;
      if(a.again){if(++offers>=LIVE_OFFERS)return spent();if(!await pause(offers))return;continue}
      door=a.door;v.stub=door.whepUrl.startsWith("stub://");v.gateway=door.gateway||"";
    }
    const{r,d}=await whepPost(door,sdp);
    offers++;
    if(r?.status===201){
      const loc=r.headers.get("Location")||"",s={url:loc?whepSessionUrl(door.whepUrl,loc):"",door,body};
      // Выбор сменился, пока шёл офер: поздняя сессия снимается сразу
      if(!alive()){liveHangUp(v,s);return}
      v.sess=s;
      if(!v.gateway)try{v.gateway=new URLSearchParams(loc.split("?")[1]).get("gateway")||""}catch(e){}
      try{await pc.setRemoteDescription({type:"answer",sdp:await r.text()})}
      catch(e){if(alive())liveRefuse(v,i18n("Браузер отклонил ответ шлюза"));return}
      if(alive()&&pc.connectionState==="connected")liveSay(v,"live");
      return;
    }
    if(!alive())return;
    // 403 — дверь заново один раз, оффер после него входит в счёт
    if(r?.status===403&&!again403&&offers<LIVE_OFFERS){again403=true;door=null;continue}
    if(!whepRetryable(r,d))return liveRefuse(v,`${i18n("Шлюз отказал")}: ${d.detail||d.error||r.status}`);
    if(offers>=LIVE_OFFERS||Date.parse(door.expiresAt)-Date.now()-LIVE_RETRY_MS<LIVE_ICE_WAIT){
      // Исчерпаны: дверь один раз заново. Раздачу создали заново в другом месте — новая серия, иначе отказ словами
      if(renewed)return spent();
      renewed=true;
      const a=await liveAsk(v,gen,body);
      if(!alive()||!a.door&&!a.again)return;
      if(!a.door||a.door.whepUrl===door.whepUrl&&a.door.gateway===door.gateway)return spent();
      door=a.door;v.gateway=door.gateway||"";offers=0;continue;
    }
    if(!await pause(offers))return;
  }
}
// Связь: failed, closed — через 1 с, disconnected — через 5 с плюс случайные до 3 с: зрители одной камеры не приходят разом
function liveConn(v,pc){
  if(lv!==v||v.pc!==pc)return;
  const st=pc.connectionState;
  if(st==="connected"){clearTimeout(v.lost);v.lost=null;liveSay(v,"live");return}
  if(st!=="failed"&&st!=="closed"&&st!=="disconnected"||v.lost)return;
  liveSay(v,"lost");
  v.lost=setTimeout(()=>{v.lost=null;if(lv===v&&v.pc===pc&&pc.connectionState!=="connected")liveStart()},(st==="disconnected"?5000:1000)+Math.random()*3000);
}
// Отбой свежим токеном; при закрытии страницы — keepalive с токеном из памяти, не дошло — сессию снимет шлюз (V/03.5)
async function liveHangUp(v,s,closing){
  if(!s?.url)return;
  let token=s.door.token;
  if(!closing&&Date.parse(s.door.expiresAt)-Date.now()<LIVE_TOKEN_MARGIN)
    try{token=(await API.post(`/units/${v.id}/live`,s.body)).token}catch(e){}
  try{await whepFetch(s.url,{method:"DELETE",keepalive:!!closing,headers:whepAuth(token)})}catch(e){}
}
// Снять всё, что держит попытку: таймеры, соединение, сессию у шлюза, поток элемента
function liveDrop(v){
  clearTimeout(v.lost);clearTimeout(v.wait);clearTimeout(v.titleOff);v.lost=v.wait=null;
  v.feedOn=false;v.feedFrom=null;v.feed=[];v.feedWithheld=0;v.title=null;
  pbDrop(v);
  const s=v.sess,pc=v.pc;v.sess=v.pc=null;
  if(s)liveHangUp(v,s);
  if(pc)try{pc.close()}catch(e){}
  if(liveEl&&lv===v){liveEl.srcObject=null;liveEl.hidden=true}
}
function liveStop(){const v=lv;if(!v)return;v.pbPaused=false;v.gen++;liveDrop(v);liveSay(v,"idle")}
function liveClose(){
  const v=lv;if(!v)return;
  talkEnd();cardFns("frame.stop").forEach(f=>f());
  v.gen++;liveDrop(v);lv=null;
  if(liveEl){liveEl.srcObject=null;liveEl.hidden=true;liveEl.remove()}
}
function liveToggle(){if(lv&&lv.state!=="idle"&&lv.state!=="refused")liveStop();else liveStart()}
function liveRestart(){if(lv&&lv.state!=="idle")liveStart()}
function liveStreamSet(id){if(!lv)return;lv.stream=id;liveRestart()}
function liveNetSet(net){if(!lv)return;lv.net=net;liveRestart()}
function liveOpen(){if(lv?.open)window.open(lv.open,"_blank","noopener")}
function liveMove(){
  const v=lv;if(!v?.move)return;
  askConfirm("Переразместить раздачу","Раздачу создали для другой сети. Зрители этой камеры подключатся снова.","","Переразместить",()=>{
    API.put(`/units/${v.id}/live`,{network:v.net}).then(()=>{if(lv===v)liveStart()}).catch(e=>{if(lv===v)liveRefuse(v,problemText(e,find(v.id)?.n))});
  });
}
onListen(import.meta.url,window,"pagehide",()=>{if(lv?.sess)liveHangUp(lv,lv.sess,true)});
// ── Закладка «Просмотр»: лента и титры при живом ──────────────────────────
// Лента — журнал камеры с начала показа (−30 с), последние 30, дальше из потока: чтения по таймеру нет.
// Показанное узнаётся по id. Время строки — occurredAt, нет поля — at. Титры — текстом поверх видео, в кадр не вжигаются.
const LIVE_FEED_MAX=30;
const eventMs=e=>Date.parse(e.occurredAt||e.at);
function liveFeedStart(v){
  if(v.feedOn||!can("listJournal"))return;
  v.feedOn=true;v.feed=[];v.feedWithheld=0;v.srcs=v.srcs||new Map();
  liveFeedRead(v);
}
function liveFeedRead(v){
  v.feedFrom=v.feedFrom||new Date(Date.now()-30000).toISOString();
  API.get("/journal",{deviceId:v.id,from:v.feedFrom,limit:LIVE_FEED_MAX}).then(r=>{
    if(lv!==v||!v.feedOn)return;
    v.feedWithheld=r.withheldCount||0;
    r.items.forEach(e=>liveFeedAdd(v,e));
    viewFill();
  }).catch(()=>{});
}
function liveFeedAdd(v,e){
  if(v.feed.some(x=>x.id===e.id))return false;
  v.feed.push(e);
  v.feed.sort((a,b)=>eventMs(b)-eventMs(a)||(a.id<b.id?-1:1));
  v.feed.length=Math.min(v.feed.length,LIVE_FEED_MAX);
  return true;
}
// Сообщение потока: только при живом этой камеры; журнал сам сузил получателей наблюдением
function liveJournal(e){
  const v=lv;
  if(!v||v.state!=="live"&&v.state!=="lost"||!v.feedOn)return;
  if(e.deviceId!==v.id&&e.cameraId!==v.id&&!(find(e.deviceId)?.n?.overlays||[]).some(o=>o.cameraId===v.id))return;
  if(liveFeedAdd(v,e))viewFill();
  if(e.kind==="text")liveTitle(v,e);
}
// Источник читается один раз на показ: задержка, срок, цвета слов. Не прочитан — без цвета, без задержки, до следующей
function liveTitle(v,e){
  const lines=e.fields?.lines;
  if(!Array.isArray(lines)||!lines.length||lines.some(x=>typeof x!=="string"))return;
  const src=v.srcs.get(e.deviceId)||v.srcs.set(e.deviceId,API.get(`/units/${e.deviceId}`).then(unitRec).catch(()=>({}))).get(e.deviceId);
  src.then(s=>{
    if(lv!==v||v.state!=="live")return;
    const w=(s.words||[]).find(x=>x.msg===e.fields.word);
    setTimeout(()=>{
      if(lv!==v||v.state!=="live")return;
      clearTimeout(v.titleOff);
      v.title={lines,color:w?.color||"",bg:w?.bg||""};
      viewFill();
      if(s.overlayDurationSec>0)v.titleOff=setTimeout(()=>{if(lv===v){v.title=null;viewFill()}},s.overlayDurationSec*1000);
    },s.overlayDelayMs||0);
  });
}
function liveFeedHtml(v){
  const rows=(v.feed||[]).map(e=>`<li><span class="sub">${escHtml(tlClock(eventMs(e)))}</span> ${escHtml(e.text)}</li>`).join("");
  return(rows?`<ul class="tl-ev">${rows}</ul>`:`<p class="sub">${i18n(v.feedOn?"Событий пока нет":"Лента обновляется, пока вы смотрите")}</p>`)+(v.feedWithheld?`<p class="sub">${i18n("Скрыто правами")}: ${v.feedWithheld}</p>`:"");
}
// ── Разговор: браузер говорит в динамик камеры (V/08.3 Н1.2 п. 9) ─────────
// Занятость говорит дверь на офере, выдача адреса её не судит. 404 not yet, 500, 503 — через 1,5 с, всего 9 оферов, после 500 просьба снова
const TALK_OFFERS=9;
let talk=null;
// Дети камеры читаются один раз на закладку: в кэше дерева их нет, пока ветку не раскрыли
function viewKidsLoad(v){
  if(!can("listUnits"))return;
  API.get("/units",{parentId:v.id,limit:200}).then(r=>{if(lv===v){v.kids=r.items.filter(u=>!INFRA_SCREENS.has(handScreen(u.kind))).map(unitRec);viewFill()}}).catch(()=>{});
}
// Динамик — первый по списку дочерних, как в базе (её строки /devices?parentId канала не несли)
function talkSpk(v){return can("startUnitTalk")?(v?.kids||[]).filter(d=>handOf(d,"spk")&&d.online!==false&&d.enabled!==false)[0]||null:null}
function talkSay(words){const el=document.querySelector("#main [data-talk-state]");if(el)el.textContent=words||"";const b=document.querySelector("#main [data-talk]");if(b)b.innerHTML=`${lu("mic",14)}${escHtml(i18n(talk?"Закончить разговор":"Говорить"))}`}
function talkEnd(words){
  const t=talk;talk=null;
  if(t){
    clearTimeout(t.wait);
    if(t.pc)try{t.pc.close()}catch(e){}
    t.mic?.getTracks().forEach(x=>x.stop());
    if(t.sess)whepFetch(t.sess,{method:"DELETE",headers:whepAuth(t.door.token)}).catch(()=>{});
  }
  talkSay(words);
}
function talkToggle(id){if(talk)talkEnd();else talkStart(id)}
async function talkStart(id){
  const spk=talkSpk(lv);if(!spk)return;
  if(!navigator.mediaDevices?.getUserMedia||typeof RTCPeerConnection!=="function")return talkSay(i18n("Браузер не умеет разговор"));
  const t=talk={id,spk:spk.id};
  talkSay(i18n("Подключаюсь…"));
  const alive=()=>talk===t;
  try{t.mic=await navigator.mediaDevices.getUserMedia({audio:true})}catch(e){if(alive())talkEnd(i18n("Микрофон не дан"));return}
  if(!alive())return t.mic.getTracks().forEach(x=>x.stop());
  const ask=()=>API.post(`/units/${spk.id}/talk`,{}).catch(e=>{if(alive())talkEnd(problemText(e,spk));return null});
  t.door=await ask();
  if(!alive()||!t.door)return;
  const pc=t.pc=new RTCPeerConnection();
  t.mic.getTracks().forEach(x=>pc.addTrack(x,t.mic));
  pc.getTransceivers().forEach(x=>{x.direction="sendonly"});
  pc.onconnectionstatechange=()=>{if(alive()&&["failed","closed"].includes(pc.connectionState))talkEnd(i18n("Разговор окончен"))};
  await pc.setLocalDescription(await pc.createOffer());
  if(!alive())return;
  for(let offers=1;;offers++){
    let r=null;
    try{r=await whepFetch(t.door.url,{method:"POST",headers:{"Content-Type":"application/sdp",...whepAuth(t.door.token)},body:pc.localDescription.sdp})}catch(e){r=null}
    if(!alive()){
      if(r?.status===201&&r.headers.get("Location"))whepFetch(whepSessionUrl(t.door.url,r.headers.get("Location")),{method:"DELETE",headers:whepAuth(t.door.token)}).catch(()=>{});
      return;
    }
    if(r?.status===201){
      const loc=r.headers.get("Location");if(loc)t.sess=whepSessionUrl(t.door.url,loc);
      try{await pc.setRemoteDescription({type:"answer",sdp:await r.text()})}catch(e){if(alive())talkEnd(i18n("Браузер отклонил ответ шлюза"));return}
      if(alive())talkSay(i18n("Говорите"));
      return;
    }
    if(r?.status===409)return talkEnd(i18n("Динамик занят"));
    if(r&&![404,500,503].includes(r.status)){let d={};try{d=await r.json()}catch(e){}return talkEnd(`${i18n("Шлюз отказал")}: ${d.detail||d.error||r.status}`)}
    if(offers>=TALK_OFFERS)return talkEnd(i18n("Шлюз не взял разговор"));
    if(r?.status===500){t.door=await ask();if(!alive()||!t.door)return}
    talkSay(`${i18n("Повторяю…")} (${offers} ${i18n("из")} ${TALK_OFFERS-1})`);
    await new Promise(res=>{t.wait=setTimeout(res,LIVE_RETRY_MS)});
    if(!alive())return;
  }
}
// ── Периферия: «Тест» выхода, динамик, перенос к камере, каскад канала (прототип 127) ──
// Выход: кнопка «Тест» шлёт output {state: не нормальное состояние, pulseMs} — выход меняется на 1 с и возвращается (F69).
// Динамик: режим, громкость, кодек и список аудиофайлов — в черновик карточки (n.xprops, как «Тип входа» микрофона),
// «Тест» — действие check (A14). Перенос микрофона, динамика, входа и выхода к другой камере — шаг move плана (A15).
// Канал: «Включён» канала каскадом ведёт его входы и выходы (F68, ioKidsCascade; обратный ход — ioChannelCascade).
const RELAY_TEST_MS=1000;
function kindActionIds(n){return(KINDS.get(nodeKind(n))?.actions||[]).map(a=>a.id)}
// Тест идёт по сохранённым настройкам: нормальное состояние и «Включён» — из снимка «до», не из черновика карточки
function periphSaved(n){return cardDraft&&cardDraft.id===n.id&&cardDraft.snap?cardDraft.snap:n}
const periphBusy=new Set();                        // "<id>:<действие>": команда ждёт ответа сервера — кнопка занята
function periphBusyAttr(k){return periphBusy.has(k)?`data-loading aria-busy="true" aria-disabled="true" `:""}
// Кнопки «Тест» перерисовываются вместе с подвалом карточки (cardFootRefresh): правка черновика и ответ сервера меняют их
function periphTestRefresh(){
  const n=app==="hw"&&find(sel)?.n;if(!n)return;
  [["[data-relay-test]",relayTestHtml],["[data-spk-test]",spkTestHtml]].forEach(([q,f])=>{
    const el=document.querySelector(q);if(!el)return;
    const foc=el.contains(document.activeElement),h=f(n);
    if(el.outerHTML===h)return;
    el.outerHTML=h;
    if(foc)document.querySelector(q+" button")?.focus();
  });
}
function relayTestWhy(n){const b=periphSaved(n);return n.online===false?"Нет связи с устройством.":b.enabled===false?"Выход выключен.":""}
function relayTestHtml(n){
  if(!handOf(n,"relay")||!can("runUnitAction")||!kindActionIds(n).includes("output"))return"";
  const why=relayTestWhy(n),tip=why||"Консоль переключит выход на 1 с. Потом выход вернётся в нормальное состояние.";
  return`<div style="margin-top:10px" data-relay-test><button type="button" class="btn s" ${why?"disabled ":""}${periphBusyAttr(n.id+":output")}data-tip="${escHtml(i18n(tip))}" ${onEv("click",["relayTest",`${n.id}`])}>${i18n("Тест")}</button></div>`;
}
function relayTest(id){
  const n=find(id)?.n,k=id+":output";if(!n||relayTestWhy(n)||periphBusy.has(k))return;
  const v=cpVal(periphSaved(n),"norm"),state=(NORM_CODE[v]||v)!=="closed";
  periphBusy.add(k);periphTestRefresh();
  unitAction(id,"output",{state,pulseMs:RELAY_TEST_MS}).then(()=>toast(i18n("{имя}: проверка отправлена").replace("{имя}",locName(n)))).catch(e=>toast(problemText(e,n)))
    .finally(()=>{periphBusy.delete(k);periphTestRefresh()});
}
// ── Динамик ──
let spkAdd=null;                                   // {id, v}: открытое поле пути файла; сбрасывается при смене объекта (periphWaitReset)
// Запись из карточки динамика — только через эту функцию: карточка не присваивает let ядра
function spkAddSet(v){spkAdd=v}
function spkDefault(p){return p?.default!==undefined?p.default:p?.enum?p.enum[0]:p?.type==="integer"&&p.maximum!==undefined?p.maximum:""}
function spkSrvVal(n,k){
  const v=unitProps.get(n.id)?.[k];
  return v!==undefined&&v!==null?v:k==="audioFiles"?[]:k==="audioCodec"?"":spkDefault(nodeProps(n)[k]);
}
function spkVal(n,k){
  const x=n.xprops;
  if(x&&Object.prototype.hasOwnProperty.call(x,k))return x[k]===null?(k==="audioFiles"?[]:""):x[k];
  return spkSrvVal(n,k);
}
const SPK_WHY={noAudio:"Добавить хотя бы один файл.",noMode:"Выбрать режим воспроизведения.",disabled:"Динамик выключен."};
function spkTestHtml(n){
  if(!handOf(n,"spk")||!can("runUnitAction")||!kindActionIds(n).includes("check"))return"";
  const dirty=!!cardDraft&&cardDraft.id===n.id&&cardDiff().length>0;
  const tip=dirty?"Тест проигрывает сохранённый список. Сначала применить правки.":"Сервер проиграет первый файл списка.";
  return`<div style="margin-top:10px" data-spk-test><button type="button" class="btn s" ${dirty?"disabled ":""}${periphBusyAttr(n.id+":check")}data-tip="${escHtml(i18n(tip))}" ${onEv("click",["spkTest",`${n.id}`])}>${i18n("Тест")}</button></div>`;
}
function spkTest(id){
  const n=find(id)?.n,k=id+":check";if(!n||periphBusy.has(k)||cardDraft&&cardDraft.id===id&&cardDiff().length)return;
  periphBusy.add(k);periphTestRefresh();
  unitAction(id,"check").then(r=>{
    const path=r?.file||spkFiles(n)[0]?.path||"",f=spkFiles(n).find(x=>x.path===path)||{path};
    toast(i18n("{имя}: сервер проигрывает {файл}").replace("{имя}",locName(n)).replace("{файл}",spkFileName(f)));
  }).catch(e=>{
    const why=e?.problem?.code==="DEVICE_REFUSED"?SPK_WHY[e.problem.params?.reason]:"";
    toast(why?i18n(why):problemText(e,n));
  }).finally(()=>{periphBusy.delete(k);periphTestRefresh()});
}
function spkFiles(n){return spkVal(n,"audioFiles")||[]}
function spkFileName(f){return f.name||String(f.path||"").split(/[\\/]/).filter(Boolean).pop()||String(f.path||"")}
// Строка плана «Аудиофайлы»: сколько было и что добавили, убрали, как поменяли порядок
function spkFilesCount(list){const k=(list||[]).length;return`${k} ${i18n(plural(k,"файл|файла|файлов"))}`}
function spkFilesDiffText(from,to){
  const a=new Map((from||[]).map(f=>[f.path,f])),b=new Map((to||[]).map(f=>[f.path,f])),out=[];
  b.forEach((f,k)=>{if(!a.has(k))out.push(i18n("Добавлен файл «{имя}»").replace("{имя}",spkFileName(f)))});
  a.forEach((f,k)=>{if(!b.has(k))out.push(i18n("Убран файл «{имя}»").replace("{имя}",spkFileName(f)))});
  const ka=[...a.keys()].filter(k=>b.has(k)),kb=[...b.keys()].filter(k=>a.has(k));
  if(ka.join("\n")!==kb.join("\n")||!out.length)out.push(i18n("Порядок файлов изменён"));
  return out.join("; ");
}
// ── Перенос к другой камере ──
let mvPickState=null;                              // {id, q}: открытое меню выбора камеры; живёт только в меню
function mvPickStateSet(v){return mvPickState=v}
// Виды, куда можно перенести: родители вида из GET /kinds, кроме сервера и СКУД
function mvKinds(n){return(KINDS.get(nodeKind(n))?.parents||[]).filter(k=>k!=="server"&&!ACS_TYPES.has(k))}
function mvCan(n){
  if(!typeIn(n,["mic","spk","sensor","relay"])||n.derived||!kindCan(nodeKind(n),"move")||!can("createOperation")||!hwVer.has(n.id))return false;
  const p=find(n.id)?.p;
  return!!p&&mvKinds(n).includes(nodeKind(p));
}
// Куда переносить: объекты тех же видов в том же домене. Родитель, чужой домен и вид судит сервер, меню их не предлагает
// Список читается с сервера (GET /units по домену и видам) один раз на домен и виды: ветки дерева могут быть не
// раскрыты. Пока ответа нет или он не пришёл — объекты из прочитанной части дерева
const mvSrv=new Map();   // "<домен>|<виды>" → {st:"busy"|"ok"|"fail", items:[{id,name,_kind,_pid}]}
function mvTargets(n){
  const ks=mvKinds(n),did=nodeDomainId(n),key=did+"|"+ks.join(","),c=mvSrv.get(key);
  if(!c&&did&&can("listUnits")){
    mvSrv.set(key,{st:"busy",items:[]});
    unitsAll({domainId:did,kind:ks.join(",")}).then(us=>{
      mvSrv.set(key,{st:"ok",items:us.map(u=>({id:u.uid,name:u.name,_kind:u.kind,_pid:u.parentId}))});
      if(mvPickState)mvType(mvPickState.q||"");
      else if(app==="hw"&&document.querySelector("[data-mv-cam]"))gear();
    }).catch(()=>mvSrv.set(key,{st:"fail",items:[]}));
  }
  if(c?.st==="ok")return c.items.map(x=>find(x.id)?.n||x);
  const set=new Set(ks),seen=new Set(),out=[];
  walkAll(x=>{if(seen.has(x.id))return;seen.add(x.id);if(set.has(nodeKind(x))&&nodeDomainId(x)===did)out.push(x)});
  return out;
}
function mvLabel(c){
  const p=find(c.id)?.p||(c._pid&&(find(c._pid)?.n||[...mvSrv.values()].flatMap(v=>v.items).find(x=>x.id===c._pid)));
  return nodeKind(c)==="channel"&&p?`${locName(c)} · ${locName(p)}`:locName(c);
}
function mvCur(n){return n._moveTo||find(n.id)?.p?.id||""}
function mvFieldHtml(n){
  if(!mvCan(n))return"";
  const cur=mvCur(n),list=mvTargets(n);
  return`<div class="g" style="margin-top:10px"><div data-mv-cam><label>${i18n("Камера")}</label><select ${onEv("change",["mvSet",`${n.id}`,onEv.value])}>${list.map(c=>`<option value="${escHtml(c.id)}" ${c.id===cur?"selected":""}>${escHtml(mvLabel(c))}</option>`).join("")}</select></div></div>`
    +(handOf(n,"mic")?`<p class="sub" data-mv-mic>${i18n("Запись звука перейдёт к новой камере.")}</p>`:"");
}
// Выбор — в черновик карточки: перенос равен прежнему родителю — правки нет
function mvSet(id,pid){
  const f=find(id);if(!f||!pid)return;
  cardEnsureBase(f.n);
  if(pid===f.p?.id)delete f.n._moveTo;else f.n._moveTo=pid;
  setD(true);gear();
}
function mvRows(n,out){
  const to=n._moveTo,f=find(n.id);
  if(!to||!f||to===f.p?.id)return;
  out.push({node:n,key:"parent",moveTo:to,from:f.p?.id,to,label:i18n("Перенести к камере"),fromT:f.p?locName(f.p):"—",toT:locName(find(to)?.n||[...mvSrv.values()].flatMap(v=>v.items).find(x=>x.id===to)||{name:to})});
}
// Меню строки дерева: «Перенести к камере…» открывает тот же выбор в окне-меню
function mvOpen(el,id){
  const n=find(id)?.n;if(!n||!mvCan(n))return;
  const box=(el&&el.isConnected?el:document.getElementById("tree")).getBoundingClientRect();
  mvPickState={id,q:""};
  bulkOpenMenuAt({getBoundingClientRect:()=>box},mvMenuHtml());
  setTimeout(()=>document.getElementById("tfq")?.focus(),30);
}
function mvShown(){
  const n=find(mvPickState.id)?.n,q=(mvPickState.q||"").trim().toLowerCase(),all=n?mvTargets(n):[];
  return{all,shown:q?all.filter(c=>mvLabel(c).toLowerCase().includes(q)):all};
}
function mvListHtml(shown){
  const n=find(mvPickState.id)?.n,cur=n?mvCur(n):"";
  if(!shown.length)return`<div class="tf-none">${i18n("Ничего не найдено")}</div>`;
  return shown.map(c=>tctxItem(hlText(mvLabel(c),mvPickState.q)+(c.id===cur?` <span class="tf-here">${i18n("уже здесь")}</span>`:""),["mvPick",`${c.id}`],`<span class="tctx-ic">${ic(nodeKind(c))}</span>`,c.id===cur)).join("");
}
function mvMenuHtml(){
  const{all,shown}=mvShown(),long=all.length>=CBX_MIN;
  const head=`<div class="tctx-head">${i18n("Перенести к камере")}: «${escHtml(locName(find(mvPickState.id)?.n||{}))}»</div>`;
  const find_=long?`<div class="tf-q"><input id="tfq" type="text" autocomplete="off" placeholder="${i18n("Имя камеры…")}" aria-label="${i18n("Найти камеру")}" value="${escHtml(mvPickState.q||"")}" ${onEv("input",["mvType",onEv.value])} ${onEv("keydown",["tfKey",onEv.event])}></div>`:"";
  const foot=long?`<div class="tf-foot">${i18n("Показано")} ${shown.length} ${i18n("из")} ${all.length}</div>`:"";
  return head+find_+`<div class="tf-list">${mvListHtml(shown)}</div>`+foot;
}
function mvType(v){
  if(!mvPickState)return;
  mvPickState.q=v;
  const list=document.querySelector("#tctx .tf-list");if(!list)return;
  const{all,shown}=mvShown();
  list.innerHTML=mvListHtml(shown);
  const foot=document.querySelector("#tctx .tf-foot");
  if(foot)foot.textContent=`${i18n("Показано")} ${shown.length} ${i18n("из")} ${all.length}`;
}
// Выбор в меню строки: перенос — в черновик этого объекта, карточка открывается. Черновик другого объекта
// откладывается в черновик вкладки (прототип 124), как при любом переходе
function mvPick(pid){
  if(!mvPickState)return;
  const id=mvPickState.id;
  mvPickState=null;closeTreeCtx();
  if(sel!==id)pick(id);
  if(sel===id)mvSet(id,pid);
}
// После «Применить»: строка на новом месте открыта и мигает (docs/design-rules.md, «Моргание после переноса»)
function mvLand(ids){
  Promise.all(ids.map(id=>API.get(`/units/${id}`).then(hwApplyUnit))).catch(()=>{}).then(()=>{
    ids.forEach(id=>path(id).slice(0,-1).forEach(x=>open.add(x.id)));
    treeMatchCache.clear();searchMatchCache.clear();renderTreeSoon();
    moveLanding(ids.map(id=>[id,null]));
  });
}
// Ждущие состояния привязаны к выбранному объекту: при смене объекта они сбрасываются
function periphWaitReset(id){
  discReset(id);
  if(spkAdd&&spkAdd.id!==id)spkAdd=null;
  ioKidsFail.forEach(x=>{if(x!==id)ioKidsFail.delete(x)});
  if(mvPickState&&mvPickState.id!==id)mvPickState=null;
}
// ── Канал: каскад включения (F68) ──
// Правка «Включён» канала ведёт его входы и выходы в тот же черновик: их шаги — строки плана, чьё значение отличается
function ioKidsCascade(ch,on){
  // Канал вернули к значению «до» — дети тоже возвращаются к значениям «до», а не включаются все подряд
  const snap=cardDraft?.snap,back=on===(snap?.enabled!==false),was=new Map((snap?.devices||[]).map(d=>[d.id,d]));
  (ch.devices||[]).forEach(k=>{
    if(!typeIn(k,["sensor","relay"])||k._row||k._new)return;
    if(back&&was.has(k.id)){const v=was.get(k.id).enabled;if(v===undefined)delete k.enabled;else k.enabled=v;return}
    if((k.enabled!==false)===on)return;
    if(!canToggleEnabled(k)||!canWrite(k,"enabled")||nodeFieldOff(k,"enabled"))return;
    k.enabled=on;
  });
  treeMatchCache.clear();searchMatchCache.clear();
}
// Входы и выходы канала прочитаны: ветка пришла и строк-заглушек (_row) нет
function ioKidsReady(ch){return!(ch._more&&!(ch.devices||[]).length)&&!(ch.devices||[]).some(k=>k._row&&typeIn(k,["sensor","relay"]))}
const ioKidsBusy=new Map(),ioKidsFail=new Set();   // id канала → чтение детей; каналы, чьих детей прочитать не удалось
// Событие сервера о входе или выходе канала с черновиком (открытым или отложенным во вкладке): правка каскада
// остаётся, база тронутого ключа не сдвигается (как hwFresh, прототип 124); нетронутый вход берёт значение сервера и в снимок
function ioKidKeep(n){
  if(hwReloading)return null;
  const p=find(n.id)?.p;
  if(!p||!typeIn(p,["channel"])||!typeIn(n,["sensor","relay"]))return null;
  const c=cardDraft?.id===p.id?cardDraft:TAB_DRAFT.get(p.id)?.draft;
  const s=(c?.snap?.devices||[]).find(d=>d.id===n.id);if(!s)return null;
  const touched=(n.enabled!==false)!==(s.enabled!==false),v=n.enabled;
  return on=>{if(touched){if(v===undefined)delete n.enabled;else n.enabled=v}else if(on)delete s.enabled;else s.enabled=false};
}
function ioKids(ch){return(ch.devices||[]).filter(k=>typeIn(k,["sensor","relay"])&&!k._row&&!k._new)}
// Строки входов и выходов под каналом, открытым в карточке, — каскад: подпись «Вслед за каналом»
function ioCascadeNotes(out,n){
  if(!handOf(n,"channel"))return;
  out.forEach(r=>{if(r.node!==n&&r.key==="enabled"&&typeIn(r.node,["sensor","relay"]))r.note="Вслед за каналом"});
}
// ── Реле вручную ──────────────────────────────────────────────────────────
function relaySet(id,state,pulseMs){
  const n=lv?.kids?.find(d=>d.id===id),body=pulseMs?{state,pulseMs}:{state};
  unitAction(id,"output",body).then(()=>toast(`${locName(n||{name:""})}: ${i18n(pulseMs?"импульс отправлен":state?"замкнуто":"разомкнуто")}`)).catch(e=>toast(problemText(e,n)));
}
// ── Шкала ─────────────────────────────────────────────────────────────────
// Дорогая дверь: около 120 вызовов на чтение у настоящей системы. Читается при открытии закладки и по кнопке окна, таймера нет.
const TL_WINDOWS=[["1h","Час",3600e3],["6h","6 часов",216e5],["24h","Сутки",864e5],["all","Всё",0]],TL_PAGE=500;
const tlClock=ms=>new Date(ms).toLocaleTimeString(uiLang==="ru"?"ru-RU":"en-GB",{hour:"2-digit",minute:"2-digit",second:"2-digit"});
const tlDate=ms=>new Date(ms).toLocaleString(uiLang==="ru"?"ru-RU":"en-GB",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
function tlNew(){return{win:"1h",from:0,to:0,spans:[],gone:[],next:null,busy:false,err:"",ev:[],sources:[],source:"",trunc:false,withheld:0,gen:0}}
function viewOpen(v){
  if(v.viewOn)return;
  v.viewOn=true;v.tl=tlNew();v.feed=[];v.holds=[];v.marks=[];vwCal=null;
  viewKidsLoad(v);tlLoad(v);holdsLoad(v);
}
function tlWin(win){if(!lv?.tl)return;lv.tl.win=win;lv.tl.day=null;lv.tl.range=null;lv.tl.dayPlay=false;tlLoad(lv)}
function tlLoad(v){
  const t=v.tl;if(!can("getUnitTimeline")||!t)return;
  const gen=++t.gen,w=TL_WINDOWS.find(x=>x[0]===t.win),now=Date.now();
  const dy=t.range?[t.range[0],Math.min(t.range[1],now)]:t.day?[t.day,Math.min(new Date(t.day).setDate(new Date(t.day).getDate()+1),now)]:null;t.at=now;
  t.to=dy?dy[1]:now;t.from=dy?dy[0]:w[2]?now-w[2]:0;t.busy=true;t.err="";t.next=null;
  // Прежние отрезки и события видны до ответа: шкала не пустеет при каждом дочитывании
  const keep=!!t.range&&t.spans.length;if(!keep){t.spans=[];t.ev=[]}
  viewFill();
  const q=dy||w[2]?{from:new Date(t.from).toISOString(),to:new Date(t.to).toISOString(),limit:TL_PAGE}:{limit:TL_PAGE};
  API.get(`/units/${v.id}/timeline`,q).then(r=>{
    if(lv!==v||t.gen!==gen)return;
    if(keep)t.spans=[];
    tlTake(t,r);t.busy=false;
    if(!t.from)t.from=t.spans.length?t.spans[0].startMs:t.to-864e5;
    viewFill();tlEvents(v);marksLoad(v);
    vwLoaded(v);
  }).catch(e=>{if(lv===v&&t.gen===gen){t.busy=false;t.dayPlay=false;t.err=problemText(e);viewFill()}});
}
function tlTake(t,r){
  t.spans.push(...r.items.map(s=>Object.assign(s,{startMs:Date.parse(s.start),endMs:Date.parse(s.end)})));
  t.spans.sort((a,b)=>a.startMs-b.startMs);
  t.next=r.nextCursor||null;t.gone=r.unavailable||[];
}
function tlMore(){
  const v=lv,t=v?.tl;if(!t?.next||t.busy)return;
  const gen=t.gen,w=TL_WINDOWS.find(x=>x[0]===t.win);t.busy=true;
  API.get(`/units/${v.id}/timeline`,Object.assign(t.day||w[2]?{from:new Date(t.from).toISOString(),to:new Date(t.to).toISOString()}:{},{limit:TL_PAGE,cursor:t.next})).then(r=>{
    if(lv!==v||t.gen!==gen)return;
    tlTake(t,r);t.busy=false;
    if(!t.day&&!w[2]&&t.spans.length)t.from=t.spans[0].startMs;
    viewFill();
  }).catch(e=>{if(lv===v&&t.gen===gen){t.busy=false;t.err=problemText(e);viewFill()}});
}
function tlEvents(v){
  const t=v.tl;if(!can("listJournal"))return;
  // Чтения идут внахлёст: смена подсистемы и событие потока. Считается последнее, иначе поздний ответ без отбора затрёт отбор
  const gen=t.gen,seq=t.evSeq=(t.evSeq||0)+1;
  API.get("/journal",Object.assign({deviceId:v.id,from:new Date(t.from).toISOString(),to:new Date(t.to).toISOString(),limit:200},t.source?{source:t.source}:{})).then(r=>{
    if(lv!==v||t.gen!==gen||t.evSeq!==seq)return;
    t.ev=r.items.slice().sort((a,b)=>eventMs(b)-eventMs(a)||(a.id<b.id?-1:1));t.trunc=!!r.truncated;t.withheld=r.withheldCount||0;
    if(!t.source)t.sources=[...new Set(r.items.map(e=>e.source).filter(Boolean))].sort();
    viewFill();
  }).catch(()=>{});
}
function tlSource(s){if(!lv?.tl)return;lv.tl.source=s;tlEvents(lv)}
function tlPos(t,ms){return Math.max(0,Math.min(100,(ms-t.from)/Math.max(t.to-t.from,1)*100))}
function tlGoneWords(g){return`${i18n({server:"Регистратор",volume:"Том",cluster:"Кластер"}[g.what]||g.what)} «${escHtml(find(g.id)?.n?locName(find(g.id).n):g.id)}»: ${escHtml(g.reason)}`}
// Минуты, которые можно закрепить: только в резервном и с устройства, склейка при зазоре до 3 с
function tlFixable(t){
  const out=[];
  t.spans.filter(s=>s.backupOnly||s.source==="device").forEach(s=>{
    const l=out[out.length-1];
    if(l&&s.startMs-l.to<=3000)l.to=Math.max(l.to,s.endMs);else out.push({from:s.startMs,to:s.endMs});
  });
  return out;
}
function tlFetch(i){
  const v=lv,x=v&&tlFixable(v.tl)[i],n=v&&find(v.id)?.n;if(!x||!n)return;
  API.post(`/units/${v.id}/archive-fetch`,{archiveId:n.arch,from:new Date(x.from).toISOString(),to:new Date(x.to).toISOString()}).then(r=>{
    toast(`${i18n("Подано просьб")}: ${r.accepted}${r.refused.length?`. ${i18n("Отказано")}: ${r.refused.length}, ${i18n("причина")}: ${[...new Set(r.refused.map(y=>y.reason))].join(", ")}`:""}`);
  }).catch(e=>toast(problemText(e,n)));
}
// ── Проигрыватель ─────────────────────────────────────────────────────────
// Куски по 60 с, следующий — по окончании. Каждый момент один раз: очередь идёт от конца поставленного, а не от начала
// следующего спана. Кусок не отдан — подпись, один повтор через 5 с с новым адресом, потом дальше (V/08.3 Н1.1)
const PB_RETRY_MS=5000,PB_STUB_NOTE="Тестовый фрагмент. На стенде нет настоящей записи";
function pbPlay(v,at,spanId,chosen){
  v.gen++;liveDrop(v);
  v.pb={gen:v.gen,chosen:chosen||null,piece:null};
  // Голова — сразу на новом моменте: пока кусок не пришёл, viewFill не возвращает её к прежнему
  v.tlHeadMs=at;if(v.tl&&!v.drag)v.tl.vc=Math.min(at,Date.now());
  liveSay(v,"conn");
  pbPiece(v,v.gen,at,spanId,false);
}
function pbEvent(ms){if(lv)pbPlay(lv,ms)}
// Момент след за поставленным: выбранный спан, пока он идёт; иначе неотсечённый над моментом, отсечённый, следующий спан
function pbNextSpan(v,at){
  const list=v.tl?.spans||[],c=v.pb.chosen;
  if(c&&at>=c.startMs&&at<c.endMs)return{at,span:c};
  const over=list.filter(s=>s.startMs<=at&&at<s.endMs);
  if(over.length)return{at,span:over.find(s=>!s.fenced)||over[0]};
  const s=list.find(x=>x.startMs>at&&!x.fenced)||list.find(x=>x.startMs>at);
  return s?{at:s.startMs,span:s}:null;
}
async function pbPiece(v,gen,at,spanId,again){
  const alive=()=>lv===v&&v.gen===gen;
  let r;
  try{r=await API.get(`/units/${v.id}/playback`,Object.assign({at:new Date(at).toISOString()},spanId?{spanId}:{}))}
  catch(e){
    if(!alive())return;
    if(e?.status===404&&!v.pb.piece&&v.pb.tail&&liveCanStart(find(v.id)?.n))return vwGoLive();
    if(e?.status===404&&!v.pb.piece)return liveRefuse(v,i18n("Записи на этот момент нет"));
    if(again)return pbGoOn(v,gen,at);
    return pbFail(v,gen,at,spanId);
  }
  if(!alive())return;
  const p=v.pb.piece={at,spanId:r.spanId,from:Date.parse(r.from),to:Date.parse(r.to),span:(v.tl?.spans||[]).find(s=>s.spanId===r.spanId)||null,again};
  v.stub=r.url.startsWith("stub://");
  const el=liveVideoEl();
  el.srcObject=null;el.autoplay=!v.pbPaused;el.defaultPlaybackRate=el.playbackRate=v.pbRate||1;
  el.src=v.stub?window.ConsolemWhepStub.piece(r.url):r.url;
  el.defaultPlaybackRate=el.playbackRate=v.pbRate||1;
  el.onloadedmetadata=()=>{if(lv===v&&v.pb?.piece===p&&at>p.from)el.currentTime=(at-p.from)/1000};
  el.onended=()=>{if(alive()&&v.pb.piece===p)pbGoOn(v,gen,p.to)};
  el.onerror=()=>{if(!alive()||v.pb.piece!==p||p.failed)return;p.failed=true;if(p.again)pbGoOn(v,gen,p.to);else pbFail(v,gen,at,p.spanId)};
  el.ontimeupdate=()=>{if(lv===v&&v.pb?.piece===p)pbHead(v,p.from+el.currentTime*1000)};
  liveSay(v,"archive",pbWords(p));
  if(v.pbPaused)el.muted=vwMuted;else livePlay();
}
function pbWords(p){
  const s=p.span;
  return[`${i18n("Запись")} ${tlDate(p.from)}–${tlClock(p.to)}`,s?.epoch?`${i18n("эпоха")} ${s.epoch}`:"",s?.backupOnly?i18n("из резервного"):"",s?.source==="backfill"?i18n("дозаписано"):""].filter(Boolean).join(" · ");
}
function pbFail(v,gen,at,spanId){
  liveSay(v,"retry2",i18n("Архив занят или не отвечает. Консоль повторит запрос через 5 с"));
  v.pbWait=setTimeout(()=>{if(lv===v&&v.gen===gen)pbPiece(v,gen,at,spanId,true)},PB_RETRY_MS);
}
function pbGoOn(v,gen,at){
  const n=pbNextSpan(v,at);
  if(!n){v.gen++;liveDrop(v);return liveSay(v,"idle")}
  pbPiece(v,gen,n.at,n.span.spanId,false);
}
function pbDrop(v){
  clearTimeout(v.pbWait);v.pbWait=null;v.pb=null;
  if(liveEl&&lv===v){liveEl.onended=liveEl.onerror=liveEl.ontimeupdate=liveEl.onloadedmetadata=null;if(liveEl.hasAttribute("src")){liveEl.removeAttribute("src");liveEl.load()}}
}
function pbHead(v,ms){
  if(v.scrub!=null)ms=v.scrub;
  v.tlHeadMs=ms;if(v.tl&&!v.drag)v.tl.vc=ms;vwModeShow(v,ms);
  const el=document.querySelector("#main [data-tl-head]");if(!el||!v.tl)return;
  el.classList.remove("live");
  const b=document.querySelector("#main [data-tl-bar]");if(b)b.setAttribute("aria-valuetext",vwTime(ms));
}
const pbMoment=v=>v?.pb?.piece&&liveEl?v.pb.piece.from+liveEl.currentTime*1000:null;
// Момент для перемотки: пока следующий кусок не пришёл, — тот, куда перешли, а не «сейчас»
// Показанное на шкале: вид вокруг головы, не дальше «сейчас»; вида ещё нет — загруженный участок
const vwShown=t=>t?.vz&&t.vc?{from:t.vc-t.vz/2,to:Math.min(t.vc+t.vz/2,Date.now())}:{from:t?.from,to:t?.to};
const vwMomentOf=v=>pbMoment(v)??(v?.pb?v.tlHeadMs:null)??Date.now();
// ── Удержания ─────────────────────────────────────────────────────────────
const HOLD_WORDS={here:"держится здесь",pushing:"копируется",pushed:"скопировано",kept:"хранится","at risk":"под угрозой",garbled:"повреждено",lost:"утрачено",empty:"в отрезке нет кадров"};
const HOLD_RESULT={ok:"цело",damaged:"повреждено",pending:"проверяется",unverified:"не с чем сравнить",empty:"нет кадров"};
function holdsRead(v){API.get(`/units/${v.id}/holds`,{limit:50}).then(r=>{if(lv===v){v.holds=r.items;v.holdsNext=r.nextCursor||null;viewFill()}}).catch(()=>{})}
function holdsLoad(v){
  if(!can("listUnitHolds"))return;
  holdsRead(v);holdsHolder(v);
}
// Поток: удержание или отметка этой камеры изменились
function viewEntity(m){
  if(!lv?.viewOn||m.payload?.deviceId!==lv.id)return;
  // Пачка событий — одно чтение
  const v=lv;clearTimeout(v.entityT);
  v.entityT=setTimeout(()=>{if(lv!==v)return;if(can("listUnitHolds"))holdsRead(v);marksLoad(v)},300);
}
function holdsMore(){
  const v=lv;if(!v?.holdsNext)return;
  API.get(`/units/${v.id}/holds`,{limit:50,cursor:v.holdsNext}).then(r=>{if(lv===v){v.holds.push(...r.items);v.holdsNext=r.nextCursor||null;viewFill()}}).catch(e=>toast(problemText(e)));
}
// Держатель тома incidents: без него удержанное живёт, только пока его хранит архив записи
// Хранилище копий — вид экрана «хранилище», в которое по x-archive не пишет ни одна камера: ни режимов записи
// (recordModes), ни режимов хранилища сервера (archiveModes, serverWide), камеры не принимает (admits:false) — туда
// уходят только удержания. Не код archive.incidents: такой вид может прийти и от плагина. Описаний нет — прежний код
function archHoldKinds(){
  const ks=[...KINDS.values()].filter(k=>{const x=k["x-archive"];return handScreen(k.kind)==="archive"&&x&&x.admits===false&&!x.serverWide
    &&!(x.recordModes||[]).length&&!(x.archiveModes||[]).length}).map(k=>k.kind);
  return ks.length?ks:["archive.incidents"];
}
async function holdsHolder(v){
  // Хранилища инцидентов домена и их тома — объекты (GET /units): держатель и потери — в status.observed тома
  if(!can("listUnits"))return;
  try{
    // Хранилища копий домена — только их виды (kind= вместе с domainId: полные страницы из индекса вида, а не все хранилища
    // домена). Без домена kind= — ограниченный проход: первая страница бывает пустой при живом nextCursor, и «держателя нет»
    // было бы ложным, поэтому читаем до пяти хранилищ копий или до конца
    const dom=deviceDomain(v.id),kind=archHoldKinds().join(","),arch=[];let cursor=null;
    do{const r=await API.get("/units",Object.assign({kind,limit:LIM.pageMax,cursor},dom?{domainId:dom}:{}));
      arch.push(...r.items);cursor=r.nextCursor||null}while(cursor&&arch.length<5);
    const a={items:arch.slice(0,5)};
    const vols=(await Promise.all(a.items.map(x=>API.get("/units",{parentId:x.uid,implements:"vms.volume/1",limit:50})))).flatMap(x=>x.items)
      .map(u=>Object.assign({enabled:u.properties?.enabled},u.status?.observed||{}));
    // Потери тома — на весь том, не только этой камеры: метки чужих камер форме не разобрать, а молчать о потере нельзя
    const lost=vols.flatMap(x=>Object.values(x.incidentsLost||{}));
    if(lv===v){
      v.noHolder=!vols.some(x=>x.enabled!==false&&x.heldBy);
      v.holdLost=lost.length?{n:lost.length,sec:lost.reduce((a,b)=>a+b,0)}:null;
      v.holdRisk=vols.reduce((a,x)=>a+(x.incidentsAtRisk||[]).length,0);
      viewFill();
    }
  }catch(e){}
}
function holdRowHtml(h){
  const states=h.states.map(s=>`${escHtml(i18n(HOLD_WORDS[s.state]||s.state))}${s.why?`: ${escHtml(s.why)}`:""}`).join("; ");
  return`<tr data-hold="${escHtml(h.id)}"><td>${escHtml(tlDate(Date.parse(h.from)))}–${escHtml(tlDate(Date.parse(h.to)))}<div class="sub">${escHtml(h.note||"")}</div></td>
    <td><span class="sub">${escHtml(h.by)}, ${escHtml(tlDate(Date.parse(h.at)))}</span><div>${h.releasedAt?i18n("отпущено — больше не держит"):states}</div><div class="sub" data-hold-result>${escHtml(lv?.verified?.[h.id]||"")}</div></td>
    <td class="ca-x">${can("verifyHold")?`<button type="button" class="btn s" data-hold-verify ${onEv("click",["holdVerify",`${h.id}`])}>${i18n("Проверить")}</button> `:""}${can("deleteHold")?`<button type="button" class="btn s" data-hold-del ${onEv("click",["holdDrop",`${h.id}`])}>${i18n("Снять")}</button>`:""}</td></tr>`;
}
function holdsCardHtml(v){
  if(!can("listUnitHolds"))return"";
  return`${v.noHolder?`<div class="nt bk-warn" data-hold-warn>${i18n("Удержание действует, только пока архив записи хранит видео. Ни один сервер на связи не обслуживает том инцидентов")}</div>`:""}
    ${v.holdLost?`<div class="nt bk-warn" data-hold-lost>${i18n("Том инцидентов потерял удержанное")}: ${v.holdLost.n} ${i18n(plural(v.holdLost.n,"удержание|удержания|удержаний"))}, ${escHtml(lagText(v.holdLost.sec))} ${i18n("записи перезаписано кольцом")}</div>`:""}
    ${v.holdRisk?`<p class="sub" data-hold-risk>${i18n("Под угрозой на томе инцидентов")}: ${v.holdRisk} ${i18n(plural(v.holdRisk,"удержание|удержания|удержаний"))}</p>`:""}
    ${(v.holds||[]).length?`<table class="ca-tbl"><tbody>${v.holds.map(holdRowHtml).join("")}</tbody></table>`:`<p class="sub">${i18n("Удержаний нет")}</p>`}
    ${v.holdsNext?`<button type="button" class="lk" data-hold-more ${onEv("click",["holdsMore"])}>${i18n("Показать дальше")}</button>`:""}
    ${can("createUnitHold")?`<div class="ca-foot"><button type="button" class="btn s" data-hold-add ${onEv("click",["holdAsk"])}>${i18n("Удержать показанное")}</button></div>`:""}`;
}
const holdLocal=ms=>{const d=new Date(ms-new Date(ms).getTimezoneOffset()*60000);return d.toISOString().slice(0,16)};
function holdAsk(){
  const v=lv;if(!v)return;
  const t=v.tl,sh=vwShown(t),to=sh.to||Date.now(),from=sh.from||to-36e5;
  const recs=[...new Set((t?.spans||[]).map(s=>s.recordingId))];
  const html=`<div class="g"><div><label>${i18n("С")}</label><input type="datetime-local" id="holdFrom" value="${holdLocal(from)}"></div><div><label>${i18n("По")}</label><input type="datetime-local" id="holdTo" value="${holdLocal(to)}"></div></div>
    <div><label>${i18n("Заметка")}</label><input id="holdNote" maxlength="500"></div>
    ${recs.length?`<div class="hold-recs">${recs.map(r=>`<label><input type="checkbox" class="hold-rec" value="${escHtml(r)}" checked ${onEv("change",["holdRecsCheck"])}> ${escHtml(r)}</label>`).join("")}</div>`:""}`;
  askConfirm("Удержать отрезок",html,"","Удержать",()=>{
    const vals={from:new Date(document.getElementById("holdFrom").value),to:new Date(document.getElementById("holdTo").value)};
    if(!(vals.to>vals.from))return toast(i18n("Конец позже начала"));
    const note=document.getElementById("holdNote").value.trim(),ids=[...document.querySelectorAll(".hold-rec:checked")].map(x=>x.value);
    if(recs.length&&!ids.length)return;
    const body=Object.assign({from:vals.from.toISOString(),to:vals.to.toISOString()},note?{note}:{},recs.length?{recordingIds:ids}:{});
    API.post(`/units/${v.id}/holds`,body).then(()=>{if(lv===v)holdsRead(v)}).catch(e=>toast(problemText(e,find(v.id)?.n)));
  },{html:true});
}
// Сняты все галочки: пустой список значил бы «все записи камеры», запроса нет
function holdRecsCheck(){
  const ok=document.getElementById("confirmOk"),none=!document.querySelector(".hold-rec:checked");
  ok.disabled=none;ok.dataset.tip=none?i18n("Отметить минимум одну запись. Пустой список означает все записи камеры"):"";
}
function holdDrop(id){
  const v=lv;if(!v)return;
  askConfirm("Снять удержание","Для отрезка снова действует срок хранения.","","Снять",()=>{
    API.del(`/holds/${encodeURIComponent(id)}`).then(()=>{if(lv===v)holdsRead(v)}).catch(e=>toast(problemText(e)));
  },{typeCount:1});
}
function holdVerify(id){
  const v=lv;if(!v)return;
  API.post(`/holds/${encodeURIComponent(id)}/verify`,{}).then(r=>{
    if(lv!==v)return;
    (v.verified=v.verified||{})[id]=r.results.map(x=>`${x.recordingId}: ${i18n(HOLD_RESULT[x.result]||x.result)}`).join("; ");
    viewFill();
  }).catch(e=>toast(problemText(e)));
}
// ── Экспорт (ADR-0117): заказ выгрузки, ход и файлы ──────────────────────────
// Состав — окно экспорта монитора (one-psim-monitor): «Основное» и пять необязательных разделов — «Качество видео»,
// «Специальные опции», «Выделение», «Конфиденциальность», «Титры»; вид — как у вкладок карточки consolem. Раздел на
// рельсе, а не вкладка камеры: в выгрузке несколько камер. Из карточки камеры («Просмотр», «Отметки») он открывается
// с выбранной камерой. Списки — из GET /exports/reference, необязательное скрыто по export* в capabilities.features; ошибки
// сервер отдаёт с field — JSON Pointer по телу, они встают у своих полей, а вкладка с ошибкой помечена точкой.
// Модель: камера заказа, части и права — по uid объекта; дни с записью — предметный путь /units/{uid}/recording-days
let EXP_REF=null,expSel="new",expRows=null,expGrantV=null,expD=null,expChk=null,expChkSeq=0,expChkT=0,expPick=null,expPickSeq=0,expDays={},expDets={},expCrop=null;
function expSelSet(v){return expSel=v}
function EXP_REFSet(v){return EXP_REF=v}
function expRowsSet(v){return expRows=v}
function expGrantVSet(v){return expGrantV=v}
function expDSet(v){return expD=v}
function expChkSet(v){return expChk=v}
function expPickSet(v){return expPick=v}
const EXP_TITLE={dateTime:"Дата и время",shortName:"Короткое имя камеры",cameraName:"Имя камеры",coordinates:"Координаты камеры",user:"Имя пользователя",bookmark:"Закладка"};
const EXP_CODEC={source:"По умолчанию",mpeg4:"MPEG4",mjpeg:"MJPEG",h264:"H.264"};
const EXP_HIDE={none:"Не скрывать",hide:"Скрыть",invert:"Инвертировать и скрыть"};
const EXP_OVER={soft:"Программные титры",burned:"Вшитые титры"};
const EXP_STATE={queued:"В очереди",running:"Идёт",done:"Готово",failed:"Не вышло",cancelled:"Отменено",expired:"Срок вышел"};
const EXP_PART={wait:"ждёт",run:"идёт",ok:"готово",fail:"не вышло",cancel:"отменено"};
const EXP_PART_CODE={no_recording:"записи нет",unreachable:"сервер записи не отвечает",no_space:"нет места под файлы",limit:"предел",offline:"камера без связи",expired:"файлы потеряны"};
// Ошибка — во вкладку по началу пути
const EXP_TAB_OF=f=>/^\/(quality)/.test(f)?"quality":/^\/special/.test(f)?"special":/^\/highlight/.test(f)?"tracks":/^\/privacy/.test(f)?"privacy":/^\/titles/.test(f)?"titles":"main";
const expOn=f=>can("feature:"+f);
function expShown(){return can("createExport")||can("listExports")}
const EXP_DEF={codec:"source",compression:"default",resolution:"source",fps:1,player:false,audio:false,maxmb:4000,thin:0,speed:1,tracks:[],marks:false,hide:"none",
  titles:["dateTime"],font:"",color:"#FFFFFF",bg:"#000000",alpha:60,over:"soft",src:false,srcOver:"soft"};
function expDraftNew(o={}){
  const now=Date.now(),L=EXP_REF?.limits||{},f0=EXP_REF?.fonts?.[0];
  const adv=Object.assign({},EXP_DEF,{maxmb:L.maxFileMbDefault||4000,font:f0?`${f0.id}|${f0.sizes[1]??f0.sizes[0]}`:"",tracks:[],titles:EXP_DEF.titles.slice()});
  const d={entry:o.entry||"archive",from:o.from||"",cams:(o.cams||[]).map(id=>({id,area:null})),
    periods:o.periods||[{from:now-10*60e3,to:now-5*60e3}],format:o.format||(o.entry==="live"?"jpg":"mkv"),single:true,name:"",nameSet:false,password:"",comment:o.comment||"",
    supLogin:"",supPwd:"",bookmarkId:o.bookmarkId||null,bookmarkNote:o.bookmarkNote||"",adv,tab:"main"};
  if(!expRefDone)expNoRef.add(d);
  return d;
}
const expFmt=d=>(EXP_REF?.formats||[]).find(f=>f.id===d.format)||null;
const expFrame=d=>expFmt(d)?.kind==="frame";
const expLive=d=>d.entry==="live";
const expMulti=d=>d.cams.length>1;
const expOneFile=d=>expMulti(d)&&!expFrame(d)&&expFmt(d)?.singleFile==="tracks"&&expOn("exportSingleFile")&&d.single;
// Время — так же, как показывает и принимает монитор: «26.10.2026 11:12:01», по часам браузера
const exp2=n=>String(n).padStart(2,"0");
const expTimeText=ms=>{const t=new Date(ms);return`${exp2(t.getDate())}.${exp2(t.getMonth()+1)}.${t.getFullYear()} ${exp2(t.getHours())}:${exp2(t.getMinutes())}:${exp2(t.getSeconds())}`};
function expTimeParse(s){const m=/^(\d{2})\.(\d{2})\.(\d{4})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(String(s).trim());return m?new Date(+m[3],+m[2]-1,+m[1],+m[4],+m[5],+(m[6]||0)).getTime():NaN}
function expDurText(p){
  if(!(p.to>p.from))return"";
  const s=Math.round((p.to-p.from)/1000),h=Math.floor(s/3600),m=Math.floor(s%3600/60);
  return(h?`${h} ${i18n("ч")} `:"")+(m||!h?`${m} ${i18n("мин")}`:"")||i18n("меньше минуты");
}
// Тело заказа по контракту: только то, что объявлено и отличается от умолчания
function expBody(d){
  const f=expFmt(d),a=d.adv,frame=expFrame(d),b={mode:frame?"frame":"video",cameras:d.cams.map(c=>Object.assign({uid:c.id},c.area&&expOn("exportArea")?{area:c.area}:{})),format:d.format};
  if(expLive(d))b.source="live";
  if(!frame)b.periods=d.periods.map(p=>({from:new Date(p.from).toISOString(),to:new Date(p.to).toISOString()}));
  else if(!expLive(d))b.at=new Date(d.periods[0].from).toISOString();
  if(d.bookmarkId)b.bookmarkId=d.bookmarkId;
  if(d.nameSet&&d.name.trim())b.name=d.name.trim();
  if(d.password)b.password=d.password;
  if(d.comment.trim())b.comment=d.comment.trim();
  if(d.supLogin&&d.supPwd)b.supervisor={login:d.supLogin,password:d.supPwd};
  if(expMulti(d)&&!frame&&f?.singleFile==="tracks"&&expOn("exportSingleFile"))b.singleFile=!!d.single;
  if(expOn("exportTranscode")){
    const q={};
    if(!frame){if(a.codec!=="source")q.codec=a.codec;if(a.compression!=="default")q.compression=a.compression;if(+a.fps>1)q.fpsDivisor=+a.fps;if(+a.thin>0)q.maxFps=Math.round(+a.thin);if(+a.speed>1)q.speed=+a.speed}
    if(a.resolution!=="source")q.resolution=a.resolution;
    if(Object.keys(q).length)b.quality=q;
  }
  if(!frame){const sp={};if(a.player&&f?.player&&expOn("exportPlayer"))sp.player=true;if(a.audio&&expOn("exportAudio"))sp.audio=true;if(+a.maxmb!==(EXP_REF?.limits?.maxFileMbDefault||4000))sp.maxFileMb=+a.maxmb;if(Object.keys(sp).length)b.special=sp}
  if(expOn("exportTracks")&&(a.tracks.length||a.marks))b.highlight=Object.assign({},a.tracks.length?{detectorIds:a.tracks.slice()}:{},a.marks?{bookmarks:true}:{});
  if(expOn("exportPrivacy")&&a.hide!=="none")b.privacy={mode:a.hide};
  if(expOn("exportTitles")&&(a.titles.length||a.src)){
    const [fam,size]=String(a.font).split("|"),over=frame||!f?.softTitles?"burned":a.over;
    b.titles=Object.assign({fields:a.titles.slice(),color:a.color,background:a.bg,backgroundAlpha:Math.max(0,Math.min(100,+a.alpha||0)),overlay:over},fam?{font:{family:fam,size:+size||16}}:{});
    if(a.src&&expOn("exportEventTitles"))b.titles.eventSource={on:true,overlay:frame||!f?.softTitles?"burned":a.srcOver};
  }
  return b;
}
// Открыть раздел с заказом: из карточки камеры, из отметки, с кнопки на рельсе
function expOpen(o){
  if(!expRefDone){expRefEnsure().then(()=>expOpen(o));return}   // заказ — с умолчаниями справочника
  expD=expDraftNew(o||{});expSel="new";expChk=null;expPick=null;
  if(app!=="exp"){if(!setApp("exp"))return}else paint();
  expGrantLoad().then(expRepaint);expCheckSoon();
}
function expNew(){expOpen({})}
function expFromCam(id,mode){
  const v=lv&&lv.id===id?lv:null,m=v?pbMoment(v):null,now=Date.now(),nm=expCamName(id);
  if(mode==="live")return expOpen({entry:"live",cams:[id],format:"jpg",from:`${i18n("живое видео · кадр")} «${nm}»`});
  if(mode==="frame")return expOpen({cams:[id],format:"jpg",periods:[{from:m||now-60e3,to:(m||now-60e3)+1000}],from:`${i18n("архив · кадр")} «${nm}»`});
  const t=v?.tl,sh=vwShown(t),win=m?{from:m-30e3,to:m+30e3}:sh.from&&sh.to-sh.from<=36e5?sh:{from:now-10*60e3,to:now-5*60e3};
  expOpen({cams:[id],periods:[win],from:`${i18n("архив · камера")} «${nm}»`});
}
// Закладка-отрезок — её границы, момент — ± limits.bookmarkPadSec (ADR-0117 доп. (1) п. 2), правится в форме
function expFromMark(id,mid){
  const m=(lv?.marks||[]).find(x=>x.id===mid);if(!m)return;
  const a=Date.parse(m.occurred),pad=(EXP_REF?.limits?.bookmarkPadSec||30)*1000;
  const per=m.type==="span"&&m.to?{from:a,to:Date.parse(m.to)}:{from:a-pad,to:a+pad};
  expOpen({entry:"bookmark",cams:[id],periods:[per],bookmarkId:m.id,bookmarkNote:m.note,comment:m.note,from:`${i18n("закладка")} «${m.note}» · ${tlDate(a)}`});
}
function expLoad(){
  const p=[];
  if(can("listExports"))p.push(API.get("/exports",{mine:true,limit:50}).then(r=>{expRows=r.items}).catch(e=>{expRows=[];toast(problemText(e))}));
  if(can("getExportGrant"))p.push(expGrantLoad());
  return Promise.all(p);
}
function expGrantLoad(){
  if(!can("getExportGrant"))return Promise.resolve();
  const ids=(expD?.cams||[]).map(c=>c.id).join(",");
  return API.get("/me/export",ids?{ids}:{}).then(g=>{expGrantV=g}).catch(()=>{});
}
function expRepaint(){if(app==="exp")expUI()}
function expTouched(){expCheckSoon();expRepaint()}
// Проверка без запуска — при каждой правке, с паузой: ошибки, перекодирование, оценка и имена файлов — с сервера
let expCheckSoon=function(){
  clearTimeout(expChkT);if(!expD||!can("checkExport"))return;
  if(!expD.cams.length){expChk=null;return}
  expChkT=setTimeout(()=>{
    const seq=++expChkSeq,d=expD;
    API.post("/exports/check",expBody(d)).then(r=>{if(seq===expChkSeq&&d===expD){expChk=r;expRepaint()}}).catch(e=>{if(seq===expChkSeq){expChk={ok:false,errors:[e?.problem||{code:"VALIDATION_FAILED",message:""}],files:[]};expRepaint()}});
  },250);
};
function expCheckSoonSet(f){return expCheckSoon=f}
// Поле формы: ключ из умолчаний живёт в adv, остальные — в самом заказе (правило монитора)
// Поля супервизора проверяются по уходу из поля, а не на каждую паузу: система проверяет пароль, и неполный ввод может запереть учётную запись
function expSupType(k,v){if(expD)expD[k]=v}
function expSet(k,v,repaint=true){
  if(!expD)return;
  if(k in EXP_DEF)expD.adv[k]=v;
  else{expD[k]=v;if(k==="name")expD.nameSet=true}
  if(k==="format"&&expFrame(expD)&&expD.tab==="special")expD.tab="main";
  if(repaint)expTouched();else expCheckSoon();
}
function expTabGo(t){if(expD){expD.tab=t;expPick=null;expRepaint()}}
function expPeriodSet(i,k,v){const ms=expTimeParse(v);if(!expD?.periods[i])return;if(ms>0)expD.periods[i][k]=ms;else toast(i18n("Время — в виде 26.10.2026 11:12:01"));expTouched()}
function expPeriodAdd(){const last=expD.periods[expD.periods.length-1]||{to:Date.now()};expD.periods.push({from:last.to-5*60e3,to:last.to});expTouched()}
function expPeriodDel(i){expD.periods.splice(i,1);if(expPick?.type==="cal")expPick=null;expTouched()}
// «Взять с таймлайна»: показанное на шкале «Просмотра» камеры, проигрываемый момент — ±30 с
function expGrab(){
  const v=lv&&expD.cams.some(c=>c.id===lv.id)?lv:null;if(!v?.tl)return;
  const m=pbMoment(v),p=m?{from:m-30e3,to:m+30e3}:vwShown(v.tl);
  expD.periods[expD.periods.length-1]=p;expD.from=i18n("архив · интервал на таймлайне");expTouched();
}
// Календарь: дни без записи выбрать нельзя. Сутки — у первой камеры, сервер называет их сам (recording-days)
function expCal(i,which){
  const same=expPick?.type==="cal"&&expPick.i===i&&expPick.which===which;
  if(same){expPick=null;return expRepaint()}
  const ms=expD.periods[i][which],t=new Date(ms);
  expPick={type:"cal",i,which,y:t.getFullYear(),m:t.getMonth()};expCalLoad();expRepaint();
}
function expCalMon(step){if(expPick?.type!=="cal")return;const t=new Date(expPick.y,expPick.m+step,1);expPick.y=t.getFullYear();expPick.m=t.getMonth();expCalLoad();expRepaint()}
function expCalLoad(){
  const id=expD?.cams[0]?.id,p=expPick;if(!id||!p||!can("getUnitRecordingDays"))return;
  const key=`${id}|${p.y}-${p.m}`;if(expDays[key])return;
  const d=x=>`${x.getFullYear()}-${exp2(x.getMonth()+1)}-${exp2(x.getDate())}`;
  expDays[key]={busy:true,days:{}};
  API.get(`/units/${id}/recording-days`,{from:d(new Date(p.y,p.m,1)),to:d(new Date(p.y,p.m+1,0))}).then(r=>{const o={};r.days.forEach(x=>o[x.date]=x.recorded);expDays[key]={days:o};expRepaint()}).catch(()=>{delete expDays[key]});
}
function expCalDay(day){
  const p=expPick;if(p?.type!=="cal")return;
  const per=expD.periods[p.i],cur=new Date(per[p.which]);
  per[p.which]=new Date(p.y,p.m,day,cur.getHours(),cur.getMinutes(),cur.getSeconds()).getTime();
  expPick=null;expTouched();
}
function expCalHtml(){
  const p=expPick,id=expD.cams[0]?.id,rec=id&&expDays[`${id}|${p.y}-${p.m}`],first=new Date(p.y,p.m,1),shift=(first.getDay()+6)%7,n=new Date(p.y,p.m+1,0).getDate();
  const cur=new Date(expD.periods[p.i][p.which]),today=new Date();
  let g=["Пн","Вт","Ср","Чт","Пт","Сб","Вс"].map(x=>`<span class="exp-cal-dow">${i18n(x)}</span>`).join("")+"<span></span>".repeat(shift);
  for(let day=1;day<=n;day++){
    const key=`${p.y}-${exp2(p.m+1)}-${exp2(day)}`,future=new Date(p.y,p.m,day)>today,ok=!future&&(!rec||rec.busy||rec.days[key]!==false);
    const on=cur.getFullYear()===p.y&&cur.getMonth()===p.m&&cur.getDate()===day;
    g+=`<button type="button" class="exp-cal-d" ${ok?onEv("click",["expCalDay",day]):"disabled"} aria-pressed="${on}" ${ok?"":`data-tip="${i18n("В этот день записей нет")}"`}>${day}</button>`;
  }
  const mon=new Date(p.y,p.m,1).toLocaleDateString(uiLang==="ru"?"ru-RU":"en-GB",{month:"long",year:"numeric"});
  return`<div class="exp-cal-row">${p.which==="to"?"<div></div>":""}<div class="exp-cal" data-exp-cal>
    <div class="exp-cal-top"><button type="button" class="btn s" aria-label="${i18n("Предыдущий месяц")}" ${onEv("click",["expCalMon",-1])}>${lu("chevron-left")}</button><span class="exp-cal-mon">${escHtml(mon)}</span><button type="button" class="btn s" aria-label="${i18n("Следующий месяц")}" ${onEv("click",["expCalMon",1])}>${lu("chevron-right")}</button></div>
    <div class="exp-cal-grid">${g}</div><p class="sub">${i18n("Нельзя выбрать дни без записи.")}</p></div></div>`;
}
// Выбор камер — поиск и список по серверам или папкам, флажками, как в мониторе («Серверы», «Группы»)
function expCamsPop(){
  if(expPick?.type==="cams"){expPick=null;return expRepaint()}
  expPick={type:"cams",tab:"srv",q:"",rows:null};expPickLoad();expRepaint();
}
function expPickLoad(){
  const p=expPick,seq=++expPickSeq;if(!p)return;
  // Камеры — все виды с профилем vms.camera/1, строки — как строки перечня базы (rowTrim): имя и сервер записи
  API.get("/units",Object.assign({implements:"vms.camera/1",limit:200},p.q.trim()?{q:p.q.trim()}:{})).then(r=>{if(seq===expPickSeq&&expPick===p){p.rows=r.items.map(u=>unitRec(rowTrim(u)));r.items.filter(x=>!find(x.uid)).forEach(hwAddRow);expRepaint()}}).catch(()=>{});
}
function expPickQ(v){if(!expPick)return;expPick.q=v;clearTimeout(expPick.t);expPick.t=setTimeout(expPickLoad,TYPE_PAUSE_MS)}
function expPickTab(t){if(expPick){expPick.tab=t;expRepaint()}}
function expCamTog(id,on){
  const max=EXP_REF?.limits?.maxCameras||16;
  if(on&&!expD.cams.some(c=>c.id===id)){if(expD.cams.length>=max)return toast(`${i18n("Не больше")} ${max}`);expD.cams.push({id,area:null})}
  if(!on)expD.cams=expD.cams.filter(c=>c.id!==id);
  expGrantLoad().then(expRepaint);expTouched();
}
function expCamAll(){
  const f=selFolder&&folderById(selFolder);if(!f)return;
  f.items.filter(id=>handCam(find(id)?.n)).forEach(id=>expCamTog(id,true));
}
function expPickHtml(){
  const p=expPick,rows=p.rows;
  let list="";
  if(!rows)list=`<p class="sub" style="padding:12px">${i18n("Загрузка…")}</p>`;
  else{
    const groups=new Map(),add=(k,ic,r)=>{if(!groups.has(k))groups.set(k,{ic,list:[]});groups.get(k).list.push(r)};
    if(p.tab==="srv")rows.forEach(r=>add(r.serverId?srvName(r.serverId):i18n("Без сервера"),"server",r));
    else{const fl=flatFolders();rows.forEach(r=>{const fs=fl.filter(f=>f.items.includes(r.id));if(fs.length)fs.forEach(f=>add(f.name,"folder",r));else add(i18n("Без папки"),"folder",r)})}
    groups.forEach((g,k)=>{list+=`<div class="exp-tg"><span class="ici">${lu(g.ic)}</span>${escHtml(k)}<span class="sub">${g.list.length}</span></div>`+g.list.map(r=>`<label class="exp-ti"><input type="checkbox" ${expD.cams.some(c=>c.id===r.id)?"checked":""} ${onEv("change",["expCamTog",r.id,onEv.checked])}><span class="ici">${lu("cctv")}</span>${escHtml(r.name)}</label>`).join("")});
    if(!groups.size)list=`<p class="sub" style="padding:12px">${i18n("Ничего не найдено")}</p>`;
  }
  const fo=selFolder&&folderById(selFolder);
  return`<div class="exp-pop" data-exp-pop="cams"><div class="exp-pop-top"><input type="search" data-exp-pick-q value="${escHtml(p.q)}" placeholder="${i18n("Поиск камеры")}" aria-label="${i18n("Поиск камеры")}" ${onEv("input",["expPickQ",onEv.value])}></div>
    <div class="tabs exp-pop-tabs" role="tablist">${[["srv","Серверы"],["grp","Папки"]].map(([k,l])=>`<button type="button" role="tab" class="tab ${p.tab===k?"on":""}" aria-selected="${p.tab===k}" ${onEv("click",["expPickTab",k])}>${i18n(l)}</button>`).join("")}</div>
    <div class="exp-pop-list">${list}</div>
    <div class="exp-pop-foot">${fo?`<button type="button" class="btn s" ${onEv("click",["expCamAll"])}>${i18n("Все камеры папки")} «${escHtml(fo.name)}»</button>`:""}<span class="tfoot-gap"></span><button type="button" class="btn s pri" ${onEv("click",["expPickClose"])}>${i18n("Готово")}</button></div></div>`;
}
function expPickClose(){expPick=null;expRepaint()}
// Детекторы выбранных камер — для треков
function expTracksPop(){
  if(expPick?.type==="tracks"){expPick=null;return expRepaint()}
  expPick={type:"tracks"};
  expD.cams.forEach(c=>{if(expDets[c.id])return;expDets[c.id]=[];API.get("/units",{parentId:c.id,implements:"vms.detector/1",limit:100}).then(r=>{expDets[c.id]=r.items.map(u=>({id:u.uid,name:u.name}));expRepaint()}).catch(()=>{})});
  expRepaint();
}
function expTrackTog(id,on){const t=expD.adv.tracks,i=t.indexOf(id);if(on&&i<0)t.push(id);if(!on&&i>=0)t.splice(i,1);expTouched()}
function expTracksHtml(){
  let h="";
  expD.cams.forEach(c=>{const ds=expDets[c.id]||[];if(!ds.length)return;
    h+=`<div class="exp-tg"><span class="ici">${lu("cctv")}</span>${escHtml(expCamName(c.id))}</div>`+ds.map(x=>`<label class="exp-ti"><input type="checkbox" ${expD.adv.tracks.includes(x.id)?"checked":""} ${onEv("change",["expTrackTog",x.id,onEv.checked])}><span class="ici">${lu("scan-eye")}</span>${escHtml(x.name)}</label>`).join("")});
  return`<div class="exp-pop" data-exp-pop="tracks"><div class="exp-pop-list">${h||`<p class="sub" style="padding:12px">${i18n("У выбранных камер нет детекторов")}</p>`}</div>
    <div class="exp-pop-foot"><span class="tfoot-gap"></span><button type="button" class="btn s pri" ${onEv("click",["expPickClose"])}>${i18n("Готово")}</button></div></div>`;
}
function expCamName(id){const n=find(id)?.n;return n?locName(n):id}
// Имя камеры в заказе — ссылка: «Оборудование», карточка камеры, место прихода моргает
function expCamGo(id){
  openNode(id,{app:"hw"});
  // Камеры нет в кэше — openNode дочитает её и откроет сам: моргаем, когда запись прочитана и строка дерева есть
  if(find(id))return hwFlashLanding();
  hwEnsure([id]).then(()=>{if(find(id))hwFlashLanding()}).catch(()=>{});
}
function expAreaReset(i){if(expD.cams[i])expD.cams[i].area=null;expTouched()}
const expAreaText=a=>`${Math.round(a.w*100)} % ${i18n("ширины")}, ${Math.round(a.h*100)} % ${i18n("высоты")}`;
// Область кадра выбирают на самом видео «Просмотра» — рамкой, как в мониторе; форма называет её и даёт вернуть весь кадр
function expCropStart(id){
  const box=document.querySelector("#main [data-live-view]");if(!box)return;
  box.querySelector(".exp-crop-ov")?.remove();
  expCrop={id,area:null};
  const ov=document.createElement("div");ov.className="exp-crop-ov";ov.setAttribute("data-exp-crop","");
  ov.innerHTML=`<i class="exp-crop" hidden></i><div class="exp-crop-bar"><span>${i18n("Потяните мышью по кадру")}</span><button type="button" class="btn s pri" data-exp-crop-ok disabled ${onEv("click",["expCropOk"])}>${lu("download")}${i18n("Экспортировать область")}</button><button type="button" class="btn s" ${onEv("click",["expCropCancel"])}>${i18n("Отмена")}</button></div>`;
  ov.setAttribute("data-on-mousedown",JSON.stringify([["expCropDown",{$on:"event"}]]));
  box.appendChild(ov);
}
function expCropCancel(){document.querySelector("#main .exp-crop-ov")?.remove();expCrop=null}
function expCropDown(ev){
  if(ev.target.closest(".exp-crop-bar"))return;
  const ov=ev.currentTarget,r=ov.getBoundingClientRect(),cl=v=>Math.max(0,Math.min(1,v)),rect=ov.querySelector(".exp-crop");
  const x0=cl((ev.clientX-r.left)/r.width),y0=cl((ev.clientY-r.top)/r.height);ev.preventDefault();
  const mv=e=>{const x=cl((e.clientX-r.left)/r.width),y=cl((e.clientY-r.top)/r.height),k=v=>Math.round(v*1000)/1000;
    const a={x:k(Math.min(x0,x)),y:k(Math.min(y0,y)),w:k(Math.abs(x-x0)),h:k(Math.abs(y-y0))};
    rect.hidden=false;Object.assign(rect.style,{left:a.x*100+"%",top:a.y*100+"%",width:a.w*100+"%",height:a.h*100+"%"});
    if(expCrop)expCrop.area=a.w>.02&&a.h>.02?a:null;
    const ok=ov.querySelector("[data-exp-crop-ok]");if(ok)ok.disabled=!expCrop?.area};
  const up=()=>{document.removeEventListener("mousemove",mv);document.removeEventListener("mouseup",up)};
  document.addEventListener("mousemove",mv);document.addEventListener("mouseup",up);
}
function expCropOk(){
  const c=expCrop;if(!c?.area)return;
  const v=lv&&lv.id===c.id?lv:null,m=v?pbMoment(v):null,nm=expCamName(c.id);expCropCancel();
  if(m)expOpen({cams:[c.id],format:"jpg",periods:[{from:m,to:m+1000}],from:`${i18n("архив · область кадра")} «${nm}»`});
  else expOpen({entry:can("feature:exportLiveFrame")?"live":"archive",cams:[c.id],format:"jpg",from:`${i18n("живое видео · область кадра")} «${nm}»`});
  expD.cams[0].area=c.area;expCheckSoon();expRepaint();
}
// Ошибки — по полю: JSON Pointer начинается с пути поля формы
function expErrs(prefix,exact){return(expChk?.errors||[]).filter(e=>prefix===""?!e.field:typeof e.field==="string"&&(e.field===prefix||!exact&&e.field.startsWith(prefix+"/")))}
function expErrText(e){
  const p=e.params||{};
  return({PASSWORD_REQUIRED:i18n("Политика системы запрещает экспорт без пароля"),NO_RECORDING:i18n(e.field==="/at"?"В это время записи нет":"В выбранном периоде записи нет"),
    LIMIT_EXCEEDED:`${i18n("Предел")}: ${p.max??""} ${i18n({maxCameras:"камер",maxPeriods:"периодов",maxTotalSec:"с видео",maxFileMbMax:"МБ",maxActivePerUser:"активных выгрузок"}[p.limit]||"")}`,
    PERMISSION_DENIED:p.reason==="privacy"?(expGrantV?.refusal||e.message||i18n("Нет права на экспорт")):i18n(/^\/cameras\/\d+$/.test(e.field||"")?"Нет права на эту камеру":"Нет права на экспорт"),
    DEVICE_OFFLINE:i18n("Нет связи с камерой, поэтому нет живого кадра"),OTHER_CLUSTER:i18n("Камера другого кластера. Экспорт идёт через этот кластер"),
    VALIDATION_FAILED:i18n(/area$/.test(e.field||"")?"Область выходит за кадр или пустая":/\/to$/.test(e.field||"")?"Конец раньше начала":/\/from$/.test(e.field||"")?"Период в будущем":e.field==="/periods"?"Укажите период":e.field==="/at"?"Указать время кадра":"Проверьте поле"),
    NOT_SUPPORTED:i18n(e.field==="/cameras"?"Кадр — одной камеры":"Система этого не поддерживает"),BUSY:i18n("Слишком много активных выгрузок. Подождать или отменить выгрузку"),EXPORT_EXPIRED:i18n("Файл удалён по сроку"),
    SUPERVISOR_REQUIRED:i18n("Нужно подтверждение супервизора"),SUPERVISOR_REJECTED:i18n("Пользователь не найден, или пароль неправильный")}[e.code])||problemText({problem:e});
}
function expErrHtml(list){return list.map(e=>`<p class="exp-err" data-exp-err="${escHtml(e.field||"")}">${escHtml(expErrText(e))}</p>`).join("")}
const expMb=b=>b>=1e9?`${(b/1e9).toFixed(1)} ${i18n("ГБ")}`:b>=1e6?`${Math.round(b/1e6)} ${i18n("МБ")}`:`${Math.max(1,Math.round(b/1e3))} ${i18n("КБ")}`;
const expSecText=s=>s>=3600?`${Math.floor(s/3600)} ${i18n("ч")} ${Math.round(s%3600/60)} ${i18n("мин")}`:s>=60?`${Math.round(s/60)} ${i18n("мин")}`:`${s} ${i18n("с")}`;
const expSelHtml=(key,opts,cur,dis)=>`<select ${dis?"disabled":""} ${onEv("change",["expSet",key,onEv.value])}>${opts.map(([v,t])=>`<option value="${escHtml(v)}" ${String(v)===String(cur)?"selected":""}>${escHtml(i18n(t))}</option>`).join("")}</select>`;
const expNum=(key,v)=>`<input type="text" inputmode="decimal" class="exp-num" value="${escHtml(v)}" ${onEv("change",["expSet",key,onEv.value])}>`;
const expChk1=(key,on,label,dis)=>`<label class="chk"><input type="checkbox" ${on?"checked":""} ${dis?"disabled":""} ${onEv("change",["expSet",key,onEv.checked])}> ${i18n(label)}</label>`;
// Строка «подпись — поле», как .ln в карточках consolem; data-off гасит подпись вместе с полем
const expRow=(label,ctl,help,off)=>`<div class="ln exp-ln" ${off?"data-off":""}><div>${i18n(label)}${help?`<small>${i18n(help)}</small>`:""}</div>${ctl}</div>`;
// Имя файла: пока поле не тронули, собирается само — по ответу проверки
function expAutoName(){const f=expChk?.files?.[0]?.name;return f?f.replace(/\.[^.]+$/,""):""}
// ---- разделы ----
function expMainHtml(d){
  const f=expFmt(d),g=expGrantV,live=expLive(d),frame=expFrame(d),L=EXP_REF?.limits||{};
  const gDev=id=>(g?.devices||[]).find(x=>x.uid===id);
  const rows=d.cams.map((c,i)=>{const gd=gDev(c.id),no=gd&&!(live?gd.live:gd.archive);
    return`<div class="exp-cam" data-exp-cam="${escHtml(c.id)}"><span class="ici">${lu("cctv")}</span><button type="button" class="lk exp-cam-name" ${onEv("click",["expCamGo",c.id])}>${escHtml(expCamName(c.id))}</button>
      ${no?`<span class="pf-st bad">${i18n(live?"живой кадр нельзя":"нет права")}</span>`:""}
      ${live?"":`<button type="button" class="btn s" aria-label="${i18n("Убрать")} ${escHtml(expCamName(c.id))}" ${onEv("click",["expCamTog",c.id,false])}>${lu("x")}</button>`}</div>${expErrHtml(expErrs(`/cameras/${i}`))}`}).join("");
  const cams=card(live?"Камера":`${i18n("Камеры")}${d.cams.length>1?` · ${d.cams.length}`:""}`,`${rows}
    ${live?`<p class="sub">${i18n("Консоль берёт живой кадр с камеры, из которой вы открыли экспорт.")}</p>`:`<div class="exp-anchor"><button type="button" class="btn s" data-exp-cams-add ${onEv("click",["expCamsPop"])}>${lu("plus")}${i18n("Добавить камеры")}</button>${expPick?.type==="cams"?expPickHtml():""}</div>`}
    ${expErrHtml(expErrs("/cameras",true))}`,d.cams.length>1?`<span class="sub" style="font-weight:400">${i18n("до")} ${L.maxCameras||16}</span>`:"");
  let time="";
  if(!live){
    const calAt=(i,w)=>expPick?.type==="cal"&&expPick.i===i&&expPick.which===w;
    const dt=(i,w,inv)=>`<div class="exp-dt"><input value="${escHtml(expTimeText(d.periods[i][w]))}" ${inv?'aria-invalid="true"':""} aria-label="${i18n(w==="from"?"Начало":"Конец")}" ${onEv("change",["expPeriodSet",i,w,onEv.value])}><button type="button" class="btn s" aria-label="${i18n("Выбрать дату")}" aria-expanded="${calAt(i,w)}" ${onEv("click",["expCal",i,w])}>${lu("calendar-days")}</button></div>`;
    if(frame)time=card("Время кадра",`<div class="exp-per">${dt(0,"from")}</div>${calAt(0,"from")?expCalHtml():""}${expErrHtml(expErrs("/at"))}`);
    else{
      const multi=d.periods.length>1,canGrab=!!(lv?.tl&&d.cams.some(c=>c.id===lv.id));
      time=card(multi?`${i18n("Периоды")} · ${d.periods.length}`:"Период",d.periods.map((p,i)=>{const bad=expErrs(`/periods/${i}`);
        return`<div class="exp-per" data-exp-per="${i}">${dt(i,"from")}<span class="exp-dash">—</span>${dt(i,"to",bad.some(e=>/\/to$/.test(e.field)))}<span class="exp-dur">${expDurText(p)||"—"}</span>
          ${multi?`<button type="button" class="btn s" aria-label="${i18n("Убрать период")}" ${onEv("click",["expPeriodDel",i])}>${lu("x")}</button>`:""}</div>${expErrHtml(bad)}${calAt(i,"from")||calAt(i,"to")?expCalHtml():""}`}).join("")+
        `<div class="live-row" style="margin-top:8px">${canGrab?`<button type="button" class="btn s" ${onEv("click",["expGrab"])}>${i18n("Взять с таймлайна")}</button>`:""}${expOn("exportMultiPeriod")&&d.periods.length<(L.maxPeriods||32)?`<button type="button" class="btn s" data-exp-per-add ${onEv("click",["expPeriodAdd"])}>${lu("plus")}${i18n("Добавить период")}</button>`:""}</div>
        ${expErrHtml(expErrs("/periods",true))}`);
    }
  }
  const fmts=(EXP_REF?.formats||[]).filter(x=>x.entries.includes(live?"live":"archive")),grp=k=>fmts.filter(x=>x.kind===k);
  const fmtSel=`<select data-exp-format ${onEv("change",["expSet","format",onEv.value])}>${[["video","Видео"],["frame","Кадр"]].map(([k,l])=>grp(k).length?`<optgroup label="${i18n(l)}">${grp(k).map(x=>`<option value="${x.id}" ${x.id===d.format?"selected":""}>${x.id.toUpperCase()}</option>`).join("")}</optgroup>`:"").join("")}</select>`;
  const one=expMulti(d)&&!frame&&f?.singleFile==="tracks"&&expOn("exportSingleFile");
  const files=!expOneFile(d)&&d.cams.length>1?(expChk?.files||[]).map(x=>x.name):[];
  const zip=!!d.password&&f?.password==="zip";
  const area=d.cams.map((c,i)=>c.area?`<div class="nt exp-area-nt" data-exp-area><b>${i18n("Область кадра выделена")}</b> — ${escHtml(expCamName(c.id))}: ${escHtml(expAreaText(c.area))} — ${i18n("экспортируется только она")}. <button type="button" class="lk" ${onEv("click",["expAreaReset",i])}>${i18n("Весь кадр")}</button>${expErrHtml(expErrs(`/cameras/${i}/area`))}</div>`:"").join("");
  if(expErrs("/supervisor").length)d.supAsk=true; // Сервер спросил супервизора, а выдача прав устарела: поля остаются до конца заказа
  const sup=g?.supervisorRequired||d.supAsk?card("Подтверждение супервизора",`<div class="g"><div><label>${i18n("Логин супервизора")} <span class="exp-req">${i18n("обязательно")}</span></label><input value="${escHtml(d.supLogin)}" ${onEv("input",["expSupType","supLogin",onEv.value])} ${onEv("change",["expCheckSoon"])}></div>
      <div><label>${i18n("Пароль")}</label><input type="password" autocomplete="off" value="${escHtml(d.supPwd)}" ${onEv("input",["expSupType","supPwd",onEv.value])} ${onEv("change",["expCheckSoon"])}></div></div>
    ${expErrs("/supervisor").length?expErrHtml(expErrs("/supervisor")):`<p class="sub">${i18n("Экспорт этой камеры должен подтвердить второй пользователь с правом супервизора.")}</p>`}`):"";
  const file=card("Файл",`<div class="g"><div><label>${i18n("Формат")}</label>${fmtSel}</div>
      <div>${one?`<label>${i18n("Один файл")}</label><div class="ln ln-sw" style="padding:4px 0">${accSw(d.single,["expSet","single",!d.single],false,i18n("Один файл"))}<div>${i18n("Склеить")} ${d.cams.length} ${i18n(plural(d.cams.length,"камеру|камеры|камер"))} ${i18n("в один файл")}</div></div>`:""}</div>
      <div style="grid-column:1/-1"><label>${i18n("Имя файла")}</label><input data-exp-name value="${escHtml(d.nameSet?d.name:expAutoName())}" ${d.nameSet&&!d.name.trim()?'aria-invalid="true"':""} ${onEv("input",["expSet","name",onEv.value,false])} ${onEv("change",["expRepaint"])}>
        ${d.nameSet&&!d.name.trim()?`<p class="exp-err">${i18n("Имя файла не может быть пустым")}</p>`:files.length?`<p class="sub">${escHtml(files.slice(0,2).join(", "))}${files.length>2?` ${i18n("и ещё")} ${files.length-2}`:""}</p>`:""}${expErrHtml(expErrs("/name"))}</div>
      ${expOn("exportPassword")&&f&&f.password!=="none"&&!(g?.privacyForced&&g?.refusal)?`<div><label>${i18n("Пароль")}${g?.passwordRequired?` <span class="exp-req">${i18n("обязательно")}</span>`:""}</label><input type="password" autocomplete="new-password" data-exp-pass value="${escHtml(d.password)}" ${onEv("input",["expSet","password",onEv.value,false])}>
        ${expErrs("/password").length?expErrHtml(expErrs("/password")):`<p class="sub">${i18n(zip?"Вы получите файл в архиве .zip. Архив откроется только с этим паролем.":"Файл откроется только с этим паролем.")}</p>`}</div>`:"<div></div>"}
      <div><label>${i18n("Комментарий")}</label><textarea rows="2" data-exp-comment ${onEv("input",["expSet","comment",onEv.value,false])}>${escHtml(d.comment)}</textarea></div></div>
    ${expErrHtml(expErrs("/format").concat(expErrs("/singleFile")))}`);
  return cams+time+file+area+sup;
}
// Пять необязательных разделов: у каждого сводка изменённого — во всплывающей подсказке вкладки
function expGroups(d){
  const a=d.adv,f=expFmt(d),frame=expFrame(d),out=[],R=EXP_REF||{},lab=(list,id)=>(list.find(x=>x.id===id)||{}).label||id;
  let diff=[];const dd=(c,t)=>{if(c)diff.push(t)};
  // 1. Качество. У кадра работает только разрешение: кодек, сжатие и частота описывают поток, которого у кадра нет
  if(expOn("exportTranscode")){
    diff=[];dd(!frame&&a.codec!=="source",EXP_CODEC[a.codec]||a.codec);dd(!frame&&a.compression!=="default",lab(R.compression||[],a.compression));dd(a.resolution!=="source",lab(R.resolutions||[],a.resolution));dd(!frame&&+a.fps>1,`1/${a.fps}`);
    out.push({key:"quality",title:frame?"Качество кадра":"Качество видео",sum:diff,html:card(frame?"Качество кадра":"Качество видео",
      expRow("Видеокодек",expSelHtml("codec",(f?.codecs||["source"]).map(c=>[c,EXP_CODEC[c]||c]),a.codec,frame),"",frame)+
      expRow("Уровень сжатия",expSelHtml("compression",(R.compression||[]).map(x=>[x.id,x.label||x.id]),a.compression,frame),"",frame)+
      expRow(frame?"Разрешение кадра":"Разрешение видео",expSelHtml("resolution",(R.resolutions||[]).map(x=>[x.id,x.label||x.id]),a.resolution))+
      expRow("Частота кадров",expSelHtml("fps",(R.fpsDivisors||[1]).map(n=>[n,n===1?"Исходная":`1/${n} ${i18n("исходной")}`]),a.fps,frame),"",frame)+
      (frame?`<p class="sub">${i18n("Кодек, сжатие и частота кадров относятся к потоку. У кадра нет потока. Разрешение действует и для кадра.")}</p>`:"")+expErrHtml(expErrs("/quality")))});
  }
  // 2. Специальные опции — недоступны кадру
  const mic=d.cams.some(c=>find(c.id)?.n?.audioDeviceId),playerOk=!!f?.player&&expOn("exportPlayer");
  diff=[];dd(a.player&&playerOk,i18n("плеер"));dd(a.audio,i18n("звук"));dd(+a.maxmb!==(R.limits?.maxFileMbDefault||4000),`${i18n("макс.")} ${a.maxmb} ${i18n("МБ")}`);dd(+a.thin>0,`${i18n("прореживание")} ${a.thin} ${i18n("кадр/с")}`);dd(+a.speed!==1,`${i18n("скорость")} ${a.speed}×`);
  out.push({key:"special",title:"Специальные опции",off:frame,sum:diff,html:card("Специальные опции",
    `<div class="exp-ln">${expChk1("player",a.player&&playerOk,"Добавить плеер",!playerOk)}</div>${playerOk?"":`<p class="sub">${i18n("В веб-выгрузке нет плеера. Файлы MKV и MP4 открывают обычные плееры.")}</p>`}
    ${expOn("exportAudio")&&mic?`<div class="exp-ln">${expChk1("audio",a.audio,"Экспортировать звук")}</div><p class="sub">${i18n("У выбранных камер есть микрофон. Если микрофона нет, консоль не показывает эту настройку.")}</p>`:""}
    ${expRow("Максимальный размер файла, МБ",expNum("maxmb",a.maxmb))}
    ${expOn("exportTranscode")?expRow("Прореживание, кадр/с",expNum("thin",a.thin),"0 — без прореживания: файл получает все кадры архива.")+expRow("Скорость видео",expNum("speed",a.speed)):""}
    ${expErrHtml(expErrs("/special"))}`)});
  // 3. Выделение: треки детекторов и маркеры закладок
  if(expOn("exportTracks")){
    diff=[];dd(a.tracks.length,`${a.tracks.length} ${i18n(plural(a.tracks.length,"детектор|детектора|детекторов"))}`);dd(a.marks,i18n("маркеры закладок"));
    out.push({key:"tracks",title:"Выделение",sum:diff,html:card("Выделение",
      expRow("Треки видеоаналитики",`<div class="exp-anchor"><button type="button" class="btn s" ${onEv("click",["expTracksPop"])}>${a.tracks.length?`${i18n("Выбрано")}: ${a.tracks.length}`:i18n("Выбрать детекторы")}</button>${expPick?.type==="tracks"?expTracksHtml():""}</div>`,"Консоль рисует треки в кадре там, где детектор нашёл объект. Поэтому треки работают и для JPG и PDF.")+
      `<div class="exp-ln">${expChk1("marks",a.marks,"Добавить маркеры закладки")}</div>${expErrHtml(expErrs("/highlight"))}`)});
  }
  // 4. Конфиденциальность. Нет права смотреть без маски — раздела нет, маску ставит сервер
  if(expOn("exportPrivacy")&&!expGrantV?.privacyForced){
    diff=[];dd(a.hide!=="none",i18n(EXP_HIDE[a.hide]).toLowerCase());
    out.push({key:"privacy",title:"Конфиденциальность",sum:diff,html:card("Конфиденциальность",
      expRow("Скрыть обнаруженные объекты",expSelHtml("hide",(R.privacyModes||["none"]).map(m=>[m,EXP_HIDE[m]||m]),a.hide),"У вас есть право снимать маску. Без этого права консоль не показывает раздел, и маска остаётся включённой.")+expErrHtml(expErrs("/privacy")))});
  }
  // 5. Титры. У кадра и у формата без дорожки субтитров — только вшитые
  if(expOn("exportTitles")){
    const soft=!frame&&!!f?.softTitles,overOpts=soft?[["soft","Программные титры"],["burned","Вшитые титры"]]:[["burned","Вшитые титры"]];
    diff=[];(R.titleFields||[]).forEach(k=>dd(a.titles.includes(k)!==EXP_DEF.titles.includes(k),i18n(EXP_TITLE[k]||k).toLowerCase()));dd(a.over!=="soft"||!soft,i18n(soft?EXP_OVER[a.over]:"Вшитые титры").toLowerCase());dd(a.src,i18n("титры источника событий"));
    const fonts=(R.fonts||[]).flatMap(x=>x.sizes.map(s=>[`${x.id}|${s}`,`${x.id}, ${s}`]));
    out.push({key:"titles",title:"Титры",sum:diff,html:card("Основные титры",`<div class="exp-checks">${(R.titleFields||[]).map(k=>`<label class="chk"><input type="checkbox" ${a.titles.includes(k)?"checked":""} ${onEv("change",["expTitleTog",k])}> ${i18n(EXP_TITLE[k]||k)}</label>`).join("")}</div>
        <div class="g" style="margin-top:10px"><div><label>${i18n("Шрифт")}</label>${expSelHtml("font",fonts,a.font)}</div>
          <div><label>${i18n("Цвет и фон")}</label><div class="live-row"><input type="color" class="exp-swatch" value="${a.color}" aria-label="${i18n("Цвет шрифта")}" ${onEv("change",["expSet","color",onEv.value])}><input type="color" class="exp-swatch" value="${a.bg}" aria-label="${i18n("Цвет фона")}" ${onEv("change",["expSet","bg",onEv.value])}><span class="sub">${i18n("фон")} ${escHtml(a.alpha)} %</span></div></div></div>
        ${expRow("Прозрачность фона, %",expNum("alpha",a.alpha))}
        ${expRow("Способ наложения",expSelHtml("over",overOpts,soft?a.over:"burned",!soft),soft?"":frame?"Для JPG и PDF есть только вшитые титры. Программные титры находятся в дорожке контейнера, а у кадра нет дорожки.":"У этого формата нет дорожки субтитров. Есть только вшитые титры.",!soft)}
        ${expErrHtml(expErrs("/titles"))}`)+
      (expOn("exportEventTitles")?card("Титры источника событий",`<div class="exp-ln">${expChk1("src",a.src,"Добавить титры источника событий")}</div>${a.src?expRow("Способ наложения",expSelHtml("srcOver",overOpts,soft?a.srcOver:"burned",!soft),"",!soft):""}`):"")});
  }
  return out;
}
function expTitleTog(k){const t=expD.adv.titles,i=t.indexOf(k);if(i<0)t.push(k);else t.splice(i,1);expTouched()}
function expSections(d){
  const frame=expFrame(d),n=d.cams.length;
  const main={key:"main",title:"Основное",sum:[expLive(d)?i18n("живой кадр"):`${i18n(frame?"кадр":"видео")} · ${n} ${i18n(plural(n,"камера|камеры|камер"))}`,d.format.toUpperCase()],html:expMainHtml(d)};
  return[main].concat(expGroups(d));
}
function expFormUI(){
  const d=expD,sec=expSections(d),errs=expChk?.errors||[],bad=new Set(errs.map(e=>EXP_TAB_OF(e.field||"")));
  if(d.nameSet&&!d.name.trim())bad.add("main");
  const cur=sec.find(s=>s.key===d.tab&&!s.off)||sec[0];d.tab=cur.key;
  const tabs=sec.map(s=>{const sum=s.off?`${i18n("недоступно для")} ${d.format.toUpperCase()}`:s.sum.length?s.sum.join(" · "):i18n("По умолчанию");
    return`<button type="button" class="tab ${s.key===cur.key?"on":""}" role="tab" aria-selected="${s.key===cur.key}" data-exp-tab="${s.key}" data-tip="${escHtml(sum)}" ${s.off?"disabled":""} ${onEv("click",["expTabGo",s.key])}>${i18n(s.title)}${bad.has(s.key)?`<span class="exp-tdot" aria-label="${i18n("есть ошибка")}"></span>`:s.key!=="main"&&s.sum.length&&!s.off?` <span class="acc-tabcnt">${s.sum.length}</span>`:""}</button>`}).join("");
  const g=expGrantV,denied=g&&!g.allowed?`<div class="nt bk-warn" data-exp-denied><b>${i18n("Экспорт запрещён")}</b> — ${i18n("у вашей роли нет права на экспорт. Форму можно посмотреть, но в ней нет кнопок экспорта.")}</div>`:g?.refusal?`<div class="nt bk-warn">${escHtml(g.refusal)}</div>`:"";
  const c=expChk,frame=expFrame(d),allowed=!(g&&!g.allowed)&&can("createExport");
  const blocked=!d.cams.length||(c&&!c.ok)||(d.nameSet&&!d.name.trim());
  const general=expErrs("").concat(errs.filter(e=>e.field&&!/^\/(cameras|periods|at|format|password|singleFile|name|quality|special|titles|highlight|privacy|supervisor)/.test(e.field)));
  const sumT=!d.cams.length?i18n("Добавить минимум одну камеру"):!c?i18n("Проверка…"):!c.ok?`${i18n("Есть ошибки")}: ${(c.errors||[]).length}`:
    [c.estimate?`${i18n("около")} ${expMb(c.estimate.bytes)}, ${expSecText(c.estimate.sec)}`:"",c.transcode?i18n("с перекодированием"):frame?"":i18n("без перекодирования")].filter(Boolean).join(" · ");
  const foot=`<div class="main-actions bk-foot" data-exp-foot><span class="sub bk-foot-text" data-exp-sum>${escHtml(sumT)}</span>${general.length?`<span class="exp-err">${escHtml(general.map(expErrText).join("; "))}</span>`:""}<span class="tfoot-gap"></span>
    <button type="button" class="btn s" ${onEv("click",["expCancelForm"])}>${i18n("Отмена")}</button>
    ${allowed&&frame&&d.cams.length===1&&(EXP_REF?.formats||[]).some(x=>x.id==="pdf")?`<button type="button" class="btn s" ${blocked?"disabled":""} ${onEv("click",["expGo","print"])}>${i18n("Печать")}</button>`:""}
    ${allowed&&expOn("exportCloud")&&(EXP_REF?.destinations||[]).includes("cloud")?`<button type="button" class="btn s" ${blocked?"disabled":""} ${onEv("click",["expGo","cloud"])}>${i18n("В облако")}</button>`:""}
    ${allowed?`<button type="button" class="btn s pri" data-exp-go ${blocked?"disabled":""} ${onEv("click",["expGo","local"])}>${i18n("Экспорт")}</button>`:""}</div>`;
  paintMain(mainHd(`${lu("download")} ${i18n("Экспорт")}`,i18n("Новая выгрузка"),d.from||"",tabs)+`<div class="sc">${denied}${cur.html}</div>`+foot);
}
function expCancelForm(){expD=expDraftNew({});expChk=null;expPick=null;expRepaint()}
function expGo(how){
  const d=expD;if(!d)return;
  const b=expBody(d);b.idempotencyKey=`exp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,8)}`;
  if(how==="cloud")b.destination="cloud";
  if(how==="print"){b.format="pdf";b.mode="frame";if(b.titles)b.titles.overlay="burned"}
  API.post("/exports",b).then(x=>{
    expRows=[x].concat((expRows||[]).filter(r=>r.id!==x.id));expSel=x.id;expD=null;expChk=null;expPick=null;
    if(how==="print")expPrintWait.add(x.id);
    paint();
  }).catch(e=>{
    const p=e?.problem;
    if(p?.field){expChk={ok:false,errors:[p],files:expChk?.files||[]};d.tab=EXP_TAB_OF(p.field);expRepaint()}
    toast(p?expErrText(p):problemText(e));
  });
}
// «Печать» — кадровое задание PDF: готово — файл открывается, печатает браузер (своей операции нет, ADR-0117 § 7)
const expPrintWait=new Set();
// Задание: ход, части, файлы
function expRowOf(id){return(expRows||[]).find(r=>r.id===id)}
function expJobTitle(x){
  const r=x.request||{},n=(r.cameras||[]).length,first=r.cameras?.[0]?.uid;
  return`${first?expCamName(first):"—"}${n>1?` +${n-1}`:""} · ${r.mode==="frame"?i18n(r.source==="live"?"живой кадр":"кадр"):i18n("видео")} ${String(r.format||"").toUpperCase()}`;
}
function expWhen(x){const p=x.parts?.[0];return p?.at?tlDate(Date.parse(p.at)):p?.from?`${tlDate(Date.parse(p.from))}–${tlClock(Date.parse(p.to))}`:""}
function expJobHtml(x){
  const run=x.state==="queued"||x.state==="running",bad=x.parts.some(p=>p.state==="fail"||p.state==="cancel");
  const parts=x.parts.map(p=>`<tr data-exp-part="${escHtml(p.uid)}"><td>${escHtml(expCamName(p.uid))}</td><td>${escHtml(p.at?tlDate(Date.parse(p.at)):p.from?`${tlDate(Date.parse(p.from))}–${tlClock(Date.parse(p.to))}`:"")}</td>
    <td><span class="pf-st ${p.state==="ok"?"ok":p.state==="fail"?"bad":""}">${i18n(EXP_PART[p.state]||p.state)}${p.state==="run"?` ${p.percent}%`:""}</span>${p.code?` <span class="sub">${i18n(EXP_PART_CODE[p.code]||p.code)}</span>`:""}${p.partial?` <span class="sub">${i18n("с пропусками: выгружено то, что есть")}</span>`:""}</td></tr>`).join("");
  const files=x.files.map(f=>`<tr data-exp-file="${escHtml(f.id)}"><td>${escHtml(f.name)}</td><td>${expMb(f.sizeBytes)}</td><td><span class="sub">${i18n("до")} ${escHtml(tlDate(Date.parse(f.expiresAt)))}</span></td>
    <td class="ca-x">${can("getExportFileLink")?`<button type="button" class="btn s pri" ${onEv("click",["expFile",x.id,f.id])}>${lu("download")}${i18n("Скачать")}</button>`:""}</td></tr>`).join("");
  const r=x.request||{},facts=[r.comment?`${i18n("Комментарий")}: ${escHtml(r.comment)}`:"",x.transcode?i18n("с перекодированием"):"",(r.cameras||[]).some(c=>c.area)?i18n("с областью кадра"):"",x.enforced?.password?i18n("пароль по политике"):"",x.retryOf?i18n("повтор неудачных"):""].filter(Boolean).join(" · ");
  return card("Ход",`<div class="exp-bar" role="progressbar" aria-valuenow="${x.progress.percent}" aria-valuemin="0" aria-valuemax="100"><i style="width:${x.progress.percent}%"></i></div>
      <div class="live-row"><span class="pf-st ${x.state==="done"?"ok":x.state==="failed"?"bad":""}" data-exp-state="${x.state}">${i18n(EXP_STATE[x.state]||x.state)}</span><span class="sub">${x.progress.percent}% · ${x.progress.done} ${i18n("из")} ${x.progress.total}</span>
      ${run&&can("cancelExport")?`<button type="button" class="btn s" data-exp-cancel ${onEv("click",["expCancel",x.id])}>${i18n("Отменить")}</button>`:""}
      ${!run&&bad&&can("retryExport")?`<button type="button" class="btn s" data-exp-retry ${onEv("click",["expRetry",x.id])}>${i18n("Повторить неудачные")}</button>`:""}
      ${!run&&can("createExport")?`<button type="button" class="btn s" ${onEv("click",["expAgain",x.id])}>${i18n("Ещё раз с этими настройками")}</button>`:""}
      ${!run&&can("deleteExport")?`<button type="button" class="btn s" ${pendingDelHas("exp:"+x.id)?"disabled":""} ${onEv("click",["expDel",x.id])}>${lu("trash")}${i18n("Удалить")}</button>`:""}</div>
      <p class="sub">${i18n("Создано")} ${escHtml(tlDate(Date.parse(x.createdAt)))} · ${escHtml(x.by)}${facts?` · ${facts}`:""}</p>`)
    +card("Части",`<table class="ca-tbl"><thead><tr><th>${i18n("Камера")}</th><th>${i18n("Время")}</th><th>${i18n("Состояние")}</th></tr></thead><tbody>${parts}</tbody></table>`)
    +(files?card("Файлы",`<table class="ca-tbl"><tbody>${files}</tbody></table><p class="sub">${i18n("Консоль получает ссылку перед скачиванием. Ссылка действует недолго")}</p>`):x.state==="expired"?card("Файлы",`<p class="sub">${i18n("Файлы удалены по сроку")}</p>`):"");
}
function expUI(){
  if(expSel!=="new"&&!expRowOf(expSel))expSel="new";
  if(expSel==="new"){if(!expD){expD=expDraftNew({});expCheckSoon()}return expFormUI()}
  const x=expRowOf(expSel);
  paintMain(mainHd(`${lu("download")} ${i18n("Экспорт")}`,escHtml(expJobTitle(x)),"")+`<div class="sc">${expJobHtml(x)}</div>`);
}
function treeExp(){
  const q=qval(),rows=(expRows||[]).filter(x=>matchesText(q,expJobTitle(x)));
  const st=x=>x.state==="done"?"ok":x.state==="failed"?"bad":x.state==="running"||x.state==="queued"?"run":"";
  return`<div class="n ${expSel==="new"?"on":""}" data-go="exp:new" ${onEv("click",["expPick1","new"])}><span class="tw"></span><span class="ici">${lu("plus")}</span><span class="nm">${i18n("Новая выгрузка")}</span></div>`
    +rows.map(x=>`<div class="n ${expSel===x.id?"on":""}" data-go="exp:${escHtml(x.id)}" ${onEv("click",["expPick1",x.id])}><span class="tw"></span><span class="ici">${lu(x.request?.mode==="frame"?"scan-eye":"download")}</span><span class="nm">${hlText(expJobTitle(x),q)}<small class="sub"> ${escHtml(expWhen(x))}</small></span>${pendingDelHas("exp:"+x.id)?`<span class="bd off">${i18n("удаляется")}</span>`:""}<span class="exp-dot ${st(x)}" data-tip="${escHtml(i18n(EXP_STATE[x.state]||x.state))}">${x.state==="running"||x.state==="queued"?`${x.progress.percent}%`:""}</span></div>`).join("")
    +(expRows&&!expRows.length?`<p class="sub" style="padding:8px 12px">${i18n("Выгрузок пока нет")}</p>`:"");
}
function expPick1(id){expSel=id;if(id==="new"&&!expD){expD=expDraftNew({});expCheckSoon()}paint()}
function expCancel(id){API.post(`/exports/${id}/cancel`,{}).then(expUpsert).catch(e=>toast(problemText(e)))}
function expRetry(id){
  // Права нужны на камеры этого заказа: expGrantV — про камеры черновика
  const ids=(expRowOf(id)?.parts||[]).filter(p=>p.state==="fail"||p.state==="cancel").map(p=>p.uid).join(",");
  const load=can("getExportGrant")?API.get("/me/export",ids?{ids}:{}).catch(()=>expGrantV):Promise.resolve(expGrantV);
  return load.then(g=>expRetryAsk(id,g,{}));
}
// force — что спросил сервер в прошлой попытке, если выдача прав этого не обещала
function expRetryAsk(id,g,force){
  const x=expRowOf(id),needPw=force.pw||!(g?.privacyForced&&g?.refusal)&&(g?.passwordRequired||!!x?.enforced?.password),needSup=force.sup||!!g?.supervisorRequired||!!x?.supervisedBy;
  const go=b=>API.post(`/exports/${id}/retry-failed`,b).then(n=>{expUpsert(n);expSel=n.id;paint()}).catch(e=>{
    toast(e?.problem?expErrText(e.problem):problemText(e));
    const f=e?.problem?.field;
    if(f==="/supervisor"||f==="/password")expRetryAsk(id,g,{pw:needPw||f==="/password",sup:needSup||f==="/supervisor"});
  });
  if(!needPw&&!needSup)return go({});
  const val=k=>document.getElementById(k)?.value||"";
  askConfirm("Повторить неудачные",`${needPw?`<div><label>${i18n("Пароль")}</label><input type="password" id="expRetryPw" autocomplete="new-password"></div>`:""}${needSup?`<div><label>${i18n("Логин супервизора")}</label><input id="expRetrySupLogin" autocomplete="off"></div><div><label>${i18n("Пароль супервизора")}</label><input type="password" id="expRetrySupPwd" autocomplete="off"></div>`:""}`,"","Повторить",()=>{
    const b={},pw=val("expRetryPw"),l=val("expRetrySupLogin"),s=val("expRetrySupPwd");
    if(pw)b.password=pw;
    if(l&&s)b.supervisor={login:l,password:s};
    go(b);
  },{html:true});
}
function expAgain(id){
  const x=expRowOf(id),r=x?.request;if(!r)return;
  expD=expDraftOf(r,i18n("повтор выгрузки"));expSel="new";expChk=null;paint();expCheckSoon();expGrantLoad().then(expRepaint);
}
// Заказ по телу ExportCreate: повтор выгрузки и план ассистента (AssistEvent.export) заполняют форму одинаково
function expDraftOf(r,from){
  const per=r.periods?r.periods.map(p=>({from:Date.parse(p.from),to:Date.parse(p.to)})):r.at?[{from:Date.parse(r.at),to:Date.parse(r.at)+1000}]:undefined;
  const d=expDraftNew({entry:r.source==="live"?"live":r.bookmarkId?"bookmark":"archive",cams:r.cameras.map(c=>c.uid),format:r.format,comment:r.comment||"",bookmarkId:r.bookmarkId,periods:per,from});
  r.cameras.forEach((c,i)=>{if(c.area)d.cams[i].area=c.area});
  if(r.name){d.name=r.name;d.nameSet=true}if(r.singleFile!=null)d.single=r.singleFile;
  const q=r.quality||{},a=d.adv;Object.assign(a,{codec:q.codec||"source",compression:q.compression||"default",resolution:q.resolution||"source",fps:q.fpsDivisor||1,thin:q.maxFps||0,speed:q.speed||1});
  if(r.special){a.audio=!!r.special.audio;a.player=!!r.special.player;if(r.special.maxFileMb)a.maxmb=r.special.maxFileMb}
  if(r.highlight){a.tracks=(r.highlight.detectorIds||[]).slice();a.marks=!!r.highlight.bookmarks}
  if(r.privacy)a.hide=r.privacy.mode;
  if(r.titles){const t=r.titles;a.titles=(t.fields||[]).slice();a.over=t.overlay||"soft";if(t.color)a.color=t.color;if(t.background)a.bg=t.background;if(t.backgroundAlpha!=null)a.alpha=t.backgroundAlpha;if(t.font)a.font=`${t.font.family}|${t.font.size}`;if(t.eventSource?.on){a.src=true;a.srcOver=t.eventSource.overlay||"soft"}}
  return d;
}
// План ассистента: форма с заказом, проверка /exports/check — ошибки у своих полей; пароль и супервизора вводит человек
function expFromAssist(r){
  if(!r)return;
  expD=expDraftOf(r,i18n("ассистент"));expSel="new";expChk=null;expPick=null;
  if(app!=="exp"){if(!setApp("exp"))return}else paint();
  expGrantLoad().then(expRepaint);expCheckSoon();
}
// Удаление — с вводом числа и отсчётом в тосте (правила интерфейса): до конца отсчёта на сервере ничего не уходит
function expDel(id){
  const x=expRowOf(id);if(!x)return;
  if(pendingDelHas("exp:"+id)){toast("Консоль удалит выгрузку после отсчёта. Чтобы отменить, нажать «Отменить» в уведомлении");return}
  askConfirm("Удалить выгрузку","Консоль удалит задание и его файлы навсегда.","Останутся камеры и их записи. После подтверждения консоль покажет отсчёт и кнопку «Отменить».","Удалить",()=>expDelRun(id),{typeCount:1});
}
function expDelRun(id){
  const x=expRowOf(id),name=x?expJobTitle(x):id;
  if(pendingDelHas("exp:"+id))return;
  // Очередь удаления: на время отсчёта задание помечено в дереве и закрыто для действий
  scheduleDelete(["exp:"+id],{label:`«${name}»`,commit:()=>{
    API.del(`/exports/${id}`).then(()=>{expRows=(expRows||[]).filter(r=>r.id!==id);if(expSel===id)expSel="new";paint()}).catch(e=>{toast(problemText(e));paint()});
  }});
  expRepaint();
}
// Скачать: ссылка — непосредственно перед скачиванием, у неё короткий срок. Стенд отдаёт stub:// — сохраняем памятку вместо видео
function expFile(id,fid,open){
  API.post(`/exports/${id}/files/${encodeURIComponent(fid)}/link`,{}).then(l=>{
    const x=expRowOf(id),f=x?.files.find(y=>y.id===fid),a=document.createElement("a");
    if(/^stub:/.test(l.url)){
      const txt=`${i18n("Тестовый стенд. Настоящего видео нет.")}\n${f?.name||""}\n${l.url}\n`;
      a.href=URL.createObjectURL(new Blob([txt],{type:"text/plain"}));a.download=`${f?.name||"export"}.txt`;
      setTimeout(()=>URL.revokeObjectURL(a.href),5000);
    }else if(open){a.href=l.url;a.target="_blank";a.rel="noopener"}else{a.href=l.url;a.download=f?.name||""}
    document.body.appendChild(a);a.click();a.remove();
  }).catch(e=>toast(e?.problem?.code==="EXPORT_EXPIRED"?i18n("Файл удалён по сроку"):problemText(e)));
}
function expUpsert(x){
  if(!x?.id)return;
  const i=(expRows||[]).findIndex(r=>r.id===x.id);
  if(i<0)expRows=[x].concat(expRows||[]);else expRows[i]=x;
  if(expPrintWait.has(x.id)&&x.state!=="queued"&&x.state!=="running"){expPrintWait.delete(x.id);if(x.files[0])expFile(x.id,x.files[0].id,true)}
  if(app==="exp"){renderTreeSoon();if(expSel===x.id)expUI()}
}
// Поток: ход и итог приходят только автору; истина — GET, поэтому итог перечитывается
function expOnEvent(m){
  if(m.type==="export.progress"){const x=expRowOf(m.entityId);if(x){x.progress=m.payload.progress;if(m.payload.parts)x.parts=m.payload.parts;x.state="running";expUpsert(x)}return}
  if(m.type==="export.finished"||m.type==="entity.created"||m.type==="entity.changed"){
    if(!can("getExport"))return;
    API.get(`/exports/${m.entityId}`).then(x=>{expUpsert(x);if(m.type==="export.finished"&&x.state==="done"&&app!=="exp")toast(`${i18n("Экспорт готов")}: ${expJobTitle(x)}`)}).catch(()=>{});
    return;
  }
  if(m.type==="entity.deleted"){expRows=(expRows||[]).filter(r=>r.id!==m.entityId);if(expSel===m.entityId)expSel="new";if(app==="exp")paint()}
}
// ── Отметки: только создать и смотреть ────────────────────────────────────
function marksLoad(v){
  const t=v.tl;if(!can("listUnitBookmarks")||!t)return;
  API.get(`/units/${v.id}/bookmarks`,{from:new Date(t.from).toISOString(),limit:200}).then(r=>{if(lv===v){v.marks=r.items;viewFill()}}).catch(e=>{if(lv===v&&e?.status===403){v.marks=[];v.marksDenied=true;viewFill()}});
}
// Закладка — момент или отрезок: у отрезка конец через столько секунд от момента
let markType="moment",markLen=30;
function markTypeSet(t){markType=t;viewFill()}
function markLenSet(v){markLen=Math.max(1,+v||30)}
function markAdd(){
  const v=lv,inp=document.querySelector("#main [data-mark-note]");if(!v||!inp)return;
  const note=inp.value.trim();if(!note)return toast(i18n("Напишите заметку"));
  const m=pbMoment(v),at=m||Date.now(),body=m?{note,occurred:new Date(m).toISOString()}:{note};
  if(markType==="span"){body.type="span";if(!m){body.occurred=new Date(at-markLen*1000).toISOString();body.to=new Date(at).toISOString()}else body.to=new Date(at+markLen*1000).toISOString()}
  API.post(`/units/${v.id}/bookmarks`,body).then(()=>{inp.value="";if(lv===v)marksLoad(v)}).catch(e=>toast(problemText(e,find(v.id)?.n)));
}
function marksCardHtml(v){
  if(!can("listUnitBookmarks"))return"";
  const rows=(v.marks||[]).map(m=>`<li class="tl-go" data-mark="${escHtml(m.id)}" ${onEv("click",["pbEvent",Date.parse(m.occurred)])}><span class="sub">${escHtml(tlDate(Date.parse(m.occurred)))}${m.type==="span"&&m.to?`–${escHtml(tlClock(Date.parse(m.to)))}`:""}</span> ${escHtml(m.note)} <span class="sub">${escHtml(m.by)}</span>${can("createExport")?` <button type="button" class="lk" data-mark-exp ${onEv("click",onEv.stop,["expFromMark",v.id,m.id])}>${i18n("Экспорт")}</button>`:""}</li>`).join("");
  return`${rows?`<ul class="tl-ev">${rows}</ul>`:`<p class="sub">${i18n(v.marksDenied?"Отметки недоступны":"За этот период отметок нет")}</p>`}
    ${can("createUnitBookmark")&&!v.marksDenied?`<div class="live-row"><input data-mark-note maxlength="500" placeholder="${i18n("Что вы видите")}" aria-label="${i18n("Заметка")}"><select data-mark-type aria-label="${i18n("Тип закладки")}" ${onEv("change",["markTypeSet",onEv.value])}><option value="moment" ${markType==="moment"?"selected":""}>${i18n("Момент")}</option><option value="span" ${markType==="span"?"selected":""}>${i18n("Отрезок")}</option></select>${markType==="span"?`<label>${i18n("длиной, с")} <input type="number" min="1" style="width:80px" data-mark-len value="${markLen}" ${onEv("change",["markLenSet",onEv.value])}></label>`:""}<button type="button" class="btn s" data-mark-add ${onEv("click",["markAdd"])}>${i18n("Отметить")}</button></div>`:""}`;
}
// Закладка «Просмотр»: разметка карт постоянна, данные пишет viewFill, поэтому приход ответа не перерисовывает видео
function viewFill(){
  const v=lv;if(!v||!document.querySelector("#main [data-live-view]"))return;
  const n=find(v.id)?.n;if(!n)return;
  const put=(sel,html)=>{const el=document.querySelector(`#main ${sel}`);if(el&&el._html!==html){const keep=el.querySelector("input")?.value;el.innerHTML=html;el._html=html;if(keep){const i=el.querySelector("input");if(i)i.value=keep}}};
  put("[data-feed]",liveFeedHtml(v));
  put("[data-relay-card]",vwRelayHtml(v));
  const tk=document.querySelector("#main [data-talk]");if(tk)tk.hidden=!talkSpk(v)&&!talk;
  if(v.tl){put("[data-tl]",vwTlHtml(v,n));put("[data-tl-ev]",vwTlEvHtml(v));if(v.pb&&v.tlHeadMs)pbHead(v,v.tlHeadMs)}
  vwCounts(v);vwModeShow(v);
  put("[data-holds]",holdsCardHtml(v));
  put("[data-marks]",marksCardHtml(v));
  const tt=document.querySelector("#main [data-live-titles]");
  if(tt){
    tt.textContent="";tt.hidden=!v.title;
    if(v.title){tt.style.color=v.title.color;tt.style.background=v.title.bg;v.title.lines.forEach(l=>{const d=document.createElement("div");d.textContent=l;tt.appendChild(d)})}
  }
}
// Какой сервер записывает камеру: настройка, а serverId только для чтения. Нет назначения, поэтому запись не идёт.
// Копии — дополнительные приёмники по порядку, копия — это кластер: сервер занятого кластера не предлагается. Назначение
// держит кластер: на чтении может вернуться другой его сервер, это не чужая правка, показывается как пришло
const REC_COPY_SHOWN=8;
let recCopyFind={id:"",q:""};
function recClusterKey(s){return g7ClusterOf(s)||s.id}
function recServerLabel(s){const c=g7ClusterOf(s);return c?`${g7ShortName(s)} · ${i18n("кластер")} ${c}`:s.name}
function recTakenWord(keys,word){
  const names=[...keys].filter(k=>!servers.some(s=>s.id===k)).map(k=>`«${k}»`);
  return names.length?`${i18n(word)}: ${names.join(", ")}`:"";
}
function recTargetCardHtml(n){
  if(!handCam(n)||!can("putUnitRecordingTarget")||serverPinned(n))return"";
  const t=n.recordingTarget,dom=domains.find(d=>d.id===deviceDomain(n.id)),all=dom?.servers||[];
  const main=t&&servers.find(s=>s.id===t.serverId),cluster=main&&g7ClusterOf(main);
  const inCopies=new Set((t?.copies||[]).map(id=>servers.find(s=>s.id===id)).filter(Boolean).map(recClusterKey));
  const opts=all.filter(s=>s.id===t?.serverId||!inCopies.has(recClusterKey(s)));
  const hidden=recTakenWord(inCopies,"Консоль не предлагает в приёмнике серверы кластеров, которые уже хранят копии");
  return card("Сервер записи",`<div><label>${i18n("Приёмник")}</label><select id="recTarget" ${onEv("change",["recTargetSet",`${n.id}`,onEv.value])}>
    <option value="">${i18n("Не назначен")}</option>${opts.map(s=>`<option value="${s.id}" ${t?.serverId===s.id?"selected":""}>${escHtml(recServerLabel(s))}</option>`).join("")}</select></div>
    ${t?"":`<p class="sub">${i18n("Нет назначения, поэтому запись не идёт")}</p>`}
    ${cluster?`<p class="sub" id="recCluster">${i18n("Назначение держит кластер")} «${escHtml(cluster)}»: ${i18n("запись может идти на другой его сервер")}</p>`:""}
    ${hidden?`<p class="sub" id="recMainTaken">${escHtml(hidden)}</p>`:""}
    ${t?recCopiesHtml(n,t,all):""}`);
}
function recCopiesHtml(n,t,all){
  const q=recCopyFind.id===n.id?recCopyFind.q:"",rows=t.copies.map((id,i)=>{
    const s=servers.find(x=>x.id===id),name=s?recServerLabel(s):i18n("сервера больше нет");
    return`<div class="rec-copy" data-rec-copy="${id}"><span class="rec-copy-n">${i+1}</span><span class="rec-copy-name">${escHtml(name)}</span>
      <button type="button" class="btn s" data-rec-up aria-label="${i18n("Выше")}" data-tip="${i18n("Выше")}" ${i?"":"disabled"} ${onEv("click",["recCopyMove",`${n.id}`,i,-1])}>↑</button>
      <button type="button" class="btn s" data-rec-down aria-label="${i18n("Ниже")}" data-tip="${i18n("Ниже")}" ${i<t.copies.length-1?"":"disabled"} ${onEv("click",["recCopyMove",`${n.id}`,i,1])}>↓</button>
      <button type="button" class="btn s" data-rec-drop aria-label="${i18n("Убрать копию")}" data-tip="${i18n("Убрать копию")}" ${onEv("click",["recCopyDrop",`${n.id}`,i])}>×</button></div>`;
  }).join("");
  return`<div class="rec-copies" id="recCopies"><label>${i18n("Копии")}</label>
    ${rows||`<p class="sub" id="recNoCopies">${i18n("Копий нет")}</p>`}
    <p class="sub">${i18n("Порядок важен. Одна копия — это один кластер. Для кластера выбирают один сервер")}</p>
    <input id="recCopyQ" type="search" autocomplete="off" aria-label="${i18n("Найти сервер для копии")}" placeholder="${i18n("Найти сервер для копии")}" value="${escHtml(q)}" ${onEv("input",["recCopySearch",`${n.id}`,onEv.value])}>
    <div id="recCopyList">${recCopyListHtml(n,t,all,q)}</div></div>`;
}
function recCopyListHtml(n,t,all,q){
  const busy=new Set([t.serverId,...t.copies].map(id=>servers.find(s=>s.id===id)).filter(Boolean).map(recClusterKey));
  const low=q.trim().toLowerCase(),free=all.filter(s=>!busy.has(recClusterKey(s))&&(!low||s.name.toLowerCase().includes(low)));
  const shown=free.slice(0,REC_COPY_SHOWN),word=recTakenWord(busy,"Консоль не предлагает серверы занятых кластеров");
  return`${shown.map(s=>`<button type="button" class="btn s rec-pick" data-rec-pick="${s.id}" ${onEv("click",["recCopyAdd",`${n.id}`,`${s.id}`])}>${lu("plus")}${escHtml(recServerLabel(s))}${s.online===false?` · ${i18n("нет связи")}`:""}</button>`).join("")||`<p class="sub" id="recCopyNone">${i18n("Подходящих серверов нет")}</p>`}
    ${free.length>shown.length?`<p class="sub">${i18n("Ещё")} ${free.length-shown.length}: ${i18n("уточните поиск")}</p>`:""}
    ${word?`<p class="sub" id="recCopyTaken">${escHtml(word)}</p>`:""}`;
}
// Поиск обновляет только список: поле ввода не перерисовывается и не теряет курсор
function recCopySearch(id,q){
  recCopyFind={id,q};
  typeLater("recCopy",()=>recCopyPaint(id,q),!String(q||"").trim());
}
function recCopyPaint(id,q){
  const n=find(id)?.n,t=n?.recordingTarget,box=document.getElementById("recCopyList"),dom=domains.find(d=>d.id===deviceDomain(id));
  if(box&&t)box.innerHTML=recCopyListHtml(n,t,dom?.servers||[],q);
}
// «Сервер записи» меняется в черновике карточки, как другие блоки. В контракте это отдельный PUT /units/{uid}/recording-target,
// а не шаг /operations: «Применить» отправляет его отдельным запросом до операции плана (camCallRun)
function recTargetPut(id,serverId,copies){
  const n=find(id)?.n;if(!n)return;
  n.recordingTarget=serverId?{...(n.recordingTarget||{}),serverId,copies}:null;
  setD(true);gear();
}
function recTargetText(t){
  if(!t?.serverId)return i18n("Не назначен");
  const s=servers.find(x=>x.id===t.serverId),c=(t.copies||[]).length;
  return`${s?recServerLabel(s):t.serverId}${c?`, ${i18n("копий")}: ${c}`:""}`;
}
function recTargetSet(id,serverId){
  const n=find(id)?.n;
  return recTargetPut(id,serverId,serverId?n?.recordingTarget?.copies||[]:[]);
}
function recCopyAdd(id,serverId){
  const t=find(id)?.n?.recordingTarget;if(!t)return;
  recCopyFind={id:"",q:""};
  return recTargetPut(id,t.serverId,t.copies.concat(serverId));
}
function recCopyDrop(id,i){
  const t=find(id)?.n?.recordingTarget;if(!t)return;
  return recTargetPut(id,t.serverId,t.copies.filter((x,k)=>k!==i));
}
function recCopyMove(id,i,by){
  const t=find(id)?.n?.recordingTarget;if(!t)return;
  const c=[...t.copies];[c[i],c[i+by]]=[c[i+by],c[i]];
  return recTargetPut(id,t.serverId,c);
}
// Кадр-заглушка: улица и здание. Только там, где адреса нет и нечего показать: без него зону всё равно надо рисовать
function liveSceneSvg(){
  return`<svg class="live-scene" viewBox="0 0 160 90" preserveAspectRatio="none" aria-hidden="true"><rect width="160" height="50" fill="#2c3a4d"/><rect y="50" width="160" height="40" fill="#39424e"/><rect x="18" y="22" width="52" height="34" fill="#4a5a70"/><rect x="26" y="30" width="10" height="10" fill="#8fa4bd"/><rect x="44" y="30" width="10" height="10" fill="#8fa4bd"/><rect x="104" y="30" width="30" height="26" fill="#55657c"/><path d="M0 76 L160 62" stroke="#c8ced6" stroke-width=".8" stroke-dasharray="6 5"/></svg>`;
}
function liveActsHtml(){
  return`<span class="live-acts"><button type="button" class="btn s" data-live-move hidden ${onEv("click",["liveMove"])}>${i18n("Переразместить")}</button><button type="button" class="btn s" data-live-open hidden ${onEv("click",["liveOpen"])}>${i18n("Открыть")}</button></span>`;
}
// Рамка настройки: видео включается само, поверх рисуются зоны; кадр растянут, зона — в долях кадра
function liveFrameHtml(n,inner=""){
  const off=n?.online===false;
  return`<div class="vid live-frame" data-live="${escHtml(n?.id||"")}" ${off?"":"data-live-auto=\"1\""}>${off?"":liveSceneSvg()}${inner}<span class="live-note"></span>${liveActsHtml()}</div>`;
}
// Размер видео: ручка под кадром. Высота меняет ширину (16:9); шире раздела видео не станет — min(100%,…).
// vwH — высота в пикселях, null — размер по окну. Размер общий для всех камер до перезагрузки страницы
let vwH=null;
const VW_MIN_H=180;
function vwBox(){return document.querySelector("#main .vw-vid")}
function vwMaxH(){const p=document.querySelector("#main .vw-player");return p?(p.clientWidth-20)*9/16:2000}
function vwSizeApply(h,show){
  const box=vwBox();if(!box)return;
  vwH=h==null?null:Math.round(Math.max(VW_MIN_H,Math.min(h,vwMaxH())));
  box.style.width=vwH?`min(100%,${Math.round(vwH*16/9)}px)`:"";
  const t=document.querySelector("#main [data-vw-size-t]");
  if(t){const r=box.getBoundingClientRect();t.textContent=`${Math.round(r.width)} × ${Math.round(r.height)}`;t.hidden=!show}
}
function vwSizeDown(){
  const e=onEv.now,box=vwBox();if(!box||e.button!==0)return;
  e.preventDefault();
  const y0=e.clientY,h0=box.getBoundingClientRect().height,grip=this;
  grip.classList.add("on");grip.setPointerCapture?.(e.pointerId);
  const mv=ev=>vwSizeApply(h0+(ev.clientY-y0),true);
  const up=()=>{grip.classList.remove("on");document.removeEventListener("pointermove",mv);document.removeEventListener("pointerup",up);vwSizeApply(vwH,false)};
  document.addEventListener("pointermove",mv);document.addEventListener("pointerup",up);
}
function vwSizeReset(){vwSizeApply(null,false)}
function vwSizeKey(){
  const e=onEv.now,d={ArrowDown:40,ArrowUp:-40}[e.key];
  if(e.key==="Home"||e.key==="Escape"){e.preventDefault();vwSizeReset();return}
  if(!d)return;e.preventDefault();
  vwSizeApply((vwH||vwBox()?.getBoundingClientRect().height||360)+d,true);
}
// На весь экран — проигрыватель целиком: видео, кнопки и шкала. Esc или та же кнопка возвращают обратно
// Браузер отказал (встроенное окно, запрет политики) — проигрыватель занимает всё окно браузера
function vwFull(){
  const p=document.querySelector("#main .vw-player");if(!p)return;
  if(document.fullscreenElement){document.exitFullscreen?.();return}
  if(p.classList.contains("vw-max")){vwMaxSet(p,false);return}
  // Браузер может не ответить на запрос вовсе (встроенное окно): через 1 с без полного экрана — на всё окно
  let done=false;const fb=()=>{if(done)return;done=true;vwMaxSet(p,true)};
  try{const r=p.requestFullscreen?.();if(r?.then){r.then(()=>{if(done)vwMaxSet(p,false);done=true},fb);setTimeout(()=>{if(!document.fullscreenElement)fb()},1000)}else if(!r)fb()}catch(e){fb()}
}
function vwMaxSet(p,on){p.classList.toggle("vw-max",on);vwFullText()}
function vwFullText(){
  const p=document.querySelector("#main .vw-player"),on=!!document.fullscreenElement?.matches?.(".vw-player")||!!p?.classList.contains("vw-max");
  const b=document.querySelector("#main [data-vw-full]");if(!b||b._on===on)return;b._on=on;
  const l=i18n(on?"Свернуть (F)":"На весь экран (F)");b.innerHTML=lu(on?"minimize-2":"maximize-2",18);b.dataset.tip=l;b.setAttribute("aria-label",l);
}
onListen(import.meta.url,document,"fullscreenchange",vwFullText);
// Esc закрывает календарь, справку или «на всё окно»; взятый здесь Esc общие клавиши страницы уже не трогают (vwTook)
onListen(import.meta.url,document,"keydown",e=>{if(e.key!=="Escape")return;
  if(vwCal){e.preventDefault();e.vwTook=true;vwCalClose(true);return}
  const k=document.querySelector("#main [data-vw-keys-box]:not([hidden])");if(k){e.preventDefault();e.vwTook=true;vwKeysToggle(false);return}
  const p=document.querySelector("#main .vw-player.vw-max");if(p){e.preventDefault();e.vwTook=true;vwMaxSet(p,false)}});
function vwGoLive(){
  const v=lv;if(!v)return;
  v.tlHeadMs=null;v.scrub=null;
  // Уже живое: заново не подключаться — иначе новая сессия и чёрный кадр
  if(!v.pb&&!v.pbPaused&&["live","conn","retry","lost"].includes(v.state)){if(v.tl)v.tl.vc=Date.now();vwModeShow(v);return}
  if(!liveCanStart(find(v.id)?.n)){toast(i18n("Живое видео недоступно"));return}
  liveStart();
}
// Метка режима поверх видео: «Живое» (красная точка) или «Архив» с моментом; «Смотреть живое» — только в архиве
function vwModeShow(v,ms){
  const el=document.querySelector("#main [data-vw-mode]");if(!el||!v)return;
  const going=v.state!=="idle"&&v.state!=="refused";
  const pb=!!v.pb,at=ms??pbMoment(v),r=v.pbRate||1,ps=v.pbPaused?` · ${i18n("пауза")}`:"";
  el.hidden=!going;el.classList.toggle("arc",pb);
  const html=pb?`${lu("clock",13)}${i18n("Архив")}${at?` · ${escHtml(vwTime(at))}`:""}${r!==1?` · ${vwRateText(r)}`:""}${ps}`:`<i class="vw-dot" aria-hidden="true"></i>${i18n("Живое")}${ps}`;
  if(el._h!==html){el._h=html;el.innerHTML=html}
  const h=document.querySelector("#main [data-tl-head]");if(h)h.classList.toggle("live",!pb&&going);
  if(!pb&&going&&!v.drag&&v.tl)v.tl.vc=Date.now();
  vwView(v);
  vwCtlShow(v);
}
// ── Управление на кадре (раунд 3): пауза, перемотка, события, кадры, скорость, звук — как в обычном видеоплеере ──
// Панель внизу кадра видна при наведении, на паузе и с фокусом. Клавиши — только когда фокус на видео или на шкале.
// Пауза живого — стоп-кадр; «Назад на 10 с» из живого — архив. Скорость — только для записи (0,25×–16×)
const VW_RATES=[0.25,0.5,1,2,4,8,16],VW_SKIP=10000,VW_PREROLL=3000;
let vwMuted=false,vwHvOn=false;
const vwRateText=r=>`${String(r).replace(".",uiLang==="ru"?",":".")}×`;
const vwTime=ms=>`${tlDate(ms)}:${String(new Date(ms).getSeconds()).padStart(2,"0")}`;
function vwCtlHtml(){
  const b=(attrs,ic,label,extra="")=>`<button type="button" class="vw-cb" ${attrs} data-tip="${i18n(label)}" aria-label="${i18n(label)}">${lu(ic,18)}${extra}</button>`;
  return`<div class="vw-ctl" data-vw-ctl>
    ${b(`data-vw-pp ${onEv("click",["vwPP"])}`,"play","Смотреть (пробел)")}
    <span class="vw-cg" data-vw-nav>${b(`${onEv("click",["vwEvJump",-1])}`,"skip-back","Предыдущее событие")}${b(`${onEv("click",["vwSkip",-1])}`,"rotate-ccw","Назад на 10 с (←)","<small>10</small>")}${b(`${onEv("click",["vwSkip",1])}`,"rotate-cw","Вперёд на 10 с (→)","<small>10</small>")}${b(`${onEv("click",["vwEvJump",1])}`,"skip-forward","Следующее событие")}</span>
    <span class="vw-cg" data-vw-fr>${b(`${onEv("click",["vwFrame",-1])}`,"chevron-left","Кадр назад (,)")}${b(`${onEv("click",["vwFrame",1])}`,"chevron-right","Кадр вперёд (.)")}</span>
    <button type="button" class="vw-pill" data-vw-golive ${onEv("click",["vwGoLive"])}><i class="vw-dot" aria-hidden="true"></i>${i18n("Живое")}</button>
    <span class="vw-grow"></span>
    <label class="vw-rate" data-vw-rate-w data-tip="${i18n("Скорость записи. Клавиши: < и >")}"><select data-vw-rate aria-label="${i18n("Скорость")}" ${onEv("change",["vwRate",onEv.value])}>${VW_RATES.map(r=>`<option value="${r}" ${r===1?"selected":""}>${vwRateText(r)}</option>`).join("")}</select></label>
    ${b(`data-vw-mute ${onEv("click",["vwMute"])}`,"volume-2","Выключить звук (M)")}
    ${b(`data-vw-keys ${onEv("click",["vwKeysToggle"])}`,"keyboard","Горячие клавиши (?)")}
    ${b(`data-vw-full ${onEv("click",["vwFull"])}`,"maximize-2","На весь экран (F)")}
  </div><span class="vw-big" data-vw-big aria-hidden="true"></span>${vwKeysHtml()}`;
}
function vwCtlShow(v){
  const box=vwBox(),c=document.querySelector("#main [data-vw-ctl]");if(!box||!c||!v)return;
  const going=v.state!=="idle"&&v.state!=="refused",pb=!!v.pb,paused=!!v.pbPaused;
  box.classList.toggle("vw-idle",!going);box.classList.toggle("vw-paused",paused);box.classList.toggle("vw-arc",pb);
  const pp=c.querySelector("[data-vw-pp]"),play=!going||paused;
  if(pp&&pp._p!==play){pp._p=play;const l=i18n(play?"Смотреть (пробел)":"Пауза (пробел)");pp.innerHTML=lu(play?"play":"pause",18);pp.dataset.tip=l;pp.setAttribute("aria-label",l)}
  c.querySelector("[data-vw-nav]").hidden=!going;
  c.querySelector("[data-vw-fr]").hidden=!pb;
  c.querySelector("[data-vw-rate-w]").hidden=!pb;
  const rs=c.querySelector("[data-vw-rate]");if(rs&&+rs.value!==(v.pbRate||1))rs.value=String(v.pbRate||1);
  const gl=c.querySelector("[data-vw-golive]"),at=going&&!pb;
  if(gl){gl.classList.toggle("at",at);gl.setAttribute("aria-disabled",String(at));gl.dataset.tip=i18n(at?"Вы смотрите живое видео":"Смотреть живое видео (End)")}
  const m=c.querySelector("[data-vw-mute]"),mu=!!liveEl?.muted;
  if(m&&m._m!==mu){m._m=mu;const l=i18n(mu?"Включить звук (M)":"Выключить звук (M)");m.innerHTML=lu(mu?"volume-x":"volume-2",18);m.dataset.tip=l;m.setAttribute("aria-label",l)}
}
function vwBig(ic){const b=document.querySelector("#main [data-vw-big]");if(!b)return;b.innerHTML=lu(ic,30);b.classList.remove("on");void b.offsetWidth;b.classList.add("on")}
function vwPP(){
  const v=lv,el=liveEl;if(!v)return;
  if(v.state==="idle"||v.state==="refused"){vwBig("play");if(v.tlHeadMs)vwSeekTo(v,v.tlHeadMs);else vwGoLive();return}
  v.pbPaused=!v.pbPaused;
  if(el){el.autoplay=!v.pbPaused;if(v.pbPaused)el.pause();else livePlay()}
  vwBig(v.pbPaused?"pause":"play");vwModeShow(v);
}
// Перейти к моменту: внутри поставленного куска — сдвинуть видео; иначе — новый кусок; у «Сейчас» — живое
function vwSeekTo(v,ms){
  if(v.tl)v.tl.vc=Math.min(ms,Date.now());
  if(ms>=Date.now()-1500){vwGoLive();return}
  const p=v.pb?.piece,el=liveEl;
  if(p&&el&&ms>=p.from&&ms<p.to&&isFinite(el.duration)&&(ms-p.from)/1000<el.duration){el.currentTime=(ms-p.from)/1000;pbHead(v,ms);return}
  const sp=v.tl?.spans||[],over=sp.filter(x=>x.startMs<=ms&&ms<x.endMs);let s=over.find(x=>!x.fenced)||over[0];
  // Под моментом записи нет — ближайшая запись после него, как в клиентах VMS; позже записи нет — живое
  // Последний отрезок шёл до чтения шкалы — запись после него, скорее всего, есть: решит сервер, отказ — живое
  let tail=false;
  if(!s&&sp.length){const nx=sp.find(x=>x.startMs>ms&&!x.fenced),last=sp[sp.length-1];if(nx){s=nx;ms=nx.startMs;if(v.tl)v.tl.vc=ms}else if(ms>last.endMs){if(last.endMs<(v.tl.at||0)-120e3){vwGoLive();return}tail=true}}
  pbPlay(v,ms,s?.spanId,s);if(tail&&v.pb)v.pb.tail=true;
}
function vwSkip(d){const v=lv;if(v)vwSeekTo(v,vwMomentOf(v)+d*VW_SKIP)}
function vwFrame(d){
  const v=lv,el=liveEl;if(!v?.pb||!el)return;
  if(!v.pbPaused){v.pbPaused=true;el.autoplay=false;el.pause()}
  const ms=pbMoment(v);if(ms!=null)vwSeekTo(v,ms+d*1000/(find(v.id)?.n?.fps||25));
  vwModeShow(v);
}
// События на шкале: переход за 3 с до события, чтобы увидеть, что было перед ним
function vwEvJump(d){
  const v=lv;if(!v)return;
  const cur=vwMomentOf(v),ts=(v.tl?.ev||[]).map(e=>eventMs(e)-VW_PREROLL).sort((a,b)=>a-b);
  const to=d>0?ts.find(x=>x>cur+500):[...ts].reverse().find(x=>x<cur-1500);
  if(to==null){toast(i18n(d>0?"Дальше на шкале событий нет":"Раньше на шкале событий нет"));return}
  vwSeekTo(v,to);
}
function vwRate(r){const v=lv;if(!v)return;v.pbRate=VW_RATES.includes(+r)?+r:1;if(liveEl&&v.pb)liveEl.defaultPlaybackRate=liveEl.playbackRate=v.pbRate;vwModeShow(v)}
function vwRateStep(d){const v=lv;if(!v?.pb)return;const i=VW_RATES.indexOf(v.pbRate||1);vwRate(VW_RATES[Math.max(0,Math.min(VW_RATES.length-1,i+d))])}
function vwMute(){if(!liveEl)return;vwMuted=!liveEl.muted;liveEl.muted=vwMuted;vwCtlShow(lv)}
// Клавиши — по коду клавиши, поэтому они работают и в русской раскладке. Нет кода (экранная клавиатура,
// автоматизация) — код по самой клавише
const vwCode=e=>e.code||({" ":"Space",",":"Comma",".":"Period","<":"Comma",">":"Period","-":"Minus","+":"Equal","=":"Equal"}[e.key])||(/^[a-z]$/i.test(e.key)?`Key${e.key.toUpperCase()}`:e.key);
// Клавишу держат: перемотка не чаще раза в 300 мс, иначе каждый повтор — новый запрос куска
let vwRepT=0;
function vwRepeatSkip(e){if(!e.repeat)return false;if(Date.now()-vwRepT<300){e.preventDefault();return true}vwRepT=Date.now();return false}
function vwKey(){
  const e=onEv.now,tg=e.target,tag=tg.tagName;
  if(tag==="SELECT"||tag==="INPUT"||(tag==="BUTTON"&&(e.key===" "||e.key==="Enter")))return;
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  if(vwRepeatSkip(e))return;
  if(e.key==="?"||(e.code==="Slash"&&e.shiftKey)){e.preventDefault();vwKeysToggle();return}
  const act={Space:vwPP,KeyK:vwPP,ArrowLeft:()=>vwSkip(-1),KeyJ:()=>vwSkip(-1),ArrowRight:()=>vwSkip(1),KeyL:()=>vwSkip(1),
    Comma:()=>e.shiftKey?vwRateStep(-1):vwFrame(-1),Period:()=>e.shiftKey?vwRateStep(1):vwFrame(1),KeyF:vwFull,KeyM:vwMute,End:vwGoLive,Minus:()=>vwZoomBy(1.25),NumpadSubtract:()=>vwZoomBy(1.25),Equal:()=>vwZoomBy(0.8),NumpadAdd:()=>vwZoomBy(0.8)}[vwCode(e)];
  if(!act)return;e.preventDefault();act();
}
// Щелчок по кадру, а не по кнопке. Путь события — на момент щелчка: кнопка могла перерисоваться в своём обработчике
const vwOnCtl=e=>e.composedPath().some(x=>x.matches?.(".vw-ctl,.vw-keys,.cv-onvid,.live-acts,.exp-crop-ov,button,select,input,a"));
// Любой щелчок по кадру (и по слою поворота) ставит фокус на видео: иначе клавиши проигрывателя не работают
// Щелчок — пауза через 250 мс: двойной щелчок (на весь экран) её отменяет
let vwClickT=0;
function vwVidClick(){
  const e=onEv.now;if(!this.contains(document.activeElement))this.focus({preventScroll:true});
  if(vwOnCtl(e)||e.detail>1)return;
  clearTimeout(vwClickT);vwClickT=setTimeout(vwPP,250);
}
function vwVidDbl(){clearTimeout(vwClickT);if(!vwOnCtl(onEv.now))vwFull()}

// Полоса шкалы (раунд 5): голова стоит в центре, тянут саму шкалу — как в клиентах VMS. Вид — центр t.vc и ширина
// t.vz (мс). Записи, события и отметки — на дорожке под весь загруженный диапазон, её двигает vwView; деления — под вид.
// Отпустили шкалу — запись с момента под головой; щелчок без сдвига — с момента под курсором. Колесо, «−» и «+» — масштаб.
// Утащили за загруженный диапазон — шкала дочитывает его сама (tlLoad с t.range), не чаще раза в 0,35 с
const VW_STEPS=[1e4,3e4,6e4,3e5,6e5,9e5,18e5,36e5,72e5,108e5,216e5,432e5,864e5,1728e5,6048e5];
const VW_MINOR={1e4:5,3e4:3,6e4:4,3e5:5,6e5:5,9e5:3,18e5:6,36e5:4,72e5:4,108e5:3,216e5:6,432e5:4,864e5:4,1728e5:2,6048e5:7};
const VW_ZMIN=6e4,VW_ZMAX=31*864e5;
let vwEnsT=null;
const vwDayText=ms=>new Date(ms).toLocaleDateString(uiLang==="ru"?"ru-RU":"en-GB",{weekday:"short",day:"2-digit",month:"2-digit",year:"numeric"});
function vwTicksView(a,b){
  const z=Math.max(b-a,1),step=VW_STEPS.find(x=>z/x<=8)||VW_STEPS[VW_STEPS.length-1],mn=step/(VW_MINOR[step]||4);
  const tz=new Date(a).getTimezoneOffset()*6e4,fmt=uiLang==="ru"?"ru-RU":"en-GB";let lines="",labels="";
  for(let x=Math.ceil((a-tz)/mn)*mn+tz;x<=b;x+=mn){
    const mj=(x-tz)%step===0,p=(x-a)/z*100;
    lines+=`<i class="vw-tk${mj?" mj":""}" style="left:${p.toFixed(3)}%"></i>`;
    if(mj&&p>3&&p<97&&Math.abs(x-Date.now())>z*.06){const d=new Date(x),day=step>=864e5||(d.getHours()===0&&d.getMinutes()===0&&d.getSeconds()===0);
      labels+=`<span style="left:${p.toFixed(3)}%"${day?' class="day"':""}>${escHtml(day?d.toLocaleDateString(fmt,{day:"2-digit",month:"2-digit"}):d.toLocaleTimeString(fmt,step<6e4?{hour:"2-digit",minute:"2-digit",second:"2-digit"}:{hour:"2-digit",minute:"2-digit"}))}</span>`}
  }
  return{lines,labels};
}
function vwBarHtml(v){
  const t=v.tl,left=ms=>tlPos(t,ms).toFixed(4);
  const spans=t.spans.map((s,i)=>{const a=tlPos(t,s.startMs),b=tlPos(t,s.endMs);
    return`<i class="tl-s${s.fenced?" fen":s.backupOnly?" bak":s.source==="device"?" dev":""}" data-span="${i}" style="left:${a.toFixed(4)}%;width:${(b-a).toFixed(4)}%"></i>`}).join("");
  const ev=t.ev.map(e=>`<b class="tl-e" style="left:${left(eventMs(e))}%"></b>`).join("");
  const marks=(v.marks||[]).map(m=>m.type==="span"&&m.to?`<b class="tl-m span" style="left:${left(Date.parse(m.occurred))}%;width:${(tlPos(t,Date.parse(m.to))-tlPos(t,Date.parse(m.occurred))).toFixed(4)}%"></b>`:`<b class="tl-m" style="left:${left(Date.parse(m.occurred))}%"></b>`).join("");
  return`<div class="vw-tlw"><span class="vw-tip" data-vw-tip hidden></span><div class="tl" data-tl-bar role="slider" tabindex="0" aria-label="${i18n("Шкала времени. Тянуть шкалу мышью или нажать стрелки, чтобы перемотать запись. Колесо мыши меняет масштаб")}" ${onEv("pointerdown",["vwTlDown"])} ${onEv("keydown",["vwTlKey"])}><div class="vw-tks" data-vw-tks></div><div class="vw-trk" data-vw-trk>${spans}${ev}${marks}</div><div class="vw-fut" data-vw-fut hidden></div><em class="vw-hv" data-vw-hv hidden></em><em class="tl-head" data-tl-head></em></div>
    <div class="vw-ax" data-vw-ax></div></div>`;
}
function vwBarEl(){return document.querySelector("#main [data-tl-bar]")}
// Вид: дорожка, деления, будущее справа от «Сейчас», подпись суток в календаре, нажатый масштаб
function vwView(v){
  const t=v?.tl,bar=vwBarEl();if(!t||!bar)return;
  if(!t.vz)t.vz=TL_WINDOWS.find(x=>x[0]===(t.zk||"1h"))?.[2]||36e5;
  if(!t.vc)t.vc=Date.now();
  const z=t.vz,c=t.vc,a=c-z/2,b=c+z/2,now=Date.now();
  const trk=bar.querySelector("[data-vw-trk]");
  if(trk){trk.style.width=`${Math.max(t.to-t.from,1)/z*100}%`;trk.style.left=`${(t.from-a)/z*100}%`}
  const fut=bar.querySelector("[data-vw-fut]"),pn=(now-a)/z*100;
  if(fut){fut.hidden=pn>=100;fut.style.left=`${Math.max(0,pn)}%`}
  const key=`${Math.round(a/250)}|${z}|${Math.round(now/1000)}`;
  if(bar._tk!==key){bar._tk=key;const tk=vwTicksView(a,b);bar.querySelector("[data-vw-tks]").innerHTML=tk.lines;
    const ax=document.querySelector("#main [data-vw-ax]");if(ax)ax.innerHTML=tk.labels+(pn>=0&&pn<=100?`<span class="vw-now" style="left:${Math.max(4,Math.min(96,pn)).toFixed(2)}%">${i18n("Сейчас")}</span>`:"")}
  const ct=document.querySelector("#main [data-vw-calt]"),dt=vwDayText(c);if(ct&&ct.textContent!==dt)ct.textContent=dt;
  bar.setAttribute("aria-valuetext",vwTime(c));
}
function vwAt(x){const b=vwBarEl(),t=lv?.tl;if(!b||!t)return null;const r=b.getBoundingClientRect();return t.vc+((x-r.left)/r.width-.5)*t.vz}
function vwHoverAt(ms,center){
  const t=lv?.tl,hv=document.querySelector("#main [data-vw-hv]"),tip=document.querySelector("#main [data-vw-tip]");if(!t||!hv||!tip||ms==null)return;
  const p=center?50:(ms-t.vc)/t.vz*100+50,now=ms>=Date.now()-1500,rec=t.spans.some(s=>s.startMs<=ms&&ms<s.endMs);
  vwHvOn=true;hv.hidden=!!center;hv.style.left=`${p}%`;
  tip.hidden=false;tip.style.left=`${Math.max(6,Math.min(94,p))}%`;
  const sp=t.spans.filter(s=>s.startMs<=ms&&ms<s.endMs),s=sp.find(x=>!x.fenced)||sp[0];
  const about=s?[s.epoch?`${i18n("эпоха")} ${s.epoch}`:"",s.backupOnly?i18n("только в резервном"):"",s.source==="device"?i18n("архив устройства"):"",s.source==="backfill"?i18n("дозаписано"):"",s.fenced?i18n("отсечённая эпоха"):""].filter(Boolean).join(" · "):"";
  tip.textContent=now?i18n("Сейчас · живое видео"):ms>Date.now()?i18n("Будущее"):`${vwTime(ms)}${rec?(about?` · ${about}`:""):` · ${i18n("нет записи")}`}`;
}
function vwHoverHide(){document.querySelectorAll("#main [data-vw-hv],#main [data-vw-tip]").forEach(e=>e.hidden=true)}
onListen(import.meta.url,document,"pointermove",e=>{
  if(lv?.drag)return;
  const bar=e.target.closest?.("#main [data-tl-bar]");
  if(!bar){if(vwHvOn){vwHvOn=false;vwHoverHide()}return}
  vwHoverAt(vwAt(e.clientX));
});
// Колесо над шкалой — масштаб вокруг головы; страница при этом не прокручивается
onListen(import.meta.url,document,"wheel",e=>{
  if(!e.target.closest?.("#main [data-tl-bar]")||!lv?.tl||!e.deltaY)return;
  e.preventDefault();vwZoomBy(e.deltaY>0?1.25:0.8);
},{passive:false});
function vwZoomBy(f){
  const v=lv,t=v?.tl;if(!t)return;
  t.vz=Math.max(VW_ZMIN,Math.min(VW_ZMAX,(t.vz||36e5)*f));t.zk="";
  document.querySelectorAll("#main [data-tl-win]").forEach(b=>b.setAttribute("aria-pressed","false"));
  vwView(v);vwEnsureData(v);
}
function vwWin(k){
  const v=lv,t=v?.tl;if(!t)return;
  t.zk=k;document.querySelectorAll("#main [data-tl-win]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.tlWin===k)));
  if(k==="all"){t.fitAll=true;tlWin("all");return}
  t.vz=TL_WINDOWS.find(x=>x[0]===k)[2];vwView(v);vwEnsureData(v);
}
// Загруженный диапазон не покрывает вид с запасом в ширину вида — дочитать вокруг головы
function vwEnsureData(v){
  clearTimeout(vwEnsT);
  vwEnsT=setTimeout(()=>{
    const t=v?.tl;if(lv!==v||!t||t.busy)return;
    const now=Date.now(),a=t.vc-t.vz,b=Math.min(now,t.vc+t.vz),toNow=t.to>=now-Math.max(6e4,t.vz/8);
    if(a>=t.from-1000&&(toNow||b<=t.to+1000))return;
    t.range=[Math.max(a-t.vz/2,now-366*864e5),Math.min(now,b+t.vz/2)];t.day=null;tlLoad(v);
  },350);
}
function vwLoaded(v){
  const t=v.tl;
  if(t.fitAll){t.fitAll=false;t.vz=Math.max(VW_ZMIN,Math.min(VW_ZMAX,(t.to-t.from)*2))}
  if(t.dayPlay){t.dayPlay=false;vwDayGo(v)}
  vwView(v);
  // Пока шли чтения, шкалу могли утащить дальше: проверить ещё раз
  if(t.range)vwEnsureData(v);
}
// Перетаскивание: шкала идёт за мышью, голова на месте; видео показывает момент под головой, если он в куске
function vwTlDown(){
  const e=onEv.now,v=lv,t=v?.tl;if(!t||e.button!==0)return;
  e.preventDefault();this.focus?.({preventScroll:true});this.setPointerCapture?.(e.pointerId);
  const r=this.getBoundingClientRect(),x0=e.clientX,c0=t.vc,z=t.vz;let moved=false;
  const mv=ev=>{
    if(lv!==v)return;
    if(!moved&&Math.abs(ev.clientX-x0)<4)return;
    if(!moved){moved=true;v.drag=true;vwBarEl()?.classList.add("drag")}
    const ms=Math.max(Date.now()-365*864e5,Math.min(Date.now(),c0-(ev.clientX-x0)/r.width*z));
    t.vc=ms;v.scrub=ms;vwHoverAt(ms,true);
    const p=v.pb?.piece,el=liveEl;
    if(p&&el&&ms>=p.from&&ms<p.to&&isFinite(el.duration)&&(ms-p.from)/1000<el.duration)el.currentTime=(ms-p.from)/1000;
    vwModeShow(v,ms);
  };
  const up=()=>{
    ["pointermove","pointerup","pointercancel"].forEach((k,i)=>document.removeEventListener(k,i?up:mv));
    vwBarEl()?.classList.remove("drag");v.drag=false;v.scrub=null;vwHoverHide();
    if(lv!==v)return;
    const ms=moved?t.vc:c0+((x0-r.left)/r.width-.5)*z;
    vwSeekTo(v,Math.min(ms,Date.now()));vwEnsureData(v);
  };
  document.addEventListener("pointermove",mv);document.addEventListener("pointerup",up);document.addEventListener("pointercancel",up);
}
function vwTlKey(){
  const e=onEv.now,v=lv;if(!v?.tl)return;
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  if(vwRepeatSkip(e))return;
  if(e.key==="?"||(e.code==="Slash"&&e.shiftKey)){e.preventDefault();vwKeysToggle();return}
  const act={ArrowLeft:()=>vwSkip(-1),ArrowRight:()=>vwSkip(1),PageUp:()=>vwSeekTo(v,vwMomentOf(v)-6e4),PageDown:()=>vwSeekTo(v,vwMomentOf(v)+6e4),
    Home:()=>vwSeekTo(v,v.tl.from),End:vwGoLive,Space:vwPP,Enter:vwPP,Minus:()=>vwZoomBy(1.25),NumpadSubtract:()=>vwZoomBy(1.25),Equal:()=>vwZoomBy(0.8),NumpadAdd:()=>vwZoomBy(0.8)}[vwCode(e)];
  if(!act)return;e.preventDefault();act();
}
// Живое: голова — «Сейчас», шкала едет влево раз в секунду
setInterval(()=>{const v=lv;if(v?.tl&&!v.pb&&v.state==="live"&&!v.drag&&vwBarEl()){v.tl.vc=Date.now();vwView(v)}},1000);
// ── Раунд 4: справка по клавишам и календарь ──
// Справка — окно поверх кадра: видна и на весь экран. Открывают кнопка с клавиатурой на панели и клавиша «?»
const VW_KEYS=[
  ["Видео",[[["Пробел","K"],"Смотреть или поставить на паузу"],[["←","J"],"Перемотать назад на 10 с"],[["→","L"],"Перемотать вперёд на 10 с"],[[","],"Показать предыдущий кадр записи"],[["."],"Показать следующий кадр записи"],[["Shift + ,"],"Замедлить запись"],[["Shift + ."],"Ускорить запись"],[["End"],"Смотреть живое видео"],[["F"],"Развернуть на весь экран или свернуть"],[["M"],"Выключить или включить звук"],[["?"],"Показать или скрыть эту справку"],[["−","+"],"Изменить масштаб шкалы"],[["Esc"],"Закрыть справку или календарь"]]],
  ["Шкала",[[["←","→"],"Перемотать на 10 с"],[["PageUp","PageDown"],"Перемотать на 1 мин"],[["Home"],"Перейти к началу шкалы"],[["End"],"Смотреть живое видео"],[["Enter"],"Смотреть или поставить на паузу"],[["−","+"],"Изменить масштаб шкалы"]]],
  ["Мышь",[[["Щелчок по видео"],"Смотреть или поставить на паузу"],[["Двойной щелчок"],"Развернуть на весь экран"],[["Тянуть шкалу"],"Перемотать запись: голова шкалы стоит в центре"],[["Щелчок по шкале"],"Смотреть запись с этого момента"],[["Колесо над шкалой"],"Изменить масштаб шкалы"]]]];
function vwKeysHtml(){
  const kb=(ks,m)=>ks.map(k=>`<kbd${m?' class="m"':""}>${escHtml(i18n(k))}</kbd>`).join(`<span class="vw-or">${i18n("или")}</span>`);
  return`<div class="vw-keys" data-vw-keys-box role="dialog" aria-label="${i18n("Горячие клавиши")}" hidden>
    <div class="vw-keys-h"><b>${i18n("Горячие клавиши")}</b><span class="vw-grow"></span><button type="button" class="vw-cb" data-tip="${i18n("Закрыть (Esc)")}" aria-label="${i18n("Закрыть")}" ${onEv("click",["vwKeysToggle",false])}>${lu("x",16)}</button></div>
    <p class="vw-keys-n">${i18n("Клавиши работают, когда фокус на видео или на шкале. Щёлкнуть по видео, чтобы поставить фокус.")}</p>
    <div class="vw-keys-g">${VW_KEYS.map(([h,rows])=>`<section><h4>${i18n(h)}</h4><table>${rows.map(([ks,t])=>`<tr><td>${kb(ks,h==="Мышь")}</td><td>${i18n(t)}</td></tr>`).join("")}</table></section>`).join("")}</div>
  </div>`;
}
function vwKeysToggle(on){
  const k=document.querySelector("#main [data-vw-keys-box]");if(!k)return;
  k.hidden=on===false?true:on===true?false:!k.hidden;
  document.querySelectorAll("#main [data-vw-keys]").forEach(b=>b.setAttribute("aria-pressed",String(!k.hidden)));
  if(k.hidden)vwBox()?.focus({preventScroll:true});
}

// Календарь: сутки с записью отмечены, без записи и будущие — выбрать нельзя (GET /units/{uid}/recording-days,
// месяц за один вызов — дешевле шкалы). Выбранные сутки — окно шкалы, запись идёт с первого отрезка суток
let vwCal=null;const vwDays={};
const vwYmd=x=>`${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,"0")}-${String(x.getDate()).padStart(2,"0")}`;
const vwDayStart=ms=>{const d=new Date(ms);d.setHours(0,0,0,0);return d.getTime()};
function vwCalBtnHtml(v){
  if(!can("getUnitRecordingDays"))return"";
  const t=v.tl,day=t.day;
  const txt=vwDayText(t.vc||Date.now());
  return`<span class="vw-calw"><span class="vw-seg vw-dayb"><button type="button" class="vw-segb" data-tip="${i18n("Предыдущие сутки")}" aria-label="${i18n("Предыдущие сутки")}" ${onEv("click",["vwDayStep",-1])}>${lu("chevron-left",14)}</button><button type="button" class="vw-segb vw-calb" aria-haspopup="dialog" aria-expanded="${!!vwCal}" aria-pressed="${!!day}" data-tip="${i18n("Выбрать дату в календаре")}" ${onEv("click",["vwCalToggle"])}>${lu("calendar-days",14)}<span data-vw-calt>${escHtml(txt)}</span></button><button type="button" class="vw-segb" data-tip="${i18n("Следующие сутки")}" aria-label="${i18n("Следующие сутки")}" ${onEv("click",["vwDayStep",1])}>${lu("chevron-right",14)}</button></span>${vwCal?vwCalHtml(v):""}</span>`;
}
function vwCalHtml(v){
  const p=vwCal,rec=vwDays[`${v.id}|${p.y}-${p.m}`],first=new Date(p.y,p.m,1),shift=(first.getDay()+6)%7,n=new Date(p.y,p.m+1,0).getDate();
  const today=vwDayStart(Date.now()),sel=v.tl.day;
  let g=["Пн","Вт","Ср","Чт","Пт","Сб","Вс"].map(x=>`<span class="vw-cal-dow">${i18n(x)}</span>`).join("")+"<span></span>".repeat(shift);
  for(let day=1;day<=n;day++){
    const ms=new Date(p.y,p.m,day).getTime(),r=rec?.days?.[vwYmd(new Date(ms))],future=ms>today;
    const st=future?"fut":r===true?"rec":r===false?"no":"unk",ok=!future&&r!==false;
    const tip=future?"":r===true?"Есть запись":r===false?"В этот день записей нет":"Консоль ещё не знает, есть ли запись";
    g+=`<button type="button" class="vw-cal-d ${st}${ms===today?" today":""}" ${ok?onEv("click",["vwCalDay",day]):"disabled"} aria-pressed="${ms===sel}" ${tip?`data-tip="${i18n(tip)}"`:""}>${day}</button>`;
  }
  const mon=first.toLocaleDateString(uiLang==="ru"?"ru-RU":"en-GB",{month:"long",year:"numeric"}),next=new Date(p.y,p.m+1,1).getTime()>today;
  return`<div class="vw-cal" data-vw-cal role="dialog" aria-label="${i18n("Календарь записи")}">
    <div class="vw-cal-top"><button type="button" class="vw-cb" aria-label="${i18n("Предыдущий месяц")}" ${onEv("click",["vwCalMon",-1])}>${lu("chevron-left",16)}</button><span class="vw-cal-mon">${escHtml(mon)}</span><button type="button" class="vw-cb" aria-label="${i18n("Следующий месяц")}" ${next?"disabled":""} ${onEv("click",["vwCalMon",1])}>${lu("chevron-right",16)}</button></div>
    <div class="vw-cal-grid">${g}</div>
    <div class="vw-cal-lg"><span><i class="rec"></i>${i18n("есть запись")}</span><span><i class="no"></i>${i18n("нет записи")}</span>${rec?.busy?`<span class="sub">${i18n("Загрузка…")}</span>`:""}</div>
    ${rec?.gone?`<p class="sub">${i18n("Не все хранилища ответили. Записей может быть больше.")}</p>`:""}
    <div class="vw-cal-f"><button type="button" class="btn s" ${onEv("click",["vwCalToday"])}>${i18n("Сегодня")}</button></div>
  </div>`;
}
// Разметка шкалы перерисована: фокус — на день календаря (открыт) или на кнопку календаря (закрыт)
function vwCalFocus(){
  const c=document.querySelector("#main [data-vw-cal]");
  (c?.querySelector(".vw-cal-d[aria-pressed=true]:not([disabled]),.vw-cal-d.today:not([disabled]),.vw-cal-d:not([disabled])")||(c?null:document.querySelector("#main .vw-calb")))?.focus({preventScroll:true});
}
function vwCalToggle(){
  if(vwCal)return vwCalClose(true);
  const d=new Date(lv?.tl?.day||Date.now());vwCal={y:d.getFullYear(),m:d.getMonth()};vwCalLoad();viewFill();vwCalFocus();
}
function vwCalClose(focus){vwCal=null;viewFill();if(focus)vwCalFocus()}
function vwCalMon(step){if(!vwCal)return;const d=new Date(vwCal.y,vwCal.m+step,1);if(d.getTime()>Date.now())return;vwCal={y:d.getFullYear(),m:d.getMonth()};vwCalLoad();viewFill();document.querySelector("#main .vw-cal-top button")?.focus({preventScroll:true})}
function vwCalLoad(){
  const v=lv,p=vwCal;if(!v||!p||!can("getUnitRecordingDays"))return;
  const key=`${v.id}|${p.y}-${p.m}`;if(vwDays[key])return;
  vwDays[key]={busy:true,days:{}};
  API.get(`/units/${v.id}/recording-days`,{from:vwYmd(new Date(p.y,p.m,1)),to:vwYmd(new Date(Math.min(new Date(p.y,p.m+1,0).getTime(),Date.now())))}).then(r=>{
    const o={};r.days.forEach(x=>o[x.date]=x.recorded);vwDays[key]={days:o,gone:r.unavailable?.length>0};viewFill();
  }).catch(e=>{delete vwDays[key];toast(problemText(e))});
}
function vwDaySet(ms){const v=lv;if(!v?.tl)return;v.tl.day=vwDayStart(ms);v.tl.range=null;v.tl.dayPlay=true;vwCal=null;tlLoad(v)}
function vwCalDay(day){if(vwCal)vwDaySet(new Date(vwCal.y,vwCal.m,day).getTime())}
function vwCalToday(){vwDaySet(Date.now())}
function vwDayStep(d){
  const t=lv?.tl;if(!t)return;
  const base=new Date(vwDayStart(t.vc||Date.now()));base.setDate(base.getDate()+d);
  if(base.getTime()>Date.now())return;vwDaySet(base.getTime());
}
// Сутки загружены: запись — с первого отрезка суток; записей нет — сказать словами
function vwDayGo(v){
  const s=v.tl.spans.find(x=>!x.fenced)||v.tl.spans[0];
  if(!s){toast(i18n("В эти сутки записей нет"));return}
  vwSeekTo(v,Math.max(s.startMs,v.tl.from));
}
onListen(import.meta.url,document,"pointerdown",e=>{if(vwCal&&!e.target.closest?.(".vw-calw"))vwCalClose()});

// Шкала: окно, подсистема и легенда — над полосой; список событий — в панели «События»
function vwTlHtml(v,n){
  const t=v.tl,fix=can("fetchUnitArchive")&&n.arch?tlFixable(t):[];
  const lg=(c,l)=>`<span class="vw-lg"><i class="${c}"></i>${i18n(l)}</span>`;
  return`<div class="vw-tlh"><div class="vw-seg" role="group" aria-label="${i18n("Период на шкале")}">${TL_WINDOWS.map(([k,l])=>`<button type="button" class="vw-segb" aria-pressed="${(t.zk||"1h")===k}" data-tl-win="${k}" data-tip="${i18n("Масштаб шкалы")}" ${onEv("click",["vwWin",k])}>${i18n(l)}</button>`).join("")}</div>${vwCalBtnHtml(v)}
      <label class="vw-src">${i18n("Подсистема")} <select data-tl-source ${onEv("change",["tlSource",onEv.value])}><option value="">${i18n("Все")}</option>${t.sources.map(s=>`<option value="${escHtml(s)}" ${s===t.source?"selected":""}>${escHtml(s)}</option>`).join("")}</select></label>
      <span class="sub">${t.busy?i18n("Загрузка…"):t.spans.length?"":i18n("За этот период записей нет")}</span>
      <span class="vw-grow"></span>
      <span class="vw-lgs">${lg("tl-s","Запись")}${lg("tl-s bak","Только в резервном")}${lg("tl-s dev","На устройстве")}${lg("tl-e","Событие")}${lg("tl-m","Отметка")}</span></div>
    ${vwBarHtml(v)}
    ${t.next?`<button type="button" class="lk" data-tl-more ${onEv("click",["tlMore"])}>${i18n("Показать дальше")}</button>`:""}
    ${t.err?`<div class="nt bk-warn">${escHtml(t.err)}</div>`:""}
    ${t.gone.map(g=>`<div class="nt" data-tl-gone>${tlGoneWords(g)}</div>`).join("")}
    ${fix.map((x,i)=>`<div class="ln"><div>${i18n("Только в резервном или на устройстве")}: ${escHtml(tlDate(x.from))}–${escHtml(tlClock(x.to))}</div><button type="button" class="btn s" data-tl-fix ${onEv("click",["tlFetch",i])}>${i18n("Закрепить")}</button></div>`).join("")}`;
}
function vwTlEvHtml(v){
  const t=v.tl;if(!t)return"";
  const ev=t.ev.map(e=>{const late=Date.parse(e.at)-eventMs(e)>=2000;
    return`<li class="tl-go" ${onEv("click",["pbEvent",eventMs(e)])}><span class="sub">${escHtml(tlDate(eventMs(e)))}</span> ${escHtml(e.text)}${late?` <span class="sub">${i18n("записано в")} ${escHtml(tlClock(Date.parse(e.at)))}</span>`:""}</li>`}).join("");
  return(ev?`<ul class="tl-ev">${ev}</ul>`:`<p class="sub">${i18n(t.busy?"Загрузка…":"За этот период событий нет")}</p>`)
    +(t.trunc?`<p class="sub">${i18n("Показаны последние 200 событий")}</p>`:"")+(t.withheld?`<p class="sub">${i18n("Скрыто правами")}: ${t.withheld}</p>`:"");
}
function vwRelayHtml(v){
  if(!can("runUnitAction"))return"";
  const rows=(v.kids||[]).filter(d=>handOf(d,"relay")).map(d=>{
    const off=d.online===false?`disabled data-tip="${i18n("Нет связи с устройством. Команду можно отправить, когда связь вернётся.")}"`:"";
    return`<tr data-relay="${escHtml(d.id)}"><td>${escHtml(locName(d))}</td><td class="ca-x"><button type="button" class="btn s" ${off} ${onEv("click",["relaySet",`${d.id}`,true])}>${i18n("Замкнуть реле")}</button> <button type="button" class="btn s" ${off} ${onEv("click",["relaySet",`${d.id}`,false])}>${i18n("Разомкнуть реле")}</button> <button type="button" class="btn s" ${off} ${onEv("click",["relaySet",`${d.id}`,true,1000])}>${i18n("Импульс 1 с")}</button></td></tr>`;
  }).join("");
  return rows?`<table class="ca-tbl vw-relays"><tbody>${rows}</tbody></table>`:`<p class="sub">${i18n("У камеры нет реле")}</p>`;
}
function vwCounts(v){
  const set=(k,nm)=>{const el=document.querySelector(`#main [data-vw-cnt="${k}"]`);if(el)el.textContent=nm?String(nm):""};
  set("ev",(v.tl?.ev?.length||0)+(v.feed?.length||0));set("marks",v.marks?.length||0);set("holds",v.holds?.length||0);
  set("relay",(v.kids||[]).filter(d=>handOf(d,"relay")).length);
  const fw=document.querySelector("#main [data-vw-feed-wrap]");if(fw)fw.hidden=!v.feedOn;
}
// Потоки камеры: первый — основной, Device.res и Device.fps — это он
function camStreams(n){return n?.streams?.length?n.streams:[{id:"main",name:"Основной"}]}
const cvCfg=new Map();
// Сервер принимает это свойство потока: оно есть в схеме вида stream и не только для чтения. Нет — поле остаётся заглушкой
// страницы (сервер с профилем vms.stream/1 1.1 и раньше)
function cvSrvOk(f){const p=KINDS.get("stream")?.schema?.properties?.[f];return!!p&&!p.readOnly}

// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({expAgain,expAreaReset,expCal,expCalDay,expCalMon,expCamAll,expCamGo,expCamsPop,expCamTog,expCancel,
  expCancelForm,expCheckSoon:function(...a){return expCheckSoon.apply(this,a)},expCropCancel,expCropDown,expCropOk,
  expCropStart,expDel,expFile,expFromCam,expFromMark,expGo,expGrab,expNew,expPeriodAdd,expPeriodDel,expPeriodSet,
  expPick1,expPickClose,expPickQ,expPickTab,expRepaint,expRetry,expSet,expSupType,expTabGo,expTitleTog,expTracksPop,
  expTrackTog,holdAsk,holdDrop,holdRecsCheck,holdsMore,holdVerify,liveMove,liveNetSet,liveOpen,liveStreamSet,
  liveToggle,markAdd,markLenSet,markTypeSet,mvOpen,mvPick,mvSet,mvType,pbEvent,recCopyAdd,recCopyDrop,recCopyMove,
  recCopySearch,recTargetSet,relaySet,relayTest,spkTest,talkToggle,tlFetch,tlMore,tlSource,vwCalDay,vwCalMon,
  vwCalToday,vwCalToggle,vwDayStep,vwEvJump,vwFrame,vwFull,vwGoLive,vwKey,vwKeysToggle,vwMute,vwPP,vwRate,vwSizeDown,
  vwSizeKey,vwSizeReset,vwSkip,vwTlDown,vwTlKey,vwVidClick,vwVidDbl,vwWin});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,dirty,i18n,ic,locName,lu,onEv,onListen,onReg,open,searchMatchCache,sel,selFolder,treeMatchCache,
  TYPE_PAUSE_MS,typeLater,uiLang} from "./boot.js";
import {ACS_TYPES,API,can,canWrite,cardFns,domains,handCam,handOf,handScreen,hwApplyUnit,hwVer,INFRA_SCREENS,kindCan,
  KINDS,LIM,nodeKind,nodeProps,NORM_CODE,rowTrim,servers,typeIn,unitAction,unitRec,unitsAll} from "./data-kinds.js";
import {discReset,hwAddRow,hwEnsure,nodeFieldOff,problemText,unitProps} from "./schema-forms.js";
import {arch,deviceDomain,flatFolders,folderById,nodeDomainId,serverPinned} from "./system-model.js";
import {expNoRef,expRefDone,expRefEnsure,find,path,srvName,walkAll} from "./automation-server.js";
import {cardDiff,cardDraft,cardEnsureBase,hwReloading,TAB_DRAFT} from "./drafts.js";
import {canToggleEnabled,openNode} from "./net-poll.js";
import {askConfirm,closeTreeCtx,escHtml,hlText,mainHd,matchesText,qval,setApp,setD,toast} from "./nav-toasts.js";
import {fs,hwFlashLanding,paintMain,pick,renderTreeSoon} from "./tree.js";
import {g7ClusterOf,g7ShortName} from "./topology.js";
import {tctxItem} from "./tree-menu.js";
import {card} from "./export-template.js";
import {gear} from "./card-tabs.js";
import {plural} from "./pager.js";
import {fl,moveLanding} from "./folders.js";
import {lagText} from "./server-props.js";
import {accSw} from "./access-roles.js";
import {paint} from "./paint.js";
import {bulkOpenMenuAt} from "./bulk-ops.js";
import {cpVal,pendingDelHas,scheduleDelete} from "./queue.js";
import {CBX_MIN} from "./long-list.js";
export {archHoldKinds,camStreams,cvCfg,cvSrvOk,eventMs,exp2,EXP_CODEC,EXP_DEF,EXP_HIDE,EXP_OVER,EXP_PART,
  EXP_PART_CODE,EXP_REF,EXP_REFSet,EXP_STATE,EXP_TAB_OF,EXP_TITLE,expAgain,expAreaReset,expAreaText,expAutoName,
  expBody,expCal,expCalDay,expCalHtml,expCalLoad,expCalMon,expCamAll,expCamGo,expCamName,expCamsPop,expCamTog,
  expCancel,expCancelForm,expCheckSoon,expCheckSoonSet,expChk,expChk1,expChkSeq,expChkSet,expChkT,expCrop,
  expCropCancel,expCropDown,expCropOk,expCropStart,expD,expDays,expDel,expDelRun,expDets,expDraftNew,expDraftOf,
  expDSet,expDurText,expErrHtml,expErrs,expErrText,expFile,expFmt,expFormUI,expFrame,expFromAssist,expFromCam,
  expFromMark,expGo,expGrab,expGrantLoad,expGrantV,expGrantVSet,expGroups,expJobHtml,expJobTitle,expLive,expLoad,
  expMainHtml,expMb,expMulti,expNew,expNum,expOn,expOneFile,expOnEvent,expOpen,expPeriodAdd,expPeriodDel,expPeriodSet,
  expPick,expPick1,expPickClose,expPickHtml,expPickLoad,expPickQ,expPickSeq,expPickSet,expPickTab,expPrintWait,
  expRepaint,expRetry,expRetryAsk,expRow,expRowOf,expRows,expRowsSet,expSecText,expSections,expSel,expSelHtml,
  expSelSet,expSet,expShown,expSupType,expTabGo,expTimeParse,expTimeText,expTitleTog,expTouched,expTracksHtml,
  expTracksPop,expTrackTog,expUI,expUpsert,expWhen,HOLD_RESULT,HOLD_WORDS,holdAsk,holdDrop,holdLocal,holdRecsCheck,
  holdRowHtml,holdsCardHtml,holdsHolder,holdsLoad,holdsMore,holdsRead,holdVerify,ioCascadeNotes,ioKidKeep,ioKids,
  ioKidsBusy,ioKidsCascade,ioKidsFail,ioKidsReady,kindActionIds,LIVE_FEED_MAX,LIVE_ICE_WAIT,LIVE_OFFERS,LIVE_RETRY_MS,
  LIVE_STUB_NOTE,LIVE_TOKEN_MARGIN,liveActsHtml,liveAsk,liveBody,liveBox,liveCanStart,liveClose,liveConn,liveDrop,
  liveEl,liveFeedAdd,liveFeedHtml,liveFeedRead,liveFeedStart,liveFrameHtml,liveGo,liveH265Dynamic,liveH265Ok,
  liveHangUp,liveJournal,liveMove,liveNeedsH265,liveNetSet,liveNew,liveOpen,livePlay,liveRefuse,liveRestart,liveSay,
  liveSceneSvg,liveShow,liveStart,liveStop,liveStreamSet,liveSync,liveTitle,liveToggle,liveVideoEl,liveWordsOf,lv,
  markAdd,markLen,markLenSet,marksCardHtml,marksLoad,markType,markTypeSet,mvCan,mvCur,mvFieldHtml,mvKinds,mvLabel,
  mvLand,mvListHtml,mvMenuHtml,mvOpen,mvPick,mvPickState,mvPickStateSet,mvRows,mvSet,mvShown,mvSrv,mvTargets,mvType,
  PB_RETRY_MS,PB_STUB_NOTE,pbDrop,pbEvent,pbFail,pbGoOn,pbHead,pbMoment,pbNextSpan,pbPiece,pbPlay,pbWords,periphBusy,
  periphBusyAttr,periphSaved,periphTestRefresh,periphWaitReset,REC_COPY_SHOWN,recClusterKey,recCopiesHtml,recCopyAdd,
  recCopyDrop,recCopyFind,recCopyListHtml,recCopyMove,recCopyPaint,recCopySearch,recServerLabel,recTakenWord,
  recTargetCardHtml,recTargetPut,recTargetSet,recTargetText,RELAY_TEST_MS,relaySet,relayTest,relayTestHtml,
  relayTestWhy,SPK_WHY,spkAdd,spkAddSet,spkDefault,spkFileName,spkFiles,spkFilesCount,spkFilesDiffText,spkSrvVal,
  spkTest,spkTestHtml,spkVal,talk,TALK_OFFERS,talkEnd,talkSay,talkSpk,talkStart,talkToggle,TL_PAGE,TL_WINDOWS,tlClock,
  tlDate,tlEvents,tlFetch,tlFixable,tlGoneWords,tlLoad,tlMore,tlNew,tlPos,tlSource,tlTake,tlWin,treeExp,viewEntity,
  viewFill,viewKidsLoad,viewOpen,VW_KEYS,VW_MIN_H,VW_MINOR,VW_PREROLL,VW_RATES,VW_SKIP,VW_STEPS,VW_ZMAX,VW_ZMIN,vwAt,
  vwBarEl,vwBarHtml,vwBig,vwBox,vwCal,vwCalBtnHtml,vwCalClose,vwCalDay,vwCalFocus,vwCalHtml,vwCalLoad,vwCalMon,
  vwCalToday,vwCalToggle,vwClickT,vwCode,vwCounts,vwCtlHtml,vwCtlShow,vwDayGo,vwDays,vwDaySet,vwDayStart,vwDayStep,
  vwDayText,vwEnsT,vwEnsureData,vwEvJump,vwFrame,vwFull,vwFullText,vwGoLive,vwH,vwHoverAt,vwHoverHide,vwHvOn,vwKey,
  vwKeysHtml,vwKeysToggle,vwLoaded,vwMaxH,vwMaxSet,vwModeShow,vwMomentOf,vwMute,vwMuted,vwOnCtl,vwPP,vwRate,
  vwRateStep,vwRateText,vwRelayHtml,vwRepeatSkip,vwRepT,vwSeekTo,vwShown,vwSizeApply,vwSizeDown,vwSizeKey,vwSizeReset,
  vwSkip,vwTicksView,vwTime,vwTlDown,vwTlEvHtml,vwTlHtml,vwTlKey,vwVidClick,vwVidDbl,vwView,vwWin,vwYmd,vwZoomBy,
  whepAuth,whepFetch,whepPost,whepRetryable,whepSessionUrl};
