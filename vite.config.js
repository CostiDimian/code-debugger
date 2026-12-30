import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
// Site-ul e servit din radacina domeniului custom (public/CNAME), deci base e '/'.
// Fara domeniu custom (username.github.io/code-debugger/), pune base: '/code-debugger/'.
export default defineConfig({
  plugins: [react()],
  base: '/',
  // problems.json can grow to several MB: emitting it as JSON.parse('...')
  // parses much faster than a giant JS object literal, which matters on phones.
  json: { stringify: true },
  build: {
    outDir: 'docs',    // GitHub Pages poate servi direct din /docs pe branch main
    emptyOutDir: true,
  },
})
