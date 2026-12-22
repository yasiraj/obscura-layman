import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Strike is its own page, so the workspace never has to load the game.
// Default: one file that works from disk and in the Mac app.
// `--mode web`: a small page with separate files, which browsers download in parallel and keep.
export default defineConfig(({ mode }) => {
  const web = mode === 'web'
  return {
    base: './',
    plugins: web ? [] : [viteSingleFile()],
    publicDir: false,
    assetsInclude: ['**/*.bin', '**/*.hdr'],
    build: {
      target: 'es2022',
      outDir: web ? 'output/strike-web' : 'dist',
      assetsDir: 'strike',
      assetsInlineLimit: web ? 2_000 : 16_000_000,
      chunkSizeWarningLimit: 40_000,
      emptyOutDir: web,
      rolldownOptions: { input: 'strike.html' },
    },
  }
})
