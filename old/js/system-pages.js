// ── Опции домена свойством домена: ptz (профиль vms.domain.ptz/1) ───────────
// Значение — свойство объекта «домен» (GET и PATCH /units/{uid}); пределы, единица и умолчание — из схемы вида domain.
// Свойства читаются в unitProps (как у карточки домена), пачками по LIM.idsMax, один раз на домен
const optDpAsked=new Set();
// Путь dp — «свойство.поле» или одно свойство («privacyMask»)
function optDpSchema(st){return st.dp.split(".").reduce((p,k)=>p?.properties?.[k],KINDS.get("domain")?.schema)}
function optDpGet(pr,st){const [k,f]=st.dp.split(".");return f===undefined?pr[k]:pr[k]?.[f]}
function optDpPatch(st,v){const [k,f]=st.dp.split(".");return f===undefined?{[k]:v}:{[k]:{[f]:v}}}
// Пределы и умолчание — из схемы, если схема их называет; у элемента списка (dpIn) умолчание — есть ли он в умолчании списка
function optDpSync(){SETTINGS.forEach(st=>{if(!st.dp)return;const p=optDpSchema(st);if(!p)return;
  if(st.dpIn){if(Array.isArray(p.default))st.def=p.default.includes(st.dpIn);return}
  if(p.minimum!=null)st.min=p.minimum;if(p.maximum!=null)st.max=p.maximum;if(p.default!==undefined)st.def=p.default})}
function optDpVal(st,d){
  const pr=unitProps.get(d?.id);
  if(!pr)return null;   // свойств домена ещё нет: значения нет, умолчание схемы вместо него не показывается
  const v=optDpGet(pr,st);
  if(st.dpIn)return Array.isArray(v)?v.includes(st.dpIn):!!st.def;
  return optNorm(st,v==null?st.def:v);
}
function optDpReady(doms){return doms.every(d=>unitProps.has(d.id))}
function optDpLoad(doms){
  const ids=doms.map(d=>d.id).filter(id=>!unitProps.has(id)&&!optDpAsked.has(id));
  if(!ids.length)return;
  ids.forEach(id=>optDpAsked.add(id));
  unitsByIds(ids).then(us=>{us.forEach(u=>{unitRec(u);hwVer.set(u.uid,u.version)});if(app==="sys")sysUI();else if(app==="hw")paint()}).catch(e=>{ids.forEach(id=>optDpAsked.delete(id));toast(problemText(e))});
}
// Запись: свойство домена меняется сразу (Merge Patch), отказ сервера возвращает прежнее значение
function optDpPut(d,st,v){
  const [k,f]=st.dp.split("."),was=unitProps.get(d.id),pr=was||{};
  // Элемент списка (dpIn): флажок добавляет значение в список свойства или убирает его; Merge Patch заменяет список целиком
  if(st.dpIn){const cur=Array.isArray(optDpGet(pr,st))?optDpGet(pr,st):(optDpSchema({dp:st.dp})?.default||[]);v=v?[...new Set([...cur,st.dpIn])]:cur.filter(x=>x!==st.dpIn)}
  unitProps.set(d.id,f===undefined?{...pr,[k]:v}:{...pr,[k]:{...pr[k],[f]:v}});
  const back=()=>{if(was)unitProps.set(d.id,was);else unitProps.delete(d.id);if(app==="sys")sysUI()};
  // Правки одного домена — по очереди: следующая уходит с версией, которую вернула прежняя (иначе VERSION_MISMATCH)
  const run=()=>unitsStepsNow([{uid:d.id,patch:{properties:optDpPatch(st,v)}}]).then(res=>{
    if(res.failed.length){back();toast(problemText(res.failed[0].code));return}
    res.done.forEach(hwApplyUnit);if(app==="sys")sysUI();
  }).catch(e=>{back();toast(problemText(e))});
  const next=(optDpQueue.get(d.id)||Promise.resolve()).then(run);
  optDpQueue.set(d.id,next);
  next.then(()=>{if(optDpQueue.get(d.id)===next)optDpQueue.delete(d.id)});
}
const optDpQueue=new Map();
// Время в секундах — в самой крупной единице, в которую оно делится без остатка
const OPT_DUR=[["ч",3600],["мин",60],["с",1]];
function optDurUnit(s){return OPT_DUR.find(([,m])=>s%m===0)||OPT_DUR[2]}
function optDurText(s){const u=optDurUnit(s);return`${s/u[1]} ${i18n(u[0])}`}
function optDur(id,dom,el){
  const box=el.closest(".op-num"),x=Number(box.querySelector("input").value.replace(",",".")),m=Number(box.querySelector("select").value);
  optSet(id,dom,x*m);
}
// Показ значения словами: для тоста, домена без связи и «по умолчанию»
function optText(st,v){
  if(v==null)return"—";
  if(st.type==="dur")return optDurText(v);
  if(st.type==="bool")return i18n(v?"включено":"выключено");
  if(st.type==="limit"&&!Number(v))return i18n(st.offText);
  if(st.type==="select")return i18n((st.opts.find(o=>o[0]===v)||[v,v])[1]);
  if(st.type==="kinds")return v.length?v.map(k=>refEventLabel?refEventLabel(k):k).join(", "):i18n("ничего");
  if(st.type==="text")return st.pw?(v?"••••":i18n("не задан")):v||i18n("не задан");
  return`${v}${st.unit?" "+i18n(st.unit):""}`;
}
function refEventLabel(k){return i18n(EVENT_RU[k]||k)}

// Поиск: строка поиска над деревом сужает и список страниц, и опции на странице
function optHit(st,q){const p=sysOpts.find(o=>o.id===st.page);return matchesText(q,i18n(st.label),i18n(st.help||""),i18n(st.card),p?.n||"")}
function optPageHits(o,q){const own=SETTINGS.filter(st=>st.page===o.id);return!q||matchesText(q,o.n,o.kw||"")?own:own.filter(st=>optHit(st,q))}

// Изменение: сразу на сервер (или в заглушку), тост с «Отменить»
function optApply(st,targets,v){
  const before=targets.map(d=>[d,optVal(st,d)]);
  const ws=OPT_PAGE_G(st.page)==="ws";
  const put=(d,x)=>{if(ws){optWsStore()[st.id]=x;optWsSave()}else if(st.dp)optDpPut(d,st,x);else if(!st.pol)optDomStore(d)[st.id]=x};
  targets.forEach(d=>put(d,v));
  if(st.pol)accPolicySet(st.pol,v);
  sysUI();
  const where=ws?i18n("в этом браузере"):st.pol?i18n("во всей системе"):targets.length===1?`«${locName(targets[0])}»`:`${i18n("доменов")}: ${targets.length}`;
  const tail=st.restart==="page"?` · ${i18n("действует после перезагрузки страницы")}`:"";
  toastAction("optset",`${i18n(st.label)}: ${optText(st,v)} — ${where}${tail}`,i18n("Отменить"),()=>{
    before.forEach(([d,x])=>put(d,x));
    if(st.pol)accPolicySet(st.pol,before[0][1]);
    if(app==="sys")sysUI();toast(i18n("Изменение отменено"));
  },8000);
}
function optTargets(dom){
  if(dom==="*")return optShownDomains().filter(d=>d.online!==false);
  const d=domains.find(x=>x.id===dom);return d?[d]:[domains[0]].filter(Boolean);
}
function optSet(id,dom,raw){
  const st=SETTINGS.find(x=>x.id===id);if(!st)return;
  optDpSync();
  let v=raw;
  if(st.type==="dur"){
    v=Number(raw);
    if(!Number.isInteger(v)||v<st.min||v>st.max){toast(i18n("Ввести число от {lo} до {hi}.").replace("{lo}",optDurText(st.min)).replace("{hi}",optDurText(st.max)));sysUI();return}
  }else if(st.type==="num"||st.type==="limit"){
    v=Number(String(raw).replace(",","."));
    if(!Number.isFinite(v)||(!(st.type==="limit"&&v===0)&&(v<st.min||v>st.max))){toast(`${i18n(st.label)}: ${i18n("от")} ${st.min} ${i18n("до")} ${st.max}${st.unit?" "+i18n(st.unit):""}`);sysUI();return}
    v=Math.round(v);
  }
  const t=OPT_PAGE_G(st.page)==="ws"?[null]:optTargets(dom);
  if(!t.length||t.every(d=>optSame(optVal(st,d),v)))return;
  optApply(st,t,v);
}
function optBool(id,dom){const st=SETTINGS.find(x=>x.id===id),t=OPT_PAGE_G(st.page)==="ws"?[null]:optTargets(dom);optSet(id,dom,!optVal(st,t[0]))}
function optLimitOff(id,dom,off){const st=SETTINGS.find(x=>x.id===id);optSet(id,dom,off?0:(st.def||st.min))}
function optKind(id,dom,k){const st=SETTINGS.find(x=>x.id===id),t=OPT_PAGE_G(st.page)==="ws"?[null]:optTargets(dom);optSet(id,dom,listToggled(optVal(st,t[0]),k))}
function optReset(id,dom){const st=SETTINGS.find(x=>x.id===id);optSet(id,dom,st.def)}
function optAlign(id,fromDom){const st=SETTINGS.find(x=>x.id===id),d=domains.find(x=>x.id===fromDom);if(st&&d)optSet(id,"*",optVal(st,d))}

// Поле опции. dom — id домена или "*" (все показанные домены с одинаковым значением)
function optControl(st,v,dom,ro){
  if(v==null)return`<span class="sub">—</span>`;
  const lbl=escHtml(i18n(st.label)),dis=ro?"disabled":"";
  if(st.type==="bool")return`<button type="button" class="sw op-sw ${v?"on":""}" data-fk="op:${escHtml(st.id)}:${escHtml(dom)}" role="switch" aria-checked="${!!v}" aria-label="${lbl}" ${dis} ${ro?"":onEv("click",["optBool",st.id,dom])}></button><span class="op-swt">${i18n(v?"Включено":"Выключено")}</span>`;
  if(st.type==="select")return`<select aria-label="${lbl}" ${dis} ${onEv("change",["optSet",st.id,dom,onEv.value])}>${st.opts.map(([k,t])=>`<option value="${escHtml(k)}" ${k===v?"selected":""}>${escHtml(i18n(t))}</option>`).join("")}</select>`;
  if(st.type==="kinds")return ro?`<span class="sub">${escHtml(optText(st,v))}</span>`:chipsHtml(refEvents,v,"optKind",st.id,dom);
  if(st.type==="text"){
    const inp=`<input type="${st.pw?"password":"text"}" class="op-in op-txt" aria-label="${lbl}" data-sp="opt:${escHtml(st.id)}:${escHtml(dom)}" value="${escHtml(v??"")}" ${dis} ${onEv("change",["optSet",st.id,dom,onEv.value])}>`;
    // Папка на сервере: «Обзор…» открывает окно выбора; сервер окно спрашивает: опция домена не принадлежит одному серверу
    const b=st.browse&&!ro?spBtn({mode:"folder",allowNew:true,net:{user:`opt:keep.metaUser:${dom}`,pass:`opt:keep.metaPwd:${dom}`}}):"";
    return b?`<span class="gb-in">${inp}${b}</span>`:inp;
  }
  if(st.type==="dur"){
    const u=optDurUnit(v);
    return`<span class="op-num"><input type="number" class="op-in" aria-label="${lbl}" min="${Math.ceil(st.min/u[1])}" value="${v/u[1]}" ${dis} ${onEv("change",["optDur",st.id,dom,onEv.el])}><select class="op-unit-sel" aria-label="${escHtml(i18n("Единица времени"))}" ${dis} ${onEv("change",["optDur",st.id,dom,onEv.el])}>${OPT_DUR.slice().reverse().map(([k,m])=>`<option value="${m}" ${m===u[1]?"selected":""}>${escHtml(i18n(k))}</option>`).join("")}</select></span>`;
  }
  const off=st.type==="limit"&&!Number(v);
  const num=`<span class="op-num ${off?"op-off":""}"><input type="number" class="op-in" aria-label="${lbl}" min="${st.min}" max="${st.max}" value="${off?"":escHtml(v)}" ${dis||off?"disabled":""} ${onEv("change",["optSet",st.id,dom,onEv.value])}>${st.unit?`<span class="op-unit">${escHtml(i18n(st.unit))}</span>`:""}</span>`;
  if(st.type!=="limit")return num;
  return`${num}<label class="op-chk"><input type="checkbox" ${off?"checked":""} ${dis} ${onEv("change",["optLimitOff",st.id,dom,onEv.checked])}>${escHtml(i18n(st.offText))}</label>`;
}
function optBadges(st,v){
  const b=[];if(v==null)return"";
  if(!optSame(v,st.def))b.push(`<span class="op-bd op-bd-ch" data-tip="${escHtml(i18n("По умолчанию")+": "+optText(st,st.def))}">${i18n("изменено")}</span>`);
  if(st.restart==="page")b.push(`<span class="op-bd" data-tip="${escHtml(i18n("Новое значение действует после перезагрузки страницы"))}">${i18n("после перезагрузки")}</span>`);
  return b.join("");
}
function optResetLink(st,v,dom,ro){
  if(ro||v==null||optSame(v,st.def))return"";
  return`<button type="button" class="lk lk-act op-rst" ${onEv("click",["optReset",st.id,dom])}>${i18n("Вернуть")} «${escHtml(optText(st,st.def))}»</button>`;
}
function optRow(st,q){
  const ws=OPT_PAGE_G(st.page)==="ws",label=hlText(i18n(st.label),q),help=st.help?`<div class="op-h">${hlText(i18n(st.help),q)}</div>`:"";
  if(st.dp&&!optDpReady(optShownDomains().filter(d=>d.online!==false)))return`<div class="op-row" data-set="${st.id}"><div class="op-l"><div class="op-lb">${label}</div>${help}</div><div class="op-c"><span class="sub" aria-busy="true">—</span></div></div>`;
  const head=(v,extra="")=>`<div class="op-l"><div class="op-lb">${label}${optBadges(st,v)}${extra}</div>${help}</div>`;
  if(ws){const v=optVal(st);return`<div class="op-row" data-set="${st.id}">${head(v)}<div class="op-c">${optControl(st,v,"*",false)}${optResetLink(st,v,"*",false)}</div></div>`}
  const doms=optShownDomains(),on=doms.filter(d=>d.online!==false),off=doms.filter(d=>d.online===false);
  const offNote=d=>`<div class="op-dom op-dom-off"><span class="op-dn">${escHtml(locName(d))}</span><span class="sub">${i18n("нет связи")} · ${i18n("было")} «${escHtml(optText(st,optVal(st,d)))}» ${i18n("на")} ${OPT_OBSERVED}</span></div>`;
  if(doms.length===1){
    const d=doms[0],v=optVal(st,d),ro=d.online===false;
    return`<div class="op-row" data-set="${st.id}">${head(v)}<div class="op-c">${optControl(st,v,d.id,ro)}${optResetLink(st,v,d.id,ro)}</div></div>`;
  }
  if(!on.length)return`<div class="op-row" data-set="${st.id}">${head(off.length?optVal(st,off[0]):st.def)}<div class="op-c">${off.length?off.map(offNote).join(""):`<span class="sub">${i18n("Доменов нет")}</span>`}</div></div>`;
  const vals=on.map(d=>optVal(st,d)),same=vals.every(x=>optSame(x,vals[0]));
  if(same&&vals.length){
    const v=vals[0],offDiff=off.filter(d=>!optSame(optVal(st,d),v));
    return`<div class="op-row" data-set="${st.id}">${head(v)}<div class="op-c">${optControl(st,v,"*",false)}${optResetLink(st,v,"*",false)}
      ${offDiff.map(offNote).join("")}</div></div>`;
  }
  const first=on[0];
  return`<div class="op-row op-row-diff" data-set="${st.id}">${head(vals[0],`<span class="op-bd op-bd-diff">${i18n("разные значения")}</span>`)}<div class="op-c">
    ${on.map(d=>{const v=optVal(st,d);return`<div class="op-dom"><span class="op-dn" data-tip="${escHtml(locName(d))}">${escHtml(locName(d))}</span><span class="op-dc">${optControl(st,v,d.id,false)}</span></div>`}).join("")}
    ${off.map(offNote).join("")}
    ${st.type==="kinds"?"":`<button type="button" class="lk lk-act op-rst" ${onEv("click",["optAlign",st.id,first.id])}>${i18n("Всем доменам как в")} «${escHtml(locName(first))}»</button>`}</div></div>`;
}
function optScopeLine(o){
  if(o.g==="ws")return`<div class="op-where">${lu("monitor")}<span>${i18n("Значения действуют только в этом браузере. У других операторов и на других компьютерах значения свои.")}</span></div>`;
  const doms=optShownDomains(),off=doms.filter(d=>d.online===false);
  if(doms.length===1&&off.length)return`<div class="op-where op-where-off">${lu("unplug")}<span>${i18n("Нет связи с доменом")} «${escHtml(locName(doms[0]))}». ${i18n("Консоль показывает последние известные значения на")} ${OPT_OBSERVED}. ${i18n("Изменить их можно, когда связь вернётся.")}</span>
    <button type="button" class="lk lk-act" ${onEv("click",["pickDomain",""])}>${i18n("Все домены")}</button></div>`;
  const names=doms.length===1?`«${escHtml(locName(doms[0]))}»`:`${i18n("во всех показанных доменах")}: ${doms.length}`;
  return`<div class="op-where">${lu("server")}<span>${i18n("Действует на всех серверах домена")} — ${names}.${doms.length>1?` ${i18n("Если значения разные, консоль показывает строку для каждого домена.")}`:""}${off.length?` ${i18n("Для домена без связи консоль показывает последние известные значения.")}`:""}</span>
    <button type="button" class="lk lk-act" ${onEv("click",["toggleDomainPop",onEv.event])}>${i18n(doms.length===1?"Другой домен":"Выбрать домен")}</button></div>`;
}
function sysUI(){
  const o=sysOpts.find(x=>x.id===sys)||sysOpts[0];
  if(o.id==="lic"){licUI(o);return}
  if(OPT_CUSTOM[o.id]){OPT_CUSTOM[o.id](o);return}
  optDpSync();
  if(SETTINGS.some(x=>x.page===o.id&&x.dp))optDpLoad(optShownDomains().filter(d=>d.online!==false));
  const q=qval(),all=SETTINGS.filter(x=>x.page===o.id&&(!x.pol||accPolicy&&x.pol in accPolicy)&&(!x.dp||optDpSchema(x))),own=optPageHits(o,q).filter(x=>all.includes(x));
  const cards={};
  own.forEach(st=>{(cards[st.card]=cards[st.card]||[]).push(st)});
  let body=optScopeLine(o);
  if(OPT_NOTE[o.id])body+=`<div class="op-where op-note-${o.id}">${lu(OPT_NOTE[o.id][0])}<span>${i18n(OPT_NOTE[o.id][1])}</span></div>`;
  if(q)body+=`<p class="sub op-found">${i18n("Показано")} ${own.length} ${i18n("из")} ${all.length} · <button type="button" class="lk lk-act" ${onEv("click",["optSearchClear"])}>${i18n("Показать все опции страницы")}</button></p>`;
  body+=Object.entries(cards).map(([title,list])=>card(title,`<div class="op-list">${list.map(st=>optRow(st,q)).join("")}</div>`)).join("");
  // SMTP-сервер и webhook раньше были полями этой страницы (устаревший /settings). Теперь SMTP-сервер — свойство smtp
  // оповещателя вида email, а webhook — действие правила «Веб-запрос» (net.http): страница говорит, где их найти
  if(o.id==="sec"&&accPolicy)body+=`<p class="sub">${i18n("Пароль, вход и блокировка — политика входа. Она одна на всю систему: изменение действует во всех доменах.")}</p>`;
  if(o.id==="mail")body+=`<p class="sub">${i18n("Оповещатели сервера находятся в разделе «Оборудование», срез «Службы». Почта в режиме «Облачный AxxonNet» работает, когда домен подключён к AxxonNet.")}</p><p class="sub">${i18n("SMTP-сервер задают в окне объекта «Email-оповещатель». Чтобы сервер отправлял события на адрес (webhook), добавить в правило действие «Веб-запрос».")}</p>`;
  const grp=OPT_GROUPS.find(g=>g.id===o.g);
  paintMain(mainHd("Опции",`<span class="hd-ic">${lu(o.i)}</span>${o.n}`,`${i18n(grp.n)} · ${i18n(grp.sub)}`)+`<div class="sc op-page">${body}</div>`);
  flashSetting();
}
function optSearchClear(){const el=document.getElementById("gq");if(el){el.value="";el.dispatchEvent(new Event("input",{bubbles:true}));el.blur();document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape"}))}else paint()}

// ── Страницы Axxon One, которых нет в контракте, — ЗАГЛУШКИ (запрос api/requests/2026-11-06-135941Z-…) ──────────────────────────
// AxxonNet и «Звук».
// Значения живут в памяти страницы; ждут отдельного запроса о полях опций (п. 4 запроса о лицензиях).
const OPT_CUSTOM={cloud:cloudUI,export:xpUI};
const OPT_NOTE={
  audio:["volume-2","В списках есть устройства этого компьютера, которые видит браузер. Новое устройство появится здесь после подключения. Браузер спросит разрешение на микрофон при первом разговоре с камерой."]
};
function optPaint(o,body){
  const grp=OPT_GROUPS.find(g=>g.id===o.g);
  paintMain(mainHd("Опции",`<span class="hd-ic">${lu(o.i)}</span>${o.n}`,`${i18n(grp.n)} · ${i18n(grp.sub)}`)+`<div class="sc op-page">${body}</div>`);
  flashSetting();
}

// ── AxxonNet: подключение домена к облаку ──
// Как в Axxon One (Lexiro 522905, AxxonCloudSetingsEditor.cs): домен привязывают одноразовым токеном с сайта облака;
// с облаком говорит сервер, а не браузер. Адрес облака и прокси меняют, пока домен не подключён.
const CLOUD_URL="https://axxonnet.com";
const CLOUD_STUB=[{st:"on",since:"12.10.2026"},{st:"off"},{st:"err",proxy:"http",pxAddr:"10.0.0.5:3128"},{st:"on",since:"02.11.2026"}];
const cloudSt=new Map();
function cloudOf(d){
  if(!cloudSt.has(d.id)){const i=Math.max(0,domains.indexOf(d));
    cloudSt.set(d.id,{token:"",proxy:"none",pxAddr:"",pxUser:"",pxPwd:"",url:CLOUD_URL,...(CLOUD_STUB[i%CLOUD_STUB.length]||{st:"off"})})}
  return cloudSt.get(d.id);
}
function cloudChip(c,off){
  if(off)return`<span class="lic-st lic-st-mu">${i18n("Нет связи")} · ${i18n("данные на")} ${OPT_OBSERVED}</span>`;
  const m={on:["ok","Подключён"],off:["mu","Не подключён"],err:["err","Ошибка подключения"],wait:["warn",c.act==="out"?"Отключение…":"Подключение…"]}[c.st];
  return`<span class="lic-st lic-st-${m[0]}">${i18n(m[1])}</span>`;
}
function cloudProxyText(c){return c.proxy==="none"?i18n("без прокси"):`${c.proxy.toUpperCase()} · ${escHtml(c.pxAddr||"—")}`}
function cloudForm(d,c){
  const did=escHtml(d.id),wait=c.st==="wait",dis=wait?"disabled":"";
  const px=c.proxy!=="none";
  const pxRows=px?`<label class="cl-f"><span>${i18n("Адрес прокси")}</span><input type="text" class="op-in op-txt" value="${escHtml(c.pxAddr)}" placeholder="10.0.0.5:3128" ${dis} ${onEv("change",["cloudSet",d.id,"pxAddr",onEv.value])}></label>
    <label class="cl-f"><span>${i18n("Пользователь прокси")}</span><input type="text" class="op-in op-txt" value="${escHtml(c.pxUser)}" ${dis} ${onEv("change",["cloudSet",d.id,"pxUser",onEv.value])}></label>
    <label class="cl-f"><span>${i18n("Пароль прокси")}</span><input type="password" class="op-in op-txt" value="${escHtml(c.pxPwd)}" ${dis} ${onEv("change",["cloudSet",d.id,"pxPwd",onEv.value])}></label>`:"";
  const own=c.url!==CLOUD_URL,bad=!!c.urlErr;
  return`<ol class="cl-steps">
    <li><span>${i18n("Открыть сайт облака и войти в свою учётную запись.")}</span>
      <div class="cl-f cl-url"><span>${i18n("Адрес облака")}</span><input type="text" class="op-in op-txt cl-url-in ${bad?"cl-bad":""}" data-cl-url="${did}" value="${escHtml(c.urlErr?c.urlDraft:c.url)}" placeholder="${CLOUD_URL}" aria-label="${i18n("Адрес облака")}" aria-invalid="${bad}" autocomplete="off" spellcheck="false" ${dis} ${onEv("change",["cloudUrl",d.id,onEv.value])} ${onEv("keydown",["cloudUrlKey",d.id,onEv.event])}>
        <button type="button" class="btn s cl-ext" ${bad||wait?"disabled":""} ${onEv("click",["cloudSite",d.id])}>${lu("external-link",14)}${i18n("Открыть")}</button>
        ${own&&!bad?`<button type="button" class="lk lk-act" ${dis} ${onEv("click",["cloudUrl",d.id,""])}>${i18n("Вернуть")} ${CLOUD_URL.replace(/^https:\/\//,"")}</button>`:""}</div>
      ${bad?`<p class="cl-url-err" role="alert">${escHtml(c.urlErr)}</p>`:`<p class="sub cl-hint">${i18n(own?"Своё облако. Взять токен на этом сайте. Сервер подключится к этому же сайту.":"Облако AxxonSoft. Для своего облака ввести его адрес.")}</p>`}</li>
    <li>${i18n("На вкладке «Домены» нажать «+», затем «Привязать». Сайт покажет токен.")}</li>
    <li><label class="cl-f cl-tok"><span>${i18n("Вставить токен")}</span><input type="text" class="op-in cl-tok-in" data-cl-tok="${did}" value="${escHtml(c.token)}" placeholder="${i18n("например")} is8gzpz4sQ" autocomplete="off" spellcheck="false" ${dis} ${onEv("input",["cloudTok",d.id,onEv.value])} ${onEv("keydown",["cloudTokKey",d.id,onEv.event])}></label>
      <button type="button" class="btn s pri" data-cl-go="${did}" ${wait||bad||!c.token.trim()?"disabled":""} ${onEv("click",["cloudConnect",d.id])}>${i18n("Подключить домен")}</button></li></ol>
    <details class="cl-adv" ${px?"open":""}><summary>${i18n("Прокси")}${px?"":` · <span class="sub">${cloudProxyText(c)}</span>`}</summary>
      <label class="cl-f"><span>${i18n("Прокси")}</span><select ${dis} ${onEv("change",["cloudSet",d.id,"proxy",onEv.value])}>${[["none","Без прокси"],["http","HTTP"],["https","HTTPS"],["socks5","SOCKS5"]].map(([k,t])=>`<option value="${k}" ${k===c.proxy?"selected":""}>${i18n(t)}</option>`).join("")}</select></label>
      ${pxRows}
      <p class="sub cl-hint">${i18n("Нужен, если сервер выходит в интернет только через прокси.")}</p></details>`;
}
function cloudCard(d){
  const c=cloudOf(d),off=d.online===false;
  let b;
  if(off)b=`<p class="sub">${i18n("Нет связи с доменом. На")} ${OPT_OBSERVED} ${i18n(c.st==="on"?"домен был подключён к AxxonNet.":"домен не был подключён к AxxonNet.")} ${i18n("Изменить можно, когда связь вернётся.")}</p>`;
  else if(c.st==="on")b=`<p class="cl-txt">${i18n("Подключён с")} ${escHtml(c.since)}. ${i18n("Операторы открывают домен из браузера и мобильного приложения через")} ${escHtml(c.url.replace(/^https?:\/\//,""))}. ${i18n("Оповещатели в режиме «Облачный AxxonNet» отправляют почту через облако.")}</p>
    <dl class="cl-dl"><dt>${i18n("Адрес облака")}</dt><dd>${escHtml(c.url)}</dd><dt>${i18n("Прокси")}</dt><dd>${cloudProxyText(c)}</dd></dl>
    <div class="cl-acts"><button type="button" class="btn s cl-ext" ${onEv("click",["cloudSite",d.id])}>${lu("external-link",14)}${i18n("Открыть в AxxonNet")}</button>
      <button type="button" class="btn s danger" ${onEv("click",["cloudOff",d.id])}>${i18n("Отключить домен…")}</button></div>`;
  else{
    const err=c.st==="err"?`<div class="nt bk-warn cl-err" role="status">${lu("triangle-alert")} ${i18n("Облако не приняло токен. Токен действует один раз. Получить новый токен на сайте облака и вставить его.")}</div>`:"";
    const wait=c.st==="wait"?`<div class="cl-wait" role="status"><span class="cl-bar"></span>${i18n(c.act==="out"?"Отключение от AxxonNet…":"Сервер подключается к AxxonNet и проверяет токен…")}</div>`:"";
    b=(c.st==="wait"&&c.act==="out")?wait:`${err}${wait}${cloudForm(d,c)}`;
  }
  return`<div class="card cl-card" data-cl="${escHtml(d.id)}"><div class="ch">${escHtml(locName(d))}${cloudChip(c,off)}</div><div class="cb">${b}</div></div>`;
}
function cloudUI(o){
  const doms=optShownDomains(),on=doms.filter(d=>d.online!==false&&cloudOf(d).st==="on").length;
  let body=optScopeLine(o);
  body+=`<p class="sub cl-lead">${i18n("AxxonNet — это облако AxxonSoft. Облако даёт удалённый доступ к домену без белого IP-адреса и отправляет почту. Серверу нужен интернет: порты 80 и 443 к адресу облака (по умолчанию")} axxonnet.com).${doms.length>1?` <b>${i18n("Подключено")}: ${on} ${i18n("из")} ${doms.length}.</b>`:""}</p>`;
  body+=doms.map(cloudCard).join("");
  optPaint(o,body);
}
function cloudTok(did,v){const d=domains.find(x=>x.id===did);if(!d)return;cloudOf(d).token=v;const b=document.querySelector(`[data-cl-go="${CSS.escape(did)}"]`);if(b)b.disabled=!v.trim()}
function cloudTokKey(did,e){if(e.key==="Enter"){e.preventDefault();cloudConnect(did)}}
function cloudSet(did,k,v){const d=domains.find(x=>x.id===did);if(!d)return;const c=cloudOf(d);c[k]=k==="url"?(String(v).trim().replace(/\/+$/,"")||CLOUD_URL):v;sysUI()}
function cloudUrlNorm(v){
  v=String(v||"").trim();if(!v)return{url:CLOUD_URL};
  if(!/^[a-z][a-z0-9+.-]*:\/\//i.test(v))v="https://"+v;
  let u;try{u=new URL(v)}catch(e){return{err:"Адрес не похож на адрес сайта. Пример: https://cloud.example.com"}}
  if(!/^https?:$/.test(u.protocol))return{err:"Адрес должен начинаться с https:// или http://"};
  if(!u.hostname||/\s/.test(v)||!/[.:]|^localhost$/.test(u.host))return{err:"В адресе нет имени сайта или IP-адреса. Пример: https://cloud.example.com"};
  return{url:v.replace(/\/+$/,"")};
}
function cloudUrl(did,v){
  const d=domains.find(x=>x.id===did);if(!d)return;const c=cloudOf(d),r=cloudUrlNorm(v);
  if(r.err){c.urlErr=i18n(r.err);c.urlDraft=String(v)}else{c.urlErr="";c.urlDraft="";c.url=r.url}
  sysUI();
  if(r.err)requestAnimationFrame(()=>document.querySelector(`[data-cl-url="${CSS.escape(did)}"]`)?.focus());
}
function cloudUrlKey(did,e){if(e.key==="Enter"){e.preventDefault();e.target.blur()}}
function cloudSite(did){const d=domains.find(x=>x.id===did),c=d&&cloudOf(d);toast(`${i18n("Сайт откроется в новой вкладке")}: ${c?c.url:CLOUD_URL} · ${i18n("в макете ссылки нет")}`)}
function cloudConnect(did){
  const d=domains.find(x=>x.id===did);if(!d)return;const c=cloudOf(d);if(!c.token.trim()||c.st==="wait")return;
  c.st="wait";c.act="in";sysUI();
  setTimeout(()=>{
    // Заглушка ответа сервера: короткий токен или со словом bad — «не подошёл»
    const bad=c.token.trim().length<6||/bad/i.test(c.token);
    c.token="";c.act=null;
    if(bad){c.st="err";toast(`«${locName(d)}»: ${i18n("токен не подошёл")}`)}
    else{c.st="on";c.since=new Date().toLocaleDateString("ru-RU");toast(`«${locName(d)}» ${i18n("подключён к AxxonNet")}`)}
    if(app==="sys"&&sys==="cloud")sysUI();
  },1400);
}
function cloudOff(did){
  const d=domains.find(x=>x.id===did);if(!d)return;
  const html=`<div class="lw-cf lw-cf-lost"><b>${i18n("Пропадёт")}</b><ul><li>${i18n("удалённый доступ к домену через AxxonNet — из браузера и мобильного приложения")}</li><li>${i18n("почта оповещателей в режиме «Облачный AxxonNet»")}</li></ul></div>
    <div class="lw-cf"><b>${i18n("Останется")}</b><ul><li>${i18n("камеры, архив, правила и пользователи домена")}</li><li>${i18n("доступ к домену в локальной сети")}</li></ul></div>
    <p class="sub">${i18n("Чтобы подключить домен снова, нужен новый токен с сайта AxxonNet.")}</p>`;
  askConfirm(`${i18n("Отключить")} «${locName(d)}» ${i18n("от AxxonNet?")}`,html,"",i18n("Отключить"),()=>{
    const c=cloudOf(d);c.st="wait";c.act="out";sysUI();
    setTimeout(()=>{c.st="off";c.act=null;toast(`«${locName(d)}» ${i18n("отключён от AxxonNet")}`);if(app==="sys"&&sys==="cloud")sysUI()},1000);
  },{html:true,rawTitle:true});
}

// ── Пульт CCTV (профиль vms.input/1): объект сервера, карточка «Подключение» и «Кнопки» (прототип 118, пробелы A17 и F18) ──
// edit — действие, чью кнопку правили последним: подсказка о помехе стоит под ним, а не под обоими действиями пары
const kbS={uid:null,fn:"global",cap:null,hit:null,edit:null};
function kbBind(n){return drvUnitSchema(n)?.properties?.bindings||{}}
function kbDefault(n){return kbBind(n).default||{}}
function kbCatalog(n){return KINDS.get(nodeKind(n))?.schema?.properties?.actionCatalog?.default||[]}
function kbActName(n,id){const a=kbCatalog(n).find(x=>x.id===id);return i18n(a?a.label:id)}
function kbNode(){const n=find(kbS.uid)?.n;return n&&handOf(n,"kbd")?n:null}
// Запись в черновик: полный набор назначений. Ответ сервера об ошибке устарел с этой правкой
function kbSame(p,q){const a=p||{},b=q||{};return[...new Set([...Object.keys(a),...Object.keys(b)])].every(k=>(a[k]||"")===(b[k]||""))}
// Отказ сервера по назначениям — одной строкой для тоста и для «Не применено»: действие, причина, кнопка
function kbErrText(n,e){
  const act=String(e.field||"").split("/")[3]||"",p=e.params||{},o=kbCatalog(n).find(x=>x.id===p.other),nm=act?`«${kbActName(n,act)}»: `:"";
  if(p.reason==="fixed")return i18n("Кнопки этого пульта задал производитель. Сервер их не меняет.");
  if(p.reason==="unknownAction")return nm+i18n("Сервер не знает это действие. Обновить страницу.");
  if(p.reason==="unknownButton")return nm+kbFill(i18n("У этой модели нет кнопки {button}. Выбрать кнопку из списка."),{button:p.button});
  return nm+kbFill(i18n("Кнопка {button} уже у действия «{action}»."),{button:p.button,action:o?i18n(o.label):p.other});
}
// Фраза целиком — ключ перевода; кнопка и действие встают на свои места ({button}, {action}, {fn}) после перевода
function kbFill(t,m){return t.replace(/\{(\w+)\}/g,(x,k)=>k in m?m[k]:x)}
// Строки плана по назначениям: «Все кнопки — по умолчанию» (bindings: null) или по строке на действие (Merge Patch
// {действие: кнопка | null}). Снятые кнопки идут первыми: сервер судит шаги по очереди, освободившаяся кнопка нужна следующему
function kbPlanRows(live,from,to,out){
  const a=from||{},b=to||{},def=kbDefault(live),cat=kbCatalog(live),base={node:live,key:"xprops",schemaProp:"bindings"};
  if(kbSame(a,b))return;
  if(kbSame(b,def)){
    out.push({...base,from:a,to:null,label:i18n("Кнопки"),fromT:`${i18n("Своих назначений")}: ${Object.keys({...a,...def}).filter(x=>(a[x]||"")!==(def[x]||"")).length}`,toT:i18n("Все кнопки — по умолчанию")});
    return;
  }
  const ord=id=>{const i=cat.findIndex(x=>x.id===id);return i<0?1e6:i};
  Object.keys({...a,...b}).filter(id=>(a[id]||"")!==(b[id]||"")).sort((x,y)=>(b[x]?1:0)-(b[y]?1:0)||ord(x)-ord(y)).forEach(id=>{
    out.push({...base,merge:"kb",from:a[id]??null,to:{[id]:b[id]??null},label:`${i18n("Кнопка")} «${kbActName(live,id)}»`,fromT:a[id]?i18n(a[id]):i18n("нет"),toT:b[id]?i18n(b[id]):i18n("нет")});
  });
}
// Захват: кнопку выбирают щелчком по картинке пульта или в списке. Esc отменяет
function kbOnKey(e){
  if(!kbS.cap)return;
  if(app!=="hw"||!kbNode()||sel!==kbS.uid||tab!=="btn"||document.getElementById("confirm")?.classList.contains("open")){kbS.cap=null;kbCapOff();return}
  if(cbx||e.target.closest?.(".cbx,.kb-pick"))return;
  if(e.key==="Escape"&&!e.ctrlKey&&!e.altKey&&!e.shiftKey){e.preventDefault();e.stopPropagation();kbCapStop()}
}
function kbCapOff(){document.removeEventListener("keydown",kbOnKey,true)}
function kbCapStop(){kbS.cap=null;kbCapOff();gear()}
// Мастер объектов, шаг «Куда и параметры»: модель из схемы вида, порт с вариантами port.examples
function kbWizKind(){return wizKind(wizd.type||"")}
function kbWizOn(){return!!wizd&&!!wizd.type&&handScreen(kbWizKind())==="kbd"}
function kbWizNameDef(){
  const k=kbWizKind();let loaded=0;walkAll(d=>{if(nodeKind(d)===k)loaded++});
  return`${WIZ[wizd.cat]?.types.find(t=>t[0]===wizd.type)?.[1]||kindText(k)} ${Math.max(loaded,wizd.kbN||0)+1}`;
}
// Сколько пультов уже есть: имя по умолчанию — следующий номер. Читается один раз на открытие шага
function kbWizRead(){
  const kind=kbWizKind();if(wizd.kbFor===kind)return;
  const w=wizd;w.kbFor=kind;
  unitsAll({kind}).then(list=>{
    if(wizd!==w)return;
    const was=kbWizNameDef();w.kbN=list.length;
    if(w.vals?.wizName===was)w.vals.wizName=kbWizNameDef();
    if(document.getElementById("wiz").classList.contains("open")&&w.drawn===2)wd();
  }).catch(e=>console.error("kbWizRead",e));
}
function kbWizModel(){const p=kindProps(kbWizKind()).model||{};return wizd.vals?.wizKbModel??p.enum?.[0]??""}
function kbWizFields(){
  const kind=kbWizKind(),ps=kindProps(kind),mp=ps.model||{},pp=ps.port||{},mv=kbWizModel(),err=wizd.kbErr||{};
  const fixed=!!drvSolve(KINDS.get(kind)?.schema,{model:mv}).properties?.bindings?.readOnly;
  const port=wizd.vals?.wizKbPort??(pp.examples||[])[0]??"";
  return`<div><label for="wizKbModel">${escHtml(propLabel(mp,"model"))}</label><select id="wizKbModel" ${onEv("change",["wizKbModelSet"])}>${(mp.enum||[]).map(v=>`<option value="${escHtml(v)}" ${v===mv?"selected":""}>${escHtml(textOf(mp["x-enum-labels"]?.[v])||v)}</option>`).join("")}</select>
      ${fixed?`<p class="sub">${i18n("Кнопки этого пульта задал производитель. Axxon One их не меняет.")}</p>`:""}${err.model?`<p class="sub dev-addr-warn">${escHtml(err.model)}</p>`:""}</div>
    <div><label>${escHtml(propLabel(pp,"port"))}</label>${comboHtml({src:"port",value:port,on:["wizKbPortSet"],free:true,inline:false,aria:escHtml(propLabel(pp,"port")),ctx:{examples:pp.examples||[]}})}
      <p class="sub">${i18n("Ввести USB или COM-порт сервера, например COM3.")}</p>${err.port?`<p class="sub dev-addr-warn">${escHtml(err.port)}</p>`:""}</div>`;
}
function wizKbModelSet(){wizd.kbErr=null;wd()}
function wizKbPortSet(v){wizd.vals=wizd.vals||{};wizd.vals.wizKbPort=v;if(wizd.kbErr)delete wizd.kbErr.port}

// ── Лицензии по ключам: GET /licenses/keys; мастер, снятие доменов и удаление — PATCH и DELETE (прототип 132, запрос 175416Z, п. 4) ──
// Ключ Axxon One действует на один домен или на несколько. Домены одного ключа берут лицензии из общего пула;
// лицензии разных ключей не складываются. Поэтому карточка — у ключа, а в ней — домены ключа и доля каждого.
// Лимит домена — потолок: сколько лицензий функции домен может взять из пула, не больше (не доля и не резерв).
// Порядок функций на экране; подпись — LicenseKeyFeature.label сервера, без неё — эта, незнакомый код — как есть
const LIC_FEATS=[["cameras","IP-камеры"],["acfa","СКУД"],["faceSearch","Поиск лиц"],["faceRt","Распознавание лиц"],["lpr","Распознавание номеров"],["videoAnalytics","Видеоаналитика"],["privacyMasking","Маскирование по людям"],["tagTrackPro","Tag&Track Pro"],["fire","Пожар и дым"]];
// Тип ключа (LicenseKey.product, список открыт): знакомый — словом, незнакомый — как есть
const LIC_PRODUCTS={demo:"Demo",free:"Free",start:"Start",professional:"Professional",enterprise:"Enterprise",unified:"Unified"};
// Ключи с сервера в виде экрана: dom — номера доменов в списке domains; f[код] = [[занято в домене 1, в домене 2…], всего];
// lim[код] = [лимит домена 1, домена 2…], null — без ограничения. Всего null (без предела) — Infinity.
// hid — домены ключа, которых нет в дереве: PATCH их сохраняет. api — ключ как есть, для отмены
let LIC_KEYS=[],licKeysSt=null,licKeysErr="",licKeysP=null,licOwn={},licLoadN=0,licDomSig="";
function licKeysStSet(v){return licKeysSt=v}
function licKeysPSet(v){return licKeysP=v}
const LIC_LABELS={},LIC_NAMES={},licOpen=new Set();
function licFromApi(k){
  const dom=[],seen=[];
  k.domainIds.forEach(id=>{const i=domains.findIndex(d=>d.id===id);if(i>=0){dom.push(i);seen.push(id)}});
  const f={},lim={},lab={};
  k.features.forEach(x=>{
    const by=seen.map(id=>x.domains.find(d=>d.domainId===id)||{used:0,limit:null});
    f[x.code]=[by.map(d=>d.used),x.total==null?Infinity:x.total];
    if(by.some(d=>d.limit!=null))lim[x.code]=by.map(d=>d.limit);
    const t=x.label?textOf(x.label):"";if(t){lab[x.code]=t;LIC_LABELS[x.code]=t}
  });
  const days=k.expiresAt==null?null:Math.ceil((Date.parse(k.expiresAt)-Date.now())/864e5);
  return{id:k.id,serial:k.serial,product:LIC_PRODUCTS[k.product]||k.product,edition:k.edition||"",days,expiresAt:k.expiresAt,state:k.state,stateText:k.stateText||"",
    dom,f,lim,lab,hid:k.domainIds.filter(id=>!seen.includes(id)),fileId:k.fileId||"",version:k.version,api:k};
}
// Ключи держат номера доменов в списке domains. Список пересобран (hwFill: домен удалён, кэш перечитан) — номера заново по id
function licSync(){const sig=domains.map(d=>d.id).join();if(sig!==licDomSig){licDomSig=sig;LIC_KEYS=LIC_KEYS.map(k=>licFromApi(k.api))}}
function licRepaintAll(){if(app==="sys"&&sys==="lic")sysUI();else if(app==="hw")paint()}
// Ключи читаются один раз и после каждой записи (force). Без listLicenseKeys ключей нет: страница говорит об этом
function licKeysLoad(force){
  if(!can("listLicenseKeys")){LIC_KEYS=[];licKeysSt="off";return Promise.resolve()}
  if(licKeysP&&!force)return licKeysP;
  if(licKeysSt!=="ok")licKeysSt="loading";
  const n=++licLoadN;
  return licKeysP=API.get("/licenses/keys").then(r=>{if(n!==licLoadN)return;LIC_KEYS=r.items.map(licFromApi);licDomSig=domains.map(d=>d.id).join();licKeysSt="ok";licOwn={};licOpen.clear();licRepaintAll()},
    e=>{if(n!==licLoadN)return;licKeysSt="err";licKeysErr=problemText(e);licKeysP=null;licRepaintAll()});
}
function licKeysRetry(){licKeysLoad(true);licRepaintAll()}
function licFeatName(c){return LIC_LABELS[c]||(LIC_FEATS.find(x=>x[0]===c)||[c,c])[1]}
function licFeatOrder(c){const i=LIC_FEATS.findIndex(x=>x[0]===c);return i<0?LIC_FEATS.length:i}
function licTot(t){return isFinite(t)?String(t):i18n("без предела")}
function licDoms(k){return k.dom.map(i=>domains[i]).filter(Boolean)}
// Пока ключи не прочтены, ключей нет и доменов «без ключа» тоже нет: иначе до ответа сервера все домены были бы без ключа
function licKeys(){
  if(licKeysSt===null)licKeysLoad();
  if(licKeysSt!=="ok")return[];
  licSync();
  const ks=LIC_KEYS.map(k=>({...k,doms:licDoms(k)}));
  domains.forEach((d,i)=>{if(!ks.some(k=>k.doms.includes(d)))ks.push({id:"none-"+i,none:true,product:"—",serial:"—",days:null,state:"missing",dom:[i],doms:[d],lim:{},f:{},lab:{}})});
  return ks;
}
// Функция, которой в ключе нет (всего 0, занято 0), не показывается: у бесплатной версии это СКУД
function licData(k){
  const exp=k.expiresAt?new Date(k.expiresAt):null;
  const feats=Object.keys(k.f).sort((a,b)=>licFeatOrder(a)-licFeatOrder(b)).map(c=>{const by=k.doms.map((d,j)=>k.f[c][0][j]||0),lim=k.doms.map((d,j)=>(k.lim?.[c]||[])[j]??null);
    return{code:c,n:k.lab?.[c]||licFeatName(c),by,lim,used:by.reduce((a,b)=>a+b,0),total:k.f[c][1]}}).filter(f=>f.total||f.used);
  const over=feats.filter(f=>f.used>f.total);
  const off=k.doms.filter(d=>d.online===false);
  const state=!k.doms.length?"unassigned":off.length===k.doms.length?"offline":k.state;
  // Домен упёрся в свой лимит или занял больше лимита
  const atLim=[];feats.forEach(f=>f.lim.forEach((l,j)=>{if(l!=null&&f.by[j]>=l)atLim.push({f,j,l})}));
  return{...k,exp,feats,over,off,state,atLim};
}
// Ключи выбранных доменов: общий ключ показан целиком, даже если выбран один его домен — пул у них один.
// Ключ без доменов виден только при «Все домены»
function licShownKeys(){const sh=optShownDomains();return licKeys().filter(k=>k.doms.some(d=>sh.includes(d))||(!k.doms.length&&!domainFilter))}
function licKeyName(L){return L.none?i18n("Без ключа"):L.serial!=="—"?`${i18n("Ключ")} ${L.serial}`:`${i18n("Ключ")} ${L.product}`}
function licDomList(L){return L.doms.map(locName).join(", ")}
function licDays(n){return`${n} ${i18n(plural(n,"день|дня|дней"))}`}
function licStateChip(L){
  const m={active:["ok","Действует"],expiring:["warn",`Кончается через ${licDays(L.days)}`],expired:["err","Срок истёк"],mismatch:["err","Ключ не подходит"],missing:["err","Нет ключа"],unassigned:["mu","Не назначен доменам"],offline:["mu",`Нет связи · данные на ${OPT_OBSERVED}`]}[L.state]||["mu",L.state];
  return`<span class="lic-st lic-st-${m[0]}">${i18n(m[1])}</span>`;
}
// Редакция ключа (LicenseKey.edition, 0.60.0): free — метка «Бесплатная версия»; незнакомая — строкой «Редакция» в карточке
function licEdChip(L){return L.edition==="free"?`<span class="lic-st lic-st-mu lic-ed">${i18n("Бесплатная версия")}</span>`:""}
// Что требует внимания: по убыванию срочности. Беда общего ключа — у всех его доменов, поэтому домены названы
function licIssues(){
  const out=[];
  licShownKeys().forEach(k=>{const L=licData(k),n=L.none?locName(L.doms[0]):L.doms.length?`${licKeyName(L)} (${licDomList(L)})`:licKeyName(L);
    if(L.state==="missing"){out.push({k,lvl:3,t:`${n}: ${i18n("нет ключа, поэтому камеры домена не работают")}`});return}
    if(L.state==="unassigned"){out.push({k,lvl:1,t:`${n}: ${i18n("не назначен ни одному домену, поэтому его лицензии никто не использует")}`});return}
    if(L.state==="mismatch")out.push({k,lvl:3,t:`${n}: ${i18n("ключ не подходит, поэтому лицензии не действуют")}`});
    if(L.state==="expired")out.push({k,lvl:3,t:`${n}: ${i18n("срок ключа истёк, поэтому лицензии не действуют")}`});
    L.over.forEach(f=>out.push({k,lvl:3,t:`${n}: ${i18n(f.n)} — ${f.used} ${i18n("из")} ${f.total}, ${i18n("без лицензии")} ${f.used-f.total}`}));
    if(L.state==="expiring")out.push({k,lvl:2,t:`${n}: ${i18n("ключ кончается через")} ${licDays(L.days)}${L.doms.length>1?`, ${i18n("затронет доменов")}: ${L.doms.length}`:""}`});
    L.atLim.forEach(({f,j,l})=>out.push({k,lvl:f.by[j]>l?2:1,t:`${n}: ${locName(L.doms[j])} — ${i18n(f.n)} ${f.by[j]} ${i18n("из лимита")} ${l}${f.by[j]>l?`, ${i18n("без лицензии")} ${f.by[j]-l}`:f.used<f.total?`, ${i18n("в пуле свободно")} ${licTot(f.total-f.used)}`:""}`}));
    L.feats.filter(f=>f.used===f.total&&f.total>0).forEach(f=>out.push({k,lvl:1,t:`${n}: ${i18n(f.n)} — ${i18n("заняты все")} ${f.total}`}));
    L.off.forEach(d=>out.push({k,lvl:1,t:`${n}: ${locName(d)} — ${i18n("нет связи. Консоль показывает данные на")} ${OPT_OBSERVED}`}));
  });
  return out.sort((a,b)=>b.lvl-a.lvl);
}
// Полоса пула: доля каждого домена — свой отрезок; домен вне выбора — бледнее
function licBar(L,f){
  const tot=isFinite(f.total)?f.total:f.used,cls=f.used>f.total?"err":isFinite(f.total)&&f.used>=tot*.9?"warn":"ok",base=Math.max(tot,f.used)||1,sh=optShownDomains();
  const segs=f.by.map((u,j)=>u?`<span class="lic-seg${j%4}${sh.includes(L.doms[j])?(L.doms.every(x=>sh.includes(x))?"":" lic-hl"):" lic-dim"}" style="width:${u/base*100}%" data-tip="${escHtml(`${locName(L.doms[j])}: ${u}${f.lim[j]!=null?` ${i18n("из лимита")} ${f.lim[j]}`:""}`)}"></span>`:"").join("");
  const lab=L.doms.length>1?f.by.map((u,j)=>`${locName(L.doms[j])} ${u}`).join(", ")+`; ${i18n("всего")} ${f.used} ${i18n("из")} ${licTot(f.total)}`:`${f.used} ${i18n("из")} ${licTot(f.total)}`;
  // Общий ключ: доли раскрашены по доменам (как метки доменов), превышение — красная черта на границе пула
  const mark=f.used>f.total?`<i class="lic-lim" style="left:${f.total/base*100}%" data-tip="${escHtml(`${i18n("В ключе")}: ${f.total}`)}"></i>`:"";
  return`<div class="lic-bar lic-bar-${L.doms.length>1?"dom":cls}" role="img" aria-label="${escHtml(lab)}">${segs}${mark}</div>`;
}
// Кто занимает функцию: GET /licenses?domainId — owners (uid) и ownersTotal по каждому домену ключа; читается при раскрытии
function licOwnHtml(L,f){
  if(L.doms.some(d=>!licOwn[d.id]))return`<span class="sub">${i18n("Загрузка…")}</span>`;
  let more=0;
  const chips=L.doms.flatMap((d,j)=>{const o=licOwn[d.id][f.code];if(!o)return[];more+=Math.max(0,o.total-o.owners.length);
    return o.owners.map(uid=>{const x=find(uid);return`<span class="lic-ownc">${L.doms.length>1?`<i class="lic-sw lic-seg${j%4}" data-tip="${escHtml(locName(d))}"></i>`:""}${escHtml(x?locName(x.n):LIC_NAMES[uid]||uid)}</span>`})}).join("");
  return chips?chips+(more?`<span class="sub">${i18n("и ещё")} ${more}</span>`:""):`<span class="sub">${i18n("Сервер не назвал объекты")}</span>`;
}
function licFeatRow(L,f){
  const fin=isFinite(f.total),free=fin?f.total-f.used:null,key=`${L.id}:${f.code}`,cam=f.code==="cameras";
  const ownTxt=cam&&L.doms.length?`<button type="button" class="lk lk-act" ${onEv("click",["licShowCams",L.id,f.used>f.total])}>${i18n(f.used>f.total?"Без лицензии: ":"Показать камеры")+(f.used>f.total?f.used-f.total:"")}</button>`
    :f.used&&can("listLicenses")?`<button type="button" class="lk lk-act" aria-expanded="${licOpen.has(key)}" ${onEv("click",["licToggle",key,L.id])}>${i18n("Кто занимает")}: ${f.used}</button>`:f.used?"":`<span class="sub">${i18n("не используется")}</span>`;
  return`<tr class="${f.used>f.total?"lic-over":""}"><td data-tip="${escHtml(i18n(f.n))}">${escHtml(i18n(f.n))}<div class="lic-nbar">${licBar(L,f)}</div></td><td>${licBar(L,f)}</td><td class="lic-num"><b>${f.used}</b> ${i18n("из")} ${escHtml(licTot(f.total))}</td>
    <td class="lic-num" data-h="${free!=null&&free<0?"":escHtml(i18n("свободно"))}">${free==null?"—":free<0?`<span class="lic-neg">${i18n("не хватает")} ${-free}</span>`:free}</td><td>${ownTxt}</td></tr>
    ${!cam&&licOpen.has(key)?`<tr class="lic-own"><td></td><td colspan="4">${licOwnHtml(L,f)}</td></tr>`:""}`;
}
// Домены ключа: у каждого — его доля пула и лимиты; домен вне выбора — бледнее, домен без связи — с пометкой
function licDomRow(L){
  const sh=optShownDomains(),cam=L.feats.find(f=>f.code==="cameras"),rm=!L.none&&can("patchLicenseKey");
  return`<div class="lic-doms">${L.doms.map((d,j)=>{const ns=(d.servers||[]).length;
    const lims=L.feats.filter(f=>f.lim[j]!=null).map(f=>`<span class="${f.by[j]>=f.lim[j]?"lic-warn":""}">${escHtml(i18n(f.n))} ${f.by[j]} ${i18n("из")} ${f.lim[j]}</span>`);
    return`<span class="lic-dom${sh.includes(d)?"":" lic-dim"}">${L.doms.length>1?`<i class="lic-sw lic-seg${j%4}${sh.includes(d)&&!L.doms.every(x=>sh.includes(x))?" lic-hl":""}"></i>`:""}<button type="button" class="lk" ${onEv("click",["licGoDomLic",d.id])}>${escHtml(locName(d))}</button>
    <span class="sub">${ns} ${i18n(plural(ns,"сервер|сервера|серверов"))}${cam&&L.doms.length>1?` · ${i18n("камер")} ${cam.by[j]}`:""}${d.online===false?` · ${i18n("нет связи")}`:""}${lims.length?` · ${i18n("лимит")}: ${lims.join(", ")}`:""}</span>
    ${rm?`<button type="button" class="lic-rm" data-tip="${escHtml(i18n("Снять с ключа"))}" aria-label="${escHtml(`${i18n("Снять с ключа")}: ${locName(d)}`)}" ${onEv("click",["licRmDom",L.id,String(L.dom[j])])}>${lu("x",12)}</button>`:""}</span>`}).join("")}</div>`;
}
function licCard(K){
  const L=licData(K),ro=L.state==="offline",sh=optShownDomains(),shared=L.doms.length>1;
  const exp=L.exp?new Intl.DateTimeFormat("ru-RU",{day:"numeric",month:"long",year:"numeric"}).format(L.exp):i18n("бессрочно");
  const outside=L.doms.filter(d=>!sh.includes(d));
  const acts=L.none?(can("createLicenseKey")?`<button type="button" class="btn s pri" ${onEv("click",["licWzOpen","",String(L.dom[0])])}>${i18n("Добавить ключ…")}</button>`:"")
    :`${can("patchLicenseKey")?`<button type="button" class="btn s" ${ro?"disabled":""} ${onEv("click",["licWzOpen",L.id])}>${i18n(L.doms.length?"Домены и лимиты…":"Назначить домены…")}</button>`:""}<button type="button" class="btn s" ${ro?"disabled":""} ${onEv("click",["licLoadKey",L.id])}>${i18n("Заменить ключ…")}</button>`;
  const ed=L.edition&&L.edition!=="free"?`<div><span>${i18n("Редакция")}</span><b>${escHtml(L.edition)}</b></div>`:"";
  return`<div class="card lic-card lic-${L.state}" data-lic="${escHtml(L.id)}"><div class="ch lic-hd"><span class="lic-dn">${escHtml(licKeyName(L))}</span>${licEdChip(L)}${shared?`<span class="lic-st lic-st-mu">${i18n("Общий")} · ${L.doms.length} ${i18n(plural(L.doms.length,"домен|домена|доменов"))}</span>`:""}${licStateChip(L)}
      <span class="lic-acts">${acts}</span></div>
    <div class="cb">
      ${L.none?"":`<div class="lic-meta"><div><span>${i18n("Тип")}</span><b>${escHtml(L.product)}</b></div>${ed}<div><span>${i18n("Серийный номер")}</span><b>${escHtml(L.serial)}</b></div>
        <div><span>${i18n("Действует до")}</span><b class="${L.state==="expiring"||L.state==="expired"?"lic-warn":""}">${escHtml(exp)}</b></div><div><span>${i18n("Серверов")}</span><b>${L.doms.reduce((a,d)=>a+(d.servers||[]).length,0)}</b></div></div>`}
      ${L.doms.length?licDomRow(L):`<div class="nt" role="note">${i18n(can("patchLicenseKey")?"Ключ не назначен ни одному домену, поэтому его лицензии никто не использует. Чтобы назначить домены, нажать «Назначить домены…».":"Ключ не назначен ни одному домену, поэтому его лицензии никто не использует.")}</div>`}
      ${L.none?`<div class="nt err" role="status">${i18n("У домена нет ключа, поэтому его камеры и детекторы не работают. Добавить ключ или назначить домену общий ключ.")}</div>`:""}
      ${shared?`<div class="nt" role="note">${outside.length?`${i18n("Ключ общий с")} ${outside.map(locName).join(", ")}: ${i18n("консоль показывает их долю бледнее, но эта доля занимает тот же пул.")}`:i18n("Домены берут лицензии из одного пула. Свободную лицензию получает домен, который первым подключит устройство. Лимит домена — это наибольшее число лицензий, которое домен может взять.")}</div>`:""}
      ${L.stateText?`<div class="nt err" role="status">${escHtml(i18n(L.stateText))}</div>`:""}
      ${L.feats.length?`<table class="lic-tb"><colgroup><col class="lic-c1"><col class="lic-c2"><col class="lic-c3"><col class="lic-c4"><col class="lic-c5"></colgroup>
        <tr><th>${i18n("Функция")}</th><th>${i18n(shared?"Занято по доменам":"Занято")}</th><th class="lic-num">${i18n("Сколько")}</th><th class="lic-num">${i18n("Свободно")}</th><th></th></tr>
        ${L.feats.map(f=>licFeatRow(L,f)).join("")}</table>`:""}
      ${L.none?"":`<div class="lic-foot">${L.doms.length>1&&can("patchLicenseKey")?`<button type="button" class="btn s" ${ro?"disabled":""} ${onEv("click",["licRmAll",L.id])}>${i18n("Снять все домены…")}</button>`:""}${can("deleteLicenseKey")?`<button type="button" class="btn s danger" ${ro?`disabled data-tip="${escHtml(i18n("Нет связи с доменами ключа"))}"`:""} ${onEv("click",["licDelKey",L.id])}>${i18n("Удалить ключ…")}</button>`:""}</div>`}
    </div></div>`;
}
function licUI(o){
  if(licKeysSt===null)licKeysLoad();
  const doms=optShownDomains(),hd=sub=>mainHd("Опции",`<span class="hd-ic">${lu(o.i)}</span>${o.n}`,sub);
  const where=`<div class="op-where">${lu("id-card")}<span>${i18n("Ключ действует на один домен или на несколько. Домены одного ключа берут лицензии из общего пула. Лицензии разных ключей не складываются.")}</span>${doms.length>1?"":`<button type="button" class="lk lk-act" ${onEv("click",["pickDomain",""])}>${i18n("Все домены")}</button>`}</div>`;
  if(licKeysSt!=="ok"){
    const msg=licKeysSt==="loading"?`<p class="sub" role="status">${i18n("Консоль читает ключи с сервера…")}</p>`
      :licKeysSt==="off"?`<div class="nt" role="note">${i18n("Система не показывает ключи лицензий. Ключи можно посмотреть в Axxon One.")}</div>`
      :`<div class="nt err" role="alert">${i18n("Консоль не прочла ключи.")} ${escHtml(licKeysErr)} <button type="button" class="lk lk-act" ${onEv("click",["licKeysRetry"])}>${i18n("Повторить")}</button></div>`;
    paintMain(hd("")+`<div class="sc op-page">${where}${msg}</div>`);return;
  }
  const keys=licShownKeys(),iss=licIssues();
  let body=where;
  if(can("createLicenseKey"))body+=`<div class="lic-tools"><button type="button" class="btn pri s" ${onEv("click",["licWzOpen",""])}>${lu("plus")}${i18n("Добавить ключ…")}</button></div>`;
  if(!LIC_KEYS.length)body+=`<div class="nt" role="note">${i18n("В системе нет ни одного ключа. Без ключа камеры не работают. Чтобы добавить ключ, нажать «Добавить ключ…».")}</div>`;
  if(iss.length)body+=`<div class="card lic-att"><div class="ch">${i18n("Требует внимания")}: ${iss.length}</div><div class="cb"><ul class="lic-iss">${iss.map(x=>`<li class="lic-l${x.lvl}"><button type="button" class="lk" ${onEv("click",["licGoKey",x.k.id])}>${escHtml(x.t)}</button></li>`).join("")}</ul></div></div>`;
  else body+=`<p class="sub">${i18n("Все ключи действуют. Свободные лицензии есть.")}</p>`;
  body+=keys.map(licCard).join("");
  paintMain(hd(`${i18n("Ключи")}: ${keys.filter(k=>!k.none).length} · ${doms.length>1?`${i18n("Домены")}: ${doms.length}`:escHtml(locName(doms[0]||{name:""}))}`)+`<div class="sc op-page">${body}</div>`);
}
function licToggle(key,kid){
  if(licOpen.has(key)){licOpen.delete(key);sysUI();return}
  licOpen.add(key);
  const L=licKeys().find(x=>x.id===kid),need=(L?L.doms:[]).filter(d=>!licOwn[d.id]);
  const n=licLoadN;
  if(need.length)Promise.all(need.map(d=>API.get("/licenses",{domainId:d.id}).then(r=>{if(n!==licLoadN)return;licOwn[d.id]=licOwnRows(r)},
    ()=>{if(n===licLoadN)licOwn[d.id]={}}))).then(licOwnNames).then(licRepaint);
  sysUI();
}
// Строка функции в домене: owners и total (ownersTotal) — кто занимает; used и cap — занято и сколько можно в домене (cap null — без предела)
function licOwnRows(r){
  return Object.fromEntries(r.items.map(x=>[x.kind,{owners:x.owners||[],total:x.ownersTotal??(x.owners||[]).length,used:x.used,cap:x.total==null?null:x.total,name:x.label?textOf(x.label):""}]));
}
// ── Лицензии детекторов (пункт C19) ──
// Семейство детектора → функция ключа: правило сервера (api/BACKEND.md, «Лицензии детекторов»), контракт его не отдаёт.
// Семейства, которого здесь нет, лицензия не касается. Кто занимает функцию, называет сервер: owners домена
const LIC_DET_FEAT={lpr:"lpr",linecross:"videoAnalytics",abandoned:"videoAnalytics",disappeared:"videoAnalytics",crowd:"videoAnalytics",privacy:"privacyMasking"};
const licOwnAsk=new Set(),licOwnAt={};
// Владельцы меняются без действий с ключами: детектор создали, удалили, сменили семейство. Поэтому экран детекторов
// перечитывает владельцев домена, когда прочтённым больше LIC_OWN_TTL мс; пока ответа нет, остаются прежние
const LIC_OWN_TTL=30000;
let licOwnPaintQ=false;
// Ответы доменов приходят порознь — экран перерисовывается один раз за кадр
function licOwnPaint(){if(licOwnPaintQ)return;licOwnPaintQ=true;requestAnimationFrame(()=>{licOwnPaintQ=false;licRepaintAll()})}
// Владельцев функций домена читают раз на домен (кэш licOwn общий со страницей ключей) и снова — после LIC_OWN_TTL.
// Имена владельцев здесь не нужны: детектору хватает uid. Не прочли — строки домена нет, и ложной тревоги нет
function licOwnEnsure(domId){
  if(!domId||licOwnAsk.has(domId)||!can("listLicenses"))return;
  if(licOwn[domId]&&licOwnAt[domId]&&Date.now()-licOwnAt[domId]<LIC_OWN_TTL)return;
  if(licOwn[domId]&&!licOwnAt[domId]){licOwnAt[domId]=Date.now();return}
  licOwnAsk.add(domId);
  const n=licLoadN;
  API.get("/licenses",{domainId:domId}).then(r=>{if(n===licLoadN){licOwn[domId]=licOwnRows(r);licOwnAt[domId]=Date.now()}},()=>{if(n===licLoadN&&!licOwn[domId])licOwn[domId]={};licOwnAt[domId]=Date.now()})
    .then(()=>{licOwnAsk.delete(domId);licOwnPaint()});
}
// Функция ключа, которую занимает детектор d, и её строка в домене. null — детектор лицензии не занимает; row null — строки ещё нет
function licDetInfo(d){
  const code=LIC_DET_FEAT[DET_KIND_CODE[d.kind]||d.kind];
  if(!code)return null;
  const dom=nodeDomainId(d);if(!dom)return null;
  licOwnEnsure(dom);
  const row=licOwn[dom]?.[code]||null;
  return{code,dom,row,wait:!row&&licOwnAsk.has(dom),name:row?.name||licFeatName(code)};
}
// Без лицензии: в строке домена заняты все лицензии, а детектора среди владельцев нет. Список владельцев обрезан — за его границей молчим
function licDetNo(d){
  if(d.enabled===false)return false;
  const r=licDetInfo(d)?.row;
  return!!r&&r.cap!=null&&r.used>=r.cap&&r.total<=r.owners.length&&!r.owners.includes(d.id);
}
// Имена владельцев, которых нет в дереве (СКУД, детекторы): GET /units?ids — частями по idsMax
function licOwnNames(){
  const ids=[...new Set(Object.values(licOwn).flatMap(o=>Object.values(o).flatMap(x=>x.owners)))].filter(u=>!find(u)&&!LIC_NAMES[u]),n=LIM.idsMax||200,parts=[];
  for(let i=0;i<ids.length;i+=n)parts.push(ids.slice(i,i+n));
  return Promise.all(parts.map(p=>API.get("/units",{ids:p.join(","),limit:p.length}).then(r=>r.items.forEach(u=>{LIC_NAMES[u.uid]=u.name}),()=>{})));
}
function licGoKey(id){const el=document.querySelector(`[data-lic="${CSS.escape(id)}"]`);if(!el)return;el.scrollIntoView({block:"start",behavior:"smooth"});accFlash(()=>[el.querySelector(".lic-hd")])}
function licLoadKey(id){toast(i18n("В макете ключ заменить нельзя. В системе нужно выбрать файл ключа или ввести серийный номер, затем активировать ключ. Домены и лимиты останутся."))}
// Камеры ключа: один домен — фильтр на него; общий ключ — все домены, открыты домены ключа
function licShowCams(kid,over){
  const k=licKeys().find(x=>x.id===kid);if(!k||!k.doms.length)return;
  navMark();goApp("hw");domainFilterSet(k.doms.length===1?k.doms[0].id:"");selSet(k.doms[0].id);tabSet("gen");k.doms.forEach(d=>open.add(d.id));renderDomainMenu();
  statusFilts.clear();if(over)statusFilts.add("license");
  applyFiltersFromState();paint();hwFlashLanding();
}

// ── Изменения ключей: PATCH /licenses/keys/{id} (домены и лимиты одним вызовом), DELETE, отмена — тем же API ──
function licKeyOf(i){licSync();return LIC_KEYS.find(x=>x.dom.includes(i))||null}
// Сколько занято доменом сейчас — по его ключу; у домена без ключа сервер счётчиков не даёт
function licDomUse(i){
  const k=licKeyOf(i);
  if(k){const j=k.dom.indexOf(i);return Object.fromEntries(Object.entries(k.f).map(([c,v])=>[c,v[0][j]||0]))}
  return{};
}
function licRepaint(){if(app==="sys"&&sys==="lic")sysUI()}
// Лимиты ключа в виде мастера: lim[код][номер домена] = лимит или null
function licLimObj(k){return Object.fromEntries(Object.entries(k.lim||{}).map(([c,a])=>[c,Object.fromEntries(k.dom.map((i,j)=>[i,a[j]??null]))]))}
// Тело PATCH: домены целиком и лимит каждой пары «домен — функция»; у ключа на один домен лимитов нет (null снимает прежний)
function licPatchBody(k,ids,lim){
  const many=ids.length+(k.hid||[]).length>1;
  return{domainIds:[...(k.hid||[]),...ids.map(i=>domains[i].id)],
    limits:ids.flatMap(i=>Object.keys(k.f).map(c=>{const v=many?lim?.[c]?.[i]:null;return{domainId:domains[i].id,feature:c,limit:v==null||v===""?null:+v}}))};
}
// Снимок для «Отменить»: домены и лимиты всех ключей, как их вернул сервер
function licSnapOne(k){return{id:k.id,domainIds:k.api.domainIds.slice(),limits:k.api.features.flatMap(f=>f.domains.map(d=>({domainId:d.domainId,feature:f.code,limit:d.limit??null})))}}
// ids — номера доменов, которые получит ключ k: снимок — сам ключ и ключи, у которых эти домены сейчас
function licSnap(k,ids){return LIC_KEYS.filter(x=>x.id===k.id||x.dom.some(i=>ids.includes(i))).map(licSnapOne)}
// Версии ключей снимка после записи: «Отменить» не перепишет чужую правку, сделанную после
function licSnapVer(snap){snap.forEach(s=>{s.after=LIC_KEYS.find(k=>k.id===s.id)?.version??null})}
// Отмена: тот же PATCH с прежними доменами и лимитами (LicenseKeyPatch). Сначала ключи, которые отдают домены: домен,
// который вернётся на прежний ключ, сервер снимет с нового в том же вызове
async function licRestore(snap){
  try{
    await licKeysLoad(true);
    const cur=id=>LIC_KEYS.find(k=>k.id===id),gives=s=>cur(s.id).api.domainIds.filter(d=>!s.domainIds.includes(d)).length;
    if(snap.some(s=>!cur(s.id)||cur(s.id).version!==s.after)){toast(i18n("Ключи изменили после этой правки, поэтому консоль её не отменила"));return}
    const same=s=>{const c=licSnapOne(cur(s.id));return JSON.stringify([c.domainIds,c.limits])===JSON.stringify([s.domainIds,s.limits])};
    const todo=snap.filter(s=>!same(s)).sort((a,b)=>gives(b)-gives(a));
    for(const s of todo){const k=cur(s.id);if(!k)continue;await API.patch(`/licenses/keys/${s.id}`,{domainIds:s.domainIds,limits:s.limits.filter(l=>s.domainIds.includes(l.domainId))},k.version);await licKeysLoad(true)}
    toast(i18n("Изменение отменено"));
  }catch(e){toast(problemText(e));licKeysLoad(true)}
}
// Записать домены и лимиты ключа; тост с «Отменить»
function licWrite(k,ids,lim,msg){
  const snap=licSnap(k,ids);
  return API.patch(`/licenses/keys/${k.id}`,licPatchBody(k,ids,lim),k.version).then(()=>licKeysLoad(true)).then(()=>{
    licSnapVer(snap);
    toastAction("licrm",msg,i18n("Отменить"),()=>licRestore(snap),10000);
  },e=>{toast(problemText(e));licKeysLoad(true)});
}
// Что пропадёт и что останется, если снять домены с ключа
function licRmHtml(k,ids){
  const L=licData({...k,doms:licDoms(k)}),rest=k.dom.filter(i=>!ids.includes(i)).map(i=>escHtml(locName(domains[i])));
  const lost=ids.map(i=>{const j=k.dom.indexOf(i),items=L.feats.filter(f=>f.by[j]).map(f=>`${escHtml(i18n(f.n))} ${f.by[j]}`);
    return`<li><b>${escHtml(locName(domains[i]))}</b>: ${items.length?`${items.join(", ")} — ${i18n("эти устройства перестанут работать, пока домен не получит ключ")}`:i18n("лицензий сейчас не занимает")}</li>`}).join("");
  const freed=L.feats.map(f=>[f,ids.reduce((a,i)=>a+(f.by[k.dom.indexOf(i)]||0),0)]).filter(x=>x[1]).map(([f,n])=>`${escHtml(i18n(f.n))} ${n}`);
  const many=ids.length>1;
  return`<p>${ids.map(i=>`<b>${escHtml(locName(domains[i]))}</b>`).join(", ")} ${i18n(many?"снимутся с ключа":"снимется с ключа")} <b>${escHtml(k.serial)}</b>.</p>
    <div class="lw-cf lw-cf-lost"><b>${i18n("Пропадёт")}</b><ul>${lost}<li>${i18n(many?"лимиты этих доменов в ключе":"лимиты домена в ключе")}</li></ul></div>
    <div class="lw-cf"><b>${i18n("Останется")}</b><ul><li>${rest.length?`${i18n("ключ и его домены")}: ${rest.join(", ")}`:i18n("ключ без доменов. Ключ можно назначить снова")}</li><li>${i18n("камеры, архив и настройки доменов")}</li>${freed.length?`<li>${i18n("в пуле освободится")}: ${freed.join(", ")}</li>`:""}</ul></div>`;
}
function licRmDom(kid,i){
  i=+i;const k=LIC_KEYS.find(x=>x.id===kid);if(!k||!k.dom.includes(i))return;
  askConfirm("Снять домен с ключа?",licRmHtml(k,[i]),"","Снять с ключа",()=>{
    licWrite(k,k.dom.filter(x=>x!==i),licLimObj(k),`${locName(domains[i])} ${i18n("снят с ключа")} ${k.serial}`);
  },{html:true,typeCount:1,countLabel:"Чтобы подтвердить, ввести число доменов, которые вы снимаете с ключа"});
}
// Снять с ключа все его домены: ключ остаётся, его можно назначить снова
function licRmAll(kid){
  const k=LIC_KEYS.find(x=>x.id===kid);if(!k||!k.dom.length)return;const ids=k.dom.slice();
  askConfirm("Снять все домены с ключа?",licRmHtml(k,ids),"","Снять все домены",()=>{
    licWrite(k,[],{},`${i18n("С ключа")} ${k.serial} ${i18n("сняты домены")}: ${ids.length}`);
  },{html:true,typeCount:ids.length,countLabel:"Чтобы подтвердить, ввести число доменов, которые вы снимаете с ключа"});
}
// Файл с сервера: ссылка stub:// — подставной файл стенда, его браузер не скачает, поэтому консоль говорит, что скачала бы
function licDownload(url,name){
  if(/^stub:/.test(url)){toast(`${i18n("В макете файл не скачивается. В системе браузер сохранит файл")} ${name}`);return}
  const a=document.createElement("a");a.href=url;a.download=name||"";document.body.appendChild(a);a.click();a.remove();
}
// Файл ключа перед удалением (0.60.0): GET /licenses/keys/{id}/file даёт ссылку на короткое время — берём её перед самым скачиванием
function licSaveFile(id){
  const k=LIC_KEYS.find(x=>x.id===id);if(!k)return;
  API.get(`/licenses/keys/${id}/file`).then(r=>licDownload(r.url,`${k.serial}.lic`)).catch(e=>toast(problemText(e)));
}
// Удалить ключ: его домены остаются без лицензий. «Отменить» добавляет ключ снова — тем же файлом (сервер снова держит его
// временным) или тем же серийным номером — и возвращает домены и лимиты
function licDelKey(kid){
  const k=LIC_KEYS.find(x=>x.id===kid);if(!k)return;
  const L=licData({...k,doms:licDoms(k)});
  const lost=k.dom.map((i,j)=>{const items=L.feats.filter(f=>f.by[j]).map(f=>`${escHtml(i18n(f.n))} ${f.by[j]}`);
    return`<li><b>${escHtml(locName(domains[i]))}</b>: ${items.length?`${items.join(", ")} — ${i18n("эти устройства перестанут работать, пока домен не получит ключ")}`:i18n("лицензий сейчас не занимает")}</li>`}).join("");
  const save=can("getLicenseKeyFile")?`<div class="lic-save"><button type="button" class="btn s" ${onEv("click",["licSaveFile",k.id])}>${lu("download")}${i18n("Сохранить файл ключа")}</button><span class="sub">${i18n("Файл нужен, чтобы вернуть ключ без интернета.")}</span></div>`:"";
  const msg=`<p>${i18n("Ключ")} <b>${escHtml(k.serial!=="—"?k.serial:k.product)}</b> ${i18n("будет удалён")}${k.dom.length?`, ${i18n("его домены останутся без ключа")}`:""}.</p>
    <div class="lw-cf lw-cf-lost"><b>${i18n("Пропадёт")}</b><ul><li>${i18n("лицензии ключа")}: ${L.feats.map(f=>`${escHtml(i18n(f.n))} ${licTot(f.total)}`).join(", ")||"—"}</li>${lost}${Object.keys(k.lim||{}).length?`<li>${i18n("лимиты доменов в ключе")}</li>`:""}</ul></div>
    <div class="lw-cf"><b>${i18n("Останется")}</b><ul><li>${k.dom.length?`${i18n("домены")} ${k.dom.map(i=>escHtml(locName(domains[i]))).join(", ")} ${i18n("— их камеры, архив и настройки")}`:i18n("домены и их настройки, потому что у ключа нет доменов")}</li><li>${i18n("ключ можно добавить снова из файла или по серийному номеру")}</li></ul></div>${save}`;
  askConfirm("Удалить ключ?",msg,"","Удалить ключ",()=>{
    const s=licSnapOne(k),back=k.fileId?{fileId:k.fileId}:{serial:k.serial};
    API.del(`/licenses/keys/${k.id}`,k.version).then(()=>licKeysLoad(true)).then(()=>{
      if(!can("createLicenseKey")||(s.domainIds.length&&!can("patchLicenseKey"))){toast(`${licKeyName(k)} ${i18n("удалён")}`);return}
      toastAction("licdel",`${licKeyName(k)} ${i18n("удалён")}`,i18n("Отменить"),()=>licUndel(back,s),10000);
    },e=>{toast(problemText(e));licKeysLoad(true)});
  },{html:true,typeCount:1});
}
function licUndel(back,s){
  API.post("/licenses/keys",back).then(n=>s.domainIds.length?API.patch(`/licenses/keys/${n.id}`,{domainIds:s.domainIds,limits:s.limits.filter(l=>n.features.some(f=>f.code===l.feature))},n.version).then(()=>n):n)
    .then(n=>licKeysLoad(true).then(()=>setTimeout(()=>licGoKey(n.id),60))).catch(e=>{toast(problemText(e));licKeysLoad(true)});
}

// ── Мастер ключа: «Ключ → Домены → Лимиты → Проверка». Устроен как «Новое правило»: wzPaintBm, wzBarHtml, wzFootHtml ──
// Новый ключ сервер активирует на шаге «Ключ» (POST /licenses/keys): только тогда известно, что в ключе, — по этому
// строятся лимиты. Домены и лимиты мастер пишет в конце одним PATCH. Мастер закрыли после активации — ключ остаётся
// в списке без доменов. Способы: файл ключа, серийный номер, бесплатная версия, без интернета —
// по документации Axxon One 3.0 (утилита активации; контракт 0.61.0): бесплатная версия — через интернет одним шагом
// (POST /licenses/keys {edition: free}); без интернета — файл запроса домена без номера ({domainId}, для бесплатной версии
// ещё edition: free), затем файл ключа с сайта активации
const LW_STEPS=[{k:"key",t:"Ключ"},{k:"doms",t:"Домены"},{k:"lim",t:"Лимиты"},{k:"rev",t:"Проверка"}];
let lw=null;
function lwSet(v){return lw=v}
function lwKey(){return lw.kid?LIC_KEYS.find(k=>k.id===lw.kid)||null:null}
function lwTotals(){const k=lwKey();return k?Object.fromEntries(Object.entries(k.f).filter(([c,v])=>v[1]>0).map(([c,v])=>[c,v[1]])):{}}
function lwKeyOk(){return!!lw.kid||lw.src==="free"||(lw.src==="serial"?!!lw.serial.trim():!!lw.file?.id)}
function lwLim(c,i){const v=lw.lim[c]?.[i];return v===undefined?null:v}
function lwLimOk(){if(lw.doms.size<2)return true;return Object.keys(lwTotals()).every(c=>[...lw.doms].every(i=>{const v=lwLim(c,i);return v==null||(v!==""&&Number.isInteger(+v)&&+v>=0)}))}
function lwReach(i){return i===0||(!!lw.kid&&(i===1||(lw.doms.size>0&&(i<3||lwLimOk()))))}
function lwUnit(c,n){return i18n(plural(n,c==="cameras"?"камера|камеры|камер":"объект|объекта|объектов"))}
function lwSum(){const k=lwKey(),n=lw.doms.size;return`${escHtml(k?k.product:i18n("Новый ключ"))}${n?` · ${n} ${i18n(plural(n,"домен|домена|доменов"))}`:""}`}
// Способы шага «Ключ» — по операциям системы: файл — uploadFile, без интернета — ещё requestLicenseActivation
function lwSrcs(){
  const up=can("uploadFile"),req=up&&can("requestLicenseActivation");
  return[up&&["file","Файл ключа","Файл ключа от поставщика или с сайта активации."],["serial","Серийный номер","Сервер активирует ключ через интернет."],
    ["free","Бесплатная версия","Сервер получит ключ бесплатной версии через интернет. Пределы бесплатной версии покажет ключ."],
    req&&["offline","Без интернета","У сервера нет интернета. Ключ выпустит сайт активации на другом компьютере по файлу запроса."]].filter(Boolean);
}
function licWzOpen(kid,domIdx){
  const fresh=()=>{
    const k=kid?LIC_KEYS.find(x=>x.id===kid):null;
    const doms=new Set(k?k.dom:(domIdx!=null&&domIdx!==""?[+domIdx]:[]));
    lw={kid:kid||"",ver:k?k.version:"",isNew:false,step:k?1:0,src:lwSrcs()[0][0],file:null,serial:"",reqDom:domains[[...doms][0]??0]?.id||"",reqFree:false,req:null,err:"",busy:false,doms,lim:k?licLimObj(k):{},q:""};
    if(app!=="sys")goApp("sys");
    licWzRender();
  };
  wzStart("licWz",fresh,s=>s.kid===(kid||""));
}
function licWzGo(i){i=+i;if(!lwReach(i))return;lw.step=i;licWzRender()}
// Другой способ — другой файл: выбранный файл и файл запроса прежнего способа не переходят
function licWzSet(k,v){if(k==="src"&&lw.src!==v){lw.file=null;lw.req=null;lw.err=""}lw[k]=v;licWzRender()}
// Ошибки активации словами: неизвестный номер (unknownSerial), ключ уже есть, срок файла вышел
function licErrText(e){
  const p=e?.problem||{};
  if(p.params?.reason==="unknownSerial")return i18n("Сервер не знает этот серийный номер. Проверить номер в письме поставщика.");
  if(p.code==="IDENTIFIER_TAKEN")return i18n(p.field==="fileId"?"Этот файл уже добавлен как ключ.":"Ключ с этим серийным номером уже есть в списке ключей.");
  if(p.code==="FILE_EXPIRED")return i18n("Срок файла истёк. Выбрать файл снова.");
  if(p.code==="SERVER_OFFLINE"&&p.field==="domainId"){const x=p.params?.targetId&&find(p.params.targetId);
    return`${x?`${i18n("Сервер")} «${locName(x.n)}»`:i18n("Сервер домена")} ${i18n("без связи. Файл запроса можно скачать, когда все серверы домена на связи.")}`}
  return problemText(e);
}
// Файл ключа уходит на сервер сразу (POST /files): активация потом ссылается на него (fileId)
function licWzPick(files){
  const f=files&&files[0];if(!f||!lw)return;
  const me=lw;lw.err="";lw.file={name:f.name,id:"",busy:true};licWzRender();
  API.post(`/files?name=${encodeURIComponent(f.name)}`,f,{"Content-Type":f.type||"text/plain"})
    .then(r=>{if(lw!==me)return;lw.file={name:f.name,id:r.id};licWzRender()},e=>{if(lw!==me)return;lw.file=null;lw.err=licErrText(e);licWzRender()});
}
// Ввод серийного номера: номер стал пустым или непустым — перерисовываем мастер (подвал) и возвращаем фокус в поле
function licWzSerial(v){
  const was=lwKeyOk();lw.serial=v;if(lw.err){lw.err="";licWzRender()}else if(lwKeyOk()===was)return;else licWzRender();
  const n=document.getElementById("lwSerial");if(n){n.focus();n.setSelectionRange(v.length,v.length)}
}
// Домен файла запроса и «бесплатная версия»: другой выбор — другой файл запроса
function licWzReqSet(k,v){lw[k]=v;lw.req=null;lw.err="";licWzRender()}
// Шаг 1 «Без интернета»: файл запроса активации домена, без номера (Axxon One: «Create an activation request»). Сервер кладёт
// в него код всех серверов домена; бесплатная версия — с edition: free
function licWzReq(){
  if(!lw.reqDom){lw.err=i18n("Выбрать домен.");licWzRender();return}
  const me=lw;lw.err="";lw.busy=true;licWzRender();
  API.post("/licenses/activation-request",{domainId:lw.reqDom,...(lw.reqFree?{edition:"free"}:{})}).then(r=>{if(lw!==me)return;lw.busy=false;lw.req={name:r.name,url:r.url};licWzRender();licDownload(r.url,r.name)},
    e=>{if(lw!==me)return;lw.busy=false;lw.err=licErrText(e);licWzRender()});
}
function licWzReqAgain(){if(lw.req)licDownload(lw.req.url,lw.req.name)}
// «Активировать ключ»: POST /licenses/keys серийным номером или файлом; ключ сразу в списке, мастер идёт к доменам
function licWzActivate(){
  if(!lw||lw.kid||!lwKeyOk()||lw.busy)return;
  const me=lw;lw.busy=true;lw.err="";licWzRender();
  API.post("/licenses/keys",lw.src==="serial"?{serial:lw.serial.trim()}:lw.src==="free"?{edition:"free"}:{fileId:lw.file.id})
    .then(k=>licKeysLoad(true).then(()=>{if(lw!==me)return;lw.busy=false;lw.kid=k.id;lw.ver=lwKey()?.version||"";lw.isNew=true;lw.step=1;
      // Ключ по файлу запроса домена — для этого домена: мастер сразу отмечает его
      if(lw.src==="offline"){const i=domains.findIndex(d=>d.id===lw.reqDom);if(i>=0)lw.doms.add(i)}
      licWzRender()}),
      e=>{if(lw!==me)return;lw.busy=false;lw.err=licErrText(e);licWzRender()});
}
function licWzDom(i){i=+i;if(lw.doms.has(i))lw.doms.delete(i);else lw.doms.add(i);licWzRender()}
function licWzDomQ(v){
  lw.q=v;const host=document.querySelector("#bmodal [data-lw-doms]");if(!host)return;let n=0;
  host.querySelectorAll(".lw-dom").forEach(el=>{const on=matchesText(v.trim(),el.textContent);el.hidden=!on;if(on)n++});
  const t=document.getElementById("lwDomTot");if(t)t.textContent=`${i18n("Показано")} ${n} ${i18n("из")} ${domains.length}`;
}
// «Без ограничения» снят — предлагаем лимит, равный занятому сейчас: так ни одно устройство не потеряет лицензию
function licWzNoLim(c,i){
  lw.lim[c]=lw.lim[c]||{};const was=lwLim(c,i);
  lw.lim[c][i]=was==null?(licDomUse(+i)[c]||0):null;
  licWzRender();
  if(was==null)setTimeout(()=>{const el=document.getElementById(`lwN-${c}-${i}`);el?.focus();el?.select()},30);
}
function licWzLim(c,i,v){
  lw.lim[c]=lw.lim[c]||{};lw.lim[c][i]=v===""?"":Math.max(0,parseInt(v,10)||0);
  const t=lwTotals()[c],live=document.getElementById("lwLive-"+c);if(live)live.innerHTML=lwLiveHtml(c,t);
  const n=document.getElementById("lwNext");if(n)n.disabled=!lwLimOk();
}
// Выбор файла ключа: кнопка-подпись над скрытым полем файла
function lwPickHtml(label){
  const f=lw.file;
  return`<div class="lw-file"><label class="btn${lw.busy?" dis":""}">${lu("paperclip")}${i18n(f?"Выбрать другой файл…":label)}<input type="file" hidden accept=".lic,.key,.txt" ${onEv("change",["licWzPick",onEv.files])}></label>
    <span class="${f?"":"sub"}">${f?`${escHtml(f.name)}${f.busy?` · ${i18n("загружается…")}`:""}`:i18n("Файл не выбран")}</span></div>`;
}
// Активация без интернета: 1) файл запроса домена, 2) сайт активации на другом компьютере, 3) файл ключа
function lwOffHtml(){
  const r=lw.req,opts=domains.map(d=>`<option value="${escHtml(d.id)}"${d.id===lw.reqDom?" selected":""}>${escHtml(locName(d))}</option>`).join("");
  return`<ol class="lw-off">
    <li><b>${i18n("Скачать файл запроса")}</b>
      <label class="lw-lab" for="lwReqDom">${i18n("Домен")}</label><select id="lwReqDom" ${lw.busy?"disabled":""} ${onEv("change",["licWzReqSet","reqDom",onEv.value])}>${opts}</select>
      <label class="lw-nl lw-req-free"><input type="checkbox" ${lw.reqFree?"checked":""} ${lw.busy?"disabled":""} ${onEv("change",["licWzReqSet","reqFree",onEv.checked])}>${i18n("Бесплатная версия")}</label>
      <div class="lw-file">${r?`<span>${lu("file-check")}${escHtml(r.name)}</span><button type="button" class="lk lk-act" ${onEv("click",["licWzReqAgain"])}>${i18n("Скачать снова")}</button>`
        :`<button type="button" class="btn" ${lw.busy?"disabled":""} ${onEv("click",["licWzReq"])}>${lu("download")}${i18n("Скачать файл запроса")}</button>`}</div>
      <p class="sub">${i18n("Серийный номер не нужен. Сервер добавит в файл код всех серверов домена, поэтому все серверы домена должны быть на связи.")}</p></li>
    <li><b>${i18n("Получить файл ключа")}</b><p class="sub">${i18n(lw.reqFree?"На компьютере с интернетом открыть сайт активации Axxon One, нажать «Activate Free», загрузить файл запроса и скачать файл ключа.":"Отдать файл запроса поставщику или загрузить его на сайт активации Axxon One на компьютере с интернетом. Скачать файл ключа.")}</p></li>
    <li><b>${i18n("Выбрать файл ключа")}</b>${lwPickHtml("Выбрать файл ключа…")}</li></ol>`;
}
function lwKeyHtml(k){
  if(k){const L=licData({...k,doms:licDoms(k)});
    const exp=L.exp?new Intl.DateTimeFormat("ru-RU",{day:"numeric",month:"long",year:"numeric"}).format(L.exp):i18n("бессрочно");
    return`${lw.isNew?`<div class="nt ok" role="status">${i18n("Сервер активировал ключ. Ключ уже в списке ключей. Назначить домены и лимиты можно сейчас или позже.")}</div>`:""}
      <dl class="wz-kv"><dt>${i18n("Ключ")}</dt><dd>${escHtml(licKeyName(L))} ${licEdChip(L)}</dd><dt>${i18n("Тип")}</dt><dd>${escHtml(k.product)}</dd><dt>${i18n("Действует до")}</dt><dd>${escHtml(exp)}</dd>
      <dt>${i18n("Лицензии")}</dt><dd>${L.feats.map(f=>`${escHtml(i18n(f.n))} ${escHtml(licTot(f.total))}`).join(", ")||"—"}</dd></dl>
      ${lw.isNew?"":`<p class="sub">${i18n("Здесь ключ заменить нельзя. Чтобы заменить ключ, нажать «Заменить ключ…» в карточке. Домены и лимиты останутся.")}</p>`}`}
  const opt=([v,t,sub])=>`<label class="rl-opt ${lw.src===v?"on":""}"><input type="radio" name="lwSrc" ${lw.src===v?"checked":""} ${lw.busy?"disabled":""} ${onEv("change",["licWzSet","src",v])}><span><b>${i18n(t)}</b><small>${i18n(sub)}</small></span></label>`;
  const body=lw.src==="file"?lwPickHtml("Выбрать файл…")
    :lw.src==="serial"?`<label class="lw-lab" for="lwSerial">${i18n("Серийный номер")}</label><input id="lwSerial" class="lw-serial" value="${escHtml(lw.serial)}" autocomplete="off" spellcheck="false" ${onEv("input",["licWzSerial",onEv.value])}><p class="sub">${i18n("Номер — в письме поставщика.")}</p>`
    :lw.src==="free"?`<p class="sub">${i18n("Нужен интернет на сервере. Без интернета выбрать способ «Без интернета» и отметить «Бесплатная версия».")}</p>`
    :lwOffHtml();
  return`<div class="rl-opts">${lwSrcs().map(opt).join("")}</div>${body}
    ${lw.err?`<p class="lw-err" id="lwErr" role="alert">${escHtml(lw.err)}</p>`:""}
    <p class="sub">${i18n("Сервер активирует ключ, когда вы нажмёте «Активировать ключ». Потом мастер предложит домены и лимиты.")}</p>`;
}
function lwDomsHtml(k){
  const rows=domains.map((d,i)=>{const cur=licKeyOf(i),on=lw.doms.has(i),own=!!k&&cur===k,ns=(d.servers||[]).length,cams=licDomUse(i).cameras||0;
    const move=on&&cur&&!own,drop=!on&&own;
    const note=move?`${i18n("уйдёт с ключа")} ${cur.serial}: ${i18n("его устройства перейдут на этот ключ")}`:drop?i18n("уйдёт с ключа, и его устройства останутся без лицензий"):own?i18n("на этом ключе"):cur?`${i18n("сейчас")}: ${licKeyName(cur)}`:i18n("сейчас без ключа");
    return`<label class="lw-dom ${on?"on":""}"><input type="checkbox" ${on?"checked":""} ${onEv("change",["licWzDom",String(i)])}><span><b>${escHtml(locName(d))}</b>
      <small>${ns} ${i18n(plural(ns,"сервер|сервера|серверов"))} · ${cams} ${lwUnit("cameras",cams)} · <span class="${move||drop?"lic-warn":""}">${escHtml(note)}</span>${d.online===false?` · ${i18n("нет связи. Сервер применит ключ, когда связь вернётся")}`:""}</small></span></label>`}).join("");
  return`<p class="sub lw-intro">${i18n("Отметить домены, на которые будет действовать ключ. Домены одного ключа берут лицензии из общего пула.")}</p>
    ${domains.length>=CBX_MIN?`<input type="text" class="rl-tpl-q" placeholder="${i18n("Найти домен…")}" aria-label="${i18n("Найти домен")}" autocomplete="off" value="${escHtml(lw.q||"")}" ${onEv("input",["licWzDomQ",onEv.value])}>`:""}
    <div class="lw-doms" data-lw-doms>${rows}</div>${domains.length>=CBX_MIN?`<p class="sub" id="lwDomTot"></p>`:""}`;
}
function lwLiveHtml(c,t){
  const ids=[...lw.doms].sort((a,b)=>a-b),vals=ids.map(i=>lwLim(c,i)),set=vals.filter(v=>v!=null&&v!==""),sum=set.reduce((a,b)=>a+ +b,0),nl=vals.filter(v=>v==null).length;
  const w=[];
  ids.forEach((i,j)=>{const v=vals[j],u=licDomUse(i)[c]||0,n=escHtml(locName(domains[i]));
    if(v==="")w.push(["e",`${n}: ${i18n("ввести лимит или отметить «Без ограничения»")}`]);
    else if(v!=null&&+v<u)w.push(["w",`${n}: ${i18n("занято")} ${u}, ${i18n("лимит")} ${v} — ${u-v} ${lwUnit(c,u-v)} ${i18n("останутся без лицензии")}`]);
    else if(v===0)w.push(["i",`${n} ${i18n("не получит ни одной лицензии этой функции")}`]);
  });
  if(sum>t)w.push(["w",`${i18n("Сумма лимитов больше пула на")} ${sum-t}: ${i18n("если пул кончится, домен может не получить свой лимит целиком")}`]);
  if(!nl&&sum<t&&isFinite(t))w.push(["i",`${i18n("Без ограничения нет ни одного домена")}: ${t-sum} ${i18n("лицензий пула никто не получит")}`]);
  return`<div class="lw-tot">${i18n("Сумма лимитов")}: <b>${sum}</b> ${i18n("из")} ${escHtml(licTot(t))}${nl?` · ${i18n("без ограничения")}: ${nl} ${i18n(plural(nl,"домен|домена|доменов"))}`:""}</div>${w.length?`<ul class="lw-w">${w.map(([c,x])=>`<li class="lw-w-${c}">${x}</li>`).join("")}</ul>`:""}`;
}
function lwLimHtml(tot){
  if(lw.doms.size<2)return`<div class="nt" role="note">${i18n("Ключ действует на один домен. Домен берёт весь пул, поэтому лимит не нужен. Лимиты появятся, когда ключ станет общим для нескольких доменов.")}</div>`;
  const ids=[...lw.doms].sort((a,b)=>a-b);
  return`<p class="sub lw-intro">${i18n("Лимит — это наибольшее число лицензий, которое домен может взять из пула. Без ограничения домен берёт все лицензии, которые есть в пуле.")}</p>`+
    Object.keys(tot).sort((a,b)=>licFeatOrder(a)-licFeatOrder(b)).map(c=>[c,licFeatName(c)]).map(([c,n])=>`<div class="lw-feat"><div class="lw-fh"><b>${escHtml(i18n(n))}</b><span class="sub">${i18n("в ключе")} ${escHtml(licTot(tot[c]))}</span></div>
      ${ids.map(i=>{const v=lwLim(c,i),u=licDomUse(i)[c]||0,dn=escHtml(locName(domains[i]));
        return`<div class="lw-row"><span class="lw-dn">${dn}</span><span class="sub lw-used">${i18n("занято")} ${u}</span>
          <label class="lw-nl"><input type="checkbox" ${v==null?"checked":""} ${onEv("change",["licWzNoLim",c,String(i)])}>${i18n("Без ограничения")}</label>
          <span class="lw-in"${v==null?" hidden":""}><label class="sub" for="lwN-${c}-${i}">${i18n("не больше")}</label><input type="number" id="lwN-${c}-${i}" min="0" max="${isFinite(tot[c])?tot[c]:""}" inputmode="numeric" class="lw-num" aria-label="${escHtml(`${dn}, ${i18n(n)}: ${i18n("лимит")}`)}" value="${v??""}" ${v==null?"disabled":""} ${onEv("input",["licWzLim",c,String(i),onEv.value])} ${onEv("change",["licWzRender"])}></span></div>`}).join("")}
      <div class="lw-live" id="lwLive-${c}">${lwLiveHtml(c,tot[c])}</div></div>`).join("");
}
// Что изменится — для проверки и для подтверждения
function lwChanges(k,tot){
  const out=[];
  [...lw.doms].forEach(i=>{const cur=licKeyOf(i);if(cur&&cur!==k)out.push(["w",`${escHtml(locName(domains[i]))} ${i18n("уйдёт с ключа")} ${escHtml(cur.serial)}`])});
  if(k)k.dom.filter(i=>!lw.doms.has(i)).forEach(i=>out.push(["w",`${escHtml(locName(domains[i]))} ${i18n("уйдёт с ключа, и его устройства останутся без лицензий")}`]));
  if(lw.doms.size>1)Object.keys(tot).forEach(c=>{const ids=[...lw.doms];const sum=ids.reduce((a,i)=>{const v=lwLim(c,i);return a+(v==null||v===""?0:+v)},0);
    ids.forEach(i=>{const v=lwLim(c,i),u=licDomUse(i)[c]||0;if(v!=null&&v!==""&&+v<u)out.push(["w",`${escHtml(locName(domains[i]))}: ${escHtml(i18n(licFeatName(c)))} — ${u-v} ${lwUnit(c,u-v)} ${i18n("останутся без лицензии")}`])});
    if(sum>tot[c])out.push(["i",`${escHtml(i18n(licFeatName(c)))}: ${i18n("сумма лимитов больше пула на")} ${sum-tot[c]}`])});
  return out;
}
function lwRevHtml(k,tot){
  const ids=[...lw.doms].sort((a,b)=>a-b),chg=(i,lab)=>`<button type="button" class="lk lk-act lw-chg" aria-label="${escHtml(`${i18n("Изменить")}: ${i18n(lab)}`)}" ${onEv("click",["licWzGo",String(i)])}>${i18n("Изменить")}</button>`;
  const lims=ids.length<2?i18n("не нужны, потому что ключ действует на один домен"):ids.map(i=>{const p=Object.keys(tot).filter(c=>tot[c]>0).map(c=>{const v=lwLim(c,i);return v==null?null:`${escHtml(i18n(licFeatName(c)))} ${i18n("не больше")} ${v}`}).filter(Boolean);
    return`<div><b>${escHtml(locName(domains[i]))}</b>: ${p.length?p.join("; "):i18n("без ограничения")}</div>`}).join("");
  const c=lwChanges(k,tot);
  return`<dl class="wz-kv lw-rev"><dt>${i18n("Ключ")}</dt><dd>${escHtml(licKeyName(k))}</dd>
    <dt>${i18n("Домены")}</dt><dd>${ids.map(i=>escHtml(locName(domains[i]))).join(", ")} ${chg(1,"Домены")}</dd>
    <dt>${i18n("Лимиты")}</dt><dd>${lims} ${ids.length>1?chg(2,"Лимиты"):""}</dd></dl>
    ${c.length?`<div class="lw-cf${c.some(x=>x[0]==="w")?" lw-cf-lost":""}"><b>${i18n("Что изменится")}</b><ul>${c.map(([t,x])=>`<li>${x}</li>`).join("")}</ul></div>`:""}
    <p class="sub">${i18n("Пока вы не нажмёте кнопку внизу, ничего не изменится.")}</p>`;
}
function licWzRender(){
  if(!lw)return;
  const st=LW_STEPS[lw.step],k=lwKey(),tot=lwTotals(),last=lw.step===LW_STEPS.length-1,act=lw.step===0&&!lw.kid;
  const body=st.k==="key"?lwKeyHtml(k):st.k==="doms"?lwDomsHtml(k):st.k==="lim"?lwLimHtml(tot):lwRevHtml(k,tot);
  const why=act&&!lwKeyOk()?{file:"Выбрать файл ключа",serial:"Ввести серийный номер",offline:"Выбрать файл ключа, который дал сайт активации"}[lw.src]
    :lw.step===1&&!lw.doms.size?"Отметить хотя бы один домен":lw.step===2&&!lwLimOk()?"Ввести лимит или отметить «Без ограничения»":"";
  const title=!k||lw.isNew?i18n("Новый ключ"):`${escHtml(licKeyName(k))}: ${i18n("домены и лимиты")}`;
  const next=act?{id:"lwNext",label:i18n(lw.busy?"Сервер активирует ключ…":"Активировать ключ"),off:!lwKeyOk()||lw.busy||!!lw.file?.busy,on:["licWzActivate"]}
    :{id:"lwNext",label:i18n(last?"Сохранить":"Далее"),off:last?!lwReach(3)||lw.busy:!lwReach(lw.step+1),on:last?["licWzApply"]:["licWzGo",String(lw.step+1)]};
  wzPaintBm("licWz",st.k,"m",title,wzBarHtml(LW_STEPS,lw.step,lwReach,["licWzGo"]),`<div data-lw>${body}${lw.step&&lw.err?`<p class="lw-err" role="alert">${escHtml(lw.err)}</p>`:""}</div>`,
    wzFootHtml({cancel:["wzCancel","licWz"],sum:why?`<span class="lic-warn">${escHtml(i18n(why))}</span>`:lwSum(),back:lw.step?["licWzGo",String(lw.step-1)]:null,next}));
  if(st.k==="doms")licWzDomQ(lw.q||"");
}
// Запись: PATCH домены и лимиты одним вызовом. Домены, которые уходят с ключа, — после подтверждения вводом числа
function licWzApply(){
  const k=lwKey();if(!k||lw.busy)return;
  const ids=[...lw.doms].sort((a,b)=>a-b),removed=k.dom.filter(i=>!lw.doms.has(i)),lim=lw.lim;
  const go=()=>{
    const me=lw,snap=licSnap(k,ids);lw.busy=true;lw.err="";licWzRender();
    API.patch(`/licenses/keys/${k.id}`,licPatchBody(k,ids,lim),k.version).then(()=>licKeysLoad(true)).then(()=>{
      licSnapVer(snap);
      if(lw===me){lw=null;wzDrop("licWz");closeBulkModal()}
      if(domainFilter&&!ids.some(i=>domains[i].id===domainFilter))pickDomain("");
      licRepaint();
      toastAction("licwz",`${licKeyName(k)}: ${i18n("домены и лимиты сохранены")}`,i18n("Отменить"),()=>licRestore(snap),10000);
      setTimeout(()=>licGoKey(k.id),60);
    },e=>{if(lw===me){lw.busy=false;lw.err=licErrText(e);licWzRender()}else toast(problemText(e));licKeysLoad(true)});
  };
  if(removed.length)askConfirm(removed.length>1?"Снять домены с ключа?":"Снять домен с ключа?",licRmHtml(k,removed),"","Сохранить и снять",go,{html:true,typeCount:removed.length,countLabel:"Чтобы подтвердить, ввести число доменов, которые вы снимаете с ключа"});
  else go();
}
// Черновик ключа: ключи ещё не прочтены — черновик не устарел; ключ изменили после открытия мастера — устарел
function lwSame(s){const k=LIC_KEYS.find(x=>x.id===s.kid);if(!k)return false;const d=[...(s.doms||[])].map(Number).sort((a,b)=>a-b);
  return JSON.stringify(d)===JSON.stringify(k.dom.slice().sort((a,b)=>a-b))&&JSON.stringify(s.lim||{})===JSON.stringify(licLimObj(k))}
onStart(()=>wzdAdd("licWz",{t:"Ключ лицензии",valid:s=>licKeysSt!=="ok"||!s.kid||LIC_KEYS.some(k=>k.id===s.kid&&(!s.ver||k.version===s.ver)),busy:()=>!!lw?.busy,gone:"Черновик устарел. Этого ключа больше нет",lost:"Выбранный способ, файл, домены и лимиты пропадут. Активированный ключ останется в списке ключей.",drop:"Не добавлять",
  get:()=>document.querySelector("#bmodal.open [data-lw]")?lw:null,set:s=>{s.doms=new Set(s.doms||[]);s.busy=false;if(s.file?.busy)s.file=null;lw=s},hide:()=>closeBulkModal(),
  show:()=>{if(app!=="sys")goApp("sys");licWzRender()},
  work:s=>!!(s.isNew||s.file||s.req||(s.serial||"").trim()||(s.kid?!lwSame(s):s.doms&&(s.doms.size??s.doms.length))),
  where:s=>[s.step||0,LW_STEPS.length,LW_STEPS[s.step||0].t],sum:s=>escHtml(s.kid?(LIC_KEYS.find(k=>k.id===s.kid)?.serial||""):i18n("новый ключ"))}));
// Найденная настройка подсвечивается на открывшейся странице: иначе переход
// приводит на страницу и бросает искать глазами.
function flashSetting(){
  if(!settingHighlight)return;
  const el=document.querySelector(`[data-set="${settingHighlight}"]`);
  settingHighlightSet(null);
  if(!el)return;
  el.classList.add("set-flash");
  el.scrollIntoView&&el.scrollIntoView({block:"center"});
  setTimeout(()=>el.classList.remove("set-flash"),2200);
}
// Операции: групповые и одиночные правки оборудования. Откатывается только последняя: кнопка — у строки с revertible
let logOps=[];
function logOpsLoad(){
  if(!can("listOperations"))return Promise.resolve();
  return API.get("/operations").then(r=>{logOps=r.items;if(app==="log"&&logFilt==="ops")logUI()});
}
function opTitle(op){
  // Шаг команды вида (с 0.72.0): targetId — код вида, не uid; подпись — имя вида, а не «удалён»
  const names=[...new Set(op.items.map(x=>x.kind?kindText(x.kind):find(x.targetId)?locName(find(x.targetId).n):i18n("удалён")))];
  return`${names.slice(0,3).join(", ")}${names.length>3?` … ${names.length}`:""}`;
}
// Откат и повтор — строки истории без своих кнопок: «Отменить» и «Повторить» стоят у исходной правки
function opRoot(op){while(op.redoOf){const up=logOps.find(x=>x.id===op.redoOf);if(!up)break;op=up}return op}
function opChain(op){return logOps.filter(x=>!x.revertOf&&opRoot(x)===op)}
function opActsHtml(op){
  if(op.revertOf||(op.redoOf&&opRoot(op)!==op))return"";
  const chain=opChain(op),undo=can("revertOperation")&&chain.find(x=>x.revertible),redo=can("redoOperation")&&chain.find(x=>x.redoable);
  return`${undo?`<button type="button" class="btn s" data-op="${undo.id}" data-root="${op.id}" ${onEv("click",["opRevert",`${undo.id}`])}>${i18n("Отменить")}</button>`:""}${redo?`<button type="button" class="btn s" data-redo="${redo.id}" data-root="${op.id}" ${onEv("click",["opRedo",`${redo.id}`])}>${i18n("Повторить")}</button>`:""}`;
}
// Кто — Operation.actor (с 0.51.0, запрос ngp 105437Z): список показывает операции всех пользователей, «Отменить» и «Повторить» —
// только у своих (revertible и redoable сервер ставит по своей стопке)
function opRow(op){
  const res=op.revertOf?i18n("откат"):op.redoOf?i18n("повтор"):op.single?i18n("правка"):i18n("групповая");
  return`<tr><td>${escHtml(clockText(op.finishedAt||op.createdAt,false))}</td><td>${op.actor?escHtml(pjActorName(op.actor)):`<span class="pj-mu">—</span>`}</td><td>${escHtml(res)}</td><td>${escHtml(opTitle(op))}</td><td>${op.ok}${op.failed?` · ${i18n("не выполнено")} ${op.failed}`:""}</td><td>${opActsHtml(op)}</td></tr>`;
}
// Итог отката словами: «Возвращено: N», а если шаги не выполнены — их число и причина первого шага, который вернуть
// нельзя (папки вне отката). Один текст у истории операций и у уведомления после групповой правки (запрос 100935Z, п. 2)
function opRevertToast(id,p){
  const say=why=>toast(p.failed?`${i18n("Возвращено")}: ${p.ok} · ${i18n("не выполнено")} ${p.failed}${why?` — ${why}`:""}`:`${i18n("Возвращено")}: ${p.ok}`);
  if(!p.failed||!can("getOperation")){say("");return}
  API.get(`/operations/${id}`).then(o=>{
    const bad=(o.items||[]).filter(y=>y.state==="fail"),x=bad.find(y=>y.params?.reason==="folders")||bad.find(y=>y.code);
    say(x?problemText({problem:{code:x.code,params:x.params}},x.kind?null:find(x.targetId)?.n):"");
  }).catch(()=>say(""));
}
function opRevert(id){
  API.post(`/operations/${id}/revert`).then(op=>opFollow(op,p=>{
    opRevertToast(op.id,p);
    logOpsLoad();
  })).catch(e=>toast(problemText(e)));
}
function opRedo(id){
  API.post(`/operations/${id}/redo`).then(op=>opFollow(op,p=>{
    toast(p.failed?`${i18n("Повторено")}: ${p.ok} · ${i18n("не выполнено")} ${p.failed}`:`${i18n("Повторено")}: ${p.ok}`);
    logOpsLoad();
  })).catch(e=>toast(problemText(e)));
}
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({cloudConnect,cloudOff,cloudSet,cloudSite,cloudTok,cloudTokKey,cloudUrl,cloudUrlKey,kbCapStop,kbWizRead,
  licDelKey,licGoKey,licKeysRetry,licLoadKey,licRmAll,licRmDom,licSaveFile,licShowCams,licToggle,licWzActivate,
  licWzApply,licWzDom,licWzDomQ,licWzGo,licWzLim,licWzNoLim,licWzOpen,licWzPick,licWzRender,licWzReq,licWzReqAgain,
  licWzReqSet,licWzSerial,licWzSet,opRedo,opRevert,optAlign,optBool,optDur,optKind,optLimitOff,optReset,
  optSearchClear,optSet,wizKbModelSet,wizKbPortSet});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,domainFilter,domainFilterSet,i18n,locName,logFilt,lu,onEv,onReg,onStart,open,OPT_GROUPS,sel,selSet,
  statusFilts,sys,sysOpts,tab,tabSet,WIZ} from "./boot.js";
import {API,can,DET_KIND_CODE,domains,handOf,handScreen,hwApplyUnit,hwVer,kindProps,KINDS,kindText,LIM,nodeKind,
  propLabel,textOf,unitRec,unitsAll,unitsByIds,unitsStepsNow,wizKind} from "./data-kinds.js";
import {problemText,unitProps} from "./schema-forms.js";
import {accPolicy,accPolicySet,clockText,nodeDomainId} from "./system-model.js";
import {cam,find,refEvents,walkAll} from "./automation-server.js";
import {applyFiltersFromState,askConfirm,escHtml,goApp,hlText,mainHd,matchesText,qval,renderDomainMenu,
  toast} from "./nav-toasts.js";
import {hwFlashLanding,paintMain,pickDomain} from "./tree.js";
import {card,xpUI} from "./export-template.js";
import {gear} from "./card-tabs.js";
import {plural} from "./pager.js";
import {drvSolve,drvUnitSchema} from "./devices.js";
import {wzBarHtml,wzdAdd,wzDrop,wzFootHtml,wzPaintBm,wzStart} from "./detector-wizard.js";
import {chipsHtml,EVENT_RU,listToggled} from "./server-props.js";
import {accFlash} from "./access-roles.js";
import {OPT_OBSERVED,OPT_PAGE_G,optDomStore,optNorm,optSame,optShownDomains,optVal,optWsSave,optWsStore,
  settingHighlight,settingHighlightSet,SETTINGS} from "./access-groups.js";
import {logUI,pjActorName,wizd,ws} from "./journal.js";
import {spBtn} from "./storage.js";
import {comboHtml} from "./combo.js";
import {wd} from "./add-wizard.js";
import {paint} from "./paint.js";
import {navMark,opFollow} from "./shell.js";
import {closeBulkModal} from "./bulk-ops.js";
import {toastAction} from "./queue.js";
import {cbx,CBX_MIN} from "./long-list.js";
export {CLOUD_STUB,CLOUD_URL,cloudCard,cloudChip,cloudConnect,cloudForm,cloudOf,cloudOff,cloudProxyText,cloudSet,
  cloudSite,cloudSt,cloudTok,cloudTokKey,cloudUI,cloudUrl,cloudUrlKey,cloudUrlNorm,flashSetting,kbActName,kbBind,
  kbCapOff,kbCapStop,kbCatalog,kbDefault,kbErrText,kbFill,kbNode,kbOnKey,kbPlanRows,kbS,kbSame,kbWizFields,kbWizKind,
  kbWizModel,kbWizNameDef,kbWizOn,kbWizRead,LIC_DET_FEAT,LIC_FEATS,LIC_KEYS,LIC_LABELS,LIC_NAMES,LIC_OWN_TTL,
  LIC_PRODUCTS,licBar,licCard,licData,licDays,licDelKey,licDetInfo,licDetNo,licDomList,licDomRow,licDoms,licDomSig,
  licDomUse,licDownload,licEdChip,licErrText,licFeatName,licFeatOrder,licFeatRow,licFromApi,licGoKey,licIssues,
  licKeyName,licKeyOf,licKeys,licKeysErr,licKeysLoad,licKeysP,licKeysPSet,licKeysRetry,licKeysSt,licKeysStSet,
  licLimObj,licLoadKey,licLoadN,licOpen,licOwn,licOwnAsk,licOwnAt,licOwnEnsure,licOwnHtml,licOwnNames,licOwnPaint,
  licOwnPaintQ,licOwnRows,licPatchBody,licRepaint,licRepaintAll,licRestore,licRmAll,licRmDom,licRmHtml,licSaveFile,
  licShowCams,licShownKeys,licSnap,licSnapOne,licSnapVer,licStateChip,licSync,licToggle,licTot,licUI,licUndel,
  licWrite,licWzActivate,licWzApply,licWzDom,licWzDomQ,licWzGo,licWzLim,licWzNoLim,licWzOpen,licWzPick,licWzRender,
  licWzReq,licWzReqAgain,licWzReqSet,licWzSerial,licWzSet,logOps,logOpsLoad,lw,LW_STEPS,lwChanges,lwDomsHtml,lwKey,
  lwKeyHtml,lwKeyOk,lwLim,lwLimHtml,lwLimOk,lwLiveHtml,lwOffHtml,lwPickHtml,lwReach,lwRevHtml,lwSame,lwSet,lwSrcs,
  lwSum,lwTotals,lwUnit,opActsHtml,opChain,opRedo,opRevert,opRevertToast,opRoot,opRow,OPT_CUSTOM,OPT_DUR,OPT_NOTE,
  optAlign,optApply,optBadges,optBool,optControl,optDpAsked,optDpGet,optDpLoad,optDpPatch,optDpPut,optDpQueue,
  optDpReady,optDpSchema,optDpSync,optDpVal,optDur,optDurText,optDurUnit,optHit,opTitle,optKind,optLimitOff,
  optPageHits,optPaint,optReset,optResetLink,optRow,optScopeLine,optSearchClear,optSet,optTargets,optText,
  refEventLabel,sysUI,wizKbModelSet,wizKbPortSet};
