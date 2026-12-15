// ── Карточка IP-сервера (ipsrv) ──
// Ручной экран «ipsrv» (профиля нет): вкладки IP-сервера, строка режима настройки над вкладкой и тело вкладок
// «Подключение», «Каналы», «Плата ввода-вывода», «Источники событий» и «Архив» (запись камер регистратора). Поток
// «Заменить устройство», признак «Отправлять настройки устройству» (его берут камеры регистратора) и PTZ — в ядре.
// Из ядра карточка берёт только имена tools/cards_api.json (долг — tools/cards.allow.json); ядро обращается к ней
// только через cardRegister в конце файла. Без этого файла IP-сервер показывает форма по схеме.
// ── Карточка IP-сервера (ipsrv): вкладки и тело вкладок ──
// Вкладки IP-сервера: «Плата ввода-вывода», «Архив» и «Источники событий» — когда они есть у устройства
function ipsTabs(n){return[["gen","Подключение"],["chan","Каналы"]].concat(ipsIoProps(n).length?[["iob","Плата ввода-вывода"]]:[],ipsrvCameras(n).length?[["rec","Архив"]]:[],ipsEvsOn(n)?[["evs","Источники событий"]]:[]);}
// Карточка IP-сервера (ключ form): строка режима настройки над вкладкой, «Правила автоматизации» на «Подключении»
function ipsForm(n,tab){return`<div class="cs-cq">${ipsModeLine(n,tab)}${csTabWrap(n,formBase(n)+(tab==="gen"?ruleUsesFor(n):""))}</div>`}
// Тело вкладок IP-сервера в formBase (ключ base)
function ipsFormBase(n){
  if(tab==="rec")return nvrRecCardHtml(n);
  if(tab==="chan")return ipsChanHtml(n);
  if(tab==="iob")return ipsIoHtml(n);
  if(tab==="evs")return ipsEvsHtml(n);
  return ipsGenHtml(n)
}
// ── Карточка IP-сервера: Окно регистратора (прототип 65): только параметры самого устройства ──
function ipsSendToggle(id){const o=find(id)?.n;if(!o)return;const m=ipsSendOn(o)?"device":"console";setTimeout(()=>ipsModeSet(id,m),0)}
function ipsSendKey(id,e){if(e.key===" "||e.key==="Enter"){e.preventDefault();ipsSendToggle(id)}}
// Строка над блоками — как у камеры, но о регистраторе и всех его камерах. У модуля ввода-вывода и SIP камер нет,
// настроек потоков тоже: строки нет
function ipsModeLine(o,tabId){
  if(!["gen","chan"].includes(tabId))return"";
  const k=ipsrvCameras(o).length;if(!k)return"";
  if(isRtspVendor(o.vendor||""))return`<div class="cs-mode">${lu("lock",14)}<span>${i18n("Регистратор RTSP: консоль не меняет настройки его камер. Их меняют в веб-интерфейсе регистратора.")}</span></div>`;
  // Система не объявила streamsMode у вида регистратора: переключателя нет, «только для чтения» решает схема (запрос владельца 134653Z, п. 5)
  if(!ipsSmHas(o))return"";
  const on=ipsSendOn(o),t=i18n("Включено: консоль передаёт в регистратор и его камеры параметры потоков и изображения. Выключено: консоль показывает настройки так, как их сообщил регистратор, и не меняет их.");
  const sw=`<span class="cs-send" data-tip="${escHtml(t)}" ${onEv("click",["ipsSendToggle",`${o.id}`])}><span class="sw ${on?"on":""}" role="switch" tabindex="0" aria-checked="${on}" aria-label="${i18n("Отправлять настройки устройству")}" ${onEv("keydown",["ipsSendKey",`${o.id}`,onEv.event])}></span><b>${i18n("Отправлять настройки устройству")}</b></span>`;
  const txt=on?`${i18n("Консоль передаёт настройки в регистратор и во все его камеры")} (${k}).`:`${lu("lock",13)} ${i18n("Консоль показывает настройки регистратора и его камер")} (${k}) ${i18n("так, как их сообщил регистратор, и не меняет их.")}`;
  return`<div class="cs-mode cs-mode-sw ${on?"on":""}">${sw}<span class="cs-mode-t">${txt} ${i18n("Камеры регистратора берут этот признак от него.")}</span></div>`;
}
// Режим «Отправлять настройки устройству» у регистратора — только если система объявила streamsMode у его вида
function ipsSmHas(o){return!!o&&"streamsMode" in kindProps(nodeKind(o))&&!nodeFieldOff(o,"streamsMode")}
function ipsKids(o,t){return(o.devices||[]).filter(d=>typeIn(d,[].concat(t)))}
function ipsIoCount(o){let i=0,r=0;walk(x=>{if(handOf(x,"sensor"))i++;else if(handOf(x,"relay"))r++},o.devices||[],o);return{i,r}}
// Вкладка «Подключение» регистратора: блоки как у камеры — значения текстом, поля по «Изменить»
// Название модели сообщает устройство: строка есть, когда устройство его назвало; меняют в «Изменить»
function ipsModelNameRow(n,txt,val){
  const v=val("Название модели",n.modelDisplayName||"");
  return v?[["Название модели",`<span data-tip="${escHtml(i18n("Название модели сообщает устройство."))}">${txt(v)}</span>`,csChanged("Название модели")]]:[]
}
function ipsAddrText(n,val){const ip=val("IP",n.ip||""),port=val("Порт",n.port||80);return ip?`${ip}${nodeFieldOff(n,"port")?"":`:${port}`}`:""}
// ── Карточка IP-сервера: Замена устройства (A9): производитель, модель, адрес и порт IP-сервера правят в «Изменить», как в толстом клиенте ──
// Смена производителя снимает модель: модель другого производителя не подходит. Без модели план не открывается (ipsReplaceErr)
function ipsConnSet(id,l,v){
  const n=find(id)?.n;if(!n)return;
  const orig=l==="Производитель"?n.vendor||"":n.model||"";
  setD(true);if(!cardDraft)return;
  if(String(v)===String(orig))delete cardDraft.fields[l];else cardDraft.fields[l]={from:orig,to:v};
  if(l==="Производитель"&&camConnVal(n,"Модель",n.model||"")&&!catalogModels(nodeKind(n),v).includes(camConnVal(n,"Модель",n.model||""))){
    if(!n.model)delete cardDraft.fields["Модель"];else cardDraft.fields["Модель"]={from:n.model,to:""};
  }
  if(cardNoAddr(n)){delete cardDraft.fields["IP"];delete cardDraft.fields["Порт"]}   // Пробел A36: у модели без адреса IP и порта нет
  gear();
}
function ipsGenHtml(n){
  ipsChanEnsure(n);
  [...ipsSrvErr.keys()].forEach(k=>{if(k!==n.id)ipsSrvErr.delete(k)});
  const val=(l,v)=>camConnVal(n,l,v);
  const txt=v=>v===""||v==null?`<span class="cs-empty">—</span>`:escHtml(String(v));
  // Идентификация: имя, номер, вид и то, что сообщил драйвер (прошивка, версия драйвера, серийный номер)
  let ident;
  if(!csEditOn(n.id,"ident")){
    const rows=[["Имя",txt(val("Имя",n.name)),csChanged("Имя")],["Короткое имя",txt(n.short??"")],["ID",txt(deviceIdentifierValue(n)||"—")],["Вид",txt(i18n(IPSUB[n.subtype]||"IP-сервер"))],...csIdentDrvRows(n)];
    ident=card("Идентификация объекта",`${bdg(n)}${enabledToggleHtml(n)}${n.derived?`<p class="sub">${i18n("Консоль создала регистратор из устройства. У регистратора нет своей записи. Имя, адрес и состав задаёт устройство. Удалить регистратор нельзя.")}</p>`:""}<div style="margin-top:10px">${csDl(rows,n)}</div>`);
  }else ident=card("Идентификация объекта",`${bdg(n)}${enabledToggleHtml(n)}<div class="g" style="margin-top:10px">${devFld(n,"Имя","name",n.name)}${fldRo("Короткое имя",n.short??"")}${fldRo("ID",deviceIdentifierValue(n)||"—")}${fldRo("Вид",i18n(IPSUB[n.subtype]||"IP-сервер"))}</div>${csIdentDrvFields(n)}`);
  ident=csHead(csWrap("ident",ident),n.derived?"":csEditBtns(n,"ident"));
  // Подключение: адрес, порт, производитель и модель консоль задаёт при добавлении (x-immutable), учётные данные — меняются
  const pd=cardDraft&&cardDraft.id===n.id?cardDraft.fields["Пароль"]:null,pass=pd?pd.to:(n.pass||n.hasPassword);
  // Пробел A36: IP-сервер из модели без адреса («Virtual IP server») создан без ip — строки адреса и порта нет
  const noAddr=cardNoAddr(n);
  let conn;
  if(!csEditOn(n.id,"conn"))conn=card("Подключение",csDl([["Производитель",txt(val("Производитель",n.vendor||"")),csChanged("Производитель")],["Модель",txt(val("Модель",n.model||"")),csChanged("Модель")],...ipsModelNameRow(n,txt,val),...(noAddr?[]:[["IP-адрес и порт",txt(ipsAddrText(n,val)),csChanged("IP")||csChanged("Порт")]]),
    ["Имя пользователя",txt(val("Имя пользователя",n.user||n.login||"")||i18n("Авто")),csChanged("Имя пользователя")],["Пароль",pass?"••••":`<span class="cs-empty">${i18n("не задан")}</span>`,csChanged("Пароль")],["MAC",txt(n.mac||"—")]],n));
  else{
    // Производитель, модель, адрес и порт — x-immutable: их меняет команда replace, одной строкой плана (ipsReplaceRows). Каналы, камеры и архив остаются
    const vendor=val("Производитель",n.vendor||""),model=val("Модель",n.model||""),er={...ipsReplaceErr(n),...(ipsSrvErr.get(n.id)||{})},bad=k=>er[k]?`<p class="sub dev-addr-warn">${escHtml(er[k])}</p>`:"";
    conn=card("Подключение",`<div class="g cam-conn">
    <div><label>${i18n("Производитель")}</label>${comboVendorHtml(vendor,["ipsConnSet",`${n.id}`,"Производитель"],{inline:false,kind:nodeKind(n)})}${bad("vendor")}</div>
    <div><label>${i18n("Модель")}</label>${comboModelHtml(vendor,model,["ipsConnSet",`${n.id}`,"Модель"],{inline:false,kind:nodeKind(n),free:false})}${bad("model")}</div>
    ${n.modelDisplayName?fldRo("Название модели",n.modelDisplayName):""}
    ${noAddr?"":`<div>${fldLbl("IP","IP-адрес",n.ip||"","192.168.1.100").slice(5,-6)}${bad("ip")}</div>
    <div${pfa(n,"port")}>${fldLbl("Порт","Порт",n.port||80,"","number").slice(5,-6)}${bad("port")}</div>`}
    ${fldLbl("Имя пользователя","Имя пользователя",n.user||n.login||"","Авто")}
    <div><label>${i18n("Пароль")}</label><div class="dev-pass-wrap"><input class="dev-pass-input" type="password" value="${escHtml(cardFldVal("Пароль",n.pass||"")??"")}" placeholder="****" data-df="Пароль" data-orig="${escHtml(n.pass||"")}" ${onEv("input",["cardFld",onEv.el])}>${devPassToggleBtn(false)}</div></div>
    ${fldRo("MAC",n.mac||"—")}</div><p class="sub">${i18n("Каналы, камеры и архив останутся. Камеры должны подключаться к тем же каналам нового устройства.")}</p>`);
  }
  conn=csHead(csWrap("conn",conn),n.derived?"":csEditBtns(n,"conn"));
  // Состав: сколько каналов какого вида; плитка ведёт на вкладку «Каналы» или «Архив»
  const cams=ipsrvCameras(n),ch=ipsKids(n,"channel"),au=ipsKids(n,["mic","spk"]),st=ipsKids(n,"storage")[0],io=ipsIoCount(n),on=cams.filter(c=>c.enabled!==false).length;
  const tile=(l,v,go)=>go?`<button type="button" class="mc" ${onEv("click",["ipsGoTab",go])}><span>${i18n(l)}</span><b>${v}</b></button>`:`<div class="mc"><span>${i18n(l)}</span><b>${v}</b></div>`;
  const tiles=[cams.length?tile("Камеры",cams.length===on?cams.length:`${on} ${i18n("из")} ${cams.length}`,"chan"):"",ch.length?tile("Каналы ввода-вывода",ch.length,"chan"):"",io.i||io.r?tile("Входы и выходы",`${io.i} · ${io.r}`,"chan"):"",au.length?tile("Микрофоны и динамики",au.length,"chan"):"",st?tile("Встроенное хранилище",escHtml(st.size||"есть"),cams.length?"rec":""):""].join("");
  const sum=[cams.length?`${cams.length} ${i18n(plural(cams.length,"камера|камеры|камер"))}`:"",ch.length?`${ch.length} ${i18n(plural(ch.length,"канал|канала|каналов"))}`:""].filter(Boolean).join(", ");
  const comp=`<div class="card" data-sec="comp" data-cs-sum="${escHtml(sum)}"><div class="ch">${i18n("Каналы устройства")}</div><div class="cb">${tiles?`<div class="mx">${tiles}</div>`:`<p class="sub">${i18n("Устройство не сообщило о каналах.")}</p>`}
    <p class="sub" style="margin-top:8px">${i18n("Настроить канал в его окне. Регистратор задаёт всем каналам адрес, учётные данные и прошивку, а признак «Отправлять настройки устройству» они берут от него.")}</p></div></div>`;
  return ident+conn+csGeoHtml(n)+drvSecsHtml(n,"gen")+comp+csWrap("folders",deviceFoldersCardHtml(n));
}
const IPS_DIMS=[["st","состояние",c=>c.enabled===false?"Выключена":devErr(c)?"Нет сигнала":"Работает",i18n],["loc","расположение",c=>{const dvFls=foldersOfDevice(c.id);return dvFls.length?locName(dvFls[0]):i18n("Без расположения")}],["rec","запись",c=>isRecording(c)?recordModeLabel(c.rec):"Не пишется",i18n],["res","разрешение",c=>c.res||""],["ptz","PTZ",c=>c._row?"":ipsPtz(c)?"есть":"нет",i18n]];
const ipsF=new Map(),ipsMore=new Map();
function ipsFOf(id){if(!ipsF.has(id))ipsF.set(id,{});return ipsF.get(id)}
function ipsFacet(d,v){const f=ipsFOf(sel);if(f[d]===v)delete f[d];else f[d]=v;const snap=bulkScopeSnap();gear();bulkScopeFlip(snap)}
function ipsFacetClear(){ipsF.set(sel,{});const snap=bulkScopeSnap();gear();bulkScopeFlip(snap)}
function ipsFacetMore(d){if(!ipsMore.has(sel))ipsMore.set(sel,new Set());ipsMore.get(sel).add(d);gear()}
function ipsChanEnable(id,on){
  const o=find(id)?.n;if(!o)return;const cams=ipsrvCameras(o).filter(c=>treeSel.has(c.id)&&c.enabled!==on);
  if(!cams.length){toast(i18n(on?"Отмеченные камеры уже включены":"Отмеченные камеры уже выключены"));return}
  cams.forEach(c=>{c.enabled=on});setD(true);gear();
  toast(`${i18n(on?"Включено камер":"Выключено камер")}: ${cams.length}. ${i18n("Правка в плане. Нажать «Применить».")}`);
}
function ipsRowSw(id,el){toggleNodeEnabled(id,el)}
// Строки дерева приходят без полей (n._row): таблице нужны поток и запись, поэтому полные записи камер читаются один раз
const ipsLoading=new Set();
// Дети регистратора и входы-выходы каналов приходят веткой дерева (n._more): читаются так же, как при раскрытии строки
let ipsChanLast=null;
function ipsChanEnsure(n){
  // Новый заход в окно снимает отметки: то, что не прочиталось, читается снова
  if(ipsChanLast!==n.id){ipsChanLast=n.id;ipsLoading.clear()}
  const br=[n,...ipsKids(n,"channel")].filter(x=>x._more&&!(x.devices||[]).length&&!ipsLoading.has("br:"+x.id));
  const need=(n.devices||[]).filter(c=>c._row&&!handOf(c,"det")&&!ipsLoading.has(c.id));if(!need.length&&!br.length)return;
  need.forEach(c=>ipsLoading.add(c.id));br.forEach(x=>ipsLoading.add("br:"+x.id));
  Promise.all([...br.map(x=>treeLoad(treeLayout(),x.id).catch(()=>{})),...need.map(c=>hwFull(c.id).catch(()=>{}))]).then(()=>{
    const got=need.filter(c=>!c._row),gotBr=br.filter(x=>!x._more||(x.devices||[]).length);
    got.forEach(c=>ipsLoading.delete(c.id));gotBr.forEach(x=>ipsLoading.delete("br:"+x.id));
    if((got.length||gotBr.length)&&sel===n.id)gear();
  });
}
// ── Карточка IP-сервера: Плата ввода-вывода: опрос и допуски каналов (A16) ──
// Вкладка — по схеме вида: поля с x-ui-tab «tab.ipsrv.io» дают ветки allOf (сейчас — по производителю платы). Подпись — в списке вкладок tabsForHand (карта кода читает её оттуда), как текст x-ui-tab схемы
const IPS_IO_KEY="tab.ipsrv.io";
function ipsIoProps(n){return Object.entries(drvSchema(n)?.properties||{}).filter(([,p])=>p?.["x-ui-tab"]?.key===IPS_IO_KEY&&!p["x-hidden"])}
function ipsIoProp(n,f){return ipsIoProps(n).find(([x])=>x===f)?.[1]||null}
const ipsRgRaw=new Map();   // uid → {канал: {температура|влажность: {min,max}}} — то, что набрано и ещё не прошло проверку
let ipsRgSeen={id:null,draft:false};   // какую плату и с черновиком ли вкладка рисовала прошлый раз
function ipsRgDims(n){
  const it=ipsIoProp(n,"channelRanges")?.items?.properties||{};
  return[["temperature","Температура, °C",it.temperature?.properties],["humidity","Влажность, %",it.humidity?.properties]];
}
function ipsRgList(n){const v=drvVal(n,"channelRanges",ipsIoProp(n,"channelRanges"));return Array.isArray(v)?v:[]}
// Ошибка пары «от–до»: пустая строка — пара верна (оба числа или оба поля пусты)
function ipsRgErr(lim,a,b){
  const t=x=>String(x??"").trim(),A=t(a),B=t(b);
  if(A===""&&B==="")return"";
  if(A===""||B==="")return i18n("Ввести оба числа или оставить оба поля пустыми.");
  const lo=lim?.min?.minimum,hi=lim?.max?.maximum,bad=x=>isNaN(+x)||+x<lo||+x>hi;
  if(bad(A)||bad(B))return i18n("Ввести число от {lo} до {hi}.").replace("{lo}",ipsLim(lo)).replace("{hi}",ipsLim(hi));
  return+A>+B?i18n("Первое число больше второго. Поменять числа местами."):"";
}
function ipsRgPair(n,ch,dim){
  const raw=ipsRgRaw.get(n.id)?.[ch]?.[dim];if(raw)return raw;
  const e=ipsRgList(n).find(x=>x.channel===ch)?.[dim];
  return{min:e?.min??"",max:e?.max??""};
}
function ipsRgEdit(id,ch,dim,bound,el){
  const n=find(id)?.n;if(!n)return;
  const d=ipsRgDims(n).find(x=>x[0]===dim);
  const pair={...ipsRgPair(n,ch,dim),[bound]:el.value.trim()},err=ipsRgErr(d?.[2],pair.min,pair.max);
  const row=el.closest("tr");
  const raws=ipsRgRaw.get(id)||ipsRgRaw.set(id,{}).get(id);
  if(err){(raws[ch]||(raws[ch]={}))[dim]=pair}else if(raws[ch]){delete raws[ch][dim]}
  if(row){
    row.querySelectorAll(`[data-rg="${dim}"]`).forEach(x=>{x.classList.toggle("dev-bad",!!err);x.setAttribute("aria-invalid",err?"true":"false")});
    row.querySelectorAll(".ips-rg-err").forEach(x=>{const mine=x.dataset.rgd===dim;if(mine)x.textContent=err});
  }
  if(err)return;
  // Верная пара идёт в черновик: в запрос уходит весь список channelRanges
  const list=ipsRgList(n).map(x=>cardClone({v:x}).v),i=list.findIndex(x=>x.channel===ch),e=i>=0?list[i]:{channel:ch};
  if(pair.min===""&&pair.max==="")delete e[dim];else e[dim]={min:Number(pair.min),max:Number(pair.max)};
  const empty=!e.temperature&&!e.humidity;
  if(i>=0){if(empty)list.splice(i,1);else list[i]=e}else if(!empty)list.push(e);
  list.sort((a,b)=>a.channel-b.channel);
  xpropsEnsure(n);xpropsVals(n).channelRanges=list;drvChanged(id,"channelRanges");
}
function ipsIoPoll(id,el){
  const n=find(id)?.n,p=n&&ipsIoProp(n,"pollPeriodMs");if(!p)return;
  const v=el.value.trim(),ok=v===""||/^\d+$/.test(v)&&+v>=p.minimum&&+v<=p.maximum,nt=document.getElementById("ipsPollNt");
  el.classList.toggle("dev-bad",!ok);el.setAttribute("aria-invalid",ok?"false":"true");
  if(nt){nt.textContent=ok?i18n("Сервер опрашивает плату с этим периодом. Если поле пустое, сервер берёт период драйвера."):i18n("Ввести число от {lo} до {hi}.").replace("{lo}",ipsLim(p.minimum)).replace("{hi}",ipsLim(p.maximum));nt.classList.toggle("dev-addr-warn",!ok)}
  if(!ok)return;
  xpropsEnsure(n);
  if(v==="")delete xpropsVals(n).pollPeriodMs;else xpropsVals(n).pollPeriodMs=Number(v);
  drvChanged(id,"pollPeriodMs");
}
function ipsIoAll(id){
  const n=find(id)?.n,p=n&&ipsIoProp(n,"reportAllSensors");if(!p)return;
  xpropsEnsure(n);xpropsVals(n).reportAllSensors=!drvVal(n,"reportAllSensors",p);drvChanged(id,"reportAllSensors");gear();
}
function ipsIoHtml(n){
  ipsChanEnsure(n);
  // Набранное с ошибкой живёт, пока карточка та же: перерисовка его не стирает. Стирают другой объект и конец черновика
  // («Применить» или «Сбросить»: черновик был — и его нет)
  const has=cardDraft?.id===n.id;
  if(ipsRgSeen.id!==n.id||ipsRgSeen.draft&&!has)ipsRgRaw.delete(n.id);
  ipsRgSeen={id:n.id,draft:has};
  const pp=ipsIoProp(n,"pollPeriodMs"),pa=ipsIoProp(n,"reportAllSensors");
  const poll=pp?(()=>{const v=drvVal(n,"pollPeriodMs",pp);
    return`<div class="g g-form"><div><label for="ipsPoll">${escHtml(propLabel(pp,"pollPeriodMs"))}</label><div class="gb-in"><input id="ipsPoll" type="number" min="${pp.minimum}" max="${pp.maximum}" step="1" value="${escHtml(v??"")}" placeholder="${escHtml(i18n("Период драйвера"))}" aria-describedby="ipsPollNt" ${onEv("input",["ipsIoPoll",`${n.id}`,onEv.el])}><span>${escHtml(i18n(pp["x-ui-unit"]||""))}</span></div>
      <p class="sub" id="ipsPollNt" aria-live="polite">${i18n("Сервер опрашивает плату с этим периодом. Если поле пустое, сервер берёт период драйвера.")}</p></div></div>`})():"";
  const all=pa?(()=>{const on=!!drvVal(n,"reportAllSensors",pa),t=propLabel(pa,"reportAllSensors");
    return`<div class="dev-model-sw"><span class="cs-send" ${onEv("click",["ipsIoAll",`${n.id}`])}><span class="sw ${on?"on":""}" role="switch" tabindex="0" aria-checked="${on}" aria-label="${escHtml(t)}" ${onEv("keydown",["devSendKey",onEv.event,"ipsIoAll",`${n.id}`])}></span><span class="cs-send-t">${escHtml(t)}</span></span>
      <p class="sub" aria-live="polite">${i18n(on?"Включено: сервер пишет в журнал показания всех датчиков после каждого опроса.":"Выключено: сервер пишет в журнал только показания вне допуска.")}</p></div>`})():"";
  const dims=ipsRgDims(n),q=(listQ.ipsrg||"").trim().toLowerCase(),chs=ipsKids(n,"channel").slice().sort((a,b)=>(a.ch??0)-(b.ch??0));
  const chHits=chs.filter(c=>!q||[locName(c),c.ch].join(" ").toLowerCase().includes(q));
  const cell=(c,[dim,,lim])=>{
    const pr=ipsRgPair(n,c.ch,dim),err=ipsRgErr(lim,pr.min,pr.max),stop=onEv("click",onEv.stop);
    const inp=b=>`<input type="number" step="any" data-rg="${dim}" class="${err?"dev-bad":""}" aria-invalid="${err?"true":"false"}" aria-label="${escHtml(`${i18n(dims.find(x=>x[0]===dim)[1])}, ${i18n(b==="min"?"от":"до")} · ${locName(c)}`)}" value="${escHtml(pr[b])}" ${stop} ${onEv("input",["ipsRgEdit",`${n.id}`,c.ch,dim,b,onEv.el])}>`;
    return`<td><div class="ips-rg">${inp("min")}<span aria-hidden="true">—</span>${inp("max")}</div><p class="sub ips-rg-err" data-rgd="${dim}" aria-live="polite">${escHtml(err)}</p></td>`;
  };
  const rows=chHits.map(c=>`<tr><td class="ips-no">${escHtml(String(c.ch??"—"))}</td><td class="ips-nm" data-tip="${escHtml(locName(c))}">${escHtml(locName(c))}</td>${dims.map(d=>cell(c,d)).join("")}</tr>`).join("");
  const rng=ipsIoProp(n,"channelRanges")?`<div class="card" data-sec="rng"><div class="ch">${i18n("Допуски каналов")} <span class="sub">${chs.length}</span></div><div class="cb">
    <div class="ips-bar">${listSearchHtml("ipsrg","Имя или номер канала…","list")}</div>
    <div class="ips-ch-wrap"><table class="lan-tbl ips-ch ips-rgt"><colgroup><col style="width:72px"><col><col style="width:200px"><col style="width:200px"></colgroup>
      <thead><tr><th class="ips-no">${i18n("Канал")}</th><th>${i18n("Имя")}</th>${dims.map(d=>`<th>${i18n(d[1])}</th>`).join("")}</tr></thead>
      <tbody>${rows||`<tr><td class="empty" colspan="4">${i18n(chs.length?"Ничего не найдено":"У платы нет каналов")}</td></tr>`}</tbody></table></div>
    <div class="ips-foot">${i18n("Показано")} ${chHits.length} ${i18n("из")} ${chs.length}. ${i18n("Если поля пустые, сервер не проверяет канал.")}</div></div></div>`:"";
  return`${poll||all?`<div class="card" data-sec="poll"><div class="ch">${i18n("Опрос")}</div><div class="cb">${poll}${all}</div></div>`:""}${rng}`;
}
// ── Источники событий IP-сервера (F57): текстовый источник — дочерний объект IP-сервера, его заводит драйвер по модели ──
// Вкладка только читает: список и переход в карточку источника; видна, когда у IP-сервера источники есть
function ipsEvsOn(n){return ipsKids(n,"eventsrc").length>0}
function ipsEvsHtml(n){
  return childListCard(n,{key:"ipsevs",title:"Источники событий",filter:d=>handOf(d,"eventsrc"),empty:"Источников событий нет",ph:"Имя или адрес…",unit:"источник|источника|источников"})
    +`<p class="sub">${i18n("Текстовые источники событий создаёт драйвер по модели устройства. Откройте источник, чтобы настроить его.")}</p>`;
}
// ── Входы IP-сервера: список, добавление и правка в черновике карточки (A5) ──
// Блок виден, когда сервер даёт завести вход у этого вида (createParents вида sensor)
function ipsInputsAllowed(n){return!!n&&kindCan("sensor","create")&&(KINDS.get("sensor")?.createParents||[]).includes(nodeKind(n))}
let ipsNewSeq=0;
function ipsInputAdd(id){
  const n=find(id)?.n;if(!n)return;
  // Операция над IP-сервером ещё идёт: созданный ею вход придёт позже, новый вход ждёт её конца (G7)
  if(busyRefuse(id))return;
  const busy=busyIds();if((n.devices||[]).some(d=>busy.has(d.id))){toast("Консоль выполняет групповую операцию над объектом. Подождать её конца");return}
  cardEnsureBase(n);
  const all=ipsKids(n,"sensor"),names=new Set(all.map(d=>d.name));
  let no=all.length+1;while(names.has(`${i18n("Вход")} ${no}`))no++;
  const c={id:"new-in-"+(++ipsNewSeq),type:"sensor",name:`${i18n("Вход")} ${no}`,norm:NORM_RU.open,alarmResetSec:0,online:true,devices:[],_new:true};
  (n.devices||(n.devices=[])).push(c);hwIdxDrop();setD(true);
  if(cardDraft?.id!==id){n.devices=n.devices.filter(x=>x!==c);hwIdxDrop();toast(i18n("Консоль не может добавить вход в план сейчас."));return}
  gear();
}
function ipsInputDrop(id,cid){
  const n=find(id)?.n;if(!n)return;
  n.devices=(n.devices||[]).filter(x=>x.id!==cid);hwIdxDrop();setD(true);gear();
}
// Время сброса тревоги в строке: число вне пределов в черновик не идёт, поле получает рамку ошибки
function ipsInputReset(cid,el){
  const c=find(cid)?.n;if(!c)return;
  const err=devParamErr(c,"alarmResetSec",el.value);
  el.classList.toggle("dev-bad",!!err);el.setAttribute("aria-invalid",err?"true":"false");el.dataset.tip=err;
  // Текст ошибки — и на виду, в строке под таблицей (место под неё занято заранее: таблица не прыгает)
  const nt=document.getElementById("ipsInErr");if(nt)nt.textContent=err?`«${locName(c)}»: ${err}`:"";
  if(err)return;
  c.alarmResetSec=Number(el.value);setD(true);
}
function ipsInputsHtml(n){
  const all=ipsKids(n,"sensor"),q=(listQ.ipsin||"").trim().toLowerCase();
  const chHits=all.filter(c=>!q||[locName(c),c.ch].join(" ").toLowerCase().includes(q)).sort((a,b)=>(a._new?1:0)-(b._new?1:0)||(a.ch??0)-(b.ch??0));
  const row=c=>{
    const off=c.enabled===false,wait=c._row&&!c._new,nd=devParamDef(c,"norm"),rg=devParamRange(c,"alarmResetSec"),bad=!!devParamErr(c,"alarmResetSec",cpVal(c,"alarmResetSec"));
    const stop=onEv("click",onEv.stop);
    const normSel=wait||!nd?`<span class="cs-empty">…</span>`:`<select aria-label="${escHtml(i18n("Нормальное состояние")+" "+locName(c))}" ${stop} ${onEv("change",["devParamSet",`${c.id}`,"norm",onEv.value])}>${nd[2].map(x=>`<option value="${escHtml(x)}" ${x===cpVal(c,"norm")?"selected":""}>${i18n(x)}</option>`).join("")}</select>`;
    const reset=wait?`<span class="cs-empty">…</span>`:`<input type="number" min="${rg.lo}" max="${rg.hi}" step="1" value="${escHtml(cpVal(c,"alarmResetSec"))}" class="${bad?"dev-bad":""}" aria-label="${escHtml(i18n("Сброс тревоги, с")+" "+locName(c))}" ${stop} ${onEv("input",["ipsInputReset",`${c.id}`,onEv.el])}>`;
    const tail=c._new?`<button type="button" class="btn s btn-icon" data-tip="${i18n("Убрать из черновика")}" aria-label="${i18n("Убрать из черновика")}" ${stop} ${onEv("click",["ipsInputDrop",`${n.id}`,`${c.id}`])}>${lu("x")}</button>`
      :`<div class="sw ${off?"":"on"}" role="switch" aria-checked="${!off}" aria-label="${escHtml(i18n("Включён")+" "+locName(c))}" ${stop} ${onEv("click",["ipsRowSw",`${c.id}`,onEv.el])}></div>`;
    return`<tr class="${off?"off":""}" ${c._new?"":onEv("click",["pick",`${c.id}`])}><td class="ips-no">${c._new?"—":escHtml(String(c.ch??"—"))}</td><td class="ips-nm" data-tip="${escHtml(locName(c))}">${escHtml(locName(c))}</td><td>${normSel}</td><td>${reset}</td><td class="ips-sw">${tail}</td></tr>`;
  };
  const add=`<button type="button" class="btn s" data-tip="${i18n("Добавить виртуальный вход. Номер входа даст сервер.")}" ${onEv("click",["ipsInputAdd",`${n.id}`])}>${lu("plus",14)} ${i18n("Добавить вход")}</button>`;
  return`<div class="card" data-sec="ins"><div class="ch">${i18n("Входы")} <span class="sub">${all.length}</span></div><div class="cb">
    <div class="ips-bar">${listSearchHtml("ipsin","Имя или номер входа…","list")}${add}</div>
    <div class="ips-ch-wrap"><table class="lan-tbl ips-ch ips-in"><colgroup><col style="width:72px"><col><col style="width:200px"><col style="width:150px"><col style="width:90px"></colgroup>
      <thead><tr><th class="ips-no">${i18n("Номер")}</th><th>${i18n("Имя")}</th><th>${i18n("Нормальное состояние")}</th><th>${i18n("Сброс тревоги, с")}</th><th class="ips-sw">${i18n("Включён")}</th></tr></thead>
      <tbody>${chHits.map(row).join("")||`<tr><td class="empty" colspan="5">${i18n(all.length?"Ничего не найдено":"Входов нет")}</td></tr>`}</tbody></table></div>
    <p class="sub ips-rg-err" id="ipsInErr" aria-live="polite">${(()=>{const c=chHits.find(x=>!(x._row&&!x._new)&&devParamErr(x,"alarmResetSec",cpVal(x,"alarmResetSec")));return c?escHtml(`«${locName(c)}»: ${devParamErr(c,"alarmResetSec",cpVal(c,"alarmResetSec"))}`):""})()}</p>
    <div class="ips-foot">${i18n("Показано")} ${chHits.length} ${i18n("из")} ${all.length}</div></div></div>`;
}
function ipsChanHtml(n){
  ipsChanEnsure(n);
  const cams=ipsrvCameras(n),q=(listQ.ipsch||"").trim().toLowerCase(),f=ipsFOf(n.id),on=Object.values(f).some(Boolean);
  const scope=cams.filter(c=>!q||[locName(c),c.short,ipsrvCameraVideoChannel(c,n)].join(" ").toLowerCase().includes(q));
  const chHits=scope.filter(c=>facetHit(IPS_DIMS,c,f)).sort((a,b)=>(+ipsrvCameraVideoChannel(a,n)||0)-(+ipsrvCameraVideoChannel(b,n)||0)),ids=chHits.map(c=>c.id);
  const facets=facetRowsHtml(IPS_DIMS,scope,f,"ipsFacet",ipsMore.get(n.id)||new Set(),"ipsFacetMore");
  const said=IPS_DIMS.filter(([d])=>f[d]).map(([d,,,lab])=>lab?lab(f[d]):f[d]).join(" · ");
  const k=cams.filter(c=>tsOn(c.id)).length,enOn=cams.filter(c=>c.enabled!==false).length;
  const row=c=>{const vch=ipsrvCameraVideoChannel(c,n),off=c.enabled===false,arName=arch.find(a=>a.id===c.arch)?.name||"",rec=isRecording(c)?`<span data-tip="${escHtml(arName)}">${i18n(recordModeLabel(c.rec))} · ${escHtml(arName)}</span>`:`<span class="cs-empty">${i18n("не пишется")}</span>`;
    const s0=c._row?null:camStreams(c)[0]||{},stream=c._row?`<span class="cs-empty">${i18n("Загрузка…")}</span>`:`<span data-tip="${escHtml(s0.codec||c.codec||"")}">${escHtml([(s0.res||c.res||"").replace(/x/g,"×"),(s0.fps||c.fps)&&`${s0.fps||c.fps} ${i18n("к/с")}`].filter(Boolean).join(" · ")||"—")}</span>`;
    // Включена ли камера, видно по переключателю: здесь — только сигнал
    const e=devErr(c),st=off?`<span class="cs-empty">${i18n("выключена")}</span>`:e?`<span class="bd off" data-tip="${escHtml(devErrText(c))}">${i18n("Нет сигнала")}</span>`:`<span class="bd">${i18n("Есть сигнал")}</span>`;
    const dvFls=foldersOfDevice(c.id),loc=dvFls.length?`<span data-tip="${escHtml(dvFls.map(x=>folderPathName(x.id)).join("\n"))}">${escHtml(locName(dvFls[0]))}${dvFls.length>1?` <span class="sub">+${dvFls.length-1}</span>`:""}</span>`:`<span class="cs-empty">${i18n("не задано")}</span>`;
    return`<tr class="${off?"off":""} ${tsOn(c.id)?"ts-on":""}" ${onEv("click",["pick",`${c.id}`])}><td class="lan-chk">${tsChk(c.id,locName(c))}</td><td class="ips-no">${escHtml(vch)}</td><td class="ips-nm" data-tip="${escHtml(locName(c))}">${escHtml(locName(c))}${!c._row&&ipsPtz(c)?`<span class="ips-ptz" role="img" data-tip="${i18n("Камера поворачивается (PTZ)")}" aria-label="${i18n("Камера поворачивается (PTZ)")}">${lu("move",12)}</span>`:""}<small>${escHtml(c.short??"")}</small></td><td class="ips-st">${st}</td><td>${loc}</td><td>${stream}</td><td>${c._row?"":rec}</td>
      <td class="ips-sw" ${onEv("click",onEv.stop)}><div class="sw ${off?"":"on"}" role="switch" aria-checked="${!off}" aria-label="${escHtml(i18n("Включена")+" "+locName(c))}" ${onEv("click",["ipsRowSw",`${c.id}`,onEv.el])}></div></td></tr>`};
  const sel2=k?`<div class="ips-sel"><span>${i18n("Отмечено")} <b>${k}</b> ${i18n("из")} ${cams.length}</span>
      <button type="button" class="btn s" ${onEv("click",["ipsChanEnable",`${n.id}`,true])}>${i18n("Включить")}</button><button type="button" class="btn s" ${onEv("click",["ipsChanEnable",`${n.id}`,false])}>${i18n("Выключить")}</button>
      <button type="button" class="btn pri s" ${onEv("click",["bulkBack"])}>${i18n("Настроить отмеченные")} →</button><button type="button" class="lk lk-act" ${onEv("click",["tsSetKey","ipsch","all",false])}>${i18n("Снять")}</button></div>`:"";
  const vid=cams.length?`<div class="card" data-sec="vch" data-cs-sum="${enOn} ${i18n("из")} ${cams.length} ${i18n("включены")}"><div class="ch">${i18n("Видеоканалы")} <span class="sub">${cams.length}</span></div><div class="cb">
    <div class="ips-bar">${listSearchHtml("ipsch","Имя или номер канала…","list")}</div>
    <div class="bk-sum bk-scope"><div class="bk-scope-h"><span class="bk-scope-l">${i18n("Показать")}</span><button type="button" data-fk="all" class="stchip ${on?"":"on"}" ${onEv("click",["ipsFacetClear"])}><span class="stchip-lab">${i18n("все")}</span><span class="stchip-cnt">${scope.length}</span></button>${facets?`<span class="sub bk-scope-or" data-fk="or">${i18n("или уточните")}:</span>`:""}</div>${facets}${on||q?`<div class="bk-scope-sum on" data-fk="sum">${i18n("Показано")} <b>${chHits.length} ${i18n("из")} ${cams.length}</b>${said?`: ${escHtml(said)}`:""}</div>`:""}</div>
    ${sel2}
    <div class="ips-ch-wrap"><table class="lan-tbl ips-ch"><colgroup><col style="width:36px"><col style="width:60px"><col><col style="width:98px"><col style="width:122px"><col style="width:130px"><col style="width:110px"><col style="width:88px"></colgroup>
      <thead><tr><th class="lan-chk">${tsHead("ipsch",ids,ids)}</th><th class="ips-no">${i18n("Канал")}</th><th>${i18n("Камера")}</th><th class="ips-st">${i18n("Состояние")}</th><th>${i18n("Расположение")}</th><th>${i18n("Основной поток")}</th><th>${i18n("Запись")}</th><th class="ips-sw">${i18n("Включена")}</th></tr></thead>
      <tbody>${chHits.map(row).join("")||`<tr><td class="empty" colspan="8">${i18n("Ничего не найдено")}</td></tr>`}</tbody></table></div>
    <div class="ips-foot">${i18n("Строка открывает окно камеры. Каждая включённая камера занимает лицензию видеоканала. Настроить отмеченные камеры вместе: видео, архив, детекторы и расположение.")}</div></div></div>`:"";
  // Каналы ввода-вывода (модуль ввода-вывода, пульт): у канала — входы и выходы; камеры к ним привязывают в окне входа
  const ch=ipsKids(n,"channel");
  const io=ch.length?card("Каналы ввода-вывода",`<div class="ips-ch-wrap"><table class="lan-tbl ips-ch"><colgroup><col style="width:72px"><col><col style="width:110px"><col style="width:110px"><col style="width:140px"></colgroup>
    <thead><tr><th class="ips-no">${i18n("Канал")}</th><th>${i18n("Имя")}</th><th>${i18n("Входы")}</th><th>${i18n("Выходы")}</th><th class="ips-st">${i18n("Состояние")}</th></tr></thead>
    <tbody>${ch.slice().sort((a,b)=>(a.ch??a.channel??0)-(b.ch??b.channel??0)).map(c=>{const ks=c.devices||[],wait=c._row?`<span class="cs-empty">…</span>`:null,e=devErr(c);
      return`<tr class="${c.enabled===false?"off":""}" ${onEv("click",["pick",`${c.id}`])}><td class="ips-no">${escHtml(String(c.ch??c.channel??"—"))}</td><td>${escHtml(locName(c))}</td><td>${wait??ks.filter(x=>handOf(x,"sensor")).length}</td><td>${wait??ks.filter(x=>handOf(x,"relay")).length}</td>
      <td class="ips-st">${c.enabled===false?`<span class="cs-empty">${i18n("выключен")}</span>`:e?`<span class="bd off">${i18n("Нет сигнала")}</span>`:`<span class="bd">${i18n("Есть сигнал")}</span>`}</td></tr>`}).join("")}</tbody></table></div>
    <p class="sub" style="margin-top:6px">${i18n("Выключенный канал выключает свои входы и выходы. Привязать камеру к входу или выходу: открыть окно этого входа или выхода.")}</p>`):"";
  // Входы — свой блок, если сервер даёт заводить их у этого IP-сервера; остальное — прежний список
  const ins=ipsInputsAllowed(n),auT=ins?["mic","spk","relay"]:["mic","spk","sensor","relay"];
  const au=ipsKids(n,auT);
  const aud=au.length?childListCard(n,{key:"ipsau",title:ins?"Микрофоны, динамики и выходы":"Микрофоны, динамики, входы и выходы",filter:d=>typeIn(d,auT),empty:"Нет"}):"";
  return vid+io+(ins?ipsInputsHtml(n):"")+aud||`<div class="nt">${i18n("Устройство не сообщило о каналах.")}</div>`;
}
// ── Карточка IP-сервера: Общий вид встроенных хранилищ ──
function nvrCanReplicate(n){
  const cams=ipsrvCameras(n);
  return!!edgeStorage(n)||(!!cams.length&&cams.every(c=>!!edgeStorage(c)));
}
// "" — значения у камер совпадают, "__mixed__" — разные
function mixedOf(list,fn){
  if(!list.length)return"";
  const v=list.map(fn);
  return v.every(x=>x===v[0])?v[0]:"__mixed__";
}
function setNvrArch(id,v){
  const f=find(id);if(!f)return;
  const cams=ipsrvCameras(f.n);
  if(v==="__mixed__")return;
  cams.forEach(c=>{
    pinCamServer(c);
    c.arch=v||null;
    if(!v)c.rec="none";
    else if(!c.rec||c.rec==="none")c.rec="always";
    bindArchServer(c);
  });
  treeMatchCache.clear();searchMatchCache.clear();setD(true);
  toast(v?`${i18n("Архив назначен камерам:")} ${cams.length}`:i18n("Запись выключена для всех камер регистратора"));
  paint();
}
function setNvrRec(id,v){
  const f=find(id);if(!f)return;
  if(v==="__mixed__")return;
  const cams=ipsrvCameras(f.n);
  cams.forEach(c=>{
    camRecModeSet(c,c,v);
    if(v!=="none"&&!c.arch){pinCamServer(c);c.arch=archChoicesFor(c)[0]?.id||null;bindArchServer(c)}
    camReplicaSync(c);
  });
  treeMatchCache.clear();searchMatchCache.clear();setD(true);
  toast(`${i18n("Режим записи задан камерам:")} ${cams.length}`);
  paint();
}
// ── Карточка IP-сервера: Новое хранилище: сервер, тип, первый том ──
function nvrRecCardHtml(n){
  const cams=ipsrvCameras(n),edge=edgeStorage(n),canRep=nvrCanReplicate(n);
  const arc=mixedOf(cams,c=>c.arch||""),mode=mixedOf(cams,c=>c.rec||"none");
  const mixOpt=v=>v==="__mixed__"?`<option value="__mixed__" selected>${i18n("— разные —")}</option>`:"";
  const archSel=`<div><label>${i18n("Архив")}</label><select ${onEv("change",["setNvrArch",`${n.id}`,onEv.value])}>${mixOpt(arc)}<option value="" ${arc===""?"selected":""}>${i18n("Не задан")}</option>${
    archChoicesForAll(cams).map(a=>`<option value="${a.id}" ${a.id===arc?"selected":""}>${escHtml(locName(a))}</option>`).join("")}</select></div>`;
  const modeSel=`<div><label>${i18n("Режим")}</label><select ${onEv("change",["setNvrRec",`${n.id}`,onEv.value])}>${mixOpt(mode)}${
    recModes().map(([v,l])=>`<option value="${v}" ${mode===v?"selected":""} ${v==="replica"&&!canRep?"disabled":""}>${i18n(l)}</option>`).join("")}</select></div>`;
  const note=edge
    ?`<div class="nt">${i18n("У регистратора есть встроенный архив")} (${escHtml(edge.size||"—")}). ${i18n("В режиме «Репликация» сервер возьмёт записи с регистратора. Одна настройка действует для всех его камер. Отдельный поток с каждой камеры не нужен.")}</div>`
    :`<p class="sub">${i18n("У регистратора нет встроенного архива, поэтому репликация недоступна. Камеры записывают видео на сервер потоком.")}</p>`;
  const table=`<table><tr><th>${i18n("Камера")}</th><th>${i18n("Архив")}</th><th>${i18n("Режим")}</th></tr>${
    cams.map(c=>`<tr ${onEv("click",["pick",`${c.id}`])} style="cursor:pointer"><td>${escHtml(locName(c))}</td><td>${escHtml(c.arch?locName(arch.find(a=>a.id===c.arch)||{name:"—"}):"—")}</td><td>${i18n(recordModeLabel(c.rec))}</td></tr>`).join("")
    ||`<tr><td class="empty" colspan="3">${i18n("У регистратора нет камер")}</td></tr>`}</table>`;
  return card("Запись камер регистратора",`${note}<div class="g" style="margin-top:10px">${archSel}${modeSel}</div>
    ${archChoicesNote(n)}
    <p class="sub">${i18n("Консоль применяет настройку сразу ко всем камерам регистратора. Для одной камеры можно задать другое значение в её карточке на вкладке «Архив».")}</p>`,
    `<span class="sub" style="font-weight:400">${cams.length}</span>`)+
    edgeStorageCardHtml(n)+card("Камеры регистратора",table);
}
function archChoicesForAll(nodes){return arch.filter(a=>nodes.every(n=>archChoicesFor(n).includes(a)))}
// ── Регистрация карточки (cardRegister, js/data-kinds.js) ──
cardRegister("ipsrv",{screen:"ipsrv",tabs:ipsTabs,form:ipsForm,base:ipsFormBase});
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({ipsChanEnable,ipsConnSet,ipsFacet,ipsFacetClear,ipsFacetMore,ipsInputAdd,ipsInputDrop,ipsInputReset,ipsIoAll,
  ipsIoPoll,ipsRgEdit,ipsRowSw,ipsSendKey,ipsSendToggle,setNvrArch,setNvrRec});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {i18n,IPSUB,locName,lu,onEv,onReg,searchMatchCache,sel,tab,treeMatchCache,treeSel} from "../js/boot.js";
import {cardRegister,devFld,handOf,kindCan,kindProps,KINDS,nodeKind,NORM_RU,propLabel,
  typeIn} from "../js/data-kinds.js";
import {hwFull,nodeFieldOff,pfa,xpropsEnsure,xpropsVals} from "../js/schema-forms.js";
import {arch,bindArchServer,folderPathName,foldersOfDevice,isRecording,pinCamServer} from "../js/system-model.js";
import {find,hwIdxDrop,ipsrvCameraVideoChannel,walk} from "../js/automation-server.js";
import {cardClone,cardDraft,cardEnsureBase,cardFldVal} from "../js/drafts.js";
import {devErr,devErrText,enabledToggleHtml,toggleNodeEnabled} from "../js/net-poll.js";
import {escHtml,setD,toast} from "../js/nav-toasts.js";
import {fldRo,treeLayout,treeLoad} from "../js/tree.js";
import {bdg,card} from "../js/export-template.js";
import {gear} from "../js/card-tabs.js";
import {plural} from "../js/pager.js";
import {childListCard,listQ,listSearchHtml} from "../js/tables.js";
import {camConnVal,cardNoAddr,csChanged,csDl,csEditBtns,csEditOn,csGeoHtml,csHead,csIdentDrvFields,csIdentDrvRows,
  csTabWrap,csWrap,deviceFoldersCardHtml,drvChanged,drvSchema,drvSecsHtml,drvVal,fldLbl,ipsLim,ipsModeSet,ipsPtz,
  ipsReplaceErr,ipsSendOn,ipsSrvErr} from "../js/devices.js";
import {facetHit,facetRowsHtml} from "../js/detectors.js";
import {camStreams} from "../js/video.js";
import {formBase} from "../js/server-props.js";
import {ruleUsesFor} from "../js/rules.js";
import {recModes} from "../js/found-filter.js";
import {archChoicesFor,archChoicesNote,camRecModeSet,camReplicaSync,edgeStorage,edgeStorageCardHtml,ipsrvCameras,
  recordModeLabel} from "../js/storage.js";
import {catalogModels,deviceIdentifierValue,devPassToggleBtn,isRtspVendor} from "../js/device-add.js";
import {comboModelHtml,comboVendorHtml} from "../js/combo.js";
import {paint} from "../js/paint.js";
import {busyIds,busyRefuse,tsChk,tsHead,tsOn} from "../js/shell.js";
import {bulkScopeFlip,bulkScopeSnap} from "../js/bulk-ops.js";
import {cpVal,devParamDef,devParamErr,devParamRange} from "../js/queue.js";
export {archChoicesForAll,IPS_DIMS,IPS_IO_KEY,ipsAddrText,ipsChanEnable,ipsChanEnsure,ipsChanHtml,ipsChanLast,
  ipsConnSet,ipsEvsHtml,ipsEvsOn,ipsF,ipsFacet,ipsFacetClear,ipsFacetMore,ipsFOf,ipsForm,ipsFormBase,ipsGenHtml,
  ipsInputAdd,ipsInputDrop,ipsInputReset,ipsInputsAllowed,ipsInputsHtml,ipsIoAll,ipsIoCount,ipsIoHtml,ipsIoPoll,
  ipsIoProp,ipsIoProps,ipsKids,ipsLoading,ipsModeLine,ipsModelNameRow,ipsMore,ipsNewSeq,ipsRgDims,ipsRgEdit,ipsRgErr,
  ipsRgList,ipsRgPair,ipsRgRaw,ipsRgSeen,ipsRowSw,ipsSendKey,ipsSendToggle,ipsSmHas,ipsTabs,mixedOf,nvrCanReplicate,
  nvrRecCardHtml,setNvrArch,setNvrRec};
