import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Binary, CheckCircle2, Code2, Cpu, Layers, ShieldCheck, Sparkles, Volume2 } from 'lucide-react';
import { RUNAS_33, computeRuneSequenceGodel } from '../../data/runas33';
import { galdrAudio, InstrumentName, PRESETS_INSTRUMENTOS } from '../../utils/galdrAudio';
import {
  compileHelixScript,
  verifyHelixProgram,
  runHelixProgram,
  DEFAULT_HELIX_3D_PROGRAM,
} from '../../utils/helixVm';
import { sha256Hex } from '../../utils/helixPcc';
import { verifyHelixScriptWithNativeSmt } from '../../utils/helixNativeSmt';
import {
  compileBroadcastGraphicsWithHelix,
  UniversalTargetId,
} from '../../services/qOmegaCore';
import {
  createHybridCellAtlas,
  HybridWebGL2Renderer,
  populateHybridCellsFromLidar,
  computeLookAtMatrix,
  computePerspectiveViewProj,
  evaluateSdfMorphPhase,
} from '../../utils/helixCauchyProcedural';
import {
  createHelixNeuralModel,
  generateVerifiedFromNeuralModel,
  trainHelixNeuralSteps,
} from '../../utils/helixNeuralEngine';

type HelixToolTab = 'p33' | 'smt' | 'cauchy' | 'compiler' | 'minigpt';

interface HelixToolsStudioDrawerProps {
  onInjectScriptToBroadcast?: (script: string) => void;
}

export const HelixToolsStudioDrawer: React.FC<HelixToolsStudioDrawerProps> = ({
  onInjectScriptToBroadcast,
}) => {
  const [activeTab, setActiveTab] = useState<HelixToolTab>('p33');

  // 1. P33 & Gödel state
  const [selectedGlyphs, setSelectedGlyphs] = useState<string[]>(['ᚠ', 'ᚢ', 'ᚦ', 'ᚩ', 'ᛥ']);
  const [p33Instrument, setP33Instrument] = useState<InstrumentName>('Tagelharpa');
  const godelInfo = useMemo(() => computeRuneSequenceGodel(selectedGlyphs), [selectedGlyphs]);

  // 2. SMT & VM Verifier state
  const [helixScript, setHelixScript] = useState<string>(DEFAULT_HELIX_3D_PROGRAM);
  const compiledInsts = useMemo(() => compileHelixScript(helixScript), [helixScript]);
  const vmVerify = useMemo(() => verifyHelixProgram(compiledInsts), [compiledInsts]);
  const nativeSmt = useMemo(() => verifyHelixScriptWithNativeSmt(helixScript, 'TV_BROADCAST'), [helixScript]);
  const vmRun = useMemo(() => runHelixProgram(compiledInsts), [compiledInsts]);
  const scriptSha256 = useMemo(() => sha256Hex(helixScript), [helixScript]);

  // 3. Cauchy WebGL2 28B Splat Preview
  const splatCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [morphRho, setMorphRho] = useState(0.78);
  const [morphPhase, setMorphPhase] = useState<'condense' | 'transition' | 'dissolve'>('transition');
  const cauchyEval = useMemo(() => evaluateSdfMorphPhase(morphPhase, morphRho), [morphPhase, morphRho]);

  useEffect(() => {
    if (activeTab !== 'cauchy') return;
    const canvas = splatCanvasRef.current;
    if (!canvas) return;
    const renderer = new HybridWebGL2Renderer(canvas);
    const atlas = createHybridCellAtlas(64);
    const pts = Array.from({ length: 48 }, (_, i) => {
      const a = (i / 48) * Math.PI * 2;
      return {
        x: Math.cos(a) * 0.9,
        y: Math.sin(a * 2) * 0.45,
        z: Math.sin(a) * 0.9,
        intensity: 0.4 + (i % 7) * 0.08,
      };
    });
    populateHybridCellsFromLidar(atlas, pts, cauchyEval.cauchyF);
    const view = computeLookAtMatrix([0, 0.7, 2.8], [0, 0, 0]);
    const vp = computePerspectiveViewProj(view, 45, canvas.width / canvas.height);
    renderer.render(atlas, vp, performance.now() / 1000, morphRho);
    return () => renderer.dispose();
  }, [activeTab, morphRho, cauchyEval]);

  // 4. Universal Compiler state
  const compilation = useMemo(
    () => compileBroadcastGraphicsWithHelix(helixScript, 'HELIX_VM'),
    [helixScript],
  );
  const [selectedTarget, setSelectedTarget] = useState<UniversalTargetId>('GO_ZERO_GC');
  const emittedTarget =
    compilation.targets.find((t) => t.id === selectedTarget) ?? compilation.targets[0];

  // 5. Mini-GPT Constrained Broadcast Generator
  const [neuralBundle] = useState(() => createHelixNeuralModel());
  const [neuralSteps, setNeuralSteps] = useState(0);
  const [neuralResult, setNeuralResult] = useState<ReturnType<typeof generateVerifiedFromNeuralModel> | null>(null);

  const handleTrainAndGenerate = () => {
    trainHelixNeuralSteps(neuralBundle.model, neuralBundle.sequences, 6);
    setNeuralSteps(neuralBundle.model.trainedSteps);
    const gen = generateVerifiedFromNeuralModel(
      neuralBundle.model,
      undefined,
      undefined,
      0.85,
      11,
      [],
      42 + neuralBundle.model.trainedSteps,
    );
    setNeuralResult(gen);
  };

  return (
    <div className="bg-slate-900/75 border border-slate-800 rounded-xl p-5 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-3">
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            Herramientas del Lenguaje HELIX integradas en Cabina TV
          </h2>
          <p className="text-xs text-slate-400">
            Sustrato P₃₃ · Verificación SMT / GUARD_CUT · Splatting Cauchy 28 B · Transpilador Multi-Objetivo · Mini-GPT Cero-Alucinaciones
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-950 rounded-lg border border-slate-800">
          {[
            { id: 'p33' as const, label: '33 Runas P₃₃', icon: Sparkles },
            { id: 'smt' as const, label: 'VM & SMT Guard', icon: ShieldCheck },
            { id: 'cauchy' as const, label: 'Cauchy 28B GPU', icon: Layers },
            { id: 'compiler' as const, label: 'Transpilador', icon: Code2 },
            { id: 'minigpt' as const, label: 'Mini-GPT HELIX', icon: Binary },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === tab.id
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {activeTab === 'p33' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-8">
            <div className="grid grid-cols-3 sm:grid-cols-6 md:grid-cols-11 gap-1.5">
              {RUNAS_33.map((r) => (
                <button
                  key={r.index}
                  type="button"
                  onClick={() => {
                    galdrAudio.playRuneInstrument(r.glyph, p33Instrument, 0.45);
                    setSelectedGlyphs((prev) => [...prev.slice(-11), r.glyph]);
                  }}
                  className="p-2 rounded-lg bg-slate-950 border border-slate-800 hover:border-amber-400 text-left transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-lg font-nordic" style={{ color: r.colorHex }}>
                      {r.glyph}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400 tabular-nums">{r.prime}</span>
                  </div>
                  <div className="text-[11px] font-semibold text-slate-200 truncate">{r.futhorcName}</div>
                  <div className="text-[10px] font-mono text-slate-400 tabular-nums">
                    {r.frequencyHz.toFixed(1)} Hz
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-4 bg-slate-950 border border-slate-800 rounded-xl p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300">Secuencia Rúnica Activa</span>
              <button
                type="button"
                onClick={() => setSelectedGlyphs([])}
                className="text-xs text-slate-400 hover:text-white"
              >
                Limpiar
              </button>
            </div>
            <div className="text-2xl font-nordic tracking-widest text-amber-300 min-h-9">
              {selectedGlyphs.join('') || '—'}
            </div>
            <div className="text-xs font-mono text-slate-300 break-all">
              <div>Gödel BigInt: {godelInfo.product}</div>
              <div className="mt-1 text-cyan-300">Firma FNV-1a: {godelInfo.signature}</div>
              <div className="mt-1 text-slate-400">Primos: [{godelInfo.primes.join(', ')}]</div>
            </div>
            <select
              value={p33Instrument}
              onChange={(e) => setP33Instrument(e.target.value as InstrumentName)}
              className="bg-slate-900 border border-slate-800 rounded-md px-2.5 py-2 text-xs text-slate-200"
            >
              {Object.entries(PRESETS_INSTRUMENTOS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                selectedGlyphs.forEach((g, idx) => {
                  window.setTimeout(() => galdrAudio.playRuneInstrument(g, p33Instrument, 0.45), idx * 220);
                });
              }}
              className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Volume2 className="w-3.5 h-3.5" />
              Reproducir Acorde Racional P₃₃
            </button>
          </div>
        </div>
      )}

      {activeTab === 'smt' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 flex flex-col gap-2">
            <textarea
              value={helixScript}
              onChange={(e) => setHelixScript(e.target.value)}
              rows={12}
              className="w-full rounded-xl bg-slate-950 border border-slate-800 p-3 font-mono text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
            />
            {onInjectScriptToBroadcast && (
              <button
                type="button"
                onClick={() => onInjectScriptToBroadcast(helixScript)}
                className="self-start px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs"
              >
                Aplicar Script Verificado a Emisión TV
              </button>
            )}
          </div>
          <div className="lg:col-span-5 bg-slate-950 border border-slate-800 rounded-xl p-4 flex flex-col gap-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <span className="font-semibold text-slate-200">Verificación Formal SMT & PCC</span>
              <span className={`font-mono font-semibold ${vmVerify.status === 'VERIFICADO' ? 'text-emerald-400' : 'text-rose-400'}`}>
                {vmVerify.status} · {nativeSmt.status}
              </span>
            </div>
            <div className="font-mono text-slate-300 space-y-1">
              <div>SHA-256 PCC: {scriptSha256.slice(0, 28)}...</div>
              <div>Nodos 3D: {vmRun.finalState.sceneNodes.length} · Logs: {vmRun.finalState.logs.length}</div>
              <div>det(F) Cauchy: {vmRun.finalState.cauchyDetF.toFixed(4)}</div>
              <div>Merkle Root: {vmRun.finalState.merkleLedger.merkleRootHex.slice(0, 24)}...</div>
            </div>
            <div className="max-h-40 overflow-y-auto space-y-1 border-t border-slate-800 pt-2">
              {vmVerify.findings.length === 0 ? (
                <div className="text-emerald-400 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Cero violaciones de cotas, división por cero o guardas de corte.
                </div>
              ) : (
                vmVerify.findings.map((f, idx) => (
                  <div key={idx} className="text-rose-300 font-mono">
                    L{f.lineNumber} [{f.rule}]: {f.detail}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'cauchy' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 bg-slate-950 border border-slate-800 rounded-xl overflow-hidden">
            <canvas ref={splatCanvasRef} width={640} height={320} className="w-full h-64 block" />
          </div>
          <div className="lg:col-span-5 bg-slate-950 border border-slate-800 rounded-xl p-4 flex flex-col gap-3 text-xs">
            <div className="font-semibold text-slate-200">Celda Híbrida 28 B & Morfología SDF</div>
            <div className="flex gap-1.5">
              {(['condense', 'transition', 'dissolve'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setMorphPhase(p)}
                  className={`px-2.5 py-1.5 rounded-md font-medium ${
                    morphPhase === p ? 'bg-cyan-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
            <label className="flex flex-col gap-1">
              <span>Parámetro Hermite ρ = {morphRho.toFixed(2)}</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={morphRho}
                onChange={(e) => setMorphRho(Number(e.target.value))}
                className="accent-cyan-400"
              />
            </label>
            <div className="font-mono text-slate-300 space-y-1">
              <div>Hermite C^∞: {cauchyEval.hermiteBlend}</div>
              <div>Amplitud Curl: {cauchyEval.curlAmplitude}</div>
              <div>SMT Guard: {cauchyEval.smtValid ? 'VALID det(F)>0.05' : 'CLAMPED'}</div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'compiler' && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-1.5">
            {compilation.targets.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedTarget(t.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
                  emittedTarget?.id === t.id
                    ? 'bg-cyan-500 text-slate-950 font-semibold'
                    : 'bg-slate-950 border border-slate-800 text-slate-300'
                }`}
              >
                {t.label} ({t.bytes} B)
              </button>
            ))}
          </div>
          <pre className="bg-slate-950 border border-slate-800 rounded-xl p-3 font-mono text-xs text-slate-200 max-h-64 overflow-auto">
            {emittedTarget?.code}
          </pre>
        </div>
      )}

      {activeTab === 'minigpt' && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs">
            <div className="font-mono text-slate-300">
              Mini-GPT HELIX ({neuralBundle.model.parameterCount.toLocaleString()} params · Pasos: {neuralSteps})
            </div>
            <button
              type="button"
              onClick={handleTrainAndGenerate}
              className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold flex items-center gap-1.5"
            >
              <Cpu className="w-3.5 h-3.5" />
              Entrenar & Generar Script Cero-Alucinaciones
            </button>
          </div>
          {neuralResult && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                <div className="text-xs font-semibold text-emerald-400 mb-2">
                  Salida Enmascarada por Autómata ({neuralResult.verification.status} · Bloqueadas: {neuralResult.blockedHallucinations})
                </div>
                <pre className="font-mono text-xs text-slate-200 max-h-48 overflow-auto">
                  {neuralResult.script}
                </pre>
              </div>
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                <div className="text-xs font-semibold text-slate-400 mb-2">
                  Salida Estocástica sin Máscara ({neuralResult.stochasticVerification.status})
                </div>
                <pre className="font-mono text-xs text-slate-400 max-h-48 overflow-auto">
                  {neuralResult.stochasticScript}
                </pre>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
