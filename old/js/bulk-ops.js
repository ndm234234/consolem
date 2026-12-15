// ── Карточка выборки ──────────────────────────────────────────────────────
let bulkDraft={};
function bulkDraftSet(v){return bulkDraft=v}
const BULK_TABS_CAM=[["gen","Подключение"],["vid","Видео"],["rec","Архив"],["det","Детекторы"]];
const BULK_TABS_ANY=[["gen","Основные"]];
// Что можно вернуть одним обратным действием: такие правки идут без окна
// плана и получают «Отменить» в тосте.
function bulkTabs(nodes){return nodes.length&&nodes.every(n=>handCam(n))?BULK_TABS_CAM:BULK_TABS_ANY}
function bulkTabFix(t){const tabs=bulkTabs(bulkFieldNodes());return tabs.some(([id])=>id===t)?t:tabs[0][0]}
// К чему применяется правка. Выборка может быть любой; фильтр — тип,
// сервер, модель — сужает правку, а выборку не трогает: как список типов
// в палитре свойств AutoCAD. Пустой фильтр («Все») — только то, что умеют
// все отмеченные. Выкинуть остальных из выборки — отдельное явное действие.
const KIND_PLURAL={camera:"Камеры",ipsrv:"Регистраторы",channel:"Каналы",relay:"Реле",sensor:"Датчики",mic:"Микрофоны",spk:"Динамики",
  "spk:srv":"Динамики сервера",email:"Email",sms:"SMS",export:"Экспорт",eventsrc:"Источники событий",acfa:"ОПС/СКУД",
  acfa_sensor:"Датчики ОПС",acfa_lock:"Замки",acfa_fence:"Шлейфы",det:"Детекторы",storage:"Встроенные хранилища",
  server:"Серверы",domain:"Домены",folder:"Папки",archive:"Хранилища",vol:"Тома"};
// Что настраивается только по одному: у каждого хранилища свой тип, тома и
// размер, у сервера — адрес и роль, у папки настроек нет вовсе. Общих полей у
// них нет даже между собой, поэтому в пересечение полей они не входят — иначе
// одно отмеченное хранилище прятало бы поля у двадцати камер. Отметить их
// можно, как и всё остальное: вместе с ними работают действия выборки —
// переименовать, удалить, исключить из домена, отметить их камеры.
const BULK_SOLO=new Set(["server","domain","folder","archive","vol"]);
const BULK_SOLO_WHY={archive:"у каждого свой тип хранения, тома и размер",server:"адрес, роль и службы у каждого свои",
  folder:"настроек нет — только состав",domain:"лицензия и состав у каждого свои",vol:"диск и размер у каждого свои"};
function bulkSolo(n){return typeIn(n,BULK_SOLO)}
// Объекты, которым достаются правки полей: отмеченные под «Применить к»,
// кроме настраиваемых по одному.
function bulkFieldNodes(){return bulkScopeNodes().filter(n=>!bulkSolo(n))}
function bulkSoloKindsText(nodes){return bulkKinds(nodes.filter(bulkSolo)).map(([k,c])=>`${escHtml(kindLabel(k).toLowerCase())} (${c})`).join(", ")}
function bulkKinds(nodes){return countBy(nodes,cpKind)}
const BULK_DIMS=[["kind","Типы",cpKind,kindLabel],["srv","Серверы",n=>serverNameOf(n),x=>x],["model","Модели",n=>modelOf(n)||i18n("модель не указана"),x=>x]];
let bulkFilt={kind:"",srv:"",model:""},bulkScopeSel="";
function bulkFiltSet(v){return bulkFilt=v}
function bulkFiltOn(){return!!(bulkFilt.kind||bulkFilt.srv||bulkFilt.model)}
function bulkMatch(n,f,skip){return BULK_DIMS.every(([d,,fn])=>d===skip||!f[d]||fn(n)===f[d])}
function bulkScopeNodes(){
  const all=bulkSelNodes(),key=bulkSelKey();
  // Новая выборка — снова «Все»: прежний фильтр к ней может не относиться.
  if(key!==bulkScopeSel){bulkScopeSel=key;bulkFilt={kind:"",srv:"",model:""}}
  if(!bulkFiltOn())return all;
  const part=all.filter(n=>bulkMatch(n,bulkFilt));
  if(part.length)return part;
  bulkFilt={kind:"",srv:"",model:""};return all;
}
// Повторный клик по чипу снимает его; «Все» снимает весь фильтр.
function bulkFiltPatch(patch){
  bulkScopeNodes();
  const next={...bulkFilt};
  Object.entries(patch).forEach(([d,v])=>{next[d]=next[d]===v&&Object.keys(patch).length===1?"":v});
  if(JSON.stringify(next)===JSON.stringify(bulkFilt))return;
  const had=Object.keys(bulkDraft).length;
  bulkFilt=next;bulkDraft={};tabSet(bulkTabFix(tab));gear();
  if(had)toast("Консоль сбросила черновик. Изменение теперь для других объектов");
}
function bulkFiltClear(){bulkFiltPatch({kind:"",srv:"",model:""})}
function bulkFiltLabel(){
  return BULK_DIMS.filter(([d])=>bulkFilt[d]).map(([d,,,lab])=>lab(bulkFilt[d])).join(" · ");
}
// «Применить к» перестраивается при каждом фильтре и каждой галочке: чипы,
// что остались, плавно съезжают на новые места, пропавшие гаснут там, где
// стояли, новые вырастают, блок меняет высоту без скачка (FLIP).
function bulkScopeSnap(sel="#main .bk-scope"){
  const sc=document.querySelector(sel);if(!sc)return null;
  const m=new Map();
  sc.querySelectorAll("[data-fk]").forEach(el=>m.set(el.dataset.fk,{r:el.getBoundingClientRect(),html:el.outerHTML}));
  return{m,h:sc.offsetHeight};
}
function bulkScopeFlip(snap,sel="#main .bk-scope"){
  const sc=snap&&document.querySelector(sel);if(!sc)return;
  if(matchMedia("(prefers-reduced-motion: reduce)").matches||!sc.animate)return;
  const ease="cubic-bezier(.2,.8,.3,1)",now=new Map(),sr=sc.getBoundingClientRect();
  sc.querySelectorAll("[data-fk]").forEach(el=>now.set(el.dataset.fk,el));
  now.forEach((el,k)=>{
    const o=snap.m.get(k),r=el.getBoundingClientRect();
    if(!o){el.animate([{opacity:0,transform:"scale(.6)"},{opacity:1,transform:"none"}],{duration:220,delay:90,easing:"ease-out",fill:"backwards"});return}
    const dx=o.r.left-r.left,dy=o.r.top-r.top;
    if(Math.abs(dx)>.5||Math.abs(dy)>.5)el.animate([{transform:`translate(${dx}px,${dy}px)`},{transform:"none"}],{duration:280,easing:ease});
  });
  snap.m.forEach((o,k)=>{
    if(now.has(k))return;
    const box=document.createElement("div");box.innerHTML=o.html;
    const g=box.firstElementChild;if(!g)return;
    g.removeAttribute("onclick");g.removeAttribute("data-fk");g.setAttribute("aria-hidden","true");g.tabIndex=-1;
    g.style.cssText=`position:absolute;left:${o.r.left-sr.left}px;top:${o.r.top-sr.top}px;width:${o.r.width}px;height:${o.r.height}px;margin:0;pointer-events:none`;
    sc.appendChild(g);
    g.animate([{opacity:1,transform:"none"},{opacity:0,transform:"scale(.6)"}],{duration:160,easing:"ease-in",fill:"forwards"}).onfinish=()=>g.remove();
  });
  const h=sc.offsetHeight;
  if(Math.abs(h-snap.h)>.5)sc.animate([{height:snap.h+"px",overflow:"hidden"},{height:h+"px",overflow:"hidden"}],{duration:280,easing:ease});
}
// Оставить в выборке только то, что сейчас правится, — явно и с «Отменить».
function bulkKeepScope(){
  closeTreeCtx();
  const keep=bulkScopeNodes(),was=[...treeSel].map(id=>[id,selWhere.get(id)??null]);
  if(keep.length===bulkSelNodes().length)return;
  treeSel.clear();keep.forEach(n=>treeSel.add(n.id));
  bulkFilt={kind:"",srv:"",model:""};
  afterSelChange(keep[0]?.id);
  toastAction("bkkeep",`${i18n("В выборке оставлено")}: ${keep.length}`,i18n("Отменить"),()=>{treeSel.clear();was.forEach(([id,c])=>treeSel.add(id,c));afterSelChange(null)},8000);
}
function bulkScopeHtml(all){
  const rows=BULK_DIMS.map(([d,label,fn,lab])=>{
    // Счётчик чипа — сколько их при остальных выбранных фильтрах.
    // Модель есть только у камер и устройств с моделью: реле и службы её не
    // имеют, и чип «модель не указана» был бы про них, а не про модель.
    const ent=countBy(all.filter(n=>bulkMatch(n,bulkFilt,d)&&(d!=="model"||modelOf(n))),fn);
    if(ent.length<2&&!bulkFilt[d])return"";
    return`<div class="bk-sum-row bk-facet"><span class="bk-facet-l" data-fk="row:${d}">${i18n(label.toLowerCase())}</span>${ent.map(([k,c])=>`<button type="button" data-fk="${d}:${escHtml(k)}" class="stchip bk-chip ${bulkFilt[d]===k?"on":""}" ${onEv("click",["bulkFiltPatch",{[d]:k}])}><span class="stchip-lab">${escHtml(lab(k))}</span><span class="stchip-cnt">${c}</span></button>`).join("")}</div>`;
  }).join("");
  // «Применить к» — продолжение фразы: всем отмеченным или их части по типу,
  // серверу, модели. Под чипами — итог: кто получит изменения, кто нет.
  const sc=bulkScopeNodes(),n=sc.length,on=bulkFiltOn();
  const head=`<div class="bk-scope-h"><span class="bk-scope-l">${i18n("Применить к")}</span><button type="button" data-fk="all" class="stchip ${on?"":"on"}" ${onEv("click",["bulkFiltClear"])}><span class="stchip-lab">${i18n("всем отмеченным")}</span><span class="stchip-cnt">${all.length}</span></button>
    ${rows?`<span class="sub bk-scope-or" data-fk="or">${i18n("или уточните")}:</span>`:""}</div>`;
  // Настраиваемые по одному (хранилища, серверы, папки) сказаны прямо: иначе
  // непонятно, почему полей у них нет, а кнопки «Удалить» и «Переименовать»
  // их касаются.
  const solo=sc.filter(bulkSolo),fields=n-solo.length,sk=bulkSoloKindsText(sc);
  const soloNote=!solo.length?"":fields
    ?` <span class="bk-solo-note">${i18n("Поля ниже получат")} ${fields} ${i18n("из")} ${n}: ${sk} ${i18n("настраивают по одному. Для них доступны только действия выборки.")}</span>`
    :` <span class="bk-solo-note">${i18n("Общих полей нет")}: ${sk} ${i18n("настраивают по одному. Для них есть действия ниже.")}</span>`;
  const sum=on?`<div class="bk-scope-sum on" data-fk="sum">${i18n("Изменения получат")} <b>${n} ${i18n("из")} ${all.length}</b>: ${escHtml(bulkFiltLabel())}. ${i18n("Остальные")} ${all.length-n} ${i18n("не изменятся и останутся в выборке")} · <button type="button" class="lk lk-act" ${onEv("click",["bulkKeepScope"])}>${i18n("Оставить в выборке только их")}</button>${soloNote}</div>`
    :solo.length?`<div class="bk-scope-sum" data-fk="sum">${i18n("Отмечено")} <b>${all.length}</b>.${soloNote}</div>`
    :`<div class="bk-scope-sum" data-fk="sum">${i18n("Изменения получат все")} <b>${all.length}</b> ${i18n(plural(all.length,"отмеченный|отмеченных|отмеченных"))}. ${i18n("Консоль показывает параметры, общие для всех.")}</div>`;
  return`<div class="bk-sum bk-scope">${head}${rows}${sum}</div>`;
}
// Что умеет объект — из этого собирается пересечение для «Все».
const CREDS_TYPES=new Set(["camera","ipsrv","acfa","eventsrc"]);
function canCreds(n){return typeIn(n,CREDS_TYPES)}
function canFolder(n){return devicePool.includes(n)||(handCam(n)&&!!ipsrvOwnerNode(n))}
// Параметры типа: у начинки — из справочника, у служб и детекторов — свои. Схема — вида узла n; без узла — вида с кодом
// экрана
function typeParams(kind,n){
  const own=devParams(n||{type:kind==="spk:srv"?"spk":kind});
  if(own.length)return own;
  return{email:[["mode","Режим",["Облачный AxxonNet","SMTP сервер"]],["smtp","SMTP сервер",""],["port","Порт",25],["ssl","SSL",["вкл","выкл"]],["from","От кого",""],["to","Получатели",""]],
    sms:[["gateway","Шлюз / API",""]],export:[["path","Папка",""],["format","Формат",["MP4","AVI"]]],
    det:[["kind","Тип",DET_TYPES],["sens","Чувствительность",12]]}[kind]||[];
}
function paramShow(n,k){
  if(k==="ssl")return cpVal(n,"ssl")?"вкл":"выкл";
  if(handOf(n,"det"))return String(k==="kind"?(n.kind||DET_TYPES[0]):(n.sens||"12"));
  return String(cpVal(n,k));
}
function paramPut(n,k,v,def){n[k]=k==="ssl"?v==="вкл":typeof def==="number"?Number(v):v}
function bulkSet(k,v){
  // Поле, заданное человеком, заменяет значения плана по объектам: дальше это его правка
  if(bulkDraft.plan?.[k])delete bulkDraft.plan[k];
  if(v===""||v==null)delete bulkDraft[k];else bulkDraft[k]=v;
  document.querySelector(`[data-bk="${CSS.escape(k)}"]`)?.classList.toggle("bk-set",bulkDraft[k]!=null);
  if(k==="pass")delete bulkDraft.passCopied;
  const foot=document.getElementById("bulkFoot");if(foot)foot.innerHTML=bulkFootHtml();
}
function bulkResetDraft(){bulkDraft={};gear()}
function countBy(nodes,fn){
  const m=new Map();
  nodes.forEach(n=>{const k=fn(n);const key=k==null||k===""?"—":String(k);m.set(key,(m.get(key)||0)+1)});
  return[...m.entries()].sort((a,b)=>b[1]-a[1]);
}
function modelOf(n){return[n.vendor,n.model].filter(Boolean).join(" ")}
function serverNameOf(n){const s=srv(n.id);return s?locName(s):i18n("без сервера")}
function bulkStats(nodes){
  return{
    types:countBy(nodes,n=>LB[n.type]||n.type),
    servers:countBy(nodes,serverNameOf),
    models:countBy(nodes,n=>modelOf(n)||i18n("модель не указана")),
    offline:nodes.filter(n=>{const s=srv(n.id);return s&&hasNoSignal(s)})
  };
}
// Поле выборки: по умолчанию «— не менять —», при разных значениях —
// «— разные —» (тоже «не менять», но честно), под полем — раскладка значений.
function bkHint(entries){
  if(entries.length<=1)return`<div class="bk-hint">${i18n("у всех")}: ${escHtml(entries[0]?.[0]??"—")}</div>`;
  return`<div class="bk-hint bk-mixed">${i18n("разные")}: ${entries.map(([k,c])=>`${escHtml(k)} ×${c}`).join(" · ")}</div>`;
}
function bkNone(entries){return entries&&entries.length>1?i18n("— разные —"):i18n("— не менять —")}
// Значения плана ассистента по объектам: одно у всех — стоит в поле, разные — «— разные —», раскладка под полем
function bkPlanVals(key){const per=bulkDraft.plan?.[key];return per?Object.values(per).map(String):null}
function bkPlanOne(key){const v=bkPlanVals(key);return v&&new Set(v).size===1?v[0]:undefined}
function bkPlanHint(key,opts){
  const v=bkPlanVals(key);if(!v)return"";
  const name=x=>key==="pass"?"••••••••":(opts||[]).find(o=>String(o[0])===x)?.[1]??x;
  return`<div class="bk-hint bk-plan" data-bk-plan="${escHtml(key)}">${i18n("по плану ассистента")}: ${countBy(v,x=>x).map(([k,c])=>`${escHtml(name(k))} ×${c}`).join(" · ")}</div>`;
}
function bkSetCls(key){return bulkDraft[key]!=null||bkPlanVals(key)?"bk-set":""}
function bkSelect(label,key,opts,entries,hint){
  const cur=String(bulkDraft[key]??bkPlanOne(key)??""),mixed=!!bkPlanVals(key)&&bkPlanOne(key)===undefined;
  return`<div class="${bkSetCls(key)}" data-bk="${escHtml(key)}"><label>${i18n(label)}</label><select ${onEv("change",["bulkSet",`${key}`,onEv.value])}><option value="">${mixed?i18n("— разные —"):bkNone(entries)}</option>${
    opts.map(([v,l,dis])=>`<option value="${v}" ${cur===String(v)?"selected":""} ${dis?"disabled":""}>${escHtml(l)}</option>`).join("")}</select>${hint!=null?hint:entries?bkHint(entries):""}${bkPlanHint(key,opts)}</div>`;
}
function bkInput(label,key,type,entries,hint,id){
  const cur=bulkDraft[key]??bkPlanOne(key)??"",mixed=!!bkPlanVals(key)&&bkPlanOne(key)===undefined;
  return`<div class="${bkSetCls(key)}" data-bk="${escHtml(key)}"><label>${i18n(label)}</label><input ${id?`id="${id}"`:""} type="${type||"text"}" value="${escHtml(cur)}" placeholder="${mixed?i18n("— разные —"):bkNone(entries)}" ${onEv("input",["bulkSet",`${key}`,onEv.value])}>${hint!=null?hint:entries?bkHint(entries):""}${bkPlanHint(key)}</div>`;
}
const BULK_UNITS={camera:"камера|камеры|камер",archive:"хранилище|хранилища|хранилищ",server:"сервер|сервера|серверов",
  folder:"папка|папки|папок",domain:"домен|домена|доменов",vol:"том|тома|томов",det:"детектор|детектора|детекторов",
  acfa:"контроллер|контроллера|контроллеров"};
function bulkCardHtml(){
  const sel=bulkSelNodes(),scope=bulkScopeNodes(),nodes=scope.filter(n=>!bulkSolo(n)),st=bulkStats(nodes),tabs=bulkTabs(nodes);
  if(!tabs.some(([id])=>id===tab))tabSet(tabs[0][0]);
  bulkLastTabSet(tab);
  const tabsH=tabs.map(([id,x])=>`<button class="tab ${tab===id?"on":""}" data-tab="${id}" ${onEv("click",["tabGo",id])}>${i18n(x)}</button>`).join("");
  const allCams=nodes.length>0&&nodes.every(n=>handCam(n));
  const unit=BULK_UNITS[sel[0]?.type]&&sel.every(n=>n.type===sel[0].type)?BULK_UNITS[sel[0].type]:"объект|объекта|объектов";
  const title=`<span class="hd-ic bk-hd-ic">${SEL_IC}</span>${sel.length} ${i18n(plural(sel.length,unit))}`;
  const cr=`<button type="button" class="cr-link" ${onEv("click",["pick",`${domains[0].id}`])}>${escHtml(domainLabel())}</button><span class="cr-sep">/</span><span class="cr-cur">${i18n("Выборка")}</span>`;
  // Кнопки правят то, что выбрано в «Применить к»; при фильтре число на кнопке
  // говорит, скольким объектам из отмеченных это достанется.
  const on=bulkFiltOn(),who=on?`«${bulkFiltLabel()}»`:i18n("все отмеченные"),cnt=k=>on?` (${k})`:"";
  const tg=nodes.filter(bulkCanToggle).length,fd=nodes.filter(canFolder).length;
  const act=`${tg?`<button type="button" class="btn s" data-tip="${i18n("Включить")} ${escHtml(who)} — ${i18n("через план")}" ${onEv("click",["bulkQuick","on"])}>${i18n("Включить")}${cnt(tg)}</button>
    <button type="button" class="btn s" data-tip="${i18n("Выключить")} ${escHtml(who)} — ${i18n("через план")}" ${onEv("click",["bulkQuick","off"])}>${i18n("Выключить")}${cnt(tg)}</button>`:""}
    ${fd?`<button type="button" class="btn s" data-tip="${i18n("Добавить в папку")} ${escHtml(who)} — ${i18n("через план")}" ${onEv("click",["bulkFolderMenu",onEv.event])}>${i18n("В папку")}${cnt(fd)}…</button>`:""}
    ${nodes.length&&nodes.every(n=>handOf(n,"det"))?`<button type="button" class="btn s" ${onEv("click",["dzFromSel"])}>${i18n("Нарисовать зоны")}</button>`:""}
    ${allCams?`<button type="button" class="btn s" data-tip="${i18n("Архив и режим записи выбранных")}" ${onEv("click",["bulkGoTab","rec"])}>${i18n("Архив и запись")}…</button>`:""}
    <button type="button" class="btn s" ${onEv("click",["bulkMenu",onEv.event])}>${i18n("Ещё")}${CHEV_BTN}</button>${fullCardBtn()}`;
  const offNote=st.offline.length?`<div class="nt" role="status">${st.offline.length} ${i18n(plural(st.offline.length,"объект|объекта|объектов"))} ${i18n("на сервере без связи")} (${[...new Set(st.offline.map(serverNameOf))].map(escHtml).join(", ")}). ${i18n("Консоль не применит к ним изменения. В отчёте у них будет статус «не применено».")}</div>`:"";
  const solo=scope.filter(bulkSolo);
  const body=bulkScopeHtml(sel)+offNote+(!nodes.length?"":tab==="vid"?bulkVidHtml(nodes,st):tab==="rec"?bulkRecHtml(nodes):tab==="det"?bulkDetHtml(nodes,st):bulkGenHtml(nodes,allCams))+(solo.length&&tab==="gen"?bulkSoloHtml(solo,!nodes.length):"")+bulkListCard(sel);
  return mainHd(cr,title,"",tabsH,act,false)+`<div class="sc">${body}</div><div class="main-actions bk-foot" id="bulkFoot">${bulkFootHtml()}</div>`;
}
// «Архив и показ» у выбранных детекторов (контракт 0.13.0), как в карточке детектора
let bulkArcBusy=false;
function bulkArcHtml(nodes){
  if(!nodes.length||!nodes.every(n=>handOf(n,"det")))return"";
  // Детекторы, которых консоль знает только строкой дерева, без свойств: сначала полные записи, потом поля
  const rows=nodes.filter(n=>n._row);
  if(rows.length){if(!bulkArcBusy){bulkArcBusy=true;hwFullAll(rows.map(n=>n.id)).catch(()=>{}).finally(()=>{bulkArcBusy=false;gear()})}
    return card("Архив и показ",`<p class="sub" style="margin:0">${i18n("Консоль загружает настройки детекторов")}: ${rows.length}…</p>`)}
  const ok=nodes.filter(n=>DW_ARC_K.has(dwKindOf(n)));if(!ok.length)return"";
  const f=DW_ARC_F.map(([k,l])=>{const has=ok.filter(n=>dwArcHas(n,k));if(!has.length)return"";
    const en=countBy(has,n=>i18n(dwArcOf(n)[k]?"включено":"выключено"));
    // Поле есть не у всех выбранных: подсказка называет, у скольких оно есть и что у них сейчас
    const part=has.length<nodes.length?`<div class="bk-hint${en.length>1?" bk-mixed":""}">${i18n("есть у")} ${has.length} ${i18n("из")} ${nodes.length} (${i18n(k==="recordMask"||k==="showMask"?"детекторы движения":"детекторы движения и трекеры")}): ${en.map(([v,c])=>en.length>1?`${escHtml(v)} ×${c}`:escHtml(v)).join(" · ")}</div>`:null;
    return bkSelect(l,"arc:"+k,[["on",i18n("Включить")],["off",i18n("Выключить")]],en,part)}).join("");
  return card("Архив и показ",`<div class="g">${f}</div>
    <p class="sub" style="margin:8px 0 0">${i18n("Поиск в архиве находит объекты только по трекам в архиве. Запись треков нагружает сервер, потому что сервер разбирает видео каждой камеры.")}</p>`);
}
// Карточка «Основные» — пересечение: раздел показан, только если его умеют
// все объекты, к которым идёт правка. Чего нет — сказано, почему.
function bulkGenHtml(nodes,allCams){
  const miss=[],kinds=bulkKinds(nodes),one=kinds.length===1?kinds[0][0]:null;
  const lack=(fn,what)=>{const no=bulkKinds(nodes.filter(n=>!fn(n)));if(no.length)miss.push(`${i18n(what)} — ${i18n("нет у")}: ${no.map(([k,c])=>`${escHtml(kindLabel(k).toLowerCase())} (${c})`).join(", ")}`);return!no.length};
  let h="";
  if(lack(bulkCanToggle,"Включение и выключение")){
    const en=countBy(nodes,n=>n.enabled!==false?i18n("включён"):i18n("выключен"));
    h+=card("Состояние",`<div class="g">${bkSelect("Включено","enabled",[["on",i18n("Включить")],["off",i18n("Выключить")]],en)}</div>`);
  }
  if(one)h+=bulkParamsHtml(one,nodes);
  h+=bulkArcHtml(nodes);
  if(lack(canCreds,"Учётные данные"))h+=card("Учётные данные",`<div class="g">${bkInput("Имя пользователя","user","text",null,`<div class="bk-hint">${i18n("задано у всех. Консоль не показывает значения")}</div>`,"bkUser")}${bkInput("Пароль","pass","password",null,`<div class="bk-hint">${i18n("задан у всех · новое значение заменит пароль у всех")}</div>`)}</div>
    <p class="sub">${i18n("Консоль только записывает пароль. Консоль не показывает и не сравнивает старое значение. Устройства подключатся снова, поэтому изменение идёт через план.")}</p>`);
  if(lack(canFolder,"Расположение в папках")){
    const inFolders=countBy(nodes.flatMap(n=>foldersOfDevice(n.id).filter(f=>f.items.includes(n.id)).map(f=>f.id)),id=>id);
    const removeOpts=inFolders.map(([id,c])=>[id,`${folderPathName(id)} (${c})`]);
    const addOpts=flatFolders().map(f=>[f.id,folderPathName(f.id)]);
    h+=card("Расположение",`<div class="g">${bkSelect("Добавить в папку","folderAdd",addOpts,null,"")}${bkSelect("Убрать из папки","folderRemove",removeOpts,null,removeOpts.length?"":`<div class="bk-hint">${i18n("ни одного объекта нет в папках")}</div>`)}</div>${nodes.some(n=>handOf(n,"ipsrv"))?`<p class="sub" style="margin:0">${i18n("Консоль положит в папку только отмеченные объекты. Камеры регистратора не берут его папку. Чтобы положить камеры, отметить их.")}</p>`:""}`);
  }
  if(!one&&kinds.length>1)miss.push(`${i18n("Параметры типов")} — ${i18n("у каждого типа свои")}`);
  if(miss.length)h+=card("Не показано",`<ul class="bk-miss">${miss.map(x=>`<li>${x}</li>`).join("")}</ul>
    <p class="sub" style="margin:0">${i18n("Это не запрет. В «Применить к» выбрать тип. Консоль покажет его параметры, и изменения получит только этот тип. Выборка не изменится.")}</p>`);
  h+=card("Идентификация",`<p class="sub" style="margin:0">${i18n("У каждого объекта своё имя, короткое имя, ID и IP. Их нельзя изменить для всех сразу. Чтобы задать имена по шаблону, выбрать «Ещё → Переименовать по шаблону…».")}</p>`);
  return h;
}
// Хранилища, серверы, папки, домены, тома — что с ними можно сделать вместе.
// Тупика нет: сказано, почему полей нет, где их настроить и что доступно.
// Кэш на время подсчёта не меняется: производные карты (withFind) — одни на все отмеченные, а не на каждый
function bulkSoloCams(nodes){return withFind(()=>{
  const seen=new Set(),out=[];
  nodes.forEach(n=>selDescendants(n,false).forEach(x=>{if((handCam(x)||handOf(x,"ipsrv"))&&!seen.has(x.id)){seen.add(x.id);out.push(x)}}));
  return out;
})}
function bulkSoloHtml(solo,only){
  const kinds=bulkKinds(solo);
  const why=`<ul class="bk-miss">${kinds.map(([k,c])=>`<li><b>${escHtml(kindLabel(k))}</b> (${c}) — ${i18n(BULK_SOLO_WHY[k]||"настраиваются по одному")}</li>`).join("")}</ul>`;
  const cams=bulkSoloCams(solo),arcOnly=solo.every(n=>n.type==="archive");
  const srvs=solo.filter(n=>handOf(n,"server")&&!isUnallocated(n.id)&&domainOf(n.id));
  const ren=solo.filter(bulkCanRename),del=solo.filter(n=>!handOf(n,"server")&&!handOf(n,"domain")&&canDeleteNode(n));
  const un=bulkUnallocServers(solo);
  const btns=[cams.length?`<button type="button" class="btn s" data-tip="${i18n("Консоль заменит выборку этими камерами. Это можно отменить")}" ${onEv("click",["bulkMarkSoloCams"])}>${i18n(arcOnly?"Отметить камеры, которые записывают сюда":"Отметить их камеры")} (${cams.length})</button>`:"",
    ren.length?`<button type="button" class="btn s" ${onEv("click",["bulkRenameDialog"])}>${i18n("Переименовать по шаблону…")}${ren.length<solo.length?` (${ren.length})`:""}</button>`:"",
    un.length?`<button type="button" class="btn s pri" data-tip="${i18n("Консоль добавит серверы в дерево выбранного домена, как «Сервер — Офис»")}" ${onEv("click",["bulkAddToDomainMenu",onEv.event])}>${i18n("Добавить в домен")}… (${un.length})</button>`:"",
    srvs.length?`<button type="button" class="btn s" ${onEv("click",["bulkExcludeServers"])}>${i18n("Исключить из домена")} (${srvs.length})</button>`:"",
    del.length?`<button type="button" class="btn s danger" ${onEv("click",["deleteSelected",del.map(n=>n.id)])}>${i18n("Удалить")}… (${del.length})</button>`:""].filter(Boolean).join("");
  return card(only?"Настраиваются по одному":"Не входят в правку полей",`${why}
    <p class="sub">${i18n("Настройки находятся в карточке каждого объекта. Открыть нужный объект в «Составе выборки» ниже. Для всех вместе можно:")}</p>
    <div class="bk-keep">${btns}</div>`);
}
function bulkMarkSoloCams(){
  const cams=bulkSoloCams(bulkScopeNodes().filter(bulkSolo));if(!cams.length)return;
  const was=[...treeSel].map(id=>[id,selWhere.get(id)??null]);
  treeSel.clear();cams.forEach(c=>{treeSel.add(c.id);expandTo(c.id)});
  bulkFilt={kind:"",srv:"",model:""};treeAnchorSet(cams[0].id);
  afterSelChange(cams[0].id);
  toastAction("bkcams",`${i18n("Отмечено камер")}: ${cams.length}`,i18n("Отменить"),()=>{treeSel.clear();was.forEach(([id,c])=>treeSel.add(id,c));afterSelChange(null)},8000);
}
// Сервер не удаляют, а исключают из домена — он уходит в «Нераспределённые»
// и возвращается оттуда же, поэтому сразу и с «Отменить».
// Сначала окно — что удалят серверы (пробел F85) и закроется ли сессия; затем исключение
function bulkExcludeServers(){
  closeTreeCtx();
  const list=bulkScopeNodes().filter(n=>handOf(n,"server")&&!isUnallocated(n.id)&&domainOf(n.id));if(!list.length)return;
  const N=list.length,names=list.slice(0,5).map(s=>`«${escHtml(locName(s))}»`).join(", ")+(N>5?` ${i18n("и ещё")} ${N-5}`:"");
  const mine=list.some(s=>s.id===ME_SERVER);
  askConfirm("Исключить серверы из домена?",`<ul class="bk-del"><li>${i18n("Серверы выйдут из доменов")}: ${names}.</li>${excludeLossHtml(list)}<li>${i18n("Останется: серверы в списке нераспределённых серверов своих доменов. Их можно добавить снова.")}</li></ul>`,
    mine?"Консоль вошла через один из этих серверов. Когда сервер выйдет из домена, консоль закроет сессию. Чтобы продолжить, войти через другой сервер домена.":"",
    i18n("Исключить"),()=>bulkExcludeServersRun(list),{html:true,typeCount:N,countLabel:"Чтобы подтвердить, ввести число серверов"});
}
function bulkExcludeServersRun(list){
  const back=list.map(s=>{const d=domainOf(s.id);return{s,d,i:d.servers.indexOf(s)}});
  serversAssign(back.map(({s,d})=>({s,domainId:d.id,allocated:false}))).then(res=>{
    res.done.forEach(hwApplyServer);
    const done=back.filter(b=>res.done.some(r=>r.id===b.s.id));
    done.forEach(({d})=>{open.add(d.id);open.add(unallocId(d.id));resetUnallocDisplay(d.id)});
    treeSel.clear();treeMatchCache.clear();searchMatchCache.clear();
    selSet(list[0].id);afterSelChange(null);paint();
    if(!done.length){toast(problemText(res.failed[0]?.code));return}
    const mineDone=done.find(b=>b.s.id===ME_SERVER);
    if(mineDone){sessionClosedByExclude(mineDone.s);return}
    toastAction("bkexcl",`${i18n("Исключено из домена серверов")}: ${done.length}`,i18n("Отменить"),()=>{
      // «Отменить» — обратный запрос; серверы встают на прежние места в списке
      serversAssign(done.map(({s,d})=>({s,domainId:d.id,allocated:true}))).then(r2=>{
        r2.done.forEach(r=>{hwApplyServer(r);const b=done.find(x=>x.s.id===r.id);
          b.d.servers=b.d.servers.filter(x=>x!==b.s);b.d.servers.splice(Math.min(b.i,b.d.servers.length),0,b.s);hwIdxDrop();resetUnallocDisplay(b.d.id)});
        treeMatchCache.clear();searchMatchCache.clear();paint();toast("Серверы возвращены в домен");
      }).catch(e=>toast(problemText(e)));
    },8000);
  }).catch(e=>toast(problemText(e)));
}
// Нераспределённые серверы — одна групповая операция: добавить в домен.
// Домен выбирают из списка; серверы встают в его дерево рядом с остальными
// серверами, выборка остаётся на них. Сразу и с «Отменить».
function bulkUnallocServers(nodes){return nodes.filter(n=>handOf(n,"server")&&isUnallocated(n.id))}
function bulkAddToDomainMenu(e){
  e.stopPropagation();
  const k=bulkUnallocServers(bulkScopeNodes()).length;if(!k)return;
  bulkOpenMenuAt(e.currentTarget,[`<div class="tctx-head">${i18n("Добавить в домен")} (${k})</div>`,
    ...domains.map(d=>{const why=srvLicWhy(d.id,bulkUnallocServers(bulkScopeNodes()));return tctxItem(escHtml(locName(d))+(d.online===false?` — ${i18n("нет связи")}`:""),`bulkAddToDomain('${d.id}')`,`<span class="tctx-ic">${ic("domain")}</span>`,d.online===false||!!why,"",why)})].join(""));
}
function bulkAddToDomain(did,sure){
  closeTreeCtx();
  const d=domainById(did);if(!d)return;
  const list=bulkUnallocServers(bulkScopeNodes());if(!list.length)return;
  {const why=srvLicWhy(d.id,list);if(why){toast(why);return}}
  const knock=list.filter(s=>s.fingerprint);
  if(knock.length&&!sure){askFingerprints(knock,()=>bulkAddToDomain(did,true));return}
  const back=list.map(s=>{const from=domainById(unallocDomainOf(s.id));return{s,from,i:from?from.unallocServers.indexOf(s):-1}});
  serversAssign(list.map(s=>({s,domainId:d.id,allocated:true}))).then(res=>{
    res.done.forEach(hwApplyServer);
    const done=back.filter(b=>res.done.some(r=>r.id===b.s.id));
    done.forEach(({from})=>{if(from)resetUnallocDisplay(from.id)});
    resetUnallocDisplay(d.id);
    open.add(d.id);treeMatchCache.clear();searchMatchCache.clear();
    done.forEach(({s})=>expandTo(s.id));
    afterSelChange(null);paint();
    if(!done.length){toast(problemText(res.failed[0]?.code));return}
    // Куда встали — видно сразу: дерево доезжает до них, строки моргают.
    setTimeout(()=>{
      const rows=done.map(({s})=>document.querySelector(`#tree .n[data-pick="${s.id}"]`)).filter(Boolean);
      rows[0]?.scrollIntoView({block:"center",behavior:"smooth"});
      if(rows.length)accFlash(()=>rows,true);
    },60);
    toastAction("bkadddom",`${i18n("Добавлено в")} «${locName(d)}» ${i18n("серверов")}: ${done.length}`,i18n("Отменить"),()=>{
      serversAssign(done.map(({s,from})=>({s,domainId:(from||d).id,allocated:false}))).then(r2=>{
        r2.done.forEach(r=>{hwApplyServer(r);const b=done.find(x=>x.s.id===r.id),to=b.from||d;
          to.unallocServers=to.unallocServers.filter(x=>x!==b.s);to.unallocServers.splice(b.i<0?to.unallocServers.length:Math.min(b.i,to.unallocServers.length),0,b.s);hwIdxDrop();resetUnallocDisplay(to.id)});
        resetUnallocDisplay(d.id);treeMatchCache.clear();searchMatchCache.clear();paint();toast("Серверы снова нераспределённые");
      }).catch(e=>toast(problemText(e)));
    },8000);
  }).catch(e=>toast(problemText(e)));
}
// Сервер не меняет имя (renameWhy: Unit.writable, возможность rename вида) — объект в шаблон имён не идёт
function bulkCanRename(n){return can("patchUnit")&&!handOf(n,"domain")&&!handOf(n,"folder")&&n.type!=="vol"&&!renameWhy(n,"name")}
// Параметры одного типа: те же поля, что в карточке объекта.
function bulkParamsHtml(kind,nodes){
  const ps=typeParams(kind,nodes[0]);if(!ps.length)return"";
  const fields=ps.map(([k,l,d])=>{
    const ent=countBy(nodes,n=>paramShow(n,k));
    return Array.isArray(d)?bkSelect(l,"p:"+k,d.map(x=>[x,i18n(x)]),ent):bkInput(l,"p:"+k,typeof d==="number"?"number":"text",ent);
  }).join("");
  return card(`${i18n("Параметры")}: ${kindLabel(kind).toLowerCase()}`,`<div class="g">${fields}</div>`);
}
function bulkRecHtml(nodes){
  const archD=countBy(nodes,n=>{const a=arch.find(x=>x.id===n.arch);return a?locName(a):i18n("не задан")});
  const recD=countBy(nodes,n=>i18n(recordModeLabel(n.rec||"none")));
  const preD=countBy(nodes,n=>n.pre??5);
  const canRep=n=>replicaSources(n,camArchs(n)[0]||{arch:n.arch}).length>0;
  const edgeAll=nodes.every(canRep),edgeN=nodes.filter(canRep).length;
  // Хранилище сервера подходит только камерам этого сервера: в списке те, что
  // подходят хоть одной камере выборки, с тем, скольким именно.
  const cams=nodes.filter(n=>handCam(n));
  const archOpts=[["__none__",i18n("Не задан")],...arch.map(a=>[a,cams.filter(n=>archChoicesFor(n).includes(a)).length]).filter(([,k])=>k)
    .map(([a,k])=>[a.id,locName(a)+(k<cams.length?` — ${i18n("подходит")} ${k} ${i18n("из")} ${cams.length}`:"")])];
  const recOpts=recModes().map(([v,l])=>[v,i18n(l),v==="replica"&&!edgeAll]);
  return card("Архив и запись",`<div class="g">${bkSelect("Архив","arch",archOpts,archD)}${bkSelect("Режим","rec",recOpts,recD)}${bkInput("Предзапись основного хранилища, с","pre","number",preD)}</div>
    <p class="sub">${i18n("Камера с сервером записывает только в хранилища своего сервера или в сетевые хранилища домена. План пропустит камеры другого сервера. Камера без сервера подключается к серверу выбранного хранилища, поэтому изменение идёт через план. Консоль применяет всё через план. После этого можно нажать «Отменить».")} ${edgeAll?"":`${i18n("Репликация недоступна. Источник для репликации есть только у")} ${edgeN} ${i18n("из")} ${nodes.length}.`}</p>`);
}
function bulkVidHtml(nodes,st){
  if(st.models.length>1)return card("Видео",`<div class="nt">${i18n("Выбрано моделей")}: ${st.models.length}. ${i18n("Параметры видео доступны, если выбраны камеры одной модели.")}</div>
    <div class="bk-keep">${st.models.map(([k,c])=>`<button type="button" class="btn s" data-tip="${i18n("Выборка не изменится. Изменение получат только камеры этой модели")}" ${onEv("click",["bulkFiltPatch",{kind:"camera",model:k}])}>${i18n("Править только")} ${escHtml(k)} (${c})</button>`).join("")}</div>`);
  const resD=countBy(nodes,n=>n._f?.["Разрешение"]||"—"),fpsD=countBy(nodes,n=>n._f?.["к/с"]||"—");
  // Варианты — пересечение resOptions выборки; у кого списка нет, тому разрешение вводят руками
  const opts=nodes.every(n=>n.resOptions?.length)?nodes[0].resOptions.filter(o=>nodes.every(n=>n.resOptions.includes(o))):null;
  return card("Видео",`<div class="g">${opts?bkSelect("Разрешение","res",opts.map(o=>[o,o]),resD):bkInput("Разрешение","res","text",resD)}${bkInput("к/с","fps","number",fpsD)}</div>
    <p class="sub">${i18n("Одна модель")}: ${escHtml(st.models[0][0])}. ${i18n("Консоль проверяет значения по общей части допустимых диапазонов выбранных камер. Поток откроется снова, поэтому изменение идёт через план.")}</p>`);
}
function bulkDetHtml(nodes,st){
  const kinds=countBy(nodes.flatMap(n=>camDetectors(n).map(d=>d.kind||DET_TYPES[0])),k=>k);
  const have=`<p class="sub">${kinds.length?`${i18n("Есть детекторы")}: ${kinds.map(([k,c])=>`${escHtml(i18n(k))} ×${c}`).join(" · ")}`:i18n("У выбранных камер нет детекторов.")}</p>`;
  if(st.models.length>1)return card("Детекторы",`<div class="nt">${i18n("Выбрано моделей")}: ${st.models.length}. ${i18n("Консоль добавляет детекторы сразу всем камерам одной модели.")}</div>
    <div class="bk-keep">${st.models.map(([k,c])=>`<button type="button" class="btn s" data-tip="${i18n("Выборка не изменится. Изменение получат только камеры этой модели")}" ${onEv("click",["bulkFiltPatch",{kind:"camera",model:k}])}>${i18n("Править только")} ${escHtml(k)} (${c})</button>`).join("")}</div>${have}`);
  const kind=bulkDraft.addDet||"";
  const missing=kind?nodes.filter(n=>!camDetectors(n).some(d=>(d.kind||DET_TYPES[0])===kind)).length:0;
  return card("Детекторы",`<div class="g">${bkSelect("Добавить детектор всем","addDet",DET_TYPES.map(k=>[k,i18n(k)]),null,kind?`<div class="bk-hint">${i18n("нет у")} ${missing} ${i18n("из")} ${nodes.length} — ${i18n("добавится только им")}</div>`:"")}</div>${have}
    <p class="sub">${i18n("Зоны детекции нельзя задать для всех сразу. После добавления зону рисуют на каждой камере.")}</p>`);
}
// «Убрать» снимает объект из выборки, где бы в дереве он ни был отмечен:
// selToggle без места строки принимал камеру, отмеченную под сервером, за
// неотмеченную и отмечал её заново.
function bulkRemove(id){
  treeSel.delete(id);
  if(treeAnchor===id)treeAnchorSet(null);
  if(sel===id&&treeSel.size)selSet([...treeSel][0]);
  afterSelChange(null);
}
function bulkListCard(nodes){
  return listCard({
    key:"bulk:list",
    title:"Состав выборки",
    items:nodes,
    text:n=>[locName(n),n.ip,modelOf(n),serverNameOf(n)],
    row:n=>`<div class="it" ${onEv("click",["pick",`${n.id}`])}>${treeIconHtml(n)}<span>${escHtml(crumbTitle(n))}<small>${escHtml([serverNameOf(n),modelOf(n),n.ip].filter(Boolean).join(" · "))}</small></span>${bdg(n)}<button type="button" class="btn s" data-tip="${i18n("Убрать из выборки")}" ${onEv("click",onEv.stop,["bulkRemove",`${n.id}`])}>${i18n("Убрать")}</button></div>`,
    empty:"Выборка пуста",
    ph:"Имя, IP, модель, сервер…",
    unit:"объект|объекта|объектов"
  });
}
// Всё через план — и правка выборки, и правка одного объекта
function bulkFootHtml(){
  const ch=bulkChanges(),nodes=bulkFieldNodes();
  const n=ch.reduce((s,c)=>s+c.ops.length,0);
  if(!ch.length)return`<span class="sub bk-foot-text">${i18n("Ничего не изменено. Все поля имеют значение «— не менять —» или «— разные —»")}</span><span class="tfoot-gap"></span>
    <button type="button" class="btn s" disabled>${i18n("Сбросить")}</button><button type="button" class="btn s pri" disabled>${i18n("Показать план")}</button>`;
  const text=`${i18n("Изменится")}: ${ch.length} ${i18n(plural(ch.length,"параметр|параметра|параметров"))} · ${n} ${i18n(plural(n,"операция|операции|операций"))} ${i18n("у")} ${nodes.length} ${i18n(plural(nodes.length,"объекта|объектов|объектов"))}`;
  return`<span class="sub bk-foot-text">${text}</span><span class="tfoot-gap"></span>
    <button type="button" class="btn s" ${onEv("click",["bulkResetDraft"])}>${i18n("Сбросить")}</button>
    <button type="button" class="btn s pri" ${onEv("click",["bulkShowPlan"])}>${i18n("Показать план")} (${ch.length})</button>`;
}

// ── Изменения → операции ──────────────────────────────────────────────────
// Каждая операция знает объект, что делает, как откатывается и как упадёт.
// Отказы в макете детерминированы: сервер без связи не отвечает, лицензия не
// даёт включить, устройство без сигнала не принимает учётные данные и видео,
// репликация невозможна без встроенного хранилища.
function opFail(n,kind){
  const s=srv(n.id);
  if(s&&hasNoSignal(s))return{code:"srv",msg:`${i18n("сервер")} «${locName(s)}» ${i18n("не отвечает")}`};
  if(kind==="enable"&&n.licenseExceeded)return{code:"lic",msg:i18n("лицензия превышена, поэтому камера останется выключенной")};
  if((kind==="creds"||kind==="video")&&n.online===false)return{code:"dev",msg:i18n("устройство не отвечает. Проверить сеть и учётные данные"),transient:true};
  return null;
}
function mkOp(n,label,kind,run,skip,undo){return{n,label,kind,run,skip:skip||null,undo:undo||null}}
function bulkChanges(draft,nodesIn){
  const nodes=nodesIn||bulkFieldNodes(),d=draft||bulkDraft,out=[];
  const step=(key,label,ops,note)=>{if(ops.length)out.push({key,label,ops,note:note||""})};
  if(d.enabled){
    const want=d.enabled==="on";
    // C29: детектор, которому мешает семейство в системе или в том же выборе, не включается
    const fam=want?nodes.filter(n=>handOf(n,"det")&&n.enabled===false&&DET_AK_CLASH[n.analyticsKind]&&(detAkClash(n.analyticsKind,n.id).length||nodes.some(x=>x!==n&&DET_AK_CLASH[n.analyticsKind].includes(x.analyticsKind)&&detSrvOf(n)&&detSrvOf(x)===detSrvOf(n)))):[];
    bulkFamSkip=fam.length;
    const ops=nodes.filter(n=>bulkCanToggle(n)&&(n.enabled!==false)!==want&&!fam.includes(n)).map(n=>{const prev=n.enabled;return mkOp(n,want?"Включить":"Выключить",want?"enable":"disable",()=>{n.enabled=want},null,()=>{n.enabled=prev})});
    const lic=want?ops.filter(o=>o.n.licenseExceeded).length:0;
    const famNote=fam.length?`${i18n("Консоль не включит детекторы лиц")}: ${fam.length}. ${i18n("Детекторы лиц разных пакетов не работают вместе на одном сервере.")}`:"";
    step("enabled",want?"Включить":"Выключить",ops,[lic?`${i18n("лицензия")}: ${lic} ${i18n(plural(lic,"камера|камеры|камер"))} ${i18n("сверх лимита не включатся")}`:"",famNote].filter(Boolean).join(" · "));
  }
  if(d.user||d.pass)step("creds","Учётные данные",nodes.filter(canCreds).map(n=>Object.assign(mkOp(n,"Учётные данные","creds",()=>{if(d.user)n.user=d.user;if(d.pass)n.pass="•".repeat(8)}),
    // Пароль, скопированный с другой камеры, — только маска: клиент его не знает, на сервер уходит логин
    {api:{set:Object.assign({},d.user?{login:d.user}:{},d.pass&&!d.passCopied?{password:d.pass}:{})}})),i18n("устройство переподключится"));
  [...(d.folderAdd?[d.folderAdd]:[]),...(d.folderAddMany||[])].forEach(fid=>{
    const f=folderById(fid);
    if(f)step("folderAdd:"+fid,`В папку «${folderPathName(f.id)}»`,nodes.filter(n=>canFolder(n)&&!f.items.includes(n.id)).map(n=>mkOp(n,"В папку","folder",()=>folderAddDevice(f.id,n.id),null,()=>{f.items=f.items.filter(x=>x!==n.id)})));
  });
  if(d.folderRemove){
    const f=folderById(d.folderRemove);
    if(f)step("folderRemove",`Из папки «${folderPathName(f.id)}»`,nodes.filter(n=>f.items.includes(n.id)).map(n=>mkOp(n,"Из папки","folder",()=>{f.items=f.items.filter(x=>x!==n.id)},null,()=>folderAddDevice(f.id,n.id))));
  }
  // «Архив и показ» детекторов (0.13.0): шаг на поле, в операцию уходит свойство детектора
  Object.keys(d).filter(k=>k.startsWith("arc:")).forEach(key=>{
    const f=key.slice(4),want=d[key]==="on",l=DW_ARC_F.find(x=>x[0]===f)?.[1];if(!l)return;
    // Показ треков выключают — время жизни трека выключается тем же шагом, как в окне детектора
    const both=f==="showTracks"&&!want;
    const ops=nodes.filter(n=>handOf(n,"det")&&dwArcHas(n,f)&&(dwArcOf(n)[f]!==want||both&&dwArcOf(n).showTrackLifespan)).map(n=>{const had=Object.prototype.hasOwnProperty.call(n,f),prev=n[f],hadL=Object.prototype.hasOwnProperty.call(n,"showTrackLifespan"),prevL=n.showTrackLifespan;
      const set={[f]:want};if(both&&dwArcHas(n,"showTrackLifespan"))set.showTrackLifespan=false;
      return Object.assign(mkOp(n,`${i18n(l)}: ${i18n(want?"вкл":"выкл")}`,"param",()=>{Object.assign(n,set)},
        f==="showTrackLifespan"&&want&&!dwArcOf(n).showTracks&&d["arc:showTracks"]!=="on"?i18n("показ треков выключен"):null,()=>{if(had)n[f]=prev;else delete n[f];if("showTrackLifespan" in set){if(hadL)n.showTrackLifespan=prevL;else delete n.showTrackLifespan}}),{api:{set}})});
    step(key,`${i18n(l)}: ${i18n(want?"вкл":"выкл")}`,ops,f==="recordTracks"&&want?i18n("нагрузка на серверы растёт"):"");
  });
  // Параметры одного типа: шаг на поле, сразу с откатом.
  Object.keys(d).filter(k=>k.startsWith("p:")).forEach(key=>{
    const k=key.slice(2),v=d[key];
    const ops=nodes.map(n=>[n,typeParams(cpKind(n),n).find(x=>x[0]===k)]).filter(([n,p])=>p&&paramShow(n,k)!==String(v)).map(([n,p])=>{
      const had=Object.prototype.hasOwnProperty.call(n,k),prev=n[k];
      return mkOp(n,`${i18n(p[1])}: ${v}`,"param",()=>paramPut(n,k,v,p[2]),null,()=>{if(had)n[k]=prev;else delete n[k]});
    });
    const lab=(typeParams(bulkFilt.kind)||[]).find(x=>x[0]===k)?.[1]||k;
    step(key,`${i18n(lab)}: ${v}`,ops);
  });
  if(d.arch){
    const a=d.arch==="__none__"?null:arch.find(x=>x.id===d.arch);
    const ops=nodes.filter(n=>handCam(n)&&(n.arch||null)!==(a?a.id:null)).map(n=>mkOp(n,a?`Архив «${locName(a)}»`:"Снять архив","arch",()=>{
      pinCamServer(n);
      n.arch=a?a.id:null;
      if(!a)n.rec="none";else if(!n.rec||n.rec==="none")n.rec="always";
      bindArchServer(n);
    },archForeignReason(n,a)));
    const as=a?archServer(a):null,sk=ops.filter(o=>o.skip).length;
    const where=as?`${i18n("камеры без сервера получат сервер")} «${locName(as)}»`:i18n("запись будет идти в сетевое хранилище домена");
    const skNote=sk?`; ${sk} ${i18n(plural(sk,"камера|камеры|камер"))} ${i18n("другого сервера")} ${i18n(plural(sk,"будет пропущена|будут пропущены|будут пропущены"))}`:"";
    step("arch",a?`Архив «${locName(a)}»`:"Снять архив",ops,a?`${where}${skNote}${d.rec?"":`; ${i18n("у камер без записи режим будет «Всегда»")}`}`:i18n("запись этих камер остановится"));
  }
  if(d.rec){
    const ops=nodes.filter(n=>handCam(n)&&(n.rec||"none")!==d.rec).map(n=>{
      const prev={rec:n.rec,arch:n.arch,srvId:n.srvId,replicaFrom:n.replicaFrom,stream:n.stream};
      // Архив из поля «Архив» — только если он доступен камере; иначе первый доступный
      const want=d.arch&&d.arch!=="__none__"&&archChoicesFor(n).some(a=>a.id===d.arch)?d.arch:null;
      return mkOp(n,`Режим «${i18n(recordModeLabel(d.rec))}»`,"rec",()=>{
      n.rec=d.rec;if(d.rec!=="none"&&!n.arch){pinCamServer(n);n.arch=(want||archChoicesFor(n)[0]?.id)||null;bindArchServer(n)}
      camReplicaSync(n);
    },d.rec==="replica"&&!replicaSources(n,camArchs(n)[0]||{arch:n.arch}).length?i18n("нет источника: нет встроенного хранилища и другого архива"):(d.rec!=="none"&&!n.arch&&!want?i18n("архив не задан. Сначала привязать камеру к архиву"):null),()=>{Object.assign(n,prev);if(prev.replicaFrom===undefined)delete n.replicaFrom;if(prev.stream===undefined)delete n.stream})});
    const sk=ops.filter(o=>o.skip).length;
    step("rec",`Режим записи «${i18n(recordModeLabel(d.rec))}»`,ops,sk?`${sk} ${i18n(plural(sk,"камера|камеры|камер"))} ${i18n("будут пропущены")}`:"");
  }
  if(d.pre)step("pre",`Предзапись ${d.pre} с`,nodes.filter(n=>handCam(n)&&String(n.pre??5)!==String(d.pre)).map(n=>{const prev=n.pre;return mkOp(n,`Предзапись ${d.pre} с`,"rec",()=>{n.pre=Number(d.pre)},null,()=>{n.pre=prev})}));
  const vid=["res","fps"].filter(k=>d[k]);
  const sameModel=n=>!d.onlyModel||modelOf(n)===d.onlyModel;
  if(vid.length)step("video",`Видео: ${vid.map(k=>({res:"разрешение",fps:"к/с"})[k]).join(", ")}`,nodes.filter(n=>handCam(n)).map(n=>mkOp(n,"Параметры видео","video",()=>{vid.forEach(k=>n[k]=k==="fps"?Number(d[k]):d[k])},sameModel(n)?null:`${i18n("другая модель")}: ${modelOf(n)||"—"}`)),i18n("поток откроется снова, запись остановится на несколько секунд")+(d.onlyModel?`; ${i18n("только для модели")} ${d.onlyModel}`:""));
  [...(d.addDet?[d.addDet]:[]),...(d.addDetMany||[])].forEach(kind=>{
    step("addDet:"+kind,`Детектор «${i18n(kind)}»`,nodes.filter(n=>handCam(n)&&!camDetectors(n).some(x=>(x.kind||DET_TYPES[0])===kind)).map(n=>mkOp(n,`Детектор «${i18n(kind)}»`,"det",()=>{
      (n.devices||(n.devices=[])).push({id:"det"+Date.now()+Math.random().toString(36).slice(2,6),type:"det",name:i18n(kind),kind,sens:"12",online:true,devices:[]});hwIdxDrop();
    },sameModel(n)?null:`${i18n("другая модель")}: ${modelOf(n)||"—"}`)),i18n("зону детекции задают на каждой камере отдельно")+(d.onlyModel?`; ${i18n("только для модели")} ${d.onlyModel}`:""));
  });
  // Копия детекторов камеры: что получит каждая камера, посчитал dacCamPlan (js/det-actions.js). Пропущенные настройки —
  // отдельный шаг без операций: план и отчёт называют причину
  (d.copyDets||[]).forEach((x,i)=>{
    const label=`${i18n("Детектор")} «${x.name}» (${x.label})`,cams=nodes.filter(handCam),at=n=>x.per[n.id]||{skip:[],refuse:i18n("камеру добавили в выбор после плана. Открыть «Применить к другим…» ещё раз")};
    const who=(list,f)=>list.slice(0,3).map(n=>`«${locName(n)}» — ${f(n)}`).join("; ")+(list.length>3?`; ${i18n("и ещё")} ${list.length-3}`:"");
    const also=cams.filter(n=>!at(n).refuse&&at(n).also?.length),off=cams.filter(n=>at(n).refuse),cut=cams.filter(n=>!at(n).refuse&&at(n).skip.length);
    step("copyDet:"+i,label,cams.map(n=>Object.assign(mkOp(n,label,"det",()=>{},at(n).refuse||null),{api:{create:at(n).create}})),
      [x.set.length?`${i18n("Перейдут настройки")}: ${x.set.join("; ")}`:i18n("Настройки — по умолчанию, как у источника"),i18n("Зоны и размеры на кадре задают на каждой камере отдельно"),
        also.length?`${i18n("Детектор этого вида с другим именем уже есть, появится ещё один")}: ${who(also,n=>at(n).also.join(", "))}`:"",
        off.length?`${i18n("Пропущено")}: ${who(off,n=>at(n).refuse)}`:""].filter(Boolean).join(". "));
    step("copyDetCut:"+i,`${i18n("Не перейдут настройки детектора")} «${x.name}»`,cut.map(n=>mkOp(n,label,"det",null,at(n).skip.join("; "))),who(cut,n=>at(n).skip.join("; ")));
  });
  // Надписи на кадре: копия надписей камеры-образца заменяет надписи получателя (свойство overlayTexts, шаг patch)
  if(d.osdCopy){
    const k=d.osdCopy.length;
    step("osd",k?`${i18n("Надписи на кадре")}: ${k}`:i18n("Убрать надписи на кадре"),nodes.filter(n=>{const o=cardOp(n,"osd");return!!o&&o.canGet(n)&&JSON.stringify(d.osdCopy.slice(0,o.max(n)))!==JSON.stringify(o.server(n))}).map(n=>{
      const o=cardOp(n,"osd"),list=o.norm(d.osdCopy.slice(0,o.max(n)),n).map(o.wire);
      return Object.assign(mkOp(n,i18n("Надписи на кадре"),"param",()=>{}),{api:{set:{overlayTexts:list}}})}),
      i18n("прежние надписи камеры заменятся"));
  }
  if(d.rename){
    step("rename",`Имена по шаблону`,bulkScopeNodes().filter(bulkCanRename).map(n=>mkOp(n,"Переименование","rename",()=>{n.name=bulkName(n,d.rename)})));
  }
  // Значения плана ассистента по объектам: шаг на значение, каждому объекту своё. Поле, заданное человеком, их заменило
  if(!nodesIn&&d.plan)Object.entries(d.plan).forEach(([key,per])=>{
    if(d[key]!=null)return;
    const by=new Map();
    nodes.forEach(n=>{if(Object.prototype.hasOwnProperty.call(per,n.id)){const v=per[n.id];if(!by.has(v))by.set(v,[]);by.get(v).push(n)}});
    by.forEach((list,v)=>out.push(...bulkChanges({[key]:v},list)));
  });
  return out;
}
function bulkName(n,tpl){
  const type=LB[n.type]||"Устройство",vendor=n.vendor||"",model=n.model||"",ip=n.ip||"";
  switch(tpl){
    case"default":return type;
    case"vendor-model":return[vendor,model].filter(Boolean).join(" ")||type;
    case"type-model":return[type,model].filter(Boolean).join(" ");
    case"type-ip":return ip?`${type} (${ip})`:type;
    case"model-ip":return model&&ip?`${model} (${ip})`:model||ip;
    case"type-model-ip":return[type,model].filter(Boolean).join(" ")+(ip?` (${ip})`:"");
    case"vendor-model-ip":return[vendor,model].filter(Boolean).join(" ")+(ip?` (${ip})`:"");
    default:return n.name;
  }
}
// Кнопки шапки не трогают черновик полей: у них свой одношаговый план.
// Кнопки шапки — тоже через план: тот же шаг, что дало бы поле, но без
// черновика полей.
let bulkPlanCh=null;
function bulkPlanRun(){bulkRun(bulkPlanCh,{undo:true})}
function bulkPlanOf(ch){bulkPlanCh=ch;bulkShowPlan(ch,null,"closeBulkModal();bulkPlanRun()")}
let bulkFamSkip=0;
function bulkFamSkipSet(v){return bulkFamSkip=v}
function bulkQuick(v){
  bulkFamSkip=0;
  const ch=bulkChanges({enabled:v});
  if(!ch.length){toast(v==="on"&&bulkFamSkip?"Консоль не включит выбранные детекторы лиц. Детекторы лиц разных пакетов не работают вместе на одном сервере.":v==="on"?"Все выбранные уже включены":"Все выбранные уже выключены");return}
  bulkPlanOf(ch);
}
function bulkQuickFolder(fid){
  closeTreeCtx();
  const ch=bulkChanges({folderAdd:fid});
  if(!ch.length){toast("Все выбранные объекты уже в этой папке");return}
  bulkPlanOf(ch);
}
function bulkFolderMenu(e){
  e.stopPropagation();
  const menu=document.getElementById("tctx");if(!menu)return;
  const items=[];
  domains.forEach(d=>{
    const list=flatFolders().filter(f=>folderDomain(f.id)===d.id);
    if(!list.length)return;
    items.push(`<div class="tctx-head">${escHtml(locName(d))}</div>`);
    list.forEach(f=>items.push(tctxItem(escHtml(folderPathName(f.id)),`bulkQuickFolder('${f.id}')`)));
  });
  bulkOpenMenuAt(e.currentTarget,items.join(""));
}
function bulkGoTab(t,focusId){
  tabSet(t);gear();
  requestAnimationFrame(()=>{const el=focusId?document.getElementById(focusId):document.querySelector("#main .sc select,#main .sc input");el?.focus()});
}
function bulkOpenMenuAt(btn,html){
  const menu=document.getElementById("tctx");if(!menu)return;
  menu.innerHTML=html;
  menu.classList.add("open");
  const r=btn.getBoundingClientRect();
  menu.style.left="0px";menu.style.top="0px";
  const mw=menu.offsetWidth,mh=menu.offsetHeight;
  menu.style.left=Math.max(8,Math.min(Math.round(r.left),innerWidth-mw-8))+"px";
  menu.style.top=Math.round(r.bottom+4+mh>innerHeight-8?Math.max(8,r.top-mh-4):r.bottom+4)+"px";
}
// Меню в два раздела: правка — тем, что выбрано в «Применить к», действия над
// выборкой — всем отмеченным. Число в каждом пункте — кому достанется.
function bulkMenu(e){
  e.stopPropagation();
  const n=bulkSelNodes().length,sc=bulkScopeNodes(),on=bulkFiltOn(),of=k=>on?` (${k} ${i18n("из")} ${n})`:` (${k})`;
  const cr=sc.filter(canCreds).length,rn=sc.filter(bulkCanRename).length;
  const ex=sc.filter(n=>handOf(n,"server")&&!isUnallocated(n.id)&&domainOf(n.id)).length,cams=bulkSoloCams(sc.filter(bulkSolo)).length;
  bulkOpenMenuAt(e.currentTarget,[
    `<div class="tctx-head">${on?`${i18n("Применить к")}: ${escHtml(bulkFiltLabel())}`:i18n("Применить ко всем отмеченным")}</div>`,
    ...(cr?[tctxItem(`${i18n("Учётные данные…")}${of(cr)}`,`closeTreeCtx();bulkGoTab('gen','bkUser')`)]:[]),
    ...(rn?[tctxItem(`${i18n("Переименовать по шаблону…")}${of(rn)}`,`closeTreeCtx();bulkRenameDialog()`)]:[]),
    ...(ex?[tctxItem(`${i18n("Исключить из домена")}${of(ex)}`,`bulkExcludeServers()`)]:[]),
    ...domains.filter(()=>bulkUnallocServers(sc).length).map(d=>{const why=srvLicWhy(d.id,bulkUnallocServers(sc));return tctxItem(`${i18n("Добавить в домен")} «${escHtml(locName(d))}»${of(bulkUnallocServers(sc).length)}`,`bulkAddToDomain('${d.id}')`,null,d.online===false||!!why,"",why)}),
    ...(cams?[tctxItem(`${i18n("Отметить их камеры")} (${cams})`,`closeTreeCtx();bulkMarkSoloCams()`,`<span class="tctx-ic">${SEL_IC}</span>`)]:[]),
    ...(on?[tctxItem(`${i18n("Оставить в выборке только их")} (${sc.length})`,`bulkKeepScope()`)]:[]),
    tctxSep(),
    `<div class="tctx-head">${i18n("Вся выборка")} (${n})</div>`,
    tctxItem(`${i18n("В избранное")} (${n})`,`closeTreeCtx();favSelected()`,tctxStarIcon()),
    tctxItem(`${i18n("Экспорт выборки в CSV")} (${n})`,`closeTreeCtx();bulkExportCsv()`),
    tctxItem(i18n("Снять выделение"),`closeTreeCtx();clearTreeSel()`),
    tctxSep(),
    tctxItem(`${i18n("Удалить")}… (${n})`,`closeTreeCtx();deleteSelected()`)
  ].join(""));
}
function bulkExportCsv(){
  const rows=[["Имя","Короткое имя","Тип","IP","Производитель","Модель","Сервер","Архив","Режим записи","Включено"]];
  bulkSelNodes().forEach(n=>{const a=arch.find(x=>x.id===n.arch);rows.push([locName(n),n.short??"",LB[n.type]||n.type,n.ip||"",n.vendor||"",n.model||"",serverNameOf(n),a?locName(a):"",recordModeLabel(n.rec||"none"),n.enabled!==false?"да":"нет"])});
  const csv=rows.map(r=>r.map(v=>`"${String(v).replace(/"/g,'""')}"`).join(";")).join("\n");
  downloadText(`vyborka-${rows.length-1}.csv`,"﻿"+csv,"text/csv");
  toast(`CSV: ${rows.length-1} ${plural(rows.length-1,"строка|строки|строк")}`);
}
function downloadText(name,text,mime){
  try{
    const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([text],{type:mime||"text/plain"}));a.download=name;document.body.appendChild(a);a.click();a.remove();
  }catch(e){toast("Не удалось сохранить файл")}
}
function bkPreviewSet(v){document.getElementById("bkPrev").innerHTML=_bkPreview(v)}
function bulkRenameToPlan(){bulkSet("rename",document.getElementById("bkTpl").value);closeBulkModal();bulkShowPlan()}
function bulkRenameDialog(){
  closeTreeCtx();
  const nodes=bulkScopeNodes().filter(bulkCanRename);
  if(!nodes.length){toast("Домены, папки и тома нельзя переименовать по шаблону");return}
  const opts=BULK_NAME_TEMPLATES.filter(([v])=>v).map(([v,l])=>`<option value="${v}">${escHtml(l)}</option>`).join("");
  const preview=tpl=>nodes.slice(0,3).map(n=>`<li>${escHtml(locName(n))} → <b>${escHtml(bulkName(n,tpl))}</b></li>`).join("");
  window._bkPreview=preview;
  openBulkModal(i18n("Переименовать по шаблону"),`<div class="g" style="grid-template-columns:1fr"><div><label>${i18n("Шаблон имени")}</label><select id="bkTpl" ${onEv("change",["bkPreviewSet",onEv.value])}>${opts}</select></div></div>
    ${bulkFiltOn()?`<div class="nt" style="margin-top:10px">${i18n("Переименуются")} ${nodes.length} — «${escHtml(bulkFiltLabel())}»; ${i18n("остальные")} ${bulkSelNodes().length-nodes.length} ${i18n("отмеченных не меняются.")}</div>`:""}
    <p class="sub" style="margin-top:10px">${i18n("Как будут называться первые три")}:</p><ul class="bk-prev" id="bkPrev">${preview("default")}</ul>
    <p class="sub">${i18n("Консоль не изменит короткие имена. Консоль добавит новые имена в план вместе с другими изменениями черновика.")}</p>`,
    `<button type="button" class="btn" ${onEv("click",["closeBulkModal"])}>${i18n("Отменить")}</button><button type="button" class="btn pri" ${onEv("click",["bulkRenameToPlan"])}>${i18n("В план")}</button>`);
}

// ── План → очередь → отчёт ────────────────────────────────────────────────
function openBulkModal(title,body,foot,cls){
  const m=document.getElementById("bmodal");if(!m)return;
  document.getElementById("bmTitle").innerHTML=title;
  document.getElementById("bmBody").innerHTML=body;
  document.getElementById("bmFoot").innerHTML=foot||"";
  const box=m.querySelector(".bbox");
  box.className="cbox bbox"+(cls?" "+cls:"");
  // Размер, который задал мастер, другим окнам не нужен
  if(!box.classList.contains("dc-box"))box.style.width=box.style.height="";
  m.classList.add("open");
}
function closeBulkModal(){
  const m=document.getElementById("bmodal");if(!m)return;
  // Окно поверх мастера (выбор устройства, состав) возвращает к мастеру
  if(dc&&!dc.min&&m.classList.contains("open")&&!m.querySelector(".dc-box")){renderDetCreate();return}
  m.classList.remove("open");
}
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({bkPreviewSet,bulkAddToDomain,bulkAddToDomainMenu,bulkExcludeServers,bulkExportCsv,bulkFiltClear,bulkFiltPatch,
  bulkFolderMenu,bulkGoTab,bulkKeepScope,bulkMarkSoloCams,bulkMenu,bulkPlanRun,bulkQuick,bulkQuickFolder,bulkRemove,
  bulkRenameDialog,bulkRenameToPlan,bulkResetDraft,bulkSet,closeBulkModal});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {BULK_NAME_TEMPLATES,CHEV_BTN,i18n,ic,LB,locName,onEv,onReg,open,searchMatchCache,sel,selSet,selWhere,tab,
  tabSet,treeAnchor,treeAnchorSet,treeMatchCache,treeSel} from "./boot.js";
import {can,canDeleteNode,cardOp,DET_AK_CLASH,detAkClash,detSrvOf,domains,handCam,handOf,inFolders,
  typeIn} from "./data-kinds.js";
import {hwApplyServer,hwFullAll,problemText} from "./schema-forms.js";
import {arch,archServer,bindArchServer,camArchs,devicePool,flatFolders,folderAddDevice,folderById,folderDomain,
  folderPathName,foldersOfDevice,pinCamServer,srvLicWhy} from "./system-model.js";
import {askFingerprints,DET_TYPES,domainOf,excludeLossHtml,hwIdxDrop,ipsrvOwnerNode,isUnallocated,resetUnallocDisplay,
  serversAssign,sessionClosedByExclude,srv,unallocDomainOf,unallocId,withFind} from "./automation-server.js";
import {domainById} from "./drafts.js";
import {bulkCanToggle,hasNoSignal} from "./net-poll.js";
import {askConfirm,closeTreeCtx,crumbTitle,escHtml,mainHd,toast} from "./nav-toasts.js";
import {domainLabel} from "./tree.js";
import {treeIconHtml} from "./tree-rows.js";
import {expandTo} from "./tree-nav.js";
import {renameWhy,tctxItem,tctxSep,tctxStarIcon} from "./tree-menu.js";
import {bdg,card,fullCardBtn} from "./export-template.js";
import {gear} from "./card-tabs.js";
import {plural} from "./pager.js";
import {listCard} from "./tables.js";
import {camDetectors,kindLabel} from "./folders.js";
import {DW_ARC_F,DW_ARC_K,dwArcHas,dwArcOf,dwKindOf} from "./detectors.js";
import {dc,renderDetCreate} from "./detector-wizard.js";
import {accFlash,ME_SERVER} from "./access-roles.js";
import {recModes} from "./found-filter.js";
import {archChoicesFor,archForeignReason,camReplicaSync,recordModeLabel,replicaSources} from "./storage.js";
import {paint} from "./paint.js";
import {afterSelChange,bulkLastTabSet,bulkSelKey,bulkSelNodes,SEL_IC,selDescendants} from "./shell.js";
import {bulkRun,bulkShowPlan} from "./assistant.js";
import {cpVal,devParams,toastAction} from "./queue.js";
export {bkHint,bkInput,bkNone,bkPlanHint,bkPlanOne,bkPlanVals,bkPreviewSet,bkSelect,bkSetCls,BULK_DIMS,BULK_SOLO,
  BULK_SOLO_WHY,BULK_TABS_ANY,BULK_TABS_CAM,BULK_UNITS,bulkAddToDomain,bulkAddToDomainMenu,bulkArcBusy,bulkArcHtml,
  bulkCanRename,bulkCardHtml,bulkChanges,bulkDetHtml,bulkDraft,bulkDraftSet,bulkExcludeServers,bulkExcludeServersRun,
  bulkExportCsv,bulkFamSkip,bulkFamSkipSet,bulkFieldNodes,bulkFilt,bulkFiltClear,bulkFiltLabel,bulkFiltOn,
  bulkFiltPatch,bulkFiltSet,bulkFolderMenu,bulkFootHtml,bulkGenHtml,bulkGoTab,bulkKeepScope,bulkKinds,bulkListCard,
  bulkMarkSoloCams,bulkMatch,bulkMenu,bulkName,bulkOpenMenuAt,bulkParamsHtml,bulkPlanCh,bulkPlanOf,bulkPlanRun,
  bulkQuick,bulkQuickFolder,bulkRecHtml,bulkRemove,bulkRenameDialog,bulkRenameToPlan,bulkResetDraft,bulkScopeFlip,
  bulkScopeHtml,bulkScopeNodes,bulkScopeSel,bulkScopeSnap,bulkSet,bulkSolo,bulkSoloCams,bulkSoloHtml,
  bulkSoloKindsText,bulkStats,bulkTabFix,bulkTabs,bulkUnallocServers,bulkVidHtml,canCreds,canFolder,closeBulkModal,
  countBy,cpKind,CREDS_TYPES,downloadText,KIND_PLURAL,mkOp,modelOf,openBulkModal,opFail,paramPut,paramShow,
  serverNameOf,typeParams};
// ── Нужны при загрузке этого файла: перенесены при разрезе 2026-12-05. Ниже код не добавлять ──
// Динамик сервера — служба, динамик камеры — её начинка: это разные устройства.
function cpKind(n){return handOf(n,"spk")&&n.server?"spk:srv":n.type}
