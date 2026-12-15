// ── Перерисовка страницы и ширина панели дерева ──
// paintTreeSoon — то же, что paint, но дерево просит кадр (renderTreeSoon): событие потока об открытом объекте
// перерисовывает карточку сразу, а дерево — вместе с прочими событиями пачки
let paintTreeLater=false;
function paintTreeSoon(){paintTreeLater=true;try{paint()}finally{paintTreeLater=false}}
function paint(){secLayout();if(xpZoom&&(app!=="sys"||sys!=="export"))xpZoomClose();ruleIdxDrop();renderRail();syncGoInput();if(_lastApp!==app){aside();_lastAppSet(app)}else if(paintTreeLater)renderTreeSoon();else renderTree();syncDomainChrome();renderFavs();hdModePaint();
  const ui={hw:gear,dev:gear,srvs:gear,rules:rulesUI,acc:accUI,sys:sysUI,log:logUI,exp:expUI,learn:learnUI};
  (appsShown().length?secOf(app)?secUI:ui[app]||gear:appsNoneUI)();
  pjaHdSync();
  syncHeaderLoad();
}
function upd(){paint()}
const rsz=document.getElementById("rsz");let asideDrag=false;
rsz.onmousedown=e=>{asideDrag=true;rsz.classList.add("on");e.preventDefault()};
window.onmousemove=e=>{if(!asideDrag)return;
  const left=document.getElementById("aside")?.getBoundingClientRect().left||0;
  setAsideWidth(e.clientX-left,false);if(filtPop)placeFiltPop();if(domainPop)placeDomainPop()};
window.onmouseup=()=>{if(asideDrag)setAsideWidth(asideW,true);asideDrag=false;rsz.classList.remove("on")};
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({upd});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {_lastApp,_lastAppSet,app,asideW,domainPop,filtPop,onReg,setAsideWidth,sys} from "./boot.js";
import {secLayout,secOf,secUI} from "./section-pages.js";
import {appsNoneUI,appsShown} from "./system-model.js";
import {aside,placeDomainPop,placeFiltPop,renderRail,syncGoInput,syncHeaderLoad} from "./nav-toasts.js";
import {renderFavs,renderTree,renderTreeSoon,syncDomainChrome} from "./tree.js";
import {xpZoom,xpZoomClose} from "./export-template.js";
import {learnUI} from "./learn.js";
import {gear} from "./card-tabs.js";
import {expUI} from "./video.js";
import {ruleIdxDrop,rulesUI} from "./rules.js";
import {hdModePaint} from "./schedules-modes.js";
import {accUI} from "./access-roles.js";
import {sysUI} from "./system-pages.js";
import {logUI,pjaHdSync} from "./journal.js";
export {asideDrag,paint,paintTreeLater,paintTreeSoon,rsz,upd};
