// フライヤー帳:TIGET のライブページから、ライブ名・日時・会場・画像を取り出して返す中継
// ・読みに行くのは https://tiget.net/events/<番号> だけ(ほかのサイトは読まない)
// ・画像は TIGET の画像置き場(cloudfront.net)のものだけ、3MB まで
// ・秘密の鍵は使わない
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const u = new URL(req.url).searchParams.get('url') || '';
  const m = u.match(/^https:\/\/tiget\.net\/events\/(\d{1,9})(?:[/?#].*)?$/);
  if (!m) return json({ error: 'bad_url' }, 400);
  const page = await fetch(`https://tiget.net/events/${m[1]}`, { headers: { 'user-agent': 'Mozilla/5.0 (flyer-cho)' } });
  if (!page.ok) return json({ error: 'not_found' }, 404);
  const html = await page.text();
  let ev: any = {};
  for (const [, raw] of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
    try {
      const d = JSON.parse(raw.replace(/[\u0000-\u001f]/g, ' '));
      const e = Array.isArray(d) ? d.find((x) => x['@type'] === 'Event') : d;
      if (e && e['@type'] === 'Event') { ev = e; break; }
    } catch { /* 次へ */ }
  }
  const meta = (p: string) => (html.match(new RegExp(`<meta[^>]+(?:property|name)="${p}"[^>]*>`)) || [''])[0].match(/content="([^"]*)"/)?.[1] || '';
  const name = ev.name || meta('twitter:title') || '';
  const performers = [ev.performer].flat().map((p: any) => p?.name || '').filter(Boolean);
  let image: string | null = null;
  const src = meta('og:image') || meta('twitter:image') || ev.image || '';
  try {
    const iu = new URL(src);
    if (iu.protocol === 'https:' && iu.hostname.endsWith('.cloudfront.net')) {
      const r = await fetch(iu);
      const buf = new Uint8Array(await r.arrayBuffer());
      if (r.ok && buf.length < 3_000_000) {
        let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
        image = `data:${r.headers.get('content-type') || 'image/jpeg'};base64,${btoa(s)}`;
      }
    }
  } catch { /* 画像なし */ }
  return json({
    name, startDate: ev.startDate || '', venue: ev.location?.name || '', description: String(ev.description || '').slice(0, 3000),
    performers, image,
  });
});
