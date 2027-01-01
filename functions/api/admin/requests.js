const ALLOWED_STATUSES = new Set([
  'new',
  'reviewing',
  'quoted',
  'accepted',
  'declined',
  'closed'
])

function json (data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    }
  })
}

function decodeBase64Url (value) {
  const padded =
    value.replace(/-/g, '+').replace(/_/g, '/') +
    '='.repeat((4 - (value.length % 4)) % 4)
  return Uint8Array.from(atob(padded), c => c.charCodeAt(0))
}

async function verifyAccess (request, env) {
  const teamDomain = String(env.CF_ACCESS_TEAM_DOMAIN || '').replace(/\/$/, '')
  const audience = String(env.CF_ACCESS_AUD || '')
  if (!teamDomain || !audience) return false

  const token =
    request.headers.get('Cf-Access-Jwt-Assertion') ||
    (request.headers.get('Cookie') || '')
      .split(';')
      .map(v => v.trim())
      .find(v => v.startsWith('CF_Authorization='))
      ?.slice('CF_Authorization='.length)
  if (!token) return false

  try {
    const parts = token.split('.')
    if (parts.length !== 3) return false
    const header = JSON.parse(
      new TextDecoder().decode(decodeBase64Url(parts[0]))
    )
    const claims = JSON.parse(
      new TextDecoder().decode(decodeBase64Url(parts[1]))
    )
    if (header.alg !== 'RS256' || claims.iss !== teamDomain) return false
    if (!Array.isArray(claims.aud) || !claims.aud.includes(audience))
      return false
    if (
      !Number.isFinite(claims.exp) ||
      claims.exp <= Math.floor(Date.now() / 1000)
    )
      return false

    const keyResponse = await fetch(`${teamDomain}/cdn-cgi/access/certs`, {
      cf: { cacheTtl: 300, cacheEverything: true }
    })
    if (!keyResponse.ok) return false
    const keySet = await keyResponse.json()
    const jwk = keySet.keys?.find(
      key => key.kid === header.kid && key.kty === 'RSA'
    )
    if (!jwk) return false
    const publicKey = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    )
    const data = new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
    return await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      publicKey,
      decodeBase64Url(parts[2]),
      data
    )
  } catch {
    return false
  }
}

async function authorize (request, env) {
  if (!(await verifyAccess(request, env)))
    return json(
      { error: 'Unauthorized. Sign in through Jasam admin access.' },
      401
    )
  if (!env.DB)
    return json({ error: 'Database binding DB is not configured.' }, 503)
  return null
}

export async function onRequestGet ({ request, env }) {
  const denied = await authorize(request, env)
  if (denied) return denied

  const url = new URL(request.url)
  const status = (url.searchParams.get('status') || '').trim()
  const search = (url.searchParams.get('q') || '').trim().slice(0, 120)
  if (status && !ALLOWED_STATUSES.has(status))
    return json({ error: 'Invalid status filter.' }, 400)

  let sql = `SELECT id, reference, product_url, quantity, retailer, customer_name, customer_email, phone, delivery_city, details, status, created_at, updated_at FROM product_requests`
  const conditions = []
  const values = []
  if (status) {
    conditions.push('status = ?')
    values.push(status)
  }
  if (search) {
    conditions.push(
      '(reference LIKE ? OR customer_name LIKE ? OR customer_email LIKE ? OR product_url LIKE ?)'
    )
    const term = `%${search}%`
    values.push(term, term, term, term)
  }
  if (conditions.length) sql += ` WHERE ${conditions.join(' AND ')}`
  sql += ' ORDER BY created_at DESC LIMIT 100'

  try {
    const result = await env.DB.prepare(sql)
      .bind(...values)
      .all()
    return json({ ok: true, requests: result.results || [] })
  } catch {
    return json({ error: 'Could not load product requests.' }, 500)
  }
}

export async function onRequestPost ({ request, env }) {
  const denied = await authorize(request, env)
  if (denied) return denied

  let body
  try {
    body = await request.json()
  } catch {
    return json({ error: 'Invalid request body.' }, 400)
  }
  const id = String(body.id || '')
    .trim()
    .slice(0, 80)
  const status = String(body.status || '').trim()
  if (!id || !ALLOWED_STATUSES.has(status))
    return json({ error: 'A valid request ID and status are required.' }, 400)

  try {
    const result = await env.DB.prepare(
      `UPDATE product_requests SET status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`
    )
      .bind(status, id)
      .run()
    if (!result.meta?.changes) return json({ error: 'Request not found.' }, 404)
    return json({ ok: true, id, status })
  } catch {
    return json({ error: 'Could not update the request.' }, 500)
  }
}
