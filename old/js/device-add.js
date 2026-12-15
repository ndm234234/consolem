// ── Запись по расписанию и «Отправлять настройки устройству» при добавлении (F14) ──
// Режим «По расписанию» — в найденных, в форме «По адресу», в строке плана и в групповой правке; рядом — расписание из списка
// расписаний домена (recSchedules). Без расписания строка плана не применится. Нового расписания мастер не создаёт:
// окно расписания поверх окна мастера — четвёртый вид окна. Признак streamsMode — свойство строки; по умолчанию выключен ("device")
function schOk(id){return!!id&&recSchedules().some(s=>s.id===id)}
function recKey(r){return r.arch&&["always","motion","sched"].includes(r.record)?r.record:"none"}
// Режим записи и расписание — в узел; без расписания узел несёт только режим
function recApply(node,r){
  node.rec=recKey(r);
  if(node.rec==="sched"&&schOk(r.recordScheduleId))node.recordScheduleId=r.recordScheduleId;
}
// «Отправлять настройки устройству» уходит в запрос только включённым; у RTSP и ACFA признака нет
function streamsApply(node,r){if(r.streamsMode==="console"&&!planIsRtsp(r)&&!handOf(r,"acfa"))node.streamsMode="console"}
function planStreamsDefault(source,r){return source!=="csv"&&wizd?.streamsMode==="console"&&!planIsRtsp(r)&&!handOf(r,"acfa")?"console":"device"}
function recSchedFieldHtml(val,on,o={}){
  const list=recSchedules();
  if(!list.length)return`<p class="sub rec-sched-none">${i18n("Создать расписание в разделе «Расписания».")}</p>`;
  const cur=schOk(val)?val:"";
  const cls=o.cls??"dev-inline-select";
  return`<select${cls?` class="${cls}"`:""}${o.pf?` data-pf="${o.pf}"`:""}${o.aria?` aria-label="${escHtml(o.aria)}"`:""} data-tip="${escHtml(schById(cur)?.name||"")}" ${o.lock?"disabled":""} ${o.stop?onEv("click",onEv.stop):""} ${onEv("change",[...on,onEv.value])}>${cur?"":`<option value="" selected disabled>${i18n("Выбрать расписание…")}</option>`}${list.map(s=>`<option value="${escHtml(s.id)}" ${s.id===cur?"selected":""}>${escHtml(s.name)}</option>`).join("")}</select>${o.hint===false?"":`<p class="sub">${i18n("Камера пишет в часы расписания.")}</p>`}`;
}
function streamsSwHtml(on,toggle,o={}){
  const t=i18n("Отправлять настройки устройству");
  return`<span class="cs-send" ${onEv("click",toggle)}><span class="sw ${on?"on":""}${o.lock?" dis":""}" role="switch" tabindex="0"${o.key?` data-send-key="${escHtml(o.key)}"`:""} aria-checked="${on}" aria-label="${escHtml(o.aria||t)}" ${onEv("keydown",["devSendKey",onEv.event,...toggle])}></span><b>${t}</b></span>`;
}
function streamsHintHtml(on){return`<p class="sub dev-send-hint">${i18n(on?"Включено: консоль передаёт камере свои настройки. Если кто-то изменит настройки в веб-интерфейсе камеры, консоль заменит их своими.":"Выключено: консоль показывает настройки камеры и не меняет их.")}</p>`}
function devSendKey(e,fn,...args){if(e.key===" "||e.key==="Enter"){e.preventDefault();onFn(fn)(...args)}}
// Профиль найденных: «Как на устройстве» или «По умолчанию» (в Axxon One — UseConfigByWeb). «С другой камеры» найденным не нужен.
// Строка плана запоминает профиль (row.devMode), planNode берёт его из строки
function devFoundMode(){return wizd.foundMode==="default"?"default":"current"}
function setFoundMode(v){wizd.foundMode=v==="default"?"default":"current";renderDeviceWizard()}
function deviceFoundProfileHtml(){
  const modes=deviceAddModes().filter(m=>m.id!=="template"),cur=devFoundMode();
  const tip=`<p>${i18n("Это не поля в таблице ниже (IP, логин, архив). Это профиль при добавлении: настройки потоков и блока «Прочее».")}</p>${modes.map(m=>`<p><b>${escHtml(i18n(m.label))}.</b> ${escHtml(i18n(m.hint))}</p>`).join("")}`;
  return`<div class="dev-footer-params"><div class="dev-mode-field"><span class="dev-mode-label">${i18n("Профиль при добавлении")}:</span><span class="dev-mode-help"><button type="button" class="dev-mode-help-btn" aria-label="${escHtml(i18n("Пояснение профиля при добавлении"))}">?</button><span class="dev-mode-tip" role="tooltip">${tip}</span></span><select class="dev-inline-select" aria-label="${escHtml(i18n("Профиль при добавлении"))}" ${onEv("change",["setFoundMode",onEv.value])}>${modes.map(m=>`<option value="${m.id}" ${m.id===cur?"selected":""}>${escHtml(i18n(m.label))}</option>`).join("")}</select></div></div>`;
}
function planHasProfile(row){return(row.r.type||"camera")==="camera"&&planIsCam(row)&&planRowChannels(row)<2&&!inputsOf(row.r)}
function planSetMode(pid,v){
  const row=planByPid(pid);if(!row||addPlan.applying)return;
  row.devMode=v;planTouch();planRender();
}
// Перерисовка заменяет переключатель: фокус клавиатуры возвращается на новый
function devSendFocused(){return!!document.activeElement?.closest?.(".cs-send")}
function devSendRefocus(key,was){if(was)document.querySelector(`[data-send-key="${CSS.escape(key)}"]`)?.focus()}
function wizSendToggle(){const f=devSendFocused();wizd.streamsMode=wizd.streamsMode==="console"?"device":"console";renderDeviceWizard();devSendRefocus("wiz",f)}
function planSendToggle(pid){
  const row=planByPid(pid);if(!row||addPlan.applying)return;
  const f=devSendFocused();
  planSetField(row,"streamsMode",row.r.streamsMode==="console"?"device":"console");planRender();devSendRefocus(`p${pid}`,f);
}
function planHasStreams(row){return!planIsRtsp(row.r)&&!handOf(row.r,"acfa")&&(row.source!=="csv"||planIsCam(row))}
function devSelectedCount(){return selectableDeviceResults().filter(r=>wizd.devSelected.has(r.id)).length}
function foundRecordOptions(r){
  return `<option value="none" ${(!r.record||r.record==="none")?"selected":""}>Нет</option><option value="always" ${r.record==="always"?"selected":""}>Всегда</option><option value="motion" ${r.record==="motion"?"selected":""}>По движению</option><option value="sched" ${r.record==="sched"?"selected":""}>По расписанию</option>`;
}
// cls: в форме «По адресу» — "" (обычное поле со стрелкой и высотой соседей), в карточках — малое поле
function devDisabledFieldHtml(label,cls="dev-inline-select"){
  return `<label>${label}</label><select${cls?` class="${cls}"`:""} disabled tabindex="-1" ${onEv("click",onEv.stop)}><option>—</option></select>`;
}
function foundRecordFieldHtml(r,lock){
  if(!hasLinkedArchive(r.arch))return devDisabledFieldHtml("Режим записи");
  if(lock)return `<label>Режим записи</label><select class="dev-inline-select" disabled tabindex="-1" ${onEv("click",onEv.stop)}><option>${escHtml(recordModeLabel(r.record))}</option></select>`;
  return `<label>Режим записи</label><select class="dev-inline-select" ${onEv("click",onEv.stop)} ${onEv("change",["updateFoundDevice",`${r.id}`,"record",onEv.value])}>${foundRecordOptions(r)}</select>`;
}
function devPassIconSvg(visible){
  if(visible)return lu("eye-off",16);
  return lu("eye",16);
}
function devPassToggleBtn(disabled){
  return `<button type="button" class="dev-pass-toggle" data-tip="Показать пароль" aria-pressed="false" ${disabled?"disabled":""} ${onEv("click",["toggleDevPassVisibility",onEv.event])}>${devPassIconSvg(false)}</button>`;
}
function devPassFieldHtml(value,lock,oninputAttr,label,pf){
  return `<div class="dev-pass-wrap"><input class="dev-inline-input dev-pass-input" type="password" value="${escHtml(value||"")}" placeholder="****" ${label?`aria-label="${escHtml(label)}"`:""} ${pf?`data-pf="${pf}"`:""} ${lock?"disabled":""} ${onEv("click",onEv.stop)} ${onEv("input",oninputAttr)}>${devPassToggleBtn(lock)}</div>`;
}
function toggleDevPassVisibility(e){
  e.stopPropagation();
  const btn=e.currentTarget,inp=btn.parentElement?.querySelector(".dev-pass-input");
  if(!inp)return;
  const show=inp.type==="password";
  inp.type=show?"text":"password";
  btn.dataset.tip=show?"Скрыть пароль":"Показать пароль";
  btn.setAttribute("aria-pressed",show?"true":"false");
  btn.classList.toggle("on",show);
  btn.innerHTML=devPassIconSvg(show);
}
// Камера подключается по адресу RTSP или по адресу с производителем и моделью
function csvRowHasImportRequired(row){
  return!!String(row.rtspUrl||"").trim()||(!!String(row.vendor||"").trim()&&!!String(row.model||"").trim()&&(!!String(row.ip||"").trim()||modelNoAddr({vendor:vendorKnownName(row.vendor)||row.vendor,model:row.model})));   // Пробел A36: у виртуальной камеры адреса нет
}
function inferCsvDeviceKind(row){
  const model=String(row.model||""),vendor=String(row.vendor||"");
  const chN=isRtspVendor(vendor)?rtspModelChannels(model):0;
  if(chN>1)return{type:"ipsrv",subtype:"nvr",channels:chN};
  if(/\bNVR\b|\bDVR\b|\bXVR\b/i.test(model))return{type:"ipsrv",subtype:"nvr"};
  if(/^MOXA$/i.test(vendor.trim())||/\bE1214\b/i.test(model))return{type:"ipsrv",subtype:"io"};
  if(/\bSIP\b/i.test(vendor)||/\bSIP\b/i.test(model))return{type:"ipsrv",subtype:"sip"};
  if(/\bE1210\b|\bмикрофон/i.test(model))return{type:"ipsrv",subtype:"mic"};
  return{type:"camera",subtype:null};
}
function cloneIpsrvChildDevices(source,parentId,shortPrefix){
  return(source||[]).filter(d=>canAdd(d.type)).map((d,i)=>{
    const id=parentId+"c"+i+Math.floor(Math.random()*1000);
    if(d.type==="camera"){
      const short=shortPrefix?(shortPrefix+(String(shortPrefix).endsWith(".")?"":".")+(d.short?.split(".").pop()||i+1)):d.short??"";
      const vch=d.vch!=null?d.vch:undefined;
      return{id,type:"camera",name:d.name,short,...(vch!=null?{vch}:{}),online:true,arch:d.arch||arch[0]?.id,rec:d.rec||"motion",devices:[],lat:d.lat,lon:d.lon,azimuth:d.azimuth};
    }
    if(handOf(d,"channel")){
      return{id,type:"channel",name:d.name,short:d.short??"",ch:d.ch??i,online:true,devices:cloneIpsrvChildDevices(d.devices,id,shortPrefix)};
    }
    return{id,type:d.type,name:d.name,short:d.short??"",online:d.online!==false,devices:[]};
  });
}
function autopopulateIpsrvChildren(node){
  if(node.subtype!=="nvr")return;
  const tpl=configuredDevices().find(d=>handOf(d,"ipsrv")&&d.subtype==="nvr"&&(d.devices||[]).length);
  const prefix=node.short!=null&&node.short!==""?String(node.short):String(node.identifier||"");
  node.devices=cloneIpsrvChildDevices(tpl?.devices||[
    {type:"camera",name:"Канал 1",short:"1",rec:"motion"},
    {type:"camera",name:"Канал 2",short:"2",rec:"motion"},
  ],node.id,prefix);
}
function deviceIpsrvNodeFromCsvRow(r,server){
  const kind=inferCsvDeviceKind(r);
  const id="obj"+Date.now()+Math.floor(Math.random()*1000);
  const autoName=isDefaultDeviceName(r.name)?(r.model||"IP-сервер"):r.name;
  const identifier=isAutoIdentifier(r.identifier)?"":String(r.identifier).trim();
  const node={id,type:"ipsrv",subtype:kind.subtype||"nvr",name:autoName,identifier,short:r.short??"",ip:r.ip,port:+r.port||80,vendor:r.vendor||"",model:r.model||"",online:true,user:r.user&&r.user!=="Авто"?r.user:"",pass:r.pass||"",devices:[],configMode:"current"};
  geoApply(node,r);
  return node;
}
function isAutoIdentifier(value){
  const id=String(value??"").trim();
  return !id||id==="Авто";
}
function deviceIdentifierValue(n){
  if(!n)return"";
  if(handCam(n)){
    const ips=ipsrvOwnerNode(n);
    if(ips){
      const base=ipsrvBaseIdentifier(ips),ch=ipsrvCameraVideoChannel(n,ips);
      if(base&&ch)return`${base}/${ch}`;
    }
  }
  if(n.identifier!=null&&n.identifier!==""&&n.identifier!=="Авто")return String(n.identifier);
  if(n.short!=null&&/^\d+$/.test(String(n.short)))return String(n.short);
  return"";
}
function deviceIdentifierPreview(r){
  if(r.added&&r.addedId){const n=cam(r.addedId);return deviceIdentifierValue(n)||"—"}
  if(!isAutoIdentifier(r.identifier))return r.identifier;
  return "";
}
function identifierTaken(server,value,excludeNodeId){
  const id=String(value||"").trim();
  if(!id||!server)return false;
  let taken=false;
  walk(n=>{
    if(!typeIn(n,["camera","ipsrv","eventsrc","acfa"])||n.id===excludeNodeId)return;
    if(deviceIdentifierValue(n)===id)taken=true;
  },server.devices||[],server);
  return taken;
}
// ── ID и имя добавляемого устройства ──
// ID устройства — до 50 знаков: цифры, латинские буквы и «_» (Axxon One: IdNameView.idValue_KeyPress).
// Поле не принимает другие знаки, а занятый ID подсвечивает у самого поля, не тостом
const DEV_ID_MAX=50;
const DEV_ID_RULE="ID может содержать до 50 знаков: цифры, латинские буквы и «_».";
function devIdClean(v){return String(v??"").replace(/[^A-Za-z0-9_]/g,"").slice(0,DEV_ID_MAX)}
// Чистит значение в самом поле и сохраняет место курсора. Возвращает {value, cut}: cut — консоль убрала знаки
function devIdFilter(el){
  const raw=el.value,clean=devIdClean(raw);
  if(clean===raw)return{value:clean,cut:false};
  const pos=el.selectionStart??raw.length,before=devIdClean(raw.slice(0,pos)).length;
  el.value=clean;try{el.setSelectionRange(before,before)}catch(e){}
  return{value:clean,cut:true};
}
// Текст под полем: занятый ID — ошибка, убранные знаки — правило
function devIdNoteText(taken,cut){
  if(taken)return{err:true,text:`${i18n("ID")} «${taken}» ${i18n("уже используется. Ввести другой ID или очистить поле: консоль назначит ID сама.")}`};
  if(cut)return{err:false,text:i18n(DEV_ID_RULE)+" "+i18n("Консоль не принимает другие знаки.")};
  return{err:false,text:""};
}
function devIdMark(el,note){
  if(!el)return;
  el.classList.toggle("dev-id-bad",!!note.err);
  el.setAttribute("aria-invalid",note.err?"true":"false");
  const box=el.closest(".dev-field")||el.parentElement;
  const lb=box&&box.querySelector("label");if(lb)lb.classList.toggle("dev-id-bad-lb",!!note.err);
  let p=box&&box.querySelector(".dev-id-note");
  if(!p&&box){p=document.createElement("p");p.className="dev-id-note";p.setAttribute("aria-live","polite");box.appendChild(p)}
  if(p){p.textContent=note.text;p.classList.toggle("err",!!note.err)}
}
function devIdAttrs(title){return`maxlength="${DEV_ID_MAX}" spellcheck="false" autocomplete="off" data-tip="${escHtml(title||i18n(DEV_ID_RULE))}"`}
// Форма «По адресу»
function manualIdTaken(){
  const m=wizd.manual,s=deviceTarget(),id=isAutoIdentifier(m.identifier)?"":String(m.identifier).trim();
  return id&&s&&identifierTaken(s,id)?id:"";
}
function manualIdInput(el){
  const f=devIdFilter(el);
  wizd.manual.identifier=f.value;
  devIdMark(el,devIdNoteText(manualIdTaken(),f.cut));
}
// Строка найденного устройства
function foundIdTaken(r){
  const id=isAutoIdentifier(r.identifier)?"":String(r.identifier||"").trim(),s=deviceTarget();
  if(!id)return"";
  if(s&&identifierTaken(s,id))return id;
  // Тот же ID у другой отмеченной строки — тоже повтор: консоль не добавит обе
  return wizd.devResults.some(x=>x!==r&&!x.added&&!isAutoIdentifier(x.identifier)&&String(x.identifier||"").trim()===id)?id:"";
}
function foundIdInput(id,el){
  const r=wizd.devResults.find(x=>x.id===id);if(!r)return;
  const f=devIdFilter(el);
  r.identifier=f.value;
  devIdMark(el,devIdNoteText(foundIdTaken(r),f.cut));
}
// Строка плана: повтор ID план и так называет в списке причин, поле подсвечено рядом
function planIdBad(row){
  const r=row.r,id=isAutoIdentifier(r.identifier)?"":String(r.identifier||"").trim();
  if(!id)return"";
  if(addPlan.rows.some(x=>x!==row&&!isAutoIdentifier(x.r.identifier)&&String(x.r.identifier).trim()===id))return id;
  return planIdTaken(id)?id:"";
}
function planIdInput(pid,el){
  const f=devIdFilter(el);
  planEdit(pid,"identifier",f.value);
  const row=planByPid(pid);if(!row)return;
  devIdMark(el,planIdBad(row)?{err:true,text:""}:devIdNoteText("",f.cut));
  // Повтор ID в плане касается и другой строки: её поле подсвечено или снято тоже
  for(const x of addPlan.rows){
    if(x===row)continue;
    const o=document.querySelector(`.plan-row[data-pid="${x.pid}"] [data-pf="identifier"]`);
    if(o)devIdMark(o,{err:!!planIdBad(x),text:""});
  }
}
// Источник событий: имя задаёт консоль, как в Axxon One (IdNameView.Bind: TextEventDevice — имя только для чтения)
const EVENTSRC_NAME_HINT="Консоль назначит имя источника событий сама.";
function nextDeviceIdentifier(server){
  let max=0;
  walk(n=>{
    if(typeIn(n,["camera","ipsrv","eventsrc","acfa"])){
      const v=+(deviceIdentifierValue(n)||0);
      if(v>max)max=v;
    }
  },server?.devices||[],server);
  return String(max+1);
}
function deviceNodeFromData(r,server,opts={}){
  const s=server||deviceTarget();
  const id="obj"+Date.now()+Math.floor(Math.random()*1000);
  const configMode=opts.configMode??wizd.devMode??"current";
  const template=configMode==="template"?deviceTemplates().find(x=>x.id===wizd.templateId):null;
  const autoName=isDefaultDeviceName(r.name)?foundDeviceTypeLabel(r):r.name;
  // Номер «Авто» выдаёт сервер (следующий свободный), введённый — проверяет
  const identifier=isAutoIdentifier(r.identifier)?"":String(r.identifier).trim();
  const node={id,type:r.type||"camera",name:autoName,identifier,short:r.short??"",ip:r.ip,port:+r.port||80,mac:r.mac||"",vendor:r.vendor||"",model:r.model||"",online:true,user:r.user&&r.user!=="Авто"?r.user:"",pass:r.pass||"",devices:[],configMode};
  if(node.configMode==="template"&&template){
    node.templateId=template.id;
  }
  if(node.type==="camera"&&!r.rtspUrl&&modelNoAddr(r)){node.ip=undefined;node.port=undefined}   // Пробел A36: адрес виртуальной камеры не уходит в запрос
  if(r.arch)node.arch=r.arch;
  if(r.rtspUrl)node._f={RTSP:r.rtspUrl};
  if(handOf(s,"server")&&(node.type==="camera"||handOf(node,"ipsrv")||(handOf(node,"acfa")&&acfaServerOn())))node.srvId=s.id;
  else bindArchServer(node);
  recApply(node,r);streamsApply(node,r);
  geoApply(node,r);
  if(node.rec==="motion")node.devices.push({id:id+"det",type:"det",name:"Детектор движения",kind:DET_KIND_RU.motion,online:true});
  if(opts.disabled)node.enabled=false;
  return node;
}
function goAddedDevice(id){closeWizard();openNode(id,{app:"hw",view:"cam",tab:"gen"});hwFlashLanding()}
function selectableDeviceResults(){
  return visibleDeviceResults().filter(r=>!r.added&&!r.planned&&r.status!=="bad");
}
function toggleDeviceSelected(id,checked){
  if(checked)wizd.devSelected.add(id);else wizd.devSelected.delete(id);
  if(!wizd.devSelected.size)wizd.devSelectedOnly=false;
  renderDeviceWizard();
}
function selectedDeviceResults(){
  const ids=wizd.devSelected;return wizd.devResults.filter(r=>ids.has(r.id)&&!r.added&&!r.planned&&r.status!=="bad");
}
function toggleSelectAllVisible(checked){
  if(checked)selectAllDeviceResults();else clearDeviceSelection();
}
function selectAllDeviceResults(){
  selectableDeviceResults().forEach(r=>wizd.devSelected.add(r.id));renderDeviceWizard();
}
function clearDeviceSelection(){wizd.devSelected.clear();wizd.devSelectedOnly=false;renderDeviceWizard()}
function foundDeviceTypeLabel(r){return LB[r.type]||"Камера"}
function resolveBulkName(r,templateKey){
  const type=foundDeviceTypeLabel(r),vendor=r.vendor||"",model=r.model||"",ip=r.ip||"";
  switch(templateKey){
    case"default":return type;
    case"vendor-model":return [vendor,model].filter(Boolean).join(" ").trim()||type;
    case"type-model":return [type,model].filter(Boolean).join(" ").trim()||type;
    case"type-ip":return ip?`${type} (${ip})`:type;
    case"model-ip":return model&&ip?`${model} (${ip})`:model||ip?`(${ip})`:"";
    case"type-model-ip":return [type,model].filter(Boolean).join(" ")+(ip?` (${ip})`:"");
    case"vendor-model-ip":return [vendor,model].filter(Boolean).join(" ")+(ip?` (${ip})`:"");
    default:return"";
  }
}
// ── Геопозиция: проверка широты, долготы и азимута (F25) ──
// Число с точкой или запятой; широта −90…90, долгота −180…180, азимут 0…360. Пустое поле — «не задано»: в запрос оно не идёт.
// Проверяет только консоль: пределов в контракте нет
const GEO_LIM={lat:[-90,90,"Ввести число от −90 до 90."],lon:[-180,180,"Ввести число от −180 до 180."],azimuth:[0,360,"Ввести число от 0 до 360."]};
const GEO_ROW_ERR={lat:"Широта: ввести число от −90 до 90",lon:"Долгота: ввести число от −180 до 180",azimuth:"Азимут: ввести число от 0 до 360"};
const GEO_LABEL={lat:"Широта",lon:"Долгота",azimuth:"Азимут"};
const GEO_KEYS=["lat","lon","azimuth"];
function geoStr(v){return String(v??"").trim().replace("−","-").replace(",",".")}
function geoBad(k,v){
  const s=geoStr(v);if(s==="")return false;
  if(!/^[+-]?\d+(\.\d+)?$/.test(s))return true;
  const x=+s,l=GEO_LIM[k];return x<l[0]||x>l[1];
}
function geoErr(k,v){return geoBad(k,v)?i18n(GEO_LIM[k][2]):""}
// Первая ошибка геопозиции записи (строка мастера, строка плана); пусто — всё верно
function geoRowErr(r){const k=GEO_KEYS.find(x=>geoBad(x,r[x]));return k?GEO_ROW_ERR[k]:""}
// Записывает в узел только заданное: запятая уже стала точкой, пустое поле узел не получает
function geoApply(node,r){GEO_KEYS.forEach(k=>{const v=geoStr(r[k]);if(v!=="")node[k]=v})}
// Есть ли у вида поля геопозиции: у ACFA и источника событий их нет, поле скрыто
function geoKindOk(type){return kindHasProp(type||"camera","lat")}
// Поле геопозиции в карточке найденного, в строке плана и в групповой правке; в форме «По адресу» — свои поля (manualFieldErrors)
// Рамка и текст под полем — после ухода из поля (geoBlur); верное значение снимает ошибку сразу
function geoInputHtml(k,val,on,o={}){
  const err=geoErr(k,val);
  return`<input class="dev-inline-input${err?" dev-id-bad":""}" data-geo="${k}"${o.pf?` data-pf="${o.pf}"`:""} value="${escHtml(val??"")}" placeholder="${escHtml(i18n(o.ph||"Не задано"))}" inputmode="decimal" autocomplete="off" aria-invalid="${err?"true":"false"}"${o.aria?` aria-label="${escHtml(o.aria)}"`:""} data-tip="${escHtml(i18n("Ввести градусы. Дробную часть можно отделить точкой или запятой."))}" ${o.lock?"disabled":""} ${o.stop?onEv("click",onEv.stop):""} ${onEv("input",[...on,onEv.value])} ${onEv("blur",["geoBlur",onEv.el])}><p class="dev-err" aria-live="polite">${escHtml(err)}</p>`;
}
function geoMark(el,show){
  const err=show?geoErr(el.dataset.geo,el.value):"";
  el.classList.toggle("dev-id-bad",!!err);el.setAttribute("aria-invalid",err?"true":"false");
  const p=el.parentElement?.querySelector(".dev-err");if(p)p.textContent=err;
}
function geoBlur(el){if(el&&el.isConnected)geoMark(el,true)}
onListen(import.meta.url,document,"input",e=>{const el=e.target;if(el?.dataset?.geo&&el.classList.contains("dev-id-bad")&&!geoBad(el.dataset.geo,el.value))geoMark(el,false)});
function devCardFieldHtml(r,lock,type){
  const id=lock?`<div class="dev-ro">${escHtml(deviceIdentifierPreview(r)||"—")}</div>`:`${(()=>{const t=foundIdTaken(r),nt=devIdNoteText(t,false);return`<input class="dev-inline-input${nt.err?" dev-id-bad":""}" data-found-id="${escHtml(r.id)}" aria-invalid="${nt.err?"true":"false"}" value="${escHtml(r.identifier||"")}" placeholder="Авто" ${devIdAttrs()} ${onEv("click",onEv.stop)} ${onEv("input",["foundIdInput",`${r.id}`,onEv.el])}><p class="dev-id-note${nt.err?" err":""}" aria-live="polite">${escHtml(nt.text)}</p>`})()}`;
  switch(type){
    case"name":return `<label>Название</label><input class="dev-inline-input" value="${escHtml(isDefaultDeviceName(r.name)?"":(r.name||""))}" placeholder="По умолчанию" ${lock?"disabled":""} ${onEv("click",onEv.stop)} ${onEv("input",["updateFoundDevice",`${r.id}`,"name",onEv.value])}>`;
    case"group":return `<label>Папка</label>${comboGroupHtml(r.group,["updateFoundDevice",`${r.id}`,"group"],{lock})}`;
    case"arch":{
      const fixed=lanArchFixed();
      if(fixed)return `<label>Привязать к архиву</label><div class="dev-ro">${escHtml(locName(fixed))}</div>`;
      return `<label>Привязать к архиву</label>${comboArchHtml(r.arch,["updateFoundDevice",`${r.id}`,"arch"],{lock})}`;
    }
    case"record":return foundRecordFieldHtml(r,lock);
    case"id":return `<label class="${!lock&&foundIdTaken(r)?"dev-id-bad-lb":""}">ID</label>${id}`;
    case"lat":case"lon":case"azimuth":return `<label>${i18n(GEO_LABEL[type])}</label>${geoInputHtml(type,r[type],["updateFoundDevice",`${r.id}`,type],{lock,stop:true})}`;
    default:return"";
  }
}
function recShowsSched(r){return hasLinkedArchive(r.arch)&&r.record==="sched"}
function deviceResultCard(r){
  const conflict=addressDeviceDuplicate(r),lock=r.added||r.planned||r.status==="bad";
  const mode=deviceViewMode();
  const ipHtml=`<a class="dev-web" href="http://${r.ip}:${r.port}" target="_blank" ${onEv("click",onEv.stop)}>${escHtml(r.ip)}</a>`;
  const net=`<div class="dev-net-group dev-gc1r1"><div class="dev-field dev-net-ip"><label>IP-адрес</label><div class="dev-ro">${ipHtml}</div></div><div class="dev-field dev-net-port"><label>Порт</label><div class="dev-ro">${r.port||80}</div></div></div>`;
  const user=`<div class="dev-field dev-gc${mode==="compact"?"4":"3"}r1"><label>Имя пользователя</label><input class="dev-inline-input" value="${escHtml(r.user||"")}" placeholder="Авто" ${lock?"disabled":""} ${onEv("click",onEv.stop)} ${onEv("input",["updateFoundDevice",`${r.id}`,"user",onEv.value])}></div>`;
  const pass=`<div class="dev-field dev-gc${mode==="compact"?"5":"3"}r${mode==="compact"?"1":"2"}"><label>Пароль</label>${devPassFieldHtml(r.pass||"",lock,`updateFoundDevice('${r.id}','pass',this.value)`)}</div>`;
  const parts=[net];
  let rows=1;
  if(mode==="compact"){
    parts.push(`<div class="dev-field dev-gc2r1"><label>Производитель</label>${foundVendorField(r)}</div>`);
    parts.push(`<div class="dev-field dev-gc3r1"><label>Модель</label>${foundModelField(r)}</div>`);
    parts.push(user,pass);
  }else{
    rows=mode==="extended"?3:2;
    parts.push(`<div class="dev-field dev-net-mac dev-gc1r2"><label>MAC-адрес</label><div class="dev-ro">${escHtml(r.mac||"—")}</div></div>`);
    parts.push(`<div class="dev-field dev-gc2r1"><label>Производитель</label>${foundVendorField(r)}</div>`);
    parts.push(`<div class="dev-field dev-gc2r2"><label>Модель</label>${foundModelField(r)}</div>`);
    parts.push(user,pass);
    parts.push(`<div class="dev-field dev-gc4r1">${devCardFieldHtml(r,lock,"name")}</div>`);
    parts.push(`<div class="dev-field dev-gc4r2">${devCardFieldHtml(r,lock,"group")}</div>`);
    parts.push(`<div class="dev-field dev-gc5r1">${devCardFieldHtml(r,lock,"arch")}</div>`);
    parts.push(`<div class="dev-field dev-gc5r2">${devCardFieldHtml(r,lock,"record")}</div>`);
    // Столбец «Расписания» шириной 0, пока режим не «По расписанию»: выбор режима плавно открывает столбец (devSchedFlip)
    parts.push(recShowsSched(r)?`<div class="dev-field dev-gc6r2 dev-slot${wizd.appear===`sched:${r.id}`?" dev-appear":""}"><label>${i18n("Расписание")}</label>${recSchedFieldHtml(r.recordScheduleId,["updateFoundDevice",`${r.id}`,"recordScheduleId"],{lock,stop:true,hint:false})}</div>`:`<div class="dev-field dev-gc6r2 dev-slot off" aria-hidden="true"></div>`);
    if(mode==="extended"){
      parts.push(`<div class="dev-field dev-gc2r3">${devCardFieldHtml(r,lock,"id")}</div>`);
      if(geoKindOk(r.type)){
        parts.push(`<div class="dev-field dev-geo dev-gc3r3">${devCardFieldHtml(r,lock,"lat")}</div>`);
        parts.push(`<div class="dev-field dev-geo dev-gc4r3">${devCardFieldHtml(r,lock,"lon")}</div>`);
        parts.push(`<div class="dev-field dev-geo dev-gc5r3">${devCardFieldHtml(r,lock,"azimuth")}</div>`);
      }
    }
  }
  // Смена режима записи: карточку рисуют в прежнем состоянии столбца, devSchedFlip меняет его плавно
  const flip=mode!=="compact"&&wizd.schedFlip===r.id,sched=mode!=="compact"&&recShowsSched(r)!==flip;
  const rowCls=(rows===1?"dev-card-1row":rows===2?"dev-card-2row":"dev-card-3row")+(sched?" dev-card-sched":"");
  const conflictHtml=conflict?`<div class="dev-conflict" style="grid-column:1/-1;grid-row:${rows+1}">Другое устройство уже использует этот IP-адрес и порт, но у него другой MAC-адрес.</div>`:"";
  return `<div class="dev-card-wrap"><div class="dev-card ${rowCls}"${flip?" data-sched-flip":""}>${parts.join("")}${conflictHtml}</div></div>`;
}
function deviceFocusIconSvg(){
  return lu("crosshair",16);
}
// Групповая правка — в шаге «План»: там все строки, из сети, по адресу и из файла (из прототипа 87)
function deviceHeadActionsHtml(selectedCount,showViewBtn){return showViewBtn?deviceFieldsBtnHtml():""}
function deviceFieldsBtnHtml(){
  const open=!!wizd.devFieldsPop,mode=deviceViewMode();
  const items=DEV_VIEW_MODES.map(([k,label,hint])=>`<label class="dev-view-opt"><input type="radio" name="devViewMode" value="${k}" ${mode===k?"checked":""} ${onEv("change",["setDeviceViewMode",`${k}`])}><span><b>${label}</b><small>${hint}</small></span></label>`).join("");
  const cur=DEV_VIEW_MODES.find(([k])=>k===mode);
  return `<div class="dev-fields-wrap" id="devFieldsWrap">
    <button type="button" class="ch-act dev-view-act ${open?"on":""}" data-tip="Вид списка устройств" ${onEv("click",["toggleDeviceFieldsPop",onEv.event])}>${cur?cur[1]:"Вид"}${CHEV_BTN}</button>
    <div class="dev-filt-pop dev-fields-pop ${open?"open":""}" ${onEv("click",onEv.stop)}>
      <div class="dev-fields-list">${items}</div>
    </div>
  </div>`;
}
function deviceFilterFieldHtml(selectedCount){
  const open=!!wizd.devFiltPop,hot=devFilterHot(),q=wizd.devFilter||"";
  const focusOn=deviceSelectedOnlyActive();
  const focusHidden=!selectedCount;
  const focusBtn=`<span class="sq-focus-wrap ${focusHidden?"is-reserved":""}"><button type="button" class="sq-focus ${focusOn?"on":""}" data-tip="${focusOn?"Показать все найденные":`Показать только выбранные (${selectedCount||0})`}" aria-pressed="${focusOn?"true":"false"}" aria-label="${focusOn?"Показать все найденные":`Показать только выбранные (${selectedCount||0})`}" ${onEv("click",["toggleDeviceSelectedOnly"])} ${focusHidden?"disabled tabindex=\"-1\"":""}>${deviceFocusIconSvg()}</button></span>`;
  return `<div class="dev-sq-wrap" id="devFiltWrap">
    <div class="sq">
      <span class="sq-lead" aria-hidden="true">${lu("search")}</span>
      <input id="devFilter" value="${escHtml(q)}" placeholder="Поиск в найденном" data-tip="${escHtml(i18n("Ввести слова через пробел. Консоль ищет каждое слово в IP-адресе, производителе, модели, названии и MAC-адресе."))}" ${onEv("input",["setDeviceFilter",onEv.value])} autocomplete="off">
      <button type="button" class="sq-clear ${q.trim()?"":"hide"}" data-tip="Очистить" ${onEv("click",["setDeviceFilter",""])}>${lu("x")}</button>
      ${focusBtn}
      <span class="sq-focus-wrap sq-filt-wrap"><button type="button" class="sq-focus ${open?"on":""} ${hot?"hot":""}" id="devFiltBtn" data-tip="${i18n(hot?"Фильтр списка применён":"Фильтр списка")}" aria-label="${i18n(hot?"Фильтр списка применён":"Фильтр списка")}" aria-pressed="${open?"true":"false"}" ${onEv("click",["toggleDeviceFiltPop",onEv.event])}>${lu("funnel")}</button></span>
    </div>
  </div>`;
}
function deviceSearchRefreshBtn(searching){
  return searching
    ?`<button type="button" class="ch-act" data-tip="Остановить поиск" ${onEv("click",["abortDeviceSearch"])}>${lu("square")}Остановить</button>`
    :`<button type="button" class="ch-act" data-tip="Обновить список" ${onEv("click",["refreshDeviceSearch"])}>${lu("refresh-cw")}Обновить</button>`;
}
function deviceListStatusHtml(searching){
  const progress=wizd.devSearchProgress||0,n=discoveredDeviceCount();
  if(wizd.devState==="error")return `<div class="dev-search-end err" role="alert">${lu("triangle-alert")}<span>${i18n("Консоль не смогла запустить поиск.")} ${escHtml(devErrSentence(wizd.devErr))}</span><button type="button" class="btn s" ${onEv("click",["refreshDeviceSearch"])}>${lu("refresh-cw")}${i18n("Искать снова")}</button></div>`;
  if(!searching){
    if(wizd.devEndState!=="done"&&wizd.devEndState!=="stopped")return "";
    const at=devClock(wizd.devFinishedAt);
    const what=wizd.devEndState==="done"?(at?"Консоль закончила поиск в":"Консоль закончила поиск"):(at?"Консоль остановила поиск в":"Консоль остановила поиск");
    return `<div class="dev-search-end ${wizd.devEndState}" aria-live="polite">${lu(wizd.devEndState==="done"?"circle-check":"square")}<span>${i18n(what)}${at?` ${at}`:""}. ${i18n("Устройств в списке:")} ${n}.</span></div>`;
  }
  const eta=devSearchEta();
  return `<div class="dev-search-progress" aria-live="polite"><div class="dev-search-progress-meta">${i18n("Поиск…")} ${progress}% · ${i18n("Найдено:")} ${n}${eta?` · ${i18n("Консоль закончит поиск около")} ${eta}`:""}</div><div class="dev-search-bar" role="progressbar" aria-valuenow="${progress}" aria-valuemin="0" aria-valuemax="100"><div class="dev-search-bar-fill" style="width:${progress}%"></div></div></div>`;
}
function discoveredDeviceCount(){
  return (wizd.devResults||[]).length;
}
function deviceSearchHtml(){
  const visibleRows=visibleDeviceResults(),rows=listDeviceResults(),searching=wizd.devState==="searching";
  const foundTotal=discoveredDeviceCount();
  const available=visibleRows.filter(r=>!r.added&&!r.planned&&r.status!=="bad").length;
  const selectable=selectableDeviceResults();
  const selectedCount=selectable.filter(r=>wizd.devSelected.has(r.id)).length;
  const selectedOnly=deviceSelectedOnlyActive();
  const allSelected=selectable.length>0&&selectedCount===selectable.length;
  const progress=wizd.devSearchProgress||0;
  const statusHtml=deviceListStatusHtml(searching);
  const resultsHtml=rows.length?rows.map(r=>{
    const action=devRowActions(r);
    return `<div class="dev-result ${r.added?"added":""}${r.planned?" planned":""}"><div class="dev-result-main">
      <input type="checkbox" aria-label="Выбрать ${escHtml(r.ip)}" ${wizd.devSelected.has(r.id)?"checked":""} ${r.added||r.planned||r.status==="bad"?"disabled":""} ${r.planned?`data-tip="Уже в плане"`:""} ${onEv("click",onEv.stop)} ${onEv("change",["toggleDeviceSelected",`${r.id}`,onEv.checked])}>
      <span class="dev-dot ${r.status}" data-tip="${DEVICE_STATUS_LABELS[r.status]}"></span>
      ${deviceResultCard(r)}
      <div class="dev-actions">${action}</div>
    </div></div>`;
  }).join("")+(searching?`<div class="dev-searching-note"><span class="dev-spin" aria-hidden="true"></span> Поиск продолжается… ${progress}%</div>`:""):searching?`<div class="dev-empty dev-empty-search"><span class="dev-spin" aria-hidden="true"></span>Ожидание первых результатов… ${progress}%</div>`:wizd.devState==="error"?`<div class="dev-empty">${i18n("Консоль не выполнила поиск.")}</div>`:wizd.devState==="idle"?`<div class="dev-empty">Запуск поиска устройств…</div>`:foundTotal?`<div class="dev-empty">Нет устройств, которые подходят под выбранные фильтры.</div>`:`<div class="dev-empty">Консоль не нашла устройства в сети.</div>`;
  // Одна строка управления вместо трёх: выбор, поиск по списку, обновление и
  // действие над выбранным — всё там же, где на него смотрят.
  return `<div class="dev-search-head">
  ${deviceArchiveWarning()}
  <div class="dev-toolbar">
    ${deviceSearchWhereHtml()}
    <div class="dev-toolbar-row">
      <input type="checkbox" id="devSelectAll" aria-label="Выбрать все найденные устройства" ${allSelected?"checked":""} ${available&&!selectedOnly?"":"disabled"} data-tip="${selectedOnly?"Чтобы изменить выбор, снять «Показать только выбранные»":""}" ${onEv("change",["toggleSelectAllVisible",onEv.checked])}>
      <span class="dev-list-head-spacer" aria-hidden="true"></span>
      ${deviceFilterFieldHtml(selectedCount)}
      <div class="dev-toolbar-actions">${deviceSearchRefreshBtn(searching)}${deviceHeadActionsHtml(selectedCount,!!(rows.length||foundTotal))}</div>
    </div>
    ${statusHtml}
  </div>
  </div>
  <div class="dev-list-area">${wizd.devFiltPop?`<aside class="dev-filt-side${wizd.appear==="filt"?" dfs-in":""}${wizd.devFiltClosing?" dfs-out":""}" id="devFiltSide" aria-label="${escHtml(i18n("Фильтр списка"))}">${devFilterBlockHtml()}</aside>`:""}<div class="dev-results-scroll"><div class="dev-results">${resultsHtml}</div></div></div>`;
}
// ── Каталог по виду и ветка модели (F21, A2, A3, A4, F16, F17, F20, F26) ──
// Производители и модели берутся из описания вида строки: «IP-устройство» — camera, «с хранилищем» — ipsrv, источник событий — eventsrc,
// ACFA — acfa. Поля модели лежат в части allOf схемы вида: if {vendor, model} then {properties}. Консоль решает ветку тем же drvSolve,
// что и карточка объекта: подпись, пример и подсказку адреса, умолчание порта, скрытые поля (x-hidden) и свои поля модели.
// В HTML нет ни одного особого случая по имени производителя или модели
function rowKind(r){return({storage:"ipsrv",ipsrv:"ipsrv",eventsrc:"eventsrc",acfa:"acfa"})[r?.type]||"camera"}
function catalogOf(kind){return DEVICE_CATALOG[kind]||DEVICE_MODELS}
function catalogVendors(kind){return Object.keys(catalogOf(kind))}
function catalogHas(kind,vendor){return Object.hasOwn(catalogOf(kind),vendor||"")}
function catalogModels(kind,vendor){const c=catalogOf(kind);return Object.hasOwn(c,vendor||"")?c[vendor]:[]}
// Поля формы, которые образуют ядро строки: их ветка модели не рисует блоком, а меняет (подпись, пример, скрытие)
const MODEL_CORE=new Set(["ip","port","login","password","vendor","model"]);
const modelMemo=new Map(),modelCondMemo=new Map();
// Поля, от которых зависят ветки вида (в условиях if, и во вложенных): только их значения влияют на решение схемы
function modelConds(kind){
  if(modelCondMemo.has(kind))return modelCondMemo.get(kind);
  const out=new Set(),walk=x=>{if(!x)return;(x.allOf||[]).forEach(walk);if(x.if){Object.keys(x.if.properties||{}).forEach(f=>out.add(f));walk(x.then);walk(x.else)}};
  walk(KINDS.get(kind)?.schema);modelCondMemo.set(kind,out);return out;
}
function modelSolveProps(kind,vals){
  const k=kind+"|"+JSON.stringify(vals),hit=modelMemo.get(k);
  if(hit)return hit;
  const p=drvSolve(KINDS.get(kind)?.schema,vals).properties||{};
  modelMemo.set(k,p);return p;
}
// Схема строки, решённая по производителю, модели и значениям, от которых зависят ветки (kp — значения полей модели)
function modelSchema(r){
  const kind=rowKind(r),vals={},cf=modelConds(kind);
  if(r?.vendor)vals.vendor=r.vendor;
  if(r?.model)vals.model=r.model;
  Object.entries(r?.kp||{}).forEach(([f,v])=>{if(cf.has(f))vals[f]=v});
  return modelSolveProps(kind,vals);
}
function modelBase(kind){return modelSolveProps(kind,{})}
function modelHidden(r,f){return!!modelSchema(r)[f]?.["x-hidden"]}
// Свой адрес модели: ветка задала ip с примером (экран, окно, USB, RTP, Interop). У него нет проверки IPv4, диапазона и «Определить»
function modelAddr(r){const p=r?.vendor&&r?.model?modelSchema(r).ip:null;return p?.examples?.length?p:null}
function modelNoCreds(r){return!!r?.vendor&&modelHidden(r,"login")&&modelHidden(r,"password")}
// Пробел A36: ветка модели скрыла ip (виртуальная камера): адреса у устройства нет — ни поля в форме, ни проверки, ни повтора
function modelNoAddr(r){return!!r?.vendor&&rowKind(r)==="camera"&&modelHidden(r,"ip")}
function modelChannelsOn(r){const p=r?.vendor?modelSchema(r).channels:null;return!!p&&!p["x-hidden"]}
// ── Виртуальные входы IP-сервера HttpListener (A5) ──
// Число входов задаёт поле inputs ветки модели. Есть поле — консоль создаёт IP-сервер и N входов одним запросом
const INPUTS_MAX=64;
function modelInputsOn(r){const p=r?.vendor?modelSchema(r).inputs:null;return!!p&&!p["x-hidden"]}
function inputsRaw(m){return String(m?.inputs??modelSchema(m).inputs?.default??"").trim()}
function inputsErr(m){
  const p=modelSchema(m).inputs,v=inputsRaw(m),n=+v,lo=p?.minimum??1,hi=p?.maximum??INPUTS_MAX;
  return/^\d+$/.test(v)&&n>=lo&&n<=hi?"":i18n("Ввести число от {lo} до {hi}.").replace("{lo}",lo).replace("{hi}",hi)
}
function inputsOf(m){return m?.type==="camera"&&modelInputsOn(m)&&!inputsErr(m)?+inputsRaw(m):0}
function inputsNote(m){
  const n=inputsOf(m);
  return n?i18n(`Консоль создаст IP-сервер и {n} ${plural(n,"вход|входа|входов")}. Номера входам даст сервер.`).replace(/\{n\}/g,n):""
}
function inputSensors(parentId,n){return Array.from({length:n},(_,i)=>({id:parentId+"in"+(i+1),type:"sensor",name:i18n("Вход")+" "+(i+1),norm:NORM_RU.open,online:true,devices:[]}))}
// Поля модели: открыты веткой (в схеме вида скрыты), кроме ядра. «Каналы» у RTSP стоят на своём месте, а не в блоке
function modelFields(m){
  if(!m?.vendor)return[];
  const base=modelBase(rowKind(m)),rtsp=manualIsRtsp(m);
  return sfEntries({properties:modelSchema(m)}).filter(([f,p])=>!MODEL_CORE.has(f)&&base[f]?.["x-hidden"]&&(!p["x-transient"]||f==="channels"&&!rtsp));
}
// Значения полей модели для запроса: заданные в форме, иначе умолчание схемы
function modelNodeProps(m){
  const out={};
  modelFields(m).forEach(([f,p])=>{
    if(f==="channels"||f==="inputs")return;
    const v=m.kp?.[f]??p.default;
    if(v!==undefined&&v!==null&&v!=="")out[f]=v;
  });
  return out;
}
// Сменили производителя или модель: поля модели и порт — как у новой ветки. Порт, который человек не правил, берёт умолчание ветки
function modelPortSync(m){
  if(m.portTyped)return;
  const d=modelSchema(m).port?.default;
  if(d!=null){m.port=d;m.portSynced=true}
  else if(m.portSynced){m.port=80;m.portSynced=false}
}
function modelReset(m,keepChannels){
  m.kp={};
  if(!keepChannels){const c=modelSchema(m).channels;m.channels=c&&!c["x-hidden"]?(c.default??1):1}
  const inp=modelSchema(m).inputs;m.inputs=inp&&!inp["x-hidden"]?String(inp.default??1):"";
  modelPortSync(m);
}
// Схема адреса: «dshow://…» — dshow, «192.168.10.5:Server1:3» — без схемы, три части через «:». Пример модели — образец вида адреса
function addrScheme(s){const x=/^([a-z]+)\d*:\/\//i.exec(String(s||"").trim());return x?x[1].toLowerCase():""}
// Мягкая проверка: не блокирует «В план», только предупреждает под полем
function modelAddrWarn(m){
  const ma=modelAddr(m),v=String(m.ip||"").trim();
  if(!ma||!v)return"";
  const ok=ma.examples.some(e=>{const a=addrScheme(e);return a?addrScheme(v)===a:!addrScheme(v)&&v.split(":").length===String(e).split(":").length});
  return ok?"":`${i18n("Адрес не похож на пример модели")}: ${ma.examples[0]}. ${i18n("Проверить адрес.")}`;
}
// Предупреждение модели (F26): description ветки, который отличается от описания поля в самом виде
function modelWarnText(r){
  if(!r?.vendor||!r?.model)return"";
  const t=modelSchema(r).model?.description;
  return t&&t!==modelBase(rowKind(r)).model?.description?t:"";
}
function modelWarnHtml(r){
  const t=modelWarnText(r);
  return t?`<span class="dev-warn-ic" role="img" tabindex="0" aria-label="${escHtml(i18n("Ограничения общего драйвера"))}" data-tip="${escHtml(i18n(t))}">${lu("triangle-alert",16)}</span>`:"";
}
// Название IP-сервера из каналов модели: «Axis General Device»; модель, что уже начинается с производителя, — как есть
function modelServerName(m){
  const v=String(m.vendor||"").trim(),t=String(m.model||"").trim();
  return t.toLowerCase().startsWith(v.toLowerCase())?t:`${v} ${t}`.trim();
}
// Камеры каналов модели «N каналов» (не RTSP): «Канал 1…N», videoChannel 1…N, производитель и поля модели — у каждой
function modelChannelCams(parentId,n,o){
  return Array.from({length:n},(_,k)=>{
    const id=parentId+"c"+(k+1),pre=o.short!=null&&o.short!==""?String(o.short):"";
    const c={id,type:"camera",name:`${i18n("Канал")} ${k+1}`,short:pre?`${pre}.${k+1}`:String(k+1),online:true,arch:o.arch||null,rec:o.rec||"none",devices:[],vendor:o.vendor,vch:k+1};
    if(Object.keys(o.kp||{}).length)c.kp={...o.kp};
    if(c.rec==="sched"&&schOk(o.sched))c.recordScheduleId=o.sched;
    if(c.rec==="motion"&&o.arch)c.devices.push({id:id+"det",type:"det",name:"Детектор движения",kind:DET_KIND_RU.motion,online:true});
    return c;
  });
}
function modelChannelsNote(m,n){
  // Предложения целиком, с {n}: перевод ищет ключ по всей фразе
  const d=modelSchema(m).channels?.description||"",w=plural(n,"камеру|камеры|камер");
  const t=n<2?"Консоль добавит одну камеру.":d?`Консоль добавит IP-сервер и {n} ${w}.`:`Консоль добавит IP-сервер и {n} ${w}: от «Канал 1» до «Канал {n}».`;
  return i18n(t).replace(/\{n\}/g,n)+(d?" "+i18n(d):"");
}
// Подсказки под адресом: описание адреса и порта из ветки и мягкое предупреждение
function modelAddrHintsHtml(m){
  const ma=modelAddr(m),lines=[ma?.description,!modelHidden(m,"port")&&modelSchema(m).port?.description].filter(Boolean);
  const w=wizd.manualShow?.has("ip")?modelAddrWarn(m):"";
  return`<div class="full dev-addr-hints">${lines.map(t=>`<p class="rtsp-ch-hint">${escHtml(i18n(t))}</p>`).join("")}<p class="rtsp-ch-hint dev-addr-warn" id="devAddrWarn" aria-live="polite">${escHtml(w)}</p></div>`;
}
// Блок «Параметры модели» внизу формы: поля — из схемы по sfFieldHtml (область mdl), значения — m.kp
// Подсказка под переключателем — текст состояния из x-enum-labels поля (true / false)
function modelSwitchText(p,on){const t=p?.["x-enum-labels"]?.[String(!!on)];return t?textOf(t):""}
function modelSwitchHtml(f,p,v){
  const on=!!v,t=escHtml(propLabel(p,f)),tx=modelSwitchText(p,on)||p.description||"";
  return`<div class="full dev-model-sw"><span class="cs-send" ${onEv("click",["sfToggle","mdl","m",f])}><span class="sw ${on?"on":""}" role="switch" tabindex="0" data-sm="${escHtml(f)}" aria-checked="${on}" aria-label="${t}" ${onEv("keydown",["devSendKey",onEv.event,"sfToggle","mdl","m",f])}></span><b>${t}</b></span><p class="sub dev-send-hint" data-sm-hint="${escHtml(f)}">${escHtml(i18n(tx))}</p></div>`;
}
function modelChannelsFieldHtml(m,p){
  const n=Math.max(1,Math.min(RTSP_CH_MAX,parseInt(m.channels,10)||1));
  return`<div><label>${escHtml(propLabel(p,"channels"))}</label><input type="number" min="${p.minimum??1}" max="${p.maximum??RTSP_CH_MAX}" value="${n}" data-tip="${i18n("Ввести число каналов регистратора. Один канал — одна камера.")}" ${onEv("change",["changeManualChannels",onEv.value])}></div>
  <p class="full rtsp-ch-hint dev-model-note" aria-live="polite">${escHtml(modelChannelsNote(m,n))}</p>`;
}
// Поле стоит под моделью (как «Каналы» у RTSP) и проявляется на своём месте, не сдвигая соседей
function modelInputsFieldHtml(m,p,appear){
  const err=inputsErr(m),note=err||inputsNote(m);
  return`<div class="dev-slot${appear?" dev-appear":""}"><label>${escHtml(propLabel(p,"inputs"))}</label><input id="devManInputs" type="number" min="${p.minimum??1}" max="${p.maximum??INPUTS_MAX}" value="${escHtml(inputsRaw(m))}"${err?` class="dev-bad" aria-invalid="true"`:""} aria-describedby="devManInputsNote" data-tip="${escHtml(i18n(p.description))}" ${onEv("input",["changeManualInputs",onEv.value])}></div>
  <p class="full rtsp-ch-hint dev-model-note${err?" dev-addr-warn":""}" id="devManInputsNote" aria-live="polite">${escHtml(note)}</p>`;
}
// Число входов правят на ходу: меняем только подпись и рамку поля, чтобы курсор остался в поле
function changeManualInputs(v){
  const m=wizd.manual;if(!m)return;
  m.inputs=String(v).trim();
  const err=inputsErr(m),el=document.getElementById("devManInputs"),nt=document.getElementById("devManInputsNote");
  if(el){el.classList.toggle("dev-bad",!!err);el.setAttribute("aria-invalid",err?"true":"false")}
  if(nt){nt.textContent=err||inputsNote(m);nt.classList.toggle("dev-addr-warn",!!err)}
}
function modelBlockHtml(m,appear){
  const fs=modelFields(m);
  wizd.mSig=JSON.stringify(fs.map(([f])=>f));
  if(!fs.length)return"";
  const cls=appear==="model"?" dev-appear":"";
  const body=fs.map(([f,p])=>{
    if(f==="channels")return modelChannelsFieldHtml(m,p);
    const v=m.kp?.[f]??p.default;
    if(sfWidget(p)==="switch")return modelSwitchHtml(f,p,v);
    return sfFieldHtml("mdl","m",f,p,v,{desc:true,ph:p.examples?.[0]});
  }).join("");
  return`<div class="dev-model${cls}"><div class="full dev-model-hd"><b>${i18n("Параметры модели")}: ${escHtml(m.model)}</b></div>${body}</div>`;
}
// Поле модели изменили: поля блока, что зависят от него, и порт — как у новой ветки; блок целиком — только если его состав изменился
function modelChanged(f){
  const m=wizd?.manual;if(!m)return;
  const was=m.port,hint=document.querySelector(`[data-sm-hint="${CSS.escape(f)}"]`);
  if(hint){const p=modelSchema(m)[f];hint.textContent=i18n(modelSwitchText(p,m.kp?.[f]??p?.default)||p?.description||"")}
  modelPortSync(m);
  const sig=JSON.stringify(modelFields(m).map(([x])=>x));
  if(sig!==wizd.mSig){wizd.appear="model";renderDeviceWizard();return}
  if(m.port!==was){const el=document.getElementById("devManPort");if(el)el.value=m.port}
}
// Камеру с производителем RTSP подключают по адресу потока: вместо IP и порта — одно поле RTSP
function isRtspVendor(v){return /^rtsp$/i.test(String(v||"").trim())}
function manualIsRtsp(m){return m.type==="camera"&&isRtspVendor(m.vendor)}
// RTSP-регистратор на N каналов. В Axxon One это модель N_channel_device производителя RTSP:
// сервер создаёт IP-сервер и N камер. Адрес канала — шаблон с {канал}, его можно поправить у каждого канала
const RTSP_CH_MAX=64;
// Число каналов задаёт поле channels ветки модели (RTSP, General Device, Virtual IP server): нет такого поля у модели — один канал
function rtspChannelsOf(m){const n=parseInt(m?.channels,10);return m?.type==="camera"&&modelChannelsOn(m)&&n>1?Math.min(n,RTSP_CH_MAX):1}
function rtspChannelModel(n){return`${n}_channel_device`}
function rtspModelChannels(model){const x=/^(\d+)_channel_device$/i.exec(String(model||"").trim());return x?Math.min(+x[1],RTSP_CH_MAX):0}
const RTSP_CH_RE=/\{(канал|ch|n)\}/gi;
function rtspChannelUrl(tpl,i){const t=String(tpl||"").trim();return t.search(RTSP_CH_RE)>=0?t.replace(RTSP_CH_RE,String(i)):""}
function rtspChannelUrls(m,n){return Array.from({length:n},(_,k)=>{const own=String(m.chUrls?.[k+1]||"").trim();return own||rtspChannelUrl(m.rtsp||m.rtspUrl,k+1)})}
// Камеры каналов регистратора: «Канал 1…N», адрес RTSP — у каждой своё
function rtspChannelCams(parentId,urls,o={}){
  const pre=o.short!=null&&o.short!==""?String(o.short):"";
  return urls.map((url,k)=>{
    const id=parentId+"c"+(k+1);
    const c={id,type:"camera",name:`${i18n("Канал")} ${k+1}`,short:pre?`${pre}.${k+1}`:String(k+1),online:true,arch:o.arch||null,rec:o.rec||"none",devices:[]};
    if(c.rec==="sched"&&schOk(o.sched))c.recordScheduleId=o.sched;
    if(url)c._f={RTSP:url};
    if(c.rec==="motion"&&o.arch)c.devices.push({id:id+"det",type:"det",name:"Детектор движения",kind:DET_KIND_RU.motion,online:true});
    return c;
  });
}
function changeManualChannels(v){
  const m=wizd.manual,n=Math.max(1,Math.min(RTSP_CH_MAX,parseInt(v,10)||1));
  m.channels=n;
  if(manualIsRtsp(m)){if(n>1)m.model=rtspChannelModel(n);else if(rtspModelChannels(m.model))m.model=""}
  renderDeviceWizard();
}
// Шаблон и правки каналов меняют только подсказки в списке: перерисовка окна сбросила бы фокус поля
function rtspChPreview(){
  const m=wizd.manual;
  document.querySelectorAll("[data-rtsp-ch]").forEach(el=>{const i=+el.dataset.rtspCh;el.placeholder=rtspChannelUrl(m.rtsp,i)||i18n("Указать позже");el.classList.toggle("own",!!String(m.chUrls?.[i]||"").trim())});
}
function updateManualChannelUrl(i,v){const m=wizd.manual;m.chUrls={...(m.chUrls||{}),[i]:v};rtspChPreview()}
function rtspChannelsHtml(m,n){
  const rows=Array.from({length:n},(_,k)=>{const i=k+1,own=m.chUrls?.[i]||"";
    return`<label for="rtspCh${i}">${i18n("Канал")} ${i}</label><input id="rtspCh${i}" data-rtsp-ch="${i}" class="${own.trim()?"own":""}" value="${escHtml(own)}" placeholder="${escHtml(rtspChannelUrl(m.rtsp,i)||i18n("Указать позже"))}" ${onEv("input",["updateManualChannelUrl",i,onEv.value])}>`}).join("");
  return`<div class="full rtsp-ch"><div class="rtsp-ch-hd"><b>${i18n("Каналы регистратора")}</b><span>${escHtml(`${i18n("Консоль создаст IP-сервер с моделью")} ${rtspChannelModel(n)} ${i18n("и")} ${n} ${i18n(plural(n,"камеру|камеры|камер"))}.`)}</span></div>
    <div class="rtsp-ch-list">${rows}</div>
    <p class="rtsp-ch-hint">${i18n("Пустое поле берёт адрес из шаблона. Адрес канала можно указать и позже, в карточке камеры.")}</p></div>`;
}
// ── GB/T28181: строка адреса и один SIP-сервер ──
// Axxon One, «Connecting cameras via the GB/T28181 protocol» (lexiro 292016): у производителя GBT28181 в поле адреса —
// [gbt://]deviceID[/videoPort | /первый-последний]@serverID[-serverLocalIP[/serverExternalIP]]; deviceID и serverID — 20 цифр.
// Порт — локальный SIP-порт сервера (по умолчанию 5060), логин и пароль не нужны. Модель контракт требует, как у всех камер без RTSP. Часть после @ и порт — SIP-сервер:
// он один на все устройства GB/T, иначе драйвер не запустит устройство. Контракт строку не разбирает (ip — свободная строка),
// поэтому проверяет консоль; уже добавленные устройства GB/T — GET /units?q=GBT28181&fields=vendor
const GBT_PORT=5060;
function isGbtVendor(v){return /^gbt28181$/i.test(String(v||"").trim())}
function manualIsGbt(m){return m.type==="camera"&&isGbtVendor(m.vendor)}
function gbtIpOk(s){return /^(0|[1-9]\d{0,2})(\.(0|[1-9]\d{0,2})){3}$/.test(s)&&s.split(".").every(x=>+x<=255)}
function gbtParse(s){
  const t=String(s||"").trim();
  if(!t)return{err:"Ввести адрес GB/T28181."};
  const m=t.match(/^(?:gbt:\/\/)?([^/@]*)(?:\/([^@]*))?@(.*)$/i);
  if(!m)return{err:"После ID устройства ввести знак @ и ID SIP-сервера."};
  const [,dev,ports,rest]=m;
  if(!/^\d{20}$/.test(dev))return{err:"ID устройства должен содержать 20 цифр."};
  let p1=null,p2=null;
  if(ports!==undefined){
    const pm=ports.match(/^(\d{1,5})(?:-(\d{1,5}))?$/);
    if(!pm)return{err:"Порт видео должен быть числом или диапазоном «первый-последний»."};
    p1=+pm[1];p2=pm[2]?+pm[2]:null;
    if(p1<1||p1>65535||(p2!==null&&(p2>65535||p2<p1)))return{err:"Порт видео должен быть от 1 до 65535. Первый порт диапазона не может быть больше последнего."};
  }
  const sm=rest.match(/^([^-]*)(?:-([^/]*)(?:\/(.*))?)?$/);
  if(!sm||!/^\d{20}$/.test(sm[1]))return{err:"ID SIP-сервера после @ должен содержать 20 цифр."};
  const loc=sm[2]||"",ext=sm[3]||"";
  // Хвост без адреса («…@S-», «…-IP/») драйвер прочтёт иначе, чем консоль сравнит: такой строки не пускаем
  if(sm[2]!==undefined&&!loc&&!ext)return{err:"После знака «-» ввести локальный или внешний IP-адрес сервера."};
  if(sm[3]!==undefined&&!ext)return{err:"После знака «/» ввести внешний IP-адрес сервера."};
  if(loc&&!gbtIpOk(loc))return{err:"Локальный IP-адрес сервера неверный. Пример: 10.0.40.246."};
  if(ext&&!gbtIpOk(ext))return{err:"Внешний IP-адрес сервера неверный. Пример: 113.125.160.58."};
  return{dev,p1,p2,server:sm[1],loc,ext,sip:sm[1]+(loc||ext?"-"+loc+(ext?"/"+ext:""):"")};
}
// Ключ SIP-сервера: часть после @ и порт — Axxon One требует, чтобы совпадало всё
function gbtKey(sip,port){return sip+" : "+(+port||GBT_PORT)}
// Порт по умолчанию: у GB/T — SIP-порт 5060, у остальных — 80
function gbtDefPort(vendor,type){return(type||"camera")==="camera"&&isGbtVendor(vendor)?GBT_PORT:80}
// Устройства GB/T на серверах: GET /units?q=GBT28181&fields=vendor. Счётчик — общий: ответ закрытого мастера не попадёт в новый
let gbtLoadSeq=0;
function gbtPeersLoad(){
  if(!wizd)return;
  wizd.gbtPeers=null;wizd.gbtPeersFailed=false;
  const seq=++gbtLoadSeq,w=wizd;
  const done=()=>{if(addPlan)addPlan.gbtMemo=null;gbtNotePaint();if(addPlan?.rows?.some(r=>isGbtVendor(r.r?.vendor)))planRepaint()};
  unitsAll({q:"GBT28181",fields:"vendor"}).then(items=>{
    if(seq!==gbtLoadSeq||w!==wizd)return;
    wizd.gbtPeers=items.filter(u=>isGbtVendor(u.properties?.vendor)).map(u=>({name:u.name,ip:String(u.properties?.ip||""),port:+u.properties?.port||GBT_PORT,serverId:u.properties?.serverId||null}));
    done();
  }).catch(()=>{if(seq===gbtLoadSeq&&w===wizd){wizd.gbtPeers=[];wizd.gbtPeersFailed=true;done()}});
}
// Список ещё не пришёл: проверять не с чем. undefined — не просили: просим (план из файла, правка строки плана)
function gbtPeersPending(){
  if(!wizd)return false;
  if(wizd.gbtPeers===undefined)gbtPeersLoad();
  return wizd.gbtPeers===null;
}
// SIP-серверы одного сервера Axxon (serverID и локальный IP — адреса этого сервера, правило «один SIP-сервер» — на сервер):
// устройства на нём и строки плана, что встанут на него. Ключ → {sip, port, n, names, pids}. Память сбрасывает planTouch
function gbtCounts(sid){
  const memo=addPlan.gbtMemo||(addPlan.gbtMemo=new Map());
  if(memo.has(sid))return memo.get(sid);
  const by=new Map(),add=(ip,port,name,pid)=>{
    const g=gbtParse(ip);if(g.err)return;
    const key=gbtKey(g.sip,port),x=by.get(key)||{key,sip:g.sip,port:+port||GBT_PORT,n:0,names:[],pids:new Set()};
    x.n++;if(name&&!x.names.includes(name))x.names.push(name);if(pid)x.pids.add(pid);by.set(key,x);
  };
  (wizd?.gbtPeers||[]).forEach(p=>{if(!sid||!p.serverId||p.serverId===sid)add(p.ip,p.port,p.name,null)});
  (addPlan.rows||[]).forEach(row=>{
    const r=row.r||{};
    if((r.type||"camera")!=="camera"||!isGbtVendor(r.vendor)||row.state==="fail")return;
    if(sid&&row.serverId&&row.serverId!==sid)return;
    const ip=String(r.ip||"").trim();
    add(ip,r.port,`${r.name||gbtParse(ip).dev||ip} — ${i18n("в плане")}`,row.pid);
  });
  memo.set(sid,by);
  return by;
}
// Что принято на сервере без проверяемой строки (pid — её строка плана, её не считаем): ref — SIP-сервер большинства,
// same и diff — сколько других устройств с ключом key и с другим
function gbtRef(sid,key,pid){
  let ref=null,same=0,diff=0;
  gbtCounts(sid).forEach(x=>{
    const n=x.n-(pid&&x.pids.has(pid)?1:0);if(n<=0)return;
    if(x.key===key)same+=n;else diff+=n;
    if(!ref||n>ref.n)ref={...x,n};
  });
  return{ref,same,diff};
}
// Сервер, на который встанет устройство из формы: выбранный в дереве сервер или сервер плана
function gbtFormSid(){const s=deviceTarget();return handOf(s,"server")?s.id:planServerId()}
const GBT_ONE_SIP="Все устройства GB/T одного сервера должны использовать один SIP-сервер. Взять SIP-сервер других устройств или изменить его у них.";
const GBT_WAIT="Подождать: консоль проверяет SIP-сервер других устройств GB/T.";
// Что мешает добавить: текст ошибки или "". pid — строка плана, sid — её сервер
function gbtIssue(ip,port,sid,pid){
  const g=gbtParse(ip);
  if(g.err)return g.err;
  if(gbtPeersPending())return GBT_WAIT;
  const {ref}=gbtRef(sid,gbtKey(g.sip,port),pid);
  return ref&&ref.key!==gbtKey(g.sip,port)?GBT_ONE_SIP:"";
}
function gbtBlock(m){return manualIsGbt(m)?gbtIssue(m.ip,m.port,gbtFormSid(),null):""}
function gbtNoteHtml(m){
  const ex="34020000001320000008@34020000002000000001";
  const fmt=`<span>${i18n("Формат")}: <code>[gbt://]${i18n("ID устройства")}[/${i18n("порт видео")}]@${i18n("ID SIP-сервера")}[-[${i18n("локальный IP")}][/${i18n("внешний IP")}]]</code>. ${i18n("Пример")}: <code>${ex}</code></span>`;
  const t=String(m.ip||"").trim();
  if(!t)return fmt;
  const g=gbtParse(t);
  if(g.err)return `${fmt}<span class="gbt-st err">${lu("triangle-alert",14)} ${escHtml(i18n(g.err))}</span>`;
  const parts=[`${i18n("устройство")} ${g.dev}`,`${i18n("SIP-сервер")} ${g.server}`];
  if(g.p1)parts.push(`${i18n("порт видео")} ${g.p1}${g.p2?"–"+g.p2:""}`);
  if(g.loc)parts.push(`${i18n("локальный IP")} ${g.loc}`);
  if(g.ext)parts.push(`${i18n("внешний IP")} ${g.ext}`);
  const ok=`<span class="gbt-st ok">${lu("circle-check",14)} ${escHtml(parts.join(", "))}</span>`;
  if(gbtPeersPending())return `${fmt}${ok}<span class="gbt-st">${i18n("Консоль проверяет SIP-сервер других устройств GB/T…")}</span>`;
  const mine=gbtKey(g.sip,m.port),{ref,same,diff}=gbtRef(gbtFormSid(),mine,null);
  if(!ref)return `${fmt}${ok}<span class="gbt-st">${i18n(wizd.gbtPeersFailed?"Консоль не смогла проверить другие устройства GB/T.":"На этом сервере других устройств GB/T нет. Следующие устройства GB/T этого сервера должны использовать этот же SIP-сервер и порт.")}</span>`;
  if(ref.key===mine&&!diff)return `${fmt}${ok}<span class="gbt-st ok">${lu("circle-check",14)} ${escHtml(i18n("SIP-сервер и порт совпадают с другими устройствами GB/T этого сервера")+": "+same)}</span>`;
  if(ref.key===mine)return `${fmt}${ok}<span class="gbt-st warn">${lu("triangle-alert",14)} ${escHtml(i18n("У других устройств GB/T этого сервера другой SIP-сервер или порт. Драйвер не запустит их")+": "+diff)}</span>`;
  const names=ref.names.slice(0,3).join(", ");
  return `${fmt}${ok}<span class="gbt-st err">${lu("triangle-alert",14)} ${escHtml(i18n("Другие устройства GB/T этого сервера используют SIP-сервер")+` ${ref.sip}, ${i18n("порт")} ${ref.port} (${names}${ref.names.length>3?" …":""}). `+i18n("Консоль может подключить устройства GB/T одного сервера только к одному SIP-серверу."))}
    <button type="button" class="btn s" ${onEv("click",["gbtUseRef"])}>${escHtml(i18n("Взять этот SIP-сервер"))}</button></span>`;
}
function gbtNotePaint(){
  const m=wizd?.manual,el=document.getElementById("gbtNote");
  if(!el||!m||!manualIsGbt(m))return;
  el.innerHTML=gbtNoteHtml(m);
  const bad=!!String(m.ip||"").trim()&&!!gbtBlock(m)&&gbtBlock(m)!==GBT_WAIT;
  document.getElementById("devManIp")?.classList.toggle("gbt-bad",bad);
}
// Подставить SIP-сервер и порт других устройств: ID устройства и порт видео остаются
function gbtUseRef(){
  const m=wizd.manual,g=gbtParse(m.ip);
  if(g.err)return;
  const {ref}=gbtRef(gbtFormSid(),gbtKey(g.sip,m.port),null);
  if(!ref)return;
  m.ip=String(m.ip).trim().replace(/@.*$/,"")+"@"+ref.sip;m.port=ref.port;
  renderDeviceWizard();
  document.getElementById("devManIp")?.focus();
}
function updateManual(key,value){
  const was=wizd.manual[key];
  wizd.manual[key]=value;
  if(key==="port")wizd.manual.portTyped=true;
  if(key==="rtsp"){rtspChPreview();const h=document.getElementById("devRtspUrls");if(h)h.innerHTML=rtspUrlsHintHtml(value)}
  // Модель N_channel_device, набранную руками, консоль понимает так же, как выбор в поле «Каналы»
  if(key==="model"&&manualIsRtsp(wizd.manual)){const n=rtspModelChannels(value);if(n&&n!==rtspChannelsOf(wizd.manual)){changeManualChannels(n);return}}
  // Другая модель — другая ветка схемы: поля модели, адрес и порт меняются, блок «Параметры модели» проявляется без сдвига соседей
  if(key==="model"&&value!==was){modelReset(wizd.manual,manualIsRtsp(wizd.manual));wizd.appear="model";renderDeviceWizard();return}
  if((key==="ip"||key==="port")&&manualIsGbt(wizd.manual))gbtNotePaint();
  if(key==="arch"&&!hasLinkedArchive(value))wizd.manual.record="none";
  if(key==="record")wizd.appear=value==="sched"?"sched":"";
  if(key==="arch"||key==="record")renderDeviceWizard();
  else if(key==="ip"||key==="ipTo"||key==="port"||GEO_KEYS.includes(key)){
    if(!manualFieldErrors(wizd.manual)[key])wizd.manualShow?.delete(key);   // верное значение сразу снимает ошибку
    manualCheckPaint();
  }
}
function changeManualType(type){
  const m=wizd.manual,pos=posDrivers();
  m.type=type;wizd.manualShow=new Set();wizd.manualStrict=false;
  // У каждого типа свой каталог (F21). Источник событий: производитель — драйвер кассы из вида eventsrc.
  // Производителя, которого нет в каталоге нового типа, консоль очищает вместе с моделью
  if(handOf(m,"eventsrc")){const v=pos.includes(m.vendor)?"":pos[0]||"";if(v){m.vendor=v;m.model=catalogModels("eventsrc",v)[0]||"";m.channels=1}}
  else if(!catalogHas(rowKind(m),m.vendor)){m.vendor="";m.model="";m.channels=1}
  modelReset(m);
  wizd.appear="model";
  renderDeviceWizard();
}
// Список драйверов кассы — 4 пункта, обычный список без поиска
function posVendorSelectHtml(v){return`<select aria-label="${escHtml(i18n("Производитель"))}" ${onEv("change",["changeManualVendor",onEv.value])}>${posDrivers().map(d=>`<option value="${escHtml(d)}" ${d===v?"selected":""}>${escHtml(d)}</option>`).join("")}</select>`}
function changeManualVendor(vendor){
  vendor=vendorNorm(vendor);
  const m=wizd.manual,was=isGbtVendor(m.vendor);
  m.vendor=vendor;m.model=catalogModels(rowKind(m),vendor)[0]||"";
  modelReset(m);wizd.appear="model";
  // Пробел A36: у другого производителя другой адрес и другие ошибки: показанные ошибки и строгий режим сбрасываем
  wizd.manualShow=new Set();wizd.manualStrict=false;
  // GB/T: в поле «Порт» — SIP-порт сервера, по умолчанию 5060; при уходе с GB/T — прежний порт по умолчанию
  if(isGbtVendor(vendor)&&!was){if(!+m.port||+m.port===80)m.port=GBT_PORT;gbtPeersLoad()}
  else if(was&&!isGbtVendor(vendor)&&+m.port===GBT_PORT)m.port=80;
  renderDeviceWizard();
}
let detectManualModel=function(){
  const m=wizd.manual;
  if(handOf(m,"acfa")||modelAddr(m)||modelNoAddr(m))return;   // у ACFA адреса нет: модель выбирают вручную; у модели со своим адресом модель уже названа
  if(!m.ip||!m.port||!m.vendor){toast("Указать IP, порт и производителя");return}
  const fe=manualFieldErrors(m),feKey=["ip","ipTo","port",...GEO_KEYS].find(k=>fe[k]);
  if(feKey){manualShowAll();manualCheckPaint();toast(fe[feKey]);return}
  if(manualIsRange(m)){toast(i18n("Консоль определяет модель только по одному адресу. Ввести один адрес"));return}
  // Модель сообщает само устройство: спрашиваем через сервер. Определить модель может только драйвер: вместе с адресом
  // уходят логин и пароль, если введены. Команда probe вида камеры (ipsrv): устройства ещё нет — POST /kinds/{kind}/actions/probe
  const kind=handOf(m,"ipsrv")?"ipsrv":"camera",probeVendor=m.vendor;
  if(!kindActionOn(kind,"probe")){toast("Система не может определить модель. Выбрать модель вручную");return}
  kindAction(kind,"probe",Object.assign({ip:m.ip,port:+m.port||80,vendor:m.vendor},m.user?{login:m.user}:{},m.pass?{password:m.pass}:{})).then(r=>{
    if(m.vendor!==probeVendor)return;   // ответ пришёл после смены производителя: модель не меняем
    if(!r.model){toast(m.user&&m.pass?"Подходящая модель не найдена":"Модель не определена. Указать логин и пароль");return}
    m.model=r.model;
    renderDeviceWizard();toast("Модель устройства определена");
  }).catch(e=>toast(problemText(e)));
};
function detectManualModelSet(f){return detectManualModel=f}
// Узел устройства по полям формы «По адресу»; s — сервер или папка, куда оно встанет
// prof — профиль, снятый со строки плана ({devMode, templateId}); без него — тот, что выбран в окне
function manualNode(m,s,disabled,prof){
  const identifier=isAutoIdentifier(m.identifier)?"":String(m.identifier).trim();
  const autoName=handOf(m,"eventsrc")||isDefaultDeviceName(m.name.trim())?(LB[m.type]||"Камера"):m.name.trim();
  const configMode=prof?prof.devMode:(wizd.devMode||"current");
  const template=configMode==="template"?(prof?find(prof.templateId)?.n:deviceTemplates().find(x=>x.id===wizd.templateId)):null;
  // Модель может скрыть порт, логин и пароль (экран, окно, USB, RTP): в запрос они не идут
  const noPort=modelHidden(m,"port")||modelNoAddr(m),noUser=modelHidden(m,"login")||manualIsGbt(m),noPass=modelHidden(m,"password")||manualIsGbt(m);
  // Пробел A36: модель без адреса — ip в запрос не идёт (undefined не попадает в JSON)
  const noAddr=modelNoAddr(m);
  const common={id:"obj"+Date.now()+Math.floor(Math.random()*1000),name:autoName,identifier,short:m.short??"",ip:noAddr?undefined:handOf(m,"acfa")?"":m.ip,port:noPort?undefined:handOf(m,"acfa")?80:+m.port||gbtDefPort(m.vendor,m.type),vendor:m.vendor,model:m.model,user:m.user&&m.user!=="Авто"&&!noUser?m.user:"",pass:noPass?"":m.pass||"",online:true,devices:[],configMode};
  const kp=modelNodeProps(m);if(Object.keys(kp).length)common.kp=kp;
  if(m.rtsp)common._f={RTSP:m.rtsp};
  if(disabled)common.enabled=false;
  if(configMode==="template"&&template){
    common.templateId=template.id;
  }
  let node;
  const chN=rtspChannelsOf(m),inN=inputsOf(m);
  if(inN){
    // HttpListener — IP-сервер ввода-вывода и N виртуальных входов; номера входам даст сервер
    node={...common,type:"ipsrv",subtype:"io",name:isDefaultDeviceName(m.name.trim())?modelServerName(m):common.name};
    delete node.kp;delete node._f;
    node.devices=inputSensors(node.id,inN);
    if(handOf(s,"server"))setDevServer(node,s.id);else bindArchServer(node);
    return node;
  }
  if(chN>1){
    delete common._f;
    const rtsp=manualIsRtsp(m);
    // RTSP-регистратор — модель N_channel_device, адрес у каждого канала свой. Другая модель с каналами (General Device, Virtual IP server) —
    // IP-сервер своей модели и камеры «Канал 1…N»: поля модели получает каждая камера, у самого сервера их нет
    node={...common,type:"ipsrv",subtype:"nvr",...(rtsp?{model:rtspChannelModel(chN)}:{}),name:isDefaultDeviceName(m.name.trim())?(rtsp?i18n("RTSP-регистратор"):modelServerName(m)):common.name};
    if(!rtsp)delete node.kp;
    geoApply(node,m);
    node.devices=rtsp?rtspChannelCams(node.id,rtspChannelUrls(m,chN),{short:m.short,arch:m.arch,rec:recKey(m),sched:m.recordScheduleId})
      :modelChannelCams(node.id,chN,{vendor:m.vendor,kp,short:m.short,arch:m.arch,rec:recKey(m),sched:m.recordScheduleId});
    if(handOf(s,"server"))setDevServer(node,s.id);else bindArchServer(node);
    return node;
  }
  if(handOf(m,"storage"))node={...common,type:"ipsrv",subtype:"nvr",devices:[{id:common.id+"storage",type:"storage",name:"Встроенное хранилище",online:true,devices:[]}]};
  else if(handOf(m,"eventsrc"))node={...common,type:"eventsrc",...(m.server?{srvId:m.server}:{})};
  else if(handOf(m,"acfa"))node={...common,type:"acfa"};
  else node={...common,type:"camera",arch:m.arch||null};
  if(node.type==="camera"){recApply(node,m);geoApply(node,m)}
  if(node.type==="camera"&&m.record==="motion")node.devices.push({id:node.id+"det",type:"det",name:"Детектор движения",kind:DET_KIND_RU.motion,online:true});
  streamsApply(node,m);
  if(handOf(s,"server"))setDevServer(node,s.id);else bindArchServer(node);
  return node;
}
// ── Форма «По адресу»: диапазон IP и проверка адреса и порта ──
// Как в Axxon One (web-configurator manually-add-camera): «Одно устройство» или «Несколько устройств» с первым и последним адресом,
// не больше 500 адресов за один раз, порт 1–65535. Параметр Axxon One «Break Unused Connections» в форму не взят: редкая настройка (решение владельца макета).
// Диапазон есть только у IP-устройства (с хранилищем или без): у RTSP, GB/T28181, источника событий и ACFA адрес другого вида.
// Из прототипа 90 (объединён с 89): у источника событий адрес может быть именем хоста, у ACFA адреса и порта нет, Enter в поле адреса или порта — «Определить».
// Ошибку поля показывают после ухода из поля, Enter или «В план», а не пока адрес набирают; верное значение сразу её убирает
const IP_RANGE_MAX=500;
// Разбор и запись IPv4 — те же, что у опроса сети (ipToInt, intToIp): ведущие нули и пробелы по краям допустимы
function ipv4Num(s){return ipToInt(s)}
function ipv4Str(n){return intToIp(n)}
// Адрес и порт в строке плана — в одном виде: «192.168.1.010» и «192.168.1.10», «080» и «80» — один адрес
function manualNormIp(s){const n=ipv4Num(s);return n==null?String(s||"").trim():ipv4Str(n)}
function manualNormPort(p){const t=String(p??"").trim();return/^\d+$/.test(t)?String(+t):t}
function manualRangeAllowed(m){return!manualIsRtsp(m)&&!manualIsGbt(m)&&!modelAddr(m)&&!modelNoAddr(m)&&(m.type==="camera"||handOf(m,"storage"))}
function manualIsRange(m){return m.ipMode==="range"&&manualRangeAllowed(m)}
function manualHostOk(v){return!/^[\d.\s-]+$/.test(v)&&!/(^|\.)[\d-]+$/.test(v)&&/^(?=.{1,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/i.test(v)}
// Поля адреса и порта проверяет форма; у RTSP и GB/T28181 — свои поля и проверки, у ACFA полей нет
// Свой адрес модели (modelAddr) — не IPv4: его формат описывает ветка, консоль только предупреждает
function manualAddrChecked(m){return!manualIsRtsp(m)&&!manualIsGbt(m)&&!handOf(m,"acfa")&&!modelAddr(m)&&!modelNoAddr(m)}
// Все ошибки полей формы: пустое поле — не ошибка, о нём скажет «В план». Что из них видно — manualShownErrors
// strict — для «В план» и строки плана: пустой порт тоже ошибка (в форме пустое поле не красим, пока не нажали «В план»)
function manualFieldErrors(m,strict){
  const e={};
  if(m.type==="camera")GEO_KEYS.forEach(k=>{const t=geoErr(k,m[k]);if(t)e[k]=t});
  if(manualIsRtsp(m)||handOf(m,"acfa"))return e;
  const ev=handOf(m,"eventsrc"),addrCheck=manualAddrChecked(m);
  const ipT=String(m.ip||"").trim(),toT=String(m.ipTo||"").trim(),portT=String(m.port??"").trim();
  if(addrCheck&&ipT&&ipv4Num(ipT)==null&&!(ev&&manualHostOk(ipT)))e.ip=i18n(ev?"Ввести адрес IPv4 или имя хоста":"Ввести адрес IPv4, например 192.168.1.100");
  if((portT||strict)&&!modelHidden(m,"port")&&!modelNoAddr(m)&&!(/^\d+$/.test(portT)&&+portT>=1&&+portT<=65535))e.port=i18n("Ввести порт от 1 до 65535");
  if(manualIsRange(m)){
    const a=ipv4Num(ipT),b=ipv4Num(toT);
    if(toT&&b==null)e.ipTo=i18n("Ввести адрес IPv4, например 192.168.1.150");
    else if(a!=null&&b!=null&&b<a)e.ipTo=i18n("Последний адрес меньше первого");
    else if(a!=null&&b!=null&&b-a+1>IP_RANGE_MAX)e.ipTo=`${i18n("Адресов в диапазоне")}: ${b-a+1}. ${i18n("Консоль добавляет не больше 500 адресов за один раз")}.`;
  }
  return e;
}
// Видимые ошибки: поле, из которого ушли (blur), или все после Enter и «В план»
function manualShownErrors(m){
  const e=manualFieldErrors(m,!!wizd.manualStrict),sh=wizd.manualShow||new Set(),out={};
  Object.keys(e).forEach(k=>{if(sh.has(k))out[k]=e[k]});
  return out;
}
function manualShowAll(strict){wizd.manualShow=new Set(["ip","ipTo","port",...GEO_KEYS]);if(strict)wizd.manualStrict=true}
// Перерисовка мастера убирает поле с фокусом, и браузер шлёт ему blur: такой уход из поля не считается
function manualFieldBlur(k,el){if(manualRendering||el&&!el.isConnected)return;(wizd.manualShow||(wizd.manualShow=new Set())).add(k);manualCheckPaint()}
// Enter в поле адреса или порта: показать ошибки; один верный адрес — «Определить», как в Axxon One
function manualFieldKey(e){
  if(e.key!=="Enter")return;
  e.preventDefault();
  const m=wizd.manual;
  manualShowAll();manualCheckPaint();
  if(Object.keys(manualFieldErrors(m)).length||manualIsRange(m)||modelAddr(m)||!String(m.ip||"").trim())return;
  detectManualModel();
}
// Вставили «первый-последний» в поле адреса (любое из двух) — консоль включает «Несколько устройств» и раскладывает адреса
// по двум полям. Только вставка: набранный руками дефис не трогаем, иначе «10.0.0.1-10.0.0.2» разложится до конца ввода
function manualRangePaste(e){
  const m=wizd.manual,x=/^\s*([\d.]+)\s*-\s*([\d.]+)\s*$/.exec(e?.clipboardData?.getData("text")||"");
  if(!x||!manualRangeAllowed(m)||ipv4Num(x[1])==null||ipv4Num(x[2])==null)return;
  e.preventDefault();
  m.ipMode="range";m.ip=x[1];m.ipTo=x[2];
  renderDeviceWizard();
  const to=document.getElementById("devManIpTo");
  if(to){to.focus();to.setSelectionRange(to.value.length,to.value.length)}
}
// Адреса диапазона; null — диапазон не задан или с ошибкой
function manualRangeIps(m){
  const a=ipv4Num(m.ip),b=ipv4Num(m.ipTo);
  if(a==null||b==null||b<a||b-a+1>IP_RANGE_MAX)return null;
  const out=[];for(let n=a;n<=b;n++)out.push(ipv4Str(n));
  return out;
}
function manualRangeSumHtml(m){
  const ips=manualRangeIps(m);
  if(!ips){const fe=manualShownErrors(m);return fe.ip||fe.ipTo?"":`<span class="dev-range-wait">${i18n("Ввести первый и последний IP-адрес")}</span>`}
  const did=SERVER_DOMAIN[planServerId()]||wizd.domain;
  const dup=ips.filter(ip=>planFindByAddr({ip,port:manualNormPort(m.port)},did)).length;
  return`${i18n("Адресов в диапазоне")}: <b>${ips.length}</b>. ${i18n("Консоль добавит в план строку для каждого адреса.")}${dup?` <span class="dev-range-dup">${i18n("Уже в плане")}: ${dup}. ${i18n("Консоль не добавит их снова.")}</span>`:""}`;
}
// «В план» неактивна, пока ошибка показана, а в режиме диапазона — пока диапазон не задан
function manualPlanBlocked(m){return Object.keys(manualShownErrors(m)).length>0||manualIsRange(m)&&!manualRangeIps(m)}
// Ввод не перерисовывает форму (фокус и курсор остаются в поле): правим только подсказки, рамки и кнопку
function manualCheckPaint(){
  const m=wizd?.manual;if(!m)return;
  const e=manualShownErrors(m);
  [["ip","devManIp"],["ipTo","devManIpTo"],["port","devManPort"],["lat","devManLat"],["lon","devManLon"],["azimuth","devManAz"]].forEach(([k,id])=>{
    if(k==="ip"&&manualIsGbt(m))return;   // у адреса GB/T своя проверка и своя рамка (gbtBlock, gbt-bad)
    const inp=document.getElementById(id),msg=document.getElementById(id+"Err");
    if(inp){inp.classList.toggle("dev-bad",!!e[k]);inp.setAttribute("aria-invalid",e[k]?"true":"false")}
    if(msg)msg.textContent=e[k]||"";
  });
  const sum=document.getElementById("devRangeSum");if(sum)sum.innerHTML=manualRangeSumHtml(m);
  const aw=document.getElementById("devAddrWarn");if(aw)aw.textContent=wizd.manualShow?.has("ip")?modelAddrWarn(m):"";
  const st=manualToPlanState();
  document.querySelectorAll(".manual-to-plan").forEach(b=>{b.disabled=st.disabled;b.textContent=st.label});
}
// Кнопка «В план» формы «По адресу» одна и та же в ящике мастера и на панели «Найденных»: состояние и подпись — отсюда
function manualToPlanState(){
  const m=wizd.manual,ips=manualIsRange(m)&&manualRangeIps(m);
  return{disabled:(wizd.devMode==="template"&&!wizd.templateId)||manualPlanBlocked(m),label:ips?`${i18n("В план")}: ${ips.length}`:i18n("В план")};
}
function manualToPlanBtnHtml(id){
  const st=manualToPlanState();
  // mousedown без фокуса: поле не теряет фокус до click, иначе его blur покажет ошибку и выключит кнопку раньше, чем дойдёт click
  return`<button class="btn pri manual-to-plan"${id?` id="${id}"`:""} ${onEv("mousedown",onEv.prevent)} ${onEv("click",["planAddManual"])} ${st.disabled?"disabled":""}>${escHtml(st.label)}</button>`;
}
function setManualIpMode(mode){
  const m=wizd.manual;
  m.ipMode=mode==="range"?"range":"one";
  // Как в Axxon One: последний адрес начинается с первого — остаётся поправить последнюю цифру
  if(m.ipMode==="range"&&!String(m.ipTo||"").trim())m.ipTo=m.ip||"";
  renderDeviceWizard();
  document.getElementById(m.ipMode==="range"?"devManIpTo":"devManIp")?.focus();
}
function manualErrHtml(id,msg){return`<p class="dev-err" id="${id}Err" aria-live="polite">${escHtml(msg||"")}</p>`}
function manualIpModeHtml(m){
  if(!manualRangeAllowed(m))return"";
  const r=manualIsRange(m);
  return`<div class="full dev-ipmode"><span class="dev-ipmode-lb">${i18n("Добавить")}:</span><span class="vw-seg" role="group" aria-label="${escHtml(i18n("Сколько устройств добавить"))}"><button type="button" class="vw-segb" aria-pressed="${!r}" ${onEv("click",["setManualIpMode","one"])}>${i18n("Одно устройство")}</button><button type="button" class="vw-segb" aria-pressed="${r}" ${onEv("click",["setManualIpMode","range"])}>${i18n("Несколько устройств")}</button></span></div>`;
}
function deviceManualHtml(){
  const m=wizd.manual,camera=m.type==="camera",rtsp=manualIsRtsp(m),gbt=manualIsGbt(m),chN=rtspChannelsOf(m);
  if(gbt&&wizd.gbtPeers===undefined)gbtPeersLoad();
  const range=manualIsRange(m),acfa=handOf(m,"acfa"),fe=manualShownErrors(m),bad=k=>fe[k]?` class="dev-bad" aria-invalid="true"`:"";
  const ma=modelAddr(m),kind=rowKind(m),noAddr=modelNoAddr(m);
  const appear=wizd.appear;wizd.appear="";
  return `${deviceArchiveWarning()}<div class="dev-manual">
    <div class="dev-grid dev-grid-man">
      ${manualIpModeHtml(m)}
      <div class="dev-man-type"><label>Тип устройства</label><select ${onEv("change",["changeManualType",onEv.value])}>
        <option value="camera" ${m.type==="camera"?"selected":""}>IP-устройство</option>
        ${canAdd("storage")?`<option value="storage" ${handOf(m,"storage")?"selected":""}>IP-устройство с хранилищем</option>`:""}
        ${canAdd("eventsrc")?`<option value="eventsrc" ${handOf(m,"eventsrc")?"selected":""}>Источник событий</option>`:""}
        ${canAdd("acfa")?`<option value="acfa" ${handOf(m,"acfa")?"selected":""}>Устройство ACFA</option>`:""}
      </select></div>
      <div><label>Производитель</label>${handOf(m,"eventsrc")&&posDrivers().length?posVendorSelectHtml(m.vendor):comboVendorHtml(m.vendor,["changeManualVendor"],{inline:false,kind})}</div>
      <div class="dev-span2"><label>Модель</label><div class="inline-field">${comboModelHtml(m.vendor,m.model,["updateManual","model"],{inline:false,kind,ph:rtsp?i18n("Необязательно"):""})}${modelWarnHtml(m)}${rtsp||gbt||ma||noAddr||handOf(m,"acfa")?"":`<button type="button" class="btn s" data-tip="Определить модель по данным подключения" ${onEv("click",["detectManualModel"])}>${ic("search")} Определить</button>`}</div></div>
      ${modelInputsOn(m)?modelInputsFieldHtml(m,modelSchema(m).inputs,appear==="model"):""}
      ${rtsp?`<div><label>${i18n("Каналы")}</label><input type="number" min="1" max="${RTSP_CH_MAX}" value="${chN}" data-tip="${i18n("Ввести число каналов регистратора. Один канал — одна камера.")}" ${onEv("change",["changeManualChannels",onEv.value])}></div>
      <div class="full"><label>${chN>1?i18n("Шаблон адреса RTSP"):"RTSP"}</label><input id="devManIp" value="${escHtml(m.rtsp||"")}" placeholder="${chN>1?"rtsp://адрес:554/ch{канал}":"rtsp://адрес:554/поток"}" ${onEv("input",["updateManual","rtsp",onEv.value])}>${chN>1?`<p class="rtsp-ch-hint">${i18n("Вместо {канал} консоль подставит номер канала: 1, 2, 3…")}</p>`:cvSrvOk("rtspUrl")?`<p class="rtsp-ch-hint" id="devRtspUrls" aria-live="polite">${rtspUrlsHintHtml(m.rtsp)}</p>`:""}</div>
      ${chN>1?rtspChannelsHtml(m,chN):""}`
      :gbt?`<div class="full"><label>${i18n("Адрес GB/T28181")}</label><input id="devManIp" class="${String(m.ip||"").trim()&&gbtBlock(m)&&gbtBlock(m)!==GBT_WAIT?"gbt-bad":""}" value="${escHtml(m.ip)}" placeholder="34020000001320000008@34020000002000000001" spellcheck="false" autocomplete="off" ${onEv("input",["updateManual","ip",onEv.value])}></div>
      <div class="gbt-note" id="gbtNote" aria-live="polite">${gbtNoteHtml(m)}</div>
      <div><label>${i18n("Порт SIP")}</label><input id="devManPort" type="number" min="1" max="65535"${bad("port")} aria-describedby="devManPortErr" value="${m.port}" data-tip="${escHtml(i18n("Локальный порт, на который сервер принимает сообщения SIP от устройства. По умолчанию 5060"))}" ${onEv("input",["updateManual","port",onEv.value])} ${onEv("blur",["manualFieldBlur","port",onEv.el])}>${manualErrHtml("devManPort",fe.port)}</div>`
      :range?`<div class="full dev-range"><div><label>${i18n("Первый IP-адрес")}</label><input id="devManIp"${bad("ip")} aria-describedby="devManIpErr" value="${escHtml(m.ip)}" placeholder="192.168.1.100" spellcheck="false" autocomplete="off" ${onEv("input",["updateManual","ip",onEv.value])} ${onEv("blur",["manualFieldBlur","ip",onEv.el])} ${onEv("paste",["manualRangePaste",onEv.event])} ${onEv("keydown",["manualFieldKey",onEv.event])}>${manualErrHtml("devManIp",fe.ip)}</div>
        <span class="dev-range-dash" aria-hidden="true">—</span>
        <div><label>${i18n("Последний IP-адрес")}</label><input id="devManIpTo"${bad("ipTo")} aria-describedby="devManIpToErr" value="${escHtml(m.ipTo||"")}" placeholder="192.168.1.150" spellcheck="false" autocomplete="off" ${onEv("input",["updateManual","ipTo",onEv.value])} ${onEv("blur",["manualFieldBlur","ipTo",onEv.el])} ${onEv("paste",["manualRangePaste",onEv.event])} ${onEv("keydown",["manualFieldKey",onEv.event])}>${manualErrHtml("devManIpTo",fe.ipTo)}</div></div>
      <p class="dev-range-sum" id="devRangeSum" aria-live="polite">${manualRangeSumHtml(m)}</p>
      <div><label>Порт</label><input id="devManPort" type="number" min="1" max="65535"${bad("port")} aria-describedby="devManPortErr" value="${m.port}" ${onEv("input",["updateManual","port",onEv.value])} ${onEv("blur",["manualFieldBlur","port",onEv.el])} ${onEv("keydown",["manualFieldKey",onEv.event])}>${manualErrHtml("devManPort",fe.port)}</div>`
      :noAddr?""   // Пробел A36: адреса нет — ни полей, ни пустых ячеек: следующая строка формы встаёт сразу под «Моделью»
      :acfa?`<div><label>IP-адрес</label><input id="devManIp" disabled placeholder="${escHtml(i18n("Не нужен для ACFA"))}" data-tip="${escHtml(i18n("Устройство ACFA подключается без IP-адреса и порта"))}"></div>
      <div><label>Порт</label><input id="devManPort" disabled placeholder="${escHtml(i18n("Не нужен для ACFA"))}"></div>`
      :`<div${ma?` class="${modelHidden(m,"port")?"full":"dev-addr3"}"`:""}><label>${ma?escHtml(textOf(ma["x-label"])):handOf(m,"eventsrc")?"Адрес кассы или сервера":"IP-адрес"}</label><input id="devManIp"${bad("ip")} aria-describedby="devManIpErr" value="${escHtml(m.ip)}" placeholder="${escHtml(ma?ma.examples[0]:"192.168.1.100")}" spellcheck="false" autocomplete="off" ${onEv("input",["updateManual","ip",onEv.value])} ${onEv("blur",["manualFieldBlur","ip",onEv.el])} ${onEv("paste",["manualRangePaste",onEv.event])} ${onEv("keydown",["manualFieldKey",onEv.event])}>${manualErrHtml("devManIp",fe.ip)}</div>
      ${handOf(m,"eventsrc")?`<div><label>Сервер</label><select ${onEv("change",["updateManual","server",onEv.value])}><option value="">Выберет система</option>${allocatedServers(wizd.domain).map(x=>`<option value="${x.id}" ${x.id===m.server?"selected":""}>${escHtml(locName(x))}</option>`).join("")}</select></div>`:""}
      ${modelHidden(m,"port")?"":`<div><label>Порт</label><input id="devManPort" type="number" min="1" max="65535"${bad("port")} aria-describedby="devManPortErr" value="${m.port}" ${onEv("input",["updateManual","port",onEv.value])} ${onEv("blur",["manualFieldBlur","port",onEv.el])} ${onEv("keydown",["manualFieldKey",onEv.event])}>${manualErrHtml("devManPort",fe.port)}</div>`}
      ${ma?modelAddrHintsHtml(m):""}`}
      ${gbt?`<div><label>Имя пользователя</label><input disabled placeholder="${escHtml(i18n("Не нужно для GB/T"))}"></div>
      <div><label>Пароль</label><input disabled placeholder="${escHtml(i18n("Не нужно для GB/T"))}"></div>`
      :`${modelHidden(m,"login")?"":`<div><label>Имя пользователя</label><input value="${escHtml(m.user)}" placeholder="Авто" ${onEv("input",["updateManual","user",onEv.value])}></div>`}
      ${modelHidden(m,"password")?"":`<div><label>Пароль</label>${devPassFieldHtml(m.pass,false,"updateManual('pass',this.value)")}</div>`}`}
      ${(()=>{const t=range?"":manualIdTaken(),nt=devIdNoteText(t,false);return`<div class="dev-field"><label class="${nt.err?"dev-id-bad-lb":""}">ID</label><input id="devManId" class="${nt.err?"dev-id-bad":""}" aria-invalid="${nt.err?"true":"false"}" value="${escHtml(range?"":m.identifier)}" placeholder="Авто" ${devIdAttrs(range?i18n("Консоль назначит ID каждому устройству диапазона"):"")} ${range?"readonly disabled":""} ${onEv("input",["manualIdInput",onEv.el])}><p class="dev-id-note${nt.err?" err":""}" aria-live="polite">${escHtml(nt.text)}</p></div>`})()}
      <div><label>Короткое имя</label><input value="${escHtml(m.short)}" placeholder="Авто" ${onEv("input",["updateManual","short",onEv.value])}></div>
      ${handOf(m,"eventsrc")?`<div><label>Название</label><input disabled placeholder="${escHtml(i18n("Авто"))}" data-tip="${escHtml(i18n(EVENTSRC_NAME_HINT))}" aria-describedby="devManNameNote"><p class="dev-id-note" id="devManNameNote">${i18n(EVENTSRC_NAME_HINT)}</p></div>`
      :`<div><label>Название</label><input value="${escHtml(m.name)}" placeholder="По умолчанию" ${onEv("input",["updateManual","name",onEv.value])}></div>`}
      ${camera?`<div><label>Папка</label>${comboGroupHtml(m.group,["updateManual","group"],{inline:false})}</div>
      <div class="dev-c1"><label>Архив</label>${comboArchHtml(m.arch,["updateManual","arch"],{inline:false})}</div>
      <div>${hasLinkedArchive(m.arch)?`<label>Запись</label><select ${onEv("change",["updateManual","record",onEv.value])}><option value="none" ${(!m.record||m.record==="none")?"selected":""}>Нет</option><option value="always" ${m.record==="always"?"selected":""}>Всегда</option><option value="motion" ${m.record==="motion"?"selected":""}>По движению</option><option value="sched" ${m.record==="sched"?"selected":""}>По расписанию</option></select>`:devDisabledFieldHtml("Запись","")}</div>
      ${recShowsSched(m)?`<div class="dev-slot${appear==="sched"?" dev-appear":""}"><label>${i18n("Расписание")}</label>${recSchedFieldHtml(m.recordScheduleId,["updateManual","recordScheduleId"],{cls:""})}</div>`:`<div class="dev-slot off" aria-hidden="true"></div>`}
      ${[["lat","devManLat"],["lon","devManLon"],["azimuth","devManAz"]].map(([k,id])=>`<div${k==="lat"?` class="dev-c1"`:""}><label>${i18n(GEO_LABEL[k])}</label><input id="${id}"${bad(k)} aria-describedby="${id}Err" value="${escHtml(m[k])}" placeholder="${escHtml(i18n("Не задано"))}" inputmode="decimal" autocomplete="off" data-tip="${escHtml(i18n("Ввести градусы. Дробную часть можно отделить точкой или запятой."))}" ${onEv("input",["updateManual",k,onEv.value])} ${onEv("blur",["manualFieldBlur",k,onEv.el])}>${manualErrHtml(id,fe[k])}</div>`).join("")}
      ${m.record==="motion"?`<p class="motion-note">${i18n(camRecRuleOk()&&!autoRulesOn()?"Консоль создаст детектор движения на сервере и правило записи. Камера будет писать, пока детектор видит движение, и ещё 10 секунд после. Предзапись — 3 секунды. Встроенный детектор можно выбрать в карточке камеры, когда устройство ответит.":camRecRuleOk()?"Консоль создаст детектор движения на сервере, а сервер — правило записи. Камера будет писать, пока детектор видит движение, и ещё 10 секунд после. Предзапись — 3 секунды. Встроенный детектор можно выбрать в карточке камеры, когда устройство ответит.":"Консоль создаст детектор движения на сервере. Создать правило записи в «Автоматизации», иначе запись не начнётся.")}</p>`:""}`:""}
      ${modelBlockHtml(m,appear)}
    </div>
  </div>`;
}
function splitCsvLine(line){
  const out=[];let cur="",quote=false;
  for(let i=0;i<line.length;i++){const c=line[i];
    if(c==='"'){quote=!quote;continue}
    if(c==="\\"&&line[i+1]===","){cur+=",";i++;continue}
    if(c===","&&!quote){out.push(cur.trim());cur="";continue}
    cur+=c;
  }
  out.push(cur.trim());return out;
}
function decodeCsvBuffer(buf){
  const b=new Uint8Array(buf);
  if(b.length>=4&&b[0]===0xff&&b[1]===0xfe&&b[2]===0&&b[3]===0){
    const v=new DataView(buf),chars=[];for(let i=4;i+3<b.length;i+=4)chars.push(String.fromCodePoint(v.getUint32(i,true)));return chars.join("");
  }
  if(b.length>=4&&b[0]===0&&b[1]===0&&b[2]===0xfe&&b[3]===0xff){
    const v=new DataView(buf),chars=[];for(let i=4;i+3<b.length;i+=4)chars.push(String.fromCodePoint(v.getUint32(i,false)));return chars.join("");
  }
  return new TextDecoder("utf-8").decode(b).replace(/^\uFEFF/,"");
}
// Производитель без учёта регистра и пробелов: «hik vision» — «Hikvision». Так сверяют производителя из любого источника
function vendorKey(v){return String(v||"").replace(/\s+/g,"").toLowerCase()}
function vendorKnownName(v){const k=vendorKey(v);return k?Object.keys(DEVICE_MODELS).find(x=>vendorKey(x)===k)||"":""}
function vendorNorm(v){return vendorKnownName(v)||v}
function csvColMapFromHeader(headerCols){
  const map={};
  headerCols.forEach((h,i)=>{const key=CSV_HEADER_TO_KEY[String(h||"").trim().toLowerCase()];if(key!=null&&map[key]==null)map[key]=i});
  return map;
}
// Есть заголовок — столбец только по заголовку: номер столбца годится лишь файлу без заголовка
function csvPick(cols,map,key,fallback){
  if(map)return map[key]!=null?cols[map[key]]??"":"";
  return fallback!=null?cols[fallback]??"":"";
}
function csvRowFrom(cols,index,colMap){
  const legacy=!colMap||colMap.ip==null;
  const ip=legacy?cols[0]:csvPick(cols,colMap,"ip",0);
  const port=legacy?cols[1]:csvPick(cols,colMap,"port",1);
  const vendor=legacy?cols[2]:csvPick(cols,colMap,"vendor",2);
  const model=legacy?cols[3]:csvPick(cols,colMap,"model",3);
  const user=legacy?cols[4]:csvPick(cols,colMap,"user",4);
  const pass=legacy?cols[5]:csvPick(cols,colMap,"pass",5);
  const identifier=legacy?(cols[6]||""):csvPick(cols,colMap,"identifier",6);
  // Файл без заголовка: до 13 столбцов — порядок Axxon One (…, ID, «Имя объекта», широта, долгота, азимут, архив, режим записи),
  // 14 и больше — порядок консоли: «Короткое имя» после ID, в конце «Папка» и «Адрес RTSP».
  // Пустые ячейки после 13-й (лишняя запятая в конце строки) порядок не меняют
  let len=cols.length;while(len>13&&!String(cols[len-1]||"").trim())len--;
  const ao=legacy&&len<=13;
  const L=(aoIdx,conIdx)=>(ao?cols[aoIdx]:cols[conIdx])??"";
  const shortName=legacy?(ao?"":L(7,7)):csvPick(cols,colMap,"short",7);
  const name=legacy?L(7,8):csvPick(cols,colMap,"name",8);
  const lat=legacy?L(8,9):csvPick(cols,colMap,"lat",9);
  const lon=legacy?L(9,10):csvPick(cols,colMap,"lon",10);
  let azimuth=legacy?L(10,11):csvPick(cols,colMap,"azimuth",11);
  let archiveName=legacy?L(11,12):csvPick(cols,colMap,"archive",12);
  let recordName=legacy?L(12,13):csvPick(cols,colMap,"record",13);
  // Пример в справке Axxon One теряет одну запятую: на столбец меньше, в последнем режим записи.
  // Число перед ним — азимут (пропала запятая архива), иначе — архив (пропала запятая азимута)
  const recAt=legacy?(ao?12:-1):colMap.record;
  const azAt=legacy?(ao?10:-1):colMap.azimuth;
  if(recAt>0&&azAt===recAt-2&&(legacy||colMap.archive===recAt-1)&&cols.length===recAt&&csvRecordKey(cols[recAt-1])){
    recordName=cols[recAt-1];
    const prev=String(cols[recAt-2]??"").trim();
    if(/^-?\d+(\.\d+)?$/.test(prev)){azimuth=prev;archiveName=""}else{archiveName=prev;azimuth=""}
  }
  const groupName=legacy?(ao?"":L(14,14)):csvPick(cols,colMap,"group");
  const rtspUrl=String(legacy?(ao?"":L(15,15)):csvPick(cols,colMap,"rtspUrl")||"").trim();
  const row={id:"csv"+index,ip,port:+port||gbtDefPort(vendor),vendor,model,user,pass,identifier,short:shortName,name,lat,lon,azimuth,arch:"",record:"motion",group:"",rtspUrl,errors:[],skipImport:false};
  if(!csvRowHasImportRequired(row)){row.skipImport=true;return row;}
  const kind=inferCsvDeviceKind(row);
  if(!row.name)row.name=kind.channels?i18n("RTSP-регистратор"):handOf(kind,"ipsrv")?(row.model||"IP-сервер"):`Камера ${ip||index}`;
  const errors=row.errors;
  // Регистр в файле — не ошибка. Производитель или модель вне списка — предупреждение: строку поправят в плане
  row.warns=[];
  const known=vendorKnownName(vendor);
  if(known)row.vendor=known;
  const ck=rowKind(row);
  if(!handOf(kind,"ipsrv")&&!rtspUrl){
    if(isRtspVendor(row.vendor))row.warns.push("нет адреса RTSP");
    else if(vendor&&!catalogHas(ck,vendor)&&!(known&&catalogHas(ck,known))&&catalogVendors(ck).length)row.warns.push("производителя нет в списке");
    else if(known&&model&&catalogModels(ck,known).length&&!catalogModels(ck,known).includes(model))row.warns.push("модели нет в справочнике");
  }
  if(identifier&&identifier!=="Авто"&&!/^[A-Za-z0-9_]+$/.test(identifier))errors.push("некорректный ID");
  if(legacy&&cols.length<4)errors.push("недостаточно столбцов");
  const a=arch.find(x=>x.name===archiveName||x.id===archiveName);
  if(a&&!archMainOk(a))errors.push("камера не может писать в это хранилище");
  else if(a&&!wizArchList().includes(a))errors.push("архив другого домена или сервера");
  row.arch=a&&wizArchList().includes(a)?a.id:"";
  row.record=csvRecordKey(recordName)||(row.arch?"motion":"none");
  row.group=resolveGroupIdFromName(groupName);
  if(groupName&&!row.group)errors.push("неизвестная группа");
  return row;
}
function parseCsvDeviceRows(text){
  const lines=text.split(/\r?\n/).filter(x=>x.trim());
  if(!lines.length)return[];
  const first=splitCsvLine(lines[0]);
  const colMap=csvColMapFromHeader(first);
  const hasHeader=colMap.ip!=null||/^ip[- ]?адрес/i.test(String(first[0]||""));
  const dataLines=hasHeader?lines.slice(1):lines;
  const map=hasHeader?colMap:null;
  const rows=dataLines.map((line,i)=>csvRowFrom(splitCsvLine(line),i+1,map)),seen=new Set();
  rows.forEach(r=>{
    if(r.skipImport)return;
    const k=planAddrKey(r,"");
    if(seen.has(k))r.errors.push("адрес повторяется в файле");else seen.add(k);
  });
  return rows;
}
function csvImportableRows(rows){return rows.filter(r=>!r.skipImport&&!r.errors.length&&!r.added&&!r.planned)}
async function handleCsvFiles(files){
  const file=files&&files[0];if(!file)return;
  wizd.csvName=file.name;wizd.csvError="";
  try{
    const text=decodeCsvBuffer(await file.arrayBuffer());
    wizd.csvRows=parseCsvDeviceRows(text);
    if(!wizd.csvRows.length)wizd.csvError="Файл не содержит данных";
  }catch(e){wizd.csvRows=[];wizd.csvError="Не удалось прочитать CSV-файл"}
  // Новый файл — новый выбор: поиск и отметки прежнего к нему не относятся
  Object.assign(wizd,{csvSel:new Set(),csvFilter:"",csvSelOnly:false,csvFiltPop:false,csvStatuses:{ok:true,manual:true,bad:true}});
  renderDeviceWizard();
  devListToTop();
}
function csvDrop(e){e.preventDefault();e.currentTarget.classList.remove("over");handleCsvFiles(e.dataTransfer.files)}
function downloadCsvExample(){
  const sample=buildDeviceCsvText([
    {ip:"192.168.1.101",port:"80",vendor:"Hikvision",model:"DS-2CD2143G2",user:"admin",pass:"password",identifier:"16",short:"1",name:"Камера 101",lat:"53.212558",lon:"50.204991",azimuth:"0",archive:arch[0]?.name||"Архив офиса",record:"По движению",group:"Входы"},
    {ip:"192.168.1.200",port:"80",vendor:"Hikvision",model:"DS-7716NI-I4/16P",user:"admin",pass:"password",identifier:"",short:"nvr1",name:"NVR офис",lat:"53.21",lon:"50.20",azimuth:"",archive:"",record:"Нет",group:""},
    {ip:"192.168.1.210",port:"554",vendor:"RTSP",model:"8_channel_device",user:"admin",pass:"password",identifier:"",short:"dvr1",name:"DVR склад",lat:"",lon:"",azimuth:"",archive:"",record:"Нет",group:"",rtspUrl:"rtsp://192.168.1.210:554/ch{канал}"},
  ]);
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([sample],{type:"text/csv;charset=utf-8"}));a.download="devices-example.csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
// Узел одной строки файла: регистратор с каналами или камера
// mode — «current» для плана; без него режим берётся из окна, как делал прежний импорт
function csvDeviceNode(r,s,disabled,mode){
  const kind=inferCsvDeviceKind(r);
  let n;
  if(handOf(kind,"ipsrv")){
    n=deviceIpsrvNodeFromCsvRow(r,s);
    if(kind.channels){
      n.model=rtspChannelModel(kind.channels);   // консоль берёт не больше 64 каналов: модель называет то же число
      n.devices=rtspChannelCams(n.id,rtspChannelUrls({rtsp:r.rtspUrl},kind.channels),{short:r.short,arch:r.arch,rec:recKey(r),sched:r.recordScheduleId});
    }
    else autopopulateIpsrvChildren(n);
  }else n=deviceNodeFromData({...r,type:"camera"},s,{...(mode?{configMode:mode}:{}),...(disabled?{disabled:true}:{})});
  if(disabled)n.enabled=false;
  if(mode&&handOf(s,"server"))setDevServer(n,s.id);   // регистратор из файла тоже встаёт на сервер строки
  return n;
}
// Подсветка зоны, над которой тащат файл
function dropOver(el,on){el.classList.toggle("over",on)}
// Что есть в файле: готово, поправят в плане, в план не пойдёт. Значки — те же, что у найденных в сети
const CSV_STATUS_LABELS={ok:"Готово",manual:"Поправить в плане",bad:"Ошибка или пропуск"};
function csvRowKind(r){return r.skipImport||r.errors.length?"bad":r.warns?.length?"manual":"ok"}
function csvVisibleRows(){
  const q=(wizd.csvFilter||"").trim().toLowerCase(),ws=q?queryWords(q):[],only=wizd.csvSelOnly&&csvPickedRows().length>0;
  return wizd.csvRows.filter(r=>{
    if(!wizd.csvStatuses[csvRowKind(r)])return false;
    if(only&&!wizd.csvSel.has(r.id))return false;
    return!q||deviceFilterMatch(r,ws)||[r.identifier,r.short,r.rtspUrl].some(v=>String(v||"").toLowerCase().includes(q));
  });
}
// В план уходят отмеченные, в том числе скрытые поиском: кнопка считает именно их
function csvPickedRows(){return csvImportableRows(wizd.csvRows).filter(r=>wizd.csvSel.has(r.id))}
function csvSelChanged(){
  if(!csvPickedRows().length)wizd.csvSelOnly=false;
  renderDeviceWizard();
}
function toggleCsvRow(id,on){
  if(on)wizd.csvSel.add(id);else wizd.csvSel.delete(id);
  csvSelChanged();
}
function toggleCsvAll(on){
  csvImportableRows(csvVisibleRows()).forEach(r=>{if(on)wizd.csvSel.add(r.id);else wizd.csvSel.delete(r.id)});
  csvSelChanged();
}
function toggleCsvSelOnly(){wizd.csvSelOnly=!wizd.csvSelOnly&&csvPickedRows().length>0;renderDeviceWizard()}
function setCsvFilter(v){wizd.csvFilter=v;typeLater("wcsv",late=>wizFiltPaint("csvFilter",late),!String(v||"").trim())}
// Фильтр списка мастера — перерисовка после паузы в наборе (typeLater); курсор — на место, если человек из поля не ушёл
function wizFiltPaint(id,late){
  if(late&&!wizOpen()&&!wizardInlineHost())return;   // мастер закрыли, пока ждали паузы
  const back=typeFocused(late,"#"+id),pos=back?document.activeElement?.selectionStart:null;
  renderDeviceWizard();
  const el=back&&document.getElementById(id);if(el){el.focus();if(pos!=null)el.setSelectionRange(pos,pos)}
}
function setCsvStatus(k,v){wizd.csvStatuses[k]=v;renderDeviceWizard()}
function toggleCsvFiltPop(e){e.stopPropagation();wizd.csvFiltPop=!wizd.csvFiltPop;renderDeviceWizard()}
function csvSyncAll(){
  const el=document.getElementById("csvSelectAll");if(!el)return;
  const vis=csvImportableRows(csvVisibleRows()),n=vis.filter(r=>wizd.csvSel.has(r.id)).length;
  el.checked=vis.length>0&&n===vis.length;
  el.indeterminate=n>0&&n<vis.length;
}
function csvFilterFieldHtml(picked){
  const q=wizd.csvFilter||"",st=wizd.csvStatuses,open=!!wizd.csvFiltPop,hot=!st.ok||!st.manual||!st.bad,on=wizd.csvSelOnly&&picked>0;
  const focusText=on?"Показать все строки файла":`Показать только выбранные (${picked})`;
  return`<div class="dev-sq-wrap" id="csvFiltWrap">
    <div class="sq">
      <span class="sq-lead" aria-hidden="true">${lu("search")}</span>
      <input id="csvFilter" value="${escHtml(q)}" placeholder="${i18n("Поиск в файле")}" aria-label="${i18n("Поиск в файле")}" ${onEv("input",["setCsvFilter",onEv.value])} autocomplete="off">
      <button type="button" class="sq-clear ${q.trim()?"":"hide"}" data-tip="Очистить" ${onEv("click",["setCsvFilter",""])}>${lu("x")}</button>
      <span class="sq-focus-wrap ${picked?"":"is-reserved"}"><button type="button" class="sq-focus ${on?"on":""}" id="csvFocusBtn" data-tip="${focusText}" aria-label="${focusText}" aria-pressed="${on}" ${onEv("click",["toggleCsvSelOnly"])} ${picked?"":"disabled tabindex=\"-1\""}>${deviceFocusIconSvg()}</button></span>
      <span class="sq-focus-wrap sq-filt-wrap"><button type="button" class="sq-focus ${open?"on":""} ${hot?"hot":""}" id="csvFiltBtn" data-tip="Фильтры${hot?" — применены":""}" aria-pressed="${open}" ${onEv("click",["toggleCsvFiltPop",onEv.event])}>${lu("funnel")}</button></span>
    </div>
    <div class="dev-filt-pop ${open?"open":""}" id="csvFiltPop" ${onEv("click",onEv.stop)}><div class="dev-statuses">${Object.entries(CSV_STATUS_LABELS).map(([k,n])=>`<label><input type="checkbox" ${st[k]?"checked":""} ${onEv("change",["setCsvStatus",`${k}`,onEv.checked])}><span class="dev-dot ${k}"></span>${i18n(n)}</label>`).join("")}</div></div>
  </div>`;
}
function csvRowHtml(r){
  const can=csvImportableRows([r]).length>0;
  const st=r.added?`${i18n("Добавлено")} · <button class="lk lk-act" ${onEv("click",["goAddedDevice",`${r.addedId}`])}>${i18n("Перейти")}</button>`:r.planned?`${i18n("В плане")} · <button class="lk lk-act" ${onEv("click",["planRemove",`${r.planned}`])}>${i18n("Убрать")}</button>`:r.skipImport?i18n("Пропуск (отчёт)"):r.errors.length?`<span class="csv-error">${r.errors.join(", ")}</span>`:r.warns?.length?`${i18n("Готово")} · ${escHtml(r.warns.join(", "))}: ${i18n("исправить в плане")}`:i18n("Готово");
  const cls=r.added||r.planned?"ok":r.skipImport?"":r.errors.length?"err":"ok";
  const why=i18n(r.added?"Уже добавлено":r.planned?"Уже в плане":can?"":"Консоль не добавит эту строку в план");
  return`<tr class="${cls}"><td class="csv-chk"><input type="checkbox" aria-label="Выбрать ${escHtml(r.ip||r.name||r.id)}" ${wizd.csvSel.has(r.id)&&can?"checked":""} ${can?"":`disabled data-tip="${why}"`} ${onEv("change",["toggleCsvRow",`${r.id}`,onEv.checked])}></td><td>${escHtml(r.id.replace("csv",""))}</td><td>${escHtml(r.ip||"—")}:${r.port}</td><td>${escHtml(r.vendor||"—")}</td><td>${escHtml(r.model||"—")}</td><td>${escHtml(r.name||"—")}</td><td>${st}</td></tr>`;
}
function csvListHtml(){
  const all=wizd.csvRows,vis=csvVisibleRows(),picked=csvPickedRows().length,avail=csvImportableRows(vis).length;
  const valid=csvImportableRows(all).length,skipped=all.filter(r=>r.skipImport).length;
  return`<div class="csv-drop csv-file" ${onEv("dragover",onEv.prevent,["dropOver",onEv.el,true])} ${onEv("dragleave",["dropOver",onEv.el,false])} ${onEv("drop",["csvDrop",onEv.event])}>
    <span class="csv-file-name">${escHtml(wizd.csvName)} · ${i18n("строк")}: ${all.length} · ${i18n("можно добавить")}: ${valid}${skipped?` · ${i18n("пропуск")}: ${skipped}`:""}</span>
    <label class="btn s" style="display:inline-flex">${i18n("Другой файл")}<input type="file" accept=".csv,text/csv" ${onEv("change",["handleCsvFiles",onEv.files])}></label>
  </div>
  <div class="dev-search-head"><div class="dev-toolbar"><div class="dev-toolbar-row">
    <input type="checkbox" id="csvSelectAll" aria-label="Выбрать все строки файла" ${avail?"":"disabled"} ${onEv("change",["toggleCsvAll",onEv.checked])}>
    <span class="dev-list-head-spacer" aria-hidden="true"></span>
    ${csvFilterFieldHtml(picked)}
    <div class="dev-toolbar-actions"><button type="button" class="btn pri s" id="csvToPlan" ${onEv("click",["planAddCsv"])} ${picked?"":`disabled data-tip="${i18n("Отметить строки в списке")}"`}>${i18n("В план")} (${picked})</button></div>
  </div></div></div>
  ${vis.length?`<div class="csv-preview dev-results-scroll"><table><thead><tr><th class="csv-chk"></th><th>${i18n("Строка")}</th><th>${i18n("IP:порт")}</th><th>${i18n("Производитель")}</th><th>${i18n("Модель")}</th><th>${i18n("Название")}</th><th>${i18n("Статус")}</th></tr></thead><tbody>${vis.map(csvRowHtml).join("")}</tbody></table></div>`:`<div class="dev-empty">${i18n("Ничего не найдено")}</div>`}`;
}
function deviceCsvHtml(){
  if(wizd.csvRows.length)return`${deviceArchiveWarning()}${wizd.csvError?`<div class="nt err">${wizd.csvError}</div>`:""}${csvListHtml()}`;
  return `${deviceArchiveWarning()}<div class="csv-drop" ${onEv("dragover",onEv.prevent,["dropOver",onEv.el,true])} ${onEv("dragleave",["dropOver",onEv.el,false])} ${onEv("drop",["csvDrop",onEv.event])}>
    <b>Перетащите CSV-файл сюда</b><p class="sub">или выберите файл. Поддерживаются UTF-8 BOM и UTF-32 BOM.</p>
    <label class="btn pri" style="display:inline-flex;color:var(--one-accent-on)">Выбрать CSV<input type="file" accept=".csv,text/csv" ${onEv("change",["handleCsvFiles",onEv.files])}></label>
    <button type="button" class="btn" ${onEv("click",["downloadCsvExample"])}>Скачать пример</button>
    <p class="sub" style="margin:10px 0 0">Обязательны для импорта: IP-адрес, производитель, модель. Строки без них — отчёт (камеры под IP-сервером: пустые IP/производитель/модель, в ID — «3/1»: ID сервера / номер видеоканала). IP-сервер импортируется одной строкой.</p>
  </div>${wizd.csvError?`<div class="nt err">${wizd.csvError}</div>`:""}`;
}
function renderDeviceWizardFooter(){
  const df=document.querySelector("#wiz .df"),foot=document.getElementById("wizFoot"),wb=document.getElementById("wb"),wn=document.getElementById("wn"),fr=document.getElementById("wizFootR");
  if(!df||!foot||!wb||!wn)return;
  const step=wizd.planStep||0,n=addPlan.rows.length+addPlan.links.length;
  df.style.display="";
  const warn=step?planWarnText():"";
  foot.textContent=warn||n?(warn||`${i18n("В плане")}: ${n}`):addPlan.added.length?`${i18n("Добавлено")}: ${addPlan.added.length}`:i18n("Отметить устройства и нажать «В план»");
  wb.style.display=step?"":"none";wb.textContent=i18n("Назад");
  wn.style.display=step?"none":"";wn.textContent=i18n("Далее");wn.disabled=!n&&!addPlan.added.length;
  fr.innerHTML=step?`<span id="planFoot" class="wz-plan-ft">${planFootHtml()}</span>`:"";
}
// Нижняя строка вкладок «В сети» и «По адресу»: признак «Отправлять настройки устройству» и «В план». Форма «По адресу»
// прокручивается, а строка под ней остаётся на месте: кнопка видна всегда. У RTSP и ACFA признака нет
function devFoundToPlanBtnHtml(){
  const n=devSelectedCount();
  return`<button type="button" class="btn pri" id="foundToPlan" ${onEv("click",["planAddFound"])} ${n?"":`disabled data-tip="${i18n("Отметить устройства в списке")}"`}>${i18n("В план")} (${n})</button>`;
}
function devFootHtml(){
  const search=wizd.deviceTab==="search",m=wizd.manual;
  const hasSw=search||!(manualIsRtsp(m)||handOf(m,"acfa")),on=wizd.streamsMode==="console";
  return`<div class="plan-left-ft dev-footer-manual dev-foot-col"><div class="dev-foot-row">${search?deviceFoundProfileHtml():deviceAddParamsHtml()}${hasSw?streamsSwHtml(on,["wizSendToggle"],{key:"wiz"}):""}${search?devFoundToPlanBtnHtml():manualToPlanBtnHtml("manualToPlan")}</div>${hasSw?streamsHintHtml(on):""}</div>`;
}
// Список прокручивается сам, а строка управления над ним остаётся на месте; форма и пустая вкладка файла прокручиваются целиком
function devWrapCls(){return wizd.deviceTab==="search"||(wizd.deviceTab==="csv"&&wizd.csvRows.length)?"":" dev-wrap-scroll"}
// Панель найденных устройств живёт в двух местах: в ящике мастера и на
// основной панели, когда выбран узел «Найденные». Разметка одна и та же —
// иначе два экрана начнут расходиться в мелочах, а чинить придётся оба.
function wizardInlineHost(){
  const el=document.getElementById("foundPanel");
  if(!el)return null;
  return document.getElementById("wiz")?.classList.contains("open")?null:el;
}
function renderDeviceWizardInline(host){
  planRemark();
  const body=wizd.deviceTab==="manual"?deviceManualHtml():wizd.deviceTab==="csv"?deviceCsvHtml():deviceSearchHtml();
  const st=viewState(host);
  host.innerHTML=`<div class="dev-wrap${devWrapCls()}">${planServerBarHtml()}${body}</div>`;
  restoreView(host,st);
  csvSyncAll();
  const allCb=document.getElementById("devSelectAll");
  if(allCb){
    const selectable=selectableDeviceResults();
    const selected=selectable.filter(r=>wizd.devSelected.has(r.id)).length;
    allCb.checked=selectable.length>0&&selected===selectable.length;
    allCb.indeterminate=selected>0&&selected<selectable.length;
  }
  const foot=document.getElementById("foundFoot");
  if(foot)foot.innerHTML=foundFootHtml();
  document.removeEventListener("mousedown",onDeviceFiltOutside);
  if(wizd.devFiltPop||wizd.csvFiltPop||wizd.modePop||wizd.devFieldsPop)document.addEventListener("mousedown",onDeviceFiltOutside);
}
// На панели «Найденных» вкладок нет: вернуться из формы к поиску в сети можно ссылкой
function devTabBackHtml(){
  return can("startDiscovery")?`<button type="button" class="lk lk-act" ${onEv("click",["setDeviceTab","search"])}>← В сети</button>`:"";
}
function foundFootHtml(){
  if(wizd.deviceTab!=="search")
    return`${devTabBackHtml()}
      <span style="flex:1"></span>
      ${wizd.deviceTab==="manual"?manualToPlanBtnHtml(""):""}`;
  // Управление списком — в его же строке; внизу — признак и «В план», как в ящике мастера
  return devFootHtml();
}
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({changeManualChannels,changeManualInputs,changeManualType,changeManualVendor,csvDrop,
  detectManualModel:function(...a){return detectManualModel.apply(this,a)},devSendKey,downloadCsvExample,dropOver,
  foundIdInput,gbtUseRef,geoBlur,goAddedDevice,handleCsvFiles,manualFieldBlur,manualFieldKey,manualIdInput,
  manualRangePaste,planIdInput,planSendToggle,planSetMode,rowKind,setCsvFilter,setCsvStatus,setFoundMode,
  setManualIpMode,toggleCsvAll,toggleCsvFiltPop,toggleCsvRow,toggleCsvSelOnly,toggleDeviceSelected,
  toggleDevPassVisibility,toggleSelectAllVisible,updateManual,updateManualChannelUrl,wizSendToggle});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {CHEV_BTN,CSV_HEADER_TO_KEY,csvRecordKey,DEV_VIEW_MODES,DEVICE_CATALOG,DEVICE_MODELS,DEVICE_STATUS_LABELS,i18n,
  ic,isDefaultDeviceName,LB,locName,lu,onEv,onFn,onListen,onReg,open,typeFocused,typeLater} from "./boot.js";
import {can,canAdd,DET_KIND_RU,handCam,handOf,kindAction,kindActionOn,kindHasProp,KINDS,NORM_RU,propLabel,sfEntries,
  sfFieldHtml,sfWidget,textOf,typeIn,unitsAll} from "./data-kinds.js";
import {problemText} from "./schema-forms.js";
import {arch,archMainOk,bindArchServer,SERVER_DOMAIN,setDevServer} from "./system-model.js";
import {cam,find,ipsrvBaseIdentifier,ipsrvCameraVideoChannel,ipsrvOwnerNode,walk} from "./automation-server.js";
import {allocatedServers,intToIp,ipToInt,openNode} from "./net-poll.js";
import {escHtml,queryWords,toast,wizOpen} from "./nav-toasts.js";
import {fs,hwFlashLanding,restoreView,viewState} from "./tree.js";
import {vis} from "./tree-slices.js";
import {plural} from "./pager.js";
import {buildDeviceCsvText,resolveGroupIdFromName} from "./tables.js";
import {drvSolve} from "./devices.js";
import {cvSrvOk} from "./video.js";
import {posDrivers} from "./server-props.js";
import {schById} from "./schedules-modes.js";
import {taken} from "./access-groups.js";
import {addressDeviceDuplicate,closeWizard,configuredDevices,deviceArchiveWarning,deviceTarget,deviceTemplates,
  deviceViewMode,devListToTop,wizd,ws} from "./journal.js";
import {devClock,devErrSentence,devFilterBlockHtml,devFilterHot,deviceAddModes,deviceAddParamsHtml,deviceFilterMatch,
  deviceSearchWhereHtml,deviceSelectedOnlyActive,devRowActions,devSearchEta,foundModelField,foundVendorField,
  hasLinkedArchive,lanArchFixed,listDeviceResults,onDeviceFiltOutside,visibleDeviceResults,
  wizArchList} from "./found-filter.js";
import {autoRulesOn,camRecRuleOk,recordModeLabel,recSchedules} from "./storage.js";
import {comboArchHtml,comboGroupHtml,comboModelHtml,comboVendorHtml} from "./combo.js";
import {acfaServerOn,addPlan,planAddrKey,planByPid,planEdit,planFindByAddr,planFootHtml,planIdTaken,planIsCam,
  planIsRtsp,planRemark,planRender,planRepaint,planRowChannels,planServerBarHtml,planServerId,planSetField,planTouch,
  planWarnText,rtspUrlsHintHtml} from "./device-plan.js";
import {manualRendering,renderDeviceWizard} from "./add-wizard.js";
export {addrScheme,autopopulateIpsrvChildren,catalogHas,catalogModels,catalogOf,catalogVendors,changeManualChannels,
  changeManualInputs,changeManualType,changeManualVendor,clearDeviceSelection,cloneIpsrvChildDevices,
  CSV_STATUS_LABELS,csvColMapFromHeader,csvDeviceNode,csvDrop,csvFilterFieldHtml,csvImportableRows,csvListHtml,
  csvPick,csvPickedRows,csvRowFrom,csvRowHasImportRequired,csvRowHtml,csvRowKind,csvSelChanged,csvSyncAll,
  csvVisibleRows,decodeCsvBuffer,detectManualModel,detectManualModelSet,DEV_ID_MAX,DEV_ID_RULE,devCardFieldHtml,
  devDisabledFieldHtml,devFootHtml,devFoundMode,devFoundToPlanBtnHtml,deviceCsvHtml,deviceFieldsBtnHtml,
  deviceFilterFieldHtml,deviceFocusIconSvg,deviceFoundProfileHtml,deviceHeadActionsHtml,deviceIdentifierPreview,
  deviceIdentifierValue,deviceIpsrvNodeFromCsvRow,deviceListStatusHtml,deviceManualHtml,deviceNodeFromData,
  deviceResultCard,deviceSearchHtml,deviceSearchRefreshBtn,devIdAttrs,devIdClean,devIdFilter,devIdMark,devIdNoteText,
  devPassFieldHtml,devPassIconSvg,devPassToggleBtn,devSelectedCount,devSendFocused,devSendKey,devSendRefocus,
  devTabBackHtml,devWrapCls,discoveredDeviceCount,downloadCsvExample,dropOver,EVENTSRC_NAME_HINT,foundDeviceTypeLabel,
  foundFootHtml,foundIdInput,foundIdTaken,foundRecordFieldHtml,foundRecordOptions,GBT_ONE_SIP,GBT_PORT,GBT_WAIT,
  gbtBlock,gbtCounts,gbtDefPort,gbtFormSid,gbtIpOk,gbtIssue,gbtKey,gbtLoadSeq,gbtNoteHtml,gbtNotePaint,gbtParse,
  gbtPeersLoad,gbtPeersPending,gbtRef,gbtUseRef,GEO_KEYS,GEO_LABEL,GEO_LIM,GEO_ROW_ERR,geoApply,geoBad,geoBlur,geoErr,
  geoInputHtml,geoKindOk,geoMark,geoRowErr,geoStr,goAddedDevice,handleCsvFiles,identifierTaken,inferCsvDeviceKind,
  INPUTS_MAX,inputSensors,inputsErr,inputsNote,inputsOf,inputsRaw,IP_RANGE_MAX,ipv4Num,ipv4Str,isAutoIdentifier,
  isGbtVendor,isRtspVendor,manualAddrChecked,manualCheckPaint,manualErrHtml,manualFieldBlur,manualFieldErrors,
  manualFieldKey,manualHostOk,manualIdInput,manualIdTaken,manualIpModeHtml,manualIsGbt,manualIsRange,manualIsRtsp,
  manualNode,manualNormIp,manualNormPort,manualPlanBlocked,manualRangeAllowed,manualRangeIps,manualRangePaste,
  manualRangeSumHtml,manualShowAll,manualShownErrors,manualToPlanBtnHtml,manualToPlanState,MODEL_CORE,modelAddr,
  modelAddrHintsHtml,modelAddrWarn,modelBase,modelBlockHtml,modelChanged,modelChannelCams,modelChannelsFieldHtml,
  modelChannelsNote,modelChannelsOn,modelCondMemo,modelConds,modelFields,modelHidden,modelInputsFieldHtml,
  modelInputsOn,modelMemo,modelNoAddr,modelNoCreds,modelNodeProps,modelPortSync,modelReset,modelSchema,
  modelServerName,modelSolveProps,modelSwitchHtml,modelSwitchText,modelWarnHtml,modelWarnText,nextDeviceIdentifier,
  parseCsvDeviceRows,planHasProfile,planHasStreams,planIdBad,planIdInput,planSendToggle,planSetMode,
  planStreamsDefault,posVendorSelectHtml,recApply,recKey,recSchedFieldHtml,recShowsSched,renderDeviceWizardFooter,
  renderDeviceWizardInline,resolveBulkName,rowKind,RTSP_CH_MAX,RTSP_CH_RE,rtspChannelCams,rtspChannelModel,
  rtspChannelsHtml,rtspChannelsOf,rtspChannelUrl,rtspChannelUrls,rtspChPreview,rtspModelChannels,schOk,
  selectableDeviceResults,selectAllDeviceResults,selectedDeviceResults,setCsvFilter,setCsvStatus,setFoundMode,
  setManualIpMode,splitCsvLine,streamsApply,streamsHintHtml,streamsSwHtml,toggleCsvAll,toggleCsvFiltPop,toggleCsvRow,
  toggleCsvSelOnly,toggleDeviceSelected,toggleDevPassVisibility,toggleSelectAllVisible,updateManual,
  updateManualChannelUrl,vendorKey,vendorKnownName,vendorNorm,wizardInlineHost,wizFiltPaint,wizSendToggle};
