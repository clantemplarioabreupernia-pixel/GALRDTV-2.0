export interface ProyectoGaldr {
  id: string;
  nombre: string;
  fecha: string;
  pistas: Record<string, string[]>;
}

const PROJECTS_STORAGE_KEY = 'galdr_records_proyectos_v1';

export function obtenerProyectos(): ProyectoGaldr[] {
  try {
    const raw = localStorage.getItem(PROJECTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function guardarProyecto(nombre: string, pistas: Record<string, string[]>): ProyectoGaldr {
  const actuales = obtenerProyectos();
  const nuevo: ProyectoGaldr = {
    id: `proj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    nombre: nombre.trim() || 'Proyecto Sin Título',
    fecha: new Date().toISOString(),
    pistas,
  };
  try {
    localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify([nuevo, ...actuales]));
  } catch {
    // Ignore quota failure
  }
  return nuevo;
}

export function eliminarProyecto(id: string): void {
  try {
    const restantes = obtenerProyectos().filter((p) => p.id !== id);
    localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(restantes));
  } catch {
    // Ignore failure
  }
}
