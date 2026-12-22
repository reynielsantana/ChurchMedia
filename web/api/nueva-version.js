// Webhook de GitHub: al publicar una versión, avisa por correo a los registrados.
const crypto = require('crypto');
const { obtenerDestinatarios, enviarAviso } = require('./_correo');

function leerCrudo(req) {
  return new Promise((resolve, reject) => {
    const partes = [];
    req.on('data', (c) => partes.push(c));
    req.on('end', () => resolve(Buffer.concat(partes)));
    req.on('error', reject);
  });
}

async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });

  const crudo = await leerCrudo(req);
  const firma = req.headers['x-hub-signature-256'] || '';
  const secreto = process.env.CM_WEBHOOK_SECRET || '';
  const esperada = 'sha256=' + crypto.createHmac('sha256', secreto).update(crudo).digest('hex');
  if (!secreto || firma.length !== esperada.length ||
      !crypto.timingSafeEqual(Buffer.from(firma), Buffer.from(esperada))) {
    return res.status(401).json({ ok: false, error: 'Firma inválida' });
  }

  const evento = req.headers['x-github-event'];
  let body = {};
  try { body = JSON.parse(crudo.toString('utf8')); } catch { /* cuerpo vacío */ }
  if (evento === 'ping') return res.status(200).json({ ok: true, ping: true });
  if (evento !== 'release' || body.action !== 'published') {
    return res.status(200).json({ ok: true, ignorado: true });
  }

  // Avisos por correo pausados por Elvis (2026-12-22): reactivar con CM_AVISOS_CORREO=1 en Vercel.
  if (process.env.CM_AVISOS_CORREO !== '1') {
    return res.status(200).json({ ok: true, pausado: true });
  }

  const version = (body.release && (body.release.tag_name || body.release.name)) || '';
  const notas = String((body.release && body.release.body) || '')
    .replace(/[#>*`]/g, '').trim().slice(0, 1500);

  try {
    const destinatarios = await obtenerDestinatarios();
    if (!destinatarios.length) return res.status(200).json({ ok: true, enviados: 0 });
    const resultado = await enviarAviso({ version, notas, destinatarios });
    return res.status(200).json({ ok: true, ...resultado });
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'No se pudo enviar el aviso' });
  }
}

handler.config = { api: { bodyParser: false } };
module.exports = handler;
