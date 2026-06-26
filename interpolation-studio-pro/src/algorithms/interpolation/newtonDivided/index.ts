import type { Point } from "@/domain/interpolation";
import { ensureDistinctX, sortByX, validateMinimumPoints } from "@/lib/validation/validatePoints";

function dividedDifferences(points: { x: number; y: number }[]): number[] {
  const n = points.length;
  const dd = points.map((p) => p.y);
  const coeffs: number[] = [dd[0]];
  for (let level = 1; level < n; level++) {
    for (let i = 0; i < n - level; i++) {
      dd[i] = (dd[i + 1] - dd[i]) / (points[i + level].x - points[i].x);
    }
    coeffs.push(dd[0]);
  }
  return coeffs;
}

export function interpolateNewtonDivided(points: Point[], xGrid: number[]): number[] {
  const pts = sortByX(points);
  validateMinimumPoints(pts, 2);
  ensureDistinctX(pts);

  const xs = pts.map((p) => p.x);
  const coeffs = dividedDifferences(pts);

  const evalAt = (x: number) => {
    let result = coeffs[0];
    let prod = 1;
    for (let k = 1; k < coeffs.length; k++) {
      prod *= x - xs[k - 1];
      result += coeffs[k] * prod;
    }
    return result;
  };

  return xGrid.map(evalAt);
}

