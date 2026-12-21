// Utilidades compartidas: leer registros de Redis y enviar avisos con Brevo.
function redisConfig() {
  return {
    url: process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL,
    token: process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN,
  };
}

async function redis(command) {
  const { url, token } = redisConfig();
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
  });
  if (!res.ok) throw new Error(`Redis ${res.status}`);
  const data = await res.json();
  return data.result;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

async function obtenerDestinatarios() {
  const raw = await redis(['LRANGE', 'cm:leads', '0', '999']);
  const vistos = new Set();
  const lista = [];
  for (const item of raw || []) {
    let lead;
    try { lead = JSON.parse(item); } catch { continue; }
    const correo = String(lead.correo || lead.contacto || '').trim().toLowerCase();
    if (!EMAIL_RE.test(correo) || vistos.has(correo)) continue;
    vistos.add(correo);
    lista.push({ correo, nombre: lead.nombre || '', iglesia: lead.iglesia || '' });
  }
  // Copia siempre para Elvis, aunque no esté en la lista de registrados.
  const propio = String(process.env.BREVO_SENDER_EMAIL || '').trim().toLowerCase();
  if (propio && EMAIL_RE.test(propio) && !vistos.has(propio)) {
    lista.push({ correo: propio, nombre: 'Elvis Santana', iglesia: '' });
  }
  return lista;
}

function plantilla(version, notas) {
  const notasHtml = notas
    ? `<p style="color:#3d4460;font-size:15.5px;line-height:1.65;white-space:pre-line">${notas}</p>`
    : '';
  return `<!DOCTYPE html><html lang="es"><body style="margin:0;background:#faf8f4;font-family:Arial,Helvetica,sans-serif">
  <div style="max-width:560px;margin:0 auto;padding:36px 24px">
    <p style="color:#c98f1b;font-weight:bold;letter-spacing:.08em;font-size:12px;text-transform:uppercase;margin:0 0 10px">ChurchMedia · Nueva versión</p>
    <h1 style="color:#141a2e;font-size:27px;margin:0 0 14px">Ya está disponible ChurchMedia ${version}</h1>
    <p style="color:#3d4460;font-size:15.5px;line-height:1.65">Dios te bendiga. Publicamos una nueva versión de ChurchMedia, el programa gratuito para proyectar las letras y la Biblia en el culto.</p>
    ${notasHtml}
    <p style="margin:28px 0"><a href="https://churchmediard.vercel.app" style="background:#c98f1b;color:#fff;text-decoration:none;font-weight:bold;padding:14px 28px;border-radius:999px;display:inline-block">Descargar la nueva versión</a></p>
    <p style="color:#6b718c;font-size:13.5px;line-height:1.6">Recibes este correo porque descargaste ChurchMedia y dejaste tu correo para avisarte de nuevas versiones. Si no quieres recibir más avisos, responde a este correo con la palabra BAJA y te quitamos de la lista.</p>
  </div></body></html>`;
}

async function enviarAviso({ version, notas, destinatarios }) {
  const apiKey = process.env.BREVO_API_KEY;
  const senderEmail = process.env.BREVO_SENDER_EMAIL;
  if (!apiKey || !senderEmail) throw new Error('Brevo no configurado');
  let enviados = 0;
  const errores = [];
  for (const d of destinatarios) {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': apiKey, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: 'ChurchMedia', email: senderEmail },
        to: [{ email: d.correo, name: d.nombre || undefined }],
        subject: `Nueva versión de ChurchMedia ${version} disponible`,
        htmlContent: plantilla(version, notas),
      }),
    });
    if (res.ok) enviados += 1;
    else errores.push(d.correo);
  }
  return { enviados, errores };
}

module.exports = { redis, obtenerDestinatarios, enviarAviso, EMAIL_RE };
