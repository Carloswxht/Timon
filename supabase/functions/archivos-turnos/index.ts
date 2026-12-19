// =====================================================================
// Turnos · Edge Function «archivos-turnos» (v0.18, 19 dic 2026)
// ---------------------------------------------------------------------
// Única puerta para subir archivos al almacén «turnos» de autonomialab-db, igual que «archivos-suelos» de SueloPro.
// La web nunca sube directamente: manda aquí el archivo y esta función, con la clave secreta que solo existe
// dentro de Supabase:
//   1. comprueba de quién es la sesión (cabecera Authorization) y pregunta a la base si puede subir ese tipo
//      de archivo (public.archivo_permiso_turnos: hoy solo el dueño, el icono de la app);
//   2. comprueba que el archivo es de verdad un PNG cuadrado de 512 px (la web lo prepara así);
//   3. lo guarda con un nombre al azar (nunca se pisa uno anterior) y devuelve su dirección pública.
// La web guarda después esa dirección con public.guardar_icono_turnos.
//
// Petición: POST con el archivo en crudo como cuerpo y estas cabeceras:
//   x-tipo: icono
//   Content-Type: image/png
//   Authorization: Bearer <sesión de Supabase>
// Respuesta: { url }  ·  o { codigo } con el error (SESION_CADUCADA, SIN_PERMISO, ARCHIVO_NO_VALIDO…)
//
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los pone Supabase solo.
// Desplegar con verify_jwt = false: la sesión se comprueba aquí mismo.
// =====================================================================

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type, apikey, authorization, x-client-info, x-tipo',
  'Access-Control-Max-Age': '86400',
};
const MAX_BYTES = 1024 * 1024; // 1 MB (la web manda un PNG de 512 px, que pesa mucho menos)
const BUCKET = 'turnos';

const TIPOS: Record<string, { carpeta: string; mimes: string[]; lado?: number }> = {
  icono: { carpeta: 'iconos', mimes: ['image/png'], lado: 512 },
};

function respuesta(status: number, cuerpo: unknown) {
  return new Response(JSON.stringify(cuerpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}
function fallo(codigo: string, status = 400) { return respuesta(status, { codigo }); }

// ¿Es un PNG? Y, si se pide, ¿mide lado × lado? (ancho y alto están en la cabecera IHDR, bytes 16–23)
function esPng(b: Uint8Array, lado?: number): boolean {
  if (b.length < 24) return false;
  if (!(b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47)) return false;
  if (!lado) return true;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return v.getUint32(16) === lado && v.getUint32(20) === lado;
}

// De quién es la sesión que manda la web (o '' si no hay o no vale).
async function quien(req: Request, url: string, clave: string): Promise<string> {
  const m = (req.headers.get('authorization') || '').match(/^Bearer\s+(\S+)$/i);
  if (!m || m[1] === clave || m[1].startsWith('sb_')) return '';
  try {
    const r = await fetch(url + '/auth/v1/user', { headers: { apikey: clave, Authorization: 'Bearer ' + m[1] } });
    if (!r.ok) return '';
    const u = await r.json();
    return u && typeof u.id === 'string' && /^[0-9a-f-]{36}$/.test(u.id) ? u.id : '';
  } catch (_) {
    return '';
  }
}

async function permiso(url: string, clave: string, auth: string, tipo: string): Promise<number> {
  const r = await fetch(url + '/rest/v1/rpc/archivo_permiso_turnos', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: clave, Authorization: 'Bearer ' + clave },
    body: JSON.stringify({ p_auth: auth, p_tipo: tipo }),
  });
  const texto = await r.text();
  if (!r.ok) {
    let codigo = 'ERROR_SERVIDOR';
    try { const m = String(JSON.parse(texto).message || ''); if (/^[A-Z_]+$/.test(m)) codigo = m; } catch (_) { /* sin JSON */ }
    if (codigo === 'ERROR_SERVIDOR') console.error('archivo_permiso_turnos', r.status, texto);
    throw new Error(codigo);
  }
  return Number(JSON.parse(texto));
}

function azar() {
  const b = new Uint8Array(12);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export async function atender(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return fallo('METODO', 405);

  const url = Deno.env.get('SUPABASE_URL');
  const clave = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !clave) { console.error('Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY'); return fallo('ERROR_SERVIDOR', 500); }

  const tipo = (req.headers.get('x-tipo') || '').trim();
  const def = TIPOS[tipo];
  if (!def) return fallo('FALTAN_DATOS');
  const mime = (req.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!def.mimes.includes(mime)) return fallo('ARCHIVO_NO_VALIDO');

  const largo = Number(req.headers.get('content-length') || '0');
  if (largo > MAX_BYTES) return fallo('ARCHIVO_GRANDE', 413);
  let bytes: Uint8Array;
  try { bytes = new Uint8Array(await req.arrayBuffer()); } catch (_) { return fallo('FALTAN_DATOS'); }
  if (bytes.length > MAX_BYTES) return fallo('ARCHIVO_GRANDE', 413);
  if (!esPng(bytes, def.lado)) return fallo('ARCHIVO_NO_VALIDO');

  const auth = await quien(req, url, clave);
  if (!auth) return fallo('SESION_CADUCADA', 401);

  try {
    const negocio = await permiso(url, clave, auth, tipo);
    const ruta = `${def.carpeta}/${negocio}-${azar()}.png`;
    const r = await fetch(`${url}/storage/v1/object/${BUCKET}/${ruta}`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + clave, apikey: clave, 'Content-Type': mime, 'Cache-Control': '31536000', 'x-upsert': 'false' },
      body: bytes,
    });
    if (!r.ok) { console.error('Storage', r.status, await r.text()); return fallo('ERROR_SERVIDOR', 500); }
    return respuesta(200, { url: `${url}/storage/v1/object/public/${BUCKET}/${ruta}` });
  } catch (e) {
    const codigo = e instanceof Error ? e.message : 'ERROR_SERVIDOR';
    return fallo(codigo, codigo === 'ERROR_SERVIDOR' ? 500 : (codigo === 'SESION_CADUCADA' ? 401 : 403));
  }
}

Deno.serve(atender);
