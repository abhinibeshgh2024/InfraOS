import React, { useState } from 'react';
import {
  Activity,
  Bot,
  Building2,
  ClipboardCheck,
  Compass,
  Eye,
  FileText,
  FolderKanban,
  Globe2,
  LayoutDashboard,
  Menu,
  Search,
  ShieldCheck,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import type { AuthUser, ModuleId } from '../types/infra';

export interface NavItem {
  id: ModuleId;
  label: string;
  group: 'Core Operations' | 'Intelligence & Vision' | 'Governance';
  icon: React.ComponentType<{ className?: string }>;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview Dashboard', group: 'Core Operations', icon: LayoutDashboard },
  { id: 'digital-twin', label: 'Digital Twin City', group: 'Core Operations', icon: Globe2 },
  { id: 'registry', label: 'Infrastructure Registry', group: 'Core Operations', icon: Building2 },
  { id: 'planning', label: 'Planning & Needs', group: 'Core Operations', icon: Compass },
  { id: 'projects', label: 'Project Management', group: 'Core Operations', icon: FolderKanban },
  { id: 'inspections', label: 'Monitoring & Inspections', group: 'Core Operations', icon: ClipboardCheck },
  { id: 'maintenance', label: 'Maintenance & Work Orders', group: 'Core Operations', icon: Wrench },
  { id: 'finance', label: 'Finance & Cost Analytics', group: 'Core Operations', icon: Wallet },
  { id: 'computer-vision', label: 'Computer Vision', group: 'Intelligence & Vision', icon: Eye },
  { id: 'assistant', label: 'AI Intelligence Assistant', group: 'Intelligence & Vision', icon: Bot },
  { id: 'reports', label: 'Reports & Documents', group: 'Governance', icon: FileText },
  { id: 'admin', label: 'Administration & Audit', group: 'Governance', icon: ShieldCheck },
];

interface DemoAccountSummary {
  id: string;
  name: string;
  email: string;
  role: string;
  department: string;
  org_name: string;
}

interface LayoutProps {
  activeModule: ModuleId;
  onNavigate: (id: ModuleId) => void;
  user: AuthUser;
  demoAccounts: DemoAccountSummary[];
  onSwitchDemoUser: (userId: string) => void;
  onOpenSignIn: () => void;
  globalSearch: string;
  onGlobalSearchChange: (val: string) => void;
  pendingApprovalCount: number;
  overdueWoCount: number;
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({
  activeModule,
  onNavigate,
  user,
  demoAccounts,
  onSwitchDemoUser,
  onOpenSignIn,
  globalSearch,
  onGlobalSearchChange,
  pendingApprovalCount,
  overdueWoCount,
  children,
}) => {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const isTrainer = user.role === 'ML & CV Trainer';
  const visibleNavItems = isTrainer
    ? NAV_ITEMS.filter((item) => item.id === 'computer-vision')
    : NAV_ITEMS;
  const activeItem = visibleNavItems.find((n) => n.id === activeModule) ?? visibleNavItems[0];
  const groups: Array<NavItem['group']> = isTrainer
    ? ['Intelligence & Vision']
    : ['Core Operations', 'Intelligence & Vision', 'Governance'];

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-slate-900 text-slate-200 select-none">
      <div className="px-4 py-3.5 border-b border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-full bg-white border border-slate-700 overflow-hidden shrink-0">
            <img
              src="/assets/aistudio/Screenshot_2026-12-07_210758_ad8ab0a1.png"
              alt="InfraOS Logo"
              className="w-full h-full object-cover object-top origin-top scale-[1.58]"
            />
          </div>
          <div className="min-w-0">
            <span className="font-display text-lg font-bold tracking-tight text-white block leading-tight">InfraOS</span>
            <p className="text-xs text-slate-400 mt-0.5 truncate">{isTrainer ? 'Trainer Mode' : 'Vizag Twin City'}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded"
          aria-label="Close navigation menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Main navigation">
        {groups.map((group) => (
          <div key={group}>
            <div className="px-2.5 mb-1.5 text-[11px] font-semibold tracking-wide text-slate-400">
              {group}
            </div>
            <div className="space-y-0.5">
              {visibleNavItems.filter((item) => item.group === group).map((item) => {
                const Icon = item.icon;
                const isActive = activeModule === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-left text-sm transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-blue-700 text-white font-medium'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-3.5 border-t border-slate-800 text-xs text-slate-400">
        <div className="font-medium text-slate-200 truncate">Vizag Twin City (DEMO)</div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200 no-print">
        <div className="sticky top-0 h-screen">{renderSidebarContent()}</div>
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">{renderSidebarContent()}</div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Navigation Bar */}
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 lg:px-6 h-14 flex items-center justify-between gap-4 no-print">
          {/* Left: Mobile toggle + Breadcrumb */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 -ml-1 text-slate-600 hover:text-slate-900 rounded-md border border-slate-200"
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2.5 text-sm min-w-0">
              <div className="w-8 h-8 rounded-full bg-white border border-slate-200 overflow-hidden shrink-0">
                <img
                  src="/assets/aistudio/Screenshot_2026-12-07_210758_ad8ab0a1.png"
                  alt="InfraOS Project Logo"
                  className="w-full h-full object-cover object-top origin-top scale-[1.58]"
                />
              </div>
              <span className="text-slate-700 font-semibold whitespace-nowrap hidden sm:inline">InfraOS · Vizag Twin City</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-display font-semibold text-slate-900 truncate">{activeItem.label}</span>
            </div>
          </div>

          {/* Center: Global Search */}
          <div className="hidden md:flex items-center flex-1 max-w-md">
            <label htmlFor="global-infra-search" className="sr-only">
              Search assets, projects, or work orders
            </label>
            <div className="relative w-full">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="global-infra-search"
                type="search"
                value={globalSearch}
                onChange={(e) => onGlobalSearchChange(e.target.value)}
                placeholder="Search assets, districts, projects..."
                className="w-full pl-9 pr-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
              />
            </div>
          </div>

          {/* Right: Alerts & Admin / Trainer Switcher */}
          <div className="flex items-center gap-2 shrink-0 relative">
            {!isTrainer && (
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setProfileMenuOpen(false);
                }}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                aria-label="View operational alerts"
              >
                <Activity className="w-3.5 h-3.5 text-blue-700" />
                <span className="tabular-nums">{overdueWoCount + pendingApprovalCount} Alerts</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setProfileMenuOpen((v) => !v);
                setNotifOpen(false);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                isTrainer ? 'bg-blue-800 text-white hover:bg-blue-900' : 'bg-slate-900 text-white hover:bg-slate-800'
              }`}
            >
              {isTrainer ? 'Trainer Mode' : 'Admin'}
            </button>

            {notifOpen && !isTrainer && (
              <div className="absolute right-0 top-12 w-72 bg-white border border-slate-200 rounded-lg shadow-lg p-3 z-40">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <span className="text-xs font-semibold text-slate-900">Alerts</span>
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    className="text-xs text-slate-500 hover:text-slate-800"
                  >
                    Close
                  </button>
                </div>
                <div className="py-2 space-y-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate('maintenance');
                      setNotifOpen(false);
                    }}
                    className="w-full text-left p-2 rounded hover:bg-slate-50 border border-slate-100 font-medium text-slate-900 tabular-nums"
                  >
                    {overdueWoCount} Overdue Work Order(s)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate('assistant');
                      setNotifOpen(false);
                    }}
                    className="w-full text-left p-2 rounded hover:bg-slate-50 border border-slate-100 font-medium text-slate-900 tabular-nums"
                  >
                    {pendingApprovalCount} Pending Approval(s)
                  </button>
                </div>
              </div>
            )}

            {profileMenuOpen && (
              <div className="absolute right-0 top-12 w-64 bg-white border border-slate-200 rounded-lg shadow-lg p-3 z-40 space-y-2.5">
                <div className="pb-2 border-b border-slate-100">
                  <div className="text-sm font-semibold text-slate-900">{user.name}</div>
                  <div className="text-xs text-slate-500">
                    {isTrainer ? 'Trainer Mode' : 'Admin'} · {user.email}
                  </div>
                </div>
                <div className="space-y-1 text-xs">
                  {demoAccounts
                    .filter((acc) => acc.org_name.includes('Vizag'))
                    .map((acc) => {
                      const active = acc.id === user.id;
                      const label = acc.role === 'ML & CV Trainer' ? 'Trainer Mode (CV Training)' : 'Admin Mode';
                      return (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={() => {
                            onSwitchDemoUser(acc.id);
                            setProfileMenuOpen(false);
                          }}
                          className={`w-full text-left px-2.5 py-1.5 rounded border ${
                            active
                              ? 'bg-blue-50 border-blue-200 text-blue-900 font-semibold'
                              : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                </div>
                <div className="pt-1 border-t border-slate-100 flex justify-between items-center">
                  <button
                    type="button"
                    onClick={() => {
                      onOpenSignIn();
                      setProfileMenuOpen(false);
                    }}
                    className="text-xs font-medium text-blue-700 hover:underline"
                  >
                    Sign In with Credentials
                  </button>
                </div>
              </div>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
};
