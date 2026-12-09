import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, Info, ShieldAlert } from 'lucide-react';
import { api } from '../services/api';
import { StatusBadge } from '../components/StatusBadge';

export function AlertManagement({ onRefreshDashboard }) {
  const [alerts, setAlerts] = useState([]);
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [ackId, setAckId] = useState(null);
  const [operatorName, setOperatorName] = useState('Operator');
  const [error, setError] = useState('');

  const loadAlerts = async (statusFilter = filter) => {
    setLoading(true);
    try {
      const res = await api.getAlerts(statusFilter);
      setAlerts(res.alerts || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAlerts(filter);
  }, [filter]);

  const handleAcknowledge = async (id) => {
    setAckId(id);
    setError('');
    try {
      await api.acknowledgeAlert(id, operatorName || 'Operator');
      await loadAlerts(filter);
      onRefreshDashboard?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setAckId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">
            Alert Management
          </h2>
          <p className="text-sm text-slate-400">
            Confirmed fall alerts, person identification, and operator acknowledgement logs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={operatorName}
            onChange={(e) => setOperatorName(e.target.value)}
            placeholder="Operator Name"
            className="rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
          />
          {['', 'active', 'acknowledged'].map((st) => (
            <button
              key={st || 'all'}
              type="button"
              onClick={() => setFilter(st)}
              className={`rounded-xl border px-3.5 py-2 text-xs font-medium transition ${
                filter === st
                  ? 'border-cyan-400/40 bg-cyan-500/20 text-cyan-200'
                  : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white'
              }`}
            >
              {st === '' ? 'All' : st === 'active' ? 'Active' : 'Acknowledged'}
            </button>
          ))}
        </div>
      </div>

      {/* Prototype Guardrail Notice */}
      <div className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
        <Info className="h-4 w-4 shrink-0 mt-0.5 text-amber-300" />
        <p>
          <strong>Local Alert Mode Only:</strong> External emergency phone calls, SMS, or
          dispatch integrations are disabled. Explicit configuration and authorization are
          required before enabling external notifications.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      <div className="space-y-3">
        {loading ? (
          <div className="glass-panel rounded-2xl p-10 text-center text-sm text-slate-400">
            Loading alerts...
          </div>
        ) : alerts.length === 0 ? (
          <div className="glass-panel rounded-2xl p-10 text-center">
            <ShieldAlert className="mx-auto h-9 w-9 text-slate-600" />
            <p className="mt-3 text-sm font-medium text-slate-300">
              No fall alerts matching this filter
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Confirmed sustained fall events from Live Monitoring appear here automatically.
            </p>
          </div>
        ) : (
          alerts.map((alert) => (
            <div
              key={alert.id}
              className={`glass-panel rounded-2xl p-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between ${
                alert.status === 'active' ? 'border-rose-500/40' : ''
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <AlertTriangle
                    className={`h-4 w-4 ${
                      alert.status === 'active' ? 'text-rose-400' : 'text-slate-400'
                    }`}
                  />
                  <span className="text-sm font-bold text-white">
                    {alert.person_name}
                  </span>
                  <StatusBadge
                    status={alert.status === 'active' ? 'fall_detected' : 'acknowledged'}
                    label={alert.status}
                    pulse={alert.status === 'active'}
                  />
                  <span className="font-mono text-xs text-slate-400">
                    {new Date(alert.created_at).toLocaleString()}
                  </span>
                </div>

                <p className="text-sm text-slate-200">{alert.message}</p>

                <div className="flex flex-wrap gap-4 font-mono text-xs text-slate-400">
                  {alert.torso_angle != null && (
                    <span>Torso Angle: {alert.torso_angle}°</span>
                  )}
                  {alert.aspect_ratio != null && (
                    <span>Aspect Ratio: {alert.aspect_ratio}</span>
                  )}
                  {alert.acknowledged_at && (
                    <span className="text-emerald-300">
                      Acknowledged by {alert.acknowledged_by || 'Operator'} at{' '}
                      {new Date(alert.acknowledged_at).toLocaleString()}
                    </span>
                  )}
                </div>
              </div>

              {alert.status === 'active' && (
                <button
                  type="button"
                  disabled={ackId === alert.id}
                  onClick={() => handleAcknowledge(alert.id)}
                  className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-cyan-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-cyan-500 disabled:opacity-50"
                >
                  <Check className="h-4 w-4" />
                  {ackId === alert.id ? 'Acknowledging...' : 'Acknowledge Alert'}
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
