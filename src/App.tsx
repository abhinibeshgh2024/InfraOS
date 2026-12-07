import React, { useCallback, useEffect, useState } from 'react';
import { AdminAudit } from './components/AdminAudit';
import { AiAssistant } from './components/AiAssistant';
import { ComputerVisionModule } from './components/ComputerVisionModule';
import { DigitalTwinCity } from './components/DigitalTwinCity';
import { FinanceAnalytics } from './components/FinanceAnalytics';
import { InfrastructureRegistry } from './components/InfrastructureRegistry';
import { Layout } from './components/Layout';
import { MaintenanceWorkOrders } from './components/MaintenanceWorkOrders';
import { MonitoringInspections } from './components/MonitoringInspections';
import { OverviewDashboard } from './components/OverviewDashboard';
import { PlanningNeeds } from './components/PlanningNeeds';
import { ProjectManagement } from './components/ProjectManagement';
import { ReportsDocuments } from './components/ReportsDocuments';
import { apiFetch, setAuthToken } from './lib/api';
import type {
  ApprovalRequest,
  AuthUser,
  CVJob,
  CVModelRecord,
  CVTrainingSample,
  District,
  FinanceTransaction,
  InfraAsset,
  InfraProject,
  InspectionRecord,
  ModuleId,
  PlanningNeed,
  ScenarioRun,
  WorkOrder,
} from './types/infra';

interface DemoAccount {
  id: string;
  name: string;
  email: string;
  role: string;
  department: string;
  org_name: string;
}

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccount[]>([]);
  const [activeModule, setActiveModule] = useState<ModuleId>('overview');
  const [globalSearch, setGlobalSearch] = useState('');
  const [showOnboarding, setShowOnboarding] = useState<boolean>(false);

  const [showSignInModal, setShowSignInModal] = useState(false);
  const [loginEmail, setLoginEmail] = useState('admin@vizag.demo');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [districts, setDistricts] = useState<District[]>([]);
  const [assets, setAssets] = useState<InfraAsset[]>([]);
  const [needs, setNeeds] = useState<PlanningNeed[]>([]);
  const [projects, setProjects] = useState<InfraProject[]>([]);
  const [inspections, setInspections] = useState<InspectionRecord[]>([]);
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [transactions, setTransactions] = useState<FinanceTransaction[]>([]);
  const [cvJobs, setCvJobs] = useState<CVJob[]>([]);
  const [cvModels, setCvModels] = useState<CVModelRecord[]>([]);
  const [cvSeededSamples, setCvSeededSamples] = useState<CVTrainingSample[]>([]);
  const [scenarios, setScenarios] = useState<ScenarioRun[]>([]);
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);

  const hasPerm = useCallback(
    (perm: string, currentUser: AuthUser | null = user) => {
      if (!currentUser) return false;
      return currentUser.permissions.includes('*') || currentUser.permissions.includes(perm);
    },
    [user]
  );

  const refreshWorkspace = useCallback(async (currentUser: AuthUser | null) => {
    if (!currentUser) return;
    const can = (p: string) => currentUser.permissions.includes('*') || currentUser.permissions.includes(p);

    const safeGet = async <T,>(url: string, fallback: T): Promise<T> => {
      try {
        return await apiFetch<T>(url);
      } catch {
        return fallback;
      }
    };

    const [ov, pl, fin, cv, cvM, scn, apr] = await Promise.all([
      safeGet<{
        districts: District[];
        assets: InfraAsset[];
        projects: InfraProject[];
        inspections: InspectionRecord[];
        workOrders: WorkOrder[];
      }>('/api/overview', { districts: [], assets: [], projects: [], inspections: [], workOrders: [] }),
      can('planning:read') ? safeGet<{ needs: PlanningNeed[] }>('/api/planning', { needs: [] }) : Promise.resolve({ needs: [] }),
      can('finance:read')
        ? safeGet<{ transactions: FinanceTransaction[] }>('/api/finance', { transactions: [] })
        : Promise.resolve({ transactions: [] }),
      can('cv:read') ? safeGet<{ jobs: CVJob[] }>('/api/cv/jobs', { jobs: [] }) : Promise.resolve({ jobs: [] }),
      can('cv:read')
        ? safeGet<{ models: CVModelRecord[]; seededSamples: CVTrainingSample[] }>('/api/cv/models', {
            models: [],
            seededSamples: [],
          })
        : Promise.resolve({ models: [], seededSamples: [] }),
      safeGet<{ scenarios: ScenarioRun[] }>('/api/scenarios', { scenarios: [] }),
      safeGet<{ approvals: ApprovalRequest[] }>('/api/assistant/approvals', { approvals: [] }),
    ]);

    setDistricts(ov.districts);
    setAssets(ov.assets);
    setProjects(ov.projects);
    setInspections(ov.inspections);
    setWorkOrders(ov.workOrders);
    setNeeds(pl.needs);
    setTransactions(fin.transactions);
    setCvJobs(cv.jobs);
    setCvModels(cvM.models);
    setCvSeededSamples(cvM.seededSamples);
    setScenarios(scn.scenarios);
    setApprovals(apr.approvals);
  }, []);

  const activateDemoUser = useCallback(
    async (userId = 'u-admin') => {
      setLoading(true);
      setLoadError(null);
      try {
        const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/demo-session', {
          method: 'POST',
          body: JSON.stringify({ userId }),
        });
        setAuthToken(res.token);
        setUser(res.user);
        if (res.user.role === 'ML & CV Trainer') {
          setActiveModule('computer-vision');
        }
        await refreshWorkspace(res.user);
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : 'Failed to initialize InfraOS workspace.');
      } finally {
        setLoading(false);
      }
    },
    [refreshWorkspace]
  );

  useEffect(() => {
    apiFetch<{ accounts: DemoAccount[] }>('/api/auth/demo-accounts')
      .then((res) => setDemoAccounts(res.accounts))
      .catch(() => setDemoAccounts([]));
    activateDemoUser('u-admin');
  }, [activateDemoUser]);

  const handlePasswordSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    try {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      setAuthToken(res.token);
      setUser(res.user);
      if (res.user.role === 'ML & CV Trainer') {
        setActiveModule('computer-vision');
      }
      setLoginPassword('');
      setShowSignInModal(false);
      await refreshWorkspace(res.user);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Sign-in failed.');
    }
  };

  if (loading && !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-700 text-sm">
        Initializing Vizag Twin City InfraOS workspace...
      </div>
    );
  }

  if (loadError || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="bg-white border border-slate-200 rounded-lg p-6 max-w-md w-full space-y-3">
          <h1 className="text-lg font-bold text-slate-900">InfraOS Initialization Error</h1>
          <p className="text-sm text-red-700">{loadError || 'Unable to load workspace session.'}</p>
          <button
            type="button"
            onClick={() => activateDemoUser('u-admin')}
            className="px-4 py-2 text-sm font-medium bg-blue-800 text-white rounded-md"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const overdueWoCount = workOrders.filter((w) => w.status !== 'Closed' && w.due_date < '2026-12-07').length;
  const pendingApprovalCount = approvals.filter((a) => a.status === 'Pending Human Approval').length;

  const renderPermissionNotice = (requiredPerm: string) => (
    <div className="bg-white border border-slate-200 rounded-lg p-8 text-center space-y-2">
      <h2 className="text-lg font-semibold text-slate-900">Access Restricted by Role Permissions</h2>
      <p className="text-sm text-slate-600">
        Your active role (<span className="font-semibold">{user.role}</span>) does not include{' '}
        <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">{requiredPerm}</code>. Switch roles in the top-right user menu to access this module.
      </p>
    </div>
  );

  const isTrainer = user.role === 'ML & CV Trainer';

  const renderModule = () => {
    const resolvedModule = isTrainer ? 'computer-vision' : activeModule;
    switch (resolvedModule) {
      case 'overview':
        return (
          <OverviewDashboard
            districts={districts}
            assets={assets}
            projects={projects}
            inspections={inspections}
            workOrders={workOrders}
            onNavigate={setActiveModule}
            showOnboarding={showOnboarding}
            onDismissOnboarding={() => setShowOnboarding(false)}
          />
        );
      case 'digital-twin':
        return (
          <DigitalTwinCity
            districts={districts}
            assets={assets}
            projects={projects}
            inspections={inspections}
            workOrders={workOrders}
            scenarios={scenarios}
            onRefresh={() => refreshWorkspace(user)}
            onNavigate={setActiveModule}
          />
        );
      case 'registry':
        return (
          <InfrastructureRegistry
            assets={assets}
            districts={districts}
            globalSearch={globalSearch}
            onRefresh={() => refreshWorkspace(user)}
          />
        );
      case 'planning':
        return hasPerm('planning:read') ? (
          <PlanningNeeds needs={needs} districts={districts} onRefresh={() => refreshWorkspace(user)} />
        ) : (
          renderPermissionNotice('planning:read')
        );
      case 'projects':
        return (
          <ProjectManagement
            projects={projects}
            districts={districts}
            assets={assets}
            onRefresh={() => refreshWorkspace(user)}
          />
        );
      case 'inspections':
        return hasPerm('inspections:read') ? (
          <MonitoringInspections
            inspections={inspections}
            assets={assets}
            onRefresh={() => refreshWorkspace(user)}
          />
        ) : (
          renderPermissionNotice('inspections:read')
        );
      case 'maintenance':
        return hasPerm('workorders:read') ? (
          <MaintenanceWorkOrders
            workOrders={workOrders}
            assets={assets}
            onRefresh={() => refreshWorkspace(user)}
          />
        ) : (
          renderPermissionNotice('workorders:read')
        );
      case 'finance':
        return hasPerm('finance:read') ? (
          <FinanceAnalytics
            transactions={transactions}
            projects={projects}
            assets={assets}
            workOrders={workOrders}
          />
        ) : (
          renderPermissionNotice('finance:read')
        );
      case 'computer-vision':
        return hasPerm('cv:read') ? (
          <ComputerVisionModule
            jobs={cvJobs}
            assets={assets}
            cvModels={cvModels}
            seededSamples={cvSeededSamples}
            canTrainCV={hasPerm('cv:train')}
            onRefresh={() => refreshWorkspace(user)}
          />
        ) : (
          renderPermissionNotice('cv:read')
        );
      case 'assistant':
        return hasPerm('assistant:use') ? (
          <AiAssistant approvals={approvals} onRefresh={() => refreshWorkspace(user)} />
        ) : (
          renderPermissionNotice('assistant:use')
        );
      case 'reports':
        return (
          <ReportsDocuments
            user={user}
            districts={districts}
            assets={assets}
            projects={projects}
            inspections={inspections}
            workOrders={workOrders}
          />
        );
      case 'admin':
        return <AdminAudit user={user} onRefresh={() => refreshWorkspace(user)} />;
      default:
        return null;
    }
  };

  return (
    <>
      <Layout
        activeModule={activeModule}
        onNavigate={setActiveModule}
        user={user}
        demoAccounts={demoAccounts}
        onSwitchDemoUser={(id) => activateDemoUser(id)}
        onOpenSignIn={() => setShowSignInModal(true)}
        globalSearch={globalSearch}
        onGlobalSearchChange={(v) => {
          setGlobalSearch(v);
          if (v.trim() && activeModule === 'overview') {
            setActiveModule('registry');
          }
        }}
        pendingApprovalCount={pendingApprovalCount}
        overdueWoCount={overdueWoCount}
      >
        {renderModule()}
      </Layout>

      {showSignInModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Sign In with Credentials</h2>
              <button
                type="button"
                onClick={() => setShowSignInModal(false)}
                className="text-xs text-slate-500 hover:text-slate-800"
              >
                Cancel
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Accounts: <code className="font-mono bg-slate-100 px-1 rounded">admin@vizag.demo</code> (Admin) or{' '}
              <code className="font-mono bg-slate-100 px-1 rounded">trainer@vizag.demo</code> (Trainer Mode). Password:{' '}
              <code className="font-mono bg-slate-100 px-1 rounded">infraos-demo</code>.
            </p>
            {loginError && (
              <div className="p-2.5 rounded bg-red-50 border border-red-200 text-xs text-red-800">{loginError}</div>
            )}
            <form onSubmit={handlePasswordSignIn} className="space-y-3 text-xs">
              <div>
                <label htmlFor="login-email" className="block font-medium text-slate-700 mb-1">
                  Email
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  className="w-full text-sm border border-slate-300 rounded px-3 py-1.5"
                />
              </div>
              <div>
                <label htmlFor="login-pass" className="block font-medium text-slate-700 mb-1">
                  Password
                </label>
                <input
                  id="login-pass"
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className="w-full text-sm border border-slate-300 rounded px-3 py-1.5"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2 text-sm font-medium bg-blue-800 text-white rounded hover:bg-blue-900"
              >
                Sign In
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
