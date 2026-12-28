"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { WeekTotal } from "@/lib/training";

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

// One bar per week, starting on Monday, with this week's total on top.
export function WeeklyChart({
  title,
  weeks,
  dataKey,
  name,
  color,
  format,
}: {
  title: string;
  weeks: WeekTotal[];
  dataKey: "load" | "distanceKm";
  name: string;
  // A CSS variable from globals.css.
  color: string;
  format: (value: number) => string;
}) {
  return (
    <section className="card card-wide min-w-0 space-y-3 p-4">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="font-bold">{title}</h2>
        <p className="text-sm text-muted">
          This week{" "}
          <span className="font-bold text-foreground tabular-nums">
            {format(weeks.at(-1)?.[dataKey] ?? 0)}
          </span>
        </p>
      </div>
      <div className="h-36">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={weeks} margin={{ left: 0, right: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis
              dataKey="week"
              height={20}
              tick={TICK}
              tickLine={false}
              stroke="var(--control)"
            />
            <YAxis width={36} tickCount={4} tick={TICK} tickLine={false} axisLine={false} />
            <Tooltip
              {...TOOLTIP}
              labelFormatter={(week) => `Week of ${week}`}
              formatter={(value) => [format(Number(value)), name]}
            />
            <Bar
              dataKey={dataKey}
              fill={color}
              maxBarSize={24}
              radius={[4, 4, 0, 0]}
            />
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
            fill="var(--chart)"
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
