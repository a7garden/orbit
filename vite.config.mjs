import { defineConfig } from 'vite'
import { localize } from './scripts/ui-copy.mjs'

export default defineConfig({ plugins: [localize], json: { namedExports: false, stringify: true } })
