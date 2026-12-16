/* ─────────────────────────────────────────────────────────────────────────────
   PHC Pediatric Dose Calculator — visitor count
   Deploy at:  api/count.js        (a Vercel serverless function)

   Keeps one integer in Upstash Redis and hands it back to the page.
   Called two ways by the tool:
      /api/count?hit=1   a browser seen for the first time — add one, return the total
      /api/count         a return visit — return the total, change nothing

   The count starts at zero. Nothing here seeds it, caps it or resets it: Redis INCR
   is a 64-bit integer, so it climbs without an end this tool will ever reach.

   No npm package and no build step: it talks to Upstash over its REST API with the
   fetch already in the runtime. CommonJS on purpose — a bare api/*.js file with no
   package.json beside it is read as CommonJS by older Node runtimes, and "export
   default" would be a syntax error there. module.exports works on every version.

   Environment variables are injected automatically when an Upstash Redis store is
   attached to the project in Vercel. Both naming schemes are accepted, because
   Vercel has used KV_* for its own integration and UPSTASH_* for the marketplace one.
   ───────────────────────────────────────────────────────────────────────────── */

const KEY = 'phc_dose_calculator_visitors';

module.exports = async function handler(req, res) {
  const base  = process.env.KV_REST_API_URL   || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

  /* The page hides its badge on any reply that is not a clean number, so a project
     without a store attached shows nothing at all. This message is for you, in the
     Vercel logs — the clinician never sees it. */
  if (!base || !token) {
    return res.status(503).json({
      error: 'No Redis store attached. Add an Upstash Redis integration to this project in Vercel.'
    });
  }

  /* req.query is normally populated by the runtime; parse the URL as a fallback so
     the function behaves the same however it is invoked. */
  let hit = false;
  try {
    if (req.query && typeof req.query.hit !== 'undefined') hit = String(req.query.hit) === '1';
    else hit = /[?&]hit=1(&|$)/.test(req.url || '');
  } catch (e) { hit = false; }

  const command = hit ? 'incr' : 'get';

  try {
    const r = await fetch(base + '/' + command + '/' + KEY, {
      headers: { Authorization: 'Bearer ' + token }
    });
    if (!r.ok) {
      return res.status(502).json({ error: 'Upstash returned ' + r.status });
    }

    const body = await r.json();
    /* GET on a key that does not exist yet returns null — that is a count of zero,
       which is the honest number before the first visitor arrives. */
    const n = Number(body && body.result);
    const count = Number.isFinite(n) && n >= 0 ? n : 0;

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    res.setHeader('CDN-Cache-Control', 'no-store');
    return res.status(200).json({ count: count });
  } catch (e) {
    return res.status(502).json({ error: 'Could not reach the store' });
  }
};
