import { SITIO, idDesdeRuta, metaPropiedad, rutaPropiedad } from '../src/lib/paginaPropiedad';
import { htmlPropiedad, jsonLdPropiedad, sitemapXml } from './propiedadHtml';

type Env = {
  DB: any;
  FOTOS: any;
  ASSETS: { fetch: (r: Request) => Promise<Response> };
  ADMIN_PASSWORD?: string;
  LIMITE_LOGIN: { limit: (o: { key: string }) => Promise<{ success: boolean }> };
};

const MAX_PUBLICACIONES = 20;
const MIN_FOTOS = 3;
const MAX_FOTOS = 10;
const MAX_FOTO_BYTES = 1_500_000;
const TIPOS = ['casa', 'terreno', 'departamento', 'quinta', 'comercial', 'local'];
const SESION_HORAS = 12;
const enc = new TextEncoder();

function json(data: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', ...extra },
  });
}

async function hmac(secreto: string, mensaje: string) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secreto), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const firma = await crypto.subtle.sign('HMAC', key, enc.encode(mensaje));
  return [...new Uint8Array(firma)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function iguales(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

function cookie(valor: string, maxAge: number) {
  return `sesion=${valor}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAge}`;
}

async function esAdmin(request: Request, env: Env) {
  if (!env.ADMIN_PASSWORD) return false;
  const m = (request.headers.get('Cookie') || '').match(/(?:^|;\s*)sesion=(\d+)\.([a-f0-9]{64})/);
  if (!m || Number(m[1]) < Date.now()) return false;
  return iguales(await hmac(env.ADMIN_PASSWORD, 'sesion:' + m[1]), m[2]);
}

async function login(request: Request, env: Env) {
  if (!env.ADMIN_PASSWORD) return json({ error: 'El administrador no está configurado' }, 503);
  const ip = request.headers.get('CF-Connecting-IP') || 'desconocida';
  const { success } = await env.LIMITE_LOGIN.limit({ key: `login:${ip}` });
  if (!success) return json({ error: 'Demasiados intentos. Espera un minuto y vuelve a probar' }, 429, { 'Retry-After': '60' });
  let body: any = {};
  try { body = await request.json(); } catch {}
  const intento = typeof body.password === 'string' ? body.password : '';
  const ok = iguales(await hmac('cmp', intento), await hmac('cmp', env.ADMIN_PASSWORD));
  if (!ok) {
    await new Promise((r) => setTimeout(r, 800));
    return json({ error: 'Contraseña incorrecta' }, 401);
  }
  const exp = Date.now() + SESION_HORAS * 3600 * 1000;
  const firma = await hmac(env.ADMIN_PASSWORD, 'sesion:' + exp);
  return json({ ok: true }, 200, { 'Set-Cookie': cookie(`${exp}.${firma}`, SESION_HORAS * 3600) });
}

function mapear(r: any) {
  const claves: string[] = JSON.parse(r.fotos || '[]');
  return {
    id: r.id,
    titulo: r.titulo,
    tipo: r.tipo,
    precio: r.precio,
    ubicacion: r.ubicacion,
    descripcion: r.descripcion,
    superficie: r.superficie,
    habitaciones: r.habitaciones,
    banos: r.banos,
    parqueaderos: r.parqueaderos,
    enlacePublicacion: r.enlace_publicacion,
    fotos: claves.map((k) => `/api/fotos/${k}`),
    creadoEn: r.creado_en,
  };
}

async function asegurarEsquema(env: Env) {
  try {
    const row: any = await env.DB.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='propiedades'").first();
    if (row && row.sql && !row.sql.includes('comercial')) {
      await env.DB.batch([
        env.DB.prepare("PRAGMA foreign_keys=OFF"),
        env.DB.prepare("ALTER TABLE propiedades RENAME TO _propiedades_old"),
        env.DB.prepare(`CREATE TABLE propiedades (
          id TEXT PRIMARY KEY,
          titulo TEXT NOT NULL,
          tipo TEXT NOT NULL CHECK (tipo IN ('casa','terreno','departamento','quinta','comercial','local')),
          precio INTEGER NOT NULL,
          ubicacion TEXT NOT NULL,
          descripcion TEXT NOT NULL DEFAULT '',
          superficie REAL,
          habitaciones INTEGER,
          banos INTEGER,
          parqueaderos INTEGER,
          enlace_publicacion TEXT,
          fotos TEXT NOT NULL,
          creado_en TEXT NOT NULL DEFAULT (datetime('now'))
        )`),
        env.DB.prepare("INSERT INTO propiedades SELECT * FROM _propiedades_old"),
        env.DB.prepare("DROP TABLE _propiedades_old"),
        env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_propiedades_creado ON propiedades(creado_en DESC)"),
        env.DB.prepare("PRAGMA foreign_keys=ON")
      ]);
      console.log('Migración de esquema a comercial completada exitosamente.');
    }
  } catch (e) {
    console.error('Error asegurando esquema:', e);
  }
}

async function listar(env: Env) {
  await asegurarEsquema(env);
  const { results } = await env.DB.prepare('SELECT * FROM propiedades ORDER BY creado_en DESC').all();
  return json(results.map(mapear));
}

function enlaceValido(s: string) {
  try {
    const u = new URL(s);
    return u.protocol === 'https:' && /(^|\.)(facebook\.com|instagram\.com|fb\.watch)$/.test(u.hostname);
  } catch {
    return false;
  }
}

async function crear(request: Request, env: Env) {
  await asegurarEsquema(env);
  const form = await request.formData();
  const texto = (k: string) => String(form.get(k) ?? '').trim();
  const numero = (k: string) => {
    const v = texto(k);
    if (v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : NaN;
  };

  const titulo = texto('titulo');
  const tipo = texto('tipo');
  const precio = numero('precio');
  const ubicacion = texto('ubicacion');
  const descripcion = texto('descripcion');
  const superficie = numero('superficie');
  const habitaciones = numero('habitaciones');
  const banos = numero('banos');
  const parqueaderos = numero('parqueaderos');
  const enlace = texto('enlacePublicacion');

  if (!titulo || titulo.length > 120) return json({ error: 'El título es obligatorio (máximo 120 caracteres)' }, 400);
  if (!TIPOS.includes(tipo)) return json({ error: 'Tipo de propiedad no válido' }, 400);
  if (precio === null || Number.isNaN(precio) || precio <= 0) return json({ error: 'El precio no es válido' }, 400);
  if (!ubicacion || ubicacion.length > 150) return json({ error: 'La ubicación es obligatoria (máximo 150 caracteres)' }, 400);
  if (descripcion.length > 3000) return json({ error: 'La descripción es muy larga (máximo 3000 caracteres)' }, 400);
  for (const n of [superficie, habitaciones, banos, parqueaderos]) {
    if (Number.isNaN(n)) return json({ error: 'Hay un número no válido en los datos' }, 400);
  }
  if (enlace && !enlaceValido(enlace)) return json({ error: 'El enlace debe ser de Facebook o Instagram (https)' }, 400);

  const archivos = form.getAll('fotos').filter((f: any) => typeof f !== 'string') as any[];
  if (archivos.length < MIN_FOTOS || archivos.length > MAX_FOTOS) {
    return json({ error: `Sube entre ${MIN_FOTOS} y ${MAX_FOTOS} fotos` }, 400);
  }
  for (const f of archivos) {
    if (!['image/webp', 'image/jpeg', 'image/png'].includes(f.type)) return json({ error: 'Formato de foto no permitido' }, 400);
    if (f.size > MAX_FOTO_BYTES) return json({ error: 'Una foto es demasiado pesada' }, 400);
  }

  const conteo: any = await env.DB.prepare('SELECT COUNT(*) AS n FROM propiedades').first();
  if (conteo.n >= MAX_PUBLICACIONES) {
    return json({ error: `Ya hay ${MAX_PUBLICACIONES} publicaciones. Elimina una para crear otra` }, 409);
  }

  const id = crypto.randomUUID();
  const claves: string[] = [];
  try {
    for (const f of archivos) {
      const ext = f.type === 'image/png' ? 'png' : f.type === 'image/jpeg' ? 'jpg' : 'webp';
      const clave = `${crypto.randomUUID()}.${ext}`;
      await env.FOTOS.put(clave, await f.arrayBuffer(), { httpMetadata: { contentType: f.type } });
      claves.push(clave);
    }
    await env.DB.prepare(
      `INSERT INTO propiedades (id, titulo, tipo, precio, ubicacion, descripcion, superficie, habitaciones, banos, parqueaderos, enlace_publicacion, fotos)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(id, titulo, tipo, Math.round(precio), ubicacion, descripcion, superficie, habitaciones, banos, parqueaderos, enlace || null, JSON.stringify(claves))
      .run();
  } catch (e) {
    await Promise.all(claves.map((k) => env.FOTOS.delete(k)));
    throw e;
  }
  return json({ ok: true, id }, 201);
}

function leerCampos(form: FormData) {
  const texto = (k: string) => String(form.get(k) ?? '').trim();
  const numero = (k: string) => {
    const v = texto(k);
    if (v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : NaN;
  };
  const d = {
    titulo: texto('titulo'), tipo: texto('tipo'), precio: numero('precio'), ubicacion: texto('ubicacion'),
    descripcion: texto('descripcion'), superficie: numero('superficie'), habitaciones: numero('habitaciones'),
    banos: numero('banos'), parqueaderos: numero('parqueaderos'), enlace: texto('enlacePublicacion'),
  };
  if (!d.titulo || d.titulo.length > 120) return { error: 'El título es obligatorio (máximo 120 caracteres)' };
  if (!TIPOS.includes(d.tipo)) return { error: 'Tipo de propiedad no válido' };
  if (d.precio === null || Number.isNaN(d.precio) || d.precio <= 0) return { error: 'El precio no es válido' };
  if (!d.ubicacion || d.ubicacion.length > 150) return { error: 'La ubicación es obligatoria (máximo 150 caracteres)' };
  if (d.descripcion.length > 3000) return { error: 'La descripción es muy larga (máximo 3000 caracteres)' };
  for (const n of [d.superficie, d.habitaciones, d.banos, d.parqueaderos]) {
    if (Number.isNaN(n)) return { error: 'Hay un número no válido en los datos' };
  }
  if (d.enlace && !enlaceValido(d.enlace)) return { error: 'El enlace debe ser de Facebook o Instagram (https)' };
  return { d };
}

async function editar(id: string, request: Request, env: Env) {
  await asegurarEsquema(env);
  const fila: any = await env.DB.prepare('SELECT fotos FROM propiedades WHERE id = ?').bind(id).first();
  if (!fila) return json({ error: 'No existe esa publicación' }, 404);
  const actuales: string[] = JSON.parse(fila.fotos || '[]');
  const form = await request.formData();
  const r: any = leerCampos(form);
  if (r.error) return json({ error: r.error }, 400);
  const d = r.d;

  const nuevos = form.getAll('fotos').filter((f: any) => typeof f !== 'string') as any[];
  let orden: any;
  try { orden = JSON.parse(String(form.get('orden') ?? '[]')); } catch { return json({ error: 'Orden de fotos no válido' }, 400); }
  if (!Array.isArray(orden) || orden.length < MIN_FOTOS || orden.length > MAX_FOTOS) {
    return json({ error: `La publicación debe tener entre ${MIN_FOTOS} y ${MAX_FOTOS} fotos` }, 400);
  }
  if (new Set(orden).size !== orden.length) return json({ error: 'Orden de fotos no válido' }, 400);
  let usadosNuevos = 0;
  for (const t of orden) {
    if (typeof t !== 'string') return json({ error: 'Orden de fotos no válido' }, 400);
    const m = t.match(/^nuevo:(\d+)$/);
    if (m) {
      if (Number(m[1]) >= nuevos.length) return json({ error: 'Orden de fotos no válido' }, 400);
      usadosNuevos++;
    } else if (!actuales.includes(t)) {
      return json({ error: 'Orden de fotos no válido' }, 400);
    }
  }
  if (usadosNuevos !== nuevos.length) return json({ error: 'Orden de fotos no válido' }, 400);
  for (const f of nuevos) {
    if (!['image/webp', 'image/jpeg', 'image/png'].includes(f.type)) return json({ error: 'Formato de foto no permitido' }, 400);
    if (f.size > MAX_FOTO_BYTES) return json({ error: 'Una foto es demasiado pesada' }, 400);
  }

  const subidas: string[] = [];
  try {
    for (const f of nuevos) {
      const ext = f.type === 'image/png' ? 'png' : f.type === 'image/jpeg' ? 'jpg' : 'webp';
      const clave = `${crypto.randomUUID()}.${ext}`;
      await env.FOTOS.put(clave, await f.arrayBuffer(), { httpMetadata: { contentType: f.type } });
      subidas.push(clave);
    }
    const finales = orden.map((t: string) => {
      const m = t.match(/^nuevo:(\d+)$/);
      return m ? subidas[Number(m[1])] : t;
    });
    await env.DB.prepare(
      `UPDATE propiedades SET titulo=?, tipo=?, precio=?, ubicacion=?, descripcion=?, superficie=?, habitaciones=?, banos=?, parqueaderos=?, enlace_publicacion=?, fotos=? WHERE id=?`
    ).bind(d.titulo, d.tipo, Math.round(d.precio), d.ubicacion, d.descripcion, d.superficie, d.habitaciones, d.banos, d.parqueaderos, d.enlace || null, JSON.stringify(finales), id).run();
    const quitadas = actuales.filter((k) => !finales.includes(k));
    await Promise.all(quitadas.map((k) => env.FOTOS.delete(k)));
  } catch (e) {
    await Promise.all(subidas.map((k) => env.FOTOS.delete(k)));
    throw e;
  }
  return json({ ok: true });
}

async function eliminar(id: string, env: Env) {
  const fila: any = await env.DB.prepare('SELECT fotos FROM propiedades WHERE id = ?').bind(id).first();
  if (!fila) return json({ error: 'No existe esa publicación' }, 404);
  await env.DB.prepare('DELETE FROM propiedades WHERE id = ?').bind(id).run();
  const claves: string[] = JSON.parse(fila.fotos || '[]');
  await Promise.all(claves.map((k) => env.FOTOS.delete(k)));
  return json({ ok: true });
}

async function foto(clave: string, env: Env) {
  const obj = await env.FOTOS.get(clave);
  if (!obj) return new Response('No encontrada', { status: 404 });
  return new Response(obj.body, {
    headers: {
      'Content-Type': obj.httpMetadata?.contentType || 'image/webp',
      'Cache-Control': 'public, max-age=31536000, immutable',
      ETag: obj.httpEtag,
    },
  });
}

declare const HTMLRewriter: any;

type Meta = { title: string; description: string; canonical: string; robots?: string; imagen?: string };

const META_PAGINAS: Record<string, Meta> = {
  '/': {
    title: 'Inmo Astudillo | Inmobiliaria en Pastaza, Ventas de Terrenos en Puyo & Trámites Notariales Ecuador',
    description: 'Inmobiliaria en Pastaza: ventas de terrenos en Puyo, casas y fincas con estudio de títulos. Asesoría en trámites notariales en Ecuador.',
    canonical: 'https://inmo-astudillo.com/',
  },
  '/propiedades': {
    title: 'Propiedades y Terrenos en Venta en Puyo, Pastaza | Inmo Astudillo',
    description: 'Venta de terrenos, lotes urbanizados, casas y fincas en Puyo y la provincia de Pastaza con levantamiento planimétrico y títulos saneados.',
    canonical: 'https://inmo-astudillo.com/propiedades',
  },
  '/tramites': {
    title: 'Trámites Notariales e Inmobiliarios en Ecuador | Inmo Astudillo',
    description: 'Asesoría en trámites notariales en Ecuador: promesas de compraventa, minutas, levantamiento de hipotecas, estudio de títulos, cálculo de alcabalas y plusvalía.',
    canonical: 'https://inmo-astudillo.com/tramites',
  },
  '/contacto': {
    title: 'Contacto y Ubicación en Puyo, Pastaza | Inmo Astudillo',
    description: 'Visítanos en Calle Lucindo Ortega y 9 de Octubre, Puyo, Pastaza. Teléfono y WhatsApp directo +593 994773533. Corredor Cbr. Daniel Astudillo.',
    canonical: 'https://inmo-astudillo.com/contacto',
  },
  '/admin': {
    title: 'Panel de Administración | Inmo Astudillo',
    description: 'Acceso privado de administración para gestión de propiedades de Inmo Astudillo.',
    canonical: 'https://inmo-astudillo.com/admin',
    robots: 'noindex, nofollow',
  },
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;
    const metodo = request.method;

    // 1. Redirecciones Canónicas Permanentes (SEO & Consistencia de Dominio)
    const proto = request.headers.get('x-forwarded-proto') || url.protocol.replace(':', '');
    if (proto === 'http') {
      url.protocol = 'https:';
      return Response.redirect(url.toString(), 301);
    }

    if (url.hostname.startsWith('www.')) {
      url.hostname = url.hostname.replace(/^www\./, '');
      return Response.redirect(url.toString(), 301);
    }

    if (pathname === '/index.html') {
      url.pathname = '/';
      return Response.redirect(url.toString(), 301);
    }

    if (pathname.length > 1 && pathname.endsWith('/')) {
      url.pathname = pathname.slice(0, -1);
      return Response.redirect(url.toString(), 301);
    }

    try {
      if (!pathname.startsWith('/api/')) {
        if (pathname === '/sitemap.xml') {
          const { results } = await env.DB.prepare('SELECT id, titulo FROM propiedades ORDER BY creado_en DESC').all();
          return new Response(sitemapXml(results), { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
        }

        // Página de una propiedad: se rellena en el servidor para Google y las vistas previas
        const esDetalle = pathname.startsWith('/propiedades/');
        let propiedad: ReturnType<typeof mapear> | null = null;
        if (esDetalle) {
          const id = idDesdeRuta(pathname);
          const fila = id && await env.DB.prepare('SELECT * FROM propiedades WHERE id LIKE ?').bind(`${id}%`).first();
          if (fila) {
            propiedad = mapear(fila);
            const ruta = rutaPropiedad(propiedad);
            if (ruta !== pathname) return Response.redirect(`${url.origin}${ruta}`, 301);
          }
        }

        // Sin cabeceras condicionales: la propiedad puede cambiar aunque index.html sea el mismo
        const response = await env.ASSETS.fetch(esDetalle ? new Request(`${url.origin}/`) : request);
        const contentType = response.headers.get('content-type') || '';

        // Un archivo que falta (p. ej. a mitad de una publicación) no debe responder la portada:
        // el navegador la guardaría un año como si fuera el archivo y la página saldría en blanco.
        if (pathname.startsWith('/assets/') && contentType.includes('text/html')) {
          return new Response('No encontrado', { status: 404, headers: { 'Cache-Control': 'no-store' } });
        }

        if (contentType.includes('text/html') && typeof HTMLRewriter !== 'undefined') {
          const meta: Meta = propiedad
            ? { ...metaPropiedad(propiedad), imagen: propiedad.fotos[0] }
            : esDetalle
              ? { title: 'Propiedad no disponible | Inmo Astudillo', description: 'Esta propiedad ya no está publicada.', canonical: `${SITIO}/propiedades`, robots: 'noindex' }
              : META_PAGINAS[pathname] || META_PAGINAS['/'];
          const imagen = SITIO + (meta.imagen || '/og-image.jpg');
          const rewriter = new HTMLRewriter()
            .on('title', {
              element(e: any) {
                e.setInnerContent(meta.title);
              },
            })
            .on('meta[name="description"]', {
              element(e: any) {
                e.setAttribute('content', meta.description);
              },
            })
            .on('link[rel="canonical"]', {
              element(e: any) {
                e.setAttribute('href', meta.canonical);
              },
            })
            .on('link[rel="alternate"][hreflang]', {
              element(e: any) {
                e.setAttribute('href', meta.canonical);
              },
            })
            .on('meta[property="og:image"], meta[name="twitter:image"]', {
              element(e: any) {
                e.setAttribute('content', imagen);
              },
            })
            .on('meta[property="og:title"]', {
              element(e: any) {
                e.setAttribute('content', meta.title);
              },
            })
            .on('meta[property="og:description"]', {
              element(e: any) {
                e.setAttribute('content', meta.description);
              },
            })
            .on('meta[property="og:url"]', {
              element(e: any) {
                e.setAttribute('content', meta.canonical);
              },
            })
            .on('meta[name="twitter:title"]', {
              element(e: any) {
                e.setAttribute('content', meta.title);
              },
            })
            .on('meta[name="twitter:description"]', {
              element(e: any) {
                e.setAttribute('content', meta.description);
              },
            });

          if (meta.robots) {
            rewriter.on('meta[name="robots"]', {
              element(e: any) {
                e.setAttribute('content', meta.robots);
              },
            });
          }

          if (propiedad) {
            const p = propiedad;
            rewriter
              .on('meta[property="og:image:alt"]', {
                element(e: any) {
                  e.setAttribute('content', p.titulo);
                },
              })
              .on('head', {
                element(e: any) {
                  e.append(jsonLdPropiedad(p), { html: true });
                },
              })
              .on('div#root', {
                element(e: any) {
                  e.setInnerContent(htmlPropiedad(p), { html: true });
                },
              });
          }

          const transformed = rewriter.transform(response);
          const headers = new Headers(transformed.headers);
          headers.set('X-Content-Type-Options', 'nosniff');
          headers.set('X-Frame-Options', 'SAMEORIGIN');
          headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
          headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
          if (esDetalle) headers.delete('ETag');
          return new Response(transformed.body, {
            status: esDetalle && !propiedad ? 404 : transformed.status,
            headers,
          });
        }

        return response;
      }

      if (metodo !== 'GET' && metodo !== 'HEAD') {
        const origen = request.headers.get('Origin');
        if (origen && new URL(origen).host !== url.host) return json({ error: 'Origen no permitido' }, 403);
      }

      if (pathname === '/api/login' && metodo === 'POST') return await login(request, env);
      if (pathname === '/api/logout' && metodo === 'POST') return json({ ok: true }, 200, { 'Set-Cookie': cookie('', 0) });
      if (pathname === '/api/sesion' && metodo === 'GET') return json({ admin: await esAdmin(request, env) });
      if (pathname === '/api/propiedades' && metodo === 'GET') return await listar(env);

      if (pathname === '/api/propiedades' && metodo === 'POST') {
        if (!(await esAdmin(request, env))) return json({ error: 'No autorizado' }, 401);
        return await crear(request, env);
      }

      const del = pathname.match(/^\/api\/propiedades\/([a-f0-9-]{36})$/);
      if (del && metodo === 'PUT') {
        if (!(await esAdmin(request, env))) return json({ error: 'No autorizado' }, 401);
        return await editar(del[1], request, env);
      }
      if (del && metodo === 'DELETE') {
        if (!(await esAdmin(request, env))) return json({ error: 'No autorizado' }, 401);
        return await eliminar(del[1], env);
      }

      const f = pathname.match(/^\/api\/fotos\/([a-f0-9-]{36}\.(?:webp|jpg|png))$/);
      if (f && (metodo === 'GET' || metodo === 'HEAD')) return await foto(f[1], env);

      return json({ error: 'No encontrado' }, 404);
    } catch (e) {
      console.error(e);
      return json({ error: 'Error interno del servidor' }, 500);
    }
  },
};
