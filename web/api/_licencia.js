// Códigos de activación firmados (Ed25519) para funciones de apoyo de ChurchMedia.
//
// Formato del código: CMDL-XXXX-XXXX-... en base32 (RFC 4648, sin relleno),
// agrupado de 4 en 4. El cuerpo es payload||firma, donde payload es el JSON
// {v:1, feature:'detectar-letras', email, iat} y la firma Ed25519 ocupa los
// últimos 64 bytes. La app verifica sin internet con la clave pública
// embebida (src/main/license.ts en el repo ChurchMedia-App); este formato
// debe coincidir exactamente con el verificador de la app.
//
// La clave privada vive SOLO en la variable de entorno LICENSE_PRIVATE_KEY
// de Vercel (PEM PKCS8). Nunca debe ir en el repositorio.
const crypto = require('node:crypto');

const FEATURE_DETECTAR_LETRAS = 'detectar-letras';
const PREFIJO = 'CMDL';

const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Codificar(buffer) {
  let bits = 0;
  let valor = 0;
  let salida = '';
  for (const byte of buffer) {
    valor = (valor << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      salida += ALFABETO[(valor >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) salida += ALFABETO[(valor << (5 - bits)) & 31];
  return salida;
}

function clavePrivada() {
  const pem = process.env.LICENSE_PRIVATE_KEY;
  if (!pem) {
    throw new Error('Falta la variable de entorno LICENSE_PRIVATE_KEY en Vercel');
  }
  // En Vercel el PEM puede pegarse con \n literales; se normaliza.
  return crypto.createPrivateKey(pem.replace(/\\n/g, '\n'));
}

/** Genera un código de activación firmado para el correo dado. */
function generarCodigo(email, feature = FEATURE_DETECTAR_LETRAS) {
  const payload = Buffer.from(
    JSON.stringify({ v: 1, feature, email: String(email).trim().toLowerCase(), iat: Math.floor(Date.now() / 1000) }),
    'utf8',
  );
  const firma = crypto.sign(null, payload, clavePrivada());
  const cuerpo = base32Codificar(Buffer.concat([payload, firma]));
  const grupos = cuerpo.match(/.{1,4}/g).join('-');
  return `${PREFIJO}-${grupos}`;
}

function plantillaCodigo(codigo) {
  return `<!DOCTYPE html><html lang="es"><body style="margin:0;background:#faf8f4;font-family:Arial,Helvetica,sans-serif">
  <div style="max-width:560px;margin:0 auto;padding:36px 24px">
    <p style="color:#c98f1b;font-weight:bold;letter-spacing:.08em;font-size:12px;text-transform:uppercase;margin:0 0 10px">ChurchMedia · Detectar letras</p>
    <h1 style="color:#141a2e;font-size:27px;margin:0 0 14px">¡Gracias por tu ofrenda de apoyo!</h1>
    <p style="color:#3d4460;font-size:15.5px;line-height:1.65">Dios te bendiga. Tu ofrenda ayuda a que ChurchMedia siga siendo gratuito para las iglesias. Aquí está tu código de activación de la función <strong>Detectar letras</strong>:</p>
    <p style="background:#fff;border:1px solid #e5ddc8;border-radius:12px;padding:16px;font-family:Consolas,Menlo,monospace;font-size:14px;line-height:1.7;word-break:break-all;color:#141a2e">${codigo}</p>
    <p style="color:#3d4460;font-size:15.5px;line-height:1.65">Para activarla: abre ChurchMedia, entra a <strong>Multitrack</strong>, pulsa <strong>Detectar letras</strong>, pega este código completo y pulsa <strong>Activar</strong>. Queda habilitada en esa computadora, sin necesidad de internet para usarla.</p>
    <p style="color:#6b718c;font-size:13.5px;line-height:1.6">Guarda este correo: el código es personal, asociado a tu correo. Si cambias de computadora, puedes pegarlo de nuevo. ¿Algún problema? Escríbenos por WhatsApp al +1 809-827-2959.</p>
  </div></body></html>`;
}

/** Envía el código por Brevo al donante, con copia para Elvis. */
async function enviarCodigo({ correo, codigo }) {
  const apiKey = process.env.BREVO_API_KEY;
  const senderEmail = process.env.BREVO_SENDER_EMAIL;
  if (!apiKey || !senderEmail) throw new Error('Brevo no configurado');
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': apiKey, 'Content-Type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: 'ChurchMedia', email: senderEmail },
      to: [{ email: correo }],
      cc: [{ email: 'erss0102@gmail.com', name: 'Elvis Santana' }],
      subject: 'Tu código de activación de Detectar letras en ChurchMedia',
      htmlContent: plantillaCodigo(codigo),
    }),
  });
  if (!res.ok) throw new Error(`Brevo ${res.status}`);
}

module.exports = { generarCodigo, enviarCodigo, FEATURE_DETECTAR_LETRAS };
