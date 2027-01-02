/** Место консоли: что открыто. */
export interface Place {
  app: string;
  /** Раздел с деревом, где открыто место: пишет навигация, если таких разделов несколько (NavState.treeOf) */
  tree?: string;
  node?: string;
  tab?: string;
  slice?: string;
  group?: string;
  /** Карточка по схеме: все параметры или основные */
  form?: string;
  /** Страница «Опций» */
  option?: string;
  /** Ключ на странице «Лицензии» */
  licenseKey?: string;
  /** Событие журнала */
  event?: string;
  /** Задание «Экспорта» */
  job?: string;
  /** Глава «Обучения» */
  topic?: string;
  /** Момент, с которого смотреть архив камеры: ISO-время */
  at?: string;
  /** Ход правила: списком или схемой */
  look?: "list" | "scheme";
}

// Прежние имена срезов: разосланный адрес не должен протухать
const SLICE_OF_APP: Record<string, string> = { dev: "cam", srvs: "srv" };
const SLICE_OF_VIEW: Record<string, string> = { sys: "srv" };

/** Прямая ссылка: #node=…&tab=…&slice=…&group=…, #opt=…, #log, #log=ev:…, #learn=…, #rule=…&view=scheme&tab=runs, #task=… */
export function parseLink(hash: string): Place | null {
  const log = /^#log(?:=ev:([0-9a-f-]{36}))?$/i.exec(hash);
  if (log) return { app: "log", ...(log[1] && { event: log[1] }) };
  const learn = /^#learn=([\w.-]+)$/.exec(hash);
  if (learn?.[1]) return { app: "learn", topic: learn[1] };

  const p = new URLSearchParams(hash.replace(/^#/, ""));
  const option = p.get("opt");
  if (option) return { app: "sys", option };
  const rule = p.get("rule");
  if (rule) {
    const tab = p.get("tab");
    const look = p.get("view");
    return {
      app: "rules",
      option: `rule|${rule}`,
      ...(tab && { tab }),
      ...(look && { look: look === "scheme" ? "scheme" : "list" }),
    };
  }
  const task = p.get("task");
  if (task) return { app: "rules", option: `task|${task}` };
  const script = p.get("script");
  if (script) return { app: "rules", option: `script|${script}` };
  // Сценарий — по своему объекту: есть ли у него ход, решает раздел
  const scenario = p.get("scenario");
  if (scenario) return { app: "rules", option: `scenario|${scenario}` };
  const node = p.get("node");
  if (!node) return null;
  const view = p.get("view");
  const named = p.get("slice");
  const slice = named
    ? (SLICE_OF_APP[named] ?? named)
    : (SLICE_OF_APP[p.get("app") ?? ""] ?? (view ? (SLICE_OF_VIEW[view] ?? view) : undefined));
  const group = p.get("group");
  const form = p.get("form");
  const at = p.get("at");
  return {
    app: "hw",
    node,
    tab: p.get("tab") ?? "gen",
    ...(slice && { slice }),
    ...(group && { group }),
    ...(form && { form }),
    ...(at && Number.isFinite(Date.parse(at)) && { at }),
  };
}

/** Ссылка на объект для «Открыть в новой вкладке» и «Копировать ссылку». */
export function nodeLink(place: { node: string; slice: string; group: string; tab: string; at?: string }): string {
  return `#${new URLSearchParams(place).toString()}`;
}
