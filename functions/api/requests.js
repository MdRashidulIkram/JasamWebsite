function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    }
  });
}

function clean(value, maxLength) {
  return String(value ?? '').trim().slice(0, maxLength);
}

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ error: 'The request service is not configured yet.' }, 503);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Please submit a valid form.' }, 400);
  }

  // Honeypot: silently accept automated submissions without storing them.
  if (clean(body.website, 200)) return json({ ok: true, reference: 'JG-RECEIVED' }, 200);

  const productUrl = clean(body.productUrl, 2048);
  const quantity = Number(body.quantity);
  const retailer = clean(body.retailer, 120);
  const customerName = clean(body.customerName, 120);
  const customerEmail = clean(body.customerEmail, 254).toLowerCase();
  const phone = clean(body.phone, 40);
  const city = clean(body.city, 120);
  const details = clean(body.details, 2000);

  let parsedUrl;
  try { parsedUrl = new URL(productUrl); } catch { return json({ error: 'Enter a valid product page URL.' }, 400); }
  if (parsedUrl.protocol !== 'https:' || !parsedUrl.hostname.includes('.')) {
    return json({ error: 'Please use a full HTTPS product page URL.' }, 400);
  }
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 9999) return json({ error: 'Quantity must be between 1 and 9,999.' }, 400);
  if (customerName.length < 2) return json({ error: 'Please enter your name.' }, 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) return json({ error: 'Enter a valid email address.' }, 400);
  if (city.length < 2) return json({ error: 'Please enter your Bangladesh delivery city.' }, 400);

  const id = crypto.randomUUID();
  const reference = `JG-${id.slice(0, 8).toUpperCase()}`;
  try {
    await env.DB.prepare(`INSERT INTO product_requests
      (id, reference, product_url, quantity, retailer, customer_name, customer_email, phone, delivery_city, details, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new')`)
      .bind(id, reference, productUrl, quantity, retailer, customerName, customerEmail, phone, city, details)
      .run();
  } catch (error) {
    return json({ error: 'We could not save your request right now. Please try again shortly.' }, 500);
  }

  return json({ ok: true, reference }, 201);
}
