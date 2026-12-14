/* Сценарии интерфейса: выбор файла и папки на сервере (пробел F81, из прототипа 128). Одно боковое окно «Обзор…» на все
   места, где человек вводит путь на сервере: том, агент экспорта, касса, файл нейросети, веб-сервер, опции домена, форма по
   схеме. Окно читает папки командой files.list вида server (профиль vms.server/1 1.7): вход в папку, «Вверх», диски,
   поиск, тип файла, страницы по курсору, новое имя, вход в сетевую папку, ошибки. Выбор идёт в поле тем же событием,
   что ввод, и попадает в черновик и в план; на сервер ничего не пишет до «Применить». Запуск — tools/check_ui.py */
with (appScope) {
UiCheck(async ({ ok, until }) => {
  const S = "20000001-0000-4000-8000-000000000000";
  const S2 = "20000002-0000-4000-8000-000000000000";
  const w = () => document.getElementById("spwin");
  const isOpen = () => w().classList.contains("open");
  const nm = (r) => r.querySelector(".sp-nm > span:not(.tag)")?.textContent;
  const rows = () => [...w().querySelectorAll(".sp-row")];
  const names = () => rows().map(nm);
  const row = (name) => rows().find((r) => nm(r) === name);
  const loaded = () => SP && !SP.busy && SP.items;
  const settle = async () => { await until(() => !SP || (!SP.busy && SP.items)); };
  const sum = () => w().querySelector("[data-sp-sum]")?.textContent || "";
  const hint = () => w().querySelector("[data-sp-hint]")?.textContent || "";
  const okBtn = () => w().querySelector("[data-sp-ok]");
  const nin = () => w().querySelector(".sp-nin");
  const typeIn = (el, v) => { el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); };
  const click = (el) => el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  const dbl = (el) => el.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
  const upBtn = () => w().querySelector("[data-sp-bar] .btn.s");
  const pathNow = () => w().querySelector(".sp-path")?.textContent || "";
  const toast = () => document.getElementById("tst")?.textContent || "";

  goApp("hw");
  ok(spHas(), "вид server объявил files.list: «Обзор…» есть");

  // ── 1. Том объектного хранилища: «Папка на диске» ────────────────────────────────────────────────────────
  const a = arch.find((x) => x.id === "50000001-0000-4000-8000-000000000000");
  addVolume(a.id);
  ok(await until(() => document.querySelector("#bmodal.open .av-body")), "окно «Новый том»");
  const volIn = () => document.querySelector("#bmodal [data-sp^='vol:']");
  const volBtn = () => document.querySelector("#bmodal [data-sp-btn]");
  ok(!!volIn() && !!volBtn() && /Выбрать папку на сервере «/.test(volBtn().dataset.tip), "у поля «Папка на диске» есть «Обзор…», подсказка называет сервер");
  const disk0 = av.vol.disk;
  volBtn().click();
  ok(await until(() => isOpen() && loaded()), "«Обзор…» открывает окно");
  ok(/Выбрать папку на сервере «/.test(document.getElementById("spT").textContent), "заголовок: «Выбрать папку на сервере «имя»»");
  ok(getComputedStyle(w()).zIndex > getComputedStyle(document.getElementById("bmodal")).zIndex, "окно лежит выше окна «Новый том»");
  ok(pathNow() === SP.path && SP.path.startsWith(disk0), "окно открыто в папке тома: " + SP.path);
  ok(/^Показано \d+ из \d+$/.test(sum()), "итог: " + sum());
  ok(/^Свободно .+ из .+ на диске [A-Z]:\.$/.test(w().querySelector("[data-sp-space]").textContent), "свободное место диска: " + w().querySelector("[data-sp-space]").textContent);
  ok(!!w().querySelector(".sp-head") && w().querySelector(".sp-head").textContent.replace(/\s+/g, "") === "ИмяРазмерИзменён", "столбцы «Имя», «Размер», «Изменён»");
  ok(okBtn().textContent === "Выбрать папку" && !okBtn().disabled, "«Выбрать папку» доступна: текущая папка");
  // Вверх: к корню диска, потом к списку дисков сервера
  click(upBtn());
  await until(() => SP?.path === disk0 + "\\"); await settle();
  ok(SP.path === disk0 + "\\", "«Вверх» — корень диска: " + SP.path);
  click(upBtn());
  await until(() => SP?.path === ""); await settle();
  ok(SP.path === "" && /Диски сервера/.test(w().querySelector("[data-sp-list]").textContent), "ещё «Вверх» — диски сервера");
  ok(upBtn().disabled && upBtn().dataset.tip === "Это верхний уровень сервера.", "на верхнем уровне «Вверх» выключена, причина в подсказке");
  const drv = rows().map((r) => r.textContent);
  ok(drv.some((t) => /свободно .+ из/.test(t)) && drv.some((t) => /системный/.test(t)), "диски: свободное место и метка «системный»");
  ok(okBtn().disabled && okBtn().dataset.tip === "Сначала открыть диск или папку.", "в списке дисков «Выбрать папку» выключена: " + okBtn().dataset.tip);
  // Диск D: → Enter / двойной щелчок
  click(row("D:"));
  ok(nin().value === "D:\\" && !okBtn().disabled, "щелчок по диску кладёт D:\\ в поле «Папка»");
  dbl(row("D:")); await until(() => SP?.path === "D:\\"); await settle();
  ok(SP.path === "D:\\" && names().length > 0, "двойной щелчок открывает диск D:: " + names().join(", "));
  // Поиск по имени: сервер ищет в папке
  const q = w().querySelector(".sp-q");
  typeIn(q, "Export");
  ok(await until(() => loaded() && names().length >= 1 && names().every((n) => /export/i.test(n))), "поиск «Export»: " + names().join(", "));
  ok(!!w().querySelector("mark"), "совпадение подсвечено");
  typeIn(q, "нет такого имени");
  ok(await until(() => loaded() && /Нет папок и файлов с таким именем\./.test(w().querySelector("[data-sp-list]").textContent)), "поиск без совпадений: «Нет папок и файлов с таким именем.»");
  typeIn(q, ""); await until(() => loaded() && names().length > 0);
  // Новая папка: имя в поле, сервер создаст после «Применить»
  typeIn(nin(), "Склад новый");
  ok(/^Сервер создаст папку «Склад новый», когда вы нажмёте «Применить»\.$/.test(hint()) && !okBtn().disabled, "новое имя: сервер создаст папку — " + hint());
  typeIn(nin(), "bad:name");
  ok(okBtn().disabled && /нет\. Выбрать папку из списка/.test(hint()), "имя с «:» — выбрать нельзя: " + hint());
  typeIn(nin(), "Склад новый");
  const dirBefore = av.vol.dir;
  okBtn().click();
  ok(!isOpen() && SP === null, "«Выбрать папку» закрывает окно");
  ok(volIn().value === "D:\\Склад новый" && av.vol.dir === "D:\\Склад новый", "путь — в поле и в черновике тома: " + av.vol.dir + " (было " + dirBefore + ")");
  ok(/Выбрана папка D:\\Склад новый/.test(toast()), "уведомление: " + toast());
  ok(!arch.some((x) => x.vols?.some((v) => v.dir === "D:\\Склад новый" && !v._new)), "на сервер ничего не ушло: том только в черновике");
  // Путь виден в плане: том идёт в план хранилища с выбранной папкой
  avCreate();
  ok(sel === a.id && a.vols[a.vols.length - 1].dir === "D:\\Склад новый" && cardDiff().some((r) => r.volAdd), "в плане хранилища том с папкой D:\\Склад новый");
  cardReset();
  addVolume(a.id);
  await until(() => document.querySelector("#bmodal.open .av-body"));
  // Esc закрывает только окно выбора
  volBtn().click(); ok(await until(() => isOpen() && loaded()), "окно открыто снова");
  w().querySelector(".sp-q").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  ok(!isOpen() && document.getElementById("bmodal").classList.contains("open"), "Esc закрывает окно выбора, окно «Новый том» остаётся");
  closeBulkModal();

  // ── 2. Агент экспорта: папки, вход в сетевую папку, ошибки ─────────────────────────────────────────────────
  const EXP = "30000001-0000-4000-8000-000000000000";
  await hwEnsure([EXP]);
  openNode(EXP, { app: "hw" });
  const main = () => document.getElementById("main");
  ok(await until(() => main().querySelector("[data-sp$=':path']")), "карточка агента экспорта: поле «Папка для видео»");
  const labels = [...main().querySelectorAll(".card label")].map((l) => l.textContent);
  ok(["Папка для видео", "Папка для кадров", "Пользователь сетевой папки", "Пароль сетевой папки"].every((t) => labels.includes(t)), "поля агента: " + labels.join(" | "));
  ok(!!main().querySelector("[data-sp$=':framesPath']") && main().querySelectorAll("[data-sp-btn]").length === 2, "«Обзор…» у «Папки для видео» и у «Папки для кадров»");
  // Сетевая папка: путь вручную, окно просит вход
  const expIn = main().querySelector("[data-sp$=':path']");
  typeIn(expIn, "\\\\nas01\\exp");
  ok(cardDiff().some((r) => r.fld === "Папка для видео"), "ввод пути руками — строка плана «Папка для видео»");
  main().querySelectorAll("[data-sp-btn]")[0].click();
  ok(await until(() => isOpen() && loaded() !== undefined && SP.path), "окно открыто в сетевой папке: " + SP?.path);
  ok(!w().querySelector("[data-sp-net]").hidden, "для пути \\\\… виден блок «Вход в сетевую папку»");
  const nu = w().querySelector(".sp-nu"), np = w().querySelector(".sp-np");
  typeIn(nu, "AXXON\\export"); typeIn(np, "wrong");
  w().querySelector("[data-sp-net] button").click();
  ok(await until(() => SP?.err), "неверный пароль — ошибка в окне");
  ok(w().querySelector("[data-sp-err]")?.textContent === "Сервер не подключился к сетевой папке. Проверить пользователя и пароль.", "текст ошибки: " + SP.err);
  ok(okBtn().disabled, "при ошибке «Выбрать папку» выключена");
  typeIn(np, "secret");
  w().querySelector("[data-sp-net] button").click();
  ok(await until(() => loaded() && !SP.err), "верный пароль — папка читается: " + names().join(", "));
  ok(/в сетевой папке\.$/.test(w().querySelector("[data-sp-space]").textContent), "место в сетевой папке: " + w().querySelector("[data-sp-space]").textContent);
  okBtn().click();
  ok(expIn.value === "\\\\nas01\\exp" || main().querySelector("[data-sp$=':path']").value === "\\\\nas01\\exp", "путь сетевой папки — в поле");
  ok(main().querySelector("[data-sp$=':user']").value === "AXXON\\export" && main().querySelector("[data-sp$=':pass']").value === "secret", "пользователь и пароль — в поля агента экспорта");
  const planRows = cardDiff().map((r) => `${r.label}: ${r.toT}`).join(" | ");
  ok(/Пароль сетевой папки: ••••/.test(planRows) && !/secret/.test(planRows), "в плане пароль закрыт точками: " + planRows);
  // «Применить»: сервер получает пути, пользователя и пароль сетевой папки
  typeIn(main().querySelector("[data-sp$=':framesPath']"), "D:\\Export\\frames");
  cardApply();
  let expRec = null;
  for (let i = 0; i < 60 && !(expRec?.framesPath === "D:\\Export\\frames"); i++) { await new Promise((r) => setTimeout(r, 100)); expRec = await uiRec(EXP); }
  ok(expRec.path === "\\\\nas01\\exp" && expRec.framesPath === "D:\\Export\\frames", "«Применить»: на сервере папка для видео и папка для кадров: " + expRec.path + " | " + expRec.framesPath);
  const expFull = await API.get(`/units/${EXP}`);
  ok(expRec.login === "AXXON\\export" && expFull.secrets?.password === true && !/:"secret"/.test(JSON.stringify(expFull)), "пользователь сетевой папки записан, пароль только на запись: сервер отдаёт secrets.password = true");
  // Недоступные папки
  typeIn(main().querySelector("[data-sp$=':framesPath']"), "D:\\Secret");
  main().querySelectorAll("[data-sp-btn]")[1].click();
  ok(await until(() => isOpen() && SP?.err), "папка без права чтения — ошибка");
  ok(/^У службы сервера нет права читать папку D:\\Secret\./.test(SP.err), "текст: " + SP.err);
  typeIn(w().querySelector(".sp-q"), "");
  const sp2 = SP; sp2.path = "\\\\nas09\\x"; spLoad(false);
  ok(await until(() => SP?.err && /сеть между сервером и папкой/.test(SP.err)), "сервер сети недоступен: " + SP?.err);
  spCancel();
  cardReset?.();

  // ── 3. Касса: файл парсера, тип файла и страницы по курсору ────────────────────────────────────────────────
  const POS = "30000082-0000-4000-8000-000000000000";
  await hwEnsure([POS]);
  openNode(POS, { app: "hw" });
  ok(await until(() => main().querySelector("[data-sp^='pos:']")), "карточка кассы: поле «Файл парсера»");
  const posIn = () => main().querySelector("[data-sp^='pos:']");
  const posBtn = () => main().querySelector("[data-sp-btn]");
  typeIn(posIn(), "D:\\Video\\cam_001.mp4"); posIn().dispatchEvent(new Event("change", { bubbles: true }));
  posBtn().click();
  ok(await until(() => isOpen() && loaded()), "окно файла открыто");
  ok(/^Выбрать файл на сервере/.test(document.getElementById("spT").textContent) && okBtn().textContent === "Выбрать файл", "заголовок и кнопка — про файл");
  ok(SP.path === "D:\\Video" && w().querySelector(".sp-ty select").value === "parser", "стартовая папка D:\\Video, тип «Парсеры (*.txt, *.prl)»");
  ok(/В этой папке нет папок и файлов этого типа\./.test(w().querySelector("[data-sp-list]").textContent), "в папке нет файлов этого типа: «…файлов этого типа.»");
  const ty = w().querySelector(".sp-ty select"); ty.value = ""; ty.dispatchEvent(new Event("change", { bubbles: true }));
  ok(await until(() => loaded() && names().length > 0), "«Все файлы»: файлы видны");
  ok(names().length === 200 && /^Показано 200 из 450$/.test(sum()), "первая страница — 200 файлов из 450: " + sum());
  const lst = w().querySelector("[data-sp-list]");
  lst.scrollTop = lst.scrollHeight; lst.dispatchEvent(new Event("scroll"));
  ok(await until(() => loaded() && names().length === 400), "прокрутка вниз — следующая страница: " + names().length);
  lst.scrollTop = lst.scrollHeight; lst.dispatchEvent(new Event("scroll"));
  ok(await until(() => loaded() && names().length === 450), "последняя страница — 450 файлов: " + sum());
  ok(!SP.cursor, "курсора больше нет");
  // Поиск сбрасывает страницы
  typeIn(w().querySelector(".sp-q"), "cam_45");
  ok(await until(() => loaded() && names().length > 0 && names().length < 20 && names().every((n) => /cam_45/.test(n))), "поиск «cam_45» читает папку заново: " + names().length);
  typeIn(w().querySelector(".sp-q"), "");
  await until(() => loaded() && names().length === 200);
  // Файл нужен из списка: без «нового имени» неизвестное имя выбрать нельзя
  typeIn(nin(), "pos_none.prl");
  ok(okBtn().disabled && /^Файла «pos_none\.prl» нет в этой папке\. Выбрать файл из списка\.$/.test(hint()), "неизвестное имя файла: " + hint());
  // Папка C:\AxxonSoft\POS с тип-фильтром
  typeIn(nin(), ""); ty.value = "parser"; ty.dispatchEvent(new Event("change", { bubbles: true })); await settle();
  SP.path = "C:\\AxxonSoft\\POS"; spLoad(false);
  ok(await until(() => loaded() && names().length === 2), "типовой фильтр: два файла парсеров: " + names().join(", "));
  dbl(row("pos_kassa.prl"));
  ok(await until(() => !isOpen()), "двойной щелчок по файлу выбирает его");
  ok(posIn().value === "C:\\AxxonSoft\\POS\\pos_kassa.prl", "путь файла — в поле кассы: " + posIn().value);
  ok(cardDiff().some((r) => /Файл парсера/.test(r.label) && /pos_kassa\.prl/.test(String(r.toT))), "в плане строка «Файл парсера»: " + cardDiff().map((r) => r.label + "=" + r.toT).join("; "));
  cardReset();
  ok(/Выбран файл C:\\AxxonSoft\\POS\\pos_kassa\.prl/.test(toast()), "уведомление: " + toast());

  // ── 4. Файл нейросети детектора ────────────────────────────────────────────────────────────────────────────
  const NEU = "30000027-0002-4000-8000-000000000000";
  await hwEnsure([NEU]);
  openNode(NEU, { app: "hw" });
  const nsec = () => document.querySelector("[data-nn-sec]");
  ok(await until(() => nsec() && nsec().querySelector("[data-sp-btn]")), "окно нейросети: рядом с выбором файла есть «Обзор…»");
  nsec().querySelector("[data-sp-btn]").click();
  ok(await until(() => isOpen() && loaded()), "окно файла нейросети открыто");
  ok(SP.typeId === "ann" && w().querySelector(".sp-ty select").value === "ann", "тип файла — «Файлы нейросети (*.ann)»");
  SP.path = "/opt/AxxonSoft/AxxonOne/Models"; spLoad(false);
  ok(await until(() => loaded() && names().length >= 2 && names().every((n) => /\.ann$/.test(n))), "файлы *.ann папки моделей: " + names().join(", "));
  click(rows()[0]);
  ok(nin().value === names()[0] && !okBtn().disabled, "щелчок по файлу кладёт имя в поле «Имя файла»");
  okBtn().click();
  // Страница с новым разделом «Нейросеть» (прототип 157): значения — в черновике окна и на сервере, проверка — neural.checkModel
  const fx = typeof dfxNnHtml === "function";
  const fileNow = () => (fx ? dfxCur(detNodeOf(NEU)).neuralNet?.file : nnD(NEU).net.file);
  ok(await until(() => nsec()?.querySelector(".nn-path input")?.value === fileNow()) && (fx || nnD(NEU).net.src === "path"), "выбор — путь вручную в окне детектора: " + fileNow());
  ok(/Models\/.+\.ann$/.test(fileNow()), "файл нейросети в черновике: " + fileNow());
  // Файл из окна проверяет сервер (neural.checkModel), а не список констант страницы
  if (fx) {
    ok(await until(() => dfxSt(NEU).chk[fileNow()]?.ok === true), "сервер нашёл файл из окна: " + JSON.stringify(dfxSt(NEU).chk[fileNow()]));
    ok(!dfxNnProblems(detNodeOf(NEU)).some((p) => p.blk === "neuralNet" && !p.fix), "после проверки отказа нет");
    const rowsNow = dwDiffRows(detNodeOf(NEU)).filter((r) => r.keys[0] === "dfx");
    ok(rowsNow.some((r) => /\.ann/.test(JSON.stringify(r))), "в плане строка «Файл нейросети» с файлом из окна: " + JSON.stringify(rowsNow).slice(0, 200));
    dfxPath(NEU, "neuralNet", "/opt/AxxonSoft/AxxonOne/Models/net-net-net.ann"); await dfxCheck(NEU, "neuralNet");
    ok(!!dfxSt(NEU).chk["/opt/AxxonSoft/AxxonOne/Models/net-net-net.ann"]?.bad && /не нашёл файл/.test(dfxSt(NEU).chk["/opt/AxxonSoft/AxxonOne/Models/net-net-net.ann"].bad) && dfxNnProblems(detNodeOf(NEU)).length > 0, "нет файла: сервер отказал, «Применить» закрыт");
  } else {
    nnCheck(NEU, "net");
    ok(await until(() => nn.chk[NEU]?.file === nnD(NEU).net.file), "проверка файла из окна завершилась");
    ok(nn.chk[NEU].ok === true && !nnProblem(find(NEU).n, "neural"), "сервер нашёл файл из окна: " + JSON.stringify(nn.chk[NEU]) + " | " + JSON.stringify(nnProblem(find(NEU).n, "neural")));
    const nnRowsNow = dwDiffRows(detNodeOf(NEU)).filter((r) => r.keys[0] === "nn");
    ok(nnRowsNow.some((r) => /\.ann/.test(JSON.stringify(r))), "в плане строка «Файл нейросети» с файлом из окна: " + JSON.stringify(nnRowsNow).slice(0, 200));
    nnPath(NEU, "net", "/opt/AxxonSoft/AxxonOne/Models/net-net-net.ann"); nnCheck(NEU, "net");
    ok(await until(() => nn.chk[NEU]?.file === "/opt/AxxonSoft/AxxonOne/Models/net-net-net.ann"), "проверка несуществующего файла завершилась");
    ok(nn.chk[NEU].bad && /не нашёл файл/.test(nn.chk[NEU].bad) && !!nnProblem(find(NEU).n, "neural"), "нет файла: сервер отказал, «Применить» закрыт: " + nn.chk[NEU].bad);
  }

  // ── 5. Веб-сервер: сертификат — на компьютере или на сервере ───────────────────────────────────────────────
  await hwEnsure([S2]);
  pick(S2, { force: true });
  goTab("web");
  ok(await until(() => main().querySelector("[data-web-src]")), "вкладка «Веб, RTSP, ONVIF»: выбор «Где файлы»");
  ok([...main().querySelectorAll("[data-web-src] label")].map((l) => l.textContent).join("|") === "На этом компьютере|На сервере", "источники: «На этом компьютере» и «На сервере»");
  ok(!!main().querySelector("[data-web-file] input[type=file]"), "по умолчанию — файл с компьютера");
  main().querySelectorAll("[data-web-src] input")[1].click();
  main().querySelectorAll("[data-web-src] input")[1].dispatchEvent(new Event("change", { bubbles: true }));
  ok(await until(() => main().querySelector("[data-sp^='web:']")), "«На сервере»: поля путей к сертификату и ключу");
  const wLabels = [...main().querySelectorAll(".web-f label")].map((l) => l.textContent);
  ok(wLabels.includes("Путь к сертификату") && wLabels.includes("Путь к ключу"), "подписи: " + wLabels.join(" | "));
  ok([...main().querySelectorAll(".web-hint")].some((x) => /Сервер прочитает файлы по этим путям/.test(x.textContent)), "подсказка «На сервере»");
  main().querySelector("[data-sp$=':cert']").closest(".gb-in").querySelector("[data-sp-btn]").click();
  ok(await until(() => isOpen() && loaded()), "«Обзор…» у сертификата открывает окно файла");
  ok(SP.typeId === "cert", "тип файла — «Сертификаты (*.pem, *.crt, *.cer)»");
  SP.path = "D:\\Certs"; spLoad(false);
  ok(await until(() => loaded() && names().includes("fullchain.pem")), "в D:\\Certs видны сертификаты: " + names().join(", "));
  click(row("fullchain.pem")); okBtn().click();
  ok(main().querySelector("[data-sp$=':cert']").value === "D:\\Certs\\fullchain.pem", "путь сертификата — в поле");
  main().querySelector("[data-sp$=':key']").closest(".gb-in").querySelector("[data-sp-btn]").click();
  ok(await until(() => isOpen() && loaded()), "«Обзор…» у ключа");
  ok(SP.typeId === "key", "тип файла — «Ключи (*.pem, *.key)»");
  SP.path = "D:\\Certs"; spLoad(false);
  await until(() => loaded() && names().includes("privkey.pem"));
  click(row("privkey.pem")); okBtn().click();
  ok(await until(() => main().querySelector("[data-web-cert]")), "оба пути указаны: сервер проверил пару, карточка показывает сведения");
  const wrows = cardDiff().map((r) => `${r.label}: ${r.toT}`).join(" | ");
  ok(/Сертификат HTTPS/.test(wrows) && /D:\\Certs\\fullchain\.pem/.test(wrows), "в плане путь сертификата: " + wrows);
  cardPlan();
  ok(await until(() => document.querySelector("#bmBody [data-plan-webcert]")), "план: пояснение про пути");
  ok(/пути к файлам/.test(document.querySelector("#bmBody [data-plan-webcert]").textContent), "текст про пути: " + document.querySelector("#bmBody [data-plan-webcert]").textContent);
  closeBulkModal();
  cardReset?.();

  // ── 6. Опции домена: сетевая папка метаданных ──────────────────────────────────────────────────────────────
  goApp("sys");
  optGo("keep");
  ok(await until(() => document.querySelector("[data-sp^='opt:keep.metaPath']")), "опции домена: поле «Сетевая папка для метаданных»");
  const mp = document.querySelector("[data-sp^='opt:keep.metaPath']");
  ok(!!mp.closest(".gb-in")?.querySelector("[data-sp-btn]"), "у поля есть «Обзор…»");
  ok(!!document.querySelector("[data-sp^='opt:keep.metaPwd']"), "есть поле «Пароль сетевой папки»");
  mp.closest(".gb-in").querySelector("[data-sp-btn]").click();
  ok(await until(() => isOpen() && SP), "окно открыто");
  ok(SP.ask && !w().querySelector("[data-sp-srv]").hidden, "у опции домена нет сервера: окно спрашивает «Сервер»");
  ok(/Консоль показывает папки так, как их видит этот сервер\./.test(w().querySelector("[data-sp-srv]").textContent), "подсказка списка «Сервер»");
  ok(await until(() => loaded()), "первый сервер со связью выбран, папки читаются");
  spCancel();

  // ── 7. Форма по схеме: поле с меткой format ────────────────────────────────────────────────────────────────
  const EM = "30000002-0000-4000-8000-000000000000";
  cardReset();
  goApp("hw");
  await hwEnsure([EM]);
  openNode(EM, { app: "hw" });
  formAllSet(true);
  ok(await until(() => main().querySelector("[data-sp^='sf:']")), "оповещатель Email: поле certificatePath в форме по схеме ");
  const sfIn = main().querySelector("[data-sp^='sf:']");
  ok(!!sfIn.closest(".gb-in")?.querySelector("[data-sp-btn]"), "у поля с format server-file есть «Обзор…»");
  sfIn.closest(".gb-in").querySelector("[data-sp-btn]").click();
  ok(await until(() => isOpen() && loaded()), "окно открыто: сервер спрашивают: у Email-оповещателя нет своего сервера");
  ok(SP.mode === "file" && !SP.typeId && !w().querySelector(".sp-ty"), "режим «файл», типа файла нет: у поля формы — все файлы");
  SP.path = "D:\\Certs"; spLoad(false);
  ok(await until(() => loaded() && names().includes("fullchain.pem")), "файлы папки: " + names().join(", "));
  click(row("fullchain.pem")); okBtn().click();
  ok(sfIn.value === "D:\\Certs\\fullchain.pem" || main().querySelector("[data-sp^='sf:']").value === "D:\\Certs\\fullchain.pem", "путь — в поле формы");
  ok(cardDiff().some((r) => /fullchain\.pem/.test(String(r.toT))), "в плане путь файла: " + cardDiff().map((r) => r.label + "=" + r.toT).join("; "));
  cardReset();
  const props = { type: "object", properties: { cfg: { type: "string", format: "server-folder" }, f: { type: "string", format: "server-file" }, plain: { type: "string" } } };
  const h = sfFieldHtml("card", S, "cfg", props.properties.cfg, "", {}) + sfFieldHtml("card", S, "f", props.properties.f, "", {}) + sfFieldHtml("card", S, "plain", props.properties.plain, "", {});
  const box = document.createElement("div"); box.innerHTML = h;
  ok(box.querySelectorAll("[data-sp-btn]").length === 2 && !!box.querySelector("[data-sf='cfg']")?.closest(".gb-in"), "поля с format server-folder и server-file получают «Обзор…», обычное поле — нет");

  // ── 7a. Том NAS: то же окно вместо панели под полем, занятые папки с меткой ─────────────────────────────────
  const nas = arch.find((x) => x.id === "50000009-0000-4000-8000-000000000000");
  addVolume(nas.id);
  ok(await until(() => document.querySelector("#bmodal.open .av-body [data-nas=disk]")), "окно «Новый том» сетевого хранилища");
  ok(!document.querySelector(".nasp"), "панели под полем больше нет");
  const nasBox = document.querySelector("#bmodal [data-nas=disk]").closest(".g");
  typeIn(nasBox.querySelector("[data-nas=user]"), "svc");
  typeIn(nasBox.querySelector("[data-nas=disk]"), "\\\\nas01");
  nasBox.querySelector("[data-sp-btn]").click();
  ok(await until(() => isOpen() && loaded()), "«Обзор…» у пути NAS открывает общее окно");
  ok(!w().querySelector("[data-sp-net]").hidden && w().querySelector(".sp-nu").value === "svc", "блок входа уже с пользователем из формы");
  ok(names().length > 0 && !!w().querySelector(".sp-row .tag"), "общие папки \\\\nas01; у занятых папок метка хранилища: " + names().join(", "));
  ok(upBtn().disabled && upBtn().dataset.tip === "Это верхний уровень NAS", "на верхнем уровне NAS «Вверх» выключена");
  ok(okBtn().disabled, "корень NAS выбрать нельзя: " + okBtn().dataset.tip);
  const free = rows().find((r) => !r.querySelector(".tag"));
  dbl(free); await until(() => SP?.path !== "\\\\nas01"); await settle();
  ok(!okBtn().disabled && !upBtn().disabled, "свободная папка NAS: «Выбрать папку» доступна");
  okBtn().click();
  ok(nasBox.querySelector("[data-nas=disk]").value.startsWith("\\\\nas01\\"), "путь NAS — в поле: " + nasBox.querySelector("[data-nas=disk]").value);
  closeBulkModal();

  // ── 7b. Папка с записями: тома .afs видны в списке, но выбирают папку ────────────────────────────────────────
  addVolume(a.id);
  await until(() => document.querySelector("#bmodal.open .av-body"));
  avSrc("found");
  ok(await until(() => document.querySelector("#bmodal [data-ppath]")), "«Папка с записями на сервере»");
  document.querySelector("#bmodal [data-ppath]").closest(".gb-in").querySelector("[data-sp-btn]").click();
  ok(await until(() => isOpen() && loaded()), "окно открыто");
  SP.path = "D:\\Axxon"; spLoad(false);
  ok(await until(() => loaded() && names().some((n) => /\.afs$/i.test(n))), "в окне видны файлы .afs: " + names().join(", "));
  ok(rows().filter((r) => /\.afs$/i.test(nm(r))).every((r) => r.disabled), "в режиме папки файлы нельзя выбрать");
  ok(!okBtn().disabled && nin().value === "D:\\Axxon", "выбрать можно текущую папку");
  typeIn(nin(), "Новая");
  ok(okBtn().disabled, "в этом окне новое имя папки не принимают (нет allowNew): " + hint());
  typeIn(nin(), "D:\\Axxon");
  okBtn().click();
  ok(document.querySelector("#bmodal [data-ppath]").value === "D:\\Axxon" && av.path === "D:\\Axxon", "путь — в поле и в состоянии окна: " + av.path);
  closeBulkModal();

  // ── 8. Нет files.list у вида — нет и кнопки ────────────────────────────────────────────────────────────────
  const srvKind = KINDS.get("server"), acts = srvKind.actions;
  srvKind.actions = acts.filter((x) => x.id !== "files.list");
  ok(!spHas() && spBtn({ mode: "folder", sid: S }) === "" && box.innerHTML && !/data-sp-btn/.test(sfFieldHtml("card", S, "cfg", props.properties.cfg, "", {})), "сервер без files.list: кнопки «Обзор…» нет нигде");
  srvKind.actions = acts;
  ok(spHas(), "файл-лист снова объявлен");
  spCancel();

  // ── 9. После ревью: пароль опции, текущее значение поля, сервер без связи, фокус, старые ответы ──────────────────
  await new Promise((r) => setTimeout(r, 500)); // отложенный возврат фокуса в поле пути хранилища (protoPathLater) от раздела 7b отработал
  goApp("sys"); optGo("keep");
  ok(await until(() => document.querySelector("[data-sp^='opt:keep.metaPath']")), "опции домена открыты снова");
  document.querySelector("[data-sp^='opt:keep.metaPath']").closest(".gb-in").querySelector("[data-sp-btn]").click();
  ok(await until(() => isOpen() && loaded()), "окно опции открыто");
  SP.path = "\\\\nas01\\exp"; SP.field = SP.path; spLoad(false);
  ok(await until(() => SP && !SP.busy), "путь сетевой папки прочитан");
  typeIn(w().querySelector(".sp-nu"), "AXXON\\export"); typeIn(w().querySelector(".sp-np"), "secret");
  w().querySelector("[data-sp-net] button").click();
  ok(await until(() => loaded() && !SP.err), "вход в сетевую папку принят");
  okBtn().click();
  await new Promise((r) => setTimeout(r, 300));
  const qo = (k) => document.querySelector(`[data-sp^='opt:keep.${k}']`);
  ok(qo("metaPwd")?.value === "secret" && qo("metaUser")?.value === "AXXON\\export" && qo("metaPath")?.value === "\\\\nas01\\exp", "после выбора в опциях — путь, пользователь и пароль: " + qo("metaPath")?.value + " | " + qo("metaUser")?.value + " | " + qo("metaPwd")?.value);
  ok(document.activeElement?.matches?.("[data-sp-btn]") && qo("metaPath").closest(".gb-in").contains(document.activeElement), "после выбора фокус на «Обзор…» у поля: " + document.activeElement?.tagName + " sp=" + document.activeElement?.dataset?.sp);

  // Окно открывается на том, что в поле сейчас, а не на том, что было при рисовании кнопки
  goApp("hw");
  addVolume(a.id);
  ok(await until(() => document.querySelector("#bmodal.open .av-body [data-sp^='vol:']")), "окно «Новый том»");
  const vIn = document.querySelector("#bmodal [data-sp^='vol:']");
  typeIn(vIn, "D:\\Axxon");
  document.querySelector("#bmodal [data-sp-btn]").click();
  ok(await until(() => isOpen() && loaded() && SP.path === "D:\\Axxon"), "окно открылось на папке из поля, а не на старом значении: " + SP?.path);
  // Фокус и Tab
  ok(document.activeElement === w().querySelector(".sp-q") || (await until(() => document.activeElement === w().querySelector(".sp-q"))), "при открытии фокус в поиске окна");
  const fcs = () => [...w().querySelectorAll("button:not([disabled]),input:not([disabled]),select:not([disabled])")].filter((x) => x.offsetParent !== null && !x.closest("[hidden]"));
  fcs()[fcs().length - 1].focus();
  fcs()[fcs().length - 1].dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
  ok(document.activeElement === fcs()[0], "Tab с последнего элемента — на первый, фокус не уходит за окно: " + document.activeElement?.className);
  fcs()[0].dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true, cancelable: true }));
  ok(document.activeElement === fcs()[fcs().length - 1], "Shift+Tab с первого — на последний");
  // Старый ответ: путь меняется, поиск набирают, пока читается прежняя папка
  spInto("D:\\Axxon");
  const keepNow = onEv.now; onEv.now = { isTrusted: true };
  spQ("zzz-none");
  onEv.now = keepNow;
  ok(SP.busy && SP.items == null, "после набора поиска список ждёт нового ответа: busy=" + SP.busy);
  await new Promise((r) => setTimeout(r, 120));
  ok(SP.items == null || SP.q === "zzz-none", "ответ старого пути не показан под новым поиском");
  ok(await until(() => loaded() || (SP.items && SP.items.length === 0)), "ответ на поиск пришёл");
  ok(SP.items.length === 0, "поиск «zzz-none» ничего не нашёл: " + names().join(", "));
  spCancel();
  ok(document.activeElement?.matches?.("[data-sp-btn]"), "«Отмена»/Esc возвращает фокус на «Обзор…»: " + document.activeElement?.tagName);
  closeBulkModal();

  // Сервер без связи: текст с именем сервера
  const OFF = "20000003-0000-4000-8000-000000000000";
  const holder = document.createElement("div");
  holder.innerHTML = `<div class="gb-in"><input data-sp="probe:off" value="">${spBtn({ mode: "folder", sid: OFF })}</div>`;
  document.body.append(holder);
  holder.querySelector("[data-sp-btn]").click();
  ok(await until(() => SP && !SP.busy && (SP.items || SP.err)), "сервер без связи: ответ получен");
  ok(/^Сервер «.+» без связи\. Консоль не может показать его папки\.$/.test(SP.err || ""), "текст ошибки называет сервер: " + SP?.err);
  spCancel(); holder.remove();
});
}
