export function finiteDifferenceTable(y: number[][]): number[][] {
  // y is assumed to be a table where y[0] is the original y-values.
  if (y.length === 0) return [];
  return y;
}

export function newtonForwardCoefficients(xs: number[], ys: number[]): number[] {
  // Coefficients are the forward differences at the first row.
  const n = xs.length;
  const diff: number[] = [...ys];
  const coeffs: number[] = [diff[0]];
  for (let level = 1; level < n; level++) {
    const next: number[] = Array(n - level);
    for (let i = 0; i < n - level; i++) next[i] = diff[i + 1] - diff[i];
    diff.splice(0, diff.length, ...next);
    coeffs.push(diff[0]);
  }
  return coeffs;
}

export function newtonBackwardCoefficients(xs: number[], ys: number[]): number[] {
  // Coefficients are backward differences at the last row.
  const n = xs.length;
  const diff: number[] = [...ys];
  const coeffs: number[] = [];
  for (let level = 0; level < n; level++) {
    coeffs.push(diff[n - 1]);
    const next: number[] = Array(n - level - 1);
    for (let i = 0; i < n - level - 1; i++) next[i] = diff[i + 1] - diff[i];
    diff.splice(0, diff.length, ...next);
  }
  return coeffs;
}

export function checkUniformSpacing(xs: number[], eps = 1e-9): number {
  if (xs.length < 2) return 1;
  const h = xs[1] - xs[0];
  for (let i = 2; i < xs.length; i++) {
    const hi = xs[i] - xs[i - 1];
    if (Math.abs(hi - h) > eps) {
      throw new Error("Newton Forward/Backward require equally spaced x values.");
    }
  }
  return h;
}

export function evaluateNewtonForward(xs: number[], coeffs: number[], x: number): number {
  // coeffs are delta^k y0
  const h = checkUniformSpacing(xs);
  const u = (x - xs[0]) / h;
  let result = coeffs[0];
  let term = 1;
  for (let k = 1; k < coeffs.length; k++) {
    term *= (u - (k - 1)) / k;
    result += term * coeffs[k];
  }
  return result;
}

export function evaluateNewtonBackward(xs: number[], coeffs: number[], x: number): number {
  const h = checkUniformSpacing(xs);
  const u = (x - xs[xs.length - 1]) / h;
  let result = coeffs[0];
  let term = 1;
  for (let k = 1; k < coeffs.length; k++) {
    term *= (u + (k - 1)) / k;
    result += term * coeffs[k];
  }
  return result;
}

