import type { Point } from "@/domain/interpolation";
import { sortByX, validateMinimumPoints } from "@/lib/validation/validatePoints";
import { evaluatePolynomial, polynomialFitLeastSquares } from "@/lib/math/polynomial";

export function interpolatePolynomial(
  points: Point[],
  xGrid: number[],
  degree: number
): number[] {
  const pts = sortByX(points);
  validateMinimumPoints(pts, 2);
  const d = Math.max(1, Math.min(degree, pts.length - 1));
  const coeffs = polynomialFitLeastSquares(pts, d);
  return xGrid.map((x) => evaluatePolynomial(coeffs, x));
}

