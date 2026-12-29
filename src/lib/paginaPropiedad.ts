// Compartido entre la web (React) y el Worker: no usar aquí nada del navegador.
import type { Property } from '../types';

export const SITIO = 'https://inmo-astudillo.com';

export const TIPO_LABEL: Record<string, string> = {
  casa: 'Casa Residencial',
  terreno: 'Terreno / Lote',
  departamento: 'Departamento',
  quinta: 'Quinta Vacacional',
  comercial: 'Local Comercial',
};

export const normalizar = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// La base de datos no guarda si es venta o alquiler: se deduce del título.
export const esAlquiler = (p: Pick<Property, 'titulo'>) =>
  /\b(alquiler|alquila|alquilo|arriendo|arrienda|renta)\b/.test(normalizar(p.titulo));

export const formatoPrecio = (precio: number) => `$${precio.toLocaleString('en-US')} USD`;

export function rutaPropiedad(p: Pick<Property, 'id' | 'titulo'>): string {
  const slug = normalizar(p.titulo.replace(/²/g, '2'))
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 80)
    .replace(/^-+|-+$/g, '');
  return `/propiedades/${slug ? `${slug}-` : ''}${p.id.slice(0, 8)}`;
}

// Los 8 primeros caracteres del id identifican la propiedad aunque cambie el título.
export const idDesdeRuta = (pathname: string): string | null =>
  pathname.match(/^\/propiedades\/(?:[^/]*-)?([a-f0-9]{8})\/?$/)?.[1] ?? null;

export function metaPropiedad(p: Property) {
  const resumen = [
    `${esAlquiler(p) ? 'Alquiler' : 'Venta'}: ${formatoPrecio(p.precio)}`,
    p.superficie !== null ? `${p.superficie} m²` : '',
    p.ubicacion,
  ].filter(Boolean).join(' · ');
  const descripcion = `${resumen}. ${p.descripcion.replace(/\s+/g, ' ')}`.trim();
  return {
    title: `${p.titulo} | Inmo Astudillo`,
    description: descripcion.length > 160 ? `${descripcion.slice(0, 157).trimEnd()}...` : descripcion,
    canonical: SITIO + rutaPropiedad(p),
  };
}
