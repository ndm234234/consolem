import { useMemo, useState } from "react";
import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import statusTones from "./statusTones.json";
import type {
  DocumentCellValue,
  DocumentColumn,
  DocumentRow,
  DocumentRowInput,
  DocumentTable,
  DocumentView,
} from "./types";

const SERIES_COLORS = [
  "var(--one-accent, #2563eb)",
  "var(--one-success-icon, #16a34a)",
  "var(--one-warning-icon, #d97706)",
  "var(--one-danger, #dc2626)",
  "#7c3aed",
  "#0891b2",
];

export function asNumeric(v: DocumentCellValue | undefined): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const normalized = v
      .trim()
      .replace(/[\u2212\u2013\u2014]/g, "-")
      .replace(/[\s\u00a0]+/g, "")
      .replace(/[$€£₽¥%]/g, "")
      .replace(",", ".");
    if (normalized !== "" && normalized !== "-") {
      const n = Number(normalized);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

export function formatNumber(n: number, maxFrac = 1): string {
  const isInt = Number.isInteger(n);
  return new Intl.NumberFormat(undefined, {
    maximumFractionDigits: isInt ? 0 : maxFrac,
  }).format(n);
}

export function formatCompactNumber(n: number): string {
  const clean = Math.abs(n) < 1e-9 ? 0 : n;
  const abs = Math.abs(clean);
  if (abs >= 1_000_000) return `${formatNumber(clean / 1_000_000, 1)}M`;
  if (abs >= 1_000) return `${formatNumber(clean / 1_000, 1)}k`;
  return formatNumber(clean, 1);
}

export function formatCellValue(
  value: DocumentCellValue | undefined,
  col: DocumentColumn,
  yesLabel: string,
  noLabel: string,
  emptyLabel: string,
): string {
  if (value === undefined || value === "") return emptyLabel;
  if (col.type === "boolean") return value ? yesLabel : noLabel;
  if (col.type === "currency" || col.type === "number") {
    const num = asNumeric(value);
    if (num !== null) {
      const formatted = formatNumber(num, col.type === "currency" ? 0 : 2);
      return col.unit ? `${formatted} ${col.unit}` : formatted;
    }
  }
  const str = String(value);
  return col.unit ? `${str} ${col.unit}` : str;
}

export function statusToneOf(raw: string): "ok" | "warn" | "err" | "" {
  const low = raw.trim().toLowerCase();
  if (!low) return "";
  if (statusTones.ok.some((w) => low.includes(w))) return "ok";
  if (statusTones.err.some((w) => low.includes(w))) return "err";
  if (statusTones.warn.some((w) => low.includes(w))) return "warn";
  return "";
}

export function selectViewRows(table: DocumentTable, view: DocumentView): DocumentRow[] {
  let rows = [...table.rows];
  if (view.sort_by) {
    const key = view.sort_by;
    const dir = view.sort_dir === "desc" ? -1 : 1;
    rows.sort((a, b) => {
      const av = a.values[key];
      const bv = b.values[key];
      const an = asNumeric(av);
      const bn = asNumeric(bv);
      if (an !== null && bn !== null) return (an - bn) * dir;
      return String(av ?? "").localeCompare(String(bv ?? "")) * dir;
    });
  }
  if (view.limit && view.limit > 0) {
    rows = rows.slice(0, view.limit);
  }
  return rows;
}

function resolveColumns(table: DocumentTable, keys?: readonly string[]): DocumentColumn[] {
  if (!keys || keys.length === 0) return table.columns;
  const byKey = new Map(table.columns.map((c) => [c.key, c]));
  const picked = keys.map((k) => byKey.get(k)).filter((c): c is DocumentColumn => c !== undefined);
  return picked.length > 0 ? picked : table.columns;
}

export interface DocumentViewBlockProps {
  view: DocumentView;
  table: DocumentTable;
  onAppendRow?: (tableId: string, input: DocumentRowInput) => Promise<void> | void;
  onDeleteRow?: (tableId: string, rowId: string) => Promise<void> | void;
  compact?: boolean;
}

export function DocumentViewBlock({ view, table, onAppendRow, onDeleteRow, compact = false }: DocumentViewBlockProps) {
  const t = useT();
  const rows = useMemo(() => selectViewRows(table, view), [table, view]);
  return (
    <section className={`dash-view-block ${compact ? "compact" : ""}`.trim()} aria-label={view.title}>
      <header className="dash-view-head">
        <div className="dash-view-head-main">
          <h3 className="dash-view-title">{view.title}</h3>
          <span className="agt-badge">{t(`agt.doc.kind.${view.kind}`)}</span>
        </div>
        <span className="agt-meta">{t("agt.doc.rowsCount", { n: rows.length })}</span>
      </header>
      <div className="dash-view-body">
        {view.kind === "kpi" && <KpiView table={table} view={view} rows={rows} />}
        {view.kind === "bar" && <BarChartView table={table} view={view} rows={rows} />}
        {view.kind === "line" && <LineChartView table={table} view={view} rows={rows} />}
        {view.kind === "table" && (
          <TableView
            table={table}
            view={view}
            rows={rows}
            {...(onAppendRow ? { onAppendRow } : {})}
            {...(onDeleteRow ? { onDeleteRow } : {})}
          />
        )}
        {view.kind === "cards" && <CardsView table={table} view={view} rows={rows} />}
      </div>
    </section>
  );
}

function KpiView({ table, view, rows }: { table: DocumentTable; view: DocumentView; rows: readonly DocumentRow[] }) {
  const t = useT();
  const metricCols = useMemo(() => {
    const requested = resolveColumns(table, view.columns);
    const numeric = requested.filter((c) => c.type === "currency" || c.type === "number");
    return numeric.length > 0 ? numeric : requested.slice(0, 4);
  }, [table, view.columns]);

  if (rows.length === 0 || metricCols.length === 0) {
    return <p className="sub">{t("agt.doc.noData")}</p>;
  }

  const latest = rows[rows.length - 1];
  const prev = rows.length >= 2 ? rows[rows.length - 2] : undefined;
  if (!latest) return <p className="sub">{t("agt.doc.noData")}</p>;

  return (
    <div className="dash-kpi-grid">
      {metricCols.map((col) => {
        const curVal = latest.values[col.key];
        const prevVal = prev?.values[col.key];
        const curNum = asNumeric(curVal);
        const prevNum = asNumeric(prevVal);
        let deltaPct: number | null = null;
        if (curNum !== null && prevNum !== null && prevNum !== 0) {
          deltaPct = ((curNum - prevNum) / Math.abs(prevNum)) * 100;
        }
        const formatted = formatCellValue(curVal, col, t("agt.common.yes"), t("agt.common.no"), t("agt.common.none"));
        const prevFormatted =
          prev !== undefined
            ? formatCellValue(prevVal, col, t("agt.common.yes"), t("agt.common.no"), t("agt.common.none"))
            : null;
        const trendUp = deltaPct !== null && deltaPct >= 0;
        return (
          <div key={col.key} className="dash-kpi-card">
            <span className="agt-meta">{col.label}</span>
            <strong className="dash-kpi-val">{formatted}</strong>
            <div className="dash-kpi-foot">
              {deltaPct !== null ? (
                <span className={`agt-badge ${trendUp ? "ok" : "err"}`}>
                  {`${trendUp ? "↑" : "↓"} ${trendUp ? "+" : ""}${formatNumber(deltaPct, 1)}%`}
                </span>
              ) : (
                <span className="agt-meta">{t("agt.doc.kpiNoPrev")}</span>
              )}
              {prevFormatted !== null && (
                <span className="agt-meta">{t("agt.doc.kpiPrev", { prev: prevFormatted })}</span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function resolveChartAxes(table: DocumentTable, view: DocumentView) {
  const xCol =
    table.columns.find((c) => c.key === view.x_column) ??
    table.columns.find((c) => c.type === "text" || c.type === "date") ??
    table.columns[0];
  const yCols =
    view.y_columns && view.y_columns.length > 0
      ? resolveColumns(table, view.y_columns)
      : table.columns.filter((c) => c.type === "currency" || c.type === "number").slice(0, 3);
  return { xCol, yCols };
}

export interface NiceScale {
  low: number;
  high: number;
  ticks: number[];
}

function niceStep(roughStep: number): number {
  if (!Number.isFinite(roughStep) || roughStep <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(roughStep));
  const norm = roughStep / pow;
  if (norm <= 1) return pow;
  if (norm <= 2) return 2 * pow;
  if (norm <= 2.5) return 2.5 * pow;
  if (norm <= 5) return 5 * pow;
  return 10 * pow;
}

export function buildNiceScale(minVal: number, maxVal: number, targetSteps = 5): NiceScale {
  const baseLow = Math.min(0, minVal);
  const baseHigh = Math.max(0, maxVal);
  const rawRange = baseHigh - baseLow;
  if (rawRange <= 0) {
    return { low: 0, high: 1, ticks: [0, 0.5, 1] };
  }
  const step = niceStep(rawRange / Math.max(2, targetSteps));
  const low = baseLow < 0 ? Math.floor((baseLow - step * 0.05) / step) * step : 0;
  const high = baseHigh > 0 ? Math.ceil((baseHigh + step * 0.05) / step) * step : 0;
  const ticks: number[] = [];
  const count = Math.max(1, Math.round((high - low) / step));
  for (let i = 0; i <= count; i += 1) {
    const val = low + i * step;
    ticks.push(Math.abs(val) < step * 1e-6 ? 0 : Number(val.toPrecision(10)));
  }
  return { low, high, ticks };
}

interface XAxisLayout {
  rotate: boolean;
  maxChars: number;
  labelStep: number;
  padBottom: number;
  height: number;
}

function computeXAxisLayout(labels: readonly string[], plotW: number, basePlotH: number, padTop: number): XAxisLayout {
  const count = Math.max(1, labels.length);
  const slotW = plotW / count;
  const longest = labels.reduce((m, s) => Math.max(m, s.length), 0);
  const estHorizontalW = Math.min(longest, 14) * 6.6;
  const rotate = count > 1 && estHorizontalW > slotW - 6;
  const maxChars = rotate ? 18 : 14;
  const minSlot = rotate ? 24 : 44;
  const labelStep = slotW < minSlot ? Math.ceil(minSlot / Math.max(1, slotW)) : 1;
  const padBottom = rotate ? 74 : 32;
  return {
    rotate,
    maxChars,
    labelStep,
    padBottom,
    height: padTop + basePlotH + padBottom,
  };
}

function truncateLabel(raw: string, maxChars: number): string {
  return raw.length > maxChars ? `${raw.slice(0, Math.max(1, maxChars - 1))}…` : raw;
}

function BarChartView({
  table,
  view,
  rows,
}: {
  table: DocumentTable;
  view: DocumentView;
  rows: readonly DocumentRow[];
}) {
  const t = useT();
  const { xCol, yCols } = useMemo(() => resolveChartAxes(table, view), [table, view]);
  if (rows.length === 0 || !xCol || yCols.length === 0) {
    return <p className="sub">{t("agt.doc.noData")}</p>;
  }

  let minVal = 0;
  let maxVal = 0;
  for (const row of rows) {
    for (const col of yCols) {
      const n = asNumeric(row.values[col.key]) ?? 0;
      if (n < minVal) minVal = n;
      if (n > maxVal) maxVal = n;
    }
  }
  const { low, high, ticks } = buildNiceScale(minVal, maxVal, 5);
  const span = high - low || 1;

  const width = 760;
  const padStart = low < 0 ? 68 : 60;
  const padEnd = 18;
  const padTop = 16;
  const basePlotH = 196;
  const plotW = width - padStart - padEnd;
  const xLabels = rows.map((row, ri) => String(row.values[xCol.key] ?? ri + 1));
  const xLayout = computeXAxisLayout(xLabels, plotW, basePlotH, padTop);
  const { height, padBottom, rotate, maxChars, labelStep } = xLayout;
  const plotH = height - padTop - padBottom;
  const plotBottom = padTop + plotH;
  const yAt = (v: number) => plotBottom - ((v - low) / span) * plotH;
  const zeroY = yAt(0);

  const groupW = plotW / rows.length;
  const innerPad = Math.min(18, groupW * 0.16);
  const usableGroupW = Math.max(12, groupW - innerPad * 2);
  const barGap = rows.length > 10 ? 3 : 4;
  const barW = Math.max(6, (usableGroupW - barGap * (yCols.length - 1)) / yCols.length);
  const hasNegative = minVal < 0;

  return (
    <div className="dash-chart-wrap">
      <svg
        className="dash-chart-svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={view.title}
        preserveAspectRatio="xMidYMid meet"
      >
        {ticks.map((val) => {
          const y = yAt(val);
          const isZero = val === 0;
          return (
            <g key={val}>
              <line
                x1={padStart}
                x2={width - padEnd}
                y1={y}
                y2={y}
                stroke={isZero ? "var(--tx)" : "var(--ln)"}
                opacity={isZero ? 0.45 : 1}
                strokeWidth={isZero ? 1.4 : 1}
                strokeDasharray={isZero ? undefined : "3 3"}
                {...(isZero ? { "data-zero-line": "true" } : {})}
              />
              <text x={padStart - 8} y={y + 4} textAnchor="end" className="dash-svg-label">
                {formatCompactNumber(val)}
              </text>
            </g>
          );
        })}

        {!ticks.includes(0) && (
          <line
            x1={padStart}
            x2={width - padEnd}
            y1={zeroY}
            y2={zeroY}
            stroke="var(--tx)"
            opacity={0.45}
            strokeWidth={1.4}
            data-zero-line="true"
          />
        )}

        {rows.map((row, ri) => {
          const xLabel = xLabels[ri] ?? String(ri + 1);
          const groupX = padStart + ri * groupW + innerPad;
          const labelX = padStart + ri * groupW + groupW / 2;
          const showLabel = ri % labelStep === 0 || ri === rows.length - 1;
          const displayLabel = truncateLabel(xLabel, maxChars);
          return (
            <g key={row.id}>
              {yCols.map((col, si) => {
                const num = asNumeric(row.values[col.key]) ?? 0;
                if (num === 0) return null;
                const rawY = yAt(num);
                const y = num > 0 ? rawY : zeroY;
                const h = Math.max(2, num > 0 ? zeroY - rawY : rawY - zeroY);
                const x = groupX + si * (barW + barGap);
                const seriesColor = SERIES_COLORS[si % SERIES_COLORS.length];
                const color = num < 0 && yCols.length <= 2 ? "var(--one-danger, #dc2626)" : seriesColor;
                const formatted = formatCellValue(
                  row.values[col.key],
                  col,
                  t("agt.common.yes"),
                  t("agt.common.no"),
                  t("agt.common.none"),
                );
                return (
                  <rect
                    key={col.key}
                    x={x}
                    y={y}
                    width={barW}
                    height={h}
                    rx={3}
                    fill={color}
                    opacity={0.92}
                    data-negative={num < 0 ? "true" : undefined}
                  >
                    <title>{`${xLabel} · ${col.label}: ${formatted}`}</title>
                  </rect>
                );
              })}
              {showLabel &&
                (rotate ? (
                  <text
                    x={labelX}
                    y={plotBottom + 12}
                    textAnchor="end"
                    transform={`rotate(-35 ${labelX.toFixed(1)} ${(plotBottom + 12).toFixed(1)})`}
                    className="dash-svg-label"
                  >
                    <title>{xLabel}</title>
                    {displayLabel}
                  </text>
                ) : (
                  <text x={labelX} y={plotBottom + 18} textAnchor="middle" className="dash-svg-label">
                    <title>{xLabel}</title>
                    {displayLabel}
                  </text>
                ))}
            </g>
          );
        })}
      </svg>

      <div className="dash-legend">
        {yCols.map((col, si) => (
          <span key={col.key} className="dash-legend-item">
            <span className="dash-legend-dot" style={{ background: SERIES_COLORS[si % SERIES_COLORS.length] }} />
            <span>{col.unit ? `${col.label} (${col.unit})` : col.label}</span>
          </span>
        ))}
        {hasNegative && yCols.length <= 2 && (
          <span className="dash-legend-item">
            <span className="dash-legend-dot" style={{ background: "var(--one-danger, #dc2626)" }} />
            <span>&lt; 0</span>
          </span>
        )}
      </div>
    </div>
  );
}

function LineChartView({
  table,
  view,
  rows,
}: {
  table: DocumentTable;
  view: DocumentView;
  rows: readonly DocumentRow[];
}) {
  const t = useT();
  const { xCol, yCols } = useMemo(() => resolveChartAxes(table, view), [table, view]);
  if (rows.length === 0 || !xCol || yCols.length === 0) {
    return <p className="sub">{t("agt.doc.noData")}</p>;
  }

  let minVal = Number.POSITIVE_INFINITY;
  let maxVal = Number.NEGATIVE_INFINITY;
  for (const row of rows) {
    for (const col of yCols) {
      const n = asNumeric(row.values[col.key]);
      if (n !== null) {
        if (n < minVal) minVal = n;
        if (n > maxVal) maxVal = n;
      }
    }
  }
  if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) {
    minVal = 0;
    maxVal = 1;
  }
  const { low, high, ticks } = buildNiceScale(minVal, maxVal, 5);
  const span = high - low || 1;

  const width = 760;
  const padStart = low < 0 ? 68 : 60;
  const padEnd = 20;
  const padTop = 16;
  const basePlotH = 190;
  const plotW = width - padStart - padEnd;
  const xLabels = rows.map((row, ri) => String(row.values[xCol.key] ?? ri + 1));
  const xLayout = computeXAxisLayout(xLabels, plotW, basePlotH, padTop);
  const { height, padBottom, rotate, maxChars, labelStep } = xLayout;
  const plotH = height - padTop - padBottom;
  const plotBottom = padTop + plotH;
  const xAt = (idx: number) =>
    rows.length === 1 ? padStart + plotW / 2 : padStart + (idx / (rows.length - 1)) * plotW;
  const yAt = (v: number) => plotBottom - ((v - low) / span) * plotH;
  const zeroY = yAt(0);

  return (
    <div className="dash-chart-wrap">
      <svg
        className="dash-chart-svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={view.title}
        preserveAspectRatio="xMidYMid meet"
      >
        {ticks.map((val) => {
          const y = yAt(val);
          const isZero = val === 0;
          return (
            <g key={val}>
              <line
                x1={padStart}
                x2={width - padEnd}
                y1={y}
                y2={y}
                stroke={isZero ? "var(--tx)" : "var(--ln)"}
                opacity={isZero ? 0.45 : 1}
                strokeWidth={isZero ? 1.4 : 1}
                strokeDasharray={isZero ? undefined : "3 3"}
                {...(isZero ? { "data-zero-line": "true" } : {})}
              />
              <text x={padStart - 8} y={y + 4} textAnchor="end" className="dash-svg-label">
                {formatCompactNumber(val)}
              </text>
            </g>
          );
        })}

        {low < 0 && high > 0 && !ticks.includes(0) && (
          <line
            x1={padStart}
            x2={width - padEnd}
            y1={zeroY}
            y2={zeroY}
            stroke="var(--tx)"
            opacity={0.45}
            strokeWidth={1.4}
            data-zero-line="true"
          />
        )}

        {yCols.map((col, si) => {
          const color = SERIES_COLORS[si % SERIES_COLORS.length];
          const pts = rows
            .map((row, ri) => {
              const n = asNumeric(row.values[col.key]);
              return n === null ? null : { x: xAt(ri), y: yAt(n), row, num: n };
            })
            .filter((p): p is { x: number; y: number; row: DocumentRow; num: number } => p !== null);
          const d = pts.map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
          return (
            <g key={col.key}>
              {pts.length >= 2 && (
                <path d={d} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
              )}
              {pts.map((p) => {
                const xLabel = String(p.row.values[xCol.key] ?? "");
                const formatted = formatCellValue(
                  p.row.values[col.key],
                  col,
                  t("agt.common.yes"),
                  t("agt.common.no"),
                  t("agt.common.none"),
                );
                return (
                  <circle key={p.row.id} cx={p.x} cy={p.y} r={4.5} fill={color} stroke="var(--p)" strokeWidth={1.5}>
                    <title>{`${xLabel} · ${col.label}: ${formatted}`}</title>
                  </circle>
                );
              })}
            </g>
          );
        })}

        {rows.map((row, ri) => {
          const showLabel = ri % labelStep === 0 || ri === rows.length - 1;
          if (!showLabel) return null;
          const xLabel = xLabels[ri] ?? String(ri + 1);
          const lx = xAt(ri);
          const displayLabel = truncateLabel(xLabel, maxChars);
          return rotate ? (
            <text
              key={row.id}
              x={lx}
              y={plotBottom + 12}
              textAnchor="end"
              transform={`rotate(-35 ${lx.toFixed(1)} ${(plotBottom + 12).toFixed(1)})`}
              className="dash-svg-label"
            >
              <title>{xLabel}</title>
              {displayLabel}
            </text>
          ) : (
            <text key={row.id} x={lx} y={plotBottom + 18} textAnchor="middle" className="dash-svg-label">
              <title>{xLabel}</title>
              {displayLabel}
            </text>
          );
        })}
      </svg>

      <div className="dash-legend">
        {yCols.map((col, si) => (
          <span key={col.key} className="dash-legend-item">
            <span className="dash-legend-dot" style={{ background: SERIES_COLORS[si % SERIES_COLORS.length] }} />
            <span>{col.unit ? `${col.label} (${col.unit})` : col.label}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function TableView({
  table,
  view,
  rows,
  onAppendRow,
  onDeleteRow,
}: {
  table: DocumentTable;
  view: DocumentView;
  rows: readonly DocumentRow[];
  onAppendRow?: (tableId: string, input: DocumentRowInput) => Promise<void> | void;
  onDeleteRow?: (tableId: string, rowId: string) => Promise<void> | void;
}) {
  const t = useT();
  const cols = useMemo(() => resolveColumns(table, view.columns), [table, view.columns]);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<Record<string, string | boolean>>({});
  const [busy, setBusy] = useState(false);

  const handleAdd = async () => {
    if (!onAppendRow) return;
    const values: Record<string, DocumentCellValue> = {};
    for (const col of table.columns) {
      const raw = draft[col.key];
      if (col.type === "boolean") {
        values[col.key] = Boolean(raw);
      } else if (col.type === "number" || col.type === "currency") {
        const str = typeof raw === "string" ? raw.trim() : "";
        const n = Number(str.replace(/\s+/g, "").replace(",", "."));
        values[col.key] = str !== "" && Number.isFinite(n) ? n : 0;
      } else {
        values[col.key] = typeof raw === "string" ? raw.trim() : "";
      }
    }
    setBusy(true);
    try {
      await onAppendRow(table.id, { values, source: "operator" });
      setDraft({});
      setAdding(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="dash-table-section">
      {rows.length === 0 ? (
        <p className="sub">{t("agt.doc.noData")}</p>
      ) : (
        <div className="agt-table-wrap">
          <table className="agt-table">
            <thead>
              <tr>
                {cols.map((col) => (
                  <th key={col.key} className={col.type === "number" || col.type === "currency" ? "num" : undefined}>
                    {col.unit ? `${col.label} (${col.unit})` : col.label}
                  </th>
                ))}
                {onDeleteRow && <th className="num">{t("agt.ai.colActions")}</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  {cols.map((col) => {
                    const val = row.values[col.key];
                    const text = formatCellValue(
                      val,
                      col,
                      t("agt.common.yes"),
                      t("agt.common.no"),
                      t("agt.common.none"),
                    );
                    if (col.type === "status" && text !== t("agt.common.none")) {
                      const tone = statusToneOf(text);
                      return (
                        <td key={col.key}>
                          <span className={`agt-badge ${tone}`.trim()}>{text}</span>
                        </td>
                      );
                    }
                    if (col.type === "boolean") {
                      return (
                        <td key={col.key}>
                          <span className={`agt-badge ${val ? "ok" : ""}`.trim()}>{text}</span>
                        </td>
                      );
                    }
                    return (
                      <td
                        key={col.key}
                        className={col.type === "number" || col.type === "currency" ? "num" : undefined}
                      >
                        {text}
                      </td>
                    );
                  })}
                  {onDeleteRow && (
                    <td className="num">
                      <Button
                        small
                        className="btn-icon"
                        aria-label={t("agt.doc.deleteRow")}
                        title={t("agt.doc.deleteRow")}
                        onClick={() => void onDeleteRow(table.id, row.id)}
                      >
                        <Icon name="trash" size={14} />
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {onAppendRow && (
        <div className="dash-quick-add">
          {!adding ? (
            <Button small onClick={() => setAdding(true)}>
              <Icon name="plus" size={14} /> {t("agt.doc.addRow")}
            </Button>
          ) : (
            <div className="dash-add-form">
              <div className="dash-add-grid">
                {table.columns.map((col) => (
                  <div key={col.key} className="agt-field">
                    <label>{col.unit ? `${col.label} (${col.unit})` : col.label}</label>
                    {col.type === "boolean" ? (
                      <label className="agt-check">
                        <input
                          type="checkbox"
                          checked={Boolean(draft[col.key])}
                          onChange={(e) => setDraft((prev) => ({ ...prev, [col.key]: e.target.checked }))}
                        />
                        <span>{t("agt.common.yes")}</span>
                      </label>
                    ) : (
                      <input
                        type={
                          col.type === "date"
                            ? "date"
                            : col.type === "number" || col.type === "currency"
                              ? "number"
                              : "text"
                        }
                        value={typeof draft[col.key] === "string" ? String(draft[col.key]) : ""}
                        onChange={(e) => setDraft((prev) => ({ ...prev, [col.key]: e.target.value }))}
                      />
                    )}
                  </div>
                ))}
              </div>
              <div className="agt-row">
                <Button small primary busy={busy} onClick={() => void handleAdd()}>
                  {t("agt.doc.saveRow")}
                </Button>
                <Button
                  small
                  onClick={() => {
                    setAdding(false);
                    setDraft({});
                  }}
                >
                  {t("agt.doc.cancel")}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function CardsView({ table, view, rows }: { table: DocumentTable; view: DocumentView; rows: readonly DocumentRow[] }) {
  const t = useT();
  const cols = useMemo(() => resolveColumns(table, view.columns), [table, view.columns]);
  if (rows.length === 0 || cols.length === 0) {
    return <p className="sub">{t("agt.doc.noData")}</p>;
  }

  const titleCol = cols.find((c) => c.type === "text") ?? cols[0];
  const statusCol = cols.find((c) => c.type === "status");
  const restCols = cols.filter((c) => c.key !== titleCol?.key && c.key !== statusCol?.key);

  return (
    <div className="dash-cards-grid">
      {rows.map((row) => {
        const titleText = titleCol
          ? formatCellValue(
              row.values[titleCol.key],
              titleCol,
              t("agt.common.yes"),
              t("agt.common.no"),
              t("agt.common.none"),
            )
          : row.id;
        const statusText = statusCol
          ? formatCellValue(
              row.values[statusCol.key],
              statusCol,
              t("agt.common.yes"),
              t("agt.common.no"),
              t("agt.common.none"),
            )
          : "";
        return (
          <article key={row.id} className="dash-gallery-card">
            <div className="dash-gallery-head">
              <strong className="dash-gallery-title">{titleText}</strong>
              {statusCol && statusText !== t("agt.common.none") && (
                <span className={`agt-badge ${statusToneOf(statusText)}`.trim()}>{statusText}</span>
              )}
            </div>
            <dl className="dash-gallery-props">
              {restCols.map((col) => (
                <div key={col.key} className="dash-gallery-prop">
                  <dt>{col.label}</dt>
                  <dd>
                    {formatCellValue(
                      row.values[col.key],
                      col,
                      t("agt.common.yes"),
                      t("agt.common.no"),
                      t("agt.common.none"),
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </article>
        );
      })}
    </div>
  );
}
