import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useDomains } from "../core/domain/domain";
import { useT } from "../core/i18n/I18n";
import type { MessageKey } from "../core/i18n/languages";
import { useText } from "../core/i18n/useText";
import { useSystem } from "../core/kinds/SystemProvider";
import { treeAt } from "../core/kinds/system";
import type { Place } from "../core/nav/link";
import { nav, useNav } from "../core/nav/nav";
import { parsePage } from "../core/nav/rulesPage";
import { groupPlace } from "../core/units/group";
import { unitQuery } from "../core/units/queries";
import { gpuOf } from "../tree/gpu";
import { useSelection, useSelectionShown } from "../tree/selection";
import { appLabel } from "./Rail";
import { SECTIONS } from "./sections";

const ACCESS: Readonly<Record<string, MessageKey>> = {
  roles: "access.roles",
  users: "access.users",
  ugroups: "access.groups",
  folders: "access.folders",
  keys: "access.keys",
  check: "access.check",
  cats: "access.catalogs",
  cmp: "access.comparison",
};
const RULES: Readonly<Record<string, MessageKey>> = {
  overview: "rules.overview",
  modes: "rules.modes",
  days: "rules.days",
  between: "rules.between",
  schedule: "rules.schedules",
  newSchedule: "rules.schedules",
  new: "rules.new",
  tasks: "rules.work.tasks",
  task: "rules.work.tasks",
  scripts: "script.title",
  script: "script.title",
  scenario: "rules.group.work",
};

/** Имя открытого места — в историю: «Оборудование › Входные группы». */
export function usePlaceTitle() {
  const t = useT();
  const text = useText();
  const place = useNav((s) => s.place);
  const pos = useNav((s) => s.pos);
  const was = useNav((s) => s.steps[s.pos]?.title);
  const system = useSystem();
  const id = place.app === "hw" ? treeAt(system, place)?.id : place.app;
  const app = system.apps.find((a) => a.id === id);
  const unit = useUnitTitle(place);
  const page = useSectionTitle(place);
  const name = place.app === "hw" ? unit : page;
  const section = app ? appLabel(app, t, text) : "";
  const title = name ? `${section} › ${name}` : section;
  useEffect(() => {
    if (title !== was) nav.getState().amend(pos, { title });
  }, [pos, title, was]);
}

function useUnitTitle({ app, node }: Place): string | undefined {
  const t = useT();
  const marked = useSelection((s) => s.ids.size);
  const selecting = useSelectionShown();
  const first = useDomains().data?.[0];
  const group = node === undefined ? null : groupPlace(node);
  const uid = group?.ownerId ?? node ?? "";
  const unit = useQuery({ ...unitQuery(uid), enabled: app === "hw" && uid !== "" }).data;
  if (selecting && marked > 1) return t("bulk.crumb", { n: marked });
  if (group?.group === "gpu") return gpuOf(unit)?.model;
  if (group) return t(group.group === "unalloc" ? "server.unallocated" : "tree.group.nofolder");
  return node === undefined ? first?.name : unit?.name;
}

function useSectionTitle({ app, node = "", option, topic, job }: Place): string | undefined {
  const t = useT();
  const client = useQueryClient();
  const system = useSystem();
  const page = parsePage(option);
  const rules = page.type === "newWork" ? page.what : page.type;
  const fixed = app === "rules" ? RULES[rules] : app === "acc" ? ACCESS[node || "roles"] : undefined;
  if (fixed) return t(fixed);
  if (app === "exp") return job === undefined ? t("exp.new") : undefined;
  return SECTIONS[app]
    ?.finds?.(system, t, client)
    .find(
      ({ place: p }) =>
        p.app === app &&
        (p.node ?? "") === node &&
        p.topic === topic &&
        p.option === (app === "sys" ? (option ?? "ntp") : option),
    )?.title;
}
