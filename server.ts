import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';
import {
  cleanDataset,
  parseCsvText,
  profileDataset,
  trainLocalModel,
  type CleaningRule,
} from './src/lib/analytics.ts';
import { runScopedAssistant, type AgentName } from './src/lib/assistant.ts';
import { runSyntheticScenarioSimulation, type ScenarioType } from './src/lib/simulation.ts';
import { buildSeededCVTrainingSamples, trainVisionModel } from './src/lib/vision.ts';
import {
  ROLE_PERMISSIONS,
  conditionBandFromScore,
  db,
  hashPassword,
  initSchema,
  seedVizagTwinCity,
  verifyPassword,
} from './src/server/db.ts';
import type {
  AuthUser,
  CVJob,
  CVModelRecord,
  CVTrainingSample,
  District,
  FinanceTransaction,
  InfraAsset,
  InfraProject,
  InspectionRecord,
  MLModelRecord,
  ScenarioRun,
  UserRole,
  WorkOrder,
} from './src/types/infra.ts';

dotenv.config();

initSchema();
seedVizagTwinCity(false);

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function uid(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

function signToken(payload: { userId: string; orgId: string; exp: number }): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): { userId: string; orgId: string; exp: number } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      userId: string;
      orgId: string;
      exp: number;
    };
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function loadAuthUser(userId: string): AuthUser | null {
  const row = db
    .prepare(
      `SELECT u.id, u.org_id, o.name as org_name, u.name, u.email, u.role, u.department
       FROM users u JOIN organizations o ON u.org_id = o.id WHERE u.id = ?`
    )
    .get(userId) as
    | {
        id: string;
        org_id: string;
        org_name: string;
        name: string;
        email: string;
        role: UserRole;
        department: string;
      }
    | undefined;
  if (!row) return null;
  return {
    ...row,
    permissions: ROLE_PERMISSIONS[row.role] ?? ['overview:read'],
  };
}

function logAudit(user: AuthUser, action: string, entityType: string, entityId: string, details: string): void {
  db.prepare(
    `INSERT INTO audit_logs (id, org_id, actor_name, actor_role, action, entity_type, entity_id, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(uid('aud'), user.org_id, user.name, user.role, action, entityType, entityId, details, new Date().toISOString());
}

interface AuthedRequest extends Request {
  authUser?: AuthUser;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication token required.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid.' });
    return;
  }
  const user = loadAuthUser(payload.userId);
  if (!user || user.org_id !== payload.orgId) {
    res.status(401).json({ error: 'User account not found.' });
    return;
  }
  req.authUser = user;
  next();
}

function hasPerm(user: AuthUser, perm: string): boolean {
  return user.permissions.includes('*') || user.permissions.includes(perm);
}

function requirePermission(perm: string) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const user = req.authUser;
    if (!user || !hasPerm(user, perm)) {
      res.status(403).json({ error: `Insufficient permissions: "${perm}" required for role ${user?.role ?? 'unknown'}.` });
      return;
    }
    next();
  };
}

function getOrgAssets(orgId: string): InfraAsset[] {
  return db
    .prepare(
      `SELECT a.*, d.name as district_name
       FROM assets a JOIN districts d ON a.district_id = d.id
       WHERE a.org_id = ? ORDER BY a.asset_code ASC`
    )
    .all(orgId) as unknown as InfraAsset[];
}

function getOrgDistricts(orgId: string): District[] {
  return db.prepare('SELECT * FROM districts WHERE org_id = ? ORDER BY name ASC').all(orgId) as unknown as District[];
}

function getOrgProjects(orgId: string): InfraProject[] {
  const projects = db
    .prepare(
      `SELECT p.*, d.name as district_name
       FROM projects p JOIN districts d ON p.district_id = d.id
       WHERE p.org_id = ? ORDER BY p.project_code ASC`
    )
    .all(orgId) as unknown as InfraProject[];
  const msStmt = db.prepare('SELECT * FROM project_milestones WHERE project_id = ? ORDER BY due_date ASC');
  return projects.map((p) => ({
    ...p,
    milestones: msStmt.all(p.id) as unknown as InfraProject['milestones'],
  }));
}

function getOrgInspections(orgId: string): InspectionRecord[] {
  return db
    .prepare(
      `SELECT i.*, a.asset_code, a.name as asset_name, d.name as district_name
       FROM inspections i
       JOIN assets a ON i.asset_id = a.id
       JOIN districts d ON a.district_id = d.id
       WHERE i.org_id = ? ORDER BY i.inspection_date DESC`
    )
    .all(orgId) as unknown as InspectionRecord[];
}

function getOrgWorkOrders(orgId: string): WorkOrder[] {
  return db
    .prepare(
      `SELECT w.*, a.asset_code, a.name as asset_name, d.name as district_name
       FROM work_orders w
       JOIN assets a ON w.asset_id = a.id
       JOIN districts d ON a.district_id = d.id
       WHERE w.org_id = ? ORDER BY w.created_at DESC`
    )
    .all(orgId) as unknown as WorkOrder[];
}

function getOrgTransactions(orgId: string): FinanceTransaction[] {
  return db
    .prepare('SELECT * FROM finance_transactions WHERE org_id = ? ORDER BY tx_date DESC')
    .all(orgId) as unknown as FinanceTransaction[];
}

function getOrgModels(orgId: string): MLModelRecord[] {
  const rows = db
    .prepare('SELECT * FROM ml_models WHERE org_id = ? ORDER BY trained_at DESC')
    .all(orgId) as unknown as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    ...(r as unknown as MLModelRecord),
    feature_columns: JSON.parse(String(r.feature_columns_json || '[]')) as string[],
  }));
}

function getOrgCVJobs(orgId: string): CVJob[] {
  return db
    .prepare(
      `SELECT c.*, a.asset_code, a.name as asset_name
       FROM cv_jobs c JOIN assets a ON c.asset_id = a.id
       WHERE c.org_id = ? ORDER BY c.processed_at DESC`
    )
    .all(orgId) as unknown as CVJob[];
}

function getOrgCVModels(orgId: string): CVModelRecord[] {
  return db
    .prepare('SELECT * FROM cv_models WHERE org_id = ? ORDER BY trained_at DESC')
    .all(orgId) as unknown as CVModelRecord[];
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  // Auth routes
  app.get('/api/auth/demo-accounts', (_req, res) => {
    const accounts = db
      .prepare(
        `SELECT u.id, u.name, u.email, u.role, u.department, o.name as org_name
         FROM users u JOIN organizations o ON u.org_id = o.id WHERE u.is_demo = 1 ORDER BY u.id`
      )
      .all();
    res.json({ accounts });
  });

  app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body as { email?: string; password?: string };
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const row = db
      .prepare('SELECT id, org_id, password_hash FROM users WHERE email = ?')
      .get(email.trim().toLowerCase()) as { id: string; org_id: string; password_hash: string } | undefined;
    if (!row || !verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const user = loadAuthUser(row.id);
    if (!user) {
      res.status(401).json({ error: 'Account unavailable.' });
      return;
    }
    const token = signToken({ userId: user.id, orgId: user.org_id, exp: Date.now() + 12 * 3600 * 1000 });
    logAudit(user, 'USER_LOGIN', 'user', user.id, `Signed in as ${user.role}`);
    res.json({ token, user });
  });

  app.post('/api/auth/demo-session', (req, res) => {
    const { userId } = (req.body || {}) as { userId?: string };
    const targetId = userId || 'u-admin';
    const row = db
      .prepare('SELECT id, org_id, is_demo FROM users WHERE id = ?')
      .get(targetId) as { id: string; org_id: string; is_demo: number } | undefined;
    if (!row || row.is_demo !== 1) {
      res.status(404).json({ error: 'Demo profile not found.' });
      return;
    }
    const user = loadAuthUser(row.id);
    if (!user) {
      res.status(404).json({ error: 'Demo profile unavailable.' });
      return;
    }
    const token = signToken({ userId: user.id, orgId: user.org_id, exp: Date.now() + 12 * 3600 * 1000 });
    logAudit(user, 'DEMO_ROLE_SWITCH', 'user', user.id, `Activated Vizag Twin City DEMO session as ${user.role}`);
    res.json({ token, user });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: req.authUser });
  });

  // Overview
  app.get('/api/overview', requireAuth, requirePermission('overview:read'), (req: AuthedRequest, res) => {
    const orgId = req.authUser!.org_id;
    const districts = getOrgDistricts(orgId);
    const assets = getOrgAssets(orgId);
    const projects = getOrgProjects(orgId);
    const inspections = getOrgInspections(orgId);
    const workOrders = getOrgWorkOrders(orgId);

    const today = '2026-12-07';
    const overdueWorkOrders = workOrders.filter((w) => w.status !== 'Closed' && w.due_date < today);
    const inspectedAssetIds = new Set(inspections.map((i) => i.asset_id));

    res.json({
      districts,
      assets,
      projects,
      inspections,
      workOrders,
      summary: {
        totalAssets: assets.length,
        avgCondition: assets.length
          ? Math.round((assets.reduce((s, a) => s + a.condition_score, 0) / assets.length) * 10) / 10
          : 0,
        activeProjects: projects.filter((p) => p.status === 'In Progress' || p.status === 'Delayed').length,
        delayedProjects: projects.filter((p) => p.status === 'Delayed').length,
        totalApprovedBudget: projects.reduce((s, p) => s + p.approved_budget, 0),
        totalActualSpend: projects.reduce((s, p) => s + p.actual_expenditure, 0),
        openWorkOrders: workOrders.filter((w) => w.status !== 'Closed').length,
        overdueWorkOrders: overdueWorkOrders.length,
        inspectionCoveragePct: assets.length ? Math.round((inspectedAssetIds.size / assets.length) * 100) : 0,
      },
    });
  });

  // Districts
  app.get('/api/districts', requireAuth, (req: AuthedRequest, res) => {
    res.json({ districts: getOrgDistricts(req.authUser!.org_id) });
  });

  // Infrastructure Registry
  app.get('/api/assets', requireAuth, requirePermission('assets:read'), (req: AuthedRequest, res) => {
    res.json({ assets: getOrgAssets(req.authUser!.org_id) });
  });

  app.post('/api/assets', requireAuth, requirePermission('assets:write'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const body = req.body as Partial<InfraAsset>;
    if (!body.name || !body.asset_type || !body.district_id || body.condition_score === undefined) {
      res.status(400).json({ error: 'Asset name, type, district, and condition score are required.' });
      return;
    }
    const district = db
      .prepare('SELECT id, map_x, map_y, map_w, map_h FROM districts WHERE id = ? AND org_id = ?')
      .get(body.district_id, user.org_id) as
      | { id: string; map_x: number; map_y: number; map_w: number; map_h: number }
      | undefined;
    if (!district) {
      res.status(400).json({ error: 'Invalid district for organization.' });
      return;
    }

    const score = Math.max(0, Math.min(100, Number(body.condition_score)));
    const id = uid('ast');
    const code = body.asset_code?.trim() || `VZG-${body.asset_type.slice(0, 2).toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`;
    const mx = body.map_x ?? Math.round(district.map_x + 40 + Math.random() * Math.max(40, district.map_w - 80));
    const my = body.map_y ?? Math.round(district.map_y + 40 + Math.random() * Math.max(40, district.map_h - 80));

    db.prepare(
      `INSERT INTO assets (id, org_id, asset_code, name, asset_type, district_id, ward, location_label, ownership, installation_year, estimated_value, condition_score, condition_band, criticality, risk_category, lifecycle_status, length_km, map_x, map_y, last_inspected_at, notes, is_synthetic, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
    ).run(
      id,
      user.org_id,
      code,
      body.name.trim(),
      body.asset_type,
      body.district_id,
      body.ward?.trim() || 'Ward 1',
      body.location_label?.trim() || 'Municipal Sector',
      body.ownership?.trim() || user.org_name,
      body.installation_year ?? null,
      Number(body.estimated_value ?? 500000),
      score,
      conditionBandFromScore(score),
      body.criticality || 'Medium',
      body.risk_category || (score < 45 ? 'Severe' : score < 65 ? 'High' : 'Low'),
      body.lifecycle_status || 'Operational',
      body.length_km ?? null,
      mx,
      my,
      null,
      body.notes?.trim() || '',
      new Date().toISOString()
    );

    logAudit(user, 'CREATE_ASSET', 'asset', id, `Registered ${code} (${body.name})`);
    res.status(201).json({ id, asset_code: code });
  });

  app.patch('/api/assets/:id', requireAuth, requirePermission('assets:write'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const existing = db
      .prepare('SELECT id FROM assets WHERE id = ? AND org_id = ?')
      .get(req.params.id, user.org_id) as { id: string } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Asset not found.' });
      return;
    }
    const { lifecycle_status, condition_score, risk_category, notes } = req.body as Partial<InfraAsset>;
    if (condition_score !== undefined) {
      const s = Math.max(0, Math.min(100, Number(condition_score)));
      db.prepare('UPDATE assets SET condition_score = ?, condition_band = ? WHERE id = ? AND org_id = ?').run(
        s,
        conditionBandFromScore(s),
        req.params.id,
        user.org_id
      );
    }
    if (lifecycle_status) {
      db.prepare('UPDATE assets SET lifecycle_status = ? WHERE id = ? AND org_id = ?').run(
        lifecycle_status,
        req.params.id,
        user.org_id
      );
    }
    if (risk_category) {
      db.prepare('UPDATE assets SET risk_category = ? WHERE id = ? AND org_id = ?').run(
        risk_category,
        req.params.id,
        user.org_id
      );
    }
    if (notes !== undefined) {
      db.prepare('UPDATE assets SET notes = ? WHERE id = ? AND org_id = ?').run(notes, req.params.id, user.org_id);
    }
    logAudit(user, 'UPDATE_ASSET', 'asset', req.params.id, 'Updated asset condition or lifecycle fields');
    res.json({ ok: true });
  });

  // Planning & Needs
  app.get('/api/planning', requireAuth, requirePermission('planning:read'), (req: AuthedRequest, res) => {
    const rows = db
      .prepare(
        `SELECT p.*, d.name as district_name
         FROM planning_needs p JOIN districts d ON p.district_id = d.id
         WHERE p.org_id = ? ORDER BY p.computed_priority_score DESC`
      )
      .all(req.authUser!.org_id);
    res.json({ needs: rows });
  });

  app.post('/api/planning', requireAuth, requirePermission('planning:write'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const b = req.body as Record<string, unknown>;
    if (!b.title || !b.district_id || !b.asset_type) {
      res.status(400).json({ error: 'Title, district, and asset type are required.' });
      return;
    }
    const urgency = Number(b.urgency_score ?? 7);
    const impact = Number(b.impact_score ?? 7);
    const equity = Number(b.equity_score ?? 7);
    const priority = Math.round((urgency * 0.4 + impact * 0.35 + equity * 0.25) * 100) / 10;
    const id = uid('need');
    db.prepare(
      `INSERT INTO planning_needs (id, org_id, title, district_id, asset_type, service_gap_summary, beneficiaries_est, estimated_cost, urgency_score, impact_score, equity_score, computed_priority_score, evidence_ref, status, converted_project_id, is_synthetic, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Under Review', NULL, 0, ?)`
    ).run(
      id,
      user.org_id,
      String(b.title),
      String(b.district_id),
      String(b.asset_type),
      String(b.service_gap_summary ?? ''),
      Number(b.beneficiaries_est ?? 10000),
      Number(b.estimated_cost ?? 500000),
      urgency,
      impact,
      equity,
      priority,
      String(b.evidence_ref ?? 'Field Assessment'),
      new Date().toISOString()
    );
    logAudit(user, 'CREATE_PLANNING_NEED', 'planning_need', id, `Captured planning need "${String(b.title)}"`);
    res.status(201).json({ id });
  });

  app.post('/api/planning/:id/convert', requireAuth, requirePermission('projects:write'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const need = db
      .prepare('SELECT * FROM planning_needs WHERE id = ? AND org_id = ?')
      .get(req.params.id, user.org_id) as Record<string, unknown> | undefined;
    if (!need) {
      res.status(404).json({ error: 'Planning need not found.' });
      return;
    }
    const projId = uid('proj');
    const projCode = `PRJ-VZG-${Math.floor(2027 + Math.random() * 5)}-${Math.floor(10 + Math.random() * 89)}`;
    db.prepare(
      `INSERT INTO projects (id, org_id, project_code, title, district_id, asset_id, contractor_name, status, planned_budget, approved_budget, committed_amount, actual_expenditure, progress_pct, start_date, target_end_date, actual_end_date, risk_level, approval_history, change_requests_notes, is_synthetic)
       VALUES (?, ?, ?, ?, ?, NULL, 'Pending Tender', 'Proposed', ?, ?, 0, 0, 0, ?, ?, NULL, 'Moderate', ?, '', 0)`
    ).run(
      projId,
      user.org_id,
      projCode,
      String(need.title),
      String(need.district_id),
      Number(need.estimated_cost),
      Number(need.estimated_cost),
      new Date().toISOString().slice(0, 10),
      '2027-12-31',
      `Converted from Planning Need ${need.id} by ${user.name}`
    );
    db.prepare('UPDATE planning_needs SET status = ?, converted_project_id = ? WHERE id = ? AND org_id = ?').run(
      'Approved for Project',
      projId,
      req.params.id,
      user.org_id
    );
    logAudit(user, 'CONVERT_NEED_TO_PROJECT', 'project', projId, `Converted need ${need.id} to ${projCode}`);
    res.status(201).json({ projectId: projId, projectCode: projCode });
  });

  // Projects
  app.get('/api/projects', requireAuth, requirePermission('projects:read'), (req: AuthedRequest, res) => {
    res.json({ projects: getOrgProjects(req.authUser!.org_id) });
  });

  app.post('/api/projects', requireAuth, requirePermission('projects:write'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const b = req.body as Partial<InfraProject>;
    if (!b.title || !b.district_id || !b.planned_budget) {
      res.status(400).json({ error: 'Project title, district, and planned budget are required.' });
      return;
    }
    const id = uid('proj');
    const code = b.project_code?.trim() || `PRJ-VZG-${Math.floor(100 + Math.random() * 899)}`;
    db.prepare(
      `INSERT INTO projects (id, org_id, project_code, title, district_id, asset_id, contractor_name, status, planned_budget, approved_budget, committed_amount, actual_expenditure, progress_pct, start_date, target_end_date, actual_end_date, risk_level, approval_history, change_requests_notes, is_synthetic)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, 0)`
    ).run(
      id,
      user.org_id,
      code,
      b.title.trim(),
      b.district_id,
      b.asset_id || null,
      b.contractor_name?.trim() || 'TBD Contractor',
      b.status || 'Proposed',
      Number(b.planned_budget),
      Number(b.approved_budget ?? b.planned_budget),
      Number(b.committed_amount ?? 0),
      Number(b.actual_expenditure ?? 0),
      Number(b.progress_pct ?? 0),
      b.start_date || new Date().toISOString().slice(0, 10),
      b.target_end_date || '2027-09-30',
      b.risk_level || 'Moderate',
      `Created by ${user.name} (${user.role})`,
      b.change_requests_notes || ''
    );
    logAudit(user, 'CREATE_PROJECT', 'project', id, `Created project ${code}: ${b.title}`);
    res.status(201).json({ id, project_code: code });
  });

  app.patch('/api/projects/:id', requireAuth, requirePermission('projects:write'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const existing = db
      .prepare('SELECT * FROM projects WHERE id = ? AND org_id = ?')
      .get(req.params.id, user.org_id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const b = req.body as Partial<InfraProject>;
    const nextStatus = b.status ?? String(existing.status);
    const nextProgress = b.progress_pct !== undefined ? Number(b.progress_pct) : Number(existing.progress_pct);
    const nextActual = b.actual_expenditure !== undefined ? Number(b.actual_expenditure) : Number(existing.actual_expenditure);
    const historyNote =
      b.status && b.status !== existing.status
        ? `${String(existing.approval_history)}; ${b.status} by ${user.name} (${new Date().toISOString().slice(0, 10)})`
        : String(existing.approval_history);

    db.prepare(
      `UPDATE projects SET status = ?, progress_pct = ?, actual_expenditure = ?, approval_history = ?, change_requests_notes = ?
       WHERE id = ? AND org_id = ?`
    ).run(
      nextStatus,
      Math.max(0, Math.min(100, nextProgress)),
      Math.max(0, nextActual),
      historyNote,
      b.change_requests_notes ?? String(existing.change_requests_notes),
      req.params.id,
      user.org_id
    );
    logAudit(user, 'UPDATE_PROJECT', 'project', req.params.id, `Updated status=${nextStatus}, progress=${nextProgress}%`);
    res.json({ ok: true });
  });

  // Inspections (append-only condition history)
  app.get('/api/inspections', requireAuth, requirePermission('inspections:read'), (req: AuthedRequest, res) => {
    res.json({ inspections: getOrgInspections(req.authUser!.org_id) });
  });

  app.post('/api/inspections', requireAuth, requirePermission('inspections:write'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const b = req.body as Partial<InspectionRecord>;
    if (!b.asset_id || b.observed_condition_score === undefined || !b.severity) {
      res.status(400).json({ error: 'Asset, observed condition score, and severity are required.' });
      return;
    }
    const asset = db
      .prepare('SELECT id, asset_code FROM assets WHERE id = ? AND org_id = ?')
      .get(b.asset_id, user.org_id) as { id: string; asset_code: string } | undefined;
    if (!asset) {
      res.status(404).json({ error: 'Asset not found in organization.' });
      return;
    }
    const score = Math.max(0, Math.min(100, Number(b.observed_condition_score)));
    const inspDate = b.inspection_date || new Date().toISOString().slice(0, 10);
    const id = uid('insp');

    db.prepare(
      `INSERT INTO inspections (id, org_id, asset_id, inspector_name, inspection_date, status, observed_condition_score, severity, checklist_summary, notes, follow_up_action, evidence_label, is_synthetic)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
    ).run(
      id,
      user.org_id,
      b.asset_id,
      b.inspector_name?.trim() || user.name,
      inspDate,
      b.status || (b.severity === 'Major' || b.severity === 'Critical' ? 'Follow-up Required' : 'Completed'),
      score,
      b.severity,
      b.checklist_summary?.trim() || 'Visual & structural checklist logged',
      b.notes?.trim() || '',
      b.follow_up_action?.trim() || 'None',
      b.evidence_label?.trim() || 'FIELD_LOG_ENTRY'
    );

    // Update current asset condition snapshot while preserving inspection history
    const nextRisk = score < 40 ? 'Severe' : score < 60 ? 'High' : score < 75 ? 'Moderate' : 'Low';
    db.prepare(
      'UPDATE assets SET condition_score = ?, condition_band = ?, risk_category = ?, last_inspected_at = ? WHERE id = ? AND org_id = ?'
    ).run(score, conditionBandFromScore(score), nextRisk, inspDate, b.asset_id, user.org_id);

    logAudit(user, 'LOG_INSPECTION', 'inspection', id, `Inspected ${asset.asset_code}: score=${score}, severity=${b.severity}`);
    res.status(201).json({ id });
  });

  // Work Orders
  app.get('/api/work-orders', requireAuth, requirePermission('workorders:read'), (req: AuthedRequest, res) => {
    res.json({ workOrders: getOrgWorkOrders(req.authUser!.org_id) });
  });

  app.post('/api/work-orders', requireAuth, requirePermission('workorders:write'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const b = req.body as Partial<WorkOrder>;
    if (!b.asset_id || !b.title || !b.assigned_team) {
      res.status(400).json({ error: 'Asset, work order title, and assigned team are required.' });
      return;
    }
    const asset = db
      .prepare('SELECT id, asset_code FROM assets WHERE id = ? AND org_id = ?')
      .get(b.asset_id, user.org_id) as { id: string; asset_code: string } | undefined;
    if (!asset) {
      res.status(404).json({ error: 'Asset not found.' });
      return;
    }
    const id = uid('wo');
    const code = `WO-VZG-${Math.floor(200 + Math.random() * 799)}`;
    db.prepare(
      `INSERT INTO work_orders (id, org_id, wo_code, asset_id, source_inspection_id, source_cv_job_id, title, description, assigned_team, priority, status, due_date, estimated_cost, actual_cost, is_recurring, completion_evidence, is_synthetic, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Requested', ?, ?, 0, ?, '', 0, ?)`
    ).run(
      id,
      user.org_id,
      code,
      b.asset_id,
      b.source_inspection_id || null,
      b.source_cv_job_id || null,
      b.title.trim(),
      b.description?.trim() || '',
      b.assigned_team.trim(),
      b.priority || 'Medium',
      b.due_date || '2027-01-15',
      Number(b.estimated_cost ?? 50000),
      b.is_recurring ? 1 : 0,
      new Date().toISOString().slice(0, 10)
    );
    logAudit(user, 'CREATE_WORK_ORDER', 'work_order', id, `Created ${code} on ${asset.asset_code}`);
    res.status(201).json({ id, wo_code: code });
  });

  app.patch('/api/work-orders/:id', requireAuth, requirePermission('workorders:write'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const existing = db
      .prepare(
        `SELECT w.*, d.name as district_name FROM work_orders w
         JOIN assets a ON w.asset_id = a.id JOIN districts d ON a.district_id = d.id
         WHERE w.id = ? AND w.org_id = ?`
      )
      .get(req.params.id, user.org_id) as (WorkOrder & { district_name: string }) | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Work order not found.' });
      return;
    }
    const b = req.body as Partial<WorkOrder>;
    if ((b.status === 'Approved' || b.status === 'Closed') && !hasPerm(user, 'workorders:approve')) {
      res.status(403).json({ error: `Role "${user.role}" cannot approve or close work orders.` });
      return;
    }
    const nextStatus = b.status ?? existing.status;
    const nextActual = b.actual_cost !== undefined ? Number(b.actual_cost) : existing.actual_cost;
    const nextEvidence = b.completion_evidence ?? existing.completion_evidence;

    db.prepare(
      'UPDATE work_orders SET status = ?, actual_cost = ?, completion_evidence = ?, assigned_team = ? WHERE id = ? AND org_id = ?'
    ).run(nextStatus, nextActual, nextEvidence, b.assigned_team ?? existing.assigned_team, req.params.id, user.org_id);

    if (nextStatus === 'Closed' && nextActual > 0) {
      db.prepare(
        `INSERT INTO finance_transactions (id, org_id, project_id, work_order_id, asset_id, district_name, contractor_name, category, stage, amount, tx_date, reference_note, is_synthetic)
         VALUES (?, ?, NULL, ?, ?, ?, ?, 'Routine Maintenance', 'Actual Spend', ?, ?, ?, 0)`
      ).run(
        uid('tx'),
        user.org_id,
        existing.id,
        existing.asset_id,
        existing.district_name,
        b.assigned_team ?? existing.assigned_team,
        nextActual,
        new Date().toISOString().slice(0, 10),
        `Closed ${existing.wo_code}`
      );
      db.prepare(
        `UPDATE assets SET lifecycle_status = 'Operational', condition_score = MIN(95, condition_score + 12) WHERE id = ? AND org_id = ?`
      ).run(existing.asset_id, user.org_id);
    }

    logAudit(user, 'UPDATE_WORK_ORDER', 'work_order', existing.id, `${existing.wo_code} -> ${nextStatus}`);
    res.json({ ok: true });
  });

  // Finance
  app.get('/api/finance', requireAuth, requirePermission('finance:read'), (req: AuthedRequest, res) => {
    const orgId = req.authUser!.org_id;
    const transactions = getOrgTransactions(orgId);
    const projects = getOrgProjects(orgId);
    const workOrders = getOrgWorkOrders(orgId);
    res.json({ transactions, projects, workOrders });
  });

  app.post('/api/finance', requireAuth, requirePermission('finance:write'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const b = req.body as Partial<FinanceTransaction>;
    if (!b.district_name || !b.contractor_name || !b.amount || !b.stage) {
      res.status(400).json({ error: 'District, contractor, stage, and amount are required.' });
      return;
    }
    const id = uid('tx');
    db.prepare(
      `INSERT INTO finance_transactions (id, org_id, project_id, work_order_id, asset_id, district_name, contractor_name, category, stage, amount, tx_date, reference_note, is_synthetic)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
    ).run(
      id,
      user.org_id,
      b.project_id || null,
      b.work_order_id || null,
      b.asset_id || null,
      b.district_name,
      b.contractor_name,
      b.category || 'Routine Maintenance',
      b.stage,
      Number(b.amount),
      b.tx_date || new Date().toISOString().slice(0, 10),
      b.reference_note || 'Manual ledger entry'
    );
    logAudit(user, 'CREATE_FINANCE_TX', 'finance_transaction', id, `Logged ${b.stage} ₹${b.amount}`);
    res.status(201).json({ id });
  });

  // Digital Twin Scenarios
  app.get('/api/scenarios', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare('SELECT * FROM scenarios WHERE org_id = ? ORDER BY created_at DESC')
      .all(req.authUser!.org_id);
    res.json({ scenarios: rows });
  });

  app.post('/api/scenarios/simulate', requireAuth, (req: AuthedRequest, res) => {
    const orgId = req.authUser!.org_id;
    const { scenarioType, intensityPct, targetDistrictId } = req.body as {
      scenarioType: ScenarioType;
      intensityPct: number;
      targetDistrictId: string | null;
    };
    const result = runSyntheticScenarioSimulation({
      scenarioType: scenarioType || 'Heavy Rainfall',
      intensityPct: Number(intensityPct ?? 65),
      targetDistrictId: targetDistrictId || null,
      districts: getOrgDistricts(orgId),
      assets: getOrgAssets(orgId),
      projects: getOrgProjects(orgId),
      workOrders: getOrgWorkOrders(orgId),
    });
    res.json({ simulation: result });
  });

  app.post('/api/scenarios/save', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const b = req.body as {
      name: string;
      scenarioType: ScenarioType;
      intensityPct: number;
      targetDistrictId: string | null;
      before: unknown;
      after: unknown;
      affectedAssets: unknown;
      explanation: string;
    };
    const id = uid('scn');
    db.prepare(
      `INSERT INTO scenarios (id, org_id, name, scenario_type, intensity_pct, target_district_id, before_snapshot_json, after_snapshot_json, affected_assets_json, explanation, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      user.org_id,
      b.name || `${b.scenarioType} (${b.intensityPct}%)`,
      b.scenarioType,
      Number(b.intensityPct),
      b.targetDistrictId || null,
      JSON.stringify(b.before),
      JSON.stringify(b.after),
      JSON.stringify(b.affectedAssets),
      b.explanation,
      user.name,
      new Date().toISOString()
    );
    logAudit(user, 'SAVE_SCENARIO_REPORT', 'scenario', id, `Saved synthetic scenario report: ${b.scenarioType}`);
    res.status(201).json({ id });
  });

  // Datasets & Analytics
  app.get('/api/datasets', requireAuth, requirePermission('analytics:read'), (req: AuthedRequest, res) => {
    const datasets = db
      .prepare('SELECT * FROM datasets WHERE org_id = ? ORDER BY created_at DESC')
      .all(req.authUser!.org_id);
    res.json({ datasets });
  });

  app.get('/api/datasets/:id/profile', requireAuth, requirePermission('analytics:read'), (req: AuthedRequest, res) => {
    const ds = db
      .prepare('SELECT * FROM datasets WHERE id = ? AND org_id = ?')
      .get(req.params.id, req.authUser!.org_id) as { columns_json: string; rows_json: string } | undefined;
    if (!ds) {
      res.status(404).json({ error: 'Dataset not found.' });
      return;
    }
    const cols = JSON.parse(ds.columns_json) as string[];
    const rows = JSON.parse(ds.rows_json) as Record<string, unknown>[];
    res.json({ profile: profileDataset(cols, rows) });
  });

  app.post('/api/datasets/upload', requireAuth, requirePermission('analytics:read'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const { name, csvText } = req.body as { name?: string; csvText?: string };
    if (!name || !csvText) {
      res.status(400).json({ error: 'Dataset name and CSV content are required.' });
      return;
    }
    try {
      const parsed = parseCsvText(csvText);
      const id = uid('ds');
      db.prepare(
        `INSERT INTO datasets (id, org_id, name, source_type, row_count, column_count, columns_json, rows_json, cleaning_log, status, created_by, created_at)
         VALUES (?, ?, ?, 'CSV Upload', ?, ?, ?, ?, ?, 'Validated', ?, ?)`
      ).run(
        id,
        user.org_id,
        name.trim(),
        parsed.rows.length,
        parsed.columns.length,
        JSON.stringify(parsed.columns),
        JSON.stringify(parsed.rows),
        JSON.stringify(['Parsed and validated CSV upload.']),
        user.name,
        new Date().toISOString()
      );
      logAudit(user, 'UPLOAD_DATASET', 'dataset', id, `Uploaded ${name} (${parsed.rows.length} rows)`);
      res.status(201).json({ id });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid CSV format.' });
    }
  });

  app.post('/api/datasets/:id/clean', requireAuth, requirePermission('analytics:read'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const ds = db
      .prepare('SELECT * FROM datasets WHERE id = ? AND org_id = ?')
      .get(req.params.id, user.org_id) as { columns_json: string; rows_json: string; cleaning_log: string } | undefined;
    if (!ds) {
      res.status(404).json({ error: 'Dataset not found.' });
      return;
    }
    const { rules } = req.body as { rules: CleaningRule[] };
    const cols = JSON.parse(ds.columns_json) as string[];
    const rows = JSON.parse(ds.rows_json) as Record<string, unknown>[];
    const prevLog = JSON.parse(ds.cleaning_log || '[]') as string[];

    const cleaned = cleanDataset(cols, rows, rules || ['drop_duplicates', 'impute_numeric_median']);
    const updatedLog = [...prevLog, ...cleaned.log];

    db.prepare('UPDATE datasets SET rows_json = ?, row_count = ?, cleaning_log = ?, status = ? WHERE id = ? AND org_id = ?').run(
      JSON.stringify(cleaned.rows),
      cleaned.rows.length,
      JSON.stringify(updatedLog),
      'Cleaned',
      req.params.id,
      user.org_id
    );
    logAudit(user, 'CLEAN_DATASET', 'dataset', req.params.id, cleaned.log.join(' | '));
    res.json({ cleaned });
  });

  // Admin ML Model Workspace
  app.get('/api/ml/models', requireAuth, requirePermission('ml:read'), (req: AuthedRequest, res) => {
    res.json({ models: getOrgModels(req.authUser!.org_id) });
  });

  app.post('/api/ml/train', requireAuth, requirePermission('ml:train'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const { name, datasetId, targetColumn, featureColumns, taskType } = req.body as {
      name: string;
      datasetId: string;
      targetColumn: string;
      featureColumns: string[];
      taskType: 'Regression (Maintenance Cost)' | 'Regression (Condition Score)' | 'Classification (High Risk Asset)';
    };
    const ds = db
      .prepare('SELECT * FROM datasets WHERE id = ? AND org_id = ?')
      .get(datasetId, user.org_id) as { rows_json: string } | undefined;
    if (!ds) {
      res.status(404).json({ error: 'Dataset not found.' });
      return;
    }
    const rows = JSON.parse(ds.rows_json) as Record<string, unknown>[];
    const mode = taskType.startsWith('Classification') ? 'classification' : 'regression';
    const result = trainLocalModel({
      rows,
      targetColumn,
      featureColumns: featureColumns || [],
      taskType: mode,
    });

    if (!result.success) {
      res.status(422).json({ error: result.reason, result });
      return;
    }

    const existingCount = (
      db.prepare('SELECT COUNT(*) as c FROM ml_models WHERE org_id = ?').get(user.org_id) as { c: number }
    ).c;
    const version = `1.${existingCount}.0`;
    const id = uid('mdl');

    db.prepare(
      `INSERT INTO ml_models (id, org_id, name, version, task_type, algorithm, dataset_id, target_column, feature_columns_json, train_size, test_size, metrics_json, training_logs, limitations, status, trained_by, trained_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Candidate', ?, ?)`
    ).run(
      id,
      user.org_id,
      name?.trim() || `${taskType} Model`,
      version,
      taskType,
      result.algorithm,
      datasetId,
      targetColumn,
      JSON.stringify(featureColumns),
      result.trainSize,
      result.testSize,
      JSON.stringify(result.metrics),
      result.trainingLogs.join('\n'),
      result.limitations,
      user.name,
      new Date().toISOString()
    );

    logAudit(user, 'TRAIN_ML_MODEL', 'ml_model', id, `Trained ${name} v${version} (${result.algorithm})`);
    res.status(201).json({ id, version, result });
  });

  app.patch('/api/ml/models/:id/status', requireAuth, requirePermission('ml:train'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const { status } = req.body as { status: 'Registered' | 'Deactivated' | 'Candidate' };
    db.prepare('UPDATE ml_models SET status = ? WHERE id = ? AND org_id = ?').run(status, req.params.id, user.org_id);
    logAudit(user, 'UPDATE_MODEL_STATUS', 'ml_model', req.params.id, `Model status -> ${status}`);
    res.json({ ok: true });
  });

  // Computer Vision (Independent Module & Model Trainer)
  app.get('/api/cv/models', requireAuth, requirePermission('cv:read'), (req: AuthedRequest, res) => {
    res.json({
      models: getOrgCVModels(req.authUser!.org_id),
      seededSamples: buildSeededCVTrainingSamples(),
    });
  });

  app.post('/api/cv/train', requireAuth, requirePermission('cv:train'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const { name, focusTask, customSamples, activate } = req.body as {
      name?: string;
      focusTask?: 'All Surface Distress' | 'Pothole Detection' | 'Visible Crack Identification';
      customSamples?: CVTrainingSample[];
      activate?: boolean;
    };
    const task = focusTask || 'All Surface Distress';
    const baseSamples = buildSeededCVTrainingSamples();
    const extra = Array.isArray(customSamples) ? customSamples : [];
    const allSamples = [...baseSamples, ...extra];

    const result = trainVisionModel(allSamples, task);
    if (!result.success) {
      res.status(422).json({ error: result.reason, result });
      return;
    }

    const existingCount = (
      db.prepare('SELECT COUNT(*) as c FROM cv_models WHERE org_id = ?').get(user.org_id) as { c: number }
    ).c;
    const version = `2.${existingCount}.0-cv`;
    const id = uid('cvm');
    const shouldActivate = activate !== false;

    if (shouldActivate) {
      db.prepare('UPDATE cv_models SET is_active = 0 WHERE org_id = ?').run(user.org_id);
    }

    db.prepare(
      `INSERT INTO cv_models (id, org_id, name, version, focus_task, algorithm, sample_count, train_size, val_size, metrics_json, config_json, training_logs, is_active, trained_by, trained_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      user.org_id,
      name?.trim() || `InfraCV Trained (${task})`,
      version,
      task,
      result.algorithm,
      allSamples.length,
      result.trainSize,
      result.valSize,
      JSON.stringify(result.metrics),
      JSON.stringify(result.config),
      result.trainingLogs.join('\n'),
      shouldActivate ? 1 : 0,
      user.name,
      new Date().toISOString()
    );

    logAudit(
      user,
      'TRAIN_CV_MODEL',
      'cv_model',
      id,
      `Trained CV model v${version} (${task}, F1=${result.metrics.f1}, Acc=${result.metrics.accuracy})`
    );
    res.status(201).json({ id, version, result });
  });

  app.patch('/api/cv/models/:id/activate', requireAuth, requirePermission('cv:train'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const existing = db
      .prepare('SELECT id, name, version FROM cv_models WHERE id = ? AND org_id = ?')
      .get(req.params.id, user.org_id) as { id: string; name: string; version: string } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'CV model not found.' });
      return;
    }
    db.prepare('UPDATE cv_models SET is_active = 0 WHERE org_id = ?').run(user.org_id);
    db.prepare('UPDATE cv_models SET is_active = 1 WHERE id = ? AND org_id = ?').run(req.params.id, user.org_id);
    logAudit(user, 'ACTIVATE_CV_MODEL', 'cv_model', req.params.id, `Activated ${existing.name} v${existing.version}`);
    res.json({ ok: true });
  });

  app.get('/api/cv/jobs', requireAuth, requirePermission('cv:read'), (req: AuthedRequest, res) => {
    res.json({ jobs: getOrgCVJobs(req.authUser!.org_id) });
  });

  app.post('/api/cv/jobs', requireAuth, requirePermission('cv:write'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const b = req.body as {
      assetId: string;
      mediaName: string;
      mediaType: 'image' | 'video-frame';
      taskType: CVJob['task_type'];
      modelName: string;
      modelVersion: string;
      isDemoSample: boolean;
      detections: unknown[];
      summaryNote: string;
      limitations: string;
    };
    if (!b.assetId || !b.mediaName) {
      res.status(400).json({ error: 'Asset ID and media name are required.' });
      return;
    }
    const id = uid('cv');
    db.prepare(
      `INSERT INTO cv_jobs (id, org_id, asset_id, media_name, media_type, task_type, model_name, model_version, is_demo_sample, detections_json, summary_note, limitations, reviewer_status, reviewer_notes, linked_inspection_id, linked_work_order_id, processed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending Review', '', NULL, NULL, ?)`
    ).run(
      id,
      user.org_id,
      b.assetId,
      b.mediaName,
      b.mediaType || 'image',
      b.taskType || 'Pothole Detection',
      b.modelName || 'InfraCV Local Sobel-Contour Surface Inspector',
      b.modelVersion || '1.2.0-local',
      b.isDemoSample ? 1 : 0,
      JSON.stringify(b.detections || []),
      b.summaryNote || '',
      b.limitations || 'Preliminary visual observation only.',
      new Date().toISOString()
    );
    logAudit(user, 'RUN_CV_ANALYSIS', 'cv_job', id, `Analyzed ${b.mediaName} for asset ${b.assetId}`);
    res.status(201).json({ id });
  });

  app.patch('/api/cv/jobs/:id/review', requireAuth, requirePermission('cv:write'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const { reviewerStatus, reviewerNotes, detections } = req.body as {
      reviewerStatus: CVJob['reviewer_status'];
      reviewerNotes: string;
      detections?: unknown[];
    };
    if (detections) {
      db.prepare('UPDATE cv_jobs SET reviewer_status = ?, reviewer_notes = ?, detections_json = ? WHERE id = ? AND org_id = ?').run(
        reviewerStatus,
        reviewerNotes || '',
        JSON.stringify(detections),
        req.params.id,
        user.org_id
      );
    } else {
      db.prepare('UPDATE cv_jobs SET reviewer_status = ?, reviewer_notes = ? WHERE id = ? AND org_id = ?').run(
        reviewerStatus,
        reviewerNotes || '',
        req.params.id,
        user.org_id
      );
    }
    logAudit(user, 'REVIEW_CV_JOB', 'cv_job', req.params.id, `Reviewer set status=${reviewerStatus}`);
    res.json({ ok: true });
  });

  app.post('/api/cv/jobs/:id/escalate', requireAuth, requirePermission('workorders:write'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const job = db
      .prepare('SELECT * FROM cv_jobs WHERE id = ? AND org_id = ?')
      .get(req.params.id, user.org_id) as CVJob | undefined;
    if (!job) {
      res.status(404).json({ error: 'CV job not found.' });
      return;
    }
    const { targetType } = req.body as { targetType: 'work_order' | 'inspection' };
    if (targetType === 'inspection') {
      const inspId = uid('insp');
      db.prepare(
        `INSERT INTO inspections (id, org_id, asset_id, inspector_name, inspection_date, status, observed_condition_score, severity, checklist_summary, notes, follow_up_action, evidence_label, is_synthetic)
         VALUES (?, ?, ?, ?, ?, 'Follow-up Required', 52, 'Major', ?, ?, 'Verify CV-flagged distress in field', ?, 0)`
      ).run(
        inspId,
        user.org_id,
        job.asset_id,
        user.name,
        new Date().toISOString().slice(0, 10),
        `CV Task: ${job.task_type} (${job.media_name})`,
        job.summary_note,
        job.media_name
      );
      db.prepare('UPDATE cv_jobs SET linked_inspection_id = ? WHERE id = ? AND org_id = ?').run(
        inspId,
        job.id,
        user.org_id
      );
      logAudit(user, 'ESCALATE_CV_TO_INSPECTION', 'inspection', inspId, `Created from CV job ${job.id}`);
      res.status(201).json({ inspectionId: inspId });
      return;
    }

    const woId = uid('wo');
    const woCode = `WO-CV-${Math.floor(300 + Math.random() * 699)}`;
    db.prepare(
      `INSERT INTO work_orders (id, org_id, wo_code, asset_id, source_inspection_id, source_cv_job_id, title, description, assigned_team, priority, status, due_date, estimated_cost, actual_cost, is_recurring, completion_evidence, is_synthetic, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Rapid Pavement Crew', 'High', 'Requested', '2027-01-10', 120000, 0, 0, '', 0, ?)`
    ).run(
      woId,
      user.org_id,
      woCode,
      job.asset_id,
      job.linked_inspection_id || null,
      job.id,
      `CV-Confirmed Repair: ${job.task_type}`,
      `${job.summary_note} | Reviewer: ${job.reviewer_notes || 'Confirmed'}`,
      new Date().toISOString().slice(0, 10)
    );
    db.prepare('UPDATE cv_jobs SET linked_work_order_id = ? WHERE id = ? AND org_id = ?').run(woId, job.id, user.org_id);
    logAudit(user, 'ESCALATE_CV_TO_WORKORDER', 'work_order', woId, `Created ${woCode} from CV job ${job.id}`);
    res.status(201).json({ workOrderId: woId, woCode });
  });

  // Scoped AI Assistant & Human Approval Queue
  app.post('/api/assistant/query', requireAuth, requirePermission('assistant:use'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const { query, agent } = req.body as { query: string; agent?: AgentName };
    if (!query || !query.trim()) {
      res.status(400).json({ error: 'Query text is required.' });
      return;
    }
    const orgId = user.org_id;
    const response = runScopedAssistant(
      query,
      {
        user,
        districts: getOrgDistricts(orgId),
        assets: getOrgAssets(orgId),
        projects: getOrgProjects(orgId),
        inspections: getOrgInspections(orgId),
        workOrders: getOrgWorkOrders(orgId),
        transactions: getOrgTransactions(orgId),
        models: getOrgModels(orgId),
        cvJobs: getOrgCVJobs(orgId),
        scenarios: db.prepare('SELECT * FROM scenarios WHERE org_id = ? ORDER BY created_at DESC').all(orgId) as unknown as ScenarioRun[],
      },
      agent
    );

    if (response.draftAction) {
      const aprId = uid('apr');
      db.prepare(
        `INSERT INTO approval_requests (id, org_id, requested_by_agent, action_type, target_entity_type, target_entity_id, summary, payload_json, status, reviewed_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Pending Human Approval', NULL, ?)`
      ).run(
        aprId,
        orgId,
        response.agent,
        response.draftAction.actionType,
        response.draftAction.targetEntityType,
        response.draftAction.targetEntityId,
        response.draftAction.summary,
        JSON.stringify(response.draftAction.payload),
        new Date().toISOString()
      );
    }

    logAudit(user, 'ASSISTANT_QUERY', 'assistant', response.agent, `Query: ${query.slice(0, 100)}`);
    res.json({ response });
  });

  app.get('/api/assistant/approvals', requireAuth, (req: AuthedRequest, res) => {
    const approvals = db
      .prepare('SELECT * FROM approval_requests WHERE org_id = ? ORDER BY created_at DESC')
      .all(req.authUser!.org_id);
    res.json({ approvals });
  });

  app.post('/api/assistant/approvals/:id/decide', requireAuth, requirePermission('workorders:approve'), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const { decision } = req.body as { decision: 'Approved' | 'Rejected' };
    const reqRow = db
      .prepare('SELECT * FROM approval_requests WHERE id = ? AND org_id = ?')
      .get(req.params.id, user.org_id) as Record<string, unknown> | undefined;
    if (!reqRow) {
      res.status(404).json({ error: 'Approval request not found.' });
      return;
    }

    db.prepare('UPDATE approval_requests SET status = ?, reviewed_by = ? WHERE id = ? AND org_id = ?').run(
      decision,
      `${user.name} (${user.role})`,
      req.params.id,
      user.org_id
    );

    if (decision === 'Approved' && reqRow.action_type === 'Approve Work Order') {
      db.prepare("UPDATE work_orders SET status = 'Approved' WHERE id = ? AND org_id = ?").run(
        String(reqRow.target_entity_id),
        user.org_id
      );
    }

    logAudit(user, 'HUMAN_APPROVAL_DECISION', 'approval_request', req.params.id, `${decision} (${reqRow.summary})`);
    res.json({ ok: true });
  });

  // Administration & Audit
  app.get('/api/admin/summary', requireAuth, (req: AuthedRequest, res) => {
    const orgId = req.authUser!.org_id;
    const organization = db.prepare('SELECT * FROM organizations WHERE id = ?').get(orgId);
    const users = db
      .prepare('SELECT id, org_id, name, email, role, department, is_demo, created_at FROM users WHERE org_id = ?')
      .all(orgId);
    const auditLogs = db
      .prepare('SELECT * FROM audit_logs WHERE org_id = ? ORDER BY created_at DESC LIMIT 80')
      .all(orgId);
    const models = getOrgModels(orgId);
    const datasets = db
      .prepare('SELECT id, name, source_type, row_count, column_count, status, created_by, created_at FROM datasets WHERE org_id = ?')
      .all(orgId);
    res.json({ organization, users, auditLogs, models, datasets, rolePermissions: ROLE_PERMISSIONS });
  });

  app.post('/api/admin/users', requireAuth, requirePermission('*'), (req: AuthedRequest, res) => {
    const admin = req.authUser!;
    const { name, email, password, role, department } = req.body as {
      name: string;
      email: string;
      password: string;
      role: UserRole;
      department: string;
    };
    if (!name || !email || !password || password.length < 6) {
      res.status(400).json({ error: 'Name, email, and password (min 6 chars) are required.' });
      return;
    }
    const id = uid('u');
    try {
      db.prepare(
        `INSERT INTO users (id, org_id, name, email, password_hash, role, department, is_demo, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
      ).run(id, admin.org_id, name.trim(), email.trim().toLowerCase(), hashPassword(password), role, department || 'Operations', new Date().toISOString());
      logAudit(admin, 'CREATE_USER', 'user', id, `Created user ${email} with role ${role}`);
      res.status(201).json({ id });
    } catch {
      res.status(409).json({ error: 'Email already exists.' });
    }
  });

  app.post('/api/admin/reset-demo', requireAuth, requirePermission('*'), (req: AuthedRequest, res) => {
    const admin = req.authUser!;
    seedVizagTwinCity(true);
    logAudit(admin, 'RESET_DEMO_DATA', 'organization', admin.org_id, 'Administrator reset Vizag Twin City synthetic baseline.');
    res.json({ ok: true });
  });

  app.get('/api/admin/backup', requireAuth, requirePermission('*'), (req: AuthedRequest, res) => {
    const orgId = req.authUser!.org_id;
    const backup = {
      exportedAt: new Date().toISOString(),
      organization: db.prepare('SELECT * FROM organizations WHERE id = ?').get(orgId),
      districts: getOrgDistricts(orgId),
      assets: getOrgAssets(orgId),
      projects: getOrgProjects(orgId),
      inspections: getOrgInspections(orgId),
      workOrders: getOrgWorkOrders(orgId),
      transactions: getOrgTransactions(orgId),
    };
    logAudit(req.authUser!, 'EXPORT_BACKUP', 'organization', orgId, 'Exported tenant JSON backup snapshot.');
    res.json(backup);
  });

  // Vite / Static serving
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`InfraOS server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start InfraOS server:', err);
  process.exit(1);
});
