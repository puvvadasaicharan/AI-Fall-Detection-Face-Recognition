import React from 'react';

const STYLES = {
  normal: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  active: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  recognized: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  registered: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
  checking_posture: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  possible_fall: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  fall_detected: 'bg-rose-500/20 text-rose-300 border-rose-500/45',
  confirmed_fall: 'bg-rose-500/20 text-rose-300 border-rose-500/45',
  unknown: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  acknowledged: 'bg-slate-500/20 text-slate-300 border-slate-500/35',
  idle: 'bg-slate-700/40 text-slate-300 border-slate-600/40',
  stopped: 'bg-slate-700/40 text-slate-300 border-slate-600/40',
  deleted: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  camera_error: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
};

export function StatusBadge({ status, label, pulse = false }) {
  const key = String(status || 'idle').toLowerCase();
  const cls = STYLES[key] || STYLES.idle;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold tracking-wide ${cls}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full bg-current ${pulse ? 'animate-ping' : ''}`}
      />
      <span>{label || status}</span>
    </span>
  );
}
