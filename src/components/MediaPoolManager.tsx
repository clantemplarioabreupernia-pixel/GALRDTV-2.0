import React, { useEffect, useState } from 'react';
import { Database, Film, Play, Trash2, Upload } from 'lucide-react';
import { MediaClip } from '../types';
import { deleteVaultClip, listVaultClips, saveClipToVault } from '../utils/localVaultDb';

interface MediaPoolManagerProps {
  vaultVersion: number;
  onPlayMediaClip: (clip: MediaClip, autoReturnToStudio: boolean) => void;
}

export const MediaPoolManager: React.FC<MediaPoolManagerProps> = ({
  vaultVersion,
  onPlayMediaClip,
}) => {
  const [clips, setClips] = useState<Array<MediaClip & { sizeBytes?: number; createdAt?: string }>>([]);
  const [autoReturn, setAutoReturn] = useState(true);
  const [loading, setLoading] = useState(true);

  const loadClips = async () => {
    setLoading(true);
    try {
      const items = await listVaultClips();
      setClips(items);
    } catch {
      setClips([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadClips();
  }, [vaultVersion]);

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await saveClipToVault({
      id: `vault-${Date.now()}`,
      title: file.name.replace(/\.[^.]+$/, ''),
      category: 'COMERCIAL',
      duration: '00:20',
      durationSeconds: 20,
      sponsor: 'Pauta Local',
      mimeType: file.type || 'video/webm',
      sizeBytes: file.size,
      createdAt: new Date().toISOString(),
      blob: file,
    });
    await loadClips();
  };

  return (
    <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <Database className="w-4 h-4 text-cyan-400" />
            Bóveda Local (CristalTvLocalVault_v1) · Señal 4 (Pauta Media)
          </h3>
          <p className="text-xs text-slate-400">
            Almacena grabaciones del Estudio 10D/Holográfico y comerciales MP4/WebM con retorno automático al estudio.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={autoReturn}
              onChange={(e) => setAutoReturn(e.target.checked)}
              className="accent-cyan-400"
            />
            Retorno automático (15–30s)
          </label>
          <label className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
            <Upload className="w-3.5 h-3.5" />
            Subir Clip
            <input type="file" accept="video/*" onChange={handleUploadFile} className="hidden" />
          </label>
        </div>
      </div>

      {loading ? (
        <div className="text-xs text-slate-400 py-4">Cargando bóveda IndexedDB...</div>
      ) : clips.length === 0 ? (
        <div className="text-xs text-slate-400 py-6 text-center border border-dashed border-slate-800 rounded-xl">
          Bóveda vacía. Graba un segmento en Estudio 10D / Holograma HELIX o sube un video comercial MP4/WebM.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {clips.map((clip) => (
            <div
              key={clip.id}
              className="bg-slate-950 border border-slate-800 rounded-xl p-3 flex flex-col justify-between gap-2 text-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-slate-100 truncate flex items-center gap-1.5">
                    <Film className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    {clip.title}
                  </div>
                  <div className="font-mono text-[11px] text-slate-400 mt-0.5 tabular-nums">
                    {clip.category} · {clip.duration} ·{' '}
                    {clip.sizeBytes ? `${(clip.sizeBytes / 1024 / 1024).toFixed(2)} MB` : 'Local'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteVaultClip(clip.id);
                    await loadClips();
                  }}
                  className="text-slate-500 hover:text-rose-400 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => onPlayMediaClip(clip, autoReturn)}
                className="w-full py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold flex items-center justify-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5" />
                Emitir en Señal 4 (PGM)
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
