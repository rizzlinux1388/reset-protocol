import { resolve } from 'node:path'
import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  build: {
    emptyOutDir: true,
    lib: {
      entry: resolve(process.cwd(), 'src/launcher/main.ts'),
      formats: ['es'],
      fileName: () => 'main.js',
    },
    outDir: 'dist-jsg',
    target: 'es2022',
  },
})
