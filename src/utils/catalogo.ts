import { buscarRunaPorGlifo } from '../data/runas33';

export interface ObraMaestra {
  id: string;
  titulo: string;
  fecha: string;
  letraOldEnglish: string[];
  traduccion: string[];
  partituraRunas: string[];
  firmaGodel: string;
  audioUrl?: string;
}

const CATALOG_STORAGE_KEY = 'galdr_records_catalogo_v1';

/**
 * Calcula una Firma de Gödel determinista P₃₃ multiplicando primos asignados a cada runa
 * (aritmética BigInt con formato compacto hex para verificación en catálogo).
 */
export function calcularFirmaGodel(runas: string[]): string {
  const validas = runas.filter((g) => g && g !== '·');
  if (validas.length === 0) return 'P33:0';

  let product = 1n;
  const maxSlice = validas.slice(0, 24);
  for (const glifo of maxSlice) {
    const runa = buscarRunaPorGlifo(glifo);
    const p = BigInt(runa?.primo ?? 2);
    product *= p;
  }
  const suffix = validas.length > 24 ? `+${validas.length - 24}` : '';
  const hex = product.toString(16).toUpperCase();
  return `G33-${validas.length}R-${hex.slice(0, 14)}${suffix}`;
}

export function obtenerObras(): ObraMaestra[] {
  try {
    const raw = localStorage.getItem(CATALOG_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function guardarObra(input: {
  titulo: string;
  letraOldEnglish: string[];
  traduccion: string[];
  partituraRunas: string[];
  audioUrl?: string;
}): ObraMaestra {
  const actual = obtenerObras();
  const firmaGodel = calcularFirmaGodel(input.partituraRunas);
  const nueva: ObraMaestra = {
    id: `obra-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    titulo: input.titulo || 'Obra Sin Título',
    fecha: new Date().toLocaleDateString('es-ES', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }),
    letraOldEnglish: input.letraOldEnglish,
    traduccion: input.traduccion,
    partituraRunas: input.partituraRunas,
    firmaGodel,
    audioUrl: input.audioUrl,
  };
  try {
    localStorage.setItem(CATALOG_STORAGE_KEY, JSON.stringify([...actual, nueva]));
  } catch {
    const sinAudio = { ...nueva, audioUrl: undefined };
    localStorage.setItem(CATALOG_STORAGE_KEY, JSON.stringify([...actual, sinAudio]));
  }
  return nueva;
}

export function eliminarObra(id: string): void {
  try {
    const restantes = obtenerObras().filter((o) => o.id !== id);
    localStorage.setItem(CATALOG_STORAGE_KEY, JSON.stringify(restantes));
  } catch {
    // Ignore storage error
  }
}
