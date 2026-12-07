import { TickerItem } from '../types';

const GALDR_EDITORIAL_FALLBACK_TICKERS: TickerItem[] = [
  {
    id: 'galdr-fb-1',
    text: 'ᚱ GALDR TV NORDIC // PANTALLA LÍQUIDA 10D ACTIVA A 60 FPS · 18,000 BIOPIXTELES EN MORFOGÉNESIS DETERMINISTA',
    category: 'NOTICIA',
    active: true,
  },
  {
    id: 'galdr-fb-2',
    text: '🎵 SKALD RECORDS P₃₃ // TECLADO DE 33 RUNAS FUTHORC (29 CICADA 3301 + ᛢ ᛣ ᛤ ᚸ) AFINADO A 261.6256 HZ EN VIVO',
    category: 'NOTICIA',
    active: true,
  },
  {
    id: 'galdr-fb-3',
    text: '⚔️ OLD ENGLISH (ÆNGLISC) // CICLO DE LECTURA DE BEOWULF, EDDA POÉTICA Y CRÓNICAS NÓRDICAS CON LIP-SYNC FORMANTE',
    category: 'NOTICIA',
    active: true,
  },
  {
    id: 'galdr-fb-4',
    text: '🎸 ROCK NÓRDICO & TAGELHARPA // SESIONES EN INGLÉS PARA AUDIENCIA ANGLOPARLANTE CON SATURACIÓN ARMÓNICA TANH',
    category: 'NOTICIA',
    active: true,
  },
  {
    id: 'galdr-fb-5',
    text: '📢 PAUTA COMERCIAL GALDR TV // SPOTS DE 30s, VITRINA FUTHARK Y PATROCINIO EN SHOW DISPONIBLES 24/7',
    category: 'COMUNICADO',
    active: true,
  },
];

export const fetchLiveNewsApi = async (
  customFallback?: TickerItem[],
): Promise<TickerItem[]> => {
  const apiKey = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_NEWS_API_KEY;
  const fallback = customFallback && customFallback.length > 0 ? customFallback : GALDR_EDITORIAL_FALLBACK_TICKERS;

  if (!apiKey) {
    return fallback;
  }

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    const res = await fetch(
      `https://newsapi.org/v2/top-headlines?category=entertainment&language=en&pageSize=8&apiKey=${encodeURIComponent(apiKey)}`,
      { signal: controller.signal },
    );
    clearTimeout(timer);

    if (!res.ok) return fallback;

    const data = (await res.json()) as {
      status?: string;
      articles?: Array<{ title?: string; source?: { name?: string } }>;
    };

    if (data.status === 'ok' && Array.isArray(data.articles) && data.articles.length > 0) {
      const mapped: TickerItem[] = [];
      data.articles.forEach((art, idx) => {
        if (art.title) {
          const sourceName = art.source?.name ? `${art.source.name.toUpperCase()}: ` : '';
          mapped.push({
            id: `galdrnews-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
            text: `CULTURA POP & MÚSICA // ${sourceName}${art.title.trim().toUpperCase()}`,
            category: 'NOTICIA',
            active: true,
          });
        }
      });
      if (mapped.length > 0) {
        return [...mapped, ...fallback.slice(0, 2)];
      }
    }
  } catch {
    // Graceful silent fallback to editorial tickers
  }

  return fallback;
};

export async function fetchBroadcastHeadlines(fallbackTickers?: TickerItem[]): Promise<TickerItem[]> {
  return fetchLiveNewsApi(fallbackTickers);
}
