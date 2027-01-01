const ALLOWED_ORDER_STATUSES = new Set([
  'awaiting_payment',
  'payment_received',
  'purchasing',
  'received_at_us_facility',
  'preparing_shipment',
  'shipped',
  'delivered',
  'on_hold',
  'cancelled'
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
    return await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      publicKey,
      decodeBase64Url(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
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
  if (status && !ALLOWED_ORDER_STATUSES.has(status))
    return json({ error: 'Invalid order status filter.' }, 400)

  let sql = `SELECT
    id, order_number, request_id, quote_id, request_reference,
    customer_name, customer_email, customer_phone, delivery_city,
    product_url, retailer, quantity,
    product_price_usd, sales_tax_usd, domestic_shipping_usd,
    international_shipping_usd, exchange_rate, exchange_rate_source,
    exchange_rate_date, customs_bdt, customs_is_estimate,
    service_fee_usd, service_fee_bdt, usd_subtotal, total_bdt,
    order_status, payment_status, accepted_at, created_at, updated_at
    FROM orders`
  const conditions = []
  const values = []

  if (status) {
    conditions.push('order_status = ?')
    values.push(status)
  }
  if (search) {
    conditions.push(`(
      order_number LIKE ? OR request_reference LIKE ? OR
      customer_name LIKE ? OR customer_email LIKE ? OR
      product_url LIKE ? OR retailer LIKE ?
    )`)
    const term = `%${search}%`
    values.push(term, term, term, term, term, term)
  }
  if (conditions.length) sql += ` WHERE ${conditions.join(' AND ')}`
  sql += ' ORDER BY created_at DESC LIMIT 200'

  try {
    const result = await env.DB.prepare(sql).bind(...values).all()
    return json({ ok: true, orders: result.results || [] })
  } catch (error) {
    console.error('Admin orders query failed:', error)
    return json({ error: 'Could not load orders.' }, 500)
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

  const id = String(body.id || '').trim().slice(0, 80)
  const status = String(body.status || '').trim()
  if (!id || !ALLOWED_ORDER_STATUSES.has(status))
    return json({ error: 'A valid order ID and status are required.' }, 400)

  try {
    const result = await env.DB.prepare(
      `UPDATE orders
       SET order_status = ?,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ?`
    )
      .bind(status, id)
      .run()

    if (!result.meta?.changes) return json({ error: 'Order not found.' }, 404)
    return json({ ok: true, id, status })
  } catch (error) {
    console.error('Admin order update failed:', error)
    return json({ error: 'Could not update the order.' }, 500)
  }
}
