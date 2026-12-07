// midas.zoosh.tech: static site from public/, and /api/* forwarded to the MIDAS dashboard API.
// The API runs on the Oracle VM. In production the Worker reaches it through Workers VPC (binding API) over a
// Cloudflare Tunnel, so it has no public hostname. It also answers 404 to anything without X-Proxy-Secret. Same origin for the site and the API
// keeps the SameSite=Strict session cookie working with no CORS.
const HOP = ['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'host', 'x-proxy-secret']

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request)
    if (!(env.API || env.API_ORIGIN) || !env.PROXY_SECRET) return json(503, 'The dashboard API is not connected yet.')
    const headers = new Headers(request.headers)
    for (const h of HOP) headers.delete(h)
    headers.set('X-Proxy-Secret', env.PROXY_SECRET)
    headers.set('X-Forwarded-For', request.headers.get('cf-connecting-ip') || '')
    const init = { method: request.method, headers, redirect: 'manual' }
    if (!['GET', 'HEAD'].includes(request.method)) init.body = request.body
    try {
      const target = (env.API ? 'http://api:8787' : env.API_ORIGIN) + url.pathname + url.search
      return await (env.API ? env.API.fetch(target, init) : fetch(target, init))
    } catch {
      return json(502, 'The dashboard API cannot be reached.')
    }
  },
}

const json = (status, error) =>
  new Response(JSON.stringify({ error }), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  })
