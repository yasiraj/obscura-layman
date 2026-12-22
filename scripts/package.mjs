// Make the GitHub Release downloads from an existing build: the desktop folder,
// the Mac app when it has been built here, and checksums for both. Desktop files
// are staged as hard links on the same volume, without hidden files.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import {
  mkdir,
  readdir,
  readFile,
  link,
  copyFile,
  stat,
  writeFile,
  rm,
  rename,
  mkdtemp,
} from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'

const desktopZip = 'Obscura-Layman-Desktop.zip'
const macZip = 'Obscura-Layman-Mac.zip'
const app = 'output/mac/Obscura Layman.app'
const web = join(app, 'Contents/Resources/Web')

const isFile = (path) =>
  stat(path).then(
    (info) => info.isFile(),
    () => false,
  )
const fail = (message) => {
  console.error(message)
  process.exit(1)
}

for (const page of ['index.html', 'strike.html'])
  if (!(await isFile(join('dist', page)))) fail(`Missing dist/${page}. Run npm run build first.`)
const library = []
for (const name of await readdir('dist', { recursive: true })) {
  if (name.split('/').some((s) => s.startsWith('.'))) continue
  if (await isFile(join('dist', name))) library.push(join('dist', name))
}
library.sort()
const movies = library.filter((name) => name.endsWith('.mp4')).map((name) => relative('dist', name))
if (movies.length !== 5)
  fail(
    `Found ${movies.length} of 5 recordings in dist/recordings. They are not in the Git repository.\n` +
      `Copy the recordings folder from ${desktopZip} on the GitHub Releases page into the project root,\n` +
      'or run npm run render to recreate it. Then run npm run build again.',
  )

// Why the Mac app cannot be packaged, or nothing when it is ready.
async function macProblem() {
  if (process.platform !== 'darwin') return 'it can only be packaged on macOS'
  if (!(await isFile(join(app, 'Contents/Info.plist')))) return `${app} is not built. Run macos/build.sh`
  for (const name of movies)
    if (!(await isFile(join(web, name)))) return `the built app has no ${name}. Run macos/build.sh again`
  for (const page of ['index.html', 'strike.html']) {
    const built = await readFile(join(web, page)).catch(() => null)
    if (!built?.equals(await readFile(join('dist', page))))
      return `${page} in the built app does not match dist. Run macos/build.sh again`
  }
}

const temp = await mkdtemp(resolve('.asteria-package-'))
try {
  const release = []
  const publish = async (zip) => {
    await rename(join(temp, zip), zip)
    release.push(zip)
    console.log(zip, ((await stat(zip)).size / 1048576).toFixed(1) + ' MiB')
  }

  const folder = 'Obscura Layman'
  for (const path of library) {
    const target = join(temp, folder, relative('dist', path))
    await mkdir(dirname(target), { recursive: true })
    try {
      await link(path, target)
    } catch {
      await copyFile(path, target)
    }
  }
  execFileSync(
    'zip',
    ['-q', '-X', '-9', '-n', '.mp4:.jpg:.webp:.png:.woff2:.gz', '-r', join(temp, desktopZip), folder],
    { cwd: temp },
  )
  execFileSync('unzip', ['-tq', join(temp, desktopZip)])
  await publish(desktopZip)

  const problem = await macProblem()
  if (problem) {
    console.warn(`Skipped ${macZip}: ${problem}.`)
    if (await isFile(macZip))
      console.warn(`The existing ${macZip} is from an earlier run and is not in SHA256SUMS.txt.`)
  } else {
    // Leave out extended attributes so any unzip tool restores the exact signed
    // bundle, then prove it by checking the signature of an extracted copy.
    execFileSync('ditto', ['-c', '-k', '--keepParent', '--norsrc', '--noextattr', app, join(temp, macZip)])
    const extracted = join(temp, 'extracted')
    execFileSync('unzip', ['-q', join(temp, macZip), '-d', extracted])
    execFileSync('codesign', ['--verify', '--strict', join(extracted, 'Obscura Layman.app')], {
      stdio: 'inherit',
    })
    await publish(macZip)
  }

  const hashes = []
  for (const zip of release) {
    const sha = createHash('sha256')
    for await (const block of createReadStream(zip)) sha.update(block)
    hashes.push(sha.digest('hex') + '  ' + zip)
  }
  await writeFile('SHA256SUMS.txt', hashes.join('\n') + '\n')
} finally {
  await rm(temp, { recursive: true, force: true })
}
