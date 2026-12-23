import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useT } from "../../../core/i18n/I18n";
import { pageOption } from "../../../core/nav/rulesPage";
import { menuItem } from "../../../tree/menuItems";
import { Icon } from "../../../ui/Icon";
import { Marked } from "../../../ui/Marked";
import { matches } from "../../../ui/pages";
import { Row } from "../SpecialRows";
import { usePage } from "../view";
import { deleteDocument, isDemoMode, useDocumentsList } from "./api";
import type { DocumentSummary } from "./types";

export interface FoundDocuments {
  row: boolean;
  open: boolean;
  list: DocumentSummary[];
  total: number;
  showNew: boolean;
  places: string[];
  onToggle: () => void;
}

export function useFoundDocuments(q: string): FoundDocuments {
  const t = useT();
  const { page } = usePage();
  const { items } = useDocumentsList();
  const [shown, setShown] = useState<boolean | null>(null);
  const self = matches(q, t("agt.doc.navGroup"));
  const list = items.filter(
    (d) => (page.type === "document" && page.id === d.id) || self || matches(q, d.name, d.description, d.id),
  );
  const showNew = q === "" || page.type === "newDocument" || self || matches(q, t("agt.doc.newAction"));
  const open = q !== "" || (shown ?? (page.type === "document" || page.type === "newDocument"));
  const row = q === "" || self || list.length > 0 || showNew;
  const places = row
    ? [
        "documents",
        ...(open
          ? [
              ...list.map(({ id }) => pageOption({ type: "document", id })),
              ...(showNew ? [pageOption({ type: "newDocument" })] : []),
            ]
          : []),
      ]
    : [];
  return {
    row,
    open,
    list: open ? list : [],
    total: items.length,
    showNew: open && showNew,
    places,
    onToggle: () => setShown(!open),
  };
}

export function DocumentRows({ found, q }: { found: FoundDocuments; q: string }) {
  const t = useT();
  const { page, open } = usePage();
  const queryClient = useQueryClient();

  if (!found.row) return null;

  const handleDelete = async (id: string) => {
    await deleteDocument(id);
    if (!isDemoMode()) {
      await queryClient.invalidateQueries({ queryKey: ["agt", "documents"] });
    }
    if (page.type === "document" && page.id === id) {
      open({ type: "documents" });
    }
  };

  return (
    <>
      <Row
        page={{ type: "documents" }}
        name={t("agt.doc.navGroup")}
        icon={<Icon name="book-open" size={18} />}
        label={<Marked text={t("agt.doc.navGroup")} q={q} />}
        count={found.total}
        open={found.open}
        ownPage
        onToggle={found.onToggle}
        own={[menuItem("new", t("agt.doc.newAction"), () => open({ type: "newDocument" }), { icon: "plus" })]}
      />
      {found.list.map((d) => (
        <Row
          key={d.id}
          page={{ type: "document", id: d.id }}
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
          page={{ type: "newDocument" }}
          level={1}
          icon={<Icon name="plus" size={18} />}
          label={<Marked text={t("agt.doc.newAction")} q={q} />}
          title={t("agt.doc.newSub")}
        />
      )}
    </>
  );
}
