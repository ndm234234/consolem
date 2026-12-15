// ── Камера: общее ядра рядом с карточкой камеры ──
// Карточка камеры (вкладки, черновик, PTZ, маска, надписи) — в cards/vms.camera.js. Здесь — то, что зовёт и ядро:
// группы драйвера, помощники шрифтов, цвета, пресетов правила, источника событий.
const PTZ_DRV_GROUP="group.camera.ptz",WASH_DRV_GROUP="group.camera.ptz.washWiper";
// Отложенное удаление потока или тура меняет черновик карточки камеры. Черновик есть только у открытой карточки
// (setD), поэтому после отсчёта удаление проходит, только если карточка этой камеры ещё открыта
function camCardOpenFor(id){return app==="hw"&&sel===id&&cardBase?.id===id&&!(bulkActive()&&!bulkPeek)}
function allNodes(){return[...hwIdxGet().core.values()].map(e=>e.n)}
// Шрифты — со своего сервера камеры (fonts, vms.server/1 1.6); шрифт надписи, которого в списке нет, остаётся пунктом списка
function serverFonts(n){const sid=unitProps.get(n.id)?.serverId||n.serverId,f=sid&&unitProps.get(sid)?.fonts;return Array.isArray(f)?f:[]}
function fontOpts(n,cur){const l=serverFonts(n);return cur&&!l.includes(cur)?[cur,...l]:l.slice()}
// Правило: номер пресета — из списка камеры; цель не одна камера или списка нет — вводится руками
function rulePresetOpts(a){
  const n=refNode(a.ref),list=n?.presets||[];
  if(n?.presetMax)return Array.from({length:n.presetMax},(_,i)=>{const p=list.find(x=>x.n===i+1);return[String(i+1),p?.name?`${i+1} · ${p.name}`:String(i+1)]});
  return list.length?list.map(p=>[String(p.n),p.name?`${p.n} · ${p.name}`:String(p.n)]):null;
}
function colorFull(c){return/^#[0-9a-f]{3}$/i.test(c||"")?"#"+[...c.slice(1)].map(x=>x+x).join(""):c||"#000000"}
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {app,sel} from "./boot.js";
import {unitProps} from "./schema-forms.js";
import {hwIdxGet} from "./automation-server.js";
import {cardBase} from "./drafts.js";
import {refNode} from "./rules.js";
import {bulkActive,bulkPeek} from "./shell.js";
export {allNodes,camCardOpenFor,colorFull,fontOpts,PTZ_DRV_GROUP,rulePresetOpts,serverFonts,WASH_DRV_GROUP};
