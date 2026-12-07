import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { District, InfraAsset, InfraProject } from '../types/infra';

interface ProjectManagementProps {
  projects: InfraProject[];
  districts: District[];
  assets: InfraAsset[];
  onRefresh: () => Promise<void>;
}

export const ProjectManagement: React.FC<ProjectManagementProps> = ({
  projects,
  districts,
  assets,
  onRefresh,
}) => {
  const [showForm, setShowForm] = useState(false);
  const [selectedId, setSelectedId] = useState<string>(projects[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [districtId, setDistrictId] = useState(districts[0]?.id ?? '');
  const [assetId, setAssetId] = useState('');
  const [contractor, setContractor] = useState('');
  const [budget, setBudget] = useState('1800000');
  const [targetDate, setTargetDate] = useState('2027-08-30');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const selectedProject = projects.find((p) => p.id === selectedId) ?? projects[0] ?? null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    try {
      const res = await apiFetch<{ project_code: string }>('/api/projects', {
        method: 'POST',
        body: JSON.stringify({
          title,
          district_id: districtId,
          asset_id: assetId || null,
          contractor_name: contractor || 'Pending Award',
          planned_budget: Number(budget),
          target_end_date: targetDate,
        }),
      });
      setMsg(`Created project ${res.project_code}.`);
      setTitle('');
      setContractor('');
      setShowForm(false);
      await onRefresh();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to create project.');
    }
  };

  const handleUpdateProject = async (
    proj: InfraProject,
    patch: Partial<{ status: InfraProject['status']; progress_pct: number; actual_expenditure: number }>
  ) => {
    setMsg(null);
    setErr(null);
    try {
      await apiFetch(`/api/projects/${proj.id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setMsg(`Updated ${proj.project_code}.`);
      await onRefresh();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Update failed.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Project Management</h1>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="px-4 py-2 text-xs font-medium bg-blue-800 text-white rounded-md hover:bg-blue-900 flex items-center gap-1.5 whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{showForm ? 'Close Form' : 'New Project Proposal'}</span>
        </button>
      </div>

      {msg && <div className="p-3 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">{msg}</div>}
      {err && <div className="p-3 rounded bg-red-50 border border-red-200 text-xs text-red-800">{err}</div>}

      {showForm && (
        <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Submit Capital Project Proposal</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="prj-title" className="block text-xs font-medium text-slate-700 mb-1">
                Project Title *
              </label>
              <input
                id="prj-title"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Kancharapalem South Pump Station Modernization"
                className="w-full text-sm border border-slate-300 rounded px-3 py-1.5"
              />
            </div>
            <div>
              <label htmlFor="prj-dist" className="block text-xs font-medium text-slate-700 mb-1">
                District
              </label>
              <select
                id="prj-dist"
                value={districtId}
                onChange={(e) => setDistrictId(e.target.value)}
                className="w-full text-sm border border-slate-300 rounded px-3 py-1.5"
              >
                {districts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="prj-asset" className="block text-xs font-medium text-slate-700 mb-1">
                Linked Asset (optional)
              </label>
              <select
                id="prj-asset"
                value={assetId}
                onChange={(e) => setAssetId(e.target.value)}
                className="w-full text-sm border border-slate-300 rounded px-3 py-1.5"
              >
                <option value="">General District Infrastructure</option>
                {assets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.asset_code} · {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="prj-contractor" className="block text-xs font-medium text-slate-700 mb-1">
                Contractor
              </label>
              <input
                id="prj-contractor"
                value={contractor}
                onChange={(e) => setContractor(e.target.value)}
                placeholder="e.g., Valkor Civil Engineering Ltd"
                className="w-full text-sm border border-slate-300 rounded px-3 py-1.5"
              />
            </div>
            <div>
              <label htmlFor="prj-budget" className="block text-xs font-medium text-slate-700 mb-1">
                Planned Budget (₹)
              </label>
              <input
                id="prj-budget"
                type="number"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                className="w-full text-sm border border-slate-300 rounded px-3 py-1.5 font-mono"
              />
            </div>
            <div>
              <label htmlFor="prj-end" className="block text-xs font-medium text-slate-700 mb-1">
                Target Completion Date
              </label>
              <input
                id="prj-end"
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="w-full text-sm border border-slate-300 rounded px-3 py-1.5 font-mono"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="px-3 py-1.5 text-xs border rounded">
              Cancel
            </button>
            <button type="submit" className="px-4 py-1.5 text-xs font-medium bg-blue-800 text-white rounded">
              Submit Proposal
            </button>
          </div>
        </form>
      )}

      {/* Portfolio Table + Detail Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <th className="py-2.5 px-3 font-medium">Project</th>
                  <th className="py-2.5 px-3 font-medium">Status</th>
                  <th className="py-2.5 px-3 font-medium text-right">Approved (₹)</th>
                  <th className="py-2.5 px-3 font-medium text-right">Actual (₹)</th>
                  <th className="py-2.5 px-3 font-medium text-right">Progress</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {projects.map((p) => {
                  const variance = p.actual_expenditure - p.approved_budget;
                  const isSelected = selectedProject?.id === p.id;
                  return (
                    <tr
                      key={p.id}
                      onClick={() => setSelectedId(p.id)}
                      className={`cursor-pointer transition-colors ${isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'}`}
                    >
                      <td className="py-2.5 px-3">
                        <div className="font-mono text-xs font-semibold text-slate-900">{p.project_code}</div>
                        <div className="font-medium text-slate-900">{p.title}</div>
                        <div className="text-xs text-slate-500">
                          {p.district_name} · {p.contractor_name}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-xs whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            p.status === 'Delayed'
                              ? 'text-red-700'
                              : p.status === 'Completed' || p.status === 'Closed'
                                ? 'text-emerald-700'
                                : 'text-blue-800'
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {p.approved_budget.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        <div className="text-slate-900">{p.actual_expenditure.toLocaleString()}</div>
                        <div className={`text-[11px] ${variance > 0 ? 'text-red-700' : 'text-slate-500'}`}>
                          {variance > 0 ? `+${variance.toLocaleString()} over` : `${variance.toLocaleString()} var`}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900 font-semibold">
                        {p.progress_pct}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-5">
          {selectedProject ? (
            <div className="space-y-4">
              <div className="pb-3 border-b border-slate-100">
                <div className="text-xs font-mono text-slate-500">
                  {selectedProject.project_code} · Risk: {selectedProject.risk_level}
                </div>
                <h2 className="text-base font-bold text-slate-900 mt-0.5">{selectedProject.title}</h2>
                <p className="text-xs text-slate-600 mt-1">
                  Schedule: <span className="font-mono">{selectedProject.start_date}</span> →{' '}
                  <span className="font-mono">{selectedProject.target_end_date}</span>
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-2.5 bg-slate-50 rounded border border-slate-100">
                  <div className="text-slate-500">Planned Estimate</div>
                  <div className="font-mono font-semibold text-slate-900 mt-0.5">
                    ₹{selectedProject.planned_budget.toLocaleString()}
                  </div>
                </div>
                <div className="p-2.5 bg-slate-50 rounded border border-slate-100">
                  <div className="text-slate-500">Committed Amount</div>
                  <div className="font-mono font-semibold text-slate-900 mt-0.5">
                    ₹{selectedProject.committed_amount.toLocaleString()}
                  </div>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-slate-800 mb-1.5">Milestones</h3>
                {selectedProject.milestones && selectedProject.milestones.length > 0 ? (
                  <div className="space-y-1.5">
                    {selectedProject.milestones.map((m) => (
                      <div key={m.id} className="p-2 rounded border border-slate-100 bg-slate-50 flex justify-between text-xs">
                        <div>
                          <div className="font-medium text-slate-900">{m.title}</div>
                          <div className="text-slate-500 font-mono">Due {m.due_date}</div>
                        </div>
                        <div className="text-right font-mono tabular-nums">
                          <div className={m.status === 'Delayed' ? 'text-red-700 font-semibold' : 'text-slate-800'}>
                            {m.status}
                          </div>
                          <div className="text-slate-500">{m.completion_pct}%</div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">No milestones defined yet.</p>
                )}
              </div>

              <div className="text-xs space-y-1.5 pt-2 border-t border-slate-100">
                <div>
                  <span className="font-semibold text-slate-800">Approval History: </span>
                  <span className="text-slate-600">{selectedProject.approval_history}</span>
                </div>
                {selectedProject.change_requests_notes && (
                  <div>
                    <span className="font-semibold text-slate-800">Change Requests: </span>
                    <span className="text-slate-600">{selectedProject.change_requests_notes}</span>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100 flex flex-wrap gap-2">
                {selectedProject.status === 'Proposed' && (
                  <button
                    type="button"
                    onClick={() => handleUpdateProject(selectedProject, { status: 'Approved' })}
                    className="px-3 py-1.5 text-xs font-medium bg-blue-800 text-white rounded hover:bg-blue-900"
                  >
                    Approve Project
                  </button>
                )}
                {(selectedProject.status === 'Approved' || selectedProject.status === 'Delayed') && (
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateProject(selectedProject, {
                        status: 'In Progress',
                        progress_pct: Math.min(95, selectedProject.progress_pct + 15),
                      })
                    }
                    className="px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded hover:bg-slate-800"
                  >
                    Record +15% Progress
                  </button>
                )}
                {selectedProject.status === 'In Progress' && (
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateProject(selectedProject, { status: 'Completed', progress_pct: 100 })
                    }
                    className="px-3 py-1.5 text-xs font-medium bg-emerald-700 text-white rounded hover:bg-emerald-800"
                  >
                    Mark Completed
                  </button>
                )}
                {selectedProject.status === 'Completed' && (
                  <button
                    type="button"
                    onClick={() => handleUpdateProject(selectedProject, { status: 'Closed' })}
                    className="px-3 py-1.5 text-xs font-medium border border-slate-300 text-slate-800 rounded hover:bg-slate-50"
                  >
                    Close Project Record
                  </button>
                )}
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-500">Select a project to inspect milestones and variances.</p>
          )}
        </div>
      </div>
    </div>
  );
};
