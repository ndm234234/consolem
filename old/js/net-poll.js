// ── Опрос сети: заглушка ─────────────────────────────────────────────────
// Настоящего запроса тут нет. Известные серверы определяются правильно, а часть
// новых адресов намеренно «не отвечает» — иначе экран выглядел бы так, будто в
// сети отзывается всё подряд. В рабочей версии заменить на реальный запрос.
function ipToInt(ip){
  const m=/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(ip||"").trim());
  if(!m)return null;
  const o=m.slice(1).map(Number);
  if(o.some(x=>x>255))return null;
  return((o[0]<<24)>>>0)+(o[1]<<16)+(o[2]<<8)+o[3];
}
function intToIp(v){return[(v>>>24)&255,(v>>>16)&255,(v>>>8)&255,v&255].join(".")}
const IP_SCAN_LIMIT=1024;
// Разбираем то, что человек вставил из своей таблицы: список, диапазон по
// последнему октету или по полному адресу, подсеть, свой порт у адреса.
function parseIpTargets(text){
  const out=[],bad=[],seen=new Set();
  let over=false;
  String(text||"").split(/[\s,;]+/).map(t=>t.trim()).filter(Boolean).forEach(tok=>{
    if(over)return;
    const add=(ip,port)=>{
      if(over)return;
      const key=ip+":"+port;
      if(seen.has(key))return;
      if(out.length>=IP_SCAN_LIMIT){over=true;return}
      seen.add(key);out.push({ip,port,raw:tok});
    };
    let port=20111,body=tok;
    const pm=/^(.*):(\d{1,5})$/.exec(tok);
    if(pm&&ipToInt(pm[1].split("-")[0].split("/")[0])!=null){body=pm[1];port=+pm[2]||20111}
    const net=/^(\d{1,3}(?:\.\d{1,3}){3})\/(\d{1,2})$/.exec(body);
    if(net){
      const base=ipToInt(net[1]),bits=+net[2];
      if(base==null||bits<8||bits>32){bad.push(tok);return}
      const size=Math.pow(2,32-bits),start=(base>>>0)-((base>>>0)%size);
      const from=bits>=31?start:start+1,to=bits>=31?start+size-1:start+size-2;
      for(let v=from;v<=to&&!over;v++)add(intToIp(v),port);
      return;
    }
    const rng=/^(\d{1,3}(?:\.\d{1,3}){3})-(\d{1,3}(?:\.\d{1,3}){3}|\d{1,3})$/.exec(body);
    if(rng){
      const a=ipToInt(rng[1]);
      const b=rng[2].includes(".")?ipToInt(rng[2]):(a==null?null:((a>>>8)<<8)+ +rng[2]);
      if(a==null||b==null||b<a){bad.push(tok);return}
      for(let v=a;v<=b&&!over;v++)add(intToIp(v),port);
      return;
    }
    const one=ipToInt(body);
    if(one==null){bad.push(tok);return}
    add(intToIp(one),port);
  });
  return{targets:out,bad,over};
}
function probeLabel(r){
  if(r.status==="in-domain")return i18n("Уже в домене")+" «"+locName(r.domain)+"»";
  if(r.status==="dead")return i18n("Не отвечает");
  if(r.status==="bad")return i18n("Не распознано");
  return i18n("Найден");
}
function allocatedServers(domainId){
  const d=domains.find(x=>x.id===domainId);
  return d?d.servers:domains.flatMap(x=>x.servers);
}
function addContext(){
  const f=find(sel),n=f?.n;
  let server=null,domain=null,parent=null;
  if(handOf(n,"domain"))domain=n;
  else if(n?.type==="unalloc")domain=domains.find(d=>d.id===n.domainId)||null;
  else if(handOf(n,"server")){
    if(!isUnallocated(n.id)){server=n;domain=domainOf(n.id)}
    else{server=n;const did=unallocDomainOf(n.id);if(did)domain=domains.find(d=>d.id===did)||null}
  }else if(n&&handOf(n,"folder")){
    parent=null;
  }else if(n&&n.type!=="unalloc"){
    server=srv(n.id);domain=server?domainOf(server.id):null;
    if(typeIn(n,["camera","channel"])||(handOf(n,"ipsrv")&&n.subtype!=="nvr")||typeIn(n,["acfa","acfa_lock"]))parent=n;
  }
  return{node:n,domain,server,parent,view:tview};
}
// Служба — Email, SMS, агент экспорта и объект сервера: динамик сервера и пульт (вид, чей родитель — сервер, SRV_SVC_TYPES).
// Динамик у камеры или IP-сервера — не служба: тип тот же, родитель другой
function isSrvSvc(n){return!!n&&SRV_SVC_TYPES.has(n.type)&&handOf(n,n.type)&&handOf(find(n.id)?.p,"server")}
function isSvc(n){return typeIn(n,SYS)||isSrvSvc(n)}
function treeKind(n){
  if(handOf(n,"det")||handOf(n,"domain")||n.type==="unalloc"||handOf(n,"folder"))return null;
  if(n.type==="archive"||n.type==="vol"||n.type==="norec"||n.type==="nofolder"||n.type==="gpu")return null;
  if(n.type==="found"||n.type==="founddev")return null;
  if(ACFA_NODE_IDS.has(n.id))return"acfa";
  if(isSvc(n))return"sys";
  return"cam";
}
function matchesType(n){
  if(!typeFilts.size)return true;
  return typeIn(n,typeFilts);
}
function isSignalOnly(n){
  return n&&(handOf(n,"server")||handOf(n,"domain"));
}
function canToggleEnabled(n){
  return n&&!typeIn(n,["domain","server","unalloc","det"]);
}
// В выборке детекторы включают и выключают вместе с остальными: своего переключателя у них в строке нет, а действие есть.
function bulkCanToggle(n){return canToggleEnabled(n)||handOf(n,"det")}
function hasNoSignal(n){
  if(!n||n.online!==false)return false;
  if(handOf(n,"server")&&isUnallocated(n.id))return false;
  return true;
}
function serverDeviceCount(s){return(s.devices||[]).filter(d=>!handOf(d,"det")&&!detSrvObj(d)).length}
function domainServerCount(d){return(d.servers||[]).length}
function infraNoSignalLabel(n){
  return handOf(n,"domain")?i18n("Нет связи с доменом"):i18n("Нет связи с сервером");
}
function ruleTmpTitle(){return i18n("Отключено по правилу (временно)");}
function nodeStatus(n){
  const isCam=handCam(n);
  // Правило 2 версии профиля: поля состояния нет в версии сервера — оно не меняет состояние объекта на экране
  const ruleOff=isCam&&!!n.ruleOff&&!nodeFieldOff(n,"disabledByRuleId");
  const license=isCam&&!!n.licenseExceeded&&!nodeFieldOff(n,"licenseExceeded");
  // Поля enabled нет в версии сервера — объект считается включённым: так его показывает сервер без поля
  const on=(n.enabled!==false||nodeFieldOff(n,"enabled"))&&!ruleOff&&!license;
  const off=!on&&!license;
  const signal=n.online!==false;
  return{on,off,ruleOff,nosignal:on&&!signal,license};
}
function deviceStatusDotKind(n){
  if(!n||handOf(n,"server")||handOf(n,"domain"))return"";
  if(handOf(n,"ipsrv"))return hasNoSignal(n)?"bad":"";
  if(!canToggleEnabled(n))return"";
  const st=nodeStatus(n);
  if(st.license)return"warn";
  if(st.ruleOff)return"mute";
  if(st.nosignal)return"bad";
  return"";
}
// Причина «нет сигнала» — как в журнале сервера: устройство отказало во
// входе, не отвечает по сети или упал драйвер. Чинят каждую по-своему,
// поэтому в дереве она видна сразу, а не только в карточке.
const DEV_ERR={
  auth:{t:"Ошибка авторизации",s:"не авторизован",fix:"Проверить логин и пароль на вкладке «Подключение».",
    ic:`<rect x="3.5" y="7.2" width="9" height="6.3" rx="1.2"/><path d="M5.6 7.2V5.3a2.4 2.4 0 0 1 4.8 0v1.9"/>`},
  conn:{t:"Нет связи с устройством",s:"нет связи",fix:"Проверить сеть, IP-адрес и порт.",
    ic:`<path d="M6.6 9.4 5 11a2.1 2.1 0 0 1-3-3l1.6-1.6M9.4 6.6 11 5a2.1 2.1 0 0 1 3 3l-1.6 1.6M5.4 2.6l.7 1.5M2.6 5.4l1.5.7M10.6 13.4l-.7-1.5M13.4 10.6l-1.5-.7"/>`},
  drv:{t:"Внутренняя ошибка драйвера",s:"сбой драйвера",fix:"Перезапустить устройство. Если ошибка повторяется, обратиться в техническую поддержку.",
    ic:`<rect x="4.2" y="4.2" width="7.6" height="7.6" rx="1.2"/><path d="M6.6 6.6l2.8 2.8M9.4 6.6 6.6 9.4M6.2 2v2.2M9.8 2v2.2M6.2 11.8V14M9.8 11.8V14M2 6.2h2.2M2 9.8h2.2M11.8 6.2H14M11.8 9.8H14"/>`}
};
// Узел формы по схеме с кодом ручного экрана (camera, acfa) — не IP-устройство
function devIsIp(n){return handCam(n)||!isSchemaNode(n)&&(handOf(n,"ipsrv")||handOf(n,"acfa"))}
function devErr(n){
  if(deviceStatusDotKind(n)!=="bad")return null;
  return DEV_ERR[n.err]&&(devIsIp(n)||n.err==="conn")?n.err:"conn";
}
function devErrIc(code){return lu({auth:"lock",conn:"unplug",drv:"cpu"}[code]||"triangle-alert",12)}
function devErrText(n){const e=devErr(n);return e?i18n(DEV_ERR[e].t):""}
function deviceStatusDotHtml(n,tag="i",cls="d"){
  const kind=deviceStatusDotKind(n);
  if(!kind)return"";
  const titles={bad:i18n("Нет сигнала"),warn:i18n("Лицензия превышена"),mute:ruleTmpTitle()};
  const tip=titles[kind];
  const st=kind==="bad"?(devErr(n)||"conn"):{warn:"license",mute:"ruletmp"}[kind];
  return `<${tag} class="${cls} ${kind}" role="img" data-st="${st}" data-st-id="${escHtml(n.id)}" aria-label="${tip}"></${tag}>`;
}
// Прототип 39: всплывающее окно у значка статуса — что значит статус и что сделать. Окно появляется при наведении
// через 250 мс, остаётся, пока курсор на значке или на окне, закрывается по Esc и прокрутке (WCAG 1.4.13).
function stTipParts(kind,n){
  const err=k=>[`${i18n("Нет сигнала")}: ${i18n(DEV_ERR[k].t).toLowerCase()}`,i18n({auth:"Устройство не принимает логин или пароль консоли.",conn:"Устройство не отвечает по сети.",drv:"Драйвер устройства перестал работать."}[k]),i18n(DEV_ERR[k].fix)];
  if(DEV_ERR[kind])return err(kind);
  if(kind==="license")return[i18n("Лицензия превышена"),i18n("Камера недоступна, пока лицензия не освободится."),i18n("Освободить лицензию или добавить лицензии в разделе «Опции».")];
  if(kind==="ruletmp"){
    const rr=n&&typeof n.ruleOff==="string"?rules.find(x=>x.id===n.ruleOff):null;
    return[i18n("Выключена правилом"),rr?`${i18n("Правило")} «${rr.name}» ${i18n("временно выключило камеру.")}`:i18n("Правило временно выключило камеру."),i18n("Камеру включит правило. Правила настраивают в разделе «Автоматизация».")];
  }
  if(kind==="infra")return[infraNoSignalLabel(n),i18n(handOf(n,"domain")?"Консоль не получает данные от домена и показывает только свои данные.":"Консоль не получает данные от сервера."),""];
  return null;
}
let stTipT=null,stTipFor=null;
function stTipEl(){
  let el=document.getElementById("stTip");
  if(!el){el=document.createElement("div");el.id="stTip";el.className="st-tip";el.setAttribute("role","tooltip");document.body.appendChild(el)}
  return el;
}
function stTipShow(t){
  const parts=stTipParts(t.dataset.st,find(t.dataset.stId)?.n);if(!parts)return;
  const[head,what,fix]=parts,el=stTipEl();
  const mark=DEV_ERR[t.dataset.st]?`<span class="n-err e-${t.dataset.st}">${devErrIc(t.dataset.st)}</span>`:"";
  el.innerHTML=`<div class="st-tip-h">${mark}<b>${escHtml(head)}</b></div><div>${escHtml(what)}</div>${fix?`<div class="st-tip-fix">${escHtml(fix)}</div>`:""}`;
  el.classList.add("open");stTipFor=t;
  const r=t.getBoundingClientRect(),w=el.offsetWidth,h=el.offsetHeight;
  let left=Math.min(Math.max(8,r.left+r.width/2-w/2),window.innerWidth-w-8),top=r.bottom+6;
  if(top+h>window.innerHeight-8)top=r.top-h-6;
  el.style.left=Math.round(left)+"px";el.style.top=Math.round(top)+"px";
}
function stTipHide(){clearTimeout(stTipT);stTipT=null;stTipFor=null;document.getElementById("stTip")?.classList.remove("open")}
onListen(import.meta.url,document,"mouseover",e=>{
  const t=e.target.closest?.("[data-st]");
  if(t){clearTimeout(stTipT);if(t!==stTipFor)stTipT=setTimeout(()=>stTipShow(t),stTipFor?0:250);return}
  if(e.target.closest?.("#stTip")){clearTimeout(stTipT);return}
  if(stTipFor||stTipT){clearTimeout(stTipT);stTipT=setTimeout(stTipHide,200)}
});
onListen(import.meta.url,document,"keydown",e=>{if(e.key==="Escape"&&stTipFor)stTipHide()},true);
onListen(import.meta.url,document,"scroll",()=>{if(stTipFor)stTipHide()},true);
function statusMarkHtml(n){
  const e=devErr(n);
  if(e){const tip=`${i18n("Нет сигнала")}: ${i18n(DEV_ERR[e].t)}`;
    return`<span class="n-tail n-err e-${e}" role="img" data-st="${e}" data-st-id="${escHtml(n.id)}" aria-label="${tip}">${devErrIc(e)}</span>`}
  const dot=deviceStatusDotHtml(n);
  return dot?`<span class="n-tail">${dot}</span>`:"";
}
function enabledToggleHtml(n){
  if(!canToggleEnabled(n)||!canWrite(n,"enabled")||nodeFieldOff(n,"enabled"))return"";
  const on=n.enabled!==false;
  return`<div class="ln ln-sw"><div>${i18n("Включён")}</div><div class="sw ${on?"on":""}" role="switch" aria-checked="${on}" data-tip="${on?i18n("Выключить"):i18n("Включить")}" ${onEv("click",["toggleNodeEnabled",`${n.id}`,onEv.el])}></div></div>`;
}
function toggleNodeEnabled(id,el){
  const f=find(id);if(!f||!canToggleEnabled(f.n)||!canWrite(f.n,"enabled")||!el)return;
  if(typeIn(f.n,["channel"])&&!ioKidsReady(f.n))return;   // входы и выходы канала не прочитаны (F68)
  const on=el.classList.toggle("on");
  el.setAttribute("aria-checked",on?"true":"false");
  f.n.enabled=on;
  el.dataset.tip=on?i18n("Выключить"):i18n("Включить");
  setD(true);
  ioChannelCascade(f,on);
  applyFiltersFromState();
}
// Вход или выход под каналом ввода-вывода включается вместе с каналом, как в Axxon One.
// Черновик карточки входа помнит только канал и его прежнее enabled (cardDraft.ioCh), без дочерних объектов канала:
// план показывает строку «Канал: Включено» (ioChannelRows), «Сбросить» возвращает канал (cardRestore), одно «Применить»
// пишет оба объекта одной операцией. Каскад — только когда вход был выключен до черновика: вход, который уже включён
// под выключенным каналом, канал не включает. Выключение входа канал не трогает. Вход снова выключили до «Применить» —
// канал возвращается к прежнему значению.
function ioChannelCascade(f,on){
  const p=f.p;
  if(cardDraft&&cardDraft.id===f.n.id&&typeIn(f.n,["channel"])){
    // Дети канала не прочитаны — переключатель занят (ioChSwitchHtml), сюда правка не доходит
    if(ioKidsReady(f.n))ioKidsCascade(f.n,on);
    return}
  if(!cardDraft||cardDraft.id!==f.n.id||!typeIn(f.n,["sensor","relay"])||!typeIn(p,["channel"]))return;
  if(on&&cardDraft.ioCh?.id===p.id&&cardDraft.ioCh.was===true&&p.enabled===false){p.enabled=true;return}   // последний выключенный вернули — канал назад
  if(on){
    if(cardDraft.snap.enabled!==false||p.enabled!==false)return;
    if(!canToggleEnabled(p)||!canWrite(p,"enabled")||nodeFieldOff(p,"enabled"))return;
    if(!cardDraft.ioCh)cardDraft.ioCh={id:p.id,was:p.enabled};
    p.enabled=true;
    toast(`${i18n("Канал")} «${locName(p)}» ${i18n("выключен. Консоль включит канал вместе с этим объектом. Строка канала есть в плане.")}`);
  }else if(cardDraft.ioCh?.id===p.id&&p.enabled!==cardDraft.ioCh.was){
    p.enabled=cardDraft.ioCh.was;
  }else if(cardDraft.snap.enabled!==false&&p.enabled!==false&&ioKids(p).every(k=>k.enabled===false)&&canToggleEnabled(p)&&canWrite(p,"enabled")&&!nodeFieldOff(p,"enabled")){
    // Выключили последний включённый вход или выход — канал выключается вслед за ним (F68)
    cardDraft.ioCh={id:p.id,was:p.enabled!==false};
    p.enabled=false;
    toast(i18n("Канал «{имя}» останется без включённых входов и выходов. Консоль выключит канал вместе с этим объектом. Строка канала есть в плане.").replace("{имя}",locName(p)));
  }
}
// Вход перестал быть включённым не кнопкой (событие сервера перечитало ветку канала и стёрло правку входа):
// канал без входа не включаем — он возвращается к прежнему значению, строки нет
function ioChannelRows(out){
  const x=cardDraft?.ioCh,c=x&&find(x.id)?.n;if(!c)return;
  if(x.was===false&&find(cardDraft.id)?.n?.enabled===false){c.enabled=x.was;cardDraft.ioCh=null;treeMatchCache.clear();searchMatchCache.clear();renderTreeSoon();return}
  // Канал выключен вслед за последним входом, а событие вернуло вход включённым: канал назад, строки нет (F68)
  if(x.was===true&&find(cardDraft.id)?.n?.enabled!==false){c.enabled=true;cardDraft.ioCh=null;treeMatchCache.clear();searchMatchCache.clear();renderTreeSoon();return}
  if(c.enabled===x.was)return;
  out.push({node:c,key:"enabled",from:x.was,to:c.enabled,label:`«${locName(c)}»: ${i18n(CARD_PROP.enabled||"enabled")}`,
    fromT:cardFmt("enabled",x.was),toT:cardFmt("enabled",c.enabled),note:"Вслед за входом или выходом"});
}
// Сервер прислал канал заново (событие канала или его ветки): прежнее значение — от сервера, правка черновика — поверх,
// как у открытой карточки (hwFresh, cardBase.snap). Канал уже включён на сервере — строка не нужна
// Каскад живёт в черновике входа — открытом или отложенном. При полном перечитывании его возвращает draftKeepAfter (G6)
function ioChFresh(n,freshOn){
  if(hwReloading)return;
  [cardDraft,...[...TAB_DRAFT.values()].map(r=>r.draft)].forEach(d=>{
    const x=d?.ioCh;if(!x||x.id!==n.id)return;
    if(x.was===true){if(freshOn)n.enabled=false;else d.ioCh=null;return}   // канал выключен вслед за последним входом или выходом
    if(freshOn){d.ioCh=null;delete n.enabled;return}
    x.was=false;n.enabled=true;
  });
}
// Итог домена живёт кругом вида: на карточке домена — свежий, отставание пишется временем
function domainFresh(n){
  if(!can("getUnit")||Date.now()-hwReadAt<60000)return;
  hwReadAtSet(Date.now());
  API.get(`/units/${n.id}`).then(unitRec).then(r=>{const was=JSON.stringify(n.summary);n.summary=r.stateSummary||null;if(sel===n.id&&was!==JSON.stringify(n.summary)&&app==="hw")gear()}).catch(()=>{});
}
function domainLostHtml(n){return n.online===false?`<div class="nt bk-warn" id="domLost">${i18n("Нет связи с доменом. Консоль показывает только свои данные")}</div>`:""}
function domainSummaryHtml(n){
  const s=n.summary;if(!s)return"";
  const num=x=>Number(x).toLocaleString("ru-RU");
  return`<div class="nt" id="domSummary">${i18n("Всего")} ${num(s.total)} · ${i18n("без связи")} ${num(s.offline)} · ${i18n("без сигнала")} ${num(s.silent)} · ${i18n("на")} ${clockText(s.at,true)}${s.unread>0?` · <b>${i18n("данные неполные")}</b>`:""}</div>`;
}
function objectStatusNotesHtml(n){
  if(handOf(n,"domain"))return domainLostHtml(n)+domainSummaryHtml(n)+objectStatusNotesRest(n);
  return objectStatusNotesRest(n);
}
function objectStatusNotesRest(n){
  const said=n?.faultText?`<div class="nt" role="status" data-fault-text${pfa(n,"faultText")}>${escHtml(n.faultText)}</div>`:"";
  return said+objectStateNotesHtml(n);
}
function objectStateNotesHtml(n){
  const e=n&&devErr(n);
  const busyNote=n&&busyIds().has(n.id)?`<div class="nt" role="status">${i18n("Консоль выполняет групповую операцию над объектом. Изменить объект можно после конца или отмены операции")}</div>`:"";
  const errNote=e?`<div class="nt err dev-err-nt" role="status"><span class="n-err e-${e}">${devErrIc(e)}</span><span><b>${i18n("Нет сигнала")}: ${i18n(DEV_ERR[e].t)}.</b> ${i18n(DEV_ERR[e].fix)}${e==="auth"&&tab!=="gen"?` <button type="button" class="lk lk-act" ${onEv("click",["goTab","gen"])}>${i18n("К подключению")}</button>`:""}</span></div>`:"";
  if(!n||!handCam(n))return busyNote+errNote;
  const st=nodeStatus(n);let h=busyNote+errNote;
  if(st.license)h+=`<div class="nt err" role="status">${i18n("Лицензия превышена. Камера недоступна, пока лицензия не освободится.")} <button type="button" class="lk lk-act" ${onEv("click",["goApp","sys"])}>${i18n("К опциям / лицензиям")}</button></div>`;
  if(st.ruleOff){
    const rr=typeof n.ruleOff==="string"?rules.find(x=>x.id===n.ruleOff):null;
    h+=rr?`<div class="nt" role="status">${i18n("Выключена правилом")} «${escHtml(rr.name)}» ${i18n("на время")}. <button type="button" class="lk lk-act" ${onEv("click",["ruleGoRule",`${rr.id}`])}>${i18n("Открыть правило")}</button></div>`
      :`<div class="nt" role="status">${i18n("Правило временно выключило камеру. Правила настраивают в разделе")} <button type="button" class="lk" ${onEv("click",["goApp","rules"])}>${i18n("Автоматизация")}</button>.</div>`;
  }
  return h;
}
// У объекта ровно один статус. Прежнее «Включено» включало в себя и те, что
// без сигнала: один объект попадал сразу в два взаимоисключающих фильтра, и
// «Найдено» не сходилось с тем, что на экране.
function statusOf(n){
  if(isSignalOnly(n))return hasNoSignal(n)?"nosignal":"run";   // сервер и домен знают только про связь
  const st=nodeStatus(n);
  if(st.license)return"license";
  if(!st.on)return"off";                                        // выключен оператором или правилом
  return st.nosignal?"nosignal":"run";
}
// «nosignal:auth» — «нет сигнала» с этой причиной.
function statusIs(n,id){
  const[st,why]=String(id).split(":");
  return statusOf(n)===st&&(!why||devErr(n)===why);
}
function matchesStatus(n){
  if(!statusFilts.size)return true;
  return[...statusFilts].some(id=>statusIs(n,id));              // ИЛИ по выбранным
}
function pushRecent(id){recentSet(recent.filter(x=>x!==id));recent.unshift(id);if(recent.length>8)recent.pop()}
function clearGearFilters(keepSearch=false){
  typeFilts.clear();statusFilts.clear();
  if(!keepSearch){searchFields.clear();treeQSet("");strictIdSearchSet(false);domainFilterSet("");domainPopSet(false)}
}
// В быстром поиске показываем папку объекта (для доменов/серверов — сам узел)
function jumpScope(n){
  if(!n)return null;
  if(handOf(n,"domain")||n.type==="unalloc"||handOf(n,"server")||handOf(n,"folder"))return n;
  return foldersOfDevice(n.id)[0]||srv(n.id)||null;
}
function jumpTo(id){
  openNode(id,{app:"hw"});
  closeJump();
}
function openNode(id,opts={}){
  const f=find(id);
  if(!f){if(typeof id==="string"&&!id.includes(":"))hwEnsure([id]).then(()=>{if(find(id))openNode(id,opts)}).catch(()=>{});return}
  if(opts.app&&opts.app!==app&&!appVisible(opts.app))return;   // раздел не объявлен — к объекту не идём, о черновике не спрашиваем
  // Переход из поиска к устройству уводит из «Автоматизации»: черновик правила остаётся (ruleGuard, leave)
  if(app==="rules"&&(opts.app||app)!=="rules"&&ruleGuard(()=>openNode(id,opts),undefined,true))return;
  selCtxSet(null);
  appSet(opts.app||app||"hw");
  tabSet(opts.tab||archSliceTab(f.n)||tabKeep(f.n));
  if(opts.view)tviewSet(opts.view);
  else if(!handOf(f.n,"server")&&!handOf(f.n,"domain")&&f.n.type!=="unalloc")tviewSet(treeKind(f.n)||tview);
  clearGearFilters();filtPopSet(false);treeKeepQ(id);expandTo(id);archSliceOpen(f.n);selSet(id);pushRecent(id);
  {const done=revealPlan();paint();revealSel(done)}
}
// Опрос по адресу (команда probe вида сервера) и создание сервера система может не объявлять: коробка приходит сама
function openFindServerByIp(domainId){
  if(!screenActionOn("server","probe")&&!canCreateKind("server")){toast("Серверы появляются сами. Открыть «Нераспределённые серверы» в дереве");return}
  openAddServers(domainId,true);
}
// Окно одно, откуда бы его ни открыли: пришёл за адресом — курсор сразу в поле адресов,
// пусто в сети — тоже: больше здесь делать нечего
function openAddServers(domainId,toAddress,draft){
  const did=domainId||addContext().domain?.id||domains[0]?.id;
  if(!did)return;
  // Черновик читаем до открытия: пустое окно перезаписало бы его
  let dr=draft||wzPeek("srv");
  if(dr&&!domainById(dr.domain)){wzDrop("srv");dr=null}
  if(!draft&&dr&&dr.domain!==did&&WZD.srv.work(dr)){wzStart("srv",()=>openAddServers(did,toAddress),()=>false);return}
  openW.inner=true;openW("server");openW.inner=false;
  wizd.domain=did;
  if(dr&&dr.domain===did){Object.assign(wizd,dr,{ipBusy:false,ipAdding:false});delete wzMem.srv}
  delete listQ[srvKey()];resetPage(srvKey());
  wizd.ipFocus=!!toAddress||!unallocDisplayList(did).length;
  srvLicLoad(did,true);lnkLoad();
  wd();
}
function nodeDeepLink(id){
  const f=find(id);if(!f)return location.href;
  const p=new URLSearchParams({node:id,slice,group:group(),tab:sel===id?tab:"gen"});
  return location.pathname+location.search+"#"+p.toString();
}
function ctxOpenNewTab(id){
  closeTreeCtx();
  window.open(nodeDeepLink(id),"_blank","noopener");
}
function applyDeepLink(){
  if(pjDeepLink())return true;
  const raw=location.hash.replace(/^#/,"");
  if(!raw)return false;
  const p=new URLSearchParams(raw),id=p.get("node");
  const op=p.get("opt");if(op&&sysOpts.some(o=>o.id===op)){if(goApp("sys")){sysSet(op);paint()}return true}
  if(!id)return false;
  if(!find(id)){hwEnsure([id]).then(()=>{if(find(id))applyDeepLink()}).catch(()=>{});return false}
  // Новые ссылки: #node=…&slice=…&group=…&tab=…; старые (app=dev|srvs&view=…)
  // читаются тем же кодом — адрес, разосланный коллегам, не должен протухать.
  const sl=normSlice(p.get("slice")||({dev:"cam",srvs:"srv"}[p.get("app")||""])||(p.get("view")==="sys"?"srv":p.get("view"))||null);
  if(sl&&SLICE_GROUPS[sl]&&sliceShown(sl)){sliceSet(sl);syncViews()}
  const g=p.get("group");
  if(g&&sliceGroups().includes(g)&&sliceGroups().includes("folder"))setGroupAll(g);
  {const fn=find(id)?.n;if(fn&&p.get("form"))formAllByKind.set(tabMemKey(fn),p.get("form")==="all")}
  openNode(id,{app:"hw",tab:p.get("tab")||"gen"});
  return true;
}
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({ctxOpenNewTab,jumpTo,openAddServers,openFindServerByIp,openNode,toggleNodeEnabled});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,appSet,detSrvObj,domainFilterSet,domainPopSet,filtPopSet,group,i18n,locName,lu,normSlice,onEv,onListen,
  onReg,recent,recentSet,searchFields,searchMatchCache,sel,selSet,setGroupAll,slice,SLICE_GROUPS,sliceGroups,sliceSet,
  sliceShown,SRV_SVC_TYPES,statusFilts,strictIdSearchSet,syncViews,SYS,sysOpts,sysSet,tab,tabSet,treeMatchCache,
  treeQSet,tview,tviewSet,typeFilts} from "./boot.js";
import {API,can,canCreateKind,canWrite,domains,handCam,handOf,isSchemaNode,screenActionOn,typeIn,
  unitRec} from "./data-kinds.js";
import {formAllByKind,hwEnsure,hwReadAt,hwReadAtSet,nodeFieldOff,pfa,treeKeepQ} from "./schema-forms.js";
import {appVisible,clockText,foldersOfDevice,lnkLoad,rules,srvLicLoad} from "./system-model.js";
import {ACFA_NODE_IDS,domainOf,find,isUnallocated,srv,unallocDisplayList,
  unallocDomainOf} from "./automation-server.js";
import {CARD_PROP,cardDraft,cardFmt,domainById,hwReloading,TAB_DRAFT} from "./drafts.js";
import {applyFiltersFromState,closeJump,closeTreeCtx,escHtml,goApp,setD,toast} from "./nav-toasts.js";
import {renderTreeSoon,sl} from "./tree.js";
import {selCtxSet} from "./tree-rows.js";
import {expandTo,revealPlan,revealSel} from "./tree-nav.js";
import {archSliceOpen} from "./tree-slices.js";
import {archSliceTab} from "./arch-table.js";
import {gear,tabKeep,tabMemKey} from "./card-tabs.js";
import {resetPage} from "./pager.js";
import {listQ} from "./tables.js";
import {WZD,wzDrop,wzMem,wzPeek,wzStart} from "./detector-wizard.js";
import {ioKids,ioKidsCascade,ioKidsReady} from "./video.js";
import {ruleGuard} from "./rules.js";
import {pjDeepLink,wizd} from "./journal.js";
import {openW,wd} from "./add-wizard.js";
import {srvKey} from "./server-add.js";
import {paint} from "./paint.js";
import {busyIds} from "./shell.js";
export {addContext,allocatedServers,applyDeepLink,bulkCanToggle,canToggleEnabled,clearGearFilters,ctxOpenNewTab,
  DEV_ERR,devErr,devErrIc,devErrText,deviceStatusDotHtml,deviceStatusDotKind,devIsIp,domainFresh,domainLostHtml,
  domainServerCount,domainSummaryHtml,enabledToggleHtml,hasNoSignal,infraNoSignalLabel,intToIp,ioChannelCascade,
  ioChannelRows,ioChFresh,IP_SCAN_LIMIT,ipToInt,isSignalOnly,isSrvSvc,isSvc,jumpScope,jumpTo,matchesStatus,
  matchesType,nodeDeepLink,nodeStatus,objectStateNotesHtml,objectStatusNotesHtml,objectStatusNotesRest,openAddServers,
  openFindServerByIp,openNode,parseIpTargets,probeLabel,pushRecent,ruleTmpTitle,serverDeviceCount,statusIs,
  statusMarkHtml,statusOf,stTipEl,stTipFor,stTipHide,stTipParts,stTipShow,stTipT,toggleNodeEnabled,treeKind};
