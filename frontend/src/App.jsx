import React, { useCallback, useEffect, useState } from 'react';
import { api } from './services/api';
import { socket } from './services/socket';
import { DashboardLayout } from './layouts/DashboardLayout';
import { Dashboard } from './pages/Dashboard';
import { LiveMonitoring } from './pages/LiveMonitoring';
import { FaceRecognitionPage } from './pages/FaceRecognitionPage';
import { FallDetectionPage } from './pages/FallDetectionPage';
import { FaceManagement } from './pages/FaceManagement';
import { EventHistory } from './pages/EventHistory';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { SettingsPage } from './pages/SettingsPage';

export default function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [historySearch, setHistorySearch] = useState('');
  const [systemStatus, setSystemStatus] = useState(null);
  const [dashboard, setDashboard] = useState(null);
  const [telemetry, setTelemetry] = useState(null);
  const [liveAlertBanner, setLiveAlertBanner] = useState(null);

  const refreshAll = useCallback(async () => {
    try {
      const [statusData, dashData] = await Promise.all([
        api.getStatus(),
        api.getDashboard(),
      ]);
      setSystemStatus(statusData);
      setDashboard(dashData);
      if (statusData?.telemetry) {
        setTelemetry(statusData.telemetry);
      }
    } catch {
      // Backend might still be starting up; socket & periodic refresh recover cleanly
    }
  }, []);

  useEffect(() => {
    refreshAll();
    const timer = setInterval(refreshAll, 5000);

    const onStatusUpdate = (status) => {
      setSystemStatus(status);
      if (status?.telemetry) setTelemetry(status.telemetry);
    };
    const onTelemetry = (payload) => {
      setTelemetry(payload);
    };
    const onFallAlert = ({ alert }) => {
      setLiveAlertBanner(alert);
      refreshAll();
    };
    const onAlertUpdated = () => {
      refreshAll();
    };

    socket.on('status_update', onStatusUpdate);
    socket.on('telemetry', onTelemetry);
    socket.on('fall_alert', onFallAlert);
    socket.on('alert_updated', onAlertUpdated);

    return () => {
      clearInterval(timer);
      socket.off('status_update', onStatusUpdate);
      socket.off('telemetry', onTelemetry);
      socket.off('fall_alert', onFallAlert);
      socket.off('alert_updated', onAlertUpdated);
    };
  }, [refreshAll]);

  const activeAlertCount = dashboard?.counts?.active_alerts ?? 0;

  const handleGlobalSearch = (query) => {
    setHistorySearch(query);
    setActiveTab('history');
  };

  return (
    <DashboardLayout
      activeTab={activeTab}
      onTabChange={setActiveTab}
      systemStatus={systemStatus}
      dashboard={dashboard}
      activeAlertCount={activeAlertCount}
      onSearchSubmit={handleGlobalSearch}
    >
      {liveAlertBanner && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/50 bg-rose-500/15 px-4 py-3 text-sm text-rose-100 shadow-dangerGlow">
          <div>
            <strong className="font-bold">FALL ALERT:</strong>{' '}
            {liveAlertBanner.message}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveTab('fall-detection');
                setLiveAlertBanner(null);
              }}
              className="rounded-lg bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-500"
            >
              Review Alert
            </button>
            <button
              type="button"
              onClick={() => setLiveAlertBanner(null)}
              className="rounded-lg border border-rose-400/30 px-2.5 py-1 text-xs text-rose-200 hover:bg-rose-500/20"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {activeTab === 'dashboard' && (
        <Dashboard
          dashboard={dashboard}
          systemStatus={systemStatus}
          telemetry={telemetry}
          onNavigate={setActiveTab}
          onRefreshStatus={refreshAll}
        />
      )}
      {activeTab === 'monitoring' && (
        <LiveMonitoring
          systemStatus={systemStatus}
          telemetry={telemetry}
          onRefreshStatus={refreshAll}
        />
      )}
      {activeTab === 'face-recognition' && (
        <FaceRecognitionPage
          systemStatus={systemStatus}
          telemetry={telemetry}
          onNavigate={setActiveTab}
          onRefreshStatus={refreshAll}
        />
      )}
      {activeTab === 'fall-detection' && (
        <FallDetectionPage
          systemStatus={systemStatus}
          telemetry={telemetry}
          onRefreshDashboard={refreshAll}
        />
      )}
      {activeTab === 'persons' && (
        <FaceManagement
          systemStatus={systemStatus}
          onRefreshStatus={refreshAll}
        />
      )}
      {activeTab === 'history' && <EventHistory initialSearch={historySearch} />}
      {activeTab === 'analytics' && (
        <AnalyticsPage dashboard={dashboard} systemStatus={systemStatus} />
      )}
      {activeTab === 'settings' && (
        <SettingsPage
          systemStatus={systemStatus}
          onRefreshStatus={refreshAll}
        />
      )}
    </DashboardLayout>
  );
}
