import type { InterpolationAlgorithmKey, Point } from "@/domain/interpolation";
import {
  checkUniformSpacing,
  evaluateNewtonBackward,
  evaluateNewtonForward,
  newtonBackwardCoefficients,
  newtonForwardCoefficients,
} from "@/lib/math/finiteDifferences";
import {
  evaluatePolynomial,
  polynomialFitLeastSquares,
} from "@/lib/math/polynomial";
import {
  ensureDistinctX,
  normalizePoints,
  sortByX,
  validateMinimumPoints,
} from "@/lib/validation/validatePoints";

export type InterpolatorModel = {
  algorithm: InterpolationAlgorithmKey;
  evaluate: (x: number) => number;
  sample: (xGrid: number[]) => number[];
  meta?: {
    coefficients?: number[];
    degreeUsed?: number;
    spacing?: number;
  };
};

function preparePoints(points: Point[], minimumPoints: number): Point[] {
  const cleaned = sortByX(normalizePoints(points));
  validateMinimumPoints(cleaned, minimumPoints);
  ensureDistinctX(cleaned);
  return cleaned;
}

function buildLagrange(points: Point[]): InterpolatorModel {
  const pts = preparePoints(points, 2);
  const xs = pts.map((point) => point.x);
  const ys = pts.map((point) => point.y);

  const evaluate = (x: number): number => {
    let sum = 0;
    for (let i = 0; i < xs.length; i++) {
      let basis = 1;
      for (let j = 0; j < xs.length; j++) {
        if (i === j) continue;
        basis *= (x - xs[j]) / (xs[i] - xs[j]);
      }
      sum += ys[i] * basis;
    }
    return sum;
  };

  return {
    algorithm: "lagrange",
    evaluate,
    sample: (xGrid) => xGrid.map(evaluate),
  };
}

function buildLinear(points: Point[]): InterpolatorModel {
  const pts = preparePoints(points, 2);

  const evaluate = (x: number): number => {
    if (x <= pts[0].x) {
      const [p0, p1] = pts;
      const t = (x - p0.x) / (p1.x - p0.x);
      return p0.y + t * (p1.y - p0.y);
    }

    if (x >= pts[pts.length - 1].x) {
      const p0 = pts[pts.length - 2];
      const p1 = pts[pts.length - 1];
      const t = (x - p0.x) / (p1.x - p0.x);
      return p0.y + t * (p1.y - p0.y);
    }

    let index = 0;
    while (
      index < pts.length - 1 &&
      !(pts[index].x <= x && x <= pts[index + 1].x)
    ) {
      index += 1;
    }

    const p0 = pts[index];
    const p1 = pts[index + 1];
    const t = (x - p0.x) / (p1.x - p0.x);
    return p0.y + t * (p1.y - p0.y);
  };

  return {
    algorithm: "linear",
    evaluate,
    sample: (xGrid) => xGrid.map(evaluate),
  };
}

function buildNewtonDivided(points: Point[]): InterpolatorModel {
  const pts = preparePoints(points, 2);
  const xs = pts.map((point) => point.x);
  const divided = pts.map((point) => point.y);
  const coefficients: number[] = [divided[0]];

  for (let level = 1; level < pts.length; level++) {
    for (let i = 0; i < pts.length - level; i++) {
      divided[i] =
        (divided[i + 1] - divided[i]) / (pts[i + level].x - pts[i].x);
    }
    coefficients.push(divided[0]);
  }

  const evaluate = (x: number): number => {
    let result = coefficients[0];
    let product = 1;
    for (let i = 1; i < coefficients.length; i++) {
      product *= x - xs[i - 1];
      result += coefficients[i] * product;
    }
    return result;
  };

  return {
    algorithm: "newtonDivided",
    evaluate,
    sample: (xGrid) => xGrid.map(evaluate),
    meta: {
      coefficients,
    },
  };
}

function buildNewtonForward(points: Point[]): InterpolatorModel {
  const pts = preparePoints(points, 2);
  const xs = pts.map((point) => point.x);
  const ys = pts.map((point) => point.y);
  const coefficients = newtonForwardCoefficients(xs, ys);
  const spacing = checkUniformSpacing(xs);
  const evaluate = (x: number) => evaluateNewtonForward(xs, coefficients, x);

  return {
    algorithm: "newtonForward",
    evaluate,
    sample: (xGrid) => xGrid.map(evaluate),
    meta: {
      coefficients,
      spacing,
    },
  };
}

function buildNewtonBackward(points: Point[]): InterpolatorModel {
  const pts = preparePoints(points, 2);
  const xs = pts.map((point) => point.x);
  const ys = pts.map((point) => point.y);
  const coefficients = newtonBackwardCoefficients(xs, ys);
  const spacing = checkUniformSpacing(xs);
  const evaluate = (x: number) => evaluateNewtonBackward(xs, coefficients, x);

  return {
    algorithm: "newtonBackward",
    evaluate,
    sample: (xGrid) => xGrid.map(evaluate),
    meta: {
      coefficients,
      spacing,
    },
  };
}

function buildPolynomial(points: Point[], degree?: number): InterpolatorModel {
  const pts = preparePoints(points, 2);
  const degreeUsed = Math.max(1, Math.min(degree ?? 2, pts.length - 1));
  const coefficients = polynomialFitLeastSquares(pts, degreeUsed);
  const evaluate = (x: number) => evaluatePolynomial(coefficients, x);

  return {
    algorithm: "polynomial",
    evaluate,
    sample: (xGrid) => xGrid.map(evaluate),
    meta: {
      coefficients,
      degreeUsed,
    },
  };
}

function buildCubicSpline(points: Point[]): InterpolatorModel {
  const pts = preparePoints(points, 2);

  if (pts.length === 2) {
    return buildLinear(points);
  }

  const xs = pts.map((point) => point.x);
  const ys = pts.map((point) => point.y);
  const size = pts.length;
  const h: number[] = [];

  for (let i = 0; i < size - 1; i++) {
    h.push(xs[i + 1] - xs[i]);
  }

  const matrix: number[][] = Array.from({ length: size }, () =>
    Array(size).fill(0)
  );
  const vector = Array(size).fill(0);

  matrix[0][0] = 1;
  matrix[size - 1][size - 1] = 1;

  for (let i = 1; i <= size - 2; i++) {
    matrix[i][i - 1] = h[i - 1];
    matrix[i][i] = 2 * (h[i - 1] + h[i]);
    matrix[i][i + 1] = h[i];
    vector[i] =
      6 *
      ((ys[i + 1] - ys[i]) / h[i] - (ys[i] - ys[i - 1]) / h[i - 1]);
  }

  const augmented = matrix.map((row, index) => [...row, vector[index]]);

  for (let i = 0; i < size; i++) {
    let pivot = i;
    for (let row = i + 1; row < size; row++) {
      if (Math.abs(augmented[row][i]) > Math.abs(augmented[pivot][i])) {
        pivot = row;
      }
    }

    if (Math.abs(augmented[pivot][i]) < 1e-12) {
      throw new Error("Singular spline system.");
    }

    if (pivot !== i) {
      const temp = augmented[i];
      augmented[i] = augmented[pivot];
      augmented[pivot] = temp;
    }

    const divisor = augmented[i][i];
    for (let column = i; column < size + 1; column++) {
      augmented[i][column] /= divisor;
    }

    for (let row = 0; row < size; row++) {
      if (row === i) continue;
      const factor = augmented[row][i];
      for (let column = i; column < size + 1; column++) {
        augmented[row][column] -= factor * augmented[i][column];
      }
    }
  }

  const secondDerivatives = augmented.map((row) => row[size]);

  const evaluate = (x: number): number => {
    let targetX = x;
    if (targetX <= xs[0]) targetX = xs[0];
    if (targetX >= xs[size - 1]) targetX = xs[size - 1];

    let index = 0;
    while (
      index < size - 1 &&
      !(xs[index] <= targetX && targetX <= xs[index + 1])
    ) {
      index += 1;
    }
    if (index >= size - 1) index = size - 2;

    const x0 = xs[index];
    const x1 = xs[index + 1];
    const step = x1 - x0;
    const leftWeight = (x1 - targetX) / step;

    const cubicLeft =
      (secondDerivatives[index] * Math.pow(x1 - targetX, 3)) / (6 * step);
    const cubicRight =
      (secondDerivatives[index + 1] * Math.pow(targetX - x0, 3)) /
      (6 * step);
    const linearLeft =
      (ys[index] - (secondDerivatives[index] * step * step) / 6) * leftWeight;
    const linearRight =
      (ys[index + 1] - (secondDerivatives[index + 1] * step * step) / 6) *
      (1 - leftWeight);

    return cubicLeft + cubicRight + linearLeft + linearRight;
  };

  return {
    algorithm: "cubicSpline",
    evaluate,
    sample: (xGrid) => xGrid.map(evaluate),
  };
}

export function createInterpolator(
  algorithm: InterpolationAlgorithmKey,
  points: Point[],
  options?: { degree?: number }
): InterpolatorModel {
  switch (algorithm) {
    case "linear":
      return buildLinear(points);
    case "lagrange":
      return buildLagrange(points);
    case "newtonForward":
      return buildNewtonForward(points);
    case "newtonBackward":
      return buildNewtonBackward(points);
    case "newtonDivided":
      return buildNewtonDivided(points);
    case "polynomial":
      return buildPolynomial(points, options?.degree);
    case "cubicSpline":
      return buildCubicSpline(points);
    default:
      throw new Error(`Unsupported interpolation algorithm: ${String(algorithm)}`);
  }
}
