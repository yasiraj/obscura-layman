// node work/strike-lab/valley-check.mjs
import { build } from 'vite'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const out = mkdtempSync(join(tmpdir(), 'valley-'))
await build({ configFile: false, logLevel: 'error', publicDir: false, build: { ssr: 'work/strike-lab/valley-check.ts', outDir: out, emptyOutDir: false, rolldownOptions: { output: { entryFileNames: 'check.mjs' } } }, ssr: { noExternal: true } })
await import(join(out, 'check.mjs'))
