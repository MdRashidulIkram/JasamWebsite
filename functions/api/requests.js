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

function clean (value, maxLength) {
  return String(value ?? '')
    .trim()
    .slice(0, maxLength)
}

function escapeHtml (value) {
  return String(value ?? '').replace(
    /[&<>\"']/g,
    character =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
      }[character])
  )
}

async function sendZeptoMail (
  env,
  { to, subject, htmlbody, textbody, replyTo }
) {
  if (!env.ZEPTOMAIL_TOKEN || !env.ZEPTOMAIL_FROM) {
    console.warn('ZeptoMail is not configured; skipping transactional email.')
    return false
  }

  const rawToken = String(env.ZEPTOMAIL_TOKEN)
    .replace(/^Zoho-enczapikey\s+/i, '')
    .trim()
  const response = await fetch('https://cpaas.zohocloud.ca/v1.1/email', {
    method: 'POST',
    headers: {
      Authorization: `Zoho-enczapikey ${rawToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify({
      from: { address: env.ZEPTOMAIL_FROM, name: 'Jasam Global Trading' },
      to: [{ email_address: { address: to } }],
      ...(replyTo
        ? { reply_to: [{ address: replyTo, name: 'Jasam Global Trading' }] }
        : {}),
      subject,
      htmlbody,
      textbody
    })
  })

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 1000)
    console.error('ZeptoMail send failed:', response.status, detail)
    return false
  }
  return true
}

async function sendRequestEmails (env, request, reference) {
  const safeName = escapeHtml(request.customerName)
  const safeEmail = escapeHtml(request.customerEmail)
  const safePhone = escapeHtml(request.phone || 'Not provided')
  const safeCity = escapeHtml(request.city)
  const safeRetailer = escapeHtml(request.retailer || 'Not specified')
  const safeUrl = escapeHtml(request.productUrl)
  const safeDetails = escapeHtml(request.details || 'None provided').replace(
    /\n/g,
    '<br>'
  )
  const siteUrl = 'https://staging.jasamglobaltrading.pages.dev'
  const adminUrl = `${siteUrl}/admin/`

  const customerHtml = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#20242b;line-height:1.6"><h2>We received your product request</h2><p>Hello ${safeName},</p><p>Thank you for contacting Jasam Global Trading. Your product request has been received and is awaiting review.</p><p style="padding:14px;background:#f3f5f7;border-radius:8px"><strong>Reference number:</strong> ${reference}</p><p>We will review the product details and contact you with an update. This message confirms receipt only; it is not a quotation or confirmation of purchase.</p><p>Regards,<br><strong>Jasam Global Trading</strong><br><a href="https://jasamglobaltrading.com">jasamglobaltrading.com</a></p></div>`
  const adminHtml = `<div style="font-family:Arial,sans-serif;max-width:650px;margin:auto;color:#20242b;line-height:1.6"><h2>New product request</h2><p><strong>Reference:</strong> ${reference}</p><p><strong>Customer:</strong> ${safeName}<br><strong>Email:</strong> ${safeEmail}<br><strong>Phone:</strong> ${safePhone}<br><strong>Delivery city:</strong> ${safeCity}</p><p><strong>Retailer:</strong> ${safeRetailer}<br><strong>Quantity:</strong> ${request.quantity}<br><strong>Product URL:</strong> <a href="${safeUrl}">${safeUrl}</a></p><p><strong>Customer notes:</strong><br>${safeDetails}</p><p><a href="${adminUrl}">Open Jasam staging admin dashboard</a></p></div>`

  const results = await Promise.allSettled([
    sendZeptoMail(env, {
      to: request.customerEmail,
      subject: `Jasam received your product request – ${reference}`,
      htmlbody: customerHtml,
      textbody: `Hello ${request.customerName},\n\nWe received your product request. Reference: ${reference}. We will review it and contact you. This confirms receipt only; it is not a quotation or purchase confirmation.\n\nJasam Global Trading`,
      replyTo: env.ADMIN_EMAIL
    }),
    env.ADMIN_EMAIL
      ? sendZeptoMail(env, {
          to: env.ADMIN_EMAIL,
          subject: `New product request – ${reference}`,
          htmlbody: adminHtml,
          textbody: `New product request ${reference}\nCustomer: ${
            request.customerName
          } (${request.customerEmail})\nPhone: ${
            request.phone || 'Not provided'
          }\nCity: ${request.city}\nRetailer: ${
            request.retailer || 'Not specified'
          }\nQuantity: ${request.quantity}\nProduct: ${
            request.productUrl
          }\nNotes: ${request.details || 'None'}\nAdmin: ${adminUrl}`
        })
      : Promise.resolve(false)
  ])
  results.forEach((result, index) => {
    if (
      result.status === 'rejected' ||
      (result.status === 'fulfilled' && result.value === false)
    ) {
      console.error(
        index === 0
          ? 'Customer acknowledgement email was not sent.'
          : 'Admin notification email was not sent.'
      )
    }
  })
}

export async function onRequestPost ({ request, env }) {
  if (!env.DB)
    return json({ error: 'The request service is not configured yet.' }, 503)

  let body
  try {
    body = await request.json()
  } catch {
    return json({ error: 'Please submit a valid form.' }, 400)
  }

  // Honeypot: silently accept automated submissions without storing them.
  if (clean(body.website, 200))
    return json({ ok: true, reference: 'JG-RECEIVED' }, 200)

  const productUrl = clean(body.productUrl, 2048)
  const quantity = Number(body.quantity)
  const retailer = clean(body.retailer, 120)
  const customerName = clean(body.customerName, 120)
  const customerEmail = clean(body.customerEmail, 254).toLowerCase()
  const phone = clean(body.phone, 40)
  const city = clean(body.city, 120)
  const details = clean(body.details, 2000)

  let parsedUrl
  try {
    parsedUrl = new URL(productUrl)
  } catch {
    return json({ error: 'Enter a valid product page URL.' }, 400)
  }
  if (parsedUrl.protocol !== 'https:' || !parsedUrl.hostname.includes('.')) {
    return json({ error: 'Please use a full HTTPS product page URL.' }, 400)
  }
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 9999)
    return json({ error: 'Quantity must be between 1 and 9,999.' }, 400)
  if (customerName.length < 2)
    return json({ error: 'Please enter your name.' }, 400)
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail))
    return json({ error: 'Enter a valid email address.' }, 400)
  if (city.length < 2)
    return json({ error: 'Please enter your Bangladesh delivery city.' }, 400)

  const id = crypto.randomUUID()
  const reference = `JG-${id.slice(0, 8).toUpperCase()}`
  try {
    await env.DB.prepare(
      `INSERT INTO product_requests
      (id, reference, product_url, quantity, retailer, customer_name, customer_email, phone, delivery_city, details, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new')`
    )
      .bind(
        id,
        reference,
        productUrl,
        quantity,
        retailer,
        customerName,
        customerEmail,
        phone,
        city,
        details
      )
      .run()
  } catch (error) {
    return json(
      {
        error:
          'We could not save your request right now. Please try again shortly.'
      },
      500
    )
  }

  // Email delivery is best-effort: a mail-provider outage must not undo a saved request.
  await sendRequestEmails(
    env,
    {
      customerName,
      customerEmail,
      phone,
      city,
      retailer,
      quantity,
      productUrl,
      details
    },
    reference
  )

  return json({ ok: true, reference }, 201)
}
