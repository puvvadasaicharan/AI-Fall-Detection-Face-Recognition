import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  FlaskConical,
  Plus,
  Save,
  Trash2,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { api } from '../services/api';
import { ConfirmModal } from '../components/ConfirmModal';
import { StatusBadge } from '../components/StatusBadge';

export function FaceManagement({ systemStatus, onRefreshStatus }) {
  const [persons, setPersons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Registration state
  const [name, setName] = useState('');
  const [personUid, setPersonUid] = useState('');
  const [targetImages, setTargetImages] = useState(20);
  const [regStatus, setRegStatus] = useState({
    active: false,
    captured: 0,
    target: 20,
  });
  const [capturing, setCapturing] = useState(false);
  const [autoCapturing, setAutoCapturing] = useState(false);
  const autoTimerRef = useRef(null);

  // Experimental recognition threshold
  const [threshold, setThreshold] = useState(
    Number(systemStatus?.settings?.recognition_threshold ?? 0.9)
  );
  const [savingThreshold, setSavingThreshold] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadPersons = async () => {
    try {
      const data = await api.getPersons();
      setPersons(data.persons || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPersons();
    api.getRegistrationStatus().then(setRegStatus).catch(() => {});
    return () => {
      if (autoTimerRef.current) clearInterval(autoTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (systemStatus?.settings?.recognition_threshold != null) {
      setThreshold(Number(systemStatus.settings.recognition_threshold));
    }
  }, [systemStatus?.settings?.recognition_threshold]);

  const stopAutoCapture = () => {
    if (autoTimerRef.current) {
      clearInterval(autoTimerRef.current);
      autoTimerRef.current = null;
    }
    setAutoCapturing(false);
  };

  const handleStartSession = async (e) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    const cleanName = name.trim();
    const cleanUid = (personUid || cleanName).trim();
    if (!cleanName || !cleanUid) {
      setError('Please enter both the person name and unique ID.');
      return;
    }
    try {
      const status = await api.startRegistration({
        name: cleanName,
        person_uid: cleanUid,
        target_images: Number(targetImages),
      });
      setRegStatus(status);
      setFeedback('Webcam registration session started. Capture clear front-facing samples.');
      onRefreshStatus?.();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleCaptureOne = async () => {
    if (capturing) return;
    setCapturing(true);
    setError('');
    try {
      const res = await api.captureRegistrationSample();
      setRegStatus(res);
      if (res.captured >= res.target) {
        stopAutoCapture();
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setCapturing(false);
    }
  };

  const handleToggleAutoCapture = () => {
    if (autoCapturing) {
      stopAutoCapture();
      return;
    }
    setAutoCapturing(true);
    autoTimerRef.current = setInterval(async () => {
      try {
        const res = await api.captureRegistrationSample();
        setRegStatus(res);
        if (res.captured >= res.target) {
          stopAutoCapture();
        }
      } catch (err) {
        setError(err.message);
      }
    }, 450);
  };

  const handleFinishRegistration = async () => {
    stopAutoCapture();
    setError('');
    try {
      const res = await api.finishRegistration();
      setRegStatus({ active: false, captured: 0, target: 20 });
      setName('');
      setPersonUid('');
      setFeedback(
        `Registered "${res.person.name}" with ${res.captured_count} face images and 512-d FaceNet embeddings.`
      );
      await loadPersons();
      onRefreshStatus?.();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleCancelRegistration = async () => {
    stopAutoCapture();
    try {
      await api.cancelRegistration();
      setRegStatus({ active: false, captured: 0, target: 20 });
      onRefreshStatus?.();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSaveThreshold = async () => {
    setSavingThreshold(true);
    setError('');
    try {
      await api.updateSettings({ recognition_threshold: Number(threshold) });
      setFeedback(`Updated experimental recognition threshold to ${Number(threshold).toFixed(2)}.`);
      onRefreshStatus?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingThreshold(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError('');
    try {
      await api.deletePerson(deleteTarget.id);
      setFeedback(`Removed registered person "${deleteTarget.name}" and their embeddings.`);
      setDeleteTarget(null);
      await loadPersons();
      onRefreshStatus?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">
            Face Recognition Management
          </h2>
          <p className="text-sm text-slate-400">
            Register people with 512-dimensional FaceNet embeddings saved to{' '}
            <code className="text-cyan-300">data/faces</code> &amp;{' '}
            <code className="text-cyan-300">data/embeddings</code>.
          </p>
        </div>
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
        {/* Registration Wizard */}
        <div className="glass-panel rounded-2xl p-5 xl:col-span-2 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <UserPlus className="h-5 w-5 text-cyan-400" />
              <h3 className="text-base font-semibold text-white">
                Register New Person
              </h3>
            </div>
            <StatusBadge
              status={regStatus.active ? 'active' : 'idle'}
              label={
                regStatus.active
                  ? `Capturing ${regStatus.captured}/${regStatus.target}`
                  : 'Ready'
              }
            />
          </div>

          {!regStatus.active ? (
            <form onSubmit={handleStartSession} className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (!personUid) {
                      // keep uid optional & auto-suggested visually
                    }
                  }}
                  placeholder="e.g. Alice Johnson"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Unique ID *
                </label>
                <input
                  type="text"
                  required
                  value={personUid}
                  onChange={(e) => setPersonUid(e.target.value)}
                  placeholder="e.g. alice_01"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 text-sm font-mono text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Target Samples
                </label>
                <input
                  type="number"
                  min={5}
                  max={30}
                  value={targetImages}
                  onChange={(e) => setTargetImages(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 text-sm font-mono text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-3 pt-1">
                <p className="text-xs text-slate-400">
                  Uses the shared singleton webcam. Live monitoring pauses safely during capture if active.
                </p>
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-glow transition hover:from-cyan-400 hover:to-blue-500"
                >
                  <Camera className="h-4 w-4" />
                  Start Webcam Registration
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#04070f] aspect-video flex items-center justify-center">
                <img
                  src={api.registrationFeedUrl}
                  alt="Face Registration Webcam Preview"
                  className="h-full w-full object-contain"
                />
              </div>

              {/* Progress bar */}
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="text-slate-300">
                    Registering <strong className="text-white">{regStatus.name}</strong> (
                    <code className="text-cyan-300">{regStatus.person_uid}</code>)
                  </span>
                  <span className="font-mono text-cyan-300">
                    {regStatus.captured} / {regStatus.target} samples
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-blue-500 transition-all"
                    style={{
                      width: `${Math.min(
                        100,
                        (regStatus.captured / Math.max(regStatus.target, 1)) * 100
                      )}%`,
                    }}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={capturing || regStatus.captured >= regStatus.target}
                  onClick={handleCaptureOne}
                  className="inline-flex items-center gap-2 rounded-xl border border-cyan-500/35 bg-cyan-500/15 px-4 py-2 text-sm font-semibold text-cyan-200 transition hover:bg-cyan-500/25 disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  Capture Sample
                </button>

                <button
                  type="button"
                  disabled={regStatus.captured >= regStatus.target}
                  onClick={handleToggleAutoCapture}
                  className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition disabled:opacity-50 ${
                    autoCapturing
                      ? 'border-amber-500/40 bg-amber-500/20 text-amber-200'
                      : 'border-blue-500/35 bg-blue-500/15 text-blue-200 hover:bg-blue-500/25'
                  }`}
                >
                  <Camera className="h-4 w-4" />
                  {autoCapturing ? 'Pause Auto-Capture' : 'Auto-Capture'}
                </button>

                <button
                  type="button"
                  disabled={regStatus.captured < 1}
                  onClick={handleFinishRegistration}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Save Embeddings
                </button>

                <button
                  type="button"
                  onClick={handleCancelRegistration}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800"
                >
                  <XCircle className="h-4 w-4" />
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Experimental Threshold Panel */}
        <div className="glass-panel rounded-2xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FlaskConical className="h-5 w-5 text-amber-300" />
                <h3 className="text-base font-semibold text-white">
                  Matching Threshold
                </h3>
              </div>
              <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                Experimental
              </span>
            </div>

            <p className="text-xs leading-relaxed text-slate-400">
              Euclidean distance cutoff on normalized 512-d FaceNet vectors (default{' '}
              <code className="text-slate-200">0.90</code> from{' '}
              <code className="text-slate-200">recognize_face.py</code>). Marked
              experimental until validated across your lighting &amp; camera angles.
            </p>

            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Distance Threshold</span>
                <span className="font-mono text-lg font-bold text-cyan-300">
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
              <div className="flex justify-between text-[11px] text-slate-500">
                <span>0.45 (Stricter)</span>
                <span>0.90 (Default)</span>
                <span>1.35 (Looser)</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={savingThreshold}
            onClick={handleSaveThreshold}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-cyan-500/35 bg-cyan-500/15 px-4 py-2.5 text-sm font-semibold text-cyan-200 transition hover:bg-cyan-500/25 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {savingThreshold ? 'Saving...' : 'Apply Experimental Threshold'}
          </button>
        </div>
      </div>

      {/* Registered Persons List */}
      <div className="glass-panel rounded-2xl p-5">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Users className="h-5 w-5 text-cyan-400" />
            <h3 className="text-base font-semibold text-white">
              Registered People ({persons.length})
            </h3>
          </div>
        </div>

        {loading ? (
          <p className="py-8 text-center text-sm text-slate-400">
            Loading registered profiles...
          </p>
        ) : persons.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-400">
            No registered people found in database or data/embeddings.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {persons.map((person) => (
              <div
                key={person.id}
                className="flex items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-4 transition hover:border-cyan-500/30"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  {person.thumbnail_url ? (
                    <img
                      src={api.personImageUrl(person.thumbnail_url)}
                      alt={person.name}
                      className="h-14 w-14 shrink-0 rounded-xl border border-slate-700 object-cover"
                    />
                  ) : (
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-lg font-bold text-cyan-300">
                      {person.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}

                  <div className="min-w-0">
                    <h4 className="truncate text-sm font-semibold text-white">
                      {person.name}
                    </h4>
                    <p className="truncate font-mono text-xs text-cyan-300">
                      ID: {person.person_uid}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {person.image_count} images · {person.embedding_dim}-d FaceNet
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setDeleteTarget(person)}
                  title="Delete registered person"
                  className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-2.5 text-rose-300 transition hover:bg-rose-500/25"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Registered Person"
        message={
          deleteTarget
            ? `Permanently delete "${deleteTarget.name}" (ID: ${deleteTarget.person_uid}) along with their saved face images and 512-d embedding file? This cannot be undone.`
            : ''
        }
        confirmLabel="Delete Person"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
