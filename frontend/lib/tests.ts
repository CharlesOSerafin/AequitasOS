import { formatTime } from "@/lib/units";
import type { RowingTestInput } from "@/lib/types";

// The same as TESTS in app/usual.py in the API. Tests with more than one piece
// are typed and shown as the average split.
export const TESTS = [
  { key: "test_2000", label: "2k", meters: 2000, pieces: 1 },
  { key: "test_5000", label: "5k", meters: 5000, pieces: 1 },
  { key: "test_4x500", label: "4 x 500 m", meters: 2000, pieces: 4 },
  { key: "test_500", label: "500 m", meters: 500, pieces: 1 },
];

export function testName(key: string) {
  return TESTS.find((t) => t.key === key)?.label ?? key;
}

export function testSplit({ key, minutes }: RowingTestInput) {
  const meters = TESTS.find((t) => t.key === key)?.meters ?? 500;
  return (minutes * 500) / meters;
}

const isSplit = (key: string) =>
  key === "test_500" || TESTS.some((t) => t.key === key && t.pieces > 1);

// The number a test is known by.
export function testTime(test: RowingTestInput) {
  return isSplit(test.key)
    ? `${formatTime(testSplit(test), 1)}${test.key === "test_500" ? "" : " avg"}`
    : formatTime(test.minutes, 1);
}
