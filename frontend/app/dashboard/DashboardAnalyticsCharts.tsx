"use client";

import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatCurrency } from "../../src/lib/money";

const chartColors = ["#4f7fd4", "#55a783", "#e2ad50", "#8d79c9", "#d8786f", "#5e9da5"];
type ValueFormat = "number" | "currency";
type TrendRow = { label: string; date?: string; [key: string]: string | number | undefined };
type DistributionRow = { name: string; value: number };

function formatValue(value: number, format: ValueFormat) {
  return format === "currency" ? formatCurrency(value) : new Intl.NumberFormat("en-GH", { maximumFractionDigits: 0 }).format(value);
}

function formatAxisValue(value: number, format: ValueFormat) {
  if (format === "currency") return `GH₵${new Intl.NumberFormat("en-GH", { notation: "compact", maximumFractionDigits: 1 }).format(value)}`;
  return new Intl.NumberFormat("en-GH", { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

function TrendTooltip({ active, payload, label, rangeLabel, seriesNames, valueFormat }: {
  active?: boolean;
  payload?: { name?: string; value?: number; color?: string; payload?: TrendRow }[];
  label?: string;
  rangeLabel?: string;
  seriesNames?: Record<string, string>;
  valueFormat: ValueFormat;
}) {
  if (!active || !payload?.length) return null;
  const bucketLabel = payload[0].payload?.label ?? label ?? "";
  return <div className="dashboard-chart-tooltip">
    <span className="dashboard-chart-tooltip-period">{bucketLabel}</span>
    {rangeLabel && <span className="dashboard-chart-tooltip-range">Reporting period · {rangeLabel}</span>}
    {payload.map((entry, index) => <div className="dashboard-chart-tooltip-row" key={`${entry.name ?? "series"}-${index}`}><i style={{ background: entry.color ?? chartColors[index % chartColors.length] }} /><span>{seriesNames?.[entry.name ?? ""] ?? entry.name}</span><strong>{formatValue(Number(entry.value ?? 0), valueFormat)}</strong></div>)}
  </div>;
}

function DistributionTooltip({ active, payload, valueFormat, total }: {
  active?: boolean;
  payload?: { name?: string; value?: number; payload?: DistributionRow; color?: string }[];
  valueFormat: ValueFormat;
  total: number;
}) {
  if (!active || !payload?.length) return null;
  const entry = payload[0];
  const value = Number(entry.value ?? 0);
  const name = entry.payload?.name ?? entry.name ?? "";
  const percent = total ? Math.round(value / total * 100) : 0;
  return <div className="dashboard-chart-tooltip">
    <div className="dashboard-chart-tooltip-row"><i style={{ background: entry.color ?? chartColors[0] }} /><span>{name}</span></div>
    <strong className="dashboard-chart-tooltip-total">{formatValue(value, valueFormat)}</strong>
    <span className="dashboard-chart-tooltip-range">{percent}% of total</span>
  </div>;
}

export function DashboardAnalyticsCharts({ trendTitle, trendDescription, trendData, distributionTitle, distributionDescription, distributionData, trendValueFormat = "number", distributionValueFormat = "number", rangeLabel, seriesNames }: {
  trendTitle: string;
  trendDescription: string;
  trendData: TrendRow[];
  distributionTitle: string;
  distributionDescription: string;
  distributionData: DistributionRow[];
  trendValueFormat?: ValueFormat;
  distributionValueFormat?: ValueFormat;
  rangeLabel?: string;
  seriesNames?: Record<string, string>;
}) {
  const trendKeys = trendData.length ? Object.keys(trendData[0]).filter((key) => key !== "label" && key !== "date") : [];
  const hasTrendValues = trendData.some((row) => trendKeys.some((key) => Number(row[key] ?? 0) > 0));
  const visibleDistribution = distributionData.filter((entry) => entry.value > 0);
  const distributionTotal = visibleDistribution.reduce((sum, entry) => sum + entry.value, 0);
  const gradientId = `dashboard-area-${trendTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

  return <section className="dashboard-analytics-grid" aria-label="Dashboard analytics">
    <article className="surface dashboard-analytics-card">
      <header><div><h2>{trendTitle}</h2><p>{trendDescription}</p></div></header>
      {trendData.length && trendKeys.length && hasTrendValues ? <div className="dashboard-analytics-chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={trendData} margin={{ top: 12, right: 18, bottom: 4, left: 8 }}>
        <defs><linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#4f7fd4" stopOpacity={0.26} /><stop offset="95%" stopColor="#4f7fd4" stopOpacity={0.015} /></linearGradient></defs>
        <CartesianGrid stroke="#e9edf3" strokeDasharray="3 5" vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "#79879b", fontSize: 12 }} tickMargin={10} minTickGap={20} />
        <YAxis allowDecimals={trendValueFormat === "currency"} tickLine={false} axisLine={false} tick={{ fill: "#8793a5", fontSize: 11 }} tickFormatter={(value: number) => formatAxisValue(value, trendValueFormat)} width={trendValueFormat === "currency" ? 76 : 48} />
        <Tooltip content={<TrendTooltip rangeLabel={rangeLabel} seriesNames={seriesNames} valueFormat={trendValueFormat} />} cursor={{ stroke: "#a8b5c8", strokeDasharray: "4 4" }} />
        {trendKeys.map((key) => <Area key={key} type="monotone" dataKey={key} name={seriesNames?.[key] ?? key} stroke="#3d70c4" strokeWidth={2.8} fill={`url(#${gradientId})`} activeDot={{ r: 5, fill: "#fff", stroke: "#315ecb", strokeWidth: 2.5 }} dot={{ r: 2.7, fill: "#fff", stroke: "#3d70c4", strokeWidth: 2 }} connectNulls />)}
      </AreaChart></ResponsiveContainer></div> : <div className="dashboard-analytics-empty">No activity data is available for this chart.</div>}
    </article>
    <article className="surface dashboard-analytics-card dashboard-distribution-card">
      <header><div><h2>{distributionTitle}</h2><p>{distributionDescription}</p></div></header>
      {visibleDistribution.length ? <>
        <div className="dashboard-analytics-chart dashboard-pie-chart"><ResponsiveContainer width="100%" height="100%"><PieChart><Tooltip content={<DistributionTooltip valueFormat={distributionValueFormat} total={distributionTotal} />} /><Pie data={visibleDistribution} dataKey="value" nameKey="name" innerRadius="59%" outerRadius="82%" paddingAngle={3} cornerRadius={4} stroke="#fff" strokeWidth={3}>{visibleDistribution.map((entry, index) => <Cell key={entry.name} fill={chartColors[index % chartColors.length]} />)}</Pie></PieChart></ResponsiveContainer></div>
        <div className="dashboard-pie-legend" aria-label={`${distributionTitle} legend`}>{visibleDistribution.map((entry, index) => <div key={entry.name}><span className="dashboard-pie-legend-dot" style={{ backgroundColor: chartColors[index % chartColors.length] }} /><span className="dashboard-pie-legend-name">{entry.name}</span><strong>{formatValue(entry.value, distributionValueFormat)}</strong><small>{Math.round(entry.value / distributionTotal * 100)}%</small></div>)}</div>
      </> : <div className="dashboard-analytics-empty">No distribution data is available for this chart.</div>}
    </article>
  </section>;
}
