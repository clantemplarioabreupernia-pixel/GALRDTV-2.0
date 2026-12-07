import React, { useState } from 'react';
import { Bot, CalendarPlus, Cpu, Send, ShieldCheck } from 'lucide-react';
import { LowerThirdConfig, ScheduleItem, SourceId } from '../types';
import {
  CRITICAL_LATENCY_THRESHOLD_US,
  globalFormalLogicGuard,
  globalSovereignNode,
  HARDWARE_PUF_ROOT,
  PUFVerificationResult,
} from '../services/qOmegaCore';

interface AgentAction {
  type: 'SWITCH_PGM' | 'TRIGGER_SPOT' | 'SET_LOWER_THIRD' | 'NEXT_SCHEDULE_ITEM';
  source?: SourceId;
  durationSeconds?: number;
  title?: string;
  subtitle?: string;
}

interface AgentDirectorConsoleProps {
  stationName: string;
  pgmSource: SourceId;
  pvwSource: SourceId;
  lowerThirdTitle: string;
  onSwitchPgm: (source: SourceId) => void;
  onTriggerSpot: (durationSeconds: number) => void;
  onUpdateLowerThird: (patch: Partial<LowerThirdConfig>) => void;
  onNextScheduleItem: () => void;
  onImportScheduleGrid: (items: ScheduleItem[]) => void;
}

interface L2ServerTelemetry {
  statusL2: string;
  latenciaMicrosegundos: number;
  latenciaMaximaPermitida: number;
  estadoMemoria: string;
  response: string;
}

export const AgentDirectorConsole: React.FC<AgentDirectorConsoleProps> = ({
  stationName,
  pgmSource,
  pvwSource,
  lowerThirdTitle,
  onSwitchPgm,
  onTriggerSpot,
  onUpdateLowerThird,
  onNextScheduleItem,
  onImportScheduleGrid,
}) => {
  const [activeAgent, setActiveAgent] = useState<'omega1' | 'architect' | 'l2'>('omega1');

  // OMEGA-1 state
  const [omegaInput, setOmegaInput] = useState('');
  const [omegaReply, setOmegaReply] = useState<string>(
    '[OMEGA-1 // GALDR TV]: Lista para dirigir la cabina MCR. Pídeme conmutar cámaras, lanzar spots o actualizar zócalos.',
  );
  const [omegaMode, setOmegaMode] = useState<string>('STANDBY');
  const [omegaLoading, setOmegaLoading] = useState(false);

  // El Arquitecto state
  const [archStartTime, setArchStartTime] = useState('06:00');
  const [archCommercials, setArchCommercials] = useState(true);
  const [archPrompt, setArchPrompt] = useState('');
  const [archReply, setArchReply] = useState<string>('');
  const [archGrid, setArchGrid] = useState<ScheduleItem[]>([]);
  const [archLoading, setArchLoading] = useState(false);

  // Protocolo L2 + PUF state
  const [pufInput, setPufInput] = useState(HARDWARE_PUF_ROOT);
  const [localPuf, setLocalPuf] = useState<PUFVerificationResult>(() =>
    globalSovereignNode.verifyHardwarePUF(HARDWARE_PUF_ROOT),
  );
  const [serverL2, setServerL2] = useState<L2ServerTelemetry | null>(null);
  const [l2Loading, setL2Loading] = useState(false);

  const sendToOmega1 = async (customText?: string) => {
    const msg = (customText ?? omegaInput).trim();
    if (!msg) return;
    setOmegaLoading(true);
    try {
      const res = await fetch('/api/agent/omega-1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: msg,
          context: { stationName, pgmSource, pvwSource, lowerThirdTitle },
        }),
      });
      const data = (await res.json()) as {
        response?: string;
        mode?: string;
        action?: AgentAction | null;
      };
      setOmegaReply(data.response || 'Comando ejecutado.');
      setOmegaMode(data.mode || 'OK');
      if (!customText) setOmegaInput('');

      if (data.action) {
        if (data.action.type === 'SWITCH_PGM' && data.action.source) {
          onSwitchPgm(data.action.source);
        } else if (data.action.type === 'TRIGGER_SPOT') {
          onTriggerSpot(data.action.durationSeconds || 30);
        } else if (data.action.type === 'SET_LOWER_THIRD') {
          onUpdateLowerThird({
            enabled: true,
            title: data.action.title || lowerThirdTitle,
            subtitle: data.action.subtitle || 'Dirección OMEGA-1 en Vivo',
          });
        } else if (data.action.type === 'NEXT_SCHEDULE_ITEM') {
          onNextScheduleItem();
        }
      }
    } catch {
      setOmegaReply('Error conectando con OMEGA-1.');
    } finally {
      setOmegaLoading(false);
    }
  };

  const runArchitect = async () => {
    setArchLoading(true);
    try {
      const res = await fetch('/api/agent/architect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: archPrompt.trim() || undefined,
          startTime: archStartTime,
          insertCommercials: archCommercials,
        }),
      });
      const data = (await res.json()) as {
        response?: string;
        generatedGrid?: ScheduleItem[];
      };
      setArchReply(data.response || 'Secuencia calculada.');
      if (Array.isArray(data.generatedGrid)) {
        setArchGrid(data.generatedGrid);
      }
    } catch {
      setArchReply('No se pudo calcular la parrilla con El Arquitecto.');
    } finally {
      setArchLoading(false);
    }
  };

  const runL2Diagnostic = async () => {
    setL2Loading(true);
    const localRes = globalSovereignNode.verifyHardwarePUF(pufInput.trim());
    setLocalPuf(localRes);
    try {
      const res = await fetch('/api/agent/l2', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pufHardwareRoot: pufInput.trim() }),
      });
      const data = (await res.json()) as L2ServerTelemetry;
      setServerL2(data);
    } catch {
      setServerL2(null);
    } finally {
      setL2Loading(false);
    }
  };

  return (
    <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bot className="w-4 h-4 text-amber-400" />
          <h3 className="text-sm font-semibold text-slate-100">
            Consola de Agentes · OMEGA-1 / Arquitecto / Protocolo L2
          </h3>
        </div>
        <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-lg p-1 text-xs">
          <button
            type="button"
            onClick={() => setActiveAgent('omega1')}
            className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap ${
              activeAgent === 'omega1' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            OMEGA-1
          </button>
          <button
            type="button"
            onClick={() => setActiveAgent('architect')}
            className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap ${
              activeAgent === 'architect' ? 'bg-cyan-500 text-slate-950' : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            El Arquitecto
          </button>
          <button
            type="button"
            onClick={() => setActiveAgent('l2')}
            className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap ${
              activeAgent === 'l2' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Protocolo L2
          </button>
        </div>
      </div>

      {activeAgent === 'omega1' && (
        <div className="flex flex-col gap-2.5 text-xs">
          <div className="bg-slate-950/80 border border-slate-800 rounded-lg p-3 flex items-start justify-between gap-3">
            <p className="text-slate-200 leading-relaxed">{omegaReply}</p>
            <span className="font-mono text-[11px] text-amber-400 shrink-0">{omegaMode}</span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { label: 'Cambiar a CAM 1', cmd: 'Cambia señal a cámara 1 estudio' },
              { label: 'Cambiar a CAM 2 Móvil', cmd: 'Conmuta a cámara 2 reportero móvil' },
              { label: 'Ir a Señal 3 (10D)', cmd: 'Sintoniza señal 3 estudio galdr 10d' },
              { label: 'Lanzar Spot 30s', cmd: 'Dispara bloque publicitario comercial de 30 segundos' },
              { label: 'Siguiente en Parrilla', cmd: 'Avanza al siguiente bloque de la parrilla' },
            ].map((q) => (
              <button
                key={q.label}
                type="button"
                disabled={omegaLoading}
                onClick={() => void sendToOmega1(q.cmd)}
                className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 whitespace-nowrap"
              >
                {q.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={omegaInput}
              onChange={(e) => setOmegaInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void sendToOmega1();
              }}
              placeholder="Orden directa a OMEGA-1 (ej: Pon el zócalo de Skald Records en vivo)..."
              className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
            />
            <button
              type="button"
              disabled={omegaLoading}
              onClick={() => void sendToOmega1()}
              className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold flex items-center gap-1.5 whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              {omegaLoading ? 'Procesando...' : 'Enviar'}
            </button>
          </div>
        </div>
      )}

      {activeAgent === 'architect' && (
        <div className="flex flex-col gap-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5 text-slate-300">
              Inicio:
              <input
                type="time"
                value={archStartTime}
                onChange={(e) => setArchStartTime(e.target.value)}
                className="bg-slate-950 border border-slate-800 rounded-md px-2 py-1 text-slate-100 font-mono"
              />
            </label>
            <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={archCommercials}
                onChange={(e) => setArchCommercials(e.target.checked)}
              />
              Intercalar pauta comercial (30s)
            </label>
            <input
              type="text"
              value={archPrompt}
              onChange={(e) => setArchPrompt(e.target.value)}
              placeholder="Opcional: instrucción Gemini o vacío para secuenciador determinista"
              className="flex-1 min-w-[200px] bg-slate-950 border border-slate-800 rounded-md px-2.5 py-1.5 text-slate-100"
            />
            <button
              type="button"
              disabled={archLoading}
              onClick={() => void runArchitect()}
              className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold whitespace-nowrap"
            >
              {archLoading ? 'Calculando...' : 'Secuenciar Parrilla'}
            </button>
          </div>

          {archReply && (
            <div className="bg-slate-950/80 border border-slate-800 rounded-lg p-2.5 text-slate-200 whitespace-pre-wrap">
              {archReply}
            </div>
          )}

          {archGrid.length > 0 && (
            <div className="flex items-center justify-between bg-slate-950 border border-slate-800 rounded-lg px-3 py-2">
              <span className="font-mono text-cyan-300">
                {archGrid.length} bloques listos ({archGrid[0]?.time} → {archGrid[archGrid.length - 1]?.time})
              </span>
              <button
                type="button"
                onClick={() => onImportScheduleGrid(archGrid)}
                className="px-3 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-1.5"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                Integrar en Parrilla 24h
              </button>
            </div>
          )}
        </div>
      )}

      {activeAgent === 'l2' && (
        <div className="flex flex-col gap-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-slate-400 flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-emerald-400" />
              PUF Hardware Root:
            </label>
            <input
              type="text"
              value={pufInput}
              onChange={(e) => setPufInput(e.target.value)}
              className="bg-slate-950 border border-slate-800 rounded-md px-2.5 py-1 font-mono text-slate-100"
            />
            <button
              type="button"
              disabled={l2Loading}
              onClick={() => void runL2Diagnostic()}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-1.5"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Verificar Sello L2 + PUF
            </button>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 font-mono text-[11px]">
            <div className="bg-slate-950 border border-slate-800 rounded-lg p-2">
              <div className="text-slate-500">Estado PUF</div>
              <div className={localPuf.verified ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'}>
                {localPuf.verified ? 'CONDUCCIÓN (ACTIVO)' : 'ZEROIZATED'}
              </div>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-lg p-2">
              <div className="text-slate-500">Latencia Ring-0</div>
              <div className="text-slate-100">
                {serverL2?.latenciaMicrosegundos ?? localPuf.measuredLatencyUs} µs &lt; {CRITICAL_LATENCY_THRESHOLD_US} µs
              </div>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-lg p-2">
              <div className="text-slate-500">FSM Cut Guard</div>
              <div className="text-cyan-300">
                {pgmSource}→pgm: {globalFormalLogicGuard.validateTransition(pgmSource, 'pgm') ? 'VALID' : 'LOCK'}
              </div>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-lg p-2">
              <div className="text-slate-500">Purges Zeroization</div>
              <div className="text-slate-100">{globalSovereignNode.getPurgeCount()}</div>
            </div>
          </div>

          {serverL2 && (
            <div className="bg-slate-950/80 border border-slate-800 rounded-lg px-3 py-2 font-mono text-slate-200">
              {serverL2.response} · {serverL2.estadoMemoria}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
