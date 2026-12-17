"use client";

import { Cell, Legend, Line, LineChart, Pie, PieChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const chartColors = ["#4f7fd4", "#55a783", "#e2ad50", "#8d79c9", "#d8786f", "#5e9da5"];

export function DashboardAnalyticsCharts({ trendTitle, trendDescription, trendData, distributionTitle, distributionDescription, distributionData }: {
  trendTitle: string;
  trendDescription: string;
  trendData: { label: string; [key: string]: string | number }[];
  distributionTitle: string;
  distributionDescription: string;
  distributionData: { name: string; value: number }[];
}) {
  const trendKeys = trendData.length ? Object.keys(trendData[0]).filter((key) => key !== "label") : [];
  return <section className="dashboard-analytics-grid" aria-label="Dashboard analytics">
    <article className="surface dashboard-analytics-card">
      <header><div><h2>{trendTitle}</h2><p>{trendDescription}</p></div></header>
      {trendData.length ? <div className="dashboard-analytics-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={trendData} margin={{ top: 10, right: 16, bottom: 3, left: -12 }}><CartesianGrid stroke="#e9edf3" vertical={false} /><XAxis dataKey="label" tickLine={false} axisLine={false} /><YAxis allowDecimals={false} tickLine={false} axisLine={false} width={34} /><Tooltip /><Legend />{trendKeys.map((key, index) => <Line key={key} type="monotone" dataKey={key} name={key} stroke={chartColors[index % chartColors.length]} strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 5 }} />)}</LineChart></ResponsiveContainer></div> : <div className="dashboard-analytics-empty">No activity data is available for this chart.</div>}
    </article>
    <article className="surface dashboard-analytics-card">
      <header><div><h2>{distributionTitle}</h2><p>{distributionDescription}</p></div></header>
      {distributionData.some((entry) => entry.value > 0) ? <div className="dashboard-analytics-chart"><ResponsiveContainer width="100%" height="100%"><PieChart><Tooltip /><Legend verticalAlign="bottom" height={38} /><Pie data={distributionData.filter((entry) => entry.value > 0)} dataKey="value" nameKey="name" innerRadius="54%" outerRadius="78%" paddingAngle={3} stroke="#fff" strokeWidth={2}>{distributionData.filter((entry) => entry.value > 0).map((entry, index) => <Cell key={entry.name} fill={chartColors[index % chartColors.length]} />)}</Pie></PieChart></ResponsiveContainer></div> : <div className="dashboard-analytics-empty">No distribution data is available for this chart.</div>}
    </article>
  </section>;
}
