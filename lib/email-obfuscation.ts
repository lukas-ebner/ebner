// Obfuscation reduces simple harvesting; public contact details are not secrets.
export function encodeEmail(email: string): string {
  return Buffer.from(email, 'utf8').toString('base64')
}

export function protectEmailText(text: string): string {
  return text.replace(/[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g,
    (email) => `[[email:${encodeEmail(email)}]]`)
}
