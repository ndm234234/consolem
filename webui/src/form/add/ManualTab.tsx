import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { toast } from "../../ui/toasts";
import { rangeState } from "./addresses";
import {
  channelsOf,
  deviceKinds,
  inputsOf,
  inputsRange,
  isCamera,
  isGbt,
  isRtsp,
  newDevice,
  plainAddress,
  rtspUrls,
  vendorsOf,
  withVendor,
  type Device,
} from "./device";
import { parseGbt, sipOnServer } from "./gbt";
import { useSipUsers } from "./GbtNote";
import { lackIssues, typoIssues } from "./issues";
import { HowMany, KindChoice, ManualFields } from "./ManualFields";
import { editAdd, useAdd, useAddKept } from "./store";
import { TabFoot } from "./TabFoot";
import type { Facts } from "./useFacts";
import { useTakenId } from "./usePlanIssues";
import { usePush } from "./usePush";

const NONE: ReadonlySet<string> = new Set();
const ALL: ReadonlySet<string> = new Set(["ip", "last", "port", "lat", "lon", "azimuth"]);

/** Вкладка «По адресу»: одно устройство или диапазон адресов. */
export function ManualTab({ facts }: { facts: Facts }) {
  const t = useT();
  const system = useSystem();
  const push = usePush();
  const { hand, server, config, template, send } = useAdd((s) => s);
  const [many, setMany] = useAddKept("hand.many", false);
  const [last, setLast] = useAddKept("hand.last", "");
  const [own, setOwn] = useAddKept("hand.own", "");
  // Ошибку поля видно, когда из него ушли
  const [shown, setShown] = useState(NONE);
  const kinds = deviceKinds(system);
  const kind = hand.kind ?? kinds[0] ?? "camera";
  const camera = isCamera(system, kind);
  const acfa = system.kinds.get(kind)?.implements?.includes("vms.acs/1") === true;
  const archive = camera ? (facts.archiveOptions(server)[0]?.value ?? "") : "";
  const device = startDevice();
  function startDevice(): Device {
    const base = newDevice({ kind, archive, record: archive ? "motion" : "none" });
    // У ACFA производителя выбирает человек: первый из списка — случайный
    const vendor = acfa ? "" : (vendorsOf(system, kind)[0] ?? "");
    const first = hand.vendor === undefined ? withVendor(system, base, vendor) : base;
    return { ...first, ...hand };
  }
  const posted = !camera && !acfa;
  const serverId = posted ? own : facts.archiveServer(device.archive) || server || facts.firstServer;
  const gbt = isGbt(system, device);
  const sips = useSipUsers(gbt);

  const ranged = plainAddress(system, device) && camera;
  const range = many && ranged ? rangeState(device.ip, last) : null;
  const typos = typoIssues(system, device);
  const takenId = useTakenId(range ? "" : device.identifier, facts.domainId);
  const visible = typos.filter(
    (x) => x.field === "identifier" || (x.field && shown.has(x.field) && !(gbt && x.field === "ip")),
  );
  const blocked =
    visible.length > 0 ||
    (range && (!range.ips || (shown.has("last") && range.error))) ||
    (config === "template" && !template);

  /** Что мешает положить в план. */
  const why = (): string => {
    const channels = channelsOf(system, device);
    if (isRtsp(system, device) && channels < 2 && !rtspUrls(device).length) return t("add.need.rtsp");
    if (gbt) {
      const address = parseGbt(device.ip);
      if ("error" in address) return t(`add.err.gbt.${address.error}`);
      if (sips.state === "wait") return t("add.gbt.wait");
      const mine = { sip: address.sip, port: device.port };
      if (!sipOnServer(sips.list, serverId, mine).fits) return t("add.err.gbt.one");
    }
    const inputs = inputsRange(system, device);
    if (inputs && !inputsOf(system, device))
      return t("add.err.inputs", { lo: String(inputs.lo), hi: String(inputs.hi) });
    const [typo] = typos;
    if (typo) return t(typo.key, typo.values);
    const [lack] = lackIssues(system, device);
    if (!lack) return "";
    return lack.field === "port"
      ? t(lack.key)
      : t(camera ? (lack.field === "ip" ? "add.need.ip" : "add.need.model") : "add.need.all");
  };
  const put = () => {
    const reason = why();
    if (reason) {
      setShown(ALL);
      toast(reason);
    }
    if (reason || (!serverId && !posted)) return;
    const full = { ...device, config, template, send };
    const devices = range ? (range.ips ?? []).map((ip) => ({ ...full, ip, identifier: "" })) : [full];
    const n = push(devices.map((d) => ({ source: "hand", device: d, serverId, domainId: facts.domainId })));
    if (!n) return;
    setShown(NONE);
    setLast("");
    // Следующее устройство обычно такое же: меняется адрес и имя
    editAdd({ hand: { ...device, ip: "", rtsp: "", channelUrls: {}, name: "", identifier: "", short: "" } });
  };
  const change = (next: Device) => {
    if (next.vendor !== device.vendor) setShown(NONE);
    editAdd({ hand: next });
  };
  const several = (on: boolean) => {
    setMany(on);
    // Последний адрес начинается с первого: остаётся поправить последнюю цифру
    if (on && !last.trim()) setLast(device.ip);
  };

  return (
    <>
      <div className="plan-left-body">
        <div className="dev-wrap dev-wrap-scroll" style={{ overflow: "auto" }}>
          <div className="dev-manual">
            <div className="dev-grid dev-grid-man">
              {ranged && <HowMany many={many} onChange={several} />}
              <KindChoice
                kinds={kinds}
                kind={kind}
                onChange={(k) => {
                  setShown(NONE);
                  editAdd({ hand: { kind: k } });
                }}
              />
              <ManualFields
                device={device}
                facts={facts}
                serverId={serverId}
                issues={[...visible, ...takenId]}
                shown={shown}
                sips={sips}
                range={range && { ...range, last, setLast }}
                own={own}
                setOwn={setOwn}
                onShow={(name) => setShown(name ? new Set([...shown, name]) : ALL)}
                onRange={(first, to) => {
                  if (!ranged) return false;
                  setMany(true);
                  setLast(to);
                  editAdd({ hand: { ...device, ip: first } });
                  return true;
                }}
                onChange={change}
              />
            </div>
          </div>
        </div>
      </div>
      <TabFoot
        like={{ domainId: facts.domainId, vendor: device.vendor, model: device.model }}
        sends={!isRtsp(system, device) && !acfa}
      >
        <Button
          primary
          className="manual-to-plan"
          disabled={Boolean(blocked)}
          // Поле не теряет фокус до щелчка: иначе ошибка выключит кнопку раньше
          onMouseDown={(e) => e.preventDefault()}
          onClick={put}
        >
          {range?.ips ? t("add.toPlanRange", { n: range.ips.length }) : t("add.toPlan")}
        </Button>
      </TabFoot>
    </>
  );
}
