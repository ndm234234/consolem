// ── Списки в карточках ─────────────────────────────────────────────────────
// Список в карточке всегда устроен одинаково: строка поиска, страница строк,
// подвал со счётчиком. Разное у них только содержимое строк, поэтому карточка
// принимает готовый отрисовщик и поля, по которым искать. Поиск и страницы
// показываем всегда, даже на трёх строках: человек не должен гадать, найдётся
// ли здесь нужный инструмент, — короткий список просто умещается на одну
// страницу. Запрос помнится по списку, поэтому уход в объект и возврат
// обратно не сбрасывают отбор.
// Значок — при старте (onStart): lu берёт LU из js/boot.js, а при загрузке он может быть ещё не выполнен
let IC_FIND="";
onStart(()=>{IC_FIND=lu("search",16)});
const listQ={};
// Запрос — сразу, перерисовка списка — после паузы в наборе (typeLater)
function listSetQ(key,v,how){
  listQ[key]=v;
  resetPage(key);
  typeLater("lq:"+key,late=>{
    const back=typeFocused(late,`[data-lq="${key}"]`);
    pageRepaint(how);
    if(back)requestAnimationFrame(()=>{
      const el=document.querySelector(`[data-lq="${key}"]`);
      if(el){el.focus();el.setSelectionRange(el.value.length,el.value.length)}
    });
  },!String(v||"").trim());
}
function listFound(o){
  const q=(listQ[o.key]||"").trim();
  if(!q)return o.items;
  const variants=queryWords(q);
  return o.items.filter(it=>variants.some(words=>matchWords(words,o.text(it).filter(Boolean))));
}
function listSearchHtml(key,ph,how){
  const q=listQ[key]||"",lbl=escHtml(i18n(ph||"Поиск по списку")),h=how||"list";
  return`<div class="sq lst-sq">
    <span class="sq-lead">${IC_FIND}</span>
    <input type="text" data-lq="${key}" value="${escHtml(q)}" placeholder="${lbl}" aria-label="${lbl}" ${onEv("input",["listSetQ",`${key}`,onEv.value,`${h}`])} autocomplete="off">
    <button type="button" class="sq-clear ${q.trim()?"":"hide"}" data-tip="${i18n("Очистить")}" ${onEv("click",["listSetQ",`${key}`,"",`${h}`])}>${lu("x")}</button>
  </div>`;
}
// Пустому списку инструменты не нужны: искать в нём нечего, листать тоже, и
// строка поиска над «здесь ничего нет» только сбивала бы с толку.
function listBodyHtml(o){
  if(!o.items.length)return(o.tools?`<div class="lst-bar">${o.tools}</div>`:"")+`<p class="sub">${i18n(o.empty||"Список пуст")}</p>`+(o.extra||"");
  const found=listFound(o),rows=pageSlice(o.key,found).map(o.row).join("");
  // tools — действие над списком (добавить): в одной строке с поиском, а не под списком, где его не видно
  return (o.tools?`<div class="lst-bar">${listSearchHtml(o.key,o.ph,o.how)}${o.tools}</div>`:listSearchHtml(o.key,o.ph,o.how))
    +(o.mid?o.mid(found):"")
    +`<div class="pg-rows">${rows?(o.wrap?o.wrap(rows):rows):`<p class="sub">${i18n("Ничего не найдено")}</p>`}</div>`
    +(o.extra||"")
    +(found.length||pgAvg[o.key]?`<div class="tfoot">${pagerHtml(o.key,found.length,o.how||"list",o.unit)}</div>`:"");
}
// note — строка над списком
function listCard(o){return card(o.title,(o.note||"")+listBodyHtml(o),o.head||"")}
// Дочерние объекты перечисляют пять разных карточек, и каждая — тот же список.
function childListCard(n,o={}){
  return listCard({
    key:(o.key||"kids")+":"+n.id,
    title:o.title||"Дочерние объекты",
    items:(n.devices||[]).filter(d=>!o.filter||o.filter(d)),
    text:d=>[locName(d),LB[d.type]||d.type,d.ip],
    row:d=>`<div class="it" ${onEv("click",["pick",`${d.id}`])}><span>${ic(d.type)}</span><span>${escHtml(locName(d))}<small>${LB[d.type]||d.type}${d.subtype?" · "+IPSUB[d.subtype]:""}</small></span>${bdg(d)}</div>`,
    empty:o.empty||"Нет дочерних объектов",
    ph:o.ph||"Имя или тип…",
    unit:o.unit||"объект|объекта|объектов",
    head:o.head||""
  });
}
// Выключен по полю enabled; поля нет в версии сервера (правило 2) — не «выключен»
function nodeOffByField(d){return d.enabled===false&&!nodeFieldOff(d,"enabled")}
function periphStateWord(d){return nodeOffByField(d)?"выключен":d.online===false?"нет сигнала":"работает"}
// ── Копирование в буфер ────────────────────────────────────────────────────
function copyChipHtml(text,label){
  const v=String(text||"").trim();
  if(!v)return"";
  const title=`${i18n("Скопировать")} ${label?i18n(label).toLowerCase():""}`.trim();
  return`<button type="button" class="cp" data-cp="${escHtml(v)}" data-tip="${escHtml(title)}" aria-label="${escHtml(title+": "+v)}" ${onEv("click",onEv.stop,["copyChip",onEv.el])}><span class="cp-val">${escHtml(v)}</span><span class="cp-ic">${lu("copy",16)}</span></button>`;
}
function copyChip(el){
  const v=el?.dataset.cp;if(!v)return;
  writeClipboard(v).then(ok=>{
    if(!ok){toast("Не удалось скопировать");return}
    toast(`${i18n("Скопировано:")} ${v}`);
    el.classList.add("done");
    clearTimeout(el._cpT);
    el._cpT=setTimeout(()=>el.classList.remove("done"),1200);
  });
}
function writeClipboard(text){
  if(navigator.clipboard?.writeText)
    return navigator.clipboard.writeText(text).then(()=>true,()=>legacyClipboard(text));
  return Promise.resolve(legacyClipboard(text));
}
// Запасной путь: Clipboard API есть не везде и не всегда разрешён.
function legacyClipboard(text){
  const ta=document.createElement("textarea");
  ta.value=text;ta.setAttribute("readonly","");
  ta.style.cssText="position:fixed;top:-1000px;left:0;opacity:0";
  document.body.appendChild(ta);
  ta.select();
  let ok=false;try{ok=document.execCommand("copy")}catch(e){}
  ta.remove();
  return ok;
}
function tblPageKey(kind){const n=tableNode();return kind+":"+(n?n.id:"")}
function repaintTbl(kind){
  const wrap=document.getElementById("acfaTbl");
  const tn=tableNode();
  if(!wrap||!tn){gear();return}
  wrap.outerHTML=acfaTableHtml(tn);
  tsFixInd();
}
function setTblFilt(kind,key,val){
  tblFilt[kind][key]=val;
  // Отфильтрованный список короче — оставаться на седьмой странице из трёх незачем
  resetPage(tblPageKey(kind));
  // Таблица — после паузы в наборе (typeLater); фильтры столбцов применяются одной перерисовкой
  const tn=tableNode()?.id;
  typeLater("tf:"+kind,late=>{if(late&&tableNode()?.id!==tn)return;tblFiltPaint(kind,key,late)},!String(val||"").trim());
}
function tblFiltPaint(kind,key,late){
  const f=`[data-tf="${kind}-${key}"]`,back=typeFocused(late,f);
  const wrap=document.getElementById("acfaTbl");
  const caret=document.activeElement?.selectionStart;
  if(!wrap){gear();return}
  const tn=tableNode();if(!tn){gear();return}
  wrap.outerHTML=acfaTableHtml(tn);
  tsFixInd();
  const el=back&&document.querySelector(f);
  if(el){el.focus();if(caret!=null)try{el.setSelectionRange(caret,caret)}catch(e){}}
}
function clearTblFilt(kind){tblFilt[kind]={};resetPage(tblPageKey(kind));gear()}
function matchTbl(row,filt,fields){
  return fields.every(f=>{const q=(filt[f]||"").trim().toLowerCase();if(!q)return true;return String(row[f]??"").toLowerCase().includes(q)});
}
function csvEscapeCell(v){
  const s=String(v??"");
  if(/[",\n\r]/.test(s))return `"${s.replace(/"/g,'""')}"`;
  return s;
}
function deviceCsvHeaders(){return DEVICE_CSV_SPEC.map(([,label])=>label)}
function resolveGroupIdFromName(name){
  const n=String(name||"").trim().toLowerCase();if(!n)return"";
  const all=flatFolders();
  return(all.find(f=>folderFullName(f.id).toLowerCase()===n)
    ||all.find(f=>folderPathName(f.id).toLowerCase()===n)
    ||all.find(f=>f.name.toLowerCase()===n))?.id||"";
}
function deviceCsvLineFromObject(o){return DEVICE_CSV_SPEC.map(([k])=>csvEscapeCell(o[k]??"")).join(",")}
function buildDeviceCsvText(objects){
  const header=deviceCsvHeaders().map(csvEscapeCell).join(",");
  const body=objects.map(deviceCsvLineFromObject).join("\n");
  return "\uFEFF"+header+(body?"\n"+body:"");
}
// ── Таблицы устройств: одна регистрация столбцов и одна выгрузка CSV (F80) ──
// Вид «Камеры» вкладки «Устройства» сервера и экран папки берут столбцы отсюда: подпись, значение по узлу устройства,
// ключ сортировки — то же значение. Выгрузка CSV — одна, exportRowsCsv: заголовки — подписи столбцов на экране, строки — весь
// отбор, не страница. Формат мастера «Из файла» (DEVICE_CSV_SPEC) — отдельный: он для импорта, а не для списка.
// r — строка таблицы «Устройства» (у камеры регистратора адрес — регистратора); значение undefined — ещё не прочитано («…»)
const DEV_COLS={
  id:{l:"ID",v:d=>deviceIdentifierValue(d)||""},
  name:{l:"Имя",v:d=>locName(d)},
  type:{l:"Тип",v:d=>i18n(handOf(d,"ipsrv")&&d.subtype==="nvr"?"Регистратор":LB[d.type]||d.type)},
  ip:{l:"IP-адрес",v:(d,r)=>(r?r.ip:d.ip)||""},
  srv:{l:"Сервер",v:d=>serverNameOf(d)},
  vendor:{l:"Производитель",v:d=>d.vendor||unitProps.get(d.id)?.vendor||""},
  model:{l:"Модель",v:d=>d.model||unitProps.get(d.id)?.model||""},
  vendorModel:{l:"Модель",v:d=>modelOf(d)},
  st:{l:"Состояние",v:d=>i18n(flSt(d))},
  geo:{l:"Геопозиция",v:d=>d.lat!=null&&d.lat!==""&&d.lon!=null&&d.lon!==""?`${d.lat}, ${d.lon}`:""},
  azimuth:{l:"Азимут",v:d=>d.azimuth==null?"":String(d.azimuth)},
  stream:{l:"Поток",v:d=>devStreamTxt(d,"name")},
  fps:{l:"к/с",v:d=>devStreamTxt(d,"fps")},
  res:{l:"Разрешение",v:d=>devStreamTxt(d,"res")}
};
// Столбцы вида «Камеры» вкладки «Устройства» сервера, экрана папки и «Группировать»
const DEV_VIEW_CAMS=["id","name","type","ip","vendor","model","geo","azimuth","stream","fps","res"];
const DEV_FOLDER_COLS=["name","type","ip","srv","vendorModel","st"];
const DEV_GROUPS=[["","Без группировки"],["type","Тип"],["vendor","Производитель"],["model","Модель"],["res","Разрешение"],["stream","Поток"]];
// В виде «Камеры» первый столбец называется «Камера»: в таблице только камеры
function devColLabel(k,cams){return i18n(cams&&k==="name"?"Камера":DEV_COLS[k].l)}
// Потоки камер для вида «Камеры»: GET /units?kind=stream страницами с курсором, фильтр по parentId на клиенте
// (у потока нет serverId). У камеры два потока — «второй / основной»: низкое качество, затем высокое, как в Axxon One
const devStreamBy=new Map();   // uid камеры → [{main, name, fps, res}]
const lanStreamRd=new Map();   // uid сервера → "busy" | "done" | "fail"
function devStreamTxt(d,f){
  const list=devStreamBy.get(d.id),st=lanStreamRd.get(lan.owner);
  if(!list){
    if(st!=="done")return st==="fail"?"":undefined;
    // У камеры нет объектов-потоков: разрешение и кадры — её собственные свойства
    return f==="name"?"":d[f]==null?"":String(d[f]);
  }
  return list.slice().sort((a,b)=>(a.main?1:0)-(b.main?1:0)).map(s=>s[f]).filter(x=>x!=null&&x!=="").join(" / ");
}
const lanStreamTok=new Map();  // uid сервера → метка текущего чтения: результат старого чтения отбрасывается
function lanStreamsEnsure(n){
  if(lanStreamRd.has(n.id))return;
  lanStreamRd.set(n.id,"busy");
  const tok={};lanStreamTok.set(n.id,tok);
  const cur=()=>lanStreamTok.get(n.id)===tok;
  const ids=new Set(lanSysDevices(n).filter(d=>handCam(d)).map(d=>d.id)),dom=lanDomainOf(n);
  ids.forEach(id=>devStreamBy.delete(id));
  const end=st=>{if(!cur())return;lanStreamRd.set(n.id,st);if(app==="hw"&&sel===n.id&&lanTabOpen(find(n.id)?.n))lanRepaint()};
  (async()=>{
    let cursor=null;
    do{
      const r=await API.get("/units",{limit:LIM.pageMax,domainId:dom,kind:"stream",cursor});
      if(!cur())return;
      r.items.forEach(u=>{
        if(!ids.has(u.parentId))return;
        const p=u.properties||{},l=devStreamBy.get(u.parentId)||[];
        l.push({main:p.streamId==="main",name:textOf(u.name),fps:p.fps,res:p.res});devStreamBy.set(u.parentId,l);
      });
      cursor=r.nextCursor||null;
    }while(cursor);
  })().then(()=>end("done"),()=>end("fail"));
}
function lanStreamsRetry(){const n=find(lan.owner)?.n;if(!n)return;lanStreamRd.delete(n.id);lanStreamsEnsure(n);lanRepaint()}
// Ключ сортировки столбца: пустое значение — в конец при любом порядке
function devSortCmp(a,b,k,dir){
  const x=DEV_COLS[k].v(a.node,a)||"",y=DEV_COLS[k].v(b.node,b)||"";
  if(!x||!y)return x===y?0:x?-1:1;
  return x.localeCompare(y,"ru",{numeric:true})*dir;
}
function devGroupVal(r,k){return DEV_COLS[k].v(r.node,r)||""}
function lanCamsView(n){return!!n&&lanSrvTab(n)&&lan.view==="cams"}
// Вид таблицы сервера задаёт вкладка: «Устройства» — камеры (подключение, место, потоки), «Хранилище и запись» — запись в хранилища
// Группа, поиск и отбор по значениям — свои у каждого вида: при смене вида они сбрасываются вместе с сортировкой.
// Потоки читаются заново, когда «Устройства» открывают снова: их правят на других вкладках и в карточках камер
function lanForTab(n,v){
  lanEnsure(n);
  if(lan.away){lan.away=false;if(v==="cams")lanStreamRd.delete(n.id)}
  if(lan.view!==v){lan.view=v;lan.sort=v==="cams"?"id":"name";lan.dir=1;lan.sel.clear();lan.grp="";lan.q="";lan.vf={};lan.vmore=new Set();if(v==="cams")lanStreamRd.delete(n.id);resetPage("lan:"+n.id)}
  return lanCardHtml(n);
}
function lanGroupSet(v){lan.grp=v;resetPage("lan:"+lan.owner);gear()}
// Над таблицей: список «Группировать» — только в виде «Камеры» (вкладка «Устройства»)
function lanViewHtml(n,all){
  const v=lan.view;
  const grp=v==="cams"?`<label class="lan-grp-l"><span>${i18n("Группировать")}</span><select data-lan-grp-sel ${onEv("change",["lanGroupSet",onEv.value])}>${DEV_GROUPS.map(([g,l])=>`<option value="${g}" ${lan.grp===g?"selected":""}>${i18n(l)}</option>`).join("")}</select></label>`:"";
  return grp;
}
// Под таблицей: потоки ещё читаются или не прочитаны
function lanStreamsNote(n){
  const st=lanStreamRd.get(n.id);
  if(st==="busy")return`<span class="sub" data-lan-streams>${i18n("Консоль читает потоки камер…")}</span>`;
  if(st==="fail")return`<span class="sub" data-lan-streams>${i18n("Консоль не прочитала потоки камер.")} <button type="button" class="lk" ${onEv("click",["lanStreamsRetry"])}>${i18n("Повторить")}</button></span>`;
  return"";
}
function devCellHtml(k,d,r){
  const v=DEV_COLS[k].v(d,r);
  if(k==="name")return`<td class="lan-c-name"><span class="lan-name">${hlText(v,lan.q)}</span></td>`;
  const num=k==="id"||k==="azimuth"||k==="fps"||k==="ip"?" lan-numc":"";
  return`<td class="${num.trim()}">${v===undefined?`<span class="lan-na">…</span>`:v===""?`<span class="lan-na">—</span>`:k==="ip"||k==="vendor"||k==="model"?hlText(v,lan.q):escHtml(v)}</td>`;
}
function lanCamsRowHtml(n,r){
  const d=r.node,chk=lanCheckable(n,r)
    ?`<input type="checkbox" class="ts-chk" ${lanChecked(r)?"checked":""} aria-label="${escHtml(r.name)}" ${onEv("click",onEv.stop)} ${onEv("change",["lanPick",`${r.key}`,onEv.checked])}>`:"";
  return`<tr class="gtbl-r lan-r ${lanChecked(r)?"ts-on":""}" data-lk="${escHtml(r.key)}" ${onEv("click",["pick",`${r.id}`])}><td class="lan-chk">${chk}</td>${DEV_VIEW_CAMS.map(k=>devCellHtml(k,d,r)).join("")}<td class="lan-act"></td></tr>`;
}
// Строка-заголовок группы: значение и число строк группы во всём отборе
function lanGroupHeadHtml(n,r,found){
  const v=devGroupVal(r,lan.grp),k=found.filter(x=>devGroupVal(x,lan.grp)===v).length;
  return`<tr class="lan-grp" data-lan-grp><td colspan="${lanCols(n).length+2}"><b>${escHtml(v||i18n("Не задано"))}</b> · ${k}</td></tr>`;
}
function devCsvRowsText(k){return uiLang==="ru"?`${k} ${plural(k,"строка|строки|строк")}`:`${k} ${k===1?"row":"rows"}`}
// Одна выгрузка CSV: cols — [[заголовок, значение строки]], BOM для Excel; имя файла — <имя>_devices.csv
function exportRowsCsv(cols,rows,owner){
  if(!rows.length){toast("В таблице нет строк. Консоль не сохранила файл.");return}
  const text="﻿"+cols.map(c=>csvEscapeCell(c[0])).join(",")+"\n"+rows.map(r=>cols.map(c=>csvEscapeCell(c[1](r))).join(",")).join("\n");
  const name=`${String(owner||"server").replace(/[^\wЀ-ӿ.-]+/g,"_").slice(0,48)}_devices.csv`;
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([text],{type:"text/csv;charset=utf-8"}));
  a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  toast(bridgeT("Консоль сохранила файл «{имя}»: {строки}.",{имя:name,строки:devCsvRowsText(rows.length)}));
}
// Сервер: столбцы текущего вида, все строки отбора (не страница)
function lanSaveCsv(){
  const n=find(lan.owner)?.n;if(!n)return;
  if(lanCamsView(n)&&lanStreamRd.get(n.id)==="busy")return;
  const rows=lanFilter(lanRows(n)).filter(r=>r.kind==="sys"&&r.node&&(!lanSrvTab(n)||handCam(r.node)));
  if(lanCamsView(n)){exportRowsCsv(DEV_VIEW_CAMS.map(k=>[devColLabel(k,true),r=>DEV_COLS[k].v(r.node,r)||""]),rows,locName(n));return}
  const dec=r=>i18n((LAN_DEC.find(x=>x[0]===r.dec)||LAN_DEC[0])[1]);
  const rv=r=>lanRecVals(n,r),num=(r,f)=>rv(r)[f]===""||rv(r)[f]==null?"":String(rv(r)[f]);
  exportRowsCsv([[i18n("Камера"),r=>locName(r.node)],[i18n("Запись"),r=>r.bindText||""],[i18n("Поток"),r=>rv(r).stream],[i18n("Предзапись"),r=>num(r,"pre")],
    [i18n("Срок"),r=>num(r,"ret")==="Infinity"?"":num(r,"ret")],[i18n("Прореживание"),r=>dec(rv(r))],[i18n("Дней записи"),r=>num(r,"days")]],rows,locName(n));
}
// Папка: столбцы экрана папки; устройства отбора, без подпапок
function flSaveCsv(){
  const f=flHolder(fl.owner);if(!f)return;
  const rows=flFound(f).filter(it=>!it.fld);
  exportRowsCsv(DEV_FOLDER_COLS.map(k=>[i18n(DEV_COLS[k].l),it=>DEV_COLS[k].v(it.n)||""]),rows,locName(f));
}
// ── Закладка «Все устройства сети» ───────────────────────────────────────
// Одна таблица вместо двух списков: слева от человека вопрос «что здесь уже
// есть и чего не хватает», и ответ на него нельзя дать, показывая заведённое
// и найденное в сети по отдельности. Смысл привязки задаёт объект, из
// которого пришли: у папки это расположение, у сервера — запись в архив.
const LAN_COLS=[["name","Название"],["ip","IP-адрес"],["mac","MAC"],["vendor","Производитель"],["model","Модель"],["bind","Привязка"]];
// У хранилища и сервера таблица отвечает на вопрос «как камера пишет сюда». Поэтому столбцы — параметры
// записи пары «камера × хранилище», как список камер на странице архива в Axxon One. MAC, производитель и модель
// не нужны для записи: IP и модель стоят второй строкой под именем, поиск по-прежнему находит камеру по MAC
const LAN_REC_COLS=[["name","Камера"],["bind","Запись"],["stream","Поток"],["pre","Предзапись"],["ret","Срок"],["dec","Прореживание"],["days","Дней записи"]];
// ── Ширина столбцов таблиц «Камеры» и «Папка» (F80): ручка на кромке заголовка, двойной щелчок, стрелки, сброс ──
// Ширины живут в странице (по виду таблицы) и пережидают перерисовку: заголовок получает style="width", таблица — .lan-tbl-user.
const colW={cams:{},fl:{}};
const COL_DEF={id:52,name:160,type:84,ip:104,vendor:92,model:104,geo:140,azimuth:64,stream:104,fps:60,res:120,srv:120,st:100};
const COL_MIN={id:44,name:80,type:60,ip:90,vendor:60,model:60,geo:90,azimuth:44,stream:70,fps:40,res:70,srv:70,st:70};
const COL_MAX=640,COL_STEP=8,COL_STEP_BIG=32,COL_CHK=30,COL_ACT=36;
function colUser(kind){return Object.keys(colW[kind]||{}).length>0}
function colKind(t){return t?.classList.contains("lan-tbl-cams")?"cams":t?.classList.contains("fl-tbl")?"fl":""}
function colMin(k){return COL_MIN[k]||48}
function colHandleHtml(k,l){return`<span class="gtbl-col-resize" role="separator" aria-orientation="vertical" tabindex="0" data-col-k="${k}" aria-label="${escHtml(i18n("Ширина столбца"))} «${escHtml(l)}»"></span>`}
function colThStyle(kind,k){const w=colW[kind][k];return w?` style="width:${w}px"`:""}
function colTblCls(kind){return colUser(kind)?" lan-tbl-user":""}
function colTblStyle(kind,withAct){return colUser(kind)?` style="width:${Object.values(colW[kind]).reduce((a,w)=>a+w,0)+COL_CHK+(withAct?COL_ACT:0)}px;min-width:100%"`:""}
function colResetHtml(kind){return colUser(kind)?`<button type="button" class="btn s" data-col-reset ${onEv("click",["colReset",kind])}>${i18n("Сбросить ширину")}</button>`:""}
function colReset(kind){colW[kind]={};gear()}
// Первая правка снимает ширины со всех столбцов сразу: иначе соседи прыгнут, когда таблица станет «fixed» со своими ширинами
function colEnsure(table){
  const kind=colKind(table);if(!kind)return"";
  if(!colUser(kind))table.querySelectorAll("th .gtbl-col-resize").forEach(h=>{const k=h.dataset.colK,w=h.closest("th").getBoundingClientRect().width;colW[kind][k]=Math.round(w>0?w:COL_DEF[k]||100)});
  return kind;
}
function colApply(table){
  const kind=colKind(table);if(!kind)return;
  table.classList.add("lan-tbl-user");
  table.querySelectorAll("th .gtbl-col-resize").forEach(h=>{const w=colW[kind][h.dataset.colK];if(w)h.closest("th").style.width=w+"px"});
  table.style.width=Object.values(colW[kind]).reduce((a,w)=>a+w,0)+COL_CHK+(kind==="cams"?COL_ACT:0)+"px";table.style.minWidth="100%";
}
function colSet(table,k,w){
  const kind=colEnsure(table);if(!kind)return;
  colW[kind][k]=Math.round(Math.max(colMin(k),Math.min(COL_MAX,w)));colApply(table);
  const h=table.querySelector(`.gtbl-col-resize[data-col-k="${k}"]`);if(h)h.setAttribute("aria-valuenow",colW[kind][k]);
}
// По содержимому: самая широкая ячейка столбца (обрезанный текст даёт полную ширину через scrollWidth)
// Кнопка «Сбросить ширину» появляется после первой правки: карточка перерисована, фокус ручки вернулся на место
function colSync(kind,k,focus){
  if(document.querySelector("[data-col-reset]"))return;
  if(kind==="cams")lanRepaint();else gear();
  if(focus)document.querySelector(`table.${kind==="cams"?"lan-tbl-cams":"fl-tbl"} .gtbl-col-resize[data-col-k="${k}"]`)?.focus({preventScroll:true});
}
function colFit(table,k){
  const h=table.querySelector(`.gtbl-col-resize[data-col-k="${k}"]`);if(!h)return;
  const th=h.closest("th"),i=th.cellIndex;let w=th.scrollWidth;
  [...(table.tBodies[0]?.rows||[])].forEach(r=>{const c=r.cells[i];if(c&&r.cells[0].colSpan===1&&c.colSpan===1)w=Math.max(w,c.scrollWidth)});
  colSet(table,k,w+10);colSync(colKind(table),k,true);
}
(()=>{
  let drag=null;
  const handle=e=>e.target.closest?.(".gtbl-col-resize");
  onListen(import.meta.url,document,"pointerdown",e=>{
    const h=handle(e);if(!h||e.button!==0)return;
    const table=h.closest("table"),kind=colEnsure(table);if(!kind)return;
    e.preventDefault();e.stopPropagation();
    const k=h.dataset.colK;drag={table,k,x:e.clientX,w:colW[kind][k],h};
    try{h.setPointerCapture(e.pointerId)}catch(_){}h.classList.add("on");document.body.classList.add("gtbl-col-resizing");
  },true);
  onListen(import.meta.url,document,"pointermove",e=>{if(drag)colSet(drag.table,drag.k,drag.w+e.clientX-drag.x)});
  const end=()=>{if(!drag)return;const d=drag;d.h.classList.remove("on");drag=null;document.body.classList.remove("gtbl-col-resizing");colSync(colKind(d.table),d.k,false)};
  onListen(import.meta.url,document,"pointerup",end);onListen(import.meta.url,document,"pointercancel",end);
  // Щелчок по ручке не сортирует столбец
  onListen(import.meta.url,document,"click",e=>{if(handle(e))e.stopPropagation()},true);
  onListen(import.meta.url,document,"dblclick",e=>{const h=handle(e);if(!h)return;e.preventDefault();e.stopPropagation();colFit(h.closest("table"),h.dataset.colK)},true);
  onListen(import.meta.url,document,"keydown",e=>{
    const h=handle(e);if(!h)return;
    const table=h.closest("table"),kind=colKind(table),k=h.dataset.colK;
    if(e.key==="ArrowLeft"||e.key==="ArrowRight"){
      e.preventDefault();e.stopPropagation();
      const cur=colUser(kind)?colW[kind][k]:Math.round(h.closest("th").getBoundingClientRect().width);
      colSet(table,k,cur+(e.key==="ArrowRight"?1:-1)*(e.shiftKey?COL_STEP_BIG:COL_STEP));colSync(kind,k,true);
    }else if(e.key==="Enter"){e.preventDefault();e.stopPropagation();colFit(table,k)}
    else if(e.key==="Home"||e.key==="Escape"){if(!colUser(kind))return;e.preventDefault();e.stopPropagation();colReset(kind)}
  },true);
  // Обрезанная ячейка (…) показывает полное значение подсказкой data-tip; необрезанная подсказки не имеет.
  // Слушатель в окне, до подсказки кита: она ищет data-tip уже при наведении
  onListen(import.meta.url,window,"pointerover",e=>{
    const c=e.target.closest?.("table.lan-tbl-cams :is(td,th), table.fl-tbl :is(td,th)");if(!c||c.colSpan>1)return;
    const cut=c.scrollWidth>c.clientWidth+1,t=c.textContent.replace(/\s+/g," ").trim();
    if(cut&&t){if(!c.dataset.tip||c.dataset.tipAuto){c.dataset.tip=t;c.dataset.tipAuto="1"}}
    else if(c.dataset.tipAuto){delete c.dataset.tip;delete c.dataset.tipAuto}
  },true);
})();
function lanCols(n){return lanCamsView(n)?DEV_VIEW_CAMS.map(k=>[k,DEV_COLS[k].l]):lanIsPlace(n)?LAN_COLS:LAN_REC_COLS}
const LAN_CHIPS=[["all","Все"],["here","Здесь"],["free","Свободные"],["other","В другом месте"],["none","Нет в системе"]];
const lan={owner:null,q:"",sort:"name",dir:1,chip:"all",sel:new Set(),arch:null,rec:"always",state:"idle",progress:0,net:[],vf:{},vmore:new Set(),view:"rec",grp:""};
function lanIsFolder(n){return!!n&&handOf(n,"folder")}
function lanIsArch(n){return!!n&&n.type==="archive"}
function lanIsDomain(n){return!!n&&handOf(n,"domain")}
// Домен и папка отвечают на вопрос «где стоит», архив и сервер — «куда пишет».
function lanIsPlace(n){return lanIsFolder(n)||lanIsDomain(n)}
// Архивы, в которые ведёт эта закладка: у архива он один, у сервера — все его.
function lanTargets(n){
  if(lanIsFolder(n))return[];
  if(lanIsArch(n))return archRowOk(n)?[n]:[];
  // У домена это все его архивы — сетевые и на его серверах: туда и может
  // писать устройство, заведённое здесь. Резерв, карта сервера и инциденты отсюда не выбираются
  if(lanIsDomain(n))return arch.filter(a=>archDomainId(a)===n.id&&archMainOk(a));
  return serverArchives(n.id).filter(archMainOk);
}
function lanDomainOf(n){
  if(!n)return null;
  if(handOf(n,"folder"))return folderDomain(n.id);
  if(handOf(n,"domain"))return n.id;
  if(n.type==="archive")return archDomainId(n);
  return SERVER_DOMAIN[n.id]||domainOf(n.id)?.id||null;
}
function lanEnsure(n){
  if(lan.owner===n.id)return;
  lanStopSearch();
  lan.owner=n.id;lan.q="";lan.sort="name";lan.dir=1;lan.sel.clear();lanMoreOpen.clear();
  lan.vf={};lan.vmore=new Set();lan.view="rec";lan.grp="";lanStreamRd.delete(n.id);
  // У архива закладка называется «Камеры», так что первым делом показываем
  // тех, кто сюда пишет; остальные — в соседних чипах.
  lan.chip=lanIsPlace(n)||lanSrvTab(n)?"all":"here";
  // В пустое хранилище ещё никто не пишет — открываем тех, кого можно привязать.
  if(lan.chip==="here"&&!lanRows(n).some(r=>r.bind==="here"))lan.chip=lanRows(n).some(r=>r.bind==="free")?"free":"all";
  lan.net=[];lan.state="idle";lan.progress=0;
  // Куда писать: у архива вариант один, у сервера выбирают из его архивов.
  lan.arch=lanIsPlace(n)?null:(lanTargets(n)[0]?.id||null);
  lan.rec="always";
  // Таблицы сервера показывают только камеры системы: сеть не ищем
  if(!lanSrvTab(n))lanSearch();
}
// Ушли с вкладки — её поиск больше не слушаем; на сервере он доработает сам
function lanStopSearch(){if(lan.state==="searching")lan.state="idle"}
// Поиск по сети — имитация: строки появляются по мере находок, как и было бы
// с настоящим опросом. Заменить нужно только источник строк.
// Поиск в сети — только при операции startDiscovery (запрос 072855Z): без неё вкладка показывает камеры, которые уже
// есть, без строк «найдено в сети» и без «Обновить»
let lanSearch=function(){
  const n=find(lan.owner)?.n;if(!n)return;
  if(!can("startDiscovery")){lan.net=[];lan.state="done";lan.progress=100;return}
  const did=lanDomainOf(n)||domains[0]?.id;
  lan.net=[];lan.state="searching";lan.progress=0;
  // Вкладка сервера ищет в сети этого сервера (DiscoveryStart.serverId)
  discStart(did,{serverId:handOf(n,"server")&&!isUnallocated(n.id)?n.id:null}).then(d=>{
    // Подхваченный поиск уже что-то нашёл — показываем сразу
    d.candidates.forEach(c=>{if(!lan.net.some(r=>r.id===c.id))lan.net.push(candRow(c))});
    lan.progress=Math.max(lan.progress,d.progress);
    if(d.state!=="searching"){lan.state="done";lan.progress=100}
    if(app==="hw"&&sel===lan.owner&&lanTabOpen(find(lan.owner)?.n))lanRepaint();
  }).catch(e=>{lan.state="done";toast(problemText(e))});
};
// Пока идёт опрос, меняется одна карточка: перерисовывать из-за неё всю панель
// значит каждые 140 мс сбрасывать прокрутку и курсор в поле.
const lanSeen={html:null,el:null};
function lanRepaint(){
  const card=document.getElementById("lanCard"),n=find(lan.owner)?.n;
  if(!card||!n){gear();return}
  const html=lanCardHtml(n);
  if(html===lanSeen.html&&lanSeen.el===card)return;
  const host=document.getElementById("main"),st=viewState(host);
  card.outerHTML=html;lanSeen.html=html;lanSeen.el=document.getElementById("lanCard");
  restoreView(host,st);
}
function lanRefresh(){lan.sel.clear();lanSearch();gear()}
// Строка из сети показывается, только если в системе нет устройства с таким
// же адресом: иначе одно и то же двоилось бы под разными именами.
// Какие объекты вообще попадают в таблицу. У папки это расположение — там
// строкой идёт устройство целиком; у архива и сервера речь о записи, а пишется
// каждый канал регистратора сам по себе, так что вложенные тоже строки.
// У хранилища и сервера речь о записи видео: в таблице только камеры —
// отдельные и каналы регистраторов.
// Хранилище сервера видит камеры этого сервера — других к нему не привязать;
// сетевое хранилище домена — все камеры домена. Камера ещё без сервера
// (заведена, но не пишется) подходит любому хранилищу своего домена.
// Регистратор сам строкой не идёт: пишут его камеры (каналы), они и строки.
function lanVideoDev(d){return handCam(d)}
function lanInScope(n,d){
  const dom=lanDomainOf(n);
  if(deviceDomain(d.id)!==dom)return false;
  const sid=lanIsArch(n)?n.server:handOf(n,"server")?n.id:null;
  if(!sid)return true;
  const s=cameraTreeServer(d.id);
  return!s||s.id===sid;
}
function lanSysDevices(n){
  const out=[];
  if(lanIsPlace(n)){
    // Таблица домена — устройства самого домена; у папки — все, чужие помечены
    if(!lanIsDomain(n)){devicePool.forEach(d=>{if(!handOf(d,"det")&&!isSvc(d))out.push(d)});return out}
    // Домен: вся конфигурация домена — камеры и оборудование на любой глубине (под IP-сервером тоже), не только пул
    const seen=new Set();
    walk(d=>{if((handCam(d)||lanHwDev(d))&&!seen.has(d.id)&&deviceDomain(d.id)===n.id){seen.add(d.id);out.push(d)}},devicePool,null);
    devicePool.forEach(d=>{if(!seen.has(d.id)&&!handOf(d,"det")&&!isSvc(d)&&deviceDomain(d.id)===n.id){seen.add(d.id);out.push(d)}});
    servers.filter(x=>SERVER_DOMAIN[x.id]===n.id).forEach(x=>lanSrvKbds(x).forEach(d=>out.push(d)));
    return out;
  }
  // Сервер: камеры по записи, остальное оборудование — по серверу, на котором оно стоит
  // Хранилище и том — только камеры по записи: оборудование и пульты — у вкладки сервера
  const hw=lanSrvTab(n);
  walk(d=>{if(lanVideoDev(d)?lanInScope(n,d):hw&&lanHwDev(d)&&lanHwServer(d)?.id===n.id)out.push(d)},devicePool,null);
  if(hw)lanSrvKbds(n).forEach(d=>out.push(d));
  return out;
}
// Оборудование сервера, кроме камер: IP-серверы, источники событий, СКУД, пульты. Службы и хранилища сюда не входят
const LAN_HW=["ipsrv","eventsrc","acfa","input.keyboard"];
function lanHwDev(d){return LAN_HW.some(k=>handOf(d,k))||handOf(d,"kbd")}
// Пульты стоят в devices сервера, а не в пуле устройств
function lanSrvKbds(sv){return(sv.devices||[]).filter(d=>handOf(d,"kbd"))}
function lanHwServer(d){return srv(d.id)||(d.srvId?serverById(d.srvId):null)}
function lanBindOf(n,d){
  const own=lanDomainOf(n),dd=deviceDomain(d.id);
  if(lanIsDomain(n)){
    if(dd!==own)return{k:"other",t:locName(domainById(dd)||{name:"—"})};
    const f=foldersOfDevice(d.id)[0];
    return f?{k:"here",t:folderPathName(f.id)}:{k:"free",t:i18n("Без папки")};
  }
  if(lanIsFolder(n)){
    const f=folderById(n.id);
    if(f&&f.items.includes(d.id))return{k:"here",t:i18n("В этой папке")};
    const nested=flatFolders().find(x=>x.items.includes(d.id)&&folderPath(x.id).some(p=>p.id===n.id));
    if(nested)return{k:"here",t:i18n("Во вложенной")+": "+locName(nested),nested:nested.id};
    const other=foldersOfDevice(d.id)[0];
    if(other)return{k:"other",t:folderFullName(other.id)};
    return{k:"free",t:i18n("Без папки"),dom:dd,own};
  }
  // Привязан — значит пишется: архив без режима записи это «без записи», и
  // считать такую камеру «пишущей сюда» значило бы расходиться с деревом.
  const cams=handOf(d,"ipsrv")?ipsrvCameras(d):[d];
  const ids=[...new Set(cams.flatMap(c=>camArchs(c).filter(x=>x.rec!=="none").map(x=>x.arch)))];
  const on=ids.length>0,t=lanTargets(n),hit=ids.find(id=>t.some(x=>x.id===id));
  const a=on?archById(hit||ids[0]):null;
  const mine=!!hit;
  // У сервера архивов несколько — говорим, в какой именно из них пишется.
  if(a&&mine)return{k:"here",t:lanIsArch(n)?i18n("Пишется сюда"):i18n("Пишется сюда")+" · "+locName(a)};
  if(a)return{k:"other",t:locName(a)+(archServer(a)?" · "+locName(archServer(a)):"")+(ids.length>1?` +${ids.length-1}`:"")};
  // Камера другого сервера сюда писать не может — она не «свободная».
  const far=lanFarServer(n,d);
  if(far)return{k:"other",t:i18n("Без записи")+" · "+locName(far)};
  return{k:"free",t:i18n("Без записи")};
}
function lanRows(n){
  const own=lanDomainOf(n);
  const sys=lanSysDevices(n).map(d=>{
    const b=lanBindOf(n,d);
    // чипы отбора («Пишут сюда», «Без записи»…) считают по применённому состоянию. Камера с
    // неприменённой правкой остаётся в своём отборе до «Применить» — иначе она пропала бы со страницы
    const snap=cardDraft?.cams?.get(d.id),fb=snap?lanBindOf(n,snap).k:b.k;
    // Камера регистратора: адрес — его, у неё только номер канала.
    const nvr=!lanIsPlace(n)&&handCam(d)&&!d.ip?ipsrvOwnerNode(d):null;
    return{key:"s:"+d.id,kind:"sys",id:d.id,node:d,name:locName(d),ip:nvr?nvr.ip||"":d.ip||"",mac:d.mac||"",
      nvr:nvr?.id||null,nvrName:nvr?locName(nvr):"",ch:nvr?ipsrvCameraVideoChannel(d,nvr):"",
      vendor:d.vendor||unitProps.get(d.id)?.vendor||"",model:d.model||unitProps.get(d.id)?.model||"",type:d.type,bind:b.k,fbind:fb,bindText:b.t,nested:b.nested||null,
      foreign:deviceDomain(d.id)!==own};
  });
  // Устройство из сети, которое уже заведено (пусть и на другом сервере),
  // строкой «Нет в системе» не показываем.
  const busy=new Set();
  walk(d=>{if(d.ip)busy.add("ip:"+String(d.ip).toLowerCase());if(d.mac)busy.add("mac:"+String(d.mac).toLowerCase())},devicePool,null);
  const net=lan.net.filter(r=>!busy.has("ip:"+String(r.ip).toLowerCase())&&!busy.has("mac:"+String(r.mac).toLowerCase()))
    .map(r=>({key:"n:"+r.id,kind:"net",id:r.id,node:null,name:r.name||r.ip,ip:r.ip||"",mac:r.mac||"",
      vendor:r.vendor||"",model:r.model||"",type:r.type||"camera",bind:"none",bindText:i18n("Нет в системе"),
      status:r.status,foreign:false}));
  // Значения записи нужны всем строкам только для сортировки по ним; ячейки страницы считают свои сами (lanRecRowCells)
  if(!lanIsPlace(n)&&LAN_REC_SORT.has(lan.sort))sys.forEach(r=>Object.assign(r,lanRecVals(n,r)));
  // В домене серверы — тоже строки: владелец отбирает по типу, в том числе «сервер»
  const own2=lanIsDomain(n)?servers.filter(x=>SERVER_DOMAIN[x.id]===n.id).map(x=>({key:"s:"+x.id,kind:"sys",id:x.id,node:x,name:locName(x),ip:x.ip||"",mac:"",nvr:null,nvrName:"",ch:"",vendor:"",model:"",type:"server",bind:"here",fbind:"here",bindText:i18n("Сервер домена"),nested:null,foreign:false})):[];
  const rows=own2.concat(sys,net);
  if(lanFacetTab(n))rows.forEach(r=>lanFacetVals(n,r));
  return rows;
}
function lanFilter(rows,noFacets){
  const q=lan.q.trim(),cv=lanSrvTab(find(lan.owner)?.n);
  let out=lan.chip==="all"?rows:rows.filter(r=>(r.fbind||r.bind)===lan.chip);
  // Сервер, оба вида («Устройства» и «Хранилище и запись»): только камеры — они записывают видео.
  // Регистратор как устройство, пульты, источники событий, ACFA и строки «Нет в системе» не показываем
  if(cv)out=out.filter(r=>r.kind==="sys"&&r.node&&handCam(r.node));
  if(q){
    const ws=queryWords(q);
    out=out.filter(r=>ws.some(words=>matchWords(words,[r.name,r.ip,r.mac,r.vendor,r.model,r.bindText])));
  }
  if(!noFacets&&lanFacetTab(find(lan.owner)?.n))out=out.filter(r=>facetHit(lanDims(find(lan.owner).n),r,lan.vf));
  const dir=lan.dir,k=lan.sort;
  out=out.slice().sort((a,b)=>{
    if((a.kind==="net")!==(b.kind==="net"))return a.kind==="net"?1:-1;
    // Вид «Камеры»: группа, затем столбец; пустое значение — в конце
    if(cv&&lan.view==="cams"){
      if(lan.grp){const x=devGroupVal(a,lan.grp),y=devGroupVal(b,lan.grp);if(x!==y)return!x?1:!y?-1:x.localeCompare(y,"ru",{numeric:true})}
      if(DEV_COLS[k]&&DEV_VIEW_CAMS.includes(k))return devSortCmp(a,b,k,dir);
    }
    // Столбцы записи — по своему ключу; камеры, которые сюда не пишут, — всегда в конце
    if(LAN_REC_SORT.has(k)){
      const x=a.sk?.[k],y=b.sk?.[k];
      if(x==null||y==null)return x==null&&y==null?0:x==null?1:-1;
      return(x===y?0:typeof x==="number"?(x<y?-1:1):String(x).localeCompare(String(y),"ru",{numeric:true}))*dir;
    }
    const x=String((k==="bind"?a.fbind:null)??a[k]??""),y=String((k==="bind"?b.fbind:null)??b[k]??"");
    return x.localeCompare(y,"ru",{numeric:true})*dir;
  });
  // Вид «Камеры» — плоская таблица по ID, регистратор камеры не группирует
  if(cv)return out;
  // Камеры регистратора держатся вместе, по номеру канала, — там, где в
  // сортировке встретилась первая из них.
  const groups=new Map();out.forEach(r=>{if(r.nvr){if(!groups.has(r.nvr))groups.set(r.nvr,[]);groups.get(r.nvr).push(r)}});
  const done=new Set(),res=[];
  out.forEach(r=>{
    if(!r.nvr){res.push(r);return}
    if(done.has(r.nvr))return;done.add(r.nvr);
    res.push(...groups.get(r.nvr).sort((a,b)=>String(a.ch).localeCompare(String(b.ch),"ru",{numeric:true})));
  });
  return res;
}
// Заголовок группы камер регистратора: сам регистратор не привязывают, а
// галочка заголовка отмечает его камеры, что видны в отборе.
function lanNvrHeadHtml(n,nvrId,found){
  const nvr=find(nvrId)?.n;if(!nvr)return"";
  const mates=found.filter(r=>r.nvr===nvrId),pk=mates.filter(r=>lanCheckable(n,r)),on=pk.length&&pk.every(lanChecked);
  const edge=edgeStorage(nvr);
  const nvrCard=`<button type="button" class="lk lk-act" ${onEv("click",["pick",`${nvrId}`])}>${i18n("Карточка")}</button>`;
  // Те же колонки, что у строк: объединённая ячейка ломала сетку таблицы,
  // когда узкая ширина прячет колонки производителя и модели.
  return`<tr class="lan-grp" data-lk="g:${escHtml(nvrId)}"><td class="lan-chk"><input type="checkbox" ${on?"checked":""} ${pk.length?"":"disabled"} aria-label="${i18n("Отметить камеры регистратора")}" ${onEv("change",["lanPickNvr",`${nvrId}`,onEv.checked])}></td>
    <td><span class="lan-grp-h">${ic("ipsrv")}<b>${escHtml(locName(nvr))}</b></span><span class="lan-sub lan-grp-sub">${mates.length} ${i18n(plural(mates.length,"камера|камеры|камер"))} ${i18n("на одном IP")}</span></td>
    ${lanIsPlace(n)?`<td><span class="tag tag-ip" data-tip="${i18n("Единственный IP. У камер регистратора нет своих адресов")}">${escHtml(nvr.ip||"—")}</span></td>
    <td>${escHtml(nvr.mac||"")}</td><td>${escHtml(nvr.vendor||"")}</td><td>${escHtml(nvr.model||"")}</td>`:""}
    <td><span class="sub">${mates.length} ${i18n(plural(mates.length,"камера|камеры|камер"))}${edge?` · ${i18n("архив")} ${escHtml(edge.size||"")}`:""}</span>${lanIsPlace(n)?"":` · ${nvrCard}`}</td>${lanIsPlace(n)?"":"<td></td>".repeat(lanCols(n).length-2)}
    <td class="lan-act">${lanIsPlace(n)?nvrCard:""}</td></tr>`;
}
function lanPickNvr(nvrId,on){
  const n=find(lan.owner)?.n;if(!n)return;
  lanSetRows(lanFilter(lanRows(n)).filter(r=>r.nvr===nvrId&&lanCheckable(n,r)),on);
}
// Строки системы отмечаются в общей выборке (treeSel) — как в дереве; строки
// «Нет в системе» в дереве не живут, их отметка своя (lan.sel).
function lanChecked(r){return r.kind==="sys"?tsOn(r.id):lan.sel.has(r.key)}
function lanCheckable(n,r){return r.kind==="sys"?canMultiPick(r.node)&&!blockedId(r.id)&&!handOf(r.node,"server")&&(lanIsPlace(n)||handCam(r.node)):lanPickable(n,r)}
function lanSetRows(rows,on){
  rows.filter(r=>r.kind==="net").forEach(r=>on?lan.sel.add(r.key):lan.sel.delete(r.key));
  const sys=rows.filter(r=>r.kind==="sys").map(r=>r.id);
  if(sys.length)tsSet(sys,on);else gear();
}
function lanCheckedKeys(){const n=find(lan.owner)?.n;return n?lanRows(n).filter(lanChecked).map(r=>r.key):[]}
// Хранилище сервера доступно только камерам этого сервера, сетевое — любой
// камере домена. Сервер камеры, из-за которого сюда писать нельзя, или null.
function lanFarServer(n,d){
  if(!d||(!handCam(d)&&!handOf(d,"ipsrv"))||lanIsPlace(n))return null;
  const t=lanTargets(n);
  if(!t.length||t.some(a=>archChoicesFor(d).includes(a)))return null;
  return cameraTreeServer(d.id);
}
// Невозможное не прячем, а объясняем: погашенная кнопка говорит, почему.
function lanAction(n,r){
  const folder=lanIsFolder(n);
  if(r.foreign)return{off:i18n("Устройство в другом домене")};
  if(r.kind==="net"&&(!r.vendor||r.status==="bad"))return{off:i18n("Производитель не определён")};
  if(r.kind==="net"&&lanNetRow(r.key)?.planned)return{off:i18n("Уже в плане")};
  if(lanIsDomain(n)){
    // В домене устройство либо уже есть, либо его заводят из сети: переносить
    // между доменами — не действие этой таблицы.
    if(r.kind!=="net")return{off:i18n("Устройство уже в этом домене")};
    return{label:i18n("В план"),fn:`planFromLanOne('${r.key}')`,pri:true,net:true};
  }
  if(folder){
    if(r.nested)return{off:i18n("Объект находится во вложенной папке")};
    if(r.bind==="here")return{label:i18n("Убрать"),fn:`lanUnbindKeys(['${r.key}'])`,unbind:true};
    // Устройства ещё нет в системе: его не «привязывают», а заводят — поля
    // для этого уже в строке, кнопка только подтверждает.
    if(r.kind==="net")return{label:i18n("В план"),fn:`planFromLanOne('${r.key}')`,pri:true,net:true};
    return{label:i18n("В папку"),fn:`lanBindKeys(['${r.key}'])`,pri:true};
  }
  if(!handCam(r)&&!handOf(r,"ipsrv"))return{off:i18n("Только камеры записывают видео в архив")};
  if(!lanTargets(n).length)return{off:i18n("У сервера нет архива")};
  if(r.bind==="here")return{label:i18n("Отвязать"),fn:`lanUnbindKeys(['${r.key}'])`,unbind:true};
  const far=r.kind==="sys"?lanFarServer(n,r.node):null;
  if(far)return{off:`${i18n(handOf(r,"ipsrv")?"Регистратор на сервере":"Камера на сервере")} «${locName(far)}» — ${i18n("хранилище другого сервера недоступно")}`};
  if(r.kind==="net")return{label:i18n("В план"),fn:`planFromLanOne('${r.key}')`,pri:true,net:true};
  // Пишет в другое хранилище — это добавится, прежнее останется.
  if(r.bind==="other")return{label:i18n("Добавить сюда"),fn:`lanBindKeys(['${r.key}'])`,pri:true,tip:`${i18n("Продолжит писать и в")} «${r.bindText}»`};
  return{label:i18n("Писать сюда"),fn:`lanBindKeys(['${r.key}'])`,pri:true};
}
function lanRowByKey(n,key){return lanRows(n).find(r=>r.key===key)||null}
// Устройства, которых ещё нет в системе, показываем развёрнутыми — той же
// карточкой, что и «Найденные устройства». Лишний шаг раскрытия тут нечем
// оправдать: заполнять поля придётся всё равно, а пока они спрятаны, строка
// говорит только то, что устройство есть где-то в сети.
function lanNetRow(key){return lan.net.find(x=>"n:"+x.id===key)||null}
// Карточка найденного устройства читает и пишет через wizd — отдельного пути
// у неё нет, поэтому мастер подсовываем свой, с выдачей поиска этой таблицы.
function lanWizard(n){
  if(!wizd||wizd.lanOwner!==n.id){
    if(!planInDrawer())stopDeviceSearch();   // поиск ящика не наш: таблица его не трогает
    const did=lanDomainOf(n);
    wizdSet(initDeviceWizard({node:lanIsFolder(n)?n:null,domain:domainById(did),server:null,parent:null,view:"cam"}));
    wizd.lanOwner=n.id;wizd.foundDomain=null;wizd.devState="done";
    wizd.devViewMode="standard";   // переключателя вида в таблице нет: компактный вид по высоте экрана — только в мастере
    wizd.folder=lanIsFolder(n)?n.id:(domainFolders(did)[0]?.id||flatFolders()[0]?.id||null);
  }
  wizd.devResults=lan.net;          // список пересобирается — ссылку держим свежей
  lan.net.forEach(r=>lanPrefill(n,r));
  planRemark();
  return wizd;
}
// Откуда пришли, то и подставлено: из папки — папка, из архива — архив.
function lanPrefill(n,r){
  if(!r.name)r.name=r.discoveredName||"";
  if(r.group===undefined)r.group=lanIsFolder(n)?n.id:"";
  if(r.arch===undefined)r.arch=lanIsPlace(n)?"":(lan.arch||"");
  if(r.record===undefined)r.record=r.arch?(lan.rec||"always"):"none";
  if(r.user===undefined)r.user="";
  if(r.pass===undefined)r.pass="";
}
// Поле карточки перерисовывает ту поверхность, на которой она открыта.
function foundFieldsRepaint(){
  if(wizd&&wizd.lanOwner){gear();return}
  renderDeviceWizard();
}
function lanBind(key){
  const n=find(lan.owner)?.n;if(!n)return Promise.resolve(null);
  const r=lanRowByKey(n,key);if(!r)return Promise.resolve(null);
  const a=lanAction(n,r);if(a.off)return Promise.resolve(null);
  const done=id=>{lan.sel.delete(key);treeMatchCache.clear();searchMatchCache.clear();paint();return id};
  if(lanIsDomain(n))return Promise.resolve(done(r.id));
  if(lanIsFolder(n)){const f=folderById(n.id);return folderSetItems(n.id,[...(f.items||[]),r.id]).then(()=>done(r.id))}
  const node=find(r.id)?.n;if(!node)return Promise.resolve(null);
  // Уже пишет в другое хранилище — это хранилище добавляется к нему.
  const cams=handOf(node,"ipsrv")?ipsrvCameras(node):[node];
  return devicesMutate([node,...cams.filter(c=>c!==node)],()=>{
    const modes=recModesOf(archById(lan.arch)).map(x=>x[0]);
    cams.forEach(c=>camAddArch(c,lan.arch,modes.includes(lan.rec)?lan.rec:modes[0]));
    if(handOf(n,"server")&&!node.srvId)setDevServer(node,n.id);
    bindArchServer(node);
  }).then(res=>{if(res.failed.length)toast(problemText(res.failed[0].code,node));return done(r.id)});
}
function lanUnbind(key){
  ruleIdxDrop();
  const n=find(lan.owner)?.n;if(!n)return Promise.resolve();
  const r=lanRowByKey(n,key);if(!r||r.kind!=="sys")return Promise.resolve();
  const done=()=>{lan.sel.delete(key);treeMatchCache.clear();searchMatchCache.clear();paint()};
  if(lanIsFolder(n)){const f=folderById(n.id);return f?folderSetItems(n.id,f.items.filter(x=>x!==r.id)).then(done):Promise.resolve()}
  const node=find(r.id)?.n,tg=new Set(lanTargets(n).map(a=>a.id));
  const cams=handOf(node,"ipsrv")?ipsrvCameras(node):[node];
  return devicesMutate(cams,()=>cams.forEach(c=>camArchs(c).filter(x=>tg.has(x.arch)).forEach(x=>camDropArch(c,x.arch)))).then(done);
}
function lanPickable(n,r){const a=lanAction(n,r);return!a.off&&(a.pri||a.unbind)}
function lanHasUnbind(n){return!lanIsDomain(n)}
// Что было у камер до правки — для «Отменить» в тосте.
function lanSnap(ids){
  // «Отменить» привязки — обратный запрос: камеры получают прежние хранилища и сервер
  const cams=[];
  ids.forEach(id=>{const d=find(id)?.n;if(!d)return;(handOf(d,"ipsrv")?[d,...ipsrvCameras(d)]:[d]).forEach(c=>cams.push(c))});
  const was=cams.map(c=>({c,arch:c.arch,rec:c.rec,stream:c.stream,srvId:c.srvId,archx:(c.archx||[]).map(x=>({...x}))}));
  return()=>devicesMutate(was.map(w=>find(w.c.id)?.n).filter(Boolean),()=>{was.forEach(w=>{const c=find(w.c.id)?.n;if(c)Object.assign(c,{arch:w.arch,rec:w.rec,stream:w.stream,srvId:w.srvId,archx:w.archx})})})
    .then(()=>paint()).catch(e=>toast(problemText(e)));
}
function lanBulk(){lanBindKeys(lanCheckedKeys())}
// Привязка ничего не теряет — сразу, с «Отменить» в тосте.
function lanBindKeys(keys){
  const n=find(lan.owner)?.n;if(!n)return;
  let rows=keys.map(k=>lanRowByKey(n,k)).filter(r=>r&&lanAction(n,r).pri);
  if(!rows.length){toast("Нечего привязывать");return}
  const undo=lanSnap(rows.filter(r=>r.kind==="sys").map(r=>r.id));
  // Нового в системе ещё нет: его не привязывают, а кладут в план; привязка идёт только к тому, что уже есть
  const fresh=rows.filter(r=>r.kind==="net");
  if(fresh.length){
    const k=fresh.filter(r=>planFromLan(r.key)).length;
    fresh.forEach(r=>lan.sel.delete(r.key));
    if(k)toast(planAddedText(k));
    rows=rows.filter(r=>r.kind!=="net");
    if(!rows.length){planRepaint();return}
  }
  keys.forEach(k=>lan.sel.delete(k));
  const what=lanIsFolder(n)?i18n("Добавлено в папку"):`${i18n("Привязано к")} «${locName(lanIsArch(n)?n:archById(lan.arch)||n)}»`;
  // По одной: у папки каждая привязка меняет её состав, и следующей нужна свежая версия
  rows.reduce((p,r)=>p.then(()=>lanBind(r.key)),Promise.resolve()).then(()=>{
    toastAction("lanbind",`${what}: ${rows.length}. ${i18n("Привязка в плане")}`,i18n("Отменить"),()=>{undo();toast(i18n("Привязка отменена"))},8000);
    paint();
  }).catch(e=>toast(problemText(e)));
}
// Отвязка останавливает запись — сначала спрашиваем, потом даём «Отменить».
function lanUnbindKeys(keys){
  const n=find(lan.owner)?.n;if(!n)return;
  const rows=keys.map(k=>lanRowByKey(n,k)).filter(r=>r&&lanAction(n,r).unbind);
  if(!rows.length){toast("Нечего отвязывать");return}
  const folder=lanIsFolder(n),names=rows.slice(0,5).map(r=>`«${escHtml(r.name)}»`).join(", ")+(rows.length>5?` ${i18n("и ещё")} ${rows.length-5}`:"");
  const where=folder?`${i18n("из папки")} «${escHtml(locName(n))}»`:`${i18n("от")} «${escHtml(lanIsArch(n)?locName(n):locName(n))}»`;
  const stop=folder?"":rows.map(r=>find(r.id)?.n).filter(Boolean).flatMap(d=>handOf(d,"ipsrv")?ipsrvCameras(d):[d]).filter(c=>camArchs(c).filter(x=>x.rec!=="none").length===1).length;
  askConfirm(folder?"Убрать из папки":"Отвязать от хранилища",`${i18n(folder?"Убрать":"Отвязать")} ${names} ${where}?`,
    folder?i18n("Устройства останутся в системе."):`${i18n("Запись в это хранилище остановится. Записанное видео хранится до конца глубины архива.")}${stop?` ${stop} ${i18n(plural(stop,"камера перестанет|камеры перестанут|камер перестанут"))} ${i18n("записывать видео. У них нет других хранилищ.")}`:""}`,
    folder?"Убрать":"Отвязать",()=>{
      const undo=lanSnap(rows.map(r=>r.id)),fold=folder?folderById(n.id):null,prev=fold?[...fold.items]:null;
      keys.forEach(k=>lan.sel.delete(k));
      rows.reduce((p,r)=>p.then(()=>lanUnbind(r.key)),Promise.resolve()).then(()=>{
        toastAction("lanunbind",`${i18n(folder?"Убрано":"Отвязано")}: ${rows.length}${folder?"":`. ${i18n("Отвязка в плане")}`}`,i18n("Отменить"),()=>{
          if(fold)folderSetItems(fold.id,prev).then(()=>{paint();toast(i18n("Возвращено"))}).catch(e=>toast(problemText(e)));
          else{undo();toast(i18n("Возвращено"))}
        },10000);
        paint();
      }).catch(e=>toast(problemText(e)));
    },{rawMsg:true});
}
function lanPick(key,on){
  if(key.startsWith("s:")){tsSet([key.slice(2)],on);return}
  if(on)lan.sel.add(key);else lan.sel.delete(key);gear();
}
// Шапка — «все на странице», над таблицей — «все N по фильтру».
function lanPickPage(on){
  const n=find(lan.owner)?.n;if(!n)return;
  lanSetRows(pageSlice("lan:"+n.id,lanFilter(lanRows(n))).filter(r=>lanCheckable(n,r)),on);
}
function lanPickAll(n,on){lanSetRows(lanFilter(lanRows(n)).filter(r=>lanCheckable(n,r)),on)}
function lanSort(k){
  if(lan.sort===k)lan.dir=-lan.dir;else{lan.sort=k;lan.dir=1}
  gear();
}
// Запрос и сброс отметок — сразу, перерисовка карточки — после паузы в наборе (typeLater)
function lanSetQ(v){lan.q=v;lan.sel.clear();resetPage("lan:"+lan.owner);const own=lan.owner;typeLater("lan",late=>{if(late&&lan.owner!==own)return;lanQPaint(late)},!String(v||"").trim())}
function lanQPaint(late){
  const back=typeFocused(late,"#lanQ");
  gear();
  if(back)requestAnimationFrame(()=>{const el=document.getElementById("lanQ");if(el){el.focus();el.setSelectionRange(el.value.length,el.value.length)}});
}
function lanSetChip(k){lan.chip=k;lan.sel.clear();resetPage("lan:"+lan.owner);gear()}
function lanSetArch(v){
  const prev=lan.arch;
  lan.arch=v||null;
  // Найденные, которым архив ещё не меняли вручную, следуют за выбором в шапке.
  lan.net.forEach(r=>{if(r.arch===prev)r.arch=lan.arch||""});
  gear();
}
function lanSetRec(v){
  const prev=lan.rec;
  lan.rec=v||"always";
  lan.net.forEach(r=>{if(r.record===prev)r.record=lan.rec});
  gear();
}
// «Вручную» и «Из файла» добавляют устройства: на домене openW() открыл бы мастер серверов,
// а у него нет состояния вкладок устройств (wizd.manual) — поэтому мастер устройств создаётся всегда.
function lanOpenWizard(t){openW.objNew=true;openW();openW.objNew=false;if(wizd.mode!=="device-add"){wizdSet(initDeviceWizard(addContext()))}setDeviceTab(t)}
// Куда и как писать — вопрос к «Писать сюда», поэтому поля стоят рядом с ним.
function lanTargetHtml(n,archOnly){
  const targets=lanTargets(n);
  const many=!lanIsArch(n);
  const archHtml=many
    ?comboHtml({src:"arch",ctx:{lan:n.id},value:lan.arch,on:["lanSetArch"],inline:false,lock:!targets.length,ph:i18n("нет архивов")})
    :`<input value="${escHtml(locName(n))}" readonly disabled>`;
  const recHtml=`<select ${onEv("change",["lanSetRec",onEv.value])} ${targets.length?"":"disabled"}>${
    (lanIsArch(n)?recModesOf(n):recModes().filter(([v])=>v!=="none")).map(([v,l])=>`<option value="${v}" ${v===lan.rec?"selected":""}>${i18n(l)}</option>`).join("")}</select>`;
  // У хранилища выбирать архив нечего — поле было бы его же именем.
  if(archOnly)return many?`<div class="lan-arch"><label>${i18n("Хранилище")}</label>${archHtml}</div>`:"";
  return`<div class="lan-arch"><label>${i18n("Режим записи")}</label>${recHtml}</div>`;
}
function lanBulkLabel(n){return lanIsDomain(n)?i18n("В домен"):lanIsFolder(n)?i18n("В папку"):i18n("В план")}
function lanUnbindChecked(){lanUnbindKeys(lanCheckedKeys())}
// ── Запись камеры в строке таблицы хранилища ──
// В строке нет кнопки «Писать сюда»: режим выбирают списком в столбце «Запись». Выбор режима сразу
// привязывает камеру (тост с «Отменить»), «Не пишет» — отвязывает с вопросом. Под списком — почему камера
// пишет: правило, детектор, расписание, другие хранилища; и предупреждение, если запись не начнётся.
function lanModeName(v){return i18n((REC_MODES_ALL.find(x=>x[0]===v)||[0,v])[1])}
// Хранилище строки: куда камера уже пишет из целей вкладки; иначе — куда её привяжут
function lanRowArch(n,r){
  const t=lanTargets(n),x=r.node?camArchs(r.node).find(y=>!y.ro&&y.rec!=="none"&&t.some(a=>a.id===y.arch)):null;
  return x?x.arch:(lanIsArch(n)?n.id:lan.arch);
}
// Строка хранилища у камеры только для чтения (ro): режим в ней задаёт сервер, таблица его не меняет
function lanRowRo(n,r){const aid=lanRowArch(n,r);return!!r.node&&camArchs(r.node).some(x=>x.arch===aid&&x.ro)}
function lanRowMode(n,r){
  if(r.bind!=="here"||!r.node)return"";
  const aid=lanRowArch(n,r),x=camArchs(r.node).find(y=>y.arch===aid);
  return x&&x.rec!=="none"?x.rec:"";
}
function lanRecCellHtml(n,r){
  if(!r.node||!handCam(r.node))return`<span class="lan-bind lan-bind-${r.bind}">${escHtml(r.bindText)}</span>`;
  const a=lanAction(n,r),cur=lanRowMode(n,r),aid=lanRowArch(n,r),ar=lanIsArch(n)?n:archById(aid);
  const off=lanRowRo(n,r)?i18n("Хранилище работает со всеми камерами сервера. Режим камеры здесь можно только читать."):r.bind!=="here"&&a.off?a.off:"";
  const opts=[["",r.bind==="other"?"Не пишет сюда":"Не пишет"],...(ar?recModesOf(ar):[])]
    .map(([v,l])=>`<option value="${v}" ${v===cur?"selected":""}>${i18n(l)}</option>`).join("");
  const sel=`<select class="lan-rec ${cur?"on":""} ${lanCamPending(r.node)?"pend":""}" ${off?`disabled data-tip="${escHtml(off)}"`:""} aria-label="${escHtml(i18n("Режим записи")+": "+r.name)}" ${onEv("click",onEv.stop)} ${onEv("change",["lanRecSet",`${r.key}`,onEv.value])}>${opts}</select>`;
  const pend=lanCamPending(r.node)?`<span class="tag plan-tag" data-tip="${i18n("Изменение не применено. Применить — кнопкой «Показать план» внизу.")}">${i18n("в плане")}</span>`:"";
  return`<div class="lan-rec-cell"><div class="lan-rec-line">${sel}${pend}</div>${lanRecWhyHtml(n,r,cur,aid,off)}</div>`;
}
// Длинный перечень в строке (больше трёх): первые два и кнопка «и ещё N», которая раскрывает весь перечень; «свернуть» — обратно.
// Раскрытые перечни помнятся по ключу (камера и что перечислено), пока открыта вкладка
const lanMoreOpen=new Set();
function lanMoreTog(k){lanSmooth(()=>{if(lanMoreOpen.has(k))lanMoreOpen.delete(k);else lanMoreOpen.add(k);gear()})}
function lanMore(k,items){
  if(items.length<=3)return items.join(", ");   // «и ещё 1» не короче самого пункта
  if(lanMoreOpen.has(k))return items.join(", ")+` <button type="button" class="lk lan-more" ${onEv("click",onEv.stop,["lanMoreTog",k])}>${i18n("свернуть")}</button>`;
  return items.slice(0,2).join(", ")+` <button type="button" class="lk lan-more" data-tip="${escHtml(i18n("Показать все"))}" ${onEv("click",onEv.stop,["lanMoreTog",k])}>${i18n("и ещё {n}").replace("{n}",items.length-2)}</button>`;
}
function lanRuleLinks(rs,k){return lanMore(k,rs.map(x=>`<button type="button" class="lk" ${onEv("click",onEv.stop,["ruleGoRule",x.id])}>«${escHtml(x.name)}»</button>`))}
function lanArchGo(id){pick(id);if(sel===id)hwFlashLanding()}
function lanRecWhyHtml(n,r,cur,aid,off){
  const c=r.node,out=[],warn=t=>`<div class="lan-why lan-why-warn">${lu("triangle-alert",12)} ${escHtml(t)}</div>`;
  if(off)out.push(`<div class="lan-why">${escHtml(off)}</div>`);
  if(cur&&!lanIsArch(n))out.push(`<div class="lan-why">${i18n("В хранилище")} «${escHtml(locName(archById(aid)))}»</div>`);
  let shown=[];
  if(cur==="always")out.push(`<div class="lan-why">${i18n("Пишет всё время, без условий.")}</div>`);
  if(cur==="motion"){
    const g=camRecGap(c,"motion"),ds=camRecMotionDets(c),rr=camRecMotionRules(c);shown=rr.map(x=>x.id);
    const newDet=ds.some(d=>!hwVer.has(d.id));
    const rn={имя:escHtml(camRecRuleName(c))};
    if(c._recRule&&!autoRulesOn())out.push(`<div class="lan-why lan-why-plan">${i18n("После «Применить» консоль создаст")} ${[newDet?i18n("детектор движения"):"",`${i18n("правило")} «${escHtml(camRecRuleName(c))}»`].filter(Boolean).join(` ${i18n("и")} `)}.</div>`);
    else if(c._recRule)out.push(`<div class="lan-why lan-why-plan">${bridgeT(newDet?"После «Применить» консоль создаст детектор движения, а сервер — правило «{имя}».":"После «Применить» сервер создаст правило «{имя}».",rn)}</div>`);
    else if(!g&&newDet)out.push(`<div class="lan-why lan-why-plan">${i18n("После «Применить» консоль создаст")} ${i18n("детектор движения")}.</div>`);
    else if(g&&g.k==="nodet")out.push(warn(g.text)+`<div class="lan-why"><button type="button" class="lk" ${onEv("click",onEv.stop,["lanDetsGo",c.id])}>${i18n("Открыть детекторы камеры")} →</button></div>`);
    else if(g)out.push(warn(g.text)+(camRecRuleOk()?`<div class="lan-why"><button type="button" class="btn s" ${onEv("click",onEv.stop,["lanRuleFix",c.id])}>${lu("plus",13)} ${i18n("Создать правило записи")}</button></div>`:""));
    else out.push(`<div class="lan-why">${i18n("Правило")} ${lanRuleLinks(rr,c.id+":mrule")} ${i18n("запускает запись, когда")} ${i18n(ds.length>1?"детекторы":"детектор")} ${lanMore(c.id+":det",ds.map(d=>`<button type="button" class="lk" ${onEv("click",onEv.stop,["lanDetGo",c.id,d.id])}>«${escHtml(detTitle(d))}»</button>`))} ${i18n(ds.length>1?"видят движение.":"видит движение.")}</div>`);
  }
  if(cur==="sched"){
    // Расписание выбирают прямо в строке: без него сервер не примет режим. Выбор — тоже строка плана
    const g=camRecGap(c,"sched"),sc=c.recordScheduleId?schById(c.recordScheduleId):null;
    const pick=lanSchedHtml(c);
    out.push(`<div class="lan-why lan-sch-line"><span>${i18n("Расписание")}</span>${pick}${sc?`<button type="button" class="lk" ${onEv("click",onEv.stop,["camRecSchOpen",sc.id])}>${i18n("Открыть")} →</button>`:""}</div>`);
    if(sc&&!g)out.push(`<div class="lan-why">${escHtml(schText(sc,true))}</div>`);
    if(g)out.push(warn(g.text));
  }
  if(cur==="replica")out.push(`<div class="lan-why">${i18n("Копирует записи с другого хранилища.")}</div>`);
  // Правила, которые тоже запускают запись этой камеры, — их видно, даже если режим другой
  const extra=camRecRuleList(c).filter(x=>x.rec&&!shown.includes(x.r.id)).map(x=>x.r);
  if(extra.length)out.push(`<div class="lan-why">${i18n(cur?"Ещё запускает запись":"Запись запускает")}: ${i18n(extra.length>1?"правила":"правило")} ${lanRuleLinks(extra,c.id+":rule")}</div>`);
  const others=camArchs(c).filter(x=>x.rec&&x.rec!=="none"&&x.arch!==aid&&archById(x.arch));
  if(others.length)out.push(`<div class="lan-why">${i18n(cur?"Ещё пишет в":"Пишет в")} ${lanMore(c.id+":arch",others.map(x=>`<button type="button" class="lk" ${onEv("click",onEv.stop,["lanArchGo",x.arch])}>«${escHtml(locName(archById(x.arch)))}»</button> (${lanModeName(x.rec).toLowerCase()})`))}${cur?"":`. ${i18n("Режим здесь добавит это хранилище, прежнее останется.")}`}</div>`);
  return out.join("");
}
// Все правки записи — черновик карточки хранилища (cardDraft.cams): строка «Не применено» внизу, «Показать план»,
// одно «Применить» на всё. Снимок камеры снимается до первой правки, «Сбросить» возвращает его.
function lanDraftCams(cams,mutate){
  setD(true);
  if(!cardDraft){toast(i18n("Консоль не может начать черновик на этой вкладке"));return false}
  const m=cardDraft.cams||(cardDraft.cams=new Map());
  cams.forEach(c=>{if(!m.has(c.id))m.set(c.id,cardClone(c))});
  lanSmooth(()=>{
    mutate();
    hwIdxDrop();treeMatchCache.clear();searchMatchCache.clear();
    paint();
  });
  return true;
}
// Камера в черновике и её записи отличаются от снимка
// Камера с правкой — та, у которой есть строки плана. Набор собирает lanCardBuild на каждую отрисовку
let lanPendIds=new Set();
function lanPendCollect(){lanPendIds=new Set(cardDraft?.cams?.size?cardDiff().filter(r=>r.node&&cardDraft.cams.has(r.node.id)).map(r=>r.node.id):[])}
function lanCamPending(c){return lanPendIds.has(c.id)}
// Плавность, как у «Прав» (accEffRowsFlip): строка с правкой меняет высоту плавно, строки ниже съезжают за ней,
// новые строки пояснения проявляются. Строки вне экрана не анимируем; prefers-reduced-motion отключает движение
function lanRowsSnap(){
  const m=new Map();
  document.querySelectorAll("#lanCard tr[data-lk]").forEach(tr=>{const c=tr.querySelector(".lan-rec-cell");
    m.set(tr.dataset.lk,{top:tr.getBoundingClientRect().top,h:c?c.getBoundingClientRect().height:0,why:new Set([...tr.querySelectorAll(".lan-why")].map(x=>x.textContent))})});
  return m;
}
function lanRowsFlip(m){
  if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  const ease="cubic-bezier(.2,.8,.3,1)",dur=260,vh=innerHeight;
  document.querySelectorAll("#lanCard tr[data-lk]").forEach(tr=>{
    const r=tr.getBoundingClientRect();if(r.bottom<0||r.top>vh||!tr.animate)return;
    const was=m.get(tr.dataset.lk);
    if(!was){tr.animate([{opacity:0},{opacity:1}],{duration:220,delay:60,easing:"ease-out",fill:"backwards"});return}
    if(Math.abs(was.top-r.top)>.5)tr.animate([{transform:`translateY(${was.top-r.top}px)`},{transform:"none"}],{duration:dur,easing:ease});
    const c=tr.querySelector(".lan-rec-cell");if(!c)return;
    const h=c.getBoundingClientRect().height;
    if(Math.abs(was.h-h)>1){c.style.overflow="hidden";c.animate([{height:`${was.h}px`},{height:`${h}px`}],{duration:dur,easing:ease}).onfinish=()=>{c.style.overflow=""}}
    c.querySelectorAll(".lan-why").forEach(w=>{if(!was.why.has(w.textContent))w.animate([{opacity:0},{opacity:1}],{duration:200,delay:120,easing:"ease-out",fill:"backwards"})});
  });
}
function lanSmooth(fn){const m=lanRowsSnap();fn();lanRowsFlip(m)}
// Режим v камер строк rows в хранилище строки; "" — не писать сюда
function lanDraftMode(n,rows,v){
  const jobs=rows.filter(r=>r.kind==="sys"&&r.node&&handCam(r.node)&&!lanRowRo(n,r)&&(r.bind==="here"||!lanAction(n,r).off)).map(r=>({c:r.node,aid:lanRowArch(n,r),here:r.bind==="here"}));
  if(!jobs.length){gear();return}
  // Режим, которого нет у хранилища строки, не ставим: сервер отказал бы всей операции
  const fits=(aid)=>!v||recModesOf(archById(aid)).some(([m])=>m===v);
  const tg=lanTargets(n).map(a=>a.id);
  lanDraftCams(jobs.map(j=>j.c),()=>jobs.forEach(({c,aid,here})=>{
    if(!aid||!fits(aid))return;
    // «Не пишет» у сервера — все его хранилища, как прежняя отвязка (lanUnbind)
    if(!v){if(here)camArchs(c).filter(x=>!x.ro&&(lanIsArch(n)?x.arch===aid:tg.includes(x.arch))).forEach(x=>camDropArch(c,x.arch))}
    else if(here)lanSetCamMode(c,aid,v);
    else{camAddArch(c,aid,v);if(handOf(n,"server")&&!c.srvId)setDevServer(c,n.id);bindArchServer(c)}
    // «По движению» — детектор и правило, как в карточке камеры; ушли с режима — убрать то, что консоль добавила
    camRecModeSet(c,{},v||"none");
    // Расписание и источник репликации — по строкам хранилищ, как в карточке камеры (camArchRowSet)
    camReplicaSync(c);
    // Вернули как было — камера снова как в снимке: без сервера и расписания, которые подставила привязка
    const snap=cardDraft.cams.get(c.id),key=x=>JSON.stringify(camArchs(x).map(y=>[y.arch,y.rec,y.stream||""]));
    if(snap&&key(c)===key(snap))cardRestoreNode(c,snap);
  }));
}
function lanRecSet(key,v){
  const n=find(lan.owner)?.n;if(!n)return;
  const r=lanRowByKey(n,key);if(!r)return;
  lanDraftMode(n,[r],v);
}
function lanSetCamMode(c,aid,v){
  if(c.arch===aid){c.rec=v;return}
  const x=(c.archx||[]).find(y=>y.arch===aid);if(x)x.rec=v;
}
function lanRuleFix(id){const c=find(id)?.n;if(c)lanDraftCams([c],()=>{camRecMotionBind(c,camMotionDetEnsure(c));camRecRuleEnsure(c)})}
// Список расписаний — как recSchedHtml карточки камеры, но выбор идёт в черновик хранилища (lanSchedPick)
function lanSchedHtml(c){
  const cur=c.recordScheduleId&&schById(c.recordScheduleId)?c.recordScheduleId:"";
  return`<select class="lan-sch" aria-label="${i18n("Расписание записи")}" data-tip="${escHtml(schById(cur)?.name||"")}" ${onEv("click",onEv.stop)} ${onEv("change",["lanSchedPick",`${c.id}`,onEv.value])}>${cur?"":`<option value="" selected disabled>${i18n("Выбрать расписание…")}</option>`}${recSchedules().map(s=>`<option value="${escHtml(s.id)}" ${s.id===cur?"selected":""}>${escHtml(s.name)}</option>`).join("")}${can("createSchedule")?`<option value="__new">${i18n("Новое расписание…")}</option>`:""}</select>`;
}
// Расписание записи камеры из строки таблицы — в черновик хранилища; «Новое расписание…» — окно расписания
function lanSchedPick(id,v){
  const c=find(id)?.n;if(!c)return;
  if(v!=="__new"){lanDraftCams([c],()=>{c.recordScheduleId=v});return}
  const d=schBlank({name:`${i18n("Запись")} — ${locName(c)}`});
  schDlgOpen(d.id,{draft:d,isNew:true,onSave:sid=>{const m=find(id)?.n;if(m)lanDraftCams([m],()=>{m.recordScheduleId=sid});else paint()}});paint();
}
// Переход по ссылке: pick спросит о черновике хранилища и откроет камеру сразу на «Детекторах»; моргает — только если пришли
function lanDetsGo(id){pick(id,{tab:"det"});if(sel===id)hwFlashLanding()}
function lanDetGo(id,detId){pick(id,{tab:"det"});if(sel===id){detSelSet(detId);gear();hwFlashLanding()}}
// Режим отмеченных: общий, если у всех один, иначе null — «разные»
function lanSelMode(n,rows){const ms=[...new Set(rows.map(r=>lanRowMode(n,r)))];return ms.length===1?ms[0]:null}
function lanSelSet(v){
  const n=find(lan.owner)?.n;if(!n)return;
  if(v==="_mixed"){gear();return}
  lanDraftMode(n,lanFilter(lanRows(n)).filter(lanChecked),v);
}
// Полоса над таблицей стоит всегда и одной высоты: отметка строк меняет только её содержимое, список не сдвигается
function lanSelBarHtml(n,selRows,total){
  if(!total)return"";
  if(!selRows.length)return`<div class="lan-sel lan-sel-idle">${lu("info",13)} ${i18n("Отметьте камеры, чтобы задать режим записи сразу нескольким. Изменения попадут в план.")}</div>`;
  const cams=selRows.filter(r=>r.kind==="sys"&&r.node&&handCam(r.node)),cur=cams.length?lanSelMode(n,cams):null;
  const nets=selRows.filter(r=>r.kind==="net"&&lanAction(n,r).pri).length;
  // Режимы, которые есть у хранилищ всех отмеченных камер
  const archs=[...new Set(cams.map(r=>lanRowArch(n,r)).filter(Boolean))];
  const modes=archs.length?recModesOf(archById(archs[0])).filter(([m])=>archs.every(a=>recModesOf(archById(a)).some(([x])=>x===m))):[];
  const opts=[...(cur===null?[["_mixed","Разные режимы"]]:[]),["","Не пишет"],...modes].map(([v,l])=>`<option value="${v}" ${(cur===null?v==="_mixed":v===cur)?"selected":""}>${i18n(l)}</option>`).join("");
  const all=selRows.length<total?` · <button type="button" class="lk lk-act" ${onEv("click",["lanPickAllOwner",true])}>${i18n("Отметить все")} ${total}</button>`:"";
  return`<div class="lan-sel"><span><b>${i18n("Отмечено")}: ${selRows.length}</b> ${i18n("из")} ${total}${all} · <button type="button" class="lk lk-act" ${onEv("click",["lanPickAllOwner",false])}>${i18n("Снять")}</button></span>
    <label class="lan-sel-l">${i18n("Режим записи")}</label><select class="lan-rec" ${cams.length?"":"disabled"} ${onEv("change",["lanSelSet",onEv.value])}>${opts}</select>
    ${nets?`<button type="button" class="btn s" ${onEv("click",["lanBulk"])}>${i18n("В план")} (${nets})</button>`:""}
    <span class="lan-sel-note">${i18n(cams.length?"Режим сразу меняется в строках. Применить — кнопкой «Показать план» внизу.":"Устройства, которых нет в системе, сначала попадают в план добавления.")}</span></div>`;
}
// ── Параметры записи камеры в строке таблицы хранилища ──
// Строка показывает запись пары «камера × хранилище строки» (lanRowArch): поток, предзапись, срок, прореживание, дни записи.
// Камера сюда не пишет — параметров нет, в ячейках прочерк. Значения правят прямо в строке: черновик хранилища,
// как режим записи. Строку хранилища, которую задаёт сервер (ro), строка только показывает.
// Прореживание — decimation камеры и строки extraArchives, дни записи — depthDays (профиль vms.camera/1 1.3)
const LAN_REC_SORT=new Set(["stream","pre","ret","dec","days"]);
// Значения — как прореживание привязки камеры к архиву в Axxon One: по опорным кадрам или 1 кадр в 20–240 с
const LAN_DEC=[["","Нет"],["keyframes","Ключевые кадры"],...[20,30,60,120,240].map(n=>[`${n}s`,`1 кадр / ${n} с`])];
function lanRowX(n,r){
  if(!r.node||!handCam(r.node)||r.bind!=="here")return null;
  const aid=lanRowArch(n,r);
  return camArchs(r.node).find(y=>y.arch===aid&&y.rec&&y.rec!=="none")||null;
}
function lanRecVals(n,r){
  const x=lanRowX(n,r);if(!x)return{stream:"",pre:"",ret:"",dec:"",days:null,sk:null};
  const c=r.node,a=archById(x.arch);
  const pre=x.rec==="replica"?"":(x.pre??(x.main?5:c.pre??5));
  const ret=x.retentionDays??a?.days??0;
  const stream=camStreams(c).find(s=>s.id===(x.stream||camStreams(c)[0].id))?.name||x.stream||"";
  const dec=x.decimation||"",days=x.depthDays??null;
  // Ключи сортировки: срок 0 — без ограничения, то есть больше любого числа; прореживание — по силе, от «Нет»;
  // дней записи сервер не назвал — в конце, как камера без записи
  const sk={stream,pre:pre===""?null:pre,ret:ret||Infinity,dec:LAN_DEC.findIndex(d=>d[0]===dec),days};
  return{stream,pre,ret,dec,days,sk};
}
function lanRecRowCells(n,r){
  if(!r.sk&&r.sk!==null)Object.assign(r,lanRecVals(n,r));
  const nameTd=`<td><span class="lan-name">${hlText(r.name,lan.q)}</span><span class="lan-sub">${r.nvr?`${i18n("канал")} ${escHtml(r.ch)} · ${escHtml(r.nvrName)} · ${hlText(r.ip,lan.q)}`:[hlText(r.ip,lan.q),escHtml(r.model)].filter(Boolean).join(" · ")}</span></td>`;
  const recTd=`<td>${lanRecCellHtml(n,r)}</td>`;
  const x=lanRowX(n,r),dash=`<span class="lan-na">—</span>`;
  if(!x)return nameTd+recTd+`<td>${dash}</td><td>${dash}</td><td>${dash}</td><td>${dash}</td><td>${dash}</td>`;
  const c=r.node,a=archById(x.arch),ro=x.ro||lanRowRo(n,r),edit=!ro,k=`${r.key}`;
  // Меньше суток — «меньше суток», дальше — целые дни
  const d=r.days,days=d==null?dash:`<span class="lan-num">${d<1?i18n("меньше суток"):`${Math.floor(d)} ${i18n(plural(Math.floor(d),"день|дня|дней"))}`}</span>`;
  const decName=i18n((LAN_DEC.find(d=>d[0]===r.dec)||LAN_DEC[0])[1]);
  // Профиль камеры ниже 1.3 прореживания не знает: ячейка пустая, правки нет
  const decOff=nodeFieldOff(c,"decimation");
  if(!edit){
    return nameTd+recTd+`<td>${escHtml(r.stream)}</td>
      <td class="lan-numc">${r.pre===""?dash:`${r.pre} ${i18n("с")}`}</td>
      <td class="lan-numc">${r.ret?`${r.ret} ${i18n("дн.")}`:i18n("без огр.")}${x.retentionDays==null&&a?`<span class="lan-sub2">${i18n("как у хранилища")}</span>`:""}</td>
      <td>${decOff?dash:decName}</td><td class="lan-numc">${days}</td>`;
  }
  const streams=camStreams(c),cur=x.stream||streams[0].id;
  const stop=onEv("click",onEv.stop);
  const sel=`<select class="lan-cell-in" data-tip="${escHtml(r.stream)}" aria-label="${escHtml(i18n("Поток записи")+": "+r.name)}" ${x.rec==="replica"?"disabled":""} ${stop} ${onEv("change",["lanParamSet",k,"stream",onEv.value])}>${streams.map(s=>`<option value="${escHtml(s.id)}" ${s.id===cur?"selected":""}>${escHtml(s.name)}</option>`).join("")}</select>`;
  const num=(f,v,ph,max,lab)=>`<input type="number" class="lan-cell-in lan-cell-num" min="0" step="1" ${max?`max="${max}"`:""} value="${v??""}" placeholder="${escHtml(ph)}" aria-label="${escHtml(i18n(lab)+": "+r.name)}" ${stop} ${onEv("change",["lanParamSet",k,f,onEv.value])}>`;
  const unit=t=>`<span class="lan-unit">${i18n(t)}</span>`;
  const pre=x.rec==="replica"?dash:num("pre",x.pre??"",String(x.main?5:c.pre??5),30,"Предзапись, с")+unit("с");
  const ret=num("retentionDays",x.retentionDays,a?String(a.days??""):"","","Срок, дней")+unit("дн.")+(x.retentionDays==null&&a?`<span class="lan-sub2">${i18n("как у хранилища")}</span>`:"");
  const dec=`<select class="lan-cell-in" data-tip="${escHtml(decName)}" aria-label="${escHtml(i18n("Прореживание")+": "+r.name)}" ${stop} ${onEv("change",["lanParamSet",k,"decimation",onEv.value])}>${LAN_DEC.map(([v,l])=>`<option value="${v}" ${v===r.dec?"selected":""}>${i18n(l)}</option>`).join("")}</select>`;
  // Промах мимо поля в ячейке правки не открывает камеру: клик по ячейке остаётся в ней
  const td=h=>`<td class="lan-edit-td" ${stop}>${h}</td>`;
  return nameTd+recTd+td(sel)+td(pre)+td(ret)+(decOff?`<td>${dash}</td>`:td(dec))+`<td class="lan-numc">${days}</td>`;
}
// Правка в строке — та же строка камеры, что в карточке камеры (camArchRowSet), но в черновик хранилища
function lanParamSet(key,f,v){
  const n=find(lan.owner)?.n;if(!n)return;
  const r=lanRowByKey(n,key);if(!r)return;
  const x=lanRowX(n,r);if(!x)return;
  const c=r.node;
  // Значение не изменилось — черновика нет
  const val=f==="stream"||f==="decimation"||v===""?v:Math.max(0,Math.round(Number(v))||0);
  if(String(x[f]??"")===String(val))return;
  lanDraftCams([c],()=>{
    const row=c.arch===x.arch?c:(c.archx||[]).find(y=>y.arch===x.arch);if(!row)return;
    if(val==="")delete row[f];
    else row[f]=val;
    // Копия с этого хранилища забирает его поток — как camArchRowSet в карточке камеры
    if(f==="stream")camReplicaSync(c);
  });
}
// Не камера в таблице сервера: имя, тип и адрес; записи у неё нет — в её столбцах прочерки
function lanSrvOtherRow(n,r){
  if(handCam(r.node))return"";
  const dash=`<td><span class="lan-na">—</span></td>`;
  return`<td><span class="lan-name">${hlText(r.name,lan.q)}</span><span class="lan-sub">${[escHtml(r.tlab||""),hlText(r.ip,lan.q),escHtml([r.vendor,r.model].filter(Boolean).join(" "))].filter(Boolean).join(" · ")}</span></td>`+dash.repeat(LAN_REC_COLS.length-1);
}
function lanSysRowHtml(n,r){
  if(lanCamsView(n))return lanCamsRowHtml(n,r);
  const a=lanAction(n,r);
  const btn=a.off
    ?`<button type="button" class="btn s" disabled data-tip="${escHtml(a.off)}">${lanBulkLabel(n)}</button>`
    :`<button type="button" class="btn s ${a.pri?"pri":""}" ${a.tip?`data-tip="${escHtml(a.tip)}"`:""} ${onEv("click",onEv.stop,a.fn)}>${a.label}</button>`;
  const chk=lanCheckable(n,r)
    ?`<input type="checkbox" class="ts-chk" ${lanChecked(r)?"checked":""} aria-label="${escHtml(r.name)}" ${onEv("click",onEv.stop)} ${onEv("change",["lanPick",`${r.key}`,onEv.checked])}>`:"";
  return`<tr class="gtbl-r lan-r ${r.nvr?"lan-r-nvr":""} ${lanChecked(r)?"ts-on":""}" data-lk="${escHtml(r.key)}" ${onEv("click",["pick",`${r.id}`])}>
    <td class="lan-chk">${chk}</td>
    ${lanIsPlace(n)?"":lanSrvOtherRow(n,r)||lanRecRowCells(n,r)}${lanIsPlace(n)?`<td><span class="lan-name">${hlText(r.name,lan.q)}</span><span class="lan-sub">${escHtml(r.nvr?`${i18n("канал")} ${r.ch} · ${r.nvrName}`:[r.vendor,r.model].filter(Boolean).join(" · "))}</span></td>
    <td>${r.nvr?`<span class="tag tag-ch" data-tip="${i18n("Своего IP нет. Видео идёт через регистратор")} ${escHtml(r.ip)}">${i18n("кан.")} ${escHtml(r.ch)}</span> <span class="lan-ip-via">${i18n("через")} ${hlText(r.ip,lan.q)}</span>`:hlText(r.ip,lan.q)}</td><td>${hlText(r.mac,lan.q)}</td>
    <td>${hlText(r.vendor,lan.q)}</td><td>${hlText(r.model,lan.q)}</td>
    <td><span class="lan-bind lan-bind-${r.bind}">${escHtml(r.bindText)}</span></td>`:""}
    <td class="lan-act">${lanIsPlace(n)?btn:""}</td></tr>`;
}
function lanNetRowHtml(n,r){
  const src=lanNetRow(r.key);if(!src)return"";
  const a=lanAction(n,r);
  const btn=src.planned
    ?`<span class="tag plan-tag">${i18n("В плане")}</span><button type="button" class="lk lk-act" ${onEv("click",["planRemove",`${src.planned}`])}>${i18n("Убрать")}</button>`
    :a.off
    ?`<button type="button" class="btn s" disabled data-tip="${escHtml(a.off)}">${lanBulkLabel(n)}</button>`
    :`<button type="button" class="btn pri s" ${onEv("click",a.fn)}>${a.label}</button>`;
  return`<tr class="lan-net" data-lk="${escHtml(r.key)}"><td colspan="${lanCols(n).length+2}">
    <div class="dev-result"><div class="dev-result-main">
      <input type="checkbox" class="ts-chk" ${lan.sel.has(r.key)?"checked":""} ${a.off?`disabled data-tip="${escHtml(a.off)}"`:""} aria-label="${escHtml(i18n("Выбрать")+" "+r.ip)}" ${onEv("click",onEv.stop)} ${onEv("change",["lanPick",`${r.key}`,onEv.checked])}>
      <span class="dev-dot ${escHtml(src.status||"")}" data-tip="${escHtml(i18n(DEVICE_STATUS_LABELS[src.status]||""))}"></span>
      ${deviceResultCard(src)}
      <div class="dev-actions"><span class="lan-bind lan-bind-none">${i18n("Нет в системе")}</span>${btn}</div>
    </div></div></td></tr>`;
}
function lanPickAllOwner(on){lanPickAll(find(lan.owner).n,on)}
// Таблице нужен свой мастер, пока она строится; открытый ящик остаётся хозяином wizd и после неё
function lanCardHtml(n){
  const keep=planInDrawer()?wizd:null;
  try{return lanCardBuild(n)}finally{if(keep)wizdSet(keep)}
}
function lanCardBuild(n){
  lanEnsure(n);lanWizard(n);lanPendCollect();
  const key="lan:"+n.id;
  const all=lanRows(n),found=lanFilter(all);
  // Страницу режем только под таблицей: «выбрать все» и счётчик отмеченных
  // говорят про весь отбор, а не про текущую страницу.
  const rows=pageSlice(key,found);
  const counts={};LAN_CHIPS.forEach(([k])=>counts[k]=k==="all"?all.length:all.filter(r=>(r.fbind||r.bind)===k).length);
  // Отмечают и тех, кого привязать, и тех, кого отвязать: кнопок две.
  // Отметка строк системы — та же, что в дереве: отмеченное здесь можно
  // править группой, а отмеченное в дереве — привязать здесь.
  const pageCk=rows.filter(r=>lanCheckable(n,r)),allCk=found.filter(r=>lanCheckable(n,r));
  const pagePicked=pageCk.filter(lanChecked).length,allPicked=allCk.filter(lanChecked).length;
  // У хранилища и сервера полоса говорит об отмеченных в текущем отборе: к ним применяются её режим и «Снять»
  const selRows=(lanIsPlace(n)?all:found).filter(lanChecked);
  const nBind=selRows.filter(r=>lanAction(n,r).pri).length,nUnbind=selRows.filter(r=>lanAction(n,r).unbind).length;
  // Сперва выбирают, на что смотреть, и только потом ищут внутри этого —
  // поэтому чипы стоят выше строки поиска.
  const rec=!lanIsPlace(n),REC_CHIP=LAN_REC_LAB;
  const srvTab=lanSrvTab(n),facetTab=lanFacetTab(n);
  if(facetTab)lanDevEnsure(n);
  const camsV=lanCamsView(n);
  if(camsV)lanStreamsEnsure(n);
  // Сервер и домен: один блок отбора, как в «Применить к…»; архив и папка — чипы состояния
  const chipsHtml=facetTab?"":`<div class="lan-chips">${LAN_CHIPS.map(([k,l])=>`<button type="button" class="stchip ${lan.chip===k?"on":""}" ${onEv("click",["lanSetChip",`${k}`])}><span class="stchip-lab">${i18n(rec&&REC_CHIP[k]||l)}</span><span class="stchip-cnt">${counts[k]}</span></button>`).join("")}</div>`;
  const fitems=facetTab?lanFilter(all,true):[];
  const scopeHtml=facetTab?scopeBlockHtml({cls:"lan-scope",dims:lanDims(n),items:fitems,f:lan.vf,setFn:"lanFacetSet",more:lan.vmore,moreFn:"lanFacetMore",clearFn:"lanFacetClear",max:4,total:fitems.length,shown:found.length,of:srvTab?all.filter(r=>r.kind==="sys"&&r.node&&handCam(r.node)).length:all.length,q:lan.q.trim()}):chipsHtml;
  const head=`${scopeHtml}
  <div class="lan-bar">
    <div class="sq lan-sq">
      <span class="sq-lead" aria-hidden="true">${lu("funnel")}</span>
      <input id="lanQ" value="${escHtml(lan.q)}" placeholder="${i18n("Имя, IP, MAC, производитель, модель…")}" ${onEv("input",["lanSetQ",onEv.value])} autocomplete="off">
      <button type="button" class="sq-clear ${lan.q.trim()?"":"hide"}" data-tip="${i18n("Очистить")}" ${onEv("click",["lanSetQ",""])}>${lu("x")}</button>
    </div>
    ${srvTab?lanViewHtml(n,all):""}
    ${lanIsPlace(n)||lanIsArch(n)||camsV?"":lanTargetHtml(n,true)}
    ${can("startDiscovery")&&!srvTab?`<button type="button" class="btn s" ${onEv("click",["lanRefresh"])}>${i18n("Обновить")}</button>`:""}
    ${srvTab?`<button type="button" class="btn s" data-lan-csv ${camsV&&lanStreamRd.get(n.id)==="busy"?`data-loading aria-busy="true" aria-disabled="true" data-tip="${escHtml(i18n("Консоль читает потоки камер…"))}"`:""} ${onEv("click",["lanSaveCsv"])}>${i18n("Сохранить в CSV")}</button>`:""}
    ${lanIsPlace(n)?`<button type="button" class="btn pri s" ${onEv("click",["lanBulk"])} ${nBind?"":"disabled"}>${lanBulkLabel(n)} (${nBind})</button>
    ${lanHasUnbind(n)?`<button type="button" class="btn s" ${onEv("click",["lanUnbindChecked"])} ${nUnbind?"":"disabled"}>${i18n(lanIsFolder(n)?"Убрать":"Отвязать")} (${nUnbind})</button>`:""}`:""}
  </div>${lanIsPlace(n)||camsV?"":lanSelBarHtml(n,selRows,allCk.length)}`;
  const th=lanCols(n).map(([k,l])=>`<th class="lan-th lan-th-${k} ${lan.sort===k?"on":""}"${camsV?colThStyle("cams",k):""} ${k==="days"?`data-tip="${escHtml(i18n("Сколько дней записи камеры есть в этом хранилище сейчас"))}"`:""} ${onEv("click",["lanSort",`${k}`])}><span class="gtbl-th-txt">${camsV?devColLabel(k,true):i18n(k==="bind"&&!lanIsPlace(n)?"Запись":k==="name"&&srvTab?"Камера":l)}${lan.sort===k?(lan.dir>0?lu("arrow-up",12):lu("arrow-down",12)):""}</span>${camsV?colHandleHtml(k,devColLabel(k,true)):""}</th>`).join("");
  const body=rows.length?rows.map((r,i)=>(camsV&&lan.grp&&(!i||devGroupVal(r,lan.grp)!==devGroupVal(rows[i-1],lan.grp))?lanGroupHeadHtml(n,r,found):"")+(r.nvr&&r.nvr!==rows[i-1]?.nvr&&!srvTab?lanNvrHeadHtml(n,r.nvr,found):"")+(r.kind==="net"?lanNetRowHtml(n,r):lanSysRowHtml(n,r))).join("")
    // Пока опрос идёт, пустая таблица — это не ответ «ничего нет», а «ещё не
    // дошло»; говорить об этом надо разными словами.
    :`<tr><td class="empty" colspan="${lanCols(n).length+2}">${lan.chip==="here"&&!lan.q.trim()&&!lanIsPlace(n)
      ?`${i18n("Пока никто не записывает сюда видео.")} ${i18n("Привязать:")} <button type="button" class="lk" ${onEv("click",["lanSetChip","free"])}>${i18n("свободные")} (${counts.free})</button> · <button type="button" class="lk" ${onEv("click",["lanSetChip","other"])}>${i18n("пишущие в другое хранилище")} (${counts.other})</button>`
      :lan.state==="searching"&&!srvTab
      ?`${i18n("Идёт поиск в сети")}… ${lan.progress}%`
      :i18n("Ничего не найдено")}</td></tr>`;
  const pageOn=pageCk.length>0&&pagePicked===pageCk.length;
  // У хранилища и сервера «Отмечено N из M» стоит в полосе над таблицей (lanSelBarHtml): отдельная строка сдвигала бы список
  const banner=lanIsPlace(n)?tsBannerHtml(allPicked,pageCk.length,allCk.length,pageOn,"lanPickAllOwner(true)","lanPickAllOwner(false)"):"";
  const table=`${banner}<div class="lan-wrap"><table class="gtbl-cams lan-tbl ${lanIsPlace(n)||camsV?"":"lan-tbl-rec"} ${camsV?"lan-tbl-cams"+colTblCls("cams"):""}"${camsV?colTblStyle("cams",true):""}>
    <thead><tr class="gtbl-h"><th class="lan-chk"><input type="checkbox" class="ts-chk" ${pageOn?"checked":""} ${pagePicked&&!pageOn?'data-ind="1"':""} ${pageCk.length?"":"disabled"} data-tip="${i18n("Все на странице")}" aria-label="${i18n("Отметить все на странице")}" ${onEv("change",["lanPickPage",onEv.checked])}></th>${th}<th></th></tr></thead>
    <tbody>${body}</tbody></table></div>
  <div class="tfoot">
    ${pagerHtml(key,found.length,"lan",srvTab?"камера|камеры|камер":"устройство|устройства|устройств")}
    ${lan.state==="searching"&&!srvTab?`<span class="sub">${i18n("идёт поиск в сети")} ${lan.progress}%</span>`:""}
    ${camsV?lanStreamsNote(n):""}
    ${camsV?colResetHtml("cams"):""}
    <button type="button" class="btn s" ${onEv("click",["lanReset"])} ${lan.q.trim()||lan.chip!=="all"||lanFacetOn()?"":"disabled"}>${i18n("Сбросить фильтр")}</button>
  </div>`;
  // Заголовка у карточки нет: закладка уже названа, а «запись в этот архив»
  // написано на кнопках в строке под ней.
  return`<div class="card" id="lanCard">${srvTab&&!camsV?`<div class="ch">${i18n("Запись камер сервера")}</div>`:""}<div class="cb">${lanNoCamHtml(n)}${head}${table}${lanDomNoteHtml(n)}</div></div>`;
}
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({clearTblFilt,colReset,copyChip,flSaveCsv,lanArchGo,lanBindKeys,lanBulk,lanDetGo,lanDetsGo,lanGroupSet,
  lanMoreTog,lanParamSet,lanPick,lanPickAllOwner,lanPickNvr,lanPickPage,lanRecSet,lanRefresh,lanRuleFix,lanSaveCsv,
  lanSchedPick,lanSelSet,lanSetArch,lanSetChip,lanSetQ,lanSetRec,lanSort,lanStreamsRetry,lanUnbindChecked,
  lanUnbindKeys,listSetQ,setTblFilt});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,detSelSet,DEVICE_CSV_SPEC,DEVICE_STATUS_LABELS,i18n,ic,IPSUB,LB,locName,lu,onEv,onListen,onReg,onStart,
  searchMatchCache,sel,sys,tblFilt,treeMatchCache,typeFocused,typeLater,uiLang} from "./boot.js";
import {API,can,domains,handCam,handOf,hwVer,LIM,servers,textOf} from "./data-kinds.js";
import {devicesMutate,folderSetItems,nodeFieldOff,problemText,unitProps} from "./schema-forms.js";
import {bridgeT} from "./subsystem-pages.js";
import {arch,archById,archDomainId,archMainOk,archRowOk,archServer,bindArchServer,camAddArch,camArchs,camDropArch,
  deviceDomain,devicePool,domainFolders,flatFolders,folderById,folderDomain,folderFullName,folderPath,folderPathName,
  foldersOfDevice,SERVER_DOMAIN,serverArchives,setDevServer} from "./system-model.js";
import {cameraTreeServer,domainOf,find,hwIdxDrop,ipsrvCameraVideoChannel,ipsrvOwnerNode,isUnallocated,serverById,srv,
  walk} from "./automation-server.js";
import {cardClone,cardDiff,cardDraft,cardRestoreNode,domainById} from "./drafts.js";
import {addContext,isSvc} from "./net-poll.js";
import {askConfirm,escHtml,hlText,matchWords,queryWords,setD,toast} from "./nav-toasts.js";
import {hwFlashLanding,pick,restoreView,viewState} from "./tree.js";
import {canMultiPick} from "./tree-rows.js";
import {bdg,card} from "./export-template.js";
import {candRow,discStart,found} from "./tree-slices.js";
import {gear,tableNode} from "./card-tabs.js";
import {pageRepaint,pagerHtml,pageSlice,pgAvg,plural,resetPage} from "./pager.js";
import {acfaTableHtml,LAN_REC_LAB,lanDevEnsure,lanDims,lanDomNoteHtml,lanFacetOn,lanFacetTab,lanFacetVals,
  lanNoCamHtml,lanSrvTab} from "./devices.js";
import {detTitle,fl,flFound,flHolder,flSt} from "./folders.js";
import {facetHit,scopeBlockHtml} from "./detectors.js";
import {camStreams} from "./video.js";
import {chipsHtml,lanTabOpen} from "./server-props.js";
import {ruleIdxDrop} from "./rules.js";
import {schBlank,schById,schDlgOpen,schText} from "./schedules-modes.js";
import {initDeviceWizard,setDeviceTab,stopDeviceSearch,wizd,wizdSet,ws} from "./journal.js";
import {REC_MODES_ALL,recModes,recModesOf} from "./found-filter.js";
import {archChoicesFor,autoRulesOn,camMotionDetEnsure,camRecGap,camRecModeSet,camRecMotionBind,camRecMotionDets,
  camRecMotionRules,camRecRuleEnsure,camRecRuleList,camRecRuleName,camRecRuleOk,camReplicaSync,edgeStorage,
  ipsrvCameras,recSchedules} from "./storage.js";
import {deviceIdentifierValue,deviceResultCard} from "./device-add.js";
import {comboHtml} from "./combo.js";
import {planAddedText,planFromLan,planInDrawer,planRemark,planRepaint} from "./device-plan.js";
import {openW,renderDeviceWizard} from "./add-wizard.js";
import {paint} from "./paint.js";
import {blockedId,tsBannerHtml,tsFixInd,tsOn,tsSet} from "./shell.js";
import {modelOf,serverNameOf} from "./bulk-ops.js";
import {toastAction} from "./queue.js";
export {buildDeviceCsvText,childListCard,clearTblFilt,COL_ACT,COL_CHK,COL_DEF,COL_MAX,COL_MIN,COL_STEP,COL_STEP_BIG,
  colApply,colEnsure,colFit,colHandleHtml,colKind,colMin,colReset,colResetHtml,colSet,colSync,colTblCls,colTblStyle,
  colThStyle,colUser,colW,copyChip,copyChipHtml,csvEscapeCell,DEV_COLS,DEV_FOLDER_COLS,DEV_GROUPS,DEV_VIEW_CAMS,
  devCellHtml,devColLabel,devCsvRowsText,devGroupVal,deviceCsvHeaders,deviceCsvLineFromObject,devSortCmp,devStreamBy,
  devStreamTxt,exportRowsCsv,flSaveCsv,foundFieldsRepaint,IC_FIND,lan,LAN_CHIPS,LAN_COLS,LAN_DEC,LAN_HW,LAN_REC_COLS,
  LAN_REC_SORT,lanAction,lanArchGo,lanBind,lanBindKeys,lanBindOf,lanBulk,lanBulkLabel,lanCamPending,lanCamsRowHtml,
  lanCamsView,lanCardBuild,lanCardHtml,lanCheckable,lanChecked,lanCheckedKeys,lanCols,lanDetGo,lanDetsGo,lanDomainOf,
  lanDraftCams,lanDraftMode,lanEnsure,lanFarServer,lanFilter,lanForTab,lanGroupHeadHtml,lanGroupSet,lanHasUnbind,
  lanHwDev,lanHwServer,lanInScope,lanIsArch,lanIsDomain,lanIsFolder,lanIsPlace,lanModeName,lanMore,lanMoreOpen,
  lanMoreTog,lanNetRow,lanNetRowHtml,lanNvrHeadHtml,lanOpenWizard,lanParamSet,lanPendCollect,lanPendIds,lanPick,
  lanPickable,lanPickAll,lanPickAllOwner,lanPickNvr,lanPickPage,lanPrefill,lanQPaint,lanRecCellHtml,lanRecRowCells,
  lanRecSet,lanRecVals,lanRecWhyHtml,lanRefresh,lanRepaint,lanRowArch,lanRowByKey,lanRowMode,lanRowRo,lanRows,
  lanRowsFlip,lanRowsSnap,lanRowX,lanRuleFix,lanRuleLinks,lanSaveCsv,lanSchedHtml,lanSchedPick,lanSearch,lanSeen,
  lanSelBarHtml,lanSelMode,lanSelSet,lanSetArch,lanSetCamMode,lanSetChip,lanSetQ,lanSetRec,lanSetRows,lanSmooth,
  lanSnap,lanSort,lanSrvKbds,lanSrvOtherRow,lanStopSearch,lanStreamRd,lanStreamsEnsure,lanStreamsNote,lanStreamsRetry,
  lanStreamTok,lanSysDevices,lanSysRowHtml,lanTargetHtml,lanTargets,lanUnbind,lanUnbindChecked,lanUnbindKeys,
  lanVideoDev,lanViewHtml,lanWizard,legacyClipboard,listBodyHtml,listCard,listFound,listQ,listSearchHtml,listSetQ,
  matchTbl,nodeOffByField,periphStateWord,repaintTbl,resolveGroupIdFromName,setTblFilt,tblFiltPaint,tblPageKey,
  writeClipboard};
