// ── Карточка встроенного хранилища (vms.edge/1) ──
// Ручной экран «storage» (карта или диск устройства): вкладки «Репликация» — постоянная репликация, кадры, общий архив,
// правила, которые забирают записи, состояние и камеры регистратора — и «Хранилище» — имя, объём, когда писать, камера.
// Модель встроенных хранилищ и репликации (edgeRep, edgePatch, edgeCams, edgeOwner, EDGE_TYPES…), вкладка архива
// «Встроенные хранилища» (edgeArchHtml — её зовёт cards/vms.archive.js, Р2) и шаблоны правил — в ядре. Из ядра карточка
// берёт только имена tools/cards_api.json (долг — tools/cards.allow.json); ядро обращается к ней только через
// cardRegister в конце файла. Без этого файла встроенное хранилище показывает форма по схеме.
// ── Карточка встроенного хранилища: Типы хранилищ — как в Axxon One ──
function gbStr(n){n=Math.max(1,Math.round(Number(n)||0));return n>=1024?fmtTb(n/1024):n+" "+i18n("ГБ")}
// ── Карточка встроенного хранилища: Метки серверов и тревожные виды ──
function storageSet(id,k,v){const n=find(id)?.n;if(!n)return;n[k]=k==="size"?gbStr(v):v;setD(true);if(k!=="size")gear()}
// ── Карточка встроенного хранилища: Прореживание кадров при репликации ──
// Полоса за 4 минуты: 120 делений по 2 секунды, в каждом один опорный кадр. a — все кадры деления, k — только опорный, s — ничего
function edgeSkipStripHtml(o){
  const cells=[];for(let i=0;i<120;i++){const c=o.n===0?"a":o.n===2||(i*2)%o.n===0?"k":"s";cells.push(`<i class="es-${c}"></i>`)}
  return`<span class="es-strip" aria-hidden="true">${cells.join("")}</span>`;
}
function edgeSkipHtml(st){
  const o=edgeSkip(st),edgeRw=canWrite(st,"replication"),dis=edgeRw?"":"disabled";
  const sel=`<div class="es-row"><label for="esSel">${i18n("Какие кадры забирать")}</label><select id="esSel" ${dis} ${edgeRw?onEv("change",["edgeSkipSet",st.id,onEv.value]):""}>${EDGE_SKIP_OPTS.map(x=>`<option value="${x.id}" ${x.id===o.id?"selected":""}>${i18n(x.name)}</option>`).join("")}</select></div>`;
  return`${sel}
    <div class="es-viz">${edgeSkipStripHtml(o)}<div class="es-scale"><span>${i18n("0 с")}</span><span>${i18n("2 мин")}</span><span>${i18n("4 мин")}</span></div>
      <div class="er-legend"><span><i class="es-a"></i>${i18n("все кадры")}</span><span><i class="es-k"></i>${i18n("только опорный кадр")}</span><span><i class="es-s"></i>${i18n("кадров нет")}</span><span class="sub">${i18n("Одно деление равно 2 секундам.")}</span></div></div>
    <div class="nt er-what" data-skip-summary><b>${i18n("Что попадёт в архив.")}</b> ${i18n(o.what)}${o.n?` ${i18n("Сервер не меняет записи, которые уже забрал.")}`:""}</div>`;
}
// Карточка «Что забирать»: общее для всех способов — кадры, проверки устройства и куда каждый способ кладёт записи
function edgeSharedHtml(st){
  const w=edgeWord(st),p=edgeRep(st),a=archById(p.arch),cams=edgeCams(st),noMain=cams.filter(c=>!c.arch).length,edgeRuleList=edgeRulesOn()?edgeRulesFor(st):[];
  const scope=`<div class="es-scope"><span>${i18n("Настройка действует на все способы ниже:")}</span><span class="es-chip">${i18n("Постоянная репликация")}</span><span class="es-chip">${i18n("По правилам")}</span><span class="es-chip">${i18n("Вручную")}</span></div>`;
  const where=[["Постоянная репликация",p.type==="all"?escHtml(a?locName(a):"—"):`<span class="sub">${i18n("выключена")}</span>`],
    ["По правилам",edgeRuleList.length?i18n("архив, который задаёт действие правила"):`<span class="sub">${i18n("правил нет")}</span>`],
    ["Вручную",`${i18n("основной архив каждой камеры")}${noMain?` <span class="sub">${i18n("Камер без основной записи:")} ${noMain}.</span>`:""}`]];
  const tbl=`<table class="er-tbl es-where"><colgroup><col style="width:38%"><col></colgroup><thead><tr><th>${i18n("Способ")}</th><th>${i18n("Куда сервер кладёт записи")}</th></tr></thead><tbody>${where.map(([k,v])=>`<tr><td>${i18n(k)}</td><td>${v}</td></tr>`).join("")}</tbody></table>`;
  return`${scope}<p class="sub">${i18n("Сервер забирает записи")} ${w.from}. ${i18n("Живой поток в архив сервер не прореживает.")}</p>${edgeSkipHtml(st)}${tbl}${edgeChecksHtml(st)}`;
}
// Карточка «Вручную»: забор отдельного периода
function edgePullCardHtml(st){
  const o=edgeSkip(st);
  return card("Вручную",`<p class="sub">${i18n("Сервер забирает записи за выбранный период в основной архив каждой камеры. Тип постоянной репликации на это не влияет.")}${o.n?` ${i18n("Прореживание кадров:")} ${i18n(o.name).toLowerCase()}.`:""}</p>
    <button type="button" class="btn s" ${onEv("click",["edgePullAsk",st.id])}>${i18n("Забрать период…")}</button>`);
}
function edgeSkipSet(id,v){
  const st=find(id)?.n;if(!st)return;
  edgePatch(id,{frameSkip:v==="key"?"keyframes":v},()=>toast(`${i18n("Прореживание кадров:")} ${i18n(edgeSkip(st).name).toLowerCase()}`),true);
}
// Хранилища сервера, куда камера может писать: на них сервер и кладёт забранное
function edgeTargets(owner){
  const s=owner?cameraTreeServer(owner.id):null;
  // Сначала хранилища своего сервера, потом сетевые
  return arch.filter(a=>archRowOk(a)&&(!s||a.server===s.id||archIsNetwork(a))).sort((x,y)=>(archIsNetwork(x)?1:0)-(archIsNetwork(y)?1:0));
}
function edgeStripHtml(code){
  return`<span class="er-strip" aria-hidden="true">${[...code].map(c=>`<i class="${c}"></i>`).join("")}</span>`;
}
function edgeLegendHtml(){
  return`<div class="er-legend"><span><i class="L"></i>${i18n("живой поток в архив")}</span><span><i class="P"></i>${i18n("сервер забрал с устройства")}</span><span><i class="C"></i>${i18n("осталось на устройстве")}</span><span><i class="g"></i>${i18n("пропуск в архиве")}</span><span class="sub">${i18n("полоса — сутки")}</span></div>`;
}
// ── Карточка встроенного хранилища: Правила автоматизации, которые забирают записи с хранилища ──
// Новое правило из шаблона: камеры хранилища уже подставлены в событие или в действие
function edgeRuleNew(id,tpl){
  const st=find(id)?.n,d=EDGE_RULE_TPL.find(x=>x.tpl===tpl),t=RULE_TPL.find(x=>x.id===tpl);if(!st||!d||!t||!edgeTplOk(tpl))return;
  const ref=refMake(edgeCams(st).map(c=>c.id),[]),b=t.make();
  const it=ruleClone((d.slot==="when"?b.when:b.then)[0]);it.ref=ref;
  if(!ruleGoApp())return;
  const back={id,tab:"rep"};
  ruleNewOpen(ref?{start:t.start,tpl,back,[d.slot]:[it],note:"Консоль подставила камеры встроенного хранилища."}:{start:t.start,tpl,back});
}
// Блок «Репликация по правилам»: сноска, правила этого хранилища и шаблоны
function edgeRulesHtml(st){
  const w=edgeWord(st),id=st.id;
  const note=`<p class="sub er-rules-nt">${i18n("«Заполнять пропуски», «По расписанию» и «Только события» сервер выполняет по правилам автоматизации. Чтобы настроить эти типы, открыть раздел «Автоматизация». В правиле пользователь задаёт события, время и камеры.")}</p>`;
  if(!edgeRulesOn())return card("Репликация по правилам",note+`<p class="sub">${i18n("Нет права читать правила автоматизации.")}</p>`);
  const list=edgeRulesFor(st);
  const rows=list.length?`<table class="er-tbl er-rules"><colgroup><col><col style="width:260px"><col style="width:110px"><col style="width:150px"></colgroup>
    <thead><tr><th>${i18n("Правило")}</th><th>${i18n("Что забирает")}</th><th>${i18n("Сейчас")}</th><th></th></tr></thead><tbody>${list.map(r=>{
      const cams=new Set(edgeCams(st).map(c=>c.id)),a=edgeRepActs(r.then).find(x=>edgeActHits(r,x,cams))||{},per=(actionKind(a).fields||[]).find(f=>f.id==="period")?.opts?.find(o=>o[0]===a.period);
      return`<tr><td class="er-ell" data-tip="${escHtml(r.name)}">${lu("zap",14)} ${escHtml(r.name)}</td>${(t=>`<td class="er-ell" data-tip="${escHtml(t)}">${escHtml(t)}</td>`)((per?i18n(per[1]):"—")+(edgeSkip(st).n?` · ${i18n(edgeSkip(st).name).toLowerCase()}`:""))}<td><span class="er-st ${r.on?"ok":"off"}">${i18n(r.on?"работает":"выключено")}</span></td><td><button type="button" class="btn s" ${onEv("click",["ruleGoRule",r.id])}>${i18n("Открыть правило")}</button></td></tr>`}).join("")}</tbody></table>`
    :`<p class="sub">${i18n("Правил, которые забирают записи")} ${w.from}, ${i18n("нет.")}</p>`;
  const nvr=edgeIsNvr(st);
  const add=can("createRule")&&EDGE_RULE_TPL.some(d=>edgeTplOk(d.tpl))?`<div class="er-rules-add"><span class="sub">${i18n("Создать правило для этого хранилища. Консоль откроет мастер правила с выбранным шаблоном и камерами хранилища.")}</span><div class="er-types">${EDGE_RULE_TPL.filter(d=>edgeTplOk(d.tpl)).map(d=>`<button type="button" class="er-t er-t-rule" ${onEv("click",["edgeRuleNew",id,d.tpl])}>
      <b>${i18n(d.name)}</b>${edgeStripHtml(d.strip)}<small>${i18n(nvr?d.nvr:d.cam)}</small><small class="er-fit">${i18n("Когда выбрать:")} ${i18n(d.fit)}</small><small class="er-ax">${escHtml(d.ax)}</small><span class="er-t-go">${lu("zap",13)} ${i18n("Создать правило…")}</span></button>`).join("")}</div>${edgeLegendHtml()}</div>`:"";
  return card("Репликация по правилам",note+rows+add,`<span class="sub" style="font-weight:400">${list.length}</span>`);
}
// Редактор репликации одного встроенного хранилища
function edgeRepEditHtml(st){
  const p=edgeRep(st),nvr=edgeIsNvr(st),o=edgeOwner(st),id=st.id,edgeRw=canWrite(st,"replication"),dis=edgeRw?"":"disabled";
  const types=`<div class="er-types" role="radiogroup" aria-label="${i18n("Постоянная репликация")}">${EDGE_TYPES.map(t=>`<button type="button" role="radio" aria-checked="${p.type===t.id}" class="er-t ${p.type===t.id?"on":""}" ${dis} ${edgeRw?onEv("click",["edgeSet",id,"type",t.id]):""}>
      <b>${i18n(t.name)}</b>${edgeStripHtml(t.strip)}<small>${i18n(nvr?t.nvr:t.cam)}</small>${t.fit?`<small class="er-fit">${i18n("Когда выбрать:")} ${i18n(t.fit)}</small>`:""}${t.ax?`<small class="er-ax">${escHtml(t.ax)}</small>`:""}</button>`).join("")}</div>${edgeLegendHtml()}`;
  const targets=edgeTargets(o);
  const archSel=`<div><label>${i18n("Куда забирать")}</label><select ${dis} ${edgeRw?onEv("change",["edgeSet",id,"arch",onEv.value]):""}>${targets.map(a=>`<option value="${escHtml(a.id)}" ${a.id===p.arch?"selected":""}>${escHtml(locName(a))}</option>`).join("")}${p.arch&&!targets.some(a=>a.id===p.arch)?`<option value="${escHtml(p.arch)}" selected>${escHtml(locName(archById(p.arch)||{name:p.arch}))}</option>`:""}</select></div>`;
  const num=(l,k,min,max)=>`<div><label>${i18n(l)}</label><input type="number" min="${min}" max="${max}" value="${p[k]}" ${dis} ${edgeRw?onEv("change",["edgeSet",id,k,onEv.value]):""}></div>`;
  const off=p.type==="off";
  const adv=`<details class="er-adv"><summary>${i18n("Предел скорости")}${p.speed?`: ${p.speed} ${i18n("Мбит/с")}`:` ${i18n("не задан")}`}</summary><div class="g">${num("Предел скорости, Мбит/с","speed",0,1000)}<div class="bk-hint er-wide">${i18n("Значение 0 снимает предел. Предел оставляет канал живому видео других камер.")}</div></div></details>`;
  return`${types}
    <fieldset class="es-dep" aria-label="${i18n("Постоянная репликация")}" ${off?"disabled":""}><div class="g er-g">${archSel}</div>${off?`<p class="bk-hint">${i18n("Постоянная репликация выключена. Поле «Куда забирать», предел скорости и флажки камер действуют только на неё.")}</p>`:""}
    ${adv}</fieldset>${edgeNvrCamsHtml(st)}
    <div class="nt er-what" data-edge-summary><b>${i18n("Что произойдёт.")}</b> ${edgeSummary(st)}</div>`;
}
// Проверки перед репликацией: носитель и Profile G говорит сервер (status.observed.mediaOk, profileG)
function edgeChecksHtml(st){
  const nvr=edgeIsNvr(st);
  const rows=[[st.online!==false&&st.mediaOk!==false,nvr?"Диск регистратора на месте и пишет":"Карта на месте и пишет",st.online===false?"Нет связи с устройством: проверка ждёт связи.":st.mediaOk===false?"Сервер не видит носитель или носитель не пишет.":""],
    [st.profileG!==false,"Устройство отдаёт записи по ONVIF Profile G",st.profileG===false?"Устройство не отдаёт записи по ONVIF Profile G. Сервер ничего не заберёт.":""]];
  // Правило 2 версии профиля: строка проверки — поле mediaOk или profileG
  const ckF=["mediaOk","profileG"];
  return`<div class="er-checks">${rows.map(([ok,t,why],i)=>`<div class="er-ck ${ok?"ok":"bad"}"${i===0&&st.online===false&&unitFieldAbsentOff(nodeKind(st),st.id,"mediaOk")?"":pfa(st,ckF[i])}><span class="er-mk" aria-hidden="true">${ok?"✓":"!"}</span><span>${i18n(t)}${why?`<small>${i18n(why)}</small>`:""}</span></div>`).join("")}</div>`;
}
// Правка настройки: PATCH хранилища, затем камеры перечитываются — режим записи им ставит сервер
const EDGE_SET_KEY={type:"mode",arch:"archiveId",speed:"speedLimitMbps"};
function edgeSet(id,k,v){
  edgeLoadAll();
  const st=find(id)?.n;if(!st)return;
  if(k==="speed")v=Math.max(0,parseInt(v,10)||0);
  if(k==="type"&&v==="all"&&!edgeRep(st).arch&&!edgeTargets(edgeOwner(st)).length){toast(i18n("Консоль не нашла хранилище, куда забирать записи. Сначала создать хранилище на сервере."));return}
  const set={[EDGE_SET_KEY[k]]:v};
  // Для «Забирать всё» нужно хранилище назначения: консоль берёт первое подходящее, если его ещё не выбрали
  if(k==="type"&&v==="all"&&!edgeRep(st).arch)set.archiveId=(edgeTargets(edgeOwner(st))[0]||{}).id||null;
  edgePatch(id,set,()=>{if(k==="type")toast(`${i18n("Постоянная репликация:")} ${i18n(edgeType(v).name).toLowerCase()}`)});
}
function edgeExclToggle(id,camId){
  const st=find(id)?.n;if(!st)return;
  const ex=new Set(edgeRep(st).excl);if(ex.has(camId))ex.delete(camId);else ex.add(camId);
  edgePatch(id,{excludedCameras:[...ex]});
}
// Ручной забор периода: отдельное действие, не тип. Сервер принимает просьбу «закрепить» (archive-fetch) от каждой камеры
// хранилища, у которой есть основная запись, и забирает пропуски внутри периода
function edgePullAsk(id){
  const st=find(id)?.n;if(!st)return;const w=edgeWord(st);
  const pad=n=>String(n).padStart(2,"0"),at=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
  const to=new Date();to.setMinutes(0,0,0);const from=new Date(+to-3600e3);
  askConfirm("Забрать период",`<p>${i18n("Сервер заберёт записи")} ${w.from} ${i18n("за выбранный период, даже если тип репликации их не берёт.")}</p>${edgeSkip(st).n?`<p class="sub">${i18n("Прореживание кадров:")} ${i18n(edgeSkip(st).name).toLowerCase()}.</p>`:""}
    <div class="er-pull"><label for="erPullFrom">${i18n("С")}</label><input id="erPullFrom" type="datetime-local" value="${at(from)}"><label for="erPullTo">${i18n("По")}</label><input id="erPullTo" type="datetime-local" value="${at(to)}"></div>`,
    "","Забрать",()=>edgePull(id,document.getElementById("erPullFrom")?.value,document.getElementById("erPullTo")?.value),{html:true});
}
function edgeStatusHtml(st){
  const s=edgeStat(st);
  if(!s)return card("Состояние репликации",`<p class="sub">${i18n("Репликация выключена, правил репликации нет.")}</p>`);
  return card("Состояние репликации",`<div class="mx">
      <div class="mc"><span>${i18n("Сейчас")}</span><b>${edgeStatChip(s)}</b></div>
      <div class="mc"><span>${i18n("Осталось забрать")}</span><b>${escHtml(s.left)}</b></div>
      <div class="mc"><span>${i18n("За сутки сервер забрал")}</span><b>${escHtml(s.today)}</b></div>
      <div class="mc"><span>${i18n("Последняя репликация")}</span><b>${escHtml(s.last)}</b></div>
      <div class="mc"><span>${i18n("Следующая репликация")}</span><b>${escHtml(s.next)}</b></div>
    </div>
    ${s.gaps.length?`<table class="er-gaps"><thead><tr><th>${i18n("Пропуск в архиве")}</th><th>${i18n("Длительность")}</th><th>${i18n("Итог")}</th></tr></thead><tbody>${s.gaps.map(g=>`<tr class="${g.result==="lost"?"lost":""}"><td>${escHtml(g.range)}</td><td>${escHtml(g.dur)}</td><td>${escHtml(i18n(g.text))}</td></tr>`).join("")}</tbody></table>`:s.gapsKnown?`<p class="sub">${i18n("Пропусков за 7 дней нет.")}</p>`:""}
    <div class="er-act"><span class="sub">${i18n("Журнал записывает конец каждой репликации и каждый отказ.")}</span></div>`);
}
// Регистратор: одна настройка на все камеры, камеру можно исключить
function edgeNvrCamsHtml(st){
  const o=edgeOwner(st);if(!o||!handOf(o,"ipsrv"))return"";
  const p=edgeRep(st),cams=ipsrvCameras(o);
  return`<div class="es-nvr ${p.type==="off"?"es-off":""}"><div class="es-h" role="heading" aria-level="4">${i18n("Камеры регистратора")}</div><p class="sub">${i18n("Если снять флажок, сервер не будет постоянно забирать записи этой камеры. На правила автоматизации и на «Забрать период» флажок не влияет.")}</p>
    <table class="er-cams"><thead><tr><th style="width:40px"></th><th>${i18n("Камера")}</th><th>${i18n("Живой поток в архив")}</th></tr></thead><tbody>${cams.map(c=>`<tr><td><input type="checkbox" ${p.excl.has(c.id)?"":"checked"} ${p.type==="off"||!canWrite(st,"replication")?"disabled":""} aria-label="${escHtml(locName(c))}" ${canWrite(st,"replication")?onEv("change",["edgeExclToggle",st.id,c.id]):""}></td><td><button type="button" class="lk" ${onEv("click",["pick",c.id,{tab:"rec"}])}>${escHtml(locName(c))}</button></td><td>${c.arch?escHtml(locName(archById(c.arch)||{name:"—"})):`<span class="sub">${i18n("нет")}</span>`}</td></tr>`).join("")}</tbody></table>
    <p class="sub">${i18n("Сервер постоянно забирает записи камер:")} ${cams.length-[...p.excl].filter(x=>cams.some(c=>c.id===x)).length} ${i18n("из")} ${cams.length}.</p></div>`;
}
// Экран встроенного хранилища: вкладка «Репликация»
function edgeRepScreenHtml(st){
  edgeLoadAll();edgeFresh();
  const o=edgeOwner(st),w=edgeWord(st),p=edgeRep(st),d=edgeDays(st);
  const head=`<div class="mx">
      <div class="mc"><span>${i18n("Объём")}</span><b>${escHtml(st.size||"—")}</b></div>
      <div class="mc"><span>${i18n("Хранит")}</span><b>${edgeDaysText(d)}</b></div>
      <div class="mc"><span>${i18n("Связь")}</span><b>${st.online===false?i18n("нет связи"):i18n("на связи")}</b></div>
      <div class="mc"${pfa(st,"replication")}><span>${i18n("Репликация")}</span><b>${escHtml(edgeRepLabel(st))}${edgeSkip(st).n?`<small class="es-mc">${escHtml(i18n(edgeSkip(st).name))}</small>`:""}</b></div>
    </div>
    <p class="sub er-intro">${handOf(o,"ipsrv")?`${i18n("Диск внутри регистратора")} <button type="button" class="lk" ${onEv("click",["pick",o.id])}>${escHtml(locName(o))}</button>.`:o?`${i18n("Карта памяти камеры")} <button type="button" class="lk" ${onEv("click",["pick",o.id,{tab:"rec"}])}>${escHtml(locName(o))}</button>.`:""} ${i18n("При репликации сервер забирает записи")} ${w.from} ${i18n("в своё хранилище. Постоянная репликация забирает все записи. Правила автоматизации забирают записи по событию или по расписанию.")}</p>`;
  // Правило 2 версии профиля: настройка репликации — поле replication, состояние — replicationStatus
  const rp=h=>pfw(st,"replication",h);
  return card("Встроенное хранилище",head)+rp(card("Что забирать",edgeSharedHtml(st),`<span class="sub" style="font-weight:400">${i18n(edgeSkip(st).name)}</span>`))
    +rp(`<div class="es-sec" role="heading" aria-level="3">${i18n("Как сервер забирает записи")}</div>`)
    +rp(card("Постоянная репликация",edgeRepEditHtml(st)))+rp(edgeRulesHtml(st))+rp(edgePullCardHtml(st))+pfw(st,"replicationStatus",edgeStatusHtml(st));
}
// ── Карточка встроенного хранилища (vms.edge/1): вкладки и тело вкладок ──
// Вкладки встроенного хранилища: «Репликация» и «Хранилище», когда репликация доступна (edgeOn); иначе — «Основные»
function edgeTabs(n){return edgeOn()?[["rep","Репликация"],["gen","Хранилище"]]:[["gen","Основные"]]}
// Тело вкладок встроенного хранилища в formBase (ключ base): «Репликация» и форма хранилища — имя, объём, режим, камера
function edgeFormBase(n){
  if(tab==="rep")return edgeRepScreenHtml(n);
  const owner=find(n.id)?.p;
  const sizeF=canWrite(n,"sizeBytes")?`<div data-card-size><label>${i18n("Объём")}</label><div class="gb-in"><input type="number" min="1" step="1" value="${gbOf(n.size)||""}" ${onEv("input",["storageSet",`${n.id}`,"size",onEv.value])}><span>${i18n("ГБ")}</span></div></div>`:fldRo("Объём",n.size||"—");
  const modeF=canWrite(n,"recordMode")?`<div data-card-mode${pfa(n,"recordMode")}><label>${i18n("Когда писать")}</label><select ${onEv("change",["storageSet",`${n.id}`,"rec",onEv.value])}>${["backup","always"].map(m=>`<option value="${m}" ${n.rec===m?"selected":""}>${i18n(ARCH_MODE_RU[m])}</option>`).join("")}</select></div>`:"";
  return card("Встроенное хранилище",`${bdg(n)}<div class="g" style="margin-top:10px">${devFld(n,"Имя","name",locName(n))}${sizeF}${modeF}</div>
    <p class="sub">${i18n(canWrite(n,"sizeBytes")?"Карта этой камеры. Консоль добавляет её сама, в списке архивов её нет. Чтобы брать записи с карты, выбрать режим «Репликация» и источник «Встроенное хранилище».":"Карта памяти или диск внутри устройства. Записи с него можно переносить в архив сервера. Для этого выбрать режим «Репликация» на вкладке «Архив» камеры.")}</p>`)+
    (owner&&handCam(owner)?card("Камера",`<div class="it" ${onEv("click",["pick",`${owner.id}`])}><span>${ic("camera")}</span><span>${escHtml(locName(owner))}<small>${i18n(recordModeLabel(owner.rec))}</small></span></div>`):"");
}
// ── Регистрация карточки (cardRegister, js/data-kinds.js) ──
cardRegister("vms.edge/1",{screen:"storage",tabs:edgeTabs,base:edgeFormBase});
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({edgeExclToggle,edgePullAsk,edgeRuleNew,edgeSet,edgeSkipSet,storageSet});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {i18n,ic,locName,lu,onEv,onReg,sel,tab} from "../js/boot.js";
import {can,canWrite,cardRegister,devFld,handCam,handOf,nodeKind} from "../js/data-kinds.js";
import {pfa,pfw,unitFieldAbsentOff} from "../js/schema-forms.js";
import {arch,ARCH_MODE_RU,archById,archIsNetwork,archRowOk,fmtTb,gbOf} from "../js/system-model.js";
import {cameraTreeServer,find} from "../js/automation-server.js";
import {askConfirm,escHtml,setD,toast} from "../js/nav-toasts.js";
import {fldRo} from "../js/tree.js";
import {bdg,card} from "../js/export-template.js";
import {gear} from "../js/card-tabs.js";
import {actionKind,refMake,RULE_TPL,ruleClone,ruleNewOpen} from "../js/rules.js";
import {ruleGoApp} from "../js/schedules-modes.js";
import {EDGE_RULE_TPL,EDGE_SKIP_OPTS,EDGE_TYPES,edgeActHits,edgeCams,edgeDays,edgeDaysText,edgeFresh,edgeIsNvr,
  edgeLoadAll,edgeOn,edgeOwner,edgePatch,edgePull,edgeRep,edgeRepActs,edgeRepLabel,edgeRulesFor,edgeRulesOn,edgeSkip,
  edgeStat,edgeStatChip,edgeSummary,edgeTplOk,edgeType,edgeWord,ipsrvCameras,recordModeLabel} from "../js/storage.js";
export {EDGE_SET_KEY,edgeChecksHtml,edgeExclToggle,edgeFormBase,edgeLegendHtml,edgeNvrCamsHtml,edgePullAsk,
  edgePullCardHtml,edgeRepEditHtml,edgeRepScreenHtml,edgeRuleNew,edgeRulesHtml,edgeSet,edgeSharedHtml,edgeSkipHtml,
  edgeSkipSet,edgeSkipStripHtml,edgeStatusHtml,edgeStripHtml,edgeTabs,edgeTargets,gbStr,storageSet};
