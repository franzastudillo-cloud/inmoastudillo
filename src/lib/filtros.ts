import { CategoryType, Propiedad } from '../types';
import { esAlquiler, normalizar } from './paginaPropiedad';

export type Operacion = 'comprar' | 'alquilar';

export interface FiltrosBusqueda {
  operacion: Operacion | null;
  tipo: CategoryType;
  lugar: string;
  max: number | null;
}

const TIPOS: CategoryType[] = ['casa', 'terreno', 'departamento', 'quinta', 'comercial'];

// Palabras que no distinguen una propiedad de otra
const PALABRAS_IGNORADAS = ['ecuador', 'pastaza', 'provincia', 'de', 'del', 'la', 'las', 'el', 'los', 'en', 'y'];

export function filtrarPropiedades(propiedades: Propiedad[], f: FiltrosBusqueda): Propiedad[] {
  const palabras = normalizar(f.lugar)
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !PALABRAS_IGNORADAS.includes(w));

  return propiedades.filter((p) => {
    if (f.operacion && esAlquiler(p) !== (f.operacion === 'alquilar')) return false;
    if (f.tipo !== 'all' && p.tipo !== f.tipo) return false;
    if (f.max !== null && p.precio > f.max) return false;
    const texto = normalizar(`${p.titulo} ${p.ubicacion} ${p.descripcion}`);
    return palabras.every((w) => texto.includes(w));
  });
}

export function filtrosAQuery(f: FiltrosBusqueda): string {
  const q = new URLSearchParams();
  if (f.operacion) q.set('operacion', f.operacion);
  if (f.tipo !== 'all') q.set('tipo', f.tipo);
  if (f.lugar.trim()) q.set('lugar', f.lugar.trim());
  if (f.max !== null) q.set('max', String(f.max));
  const s = q.toString();
  return s ? `?${s}` : '';
}

export function filtrosDesdeQuery(query: string): FiltrosBusqueda {
  const q = new URLSearchParams(query);
  const operacion = q.get('operacion');
  const tipo = q.get('tipo') as CategoryType;
  const max = Number(q.get('max'));
  return {
    operacion: operacion === 'comprar' || operacion === 'alquilar' ? operacion : null,
    tipo: TIPOS.includes(tipo) ? tipo : 'all',
    lugar: (q.get('lugar') || '').slice(0, 80),
    max: Number.isFinite(max) && max > 0 ? max : null,
  };
}
