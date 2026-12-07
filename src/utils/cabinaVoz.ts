/**
 * cabinaVoz.ts
 * Captura de micrófono real mediante MediaRecorder API para la Cabina de Voz de GALDR Records.
 */

let voiceRecorder: MediaRecorder | null = null;
let voiceChunks: Blob[] = [];
let voiceStream: MediaStream | null = null;

export async function iniciarGrabacionVoz(): Promise<boolean> {
  try {
    voiceStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    voiceChunks = [];
    voiceRecorder = new MediaRecorder(voiceStream);
    voiceRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        voiceChunks.push(e.data);
      }
    };
    voiceRecorder.start();
    return true;
  } catch {
    return false;
  }
}

export function detenerGrabacionVoz(): Promise<Blob | null> {
  return new Promise((resolve) => {
    if (!voiceRecorder) {
      resolve(null);
      return;
    }
    const recorder = voiceRecorder;
    recorder.onstop = () => {
      const mimeType = recorder.mimeType || 'audio/webm';
      const blob = voiceChunks.length > 0 ? new Blob(voiceChunks, { type: mimeType }) : null;
      voiceChunks = [];
      voiceStream?.getTracks().forEach((t) => t.stop());
      voiceStream = null;
      voiceRecorder = null;
      resolve(blob);
    };
    recorder.stop();
  });
}

export function descargarAudioVoz(blob: Blob, filename = 'toma-voz.webm'): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
