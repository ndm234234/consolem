// ── Добавить детекторы: по шагам, каждый шаг — одно решение ──────
// Ничего не создаётся до «Создать»: одна операция POST /operations, шаг create на камеру и детектор
let dc=null;
function dcSet(v){return dc=v}
function detCams(){
  const out=[],seen=new Set();
  walkSliceObjects(n=>{if(handCam(n)&&!seen.has(n.id)&&!blockedId(n.id)){seen.add(n.id);out.push(n)}});
  return out.sort((a,b)=>locName(a).localeCompare(locName(b),"ru",{numeric:true}));
}
async function dcLoad(){
  let read=true;
  try{
    const rows=[];let cursor=null;
    // Камеры — по профилю vms.camera/1, не по коду вида
    do{const r=await API.get("/units",{implements:"vms.camera/1",cursor,limit:LIM.pageMax});rows.push(...r.items);cursor=r.nextCursor||null}while(cursor&&rows.length<LIM.selectMax);
    await hwEnsure(rows.map(r=>r.parentId));
    rows.forEach(hwAddRow);
    await hwFullAll(rows.map(r=>r.uid));
  }catch(e){read=false;toast(problemText(e))}
  treeMatchCache.clear();searchMatchCache.clear();
  if(dc){dc.ready=true;if(read)dcPrune();if(dcStepKey()==="zones")dcZoneEnter();renderDetCreate()}
}
// ── Единый мастер ─────────────────────────────────────────────────────
// Все процессы создания устроены как «Добавить детекторы»: окно по центру, шаги кнопками, размер окна идёт за шагом,
// в подвале «Отмена», итог, «Назад» и кнопка, которая называет результат. Клик мимо и Escape окно не закрывают.
// Окно закрывает одна кнопка «×»: незавершённое остаётся в доке внизу справа, удаляет его только «Отмена».
// off(i) — почему шага нет у выбранного: шаг остаётся в полосе с пометкой «Не поддерживается», мастер его пропускает
function wzBarHtml(steps,cur,reach,on,saved,off){
  const bar=steps.map((x,i)=>{const no=off?off(i):"";return`${i?`<span class="dc-st-sep"></span>`:""}<button type="button" class="dc-st ${i===cur?"on":""}${no?" off":""}" ${reach(i)&&!no?"":"disabled"} ${no?`data-tip="${escHtml(no)}"`:""} aria-current="${i===cur?"step":"false"}" ${onEv("click",[...on,`${i}`])}><span class="cp-step">${no?"–":i<cur?lu("check",11):i+1}</span>${i18n(x.t)}${no?`<span class="dc-st-off">${i18n("Не поддерживается")}</span>`:""}</button>`}).join("");
  return`<div class="dc-steps">${bar}${saved?`<span class="dc-saved">${i18n("Черновик сохраняется сам")}</span>`:""}</div>`;
}
function wzFootHtml(o){
  const n=o.next;
  return`<button type="button" class="btn" ${onEv("click",o.cancel)}>${i18n("Отмена")}</button>${o.extra||""}<span class="tfoot-gap"></span><span class="dc-sum">${o.sum||""}</span>${o.back?`<button type="button" class="btn" ${onEv("click",o.back)}>${i18n("Назад")}</button>`:""}${n?`<button type="button" class="btn pri" ${n.id?`id="${n.id}"`:""} ${n.off?"disabled":""} ${onEv("click",n.on)}>${n.label}</button>`:""}`;
}
// Кнопка в заголовке — одна. «Свернуть» рядом с ней делала то же самое, и пользователь выбирал между одинаковыми кнопками.
// У мастера с черновиком подсказка говорит, что черновик останется, а строка дока моргает после закрытия (wzDockFlash)
function wzToolsHtml(id,cls,domId){
  const t=i18n(WZD[id]?"Закрыть: черновик сохранится":"Закрыть");
  return`<span class="${cls||"wz-tools"}"${domId?` id="${domId}"`:""}><button type="button" class="dc-x" aria-label="${i18n("Закрыть")}" data-tip="${t}" ${onEv("click",["wzClose",id])}>${lu("x")}</button></span>`;
}
// Строка дока показывает, куда ушёл черновик: два всплеска, как у acc-flash
function wzDockFlash(el){
  if(!el)return;
  el.classList.remove("wz-dock-flash");void el.offsetWidth;el.classList.add("wz-dock-flash");
  el.addEventListener("animationend",()=>el.classList.remove("wz-dock-flash"),{once:true});
}
// Окно идёт за содержимым: возвращаем прежний размер, меряем новый и даём CSS дойти до него.
// stick — высота остаётся заданной (содержимое растягивается по окну); grow — окно не сжимается внутри одного шага
const wzFitSt=new WeakMap();
function wzFit(box,was,key,o={}){
  if(!box)return;
  const st=wzFitSt.get(box)||{key:"",t:0,h:0};wzFitSt.set(box,st);
  const same=key===st.key;st.key=key;
  clearTimeout(st.t);box.classList.remove("dc-anim","wz-anim");
  box.style.transition="none";box.style.width=box.style.height="";
  const now=box.getBoundingClientRect(),w=now.width;
  const h=same&&o.grow?Math.max(now.height,Math.min(st.h,innerHeight*.92)):now.height;
  st.h=h;
  if(!was||(Math.abs(was.width-w)<2&&Math.abs(was.height-h)<2)){box.style.height=o.stick?`${h}px`:"";void box.offsetWidth;box.style.transition="";return}
  box.style.width=`${was.width}px`;box.style.height=`${was.height}px`;
  box.classList.add("dc-anim","wz-anim");
  void box.offsetWidth;
  box.style.transition="";
  box.style.width=`${w}px`;box.style.height=`${h}px`;
  st.t=setTimeout(()=>{box.classList.remove("dc-anim","wz-anim");box.style.width="";if(!o.stick)box.style.height=""},300);
}
const WZ_SIZES=["wz-s","wz-m","wz-l","wz-xl","wz-xxl","wz-tall","wz-split"];
function wzSize(box,size){box.classList.remove(...WZ_SIZES);String(size).split(" ").forEach(x=>box.classList.add("wz-"+x))}
// Перерисовка окна-маски (окна раздела «Права»)
function wzPaintDr(id,key,size,bar,body,foot){
  const el=document.getElementById(id),box=el.querySelector(".wz-win"),bd=document.getElementById(id+"Bd");
  const st=wzFitSt.get(box),was=st?box.getBoundingClientRect():null,same=st?.key===key,top=same?bd.scrollTop:0;
  wzSize(box,size);
  document.getElementById(id+"St").innerHTML=bar;
  const cols=same?[...bd.querySelectorAll(".wz-col,.acc-ulist")].map(e=>e.scrollTop):[];
  bd.innerHTML=body;
  document.getElementById(id+"Ft").innerHTML=foot;
  bd.scrollTop=top;
  bd.querySelectorAll(".wz-col,.acc-ulist").forEach((e,i)=>{e.scrollTop=cols[i]||0});
  wzFit(box,was,key);
  if(!same)requestAnimationFrame(()=>bd.querySelector("input:not([type=checkbox]):not([type=radio]):not([disabled]),textarea")?.focus());
}
// То же в окне #bmodal: оно одно на всё приложение, поэтому мастер занимает его целиком
function wzPaintBm(id,key,size,title,bar,body,foot){
  const open=document.querySelector("#bmodal.open .dc-box"),was=open?open.getBoundingClientRect():null;
  const sc=document.querySelector("#bmBody .wz-scroll"),st=open&&wzFitSt.get(open),top=sc&&st?.key===key?sc.scrollTop:0;
  openBulkModal(`${title}${wzToolsHtml(id,"dc-tools")}`,`<div class="dc-step">${bar}<div class="dc-body${st?.key===key?"":" dc-fade"}"><section class="cp-col"><div class="cp-scroll wz-scroll">${body}</div></section></div></div>`,foot,`bbox-wide bbox-copy dc-box wz-${size}`);
  const box=document.querySelector("#bmodal .dc-box");
  wzFit(box,was,key);
  const n=document.querySelector("#bmBody .wz-scroll");if(n)n.scrollTop=top;
}
// Первая причина, по которой шаг не пройти: видна в подвале, а не молча
function wzErrSum(keys,e,lb){
  const k=keys.find(x=>e[x]);if(!k)return"";
  const t=i18n(e[k]);
  return lb[k]?`${i18n(lb[k])}: ${t.charAt(0).toLowerCase()}${t.slice(1)}`:t;
}
// Черновики: живут в браузере, на сервер ничего не уходит. Секреты в localStorage не пишем: они только в памяти вкладки
const WZ_SECRET=/pass|pwd|secret|token|accesskey/i;
const wzMem={};
function wzKey(id){return"cfg.wz."+id}
function wzPack(id,s){
  const d=WZD[id];
  return JSON.stringify(d.pack?d.pack(s):s,(k,v)=>WZ_SECRET.test(k)?undefined:v instanceof Set?{__set:[...v]}:v);
}
function wzSave(id){
  const d=WZD[id],s=d?.get();if(!s||d.peek)return;
  try{if(d.work(s))localStorage.setItem(wzKey(id),wzPack(id,s));else localStorage.removeItem(wzKey(id))}catch(e){}
}
function wzPeek(id){
  const d=WZD[id];if(d.peek)return d.peek();
  if(wzMem[id])return wzMem[id];
  try{const t=localStorage.getItem(wzKey(id));return t?JSON.parse(t,(k,v)=>v&&v.__set?new Set(v.__set):v):null}catch(e){return null}
}
function wzDrop(id){delete wzMem[id];try{localStorage.removeItem(wzKey(id))}catch(e){}wzDock()}
function wzClose(id){
  const d=WZD[id];
  if(!d){if(id)accDrawerClose(id);else closeWizard();return}
  const s=d.get();
  // s пустое — окно открыто не на создание (переименование группы): чужой черновик не трогаем
  const kept=!!s&&d.work(s);
  if(kept){if(!d.peek)wzMem[id]=s;wzSave(id)}else if(s)wzDrop(id);
  // Моргает только черновик этого окна: переименование группы чужой черновик в доке не подсвечивает
  d.hide();wzDock();if(kept)wzDockFlash(document.getElementById("wzDock-"+id));
}
function wzResume(id){
  const d=WZD[id],s=wzPeek(id);if(!s)return;
  if(d.valid&&!d.valid(s)){wzDrop(id);toast(i18n(d.gone||"Черновик устарел. Объекта для этого черновика больше нет"));return}
  delete wzMem[id];d.set?.(s);d.show(s);wzDock();
}
function wzCancel(id){
  // Мастер правила открыт со страницы встроенного хранилища — отмена возвращает на эту страницу
  const back=id==="rule"?WZD.rule.get()?.back:null;   // свёрнутый черновик (док) возврата не знает
  const d=WZD[id],s=d.get()||wzPeek(id),stop=()=>{d.clear?.();wzDrop(id);d.hide();if(back)ruleNewReturn(back)};
  if(d.busy?.()){toast("Консоль ещё применяет план. Подождать конца");return}
  if(!s||!d.work(s)||back){stop();return}   // с хранилища выбран только шаблон: та же кнопка вернёт его, спрашивать не о чем
  askConfirm(i18n("Отменить создание?"),i18n(d.lost),"",i18n(d.drop||"Удалить черновик"),stop,{cancelLabel:i18n("Остаться")});
}
function wzCancelQuiet(id){const d=WZD[id];d.clear?.();wzDrop(id);d.hide()}
// Вход в мастер. Есть незавершённое: то же место — продолжаем, другое — спрашиваем
function wzStart(id,fresh,same){
  const s=wzPeek(id);
  if(s&&WZD[id].valid&&!WZD[id].valid(s)){wzDrop(id);fresh();return}
  if(!s||!WZD[id].work(s)){fresh();return}
  if(typeof same!=="function"||same(s)){wzResume(id);return}
  askConfirm(i18n("Есть незавершённое создание"),`${i18n(WZD[id].t)}${WZD[id].sum(s)?": "+WZD[id].sum(s):""}`,i18n("Новое создание заменит его."),i18n("Начать заново"),()=>{wzDrop(id);fresh()},{rawMsg:true,cancelLabel:i18n("Оставить")});
}
function wzDocks(){
  let c=document.getElementById("wzDocks");
  if(!c){c=document.createElement("div");c.id="wzDocks";c.className="wz-docks";document.body.appendChild(c)}
  return c;
}
// Что есть незавершённого, видно в любом разделе
function wzDock(){
  const c=wzDocks();
  Object.keys(WZD).forEach(id=>{
    const d=WZD[id],rowId="wzDock-"+id;
    let el=document.getElementById(rowId);
    const s=d.get()?null:wzPeek(id);
    if(!s||!d.work(s)){el?.remove();return}
    if(!el){el=document.createElement("div");el.id=rowId;el.className="dc-dock";el.setAttribute("role","status");c.appendChild(el)}
    const[i,n,step]=d.where(s),sum=d.sum(s);
    el.innerHTML=`<span class="dc-dock-t"><b>${i18n(d.t)}</b><small>${n>1?`${i18n("Шаг")} ${i+1} ${i18n("из")} ${n}: ${i18n(step)}`:""}${n>1&&sum?" · ":""}${sum}</small></span><button type="button" class="btn s pri" ${onEv("click",["wzResume",id])}>${i18n("Продолжить")}</button><button type="button" class="btn s btn-icon" data-tip="${i18n(d.drop||"Удалить черновик")}" aria-label="${i18n(d.drop||"Удалить черновик")}" ${onEv("click",["wzCancel",id])}>${lu("x")}</button>`;
  });
}
onListen(import.meta.url,window,"load",()=>wzDock());
onListen(import.meta.url,window,"pagehide",()=>Object.keys(WZD).forEach(wzSave));
const WZD={
  srv:{t:"Добавление серверов",lost:"Консоль не сохранит выбранные серверы и введённые адреса.",
    get:()=>wizOpen()&&wizd?.mode==="server-add"?wizd:null,hide:()=>closeWizard(),
    show:s=>{openAddServers(s.domain,false,s)},
    work:s=>!!(s.ipText||"").trim()||!!s.ipPick?.size,
    pack:s=>({domain:s.domain,ipText:s.ipText||"",srvStep:0,ipPick:new Set()}),
    where:s=>[s.srvStep||0,SRV_STEPS.length,SRV_STEPS[s.srvStep||0].t],
    sum:s=>s.ipPick?.size?`${i18n("выбрано")} ${s.ipPick.size}`:escHtml(locName(domainById(s.domain)||{}))},
  plan:{t:"Добавление устройств",lost:"Консоль удалит строки плана. Вернуть их можно сразу после отмены, в уведомлении внизу.",
    get:()=>planInDrawer()?addPlan:null,peek:()=>addPlan,busy:()=>!!addPlan.applying,hide:()=>closeWizard(),clear:()=>planClear(),
    show:()=>planHeadOpen(),work:s=>s.rows.length+s.links.length>0,
    where:()=>[1,DEV_STEPS.length,DEV_STEPS[1].t],sum:s=>`${i18n("в плане")} ${s.rows.length+s.links.length}`},
  arch:{t:"Новое хранилище",lost:"Консоль не сохранит выбранный вид и настройки хранилища.",
    get:()=>an,set:s=>{anSet(s);if(s.needKey&&!s.vol?.secret&&!s.vol?.pass)s.step=Math.min(s.step||0,2)},hide:()=>{anSet(null);closeBulkModal()},show:()=>{if(app!=="hw"&&!setApp("hw"))return;renderArchNew()},
    pack:s=>({...s,needKey:!!(s.vol?.secret||s.vol?.pass)}),
    work:s=>!!(s.step||s.name.trim()),
    where:s=>[s.step||0,AN_STEPS.length,AN_STEPS[s.step||0].t],sum:s=>escHtml(s.name.trim()||i18n(archKindName(s.kind)))},
  accWiz:{t:"Новая роль",lost:"Консоль не сохранит имя, права и назначения роли.",drop:"Не создавать",
    get:()=>accWz,set:s=>{s.pwd=s.pwd||"";s.ugs=new Set([...s.ugs].filter(id=>accUG(id)));s.assigned=new Set([...s.assigned].filter(id=>accUser(id)));accWzSet(s)},hide:()=>accDrawerClose("accWiz"),show:()=>{accDrawer("accWiz","Новая роль");accWzRender()},
    work:s=>!!(s.step||s.name.trim()),
    where:s=>[s.step,ACC_WZ.length,ACC_WZ[s.step][1]],sum:s=>s.name.trim()?`«${escHtml(s.name.trim())}»`:""},
  accUd:{t:"Новый пользователь",lost:"Консоль не сохранит заполненные поля и выбранные роли.",drop:"Не создавать",
    get:()=>accUd,set:s=>{s.pwd=s.pwd||"";s.roles=new Set([...s.roles].filter(id=>accRole(id)));accUdSet(s)},hide:()=>accDrawerClose("accUd"),show:()=>{accDrawer("accUd","Новый пользователь");accUdRender()},
    work:s=>!!(s.step||s.login.trim()||s.uname.trim()),
    where:s=>[s.step,ACC_UD.length,ACC_UD[s.step][1]],sum:s=>escHtml(s.login.trim())},
  accCt:{t:"Новый каталог",lost:"Параметры подключения пропадут.",drop:"Не создавать",
    get:()=>accCt,set:s=>{s.pass=s.pass||"";accCtSet(s)},hide:()=>accDrawerClose("accCt"),show:()=>{accDrawer("accCt","Добавить каталог");accCtRender()},
    work:s=>!!(s.step||s.n.trim()||s.server.trim()),
    where:s=>[s.step,ACC_CT.length,ACC_CT[s.step][1]],sum:s=>escHtml(s.n.trim())},
  // Короткие мастера. Сохраняем при закрытии и при уходе со страницы
  rule:{t:"Новое правило",lost:"Консоль не сохранит выбранный запуск и шаблон.",drop:"Не создавать",
    get:()=>document.querySelector("#bmodal.open [data-rnw]")?rnw:null,set:s=>{rnwSet({...s,back:null})},hide:()=>closeBulkModal(),show:()=>{if(app!=="rules"&&!setApp("rules"))return;ruleNewRender()},
    work:s=>!!(s.step||s.tpl||s.preset||s.start!==ruleNewStartDef()),
    where:s=>[s.step||0,RULE_NEW_STEPS.length,RULE_NEW_STEPS[s.step||0].t],sum:s=>escHtml(i18n((RULE_STARTS.find(([id])=>id===s.start)||[])[1]||""))},
  accUg:{t:"Новая группа пользователей",lost:"Консоль не сохранит название и описание группы.",drop:"Не создавать",
    get:()=>accDrawerOpen("accUg")&&accUgd&&!accUgd.gid?accUgd:null,set:s=>{accData();s.members=(s.members||[]).filter(id=>accUser(id));accUgdSet(s)},hide:()=>accDrawerClose("accUg"),show:()=>accUgPaint(),
    work:s=>!!(s.name.trim()||s.comment.trim()||s.members?.length),
    where:()=>[0,1,""],sum:s=>escHtml(s.name.trim())},
  accCg:{t:"Подключение группы каталога",lost:"Консоль не сохранит название, роли и срок группы.",drop:"Не создавать",
    get:()=>accDrawerOpen("accCg")?accCg:null,set:s=>{s.roles=new Set([...s.roles].filter(id=>accRole(id)));accCgSet(s)},hide:()=>accDrawerClose("accCg"),show:()=>{accDrawer("accCg","Подключить группу каталога");accCgRender()},
    valid:s=>{accData();return accCat(s.cid)?.avail[s.idx]?.dn===s.dn},gone:"Черновик устарел. Этой группы больше нет в каталоге",
    work:s=>!!(s.step||s.roles.size||s.until||s.name!==s.name0),
    where:s=>[s.step,ACC_CG.length,ACC_CG[s.step][1]],sum:s=>escHtml(s.name.trim())},
  obj:{t:"Добавление объекта",lost:"Консоль не сохранит выбранный тип и параметры.",drop:"Не создавать",
    get:()=>{if(!wizOpen()||!wizd||wizd.mode==="server-add"||wizd.mode==="device-add")return null;wizObjGrab();wizd.step=ws;return wizd},
    set:s=>{s.drawn=0;s.resumed=true;if(s.parentId&&!find(s.parentId))s.parentId=null;wizdSet(s)},hide:()=>closeWizard(),show:s=>{if(app!=="hw"&&!setApp("hw"))return;wsSet(s.step||1);wizObjShow()},
    work:s=>!!s.mode,
    pack:s=>({from:s.from,unit:s.unit,mode:s.mode,cat:s.cat,lockedCat:s.lockedCat,type:s.type,view:s.view,domain:s.domain,server:s.server,folder:s.folder,parentId:s.parentId,step:s.step,vals:s.vals}),
    where:s=>[(s.step||1)-1,OBJ_STEPS.length,OBJ_STEPS[(s.step||1)-1].t],sum:s=>escHtml(i18n(WIZ[s.cat]?.types.find(t=>t[0]===s.type)?.[1]||""))},
  accImp:{t:"Импорт пользователей из CSV",lost:"Вставленные строки пропадут.",drop:"Не создавать",
    get:()=>accIm,set:s=>{accImSet({...s,step:0,res:null})},hide:()=>accDrawerClose("accImp"),show:()=>{accDrawer("accImp","Импорт пользователей из CSV");accImpRender()},
    work:s=>!!s.text.trim(),
    pack:s=>({...s,step:0,res:null}),
    where:s=>[s.step,ACC_IMP.length,ACC_IMP[s.step][1]],sum:s=>escHtml(s.file||"")},
};
// Мастер другого файла — wzdAdd(id, описание) при старте (onStart). Ключ встаёт в конец: док перебирает WZD по порядку
function wzdAdd(id,spec){WZD[id]=spec}
// lock — камера, с вкладки которой открыли: шага выбора камер нет
function detCreateOpen(lock){
  const saved=dc||dcPeek();
  if(saved&&(!lock||saved.lock===lock)){dcResume();return}
  if(saved){askConfirm("Есть незавершённое создание",dcSummary(saved),"Новое создание заменит его. Консоль не сохранит выбор и нарисованные зоны.","Начать заново",()=>{dcDrop();dcFresh(lock)},{rawMsg:true,cancelLabel:"Оставить"});return}
  dcFresh(lock);
}
function dcFresh(lock){
  if(busyIds().size){toast("Групповая операция ещё не закончена. Подождать её конца");return}
  // Пробел F127: без фильтра в списке детекторов выбран «Движение» — вид по умолчанию, как MotionDetection в Axxon One
  const def=DET_TYPES.includes(dl.kind)?dl.kind:DET_TYPES.includes(DET_KIND_RU.motion)?DET_KIND_RU.motion:"";
  dc={lock:lock||null,step:0,items:new Set(!lock&&def?["s:"+def]:[]),cams:new Set(lock?[lock]:[]),q:"",f:{},more:new Set(),on:true,ready:false,rule:{mode:"new",watch:false,pick:"",adv:!srcDeclared()},zoneBy:{},zoneAt:"",custom:null,set:{},fv:{},rv:{},evs:{},streamNo:0,again:false,min:false};
  renderDetCreate();dcLoad();
}
// Черновик мастера живёт в браузере: на сервер ничего не уходит до «Создать». Переживает закрытие окна и перезагрузку страницы
const DC_KEY="cfg.detCreate";
function dcHasWork(d){return(d.items.size??d.items.length)>0||(!d.lock&&(d.cams.size??d.cams.length)>0)}
function dcSave(){
  try{
    if(!dc||!dcHasWork(dc)){localStorage.removeItem(DC_KEY);return}
    const{lock,step,q,f,on,rule,zoneBy,zoneAt,custom,set,fv,rv,evs,streamNo,again}=dc;
    localStorage.setItem(DC_KEY,JSON.stringify({lock,step,items:[...dc.items],cams:[...dc.cams],q,f,on,rule,zoneBy,zoneAt,custom,set,fv,rv,evs,streamNo,again}));
  }catch(e){}
}
function dcPeek(){try{return JSON.parse(localStorage.getItem(DC_KEY)||"null")}catch(e){return null}}
function dcSummary(d){
  const n=x=>x.size??x.length;
  return`${i18n("Видов")}: ${n(d.items)}${d.lock?"":` · ${i18n("камер")}: ${n(d.cams)}`}`;
}
function dcDrop(){cardFn(DC_FE,"frame.drop")?.();dc=null;try{localStorage.removeItem(DC_KEY)}catch(e){}dcDock()}
// «×» закрывает окно, черновик остаётся в доке. Удаляет его только «Отмена»
function dcMin(){
  if(!dc)return;
  dc.min=true;dc.draw=null;dcSave();
  if(!dcHasWork(dc))dc=null;
  closeBulkModal();liveSync();dcDock();paint();wzDockFlash(document.getElementById("dcDock"));
}
function dcResume(){
  if(busyIds().size){toast("Групповая операция ещё не закончена. Подождать её конца");return}
  if(app!=="hw"){
    if(app==="rules"&&ruleDiffLive().length){toast("Сначала применить или сбросить изменения правила");return}
    if(!setApp("hw"))return;
  }
  if(!dc){const x=dcPeek();if(!x)return;dc={...x,items:new Set((x.items||[]).slice(0,1)),cams:new Set(x.cams),more:new Set(),ready:false}}
  dc.min=false;dcDock();
  if(dc.ready)dcPrune();
  renderDetCreate();
  if(!dc.ready)dcLoad();else if(dcStepKey()==="zones")dcZonePick(dc.zoneAt);
}
function dcCancel(){
  const stop=()=>{dcDrop();closeBulkModal();liveSync();paint()};
  const d=dc||dcPeek();
  if(!d||!dcHasWork(d)){stop();return}
  askConfirm("Отменить создание?","Консоль не сохранит выбранные камеры, нарисованные зоны и настройку правила.","","Удалить черновик",stop,{cancelLabel:"Остаться"});
}
// Что есть незавершённого, видно в любом разделе
function dcDock(){
  let el=document.getElementById("dcDock");
  const d=dc?(dc.min?dc:null):dcPeek();
  if(!d){el?.remove();return}
  if(!el){el=document.createElement("div");el.id="dcDock";el.className="dc-dock";el.setAttribute("role","status");wzDocks().appendChild(el)}
  const all=DC_STEPS.filter(x=>!(d.lock&&x.k==="cams")),i=Math.min(d.step,all.length-1);
  el.innerHTML=`<span class="dc-dock-t"><b>${i18n("Добавление детекторов")}</b><small>${i18n("Шаг")} ${i+1} ${i18n("из")} ${all.length}: ${i18n(all[i].t)} · ${dcSummary(d)}</small></span><button type="button" class="btn s pri" ${onEv("click",["dcResume"])}>${i18n("Продолжить")}</button><button type="button" class="btn s btn-icon" data-tip="${i18n("Удалить черновик")}" aria-label="${i18n("Удалить черновик")}" ${onEv("click",["dcCancel"])}>${lu("x")}</button>`;
}
onListen(import.meta.url,window,"load",dcDock);
// Камера могла пропасть, пока черновик лежал: выбрасываем то, чего больше нет
function dcPrune(){
  const cams=[];walkAll(n=>{if(handCam(n))cams.push(n)});
  const ids=new Set(cams.map(c=>c.id)),lost=[...dc.cams].filter(id=>!ids.has(id));
  lost.forEach(id=>dc.cams.delete(id));
  if(dc.lock&&!ids.has(dc.lock)){dc.lock=null;dc.step=0;toast("Камер этого черновика больше нет. Выбрать другие камеры")}
  else if(lost.length)toast(`${i18n("Камер больше нет в системе")}: ${lost.length}`);
  const tpl=new Set(dcTemplates(cams).map(t=>t.key));
  [...dc.items].filter(k=>k.startsWith("t:")?!tpl.has(k):k.startsWith("a:")?!detAkOn(k.slice(2),dc.lock?find(dc.lock)?.n:null):!DET_TYPES.includes(k.slice(2))).forEach(k=>dc.items.delete(k));
  if(!dc.items.size||(!dc.lock&&!dc.cams.size))dc.step=0;
}
// Выбранная камера остаётся в плане, даже если фильтр домена в шапке её скрыл
function dcUniverse(){
  const by=new Map(detCams().map(c=>[c.id,c]));
  dc.cams.forEach(id=>{const n=find(id)?.n;if(handCam(n)&&!by.has(id)&&!blockedId(id))by.set(id,n)});
  return[...by.values()];
}
const DC_STEPS=[{t:"Что создать",k:"what"},{t:"На каких камерах",k:"cams"},{t:"Настройка",k:"zones"},{t:"Правило",k:"rule"},{t:"Проверка",k:"end"}];
function dcSteps(){return DC_STEPS.filter(x=>!(dc.lock&&x.k==="cams"))}
function dcStepKey(){const a=dcSteps();return a[Math.min(dc.step,a.length-1)].k}
function dcStepGo(i){
  i=+i;
  // Пробел F126: у выбранных детекторов нет событий — шага «Правило» нет, «Далее» и «Назад» идут через него
  const a=dcSteps();if(dc.noRule&&a[i]?.k==="rule")i+=i>dc.step?1:-1;
  dc.step=Math.max(0,Math.min(i,a.length-1));dc.draw=null;
  if(dcStepKey()==="zones")dcZoneEnter();
  renderDetCreate();
}
// Виды на камере — то, что объявил драйвер: detectorOptions всех камер, по шаблону
function dcTemplates(cams){
  const by=new Map();
  cams.forEach(c=>(c.detectorOptions||[]).forEach(o=>{
    if(!by.has(o.template))by.set(o.template,{key:"t:"+o.template,o,cams:0,models:new Set()});
    const t=by.get(o.template);t.cams++;if(modelOf(c))t.models.add(modelOf(c));
  }));
  return[...by.values()];
}
function dcItemName(key,tpl){
  if(key.startsWith("s:"))return i18n(key.slice(2));
  if(key.startsWith("a:"))return i18n(DET_AK[key.slice(2)]||key.slice(2));
  return tpl.find(t=>t.key===key)?.o.name||key.slice(2);
}
// ── Пробел F127, F138, F387: поток, предел одинаковых детекторов, конфликт встроенного с серверным ──
// Камеры, на которых мастер создаёт детекторы: у мастера с камеры — она одна
function dcScopeCams(){return!dc.ready?[]:dc.lock?[find(dc.lock)?.n].filter(Boolean):dcUniverse()}
// Поток камеры по номеру (0 — первый, 1 — второй); нет такого — первый, как streams[0] в Axxon One
function dcStreamAt(cam,no){const s=camStreams(cam);return s[no]||s[0]}
// Варианты поля «Поток камеры»: имена потоков первой камеры, у которой их больше одного. Нет такой — выбирать нечего
function dcStreamOpts(){
  const c=dcScopeCams().find(x=>(x.streams?.length||0)>1);
  return c?c.streams.map((s,i)=>[i,i18n(s.name||s.id)]):[];
}
// Предел одинаковых детекторов на потоке камеры: строка detectorLimits камеры. Вида нет в списке или поля нет — без предела, как на сервере; 0 — тоже без предела
function dcLimit(cam,key){
  const l=(cam.detectorLimits||[]).find(x=>key.startsWith("t:")?x.template===key.slice(2):key.startsWith("a:")?x.analyticsKind===key.slice(2):x.detectorKind===DET_KIND_CODE[key.slice(2)]&&!x.analyticsKind&&!x.template);
  return l?l.max:0;
}
// Переключатель повтора виден, когда хотя бы одна камера разрешает больше одного такого детектора. Нет поля или строки — предела нет (0).
// Считается один раз за отрисовку
function dcAgainShown(){
  const key=[...dc.items][0];
  return!!key&&dcScopeCams().some(c=>dcLimit(c,key)!==1);
}
function dcAgainOn(){return!!dc?.again&&!!dc._ag}
function dcAgain(){dc.again=!dc.again;dc.againOff=!dc.again;renderDetCreate()}
// На одной камере новый поток мог дать «уже есть»: повтор включается сам, как при выборе вида; выключенный человеком не включаем силой
function dcStreamSet(v){
  dc.streamNo=+v||0;
  const cam=dc.lock&&dc.ready?find(dc.lock)?.n:null,key=[...dc.items][0];
  if(cam&&key&&!dc.again&&!dc.againOff&&dcSameN(cam,key,camDetectors(cam)))dc.again=true;
  renderDetCreate();
}
// Сколько таких детекторов на камере: серверные — того же вида и на том же потоке, встроенные — того же шаблона
// any — на всех потоках камеры
function dcSameN(cam,key,own,any){
  const sid=dcStreamAt(cam,dc?.streamNo||0).id,st=d=>d.stream||camStreams(cam)[0].id;
  if(key.startsWith("s:")){const kind=key.slice(2);return own.filter(d=>!d.builtin&&(d.kind||DET_TYPES[0])===kind&&(any||st(d)===sid)).length}
  // analyticsKind считается только у вида other: сервер хранит старое значение после смены вида, но не считает его
  if(key.startsWith("a:"))return own.filter(d=>!d.builtin&&DET_KIND_CODE[d.kind]==="other"&&d.analyticsKind===key.slice(2)&&(any||st(d)===sid)).length;
  return own.filter(d=>d.template===key.slice(2)).length;
}
// Встроенный и серверный детектор, которые камера сообщила как несовместимые (serverConflicts шаблона), в обе стороны.
// Возвращает {who — чей это отказ в строке, builtin — имя встроенного}
function dcClash(cam,key,own){
  const opts=cam.detectorOptions||[],codes=d=>[DET_KIND_CODE[d.kind],DET_KIND_CODE[d.kind]==="other"?d.analyticsKind:null].filter(Boolean);
  if(key.startsWith("t:")){
    const o=opts.find(x=>x.template===key.slice(2)),d=own.find(x=>x.enabled!==false&&!x.builtin&&codes(x).some(c=>(o?.serverConflicts||[]).includes(c)));
    return d?{who:locName(d),builtin:o.name,det:d}:null;
  }
  const mine=key.startsWith("a:")?key.slice(2):DET_KIND_CODE[key.slice(2)];
  const d=own.find(x=>x.enabled!==false&&x.builtin&&(opts.find(o=>o.template===x.template)?.serverConflicts||[]).includes(mine));
  return d?{who:locName(d),builtin:locName(d),det:d}:null;
}
function dcClashTip(c){return i18n("Встроенный детектор «{name}» на этой камере не работает вместе с этим детектором. Выключите один из них на вкладке «Детекторы» камеры.").replace("{name}",c.builtin)}
// Чем камера не подходит: null — подходит. again — повтор разрешён (по умолчанию его включил человек)
// on — новый детектор включён: по умолчанию как в открытом мастере
function dcWhy(cam,key,again,on){return dcWhyAt(cam,key,again,on)?.t||null}
// Причина и детектор, который мешает: строка вида даёт открыть его (проход за человека, 2026-12-10)
function dcWhyAt(cam,key,again=dcAgainOn(),on=dc?.on!==false){
  const own=camDetectors(cam),sv=srv(cam.id),r=(t,det)=>({t,det:det||null});
  if(sv&&hasNoSignal(sv))return r(i18n("сервер без связи"));
  const tp=key.startsWith("t:")?key.slice(2):"",o=tp&&(cam.detectorOptions||[]).find(x=>x.template===tp);
  if(tp&&!o)return r(i18n("не умеет"));
  const same=dcSameN(cam,key,own);
  if(same){
    if(!again)return r(i18n("уже есть"));
    const max=dcLimit(cam,key);
    if(max&&same>=max)return r(i18n("предел {n} из {max}").replace("{n}",max).replace("{max}",max));
  }
  if(key.startsWith("a:")){
    // Мешающий детектор может стоять на другой камере того же сервера: причина называет её
    const cl=detAkClash(key.slice(2),null,false,detSrvOf(cam)),at=cl.length?find(cl[0].id)?.p:null;
    if(cl.length)return r(`${i18n("мешает")} «${i18n(DET_AK[cl[0].analyticsKind])}»${at&&at.id!==cam.id?` ${i18n("на камере")} «${locName(at)}»`:""}`,cl[0]);
  }
  if(o){
    const clash=own.find(d=>d.enabled!==false&&(o.conflicts||[]).includes(d.template));
    if(clash)return r(`${i18n("мешает")} «${locName(clash)}»`,clash);
  }
  // Выключенный при создании детектор сервер с серверным не сравнивает
  const c=!on?null:dcClash(cam,key,own);
  // Сервер не пускает только включённые вместе: причина называет и действие (проход за человека, F387)
  return c?r(`${i18n("мешает")} «${c.who}» — ${i18n("выключите его")}`,c.det):null;
}
// Подходящая камера, на которой такой детектор уже есть: сколько будет после создания
function dcAgainNote(cam,key){
  const same=dcSameN(cam,key,camDetectors(cam));
  if(!same||!dcAgainOn())return"";
  const max=dcLimit(cam,key);
  if(max&&same>=max)return"";
  return max?i18n("будет ещё один: {n} из {max}").replace("{n}",same+1).replace("{max}",max):i18n("будет ещё один: {n}").replace("{n}",same+1);
}
// Те же измерения, что у «Применить к», и то, что важно здесь: подходит ли камера под выбранное
function dcDims(){
  const fit=dc.items.size?[["fit","подбор",c=>[...dc.items].some(k=>!dcWhy(c,k))?"подходят":"не подходят",i18n]]:[];
  return[...fit,["model","модели",c=>modelOf(c)],["srv","серверы",c=>serverNameOf(c)],
    ["folder","папки",c=>foldersOfDevice(c.id).map(f=>f.id),id=>locName(find(id)?.n||{name:id})],
    ["domain","домены",c=>nodeDomainId(c),id=>locName(find(id)?.n||{name:id})]];
}
function dcFiltered(cams){
  const q=dc.q.trim().toLowerCase(),dims=dcDims();
  return cams.filter(c=>{
    if(!facetHit(dims,c,dc.f))return false;
    if(!q)return true;
    return[locName(c),c.ip,modelOf(c),serverNameOf(c)].join(" ").toLowerCase().includes(q);
  });
}
// Мастер создаёт детекторы одного вида — выбор вида заменяет прежний
// На одной камере вид, который уже есть, значит «ещё один»: повтор включается сам (проход за человека, 2026-12-10)
function dcItemToggle(key,on){
  const cam=dc.lock&&dc.ready?find(dc.lock)?.n:null;
  if(on)dc.items=new Set([key]);else dc.items.delete(key);
  // Действие правила идёт за видом, пока правило — то, что консоль предложила: новый вид — новое действие по умолчанию.
  // Любая правка (архив, длительность, условия, подробный вид) меняет снимок — правило остаётся
  if(!dc.rule.touched&&dc.rule.mode==="new"&&(!dc.custom||(!dc.custom.cond?.length&&JSON.stringify(dc.custom.then)===dc.rule.auto)))dc.custom=null;
  dc.again=!!(on&&cam&&dcSameN(cam,key,camDetectors(cam)));dc.againOff=false;
  renderDetCreate();
}
function dcCamToggle(id,on){if(on)dc.cams.add(id);else dc.cams.delete(id);renderDetCreate()}
function dcFacet(d,v){if(dc.f[d]===v)delete dc.f[d];else dc.f[d]=v;renderDetCreate()}
function dcFacetClear(){dc.f={};renderDetCreate()}
function dcFacetMore(d){dc.more.add(d);renderDetCreate()}
function dcQ(el){dc.q=el.value;typeLater("dc",dcQPaint,!dc.q.trim())}
function dcQPaint(late){const back=typeFocused(late,".dc-q input");renderDetCreate();const i=back&&document.querySelector(".dc-q input");if(i){i.focus();i.setSelectionRange(i.value.length,i.value.length)}}
function dcEnabled(v){dc.on=!!v;renderDetCreate()}
function dcRuleSet(k,v){dc.rule[k]=v;dc.rule.touched=true;renderDetCreate()}
// Зоны прямо в мастере: детектора ещё нет, зона уходит в его создание (DeviceCreate.zone). Строка — будущий детектор
function dcRowsOf(plan){
  const cmp=(a,b)=>a.localeCompare(b,"ru",{numeric:true});
  return plan.flatMap(p=>p.fit.map(c=>({id:`dc:${p.key}|${c.id}`,key:p.key,cam:c,name:p.name,line:p.line}))).sort((a,b)=>b.line-a.line||cmp(locName(a.cam),locName(b.cam))||cmp(a.name,b.name));
}
function dcRows(){
  const lock=dc.lock?find(dc.lock)?.n:null,cams=dc.ready?dcUniverse():[];
  return dcRowsOf(dcPlan(cams,dcTemplates(lock?[lock]:cams)));
}
function dcZoneOf(id){return dc?.zoneBy[id]?.z||null}
function dcNeedsLine(r){return r.line&&dcZoneOf(r.id)?.shape!=="line"}
// Встали на строку без зоны: рисовать можно сразу, форму выбирать не нужно
function dcZoneEnter(id){
  const rows=dcRows(),r=rows.find(x=>x.id===(id||dc.zoneAt))||rows[0];
  dc.zoneAt=r?.id||"";
  dc.draw=r&&!dcZoneOf(r.id)&&cardFn(DC_FE,"frame.edit")?{id:r.id,key:"z",shape:r.line?"line":"rect"}:null;
}
function dcZonePick(id){dcZoneEnter(id);renderDetCreate()}
// Что рисуют на кадре: строка, фигура строки (z — зона или линия, area — область запрещённого направления) и форма.
// Тот же выбор ещё раз выключает рисование, только если фигура уже есть: без фигуры выключать нечего (проход 2026-12-10)
function dcZoneMode(id,key,shape){
  const d=dc.draw,has=key==="area"?!!dc.zoneBy[id]?.area:!!dcZoneOf(id);
  dc.draw=has&&d?.id===id&&d.key===key&&d.shape===shape?null:{id,key,shape};renderDetCreate();
}
// Замкнуть и сбросить: чертёж держит карточка детектора, мастер зовёт её через точку регистрации
const DC_FE={type:"det"};
function dcZoneClose(id){cardFn(DC_FE,"frame.close")?.(id)}
function dcZoneClear(id){dcZoneSet(id,null)}
const DC_SHAPE_L={rect:"Прямоугольник",polygon:"Полигон",line:"Линия"};
// Область запрещённого направления рисуется под id «<строка>@a»: линия и область — две фигуры одной строки (zoneBy[строка].z и .area)
function dcZoneSet(id,z){
  if(!dc)return;
  if(id.endsWith("@a")){
    const rid=id.slice(0,-2),o=dc.zoneBy[rid]||(dc.zoneBy[rid]={});
    if(z)o.area=z;else delete o.area;
    delete o.from;
    if(!o.z&&!o.area)delete dc.zoneBy[rid];
    dc.draw=null;renderDetCreate();return;
  }
  const dir=dc.zoneBy[id]?.dir,area=dc.zoneBy[id]?.area;
  // Линию перерисовали — направление и область остаются; «Сбросить» убирает всё
  if(z)dc.zoneBy[id]={z,...(dir?{dir}:{}),...(area?{area}:{})};else delete dc.zoneBy[id];
  dcZoneEnter(id);renderDetCreate();
}
// Подпись зоны в мастере: как zoneText (js/folders.js), но число точек многоугольника — с верным окончанием («4 точки»)
function dcZoneText(z){return z?.shape==="polygon"?`${i18n("Полигон")}, ${z.points.length} ${i18n(plural(z.points.length,"точка|точки|точек"))}`:zoneText(z)}
// Подпись зон строки: линия и область запрещённого направления — словами, остальное — как у zoneText
function dcZoneLabel(o){
  if(!o)return i18n("вся картинка");
  return o.area?`${o.z?i18n("Линия")+" "+i18n("и")+" "+i18n("область"):i18n("Область")}`:dcZoneText(o.z);
}
function dcZoneNext(){
  const rows=dcRows(),i=rows.findIndex(x=>x.id===dc.zoneAt),after=rows.slice(i+1);
  const nx=after.find(x=>!dcZoneOf(x.id))||after[0];
  if(nx)dcZonePick(nx.id);else dcNext(dc.step+1);
}
// Направление линии запрещённого направления: A → B, B → A или в обе стороны (по умолчанию в обе)
function dcZoneDir(id,v){const o=dc?.zoneBy[id];if(o){o.dir=v;delete o.from}renderDetCreate()}
function dcZoneDirOf(id){return dc?.zoneBy[id]?.dir||"both"}
// Копия не заменяет зону, нарисованную рукой
function dcZoneTargets(r,z,rows){return rows.filter(x=>x.id!==r.id&&x.line===(z.shape==="line")&&(!dc.zoneBy[x.id]||dc.zoneBy[x.id].from))}
function dcZoneCopy(){
  const rows=dcRows(),r=rows.find(x=>x.id===dc.zoneAt),z=r&&dcZoneOf(r.id);if(!z)return;
  const dir=dc.zoneBy[r.id]?.dir,area=dc.zoneBy[r.id]?.area;
  // Направление и область идут только на строки того же вида
  dcZoneTargets(r,z,rows).forEach(x=>{const same=x.key===r.key;dc.zoneBy[x.id]={z:ruleClone(z),from:locName(r.cam),...(same&&dir?{dir}:{}),...(same&&area?{area:ruleClone(area)}:{})}});
  // Кнопка закрывает всё, что можно: дальше только строки другой формы, иначе следующий шаг
  const left=rows.find(x=>!dcZoneOf(x.id));
  if(left)dcZonePick(left.id);else dcNext(dc.step+1);
}
// Правило «Настрою сам» правится теми же строками, что в «Автоматизации»: пока окно открыто, curRule и ruleEdit работают с ним
function dcCustom(){return dc&&!dc.min&&dc.rule.mode==="new"?dc.custom:null}
// Правило исполняет сервер домена его камер
function dcRuleServer(ids){
  const doms=new Set([...ids].map(id=>nodeDomainId(find(id)?.n))),d=doms.size===1?[...doms][0]:null;
  return(servers.find(x=>domainOf(x.id)?.id===d)||servers[0]||{}).id||"";
}
// Запись на 10 минут. Поля «Сколько» в справочнике может не быть: тогда его нет и в действии
function dcRecDefault(a){delete a.after;a.minutes=10;if(ruleRefField(ACT_ADD,"dur")===null)delete a.dur;else a.dur="min"}
function dcCustomRule(gs){
  const fresh=!dc.custom;
  const c=dc.custom||{id:"dc-rule",name:"",on:true,watch:false,repeat:"skip",start:"event",run:{mode:"always",modes:[]},cond:[],menu:false,rate:6,within:0,sched:null,when:[],then:[],owner:ACC_ME,purpose:"",server:(servers[0]||{}).id||"",runAs:"system",chain:true};
  // Вид без конца события — первым: «пока идёт событие» должно подойти каждому правилу
  const w=gs.map(g=>({g,t:dcRuleWhen(g)})).sort((a,b)=>!!triggerKind(a.t).ends-!!triggerKind(b.t).ends)[0];
  c.when=w?[w.t]:[];
  // Событий ещё нет — камеры читаются: черновик не заводим, иначе запись получит пустую камеру
  if(fresh&&!w)return c;
  dc.custom=c;
  if(w)c.server=dcRuleServer(w.g.cams);
  if(fresh){
    const a=ruleNewAct(ruleActAdd(),null,c);
    // Запись по умолчанию — на 10 минут и у вида с концом события: так сказано в плане
    if(a.action==="record")dcRecDefault(a);
    c.then.push(a);
    // Прототип 152, решение D1: у тревожного вида по умолчанию ещё и тревога оператору — как «Записывать и поднять тревогу»
    const ak=ACTION_KINDS.find(x=>x.action==="alarm");
    if(a.action==="record"&&a.ref==="$src"&&dcAlarmDefault()&&ak&&actDeclared(ak))c.then.push(dcActNew("alarm",c));
    dc.rule.auto=JSON.stringify(c.then);
  }else if(w&&dcActKey(c)!=="custom"&&c.then[0].dur==="event"&&!ruleHasEnds(c))dcRecDefault(c.then[0]);   // добавили вид без конца события: «пока идёт» больше не подходит
  return c;
}
function dcRuleOk(gs){
  if(dc.rule.mode!=="none"&&dcEvsNone())return false;
  if(dc.rule.mode!=="new")return true;
  const c=dcCustomRule(gs);
  return c.then.length>0&&!ruleIssues(c).length;
}
// Что создаём → какие события правила и какие камеры в них
// «Что искать» и «Что слушать» сужают детектор до одного события: правило на остальные события вида не нужно
function dcEvsSet(key,ev){
  if(!ev||!["a:fireSmoke","a:audio"].includes(key))return ev;
  const o=dcSetBody(key),c=key==="a:audio"?o.soundEvent&&"audio."+o.soundEvent:o.fireTarget;
  return ev.includes(c)?[c]:ev;
}
// События, на которые мастер создаёт правила: выбор флажками на шаге «Правило» (решение владельца макета, 2026-12-14).
// Без выбора — главное событие вида: первое в x-events описания вида. Поле детектора («Что искать», «Что слушать») сужает список раньше выбора
function dcEvsAvail(key){return key.startsWith("a:")?dcEvsSet(key,dcAkEvs(key.slice(2))):null}
function dcEvsOn(key){
  const all=dcEvsAvail(key);if(!all||all.length<2)return all;
  const pick=dc.evs?.[key];if(pick&&!pick.length)return[];
  const on=all.filter(c=>(pick||[]).includes(c));
  return on.length?on:[all[0]];
}
function dcEvPick(key,code,on){
  const now=dcEvsOn(key);
  (dc.evs||(dc.evs={}))[key]=on?[...now,code]:now.filter(c=>c!==code);
  renderDetCreate();
}
// Все флажки сняты: событий нет не у вида, а в выборе — шаг «Правило» остаётся, «Далее» ждёт выбора
function dcEvsNone(){return dcEvsOn([...dc.items][0]||"")?.length===0&&dcEvsAvail([...dc.items][0]||"").length>1}
function dcEvName(code){const t=triggerKind({sub:"unit",kind:code});return t?.label?i18n(t.label):code}
// Список событий вида; у вида с одним событием списка нет
function dcEvListHtml(){
  const key=[...dc.items][0]||"",all=dcEvsAvail(key);if(!all||all.length<2)return"";
  const on=dcEvsOn(key);
  return`<div class="exp-checks" style="margin-bottom:8px" role="group" aria-label="${i18n("События для правила")}" data-dc-evs>${all.map(c=>{const ck=on.includes(c);return`<label class="chk"><input type="checkbox" value="${escHtml(c)}" ${ck?"checked":""} ${onEv("change",["dcEvPick",key,c,onEv.checked])}> ${escHtml(dcEvName(c))}</label>`}).join("")}</div>${!on.length&&dc.rule.mode!=="none"?`<div class="nt err" role="alert" data-dc-evs-none>${i18n("Нужно хотя бы одно событие. Чтобы не создавать правило, выбрать «Ничего не делать».")}</div>`:on.length<all.length?`<p class="sub dc-note">${i18n("На остальные события консоль не создаст правило. Сервер запишет их в журнал.")}</p>`:""}`;
}
function dcTrigs(plan,tpl){
  const by=new Map();
  plan.filter(p=>p.fit.length).forEach(p=>{
    const o=tpl.find(t=>t.key===p.key)?.o,ev=dcEvsOn(p.key);
    // Семейство с x-events: правило слушает события камеры этого семейства (sub unit), а не det/other.
    // Семейство без событий (тепловая карта, контроль оператора) событий правилу не даёт
    const trs=ev?ev.map(code=>({sub:"unit",kind:code,match:{}})):[o?detTrig(o.kind,o.template):detTrig(DET_KIND_CODE[p.key.slice(2)]||"other")];
    trs.forEach(tr=>{
      const k=(tr.sub||"det")+"|"+tr.kind+"|"+matchKey(tr.match);
      if(!by.has(k))by.set(k,{...tr,names:[],cams:new Set(),keys:new Set()});
      const g=by.get(k);g.names.push(p.name);g.keys.add(p.key);p.fit.forEach(c=>g.cams.add(c.id));
    });
  });
  return[...by.values()];
}
function dcRuleWhen(g){return{sub:g.sub||"det",kind:g.kind,ref:refMake([...g.cams],[]),match:{...g.match}}}
function dcRuleCands(gs){
  return rulesApplied().filter(r=>r.start==="event"&&gs.some(g=>r.when.some(t=>t.sub===(g.sub||"det")&&t.kind===g.kind&&matchKey(t.match)===matchKey(g.match))));
}
// Виды, которых в выбранном правиле нет: их камеры в него не встанут
function dcPickMiss(gs,id){
  const r=rules.find(x=>x.id===id);
  return r?gs.filter(g=>!r.when.some(t=>t.sub===(g.sub||"det")&&t.kind===g.kind&&matchKey(t.match)===matchKey(g.match))):[];
}
// Простой вид — тот же черновик правила dc.custom: выбор только заполняет его «То». Подробный вид правит то же самое
function dcActNew(k,c){
  const kind=ACTION_KINDS.find(x=>x.action===k),a=ruleNewAct(kind,null,c);
  if(!a.ref&&ruleSrcOk(c,kind.devTypes)&&srcDeclared())a.ref="$src";
  if(k==="record")dcRecDefault(a);
  return a;
}
// Что из простого вида показывает правило; custom — простой вид его не передаст
function dcActKey(c){
  if(c.cond?.length||dc.rule.watch||!c.then.length||c.then.length>2)return"custom";
  const[a,b]=c.then;
  if(a.action!=="record"||a.ref!=="$src"||a.after||(a.dur!=="event"&&!(a.minutes>0)))return"custom";
  if(!b)return"record";
  return b.action==="alarm"&&b.ref==="$src"&&b.prio!=="high"&&!b.text?"alarm":"custom";
}
function dcGs(){
  const lock=dc.lock?find(dc.lock)?.n:null,cams=dc.ready?dcUniverse():[],tpl=dcTemplates(lock?[lock]:cams);
  return dcTrigs(dcPlan(cams,tpl),tpl);
}
function dcRulePick(k){
  dc.rule.touched=true;
  if(k==="add"||k==="none"){dc.rule.mode=k;renderDetCreate();return}
  const c=dcCustomRule(dcGs()),cur=dcActKey(c);
  if(cur===k){dc.rule.mode="new";renderDetCreate();return}
  // Тревога — расширение записи: запись остаётся первой и с теми же настройками
  const apply=()=>{
    const rec=(cur!=="custom"&&c.then[0])||dcActNew("record",c);
    dc.rule.mode="new";dc.rule.watch=false;c.cond=[];c.then=k==="alarm"?[rec,dcActNew("alarm",c)]:[rec];renderDetCreate();
  };
  if(cur!=="custom"){apply();return}
  renderDetCreate();
  askConfirm("Заменить настройку правила?","Консоль не сохранит подробно настроенные условия и действия.","",k==="alarm"?"Записывать и поднять тревогу":"Записывать видео",apply,{cancelLabel:"Оставить"});
}
function dcRuleAdv(on){if(on){dc.rule.mode="new";dc.rule.touched=true}dc.rule.adv=!!on;renderDetCreate()}
function dcRecLen(v){
  dc.rule.touched=true;
  ruleEdit(r=>{
    const a=r.then[0];if(!a)return;
    if(v==="event"){a.dur="event";a.after=0;delete a.minutes}else{dcRecDefault(a);a.minutes=+v}
  });
}
function dcRecHtml(c){
  const a=c.then[0],len=a.dur==="event"?"event":String(a.minutes??10),rf=ruleRefField(ACT_ADD,"dur");
  const mins=[...new Set([5,10,30,60,...(len==="event"?[]:[+len])])].sort((x,y)=>x-y);
  const ev=rf!==null&&ruleHasEnds(c)&&(!rf||!rf.options?.length||rf.options.includes("event"));
  const lenOpts=`${mins.map(m=>`<option value="${m}" ${len===String(m)?"selected":""}>${m} ${i18n(plural(m,"минута|минуты|минут"))}</option>`).join("")}${ev||len==="event"?`<option value="event" ${len==="event"?"selected":""}>${i18n("пока идёт событие")}</option>`:""}`;
  const archF={id:"archive",label:"Архив (необязательно)"};
  const archSel=ruleFieldShown(ACT_ADD,archF,a)?`<select aria-label="${i18n("Архив")}" ${onEv("change",["setActionField","0","archive",onEv.value])}>${ruleArchOpts(a).map(([v,l])=>`<option value="${escHtml(v)}" ${(a.archive||"")===v?"selected":""}>${escHtml(l)}</option>`).join("")}</select>`:"";
  return`<div class="dc-sub dc-rec"><select aria-label="${i18n("Сколько записывать")}" ${onEv("change",["dcRecLen",onEv.value])}>${lenOpts}</select>${archSel}</div>`;
}
// Пробел F126: выбранные детекторы, у которых правило не поддерживается
function dcNoEvHtml(){
  const n=dc.noEv||[];if(!n.length)return"";
  return`<p class="sub dc-note dc-noev"><b>${i18n("Не поддерживается")}:</b> ${escHtml(n.join(", "))}. ${i18n(n.length>1?"Эти детекторы не поднимают событий. Консоль не добавит их в правило.":"Этот детектор не поднимает событий. Консоль не добавит его в правило.")}</p>`;
}
function dcRuleHtml(gs){
  const r=dc.rule,cands=dcRuleCands(gs),c=dcCustomRule(gs),cur=dcActKey(c),on=r.mode==="new"?cur:r.mode;
  const one=gs.length<=1;
  const count=one?"":`<p class="sub dc-note">${gs.length} ${i18n(plural(gs.length,"правило|правила|правил"))}, ${i18n(dcEvListHtml()?"по одному на событие. У них общие «При условии» и «То».":"по одному на вид. У них общие «При условии» и «То».")}</p>`;
  const evs=dcEvListHtml(),head=`<div class="dc-sec">${i18n("Если")}</div>${evs||gs.map(g=>`<div class="dc-plan">${escHtml(dcWhenLabel(g))}</div>`).join("")}${count}${dcNoEvHtml()}`;
  if(r.adv){
    const issues=ruleIssues(c);
    return`${head}
    <div class="dc-sec">${i18n("При условии")}</div>${(c.cond||[]).map(condRowHtml).join("")||`<p class="sub dc-note">${i18n("Условий нет. Правило выполняет действия при каждом запуске")}</p>`}
    <div class="rl-foot"><button type="button" class="btn s" ${onEv("click",["addCond"])}>${i18n("Добавить условие")}</button></div>
    <div class="dc-sec">${i18n("То")}</div>${thenListHtml(c.then,"","",0)}${addBarHtml("")}
    ${issues.map(x=>`<div class="nt">${escHtml(i18n(x))}</div>`).join("")}
    <label class="dc-on"><input type="checkbox" ${r.watch?"checked":""} ${onEv("change",["dcRuleSet","watch",onEv.checked])}><span>${i18n("Сначала «Только журнал»")}<small>${i18n("Правило запишет, что оно сделало бы. Включить действия после проверки.")}</small></span></label>
    <button type="button" class="dc-more" ${onEv("click",["dcRuleAdv",false])}>${i18n("Вернуться к простому виду")}</button>`;
  }
  const opt=(id,t,sub,more,pick)=>`<label class="rl-opt ${on===id?"on":""}"><input type="radio" name="dcRule" ${on===id?"checked":""} ${onEv("change",pick||["dcRulePick",`${id}`])}><span><b>${i18n(t)}</b><small>${sub}</small></span></label>${on===id?more:""}`;
  // Камеры из события нет в системе — простые варианты неверны: правило настраивают подробно
  const shown=k=>srcDeclared()&&actDeclared(ACTION_KINDS.find(x=>x.action===k));
  const summary=()=>{
    const list=c.then.map(x=>x.ctl?i18n(ctlKind(x).label):actionLabel(x)).join("; ")||i18n("нет действий");
    return escHtml([list,c.cond?.length?`${i18n("условий")}: ${c.cond.length}`:"",r.watch?i18n("только журнал"):""].filter(Boolean).join(" · "));
  };
  // «Далее» неактивна не молча: причина видна и в простом виде
  const why=r.mode==="new"?ruleIssues(c):[];
  const pickSel=`<div class="dc-sub"><select aria-label="${i18n("Правило")}" ${onEv("change",["dcRuleSet","pick",onEv.value])}><option value="">${i18n("Выберите правило…")}</option>${cands.map(x=>`<option value="${escHtml(x.id)}" ${r.pick===x.id?"selected":""}>${escHtml(x.name)}</option>`).join("")}</select><p class="sub dc-note">${i18n("Консоль добавит камеры в событие правила. Другие настройки правила не изменятся.")}</p></div>`;
  return`${head}
    <div class="dc-sec" style="margin-top:14px">${i18n("То")}</div>
    <div class="dc-opts">
      ${shown("record")?opt("record","Записывать видео",i18n("С камеры, на которой сработал детектор"),on==="record"?dcRecHtml(c):""):""}
      ${shown("record")&&shown("alarm")?opt("alarm","Записывать и поднять тревогу",i18n("Запись с этой камеры. Оператор увидит тревогу по этой камере"),on==="alarm"?dcRecHtml(c):""):""}
      ${cur==="custom"?opt("custom","Своё правило",summary(),"",["dcRuleAdv",true]):""}
      ${cands.length?opt("add","Добавить к правилу",i18n("В правило, которое уже работает"),pickSel):""}
      ${opt("none","Ничего не делать",i18n("Сервер запишет событие только в журнал. Консоль не создаст правило."),"")}
    </div>
    ${!r.touched&&r.mode==="new"&&(cur==="record"||cur==="alarm")?`<p class="sub dc-note dc-rule-why">${i18n("Консоль выбрала это действие по виду детектора.")}${cur==="alarm"?` ${i18n("«{n}» сообщает о тревожном событии.").replace("{n}",escHtml(dcItemName([...dc.items].find(dcAlarmKey)||"",dc._tpl||[])))}`:""}</p>`:""}
    ${(on==="record"||on==="alarm")&&dcOneDet(gs)?`<p class="sub dc-note" data-dc-own>${i18n("Консоль создаст правило этого детектора. Правило будет видно в карточке детектора, на вкладке «Автоматизация».")}</p>`:""}
    ${why.map(x=>`<div class="nt">${escHtml(i18n(x))}</div>`).join("")}
    <button type="button" class="dc-more" ${onEv("click",["dcRuleAdv",true])}>${i18n("Настроить подробно: условия и другие действия")}</button>`;
}
// Окно идёт за содержимым: ширина — от шага (класс dc-w-*), высота — сколько нужно, но не больше экрана.
// Плавно: возвращаем прежний размер, меряем новый и даём CSS дойти до него. Посреди перехода прежний размер — текущий
let dcFitAt="";
function dcFit(was,key){
  dcFitAt=key;
  // Фильтр на шаге камер не сжимает окно: чипы и поиск не уезжают из-под курсора
  wzFit(document.querySelector("#bmodal .dc-box"),was,key,{stick:true,grow:key==="cams"});
}
onListen(import.meta.url,window,"resize",()=>{if(dc&&!dc.min&&document.querySelector("#bmodal.open .dc-box"))dcFit(null,dcFitAt)});
function dcAll(on){
  dcFiltered(detCams()).forEach(c=>{
    if(!on)dc.cams.delete(c.id);
    else if(!dc.items.size||[...dc.items].some(k=>!dcWhy(c,k)))dc.cams.add(c.id);
  });
  renderDetCreate();
}
function dcPlan(cams,tpl){
  const picked=cams.filter(c=>dc.cams.has(c.id));
  return[...dc.items].map(key=>{
    const fit=[],skip=new Map();let again=0;
    picked.forEach(c=>{const w=dcWhy(c,key);if(w)skip.set(w,(skip.get(w)||0)+1);else{fit.push(c);if(dcSameN(c,key,camDetectors(c)))again++}});
    return{key,name:dcItemName(key,tpl),fit,skip,again,line:key==="s:Пересечение линии"||key==="a:wrongDirection"||tpl.find(t=>t.key===key)?.o.kind==="linecross"};
  });
}
// Недоступная строка пишет причину под именем, а не только в подсказке: проход за человека не нашёл её наведением (F387)
// go — детектор, который мешает: кнопка открывает его, черновик мастера уходит в док
function dcItemRow(key,name,small,tag,tagCls,off,go){
  const sm=off||small;
  const inner=`<input type="radio" name="dc-kind" ${dc.items.has(key)?"checked":""} ${off?"disabled":""} ${onEv("change",["dcItemToggle",`${key}`,onEv.checked])}><span class="cp-det-nm">${escHtml(name)}${sm?`<small>${escHtml(sm)}</small>`:""}</span>`;
  const tg=tag?`<span class="cp-det-tag ${tagCls}">${escHtml(tag)}</span>`:"";
  const tip=`${off?`data-tip="${escHtml(off)}"`:""}${DC_SYN[key]?` data-syn="${escHtml(DC_SYN[key])}"`:""}`;
  // Кнопка — рядом с подписью, а не внутри неё: кнопка в <label> входит в имя радиокнопки
  if(off&&go){const nm=`${i18n("Открыть")} «${escHtml(locName(go))}»`;return`<div class="cp-det dc-off" ${tip}><label class="cp-det-l">${inner}</label><button type="button" class="btn s dc-go" data-tip="${nm}" ${onEv("click",["dcGoDet",`${go.id}`])}>${nm}</button>${tg}</div>`}
  return`<label class="cp-det ${off?"dc-off":""}" ${tip}>${inner}${tg}</label>`;
}
function dcGoDet(id){dcMin();detFromCam(id)}
// ── Шаг «Настройка»: свойства нового детектора — блоки окна детектора ──
// Как шаг «Настройка детекторов» мастера Axxon One (web-configurator detector-step-factory): свойства вида задают до
// создания, и они уходят всем детекторам плана. Мастер создаёт детекторы одного вида. Столбец показывает те же блоки,
// что вкладка «Детектор» окна этого вида: «Классы объектов», «Размер объекта», «Условия срабатывания», «Архив и показ»,
// «Тонкая настройка». Чего нет: зоны (их рисуют для каждой камеры слева), поток, нейросеть и списки — они у каждой
// камеры свои; калибровка, запросы мета-детектора и области счётчика — в окне детектора (решение владельца макета, 2026-11-27).
// Блоки окна работают с детектором без камеры (dcVirtNode): id «dcv~<ключ вида>», модель окна — в dc.set[ключ]
const DC_V="dcv~";
const DC_SET_K=new Set(["motion","tracker","neural","linecross","lpr","crowd","abandoned"]);
// Семейство окна детектора по ключу мастера: s:<тип>, a:<семейство>, t:<шаблон камеры>
function dcKindOfKey(key){
  if(key.startsWith("s:")){const c=DET_KIND_CODE[key.slice(2)];return DW_CODES.has(c)?c:"other"}
  if(key.startsWith("a:"))return dwKindOf({kind:DET_KIND_RU.other,analyticsKind:key.slice(2)});
  return"builtin";
}
function dcVirtNode(key){
  if(!dc)return null;
  dc._vn=dc._vn||{};const was=dc._vn[key];
  // Встроенный: шаблон другой камеры (выбор камер изменился) — границы чувствительности другие, детектор и умолчания заново
  if(was&&!(was.builtin&&was._opt!==(dc._tpl||[]).find(t=>t.key===key)?.o))return was;
  if(was&&dc._vb)delete dc._vb[key];
  const n={id:DC_V+key,type:"det",_dcv:key,enabled:true,devices:[]};
  if(key.startsWith("s:"))n.kind=key.slice(2);
  else if(key.startsWith("a:")){n.kind=DET_KIND_RU.other;n.analyticsKind=key.slice(2)}
  else{const o=(dc._tpl||[]).find(t=>t.key===key)?.o;if(!o)return null;
    // Встроенный: чувствительность — в границах шаблона камеры, и создаётся с нижней границей (dcCreateBody0)
    Object.assign(n,{kind:DET_KIND_RU[o.kind]||o.kind,builtin:true,template:o.template,_opt:o},o.sensitivityMin!=null?{sens:o.sensitivityMin}:{})}
  return dc._vn[key]=n;
}
// Действие блока окна по детектору мастера: gear() и dwSoon() перерисовывают мастер, а не карточку (dcVirtHit)
function dcVirtHit(){dc._vAct=1;queueMicrotask(()=>{if(dc)dc._vAct=0})}
function dcVirtModel(n){const s=dc.set=dc.set||{};if(!s[n._dcv]?.arc)s[n._dcv]=dwClone(dcVirtBase(n));return s[n._dcv]}
function dcVirtBase(n){dc._vb=dc._vb||{};return dc._vb[n._dcv]||(dc._vb[n._dcv]=dwFromUnit(n))}
function dcVirtRoot(){return document.querySelector("#bmBody [data-dw^='dcv~']")}
// Как dwRefresh окна: подписи ползунков, поля размера, «Изменено»
function dcVirtSoon(){
  const root=dcVirtRoot();if(!root)return;const d=detNodeOf(root.dataset.dw);if(!d)return;const c=dwC(d);
  root.querySelectorAll("[data-dw-out]").forEach(el=>{const k=el.dataset.dwOut;el.textContent=k==="pw"?dwPwText(c):k==="conf"?c.conf+"%":String(c[k])});
  root.querySelectorAll("[data-dw-nolim]").forEach(el=>{el.hidden=!(el.dataset.dwNolim==="min"?dwNoMin(c):dwNoMax(c))});
  root.querySelectorAll("[data-dw-size]").forEach(el=>{if(el===document.activeElement)return;const[a,i]=el.dataset.dwSize.split(".");el.value=Math.round(c[a][+i]*1000)/10});
  dcSetFtPaint(d._dcv);
}
// ── Пробел F146, C25, F152, F142: форма свойств по решённой схеме семейства ──
// Поля, которые мастер или шаг «Настройка» уже задают сами, и фигуры на кадре (их рисуют в окне детектора)
const DC_FORM_SKIP=new Set(["zone","extraZones","zoneTo","stream","serverId","labels","builtin","template","detectorKind","analyticsKind","enabled","params","alarmKinds","name"]);
const DC_FORM_SHAPE=new Set(["objectSize","plateWidth","humanSize","speedCalibArea","scanWindow","levelingRods","peopleZone","waterGauge"]);
// Части тела для маскирования по людям: порядок сверху вниз; коды и подписи — из схемы (x-enum-labels)
const DC_MASK_ORDER=["head","shoulders","forearms","hands","body","hips","shins","feet"];
function dcMaskKey(key){return key.startsWith("s:")&&DET_KIND_CODE[key.slice(2)]==="privacy"}
// Схема семейства, как её решает сервер. null — сервер не назвал свойства этого вида (схема ничего не прячет) или это встроенный
function dcFormInfo(key){
  const k=KINDS.get("det");if(!k?.schema||key.startsWith("t:"))return null;
  const sc=drvSolve(k.schema,key.startsWith("a:")?{detectorKind:"other",analyticsKind:key.slice(2)}:{detectorKind:DET_KIND_CODE[key.slice(2)]||"other"});
  if(!Object.values(sc.properties||{}).some(p=>p?.["x-hidden"]))return null;
  const man=dcMaskKey(key)?["maskParts","recordMask"]:[];
  return{schema:sc,list:dkWizSort(key,sfEntries(sc)).filter(([f,p])=>!DC_FORM_SKIP.has(f)&&!DC_FORM_SHAPE.has(f)&&!man.includes(f)&&!dkWizSkip(f)&&!p["x-transient"]&&!sfReadOnly(p,true))};
}
function dcFv(key){return((dc.fv=dc.fv||{})[key])||(dc.fv[key]={})}
function dcRv(key){return((dc.rv=dc.rv||{})[key])||(dc.rv[key]={})}
// Значения формы: тронутые поля — свои, остальные — умолчание схемы. Запись и чтение идут через sfInput и sfToggle (scope dcf, dcr)
function dcFormTarget(scope,key){
  if(!dc)return null;
  if(scope==="dcr"){
    const o=(dc._tpl||[]).find(t=>t.key===key)?.o;if(!o?.ruleSchema)return null;
    const schema=dwRuleSchemaOf(o);
    return{schema,vals:dwRuleVals(dcRv(key),schema)};
  }
  const e=dcFormInfo(key);if(!e)return null;
  const own=dcFv(key);
  return{schema:e.schema,vals:new Proxy(own,{get:(t,f)=>t[f]??(typeof f==="string"?(dkWizDef(f,e.schema.properties[f])??(f==="maskParts"?["head"]:f==="recordMask"?true:undefined)):undefined)})};
}
// Пределы вида судит сервер (POST /units/validate) до создания: описание вида называет только общие границы поля.
// Отказ по полю формы встаёт под поле, шаг не меняется; камеру и место создания проверка не судит — их отказ покажет операция
function dcErrDrop(key,f){
  if(!dc.fe?.[key]?.[f])return;
  delete dc.fe[key][f];
  const el=document.querySelector(`#bmBody [data-sx="${CSS.escape(f)}"]`);
  el?.classList.remove("bad","sf-bad");el?.removeAttribute("data-tip");el?.parentElement?.querySelector(".bk-bad")?.remove();
}
let dcNextBusy=false;
async function dcNext(i){
  i=+i;
  const w=dc,at=dc.step,keys=Object.keys(dc.fv||{}).filter(k=>/^[as]:/.test(k)&&dc.items.has(k)&&dcFormDiff(k).length);
  if(dcStepKey()!=="zones"||i<=dc.step||!keys.length||!can("validateUnits")){dcStepGo(i);return}
  if(dcNextBusy)return;
  const rows=dcRows(),list=keys.map(k=>({k,cam:rows.find(r=>r.key===k)?.cam})).filter(x=>x.cam);
  if(!list.length){dcStepGo(i);return}
  dcNextBusy=true;
  try{
    const items=list.map(({k,cam})=>({create:{kind:"det",parentId:cam.id,properties:{...(k.startsWith("a:")?{detectorKind:"other",analyticsKind:k.slice(2)}:{detectorKind:DET_KIND_CODE[k.slice(2)]||"other"}),...dcSetBody(k)}}}));
    const r=await API.post("/units/validate",{items});
    if(dc!==w||dc.step!==at)return;   // за время проверки оператор закрыл мастер или ушёл на другой шаг
    const fe={};
    (r?.items||[]).forEach((x,n)=>{
      const k=list[n]?.k,own=dcFv(k),sc=dcFormInfo(k)?.schema;
      (x.errors||[]).forEach(e=>{const f=sfPointer(e.field,sc);if(f in own)(fe[k]??={})[f]=sfErrText(sc,e)});
    });
    dc.fe=fe;
    const bad=Object.keys(fe)[0];
    if(bad){
      const row=rows.find(x=>x.key===bad);
      if(row&&!String(dc.zoneAt).startsWith(`dc:${bad}|`))dcZoneEnter(row.id);
      renderDetCreate();
      const el=document.querySelector(`#bmBody [data-sx="${CSS.escape(Object.keys(fe[bad])[0])}"]`);
      el?.scrollIntoView({block:"center"});el?.focus?.();
      return;
    }
  }catch(e){if(dc!==w)return;toast(problemText(e));return}
  finally{dcNextBusy=false}
  dcStepGo(i);
}
function dcFormChanged(key,f){if(f)dcErrDrop(key,f);if(dkWizGuard(dcFv(key),f,e=>dcFormInfo(key)?.schema.properties[f])||dkWizRepaint(f)){renderDetCreate();return}dcSetFtPaint(key)}
const dcJson=v=>JSON.stringify(v);
// Поля формы, значение которых отличается от умолчания схемы: [поле, описание, значение]
function dcFormDiff(key){
  const e=dcFormInfo(key),own=dc.fv?.[key];if(!e||!own)return[];
  const list=[...e.list];
  if(dcMaskKey(key))["maskParts","recordMask"].forEach(f=>{if(e.schema.properties[f])list.push([f,e.schema.properties[f]])});
  const vals=dcFormTarget("dcf",key).vals;
  return list.filter(([f])=>dkWizShown(key,f,vals)).filter(([f,p])=>f in own&&dcJson(own[f])!==dcJson(dkWizDef(f,p)??(f==="maskParts"?["head"]:f==="recordMask"?true:undefined))).map(([f,p])=>[f,p,own[f]]);
}
function dcRuleDiff(key){
  const o=(dc._tpl||[]).find(t=>t.key===key)?.o,own=dc.rv?.[key];if(!o?.ruleSchema||!own)return[];
  const sc=dwRuleSchemaOf(o);
  return sfEntries(sc).filter(([f,p])=>f in own&&dcJson(own[f])!==dcJson(p.default)).map(([f,p])=>[f,p,own[f]]);
}
// ruleParams тела создания: значения формы по схеме этой камеры, умолчание схемы там, где поле не трогали.
// Форму рисует схема одной камеры: значение вне схемы этой камеры (enum, пределы) заменяет её умолчание
function dcRuleFits(p,v){
  if(p.enum&&!p.enum.includes(v))return false;
  if(typeof v==="number"&&((p.minimum!=null&&v<p.minimum)||(p.maximum!=null&&v>p.maximum)))return false;
  return true;
}
function dcRuleParams(key,o){
  const own=dc.rv?.[key]||{};
  return Object.fromEntries(Object.entries(o.ruleSchema.properties||{}).map(([f,p])=>[f,f in own&&dcRuleFits(p,own[f])?own[f]:p.default]).filter(([,v])=>v!==undefined));
}
function dcMaskChipsHtml(key,items,cur){
  return`<div class="dw-chips">${items.map(([c,l])=>`<button type="button" class="dw-chip${cur.includes(c)?" on":""}" aria-pressed="${cur.includes(c)}" ${onEv("click",["dcMaskPart",key,c,onEv.el])}>${cur.includes(c)?lu("check",12):""}${i18n(l)}</button>`).join("")}</div>`;
}
function dcMaskItems(sc){
  const it=sc.properties?.maskParts?.items||{},en=it.enum||[],lab=c=>it["x-enum-labels"]?.[c]?.text||c;
  return DC_MASK_ORDER.filter(c=>en.includes(c)).concat(en.filter(c=>!DC_MASK_ORDER.includes(c))).map(c=>[c,lab(c)]);
}
function dcMaskPart(key,c,el){
  const t=dcFormTarget("dcf",key);if(!t)return;
  const cur=t.vals.maskParts||[],next=cur.includes(c)?cur.filter(x=>x!==c):[...cur,c];
  dcFv(key).maskParts=DC_MASK_ORDER.filter(x=>next.includes(x)).concat(next.filter(x=>!DC_MASK_ORDER.includes(x)));
  const box=el.closest(".dw-chips");if(box)box.outerHTML=dcMaskChipsHtml(key,dcMaskItems(t.schema),dcFv(key).maskParts);
  dcFormChanged(key);
}
function dcMaskRec(key,el){
  const t=dcFormTarget("dcf",key);if(!t)return;
  const on=!t.vals.recordMask;dcFv(key).recordMask=on;
  el.classList.toggle("on",on);el.setAttribute("aria-checked",on?"true":"false");
  dcFormChanged(key);
}
function dcFieldsHtml(scope,key,schema,list,vals){
  return`<div class="dc-form">${list.map(([f,p])=>sfFieldHtml(scope,key,f,p,vals[f],{desc:true,schema,err:scope==="dcf"?dc.fe?.[key]?.[f]:undefined,emptyLabel:scope==="dcf"?DK_ANY[f]:undefined,label:scope==="dcf"?dkWizLabel(key,f):undefined})).join("")}</div>`;
}
// Форма вида: ручные части (маскирование) и поля решённой схемы. Нет полей, которые назвал сервер, — текст
function dcFormSecHtml(key){
  const e=dcFormInfo(key);
  if(!e)return`<section class="dw-sec"><p class="sub">${i18n("Сервер не назвал свойства этого вида. Свойства задают в окне детектора после создания.")}</p></section>`;
  const t=dcFormTarget("dcf",key),out=[];
  if(dcMaskKey(key)&&e.schema.properties.maskParts){
    out.push(dwSec("Что закрывать маской",dcMaskChipsHtml(key,dcMaskItems(e.schema),t.vals.maskParts)+dwHelp("Сервер закрывает выбранные части тела у каждого человека в кадре.")));
    if(e.schema.properties.recordMask)out.push(`<section class="dw-sec"><div class="ln ln-sw"><div>${i18n("Записывать маску в архив")}</div><div class="sw ${t.vals.recordMask?"on":""}" role="switch" tabindex="0" aria-checked="${!!t.vals.recordMask}" ${onEv("click",["dcMaskRec",key,onEv.el])}></div></div></section>`);
  }
  if(e.list.length)out.push(`<section class="dw-sec">${dcFieldsHtml("dcf",key,t.schema,e.list.filter(([f])=>dkWizShown(key,f,t.vals)),t.vals)}${dkWizNote(e.schema)}</section>`);
  return out.join("")||`<section class="dw-sec"><p class="sub">${i18n("У этого вида нет свойств, кроме зоны.")}</p></section>`;
}
// Правило ONVIF Profile M: форма по ruleSchema, которую сообщило устройство (схема первой камеры с этим шаблоном)
function dcRuleSecHtml(key,o){
  const t=dcFormTarget("dcr",key);if(!t)return"";
  // Порядок полей — как у устройства в ruleSchema: sfEntries сортирует по имени, когда x-ui-order нет
  const list=Object.entries(t.schema?.properties||{});
  return dwSec("Настройки правила ONVIF Profile M",list.length?dcFieldsHtml("dcr",key,t.schema,list,t.vals):`<p class="sub">${i18n("Устройство не назвало настройки этого правила.")}</p>`);
}
function dcSetHtml(r,rows,tpl){
  const n=dcVirtNode(r.key),k=n?(n.builtin?dwKindOf(n):dcKindOfKey(r.key)):"other",cnt=rows.filter(x=>x.key===r.key).length;
  const head=`<section class="dw-sec dc-set-hd"><h4>${i18n("Свойства")}: ${escHtml(r.name)}</h4><p class="sub">${i18n("Для всех детекторов этого вида в плане")}: ${cnt}. ${i18n("Зону рисовать для каждой камеры.")}</p></section>`;
  const wrap=b=>`<div class="dc-set" data-cp-scroll="s"${n?` data-dw="${escHtml(n.id)}"`:""}>${head}${b}</div>`;
  if(!n)return wrap(`<section class="dw-sec"><p class="sub">${i18n("Свойства этого вида задают в окне детектора после создания.")}</p></section>`);
  // Остальные виды — форма по схеме семейства (docs/design-rules.md, раздел 5: что сервер не назвал, то не рисуем)
  if(!n.builtin&&!DC_SET_K.has(k))return wrap(dcFormSecHtml(r.key)+dcSetFtHtml(r.key));
  const c=dwC(n),id=n.id;
  const what=(k==="linecross"||k==="neural")&&dwHas(n,"classes")?dwSec("Классы объектов",dwChips(id,["person","car","bike"],c.classes,"dwClass")+dwHelp("Детектор сработает только на объекты выбранных классов.")):"";
  const size=DW_SIZE.has(k)&&dwHas(n,"objectSize")?dwSec("Размер объекта",dwSizeHtml(id)):"";
  const when=dwWhenList(null,n,k,c),wh=when.length?dwSec("Условия срабатывания",when.join("")):"";
  const o=n.builtin?tpl.find(t=>t.key===r.key)?.o:null,rule=o?.profileM&&o.ruleSchema?dcRuleSecHtml(r.key,o):"";
  // Правило Profile M: настройки задаёт устройство, общих блоков вида (размер, архив) у него нет
  const body=rule||what+size+wh+dwArcHtml(n,k,c)+dwFineHtml(n,k);
  return wrap((body||`<section class="dw-sec"><p class="sub">${i18n("У этого вида нет свойств, кроме зоны.")}</p></section>`)+dcSetFtHtml(r.key));
}
// Изменения против умолчаний вида — строки плана окна детектора (dwDiffRows)
function dcSetRows(key){
  const n=dcVirtNode(key),own=n&&dc.set?.[key]?.arc?dwDiffRows(n):[];
  // Строка плана — «поле: значение», как у блоков окна детектора
  const row=([f,p,v])=>({label:propLabel(p,f),toT:sfText(p,v)});
  return[...own,...dcFormDiff(key).map(row),...dcRuleDiff(key).map(row)];
}
function dcSetFtHtml(key){
  const chg=dcSetRows(key).length;
  return`<div class="dc-set-ft"><button type="button" class="btn s" ${chg?"":"disabled"} ${onEv("click",["dcSetReset",key])}>${i18n("Вернуть умолчания")}</button>${chg?`<span class="sub">${i18n("Изменено")}: ${chg}</span>`:""}</div>`;
}
function dcSetFtPaint(key){const el=document.querySelector("#bmBody .dc-set-ft");if(el)el.outerHTML=dcSetFtHtml(key);dcSave()}
function dcSetReset(key){if(dc.set)delete dc.set[key];if(dc.fv)delete dc.fv[key];if(dc.rv)delete dc.rv[key];renderDetCreate()}
// Тело создания: свойства окна детектора (dwDetProps), которые отличаются от умолчаний вида. Зоны — свои у каждой камеры
function dcSetBody(key){
  const n=dcVirtNode(key),fd=Object.fromEntries(dcFormDiff(key).map(([f,,v])=>[f,v]));
  if(!n||!dc.set?.[key]?.arc)return fd;
  const k=dwKindOf(n),ne=(a,b)=>JSON.stringify(a)!==JSON.stringify(b),o=dwDetProps(dc.set[key],k,n),b=dwDetProps(dcVirtBase(n),k,n);
  return Object.assign(Object.fromEntries(Object.entries(o).filter(([f,v])=>!["zone","extraZones","zoneTo"].includes(f)&&v!=null&&ne(v,b[f]))),fd);
}
function dcSetPlanHtml(plan){
  const ls=plan.filter(p=>p.fit.length).map(p=>{const rs=dcSetRows(p.key);return`<div class="dc-plan"><div>${escHtml(p.name)}</div><div class="dc-plan-s">${rs.length?rs.map(x=>`${escHtml(i18n(x.label))}: ${escHtml(x.toT)}`).join("; "):i18n("Свойства не изменены. Детекторы получат значения по умолчанию.")}</div></div>`});
  return ls.join("")||`<p class="sub dc-note">${i18n("Детекторов нет.")}</p>`;
}
// Пробел F126: формы зоны по виду детектора — как окно детектора (dwAreasHtml): детектору пересечения линии нужна
// линия, остальным — область (прямоугольник или полигон)
function dcShapes(r,tpl){
  const o=tpl.find(t=>t.key===r.key)?.o,lc=r.key.startsWith("t:")?o?.kind==="linecross":dcKindOfKey(r.key)==="linecross";
  // Запрещённому направлению нужна линия A–B с направлением и по желанию область, драке — один прямоугольник
  // У запрещённого направления вдобавок к линии можно нарисовать одну область — прямоугольник или многоугольник
  return r.key==="a:wrongDirection"?["line","rect","polygon"]:lc?["line"]:r.key==="a:fight"?["rect"]:["rect","polygon"];
}
// Пробел F126: ширина столбцов шага «Настройка» — граница тянется мышью и стрелками, двойной щелчок возвращает умолчание
const DC_COLS_KEY="cfg.dcCols";
function dcCols(){try{return JSON.parse(localStorage.getItem(DC_COLS_KEY)||"{}")||{}}catch(e){return{}}}
function dcColsStyle(){const c=dcCols(),v=[c.l?`--dc-l:${c.l}px`:"",c.v?`--dc-v:${c.v}px`:""].filter(Boolean).join(";");return v?` style="${v}"`:""}
function dcColsSave(c){try{if(c.l||c.v)localStorage.setItem(DC_COLS_KEY,JSON.stringify(c));else localStorage.removeItem(DC_COLS_KEY)}catch(e){}}
function dcGripHtml(w,l){return`<div class="dw-grip" role="separator" aria-orientation="vertical" tabindex="0" aria-label="${i18n(l)}" data-dc-grip="${w}" data-tip="${i18n(l)}: ${i18n("тянуть край мышью или нажать стрелки. Двойной щелчок возвращает ширину по умолчанию.")}" ${onEv("pointerdown",["dcGripDown",onEv.el,onEv.event])} ${onEv("keydown",["dcGripKey",onEv.el,onEv.event])} ${onEv("dblclick",["dcGripReset",onEv.el])}></div>`}
// Ширина столбца слева от границы: список (l) или кадр (v)
function dcGripSet(g,px,save){
  const w=g.dataset.dcGrip,box=g.closest(".dc-z"),prev=g.previousElementSibling;if(!box||!prev)return;
  // Список шире — кадр уже (до 240 пикс.); кадр шире — свойства уже (до 280 пикс.)
  const total=box.getBoundingClientRect().width,other=w==="l"?240:(box.querySelector(".dc-z-list")?.getBoundingClientRect().width||220);
  const min=w==="l"?160:240,max=Math.max(min,Math.min(w==="l"?420:Infinity,total-other-24-280));
  const v=Math.round(Math.min(max,Math.max(min,px)));
  box.style.setProperty(w==="l"?"--dc-l":"--dc-v",v+"px");
  if(save){const c=dcCols();c[w]=v;dcColsSave(c)}
}
function dcGripDown(g,e){
  if(e.button!==0)return;e.preventDefault();g.focus();
  try{g.setPointerCapture(e.pointerId)}catch(x){}
  g.classList.add("on");document.body.classList.add("dw-resizing");
  const left=g.previousElementSibling.getBoundingClientRect().left,off=g.getBoundingClientRect().left-e.clientX;let moved=false,last=0;
  const mv=ev=>{if(!g.isConnected)return up();moved=true;last=ev.clientX+off-left;dcGripSet(g,last,false)};
  const up=()=>{
    g.classList.remove("on");document.body.classList.remove("dw-resizing");
    ["pointermove","pointerup","pointercancel","lostpointercapture"].forEach((t,i)=>g.removeEventListener(t,i?up:mv));
    if(moved&&g.isConnected)dcGripSet(g,last,true);
  };
  g.addEventListener("pointermove",mv);["pointerup","pointercancel","lostpointercapture"].forEach(t=>g.addEventListener(t,up));
}
function dcGripKey(g,e){
  const d={ArrowLeft:-20,ArrowRight:20}[e.key];if(!d)return;e.preventDefault();
  dcGripSet(g,g.previousElementSibling.getBoundingClientRect().width+d,true);
}
function dcGripReset(g){const c=dcCols();delete c[g.dataset.dcGrip];dcColsSave(c);g.closest(".dc-z")?.style.removeProperty(g.dataset.dcGrip==="l"?"--dc-l":"--dc-v")}
function renderDetCreate(){
  if(!dc||dc.min)return;
  const keep={};document.querySelectorAll("#bmBody [data-cp-scroll]").forEach(el=>keep[el.dataset.cpScroll]=el.scrollTop);
  const lock=dc.lock?find(dc.lock)?.n:null;
  const cams=dc.ready?dcUniverse():[],tpl=dc.ready?dcTemplates(lock?[lock]:cams):[];
  // Пробел F138: виден ли переключатель повтора — dcWhy читает это при каждой камере
  dc._ag=dcAgainShown();
  const list=dcFiltered(cams);
  // Шаблоны, мешающие выбранному: вместе на одном канале их не включить
  // Вид один, выбор заменяет прежний — другой выбранный вид не мешает
  const clash=()=>"";
  // Вид с пределом больше одного выбирается, даже если он уже есть на камере: повтор включают на этом же шаге
  const lockAt=key=>lock&&dc.ready?dcWhyAt(lock,key,dcLimit(lock,key)!==1):null;
  const lockWhy=key=>lockAt(key)?.t||"";
  // На одной камере строка вида говорит, сколько таких уже есть: выбор значит «ещё один»
  // Серверный вид считается по потоку: на другом потоке такой же детектор повтором не считается, подпись говорит об обоих числах
  const have=key=>{
    if(!lock||!dc.ready)return"";
    const own=camDetectors(lock),all=dcSameN(lock,key,own,true),n=dcSameN(lock,key,own);
    if(!all)return"";
    if(all===n)return i18n("уже есть: {n}").replace("{n}",all);
    const so=dcStreamOpts().find(([i])=>i===(dc.streamNo||0))?.[1]||"";
    return i18n("уже есть: {n}, на потоке «{s}»: {m}").replace("{n}",all).replace("{s}",so).replace("{m}",n);
  };
  const plan=dcPlan(cams,tpl),total=plan.reduce((s,p)=>s+p.fit.length,0),camsHit=new Set(plan.flatMap(p=>p.fit.map(c=>c.id))).size;
  const gs=dcTrigs(plan,tpl);dc._tpl=tpl;
  // Выбранные детекторы не поднимают событий (тепловая карта, контроль оператора): правило не из чего строить —
  // консоль выбирает «Ничего не делать» и возвращает прежний выбор, когда событие появится
  // Пробел F126: детекторы без событий — пометка «Не поддерживается» у шага «Правило» и в плане (как isMacrosSupported в Axxon One)
  dc.noEv=plan.filter(p=>p.fit.length&&p.key.startsWith("a:")&&dcAkNoEv(p.key.slice(2))).map(p=>p.name);
  dc.noRule=!!(dc.ready&&total&&!gs.length&&!dcEvsNone());
  if(dc.noRule&&dcStepKey()==="rule"){dc.step--;if(dcStepKey()==="zones")dcZoneEnter()}
  if(dc.noRule&&dc.rule.mode!=="none"){dc.rule.was=dc.rule.mode;dc.rule.mode="none"}
  else if(gs.length&&dc.rule.was){dc.rule.mode=dc.rule.was;delete dc.rule.was}
  if(gs.length&&dc.rule.pick&&!dcRuleCands(gs).some(x=>x.id===dc.rule.pick))dc.rule.pick="";
  // Подходящих правил не осталось: варианта «Добавить к правилу» нет, выбранным остаётся то, что он и делал бы
  if(gs.length&&dc.rule.mode==="add"&&!dcRuleCands(gs).length)dc.rule.mode="none";
  const withRule=dc.rule.mode==="new"||(dc.rule.mode==="add"&&dc.rule.pick);
  const steps=dcSteps(),st=steps[Math.min(dc.step,steps.length-1)],last=dc.step>=steps.length-1;
  const okStep=x=>x.k==="what"?dc.items.size>0:x.k==="cams"?total>0:x.k==="rule"?dcRuleOk(gs):true;
  const secWhat=()=>{
    // Виды аналитики (C28, C29). Семейство, которое мешает выбранному здесь или работающему на сервере камеры из «Добавить к камере», недоступно; у остальных камер причина — в шаге камер (dcWhy)
    const akCl=ak=>lock?detAkClash(ak,null,false,detSrvOf(lock)):[];
    const akSmall={meta:"Ищет сцену по текстовому описанию",faceTV:"Пакет распознавания лиц TV",faceVA:"Пакет распознавания лиц VA",faceVL:"Пакет распознавания лиц VL"};
    // Описание вида — после счёта «уже есть»; причина недоступности заменяет описание
    const desc=key=>{
      if(!DC_DESC[key])return"";
      // Подсказка «Пересечения линии» называет соседний вид, только когда он есть в списке
      if(key==="s:Пересечение линии"&&detAkOn("wrongDirection",lock))return`${i18n(DC_DESC[key])} ${i18n("Чтобы найти объект, который идёт в запрещённую сторону, выбрать «{n}».").replace("{n}",i18n(DET_AK.wrongDirection))}`;
      return i18n(DC_DESC[key]);
    };
    const srvKindRows=[...DET_TYPES.map(k=>({key:"s:"+k,html:(w=>dcItemRow("s:"+k,i18n(k),[have("s:"+k),desc("s:"+k)].filter(Boolean).join(" · "),"","",w?.t||"",w?.det))(lockAt("s:"+k))})),...(DET_TYPES.length?Object.keys(DET_AK).filter(ak=>detAkOn(ak,lock)):[]).map(ak=>{const cl=akCl(ak),ao=cl.length?detAkClashText(ak,cl):"",w=ao?null:lockAt("a:"+ak);return{key:"a:"+ak,html:dcItemRow("a:"+ak,i18n(DET_AK[ak]),ao||[have("a:"+ak),desc("a:"+ak)||(akSmall[ak]?i18n(akSmall[ak]):detAkEvText(ak))].filter(Boolean).join(" · "),"","",ao||w?.t||"",cl[0]||w?.det)}})];
    const noSrv=`<p class="sub">${i18n("Сервер не сообщил виды детекторов.")}</p>`;
    // Встроенный детектор — в группе «Встроенные в камеру»: работает на камере, поток не нужен
    const camRow=t=>{const m=[...t.models];return dcItemRow(t.key,t.o.name,lock?have(t.key):`${t.cams} ${i18n(plural(t.cams,"камера умеет|камеры умеют|камер умеют"))}${m.length?" · "+m.slice(0,2).join(", ")+(m.length>2?` +${m.length-2}`:""):""}`,"","",...(w=>[clash(t.key)||w?.t||"",w?.det])(lockAt(t.key)))};
    const camRows=tpl.filter(t=>!t.o.profileM).map(t=>({key:t.key,html:camRow(t)})),pmItems=tpl.filter(t=>t.o.profileM).map(camRow);
    // Пробел F142: правила ONVIF Profile M — своя группа: настройки правила задаёт устройство
    const pmGrp=pmItems.length?`<div class="dc-grp dc-g" data-dcg="pm"><div class="dc-sec">${i18n("Правила ONVIF Profile M")} <span class="dc-g-n" data-dcg-n>${pmItems.length}</span><small>${i18n("Устройство сообщает, какие правила оно умеет. Настройки правила задаёт устройство.")}</small></div>${pmItems.join("")}</div>`:"";
    const rows=[...srvKindRows,...camRows];
    // Длинный список выбора — с полем поиска (docs/design-rules.md, «Длинный список — с поиском»), как у шаблонов правил
    const qOn=rows.length+pmItems.length>=CBX_MIN;
    const camNote=!dc.ready?i18n("Читаю, что умеют камеры…"):tpl.length?"":i18n(lock?"Камера не сообщила встроенные детекторы.":"Камеры не сообщили встроенные детекторы.");
    // Сервер не назвал видов — слова об этом остаются, даже если встроенные есть
    const grps=dcGrpHtml(rows)+pmGrp+(srvKindRows.length?"":noSrv.replace('class="sub"','class="sub dc-g-note"'))+(camNote?`<p class="sub dc-g-note">${camNote}</p>`:"");
    const nav=dcGrpNavHtml(rows,pmItems.length?[{id:"pm",t:i18n("Правила ONVIF Profile M"),n:pmItems.length}]:[]);
    return`<section class="cp-col">${qOn?`<input type="text" class="rl-tpl-q" placeholder="${i18n("Найти вид детектора…")}" aria-label="${i18n("Найти вид детектора")}" autocomplete="off" value="${escHtml(dc.wq||"")}" ${onEv("input",["dcWhatType",onEv.value])}>`:""}<div data-dcw-sub></div><p class="sub rl-tpl-none" data-dcw-none hidden>${i18n("Ничего не найдено")}</p>
      <div class="dc-gwrap">${nav}<div class="cp-scroll dc-glist" data-cp-scroll="i" data-dcw${dc.wg?` data-dcg-on="${dc.wg}"`:""}>${grps}</div></div>
    ${dcWhatOptsHtml()}</section>`;
  };
  const secCams=()=>{
    const facets=facetRowsHtml(dcDims(),cams,dc.f,"dcFacet",dc.more,"dcFacetMore",4),fOn=Object.values(dc.f).some(Boolean);
    const rows=list.map(c=>{
      const whys=[...dc.items].map(k=>dcWhy(c,k)),ok=whys.filter(w=>!w).length,none=dc.items.size&&!ok,on=dc.cams.has(c.id);
      const reasons=[...new Set(whys.filter(Boolean))];
      const one=dc.items.size===1?[...dc.items][0]:"";
      // Пробел F138: подходящая камера с таким детектором называет, каким по счёту будет новый
      const note=!dc.items.size?"":none?reasons.join(", "):ok<dc.items.size?`${i18n("получит")} ${ok} ${i18n("из")} ${dc.items.size}`:one?dcAgainNote(c,one):"";
      // Пробел F387: у отказа из-за конфликта встроенного с серверным подсказка называет встроенный детектор
      const cl=one&&none?dcClash(c,one,camDetectors(c)):null,tip=cl&&note===`${i18n("мешает")} «${cl.who}» — ${i18n("выключите его")}`?dcClashTip(cl):note;
      const s=srv(c.id);
      return`<label class="cp-row ${none&&!on?"dc-off":""}"><input type="checkbox" ${on?"checked":""} ${none&&!on?"disabled":""} ${onEv("change",["dcCamToggle",`${c.id}`,onEv.checked])}><span class="cp-name">${treeIconHtml(c)} ${crumbTitle(c)}</span><span class="cp-meta">${[modelOf(c)||"—",serverNameOf(c)].map(escHtml).join(" · ")}${s&&hasNoSignal(s)?` · <span class="bk-bad">${i18n("сервер без связи")}</span>`:""}</span>${note?`<span class="cp-note" data-tip="${escHtml(tip)}">${escHtml(note)}</span>`:""}</label>`;
    }).join("")||`<div class="empty">${dc.ready?i18n("Ничего не найдено"):i18n("Загрузка…")}</div>`;
    const able=list.filter(c=>!dc.items.size||[...dc.items].some(k=>!dcWhy(c,k)));
    const allOn=able.length>0&&able.every(c=>dc.cams.has(c.id));
    return`<section class="cp-col cp-col-list">
      <div class="bk-sum bk-scope dc-scope" data-cp-scroll="f"><div class="bk-scope-h"><button type="button" class="stchip ${fOn?"":"on"}" ${onEv("click",["dcFacetClear"])}><span class="stchip-lab">${i18n("Все камеры")}</span><span class="stchip-cnt">${cams.length}</span></button>${facets?`<span class="sub bk-scope-or">${i18n("или уточните")}:</span>`:""}</div>${facets}</div>
      <div class="sq lan-sq cp-sq dc-q"><input value="${escHtml(dc.q)}" placeholder="${i18n("Имя, IP, модель, сервер…")}" ${onEv("input",["dcQ",onEv.el])}></div>
      <div class="cp-tools"><label class="cp-all"><input type="checkbox" ${allOn?"checked":""} ${able.length?"":"disabled"} ${onEv("change",["dcAll",onEv.checked])}><span>${allOn?i18n("Снять выделение"):i18n("Выбрать подходящие")} (${able.length})</span></label><span class="dc-cnt">${i18n("выбрано")} ${dc.cams.size}</span></div>
      <div class="cp-list" data-cp-scroll="l">${rows}</div></section>`;
  };
  const secZones=()=>{
    const rows=dcRowsOf(plan),r=rows.find(x=>x.id===dc.zoneAt)||rows[0];
    if(!r)return`<section class="cp-col"><p class="sub">${i18n("Выбрать, что создать и на каких камерах.")}</p></section>`;
    const isWd=r.key==="a:wrongDirection",ent=dc.zoneBy[r.id],area=ent?.area||null,z=dcZoneOf(r.id),draw=dc.draw?.id===r.id?dc.draw:null,same=z?dcZoneTargets(r,z,rows).length:0,more=rows.findIndex(x=>x.id===r.id)<rows.length-1;
    // Галочка — к камере можно не возвращаться; у копии контур: сцена на её кадре другая
    const isDone=x=>!!dc.zoneBy[x.id]&&!dcNeedsLine(x);
    const list=rows.map(x=>{
      const o=dc.zoneBy[x.id],done=isDone(x);
      const st=dcNeedsLine(x)?`<span class="dl-warn">${lu("triangle-alert",11)} ${i18n("нет линии")}</span>`:o?`${escHtml(dcZoneLabel(o))}${o.from?` · ${i18n("копия")}`:""}`:i18n("вся картинка");
      const tip=done?i18n(o.from?"Зона скопирована":"Зона нарисована"):"";
      const mark=`<span class="dc-z-mark${done?` on${o.from?" copy":""}`:""}"${done?` data-tip="${tip}" aria-label="${tip}"`:""}>${done?lu("check",11):""}</span>`;
      return`<button type="button" class="dc-z-row ${x.id===r.id?"on":""}" ${onEv("click",["dcZonePick",`${x.id}`])}>${mark}<span class="dc-z-t"><b>${escHtml(locName(x.cam))}</b><small>${escHtml(x.name)} · ${st}</small></span></button>`;
    }).join("");
    const doneN=rows.filter(isDone).length;
    // Фигуры кадра рисует и правит карточка детектора (frame.edit), как в окне детектора; без неё кадр — без правки
    const ed=cardFn(DC_FE,"frame.edit"),zl=i18n(r.key.startsWith("a:")&&DW_ZMODE[r.key.slice(2)]?.area?"Область":"Зона")+" 1";
    const spec={id:r.id,
      figs:[...(z?[{key:"z",type:z.shape==="line"?"line":"in",shape:z.shape,points:z.points,name:z.shape==="line"?"":zl,dir:isWd?dcZoneDirOf(r.id):"both"}]:[]),
        ...(area?[{key:"area",type:"in",shape:area.shape,points:area.points,name:i18n("Область")+" 1"}]:[])],
      draw:draw?{key:draw.key,type:draw.shape==="line"?"line":"in",shape:draw.shape}:null,
      change:(key,f)=>dcZoneSet(key==="area"?r.id+"@a":r.id,f),
      poly:n=>{const b=document.querySelector("#bmBody [data-zone-close]");if(b)b.disabled=n<3}};
    const shapes=isWd?["line","rect","polygon"]:["rect","polygon","line"].filter(x=>dcShapes(r,tpl).includes(x));
    const figs=[z,area].filter(Boolean),hint=!ed?i18n("Зону рисуют в окне детектора после создания."):draw?i18n(draw.shape==="polygon"?"Нажимать на кадр, чтобы поставить точки. Чтобы замкнуть контур, нажать на первую точку или на кнопку.":draw.shape==="line"?"Протянуть мышью по кадру, чтобы нарисовать линию.":"Протянуть мышью по кадру, чтобы нарисовать прямоугольник."):`${i18n("Зона")}: ${escHtml(isWd?dcZoneLabel(ent):dcZoneText(z))}${figs.length?". "+i18n(figs.some(x=>x.shape==="polygon")?"Чтобы добавить точку, тянуть «+» на стороне зоны или щёлкнуть сторону правой кнопкой. Чтобы удалить точку, щёлкнуть её правой кнопкой или выбрать её и нажать Delete.":figs.some(x=>x.shape==="rect")?"Чтобы изменить прямоугольник, тянуть его угол или сам прямоугольник мышью. Прямоугольник остаётся прямоугольником.":"Чтобы изменить линию, тянуть её концы или саму линию мышью."):""}`;
    return`<section class="cp-col"><div class="dc-z dc-z3"${dcColsStyle()}><div class="dc-z-list" data-cp-scroll="z"><div class="dc-z-cnt">${i18n("Настроено")} ${doneN} ${i18n("из")} ${rows.length}</div>${list}</div>${dcGripHtml("l","Ширина списка камер")}<div class="dc-z-main">
      <div class="dc-z-head"><b>${escHtml(locName(r.cam))}</b> · ${escHtml(r.name)}</div>
      <div class="dc-z-frz">${dcFrzHtml(draw)}</div>
      <div class="lf-wrap${dc.frz?" frz":""}${dc.geoOff&&!draw?" geo-off":""}">${liveFrameHtml(r.cam,ed?ed(DC_FE,spec):"")}</div>
      ${dcNeedsLine(r)?`<div class="nt">${i18n("Детектору линии нужна линия. Без линии детектор не сработает.")}</div>`:""}
      <div class="dc-z-acts">
        ${ed?shapes.map(x=>{const key=isWd&&x!=="line"?"area":"z";
          // Прототип 152: у запрещённого направления прямоугольник и полигон рисуют область — группа подписана «Область» (проход 2026-12-11)
          const lab=isWd&&x==="rect"?`<span class="dc-z-lab" id="dcZArea">${i18n("Область")}${area?"":` (${i18n("необязательно")})`}</span>`:"";
          return`${lab}<button type="button" class="btn s${draw&&draw.key===key&&draw.shape===x?" pri":""}" data-zone-shape="${x}"${isWd&&key==="area"?` data-zone-key="area" aria-describedby="dcZArea"`:""} ${onEv("click",["dcZoneMode",r.id,key,x])}>${i18n(DC_SHAPE_L[x])}</button>`}).join(""):""}
        ${draw?.shape==="polygon"?`<button type="button" class="btn s" data-zone-close disabled ${onEv("click",["dcZoneClose",`${draw.id}`])}>${i18n("Замкнуть")}</button>`:""}
        <button type="button" class="btn s" ${z||area?"":"disabled"} ${onEv("click",["dcZoneClear",`${r.id}`])}>${i18n("Сбросить")}</button>
        <span class="tfoot-gap"></span>
        ${same?`<button type="button" class="btn s" ${onEv("click",["dcZoneCopy"])}>${i18n("Такую же остальным")} (${same})</button>`:""}
        ${more?`<button type="button" class="btn s ${z?"pri":""}" ${onEv("click",["dcZoneNext"])}>${i18n(z?"Следующая камера":"Пропустить камеру")}</button>`:""}
      </div>
      ${r.key==="a:wrongDirection"&&z?.shape==="line"?`<div class="dc-z-dir"><span class="sub">${i18n("Направление")}</span>${dwDirHtml(r.id,dcZoneDirOf(r.id),"dcZoneDir","",z.points)}</div>`:""}
      <p class="sub">${hint}</p>
      ${isWd?`<p class="sub dc-note">${area?i18n("Детектор смотрит только в области."):i18n("Область необязательна. Без области детектор смотрит весь кадр. Чтобы смотреть только часть кадра, нарисовать область: прямоугольник или полигон.")}</p>`:""}
      ${same?`<p class="sub dc-note">${i18n("У камер разные кадры. Консоль поставит зону на то же место кадра, а не на тот же объект. Консоль не заменит зоны, нарисованные вручную.")}</p>`:""}
    </div>${dcGripHtml("v","Ширина кадра")}${dcSetHtml(r,rows,tpl)}</div></section>`;
  };
  const secRule=()=>`<section class="cp-col"><div class="cp-scroll" data-cp-scroll="r">${dc.ready&&!gs.length&&!dcEvsNone()?`<p class="sub"><b>${i18n("Не поддерживается")}.</b> ${i18n("Выбранные детекторы не поднимают событий для правил. Консоль не создаст правило.")}</p>`:dc.ready?dcRuleHtml(gs):`<p class="sub">${i18n("Читаю, что умеют камеры…")}</p>`}</div></section>`;
  // Последний шаг и есть план: ничего ещё не записано, здесь видно всё, что произойдёт
  const secEnd=()=>{
    const rows=dcRowsOf(plan),noLine=rows.filter(dcNeedsLine).length;
    const tr=rows.map((x,i)=>{const o=dc.zoneBy[x.id];return`<tr><td class="bk-num">${i+1}</td><td>${escHtml(locName(x.cam))}</td><td>${escHtml(x.name)}</td><td>${escHtml(dcStreamText(x.cam,x.key))}</td><td>${dcNeedsLine(x)?`<span class="dl-warn">${lu("triangle-alert",11)} ${i18n("нет линии")}</span>`:o?`${escHtml(dcZoneLabel(o))}${o.from?` · ${i18n("копия")}`:""}`:i18n("вся картинка")}</td></tr>`}).join("");
    const skips=plan.flatMap(p=>[...p.skip.entries()].map(([w,c])=>`<div class="dc-plan-s">${escHtml(p.name)}: ${i18n("пропустим")} ${c}, ${escHtml(w)}</div>`)).join("")
      +plan.filter(p=>p.again).map(p=>`<div class="dc-plan-s">${escHtml(p.name)}: ${i18n("Ещё один такой детектор на камерах: {n}").replace("{n}",p.again)}</div>`).join("");
    const r=dc.rule,acts=r.mode==="new"?dcCustomRule(gs).then.map(x=>x.ctl?i18n(ctlKind(x).label):actionLabel(x)).join("; "):"";
    const ruleLines=dc.noRule?`<p class="sub dc-note"><b>${i18n("Не поддерживается")}.</b> ${i18n("Выбранные детекторы не поднимают событий для правил. Консоль не создаст правило.")}</p>`
      :(r.mode==="none"?`<p class="dc-rule-say">${escHtml(dcRuleWords(gs))}</p>`
      :r.mode==="add"?`<p class="sub dc-note">${r.pick?`${i18n("Камеры встанут в правило")} «${escHtml(rules.find(x=>x.id===r.pick)?.name||"")}».${dcPickMiss(gs,r.pick).length?` ${i18n("Без правила останутся")}: ${escHtml(dcPickMiss(gs,r.pick).flatMap(g=>g.names).join(", "))}.`:""}`:i18n("Правило не выбрано. Консоль создаст детекторы без правила.")}</p>`
      // Прототип 152: правило словами — что сделает сервер; подробности события и действий — ниже
      :`<p class="dc-rule-say">${escHtml(dcRuleWords(gs))}</p><p class="sub dc-note">${gs.some(dcOtherG)?i18n("Консоль создаст правило после детекторов. Правило будет слушать только новые детекторы."):i18n(gs.length>1?"Консоль создаст эти правила вместе с детекторами.":"Консоль создаст это правило вместе с детекторами.")}</p>`+gs.map(g=>`<div class="dc-plan"><div>${escHtml(dcWhenLabel(g))}</div><div class="dc-plan-s">${escHtml(acts)}${dc.custom?.cond.length?` · ${i18n("условий")}: ${dc.custom.cond.length}`:""}${r.watch?` · ${i18n("только журнал")}`:""}</div></div>`).join(""))+(dc.noRule?"":dcNoEvHtml());
    // «Изменить» ведёт на шаг «Правило» при любом выборе; правила нет у видов без событий — ссылки нет
    const ruleAt=steps.findIndex(x=>x.k==="rule"),ruleEd=!dc.noRule&&ruleAt>=0?`<button type="button" class="lk" ${onEv("click",["dcStepGo",`${ruleAt}`])}>${i18n("Изменить")}</button>`:"";
    return`<section class="cp-col"><div class="cp-scroll" data-cp-scroll="p"><p class="dc-total"><b>${total}</b> ${i18n(plural(total,"детектор|детектора|детекторов"))} ${i18n("на")} <b>${camsHit}</b> ${i18n(plural(camsHit,"камере|камерах|камерах"))}</p>${skips}
      <table class="bk-table"><thead><tr><th>#</th><th>${i18n("Камера")}</th><th>${i18n("Детектор")}</th><th>${i18n("Поток")}</th><th>${i18n("Зона")}</th></tr></thead><tbody>${tr}</tbody></table>
      ${noLine?`<div class="nt bk-warn">${lu("triangle-alert")} ${noLine} ${i18n(plural(noLine,"детектору|детекторам|детекторам"))} ${i18n("нужна линия. Без линии детекторы не сработают.")}</div>`:""}
      <div class="dc-sec" style="margin-top:12px">${i18n("Свойства детекторов")}</div>${dcSetPlanHtml(plan)}
      <div class="dc-sec dc-sec-act" style="margin-top:12px"><span>${i18n("Правило по событию")}</span>${ruleEd}</div>${ruleLines}
      <label class="dc-on"><input type="checkbox" ${dc.on?"checked":""} ${onEv("change",["dcEnabled",onEv.checked])}><span>${i18n("Включить детекторы сразу")}</span></label></div></section>`;
  };
  const SEC={what:secWhat,cams:secCams,zones:secZones,rule:secRule,end:secEnd};
  // Прежний размер — до замены содержимого; подробное правило шире простого
  const fitBox=document.querySelector("#bmodal.open .bbox"),fitWas=fitBox?fitBox.getBoundingClientRect():null;
  // Подробное правило шире простого; «Проверка» после него того же размера: «Создать» встаёт на место «Далее»
  const fitKey=(st.k==="rule"||st.k==="end")&&dc.rule.adv?st.k+"-adv":st.k;
  const reach=i=>steps.slice(0,i).every(okStep);
  const bar=wzBarHtml(steps,dc.step,reach,["dcNext"],true,i=>dc.noRule&&steps[i].k==="rule"?i18n("Выбранные детекторы не поднимают событий для правил"):"");
  const skipN=plan.reduce((n,p)=>n+[...p.skip.values()].reduce((a,b)=>a+b,0),0);
  const sum=!dc.items.size?i18n("Выбрать, что создать"):!total?`${i18n("Выбрано видов")}: ${dc.items.size}. ${i18n("Выбрать камеры")}`:`${total} ${i18n(plural(total,"детектор|детектора|детекторов"))} ${i18n("на")} ${camsHit} ${i18n(plural(camsHit,"камере|камерах|камерах"))}${skipN?` · ${i18n("пропустим")} ${skipN}`:""}`;
  const go=last?`<button type="button" class="btn pri" ${total?"":"disabled"} ${onEv("click",["dcRun"])}>${total?`${i18n("Создать")} ${total} ${i18n(plural(total,"детектор|детектора|детекторов"))}${withRule?` ${dc.rule.mode==="new"?(gs.length>1?`${i18n("и")} ${gs.length} ${i18n(plural(gs.length,"правило|правила|правил"))}`:i18n("и правило")):i18n("и добавить к правилу")}`:""}`:i18n("Создать")}</button>`
    :`<button type="button" class="btn pri" ${okStep(st)?"":"disabled"} ${onEv("click",["dcNext",`${dc.step+1}`])}>${i18n("Далее")}</button>`;
  openBulkModal(`${lock?`${i18n("Добавить детекторы на камеру")} «${escHtml(locName(lock))}»`:i18n("Добавить детекторы")}<span class="dc-tools"><button type="button" class="dc-x" aria-label="${i18n("Закрыть")}" data-tip="${i18n("Закрыть: черновик сохранится")}" ${onEv("click",["dcMin"])}>${lu("x")}</button></span>`,
    `<div class="dc-step">${bar}<div class="dc-body${fitKey===dcFitAt?"":" dc-fade"}">${SEC[st.k]()}</div></div>`,
    `<button type="button" class="btn" ${onEv("click",["dcCancel"])}>${i18n("Отмена")}</button><span class="tfoot-gap"></span><span class="dc-sum">${sum}</span>${dc.step?`<button type="button" class="btn" ${onEv("click",["dcStepGo",`${dc.step-1}`])}>${i18n("Назад")}</button>`:""}${go}`,`bbox-wide bbox-copy dc-box dc-w-${fitKey}`);
  dcFit(fitWas,fitKey);
  requestAnimationFrame(()=>{document.querySelectorAll("#bmBody [data-cp-scroll]").forEach(el=>{if(keep[el.dataset.cpScroll])el.scrollTop=keep[el.dataset.cpScroll]});document.querySelector("#bmBody .dc-z-row.on")?.scrollIntoView({block:"nearest"})});
  if(st.k==="what")dcWhatFilter(dc.wq);
  dcSave();liveSync();dcFrzApply();
  // Блоки окна детектора при отрисовке тоже зовут detNodeOf(«dcv~…»): флаг действия мастера после отрисовки не нужен
  if(dc)dc._vAct=0;
}
// Пробел F127, F138: строка под столбцами видов — поток камеры и повтор. Поле в одну строку, подсказка переключателя ниже (docs/design-rules.md, раздел 1)
function dcWhatOptsHtml(){
  const key=[...dc.items][0];if(!key||!dc.ready)return"";
  let out="";
  if(key.startsWith("t:"))out+=`<p class="sub dc-wo-note">${i18n("Встроенный детектор работает на камере. Поток выбирать не нужно.")}</p>`;
  else{
    const so=dcStreamOpts();
    if(so.length)out+=`<div class="dc-wo-f"><label for="dcStream">${i18n("Поток камеры")}</label><select id="dcStream" ${onEv("change",["dcStreamSet",onEv.value])}>${so.map(([i,nm])=>`<option value="${i}" ${i===(dc.streamNo||0)?"selected":""}>${escHtml(nm)}</option>`).join("")}</select><small class="sub cs-hint">${i18n("Детектор разбирает этот поток. Второй поток меньше: нагрузка на сервер ниже.")}</small></div>`;
  }
  if(dc._ag){
    const lims=dcScopeCams().map(c=>dcLimit(c,key)).filter(m=>m>1),max=lims.length?Math.max(...lims):0;
    out+=`<div class="dc-wo-sw"><div class="ln ln-sw"><div>${i18n("Создать ещё один, если такой детектор уже есть")}</div><div class="sw ${dc.again?"on":""}" role="switch" tabindex="0" aria-checked="${!!dc.again}" ${onEv("click",["dcAgain"])}></div></div><small class="sub cs-hint">${max?i18n("Сервер разрешает до {n} таких детекторов на поток камеры.").replace("{n}",max):i18n("Сервер разрешает сколько угодно таких детекторов на поток камеры.")}</small></div>`;
  }
  return out?`<div class="dc-wo">${out}</div>`:"";
}
// Поиск по видам детекторов на шаге «Что создать»: прячет строки, выбор и черновик не меняет
function dcWhatType(v){dc.wq=v;typeLater("dcWhat",()=>dcWhatFilter(dc.wq),!String(v||"").trim())}
// Запрос по основе слова: «направление» находит «направлении». Слово длиннее 4 букв идёт без последних 1–2 букв
function dcStemHit(q,text){
  const ws=String(text).toLowerCase().split(/[^a-zа-яё0-9]+/).filter(Boolean),qs=q.toLowerCase().split(/\s+/).filter(Boolean);
  return qs.length>0&&qs.every(w=>{const s=w.length>4?w.slice(0,w.length>6?-2:-1):w;return ws.some(x=>x.startsWith(s))});
}
// Прототип 155: запрос совпал с видом поддетектора, а в списке его нет — заметка говорит, где его создают.
// Слова, которыми вид называют иначе, чем он называется в списке поддетекторов
const DC_SUB_SYN={a2a:"Переход между областями",multi:"Несколько объектов в области"};
function dcSubNote(q){
  if(!q)return"";
  // Только имя вида и синонимы, без описания. Вид, у которого в списке видна строка детектора с тем же именем,
  // заметка не называет: такой вид создают здесь же, как детектор
  const seen=[...document.querySelectorAll("#bmodal [data-dcw] .cp-det:not([hidden])")].map(r=>r.textContent);
  const hit=DW_SUBK.filter(([k,n])=>!seen.some(t=>t.includes(i18n(n)))&&dcStemHit(q,`${i18n(n)} ${DC_SUB_SYN[k]?i18n(DC_SUB_SYN[k]):""}`)).map(x=>i18n("«{вид}»").replace("{вид}",escHtml(i18n(x[1]))));
  if(!hit.length)return"";
  return`<div class="nt" role="status" data-dcw-sub-note>${i18n(hit.length>1?"{вид} — поддетекторы. Их создают в детекторе, который следит за объектами: открыть детектор камеры, вкладка «Поддетекторы», кнопка «Создать поддетектор».":"{вид} — поддетектор. Его создают в детекторе, который следит за объектами: открыть детектор камеры, вкладка «Поддетекторы», кнопка «Создать поддетектор».").replace("{вид}",hit.join(", "))}</div>`;
}
// Группы (прототип 152): строка ищется по имени, описанию, синонимам (data-syn) и имени группы; пустая группа скрыта.
// Выбранная группа в столбце слева показывает только себя; поиск идёт по всем группам
function dcWhatFilter(v){
  const host=document.querySelector("#bmodal [data-dcw]");if(!host)return;
  const q=String(v||"").trim(),wg=q?"":(host.dataset.dcgOn||"");
  let shown=0;const per=new Map();
  host.querySelectorAll(".dc-g").forEach(g=>{
    const gt=g.querySelector(".dc-sec")?.firstChild?.textContent||"";let n=0;
    g.querySelectorAll(".cp-det").forEach(el=>{const t=`${el.textContent} ${el.dataset.syn||""} ${gt}`,on=!q||matchesText(q,t)||dcStemHit(q,t);el.hidden=!on;if(on)n++});
    per.set(g.dataset.dcg,n);
    const cnt=g.querySelector("[data-dcg-n]");if(cnt)cnt.textContent=n;
    g.hidden=!n||!!(wg&&g.dataset.dcg!==wg);shown+=n;
  });
  document.querySelectorAll("#bmodal [data-dcgn]").forEach(b=>{
    const id=b.dataset.dcgn,k=id?per.get(id)||0:shown,on=(q?"":wg)===id;
    b.querySelector("[data-dcgn-n]").textContent=k;b.hidden=!!id&&!k;b.classList.toggle("on",on);b.setAttribute("aria-pressed",on);
  });
  const no=document.querySelector("#bmodal [data-dcw-none]");if(no)no.hidden=shown>0;
  const sn=document.querySelector("#bmodal [data-dcw-sub]");if(sn)sn.innerHTML=dcSubNote(q);
  const note=host.querySelector(".dc-g-note");if(note)note.hidden=!!(q||wg);
}
// Стоп-кадр и скрытие зоны (CX3) на шаге «Зоны»
function dcFrzHtml(draw){
  const b=(on,ic,l,t,fn,dis)=>`<button type="button" class="btn s${on?" on":""}" aria-pressed="${!!on}" data-tip="${i18n(t)}" ${dis?"disabled":""} ${onEv("click",[fn])}>${lu(ic,14)}${i18n(l)}</button>`;
  return b(dc.frz,dc.frz?"play":"pause",dc.frz?"Продолжить":"Стоп-кадр",dc.frz?"Продолжить видео":"Остановить кадр, чтобы удобно рисовать зону","dcFrz")+b(dc.geoOff&&!draw,dc.geoOff&&!draw?"eye":"eye-off",dc.geoOff&&!draw?"Показать зону":"Скрыть зону",draw?"Чтобы скрыть зону, сначала закончить рисование.":"Скрыть зону на кадре, чтобы видеть сцену под ней.","dcGeo",!!draw);
}
function dcFrz(){dc.frz=!dc.frz;renderDetCreate()}
// Стоп-кадр останавливает видео кадра, «Продолжить» запускает снова
function dcFrzApply(){const v=document.querySelector("#bmBody .live-frame video");if(!v)return;if(dc?.frz)v.pause();else if(v.paused)v.play().catch(()=>{})}
function dcGeo(){dc.geoOff=!dc.geoOff;renderDetCreate()}
function dcCreateBody(key,cam,tpl,zone,dir,area){return Object.assign(dcCreateBody0(key,cam,tpl,zone,dir,area),dcSetBody(key))}
// Серверный детектор разбирает поток камеры по номеру из мастера; у камеры без потоков поля stream нет
function dcStreamBody(cam){return cam.streams?.length?{stream:dcStreamAt(cam,dc.streamNo||0).id}:{}}
// Поток в таблице плана: у встроенного детектора потока нет
function dcStreamText(cam,key){return key.startsWith("t:")||!cam.streams?.length?"—":i18n(dcStreamAt(cam,dc.streamNo||0).name||dcStreamAt(cam,dc.streamNo||0).id)}
// Область запрещённого направления → extraZones in: прямоугольник — четыре угла по кругу, shape rect
function dcAreaBody(a){
  const[[x0,y0],[x1,y1]]=a.shape==="rect"?a.points:[[0,0],[0,0]];
  return[{type:"in",shape:a.shape==="rect"?"rect":"polygon",points:a.shape==="rect"?[[Math.min(x0,x1),Math.min(y0,y1)],[Math.max(x0,x1),Math.min(y0,y1)],[Math.max(x0,x1),Math.max(y0,y1)],[Math.min(x0,x1),Math.max(y0,y1)]]:ruleClone(a.points)}];
}
function dcCreateBody0(key,cam,tpl,zone,dir,area){
  // Запрещённое направление: линия в zone и направление в direction (по умолчанию в обе стороны), как их держит окно детектора
  const body={type:"det",enabled:dc.on,...(zone?{zone}:{}),...(key==="a:wrongDirection"&&zone?.shape==="line"?{direction:dir||"both"}:{}),...(key==="a:wrongDirection"&&area?{extraZones:dcAreaBody(area)}:{})};
  if(key.startsWith("s:")){
    const kind=key.slice(2);
    return Object.assign(body,{name:i18n(kind),detectorKind:DET_KIND_CODE[kind]||kind},dcStreamBody(cam));
  }
  if(key.startsWith("a:")){
    const ak=key.slice(2);
    return Object.assign(body,{name:i18n(DET_AK[ak]),detectorKind:"other",analyticsKind:ak},dcStreamBody(cam),ak==="meta"?{metaFrames:15,metaThreshold:20,metaFps:1}:{});
  }
  const o=(cam.detectorOptions||[]).find(x=>x.template===key.slice(2));
  Object.assign(body,{name:o.name,detectorKind:o.kind,builtin:true,template:o.template});
  if(o.sensitivityMin!=null)body.sensitivity=o.sensitivityMin;
  // Пробел F142: правило Profile M уходит со всеми значениями формы; значения, которых нет в схеме этой камеры, отбрасываем
  if(o.profileM&&o.ruleSchema)body.ruleParams=dcRuleParams(key,o);
  return body;
}
function dcRun(){
  const cams=dcUniverse(),tpl=dcTemplates(dc.lock?cams.filter(c=>c.id===dc.lock):cams),plan=dcPlan(cams,tpl).filter(p=>p.fit.length);
  if(!plan.length)return;
  const ch=plan.map(p=>({key:"dc:"+p.key,label:`${i18n("Детектор")} «${p.name}»`,note:"",ops:p.fit.map(c=>Object.assign(mkOp(c,`${i18n("Детектор")} «${p.name}»`,"det",()=>{}),{api:{create:dcCreateBody(p.key,c,tpl,dcZoneOf(`dc:${p.key}|${c.id}`),dc.zoneBy[`dc:${p.key}|${c.id}`]?.dir,dc.zoneBy[`dc:${p.key}|${c.id}`]?.area)}}))}));
  const nodes=[...new Set(plan.flatMap(p=>p.fit))],gs=dcTrigs(plan,tpl),rule={...dc.rule},custom=rule.mode==="new"?ruleClone(dcCustomRule(gs)):null;
  // Прототип 153 (пункт D9): один детектор на одной камере и «Записывать видео» или «Записывать и поднять тревогу» — правило
  // этого детектора (match.detector). uid детектора даёт операция, поэтому правило — после неё и только если она прошла
  const own=rule.mode==="new"&&dcOneDet(gs)&&["record","alarm"].includes(dcActKey(custom));
  dcDrop();closeBulkModal();liveSync();
  // Событие правила стоит на камере, а не на детекторе: правилу не нужно ждать создания.
  // Кроме события other: его поднимает любой детектор камеры — такое правило ждёт новых детекторов (прототип 152).
  // Правило этого детектора (own) ждёт uid нового детектора — после операции (прототип 153)
  const late=rule.mode==="new"&&!own?gs.filter(dcOtherG):[],now=gs.filter(g=>!late.includes(g));
  const after=late.length?q=>dcRuleAfter(late,rule,custom,q):null;
  const o0=own?{afterOk:()=>dcRuleOwnCreate(gs,rule,custom)}:after?{afterOk:()=>after(bq),afterBad:after}:{};
  // Прототип 155: поиск в списке детекторов камеры сбрасывается, когда мастер создал детекторы: новый детектор виден в списке
  const seen=()=>{nodes.forEach(c=>{listQ["det:"+c.id]="";resetPage("det:"+c.id)});if(nodes.some(c=>c.id===sel))pageRepaint()};
  bulkRun(ch,{...o0,afterOk:()=>{o0.afterOk?.();seen()},afterBad:q=>{o0.afterBad?.(q);seen()}},nodes);
  if(rule.mode==="new"&&!own&&now.length)dcRuleCreate(now,rule,custom);
  if(rule.mode==="add"&&rule.pick)dcRuleAdd(gs,rule.pick);
}
function dcRuleCreate(gs,rule,custom){
  const now=ruleNow(),first=custom.then[0];
  const word=i18n(custom.then.length===2&&first.action==="record"&&custom.then[1].action==="alarm"?"Запись и тревога":first.ctl?ctlKind(first).label:actionKind(first).short||actionKind(first).label);
  const body=g=>ruleBody({name:`${[...new Set(g.names)].join(", ")} — ${word.toLowerCase()}`,on:true,watch:rule.watch,repeat:"skip",start:"event",run:{mode:"always",modes:[]},cond:ruleClone(custom.cond),menu:false,rate:6,within:0,sched:null,
    when:g.whens||[dcRuleWhen(g)],then:ruleClone(custom.then),owner:ACC_ME,purpose:"",created:{by:ACC_ME,at:now},changed:{by:ACC_ME,at:now},server:dcRuleServer(g.cams),runAs:"system",chain:true});
  Promise.allSettled(gs.map(g=>API.post("/rules",body(g)).then(async x=>{ruleSave(x);await ruleHistLoad(x.id);return x}))).then(res=>{
    const ok=res.filter(x=>x.status==="fulfilled").map(x=>x.value),bad=res.find(x=>x.status==="rejected");
    if(bad)toast(problemText(bad.reason));
    if(ok.length)toastAction("dcrule",`${i18n(ok.length>1?"Правил создано":"Правило создано")}: ${ok.length>1?ok.length:`«${ok[0].name}»`}${rule.watch?` · ${i18n("только журнал")}`:""}`,i18n("Открыть"),()=>ruleGoRule(ok[0].id),12000);
  });
}
// Создают один детектор на одной камере
function dcOneDet(gs){return gs.length>0&&gs.every(g=>g.names.length===1&&g.cams.size===1)&&new Set(gs.flatMap(g=>[g.names[0],...g.cams])).size===2}
// Правило детектора после операции: uid нового детектора — из итога операции (OperationItem.createdId)
function dcRuleOwnCreate(gs,rule,custom){
  // Нет нового детектора на сервере — правила нет: мастер говорит об этом, а не молчит
  const miss=()=>toast("Консоль не создала правило детектора: сервер ещё не вернул новый детектор. Создать правило можно на вкладке «Автоматизация» детектора.");
  const q=bq;if(!q?.api||q.api==="pending"){miss();return}
  API.get(`/operations/${encodeURIComponent(q.api)}`).then(op=>{
    const uid=(op.items||[]).map(x=>x.createdId).find(Boolean);if(!uid){miss();return}
    dcRuleCreate(gs.map(g=>({...g,match:{...g.match,detector:uid}})),rule,custom);
  }).catch(e=>toast(problemText(e)));
}
function dcRuleAdd(gs,id){
  const r=rules.find(x=>x.id===id);if(!r)return;
  const next=ruleClone(r);let added=0;
  gs.forEach(g=>{
    const t=next.when.find(w=>w.sub===(g.sub||"det")&&w.kind===g.kind&&matchKey(w.match)===matchKey(g.match));if(!t)return;
    const fresh=[...g.cams].filter(c=>!ruleRefCovers(t.ref,c,triggerKind(t).devTypes));if(!fresh.length)return;
    const p=refParts(t.ref);t.ref=refMake([...p.inc,...fresh],p.ex);added+=fresh.length;
  });
  if(!added){toast("Камеры уже есть в этом правиле");return}
  API.put(`/rules/${r.id}`,ruleBody(next),autoVer.get(r.id)).then(async y=>{
    ruleSave(y);await ruleHistLoad(y.id);
    toastAction("dcrule",`${i18n("Камер добавлено к правилу")} «${y.name}»: ${added}`,i18n("Открыть"),()=>ruleGoRule(y.id),12000);
  }).catch(e=>toast(problemText(e)));
}
// ── Зоны по очереди: кадр у каждой камеры свой, поэтому зона рисуется в карточке детектора, камера за камерой ──
let dz=null;
function dzSet(v){return dz=v}
function dzStart(rows,back){
  const cmp=(a,b)=>a.localeCompare(b,"ru",{numeric:true});
  const ids=rows.slice().sort((a,b)=>detNeedsLine(b.d)-detNeedsLine(a.d)||cmp(locName(a.cam||{name:""}),locName(b.cam||{name:""}))).map(x=>x.d.id);
  if(!ids.length)return;
  dz={ids,at:0,drawn:0,back};dzGo(0);
}
function dzFromSel(){dzStart(bulkScopeNodes().filter(n=>handOf(n,"det")).map(n=>({d:n,cam:find(n.id)?.p})))}
function dzOn(id){return!!dz&&dz.ids[dz.at]===id}
function dzGo(i){
  if(!dz)return;
  if(i>=dz.ids.length){dzEnd();return}
  dz.at=Math.max(0,i);
  detOpen(dz.ids[dz.at]);
}
// quiet: итог покажет отчёт групповой операции
function dzEnd(quiet){
  const k=dz?.drawn||0,back=dz?.back,ids=dz?.ids||[];dz=null;
  // Снимаем только то, что прошло очередь: отмеченное вне её остаётся
  if(selMode)ids.forEach(id=>treeSel.delete(id));else treeSel.clear();
  if(!treeSel.size){treeAnchorSet(null);selModeSet(false)}
  if(!quiet)toast(`${i18n("Зоны")}: ${i18n("нарисовано")} ${k}`);
  if(back)detToCam(back);else detKindPick(null);
}

// ── Группы видов на шаге «Что создать» и действие правила по виду ──
// Проход за человека по прототипу 150 (2026-12-10): новичок не нашёл «Движение в запрещённом направлении» и «драку» —
// виды стояли по источнику (сервер, камера), серверная аналитика — в конце. Группы — по задаче человека.
// В контракте категорий вида нет: таблица клиента. Вид вне таблицы идёт в «Другие», встроенный (t:) — в «Встроенные в камеру»
const DC_GRP=[
  {id:"move",t:"Движение и линии",keys:["s:Движение","s:Пересечение линии","a:wrongDirection","a:stoppedObject"]},
  {id:"people",t:"Люди и поведение",keys:["a:fight","a:pose","s:Скопление людей","a:queue","a:ppe","a:humanTracker"]},
  {id:"items",t:"Предметы",keys:["s:Оставленный предмет","s:Исчезновение предмета","a:unattendedMoney","a:objectPresence","a:floatingObjects"]},
  {id:"ident",t:"Лица и номера",keys:["a:faceVA","a:faceVL","a:faceTV","s:Номер","a:vehicleRR","a:barcode"]},
  {id:"count",t:"Подсчёт",keys:["a:visitorsCounter","a:peopleCounter","a:neuralCounter","a:heatmap"]},
  {id:"env",t:"Огонь, вода и звук",keys:["a:fireSmoke","a:waterLevel","a:audio"]},
  {id:"cam",t:"Камера и оператор",keys:["a:sceneChange","s:Маскирование по людям","a:operatorControl"]},
  // Раунд 2: встроенные детекторы камеры — своя группа (решение пользователя): работают на камере, поток не нужен
  {id:"onCam",t:"Встроенные в камеру",keys:[],sub:"Детекторы работают на самой камере. Камера сообщает, какие детекторы она умеет."},
  {id:"other",t:"Другие",keys:[]}];
// Слова, по которым поиск находит вид: бытовые названия, английские имена Axxon One
const DC_SYN={
  "s:Движение":"motion активность","s:Пересечение линии":"line crossing tripwire забор периметр граница проход",
  "a:wrongDirection":"wrong direction встречное навстречу против обратное запрет","a:stoppedObject":"stopped остановка стоянка парковка стоит",
  "a:fight":"fight драка потасовка насилие агрессия","a:pose":"pose падение упал лежит руки стрелок","s:Скопление людей":"crowd толпа",
  "a:queue":"queue очередь толпа касса","a:ppe":"ppe каска шлем жилет сиз перчатки нейросеть","a:humanTracker":"tracker трекер",
  "s:Оставленный предмет":"abandoned сумка бесхозный забытый","s:Исчезновение предмета":"disappeared кража пропажа унесли",
  "a:unattendedMoney":"money деньги касса","a:objectPresence":"classifier классификатор объект","a:floatingObjects":"floating вода мусор",
  "a:faceVA":"face лицо","a:faceVL":"face лицо","a:faceTV":"face лицо","s:Номер":"lpr anpr грз автомобиль машина авто",
  "a:vehicleRR":"vehicle автомобиль машина марка","a:barcode":"barcode штрихкод qr",
  "a:visitorsCounter":"counter посетители вход выход","a:peopleCounter":"counter вход выход","a:neuralCounter":"counter число объектов","a:heatmap":"heatmap",
  "a:fireSmoke":"fire smoke пожар огонь дым","a:waterLevel":"water наводнение потоп паводок","a:audio":"audio шум крик выстрел сирена стекло",
  "a:sceneChange":"tamper саботаж закрыли сдвинули расфокус засветка","s:Маскирование по людям":"privacy маска скрыть","a:operatorControl":"operator оператор",
  "a:meta":"meta поиск описание"};
// Короткое описание вида, у которого нет своего текста; у «Пересечения линии» — подсказка про соседний вид
const DC_DESC={
  "s:Движение":"Детектор сработает, когда в зоне что-то движется.",
  "s:Пересечение линии":"Детектор сработает, когда объект пересечёт линию.",
  "a:wrongDirection":"Детектор сработает, когда объект идёт в запрещённую сторону. Линия задаёт направление. Область необязательна.",
  "a:stoppedObject":"Детектор сработает, когда объект стоит в зоне дольше заданного времени. Это время задают на шаге «Настройка».",
  "s:Оставленный предмет":"Детектор сработает, когда предмет лежит в зоне без человека.",
  "s:Исчезновение предмета":"Детектор сработает, когда предмет пропадёт из зоны.",
  "s:Скопление людей":"Детектор сработает, когда людей в зоне больше порога.",
  "s:Номер":"Детектор распознаёт номера автомобилей.",
  "a:ppe":"Детектор сработает, когда на человеке нет каски, жилета или другого средства защиты. Свою нейросеть задают в окне детектора.",
  "a:objectPresence":"Детектор сработает, когда нейросеть нашла в кадре объект своего класса. Свою нейросеть задают в окне детектора.",
  "s:Маскирование по людям":"Детектор скрывает людей на видео."};
// Решение пользователя 2026-12-11 (D1): тревожные виды — действие по умолчанию «Записывать и поднять тревогу»
const DC_ALARM=new Set(["a:fight","a:wrongDirection","s:Оставленный предмет","s:Исчезновение предмета","a:unattendedMoney","a:fireSmoke",
  "a:sceneChange","a:waterLevel","a:pose","a:ppe","a:audio","a:stoppedObject","s:Скопление людей"]);
// Решение D2: x-events — события сверх other (api/README.md, «x-events»). Пустая строка у этих видов — только other, правило есть.
// Тепловая карта, контроль оператора и трекер людей остаются без правила по решению пользователя 2026-12-11 (D2), как в F126 и F122
const DC_AK_OTHER=new Set(["wrongDirection","stoppedObject"]);
function dcAkEvs(ak){return DC_AK_OTHER.has(ak)?null:DET_AK_EV[ak]}
function dcAkNoEv(ak){const e=dcAkEvs(ak);return!!e&&e.length===0}
// Группа вида: по таблице; встроенный — «Встроенные в камеру»; вид вне таблицы — «Другие»
function dcGrpOf(key){
  if(key.startsWith("t:"))return"onCam";
  return DC_GRP.find(x=>x.keys.includes(key))?.id||"other";
}
// Тревожный вид: таблица D1; встроенный — по коду вида шаблона или по имени («Вскрытие корпуса»)
function dcAlarmKey(key){
  if(DC_ALARM.has(key))return true;
  if(!key.startsWith("t:"))return false;
  const o=(dc?._tpl||[]).find(t=>t.key===key)?.o;if(!o)return false;
  return["abandoned","disappeared","crowd"].includes(o.kind)||/вскрыт|корпус|tamper/i.test(o.name||"");
}
function dcAlarmDefault(){return[...(dc?.items||[])].some(dcAlarmKey)}
// Строки видов по группам. rows — [{key,html}]; пустую группу не рисуем
function dcGrpHtml(rows){
  const by=new Map(DC_GRP.map(g=>[g.id,[]]));
  rows.forEach(r=>by.get(dcGrpOf(r.key)).push(r));
  // Порядок в группе — по таблице: частые виды первыми; встроенные — как их сообщила камера
  const pos=r=>{const i=DC_GRP.flatMap(g=>g.keys).indexOf(r.key);return i<0?999:i};
  return DC_GRP.filter(g=>by.get(g.id).length).map(g=>{
    const list=by.get(g.id).sort((a,b)=>pos(a)-pos(b));
    return`<div class="dc-grp dc-g" data-dcg="${g.id}"><div class="dc-sec">${i18n(g.t)} <span class="dc-g-n" data-dcg-n>${list.length}</span>${g.sub?`<small>${i18n(g.sub)}</small>`:""}</div>${list.map(r=>r.html).join("")}</div>`;
  }).join("");
}
// Столбец групп слева со счётом, «Все виды» — первым; щелчок показывает одну группу (раунд 2: выбран вариант B)
function dcGrpNavHtml(rows,extra){
  const n=new Map();rows.forEach(r=>{const g=dcGrpOf(r.key);n.set(g,(n.get(g)||0)+1)});
  const cur=dc.wg||"";
  const b=(id,t,k)=>`<button type="button" class="dc-gn${cur===id?" on":""}" data-dcgn="${id}" aria-pressed="${cur===id}" ${onEv("click",["dcGrpPick",id])}><span>${escHtml(t)}</span><span class="dc-g-n" data-dcgn-n>${k}</span></button>`;
  const all=rows.length+extra.reduce((s,x)=>s+x.n,0);
  return`<nav class="dc-gnav" aria-label="${i18n("Группы видов")}">${b("",i18n("Все виды"),all)}${DC_GRP.filter(g=>n.get(g.id)).map(g=>b(g.id,i18n(g.t),n.get(g.id))).join("")}${extra.map(x=>b(x.id,x.t,x.n)).join("")}</nav>`;
}
function dcGrpPick(id){dc.wg=id||"";renderDetCreate()}
// Правило словами на «Проверке»: что сделает сервер, когда детектор сработает
function dcRuleWords(gs){
  const r=dc.rule;
  if(r.mode==="none")return i18n("Без правила. Сервер запишет событие только в журнал.");
  if(r.mode==="add")return"";
  const c=dcCustomRule(gs),k=dcActKey(c),a=c.then[0];
  const ev=a?.dur==="event",m=a?.minutes??10,len=`${m} ${i18n(plural(m,"минуту|минуты|минут"))}`;
  if(k==="record")return ev?i18n("Когда детектор сработает, сервер запишет видео с этой камеры, пока идёт событие."):i18n("Когда детектор сработает, сервер запишет видео с этой камеры на {len}.").replace("{len}",len);
  if(k==="alarm")return ev?i18n("Когда детектор сработает, сервер запишет видео с этой камеры, пока идёт событие, и покажет тревогу оператору."):i18n("Когда детектор сработает, сервер запишет видео с этой камеры на {len} и покажет тревогу оператору.").replace("{len}",len);
  const list=c.then.map(x=>x.ctl?i18n(ctlKind(x).label):actionLabel(x)).join("; ")||i18n("нет действий");
  return i18n("Когда детектор сработает, сервер выполнит действия: {list}.").replace("{list}",list);
}

// ── Правило по событию other — после создания детекторов ──
// Ревью прототипа 152, решение пользователя 2026-12-11: событие other поднимает любой серверный детектор камеры
// (api/README.md, «x-events»), поэтому правило вида без своих событий слушает только новый детектор — match.detector
// (контракт 0.18.0, сервер проверяет его с 0.23.0). uid детектора есть только после создания: правило ждёт конца
// операции, берёт createdId её шагов и ставит в «Если» по событию на каждый новый детектор
// Подпись события в мастере: у события other — виды новых детекторов, а не «Детектор: другой вид» (проход 2026-12-11)
function dcWhenLabel(g){
  if(!dcOtherG(g))return triggerLabel(dcRuleWhen(g));
  const t=dcRuleWhen(g),nm=[...new Set(g.names)].map(n=>n.charAt(0).toLowerCase()+n.slice(1)).join(", ");
  return[`${i18n("Детектор")}: ${nm}`,refLabel(t.ref,triggerKind(t).devTypes,"when"),i18n(g.names.length>1?"новые детекторы":"новый детектор")].filter(Boolean).join(" · ");
}
function dcOtherG(g){return(g.sub||"det")==="det"&&g.kind==="other"&&!g.match?.template}
// Новый детектор подходит событию, если он того же вида, что выбран в мастере (ключ s:/a:), и стоит на камере события
function dcKeyOfUnit(u){const p=u.properties||{};return p.analyticsKind?"a:"+p.analyticsKind:"s:"+(DET_KIND_RU[p.detectorKind]||p.detectorKind)}
async function dcRuleAfter(gs,rule,custom,q){
  if(!q?.api||q.api==="pending")return;
  const op=await API.get(`/operations/${encodeURIComponent(q.api)}`).catch(e=>{toast(problemText(e));return null});
  const ids=(op?.items||[]).filter(x=>x.state==="ok"&&x.createdId).map(x=>x.createdId);
  const units=(await Promise.all(ids.map(id=>API.get(`/units/${encodeURIComponent(id)}`).catch(()=>null)))).filter(Boolean);
  const ready=gs.map(g=>({...g,whens:units.filter(u=>g.cams.has(u.parentId)&&g.keys.has(dcKeyOfUnit(u)))
    .map(u=>({sub:"det",kind:g.kind,ref:refMake([u.parentId],[]),match:{...g.match,detector:u.uid}}))})).filter(g=>g.whens.length);
  if(ready.length)dcRuleCreate(ready,rule,custom);
}

// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({dcAgain,dcAll,dcCamToggle,dcCancel,dcDock,dcEnabled,dcEvPick,dcFacet,dcFacetClear,dcFacetMore,dcFrz,dcGeo,
  dcGoDet,dcGripDown,dcGripKey,dcGripReset,dcGrpPick,dcItemToggle,dcMaskPart,dcMaskRec,dcMin,dcNext,dcQ,dcRecLen,
  dcResume,dcRuleAdv,dcRulePick,dcRuleSet,dcRun,dcSetReset,dcStepGo,dcStreamSet,dcWhatType,dcZoneClear,dcZoneClose,
  dcZoneCopy,dcZoneDir,dcZoneMode,dcZoneNext,dcZonePick,detCreateOpen,dzFromSel,wzCancel,wzClose,wzDocks,wzResume});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,i18n,ic,locName,lu,onEv,onListen,onReg,open,rule,searchMatchCache,sel,treeAnchorSet,treeMatchCache,
  treeSel,typeFocused,typeLater,WIZ} from "./boot.js";
import {API,can,cardFn,DET_AK,DET_AK_EV,DET_KIND_CODE,DET_KIND_RU,detAkClash,detAkClashText,detAkEvText,detAkOn,
  detSrvOf,handCam,handOf,KINDS,LIM,propLabel,servers,sfEntries,sfErrText,sfFieldHtml,sfPointer,sfReadOnly,
  sfText} from "./data-kinds.js";
import {hwAddRow,hwEnsure,hwFullAll,problemText} from "./schema-forms.js";
import {archKindName,foldersOfDevice,nodeDomainId,ruleRefCovers,rules} from "./system-model.js";
import {autoVer,cam,DET_TYPES,domainOf,find,ruleBody,ruleHistLoad,ruleSave,srv,walkAll} from "./automation-server.js";
import {domainById} from "./drafts.js";
import {hasNoSignal,openAddServers} from "./net-poll.js";
import {askConfirm,crumbTitle,escHtml,matchesText,setApp,toast,walkSliceObjects,wizOpen} from "./nav-toasts.js";
import {pick} from "./tree.js";
import {treeIconHtml} from "./tree-rows.js";
import {pageRepaint,plural,resetPage} from "./pager.js";
import {listQ} from "./tables.js";
import {drvSolve} from "./devices.js";
import {camDetectors,detNodeOf,zoneText} from "./folders.js";
import {detFromCam,detKindPick,detNeedsLine,detOpen,detToCam,dl,DW_CODES,DW_SIZE,DW_SUBK,DW_ZMODE,dwArcHtml,dwC,
  dwChips,dwClone,dwDetProps,dwDiffRows,dwDirHtml,dwFineHtml,dwFromUnit,dwHas,dwHelp,dwKindOf,dwNoMax,dwNoMin,
  dwPwText,dwRuleSchemaOf,dwRuleVals,dwSec,dwSizeHtml,dwWhenList,facetHit,facetRowsHtml} from "./detectors.js";
import {DK_ANY,dkWizDef,dkWizGuard,dkWizLabel,dkWizNote,dkWizRepaint,dkWizShown,dkWizSkip,
  dkWizSort} from "./det-kinds.js";
import {camStreams,liveFrameHtml,liveSync} from "./video.js";
import {ACT_ADD,actDeclared,ACTION_KINDS,actionKind,actionLabel,addBarHtml,condRowHtml,ctlKind,detTrig,matchKey,
  refLabel,refMake,refParts,rnw,rnwSet,RULE_NEW_STEPS,RULE_STARTS,ruleActAdd,ruleArchOpts,ruleClone,ruleDiffLive,
  ruleEdit,ruleFieldShown,ruleGoRule,ruleHasEnds,ruleIssues,ruleNewAct,ruleNewRender,ruleNewReturn,ruleNewStartDef,
  ruleNow,ruleRefField,rulesApplied,ruleSrcOk,srcDeclared,thenListHtml,triggerKind,triggerLabel} from "./rules.js";
import {ACC_ME,accData,accRole,accUG,accUser} from "./access-roles.js";
import {ACC_CG,ACC_CT,ACC_IMP,ACC_UD,ACC_WZ,accCat,accCg,accCgRender,accCgSet,accCt,accCtRender,accCtSet,accDrawer,
  accDrawerClose,accDrawerOpen,accIm,accImpRender,accImSet,accUd,accUdRender,accUdSet,accUgd,accUgdSet,accUgPaint,
  accWz,accWzRender,accWzSet} from "./access-groups.js";
import {closeWizard,wizd,wizdSet,ws,wsSet} from "./journal.js";
import {an,AN_STEPS,anSet,renderArchNew} from "./storage.js";
import {addPlan,planClear,planHeadOpen,planInDrawer} from "./device-plan.js";
import {DEV_STEPS,OBJ_STEPS,SRV_STEPS,wizObjGrab,wizObjShow} from "./add-wizard.js";
import {paint} from "./paint.js";
import {blockedId,busyIds,selMode,selModeSet} from "./shell.js";
import {bulkScopeNodes,closeBulkModal,mkOp,modelOf,openBulkModal,serverNameOf} from "./bulk-ops.js";
import {bq,bulkRun} from "./assistant.js";
import {toastAction} from "./queue.js";
import {CBX_MIN} from "./long-list.js";
export {dc,DC_AK_OTHER,DC_ALARM,DC_COLS_KEY,DC_DESC,DC_FE,DC_FORM_SHAPE,DC_FORM_SKIP,DC_GRP,DC_KEY,DC_MASK_ORDER,
  DC_SET_K,DC_SHAPE_L,DC_STEPS,DC_SUB_SYN,DC_SYN,DC_V,dcActKey,dcActNew,dcAgain,dcAgainNote,dcAgainOn,dcAgainShown,
  dcAkEvs,dcAkNoEv,dcAlarmDefault,dcAlarmKey,dcAll,dcAreaBody,dcCamToggle,dcCancel,dcClash,dcClashTip,dcCols,
  dcColsSave,dcColsStyle,dcCreateBody,dcCreateBody0,dcCustom,dcCustomRule,dcDims,dcDock,dcDrop,dcEnabled,dcErrDrop,
  dcEvListHtml,dcEvName,dcEvPick,dcEvsAvail,dcEvsNone,dcEvsOn,dcEvsSet,dcFacet,dcFacetClear,dcFacetMore,dcFieldsHtml,
  dcFiltered,dcFit,dcFitAt,dcFormChanged,dcFormDiff,dcFormInfo,dcFormSecHtml,dcFormTarget,dcFresh,dcFrz,dcFrzApply,
  dcFrzHtml,dcFv,dcGeo,dcGoDet,dcGripDown,dcGripHtml,dcGripKey,dcGripReset,dcGripSet,dcGrpHtml,dcGrpNavHtml,dcGrpOf,
  dcGrpPick,dcGs,dcHasWork,dcItemName,dcItemRow,dcItemToggle,dcJson,dcKeyOfUnit,dcKindOfKey,dcLimit,dcLoad,
  dcMaskChipsHtml,dcMaskItems,dcMaskKey,dcMaskPart,dcMaskRec,dcMin,dcNeedsLine,dcNext,dcNextBusy,dcNoEvHtml,dcOneDet,
  dcOtherG,dcPeek,dcPickMiss,dcPlan,dcPrune,dcQ,dcQPaint,dcRecDefault,dcRecHtml,dcRecLen,dcResume,dcRows,dcRowsOf,
  dcRuleAdd,dcRuleAdv,dcRuleAfter,dcRuleCands,dcRuleCreate,dcRuleDiff,dcRuleFits,dcRuleHtml,dcRuleOk,dcRuleOwnCreate,
  dcRuleParams,dcRulePick,dcRuleSecHtml,dcRuleServer,dcRuleSet,dcRuleWhen,dcRuleWords,dcRun,dcRv,dcSameN,dcSave,
  dcScopeCams,dcSet,dcSetBody,dcSetFtHtml,dcSetFtPaint,dcSetHtml,dcSetPlanHtml,dcSetReset,dcSetRows,dcShapes,
  dcStemHit,dcStepGo,dcStepKey,dcSteps,dcStreamAt,dcStreamBody,dcStreamOpts,dcStreamSet,dcStreamText,dcSubNote,
  dcSummary,dcTemplates,dcTrigs,dcUniverse,dcVirtBase,dcVirtHit,dcVirtModel,dcVirtNode,dcVirtRoot,dcVirtSoon,
  dcWhatFilter,dcWhatOptsHtml,dcWhatType,dcWhenLabel,dcWhy,dcWhyAt,dcZoneClear,dcZoneClose,dcZoneCopy,dcZoneDir,
  dcZoneDirOf,dcZoneEnter,dcZoneLabel,dcZoneMode,dcZoneNext,dcZoneOf,dcZonePick,dcZoneSet,dcZoneTargets,dcZoneText,
  detCams,detCreateOpen,dz,dzEnd,dzFromSel,dzGo,dzOn,dzSet,dzStart,renderDetCreate,WZ_SECRET,WZ_SIZES,wzBarHtml,
  wzCancel,wzCancelQuiet,wzClose,WZD,wzdAdd,wzDock,wzDockFlash,wzDocks,wzDrop,wzErrSum,wzFit,wzFitSt,wzFootHtml,wzKey,
  wzMem,wzPack,wzPaintBm,wzPaintDr,wzPeek,wzResume,wzSave,wzSize,wzStart,wzToolsHtml};
