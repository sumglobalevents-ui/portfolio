export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const entries = Object.entries(body).filter(([, v]) => String(v).trim() !== '');
  if (!entries.length) return res.status(400).json({ ok: false, error: 'Empty submission' });

  // simple honeypot / rate sanity — reject absurdly large payloads
  const raw = JSON.stringify(body);
  if (raw.length > 8000) return res.status(413).json({ ok: false, error: 'Payload too large' });

  const rows = entries
    .map(([k, v]) => `<tr><td style="padding:6px 14px 6px 0;color:#636b7c;vertical-align:top;white-space:nowrap">${escapeHtml(k)}</td><td style="padding:6px 0;color:#0e1b33">${escapeHtml(String(v)).replace(/\n/g, '<br />')}</td></tr>`)
    .join('');

  const html = `<div style="font-family:-apple-system,Segoe UI,sans-serif;max-width:620px">
    <h2 style="font-weight:600;color:#0e1b33;margin:0 0 18px">새 통역 문의 · New interpreting inquiry</h2>
    <table style="border-collapse:collapse;font-size:14px">${rows}</table>
    <p style="margin-top:22px;font-size:12px;color:#8a93a3">보낸 시각 ${new Date().toISOString()}</p>
  </div>`;

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    // No provider configured yet — log and accept so the UI doesn't lie about failure.
    console.warn('[inquiry] RESEND_API_KEY missing. Payload:', body);
    return res.status(200).json({ ok: true, delivered: false, reason: 'no-provider' });
  }

  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: process.env.INQUIRY_FROM || 'Portfolio <onboarding@resend.dev>',
        to: [process.env.INQUIRY_TO || 'sumglobalevents@gmail.com'],
        reply_to: body.email || undefined,
        subject: `[문의] ${body.org || body.name || 'Portfolio inquiry'}`,
        html,
      }),
    });
    if (!r.ok) {
      const t = await r.text();
      console.error('[inquiry] provider error', r.status, t);
      return res.status(502).json({ ok: false, error: 'Mail provider rejected the request' });
    }
    return res.status(200).json({ ok: true, delivered: true });
  } catch (err) {
    console.error('[inquiry] send failed', err);
    return res.status(500).json({ ok: false, error: 'Send failed' });
  }
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
