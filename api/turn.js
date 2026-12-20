// ================= TURN CREDENTIALS (Vercel function: GET /api/turn) =================
// Hands the game short-lived TURN relay credentials from Cloudflare Realtime TURN, so the TURN
// key's secret never reaches the browser. Two players use the relay only when WebRTC can't connect
// them directly (strict NAT, firewalls); everyone else stays peer-to-peer.
// Vercel environment variables (Project → Settings → Environment Variables, or `vercel env add`):
//   CF_TURN_KEY_ID      the TURN key's id
//   CF_TURN_KEY_SECRET  the TURN key's secret (the "API token" shown once when the key is created)
// Without them this answers 404 and the game falls back to direct connections only.
const TTL = 6 * 3600;           // seconds a credential stays valid (Cloudflare allows up to 48 h)

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const id = process.env.CF_TURN_KEY_ID, secret = process.env.CF_TURN_KEY_SECRET;
  if (!id || !secret) return res.status(404).json({ error: 'TURN is not configured' });
  // browsers say where a request comes from: only hand credentials to the game's own pages.
  // (A script can fake this header; it only keeps other websites from using our relay.)
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin') return res.status(403).json({ error: 'forbidden' });
  try {
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(id)}/credentials/generate-ice-servers`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: TTL }),
    });
    if (!r.ok) return res.status(502).json({ error: `TURN provider answered ${r.status}` });
    const { iceServers } = await r.json();
    // keep only what WebRTC needs; drop port 53 URLs, which browsers refuse
    const servers = [].concat(iceServers || []).map(s => ({ ...s, urls: [].concat(s.urls).filter(u => !/:53\b/.test(u)) })).filter(s => s.urls.length);
    return res.status(200).json({ iceServers: servers, ttl: TTL });
  } catch (e) {
    return res.status(502).json({ error: 'TURN provider unreachable' });
  }
}
