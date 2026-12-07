import React, { useEffect, useState } from 'react';
import { Download, RotateCcw, Shield, UserPlus } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { AuditEvent, AuthUser, UserRole } from '../types/infra';

interface AdminAuditProps {
  user: AuthUser;
  onRefresh: () => Promise<void>;
}

interface AdminSummaryPayload {
  organization: {
    id: string;
    name: string;
    region_label: string;
    is_demo: number;
    retention_days: number;
  };
  users: Array<{
    id: string;
    name: string;
    email: string;
    role: string;
    department: string;
    is_demo: number;
  }>;
  auditLogs: AuditEvent[];
  rolePermissions: Record<string, string[]>;
}

const CAPABILITY_STATUS = [
  { feature: 'Local-first architecture & zero external API keys', status: 'Implemented', notes: 'All DB, ML, CV, Simulation, and Assistant logic executes locally.' },
  { feature: 'Vizag Twin City Digital Twin (2.5D/GIS + Scenario Engine)', status: 'Implemented', notes: 'Interactive SVG/GIS schematic linked to live SQLite assets & synthetic stress tests.' },
  { feature: 'Full 3D WebGL / CityGML Mesh Streaming', status: 'Planned', notes: '2.5D isometric GIS active now; 3D coordinate schema ready for future Three.js expansion.' },
  { feature: 'Infrastructure Registry, Planning, Projects, Inspections, Work Orders, Finance', status: 'Implemented', notes: 'Full persistent CRUD workflows, milestone tracking, and append-only history.' },
  { feature: 'Independent Computer Vision Surface Detector', status: 'Implemented', notes: 'Local Sobel-edge & dark-region clustering on Canvas pixel buffers; preliminary observations only.' },
  { feature: 'PyTorch Deep Learning / Multi-Frame Video Tracking', status: 'Demo-Only / Local Heuristic', notes: 'Local pixel-gradient detector active in JS; Python PyTorch worker documented for optional deployment.' },
  { feature: 'Local Computer Vision Model Trainer', status: 'Implemented', notes: 'Supervised visual pixel classifier with calibrated Sobel & contrast thresholds.' },
  { feature: 'Scoped 9-Agent Assistant & Human Approval Queue', status: 'Implemented', notes: 'Deterministic RBAC-scoped database tools; optional local open-weights LLM runtime supported.' },
];

export const AdminAudit: React.FC<AdminAuditProps> = ({ user, onRefresh }) => {
  const [summary, setSummary] = useState<AdminSummaryPayload | null>(null);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPass, setNewPass] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('Field Inspector');
  const [newDept, setNewDept] = useState('Operations');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const isAdmin = user.permissions.includes('*');

  const loadSummary = async () => {
    try {
      const res = await apiFetch<AdminSummaryPayload>('/api/admin/summary');
      setSummary(res);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to load admin summary.');
    }
  };

  useEffect(() => {
    loadSummary();
  }, [user.id]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    try {
      await apiFetch('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          name: newName,
          email: newEmail,
          password: newPass,
          role: newRole,
          department: newDept,
        }),
      });
      setNewName('');
      setNewEmail('');
      setNewPass('');
      setMsg(`Provisioned user account (${newRole}) with scrypt password hashing.`);
      await loadSummary();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to create user.');
    }
  };

  const handleResetDemo = async () => {
    setMsg(null);
    setErr(null);
    try {
      await apiFetch('/api/admin/reset-demo', { method: 'POST' });
      setMsg('Vizag Twin City DEMO/SYNTHETIC dataset restored to original baseline.');
      await onRefresh();
      await loadSummary();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Demo reset failed.');
    }
  };

  const handleDownloadBackup = async () => {
    setErr(null);
    try {
      const backup = await apiFetch<Record<string, unknown>>('/api/admin/backup');
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `infraos_backup_${user.org_id}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setMsg('Exported tenant JSON backup snapshot.');
      await loadSummary();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Backup export failed.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Administration &amp; Audit</h1>
        {isAdmin && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadBackup}
              className="px-3 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-800 rounded-md hover:bg-slate-50 flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Backup</span>
            </button>
            <button
              type="button"
              onClick={handleResetDemo}
              className="px-3 py-2 text-xs font-medium bg-red-700 text-white rounded-md hover:bg-red-800 flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Demo Data</span>
            </button>
          </div>
        )}
      </div>

      {msg && <div className="p-3 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">{msg}</div>}
      {err && <div className="p-3 rounded bg-red-50 border border-red-200 text-xs text-red-800">{err}</div>}

      {summary && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Organization & Users */}
          <div className="lg:col-span-6 space-y-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4 text-xs space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Shield className="w-4 h-4 text-blue-700" />
                <span>Active Tenant Isolation Context</span>
              </div>
              <div>
                Organization: <span className="font-semibold text-slate-900">{summary.organization.name}</span>
              </div>
              <div className="font-mono text-slate-600">
                Tenant ID: {summary.organization.id} · Retention Policy: {summary.organization.retention_days} days
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
              <h2 className="text-base font-semibold text-slate-900">Users &amp; Roles ({summary.users.length})</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-2">Name</th>
                      <th className="py-2 px-2">Email</th>
                      <th className="py-2 pl-2">Role</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {summary.users.map((u) => (
                      <tr key={u.id}>
                        <td className="py-2 pr-2 font-medium text-slate-900">{u.name}</td>
                        <td className="py-2 px-2 font-mono text-slate-600">{u.email}</td>
                        <td className="py-2 pl-2 text-slate-700">{u.role}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {isAdmin && (
                <form onSubmit={handleCreateUser} className="pt-3 border-t border-slate-100 space-y-2.5 text-xs">
                  <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                    <UserPlus className="w-3.5 h-3.5 text-blue-700" />
                    <span>Provision New Tenant User</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      required
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="Full name"
                      className="border border-slate-300 rounded px-2.5 py-1.5"
                    />
                    <input
                      required
                      type="email"
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      placeholder="user@vizag.demo"
                      className="border border-slate-300 rounded px-2.5 py-1.5"
                    />
                    <input
                      required
                      type="password"
                      minLength={6}
                      value={newPass}
                      onChange={(e) => setNewPass(e.target.value)}
                      placeholder="Password (min 6 chars)"
                      className="border border-slate-300 rounded px-2.5 py-1.5"
                    />
                    <select
                      value={newRole}
                      onChange={(e) => setNewRole(e.target.value as UserRole)}
                      className="border border-slate-300 rounded px-2.5 py-1.5"
                    >
                      {Object.keys(summary.rolePermissions).map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="submit"
                    className="px-3 py-1.5 bg-slate-900 text-white rounded hover:bg-slate-800 font-medium"
                  >
                    Create User Account
                  </button>
                </form>
              )}
            </div>
          </div>

          {/* Audit Log */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-4">
            <h2 className="text-base font-semibold text-slate-900 mb-3">
              Immutable Audit Log ({summary.auditLogs.length} recent)
            </h2>
            <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
              {summary.auditLogs.map((log) => (
                <div key={log.id} className="p-2.5 rounded border border-slate-100 bg-slate-50 text-xs">
                  <div className="flex justify-between font-mono text-[11px] text-slate-500">
                    <span className="font-semibold text-slate-800">{log.action}</span>
                    <span>{log.created_at.slice(0, 19).replace('T', ' ')}</span>
                  </div>
                  <div className="text-slate-800 mt-0.5">{log.details}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Actor: {log.actor_name} ({log.actor_role}) · Entity: {log.entity_type}/{log.entity_id}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Capability Status & Local Setup */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="text-base font-semibold text-slate-900 mb-3">Capability Status</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium">Module</th>
                  <th className="py-2 px-3 font-medium">Status</th>
                  <th className="py-2 pl-3 font-medium">Scope</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {CAPABILITY_STATUS.map((c) => (
                  <tr key={c.feature}>
                    <td className="py-2 pr-3 font-medium text-slate-900">{c.feature}</td>
                    <td className="py-2 px-3 font-semibold whitespace-nowrap text-blue-800">{c.status}</td>
                    <td className="py-2 pl-3 text-slate-600">{c.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-3 text-xs text-slate-700">
          <h2 className="text-base font-semibold text-slate-900">Local Setup</h2>
          <p className="text-slate-600">
            Offline SQLite storage: <code className="font-mono bg-slate-100 px-1 rounded">data/infraos.db</code>. Zero external API keys.
          </p>
          <pre className="p-3 rounded bg-slate-900 text-slate-100 font-mono text-[11px] overflow-x-auto">
{`npm install
npx --yes tsx --test src/lib/infra.test.ts
npm run dev`}
          </pre>
        </div>
      </div>
    </div>
  );
};
