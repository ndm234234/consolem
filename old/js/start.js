// ── Пуск ──
// Последний файл набора: его имён не берёт никто (tools/check_set.py), поэтому у ES-модулей он выполнится после
// всех файлов, которые зовёт, — как сейчас после всех тегов (docs/esm-plan.md, шаг 3)
// Старт: данные с сервера, затем первая отрисовка. Раскрыто — по treeOpenDefault (небольшие домены и домен
// открытого объекта) и то, что человек раскрыл раньше (TREE_OPEN_LS). Сначала — то, что файлы отложили до старта (onStart).
startRun();
window.appReady=capsLoad().then(()=>Promise.all([hwLoad(),appLoad()])).then(autoLoad).then(async()=>{
  selSet(domains[0]?.id||null);appSel.srvs=sel;
  // Короткое дерево при первом входе; дальше — как оставил пользователь.
  treeOpenLoad();
  treeOpenRestore();
  // «Доступ»: пользователей много — их ветка начинается свёрнутой (у веток acc-x: open — свёрнута); корни папок раскрыты
  open.add("acc-x:users");
  domains.forEach(d=>open.add("accg:"+d.id));
  apiStreamSet(API.subscribe(apiOnEvent,apiReload));
  await treeNeed();
  syncLocalePack();applyStaticUi();
  if(!applyDeepLink()){resetTreeSel(sel);paint();}
  if(!window.Tour?.demo)await draftRestore().catch(e=>console.warn("draftRestore",e));
  window.appReadyDone=true;promptsMount();asstLoad();
  // Старт уже на пределе запросов (tools/check_scale.py): вопросы читаются сразу после него, поток к этому моменту подключён
  setTimeout(promptsLoad,0);
}).catch(e=>{
  document.body.insertAdjacentHTML("afterbegin",`<div class="nt bk-warn" style="margin:16px">${i18n("Сервер не ответил")}: ${escHtml(e?.problem?.message||e?.message||String(e))}</div>`);
});
// ?selftest — самопроверка прототипа через API (tests/selftest.js); ?selftest-run=… — страница одного её сценария
if(/[?&]selftest(-run)?\b/.test(location.search)){const s=document.createElement("script");s.src="tests/selftest.js";document.body.appendChild(s)}
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {applyStaticUi,i18n,open,sel,selSet,startRun,syncLocalePack} from "./boot.js";
import {API,capsLoad,domains} from "./data-kinds.js";
import {apiOnEvent,apiReload,hwLoad} from "./schema-forms.js";
import {appLoad} from "./system-model.js";
import {autoLoad} from "./automation-server.js";
import {draftRestore} from "./drafts.js";
import {applyDeepLink} from "./net-poll.js";
import {appSel,escHtml} from "./nav-toasts.js";
import {apiStreamSet,treeNeed,treeOpenLoad,treeOpenRestore} from "./tree.js";
import {resetTreeSel} from "./tree-rows.js";
import {paint} from "./paint.js";
import {asstLoad,promptsLoad,promptsMount} from "./assistant.js";
