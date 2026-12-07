import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { Eye, Heart, ShieldAlert, Sparkles, Tv } from 'lucide-react';
import {
  AudioChannelState,
  Channel,
  LayoutMode,
  LowerThirdConfig,
  SourceId,
  TickerItem,
  VideoSource,
} from '../types';
import {
  CanvasSourceElement,
  isFloatingHeartsEnabled,
  renderPreviewCanvas,
  renderProgramCanvas,
  setFloatingHeartsEnabled,
  spawnCristabelHearts,
} from '../utils/canvasRenderer';
import {
  playAcousticBroadcastChime,
  playAcousticWinkTwinkle,
} from '../utils/cristalAcousticPulse';

interface BroadcastOverlaysProps {
  sources: Record<SourceId, VideoSource>;
  pgmSource: SourceId;
  pvwSource: SourceId;
  onSelectPvw?: (id: SourceId) => void;
  onCutPvwToPgm?: () => void;
  layoutMode: LayoutMode;
  tBarProgress: number;
  stationName: string;
  accentHex: string;
  lowerThird: LowerThirdConfig;
  tickers: TickerItem[];
  audioChannels: Record<SourceId | 'master', AudioChannelState>;
  externalCanvas?: HTMLCanvasElement | null;
  activeHlsChannel?: Channel | null;
  isCleanBroadcastMode?: boolean;
  autoReturnRemainingSec?: number | null;
}

export const BroadcastOverlays: React.FC<BroadcastOverlaysProps> = ({
  sources,
  pgmSource,
  pvwSource,
  onSelectPvw,
  onCutPvwToPgm,
  layoutMode,
  tBarProgress,
  stationName,
  accentHex,
  lowerThird,
  tickers,
  audioChannels,
  externalCanvas,
  activeHlsChannel,
  isCleanBroadcastMode = false,
  autoReturnRemainingSec = null,
}) => {
  const compositeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cam1VideoRef = useRef<HTMLVideoElement | null>(null);
  const cam2VideoRef = useRef<HTMLVideoElement | null>(null);
  const hlsVideoRef = useRef<HTMLVideoElement | null>(null);
  const mediaVideoRef = useRef<HTMLVideoElement | null>(null);
  const hlsInstanceRef = useRef<Hls | null>(null);

  const [showBugLogo, setShowBugLogo] = useState(true);
  const [showSafeAreas, setShowSafeAreas] = useState(false);
  const [isPanicMode, setIsPanicMode] = useState(false);
  const [heartsActive, setHeartsActive] = useState<boolean>(() => isFloatingHeartsEnabled());

  // Sync CAM 1 MediaStream
  useEffect(() => {
    const v = cam1VideoRef.current;
    if (!v) return;
    v.srcObject = sources.cam1.stream ?? null;
    if (sources.cam1.stream) void v.play().catch(() => {});
  }, [sources.cam1.stream]);

  // Sync CAM 2 MediaStream
  useEffect(() => {
    const v = cam2VideoRef.current;
    if (!v) return;
    v.srcObject = sources.cam2.stream ?? null;
    if (sources.cam2.stream) void v.play().catch(() => {});
  }, [sources.cam2.stream]);

  // Sync Signal 3 (HLS .m3u8 stream, direct MP4 curated stream, or 10D/Holo MediaStream)
  useEffect(() => {
    const v = hlsVideoRef.current;
    if (!v) return;

    hlsInstanceRef.current?.destroy();
    hlsInstanceRef.current = null;

    const targetUrl = activeHlsChannel?.streamUrl || activeHlsChannel?.url || '';
    const isHls = targetUrl.includes('.m3u8');

    if (targetUrl && isHls) {
      v.srcObject = null;
      if (Hls.isSupported()) {
        const hls = new Hls({ enableWorker: true, lowLatencyMode: true });
        hls.loadSource(targetUrl);
        hls.attachMedia(v);
        hlsInstanceRef.current = hls;
      } else if (v.canPlayType('application/vnd.apple.mpegurl')) {
        v.src = targetUrl;
      }
      void v.play().catch(() => {});
    } else if (targetUrl) {
      v.srcObject = null;
      v.src = targetUrl;
      v.loop = true;
      void v.play().catch(() => {});
    } else if (sources.external.stream) {
      v.removeAttribute('src');
      v.srcObject = sources.external.stream;
      void v.play().catch(() => {});
    } else {
      v.srcObject = null;
      v.removeAttribute('src');
      v.load();
    }

    return () => {
      hlsInstanceRef.current?.destroy();
      hlsInstanceRef.current = null;
    };
  }, [activeHlsChannel?.streamUrl, activeHlsChannel?.url, sources.external.stream]);

  // Sync Signal 4 (Media Pool Clip URL)
  useEffect(() => {
    const v = mediaVideoRef.current;
    if (!v) return;
    if (sources.media.url) {
      v.src = sources.media.url;
      void v.play().catch(() => {});
    } else {
      v.removeAttribute('src');
      v.load();
    }
  }, [sources.media.url]);

  // Sync audio playback volume/mute state for media/hls elements
  useEffect(() => {
    const masterMuted = audioChannels.master.muted;
    const masterVol = audioChannels.master.volume;
    if (hlsVideoRef.current) {
      hlsVideoRef.current.muted =
        masterMuted || audioChannels.external.muted || pgmSource !== 'external' || isPanicMode;
      hlsVideoRef.current.volume = Math.max(
        0,
        Math.min(1, masterVol * audioChannels.external.volume),
      );
    }
    if (mediaVideoRef.current) {
      mediaVideoRef.current.muted =
        masterMuted || audioChannels.media.muted || pgmSource !== 'media' || isPanicMode;
      mediaVideoRef.current.volume = Math.max(
        0,
        Math.min(1, masterVol * audioChannels.media.volume),
      );
    }
  }, [audioChannels, pgmSource, isPanicMode]);

  const activeTickerText = tickers
    .filter((t) => t.active)
    .map((t) => `[${t.category}] ${t.text}`)
    .join('   ◆   ');

  const renderStateRef = useRef({
    pgmSource,
    pvwSource,
    layoutMode,
    tBarProgress,
    stationName,
    accentHex,
    lowerThird,
    tickerText: activeTickerText,
    externalCanvas,
    hasStreamUrl: Boolean(activeHlsChannel?.streamUrl || activeHlsChannel?.url),
    showBugLogo,
    showSafeAreas,
    isPanicMode,
    autoReturnRemainingSec,
  });

  renderStateRef.current = {
    pgmSource,
    pvwSource,
    layoutMode,
    tBarProgress,
    stationName,
    accentHex,
    lowerThird,
    tickerText: activeTickerText,
    externalCanvas,
    hasStreamUrl: Boolean(activeHlsChannel?.streamUrl || activeHlsChannel?.url),
    showBugLogo,
    showSafeAreas,
    isPanicMode,
    autoReturnRemainingSec,
  };

  useEffect(() => {
    const pgmCanvas = compositeCanvasRef.current;
    if (!pgmCanvas) return;
    const pgmCtx = pgmCanvas.getContext('2d');
    if (!pgmCtx) return;

    let rafId = 0;
    const startTs = performance.now();

    const frame = (now: number) => {
      const st = renderStateRef.current;
      const extEl: CanvasSourceElement =
        !st.hasStreamUrl && st.externalCanvas ? st.externalCanvas : hlsVideoRef.current;

      const sourcesMap = new Map<SourceId, CanvasSourceElement>([
        ['cam1', cam1VideoRef.current],
        ['cam2', cam2VideoRef.current],
        ['external', extEl],
        ['media', mediaVideoRef.current],
      ]);

      const elapsedSec = (now - startTs) / 1000;

      renderProgramCanvas({
        canvas: pgmCanvas,
        ctx: pgmCtx,
        pgmSourceId: st.pgmSource,
        pvwSourceId: st.pvwSource,
        layoutMode: st.layoutMode,
        pipSourceId: st.pvwSource,
        tBarProgress: st.tBarProgress,
        sourcesMap,
        lowerThird: st.lowerThird,
        tickerText: st.tickerText,
        tickerOffset: elapsedSec * 92,
        showBugLogo: st.showBugLogo,
        stationName: st.stationName,
        accentHex: st.accentHex,
        isPanicMode: st.isPanicMode,
        commercialCountdown: st.autoReturnRemainingSec ?? 0,
        showSafeAreas: st.showSafeAreas,
      });

      const pvwCanvas = previewCanvasRef.current;
      if (pvwCanvas) {
        const pvwCtx = pvwCanvas.getContext('2d');
        if (pvwCtx) {
          renderPreviewCanvas({
            canvas: pvwCanvas,
            ctx: pvwCtx,
            pvwSourceId: st.pvwSource,
            sourcesMap,
          });
        }
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Clean OBS / Fullscreen Broadcast Mode
  if (isCleanBroadcastMode) {
    return (
      <div className="fixed inset-0 bg-[#05080f] flex items-center justify-center">
        <video ref={cam1VideoRef} muted playsInline autoPlay className="hidden" />
        <video ref={cam2VideoRef} muted playsInline autoPlay className="hidden" />
        <video ref={hlsVideoRef} playsInline autoPlay crossOrigin="anonymous" className="hidden" />
        <video ref={mediaVideoRef} playsInline autoPlay loop className="hidden" />
        <canvas
          ref={compositeCanvasRef}
          width={1280}
          height={720}
          className="w-full h-full object-contain"
        />
      </div>
    );
  }

  const sourceButtons: { id: SourceId; short: string }[] = [
    { id: 'cam1', short: 'CAM 1' },
    { id: 'cam2', short: 'CAM 2' },
    { id: 'external', short: 'SEÑAL 3' },
    { id: 'media', short: 'SEÑAL 4' },
  ];

  return (
    <div className="flex flex-col gap-3">
      {/* Hidden source video elements feeding BOTH PVW and PGM monitors */}
      <video ref={cam1VideoRef} muted playsInline autoPlay className="hidden" />
      <video ref={cam2VideoRef} muted playsInline autoPlay className="hidden" />
      <video ref={hlsVideoRef} playsInline autoPlay crossOrigin="anonymous" className="hidden" />
      <video ref={mediaVideoRef} playsInline autoPlay loop className="hidden" />

      {/* DOS PANTALLAS MCR: MONITOR PVW (IZQUIERDA) + MONITOR PGM (DERECHA) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        {/* PANTALLA 1: PVW (PREVIO) */}
        <div className="bg-slate-950 border-2 border-emerald-500/70 rounded-xl overflow-hidden flex flex-col">
          <div className="px-3.5 py-2 bg-[#07111a] border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-mono">
              <span className="font-bold text-emerald-400">PVW · PREVIO</span>
              <span aria-hidden="true" className="text-slate-600">
                /
              </span>
              <span className="text-slate-200 truncate max-w-[200px]">
                {sources[pvwSource].name}
              </span>
            </div>

            <div className="flex items-center gap-1">
              {sourceButtons.map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => onSelectPvw?.(btn.id)}
                  className={`px-2 py-1 rounded text-[11px] font-mono transition-colors ${
                    pvwSource === btn.id
                      ? 'bg-emerald-500 text-slate-950 font-bold'
                      : 'bg-slate-900 text-slate-400 hover:text-white'
                  }`}
                >
                  {btn.short}
                </button>
              ))}
            </div>
          </div>

          <div className="relative aspect-video bg-[#040812] w-full">
            <canvas ref={previewCanvasRef} width={1280} height={720} className="w-full h-full block" />
            <div className="pointer-events-none absolute top-2.5 left-2.5 bg-slate-950/85 border border-emerald-500/50 px-2.5 py-1 rounded text-[11px] font-mono text-emerald-300">
              PREVIO LISTO: {pvwSource.toUpperCase()}
            </div>
            {onCutPvwToPgm && (
              <button
                type="button"
                onClick={onCutPvwToPgm}
                className="absolute bottom-2.5 right-2.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition-colors"
              >
                Lanzar PVW al Aire (CUT)
              </button>
            )}
          </div>
        </div>

        {/* PANTALLA 2: PGM (AL AIRE) */}
        <div className="bg-slate-950 border-2 border-rose-500/80 rounded-xl overflow-hidden flex flex-col">
          <div className="px-3.5 py-2 bg-[#140a12] border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-mono">
              <span className="font-bold text-rose-400">PGM · AL AIRE</span>
              <span aria-hidden="true" className="text-slate-600">
                /
              </span>
              <span className="text-slate-200 truncate max-w-[180px]">
                {sources[pgmSource].name}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const next = !heartsActive;
                  setHeartsActive(next);
                  setFloatingHeartsEnabled(next);
                  if (next) {
                    spawnCristabelHearts(10);
                    playAcousticWinkTwinkle();
                  }
                }}
                title="Activar/Desactivar Corazones de Cristal Cauchy"
                className={`px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 ${
                  heartsActive ? 'bg-pink-600 text-white' : 'bg-slate-900 text-slate-400'
                }`}
              >
                <Heart className="w-3 h-3" />
                Cristal
              </button>
              <button
                type="button"
                onClick={() => setShowSafeAreas((v) => !v)}
                title="Mostrar guías Broadcast Safe Area 90% / 80%"
                className={`px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 ${
                  showSafeAreas ? 'bg-amber-500 text-slate-950 font-semibold' : 'bg-slate-900 text-slate-400'
                }`}
              >
                <Eye className="w-3 h-3" />
                Guías
              </button>
              <button
                type="button"
                onClick={() => setShowBugLogo((v) => !v)}
                title="Mostrar/Ocultar Mosca GALDR TV"
                className={`px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 ${
                  showBugLogo ? 'bg-cyan-500 text-slate-950 font-semibold' : 'bg-slate-900 text-slate-400'
                }`}
              >
                <Tv className="w-3 h-3" />
                Mosca
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !isPanicMode;
                  setIsPanicMode(next);
                  if (!next) playAcousticBroadcastChime();
                }}
                title="Placa de Reserva / Pánico Broadcast"
                className={`px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 ${
                  isPanicMode ? 'bg-rose-600 text-white font-semibold' : 'bg-slate-900 text-slate-400'
                }`}
              >
                <ShieldAlert className="w-3 h-3" />
                Espera
              </button>
            </div>
          </div>

          <div className="relative aspect-video bg-[#02040a] w-full">
            <canvas
              ref={compositeCanvasRef}
              width={1280}
              height={720}
              className="w-full h-full block"
            />
            {autoReturnRemainingSec !== null && (
              <div className="pointer-events-none absolute top-2.5 left-2.5 bg-amber-500 text-slate-950 font-mono font-bold px-2.5 py-1 rounded text-xs tabular-nums">
                RETORNO AL ESTUDIO EN {autoReturnRemainingSec}s
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                spawnCristabelHearts(14);
                playAcousticWinkTwinkle();
              }}
              className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded bg-slate-950/80 hover:bg-slate-900 border border-pink-500/40 text-pink-300 text-[11px] font-medium flex items-center gap-1"
            >
              <Sparkles className="w-3 h-3" />
              Destello Cristal
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
