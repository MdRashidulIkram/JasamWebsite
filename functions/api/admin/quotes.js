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
    if (
      header.alg !== 'RS256' ||
      claims.iss !== teamDomain ||
      !Array.isArray(claims.aud) ||
      !claims.aud.includes(audience) ||
      !Number.isFinite(claims.exp) ||
      claims.exp <= Math.floor(Date.now() / 1000)
    )
      return false
    const keyResponse = await fetch(`${teamDomain}/cdn-cgi/access/certs`, {
      cf: { cacheTtl: 300, cacheEverything: true }
    })
    if (!keyResponse.ok) return false
    const keySet = await keyResponse.json()
    const jwk = keySet.keys?.find(k => k.kid === header.kid && k.kty === 'RSA')
    if (!jwk) return false
    const publicKey = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    )
    return crypto.subtle.verify(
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
function number (value, name, { min = 0, max = 100000000 } = {}) {
  if (value === undefined || value === null || String(value).trim() === '')
    throw new Error(`${name} is required.`)
  const n = Number(value)
  if (!Number.isFinite(n) || n < min || n > max)
    throw new Error(`${name} must be a number between ${min} and ${max}.`)
  return n
}
function esc (value) {
  return String(value ?? '').replace(
    /[&<>\"']/g,
    c =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[
        c
      ])
  )
}
async function sendQuoteEmail (env, requestRow, quote, customerQuoteUrl) {
  if (!env.ZEPTOMAIL_TOKEN || !env.ZEPTOMAIL_FROM)
    throw new Error(
      'ZeptoMail is not configured. The quote is saved as a draft.'
    )
  const rawToken = String(env.ZEPTOMAIL_TOKEN)
    .replace(/^Zoho-enczapikey\s+/i, '')
    .trim()
  const fmt = n =>
    Number(n).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    })
  const estimateNote = quote.customs_is_estimate
    ? 'Estimated Bangladesh customs/duties (subject to final assessment)'
    : 'Bangladesh customs/duties'
  const rows = [
    ['Product price', `$${fmt(quote.product_price_usd)}`],
    ['U.S. sales tax', `$${fmt(quote.sales_tax_usd)}`],
    ['U.S. domestic shipping', `$${fmt(quote.domestic_shipping_usd)}`],
    ['International shipping', `$${fmt(quote.international_shipping_usd)}`],
    ['USD subtotal', `$${fmt(quote.usd_subtotal)}`],
    [
      'Exchange rate',
      `৳${fmt(quote.exchange_rate)} per USD${
        quote.exchange_rate_source
          ? ` (${quote.exchange_rate_source}${
              quote.exchange_rate_date ? `, ${quote.exchange_rate_date}` : ''
            })`
          : ''
      }`
    ],
    [estimateNote, `৳${fmt(quote.customs_bdt)}`],
    [
      'Jasam service fee',
      `$${fmt(quote.service_fee_usd)} (৳${fmt(quote.service_fee_bdt)})`
    ]
  ]
  const htmlRows = rows
    .map(
      ([a, b]) =>
        `<tr><td style="padding:9px;border-bottom:1px solid #eee">${esc(
          a
        )}</td><td style="padding:9px;border-bottom:1px solid #eee;text-align:right"><strong>${esc(
          b
        )}</strong></td></tr>`
    )
    .join('')
  const site = 'https://jasamglobaltrading.com'
  const htmlbody = `<div style="font-family:Arial,sans-serif;max-width:620px;margin:auto;color:#20242b;line-height:1.6"><h2>Jasam product quotation</h2><p>Hello ${esc(
    requestRow.customer_name
  )},</p><p>Here is the quotation for your product request.</p><p style="padding:12px;background:#f3f5f7;border-radius:7px"><strong>Reference:</strong> ${esc(
    requestRow.reference
  )}<br><strong>Product:</strong> <a href="${esc(
    requestRow.product_url
  )}">View product</a><br><strong>Quantity:</strong> ${
    requestRow.quantity
  }</p><table style="width:100%;border-collapse:collapse">${htmlRows}<tr><td style="padding:13px 9px;font-size:18px"><strong>Total payable estimate</strong></td><td style="padding:13px 9px;text-align:right;font-size:20px;color:#8b641f"><strong>৳${fmt(
    quote.total_bdt
  )}</strong></td></tr></table><p><strong>Quote valid through:</strong> ${esc(
    quote.validity_date
  )}</p><p>Customs/duties are an estimate unless explicitly identified as confirmed. Final charges may be adjusted based on the assessment by Bangladesh Customs and the carrier.</p><p style="margin:24px 0"><a href="${esc(
    customerQuoteUrl
  )}" style="display:inline-block;background:#c99a43;color:#17120a;text-decoration:none;padding:13px 22px;border-radius:5px;font-weight:bold">Review and respond to your quotation</a></p><p>This quotation is not an order confirmation. Accepting it records your decision only; Jasam will confirm availability, final logistics and payment instructions before any purchase is made.</p><p>Regards,<br><strong>Jasam Global Trading</strong><br><a href="${site}">${site}</a></p></div>`
  const textbody = `Jasam product quotation\nReference: ${
    requestRow.reference
  }\nProduct: ${requestRow.product_url}\nQuantity: ${
    requestRow.quantity
  }\n\n${rows
    .map(([a, b]) => `${a}: ${b}`)
    .join('\n')}\nTotal payable estimate: BDT ${fmt(
    quote.total_bdt
  )}\nQuote valid through: ${
    quote.validity_date
  }\n\nReview and respond to your quotation: ${customerQuoteUrl}\n\nCustoms/duties are an estimate unless identified as confirmed. Final charges may change based on Bangladesh Customs/carrier assessment. Accepting records your decision only; Jasam will confirm availability, final logistics and payment instructions before purchase.`
  const response = await fetch('https://cpaas.zohocloud.ca/v1.1/email', {
    method: 'POST',
    headers: {
      Authorization: `Zoho-enczapikey ${rawToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify({
      from: { address: env.ZEPTOMAIL_FROM, name: 'Jasam Global Trading' },
      to: [{ email_address: { address: requestRow.customer_email } }],
      ...(env.ADMIN_EMAIL
        ? {
            reply_to: [
              { address: env.ADMIN_EMAIL, name: 'Jasam Global Trading' }
            ]
          }
        : {}),
      subject: `Jasam quotation – ${requestRow.reference}`,
      htmlbody,
      textbody
    })
  })
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 700)
    throw new Error(`Email provider returned ${response.status}: ${detail}`)
  }
}
export async function onRequestGet ({ request, env }) {
  const denied = await authorize(request, env)
  if (denied) return denied
  const id = new URL(request.url).searchParams.get('id') || ''
  if (!id) return json({ error: 'Request ID is required.' }, 400)
  try {
    const requestRow = await env.DB.prepare(
      'SELECT id, reference, customer_name, customer_email, product_url, quantity FROM product_requests WHERE id = ?'
    )
      .bind(id)
      .first()
    if (!requestRow) return json({ error: 'Product request not found.' }, 404)
    const quote = await env.DB.prepare(
      'SELECT * FROM quotes WHERE request_id = ?'
    )
      .bind(id)
      .first()
    return json({ ok: true, request: requestRow, quote: quote || null })
  } catch {
    return json(
      {
        error:
          'Could not load quotation. Apply migration 0002_quotes.sql first.'
      },
      500
    )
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
  const requestId = String(body.requestId || '').trim()
  const action = String(body.action || 'save')
  if (!requestId || !['save', 'send'].includes(action))
    return json({ error: 'A valid request and action are required.' }, 400)
  try {
    const requestRow = await env.DB.prepare(
      'SELECT id, reference, customer_name, customer_email, product_url, quantity FROM product_requests WHERE id = ?'
    )
      .bind(requestId)
      .first()
    if (!requestRow) return json({ error: 'Product request not found.' }, 404)
    const product = number(body.productPriceUsd, 'Product price')
    const tax = number(body.salesTaxUsd, 'U.S. sales tax')
    const domestic = number(body.domesticShippingUsd, 'Domestic shipping')
    const international = number(
      body.internationalShippingUsd,
      'International shipping'
    )
    const fx = number(body.exchangeRate, 'Exchange rate', {
      min: 0.000001,
      max: 1000000
    })
    const customs = number(body.customsBdt, 'Customs/duties')
    const fee = number(body.serviceFeeUsd ?? 10, 'Service fee', {
      min: 0,
      max: 100000
    })
    const fxSource =
      String(body.exchangeRateSource || 'Manual entry')
        .trim()
        .slice(0, 120) || 'Manual entry'
    const fxDate = String(body.exchangeRateDate || '').trim()
    if (fxDate && !/^\d{4}-\d{2}-\d{2}$/.test(fxDate))
      throw new Error('Exchange-rate date is invalid.')
    const validity = String(body.validityDate || '').trim()
    const parsedValidity = new Date(`${validity}T00:00:00Z`)
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(validity) ||
      Number.isNaN(parsedValidity.getTime()) ||
      parsedValidity.toISOString().slice(0, 10) !== validity
    )
      return json({ error: 'Enter a valid quote expiry date.' }, 400)
    const subtotal = product + tax + domestic + international
    const feeBdt = Math.round(fee * fx * 100) / 100
    const total = Math.round((subtotal * fx + customs + feeBdt) * 100) / 100
    const quote = {
      product_price_usd: product,
      sales_tax_usd: tax,
      domestic_shipping_usd: domestic,
      international_shipping_usd: international,
      exchange_rate: fx,
      exchange_rate_source: fxSource,
      exchange_rate_date: fxDate || null,
      customs_bdt: customs,
      customs_is_estimate: String(body.customsIsEstimate) === 'false' ? 0 : 1,
      service_fee_usd: fee,
      usd_subtotal: Math.round(subtotal * 100) / 100,
      service_fee_bdt: feeBdt,
      total_bdt: total,
      validity_date: validity
    }
    const existing = await env.DB.prepare(
      'SELECT id, status, sent_at FROM quotes WHERE request_id = ?'
    )
      .bind(requestId)
      .first()
    if (existing && ['accepted', 'declined'].includes(existing.status))
      return json(
        {
          error:
            'This quotation has already received a customer response and cannot be edited.'
        },
        409
      )
    const quoteId = existing?.id || crypto.randomUUID()
    if (action === 'send' && existing?.status === 'sent')
      return json(
        {
          error:
            'This quote has already been sent. Save a revised draft before sending it again.'
        },
        409
      )
    await env.DB.prepare(
      `INSERT INTO quotes (id,request_id,product_price_usd,sales_tax_usd,domestic_shipping_usd,international_shipping_usd,exchange_rate,exchange_rate_source,exchange_rate_date,customs_bdt,customs_is_estimate,service_fee_usd,usd_subtotal,service_fee_bdt,total_bdt,validity_date,status)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'draft') ON CONFLICT(request_id) DO UPDATE SET product_price_usd=excluded.product_price_usd,sales_tax_usd=excluded.sales_tax_usd,domestic_shipping_usd=excluded.domestic_shipping_usd,international_shipping_usd=excluded.international_shipping_usd,exchange_rate=excluded.exchange_rate,exchange_rate_source=excluded.exchange_rate_source,exchange_rate_date=excluded.exchange_rate_date,customs_bdt=excluded.customs_bdt,customs_is_estimate=excluded.customs_is_estimate,service_fee_usd=excluded.service_fee_usd,usd_subtotal=excluded.usd_subtotal,service_fee_bdt=excluded.service_fee_bdt,total_bdt=excluded.total_bdt,validity_date=excluded.validity_date,status='draft',sent_at=NULL,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')`
    )
      .bind(
        quoteId,
        requestId,
        quote.product_price_usd,
        quote.sales_tax_usd,
        quote.domestic_shipping_usd,
        quote.international_shipping_usd,
        quote.exchange_rate,
        quote.exchange_rate_source,
        quote.exchange_rate_date,
        quote.customs_bdt,
        quote.customs_is_estimate,
        quote.service_fee_usd,
        quote.usd_subtotal,
        quote.service_fee_bdt,
        quote.total_bdt,
        quote.validity_date
      )
      .run()
    if (action === 'save')
      return json({
        ok: true,
        status: 'draft',
        quote: { ...quote, id: quoteId }
      })
    const tokenBytes = crypto.getRandomValues(new Uint8Array(32))
    const token = Array.from(tokenBytes, b =>
      b.toString(16).padStart(2, '0')
    ).join('')
    const tokenHash = Array.from(
      new Uint8Array(
        await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
      ),
      b => b.toString(16).padStart(2, '0')
    ).join('')
    await env.DB.prepare(
      "UPDATE quotes SET public_token_hash=?, status='draft', updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE request_id=?"
    )
      .bind(tokenHash, requestId)
      .run()
    const siteUrl = String(
      env.PUBLIC_SITE_URL || 'https://staging.jasamglobaltrading.pages.dev'
    ).replace(/\/$/, '')
    const customerQuoteUrl = `${siteUrl}/quote/?token=${token}`
    await sendQuoteEmail(env, requestRow, quote, customerQuoteUrl)
    await env.DB.prepare(
      "UPDATE quotes SET status='sent', sent_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'), responded_at=NULL, response_note=NULL, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE request_id=?"
    )
      .bind(requestId)
      .run()
    await env.DB.prepare(
      "UPDATE product_requests SET status='quoted', updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?"
    )
      .bind(requestId)
      .run()
    return json({ ok: true, status: 'sent', totalBdt: total })
  } catch (error) {
    const message = error.message || 'Could not save or send quotation.'
    const inputError =
      / is required\.| must be a number between |Exchange-rate date is invalid|Enter a valid quote expiry date/.test(
        message
      )
    return json({ error: message }, inputError ? 400 : 500)
  }
}
