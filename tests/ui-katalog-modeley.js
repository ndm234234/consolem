/* Сценарии интерфейса: каталог по виду и ветка модели в окне «Добавить устройства», «По адресу».
   F21 — у каждого типа свой каталог; A2 — FFMPEG: экран, окно, поток, «Дополнительные параметры»; A3 — RTP stream;
   A4 — Virtual: папка с видео, «Проиграть файл один раз», IP-сервер на 4 камеры; F16 — USB (dshow) и «Формат видео»;
   F17 — «Каналы» у General Device (Axis, Bosch) и у RTSP из данных вида; F20 — Interop: адрес, порт 554 и 80;
   F26 — значок и строка плана об общем драйвере. На странице без ветки модели (index.html) сценарий себя пропускает.
   Запуск — tools/check_ui.py. */
with (appScope) {
UiCheck(async ({ ok, until, confirmWith }) => {
  const text = (sel) => document.querySelector(sel)?.textContent || "";
  const labels = () => [...document.querySelectorAll(".dev-manual label")].map((l) => l.textContent.trim());
  const comboList = (kind, vendor) => comboOptions({ src: vendor ? "model" : "vendor", ctx: { kind, vendor } }).map((o) => o.v);

  // ── F21: у каждого типа свой каталог ──
  const camV = comboList("camera");
  ok(camV.length > 300 && camV.includes("FFMPEG") && camV.includes("Interop"), "каталог камер: сотни производителей, FFMPEG и Interop на месте: " + camV.length);
  ok(!["PosXml", "POSLegacy", "Live Eye", "Commax Complex Server"].some((v) => camV.includes(v)), "в списке камер нет драйверов кассы");
  ok(comboList("acfa").join() === "ACFA,Parsec", "у ACFA свой список: " + comboList("acfa").join());
  ok(comboList("acfa", "Parsec").join() === "NC-8000,NC-2000" && comboList("acfa", "ACFA").join() === "Emulator", "модели ACFA: Parsec и ACFA");
  ok(comboList("eventsrc").includes("PosXml") && !comboList("eventsrc").includes("Hikvision"), "у источника событий — драйверы кассы");
  ok(comboList("ipsrv").includes("Hikvision"), "у «IP-устройства с хранилищем» — каталог IP-серверов");

  lanOpenWizard("manual");
  const m = wizd.manual;
  changeManualType("acfa");
  ok(m.vendor === "" && m.model === "", "тип ACFA: производитель камеры очищен вместе с моделью");
  ok(JSON.parse(document.querySelector('.dev-manual [data-combo]').dataset.combo).ctx.kind === "acfa", "поле «Производитель» у ACFA читает вид acfa");
  changeManualVendor("Parsec");
  ok(m.model === "NC-8000", "ACFA, Parsec: первая модель NC-8000: " + m.model);
  changeManualType("camera");
  ok(m.vendor === "" && m.model === "", "тип «IP-устройство»: производителя ACFA в каталоге камер нет — очищен");
  changeManualType("eventsrc");
  ok(posDrivers().includes(m.vendor), "источник событий: производитель — драйвер кассы: " + m.vendor);
  changeManualType("camera");
  ok(m.vendor === "", "с источника событий на камеру: драйвер кассы очищен");

  // ── A2, F16: FFMPEG ──
  changeManualVendor("FFMPEG");
  ok(comboList("camera", "FFMPEG").join() === "1 channel device,Dshow device (USB camera),Desktop capturer,Window capturer", "FFMPEG: четыре модели");
  ok(m.model === "1 channel device" && +m.port === 554, "«1 channel device»: порт по умолчанию 554: " + m.port);
  ok(labels().includes("Адрес источника") && !labels().includes("IP-адрес"), "«1 channel device»: подпись «Адрес источника»");
  ok(document.getElementById("devManIp").placeholder === "rtmp://192.168.1.50:1935/live/cam1", "пример адреса — первое значение examples ветки");
  ok(/rtsp:\/\/ или rtmp:\/\/.*1935/.test(text(".dev-addr-hints")), "подсказка называет rtsp://, rtmp:// и порты");
  ok(!!document.querySelector(".dev-manual input[placeholder]") && labels().includes("Имя пользователя") && labels().includes("Пароль"), "у «1 channel device» логин и пароль остались");
  ok(labels().includes("Дополнительные параметры") && /Параметры модели: 1 channel device/.test(text(".dev-model-hd")), "блок «Параметры модели: …» с полем «Дополнительные параметры»");

  updateManual("model", "Desktop capturer");
  ok(!document.getElementById("devManPort") && !labels().includes("Имя пользователя") && !labels().includes("Пароль"), "экран: порта, логина и пароля в форме нет");
  ok(document.getElementById("devManIp").placeholder === "gdigrab://desktop" && labels().includes("Адрес источника"), "экран: пример gdigrab://desktop");
  ok(!document.querySelector(".dev-range") && !document.querySelector(".dev-ipmode"), "у модели со своим адресом нет диапазона");
  ok(!document.querySelector('.dev-manual [data-tip="Определить модель по данным подключения"]'), "кнопки «Определить» нет");
  ok(!!document.querySelector(".dev-model.dev-appear"), "блок модели проявляется классом dev-appear");
  const fmt = () => (document.querySelector('[data-sm="captureFormat"]')?.options ? [...document.querySelector('[data-sm="captureFormat"]').options] : []).map((o) => o.value);
  ok(fmt().join() === "MJPEG,YUV422,H.264", "экран: «Формат видео» — MJPEG, YUV422, H.264: " + fmt().join());
  m.ip = "gdigrab://desktop";
  ok(!manualFieldErrors(m, true).ip && modelAddrWarn(m) === "", "gdigrab://desktop проходит: IPv4 не нужен, предупреждения нет");
  m.ip = "10.0.0.1";
  ok(/Адрес не похож на пример модели: gdigrab:\/\/desktop\. Проверить адрес\./.test(modelAddrWarn(m)), "чужой вид адреса — мягкое предупреждение: " + modelAddrWarn(m));
  const keep = addPlan.rows.length;
  planAddManual();
  ok(addPlan.rows.length === keep + 1, "предупреждение «В план» не блокирует");
  addPlan.rows.pop();

  updateManual("model", "Window capturer");
  ok(JSON.stringify([...document.querySelector('[data-sm="captureFormat"]').options].map((o) => o.value)) === '["MJPEG","YUV422","H.264","MPEG4"]', "окно: к списку формата добавлен MPEG4");
  ok(/Звука у окна нет/.test(text(".dev-addr-hints")), "окно: подсказка про звук");
  ok(modelAddr(m).examples[0] === 'gdigrab://"Блокнот"', "окно: пример адреса с заголовком в кавычках");

  updateManual("model", "Dshow device (USB camera)");
  ok(labels().includes("Адрес USB-камеры") && document.getElementById("devManIp").placeholder === "dshow://Integrated Camera", "USB: подпись и пример адреса");
  ok(fmt().join() === "MJPEG,YUV422", "USB: «Формат видео» — MJPEG, YUV422");
  ok(/MJPEG подходит для просмотра и записи/.test(text(".dev-model")), "USB: подсказка про детекторы под полем формата");
  m.ip = "dshow1://Cam B";
  ok(modelAddrWarn(m) === "", "dshow1://имя проходит без предупреждения");
  m.ip = "dshow://Integrated Camera";

  // Экран добавляется без ошибки IPv4: запрос уходит с адресом gdigrab://desktop и без порта, логина, пароля
  updateManual("model", "Desktop capturer");
  m.ip = "gdigrab://desktop";
  m.kp.ffmpegOptions = "-draw_mouse 1 -framerate 15";
  ok(!missingDeviceCredentials(m), "экран: логин и пароль не нужны, устройство включено");
  const s = { id: wizd.server || "x", type: "folder", devices: devicePool };
  const node = manualNode(m, s, false, { devMode: "current", templateId: "" });
  ok(node.ip === "gdigrab://desktop" && node.port === undefined && node.kp.ffmpegOptions === "-draw_mouse 1 -framerate 15" && node.kp.captureFormat === "MJPEG", "узел экрана: адрес, без порта, свои поля модели");
  const body = nodeCreate(node);
  ok(body.ip === "gdigrab://desktop" && body.ffmpegOptions === "-draw_mouse 1 -framerate 15" && body.captureFormat === "MJPEG" && !("port" in body) && !("kp" in body), "запрос: поля модели как свойства вида");
  planAddManual();
  planApply();
  if (document.getElementById("confirm")?.classList.contains("open")) await confirmWith();
  ok(await until(() => !addPlan.applying && addPlan.added.length === 1, 30000), "экран добавлен без ошибки IPv4");
  const got = (await API.get("/units", { ids: addPlan.added[0]?.id })).items[0];
  ok(got?.properties?.ip === "gdigrab://desktop" && got.properties.ffmpegOptions === "-draw_mouse 1 -framerate 15" && got.properties.vendor === "FFMPEG", "сервер сохранил адрес и «Дополнительные параметры»");
  // карточка камеры показывает те же поля драйвера (блок берёт поле, которое открыла ветка)
  const cam = find(addPlan.added[0]?.id)?.n;
  const sch = cam && drvUnitSchema(cam);
  ok(!!sch?.properties?.ffmpegOptions && sch.properties.ffmpegOptions["x-hidden"] === false, "схема объекта сервера открывает «Дополнительные параметры» у камеры FFMPEG");

  // ── A3: RTP ──
  changeManualVendor("RTP stream device");
  ok(m.model === "RTP stream" && labels().includes("Адрес потока") && !document.getElementById("devManPort"), "RTP: подпись «Адрес потока», порта нет");
  ok(document.getElementById("devManIp").placeholder === "rtp://239.0.0.1:5000/192.168.1.20", "RTP: пример адреса");
  ok(/«;».*«\/»/.test(text(".dev-addr-hints")), "RTP: подсказка про «;» и «/» на Linux");
  ok(labels().includes("Путь к SDP-файлу") && document.querySelector('[data-sm="sdpPath"]').placeholder === "/opt/sdp/camera1.sdp", "RTP: поле «Путь к SDP-файлу» с примером");
  ok(/ngp/.test(text(".dev-model")), "RTP: подсказка называет пользователя ngp");

  // ── A4: Virtual ──
  changeManualVendor("Virtual");
  updateManual("model", "TestDevice");
  ok(labels().includes("Папка с видео") && !!document.querySelector('[data-sm="playOnce"]'), "Virtual: «Папка с видео» и «Проиграть файл один раз»");
  // Пробел A36 (прототип 126): у ветки Virtual поле ip скрыто, прототип прячет и порт; страница без этого пробела (index.html до переноса) их показывает
  ok(!labels().includes("IP-адрес") && !document.getElementById("devManIp") && !document.getElementById("devManPort") && labels().includes("Пароль"), "Virtual: адреса и порта нет, логин и пароль на месте");
  ok(/Выключено: камера проигрывает видео снова и снова/.test(text("[data-sm-hint=playOnce]")), "переключатель выключен: пояснение «Выключено…»");
  document.querySelector('[data-sm="playOnce"]').parentElement.click();
  ok(m.kp.playOnce === true && /Включено: камера проиграет видео один раз и остановится/.test(text("[data-sm-hint=playOnce]")), "переключатель включён: пояснение «Включено…»");
  updateManual("model", "Virtual IP server");
  ok(m.channels === 4 && text(".dev-model-note") === "Консоль добавит IP-сервер и 4 камеры. Папку и флажок получит каждая камера.", "Virtual IP server: по умолчанию 4 камеры, строка под полем «Каналы» точно по карточке: " + text(".dev-model-note"));
  m.kp.videoFolder = "/opt/video/test"; m.kp.playOnce = true;
  const vn = manualNode(m, s, true, { devMode: "current", templateId: "" });
  ok(vn.type === "ipsrv" && vn.model === "Virtual IP server" && vn.devices.length === 4 && !vn.kp, "Virtual IP server: IP-сервер и 4 камеры");
  ok(vn.devices.every((c, i) => c.vendor === "Virtual" && c.vch === i + 1 && c.kp.videoFolder === "/opt/video/test" && c.kp.playOnce === true), "камеры каналов: производитель Virtual, videoChannel, папка и флажок у каждой");

  // ── F17: General Device ──
  changeManualVendor("Axis");
  updateManual("model", "General Device");
  ok(comboList("camera", "Bosch").includes("generic") && comboList("camera", "Bosch").includes("General Device") && comboList("camera", "Bosch").includes("NBN-73023"), "Bosch: generic и General Device добавлены к прежним моделям");
  ok(comboList("ipsrv", "Axis").includes("General Device"), "General Device есть и в каталоге IP-серверов");
  ok(modelChannelsOn(m) && labels().includes("Каналы") && /Параметры модели: General Device/.test(text(".dev-model-hd")), "General Device: поле «Каналы» в блоке модели");
  ok(m.channels === 1 && /Консоль добавит одну камеру/.test(text(".dev-model-note")), "один канал: «Консоль добавит одну камеру»");
  changeManualChannels(3);
  ok(text(".dev-model-note") === "Консоль добавит IP-сервер и 3 камеры: от «Канал 1» до «Канал 3».", "3 канала: строка точно по карточке: " + text(".dev-model-note"));
  changeManualChannels(5);
  ok(text(".dev-model-note") === "Консоль добавит IP-сервер и 5 камер: от «Канал 1» до «Канал 5».", "5 каналов: «камер»: " + text(".dev-model-note"));
  changeManualChannels(3);
  Object.assign(m, { user: "root", pass: "x", ip: "10.0.0.8", port: 80, name: "" });
  const gn = manualNode(m, s, false, { devMode: "current", templateId: "" });
  ok(gn.type === "ipsrv" && gn.model === "General Device" && gn.name === "Axis General Device" && gn.devices.length === 3, "General Device: IP-сервер «Axis General Device» и 3 камеры");
  ok(gn.devices.map((c) => c.name).join() === "Канал 1,Канал 2,Канал 3" && gn.devices.map((c) => c.vch).join() === "1,2,3", "камеры «Канал 1…3» с videoChannel 1…3");
  const gb = nodeCreate(gn);
  ok(gb.children?.length === 3 && !("channels" in gb) && gb.children.every((c) => c.vendor === "Axis"), "запрос: «Каналы» не уходит, камеры — дочерние");
  changeManualVendor("Hikvision");
  ok(!modelChannelsOn(m) && m.channels === 1 && rtspChannelsOf(m) === 1, "другой производитель: каналов снова 1");
  // RTSP: «Каналы» из данных вида, на старом месте
  changeManualVendor("RTSP");
  ok(modelChannelsOn(m) && !document.querySelector(".dev-model") && labels().includes("Каналы"), "RTSP: поле «Каналы» из ветки, на прежнем месте, не в блоке модели");
  changeManualChannels(5);
  ok(rtspChannelsOf(m) === 5 && m.model === "5_channel_device" && document.querySelectorAll("[data-rtsp-ch]").length === 5, "RTSP: 5 каналов — модель 5_channel_device, таблица адресов");
  changeManualChannels(1);

  // ── F20: Interop ──
  changeManualVendor("Interop");
  ok(m.model === "generic" && +m.port === 554, "Interop: модель generic, порт 554: " + m.port);
  ok(labels().includes("Адрес камеры") && document.getElementById("devManIp").placeholder === "192.168.10.5:Server1:3", "Interop: «Адрес камеры» и пример");
  ok(document.getElementById("devManIp").parentElement.classList.contains("dev-addr3") && !!document.getElementById("devManPort"), "Interop: адрес на 3 столбца, порт рядом");
  ok(/Имя сервера учитывает регистр/.test(text(".dev-addr-hints")) && /TCP: порт RTSP.*HTTP и HTTPS: порт веб-сервера/.test(text(".dev-addr-hints")), "Interop: подсказки адреса и порта");
  m.ip = "192.168.10.5:Server1:3";
  ok(!manualFieldErrors(m, true).ip && modelAddrWarn(m) === "", "адрес Interop проходит: IPv4 не нужен");
  m.ip = "192.168.10.5";
  ok(/Адрес не похож на пример модели: 192\.168\.10\.5:Server1:3/.test(modelAddrWarn(m)), "Interop: адрес без имени сервера — предупреждение");
  const tr = () => [...document.querySelector('[data-sm="transport"]').options].map((o) => o.value).join();
  ok(tr() === "tcp,http,https", "«Протокол передачи»: TCP, HTTP, HTTPS: " + tr());
  ok(modelSchema(m).transport["x-enum-labels"].https.text === "Туннелирование RTSP через HTTPS", "новое значение https подписано");
  const ssel = document.querySelector('[data-sm="maxPlaybackSpeed"]');
  ok(ssel && ssel.options[0].value === "0" && ssel.options[0].textContent === "Как на локальном сервере" && ssel.options.length === 7 && ![...ssel.options].some((o) => o.value === ""), "«Наибольшая скорость»: значение 0 «Как на локальном сервере», 1×…32×, пустого пункта нет");
  ok(!/x-ui-empty|x-enum-descriptions/.test(JSON.stringify(KINDS.get("camera").schema)), "в схеме камеры нет новых ключей x-ui-empty и x-enum-descriptions");
  const tsel = document.querySelector('[data-sm="transport"]');
  tsel.value = "http"; tsel.dispatchEvent(new Event("change"));
  ok(+m.port === 80 && m.kp.transport === "http", "протокол HTTP: порт сам стал 80: " + m.port);
  const tsel2 = document.querySelector('[data-sm="transport"]');
  tsel2.value = "https"; tsel2.dispatchEvent(new Event("change"));
  ok(+m.port === 80, "HTTPS: порт 80");
  const tsel3 = document.querySelector('[data-sm="transport"]');
  tsel3.value = "tcp"; tsel3.dispatchEvent(new Event("change"));
  ok(+m.port === 554, "TCP: порт снова 554: " + m.port);
  updateManual("port", "8554");
  const tsel4 = document.querySelector('[data-sm="transport"]');
  tsel4.value = "http"; tsel4.dispatchEvent(new Event("change"));
  ok(+m.port === 8554, "порт, который человек правил, протокол не меняет");
  ok(!!document.querySelector('[data-sm="liveFromLocalServer"]') && /Выключено: консоль берёт живое видео с центрального сервера/.test(text("[data-sm-hint=liveFromLocalServer]")), "переключатель «Живое видео с локального сервера»");

  // ── F26: общий драйвер ──
  const short = "Общий драйвер. Сервер добавит устройство, только если оно отвечает.";
  ok(modelWarnText({ type: "camera", vendor: "ONVIF generic", model: "generic" }) === short, "generic: общий текст");
  ok(modelWarnText({ type: "camera", vendor: "Bosch", model: "General Device" }) === short, "Bosch General Device: общий текст");
  ok(/Ввести логин и пароль устройства и выбрать модель/.test(modelWarnText({ type: "camera", vendor: "Axis", model: "General Device" })), "Axis General Device: длинный текст");
  ok(modelWarnText({ type: "camera", vendor: "Hikvision", model: "DS-2CD2143G2" }) === "" && modelWarnText({ type: "camera", vendor: "Hikvision", model: "" }) === "", "обычная модель: значка нет");
  changeManualVendor("Axis");
  updateManual("model", "General Device");
  const ic = document.querySelector(".dev-manual .dev-warn-ic");
  ok(ic && ic.getAttribute("aria-label") === "Ограничения общего драйвера" && /Ввести логин и пароль устройства/.test(ic.dataset.tip), "в форме: значок у поля «Модель» с подсказкой");
  updateManual("model", "P3245-LV");
  ok(!document.querySelector(".dev-manual .dev-warn-ic"), "другая модель: значка нет");

  // Найденное в сети: кандидат Axis «General Device». С сервера, а не из набора страницы: в сборке WebUI набора нет.
  // Итог прошлого поиска есть у «Домена 2» набора demo
  const netFound = (await API.get("/units/10000002-0000-4000-8000-000000000000/discovery")).candidates;
  ok(netFound.some((x) => x.vendor === "Axis" && x.model === "General Device" && x.support === "manual"), "найденное на сервере: кандидат Axis General Device (support manual) есть, всего " + netFound.length);
  ok(modelWarnHtml({ type: "camera", vendor: "Axis", model: "General Device" }).includes("dev-warn-ic"), "значок для найденного устройства строится из ветки");

  // Окно «Применить план»: строка с числом общих драйверов, окно открывается из-за неё
  addPlan.rows.length = 0;
  Object.assign(m, { vendor: "ONVIF generic", model: "generic", ip: "10.0.0.31", port: 80, user: "admin", pass: "x", arch: "", record: "none", kp: {} });
  planAddManual();
  ok(addPlan.rows.length === 1, "строка с общим драйвером в плане");
  planApply();
  const dlg = document.body.textContent;
  ok(/Устройства с общим драйвером: 1\. Сервер добавит их, только если они отвечают\./.test(dlg), "«Применить план» называет число устройств с общим драйвером");
  document.getElementById("confirmCancel")?.click();

  // ── Строки плана: адрес и повторы ──
  // General Device на N каналов: обычные проверки адреса (F1)
  addPlan.rows.length = 0;
  lanOpenWizard("manual");
  const m2 = wizd.manual;
  changeManualVendor("Axis");
  updateManual("model", "General Device");
  changeManualChannels(3);
  Object.assign(m2, { ip: "10.0.0.41", port: 80, user: "root", pass: "x", arch: "", record: "none" });
  planAddManual();
  const grow = addPlan.rows[addPlan.rows.length - 1];
  ok(grow && planRowChannels(grow) === 3, "строка плана: General Device на 3 канала");
  planSetField(grow, "ip", "");
  ok(planRowIssues(grow).some((x) => x.err && /Укажите IP-адрес/.test(x.text)), "3 канала, адрес пустой: строка с ошибкой");
  planSetField(grow, "ip", "abc");
  ok(planRowIssues(grow).some((x) => x.err), "3 канала, адрес «abc»: строка с ошибкой");
  addPlan.rows.length = 0;

  // F2: экран на двух серверах — два устройства (адрес модели считается в пределах сервера)
  const srvs = planServerList();
  ok(srvs.length >= 2, "в домене окна не меньше двух серверов: " + srvs.length);
  changeManualVendor("FFMPEG");
  updateManual("model", "Desktop capturer");
  Object.assign(m2, { ip: "gdigrab://desktop", arch: "", record: "none" });
  wizd.planServer = srvs[0].id;
  planAddManual();
  wizd.planServer = srvs[1].id;
  Object.assign(m2, { ip: "gdigrab://desktop" });
  planAddManual();
  ok(addPlan.rows.length === 2 && addPlan.rows[0].serverId !== addPlan.rows[1].serverId, "два «Desktop capturer» для двух серверов вошли в план: " + addPlan.rows.length);
  ok(!addPlan.rows.some((r) => planRowIssues(r).some((x) => /уже есть/.test(x.text))), "повтора нет: у строк нет ошибки «адрес уже есть»");
  Object.assign(m2, { ip: "gdigrab://desktop" });
  planAddManual();
  ok(addPlan.rows.length === 2, "тот же экран на том же сервере — повтор, строка не добавлена");

  // F16: «Задать для отмеченных» не трогает свой адрес модели
  addPlan.sel = new Set(addPlan.rows.map((r) => r.pid));
  addPlan.bulk = { ip: "10.9.0.1" };
  planBulkApply();
  ok(addPlan.rows.every((r) => r.r.ip === "gdigrab://desktop"), "групповая правка IP: адрес gdigrab:// не перезаписан");
  addPlan.rows.length = 0;

  // F26: значок на карточке найденного устройства
  wizd.foundDomain = wizd.domain = "10000002-0000-4000-8000-000000000000";
  setDeviceTab("search");
  refreshDeviceSearch();
  await until(() => wizd.devState !== "searching");
  const cand = (wizd.devResults || []).find((r) => r.id === "f0000013" || (r.vendor === "Axis" && r.model === "General Device"));
  ok(!!cand, "в найденных есть Axis General Device");
  ok(cand && deviceResultCard(cand).includes("dev-warn-ic"), "карточка найденного устройства: значок общего драйвера");
});
}
