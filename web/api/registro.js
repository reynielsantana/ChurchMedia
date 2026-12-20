// Guarda el registro previo a la descarga en Upstash Redis (Vercel Marketplace).
function redisConfig() {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  return { url, token };
}

async function redis(command) {
  const { url, token } = redisConfig();
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
  });
  if (!res.ok) throw new Error(`Redis ${res.status}`);
  return res.json();
}

function clean(value, max) {
  return String(value || '').trim().slice(0, max);
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Método no permitido' });
  }
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});

  // Trampa anti-spam: si el campo oculto viene lleno, fingimos éxito.
  if (body.sitio_web) return res.status(200).json({ ok: true });

  const lead = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    fecha: new Date().toISOString(),
    nombre: clean(body.nombre, 90),
    iglesia: clean(body.iglesia, 110),
    funcion: clean(body.funcion, 60),
    ciudad: clean(body.ciudad, 90),
    contacto: clean(body.contacto, 90),
    correo: clean(body.correo, 90).toLowerCase(),
    fuente: clean(body.fuente, 60),
  };
  if (!lead.nombre || !lead.iglesia || !lead.funcion || !lead.fuente) {
    return res.status(400).json({ ok: false, error: 'Faltan datos obligatorios' });
  }

  try {
    await redis(['LPUSH', 'cm:leads', JSON.stringify(lead)]);
    await redis(['INCR', 'cm:descargas']);
    return res.status(200).json({ ok: true });
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'No se pudo guardar el registro' });
  }
};
