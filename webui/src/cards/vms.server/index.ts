import { isOf } from "../../core/kinds/abilities";
import type { MessageKey } from "../../core/i18n/languages";
import type { ProfileCard } from "../../core/kinds/card";
import { pluginKinds } from "../../core/kinds/plugin";
import { lazyPart } from "../../ui/lazyPart";
import { isAllocated } from "../../tree/servers/useServerMove";
import { hasNetwork } from "./ports";
import { planBlock } from "./planBlock";
import { PlanNote } from "./PlanNote";
import { PlanZone } from "./ServerTime";

/** Подписи плана веб-сервера, как в старой: «Веб-сервер: Порт HTTP» */
const WEB_PLAN: Readonly<Record<string, MessageKey>> = {
  enabled: "web.plan.enabled",
  httpPort: "web.plan.httpPort",
  httpsPort: "web.plan.httpsPort",
  urlPrefix: "web.plan.urlPrefix",
  cors: "web.plan.cors",
  recompress: "web.plan.recompress",
  rtspPort: "web.plan.rtspPort",
  rtspHttpPort: "web.plan.rtspHttpPort",
  onvifPort: "web.plan.onvifPort",
};

export const serverCard: ProfileCard = {
  for: "vms.server/1",
  tabs: (unit, system) => {
    const gen = { id: "gen", label: "server.tab.gen" } as const;
    const topo = { id: "topo", label: "topo.title" } as const;
    if (!isAllocated(unit)) return [gen, topo];
    const net = system.feature("serverNetwork") || hasNetwork(system.kinds.get(unit.kind));
    return [
      gen,
      { id: "cams", label: "server.tab.cams" },
      { id: "svc", label: "server.tab.svc" },
      ...(pluginKinds(system).length ? [{ id: "plugins", label: "plugins.title" } as const] : []),
      { id: "disk", label: "server.tab.disk" },
      ...(net ? [{ id: "net", label: "server.tab.net" } as const] : []),
      ...(isOf(system, unit.kind, "vms.webserver/1") ? [{ id: "web", label: "web.title" } as const] : []),
      topo,
    ];
  },
  Card: lazyPart(async () => (await import("./ServerCard")).ServerCard),
  PlanNote,
  planBlock,
  planValues: { timezoneId: PlanZone },
  planNames: { netmask: "server.net.mask" },
  planWords: { labels: (v, t) => (Array.isArray(v) && v.length ? t("plan.pieces", { n: v.length }) : "—") },
  planText: ([, name, field = ""], _, t) => {
    const yesNo = (on: MessageKey, off: MessageKey) => ({ true: { text: t(on) }, false: { text: t(off) } });
    if (name === "selfDiag") return { values: yesNo("server.sd.on", "server.sd.off") };
    if (name === "daylightSavingOff") return { values: yesNo("common.yes", "common.no") };
    if (name !== "webServer" || !WEB_PLAN[field]) return {};
    const label = { text: t(WEB_PLAN[field]) };
    if (field === "enabled") return { label, values: yesNo("web.on", "web.off") };
    if (field === "cors" || field === "recompress") return { label, values: yesNo("common.on", "common.off") };
    return { label };
  },
};
