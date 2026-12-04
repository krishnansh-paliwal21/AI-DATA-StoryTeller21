import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import type { Dataset } from "@/lib/workspace/models";
import { numberValue } from "@/lib/workspace/data";
import { Empty } from "./Common";

export function ChartPreview({
  dataset,
  type,
  x,
  y,
  grid = true,
}: {
  dataset: Dataset;
  type: string;
  x: string;
  y: string;
  grid?: boolean;
}) {
  const scatter = type === "scatter";
  const values = dataset.rows.flatMap((row) => {
    const value = numberValue(row[y]);
    const xValue = scatter ? numberValue(row[x]) : String(row[x] ?? "Missing").trim() || "Missing";
    return value === null || xValue === null ? [] : [{ name: xValue, value }];
  });

  const grouped = new Map<string, number>();
  if (!scatter) {
    for (const r of values) {
      const key = String(r.name);
      grouped.set(key, (grouped.get(key) ?? 0) + r.value);
    }
  }

  let data = scatter
    ? values.slice(0, 500)
    : Array.from(grouped, ([name, value]) => ({
        name,
        value: Math.round(value * 100) / 100,
      }));

  // Sort chronological series for line/area charts when X parses as dates
  if ((type === "line" || type === "area") && data.length > 1) {
    const allDates = data.every((d) => !Number.isNaN(Date.parse(String(d.name))));
    if (allDates) {
      data = [...data].sort(
        (a, b) => Date.parse(String(a.name)) - Date.parse(String(b.name)),
      );
    }
  }

  // Keep pie and bar charts legible when high-cardinality categories are selected
  if (type === "pie" && data.length > 10) {
    const sorted = [...data].sort((a, b) => b.value - a.value);
    const top = sorted.slice(0, 9);
    const otherTotal = sorted.slice(9).reduce((s, d) => s + Math.max(0, d.value), 0);
    data = otherTotal > 0 ? [...top, { name: "Other", value: Math.round(otherTotal * 100) / 100 }] : top;
  } else if (type === "bar" && data.length > 25) {
    data = [...data].sort((a, b) => b.value - a.value).slice(0, 25);
  }

  if (!x || !y || !data.length) {
    return (
      <Empty
        title="Choose chart columns"
        description="Select a numeric measure for Y and a category, date, or numeric column for X."
      />
    );
  }

  const pieData = data.filter((d) => d.value > 0);

  const axes = (
    <>
      {grid && <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />}
      <XAxis
        dataKey="name"
        type={scatter ? "number" : "category"}
        tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
      />
      <YAxis
        {...(scatter ? { dataKey: "value" } : {})}
        tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
      />
      <Tooltip
        contentStyle={{
          background: "var(--background)",
          borderColor: "var(--border)",
          color: "var(--foreground)",
          borderRadius: "8px",
        }}
      />
    </>
  );

  return (
    <div className="h-80 w-full min-w-0" data-chart>
      <ResponsiveContainer width="100%" height="100%">
        {type === "pie" ? (
          pieData.length > 0 ? (
            <PieChart>
              <Pie
                data={pieData}
                dataKey="value"
                nameKey="name"
                outerRadius={110}
                label={({ name, percent }) => `${name} (${Math.round((percent ?? 0) * 100)}%)`}
              >
                {pieData.map((_, i) => (
                  <Cell key={i} fill={`var(--chart-${(i % 5) + 1})`} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{
                  background: "var(--background)",
                  borderColor: "var(--border)",
                  color: "var(--foreground)",
                  borderRadius: "8px",
                }}
              />
            </PieChart>
          ) : (
            <BarChart data={data}>
              {axes}
              <Bar dataKey="value" fill="var(--primary)" radius={[4, 4, 0, 0]} />
            </BarChart>
          )
        ) : type === "line" ? (
          <LineChart data={data}>
            {axes}
            <Line
              type="monotone"
              dataKey="value"
              stroke="var(--primary)"
              strokeWidth={3}
              dot={{ r: 3, fill: "var(--primary)" }}
            />
          </LineChart>
        ) : type === "area" ? (
          <AreaChart data={data}>
            {axes}
            <Area
              type="monotone"
              dataKey="value"
              stroke="var(--primary)"
              fill="var(--primary)"
              fillOpacity={0.2}
            />
          </AreaChart>
        ) : scatter ? (
          <ScatterChart>
            {axes}
            <Scatter data={data} fill="var(--primary)" />
          </ScatterChart>
        ) : (
          <BarChart data={data}>
            {axes}
            <Bar dataKey="value" fill="var(--primary)" radius={[4, 4, 0, 0]} />
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}
