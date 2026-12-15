// ── Журнал записей: намеренные отличия React от старой консоли (e2e/journal.ts) ──
// Строка расхождения (`лишняя: …`, `нет: …`, `поле: …`, `порядок: …`), которую на new не считаем ошибкой: шаблон,
// сценарий (файл › тест, по желанию), причина и решение из docs/react-decisions.md. «Открыто» — решения ещё нет,
// вопрос записан там же (раздел «Журнал записей 2026-12-13», Ж-N). Эталон пишет old; на old список не действует.
export interface Known {
  line: RegExp;
  test?: RegExp;
  why: string;
  ref: string;
}
const OPS = String.raw`POST /operations\S*`;
const re = (s: string) => new RegExp(s);
export const KNOWN: Known[] = [
  {
    line: re(String.raw`^поле: ${OPS} тело\.wait: эталон нет, здесь true$`),
    why: "открыто: React просит итог в запросе; мгновенные шаги сервер выполняет сразу, остальные — как без wait",
    ref: "Ж-1",
  },
  {
    line: re(String.raw`^поле: ${OPS} тело\.items\.\d+\.createUnit\.(parentId|domainId): эталон нет, здесь "`),
    why: "открыто: React называет родителя и домен в UnitCreate; старая берёт их из uid шага",
    ref: "Ж-2",
  },
  {
    line: re(String.raw`^поле: ${OPS} тело\.expectedVersions\.[0-9a-f-]+: эталон "<version>", здесь нет$`),
    why: "открыто: версию родителя у createUnit и камеры у createRule контракт не требует (только patch, delete, folders, move — иначе 428)",
    ref: "Ж-2",
  },
  {
    line: re(
      String.raw`^поле: (${OPS}|POST /rules) тело\.(items\.\d+\.createRule\.)?validForSec: эталон 30, здесь нет$`,
    ),
    why: "нет поля — 30 по контракту (Rule.validForSec): то же правило",
    ref: "Ж-3",
  },
  {
    line: re(String.raw`^поле: (POST|PUT) /rules\S* тело\.serverId: эталон "[^"]+", здесь null$`),
    why: "новое правило блока — serverId: null, сервер берёт камеру события",
    ref: "Д-21",
  },
  {
    line: /^лишняя: POST \/units\/validate /,
    why: "«Показать план» сверяет правки с сервером у каждого плана, старая — только у формы по схеме",
    ref: "«Что в старой консоли было неправильно», «Показать план» у камеры, детектора, хранилища",
  },
  {
    line: re(String.raw`^поле: ${OPS} тело\.items\.\d+\.patch\.properties\.ruleParams\.\w+: эталон нет, здесь `),
    why: "правка настройки правила Profile M уходит ruleParams целиком",
    ref: "Д-6",
  },
  {
    line: re(
      String.raw`^поле: ${OPS} тело\.items\.\d+\.createUnit\.properties\.extraZones\.\d+\.shape: эталон "rect", здесь нет$`,
    ),
    why: "область запрещённого направления — в extraZones без shape, одинаково из окна и мастера",
    ref: "«Перенос правок Максима — зоны…», «Запрещённое направление: область окна пишется в extraZones без поля shape»",
  },
  {
    line: re(
      String.raw`^поле: ${OPS} тело\.items\.\d+\.(createUnit|patch)\.properties\.(zone|extraZones\.\d+)\.points\.\d+\.\d+: эталон [\d.]+, здесь [\d.]+$`,
    ),
    test: /^(detector-zones|subdetector-hints)\.spec\.ts › /,
    why: "точки от мыши: кадр в двух консолях разного размера, доли расходятся в сотых; область по умолчанию старая округляет по пикселям",
    ref: "сценарий, не поведение",
  },
  {
    line: re(
      String.raw`^поле: ${OPS} тело\.items\.\d+\.(patch\.properties\.(objectSize\.min: эталон нет|extraZones: эталон null, здесь нет|sources: эталон нет, здесь \[\])|createUnit\.properties\.direction: эталон "both", здесь нет)`,
    ),
    why: "открыто: та же правка другой формой — свойство целиком, без пустого null, без умолчания схемы",
    ref: "Ж-4",
  },
  {
    line: re(
      String.raw`^поле: ${OPS} тело\.items\.1: эталон \{"uid":"([0-9a-f-]+)","patch":\{"properties":\{"sources":\[\]\}\}\}, здесь нет$`,
    ),
    test: /^tracker-maps\.spec\.ts › /,
    why: "открыто: две правки одного трекера — одним шагом patch, а не двумя",
    ref: "Ж-4",
  },
  {
    line: /^(лишняя: POST \/objects\/delete \{"items":\[\{"id":"[0-9a-f-]+","version":"<version>"\}\]|нет: DELETE \/units\/[0-9a-f-]+ If-Match$)/,
    test: /^detector-rule\.spec\.ts › удаление детектора/,
    why: "открыто: удаление одного объекта — тем же POST /objects/delete с версией, что и пакетное; старая — DELETE с If-Match",
    ref: "Ж-5",
  },
  {
    line: /^поле: POST \/operations\/<uid\d+>\/revert тело: эталон \{\}, здесь нет$/,
    why: "открыто: «Отменить» без тела; у отката тела нет по контракту",
    ref: "Ж-6",
  },
  {
    line: /^лишняя: POST \/units\/[0-9a-f-]+\/discovery /,
    test: /^discovery-foreign\.spec\.ts › /,
    why: "открыто: подхватив чужой поиск (409 BUSY), окно берёт его место и ещё раз просит запуск там же; сервер снова отвечает 409, поиск тот же",
    ref: "Ж-7",
  },
  {
    line: /^поле: POST \/rules тело\.steps\.\d+\.params\.text: эталон нет, здесь ""$/,
    why: "открыто: шаг «Поднять тревогу» нового правила блока — с пустым text",
    ref: "Ж-8",
  },
  {
    line: re(
      String.raw`^поле: ${OPS} тело\.items\.\d+\.patch\.(properties: эталон \{"recordMode":"motion"\}, здесь нет|name: эталон нет, здесь ")`,
    ),
    test: /^(motion-rule|storage-motion-rule)\.spec\.ts › .*autoRules/,
    why: "«Создать правило записи» с autoRules — правка камеры тем же именем, правило заводит сервер",
    ref: "решение 16",
  },
  {
    line: /^нет: POST \/units\/validate \{"items":\[\{"create":\{"kind":"det",/,
    test: /^detector-wizard-limits\.spec\.ts › маскирование/,
    why: "React догоняет: проверку шага «Настройка» на сервере React делает для полей вида (правки 2026-12-14), но не для частей тела маскирования — они вне формы вида",
    ref: "Ж-9",
  },
  {
    line: /^поле: POST \/units\/[^/]+\/actions\/files\.list тело\.idempotencyKey: эталон "<idempotencyKey>", здесь нет$/,
    test: /^detector-wizard-kinds\.spec\.ts › окно выбора папки/,
    why: "Чтение списка файлов не меняет данных: React не шлёт ключ повтора, старая консоль шлёт его в любом действии",
    ref: "react-decisions: правки Максима 2026-12-14, мастер детектора",
  },
  {
    line: /^поле: POST \/rules тело\.idempotencyKey: эталон нет, здесь "<idempotencyKey>"$/,
    why: "ключ повтора (0.87.0, возможность ruleCreateKey): повтор после обрыва не создаёт второе правило; старая консоль заморожена",
    ref: "П159-62",
  },
];
