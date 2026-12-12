import fs from 'fs'
import path from 'path'
import yaml from 'js-yaml'
import type { PageConfig } from './types'
import { encodeEmail, protectEmailText } from './email-obfuscation'

export function loadPage(slug: string): PageConfig {
  const filePath = path.join(process.cwd(), 'content', 'pages', `${slug}.yaml`)
  const raw = fs.readFileSync(filePath, 'utf-8')
  const page = yaml.load(raw) as PageConfig
  // Encode before PageBuilder crosses the server/client boundary: encoding only
  // inside the contact component would still leak its props in the RSC payload.
  for (const slide of page.slides) {
    if (slide.template === 'contact-form' && typeof slide.email === 'string') {
      slide.encodedEmail = encodeEmail(slide.email)
      delete slide.email
    }
    if (slide.template === 'application-form' && typeof slide.recipientEmail === 'string') {
      slide.encodedRecipientEmail = encodeEmail(slide.recipientEmail)
      delete slide.recipientEmail
    }
    if (slide.template === 'legal' && Array.isArray(slide.sections)) {
      for (const section of slide.sections) section.body = protectEmailText(section.body)
    }
  }
  return page
}

export function listPageSlugs(): string[] {
  const dir = path.join(process.cwd(), 'content', 'pages')
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.yaml'))
    .map((f) => f.replace(/\.yaml$/, ''))
}
