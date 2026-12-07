import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildFfmpegMuxArgs, sanitizeMuxJobId } from '../src/utils/helixCauchyProcedural';
import { probeFfmpegCapability } from './helixIndustrialIo';

export { buildFfmpegMuxArgs, sanitizeMuxJobId };

export interface Mp4MuxRequest {
  jobId?: string;
  fps?: number;
  videoBase64: string;
  audioWavBase64?: string;
  videoFormat?: 'h264' | 'webm';
}

export interface Mp4MuxResponse {
  ok: boolean;
  ffmpegAvailable: boolean;
  jobId: string;
  fps: number;
  byteLength: number;
  mp4Base64?: string;
  ffmpegCommandPreview: string;
  fallbackReason?: string;
}

const MAX_VIDEO_BYTES = 6 * 1024 * 1024;
const MAX_AUDIO_BYTES = 4 * 1024 * 1024;

export async function muxVideoStreamToMp4(req: Mp4MuxRequest): Promise<Mp4MuxResponse> {
  const jobId = sanitizeMuxJobId(req.jobId);
  const fps = Math.max(15, Math.min(60, Math.round(Number(req.fps ?? 30) || 30)));
  const videoFormat: 'h264' | 'webm' = req.videoFormat === 'webm' ? 'webm' : 'h264';

  const cleanVideoB64 = String(req.videoBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
  if (!cleanVideoB64) {
    throw new Error('videoBase64 vacío en solicitud MP4 mux.');
  }
  const videoBuf = Buffer.from(cleanVideoB64, 'base64');
  if (videoBuf.length === 0 || videoBuf.length > MAX_VIDEO_BYTES) {
    throw new Error(`Tamaño de pista de vídeo fuera de rango [1..${MAX_VIDEO_BYTES}] B.`);
  }

  let audioBuf: Buffer | null = null;
  if (req.audioWavBase64 && String(req.audioWavBase64).trim()) {
    const cleanAudioB64 = String(req.audioWavBase64).replace(/^data:[^;]+;base64,/, '').trim();
    audioBuf = Buffer.from(cleanAudioB64, 'base64');
    if (audioBuf.length > MAX_AUDIO_BYTES) {
      throw new Error(`Tamaño de pista de audio excede ${MAX_AUDIO_BYTES} B.`);
    }
  }

  const stamp = `${jobId}_${Date.now()}`;
  const tmpDir = os.tmpdir();
  const videoPath = path.join(tmpDir, `${stamp}.${videoFormat === 'h264' ? 'h264' : 'webm'}`);
  const audioPath = audioBuf ? path.join(tmpDir, `${stamp}.wav`) : undefined;
  const outPath = path.join(tmpDir, `${stamp}.mp4`);

  const args = buildFfmpegMuxArgs({
    fps,
    videoPath,
    audioPath,
    outPath,
    videoFormat,
  });
  const previewCmd = `ffmpeg ${args.join(' ')}`;

  const probe = await probeFfmpegCapability();
  if (!probe.available) {
    return {
      ok: false,
      ffmpegAvailable: false,
      jobId,
      fps,
      byteLength: videoBuf.length,
      ffmpegCommandPreview: previewCmd,
      fallbackReason:
        'ffmpeg no detectado en el host Linux; la captura H.264 cruda y los keyframes bidireccionales siguen íntegros en el cliente.',
    };
  }

  try {
    await fs.writeFile(videoPath, videoBuf);
    if (audioPath && audioBuf) {
      await fs.writeFile(audioPath, audioBuf);
    }

    await new Promise<void>((resolve, reject) => {
      const child = spawn('ffmpeg', args, { shell: false });
      let stderr = '';
      child.stderr.on('data', (d) => {
        stderr += String(d);
      });
      child.on('error', reject);
      child.on('close', (code) => {
        if (code === 0) {
          resolve();
        } else {
          reject(new Error(`ffmpeg salió con código ${code}: ${stderr.slice(0, 240)}`));
        }
      });
    });

    const outMp4 = await fs.readFile(outPath);
    return {
      ok: true,
      ffmpegAvailable: true,
      jobId,
      fps,
      byteLength: outMp4.length,
      mp4Base64: outMp4.toString('base64'),
      ffmpegCommandPreview: previewCmd,
    };
  } finally {
    await fs.unlink(videoPath).catch(() => {});
    if (audioPath) await fs.unlink(audioPath).catch(() => {});
    await fs.unlink(outPath).catch(() => {});
  }
}
