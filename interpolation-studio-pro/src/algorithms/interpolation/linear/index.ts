import type { Point } from "@/domain/interpolation";
import { sortByX } from "@/lib/validation/validatePoints";

export function interpolateLinear(points: Point[], xGrid: number[]): number[] {
  const pts = sortByX(points);
  if (pts.length < 2) throw new Error("Linear interpolation requires at least 2 points.");

  // Piecewise linear
  const yGrid: number[] = [];
  for (const x of xGrid) {
    // find segment
    if (x <= pts[0].x) {
      const p0 = pts[0];
      const p1 = pts[1];
      const t = (x - p0.x) / (p1.x - p0.x);
      yGrid.push(p0.y + t * (p1.y - p0.y));
      continue;
    }
    if (x >= pts[pts.length - 1].x) {
      const p0 = pts[pts.length - 2];
      const p1 = pts[pts.length - 1];
      const t = (x - p0.x) / (p1.x - p0.x);
      yGrid.push(p0.y + t * (p1.y - p0.y));
      continue;
    }

    let i = 0;
    while (i < pts.length - 1 && !(pts[i].x <= x && x <= pts[i + 1].x)) i++;
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const t = (x - p0.x) / (p1.x - p0.x);
    yGrid.push(p0.y + t * (p1.y - p0.y));
  }
  return yGrid;
}

