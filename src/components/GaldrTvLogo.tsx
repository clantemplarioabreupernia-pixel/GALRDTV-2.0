import React from 'react';

/**
 * Dibuja la mosca oficial animada de GALDR TV Nordic + Cristal P₃₃ en el lienzo broadcast 1080p/720p.
 */
export function dibujarMoscaGaldrTV(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  isLive = true,
  timeSec = 0,
): void {
  ctx.save();
  ctx.translate(x, y);

  const boxW = 186;
  const boxH = 54;

  // Fondo metálico oscuro translúcido de alta legibilidad
  const bg = ctx.createLinearGradient(0, 0, boxW, boxH);
  bg.addColorStop(0, 'rgba(5, 8, 16, 0.92)');
  bg.addColorStop(1, 'rgba(13, 21, 40, 0.88)');
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(0, 0, boxW, boxH, 10);
  ctx.fill();

  // Borde espectral Cauchy (ámbar -> cian)
  const borderGrad = ctx.createLinearGradient(0, 0, boxW, 0);
  borderGrad.addColorStop(0, '#f59e0b');
  borderGrad.addColorStop(0.5, '#38bdf8');
  borderGrad.addColorStop(1, '#fbbf24');
  ctx.strokeStyle = borderGrad;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Emblema cristalino rotatorio P33 a la izquierda de la mosca
  ctx.save();
  ctx.translate(27, 27);
  ctx.rotate(Math.sin(timeSec * 0.9) * 0.14);

  const diamondGrad = ctx.createLinearGradient(-14, -14, 14, 14);
  diamondGrad.addColorStop(0, '#38bdf8');
  diamondGrad.addColorStop(0.5, '#f59e0b');
  diamondGrad.addColorStop(1, '#ec4899');

  ctx.fillStyle = diamondGrad;
  ctx.beginPath();
  ctx.moveTo(0, -15);
  ctx.lineTo(14, 0);
  ctx.lineTo(0, 15);
  ctx.lineTo(-14, 0);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Glifo rúnico central Gar/Rad dentro del prisma
  ctx.fillStyle = '#05080f';
  ctx.font = 'bold 14px "Cinzel", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ᚱ', 0, 1);
  ctx.restore();

  // Marca tipográfica GALDR TV
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 15px "Cinzel", Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('GALDR TV', 50, 23);

  // Subtítulo técnico P₃₃
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 10px monospace';
  ctx.fillText('NORDIC P₃₃', 50, 39);

  // Indicador EN VIVO / REC en extremo derecho
  if (isLive) {
    const pulse = 0.65 + 0.35 * Math.sin(timeSec * 4.2);
    ctx.fillStyle = `rgba(225, 29, 72, ${pulse.toFixed(2)})`;
    ctx.beginPath();
    ctx.roundRect(boxW - 52, 27, 42, 16, 4);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 9px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('VIVO', boxW - 31, 38);
  }

  ctx.restore();
}

export const GaldrTvLogo: React.FC<{ className?: string }> = ({ className = 'w-7 h-7' }) => (
  <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="galdrPrism" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#38bdf8" />
        <stop offset="55%" stopColor="#f59e0b" />
        <stop offset="100%" stopColor="#ec4899" />
      </linearGradient>
    </defs>
    <polygon
      points="18,2 34,18 18,34 2,18"
      fill="url(#galdrPrism)"
      stroke="#ffffff"
      strokeOpacity="0.8"
      strokeWidth="1.5"
    />
    <text
      x="18"
      y="23"
      textAnchor="middle"
      fill="#05080f"
      fontSize="15"
      fontWeight="900"
      fontFamily="Cinzel, serif"
    >
      ᚱ
    </text>
  </svg>
);
