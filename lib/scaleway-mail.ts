/**
 * Mail via Scaleway Transactional Email (Paris, region fr-par), so mail content stays in the EU.
 * Takes the Resend-style payload the routes already build and returns the fetch Response
 * (JSON body `{ emails: [{ id }] }` on success).
 * Env: SCALEWAY_TEM_SECRET_KEY, SCALEWAY_TEM_PROJECT_ID (project "Leadtime", domain lukasebner.de).
 */
export interface MailPayload {
  from: string
  to: string | string[]
  subject: string
  html: string
  text?: string
  reply_to?: string
  headers?: Record<string, string>
}

export function mailConfigured(): boolean {
  return Boolean(process.env.SCALEWAY_TEM_SECRET_KEY && process.env.SCALEWAY_TEM_PROJECT_ID)
}

function address(value: string): { email: string; name?: string } {
  const m = /^\s*"?(.*?)"?\s*<([^<>]+)>\s*$/.exec(value)
  if (!m) return { email: value.trim() }
  return m[1] ? { name: m[1], email: m[2].trim() } : { email: m[2].trim() }
}

export function sendMail(payload: MailPayload): Promise<Response> {
  const extra = { ...(payload.reply_to ? { 'Reply-To': payload.reply_to } : {}), ...(payload.headers ?? {}) }
  return fetch('https://api.scaleway.com/transactional-email/v1alpha1/regions/fr-par/emails', {
    method: 'POST',
    headers: {
      'X-Auth-Token': process.env.SCALEWAY_TEM_SECRET_KEY ?? '',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      project_id: process.env.SCALEWAY_TEM_PROJECT_ID,
      from: address(payload.from),
      to: (Array.isArray(payload.to) ? payload.to : [payload.to]).map((email) => ({ email })),
      subject: payload.subject,
      html: payload.html,
      text: payload.text || payload.html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(),
      additional_headers: Object.keys(extra).length
        ? Object.entries(extra).map(([key, value]) => ({ key, value }))
        : undefined,
    }),
  })
}
