function json (data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, private',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer'
    }
  })
}
function cleanToken (value) {
  return /^[a-f0-9]{64}$/.test(String(value || '')) ? String(value) : ''
}
async function hashToken (token) {
  const bytes = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(token)
  )
  return Array.from(new Uint8Array(bytes), b =>
    b.toString(16).padStart(2, '0')
  ).join('')
}
function dhakaToday () {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date())
  const get = type => parts.find(p => p.type === type)?.value || ''
  return `${get('year')}-${get('month')}-${get('day')}`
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
async function sendResponseEmails (env, row, decision, note, orderNumber = null) {
  if (!env.ZEPTOMAIL_TOKEN || !env.ZEPTOMAIL_FROM) return
  const rawToken = String(env.ZEPTOMAIL_TOKEN)
    .replace(/^Zoho-enczapikey\s+/i, '')
    .trim()
  const subject = `Customer ${decision} quotation – ${row.reference}`
  const fmt = Number(row.total_bdt).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })
  const safeName = esc(row.customer_name),
    safeRef = esc(row.reference),
    safeNote = esc(note || 'No additional note provided.')
  const safeOrderNumber = orderNumber ? esc(orderNumber) : ''
  const orderHtml = orderNumber
    ? `<p><strong>Order number:</strong> ${safeOrderNumber}</p><p>An order record has been created. This is not a payment receipt and does not mean the product has been purchased.</p>`
    : ''
  const orderText = orderNumber
    ? `\nOrder number: ${orderNumber}\nAn order record has been created. This is not a payment receipt and does not mean the product has been purchased.`
    : ''
  const tasks = []
  tasks.push(
    fetch('https://cpaas.zohocloud.ca/v1.1/email', {
      method: 'POST',
      headers: {
        Authorization: `Zoho-enczapikey ${rawToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify({
        from: { address: env.ZEPTOMAIL_FROM, name: 'Jasam Global Trading' },
        to: [{ email_address: { address: row.customer_email } }],
        ...(env.ADMIN_EMAIL
          ? {
              reply_to: [
                { address: env.ADMIN_EMAIL, name: 'Jasam Global Trading' }
              ]
            }
          : {}),
        subject: `Your Jasam quotation response was recorded – ${row.reference}`,
        htmlbody: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#20242b;line-height:1.6"><h2>We recorded your response</h2><p>Hello ${safeName},</p><p>Your decision to <strong>${decision}</strong> the quotation ${safeRef} has been recorded.</p>${orderHtml}<p>Jasam will contact you with any next steps.</p><p>Regards,<br><strong>Jasam Global Trading</strong></p></div>`,
        textbody: `Hello ${row.customer_name},\n\nYour decision to ${decision} quotation ${row.reference} has been recorded.${orderText}\n\nJasam will contact you with any next steps.\n\nJasam Global Trading`
      })
    })
  )
  if (env.ADMIN_EMAIL)
    tasks.push(
      fetch('https://cpaas.zohocloud.ca/v1.1/email', {
        method: 'POST',
        headers: {
          Authorization: `Zoho-enczapikey ${rawToken}`,
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify({
          from: { address: env.ZEPTOMAIL_FROM, name: 'Jasam Global Trading' },
          to: [{ email_address: { address: env.ADMIN_EMAIL } }],
          subject,
          htmlbody: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#20242b;line-height:1.6"><h2>Customer quotation response</h2><p><strong>Reference:</strong> ${safeRef}<br><strong>Customer:</strong> ${safeName}<br><strong>Email:</strong> ${esc(
            row.customer_email
          )}<br><strong>Decision:</strong> ${decision}<br><strong>Quoted total:</strong> ৳${fmt}${orderNumber ? `<br><strong>Order number:</strong> ${safeOrderNumber}` : ''}</p><p><strong>Customer note:</strong><br>${safeNote}</p><p>Open the Jasam admin dashboard to review the request.</p></div>`,
          textbody: `Customer quotation response\nReference: ${
            row.reference
          }\nCustomer: ${row.customer_name} (${
            row.customer_email
          })\nDecision: ${decision}\nQuoted total: BDT ${fmt}${orderNumber ? `\nOrder number: ${orderNumber}` : ''}\nCustomer note: ${
            note || 'No additional note provided.'
          }`
        })
      })
    )
  const results = await Promise.allSettled(tasks)
  results.forEach(result => {
    if (result.status === 'rejected' || !result.value?.ok)
      console.error('Quotation response notification email failed.')
  })
}

function publicQuote (row) {
  return {
    reference: row.reference,
    customerName: row.customer_name,
    productUrl: row.product_url,
    quantity: row.quantity,
    retailer: row.retailer,
    productPriceUsd: row.product_price_usd,
    salesTaxUsd: row.sales_tax_usd,
    domesticShippingUsd: row.domestic_shipping_usd,
    internationalShippingUsd: row.international_shipping_usd,
    exchangeRate: row.exchange_rate,
    exchangeRateSource: row.exchange_rate_source,
    exchangeRateDate: row.exchange_rate_date,
    customsBdt: row.customs_bdt,
    customsIsEstimate: !!row.customs_is_estimate,
    serviceFeeUsd: row.service_fee_usd,
    serviceFeeBdt: row.service_fee_bdt,
    usdSubtotal: row.usd_subtotal,
    totalBdt: row.total_bdt,
    validityDate: row.validity_date,
    status: row.status,
    sentAt: row.sent_at,
    respondedAt: row.responded_at,
    responseNote: row.response_note,
    orderNumber: row.order_number || null,
    expired:
      row.validity_date < dhakaToday() &&
      !['accepted', 'declined'].includes(row.status)
  }
}

async function loadByToken (env, token) {
  const tokenHash = await hashToken(token)

  return env.DB.prepare(
    `SELECT
      q.*,
      r.reference,
      r.customer_name,
      r.customer_email,
      r.phone,
      r.delivery_city,
      r.product_url,
      r.quantity,
      r.retailer,
      o.order_number
    FROM quotes q
    JOIN product_requests r ON r.id = q.request_id
    LEFT JOIN orders o ON o.quote_id = q.id
    WHERE q.public_token_hash = ?
    LIMIT 1`
  )
    .bind(tokenHash)
    .first()
}
export async function onRequestGet ({ request, env }) {
  if (!env.DB) return json({ error: 'Quotation service is unavailable.' }, 503)
  const token = cleanToken(new URL(request.url).searchParams.get('token'))
  if (!token) return json({ error: 'This quotation link is invalid.' }, 400)
  try {
    const row = await loadByToken(env, token)
    if (!row)
      return json(
        { error: 'This quotation link is invalid or has expired.' },
        404
      )
    if (!['sent', 'accepted', 'declined'].includes(row.status))
      return json({ error: 'This quotation is no longer available.' }, 410)
    return json({ ok: true, quote: publicQuote(row) })
  } catch (error) {
    console.error('Public quote lookup failed:', error)
    return json(
      { error: 'We could not load this quotation. Please try again later.' },
      500
    )
  }
}
export async function onRequestPost ({ request, env }) {
  if (!env.DB) {
    return json({ error: 'Quotation service is unavailable.' }, 503)
  }

  let body

  try {
    body = await request.json()
  } catch {
    return json({ error: 'Invalid request.' }, 400)
  }

  const token = cleanToken(body.token)
  const decision = String(body.decision || '').toLowerCase()
  const note = String(body.note || '')
    .trim()
    .slice(0, 500)

  if (!token || !['accepted', 'declined'].includes(decision)) {
    return json(
      { error: 'A valid quotation link and decision are required.' },
      400
    )
  }

  try {
    const row = await loadByToken(env, token)

    if (!row) {
      return json(
        { error: 'This quotation link is invalid or has expired.' },
        404
      )
    }

    if (row.status !== 'sent') {
      return json(
        { error: `This quotation has already been ${row.status}.` },
        409
      )
    }

    const today = dhakaToday()

    if (row.validity_date < today) {
      return json(
        {
          error:
            'This quotation has expired. Please contact Jasam for an updated quotation.'
        },
        410
      )
    }

    const now = new Date().toISOString()
    const tokenHash = await hashToken(token)

    const statements = [
      env.DB.prepare(
        `UPDATE quotes
        SET status = ?, responded_at = ?, response_note = ?, updated_at = ?
        WHERE public_token_hash = ?
        AND status = 'sent'
        AND validity_date >= ?`
      ).bind(decision, now, note || null, now, tokenHash, today),

      env.DB.prepare(
        `UPDATE product_requests
        SET status = ?, updated_at = ?
        WHERE id = ?
        AND EXISTS (
          SELECT 1
          FROM quotes
          WHERE request_id = ?
          AND public_token_hash = ?
          AND status = ?
          AND responded_at = ?
        )`
      ).bind(
        decision,
        now,
        row.request_id,
        row.request_id,
        tokenHash,
        decision,
        now
      )
    ]

    let orderNumber = null

    if (decision === 'accepted') {
      const orderId = crypto.randomUUID()
      const datePart = now.slice(0, 10).replace(/-/g, '')
      const randomPart = crypto
        .randomUUID()
        .replace(/-/g, '')
        .slice(0, 8)
        .toUpperCase()

      orderNumber = `JG-ORD-${datePart}-${randomPart}`

      statements.push(
        env.DB.prepare(
          `INSERT OR IGNORE INTO orders (
            id,
            order_number,
            request_id,
            quote_id,
            request_reference,
            customer_name,
            customer_email,
            customer_phone,
            delivery_city,
            product_url,
            retailer,
            quantity,
            product_price_usd,
            sales_tax_usd,
            domestic_shipping_usd,
            international_shipping_usd,
            exchange_rate,
            exchange_rate_source,
            exchange_rate_date,
            customs_bdt,
            customs_is_estimate,
            service_fee_usd,
            service_fee_bdt,
            usd_subtotal,
            total_bdt,
            accepted_at
          )
          SELECT
            ?,
            ?,
            r.id,
            q.id,
            r.reference,
            r.customer_name,
            r.customer_email,
            r.phone,
            r.delivery_city,
            r.product_url,
            r.retailer,
            r.quantity,
            q.product_price_usd,
            q.sales_tax_usd,
            q.domestic_shipping_usd,
            q.international_shipping_usd,
            q.exchange_rate,
            q.exchange_rate_source,
            q.exchange_rate_date,
            q.customs_bdt,
            q.customs_is_estimate,
            q.service_fee_usd,
            q.service_fee_bdt,
            q.usd_subtotal,
            q.total_bdt,
            ?
          FROM quotes q
          JOIN product_requests r ON r.id = q.request_id
          WHERE q.id = ?
          AND q.public_token_hash = ?
          AND q.status = 'accepted'
          AND q.responded_at = ?
          AND r.status = 'accepted'`
        ).bind(orderId, orderNumber, now, row.id, tokenHash, now)
      )
    }

    const results = await env.DB.batch(statements)

    if (!results?.[0]?.meta?.changes) {
      return json(
        {
          error:
            'This quotation is no longer available for a response. Please refresh or contact Jasam.'
        },
        409
      )
    }

    if (decision === 'accepted') {
      const order = await env.DB.prepare(
        'SELECT order_number FROM orders WHERE quote_id = ? LIMIT 1'
      )
        .bind(row.id)
        .first()

      if (!order) {
        throw new Error(
          'The quotation was accepted, but the order record could not be verified.'
        )
      }

      orderNumber = order.order_number
    }

    await sendResponseEmails(env, row, decision, note, orderNumber).catch(error =>
      console.error('Response email notification failed:', error)
    )

    return json({
      ok: true,
      status: decision,
      respondedAt: now,
      orderNumber
    })
  } catch (error) {
    console.error('Public quote response failed:', error)

    return json(
      {
        error:
          'We could not record your response. Please try again or contact Jasam.'
      },
      500
    )
  }
}
