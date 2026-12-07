import React from 'react';
import { ArrowLeftRight, Columns, LayoutGrid, Maximize2, PictureInPicture2, ShieldCheck } from 'lucide-react';
import { LayoutMode, TransitionMode } from '../types';
import { BroadcastGuardCheck } from '../services/qOmegaCore';

interface TBarSwitcherProps {
  tBarValue: number;
  onTBarChange: (val: number) => void;
  transitionMode: TransitionMode;
  onTransitionModeChange: (m: TransitionMode) => void;
  layoutMode: LayoutMode;
  onLayoutModeChange: (l: LayoutMode) => void;
  onCut: () => void;
  onAutoTransition: () => void;
  guardStatus: BroadcastGuardCheck | null;
  whiteLabelKey: 'tv1_nordic' | 'tv2_noticias' | 'tv3_entretenimiento';
  onWhiteLabelChange: (key: 'tv1_nordic' | 'tv2_noticias' | 'tv3_entretenimiento') => void;
}

export const TBarSwitcher: React.FC<TBarSwitcherProps> = ({
  tBarValue,
  onTBarChange,
  transitionMode,
  onTransitionModeChange,
  layoutMode,
  onLayoutModeChange,
  onCut,
  onAutoTransition,
  guardStatus,
  whiteLabelKey,
  onWhiteLabelChange,
}) => {
  return (
    <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-4 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
          <ArrowLeftRight className="w-4 h-4 text-amber-400" />
          Conmutador Master (PGM / PVW / T-Bar)
        </h3>
        {guardStatus && (
          <div className="flex items-center gap-1.5 text-xs font-mono text-emerald-400">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>GUARD_CUT {guardStatus.smtStatus}</span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
        {/* Transition buttons + T-Bar */}
        <div className="md:col-span-5 flex items-center gap-3">
          <button
            type="button"
            onClick={onCut}
            className="px-4 py-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs tracking-wide whitespace-nowrap shrink-0"
          >
            CUT
          </button>
          <button
            type="button"
            onClick={onAutoTransition}
            className="px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs tracking-wide whitespace-nowrap shrink-0"
          >
            AUTO
          </button>
          <div className="flex-1 flex flex-col gap-1">
            <div className="flex justify-between text-[11px] font-mono text-slate-400">
              <span>PGM</span>
              <span className="tabular-nums">{Math.round(tBarValue * 100)}%</span>
              <span>PVW</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={tBarValue}
              onChange={(e) => onTBarChange(Number(e.target.value))}
              className="w-full accent-amber-400"
            />
          </div>
        </div>

        {/* Transition type + Layout mode */}
        <div className="md:col-span-4 flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-950 rounded-lg border border-slate-800">
            {(['cut', 'mix', 'wipe'] as TransitionMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onTransitionModeChange(m)}
                className={`px-2.5 py-1 text-xs rounded font-medium uppercase ${
                  transitionMode === m ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-950 rounded-lg border border-slate-800">
            {[
              { id: 'full' as const, label: 'Full', icon: Maximize2 },
              { id: 'split' as const, label: 'Split', icon: Columns },
              { id: 'pip' as const, label: 'PiP', icon: PictureInPicture2 },
              { id: 'quad' as const, label: 'Quad', icon: LayoutGrid },
            ].map((l) => {
              const Icon = l.icon;
              return (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => onLayoutModeChange(l.id)}
                  title={l.label}
                  className={`px-2 py-1 text-xs rounded flex items-center gap-1 ${
                    layoutMode === l.id ? 'bg-cyan-500 text-slate-950 font-semibold' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{l.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* White-Label Channel Profile Selector */}
        <div className="md:col-span-3 flex flex-col gap-1">
          <span className="text-[11px] text-slate-400">Perfil White-Label</span>
          <select
            value={whiteLabelKey}
            onChange={(e) =>
              onWhiteLabelChange(
                e.target.value as 'tv1_nordic' | 'tv2_noticias' | 'tv3_entretenimiento',
              )
            }
            className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-xs text-slate-100"
          >
            <option value="tv1_nordic">GALDR TV Nordic</option>
            <option value="tv2_noticias">CRISTAL NOTICIAS 24H</option>
            <option value="tv3_entretenimiento">OMEGA SHOW TV</option>
          </select>
        </div>
      </div>
    </div>
  );
};
