import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Cpu,
  History,
  LayoutDashboard,
  Menu,
  ScanFace,
  Search,
  Shield,
  ShieldAlert,
  Sliders,
  UserCheck,
  Users,
  Video,
  X,
} from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'monitoring', label: 'Live Monitoring', icon: Video },
  { id: 'face-recognition', label: 'Face Recognition', icon: ScanFace },
  { id: 'fall-detection', label: 'Fall Detection', icon: ShieldAlert },
  { id: 'persons', label: 'Registered Persons', icon: Users },
  { id: 'history', label: 'Event History', icon: History },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Sliders },
];

export function DashboardLayout({
  activeTab,
  onTabChange,
  systemStatus,
  dashboard,
  activeAlertCount = 0,
  onSearchSubmit,
  children,
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchValue, setSearchValue] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);

  const monitoringActive = Boolean(systemStatus?.monitoring_active);
  const camConnected = Boolean(systemStatus?.camera?.connected);
  const camError = systemStatus?.camera?.error;
  const gpuName = systemStatus?.hardware?.gpu?.device_name || 'Checking GPU...';
  const cudaAvailable = Boolean(systemStatus?.hardware?.gpu?.cuda_available);

  const activeAlerts = (dashboard?.recent_alerts || []).filter(
    (a) => a.status === 'active'
  );
  const unknownEvents = (dashboard?.recent_unknown_events || []).slice(0, 3);
  const totalNotifications =
    activeAlerts.length + (camError ? 1 : 0) + (unknownEvents.length > 0 ? 1 : 0);

  const handleSearchForm = (e) => {
    e.preventDefault();
    onSearchSubmit?.(searchValue);
  };

  const renderNav = (onSelect) => (
    <nav className="flex-1 space-y-1 px-3 py-4 overflow-y-auto">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = activeTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              onTabChange(item.id);
              onSelect?.();
            }}
            className={`group flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition ${
              active
                ? 'border border-cyan-400/35 bg-cyan-500/10 text-cyan-200 shadow-glow'
                : 'border border-transparent text-slate-400 hover:border-slate-800 hover:bg-slate-900/70 hover:text-slate-100'
            }`}
          >
            <span className="flex items-center gap-3">
              <Icon
                className={`h-4 w-4 transition ${
                  active ? 'text-cyan-300' : 'text-slate-500 group-hover:text-cyan-300'
                }`}
              />
              <span>{item.label}</span>
            </span>
            {item.id === 'fall-detection' && activeAlertCount > 0 && (
              <span className="rounded-full border border-rose-500/40 bg-rose-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-rose-300">
                {activeAlertCount}
              </span>
            )}
            {item.id === 'monitoring' && monitoringActive && (
              <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
            )}
          </button>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-[#04070E] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-800/80 bg-[#060B16]">
        <div className="flex items-center gap-3 border-b border-slate-800/80 px-5 py-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-cyan-400/40 bg-cyan-500/10 text-cyan-300 shadow-glow">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-sm font-extrabold tracking-widest text-white">
              AI GUARDIAN
            </h1>
            <p className="text-[11px] text-violet-300/80 font-mono">
              SECURITY CORE v1.0
            </p>
          </div>
        </div>

        {renderNav()}

        <div className="m-3 rounded-xl border border-slate-800/90 bg-[#090F1D] p-3.5 text-xs space-y-2">
          <div className="flex items-center justify-between text-slate-400">
            <span className="flex items-center gap-1.5">
              <Cpu className="h-3.5 w-3.5 text-cyan-400" />
              Engine
            </span>
            <span className={cudaAvailable ? 'text-cyan-300 font-mono' : 'text-amber-300 font-mono'}>
              {cudaAvailable ? 'CUDA' : 'CPU'}
            </span>
          </div>
          <p className="truncate font-mono text-[11px] text-slate-300" title={gpuName}>
            {gpuName}
          </p>
          <div className="border-t border-slate-800/90 pt-2 text-[10px] leading-relaxed text-slate-500">
            Prototype monitoring system — not a certified medical safety device.
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/80"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-64 flex-col border-r border-slate-800 bg-[#060B16]">
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <Shield className="h-5 w-5 text-cyan-400" />
                <span className="font-extrabold tracking-widest text-white text-sm">
                  AI GUARDIAN
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderNav(() => setMobileOpen(false))}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex flex-1 flex-col lg:pl-64 min-w-0">
        {/* Top Control Navbar */}
        <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#060B16]/95 backdrop-blur-md">
          <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-3 flex-1 min-w-0 max-w-md">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="rounded-lg border border-slate-800 bg-slate-900/80 p-2 text-slate-300 hover:text-white lg:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>

              <form onSubmit={handleSearchForm} className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={searchValue}
                  onChange={(e) => setSearchValue(e.target.value)}
                  placeholder="Search events, person name, or status..."
                  className="w-full rounded-lg border border-slate-800 bg-[#090F1D] pl-9 pr-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:border-cyan-400/60 focus:outline-none"
                />
              </form>
            </div>

            <div className="flex items-center gap-2.5 sm:gap-3">
              {/* System Status */}
              <div className="hidden md:flex items-center gap-2 rounded-lg border border-slate-800 bg-[#090F1D] px-3 py-1.5 text-xs">
                <Activity className="h-3.5 w-3.5 text-cyan-400" />
                <span className="text-slate-400">System:</span>
                <span
                  className={`font-mono font-semibold ${
                    camError
                      ? 'text-rose-300'
                      : monitoringActive
                      ? 'text-emerald-300'
                      : 'text-cyan-300'
                  }`}
                >
                  {camError
                    ? 'CAM ERROR'
                    : monitoringActive
                    ? 'MONITORING'
                    : camConnected
                    ? 'READY'
                    : 'ONLINE'}
                </span>
              </div>

              <StatusBadge
                status={monitoringActive ? 'active' : 'idle'}
                label={monitoringActive ? 'LIVE' : 'STANDBY'}
                pulse={monitoringActive}
              />

              {/* Notifications Popover */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((v) => !v)}
                  className="relative rounded-lg border border-slate-800 bg-[#090F1D] p-2 text-slate-300 transition hover:border-cyan-500/40 hover:text-cyan-300"
                  title="Notifications"
                >
                  <Bell className="h-4 w-4" />
                  {totalNotifications > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 font-mono text-[10px] font-bold text-white">
                      {totalNotifications}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-700/80 bg-[#090F1D] p-3 shadow-2xl z-50">
                    <div className="mb-2 flex items-center justify-between border-b border-slate-800 pb-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                        System Notifications
                      </span>
                      <button
                        type="button"
                        onClick={() => setNotifOpen(false)}
                        className="text-xs text-slate-500 hover:text-slate-300"
                      >
                        Close
                      </button>
                    </div>
                    <div className="space-y-2 max-h-72 overflow-y-auto text-xs">
                      {camError && (
                        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-rose-200">
                          <div className="font-semibold flex items-center gap-1.5">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            Camera Error
                          </div>
                          <p className="mt-1 text-[11px] opacity-90">{camError}</p>
                        </div>
                      )}
                      {activeAlerts.map((al) => (
                        <button
                          key={`al-${al.id}`}
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            onTabChange('fall-detection');
                          }}
                          className="w-full text-left rounded-lg border border-rose-500/35 bg-rose-500/10 p-2.5 hover:bg-rose-500/15"
                        >
                          <div className="font-semibold text-rose-200">
                            Fall Alert · {al.person_name}
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-300">{al.message}</p>
                        </button>
                      ))}
                      {unknownEvents.map((ev) => (
                        <button
                          key={`unk-${ev.id}`}
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            onTabChange('history');
                          }}
                          className="w-full text-left rounded-lg border border-violet-500/30 bg-violet-500/10 p-2.5 hover:bg-violet-500/15"
                        >
                          <div className="font-semibold text-violet-200">
                            Unknown Person Detected
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-400">
                            {new Date(ev.created_at).toLocaleString()}
                          </p>
                        </button>
                      ))}
                      {totalNotifications === 0 && (
                        <p className="py-4 text-center text-slate-500">
                          No active alerts or camera warnings.
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Operator Profile */}
              <div className="hidden sm:flex items-center gap-2 rounded-lg border border-slate-800 bg-[#090F1D] px-2.5 py-1.5">
                <div className="flex h-6 w-6 items-center justify-center rounded-md border border-violet-400/40 bg-violet-500/15 text-violet-300">
                  <UserCheck className="h-3.5 w-3.5" />
                </div>
                <div className="leading-tight">
                  <p className="text-[11px] font-semibold text-slate-200">Operator</p>
                  <p className="text-[10px] font-mono text-slate-500">Local Admin</p>
                </div>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1640px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
