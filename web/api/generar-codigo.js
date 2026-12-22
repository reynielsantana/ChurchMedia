// Generador manual de códigos de activación para Elvis (flujo por WhatsApp):
// dado el correo de quien dio su ofrenda, devuelve un código firmado de
// «Detectar letras» para pasárselo. Protegido con la contraseña del panel,
// igual que web/api/aviso.js.
const { EMAIL_RE } = require('./_correo');
const { generarCodigo } = require('./_licencia');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  const password = req.headers['x-panel-password'] || '';
  if (!process.env.PANEL_PASSWORD || password !== process.env.PANEL_PASSWORD) {
    return res.status(401).json({ ok: false, error: 'Contraseña incorrecta' });
  }
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const correo = String(body.correo || '').trim().toLowerCase();
  if (!EMAIL_RE.test(correo)) return res.status(400).json({ ok: false, error: 'Correo inválido' });

  try {
    const codigo = generarCodigo(correo);
    return res.status(200).json({ ok: true, correo, codigo });
  } catch (err) {
    console.error('Error generando código manual', { mensaje: err && err.message });
    return res.status(500).json({ ok: false, error: 'No se pudo generar el código' });
  }
};
