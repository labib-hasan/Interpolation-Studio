export function factorial(n: number): number {
  if (n < 0 || !Number.isFinite(n) || Math.floor(n) !== n) {
    throw new Error("factorial expects a non-negative integer");
  }
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

export function evaluatePolynomial(coeffs: number[], x: number): number {
  // Horner: coeffs are in ascending order (a0 + a1*x + a2*x^2 ...)
  let acc = 0;
  for (let i = coeffs.length - 1; i >= 0; i--) {
    acc = acc * x + coeffs[i];
  }
  return acc;
}

export function polynomialFitLeastSquares(points: { x: number; y: number }[], degree: number): number[] {
  // Returns coefficients in ascending order using normal equations.
  // For numerical stability in real production you'd use SVD; for this app normal eq is acceptable.
  const d = degree;
  const n = points.length;
  if (n === 0) return [];

  const m = d + 1;
  const A: number[][] = Array.from({ length: m }, () => Array(m).fill(0));
  const B: number[] = Array(m).fill(0);

  for (const p of points) {
    const xp: number[] = [1];
    for (let k = 1; k <= d; k++) xp[k] = xp[k - 1] * p.x;
    for (let i = 0; i <= d; i++) {
      B[i] += xp[i] * p.y;
      for (let j = 0; j <= d; j++) {
        A[i][j] += xp[i] * xp[j];
      }
    }
  }

  // Solve A*c = B via Gaussian elimination
  const M = A.map((row, i) => [...row, B[i]]);
  for (let i = 0; i < m; i++) {
    // pivot
    let pivot = i;
    for (let r = i + 1; r < m; r++) {
      if (Math.abs(M[r][i]) > Math.abs(M[pivot][i])) pivot = r;
    }
    if (Math.abs(M[pivot][i]) < 1e-12) throw new Error("Singular system while fitting polynomial.");
    if (pivot !== i) {
      const tmp = M[i];
      M[i] = M[pivot];
      M[pivot] = tmp;
    }

    const div = M[i][i];
    for (let c = i; c < m + 1; c++) M[i][c] /= div;

    for (let r = 0; r < m; r++) {
      if (r === i) continue;
      const factor = M[r][i];
      for (let c = i; c < m + 1; c++) {
        M[r][c] -= factor * M[i][c];
      }
    }
  }

  return M.map((row) => row[m]);
}

