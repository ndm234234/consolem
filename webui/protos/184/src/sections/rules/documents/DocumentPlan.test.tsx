import { renderToStaticMarkup } from "react-dom/server";
import { IntlProvider } from "react-intl";
import { describe, expect, test } from "vitest";
import ruBase from "../../../../lang/ru.json";
import agtRu from "../../../core/i18n/agt184.ru.json";
import type { useT } from "../../../core/i18n/I18n";
import { ChangeTable } from "../ChangeTable";
import { DocumentMarkdown } from "./DocumentMarkdown";
import { buildDocumentChanges, cleanDocumentForSave, documentsEditableEqual } from "./documentPlan";
import { DocumentPlanFoot } from "./DocumentPlanFoot";
import type { Document } from "./types";

type Translate = ReturnType<typeof useT>;

const MESSAGES: Record<string, string> = {
  ...(ruBase as Record<string, string>),
  ...(agtRu as Record<string, string>),
};

const t: Translate = (id, values) => {
  let text = MESSAGES[id] ?? id;
  if (values) {
    for (const [k, v] of Object.entries(values)) {
      text = text.replaceAll(`{${k}}`, String(v));
    }
  }
  return text;
};

function makeDoc(): Document {
  return {
    id: "weekly-finance",
    name: "Финансовый отчёт",
    description: "Еженедельная сводка",
    markdown: "# Финансы\n\n{{view:kpi-main}}",
    updated_at: 1797936000,
    updated_by: "operator",
    tables: [
      {
        id: "metrics",
        name: "Метрики",
        columns: [
          { key: "period", label: "Период", type: "text" },
          { key: "revenue", label: "Выручка", type: "currency", unit: "₽" },
        ],
        rows: [{ id: "r1", created_at: 1, values: { period: "W50", revenue: 1000 } }],
      },
    ],
    views: [
      {
        id: "kpi-main",
        title: "Главные KPI",
        table_id: "metrics",
        kind: "kpi",
        columns: ["revenue"],
      },
    ],
  };
}

describe("buildDocumentChanges & documentPlan helpers", () => {
  test("возвращает пустой список для null и неизменённой копии", () => {
    const saved = makeDoc();
    const copy = structuredClone(saved);
    expect(documentsEditableEqual(saved, copy)).toBe(true);
    expect(buildDocumentChanges(t, saved, null)).toEqual([]);
    expect(buildDocumentChanges(t, saved, copy)).toEqual([]);
  });

  test("отслеживает правку названия, описания и markdown (включая правку той же длины)", () => {
    const saved = makeDoc();
    const draft = structuredClone(saved);
    draft.name = "Отчёт за декабрь";
    draft.description = "Обновлённое описание";
    draft.markdown = "# Финанси\n\n{{view:kpi-main}}";

    const changes = buildDocumentChanges(t, saved, draft);
    expect(changes).toHaveLength(3);
    expect(changes[0]).toEqual({
      label: "Название",
      before: "Финансовый отчёт",
      after: "Отчёт за декабрь",
    });
    expect(changes[1]).toEqual({
      label: "Описание",
      before: "Еженедельная сводка",
      after: "Обновлённое описание",
    });
    expect(changes[2]?.label).toBe("Текст документа (Markdown)");
    expect(changes[2]?.before).not.toBe(changes[2]?.after);
  });

  test("отслеживает добавление, изменение схемы и удаление таблицы", () => {
    const saved = makeDoc();
    const draftAdd = structuredClone(saved);
    draftAdd.tables.push({
      id: "costs",
      name: "Расходы",
      columns: [
        { key: "item", label: "Статья", type: "text" },
        { key: "amount", label: "Сумма", type: "currency", unit: "₽" },
      ],
      rows: [],
    });
    expect(buildDocumentChanges(t, saved, draftAdd)).toEqual([
      {
        label: "Таблица «Расходы»",
        before: "—",
        after: "Расходы (2 кол.)",
      },
    ]);

    const draftEdit = structuredClone(saved);
    draftEdit.tables[0]?.columns.push({ key: "margin", label: "Маржа", type: "number", unit: "%" });
    const editChanges = buildDocumentChanges(t, saved, draftEdit);
    expect(editChanges).toHaveLength(1);
    expect(editChanges[0]?.label).toBe("Таблица «Метрики»");
    expect(editChanges[0]?.after).toContain("Маржа");

    const draftRemove = structuredClone(saved);
    draftRemove.tables = [];
    draftRemove.views = [];
    const removeChanges = buildDocumentChanges(t, saved, draftRemove);
    expect(removeChanges).toContainEqual({
      label: "Таблица «Метрики»",
      before: "Метрики",
      after: "удалена",
    });
    expect(removeChanges).toContainEqual({
      label: "Представление «Главные KPI»",
      before: expect.stringContaining("KPI-карточки") as string,
      after: "удалено",
    });
  });

  test("отслеживает добавление и изменение представлений", () => {
    const saved = makeDoc();
    const draft = structuredClone(saved);
    const firstView = draft.views[0];
    expect(firstView).toBeDefined();
    if (firstView) {
      draft.views[0] = {
        ...firstView,
        title: "KPI недели",
        kind: "bar",
        x_column: "period",
        y_columns: ["revenue"],
      };
    }
    draft.views.push({
      id: "tbl-all",
      title: "Вся таблица",
      table_id: "metrics",
      kind: "table",
      limit: 10,
    });

    const changes = buildDocumentChanges(t, saved, draft);
    expect(changes).toHaveLength(2);
    expect(changes[0]?.label).toBe("Представление «KPI недели»");
    expect(changes[0]?.before).toContain("Главные KPI");
    expect(changes[0]?.after).toContain("Столбчатый график");
    expect(changes[1]?.label).toBe("Представление «Вся таблица»");
    expect(changes[1]?.before).toBe("—");
    expect(changes[1]?.after).toContain("≤ 10");
  });

  test("cleanDocumentForSave очищает пустые ключи колонок, обрезает пробелы и сохраняет актуальные строки", () => {
    const saved = makeDoc();
    const draft = structuredClone(saved);
    draft.name = "  Новое имя  ";
    draft.description = "  Описание  ";
    const tbl = draft.tables[0];
    expect(tbl).toBeDefined();
    if (tbl) {
      tbl.rows = [];
      tbl.columns.push({ key: "   ", label: "Пустая", type: "text" });
      tbl.columns.push({ key: " notes ", label: " ", type: "text", unit: "  " });
    }

    const cleaned = cleanDocumentForSave(saved, draft);
    expect(cleaned.name).toBe("Новое имя");
    expect(cleaned.description).toBe("Описание");
    expect(cleaned.tables[0]?.rows).toHaveLength(1);
    expect(cleaned.tables[0]?.columns.map((c) => c.key)).toEqual(["period", "revenue", "notes"]);
    expect(cleaned.tables[0]?.columns[2]?.label).toBe("notes");
    expect(cleaned.tables[0]?.columns[2]?.unit).toBeUndefined();
  });
});

describe("DocumentPlanFoot & preview rendering", () => {
  test("DocumentPlanFoot скрыт без правок и показывает «Показать план» без кнопок «Сохранить» при правках", () => {
    const saved = makeDoc();
    const emptyHtml = renderToStaticMarkup(
      <IntlProvider locale="ru" messages={MESSAGES}>
        <DocumentPlanFoot
          document={saved}
          draft={null}
          onReset={() => undefined}
          onApply={(next) => Promise.resolve(next)}
        />
      </IntlProvider>,
    );
    expect(emptyHtml).toBe("");

    const draft = structuredClone(saved);
    draft.name = "Новое название";
    draft.description = "Новое описание";

    const html = renderToStaticMarkup(
      <IntlProvider locale="ru" messages={MESSAGES}>
        <DocumentPlanFoot
          document={saved}
          draft={draft}
          onReset={() => undefined}
          onApply={(next) => Promise.resolve(next)}
        />
      </IntlProvider>,
    );
    expect(html).toContain("Показать план (2)");
    expect(html).toContain("Сбросить");
    expect(html).toContain("Не применено");
    expect(html).not.toContain("Сохранить");
  });

  test("ChangeTable и DocumentMarkdown рендерят черновик без кнопок «Сохранить»", () => {
    const saved = makeDoc();
    const draft = structuredClone(saved);
    draft.name = "Обновлённый отчёт";
    draft.markdown = "# Обновлённый отчёт\n\n{{table:metrics}}";
    const changes = buildDocumentChanges(t, saved, draft);

    const html = renderToStaticMarkup(
      <IntlProvider locale="ru" messages={MESSAGES}>
        <ChangeTable changes={changes} before={t("plan.was")} after={t("plan.will")} />
        <DocumentMarkdown document={draft} onAppendRow={() => undefined} onDeleteRow={() => undefined} />
      </IntlProvider>,
    );
    expect(html).toContain("Обновлённый отчёт");
    expect(html).toContain("Было");
    expect(html).toContain("Станет");
    expect(html).not.toContain("Сохранить");
  });
});
