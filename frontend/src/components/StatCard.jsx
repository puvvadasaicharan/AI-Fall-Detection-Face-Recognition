import React from 'react';

const ACCENTS = {
  cyan: 'border-cyan-500/35 bg-cyan-500/10 text-cyan-300',
  blue: 'border-blue-500/35 bg-blue-500/10 text-blue-300',
  purple: 'border-violet-500/35 bg-violet-500/10 text-violet-300',
  emerald: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300',
  rose: 'border-rose-500/35 bg-rose-500/10 text-rose-300',
  amber: 'border-amber-500/35 bg-amber-500/10 text-amber-300',
};

export function StatCard({ title, value, subtitle, icon: Icon, accent = 'cyan' }) {
  const accentCls = ACCENTS[accent] || ACCENTS.cyan;
  return (
    <div className="control-panel control-panel-hover rounded-xl p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {title}
          </p>
          <p className="mt-1.5 font-mono text-2xl font-bold tracking-tight text-white sm:text-3xl">
            {value}
          </p>
          {subtitle && (
            <p className="mt-1 truncate text-xs text-slate-400" title={subtitle}>
              {subtitle}
            </p>
          )}
        </div>
        {Icon && (
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${accentCls}`}
          >
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>
    </div>
  );
}
