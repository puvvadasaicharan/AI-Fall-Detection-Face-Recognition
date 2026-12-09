import React, { useState } from 'react';
import {
  Activity,
  AlertOctagon,
  Camera,
  Gauge,
  Play,
  Square,
  UserCheck,
  UserX,
} from 'lucide-react';
import { api } from '../services/api';
import { StatusBadge } from '../components/StatusBadge';

export function LiveMonitoring({ systemStatus, telemetry, onRefreshStatus }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const monitoringActive = Boolean(systemStatus?.monitoring_active);
  const camera = telemetry?.camera || systemStatus?.camera || {};
  const settings = systemStatus?.settings || {};

  const stateCode = telemetry?.state_code || (monitoringActive ? 'normal' : 'idle');
  const fallStatus = telemetry?.fall_status || 'NORMAL';
  const faces = telemetry?.recognized_faces || [];

  const handleStart = async () => {
    setBusy(true);
    setError('');
    try {
      await api.startMonitoring();
      await onRefreshStatus();
    } catch (err) {
      setError(err.message || 'Failed to start monitoring.');
    } finally {
      setBusy(false);
    }
  };

  const handleStop = async () => {
    setBusy(true);
    setError('');
    try {
      await api.stopMonitoring();
      await onRefreshStatus();
    } catch (err) {
      setError(err.message || 'Failed to stop monitoring.');
    } finally {
      setBusy(false);
    }
  };

  const stateBannerClasses =
    stateCode === 'fall_detected'
      ? 'border-rose-500/50 bg-rose-500/15 text-rose-200 shadow-dangerGlow'
      : stateCode === 'checking_posture'
      ? 'border-amber-500/45 bg-amber-500/15 text-amber-200'
      : monitoringActive
      ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
      : 'border-slate-700 bg-slate-900/70 text-slate-300';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">
            Live AI Monitoring
          </h2>
          <p className="text-sm text-slate-400">
            Real-time webcam feed with YOLO11 Pose keypoints, fall confirmation, and FaceNet recognition.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {!monitoringActive ? (
            <button
              type="button"
              disabled={busy}
              onClick={handleStart}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-glow transition hover:from-cyan-400 hover:to-blue-500 disabled:opacity-50"
            >
              <Play className="h-4 w-4" />
              {busy ? 'Starting...' : 'Start Monitoring'}
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={handleStop}
              className="inline-flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-600/85 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-rose-500 disabled:opacity-50"
            >
              <Square className="h-4 w-4" />
              {busy ? 'Stopping...' : 'Stop Monitoring'}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {telemetry?.error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-sm text-rose-200">
          {telemetry?.state_code === 'camera_error' ? 'Camera Error: ' : 'AI Pipeline Error: '}
          {telemetry.error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* Video Feed */}
        <div className="glass-panel rounded-2xl p-4 xl:col-span-2 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 text-xs text-slate-300">
              <Camera className="h-4 w-4 text-cyan-400" />
              <span>
                Camera #{camera.camera_index ?? 0}{' '}
                {camera.resolution ? `(${camera.resolution})` : ''}
              </span>
              <StatusBadge
                status={camera.connected ? 'active' : camera.error ? 'camera_error' : 'idle'}
                label={camera.connected ? 'Live' : 'Disconnected'}
                pulse={camera.connected}
              />
            </div>

            <div className="flex items-center gap-3 font-mono text-xs text-slate-400">
              <span>
                {monitoringActive && telemetry?.fps != null
                  ? `${Number(telemetry.fps).toFixed(1)} FPS`
                  : '— FPS'}
              </span>
              <span>
                {monitoringActive && telemetry?.inference_ms != null
                  ? `${telemetry.inference_ms} ms`
                  : '— ms'}
              </span>
            </div>
          </div>

          <div className="relative overflow-hidden rounded-xl border border-slate-800 bg-[#04070f] aspect-video flex items-center justify-center">
            <img
              src={api.videoFeedUrl}
              alt="AI Guardian Live Stream"
              className="h-full w-full object-contain"
            />
          </div>

          {/* Live Fall Status Banner */}
          <div
            className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 transition ${stateBannerClasses}`}
          >
            <div className="flex items-center gap-3">
              <AlertOctagon className="h-5 w-5 shrink-0" />
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider opacity-80">
                  Live Fall Detection State
                </p>
                <p className="text-base font-bold">
                  {monitoringActive ? fallStatus : 'MONITORING STANDBY'}
                </p>
              </div>
            </div>
            <div className="font-mono text-xs">
              Confirmation: {telemetry?.elapsed_seconds ?? 0}s /{' '}
              {settings.fall_duration ?? 1.5}s · Frames:{' '}
              {telemetry?.consecutive_frames ?? 0} /{' '}
              {settings.min_consecutive_frames ?? 8}
            </div>
          </div>
        </div>

        {/* Live Telemetry Sidebar */}
        <div className="space-y-4">
          <div className="glass-panel rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Gauge className="h-4 w-4 text-cyan-400" />
              <h3 className="text-sm font-semibold text-white">Posture Metrics</h3>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                <p className="text-[11px] uppercase tracking-wider text-slate-400">
                  Torso Angle
                </p>
                <p className="mt-1 font-mono text-xl font-bold text-cyan-300">
                  {Number(telemetry?.torso_angle ?? 0).toFixed(1)}°
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Threshold &gt; {settings.torso_angle_threshold ?? 55}°
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                <p className="text-[11px] uppercase tracking-wider text-slate-400">
                  Aspect Ratio
                </p>
                <p className="mt-1 font-mono text-xl font-bold text-blue-300">
                  {Number(telemetry?.aspect_ratio ?? 0).toFixed(2)}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Threshold &gt; {settings.aspect_ratio_threshold ?? 0.9}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs flex items-center justify-between">
              <span className="text-slate-400 flex items-center gap-2">
                <Activity className="h-4 w-4 text-cyan-400" />
                People in Frame
              </span>
              <span className="font-mono text-base font-bold text-white">
                {telemetry?.person_count ?? 0}
              </span>
            </div>
          </div>

          <div className="glass-panel rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">
                FaceNet Identification
              </h3>
              <span className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                Exp. ≤ {settings.recognition_threshold ?? 0.9}
              </span>
            </div>

            {faces.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-800 p-4 text-center text-xs text-slate-500">
                {monitoringActive
                  ? 'No faces currently visible in camera frame.'
                  : 'Start monitoring to detect and recognize faces.'}
              </div>
            ) : (
              <div className="space-y-2.5">
                {faces.map((face, idx) => (
                  <div
                    key={`${face.name}-${idx}`}
                    className={`flex items-center justify-between rounded-xl border p-3 text-xs ${
                      face.recognized
                        ? 'border-emerald-500/30 bg-emerald-500/10'
                        : 'border-rose-500/30 bg-rose-500/10'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      {face.recognized ? (
                        <UserCheck className="h-4 w-4 text-emerald-300" />
                      ) : (
                        <UserX className="h-4 w-4 text-rose-300" />
                      )}
                      <div>
                        <p className="font-semibold text-white">{face.name}</p>
                        <p className="text-[11px] text-slate-400">
                          {face.recognized ? 'Registered Match' : 'Unrecognized Person'}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-slate-200">
                      {face.distance != null ? `d=${face.distance.toFixed(3)}` : '—'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
