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
export async function onRequestGet ({ request, env }) {
  if (!(await verifyAccess(request, env)))
    return json(
      { error: 'Unauthorized. Sign in through Jasam admin access.' },
      401
    )
  try {
    const response = await fetch(
      'https://api.frankfurter.dev/v2/providers/bb/rate/USD/BDT',
      {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(10000)
      }
    )
    if (!response.ok)
      throw new Error(`Rate provider returned ${response.status}.`)
    const data = await response.json()
    const rate = Number(data.rate)
    if (
      !Number.isFinite(rate) ||
      rate <= 0 ||
      data.base !== 'USD' ||
      data.quote !== 'BDT' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(data.date || '')
    ) {
      throw new Error('The rate provider returned an unexpected response.')
    }
    return json({
      ok: true,
      base: 'USD',
      quote: 'BDT',
      rate,
      date: data.date,
      source: 'Bangladesh Bank (via Frankfurter)',
      rateType: 'Interbank reference rate'
    })
  } catch (error) {
    return json(
      {
        error:
          error.message ||
          'Unable to retrieve the latest exchange rate. Enter it manually.'
      },
      502
    )
  }
}
