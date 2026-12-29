import type { Property } from '../src/types';
import { SITIO, TIPO_LABEL, esAlquiler, formatoPrecio, metaPropiedad, rutaPropiedad } from '../src/lib/paginaPropiedad';

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Contenido inicial para buscadores y vistas previas; React lo reemplaza al cargar.
export function htmlPropiedad(p: Property): string {
  const datos = [
    TIPO_LABEL[p.tipo] || p.tipo,
    p.superficie !== null ? `${p.superficie} m²` : '',
    p.habitaciones !== null ? `${p.habitaciones} habitaciones` : '',
    p.banos !== null ? `${p.banos} baños` : '',
    p.parqueaderos !== null ? `${p.parqueaderos} parqueaderos` : '',
  ].filter(Boolean);
  return `<main class="max-w-4xl mx-auto px-6 py-10">
<h1 class="text-2xl font-black text-slate-900">${esc(p.titulo)}</h1>
<p><strong>${formatoPrecio(p.precio)}</strong> · ${esc(p.ubicacion)}</p>
<p>${esc(datos.join(' · '))}</p>
${p.fotos[0] ? `<img src="${esc(p.fotos[0])}" alt="${esc(p.titulo)}" class="w-full">` : ''}
<p class="whitespace-pre-line">${esc(p.descripcion)}</p>
<p><a href="/propiedades">Ver todas las propiedades</a></p>
</main>`;
}

export function jsonLdPropiedad(p: Property): string {
  const meta = metaPropiedad(p);
  const datos = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'RealEstateListing',
        '@id': `${meta.canonical}#anuncio`,
        url: meta.canonical,
        name: p.titulo,
        description: p.descripcion || meta.description,
        image: p.fotos.map((f) => SITIO + f),
        datePosted: p.creadoEn.slice(0, 10),
        inLanguage: 'es-EC',
        offers: {
          '@type': 'Offer',
          price: p.precio,
          priceCurrency: 'USD',
          availability: 'https://schema.org/InStock',
          businessFunction: `http://purl.org/goodrelations/v1#${esAlquiler(p) ? 'LeaseOut' : 'Sell'}`,
          seller: { '@id': `${SITIO}/#organization` },
        },
        contentLocation: {
          '@type': 'Place',
          address: { '@type': 'PostalAddress', streetAddress: p.ubicacion, addressCountry: 'EC' },
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Inicio', item: `${SITIO}/` },
          { '@type': 'ListItem', position: 2, name: 'Propiedades', item: `${SITIO}/propiedades` },
          { '@type': 'ListItem', position: 3, name: p.titulo, item: meta.canonical },
        ],
      },
    ],
  };
  return `<script type="application/ld+json">${JSON.stringify(datos).replace(/</g, '\\u003c')}</script>`;
}

export function sitemapXml(propiedades: Pick<Property, 'id' | 'titulo'>[]): string {
  const rutas = ['/', '/propiedades', '/tramites', '/contacto', ...propiedades.map(rutaPropiedad)];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${rutas.map((r) => `  <url><loc>${SITIO}${r}</loc></url>`).join('\n')}
</urlset>
`;
}
