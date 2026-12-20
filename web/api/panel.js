// Panel privado: lista registros y descargas. Requiere la contraseña del panel.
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
  const data = await res.json();
  return data.result;
}

module.exports = async (req, res) => {
  const password = req.headers['x-panel-password'] || '';
  if (!process.env.PANEL_PASSWORD || password !== process.env.PANEL_PASSWORD) {
    return res.status(401).json({ ok: false, error: 'Contraseña incorrecta' });
  }

  try {
    if (req.method === 'DELETE') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
      const id = String(body.id || '');
      const raw = await redis(['LRANGE', 'cm:leads', '0', '-1']);
      const target = (raw || []).find((item) => {
        try { return JSON.parse(item).id === id; } catch { return false; }
      });
      if (target) {
        await redis(['LREM', 'cm:leads', '1', target]);
        const actual = Number(await redis(['GET', 'cm:descargas'])) || 0;
        if (actual > 0) await redis(['DECR', 'cm:descargas']);
      }
      return res.status(200).json({ ok: true });
    }

    const raw = await redis(['LRANGE', 'cm:leads', '0', '999']);
    const leads = (raw || []).map((item) => {
      try { return JSON.parse(item); } catch { return null; }
    }).filter(Boolean);
    const descargas = Number(await redis(['GET', 'cm:descargas'])) || 0;

    let githubDescargas = null;
    try {
      const gh = await fetch('https://api.github.com/repos/reynielsantana/ChurchMedia/releases', {
        headers: { 'User-Agent': 'churchmedia-panel' },
      });
      if (gh.ok) {
        const releases = await gh.json();
        githubDescargas = releases.reduce((sum, rel) =>
          sum + (rel.assets || []).reduce((s, a) => s + (a.download_count || 0), 0), 0);
      }
    } catch { /* el panel funciona sin este dato */ }

    return res.status(200).json({ ok: true, leads, descargas, githubDescargas });
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'No se pudieron leer los datos' });
  }
};
