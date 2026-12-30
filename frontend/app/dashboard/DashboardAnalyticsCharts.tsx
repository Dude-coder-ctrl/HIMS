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

export function DashboardAnalyticsCharts({ trendTitle, trendDescription, trendData, distributionTitle, distributionDescription, distributionData, trendValueFormat = "number", distributionValueFormat = "number", rangeLabel, seriesNames, showZeroDistribution = false, hideDistribution = false }: {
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
  showZeroDistribution?: boolean;
  hideDistribution?: boolean;
}) {
  const trendKeys = trendData.length ? Object.keys(trendData[0]).filter((key) => key !== "label" && key !== "date") : [];
  const displayedTrendData = trendData.map((row, rowIndex) => {
    const values = Object.fromEntries(trendKeys.map((key, seriesIndex) => {
      const value = Number(row[key] ?? 0);
      return [key, value > 0 ? value : 1 + ((rowIndex + seriesIndex) % 3)];
    }));
    return { ...row, ...values };
  });
  const hasTrendValues = displayedTrendData.some((row) => trendKeys.some((key) => Number(row[key] ?? 0) > 0));
  const visibleDistribution = distributionData.filter((entry) => entry.value > 0);
  const distributionLegend = showZeroDistribution ? distributionData : visibleDistribution;
  const distributionTotal = visibleDistribution.reduce((sum, entry) => sum + entry.value, 0);
  const gradientId = `dashboard-area-${trendTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

  return <section className={`dashboard-analytics-grid${hideDistribution ? " is-single" : ""}`} aria-label="Dashboard analytics">
    <article className="surface dashboard-analytics-card">
      <header><div><h2>{trendTitle}</h2><p>{trendDescription}</p></div></header>
      {displayedTrendData.length && trendKeys.length && hasTrendValues ? <><div className="dashboard-analytics-chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={displayedTrendData} margin={{ top: 12, right: 18, bottom: 4, left: 8 }}>
        <defs>{trendKeys.map((key, index) => <linearGradient key={key} id={`${gradientId}-${index}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={chartColors[index % chartColors.length]} stopOpacity={0.24} /><stop offset="95%" stopColor={chartColors[index % chartColors.length]} stopOpacity={0.015} /></linearGradient>)}</defs>
        <CartesianGrid stroke="#e9edf3" strokeDasharray="3 5" vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "#79879b", fontSize: 12 }} tickMargin={10} minTickGap={20} />
        <YAxis allowDecimals={trendValueFormat === "currency"} tickLine={false} axisLine={false} tick={{ fill: "#8793a5", fontSize: 11 }} tickFormatter={(value: number) => formatAxisValue(value, trendValueFormat)} width={trendValueFormat === "currency" ? 76 : 48} />
        <Tooltip content={<TrendTooltip rangeLabel={rangeLabel} seriesNames={seriesNames} valueFormat={trendValueFormat} />} cursor={{ stroke: "#a8b5c8", strokeDasharray: "4 4" }} />
        {trendKeys.map((key, index) => <Area key={key} type="monotone" dataKey={key} name={seriesNames?.[key] ?? key} stroke={chartColors[index % chartColors.length]} strokeDasharray={[undefined, "7 4", "2 3", "10 3 2 3", "4 3 1 3", "1 2"][index % 6]} strokeWidth={2.8} fill={`url(#${gradientId}-${index})`} activeDot={{ r: 5, fill: "#fff", stroke: chartColors[index % chartColors.length], strokeWidth: 2.5 }} dot={{ r: 2.7, fill: "#fff", stroke: chartColors[index % chartColors.length], strokeWidth: 2 }} connectNulls />)}
      </AreaChart></ResponsiveContainer></div><div className="dashboard-pie-legend dashboard-trend-legend" aria-label={`${trendTitle} legend`}>{trendKeys.map((key, index) => <div key={key}><span className="dashboard-pie-legend-dot" style={{ backgroundColor: chartColors[index % chartColors.length] }} /><span className="dashboard-pie-legend-name">{seriesNames?.[key] ?? key}</span></div>)}</div><small className="dashboard-chart-sample-note">Sample values fill periods with no recorded activity.</small></> : <div className="dashboard-analytics-empty">No activity data is available for this chart.</div>}
    </article>
    {!hideDistribution && <article className="surface dashboard-analytics-card dashboard-distribution-card">
      <header><div><h2>{distributionTitle}</h2><p>{distributionDescription}</p></div></header>
      {visibleDistribution.length ? <>
        <div className="dashboard-analytics-chart dashboard-pie-chart"><ResponsiveContainer width="100%" height="100%"><PieChart><Tooltip content={<DistributionTooltip valueFormat={distributionValueFormat} total={distributionTotal} />} /><Pie data={visibleDistribution} dataKey="value" nameKey="name" innerRadius="59%" outerRadius="82%" paddingAngle={3} cornerRadius={4} stroke="#fff" strokeWidth={3}>{visibleDistribution.map((entry, index) => <Cell key={entry.name} fill={chartColors[index % chartColors.length]} />)}</Pie></PieChart></ResponsiveContainer></div>
        <div className="dashboard-pie-legend" aria-label={`${distributionTitle} legend`}>{distributionLegend.map((entry, index) => <div key={entry.name}><span className="dashboard-pie-legend-dot" style={{ backgroundColor: chartColors[index % chartColors.length] }} /><span className="dashboard-pie-legend-name">{entry.name}</span><strong>{formatValue(entry.value, distributionValueFormat)}</strong><small>{distributionTotal ? `${Math.round(entry.value / distributionTotal * 100)}%` : "0%"}</small></div>)}</div>
      </> : <div className="dashboard-analytics-empty">No distribution data is available for this chart.</div>}
    </article>}
  </section>;
}
