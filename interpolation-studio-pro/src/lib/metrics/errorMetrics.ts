import type { InterpolationAlgorithmKey } from "@/domain/interpolation";

export function mae(actual: number[], predicted: number[]): number {
  if (actual.length !== predicted.length) throw new Error("MAE length mismatch");
  let s = 0;
  for (let i = 0; i < actual.length; i++) s += Math.abs(actual[i] - predicted[i]);
  return s / actual.length;
}

export function mse(actual: number[], predicted: number[]): number {
  if (actual.length !== predicted.length) throw new Error("MSE length mismatch");
  let s = 0;
  for (let i = 0; i < actual.length; i++) {
    const d = actual[i] - predicted[i];
    s += d * d;
  }
  return s / actual.length;
}

export function rmse(actual: number[], predicted: number[]): number {
  if (actual.length !== predicted.length) throw new Error("RMSE length mismatch");
  return Math.sqrt(mse(actual, predicted));
}

export function maximumError(actual: number[], predicted: number[]): number {
  if (actual.length !== predicted.length) throw new Error("Maximum Error length mismatch");
  let m = 0;
  for (let i = 0; i < actual.length; i++) {
    m = Math.max(m, Math.abs(actual[i] - predicted[i]));
  }
  return m;
}

export type ErrorMetrics = { mae: number; mse: number; rmse: number; maxError: number };

export function metricsForPoints(
  key: InterpolationAlgorithmKey,
  xs: number[],
  actualYs: number[],
  predict: (x: number) => number
): { algorithm: InterpolationAlgorithmKey } & ErrorMetrics {
  const predicted = xs.map((x) => predict(x));
  return {
    algorithm: key,
    mae: mae(actualYs, predicted),
    mse: mse(actualYs, predicted),
    rmse: rmse(actualYs, predicted),
    maxError: maximumError(actualYs, predicted),
  };
}

