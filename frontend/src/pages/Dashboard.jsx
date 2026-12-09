import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Camera,
  Clock,
  Cpu,
  Play,
  ScanFace,
  ShieldAlert,
  ShieldCheck,
  Square,
  UserCheck,
  Users,
  UserX,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../services/api';
import { StatCard } from '../components/StatCard';
import { StatusBadge } from '../components/StatusBadge';

function formatDuration(totalSeconds) {
  const secs = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}

export function Dashboard({
  dashboard,
  systemStatus,
  telemetry,
  onNavigate,
  onRefreshStatus,
}) {
  const [busy, setBusy] = useState(false);
  const [controlError, setControlError] = useState('');

  const counts = dashboard?.counts || {};
  const recentActivity = dashboard?.recent_activity || [];
  const recentAlerts = dashboard?.recent_alerts || [];
  const unknownEvents = dashboard?.recent_unknown_events || [];
  const timeline = dashboard?.timeline || [];

  const monitoringActive = Boolean(systemStatus?.monitoring_active);
  const camera = telemetry?.camera || systemStatus?.camera || dashboard?.system?.camera || {};
  const models = systemStatus?.models || dashboard?.system?.models || {};
  const hardware = systemStatus?.hardware || dashboard?.system?.hardware || {};
  const settings = systemStatus?.settings || {};
  const gpu = hardware?.gpu || {};

  const stateCode = telemetry?.state_code || (monitoringActive ? 'normal' : 'idle');
  const faces = telemetry?.recognized_faces || [];
  const primaryFace = faces[0] || null;

  const aiStage =
    stateCode === 'fall_detected'
      ? 'FALL DETECTED'
      : stateCode === 'checking_posture'
      ? 'POSSIBLE FALL'
      : 'NORMAL';

  const systemLabel = camera.error
    ? 'CAM ERROR'
    : monitoringActive
    ? 'ACTIVE'
    : models?.yolo_pose?.loaded && models?.face_recognition?.loaded
    ? 'ONLINE'
    : 'DEGRADED';

  const handleToggleMonitoring = async () => {
    setBusy(true);
    setControlError('');
    try {
      if (monitoringActive) {
        await api.stopMonitoring();
      } else {
        await api.startMonitoring();
      }
      await onRefreshStatus?.();
    } catch (err) {
      setControlError(err.message || 'Unable to toggle monitoring.');
    } finally {
      setBusy(false);
    }
  };

  // Derive confidence score from actual MTCNN probability / FaceNet distance
  const faceConfidencePct = primaryFace
    ? primaryFace.recognized && primaryFace.distance != null
      ? Math.max(0, Math.min(100, Math.round((1 - primaryFace.distance / 1.4) * 100)))
      : Math.round((primaryFace.probability || 0) * 100)
    : null;

  // Build categorized System Alerts list (Fall alerts + Unknown person alerts + Camera errors)
  const categorizedAlerts = [];
  if (camera.error || telemetry?.error) {
    categorizedAlerts.push({
      id: 'cam-err-live',
      category: 'Camera Error',
      severity: 'critical',
      title: 'Camera Connection Error',
      message: telemetry?.error || camera.error,
      time: new Date().toISOString(),
    });
  }
  recentAlerts.slice(0, 4).forEach((al) => {
    categorizedAlerts.push({
      id: `fall-${al.id}`,
      category: 'Fall Alert',
      severity: al.status === 'active' ? 'critical' : 'resolved',
      title: `${al.person_name} · ${al.status.toUpperCase()}`,
      message: al.message,
      time: al.created_at,
    });
  });
  unknownEvents.slice(0, 3).forEach((ev) => {
    categorizedAlerts.push({
      id: `unk-${ev.id}`,
      category: 'Unknown Person',
      severity: 'warning',
      title: 'Unrecognized Face Detected',
      message: ev.details || 'Face outside registered recognition threshold.',
      time: ev.created_at,
    });
  });

  return (
    <div className="space-y-5">
      {/* 1. Overview Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Total Monitoring Time"
          value={formatDuration(counts.total_monitoring_seconds)}
          subtitle={
            monitoringActive
              ? `Live session: ${formatDuration(counts.active_session_seconds)}`
              : 'Cumulative recorded sessions'
          }
          icon={Clock}
          accent="cyan"
        />
        <StatCard
          title="Falls Detected"
          value={counts.confirmed_fall_events ?? 0}
          subtitle={`${counts.total_fall_events ?? 0} total posture events · ${counts.active_alerts ?? 0} active`}
          icon={ShieldAlert}
          accent="rose"
        />
        <StatCard
          title="Registered Persons"
          value={counts.total_registered_persons ?? 0}
          subtitle="512-d FaceNet embeddings active"
          icon={Users}
          accent="purple"
        />
        <StatCard
          title="System Status"
          value={systemLabel}
          subtitle={`${gpu.cuda_available ? 'CUDA GPU' : 'CPU'} · ${models?.yolo_pose?.loaded ? 'YOLO11' : '—'} + FaceNet`}
          icon={ShieldCheck}
          accent={camera.error ? 'rose' : 'blue'}
        />
      </div>

      {controlError && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
          {controlError}
        </div>
      )}

      {/* 2. Large Live Camera Feed + AI Detection Status + Face Recognition */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Live Camera Feed (Single Shared Webcam) */}
        <div className="control-panel-cyan rounded-xl p-4 xl:col-span-8 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
            <div className="flex items-center gap-2.5">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  monitoringActive
                    ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                    : 'bg-slate-500'
                }`}
              />
              <div>
                <h2 className="text-sm font-bold tracking-wide text-white uppercase">
                  Primary Camera Feed · CAM-01
                </h2>
                <p className="font-mono text-[11px] text-slate-400">
                  YOLO11 Pose Skeleton + MTCNN / FaceNet Overlay ·{' '}
                  {camera.resolution || '640x480'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="rounded-lg border border-slate-800 bg-[#04070E] px-2.5 py-1 font-mono text-[11px] text-cyan-300">
                {monitoringActive && telemetry?.fps != null
                  ? `${Number(telemetry.fps).toFixed(1)} FPS`
                  : '0.0 FPS'}
              </div>
              <StatusBadge
                status={camera.connected ? 'active' : camera.error ? 'camera_error' : 'idle'}
                label={camera.connected ? 'CAM LIVE' : camera.error ? 'CAM ERROR' : 'STANDBY'}
                pulse={camera.connected}
              />
              <button
                type="button"
                disabled={busy}
                onClick={handleToggleMonitoring}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white transition disabled:opacity-50 ${
                  monitoringActive
                    ? 'border border-rose-500/50 bg-rose-600/85 hover:bg-rose-500'
                    : 'border border-cyan-400/40 bg-cyan-600 hover:bg-cyan-500 shadow-glow'
                }`}
              >
                {monitoringActive ? (
                  <>
                    <Square className="h-3.5 w-3.5" />
                    {busy ? 'Stopping...' : 'Stop'}
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" />
                    {busy ? 'Starting...' : 'Start Feed'}
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="relative overflow-hidden rounded-lg border border-slate-800 bg-[#04070E] aspect-video flex items-center justify-center">
            <img
              src={api.videoFeedUrl}
              alt="AI Guardian Primary Webcam Feed"
              className="h-full w-full object-contain"
            />
            <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-2 rounded-lg border border-slate-700/80 bg-[#04070E]/85 px-3 py-1.5 font-mono text-[11px] text-slate-200">
              <span className="text-cyan-300">
                POSE: {telemetry?.person_count ?? 0} person(s)
              </span>
              <span className="text-slate-600">|</span>
              <span>
                ID:{' '}
                <strong
                  className={
                    telemetry?.primary_person === 'UNKNOWN'
                      ? 'text-rose-300'
                      : telemetry?.primary_person && telemetry?.primary_person !== 'NONE'
                      ? 'text-emerald-300'
                      : 'text-slate-400'
                  }
                >
                  {telemetry?.primary_person || 'NONE'}
                </strong>
              </span>
              <span className="text-slate-600">|</span>
              <span>{telemetry?.inference_ms ? `${telemetry.inference_ms}ms` : '—ms'}</span>
            </div>
          </div>
        </div>

        {/* Right Column: AI Detection Status + Face Recognition */}
        <div className="xl:col-span-4 flex flex-col gap-5">
          {/* AI Detection Status Panel */}
          <div className="control-panel rounded-xl p-4 space-y-3.5">
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-cyan-400" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                  AI Detection Status
                </h3>
              </div>
              <span className="font-mono text-[11px] text-slate-400">
                YOLO11 Pose
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                {
                  label: 'NORMAL',
                  active: aiStage === 'NORMAL',
                  cls: 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300',
                },
                {
                  label: 'POSSIBLE FALL',
                  active: aiStage === 'POSSIBLE FALL',
                  cls: 'border-amber-500/50 bg-amber-500/15 text-amber-300',
                },
                {
                  label: 'FALL DETECTED',
                  active: aiStage === 'FALL DETECTED',
                  cls: 'border-rose-500/60 bg-rose-500/20 text-rose-200 shadow-dangerGlow',
                },
              ].map((s) => (
                <div
                  key={s.label}
                  className={`rounded-lg border px-2 py-2.5 text-center font-mono text-[10px] font-bold tracking-wider transition ${
                    s.active
                      ? s.cls
                      : 'border-slate-800 bg-[#04070E] text-slate-500'
                  }`}
                >
                  {s.label}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-lg border border-slate-800 bg-[#04070E] p-2.5">
                <span className="text-[10px] uppercase text-slate-500">Torso Angle</span>
                <p className="mt-0.5 font-mono text-base font-bold text-cyan-300">
                  {Number(telemetry?.torso_angle ?? 0).toFixed(1)}°
                </p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#04070E] p-2.5">
                <span className="text-[10px] uppercase text-slate-500">Aspect Ratio</span>
                <p className="mt-0.5 font-mono text-base font-bold text-blue-300">
                  {Number(telemetry?.aspect_ratio ?? 0).toFixed(2)}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between font-mono text-[11px] text-slate-400">
              <span>
                Frames: {telemetry?.consecutive_frames ?? 0}/{settings.min_consecutive_frames ?? 8}
              </span>
              <span>
                Window: {telemetry?.elapsed_seconds ?? 0}s/{settings.fall_duration ?? 1.5}s
              </span>
            </div>
          </div>

          {/* Face Recognition Panel */}
          <div className="control-panel rounded-xl p-4 space-y-3.5 flex-1">
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
              <div className="flex items-center gap-2">
                <ScanFace className="h-4 w-4 text-violet-400" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                  Face Recognition
                </h3>
              </div>
              <span className="rounded border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                THR ≤ {settings.recognition_threshold ?? 0.9}
              </span>
            </div>

            {!primaryFace ? (
              <div className="rounded-lg border border-dashed border-slate-800 bg-[#04070E] p-4 text-center text-xs text-slate-500">
                {monitoringActive
                  ? 'Scanning frame for faces...'
                  : 'Start feed to activate FaceNet identification.'}
              </div>
            ) : primaryFace.recognized ? (
              <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <UserCheck className="h-4 w-4 text-emerald-300" />
                    <span className="text-sm font-bold text-white">
                      {primaryFace.name}
                    </span>
                  </div>
                  <StatusBadge status="recognized" label="VERIFIED" />
                </div>
                <div className="flex items-center justify-between font-mono text-xs text-slate-300">
                  <span>Confidence: {faceConfidencePct}%</span>
                  <span>Dist: {primaryFace.distance?.toFixed(3)}</span>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <UserX className="h-4 w-4 text-rose-300" />
                    <span className="text-sm font-bold text-rose-200">
                      UNKNOWN PERSON
                    </span>
                  </div>
                  <StatusBadge status="unknown" label="ALERT" />
                </div>
                <div className="flex items-center justify-between font-mono text-xs text-slate-300">
                  <span>Face Prob: {faceConfidencePct}%</span>
                  <span>
                    {primaryFace.distance != null
                      ? `Dist: ${primaryFace.distance.toFixed(3)}`
                      : 'No match'}
                  </span>
                </div>
              </div>
            )}

            {faces.length > 1 && (
              <p className="font-mono text-[11px] text-slate-400">
                +{faces.length - 1} additional face(s) detected in frame
              </p>
            )}

            <div className="flex items-center justify-between pt-1 text-[11px] text-slate-400">
              <span className="flex items-center gap-1.5">
                <Cpu className="h-3.5 w-3.5 text-cyan-400" />
                {gpu.device_name || 'GPU'}
              </span>
              <button
                type="button"
                onClick={() => onNavigate('face-recognition')}
                className="font-medium text-cyan-300 hover:text-cyan-200"
              >
                Details →
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 3. System Alerts + Analytics Chart + Recent Events */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* System Alerts Panel */}
        <div className="control-panel rounded-xl p-4 xl:col-span-4 flex flex-col">
          <div className="mb-3 flex items-center justify-between border-b border-slate-800/80 pb-2.5">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-rose-400" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                System Alerts
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('fall-detection')}
              className="text-xs font-medium text-cyan-300 hover:text-cyan-200"
            >
              Manage →
            </button>
          </div>

          <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
            {categorizedAlerts.length === 0 ? (
              <div className="flex h-44 items-center justify-center rounded-lg border border-dashed border-slate-800 text-xs text-slate-500">
                No fall, unknown-person, or camera alerts.
              </div>
            ) : (
              categorizedAlerts.map((item) => (
                <div
                  key={item.id}
                  className={`rounded-lg border p-3 text-xs ${
                    item.severity === 'critical'
                      ? 'border-rose-500/35 bg-rose-500/10'
                      : item.severity === 'warning'
                      ? 'border-violet-500/35 bg-violet-500/10'
                      : 'border-slate-800 bg-[#04070E]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white">{item.title}</span>
                    <span className="font-mono text-[10px] uppercase text-slate-400">
                      {item.category}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-300 leading-snug">{item.message}</p>
                  <p className="mt-1 font-mono text-[10px] text-slate-500">
                    {new Date(item.time).toLocaleString()}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Analytics Chart */}
        <div className="control-panel rounded-xl p-4 xl:col-span-8 flex flex-col">
          <div className="mb-3 flex items-center justify-between border-b border-slate-800/80 pb-2.5">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                Detection Activity Analytics
              </h3>
              <p className="text-[11px] text-slate-400">
                Hourly SQLite detections, normal posture intervals, and fall events
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="text-xs font-medium text-cyan-300 hover:text-cyan-200"
            >
              Full Analytics →
            </button>
          </div>

          {timeline.length === 0 ? (
            <div className="flex h-56 items-center justify-center rounded-lg border border-dashed border-slate-800 bg-[#04070E] text-xs text-slate-500">
              Start monitoring to populate detection analytics.
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={timeline}>
                  <defs>
                    <linearGradient id="cgDet" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#22d3ee" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="cgFall" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#f43f5e" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis
                    dataKey="bucket"
                    stroke="#64748b"
                    tick={{ fontSize: 11 }}
                    tickFormatter={(v) => String(v).slice(11, 16) || v}
                  />
                  <YAxis stroke="#64748b" tick={{ fontSize: 11 }} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#060b16',
                      borderColor: '#1e293b',
                      borderRadius: '10px',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="detections"
                    name="People Detected"
                    stroke="#22d3ee"
                    fill="url(#cgDet)"
                  />
                  <Area
                    type="monotone"
                    dataKey="normal"
                    name="Normal Activity"
                    stroke="#8b5cf6"
                    fillOpacity={0.08}
                    fill="#8b5cf6"
                  />
                  <Area
                    type="monotone"
                    dataKey="falls"
                    name="Fall Events"
                    stroke="#f43f5e"
                    fill="url(#cgFall)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* 4. Recent Events */}
      <div className="control-panel rounded-xl p-4">
        <div className="mb-3 flex items-center justify-between border-b border-slate-800/80 pb-2.5">
          <div className="flex items-center gap-2">
            <Camera className="h-4 w-4 text-cyan-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-white">
              Recent Events
            </h3>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="text-xs font-medium text-cyan-300 hover:text-cyan-200"
          >
            Event History →
          </button>
        </div>

        {recentActivity.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            No SQLite events logged yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="pb-2.5 font-medium">Person</th>
                  <th className="pb-2.5 font-medium">Event Type</th>
                  <th className="pb-2.5 font-medium">Status</th>
                  <th className="pb-2.5 font-medium">Details</th>
                  <th className="pb-2.5 font-medium">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {recentActivity.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-900/50">
                    <td className="py-2.5 font-semibold text-white">{ev.person_name}</td>
                    <td className="py-2.5 font-mono text-cyan-200/90">{ev.event_type}</td>
                    <td className="py-2.5">
                      <StatusBadge status={ev.status} />
                    </td>
                    <td className="py-2.5 text-slate-400 max-w-md truncate">
                      {ev.details || '—'}
                    </td>
                    <td className="py-2.5 font-mono text-slate-400">
                      {new Date(ev.created_at).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
