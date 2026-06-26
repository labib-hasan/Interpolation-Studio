import type { InterpolationAlgorithmKey, Point } from "@/domain/interpolation";
import {
  mae,
  maximumError,
  mse,
  rmse,
} from "@/lib/metrics/errorMetrics";

export type AlgorithmCatalogEntry = {
  key: InterpolationAlgorithmKey;
  label: string;
  hint: string;
  idealFor: string;
  caution: string;
  formula: string;
  accent: string;
};

export type DatasetScenario = {
  id: string;
  name: string;
  signature: string;
  description: string;
  tags: string[];
  points: Point[];
  validationPoints: Point[];
  referenceLabel: string;
  reference: (x: number) => number;
  defaultGridStep: number;
  defaultPadding: number;
};

export type UniformSpacingResult = {
  uniform: boolean;
  step: number | null;
};

export type MetricSummary = {
  mae: number;
  mse: number;
  rmse: number;
  maxError: number;
};

export const ALGORITHM_CATALOG: AlgorithmCatalogEntry[] = [
  {
    key: "linear",
    label: "Linear",
    hint: "Fast piecewise interpolation with transparent behavior.",
    idealFor: "Quick previews, sparse data, and predictable extrapolation.",
    caution: "Corners remain visible and curvature is not preserved.",
    formula: "y = y0 + ((x - x0) / (x1 - x0)) * (y1 - y0)",
    accent: "#8b5cf6",
  },
  {
    key: "lagrange",
    label: "Lagrange",
    hint: "Exact global polynomial through every point.",
    idealFor: "Teaching, formula inspection, and small exact datasets.",
    caution: "Can oscillate sharply on larger point sets.",
    formula: "P(x) = sum(yi * Li(x))",
    accent: "#f97316",
  },
  {
    key: "newtonForward",
    label: "Newton Forward",
    hint: "Difference-table polynomial for equally spaced x values.",
    idealFor: "Structured tabular data sampled on a uniform grid.",
    caution: "Requires equally spaced x values.",
    formula: "P(x) = y0 + uDy0 + u(u-1)D2y0 / 2! + ...",
    accent: "#0f766e",
  },
  {
    key: "newtonBackward",
    label: "Newton Backward",
    hint: "Backward difference variant for uniform spacing.",
    idealFor: "Estimating near the right edge of evenly spaced data.",
    caution: "Requires equally spaced x values.",
    formula: "P(x) = yn + u▽y + u(u+1)▽2y / 2! + ...",
    accent: "#0891b2",
  },
  {
    key: "newtonDivided",
    label: "Newton Divided",
    hint: "Global polynomial with flexible spacing.",
    idealFor: "Irregular x values when you still want polynomial form.",
    caution: "Still inherits global-polynomial oscillation risk.",
    formula: "P(x) = a0 + a1(x-x0) + a2(x-x0)(x-x1) + ...",
    accent: "#2563eb",
  },
  {
    key: "polynomial",
    label: "Polynomial Fit",
    hint: "Least-squares regression with tunable degree.",
    idealFor: "Trend-fitting when exact interpolation is too brittle.",
    caution: "Degree choice strongly affects stability and overfit.",
    formula: "P(x) = a0 + a1x + a2x^2 + ...",
    accent: "#e11d48",
  },
  {
    key: "cubicSpline",
    label: "Cubic Spline",
    hint: "Smooth natural spline across all intervals.",
    idealFor: "Presentation-grade curves and smooth physical signals.",
    caution: "Boundary behavior is constrained by natural spline rules.",
    formula: "Si(x) = ai + bi(x-xi) + ci(x-xi)^2 + di(x-xi)^3",
    accent: "#14b8a6",
  },
];

function rangePoints(
  start: number,
  end: number,
  step: number,
  fn: (x: number) => number
): Point[] {
  const points: Point[] = [];
  for (let x = start; x <= end + 1e-9; x += step) {
    const rounded = Number(x.toFixed(6));
    points.push({ x: rounded, y: Number(fn(rounded).toFixed(6)) });
  }
  return points;
}

export const DATASET_SCENARIOS: DatasetScenario[] = [
  {
    id: "quadratic-orbit",
    name: "Quadratic Orbit",
    signature: "Clean baseline",
    description: "Evenly spaced samples from a stable parabola for exact-method comparisons.",
    tags: ["uniform spacing", "exact polynomial", "benchmark-ready"],
    points: rangePoints(-2, 3, 1, (x) => x * x - 1.5 * x + 2),
    validationPoints: rangePoints(-1.5, 2.5, 1, (x) => x * x - 1.5 * x + 2),
    referenceLabel: "f(x) = x^2 - 1.5x + 2",
    reference: (x) => x * x - 1.5 * x + 2,
    defaultGridStep: 0.08,
    defaultPadding: 0.8,
  },
  {
    id: "sine-drift",
    name: "Sine Drift",
    signature: "Smooth wave",
    description: "A sinusoidal signal with a linear drift to show smoothness and local-vs-global behavior.",
    tags: ["oscillatory", "smooth", "visual comparison"],
    points: rangePoints(-3, 3, 1, (x) => Math.sin(1.1 * x) * 1.8 + 0.3 * x),
    validationPoints: rangePoints(-2.5, 2.5, 1, (x) => Math.sin(1.1 * x) * 1.8 + 0.3 * x),
    referenceLabel: "f(x) = 1.8sin(1.1x) + 0.3x",
    reference: (x) => Math.sin(1.1 * x) * 1.8 + 0.3 * x,
    defaultGridStep: 0.05,
    defaultPadding: 0.6,
  },
  {
    id: "exp-rise",
    name: "Exponential Rise",
    signature: "Trend-heavy",
    description: "Monotonic growth data that highlights least-squares trend fitting and extrapolation caution.",
    tags: ["growth", "regression", "forecast risk"],
    points: rangePoints(0, 5, 1, (x) => 1.4 * (Math.exp(0.42 * x) - 1) + 0.4),
    validationPoints: rangePoints(0.5, 4.5, 1, (x) => 1.4 * (Math.exp(0.42 * x) - 1) + 0.4),
    referenceLabel: "f(x) = 1.4(e^(0.42x) - 1) + 0.4",
    reference: (x) => 1.4 * (Math.exp(0.42 * x) - 1) + 0.4,
    defaultGridStep: 0.06,
    defaultPadding: 0.5,
  },
  {
    id: "damped-resonance",
    name: "Damped Resonance",
    signature: "Cinematic curve",
    description: "A decaying oscillation that gives spline and polynomial methods a more demanding shape.",
    tags: ["damped wave", "presentation ready", "advanced"],
    points: rangePoints(0, 7, 1, (x) => 2.6 * Math.exp(-0.24 * x) * Math.cos(1.2 * x) + 0.18 * x),
    validationPoints: rangePoints(0.5, 6.5, 1, (x) => 2.6 * Math.exp(-0.24 * x) * Math.cos(1.2 * x) + 0.18 * x),
    referenceLabel: "f(x) = 2.6e^(-0.24x)cos(1.2x) + 0.18x",
    reference: (x) => 2.6 * Math.exp(-0.24 * x) * Math.cos(1.2 * x) + 0.18 * x,
    defaultGridStep: 0.05,
    defaultPadding: 0.5,
  },
  {
    id: "sparse-irregular",
    name: "Sparse Irregular",
    signature: "Stress test",
    description: "Irregular spacing that exposes which methods need a uniform grid and how local models behave.",
    tags: ["irregular spacing", "diagnostics", "robustness"],
    points: [
      { x: -3, y: -1.25 },
      { x: -1.2, y: 0.3 },
      { x: -0.2, y: 1.05 },
      { x: 1.6, y: 0.1 },
      { x: 3.8, y: 2.4 },
      { x: 5.2, y: 1.9 },
    ],
    validationPoints: [
      { x: -2.2, y: -0.45 },
      { x: 0.7, y: 0.58 },
      { x: 2.6, y: 1.1 },
      { x: 4.6, y: 2.15 },
    ],
    referenceLabel: "Curated challenge dataset",
    reference: (x) =>
      0.045 * x * x * x - 0.18 * x * x + 0.42 * x + 0.95 + 0.65 * Math.sin(1.2 * x),
    defaultGridStep: 0.07,
    defaultPadding: 0.9,
  },
];

export function parsePointRows(text: string): Point[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((row) => {
      const parts = row.split(/[,\t; ]+/).filter(Boolean);
      if (parts.length < 2) return [];

      const x = Number(parts[0]);
      const y = Number(parts[1]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return [];

      return [{ x, y }];
    });
}

export function pointsToText(points: Point[]): string {
  return points.map((point) => `${point.x},${point.y}`).join("\n");
}

export function computeXGrid(
  points: Point[],
  grid: { step: number; padding: number }
): number[] {
  if (points.length === 0) return [];

  const xs = points.map((point) => point.x);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const start = minX - grid.padding;
  const end = maxX + grid.padding;
  const step = grid.step > 0 ? grid.step : 0.1;
  const total = Math.max(2, Math.floor((end - start) / step) + 1);

  return Array.from({ length: total }, (_, index) =>
    Number((start + index * step).toFixed(8))
  );
}

export function inferUniformSpacing(points: Point[], epsilon = 1e-9): UniformSpacingResult {
  if (points.length < 2) {
    return { uniform: true, step: null };
  }

  const sorted = [...points].sort((left, right) => left.x - right.x);
  const step = sorted[1].x - sorted[0].x;

  for (let index = 2; index < sorted.length; index++) {
    if (Math.abs(sorted[index].x - sorted[index - 1].x - step) > epsilon) {
      return { uniform: false, step: null };
    }
  }

  return { uniform: true, step };
}

export function describeTrend(points: Point[]): string {
  if (points.length < 3) return "short run";

  let increasing = true;
  let decreasing = true;

  for (let index = 1; index < points.length; index++) {
    if (points[index].y < points[index - 1].y) increasing = false;
    if (points[index].y > points[index - 1].y) decreasing = false;
  }

  if (increasing) return "monotonic increase";
  if (decreasing) return "monotonic decrease";
  return "mixed curvature";
}

export function computeMetricSummary(actual: number[], predicted: number[]): MetricSummary {
  return {
    mae: mae(actual, predicted),
    mse: mse(actual, predicted),
    rmse: rmse(actual, predicted),
    maxError: maximumError(actual, predicted),
  };
}

export function computeSmoothness(series: number[]): number {
  if (series.length < 3) return 0;

  let total = 0;
  for (let index = 1; index < series.length - 1; index++) {
    total += Math.abs(series[index + 1] - 2 * series[index] + series[index - 1]);
  }
  return total / (series.length - 2);
}

export function buildBenchmarkPoints(
  scenario: DatasetScenario,
  domain: { minX: number; maxX: number },
  samples = 40
): Point[] {
  const width = domain.maxX - domain.minX;
  if (width <= 0) {
    return [
      {
        x: domain.minX,
        y: Number(scenario.reference(domain.minX).toFixed(6)),
      },
    ];
  }

  return Array.from({ length: samples }, (_, index) => {
    const x = domain.minX + (width * index) / (samples - 1);
    return {
      x: Number(x.toFixed(6)),
      y: Number(scenario.reference(x).toFixed(6)),
    };
  });
}

export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function formatMetric(value: number | null | undefined, digits = 4): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "n/a";
  const magnitude = Math.abs(value);
  if ((magnitude > 0 && magnitude < 0.001) || magnitude >= 1000) {
    return value.toExponential(2);
  }
  return value.toFixed(digits);
}

export function toCurveCsv(
  xGrid: number[],
  series: { label: string; values: number[] }[]
): string {
  const header = ["x", ...series.map((entry) => entry.label)].join(",");
  const rows = xGrid.map((x, index) => {
    return [
      x,
      ...series.map((entry) => entry.values[index] ?? ""),
    ].join(",");
  });
  return [header, ...rows].join("\n");
}

export function summarizePoints(points: Point[]): {
  count: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
} {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);

  return {
    count: points.length,
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
  };
}
