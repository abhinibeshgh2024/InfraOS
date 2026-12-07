import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { UserRole } from '../types/infra';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'infraos.db');
export const db = new DatabaseSync(DB_PATH);

export function hashPassword(password: string, existingSalt?: string): string {
  const salt = existingSalt ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export const ROLE_PERMISSIONS: Record<UserRole, string[]> = {
  'System Administrator': ['*'],
  'ML & CV Trainer': [
    'overview:read',
    'assets:read',
    'analytics:read',
    'analytics:write',
    'ml:read',
    'ml:train',
    'cv:read',
    'cv:write',
    'cv:train',
  ],
  'Chief Municipal Engineer': [
    'overview:read',
    'assets:read',
    'assets:write',
    'planning:read',
    'planning:write',
    'projects:read',
    'projects:write',
    'inspections:read',
    'inspections:write',
    'workorders:read',
    'workorders:write',
    'workorders:approve',
    'finance:read',
    'analytics:read',
    'ml:read',
    'cv:read',
    'cv:write',
    'reports:read',
    'assistant:use',
    'scenarios:run',
  ],
  'Project Manager': [
    'overview:read',
    'assets:read',
    'planning:read',
    'planning:write',
    'projects:read',
    'projects:write',
    'inspections:read',
    'workorders:read',
    'workorders:write',
    'finance:read',
    'analytics:read',
    'reports:read',
    'assistant:use',
    'scenarios:run',
  ],
  'Field Inspector': [
    'overview:read',
    'assets:read',
    'inspections:read',
    'inspections:write',
    'workorders:read',
    'workorders:write',
    'cv:read',
    'cv:write',
    'reports:read',
    'assistant:use',
  ],
  'Finance Officer': [
    'overview:read',
    'assets:read',
    'planning:read',
    'projects:read',
    'workorders:read',
    'finance:read',
    'finance:write',
    'reports:read',
    'assistant:use',
  ],
  'Data & ML Analyst': [
    'overview:read',
    'assets:read',
    'analytics:read',
    'analytics:write',
    'ml:read',
    'ml:train',
    'cv:read',
    'reports:read',
    'assistant:use',
    'scenarios:run',
  ],
  'Public Viewer': ['overview:read', 'assets:read', 'projects:read', 'reports:read'],
};

export function initSchema(): void {
  db.exec(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS organizations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      region_label TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 1,
      retention_days INTEGER NOT NULL DEFAULT 365,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      department TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      FOREIGN KEY (org_id) REFERENCES organizations(id)
    );

    CREATE TABLE IF NOT EXISTS districts (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      name TEXT NOT NULL,
      code TEXT NOT NULL,
      ward_count INTEGER NOT NULL,
      population_est INTEGER NOT NULL,
      area_sq_km REAL NOT NULL,
      drainage_capacity_index REAL NOT NULL,
      map_x REAL NOT NULL,
      map_y REAL NOT NULL,
      map_w REAL NOT NULL,
      map_h REAL NOT NULL,
      color_hex TEXT NOT NULL,
      is_synthetic INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY (org_id) REFERENCES organizations(id)
    );

    CREATE TABLE IF NOT EXISTS assets (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      asset_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      asset_type TEXT NOT NULL,
      district_id TEXT NOT NULL,
      ward TEXT NOT NULL,
      location_label TEXT NOT NULL,
      ownership TEXT NOT NULL,
      installation_year INTEGER,
      estimated_value REAL NOT NULL,
      condition_score REAL NOT NULL,
      condition_band TEXT NOT NULL,
      criticality TEXT NOT NULL,
      risk_category TEXT NOT NULL,
      lifecycle_status TEXT NOT NULL,
      length_km REAL,
      map_x REAL NOT NULL,
      map_y REAL NOT NULL,
      last_inspected_at TEXT,
      notes TEXT NOT NULL DEFAULT '',
      is_synthetic INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      FOREIGN KEY (org_id) REFERENCES organizations(id),
      FOREIGN KEY (district_id) REFERENCES districts(id)
    );

    CREATE TABLE IF NOT EXISTS planning_needs (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      title TEXT NOT NULL,
      district_id TEXT NOT NULL,
      asset_type TEXT NOT NULL,
      service_gap_summary TEXT NOT NULL,
      beneficiaries_est INTEGER NOT NULL,
      estimated_cost REAL NOT NULL,
      urgency_score REAL NOT NULL,
      impact_score REAL NOT NULL,
      equity_score REAL NOT NULL,
      computed_priority_score REAL NOT NULL,
      evidence_ref TEXT NOT NULL,
      status TEXT NOT NULL,
      converted_project_id TEXT,
      is_synthetic INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      FOREIGN KEY (org_id) REFERENCES organizations(id),
      FOREIGN KEY (district_id) REFERENCES districts(id)
    );

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      project_code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      district_id TEXT NOT NULL,
      asset_id TEXT,
      contractor_name TEXT NOT NULL,
      status TEXT NOT NULL,
      planned_budget REAL NOT NULL,
      approved_budget REAL NOT NULL,
      committed_amount REAL NOT NULL,
      actual_expenditure REAL NOT NULL,
      progress_pct REAL NOT NULL,
      start_date TEXT NOT NULL,
      target_end_date TEXT NOT NULL,
      actual_end_date TEXT,
      risk_level TEXT NOT NULL,
      approval_history TEXT NOT NULL,
      change_requests_notes TEXT NOT NULL DEFAULT '',
      is_synthetic INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY (org_id) REFERENCES organizations(id),
      FOREIGN KEY (district_id) REFERENCES districts(id)
    );

    CREATE TABLE IF NOT EXISTS project_milestones (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      title TEXT NOT NULL,
      due_date TEXT NOT NULL,
      status TEXT NOT NULL,
      completion_pct REAL NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS inspections (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      asset_id TEXT NOT NULL,
      inspector_name TEXT NOT NULL,
      inspection_date TEXT NOT NULL,
      status TEXT NOT NULL,
      observed_condition_score REAL NOT NULL,
      severity TEXT NOT NULL,
      checklist_summary TEXT NOT NULL,
      notes TEXT NOT NULL,
      follow_up_action TEXT NOT NULL,
      evidence_label TEXT NOT NULL,
      is_synthetic INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY (org_id) REFERENCES organizations(id),
      FOREIGN KEY (asset_id) REFERENCES assets(id)
    );

    CREATE TABLE IF NOT EXISTS work_orders (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      wo_code TEXT NOT NULL UNIQUE,
      asset_id TEXT NOT NULL,
      source_inspection_id TEXT,
      source_cv_job_id TEXT,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      assigned_team TEXT NOT NULL,
      priority TEXT NOT NULL,
      status TEXT NOT NULL,
      due_date TEXT NOT NULL,
      estimated_cost REAL NOT NULL,
      actual_cost REAL NOT NULL DEFAULT 0,
      is_recurring INTEGER NOT NULL DEFAULT 0,
      completion_evidence TEXT NOT NULL DEFAULT '',
      is_synthetic INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      FOREIGN KEY (org_id) REFERENCES organizations(id),
      FOREIGN KEY (asset_id) REFERENCES assets(id)
    );

    CREATE TABLE IF NOT EXISTS finance_transactions (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      project_id TEXT,
      work_order_id TEXT,
      asset_id TEXT,
      district_name TEXT NOT NULL,
      contractor_name TEXT NOT NULL,
      category TEXT NOT NULL,
      stage TEXT NOT NULL,
      amount REAL NOT NULL,
      tx_date TEXT NOT NULL,
      reference_note TEXT NOT NULL,
      is_synthetic INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY (org_id) REFERENCES organizations(id)
    );

    CREATE TABLE IF NOT EXISTS datasets (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      name TEXT NOT NULL,
      source_type TEXT NOT NULL,
      row_count INTEGER NOT NULL,
      column_count INTEGER NOT NULL,
      columns_json TEXT NOT NULL,
      rows_json TEXT NOT NULL,
      cleaning_log TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (org_id) REFERENCES organizations(id)
    );

    CREATE TABLE IF NOT EXISTS ml_models (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      name TEXT NOT NULL,
      version TEXT NOT NULL,
      task_type TEXT NOT NULL,
      algorithm TEXT NOT NULL,
      dataset_id TEXT NOT NULL,
      target_column TEXT NOT NULL,
      feature_columns_json TEXT NOT NULL,
      train_size INTEGER NOT NULL,
      test_size INTEGER NOT NULL,
      metrics_json TEXT NOT NULL,
      training_logs TEXT NOT NULL,
      limitations TEXT NOT NULL,
      status TEXT NOT NULL,
      trained_by TEXT NOT NULL,
      trained_at TEXT NOT NULL,
      FOREIGN KEY (org_id) REFERENCES organizations(id)
    );

    CREATE TABLE IF NOT EXISTS cv_jobs (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      asset_id TEXT NOT NULL,
      media_name TEXT NOT NULL,
      media_type TEXT NOT NULL,
      task_type TEXT NOT NULL,
      model_name TEXT NOT NULL,
      model_version TEXT NOT NULL,
      is_demo_sample INTEGER NOT NULL DEFAULT 0,
      detections_json TEXT NOT NULL,
      summary_note TEXT NOT NULL,
      limitations TEXT NOT NULL,
      reviewer_status TEXT NOT NULL,
      reviewer_notes TEXT NOT NULL DEFAULT '',
      linked_inspection_id TEXT,
      linked_work_order_id TEXT,
      processed_at TEXT NOT NULL,
      FOREIGN KEY (org_id) REFERENCES organizations(id),
      FOREIGN KEY (asset_id) REFERENCES assets(id)
    );

    CREATE TABLE IF NOT EXISTS cv_models (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      name TEXT NOT NULL,
      version TEXT NOT NULL,
      focus_task TEXT NOT NULL,
      algorithm TEXT NOT NULL,
      sample_count INTEGER NOT NULL,
      train_size INTEGER NOT NULL,
      val_size INTEGER NOT NULL,
      metrics_json TEXT NOT NULL,
      config_json TEXT NOT NULL,
      training_logs TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 0,
      trained_by TEXT NOT NULL,
      trained_at TEXT NOT NULL,
      FOREIGN KEY (org_id) REFERENCES organizations(id)
    );

    CREATE TABLE IF NOT EXISTS scenarios (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      name TEXT NOT NULL,
      scenario_type TEXT NOT NULL,
      intensity_pct INTEGER NOT NULL,
      target_district_id TEXT,
      before_snapshot_json TEXT NOT NULL,
      after_snapshot_json TEXT NOT NULL,
      affected_assets_json TEXT NOT NULL,
      explanation TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (org_id) REFERENCES organizations(id)
    );

    CREATE TABLE IF NOT EXISTS approval_requests (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      requested_by_agent TEXT NOT NULL,
      action_type TEXT NOT NULL,
      target_entity_type TEXT NOT NULL,
      target_entity_id TEXT NOT NULL,
      summary TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      status TEXT NOT NULL,
      reviewed_by TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (org_id) REFERENCES organizations(id)
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      details TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
}

export function conditionBandFromScore(score: number): 'Good' | 'Fair' | 'Poor' | 'Critical' {
  if (score >= 75) return 'Good';
  if (score >= 55) return 'Fair';
  if (score >= 40) return 'Poor';
  return 'Critical';
}

export function seedVizagTwinCity(forceReset = false): void {
  const existingOrg = db.prepare('SELECT id FROM organizations WHERE id = ?').get('org-vizag') as
    | { id: string }
    | undefined;
  const existingProjects = db.prepare('SELECT COUNT(*) as c FROM projects').get() as { c: number };
  if (existingOrg && existingProjects.c > 0 && !forceReset) return;

  const anyOrg = db.prepare('SELECT id FROM organizations LIMIT 1').get() as { id: string } | undefined;
  if (forceReset || existingOrg || anyOrg) {
    const tables = [
      'audit_logs',
      'approval_requests',
      'scenarios',
      'cv_jobs',
      'cv_models',
      'ml_models',
      'datasets',
      'finance_transactions',
      'work_orders',
      'inspections',
      'project_milestones',
      'projects',
      'planning_needs',
      'assets',
      'districts',
      'users',
      'organizations',
    ];
    for (const t of tables) {
      db.exec(`DELETE FROM ${t};`);
    }
  }

  const now = '2026-12-07T08:00:00Z';

  // Organizations (Multi-tenant verification)
  const insertOrg = db.prepare(
    'INSERT INTO organizations (id, name, region_label, is_demo, retention_days, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  );
  insertOrg.run('org-vizag', 'Vizag Twin City Authority (DEMO/SYNTHETIC)', 'Visakhapatnam Coastal & Industrial Basin', 1, 730, now);
  insertOrg.run('org-kalvion', 'Kalvion Regional Transit Board (Isolated Tenant)', 'Kalvion Corridor', 1, 365, now);

  // Users across roles (demo credentials: 'infraos-demo' for Vizag Twin City accounts)
  const demoPassHash = hashPassword('infraos-demo');
  const insertUser = db.prepare(
    'INSERT INTO users (id, org_id, name, email, password_hash, role, department, is_demo, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  const demoUsers: Array<[string, string, string, string, UserRole, string]> = [
    ['u-admin', 'org-vizag', 'Aarav Velsara', 'admin@vizag.demo', 'System Administrator', 'Administration'],
    ['u-trainer', 'org-vizag', 'Kavya Sen', 'trainer@vizag.demo', 'ML & CV Trainer', 'Vision & Analytics Lab'],
    ['u-kalvion', 'org-kalvion', 'Tarek Orenn', 'admin@kalvion.demo', 'System Administrator', 'Kalvion Operations'],
  ];
  for (const [id, orgId, name, email, role, dept] of demoUsers) {
    insertUser.run(id, orgId, name, email, demoPassHash, role, dept, 1, now);
  }

  // 6 Districts of Vizag Twin City
  const insertDistrict = db.prepare(
    `INSERT INTO districts (id, org_id, name, code, ward_count, population_est, area_sq_km, drainage_capacity_index, map_x, map_y, map_w, map_h, color_hex, is_synthetic)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
  );
  const districts: Array<[string, string, string, number, number, number, number, number, number, number, number, string]> = [
    ['dist-mvp', 'MVP Colony & Beach Rd', 'MV', 8, 192000, 14.5, 72, 340, 180, 290, 200, '#1d4ed8'],
    ['dist-madhurawada', 'Madhurawada Hills', 'MH', 6, 134000, 19.2, 84, 340, 40, 290, 130, '#0f766e'],
    ['dist-port', 'Vizag Port & Harbour', 'VP', 5, 98000, 11.8, 48, 650, 210, 290, 220, '#0369a1'],
    ['dist-gajuwaka', 'Gajuwaka Industrial Zone', 'GI', 6, 168000, 22.6, 56, 650, 445, 290, 165, '#475569'],
    ['dist-kailasagiri', 'Kailasagiri Greenbelt', 'KG', 4, 61000, 26.4, 91, 45, 50, 275, 255, '#15803d'],
    ['dist-kancharapalem', 'Kancharapalem & Pendurthi', 'KP', 6, 145000, 16.0, 53, 45, 325, 275, 275, '#4338ca'],
  ];
  for (const d of districts) {
    insertDistrict.run(d[0], 'org-vizag', d[1], d[2], d[3], d[4], d[5], d[6], d[7], d[8], d[9], d[10], d[11]);
  }

  // 20 Interconnected Synthetic Assets in Vizag Twin City
  const insertAsset = db.prepare(
    `INSERT INTO assets (id, org_id, asset_code, name, asset_type, district_id, ward, location_label, ownership, installation_year, estimated_value, condition_score, condition_band, criticality, risk_category, lifecycle_status, length_km, map_x, map_y, last_inspected_at, notes, is_synthetic, created_at)
     VALUES (?, 'org-vizag', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
  );

  const seedAssets: Array<
    [
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      number | null,
      number,
      number,
      'Low' | 'Medium' | 'High' | 'Critical',
      'Low' | 'Moderate' | 'High' | 'Severe',
      string,
      number | null,
      number,
      number,
      string | null,
      string
    ]
  > = [
    ['ast-01', 'VZG-RD-001', 'Beach Road Coastal Arterial', 'Road', 'dist-mvp', 'Ward 1', 'RK Beach to Tenneti Park', 'Vizag PWD', 2014, 4800000, 52, 'Critical', 'High', 'Operational', 4.6, 450, 265, '2026-10-12', 'DEMO/SYNTHETIC: Heavy coastal corridor showing longitudinal wheel-track rutting.'],
    ['ast-02', 'VZG-BR-002', 'Kancharapalem Arch Flyover', 'Bridge', 'dist-kancharapalem', 'Ward 3', 'NH-16 Grade Crossing', 'Vizag PWD', 2006, 9200000, 44, 'Critical', 'Severe', 'Under Maintenance', 0.42, 315, 395, '2026-11-02', 'DEMO/SYNTHETIC: Expansion joint spalling & abutment seepage noted.'],
    ['ast-03', 'VZG-DR-003', 'Port Tidal Culvert Spine', 'Drainage', 'dist-port', 'Ward 2', 'Outer Harbour Berth 4 Outfall', 'Port & Drainage Dept', 2009, 3100000, 38, 'Critical', 'Severe', 'Operational', 2.8, 765, 345, '2026-11-18', 'DEMO/SYNTHETIC: Siltation bottleneck during high tide & cyclone surge.'],
    ['ast-04', 'VZG-WP-004', 'Madhurawada Trunk Water Main', 'Water Pipeline', 'dist-madhurawada', 'Ward 5', 'IT Hill Ridge Corridor', 'GVMC Water Utility', 2011, 2650000, 61, 'High', 'Moderate', 'Operational', 6.2, 495, 105, '2026-09-20', 'DEMO/SYNTHETIC: Pressure transient logs show minor joint weeping near Valve 7.'],
    ['ast-05', 'VZG-RS-005', 'Mudasarlova Summit Reservoir', 'Reservoir', 'dist-madhurawada', 'Ward 1', 'North Crest Terrace', 'GVMC Water Utility', 2004, 7400000, 81, 'Critical', 'Low', 'Operational', null, 415, 78, '2026-10-05', 'DEMO/SYNTHETIC: Concrete baffle walls sound; SCADA telemetry active.'],
    ['ast-06', 'VZG-RD-006', 'Gajuwaka Heavy Freight Way', 'Road', 'dist-gajuwaka', 'Ward 2', 'Steel Plant Gate to Auto Nagar', 'Vizag PWD', 2016, 5300000, 41, 'High', 'Severe', 'Operational', 5.1, 790, 515, '2026-11-22', 'DEMO/SYNTHETIC: Frequent axle-overload pothole clusters.'],
    ['ast-07', 'VZG-WF-007', 'Gajuwaka Material Recovery Plant', 'Waste Facility', 'dist-gajuwaka', 'Ward 4', 'Sector E4 Yard', 'Civic Sanitation Corp', 2018, 6100000, 76, 'Medium', 'Low', 'Operational', null, 885, 540, '2026-08-19', 'DEMO/SYNTHETIC: Sorting bay conveyor operating within parameters.'],
    ['ast-08', 'VZG-HS-008', 'King George Civic Hospital', 'Hospital', 'dist-mvp', 'Ward 4', '42 Maharanipeta Avenue', 'Health Directorate', 2010, 14500000, 79, 'Critical', 'Low', 'Operational', null, 560, 235, '2026-10-29', 'DEMO/SYNTHETIC: Backup generator & roof drainage verified.'],
    ['ast-09', 'VZG-SC-009', 'Pendurthi Polytechnic High School', 'School', 'dist-kancharapalem', 'Ward 2', 'Station Road North', 'Education Dept', 2013, 3900000, 67, 'High', 'Moderate', 'Operational', null, 185, 420, '2026-09-14', 'DEMO/SYNTHETIC: Perimeter retaining wall minor hairline cracks.'],
    ['ast-10', 'VZG-PK-010', 'Kailasagiri Botanical Basin', 'Park', 'dist-kailasagiri', 'Ward 1', 'Hilltop Eco Reserve', 'Parks & Ecology Dept', 2017, 1800000, 88, 'Low', 'Low', 'Operational', null, 165, 165, '2026-07-30', 'DEMO/SYNTHETIC: Bioswales absorbing peak stormwater effectively.'],
    ['ast-11', 'VZG-SL-011', 'MVP Transit LED Grid', 'Streetlight', 'dist-mvp', 'Ward 3', 'Central Ring Boulevards', 'Municipal Energy Unit', 2021, 950000, 85, 'Medium', 'Low', 'Operational', 8.4, 395, 315, '2026-11-01', 'DEMO/SYNTHETIC: 97% luminaire uptime across 310 poles.'],
    ['ast-12', 'VZG-DR-012', 'Meghadrigedda Floodwall Interceptor', 'Drainage', 'dist-kancharapalem', 'Ward 5', 'South Embankment', 'Port & Drainage Dept', null, 4100000, 49, 'Critical', 'High', 'Under Maintenance', 3.3, 240, 525, '2026-11-11', 'DEMO/SYNTHETIC: Missing installation_year preserved for data profiling check.'],
    ['ast-13', 'VZG-BR-013', 'Harbour Cantilever Viaduct', 'Bridge', 'dist-port', 'Ward 1', 'Port Approach Ramp', 'Vizag PWD', 2015, 11200000, 74, 'Critical', 'Moderate', 'Operational', 0.85, 720, 260, '2026-10-19', 'DEMO/SYNTHETIC: Bearing pads due for Q1 ultrasonic check.'],
    ['ast-14', 'VZG-BL-014', 'GVMC Civic Secretariat', 'Building', 'dist-mvp', 'Ward 1', '1 Asilmetta Square', 'Municipal Estate', 2008, 8600000, 72, 'High', 'Low', 'Operational', null, 515, 295, '2026-08-25', 'DEMO/SYNTHETIC: HVAC chiller plant retrofit scheduled.'],
    ['ast-15', 'VZG-PF-015', 'Madhurawada Community Transit Hub', 'Public Facility', 'dist-madhurawada', 'Ward 3', 'Kommadi Terminus', 'Transit Authority', 2019, 3200000, 83, 'Medium', 'Low', 'Operational', null, 575, 118, '2026-09-09', 'DEMO/SYNTHETIC: Canopy waterproofing intact.'],
    ['ast-16', 'VZG-WP-016', 'Gajuwaka Process Water Loop', 'Water Pipeline', 'dist-gajuwaka', 'Ward 1', 'Industrial Park Spine', 'GVMC Water Utility', 2012, 2900000, 54, 'High', 'High', 'Operational', 4.9, 710, 495, '2026-11-08', 'DEMO/SYNTHETIC: Elevated corrosion readings along Segment C.'],
    ['ast-17', 'VZG-RD-017', 'Kailasagiri Parkway Link', 'Road', 'dist-kailasagiri', 'Ward 3', 'Greenbelt Perimeter', 'Vizag PWD', 2020, 3400000, 86, 'Medium', 'Low', 'Operational', 3.7, 250, 125, '2026-09-28', 'DEMO/SYNTHETIC: Wearing course in good condition.'],
    ['ast-18', 'VZG-DR-018', 'MVP North Storm Trunk', 'Drainage', 'dist-mvp', 'Ward 6', 'Rythu Bazaar Sub-surface', 'Port & Drainage Dept', 2005, 3700000, 46, 'High', 'High', 'Operational', 2.4, 425, 215, '2026-11-14', 'DEMO/SYNTHETIC: Brick crown settlement detected at manhole M-14.'],
    ['ast-19', 'VZG-SL-019', 'Pendurthi Promenade Lighting', 'Streetlight', 'dist-kancharapalem', 'Ward 4', 'Canal Walk', 'Municipal Energy Unit', null, 620000, 58, 'Low', 'Moderate', 'Operational', 2.1, 130, 490, '2026-10-01', 'DEMO/SYNTHETIC: Missing installation_year preserved; 9 feeder cabinets corroded.'],
    ['ast-20', 'VZG-SC-020', 'Vizag Maritime Academy', 'School', 'dist-port', 'Ward 4', 'East Pier Road', 'Education Dept', 2016, 4400000, 77, 'Medium', 'Low', 'Operational', null, 855, 385, '2026-09-02', 'DEMO/SYNTHETIC: Roof solar array & rainwater harvesting operational.'],
  ];

  for (const a of seedAssets) {
    insertAsset.run(
      a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7], a[8], a[9], a[10],
      conditionBandFromScore(a[10]), a[11], a[12], a[13], a[14], a[15], a[16], a[17], a[18], now
    );
  }

  // Isolated second-tenant asset to prove tenant isolation
  insertDistrict.run('dist-kalvion-1', 'org-kalvion', 'Kalvion North', 'KN', 2, 22000, 9.1, 70, 100, 100, 200, 200, '#334155');
  db.prepare(
    `INSERT INTO assets (id, org_id, asset_code, name, asset_type, district_id, ward, location_label, ownership, installation_year, estimated_value, condition_score, condition_band, criticality, risk_category, lifecycle_status, length_km, map_x, map_y, last_inspected_at, notes, is_synthetic, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    'ast-kalvion-1', 'org-kalvion', 'KLV-RD-001', 'Kalvion Bypass (Tenant B Private)', 'Road', 'dist-kalvion-1',
    'Ward 1', 'Sector 1', 'Kalvion Board', 2020, 1500000, 80, 'Good', 'Low', 'Low', 'Operational', 2.0, 200, 200,
    '2026-10-01', 'Isolated tenant asset - must never appear in Vizag Twin City org.', 1, now
  );

  // Planning & Needs
  const insertNeed = db.prepare(
    `INSERT INTO planning_needs (id, org_id, title, district_id, asset_type, service_gap_summary, beneficiaries_est, estimated_cost, urgency_score, impact_score, equity_score, computed_priority_score, evidence_ref, status, converted_project_id, is_synthetic, created_at)
     VALUES (?, 'org-vizag', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
  );
  insertNeed.run(
    'need-01', 'Vizag Port Tidal Gate & Culvert Upgrade', 'dist-port', 'Drainage',
    'Recurring tidal surcharge floods 14 blocks during monsoon spring tides.', 42000, 2400000,
    9.2, 8.8, 7.5, 86.4, 'INS-2026-VP03 + Hydro Gauge Q3', 'Approved for Project', 'proj-01', now
  );
  insertNeed.run(
    'need-02', 'Gajuwaka Freight Corridor Deep Rehabilitation', 'dist-gajuwaka', 'Road',
    'Heavy-axle pavement fatigue causing 24% logistics delay and suspension damage.', 28500, 3150000,
    8.7, 8.1, 6.2, 78.6, 'CV-JOB-02 + Axle Weighbridge Log', 'Under Review', null, now
  );
  insertNeed.run(
    'need-03', 'Meghadrigedda South Embankment Stormwater Pumps', 'dist-kancharapalem', 'Drainage',
    'Low-lying canal wards lack automated pump redundancy during peak monsoon runoff.', 51000, 1950000,
    8.4, 8.6, 8.9, 86.1, 'INS-2026-KP12', 'Draft', null, now
  );

  // Projects & Milestones
  const insertProject = db.prepare(
    `INSERT INTO projects (id, org_id, project_code, title, district_id, asset_id, contractor_name, status, planned_budget, approved_budget, committed_amount, actual_expenditure, progress_pct, start_date, target_end_date, actual_end_date, risk_level, approval_history, change_requests_notes, is_synthetic)
     VALUES (?, 'org-vizag', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
  );
  insertProject.run(
    'proj-01', 'PRJ-VZG-2026-01', 'Port Tidal Culvert Rehabilitation', 'dist-port', 'ast-03',
    'Valkor Civil Engineering Ltd', 'In Progress', 2400000, 2550000, 2280000, 1620000, 62,
    '2026-04-15', '2027-01-30', null, 'High',
    'Approved by Treasury Board (2026-03-28); Scope Addendum #1 cleared (2026-08-14)',
    'CR-01: Added stainless flap valves (+150k approved).',
  );
  insertProject.run(
    'proj-02', 'PRJ-VZG-2026-02', 'Kancharapalem Flyover Bearing & Deck Renewal', 'dist-kancharapalem', 'ast-02',
    'Trelis Structural Works', 'Delayed', 3800000, 3800000, 3650000, 3120000, 71,
    '2026-02-01', '2026-11-30', null, 'Severe',
    'Approved by Chief Municipal Engineer (2026-01-18)',
    'CR-02 pending: Substructure dewatering extended 6 weeks due to monsoon flow.',
  );
  insertProject.run(
    'proj-03', 'PRJ-VZG-2026-03', 'Beach Road Coastal Arterial Micro-Surfacing Phase I', 'dist-mvp', 'ast-01',
    'Ardent Pavements Consortium', 'In Progress', 1650000, 1650000, 1400000, 910000, 54,
    '2026-07-01', '2027-02-15', null, 'Moderate',
    'Approved by Public Works Committee (2026-06-15)',
    'Night-shift traffic diversion active.',
  );
  insertProject.run(
    'proj-04', 'PRJ-VZG-2026-04', 'Mudasarlova Reservoir SCADA Instrumentation', 'dist-madhurawada', 'ast-05',
    'NordicFlow Controls', 'Completed', 820000, 820000, 805000, 792000, 100,
    '2026-01-10', '2026-08-30', '2026-08-22', 'Low',
    'Approved & Certified Complete (2026-08-25)',
    'Delivered ₹28k under budget.',
  );

  const insertMilestone = db.prepare(
    'INSERT INTO project_milestones (id, project_id, title, due_date, status, completion_pct) VALUES (?, ?, ?, ?, ?, ?)'
  );
  insertMilestone.run('ms-01', 'proj-01', 'Cofferdam & Dewatering Setup', '2026-06-30', 'Completed', 100);
  insertMilestone.run('ms-02', 'proj-01', 'Precast Box Culvert Installation', '2026-10-30', 'In Progress', 70);
  insertMilestone.run('ms-03', 'proj-01', 'Tidal Flap Gate Commissioning', '2027-01-20', 'Pending', 0);
  insertMilestone.run('ms-04', 'proj-02', 'Deck Hydro-Demolition', '2026-06-15', 'Completed', 100);
  insertMilestone.run('ms-05', 'proj-02', 'Elastomeric Bearing Replacement', '2026-10-15', 'Delayed', 65);
  insertMilestone.run('ms-06', 'proj-03', 'Milling & Tack Coat Zones A-C', '2026-11-15', 'Completed', 100);
  insertMilestone.run('ms-07', 'proj-03', 'Polymer-Modified Asphalt Laydown', '2027-01-30', 'In Progress', 35);

  // Dated Inspections (append-only history)
  const insertInsp = db.prepare(
    `INSERT INTO inspections (id, org_id, asset_id, inspector_name, inspection_date, status, observed_condition_score, severity, checklist_summary, notes, follow_up_action, evidence_label, is_synthetic)
     VALUES (?, 'org-vizag', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
  );
  insertInsp.run('insp-01', 'ast-03', 'Sanya Morven', '2026-11-18', 'Follow-up Required', 38, 'Critical', 'Flow capacity 54%, Silt depth 42cm, Flap seal worn', 'Heavy tidal siltation narrowing outfall section.', 'Raise emergency desilting & valve work order.', 'DEMO_PHOTO_VP03_CULVERT.png');
  insertInsp.run('insp-02', 'ast-03', 'Sanya Morven', '2026-05-10', 'Completed', 49, 'Major', 'Flow capacity 68%, Minor spalling', 'Earlier baseline inspection before monsoon.', 'Monitor quarterly.', 'DEMO_PHOTO_VP03_MAY.png');
  insertInsp.run('insp-03', 'ast-06', 'Sanya Morven', '2026-11-22', 'Follow-up Required', 41, 'Critical', 'Alligator cracking 34%, Pothole count 11', 'Freight lane eastbound severely distressed near Gate 2.', 'Issue high-priority patching work order.', 'DEMO_PHOTO_GI06_ROAD.png');
  insertInsp.run('insp-04', 'ast-02', 'Meera Kaelen', '2026-11-02', 'Follow-up Required', 44, 'Major', 'Joint gap 38mm, Soffit efflorescence', 'Pier 2 bearing seat shows moisture staining.', 'Coordinate with PRJ-VZG-2026-02 contractor.', 'DEMO_PHOTO_KP02_BRIDGE.png');
  insertInsp.run('insp-05', 'ast-01', 'Sanya Morven', '2026-10-12', 'Completed', 52, 'Moderate', 'Rut depth 16mm, Curb drainage clear', 'Coastal bus bay approaches require resurfacing.', 'Included in PRJ-VZG-2026-03.', 'DEMO_PHOTO_MV01_ARTERIAL.png');
  insertInsp.run('insp-06', 'ast-12', 'Sanya Morven', '2026-11-11', 'Follow-up Required', 49, 'Major', 'Sluice gate torque high, Weir crack 4mm', 'Embankment interceptor needs mechanical servicing.', 'Schedule pump/sluice overhaul.', 'DEMO_PHOTO_KP12_WEIR.png');

  // Work Orders across lifecycle states
  const insertWO = db.prepare(
    `INSERT INTO work_orders (id, org_id, wo_code, asset_id, source_inspection_id, source_cv_job_id, title, description, assigned_team, priority, status, due_date, estimated_cost, actual_cost, is_recurring, completion_evidence, is_synthetic, created_at)
     VALUES (?, 'org-vizag', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
  );
  insertWO.run('wo-01', 'WO-VZG-101', 'ast-03', 'insp-01', null, 'Emergency Port Culvert Desilting', 'Vacuum-dredge 42cm silt deposit and replace neoprene seal at Berth 4.', 'Drainage Rapid Squad', 'Emergency', 'In Progress', '2026-12-10', 185000, 92000, 1, '', '2026-11-19');
  insertWO.run('wo-02', 'WO-VZG-102', 'ast-06', 'insp-03', 'cv-01', 'Gajuwaka Freight Lane Pothole & Base Patching', 'Full-depth asphalt mill-and-fill across 11 distressed freight zones.', 'Heavy Pavements Unit', 'High', 'Requested', '2026-12-18', 240000, 0, 1, '', '2026-11-23');
  insertWO.run('wo-03', 'WO-VZG-103', 'ast-12', 'insp-06', null, 'Meghadrigedda Interceptor Sluice Actuator Service', 'Lubricate and recalibrate floodwall sluice actuators.', 'Hydro-Mech Crew B', 'High', 'Approved', '2026-12-15', 110000, 0, 0, '', '2026-11-13');
  insertWO.run('wo-04', 'WO-VZG-104', 'ast-16', null, null, 'Gajuwaka Process Water Cathodic Anode Replacement', 'Replace depleted magnesium anodes along Segment C.', 'Water Utility Crew 3', 'Medium', 'Assigned', '2026-12-28', 95000, 0, 0, '', '2026-11-25');
  insertWO.run('wo-05', 'WO-VZG-105', 'ast-18', null, null, 'MVP North Trunk Manhole M-14 Crown Collar Repair', 'Reinforce brick collar and seal groundwater infiltration.', 'Masonry Drainage Unit', 'High', 'Verification', '2026-12-05', 78000, 74500, 0, 'Pre/post collar grout test passed (Inspector verified).', '2026-11-04');
  insertWO.run('wo-06', 'WO-VZG-106', 'ast-11', null, null, 'MVP Ring LED Driver Replacement (9 Poles)', 'Replace surge-damaged LED drivers at Sector 3.', 'Electrical Ops', 'Low', 'Closed', '2026-11-20', 34000, 31800, 0, 'Luminance test 100% nominal.', '2026-10-29');

  // Finance Transactions
  const insertTx = db.prepare(
    `INSERT INTO finance_transactions (id, org_id, project_id, work_order_id, asset_id, district_name, contractor_name, category, stage, amount, tx_date, reference_note, is_synthetic)
     VALUES (?, 'org-vizag', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
  );
  insertTx.run('tx-01', 'proj-01', null, 'ast-03', 'Vizag Port & Harbour', 'Valkor Civil Engineering Ltd', 'Capital Works', 'Approved Budget', 2550000, '2026-04-01', 'FY26-VP-CAP-01');
  insertTx.run('tx-02', 'proj-01', null, 'ast-03', 'Vizag Port & Harbour', 'Valkor Civil Engineering Ltd', 'Capital Works', 'Actual Spend', 1620000, '2026-10-30', 'IPC-03 Culvert Progress');
  insertTx.run('tx-03', 'proj-02', null, 'ast-02', 'Kancharapalem & Pendurthi', 'Trelis Structural Works', 'Capital Works', 'Approved Budget', 3800000, '2026-02-01', 'FY26-KP-CAP-02');
  insertTx.run('tx-04', 'proj-02', null, 'ast-02', 'Kancharapalem & Pendurthi', 'Trelis Structural Works', 'Capital Works', 'Actual Spend', 3120000, '2026-11-10', 'IPC-05 Bearing & Deck');
  insertTx.run('tx-05', 'proj-03', null, 'ast-01', 'MVP Colony & Beach Rd', 'Ardent Pavements Consortium', 'Capital Works', 'Actual Spend', 910000, '2026-11-05', 'IPC-02 Milling');
  insertTx.run('tx-06', 'proj-04', null, 'ast-05', 'Madhurawada Hills', 'NordicFlow Controls', 'Capital Works', 'Actual Spend', 792000, '2026-08-22', 'Final Completion Cert');
  insertTx.run('tx-07', null, 'wo-01', 'ast-03', 'Vizag Port & Harbour', 'Drainage Rapid Squad', 'Emergency Repair', 'Actual Spend', 92000, '2026-11-28', 'Interim Desilting Spend');
  insertTx.run('tx-08', null, 'wo-06', 'ast-11', 'MVP Colony & Beach Rd', 'Municipal Energy Unit', 'Routine Maintenance', 'Actual Spend', 31800, '2026-11-18', 'Closed WO-VZG-106');

  // Seed Dataset (28 records with realistic variation + 2 missing values + 1 duplicate)
  const mlRows: Array<Record<string, unknown>> = [];
  for (let i = 0; i < 28; i++) {
    const ageYears = 2 + (i % 18) + (i % 3);
    const trafficLoad = 25 + ((i * 11) % 75);
    const moistureIndex = 18 + ((i * 7) % 62);
    const condScore = Math.max(18, Math.min(95, Math.round(94 - ageYears * 1.9 - trafficLoad * 0.25 - moistureIndex * 0.18 + ((i % 5) - 2))));
    const maintCost = Math.round(28000 + ageYears * 4200 + trafficLoad * 1350 + (100 - condScore) * 1800);
    const highRisk = condScore < 55 ? 1 : 0;
    mlRows.push({
      segment_id: `VZG-SEG-${String(i + 1).padStart(3, '0')}`,
      district: ['MVP Colony & Beach Rd', 'Madhurawada Hills', 'Vizag Port & Harbour', 'Gajuwaka Industrial Zone', 'Kailasagiri Greenbelt', 'Kancharapalem & Pendurthi'][i % 6],
      age_years: i === 7 ? null : ageYears,
      traffic_load_idx: trafficLoad,
      moisture_index: i === 19 ? null : moistureIndex,
      condition_score: condScore,
      maintenance_cost_inr: maintCost,
      high_risk_flag: highRisk,
    });
  }
  mlRows.push({ ...mlRows[2] });

  const mlCols = [
    'segment_id',
    'district',
    'age_years',
    'traffic_load_idx',
    'moisture_index',
    'condition_score',
    'maintenance_cost_inr',
    'high_risk_flag',
  ];

  db.prepare(
    `INSERT INTO datasets (id, org_id, name, source_type, row_count, column_count, columns_json, rows_json, cleaning_log, status, created_by, created_at)
     VALUES (?, 'org-vizag', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    'ds-vizag-maint',
    'Vizag Twin City Pavement & Asset Maintenance Telemetry (DEMO/SYNTHETIC)',
    'Synthetic Seed',
    mlRows.length,
    mlCols.length,
    JSON.stringify(mlCols),
    JSON.stringify(mlRows),
    JSON.stringify(['Seeded with 2 intentional missing values and 1 duplicate row for data-cleaning verification.']),
    'Raw',
    'System Seed',
    now
  );

  // Sample Computer Vision Job (clearly marked DEMO/SYNTHETIC sample)
  db.prepare(
    `INSERT INTO cv_jobs (id, org_id, asset_id, media_name, media_type, task_type, model_name, model_version, is_demo_sample, detections_json, summary_note, limitations, reviewer_status, reviewer_notes, linked_inspection_id, linked_work_order_id, processed_at)
     VALUES (?, 'org-vizag', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    'cv-01',
    'ast-06',
    'DEMO_SAMPLE_GAJUWAKA_KM3.png',
    'image',
    'Pothole Detection',
    'InfraCV Local Sobel-Contour Surface Inspector',
    '1.2.0-local',
    1,
    JSON.stringify([
      { label: 'Suspected Pothole / Depression', confidence: 0.84, x: 0.25, y: 0.37, w: 0.25, h: 0.25, severity: 'Severe' },
      { label: 'Surface Distress / Raveling', confidence: 0.68, x: 0.58, y: 0.5, w: 0.17, h: 0.25, severity: 'Moderate' },
    ]),
    'DEMO/SYNTHETIC SAMPLE: Preliminary visual observation flagged 2 surface distress regions on Gajuwaka Heavy Freight Way.',
    'Preliminary visual observation only. Local pixel-gradient analysis cannot detect subsurface structural failure or certify safety.',
    'Confirmed',
    'Verified on site by Inspector Sanya Morven; linked to WO-VZG-102.',
    'insp-03',
    'wo-02',
    '2026-11-22T14:20:00Z'
  );

  // Human-in-the-loop Approval Request queued for demonstration
  db.prepare(
    `INSERT INTO approval_requests (id, org_id, requested_by_agent, action_type, target_entity_type, target_entity_id, summary, payload_json, status, reviewed_by, created_at)
     VALUES (?, 'org-vizag', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    'apr-01',
    'Workflow Agent',
    'Approve Work Order',
    'work_order',
    'wo-02',
    'Approve WO-VZG-102 (Gajuwaka Freight Lane Pothole & Base Patching, est. ₹240,000) linked to confirmed CV finding cv-01.',
    JSON.stringify({ nextStatus: 'Approved', wo_code: 'WO-VZG-102' }),
    'Pending Human Approval',
    null,
    now
  );

  // Initial Audit Log
  db.prepare(
    `INSERT INTO audit_logs (id, org_id, actor_name, actor_role, action, entity_type, entity_id, details, created_at)
     VALUES (?, 'org-vizag', ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    'aud-01',
    'System Seed',
    'System Administrator',
    'SEED_DEMO_BASELINE',
    'organization',
    'org-vizag',
    'Initialized Vizag Twin City DEMO/SYNTHETIC baseline with 6 districts, 20 assets, 4 projects, 6 inspections, 6 work orders, and local datasets.',
    now
  );
}
