// ── Постраничный показ ─────────────────────────────────────────────────────
// Список на сотни строк одинаково тяжёл и для глаза, и для отрисовки. Размер
// страницы общий на всё окно — его подбирают один раз под свой экран. Номер
// страницы свой у каждого списка и помнится по объекту: вернувшись к серверу,
// попадаешь туда же, откуда ушёл.
const PAGE_SIZES=[10,25,50,100,200];
let pageSize=(()=>{try{const v=parseInt(localStorage.getItem("cfg.pageSize"),10);return PAGE_SIZES.includes(v)?v:10}catch(e){return 10}})();
const pageNo={};
function pageLast(total){return Math.max(1,Math.ceil(total/pageSize))}
function pageCur(key,total){return Math.min(Math.max(1,pageNo[key]||1),pageLast(total))}
function pageSlice(key,list){
  const from=(pageCur(key,list.length)-1)*pageSize;
  return list.slice(from,from+pageSize);
}
function resetPage(key){delete pageNo[key]}
function pageRepaint(how){
  if(how==="disc"){gear();discSync(sel);return}
  if(how==="acfa"){repaintTbl(how);return}
  if(how==="acc"){accUI();return}
  if(how==="accimp"){accImpRender();return}
  // Нераспределённые живут и в карточке, и в мастере — перерисовывать нужно то
  // из двух, что сейчас на экране, поэтому домен едет прямо в признаке.
  if(how&&how.startsWith("unalloc:")){redrawUnalloc(how.slice(8));return}
  gear();
}
function setPage(key,p,how){pageNo[key]=p;pageRepaint(how)}
function setPageSize(v,how){
  pageSize=PAGE_SIZES.includes(+v)?+v:PAGE_SIZES[1];
  try{localStorage.setItem("cfg.pageSize",String(pageSize))}catch(e){}
  pageRepaint(how);
}
// Страницу режем по строкам верхнего уровня вместе с их поддеревом: обход
// прямой, поэтому группа — это отрезок до следующей строки нулевого уровня.
// Оторвать дочерние камеры регистратора от него самого нельзя.
function pageGroups(key,rows){
  const groups=[];
  rows.forEach(r=>{if(!r.depth||!groups.length)groups.push([r]);else groups[groups.length-1].push(r)});
  return{rows:pageSlice(key,groups).flat(),total:groups.length};
}
// Страницы вокруг текущей плюс края; null — разрыв нумерации.
function pageNums(cur,last){
  if(last<=7)return Array.from({length:last},(_,i)=>i+1);
  const want=new Set([1,last,cur,cur-1,cur+1]);
  if(cur<=4)[2,3,4,5].forEach(p=>want.add(p));
  if(cur>=last-3)[last-1,last-2,last-3,last-4].forEach(p=>want.add(p));
  const list=[...want].filter(p=>p>=1&&p<=last).sort((a,b)=>a-b);
  const out=[];
  list.forEach((p,i)=>{if(i&&p-list[i-1]>1)out.push(null);out.push(p)});
  return out;
}
// Постоянная высота страницы. Листалка помечает себя data-pg="число строк на странице|ключ"; область строк — предыдущий
// брат подвала (.tfoot) или .pg-rows — тянется до pageSize строк по средней высоте строки (min-height), поэтому
// последняя неполная страница и «Ничего не найдено» не схлопывают карточку и листалка не прыгает. Список на одну
// страницу без «Показать ещё» не помечается. Строки на странице считаются в тех единицах, в каких режет pageSlice
// (у таблиц с группами — группы). Делает MutationObserver (микрозадача — до кадра), чтобы не править каждый список.
const pgAvg={},pgU={},pgS={},pgHold={};
function pgMark(key,total,last,more){
  // Высота держится, пока человек в этом списке: поиск или фильтр, сузившие список до одной страницы, её не снимают
  // (pgHold стоит с первой полной страницы и снимается при выходе из списка, pgFix, и при смене размера страницы)
  const full=total&&(last>1||more);
  if(full)pgHold[key]=true;
  if(!full&&!(pgHold[key]&&pgS[key]===pageSize)&&!(!total&&pgAvg[key]))return"";
  const cur=pageCur(key,total),n=total?Math.min(total,cur*pageSize)-(cur-1)*pageSize:0;
  return`" data-pg="${n}" data-pgk="${escHtml(key)}`;
}
function pgFix(){
  const seen=new Set();
  document.querySelectorAll("[data-pg]").forEach(el=>{
    seen.add(el.dataset.pgk);
    const foot=el.closest(".tfoot"),box=foot&&(foot.parentNode.querySelector(":scope>.pg-rows")||foot.previousElementSibling);
    if(!box)return;
    const n=el.dataset.pg,key=el.dataset.pgk,rows=box.querySelector("tbody")||box,units=+n;
    const sig=pageSize+":"+n+":"+box.childElementCount+":"+rows.childElementCount;
    if(el._pgSig===sig&&box.style.minHeight===el._pgMin)return;
    box.style.minHeight="";
    // Область, высоту которой задаёт контейнер (flex-область или прокрутка внутри неё), не растягиваем: inline min-height
    // перебил бы min-height:0 и вытолкнул подвал. Таблица камер с overflow:auto сюда не попадает — её растягиваем.
    const cs=getComputedStyle(box);
    if(cs.maxHeight!=="none"||parseFloat(cs.flexGrow)>0||box.scrollHeight>box.clientHeight+1){el._pgSig=sig;el._pgMin="";return}
    const hdr=[...box.querySelectorAll(".gtbl-h,.gtbl-f")].reduce((t,x)=>t+(x.parentNode===box||x.closest("table")?0:x.offsetHeight),0);
    const rowsH=rows===box?box.offsetHeight-hdr:rows.offsetHeight,chrome=box.offsetHeight-rowsH;
    // Средняя высота — по самой полной из виденных страниц: одна строка последней страницы даёт грубую оценку
    if(units&&(units>=(pgU[key]||0)||pgS[key]!==pageSize)){pgAvg[key]=rowsH/units;pgU[key]=units;pgS[key]=pageSize}
    const avg=pgAvg[key],want=avg?Math.ceil(Math.max(box.offsetHeight,chrome+avg*pageSize)):0;
    box.style.minHeight=want?want+"px":"";
    el._pgSig=sig;el._pgMin=box.style.minHeight;
  });
  Object.keys(pgHold).forEach(k=>{if(!seen.has(k))delete pgHold[k]});
}
if(window.MutationObserver)new MutationObserver(pgFix).observe(document.body,{childList:true,subtree:true});
// 1 устройство, 2 устройства, 5 устройств — формы задаются через «|».
function plural(n,forms){
  const f=String(forms).split("|"),a=Math.abs(n)%100,b=a%10;
  if(a>10&&a<20)return f[2];
  if(b>1&&b<5)return f[1];
  return b===1?f[0]:f[2];
}
// Единицу счёта называем словом: в заголовке карточки счётчик камер, а здесь —
// строк верхнего уровня, и без подписи разница в числах выглядит ошибкой.
// more — список прочитан не весь: к числу «+», за итогом — кнопка «Показать ещё» (разметка вызывающего).
// Кнопка — слева, за итогом: листалка справа не сдвигается, когда меняется ширина итога
function pagerHtml(key,total,how,unit,more){
  const last=pageLast(total),cur=pageCur(key,total);
  const from=total?(cur-1)*pageSize+1:0,to=Math.min(total,cur*pageSize);
  const word=unit?" "+i18n(plural(total,unit)):"";
  const info=(total
    ?`${i18n("Показано:")} ${from}–${to} ${i18n("из")} ${total}${more?"+":""}${word}`
    :i18n(more?"В прочитанной части записей нет":"Нет записей"))+"</span>"+(more||"");
  const sizeSel=`<label class="pg-size">${i18n("На странице")}
    <select ${onEv("change",["setPageSize",onEv.value,`${how}`])}>${PAGE_SIZES.map(v=>`<option value="${v}" ${v===pageSize?"selected":""}>${v}</option>`).join("")}</select></label>`;
  const infoCls=(more?"sub pg-info":"sub")+pgMark(key,total,last,more);
  if(last<2)return`<span class="${infoCls}">${info}<span class="tfoot-gap"></span>${total>PAGE_SIZES[0]||pageSize!==PAGE_SIZES[0]||infoCls.includes("data-pg")?`<div class="pg">${sizeSel}</div>`:""}`;
  const step=(p,lbl,dis,title)=>`<button type="button" class="pg-b" ${dis?"disabled":""} data-tip="${title}" aria-label="${title}" ${onEv("click",["setPage",`${key}`,p,`${how}`])}>${lbl}</button>`;
  const nums=pageNums(cur,last).map(p=>p===null
    ?`<span class="pg-gap">…</span>`
    :`<button type="button" class="pg-b ${p===cur?"on":""}" ${p===cur?'aria-current="page"':""} ${onEv("click",["setPage",`${key}`,p,`${how}`])}>${p}</button>`).join("");
  return`<span class="${infoCls}">${info}<span class="tfoot-gap"></span>
    <div class="pg">
      <div class="pg-nav">${step(cur-1,lu("chevron-left"),cur<=1,i18n("Предыдущая страница"))}${nums}${step(cur+1,lu("chevron-right"),cur>=last,i18n("Следующая страница"))}</div>
      ${sizeSel}
    </div>`;
}
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({setPage,setPageSize});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {i18n,lu,onEv,onReg,sel} from "./boot.js";
import {discSync} from "./schema-forms.js";
import {escHtml} from "./nav-toasts.js";
import {gear} from "./card-tabs.js";
import {repaintTbl} from "./tables.js";
import {redrawUnalloc} from "./devices.js";
import {accUI} from "./access-roles.js";
import {accImpRender} from "./access-groups.js";
export {PAGE_SIZES,pageCur,pageGroups,pageLast,pageNo,pageNums,pageRepaint,pagerHtml,pageSize,pageSlice,pgAvg,pgFix,
  pgHold,pgMark,pgS,pgU,plural,resetPage,setPage,setPageSize};
