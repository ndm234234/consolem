// ── Карточка динамика (vms.talk/1) ──
// Ручной экран «spk»: вкладка «Основные» — имя, номер, режим воспроизведения, громкость, кодек, параметры устройства и
// файлы динамика (список, добавление, порядок). Значения и план (spkVal, spkSrvVal, spkFilesDiffText), «Тест»
// (spkTestHtml), разговор через динамик (talk…) и перенос к другой камере (mvFieldHtml) — в ядре. Из ядра карточка
// берёт только имена tools/cards_api.json (долг — tools/cards.allow.json); ядро обращается к ней только через
// cardRegister в конце файла. Без этого файла динамик показывает форма по схеме.
// ── Карточка динамика: Динамик ──
const spkAsked=new Set();
// Свойства динамика читаются один раз: без них поля показали бы умолчание вместо значения сервера
function spkLoad(n){
  if(unitProps.has(n.id)||spkAsked.has(n.id))return;
  spkAsked.add(n.id);
  unitsByIds([n.id]).then(us=>{us.forEach(u=>{unitRec(u);hwVer.set(u.uid,u.version)});if(app==="hw"&&sel===n.id)gear()}).catch(()=>spkAsked.delete(n.id));
}
// Значение, равное серверному, уходит из черновика: строки плана нет
function spkSet(id,k,v){
  const n=find(id)?.n;if(!n||!nodeProps(n)[k])return;
  const x=n.xprops||(n.xprops={});
  if(JSON.stringify(v)===JSON.stringify(spkSrvVal(n,k)))delete x[k];else x[k]=k==="audioCodec"&&v===""?null:v;
  setD(true);
}
function spkOnServer(n){return handOf(find(n.id)?.p,"server")}
function spkFields(n){
  if(!handOf(n,"spk"))return"";
  spkLoad(n);
  if(!unitProps.has(n.id))return"";
  const ps=nodeProps(n),pm=ps.playbackMode,pv=ps.volume,pc=ps.audioCodec,out=[];
  if(pm&&canWrite(n,"playbackMode")){
    const v=spkVal(n,"playbackMode");
    out.push(`<div data-spk-mode${pfa(n,"playbackMode")}><label>${escHtml(propLabel(pm,"playbackMode"))}</label><select ${onEv("change",["spkSet",`${n.id}`,"playbackMode",onEv.value])}>${(pm.enum||[]).map(x=>`<option value="${escHtml(x)}" ${x===v?"selected":""}>${escHtml(sfEnumText(pm,x))}</option>`).join("")}</select></div>`);
  }
  if(pv&&canWrite(n,"volume")){
    const lo=pv.minimum??0,hi=pv.maximum??100,u=pv["x-ui-unit"]||"";
    out.push(`<div data-spk-vol${pfa(n,"volume")}><label>${escHtml(propLabel(pv,"volume"))}</label><div class="gb-in"><input id="spkVol" type="number" min="${lo}" max="${hi}" step="1" value="${escHtml(spkVal(n,"volume"))}" aria-describedby="spkVolNt" ${onEv("input",["spkVolSet",`${n.id}`,onEv.el])}>${u?`<span>${escHtml(i18n(u))}</span>`:""}</div><p class="sub" id="spkVolNt" aria-live="polite"></p></div>`);
  }
  if(pc&&!spkOnServer(n)&&canWrite(n,"audioCodec")){
    out.push(`<div data-spk-codec${pfa(n,"audioCodec")}><label>${escHtml(propLabel(pc,"audioCodec"))}</label><input type="text" list="spkCodecs" value="${escHtml(spkVal(n,"audioCodec"))}" ${onEv("input",["spkSet",`${n.id}`,"audioCodec",onEv.value])}><datalist id="spkCodecs">${(pc.examples||[]).map(x=>`<option value="${escHtml(x)}"></option>`).join("")}</datalist></div>`);
  }
  return out.join("");
}
// Число вне пределов схемы в черновик не идёт: ошибка стоит под полем, прежнее значение остаётся
function spkVolSet(id,el){
  const n=find(id)?.n,p=n&&nodeProps(n).volume;if(!p)return;
  const lo=p.minimum??0,hi=p.maximum??100,v=String(el.value).trim(),ok=/^\d+$/.test(v)&&+v>=lo&&+v<=hi;
  const nt=document.getElementById("spkVolNt");
  el.classList.toggle("dev-bad",!ok);el.setAttribute("aria-invalid",ok?"false":"true");
  if(nt){nt.textContent=ok?"":i18n("Ввести число от {lo} до {hi}.").replace("{lo}",lo).replace("{hi}",hi);nt.classList.toggle("dev-addr-warn",!ok)}
  if(ok)spkSet(id,"volume",Number(v));
}
function spkPathLimits(n){
  const p=nodeProps(n).audioFiles,pp=p?.items?.properties?.path||{};
  return{max:p?.maxItems??100,lo:pp.minLength??1,hi:pp.maxLength??1024};
}
function spkFilesHtml(n){
  const p=nodeProps(n).audioFiles;
  if(!handOf(n,"spk")||!p||!unitProps.has(n.id))return"";
  const spkRw=canWrite(n,"audioFiles"),files=spkFiles(n),lim=spkPathLimits(n),last=files.length-1;
  const full=files.length>=lim.max;
  const add=spkRw?`<button type="button" class="btn s" ${full?`disabled data-tip="${escHtml(i18n("В списке не больше {N} файлов.").replace("{N}",lim.max))}" `:""}${onEv("click",["spkAddOpen",`${n.id}`])}>${lu("plus",14)} ${i18n("Добавить файл")}</button>`:"";
  const btn=(label,call,off,why)=>`<button type="button" class="btn s" ${off?`disabled data-tip="${escHtml(i18n(why))}" `:""}${onEv("click",call)}>${i18n(label)}</button>`;
  return listCard({
    key:"spkf:"+n.id,
    title:propLabel(p,"audioFiles"),
    items:files.map((f,i)=>({f,i})),
    text:x=>[spkFileName(x.f),x.f.path],
    row:x=>`<div class="it spk-file" data-spk-file="${x.i}"><span>${ic("spk")}</span><span>${escHtml(spkFileName(x.f))}<small>${escHtml(x.f.path)}</small></span>${spkRw?`<span class="spk-file-act">${btn("Выше",["spkFileMove",`${n.id}`,x.i,-1],x.i===0,"Файл уже первый.")}${btn("Ниже",["spkFileMove",`${n.id}`,x.i,1],x.i===last,"Файл уже последний.")}${btn("Удалить",["spkFileDel",`${n.id}`,x.i])}</span>`:""}</div>`,
    empty:"Файлов нет. Добавить файл, чтобы правило могло проиграть звук.",
    ph:"Имя или путь файла…",
    unit:"файл|файла|файлов",
    tools:add,
    extra:spkAdd?.id===n.id?spkAddHtml(n):""
  });
}
function spkFileMove(id,i,d){
  const n=find(id)?.n;if(!n)return;
  const a=spkFiles(n).slice(),j=i+d;if(j<0||j>=a.length)return;
  [a[i],a[j]]=[a[j],a[i]];spkSet(id,"audioFiles",a);gear();
}
function spkFileDel(id,i){
  const n=find(id)?.n;if(!n)return;
  const a=spkFiles(n).slice();a.splice(i,1);spkSet(id,"audioFiles",a);gear();
}
// Поле пути: одна строка, длина и число файлов — из схемы. Нельзя — кнопка «Добавить» неактивна с причиной
function spkAddWhy(n,v){
  const lim=spkPathLimits(n),s=String(v).trim();
  if(s.length<lim.lo)return"Ввести путь к файлу на сервере.";
  if(s.length>lim.hi)return i18n("Путь не длиннее {N} знаков.").replace("{N}",lim.hi);
  if(spkFiles(n).some(f=>f.path===s))return"Файл с таким путём уже есть.";
  if(spkFiles(n).length>=lim.max)return i18n("В списке не больше {N} файлов.").replace("{N}",lim.max);
  return"";
}
function spkAddHtml(n){
  const lim=spkPathLimits(n),why=spkAddWhy(n,spkAdd.v);
  return`<div class="spk-add" data-spk-add><label for="spkPath">${i18n("Путь к файлу на сервере")}</label>
    <div class="spk-add-row"><input id="spkPath" type="text" data-spk-path maxlength="${lim.hi}" autocomplete="off" value="${escHtml(spkAdd.v)}" ${onEv("input",["spkAddInput",`${n.id}`,onEv.el])} ${onEv("keydown",["spkAddKey",onEv.event,`${n.id}`])}>
      <button type="button" class="btn s pri" data-spk-ok ${why?`disabled data-tip="${escHtml(i18n(why))}" `:""}${onEv("click",["spkAddDo",`${n.id}`])}>${i18n("Добавить")}</button>
      <button type="button" class="btn s" ${onEv("click",["spkAddClose"])}>${i18n("Отменить")}</button></div></div>`;
}
function spkAddOpen(id){spkAddSet({id,v:""});gear();setTimeout(()=>document.querySelector("[data-spk-path]")?.focus(),30)}
function spkAddClose(){spkAddSet(null);gear()}
function spkAddInput(id,el){
  const n=find(id)?.n;if(!n||!spkAdd)return;
  spkAdd.v=el.value;
  const why=spkAddWhy(n,el.value),ok=document.querySelector("[data-spk-ok]");
  if(ok){ok.disabled=!!why;if(why)ok.dataset.tip=i18n(why);else delete ok.dataset.tip}
}
function spkAddKey(e,id){
  if(e.key==="Enter"){e.preventDefault();spkAddDo(id)}
  else if(e.key==="Escape"){e.preventDefault();spkAddClose()}
}
function spkAddDo(id){
  const n=find(id)?.n;if(!n||!spkAdd||spkAddWhy(n,spkAdd.v))return;
  spkSet(id,"audioFiles",[...spkFiles(n),{path:spkAdd.v.trim()}]);
  spkAddSet(null);gear();
}
// ── Карточка динамика (vms.talk/1): тело вкладки ──
// Тело вкладки динамика в formBase (ключ base): имя, номер, режим, громкость, параметры, перенос, «Тест», файлы
function spkFormBase(n){
  return card("Динамик",`${bdg(n)}${enabledToggleHtml(n)}<div class="g" style="margin-top:10px">${devFld(n,"Имя","name",n.name)}${devFld(n,"Номер","channel",n.ch??"—")}${spkFields(n)}</div>${devParamsHtml(n)}${mvFieldHtml(n)}${spkTestHtml(n)}`)+spkFilesHtml(n);
}
// ── Регистрация карточки (cardRegister, js/data-kinds.js) ──
cardRegister("vms.talk/1",{screen:"spk",base:spkFormBase});
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({spkAddClose,spkAddDo,spkAddInput,spkAddKey,spkAddOpen,spkFileDel,spkFileMove,spkSet,spkVolSet});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,i18n,ic,lu,onEv,onReg,sel} from "../js/boot.js";
import {canWrite,cardRegister,devFld,handOf,hwVer,nodeProps,propLabel,sfEnumText,unitRec,
  unitsByIds} from "../js/data-kinds.js";
import {pfa,unitProps} from "../js/schema-forms.js";
import {find} from "../js/automation-server.js";
import {enabledToggleHtml} from "../js/net-poll.js";
import {escHtml,setD} from "../js/nav-toasts.js";
import {bdg,card} from "../js/export-template.js";
import {gear} from "../js/card-tabs.js";
import {listCard} from "../js/tables.js";
import {mvFieldHtml,spkAdd,spkAddSet,spkFileName,spkFiles,spkSrvVal,spkTestHtml,spkVal} from "../js/video.js";
import {devParamsHtml} from "../js/queue.js";
export {spkAddClose,spkAddDo,spkAddHtml,spkAddInput,spkAddKey,spkAddOpen,spkAddWhy,spkAsked,spkFields,spkFileDel,
  spkFileMove,spkFilesHtml,spkFormBase,spkLoad,spkOnServer,spkPathLimits,spkSet,spkVolSet};
