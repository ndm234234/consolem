// ── Карточка детектора (vms.detector/1, vms.subdetector/1) ──
// Ручной экран «det»: тело карточки — окно детектора (каркас, разделитель, фокус, инструменты), панель зон и
// поддетекторов, файл нейросети, мета-детектор, списки и внешнее распознавание в окне, «Все параметры», мышь и клавиши
// окна, возврат к камере. Состояние окна (dw), его план, блоки, общие с мастером, модель поддетекторов, срез «Детекторы»
// и мастер — в ядре. Из ядра карточка берёт только имена tools/cards_api.json (долг — tools/cards.allow.json); ядро
// обращается к ней только через cardRegister в конце файла. Без этого файла детектор показывает форма по схеме.
// ── Карточка детектора: Поддетекторы, как в Axxon One: детектор находит объекты, поддетектор решает, когда сработать ──
// Виды для меню «Создать поддетектор» — правило ядра (dwSubKindsOf): то же правило даёт поиск в списке детекторов камеры
function dwSubKinds(k,id){return dwSubKindsOf(detNodeOf(id),k)}
// ── Карточка детектора: Карточка ──
onListen(import.meta.url,window,"resize",()=>dwRwAria());
// Тело карточки детектора в formBase (ключ base регистрации): окно детектора его камеры
function detFormBase(n){return detWindowHtml(find(n.id)?.p,n)}
function detWindowHtml(cam,d){
  const k=dwKindOf(d),c=dwC(d);
  if(dw.id!==d.id+k){dw.id=d.id+k;dw.freeze=false;dw.sel=null;dw.tool=null;dw.subSel=null;dw.subNew=false;dw.pt=null;dw.poly=null}
  setTimeout(dwStart,0);setTimeout(dwLand,0);setTimeout(dwHoverBind,0);setTimeout(dwRwAria,0);setTimeout(()=>dwSubsEnsure(d.id),0);
  // Пока идёт операция плана, окно только для чтения: черновик не меняется и не расходится с тем, что ушло на сервер
  const ro=dw.sent[d.id]?" inert":"";
  return detBackHtml(cam)+`<div class="dw${ro?" dw-ro":""}" data-dw="${escHtml(d.id)}">
    ${dwStubHtml(d,k)}
    <div class="dw-grid" style="${dwRwCss()}">
      <div class="dw-left">
        ${dwFocusHtml(d,k,c)}<div class="dw-tools"${ro}>${dwToolsHtml(d,k)}<span class="dw-lay">${dwLayHtml(k,d)}${dwNoPrev(k,d)?"":dwFreezeHtml()}</span></div>
        <div class="dw-stage${dw.tool?" draw":""}${dw.lay.geo||dw.tool?"":" geo-off"}${dw.freeze?" frz":""}"${ro} ${onEv("mousedown",["dwDown",onEv.el,onEv.event])} ${onEv("contextmenu",["dwCtx",onEv.el,onEv.event])}>
          ${dwSceneSvg()}
          <span class="dw-tag" data-dw-tag>${dwTagHtml()}</span><span class="dw-now" data-dw-now></span>
          <svg class="dw-ov" viewBox="0 0 ${DW_X} ${DW_Y}" preserveAspectRatio="none">
            <defs><pattern id="dwHatch" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="1.2" height="3" fill="rgba(255,120,120,.55)"/></pattern></defs>
            <g data-dw-obj></g><g data-dw-geo>${dwGeoSvg(d)}</g></svg>
        </div>
        <p class="sub dw-hint" data-dw-hint>${i18n(dwHintText(k,d))}</p>
        <div class="dw-play" data-dw-bar>${dwBarHtml()}</div>
        <div class="dw-prev" data-dw-prev>${dwPrevHtml(d)}</div>
      </div>
      <div class="dw-grip" role="separator" aria-orientation="vertical" aria-controls="dwRight" tabindex="0" aria-valuemin="15" aria-valuemax="80" aria-label="${i18n("Ширина настроек")}" data-tip="${i18n("Ширина настроек: тянуть край мышью или нажать стрелки. Двойной щелчок возвращает ширину по умолчанию.")}" ${onEv("pointerdown",["dwGripDown",onEv.el,onEv.event])} ${onEv("keydown",["dwGripKey",onEv.el,onEv.event])} ${onEv("dblclick",["dwGripReset",onEv.el])}></div>
      <div class="dw-right" id="dwRight"${ro}>${dwPanelHtml(cam,d,k,c)}</div>
    </div>
  </div>`;
}
// Ширина столбца настроек: доля ширины карточки; своя у каждого зрителя (localStorage), по умолчанию 44 %
const DW_RW_KEY="consolem-dw-rw";
function dwRwCss(){
  if(dw.rw===undefined){dw.rw=null;try{const v=parseFloat(localStorage.getItem(DW_RW_KEY));if(v>=.15&&v<=.8)dw.rw=v}catch(e){}}
  return dw.rw?`--dw-rw:clamp(320px,${(dw.rw*100).toFixed(1)}%,calc(100% - 400px))`:"";
}
function dwRwNow(g){const grid=g.closest(".dw-grid"),r=g.nextElementSibling;return r.getBoundingClientRect().width/Math.max(1,grid.getBoundingClientRect().width)}
function dwRwAria(g){
  g=g||document.querySelector("#main .dw-grip");if(!g||!g.isConnected||!g.offsetParent)return;
  const r=g.nextElementSibling.getBoundingClientRect().width;
  g.setAttribute("aria-valuenow",String(Math.round(dwRwNow(g)*100)));g.setAttribute("aria-valuetext",`${Math.round(r)} px`);
}
function dwRwSet(g,frac,save){
  dw.rw=frac==null?null:Math.min(.8,Math.max(.15,frac));
  // Меняем только ширину: остальной inline-стиль сетки не трогаем
  const st=g.closest(".dw-grid").style,v=dwRwCss();
  if(v)st.setProperty("--dw-rw",v.slice(v.indexOf(":")+1));else st.removeProperty("--dw-rw");
  dwRwAria(g);
  if(save)try{dw.rw==null?localStorage.removeItem(DW_RW_KEY):localStorage.setItem(DW_RW_KEY,String(dw.rw))}catch(e){}
}
function dwGripDown(g,e){
  if(e.button!==0)return;e.preventDefault();g.focus();
  try{g.setPointerCapture(e.pointerId)}catch(x){}
  g.classList.add("on");document.body.classList.add("dw-resizing");
  // Смещение от точки захвата до левого края столбца: столбец не прыгает в начале перетаскивания
  const off=g.nextElementSibling.getBoundingClientRect().left-e.clientX;let moved=false;
  const mv=ev=>{if(!g.isConnected)return up();moved=true;const r=g.closest(".dw-grid").getBoundingClientRect();dwRwSet(g,(r.right-ev.clientX-off)/r.width,false)};
  const up=()=>{
    g.classList.remove("on");document.body.classList.remove("dw-resizing");
    ["pointermove","pointerup","pointercancel","lostpointercapture"].forEach((t,i)=>g.removeEventListener(t,i?up:mv));
    if(moved&&g.isConnected&&dw.rw!=null)dwRwSet(g,dwRwNow(g),true);
  };
  g.addEventListener("pointermove",mv);["pointerup","pointercancel","lostpointercapture"].forEach(t=>g.addEventListener(t,up));
}
function dwGripKey(g,e){
  const f={ArrowLeft:dwRwNow(g)+.02,ArrowRight:dwRwNow(g)-.02,Home:.15,End:.8}[e.key];if(f===undefined)return;
  e.preventDefault();e.stopPropagation();
  dwRwSet(g,f,true);
}
function dwGripReset(g){dwRwSet(g,null,true)}
// Плашки «Заглушка превью» и выбора времени превью (×1, ×10, ×60) нет — окно показывает живое видео,
// как будет с сервером. Время превью идёт ×1 (dw.tsp)
function dwStubHtml(d,k){return""}
// Чипы над кадром: чьи зоны на кадре яркие. Щелчок открывает объект в панели; щелчок в панели переключает чип
function dwFocusHtml(d,k,c){
  if(!dwHasSubs(d)||!c.subs.length)return"";
  const fo=dwFocusKey(d,c);
  const chip=(on,col,name,ev,off,tip)=>`<button type="button" role="radio" class="dw-fc${on?" on":""}${off?" off":""}" aria-checked="${on}" tabindex="${on||fo==="subs"&&ev[2]===c.subs[0]?.id?0:-1}" data-fo="${escHtml(ev[2]||"det")}" data-tip="${escHtml(tip)}" ${onEv("click",ev)} ${onEv("keydown",["dwFocusNav",d.id,onEv.event])} ${onEv("mouseenter",["dwFocusHov",ev[2]||"det"])} ${onEv("mouseleave",["dwFocusHov",""])}>${on?lu("check",12):`<i class="dw-tdot" style="background:${col}"></i>`}<span>${escHtml(name)}</span>${off?`<span class="sub">${i18n("выкл")}</span>`:""}</button>`;
  return`<div class="dw-focus" role="radiogroup" aria-label="${i18n("Чьи зоны на кадре")}"><span class="sub dw-tools-l">${i18n("Зоны на кадре")}:</span>`
    +chip(fo==="det","var(--dw-in)",detTitle(d),["dwFocus",d.id,""],false,i18n("Детектор: зона и исключения"))
    +c.subs.map((s,i)=>chip(fo===s.id,DW_SUBC[i%DW_SUBC.length],s.name,["dwFocus",d.id,s.id],!s.on,`${i18n("Поддетектор")} · ${i18n(DW_SUBN[s.kind]||s.kind)}`)).join("")+`</div>`;
}
// Клавиатура чипов — как у радиогруппы (WAI-ARIA APG): стрелки двигают фокус и выбирают объект
function dwFocusNav(id,e){
  const st={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key];if(!st&&e.key!=="Home"&&e.key!=="End")return;
  e.preventDefault();const bs=[...(dwRoot()?.querySelectorAll(".dw-fc")||[])],i=bs.indexOf(e.target.closest(".dw-fc"));if(i<0)return;
  const n=e.key==="Home"?0:e.key==="End"?bs.length-1:(i+st+bs.length)%bs.length,k=bs[n].dataset.fo;
  dwFocus(id,k==="det"?"":k);dwRoot()?.querySelector(`.dw-fc[data-fo="${CSS.escape(k)}"]`)?.focus();
}
function dwFocus(id,sid){
  if(dwRoRefuse(id))return;
  dw.sel=null;dw.pt=null;dw.tool=null;dw.poly=null;dw.foHov=null;
  if(!sid)dwPtabSet("det");
  else{dw.ptab="sub";dw.subSel=sid;dw.subNew=false;dw.subAdv=false;dwSubToolDrop();gear();renderTree();const r=document.getElementById("dwRight");if(r)r.scrollTop=0}
  // Панель плавно показывает выбранный объект; при prefers-reduced-motion — без движения
  const r=document.getElementById("dwRight");if(r){r.classList.remove("dw-swap");void r.offsetWidth;r.classList.add("dw-swap")}
}
// Над кадром нет инструментов, слоёв и стоп-кадра: мета-детектор и семейства other без зон (с режимом зон — есть)
function dwNoPrev(k,d){return k==="meta"||k==="other"&&!dwZm(d)}
function dwToolsHtml(d,k){
  // Рисовать начинают только из панели: кнопка стоит у списка, куда идёт новая зона. Над кадром — что рисуем и «Отменить»
  if(dwNoPrev(k,d))return"";
  const t=dw.poly?.type==="cal"?"cal":dw.tool;if(!t)return"";
  const sub=t==="subx"||t==="subi"?dwSubOf(d.id,dw.toolSub):null;
  const what=k==="visitors"&&(t==="in"||t==="s2")?i18n(t==="in"?"область 1":"область 2"):t==="in"&&dwZm(d)&&(dwZm(d).one||dwZm(d).rect)?i18n("область детектора"):t==="in"?i18n("зона детектора"):t==="ex"?i18n("исключение детектора"):t==="line"?i18n("линия A–B"):t==="cal"?i18n("область калибровки скорости")
    :t==="subx"?`${i18n("исключение поддетектора")} «${escHtml(sub?.name||"")}»`:t==="subi"?`${i18n("область поддетектора")} «${escHtml(sub?.name||"")}»`:"";
  if(!what)return"";
  const c=t==="s2"?"s2":t==="in"?"in":t==="line"?"ln":t==="cal"?"cal":t==="subi"?"in":"ex";
  return`<span class="dw-drawing" data-dw-drawing="${t}"><i class="dw-sw" style="background:var(--dw-${c})"></i><span>${i18n("Рисуем")}: ${what}</span></span><button type="button" class="btn s" data-dw-draw-off ${onEv("click",["dwDrawOff"])}>${i18n("Отменить")}</button>`;
}
function dwDrawOff(){dw.poly=null;dw.tool=null;gear()}
// Стоп-кадр (CX3): время превью стоит, кадр не меняется, пока рисуют зону
function dwFreezeHtml(){return`<button type="button" class="btn s dw-frz${dw.freeze?" on":""}" aria-pressed="${dw.freeze}" data-tip="${i18n(dw.freeze?"Продолжить видео":"Остановить кадр, чтобы удобно рисовать зону")}" ${onEv("click",["dwFreeze"])}>${lu(dw.freeze?"play":"pause",14)}${i18n(dw.freeze?"Продолжить":"Стоп-кадр")}</button>`}
function dwFreeze(){dw.freeze=!dw.freeze;gear()}
function dwLayHtml(k,d){
  if(dwNoPrev(k,d))return"";
  const b=(key,l,t)=>`<button type="button" class="btn s${dw.lay[key]?" on":""}" aria-pressed="${dw.lay[key]}" data-tip="${i18n(t)}" ${onEv("click",["dwLay",key])}>${i18n(l)}</button>`;
  return`<span class="sub dw-tools-l">${i18n("Показать")}:</span>`+b("geo","Зоны","Показать зоны и линии на кадре. Скрыть, чтобы видеть сцену под ними.")+b("obj","Трекинг","Показать рамки объектов, которые нашёл детектор.")+b("trk","Треки","Показать траектории объектов за последние секунды.");
}
function dwHintText(k,d){
  const zm=k==="other"?dwZm(d||dwD()):null;
  if(zm&&!dw.poly){
    // Режим зон других видов: прямоугольник тянут мышью, многоугольник ставят щелчками
    const rectNow=zm.rect==="only"||zm.rect==="pick"&&dw.zsh==="rect";
    if(dw.tool==="in"&&rectNow)return zm.one?"Протянуть мышью по кадру, чтобы нарисовать прямоугольник. Новая область заменит прежнюю.":"Протянуть мышью по кадру, чтобы нарисовать прямоугольник.";
    if(dw.tool==="in"&&zm.rect==="pick")return"Щёлкать по кадру точку за точкой, чтобы нарисовать многоугольник. Чтобы замкнуть его, щёлкнуть первую точку.";
    if(dw.tool==="in"&&zm.one)return"Протянуть мышью по кадру, чтобы нарисовать прямоугольник. Чтобы нарисовать многоугольник, щёлкать по кадру точку за точкой. Новая область заменит прежнюю.";
    if(!dw.tool&&dw.sel&&dwC(d||dwD()).areas.some(a=>a.id===dw.sel&&a.rect))return"Чтобы изменить прямоугольник, тянуть его угол или сам прямоугольник мышью. Прямоугольник остаётся прямоугольником.";
  }
  if(dw.poly?.type==="cal")return"Щёлкнуть по кадру четыре угла участка дороги по порядку. Потом углы и всю область можно перетащить. Правый щелчок убирает последнюю точку, Esc отменяет.";
  if(dw.poly&&dw.poly.type!=="line")return"Чтобы добавить точку, щёлкнуть по кадру. Чтобы замкнуть зону, щёлкнуть первую точку, дважды щёлкнуть или нажать Enter. Правый щелчок убирает последнюю точку, Esc отменяет зону.";
  if(dw.tool==="s2"||dw.tool==="in"&&k==="visitors")return"Протянуть мышью по кадру, чтобы нарисовать прямоугольник. Чтобы нарисовать многоугольник, щёлкать по кадру точку за точкой. Новая область заменит прежнюю.";
  if(!dw.tool&&k==="visitors")return"Чтобы поменять области местами, щёлкнуть внутри области. Чтобы изменить область, тянуть её или её точки мышью. Чтобы добавить точку, щёлкнуть сторону правой кнопкой.";
  if(dw.tool==="in")return"Протянуть мышью по кадру, чтобы нарисовать прямоугольник. Чтобы нарисовать многоугольник, щёлкать по кадру точку за точкой. Детектор будет искать объекты внутри зоны.";
  if(dw.tool==="subi")return"Протянуть мышью по кадру, чтобы нарисовать прямоугольник области поддетектора. Чтобы нарисовать многоугольник, щёлкать по кадру. Чтобы замкнуть его, щёлкнуть по первой точке.";
  if(dw.tool==="subx")return"Протянуть мышью по кадру, чтобы нарисовать прямоугольник исключения поддетектора. Чтобы нарисовать многоугольник, щёлкать по кадру. Чтобы замкнуть его, щёлкнуть по первой точке.";
  if(dw.tool==="ex")return"Протянуть мышью по кадру, чтобы нарисовать прямоугольник. Чтобы нарисовать многоугольник, щёлкать по кадру точку за точкой. Детектор не будет замечать объекты в этой зоне.";
  const shp=!dw.tool&&/^(rod|hs|pc|wl)(:|$)/.exec(dw.sel||"")?.[1];
  if(shp==="rod")return"Тянуть нижний конец рейки на землю, а верхний — на верх объекта известной высоты. Чтобы сдвинуть рейку целиком, тянуть её середину. Высоту ввести справа.";
  if(shp==="hs")return"Тянуть угол рамки, чтобы рамка совпала с человеком в кадре. Чтобы сдвинуть рамку, тянуть её внутри.";
  if(shp==="pc")return"Тянуть углы области, чтобы задать, где детектор считает людей. Тянуть концы лучей, чтобы задать сектор «Вход».";
  if(shp==="wl")return"Тянуть углы шкалы, чтобы шкала совпала с мерной рейкой в кадре. Линию тянуть за конец или за середину, или ввести её отметку справа.";
  if(!dw.tool&&(dw.sel||dw.subSel)&&(k!=="other"||zm))return"Чтобы добавить точку, тянуть «+» на стороне зоны или щёлкнуть сторону правой кнопкой. Чтобы удалить точку, щёлкнуть её правой кнопкой или выбрать её и нажать Delete.";
  if(dw.poly?.type==="line")return"Чтобы добавить точку линии, щёлкнуть по кадру. Чтобы закончить линию, дважды щёлкнуть или нажать Enter. Правый щелчок убирает последнюю точку, Esc отменяет линию.";
  if(dw.tool==="line")return"Протянуть мышью от точки A к точке B. Чтобы нарисовать ломаную линию, щёлкать по кадру точку за точкой.";
  if(zm)return"Чтобы изменить зону, тянуть её или её точки мышью. Чтобы нарисовать зону, нажать кнопку в панели справа.";
  if(k==="other")return"Для этого вида превью нет.";
  if(k==="meta")return"Мета-детектор смотрит на весь кадр. Детектор сравнивает кадр с текстовыми запросами справа.";
  return"Перетащить точку или сдвинуть порог. Кадр сразу покажет рамками, какие объекты детектор находит с новыми настройками.";
}
// ── Карточка детектора: Файл нейросети (ЗАГЛУШКА до ответа на запрос api/requests/2026-11-16-142354Z-mockup-neural-model-file-request.md: в контракте 0.13.0 полей нет, данные живут в памяти страницы) ──
// Нейросетевой трекер: стандартная нейросеть (сервер подбирает её по процессору) или свой файл *.ann на сервере детектора.
// Трекер объектов: нейрофильтр — свой файл обязателен, стандартного файла у нейрофильтра нет (как в Axxon One).
// Выбор файла: список файлов, которые сервер нашёл в папке моделей, и путь вручную с проверкой на сервере.
const NN_DIR="/opt/AxxonSoft/DetectorPack/NeuroSDK";
const nnStdFile=(k,p)=>`${(NN_STDK.find(x=>x[0]===k)||NN_STDK[0])[3]}_${p}.ann`;
function nnSrv(d){try{return serverNameOf(d)||"—"}catch(e){return"—"}}
function nnSet(id,key,v){
  const c=nnD(id),ks=key.split(".");let o=c;ks.slice(0,-1).forEach(x=>o=o[x]);o[ks[ks.length-1]]=v;
  gear();
}
function nnProc(id,p){nnSet(id,"proc",p)}
// Выбор из списка. Значение: std — стандартная, @path — указать путь, иначе имя файла в папке моделей
function nnPickA(id,slot,v){
  const c=nnD(id),x=c[slot];
  if(v==="std"){x.src="std";x.file=""}
  else if(v==="@path"){x.src="path";x.file=(x.path||"").trim()}
  else if(!v){x.src="file";x.file=""}
  else{x.src="file";x.file=`${NN_DIR}/${v}`}
  delete nn.chk[id];gear();
}
// Файл из окна выбора на сервере: путь вручную, как если бы человек ввёл его сам
function nnCurFile(id,slot){return nnD(id)[slot].file||""}
function nnBrowsed(id,slot,file){nnPickA(id,slot,"@path");nnPath(id,slot,file);gear()}
function nnScan(id){nn.scan[id]=Date.now();toast("Сервер обновил список файлов в папке моделей. Заглушка: список не изменился.");gear()}
// Путь вручную: поле пути и «Проверить файл». Проверка — заглушка: файл есть, если он в NN_FILES
function nnPath(id,slot,v){
  const x=nnD(id)[slot];x.path=v;x.file=v.trim();delete nn.chk[id];
  // Без перерисовки: фокус остаётся в поле. Старый итог проверки и карточка файла больше не верны
  document.querySelectorAll("[data-nn-sec] .nn-card,[data-nn-sec] .nn-err").forEach(e=>e.remove());
  const st=document.querySelector("[data-dw-st]"),n=detNodeOf(id);if(st&&n)st.innerHTML=dwStateHtml(n);
}
function nnCheck(id,slot,d){
  const x=nnD(id)[slot],p=x.file,sid=detSrvOf(detNodeOf(id));
  const done=r=>{r.file=p;nn.chk[id]=r;gear()};
  const fmt=i18n("Файл должен быть в формате *.ann. Выбрать файл *.ann.");
  const none=`${i18n("Сервер")} «${nnSrv(detNodeOf(id))}» ${i18n("не нашёл файл. Проверить путь. Файл должен лежать на сервере детектора, а не на этом компьютере.")}`;
  if(!p)return done({bad:i18n("Ввести путь к файлу на сервере.")});
  if(!/\.ann$/i.test(p))return done({bad:fmt});
  // Файлы из списка NN_FILES (папка моделей страницы) известны сразу; остальные — в том числе выбранные в окне на сервере — проверяет сервер
  // командой neural.checkModel вида server; без неё — только по списку
  if(nnFile(nnBase(p)))return done({ok:true});
  if(sid&&can("runUnitAction")&&(KINDS.get("server")?.actions||[]).some(a=>a.id==="neural.checkModel")){
    unitAction(sid,"neural.checkModel",{path:p}).then(m=>done({ok:true,model:m})).catch(e=>{
      const rs=e?.problem?.params?.reason;
      done({bad:rs==="notFound"?none:rs==="badFormat"?fmt:problemText(e,detNodeOf(id))});
    });
    return;
  }
  done(nnFile(nnBase(p))?{ok:true}:{bad:none});
}
// Карточка выбранного файла: что распознаёт, на каком процессоре работает, размер входа, размер файла и дата
function nnCardHtml(d,slot,c){
  const x=c[slot];
  if(slot==="net"&&x.src==="std"){const k=NN_STDK.find(y=>y[0]===x.std)||NN_STDK[0];
    return`<div class="nn-card"><div class="nn-card-h">${lu("server",14)}<b>${i18n("Стандартная нейросеть")}</b></div>
    <div class="dw-f"><label>${i18n("Что ищет нейросеть")}</label><select ${onEv("change",["nnSet",`${d.id}`,"net.std",onEv.value])}>${NN_STDK.map(([v,l])=>`<option value="${v}"${v===k[0]?" selected":""}>${i18n(l)}</option>`).join("")}</select></div>
    <dl class="nn-dl"><dt>${i18n("Файл")}</dt><dd>${nnStdFile(k[0],c.proc)} <span class="sub">${i18n("сервер подбирает файл по процессору")}</span></dd><dt>${i18n("Объекты")}</dt><dd>${i18n(k[2])}</dd></dl></div>`}
  if(!x.file)return"";
  if(x.src==="path"){const r=nn.chk[d.id];if(!r?.ok||r.file!==x.file)return""}
  const f=nnFile(nnBase(x.file));
  if(!f)return"";
  const dir=x.file.slice(0,x.file.length-f.name.length).replace(/\/$/,"")||NN_DIR;
  return`<div class="nn-card"><div class="nn-card-h">${lu("file-text",14)}<b>${escHtml(f.name)}</b><span class="sub">${escHtml(dir)}</span></div>
    <dl class="nn-dl"><dt>${i18n("Объекты")}</dt><dd>${escHtml(i18n(f.cls))}</dd><dt>${i18n("Процессор")}</dt><dd>${f.proc.map(nnProcName).join(", ")}</dd><dt>${i18n("Вход нейросети")}</dt><dd>${f.inp}</dd><dt>${i18n("Файл")}</dt><dd>${f.size} ${i18n("МБ")} · ${f.date}</dd></dl></div>`;
}
function nnErrHtml(d,k){
  const p=nnProblem(d,k);if(!p)return"";
  return`<div class="nt err nn-err" role="alert">${escHtml(p.raw?p.t:i18n(p.t))}${p.fix?` <button type="button" class="lk" ${onEv("click",["nnProc",`${d.id}`,p.fix])}>${i18n("Выбрать")} ${nnProcName(p.fix)}</button>`:""}</div>`;
}
function nnProcHtml(id,c){
  return`<div class="dw-f"><label>${i18n("Процессор")}</label><span class="dw-seg">${NN_PROC.map(([v,l])=>`<button type="button" class="${c.proc===v?"on":""}" aria-pressed="${c.proc===v}" ${onEv("click",["nnProc",id,v])}>${l}</button>`).join("")}</span>
    ${dwHelp("Процессор выполняет нейросеть. На GPU NVIDIA детектор запускается несколько минут после «Применить».")}</div>`;
}
function nnPathHtml(id,slot,x,d){
  const r=nn.chk[id];
  return`<div class="nn-path"><input type="text" class="dw-txt nn-path-in" spellcheck="false" placeholder="${NN_DIR}/model.ann" value="${escHtml(x.path||x.file||"")}" aria-label="${i18n("Путь к файлу на сервере")}" ${onEv("input",["nnPath",id,slot,onEv.value])}>
    <button type="button" class="btn s" ${onEv("click",["nnCheck",id,slot])}>${i18n("Проверить файл")}</button></div>
    ${r?.ok&&r.file===x.file?`<div class="nt ok nn-err" role="status">${i18n("Сервер нашёл файл.")}</div>`:""}
    <p class="sub dw-help">${i18n("Путь к файлу *.ann на сервере")} «${escHtml(nnSrv(d))}». ${i18n("Обычно файлы лежат в папке")} ${NN_DIR}.</p>`;
}
// Список файлов в папке моделей сервера и путь вручную
function nnField(d,slot,c){
  const id=`${d.id}`,x=c[slot],L=NN_FILES.filter(f=>f.slot===slot);
  const cur=slot==="net"&&x.src==="std"?"std":x.src==="path"?"@path":nnBase(x.file)||"";
  const opts=(slot==="net"?`<option value="std"${cur==="std"?" selected":""}>${i18n("Стандартная нейросеть (подбирает сервер)")}</option>`:`<option value=""${cur?"":" selected"}>${i18n("Выбрать файл…")}</option>`)
    +`<optgroup label="${escHtml(`${i18n("Файлы в папке моделей сервера")} «${nnSrv(d)}»`)}">${L.map(f=>`<option value="${escHtml(f.name)}"${cur===f.name?" selected":""}>${escHtml(f.name)} — ${escHtml(i18n(f.cls))}</option>`).join("")}</optgroup>`
    +`<option value="@path"${cur==="@path"?" selected":""}>${i18n("Указать путь вручную…")}</option>`;
  return`<div class="dw-f"><label>${i18n(slot==="net"?"Файл нейросети":"Файл нейрофильтра")}</label><div class="sp-inl"><select class="nn-sel" ${onEv("change",["nnPickA",id,slot,onEv.value])}>${opts}</select>${spBtn({mode:"file",sid:String(detSrvOf(d)||""),type:"ann",key:`nn:${id}:${slot}`,onChoose:["nnBrowsed",id,slot],cur:["nnCurFile",id,slot]})}</div>
    ${x.src==="path"?nnPathHtml(id,slot,x,d):`<p class="sub dw-help nn-scan">${i18n("Сервер показывает файлы *.ann из папки")} ${NN_DIR}. ${i18n("Чтобы добавить свой файл, положить его в эту папку на сервере.")} ${i18n("Свой файл можно указать только у сервера на Linux.")} <button type="button" class="lk" ${onEv("click",["nnScan",id])}>${i18n("Обновить список")}</button></p>`}</div>`;
}
function nnSecHtml(d,k){
  const slot=nnSlotOf(k);if(!slot)return"";
  const id=`${d.id}`,c=nnD(d.id),x=c[slot];
  const field=nnField(d,slot,c);
  const stub=`<p class="sub" data-plan-stub>${i18n("Заглушка: в контракте 0.13.0 нет полей для файла нейросети. Консоль хранит выбор только в странице.")}</p>`;
  if(slot==="flt"){
    const sw=`<div class="dw-f nn-sw"><label class="dw-swl"><span class="sw ${x.on?"on":""}" role="switch" aria-checked="${x.on}" aria-label="${i18n("Нейрофильтр")}" ${onEv("click",["nnSet",id,"flt.on",!x.on])}></span>${i18n("Включить нейрофильтр")}</label>
      ${dwHelp("Нейрофильтр проверяет каждый трек нейросетью и отбрасывает ложные: тени, листву, блики. У нейрофильтра нет стандартного файла: нужен свой файл.")}</div>`;
    return dwSec("Нейрофильтр",sw+(x.on?field+nnErrHtml(d,k)+nnCardHtml(d,slot,c)+nnProcHtml(id,c):"")+stub,"",` data-nn-sec`);
  }
  return dwSec("Нейросеть",field+nnErrHtml(d,k)+nnCardHtml(d,slot,c)+nnProcHtml(id,c)+stub,"",` data-nn-sec`);
}
// ── Карточка детектора: Панель настроек ──
function dwSizeSec(id){
  return dwSec("Размер объекта",dwSizeHtml(id),` <button type="button" class="btn s dw-sec-b${dw.lay.size?" on":""}" aria-pressed="${dw.lay.size}" ${onEv("click",["dwLay","size"])}>${i18n(dw.lay.size?"Скрыть на кадре":"Показать на кадре")}</button>`,` data-dw-size-sec`);
}
function dwPtsHtml(id,kd,zid,pts){
  const b=`${kd}:${zid}`,pc=v=>Math.round(v*1000)/10,few=pts.length<=(kd==="line"?2:3);
  // Прямоугольник: два угла вместо списка точек, точек нельзя ни добавить, ни удалить
  if(kd==="area"&&dwC(detNodeOf(id)).areas.find(x=>x.id===zid)?.rect){
    const corner=(i,l)=>`<div class="dw-pt dw-pt-rc${dw.pt&&dw.pt.b===b&&dw.pt.i===i?" sel":""}"><button type="button" class="lk dw-pt-n" data-tip="${i18n("Выбрать угол на кадре")}" ${onEv("click",["dwPtPick",id,kd,zid,i])}>${i18n(l)}</button>
      <label>X <input type="number" min="0" max="100" step="0.5" value="${pc(pts[i][0])}" data-dw-pt="${b}:${i}:0" aria-label="${i18n(l)}: X" ${onEv("input",["dwRcSet",id,zid,i,0,onEv.value])}></label>
      <label>Y <input type="number" min="0" max="100" step="0.5" value="${pc(pts[i][1])}" data-dw-pt="${b}:${i}:1" aria-label="${i18n(l)}: Y" ${onEv("input",["dwRcSet",id,zid,i,1,onEv.value])}></label><span class="sub">% ${i18n("кадра")}</span></div>`;
    return`<div class="dw-pts">${corner(0,"Левый верхний угол")}${corner(2,"Правый нижний угол")}</div>`;
  }
  const row=(p,i)=>`<div class="dw-pt${dw.pt&&dw.pt.b===b&&dw.pt.i===i?" sel":""}"><button type="button" class="lk dw-pt-n" data-tip="${i18n("Выбрать точку на кадре")}" ${onEv("click",["dwPtPick",id,kd,zid,i])}>${i+1}</button>
    <label>X <input type="number" min="0" max="100" step="0.5" value="${pc(p[0])}" data-dw-pt="${b}:${i}:0" aria-label="${i18n("Точка")} ${i+1}: X" ${onEv("input",["dwPtSet",id,kd,zid,i,0,onEv.value])}></label>
    <label>Y <input type="number" min="0" max="100" step="0.5" value="${pc(p[1])}" data-dw-pt="${b}:${i}:1" aria-label="${i18n("Точка")} ${i+1}: Y" ${onEv("input",["dwPtSet",id,kd,zid,i,1,onEv.value])}></label><span class="sub">% ${i18n("кадра")}</span>
    <button type="button" class="btn s dw-del" aria-label="${i18n("Удалить точку")} ${i+1}" data-tip="${i18n(few?(kd==="line"?"В линии должно быть не меньше двух точек":"В зоне должно быть не меньше трёх точек"):"Удалить точку")}"${few?" disabled":""} ${onEv("click",["dwPtDelBtn",id,kd,zid,i])}>${lu("trash",14)}</button></div>`;
  return`<div class="dw-pts">${pts.map(row).join("")}<div class="dw-row"><button type="button" class="btn s"${pts.length>=DW_PMAX?" disabled":""} ${onEv("click",["dwPtAdd",id,kd,zid])}>${lu("plus",14)}${i18n("Точка")}</button></div></div>`;
}
// Строки областей поддетектора: «Область 1…N» (первая — zone, остальные — extraZones in) и «Исключение 1…N» (extraZones ex), у линии и
// полосы — только исключения. Пробел F137: у «Перехода из области в область» — две области, добавить и удалить их нельзя
function dwSubZonesHtml(id,s,col){
  const a2=s.kind==="a2a",ln=dwSubLn(s),xOk=dwSubExOk(s),n=(s.xin||[]).length+1;
  const pn=pts=>`${pts.length} ${i18n(plural(pts.length,"точка|точки|точек"))}`;
  // «Область 2…N» (extraZones in) — только у «Множества объектов»: у других видов in с сервера окно не показывает (s.xraw)
  const mu=s.kind==="multi",cnt=pts=>mu?i18n(plural(pts.length,"поддетектор считает объекты · {n} точка|поддетектор считает объекты · {n} точки|поддетектор считает объекты · {n} точек")).replace("{n}",pts.length):pn(pts);
  const drop=(ev,l,off)=>`<button type="button" class="btn s dw-del" aria-label="${i18n(l)}" data-tip="${i18n(off?"Нужна хотя бы одна область":l)}"${off?" disabled":""} ${onEv("click",ev)}>${lu("trash",14)}</button>`;
  const row=(kd,zid,label,meta,pts,col2,del)=>{const key=`${kd}:${zid}`,on=dw.sel===key;
    return`<div class="dw-ar${on?" sel":""}" data-dw-zone="${escHtml(key)}">${dwArToggle(on,["dwSubZoneSel",kd,zid],col2,label,meta)}${del||""}</div>${on?dwPtsHtml(id,kd,zid,pts):""}`};
  let rows="";
  if(!ln){
    const z=[["sub",s.id,`${i18n("Область")} 1`,s.area.pts,0]];
    if(a2)z.push(["sub2",s.id,`${i18n("Область")} 2`,s.area2.pts,-1]);
    (s.xin||[]).forEach((x,j)=>z.push(["subi",`${s.id}~${x.id}`,`${i18n("Область")} ${j+2}`,x.pts,j+1]));
    rows=z.map(([kd,zid,l,pts,i])=>row(kd,zid,l,cnt(pts),pts,col,xOk&&mu?drop(["dwSubAreaDel",id,s.id,i],"Удалить область",n<2):"")).join("");
  }
  if(!xOk)return`<div class="dw-f"><label>${i18n(a2?"Области":"Область")}</label>${rows}</div>`;
  const ex=s.ex.map((x,j)=>{const zid=`${s.id}~${x.id}`;
    return row("subx",zid,`${i18n("Исключение")} ${j+1}`,`${i18n("поддетектор не смотрит")} · ${pn(x.pts)}`,x.pts,"var(--dw-ex)",
      `<button type="button" class="btn s dw-del" aria-label="${i18n("Удалить исключение")} ${j+1}" data-tip="${i18n("Удалить исключение")}" ${onEv("click",["dwSubExDel",id,s.id,x.id])}>${lu("trash",14)}</button>`)}).join("");
  const max=dwSubXMax(s),full=max!=null&&(s.xraw||[]).length+(s.xin||[]).length+s.ex.length>=max,tip=full?` data-tip="${i18n("Областей и исключений вместе — не больше {n}").replace("{n}",max)}"`:"";
  const btn=(tool,l,att)=>{const drawing=dw.tool===tool&&dw.toolSub===s.id;
    return`<button type="button" class="btn s${drawing?" on":""}" aria-pressed="${drawing}" ${att} ${onEv("click",[tool==="subi"?"dwSubInTool":"dwSubExTool",id,s.id])}${full?` disabled${tip}`:""}>${lu("plus",14)}${i18n(l)}</button>`};
  return`<div class="dw-f"><label>${i18n(ln?"Исключения":"Области")}</label>${rows}${ex}
    <div class="dw-row">${mu?btn("subi","Область","data-dw-subi-add"):""}${btn("subx","Исключение","data-dw-subx-add")}</div></div>`;
}
function dwSubZoneSel(kd,sid){const key=`${kd}:${sid}`;dw.sel=dw.sel===key?null:key;dw.pt=null;gear()}
// Пробелы F137, F221: свои области и исключения — у всех видов, кроме «Маскирования треков», и только если схема вида поддетектора знает extraZones
function dwSubExOk(s){return s.kind!=="mask"&&dwSubHas(s,"extraZones")}
// Поле есть у вида поддетектора, и сервер его не прячет (вид по его объекту; у нового — subdet)
function dwSubHas(s,f){const u=dwSubUnits(dwD()||{}).find(x=>x.id===s.id),kk=u?nodeKind(u):"subdet";return kindHasProp(kk,f)&&!kindFieldOff(kk,f)}
// Предел фигур extraZones — maxItems схемы; нет схемы — без предела
function dwSubXMax(s){const u=dwSubUnits(dwD()||{}).find(x=>x.id===s.id);return kindProps(u?nodeKind(u):"subdet").extraZones?.maxItems??null}
// Заголовок зоны — кнопка раскрытия списка точек: стрелка, цвет, имя, число точек
function dwArToggle(on,ev,col,name,meta){
  return`<button type="button" class="dw-ar-t" aria-expanded="${on}" data-tip="${i18n(on?"Скрыть точки зоны":"Показать точки зоны")}" ${onEv("click",ev)}><span class="tw">${on?TW_OPEN:TW_SHUT}</span><i class="dw-sw" style="background:${col}"></i><span class="dw-ar-n">${name}</span><span class="sub">${meta}</span></button>`;
}
// Пробелы F130–F133, F200–F202: у раскрытой зоны и линии — название и описание; у зоны детектора — передняя сторона и
// пересечение границы. Поля идут в черновик, на сервер — через план
function dwZoneFormHtml(id,a,kd){
  const d=detNodeOf(id),m=kd==="line"?dwC(d).lmeta:a,ev=key=>kd==="line"?["dwLineMeta",id,key,onEv.value]:["dwZoneMeta",id,a.id,key,onEv.value];
  let h=`<div class="dw-zf"><label class="dw-f"><span>${i18n("Название")}</span><input type="text" class="dw-txt" maxlength="64" value="${escHtml(m.name||"")}" placeholder="${escHtml(kd==="line"?i18n("Линия")+" A–B":dwAreaName({...a,name:""}))}" ${onEv("input",ev("name"))}></label>
    <label class="dw-f"><span>${i18n("Описание")}</span><input type="text" class="dw-txt" maxlength="256" value="${escHtml(m.desc||"")}" ${onEv("input",ev("desc"))}></label>`;
  if(kd==="area"&&a.type==="in"&&!a.sec&&!dwZm(d)){
    const n=a.pts.length,fo=[`<option value=""${a.front==null?" selected":""}>${i18n("Нет")}</option>`].concat(a.pts.map((_,i)=>`<option value="${i}"${a.front===i?" selected":""}>${i18n("Сторона")} ${i+1}–${(i+1)%n+1}</option>`)).join("");
    const co=[["","Нет"],["in","Внутрь"],["out","Наружу"],["both","В обе стороны"]].map(([v,l])=>`<option value="${v}"${(a.cross||"")===v?" selected":""}>${i18n(l)}</option>`).join("");
    h+=`<label class="dw-f"><span>${i18n("Передняя сторона")}</span><select ${onEv("change",["dwZoneMeta",id,a.id,"front",onEv.value])}>${fo}</select></label>
      ${dwHelp("Детектор считает эту сторону зоны передней, например въезд на место парковки. Кадр отмечает переднюю сторону уголком. Номера точек показаны на кадре.")}
      <label class="dw-f"><span>${i18n("Пересечение границы")}</span><select ${onEv("change",["dwZoneMeta",id,a.id,"cross",onEv.value])}>${co}</select></label>
      ${dwHelp(a.cross==="in"?"Детектор сработает, когда объект войдёт в зону снаружи. Кадр показывает направление стрелками.":a.cross==="out"?"Детектор сработает, когда объект выйдет из зоны наружу. Кадр показывает направление стрелками.":a.cross==="both"?"Детектор сработает, когда объект войдёт в зону или выйдет из неё. Кадр показывает направление стрелками.":"Детектор ищет объекты внутри зоны. Чтобы детектор срабатывал, только когда объект входит в зону или выходит из неё, выбрать направление.")}`;
  }
  return h+`</div>`;
}
function dwAreasHtml(id,k,c){
  const d=detNodeOf(id),zm=dwZm(d),more=dwHas(d,"extraZones");
  const pn=n=>`${n} ${i18n(plural(n,"точка|точки|точек"))}`;
  // Что сказать о строке: у режима «прямоугольники» — вид фигуры, у многоугольника этого режима — число точек
  const meta=a=>{
    const look=i18n(a.type==="ex"?"детектор не смотрит":a.cross?"детектор ждёт пересечения границы":"детектор смотрит");
    if(zm?.rect&&a.rect)return`${i18n("прямоугольник")} · ${look}`;
    if(zm?.rect==="pick")return`${i18n("многоугольник")} · ${pn(a.pts.length)}`;
    return`${look} · ${pn(a.pts.length)}`;
  };
  // Единственная область-прямоугольник (драка) раскрыта сразу: поля углов не надо искать. Раскрывается один раз на область, закрыть её можно
  if(zm?.rect==="only"&&c.areas.length===1&&dw.sel==null&&dw.autoOpen!==`${id}:${c.areas[0].id}`){dw.autoOpen=`${id}:${c.areas[0].id}`;dw.sel=c.areas[0].id}
  const rows=c.areas.map(a=>`<div class="dw-ar${dw.sel===a.id?" sel":""}" data-dw-zone="${escHtml(a.id)}">${dwArToggle(dw.sel===a.id,["dwSelect",a.id],`var(--dw-${a.type})`,escHtml(dwAreaName(a)),meta(a))}
      <button type="button" class="btn s dw-del" aria-label="${i18n("Удалить")}" ${onEv("click",["dwAreaDel",id,a.id])}>${lu("trash",14)}</button></div>${dw.sel===a.id?dwZoneFormHtml(id,a,"area")+dwPtsHtml(id,"area",a.id,a.pts):""}`).join("");
  const lo=dw.sel==="line",ln=k==="linecross"||!!zm?.line;
  const line=c.line?`<div class="dw-ar${lo?" sel":""}" data-dw-zone="line">${dwArToggle(lo,["dwSelect","line"],"var(--dw-ln)",escHtml(c.lmeta?.name||i18n("Линия")+" A–B"),`${i18n("детектор ждёт пересечения")} · ${pn(c.line.length)}`)}</div>${lo?dwZoneFormHtml(id,null,"line")+dwPtsHtml(id,"line","L",c.line):""}`:"";
  const noArea=!c.areas.some(a=>a.type==="in");
  const emptyLine=ln&&!c.line?`<p class="sub">${i18n("Линия не нарисована: детектор не сработает. Нажать «Нарисовать линию» и протянуть линию A–B по кадру.")}</p>`:"";
  const emptyArea=zm?.rect==="pick"&&!c.areas.length?`<p class="sub">${i18n("Областей нет: детектор разбирает весь кадр.")}</p>`
    :(zm?.one||zm?.line)&&noArea?`<p class="sub">${i18n("Область не нарисована: детектор смотрит на весь кадр.")}</p>`
    :noArea&&!ln?`<p class="sub">${i18n("Зоны нет: детектор смотрит на весь кадр.")}</p>`:"";
  const empty=emptyLine+emptyArea;
  const on=(t,sh)=>dw.tool===t&&(!sh||dw.zsh===sh);
  const tb=(label,ev,pressed,plus)=>`<button type="button" class="btn s${pressed?" on":""}" aria-pressed="${!!pressed}" ${onEv("click",ev)}>${plus?lu("plus",14):""}${i18n(label)}</button>`;
  let btns;
  if(zm?.rect==="only")btns=tb(noArea?"Нарисовать область":"Нарисовать область заново",["dwTool","in"],on("in"),false);
  else if(zm?.rect==="pick")btns=tb("Прямоугольник",["dwZTool","rect"],on("in","rect"),true)+tb("Многоугольник",["dwZTool","poly"],on("in","poly"),true);
  else if(zm?.line)btns=tb(c.line?"Нарисовать линию заново":"Нарисовать линию",["dwTool","line"],on("line"),!c.line)+(more?tb(noArea?"Область":"Нарисовать область заново",["dwTool","in"],on("in"),noArea):"");
  else btns=(k!=="linecross"?tb("Зона",["dwTool","in"],on("in"),true):"")+(more?tb("Исключение",["dwTool","ex"],on("ex"),true):"")+(k==="linecross"?`<button type="button" class="btn s" ${onEv("click",["dwTool","line"])}>${c.line?i18n("Нарисовать линию заново"):lu("plus",14)+i18n("Нарисовать линию")}</button>`:"");
  const help=zm?.rect==="pick"?dwHelp("Прямоугольник: детектор разбирает только его. Многоугольник: детектор разбирает весь кадр, а часть вне многоугольников закрашивает чёрным."):"";
  const dir=zm?.line&&dwHas(d,"direction")?`<div class="dw-f"><label>${i18n("Направление")}</label>${dwDirHtml(id,c.dir,"dwDir","",c.line)}${dwHelp("Детектор сработает, когда объект пересечёт линию в этом направлении. Стрелки на кадре показывают направление.")}</div>`:"";
  return rows+line+dir+empty+`<div class="dw-row">${btns}</div>`+help;
}
// Зоны других видов (нейроклассификатор): рисовать прямоугольник протяжкой или многоугольник щелчками
function dwZTool(shape){dw.tool=dw.tool==="in"&&dw.zsh===shape?null:"in";dw.zsh=shape;dw.poly=null;dw.pt=null;gear()}
function dwZoneMeta(id,aid,key,v){
  if(dwRoRefuse(id))return;
  const a=dwC(detNodeOf(id)).areas.find(x=>x.id===aid);if(!a)return;
  if(key==="name"||key==="desc"){a[key]=String(v||"");if(key==="name")dwZoneTitleSet(aid,dwAreaName(a));dwPaintGeo();dwSoon();return}
  if(key==="front")a.front=v===""?null:+v;
  if(key==="cross")a.cross=v||null;
  gear();
}
// Название в заголовке строки зоны меняется сразу, без перерисовки панели: поле ввода и следующий щелчок не теряются
function dwZoneTitleSet(key,text){const el=dwRoot()?.querySelector(`[data-dw-zone="${CSS.escape(key)}"] .dw-ar-n`);if(el)el.textContent=text}
function dwLineMeta(id,key,v){
  if(dwRoRefuse(id))return;
  const c=dwC(detNodeOf(id));c.lmeta={...(c.lmeta||{}),[key]:String(v||"")};if(key==="name")dwZoneTitleSet("line",c.lmeta.name||i18n("Линия")+" A–B");dwPaintGeo();dwSoon();
}
// «Изменить размер у детектора»: вкладка «Детектор», прокрутка к разделу «Размер объекта» и вспышка на нём.
// Вспышка переживает перерисовку окна (flashKeepFor → flashReapply): по http запись детектора по событию потока
// приходит через доли секунды и заменяет раздел
function dwSizeGo(){
  dwPtabSet("det");
  const q="#dwRight [data-dw-size-sec]";
  accFlash(()=>{const el=document.querySelector(q);if(el){const r=el.closest(".dw-right");r.scrollTop=el.offsetTop-r.offsetTop-8}return el?[el]:[]},true);
  flashKeepFor([q]);
}
function dwSubsHtml(id,k,c){
  const E=dwEval(c,k);
  // Выбранный поддетектор занимает вкладку вместо списка, «Все поддетекторы» возвращает список
  const one=c.subs.some(s=>s.id===dw.subSel);
  const back=one?`<div class="dw-row dw-back"><button type="button" class="btn s" ${onEv("click",["dwSubSel",dw.subSel])}>${lu("chevron-left",14)}${i18n("Все поддетекторы")}</button></div>`:"";
  const rows=back+c.subs.map((s,i)=>{
    if(one&&s.id!==dw.subSel)return"";
    const col=DW_SUBC[i%DW_SUBC.length],n=E.fires.filter(f=>f.sub===s.id).length,op=dw.subSel===s.id;
    return`<div class="dw-sub${s.on?"":" off"}${op?" sel":""}" style="--c:${col}" data-dw-sub="${escHtml(s.id)}">
      <div class="dw-sub-h"><button type="button" class="dw-sub-t" aria-expanded="${op}" ${onEv("click",["dwSubSel",s.id])}><span class="tw">${op?TW_OPEN:TW_SHUT}</span><i class="dw-sw" style="background:${col}"></i><span class="dw-sub-tt"><b>${escHtml(s.name)}</b><span class="sub">${i18n(DW_SUBN[s.kind])}</span></span></button>
        <span class="dw-sub-n">${s.kind==="mask"?i18n("без событий"):`${n} ${i18n("сраб.")}`}</span>
        <div class="sw ${s.on?"on":""}" role="switch" aria-checked="${s.on}" aria-label="${i18n("Включён")}"${dwSubPf(id,s,"enabled")} ${onEv("click",["dwSubOn",id,s.id])}></div></div>
      ${op?`<div class="dw-sub-b">${dwSubBodyHtml(id,k,s)}</div>`:""}</div>`}).join("");
  const empty=c.subs.length?"":`<p class="sub">${i18n(k==="tracker"?"У трекера нет поддетекторов. Трекер сам не создаёт событий: чтобы получать события, создать поддетектор.":"Поддетекторов нет. Поддетектор добавляет к событиям детектора событие по своему условию: линия, область, время.")}</p>`;
  if(one)return rows;
  // Пробел F140: детектор называет, за сколько объектов одновременно следят его поддетекторы (trackedObjectsMax, только чтение)
  const cap=Number.isInteger(detNodeOf(id)?.trackedObjectsMax)?detNodeOf(id).trackedObjectsMax:null;
  const lim=cap==null?"":`<p class="sub dw-help" data-dw-tracked>${i18n(cap%10===1&&cap%100!==11?"Поддетекторы следят не больше чем за {n} объектом одновременно.":"Поддетекторы следят не больше чем за {n} объектами одновременно.").replace("{n}",cap)}</p>`;
  const add=dw.subNew?dwSubNewHtml(id,k):`<div class="dw-row"><button type="button" class="btn s" ${onEv("click",["dwSubNewOpen"])}>${lu("plus",14)}${i18n("Создать поддетектор")}</button></div>`;
  return rows+empty+lim+add+dwHelp("Детектор находит объекты, а поддетектор решает, когда сработать. Зоны детектирования и размер объекта детектора действуют на все его поддетекторы. Свой размер поддетектора пропускает только часть объектов детектора.");
}
// Правило 2 версии профиля: метка поля поддетектора — по виду его объекта (subdet или вид плагина с vms.subdetector/1)
function dwSubPf(id,s,f){const u=dwSubUnits(detNodeOf(id)||{}).find(x=>x.id===s.id);return pfa(u?nodeKind(u):"subdet",f)}
// Пробел F123: свой размер объекта поддетектора — «как у детектора» (нет поля objectSize) или свой (поле objectSize).
// Поле есть у вида поддетектора, и сервер его не прячет
function dwSubSzOk(s){const u=dwSubUnits(dwD()||{}).find(x=>x.id===s.id);const kk=u?nodeKind(u):"subdet";return kindHasProp(kk,"objectSize")&&!kindFieldOff(kk,"objectSize")}
function dwSubSizeHtml(id,k,s){
  const c=dwC(detNodeOf(id)),own=!!s.size,pc=v=>Math.round(v*1000)/10,p=a=>`${pc(a[0])} × ${pc(a[1])} %`;
  const seg=`<span class="dw-seg" data-dw-subsz>${[[false,"Как у детектора"],[true,"Свой"]].map(([v,l])=>`<button type="button" class="${own===v?"on":""}" aria-pressed="${own===v}" ${onEv("click",["dwSubSzMode",id,s.id,v])}>${i18n(l)}</button>`).join("")}</span>`;
  const det=DW_SIZE.has(k)&&dwHas(detNodeOf(id),"objectSize");
  if(!own)return`<div class="dw-f"${dwSubPf(id,s,"objectSize")}><label>${i18n("Размер объекта")}</label>${seg}
    ${det?`<div class="dw-sz-r"><span>${i18n("Не меньше")}</span><b>${dwNoMin(c)?i18n("без ограничения"):p(c.min)}</b></div><div class="dw-sz-r"><span>${i18n("Не больше")}</span><b>${dwNoMax(c)?i18n("без ограничения"):p(c.max)}</b></div>`:`<p class="sub">${i18n("Детектор не ограничивает размер объекта.")}</p>`}
    ${dwHelp("Поддетектор получает объекты с размером детектора. Чтобы поддетектор пропускал только часть этих объектов, выбрать «Свой».")}
    ${det?`<div class="dw-row"><button type="button" class="btn s" ${onEv("click",["dwSizeGo"])}>${i18n("Изменить размер у детектора")}</button></div>`:""}</div>`;
  const row=(m,l)=>`<div class="dw-sz-r"><span>${i18n(l)}</span><span class="dw-in"><input type="number" min="0" max="100" step="0.5" value="${pc(s.size[m][0])}" data-dw-subsz="${m}.0" aria-label="${i18n(l)}: ${i18n("ширина")}" ${onEv("input",["dwSubSz",id,s.id,m,0,onEv.value])}><span>×</span><input type="number" min="0" max="100" step="0.5" value="${pc(s.size[m][1])}" data-dw-subsz="${m}.1" aria-label="${i18n(l)}: ${i18n("высота")}" ${onEv("input",["dwSubSz",id,s.id,m,1,onEv.value])}><span>% ${i18n("кадра")}</span></span></div>`;
  return`<div class="dw-f"${dwSubPf(id,s,"objectSize")}><label>${i18n("Размер объекта")}</label>${seg}${row("min","Не меньше")}${row("max","Не больше")}
    ${dwHelp(det?"Поддетектор получает только объекты, которые нашёл детектор. Из них поддетектор не замечает объекты меньше и больше этих размеров. Консоль считает ширину и высоту в процентах кадра.":"Поддетектор не замечает объекты меньше и больше этих размеров. Консоль считает ширину и высоту в процентах кадра.")}</div>`;
}
// «Свой» начинает с размера детектора; «Как у детектора» убирает поле objectSize
function dwSubSzMode(id,sid,own){
  const s=dwSubOf(id,sid);if(!s||dwRoRefuse(id))return;
  if(!own)s.size=null;else if(!s.size){const d=detNodeOf(id),c=dwC(d),det=DW_SIZE.has(dwKindOf(d))&&dwHas(d,"objectSize");s.size={min:det?c.min.slice():[0,0],max:det?c.max.slice():[1,1]}}
  gear();
}
// Ввод в процентах кадра (0–100, шаг 0,5). Меньшее не выше большего: второе значение идёт за первым
function dwSubSz(id,sid,m,i,v){
  const s=dwSubOf(id,sid);if(!s?.size||v===""||v==null||dwRoRefuse(id))return;v=+v;if(!Number.isFinite(v))return;
  v=Math.min(1,Math.max(0,Math.round(v*10)/1000));s.size[m][i]=v;
  const o=m==="min"?"max":"min";if(m==="min"?s.size.max[i]<v:s.size.min[i]>v){s.size[o][i]=v;const el=dwRoot()?.querySelector(`[data-dw-subsz="${o}.${i}"]`);if(el)el.value=Math.round(v*1000)/10}
  dwSoon();
}
// Пробел F136: «Множество объектов» — диапазон тревоги, пауза, кадры подряд. Пределы — из схемы вида поддетектора; у родителя есть
// trackedObjectsMax (F140) — верхний предел «от» и «до» не выше него
function dwSubLim(s,f){const u=dwSubUnits(dwD()||{}).find(x=>x.id===s.id),p=kindProps(u?nodeKind(u):"subdet")[f]||{};return{min:p.minimum??1,max:p.maximum??100000}}
function dwSubCap(id){const v=detNodeOf(id)?.trackedObjectsMax;return Number.isInteger(v)?v:null}
function dwSubMultiHtml(id,s){
  const cap=dwSubCap(id),pr=(f,key,l,unit,help,hi)=>{const L=dwSubLim(s,f);return`<div class="dw-f dw-num"${dwSubPf(id,s,f)}><label>${i18n(l)}</label><span class="dw-in"><input type="number" min="${L.min}" max="${hi??L.max}" value="${s[key]}" data-dw-multi="${key}" ${onEv("input",["dwSubSet",id,s.id,key,onEv.value,onEv.el])}><span>${i18n(unit)}</span></span>${help?dwHelp(help):""}</div>`};
  const hiMin=Math.min(dwSubLim(s,"minObjects").max,cap??1e9),hiMax=Math.min(dwSubLim(s,"maxObjects").max,cap??1e9),bad=dwSubRangeBad(s),over=cap!=null&&(s.count>cap||(s.maxc??0)>cap);
  const out=[];
  if(dwSubHas(s,"rangeMode"))out.push(`<div class="dw-f"${dwSubPf(id,s,"rangeMode")}><label>${i18n("Тревога, когда число объектов")}</label><span class="dw-seg" data-dw-rmode>${[["in","В диапазоне"],["out","Вне диапазона"]].map(([v,l])=>`<button type="button" class="${s.rmode===v?"on":""}" aria-pressed="${s.rmode===v}" ${onEv("click",["dwSubRMode",id,s.id,v])}>${i18n(l)}</button>`).join("")}</span>${dwHelp(s.rmode==="out"?"Поддетектор сработает, когда число объектов в областях будет вне диапазона.":"Поддетектор сработает, когда число объектов в областях будет в диапазоне.")}</div>`);
  out.push(`<div class="dw-f dw-num"${dwSubPf(id,s,"maxObjects")}><span class="dw-in dw-range"><span>${i18n("Объектов от")}</span><input type="number" min="${dwSubLim(s,"minObjects").min}" max="${hiMin}" value="${s.count}" aria-label="${i18n("Объектов от")}" data-dw-multi="count" ${onEv("input",["dwSubSet",id,s.id,"count",onEv.value,onEv.el])}><span>–</span><input type="number" min="${dwSubLim(s,"maxObjects").min}" max="${hiMax}" value="${s.maxc??""}" placeholder="${i18n("без ограничения")}" aria-label="${i18n("Объектов до")}" data-dw-multi="maxc" ${onEv("input",["dwSubMax",id,s.id,onEv.value,onEv.el])}></span>
    <div class="nt err dw-range-err" role="alert" data-dw-range-err${bad?"":" hidden"}>${i18n("Начало диапазона больше конца.")}</div>${cap==null?"":`<div class="nt dw-range-err" role="status" data-dw-cap-note${over?"":" hidden"}>${over?dwCapPhrase(cap,true):""}</div>`}</div>`);
  out.push(dwSubHas(s,"cooldownSec")?pr("cooldownSec","cool","Пауза между событиями","с","Поддетектор создаёт не больше одного события за это время."):"",
    dwSubHas(s,"confirmFrames")?pr("confirmFrames","cf","Кадров подряд","","Поддетектор сработает, когда число объектов останется таким столько кадров подряд. Большее значение даёт меньше ложных событий, но поддетектор может пропустить событие."):"");
  out.push(`<p class="sub" data-plan-stub>${i18n("Заглушка: превью не учитывает паузу между событиями и число кадров подряд.")}</p>`);
  return out.filter(Boolean);
}
function dwSubBodyHtml(id,k,s){
  const num=(key,l,min,max,unit,help)=>`<div class="dw-f dw-num"${key==="time"?dwSubPf(id,s,"timeSec"):""}><label>${i18n(l)}</label><span class="dw-in"><input type="number" min="${min}" max="${max}" value="${s[key]}" ${onEv("input",["dwSubSet",id,s.id,key,onEv.value,onEv.el])}>${unit?`<span>${i18n(unit)}</span>`:""}</span>${help?dwHelp(help):""}</div>`;
  const seg=o=>`<span class="dw-seg"${dwSubPf(id,s,"timeMode")}>${o.map(([v,l])=>`<button type="button" class="${s.mode===v?"on":""}" ${onEv("click",["dwSubMode",id,s.id,v])}>${i18n(l)}</button>`).join("")}</span>`;
  const f=[`<div class="dw-f"><label>${i18n("Имя")}</label><input type="text" class="dw-txt" value="${escHtml(s.name)}" aria-label="${i18n("Имя поддетектора")}" ${onEv("input",["dwSubName",id,s.id,onEv.value])}></div>`];
  // Пробел F118: трекер не ищет оставленные предметы — поддетектор не сработает; кнопка включает поиск в черновике трекера
  const dd=detNodeOf(id);
  if(s.kind==="abandoned"&&dd&&dwHas(dd,"detectUnattendedObjects")&&dwC(dd).fine?.detectUnattendedObjects===false)
    f.unshift(`<div class="dw-warn" role="status" data-dw-unatt>${lu("triangle-alert",14)}<div><b>${i18n("Трекер не ищет оставленные предметы")}</b><p class="sub">${i18n("У трекера выключен параметр «Искать оставленные предметы». Поддетектор не сработает, пока поиск выключен.")}</p>
      <div class="dw-row"><button type="button" class="btn s" ${onEv("click",["dwUnattOn",id])}>${i18n("Включить поиск у трекера")}</button></div></div></div>`);
  if(dwSubLn(s)){
    // Линия и полоса: направление, «Показывать линию…» (F385), у полосы — ширина (F220); исключения — строки областей (F221)
    f.push(`<div class="dw-f"><label>${i18n(s.kind==="stripe"?"Ось полосы":"Направление")}</label>${s.kind==="stripe"?"":dwDirHtml(id,s.dir,"dwSubDir",s.id,s.line)}${dwHelp(s.kind==="stripe"?"Чтобы изменить ось, тянуть её концы мышью. Ширину полосы задаёт поле «Ширина полосы».":"Линия поддетектора показана на кадре. Чтобы изменить линию, тянуть её концы мышью.")}</div>`);
    if(s.kind==="stripe")f.push(`<div class="dw-f"><label>${i18n("Направление")}</label>${dwDirHtml(id,s.dir,"dwSubDir",s.id,s.line)}</div>`);
    if(s.kind==="stripe"&&dwSubHas(s,"width"))f.push(
      `<div class="dw-f dw-num"${dwSubPf(id,s,"width")}><label>${i18n("Ширина полосы")}</label><span class="dw-in"><input type="number" min="${dwSubLim(s,"width").min}" max="${dwSubLim(s,"width").max}" step="0.5" value="${s.width}" aria-label="${i18n("Ширина полосы")}" data-dw-width ${onEv("input",["dwSubWidth",id,s.id,onEv.value,onEv.el])}><span>${i18n("% высоты кадра")}</span></span>${dwHelp("Полоса идёт вдоль линии. Поддетектор сработает, когда объект пересечёт полосу от одного края до другого.")}</div>`);
    if(dwSubHas(s,"showLine"))f.push(`<div class="dw-f"${dwSubPf(id,s,"showLine")}><label class="dw-swl"><span class="sw ${s.show?"on":""}" role="switch" aria-checked="${s.show}" aria-label="${i18n("Показывать линию в окне наблюдения")}" data-dw-showline ${onEv("click",["dwSubShow",id,s.id])}></span>${i18n("Показывать линию в окне наблюдения")}</label>${dwHelp("Оператор видит линию поверх видео камеры.")}</div>`);
    if(dwSubExOk(s)){const c=dwC(detNodeOf(id));f.push(dwSubZonesHtml(id,s,DW_SUBC[c.subs.indexOf(s)%DW_SUBC.length])+dwHelp("Исключения поддетектора показаны на кадре. Чтобы изменить их, тянуть их или их точки мышью. Исключения детектора тоже действуют на этот поддетектор."))}
  }
  else{const c=dwC(detNodeOf(id)),col=DW_SUBC[c.subs.indexOf(s)%DW_SUBC.length];f.push(dwSubZonesHtml(id,s,col)+dwHelp(s.kind==="multi"&&dwSubExOk(s)?"Поддетектор считает объекты во всех областях вместе. Исключения детектора тоже действуют на этот поддетектор.":dwSubExOk(s)?"Область и исключения поддетектора показаны на кадре. Чтобы изменить их, тянуть их или их точки мышью. Исключения детектора тоже действуют на этот поддетектор.":s.kind==="a2a"?"Области 1 и 2 показаны на кадре. Чтобы изменить область, тянуть её или её точки мышью.":"Область поддетектора показана на кадре. Чтобы изменить область, тянуть её или её точки мышью."))}
  if(s.kind==="dwell")f.push(`<div class="dw-f"><label>${i18n("Сработать, если объект в области")}</label>${seg([["gt","дольше"],["lt","меньше"],["eq","ровно"]])}</div>`,
    num("time","Время",0,172800,"с",s.mode==="gt"?"Поддетектор сработает, когда объект пробудет в области это время.":"Поддетектор сработает, когда объект выйдет из области."));
  if(s.kind==="stop")f.push(num("time","Сработать, если объект стоит дольше",1,172800,"с"));
  if(s.kind==="abandoned"){
    const lost=[["left","Оставленный"],["taken","Унесённый"],["any","Любой"]];
    f.push(`<div class="dw-f"${dwSubPf(id,s,"lostObjectType")}><label>${i18n("Что искать")}</label><span class="dw-seg" data-dw-lost>${lost.map(([v,l])=>`<button type="button" class="${s.lost===v?"on":""}" aria-pressed="${s.lost===v}" ${onEv("click",["dwSubLost",id,s.id,v])}>${i18n(l)}</button>`).join("")}</span>${dwHelp(s.lost==="left"?"Поддетектор сработает, когда в области появится предмет и пролежит без движения это время.":s.lost==="taken"?"Поддетектор сработает, когда предмет пропадёт из области и не вернётся за это время. Превью на кадре не показывает унесённые предметы.":"Поддетектор сработает, когда предмет появится в области или пропадёт из неё.")}</div>`,
      num("time",s.lost==="taken"?"Сработать, если предмета нет дольше":"Сработать, если предмет лежит дольше",1,172800,"с"));
  }
  if(s.kind==="a2a"){
    if(dwSubHas(s,"direction"))f.push(`<div class="dw-f"${dwSubPf(id,s,"direction")}><label>${i18n("Направление")}</label><span class="dw-seg" data-dw-a2a-dir>${[["ab","Из 1 в 2"],["ba","Из 2 в 1"],["both","В обе стороны"]].map(([v,l])=>`<button type="button" class="${s.dir===v?"on":""}" aria-pressed="${s.dir===v}" ${onEv("click",["dwSubDir",id,s.id,v])}>${i18n(l)}</button>`).join("")}</span>${dwHelp("Поддетектор сработает, когда объект перейдёт из одной области в другую в этом направлении.")}</div>`);
    f.push(`<div class="dw-f"><label>${i18n("Время перехода между областями")}</label>${seg([["gt","дольше"],["lt","меньше"]])}</div>`,num("time","Время",0,172800,"с","Если время 0, поддетектор не проверяет время перехода."));
  }
  if(s.kind==="multi")f.push(...dwSubMultiHtml(id,s));
  if(s.kind!=="mask")f.push(`<div class="dw-f"${dwSubPf(id,s,"classes")}><label>${i18n("Классы объектов")}</label>${dwChips(id,["person","car","bike"],s.classes,"dwSubClass",s.id)}</div>`);
  if(s.kind!=="mask"&&dwSubSzOk(s))f.push(dwSubSizeHtml(id,k,s));
  if(s.kind!=="mask"){
    const inp=(key,i,min,max,l)=>`<input type="number" min="${min}" max="${max}" value="${s[key][i]}" aria-label="${i18n(l)}" ${onEv("input",["dwSubSet",id,s.id,`${key}.${i}`,onEv.value,onEv.el])}>`;
    f.push(`<details class="dw-adv"${dw.subAdv?" open":""}><summary>${i18n("Дополнительно")}</summary><div class="dw-adv-b">
      <div class="dw-f dw-num"><label>${i18n("Скорость объекта")}</label><span class="dw-in"><span>${i18n("от")}</span>${inp("spd",0,0,500,"Скорость не меньше")}<span>${i18n("до")}</span>${inp("spd",1,0,500,"Скорость не больше")}</span>${dwHelp("Поддетектор пропускает объекты медленнее и быстрее этих значений. Значения — от 0 до 500.")}</div>
      <div class="dw-f dw-num"><label>${i18n("Смещение по X и Y")}</label><span class="dw-in">${inp("off",0,1,40,"Смещение по X")}<span>×</span>${inp("off",1,1,40,"Смещение по Y")}<span>% ${i18n("рамки")}</span></span>${dwHelp("Консоль считает смещение в процентах рамки объекта. Значение может быть от 1 до 40.")}</div>
      <div class="dw-f"${dwSubPf(id,s,"group")}><label class="dw-swl"><span class="sw ${s.grp?"on":""}" role="switch" aria-checked="${s.grp}" ${onEv("click",["dwSubGrp",id,s.id])}></span>${i18n("Сработать на группу объектов")}</label>
        ${s.grp?num("gn","Объектов в группе не меньше",1,100,"")+num("gh","Ждать следующие объекты группы",0,86400,"с","Поддетектор ждёт это время после первого объекта группы. Если за это время пришло нужное число объектов, поддетектор сработает."):""}</div>
      <p class="sub" data-plan-stub>${i18n("Заглушка: превью не учитывает смещение и группу объектов.")}</p></div></details>`);
  }
  f.push(`<div class="dw-row"><button type="button" class="btn s" ${onEv("click",["dwSubDel",id,s.id])}>${lu("trash",14)}${i18n("Удалить поддетектор")}…</button></div>`);
  return f.join("");
}
// Выбор типа: 10 типов — список с поиском, как у шаблонов правил
function dwSubNewHtml(id,k){
  const L=dwSubKinds(k,id);
  return`<div class="dw-new" data-dw-new>
    <div class="dw-new-h"><b>${i18n("Создать поддетектор")}</b><span class="sub">${i18n("Выбрать тип. Консоль добавит поддетектор в черновик. Детектор начнёт работать с ним после «Применить».")}</span></div>
    <input type="search" class="dw-new-q" placeholder="${i18n("Найти тип поддетектора…")}" aria-label="${i18n("Найти тип поддетектора")}" ${onEv("input",["dwSubFilter",onEv.value])} ${onEv("keydown",["dwSubKey",id,onEv.event])}>
    <div class="dw-new-l">${L.map(([v,n,t],i)=>`<button type="button" class="dw-new-c${i?"":" act"}" data-kind="${v}" data-nm="${escHtml(i18n(n))}" ${onEv("click",["dwSubAdd",id,v])}><b>${escHtml(i18n(n))}</b><span class="sub">${i18n(t)}</span></button>`).join("")}</div>
    <p class="sub dw-new-x" data-dw-new-x>${i18n("Показано")} ${L.length} ${i18n("из")} ${L.length}</p>
    <div class="dw-row"><button type="button" class="btn s" ${onEv("click",["dwSubNewOpen"])}>${i18n("Отменить")}</button></div></div>`;
}
// ── Карточка детектора: Мета-детектор (C28) ──
function metaOf(d){if(!META_DRAFT[d.id])return metaSaved(d);metaRebase(d);return META_DRAFT[d.id]}
function metaEdit(d){if(!META_DRAFT[d.id]){META_DRAFT[d.id]=metaSaved(d);META_BASE[d.id]=metaSaved(d)}else metaRebase(d);return META_DRAFT[d.id]}
function metaQ(id,i,v){const m=metaEdit(detNodeOf(id));m.metaQueries[+i]=v;metaQPaint(id);cardFootRefresh()}
// Ввод не перерисовывает окно: фокус остаётся в поле, меняются только счётчик и предупреждения
function metaQPaint(id){
  const m=metaOf(detNodeOf(id)),box=document.querySelector("[data-meta-q]");if(!box)return;
  const n=m.metaQueries.filter(x=>x.trim()).length;
  box.querySelector("[data-meta-n]").textContent=`${n} ${i18n("из")} 3`;
  box.querySelector("[data-meta-none]").hidden=n>0;
}
// Границы полей — как в Axxon One (документ lexiro 292352). Значение вне границ не принимается; при уходе из поля
// консоль ставит ближайшую границу
const META_LIM={metaThreshold:[0.05,100],metaFrames:[10,100],metaFps:[0.016,100],metaDiff:[0,100]};
function metaFix(id,key,el){const m=metaEdit(detNodeOf(id)),[a,b]=META_LIM[key];let v=+el.value;if(!Number.isFinite(v)||el.value==="")v=m[key];v=Math.min(b,Math.max(a,v));if(key==="metaFrames")v=Math.round(v);m[key]=v;el.value=v;cardFootRefresh()}
function metaSet(id,key,v){const m=metaEdit(detNodeOf(id));if(typeof META_DEF[key]==="boolean")m[key]=!m[key];else{v=+v;const L=META_LIM[key];if(Number.isFinite(v)&&(!L||v>=L[0]&&v<=L[1]))m[key]=key==="metaThreshold"?Math.round(v*100)/100:v}if(typeof META_DEF[key]==="boolean")gear();else{const o=document.querySelector(`[data-meta-out="${key}"]`);if(o)o.textContent=m[key]+(key==="metaThreshold"||key==="metaDiff"?"%":"");cardFootRefresh()}}
function metaSw(id,m,key,label,help,dis){
  const on=!!m[key];
  return`<div class="dw-f dw-arc-f${dis?" dis":""}"><label class="dw-swl"><span class="sw ${on?"on":""}${dis?" dis":""}" role="switch" aria-checked="${on}" aria-label="${i18n(label)}" ${dis?`aria-disabled="true"`:onEv("click",["metaSet",id,key,""])}></span>${i18n(label)}</label>${help?dwHelp(help):""}</div>`;
}
function metaRange(id,m,key,l,min,max,step,unit,help){
  return`<div class="dw-f"><label>${i18n(l)} <b data-meta-out="${key}">${m[key]}${unit}</b></label><input type="range" min="${min}" max="${max}" step="${step}" value="${m[key]}" ${onEv("input",["metaSet",id,key,onEv.value])}>${help?dwHelp(help):""}</div>`;
}
function metaNum(id,m,key,l,min,max,step,unit,help){
  return`<div class="dw-f dw-num"><label>${i18n(l)}</label><span class="dw-in"><input type="number" min="${min}" max="${max}" step="${step}" value="${m[key]}" ${onEv("input",["metaSet",id,key,onEv.value])} ${onEv("change",["metaFix",id,key,onEv.el])}><span>${i18n(unit)}</span></span>${help?dwHelp(help):""}</div>`;
}
function metaPanelHtml(d){
  const id=d.id,m=metaOf(d),n=m.metaQueries.filter(x=>x.trim()).length;
  const ex=["Упавший человек","Человек с собакой","Белая машина на пешеходном переходе, вид сверху"];
  const qs=m.metaQueries.map((v,i)=>`<div class="mq-row"><span class="mq-n">${i+1}</span><input type="text" spellcheck="true" maxlength="200" value="${escHtml(v)}" placeholder="${escHtml(i18n(ex[i]))}" aria-label="${i18n("Запрос")} ${i+1}" ${onEv("input",["metaQ",id,`${i}`,onEv.value])}></div>`).join("");
  const what=dwSec("Что искать",`<div data-meta-q>
    <p class="sub">${i18n("Детектор сравнивает кадр с текстом. Детектор сработает, когда кадр совпадёт с одним из запросов. Запрос можно написать на любом языке.")}</p>
    ${qs}
    <p class="sub mq-cnt">${i18n("Запросов")}: <b data-meta-n>${n} ${i18n("из")} 3</b></p>
    <div class="nt" data-meta-none ${n?"hidden":""}>${i18n("Без запроса детектор не создаст событий. Ввести хотя бы один запрос.")}</div>
    <details class="mq-tip"><summary>${i18n("Как написать запрос")}</summary><ol class="sub">
      <li>${i18n("Назвать объект: человек, машина, собака.")}</li><li>${i18n("Добавить главный признак: цвет, размер, позу.")}</li>
      <li>${i18n("Назвать окружение: дорога, комната, полка.")}</li><li>${i18n("Если нужно, указать ракурс: вид сверху.")}</li></ol>
      <p class="sub">${i18n("Пример")}: <i>${i18n("Женщина в чёрном платье")}</i></p></details></div>`);
  const when=dwSec("Условия срабатывания",
    metaRange(id,m,"metaThreshold","Совпадение с запросом не ниже",0.05,100,"any","%","Чем выше порог, тем точнее совпадение. Слабые совпадения детектор пропустит.")
    +metaNum(id,m,"metaFrames","Совпадение подряд не меньше",10,100,1,"кадров","Детектор сработает, когда столько кадров подряд совпадут с запросом.")
    +metaNum(id,m,"metaFps","Детектор проверяет",0.016,100,"any","кадров в секунду","Чем больше кадров, тем больше нагрузка на сервер."));
  const off=!m.metaSearch;
  const search=dwSec("Поиск по описаниям кадров",
    metaSw(id,m,"metaSearch","Сохранять описания кадров","Сервер сохранит текстовые описания кадров. Потом в архиве можно найти кадр по тексту, даже по запросу, которого здесь нет. Какие кадры пропускать, задают настройки ниже.")
    +`<div class="mq-sub${off?" off":""}">`+metaSw(id,m,"metaSkipSimilar","Пропускать похожие кадры","Сервер не сохранит описание кадра, если кадр похож на предыдущий.",off)
    +(off||!m.metaSkipSimilar?"":metaRange(id,m,"metaDiff","Кадр отличается от предыдущего больше чем на",0,100,1,"%","Чем больше значение, тем меньше описаний сохранит сервер."))+`</div>`);
  return what+when+search;
}
// ── Несовместимые семейства детекторов лиц (C29) ──
function faceClashHtml(d){
  const all=detAkClash(d.analyticsKind,d.id,true);if(!all.length)return"";
  const on=all.filter(x=>x.enabled!==false),me=d.enabled!==false;
  const links=all.map(x=>{const cam=find(x.id)?.p;return`<button type="button" class="lk" ${onEv("click",["pick",`${x.id}`])}>${escHtml(locName(x))}${cam?` · ${escHtml(locName(cam))}`:""}</button>${x.enabled===false?` <span class="sub">(${i18n("выключен")})</span>`:""}`}).join(", ");
  const other=i18n(DET_AK[all[0].analyticsKind]),mine=i18n(DET_AK[d.analyticsKind]);
  const head=me&&on.length?i18n("Детекторы не работают вместе"):!me&&on.length?i18n("Детектор нельзя включить"):i18n("Второй детектор нельзя включить");
  const body=`${i18n("На компьютер сервера можно установить только один пакет распознавания лиц. Поэтому на одном сервере детекторы")} «${mine}» ${i18n("и")} «${other}» ${i18n("не работают вместе.")}`;
  const fix=!me&&on.length?`${i18n("Чтобы включить этот детектор, сначала выключить или удалить детекторы")} «${other}».`:me&&on.length?`${i18n("Оставить одно семейство: выключить или удалить детекторы")} «${other}» ${i18n("или этот детектор.")}`:`${i18n("Детектор")} «${other}» ${i18n("сейчас не работает. Консоль не даст включить его, пока работает этот детектор.")}`;
  return`<div class="nt bk-warn fam-nt" role="status"><b>${head}</b><p>${body}</p><p>${fix}</p><p>${i18n("Детекторы")} «${other}»: ${links}</p></div>`;
}
// ── Карточка детектора: Записи списка: путь GET /units/{uid}/entries (контракт 0.42.0) ──
// Окно детектора: «Проверять по спискам» и какие списки (пусто — все списки своего вида)
function dwListsSecHtml(d){
  const lk=lstKindOfDet(d);if(!lk||!dwHas(d,"checkLists"))return"";
  const c=dwC(d),on=c.fine?.checkLists===true,sel=c.fine?.lists||[],ls=lstOf(lk,nodeDomainId(d)),id=d.id;
  const sw=`<div class="dw-f dw-lst-f" data-dw-fine="checkLists"><label class="dw-swl"><span class="sw ${on?"on":""}" role="switch" aria-checked="${on}" ${onEv("click",["dwListsSw",id])}></span>${i18n("Проверять по спискам")}</label>${dwHelp(lk==="platelist"?"Детектор сверяет каждый номер со списками номеров. Правило автоматизации реагирует на номер из списка или на номер не из списка.":"Детектор сверяет каждое лицо со списками лиц. Правило автоматизации реагирует на лицо из списка или на лицо не из списка.")}</div>`;
  if(!on)return dwSec("Проверка по спискам",sw);
  if(!lstStore.done)return dwSec("Проверка по спискам",sw+`<p class="sub">${i18n("Консоль читает списки…")}</p>`);
  if(!ls.length)return dwSec("Проверка по спискам",sw+`<p class="sub">${i18n("В домене нет списков этого вида. Списки создают в облаке, затем облако синхронизирует их с доменом.")}</p>`);
  const some=sel.length>0;
  const mode=`<div class="dw-f" data-dw-fine="lists"><label>${i18n("С какими списками сверять")}</label>
    <div class="dw-lst-mode"><label><input type="radio" name="dwlm-${escHtml(id)}" ${some?"":"checked"} ${onEv("change",["dwListsMode",id,"all"])}>${i18n(lk==="platelist"?"Со всеми списками номеров, и с новыми тоже":"Со всеми списками лиц, и с новыми тоже")} (${ls.length})</label>
    <label><input type="radio" name="dwlm-${escHtml(id)}" ${some?"checked":""} ${onEv("change",["dwListsMode",id,"some"])}>${i18n("Только с выбранными")}</label></div>
    ${some?dwListsPickHtml(id,lk,ls,sel):""}
    ${dwHelp(some?"Новый список из облака детектор не возьмёт, пока его не отметить здесь.":"Новый список из облака детектор возьмёт сам.")}</div>`;
  return dwSec("Проверка по спискам",sw+mode);
}
// Выбор из десятков списков: фильтр по имени, «Выбрано N из M», «Отметить найденные» и «Снять найденные».
// Фильтр прячет строки в окне сам, без перерисовки: курсор остаётся в поле
const dwLstQ={};
const dwLstHit=(u,q)=>!q||normText(u.name||u.uid).includes(normText(q).trim());
function dwListsPickHtml(id,lk,ls,sel){
  const q=dwLstQ[id]||"",hit=ls.filter(u=>dwLstHit(u,q)).length,many=ls.length>7;
  return`<div class="dw-lst-box" data-dwlst="${escHtml(id)}">
    ${many?`<div class="dw-lst-bar"><div class="sq lst-sq"><span class="sq-lead">${IC_FIND}</span><input type="text" value="${escHtml(q)}" placeholder="${i18n("Имя списка…")}" aria-label="${i18n("Найти список")}" autocomplete="off" ${onEv("input",["dwListsFilter",id,onEv.value])}></div>
      <button type="button" class="btn s" ${onEv("click",["dwListsMark",id,true])}>${i18n("Отметить найденные")}</button><button type="button" class="btn s" ${onEv("click",["dwListsMark",id,false])}>${i18n("Снять найденные")}</button></div>`:""}
    <div class="dw-lst-pick">${ls.map(u=>{const n=lstCount(u);return`<label data-lname="${escHtml(u.name||u.uid)}" ${dwLstHit(u,q)?"":"hidden"}><input type="checkbox" ${sel.includes(u.uid)?"checked":""} ${onEv("change",["dwListsPick",id,u.uid])}><span>${escHtml(u.name||u.uid)}<small>${lstNum(n)} ${i18n(plural(n,LST_T[lk].ent))}</small></span></label>`}).join("")}</div>
    <p class="sub dw-lst-cnt">${i18n("Выбрано")}: ${sel.length} ${i18n("из")} ${ls.length}<span data-dwlst-hit>${q?` · ${i18n("найдено")}: ${hit}`:""}</span></p>
  </div>`;
}
function dwListsFilter(id,v){
  dwLstQ[id]=v;const box=document.querySelector(`[data-dwlst="${CSS.escape(id)}"]`);if(!box)return;
  let n=0;box.querySelectorAll(".dw-lst-pick label").forEach(l=>{const ok=dwLstHit({name:l.dataset.lname},v);l.hidden=!ok;if(ok)n++});
  const h=box.querySelector("[data-dwlst-hit]");if(h)h.textContent=String(v||"").trim()?` · ${i18n("найдено")}: ${n}`:"";
}
function dwListsMark(id,on){
  const d=detNodeOf(id);if(!d||dwRoRefuse(id))return;const lk=lstKindOfDet(d),q=dwLstQ[id]||"";
  const hit=lstOf(lk,nodeDomainId(d)).filter(u=>dwLstHit(u,q)).map(u=>u.uid),cur=new Set(dwC(d).fine?.lists||[]);
  hit.forEach(u=>on?cur.add(u):cur.delete(u));
  dwFinePut(d,"lists",cur.size?[...cur]:null);gear();
}
function dwListsSw(id){const d=detNodeOf(id);if(!d||dwRoRefuse(id))return;const on=dwC(d).fine?.checkLists===true;dwFinePut(d,"checkLists",!on);if(on)dwFinePut(d,"lists",null);gear()}
// ── Карточка детектора: Внешний сервер распознавания в окне детектора лиц (F63) ──
// Биометрические данные (профиль vms.detector/1 1.17, пробел F233): переключатель в том же разделе — от него зависит,
// возьмёт ли мультикамерный трекер этот детектор источником. Нет поля у объекта — включено
function dwBioHtml(d){
  if(!dwHas(d,"biometricData"))return"";
  const x=DW_FINE.find(y=>y.f==="biometricData"),on=dwBioOn(d);
  return`<div class="dw-f" data-dw-fine="biometricData"><label class="dw-swl"><span class="sw ${on?"on":""}" role="switch" aria-checked="${on}" ${onEv("click",["dwBioSw",d.id])}></span>${i18n(x.l)}</label>${dwHelp(x.help)}</div>`;
}
function dwBioOn(d){return(dwC(d).fine?.biometricData??d.biometricData)!==false}
function dwBioSw(id){const d=detNodeOf(id);if(!d||dwRoRefuse(id))return;dwFinePut(d,"biometricData",!dwBioOn(d));gear()}
function dwExtRecSecHtml(d){
  if(!dwHas(d,"externalRecognizer"))return dwHas(d,"biometricData")?dwSec("Распознавание лиц",dwBioHtml(d)):"";
  const l=recExtList(d),cur=dwC(d).fine?.externalRecognizer||"";
  const x=DW_FINE.find(y=>y.f==="externalRecognizer"),at=` data-dw-fine="externalRecognizer"`;
  if(!l)return dwSec("Распознавание лиц",`<p class="sub">${i18n("Консоль читает внешние серверы распознавания…")}</p>`+dwBioHtml(d));
  const opts=[["",i18n("Встроенный распознаватель")],...l.map(r=>[r.id,r.name])];
  if(cur&&!l.some(r=>r.id===cur))opts.push([cur,recExtName(d,cur)]);
  return dwSec("Распознавание лиц",`<div class="dw-f"${at}><label>${i18n(x.l)}</label><select ${onEv("change",["dwExtRecSet",`${d.id}`,onEv.value])}>${opts.map(([v,t])=>`<option value="${escHtml(v)}" ${v===cur?"selected":""}>${escHtml(t)}</option>`).join("")}</select>${dwHelp(l.length?"Лица сверяет сервер распознавания, а не детектор. «Внешний распознаватель» добавляют на сервере в срезе «Детекторы».":"На сервере нет внешнего распознавателя. Добавьте его на сервере в срезе «Детекторы», чтобы выбрать здесь.")}</div>${dwBioHtml(d)}`);
}
function dwExtRecSet(id,v){const d=detNodeOf(id);if(!d||dwRoRefuse(id))return;dwFinePut(d,"externalRecognizer",v||null);gear()}
function dwListsMode(id,m){const d=detNodeOf(id);if(!d)return;const lk=lstKindOfDet(d),first=lstOf(lk,nodeDomainId(d))[0]?.uid;dwFinePut(d,"lists",m==="all"?null:first?[first]:null);gear()}
function dwListsPick(id,uid){
  const d=detNodeOf(id);if(!d)return;const cur=(dwC(d).fine?.lists||[]).slice(),i=cur.indexOf(uid);
  if(i>=0)cur.splice(i,1);else cur.push(uid);
  // Сняли последний: остаются «все списки своего вида» — так же сервер понимает пустой lists
  dwFinePut(d,"lists",cur.length?cur:null);gear();
}
// ── Карточка детектора: Тонкая настройка детектора и вход во «Все параметры» (пробел C1) ──
// Только во «Все параметры»: редкое для всех семейств
const DW_ALL_ONLY=[["labels","Метки серверов"],["alarmKinds","Что считать тревогой"],["params","Строка настроек детектора"]];
// Карточка входа во «Все параметры»: видна всегда, в одном месте — в конце столбца настроек
function dwAllCardHtml(d){
  const has=DW_ALL_ONLY.filter(([f])=>f==="alarmKinds"||!d.builtin).map(([,l])=>i18n(l).toLowerCase());
  const what=`${i18n("Форма «Все параметры» показывает")} ${has.join(", ")} ${i18n(detUnitSchema(d)?"и свойства этого вида детектора по схеме.":"и все свойства вида по схеме.")}`;
  return`<section class="dw-sec dw-all" data-dw-all><div class="dw-all-t"><b>${i18n("Все параметры детектора")}</b><p class="sub">${escHtml(what)} ${i18n("Это режим для опытных.")}</p></div>
    <button type="button" class="btn s" data-dw-all-go ${onEv("click",["dwAllGo",d.id,""])}>${lu("list",14)}${i18n("Все параметры")}</button></section>`;
}
// Переход во «Все параметры»: форма открывается, поле моргает (правило «Моргание при переходе по ссылке»)
function dwAllGo(id,f){
  formAllSet(true);
  if(!f)return accFlash(()=>[document.querySelector("[data-base-head]")].filter(Boolean));
  accFlash(()=>{const el=document.querySelector(`[data-dw-fine="${f}"],[data-sf="${f}"],[data-sf-ro="${f}"]`);return el?[el.closest(".dw-f,div")]:[]});
}
function dwPanelHtml(cam,d,k,c){
  const id=d.id,on=d.enabled!==false;
  const head=`<section class="dw-sec dw-head"><div class="dw-name"><input type="text" value="${escHtml(locName(d))}" aria-label="${i18n("Имя")}" readonly><div class="sw ${on?"on":""}" role="switch" aria-checked="${on}" aria-label="${i18n("Включён")}"${pfa(d,"enabled")} ${onEv("click",["detEnable",`${id}`])}></div></div>
    <p class="sub">${escHtml(i18n(DW_KINDS.find(x=>x[0]===k)?.[1]||detKindText(d,cam)))} · ${i18n(d.builtin?"на камере":"на сервере")}${cam?` · ${escHtml(locName(cam))}`:""}</p>
    <div class="dw-state" data-dw-st>${dwStateHtml(d)}</div></section>`;
  // Вкладки столбца: «Детектор», «Поддетекторы» (у видов с поддетекторами), «Автоматизация» — правила с детектором (в «Оборудовании»)
  const hasR=app==="hw",hasS=dwHasSubs(d);
  let ptab=dwPtab();if(ptab==="sub"&&!hasS||ptab==="rules"&&!hasR)ptab="det";
  if(ptab==="sub")dw.ptab="sub";// поддетектор открыли из дерева или «+»: «Все поддетекторы» вернёт к списку, а не на другую вкладку
  const tl=[["det","Детектор",""]];
  if(hasS)tl.push(["sub","Поддетекторы",`<span class="dw-sec-n">${c.subs.length}</span>`]);
  if(hasR)tl.push(["rules","Автоматизация",`<span class="dw-sec-n">${ruleUsersOfId(d.id).length}</span>`]);
  const tabs=tl.length>1?`<div class="tabs dw-ptabs" role="tablist">${tl.map(([v,l,x])=>`<button type="button" role="tab" class="tab${ptab===v?" on":""}" aria-selected="${ptab===v}" data-dw-ptab="${v}" ${onEv("click",["dwPtabSet",v])}>${i18n(l)}${x}</button>`).join("")}</div>`:"";
  if(ptab==="rules")return head+tabs+`<section class="dw-sec dw-rules">${ruleUsesCardHtml(d)}</section>`;
  // Пункт F122: у лиц и серверных семейств (позы, СИЗ, штрихкод) своя вкладка «Детектор», а поддетекторы — как у трекера
  if(hasS&&ptab==="sub"&&(k==="face"||k==="other"))return head+(k==="face"?faceClashHtml(d):"")+tabs+`<section class="dw-sec dw-subs-tab">${dwSubsHtml(id,k,c)}</section>`;
  // Условия срабатывания у семейства other — поля, которые схема даёт только ему (остановившийся объект: время остановки и ожидания)
  if(k==="other"){const zm=dwZm(d),wo=dwWhenList(cam,d,k,c);return head+tabs+(zm?dwSec(zm.sec,dwAreasHtml(id,k,c)):"")+(wo.length?dwSec("Условия срабатывания",wo.join("")):"")+dwSec("Параметры",detFieldsHtml(cam,d,"Имя"))+dwFineHtml(d,k)}
  if(k==="meta")return head+tabs+metaPanelHtml(d)+`<details class="dw-adv"><summary>${i18n("Дополнительно")}</summary><div class="dw-adv-b">${detFieldsHtml(cam,d,"Имя",true)}${cam?detServerNoteHtml(cam,d):""}</div></details>`;
  if(k==="people")return head+tabs+dwSec("Область и направления",dwPcHtml(d,c))+dwSec("Детектор",detFieldsHtml(cam,d,"Имя",true,true))+dwAllCardHtml(d);
  if(k==="water")return head+tabs+dwSec("Шкала и линии",dwWlHtml(d,c))+dwSec("Детектор",detFieldsHtml(cam,d,"Имя",true,true))+dwAllCardHtml(d);
  if(k==="visitors")return head+tabs+dwSec("Области",dwVcAreasHtml(d,c))+dwSec("Счёт людей в помещении",dwVcCountHtml(d,c))+dwSec("Детектор",detFieldsHtml(cam,d,"Имя",false,true))+dwAllCardHtml(d);
  if(k==="face")return head+faceClashHtml(d)+tabs+dwSec("Зоны детектирования",dwAreasHtml(id,k,c))+dwListsSecHtml(d)+dwExtRecSecHtml(d)+`<details class="dw-adv"><summary>${i18n("Дополнительно")}</summary><div class="dw-adv-b">${detFieldsHtml(cam,d,"Имя",true)}${cam?detServerNoteHtml(cam,d):""}</div></details>`;
  const what=(k==="linecross"||k==="neural")&&dwHas(d,"classes")?dwSec("Классы объектов",dwChips(id,["person","car","bike"],c.classes,"dwClass")+dwHelp("Детектор сработает только на объекты выбранных классов.")):"";
  const when=dwWhenList(cam,d,k,c),sensUi=dwSensUi(cam,d,k);
  const where=dwSec("Зоны детектирования",dwAreasHtml(id,k,c))+(DW_SIZE.has(k)&&dwHas(d,"objectSize")?dwSizeSec(id):"")+dwRodsSec(d,c)+dwHsSec(d,c),wh=when.length?dwSec("Условия срабатывания",when.join("")):"";
  const arcH=dwArcHtml(d,k,c);
  const nnH=nnSecHtml(d,k);
  // «Дополнительно» уступает «Тонкой настройке» семейства и карточке «Все параметры»
  // «Детектор»: имя, размещение, тип и чувствительность без ползунка — сразу, как было в «Дополнительно»
  const fine=dwSec("Детектор",detFieldsHtml(cam,d,"Имя",sensUi,true))+dwFineHtml(d,k)+dwAllCardHtml(d);
  const lstH=dwListsSecHtml(d);
  if(!hasS)return head+tabs+nnH+what+where+wh+lstH+arcH+fine;
  // Вкладки: настройки детектора отдельно от поддетекторов, столбец короче
  return head+tabs+(ptab==="det"?nnH+what+where+wh+lstH+arcH+fine:`<section class="dw-sec dw-subs-tab">${dwSubsHtml(id,k,c)}</section>`);
}
// ── Карточка детектора: Действия ──
function dwStart(){if(dw.raf)return;dw.last=performance.now();dw.raf=requestAnimationFrame(dwLoop)}
function dwLoop(ts){
  if(!dwRoot()){dw.raf=0;return}
  const dt=Math.min(.1,(ts-dw.last)/1000);dw.last=ts;
  if(!dw.freeze)dw.T+=dt*dw.tsp;
  dwPaintObj();dw.raf=requestAnimationFrame(dwLoop);
}
function dwTagHtml(){return dw.freeze?`${lu("pause",12)}${i18n("Стоп-кадр")}`:`<i class="dw-rec"></i>${i18n("Живое видео")}`}
function dwTool(t){dw.tool=dw.tool===t?null:t;dw.poly=null;dw.pt=null;gear()}
function dwLay(key){dw.lay[key]=!dw.lay[key];gear()}
function dwSelect(aid){dw.sel=dw.sel===aid?null:aid;dw.pt=null;gear()}
function dwAreaDel(id,aid){const c=dwC(detNodeOf(id));c.areas=c.areas.filter(a=>a.id!==aid);if(dw.pt?.b===`area:${aid}`)dw.pt=null;gear()}
function dwSubSet(id,sid,key,v,el){
  const s=dwSubOf(id,sid);if(v===""||v==null)return;v=Math.round(+v);if(!s||!Number.isFinite(v)||v<0)return;
  const typed=v;if(el&&el.min!==""&&v<+el.min)v=+el.min;if(el&&el.max!==""&&v>+el.max)v=+el.max;
  if(key.includes(".")){const[a,i]=key.split(".");s[a][+i]=v;if(a==="spd"&&s.spd[0]>s.spd[1])s.spd[+i?0:1]=v}else s[key]=v;
  // Поле не даёт число выше предела (схема, trackedObjectsMax): показывает предел
  if(el&&typed!==v&&el.dataset.dwMulti)el.value=v;
  if(key==="count"){dwRangeErr(s);dwCapNote(id,el,typed>v,s)}
  dwSoon();
}
function dwSubDir(id,sid,v){const s=dwSubOf(id,sid);if(s)s.dir=v;gear()}
function dwSubMode(id,sid,v){const s=dwSubOf(id,sid);if(s)s.mode=v;gear()}
function dwSubGrp(id,sid){const s=dwSubOf(id,sid);if(s)s.grp=!s.grp;dw.subAdv=true;gear()}
function dwSubName(id,sid,v){const s=dwSubOf(id,sid);if(!s)return;s.name=v;const b=dwRoot()?.querySelector(`[data-dw-sub="${CSS.escape(sid)}"] .dw-sub-t b`);if(b)b.textContent=v;dwSoon()}
// Пробелы F118–F120: что искать, свои исключения, поиск оставленных предметов у трекера
function dwSubLost(id,sid,v){const s=dwSubOf(id,sid);if(!s||dwRoRefuse(id))return;s.lost=v;gear()}
function dwSubXId(s,kd="subx"){const l=dwSubXList(s,kd),p=kd==="subi"?"i":"x";let n=1;while(l.some(x=>x.id===p+n))n++;return p+n}
// «Область» (subi) и «Исключение» (subx): кнопка включает рисование, ещё нажатие выключает
function dwSubInTool(id,sid){if(dwRoRefuse(id))return;if(dw.tool==="subi"&&dw.toolSub===sid){dw.tool=null;dw.poly=null;gear();return}dw.tool="subi";dw.toolSub=sid;dw.poly=null;dw.pt=null;dw.sel=null;gear()}
// Удалить область: 0 — первая (zone), её место занимает следующая; последнюю область удалить нельзя
function dwSubAreaDel(id,sid,i){
  const s=dwSubOf(id,sid);if(!s||dwRoRefuse(id)||!s.xin.length)return;
  // Первая область уходит — в zone встают точки и поля следующей (название, описание, передняя сторона…)
  if(i===0){const n=s.xin.shift();s.area.pts=n.pts;s.area.raw=dwZoneRaw(n.raw)}else s.xin.splice(i-1,1);
  dw.sel=null;dw.pt=null;gear();
}
function dwSubShow(id,sid){const s=dwSubOf(id,sid);if(!s||dwRoRefuse(id))return;s.show=!s.show;gear()}
function dwSubRMode(id,sid,v){const s=dwSubOf(id,sid);if(!s||dwRoRefuse(id))return;s.rmode=v;gear()}
// Ширина полосы, % кадра: 0–100 из схемы, шаг 0,5; пусто — поле ждёт ввода
function dwSubWidth(id,sid,v,el){
  const s=dwSubOf(id,sid);if(!s||v===""||v==null||dwRoRefuse(id))return;v=+v;if(!Number.isFinite(v))return;
  const L=dwSubLim(s,"width"),c=Math.min(L.max,Math.max(L.min,Math.round(v*2)/2));
  s.width=c;if(el&&c!==v)el.value=c;dwPaintGeo();dwSoon();
}
// Пробел F136: «до» — пусто (без верхней границы) или число в пределах схемы и trackedObjectsMax; начало выше конца — ошибка под полем
function dwSubMax(id,sid,v,el){
  const s=dwSubOf(id,sid);if(!s||dwRoRefuse(id))return;
  if(v===""||v==null)s.maxc=null;
  else{v=Math.round(+v);if(!Number.isFinite(v))return;const L=dwSubLim(s,"maxObjects"),hi=el&&el.max!==""?+el.max:L.max;const c=Math.min(hi,Math.max(L.min,v));s.maxc=c;if(el&&c!==v)el.value=c;dwCapNote(id,el,v>c,s)}
  dwRangeErr(s);dwSoon();
}
// Пробел F140: число выше предела детектора — поле ставит предел и говорит почему (выше предела схемы — только предел)
// Пояснение остаётся, пока в черновике число выше предела (пришло с сервера): «Уменьшить число до N»
function dwCapNote(id,el,over,s){
  const e=dwRoot()?.querySelector("[data-dw-cap-note]"),cap=dwSubCap(id);if(!e||cap==null)return;
  const set=over&&el&&+el.max===cap,still=!!s&&(s.count>cap||(s.maxc??0)>cap);
  e.hidden=!(set||still);if(set)e.textContent=dwCapPhrase(cap,false);else if(still)e.textContent=dwCapPhrase(cap,true);
}
function dwRangeErr(s){const e=dwRoot()?.querySelector("[data-dw-range-err]");if(e)e.hidden=!dwSubRangeBad(s)}
function dwSubExTool(id,sid){if(dwRoRefuse(id))return;if(dw.tool==="subx"&&dw.toolSub===sid){dw.tool=null;dw.poly=null;gear();return}dw.tool="subx";dw.toolSub=sid;dw.poly=null;dw.pt=null;dw.sel=null;gear()}
function dwSubExDel(id,sid,xid){const s=dwSubOf(id,sid);if(!s||dwRoRefuse(id))return;s.ex=s.ex.filter(x=>x.id!==xid);if(dw.sel===`subx:${sid}~${xid}`){dw.sel=null;dw.pt=null}gear()}
function dwUnattOn(id){const d=detNodeOf(id);if(!d||dwRoRefuse(id))return;dwFinePut(d,"detectUnattendedObjects",true);gear();toast("Консоль включила поиск оставленных предметов у трекера в черновике. Чтобы применить, нажать «Показать план», затем «Применить».")}
function dwSubClass(id,sid,cl){const s=dwSubOf(id,sid);if(!s)return;const i=s.classes.indexOf(cl);if(i<0)s.classes.push(cl);else s.classes.splice(i,1);gear()}
function dwSubSel(sid){dw.subSel=dw.subSel===sid?null:sid;dw.subAdv=false;if(/^sub[2xi]?:/.test(dw.sel||"")){dw.sel=null;dw.pt=null}dwSubToolDrop();gear();renderTree()}
function dwSubNewOpen(){dw.subNew=!dw.subNew;if(dw.subNew)dwSubOkLoad(sel);gear();if(dw.subNew)setTimeout(()=>dwRoot()?.querySelector(".dw-new-q")?.focus(),0)}
function dwSubAdd(id,kind){
  const c=dwC(detNodeOf(id)),n=c.subs.filter(s=>s.kind===kind).length+1,sid="s"+Date.now()%1e7;
  c.subs.push(dwSubNew(kind,`${i18n(DW_SUBN[kind])}${n>1?" "+n:""}`,sid));
  dw.subSel=sid;dw.subNew=false;dw.subAdv=false;gear();renderTree();
}
function dwSubFilter(v){
  const r=dwRoot()?.querySelector("[data-dw-new]");if(!r)return;
  const q=String(v||"").trim(),cs=[...r.querySelectorAll(".dw-new-c")];let n=0;
  cs.forEach(el=>{const on=matchesText(q,el.textContent);el.hidden=!on;if(on)n++;el.classList.remove("act");el.querySelector("b").innerHTML=hlText(el.dataset.nm,q)});
  cs.find(el=>!el.hidden)?.classList.add("act");
  r.querySelector("[data-dw-new-x]").textContent=n?`${i18n("Показано")} ${n} ${i18n("из")} ${cs.length}`:i18n("Ничего не найдено");
}
function dwSubKey(id,e){
  const r=dwRoot()?.querySelector("[data-dw-new]");if(!r)return;
  const els=[...r.querySelectorAll(".dw-new-c:not([hidden])")],i=els.findIndex(el=>el.classList.contains("act"));
  if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();if(!els.length)return;const j=Math.max(0,Math.min(els.length-1,i+(e.key==="ArrowDown"?1:-1)));els.forEach(el=>el.classList.remove("act"));els[j].classList.add("act");els[j].scrollIntoView({block:"nearest"})}
  else if(e.key==="Enter"){e.preventDefault();const el=els[i]||els[0];if(el)dwSubAdd(id,el.dataset.kind)}
  else if(e.key==="Escape"){e.preventDefault();dwSubNewOpen()}
}
function dwLand(){
  const r=dwRoot();if(!r)return;
  if(dw.zland){const key=dw.zland,el=r.querySelector(`[data-dw-zone="${CSS.escape(key)}"]`);dw.zland=null;
    if(el){const box=el.closest(".dw-right");
      // Двумя столбцами настройки прокручиваются сами; столбцы друг под другом — страницу не двигаем, чтобы кадр остался на месте
      if(box&&box.scrollHeight>box.clientHeight){const er=el.getBoundingClientRect(),br=box.getBoundingClientRect();if(er.top<br.top+8||er.bottom>br.bottom-8)box.scrollTop+=er.top-br.top-Math.max(8,(br.height-er.height)/3)}
      el.classList.remove("acc-flash");void el.offsetWidth;el.classList.add("acc-flash")}}
  if(dw.subNew){const q=r.querySelector(".dw-new-q");if(q&&document.activeElement!==q){q.scrollIntoView({block:"nearest"});q.focus()}}
  // Поддетектор по ссылке может прийти раньше своих свойств (dwSubsEnsure): вспышка ждёт, пока строка появится
  if(dw.subFlash&&dw.subSel){const el=r.querySelector(`[data-dw-sub="${CSS.escape(dw.subSel)}"]`);if(el||dwLoaded.has(sel))dw.subFlash=false;if(el){el.scrollIntoView({block:"nearest"});el.classList.remove("acc-flash");void el.offsetWidth;el.classList.add("acc-flash")}}
}
function dwDown(st,e){
  const d=dwD();if(!d||e.button)return;
  const c=dwC(d),p0=dwXY(st,e),h=e.target.dataset?.h,b=e.target.dataset?.b,mid=e.target.closest?.("[data-m]")?.dataset.m;if(!p0)return;
  let move=null,done=null,reSel=false;
  const subPick=(kd,id)=>{if(kd==="subx"||kd==="subi")id=String(id).split("~")[0];if(/^sub/.test(kd)&&dw.subSel!==id){dw.subSel=id;dw.subNew=false;reSel=true}};
  if(dw.tool){
    e.preventDefault();
    const tool=dw.tool;
    if(dw.poly){dwPolyClick(p0,e.detail);return}
    // «+ Многоугольник» (нейроклассификатор): первый щелчок ставит первую точку, без протяжки
    if(tool==="in"&&dwZm(d)?.rect==="pick"&&dw.zsh==="poly"){dw.poly={type:"in",pts:[p0]};dwPaintGeo();dwHintSet();return}
    if(tool==="subx"||tool==="subi"){
      const s=c.subs.find(x=>x.id===dw.toolSub);if(!s){dw.tool=null;gear();return}
      const L=dwSubXList(s,tool),x={id:dwSubXId(s,tool),pts:[p0,p0,p0,p0]};L.push(x);dw.sel=`${tool}:${s.id}~${x.id}`;
      move=q=>{x.pts=[[p0[0],p0[1]],[q[0],p0[1]],[q[0],q[1]],[p0[0],q[1]]]};
      done=()=>{if(Math.abs(x.pts[2][0]-p0[0])<.02||Math.abs(x.pts[2][1]-p0[1])<.02){L.splice(L.indexOf(x),1);dw.sel=null;if(dw.tool===tool)dw.poly={type:tool,sid:s.id,pts:[p0]}}};
    }
    else if(tool==="line"){const prev=c.line;c.line=[p0,p0];move=q=>{c.line=[p0,q]};done=()=>{if(Math.hypot(c.line[1][0]-p0[0],c.line[1][1]-p0[1])<.02){c.line=prev;if(dw.tool===tool)dw.poly={type:"line",pts:[p0]}}else dw.sel="line"}}
    else{
      // Без extraZones у вида det зона одна (zone): новая заменяет прежнюю
      const prev=c.areas.slice(),zm=dwZm(d),asRect=zm?.rect==="only"||zm?.rect==="pick"&&dw.zsh==="rect";
      if(tool==="in"&&(!dwHas(d,"extraZones")||zm?.one))c.areas=c.areas.filter(a=>a.type!=="in");
      const nIn=c.areas.filter(a=>a.type===tool).length+1,a={id:"a"+Date.now()%1e7,type:tool,n:nIn,pts:[p0,p0,p0,p0]};
      if(asRect)a.rect=true;
      if(zm?.area)a.ar=true;
      c.areas.push(a);dw.sel=a.id;dwVcNew(c,d,a);
      move=q=>{a.pts=[[p0[0],p0[1]],[q[0],p0[1]],[q[0],q[1]],[p0[0],q[1]]]};
      // Щелчок без протяжки начинает многоугольник: следующие щелчки ставят его точки (dwPolyClick). Прямоугольнику нужна протяжка
      done=()=>{if(Math.abs(a.pts[2][0]-p0[0])<.02||Math.abs(a.pts[2][1]-p0[1])<.02){c.areas=prev;dw.sel=null;if(asRect)toast("Протянуть мышью по кадру, чтобы нарисовать прямоугольник");else if(dw.tool===tool)dw.poly={type:tool,pts:[p0]}}else if(asRect)a.pts=dwRectPts(a.pts)};
    }
  }else if(mid){
    e.preventDefault();
    const[kd,id,i]=mid.split(":"),pts=dwPtsOf(c,kd,id);
    if(pts){const j=dwPtIns(pts,+i);if(j>=0){dwZoneFocus(kd,id);subPick(kd,id);dw.pt={b:`${kd}:${id}`,i:j};reSel=true;move=q=>{pts[j]=q}}}
  }else if((h||b)&&/^(rod|hs|pc|wl)(:|$)/.test(h||b)){
    // Прототип 144: рейки, рамка человека, область и лучи счётчика людей, шкала и линии уровня воды
    e.preventDefault();move=dwShapeMove(d,c,h,b,p0);reSel=true;
  }else if(h){
    e.preventDefault();
    const[kd,id,i]=h.split(":");
    if(kd==="area"||kd==="line"||kd==="sub"||kd==="sub2"||kd==="subx"||kd==="subi"){const was=dw.pt;if(dwZoneFocus(kd,id))reSel=true;dw.pt={b:`${kd}:${id}`,i:+i};if(!was||was.b!==dw.pt.b||was.i!==dw.pt.i)reSel=true}
    if(kd==="area"){const a=c.areas.find(x=>x.id===id);if(a)move=a.rect?q=>dwRectCorner(a.pts,+i,q):q=>{a.pts[+i]=q};if(a?.rect)done=()=>{a.pts=dwRectPts(a.pts);dw.pt=null}}
    else if(kd==="line")move=q=>{c.line[+i]=q};
    else if(kd==="cal"&&c.fine?.speedCalibArea){const a=dwCalCopy(c);move=q=>{a[+id]=q}}
    else if(kd==="sub"){const s=c.subs.find(x=>x.id===id);if(s)move=q=>{s.area.pts[+i]=q}}
    else if(kd==="sub2"){const s=c.subs.find(x=>x.id===id);if(s)move=q=>{s.area2.pts[+i]=q}}
    else if(kd==="subl"){const s=c.subs.find(x=>x.id===id);if(s)move=q=>{s.line[+i]=q}}
    else if(kd==="subx"||kd==="subi"){const{x}=dwSubX(c,id,kd);if(x)move=q=>{x.pts[+i]=q}}
    subPick(kd,id);
    // Угол рамки размера: значение — от 1 до 100 % кадра; минимум не выше максимума, как в полях (dwSet)
    if(kd==="min"||kd==="max"){const at=c[kd+"At"];move=q=>{
      const v=[Math.abs(q[0]-at[0])*2,at[1]-q[1]].map(x=>+Math.min(1,Math.max(.01,x)).toFixed(4));c[kd]=v;
      for(let i=0;i<2;i++){if(kd==="min"&&c.max[i]<v[i])c.max[i]=v[i];if(kd==="max"&&c.min[i]>v[i])c.min[i]=v[i]}}}
  }else if(b){
    e.preventDefault();
    const[kd,id]=b.split(":");
    subPick(kd,id);
    const pts=kd==="cal"?(c.fine?.speedCalibArea?dwCalCopy(c):null):kd==="area"?c.areas.find(x=>x.id===id)?.pts:kd==="sub"?c.subs.find(x=>x.id===id)?.area.pts:kd==="sub2"?c.subs.find(x=>x.id===id)?.area2?.pts:kd==="line"?c.line:kd==="subl"?c.subs.find(x=>x.id===id)?.line:kd==="subx"||kd==="subi"?dwSubX(c,id,kd).x?.pts:kd==="min"||kd==="max"?[c[kd+"At"]]:null;
    if((kd==="area"||kd==="line"||kd==="sub"||kd==="sub2"||kd==="subx"||kd==="subi")&&dwZoneFocus(kd,id))reSel=true;
    if(pts){const orig=pts.map(p=>p.slice());move=q=>{const dx=q[0]-p0[0],dy=q[1]-p0[1];orig.forEach((p,i)=>{pts[i][0]=+Math.min(1,Math.max(0,p[0]+dx)).toFixed(4);pts[i][1]=+Math.min(1,Math.max(0,p[1]+dy)).toFixed(4)})}}
    // Счётчик посетителей: щелчок внутри области без протяжки меняет области местами, как в Axxon One
    if(pts&&kd==="area"&&c.areas.find(x=>x.id===id)?.sec){const m0=move;let mv=false;move=q=>{if(Math.hypot((q[0]-p0[0])*DW_X,(q[1]-p0[1])*DW_Y)>1)mv=true;if(mv)m0(q)};done=()=>{if(!mv&&dwVcSwap(c)){dw.sel=null;dw.pt=null;reSel=true;toast("Консоль поменяла области местами")}}}
  }
  if(!dw.tool&&!mid&&!h&&!b&&(dw.sel||dw.pt)){dw.sel=null;dw.pt=null;reSel=true}
  if(!move){if(reSel){gear();renderTree()}return}
  dw.drag=true;
  const mm=ev=>{const q=st.isConnected&&dwD()===d?dwXY(st,ev):null;if(!q){up();return}move(q);dwPaintGeo();dwSoon()};
  const up=()=>{window.removeEventListener("mousemove",mm);window.removeEventListener("mouseup",up);dw.drag=false;done?.();if(dw.poly){dwPaintGeo();dwHintSet()}else if(dw.tool){dw.tool=null;gear()}else if(reSel){gear();renderTree()}else dwRefresh()};
  window.addEventListener("mousemove",mm);window.addEventListener("mouseup",up);
}
// Фокус зоны — dw.sel: id зоны детектора, «sub:<id>» или «sub2:<id>» — область поддетектора. Список точек видно только
// у зоны в фокусе. Щелчок по зоне на кадре ставит фокус и ведёт панель к хозяину зоны: детектору или поддетектору
function dwZKey(kd,id){return kd==="line"?"line":kd==="area"?id:kd==="sub"||kd==="sub2"||kd==="subx"||kd==="subi"?`${kd}:${id}`:null}
function dwZoneFocus(kd,id){
  const key=dwZKey(kd,id);let ch=false;
  if((kd==="area"||kd==="line")&&dwPtab()!=="det"){dw.subSel=null;dw.subNew=false;dw.ptab="det";if(key)dw.zland=key;ch=true}
  if(dw.sel===key)return ch;
  dw.sel=key;dw.pt=null;if(key)dw.zland=key;
  return true;
}
// Новая точка в середине стороны i; ответ — её номер или -1, если точек уже DW_PMAX
function dwPtIns(pts,i,at){
  const d=dwD(),c=d&&dwC(d);
  if(pts.length>=DW_PMAX){toast(c&&pts===c.line?"В линии не может быть больше 64 точек":"В зоне не может быть больше 64 точек");return-1}
  const p=pts[i],q=pts[(i+1)%pts.length],m=at||[(p[0]+q[0])/2,(p[1]+q[1])/2];
  pts.splice(i+1,0,[+m[0].toFixed(4),+m[1].toFixed(4)]);
  // Передняя сторона остаётся той же стороной: новая точка до неё сдвигает её номер
  const a=c?.areas.find(x=>x.pts===pts);if(a&&a.front!=null&&i<a.front)a.front++;
  return i+1;
}
function dwPtDel(kd,id,i){
  const d=dwD();if(!d||dw.sent[d.id])return;
  const pts=dwPtsOf(dwC(d),kd,id);if(!pts||!pts[i])return;
  if(kd==="line"&&pts.length<=2){toast("В линии должно быть не меньше двух точек. Чтобы нарисовать линию заново, нажать «Нарисовать линию заново»");return}
  if(kd!=="line"&&pts.length<=3){toast(dwKindOf(d)==="visitors"?"В области должно быть не меньше трёх точек":"В зоне должно быть не меньше трёх точек. Чтобы убрать зону, удалить её в разделе «Зоны»");return}
  if(kd==="area"&&dwC(d).areas.find(x=>x.id===id)?.rect){toast("У прямоугольника четыре угла: точку удалить нельзя");return}
  const n=pts.length;pts.splice(i,1);dw.pt=null;
  // Удалили точку передней стороны — стороны больше нет: зона остаётся без передней стороны, и консоль говорит об этом.
  // Точка до передней стороны — номер стороны на один меньше, сторона та же
  if(kd==="area"){const a=dwC(d).areas.find(x=>x.id===id);if(a&&a.front!=null){
    if(i===a.front||i===(a.front+1)%n){a.front=null;toast("Зона больше не имеет передней стороны: вы удалили точку этой стороны")}else if(i<a.front)a.front--}}
  gear();
}
// Правый щелчок: по точке — удалить её; по стороне зоны — добавить точку; при рисовании — убрать последнюю точку
function dwCtx(st,e){
  const d=dwD();if(!d)return;e.preventDefault();if(dw.sent[d.id])return;
  if(dw.poly){dwPolyUndo();return}
  if(dw.tool)return;
  const c=dwC(d),h=e.target.dataset?.h,mid=e.target.closest?.("[data-m]")?.dataset.m;
  if(h){const[kd,id,i]=h.split(":");if(dwPtsOf(c,kd,id))dwPtDel(kd,id,+i);return}
  if(mid){const[kd,id,i]=mid.split(":"),pts=dwPtsOf(c,kd,id);if(pts){const j=dwPtIns(pts,+i);if(j>=0){dwZoneFocus(kd,id);dw.pt={b:`${kd}:${id}`,i:j};gear()}}return}
  // Ближайшая сторона в пределах 2,5 единицы кадра (кадр — 160 × 90): сначала выбранная зона, потом остальные
  const q=dwXY(st,e);if(!q)return;
  const cand=[],fo=dwFocusKey(d,c);
  // Бледные зоны (не в фокусе чипов) правый щелчок не правит
  if(fo==="det")c.areas.forEach(a=>{if(!a.rect)cand.push(["area",a.id,a.pts,dw.sel===a.id])});
  // Линия детектора: стороны — только её отрезки, от последней точки к первой стороны нет
  if(fo==="det"&&c.line&&dwKindOf(d)==="linecross")cand.push(["line","L",c.line,dw.sel==="line",true]);
  const zs=(kd,sid)=>dw.sel===`${kd}:${sid}`;
  if(DW_SUBP.has(dwKindOf(d)))c.subs.forEach(s=>{if(!s.on)return;if(fo!=="subs"&&fo!==s.id)return;
    // У линии и полосы нет области — только свои исключения
    if(!dwSubLn(s)){cand.push(["sub",s.id,s.area.pts,zs("sub",s.id)]);if(s.kind==="a2a")cand.push(["sub2",s.id,s.area2.pts,zs("sub2",s.id)]);}
    (s.xin||[]).forEach(x=>cand.push(["subi",`${s.id}~${x.id}`,x.pts,zs("subi",`${s.id}~${x.id}`)]));
    (s.ex||[]).forEach(x=>cand.push(["subx",`${s.id}~${x.id}`,x.pts,zs("subx",`${s.id}~${x.id}`)]))});
  cand.sort((a,b)=>b[3]-a[3]);
  let best=null;
  for(const[kd,id,pts,,open]of cand){for(let i=0;i<pts.length-(open?1:0);i++){
    const a=pts[i],b=pts[(i+1)%pts.length],ax=a[0]*DW_X,ay=a[1]*DW_Y,bx=b[0]*DW_X,by=b[1]*DW_Y,px=q[0]*DW_X,py=q[1]*DW_Y;
    const L=(bx-ax)**2+(by-ay)**2||1,t=Math.max(0,Math.min(1,((px-ax)*(bx-ax)+(py-ay)*(by-ay))/L)),dx=ax+t*(bx-ax)-px,dy=ay+t*(by-ay)-py,dist=Math.hypot(dx,dy);
    if(dist<2.5&&(!best||dist<best.dist))best={kd,id,pts,i,dist,at:[(ax+t*(bx-ax))/DW_X,(ay+t*(by-ay))/DW_Y]};
  }if(best)break}
  if(!best)return;
  const j=dwPtIns(best.pts,best.i,best.at);if(j<0)return;
  dwZoneFocus(best.kd,best.id);const bsid=best.kd==="subx"||best.kd==="subi"?best.id.split("~")[0]:best.id;if(best.kd!=="area"&&best.kd!=="line"&&dw.subSel!==bsid){dw.subSel=bsid;dw.subNew=false}
  dw.pt={b:`${best.kd}:${best.id}`,i:j};
  gear();
}
// Сторона к курсору при рисовании многоугольника: onEv не слушает mousemove, поэтому слушатель — прямо на кадре
function dwHoverBind(){const st=dwRoot()?.querySelector(".dw-stage");if(st&&!st._dwHover){st._dwHover=true;st.addEventListener("mousemove",e=>dwHover(st,e))}}
function dwHover(st,e){if(!dw.poly)return;const q=dwXY(st,e);if(q){dw.poly.q=q;dwPaintGeo()}}
function dwHintSet(){const el=dwRoot()?.querySelector("[data-dw-hint]"),d=dwD();if(el&&d)el.textContent=i18n(dwHintText(dwKindOf(d),d))}
function dwPolyClick(p0,detail){
  const p=dw.poly;
  const near=(a,b)=>Math.hypot((a[0]-b[0])*DW_X,(a[1]-b[1])*DW_Y)<2.5;
  // Калибровка: ровно четыре разных угла; двойной щелчок области не замыкает
  if(p.type==="cal"){if(p.pts.some(q=>near(p0,q)))return;p.pts.push(p0);if(p.pts.length===4)dwCalClose();else{dwPaintGeo();dwHintSet()}return}
  if(detail>=2){dwPolyClose();return}
  if(p.type!=="line"&&p.pts.length>=3&&near(p0,p.pts[0])){dwPolyClose();return}
  if(near(p0,p.pts[p.pts.length-1]))return;
  if(p.pts.length>=DW_PMAX){toast(p.type==="line"?"В линии не может быть больше 64 точек":"В зоне не может быть больше 64 точек");return}
  p.pts.push(p0);dwPaintGeo();dwHintSet();
}
// Счётчик посетителей: новая область 1 или 2 заменяет прежнюю
function dwVcNew(c,d,a){if(dwKindOf(d)!=="visitors")return;a.sec=a.type==="s2"?2:1;c.areas=c.areas.filter(x=>x===a||x.sec!==a.sec)}
// Поменять области 1 и 2 местами: точки области 1 уходят в область 2 и обратно. false — области 2 нет
function dwVcSwap(c){const a=c.areas.find(x=>x.sec===1),b=c.areas.find(x=>x.sec===2);if(!a||!b)return false;[a.pts,b.pts]=[b.pts,a.pts];return true}
function dwVcSwapBtn(id){if(dwRoRefuse(id))return;if(dwVcSwap(dwC(detNodeOf(id)))){gear();toast("Консоль поменяла области местами")}}
function dwVcOn(id){if(dwRoRefuse(id))return;const c=dwC(detNodeOf(id));c.vc.on=!c.vc.on;gear()}
function dwVcSet(id,key,v,el){
  const c=dwC(detNodeOf(id));if(v===""||v==null)return;v=Math.round(+v);if(!Number.isFinite(v))return;
  if(el&&v<+el.min)v=+el.min;if(el&&v>+el.max)v=+el.max;c.vc[key]=v;dwSoon();
}
// Раздел «Области» счётчика: области 1 и 2 со списком точек, смена мест, рисование заново
function dwVcAreasHtml(d,c){
  const id=d.id,has2=dwHas(d,"zoneTo");
  const row=(sec,meta)=>{const a=c.areas.find(x=>x.sec===sec),col=sec===2?"var(--dw-s2)":"var(--dw-in)";
    if(!a)return`<div class="dw-ar"><span class="tw"></span><i class="dw-sw" style="background:${col}"></i><span class="dw-ar-n">${i18n("Область")} ${sec}</span><span class="sub">${i18n("нет")}</span><button type="button" class="btn s" ${onEv("click",["dwTool",sec===2?"s2":"in"])}>${lu("plus",14)}${i18n("Нарисовать")}</button></div>`;
    return`<div class="dw-ar${dw.sel===a.id?" sel":""}" data-dw-zone="${escHtml(a.id)}">${dwArToggle(dw.sel===a.id,["dwSelect",a.id],col,escHtml(dwAreaName(a)),`${i18n(meta)} · ${a.pts.length} ${i18n(plural(a.pts.length,"точка|точки|точек"))}`)}</div>${dw.sel===a.id?dwPtsHtml(id,"area",a.id,a.pts):""}`};
  const both=c.areas.some(x=>x.sec===1)&&c.areas.some(x=>x.sec===2);
  return row(1,"из области 1 в область 2 — выход")+(has2?row(2,"из области 2 в область 1 — вход"):"")
    +(has2&&!both?`<div class="nt dw-vc-n">${i18n("Нужны обе области. Без них детектор не считает посетителей.")}</div>`:"")
    +`<div class="dw-row"><button type="button" class="btn s"${both?"":` disabled data-tip="${i18n("Нужны обе области")}"`} ${onEv("click",["dwVcSwapBtn",id])}>${i18n("Поменять области местами")}</button></div>`
    +dwHelp("Когда посетитель переходит из области 1 в область 2, детектор создаёт событие «Посетитель вышел». Когда посетитель переходит из области 2 в область 1, детектор создаёт событие «Посетитель вошёл». Щелчок внутри области на кадре тоже меняет области местами.");
}
// Раздел «Счёт людей в помещении»: вход прибавляет единицу, выход отнимает; число выше порога — событие
function dwVcCountHtml(d,c){
  const id=d.id;if(!dwHas(d,"indoorCount"))return"";
  const num=(key,l,help)=>dwHas(d,key==="max"?"indoorMax":"indoorStart")?`<div class="dw-f dw-num"${pfa(d,key==="max"?"indoorMax":"indoorStart")}><label>${i18n(l)}</label><span class="dw-in"><input type="number" min="0" max="100000" value="${c.vc[key]}" ${onEv("input",["dwVcSet",id,key,onEv.value,onEv.el])}><span>${i18n("чел.")}</span></span>${help?dwHelp(help):""}</div>`:"";
  return`<div class="dw-f dw-arc-f"${pfa(d,"indoorCount")}><label class="dw-swl"><span class="sw ${c.vc.on?"on":""}" role="switch" aria-checked="${c.vc.on}" aria-label="${i18n("Считать людей в помещении")}" ${onEv("click",["dwVcOn",id])}></span>${i18n("Считать людей в помещении")}</label>${dwHelp("Вход прибавляет единицу к числу людей в помещении, выход отнимает единицу.")}</div>`
    +(c.vc.on?num("max","Порог людей в помещении","Если людей в помещении больше этого числа, детектор создаёт событие.")+num("start","Людей в помещении сейчас","Детектор начинает счёт с этого числа. После каждого изменения настроек детектора счёт начинается снова с этого числа."):"");
}
function dwPolyUndo(){dw.poly.pts.pop();if(!dw.poly.pts.length){dw.poly=null;dw.tool=null;gear();return}dwPaintGeo();dwHintSet()}
function dwCalClose(){
  const d=dwD(),p=dw.poly;if(!d||!p)return;
  dwFinePut(d,"speedCalibArea",p.pts.map(q=>q.slice()));
  dw.poly=null;dw.tool=null;gear();
}
// Перед протяжкой — своя копия точек: черновик не делит массив с сохранённым значением
function dwCalCopy(c){c.fine.speedCalibArea=c.fine.speedCalibArea.map(q=>q.slice());return c.fine.speedCalibArea}
function dwPolyClose(){
  const p=dw.poly,d=dwD();if(!p||!d)return;
  if(p.type==="cal"){if(p.pts.length===4)dwCalClose();else toast("Поставить четыре угла области");return}
  const c=dwC(d);
  if(p.type==="line"){if(p.pts.length<2){toast("Чтобы закончить линию, поставить не меньше двух точек");return}c.line=p.pts.map(q=>q.slice());dw.sel="line";dw.poly=null;dw.tool=null;dw.pt=null;gear();return}
  if(p.pts.length<3){toast("Чтобы замкнуть зону, поставить не меньше трёх точек");return}
  if(p.type==="subx"||p.type==="subi"){const s=c.subs.find(x=>x.id===p.sid);if(s){const x={id:dwSubXId(s,p.type),pts:p.pts.map(q=>q.slice())};dwSubXList(s,p.type).push(x);dw.sel=`${p.type}:${s.id}~${x.id}`}dw.poly=null;dw.tool=null;dw.pt=null;gear();return}
  if(p.type==="in"&&(!dwHas(d,"extraZones")||dwZm(d)?.one))c.areas=c.areas.filter(a=>a.type!=="in");
  const a={id:"a"+Date.now()%1e7,type:p.type,n:c.areas.filter(x=>x.type===p.type).length+1,pts:p.pts.map(q=>q.slice())};
  if(dwZm(d)?.area)a.ar=true;
  c.areas.push(a);dwVcNew(c,d,a);dw.sel=a.id;dw.poly=null;dw.tool=null;dw.pt=null;gear();
}
// Список точек выбранной зоны в разделе «Зоны»: поля X и Y в процентах кадра
function dwPtSet(id,kd,zid,i,ax,v){
  if(dwRoRefuse(id))return;
  const pts=dwPtsOf(dwC(detNodeOf(id)),kd,zid);if(!pts||!pts[i]||v===""||v==null)return;
  v=+v;if(!Number.isFinite(v))return;
  pts[i][+ax]=+(Math.min(100,Math.max(0,v))/100).toFixed(4);dw.pt={b:`${kd}:${zid}`,i};dwPaintGeo();dwSoon();
}
// Поле угла прямоугольника: противоположный угол стоит, соседние идут за введённым
function dwRcSet(id,zid,i,ax,v){
  if(dwRoRefuse(id))return;
  const a=dwC(detNodeOf(id)).areas.find(x=>x.id===zid);if(!a?.rect||v===""||v==null)return;
  v=+v;if(!Number.isFinite(v))return;
  const q=a.pts[i].slice();q[+ax]=Math.min(1,Math.max(0,v/100));
  dwRectCorner(a.pts,i,q);dw.pt={b:`area:${zid}`,i};dwPaintGeo();dwSoon();
}
function dwPtPick(id,kd,zid,i){const b=`${kd}:${zid}`;dw.pt=dw.pt&&dw.pt.b===b&&dw.pt.i===i?null:{b,i};gear()}
function dwPtDelBtn(id,kd,zid,i){dwPtDel(kd,zid,i)}
// «Добавить точку»: после выбранной точки этой зоны, иначе — на последней стороне
function dwPtAdd(id,kd,zid){
  if(dwRoRefuse(id)||dwC(detNodeOf(id)).areas.find(x=>x.id===zid)?.rect)return;
  const pts=dwPtsOf(dwC(detNodeOf(id)),kd,zid);if(!pts)return;
  const b=`${kd}:${zid}`;let i=dw.pt&&dw.pt.b===b?dw.pt.i:pts.length-1;
  // У линии нет стороны от последней точки к первой: новая точка — на последнем отрезке
  if(kd==="line"&&i>=pts.length-1)i=pts.length-2;
  const j=dwPtIns(pts,i);if(j<0)return;
  dw.pt={b,i:j};gear();
}
// Клавиши окна детектора: Enter замыкает многоугольник, Backspace убирает его последнюю точку, Delete удаляет выбранную точку
onListen(import.meta.url,window,"keydown",e=>{
  const d=dwRoot()?dwD():null;if(!d||dw.sent[d.id]||!(dw.poly||dw.pt))return;
  const t=e.target,typing=t&&(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  if(typing||dwLayerAbove())return;
  if(dw.poly){
    if(e.key==="Enter"){e.preventDefault();e.stopPropagation();dwPolyClose();return}
    if(e.key==="Backspace"){e.preventDefault();dwPolyUndo();return}
  }
  if(dw.pt&&(e.key==="Delete"||e.key==="Backspace")){e.preventDefault();const[kd,id]=dw.pt.b.split(":");dwPtDel(kd,id,dw.pt.i)}
},true);
// ── Карточка детектора: Срез «Детекторы»: главный объект — детектор ──
function detBackIsCam(cam){return slice!=="det"||detBackCam===cam?.id}
function detBack(){
  const cam=find(sel)?.p;
  if(cam&&detBackIsCam(cam))detToCam(cam.id);
  else{detBackSet(null);hwJumpFlashSet(true);detKindPick(dl.kind);hwJumpFlashSet(false)}
}
function detBackHtml(cam){
  if(dz||!cam)return"";
  const text=detBackIsCam(cam)?`${i18n("Детекторы камеры")} «${escHtml(locName(cam))}»`:dl.kind?`${i18n("Детекторы")}: ${escHtml(dl.kind)}`:i18n("Все детекторы");
  return`<button type="button" class="lk dl-back" ${onEv("click",["detBack"])}>${lu("chevron-left",14)}${text}</button>`;
}
// ── Карточка детектора: параметры детектора в окне (из js/folders.js) ──
// Параметры детектора: где работает, вид, чувствительность по диапазону шаблона, поток и настройки серверного
// noSensFld — чувствительность показывает окно детектора своим ползунком: поля здесь нет
// basic — только имя, размещение, тип и чувствительность: остальное в «Тонкой настройке» и «Все параметры»
function detFieldsHtml(cam,d,nameLb,noSensFld,basic){
  const opt=detOption(cam,d),draft=!hwVer.has(d.id),opts=cam?.detectorOptions||[];
  const place=draft&&opts.length?`<div><label>${i18n("Размещение")}</label><select ${onEv("change",["detPlace",`${cam.id}`,`${d.id}`,onEv.value])}><option value="" ${d.template?"":"selected"}>${i18n("Серверный")}</option>${opts.map(o=>`<option value="${escHtml(o.template)}" ${o.template===d.template?"selected":""}>${escHtml(i18n("Встроенный"))}: ${escHtml(o.name)}</option>`).join("")}</select></div>`
    :pfw(d,"builtin",fldRo("Размещение",i18n(d.builtin?"Встроенный":"Серверный")));
  // Прототип 144: вид вне списка типов (любой детектор с detectorKind: other — счётчики, уровень воды и другие семейства analyticsKind) — тип только для чтения,
  // иначе список показывает чужой тип, которого у детектора нет
  const kind=d.builtin?fldRo("Тип",detKindText(d,cam)):d.kind&&!DET_TYPES.includes(d.kind)?fldRo("Тип",detKindText(d,cam)):sl("Тип",DET_TYPES,d.kind||DET_TYPES[0]);
  const noSens=!!opt&&opt.sensitivityMin==null;
  const sens=noSens||noSensFld?"":pfw(d,"sensitivity",fld(opt?`Чувствительность`:"Чувствительность",d.sens||""));
  const streams=!d.builtin&&cam?pfw(d,"stream",sl("Поток",camStreams(cam).map(s=>s.id),d.stream||camStreams(cam)[0].id)):"";
  if(basic)return`<div class="g">${fld(nameLb,locName(d))}${place}${kind}${sens}</div>
    ${opt&&!noSens&&!noSensFld?`<p class="sub">${i18n("Чувствительность")}: ${opt.sensitivityMin}–${opt.sensitivityMax}</p>`:""}${cam?detServerNoteHtml(cam,d):""}`;
  return`<div class="g">${fld(nameLb,locName(d))}${place}${kind}${sens}${streams}</div>
    ${opt&&!noSens&&!noSensFld?`<p class="sub">${i18n("Чувствительность")}: ${opt.sensitivityMin}–${opt.sensitivityMax}</p>`:""}
    ${d.builtin?"":`<div style="margin-top:10px"${pfa(d,"params")}>${fld("Настройки детектора",d.params||"")}</div><div${pfa(d,"labels")}><label class="sub" style="display:block;margin-top:10px">${i18n("Метки серверов: где считать")}</label>${chipsHtml(refLabels,d.labels,"listToggle",`${d.id}`,"labels")}</div>`}
    <label class="sub" style="display:block;margin-top:10px">${i18n("Что считать тревогой")}</label>${chipsHtml(refEvents,d.alarmKinds,"listToggle",`${d.id}`,"alarmKinds")}
    <div class="ln ln-sw"${pfa(d,"enabled")}><div>${i18n("Включён")}</div><div class="sw ${d.enabled!==false?"on":""}" role="switch" aria-checked="${d.enabled!==false}" data-det-on="${escHtml(d.id)}" ${onEv("click",["detEnable",`${d.id}`])}></div></div>`;
}
function detEnable(id){
  const n=find(id)?.n;if(!n)return;
  const cl=n.enabled===false?detAkClash(n.analyticsKind,n.id):[];
  if(cl.length){toast(`${i18n("Консоль не включит детектор")}. ${detAkClashText(n.analyticsKind,cl)}`);return}
  if(n.enabled===false)delete n.enabled;else n.enabled=false;
  setD(true);gear();
}
// Новый детектор: на сервере или встроенный — из того, что умеет камера
function detPlace(camId,detId,v){
  const cam=find(camId)?.n,d=camDetectors(cam).find(x=>x.id===detId);if(!d)return;
  const o=(cam.detectorOptions||[]).find(x=>x.template===v);
  if(o){d.template=o.template;d.builtin=true;d.kind=DET_KIND_RU[o.kind]||o.kind;if(o.sensitivityMin==null)delete d.sens;else d.sens=String(o.sensitivityMin)}
  else{delete d.template;delete d.builtin;d.kind=DET_TYPES[0];d.sens="12"}
  setD(true);gear();
}
function detServerNoteHtml(cam,d){
  const sid=detServerId(cam,d),sv=sid?servers.find(x=>x.id===sid):null;
  if(d.builtin)return"";
  if(!sv)return`<p class="sub">${i18n("Система выберет сервер по меткам.")}</p>`;
  const g=serverGpu(sv);
  return`<p class="sub">${i18n("Считается на сервере")} <b>${escHtml(locName(sv))}</b>${g?` · <button class="lk" ${onEv("click",["goApp","hw"],["setSrvView","cam"],["pick",`${gpuId(sv.id)}`])}>${escHtml(g.model)} →</button>`:` · ${i18n("без видеоускорителя, расчёт на процессоре")}`}</p>`;
}
// ── Карточка детектора: редактор фигур кадра для мастера (frame.edit, frame.close) ──
// Мастер создания рисует и правит зоны по камерам теми же фигурами, что окно детектора: линия, зона, область, точки,
// «+» на сторонах, стрелки A и B. Состояние каждого редактора (выбранная фигура, точка, недорисованный многоугольник)
// лежит в этом файле, по id редактора; мастер хранит только готовые фигуры и получает их обратно через ed.change.
// ed: {id, figs:[{key,type:"in"|"ex"|"line",shape:"rect"|"polygon"|"line",points,name,dir}], draw:null|{key,type,shape},
//      change(key,fig|null), poly(n)}; прямоугольник в мастере — два угла, внутри редактора — четыре
const dwe=new Map();
const dweKI=v=>{const j=v.lastIndexOf(":");return[v.slice(0,j),+v.slice(j+1)]};
const dweFig=(s,key)=>s.ed.figs.find(f=>f.key===key);
// Внутренние точки фигуры: у прямоугольника четыре угла по порядку, у остальных — копия точек
function dweFigPts(f){return f.shape==="rect"?dwRectPts(f.points):f.points.map(p=>[p[0],p[1]])}
function dweIn(s,f){return s.live?.key===f.key?s.live.pts:dweFigPts(f)}
// Фигура в формате мастера: прямоугольник — два угла
function dweOut(f,pts){
  if(f.shape==="rect"){const r=dwRectPts(pts);return{shape:"rect",points:[r[0],r[2]]}}
  return{shape:f.shape,points:pts.map(p=>[p[0],p[1]])};
}
// Состояние для общих примитивов окна (dwLineSvg, dwHdSvg): выбранная фигура, точка, режим рисования
function dweSt(s){return{sel:s.sel,pt:s.pt?{b:s.pt.key,i:s.pt.i}:null,tool:s.ed.draw?1:null,noMid:true}}
function dweFigSvg(s,f,pts,S){
  const key=f.key;
  if(f.type==="line")return dwLineSvg(pts,f.dir||"off",key,"var(--dw-ln)",f.name,S);
  const ex=f.type==="ex",col=ex?"var(--dw-ex)":"var(--dw-in)",rect=f.shape==="rect",sel=s.sel===key;
  let h=`<polygon class="dw-a${ex?" ex":""}${sel?" sel":""}" data-b="${key}" points="${pts.map(dwP).join(" ")}"/>`;
  if(f.name){
    const top=pts.reduce((m,p)=>p[1]<m[1]||(p[1]===m[1]&&p[0]<m[0])?p:m,pts[0]);
    h+=`<text class="dw-tx" x="${(top[0]*DW_X+1.5).toFixed(1)}" y="${(top[1]*DW_Y+4).toFixed(1)}">${escHtml(f.name)}</text>`;
  }
  if(!s.ed.draw){
    if(sel&&!rect)h+=dwMidSvg(pts,key,col);
    pts.forEach((p,i)=>h+=dwHdSvg(key,i,p,col,1.7,S));
    if(sel&&!rect)h+=dwPtNumSvg(pts);
  }
  return h;
}
function dweGeoSvg(id){
  const s=dwe.get(id);if(!s)return"";
  const S=dweSt(s);let h="";
  // Фигуру, которую рисуют заново, не показываем: новая заменит её
  s.ed.figs.forEach(f=>{if(s.ed.draw?.key!==f.key)h+=dweFigSvg(s,f,dweIn(s,f),S)});
  if(s.tmp)h+=dweFigSvg(s,{key:s.tmp.key,type:s.tmp.type,shape:s.tmp.shape,name:""},s.tmp.pts,S);
  if(s.poly)h+=dwPolySvg(s);
  return h;
}
function dweRepaint(id){const g=document.querySelector(`[data-dwe="${CSS.escape(id)}"] [data-dwe-geo]`);if(g)g.innerHTML=dweGeoSvg(id)}
function dweHtml(n,ed){
  const s=dwe.get(ed.id)||{};dwe.set(ed.id,s);s.ed=ed;
  const dk=ed.draw?ed.draw.key+":"+ed.draw.shape:"";
  if(dk!==(s.dk||"")){s.poly=null;s.tmp=null}
  s.dk=dk;
  if(s.sel&&!ed.figs.some(f=>f.key===s.sel)){s.sel=null;s.pt=null}
  setTimeout(()=>dweHoverBind(ed.id),0);
  return`<svg class="zone-svg dw-ov dwe${ed.draw?" on":""}" data-zone="${escHtml(ed.id)}" data-dwe="${escHtml(ed.id)}" viewBox="0 0 ${DW_X} ${DW_Y}" preserveAspectRatio="none" ${onEv("mousedown",["dweDown",onEv.el,onEv.event,`${ed.id}`])} ${onEv("contextmenu",["dweCtx",onEv.el,onEv.event,`${ed.id}`])}>
    <defs><pattern id="dwHatch" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="1.2" height="3" fill="rgba(255,120,120,.55)"/></pattern></defs>
    <g data-dwe-geo>${dweGeoSvg(ed.id)}</g></svg>`;
}
// Протяжка: move(q) меняет рабочие точки, done(moved) вызывается один раз на отпускании кнопки
function dweDrag(st,id,p0,move,done){
  let mv=false;
  let seen=false;
  const mm=ev=>{seen=true;const q=st.isConnected?dwXY(st,ev):null;if(!q){up();return}
    if(Math.hypot((q[0]-p0[0])*DW_X,(q[1]-p0[1])*DW_Y)>.3)mv=true;
    move(q);dweRepaint(id)};
  // Точка отпускания кнопки — последняя точка протяжки, даже если mousemove туда не дошёл (после хотя бы одного mousemove:
  // щелчок без движения фигуру не сдвигает)
  const up=ev=>{window.removeEventListener("mousemove",mm);window.removeEventListener("mouseup",up);
    const q=ev?.type==="mouseup"&&seen&&st.isConnected?dwXY(st,ev):null;
    if(q){if(Math.hypot((q[0]-p0[0])*DW_X,(q[1]-p0[1])*DW_Y)>.3)mv=true;move(q)}
    done(mv)};
  window.addEventListener("mousemove",mm);window.addEventListener("mouseup",up);
}
function dweDown(st,e,id){
  const s=dwe.get(id);if(!s||e.button)return;
  const ed=s.ed,p0=dwXY(st,e);if(!p0)return;
  const h=e.target.dataset?.h,b=e.target.dataset?.b,mid=e.target.closest?.("[data-m]")?.dataset.m;
  if(ed.draw){
    e.preventDefault();
    if(s.poly){dwePolyClick(id,p0,e.detail);return}
    const dr=ed.draw;
    if(dr.shape==="polygon"){s.poly={type:dr.type==="ex"?"ex":"in",pts:[p0]};dweRepaint(id);ed.poly(1);return}
    const rect=dr.shape==="rect",mk=q=>rect?[[p0[0],p0[1]],[q[0],p0[1]],[q[0],q[1]],[p0[0],q[1]]]:[p0,q];
    s.tmp={key:dr.key,type:dr.type,shape:dr.shape,pts:mk(p0)};
    dweDrag(st,id,p0,q=>{s.tmp.pts=mk(q)},()=>{
      const pts=s.tmp.pts;s.tmp=null;
      const bad=rect?Math.abs(pts[2][0]-p0[0])<.02||Math.abs(pts[2][1]-p0[1])<.02:Math.hypot(pts[1][0]-p0[0],pts[1][1]-p0[1])<.02;
      if(bad){dweRepaint(id);if(rect)toast("Протянуть мышью по кадру, чтобы нарисовать прямоугольник");return}
      s.sel=dr.key;s.pt=null;
      ed.change(dr.key,rect?{shape:"rect",points:[[Math.min(p0[0],pts[2][0]),Math.min(p0[1],pts[2][1])],[Math.max(p0[0],pts[2][0]),Math.max(p0[1],pts[2][1])]]}:{shape:"line",points:pts});
      dweRepaint(id);
    });
    return;
  }
  // Захват фигуры: рабочая копия точек, на отпускании — ed.change, если фигура сдвинулась
  const grab=(f,pts,move,force)=>{
    e.preventDefault();
    s.live={key:f.key,pts};dweRepaint(id);
    dweDrag(st,id,p0,q=>move(q),mv=>{
      s.live=null;
      if(f.shape==="rect")s.pt=null;
      if(mv||force)ed.change(f.key,dweOut(f,pts));
      dweRepaint(id);
    });
  };
  if(mid){
    const[key,i]=dweKI(mid),f=dweFig(s,key);if(!f||f.shape!=="polygon")return;
    const pts=dweFigPts(f);
    if(pts.length>=DW_PMAX){e.preventDefault();toast("В зоне не может быть больше 64 точек");return}
    const p=pts[i],q=pts[(i+1)%pts.length];
    pts.splice(i+1,0,[+((p[0]+q[0])/2).toFixed(4),+((p[1]+q[1])/2).toFixed(4)]);
    s.sel=key;s.pt={key,i:i+1};
    grab(f,pts,r=>{pts[i+1]=r},true);return;
  }
  if(h){
    const[key,i]=dweKI(h),f=dweFig(s,key);if(!f)return;
    const pts=dweFigPts(f);
    s.sel=key;s.pt={key,i};
    grab(f,pts,f.shape==="rect"?r=>dwRectCorner(pts,i,r):r=>{pts[i]=r});return;
  }
  if(b){
    const f=dweFig(s,b);if(!f)return;
    const pts=dweFigPts(f),orig=pts.map(p=>p.slice());
    s.sel=b;s.pt=null;
    grab(f,pts,r=>{const dx=r[0]-p0[0],dy=r[1]-p0[1];orig.forEach((p,k)=>{pts[k]=[+Math.min(1,Math.max(0,p[0]+dx)).toFixed(4),+Math.min(1,Math.max(0,p[1]+dy)).toFixed(4)]})});return;
  }
  if(s.sel||s.pt){s.sel=null;s.pt=null;dweRepaint(id)}
}
function dwePolyClick(id,p0,detail){
  const s=dwe.get(id),p=s?.poly;if(!p)return;
  const near=(a,b)=>Math.hypot((a[0]-b[0])*DW_X,(a[1]-b[1])*DW_Y)<2.5;
  if(detail>=2){dweClose(id);return}
  if(p.pts.length>=3&&near(p0,p.pts[0])){dweClose(id);return}
  if(near(p0,p.pts[p.pts.length-1]))return;
  if(p.pts.length>=DW_PMAX){toast("В зоне не может быть больше 64 точек");return}
  p.pts.push(p0);dweRepaint(id);s.ed.poly(p.pts.length);
}
// Замкнуть многоугольник: кнопка мастера, Enter, двойной щелчок или щелчок в первую точку
function dweClose(id){
  const s=dwe.get(id),p=s?.poly;if(!p)return;
  if(p.pts.length<3){toast("Чтобы замкнуть зону, поставить не меньше трёх точек");return}
  const key=s.ed.draw?.key;if(!key)return;
  s.poly=null;s.sel=key;s.pt=null;s.ed.poly(0);
  s.ed.change(key,{shape:"polygon",points:p.pts.map(q=>[q[0],q[1]])});
  dweRepaint(id);
}
// Мастер закрыт или начат заново: состояние редакторов (выбранная точка, недорисованный многоугольник) больше не нужно
function dweDrop(id){if(id)dwe.delete(id);else dwe.clear()}
// Убрать последнюю точку недорисованного многоугольника
function dweUndo(id){
  const s=dwe.get(id);if(!s?.poly)return;
  s.poly.pts.pop();if(!s.poly.pts.length)s.poly=null;
  dweRepaint(id);s.ed.poly(s.poly?s.poly.pts.length:0);
}
function dweDel(id,key,i){
  const s=dwe.get(id),f=s&&dweFig(s,key);if(!f)return;
  if(f.shape==="rect"){toast("У прямоугольника четыре угла: точку удалить нельзя");return}
  if(f.shape==="line"){toast("В линии должно быть не меньше двух точек");return}
  if(f.points.length<=3){toast("В зоне должно быть не меньше трёх точек");return}
  const pts=dweFigPts(f);pts.splice(i,1);
  s.sel=key;s.pt=null;s.ed.change(key,dweOut(f,pts));dweRepaint(id);
}
// Новая точка после точки i; at — место на стороне (правый щелчок), без него — середина стороны
function dweIns(id,key,i,at){
  const s=dwe.get(id),f=s&&dweFig(s,key);if(!f||f.shape!=="polygon")return;
  const pts=dweFigPts(f);
  if(pts.length>=DW_PMAX){toast("В зоне не может быть больше 64 точек");return}
  const p=pts[i],q=pts[(i+1)%pts.length],m=at||[(p[0]+q[0])/2,(p[1]+q[1])/2];
  pts.splice(i+1,0,[+m[0].toFixed(4),+m[1].toFixed(4)]);
  s.sel=key;s.pt={key,i:i+1};s.ed.change(key,dweOut(f,pts));dweRepaint(id);
}
// Правый щелчок: при рисовании — убрать последнюю точку; по точке — удалить её; по «+» или по стороне зоны — добавить точку
function dweCtx(st,e,id){
  e.preventDefault();
  const s=dwe.get(id);if(!s)return;
  if(s.poly){dweUndo(id);return}
  if(s.ed.draw)return;
  const h=e.target.dataset?.h,mid=e.target.closest?.("[data-m]")?.dataset.m;
  if(h){const[key,i]=dweKI(h);dweDel(id,key,i);return}
  if(mid){const[key,i]=dweKI(mid);dweIns(id,key,i);return}
  // Ближайшая сторона в пределах 2,5 единицы кадра (кадр — 160 × 90): сначала выбранная зона, потом остальные
  const q=dwXY(st,e);if(!q)return;
  const cand=s.ed.figs.filter(f=>f.shape==="polygon").sort((a,b)=>(b.key===s.sel)-(a.key===s.sel));
  let best=null;
  for(const f of cand){for(let i=0;i<f.points.length;i++){
    const a=f.points[i],c=f.points[(i+1)%f.points.length],ax=a[0]*DW_X,ay=a[1]*DW_Y,bx=c[0]*DW_X,by=c[1]*DW_Y,px=q[0]*DW_X,py=q[1]*DW_Y;
    const L=(bx-ax)**2+(by-ay)**2||1,t=Math.max(0,Math.min(1,((px-ax)*(bx-ax)+(py-ay)*(by-ay))/L)),dist=Math.hypot(ax+t*(bx-ax)-px,ay+t*(by-ay)-py);
    if(dist<2.5&&(!best||dist<best.dist))best={key:f.key,i,dist,at:[(ax+t*(bx-ax))/DW_X,(ay+t*(by-ay))/DW_Y]};
  }if(best)break}
  if(best)dweIns(id,best.key,best.i,best.at);
}
// Сторона к курсору при рисовании многоугольника: onEv не слушает mousemove, поэтому слушатель — прямо на кадре
function dweHoverBind(id){
  const svg=document.querySelector(`[data-dwe="${CSS.escape(id)}"]`);
  if(svg&&!svg._dweHover){svg._dweHover=true;svg.addEventListener("mousemove",e=>{
    const s=dwe.get(id);if(!s?.poly)return;
    const q=dwXY(svg,e);if(q){s.poly.q=q;dweRepaint(id)}})}
}
// Клавиши мастера: Enter замыкает многоугольник (на кнопке Enter нажимает кнопку), Escape бросает недорисованный многоугольник,
// Backspace убирает его последнюю точку, Delete удаляет выбранную точку
onListen(import.meta.url,window,"keydown",e=>{
  const sv=document.querySelector("#bmodal.open [data-dwe]");if(!sv)return;
  const id=sv.dataset.dwe,s=dwe.get(id);if(!s||!(s.poly||s.pt))return;
  const t=e.target;if(t&&(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))return;
  if(s.poly){
    if(e.key==="Enter"&&!/^(BUTTON|A)$/.test(t?.tagName||"")){e.preventDefault();e.stopPropagation();dweClose(id);return}
    if(e.key==="Escape"){e.preventDefault();e.stopPropagation();s.poly=null;dweRepaint(id);s.ed.poly(0);return}
    if(e.key==="Backspace"){e.preventDefault();e.stopPropagation();dweUndo(id);return}
  }
  if(s.pt&&(e.key==="Delete"||e.key==="Backspace")){e.preventDefault();e.stopPropagation();dweDel(id,s.pt.key,s.pt.i)}
},true);
// ── Регистрация карточки (cardRegister, js/data-kinds.js) ──
cardRegister("vms.detector/1",{screen:"det",base:detFormBase,frame:{edit:dweHtml,close:dweClose,drop:dweDrop}});
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({detBack,detEnable,detPlace,dwAllGo,dwAreaDel,dwBioSw,dwCtx,dwDown,dwDrawOff,dweCtx,dweDown,dwExtRecSet,dwFocus,
  dwFocusNav,dwFreeze,dwGripDown,dwGripKey,dwGripReset,dwLay,dwLineMeta,dwListsFilter,dwListsMark,dwListsMode,
  dwListsPick,dwListsSw,dwPtAdd,dwPtDelBtn,dwPtPick,dwPtSet,dwRcSet,dwSelect,dwSizeGo,dwSubAdd,dwSubAreaDel,
  dwSubClass,dwSubDir,dwSubExDel,dwSubExTool,dwSubFilter,dwSubGrp,dwSubInTool,dwSubKey,dwSubLost,dwSubMax,dwSubMode,
  dwSubName,dwSubNewOpen,dwSubRMode,dwSubSel,dwSubSet,dwSubShow,dwSubSz,dwSubSzMode,dwSubWidth,dwSubZoneSel,dwTool,
  dwUnattOn,dwVcOn,dwVcSet,dwVcSwapBtn,dwZoneMeta,dwZTool,metaFix,metaQ,metaSet,nnBrowsed,nnCheck,nnCurFile,nnPath,
  nnPickA,nnProc,nnScan,nnSet});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,i18n,locName,lu,onEv,onListen,onReg,open,sel,slice,TW_OPEN,TW_SHUT} from "../js/boot.js";
import {can,cardRegister,DET_AK,DET_KIND_RU,detAkClash,detAkClashText,detSrvOf,hwVer,kindHasProp,kindProps,KINDS,
  nodeKind,servers,unitAction} from "../js/data-kinds.js";
import {detUnitSchema,formAllSet,kindFieldOff,pfa,pfw,problemText} from "../js/schema-forms.js";
import {detServerId,gpuId,nodeDomainId,serverGpu} from "../js/system-model.js";
import {cam,DET_TYPES,find,refEvents,refLabels} from "../js/automation-server.js";
import {cardFootRefresh} from "../js/drafts.js";
import {escHtml,hlText,matchesText,normText,setD,toast} from "../js/nav-toasts.js";
import {fld,fldRo,hwJumpFlashSet,renderTree,sl} from "../js/tree.js";
import {gear} from "../js/card-tabs.js";
import {plural} from "../js/pager.js";
import {IC_FIND} from "../js/tables.js";
import {camDetectors,detKindText,detNodeOf,detOption,detTitle} from "../js/folders.js";
import {detBackCam,detBackSet,detKindPick,detToCam,dl,dw,DW_FINE,DW_KINDS,DW_PMAX,DW_SIZE,DW_SUBC,DW_SUBN,DW_SUBP,
  DW_X,DW_Y,dwArcHtml,dwAreaName,dwBarHtml,dwC,dwCapPhrase,dwChips,dwD,dwDirHtml,dwEval,dwFineHtml,dwFinePut,
  dwFocusKey,dwGeoSvg,dwHas,dwHasSubs,dwHdSvg,dwHelp,dwHsSec,dwKindOf,dwLayerAbove,dwLineSvg,dwLoaded,dwMidSvg,
  dwNoMax,dwNoMin,dwP,dwPaintGeo,dwPaintObj,dwPcHtml,dwPolySvg,dwPrevHtml,dwPtab,dwPtabSet,dwPtNumSvg,dwPtsOf,
  dwRectCorner,dwRectPts,dwRefresh,dwRodsSec,dwRoot,dwRoRefuse,dwSceneSvg,dwSec,dwSensUi,dwShapeMove,dwSizeHtml,
  dwSoon,dwStateHtml,dwSubKindsOf,dwSubLn,dwSubNew,dwSubOf,dwSubOkLoad,dwSubRangeBad,dwSubsEnsure,dwSubToolDrop,
  dwSubUnits,dwSubX,dwSubXList,dwWhenList,dwWlHtml,dwXY,dwZm,dwZoneRaw,LST_T,lstCount,lstKindOfDet,lstNum,lstOf,
  lstStore,META_BASE,META_DEF,META_DRAFT,metaRebase,metaSaved,nn,NN_FILES,NN_PROC,NN_STDK,nnBase,nnD,nnFile,nnProblem,
  nnProcName,nnSlotOf,recExtList,recExtName} from "../js/detectors.js";
import {dz} from "../js/detector-wizard.js";
import {camStreams} from "../js/video.js";
import {chipsHtml} from "../js/server-props.js";
import {ruleUsersOfId,ruleUsesCardHtml} from "../js/rules.js";
import {accFlash,flashKeepFor} from "../js/access-roles.js";
import {spBtn} from "../js/storage.js";
import {serverNameOf} from "../js/bulk-ops.js";
export {detBack,detBackHtml,detBackIsCam,detEnable,detFieldsHtml,detFormBase,detPlace,detServerNoteHtml,detWindowHtml,
  DW_ALL_ONLY,DW_RW_KEY,dwAllCardHtml,dwAllGo,dwAreaDel,dwAreasHtml,dwArToggle,dwBioHtml,dwBioOn,dwBioSw,dwCalClose,
  dwCalCopy,dwCapNote,dwCtx,dwDown,dwDrawOff,dwe,dweClose,dweCtx,dweDel,dweDown,dweDrag,dweDrop,dweFig,dweFigPts,
  dweFigSvg,dweGeoSvg,dweHoverBind,dweHtml,dweIn,dweIns,dweKI,dweOut,dwePolyClick,dweRepaint,dweSt,dweUndo,
  dwExtRecSecHtml,dwExtRecSet,dwFocus,dwFocusHtml,dwFocusNav,dwFreeze,dwFreezeHtml,dwGripDown,dwGripKey,dwGripReset,
  dwHintSet,dwHintText,dwHover,dwHoverBind,dwLand,dwLay,dwLayHtml,dwLineMeta,dwListsFilter,dwListsMark,dwListsMode,
  dwListsPick,dwListsPickHtml,dwListsSecHtml,dwListsSw,dwLoop,dwLstHit,dwLstQ,dwNoPrev,dwPanelHtml,dwPolyClick,
  dwPolyClose,dwPolyUndo,dwPtAdd,dwPtDel,dwPtDelBtn,dwPtIns,dwPtPick,dwPtSet,dwPtsHtml,dwRangeErr,dwRcSet,dwRwAria,
  dwRwCss,dwRwNow,dwRwSet,dwSelect,dwSizeGo,dwSizeSec,dwStart,dwStubHtml,dwSubAdd,dwSubAreaDel,dwSubBodyHtml,dwSubCap,
  dwSubClass,dwSubDir,dwSubExDel,dwSubExOk,dwSubExTool,dwSubFilter,dwSubGrp,dwSubHas,dwSubInTool,dwSubKey,dwSubKinds,
  dwSubLim,dwSubLost,dwSubMax,dwSubMode,dwSubMultiHtml,dwSubName,dwSubNewHtml,dwSubNewOpen,dwSubPf,dwSubRMode,
  dwSubSel,dwSubSet,dwSubShow,dwSubsHtml,dwSubSizeHtml,dwSubSz,dwSubSzMode,dwSubSzOk,dwSubWidth,dwSubXId,dwSubXMax,
  dwSubZoneSel,dwSubZonesHtml,dwTagHtml,dwTool,dwToolsHtml,dwUnattOn,dwVcAreasHtml,dwVcCountHtml,dwVcNew,dwVcOn,
  dwVcSet,dwVcSwap,dwVcSwapBtn,dwZKey,dwZoneFocus,dwZoneFormHtml,dwZoneMeta,dwZoneTitleSet,dwZTool,faceClashHtml,
  META_LIM,metaEdit,metaFix,metaNum,metaOf,metaPanelHtml,metaQ,metaQPaint,metaRange,metaSet,metaSw,NN_DIR,nnBrowsed,
  nnCardHtml,nnCheck,nnCurFile,nnErrHtml,nnField,nnPath,nnPathHtml,nnPickA,nnProc,nnProcHtml,nnScan,nnSecHtml,nnSet,
  nnSrv,nnStdFile};
