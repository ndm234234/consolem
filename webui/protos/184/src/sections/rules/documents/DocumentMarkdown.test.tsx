import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, test } from "vitest";
import { IntlProvider } from "react-intl";
import agtRu from "../../../core/i18n/agt184.ru.json";
import { loadPlace } from "../../../core/place/place";
import {
  appendDocumentRow,
  applyDocumentPatch,
  createDocument,
  deleteDocument,
  deleteDocumentRow,
  getDocument,
  listDocuments,
  resetDocumentDemoStore,
} from "./api";
import { DocumentMarkdown, splitDocumentMarkdown } from "./DocumentMarkdown";
import type { Document } from "./types";

const MESSAGES = agtRu as Record<string, string>;

async function enableDemoPlace() {
  await loadPlace(() =>
    Promise.resolve(new Response(JSON.stringify({ api: "/operator/v1", login: null, demo: true }))),
  );
  resetDocumentDemoStore();
}

function makeSampleDocument(): Document {
  return {
    id: "sample",
    name: "Тестовый документ",
    description: "Описание",
    updated_at: 1797936000,
    updated_by: "operator",
    markdown: [
      "# Заголовок отчёта",
      "",
      "{{view:kpi-main}}",
      "",
      "Встроенная таблица: {{table:metrics}}",
      "",
      "{{view:does-not-exist}}",
      "",
      "```md",
      "{{view:inside-code-block}}",
      "```",
    ].join("\n"),
    tables: [
      {
        id: "metrics",
        name: "Метрики",
        columns: [
          { key: "period", label: "Период", type: "text" },
          { key: "revenue", label: "Выручка", type: "currency", unit: "₽" },
          { key: "status", label: "Статус", type: "status" },
        ],
        rows: [
          { id: "r1", created_at: 1, values: { period: "W50", revenue: 1000, status: "Норма" } },
          { id: "r2", created_at: 2, values: { period: "W51", revenue: 1250, status: "Рост" } },
        ],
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

describe("DocumentMarkdown & splitDocumentMarkdown", () => {
  test("разбивает standalone и inline директивы view/table и не трогает блоки кода", () => {
    const segs = splitDocumentMarkdown(makeSampleDocument().markdown);
    expect(segs).toEqual([
      { type: "markdown", text: "# Заголовок отчёта\n" },
      { type: "view", id: "kpi-main" },
      { type: "markdown", text: "\nВстроенная таблица: " },
      { type: "table", id: "metrics" },
      { type: "view", id: "does-not-exist" },
      { type: "markdown", text: "\n```md\n{{view:inside-code-block}}\n```" },
    ]);
  });

  test("рендерит встроенные представления и аккуратный fallback для неизвестного вида", () => {
    const html = renderToStaticMarkup(
      <IntlProvider locale="ru" messages={MESSAGES}>
        <DocumentMarkdown document={makeSampleDocument()} />
      </IntlProvider>,
    );
    expect(html).toContain("<h1>Заголовок отчёта</h1>");
    expect(html).toContain("Главные KPI");
    expect(html).toContain("+25%");
    expect(html).toContain("Метрики");
    expect(html).toContain("W51");
    expect(html).toContain("Представление «does-not-exist» не найдено");
    expect(html).toContain("{{view:inside-code-block}}");
  });
});

describe("Documents demo store CRUD", () => {
  beforeEach(async () => {
    await enableDemoPlace();
  });

  test("загружает предустановленные документы weekly-finance и security-incidents", async () => {
    const list = await listDocuments();
    expect(list.map((x) => x.id)).toEqual(expect.arrayContaining(["weekly-finance", "security-incidents"]));
    const fin = await getDocument("weekly-finance");
    expect(fin.tables[0]?.rows).toHaveLength(4);
    expect(fin.views.map((v) => v.id)).toEqual(
      expect.arrayContaining(["kpi-summary", "rev-profit-chart", "weekly-table"]),
    );
  });

  test("поддерживает создание, добавление и удаление строк, patch apply и удаление документа", async () => {
    const created = await createDocument({
      name: "Оперативный отчёт",
      description: "Проверка CRUD",
      tables: [
        {
          id: "ops",
          name: "Операции",
          columns: [
            { key: "name", label: "Операция", type: "text" },
            { key: "count", label: "Число", type: "number" },
          ],
          rows: [],
        },
      ],
      views: [{ id: "ops-table", title: "Таблица", table_id: "ops", kind: "table" }],
      markdown: "# Оперативный отчёт\n\n{{view:ops-table}}",
    });
    expect(created.id).toBeTruthy();

    const afterAppend = await appendDocumentRow(created.id, "ops", {
      values: { name: "Импорт почты", count: 14 },
      source: "ai.document-update",
    });
    const addedRow = afterAppend.tables[0]?.rows[0];
    expect(afterAppend.tables[0]?.rows).toHaveLength(1);
    expect(addedRow?.values["count"]).toBe(14);

    const afterPatch = await applyDocumentPatch(created.id, {
      append_markdown: "## Итог\n\nГотово.",
      append_rows: { ops: [{ values: { name: "Сверка", count: 3 } }] },
    });
    expect(afterPatch.tables[0]?.rows).toHaveLength(2);
    expect(afterPatch.markdown).toContain("## Итог");

    const afterUpsert = await applyDocumentPatch(created.id, {
      upsert_rows: {
        ops: {
          key: "name",
          rows: [{ values: { name: "Сверка", count: 5 } }, { values: { name: "Архив", count: 2 } }],
        },
      },
    });
    expect(afterUpsert.tables[0]?.rows).toHaveLength(3);
    const updatedRow = afterUpsert.tables[0]?.rows.find((r) => r.values["name"] === "Сверка");
    expect(updatedRow?.values["count"]).toBe(5);

    const archiveRow = afterUpsert.tables[0]?.rows.find((r) => r.values["name"] === "Архив");
    const afterUpdateAndDelete = await applyDocumentPatch(created.id, {
      update_rows: { ops: [{ id: updatedRow?.id ?? "", values: { count: 9 } }] },
      delete_rows: { ops: [archiveRow?.id ?? ""] },
    });
    expect(afterUpdateAndDelete.tables[0]?.rows).toHaveLength(2);
    expect(afterUpdateAndDelete.tables[0]?.rows.find((r) => r.id === updatedRow?.id)?.values["count"]).toBe(9);

    const afterRowDel = await deleteDocumentRow(created.id, "ops", addedRow?.id ?? "");
    expect(afterRowDel.tables[0]?.rows).toHaveLength(1);

    const deleted = await deleteDocument(created.id);
    expect(deleted).toEqual({ deleted: true, id: created.id });
    const remaining = await listDocuments();
    expect(remaining.some((d) => d.id === created.id)).toBe(false);
  });
});
