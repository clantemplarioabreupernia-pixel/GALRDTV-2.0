import React, { useEffect, useRef, useState } from 'react';
import Peer, { MediaConnection } from 'peerjs';
import QRCode from 'qrcode';
import { Camera, Check, Copy, Link2, MapPin, RefreshCw, Smartphone, User, VideoOff } from 'lucide-react';

interface MobileReporterPanelProps {
  onRemoteStreamChange: (stream: MediaStream | null, meta?: { reporterName?: string; reporterLocation?: string }) => void;
}

interface RoomStatusInfo {
  exists: boolean;
  masterOnline: boolean;
  reporterOnline?: boolean;
  reporterName?: string;
  reporterLocation?: string;
  isTransmitting?: boolean;
}

export const MobileReporterPanel: React.FC<MobileReporterPanelProps> = ({
  onRemoteStreamChange,
}) => {
  const [roomId, setRoomId] = useState<string>('galdr-studio-01');
  const [peerId, setPeerId] = useState<string>(() => `omega-master-galdr-${Math.random().toString(36).slice(2, 7)}`);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [connectionState, setConnectionState] = useState<'esperando' | 'conectado' | 'error'>('esperando');
  const [roomStatus, setRoomStatus] = useState<RoomStatusInfo | null>(null);
  const [copied, setCopied] = useState(false);

  const peerRef = useRef<Peer | null>(null);
  const activeCallRef = useRef<MediaConnection | null>(null);
  const onStreamRef = useRef(onRemoteStreamChange);
  onStreamRef.current = onRemoteStreamChange;

  const reporterUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?mode=reporter&room=${encodeURIComponent(roomId)}&peer=${encodeURIComponent(peerId)}`
      : '';

  useEffect(() => {
    if (!reporterUrl) return;
    void QRCode.toDataURL(reporterUrl, {
      width: 220,
      margin: 1,
      color: { dark: '#f8fafc', light: '#05080f' },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => {});
  }, [reporterUrl]);

  // Register room heartbeat & poll reporter metadata via /api/webrtc/*
  useEffect(() => {
    let cancelled = false;
    const syncRoom = async () => {
      try {
        await fetch('/api/webrtc/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ roomId, masterPeerId: peerId }),
        });
        const res = await fetch(`/api/webrtc/room/${encodeURIComponent(roomId)}`);
        if (res.ok && !cancelled) {
          const data = (await res.json()) as RoomStatusInfo;
          setRoomStatus(data);
        }
      } catch {
        // Ignore transient network errors
      }
    };
    void syncRoom();
    const timer = window.setInterval(() => void syncRoom(), 6000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [roomId, peerId]);

  useEffect(() => {
    let disposed = false;
    const peer = new Peer(peerId, { debug: 0 });
    peerRef.current = peer;

    peer.on('open', () => {
      if (!disposed) setConnectionState('esperando');
    });

    peer.on('call', (call) => {
      activeCallRef.current?.close();
      activeCallRef.current = call;
      call.answer();
      call.on('stream', (remoteStream) => {
        if (!disposed) {
          setConnectionState('conectado');
          onStreamRef.current(remoteStream, {
            reporterName: roomStatus?.reporterName,
            reporterLocation: roomStatus?.reporterLocation,
          });
        }
      });
      call.on('close', () => {
        if (!disposed) {
          setConnectionState('esperando');
          onStreamRef.current(null);
        }
      });
    });

    peer.on('error', () => {
      if (!disposed) setConnectionState('error');
    });

    return () => {
      disposed = true;
      activeCallRef.current?.close();
      peer.destroy();
      peerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peerId]);

  const handleCopy = () => {
    if (!reporterUrl) return;
    void navigator.clipboard.writeText(reporterUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleRegenerateId = () => {
    onRemoteStreamChange(null);
    setConnectionState('esperando');
    setPeerId(`omega-master-galdr-${Math.random().toString(36).slice(2, 7)}`);
  };

  return (
    <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
          <Smartphone className="w-4 h-4 text-cyan-400" />
          Reportero Móvil WebRTC P2P · Señal 2 (CAM 2)
        </h3>
        <span
          className={`text-xs font-mono ${
            connectionState === 'conectado'
              ? 'text-emerald-400'
              : connectionState === 'error'
                ? 'text-rose-400'
                : 'text-slate-400'
          }`}
        >
          {connectionState === 'conectado'
            ? 'ENLACE P2P ACTIVO'
            : connectionState === 'error'
              ? 'SIN CONEXIÓN PEERJS'
              : 'ESPERANDO ESCANEO QR'}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
        <div className="sm:col-span-4 flex items-center justify-center bg-[#05080f] border border-slate-800 rounded-xl p-3">
          {qrDataUrl ? (
            <img src={qrDataUrl} alt="QR Reportero Móvil CAM 2" className="w-36 h-36 rounded-md" />
          ) : (
            <div className="w-36 h-36 flex items-center justify-center text-xs text-slate-500">
              Generando QR...
            </div>
          )}
        </div>

        <div className="sm:col-span-8 flex flex-col gap-2.5 text-xs">
          <div className="flex items-center gap-2">
            <label className="text-slate-400 shrink-0">Sala:</label>
            <input
              type="text"
              value={roomId}
              onChange={(e) => setRoomId(e.target.value.replace(/[^a-zA-Z0-9_-]/g, '') || 'galdr-studio-01')}
              className="flex-1 bg-slate-950 border border-slate-800 rounded-md px-2.5 py-1 text-xs font-mono text-slate-100"
            />
          </div>

          {roomStatus?.reporterOnline && (
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-cyan-300 bg-cyan-950/30 border border-cyan-800/60 rounded-lg px-2.5 py-1.5">
              <span>{roomStatus.reporterName || 'Reportero Móvil'}</span>
              <span aria-hidden="true">·</span>
              <span>{roomStatus.reporterLocation || 'En Vivo'}</span>
              <span aria-hidden="true">·</span>
              <span>{roomStatus.isTransmitting ? 'TRANSMITIENDO' : 'EN ESPERA'}</span>
            </div>
          )}

          <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 font-mono text-[11px] text-slate-300 overflow-hidden">
            <Link2 className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span className="truncate">{reporterUrl}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-medium flex items-center gap-1.5 whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Enlace Copiado' : 'Copiar Enlace'}
            </button>
            <button
              type="button"
              onClick={handleRegenerateId}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium flex items-center gap-1.5 whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Nuevo ID
            </button>
            {connectionState === 'conectado' && (
              <button
                type="button"
                onClick={() => {
                  activeCallRef.current?.close();
                  onRemoteStreamChange(null);
                  setConnectionState('esperando');
                }}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold flex items-center gap-1.5 whitespace-nowrap"
              >
                <VideoOff className="w-3.5 h-3.5" />
                Colgar CAM 2
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const MobileReporterSenderView: React.FC<{
  targetPeerId?: string;
  roomId?: string;
}> = ({ targetPeerId, roomId = 'galdr-studio-01' }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [status, setStatus] = useState<'iniciando' | 'transmitiendo' | 'detenido' | 'error'>('iniciando');
  const [resolvedPeerId, setResolvedPeerId] = useState<string>(targetPeerId || '');
  const [reporterName, setReporterName] = useState<string>('Reportero Móvil');
  const [reporterLocation, setReporterLocation] = useState<string>('En Vivo · Calle');
  const [localPeerId, setLocalPeerId] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const peerRef = useRef<Peer | null>(null);

  const startBroadcast = async () => {
    setErrorMsg(null);
    setStatus('iniciando');
    try {
      let masterId = targetPeerId || '';
      if (!masterId && roomId) {
        try {
          const roomRes = await fetch(`/api/webrtc/room/${encodeURIComponent(roomId)}`);
          if (roomRes.ok) {
            const roomJson = (await roomRes.json()) as { masterPeerId?: string; suggestedMasterPeerId?: string };
            masterId = roomJson.masterPeerId || roomJson.suggestedMasterPeerId || '';
          }
        } catch {
          // fallback below
        }
      }
      if (!masterId) {
        masterId = `omega-master-${roomId}`;
      }
      setResolvedPeerId(masterId);

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: true,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        void videoRef.current.play().catch(() => {});
      }

      const peer = new Peer({ debug: 0 });
      peerRef.current = peer;
      peer.on('open', (id) => {
        setLocalPeerId(id);
        peer.call(masterId, stream);
        setStatus('transmitiendo');
      });
      peer.on('error', (err) => {
        setErrorMsg(err.message || 'No se pudo conectar con la cabina MCR.');
        setStatus('error');
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Permiso de cámara/micrófono denegado.');
      setStatus('error');
    }
  };

  useEffect(() => {
    void startBroadcast();
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      peerRef.current?.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetPeerId, roomId]);

  useEffect(() => {
    if (!roomId) return;
    const sendHeartbeat = () => {
      void fetch('/api/webrtc/reporter-heartbeat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomId,
          reporterPeerId: localPeerId,
          reporterName,
          reporterLocation,
          isTransmitting: status === 'transmitiendo',
        }),
      }).catch(() => {});
    };
    sendHeartbeat();
    const timer = window.setInterval(sendHeartbeat, 5000);
    return () => window.clearInterval(timer);
  }, [roomId, localPeerId, reporterName, reporterLocation, status]);

  return (
    <div className="min-h-screen bg-[#05080f] text-slate-100 flex flex-col items-center justify-center p-4 gap-4">
      <div className="w-full max-w-md bg-slate-900/80 border border-slate-800 rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <span className="font-nordic font-bold text-amber-400">GALDR TV · CAM 2 MÓVIL</span>
          <span className="font-mono text-xs text-slate-300 uppercase">{status}</span>
        </div>

        <div className="aspect-video rounded-xl overflow-hidden bg-slate-950 border border-slate-800 relative">
          <video ref={videoRef} muted playsInline autoPlay className="w-full h-full object-cover" />
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <label className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5">
            <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              type="text"
              value={reporterName}
              onChange={(e) => setReporterName(e.target.value)}
              placeholder="Reportero"
              className="w-full bg-transparent text-slate-100 focus:outline-none"
            />
          </label>
          <label className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5">
            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              type="text"
              value={reporterLocation}
              onChange={(e) => setReporterLocation(e.target.value)}
              placeholder="Ubicación"
              className="w-full bg-transparent text-slate-100 focus:outline-none"
            />
          </label>
        </div>

        {errorMsg && (
          <div className="text-xs text-rose-300 bg-rose-950/60 border border-rose-800 rounded-lg px-3 py-2">
            {errorMsg}
          </div>
        )}

        <div className="flex items-center justify-between text-xs text-slate-400 font-mono">
          <span className="truncate mr-2">Sala {roomId} · {resolvedPeerId || '...'}</span>
          <button
            type="button"
            onClick={() => {
              streamRef.current?.getTracks().forEach((t) => t.stop());
              peerRef.current?.destroy();
              void startBroadcast();
            }}
            className="px-3 py-1.5 rounded-lg bg-cyan-500 text-slate-950 font-semibold flex items-center gap-1.5 shrink-0"
          >
            <Camera className="w-3.5 h-3.5" />
            Reconectar
          </button>
        </div>
      </div>
    </div>
  );
};
