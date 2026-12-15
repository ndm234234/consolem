// ── Карточка сервера (vms.server/1, vms.webserver/1) ──
// Ручной экран «server»: вкладки, карточка объекта, метки, службы, нагрузка, версии, журнал, сеть, веб-сервер, RTSP и
// ONVIF-сервер, их план. Из ядра карточка берёт только имена tools/cards_api.json (долг — tools/cards.allow.json); ядро
// обращается к ней только через cardRegister в конце файла. Без этого файла сервер показывает форма по схеме; нераспределённый
// сервер и срез «Хранилища» рисует ядро (cardCoreView).
// ── Веб-сервер и RTSP-сервер сервера (профиль vms.webserver/1, контракт 0.11.0) ──
// Свойство webServer правится черновиком карточки: строка плана на поле, шаг операции — PATCH properties.webServer.
// Сертификат и ключ HTTPS — файлы из браузера. Консоль читает их в память страницы, сервер проверяет пару (webcert.set с
// check: true) и отдаёт сведения. «Применить» отправляет файлы отдельным запросом webcert.set до операции; webcert.remove
// убирает сертификат. Ключ консоль держит только до «Применить» или «Сбросить» и больше не показывает: сервер его не отдаёт.
// Образец полей — Axxon One 3.0 «Свойства веб-сервера».
const WEB_PROFILE="vms.webserver/1";
const WEB_DEF={on:true,http:80,https:443,prefix:"/",cors:false,recode:false,rtsp:554,rtspHttp:8554,onvif:8081};
const WEB_API={on:"enabled",http:"httpPort",https:"httpsPort",prefix:"urlPrefix",cors:"cors",recode:"recompress",rtsp:"rtspPort",rtspHttp:"rtspHttpPort",onvif:"onvifPort"};
const WEB_PORTS=[["http","Порт HTTP"],["https","Порт HTTPS"],["rtsp","Порт RTSP"],["rtspHttp","Порт RTSP через HTTP"],["onvif","Порт ONVIF-сервера"]];
const WEB_LBL={on:"Веб-сервер",http:"Порт HTTP",https:"Порт HTTPS",prefix:"Префикс адреса",cors:"Запросы с других сайтов (CORS)",recode:"Перекодирование видео",rtsp:"Порт RTSP",rtspHttp:"Порт RTSP через HTTP",onvif:"Порт ONVIF-сервера"};
// ONVIF-сервер (профиль vms.webserver/1 1.1): порт — webServer.onvifPort, правится как другие порты. Работает ли ONVIF-сервер,
// говорит webServer.onvifEnabled — только чтение: в Axxon One 3.0 его включают на компьютере сервера (переменная
// NGP_ONVIFSERVER_ENDPOINT), консоль не включает и не выключает. Образец — Axxon One 3.0 «Configuration of the ONVIF server»
const ONVIF_DP_MIN="3.74";   // Drivers Pack, с которого есть ONVIF-сервер
const WEB_FILE_MAX=65536;
// uid сервера → {vals, base: значения до плана или null, last: поле последней правки, cert и key: {name, text} — выбранные
// файлы (с компьютера человека: text; на сервере: path), src: pc | srv — откуда файлы, drop: убрать сертификат сервера,
// check: {info} или {err} — итог проверки пары, checking: номер идущей проверки}
const webStore=new Map();
function webHas(n){return handOf(n,"server")&&!isUnallocated(n.id)&&(KINDS.get(nodeKind(n))?.implements||[]).includes(WEB_PROFILE)}
function webFromNode(n){const w=n.web||{},v={};Object.entries(WEB_API).forEach(([k,a])=>{v[k]=a in w?w[a]:WEB_DEF[k]});return v}
// Работает ли ONVIF-сервер: true, false или undefined — сервер не сообщает (поля onvifEnabled нет)
function onvifState(n){const e=n.web?.onvifEnabled;return typeof e==="boolean"?e:undefined}
// Без правок значения идут от сервера: ответ и событие потока меняют их сразу
function webOf(n){
  let st=webStore.get(n.id);
  if(!st){st={vals:webFromNode(n),base:null,cert:null,key:null,src:"pc",drop:false,check:null,checking:0};webStore.set(n.id,st)}
  else if(!st.base)st.vals=webFromNode(n);
  return st;
}
function webSet(id,k,v){
  const n=find(id)?.n;if(!n)return;
  const st=webOf(n);
  if(!st.base)st.base={...st.vals};
  st.vals[k]=v;st.last=k;
  setD(true);
}
// Поле ввода: значение — без перерисовки, чтобы не терять курсор; адрес, ошибки и подвал — на месте
function webInput(id,k,el,shown){
  const v=WEB_PORTS.some(([p])=>p===k)||k==="prefix"?el.value.trim():el.value;
  webSet(id,k,v);webRefresh(id,shown?null:k);
}
function webCommit(id,k,el){webInput(id,k,el,true)}
function webToggle(id,k){const n=find(id)?.n;if(!n)return;webSet(id,k,!webOf(n).vals[k]);paint()}
// Файл сертификата или ключа: текст — в память страницы. Выбраны оба — сервер проверяет пару
function webFile(id,k,files){
  const f=files&&files[0],n=find(id)?.n;if(!f||!n)return;
  if(f.size>WEB_FILE_MAX){toast(i18n("Файл больше 64 КБ. Это не файл PEM"));return}
  const rd=new FileReader();
  rd.onload=()=>{
    const st=webOf(n);st[k]={name:f.name,text:String(rd.result||"")};st.drop=false;st.check=null;
    setD(true);webCheck(id);paint();
  };
  rd.onerror=()=>toast(i18n("Консоль не прочитала файл"));
  rd.readAsText(f);
}
function webCheck(id){
  const n=find(id)?.n;if(!n)return;
  const st=webOf(n);if(!st.cert||!st.key)return;
  const seq=++webCheckSeq;st.checking=seq;
  unitAction(id,"webcert.set",webPem(st,true))
    .then(info=>{if(st.checking===seq)st.check={info}})
    .catch(e=>{if(st.checking===seq)st.check={err:e?.problem||{code:e?.code||e}}})
    .finally(()=>{if(st.checking!==seq)return;st.checking=0;if(sel===id&&tab==="web")paint();else cardFootRefresh()});
}
let webCheckSeq=0;
// Параметры webcert.set: файлы с компьютера — текст PEM, файлы на сервере — пути (сервер читает их сам)
function webPem(st,check){
  const p=st.src==="srv"?{certificatePath:st.cert.path,privateKeyPath:st.key.path}:{certificate:st.cert.text,privateKey:st.key.text,certificateName:st.cert.name};
  return check?Object.assign(p,{check:true}):p;
}
// «Где файлы»: смена источника забывает выбранные файлы
function webPathIn(id,k,v){webPath(id,k,v);const e=document.querySelector(`[data-web-err="${k}"]`);if(e)e.textContent=""}
function webSrc(id,v){
  const n=find(id)?.n;if(!n)return;
  const st=webOf(n);if(st.src===v)return;
  st.src=v;st.cert=null;st.key=null;st.check=null;st.checking=0;
  paint();cardFootRefresh();
}
// Путь файла на сервере: набран руками или выбран в окне; оба пути указаны — сервер проверяет пару
function webPath(id,k,v){
  const n=find(id)?.n;if(!n)return;
  const st=webOf(n),t=String(v||"").trim();
  st[k]=t?{name:t.split(/[\\/]/).pop(),path:t}:null;st.drop=false;st.check=null;st.checking=0;
  setD(true);
  if(st.cert&&st.key)webCheck(id);else cardFootRefresh();
}
// «Убрать сертификат»: выбранные файлы забываются; сертификат сервера уйдёт после «Применить»
function webClearCert(id){
  const n=find(id)?.n;if(!n)return;
  const st=webOf(n);st.cert=null;st.key=null;st.check=null;st.checking=0;st.drop=!!n.webCert;
  setD(true);paint();
}
// HTTPS после «Применить»: новая пара файлов или сертификат сервера, который не убирают
function webHttpsOn(n,st=webOf(n)){return st.cert||st.key?!!(st.cert&&st.key):!st.drop&&!!n.webCert}
// Сведения для показа: новой пары — итог проверки сервером, иначе — сертификат сервера
function webCertNow(n,st=webOf(n)){return st.cert||st.key?st.check?.info||null:st.drop?null:n.webCert||null}
const WEB_CERT_ERR={
  CERTIFICATE_INVALID:{cert:"Файл не в формате PEM. Выбрать файл .pem, .crt или .cer с сертификатом",key:"Ключ не в формате PEM, или у ключа есть пароль. Выбрать ключ без пароля в формате PEM"},
  CERTIFICATE_EXPIRED:{cert:"Срок сертификата кончился или ещё не начался. Выбрать действующий сертификат"},
  KEY_MISMATCH:{key:"Ключ не подходит к сертификату. Выбрать ключ этого сертификата"},
};
// Ошибки полей: порт вне 1–65535, два одинаковых порта, порт из диапазона видео, нет пары к файлу, отказ проверки сервером
function webErrors(n){
  const st=webOf(n),v=st.vals,err={},by=new Map(),res=n.webRes;
  WEB_PORTS.forEach(([k,l])=>{
    const s=String(v[k]??"").trim(),p=Number(s);
    if(!/^\d+$/.test(s)||p<1||p>65535){err[k]=i18n("Ввести число от 1 до 65535");return}
    if(res&&p>=res.from&&p<=res.to){err[k]=`${i18n("Порты")} ${res.from}–${res.to} ${i18n("веб-сервер занимает под видео. Выбрать другой порт")}`;return}
    (by.get(p)||by.set(p,[]).get(p)).push([k,l]);
  });
  // Два одинаковых порта: ошибка — у поля, которое пользователь менял последним, иначе у второго поля
  by.forEach(g=>{if(g.length<2)return;
    const bad=g.some(([k])=>k===st.last)?g.filter(([k])=>k===st.last):g.slice(1);
    bad.forEach(([k])=>{const other=g.find(([x])=>x!==k);err[k]=`${i18n("Этот порт уже занимает поле")} «${i18n(other[1])}»`})});
  if(!String(v.prefix||"").startsWith("/"))err.prefix=i18n("Префикс начинается с «/», например /vms");
  else if(/\s/.test(v.prefix))err.prefix=i18n("Убрать пробелы из префикса");
  if(st.cert&&!st.key)err.key=i18n("Указать файл ключа. Без ключа HTTPS не работает");
  if(st.key&&!st.cert)err.cert=i18n("Указать файл сертификата. Без сертификата HTTPS не работает");
  const ce=st.check?.err;
  if(ce&&ce.code==="VALIDATION_FAILED"&&/^\/params\/(certificate|privateKey)Path$/.test(ce.field||"")){
    const f=ce.field==="/params/privateKeyPath"?"key":"cert",r=ce.params?.reason;
    err[f]=r==="notFound"?i18n("Сервер не нашёл файл. Проверить путь."):r==="denied"?i18n("У службы сервера нет права читать файл. Дать ей право на чтение."):r==="notFile"?i18n("Это папка, а не файл. Выбрать файл."):`${i18n("Сервер не проверил файлы")}: ${problemText({problem:ce},n)}`;
  }else if(ce){
    const f=ce.field==="/params/privateKey"?"key":"cert",t=WEB_CERT_ERR[ce.code]?.[f];
    err[f]=t?i18n(t):ce.code==="DEVICE_OFFLINE"?i18n("Сервер без связи. Консоль не проверила файлы"):`${i18n("Сервер не проверил файлы")}: ${problemText({problem:ce},n)}`;
  }
  return err;
}
function webPrefix(v){const p=String(v.prefix||"/").trim()||"/";return p.endsWith("/")?p:p+"/"}
function webUrls(n,v,https){
  if(!v.on)return[];
  const host=n.ip||"localhost",port=(p,d)=>Number(p)===d?"":`:${p}`,out=[`http://${host}${port(v.http,80)}${webPrefix(v)}`];
  if(https)out.unshift(`https://${host}${port(v.https,443)}${webPrefix(v)}`);
  return out;
}
function webStatusText(n){
  const st=webOf(n);
  return !st.vals.on?i18n("выключен"):webHttpsOn(n,st)?"HTTPS":"HTTP";
}
// Плитка на вкладке «Общие»: состояние веб-сервера и ONVIF-сервера, щелчок открывает вкладку «Веб, RTSP, ONVIF»
function webTileHtml(n){
  if(!webHas(n))return"";
  return`<button type="button" class="mc" data-web-tile${pfa(n,"webServer")} ${onEv("click",["goTab","web"])}><span>${i18n("Веб, RTSP, ONVIF")}</span><b>${escHtml(webStatusText(n))} · ONVIF ${escHtml(onvifState(n)===false?i18n("выключен"):String(webOf(n).vals.onvif))}</b></button>`;
}
function webPortFld(n,k,l,err,dis){
  const v=webOf(n).vals;
  return`<div class="web-f"><label for="web-${k}">${i18n(l)}</label><input id="web-${k}" type="text" inputmode="numeric" maxlength="5" value="${escHtml(v[k])}" ${dis} aria-invalid="${!!err[k]}" ${onEv("input",["webInput",`${n.id}`,`${k}`,onEv.el])} ${onEv("change",["webCommit",`${n.id}`,`${k}`,onEv.el])}><div class="fld-err" data-web-err="${k}">${escHtml(err[k]||"")}</div></div>`;
}
// Флажок, а не переключатель: значение вступает в силу только после «Применить» в плане
function webSwHtml(n,k,title,hint,dis=""){
  const on=!!webOf(n).vals[k];
  return`<label class="web-cb"><input type="checkbox" data-web-cb="${k}" ${on?"checked":""} ${dis} ${onEv("change",["webToggle",`${n.id}`,`${k}`])}><span>${i18n(title)}<small>${i18n(hint)}</small></span></label>`;
}
function webAddrHtml(n){
  // Правило 2 версии профиля: поля ip нет в версии сервера — адреса консоль не знает
  if(nodeFieldOff(n,"ip"))return"";
  const st=webOf(n),u=webUrls(n,st.vals,webHttpsOn(n,st));
  if(!u.length)return`<span class="sub">${i18n("Веб-сервер выключен. Браузер и мобильные клиенты не подключатся к серверу.")}</span>`;
  return`<span class="web-addr-l">${i18n("Адрес")}:</span> ${u.map(x=>copyChipHtml(x,"Адрес")).join(" ")}`;
}
function webDay(iso){const d=new Date(iso);return isNaN(d)?"—":`${String(d.getDate()).padStart(2,"0")}.${String(d.getMonth()+1).padStart(2,"0")}.${d.getFullYear()}`}
function webCertHtml(n,err,dis){
  const st=webOf(n),info=webCertNow(n,st),srvCert=!st.drop&&!st.cert&&!st.key&&!!n.webCert;
  const ro=can("runUnitAction")?dis:"disabled";
  const shown=k=>st[k]?`<span class="web-file-n">${lu("file-text")} ${escHtml(st[k].name)}</span>`
    :srvCert?`<span class="web-file-n">${lu(k==="key"?"lock":"file-text")} ${escHtml(k==="key"?i18n("сервер хранит ключ"):n.webCert.fileName||i18n("сертификат на сервере"))}</span>`
    :`<span class="sub">${i18n("Файл не выбран")}</span>`;
  const pick=(k,l)=>`<div class="web-f web-f-wide"><label>${i18n(l)}</label><div class="web-file" data-web-file="${k}">${shown(k)}
      <label class="btn s web-file-b">${i18n(st[k]||srvCert?"Другой файл":"Выбрать файл")}<input type="file" hidden accept=".pem,.crt,.cer,.key" ${ro} ${onEv("change",["webFile",`${n.id}`,`${k}`,onEv.files])}></label></div><div class="fld-err" data-web-err="${k}">${escHtml(err[k]||"")}</div></div>`;
  // Откуда файлы: с компьютера человека или с диска сервера (окно выбора файла на сервере). Нет команды files.list — только компьютер
  const canSrv=spHas(),srvSrc=canSrv&&st.src==="srv";
  const pickSrv=(k,l,ty)=>`<div class="web-f web-f-wide"><label>${i18n(l)}</label><div class="gb-in"><input data-sp="web:${escHtml(n.id)}:${k}" value="${escHtml(st[k]?.path||"")}" placeholder="${k==="cert"?"D:\\Certs\\fullchain.pem":"D:\\Certs\\privkey.pem"}" ${ro} ${onEv("change",["webPathIn",`${n.id}`,k,onEv.value])}>${ro?"":spBtn({mode:"file",sid:`${n.id}`,type:ty,val:st[k]?.path||""})}</div><div class="fld-err" data-web-err="${k}">${escHtml(err[k]||"")}</div></div>`;
  const srcSel=canSrv?`<div class="web-src" role="radiogroup" aria-label="${i18n("Где файлы")}" data-web-src><span class="sub">${i18n("Где файлы")}</span>${[["pc","На этом компьютере"],["srv","На сервере"]].map(([v,t])=>`<label><input type="radio" name="web-src" ${st.src===v?"checked":""} ${ro} ${onEv("change",["webSrc",`${n.id}`,v])}>${i18n(t)}</label>`).join("")}</div>`:"";
  const hint=srvSrc?i18n("Сервер прочитает файлы по этим путям после «Применить». Сервер проверит, что ключ подходит к сертификату."):`${i18n("Консоль отправит файлы на сервер")} «${escHtml(locName(n))}» ${i18n("после «Применить». Сервер проверит, что ключ подходит к сертификату, и сохранит ключ у себя. Консоль ключ больше не покажет. Формат PEM: .pem, .crt, .key. Файлы PFX не подходят. Ключ — без пароля.")}`;
  const days=info?Math.ceil((Date.parse(info.notAfter)-Date.now())/86400000):0;
  const sum=info?`<div class="web-cert" data-web-cert>
      <div><span>${i18n("Кому выдан")}</span><b>${escHtml(info.subject)}</b>${info.wildcard?` <span class="bd">${i18n("wildcard: все поддомены")}</span>`:""}</div>
      <div><span>${i18n("Кем выдан")}</span><b>${escHtml(info.issuer)}</b></div>
      <div><span>${i18n("Действует")}</span><b>${webDay(info.notBefore)} – ${webDay(info.notAfter)}</b> <span class="sub" data-web-days>${uiLang==="ru"?`ещё ${days} ${plural(days,"день|дня|дней")}`:`${days} ${days===1?"day":"days"} left`}</span></div>
      <div><span>${i18n("Проверка")}</span><b>${i18n(info.keyMatches?"ключ подходит к сертификату":"ключ не подходит к сертификату")}</b></div>
      <div><span>${i18n("Цепочка")}</span><b>${i18n(info.chain==="full"?"полная":info.chain==="self"?"нет: сертификат самоподписанный":"без промежуточного сертификата")}</b></div>
    </div>${info.chain==="partial"?`<div class="nt bk-warn">${lu("triangle-alert")} ${i18n("В файле нет промежуточного сертификата. Часть браузеров не доверит серверу. Указать файл с полной цепочкой (обычно fullchain.pem).")}</div>`:""}
    ${info.chain==="self"?`<div class="nt bk-warn">${lu("triangle-alert")} ${i18n("Браузеры покажут предупреждение «Подключение не защищено». Для доступа из интернета указать сертификат центра сертификации.")}</div>`:""}`
    :st.checking?`<p class="sub" data-web-checking>${i18n("Сервер проверяет файлы…")}</p>`:"";
  const none=!st.cert&&!st.key&&!srvCert?`<div class="nt">${i18n(st.drop?"Консоль уберёт сертификат после «Применить». Веб-сервер будет работать только по HTTP.":"Сертификата нет, поэтому веб-сервер работает только по HTTP. Чтобы включить HTTPS, указать файл сертификата и файл ключа.")}</div>`:"";
  return card("Сертификат HTTPS",`${none}${srcSel}<div class="web-row">${srvSrc?pickSrv("cert","Путь к сертификату","cert")+pickSrv("key","Путь к ключу","key"):pick("cert","Файл сертификата")+pick("key","Файл ключа")}</div>
    <p class="sub web-hint">${hint} ${i18n("Подходят сертификаты TLS 1.2 и 1.3, в том числе wildcard (*.example.ru) — один сертификат на все поддомены.")}</p>${sum}`,
    st.cert||st.key||srvCert?`<span class="tfoot-gap"></span><button type="button" class="btn s" data-web-clear ${ro} ${onEv("click",["webClearCert",`${n.id}`])}>${i18n("Убрать сертификат")}</button>`:"");
}
function webSrvHtml(n){
  const st=webOf(n),v=st.vals,err=webErrors(n),dis=v.on?"":"disabled",res=n.webRes;
  const main=card("Веб-сервер",`
    ${webSwHtml(n,"on","Веб-сервер включён","Через веб-сервер к серверу подключаются браузер, мобильные клиенты и внешние программы по HTTP API.")}
    <div class="web-body ${v.on?"":"web-dim"}">
      <div class="web-row">${webPortFld(n,"http","Порт HTTP",err,dis)}${webPortFld(n,"https","Порт HTTPS",err,dis)}
        <div class="web-f"><label for="web-prefix">${i18n("Префикс адреса")}</label><input id="web-prefix" type="text" spellcheck="false" maxlength="200" value="${escHtml(v.prefix)}" ${dis} aria-invalid="${!!err.prefix}" ${onEv("input",["webInput",`${n.id}`,"prefix",onEv.el])} ${onEv("change",["webCommit",`${n.id}`,"prefix",onEv.el])}><div class="fld-err" data-web-err="prefix">${escHtml(err.prefix||"")}</div></div></div>
      <div class="web-addr" data-web-addr>${webAddrHtml(n)}</div>
      ${res?`<p class="sub web-hint"${pfa(n,"webReservedPorts")}>${i18n("Для видео в браузере веб-сервер также занимает порты")} ${res.from}–${res.to} (${i18n("9001 и по одному на ядро процессора")}). ${i18n("Открыть эти порты в сетевом экране сервера.")}</p>`:""}
    </div>`,`<span class="tfoot-gap"></span><span class="bd ${v.on?"":"off"}" data-web-badge>${escHtml(webStatusText(n))}</span>`);
  const video=card("Видео и запросы из браузера",`
    ${webSwHtml(n,"recode","Перекодировать видео для браузера","Веб-сервер переводит видео, которое браузер не показывает (например, H.265), в формат для браузера. Это нагружает процессор сервера. Выключено: браузер получает видео как есть.",dis)}
    ${webSwHtml(n,"cors","Разрешить запросы с других сайтов (CORS)","Веб-приложения с других адресов смогут обращаться к веб-серверу из браузера. Включить, если ваше веб-приложение работает на другом адресе.",dis)}`);
  const rp=Number(v.rtsp);
  const rtsp=card("RTSP-сервер",`<div class="web-row">${webPortFld(n,"rtsp","Порт RTSP",err,"")}${webPortFld(n,"rtspHttp","Порт RTSP через HTTP",err,"")}</div>
    <p class="sub web-hint">${i18n("Плееры и другие системы забирают видео с сервера по RTSP. Они входят под именем и паролем пользователя консоли и получают видео только тех камер, которые этот пользователь может смотреть по своим правам.")}</p>
    <div class="web-rtsp-ex"><span class="web-addr-l">${i18n("Адрес потока камеры")}:</span> ${copyChipHtml(`rtsp://${i18n("имя")}:${i18n("пароль")}@${(nodeFieldOff(n,"ip")?"":n.ip)||"localhost"}${rp===554?"":":"+v.rtsp}/hosts/${i18n("ИМЯ-СЕРВЕРА")}/DeviceIpint.N/SourceEndpoint.video:0:0`,"Адрес")} <span class="sub web-rtsp-n">${i18n("N — номер камеры, имя сервера — заглавными буквами")}</span></div>
    <p class="sub web-hint">${i18n("Имя пользователя для RTSP начинается с латинской буквы и содержит только латинские буквы, цифры и символы / - _ . : +")}</p>
    <p class="sub web-hint" data-rtsp-advice>${i18n("Для программы (видеостены, регистратора) заведите служебного пользователя с ролью «только просмотр». Тогда программа не получит больше камер, чем нужно, и не зависит от пароля человека.")}${can("listAccessKeys")?` ${i18n("Выпустите этому пользователю ключ доступа. В адресе RTSPS стоят идентификатор и секрет ключа, а не имя и пароль пользователя. Ключ можно отозвать отдельно.")} <button type="button" class="lk" ${onEv("click",["setApp","acc"],["accGo","keys"])}>${i18n("Ключи доступа")}</button>`:""}</p>`);
  // Правило 2 версии профиля: настройки веб-, RTSP- и ONVIF-сервера — поле webServer, сертификат — webCertificate
  const wsWrap=h=>pfw(n,"webServer",h);
  return`<div class="web-tab">${wsWrap(main)}${pfw(n,"webCertificate",webCertHtml(n,err,dis))}${wsWrap(video)}${wsWrap(rtsp)}${wsWrap(onvifCardHtml(n,err))}</div>`;
}
// Камеры сервера, у которых поток в MJPEG: ONVIF-сервер их не отдаёт. Список — запрос /units?serverId, все страницы;
// кодек — что отдаёт камера (properties.codec) или что задала консоль на вкладке «Видео» (заглушка cvCfg)
const ONVIF_MJ=new Map();   // uid сервера → {cams: [{uid, name, codec}] | null, err}
function onvifMjpegOf(n){
  let m=ONVIF_MJ.get(n.id);if(m)return m;
  m={cams:null,err:false};ONVIF_MJ.set(n.id,m);
  unitsAll({serverId:n.id,implements:"vms.camera/1"}).then(items=>{m.cams=items.map(u=>({uid:u.uid,name:u.name,codec:u.properties?.codec||""}))})
    // Отказ: сообщение остаётся до следующего открытия вкладки, тогда консоль спросит снова
    .catch(()=>{m.err=true;ONVIF_MJ.delete(n.id)})
    // Только блок камер, без перерисовки карточки: курсор в поле порта остаётся на месте
    .finally(()=>{const box=app==="hw"&&sel===n.id&&tab==="web"&&document.querySelector("[data-onvif-mj-box]");if(box)box.innerHTML=onvifMjHtml(n,m)});
  return m;
}
function onvifMjpegCams(n,m=onvifMjpegOf(n)){
  const is=x=>/mjpe?g/i.test(x||"");
  if(!m.cams)return null;
  return m.cams.filter(c=>{const cfg=cvCfg.get(c.uid)?.streams;return cfg?Object.values(cfg).some(x=>is(x.codec)):is(c.codec)});
}
function onvifGoCam(uid){openNode(uid,{app:"hw",tab:"vid"});hwFlashLanding()}
function onvifDpOk(v){return!!v&&verCmp(v,ONVIF_DP_MIN)>=0}
function onvifPortOk(v){const s=String(v??"").trim();return/^\d+$/.test(s)&&+s>=1&&+s<=65535}
function onvifAddr(n,v){return`${n.ip||"localhost"}:${String(v.onvif).trim()}`}
function onvifAddrHtml(n){
  const v=webOf(n).vals;
  if(onvifState(n)===false||!onvifPortOk(v.onvif)||nodeFieldOff(n,"ip"))return"";
  return`<span class="web-addr-l">${i18n("Адрес для другой VMS")}:</span> ${copyChipHtml(onvifAddr(n,v),"Адрес")}`;
}
// Метка в заголовке блока: состояние и порт («работает · порт 8081»); сервер не сообщает состояние — только порт
function onvifBadge(n){
  const v=webOf(n).vals,st=onvifState(n);
  if(!onvifPortOk(v.onvif))return i18n("нет порта");
  const port=String(v.onvif).trim();
  return st===undefined?`${i18n("порт")} ${port}`:bridgeT(st?"работает · порт {порт}":"выключен · порт {порт}",{порт:port});
}
function onvifMjHtml(n,m=onvifMjpegOf(n)){
  const mj=onvifMjpegCams(n,m);
  if(!mj)return`<p class="sub web-hint" data-onvif-mjpeg>${i18n(m.err?"Консоль не получила список камер сервера.":"Консоль проверяет кодеки камер…")}</p>`;
  if(!mj.length)return`<p class="sub web-hint onvif-ok" data-onvif-mjpeg>${lu("circle-check")} <span>${i18n("На сервере нет камер с кодеком MJPEG, поэтому ONVIF-сервер отдаёт все камеры.")}</span></p>`;
  const k=mj.length;
  return`<div class="nt bk-warn" data-onvif-mjpeg>${lu("triangle-alert")} ${uiLang==="ru"?`У ${k} ${plural(k,"камеры|камер|камер")} кодек MJPEG. ONVIF-сервер не отдаёт эти камеры. Чтобы другая VMS получила их видео, сменить кодек камеры на H.264 или H.265.`:`${k} ${k===1?"camera uses":"cameras use"} the MJPEG codec. The ONVIF server does not send these cameras. To give their video to another VMS, change the camera codec to H.264 or H.265.`}
      <div class="onvif-mj">${mj.slice(0,8).map(c=>`<button type="button" class="lk" ${onEv("click",["onvifGoCam",`${c.uid}`])}>${escHtml(c.name)}</button>`).join(", ")}${k>8?` ${i18n("и ещё")} ${k-8}`:""}</div></div>`;
}
function onvifCardHtml(n,err){
  const v=webOf(n).vals,st=onvifState(n),dp=srvProp(n,"driversPackVersion");
  const req=`<ul class="onvif-req">
      ${dp!==undefined?`<li class="${onvifDpOk(dp)?"ok":"bad"}">${lu(onvifDpOk(dp)?"circle-check":"circle-x")} <span>${i18n("ONVIF-серверу нужен Drivers Pack 3.74 или новее. На сервере версия")} <b>${escHtml(dp)}</b>.</span></li>`:""}
      <li>${lu("network")} <span>${i18n("Открыть порт ONVIF-сервера в сетевом экране сервера. Задать каждому узлу свой порт ONVIF-сервера.")}</span></li>
    </ul>`;
  // Состояние — только чтение: консоль ONVIF-сервер не включает (в Axxon One его включает переменная на компьютере сервера)
  const what=i18n("Другие VMS и программы ONVIF (например, ONVIF Device Manager) добавляют этот сервер как регистратор и получают видео его камер.");
  const state=st===true?`<p class="sub web-hint onvif-ok" data-onvif-state="on">${lu("circle-check")} <span><b>${i18n("ONVIF-сервер работает.")}</b> ${what}</span></p>`
    :st===false?`<div class="nt" role="status" data-onvif-state="off"><span class="st-dot st-off"></span> <b>${i18n("ONVIF-сервер выключен.")}</b> ${i18n("Консоль не включает ONVIF-сервер. Чтобы включить, на компьютере сервера задать системную переменную NGP_ONVIFSERVER_ENDPOINT с IP-адресом сервера и перезапустить сервер.")}</div>`
    :`<p class="sub web-hint" data-onvif-state="unknown">${what}</p>`;
  return card("ONVIF-сервер",`
    ${state}
    <div class="web-body">
      <div class="web-row">${webPortFld(n,"onvif","Порт ONVIF-сервера",err,"")}</div>
      ${st===false?`<p class="sub web-hint" data-onvif-off-hint>${i18n("Сервер начнёт принимать запросы ONVIF на этом порту, когда ONVIF-сервер включат.")}</p>`:""}
      <div class="web-addr" data-onvif-addr>${onvifAddrHtml(n)}</div>
      ${req}
      <div data-onvif-mj-box>${onvifMjHtml(n)}</div>
    </div>`,`<span class="tfoot-gap"></span><span class="bd ${st===false?"off":""}" data-onvif-badge>${escHtml(onvifBadge(n))}</span>`);
}
// После ввода: адрес и ошибки — без перерисовки карточки
// typing — поле, в котором пользователь ещё вводит: его новую ошибку консоль покажет после ухода из поля, исправленную — сразу
function webRefresh(id,typing){
  const n=find(id)?.n;if(!n)return;
  const err=webErrors(n);
  document.querySelectorAll("[data-web-err]").forEach(el=>{
    const k=el.dataset.webErr;if(k===typing&&err[k]&&!el.textContent)return;el.textContent=err[k]||"";
    el.parentElement?.querySelector("input:not([type=file])")?.setAttribute("aria-invalid",String(!!err[k]));
  });
  const a=document.querySelector("[data-web-addr]");if(a)a.innerHTML=webAddrHtml(n);
  const o=document.querySelector("[data-onvif-addr]");if(o)o.innerHTML=onvifAddrHtml(n);
  const ob=document.querySelector("[data-onvif-badge]");if(ob)ob.textContent=onvifBadge(n);
}
function webValText(k,v){
  if(k==="on")return i18n(v?"включён":"выключен");
  if(k==="cors"||k==="recode")return i18n(v?"включено":"выключено");
  return String(v??"")||"—";
}
function webApiVal(k,v){return WEB_PORTS.some(([p])=>p===k)?Number(v):k==="prefix"?String(v??"").trim():!!v}
// Строки плана: одна на изменённое поле (шаг операции), сертификат — отдельная строка с запросом до операции
function webPlanRows(n,out){
  if(!webHas(n))return;
  const st=webStore.get(n.id);if(!st)return;
  if(st.base)Object.keys(WEB_DEF).forEach(k=>{
    if(String(st.base[k])===String(st.vals[k]))return;
    out.push({node:n,webKey:k,from:st.base[k],to:st.vals[k],label:k==="onvif"?`${i18n("ONVIF-сервер")}: ${i18n("Порт")}`:`${i18n(k.startsWith("rtsp")?"RTSP-сервер":"Веб-сервер")}: ${i18n(WEB_LBL[k])}`,fromT:webValText(k,st.base[k]),toT:webValText(k,st.vals[k])});
  });
  const lb=`${i18n("Веб-сервер")}: ${i18n("Сертификат HTTPS")}`,was=n.webCert?n.webCert.subject:"—";
  if(st.cert&&st.key)out.push({node:n,webCert:"set",pem:webPem(st),label:lb,fromT:was,
    toT:st.check?.info?`${st.check.info.subject} (${st.cert.path||st.cert.name})`:st.cert.path||st.cert.name});
  else if(st.drop&&n.webCert)out.push({node:n,webCert:"remove",label:lb,fromT:was,toT:i18n("нет, только HTTP")});
}
function webPlanBlock(n){
  if(!webHas(n))return"";
  const st=webStore.get(n.id);if(!st)return"";
  if(Object.keys(webErrors(n)).length)return"Исправить ошибки на вкладке «Веб, RTSP, ONVIF»";
  if(st.checking)return"Подождать: сервер проверяет файлы сертификата";
  return"";
}
// Шаг операции: поле webServer — JSON Merge Patch, остальные поля сервер не трогает
function webItem(n,r){return{uid:n.id,patch:{properties:{webServer:{[WEB_API[r.webKey]]:webApiVal(r.webKey,r.to)}}}}}
// Отдельный запрос до операции: сертификат веб-сервера (webcert.set, webcert.remove) и команды сервера (setLogLevel)
function webCallOf(r){return!!r.webCert||!!r.srvCmd}
function webCallRun(n,r){
  const go=r.srvCmd?unitAction(n.id,r.srvCmd,{level:r.level}):r.webCert==="set"?unitAction(n.id,"webcert.set",r.pem):unitAction(n.id,"webcert.remove",{});
  // Сервер принял ключ — строка плана его забывает: отчёт очереди и тост «Отменить» держат строку дольше «Применить».
  // При отказе ключ остаётся для «Повторить неудачные» до закрытия отчёта
  return go.then(()=>{r.pem=null;return API.get(`/units/${n.id}`)}).then(u=>hwApplyUnit(u));
}
// «Применить» и «Сбросить»: черновик веб-сервера и выбранные файлы забываются, значения снова идут от сервера
function webPlanForget(id){webStore.delete(id);srvLogDraft.delete(id);srvSdDraft.delete(id)}
// ONVIF-сервер в плане: новый порт перезапускает ONVIF-сервер; у выключенного ONVIF-сервера порт только сохраняется
function onvifPlanNote(n,d){
  const v=webOf(n).vals,who=`${i18n("Сервер")} «${escHtml(locName(n))}»`,addr=`<b>${escHtml(onvifAddr(n,v))}</b>`;
  const t=onvifState(n)===false?`${who} ${i18n("сохранит порт ONVIF-сервера. ONVIF-сервер выключен, поэтому другие VMS ничего не заметят.")}`
    :`${who} ${i18n("перезапустит ONVIF-сервер. Другие VMS потеряют видео этого сервера на время перезапуска.")} ${i18n("Новый адрес для другой VMS")}: ${addr}. ${i18n("Поменять адрес устройства в другой VMS.")}`;
  return`<div class="nt bk-warn" data-plan-onvif>${lu("triangle-alert")} ${t}</div>`;
}
// Предупреждение в плане: что перезапустится и где искать веб-сервер после применения
function webPlanNote(n,d){
  const rows=d.filter(r=>(r.webKey&&r.webKey!=="onvif")||r.webCert),ov=d.some(r=>r.webKey==="onvif");if(!rows.length&&!ov)return"";
  const ovNote=ov?onvifPlanNote(n,d):"";
  if(!rows.length)return ovNote;
  const st=webOf(n),was=webUrls(n,st.base||st.vals,!!n.webCert),now=webUrls(n,st.vals,webHttpsOn(n,st));
  const web=rows.some(r=>r.webCert||!r.webKey.startsWith("rtsp")),rt=rows.some(r=>r.webKey&&r.webKey.startsWith("rtsp"));
  const moved=JSON.stringify(was)!==JSON.stringify(now);
  return`<div class="nt bk-warn" data-plan-web>${lu("triangle-alert")} ${i18n("Сервер")} «${escHtml(locName(n))}» ${i18n("перезапустит")} ${web&&rt?i18n("веб-сервер и RTSP-сервер"):web?i18n("веб-сервер"):i18n("RTSP-сервер")}. ${i18n("Клиенты потеряют связь с сервером на время перезапуска.")}
    ${web&&moved?`<br>${now.length?`${i18n("Новый адрес")}: <b>${now.map(escHtml).join(" · ")}</b>. ${i18n("Если консоль открыта через этот веб-сервер, открыть её снова по новому адресу.")}`:i18n("После применения браузер и мобильные клиенты не подключатся к серверу. Если консоль открыта через этот веб-сервер, она потеряет связь с сервером.")}`:""}</div>
    ${ovNote}${rows.some(r=>r.webCert)?`<p class="sub" data-plan-webcert>${rows.some(r=>r.webCert==="set"&&r.pem&&r.pem.certificatePath)?i18n("Консоль отправит серверу пути к файлам отдельным запросом до операции. Сервер прочитает файлы сам. «Отменить» после применения пути не вернёт."):i18n("Сертификат консоль отправит на сервер отдельным запросом до операции. «Отменить» после применения его не вернёт.")}</p>`:""}`;
}

// ── Метки сервера ──
function serverLabelAdd(id,v){
  const n=find(id)?.n,x=String(v||"").trim();if(!n||!x)return;
  if(!(n.labels||[]).includes(x))n.labels=[...(n.labels||[]),x];
  setD(true);paint();
}
// ── Службы сервера ──
// Вкладка «Службы» сервера читает службы этого сервера сама: Email, SMS и экспорт — по serverId, динамик сервера и
// пульт — по parentId. Пока ответа нет, вкладка пишет «Консоль читает службы сервера…», а не «Нет служб»
const srvSvcRead=new Map();   // id сервера → "busy" | "done"
function srvSvcEnsure(n){
  if(srvSvcRead.has(n.id))return;
  srvSvcRead.set(n.id,"busy");
  const k1=[...SVC_TYPES].flatMap(kindsOfScreen).join(","),k2=[...SRV_SVC_TYPES].flatMap(kindsOfScreen).join(",");
  Promise.all([k1?unitsAll({serverId:n.id,kind:k1}):[],k2?unitsAll({parentId:n.id,kind:k2}):[]])
    .then(([a,b])=>hwAddUnits([...a,...b].filter(u=>!INFRA_SCREENS.has(handScreen(u.kind)))))
    .catch(()=>{})
    .finally(()=>{srvSvcRead.set(n.id,"done");if(sel===n.id&&tab==="svc")gear()});
}
// ── Нагрузка сервера ──
function serverLoadHtml(s){
  const offline=s.online===false;
  const v=x=>offline?"—":x+"%";
  return`<div class="mx" style="margin-top:10px">
    <div class="mc"><span>${i18n("ЦПУ")}</span><b>${v(s.cpu??0)}</b></div>
    <div class="mc"><span>${i18n("ОЗУ")}</span><b>${v(s.ram??s.cpu??0)}</b></div>
    <div class="mc"><span>${i18n("Сеть")}</span><b>${v(s.net??0)}</b></div>
    <div class="mc"><span>${i18n("Диск")}</span><b>${v(s.disk??0)}</b></div>
  </div>${offline?`<p class="sub"${unitFieldAbsentOff(nodeKind(s),s.id,"telemetry")?"":pfa(s,"telemetry")}>${i18n("Нет связи с сервером. Показатели недоступны.")}</p>`:""}`;
}
// ── Версии сервера и состояние лицензии: поля vms.server/1 с сервера ──
// Версии, имя компьютера и состояние сервер отдаёт в properties (профиль vms.server/1 1.4+). Консоль берёт их из полного
// объекта (unitProps), а не считает сама. Нет поля — нет и строки (правило 5); нет значения state — состояние по связи.
function srvProp(n,k){const v=unitProps.get(n.id)?.[k];return v===null?undefined:v}
// Версии сравниваются по числам частей: «3.0.0.9» старше «3.0.0.42». Хвост после пробела («x64») не считается.
function verCmp(a,b){
  const p=v=>String(v||"").split(" ")[0].split(".").map(x=>parseInt(x,10)||0),x=p(a),y=p(b);
  for(let i=0;i<Math.max(x.length,y.length);i++){const d=(x[i]||0)-(y[i]||0);if(d)return d}
  return 0;
}
const SRV_STATE={active:"Работает",starting:"Запускается",stopped:"Остановлен",noLink:"Нет связи"};
// Незнакомое значение state называет stateText сервера; без state — связь сервера, как в дереве
function srvStateText(n){
  const s=srvProp(n,"state");
  if(s!==undefined)return SRV_STATE[s]?i18n(SRV_STATE[s]):String(srvProp(n,"stateText")||s);
  return i18n(n.online===false?"Нет связи":"Работает");
}
// Лицензия живёт у домена: карточка сервера берёт тот же ключ, что и раздел «Опции» → «Лицензии».
// short и text приходят уже переведёнными: в них числа.
function srvVerLic(n){
  const d=domainOf(n.id);
  if(!d)return{state:"missing",short:i18n("Ключа нет"),text:i18n("Сервер не входит в домен, поэтому у него нет ключа.")};
  const L=licOfDomain(d);
  if(!L)return{state:"missing",short:i18n("Ключа нет"),domId:d.id,text:i18n("У домена нет ключа, поэтому его камеры не работают.")};
  const j=L.doms.indexOf(d),f=licCamFeat(L),r=f?licDomRest(L,j,f):null;
  const cam=f?` ${i18n("Камеры")}: ${f.by[j]} ${i18n("из")} ${f.lim[j]??licTot(f.total)}, ${r.say}.`:"";
  const text=L.none?i18n("У домена нет ключа, поэтому его камеры не работают.")
    :`${licKeyName(L)}${L.serial!=="—"?`, ${i18n("тип")} ${L.product}`:""}. ${licExpText(L)}${cam}`;
  return{state:L.state,short:licShortState(L),domId:d.id,keyId:L.none?"":L.id,text};
}
// Версия домена — старшая среди его серверов на связи: с ней консоль и сравнивает этот сервер.
// Сервер без полной записи (версия ещё не прочитана) в сравнении не участвует
function srvVerDomainBest(n){
  const d=domainOf(n.id);
  if(!d)return null;
  const all=(d.servers||[]).filter(s=>s.online!==false).map(s=>srvProp(s,"version")).filter(Boolean).sort(verCmp);
  return all.length?all[all.length-1]:null;
}
function srvVerWarn(n){
  const v=srvProp(n,"version"),cl=srvProp(n,"clientVersion"),best=srvVerDomainBest(n);
  if(v&&best&&verCmp(best,v)>0)return i18n("Этот сервер старше других серверов домена:")+" "+v+" "+i18n("против")+" "+best+". "+i18n("Обновить этот сервер до версии домена.");
  if(v&&cl&&verCmp(cl,v)<0)return i18n("Клиент на этом сервере старше самого сервера:")+" "+cl+" "+i18n("против")+" "+v+". "+i18n("Когда оператор подключится в следующий раз, сервер предложит обновить клиент.");
  return"";
}
// Метка для оглавления вкладки: краткий итог блока (csSumOf читает data-cs-sum)
function csSumAt(html,sum){return sum?String(html).replace(/^<div class="card"/,`<div class="card" data-cs-sum="${escHtml(sum)}"`):html}
function srvVerHtml(n){
  const lc=srvVerLic(n),warn=srvVerWarn(n),ver=srvProp(n,"version");
  const go=lc.domId?onEv("click",["pick",`${lc.domId}`],["goTab","lic"]):"";
  // Все значения — плитки одного вида, как «ЦПУ», «ОЗУ», «Сеть», «Диск»; предупреждение — рамка плитки и строка текста
  const tile=(k,l,v,bad)=>v===undefined||v===""?"":`<div class="mc${bad?" mc-warn":""}"${pfa(n,k)}><span>${i18n(l)}</span><b>${escHtml(String(v))}</b></div>`;
  const best=srvVerDomainBest(n),cl=srvProp(n,"clientVersion");
  const oldSrv=!!(ver&&best&&verCmp(best,ver)>0),oldCl=!oldSrv&&!!(ver&&cl&&verCmp(cl,ver)<0);
  const licTile=lc.domId?`<button type="button" class="mc" data-ver-lic ${go}><span>${i18n("Лицензия домена")}</span><b>${escHtml(lc.short)}</b></button>`:`<div class="mc" data-ver-lic><span>${i18n("Лицензия домена")}</span><b>${escHtml(lc.short)}</b></div>`;
  return csSumAt(card("Версии и лицензия",
    `<div class="mx">${tile("version","Версия сервера",ver,oldSrv)}${tile("clientVersion","Версия клиента",cl,oldCl)}${tile("driversPackVersion","Drivers Pack",srvProp(n,"driversPackVersion"))}${tile("detectorPackVersion","DetectorPack",srvProp(n,"detectorPackVersion"))}${tile("hostname","Имя компьютера",srvProp(n,"hostname"))}${tile("state","Состояние сервера",srvStateText(n))}${licTile}</div>
      ${warn?`<p class="sub mc-warn-t" role="status" data-ver-warn style="margin-top:10px">${lu("triangle-alert")} ${escHtml(warn)}</p>`:""}
      <p class="sub" style="margin-top:10px">${escHtml(lc.text)}${lc.domId?` <button class="lk" ${go}>${i18n("Лицензии домена")}</button>`:""}${lc.keyId&&licPageOn()?` <button class="lk" ${onEv("click",["licGoAll",`${lc.domId}`,`${lc.keyId}`])}>${i18n("Все ключи и домены")}</button>`:""}</p>
      <p class="sub">${i18n("Drivers Pack и DetectorPack обновляет установщик на самом сервере. Консоль их не обновляет.")}</p>`),ver||"");
}
// ── Журнал сервера: уровень до перезапуска и очистка (поля и команды vms.server/1 с сервера) ──
// Axxon One (Lexiro 568876): уровень журнала меняют на время — до перезапуска сервера; после перезапуска сервер берёт
// уровень из утилиты управления журналами (logLevelBase). Уровень правится черновиком карточки: строка плана — команда
// setLogLevel отдельным запросом до операции (как webcert.set). Очистка — окно с вводом числа файлов, отсчёт в тосте,
// команда clearLogs; итог {removed, freedBytes} — в тосте.
const SRV_LOG_WHAT={TRACE:"Сервер пишет все события.",DEBUG:"Сервер пишет отладку, сведения, предупреждения и ошибки.",INFO:"Сервер пишет сведения, предупреждения и ошибки.",WARN:"Сервер пишет предупреждения и ошибки.",ERROR:"Сервер пишет только ошибки."};
const srvLogDraft=new Map();   // uid сервера → уровень журнала, который ждёт «Применить»
const srvLogRun=new Set();     // uid сервера → команда очистки идёт
function srvAct(n,id){return(KINDS.get(nodeKind(n))?.actions||[]).find(a=>a.id===id&&!a.ruleOnly)||null}
// Уровни — из перечисления параметра команды; нет его — из схемы свойства logLevel
function srvLogLevels(n){
  const a=srvAct(n,"setLogLevel");
  return a?.params?.properties?.level?.enum||kindProps(nodeKind(n)).logLevel?.enum||[];
}
function srvLogSize(bytes){const en=uiLang==="en",gb=bytes/1073741824;return gb>=1?`${gb.toFixed(1).replace(".",en?".":",")} ${i18n("ГБ")}`:`${Math.max(1,Math.round(bytes/1048576))} ${i18n("МБ")}`}
function srvLogFiles(k){return uiLang==="ru"?`${k} ${plural(k,"файл|файла|файлов")} журнала`:`${k} log ${k===1?"file":"files"}`}
function srvLogAgo(iso){
  const t=Date.parse(iso);if(Number.isNaN(t))return"—";
  const d=Math.max(0,Math.floor((Date.now()-t)/864e5));
  return d?`${d} ${i18n(plural(d,"день|дня|дней"))} ${i18n("назад")}`:i18n("сегодня");
}
function srvLogHtml(n){
  const p=unitProps.get(n.id)||{},cur=srvProp(n,"logLevel"),base=srvProp(n,"logLevelBase")||cur,off=n.online===false;
  const setA=srvAct(n,"setLogLevel"),clrA=srvAct(n,"clearLogs"),levels=cur!==undefined&&setA?srvLogLevels(n):[];
  const hasFiles=p.logFiles!==undefined,hasBytes=p.logBytes!==undefined,hasOld="logOldestAt" in p;
  if(!levels.length&&!hasFiles&&!hasBytes&&!hasOld&&!clrA)return"";
  const dis=off?`disabled data-tip="${escHtml(i18n("Нет связи с сервером"))}"`:"";
  const lvl=srvLogDraft.get(n.id)??cur,tmp=cur!==undefined&&base!==undefined&&cur!==base;
  const opts=(levels.includes(lvl)?levels:[...levels,lvl]).map(v=>`<option value="${v}" ${lvl===v?"selected":""}>${v}${v===base?` · ${escHtml(i18n("после перезапуска"))}`:""}</option>`).join("");
  const what=SRV_LOG_WHAT[lvl]||"";
  // Нет связи — своё примечание, но временный уровень не прячем: он всё ещё действует до перезапуска
  const offNote=off?`<div class="nt" data-log-off>${i18n("Нет связи с сервером. Изменить уровень журнала и очистить журналы можно, когда связь вернётся.")}</div>`:"";
  const tmpNote=tmp?`<div class="nt" role="status" data-log-note>${i18n("Сервер пишет журнал на уровне")} <b>${escHtml(cur)}</b> ${i18n("до перезапуска. После перезапуска сервер вернётся к уровню")} <b>${escHtml(base)}</b>.${cur==="TRACE"||cur==="DEBUG"?` ${i18n("На этом уровне журнал быстро растёт и занимает диск.")}`:""}${off||!setA||lvl===base?"":` <button type="button" class="lk" ${onEv("click",["srvLogSet",`${n.id}`,base])}>${i18n("Вернуть уровень")} ${escHtml(base)}</button>`}</div>`:"";
  const files=Number(p.logFiles)||0,busy=srvLogRun.has(n.id)||SRV_LOG_CLR.has(n.id);
  const tip=off?"Нет связи с сервером":!files?"Журналов нет":"";
  const clearBtn=clrA?`<div class="ln" style="margin-top:10px"><button type="button" class="btn s" data-log-clear ${busy?`data-loading aria-busy="true" aria-disabled="true" data-tip="${escHtml(i18n("Консоль очищает журналы сервера"))}"`:tip?`disabled data-tip="${escHtml(i18n(tip))}"`:""} ${onEv("click",["srvLogClear",`${n.id}`])}>${i18n("Очистить журналы сервера…")}</button></div>`:"";
  const tiles=[hasBytes?`<div class="mc"${pfa(n,"logBytes")}><span>${i18n("Размер журналов")}</span><b>${p.logBytes?srvLogSize(p.logBytes):i18n("пусто")}</b></div>`:"",
    hasFiles?`<div class="mc"${pfa(n,"logFiles")}><span>${i18n("Файлов журнала")}</span><b>${files}</b></div>`:"",
    hasOld?`<div class="mc"${pfa(n,"logOldestAt")}><span>${i18n("Самая старая запись")}</span><b>${p.logOldestAt&&files?escHtml(srvLogAgo(p.logOldestAt)):"—"}</b></div>`:""].join("");
  return csSumAt(card("Журнал сервера",
    `${offNote}${tmpNote}
    ${levels.length?`<div class="g"><div data-log-level${pfa(n,"logLevel")}><label>${i18n("Уровень журнала")}</label><select ${dis} ${onEv("change",["srvLogSet",`${n.id}`,onEv.value])}>${opts}</select><div class="bk-hint" data-log-what>${i18n(what)}</div></div></div>`:""}
    ${tiles?`<div class="mx" style="margin-top:10px">${tiles}</div>`:""}
    ${clearBtn}
    ${levels.length?`<p class="sub" style="margin-top:10px">${i18n("Сервер меняет уровень после «Применить». Уровень действует до перезапуска сервера.")} ${i18n("Чтобы задать постоянный уровень, открыть утилиту управления журналами на самом сервере.")}</p>`:""}
    <p class="sub"${levels.length?"":` style="margin-top:10px"`}>${i18n("Старые журналы сервер удаляет сам по сроку хранения.")} <button type="button" class="lk" ${onEv("click",["srvLogGoKeep",`${n.id}`])}>${i18n("Срок хранения системного журнала")}</button></p>`),cur||"");
}
// Выбор уровня — правка черновика: значение сервера снимает строку плана
function srvLogSet(id,v){
  const f=find(id);if(!f)return;const n=f.n;
  const was=srvLogDraft.get(id)??srvProp(n,"logLevel");if(was===v)return;
  const hadFocus=document.activeElement?.closest?.("[data-log-level]");
  if(v===srvProp(n,"logLevel"))srvLogDraft.delete(id);else srvLogDraft.set(id,v);
  setD(true);paint();
  if(hadFocus)document.querySelector("#main [data-log-level] select")?.focus();   // стрелки клавиатуры идут дальше по списку
}
// Строка плана: команда setLogLevel — отдельный запрос до операции (webCallRun)
function srvPlanRows(n,out){
  const to=srvLogDraft.get(n.id),cur=srvProp(n,"logLevel");
  if(to===undefined||to===cur)return;
  out.push({node:n,srvCmd:"setLogLevel",level:to,label:i18n("Уровень журнала до перезапуска"),fromT:String(cur),toT:to});
}
function srvPlanNote(n,d){
  const r=d.find(x=>x.srvCmd==="setLogLevel");if(!r)return"";
  const base=srvProp(n,"logLevelBase")||r.fromT,back=r.level===base;
  const t=bridgeT(back?"Сервер начнёт писать журнал на уровне {уровень} сразу после «Применить». «Отменить» после применения уровень не вернёт: уровень меняет команда."
    :"Сервер начнёт писать журнал на уровне {уровень} сразу после «Применить». После перезапуска сервер вернётся к уровню {база}. «Отменить» после применения уровень не вернёт: уровень меняет команда.",{уровень:`<b>${escHtml(r.level)}</b>`,база:`<b>${escHtml(base)}</b>`});
  return`<div class="nt" data-plan-log>${t}</div>`;
}
function srvLogClear(id){
  const f=find(id);if(!f)return;const n=f.n,p=unitProps.get(id)||{},k=Number(p.logFiles)||0;
  if(!k||SRV_LOG_CLR.has(id)||srvLogRun.has(id))return;
  askConfirm("Очистить журналы сервера?",
    bridgeT("Сервер «{имя}» удалит {файлы}, {размер}. Сервер не тронет события и тревоги домена, записи архива и настройки сервера. Уровень журнала останется прежним.",{имя:locName(n),файлы:srvLogFiles(k),размер:srvLogSize(p.logBytes||0)}),
    "Вернуть журналы после отсчёта нельзя.","Очистить",()=>srvLogClearRun(id),
    {rawMsg:true,typeCount:k,countLabel:"Чтобы подтвердить, ввести число файлов журнала"});
}
// Отсчёт очистки: свой срок у каждого сервера (ключ srvlog:<id>), пауза при наведении на тост.
// Конец отсчёта считает срок, а не тост: тост на паузе или второй тост не теряют очистку.
const SRV_LOG_CLR=new Map();   // id → {left, t0, timer, tick}
function srvLogClearRun(id){
  const key="srvlog:"+id,ms=10000;
  if(SRV_LOG_CLR.has(id))return;
  const c={left:ms,t0:Date.now(),timer:null,tick:null};SRV_LOG_CLR.set(id,c);
  const stop=()=>{clearTimeout(c.timer);clearInterval(c.tick);c.timer=null;SRV_LOG_CLR.delete(id)};
  const show=()=>{const el=document.querySelector(`#ttu-${CSS.escape(key)} .ttu-left`);if(el)el.textContent=Math.max(0,Math.ceil((c.timer?c.left-(Date.now()-c.t0):c.left)/1000))};
  const repaint=()=>{if(sel===id&&app==="hw"&&tab==="gen"&&document.querySelector("#main [data-log-clear]"))paint()};
  // Конец отсчёта: команда clearLogs, затем объект читается заново (logFiles, logBytes, logOldestAt)
  const fire=()=>{stop();removeToastAction(key);const f=find(id);
    if(!f||f.n.online===false){repaint();toast("Нет связи с сервером. Консоль не очистила журналы сервера");return}
    srvLogRun.add(id);repaint();
    unitAction(id,"clearLogs").then(r=>API.get(`/units/${id}`).then(u=>{hwApplyUnit(u);return r}))
      .then(r=>toast(bridgeT("Сервер удалил {файлы}, {размер}.",{файлы:srvLogFiles(r?.removed??0),размер:srvLogSize(r?.freedBytes??0)})))
      .catch(e=>toast(e?.problem?.code==="DEVICE_OFFLINE"?"Нет связи с сервером. Консоль не очистила журналы сервера":problemText(e,find(id)?.n)))
      .finally(()=>{srvLogRun.delete(id);repaint()});};
  const run=()=>{if(c.timer||!SRV_LOG_CLR.has(id))return;c.t0=Date.now();c.timer=setTimeout(fire,c.left)};
  const pause=()=>{if(!c.timer)return;clearTimeout(c.timer);c.timer=null;c.left-=Date.now()-c.t0;show()};
  toastAction(key,i18n("Консоль очистит журналы сервера после отсчёта"),i18n("Отменить"),()=>{stop();repaint();toast("Консоль не очистила журналы сервера")},null,{pause,resume:run,danger:true,ms});
  run();c.tick=setInterval(show,250);show();repaint();
}
// ── Сеть сервера: интерфейс, диапазон портов, публичный IP (vms.server/1 1.4) ──
// Интерфейс — выбор из networkInterfaces (только чтение, с сервера), размер диапазона — число с пределами из схемы вида,
// публичный IP — текст; пустой интерфейс и пустой IP уходят как null. Правку этих полей сервер применяет перезапуском:
// какие поля — говорит описание свойства в схеме вида («Правка перезапускает сервер»), консоль не держит список сама.
// Поля идут черновиком карточки (cardDraft.fields), шаг операции — srvRowToApi.
const SRV_NET_KEYS=["networkInterface","portRangeSize","publicIp"];
function srvNetHas(n){const p=kindProps(nodeKind(n));return SRV_NET_KEYS.some(k=>k in p)}
function srvRestartKeys(n){const p=kindProps(nodeKind(n));return Object.keys(p).filter(k=>/перезапускает сервер/.test(String(p[k]?.description||"")))}
function srvRangeLim(n){const sc=kindProps(nodeKind(n)).portRangeSize||{};return{min:sc.minimum??1,max:sc.maximum,def:sc.default}}
function srvRangeNow(n){
  const l=SRV_FLD.portRangeSize,o=cardFldOrig(l,srvRangeLim(n).def??"");
  return String(cardFldVal(l,o)??"").trim();
}
function srvRangeErr(n){
  const{min,max}=srvRangeLim(n),v=srvRangeNow(n),k=Number(v);
  return v!==""&&Number.isInteger(k)&&k>=min&&(max===undefined||k<=max)?srvOverErr(n):bridgeT("Ввести число от {мин} до {макс}",{мин:min,макс:max??"∞"});
}
function srvRangeHint(n){
  const v=Number(srvRangeNow(n)),port=srvPortOf(n);
  return Number.isInteger(v)&&v>=1?bridgeT("Сервер занимает порты {от}–{до}.",{от:port,до:port+v-1}):"";
}
// Серверы за одним внешним адресом: консоль сравнивает диапазоны [порт, порт+размер−1] серверов одного домена с тем же
// publicIp (кэш servers; своя правка берётся из черновика). Размер, которого нет у сервера, — умолчание схемы вида.
function srvPubIpNow(n){const l=SRV_FLD.publicIp;return String(cardFldVal(l,cardFldOrig(l,""))??"").trim()}
function srvRangeOf(s,size){const p=srvPortOf(s);return Number.isInteger(size)&&size>=1?[p,p+size-1]:null}
function srvPeers(n){
  const ip=srvPubIpNow(n);if(!ip)return null;
  const dom=SERVER_DOMAIN[n.id],lim=s=>srvRangeLim(s),rl=SRV_FLD.portRangeSize,pl=SRV_FLD.publicIp;
  const own={s:n,range:srvRangeOf(n,Number(srvRangeNow(n))),own:true,over:false};
  const peers=dom?servers.filter(s=>s.id!==n.id&&SERVER_DOMAIN[s.id]===dom&&String(s._f?.[pl]??"").trim()===ip).map(s=>{
    const l=lim(s);return{s,range:srvRangeOf(s,Number(s._f?.[rl]??l.def??l.min)),own:false,over:false};
  }):[];
  const hit=(a,b)=>a&&b&&a[0]<=b[1]&&b[0]<=a[1];
  peers.forEach(r=>{if(hit(own.range,r.range)){r.over=true;own.over=true}});
  return{ip,own,peers};
}
function srvOverErr(n){
  const p=srvPeers(n),o=p?.peers.filter(r=>r.over)||[];if(!o.length)return"";
  const a=p.own.range;
  if(o.length>1)return bridgeT(plural(o.length,"Порты {от}–{до} пересекаются с {N} сервером за адресом {ip}.|Порты {от}–{до} пересекаются с {N} серверами за адресом {ip}.|Порты {от}–{до} пересекаются с {N} серверами за адресом {ip}."),{от:a[0],до:a[1],N:o.length,ip:p.ip});
  return bridgeT("Порты {от}–{до} пересекаются с сервером «{имя}» ({от2}–{до2}). Задать другой размер диапазона или другой порт сервера.",{от:a[0],до:a[1],имя:locName(o[0].s),от2:o[0].range[0],до2:o[0].range[1]});
}
function srvPeersHtml(n){
  const p=srvPeers(n);if(!p)return"";
  const rg=r=>r.range?`${r.range[0]}–${r.range[1]}`:"—",rows=[p.own,...p.peers];
  const tbl=p.peers.length?`<div class="lan-wrap"><table class="lan-tbl net-peers-tbl"><colgroup><col><col style="width:200px"><col style="width:240px"></colgroup>
    <thead><tr><th>${i18n("Сервер")}</th><th>${i18n("Внутренний адрес")}</th><th>${i18n("Порты")}</th></tr></thead><tbody>${rows.map(r=>`<tr class="${r.over?"net-over":""}">
      <td>${escHtml(r.own?bridgeT("{имя} (этот сервер)",{имя:locName(r.s)}):locName(r.s))}</td><td class="mono">${escHtml(r.s.ip||"")}</td>
      <td>${rg(r)}${r.over?` <span class="net-over-tag">${lu("triangle-alert")} ${i18n("пересечение")}</span>`:""}</td></tr>`).join("")}</tbody></table></div>`:"";
  const fwd=p.own.range?`<div class="bk-hint">${escHtml(bridgeT("На роутере {ip} перенаправить порты {от}–{до} на {внутренний}, те же порты.",{ip:p.ip,от:p.own.range[0],до:p.own.range[1],внутренний:n.ip||""}))}</div>`:"";
  return`<div class="sub net-peers-h">${escHtml(bridgeT("Серверы за адресом {ip}",{ip:p.ip}))}</div>${tbl}${fwd}`;
}
// Ошибка на вкладке «Сеть» закрывает план: сервер отказал бы в такой правке. Пересечение диапазонов (A25) закрывает план,
// только если его дала эта правка (размер диапазона или внешний IP в черновике): пересечение, которое уже есть на
// серверах, план другой правки этого сервера не закрывает — ошибку показывает вкладка «Сеть»
function srvNetEdited(n){
  const rl=SRV_FLD.portRangeSize,pl=SRV_FLD.publicIp,def=srvRangeLim(n).def??"";
  return String(cardFldOrig(rl,def)??"").trim()!==srvRangeNow(n)||String(cardFldOrig(pl,"")??"").trim()!==srvPubIpNow(n);
}
// Поле размера правили: значение не то, что пришло с сервера (стёртое поле — тоже правка)
function srvRangeEdited(n){const l=SRV_FLD.portRangeSize,o=cardFldOrig(l,srvRangeLim(n).def??"");return srvRangeNow(n)!==String(o??"").trim()}
// Пустое поле, которое правили, — тоже ошибка: шаг ушёл бы с числом 0 (F15). Пустое поле без правки (сервер не назвал
// размер) план не закрывает: шага по нему нет
function srvNetBlock(n){
  if(!(n&&handOf(n,"server")&&"portRangeSize" in kindProps(nodeKind(n))))return"";
  if(srvRangeNow(n)==="")return srvRangeEdited(n)&&srvRangeErr(n)?"Исправить ошибки на вкладке «Сеть»":"";
  const err=srvRangeErr(n);
  return err&&(err!==srvOverErr(n)||srvNetEdited(n))?"Исправить ошибки на вкладке «Сеть»":"";
}
function srvIfaceFld(n){
  if(!("networkInterface" in kindProps(nodeKind(n))))return"";
  const l=SRV_FLD.networkInterface,o=cardFldOrig(l,"")??"",cur=cardFldVal(l,o)??"",list=srvProp(n,"networkInterfaces")||[];
  const opts=[["",i18n("Все интерфейсы")],...list.map(i=>[i.name,i.ip?`${i.name} · ${i.ip}`:i.name])];
  if(cur!==""&&!list.some(i=>i.name===cur))opts.push([cur,`${cur} — ${i18n("нет на сервере")}`]);
  return pfw(n,"networkInterface",`<div><label>${i18n(l)}</label><select data-df="${escHtml(l)}" data-orig="${escHtml(o)}" ${onEv("change",["cardFld",onEv.el])}>${opts.map(([v,t])=>`<option value="${escHtml(v)}" ${v===cur?"selected":""}>${escHtml(t)}</option>`).join("")}</select><div class="bk-hint">${i18n("Через этот интерфейс сервер связывается с доменом.")}</div></div>`);
}
function srvRangeFld(n){
  if(!("portRangeSize" in kindProps(nodeKind(n))))return"";
  const l=SRV_FLD.portRangeSize,{min,max,def}=srvRangeLim(n),o=cardFldOrig(l,def??"")??"",cur=cardFldVal(l,o)??"",err=srvRangeErr(n);
  return pfw(n,"portRangeSize",`<div><label>${i18n(l)}</label><input type="number" min="${min}" ${max!==undefined?`max="${max}"`:""} step="1" value="${escHtml(cur)}" data-df="${escHtml(l)}" data-orig="${escHtml(o)}" aria-invalid="${!!err}" ${onEv("input",["srvNetInput",`${n.id}`,onEv.el])}><div class="bk-hint" data-net-range>${escHtml(err||srvRangeHint(n))}</div></div>`);
}
function srvPubIpFld(n){
  if(!("publicIp" in kindProps(nodeKind(n))))return"";
  const l=SRV_FLD.publicIp,o=cardFldOrig(l,"")??"",cur=cardFldVal(l,o)??"";
  return pfw(n,"publicIp",`<div><label>${i18n(l)}</label><input type="text" value="${escHtml(cur)}" data-df="${escHtml(l)}" data-orig="${escHtml(o)}" ${onEv("input",["srvNetInput",`${n.id}`,onEv.el])}><div class="bk-hint">${i18n("Внешний адрес сервера за NAT. Пустое поле — у сервера нет внешнего адреса.")}</div></div>`);
}
// Ввод в поле размера диапазона: черновик — как у обычного поля, подсказка и ошибка — на месте, без перерисовки
function srvNetInput(id,el){
  cardFld(el);
  const n=find(id)?.n,h=document.querySelector("#main [data-net-range]");if(!n||!h)return;
  const err=srvRangeErr(n),r=document.querySelector("#main input[data-df='"+SRV_FLD.portRangeSize+"']"),pe=document.querySelector("#main [data-net-peers]");
  h.textContent=err||srvRangeHint(n);r?.setAttribute("aria-invalid",String(!!err));
  if(pe)pe.innerHTML=srvPeersHtml(n);
}
function srvNetHtml(n){
  const net=card("Сеть",`<div class="g">${pfw(n,"ip",fld("IP",n.ip))}${pfw(n,"netmask",fld("Маска",""))}${pfw(n,"gateway",fld("Шлюз",""))}${pfw(n,"dns",fld("DNS",""))}</div>`);
  if(!srvNetHas(n))return net;
  return net+card("Подключение к домену",`<div class="g g-form">${srvIfaceFld(n)}${srvRangeFld(n)}${srvPubIpFld(n)}</div>
    <div class="net-peers" data-net-peers>${srvPeersHtml(n)}</div>
    <div class="nt bk-warn" data-net-restart>${lu("triangle-alert")} ${i18n("Сервер перезапустится после «Применить», если изменить эти поля.")}</div>`);
}
// Заметка плана: поля, которые контракт называет перезапуском сервера
function srvRestartNote(n,d){
  const keys=srvRestartKeys(n);
  if(!d.some(r=>r.fld&&keys.includes(SRV_FLD_API[r.fld])))return"";
  return`<div class="nt bk-warn" data-plan-restart>${lu("triangle-alert")} ${bridgeT("Сервер «{имя}» перезапустится. На время перезапуска сервер потеряет связь с камерами и не будет записывать архив. Клиенты потеряют связь с сервером.",{имя:escHtml(locName(n))})}</div>`;
}
function srvLogGoKeep(id){
  const d=domainOf(id);
  navMark();goApp("sys");sysSet("keep");tabSet("gen");
  if(d)domainFilterSet(d.id);
  renderDomainMenu();paint();
  accFlash(()=>[...document.querySelectorAll('#main .op-row[data-set="keep.sysLogDays"], #main .hd h1, #main h1, [data-go="opt:keep"]')].filter((e,i,a)=>a.indexOf(e)===i));
}
// ── Срок ключа лицензии в карточке сервера ──
function licExpText(L){
  // Дата по-русски кончается на «г.» — вторую точку не ставим
  if(!L.exp)return i18n("Срок ключа не ограничен.");
  const t=`${i18n("Ключ действует до")} ${new Intl.DateTimeFormat("ru-RU",{day:"numeric",month:"long",year:"numeric"}).format(L.exp)}`;
  return t.endsWith(".")?t:t+".";
}
// ── Карточка сервера: ответы ядру (cardRegister) ──
// Вкладки, карточка объекта и тело вкладки в formBase — регистрация vms.server/1 (js/data-kinds.js, «Карточки профилей»).
// Нераспределённый сервер и вкладки среза «Хранилища» — экраны ядра (cardCoreView): их рисуют tabsForHand и formBase
// ── Самодиагностика сервера: служба и её правила (vms.server/1 1.8, пункт A34) ──
// Выключатель selfDiag идёт черновиком (srvSdDraft) и шагом операции: правка свойства без отдельной команды. Правила
// selfDiagRules встроены в службу, только чтение: таблица «Правило, Когда срабатывает, Действие». Тексты правил переводит сервер (Accept-Language, запрос 184500Z, п. 4); i18n — только запас для русских текстов встроенного сервера. Поля нет в виде или система его не умеет — блока нет; нет значения — служба включена.
const srvSdDraft=new Map();   // uid сервера → включена ли служба; ждёт «Применить»
function srvSdHas(n){return"selfDiag" in kindProps(nodeKind(n))&&!nodeFieldOff(n,"selfDiag")}
function srvSdSaved(n){return srvProp(n,"selfDiag")!==false}
function srvSdOn(n){return srvSdDraft.has(n.id)?srvSdDraft.get(n.id):srvSdSaved(n)}
function srvSdSet(id){
  const n=find(id)?.n;if(!n||!srvSdHas(n))return;
  const to=!srvSdOn(n);
  if(to===srvSdSaved(n))srvSdDraft.delete(id);else srvSdDraft.set(id,to);
  setD(true);paint();
}
function srvSdRows(n,out){
  if(!srvSdDraft.has(n.id))return;
  const to=srvSdDraft.get(n.id);if(to===srvSdSaved(n))return;
  out.push({node:n,sdKey:"selfDiag",from:!to,to,label:i18n("Самодиагностика"),fromT:i18n(to?"выключена":"включена"),toT:i18n(to?"включена":"выключена")});
}
function srvSdHtml(n){
  if(!srvSdHas(n))return"";
  const on=srvSdOn(n),sdRules=srvProp(n,"selfDiagRules")||[],lb=i18n("Самодиагностика включена");
  const sw=pfw(n,"selfDiag",`<div class="ln ln-sw"><div>${lb}</div><div class="sw ${on?"on":""}" role="switch" tabindex="0" aria-checked="${on}" aria-label="${escHtml(lb)}" data-sd-sw ${onEv("click",["srvSdSet",`${n.id}`])}></div></div>`);
  const tbl=sdRules.length?`<div class="lan-wrap"><table class="lan-tbl" data-sd-rules><colgroup><col style="width:240px"><col><col style="width:264px"></colgroup>
    <thead><tr><th>${i18n("Правило")}</th><th>${i18n("Когда срабатывает")}</th><th>${i18n("Действие")}</th></tr></thead><tbody>${sdRules.map(r=>`<tr>
      <td>${escHtml(i18n(r.name))}</td><td>${escHtml(i18n(r.when))}</td><td>${escHtml(i18n(r.action||"Только предупреждение"))}</td></tr>`).join("")}</tbody></table></div>`:"";
  return csSumAt(card("Самодиагностика",
    `${sw}
    <p class="sub" data-sd-hint>${i18n("Служба самодиагностики следит за сервером. Когда правило срабатывает, служба выполняет его действие.")}</p>
    ${on?"":`<div class="nt" role="status" data-sd-off>${i18n("Самодиагностика выключена, поэтому служба не чистит журналы и базу и не перезапускает службы.")}</div>`}
    ${tbl}`));
}
function srvTabs(n){return[["gen","Общие"],["cams","Устройства"],["svc","Службы"],["disk","Хранилище и запись"]].concat(can("feature:serverNetwork")||srvNetHas(n)?[["net","Сеть"]]:[],webHas(n)?[["web","Веб, RTSP, ONVIF"]]:[],[["topo","Топология"]])}
// Вкладка «Общие» сервера: три блока и больше — оглавление «На этой странице» (правило 3)
function srvForm(n,tab){
  if(tab==="gen"&&!isUnallocated(n.id))return`<div class="cs-cq">${csTabWrap(n,formBase(n)+ruleUsesFor(n),true)}</div>`;
  return tab==="topo"?g7Html(n):formBase(n)+ruleUsesFor(n);
}
// План: строки веб-сервера и журнала; правку нельзя применить — ошибка веб-сервера или сети; заметки под таблицей;
// шаг операции — у строки веб-сервера
function srvCardRows(n,out){webPlanRows(n,out);srvPlanRows(n,out);srvSdRows(n,out)}
function srvCardBlock(n){return webPlanBlock(n)||srvNetBlock(n)}
function srvCardNote(n,d){return webPlanNote(n,d)+srvPlanNote(n,d)+srvRestartNote(n,d)}
function srvCardItem(n,r){return r.webKey?webItem(n,r):r.sdKey?{uid:n.id,patch:{properties:{selfDiag:!!r.to}}}:null}
// Тело вкладки в formBase
function srvFormBase(n,tab){
    if(tab==="disk"){
      const on=serverArchives(n.id);
      return listCard({
        key:"sarc:"+n.id,
        title:"Хранилища сервера",
        items:on,
        text:a=>[locName(a),...archVols(a).map(v=>v.disk),archSize(a)],
        row:a=>`<div class="it" ${onEv("click",["pick",`${a.id}`])}><span>${archIcon(a)}</span><span>${escHtml(locName(a))}<small>${escHtml(archKindTag(a))} · ${escHtml(archDiskLabel(a))} · ${archSize(a)}${archUsedOff(a)?"":` · ${i18n("занято")} ${archUsed(a)}`}${nodeFieldOff(a,"retentionDays")?"":` · ${a.days} ${i18n("дн.")}`} · ${archCameras(a.id).length} ${i18n("камер")}</small></span></div>`,
        empty:"Хранилищ нет. Камеры сервера не записывают видео",
        ph:"Имя или путь…",
        unit:"хранилище|хранилища|хранилищ",
        head:archCreateBtn(n)
      })+
      `<p class="sub">${i18n("Хранилище — это объект сервера: срок хранения, шифрование и тома. Камеры привязывают к хранилищу. Исключения по сроку задают в карточке камеры на вкладке «Архив».")}</p>`+
      // Вид «Запись» таблицы устройств: как камеры сервера пишут в хранилища (раньше — переключатель на вкладке «Устройства»)
      lanForTab(n,"rec");
    }
    if(tab==="web"&&webHas(n))return webSrvHtml(n);
    if(tab==="net")return srvNetHtml(n);
    if(tab==="svc"){
      srvSvcEnsure(n);
      return srvSdHtml(n)+childListCard(n,{
        key:"svc",
        title:"Службы сервера",
        filter:d=>isSvc(d),
        empty:srvSvcRead.get(n.id)==="busy"?"Консоль читает службы сервера…":"Нет служб",
        ph:"Имя или тип службы…",
        unit:"служба|службы|служб",
        head:`<button class="btn s btn-icon" aria-label="${i18n("Добавить службу")}" data-tip="${i18n("Добавить службу")}" ${onEv("click",["openW","svc"])}>${lu("plus")}</button>`
      })+
      `<p class="sub">${i18n("Email, SMS, агент экспорта, динамик сервера и пульт. В дереве они стоят в группе «Службы».")}</p>`;
    }
    const svc=(n.devices||[]).filter(d=>isSvc(d)).length;
    const recCams=serverCameras(n.id).filter(isRecording);
    return csSumAt(card("Общие",`${bdg(n)}${n.online===false?` <span class="sub">${i18n("нет связи")}</span>`:` <span class="sub">${i18n("ведёт запись и службы")}</span>`}
      <div class="g" style="margin-top:10px">${fld("Имя",locName(n))}${pfw(n,"ip",fld("IP",n.ip))}${can("feature:serverRoles")?pfw(n,"role",sl("Роль",[n.role||"Узел","Резервный"])):""}</div>
      ${pfw(n,"telemetry",serverLoadHtml(n))}
      <div${pfa(n,"labels")}><label class="sub" style="display:block;margin-top:10px">${i18n("Метки сервера")}</label>${chipsHtml(refLabels,n.labels,"listToggle",`${n.id}`,"labels")}
      <div class="g" style="margin-top:6px"><div><input placeholder="${i18n("Новая метка")}" aria-label="${i18n("Новая метка")}" ${onEv("change",["serverLabelAdd",`${n.id}`,onEv.value])}></div></div></div>
      <div class="mx" style="margin-top:10px">
        <button type="button" class="mc" ${onEv("click",["goTab","svc"])}><span>${i18n("Службы сервера")}</span><b>${svc}</b></button>
        <button type="button" class="mc" ${onEv("click",["goTab","disk"])}><span>${i18n("Камер пишется")}</span><b>${recCams.length}</b></button>
        ${pfw(n,"gpu",serverGpu(n)?`<button type="button" class="mc" ${onEv("click",["pick",`${gpuId(n.id)}`])}><span>${i18n("Видеоускоритель")}</span><b>${escHtml(serverGpu(n).model)}</b></button>`:`<div class="mc"><span>${i18n("Видеоускоритель")}</span><b>${i18n("нет")}</b></div>`)}
        ${webTileHtml(n)}
        <div class="mc"><span>${i18n("Ошибки")}</span><b>0</b></div>
      </div>
      <p class="sub" style="margin-top:10px">${i18n("Домен:")} <b>${locName(domainOf(n.id)||{name:"—"})}</b></p>
      <p class="sub">${i18n("Устройства не привязаны к серверу. Они находятся в разделе")} <button class="lk" ${onEv("click",["goApp","hw"])}>${i18n("Устройства")}</button>. ${i18n("Камера получает сервер только через архив, на который идёт запись.")}</p>`),srvStateText(n))+srvVerHtml(n)+srvLogHtml(n)
}
// ── Регистрация карточки (cardRegister, js/data-kinds.js) ──
cardRegister("vms.server/1",{screen:"server",tabs:srvTabs,form:srvForm,base:srvFormBase,
  plan:{rows:srvCardRows,restore:webPlanForget,callOf:webCallOf,callRun:webCallRun,block:srvCardBlock,note:srvCardNote,item:srvCardItem}});
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({onvifGoCam,serverLabelAdd,srvLogClear,srvLogGoKeep,srvLogSet,srvNetInput,srvSdSet,webClearCert,webCommit,
  webFile,webInput,webPathIn,webSrc,webToggle});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,domainFilterSet,i18n,locName,lu,onEv,onReg,sel,SRV_SVC_TYPES,sysSet,tab,tabSet,
  uiLang} from "../js/boot.js";
import {API,can,cardRegister,handOf,handScreen,hwApplyUnit,INFRA_SCREENS,kindProps,KINDS,kindsOfScreen,nodeKind,
  servers,SRV_FLD,SRV_FLD_API,SVC_TYPES,unitAction,unitsAll} from "../js/data-kinds.js";
import {hwAddUnits,nodeFieldOff,pfa,pfw,problemText,unitFieldAbsentOff,unitProps} from "../js/schema-forms.js";
import {bridgeT} from "../js/subsystem-pages.js";
import {archCameras,archDiskLabel,archIcon,archKindTag,archSize,archUsed,archVols,gpuId,isRecording,SERVER_DOMAIN,
  serverArchives,serverCameras,serverGpu} from "../js/system-model.js";
import {cam,domainOf,find,isUnallocated,refLabels} from "../js/automation-server.js";
import {cardFld,cardFldOrig,cardFldVal,cardFootRefresh} from "../js/drafts.js";
import {isSvc,openNode} from "../js/net-poll.js";
import {askConfirm,escHtml,goApp,renderDomainMenu,setD,toast} from "../js/nav-toasts.js";
import {fld,hwFlashLanding,pick,sl} from "../js/tree.js";
import {g7Html} from "../js/topology.js";
import {bdg,card} from "../js/export-template.js";
import {archCreateBtn,archUsedOff} from "../js/arch-table.js";
import {gear} from "../js/card-tabs.js";
import {plural} from "../js/pager.js";
import {childListCard,copyChipHtml,lanForTab,listCard} from "../js/tables.js";
import {csTabWrap} from "../js/devices.js";
import {cvCfg} from "../js/video.js";
import {chipsHtml,formBase,licCamFeat,licDomRest,licOfDomain,licPageOn,licShortState,
  srvPortOf} from "../js/server-props.js";
import {ruleUsesFor} from "../js/rules.js";
import {accFlash} from "../js/access-roles.js";
import {licKeyName,licTot} from "../js/system-pages.js";
import {spBtn,spHas} from "../js/storage.js";
import {paint} from "../js/paint.js";
import {navMark} from "../js/shell.js";
import {removeToastAction,toastAction} from "../js/queue.js";
export {csSumAt,licExpText,ONVIF_DP_MIN,ONVIF_MJ,onvifAddr,onvifAddrHtml,onvifBadge,onvifCardHtml,onvifDpOk,
  onvifGoCam,onvifMjHtml,onvifMjpegCams,onvifMjpegOf,onvifPlanNote,onvifPortOk,onvifState,serverLabelAdd,
  serverLoadHtml,SRV_LOG_CLR,SRV_LOG_WHAT,SRV_NET_KEYS,SRV_STATE,srvAct,srvCardBlock,srvCardItem,srvCardNote,
  srvCardRows,srvForm,srvFormBase,srvIfaceFld,srvLogAgo,srvLogClear,srvLogClearRun,srvLogDraft,srvLogFiles,
  srvLogGoKeep,srvLogHtml,srvLogLevels,srvLogRun,srvLogSet,srvLogSize,srvNetBlock,srvNetEdited,srvNetHas,srvNetHtml,
  srvNetInput,srvOverErr,srvPeers,srvPeersHtml,srvPlanNote,srvPlanRows,srvProp,srvPubIpFld,srvPubIpNow,srvRangeEdited,
  srvRangeErr,srvRangeFld,srvRangeHint,srvRangeLim,srvRangeNow,srvRangeOf,srvRestartKeys,srvRestartNote,srvSdDraft,
  srvSdHas,srvSdHtml,srvSdOn,srvSdRows,srvSdSaved,srvSdSet,srvStateText,srvSvcEnsure,srvSvcRead,srvTabs,
  srvVerDomainBest,srvVerHtml,srvVerLic,srvVerWarn,verCmp,WEB_API,WEB_CERT_ERR,WEB_DEF,WEB_FILE_MAX,WEB_LBL,WEB_PORTS,
  WEB_PROFILE,webAddrHtml,webApiVal,webCallOf,webCallRun,webCertHtml,webCertNow,webCheck,webCheckSeq,webClearCert,
  webCommit,webDay,webErrors,webFile,webFromNode,webHas,webHttpsOn,webInput,webItem,webOf,webPath,webPathIn,webPem,
  webPlanBlock,webPlanForget,webPlanNote,webPlanRows,webPortFld,webPrefix,webRefresh,webSet,webSrc,webSrvHtml,
  webStatusText,webStore,webSwHtml,webTileHtml,webToggle,webUrls,webValText};
