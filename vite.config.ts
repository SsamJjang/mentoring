import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// base: './' keeps asset URLs relative, so one build works at the root
// (Cloudflare Pages) or under /mentoring/ (GitHub Pages project site).
// Routing is hash-based for the same reason — no server rewrites required.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: './',
})
