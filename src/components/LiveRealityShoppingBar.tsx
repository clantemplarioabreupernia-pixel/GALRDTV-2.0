import React from 'react';
import { ShoppingBag, Sparkles, Tag } from 'lucide-react';
import { BoutiqueProduct, LowerThirdConfig } from '../types';

interface LiveRealityShoppingBarProps {
  products: BoutiqueProduct[];
  accentHex: string;
  onPushProductToLowerThird: (patch: Partial<LowerThirdConfig>) => void;
}

export const LiveRealityShoppingBar: React.FC<LiveRealityShoppingBarProps> = ({
  products,
  accentHex,
  onPushProductToLowerThird,
}) => {
  return (
    <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
          <ShoppingBag className="w-4 h-4 text-amber-400" />
          Boutique en Vivo & Pauta Interactiva
        </h3>
        <span className="text-xs text-slate-400">
          Publica un producto directamente en el Lower Third al aire
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {products.map((prod) => (
          <div
            key={prod.id}
            className="bg-slate-950 border border-slate-800 rounded-xl p-3 flex flex-col justify-between gap-2.5 text-xs"
          >
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="font-mono text-[11px] font-semibold" style={{ color: accentHex }}>
                  {prod.badge}
                </span>
                <span className="font-mono font-bold text-emerald-400 tabular-nums">{prod.price}</span>
              </div>
              <div className="font-semibold text-slate-100 leading-snug">{prod.name}</div>
              <p className="text-slate-400 mt-1 line-clamp-2 leading-relaxed">{prod.description}</p>
            </div>

            <div className="flex flex-col gap-1.5 pt-2 border-t border-slate-800/80">
              <div className="text-[11px] text-slate-400 flex items-center justify-between">
                <span>{prod.storeLocation}</span>
                {typeof prod.stock === 'number' && (
                  <span className="font-mono tabular-nums">Stock: {prod.stock}</span>
                )}
              </div>
              <button
                type="button"
                onClick={() =>
                  onPushProductToLowerThird({
                    enabled: true,
                    title: `${prod.name} · ${prod.price}`,
                    subtitle: `${prod.description} ${prod.whatsapp ? `· Pedidos: ${prod.whatsapp}` : ''}`,
                    location: `${prod.badge} · ${prod.storeLocation}`,
                    priceTag: prod.price,
                    productBadge: prod.badge,
                    whatsapp: prod.whatsapp,
                  })
                }
                className="w-full py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold flex items-center justify-center gap-1.5"
              >
                <Tag className="w-3.5 h-3.5" />
                Lanzar al Aire
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
        <Sparkles className="w-3.5 h-3.5 text-amber-400" />
        Catálogo sincronizado con el perfil White-Label activo.
      </div>
    </div>
  );
};
