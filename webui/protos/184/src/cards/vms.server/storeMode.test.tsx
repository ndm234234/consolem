import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, test, vi } from "vitest";
import ru from "../../../lang/ru.json";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { shown } from "../../core/draft/draft";
import { drafts, dropDrafts } from "../../core/draft/drafts";
import agtRu from "../../core/i18n/agt184.ru.json";
import { buildSystem } from "../../core/kinds/system";
import { SystemPart } from "../../core/kinds/SystemProvider";
import {
  ClusterStoreSummary,
  ServerStoreSection,
  storeCommand,
  storeInfoOf,
  StoreModeBadge,
  StoreModePicker,
  type ServerStoreObserved,
  type StoreMode,
} from "./storeMode";

const messages: Record<string, string> = { ...ru, ...agtRu };

function makeSystem(canPatch = true) {
  return buildSystem(
    {
      capabilities: {
        operations: canPatch ? ["patchUnit", "listUnits"] : ["listUnits"],
        features: [],
        sections: [],
      },
      limits: { pageMax: 100, idsMax: 100, selectMax: 50, watchMax: 100, scanPartsMax: 100 },
      ruleControls: [],
    },
    { items: [], layouts: [] },
  );
}

function makeServer(
  opts: {
    uid?: string;
    name?: string;
    ip?: string;
    storeMode?: StoreMode;
    store?: ServerStoreObserved;
    writable?: string[];
  } = {},
): Unit {
  return {
    uid: opts.uid ?? "srv-1",
    kind: "platform.server",
    name: opts.name ?? "srv-1",
    version: "1",
    parentId: null,
    domainId: "dom-1",
    properties: {
      ip: opts.ip ?? "10.0.0.10",
      ...(opts.storeMode !== undefined && { storeMode: opts.storeMode }),
    },
    ...(opts.writable !== undefined && { writable: opts.writable }),
    status: {
      link: "online",
      ...(opts.store !== undefined && { observed: { store: opts.store } }),
    },
  };
}

function renderRu(node: ReactNode, canPatch = true): string {
  return renderToStaticMarkup(
    <IntlProvider locale="ru" messages={messages}>
      <SystemPart system={makeSystem(canPatch)}>{node}</SystemPart>
    </IntlProvider>,
  );
}

interface ButtonProps {
  role?: string;
  onClick?: () => void;
  disabled?: boolean;
  children?: ReactNode;
}

function findRadioButtons(node: ReactNode, out: ReactElement<ButtonProps>[] = []): ReactElement<ButtonProps>[] {
  if (Array.isArray(node)) {
    for (const child of node as readonly ReactNode[]) findRadioButtons(child, out);
    return out;
  }
  if (!isValidElement<ButtonProps>(node)) return out;
  if (node.type === "button" && node.props.role === "radio") out.push(node);
  if (node.props.children !== undefined) findRadioButtons(node.props.children, out);
  return out;
}

afterEach(() => {
  dropDrafts();
});

describe("storeMode (Proto 184 / ADR-0150)", () => {
  test("StoreModeBadge рендерит Raft Лидера, Raft Вотера, Реплику, Door и пусто при отсутствии данных", () => {
    const leaderHtml = renderRu(
      <StoreModeBadge
        unit={makeServer({
          storeMode: "raft",
          store: { mode: "raft", state: "Leader", isLeader: true, quorumVoter: true, localJournal: true },
        })}
      />,
    );
    expect(leaderHtml).toContain("sm-bd leader");
    expect(leaderHtml).toContain("Raft · Лидер");

    const voterHtml = renderRu(
      <StoreModeBadge
        unit={makeServer({
          storeMode: "raft",
          store: { mode: "raft", state: "Follower", isLeader: false, quorumVoter: true, localJournal: true },
        })}
      />,
    );
    expect(voterHtml).toContain("sm-bd voter");
    expect(voterHtml).toContain("Raft · Вотер");

    const replicaHtml = renderRu(
      <StoreModeBadge
        unit={makeServer({
          storeMode: "replica",
          store: { mode: "replica", state: "Replica", quorumVoter: false, localJournal: true },
        })}
      />,
    );
    expect(replicaHtml).toContain("sm-bd replica");
    expect(replicaHtml).toContain("Реплика");

    const doorHtml = renderRu(
      <StoreModeBadge
        unit={makeServer({
          storeMode: "door",
          store: { mode: "door", state: "Door", quorumVoter: false, localJournal: false },
        })}
      />,
    );
    expect(doorHtml).toContain("sm-bd door");
    expect(doorHtml).toContain("Door");

    const legacyHtml = renderRu(<StoreModeBadge unit={makeServer()} />);
    expect(legacyHtml).toBe("");
  });

  test("storeInfoOf безопасно разбирает телеметрию и несоответствие режимов", () => {
    const info = storeInfoOf(
      makeServer({
        storeMode: "raft",
        store: {
          mode: "replica",
          state: "Replica",
          quorumVoter: false,
          localJournal: true,
          leaderId: "node-1",
          term: 4,
          commit: 120,
          applied: 119,
          voters: ["node-1", "node-2", "node-3"],
          replicas: ["srv-1"],
        },
      }),
    );
    expect(info.configured).toBe("raft");
    expect(info.actual).toBe("replica");
    expect(info.mismatch).toBe(true);
    expect(info.quorumVoter).toBe(false);
    expect(info.localJournal).toBe(true);
    expect(info.term).toBe(4);
    expect(info.commit).toBe(120);
    expect(info.applied).toBe(119);
    expect(info.voters).toEqual(["node-1", "node-2", "node-3"]);
    expect(info.replicas).toEqual(["srv-1"]);

    const empty = storeInfoOf(makeServer());
    expect(empty.effective).toBeNull();
    expect(empty.observed).toBeNull();
    expect(empty.mismatch).toBe(false);
  });

  test("ServerStoreSection показывает телеметрию, состав кластера, расхождение режима и учёт writable", () => {
    const unit = makeServer({
      uid: "srv-2",
      name: "srv-2",
      storeMode: "raft",
      writable: ["name", "storeMode"],
      store: {
        mode: "replica",
        state: "Replica",
        quorumVoter: false,
        localJournal: true,
        leader: "http://10.0.0.1:8401",
        term: 7,
        commit: 512,
        applied: 512,
        voters: ["srv-1", "srv-3", "srv-4"],
        replicas: ["srv-2"],
      },
    });
    const html = renderRu(<ServerStoreSection unit={unit} />);
    expect(html).toContain("Реплика");
    expect(html).toContain("512 / 512 · терм 7");
    expect(html).toContain("srv-1, srv-3, srv-4");
    expect(html).toContain("srv-2");
    expect(html).toContain("Запланированный режим: Raft-узел (требует перезапуска узла с новым флагом)");
    expect(html).toContain(
      "configstore -id srv-2 -http :8401 -raft &lt;this-host&gt;:8402 -data /var/lib/configstore -join http://10.0.0.1:8401",
    );

    // Выбор режима в ServerStoreSection записывает правку в общий черновик (План / Применить)
    let sectionTree: ReactNode = null;
    function ProbeSection() {
      const tree = ServerStoreSection({ unit });
      sectionTree = tree;
      return tree;
    }
    renderRu(<ProbeSection />);
    const findPicker = (
      node: ReactNode,
    ): ReactElement<{ onChange?: (m: StoreMode) => void; children?: ReactNode }> | null => {
      if (Array.isArray(node)) {
        for (const c of node as readonly ReactNode[]) {
          const hit = findPicker(c);
          if (hit) return hit;
        }
        return null;
      }
      if (!isValidElement<{ onChange?: (m: StoreMode) => void; children?: ReactNode }>(node)) return null;
      if (node.type === StoreModePicker) return node;
      return node.props.children !== undefined ? findPicker(node.props.children) : null;
    };
    const picker = findPicker(sectionTree);
    expect(picker).not.toBeNull();
    picker?.props.onChange?.("door");
    const draft = drafts.getState().drafts[unit.uid];
    expect(shown(unit, draft, ["properties", "storeMode"])).toBe("door");

    // После сохранения door при фактической replica показывается расхождение и команда -door
    const doorPlanned = makeServer({
      uid: "srv-2",
      name: "srv-2",
      storeMode: "door",
      writable: ["name", "storeMode"],
      store: { mode: "replica", state: "Replica", leader: "http://10.0.0.1:8401" },
    });
    const doorHtml = renderRu(<ServerStoreSection unit={doorPlanned} />);
    expect(doorHtml).toContain("Запланированный режим: Door-прокси");
    expect(doorHtml).toContain("configstore -id srv-2 -http :8401 -door -peers http://10.0.0.1:8401");

    // Без storeMode в writable селектор только на чтение
    const readonlyUnit = makeServer({
      uid: "srv-ro",
      name: "srv-ro",
      storeMode: "replica",
      writable: ["name"],
    });
    const roHtml = renderRu(<ServerStoreSection unit={readonlyUnit} />);
    expect(roHtml).toContain("Телеметрия хранилища конфигурации пока не поступила от узла.");
    expect(roHtml).toContain('role="radio" aria-checked="true" disabled=""');
  });

  test("StoreModePicker переключает режимы и генерирует подсказки команд для replica, door и raft", () => {
    const onChange = vi.fn();
    let captured: ReactNode = null;
    function Probe({ value }: { value: StoreMode }) {
      const tree = StoreModePicker({
        value,
        onChange,
        serverId: "workstation-1",
        leaderApi: "http://10.0.0.1:8401",
        voterCount: 1,
      });
      captured = tree;
      return tree;
    }

    const replicaHtml = renderRu(<Probe value="replica" />);
    expect(replicaHtml).toContain(
      "configstore -id workstation-1 -http :8401 -data /var/lib/configstore -replica -join http://10.0.0.1:8401",
    );
    expect(replicaHtml).not.toContain("sm-warn");

    const buttons = findRadioButtons(captured);
    expect(buttons).toHaveLength(3);
    buttons[1]?.props.onClick?.();
    buttons[2]?.props.onClick?.();
    buttons[0]?.props.onClick?.();
    expect(onChange).toHaveBeenNthCalledWith(1, "door");
    expect(onChange).toHaveBeenNthCalledWith(2, "raft");
    expect(onChange).toHaveBeenNthCalledWith(3, "replica");

    const doorHtml = renderRu(<Probe value="door" />);
    expect(doorHtml).toContain("configstore -id workstation-1 -http :8401 -door -peers http://10.0.0.1:8401");
    expect(doorHtml).not.toContain("sm-warn");

    const raftHtml = renderRu(<Probe value="raft" />);
    expect(raftHtml).toContain("sm-warn");
    expect(raftHtml).toContain("чётным (2)");
    expect(raftHtml).toContain(
      "configstore -id workstation-1 -http :8401 -raft &lt;this-host&gt;:8402 -data /var/lib/configstore -join http://10.0.0.1:8401",
    );
  });

  test("storeCommand возвращает корректные флаги для всех 3 режимов", () => {
    expect(storeCommand("replica")).toBe(
      "configstore -id <server-id> -http :8401 -data /var/lib/configstore -replica -join http://<leader>:8401",
    );
    expect(storeCommand("door", { serverId: "edge-1", leaderApi: "http://192.168.1.5:8401" })).toBe(
      "configstore -id edge-1 -http :8401 -door -peers http://192.168.1.5:8401",
    );
    expect(storeCommand("raft", { serverId: "core-3", leaderApi: "http://192.168.1.5:8401" })).toBe(
      "configstore -id core-3 -http :8401 -raft <this-host>:8402 -data /var/lib/configstore -join http://192.168.1.5:8401",
    );
  });

  test("ClusterStoreSummary агрегирует сводку кластера и скрывается без телеметрии", () => {
    expect(renderRu(<ClusterStoreSummary servers={[makeServer({ uid: "a" })]} />)).toBe("");

    const summaryHtml = renderRu(
      <ClusterStoreSummary
        servers={[
          makeServer({
            uid: "s1",
            name: "node-a",
            storeMode: "raft",
            store: {
              mode: "raft",
              state: "Leader",
              isLeader: true,
              commit: 99,
              voters: ["s1", "s2", "s3"],
              replicas: ["s4"],
            },
          }),
          makeServer({
            uid: "s4",
            name: "node-rep",
            storeMode: "replica",
            store: { mode: "replica", state: "Replica", commit: 99 },
          }),
          makeServer({
            uid: "s5",
            name: "node-door",
            storeMode: "door",
            store: { mode: "door", state: "Door" },
          }),
        ]}
      />,
    );
    expect(summaryHtml).toContain("Лидер: node-a");
    expect(summaryHtml).toContain("вотеров: 3");
    expect(summaryHtml).toContain("реплик: 1");
    expect(summaryHtml).toContain("door: 1");
    expect(summaryHtml).toContain("commit: 99");
  });
});
