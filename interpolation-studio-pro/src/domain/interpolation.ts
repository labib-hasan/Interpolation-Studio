export type Point = { x: number; y: number };

export type InterpolatedSeries = {
  x: number[];
  y: number[];
};

export type InterpolationAlgorithmKey =
  | "linear"
  | "lagrange"
  | "newtonForward"
  | "newtonBackward"
  | "newtonDivided"
  | "polynomial"
  | "cubicSpline";

export type InterpolationResult = {
  algorithm: InterpolationAlgorithmKey;
  series: InterpolatedSeries;
};

