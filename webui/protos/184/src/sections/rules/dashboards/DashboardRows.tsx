import { useQueryClient } from "@tanstack/react-query";
import { useT } from "../../../core/i18n/I18n";
import { pageOption } from "../../../core/nav/rulesPage";
import { menuItem } from "../../../tree/menuItems";
import { Icon } from "../../../ui/Icon";
import { Marked } from "../../../ui/Marked";
import { matches } from "../../../ui/pages";
import { Row } from "../SpecialRows";
import { usePage } from "../view";
import { Group } from "../work/Group";
import { deleteDashboard, isDemoMode, useDashboardsList } from "./api";
import type { DashboardSummary } from "./types";

export interface FoundDashboards {
  row: boolean;
  list: DashboardSummary[];
  total: number;
  showNew: boolean;
  places: string[];
}

export function useFoundDashboards(q: string): FoundDashboards {
  const t = useT();
  const { page } = usePage();
  const { items } = useDashboardsList();
  const self = matches(q, t("agt.dash.navGroup"));
  const list = items.filter(
    (d) => (page.type === "dashboard" && page.id === d.id) || self || matches(q, d.name, d.description, d.id),
  );
  const showNew = q === "" || page.type === "newDashboard" || self || matches(q, t("agt.dash.newAction"));
  const row = q === "" || self || list.length > 0 || showNew;
  const places = row
    ? [
        ...list.map(({ id }) => pageOption({ type: "dashboard", id })),
        ...(showNew ? [pageOption({ type: "newDashboard" })] : []),
      ]
    : [];
  return { row, list, total: items.length, showNew, places };
}

export function DashboardRows({ found, q }: { found: FoundDashboards; q: string }) {
  const t = useT();
  const { page, open } = usePage();
  const queryClient = useQueryClient();

  if (!found.row) return null;

  const handleDelete = async (id: string) => {
    await deleteDashboard(id);
    if (!isDemoMode()) {
      await queryClient.invalidateQueries({ queryKey: ["agt", "dashboards"] });
    }
    if (page.type === "dashboard" && page.id === id) {
      open({ type: "overview" });
    }
  };

  return (
    <Group
      id="dashboards"
      name={t("agt.dash.navGroup")}
      icon="layout-grid"
      count={found.total}
      forced={q !== ""}
      inside={page.type === "dashboard" || page.type === "newDashboard"}
      menu={[menuItem("new", t("agt.dash.newAction"), () => open({ type: "newDashboard" }), { icon: "plus" })]}
    >
      {found.list.map((d) => (
        <Row
          key={d.id}
          page={{ type: "dashboard", id: d.id }}
          level={1}
          name={d.name}
          icon={<Icon name="file-text" size={18} />}
          label={<Marked text={d.name} q={q} />}
          title={[d.name, d.description].filter(Boolean).join("\n")}
          count={d.views_count}
          own={[
            menuItem("delete", t("rules.delete"), () => void handleDelete(d.id), {
              danger: true,
            }),
          ]}
        />
      ))}
      {found.showNew && (
        <Row
          page={{ type: "newDashboard" }}
          level={1}
          icon={<Icon name="plus" size={18} />}
          label={<Marked text={t("agt.dash.newAction")} q={q} />}
          title={t("agt.dash.newSub")}
        />
      )}
    </Group>
  );
}
