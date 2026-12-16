#!/usr/bin/env node
/* Снимки консоли на React и её прототипов с красными рамками вокруг нового (скилл gaps-area, шаг «Снимки»).
   Headless Chrome по CDP: свой чистый профиль на каждый запуск, весь экран, PNG, deviceScaleFactor 2 — снимок резкий.

   Запуск из корня репозитория:  SHOT_PORT=<порт> node tools/shot.mjs <plan.json> <папка-для-png>
   Страницу отдаёт стенд над сборкой сайта (скилл ui-walkthrough, раздел 2):
     cd webui && node tools/site.mjs dist/site      затем из корня:  node tools/serve_api.mjs <порт> --page
   SHOT_PORT — порт стенда, без неё 8765. Рабочих каталогов несколько — у каждого свой порт: на занятом может отвечать
   стенд другого каталога.
   Chrome — из переменной CHROME, иначе /Applications/Google Chrome.app/…/Google Chrome.
   Код выхода: 0 — все снимки сняты, 1 — страница не готова (ready=false) или js плана упал (ERR),
   2 — неверный запуск или прошло 10 минут.

   plan.json: {url, prelude?, ready?, shots:[{name, w, h, js}]}
     url      — адрес страницы; без «http» — от http://localhost:<SHOT_PORT или 8765>/. Прототип —
                "webui/dist/site/p/NN/index.html?api=http://localhost:<порт>", консоль — "webui/dist/site/index.html?api=…".
                Без ?api= страница берёт встроенный сервер. Можно сразу со ссылкой: "…#node=<uid>&tab=<вкладка>".
                Каждый снимок загружает страницу заново; данные стенда и неприменённые
                черновики между снимками одного запуска остаются.
     prelude  — JS перед каждым снимком (свои помощники плана).
     ready    — JS-условие готовности страницы. Обычно не нужно: по умолчанию — консоль открылась, дерево (если оно есть
                в разделе) со строками, ничего не грузится (aria-busy, надпись «Загрузка…»). Условие должно держаться 0,3 с подряд.
     shots[]  — name (имя файла), w×h (экран: 1366×680 — ноутбук, 1920×950 — большой), js — async-тело: открыть
                экран, довести до нужного состояния и вызвать __mk(...). Что вернёт js, то напечатается.
   Помощники на странице:
     __sl(ms)                 — пауза.
     __own(text, root?)       — видимый элемент, у которого СВОЙ текстовый узел содержит text. Ищи по нему, а не по
                                textContent: у строки со <small> внутри textContent склеен, и поиск попадает не туда.
     __open(uid, tab?)        — открыть карточку объекта ссылкой #node=<uid>&tab=<вкладка> и дождаться загрузки. uid —
                                из стенда (GET /units). Объекта нет или карточка не загрузилась за 10 с — ошибка.
     __calm(ms?)              — дождаться, пока на странице ничего не грузится; false — не дождались (10 с).
     __mk([[els, "подпись", clipSel?], …]) — красная рамка вокруг каждой группы элементов, подпись над ней. clipSel —
                                прокручиваемый предок: рамку режет по его краям. Рамка — только поверх, файл не меняется.
     __btn(text, root?, exact?) — видимая кнопка, вкладка или ссылка: текст равен text (exact) или начинается с него.
                                Кнопку с числом в скобках («Применить (3)») ищи с exact=false и полным началом
                                «Применить (» — иначе попадёт «Применить к другим…» из шапки.
     __card(title)            — блок карточки (.card) по началу заголовка.
     __to(el, off?)           — прокрутить el к верху его прокручиваемого предка, с отступом off.
     __edit(title)            — «Изменить» в блоке карточки title, если эта кнопка там есть; вернёт блок после перерисовки.
                                Поля большинства карточек на React правят сразу, без «Изменить».
     __plan()                 — «Показать план» в подвале карточки.
     __apply(ms?)             — «Применить (N)» в окне плана и пауза ms (по умолчанию 9000) на очередь.
     __report()               — отчёт последней операции (кнопка очереди в шапке): удачная операция сама его не открывает.
   Уроки пилота: прокрути строку дерева в вид до __mk; за открытым окном рамка ловит не тот элемент — бери уникальный
   текст окна; подписи двух рамок легли друг на друга — прокрути или раздели на два снимка. */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { APP_WAIT, inScope } from "./page_eval.mjs";

const [planPath, outDir] = process.argv.slice(2);
if (!planPath || !outDir) { console.error("Запуск: node tools/shot.mjs <plan.json> <папка-для-png>"); process.exit(2); }
const plan = JSON.parse(fs.readFileSync(planPath, "utf8"));
const port = process.env.SHOT_PORT || "8765";
if (!/^\d+$/.test(port)) { console.error("SHOT_PORT — номер порта, а не «" + port + "»"); process.exit(2); }
const url = /^https?:/.test(plan.url) ? plan.url : `http://localhost:${port}/` + plan.url.replace(/^\/+/, "");
fs.mkdirSync(outDir, { recursive: true });
const chrome = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PORT = 9800 + (process.pid % 150);
const prof = fs.mkdtempSync(path.join(os.tmpdir(), "consolem-shot-"));
// MacAppCodeSignClone — без клона Chrome на каждый запуск (tools/headless.py, NO_CLONE)
const proc = spawn(chrome, ["--headless=new", "--disable-features=MacAppCodeSignClone", "--disable-gpu", "--no-first-run", "--no-sandbox", `--user-data-dir=${prof}`, "--window-size=1920,1080", "--hide-scrollbars", `--remote-debugging-port=${PORT}`, "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const done = (code) => { proc.kill(); try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {} process.exit(code); };
const kill = setTimeout(() => { console.log("TIMEOUT: 10 мин"); done(2); }, 10 * 60 * 1000);
let page;
for (let i = 0; i < 80 && !page; i++) { try { page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === "page"); } catch (e) {} if (!page) await sleep(250); }
if (!page) { console.log("Chrome не открыл страницу отладки"); done(1); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const wait = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) (wait.get(m.id)(m), wait.delete(m.id)); };
const cmd = (method, params = {}) => new Promise((r) => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (x) => { const m = await cmd("Runtime.evaluate", { expression: inScope(x), awaitPromise: true, returnByValue: true }); if (m.result?.exceptionDetails) return "ERR " + (m.result.exceptionDetails.exception?.description || m.result.exceptionDetails.text); return m.result?.result?.value; };
await cmd("Page.enable"); await cmd("Runtime.enable");
// Что-то ещё грузится: aria-busy или видимая надпись «Загрузка…» (common.loading), у списков есть только она
const BUSY = "(!!document.querySelector('#root [aria-busy=true]')||[...document.querySelectorAll('#root *')].some(e=>!e.childElementCount&&e.offsetParent&&/^(Загрузка|Loading)…/.test(e.textContent.trim())))";
const HELP = `window.__sl=ms=>new Promise(r=>setTimeout(r,ms));
window.__own=(t,root=document)=>{for(const e of root.querySelectorAll('body *')){if(!e.offsetParent)continue;for(const n of e.childNodes)if(n.nodeType===3&&n.textContent.includes(t))return e}return null};
window.__calm=async(ms=10000)=>{for(let t=0,n=0;t<ms;t+=100){await __sl(100);n=${BUSY}?0:n+1;if(n>=3)return true}return false};
window.__open=async(id,tab)=>{const dialogs=()=>document.querySelectorAll('[role=dialog],[role=alertdialog]').length,before=dialogs();history.replaceState(history.state,'',location.pathname+location.search);location.hash=new URLSearchParams({node:id,...(tab&&{tab})});if(!await __calm())throw new Error('карточка '+id+' не загрузилась');if(dialogs()>before)throw new Error('карточка '+id+' не открылась: консоль задала вопрос о несохранённом');const no=document.querySelector('#root .sc>.nt.err:only-child');if(no)throw new Error('карточка '+id+': '+no.textContent.trim());await __sl(500)};
window.__btn=(t,r=document,exact)=>[...r.querySelectorAll('button,[role=tab],[role=radio],a')].find(b=>b.offsetParent&&(exact?b.textContent.trim()===t:b.textContent.trim().startsWith(t)));
window.__card=t=>{const h=[...document.querySelectorAll('.ch')].find(x=>x.textContent.trim().startsWith(t));return h&&h.closest('.card')};
window.__to=async(e,off=10)=>{if(!e)return;e.scrollIntoView({block:'start'});let s=e.parentElement;while(s&&s.scrollHeight<=s.clientHeight)s=s.parentElement;if(s)s.scrollTop-=off;await __sl(500)};
window.__edit=async t=>{const c=__card(t);const b=c&&__btn('Изменить',c,true);if(b)b.click();await __sl(1200);return __card(t)};
window.__plan=async()=>{const b=__btn('Показать план');if(b)b.click();await __sl(1500)};
window.__apply=async(ms=9000)=>{const b=__btn('Применить (');if(b)b.click();await __sl(ms)};
window.__report=async()=>{const b=document.querySelector('#hdStatus .rs-btn')||__btn('Отчёт',document,true);if(b)b.click();await __sl(1500)};
window.__mk=(groups)=>{document.querySelectorAll('.__mk').forEach(e=>e.remove());let n=0;for(const [els,label,clipSel] of groups){const rs=(els||[]).filter(Boolean).map(e=>e.getBoundingClientRect()).filter(r=>r.width);if(!rs.length)continue;let x=Math.min(...rs.map(r=>r.left))-5,x2=Math.max(...rs.map(r=>r.right))+5,y=Math.min(...rs.map(r=>r.top))-5,y2=Math.max(...rs.map(r=>r.bottom))+5;const sc=els.map(e=>e&&e.closest&&e.closest(clipSel||'.dev-wrap-scroll')).find(Boolean);if(sc){const c=sc.getBoundingClientRect();y=Math.max(y,c.top+1);y2=Math.min(y2,c.bottom-1)}const d=document.createElement('div');d.className='__mk';d.style.cssText='position:fixed;left:'+x+'px;top:'+y+'px;width:'+(x2-x)+'px;height:'+(y2-y)+'px;border:3px solid #e00;border-radius:6px;z-index:2147483647;pointer-events:none';const l=document.createElement('div');l.textContent=label;l.style.cssText='position:absolute;right:-3px;'+(y>30?'top:-24px':'bottom:-24px')+';background:#e00;color:#fff;font:600 13px system-ui;padding:3px 7px;border-radius:4px;white-space:nowrap';d.appendChild(l);document.body.appendChild(d);n++}return 'рамок: '+n};`;
// Консоль открылась (рейка разделов), дерево со строками, ничего не грузится. Раздел без дерева ждёт только последнего
const READY = plan.ready || `document.querySelector('#root nav')&&!${BUSY}&&(!document.querySelector('#root [role=tree]')||document.querySelector('#root [role=treeitem]'))`;
let bad = 0;
for (const s of plan.shots) {
  await cmd("Emulation.setDeviceMetricsOverride", { width: s.w, height: s.h, deviceScaleFactor: 2, mobile: false });
  // Тот же адрес со ссылкой (#node=…) — переход внутри страницы, loaderId в ответе нет: перезагружаем сами
  if (!(await cmd("Page.navigate", { url })).result?.loaderId) await cmd("Page.reload");
  await sleep(500);
  await ev(APP_WAIT);
  const ready = await ev(`new Promise(r=>{let n=0;const t=setInterval(()=>{let ok=false;try{ok=!!(${READY})}catch(e){}n=ok?n+1:0;if(n>3){clearInterval(t);r(true)}},100);setTimeout(()=>{clearInterval(t);r(false)},20000)})`);
  const prelude = await ev(HELP + (plan.prelude || ""));
  if (String(prelude).startsWith("ERR")) { bad++; console.log(`${s.name}: prelude ${prelude}`); }
  const res = await ev(`(async()=>{${s.js}})()`);
  await sleep(700);
  const png = (await cmd("Page.captureScreenshot", { format: "png" })).result.data;
  const f = path.join(outDir, s.name + ".png");
  fs.writeFileSync(f, Buffer.from(png, "base64"));
  if (ready !== true || String(res).startsWith("ERR")) bad++;
  console.log(`${s.name}: ready=${ready} js=${JSON.stringify(res)} -> ${f}`);
}
clearTimeout(kill); done(bad ? 1 : 0);
