// Server-only transactional mail for lukasebner.de (Leadtime, Paris).
interface MailPayload {
  from: string
  to: string[]
  subject: string
  html: string
  text: string
}

export function mailConfigured(): boolean {
  return Boolean(process.env.SCALEWAY_TEM_SECRET_KEY?.trim() && process.env.SCALEWAY_TEM_PROJECT_ID?.trim())
}

export async function sendMail(payload: MailPayload): Promise<string> {
  const key = process.env.SCALEWAY_TEM_SECRET_KEY?.trim()
  const project = process.env.SCALEWAY_TEM_PROJECT_ID?.trim()
  if (!key || !project) throw new Error('Scaleway TEM not configured')

  const sender = /^([^<>\r\n]+) <([^<>\s]+)>$/.exec(payload.from)
  if (!sender || /[\r\n]/.test(payload.subject)) throw new Error('Invalid mail headers')

  const response = await fetch('https://api.scaleway.com/transactional-email/v1alpha1/regions/fr-par/emails', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
    headers: {
      'X-Auth-Token': key,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      project_id: project,
      from: { name: sender[1], email: sender[2] },
      to: payload.to.map(email => ({ email: email.trim() })),
      subject: payload.subject,
      html: payload.html,
      text: payload.text,
    }),
  })

  // Never log provider response bodies. They may contain addresses or signed links.
  if (!response.ok) throw new Error(`Scaleway TEM HTTP ${response.status}`)
  const result = await response.json().catch(() => null)
  const id = result?.emails?.[0]?.id
  if (typeof id !== 'string' || !id.trim()) throw new Error('Missing Scaleway TEM message ID')
  return id
}
