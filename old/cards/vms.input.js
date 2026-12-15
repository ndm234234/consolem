// ── Карточка пульта CCTV (vms.input/1) ──
// Ручной экран «kbd»: вкладки «Подключение» (сервер, модель, порт, состояние) и «Кнопки» (раскладка, каталог действий,
// поиск, сброс). Модель привязок (kbBind, kbCatalog, kbDefault, kbS), строки плана и ошибки проверки (kbPlanRows,
// kbErrText), захват клавиш (kbOnKey, kbCapOff — их зовёт pick) и мастер добавления пульта (kbWiz…) — в ядре. Из ядра
// карточка берёт только имена tools/cards_api.json (долг — tools/cards.allow.json); ядро обращается к ней только через
// cardRegister в конце файла. Без этого файла пульт показывает форма по схеме.
// ── Карточка пульта CCTV: Пульт CCTV (профиль vms.input/1): объект сервера, карточка «Подключение» и «Кнопки» (прототип 118, пробелы A17 и F18) ──
// Пульт — объект вида input.keyboard при сервере. Модели и каталог действий приходят с GET /kinds, кнопки модели, назначения
// по умолчанию и признак «не переназначаются» — с GET /units/{uid}/schema (свойство bindings): ни моделей, ни действий,
// ни наборов кнопок в странице нет. Правка кнопки — черновик карточки (n.xprops.bindings), «Применить» шлёт по шагу на
// действие: PATCH properties.bindings {действие: кнопка | null}. Проверку делает сервер (POST /units/validate до плана):
// отказ 422 с params.reason консоль показывает строкой под действием. Свою проверку консоль держит только как подсказку.
// Нажатие кнопки на пульте оператора браузер администратора не видит: кнопку выбирают щелчком по картинке или в списке.
const KB_FN=[["global","Общие"],["live","Живое видео"],["archive","Архив"],["alarms","Тревоги"]];
function kbButtons(n){return kbBind(n).additionalProperties?.enum||[]}
function kbFixed(n){return!!kbBind(n).readOnly}
function kbSrvB(n){return unitProps.get(n.id)?.bindings||{}}
// Назначения с черновиком: правка карточки поверх значения сервера
function kbCur(n){const x=n.xprops;return x&&Object.prototype.hasOwnProperty.call(x,"bindings")?x.bindings||{}:kbSrvB(n)}
function kbFnList(n){
  const cat=kbCatalog(n),known=KB_FN.filter(([c])=>cat.some(a=>a.function===c));
  return[...known,...[...new Set(cat.map(a=>a.function))].filter(c=>!KB_FN.some(f=>f[0]===c)).map(c=>[c,c])];
}
function kbFnName(c){return i18n((KB_FN.find(f=>f[0]===c)||[c,c])[1])}
function kbModelText(n){const p=KINDS.get(nodeKind(n))?.schema?.properties?.model;return textOf(p?.["x-enum-labels"]?.[n.model])||n.model||""}
function kbStateHtml(n){
  const st=nodeStatus(n),[cls,t]=!st.on?["st-off","Выключено"]:st.nosignal?["st-nosignal","Нет сигнала"]:["st-run","Работает"];
  return`<span class="kb-st"><span class="st-dot ${cls}" aria-hidden="true"></span>${i18n(t)}</span>`;
}
function kbTopHtml(n){
  const srv=find(n.id)?.p;
  return`<div class="kb-id"><span>${escHtml(kindText(nodeKind(n)))}${srv?` · <button type="button" class="lk" ${onEv("click",["pick",`${srv.id}`])}>${i18n("Сервер")} «${escHtml(locName(srv))}»</button>`:""}</span>${kbStateHtml(n)}</div>`;
}
function kbPut(n,map){
  schemaErrRaw.delete(n.id);const e=schemaErrs.get(n.id);if(e)delete e.bindings;
  xpropsEnsure(n);
  if(kbSame(map,kbSrvB(n)))delete n.xprops.bindings;else n.xprops.bindings=map;
  setD(true);
}
// Что мешает кнопке действия a: как судит сервер — кнопка общей функции не стоит в другой функции, в одной функции кнопка одна.
// Консоль показывает помеху у обоих действий пары: оператор видит её там, где правил
function kbClash(n,a,cur){
  const k=cur[a.id];if(!k)return null;
  for(const b of kbCatalog(n)){
    if(b.id===a.id||cur[b.id]!==k)continue;
    if(b.function===a.function)return{reason:"duplicate",button:k,other:b.id};
    if(b.function==="global"||a.function==="global")return{reason:"globalButton",button:k,other:b.id};
  }
  return null;
}
function kbServerErr(n,act){
  const e=(schemaErrRaw.get(n.id)||[]).find(x=>x.field===`/properties/bindings/${act}`);
  return e?{reason:e.params?.reason||"",button:e.params?.button||"",other:e.params?.other||""}:null;
}
function kbProblemHtml(n,a,p){
  const b=kbCatalog(n).find(x=>x.id===p.other),kd=`<kbd class="kb-key">${escHtml(i18n(p.button))}</kbd>`;
  const again=`<button type="button" class="btn s" ${onEv("click",["kbCapStart",`${a.id}`])}>${i18n("Нажать другую")}</button>`;
  const cancel=`<button type="button" class="lk lk-act" ${onEv("click",["kbRevert",`${a.id}`])}>${i18n("Отменить")}</button>`;
  let txt="",btns="";
  if(p.reason==="globalButton"){
    txt=`${kbFill(escHtml(i18n(b?"Кнопка {button} уже у действия «{action}» ({fn}).":"Кнопка {button} уже у действия «{action}».")),{button:kd,action:escHtml(i18n(b?b.label:p.other)),fn:b?escHtml(kbFnName(b.function)):""})} ${i18n(a.function==="global"?"Действие из функции «Общие» работает во всех функциях, поэтому ему нельзя назначить кнопку другой функции. Выбрать другую кнопку.":"Кнопку из функции «Общие» нельзя назначить в другой функции. Выбрать другую кнопку.")}`;
    btns=again+cancel;
  }else if(p.reason==="duplicate"){
    txt=kbFill(escHtml(i18n("Кнопка {button} уже у действия «{action}» в этой функции. Если переназначить, у действия «{action}» кнопки не будет.")),{button:kd,action:escHtml(i18n(b?b.label:p.other))});
    btns=`<button type="button" class="btn s pri" ${onEv("click",["kbMove",`${a.id}`,`${p.other}`])}>${i18n("Переназначить")}</button>${cancel}`;
  }else if(p.reason==="unknownButton"){
    txt=kbFill(escHtml(i18n("У этой модели нет кнопки {button}. Выбрать кнопку из списка.")),{button:kd});
    btns=again+cancel;
  }else if(p.reason==="unknownAction"){
    txt=i18n("Сервер не знает это действие. Обновить страницу.");
  }else return"";
  return`<tr class="kb-conf"><td colspan="3"><div class="nt bk-warn" role="alert">${lu("triangle-alert")} <span>${txt}</span>${btns}</div></td></tr>`;
}
function kbRow(n,a,x){
  const k=x.cur[a.id]||"",cap=kbS.cap===a.id,chg=(x.def[a.id]||"")!==k,mod=(x.srv[a.id]||"")!==k;
  const others=k?x.cat.filter(b=>b.id!==a.id&&b.function!==a.function&&x.cur[b.id]===k):[];
  // Ответ сервера главнее своей подсказки: он называет действие, под которым стоит отказ. Своя подсказка — под действием, которое правили
  let p=null;
  if(!x.fixed){
    p=kbServerErr(n,a.id);
    if(!p&&!schemaErrRaw.get(n.id)?.length){
      p=kbClash(n,a,x.cur);
      const ord=id=>x.cat.findIndex(c=>c.id===id);
      if(p&&(kbS.edit===p.other||(kbS.edit!==a.id&&ord(a.id)<ord(p.other))))p=null;
    }
  }
  let keyCell;
  if(cap)keyCell=`<div class="kb-capbox"><span class="kb-cap" role="status">${lu("keyboard",14)}${i18n("Щёлкнуть кнопку на картинке пульта или выбрать её в списке.")}</span>
    ${kbPickList(n)}<button type="button" class="kb-ib" data-tip="${escHtml(i18n("Отменить (Esc)"))}" aria-label="${escHtml(i18n("Отменить"))}" ${onEv("click",["kbCapStop"])}>${lu("x",14)}</button></div>`;
  else keyCell=`${k?`<kbd class="kb-key">${escHtml(i18n(k))}</kbd>`:`<span class="sub">${i18n("Не назначена")}</span>`}${mod?`<span class="kb-dot" role="img" data-tip="${escHtml(i18n("Не применено"))}" aria-label="${escHtml(i18n("Не применено"))}"></span>`:""}${x.fixed?`<span class="kb-lock" data-tip="${escHtml(i18n("Кнопки этого пульта задал производитель. Сервер их не меняет."))}">${lu("lock",12)}</span>`:""}`;
  const free=cap||x.fixed;
  return`<tr class="kb-tr ${cap?"kb-on":""}${x.hit&&x.hit.act===a.id?" kb-hit":""}" data-kb-act="${escHtml(a.id)}">
    <td class="kb-a">${escHtml(i18n(a.label))}${others.length?`<small class="sub kb-also">${i18n("Эта же кнопка")} — ${others.map(b=>`«${escHtml(i18n(b.label))}» (${kbFnName(b.function)})`).join(", ")}</small>`:""}</td>
    <td class="kb-k" ${free?'colspan="2"':""}>${keyCell}</td>
    ${free?"":`<td class="kb-x"><div class="kb-xb"><button type="button" class="btn s" ${onEv("click",["kbCapStart",`${a.id}`])}>${i18n(k?"Изменить":"Назначить")}</button>
      ${k?`<button type="button" class="kb-ib" data-tip="${escHtml(i18n("Убрать кнопку"))}" aria-label="${escHtml(i18n("Убрать кнопку"))}" ${onEv("click",["kbClear",`${a.id}`])}>${lu("x",14)}</button>`:`<span class="kb-ib-n"></span>`}
      ${chg?`<button type="button" class="kb-ib" data-tip="${escHtml(i18n("Вернуть по умолчанию")+": "+(x.def[a.id]?i18n(x.def[a.id]):i18n("не назначена")))}" aria-label="${escHtml(i18n("Вернуть по умолчанию"))}" ${onEv("click",["kbReset",`${a.id}`])}>${lu("rotate-ccw",14)}</button>`:`<span class="kb-ib-n"></span>`}</div></td>`}</tr>${p?kbProblemHtml(n,a,p):""}`;
}
// Список «или выбрать…» — кнопки модели из схемы объекта: браузер администратора пульт оператора не видит
function kbPickList(n){
  return`<select class="kb-pick" aria-label="${escHtml(i18n("Или выбрать из списка"))}" ${onEv("change",["kbPickKey",onEv.value])}><option value="">${i18n("или выбрать…")}</option>${kbButtons(n).map(b=>`<option>${escHtml(b)}</option>`).join("")}</select>`;
}
function kbPic(n,cur){
  const byKey={};kbCatalog(n).forEach(a=>{const k=cur[a.id];if(k)(byKey[k]=byKey[k]||[]).push(a)});
  const keys=kbButtons(n).map(b=>{const acts=byKey[b]||[],hit=kbS.hit&&kbS.hit.key===b;
    return`<button type="button" class="kb-pb ${acts.length?"set":""} ${hit?"hit":""} ${/^[0-9*#]$/.test(b)?"num":""}" data-tip="${escHtml(acts.length?acts.map(a=>i18n(a.label)).join(" · "):i18n("Не назначена"))}" ${onEv("click",["kbPress",`${b}`])}>${escHtml(b)}</button>`}).join("");
  const ln=kbS.cap?i18n("Щёлкнуть кнопку, чтобы назначить её."):kbS.hit?`${i18n("Нажата")} <kbd class="kb-key">${escHtml(kbS.hit.key)}</kbd> → ${kbS.hit.acts.length?kbS.hit.acts.map(a=>`«${escHtml(i18n(a.label))}»`).join(", "):i18n("нет действия")}`:i18n("Щёлкнуть кнопку на картинке. Консоль покажет её действия.");
  return`<div class="kb-pic"><div class="kb-pic-hd">${lu("move",14)}<b>${escHtml(kbModelText(n))}</b></div>
    <div class="kb-joy" aria-hidden="true"><span></span></div><div class="kb-pbs">${keys}</div>
    <p class="sub kb-pic-ln" role="status">${ln}</p></div>`;
}
function kbBtnHtml(n){
  const cat=kbCatalog(n),cur=kbCur(n),fixed=kbFixed(n),def=kbDefault(n),fns=kbFnList(n);
  if(!fns.some(f=>f[0]===kbS.fn))kbS.fn=fns[0]?.[0]||"global";
  const q=(listQ["kbq:"+n.id]||"").trim(),inFn=cat.filter(a=>a.function===kbS.fn),rows=inFn.filter(a=>!q||matchesText(q,i18n(a.label),cur[a.id]||""));
  const x={cat,cur,def,fixed,srv:kbSrvB(n),hit:kbS.hit};
  const seg=`<div class="rl-seg" role="radiogroup" aria-label="${escHtml(i18n("Функция"))}">${fns.map(([c,l])=>`<button type="button" role="radio" aria-checked="${c===kbS.fn}" class="${c===kbS.fn?"on":""}" ${onEv("click",["kbFnPick",`${c}`])}>${i18n(l)} · ${cat.filter(a=>a.function===c&&cur[a.id]).length}</button>`).join("")}</div>`;
  const lock=fixed?`<div class="op-where">${lu("lock")}<span>${i18n("Кнопки этого пульта задал производитель. Сервер их не меняет.")}</span></div>`
    :`<p class="sub kb-rule">${i18n("Кнопка из функции «Общие» работает во всех функциях, поэтому её нельзя назначить в другой функции. В других функциях одна кнопка может делать разные действия: например, в функциях «Живое видео» и «Архив».")}</p>`;
  const tbl=`<table class="kb-tbl"><colgroup><col><col class="kb-ck"><col class="kb-cx"></colgroup>
    <thead><tr><th>${i18n("Действие")}</th><th>${i18n("Кнопка")}</th><th></th></tr></thead>
    <tbody>${rows.map(a=>kbRow(n,a,x)).join("")||`<tr><td class="empty" colspan="3">${i18n("Ничего не найдено")}</td></tr>`}</tbody></table>
    ${kbS.fn==="live"?`<p class="sub kb-axes">${i18n("Джойстик поворачивает камеру PTZ, поворот ручки меняет зум. Эти оси работают всегда, кнопку им не назначают.")}</p>`:""}`;
  const chg=cat.filter(a=>(def[a.id]||"")!==(cur[a.id]||"")).length;
  const sum=`<div class="kb-sum"><span class="sub">${i18n("Показано")} ${rows.length} ${i18n("из")} ${inFn.length}</span>${fixed?"":`<button type="button" class="lk lk-act" ${chg?"":"disabled"} ${onEv("click",["kbResetAll"])}>${lu("rotate-ccw",12)}${i18n("Вернуть все кнопки по умолчанию")}${chg?` (${chg})`:""}</button>`}</div>`;
  return kbTopHtml(n)+card("Назначение кнопок",`${lock}<div class="kb-bar">${seg}${listSearchHtml("kbq:"+n.id,"Действие или кнопка…","list")}</div>
    <div class="kb-cq"><div class="kb-wrap kb-wrap-pic"><div class="kb-main">${tbl}${sum}</div>${kbPic(n,cur)}</div></div>`);
}
// Вкладка «Подключение»: переключатель «Включён» первым, как у камеры и IP-сервера; модель только для чтения, порт,
// чувствительность джойстика
function kbConnHtml(n){
  if(kbS.cap){kbS.cap=null;kbS.hit=null;kbCapOff()}   // ушли с вкладки «Кнопки» — захват кончился
  const ps=nodeProps(n),err=schemaErrs.get(n.id)||{},x=n.xprops||{},srv=unitProps.get(n.id)||{},has=f=>Object.prototype.hasOwnProperty.call(x,f);
  const port=has("port")?x.port:srv.port,joy=has("joystickSensitivity")?x.joystickSensitivity:srv.joystickSensitivity;
  const st=SETTINGS.find(s=>s.id==="ptz.joy"),dm=domainOf(find(n.id)?.p?.id);
  if(st&&dm){optDpSync();optDpLoad([dm])}
  const dv=st&&dm&&unitProps.has(dm.id)?optVal(st,dm):null;
  const jp=ps.joystickSensitivity||{},unit=jp["x-ui-unit"]?`, ${jp["x-ui-unit"]}`:"";
  const jerr=kbJoyErr(n,joy);
  return kbTopHtml(n)+card("Подключение",`${enabledToggleHtml(n)}<div class="g g-form"${enabledToggleHtml(n)?' style="margin-top:10px"':""}>
    <div><label>${escHtml(propLabel(ps.model,"model"))}</label><div class="gb-in"><input type="text" value="${escHtml(kbModelText(n))}" readonly disabled></div><p class="sub">${i18n("Модель не меняется. Для другой модели подключить новый пульт.")}</p></div>
    <div><label>${escHtml(propLabel(ps.port,"port"))}</label><div class="gb-in">${comboHtml({src:"port",value:port??"",on:["kbPortSet",`${n.id}`],free:true,inline:false,aria:escHtml(propLabel(ps.port,"port")),ctx:{examples:ps.port?.examples||[]}})}</div><p class="sub">${i18n("USB или COM-порт сервера, например COM3.")}</p>${err.port?`<p class="sub dev-addr-warn">${escHtml(err.port)}</p>`:""}</div>
    <div><label for="kbJoy">${escHtml(propLabel(jp,"joystickSensitivity"))}${escHtml(unit)}</label><div class="gb-in"><input id="kbJoy" type="number" min="${jp.minimum??5}" max="${jp.maximum??100}" step="1" value="${escHtml(joy??"")}" placeholder="${escHtml(dv==null?"":`${i18n("Как в опциях домена")}: ${dv}`)}" class="${jerr?"dev-bad":""}" aria-invalid="${jerr?"true":"false"}" aria-describedby="kbJoyNt" ${onEv("input",["kbJoySet",`${n.id}`,onEv.el])}></div><p class="sub dev-addr-warn" id="kbJoyNt" aria-live="polite">${escHtml(jerr)}</p></div>
    </div>`+`<div class="kb-acts">${canDeleteNode(n)?`<button type="button" class="lk lk-act kb-del" ${onEv("click",["kbDelete",`${n.id}`])}>${i18n("Удалить пульт…")}</button>`:""}</div>`);
}
// Границы — из схемы вида (minimum, maximum), а не числами в коде
function kbJoyErr(n,v){
  const p=nodeProps(n).joystickSensitivity||{},lo=p.minimum??5,hi=p.maximum??100;
  return v==null||v===""||(/^\d+$/.test(String(v))&&+v>=lo&&+v<=hi)?"":i18n("Ввести число от {lo} до {hi}.").replace("{lo}",lo).replace("{hi}",hi);
}
function kbJoySet(id,el){
  const n=find(id)?.n;if(!n)return;
  const v=el.value.trim(),err=kbJoyErr(n,v),nt=document.getElementById("kbJoyNt");
  el.classList.toggle("dev-bad",!!err);el.setAttribute("aria-invalid",err?"true":"false");if(nt)nt.textContent=err;
  if(err)return;
  xpropsEnsure(n);const xv=xpropsVals(n);
  if(v==="")delete xv.joystickSensitivity;else xv.joystickSensitivity=Number(v);
  drvChanged(id,"joystickSensitivity");
}
function kbPortSet(id,v){
  const n=find(id)?.n;if(!n)return;
  xpropsEnsure(n);const xv=xpropsVals(n);v=String(v??"").trim();
  if(v==="")delete xv.port;else xv.port=v;
  drvChanged(id,"port");
}
function kbHtml(n){
  if(kbS.uid!==n.id){kbS.uid=n.id;kbS.cap=null;kbS.hit=null;kbCapOff()}
  return tab==="btn"?kbBtnHtml(n):kbConnHtml(n);
}
function kbFnPick(c){kbS.fn=c;kbS.cap=null;kbCapOff();kbS.hit=null;gear()}
function kbClear(act){const n=kbNode();if(!n)return;const m={...kbCur(n)};delete m[act];kbPut(n,m);gear()}
// «Вернуть» идёт тем же путём, что назначение: кнопку по умолчанию могло занять другое действие, подсказка скажет об этом
function kbReset(act){const n=kbNode();if(!n)return;kbS.edit=act;const m={...kbCur(n)},d=kbDefault(n)[act];if(d)m[act]=d;else delete m[act];kbPut(n,m);gear();kbFlashRow(act)}
function kbResetAll(){const n=kbNode();if(!n)return;kbS.cap=null;kbCapOff();kbPut(n,{...kbDefault(n)});gear()}
// «Отменить» у подсказки: действие возвращается к значению сервера
function kbRevert(act){const n=kbNode();if(!n)return;const m={...kbCur(n)},s=kbSrvB(n)[act];if(s)m[act]=s;else delete m[act];kbPut(n,m);gear()}
function kbMove(act,other){const n=kbNode();if(!n)return;const m={...kbCur(n)};delete m[other];kbPut(n,m);gear();kbFlashRow(act)}
function kbFlashRow(act){requestAnimationFrame(()=>{const r=document.querySelector(`.kb-tr[data-kb-act="${act}"]`);if(r){r.classList.remove("acc-flash");void r.offsetWidth;r.classList.add("acc-flash")}})}
function kbCapStart(act){kbS.cap=act;kbS.hit=null;kbCapOff();document.addEventListener("keydown",kbOnKey,true);gear()}
function kbPickKey(v){if(v&&kbS.cap)kbAssign(kbS.cap,v)}
function kbAssign(act,key){
  const n=kbNode();if(!n)return;
  kbS.cap=null;kbCapOff();kbS.edit=act;
  kbPut(n,{...kbCur(n),[act]:key});gear();kbFlashRow(act);
}
function kbPress(b){
  const n=kbNode();if(!n)return;
  if(kbS.cap){kbAssign(kbS.cap,b);return}
  const cur=kbCur(n),acts=kbCatalog(n).filter(a=>cur[a.id]===b);
  kbS.hit={key:b,acts,act:(acts.find(a=>a.function===kbS.fn)||acts[0]||{}).id};
  if(acts.length&&!acts.some(a=>a.function===kbS.fn))kbS.fn=acts[0].function;
  gear();if(kbS.hit.act)kbFlashRow(kbS.hit.act);
}
function kbDelete(id){
  const n=find(id)?.n;if(!n||!canDeleteNode(n))return;
  if(pendingDelHas(id)||busyRefuse(id))return;
  const back=find(id)?.p?.id;
  const html=`<div class="lw-cf lw-cf-lost"><b>${i18n("Пропадёт")}</b><ul><li>${i18n("пульт на сервере")}</li><li>${i18n("назначения его кнопок")}</li></ul></div>
    <div class="lw-cf"><b>${i18n("Останется")}</b><ul><li>${i18n("другие пульты сервера")}</li></ul></div>
    <p class="sub" style="margin:10px 0 0">${i18n("После подтверждения консоль покажет отсчёт и кнопку «Отменить».")}</p>`;
  askConfirm(`${i18n("Удалить пульт")} «${escHtml(locName(n))}»?`,html,"",i18n("Удалить"),()=>{
    scheduleDelete([id],{label:`${i18n("Пульт")} «${locName(n)}»`,back});
  },{html:true,rawTitle:true,typeCount:1,countLabel:"Чтобы подтвердить, ввести число пультов"});
}
// ── Карточка пульта CCTV (vms.input/1): вкладки и тело вкладок ──
// Вкладки пульта: «Подключение» и «Кнопки»
function kbTabs(n){return[["gen","Подключение"],["btn","Кнопки"]];}
// Тело вкладок пульта в formBase (ключ base): «Подключение» и «Кнопки»
function kbFormBase(n){
  return kbHtml(n);
}
// ── Регистрация карточки (cardRegister, js/data-kinds.js) ──
cardRegister("vms.input/1",{screen:"kbd",tabs:kbTabs,base:kbFormBase});
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({kbCapStart,kbClear,kbDelete,kbFnPick,kbJoySet,kbMove,kbPickKey,kbPortSet,kbPress,kbReset,kbResetAll,kbRevert});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {i18n,locName,lu,onEv,onReg,tab} from "../js/boot.js";
import {canDeleteNode,cardRegister,KINDS,kindText,nodeKind,nodeProps,propLabel,schemaErrRaw,schemaErrs,
  textOf} from "../js/data-kinds.js";
import {unitProps,xpropsEnsure,xpropsVals} from "../js/schema-forms.js";
import {domainOf,find,srv} from "../js/automation-server.js";
import {enabledToggleHtml,nodeStatus} from "../js/net-poll.js";
import {askConfirm,escHtml,matchesText,setD} from "../js/nav-toasts.js";
import {card} from "../js/export-template.js";
import {gear} from "../js/card-tabs.js";
import {listQ,listSearchHtml} from "../js/tables.js";
import {drvChanged} from "../js/devices.js";
import {optVal,SETTINGS} from "../js/access-groups.js";
import {kbBind,kbCapOff,kbCatalog,kbDefault,kbFill,kbNode,kbOnKey,kbS,kbSame,optDpLoad,
  optDpSync} from "../js/system-pages.js";
import {comboHtml} from "../js/combo.js";
import {busyRefuse} from "../js/shell.js";
import {pendingDelHas,scheduleDelete} from "../js/queue.js";
export {KB_FN,kbAssign,kbBtnHtml,kbButtons,kbCapStart,kbClash,kbClear,kbConnHtml,kbCur,kbDelete,kbFixed,kbFlashRow,
  kbFnList,kbFnName,kbFnPick,kbFormBase,kbHtml,kbJoyErr,kbJoySet,kbModelText,kbMove,kbPic,kbPickKey,kbPickList,
  kbPortSet,kbPress,kbProblemHtml,kbPut,kbReset,kbResetAll,kbRevert,kbRow,kbServerErr,kbSrvB,kbStateHtml,kbTabs,
  kbTopHtml};
