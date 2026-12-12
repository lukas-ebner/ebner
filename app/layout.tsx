import type { Metadata } from 'next'
import './globals.css'
import { Navigation } from '@/components/layout/Navigation'
import { Footer } from '@/components/layout/Footer'
import { ScrollRestoration } from '@/components/ScrollRestoration'
import { Analytics, GtmNoScript } from '@/components/Analytics'
import { CookieConsent } from '@/components/CookieConsent'
import { GlobalLeadmagnetTeaser } from '@/components/GlobalLeadmagnetTeaser'
import { JsonLd, globalGraph } from '@/lib/schema'
import { MotionProvider } from '@/components/MotionProvider'

const faviconSvg = '/images/favicon.svg'

export const metadata: Metadata = {
  metadataBase: new URL('https://lukasebner.de'),
  alternates: {
    canonical: 'https://lukasebner.de',
  },
  title: 'Lukas Ebner',
  authors: [{ name: 'Lukas Ebner', url: 'https://lukasebner.de/ueber-mich' }],
  creator: 'Lukas Ebner',
  verification: {
    other: { 'msvalidate.01': '88F72599A6EC4D2702773A76F3BBE12A' },
  },
  publisher: 'Wachstumscoach GmbH',
  description: 'Lukas Ebner, Unternehmensberater in Regensburg (Wachstumscoach GmbH): Operations, Prozesse, Führung und KI für Geschäftsführer im Mittelstand.',
  icons: {
    icon: [{ url: faviconSvg, type: 'image/svg+xml' }],
    apple: faviconSvg,
  },
  openGraph: {
    type: 'website',
    locale: 'de_DE',
    siteName: 'Lukas Ebner',
    url: 'https://lukasebner.de',
    title: 'Lukas Ebner',
    description: 'Lukas Ebner, Unternehmensberater in Regensburg (Wachstumscoach GmbH): Operations, Prozesse, Führung und KI für Geschäftsführer im Mittelstand.',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Lukas Ebner',
    description: 'Lukas Ebner, Unternehmensberater in Regensburg (Wachstumscoach GmbH): Operations, Prozesse, Führung und KI für Geschäftsführer im Mittelstand.',
  },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="de" className="h-full">
      <head>
        <noscript><style>{'.email-reveal{display:none}'}</style></noscript>
        {/* Fonts of the first screen, so the headline does not wait for the stylesheet. */}
        <link rel="preload" href="/fonts/DegularDisplay-Regular.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/fonts/InterDisplay-Regular.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <Analytics />
        <JsonLd data={globalGraph()} />
      </head>
      <body className="flex min-h-full flex-col">
        <GtmNoScript />
        <ScrollRestoration />
        <Navigation />
        <div className="flex-1">
          <MotionProvider>{children}</MotionProvider>
        </div>
        <GlobalLeadmagnetTeaser />
        <Footer />
        <CookieConsent />
      </body>
    </html>
  )
}
