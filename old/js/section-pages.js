// ── Своя страница раздела ──
// Раздел capabilities.sections с незнакомым кодом и своей страницей (AppSection.setupUi, контракт 0.67.0) — раздел консоли
// «sec:<код>»: кнопка на рельсе, страница в рамке вместо экрана, без дерева слева. Рамка и протокол — js/subsystem-pages.js,
// описание — api/SETUP-UI.md, «Страница раздела». Объекта и черновика у страницы нет
const SEC_APP="sec:";
// Раздел показывает свою страницу: код не занят экраном консоли, версия протокола знакома, система выдаёт адрес
function secPageOk(s,c){
  const su=s?.setupUi;
  return!!su&&typeof s.id==="string"&&!Object.values(APP_SECTION).includes(s.id)&&su.mode==="iframe"&&(su.protocol||SUI_PROTO)===SUI_PROTO&&c("openSectionSetupUi");
}
// Раздел консоли по описанию раздела системы
function secAppId(s){return SEC_APP+s.id}
// Описание раздела системы по разделу консоли «sec:<код>»; другой раздел или раздел уже не объявлен — null
function secOf(id){
  if(!String(id).startsWith(SEC_APP))return null;
  return(CAPS_SECTIONS||[]).find(s=>secPageOk(s,can)&&secAppId(s)===id)||null;
}
// Запись рельса, как у APPS_LIST. Незнакомый значок — значок по умолчанию
function secRail(id){const s=secOf(id);return s?{id,label:s.id,ic:IC[s.icon]?s.icon:"plugin"}:null}
// Панели дерева у раздела со страницей нет (.ws.one)
function secLayout(){document.getElementById("ws")?.classList.toggle("one",!!secOf(app))}
function secUI(){
  const f=suiFrame&&app===SEC_APP+suiFrame.section?suiFrame:null;
  const hd=mainHd("",escHtml(appLabel(app)),"",null);
  if(f?.state==="failed"){
    paintMain(`${hd}<div class="sc"><div class="nt err" data-sui-fail><div>${i18n("Страница раздела недоступна.")}</div>${f.why?`<div>${i18n("Причина")}: ${escHtml(f.why)}</div>`:""}<div style="margin-top:8px"><button type="button" class="btn s" data-sui-retry ${onEv("click",["suiRetry"])}>${i18n("Загрузить страницу снова")}</button></div></div></div>`);
    return;
  }
  const wait=f?.ready?"":`<span class="sub">${i18n("Консоль загружает страницу раздела…")}</span>`;
  paintMain(`${hd}<div class="sc"><div class="sui-slot" data-sui-slot style="height:${f?.h??SUI_H0}px">${wait}</div></div>`);
}
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,i18n,IC,onEv} from "./boot.js";
import {can} from "./data-kinds.js";
import {SUI_H0,SUI_PROTO,suiFrame} from "./subsystem-pages.js";
import {APP_SECTION,appLabel,CAPS_SECTIONS} from "./system-model.js";
import {escHtml,mainHd} from "./nav-toasts.js";
import {paintMain} from "./tree.js";
export {SEC_APP,secAppId,secLayout,secOf,secPageOk,secRail,secUI};
