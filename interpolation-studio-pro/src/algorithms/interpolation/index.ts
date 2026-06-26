import type { InterpolationAlgorithmKey, Point } from "@/domain/interpolation";

import { interpolateLinear } from "./linear/index";
import { interpolateLagrange } from "./lagrange/index";
import { interpolateNewtonForward } from "./newtonForward/index";
import { interpolateNewtonBackward } from "./newtonBackward/index";
import { interpolateNewtonDivided } from "./newtonDivided/index";
import { interpolatePolynomial } from "./polynomial/index";
import { interpolateCubicSpline } from "./cubicSpline/index";
export { createInterpolator } from "./createInterpolator";
export type { InterpolatorModel } from "./createInterpolator";

export function interpolateByAlgorithm(
  algorithm: InterpolationAlgorithmKey,
  points: Point[],
  xGrid: number[],
  options?: { degree?: number }
): number[] {
  if (algorithm === "linear") return interpolateLinear(points, xGrid);
  if (algorithm === "lagrange") return interpolateLagrange(points, xGrid);
  if (algorithm === "newtonForward") return interpolateNewtonForward(points, xGrid);
  if (algorithm === "newtonBackward") return interpolateNewtonBackward(points, xGrid);
  if (algorithm === "newtonDivided") return interpolateNewtonDivided(points, xGrid);
  if (algorithm === "polynomial")
    return interpolatePolynomial(points, xGrid, options?.degree ?? 2);
  if (algorithm === "cubicSpline") return interpolateCubicSpline(points, xGrid);

  throw new Error(`Unsupported interpolation algorithm: ${String(algorithm)}`);
}

