import type { Point } from "@/domain/interpolation";
import {
  ensureDistinctX,
  sortByX,
  validateMinimumPoints,
} from "@/lib/validation/validatePoints";

// Lagrange interpolation (exact polynomial through all points)
export function interpolateLagrange(points: Point[], xGrid: number[]): number[] {
  const pts = sortByX(points);
  validateMinimumPoints(pts, 2);
  ensureDistinctX(pts);

  const n = pts.length;
  const xs: number[] = pts.map((p) => p.x);
  const ys: number[] = pts.map((p) => p.y);

  const evalAt = (x: number): number => {
    let sum = 0;
    for (let i = 0; i < n; i++) {
      let li = 1;
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        li *= (x - xs[j]) / (xs[i] - xs[j]);
      }
      sum += ys[i] * li;
    }
    return sum;
  };

  return xGrid.map(evalAt);
}

