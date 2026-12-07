import React, { useEffect, useRef, useState } from 'react';
import { Film, Play, Radio, Sparkles, Square } from 'lucide-react';
import { computeCauchySpectralTriple } from '../../utils/helixPhysics';
import {
  createProceduralRig24,
  stepProceduralRig24,
  RIG_BONE_COUNT,
  getRig24BonePos,
} from '../../utils/helixCauchyProcedural';
import { galdrAudio } from '../../utils/galdrAudio';
import { saveClipToVault } from '../../utils/localVaultDb';

export interface HoloAgentSpec {
  id: string;
  name: string;
  role: string;
  rune: string;
  prime: number;
  freqHz: number;
  accentHex: string;
  pitchHz: number;
  sampleLine: string;
}

export const HELIX_9_AGENTS: HoloAgentSpec[] = [
  { id: 'frettamadur', name: 'Fréttamaður', role: 'Presentador Central de Noticias', rune: 'ᚩ', prime: 7, freqHz: 457.84, accentHex: '#00f0ff', pitchHz: 136, sampleLine: 'Transmitiendo boletín en tiempo real desde la red interferométrica HELIX.' },
  { id: 'skald', name: 'Skáld', role: 'Poeta de Eddas & Sagas', rune: 'ᚱ', prime: 11, freqHz: 359.74, accentHex: '#f59e0b', pitchHz: 128, sampleLine: 'Cantan las cuerdas del Tagelharpa los treinta y tres primos eternos.' },
  { id: 'volva', name: 'Völva', role: 'Oráculo de Física Óptica', rune: 'ᛇ', prime: 41, freqHz: 419.77, accentHex: '#a855f7', pitchHz: 184, sampleLine: 'En tres longitudes de Fraunhofer se refracta la memoria del mundo.' },
  { id: 'hirdfifl', name: 'Hirðfífl', role: 'Sátira & Duelo Transatlántico', rune: 'ᚻ', prime: 23, freqHz: 376.09, accentHex: '#ec4899', pitchHz: 156, sampleLine: 'Ni los algoritmos escapan a la ironía de la corte nórdica.' },
  { id: 'dvergr', name: 'Dvergr', role: 'Forjador de Compiladores SMT', rune: 'ᚷ', prime: 17, freqHz: 370.64, accentHex: '#10b981', pitchHz: 112, sampleLine: 'Cada bloque de memoria queda sellado bajo invariante de Cauchy.' },
  { id: 'galdramadur', name: 'Galdramaður', role: 'Maestro de Canto Galdr', rune: 'ᚳ', prime: 13, freqHz: 425.14, accentHex: '#38bdf8', pitchHz: 142, sampleLine: 'La onda portadora modula el holograma con precisión armónica.' },
  { id: 'runameistari', name: 'Rúnameistari', role: 'Guardián del Sustrato P₃₃', rune: 'ᛥ', prime: 137, freqHz: 280.02, accentHex: '#fbbf24', pitchHz: 118, sampleLine: 'Desde el primo dos hasta el ciento treinta y siete, ningún símbolo se pierde.' },
  { id: 'valkyrja', name: 'Valkyrja', role: 'Directora de Enlaces WebRTC', rune: 'ᛏ', prime: 59, freqHz: 482.37, accentHex: '#ef4444', pitchHz: 174, sampleLine: 'Guarda de corte verificada: señal remota lista para emisión limpia.' },
  { id: 'smidr', name: 'Smiðr', role: 'Arquitecto de Rig-24 & Splatting', rune: 'ᛟ', prime: 89, freqHz: 363.82, accentHex: '#22d3ee', pitchHz: 124, sampleLine: 'Veinticuatro articulaciones biomecánicas sin asignación de memoria.' },
];

interface EstudioHolograficoHelixProps {
  onStreamReady: (stream: MediaStream | null, canvas: HTMLCanvasElement | null) => void;
  onSavedToVault: () => void;
  onRouteToProgram: () => void;
}

export const EstudioHolograficoHelix: React.FC<EstudioHolograficoHelixProps> = ({
  onStreamReady,
  onSavedToVault,
  onRouteToProgram,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rigRef = useRef(createProceduralRig24(1.2, 0.45));
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const [selectedAgent, setSelectedAgent] = useState<HoloAgentSpec>(HELIX_9_AGENTS[0]);
  const [dispersionAmount, setDispersionAmount] = useState(4.5);
  const [waveDensity, setWaveDensity] = useState(28);
  const [speechText, setSpeechText] = useState(HELIX_9_AGENTS[0].sampleLine);
  const [speaking, setSpeaking] = useState(false);
  const [isRecording, setIsRecording] = useState(false);

  const speechEnergyRef = useRef(0);
  const agentRef = useRef(selectedAgent);
  const dispersionRef = useRef(dispersionAmount);
  const densityRef = useRef(waveDensity);

  useEffect(() => {
    agentRef.current = selectedAgent;
    setSpeechText(selectedAgent.sampleLine);
  }, [selectedAgent]);

  useEffect(() => {
    dispersionRef.current = dispersionAmount;
  }, [dispersionAmount]);

  useEffect(() => {
    densityRef.current = waveDensity;
  }, [waveDensity]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const canvasCap = canvas as HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream };
    if (typeof canvasCap.captureStream === 'function') {
      onStreamReady(canvasCap.captureStream(30), canvas);
    }

    let rafId = 0;
    let lastTs = performance.now();
    const cauchy = computeCauchySpectralTriple();

    const drawHoloPass = (
      w: number,
      h: number,
      t: number,
      colorStr: string,
      shiftPx: number,
      waveScale: number,
    ) => {
      const cx = w * 0.5 + shiftPx;
      const cy = h * 0.5;
      const lines = densityRef.current;

      ctx.strokeStyle = colorStr;
      ctx.lineWidth = 1.35;

      // Interferometric wave projection
      for (let i = 0; i < lines; i++) {
        const yBase = ((i + 0.5) / lines) * h;
        ctx.beginPath();
        for (let x = 0; x <= w; x += 24) {
          const dx = (x - cx) / w;
          const dy = (yBase - cy) / h;
          const dist = Math.hypot(dx, dy);
          const wave =
            Math.sin(dist * 26 * waveScale - t * 3.2 + i * 0.35) *
            (10 + speechEnergyRef.current * 24) *
            Math.exp(-dist * 1.4);
          if (x === 0) ctx.moveTo(x, yBase + wave);
          else ctx.lineTo(x, yBase + wave);
        }
        ctx.stroke();
      }

      // Rig-24 holographic wireframe silhouette
      const rig = rigRef.current;
      const scale = h * 0.42;
      const baseY = h * 0.88;
      ctx.fillStyle = colorStr;
      for (let b = 0; b < RIG_BONE_COUNT; b++) {
        const [bx, by] = getRig24BonePos(rig, b);
        const px = cx + bx * scale;
        const py = baseY - by * scale;
        const r = b === 5 ? 24 : b === 6 ? 10 : 5.5;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const renderFrame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const t = now / 1000;

      const rig = rigRef.current;
      rig.vocalEnergy = speechEnergyRef.current;
      stepProceduralRig24(rig, dt);

      const w = canvas.width;
      const h = canvas.height;
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#04070e';
      ctx.fillRect(0, 0, w, h);

      // Cauchy RGB Chromatic Aberration Additive Passes
      const disp = dispersionRef.current;
      ctx.globalCompositeOperation = 'lighter';
      drawHoloPass(w, h, t, 'rgba(255, 68, 92, 0.55)', -disp * (cauchy.nRed - 1.4), 1.0);
      drawHoloPass(w, h, t, 'rgba(56, 232, 180, 0.55)', 0, 1.03);
      drawHoloPass(w, h, t, 'rgba(56, 160, 255, 0.60)', disp * (cauchy.nBlue - 1.4), 1.06);

      // Center Runic Emblem
      ctx.globalCompositeOperation = 'source-over';
      const ag = agentRef.current;
      ctx.font = '700 42px "Cinzel", serif';
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.textAlign = 'center';
      ctx.fillText(ag.rune, w * 0.5, 62);

      ctx.font = '600 13px "JetBrains Mono", monospace';
      ctx.fillStyle = 'rgba(226,232,240,0.85)';
      ctx.fillText(`${ag.name.toUpperCase()} · PRIMO ${ag.prime} · ${ag.freqHz} Hz`, w * 0.5, h - 22);

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => {
      cancelAnimationFrame(rafId);
      onStreamReady(null, null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSpeak = () => {
    if (speaking) return;
    setSpeaking(true);
    galdrAudio.playRuneInstrument(selectedAgent.rune, 'Kulning', 0.45);
    const stop = galdrAudio.speakLineWithSynth(speechText, selectedAgent.pitchHz, (energy) => {
      speechEnergyRef.current = energy;
      if (energy === 0) setSpeaking(false);
    });
    window.setTimeout(() => {
      stop();
      setSpeaking(false);
    }, Math.max(3000, speechText.length * 75));
  };

  const handleToggleRecord = () => {
    if (isRecording) {
      recorderRef.current?.stop();
      setIsRecording(false);
      return;
    }
    const canvas = canvasRef.current as (HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream }) | null;
    if (!canvas || typeof canvas.captureStream !== 'function') return;
    const stream = canvas.captureStream(30);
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
        id: `holo-${selectedAgent.id}-${Date.now()}`,
        title: `Holograma · ${selectedAgent.name}`,
        category: 'PROGRAMA',
        duration: '00:12',
        durationSeconds: 12,
        sponsor: 'Estudio Holográfico HELIX',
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

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
      <div className="xl:col-span-8 flex flex-col gap-3">
        <div className="relative rounded-xl overflow-hidden border border-slate-800 bg-[#04070e] aspect-video">
          <canvas ref={canvasRef} width={960} height={540} className="w-full h-full block" />
          <div className="pointer-events-none absolute top-3 left-3 bg-slate-950/85 border border-slate-800 px-3 py-1.5 rounded-md text-xs font-mono text-cyan-300">
            PROYECTOR INTERFEROMÉTRICO CAUCHY RGB · RIG-24 ZERO-GC
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-900/70 border border-slate-800 rounded-xl p-4">
          <label className="flex flex-col gap-1.5 text-xs text-slate-300">
            <span className="flex justify-between">
              <span>Dispersión Cromática Cauchy RGB</span>
              <span className="font-mono tabular-nums">{dispersionAmount.toFixed(1)} px</span>
            </span>
            <input
              type="range"
              min={0}
              max={16}
              step={0.5}
              value={dispersionAmount}
              onChange={(e) => setDispersionAmount(Number(e.target.value))}
              className="accent-cyan-400"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-xs text-slate-300">
            <span className="flex justify-between">
              <span>Densidad de Líneas de Onda</span>
              <span className="font-mono tabular-nums">{waveDensity}</span>
            </span>
            <input
              type="range"
              min={12}
              max={48}
              step={2}
              value={waveDensity}
              onChange={(e) => setWaveDensity(Number(e.target.value))}
              className="accent-amber-400"
            />
          </label>
        </div>
      </div>

      <div className="xl:col-span-4 flex flex-col gap-3">
        <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-4">
          <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2 mb-3">
            <Sparkles className="w-4 h-4 text-cyan-400" />
            9 Agentes Holográficos HELIX
          </h2>

          <div className="grid grid-cols-3 gap-1.5">
            {HELIX_9_AGENTS.map((ag) => (
              <button
                key={ag.id}
                type="button"
                onClick={() => setSelectedAgent(ag)}
                className={`p-2 rounded-lg border text-left transition-colors ${
                  selectedAgent.id === ag.id
                    ? 'bg-slate-800 border-cyan-400 text-white'
                    : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:bg-slate-800/60'
                }`}
              >
                <div className="text-lg font-nordic leading-none mb-1" style={{ color: ag.accentHex }}>
                  {ag.rune}
                </div>
                <div className="text-xs font-semibold truncate">{ag.name}</div>
                <div className="text-[11px] font-mono text-slate-400 tabular-nums">P={ag.prime}</div>
              </button>
            ))}
          </div>

          <div className="mt-3 pt-3 border-t border-slate-800 text-xs text-slate-300">
            <div className="font-semibold text-white">
              {selectedAgent.name} · {selectedAgent.role}
            </div>
            <div className="font-mono text-slate-400 mt-0.5 tabular-nums">
              Runa {selectedAgent.rune} · Primo {selectedAgent.prime} · {selectedAgent.freqHz} Hz
            </div>
          </div>
        </div>

        <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-4 flex flex-col gap-3">
          <label className="text-xs font-medium text-slate-400">
            Guion del Agente (Lip-Sync Rig-24 + Síntesis Vocal)
          </label>
          <textarea
            value={speechText}
            onChange={(e) => setSpeechText(e.target.value)}
            rows={3}
            className="w-full rounded-lg bg-slate-950 border border-slate-800 p-2.5 text-xs text-slate-100"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleSpeak}
              disabled={speaking}
              className="flex-1 px-3 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              {speaking ? 'Hablando...' : 'Emitir Voz'}
            </button>
            <button
              type="button"
              onClick={handleToggleRecord}
              className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap ${
                isRecording ? 'bg-rose-600 text-white' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              {isRecording ? <Square className="w-3.5 h-3.5" /> : <Film className="w-3.5 h-3.5" />}
              {isRecording ? 'Detener REC' : 'Grabar WebM'}
            </button>
          </div>
          <button
            type="button"
            onClick={onRouteToProgram}
            className="w-full px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5"
          >
            <Radio className="w-3.5 h-3.5" />
            Conmutar Estudio Holográfico al Aire (PGM)
          </button>
        </div>
      </div>
    </div>
  );
};
