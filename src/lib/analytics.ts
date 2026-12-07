export interface ColumnProfile {
  name: string;
  inferredType: 'numeric' | 'categorical';
  totalCount: number;
  missingCount: number;
  missingPct: number;
  uniqueCount: number;
  mean: number | null;
  std: number | null;
  min: number | null;
  max: number | null;
  median: number | null;
  outlierCount: number;
  topValues: Array<{ value: string; count: number }>;
}

export interface DatasetProfile {
  rowCount: number;
  columnCount: number;
  duplicateRows: number;
  columns: ColumnProfile[];
  correlations: Array<{ colA: string; colB: string; r: number }>;
}

export type CleaningRule =
  | 'drop_duplicates'
  | 'impute_numeric_median'
  | 'impute_categorical_mode'
  | 'cap_iqr_outliers';

export interface CleaningResult {
  rows: Record<string, unknown>[];
  log: string[];
  removedDuplicates: number;
  imputedCells: number;
  cappedOutliers: number;
}

export interface MLTrainInput {
  rows: Record<string, unknown>[];
  targetColumn: string;
  featureColumns: string[];
  taskType: 'regression' | 'classification';
  testSplitRatio?: number;
}

export interface MLTrainResult {
  success: boolean;
  reason?: string;
  algorithm: string;
  trainSize: number;
  testSize: number;
  metrics: Record<string, number | string>;
  featureWeights: Array<{ feature: string; weight: number }>;
  predictionsSample: Array<{ actual: number; predicted: number }>;
  trainingLogs: string[];
  limitations: string;
}

function isMissing(val: unknown): boolean {
  return val === null || val === undefined || val === '' || (typeof val === 'number' && Number.isNaN(val));
}

function toNumeric(val: unknown): number | null {
  if (isMissing(val)) return null;
  const n = typeof val === 'number' ? val : Number(String(val).trim());
  return Number.isFinite(n) ? n : null;
}

export function parseCsvText(csvText: string): { columns: string[]; rows: Record<string, unknown>[] } {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 2) {
    throw new Error('CSV must include a header row and at least one data row.');
  }

  const splitLine = (line: string): string[] => {
    const out: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        out.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    out.push(current.trim());
    return out;
  };

  const columns = splitLine(lines[0]).map((c, idx) => c || `col_${idx + 1}`);
  const rows: Record<string, unknown>[] = [];
  for (let r = 1; r < lines.length; r++) {
    const cells = splitLine(lines[r]);
    const row: Record<string, unknown> = {};
    columns.forEach((col, i) => {
      const raw = cells[i] ?? '';
      if (raw === '' || raw.toLowerCase() === 'null' || raw.toLowerCase() === 'na') {
        row[col] = null;
      } else {
        const num = Number(raw);
        row[col] = Number.isFinite(num) && raw !== '' ? num : raw;
      }
    });
    rows.push(row);
  }
  return { columns, rows };
}

export function profileDataset(columns: string[], rows: Record<string, unknown>[]): DatasetProfile {
  const seen = new Set<string>();
  let duplicateRows = 0;
  for (const row of rows) {
    const key = JSON.stringify(columns.map((c) => row[c] ?? null));
    if (seen.has(key)) duplicateRows++;
    else seen.add(key);
  }

  const profiles: ColumnProfile[] = columns.map((col) => {
    const values = rows.map((r) => r[col]);
    const nonMissing = values.filter((v) => !isMissing(v));
    const missingCount = values.length - nonMissing.length;
    const nums = nonMissing.map(toNumeric).filter((v): v is number => v !== null);
    const isNumeric = nonMissing.length > 0 && nums.length / nonMissing.length >= 0.8;

    const freq = new Map<string, number>();
    for (const v of nonMissing) {
      const s = String(v);
      freq.set(s, (freq.get(s) ?? 0) + 1);
    }
    const topValues = Array.from(freq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([value, count]) => ({ value, count }));

    if (isNumeric && nums.length > 0) {
      const sorted = [...nums].sort((a, b) => a - b);
      const mean = nums.reduce((acc, v) => acc + v, 0) / nums.length;
      const variance = nums.reduce((acc, v) => acc + (v - mean) ** 2, 0) / nums.length;
      const std = Math.sqrt(variance);
      const mid = Math.floor(sorted.length / 2);
      const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
      const q1 = sorted[Math.floor(sorted.length * 0.25)];
      const q3 = sorted[Math.floor(sorted.length * 0.75)];
      const iqr = q3 - q1;
      const lower = q1 - 1.5 * iqr;
      const upper = q3 + 1.5 * iqr;
      const outlierCount = iqr > 0 ? nums.filter((n) => n < lower || n > upper).length : 0;

      return {
        name: col,
        inferredType: 'numeric',
        totalCount: rows.length,
        missingCount,
        missingPct: rows.length ? Math.round((missingCount / rows.length) * 1000) / 10 : 0,
        uniqueCount: freq.size,
        mean: Math.round(mean * 100) / 100,
        std: Math.round(std * 100) / 100,
        min: sorted[0],
        max: sorted[sorted.length - 1],
        median: Math.round(median * 100) / 100,
        outlierCount,
        topValues,
      };
    }

    return {
      name: col,
      inferredType: 'categorical',
      totalCount: rows.length,
      missingCount,
      missingPct: rows.length ? Math.round((missingCount / rows.length) * 1000) / 10 : 0,
      uniqueCount: freq.size,
      mean: null,
      std: null,
      min: null,
      max: null,
      median: null,
      outlierCount: 0,
      topValues,
    };
  });

  const numericCols = profiles.filter((p) => p.inferredType === 'numeric').map((p) => p.name);
  const correlations: Array<{ colA: string; colB: string; r: number }> = [];
  for (let i = 0; i < numericCols.length; i++) {
    for (let j = i + 1; j < numericCols.length; j++) {
      const colA = numericCols[i];
      const colB = numericCols[j];
      const pairs: Array<[number, number]> = [];
      for (const row of rows) {
        const a = toNumeric(row[colA]);
        const b = toNumeric(row[colB]);
        if (a !== null && b !== null) pairs.push([a, b]);
      }
      if (pairs.length >= 3) {
        const meanA = pairs.reduce((s, p) => s + p[0], 0) / pairs.length;
        const meanB = pairs.reduce((s, p) => s + p[1], 0) / pairs.length;
        let num = 0;
        let denA = 0;
        let denB = 0;
        for (const [a, b] of pairs) {
          const da = a - meanA;
          const db = b - meanB;
          num += da * db;
          denA += da * da;
          denB += db * db;
        }
        const den = Math.sqrt(denA * denB);
        const r = den > 0 ? Math.round((num / den) * 1000) / 1000 : 0;
        correlations.push({ colA, colB, r });
      }
    }
  }

  return {
    rowCount: rows.length,
    columnCount: columns.length,
    duplicateRows,
    columns: profiles,
    correlations,
  };
}

const ENTITY_NAME_REGEX =
  /^(id|uuid|code|key|name|title|district|ward|entity|segment|asset|project|contractor|inspector|owner|email|notes|status)$/i;
const ENTITY_SUFFIX_REGEX = /(_id|_code|_name|_label|_key|_date|_at|_year|_status)$/i;

export function classifyColumnTrainability(
  col: ColumnProfile
): { trainable: boolean; reason: string | null } {
  if (col.inferredType !== 'numeric') {
    return { trainable: false, reason: 'Entity / Text' };
  }
  if (ENTITY_NAME_REGEX.test(col.name.trim()) || ENTITY_SUFFIX_REGEX.test(col.name.trim())) {
    return { trainable: false, reason: 'Entity / Identifier' };
  }
  if (col.uniqueCount <= 1) {
    return { trainable: false, reason: 'Zero Variance' };
  }
  return { trainable: true, reason: null };
}

export function getTrainableColumns(
  columns: string[],
  rows: Record<string, unknown>[]
): {
  trainable: ColumnProfile[];
  excluded: Array<{ name: string; reason: string }>;
} {
  const profile = profileDataset(columns, rows);
  const trainable: ColumnProfile[] = [];
  const excluded: Array<{ name: string; reason: string }> = [];

  for (const col of profile.columns) {
    const check = classifyColumnTrainability(col);
    if (check.trainable) {
      trainable.push(col);
    } else {
      excluded.push({ name: col.name, reason: check.reason ?? 'Non-trainable' });
    }
  }
  return { trainable, excluded };
}

export function cleanDataset(
  columns: string[],
  inputRows: Record<string, unknown>[],
  rules: CleaningRule[]
): CleaningResult {
  let rows = inputRows.map((r) => ({ ...r }));
  const log: string[] = [];
  let removedDuplicates = 0;
  let imputedCells = 0;
  let cappedOutliers = 0;

  if (rules.includes('drop_duplicates')) {
    const seen = new Set<string>();
    const deduped: Record<string, unknown>[] = [];
    for (const row of rows) {
      const key = JSON.stringify(columns.map((c) => row[c] ?? null));
      if (seen.has(key)) {
        removedDuplicates++;
      } else {
        seen.add(key);
        deduped.push(row);
      }
    }
    rows = deduped;
    log.push(`Removed ${removedDuplicates} exact duplicate rows.`);
  }

  const profile = profileDataset(columns, rows);

  if (rules.includes('impute_numeric_median')) {
    for (const col of profile.columns) {
      if (col.inferredType === 'numeric' && col.median !== null && col.missingCount > 0) {
        let count = 0;
        for (const row of rows) {
          if (isMissing(row[col.name])) {
            row[col.name] = col.median;
            count++;
            imputedCells++;
          }
        }
        if (count > 0) {
          log.push(`Imputed ${count} missing cells in "${col.name}" with median (${col.median}) [marked imputed].`);
        }
      }
    }
  }

  if (rules.includes('impute_categorical_mode')) {
    for (const col of profile.columns) {
      if (col.inferredType === 'categorical' && col.topValues.length > 0 && col.missingCount > 0) {
        const modeVal = col.topValues[0].value;
        let count = 0;
        for (const row of rows) {
          if (isMissing(row[col.name])) {
            row[col.name] = modeVal;
            count++;
            imputedCells++;
          }
        }
        if (count > 0) {
          log.push(`Imputed ${count} missing cells in "${col.name}" with mode ("${modeVal}") [marked imputed].`);
        }
      }
    }
  }

  if (rules.includes('cap_iqr_outliers')) {
    for (const col of profile.columns) {
      if (col.inferredType === 'numeric') {
        const nums = rows
          .map((r) => toNumeric(r[col.name]))
          .filter((v): v is number => v !== null)
          .sort((a, b) => a - b);
        if (nums.length >= 4) {
          const q1 = nums[Math.floor(nums.length * 0.25)];
          const q3 = nums[Math.floor(nums.length * 0.75)];
          const iqr = q3 - q1;
          if (iqr > 0) {
            const lower = q1 - 1.5 * iqr;
            const upper = q3 + 1.5 * iqr;
            let count = 0;
            for (const row of rows) {
              const v = toNumeric(row[col.name]);
              if (v !== null) {
                if (v < lower) {
                  row[col.name] = Math.round(lower * 100) / 100;
                  count++;
                  cappedOutliers++;
                } else if (v > upper) {
                  row[col.name] = Math.round(upper * 100) / 100;
                  count++;
                  cappedOutliers++;
                }
              }
            }
            if (count > 0) {
              log.push(`Winsorized ${count} IQR outliers in "${col.name}" to [${lower.toFixed(1)}, ${upper.toFixed(1)}].`);
            }
          }
        }
      }
    }
  }

  return { rows, log, removedDuplicates, imputedCells, cappedOutliers };
}

function solveLinearSystem(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let i = 0; i < n; i++) {
    let maxRow = i;
    for (let k = i + 1; k < n; k++) {
      if (Math.abs(M[k][i]) > Math.abs(M[maxRow][i])) maxRow = k;
    }
    [M[i], M[maxRow]] = [M[maxRow], M[i]];
    if (Math.abs(M[i][i]) < 1e-10) return null;
    for (let k = i + 1; k < n; k++) {
      const factor = M[k][i] / M[i][i];
      for (let j = i; j <= n; j++) {
        M[k][j] -= factor * M[i][j];
      }
    }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = M[i][n];
    for (let j = i + 1; j < n; j++) {
      sum -= M[i][j] * x[j];
    }
    x[i] = sum / M[i][i];
  }
  return x;
}

export function trainLocalModel(input: MLTrainInput): MLTrainResult {
  const { rows, targetColumn, featureColumns, taskType, testSplitRatio = 0.25 } = input;
  const logs: string[] = [];

  if (!targetColumn || featureColumns.length === 0) {
    return {
      success: false,
      reason: 'Select a target column and at least one numeric feature column.',
      algorithm: 'None',
      trainSize: 0,
      testSize: 0,
      metrics: {},
      featureWeights: [],
      predictionsSample: [],
      trainingLogs: ['Validation failed: target or features missing.'],
      limitations: 'Model was not trained.',
    };
  }

  if (featureColumns.includes(targetColumn)) {
    return {
      success: false,
      reason: 'Target leakage prevented: target column cannot also be included in feature columns.',
      algorithm: 'None',
      trainSize: 0,
      testSize: 0,
      metrics: {},
      featureWeights: [],
      predictionsSample: [],
      trainingLogs: ['Aborted: target leakage detected.'],
      limitations: 'Model was not trained.',
    };
  }

  // Strictly block entity / identifier / categorical columns from training
  const allCols = rows.length > 0 ? Object.keys(rows[0]) : Array.from(new Set([targetColumn, ...featureColumns]));
  const { excluded } = getTrainableColumns(allCols, rows);
  const excludedMap = new Map(excluded.map((e) => [e.name, e.reason]));
  const blockedCols = [targetColumn, ...featureColumns].filter((c) => excludedMap.has(c));
  if (blockedCols.length > 0) {
    const details = blockedCols.map((c) => `${c} (${excludedMap.get(c)})`).join(', ');
    return {
      success: false,
      reason: `Entity or non-numeric columns cannot be used for ML training: ${details}.`,
      algorithm: 'None',
      trainSize: 0,
      testSize: 0,
      metrics: {},
      featureWeights: [],
      predictionsSample: [],
      trainingLogs: [`Aborted: excluded entity/non-numeric columns -> ${details}.`],
      limitations: 'Model was not trained.',
    };
  }

  const validSamples: Array<{ x: number[]; y: number }> = [];
  for (const row of rows) {
    const y = toNumeric(row[targetColumn]);
    if (y === null) continue;
    const x: number[] = [];
    let ok = true;
    for (const f of featureColumns) {
      const val = toNumeric(row[f]);
      if (val === null) {
        ok = false;
        break;
      }
      x.push(val);
    }
    if (ok) validSamples.push({ x, y });
  }

  logs.push(`Loaded ${rows.length} rows; ${validSamples.length} complete numeric samples retained after missing-value check.`);

  const minRequired = Math.max(12, featureColumns.length * 4);
  if (validSamples.length < minRequired) {
    return {
      success: false,
      reason: `Insufficient complete labelled data (${validSamples.length} usable rows; minimum ${minRequired} required for ${featureColumns.length} features). Clean missing values or supply more historical records.`,
      algorithm: 'None',
      trainSize: 0,
      testSize: 0,
      metrics: {},
      featureWeights: [],
      predictionsSample: [],
      trainingLogs: [...logs, `Training aborted: fewer than ${minRequired} complete rows.`],
      limitations: 'Insufficient sample size for reliable train/test evaluation.',
    };
  }

  // Deterministic index split (every 4th row to test set when ratio=0.25)
  const step = Math.max(2, Math.round(1 / testSplitRatio));
  const trainSet: Array<{ x: number[]; y: number }> = [];
  const testSet: Array<{ x: number[]; y: number }> = [];
  validSamples.forEach((s, i) => {
    if (i % step === 0 && testSet.length < Math.max(3, Math.floor(validSamples.length * testSplitRatio))) {
      testSet.push(s);
    } else {
      trainSet.push(s);
    }
  });

  if (testSet.length < 3 || trainSet.length < featureColumns.length + 2) {
    return {
      success: false,
      reason: 'Insufficient rows after deterministic train/test split.',
      algorithm: 'None',
      trainSize: trainSet.length,
      testSize: testSet.length,
      metrics: {},
      featureWeights: [],
      predictionsSample: [],
      trainingLogs: [...logs, 'Split aborted due to insufficient test or train samples.'],
      limitations: 'Dataset too small.',
    };
  }

  // Standardize features using ONLY trainSet stats (prevents leakage)
  const p = featureColumns.length;
  const means = new Array(p).fill(0);
  const stds = new Array(p).fill(1);
  for (let j = 0; j < p; j++) {
    const vals = trainSet.map((s) => s.x[j]);
    const m = vals.reduce((a, b) => a + b, 0) / vals.length;
    const sd = Math.sqrt(vals.reduce((a, b) => a + (b - m) ** 2, 0) / vals.length);
    means[j] = m;
    stds[j] = sd > 1e-8 ? sd : 1;
  }
  const normalize = (x: number[]) => x.map((v, j) => (v - means[j]) / stds[j]);

  logs.push(`Split into ${trainSet.length} training rows and ${testSet.length} holdout test rows (leakage-free standardization on train fold).`);

  if (taskType === 'regression') {
    // Ridge-regularized OLS (lambda = 1e-3) on standardized features + intercept
    const dim = p + 1;
    const XTX: number[][] = Array.from({ length: dim }, () => new Array(dim).fill(0));
    const XTy: number[] = new Array(dim).fill(0);

    for (const s of trainSet) {
      const nx = [1, ...normalize(s.x)];
      for (let i = 0; i < dim; i++) {
        XTy[i] += nx[i] * s.y;
        for (let j = 0; j < dim; j++) {
          XTX[i][j] += nx[i] * nx[j];
        }
      }
    }
    for (let i = 1; i < dim; i++) {
      XTX[i][i] += 0.01;
    }

    const weights = solveLinearSystem(XTX, XTy);
    if (!weights) {
      return {
        success: false,
        reason: 'Feature matrix is singular or collinear. Remove redundant features and retry.',
        algorithm: 'Ridge-OLS Linear Regression',
        trainSize: trainSet.length,
        testSize: testSet.length,
        metrics: {},
        featureWeights: [],
        predictionsSample: [],
        trainingLogs: [...logs, 'Solver failed: collinear features.'],
        limitations: 'Collinear features.',
      };
    }

    const predict = (x: number[]) => {
      const nx = [1, ...normalize(x)];
      return nx.reduce((sum, v, idx) => sum + v * weights[idx], 0);
    };

    const yTest = testSet.map((s) => s.y);
    const yPred = testSet.map((s) => predict(s.x));
    const yMean = yTest.reduce((a, b) => a + b, 0) / yTest.length;
    const ssRes = yTest.reduce((acc, y, i) => acc + (y - yPred[i]) ** 2, 0);
    const ssTot = yTest.reduce((acc, y) => acc + (y - yMean) ** 2, 0);
    const r2 = ssTot > 1e-9 ? 1 - ssRes / ssTot : 0;
    const rmse = Math.sqrt(ssRes / yTest.length);
    const mae = yTest.reduce((acc, y, i) => acc + Math.abs(y - yPred[i]), 0) / yTest.length;

    logs.push(`Trained Ridge-OLS Regression. Test R²=${r2.toFixed(3)}, RMSE=${rmse.toFixed(2)}, MAE=${mae.toFixed(2)}.`);

    return {
      success: true,
      algorithm: 'Ridge-Regularized Multiple Linear Regression (Local TS)',
      trainSize: trainSet.length,
      testSize: testSet.length,
      metrics: {
        r2: Math.round(r2 * 1000) / 1000,
        rmse: Math.round(rmse * 100) / 100,
        mae: Math.round(mae * 100) / 100,
      },
      featureWeights: featureColumns.map((f, i) => ({
        feature: f,
        weight: Math.round(weights[i + 1] * 1000) / 1000,
      })),
      predictionsSample: testSet.slice(0, 8).map((s, i) => ({
        actual: Math.round(s.y * 100) / 100,
        predicted: Math.round(yPred[i] * 100) / 100,
      })),
      trainingLogs: logs,
      limitations:
        'Trained on local tabular records only; linear model assumes additive feature effects and must not replace structural engineering review.',
    };
  }

  // Binary classification via Logistic Regression (gradient descent)
  const uniqueY = Array.from(new Set(validSamples.map((s) => s.y)));
  if (uniqueY.length < 2) {
    return {
      success: false,
      reason: 'Target column has only one distinct value; cannot train a binary classifier.',
      algorithm: 'Logistic Regression',
      trainSize: trainSet.length,
      testSize: testSet.length,
      metrics: {},
      featureWeights: [],
      predictionsSample: [],
      trainingLogs: [...logs, 'Aborted: single-class target.'],
      limitations: 'Single-class target.',
    };
  }
  const threshold = uniqueY.every((v) => v === 0 || v === 1) ? 0.5 : (Math.min(...uniqueY) + Math.max(...uniqueY)) / 2;
  const toLabel = (y: number) => (y >= threshold ? 1 : 0);

  const w = new Array(p + 1).fill(0);
  const lr = 0.15;
  const epochs = 250;
  for (let epoch = 0; epoch < epochs; epoch++) {
    const grad = new Array(p + 1).fill(0);
    for (const s of trainSet) {
      const nx = [1, ...normalize(s.x)];
      const z = nx.reduce((sum, v, idx) => sum + v * w[idx], 0);
      const prob = 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, z))));
      const err = prob - toLabel(s.y);
      for (let j = 0; j < p + 1; j++) grad[j] += err * nx[j];
    }
    for (let j = 0; j < p + 1; j++) {
      const reg = j === 0 ? 0 : 0.01 * w[j];
      w[j] -= lr * (grad[j] / trainSet.length + reg);
    }
  }

  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  const sampleOut: Array<{ actual: number; predicted: number }> = [];
  for (let i = 0; i < testSet.length; i++) {
    const s = testSet[i];
    const nx = [1, ...normalize(s.x)];
    const z = nx.reduce((sum, v, idx) => sum + v * w[idx], 0);
    const prob = 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, z))));
    const pred = prob >= 0.5 ? 1 : 0;
    const actual = toLabel(s.y);
    if (pred === 1 && actual === 1) tp++;
    else if (pred === 1 && actual === 0) fp++;
    else if (pred === 0 && actual === 0) tn++;
    else fn++;
    if (i < 8) sampleOut.push({ actual, predicted: Math.round(prob * 100) / 100 });
  }

  const accuracy = (tp + tn) / testSet.length;
  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  logs.push(`Trained Logistic Regression (${epochs} epochs). Test Accuracy=${(accuracy * 100).toFixed(1)}%, F1=${f1.toFixed(3)}.`);

  return {
    success: true,
    algorithm: 'L2-Regularized Logistic Regression (Local TS)',
    trainSize: trainSet.length,
    testSize: testSet.length,
    metrics: {
      accuracy: Math.round(accuracy * 1000) / 1000,
      precision: Math.round(precision * 1000) / 1000,
      recall: Math.round(recall * 1000) / 1000,
      f1: Math.round(f1 * 1000) / 1000,
    },
    featureWeights: featureColumns.map((f, i) => ({
      feature: f,
      weight: Math.round(w[i + 1] * 1000) / 1000,
    })),
    predictionsSample: sampleOut,
    trainingLogs: logs,
    limitations:
      'Binary threshold classifier evaluated on a small local holdout split; intended for screening prioritization only.',
  };
}
