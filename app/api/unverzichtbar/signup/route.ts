import { NextRequest, NextResponse } from 'next/server'
import { signToken, SITE_URL } from '@/lib/leadmagnet-token'
import { escapeHtml, validateFormProtection } from '@/lib/form-protection'
import { mailConfigured, sendMail } from '@/lib/scaleway-mail'

/**
 * POST /api/unverzichtbar/signup
 *
 * Step 1 of Double-Opt-In flow for the (Un)verzichtbar leadmagnet.
 * Sends a confirmation email with a signed token link.
 * No CRM creation yet — that happens after confirm.
 *
 * Body: { email: string, name?: string, company?: string, utm?: {...} }
 *   utm: { utm_source, utm_medium, utm_campaign, utm_content, utm_term, gclid } — alle optional
 */
export async function POST(req: NextRequest) {
  try {
    const { email, name, company, utm, website, formStartedAt } = (await req.json()) as {
      email?: string
      name?: string
      company?: string
      website?: string
      formStartedAt?: number | string
      utm?: {
        utm_source?: string
        utm_medium?: string
        utm_campaign?: string
        utm_content?: string
        utm_term?: string
        gclid?: string
      }
    }

    const protection = validateFormProtection(req, {
      honeypot: website,
      formStartedAt,
    })
    if (!protection.ok) {
      return NextResponse.json(
        protection.status === 200
          ? { status: 'confirm_sent', message: 'Check deine Mails. Klick auf den Bestätigungslink und du bekommst sofort das Buch.' }
          : { error: protection.message },
        { status: protection.status }
      )
    }

    if (!email || !email.includes('@') || !email.includes('.')) {
      return NextResponse.json(
        { error: 'Bitte gib eine gültige E-Mail-Adresse ein.' },
        { status: 400 }
      )
    }

    const mailReady = mailConfigured()
    if (!mailReady) {
      console.error('[unverzichtbar/signup] Scaleway mail (SCALEWAY_TEM_*) not configured')
      return NextResponse.json({ error: 'E-Mail-Versand nicht verfügbar.' }, { status: 500 })
    }

    // Build confirm token (48h validity) — carry UTM/gclid through the DOI flow
    const token = signToken(email, 'unverzichtbar', 'confirm', 60 * 60 * 48, {
      name: name || undefined,
      company: company || undefined,
      utm_source: utm?.utm_source,
      utm_medium: utm?.utm_medium,
      utm_campaign: utm?.utm_campaign,
      utm_content: utm?.utm_content,
      utm_term: utm?.utm_term,
      gclid: utm?.gclid,
    })

    const confirmUrl = `${SITE_URL}/api/unverzichtbar/confirm?token=${encodeURIComponent(token)}`

    const firstName = name?.trim().split(/\s+/)[0] || ''
    const greeting = firstName ? `Hi ${firstName},` : 'Hi,'

    const payload = {
      from: 'Lukas Ebner <lukas@lukasebner.de>',
      to: [email],
      subject: 'Kurz bestätigen – dann bekommst du das Buch',
      text: `${greeting}\n\nBitte bestätige deine Anfrage für „(Un)verzichtbar“ innerhalb von 48 Stunden.\n${confirmUrl}\n\nFalls du das Buch nicht angefordert hast, kannst du diese Mail ignorieren.\nLukas`,
      html: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 600px; margin: 0 auto; color: #1a1a1a;">

  <p style="font-size: 16px; line-height: 1.6;">${escapeHtml(greeting)}</p>

  <p style="font-size: 16px; line-height: 1.6;">
    du hast <strong>„(Un)verzichtbar"</strong> angefordert &ndash; den Unternehmer-Roman
    über 90 Tage im Mittelstand.
  </p>

  <p style="font-size: 16px; line-height: 1.6;">
    Damit ich sichergehen kann, dass wirklich du das warst, klick bitte einmal
    auf den Bestätigungs-Button. Danach bekommst du sofort die drei Formate:
    eBook, PDF und Audiobook.
  </p>

  <p style="margin: 28px 0;">
    <a href="${confirmUrl}" style="display: inline-block; background: #F44900; color: white; text-decoration: none; padding: 14px 32px; border-radius: 50px; font-size: 16px; font-weight: 600;">Ja, ich will das Buch</a>
  </p>

  <p style="font-size: 14px; line-height: 1.6; color: #6a6a6a;">
    Der Bestätigungslink ist 48 Stunden gültig. Falls du die Anfrage nicht gestellt hast,
    ignorier diese Mail einfach &ndash; es wird nichts gespeichert.
  </p>

  <p style="font-size: 16px; line-height: 1.6; margin-top: 32px;">Lukas</p>

  <div style="margin-top: 32px; padding-top: 16px; border-top: 1px solid #E8E5DE;">
    <p style="font-size: 13px; color: #7a7a7a; margin: 0; line-height: 1.6;">Lukas Ebner<br>Wachstumscoach GmbH | HRB 19991, Amtsgericht Regensburg<br>Yorckstr. 22, 93049 Regensburg | Fon: +49 941 463 909 80<br><a href="https://lukasebner.de" style="color: #7a7a7a;">lukasebner.de</a></p>
  </div>

</div>`,
    }

    try {
      const id = await sendMail(payload)
      console.log('[unverzichtbar/signup] Scaleway accepted', id)
    } catch (error) {
      console.error('[unverzichtbar/signup] Mail failed', error instanceof Error ? error.message : 'unknown')
      return NextResponse.json({ error: 'E-Mail konnte nicht gesendet werden.' }, { status: 502 })
    }

    return NextResponse.json({
      status: 'confirm_sent',
      message: 'Check deine Mails. Klick auf den Bestätigungslink und du bekommst sofort das Buch.',
    })
  } catch (error) {
    console.error('[unverzichtbar/signup] Error:', error)
    return NextResponse.json(
      { error: 'Interner Fehler. Bitte versuche es später noch einmal.' },
      { status: 500 }
    )
  }
}
