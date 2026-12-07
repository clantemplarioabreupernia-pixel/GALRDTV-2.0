import React, { useState } from 'react';
import {
  Download,
  Mic,
  Radio,
  Sliders,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AudioChannelState, AudioDuckingConfig, SourceId } from '../types';
import { acousticModem } from '../utils/AcousticCodeModem';
import { BandaEQ, galdrAudio, setMasterEQ } from '../utils/galdrAudio';
import {
  descargarAudioVoz,
  detenerGrabacionVoz,
  iniciarGrabacionVoz,
} from '../utils/cabinaVoz';
import {
  getAcousticAudioEnabled,
  playAcousticBroadcastChime,
  playAcousticDanceSwirl,
  playAcousticDissolveBurst,
  setAcousticAudioEnabled,
} from '../utils/cristalAcousticPulse';

interface AudioConsoleProps {
  channels: Record<SourceId | 'master', AudioChannelState>;
  onUpdateChannel: (id: SourceId | 'master', patch: Partial<AudioChannelState>) => void;
  ducking: AudioDuckingConfig;
  onUpdateDucking: (patch: Partial<AudioDuckingConfig>) => void;
}

export const AudioConsole: React.FC<AudioConsoleProps> = ({
  channels,
  onUpdateChannel,
  ducking,
  onUpdateDucking,
}) => {
  const [fskTxLog, setFskTxLog] = useState<string>('Listo (18.0 / 18.6 / 19.2 kHz)');
  const [eq, setEq] = useState<BandaEQ>(() => galdrAudio.getMasterEQ());
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [voiceBlob, setVoiceBlob] = useState<Blob | null>(null);
  const [acousticEnabled, setAcousticEnabled] = useState<boolean>(() => getAcousticAudioEnabled());

  const orderedIds: Array<SourceId | 'master'> = ['cam1', 'cam2', 'external', 'media', 'master'];

  const handleSendFsk = (nibble: number) => {
    const ctx = galdrAudio.ensureContext();
    const tx = acousticModem.transmitControlNibble(ctx, galdrAudio.getMasterGainNode(), nibble);
    setFskTxLog(
      `TX ${tx.frequencyHz} Hz (${tx.nibbleBinary}) · ${tx.command?.type ?? 'CMD'}`,
    );
  };

  const updateEqBand = (band: keyof BandaEQ, value: number) => {
    const next = { ...eq, [band]: value };
    setEq(next);
    setMasterEQ(next);
  };

  const handleToggleVoiceRecord = async () => {
    if (recordingVoice) {
      const blob = await detenerGrabacionVoz();
      setRecordingVoice(false);
      if (blob) setVoiceBlob(blob);
      return;
    }
    const started = await iniciarGrabacionVoz();
    setRecordingVoice(started);
  };

  return (
    <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-4 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
          <Sliders className="w-4 h-4 text-cyan-400" />
          Consola de Audio Broadcast · EQ P₃₃ 4 Bandas & Cabina de Voz
        </h3>
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={ducking.enabled}
              onChange={(e) => onUpdateDucking({ enabled: e.target.checked })}
              className="accent-cyan-400"
            />
            Auto-Ducking 45%
          </label>
          <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={acousticEnabled}
              onChange={(e) => {
                setAcousticEnabled(e.target.checked);
                setAcousticAudioEnabled(e.target.checked);
              }}
              className="accent-amber-400"
            />
            Pulsos Cristal
          </label>
          <span className="font-mono text-slate-400">
            {ducking.isDuckingActive ? 'DUCK ACTIVO' : 'NOMINAL'}
          </span>
        </div>
      </div>

      {/* 5-Channel Mixer Strips */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {orderedIds.map((id) => {
          const ch = channels[id];
          const vuLevel = ch.muted ? 0 : Math.round((ch.level ?? 45) * ch.volume);
          return (
            <div
              key={id}
              className={`rounded-xl border p-3 flex flex-col gap-2.5 ${
                id === 'master'
                  ? 'bg-slate-950 border-amber-500/50'
                  : 'bg-slate-950/70 border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-200 uppercase">
                  {ch.label || id}
                </span>
                <span className="font-mono text-slate-400 tabular-nums">
                  {Math.round(ch.volume * 100)}%
                </span>
              </div>

              <div className="h-2 w-full rounded bg-slate-800 overflow-hidden">
                <div
                  className={`h-full transition-all duration-150 ${
                    vuLevel > 85 ? 'bg-rose-500' : vuLevel > 65 ? 'bg-amber-400' : 'bg-emerald-500'
                  }`}
                  style={{ width: `${Math.min(100, vuLevel)}%` }}
                />
              </div>

              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={ch.volume}
                onChange={(e) => {
                  const vol = Number(e.target.value);
                  onUpdateChannel(id, { volume: vol });
                  if (id === 'external') galdrAudio.setMusicVolume(vol);
                }}
                className="w-full accent-cyan-400"
              />

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const nextMuted = !ch.muted;
                    onUpdateChannel(id, { muted: nextMuted });
                    if (id === 'master') galdrAudio.setMuted(nextMuted);
                  }}
                  className={`flex-1 py-1 rounded text-[11px] font-semibold flex items-center justify-center gap-1 ${
                    ch.muted ? 'bg-rose-600 text-white' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {ch.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                  {ch.muted ? 'MUTE' : 'ON'}
                </button>
                {id !== 'master' && (
                  <button
                    type="button"
                    onClick={() => onUpdateChannel(id, { solo: !ch.solo })}
                    className={`px-2 py-1 rounded text-[11px] font-semibold ${
                      ch.solo ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    SOLO
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* P33 4-Band Master EQ + Cabina de Voz + Acoustic Broadcast Chimes */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-3 border-t border-slate-800 text-xs">
        <div className="lg:col-span-6 bg-slate-950/70 border border-slate-800 rounded-xl p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-200">
              Ecualizador Maestro P₃₃ (261 / 327 / 392 / 519 Hz)
            </span>
            <button
              type="button"
              onClick={() => {
                const flat: BandaEQ = {
                  grave261: 50,
                  medio327: 50,
                  agudo392: 50,
                  muyAgudo519: 50,
                };
                setEq(flat);
                setMasterEQ(flat);
              }}
              className="text-[11px] font-mono text-cyan-400 hover:underline"
            >
              Resetear 0 dB
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { key: 'grave261' as const, label: '261 Hz' },
              { key: 'medio327' as const, label: '327 Hz' },
              { key: 'agudo392' as const, label: '392 Hz' },
              { key: 'muyAgudo519' as const, label: '519 Hz' },
            ].map((band) => (
              <label key={band.key} className="flex flex-col gap-1">
                <div className="flex justify-between font-mono text-[11px] text-slate-400 tabular-nums">
                  <span>{band.label}</span>
                  <span>{(((eq[band.key] - 50) / 50) * 12).toFixed(1)}dB</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={eq[band.key]}
                  onChange={(e) => updateEqBand(band.key, Number(e.target.value))}
                  className="w-full accent-amber-400"
                />
              </label>
            ))}
          </div>
        </div>

        <div className="lg:col-span-6 bg-slate-950/70 border border-slate-800 rounded-xl p-3 flex flex-col justify-between gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-slate-200">
              Cabina de Voz & Cortinillas Cristal P₃₃
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleToggleVoiceRecord}
                className={`px-2.5 py-1 rounded font-semibold flex items-center gap-1 ${
                  recordingVoice
                    ? 'bg-rose-600 text-white'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                }`}
              >
                {recordingVoice ? <Square className="w-3 h-3" /> : <Mic className="w-3 h-3" />}
                {recordingVoice ? 'Detener Voz' : 'Grabar Voz'}
              </button>
              {voiceBlob && (
                <button
                  type="button"
                  onClick={() => descargarAudioVoz(voiceBlob, `galdr-voz-${Date.now()}.webm`)}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-100 flex items-center gap-1"
                >
                  <Download className="w-3 h-3" />
                  WebM
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={playAcousticBroadcastChime}
              className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 flex items-center gap-1"
            >
              <Sparkles className="w-3 h-3" />
              Ident CRISTAL TV
            </button>
            <button
              type="button"
              onClick={playAcousticDanceSwirl}
              className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300"
            >
              Glissando 3D
            </button>
            <button
              type="button"
              onClick={playAcousticDissolveBurst}
              className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-pink-300"
            >
              Destello Supernova
            </button>
          </div>
        </div>
      </div>

      {/* Acoustic FSK Modem Triggers */}
      <div className="pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 font-mono text-slate-300">
          <Radio className="w-3.5 h-3.5 text-amber-400" />
          <span>Módem FSK Ultrasónico: {fskTxLog}</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[
            { code: 1, label: 'FSK Cam Close' },
            { code: 4, label: 'FSK Orbit 10D' },
            { code: 5, label: 'FSK Runa Gar' },
            { code: 10, label: 'FSK Guard Sync' },
          ].map((btn) => (
            <button
              key={btn.code}
              type="button"
              onClick={() => handleSendFsk(btn.code)}
              className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-mono"
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
