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
  const detailId = (url.searchParams.get('id') || '').trim().slice(0, 80)
  if (detailId) {
    try {
      const order = await env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(detailId).first()
      if (!order) return json({ error: 'Order not found.' }, 404)
      const events = await env.DB.prepare('SELECT event_type, description, created_at FROM order_events WHERE order_id = ? ORDER BY created_at DESC LIMIT 100').bind(detailId).all()
      return json({ ok: true, order, events: events.results || [] })
    } catch (error) {
      console.error('Admin order detail query failed:', error)
      return json({ error: 'Could not load order details.' }, 500)
    }
  }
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
    order_status, payment_status, accepted_at, created_at, updated_at,
    retailer_order_number, purchased_at, us_received_at, shipment_carrier,
    tracking_number, tracking_url, shipped_at, delivered_at, shipment_email_sent_at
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

function cleanText (value, max = 500) {
  return String(value ?? '').trim().slice(0, max)
}

function escapeHtml (value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c])
}

async function sendShipmentEmail (env, order) {
  if (!env.ZEPTOMAIL_TOKEN || !env.ZEPTOMAIL_FROM)
    throw new Error('ZeptoMail is not configured for this environment.')
  const token = String(env.ZEPTOMAIL_TOKEN).replace(/^Zoho-enczapikey\s+/i, '').trim()
  const tracking = order.tracking_url
    ? `<p><strong>Tracking:</strong> <a href="${escapeHtml(order.tracking_url)}">${escapeHtml(order.tracking_number || order.tracking_url)}</a></p>`
    : `<p><strong>Tracking number:</strong> ${escapeHtml(order.tracking_number || 'Not provided')}</p>`
  const response = await fetch('https://cpaas.zohocloud.ca/v1.1/email', {
    method: 'POST',
    headers: {
      Authorization: `Zoho-enczapikey ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify({
      from: { address: env.ZEPTOMAIL_FROM, name: 'Jasam Global Trading' },
      to: [{ email_address: { address: order.customer_email } }],
      ...(env.ADMIN_EMAIL ? { reply_to: [{ address: env.ADMIN_EMAIL, name: 'Jasam Global Trading' }] } : {}),
      subject: `Your Jasam order ${order.order_number} has shipped`,
      htmlbody: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#20242b;line-height:1.6"><h2>Your order is on its way</h2><p>Hello ${escapeHtml(order.customer_name)},</p><p>Your Jasam order <strong>${escapeHtml(order.order_number)}</strong> has been marked as shipped.</p><p><strong>Courier:</strong> ${escapeHtml(order.shipment_carrier || 'Not provided')}</p>${tracking}<p>Thank you for choosing Jasam Global Trading.</p></div>`,
      textbody: `Hello ${order.customer_name},\n\nYour Jasam order ${order.order_number} has been marked as shipped.\nCourier: ${order.shipment_carrier || 'Not provided'}\nTracking number: ${order.tracking_number || 'Not provided'}\nTracking URL: ${order.tracking_url || 'Not provided'}\n\nJasam Global Trading`
    })
  })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(payload.message || payload.error || 'ZeptoMail could not send the shipment email.')
}

export async function onRequestPost ({ request, env }) {
  const denied = await authorize(request, env)
  if (denied) return denied

  let body
  try { body = await request.json() } catch { return json({ error: 'Invalid request body.' }, 400) }

  const id = cleanText(body.id, 80)
  if (!id) return json({ error: 'A valid order ID is required.' }, 400)

  try {
    const existing = await env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(id).first()
    if (!existing) return json({ error: 'Order not found.' }, 404)

    if (body.action === 'send_shipment_email') {
      if (existing.order_status !== 'shipped') return json({ error: 'Set the order status to Shipped before sending this notification.' }, 400)
      if (existing.shipment_email_sent_at) return json({ error: 'A shipment email has already been sent for this order.' }, 409)
      if (!existing.tracking_number && !existing.tracking_url) return json({ error: 'Add a tracking number or tracking URL before sending the shipment email.' }, 400)
      await sendShipmentEmail(env, existing)
      await env.DB.prepare(`UPDATE orders SET shipment_email_sent_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`).bind(id).run()
      await env.DB.prepare(`INSERT INTO order_events (id, order_id, event_type, description) VALUES (?, ?, 'shipment_email_sent', 'Shipment notification email sent to customer.')`).bind(crypto.randomUUID(), id).run()
      return json({ ok: true, message: 'Shipment email sent.' })
    }

    const status = cleanText(body.status, 50)
    if (!ALLOWED_ORDER_STATUSES.has(status)) return json({ error: 'A valid order status is required.' }, 400)
    const retailerOrderNumber = cleanText(body.retailer_order_number, 120)
    const purchasedAt = cleanText(body.purchased_at, 40) || null
    const usReceivedAt = cleanText(body.us_received_at, 40) || null
    const carrier = cleanText(body.shipment_carrier, 120)
    const trackingNumber = cleanText(body.tracking_number, 160)
    const trackingUrl = cleanText(body.tracking_url, 500)
    if (trackingUrl && !/^https:\/\//i.test(trackingUrl)) return json({ error: 'Tracking URL must start with https://.' }, 400)
    const shippedAt = cleanText(body.shipped_at, 40) || null
    const deliveredAt = cleanText(body.delivered_at, 40) || null
    const note = cleanText(body.note, 2000)

    await env.DB.prepare(`UPDATE orders SET order_status = ?, retailer_order_number = ?, purchased_at = ?, us_received_at = ?, shipment_carrier = ?, tracking_number = ?, tracking_url = ?, shipped_at = ?, delivered_at = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`)
      .bind(status, retailerOrderNumber, purchasedAt, usReceivedAt, carrier, trackingNumber, trackingUrl, shippedAt, deliveredAt, id).run()

    if (status !== existing.order_status) {
      await env.DB.prepare(`INSERT INTO order_events (id, order_id, event_type, description) VALUES (?, ?, 'status_changed', ?)`)
        .bind(crypto.randomUUID(), id, `Order status changed from ${existing.order_status} to ${status}.`).run()
    }
    if (note) {
      await env.DB.prepare(`INSERT INTO order_events (id, order_id, event_type, description) VALUES (?, ?, 'internal_note', ?)`)
        .bind(crypto.randomUUID(), id, note).run()
    }
    return json({ ok: true, id, status })
  } catch (error) {
    console.error('Admin order update failed:', error)
    return json({ error: error.message || 'Could not update the order.' }, 500)
  }
}
