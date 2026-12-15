// ── Карточка почты (email) ──
// Ручной экран «email» (профиля нет): вкладки «SMTP» (имя, режим, сервер, порт, SSL) и «Получатели». Из ядра карточка берёт
// только имена tools/cards_api.json (долг — tools/cards.allow.json); ядро обращается к ней только через cardRegister в конце
// файла. Без этого файла почту показывает форма по схеме.
// ── Карточка почты (email): вкладки и тело вкладок ──
// Вкладки почты: «SMTP» и «Получатели»
function mailTabs(n){return[["gen","SMTP"],["params","Получатели"]];}
// Тело вкладок почты в formBase (ключ base): «Получатели» и «SMTP»
function mailFormBase(n){
  if(tab==="params")return card("Получатели",`<div class="g">${fld("От кого",cpVal(n,"from"))}${fld("Получатели",cpVal(n,"to"))}</div>
    <button class="btn s">Тест</button>`);
  return card("SMTP",`${bdg(n)}${enabledToggleHtml(n)}<div class="g" style="margin-top:10px">${fld("Имя",n.name)}${sl("Режим",["Облачный AxxonNet","SMTP сервер"],n.mode)}${fld("SMTP сервер",n.smtp)}${fld("Порт",n.port,"number")}</div>
    <div class="ln"><div>SSL</div><div class="sw ${n.ssl?"on":""}" ${onEv("click",["swToggle",onEv.el])}></div></div>`)
}
// ── Карточка почты: Метки серверов и тревожные виды ──
// Переключатель карточки: вид меняется сразу, значение уходит с «Применить»
function swToggle(el){el.classList.toggle("on");setD(true)}
// ── Регистрация карточки (cardRegister, js/data-kinds.js) ──
cardRegister("email",{screen:"email",tabs:mailTabs,base:mailFormBase});
// Реестр обработчиков: функции файла, которые зовут по имени-строкой. Пишет python3 tools/onreg.py --write
onReg({swToggle});
// Связи модуля: что файл берёт у других файлов набора и что отдаёт. Пишет python3 tools/esm_imports.py --write
import {onEv,onReg,tab} from "../js/boot.js";
import {cardRegister} from "../js/data-kinds.js";
import {enabledToggleHtml} from "../js/net-poll.js";
import {setD} from "../js/nav-toasts.js";
import {fld,sl} from "../js/tree.js";
import {bdg,card} from "../js/export-template.js";
import {cpVal} from "../js/queue.js";
export {mailFormBase,mailTabs,swToggle};
