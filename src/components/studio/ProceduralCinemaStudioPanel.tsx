import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Code2,
  Download,
  Film,
  Music,
  Play,
  Radio,
  ShieldCheck,
  Sparkles,
  Square,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  CameraPresetMode,
  CanonicalCameraPreset,
  EstudioCinematograficoEngine,
  normalizeCameraPreset,
  StudioTelemetrySnapshot,
} from '../../engine/EstudioCinematograficoEngine';
import { BiopixelSdfShape } from '../../engine/MorphogenesisTransition';
import { galdrAudio, InstrumentName, PRESETS_INSTRUMENTOS } from '../../utils/galdrAudio';
import { acousticModem } from '../../utils/AcousticCodeModem';
import {
  galdrAgentConnector,
  GaldrJsonDocument,
  generateGaldrProduction,
  getLocalPresetPackage,
} from '../../services/GaldrAgentConnector';
import { ProductionFormat } from '../../types/galdrProduction';
import { RUNAS_33 } from '../../data/runas33';
import { saveClipToVault } from '../../utils/localVaultDb';
import { LowerThirdConfig } from '../../types';

interface ProceduralCinemaStudioPanelProps {
  accentHex: string;
  onStreamReady: (stream: MediaStream | null, canvas: HTMLCanvasElement | null) => void;
  onUpdateLowerThird: (patch: Partial<LowerThirdConfig>) => void;
  onRouteToProgram: () => void;
  onSavedToVault: () => void;
}

const CAMERA_LABELS: { id: CanonicalCameraPreset; label: string }[] = [
  { id: 'CLOSEUP', label: 'Primer Plano' },
  { id: 'MEDIUM', label: 'Plano Medio' },
  { id: 'WIDE', label: 'Plano General' },
  { id: 'ORBIT_10D', label: 'Órbita 10D' },
  { id: 'LOW_ANGLE', label: 'Contrapicado' },
];

const SDF_SHAPES: { id: BiopixelSdfShape; label: string }[] = [
  { id: 'runa_gar', label: 'Runa Gar (ᛥ)' },
  { id: 'runa_os', label: 'Runa Os (ᚩ)' },
  { id: 'drakkar', label: 'Drakkar' },
  { id: 'yggdrasil', label: 'Yggdrasil' },
  { id: 'torus_p33', label: 'Toro P₃₃' },
];

export const ProceduralCinemaStudioPanel: React.FC<ProceduralCinemaStudioPanelProps> = ({
  accentHex,
  onStreamReady,
  onUpdateLowerThird,
  onRouteToProgram,
  onSavedToVault,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<EstudioCinematograficoEngine | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const [telemetry, setTelemetry] = useState<StudioTelemetrySnapshot | null>(null);
  const [cameraPreset, setCameraPreset] = useState<CanonicalCameraPreset>('CLOSEUP');
  const [sdfShape, setSdfShape] = useState<BiopixelSdfShape>('runa_gar');
  const [instrument, setInstrument] = useState<InstrumentName>('RockTagelharpa');
  const [audioMuted, setAudioMuted] = useState(false);
  const [musicSeqActive, setMusicSeqActive] = useState(false);

  const [prompt, setPrompt] = useState(
    'Crónica épica de Yggdrasil y los 33 primos de Gödel bajo aurora boreal Cauchy',
  );
  const [format, setFormat] = useState<ProductionFormat>('cuento');
  const [activePackage, setActivePackage] = useState<GaldrJsonDocument>(() =>
    getLocalPresetPackage('cuento'),
  );
  const [sceneIdx, setSceneIdx] = useState(0);
  const [autoPlayLoop, setAutoPlayLoop] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fskStatus, setFskStatus] = useState<string>('Inactivo');
  const [isRecording, setIsRecording] = useState(false);
  const [showHelixKernel, setShowHelixKernel] = useState(false);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const engine = new EstudioCinematograficoEngine({
      container: el,
      particleCount: 18000,
      initialFresnelHex: accentHex,
      onDuckingChange: (active) => {
        galdrAudio.setDuckingActive(active);
      },
      onTelemetry: (snap) => {
        setTelemetry(snap);
      },
    });
    engineRef.current = engine;

    const stream = engine.captureBroadcastStream(30);
    onStreamReady(stream, engine.getCanvas());

    return () => {
      onStreamReady(null, null);
      engine.dispose();
      engineRef.current = null;
    };
    // Mount WebGL canvas once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const syncLowerThirdForScene = (pkg: GaldrJsonDocument, index: number) => {
    const scene = pkg.scenes[index];
    if (!scene) return;
    const cue = pkg.escaleta[index];
    onUpdateLowerThird({
      enabled: true,
      title: cue?.lowerThirdHeadline || `${pkg.title} · ${scene.title}`,
      subtitle: scene.spanishLine,
      location: `${scene.speaker} · ${scene.lawApplied}`,
    });
  };

  const applySceneToEngine = (pkg: GaldrJsonDocument, index: number, playAudio = true) => {
    const idx = index % pkg.scenes.length;
    const scene = pkg.scenes[idx];
    if (!scene || !engineRef.current) return;

    const canonicalCam = normalizeCameraPreset(scene.camera);
    setSceneIdx(idx);
    setCameraPreset(canonicalCam);
    setSdfShape(scene.sdfShape);
    setInstrument(scene.instrument);

    if (playAudio) {
      engineRef.current.ensureAudioEngine();
      engineRef.current.playProductionPackage(
        pkg,
        {
          onSceneChange: (sc, nextIdx) => {
            setSceneIdx(nextIdx);
            setCameraPreset(normalizeCameraPreset(sc.camera));
            setSdfShape(sc.sdfShape);
            setInstrument(sc.instrument);
            syncLowerThirdForScene(pkg, nextIdx);
          },
          onComplete: () => {
            if (autoPlayLoop) {
              applySceneToEngine(pkg, 0, true);
            }
          },
        },
        idx,
        { silentVisualOnly: false },
      );

      // Re-attach combined canvas+audio stream once WebAudio is unlocked
      onStreamReady(engineRef.current.captureBroadcastStream(30), engineRef.current.getCanvas());
    } else {
      engineRef.current.applySceneVisuals(scene, idx);
      syncLowerThirdForScene(pkg, idx);
    }

    const ctx = galdrAudio.ensureContext();
    const tx = acousticModem.transmitControlNibble(
      ctx,
      galdrAudio.getMasterGainNode(),
      (idx % 8) + 1,
    );
    setFskStatus(`${tx.frequencyHz} Hz · ${tx.nibbleBinary}`);
  };

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (!autoPlayLoop) {
      engine.stopProductionPackage();
      return;
    }

    const runLoop = (startIdx: number) => {
      engine.playProductionPackage(
        activePackage,
        {
          onSceneChange: (sc, idx) => {
            setSceneIdx(idx);
            setCameraPreset(normalizeCameraPreset(sc.camera));
            setSdfShape(sc.sdfShape);
            setInstrument(sc.instrument);
            syncLowerThirdForScene(activePackage, idx);
          },
          onComplete: () => {
            runLoop(0);
          },
        },
        startIdx,
        { silentVisualOnly: false },
      );
      onStreamReady(engine.captureBroadcastStream(30), engine.getCanvas());
    };

    runLoop(sceneIdx);
    return () => {
      engine.stopProductionPackage();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPlayLoop, activePackage]);

  const handleSelectCamera = (preset: CameraPresetMode) => {
    const canonical = normalizeCameraPreset(preset);
    setCameraPreset(canonical);
    engineRef.current?.setCameraMode(canonical);
    const ctx = galdrAudio.ensureContext();
    const nibble = canonical === 'CLOSEUP' ? 1 : canonical === 'MEDIUM' ? 2 : canonical === 'WIDE' ? 3 : 4;
    const tx = acousticModem.transmitControlNibble(ctx, galdrAudio.getMasterGainNode(), nibble);
    setFskStatus(`${tx.frequencyHz} Hz · ${tx.nibbleBinary}`);
  };

  const handleSelectShape = (shape: BiopixelSdfShape) => {
    setSdfShape(shape);
    engineRef.current?.setSdfShape(shape);
    engineRef.current?.setMorphProgress(0.88);
  };

  const handleToggleMusic = () => {
    galdrAudio.ensureContext();
    if (musicSeqActive) {
      galdrAudio.stopProceduralSequence();
      setMusicSeqActive(false);
    } else {
      const scene = activePackage.scenes[sceneIdx] ?? activePackage.scenes[0];
      galdrAudio.startProceduralSequence(scene?.runeSequence ?? ['ᚠ', 'ᚢ', 'ᚦ', 'ᚩ'], instrument, 96);
      setMusicSeqActive(true);
    }
  };

  const handleTriggerRunaP33 = (glyph: string) => {
    const runa = RUNAS_33.find((r) => r.glyph === glyph) ?? RUNAS_33[0];
    galdrAudio.playRuneInstrument(runa.glyph, instrument, 0.55);
    if (engineRef.current) {
      engineRef.current.injectRunicChord(
        {
          id: `rune_${runa.primo}`,
          label: `${runa.glyph} ${runa.nombre} · p=${runa.primo}`,
          freqsHz: [runa.frecuenciaHz, runa.frecuenciaHz * 1.5, runa.frecuenciaHz * 2],
          dissolveHex: runa.dissolveHex,
          coreHex: runa.coreHex,
          viscosity: runa.viscosity,
          morphTarget: 0.72,
          sdfShape: runa.sdfShape,
          fskCommand: runa.fskCommand,
        },
        1.45,
      );
      setSdfShape(runa.sdfShape);
    }
  };

  const handleProduceWithAi = async () => {
    setIsGenerating(true);
    setErrorMsg(null);
    try {
      const pkg = await generateGaldrProduction(prompt, format);
      setActivePackage(pkg);
      setSceneIdx(0);
      applySceneToEngine(pkg, 0, true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error produciendo episodio.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleLoadLocalPreset = (nextFormat: ProductionFormat) => {
    setFormat(nextFormat);
    const pkg = getLocalPresetPackage(nextFormat);
    setActivePackage(pkg);
    setSceneIdx(0);
    setErrorMsg(null);
    applySceneToEngine(pkg, 0, false);
  };

  const handleExportGaldrJson = () => {
    const json = galdrAgentConnector.serialize(activePackage);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activePackage.id || 'galdr_episode'}.galdr.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportGaldrJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = galdrAgentConnector.parse(String(reader.result));
        setActivePackage(parsed);
        setSceneIdx(0);
        setErrorMsg(null);
        applySceneToEngine(parsed, 0, false);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'No se pudo parsear el archivo .galdr.json.');
      }
    };
    reader.readAsText(file);
  };

  const handleToggleRecording = () => {
    if (isRecording) {
      recorderRef.current?.stop();
      setIsRecording(false);
      return;
    }
    const stream = engineRef.current?.captureBroadcastStream(30);
    if (!stream) return;

    const audioStream = galdrAudio.getMasterDestinationStream();
    if (audioStream) {
      audioStream.getAudioTracks().forEach((t) => stream.addTrack(t));
    }

    chunksRef.current = [];
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm';
    const rec = new MediaRecorder(stream, { mimeType });
    rec.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunksRef.current.push(ev.data);
    };
    rec.onstop = async () => {
      const blob = new Blob(chunksRef.current, { type: mimeType });
      await saveClipToVault({
        id: `studio10d-${Date.now()}`,
        title: `10D · ${activePackage.title}`,
        category: 'PROGRAMA',
        duration: '00:15',
        durationSeconds: 15,
        sponsor: 'GALDR Estudio 10D',
        mimeType,
        sizeBytes: blob.size,
        createdAt: new Date().toISOString(),
        blob,
      });
      onSavedToVault();
    };
    rec.start(500);
    recorderRef.current = rec;
    setIsRecording(true);
  };

  const currentScene = activePackage.scenes[sceneIdx] ?? activePackage.scenes[0];
  const currentCue = activePackage.escaleta[sceneIdx] ?? activePackage.escaleta[0];
  const helixRuntime = engineRef.current?.getCurrentHelixProgram();

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
      {/* Left 8 Cols: 3D/10D Live Broadcast Viewport */}
      <div className="xl:col-span-8 flex flex-col gap-3">
        <div className="relative rounded-xl overflow-hidden border border-slate-800 bg-[#05080f] aspect-video">
          <div ref={viewportRef} className="w-full h-full" />

          {/* Clean Broadcast Telemetry Header */}
          <div className="pointer-events-none absolute top-3 left-3 right-3 flex items-center justify-between gap-2 text-xs font-mono text-slate-200">
            <div className="bg-slate-950/85 border border-slate-800 px-3 py-1.5 rounded-md flex items-center gap-2.5 flex-wrap">
              <span className="font-semibold text-amber-400">ESTUDIO 10D</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{telemetry?.fps ?? 60} FPS</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {(telemetry?.particleCount ?? 18000).toLocaleString()} Biopíxeles
              </span>
              <span aria-hidden="true">·</span>
              <span>
                FSK {telemetry?.modemPacketCount ? `#${telemetry.modemPacketCount}` : fskStatus}
              </span>
            </div>
            <div className="bg-slate-950/85 border border-slate-800 px-3 py-1.5 rounded-md flex items-center gap-2.5 shrink-0">
              <span className="text-emerald-400">
                HELIX {telemetry?.helixSmtStatus ?? 'VERIFICADO'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {telemetry && telemetry.duckingPercent > 0
                  ? `AUTO-DUCK ${telemetry.duckingPercent}%`
                  : 'AUDIO NOMINAL'}
              </span>
            </div>
          </div>

          {/* Trilingual Subtitle Preview Overlay */}
          {currentScene && (
            <div className="pointer-events-none absolute bottom-3 left-3 right-3 bg-slate-950/85 border border-slate-800/90 rounded-lg px-4 py-2.5">
              <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                <span>
                  {currentCue ? `${currentCue.cueCode} (${currentCue.timecode}) · ` : ''}
                  Escena {currentScene.sceneNumber}/{activePackage.scenes.length} · {currentScene.speaker} · {currentScene.instrument}
                </span>
                <span className="font-mono">{currentScene.lawApplied}</span>
              </div>
              <p className="text-sm font-semibold text-slate-100">{currentScene.spanishLine}</p>
              <p className="text-xs text-amber-300/90 mt-0.5 font-nordic">
                {currentScene.runeGlyph} Ænglisc: {currentScene.oldEnglishLine}
              </p>
            </div>
          )}
        </div>

        {/* Studio Camera, SDF Biopixels & Audio Toolbar */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-3">
            <div className="text-xs font-medium text-slate-400 mb-2 flex items-center gap-1.5">
              <Camera className="w-3.5 h-3.5" />
              Cámaras 10D
            </div>
            <div className="flex flex-wrap gap-1.5">
              {CAMERA_LABELS.map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => handleSelectCamera(cam.id)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    cameraPreset === cam.id
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {cam.label}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-3">
            <div className="text-xs font-medium text-slate-400 mb-2">
              Morfogénesis SDF (18k Biopíxeles)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {SDF_SHAPES.map((shape) => (
                <button
                  key={shape.id}
                  type="button"
                  onClick={() => handleSelectShape(shape.id)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    sdfShape === shape.id
                      ? 'bg-cyan-500 text-slate-950'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {shape.label}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-3 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
                <Music className="w-3.5 h-3.5" />
                Audio P₃₃ ({activePackage.baseHz.toFixed(2)} Hz)
              </span>
              <button
                type="button"
                onClick={() => {
                  const next = !audioMuted;
                  setAudioMuted(next);
                  galdrAudio.setMuted(next);
                  engineRef.current?.setMuted(next);
                }}
                className="p-1.5 rounded-md bg-slate-800 text-slate-300 hover:text-white"
                title={audioMuted ? 'Activar audio' : 'Silenciar'}
              >
                {audioMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={instrument}
                onChange={(e) => setInstrument(e.target.value as InstrumentName)}
                className="flex-1 bg-slate-950 border border-slate-800 rounded-md px-2 py-1.5 text-xs text-slate-200"
              >
                {Object.entries(PRESETS_INSTRUMENTOS).map(([key, val]) => (
                  <option key={key} value={key}>
                    {val.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleToggleMusic}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 ${
                  musicSeqActive ? 'bg-rose-600 text-white' : 'bg-emerald-600 text-white'
                }`}
              >
                {musicSeqActive ? 'Detener' : 'Tocar P₃₃'}
              </button>
            </div>
          </div>
        </div>

        {/* Visual Prompt + HELIX Formal Physics & Shader Readout */}
        {currentScene && (
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-3.5 flex flex-col gap-3 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-8">
                <div className="text-slate-400 font-medium mb-1 flex items-center justify-between">
                  <span>
                    Prompt Cinematográfico 10D · Gödel #{activePackage.godelSignature.slice(0, 14)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowHelixKernel((v) => !v)}
                    className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 font-mono text-[11px] flex items-center gap-1"
                  >
                    <Code2 className="w-3 h-3" />
                    {showHelixKernel ? 'Ocultar Kernel HELIX' : 'Código HELIX en Vivo'}
                  </button>
                </div>
                <p className="text-slate-200 leading-relaxed">{currentScene.imagePrompt}</p>
              </div>
              <div className="md:col-span-4 bg-slate-950/70 border border-slate-800 rounded-lg p-2.5 font-mono text-[11px] text-slate-300 flex flex-col justify-center gap-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">Cauchy Abbe:</span>
                  <span>{telemetry?.cauchyAbbe ?? 24.48}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Némesis / Turb:</span>
                  <span>
                    {telemetry?.nemesisTension ?? 0.28} / {(telemetry?.turbulence ?? 1.1).toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Weber-Fechner:</span>
                  <span className="text-emerald-400">{telemetry?.weberDecision ?? 'RENDER_FRAME'}</span>
                </div>
              </div>
            </div>

            {showHelixKernel && helixRuntime && (
              <div className="bg-slate-950 border border-slate-800 rounded-lg p-3 font-mono text-[11px] text-cyan-200">
                <div className="flex items-center justify-between text-slate-400 mb-1.5">
                  <span className="flex items-center gap-1.5 text-emerald-400">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    SMT {helixRuntime.smtStatus} ({helixRuntime.nativeSmt})
                  </span>
                  <span>PCC SHA-256: {helixRuntime.pccHash.slice(0, 18)}...</span>
                </div>
                <pre className="whitespace-pre-wrap leading-relaxed text-slate-200">
                  {helixRuntime.script}
                </pre>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right 4 Cols: AI Director, Escaleta & Broadcast Routing */}
      <div className="xl:col-span-4 flex flex-col gap-3">
        <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              Director IA Generativo (.galdr.json)
            </h2>
            <span className="text-xs font-mono text-slate-400">
              {activePackage.schemaVersion} · {activePackage.source}
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(['cuento', 'documental', 'video_musical', 'duelo_us_uk', 'old_english'] as ProductionFormat[]).map(
              (fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => handleLoadLocalPreset(fmt)}
                  className={`px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    format === fmt
                      ? 'bg-slate-100 text-slate-950 font-semibold'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {fmt}
                </button>
              ),
            )}
          </div>

          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={3}
            placeholder="Describe el episodio, saga, documental o videoclip..."
            className="w-full rounded-lg bg-slate-950 border border-slate-800 p-2.5 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
          />

          {errorMsg && (
            <div className="text-xs text-rose-300 bg-rose-950/50 border border-rose-800/70 rounded-md px-3 py-2">
              {errorMsg}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isGenerating}
              onClick={handleProduceWithAi}
              className="flex-1 px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              {isGenerating ? 'Compilando guion...' : 'Producir con IA'}
            </button>
            <button
              type="button"
              onClick={() => setAutoPlayLoop((v) => !v)}
              className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                autoPlayLoop
                  ? 'bg-rose-600 text-white'
                  : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              {autoPlayLoop ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {autoPlayLoop ? 'Pausar 24/7' : 'Bucle 24/7'}
            </button>
          </div>

          <div className="flex items-center gap-2 pt-1 border-t border-slate-800">
            <button
              type="button"
              onClick={handleExportGaldrJson}
              className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Exportar .galdr.json
            </button>
            <label className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
              <Upload className="w-3.5 h-3.5" />
              Importar
              <input type="file" accept=".json,.galdr.json" onChange={handleImportGaldrJson} className="hidden" />
            </label>
          </div>
        </div>

        {/* Escaleta / Scenes */}
        <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-4 flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-300">Escaleta del Episodio</span>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              {activePackage.scenes.length} escenas · {activePackage.modelUsed}
            </span>
          </div>
          <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
            {activePackage.scenes.map((sc, i) => {
              const cue = activePackage.escaleta[i];
              return (
                <button
                  key={sc.sceneNumber}
                  type="button"
                  onClick={() => applySceneToEngine(activePackage, i, true)}
                  className={`w-full text-left px-3 py-2 rounded-lg border transition-colors ${
                    i === sceneIdx
                      ? 'bg-slate-800 border-amber-500/70 text-slate-100'
                      : 'bg-slate-950/60 border-slate-800/80 text-slate-300 hover:bg-slate-800/60'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold truncate">
                      {sc.runeGlyph} {cue ? `${cue.cueCode} · ` : ''}{sc.title}
                    </span>
                    <span className="font-mono text-slate-400 shrink-0 ml-2">
                      {cue?.timecode || `${sc.durationSec ?? 12}s`} · {sc.instrument}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 truncate mt-0.5">{sc.spanishLine}</p>
                </button>
              );
            })}
          </div>

          {/* Direct Rune Quick Triggers */}
          <div className="pt-2 border-t border-slate-800">
            <div className="text-xs text-slate-400 mb-1.5">Disparo rápido Acusto-Óptico P₃₃:</div>
            <div className="flex flex-wrap gap-1">
              {RUNAS_33.slice(0, 11).map((r) => (
                <button
                  key={r.index}
                  type="button"
                  onClick={() => handleTriggerRunaP33(r.glyph)}
                  className="w-7 h-7 rounded bg-slate-950 border border-slate-800 hover:border-amber-400 text-sm text-amber-200 flex items-center justify-center"
                  title={`${r.nombre} (${r.primo} · ${r.frecuenciaHz.toFixed(1)} Hz)`}
                >
                  {r.glyph}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onRouteToProgram}
              className="flex-1 px-3 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Radio className="w-3.5 h-3.5" />
              Enviar al Aire (PGM)
            </button>
            <button
              type="button"
              onClick={handleToggleRecording}
              className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                isRecording ? 'bg-rose-600 text-white' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              <Film className="w-3.5 h-3.5" />
              {isRecording ? 'Detener REC' : 'Grabar a Bóveda'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
