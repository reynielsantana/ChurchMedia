// Webhook de GitHub: al publicar una versión, avisa por correo a los registrados.
const crypto = require('crypto');
const { obtenerDestinatarios, enviarAviso } = require('./_correo');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });

  const raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {});
  const firma = req.headers['x-hub-signature-256'] || '';
  const secreto = process.env.CM_WEBHOOK_SECRET || '';
  const esperada = 'sha256=' + crypto.createHmac('sha256', secreto).update(raw).digest('hex');
  if (!secreto || firma.length !== esperada.length ||
      !crypto.timingSafeEqual(Buffer.from(firma), Buffer.from(esperada))) {
    return res.status(401).json({ ok: false, error: 'Firma inválida' });
  }

  const evento = req.headers['x-github-event'];
  const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
  if (evento === 'ping') return res.status(200).json({ ok: true, ping: true });
  if (evento !== 'release' || body.action !== 'published') {
    return res.status(200).json({ ok: true, ignorado: true });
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
};
