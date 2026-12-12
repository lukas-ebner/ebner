'use client'

import { m as motion, useInView } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { getUtmParams } from '@/lib/utm'
import { type LeadtimePathVariant, trackLeadtimeEvent } from '@/lib/leadtime-tracking'

interface FormField {
  name: string
  label: string
  type?: 'text' | 'email' | 'url' | 'textarea' | 'select'
  placeholder?: string
  required?: boolean
  options?: string[]
}

interface ActionCodeState {
  status: 'idle' | 'checking' | 'valid' | 'invalid' | 'expired' | 'redeemed'
  message?: string
  company?: string
  daysLeft?: number
}

interface ApplicationFormSlideProps {
  id?: string
  headline: string
  body?: string
  bg?: string
  fields: FormField[]
  submitLabel?: string
  successHeadline?: string
  successBody?: string
  encodedRecipientEmail?: string
  variant?: 'light' | 'dark'
  showActionCode?: boolean
  actionCodeLabel?: string
  actionCodePlaceholder?: string
  trackingSurface?: string
  trackingPathVariant?: LeadtimePathVariant
}

export function ApplicationFormSlide({
  id,
  headline,
  body,
  bg,
  fields,
  submitLabel = 'Absenden',
  successHeadline = 'Danke.',
  successBody = 'Ich melde mich innerhalb von 24 Stunden mit einem Terminvorschlag.',
  encodedRecipientEmail = 'bHVrYXNAbHVrYXNlYm5lci5kZQ==',
  variant = 'dark',
  showActionCode = false,
  actionCodeLabel = 'Aktionscode',
  actionCodePlaceholder = 'z.B. FRACTO-A3F2B1',
  trackingSurface = 'erstgespraech_form',
  trackingPathVariant = 'enterprise',
}: ApplicationFormSlideProps) {
  const ref = useRef(null)
  const isInView = useInView(ref, { once: true, margin: '-80px' })
  const [submitted, setSubmitted] = useState(false)
  const [sending, setSending] = useState(false)
  const [formStartedAt] = useState(() => Date.now())
  const [actionCode, setActionCode] = useState('')
  const [codeState, setCodeState] = useState<ActionCodeState>({ status: 'idle' })
  const codeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const signupStartedRef = useRef(false)
  const paidSignalTrackedRef = useRef(false)
  const isDark = variant === 'dark'
  const hasBg = !!bg

  useEffect(() => {
    return () => {
      if (!signupStartedRef.current || paidSignalTrackedRef.current || submitted) return
      trackLeadtimeEvent(
        'lt_payment_abandoned',
        { abandonment_step: 'before_payment', signup_surface: trackingSurface },
        { pathVariant: trackingPathVariant }
      )
    }
  }, [submitted, trackingPathVariant, trackingSurface])

  function trackSignupStartedOnce() {
    if (signupStartedRef.current) return
    signupStartedRef.current = true
    trackLeadtimeEvent(
      'lt_signup_started',
      { signup_surface: trackingSurface },
      { pathVariant: trackingPathVariant }
    )
  }

  // Debounced code validation
  function handleCodeChange(value: string) {
    setActionCode(value)
    const trimmed = value.trim().toUpperCase()

    if (codeTimeoutRef.current) clearTimeout(codeTimeoutRef.current)

    if (trimmed.length < 4) {
      setCodeState({ status: 'idle' })
      return
    }

    setCodeState({ status: 'checking' })
    codeTimeoutRef.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/action-codes?code=${encodeURIComponent(trimmed)}`)
        const data = await res.json()
        if (data.valid) {
          setCodeState({
            status: 'valid',
            message: `Aktionscode gültig – Workshop für 500 € statt 1.000 € (noch ${data.daysLeft} Tage gültig)`,
            company: data.company,
            daysLeft: data.daysLeft,
          })
        } else if (data.expired) {
          setCodeState({ status: 'expired', message: data.error })
        } else if (data.redeemed) {
          setCodeState({ status: 'redeemed', message: data.error })
        } else {
          setCodeState({ status: 'invalid', message: data.error })
        }
      } catch {
        setCodeState({ status: 'idle' })
      }
    }, 600)
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSending(true)
    trackSignupStartedOnce()
    const form = e.currentTarget
    const formData = new FormData(form)

    // Collect form values
    const name = (formData.get('name') as string) || ''
    const email = (formData.get('email') as string) || ''
    const company = (formData.get('company') as string) || ''
    const website = (formData.get('website') as string) || ''
    const formStartedAtValue = (formData.get('formStartedAt') as string) || ''

    // Collect all other fields into a structured message
    const extraParts: string[] = []
    fields.forEach((field) => {
      if (['name', 'email', 'company'].includes(field.name)) return
      const val = formData.get(field.name) as string
      if (val?.trim()) extraParts.push(`${field.label}: ${val}`)
    })
    const message = extraParts.join('\n')

    // Redeem action code if valid
    const trimmedCode = actionCode.trim().toUpperCase()
    if (trimmedCode && codeState.status === 'valid') {
      try {
        const codeRes = await fetch('/api/action-codes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'redeem', code: trimmedCode }),
        })
        if (codeRes.ok) {
          paidSignalTrackedRef.current = true
          trackLeadtimeEvent(
            'lt_paid_signal_detected',
            { paid_signal_type: 'action_code_redeemed' },
            { pathVariant: trackingPathVariant }
          )
        }
      } catch {
        // Non-blocking – code redemption is best-effort
      }
    }

    try {
      // Collect UTM attribution data
      const utmData = getUtmParams()

      // Submit via API (sends email + creates CRM lead)
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          email,
          company,
          message,
          website,
          formStartedAt: formStartedAtValue,
          actionCode: trimmedCode || undefined,
          utm: Object.keys(utmData).length > 0 ? utmData : undefined,
        }),
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error || 'Fehler beim Senden')
      }

      // Push conversion events to dataLayer for GTM / GA4 / Ads
      if (typeof window !== 'undefined') {
        const w = window as unknown as { dataLayer?: unknown[] }
        w.dataLayer = w.dataLayer || []

        const commonPayload = {
          form_name: 'erstgespraech',
          lead_source: (formData.get('source') as string) || 'direct',
          ...(utmData.utm_source ? { utm_source: utmData.utm_source } : {}),
          ...(utmData.utm_medium ? { utm_medium: utmData.utm_medium } : {}),
          ...(utmData.utm_campaign ? { utm_campaign: utmData.utm_campaign } : {}),
          ...(utmData.gclid ? { gclid: utmData.gclid } : {}),
        }

        w.dataLayer.push({ event: 'erstgespraech_anfrage', ...commonPayload })
        w.dataLayer.push({ event: 'erstgespraech_complete', ...commonPayload })
      }

      trackLeadtimeEvent(
        'lt_signup_completed',
        {
          signup_surface: trackingSurface,
          lead_source: (formData.get('source') as string) || 'direct',
        },
        { pathVariant: trackingPathVariant }
      )
      trackLeadtimeEvent(
        'lt_demo_requested',
        {
          request_surface: trackingSurface,
          lead_source: (formData.get('source') as string) || 'direct',
        },
        { pathVariant: trackingPathVariant }
      )

      setSubmitted(true)
    } catch (err) {
      // Fallback to mailto if API fails
      console.error('Contact API failed, falling back to mailto:', err)
      const lines: string[] = []
      fields.forEach((field) => {
        const value = formData.get(field.name)
        if (value) lines.push(`${field.label}: ${value}`)
      })
      if (trimmedCode) lines.push(`\nAktionscode: ${trimmedCode}`)
      const subject = encodeURIComponent(`Erstgespräch – ${company || name || 'Neue Anfrage'}`)
      const mailBody = encodeURIComponent(lines.join('\n\n'))
      window.location.href = `mailto:${atob(encodedRecipientEmail)}?subject=${subject}&body=${mailBody}`
      trackLeadtimeEvent(
        'lt_demo_requested',
        {
          request_surface: trackingSurface,
          request_mode: 'mailto_fallback',
          lead_source: (formData.get('source') as string) || 'direct',
        },
        { pathVariant: trackingPathVariant }
      )
      setSubmitted(true)
    } finally {
      setSending(false)
    }
  }

  return (
    <div
      id={id}
      ref={ref}
      className={isDark ? 'bg-surface-dark' : 'bg-white'}
      style={bg ? { backgroundColor: bg } : undefined}
    >
      <div className="mx-auto max-w-[1600px] px-8 py-32 lg:px-20 lg:py-48">
        {/* ── Section header ── */}
        <motion.div
          className="mb-16 lg:mb-20"
          initial={{ opacity: 0, y: 32 }}
          animate={isInView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.6, ease: 'easeOut' }}
        >
          <h2
            className={`max-w-[700px] font-display text-[2.5rem] font-normal leading-[1.1] md:text-[3.5rem] lg:text-[4.25rem] ${
              isDark ? 'text-text-light' : 'text-text-primary'
            }`}
          >
            {headline}
          </h2>
          {body && (
            <p
              className={`mt-6 max-w-[600px] font-body text-lg leading-relaxed lg:text-xl ${
                hasBg ? 'text-white/90' : isDark ? 'text-text-light/60' : 'text-text-secondary'
              }`}
            >
              {body}
            </p>
          )}
        </motion.div>

        {/* ── Form or Success ── */}
        <motion.div
          className="max-w-[720px]"
          initial={{ opacity: 0, y: 40 }}
          animate={isInView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.6, ease: 'easeOut', delay: 0.15 }}
        >
          {submitted ? (
            <div className="py-16">
              <div
                className={`flex h-16 w-16 items-center justify-center rounded-full border-2 ${
                  hasBg ? 'border-white' : isDark ? 'border-white' : 'border-text-primary'
                }`}
              >
                <svg
                  width="28"
                  height="28"
                  viewBox="0 0 14 14"
                  fill="none"
                >
                  <path
                    d="M2.5 7.5L5.5 10.5L11.5 3.5"
                    stroke={hasBg ? '#ffffff' : isDark ? '#ffffff' : '#1a1a1a'}
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
              <h3
                className={`mt-8 font-display text-[2rem] font-normal leading-tight md:text-[2.5rem] ${
                  hasBg ? 'text-white' : isDark ? 'text-text-light' : 'text-text-primary'
                }`}
              >
                {successHeadline}
              </h3>
              <p
                className={`mt-4 max-w-[480px] font-body text-lg leading-relaxed ${
                  hasBg ? 'text-white/80' : isDark ? 'text-text-light/60' : 'text-text-secondary'
                }`}
              >
                {successBody}
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} onFocusCapture={trackSignupStartedOnce} className="space-y-8">
              <input
                type="text"
                name="website"
                tabIndex={-1}
                autoComplete="off"
                className="hidden"
                aria-hidden="true"
              />
              <input type="hidden" name="formStartedAt" value={String(formStartedAt)} readOnly />
              {fields.map((field, i) => (
                <div key={i}>
                  <label
                    htmlFor={`field-${field.name}`}
                    className={`mb-2 block font-mono text-xs uppercase tracking-widest ${
                      hasBg ? 'text-white/80' : isDark ? 'text-text-light/40' : 'text-text-muted'
                    }`}
                  >
                    {field.label}
                    {field.required && (
                      <span className="ml-1 text-brand">*</span>
                    )}
                  </label>

                  {field.type === 'textarea' ? (
                    <textarea
                      id={`field-${field.name}`}
                      name={field.name}
                      rows={4}
                      required={field.required}
                      placeholder={field.placeholder}
                      className={`w-full resize-none border-0 border-b-2 bg-transparent px-0 py-3 font-body text-lg outline-none transition-colors ${
                        hasBg
                          ? 'border-white/30 text-white placeholder:text-white/50 focus:border-white/60'
                          : isDark
                            ? 'border-white/10 text-text-light placeholder:text-text-light placeholder:opacity-30 focus:border-white/30'
                            : 'border-text-primary/10 text-text-primary placeholder:text-text-primary placeholder:opacity-30 focus:border-text-primary/30'
                      }`}
                    />
                  ) : field.type === 'select' && field.options ? (
                    <select
                      id={`field-${field.name}`}
                      name={field.name}
                      required={field.required}
                      className={`w-full border-0 border-b-2 bg-transparent px-0 py-3 font-body text-lg outline-none transition-colors ${
                        hasBg
                          ? 'border-white/30 text-white focus:border-white/60'
                          : isDark
                            ? 'border-white/10 text-text-light focus:border-white/30'
                            : 'border-text-primary/10 text-text-primary focus:border-text-primary/30'
                      }`}
                    >
                      <option value="" className={hasBg ? 'bg-[#F44900] text-white' : 'bg-surface-dark text-text-light'}>
                        {field.placeholder || 'Bitte wählen'}
                      </option>
                      {field.options.map((opt, j) => (
                        <option
                          key={j}
                          value={opt}
                          className={hasBg ? 'bg-[#F44900] text-white' : 'bg-surface-dark text-text-light'}
                        >
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type={field.type || 'text'}
                      id={`field-${field.name}`}
                      name={field.name}
                      required={field.required}
                      placeholder={field.placeholder}
                      className={`w-full border-0 border-b-2 bg-transparent px-0 py-3 font-body text-lg outline-none transition-colors ${
                        hasBg
                          ? 'border-white/30 text-white placeholder:text-white/50 focus:border-white/60'
                          : isDark
                            ? 'border-white/10 text-text-light placeholder:text-text-light placeholder:opacity-30 focus:border-white/30'
                            : 'border-text-primary/10 text-text-primary placeholder:text-text-primary placeholder:opacity-30 focus:border-text-primary/30'
                      }`}
                    />
                  )}
                </div>
              ))}

              {/* ── Action Code Field (optional) ── */}
              {showActionCode && (
                <div>
                  <label
                    htmlFor="field-action-code"
                    className={`mb-2 block font-mono text-xs uppercase tracking-widest ${
                      hasBg ? 'text-white/80' : isDark ? 'text-text-light/40' : 'text-text-muted'
                    }`}
                  >
                    {actionCodeLabel}
                  </label>
                  <input
                    type="text"
                    id="field-action-code"
                    value={actionCode}
                    onChange={(e) => handleCodeChange(e.target.value)}
                    placeholder={actionCodePlaceholder}
                    className={`w-full border-0 border-b-2 bg-transparent px-0 py-3 font-mono text-lg uppercase tracking-wider outline-none transition-colors placeholder:opacity-30 placeholder:normal-case placeholder:tracking-normal ${
                      isDark
                        ? 'border-white/10 text-text-light placeholder:text-text-light focus:border-white/30'
                        : 'border-text-primary/10 text-text-primary placeholder:text-text-primary focus:border-text-primary/30'
                    } ${
                      codeState.status === 'valid'
                        ? 'border-emerald-500/50'
                        : codeState.status === 'invalid' || codeState.status === 'expired' || codeState.status === 'redeemed'
                          ? 'border-red-500/50'
                          : ''
                    }`}
                  />
                  {/* Status message */}
                  {codeState.status === 'checking' && (
                    <p className={`mt-2 text-sm ${isDark ? 'text-text-light/40' : 'text-text-muted'}`}>
                      Wird geprüft…
                    </p>
                  )}
                  {codeState.status === 'valid' && (
                    <p className="mt-2 text-sm text-emerald-500">
                      {codeState.message}
                    </p>
                  )}
                  {(codeState.status === 'invalid' || codeState.status === 'expired' || codeState.status === 'redeemed') && (
                    <p className="mt-2 text-sm text-red-400">
                      {codeState.message}
                    </p>
                  )}
                </div>
              )}

              <div className="pt-4">
                <button
                  type="submit"
                  disabled={sending}
                  className={`inline-flex rounded-full px-10 py-4 font-mono text-sm uppercase tracking-wide transition-opacity hover:opacity-90 disabled:opacity-50 ${
                    bg ? 'bg-white text-text-primary' : 'bg-brand text-white'
                  }`}
                >
                  {sending ? 'Wird gesendet…' : submitLabel}
                </button>
              </div>
            </form>
          )}
        </motion.div>
      </div>
    </div>
  )
}
