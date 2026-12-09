import React, { useEffect, useState } from 'react';
import { FlaskConical, Save, ScanFace, UserCheck, UserX } from 'lucide-react';
import { api } from '../services/api';
import { StatusBadge } from '../components/StatusBadge';

export function FaceRecognitionPage({ systemStatus, telemetry, onNavigate, onRefreshStatus }) {
  const [recentDetections, setRecentDetections] = useState([]);
  const [threshold, setThreshold] = useState(
    Number(systemStatus?.settings?.recognition_threshold ?? 0.9)
  );
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const faces = telemetry?.recognized_faces || [];
  const monitoringActive = Boolean(systemStatus?.monitoring_active);

  useEffect(() => {
    api
      .getEvents({ eventType: 'person_detected', page: 1, pageSize: 12 })
      .then((res) => setRecentDetections(res.items || []))
      .catch(() => {});
  }, [telemetry?.primary_person]);

  useEffect(() => {
    if (systemStatus?.settings?.recognition_threshold != null) {
      setThreshold(Number(systemStatus.settings.recognition_threshold));
    }
  }, [systemStatus?.settings?.recognition_threshold]);

  const handleSaveThreshold = async () => {
    setSaving(true);
    setError('');
    setFeedback('');
    try {
      await api.updateSettings({ recognition_threshold: Number(threshold) });
      setFeedback(`Experimental threshold updated to ${Number(threshold).toFixed(2)}.`);
      await onRefreshStatus?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-white">
            Face Recognition Monitor
          </h2>
          <p className="text-xs text-slate-400">
            MTCNN face alignment + InceptionResnetV1 (VGGFace2) 512-d embeddings from{' '}
            <code className="text-cyan-300">data/embeddings/</code>.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('persons')}
          className="rounded-lg border border-cyan-400/40 bg-cyan-600/20 px-4 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-600/30"
        >
          Manage Registered Persons →
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
          {error}
        </div>
      )}
      {feedback && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="control-panel-cyan rounded-xl p-4 xl:col-span-7 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
            <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-white">
              <ScanFace className="h-4 w-4 text-cyan-400" />
              Live Camera Face Overlay
            </span>
            <StatusBadge
              status={monitoringActive ? 'active' : 'idle'}
              label={monitoringActive ? 'ACTIVE' : 'STANDBY'}
              pulse={monitoringActive}
            />
          </div>
          <div className="overflow-hidden rounded-lg border border-slate-800 bg-[#04070E] aspect-video flex items-center justify-center">
            <img
              src={api.videoFeedUrl}
              alt="Live Face Recognition Stream"
              className="h-full w-full object-contain"
            />
          </div>
        </div>

        <div className="xl:col-span-5 space-y-5">
          <div className="control-panel rounded-xl p-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-white">
              Current Frame Detections
            </h3>
            {faces.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-800 bg-[#04070E] p-5 text-center text-xs text-slate-500">
                {monitoringActive
                  ? 'No faces currently visible in webcam frame.'
                  : 'Start Live Monitoring to run FaceNet recognition.'}
              </div>
            ) : (
              <div className="space-y-2.5">
                {faces.map((f, idx) => (
                  <div
                    key={`${f.name}-${idx}`}
                    className={`flex items-center justify-between rounded-lg border p-3 text-xs ${
                      f.recognized
                        ? 'border-emerald-500/35 bg-emerald-500/10'
                        : 'border-rose-500/35 bg-rose-500/10'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      {f.recognized ? (
                        <UserCheck className="h-4 w-4 text-emerald-300" />
                      ) : (
                        <UserX className="h-4 w-4 text-rose-300" />
                      )}
                      <div>
                        <p className="font-bold text-white">
                          {f.recognized ? f.name : 'UNKNOWN PERSON'}
                        </p>
                        <p className="font-mono text-[11px] text-slate-400">
                          MTCNN prob: {Math.round((f.probability || 0) * 100)}%
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-cyan-300">
                      {f.distance != null ? `dist ${f.distance.toFixed(3)}` : '—'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="control-panel rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-white">
                <FlaskConical className="h-4 w-4 text-amber-300" />
                Experimental Threshold
              </span>
              <span className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                EXPERIMENTAL
              </span>
            </div>
            <div className="flex items-center justify-between font-mono text-xs">
              <span className="text-slate-400">Max Euclidean Distance</span>
              <span className="text-base font-bold text-cyan-300">
                {Number(threshold).toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min="0.45"
              max="1.35"
              step="0.01"
              value={threshold}
              onChange={(e) => setThreshold(parseFloat(e.target.value))}
              className="w-full accent-cyan-400"
            />
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveThreshold}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-cyan-500/35 bg-cyan-500/15 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Saving...' : 'Apply Threshold'}
            </button>
          </div>
        </div>
      </div>

      {/* Recent Recognition History */}
      <div className="control-panel rounded-xl p-4">
        <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-white">
          Recent Face Recognition Logs
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="pb-2 font-medium">Identity</th>
                <th className="pb-2 font-medium">Status</th>
                <th className="pb-2 font-medium">Distance</th>
                <th className="pb-2 font-medium">MTCNN Prob</th>
                <th className="pb-2 font-medium">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {recentDetections.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-500">
                    No face detection events recorded yet.
                  </td>
                </tr>
              ) : (
                recentDetections.map((ev) => (
                  <tr key={ev.id}>
                    <td className="py-2.5 font-semibold text-white">{ev.person_name}</td>
                    <td className="py-2.5">
                      <StatusBadge status={ev.status} />
                    </td>
                    <td className="py-2.5 font-mono text-cyan-300">
                      {ev.face_distance != null ? ev.face_distance.toFixed(4) : '—'}
                    </td>
                    <td className="py-2.5 font-mono text-slate-300">
                      {ev.confidence != null ? `${Math.round(ev.confidence * 100)}%` : '—'}
                    </td>
                    <td className="py-2.5 font-mono text-slate-400">
                      {new Date(ev.created_at).toLocaleString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
