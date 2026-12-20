// Envío manual del aviso desde el panel (con contraseña) y correo de prueba.
const { obtenerDestinatarios, enviarAviso, EMAIL_RE } = require('./_correo');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  const password = req.headers['x-panel-password'] || '';
  if (!process.env.PANEL_PASSWORD || password !== process.env.PANEL_PASSWORD) {
    return res.status(401).json({ ok: false, error: 'Contraseña incorrecta' });
  }
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const version = String(body.version || '').trim().slice(0, 30);
  const notas = String(body.notas || '').trim().slice(0, 1500);
  if (!version) return res.status(400).json({ ok: false, error: 'Falta la versión' });

  try {
    let destinatarios;
    if (body.prueba) {
      const correo = String(body.correo || '').trim().toLowerCase();
      if (!EMAIL_RE.test(correo)) return res.status(400).json({ ok: false, error: 'Correo de prueba inválido' });
      destinatarios = [{ correo, nombre: 'Prueba' }];
    } else {
      destinatarios = await obtenerDestinatarios();
    }
    const resultado = await enviarAviso({ version, notas, destinatarios });
    return res.status(200).json({ ok: true, destinatarios: destinatarios.length, ...resultado });
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'No se pudo enviar el aviso' });
  }
};
