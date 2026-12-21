import { mkdir, link, copyFile, rm, readFile, stat, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { recordingNames } from '../src/imagery/sequence.ts'

const output = 'dist/recordings'
const clips = [...Object.values(recordingNames), 'Asteria-Matched-Views', 'Asteria-Range-04']
await mkdir(output, { recursive: true })
for (const title of clips) {
  const file = title + '.mp4'
  const from = resolve('recordings', file),
    to = resolve(output, file)
  const info = await stat(from).catch((err) => {
    if (err.code !== 'ENOENT') throw err
  })
  if (!info?.isFile()) {
    console.warn(
      'Missing ' + file + '. Copy the desktop recordings folder or run npm run render to include it.',
    )
    continue
  }
  // A linked file avoids keeping an extra copy of the recordings in the workspace.
  await rm(to, { force: true })
  try {
    await link(from, to)
  } catch {
    await copyFile(from, to)
  }
}
const credits = [(await readFile('docs/credits.txt', 'utf8')).trim()]
for (const lib of [
  'react',
  'react-dom',
  'scheduler',
  'lucide-react',
  'three',
  '@fontsource-variable/inter',
  '@fontsource/ibm-plex-mono',
]) {
  const metadata = JSON.parse(await readFile('node_modules/' + lib + '/package.json', 'utf8'))
  const license = await readFile('node_modules/' + lib + '/LICENSE', 'utf8')
  credits.push(lib + ' ' + metadata.version + '\n\n' + license.trim())
}
await writeFile('dist/NOTICES.txt', credits.join('\n\n' + '-'.repeat(72) + '\n\n') + '\n')
await copyFile('docs/START-HERE.txt', 'dist/START-HERE.txt')
