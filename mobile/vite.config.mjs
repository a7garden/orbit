import { defineConfig } from 'vite'
import { cpSync, copyFileSync } from 'node:fs'
import { localize } from '../scripts/ui-copy.mjs'

// Offline, single-script resources for the native shell. Not a web entry or
// part of the host's public dist. Nothing is fetched from a development server.
const outDir = '.build/mobile/Web'
export default defineConfig({
  publicDir: false,
  plugins: [
    localize,
    {
      name: 'orbit-bundled-resources',
      writeBundle() {
        copyFileSync('mobile/shell.html', outDir + '/shell.html')
        copyFileSync('public/axis.png', outDir + '/axis.png')
        cpSync('public/crew', outDir + '/crew', { recursive: true })
      },
    },
  ],
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  json: { namedExports: false, stringify: true },
  build: {
    target: 'safari17',
    outDir,
    emptyOutDir: true,
    lib: {
      entry: 'web/mobile/main.tsx',
      name: 'OrbitPhone',
      formats: ['iife'],
      fileName: () => 'orbit.js',
      cssFileName: 'orbit',
    },
  },
})
