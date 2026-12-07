import React, { useState } from 'react';
import { Check, Copy, ExternalLink, Plus, RefreshCw, Trash2, Type } from 'lucide-react';
import { LowerThirdConfig, TickerItem } from '../types';

interface CharacterGeneratorProps {
  lowerThird: LowerThirdConfig;
  onChangeLowerThird: (patch: Partial<LowerThirdConfig>) => void;
  tickers: TickerItem[];
  onChangeTickers: (next: TickerItem[]) => void;
  onRefreshNews: () => Promise<void>;
}

export const CharacterGenerator: React.FC<CharacterGeneratorProps> = ({
  lowerThird,
  onChangeLowerThird,
  tickers,
  onChangeTickers,
  onRefreshNews,
}) => {
  const [newTickerText, setNewTickerText] = useState('');
  const [newTickerCategory, setNewTickerCategory] = useState<TickerItem['category']>('NOTICIA');
  const [copiedMode, setCopiedMode] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const handleAddTicker = () => {
    const clean = newTickerText.trim();
    if (!clean) return;
    onChangeTickers([
      { id: `tk-${Date.now()}`, text: clean, category: newTickerCategory, active: true },
      ...tickers,
    ]);
    setNewTickerText('');
  };

  const copyCleanUrl = (mode: 'broadcast' | 'obs') => {
    const url = `${window.location.origin}/?mode=${mode}`;
    void navigator.clipboard.writeText(url);
    setCopiedMode(mode);
    window.setTimeout(() => setCopiedMode(null), 2000);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Lower Third Editor */}
      <div className="lg:col-span-6 bg-slate-900/70 border border-slate-800 rounded-xl p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <Type className="w-4 h-4 text-amber-400" />
            Generador de Caracteres (Lower Third)
          </h3>
          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={lowerThird.enabled}
              onChange={(e) => onChangeLowerThird({ enabled: e.target.checked })}
              className="accent-amber-400"
            />
            Visible al Aire
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="flex flex-col gap-1">
            <span className="text-slate-400">Titular Principal</span>
            <input
              type="text"
              value={lowerThird.title}
              onChange={(e) => onChangeLowerThird({ title: e.target.value })}
              className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-100"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-slate-400">Ubicación / Sello</span>
            <input
              type="text"
              value={lowerThird.location}
              onChange={(e) => onChangeLowerThird({ location: e.target.value })}
              className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-100"
            />
          </label>
        </div>

        <label className="flex flex-col gap-1 text-xs">
          <span className="text-slate-400">Subtítulo / Bajada</span>
          <input
            type="text"
            value={lowerThird.subtitle}
            onChange={(e) => onChangeLowerThird({ subtitle: e.target.value })}
            className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-100"
          />
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
          <label className="flex flex-col gap-1">
            <span className="text-slate-400">Badge Pauta</span>
            <input
              type="text"
              value={lowerThird.productBadge ?? ''}
              onChange={(e) => onChangeLowerThird({ productBadge: e.target.value })}
              placeholder="EN AIRE 60 FPS"
              className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-100"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-slate-400">Precio / Oferta</span>
            <input
              type="text"
              value={lowerThird.priceTag ?? ''}
              onChange={(e) => onChangeLowerThird({ priceTag: e.target.value })}
              placeholder="$45.00"
              className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-100"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-slate-400">WhatsApp (QR)</span>
            <input
              type="text"
              value={lowerThird.whatsapp ?? ''}
              onChange={(e) => onChangeLowerThird({ whatsapp: e.target.value })}
              placeholder="+47 900 33 880"
              className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-100 font-mono"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1.5">
            {(['gold', 'omega', 'classic', 'minimal'] as const).map((theme) => (
              <button
                key={theme}
                type="button"
                onClick={() => onChangeLowerThird({ theme })}
                className={`px-2.5 py-1 rounded text-xs font-medium capitalize ${
                  lowerThird.theme === theme
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                {theme}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => copyCleanUrl('obs')}
              className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
            >
              {copiedMode === 'obs' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              Copiar ?mode=obs
            </button>
            <a
              href="/?mode=broadcast"
              className="px-2.5 py-1.5 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5 whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Vista Limpia
            </a>
          </div>
        </div>
      </div>

      {/* Ticker Manager */}
      <div className="lg:col-span-6 bg-slate-900/70 border border-slate-800 rounded-xl p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-100">
            Cintillo de Noticias Continuo (Ticker)
          </h3>
          <button
            type="button"
            disabled={refreshing}
            onClick={async () => {
              setRefreshing(true);
              await onRefreshNews();
              setRefreshing(false);
            }}
            className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Actualizar Titulares
          </button>
        </div>

        <div className="flex gap-2">
          <select
            value={newTickerCategory}
            onChange={(e) => setNewTickerCategory(e.target.value as TickerItem['category'])}
            className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-xs text-slate-200"
          >
            <option value="NOTICIA">NOTICIA</option>
            <option value="PUBLICIDAD">PUBLICIDAD</option>
            <option value="COMUNICADO">COMUNICADO</option>
            <option value="EVENTO">EVENTO</option>
          </select>
          <input
            type="text"
            value={newTickerText}
            onChange={(e) => setNewTickerText(e.target.value)}
            placeholder="Agregar titular al cintillo..."
            className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100"
          />
          <button
            type="button"
            onClick={handleAddTicker}
            className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            Agregar
          </button>
        </div>

        <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
          {tickers.map((tk) => (
            <div
              key={tk.id}
              className="flex items-center justify-between gap-2 bg-slate-950/70 border border-slate-800 rounded-lg px-3 py-2 text-xs"
            >
              <label className="flex items-center gap-2 flex-1 min-w-0 cursor-pointer">
                <input
                  type="checkbox"
                  checked={tk.active}
                  onChange={() =>
                    onChangeTickers(
                      tickers.map((item) =>
                        item.id === tk.id ? { ...item, active: !item.active } : item,
                      ),
                    )
                  }
                  className="accent-cyan-400"
                />
                <span className="font-mono text-[11px] text-amber-400 shrink-0">{tk.category}</span>
                <span className="text-slate-200 truncate">{tk.text}</span>
              </label>
              <button
                type="button"
                onClick={() => onChangeTickers(tickers.filter((item) => item.id !== tk.id))}
                className="text-slate-500 hover:text-rose-400 shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
