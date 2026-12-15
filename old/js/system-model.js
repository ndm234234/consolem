// ── Модель w2c ─────────────────────────────────────────────────────────────
// Устройства не принадлежат серверу: они лежат в общем пуле и раскладываются
// по папкам физического расположения (раздел «Устройства»). Один объект может
// входить в несколько папок, вложенность — любая. Связь с сервером возникает
// только через архив, на котором ведётся запись, и у служб сервера
// (Email/SMS/агент экспорта/динамик) — они остаются в разделе «Сервера».
const devicePool=[];
// Домен (кластер) — административная граница: устройство, папка и лицензия
// всегда принадлежат одному домену.
const SERVER_DOMAIN={};
const DEVICE_DOMAIN={};
function deviceDomain(id){
  const root=path(id)[0];
  return DEVICE_DOMAIN[root?.id||id]||null;
}
function nodeDomainId(n){
  if(!n)return null;
  if(handOf(n,"domain"))return n.id;
  if(n.domainId)return n.domainId;
  if(handOf(n,"folder"))return folderDomain(n.id);
  if(n.type==="archive")return archDomainId(n);
  if(n.type==="vol")return archDomainId(archById(n.archId));
  if(handOf(n,"server"))return SERVER_DOMAIN[n.id]||domainOf(n.id)?.id||unallocDomainOf(n.id);
  if(n.type==="gpu")return SERVER_DOMAIN[n.serverId]||null;
  if(DEVICE_DOMAIN[n.id])return DEVICE_DOMAIN[n.id];
  const root=path(n.id)[0]||n;
  return(handOf(root,"domain")?root.id:DEVICE_DOMAIN[root.id])||root.domainId||root.domain||SERVER_DOMAIN[root.id]||null;
}
function matchesDomain(n){return!domainFilter||nodeDomainId(n)===domainFilter}
function scopedDomains(){return domains.filter(matchesDomain)}
const folders=[];
function walkFolders(fn,list,parent){(list||folders).forEach(f=>{fn(f,parent||null);walkFolders(fn,f.folders,f)})}
// Папка и её родитель — по индексу кэша (hwIdx), в проверках сверяются с перебором
function folderById(id){
  const o=hwIdxGet().fold.get(id)?.n||null;
  return IDX_GUARD.on?idxGuard("folderById",id,o,()=>{let w=null;walkFolders(f=>{if(f.id===id)w=f});return w}):o;
}
function folderParent(id){
  const o=hwIdxGet().fold.get(id)?.p||null;
  return IDX_GUARD.on?idxGuard("folderParent",id,o,()=>{let w=null;walkFolders((f,p)=>{if(f.id===id)w=p});return w}):o;
}
function folderPath(id){const out=[];let f=folderById(id);while(f){out.unshift(f);f=folderParent(f.id)}return out}
function folderPathName(id){return folderPath(id).map(f=>locName(f)).join(" / ")}
function folderDomain(id){return folderPath(id)[0]?.domain||null}
function domainFolders(did){return folders.filter(f=>f.domain===did)}
// Полное имя с доменом: в разных доменах бывают одноимённые папки
function folderFullName(id){
  const d=domains.find(x=>x.id===folderDomain(id));
  return(d?locName(d)+" / ":"")+folderPathName(id);
}
function flatFolders(){const out=[];walkFolders(f=>out.push(f));return out}
// Все папки, в которые входит объект (прямо или через родительское устройство).
// Прототип 65: камера регистратора на регистраторе останавливается — у неё своё расположение (Axxon One: в группы
// и на карту кладут камеры, а не IP-сервер). Входы и микрофоны камеры по-прежнему берут папку камеры
function foldersOfDevice(id){
  const own=new Set();let f=find(id);
  while(f){own.add(f.n.id);if(handCam(f.n)&&handOf(f.p,"ipsrv"))break;f=f.p?find(f.p.id):null}
  if(findMemo){
    if(!findMemo.folderOf){
      const m=findMemo.folderOf=new Map();
      walkFolders(fd=>fd.items.forEach(x=>(m.get(x)||m.set(x,[]).get(x)).push(fd)));
    }
    return[...new Set([...own].flatMap(x=>findMemo.folderOf.get(x)||[]))];
  }
  return flatFolders().filter(fd=>fd.items.some(x=>own.has(x)));
}
// Папки, в ветке которых объект виден в дереве. Для камеры регистратора без своей папки это папки регистратора:
// ipsTreeKids оставляет её строку под ним. Нужен раскрытию ветки, счётчикам срезов и срезу «Детекторы»
function treeFoldersOf(id){
  const own=foldersOfDevice(id);if(own.length)return own;
  const n=find(id)?.n,o=n?ipsrvOwnerNode(n):null;
  return o?foldersOfDevice(o.id):own;
}
function folderDeviceNodes(f){return(f.items||[]).map(id=>find(id)?.n).filter(Boolean)}
// Состав папки, который знает только поиск (f._qi — что дописали цепочки найденного, filtPaths): без отбора в дереве
// его нет, как и записей с меткой _q (treeHidQ). Снимают чтение ветки папки, полная запись объекта и выбор объекта
function treeHidQIn(f,id){return!!f._qi?.has(id)&&!fs&&!qval()&&!treeKeepIds().has(id)}
function treeFolderNodes(f){return f._qi?.size?folderDeviceNodes(f).filter(n=>!treeHidQIn(f,n.id)):folderDeviceNodes(f)}
function folderAddDevice(fid,deviceId){
  const f=folderById(fid);if(!f||!deviceId)return;
  if(!f.items.includes(deviceId))f.items.push(deviceId);
  if(!DEVICE_DOMAIN[deviceId])DEVICE_DOMAIN[deviceId]=folderDomain(fid);
}
// Псевдоузлы дерева: собственные у каждого домена
function nofolderId(did){return"nofolder:"+did}
function nofolderNode(did){return{id:nofolderId(did),type:"nofolder",name:"Без папки",domainId:did,online:true}}
// Кэш неполный: что устройство вне папок, знает полная запись или фильтр noFolder, а не перебор
// Для дерева берём всех: канал без папки иначе пропадёт из раскладки по папкам. Карточка «Без папки» — только то, что можно положить в папку
function unfolderedDevices(did,forTree){
  const inF=new Set();
  // В дереве папка, которую знает только поиск (treeHidQ), без отбора не в счёт — как до поиска
  walkFolders(f=>{if((f.domain===did||folderDomain(f.id)===did)&&!(forTree&&treeHidQ(f)))f.items.forEach(id=>{if(!(forTree&&treeHidQIn(f,id)))inF.add(id)})});
  return devicePool.filter(d=>DEVICE_DOMAIN[d.id]===did&&!inF.has(d.id)&&d._nf&&(forTree||inFolders(d)));
}
// Хранилище живёт на сервере или в домене (сетевое). Камера пишет только в
// хранилище своего сервера или в сетевое хранилище домена — поэтому у КПП и
// охраны свои хранилища, а не офисное и складское.
// Хранилище — объект: владелец (сервер или домен), срок хранения, шифрование
// и тома. Камера привязывается к хранилищу, а не к тому; том — путь, объём, занято.
const arch=[];
// ── Типы хранилищ — как в Axxon One ────────────────────────────────────────
// Локальное — диски сервера. Том занимает раздел целиком (диск форматируется
// в SolidStore, заполняется до конца) или файл заданного размера на диске с
// файловой системой; на одном логическом диске у хранилища один том,
// системный диск целиком не отдаётся.
// Сетевое (удалённое) — папка на NAS по SMB/NFS: путь, пользователь с
// префиксом домена или компьютера (домен\имя), пароль; том — только файл
// заданного размера.
// Облачное — S3-совместимые Amazon S3, MinIO, Wasabi, Huawei Cloud, Seagate
// Lyve Cloud и Microsoft Azure: том — бакет (контейнер) с регионом, ключом
// доступа и путём внутри; бакет заводят заранее в консоли провайдера. Томов
// несколько, объём не ограничен и меняется без перезапуска.
// Тип хранения у локального и сетевого: блочное — меньше задержка под
// нагрузкой; объектное — объём тома можно изменить без перезапуска, том можно зашифровать.
// Срок — «глубина, дней», 0 — без ограничения. Том больше 30 ТБ не советуют.
// Виды — то, что отдал сервер (reference.archiveKinds), с полями этого вида. Подпись и описание — по коду, вид
// вне подписей показывается кодом. Адрес тома (address) решает, какие поля у него есть: network бывает и бакетом.
const ARCH_LABEL={local:"Локальное",network:"Сетевое",cloud:"Облачное",backup:"Резерв на сбой",edge:"Карта сервера",incidents:"Инциденты"};
const ARCH_TAG={local:"локальное",network:"сетевое",backup:"резерв",edge:"карта",incidents:"инциденты"};
const ARCH_DESC={local:"Диски сервера. Том — это папка на диске или весь раздел у блочного хранилища.",network:"Папка на NAS по SMB/NFS. Том — это файл заданного размера.",
  backup:"Только для резерва. Сервер записывает сюда живой поток, только когда основная запись должна идти, но не идёт из-за сбоя.",edge:"Карта памяти или флеш-память маленькой коробки. Одна на сервер. Работает сразу со всеми камерами сервера.",incidents:"Для копий отмеченных записей. Камеры не записывают сюда видео."};
const ARCH_ADDR_DESC={disk:"Диски сервера.",nas:"Папка на NAS.",bucket:"Бакет Amazon S3, MinIO или другого S3-совместимого сервиса. Или контейнер Azure."};
const ARCH_MODE_RU={always:"Постоянно",backup:"Только при сбое"};
// Нет поля — «Авто»: так значит норма, первое слово списка умолчанием не бывает
const ARCH_AUTO_HINT="При сбое. Если основной записи нет — всегда";
function archModeOpts(spec,cur){return[["","Авто"],...spec.archiveModes.map(m=>[m,ARCH_MODE_RU[m]||m])].map(([v,t])=>`<option value="${v}" ${v?"":`data-tip="${i18n(ARCH_AUTO_HINT)}"`} ${v===cur?"selected":""}>${i18n(t)}</option>`).join("")}
// При создании: выбор человека, «Авто» — пустая строка; ещё не выбирал — то, что предлагает вид
function anMode(spec){return an.recordMode??spec.archiveModeDefault??""}
const CLOUD_PROVIDERS=[["s3","Amazon S3"],["s3c","S3-совместимое"],["minio","MinIO"],["wasabi","Wasabi"],["huawei","Huawei Cloud"],["lyve","Seagate Lyve Cloud"],["azure","Microsoft Azure"]];
const VOL_STATES={ready:"Готов",format:"Форматируется",open:"Открывается",off:"Выключен",maint:"Обслуживание",broken:"Нужно форматировать или восстановить",unfmt:"Не отформатирован",error:"Ошибка"};
// Размер тома вводят числом в гигабайтах; храним строкой, как и прежние тома.
function gbOf(size){return Math.round(sizeTb(size)*1024)}
// Пробел F92: размер тома — число и единица, ГБ или ТБ. ТБ — с одним знаком после запятой.
// Меньше 1 ГБ строка сохраняет как есть: поле показывает ошибку, а не подставляет 1 ГБ.
const VOL_BIG_TB=30;
// Единица поля: выбор человека (_unit — вид поля, не правка: ключ с «_» черновик пропускает), иначе — единица строки размера
function volUnit(v){return v._unit||(/ТБ|TB/.test(v.size||"")?"ТБ":"ГБ")}
function volNum(v){const t=sizeTb(v.size);if(!t)return"";return volUnit(v)==="ТБ"?(t<0.1?Math.round(t*100)/100:Math.round(t*10)/10):Math.round(t*1024*10)/10}
// Строка хранит то, что ввёл человек, в его единице: 1500 ГБ остаётся 1500 ГБ, без округления до 0,1 ТБ
function volSizeStr(val,unit){
  const n=Number(String(val).replace(",","."));if(!(n>0))return"";
  // Сначала в гигабайты, потом округление: 0,04 ТБ — это 41 ГБ, а не 0
  const gb=Math.round((unit==="ТБ"?n*1024:n)*10)/10,num=x=>String(x).replace(".",",");
  if(unit==="ТБ"&&gb>=1024)return num(Math.round(gb/1024*100)/100)+" "+i18n("ТБ");
  return num(gb)+" "+i18n("ГБ");
}
// Свободное место диска сервера в ТБ для тома v (vms.server/1 1.3, status.disks[].freeBytes, пробел F92). Сервер
// вычел свои тома; консоль добавляет применённый объём самого v (его место доступно ему же) и вычитает тома из плана
// на этом диске. Нет поля — система не сообщает место: null, поле размера не показывает место и не проверяет его
// (правила дизайна, раздел 5)
function diskFreeTb(sid,disk,v){
  const d=serverDisks(sid).find(x=>x.disk===disk);if(!d||d.free==null)return null;
  const base=v&&v.id?(cardBase&&cardBase.id===v.id&&cardBase.snap?cardBase.snap:volById(v.id)):null,own=base&&!base._new&&base.disk===disk?(base.bytes!=null?base.bytes/TB:sizeTb(base.size)):0;
  const planned=diskUse(sid,disk).vols.filter(x=>x.v._new&&x.v!==v).reduce((n,x)=>n+sizeTb(x.v.size),0);
  // Вниз до гигабайта: «Всё свободное» не даст тома больше места на диске
  return Math.max(0,Math.floor((d.free+own-planned)*1024+1e-9)/1024);
}
// Что сказать под полем размера: ошибка, предупреждение или подсказка. free — свободно в ТБ (null — диска нет)
function volSizeMsg(t,free,disk,hint){
  if(!(t>0))return{cls:"err",txt:i18n("Указать размер тома.")};
  if(t<1/1024)return{cls:"err",txt:i18n("Указать размер тома не меньше 1 ГБ.")};
  if(free!=null&&t>free+1e-9)return{cls:"err",txt:`${i18n("На диске")} ${disk} ${i18n("свободно только")} ${fmtTb(free)}. ${i18n("Уменьшить размер тома.")}`};
  if(t>VOL_BIG_TB)return{cls:"warn",txt:i18n("Том больше 30 ТБ. Лучше сделать несколько томов до 30 ТБ. При сбое большого тома сервер теряет больше записей и дольше проверяет том.")};
  return{cls:"",txt:hint?i18n(hint):""};
}
// Ошибка размера тома v хранилища a или пустая строка: для кнопок окна и мастера
function volSizeProblem(a,v,sid){
  const k=archAddr(a);if(k==="disk"&&v.mode==="part")return"";
  const t=sizeTb(v.size),free=k==="disk"&&v.disk?diskFreeTb(sid,v.disk,v):null,m=volSizeMsg(t,free,v.disk,"");
  return m.cls==="err"?m.txt:"";
}
// Ввод размера без перерисовки: строку под полем консоль меняет сразу
function volSizeLive(el){
  const box=el.closest("[data-vsz]");if(!box)return;
  const u=box.querySelector("select").value,t=sizeTb(volSizeStr(el.value,u)||"0 ГБ"),fr=box.dataset.free===""?null:Number(box.dataset.free);
  const m=volSizeMsg(t,fr,box.dataset.disk,box.dataset.hint),msg=box.querySelector("[data-vsz-msg]");
  msg.className="bk-hint vsz-msg"+(m.cls?" vsz-"+m.cls:"");msg.textContent=m.txt;
  msg.hidden=!m.txt;
}
function archKind(a){return a?.kind||(a?.server?"local":"network")}
let refArchKinds=[];
function refArchKindsSet(v){return refArchKinds=v}
const ARCH_KIND_NONE={address:"disk",recordModes:[],archiveModes:[],admits:true};
function kindOf(k){return refArchKinds.find(x=>x.kind===k)||{...ARCH_KIND_NONE,kind:k}}
function archSpec(a){return kindOf(archKind(a))}
function archAddr(a){return archSpec(a).address}
function archKindName(k){return ARCH_LABEL[k]||k}
function archKindDesc(k){return ARCH_DESC[k]&&!(k==="network"&&kindOf(k).address!=="nas")?ARCH_DESC[k]:ARCH_ADDR_DESC[kindOf(k).address]}
// Камера может писать сюда: основным — вид с режимом кроме backup, дополнительным — вид с любым режимом
function archMainOk(a){return archSpec(a).recordModes.some(m=>m!=="backup")&&a.admits!==false}
function archRowOk(a){return archSpec(a).recordModes.length>0&&a.admits!==false}
function cloudLabel(p){return(CLOUD_PROVIDERS.find(x=>x[0]===p)||[0,"S3"])[1]}
function archKindLabel(a){const k=archKind(a);return archAddr(a)==="bucket"?`${i18n(archKindName(k))} · ${cloudLabel(a.provider)}`:i18n(archKindName(k))}
// Хранилище, куда камеры не пишут (инциденты и подобные виды): свой знак — ящик для копий, а не диск записи
// Карта сервера (serverWide) вкладки «Устройства» тоже не имеет, но пишет все камеры сервера — это не она
function archNoCams(a){const x=archSpec(a);return!(archRowOk(a)||x.recordModes.length||x.serverWide)}
function archIconKey(a){return archNoCams(a)?"asinc":archAddr(a)==="disk"?"asdisk":"asnet"}
function archIcon(a){return ic(archIconKey(a))}
function archKindTag(a){
  const k=archKind(a);
  if(archAddr(a)==="bucket")return a.provider==="azure"?"Azure":a.provider==="minio"?"MinIO":a.provider==="s3c"?i18n("S3-совм."):"S3";
  return i18n(ARCH_TAG[k]||k);
}
// Диски сервера: системный C: и диски под запись.
function serverDisks(sid){return(SERVER_DISKS[sid]||[]).map(d=>({...d}))}
// Чем занят диск: раздел хранилища занимает его целиком, папки и файлы — нет.
function diskUse(sid,disk){
  const vols=[];
  serverArchives(sid).filter(a=>archAddr(a)==="disk").forEach(a=>archVols(a).forEach(v=>{if(v.disk===disk)vols.push({a,v})}));
  return{vols,part:vols.find(x=>x.v.mode==="part")||null};
}
function volLabel(v){return volLabelOf(archById(v.archId),v)}
function volLabelOf(a,v){
  const k=archAddr(a);
  if(k==="bucket"){
    if(a.provider==="azure")return`azure://${v.bucket||"контейнер"}/${v.path||""}`;
    const host=a.provider==="minio"?`${v.host||"minio"}:${v.port||9000}/`:a.provider==="s3c"?`${String(v.endpoint||"endpoint").replace(/^https?:\/\//,"").replace(/\/$/,"")}/`:"s3://";
    return`${host}${v.bucket||"бакет"}/${v.path||""}`;
  }
  if(k==="disk"&&v.mode==="file")return`${v.dir||v.disk}\\${v.file||"axxon.afs"}`;
  if(k==="disk"&&v.mode==="dir")return v.dir||v.disk;
  if(k==="nas"&&v.mode==="dir"&&v.dir)return v.dir;   // папка объектного хранилища с записями
  if(k==="nas"&&v.file)return`${v.disk}\\${v.file}`;   // файл тома с записями
  return v.disk;
}
function volDesc(v){
  const a=archById(v.archId),k=archAddr(a);
  // Правило 2 версии профиля: поля, которых нет в версии сервера (размер, пользователь, размещение, диск), строка
  // пропускает. Без скрытых полей строка та же, что в index.html
  if(!profHideSet.size){
    if(k==="bucket")return`${cloudLabel(a.provider)}${v.region?" · "+v.region:""} · ${v.size}`;
    if(k==="nas")return`${i18n("файл")} ${v.size} · ${v.user||i18n("без пользователя")}`;
    return v.mode==="file"?`${i18n("файл")} ${v.size}`:v.mode==="dir"?`${i18n("папка на")} ${v.disk} · ${v.size}`:`${i18n("раздел")} ${v.disk} ${i18n("целиком")} · ${v.size}`;
  }
  const off=f=>kindFieldOff("volume",f),sz=off("sizeBytes")?"":v.size,dk=off("disk")?"":v.disk,j=xs=>xs.filter(Boolean).join(" · ");
  if(k==="bucket")return j([cloudLabel(a.provider),off("region")?"":v.region,sz]);
  if(k==="nas")return j([[i18n("файл"),sz].filter(Boolean).join(" "),off("login")?"":v.user||i18n("без пользователя")]);
  if(off("mode")||off("disk")&&v.mode!=="file")return j([dk,sz]);
  return v.mode==="file"?[i18n("файл"),sz].filter(Boolean).join(" "):j([v.mode==="dir"?`${i18n("папка на")} ${dk}`:`${i18n("раздел")} ${dk} ${i18n("целиком")}`,sz]);
}
function volStateText(v){
  // Правило 2 версии профиля: без поля state — нет и состояния, без usedPercent — состояние без доли
  if(kindFieldOff("volume","state"))return"";
  if(kindFieldOff("volume","usedPercent")||unitFieldAbsentOff("volume",v.id,"usedPercent"))return v.state&&v.state!=="ready"?i18n(VOL_STATES[v.state]||v.state):i18n("Готов");
  const r=volRec(v);if(r&&(!v.state||v.state==="ready"))return`${i18n("Готов")} (${v.used}) · ${protoRecText(r)}`;return v.state&&v.state!=="ready"?i18n(VOL_STATES[v.state]||v.state):`${i18n("Готов")} (${v.used})`}
function archVols(a){return a?.vols||[]}
function volById(id){
  if(typeof id!=="string")return null;
  const o=hwIdxGet().vol.get(id)||null;
  return IDX_GUARD.on?idxGuard("volById",id,o,()=>{for(const a of arch){const v=(a.vols||[]).find(x=>x.id===id);if(v)return v}return null}):o;
}
function sizeTb(str){const m=/([\d.,]+)\s*(ТБ|ГБ|TB|GB)/.exec(str||"");if(!m)return 0;const n=parseFloat(m[1].replace(",","."));return/Г|G/.test(m[2])?n/1024:n}
function fmtTb(n){return n>=1?String(Math.round(n*10)/10).replace(".",",")+" "+i18n("ТБ"):Math.round(n*1024)+" "+i18n("ГБ")}
// Счётчики — по применённому состоянию: том из плана (_new) в них не входит (правила дизайна, раздел 4)
function archVolsOn(a){return archVols(a).filter(v=>!v._new)}
function archSizeTb(a){return archVolsOn(a).reduce((t,v)=>t+sizeTb(v.size),0)}
function archSize(a){return fmtTb(archSizeTb(a))}
function archUsed(a){const t=archSizeTb(a);if(!t)return"0%";const u=archVolsOn(a).reduce((x,v)=>x+sizeTb(v.size)*(parseFloat(v.used)||0)/100,0);return Math.round(u/t*100)+"%"}
function archDiskLabel(a){const v=archVolsOn(a);return v.length===1?(archAddr(a)==="bucket"?volLabelOf(a,v[0]):v[0].disk):`${v.length} ${i18n(plural(v.length,"том|тома|томов"))}`}
function archById(id){const o=hwIdxGet().ar.get(id)||null;return IDX_GUARD.on?idxGuard("archById",id,o,()=>arch.find(a=>a.id===id)||null):o}
// Камера без сервера (добавлена без него) подключается к серверу первого
// своего хранилища — дальше сервер остаётся с ней и без записи.
// Где serverId — наблюдение, а не настройка, сервер объявляет его только для чтения: форма не закрепляет его сама
let serverPinned=function(n){return canWrite(n,"serverId")};
function serverPinnedSet(f){return serverPinned=f}
function bindArchServer(n){
  if(!n||n.srvId||(!handCam(n)&&!handOf(n,"ipsrv"))||!serverPinned(n))return;
  const s=archServer(archById(n.arch));if(s)n.srvId=s.id;
}
// Перед сменой хранилища: сервер, который у камеры уже есть (в т.ч. через
// регистратор или прежнее хранилище), закрепляется за ней.
function pinCamServer(n){
  if(!n||n.srvId||(!handCam(n)&&!handOf(n,"ipsrv"))||!serverPinned(n))return;
  const s=srv(n.id);if(s)n.srvId=s.id;
}
// Новое устройство на сервере: сервер получают оно и камеры внутри него
function setDevServer(node,sid){
  walk(x=>{if(handCam(x)||handOf(x,"ipsrv")||handOf(x,"acfa"))x.srvId=sid},[node],null);   // Пробел A37: и объект СКУД
}
// Сервер камеры без поиска по дереву: свой, иначе — через хранилище записи
function camSrvId(n){return n.srvId||(isRecording(n)?archById(n.arch)?.server:null)||null}
// Камера внутри регистратора наследует его сервер
function serverCameras(sid){
  // Сервер за сервером — квадрат: на одну отрисовку (withFind) раскладка считается один раз
  if(findMemo){
    let srvCamMemo=findMemo.srvCam;
    if(!srvCamMemo){
      srvCamMemo=findMemo.srvCam=new Map();const via=new Map();
      walkAll((n,p)=>{
        const s=((handCam(n)||handOf(n,"ipsrv"))&&n.srvId)||(p&&via.get(p.id))||null;
        if(s)via.set(n.id,s);
        const k=handCam(n)?(s||camSrvId(n)):null;
        if(k)(srvCamMemo.get(k)||srvCamMemo.set(k,[]).get(k)).push(n);
      });
    }
    return srvCamMemo.get(sid)||[];
  }
  const via=new Map(),out=[];
  walkAll((n,p)=>{
    const s=((handCam(n)||handOf(n,"ipsrv"))&&n.srvId)||(p&&via.get(p.id))||null;
    if(s)via.set(n.id,s);
    if(handCam(n)&&(s||camSrvId(n))===sid)out.push(n);
  });
  return out;
}
// GPU — один на сервер; на нём считаются детекторы назначенных камер
const SERVER_GPU={};
function serverGpu(s){return s?SERVER_GPU[s.id]||null:null}
function gpuId(sid){return"gpu:"+sid}
function gpuNode(s){const g=serverGpu(s);return{id:gpuId(s.id),type:"gpu",name:g?g.model:"GPU",serverId:s.id,gpu:g,online:s.online!==false}}
// Сервер детектора: задан явно либо тот же, где архив камеры
function detServerId(cam,d){return d.srvId||srv(cam?.id)?.id||null}
function detectorsOnServer(sid){
  // Сервер за сервером (срез «Камеры», строки GPU) — квадрат: на одну отрисовку (withFind) раскладка одним проходом, в том
  // же порядке, что у прохода на каждый сервер
  if(findMemo&&sid){
    if(!findMemo.srvDet){
      const m=findMemo.srvDet=new Map();
      walkAll(n=>{
        if(!handCam(n))return;
        camDetectors(n).forEach(d=>{if(d.builtin)return;const k=detServerId(n,d);if(k)(m.get(k)||m.set(k,[]).get(k)).push({cam:n,det:d})});
      });
    }
    return(findMemo.srvDet.get(sid)||[]).slice();
  }
  const out=[];
  walkAll(n=>{
    if(!handCam(n))return;
    // Встроенный считает сама камера: на GPU сервера его нет
    camDetectors(n).forEach(d=>{if(!d.builtin&&detServerId(n,d)===sid)out.push({cam:n,det:d})});
  });
  return out;
}
function gpuCameras(sid){
  const seen=new Map();
  detectorsOnServer(sid).forEach(x=>{
    if(!seen.has(x.cam.id))seen.set(x.cam.id,{cam:x.cam,dets:[]});
    seen.get(x.cam.id).dets.push(x.det);
  });
  return[...seen.values()];
}
// Сервер хранилища — по индексу (serverById, как servers.find): строки хранилищ, список поиска в шапке зовут его на каждое
function archServer(a){return a?serverById(a.server):null}
function archDomain(a){return a?domains.find(x=>x.id===a.domain)||null:null}
function archIsNetwork(a){return!!a&&!a.server&&!!a.domain}
function archOwner(a){return archServer(a)||archDomain(a)}
// Хранилища сервера: на одну отрисовку (withFind) — раскладка всех хранилищ по серверам одним проходом, в порядке arch,
// а не фильтр всего списка у каждой строки сервера. Отдаётся копия: вызывающие вправе её менять
function serverArchives(sid){
  if(!findMemo||!sid)return arch.filter(a=>a.server===sid);
  if(!findMemo.srvArch){const m=findMemo.srvArch=new Map();arch.forEach(a=>{if(a.server)(m.get(a.server)||m.set(a.server,[]).get(a.server)).push(a)})}
  return(findMemo.srvArch.get(sid)||[]).slice();
}
function domainArchives(did){return arch.filter(a=>a.domain===did&&!a.server)}
function archDomainId(a){return a?(a.domain||(a.server?SERVER_DOMAIN[a.server]:null)):null}
function isRecording(n){return handCam(n)&&!!n.arch&&n.rec&&n.rec!=="none"}
// Камера пишет в несколько хранилищ: основное (n.arch — через него камера
// получает сервер) и дополнительные (n.archx), каждое со своим потоком и
// режимом — как запись основного и второго потока в разные архивы у Axxon One.
function camArchs(n){
  if(!n||!handCam(n))return[];
  if(!n.arch)return(n.archx||[]).map(x=>({...x}));
  return[{arch:n.arch,rec:n.rec||"none",stream:n.stream||"main",main:true,state:n.recordState,reason:n.recordReason,replicaFrom:n.replicaFrom,replicaOnDemand:n.replicaOnDemand,lag:n.replicaLagSec,retentionDays:n.retentionDays,minDepthDays:n.minDepthDays,pre:n.pre,decimation:n.decimation,depthDays:n.depthDays},...(n.archx||[]).map(x=>({...x}))];
}
function camWritesTo(n,aid){return camArchs(n).some(x=>x.arch===aid&&x.rec&&x.rec!=="none")}
// Камеры хранилища: у строки кэша записи нет, поэтому — и то, что прочитано дверью archiveId
const archCamIds=new Map();
function archCameras(aid){
  // В отрисовке (withFind) — одна карта «хранилище → камеры» на всё дерево: строка хранилища у каждого из сотен
  // серверов проходила бы весь кэш заново. Порядок и повторы — как у прохода по одному хранилищу
  if(findMemo){
    if(!findMemo.archCam){
      const m=findMemo.archCam=new Map(),loaded=[...archCamIds].filter(([,b])=>b.ids.size);
      const put=(k,n)=>{const l=m.get(k);if(l)l.push(n);else m.set(k,[n])};
      walkAll(n=>{
        if(!handCam(n))return;
        const to=new Set(camArchs(n).filter(x=>x.rec&&x.rec!=="none").map(x=>x.arch));
        loaded.forEach(([k,b])=>{if(b.ids.has(n.id))to.add(k)});
        to.forEach(k=>put(k,n));
      });
    }
    return(findMemo.archCam.get(aid)||[]).slice();
  }
  const ids=archCamIds.get(aid)?.ids,out=[];walkAll(n=>{if(handCam(n)&&(camWritesTo(n,aid)||ids?.has(n.id)))out.push(n)});return out}
async function archCamsLoad(aid,more){
  let b=archCamIds.get(aid);
  if(b&&(!more||b.busy||b.done))return;
  if(!b)archCamIds.set(aid,b={ids:new Set(),cursor:null,busy:false,done:false});
  b.busy=true;
  try{
    const r=await API.get("/units",{archiveId:aid,cursor:b.cursor});
    await hwEnsure(r.items.map(x=>x.parentId));
    r.items.forEach(x=>{hwAddRow(x);b.ids.add(x.uid)});
    b.cursor=r.nextCursor||null;b.done=!r.nextCursor;
    if(r.items.length&&sel===aid&&app==="hw"){renderTreeSoon();gear()}
  }catch(e){b.done=true}
  finally{b.busy=false}
}
// Привязать камеру к хранилищу, не трогая прежние: без записи — основным,
// иначе — дополнительным.
function camAddArch(n,aid,rec){
  if(!n||camArchs(n).some(x=>x.arch===aid))return;
  const a=archById(aid),mode=rec||recModesOf(a)[0]?.[0]||"always";
  if(!isRecording(n)&&archMainOk(a)){pinCamServer(n);n.arch=aid;n.rec=mode;bindArchServer(n);camReplicaSync(n);return}
  (n.archx||(n.archx=[])).push({arch:aid,rec:mode,stream:"main"});
  camReplicaSync(n);
}
// Отвязать от хранилища: снялось основное — основным становится следующее.
function camDropArch(n,aid){
  if(!n)return;
  n.archx=(n.archx||[]).filter(x=>x.arch!==aid);
  if(n.arch===aid){
    // Строка только для чтения и резерв на сбой основной не становятся
    const i=n.archx.findIndex(x=>!x.ro&&x.rec!=="backup"),next=i>=0?n.archx.splice(i,1)[0]:null;
    // Срок и глубина строки переходят к камере, как на сервере; своя предзапись строки — тоже, иначе остаётся предзапись камеры
    if(next){n.arch=next.arch;n.rec=next.rec;n.stream=next.stream;["retentionDays","minDepthDays"].forEach(k=>{if(k in next)n[k]=next[k];else delete n[k]});if(next.pre!=null)n.pre=next.pre}
    else{n.arch=null;n.rec="none"}
  }
}
// Виртуальная группа: на сервере её нет, это отбор noRecord. У строки кэша записи нет, поэтому в группе то, что отбор
// вернул, и полные записи без записи
function unrecordedCameras(did){const out=[];walkAll(n=>{if(handCam(n)&&(n._row?n._nr:!isRecording(n))&&(!did||deviceDomain(n.id)===did))out.push(n)});return out}
// Правило — не три строки текста, а форма, которую умеет исполнить система:
// СОБЫТИЯ (одно или несколько, и тогда — окно, в котором они считаются
// совпавшими) и ДЕЙСТВИЯ из каталога. Каждое действие — это заявка, которую
// выполнит тот, кто держит устройство; поэтому в каталоге ровно то, под что
// исполнитель написан, и ни пунктом больше.
//
// `rate` — потолок срабатываний в минуту. Он виден на экране намеренно:
// автоматизация без потолка — это автоматизация, которая умеет звенеть, и
// оператор должен знать, что у неё есть предел, ещё до того, как она зазвенит.
//
// start — как правило запускается: event (по событию), sched (по расписанию),
// manual (только кнопкой). run.mode — always | manual (события не запускают, только
// вручную). cond — «При условии»: время, режим объекта, охрана, запись, связь; все через «и».
// then — дерево: действия ({action}) и шаги ({ctl}) с вложенными ветками; обходят его
// ruleItems/ruleActs, адресуют пути вида [2,"yes",0] (ruleThenAt).
// menu — кнопка запуска в меню оператора.
// ref — ссылка на объект: id устройства из «Оборудования», "$src" (устройство,
// вызвавшее запуск), "folder:<id>" (любая камера папки) или "gone:<имя>"
// (устройство удалено — битая ссылка).
// Правила — с сервера (GET /rules): autoLoad. Запись — в виде, по которому рисует раздел (ruleNode)
const rules=[]
// watch — режим «Только журнал» (имеет смысл при on:true): правило срабатывает и пишет в журнал,
// что сделало бы, но ничего не делает. repeat — что делать с событием, пришедшим, пока правило
// ещё выполняется: skip (пропустить) | restart (начать заново) | queue (после текущего).
// chain — может ли правило запускаться другими правилами (по умолчанию да); order — порядок выполнения среди правил на одно событие.
// Последние срабатывания — ответ на единственный вопрос, который задают об
// автоматизации после того, как она заработала: «почему в 14:02 открылась
// дверь». Событие пишет сам вычислитель, в бакет правила.
// Одна запись — один запуск правила, а не строка «сработало»: что пришло, что
// проверили, что сделали и почему нет. Так на «почему в 14:02 открылась дверь»
// отвечает сама запись, без разбора кода.
// {t, by:"event"|"sched"|"manual"|"test", watch (правило было в «Только журнале»),
//  src:[id устройств события], ev:[{label,sub,kind,match,ref,t}],
//  checks:[{label,ok,why}], steps:[{label,ref,ai,st:"ok"|"fail"|"skip"|"would",why}],
//  res:"ok"|"part"|"fail"|"skip"|"watch"}
// Запуски считает сервер (трасса кодами), здесь — та же запись с подписями (fireNode): autoLoad.
const ruleFires={};
let ruleFireSeq=0;   // запись трассы однозначна по номеру, а не по времени: два запуска в одну секунду бывают
function ruleFireSeqSet(v){return ruleFireSeq=v}
// Настоящие запуски: пробный запуск (by:"test") журнал пополняет, но запуском не считается.
function ruleRealFires(id){return(ruleFires[id]||[]).filter(f=>f.by!=="test")}
// Камера выключена правилом (строка — id правила) с ruleOffAt (время суток, сервер — disabledByRuleAt):
// записи журнала до этого момента камера ещё работала.
function ruleOffNow(n,t){return handCam(n)&&typeof n.ruleOff==="string"&&(!t||!n.ruleOffAt||t>=n.ruleOffAt)}
// Почему устройство не примет команду: без связи оно само или любой его предок.
// keepOff — действие «выключить камеру»: уже выключенная камера не отказ.
function ruleDevDown(n,keepOff){
  for(const x of ruleAncestors(n))if(x.online===false)return`${locName(x)}: ${i18n("без связи")}`;
  if(keepOff)return"";
  if(ruleOffNow(n)){const r=rules.find(x=>x.id===n.ruleOff);return`${locName(n)}: ${i18n("выключена правилом")}${r?` «${r.name}»`:""}`}
  return n.enabled===false?`${locName(n)}: ${i18n("выключено")}`:"";
}
// То же без «выключена правилом» — для записей журнала до запуска этого правила.
// Единственное место, где ссылка шага раскрывается в устройства: трасса, повтор, проверка и
// «Проверка правил» спрашивают его, а не refNode. src — устройства события для «$src».
// Группа (set:/folder:/server:/domain:) раскрывается в устройства подходящего типа, без исключённых.
// Дерево «То»: путь пункта — [2,"yes",0] (индекс, ветка, индекс…), в строке для onclick — "2.yes.0".
function ruleParsePath(p){return Array.isArray(p)?p:String(p??"").split(".").filter(x=>x!=="").map(x=>/^\d+$/.test(x)?+x:x)}
// Список по пути списка ([] — верхний, [2,"yes"] — ветка шага 2); null, если такого нет.
function ruleListAt(r,lp){let l=r.then;lp=ruleParsePath(lp);for(let k=0;k<lp.length;k+=2){const it=l&&l[lp[k]];l=it&&it[lp[k+1]];if(!l)return null}return l||null}
function ruleThenList(r,path){path=ruleParsePath(path);return ruleListAt(r,path.slice(0,-1))}
function ruleThenAt(r,path){path=ruleParsePath(path);const l=ruleThenList(r,path);return l?l[path[path.length-1]]:undefined}
// Все пункты на любой глубине, и действия, и шаги: {it, path}. Ветки шага — ctlBranches.
function ruleItems(r){
  const out=[],walk=(list,pre)=>(list||[]).forEach((it,i)=>{
    const p=[...pre,i];out.push({it,path:p});
    ctlBranches(it).forEach(([b])=>walk(it[b],[...p,b]));
  });
  walk(r.then,[]);
  return out;
}
// Только действия (есть .action).
function ruleActs(r){return ruleItems(r).filter(x=>x.it.action)}
// Пункты со ссылкой на устройство: события, условия, действия и события ожидания.
function ruleRefItems(r){
  const out=[...r.when,...(r.cond||[])];
  ruleItems(r).forEach(({it})=>{if(it.action||it.ctl==="check")out.push(it);if(it.ev)out.push(it.ev)});
  return out;
}
function ruleStepDevices(it,src){
  const kd=actionKind(it),ok=kd.devTypes;
  if(!ok.length)return kd.via?[find(kd.via)?.n].filter(Boolean):[];   // действие без устройства; письмо идёт через оповещатель
  if(it.ref==="$src")return(src||[]).map(id=>find(id)?.n).filter(n=>typeIn(n,ok));
  if(refIsGroup(it.ref))return refNodes(it.ref,ok);
  return[refNode(it.ref)].filter(Boolean);
}
// Какое устройство прислало событие; для группы — одно из её устройств (в демо по очереди).
function ruleEventDevices(t,i){
  if(refIsGroup(t.ref)){
    const ns=refNodes(t.ref,triggerKind(t).devTypes);
    return ns.length?[ns[(i||0)%ns.length]]:[];
  }
  return[refNode(t.ref)].filter(Boolean);
}
// Подходит ли устройство id под ссылку события (в том числе как часть области).
function ruleRefCovers(ref,id,dt){
  if(!ref||!id)return false;
  if(ref===id)return true;
  return refIsGroup(ref)&&refNodes(ref,dt||RULE_DEVTYPES).some(n=>n.id===id);
}
// Шаги действий: на каждое устройство каждого действия — свой шаг со своей причиной отказа; управляющие шаги
// (ждать, ждать событие…) — свой шаг без устройства, и выполняется только выбранная ветка, остальные — строкой серым.
// Шаг: {label,ref,ai (путь пункта строкой),act,st,why,note,depth,ctl (не действие: в итог не считается)}.
// o: {src, watch, only (Set путей действий), flaky(ai), vars (подстановки в тексты), br ({путь:исход шага}), i, test, via, endAt, chain (номер правила в цепочке)}.
// Тексты с переменными: {камера} {устройство} {событие} {время} {правило}. Неизвестная — ошибка правила, если система объявила каталог.
const TPL_VARS=["камера","устройство","событие","время","правило"];
// Переменные каталога reference.templateVars (с 0.45.0) тоже известны; переменная с checks (с 0.64.0) — только в ветках
// «если да» и «если нет» шага check с этой проверкой: chk — коды проверок над полем (ruleChecksAbove)
function ruleTplCat(){return(REF_LAST&&REF_LAST.templateVars)||[]}
function ruleTplNames(chk){return TPL_VARS.concat(ruleTplCat().filter(v=>!v.checks||v.checks.some(w=>(chk||[]).includes(w))).map(v=>v.name))}
// Переменные итога проверки для меню «{…}»: только те, что есть в этом месте
function ruleTplCheckVars(chk){return ruleTplCat().filter(v=>v.checks&&v.checks.some(w=>(chk||[]).includes(w)))}
function ruleTplFill(s,v){return String(s??"").replace(/\{([^{}]+)\}/g,(m,k)=>Object.hasOwn(v,k)&&v[k]!==undefined?v[k]:m)}
// Система не объявила каталог (templateVars) — имена не проверяются (с 0.68.0)
function ruleTplUnknown(s,chk){if(!(REF_LAST&&REF_LAST.templateVars))return[];const k=ruleTplNames(chk);return[...String(s??"").matchAll(/\{([^{}]+)\}/g)].map(m=>m[1]).filter(x=>!k.includes(x.split("@")[0]))}
// Коды проверок шагов check, в чьих ветках лежит пункт по пути path ("0.yes.1" или [0,"yes",1])
function ruleChecksAbove(r,path){
  path=ruleParsePath(path);const out=[];let l=r.then;
  for(let k=0;k+1<path.length;k+=2){const it=l&&l[path[k]];if(!it)break;if(it.ctl==="check"&&(path[k+1]==="yes"||path[k+1]==="no"))out.push(it.what);l=it[path[k+1]]}
  return out;
}
// Значения переменных по записи трассы f ({t,ev,by}); без записи — демо-значения для строки «Пример».
function ruleVarsOf(r,f,short){
  // Итог проверки записи (Axxon One: «Сервер|Камера|Архив») — демо-значения
  const chk={successRecordCheck:"Сервер 1|Главный вход|Архив 1",failureRecordCheck:"Сервер 1|Парковка|Архив 1"};
  if(!f)return{"камера":"Главный вход","устройство":"Датчик двери","событие":"Движение","время":short?"03:21":"03:21:40","правило":r.name,...chk};
  // Настоящий запуск: значений итога проверки встроенный сервер не даёт — переменная остаётся как есть
  const evn=(f.ev||[]).map(e=>e.ref&&!e.ref.startsWith("gone:")?find(e.ref)?.n:null).filter(Boolean);
  const cam=evn.map(n=>ruleAncestors(n).find(x=>handCam(x))).find(Boolean);
  const by={sched:"Запуск по расписанию",manual:"Запуск вручную",test:"Пробный запуск"}[f.by];
  return{"камера":cam?locName(cam):short?i18n("(нет камеры)"):"—","устройство":evn[0]?locName(evn[0]):"—","событие":(f.ev&&f.ev[0])?f.ev[0].label:i18n(by||"—"),"время":short?String(f.t).slice(0,5):f.t,"правило":r.name};
}
// Время подходит под условие «Время» (и окно обслуживания): действует ли выбранное расписание в момент d.
function ruleTimeIn(c,d){return schActive(c.sched,d)}
// Одно условие на момент запуска: {label,ok,why}. У группы устройств подходить должны все.
function ruleCondCheck(c,o){
  const label=c.kind==="time"?`${i18n("Условие")} «${i18n(condKind(c).label)}»: ${condLabel(c).replace(/^[^:]+: /,"")}`:`${i18n("Условие")}: ${condLabel(c)}`,fail=w=>({label,ok:false,why:`${i18n("условие не выполнено")}: ${w}`}),d=o.date||new Date();
  if(c.kind==="time"){
    const p=x=>String(x).padStart(2,"0");
    return ruleTimeIn(c,d)?{label,ok:true}:fail(`${i18n("сейчас")} ${ruleDaysText([d.getDay()||7])} ${p(d.getHours())}:${p(d.getMinutes())} — ${i18n("вне расписания")}`);
  }
  const k=condKind(c),ns=c.ref&&!refBroken(c.ref)?refNodes(c.ref,k.devTypes):[];
  if(!ns.length)return fail(i18n(!c.ref?"устройство не выбрано":refBroken(c.ref)?"устройство удалено":"в области нет подходящих устройств"));
  const val=c.val!==false,okOf=n=>c.kind==="armed"?!!n.armed===val:c.kind==="recording"?isRecording(n):!ruleDevDown(n,true);
  const bad=ns.filter(n=>!okOf(n));
  if(!bad.length)return{label,ok:true};
  const why=n=>c.kind==="armed"?`${i18n("камера")} «${locName(n)}» ${i18n(val?"снята с охраны":"на охране")}`:c.kind==="recording"?`${i18n("камера")} «${locName(n)}» ${i18n("не пишет в архив")}`:ruleDevDown(n,true);
  return fail(bad.slice(0,2).map(why).join("; ")+(bad.length>2?`; ${i18n("и ещё")} ${bad.length-2}`:""));
}
// Проверки перед запуском: условия, окно, потолок, повторное событие.
// o: {via, date, now (время — «сейчас»), pre (проверки события), rateHit, rateN, busy}.
function ruleChecksFor(r,o){
  const c=[...(o.pre||[])];
  (r.cond||[]).forEach(cd=>c.push(ruleCondCheck(cd,o)));
  if(o.via==="event"&&r.when.length>1&&(o.pre||[]).every(x=>x.ok))c.push({label:`${i18n("События пришли в окне")} ${r.within} ${i18n("с")}`,ok:true});
  // Тишина: разовое приглушение и окна обслуживания гасят запуск по событию и расписанию; «Запустить сейчас» — нет.
  if(o.via!=="manual"){
    const d=o.date||new Date(),m=ruleMuteAt(r,d);
    if(m)c.push({label:`${i18n("Действия не выполнены")}: ${i18n("приглушено до")} ${ruleMuteTill(m)}${m.why?` (${m.by}: ${m.why})`:""}`,ok:false,why:i18n("запуск пропущен")});
    const md=o.now?umCurrent():umSchedAt(d);
    if(md&&umHits(md,r))c.push({label:`${i18n("Действия не выполнены")}: ${i18n("выключено режимом")} «${i18n(md.name)}»`,ok:false,why:i18n("запуск пропущен")});
  }
  if(o.via==="event"||o.via==="sched"){
    if(o.rateHit)c.push({label:`${i18n("Лимит в минуту")}: ${i18n("превышен")} (${r.rate})`,ok:false,why:i18n("запуск пропущен")});
    else c.push({label:`${i18n("Лимит в минуту")}: ${o.rateN||1} ${i18n("из")} ${r.rate}`,ok:true});
  }
  if(o.busy){
    const rp=r.repeat||"skip";
    c.push(rp==="skip"?{label:i18n("Прежний запуск ещё шёл"),ok:false,why:i18n("новое событие пропущено")}
      :{label:i18n("Прежний запуск ещё шёл"),ok:true,why:i18n(rp==="restart"?"предыдущий запуск остановлен, новый запуск начат":"запуск добавлен в очередь после текущего запуска")});
  }
  return c;
}
// Одна запись трассы. Демо, «Запустить сейчас», повтор и проверка строятся этим же кодом.
// o: {via, by, date, now, i (номер запуска для демо), watch, ev, src, pre, only, flaky, rateHit, rateN, busy}.
// Запуск «по-настоящему»: запись в журнал правила.
// Запуск вручную — на сервере (POST /rules/{id}/run): трасса приходит ответом
function ruleFireRun(r){return API.post(`/rules/${r.id}/run`,{idempotencyKey:opKey()}).then(f=>fireAdd(r.id,f))}
// Журнал за сутки — столько, сколько его и разбирают: не две строки, а список,
// по которому ищут нужную минуту. Без случайных чисел: отказы объясняются данными.

// ── Опции, лицензии, журнал — с сервера ───────────────────────────────────
// Время с сервера — в UTC; показывается в часовом поясе системы (GET /me)
let sysTz="Europe/Moscow";
function sysTzSet(v){return sysTz=v}
function clockText(iso,sec){
  const p=new Intl.DateTimeFormat("ru-RU",{timeZone:sysTz,hour:"2-digit",minute:"2-digit",second:sec?"2-digit":undefined,hourCycle:"h23"}).formatToParts(new Date(iso));
  const g=k=>p.find(x=>x.type===k)?.value;
  return sec?`${g("hour")}:${g("minute")}:${g("second")}`:`${g("hour")}:${g("minute")}`;
}
// Опции: значения — с сервера; подписи, страницы и варианты — в SETTINGS
// Политика паролей и входа (GET и PATCH /access/policy, контракт 0.46.0; двухфакторная аутентификация — 0.59.0): одна на
// систему. Раздел «Опции» читает и пишет её поля (SETTINGS[].pol) вместо устаревшего /settings (запрос владельца 151202Z, п. 5).
// null — политики нет: система не выполняет getAccessPolicy, или чтение не удалось; тогда полей политики на странице нет
let accPolicy=null;
function accPolicyLoad(){
  if(!can("getAccessPolicy")){accPolicy=null;return Promise.resolve()}
  return API.get("/access/policy").then(p=>{accPolicy=p;accPolicyVer=p.version;if(app==="sys")sysUI()}).catch(()=>{});
}
// Правка поля политики: сразу на сервер с If-Match; отказ возвращает прежнее значение
// Правки идут по очереди: следующая берёт версию, которую вернула прежняя (иначе 412)
let accPolicyQueue=Promise.resolve(),accPolicyVer=null;
function accPolicySet(f,v,onFail){
  if(!accPolicy)return;
  const was=accPolicy[f];accPolicy={...accPolicy,[f]:v};
  accPolicyQueue=accPolicyQueue.then(()=>API.patch("/access/policy",{[f]:v},accPolicyVer||accPolicy.version).then(p=>{accPolicy=p;accPolicyVer=p.version;setD(false);if(app==="sys")sysUI()})
    .catch(e=>{if(accPolicy)accPolicy={...accPolicy,[f]:was};if(onFail)onFail();toast(problemText(e));if(app==="sys")sysUI()}));
}
let licenses=[];
const LOG_KIND_RU={audit:"Аудит",alarm:"Тревога",info:"Инфо"};
// Этап А: правила — ещё константы макета; на этапе Б appLoad читает и их
// Разделы, которых нет: система их не объявила, а права могут быть закрыты конкретному человеку (403)
let accDenied=false,accDown=false,accRetrying=false;
function accRetryingSet(v){return accRetrying=v}
function accDeniedSet(v){return accDenied=v}
function accDownSet(v){return accDown=v}
const ACC_EMPTY={version:"0",roles:[],users:[],groups:[],catalogs:[],history:[],cellHistory:[]};
// Разделы на рельсе: что система объявила (appsFor), записи APPS_LIST
function appsShown(){return appsFor(CAPS_SECTIONS,can).map(id=>secRail(id)||APPS_LIST.find(a=>a.id===id))}
async function appLoad(){
  const get=(op,path,empty)=>can(op)?API.get(path):empty;
  // 403 — раздела нет. Другой отказ (без связи с доменом это штатно) запуск не роняет: раздел говорит, что права недоступны, и спросит снова при заходе
  const access=()=>Promise.resolve(get("getAccess","/access",ACC_EMPTY)).then(a=>{accDown=false;return a}).catch(e=>{if(e?.status===403)accDenied=true;else accDown=true;return ACC_EMPTY});
  const [me,acc]=await Promise.all([API.get("/me"),access(),accPolicyLoad()]);
  sysTz=me.timezone||sysTz;ACC_MESet(me.login);ME_SERVERSet(me.serverId||null);promptClock(me.serverTime);
  accSetSnapshot(accSkeleton(acc));accLastSet(accSkeleton(acc));
  appEnsureShown();
}
// Журнал и лицензии при старте не нужны: читаются при заходе в раздел
let logLoaded=null,licLoaded=null,licReady=false,licErr=null;
function licLoadedSet(v){return licLoaded=v}
function licReadySet(v){return licReady=v}
function licErrSet(v){return licErr=v}
function journalLoad(){
  if(logLoaded)return logLoaded;
  return logLoaded=Promise.resolve(can("listJournal")?API.get("/journal"):{items:[]}).then(jr=>{
    LOG_ROWS.length=0;jr.items.forEach(e=>LOG_ROWS.push(logRow(e)));
  },()=>{logLoaded=null});
}
// Итог — true, если прочитаны. Отказ запоминается (licErr): строка, которая ждёт лицензий, показывает его и не повторяет запрос
// сама — иначе отказ сервера дал бы цикл «запрос → перерисовка → запрос». Повтор — заход в раздел или «Повторить» (licRetry в карточке камеры)
function licLoad(){
  if(licLoaded)return licLoaded;
  licErr=null;
  return licLoaded=Promise.resolve(can("listLicenses")?API.get("/licenses"):{items:[]}).then(l=>{licenses=l.items;licReady=true;return true},e=>{licErr=e||{};licLoaded=null;return false});
}
// ── Разделы приложения от системы ──────────────────────────────────────────
// Разделы рельса объявляет система: GET /reference → capabilities.sections (AppSection {id, label?, icon?}, контракт 0.27.0),
// в порядке рельса. APP_SECTION — раздел консоли → код раздела у системы. Раздел виден, если система его объявила и
// прежнее условие раздела верно (operations, 403 на права). Незнакомый код консоль пропускает: экрана для него нет. Если у
// незнакомого раздела есть своя страница (setupUi, контракт 0.67.0), он виден как «sec:<код>» (js/section-pages.js).
// CAPS_SECTIONS === null — система поля не прислала (бэкенд до 0.27.0): разделы по операциям, как раньше.
// «Обучение» система не объявляет: это раздел макета, главы — про демо VMS, поэтому раздел виден только рядом с камерами.
// Страницы «Опций» — по видам и операциям системы (SYS_PAGE_NEEDS): implements:<профиль> — есть вид этого профиля
// (система без GET /kinds — страница видна, как раньше), op:<операция> — система её выполняет.
let CAPS_SECTIONS=null;
function CAPS_SECTIONSSet(v){return CAPS_SECTIONS=v}
const APP_SECTION={hw:"objects",rules:"automation",acc:"access",log:"journal",sys:"settings",exp:"vms.export"};
function appOn(id,c){
  return id==="rules"?c("listRules"):id==="acc"?c("getAccess")&&!accDenied:id==="log"?c("listJournal")||c("listOperations"):id==="exp"?c("createExport")||c("listExports"):id==="learn"?learnShown():true;
}
function appsFor(sections,c){
  if(sections==null)return APPS_LIST.map(a=>a.id).filter(id=>appOn(id,c));
  const appOf=Object.fromEntries(Object.entries(APP_SECTION).map(([a,code])=>[code,a])),out=[];
  sections.forEach(s=>{const a=appOf[s?.id]||(secPageOk(s,c)?secAppId(s):null);if(a&&!out.includes(a)&&appOn(a,c))out.push(a)});
  if(learnShown()&&profileKinds("vms.camera/1").length)out.push("learn");
  return out;
}
function appSectionOf(id){return secOf(id)||(CAPS_SECTIONS||[]).find(s=>s?.id===APP_SECTION[id])||null}
function appLabel(id){return textOf(appSectionOf(id)?.label)||i18n(APPS_LIST.find(a=>a.id===id)?.label||secOf(id)?.id||id)}
function appVisible(id){return appsFor(CAPS_SECTIONS,can).includes(id)}
// Открытый раздел система не объявила (appLoad, apiReload) — открыт первый видимый
function appEnsureShown(){const ids=appsFor(CAPS_SECTIONS,can);if(ids.length&&!ids.includes(app))appSet(ids[0])}
function appsNoneUI(){paintMain(`<div class="nt" role="status" data-apps-none>${i18n("Система не объявила ни одного раздела.")}</div>`)}
// Группы домена — по профилям vms.domain.*/1 (запрос владельца 151202Z, п. 5): система не объявила профиль — группы нет.
// «Безопасность»: поля политики входа видны, только если система выполняет getAccessPolicy (страница остаётся: на ней и маска
// приватности домена). «Шаблон экспорта» — профиль vms.domain.export/1 и выгрузки
const SYS_PAGE_NEEDS={keys:["implements:vms.ptz/1"],ptz:["implements:vms.ptz/1","implements:vms.domain.ptz/1"],cloud:["implements:vms.camera/1"],
  maps:["implements:vms.camera/1","implements:vms.domain.maps/1"],alarm:["implements:vms.camera/1","implements:vms.domain.alarms/1"],
  keep:["implements:vms.domain.storage/1"],ntp:["implements:vms.domain.time/1"],export:["op:listExports","implements:vms.domain.export/1"],lic:["op:listLicenses"]};
// Условия показа: implements:<профиль> — есть вид с профилем, view:<срез> — есть вид с x-ui-category.view, op:<операция> —
// система её исполняет. Описаний видов нет (старый бэкенд, /kinds не прочитан) — условия по видам верны
function needsMet(needs){
  return(needs||[]).every(n=>n.startsWith("implements:")?!KINDS.size||profileKinds(n.slice(11)).length>0:
    n.startsWith("view:")?!KINDS.size||kindsViewHas(n.slice(5)):n.startsWith("op:")?can(n.slice(3)):true);
}
function sysPageShown(o){return needsMet(SYS_PAGE_NEEDS[o?.id])}
// Вкладки карточки области системы: вкладка видна, если условия верны. У оркестратора нет камер и серверов VMS, поэтому
// у рабочего пространства только «Папки» и «Общие»
const DOMAIN_TAB_NEEDS={cams:["view:cam"],srvs:["implements:vms.server/1"],lic:["op:listLicenses"],topo:["implements:vms.server/1"]};
function sysOptsApply(){
  const en=uiLang==="en";
  sysOpts.splice(0,sysOpts.length,...sysOptsRU.filter(sysPageShown).map(o=>({...o,n:((en?sysOptsEN:sysOptsRU).find(x=>x.id===o.id)||o).n})));
  if(!sysOpts.some(o=>o.id===sys)&&sysOpts.length)sysSet(sysOpts[0].id);
}
// ── Лицензия на серверы и ожидание связи (прототип 131: F89, F90) ──
// F89: лицензия servers по доменам. Одно чтение GET /licenses/keys: у ключа функция servers, по домену — used (живой счёт
// сервера) и limit; потолок домена — limit, а без него пул ключа (total функции). Места нет, если домен упёрся в лимит или
// весь пул занят (сумма used по доменам функции ≥ total). Нет чтения ключей — по домену GET /licenses?domainId=. total null
// или нет строки — проверки нет. Сервер проверяет сам по флагу шага checkLicense (отказ LICENSE_EXCEEDED).
const srvLic=new Map();
let srvLicP=null,srvLicAgain=false,srvLicT=0;
async function srvLicRead(){
  const next=new Map();
  let keys=null;
  if(can("listLicenseKeys"))keys=await API.get("/licenses/keys").catch(()=>null);
  if(keys){
    (keys.items||[]).forEach(k=>(k.features||[]).filter(f=>f.code==="servers").forEach(f=>{
      const pool=(f.domains||[]).reduce((n,d)=>n+d.used,0);
      (f.domains||[]).forEach(d=>{
        const c=[];
        if(d.limit!=null)c.push({total:d.limit,used:d.used});
        if(f.total!=null)c.push({total:f.total,used:pool});
        if(!c.length){next.set(d.domainId,{total:null,used:d.used});return}
        const b=c.reduce((x,y)=>y.total-y.used<x.total-x.used?y:x);
        next.set(d.domainId,{total:b.total,used:b.used,free:Math.max(0,b.total-b.used)});
      });
    }));
  }else if(can("listLicenses")){
    await Promise.all(domains.map(d=>API.get("/licenses",{domainId:d.id}).then(r=>{
      const row=(r.items||[]).find(x=>x.kind==="servers");
      if(row)next.set(d.id,{total:row.total,used:row.used});
    },()=>{})));
  }else return;
  domains.forEach(d=>{
    const now=next.get(d.id)||null,was=JSON.stringify(srvLic.get(d.id)??null);
    srvLic.set(d.id,now);
    if(JSON.stringify(now)!==was)srvLicPaint(d.id);
  });
}
function srvLicLoad(did,force){
  if(!force&&srvLic.size)return Promise.resolve();
  if(srvLicP){if(force)srvLicAgain=true;return srvLicP}
  return srvLicP=srvLicRead().catch(()=>{}).then(()=>{srvLicP=null;if(srvLicAgain){srvLicAgain=false;return srvLicLoad(null,true)}});
}
// Состав серверов в доменах поменялся (свой приём и исключение, событие сервера): лицензию читать заново, одним чтением
function srvLicSoon(){clearTimeout(srvLicT);srvLicT=setTimeout(()=>srvLicLoad(null,true),300)}
function srvLicPaint(did){
  if(wizd?.mode==="server-add"&&document.getElementById("wiz")?.classList.contains("open")&&srvDid()===did)wd();
  if(app==="hw"&&sel===did&&tab==="gen")gear();
}
// Ждущие связи серверы домена места уже заняли: их приём стоит в очереди
function srvLicFree(did){
  const r=srvLic.get(did);
  if(!r||r.total==null)return null;
  return Math.max(0,(r.free??Math.max(0,r.total-r.used))-lnkRows(did).length);
}
function srvLicReason(did){
  const r=srvLic.get(did);
  if(!r||r.total==null||srvLicFree(did)!==0)return"";
  return r.total===1?i18n("Лицензия разрешает только один сервер. Чтобы добавить сервер, нужна другая лицензия.")
    :bridgeT("В лицензии нет места для нового сервера: {used} из {total}. Сначала добавить сервер в лицензию.",{used:Math.min(r.total,r.used+lnkRows(did).length),total:r.total});
}
// Коробка камеры (class camera) места в лицензии не занимает: в счёт выбранного она не входит
function srvLicN(list){return list.filter(x=>x&&(x.cls??servers.find(y=>y.id===x.serverId)?.cls)!=="camera").length}
function srvLicOver(did,n){
  const f=srvLicFree(did);
  return f!==null&&f>0&&n>f?bridgeT("В лицензии осталось мест: {n}. Отметить не больше {n}.",{n:f}):"";
}
// Причина отказа для серверов list (узлы или строки), которые идут в домен did; пусто — можно
function srvLicWhy(did,list){return srvLicReason(did)||(list?srvLicOver(did,srvLicN(list)):"")}
// Вход «Добавить серверы…» в меню: места нет — пункт неактивен, причина в подсказке
function srvAddItem(did,action){
  const why=srvLicReason(did);
  return tctxItem(i18n("Добавить серверы…"),action,tctxPlusIcon(),!!why,"",why);
}
function srvLicOpen(){
  const did=srvDid();
  wzSave("srv");closeWizard();wzDock();licGoAll(did);
}
// F90: серверы, которые ждут связи. uid → {opId, uid, domainId, since}. Источник — операции GET /operations: шаг в wait с
// waitsFor "link" (читается при открытии, дальше — события operation.progress и operation.finished). Ждущий сервер занят.
const lnkWait=new Map();
let lnkBusy=false,lnkAt=0;
function lnkHas(uid){return lnkWait.has(uid)}
function lnkRows(did){return[...lnkWait.values()].filter(w=>w.domainId===did).sort((a,b)=>String(a.since).localeCompare(String(b.since)))}
// Ждёт с сегодняшнего дня — время; раньше — дата и время (день по часовому поясу системы)
function lnkSince(iso){
  const day=t=>new Intl.DateTimeFormat("en-CA",{timeZone:sysTz}).format(t),t=new Date(iso);
  return day(t)===day(new Date())?clockText(iso):`${new Intl.DateTimeFormat(uiLang==="ru"?"ru-RU":"en-GB",{timeZone:sysTz,day:"2-digit",month:"2-digit"}).format(t)} ${clockText(iso)}`;
}
function lnkName(uid){const s=servers.find(x=>x.id===uid);return s?locName(s):uid}
function lnkPaint(){
  if(wizd?.mode==="server-add"&&document.getElementById("wiz")?.classList.contains("open")){wd();return}
  document.querySelectorAll("[data-lnk-host]").forEach(el=>{el.innerHTML=lnkBlockHtml(el.dataset.lnkHost)});
}
function lnkBlockHtml(did){
  const rows=lnkRows(did);if(!rows.length)return"";
  return`<div class="lnk-blk" role="region" aria-label="${escHtml(bridgeT("Ждут связи ({N})",{N:rows.length}))}"><div class="lnk-h"><b>${escHtml(bridgeT("Ждут связи ({N})",{N:rows.length}))}</b><span class="sub">${i18n("Сервер войдёт в домен, когда появится связь с ним.")}</span></div>
    ${rows.map(w=>{const s=servers.find(x=>x.id===w.uid)||{},ad=s.ip?`${s.ip}:${srvPortOf(s)}`:"";
      return`<div class="lnk-row" data-lnk-uid="${escHtml(w.uid)}">${lu("clock")}<span class="lnk-nm">${escHtml(lnkName(w.uid))}</span><span class="lnk-ad">${escHtml(ad)}</span><span class="sub lnk-since">${escHtml(bridgeT("ждёт с {время}",{время:lnkSince(w.since)}))}</span>
      <button type="button" class="btn s" ${w.busy?`data-loading aria-busy="true" aria-disabled="true"`:""} ${onEv("click",["lnkCancel",w.opId,w.uid])}>${i18n("Отменить")}</button></div>`}).join("")}</div>`;
}
function lnkHost(did){lnkEnsure();return`<div data-lnk-host="${escHtml(did)}">${lnkBlockHtml(did)}</div>`}
// Не чаще раза в полминуты: карточка перерисовывается часто, а поток событий мог потеряться
function lnkEnsure(){if(!lnkBusy&&Date.now()-lnkAt>3e4)lnkLoad()}
function lnkAdopt(w){
  lnkWait.set(w.uid,w);
  opRunning.set(w.opId,new Set([...lnkWait.values()].filter(x=>x.opId===w.opId).map(x=>x.uid)));
  opWait.set(w.opId,()=>lnkFinish(w.opId));
  opBusyPaint();lnkPaint();
}
// Операции, которые ждут связи: страницами по курсору; чего в них больше нет — закончилось без нас, итог читается отдельно
function lnkLoad(){
  if(!can("listOperations"))return Promise.resolve();
  lnkBusy=true;
  return(async()=>{
    const seen=new Map();let cursor;
    do{
      const r=await API.get("/operations",{limit:LIM.pageMax,...(cursor?{cursor}:{})});
      (r.items||[]).filter(o=>o.state!=="done").forEach(o=>(o.items||[]).forEach(it=>{
        const d=SERVER_DOMAIN[it.targetId];
        if(it.state==="wait"&&it.waitsFor==="link"&&d)seen.set(it.targetId,{opId:o.id,uid:it.targetId,domainId:d,since:o.createdAt});
      }));
      cursor=r.nextCursor;
    }while(cursor);
    [...lnkWait.values()].filter(w=>!seen.has(w.uid)).forEach(w=>lnkFinish(w.opId));
    seen.forEach(w=>{if(!lnkWait.has(w.uid))lnkAdopt(w)});
  })().catch(()=>{}).finally(()=>{lnkBusy=false;lnkAt=Date.now()});
}
function lnkOnEvent(m){
  if(m.type==="operation.progress"){
    const it=m.payload?.item,w=it&&lnkWait.get(it.targetId);
    if(it&&it.state==="wait"&&it.waitsFor==="link"&&!w&&SERVER_DOMAIN[it.targetId])lnkLoad();
    else if(w&&w.opId===m.entityId&&it.state!=="wait"&&it.state!=="run")lnkResolve(w,it);
  }
}
// Итог шага: вошёл в домен — сервер встаёт в дерево; отменили мы — тост (один раз), другой — молча; отказ — причина
async function lnkResolve(w,it){
  if(lnkWait.get(w.uid)!==w||it?.state==="wait"||it?.state==="run")return;
  lnkWait.delete(w.uid);
  const rest=[...lnkWait.values()].filter(x=>x.opId===w.opId);
  if(rest.length)opRunning.set(w.opId,new Set(rest.map(x=>x.uid)));else{opRunning.delete(w.opId);opWait.delete(w.opId)}
  opBusyPaint();lnkPaint();
  const name=lnkName(w.uid),dn=locName(domainById(w.domainId)||{});
  if(it?.state==="ok"){
    try{const[u]=await unitsByIds([w.uid]);if(u){hwVer.set(u.uid,u.version);placeInDomain(unitRec(u))}}catch(e){hwReloadSoon()}
    srvLicLoad(w.domainId,true);
    toast(bridgeT("Сервер «{имя}» вошёл в домен «{домен}»",{имя:name,домен:dn}));
  }else if(it?.state==="fail")toast(`${name}: ${problemText(it.code,servers.find(x=>x.id===w.uid))}`);
  else if(it?.state==="cancel"&&w.byMe)toast(bridgeT("Консоль отменила добавление сервера «{имя}»",{имя:name}));
}
async function lnkFinish(opId){
  const mine=[...lnkWait.values()].filter(w=>w.opId===opId);
  if(!mine.length){opRunning.delete(opId);opWait.delete(opId);return}
  let op=null;try{op=await API.get(`/operations/${opId}`)}catch(e){}
  for(const w of mine)await lnkResolve(w,op?.items?.find(x=>x.targetId===w.uid));
}
function lnkCancel(opId,uid){
  const w=lnkWait.get(uid);if(!w||w.busy)return;
  const mine=[...lnkWait.values()].filter(x=>x.opId===opId);
  mine.forEach(x=>{x.byMe=true});w.busy=true;lnkPaint();
  // Отмена ответила или отказала — итог каждого шага читается с сервера: вошёл, отменён или отказ
  API.post(`/operations/${opId}/cancel`).then(()=>lnkFinish(opId)).catch(e=>{
    mine.forEach(x=>{x.byMe=false});w.busy=false;lnkPaint();
    if(e?.status===409)lnkFinish(opId).then(()=>{if(lnkWait.get(uid)===w)toast(problemText(e))});else toast(problemText(e));
  });
}
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({archById,folderById,folderParent,lnkCancel,serverCameras,srvLicOpen,volById,volSizeLive});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,APPS_LIST,appSet,domainFilter,i18n,ic,kindsViewHas,locName,lu,onEv,onReg,sel,sys,sysOpts,sysOptsEN,
  sysOptsRU,sysSet,tab,uiLang} from "./boot.js";
import {API,can,canWrite,domains,handCam,handOf,hwVer,IDX_GUARD,inFolders,KINDS,LIM,profileKinds,REF_LAST,
  SERVER_DISKS,servers,TB,textOf,typeIn,unitRec,unitsByIds} from "./data-kinds.js";
import {hwAddRow,hwEnsure,hwReloadSoon,kindFieldOff,problemText,profHideSet,treeHidQ,treeKeepIds,
  unitFieldAbsentOff} from "./schema-forms.js";
import {secAppId,secOf,secPageOk,secRail} from "./section-pages.js";
import {bridgeT} from "./subsystem-pages.js";
import {cam,domainOf,find,findMemo,fireAdd,hwIdxGet,idxGuard,ipsrvOwnerNode,path,placeInDomain,serverById,srv,
  unallocDomainOf,walk,walkAll} from "./automation-server.js";
import {cardBase,domainById} from "./drafts.js";
import {escHtml,qval,setD,toast} from "./nav-toasts.js";
import {fs,paintMain,renderTreeSoon} from "./tree.js";
import {tctxItem,tctxPlusIcon} from "./tree-menu.js";
import {learnShown} from "./learn.js";
import {gear} from "./card-tabs.js";
import {plural} from "./pager.js";
import {camDetectors} from "./folders.js";
import {wzDock,wzSave} from "./detector-wizard.js";
import {licGoAll,srvPortOf} from "./server-props.js";
import {actionKind,condKind,condLabel,ctlBranches,refBroken,refIsGroup,refNode,refNodes,RULE_DEVTYPES,ruleAncestors,
  ruleDaysText,ruleMuteAt,ruleMuteTill,triggerKind} from "./rules.js";
import {schActive,umCurrent,umHits,umSchedAt} from "./schedules-modes.js";
import {ACC_MESet,accLastSet,accSetSnapshot,accSkeleton,ME_SERVERSet} from "./access-roles.js";
import {sysUI} from "./system-pages.js";
import {closeWizard,LOG_ROWS,logRow,wizd} from "./journal.js";
import {recModesOf} from "./found-filter.js";
import {an,camReplicaSync,protoRecText,volRec} from "./storage.js";
import {wd} from "./add-wizard.js";
import {srvDid} from "./server-add.js";
import {opBusyPaint,opRunning} from "./shell.js";
import {promptClock} from "./assistant.js";
import {opKey,opWait} from "./queue.js";
export {ACC_EMPTY,accDenied,accDeniedSet,accDown,accDownSet,accPolicy,accPolicyLoad,accPolicyQueue,accPolicySet,
  accPolicyVer,accRetrying,accRetryingSet,anMode,APP_SECTION,appEnsureShown,appLabel,appLoad,appOn,appSectionOf,
  appsFor,appsNoneUI,appsShown,appVisible,arch,ARCH_ADDR_DESC,ARCH_AUTO_HINT,ARCH_DESC,ARCH_KIND_NONE,ARCH_LABEL,
  ARCH_MODE_RU,ARCH_TAG,archAddr,archById,archCameras,archCamIds,archCamsLoad,archDiskLabel,archDomain,archDomainId,
  archIcon,archIconKey,archIsNetwork,archKind,archKindDesc,archKindLabel,archKindName,archKindTag,archMainOk,
  archModeOpts,archNoCams,archOwner,archRowOk,archServer,archSize,archSizeTb,archSpec,archUsed,archVols,archVolsOn,
  bindArchServer,camAddArch,camArchs,camDropArch,camSrvId,camWritesTo,CAPS_SECTIONS,CAPS_SECTIONSSet,clockText,
  CLOUD_PROVIDERS,cloudLabel,detectorsOnServer,detServerId,DEVICE_DOMAIN,deviceDomain,devicePool,diskFreeTb,diskUse,
  DOMAIN_TAB_NEEDS,domainArchives,domainFolders,flatFolders,fmtTb,folderAddDevice,folderById,folderDeviceNodes,
  folderDomain,folderFullName,folderParent,folderPath,folderPathName,folders,foldersOfDevice,gbOf,gpuCameras,gpuId,
  gpuNode,isRecording,journalLoad,kindOf,licenses,licErr,licErrSet,licLoad,licLoaded,licLoadedSet,licReady,
  licReadySet,lnkAdopt,lnkAt,lnkBlockHtml,lnkBusy,lnkCancel,lnkEnsure,lnkFinish,lnkHas,lnkHost,lnkLoad,lnkName,
  lnkOnEvent,lnkPaint,lnkResolve,lnkRows,lnkSince,lnkWait,LOG_KIND_RU,logLoaded,matchesDomain,needsMet,nodeDomainId,
  nofolderId,nofolderNode,pinCamServer,refArchKinds,refArchKindsSet,ruleActs,ruleChecksAbove,ruleChecksFor,
  ruleCondCheck,ruleDevDown,ruleEventDevices,ruleFireRun,ruleFires,ruleFireSeq,ruleFireSeqSet,ruleItems,ruleListAt,
  ruleOffNow,ruleParsePath,ruleRealFires,ruleRefCovers,ruleRefItems,rules,ruleStepDevices,ruleThenAt,ruleThenList,
  ruleTimeIn,ruleTplCat,ruleTplCheckVars,ruleTplFill,ruleTplNames,ruleTplUnknown,ruleVarsOf,scopedDomains,
  SERVER_DOMAIN,SERVER_GPU,serverArchives,serverCameras,serverDisks,serverGpu,serverPinned,serverPinnedSet,
  setDevServer,sizeTb,srvAddItem,srvLic,srvLicAgain,srvLicFree,srvLicLoad,srvLicN,srvLicOpen,srvLicOver,srvLicP,
  srvLicPaint,srvLicRead,srvLicReason,srvLicSoon,srvLicT,srvLicWhy,SYS_PAGE_NEEDS,sysOptsApply,sysPageShown,sysTz,
  sysTzSet,TPL_VARS,treeFolderNodes,treeFoldersOf,treeHidQIn,unfolderedDevices,unrecordedCameras,VOL_BIG_TB,
  VOL_STATES,volById,volDesc,volLabel,volLabelOf,volNum,volSizeLive,volSizeMsg,volSizeProblem,volSizeStr,volStateText,
  volUnit,walkFolders};
