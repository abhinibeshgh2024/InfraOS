import React, { useState } from 'react';
import { Bot, Check, Send, ShieldAlert, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { AgentName, AssistantResponse } from '../lib/assistant';
import type { ApprovalRequest } from '../types/infra';

interface AiAssistantProps {
  approvals: ApprovalRequest[];
  onRefresh: () => Promise<void>;
}

const AGENTS: AgentName[] = [
  'Asset Agent',
  'Project Agent',
  'Finance Agent',
  'GIS Agent',
  'Data Agent',
  'Analytics Agent',
  'Vision Agent',
  'Reporting Agent',
  'Workflow Agent',
];

const QUICK_PROMPTS = [
  'Show critical and high-risk infrastructure assets in Vizag Twin City',
  'Analyse capital portfolio budget utilisation and near-ceiling projects',
  'Compare spatial condition and drainage capacity across districts',
  'Draft approval for the highest-priority requested work order',
];

export const AiAssistant: React.FC<AiAssistantProps> = ({ approvals, onRefresh }) => {
  const [selectedAgent, setSelectedAgent] = useState<AgentName | ''>('');
  const [query, setQuery] = useState('');
  const [history, setHistory] = useState<AssistantResponse[]>([]);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const runQuery = async (text: string) => {
    if (!text.trim()) return;
    setLoading(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await apiFetch<{ response: AssistantResponse }>('/api/assistant/query', {
        method: 'POST',
        body: JSON.stringify({
          query: text,
          agent: selectedAgent || undefined,
        }),
      });
      setHistory((prev) => [res.response, ...prev]);
      setQuery('');
      await onRefresh();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Assistant query failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleDecision = async (id: string, decision: 'Approved' | 'Rejected') => {
    setErr(null);
    setMsg(null);
    try {
      await apiFetch(`/api/assistant/approvals/${id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      setMsg(`Approval request ${decision.toLowerCase()}.`);
      await onRefresh();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Decision failed (check role permissions).');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">AI Intelligence Assistant</h1>
      </div>

      {msg && <div className="p-3 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">{msg}</div>}
      {err && <div className="p-3 rounded bg-red-50 border border-red-200 text-xs text-red-800">{err}</div>}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Scoped Query & Agent Console */}
        <div className="xl:col-span-8 space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedAgent('')}
                className={`px-2.5 py-1 text-xs rounded border ${
                  selectedAgent === '' ? 'bg-slate-900 text-white border-slate-900' : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                Auto-Route Agent
              </button>
              {AGENTS.map((ag) => (
                <button
                  key={ag}
                  type="button"
                  onClick={() => setSelectedAgent(ag)}
                  className={`px-2.5 py-1 text-xs rounded border ${
                    selectedAgent === ag ? 'bg-blue-800 text-white border-blue-800' : 'bg-slate-50 text-slate-700 border-slate-200'
                  }`}
                >
                  {ag}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                runQuery(query);
              }}
              className="flex gap-2"
            >
              <label htmlFor="ai-query-input" className="sr-only">
                Ask scoped InfraOS assistant
              </label>
              <input
                id="ai-query-input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ask about assets, budgets, district risk, CV queue, or draft a work-order approval..."
                className="flex-1 text-sm border border-slate-300 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="submit"
                disabled={loading}
                className="px-4 py-2 text-sm font-medium bg-blue-800 text-white rounded-md hover:bg-blue-900 flex items-center gap-1.5 whitespace-nowrap"
              >
                <Send className="w-4 h-4" />
                <span>{loading ? 'Querying...' : 'Query'}</span>
              </button>
            </form>

            <div className="flex flex-wrap gap-2 pt-1">
              {QUICK_PROMPTS.map((qp) => (
                <button
                  key={qp}
                  type="button"
                  onClick={() => runQuery(qp)}
                  className="text-xs text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded px-2.5 py-1 text-left"
                >
                  {qp}
                </button>
              ))}
            </div>
          </div>

          {/* Responses Feed */}
          {history.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg p-6 text-center text-sm text-slate-500">
              <Bot className="w-7 h-7 text-slate-400 mx-auto mb-2" />
              Choose an agent or enter a query above.
            </div>
          ) : (
            <div className="space-y-3">
              {history.map((item, idx) => (
                <div key={idx} className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <div className="text-xs font-semibold text-blue-800">{item.agent}</div>
                    <div className="text-[11px] text-slate-500">{item.scopeNotice}</div>
                  </div>
                  <div className="text-sm font-medium text-slate-900">Query: {item.query}</div>
                  <div className="space-y-2.5">
                    {item.sections.map((sec, sIdx) => (
                      <div key={sIdx} className="p-3 rounded bg-slate-50 border border-slate-100 text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900">{sec.title}</span>
                          <span className="font-mono text-[11px] font-semibold text-slate-600">
                            [{sec.epistemicLabel}]
                          </span>
                        </div>
                        <p className="text-slate-700 leading-relaxed">{sec.body}</p>
                        {sec.evidenceRefs.length > 0 && (
                          <div className="text-[11px] font-mono text-slate-500">
                            Evidence: {sec.evidenceRefs.join(', ')}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Human-in-the-Loop Approval Queue */}
        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-lg p-4 space-y-3 h-fit">
          <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
            <ShieldAlert className="w-4 h-4 text-amber-700" />
            <h2 className="text-base font-semibold text-slate-900">Human Approval Queue</h2>
          </div>
          <p className="text-xs text-slate-500">
            Pending actions require Admin approval before commit.
          </p>

          <div className="space-y-2.5 max-h-[520px] overflow-y-auto">
            {approvals.map((apr) => (
              <div key={apr.id} className="p-3 rounded border border-slate-200 bg-slate-50 text-xs space-y-1.5">
                <div className="flex justify-between font-semibold text-slate-900">
                  <span>{apr.action_type}</span>
                  <span
                    className={
                      apr.status === 'Approved'
                        ? 'text-emerald-700'
                        : apr.status === 'Rejected'
                          ? 'text-red-700'
                          : 'text-amber-700'
                    }
                  >
                    {apr.status}
                  </span>
                </div>
                <div className="text-slate-600">Proposed by: {apr.requested_by_agent}</div>
                <p className="text-slate-800">{apr.summary}</p>
                {apr.reviewed_by && <div className="text-[11px] text-slate-500">Reviewed by: {apr.reviewed_by}</div>}
                {apr.status === 'Pending Human Approval' && (
                  <div className="pt-1.5 flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleDecision(apr.id, 'Approved')}
                      className="flex-1 px-2.5 py-1.5 bg-emerald-700 text-white rounded hover:bg-emerald-800 inline-flex items-center justify-center gap-1"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Approve</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDecision(apr.id, 'Rejected')}
                      className="flex-1 px-2.5 py-1.5 border border-slate-300 bg-white text-slate-700 rounded hover:bg-slate-100 inline-flex items-center justify-center gap-1"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Reject</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
