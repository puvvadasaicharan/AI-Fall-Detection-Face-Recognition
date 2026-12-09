import React from 'react';
import { Activity, Gauge, ShieldAlert } from 'lucide-react';
import { AlertManagement } from './AlertManagement';

export function FallDetectionPage({ systemStatus, telemetry, onRefreshDashboard }) {
  const settings = systemStatus?.settings || {};
  const monitoringActive = Boolean(systemStatus?.monitoring_active);
  const stateCode = telemetry?.state_code || (monitoringActive ? 'normal' : 'idle');

  const stage =
    stateCode === 'fall_detected'
      ? 'FALL DETECTED'
      : stateCode === 'checking_posture'
      ? 'POSSIBLE FALL'
      : 'NORMAL';

  return (
    <div className="space-y-6">
      <div className="control-panel-cyan rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="h-5 w-5 text-cyan-400" />
            <div>
              <h2 className="text-base font-bold text-white">
                YOLO11 Pose Fall Detection Pipeline
              </h2>
              <p className="text-xs text-slate-400">
                Multi-frame shoulder/hip torso angle &amp; bounding-box aspect ratio verification.
              </p>
            </div>
          </div>
          <span
            className={`rounded-lg border px-3 py-1 font-mono text-xs font-bold ${
              stage === 'FALL DETECTED'
                ? 'border-rose-500/60 bg-rose-500/20 text-rose-200'
                : stage === 'POSSIBLE FALL'
                ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
            }`}
          >
            {monitoringActive ? stage : 'STANDBY'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-slate-800 bg-[#04070E] p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] uppercase text-slate-400">
              <Gauge className="h-3.5 w-3.5 text-cyan-400" />
              Torso Angle
            </div>
            <p className="mt-1 font-mono text-2xl font-bold text-cyan-300">
              {Number(telemetry?.torso_angle ?? 0).toFixed(1)}°
            </p>
            <p className="text-[11px] text-slate-500">
              Trigger &gt; {settings.torso_angle_threshold ?? 55}°
            </p>
          </div>

          <div className="rounded-lg border border-slate-800 bg-[#04070E] p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] uppercase text-slate-400">
              <Activity className="h-3.5 w-3.5 text-blue-400" />
              Aspect Ratio
            </div>
            <p className="mt-1 font-mono text-2xl font-bold text-blue-300">
              {Number(telemetry?.aspect_ratio ?? 0).toFixed(2)}
            </p>
            <p className="text-[11px] text-slate-500">
              Trigger &gt; {settings.aspect_ratio_threshold ?? 0.9}
            </p>
          </div>

          <div className="rounded-lg border border-slate-800 bg-[#04070E] p-3.5">
            <span className="text-[11px] uppercase text-slate-400">Consecutive Frames</span>
            <p className="mt-1 font-mono text-2xl font-bold text-violet-300">
              {telemetry?.consecutive_frames ?? 0} / {settings.min_consecutive_frames ?? 8}
            </p>
            <p className="text-[11px] text-slate-500">Single-frame spikes ignored</p>
          </div>

          <div className="rounded-lg border border-slate-800 bg-[#04070E] p-3.5">
            <span className="text-[11px] uppercase text-slate-400">Duration Window</span>
            <p className="mt-1 font-mono text-2xl font-bold text-white">
              {telemetry?.elapsed_seconds ?? 0}s / {settings.fall_duration ?? 1.5}s
            </p>
            <p className="text-[11px] text-slate-500">Sustained fall confirmation</p>
          </div>
        </div>
      </div>

      <AlertManagement onRefreshDashboard={onRefreshDashboard} />
    </div>
  );
}
