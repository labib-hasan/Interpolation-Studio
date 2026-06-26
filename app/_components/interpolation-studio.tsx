"use client";

import dynamic from "next/dynamic";
import { useDeferredValue, useEffect, useEffectEvent, useMemo, useRef, useState, useTransition } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { createInterpolator, type InterpolatorModel } from "@/algorithms/interpolation";
import type { InterpolationAlgorithmKey, Point } from "@/domain/interpolation";
import {
  ALGORITHM_CATALOG,
  DATASET_SCENARIOS,
  buildBenchmarkPoints,
  computeMetricSummary,
  computeSmoothness,
  computeXGrid,
  describeTrend,
  downloadBlob,
  formatMetric,
  inferUniformSpacing,
  parsePointRows,
  pointsToText,
  summarizePoints,
  toCurveCsv,
} from "../_lib/studio";
import {
  ensureDistinctX,
  normalizePoints,
  sortByX,
  validateMinimumPoints,
} from "@/lib/validation/validatePoints";

const Plot = dynamic(() => import("react-plotly.js"), { ssr: false });

const STORAGE_KEY = "interpolation-studio-pro:v2";
const DEFAULT_SCENARIO = DATASET_SCENARIOS[0];
const DEFAULT_ALGORITHMS: InterpolationAlgorithmKey[] = [
  "cubicSpline",
  "newtonDivided",
  "polynomial",
];

type ThemeMode = "light" | "dark";

type AlgorithmAnalysis = {
  key: InterpolationAlgorithmKey;
  label: string;
  accent: string;
  model?: InterpolatorModel;
  status: "ready" | "error";
  error?: string;
  series?: number[];
  inputRmse?: number;
  validationRmse?: number | null;
  benchmarkRmse?: number | null;
  holdoutRmse?: number | null;
  queryValue?: number | null;
  smoothness?: number | null;
  coefficientPreview?: string | null;
};

type StudioAnalysis = {
  error: string | null;
  inputPoints: Point[];
  validationPoints: Point[];
  xGrid: number[];
  benchmarkPoints: Point[];
  algorithms: AlgorithmAnalysis[];
  bestKey: InterpolationAlgorithmKey | null;
  summary:
    | {
        count: number;
        minX: number;
        maxX: number;
        minY: number;
        maxY: number;
      }
    | null;
  uniformSpacing: ReturnType<typeof inferUniformSpacing>;
  trend: string;
};

function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

function sanitizePoints(points: Point[]): Point[] {
  const cleaned = sortByX(normalizePoints(points));
  validateMinimumPoints(cleaned, 2);
  ensureDistinctX(cleaned);
  return cleaned;
}

function coefficientPreview(model?: InterpolatorModel): string | null {
  const values = model?.meta?.coefficients;
  if (!values?.length) return null;
  return values
    .slice(0, 5)
    .map((value, index) => `c${index}: ${formatMetric(value, 3)}`)
    .join("  ");
}

function computeLeaveOneOutRmse(
  algorithm: InterpolationAlgorithmKey,
  points: Point[],
  degree: number
): number | null {
  if (points.length < 4) return null;

  const actual: number[] = [];
  const predicted: number[] = [];

  for (let index = 0; index < points.length; index++) {
    const training = points.filter((_, trainingIndex) => trainingIndex !== index);
    try {
      const model = createInterpolator(algorithm, training, { degree });
      actual.push(points[index].y);
      predicted.push(model.evaluate(points[index].x));
    } catch {
      return null;
    }
  }

  return computeMetricSummary(actual, predicted).rmse;
}

function parseNumericInput(value: string): number | null {
  if (!value.trim()) return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function readUploadedFile(
  file: File,
  onSuccess: (text: string) => void,
  onError: (message: string) => void
) {
  const reader = new FileReader();
  reader.onload = () => onSuccess(String(reader.result ?? ""));
  reader.onerror = () => onError("Failed to read file.");
  reader.readAsText(file);
}

function SectionCard({
  title,
  eyebrow,
  children,
  className,
  actions,
}: {
  title: string;
  eyebrow: string;
  children: React.ReactNode;
  className?: string;
  actions?: React.ReactNode;
}) {
  return (
    <section
      className={cx(
        "studio-card rounded-[32px] border p-5 shadow-[0_24px_100px_rgba(15,23,42,0.14)] backdrop-blur-xl",
        className
      )}
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-[0.28em] text-[var(--muted-strong)]">
            {eyebrow}
          </div>
          <h2 className="mt-2 text-xl font-semibold tracking-[-0.04em] text-[var(--foreground)]">
            {title}
          </h2>
        </div>
        {actions}
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}

export default function InterpolationStudio() {
  const [theme, setTheme] = useState<ThemeMode>("light");
  const [selectedScenarioId, setSelectedScenarioId] = useState(DEFAULT_SCENARIO.id);
  const [pointsText, setPointsText] = useState(pointsToText(DEFAULT_SCENARIO.points));
  const [validationText, setValidationText] = useState(
    pointsToText(DEFAULT_SCENARIO.validationPoints)
  );
  const [primaryAlgorithm, setPrimaryAlgorithm] =
    useState<InterpolationAlgorithmKey>("cubicSpline");
  const [selectedAlgorithms, setSelectedAlgorithms] =
    useState<InterpolationAlgorithmKey[]>(DEFAULT_ALGORITHMS);
  const [compareMode, setCompareMode] = useState(true);
  const [degree, setDegree] = useState(3);
  const [gridStep, setGridStep] = useState(DEFAULT_SCENARIO.defaultGridStep);
  const [padding, setPadding] = useState(DEFAULT_SCENARIO.defaultPadding);
  const [predictionX, setPredictionX] = useState("1.5");
  const [showReferenceCurve, setShowReferenceCurve] = useState(true);
  const [showValidationPoints, setShowValidationPoints] = useState(true);
  const [usePresetValidation, setUsePresetValidation] = useState(true);
  const [inputError, setInputError] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const deferredPointsText = useDeferredValue(pointsText);
  const deferredValidationText = useDeferredValue(validationText);

  const plotRef = useRef<any>(null);
  const scenario = useMemo(
    () =>
      DATASET_SCENARIOS.find((entry) => entry.id === selectedScenarioId) ??
      DEFAULT_SCENARIO,
    [selectedScenarioId]
  );

  useEffect(() => {
    const savedTheme = window.localStorage.getItem(`${STORAGE_KEY}:theme`);
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const initialTheme =
      savedTheme === "light" || savedTheme === "dark"
        ? savedTheme
        : prefersDark
          ? "dark"
          : "light";
    setTheme(initialTheme);

    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;

      const saved = JSON.parse(raw) as {
        selectedScenarioId?: string;
        pointsText?: string;
        validationText?: string;
        primaryAlgorithm?: InterpolationAlgorithmKey;
        selectedAlgorithms?: InterpolationAlgorithmKey[];
        compareMode?: boolean;
        degree?: number;
        gridStep?: number;
        padding?: number;
        predictionX?: string;
        showReferenceCurve?: boolean;
        showValidationPoints?: boolean;
        usePresetValidation?: boolean;
      };

      if (saved.selectedScenarioId) setSelectedScenarioId(saved.selectedScenarioId);
      if (typeof saved.pointsText === "string") setPointsText(saved.pointsText);
      if (typeof saved.validationText === "string") setValidationText(saved.validationText);
      if (saved.primaryAlgorithm) setPrimaryAlgorithm(saved.primaryAlgorithm);
      if (saved.selectedAlgorithms?.length) setSelectedAlgorithms(saved.selectedAlgorithms);
      if (typeof saved.compareMode === "boolean") setCompareMode(saved.compareMode);
      if (typeof saved.degree === "number") setDegree(saved.degree);
      if (typeof saved.gridStep === "number") setGridStep(saved.gridStep);
      if (typeof saved.padding === "number") setPadding(saved.padding);
      if (typeof saved.predictionX === "string") setPredictionX(saved.predictionX);
      if (typeof saved.showReferenceCurve === "boolean") {
        setShowReferenceCurve(saved.showReferenceCurve);
      }
      if (typeof saved.showValidationPoints === "boolean") {
        setShowValidationPoints(saved.showValidationPoints);
      }
      if (typeof saved.usePresetValidation === "boolean") {
        setUsePresetValidation(saved.usePresetValidation);
      }
    } catch {
      // Ignore malformed local state and continue with defaults.
    }
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem(`${STORAGE_KEY}:theme`, theme);
  }, [theme]);

  const persistSnapshot = useEffectEvent(() => {
    const snapshot = {
      selectedScenarioId,
      pointsText,
      validationText,
      primaryAlgorithm,
      selectedAlgorithms,
      compareMode,
      degree,
      gridStep,
      padding,
      predictionX,
      showReferenceCurve,
      showValidationPoints,
      usePresetValidation,
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  });

  useEffect(() => {
    persistSnapshot();
  }, [
    compareMode,
    degree,
    gridStep,
    padding,
    persistSnapshot,
    pointsText,
    predictionX,
    primaryAlgorithm,
    selectedAlgorithms,
    selectedScenarioId,
    showReferenceCurve,
    showValidationPoints,
    usePresetValidation,
    validationText,
  ]);

  const parsedInputPoints = useMemo(
    () => parsePointRows(deferredPointsText),
    [deferredPointsText]
  );
  const parsedValidationPoints = useMemo(
    () => parsePointRows(deferredValidationText),
    [deferredValidationText]
  );
  const activeAlgorithms = useMemo(() => {
    if (!compareMode) return [primaryAlgorithm];
    if (selectedAlgorithms.length === 0) return [primaryAlgorithm];
    return Array.from(new Set(selectedAlgorithms));
  }, [compareMode, primaryAlgorithm, selectedAlgorithms]);

  const analysis = useMemo<StudioAnalysis>(() => {
    try {
      const inputPoints = sanitizePoints(parsedInputPoints);
      const validationPoints =
        parsedValidationPoints.length > 1 ? sanitizePoints(parsedValidationPoints) : [];
      const xGrid = computeXGrid(inputPoints, { step: gridStep, padding });
      const summary = summarizePoints(inputPoints);
      const benchmarkPoints =
        showReferenceCurve && scenario
          ? buildBenchmarkPoints(scenario, {
              minX: summary.minX,
              maxX: summary.maxX,
            })
          : [];
      const query = parseNumericInput(predictionX);

      const algorithms = activeAlgorithms.map<AlgorithmAnalysis>((key) => {
        const catalogEntry =
          ALGORITHM_CATALOG.find((entry) => entry.key === key) ?? ALGORITHM_CATALOG[0];

        try {
          const model = createInterpolator(key, inputPoints, { degree });
          const series = model.sample(xGrid);
          const inputMetrics = computeMetricSummary(
            inputPoints.map((point) => point.y),
            inputPoints.map((point) => model.evaluate(point.x))
          );
          const validationMetrics =
            validationPoints.length > 1
              ? computeMetricSummary(
                  validationPoints.map((point) => point.y),
                  validationPoints.map((point) => model.evaluate(point.x))
                )
              : null;
          const benchmarkMetrics =
            benchmarkPoints.length > 1
              ? computeMetricSummary(
                  benchmarkPoints.map((point) => point.y),
                  benchmarkPoints.map((point) => model.evaluate(point.x))
                )
              : null;

          return {
            key,
            label: catalogEntry.label,
            accent: catalogEntry.accent,
            model,
            status: "ready",
            series,
            inputRmse: inputMetrics.rmse,
            validationRmse: validationMetrics?.rmse ?? null,
            benchmarkRmse: benchmarkMetrics?.rmse ?? null,
            holdoutRmse: computeLeaveOneOutRmse(key, inputPoints, degree),
            queryValue: query === null ? null : model.evaluate(query),
            smoothness: computeSmoothness(series),
            coefficientPreview: coefficientPreview(model),
          };
        } catch (error) {
          return {
            key,
            label: catalogEntry.label,
            accent: catalogEntry.accent,
            status: "error",
            error: error instanceof Error ? error.message : "Failed to solve curve.",
          };
        }
      });

      const readyAlgorithms = algorithms.filter(
        (entry): entry is AlgorithmAnalysis & { status: "ready" } => entry.status === "ready"
      );
      const ranked =
        readyAlgorithms
          .map((entry) => {
            const score =
              entry.benchmarkRmse ??
              entry.validationRmse ??
              entry.holdoutRmse ??
              entry.inputRmse ??
              Number.POSITIVE_INFINITY;
            return { key: entry.key, score };
          })
          .sort((left, right) => left.score - right.score)[0] ?? null;

      return {
        error: null,
        inputPoints,
        validationPoints,
        xGrid,
        benchmarkPoints,
        algorithms,
        bestKey: ranked?.key ?? null,
        summary,
        uniformSpacing: inferUniformSpacing(inputPoints),
        trend: describeTrend(inputPoints),
      };
    } catch (error) {
      return {
        error:
          error instanceof Error
            ? error.message
            : "The current point set cannot be analyzed yet.",
        inputPoints: [],
        validationPoints: [],
        xGrid: [],
        benchmarkPoints: [],
        algorithms: [],
        bestKey: null,
        summary: null,
        uniformSpacing: { uniform: false, step: null },
        trend: "n/a",
      };
    }
  }, [
    activeAlgorithms,
    degree,
    gridStep,
    padding,
    parsedInputPoints,
    parsedValidationPoints,
    predictionX,
    scenario,
    showReferenceCurve,
  ]);

  const primaryResult = useMemo(
    () => analysis.algorithms.find((entry) => entry.key === primaryAlgorithm),
    [analysis.algorithms, primaryAlgorithm]
  );

  const plotTheme = theme === "dark"
    ? {
        gridColor: "rgba(148, 163, 184, 0.15)",
        fontColor: "#e2e8f0",
        paper: "rgba(15, 23, 42, 0.6)",
      }
    : {
        gridColor: "rgba(15, 23, 42, 0.12)",
        fontColor: "#0f172a",
        paper: "rgba(255,255,255,0)",
      };

  const chartData = useMemo(() => {
    const traces: any[] = [];

    if (analysis.inputPoints.length) {
      traces.push({
        x: analysis.inputPoints.map((point) => point.x),
        y: analysis.inputPoints.map((point) => point.y),
        mode: "markers+text",
        type: "scatter",
        name: "Input points",
        text: analysis.inputPoints.map((point) => `(${point.x}, ${point.y})`),
        textposition: "top center",
        marker: {
          size: 10,
          color: theme === "dark" ? "#f1f5f9" : "#0f172a",
          line: {
            width: 2,
            color: theme === "dark" ? "#38bdf8" : "#14b8a6",
          },
        },
      });
    }

    if (showValidationPoints && analysis.validationPoints.length) {
      traces.push({
        x: analysis.validationPoints.map((point) => point.x),
        y: analysis.validationPoints.map((point) => point.y),
        mode: "markers",
        type: "scatter",
        name: "Validation points",
        marker: {
          size: 9,
          symbol: "diamond",
          color: theme === "dark" ? "#fca5a5" : "#dc2626",
        },
      });
    }

    if (showReferenceCurve && analysis.benchmarkPoints.length) {
      traces.push({
        x: analysis.benchmarkPoints.map((point) => point.x),
        y: analysis.benchmarkPoints.map((point) => point.y),
        mode: "lines",
        type: "scatter",
        name: "Reference curve",
        line: {
          width: 1.6,
          dash: "dot",
          color: theme === "dark" ? "#fcd34d" : "#d97706",
        },
      });
    }

    for (const entry of analysis.algorithms) {
      if (entry.status !== "ready" || !entry.series?.length) continue;
      traces.push({
        x: analysis.xGrid,
        y: entry.series,
        mode: "lines",
        type: "scatter",
        name: entry.label,
        line: {
          width: entry.key === primaryAlgorithm ? 4 : 2.4,
          color: entry.accent,
        },
      });
    }

    return traces;
  }, [
    analysis.algorithms,
    analysis.benchmarkPoints,
    analysis.inputPoints,
    analysis.validationPoints,
    analysis.xGrid,
    primaryAlgorithm,
    showReferenceCurve,
    showValidationPoints,
    theme,
  ]);

  const sampleRows = useMemo(() => {
    const readyEntries = analysis.algorithms.filter(
      (entry): entry is AlgorithmAnalysis & { status: "ready"; series: number[] } =>
        entry.status === "ready" && Array.isArray(entry.series)
    );

    return analysis.xGrid.slice(0, 14).map((x, rowIndex) => ({
      x,
      values: readyEntries.map((entry) => ({
        key: entry.key,
        label: entry.label,
        value: entry.series[rowIndex],
      })),
      reference:
        analysis.benchmarkPoints[rowIndex] && showReferenceCurve
          ? analysis.benchmarkPoints[rowIndex].y
          : null,
    }));
  }, [analysis.algorithms, analysis.benchmarkPoints, analysis.xGrid, showReferenceCurve]);

  const applyScenario = (nextScenarioId: string) => {
    const nextScenario =
      DATASET_SCENARIOS.find((entry) => entry.id === nextScenarioId) ?? DEFAULT_SCENARIO;

    startTransition(() => {
      setSelectedScenarioId(nextScenario.id);
      setPointsText(pointsToText(nextScenario.points));
      setValidationText(pointsToText(nextScenario.validationPoints));
      setGridStep(nextScenario.defaultGridStep);
      setPadding(nextScenario.defaultPadding);
      setPredictionX(String(nextScenario.points[Math.floor(nextScenario.points.length / 2)]?.x ?? 0));
      setShowReferenceCurve(true);
      setShowValidationPoints(true);
      setUsePresetValidation(true);
      setInputError(null);
      setValidationError(null);
    });
  };

  const toggleAlgorithm = (key: InterpolationAlgorithmKey) => {
    setSelectedAlgorithms((current) => {
      if (current.includes(key)) {
        const next = current.filter((entry) => entry !== key);
        return next.length ? next : [key];
      }
      return [...current, key];
    });
  };

  const exportJson = () => {
    const payload = {
      scenario: scenario.name,
      settings: {
        primaryAlgorithm,
        selectedAlgorithms: activeAlgorithms,
        compareMode,
        degree,
        gridStep,
        padding,
      },
      points: analysis.inputPoints,
      validationPoints: analysis.validationPoints,
      benchmarkLabel: showReferenceCurve ? scenario.referenceLabel : null,
      algorithms: analysis.algorithms.map((entry) => ({
        key: entry.key,
        label: entry.label,
        status: entry.status,
        inputRmse: entry.inputRmse ?? null,
        validationRmse: entry.validationRmse ?? null,
        benchmarkRmse: entry.benchmarkRmse ?? null,
        holdoutRmse: entry.holdoutRmse ?? null,
      })),
    };

    downloadBlob(
      "interpolation-studio-analysis.json",
      new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" })
    );
  };

  const exportCsv = () => {
    const readyEntries = analysis.algorithms.filter(
      (entry): entry is AlgorithmAnalysis & { status: "ready"; series: number[] } =>
        entry.status === "ready" && Array.isArray(entry.series)
    );
    if (!readyEntries.length) return;

    const csv = toCurveCsv(
      analysis.xGrid,
      readyEntries.map((entry) => ({
        label: entry.label,
        values: entry.series,
      }))
    );

    downloadBlob("interpolation-studio-curves.csv", new Blob([csv], { type: "text/csv" }));
  };

  const exportPng = async () => {
    if (!plotRef.current) return;

    try {
      const plotlyModule = await import("plotly.js-dist-min");
      const plotly = (plotlyModule as any).default ?? plotlyModule;
      const graph = plotRef.current.el ?? plotRef.current.graphDiv;
      if (!graph) throw new Error("Plot is not ready.");

      const dataUrl = await plotly.toImage(graph, {
        format: "png",
        width: 1600,
        height: 920,
        scale: 2,
      });
      const response = await fetch(dataUrl);
      const blob = await response.blob();
      downloadBlob("interpolation-studio-premium.png", blob);
    } catch {
      // Export is best-effort; a failed image render should not break the studio.
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-[var(--background)] text-[var(--foreground)]">
      <div className="pointer-events-none absolute inset-0 opacity-80">
        <div className="hero-aurora absolute left-[-12%] top-[-12%] h-[32rem] w-[32rem] rounded-full" />
        <div className="hero-aurora hero-aurora--secondary absolute right-[-10%] top-[20%] h-[28rem] w-[28rem] rounded-full" />
        <div className="hero-grid absolute inset-0" />
      </div>

      <div className="relative mx-auto flex min-h-screen w-full max-w-[1600px] flex-col px-4 pb-16 pt-4 sm:px-6 lg:px-8">
        <motion.header
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: "easeOut" }}
          className="rounded-[32px] border border-white/10 bg-[var(--panel)] px-5 py-5 shadow-[0_20px_90px_rgba(15,23,42,0.12)] backdrop-blur-xl"
        >
          <div className="flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between">
            <div className="max-w-3xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.26em] text-[var(--muted-strong)]">
                Labib Hasan
              </div>
              <h1 className="mt-4 max-w-4xl text-4xl font-semibold tracking-[-0.06em] text-[var(--foreground)] sm:text-5xl lg:text-6xl">
                Interpolation Studio, rebuilt as a sharper analysis cockpit.
              </h1>
              <p className="mt-4 max-w-2xl text-sm leading-7 text-[var(--muted)] sm:text-base">
                Compare algorithms live, benchmark against curated reference curves, inspect
                validation error, preview predictions at any x, and export presentation-ready
                charts in one place.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 xl:w-[420px]">
              <div className="rounded-[26px] border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
                <div className="text-[11px] uppercase tracking-[0.24em] text-[var(--muted-strong)]">
                  Current dataset
                </div>
                <div className="mt-3 text-xl font-semibold tracking-[-0.04em] text-[var(--foreground)]">{scenario.name}</div>
                <div className="mt-2 text-sm text-[var(--muted)]">{scenario.signature}</div>
              </div>
              <div className="rounded-[26px] border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
                <div className="text-[11px] uppercase tracking-[0.24em] text-[var(--muted-strong)]">
                  Active curves
                </div>
                <div className="mt-3 text-xl font-semibold tracking-[-0.04em] text-[var(--foreground)]">
                  {analysis.algorithms.filter((entry) => entry.status === "ready").length}
                </div>
                <div className="mt-2 text-sm text-[var(--muted)]">
                  {compareMode ? "comparison mode on" : "single-algorithm focus"}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-2">
              {[
                {
                  label: analysis.summary ? `${analysis.summary.count} points loaded` : "waiting for points",
                },
                {
                  label: analysis.uniformSpacing.uniform
                    ? `uniform spacing${analysis.uniformSpacing.step !== null ? `: ${formatMetric(analysis.uniformSpacing.step, 3)}` : ""}`
                    : "irregular spacing detected",
                },
                { label: `trend: ${analysis.trend}` },
                {
                  label:
                    analysis.bestKey
                      ? `best current score: ${
                          ALGORITHM_CATALOG.find((entry) => entry.key === analysis.bestKey)?.label
                        }`
                      : "no benchmark winner yet",
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-full border border-white/10 bg-white/5 px-3 py-2 text-xs text-[var(--foreground)] backdrop-blur-sm"
                >
                  {item.label}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => setTheme("light")}
                className={cx(
                  "rounded-full px-4 py-2 text-sm font-medium transition",
                  theme === "light"
                    ? "bg-slate-950 text-white shadow-lg"
                    : "bg-white/10 text-[var(--foreground)] hover:bg-white/20 backdrop-blur-sm"
                )}
              >
                Light
              </button>
              <button
                onClick={() => setTheme("dark")}
                className={cx(
                  "rounded-full px-4 py-2 text-sm font-medium transition",
                  theme === "dark"
                    ? "bg-white text-slate-950 shadow-lg"
                    : "bg-white/10 text-[var(--foreground)] hover:bg-white/20 backdrop-blur-sm"
                )}
              >
                Dark
              </button>
              <button
                onClick={exportJson}
                className="rounded-full bg-[var(--accent-strong)] px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-cyan-500/20 transition hover:translate-y-[-1px]"
              >
                Export JSON
              </button>
            </div>
          </div>
        </motion.header>

        <main className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-[1.04fr_1.48fr_0.96fr]">
          <motion.div
            initial={{ opacity: 0, x: -18 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.45, ease: "easeOut", delay: 0.05 }}
            className="flex flex-col gap-5"
          >
            <SectionCard
              eyebrow="Scenario"
              title="Dataset presets"
              actions={
                <div className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-[var(--muted)] backdrop-blur-sm">
                  {isPending ? "refreshing..." : "ready"}
                </div>
              }
            >
              <div className="space-y-3">
                {DATASET_SCENARIOS.map((entry) => (
                  <button
                    key={entry.id}
                    onClick={() => applyScenario(entry.id)}
                    className={cx(
                      "w-full rounded-[24px] border px-4 py-4 text-left transition",
                      entry.id === selectedScenarioId
                        ? "border-[var(--accent-strong)] bg-[var(--panel-strong)] shadow-[0_18px_50px_rgba(8,145,178,0.18)]"
                        : "border-white/10 bg-white/5 hover:bg-white/10 backdrop-blur-sm"
                    )}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold tracking-[-0.03em] text-[var(--foreground)]">{entry.name}</div>
                        <div className="mt-1 text-xs uppercase tracking-[0.2em] text-[var(--muted-strong)]">
                          {entry.signature}
                        </div>
                      </div>
                      <div className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] text-[var(--muted)]">
                        {entry.points.length} pts
                      </div>
                    </div>
                    <p className="mt-3 text-sm leading-6 text-[var(--muted)]">{entry.description}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {entry.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-[var(--foreground)]"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </button>
                ))}
              </div>
            </SectionCard>

            <SectionCard eyebrow="Input" title="Source points">
              <div className="space-y-4">
                <div className="rounded-[24px] border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
                  <div className="flex items-center justify-between gap-3">
                    <label className="text-sm font-semibold text-[var(--foreground)]">Primary dataset</label>
                    <div className="text-xs text-[var(--muted)]">
                      {parsedInputPoints.length} valid rows parsed
                    </div>
                  </div>
                  <textarea
                    value={pointsText}
                    onChange={(event) => setPointsText(event.target.value)}
                    rows={10}
                    className="mt-3 w-full resize-none rounded-[18px] border border-white/10 bg-white/5 px-4 py-3 text-sm text-[var(--foreground)] outline-none ring-0 transition placeholder:text-[var(--muted)] focus:border-[var(--accent-strong)]"
                    placeholder="0,0&#10;1,1&#10;2,4"
                  />
                  {inputError ? (
                    <div className="mt-3 text-xs font-medium text-rose-400">{inputError}</div>
                  ) : null}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="rounded-[22px] border border-dashed border-white/10 bg-white/5 px-4 py-3 text-sm text-[var(--muted)] transition hover:bg-white/10 backdrop-blur-sm">
                    Import CSV
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      className="mt-2 block w-full text-xs text-[var(--foreground)]"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (!file) return;

                        readUploadedFile(
                          file,
                          (text) => {
                            const parsed = parsePointRows(text);
                            if (parsed.length < 2) {
                              setInputError("CSV needs at least two valid numeric rows.");
                              return;
                            }
                            setInputError(null);
                            setPointsText(pointsToText(parsed));
                          },
                          setInputError
                        );
                      }}
                    />
                  </label>
                  <button
                    onClick={() => {
                      setPointsText(pointsToText(scenario.points));
                      setInputError(null);
                    }}
                    className="rounded-[22px] border border-white/10 bg-white/5 px-4 py-3 text-sm font-medium text-[var(--foreground)] transition hover:bg-white/10 backdrop-blur-sm"
                  >
                    Restore scenario points
                  </button>
                </div>
              </div>
            </SectionCard>

            <SectionCard eyebrow="Validation" title="Benchmark points">
              <div className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => {
                      setUsePresetValidation(true);
                      setValidationText(pointsToText(scenario.validationPoints));
                    }}
                    className="rounded-full border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-[var(--foreground)] transition hover:bg-white/10 backdrop-blur-sm"
                  >
                    Use scenario validation
                  </button>
                  <button
                    onClick={() => {
                      setUsePresetValidation(false);
                      setValidationText("");
                    }}
                    className="rounded-full border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-[var(--foreground)] transition hover:bg-white/10 backdrop-blur-sm"
                  >
                    Clear validation
                  </button>
                </div>

                <div className="rounded-[24px] border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
                  <div className="flex items-center justify-between gap-3">
                    <label className="text-sm font-semibold text-[var(--foreground)]">Validation rows</label>
                    <div className="text-xs text-[var(--muted)]">
                      {parsedValidationPoints.length} parsed
                    </div>
                  </div>
                  <textarea
                    value={validationText}
                    onChange={(event) => {
                      setUsePresetValidation(false);
                      setValidationText(event.target.value);
                    }}
                    rows={7}
                    className="mt-3 w-full resize-none rounded-[18px] border border-white/10 bg-white/5 px-4 py-3 text-sm text-[var(--foreground)] outline-none transition focus:border-[var(--accent-strong)]"
                    placeholder="Optional validation set"
                  />
                  {validationError ? (
                    <div className="mt-3 text-xs font-medium text-rose-400">{validationError}</div>
                  ) : null}
                </div>

                <label className="rounded-[22px] border border-dashed border-white/10 bg-white/5 px-4 py-3 text-sm text-[var(--muted)] transition hover:bg-white/10 backdrop-blur-sm">
                  Import validation CSV
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="mt-2 block w-full text-xs text-[var(--foreground)]"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (!file) return;

                      readUploadedFile(
                        file,
                        (text) => {
                          const parsed = parsePointRows(text);
                          if (parsed.length < 2) {
                            setValidationError("Validation CSV needs at least two valid rows.");
                            return;
                          }
                          setValidationError(null);
                          setUsePresetValidation(false);
                          setValidationText(pointsToText(parsed));
                        },
                        setValidationError
                      );
                    }}
                  />
                </label>
              </div>
            </SectionCard>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: "easeOut", delay: 0.12 }}
            className="flex flex-col gap-5"
          >
            <SectionCard
              eyebrow="Workbench"
              title="Premium interpolation canvas"
              actions={
                <div className="flex gap-2">
                  <button
                    onClick={exportPng}
                    disabled={!analysis.algorithms.some((entry) => entry.status === "ready")}
                    className="rounded-full bg-[var(--foreground)] px-4 py-2 text-xs font-semibold text-[var(--background)] transition hover:translate-y-[-1px] disabled:opacity-40"
                  >
                    Export PNG
                  </button>
                  <button
                    onClick={exportCsv}
                    disabled={!analysis.algorithms.some((entry) => entry.status === "ready")}
                    className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold text-[var(--foreground)] transition hover:bg-white/10 disabled:opacity-40 backdrop-blur-sm"
                  >
                    Export CSV
                  </button>
                </div>
              }
            >
              <div className="rounded-[28px] border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(34,211,238,0.08),transparent_35%),radial-gradient(circle_at_top_right,rgba(251,191,36,0.06),transparent_28%),rgba(255,255,255,0.03)] p-3 backdrop-blur-sm">
                <div className="h-[420px] rounded-[22px] bg-[rgba(255,255,255,0.03)] p-2">
                  {analysis.error ? (
                    <div className="flex h-full items-center justify-center rounded-[18px] border border-dashed border-white/10 bg-white/5 px-6 text-center text-sm text-rose-400">
                      {analysis.error}
                    </div>
                  ) : (
                    <Plot
                      ref={plotRef}
                      data={chartData}
                      layout={{
                        autosize: true,
                        paper_bgcolor: plotTheme.paper,
                        plot_bgcolor: plotTheme.paper,
                        font: {
                          color: plotTheme.fontColor,
                          family: "var(--font-sans)",
                        },
                        margin: { l: 52, r: 24, t: 24, b: 46 },
                        legend: {
                          orientation: "h",
                          y: -0.18,
                          x: 0,
                        },
                        xaxis: {
                          title: { text: "x" },
                          gridcolor: plotTheme.gridColor,
                          zeroline: false,
                        },
                        yaxis: {
                          title: { text: "y" },
                          gridcolor: plotTheme.gridColor,
                          zeroline: false,
                        },
                      }}
                      config={{
                        responsive: true,
                        displaylogo: false,
                        displayModeBar: false,
                      }}
                      useResizeHandler
                      style={{ width: "100%", height: "100%" }}
                    />
                  )}
                </div>
              </div>

              <div className="mt-4 grid gap-3 md:grid-cols-4">
                {[
                  {
                    label: "Domain",
                    value: analysis.summary
                      ? `${formatMetric(analysis.summary.minX, 2)} to ${formatMetric(analysis.summary.maxX, 2)}`
                      : "n/a",
                  },
                  {
                    label: "Grid density",
                    value: `${analysis.xGrid.length} samples`,
                  },
                  {
                    label: "Reference",
                    value: showReferenceCurve ? scenario.referenceLabel : "hidden",
                  },
                  {
                    label: "Validation",
                    value:
                      analysis.validationPoints.length > 0
                        ? `${analysis.validationPoints.length} points`
                        : "none",
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="rounded-[22px] border border-white/10 bg-white/5 px-4 py-4 backdrop-blur-sm"
                  >
                    <div className="text-[11px] uppercase tracking-[0.22em] text-[var(--muted-strong)]">
                      {item.label}
                    </div>
                    <div className="mt-2 text-sm font-semibold text-[var(--foreground)]">
                      {item.value}
                    </div>
                  </div>
                ))}
              </div>
            </SectionCard>

            <SectionCard eyebrow="Ranking" title="Algorithm scorecard">
              <div className="space-y-3">
                {analysis.algorithms.length === 0 ? (
                  <div className="rounded-[22px] border border-dashed border-white/10 bg-white/5 px-4 py-5 text-sm text-[var(--muted)] backdrop-blur-sm">
                    Add at least two distinct points to unlock comparisons.
                  </div>
                ) : (
                  analysis.algorithms.map((entry) => {
                    const winner = analysis.bestKey === entry.key;
                    return (
                      <div
                        key={entry.key}
                        className={cx(
                          "rounded-[24px] border px-4 py-4 transition backdrop-blur-sm",
                          winner
                            ? "border-[var(--accent-strong)] bg-[var(--panel-strong)] shadow-[0_18px_44px_rgba(14,165,233,0.18)]"
                            : "border-white/10 bg-white/5"
                        )}
                      >
                        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                          <div className="max-w-md">
                            <div className="flex flex-wrap items-center gap-2">
                              <div
                                className="h-3 w-3 rounded-full"
                                style={{ backgroundColor: entry.accent }}
                              />
                              <h3 className="text-base font-semibold tracking-[-0.03em] text-[var(--foreground)]">
                                {entry.label}
                              </h3>
                              {winner ? (
                                <span className="rounded-full bg-[var(--foreground)] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--background)]">
                                  best score
                                </span>
                              ) : null}
                            </div>

                            <div className="mt-2 text-sm text-[var(--muted)]">
                              {
                                ALGORITHM_CATALOG.find((catalogEntry) => catalogEntry.key === entry.key)
                                  ?.hint
                              }
                            </div>

                            {entry.status === "error" ? (
                              <div className="mt-3 text-sm font-medium text-rose-400">{entry.error}</div>
                            ) : (
                              <>
                                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                                  <div className="rounded-[18px] bg-white/5 px-3 py-3 text-sm backdrop-blur-sm">
                                    <div className="text-[11px] uppercase tracking-[0.18em] text-[var(--muted-strong)]">
                                      input RMSE
                                    </div>
                                    <div className="mt-1 font-semibold text-[var(--foreground)]">
                                      {formatMetric(entry.inputRmse, 5)}
                                    </div>
                                  </div>
                                  <div className="rounded-[18px] bg-white/5 px-3 py-3 text-sm backdrop-blur-sm">
                                    <div className="text-[11px] uppercase tracking-[0.18em] text-[var(--muted-strong)]">
                                      benchmark RMSE
                                    </div>
                                    <div className="mt-1 font-semibold text-[var(--foreground)]">
                                      {formatMetric(entry.benchmarkRmse, 5)}
                                    </div>
                                  </div>
                                  <div className="rounded-[18px] bg-white/5 px-3 py-3 text-sm backdrop-blur-sm">
                                    <div className="text-[11px] uppercase tracking-[0.18em] text-[var(--muted-strong)]">
                                      validation RMSE
                                    </div>
                                    <div className="mt-1 font-semibold text-[var(--foreground)]">
                                      {formatMetric(entry.validationRmse, 5)}
                                    </div>
                                  </div>
                                  <div className="rounded-[18px] bg-white/5 px-3 py-3 text-sm backdrop-blur-sm">
                                    <div className="text-[11px] uppercase tracking-[0.18em] text-[var(--muted-strong)]">
                                      holdout RMSE
                                    </div>
                                    <div className="mt-1 font-semibold text-[var(--foreground)]">
                                      {formatMetric(entry.holdoutRmse, 5)}
                                    </div>
                                  </div>
                                </div>

                                <div className="mt-3 grid gap-2 md:grid-cols-[1fr_auto]">
                                  <div className="rounded-[18px] bg-white/5 px-3 py-3 text-xs text-[var(--muted)] backdrop-blur-sm">
                                    {entry.coefficientPreview ?? "No coefficient preview for this method."}
                                  </div>
                                  <div className="rounded-[18px] bg-white/5 px-3 py-3 text-right text-sm font-semibold text-[var(--foreground)] backdrop-blur-sm">
                                    smoothness {formatMetric(entry.smoothness, 5)}
                                  </div>
                                </div>
                              </>
                            )}
                          </div>

                          <div className="w-full max-w-[280px] rounded-[22px] border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
                            <div className="text-[11px] uppercase tracking-[0.22em] text-[var(--muted-strong)]">
                              Best use case
                            </div>
                            <div className="mt-2 text-sm text-[var(--foreground)]">
                              {
                                ALGORITHM_CATALOG.find((catalogEntry) => catalogEntry.key === entry.key)
                                  ?.idealFor
                              }
                            </div>
                            <div className="mt-4 text-[11px] uppercase tracking-[0.22em] text-[var(--muted-strong)]">
                              Watchout
                            </div>
                            <div className="mt-2 text-sm text-[var(--muted)]">
                              {
                                ALGORITHM_CATALOG.find((catalogEntry) => catalogEntry.key === entry.key)
                                  ?.caution
                              }
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </SectionCard>

            <SectionCard eyebrow="Output" title="Curve sample table">
              <div className="overflow-hidden rounded-[24px] border border-white/10 bg-white/5 backdrop-blur-sm">
                <div className="overflow-x-auto">
                  <table className="min-w-full text-left text-sm">
                    <thead className="bg-white/5 text-[11px] uppercase tracking-[0.18em] text-[var(--muted-strong)]">
                      <tr>
                        <th className="px-4 py-3 font-medium">x</th>
                        {analysis.algorithms
                          .filter((entry) => entry.status === "ready")
                          .map((entry) => (
                            <th key={entry.key} className="px-4 py-3 font-medium">
                              {entry.label}
                            </th>
                          ))}
                        {showReferenceCurve ? (
                          <th className="px-4 py-3 font-medium">reference</th>
                        ) : null}
                      </tr>
                    </thead>
                    <tbody>
                      {sampleRows.map((row) => (
                        <tr key={row.x} className="border-t border-white/10">
                          <td className="px-4 py-3 font-medium text-[var(--foreground)]">{formatMetric(row.x, 3)}</td>
                          {row.values.map((value) => (
                            <td key={`${row.x}-${value.key}`} className="px-4 py-3 text-[var(--muted)]">
                              {formatMetric(value.value, 5)}
                            </td>
                          ))}
                          {showReferenceCurve ? (
                            <td className="px-4 py-3 text-[var(--muted)]">
                              {formatMetric(row.reference, 5)}
                            </td>
                          ) : null}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </SectionCard>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, x: 18 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.45, ease: "easeOut", delay: 0.18 }}
            className="flex flex-col gap-5"
          >
            <SectionCard eyebrow="Controls" title="Algorithm mix">
              <div className="space-y-4">
                <div className="flex gap-2 rounded-full bg-white/5 p-1 backdrop-blur-sm">
                  <button
                    onClick={() => setCompareMode(false)}
                    className={cx(
                      "flex-1 rounded-full px-4 py-2 text-sm font-medium transition",
                      !compareMode ? "bg-[var(--foreground)] text-[var(--background)]" : "text-[var(--foreground)]"
                    )}
                  >
                    Focus mode
                  </button>
                  <button
                    onClick={() => setCompareMode(true)}
                    className={cx(
                      "flex-1 rounded-full px-4 py-2 text-sm font-medium transition",
                      compareMode ? "bg-[var(--foreground)] text-[var(--background)]" : "text-[var(--foreground)]"
                    )}
                  >
                    Compare mode
                  </button>
                </div>

                <div className="rounded-[24px] border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
                  <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--muted-strong)]">
                    Primary algorithm
                  </label>
                  <select
                    value={primaryAlgorithm}
                    onChange={(event) =>
                      setPrimaryAlgorithm(event.target.value as InterpolationAlgorithmKey)
                    }
                    className="mt-3 w-full rounded-[18px] border border-white/10 bg-white/5 px-4 py-3 text-sm text-[var(--foreground)] outline-none transition focus:border-[var(--accent-strong)]"
                  >
                    {ALGORITHM_CATALOG.map((entry) => (
                      <option key={entry.key} value={entry.key}>
                        {entry.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  {ALGORITHM_CATALOG.map((entry) => (
                    <label
                      key={entry.key}
                      className={cx(
                        "flex cursor-pointer items-start gap-3 rounded-[22px] border px-4 py-3 transition backdrop-blur-sm",
                        activeAlgorithms.includes(entry.key)
                          ? "border-[var(--accent-strong)] bg-[var(--panel-strong)]"
                          : "border-white/10 bg-white/5 hover:bg-white/10"
                      )}
                    >
                      <input
                        type={compareMode ? "checkbox" : "radio"}
                        name="algorithm-select"
                        checked={activeAlgorithms.includes(entry.key)}
                        onChange={() => {
                          if (compareMode) {
                            toggleAlgorithm(entry.key);
                          } else {
                            setPrimaryAlgorithm(entry.key);
                          }
                        }}
                        className="mt-1 accent-[var(--accent-strong)]"
                      />
                      <div>
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: entry.accent }}
                          />
                          <span className="text-sm font-semibold text-[var(--foreground)]">{entry.label}</span>
                        </div>
                        <div className="mt-1 text-sm text-[var(--muted)]">{entry.hint}</div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            </SectionCard>

            <SectionCard eyebrow="Controls" title="Grid and benchmark tuning">
              <div className="space-y-4">
                <div className="rounded-[24px] border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
                  <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--muted-strong)]">
                    Polynomial degree
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, parsedInputPoints.length - 1)}
                    value={degree}
                    onChange={(event) => setDegree(Number(event.target.value))}
                    className="mt-3 w-full rounded-[18px] border border-white/10 bg-white/5 px-4 py-3 text-sm text-[var(--foreground)] outline-none transition focus:border-[var(--accent-strong)]"
                  />
                </div>
                <div className="rounded-[24px] border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
                  <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--muted-strong)]">
                    x-grid step
                  </label>
                  <input
                    type="number"
                    min={0.01}
                    step={0.01}
                    value={gridStep}
                    onChange={(event) => setGridStep(Number(event.target.value))}
                    className="mt-3 w-full rounded-[18px] border border-white/10 bg-white/5 px-4 py-3 text-sm text-[var(--foreground)] outline-none transition focus:border-[var(--accent-strong)]"
                  />
                </div>
                <div className="rounded-[24px] border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
                  <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--muted-strong)]">
                    x-grid padding
                  </label>
                  <input
                    type="number"
                    step={0.1}
                    value={padding}
                    onChange={(event) => setPadding(Number(event.target.value))}
                    className="mt-3 w-full rounded-[18px] border border-white/10 bg-white/5 px-4 py-3 text-sm text-[var(--foreground)] outline-none transition focus:border-[var(--accent-strong)]"
                  />
                </div>

                <div className="grid gap-3">
                  <label className="flex items-center justify-between rounded-[22px] border border-white/10 bg-white/5 px-4 py-3 text-sm text-[var(--foreground)] backdrop-blur-sm">
                    <span>Show reference curve</span>
                    <input
                      type="checkbox"
                      checked={showReferenceCurve}
                      onChange={(event) => setShowReferenceCurve(event.target.checked)}
                      className="accent-[var(--accent-strong)]"
                    />
                  </label>
                  <label className="flex items-center justify-between rounded-[22px] border border-white/10 bg-white/5 px-4 py-3 text-sm text-[var(--foreground)] backdrop-blur-sm">
                    <span>Show validation points</span>
                    <input
                      type="checkbox"
                      checked={showValidationPoints}
                      onChange={(event) => setShowValidationPoints(event.target.checked)}
                      className="accent-[var(--accent-strong)]"
                    />
                  </label>
                  <label className="flex items-center justify-between rounded-[22px] border border-white/10 bg-white/5 px-4 py-3 text-sm text-[var(--foreground)] backdrop-blur-sm">
                    <span>Preset validation loaded</span>
                    <input
                      type="checkbox"
                      checked={usePresetValidation}
                      onChange={(event) => {
                        const checked = event.target.checked;
                        setUsePresetValidation(checked);
                        if (checked) {
                          setValidationText(pointsToText(scenario.validationPoints));
                        }
                      }}
                      className="accent-[var(--accent-strong)]"
                    />
                  </label>
                </div>
              </div>
            </SectionCard>

            <SectionCard eyebrow="Lookup" title="Point prediction">
              <div className="rounded-[24px] border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
                <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--muted-strong)]">
                  Evaluate x
                </label>
                <input
                  type="number"
                  step={0.1}
                  value={predictionX}
                  onChange={(event) => setPredictionX(event.target.value)}
                  className="mt-3 w-full rounded-[18px] border border-white/10 bg-white/5 px-4 py-3 text-sm text-[var(--foreground)] outline-none transition focus:border-[var(--accent-strong)]"
                />
              </div>

              <div className="mt-4 space-y-2">
                <AnimatePresence initial={false}>
                  {analysis.algorithms.map((entry) => (
                    <motion.div
                      key={entry.key}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      className="rounded-[22px] border border-white/10 bg-white/5 px-4 py-3 backdrop-blur-sm"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: entry.accent }}
                          />
                          <span className="text-sm font-semibold text-[var(--foreground)]">{entry.label}</span>
                        </div>
                        <span className="text-sm text-[var(--muted)]">
                          {entry.status === "ready"
                            ? formatMetric(entry.queryValue, 6)
                            : "unavailable"}
                        </span>
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
            </SectionCard>

            <SectionCard eyebrow="Insight" title="Diagnostics">
              <div className="grid gap-3">
                {[
                  {
                    title: "Spacing",
                    body: analysis.uniformSpacing.uniform
                      ? `Uniform step detected${analysis.uniformSpacing.step !== null ? ` at ${formatMetric(analysis.uniformSpacing.step, 4)}` : ""}. Newton forward/backward stay eligible.`
                      : "Irregular x spacing means forward and backward Newton methods may fail or be less suitable.",
                  },
                  {
                    title: "Trend profile",
                    body: `The current dataset reads as ${analysis.trend}. This helps decide whether smooth global models or local segments are a better fit.`,
                  },
                  {
                    title: "Reference benchmark",
                    body: showReferenceCurve
                      ? `Using ${scenario.referenceLabel} as a dense reference curve for current scoring.`
                      : "Reference benchmarking is hidden, so current ranking falls back to validation and holdout signals.",
                  },
                  {
                    title: "Primary formula",
                    body:
                      ALGORITHM_CATALOG.find((entry) => entry.key === primaryAlgorithm)?.formula ??
                      "Select an algorithm to inspect its formulation.",
                  },
                ].map((item) => (
                  <div
                    key={item.title}
                    className="rounded-[22px] border border-white/10 bg-white/5 px-4 py-4 backdrop-blur-sm"
                  >
                    <div className="text-sm font-semibold text-[var(--foreground)]">{item.title}</div>
                    <div className="mt-2 text-sm leading-6 text-[var(--muted)]">{item.body}</div>
                  </div>
                ))}
              </div>
            </SectionCard>

            <SectionCard eyebrow="Primary" title="Focused algorithm detail">
              <div className="rounded-[24px] border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
                <div className="text-[11px] uppercase tracking-[0.22em] text-[var(--muted-strong)]">
                  Selected formula
                </div>
                <div className="mt-2 rounded-[18px] bg-[var(--foreground)] px-4 py-4 font-mono text-sm text-[var(--background)]">
                  {ALGORITHM_CATALOG.find((entry) => entry.key === primaryAlgorithm)?.formula}
                </div>
                <div className="mt-4 text-[11px] uppercase tracking-[0.22em] text-[var(--muted-strong)]">
                  Solver notes
                </div>
                <div className="mt-2 text-sm leading-6 text-[var(--muted)]">
                  {primaryResult?.status === "ready"
                    ? primaryResult.coefficientPreview ??
                      "This method does not expose a compact coefficient preview in the current view."
                    : primaryResult?.error ?? "Awaiting a solvable dataset."}
                </div>
              </div>
            </SectionCard>
          </motion.div>
        </main>
      </div>
    </div>
  );
}