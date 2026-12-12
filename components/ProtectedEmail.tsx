'use client'

import { useState } from 'react'

interface ProtectedEmailProps {
  encoded: string
  className?: string
}

export function ProtectedEmail({ encoded, className }: ProtectedEmailProps) {
  const [address, setAddress] = useState<string | null>(null)
  const [local, domain] = atob(encoded).split('@')
  return (
    <>
      {address ? (
        <a href={`mailto:${address}`} className={className}>{address}</a>
      ) : (
        <button type="button" className={`email-reveal text-left ${className ?? ''}`}
          onClick={() => setAddress(atob(encoded))}>
          E-Mail-Adresse anzeigen
        </button>
      )}
      <noscript>{local}<wbr />@<wbr />{domain}</noscript>
    </>
  )
}

export function ProtectedEmailText({ text }: { text: string }) {
  return text.split(/(\[\[email:[A-Za-z0-9+/=]+\]\])/g).map((part, i) => {
    const match = part.match(/^\[\[email:([A-Za-z0-9+/=]+)\]\]$/)
    return match ? <ProtectedEmail key={i} encoded={match[1]} /> : part
  })
}
