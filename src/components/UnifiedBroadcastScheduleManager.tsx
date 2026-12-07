import React, { useState } from 'react';
import { Calendar, Clock, Play, Plus, Trash2 } from 'lucide-react';
import { PlayoutMode, ScheduleItem } from '../types';
import { crearEscaletaInicialGaldrTV } from '../config/stationOwnerConfig';

export const SCHEDULE_STORAGE_KEY = 'galdr_tv_schedule_v1';

interface UnifiedBroadcastScheduleManagerProps {
  schedule: ScheduleItem[];
  onChangeSchedule: (next: ScheduleItem[]) => void;
  playoutMode: PlayoutMode;
  onChangePlayoutMode: (mode: PlayoutMode) => void;
  onTriggerItemOnAir: (item: ScheduleItem) => void;
}

export const DEFAULT_24H_SCHEDULE: ScheduleItem[] = crearEscaletaInicialGaldrTV();

export const UnifiedBroadcastScheduleManager: React.FC<UnifiedBroadcastScheduleManagerProps> = ({
  schedule,
  onChangeSchedule,
  playoutMode,
  onChangePlayoutMode,
  onTriggerItemOnAir,
}) => {
  const [selectedDay, setSelectedDay] = useState(0);
  const [time, setTime] = useState('22:00');
  const [title, setTitle] = useState('');
  const [type, setType] = useState<ScheduleItem['type']>('ESPECIAL');
  const [sponsor, setSponsor] = useState('GALDR TV');

  const dayNames = Array.from({ length: 15 }, (_, d) => {
    const dt = new Date(Date.now() + d * 86400000);
    return {
      offset: d,
      label: d === 0 ? 'Hoy' : d === 1 ? 'Mañana' : dt.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' }),
    };
  });

  const dayItems = schedule
    .filter((s) => s.dayOffset === selectedDay)
    .sort((a, b) => a.time.localeCompare(b.time));

  const handleAdd = () => {
    if (!title.trim()) return;
    const item: ScheduleItem = {
      id: `sch-${Date.now()}`,
      dayOffset: selectedDay,
      dateStr: dayNames[selectedDay]?.label ?? 'Hoy',
      time,
      title: title.trim(),
      type,
      description: 'Bloque programado en parrilla continua 24h / 15 días.',
      sponsor: sponsor.trim() || undefined,
    };
    onChangeSchedule([...schedule, item]);
    setTitle('');
  };

  return (
    <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-5 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-100 flex items-center gap-2">
            <Calendar className="w-4 h-4 text-amber-400" />
            Parrilla de Programación 24h / 15 Días
          </h3>
          <p className="text-xs text-slate-400">
            Persistencia automática en galdr_tv_schedule_v1 y conmutación Autopilot
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onChangePlayoutMode(playoutMode === 'autopilot' ? 'manual' : 'autopilot')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap ${
              playoutMode === 'autopilot'
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
            }`}
          >
            {playoutMode === 'autopilot' ? 'Autopilot 24/7 Activo' : 'Modo Manual (Activar Autopilot)'}
          </button>
        </div>
      </div>

      {/* 15-day selector */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {dayNames.map((d) => (
          <button
            key={d.offset}
            type="button"
            onClick={() => setSelectedDay(d.offset)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 ${
              selectedDay === d.offset
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'bg-slate-950 border border-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            {d.label}
          </button>
        ))}
      </div>

      {/* Add Program Block Form */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 bg-slate-950/70 border border-slate-800 rounded-xl p-3 text-xs">
        <input
          type="time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          className="sm:col-span-2 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-slate-100 font-mono"
        />
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Título del programa o pauta..."
          className="sm:col-span-4 bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-slate-100"
        />
        <select
          value={type}
          onChange={(e) => setType(e.target.value as ScheduleItem['type'])}
          className="sm:col-span-2 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-slate-200"
        >
          <option value="NOTICIAS">NOTICIAS</option>
          <option value="MUSICAL">MUSICAL</option>
          <option value="DOCUMENTAL">DOCUMENTAL</option>
          <option value="CULTURA">CULTURA</option>
          <option value="PUBLICIDAD">PUBLICIDAD</option>
          <option value="ESPECIAL">ESPECIAL</option>
        </select>
        <input
          type="text"
          value={sponsor}
          onChange={(e) => setSponsor(e.target.value)}
          placeholder="Patrocinador"
          className="sm:col-span-2 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-slate-200"
        />
        <button
          type="button"
          onClick={handleAdd}
          className="sm:col-span-2 px-3 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold flex items-center justify-center gap-1"
        >
          <Plus className="w-3.5 h-3.5" />
          Programar
        </button>
      </div>

      {/* Schedule Rows */}
      <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
        {dayItems.length === 0 ? (
          <div className="text-xs text-slate-400 py-6 text-center border border-dashed border-slate-800 rounded-xl">
            No hay bloques programados para este día. Agrega uno arriba para activar la emisión continua.
          </div>
        ) : (
          dayItems.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-xs"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="font-mono text-amber-400 font-semibold flex items-center gap-1 shrink-0 tabular-nums">
                  <Clock className="w-3.5 h-3.5" />
                  {item.time}
                </span>
                <div className="min-w-0">
                  <div className="font-semibold text-slate-100 truncate">{item.title}</div>
                  <div className="text-slate-400 truncate">
                    {item.type} {item.sponsor ? `· ${item.sponsor}` : ''}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onTriggerItemOnAir(item)}
                  className="px-3 py-1.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white font-semibold flex items-center gap-1"
                >
                  <Play className="w-3 h-3" />
                  Al Aire
                </button>
                <button
                  type="button"
                  onClick={() => onChangeSchedule(schedule.filter((s) => s.id !== item.id))}
                  className="p-1.5 rounded-md bg-slate-900 text-slate-400 hover:text-rose-400"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
