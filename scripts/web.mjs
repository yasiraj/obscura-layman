// Build an allowlisted static site. The web encodes keep the source frame counts
// and dimensions. The native app bundles the original recordings.
import { copyFile, mkdir, mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
const site = 'output/operation-breakwater'
const clips = [
  ['Asteria-Matched-Views', 4650],
  ['Helios-07-Satellite', 2900],
  ['Skylark-04-Drone', 3000],
  ['Skylark-04-External', 3000],
  ['Asteria-Range-04', 3000],
]
const absent = []
for (const [name] of clips) {
  const path = join('recordings', name + '.mp4')
  if (!(await stat(path).catch(() => null))) absent.push(path)
}
if (absent.length) {
  console.error(
    `Missing ${absent.join(', ')}.\n` +
      'The recordings are not in the Git repository. Copy the recordings folder from\n' +
      'Obscura-Layman-Desktop.zip on the GitHub Releases page into the project root,\n' +
      'or run npm run render to recreate it. Then run npm run build again.',
  )
  process.exit(1)
}
if (!(await stat('dist/index.html').catch(() => null))) {
  console.error('Missing dist/index.html. Run npm run build first.')
  process.exit(1)
}
// Strike travels as a small page with separate files, not as the single offline file.
const game = 'output/strike-web'
execFileSync('npx', ['vite', 'build', '-c', 'vite.strike.config.ts', '--mode', 'web', '--logLevel', 'warn'], {
  stdio: 'inherit',
})
const dir = join(site, 'recordings')
await mkdir(dir, { recursive: true })
const temp = await mkdtemp(join(tmpdir(), 'breakwater-encode-'))
const probe = (path) =>
  JSON.parse(
    execFileSync('ffprobe', [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=codec_name,width,height,avg_frame_rate,nb_frames,duration',
      '-of',
      'json',
      path,
    ]),
  ).streams[0]
try {
  let bytes = 0
  for (const [name, rate] of clips) {
    const file = name + '.mp4'
    const source = join('recordings', file),
      dest = join(dir, file)
    const before = await stat(source),
      prev = await stat(dest).catch(() => null)
    if (process.argv.includes('--reencode') || !prev || prev.mtimeMs < before.mtimeMs) {
      console.log('Encoding ' + file)
      const encoded = join(temp, file)
      const args = [
        '-y',
        '-v',
        'error',
        '-nostdin',
        '-i',
        source,
        '-map',
        '0:v:0',
        '-an',
        '-map_metadata',
        '-1',
        '-vcodec',
        'libx264',
        '-threads',
        '3',
        '-preset',
        'veryslow',
        '-pix_fmt',
        'yuv420p',
        '-b:v',
        rate + 'k',
        '-g',
        '30',
        '-keyint_min',
        '30',
        '-sc_threshold',
        '0',
        '-passlogfile',
        join(temp, name),
      ]
      execFileSync('ffmpeg', [...args, '-pass', '1', '-f', 'null', '-'], { stdio: 'inherit' })
      execFileSync('ffmpeg', [...args, '-pass', '2', '-movflags', '+faststart', encoded], { stdio: 'inherit' })
      assert.deepEqual(probe(source), probe(encoded))
      await copyFile(encoded, dest)
    }
    assert.deepEqual(probe(source), probe(dest))
    const size = (await stat(dest)).size
    bytes += size
    console.log(file, size)
  }
  // Mac files, test screenshots, local state and source stay outside this folder.
  for (const name of ['index.html', 'NOTICES.txt']) {
    const output = join(site, name)
    await copyFile(join('dist', name), output)
    bytes += (await stat(output)).size
  }
  // File names carry a hash of their contents, so the folder is replaced as a whole.
  await rm(join(site, 'strike'), { recursive: true, force: true })
  await mkdir(join(site, 'strike'))
  for (const name of ['strike.html', ...(await readdir(join(game, 'strike'))).map((f) => join('strike', f))]) {
    assert(
      /^strike(\.html|\/[\w.-]+\.(js|css|webp|hdr|bin|m4a|png|woff2))$/.test(name),
      'Unexpected game file ' + name,
    )
    await copyFile(join(game, name), join(site, name))
    bytes += (await stat(join(site, name))).size
  }
  await copyFile('src/branding/social.png', join(site, 'social.png'))
  // Search engines stay out. Link preview bots may read the page and its image.
  const previews = [
    'facebookexternalhit',
    'Twitterbot',
    'LinkedInBot',
    'Slackbot',
    'Slackbot-LinkExpanding',
    'Slack-ImgProxy',
    'Discordbot',
    'TelegramBot',
    'WhatsApp',
    'SkypeUriPreview',
  ]
  await writeFile(
    join(site, 'robots.txt'),
    previews.map((name) => 'User-agent: ' + name + '\n').join('') + 'Allow: /\n\nUser-agent: *\nDisallow: /\n',
  )
  await writeFile(
    join(site, 'vercel.json'),
    JSON.stringify(
      {
        framework: null,
        buildCommand: null,
        outputDirectory: '.',
        installCommand: null,
        headers: [
          {
            source: '/(.*)',
            headers: [
              { key: 'X-Content-Type-Options', value: 'nosniff' },
              { key: 'Referrer-Policy', value: 'no-referrer' },
              { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
              {
                key: 'Content-Security-Policy',
                value:
                  "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' data: blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
              },
            ],
          },
          {
            source: '/strike/(.*)',
            headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
          },
          {
            source: '/recordings/(.*)',
            headers: [{ key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=3600' }],
          },
        ],
      },
      null,
      2,
    ) + '\n',
  )
  assert(bytes < 99000000, 'Static site exceeds the web release size budget')
  console.log('Ready', site, (bytes / 1000000).toFixed(2) + ' MB')
} finally {
  await rm(temp, { recursive: true, force: true })
}
