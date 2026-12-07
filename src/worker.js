// midas.zoosh.tech: static site from public/, /api/* forwarded to the MIDAS dashboard API, and /camera forwarded
// to the Camera Health Monitor's own page.
// The API runs on the Oracle VM. In production the Worker reaches it through Workers VPC (binding API) over a
// Cloudflare Tunnel, so it has no public hostname. It also answers 404 to anything without X-Proxy-Secret. Same origin for the site and the API
// keeps the SameSite=Strict session cookie working with no CORS.
const HOP = ['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'host', 'x-proxy-secret']

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.pathname === '/camera' || url.pathname.startsWith('/camera/')) return camera(request, env, url)
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request)
    if (!(env.API || env.API_ORIGIN) || !env.PROXY_SECRET) return json(503, 'The dashboard API is not connected yet.')
    try {
      return await callApi(env, url.pathname + url.search, request)
    } catch {
      return json(502, 'The dashboard API cannot be reached.')
    }
  },
}

function callApi(env, path, request) {
  const headers = new Headers(request.headers)
  for (const h of HOP) headers.delete(h)
  headers.set('X-Proxy-Secret', env.PROXY_SECRET)
  headers.set('X-Forwarded-For', request.headers.get('cf-connecting-ip') || '')
  const init = { method: request.method, headers, redirect: 'manual' }
  if (!['GET', 'HEAD'].includes(request.method)) init.body = request.body
  const target = (env.API ? 'http://api:8787' : env.API_ORIGIN) + path
  return env.API ? env.API.fetch(target, init) : fetch(target, init)
}

// ---- /camera: the Camera Health Monitor's own page -------------------------------------------------------------
// The monitor runs at the cameras' site and has no sign-in of its own, so this route adds two rules:
// only a signed-in dashboard session gets through, and only reads. Every control on that page (stop a camera,
// inject a fault, upload, settings) is a write and is refused here.
// Production reaches the monitor through Workers VPC (binding CHM) over the monitor host's Cloudflare Tunnel.
// CHM_ORIGIN is only for `wrangler dev` against a monitor on the same machine.
const CHM_READS = [
  /^\/$/,
  /^\/static\/[A-Za-z0-9._-]+$/,
  /^\/api\/state$/,
  /^\/api\/detections$/,
  /^\/api\/detections\/[A-Za-z0-9._:-]{1,64}\/(evidence|reference|frame)\.jpg$/,
  /^\/api\/cameras\/[A-Za-z0-9._:-]{1,64}\/(stream|frame\.jpg)$/,
]

// The monitor page listens on a WebSocket. Here it gets the same two message types by asking again on a timer.
const POLL_SHIM = `<script>
window.WebSocket = class {
  constructor() {
    const seen = new Map()
    const ask = async (path, each) => {
      try { const r = await fetch(path, { cache: "no-store" }); if (r.status === 401) return location.replace("/"); if (r.ok) each(await r.json()) } catch {}
    }
    const say = (type, data) => this.onmessage && this.onmessage({ data: JSON.stringify({ type, data }) })
    this.t1 = setInterval(() => ask("/camera/api/state", (s) => say("cameras", s)), 1000)
    this.t2 = setInterval(() => ask("/camera/api/detections", (list) => list.forEach((d) => {
      const now = JSON.stringify(d); if (seen.get(d.id) !== now) { seen.set(d.id, now); say("detection", d) } })), 3000)
  }
  close() { clearInterval(this.t1); clearInterval(this.t2) }
}
</script>`

async function camera(request, env, url) {
  if (!(env.CHM || env.CHM_ORIGIN)) return json(503, 'The Camera Health Monitor is not connected yet.')
  if (!(env.API || env.API_ORIGIN) || !env.PROXY_SECRET) return json(503, 'The dashboard API is not connected yet.')
  const wantsPage = (request.headers.get('accept') || '').includes('text/html')
  try {
    const me = await callApi(env, '/api/v1/me', new Request(url.origin + '/api/v1/me', { headers: { cookie: request.headers.get('cookie') || '' } }))
    if (me.status !== 200) return wantsPage ? Response.redirect(url.origin + '/', 302) : json(401, 'Sign in first.')
  } catch {
    return json(502, 'The dashboard API cannot be reached.')
  }
  const path = url.pathname.slice('/camera'.length) || '/'
  if (path === '/api/webcams') return new Response('[]', { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
  if (!['GET', 'HEAD'].includes(request.method)) return detail(403, 'View only on the website. Use the monitor at the camera site to change this.')
  if (!CHM_READS.some((re) => re.test(path))) return detail(404, 'Not available on the website.')
  let res
  try {
    const target = (env.CHM ? 'http://127.0.0.1:8000' : env.CHM_ORIGIN) + path + url.search
    const init = { method: request.method, headers: { accept: request.headers.get('accept') || '*/*' } }
    res = await (env.CHM ? env.CHM.fetch(target, init) : fetch(target, init))
  } catch {
    return json(502, 'The Camera Health Monitor cannot be reached. Its host may be off.')
  }
  const type = res.headers.get('content-type') || ''
  if (!/text\/html|javascript/.test(type)) {
    const headers = new Headers(res.headers)
    headers.set('Cache-Control', 'no-store')
    return new Response(res.body, { status: res.status, headers })
  }
  // The monitor page uses addresses from the site root. Move them under /camera.
  let text = (await res.text())
    .replaceAll('"/static/', '"/camera/static/')
    .replaceAll('"/api/', '"/camera/api/')
    .replaceAll('`/api/', '`/camera/api/')
  if (type.includes('text/html')) text = text.replace('<script src="/camera/static/app.js', POLL_SHIM + '<script src="/camera/static/app.js')
  return new Response(text, { status: res.status, headers: { 'Content-Type': type, 'Cache-Control': 'no-store' } })
}

const json = (status, error) =>
  new Response(JSON.stringify({ error }), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  })

// The monitor page reads its error text from `detail`.
const detail = (status, text) =>
  new Response(JSON.stringify({ detail: text }), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  })
