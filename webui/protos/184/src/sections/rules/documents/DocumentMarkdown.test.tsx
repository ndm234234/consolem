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
import { asNumeric, buildNiceScale, DocumentViewBlock, formatCompactNumber } from "./DocumentViews";
import type { Document, DocumentTable } from "./types";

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

describe("DocumentViews negative and mixed +/- charts", () => {
  const cashflowTable: DocumentTable = {
    id: "cashflow",
    name: "Денежный поток",
    columns: [
      { key: "period", label: "Период", type: "text" },
      { key: "net", label: "Чистый поток", type: "currency", unit: "₽" },
    ],
    rows: [
      { id: "r1", created_at: 1, values: { period: "W1", net: 300_000 } },
      { id: "r2", created_at: 2, values: { period: "W2", net: -150_000 } },
      { id: "r3", created_at: 3, values: { period: "W3", net: 0 } },
    ],
  };

  test("formatCompactNumber компактно форматирует отрицательные числа и не выводит -0", () => {
    expect(formatCompactNumber(-150_000)).toMatch(/^[-−]150k$/);
    expect(formatCompactNumber(-1_486_150)).toMatch(/^[-−]1[.,]5M$/);
    expect(formatCompactNumber(-0)).toBe("0");
  });

  test("BarChartView строит отрицательные столбцы вниз от нулевой линии и пропускает 0", () => {
    const html = renderToStaticMarkup(
      <IntlProvider locale="ru" messages={MESSAGES}>
        <DocumentViewBlock
          table={cashflowTable}
          view={{
            id: "cf-bar",
            title: "Поток по неделям",
            table_id: "cashflow",
            kind: "bar",
            x_column: "period",
            y_columns: ["net"],
          }}
        />
      </IntlProvider>,
    );
    const zeroMatch = /y1="([0-9.]+)"[^>]*data-zero-line="true"/.exec(html);
    expect(zeroMatch).not.toBeNull();
    const zeroY = Number(zeroMatch?.[1]);

    const rects = [...html.matchAll(/<rect[^>]*y="([0-9.]+)"[^>]*height="([0-9.]+)"[^>]*><title>([^<]+)<\/title>/g)];
    // r3 === 0 пропускается -> ровно 2 столбца
    expect(rects).toHaveLength(2);
    const posBar = rects[0];
    const negBar = rects[1];
    expect(Number(posBar?.[1])).toBeLessThan(zeroY);
    expect(Number(posBar?.[2])).toBeGreaterThan(10);
    expect(posBar?.[3]).toContain("W1");

    expect(Number(negBar?.[1])).toBeCloseTo(zeroY, 2);
    expect(Number(negBar?.[2])).toBeGreaterThan(10);
    expect(negBar?.[3]).toContain("W2");
    expect(negBar?.[3]).toMatch(/[-−]150/);
  });

  test("LineChartView рисует нулевую линию и оставляет запас снизу для отрицательных точек", () => {
    const html = renderToStaticMarkup(
      <IntlProvider locale="ru" messages={MESSAGES}>
        <DocumentViewBlock
          table={cashflowTable}
          view={{
            id: "cf-line",
            title: "Тренд потока",
            table_id: "cashflow",
            kind: "line",
            x_column: "period",
            y_columns: ["net"],
          }}
        />
      </IntlProvider>,
    );
    const zeroMatch = /y1="([0-9.]+)"[^>]*data-zero-line="true"/.exec(html);
    expect(zeroMatch).not.toBeNull();
    const zeroY = Number(zeroMatch?.[1]);

    const circles = [...html.matchAll(/<circle[^>]*cy="([0-9.]+)"[^>]*><title>([^<]+)<\/title>/g)];
    expect(circles).toHaveLength(3);
    const posCy = Number(circles[0]?.[1]);
    const negCy = Number(circles[1]?.[1]);
    const zeroCy = Number(circles[2]?.[1]);
    expect(posCy).toBeLessThan(zeroY);
    expect(negCy).toBeGreaterThan(zeroY);
    // точка ниже нуля, но не выходит за нижнюю границу плота (padTop 16 + basePlotH 190 = 206)
    expect(negCy).toBeLessThanOrEqual(206);
    expect(zeroCy).toBeCloseTo(zeroY, 2);
  });

  test("asNumeric понимает Unicode-минус, пробелы и знаки валюты", () => {
    expect(asNumeric("−118 551,04 $")).toBeCloseTo(-118551.04, 2);
    expect(asNumeric("-$40 820.43")).toBeCloseTo(-40820.43, 2);
    expect(asNumeric(-147037.81)).toBeCloseTo(-147037.81, 2);
  });

  test("buildNiceScale строит круглые деления и всегда включает 0 при смешанных +/- данных", () => {
    const scale = buildNiceScale(-147037.81, 292064.19, 5);
    expect(scale.low).toBeLessThanOrEqual(-147037.81);
    expect(scale.high).toBeGreaterThanOrEqual(292064.19);
    expect(scale.ticks).toContain(0);
    expect(scale.ticks[0]).toBe(scale.low);
    expect(scale.ticks[scale.ticks.length - 1]).toBe(scale.high);
  });

  test("BarChartView на 13 неделях поворачивает длинные подписи оси X и рисует 5 отрицательных столбцов", () => {
    const weeklyTable: DocumentTable = {
      id: "financials",
      name: "Финансы",
      columns: [
        { key: "week", label: "Неделя", type: "text" },
        { key: "revenue", label: "Выручка", type: "currency", unit: "$" },
        { key: "profit", label: "Прибыль", type: "currency", unit: "$" },
      ],
      rows: [
        { id: "w1", created_at: 1, values: { week: "21–27 сен 2026", revenue: 70299.76, profit: -40820.43 } },
        { id: "w2", created_at: 2, values: { week: "28 сен – 04 окт 2026", revenue: 15770.75, profit: -118551.04 } },
        { id: "w3", created_at: 3, values: { week: "05–11 окт 2026", revenue: 71732.09, profit: 30119.03 } },
        { id: "w4", created_at: 4, values: { week: "12–18 окт 2026", revenue: 292064.19, profit: 26226.53 } },
        { id: "w5", created_at: 5, values: { week: "19–25 окт 2026", revenue: 22629.46, profit: -43281.61 } },
        { id: "w6", created_at: 6, values: { week: "26 окт – 01 ноя 2026", revenue: 101003.95, profit: 59641.89 } },
        { id: "w7", created_at: 7, values: { week: "02–08 ноя 2026", revenue: 160982.22, profit: 29996.63 } },
        { id: "w8", created_at: 8, values: { week: "09–15 ноя 2026", revenue: 92324.74, profit: -51687.08 } },
        { id: "w9", created_at: 9, values: { week: "16–22 ноя 2026", revenue: 190936.89, profit: 72556.69 } },
        { id: "w10", created_at: 10, values: { week: "23–29 ноя 2026", revenue: 73913.47, profit: 28729.23 } },
        { id: "w11", created_at: 11, values: { week: "30 ноя – 06 дек 2026", revenue: 11200.59, profit: -147037.81 } },
        { id: "w12", created_at: 12, values: { week: "07–13 дек 2026", revenue: 90362.97, profit: 64331.08 } },
        { id: "w13", created_at: 13, values: { week: "14–20 дек 2026", revenue: 265088.26, profit: 116473.22 } },
      ],
    };
    const html = renderToStaticMarkup(
      <IntlProvider locale="ru" messages={MESSAGES}>
        <DocumentViewBlock
          table={weeklyTable}
          view={{
            id: "rev-profit-chart",
            title: "Выручка и прибыль по неделям",
            table_id: "financials",
            kind: "bar",
            x_column: "week",
            y_columns: ["revenue", "profit"],
          }}
        />
      </IntlProvider>,
    );
    expect(html).toContain('data-zero-line="true"');
    expect(html).toContain(">0</text>");
    expect(html).toContain('transform="rotate(-35 ');
    const negRects = [...html.matchAll(/data-negative="true"/g)];
    expect(negRects).toHaveLength(5);
  });
});
