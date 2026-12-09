import React, { useEffect, useState } from 'react';
import { CheckSquare, FlaskConical, RotateCcw, Save, Sliders } from 'lucide-react';
import { api } from '../services/api';

const DEFAULTS = {
  torso_angle_threshold: 55.0,
  aspect_ratio_threshold: 0.9,
  fall_duration: 1.5,
  min_consecutive_frames: 8,
  yolo_conf: 0.5,
  recognition_threshold: 0.9,
  camera_index: 0,
  face_recognition_interval: 3,
};

export function SettingsPage({ systemStatus, onRefreshStatus }) {
  const [form, setForm] = useState(DEFAULTS);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (systemStatus?.settings) {
      setForm((prev) => ({ ...prev, ...systemStatus.settings }));
    }
  }, [systemStatus?.settings]);

  const updateField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setFeedback('');
    try {
      await api.updateSettings({
        torso_angle_threshold: Number(form.torso_angle_threshold),
        aspect_ratio_threshold: Number(form.aspect_ratio_threshold),
        fall_duration: Number(form.fall_duration),
        min_consecutive_frames: Number(form.min_consecutive_frames),
        yolo_conf: Number(form.yolo_conf),
        recognition_threshold: Number(form.recognition_threshold),
        camera_index: Number(form.camera_index),
        face_recognition_interval: Number(form.face_recognition_interval),
      });
      setFeedback('Thresholds and runtime settings saved to SQLite.');
      onRefreshStatus?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = () => {
    setForm(DEFAULTS);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-white">
          Thresholds &amp; Calibration
        </h2>
        <p className="text-sm text-slate-400">
          Tune YOLO11 fall detection geometry, multi-frame confirmation, and experimental FaceNet matching.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}
      {feedback && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-3 text-sm text-emerald-200">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <form
          onSubmit={handleSave}
          className="glass-panel rounded-2xl p-6 xl:col-span-2 space-y-6"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Sliders className="h-5 w-5 text-cyan-400" />
              <h3 className="text-base font-semibold text-white">
                Fall Detection Thresholds
              </h3>
            </div>
            <button
              type="button"
              onClick={handleResetDefaults}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Defaults
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Torso Angle Threshold (degrees)
              </label>
              <input
                type="number"
                step="0.5"
                min="25"
                max="85"
                value={form.torso_angle_threshold}
                onChange={(e) => updateField('torso_angle_threshold', e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 font-mono text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-500">Default: 55° from vertical</p>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Bounding Box Aspect Ratio (W / H)
              </label>
              <input
                type="number"
                step="0.05"
                min="0.4"
                max="2.5"
                value={form.aspect_ratio_threshold}
                onChange={(e) => updateField('aspect_ratio_threshold', e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 font-mono text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-500">Default: 0.90</p>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Confirmation Duration (seconds)
              </label>
              <input
                type="number"
                step="0.1"
                min="0.3"
                max="10"
                value={form.fall_duration}
                onChange={(e) => updateField('fall_duration', e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 font-mono text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-500">Default: 1.5s sustained</p>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Min Consecutive Frames
              </label>
              <input
                type="number"
                min="2"
                max="120"
                value={form.min_consecutive_frames}
                onChange={(e) => updateField('min_consecutive_frames', e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 font-mono text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Prevents single-frame false positives (default: 8)
              </p>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                YOLO Confidence Threshold
              </label>
              <input
                type="number"
                step="0.05"
                min="0.15"
                max="0.95"
                value={form.yolo_conf}
                onChange={(e) => updateField('yolo_conf', e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 font-mono text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Face Recognition Cadence (frames)
              </label>
              <input
                type="number"
                min="1"
                max="30"
                value={form.face_recognition_interval}
                onChange={(e) =>
                  updateField('face_recognition_interval', e.target.value)
                }
                className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 font-mono text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-2 text-xs font-medium text-slate-300">
                <span>Face Recognition Threshold</span>
                <span className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                  <FlaskConical className="h-3 w-3" />
                  EXPERIMENTAL
                </span>
              </label>
              <input
                type="number"
                step="0.01"
                min="0.4"
                max="1.5"
                value={form.recognition_threshold}
                onChange={(e) => updateField('recognition_threshold', e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 font-mono text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-amber-300/80">
                Preserved at 0.90; validate in your room lighting before production use.
              </p>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Webcam Device Index
              </label>
              <input
                type="number"
                min="0"
                max="10"
                value={form.camera_index}
                onChange={(e) => updateField('camera_index', e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 font-mono text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-glow transition hover:from-cyan-400 hover:to-blue-500 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save Configuration'}
            </button>
          </div>
        </form>

        {/* Calibration Checklist */}
        <div className="glass-panel rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <CheckSquare className="h-5 w-5 text-cyan-400" />
            <h3 className="text-base font-semibold text-white">
              Normal Activity Validation
            </h3>
          </div>
          <p className="text-xs leading-relaxed text-slate-400">
            Before treating fall detection as reliable in a room, verify these normal
            activities in Live Monitoring:
          </p>
          <ul className="space-y-3 text-xs text-slate-300">
            <li className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
              <strong className="text-emerald-300">Sitting Down:</strong> Verify torso
              stays upright (&lt; 55°) and remains <code className="text-slate-200">NORMAL</code>.
            </li>
            <li className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
              <strong className="text-amber-300">Brief Bending:</strong> Brief forward bends
              (&lt; 1.5s) may briefly enter <code className="text-slate-200">CHECKING POSTURE...</code>{' '}
              but must not confirm a fall.
            </li>
            <li className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
              <strong className="text-cyan-300">Controlled Lying Down:</strong> Adjust
              camera elevation and aspect ratio threshold if intentional bed/sofa resting
              triggers alerts.
            </li>
          </ul>
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] text-amber-200">
            Prototype monitoring system only — not a certified medical or emergency safety device.
          </div>
        </div>
      </div>
    </div>
  );
}
