import { LayoutMode, LowerThirdConfig, SourceId } from '../types';

export interface CompositorInputElements {
  cam1: HTMLVideoElement | null;
  cam2: HTMLVideoElement | null;
  external: HTMLVideoElement | HTMLCanvasElement | null;
  media: HTMLVideoElement | null;
}

export interface CompositorRenderState {
  pgmSource: SourceId;
  pvwSource: SourceId;
  layoutMode: LayoutMode;
  tBarProgress: number; // 0 = PGM, 1 = PVW
  stationName: string;
  accentHex: string;
  lowerThird: LowerThirdConfig;
  tickerText: string;
}

function drawCoverSource(
  ctx: CanvasRenderingContext2D,
  el: HTMLVideoElement | HTMLCanvasElement | null,
  x: number,
  y: number,
  w: number,
  h: number,
  labelFallback: string,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  const isVideo = el instanceof HTMLVideoElement;
  const ready = el
    ? isVideo
      ? el.readyState >= 2 && el.videoWidth > 0
      : el.width > 0 && el.height > 0
    : false;

  if (el && ready) {
    const sw = isVideo ? el.videoWidth : el.width;
    const sh = isVideo ? el.videoHeight : el.height;
    const scale = Math.max(w / Math.max(1, sw), h / Math.max(1, sh));
    const dw = sw * scale;
    const dh = sh * scale;
    ctx.drawImage(el, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  } else {
    const grad = ctx.createLinearGradient(x, y, x + w, y + h);
    grad.addColorStop(0, '#09101d');
    grad.addColorStop(1, '#04070e');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);

    ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
    ctx.font = '600 18px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(labelFallback, x + w / 2, y + h / 2);
  }
  ctx.restore();
}

export function renderBroadcastCompositeFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  inputs: CompositorInputElements,
  state: CompositorRenderState,
  elapsedSec: number,
): void {
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#05080f';
  ctx.fillRect(0, 0, width, height);

  const getEl = (id: SourceId) => inputs[id];
  const labelMap: Record<SourceId, string> = {
    cam1: 'CAM 1 · ESTUDIO LOCAL',
    cam2: 'CAM 2 · REPORTERO MÓVIL',
    external: 'SEÑAL 3 · ESTUDIO 10D / HLS',
    media: 'SEÑAL 4 · PAUTA MEDIA',
  };

  if (state.layoutMode === 'quad') {
    const hw = width / 2;
    const hh = height / 2;
    drawCoverSource(ctx, inputs.cam1, 0, 0, hw, hh, labelMap.cam1);
    drawCoverSource(ctx, inputs.cam2, hw, 0, hw, hh, labelMap.cam2);
    drawCoverSource(ctx, inputs.external, 0, hh, hw, hh, labelMap.external);
    drawCoverSource(ctx, inputs.media, hw, hh, hw, hh, labelMap.media);

    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(hw, 0);
    ctx.lineTo(hw, height);
    ctx.moveTo(0, hh);
    ctx.lineTo(width, hh);
    ctx.stroke();
  } else if (state.layoutMode === 'split') {
    const hw = width / 2;
    drawCoverSource(ctx, getEl(state.pgmSource), 0, 0, hw, height, labelMap[state.pgmSource]);
    drawCoverSource(ctx, getEl(state.pvwSource), hw, 0, hw, height, labelMap[state.pvwSource]);
    ctx.strokeStyle = state.accentHex;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(hw, 0);
    ctx.lineTo(hw, height);
    ctx.stroke();
  } else if (state.layoutMode === 'pip') {
    drawCoverSource(ctx, getEl(state.pgmSource), 0, 0, width, height, labelMap[state.pgmSource]);
    const pw = Math.round(width * 0.28);
    const ph = Math.round(height * 0.28);
    const px = width - pw - 28;
    const py = 28;
    drawCoverSource(ctx, getEl(state.pvwSource), px, py, pw, ph, labelMap[state.pvwSource]);
    ctx.strokeStyle = state.accentHex;
    ctx.lineWidth = 2;
    ctx.strokeRect(px, py, pw, ph);
  } else {
    drawCoverSource(ctx, getEl(state.pgmSource), 0, 0, width, height, labelMap[state.pgmSource]);
    if (state.tBarProgress > 0.01) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, state.tBarProgress));
      drawCoverSource(ctx, getEl(state.pvwSource), 0, 0, width, height, labelMap[state.pvwSource]);
      ctx.restore();
    }
  }

  // Station Bug (top-left)
  ctx.fillStyle = 'rgba(5, 8, 15, 0.78)';
  ctx.fillRect(24, 20, 230, 36);
  ctx.fillStyle = state.accentHex;
  ctx.fillRect(24, 20, 5, 36);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 14px "Cinzel", serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(state.stationName, 38, 38);

  // Lower Third
  if (state.lowerThird.enabled) {
    const barY = height - 118;
    ctx.fillStyle = 'rgba(8, 13, 24, 0.88)';
    ctx.fillRect(28, barY, Math.min(680, width - 56), 66);
    ctx.fillStyle = state.accentHex;
    ctx.fillRect(28, barY, 6, 66);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(state.lowerThird.title.slice(0, 52), 48, barY + 23);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '500 13px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(state.lowerThird.subtitle.slice(0, 74), 48, barY + 47);
  }

  // Bottom Ticker
  if (state.tickerText) {
    ctx.fillStyle = 'rgba(5, 8, 15, 0.94)';
    ctx.fillRect(0, height - 34, width, 34);
    ctx.fillStyle = state.accentHex;
    ctx.fillRect(0, height - 34, width, 2);

    ctx.fillStyle = '#f1f5f9';
    ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
    const textW = ctx.measureText(state.tickerText).width + 120;
    const offset = ((elapsedSec * 90) % Math.max(width, textW));
    ctx.fillText(state.tickerText, width - offset, height - 16);
  }
}
