// Phase 02 scaffold only. Authentication and private data routes belong to phase 04+.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
    if (request.method !== 'GET' || url.pathname !== '/health') {
      return new Response(JSON.stringify({ error: 'Not found' }), { status: 404, headers });
    }
    try {
      await env.DB.prepare('SELECT 1 AS ok').first();
      return new Response(JSON.stringify({ ok: true }), { headers });
    } catch {
      return new Response(JSON.stringify({ ok: false }), { status: 503, headers });
    }
  }
};
