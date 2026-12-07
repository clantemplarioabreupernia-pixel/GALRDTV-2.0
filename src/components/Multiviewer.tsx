import React, { useEffect, useRef } from 'react';
import { Camera, Film, Globe, Smartphone } from 'lucide-react';
import { SourceId, VideoSource } from '../types';

interface MultiviewerProps {
  sources: Record<SourceId, VideoSource>;
  pgmSource: SourceId;
  pvwSource: SourceId;
  onSelectPvw: (id: SourceId) => void;
  onCutDirect: (id: SourceId) => void;
  externalCanvas?: HTMLCanvasElement | null;
}

const SOURCE_ICONS: Record<SourceId, typeof Camera> = {
  cam1: Camera,
  cam2: Smartphone,
  external: Globe,
  media: Film,
};

const SourceTile: React.FC<{
  source: VideoSource;
  isPgm: boolean;
  isPvw: boolean;
  externalCanvas?: HTMLCanvasElement | null;
  onSelectPvw: () => void;
  onCutDirect: () => void;
}> = ({ source, isPgm, isPvw, externalCanvas, onSelectPvw, onCutDirect }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mirrorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const Icon = SOURCE_ICONS[source.id];

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (source.stream) {
      v.srcObject = source.stream;
      void v.play().catch(() => {});
    } else if (source.url && (source.id === 'media' || source.id === 'external')) {
      v.srcObject = null;
      if (!source.url.endsWith('.m3u8')) {
        v.src = source.url;
        void v.play().catch(() => {});
      }
    } else {
      v.srcObject = null;
    }
  }, [source.stream, source.url, source.id]);

  // Mirror external 3D/Holo canvas if stream is absent
  useEffect(() => {
    if (source.id !== 'external' || source.stream || !externalCanvas) return;
    const dst = mirrorCanvasRef.current;
    if (!dst) return;
    const ctx = dst.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    const draw = () => {
      if (externalCanvas.width > 0 && externalCanvas.height > 0) {
        ctx.drawImage(externalCanvas, 0, 0, dst.width, dst.height);
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [source.id, source.stream, externalCanvas]);

  const borderClass = isPgm
    ? 'border-rose-500'
    : isPvw
      ? 'border-emerald-500'
      : 'border-slate-800 hover:border-slate-700';

  return (
    <div
      onClick={onSelectPvw}
      onDoubleClick={onCutDirect}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onSelectPvw();
      }}
      className={`relative rounded-xl overflow-hidden bg-slate-950 border-2 ${borderClass} cursor-pointer transition-colors aspect-video group`}
    >
      {source.id === 'external' && !source.stream && externalCanvas ? (
        <canvas ref={mirrorCanvasRef} width={320} height={180} className="w-full h-full object-cover" />
      ) : (
        <video
          ref={videoRef}
          muted
          playsInline
          autoPlay
          loop={source.id === 'media'}
          className={`w-full h-full object-cover ${source.isReady ? 'opacity-100' : 'opacity-25'}`}
        />
      )}

      {!source.isReady && !(source.id === 'external' && externalCanvas) && (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-500 gap-1.5 pointer-events-none">
          <Icon className="w-6 h-6" />
          <span className="text-xs font-mono">SIN SEÑAL</span>
        </div>
      )}

      <div className="absolute top-2 left-2 right-2 flex items-center justify-between text-[11px] font-mono">
        <span className="bg-slate-950/85 border border-slate-800 px-2 py-0.5 rounded text-slate-200 truncate">
          {source.label}
        </span>
        {(isPgm || isPvw) && (
          <span
            className={`px-2 py-0.5 rounded font-bold ${
              isPgm ? 'bg-rose-600 text-white' : 'bg-emerald-500 text-slate-950'
            }`}
          >
            {isPgm ? 'PGM' : 'PVW'}
          </span>
        )}
      </div>

      <div className="absolute bottom-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onCutDirect();
          }}
          className="px-2 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold"
        >
          CUT AL AIRE
        </button>
      </div>
    </div>
  );
};

export const Multiviewer: React.FC<MultiviewerProps> = ({
  sources,
  pgmSource,
  pvwSource,
  onSelectPvw,
  onCutDirect,
  externalCanvas,
}) => {
  const ordered: SourceId[] = ['cam1', 'cam2', 'external', 'media'];
  return (
    <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-4">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-slate-100">
          Multiviewer MCR · 4 Señales Simultáneas
        </h3>
        <span className="text-xs text-slate-400">
          Clic: enviar a Previo (PVW) · Doble clic: Corte al Aire (PGM)
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {ordered.map((id) => (
          <SourceTile
            key={id}
            source={sources[id]}
            isPgm={pgmSource === id}
            isPvw={pvwSource === id}
            externalCanvas={externalCanvas}
            onSelectPvw={() => onSelectPvw(id)}
            onCutDirect={() => onCutDirect(id)}
          />
        ))}
      </div>
    </div>
  );
};
