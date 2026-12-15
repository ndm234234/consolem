// ── Карточка агента экспорта (export) ──
// Ручной экран «export» (профиля нет): вкладка «Параметры» агента экспорта — папки для видео и кадров с выбором папки на
// сервере агента (fldSp), формат, вход в сетевую папку. Окно выбора папки (spBtn) — в ядре. Из ядра карточка берёт только
// имена tools/cards_api.json (долг — tools/cards.allow.json); ядро обращается к ней только через cardRegister в конце
// файла. Без этого файла агента показывает форма по схеме.
// ── Карточка агента экспорта: Раскрытие дерева ──
// Поле карточки с «Обзор…» (выбор файла или папки на сервере). spec нет — обычное поле; pw — поле пароля
function fldSp(l,v,spec,key,hint,pw){
  v=cardFldOrig(l,v);const d=cardFldVal(l,v),b=spec?spBtn(spec):"",isPw=l===CARD_PW_FLD;
  return`<div><label>${i18n(l)}</label><div class="gb-in"><input type="${isPw?"password":"text"}" ${isPw?'autocomplete="new-password"':""} ${isPw&&pw?`placeholder="${i18n("задан. Чтобы изменить, ввести новый")}"`:""} value="${escHtml(d??"")}" data-df="${escHtml(l)}" data-orig="${escHtml(v??"")}" data-sp="${escHtml(key)}" ${onEv("input",["cardFld",onEv.el])}>${b}</div>${hint?`<div class="bk-hint">${i18n(hint)}</div>`:""}</div>`;
}
// ── Карточка агента экспорта (export): вкладки и тело вкладок ──
// Вкладки агента экспорта: «Параметры»
function expTabs(n){return[["gen","Параметры"]];}
// Тело вкладки агента экспорта в formBase (ключ base): папки, формат, вход в сетевую папку
function expFormBase(n){
  // Папки агента: «Обзор…» открывает окно выбора папки на сервере агента (serverId); у агента без сервера окно спрашивает сервер
  const sp=(l,v,key,spec,hint)=>pfw(n,key,fldSp(l,v,{mode:"folder",allowNew:true,sid:String(n.srvId||""),net:{user:`exp:${n.id}:user`,pass:`exp:${n.id}:pass`},...spec},`exp:${n.id}:${key}`,hint));
  return card("Экспорт видео",`${bdg(n)}${enabledToggleHtml(n)}<div class="g" style="margin-top:10px">${fld("Имя",n.name)}${sp("Папка для видео",n.path,"path",{})}${sp("Папка для кадров",n.framesPath,"framesPath",{},"Если поле пустое, агент кладёт кадры в папку для видео.")}${sl("Формат",["MP4","AVI"],n.format)}</div>
  ${pfw(n,"login",`<div class="g exp-net" style="margin-top:10px"><div class="g-full"><b>${i18n("Вход в сетевую папку")}</b><div class="bk-hint">${i18n("Нужен, если папка сетевая: \\\\сервер\\папка.")}</div></div>${fldSp("Пользователь сетевой папки",n.user,null,`exp:${n.id}:user`)}${fldSp("Пароль сетевой папки",n.pass,null,`exp:${n.id}:pass`,"",n.hasPassword)}</div>`)}
  <p class="sub">Используется в правилах автоматизации: при срабатывании экспортирует фрагмент в указанную папку на сервере.</p>`);
}
// ── Регистрация карточки (cardRegister, js/data-kinds.js) ──
cardRegister("export",{screen:"export",tabs:expTabs,base:expFormBase});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {i18n,onEv} from "../js/boot.js";
import {cardRegister} from "../js/data-kinds.js";
import {pfw} from "../js/schema-forms.js";
import {CARD_PW_FLD,cardFldOrig,cardFldVal} from "../js/drafts.js";
import {enabledToggleHtml} from "../js/net-poll.js";
import {escHtml} from "../js/nav-toasts.js";
import {fld,sl} from "../js/tree.js";
import {bdg,card} from "../js/export-template.js";
import {spBtn} from "../js/storage.js";
export {expFormBase,expTabs,fldSp};
