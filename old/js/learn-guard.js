// ── Учебный режим: отказ показа ──────────────────────────────────────────────
// Первый тег набора и модуль без import: он выполняется раньше всех файлов. js/boot.js импортирует его первым: отказ
// (исключение) останавливает js/boot.js, а с ним — каждый файл, который зависит от js/boot.js, то есть всё ядро, карточки
// и пуск. Модуль ничего не берёт у других файлов: при его
// выполнении их значения ещё не готовы. Язык отказа — из адреса показа (lang=en ставит assets/tour.js, когда интерфейс
// не на русском), перевод — словарь assets/i18n-en.js: обычный скрипт, он выполнен раньше модулей.
// Тема — до всех файлов и до отказа: отказ рисуется в выбранной теме. Выбор запоминается (ключ кита kit-theme),
// кнопка — в шапке (js/boot.js)
try{const t=localStorage.getItem("kit-theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}
// Учебный режим (?demo, раздел «Обучение») идёт только на встроенном сервере и с отдельным хранилищем. Нет обучения в сборке,
// сервер показа не загрузился (в том числе из-за CSP) или localStorage не подменился (assets/tour.js) — отказ показа: страница
// дальше не выполняется, к API не обращается, учебные параметры не снимает и в рабочий режим сама не уходит. Выход — кнопкой
if(/[?&]demo\b/.test(location.search)&&!/[?&]selftest(-run)?\b/.test(location.search)){
  const why=!window.Tour?"nolearn":window.Tour.refused||(window.Tour.serverMissing()?"server":"");
  if(why){
    if(window.Tour)window.Tour.refused=why;
    learnRefuse(why);
    throw new Error(`Учебный режим: показ не запущен (${why})`);
  }
}
// Отказ показа поверх страницы. Код страницы до него не дошёл: только DOM, без onEv и без данных
function learnRefuse(why){
  const en=new URLSearchParams(location.search).get("lang")==="en",tr=s=>(en&&window.I18N_EN?.[s])||s;
  const say={storage:"Браузер не дал отделить учебные записи от ваших настроек и черновиков. Поэтому консоль не запустила показ.",
    server:"Консоль не загрузила учебный сервер. Показ работает только на учебных данных, поэтому консоль не запустила показ.",
    nolearn:"В этой консоли нет раздела «Обучение». Поэтому консоль не запустила показ."}[why]||"";
  const st=document.createElement("style");
  st.textContent=`.lrn-refuse{position:fixed;inset:0;z-index:100005;display:flex;align-items:center;justify-content:center;padding:16px;background:var(--bg,#0f1419);color:var(--tx,#e4e9ef);font:14px/1.45 Inter,"Segoe UI",sans-serif}
.lrn-refuse>div{max-width:520px;padding:20px 24px;border:1px solid var(--ln,#2d3743);border-radius:10px;background:var(--p,#1a2129)}
.lrn-refuse h1{margin:0 0 8px;font-size:18px}.lrn-refuse p{margin:0 0 12px}
.lrn-refuse button{font:inherit;font-weight:600;padding:6px 14px;border-radius:6px;border:1px solid currentColor;background:none;color:inherit;cursor:pointer}`;
  document.head.append(st);
  const box=document.createElement("div");box.className="lrn-refuse";box.id="learnRefused";box.dataset.why=why;box.setAttribute("role","alert");
  const pane=document.createElement("div"),h=document.createElement("h1"),p1=document.createElement("p"),p2=document.createElement("p"),b=document.createElement("button");
  h.textContent=tr("Показ не запущен");p1.textContent=tr(say);
  p2.textContent=tr("Настоящая система не изменилась. Консоль не обращалась к ней.");
  b.type="button";b.textContent=tr("Вернуться к работе");
  b.addEventListener("click",()=>{
    if(window.Tour){location.replace(window.Tour.exitUrl());return}
    const u=new URL(location.href);["tour","demo","play","all","demoFail"].forEach(k=>u.searchParams.delete(k));u.hash="";location.replace(u.href);
  });
  pane.append(h,p1,p2,b);box.append(pane);
  (document.body||document.documentElement).append(box);
}
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
export {learnRefuse};
