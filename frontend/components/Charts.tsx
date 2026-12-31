"use client";

import {
  Bar,
  BarChart,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import Figure from "@/components/Figure";

// Colors are CSS variables from globals.css, so charts follow dark mode.
const TICK = { fill: "var(--muted)", fontSize: 12 };
const TOOLTIP = {
  cursor: { fill: "var(--track)", opacity: 0.5 },
  contentStyle: {
    background: "var(--surface)",
    border: "1px solid var(--line)",
    borderRadius: 8,
  },
  labelStyle: { color: "var(--foreground)" },
  itemStyle: { color: "var(--foreground)" },
};

// This week's total, and a bar for every week with this one standing out.
export function WeeklyChart({
  title,
  data,
  name,
  format,
  choice,
  children,
}: {
  title: string;
  // Oldest first, ending with this week.
  data: { week: string; value: number }[];
  name: string;
  format: (value: number) => string;
  // Beside the title, to pick what's shown.
  choice?: React.ReactNode;
  // More numbers beside the total.
  children?: React.ReactNode;
}) {
  return (
    <section className="card card-wide min-w-0 space-y-4 p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        {choice}
      </div>
      <dl className="flex items-end gap-7">
        <Figure large label="This week" value={format(data.at(-1)?.value ?? 0)} />
        {children}
      </dl>
      <div className="h-32">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ left: 0, right: 0, top: 0, bottom: 0 }}>
            <XAxis
              dataKey="week"
              height={20}
              tick={TICK}
              tickLine={false}
              axisLine={false}
              interval="preserveStartEnd"
            />
            <Tooltip
              {...TOOLTIP}
              labelFormatter={(week) => `Week of ${week}`}
              formatter={(value) => [format(Number(value)), name]}
            />
            <Bar dataKey="value" maxBarSize={36} radius={3}>
              {data.map((entry, index) => (
                <Cell
                  key={entry.week}
                  fill="var(--primary)"
                  fillOpacity={index === data.length - 1 ? 1 : 0.4}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

export function TypeChart({
  data,
}: {
  data: { name: string; count: number }[];
}) {
  return (
    <div style={{ height: data.length * 26 + 10 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ right: 40 }}>
          <XAxis type="number" hide />
          <YAxis
            type="category"
            dataKey="name"
            width={76}
            tick={TICK}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip {...TOOLTIP} formatter={(value) => [value, "Workouts"]} />
          <Bar
            dataKey="count"
            fill="var(--primary)"
            maxBarSize={14}
            radius={[0, 4, 4, 0]}
          >
            <LabelList dataKey="count" position="right" fill="var(--foreground)" />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
