// Check the actual public artifacts, including React server-component payloads.
// Checking JSX alone misses addresses serialized into client props or JSON-LD.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const leaks = []
function inspect(dir, extensions) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) inspect(path, extensions)
    else if (extensions.some((ext) => entry.name.endsWith(ext)) &&
      /(?:info|hi)@lukasebner\.de|lukas@leadtime\.de/i.test(readFileSync(path, 'utf8'))) leaks.push(path)
  }
}
inspect('.next/server/app', ['.html', '.rsc', '.txt'])
inspect('.next/static', ['.js', '.map'])
if (leaks.length) throw new Error(`Public email protection bypassed in:\n${leaks.join('\n')}`)
console.log('Public email check: HTML, RSC payloads and client assets contain no literal protected addresses')
