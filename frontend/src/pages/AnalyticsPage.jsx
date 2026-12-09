import React from 'react';
import { BarChart3, Cpu, HardDrive } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export function AnalyticsPage({ dashboard, systemStatus }) {
  const timeline = dashboard?.timeline || [];
  const breakdown = dashboard?.event_breakdown || [];
  const hardware = systemStatus?.hardware || {};
  const gpu = hardware?.gpu || {};

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-white">
          System &amp; Detection Analytics
        </h2>
        <p className="text-xs text-slate-400">
          Real telemetry aggregated from SQLite event history and CUDA GPU diagnostics.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <div className="control-panel rounded-xl p-5">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-white">
              Hourly Activity Trend
            </h3>
            <BarChart3 className="h-4 w-4 text-cyan-400" />
          </div>
          {timeline.length === 0 ? (
            <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-slate-800 text-xs text-slate-500">
              No timeline data recorded yet.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={timeline}>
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
                    fill="#22d3ee"
                    fillOpacity={0.18}
                  />
                  <Area
                    type="monotone"
                    dataKey="normal"
                    name="Normal Activity"
                    stroke="#8b5cf6"
                    fill="#8b5cf6"
                    fillOpacity={0.12}
                  />
                  <Area
                    type="monotone"
                    dataKey="falls"
                    name="Fall Events"
                    stroke="#f43f5e"
                    fill="#f43f5e"
                    fillOpacity={0.22}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="control-panel rounded-xl p-5">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-white">
              Event Breakdown by Type
            </h3>
            <BarChart3 className="h-4 w-4 text-violet-400" />
          </div>
          {breakdown.length === 0 ? (
            <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-slate-800 text-xs text-slate-500">
              No SQLite events recorded yet.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={breakdown}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="event_type" stroke="#64748b" tick={{ fontSize: 10 }} />
                  <YAxis stroke="#64748b" tick={{ fontSize: 11 }} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#060b16',
                      borderColor: '#1e293b',
                      borderRadius: '10px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" name="Events" fill="#3b82f6" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Hardware Telemetry */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="control-panel rounded-xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
            <Cpu className="h-4 w-4 text-cyan-400" />
            GPU Accelerator
          </div>
          <p className="font-mono text-sm font-bold text-white">
            {gpu.device_name || 'CPU Only'}
          </p>
          <p className="font-mono text-xs text-slate-400">
            Utilization: {gpu.utilization_percent ?? 0}% · Temp: {gpu.temperature_c ?? '—'}°C
          </p>
        </div>

        <div className="control-panel rounded-xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
            <HardDrive className="h-4 w-4 text-violet-400" />
            GPU VRAM
          </div>
          <p className="font-mono text-sm font-bold text-white">
            {gpu.vram_used_mb != null
              ? `${gpu.vram_used_mb} / ${gpu.vram_total_mb} MB`
              : 'N/A'}
          </p>
          <p className="font-mono text-xs text-slate-400">
            CUDA Active: {gpu.cuda_available ? 'Yes' : 'No'}
          </p>
        </div>

        <div className="control-panel rounded-xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
            <Cpu className="h-4 w-4 text-blue-400" />
            Host System Memory
          </div>
          <p className="font-mono text-sm font-bold text-white">
            {hardware.ram_used_gb ?? '—'} / {hardware.ram_total_gb ?? '—'} GB
          </p>
          <p className="font-mono text-xs text-slate-400">
            RAM: {hardware.ram_percent ?? 0}% · CPU: {hardware.cpu_percent ?? 0}%
          </p>
        </div>
      </div>
    </div>
  );
}
