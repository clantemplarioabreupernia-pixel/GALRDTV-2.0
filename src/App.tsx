import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Calendar,
  Camera,
  Check,
  Copy,
  Globe,
  Layers,
  Radio,
  Sparkles,
  Tv,
  VideoOff,
} from 'lucide-react';
import { WHITE_LABEL_TV_CONFIGS } from './config/whiteLabelProfiles';
import { CHANNEL_CATEGORIES, PRESET_CHANNELS } from './data/channels';
import {
  AudioChannelState,
  AudioDuckingConfig,
  Channel,
  ChannelCategory,
  LayoutMode,
  LowerThirdConfig,
  MediaClip,
  PlayoutMode,
  ScheduleItem,
  SourceId,
  TickerItem,
  TransitionMode,
  VideoSource,
} from './types';
import { BroadcastGuardCheck, evaluateBroadcastCutGuard } from './services/qOmegaCore';
import { fetchBroadcastHeadlines } from './services/newsService';
import { galdrAudio } from './utils/galdrAudio';
import { playAcousticBroadcastChime } from './utils/cristalAcousticPulse';
import { compileHelixScript, verifyHelixProgram } from './utils/helixVm';
import { BroadcastOverlays } from './components/BroadcastOverlays';
import { GaldrTvLogo } from './components/GaldrTvLogo';
import { Multiviewer } from './components/Multiviewer';
import { TBarSwitcher } from './components/TBarSwitcher';
import { AudioConsole } from './components/AudioConsole';
import { CharacterGenerator } from './components/CharacterGenerator';
import { LiveRealityShoppingBar } from './components/LiveRealityShoppingBar';
import {
  MobileReporterPanel,
  MobileReporterSenderView,
} from './components/MobileReporterPanel';
import { MediaPoolManager } from './components/MediaPoolManager';
import {
  DEFAULT_24H_SCHEDULE,
  SCHEDULE_STORAGE_KEY,
  UnifiedBroadcastScheduleManager,
} from './components/UnifiedBroadcastScheduleManager';
import { ProceduralCinemaStudioPanel } from './components/studio/ProceduralCinemaStudioPanel';
import { EstudioHolograficoHelix } from './components/studio/EstudioHolograficoHelix';
import { HelixToolsStudioDrawer } from './components/studio/HelixToolsStudioDrawer';
import { AgentDirectorConsole } from './components/AgentDirectorConsole';

type TvWorkspaceTab = 'studio10d' | 'mcr' | 'holo9' | 'schedule' | 'helix';
type WhiteLabelKey = 'tv1_nordic' | 'tv2_noticias' | 'tv3_entretenimiento';

function getInitialQueryMode() {
  if (typeof window === 'undefined') {
    return { mode: 'app', peer: '', room: 'galdr-studio-01' };
  }
  const params = new URLSearchParams(window.location.search);
  return {
    mode: params.get('mode') || 'app',
    peer: params.get('peer') || '',
    room: params.get('room') || 'galdr-studio-01',
  };
}

function loadSavedSchedule(): ScheduleItem[] {
  if (typeof window === 'undefined') return DEFAULT_24H_SCHEDULE;
  try {
    const raw = window.localStorage.getItem(SCHEDULE_STORAGE_KEY);
    if (!raw) return DEFAULT_24H_SCHEDULE;
    const parsed = JSON.parse(raw) as ScheduleItem[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_24H_SCHEDULE;
  } catch {
    return DEFAULT_24H_SCHEDULE;
  }
}

export function App() {
  const query = getInitialQueryMode();

  // Standalone Mobile Reporter Camera View (?mode=reporter&room=...&peer=...)
  if (query.mode === 'reporter' && (query.peer || query.room)) {
    return <MobileReporterSenderView targetPeerId={query.peer || undefined} roomId={query.room} />;
  }

  return <TvStationShell isCleanBroadcastMode={query.mode === 'broadcast' || query.mode === 'obs'} />;
}

const TvStationShell: React.FC<{ isCleanBroadcastMode: boolean }> = ({
  isCleanBroadcastMode,
}) => {
  const [activeTab, setActiveTab] = useState<TvWorkspaceTab>('studio10d');
  const [whiteLabelKey, setWhiteLabelKey] = useState<WhiteLabelKey>('tv1_nordic');
  const stationProfile = WHITE_LABEL_TV_CONFIGS[whiteLabelKey];

  // Broadcast Bus State
  const [pgmSource, setPgmSource] = useState<SourceId>('external');
  const [pvwSource, setPvwSource] = useState<SourceId>('cam1');
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('full');
  const [transitionMode, setTransitionMode] = useState<TransitionMode>('mix');
  const [tBarValue, setTBarValue] = useState<number>(0);

  // Source streams & canvases
  const [cam1Stream, setCam1Stream] = useState<MediaStream | null>(null);
  const [cam1Active, setCam1Active] = useState(false);
  const [cam2Stream, setCam2Stream] = useState<MediaStream | null>(null);

  const [studio10dStream, setStudio10dStream] = useState<MediaStream | null>(null);
  const [studio10dCanvas, setStudio10dCanvas] = useState<HTMLCanvasElement | null>(null);
  const [holoStream, setHoloStream] = useState<MediaStream | null>(null);
  const [holoCanvas, setHoloCanvas] = useState<HTMLCanvasElement | null>(null);

  const [activeChannelId, setActiveChannelId] = useState<string>('studio-10d-live');
  const [channelCategory, setChannelCategory] = useState<ChannelCategory>('TODOS');
  const [customHlsUrl, setCustomHlsUrl] = useState<string>('');
  const [activeMediaUrl, setActiveMediaUrl] = useState<string>('');
  const [activeMediaTitle, setActiveMediaTitle] = useState<string>('Sin clip');
  const [autoReturnRemainingSec, setAutoReturnRemainingSec] = useState<number | null>(null);
  const autoReturnTimerRef = useRef<number | null>(null);

  // Overlays & Tickers
  const [lowerThird, setLowerThird] = useState<LowerThirdConfig>(stationProfile.defaultLowerThird);
  const [tickers, setTickers] = useState<TickerItem[]>(stationProfile.defaultTickers);

  // Audio Console & Ducking
  const [audioChannels, setAudioChannels] = useState<Record<SourceId | 'master', AudioChannelState>>({
    cam1: { id: 'cam1', label: 'CAM 1', volume: 0.85, muted: false, solo: false, level: 52 },
    cam2: { id: 'cam2', label: 'CAM 2', volume: 0.85, muted: false, solo: false, level: 40 },
    external: { id: 'external', label: 'ESTUDIO / HLS', volume: 0.8, muted: false, solo: false, level: 68 },
    media: { id: 'media', label: 'PAUTA MEDIA', volume: 0.9, muted: false, solo: false, level: 60 },
    master: { id: 'master', label: 'MASTER', volume: 0.85, muted: false, solo: false, level: 74 },
  });
  const [ducking, setDucking] = useState<AudioDuckingConfig>({
    enabled: true,
    threshold: 0.14,
    attenuation: 0.45,
    isDuckingActive: false,
  });

  // Schedule & Vault
  const [schedule, setSchedule] = useState<ScheduleItem[]>(loadSavedSchedule);
  const [playoutMode, setPlayoutMode] = useState<PlayoutMode>('manual');
  const [vaultVersion, setVaultVersion] = useState(0);
  const [guardStatus, setGuardStatus] = useState<BroadcastGuardCheck | null>(() =>
    evaluateBroadcastCutGuard('external', true, true, ['PGM_MAIN']),
  );
  const [obsCopied, setObsCopied] = useState(false);

  // Persist schedule to localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(SCHEDULE_STORAGE_KEY, JSON.stringify(schedule));
    } catch {
      // Ignore storage quota errors
    }
  }, [schedule]);

  // White-Label switch sync
  const handleWhiteLabelChange = (key: WhiteLabelKey) => {
    setWhiteLabelKey(key);
    const prof = WHITE_LABEL_TV_CONFIGS[key];
    setLowerThird(prof.defaultLowerThird);
    setTickers(prof.defaultTickers);
  };

  // Resolve Signal 3 active source (Studio 10D, Holo 9x, or HLS Channel)
  const activeChannel: Channel =
    activeChannelId === 'custom-hls' && customHlsUrl.trim()
      ? {
          id: 'custom-hls',
          name: 'Señal HLS Personalizada',
          streamUrl: customHlsUrl.trim(),
          category: 'GLOBAL',
          badge: 'HLS',
        }
      : PRESET_CHANNELS.find((c) => c.id === activeChannelId) ?? PRESET_CHANNELS[0];

  const externalStream =
    activeChannel.id === 'holo-helix-9'
      ? holoStream
      : activeChannel.id === 'studio-10d-live'
        ? studio10dStream
        : null;

  const externalCanvas =
    activeChannel.id === 'holo-helix-9'
      ? holoCanvas
      : activeChannel.id === 'studio-10d-live'
        ? studio10dCanvas
        : null;

  const sources: Record<SourceId, VideoSource> = {
    cam1: {
      id: 'cam1',
      name: 'Cámara 1 (Estudio PC)',
      type: 'webcam',
      stream: cam1Stream,
      isReady: Boolean(cam1Stream),
      label: 'CAM 1 · LOCAL',
      badge: 'WEBCAM',
    },
    cam2: {
      id: 'cam2',
      name: 'Cámara 2 (Reportero Móvil)',
      type: 'remote_mobile',
      stream: cam2Stream,
      isReady: Boolean(cam2Stream),
      label: 'CAM 2 · MÓVIL P2P',
      badge: 'WEBRTC',
    },
    external: {
      id: 'external',
      name: activeChannel.name,
      type: 'hls_stream',
      url: activeChannel.streamUrl || activeChannel.url,
      stream: externalStream,
      isReady: Boolean(
        externalStream || externalCanvas || activeChannel.streamUrl || activeChannel.url,
      ),
      label: `SEÑAL 3 · ${activeChannel.badge ?? 'LIVE'}`,
      badge: activeChannel.badge ?? '10D',
    },
    media: {
      id: 'media',
      name: activeMediaTitle,
      type: 'media_clip',
      url: activeMediaUrl,
      isReady: Boolean(activeMediaUrl),
      label: `SEÑAL 4 · ${activeMediaTitle.slice(0, 14)}`,
      badge: 'MEDIA',
    },
  };

  // Toggle local webcam CAM 1
  const handleToggleCam1 = async () => {
    if (cam1Active && cam1Stream) {
      cam1Stream.getTracks().forEach((t) => t.stop());
      setCam1Stream(null);
      setCam1Active(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: true,
      });
      setCam1Stream(stream);
      setCam1Active(true);
    } catch {
      setCam1Active(false);
    }
  };

  // Verified PGM Cut with Q-Omega GUARD_CUT
  const commitCutToPgm = useCallback(
    (target: SourceId) => {
      const src = sources[target];
      const activeBuses = Object.values(audioChannels)
        .filter((c) => !c.muted)
        .map((c) => c.id.toUpperCase());
      const check = evaluateBroadcastCutGuard(target, src.isReady, true, activeBuses);
      setGuardStatus(check);
      if (check.allowed) {
        setPgmSource(target);
        setTBarValue(0);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cam1Stream, cam2Stream, externalStream, externalCanvas, activeMediaUrl, activeChannel.streamUrl, audioChannels],
  );

  const handleCutPvwToPgm = () => {
    const prevPgm = pgmSource;
    commitCutToPgm(pvwSource);
    setPvwSource(prevPgm);
  };

  const handleAutoTransition = () => {
    playAcousticBroadcastChime();
    let progress = 0;
    const stepMs = 30;
    const totalMs = transitionMode === 'cut' ? 60 : 540;
    const timer = window.setInterval(() => {
      progress += stepMs / totalMs;
      if (progress >= 1) {
        clearInterval(timer);
        const prevPgm = pgmSource;
        commitCutToPgm(pvwSource);
        setPvwSource(prevPgm);
        setTBarValue(0);
      } else {
        setTBarValue(progress);
      }
    }, stepMs);
  };

  const handlePlayMediaClip = (clip: MediaClip, autoReturnToStudio: boolean) => {
    if (autoReturnTimerRef.current) {
      clearInterval(autoReturnTimerRef.current);
      autoReturnTimerRef.current = null;
    }
    setActiveMediaUrl(clip.url);
    setActiveMediaTitle(clip.title);
    commitCutToPgm('media');
    setLowerThird((prev) => ({
      ...prev,
      enabled: true,
      title: clip.title,
      subtitle: clip.sponsor ? `Pauta Comercial · ${clip.sponsor}` : 'Segmento Bóveda Local',
      location: 'SEÑAL 4 · PAUTA EN VIVO',
    }));

    if (autoReturnToStudio) {
      let remaining = Math.min(30, Math.max(15, clip.durationSeconds || 20));
      setAutoReturnRemainingSec(remaining);
      autoReturnTimerRef.current = window.setInterval(() => {
        remaining -= 1;
        if (remaining <= 0) {
          if (autoReturnTimerRef.current) clearInterval(autoReturnTimerRef.current);
          autoReturnTimerRef.current = null;
          setAutoReturnRemainingSec(null);
          commitCutToPgm('external');
        } else {
          setAutoReturnRemainingSec(remaining);
        }
      }, 1000);
    } else {
      setAutoReturnRemainingSec(null);
    }
  };

  const handleTriggerScheduleItem = (item: ScheduleItem) => {
    setLowerThird((prev) => ({
      ...prev,
      enabled: true,
      title: item.title,
      subtitle: item.description,
      location: `${item.type}${item.sponsor ? ` · ${item.sponsor}` : ''}`,
    }));
    if (item.mediaUrl) {
      handlePlayMediaClip(
        {
          id: item.id,
          title: item.title,
          duration: item.videoDuration || '00:20',
          durationSeconds: item.videoDurationSeconds || 20,
          url: item.mediaUrl,
          category: 'COMERCIAL',
          sponsor: item.sponsor,
        },
        true,
      );
    } else {
      commitCutToPgm('external');
    }
  };

  // Autopilot 24/7 minute check
  const lastTriggeredMinuteRef = useRef<string>('');
  useEffect(() => {
    if (playoutMode !== 'autopilot') return;
    const timer = window.setInterval(() => {
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      if (lastTriggeredMinuteRef.current === hhmm) return;
      const match = schedule.find((s) => s.dayOffset === 0 && s.time === hhmm);
      if (match) {
        lastTriggeredMinuteRef.current = hhmm;
        handleTriggerScheduleItem(match);
      }
    }, 5000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playoutMode, schedule]);

  // Cleanup auto-return interval & webcam on unmount
  useEffect(() => {
    return () => {
      if (autoReturnTimerRef.current) clearInterval(autoReturnTimerRef.current);
      cam1Stream?.getTracks().forEach((t) => t.stop());
    };
  }, [cam1Stream]);

  // Clean OBS / Broadcast View (?mode=obs or ?mode=broadcast)
  if (isCleanBroadcastMode) {
    return (
      <BroadcastOverlays
        sources={sources}
        pgmSource={pgmSource}
        pvwSource={pvwSource}
        layoutMode={layoutMode}
        tBarProgress={tBarValue}
        stationName={stationProfile.stationName}
        accentHex={stationProfile.accentHex}
        lowerThird={lowerThird}
        tickers={tickers}
        audioChannels={audioChannels}
        externalCanvas={externalCanvas}
        activeHlsChannel={activeChannel}
        isCleanBroadcastMode
      />
    );
  }

  const handleCopyObsUrl = () => {
    const url = `${window.location.origin}/?mode=obs`;
    void navigator.clipboard.writeText(url);
    setObsCopied(true);
    window.setTimeout(() => setObsCopied(false), 2000);
  };

  const navItems: { id: TvWorkspaceTab; label: string; icon: typeof Tv }[] = [
    { id: 'studio10d', label: 'Estudio 10D', icon: Tv },
    { id: 'mcr', label: 'Cabina MCR', icon: Radio },
    { id: 'holo9', label: 'Holograma 9x', icon: Sparkles },
    { id: 'schedule', label: 'Parrilla 24h', icon: Calendar },
    { id: 'helix', label: 'Herramientas HELIX', icon: Layers },
  ];

  return (
    <div className="min-h-screen bg-[#05080f] text-slate-100 flex flex-col">
      {/* Strict 3-Zone Header: Brand | 5 Tabs | 1 Primary CTA */}
      <header className="h-14 border-b border-slate-800/90 bg-[#070b14] px-4 lg:px-6 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <GaldrTvLogo className="w-7 h-7 shrink-0" />
          <div className="min-w-0">
            <div className="font-nordic font-bold text-sm tracking-wide text-white truncate">
              {stationProfile.stationName}
            </div>
            <div className="text-[11px] font-mono text-slate-400 truncate hidden sm:block">
              {stationProfile.shortName} · PGM: {pgmSource.toUpperCase()}
            </div>
          </div>
        </div>

        <nav className="flex items-center gap-1 overflow-x-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-slate-800 text-white border border-slate-700'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" style={active ? { color: stationProfile.accentHex } : undefined} />
                {item.label}
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={handleCopyObsUrl}
          className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          {obsCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          {obsCopied ? 'OBS Copiado' : 'Salida OBS'}
        </button>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto p-4 lg:p-6 flex flex-col gap-5">
        {activeTab === 'studio10d' && (
          <ProceduralCinemaStudioPanel
            accentHex={stationProfile.accentHex}
            onStreamReady={(stream, canvas) => {
              setStudio10dStream(stream);
              setStudio10dCanvas(canvas);
            }}
            onUpdateLowerThird={(patch) => setLowerThird((prev) => ({ ...prev, ...patch }))}
            onRouteToProgram={() => {
              setActiveChannelId('studio-10d-live');
              commitCutToPgm('external');
              setActiveTab('mcr');
            }}
            onSavedToVault={() => setVaultVersion((v) => v + 1)}
          />
        )}

        {activeTab === 'holo9' && (
          <EstudioHolograficoHelix
            onStreamReady={(stream, canvas) => {
              setHoloStream(stream);
              setHoloCanvas(canvas);
            }}
            onSavedToVault={() => setVaultVersion((v) => v + 1)}
            onRouteToProgram={() => {
              setActiveChannelId('holo-helix-9');
              commitCutToPgm('external');
              setActiveTab('mcr');
            }}
          />
        )}

        {activeTab === 'mcr' && (
          <div className="flex flex-col gap-4">
            {/* DOS PANTALLAS PRINCIPALES MCR: MONITOR PVW + MONITOR PGM */}
            <BroadcastOverlays
              sources={sources}
              pgmSource={pgmSource}
              pvwSource={pvwSource}
              onSelectPvw={(id) => setPvwSource(id)}
              onCutPvwToPgm={handleCutPvwToPgm}
              layoutMode={layoutMode}
              tBarProgress={tBarValue}
              stationName={stationProfile.stationName}
              accentHex={stationProfile.accentHex}
              lowerThird={lowerThird}
              tickers={tickers}
              audioChannels={audioChannels}
              externalCanvas={externalCanvas}
              activeHlsChannel={activeChannel}
              autoReturnRemainingSec={autoReturnRemainingSec}
            />

            {/* CAM 1 + SEÑAL 3 CURADA + REPORTERO MÓVIL P2P */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              <div className="lg:col-span-6 bg-slate-900/70 border border-slate-800 rounded-xl p-4 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                    <Globe className="w-4 h-4 text-amber-400" />
                    Entradas de Estudio y Matriz Curada (Señal 3)
                  </h3>
                  <button
                    type="button"
                    onClick={handleToggleCam1}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap ${
                      cam1Active
                        ? 'bg-rose-600 hover:bg-rose-500 text-white'
                        : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    }`}
                  >
                    {cam1Active ? <VideoOff className="w-3.5 h-3.5" /> : <Camera className="w-3.5 h-3.5" />}
                    {cam1Active ? 'Desactivar CAM 1' : 'Activar CAM 1 (PC)'}
                  </button>
                </div>

                {/* Category filter tabs */}
                <div className="flex flex-wrap gap-1.5">
                  {CHANNEL_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setChannelCategory(cat.id)}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                        channelCategory === cat.id
                          ? 'bg-amber-500 text-slate-950 font-semibold'
                          : 'bg-slate-950 border border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      {cat.id}
                    </button>
                  ))}
                </div>

                <div className="flex flex-col gap-1.5 text-xs">
                  <span className="text-slate-400">Señal activa en Señal 3 (External):</span>
                  <select
                    value={activeChannelId}
                    onChange={(e) => setActiveChannelId(e.target.value)}
                    className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-slate-100"
                  >
                    {PRESET_CHANNELS.filter(
                      (c) => channelCategory === 'TODOS' || c.category === channelCategory,
                    ).map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        {ch.name}
                      </option>
                    ))}
                    <option value="custom-hls">Stream HLS (.m3u8) personalizado</option>
                  </select>
                </div>

                {activeChannelId === 'custom-hls' && (
                  <input
                    type="url"
                    value={customHlsUrl}
                    onChange={(e) => setCustomHlsUrl(e.target.value)}
                    placeholder="https://.../stream.m3u8"
                    className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100 font-mono"
                  />
                )}
              </div>

              <div className="lg:col-span-6">
                <MobileReporterPanel
                  onRemoteStreamChange={(s, meta) => {
                    setCam2Stream(s);
                    if (s && meta?.reporterName) {
                      setLowerThird((prev) => ({
                        ...prev,
                        enabled: true,
                        title: `${meta.reporterName} · CAM 2 EN VIVO`,
                        subtitle: 'Enlace WebRTC P2P directo a Cabina MCR',
                        location: meta.reporterLocation || 'En Vivo',
                      }));
                    }
                  }}
                />
              </div>
            </div>

            <AgentDirectorConsole
              stationName={stationProfile.stationName}
              pgmSource={pgmSource}
              pvwSource={pvwSource}
              lowerThirdTitle={lowerThird.title}
              onSwitchPgm={(src) => commitCutToPgm(src)}
              onTriggerSpot={(durationSeconds) => {
                const defaultUrl =
                  activeMediaUrl ||
                  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4';
                handlePlayMediaClip(
                  {
                    id: `spot-omega-${Date.now()}`,
                    title: `PAUTA COMERCIAL ${stationProfile.shortName} (${durationSeconds}s)`,
                    duration: `00:${String(durationSeconds).padStart(2, '0')}`,
                    durationSeconds,
                    url: defaultUrl,
                    category: 'COMERCIAL',
                    sponsor: 'GALDR TV Nordic Pauta en Vivo',
                  },
                  true,
                );
              }}
              onUpdateLowerThird={(patch) => setLowerThird((prev) => ({ ...prev, ...patch }))}
              onNextScheduleItem={() => {
                if (schedule.length > 0) {
                  handleTriggerScheduleItem(schedule[0]);
                }
              }}
              onImportScheduleGrid={(items) => {
                setSchedule((prev) => [...items, ...prev]);
                setActiveTab('schedule');
              }}
            />

            <TBarSwitcher
              tBarValue={tBarValue}
              onTBarChange={setTBarValue}
              transitionMode={transitionMode}
              onTransitionModeChange={setTransitionMode}
              layoutMode={layoutMode}
              onLayoutModeChange={setLayoutMode}
              onCut={handleCutPvwToPgm}
              onAutoTransition={handleAutoTransition}
              guardStatus={guardStatus}
              whiteLabelKey={whiteLabelKey}
              onWhiteLabelChange={handleWhiteLabelChange}
            />

            <Multiviewer
              sources={sources}
              pgmSource={pgmSource}
              pvwSource={pvwSource}
              onSelectPvw={(id) => setPvwSource(id)}
              onCutDirect={(id) => commitCutToPgm(id)}
              externalCanvas={externalCanvas}
            />

            <AudioConsole
              channels={audioChannels}
              onUpdateChannel={(id, patch) => {
                setAudioChannels((prev) => ({
                  ...prev,
                  [id]: { ...prev[id], ...patch },
                }));
              }}
              ducking={ducking}
              onUpdateDucking={(patch) => {
                setDucking((prev) => {
                  const next = { ...prev, ...patch };
                  if (patch.enabled === false) galdrAudio.setDuckingActive(false);
                  return next;
                });
              }}
            />

            <CharacterGenerator
              lowerThird={lowerThird}
              onChangeLowerThird={(patch) => setLowerThird((prev) => ({ ...prev, ...patch }))}
              tickers={tickers}
              onChangeTickers={setTickers}
              onRefreshNews={async () => {
                const updated = await fetchBroadcastHeadlines(stationProfile.defaultTickers);
                setTickers(updated);
              }}
            />

            <LiveRealityShoppingBar
              products={stationProfile.shoppingCatalog}
              accentHex={stationProfile.accentHex}
              onPushProductToLowerThird={(patch) =>
                setLowerThird((prev) => ({ ...prev, ...patch }))
              }
            />

            <MediaPoolManager
              vaultVersion={vaultVersion}
              onPlayMediaClip={handlePlayMediaClip}
            />
          </div>
        )}

        {activeTab === 'schedule' && (
          <div className="flex flex-col gap-5">
            <UnifiedBroadcastScheduleManager
              schedule={schedule}
              onChangeSchedule={setSchedule}
              playoutMode={playoutMode}
              onChangePlayoutMode={setPlayoutMode}
              onTriggerItemOnAir={(item) => {
                handleTriggerScheduleItem(item);
                setActiveTab('mcr');
              }}
            />
            <MediaPoolManager
              vaultVersion={vaultVersion}
              onPlayMediaClip={(clip, autoReturn) => {
                handlePlayMediaClip(clip, autoReturn);
                setActiveTab('mcr');
              }}
            />
          </div>
        )}

        {activeTab === 'helix' && (
          <HelixToolsStudioDrawer
            onInjectScriptToBroadcast={(script) => {
              const verify = verifyHelixProgram(compileHelixScript(script));
              setLowerThird((prev) => ({
                ...prev,
                enabled: true,
                title: `HELIX VM · ${verify.status}`,
                subtitle: `${script.split('\n').length} líneas compiladas y verificadas en cabina`,
                location: 'NÚCLEO Q-OMEGA SMT',
              }));
              setActiveChannelId('studio-10d-live');
              commitCutToPgm('external');
              setActiveTab('mcr');
            }}
          />
        )}
      </main>
    </div>
  );
};

export default App;
