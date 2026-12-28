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

export function WeeklyChart({
  weeks,
  dataKey,
  name,
  color,
  format,
}: {
  weeks: WeekTotal[];
  dataKey: "load" | "distanceKm";
  name: string;
  // A CSS variable from globals.css.
  color: string;
  format: (value: number) => string;
}) {
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={weeks} margin={{ left: 0, right: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis
            dataKey="week"
            tick={TICK}
            tickLine={false}
            stroke="var(--control)"
          />
          <YAxis width={44} tick={TICK} tickLine={false} axisLine={false} />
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
  );
}

export function TypeChart({
  data,
}: {
  data: { name: string; count: number }[];
}) {
  return (
    <div style={{ height: data.length * 44 + 10 }}>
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
            maxBarSize={24}
            radius={[0, 4, 4, 0]}
          >
            <LabelList dataKey="count" position="right" fill="var(--foreground)" />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
