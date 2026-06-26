import type { Point } from "@/domain/interpolation";
import { ensureDistinctX, sortByX, validateMinimumPoints } from "@/lib/validation/validatePoints";
import {
  evaluateNewtonBackward,
  newtonBackwardCoefficients,
} from "@/lib/math/finiteDifferences";

export function interpolateNewtonBackward(points: Point[], xGrid: number[]): number[] {
  const pts = sortByX(points);
  validateMinimumPoints(pts, 2);
  ensureDistinctX(pts);
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const coeffs = newtonBackwardCoefficients(xs, ys);
  return xGrid.map((x) => evaluateNewtonBackward(xs, coeffs, x));
}

