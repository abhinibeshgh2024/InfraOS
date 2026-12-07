import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanDataset, getTrainableColumns, parseCsvText, profileDataset, trainLocalModel } from './analytics';
import { analyzeRoadSurfacePixels, buildSeededCVTrainingSamples, trainVisionModel } from './vision';
import { runSyntheticScenarioSimulation } from './simulation';
import { runScopedAssistant } from './assistant';
import type { AuthUser, District, InfraAsset, InfraProject, WorkOrder } from '../types/infra';

test('parseCsvText, profileDataset, and cleanDataset handle missing values, duplicates, and outliers', () => {
  const csv = [
    'asset_id,age_years,traffic_index,condition_score',
    'A1,10,50,82',
    'A1,10,50,82',
    'A2,25,80,45',
    'A3,,65,70',
    'A4,15,9999,60',
  ].join('\n');

  const parsed = parseCsvText(csv);
  assert.equal(parsed.columns.length, 4);
  assert.equal(parsed.rows.length, 5);

  const profile = profileDataset(parsed.columns, parsed.rows);
  assert.equal(profile.duplicateRows, 1);
  const ageCol = profile.columns.find((c) => c.name === 'age_years')!;
  assert.equal(ageCol.missingCount, 1);

  const cleaned = cleanDataset(parsed.columns, parsed.rows, [
    'drop_duplicates',
    'impute_numeric_median',
    'cap_iqr_outliers',
  ]);
  assert.equal(cleaned.removedDuplicates, 1);
  assert.equal(cleaned.imputedCells, 1);
  assert.equal(cleaned.rows.length, 4);
});

test('trainLocalModel enforces target leakage check and fits regression accurately', () => {
  const rows = Array.from({ length: 24 }, (_, i) => {
    const age = 5 + i * 1.5;
    const load = 20 + (i % 6) * 10;
    const cost = 10000 + age * 1200 + load * 250;
    return { age, load, cost };
  });

  const leak = trainLocalModel({
    rows,
    targetColumn: 'cost',
    featureColumns: ['age', 'cost'],
    taskType: 'regression',
  });
  assert.equal(leak.success, false);

  const res = trainLocalModel({
    rows,
    targetColumn: 'cost',
    featureColumns: ['age', 'load'],
    taskType: 'regression',
  });
  assert.equal(res.success, true);
  assert.ok(Number(res.metrics.r2) > 0.98);
  assert.ok(res.trainSize >= 16 && res.testSize >= 4);
});

test('trainLocalModel rejects insufficient data honestly', () => {
  const res = trainLocalModel({
    rows: [
      { a: 1, b: 2 },
      { a: 2, b: 4 },
    ],
    targetColumn: 'b',
    featureColumns: ['a'],
    taskType: 'regression',
  });
  assert.equal(res.success, false);
  assert.match(res.reason ?? '', /Insufficient/i);
});

test('analyzeRoadSurfacePixels detects localized dark pothole anomaly in synthetic RGBA buffer', () => {
  const width = 96;
  const height = 64;
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const inPothole = x >= 32 && x <= 56 && y >= 20 && y <= 40;
      const val = inPothole ? 25 : 175;
      rgba[idx] = val;
      rgba[idx + 1] = val;
      rgba[idx + 2] = val;
      rgba[idx + 3] = 255;
    }
  }

  const out = analyzeRoadSurfacePixels(rgba, width, height, 'Pothole Detection');
  assert.ok(out.detections.length >= 1);
  assert.ok(out.darkPatchRatioPct > 5);
  assert.match(out.disclaimer, /Preliminary visual observation/i);
});

test('runSyntheticScenarioSimulation computes before/after deltas without mutating source arrays', () => {
  const districts: District[] = [
    {
      id: 'd1',
      org_id: 'org1',
      name: 'Vizag Port & Harbour',
      code: 'VP',
      ward_count: 4,
      population_est: 42000,
      area_sq_km: 8.2,
      drainage_capacity_index: 52,
      map_x: 100,
      map_y: 100,
      map_w: 200,
      map_h: 200,
      color_hex: '#1e3a8a',
      is_synthetic: 1,
    },
  ];
  const assets: InfraAsset[] = [
    {
      id: 'a1',
      org_id: 'org1',
      asset_code: 'VZG-DRN-001',
      name: 'Port Culvert Main',
      asset_type: 'Drainage',
      district_id: 'd1',
      district_name: 'Vizag Port & Harbour',
      ward: 'Ward 2',
      location_label: 'Quay Basin',
      ownership: 'Municipal',
      installation_year: 2012,
      estimated_value: 450000,
      condition_score: 68,
      condition_band: 'Fair',
      criticality: 'High',
      risk_category: 'Moderate',
      lifecycle_status: 'Operational',
      length_km: 1.4,
      map_x: 180,
      map_y: 160,
      last_inspected_at: '2026-09-01',
      notes: 'DEMO/SYNTHETIC',
      is_synthetic: 1,
      created_at: '2026-01-01',
    },
  ];
  const projects: InfraProject[] = [];
  const workOrders: WorkOrder[] = [];

  const sim = runSyntheticScenarioSimulation({
    scenarioType: 'Heavy Rainfall',
    intensityPct: 80,
    targetDistrictId: 'd1',
    districts,
    assets,
    projects,
    workOrders,
  });

  assert.equal(assets[0].condition_score, 68);
  assert.ok(sim.after.avgConditionScore < sim.before.avgConditionScore);
  assert.equal(sim.affectedAssets.length, 1);
  assert.match(sim.explanation, /SIMULATION ONLY/i);
});

test('runScopedAssistant respects RBAC permissions and proposes human-approved drafts', () => {
  const viewerUser: AuthUser = {
    id: 'u1',
    org_id: 'org1',
    org_name: 'Vizag Twin City Authority',
    name: 'Viewer',
    email: 'viewer@vizag.demo',
    role: 'Public Viewer',
    department: 'Public',
    permissions: ['overview:read'],
  };

  const denied = runScopedAssistant('Show portfolio budget variance', {
    user: viewerUser,
    districts: [],
    assets: [],
    projects: [],
    inspections: [],
    workOrders: [],
    transactions: [],
    models: [],
    cvJobs: [],
    scenarios: [],
  });
  assert.match(denied.sections[0].title, /Permission Check Denied/i);

  const engineerUser: AuthUser = {
    ...viewerUser,
    role: 'Chief Municipal Engineer',
    permissions: ['*'],
  };
  const wo: WorkOrder = {
    id: 'wo1',
    org_id: 'org1',
    wo_code: 'WO-VZG-101',
    asset_id: 'a1',
    asset_code: 'VZG-RD-001',
    asset_name: 'Beach Road Arterial',
    district_name: 'MVP Colony & Beach Rd',
    source_inspection_id: null,
    source_cv_job_id: null,
    title: 'Resurface carriageway',
    description: 'Patch cracks',
    assigned_team: 'Road Squad A',
    priority: 'High',
    status: 'Requested',
    due_date: '2026-12-20',
    estimated_cost: 95000,
    actual_cost: 0,
    is_recurring: 0,
    completion_evidence: '',
    is_synthetic: 1,
    created_at: '2026-12-01',
  };

  const draftRes = runScopedAssistant(
    'Draft approval for requested work order',
    {
      user: engineerUser,
      districts: [],
      assets: [],
      projects: [],
      inspections: [],
      workOrders: [wo],
      transactions: [],
      models: [],
      cvJobs: [],
      scenarios: [],
    },
    'Workflow Agent'
  );
  assert.ok(draftRes.draftAction);
  assert.equal(draftRes.draftAction?.actionType, 'Approve Work Order');
});

test('getTrainableColumns and trainLocalModel exclude entity and text columns', () => {
  const rows = Array.from({ length: 16 }, (_, i) => ({
    segment_id: `VZG-SEG-${i + 1}`,
    district: i % 2 === 0 ? 'MVP Colony & Beach Rd' : 'Vizag Port & Harbour',
    age_years: 3 + i,
    traffic_load_idx: 30 + i * 3,
    maintenance_cost_inr: 25000 + (3 + i) * 3000 + (30 + i * 3) * 400,
  }));
  const cols = ['segment_id', 'district', 'age_years', 'traffic_load_idx', 'maintenance_cost_inr'];
  const { trainable, excluded } = getTrainableColumns(cols, rows);
  assert.deepEqual(
    excluded.map((e) => e.name),
    ['segment_id', 'district']
  );
  assert.deepEqual(
    trainable.map((t) => t.name),
    ['age_years', 'traffic_load_idx', 'maintenance_cost_inr']
  );

  const blocked = trainLocalModel({
    rows,
    targetColumn: 'maintenance_cost_inr',
    featureColumns: ['segment_id', 'age_years'],
    taskType: 'regression',
  });
  assert.equal(blocked.success, false);
  assert.match(blocked.reason ?? '', /Entity or non-numeric columns/i);
});

test('trainVisionModel learns visual weights and powers analyzeRoadSurfacePixels', () => {
  const samples = buildSeededCVTrainingSamples();
  assert.equal(samples.length, 18);

  const trained = trainVisionModel(samples, 'All Surface Distress');
  assert.equal(trained.success, true);
  assert.ok(trained.metrics.f1 >= 0.85, `Expected F1 >= 0.85, got ${trained.metrics.f1}`);
  assert.ok(trained.trainSize > 0 && trained.valSize > 0);

  const width = 96;
  const height = 64;
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const inPothole = x >= 28 && x <= 58 && y >= 18 && y <= 44;
      const val = inPothole ? 22 : 165;
      rgba[idx] = val;
      rgba[idx + 1] = val;
      rgba[idx + 2] = val;
      rgba[idx + 3] = 255;
    }
  }

  const out = analyzeRoadSurfacePixels(rgba, width, height, 'Pothole Detection', {
    name: 'InfraCV Optimized',
    version: '2.0.0-cv',
    config: trained.config,
  });
  assert.equal(out.modelName, 'InfraCV Optimized');
  assert.equal(out.modelVersion, '2.0.0-cv');
  assert.ok(out.detections.length >= 1);
});
