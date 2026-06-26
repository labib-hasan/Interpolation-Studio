import type { Point } from "@/domain/interpolation";
import { ensureDistinctX, sortByX, validateMinimumPoints } from "@/lib/validation/validatePoints";

// Natural cubic spline
export function interpolateCubicSpline(points: Point[], xGrid: number[]): number[] {
  const pts = sortByX(points);
  validateMinimumPoints(pts, 2);
  ensureDistinctX(pts);

  if (pts.length === 2) {
    // spline reduces to linear
    const x0 = pts[0].x;
    const x1 = pts[1].x;
    const y0 = pts[0].y;
    const y1 = pts[1].y;
    return xGrid.map((x) => y0 + ((y1 - y0) * (x - x0)) / (x1 - x0));
  }

  const n = pts.length;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);

  const h: number[] = [];
  for (let i = 0; i < n - 1; i++) h.push(xs[i + 1] - xs[i]);

  // Solve for second derivatives m (size n)
  // Natural: m0 = mn-1 = 0
  const A: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
  const B: number[] = Array(n).fill(0);

  A[0][0] = 1;
  A[n - 1][n - 1] = 1;
  B[0] = 0;
  B[n - 1] = 0;

  for (let i = 1; i <= n - 2; i++) {
    A[i][i - 1] = h[i - 1];
    A[i][i] = 2 * (h[i - 1] + h[i]);
    A[i][i + 1] = h[i];
    B[i] = 6 * ((ys[i + 1] - ys[i]) / h[i] - (ys[i] - ys[i - 1]) / h[i - 1]);
  }

  // Gaussian elimination
  const M = A.map((row, i) => [...row, B[i]]);
  for (let i = 0; i < n; i++) {
    let pivot = i;
    for (let r = i + 1; r < n; r++) {
      if (Math.abs(M[r][i]) > Math.abs(M[pivot][i])) pivot = r;
    }
    if (Math.abs(M[pivot][i]) < 1e-12) throw new Error("Singular spline system.");
    if (pivot !== i) {
      const tmp = M[i];
      M[i] = M[pivot];
      M[pivot] = tmp;
    }
    const div = M[i][i];
    for (let c = i; c < n + 1; c++) M[i][c] /= div;

    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const factor = M[r][i];
      for (let c = i; c < n + 1; c++) {
        M[r][c] -= factor * M[i][c];
      }
    }
  }

  const m = M.map((row) => row[n]);

  const evalAt = (x: number) => {
    // Clamp to domain
    if (x <= xs[0]) x = xs[0];
    if (x >= xs[n - 1]) x = xs[n - 1];

    let i = 0;
    while (i < n - 1 && !(xs[i] <= x && x <= xs[i + 1])) i++;
    if (i >= n - 1) i = n - 2;

    const xi = xs[i];
    const xi1 = xs[i + 1];
    const hi = xi1 - xi;
    const t = (xi1 - x) / hi; // (x_{i+1}-x)/h

    // S(x) = m_i*(x_{i+1}-x)^3/(6h) + m_{i+1}*(x-x_i)^3/(6h) + (y_i - m_i*h^2/6)*(x_{i+1}-x)/h + (y_{i+1} - m_{i+1}*h^2/6)*(x-x_i)/h
    const term1 = (m[i] * Math.pow(xi1 - x, 3)) / (6 * hi);
    const term2 = (m[i + 1] * Math.pow(x - xi, 3)) / (6 * hi);
    const term3 = (ys[i] - (m[i] * hi * hi) / 6) * t;
    const term4 = (ys[i + 1] - (m[i + 1] * hi * hi) / 6) * (1 - t);
    return term1 + term2 + term3 + term4;
  };

  return xGrid.map(evalAt);
}

