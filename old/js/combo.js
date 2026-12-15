// ── Поле с автокомплитом ─────────────────────────────────────────────────────
// Длинный список — папки, архивы, производители, модели: вводят часть имени, выбирают из общего всплывающего
// списка. Он поверх окна, поэтому не обрезается краем ящика. Значение уходит вызовом on с дописанным в конец значением.
// free — можно оставить своё значение (производитель, модель); иначе выбор только из списка, ввод — лишь поиск.
const COMBO_MAX=100;
let combo=null;
function comboArchNote(a){
  const owner=a.server?find(a.server)?.n:domains.find(d=>d.id===archDomainId(a));
  return[archKindLabel(a),owner?locName(owner):""].filter(Boolean).join(" · ");
}
// Варианты считаются при открытии: в разметке карточки нужна только подпись значения
function comboOptions(spec){
  const c=spec.ctx||{};
  let list=[];
  if(spec.src==="folder"){
    const many=!c.did&&domains.length>1;
    list=domains.filter(d=>!c.did||d.id===c.did).flatMap(d=>flatFolders().filter(f=>folderDomain(f.id)===d.id).map(f=>({v:f.id,l:folderPathName(f.id),g:many?locName(d):""})));
  }else if(spec.src==="arch"){
    const all=c.pairs?[...new Map(c.pairs.flatMap(([s,d])=>planAllowedArchives(s,d)).map(a=>[a.id,a])).values()]:c.sid?planAllowedArchives(c.sid,c.did):c.lan?lanTargets(find(c.lan)?.n):wizArchList();
    list=(all||[]).map(a=>({v:a.id,l:locName(a),sub:comboArchNote(a)}));
  }else if(spec.src==="vendor")list=catalogVendors(c.kind).sort((a,b)=>a.localeCompare(b)).map(v=>({v,l:v}));
  else if(spec.src==="model")list=catalogModels(c.kind,c.vendor).map(v=>({v,l:v}));
  else if(spec.src==="port")list=(c.examples||[]).map(v=>({v,l:v}));   // порт пульта: варианты — port.examples вида
  else if(spec.src==="lstent"){const u=lstById(c.listId);list=u&&!lstEntPath()?lstComboRows(u,u.properties?.entries):[]}
  return[...(spec.head||[]).map(([v,l])=>({v,l})),...list];
}
function comboLabel(spec,value){
  const head=(spec.head||[]).find(x=>x[0]===(value??""));
  if(head)return head[1];
  if(!value)return"";
  if(spec.src==="folder")return folderById(value)?folderPathName(value):"";
  if(spec.src==="arch"){const a=archById(value);return a?locName(a):""}
  if(spec.src==="lstent"){
    const u=lstById(spec.ctx?.listId);
    if(!u&&!lstStore.done)return"…";
    const e=u&&(lstEntPath()?lstEntOne(u.uid,value):(u.properties?.entries||[]).find(x=>x.id===value));
    if(e===undefined&&u)return"…";
    if(e==="fail")return i18n("Консоль не прочитала запись");
    return e?(u.kind==="platelist"?e.plate||e.id:e.name||e.id):i18n("Запись удалена из списка");
  }
  return String(value);
}
function comboHtml(o){
  const spec={src:o.src,on:o.on,...(o.ctx?{ctx:o.ctx}:{}),...(o.head?{head:o.head}:{}),...(o.free?{free:true}:{})};
  const text=comboLabel(spec,o.value);
  return`<span class="combo"><input class="${o.inline===false?"":"dev-inline-input"}" role="combobox" aria-autocomplete="list" aria-haspopup="listbox" aria-expanded="false" autocomplete="off" spellcheck="false"
    value="${escHtml(text)}" data-tip="${escHtml(text)}" placeholder="${escHtml(o.ph||i18n("Начните вводить…"))}" data-combo="${escHtml(JSON.stringify(spec))}" data-cv="${escHtml(o.value??"")}" data-ck="${escHtml(o.on.join("|"))}"
    ${o.pf?`data-pf="${o.pf}"`:""} ${o.aria?`aria-label="${o.aria}"`:""} ${o.lock?"disabled":""} ${onEv("click",onEv.stop,["comboClick",onEv.el])} ${onEv("input",["comboInput",onEv.el])} ${onEv("keydown",["comboKey",onEv.event])} ${onEv("blur",["comboBlur",onEv.el])}><span class="combo-chev" aria-hidden="true">${CHEV_BTN}</span></span>`;
}
function comboFolderHtml(value,on,o={}){return comboHtml({src:"folder",value,on,...o})}
function comboGroupHtml(value,on,{defFolder,...o}={}){
  const fid=defFolder!==undefined?defFolder:wizd?.noFolder?null:wizd?.folder,def=fid&&folderById(fid);
  const ctx=wizd?.mode==="device-add"&&wizd.domain?{did:wizd.domain}:undefined;
  return comboFolderHtml(value,on,{head:[["",def?`${i18n("По умолчанию")} — ${folderPathName(def.id)}`:i18n(wizd?.mode==="device-add"?"Без папки":"Папка мастера")]],ctx,...o});
}
function comboArchHtml(value,on,o={}){return comboHtml({src:"arch",value,on,head:[["",i18n("Не задано")]],...o})}
function comboVendorHtml(value,on,o={}){return comboHtml({src:"vendor",value,on,free:true,...o,ctx:{kind:o.kind||"camera"}})}
function comboModelHtml(vendor,value,on,o={}){return comboHtml({src:"model",value,on,free:true,...o,ctx:{vendor,kind:o.kind||"camera"}})}
function comboPop(){
  let p=document.getElementById("comboPop");
  if(!p){
    p=document.createElement("div");p.id="comboPop";p.className="combo-pop";p.setAttribute("role","listbox");
    p.setAttribute("data-on-mousedown",JSON.stringify([[".prevent"]]));   // список не забирает фокус у поля
    document.body.appendChild(p);
  }
  return p;
}
function comboPlace(){
  if(!combo)return;
  const p=comboPop(),r=combo.inp.getBoundingClientRect(),w=Math.max(r.width,280);
  p.style.width=w+"px";
  p.style.left=Math.max(8,Math.min(r.left,innerWidth-w-8))+"px";
  const below=innerHeight-r.bottom-12,above=r.top-12,h=Math.min(p.scrollHeight,300),up=h>below&&above>below;
  const max=Math.min(300,Math.max(120,up?above:below));
  p.style.maxHeight=max+"px";
  p.style.top=(up?Math.max(8,r.top-Math.min(h,max)-4):r.bottom+4)+"px";
}
function comboRender(){
  const c=combo;if(!c)return;
  const q=normText(c.q).trim(),words=q.split(/\s+/).filter(Boolean);
  let list=c.all;
  // Записи списка ищет сервер; пока ответа нет, прежние строки сужает сама страница — без пустого списка между нажатиями
  if(words.length&&!(c.srv&&!c.wait)){
    list=list.filter(o=>{const hay=normText(`${o.l} ${o.g||""} ${o.sub||""} ${o.k||""}`);return words.every(w=>hay.includes(w))});
    const rank=o=>{const l=normText(o.l);return l===q?0:l.startsWith(words[0])?1:2};
    list=[...list].sort((a,b)=>rank(a)-rank(b));
  }
  c.list=list;
  // Enter берёт подсвеченное: производителя выбирают по части имени, а модель может быть своя — её подменять нельзя
  if(c.typed){c.typed=false;c.idx=!q||(c.spec.src==="model"&&normText(list[0]?.l)!==q)?-1:0}
  if(c.idx>=list.length)c.idx=list.length-1;
  let g="";
  // С сервера пришли COMBO_MAX записей; пункт «любая» сверху в это число не входит
  const cap=COMBO_MAX+(c.srv&&!q?(c.spec.head||[]).length:0);
  const rows=list.slice(0,cap).map((o,i)=>{
    const head=!words.length&&o.g&&o.g!==g?`<div class="combo-g">${escHtml(o.g)}</div>`:"";
    if(o.g)g=o.g;
    return`${head}<div id="comboO${i}" role="option" aria-selected="${i===c.idx}" class="combo-opt ${i===c.idx?"on":""} ${o.v===c.cv?"cur":""}" ${onEv("click",onEv.stop,["comboPick",i])}>${hlText(o.l,c.q)}${o.sub?`<span class="combo-sub">${hlText(o.sub,c.q)}</span>`:""}</div>`;
  }).join("");
  const none=list.length?"":c.srv&&c.wait?`<div class="combo-note">${i18n("Консоль читает записи…")}</div>`:c.srv&&c.err?`<div class="combo-note">${i18n("Консоль не прочитала записи")}</div>`:`<div class="combo-note">${i18n(c.spec.free&&q?"Этого нет в списке. Консоль сохранит введённое значение":c.spec.src==="arch"&&!q?"Архивы не созданы":"Ничего не найдено")}</div>`;
  // Сервер отдал первые COMBO_MAX записей и итог: «из N» — записей списка, без пунктов «любая»
  const tot=c.srv?c.total||0:list.length;
  const more=tot>COMBO_MAX?`<div class="combo-note">${i18n("Показаны первые")} ${COMBO_MAX} ${i18n("из")} ${tot}: ${i18n("уточните запрос")}</div>`:"";
  const p=comboPop();
  p.innerHTML=rows+none+more;
  p.style.display="block";
  c.inp.setAttribute("aria-activedescendant",c.idx>=0?`comboO${c.idx}`:"");
  comboPlace();
}
function comboOpen(el){
  if(el.disabled)return;
  if(combo&&combo.inp===el)return;
  comboClose();
  const spec=JSON.parse(el.dataset.combo),cv=el.dataset.cv||"";
  let all=comboOptions(spec),idx=all.findIndex(o=>o.v===cv);
  // Текущее значение дальше показанных строк — ставим первым, иначе его не видно и стрелки начинают с пустоты
  if(idx>=COMBO_MAX){all=[all[idx],...all.slice(0,idx),...all.slice(idx+1)];idx=0}
  combo={inp:el,spec,all,cv,q:"",idx,list:all};
  el.setAttribute("aria-expanded","true");el.setAttribute("aria-controls","comboPop");
  if(spec.src==="lstent"&&lstEntPath())lstComboFetch(combo);
  comboRender();
  document.getElementById(`comboO${combo.idx}`)?.scrollIntoView({block:"nearest"});
  // Окно могли перерисовать, пока список открыт (поиск в сети шлёт события): находим поле заново и продолжаем
  combo.mo=new MutationObserver(comboRebind);
  combo.mo.observe(document.body,{childList:true,subtree:true});
  addEventListener("scroll",comboOnScroll,true);addEventListener("resize",comboPlace);
}
function comboClose(){
  if(!combo)return;
  const c=combo;combo=null;
  c.mo?.disconnect();
  removeEventListener("scroll",comboOnScroll,true);removeEventListener("resize",comboPlace);
  c.inp.setAttribute("aria-expanded","false");c.inp.removeAttribute("aria-activedescendant");
  const p=document.getElementById("comboPop");if(p){p.style.display="none";p.innerHTML=""}
}
function comboOnScroll(e){if(e.target?.id!=="comboPop")comboPlace()}
function comboFind(ck){return[...document.querySelectorAll("input[data-ck]")].find(x=>x.dataset.ck===ck)||null}
function comboRebind(){
  if(!combo||combo.inp.isConnected)return;
  const c=combo,el=comboFind(c.inp.dataset.ck);
  if(!el||el.disabled){comboClose();return}
  el.value=c.inp.value;c.inp=el;
  el.setAttribute("aria-expanded","true");el.setAttribute("aria-controls","comboPop");
  el.focus();
  comboPlace();
}
function comboClick(el){const was=combo&&combo.inp===el;comboOpen(el);if(!was)el.select()}
function comboInput(el){
  comboOpen(el);if(!combo)return;
  combo.q=el.value;combo.typed=true;
  if(combo.spec.src==="lstent"&&lstEntPath())lstComboFetch(combo);
  comboRender();
}
function comboMove(d){
  const c=combo,n=Math.min(c.list.length,COMBO_MAX);if(!n)return;
  c.idx=c.idx<0&&d<0?n-1:(c.idx+d+n)%n;
  comboRender();
  document.getElementById(`comboO${c.idx}`)?.scrollIntoView({block:"nearest"});
}
function comboCommit(el,spec,v){
  const text=comboLabel(spec,v);
  el.value=text;el.dataset.tip=text;el.dataset.cv=v;
  const[fn,...args]=spec.on;
  onFn(fn)(...args,v);
}
function comboPick(i){
  const c=combo,o=c&&c.list[i];if(!o)return;
  const el=c.inp,ck=el.dataset.ck;
  comboClose();
  if(o.v===c.cv)el.value=comboLabel(c.spec,c.cv);else comboCommit(el,c.spec,o.v);
  (el.isConnected?el:comboFind(ck))?.focus();
}
// Что осталось в поле, когда из него ушли: своё значение — у free, иначе прежний выбор
function comboSettle(c){
  const el=c.inp,text=el.value.trim();
  if(!c.spec.free||text===comboLabel(c.spec,c.cv)){el.value=comboLabel(c.spec,c.cv);return}
  // Совпало с вариантом с точностью до регистра — берём вариант: так rtsp станет RTSP
  const same=c.all.find(o=>normText(o.l)===normText(text));
  comboCommit(el,c.spec,same?same.v:text);
}
function comboKey(e){
  const el=e.currentTarget,on=combo&&combo.inp===el;
  if(e.key==="ArrowDown"||e.key==="ArrowUp"){
    e.preventDefault();
    if(on)comboMove(e.key==="ArrowDown"?1:-1);else comboOpen(el);
    return;
  }
  if(e.key==="Enter"&&on){
    e.preventDefault();e.stopPropagation();
    if(combo.idx>=0){comboPick(combo.idx);return}
    const c=combo;comboClose();comboSettle(c);
    return;
  }
  if(e.key==="Escape"&&on){
    e.stopPropagation();
    el.value=comboLabel(combo.spec,combo.cv);
    comboClose();
    return;
  }
  // Первая буква заменяет значение и открывает список
  if(!on&&e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey){el.select();comboOpen(el)}
}
function comboBlur(el){
  const c=combo;if(!c||c.inp!==el)return;
  // Отложено: фокус мог уйти из-за перерисовки окна, тогда поле заново найдёт comboRebind
  Promise.resolve().then(()=>{
    if(combo!==c||c.inp!==el||!el.isConnected||document.activeElement===el)return;
    comboClose();
    comboSettle(c);
  });
}
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({comboBlur,comboClick,comboInput,comboKey,comboPick,comboPop});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {CHEV_BTN,i18n,locName,onEv,onFn,onReg} from "./boot.js";
import {domains} from "./data-kinds.js";
import {archById,archDomainId,archKindLabel,flatFolders,folderById,folderDomain,
  folderPathName} from "./system-model.js";
import {find} from "./automation-server.js";
import {escHtml,hlText,normText} from "./nav-toasts.js";
import {lanTargets} from "./tables.js";
import {lstById,lstComboFetch,lstComboRows,lstEntOne,lstEntPath,lstStore} from "./detectors.js";
import {wizd} from "./journal.js";
import {wizArchList} from "./found-filter.js";
import {catalogModels,catalogVendors} from "./device-add.js";
import {planAllowedArchives} from "./device-plan.js";
export {combo,COMBO_MAX,comboArchHtml,comboArchNote,comboBlur,comboClick,comboClose,comboCommit,comboFind,
  comboFolderHtml,comboGroupHtml,comboHtml,comboInput,comboKey,comboLabel,comboModelHtml,comboMove,comboOnScroll,
  comboOpen,comboOptions,comboPick,comboPlace,comboPop,comboRebind,comboRender,comboSettle,comboVendorHtml};
