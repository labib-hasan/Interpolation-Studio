import type { Point } from "@/domain/interpolation";

export function normalizePoints(points: Point[]): Point[] {
  const cleaned = points
    .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
    .map((p) => ({ x: Number(p.x), y: Number(p.y) }));
  return cleaned;
}

export function ensureDistinctX(points: Point[]): void {
  const xs = new Set<number>();
  for (const p of points) {
    if (xs.has(p.x)) {
      throw new Error("Duplicate x values are not allowed for this method.");
    }
    xs.add(p.x);
  }
}

export function sortByX(points: Point[]): Point[] {
  return [...points].sort((a, b) => a.x - b.x);
}

export function validateMinimumPoints(points: Point[], min: number): void {
  if (points.length < min) {
    throw new Error(`At least ${min} points are required.`);
  }
}

