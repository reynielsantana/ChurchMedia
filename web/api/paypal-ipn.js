// IPN de PayPal: cuando entra una ofrenda de apoyo de US$25 o más, genera el
// código de activación de «Detectar letras» y lo envía por correo al donante.
//
// Variables de entorno:
// - LICENSE_PRIVATE_KEY: clave privada Ed25519 (PEM) para firmar códigos.
// - PAYPAL_SANDBOX: '1' para verificar contra el sandbox de PayPal (pruebas).
// - PAYPAL_RECEIVER_EMAIL (opcional): si está definida, solo se aceptan pagos
//   cuyo receiver_email/business coincida con ese correo.
// - BREVO_API_KEY / BREVO_SENDER_EMAIL y Redis (KV_* o UPSTASH_*): ya existen.
const { redis, EMAIL_RE } = require('./_correo');
const { generarCodigo, enviarCodigo } = require('./_licencia');

const MONTO_MINIMO = 25;

// Se necesita el cuerpo crudo para devolverlo a PayPal en la verificación.
module.exports.config = { api: { bodyParser: false } };

function leerCuerpo(req) {
  return new Promise((resolve, reject) => {
    const trozos = [];
    req.on('data', (trozo) => trozos.push(trozo));
    req.on('end', () => resolve(Buffer.concat(trozos).toString('utf8')));
    req.on('error', reject);
  });
}

async function verificarConPayPal(cuerpoCrudo) {
  const sandbox = process.env.PAYPAL_SANDBOX === '1' || process.env.PAYPAL_SANDBOX === 'true';
  const url = sandbox
    ? 'https://ipnpb.sandbox.paypal.com/cgi-bin/webscr'
    : 'https://ipnpb.paypal.com/cgi-bin/webscr';
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `cmd=_notify-validate&${cuerpoCrudo}`,
  });
  const texto = (await res.text()).trim();
  return texto === 'VERIFIED';
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });

  let cuerpoCrudo;
  try {
    cuerpoCrudo = await leerCuerpo(req);
  } catch {
    return res.status(400).json({ ok: false });
  }
  const params = new URLSearchParams(cuerpoCrudo);
  const txnId = params.get('txn_id') || '';

  try {
    const verificado = await verificarConPayPal(cuerpoCrudo);
    if (!verificado) {
      console.error('IPN rechazado: PayPal no lo verificó', { txnId });
      return res.status(200).json({ ok: true, ignorado: 'no-verificado' });
    }

    const estado = params.get('payment_status') || '';
    const moneda = params.get('mc_currency') || '';
    const monto = Number(params.get('mc_gross') || '0');
    const correo = String(params.get('payer_email') || '').trim().toLowerCase();
    const receptor = String(params.get('receiver_email') || params.get('business') || '').trim().toLowerCase();
    const receptorEsperado = String(process.env.PAYPAL_RECEIVER_EMAIL || '').trim().toLowerCase();

    if (estado !== 'Completed') {
      return res.status(200).json({ ok: true, ignorado: `estado-${estado || 'desconocido'}` });
    }
    if (receptorEsperado && receptor !== receptorEsperado) {
      console.error('IPN ignorado: receptor distinto al esperado', { txnId });
      return res.status(200).json({ ok: true, ignorado: 'receptor' });
    }
    if (moneda !== 'USD' || !(monto >= MONTO_MINIMO)) {
      // Ofrenda menor al mínimo: se agradece igual, pero no genera código.
      return res.status(200).json({ ok: true, ignorado: 'monto' });
    }
    if (!txnId || !EMAIL_RE.test(correo)) {
      console.error('IPN ignorado: falta txn_id o correo válido', { txnId });
      return res.status(200).json({ ok: true, ignorado: 'datos' });
    }

    // Idempotencia: un mismo pago no genera dos códigos ni dos correos.
    const clave = `cm:licencia:txn:${txnId}`;
    const existente = await redis(['GET', clave]);
    if (existente) return res.status(200).json({ ok: true, duplicado: true });

    const codigo = generarCodigo(correo);
    const guardado = await redis(['SET', clave, JSON.stringify({ correo, codigo, monto, fecha: new Date().toISOString() }), 'NX']);
    if (!guardado) return res.status(200).json({ ok: true, duplicado: true });

    try {
      await enviarCodigo({ correo, codigo });
    } catch (err) {
      // Si el correo falla, se libera el pago para que PayPal reintente el IPN.
      await redis(['DEL', clave]).catch(() => {});
      throw err;
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('Error procesando IPN de PayPal', { txnId, mensaje: err && err.message });
    // 500 para que PayPal reintente; los casos ignorados ya respondieron 200.
    return res.status(500).json({ ok: false });
  }
};
