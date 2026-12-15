// ── Карточка домена (core.domain/1) ──
// Ручной экран «domain»: вкладки домена и тело вкладок «Общие», «Папки», «Устройства», «Серверы», «Лицензии» (сводка,
// плитки и действия домена, серверы и сетевые хранилища домена, лицензии домена). «Списки» и «Топология» домена, срез
// «Хранилища» (cardCoreView), лицензии, хранилища и папки — в ядре. Из ядра карточка берёт только имена
// tools/cards_api.json (долг — tools/cards.allow.json); ядро обращается к ней только через cardRegister в конце файла.
// Без этого файла домен показывает форма по схеме.
// ── Карточка домена: папки домена на плитке (из js/drafts.js) ──
// Число папок домена для показа. Перечень папок дочитан (hwDone.folders) — число по кэшу полное. Нет — известное, со
// знаком «+», как у срезов: прочитанное в кэше или корневые папки домена по словам сервера (parentCount ветки «Папки»,
// если её читали; вложенные сервер не считает). Ничего не известно — без числа, «Ещё не прочитано». Читать ради числа
// все папки домена незачем
function domainFolderInfo(did){
  const n=domainFolderCount(did);
  if(hwDone.folders)return{text:String(n),title:""};
  // Числа соседних плиток карточки — без разрядов, это тоже
  const root=treeBr.get("folders|"+did)?.count||0;
  if(!n&&!root)return{text:"—",title:i18n("Консоль ещё не прочитала папки домена")};
  if(root>n)return{text:`${root}+`,title:`${i18n("Корневых папок")}: ${root}. ${i18n("Сервер не считает вложенные папки.")}`};
  return{text:`${n}+`,title:`${i18n("Консоль прочитала пока")} ${n} ${i18n(plural(n,"папку|папки|папок"))}. ${i18n("Их может быть больше.")}`};
}
// ── Карточка домена: серверы домена (из js/tree.js) ──
// Адрес вынесен из подписи в чип: с сервером чаще всего идут работать мимо
// конфигуратора, и адрес нужен в буфере, а не под курсором.
function domainServersCard(n){
  return lnkHost(n.id)+listCard({
    key:"srvs:"+n.id,
    title:"Серверы домена",
    items:n.servers,
    text:s=>[locName(s),s.ip],
    // Чип стоит последним: его ширина постоянна, поэтому и он сам, и правый край
    // плашки состояния перед ним держат вертикаль во всём списке.
    row:s=>`<div class="it" ${onEv("click",["pick",`${s.id}`])}><span>${ic("server")}</span><span>${escHtml(locName(s))}</span>${bdg(s)}${copyChipHtml(s.ip,"IP-адрес")}</div>`,
    empty:"Нет серверов",
    ph:"Имя или IP сервера…",
    unit:"сервер|сервера|серверов"
  });
}
// ── Карточка домена (core.domain/1): вкладки и тело вкладок ──
// Вкладки домена; «Списки» и «Топологию» рисует ядро (form), срез «Хранилища» — тоже ядро (cardCoreView)
function domTabs(n){return[["flds","Папки"],["gen","Общие"],["cams","Устройства"],["srvs","Серверы"],["lists","Списки"],["lic","Лицензии"],["topo","Топология"]].filter(([id])=>id==="lists"?lstOn():needsMet(DOMAIN_TAB_NEEDS[id]));}
// Тело вкладок домена в formBase (ключ base)
function domFormBase(n){
  if(tab==="flds")return folderCardHtml(flHolder(n.id));
  if(tab==="cams")return lanCardHtml(n);
  // Ключ лицензии и его серийный номер — в карточке ключа (License.*): свойство домена license снято в 0.32.0
  if(tab==="lic")return domLicHtml(n)+(licOfDomain(n)&&!licOfDomain(n).none?"":card("Лицензии",`<p class="sub">Лицензии выдаются на домен (кластер) и расходуются устройствами независимо от того, на каком сервере ведётся запись.</p>`))+
    listCard({
      key:"lic:"+n.id,
      title:"Серверы домена",
      items:n.servers,
      text:s=>[locName(s),s.ip],
      row:s=>`<div class="it" ${onEv("click",["pick",`${s.id}`])}><span>${ic("server")}</span><span>${escHtml(locName(s))}<small>${escHtml(s.ip||"")} · ${i18n("Не ограничено")}</small></span></div>`,
      empty:"Нет серверов",
      ph:"Имя или IP сервера…",
      unit:"сервер|сервера|серверов"
    });
  if(tab==="srvs")return domainServersCard(n)+
    (canCreateKind("archive")?`<p class="sub" data-arch-where>${i18n(n.servers.length?"Хранилище на дисках тоже создают здесь. В окне выбрать вид и сервер.":"Хранилищу на дисках нужен сервер. Сначала добавить сервер.")}</p>`:"")+
    (!domainArchives(n.id).length&&!canDomainArch()?"":listCard({
      key:"darc:"+n.id,
      title:"Сетевые хранилища домена",
      items:domainArchives(n.id),
      text:a=>[locName(a),...archVols(a).map(v=>v.disk),archSize(a)],
      row:a=>`<div class="it" ${onEv("click",["pick",`${a.id}`])}><span>${archIcon(a)}</span><span>${escHtml(locName(a))}<small>${escHtml(archKindTag(a))} · ${escHtml(archDiskLabel(a))} · ${archSize(a)} · ${archCameras(a.id).length} ${i18n("камер")}</small></span></div>`,
      empty:"Сетевых хранилищ нет",
      ph:"Имя или путь…",
      unit:"хранилище|хранилища|хранилищ",
      head:archCreateBtn(n)
    }));
  const hw=n.servers.reduce((a,s)=>a+(s.devices||[]).filter(x=>!handOf(x,"det")).length,0);// службы серверов домена
  const unN=(n.unallocServers||[]).length,arcN=domainArchives(n.id).length;
  const fldN=domainFolderInfo(n.id),devN=domainDeviceCount(n);
  // Плитки и кнопки VMS — по тем же условиям, что вкладки области (DOMAIN_TAB_NEEDS): у оркестратора их нет
  const onSrv=needsMet(DOMAIN_TAB_NEEDS.srvs),onCam=needsMet(DOMAIN_TAB_NEEDS.cams),onLic=needsMet(DOMAIN_TAB_NEEDS.lic);
  // Заголовок блока — подпись вида области (у VMS «Домен», у оркестратора «Рабочее пространство»)
  const areaLabel=KINDS.get(nodeKind(n))?.label;
  return card(areaLabel?textOf(areaLabel):"Домен",`${bdg(n)}
    <div class="g" style="margin-top:10px">${fldEdit("Имя",n.id,"name",locName(n))}</div>
    <div class="mx" style="margin-top:10px">
      ${onSrv?`<button type="button" class="mc" ${onEv("click",["goTab","srvs"])}><span>${i18n("Серверов")}</span><b>${n.servers.length}</b></button>
      <button type="button" class="mc" ${onEv("click",["pick",`${unallocId(n.id)}`])}><span>${i18n("Нераспределённых")}</span><b>${unN}</b></button>
      <button type="button" class="mc" ${onEv("click",["goTab","srvs"])}><span>${i18n("Служб на серверах")}</span><b>${hw}</b></button>
      <button type="button" class="mc" ${onEv("click",["goTab","srvs"])}><span>${i18n("Сетевых хранилищ")}</span><b>${arcN}</b></button>`:""}
      <button type="button" class="mc" ${onEv("click",["setSlice","cam"],["setGroup","folder"],["pick",`${n.id}`])}${fldN.title?` data-tip="${escHtml(fldN.title)}"`:""}><span>${i18n("Папок")}</span><b>${fldN.text}</b></button>
      ${onCam?`<button type="button" class="mc" ${onEv("click",["setSlice","cam"],["setGroup","folder"],["pick",`${n.id}`])}><span>${i18n("Устройств")}</span><b>${devN}</b></button>`:""}
      ${onLic?domLicTiles(n):""}
    </div>`)+
    card("Действия",`<div class="dom-acts">
      ${onSrv?(why=>`<button type="button" class="btn s" ${why?`disabled data-tip="${escHtml(why)}"`:onEv("click",["openAddServers",`${n.id}`])}>${lu("plus")}${i18n("Серверы")}</button>`)(srvLicReason(n.id)):""}
      <button type="button" class="btn s" ${onEv("click",["goTab","flds"],["flNewFolder"])}>${lu("plus")}${i18n("Папка")}</button>
      ${needsMet(["implements:vms.archive/1"])?archCreateBtn(n):""}
      <span style="flex:1"></span>
      <button type="button" class="btn s" data-needs="kind:domain/create" ${onEv("click",["addDomain"])}>${lu("plus")}${i18n("Домен")}</button>
      <button type="button" class="btn s danger" data-needs="kind:domain/delete" ${onEv("click",["deleteDomain",`${n.id}`])} ${canDeleteDomain()?"":"disabled data-tip=\""+i18n("Последний домен удалить нельзя")+"\""}>${i18n("Удалить домен")}</button>
    </div>`);
}
// ── Карточка домена: лицензии домена (из js/server-props.js) ──
// Узкая карточка прячет заголовки таблицы: подписи столбцов 3–5 приходят из data-h (CSS «dom-lic-tb»)
function domLicFeatRow(L,j,f){
  const lim=f.lim[j],r=licDomRest(L,j,f),over=f.used>f.total||(lim!=null&&f.by[j]>lim);
  return`<tr class="${over?"lic-over":""}"><td data-tip="${escHtml(i18n(f.n))}">${escHtml(i18n(f.n))}<div class="lic-nbar">${licBar(L,f)}</div></td><td>${licBar(L,f)}</td>
    <td class="lic-num" data-h="${escHtml(i18n("Этот домен"))}" data-tip="${escHtml(`${f.by[j]}${lim!=null?` ${i18n("из лимита")} ${lim}`:""}`)}"><b>${f.by[j]}</b>${lim!=null?` ${i18n("из лимита")} ${lim}`:""}</td>
    <td class="lic-num" data-h="${escHtml(i18n("Весь ключ"))}">${f.used} ${i18n("из")} ${escHtml(licTot(f.total))}</td>
    <td class="lic-num" data-h="${escHtml(i18n("Домен может взять ещё"))}" data-tip="${escHtml(r.txt)}">${r.short?`<span class="lic-neg">${escHtml(r.txt)}</span>`:escHtml(r.txt)}</td></tr>`;
}
// Вкладка «Лицензии» домена: тот же ключ, что в «Опциях», но глазами одного домена
function domLicHtml(d){
  const L=licOfDomain(d);
  if(!L)return"";
  const j=L.doms.indexOf(d),shared=L.doms.length>1,page=licPageOn();
  const all=page?`<button type="button" class="btn s" ${onEv("click",["licGoAll",`${d.id}`,`${L.id}`])}>${i18n("Все ключи и домены…")}</button>`:"";
  const head=`<span class="lic-dn">${escHtml(licKeyName(L))}</span>${shared?`<span class="lic-st lic-st-mu">${i18n("Общий")} · ${L.doms.length} ${i18n(plural(L.doms.length,"домен|домена|доменов"))}</span>`:""}${licStateChip(L)}<span class="lic-acts">${all}</span>`;
  const meta=L.none?"":`<div class="lic-meta"><div><span>${i18n("Тип")}</span><b>${escHtml(L.product)}</b></div>
    <div><span>${i18n("Серийный номер")}</span><b>${escHtml(L.serial)}</b></div>
    <div><span>${i18n("Действует до")}</span><b class="${L.state==="expiring"?"lic-warn":""}">${escHtml(L.exp?new Intl.DateTimeFormat("ru-RU",{day:"numeric",month:"long",year:"numeric"}).format(L.exp):i18n("бессрочно"))}</b></div>
    <div><span>${i18n("Серверов домена")}</span><b>${(d.servers||[]).length}</b></div></div>`;
  const body=`${meta}
    ${L.none?`<div class="nt err" role="status">${i18n(page?"У домена нет ключа, поэтому его камеры и детекторы не работают. Чтобы добавить ключ, перейти в «Опции» → «Лицензии».":"У домена нет ключа, поэтому его камеры и детекторы не работают.")}</div>`:""}
    ${L.stateText?`<div class="nt err" role="status">${escHtml(i18n(L.stateText))}</div>`:""}
    ${shared?`<div class="nt" role="note">${i18n("Домен берёт лицензии из общего пула ключа. Свободную лицензию получает домен, который первым подключит устройство. Лимит домена — это наибольшее число лицензий, которое домен может взять.")} ${i18n("Другие домены ключа")}: ${L.doms.filter(x=>x!==d).map(x=>`<button type="button" class="lk" ${onEv("click",["licGoDomLic",`${x.id}`])}>${escHtml(locName(x))}</button>`).join(", ")}</div>`:""}
    ${L.feats.length?`<table class="lic-tb dom-lic-tb"><colgroup><col class="lic-c1"><col class="lic-c2"><col class="lic-c3"><col class="lic-c4"><col class="lic-c5"></colgroup>
      <tr><th>${i18n("Функция")}</th><th>${i18n(shared?"Занято по доменам":"Занято")}</th><th class="lic-num">${i18n("Этот домен")}</th><th class="lic-num">${i18n("Весь ключ")}</th><th class="lic-num">${i18n("Домен может взять ещё")}</th></tr>
      ${L.feats.map(f=>domLicFeatRow(L,j,f)).join("")}</table>`:`<p class="sub">${i18n("Ключ не даёт ни одной функции.")}</p>`}
    ${page?`<p class="sub" style="margin-top:10px">${i18n("Все ключи и их домены показывает раздел")} <button type="button" class="lk" ${onEv("click",["licGoAll",`${d.id}`,`${L.id}`])}>${i18n("«Опции» → «Лицензии»")}</button>. ${i18n("Чтобы добавить ключ, назначить домены или задать лимиты, перейти туда.")}</p>`:""}`;
  return`<div class="card lic-card lic-${L.state}" data-dom-lic="${d.id}"><div class="ch lic-hd">${head}</div><div class="cb">${body}</div></div>`;
}
// Плитки запаса лицензий на вкладке «Общие» домена
function domLicTiles(d){
  const L=licOfDomain(d);
  if(!L)return"";
  const j=L.doms.indexOf(d),f=licCamFeat(L),r=f?licDomRest(L,j,f):null;
  return`<button type="button" class="mc" data-dom-lic-tile ${onEv("click",["goTab","lic"])}><span>${i18n("Лицензии камер")}</span><b>${f?`${f.by[j]} ${i18n("из")} ${escHtml(f.lim[j]??licTot(f.total))}`:i18n("нет")}</b></button>
    <button type="button" class="mc" data-dom-lic-rest ${onEv("click",["goTab","lic"])}><span>${i18n("Лицензий камер свободно")}</span><b class="${r&&r.n<=0?"lic-warn":""}">${r?escHtml(r.txt):i18n("нет")}</b></button>
    <button type="button" class="mc" data-dom-lic-key ${onEv("click",["goTab","lic"])}><span>${i18n("Ключ домена")}</span><b>${escHtml(licShortState(L))}</b></button>`;
}
// ── Карточка домена: сетевые хранилища домена (из js/storage.js) ──
function canDomainArch(){return canCreateKind("archive")&&domainArchKinds().length>0}
// ── Регистрация карточки (cardRegister, js/data-kinds.js) ──
cardRegister("core.domain/1",{screen:"domain",tabs:domTabs,base:domFormBase});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {i18n,ic,locName,lu,onEv,tab} from "../js/boot.js";
import {canCreateKind,cardRegister,handOf,KINDS,nodeKind,textOf} from "../js/data-kinds.js";
import {hwDone} from "../js/schema-forms.js";
import {archCameras,archDiskLabel,archIcon,archKindTag,archSize,archVols,DOMAIN_TAB_NEEDS,domainArchives,lnkHost,
  needsMet,srvLicReason} from "../js/system-model.js";
import {unallocId} from "../js/automation-server.js";
import {canDeleteDomain,domainDeviceCount,domainFolderCount,fldEdit} from "../js/drafts.js";
import {escHtml} from "../js/nav-toasts.js";
import {treeBr} from "../js/tree.js";
import {bdg,card} from "../js/export-template.js";
import {archCreateBtn} from "../js/arch-table.js";
import {plural} from "../js/pager.js";
import {copyChipHtml,lanCardHtml,listCard} from "../js/tables.js";
import {flHolder,folderCardHtml} from "../js/folders.js";
import {lstOn} from "../js/detectors.js";
import {licCamFeat,licDomRest,licOfDomain,licPageOn,licShortState} from "../js/server-props.js";
import {licBar,licKeyName,licStateChip,licTot} from "../js/system-pages.js";
import {domainArchKinds} from "../js/storage.js";
export {canDomainArch,domainFolderInfo,domainServersCard,domFormBase,domLicFeatRow,domLicHtml,domLicTiles,domTabs};
