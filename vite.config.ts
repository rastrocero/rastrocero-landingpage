import { copyFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/**
 * Cloudflare Pages serves 404.html, uncached, for any address that does not
 * exist. As a copy of the page it still opens the site (the router sends the
 * visitor to `/`). Without it Pages answers a missing /assets/ file with the
 * home page, and public/_headers would cache that answer for a year.
 */
function notFoundPage(): Plugin {
  let outDir = 'dist'
  return {
    name: 'not-found-page',
    apply: 'build',
    configResolved: (config) => {
      outDir = config.build.outDir
    },
    closeBundle: () => copyFileSync(`${outDir}/index.html`, `${outDir}/404.html`),
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), notFoundPage()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) {
            return 'vendor-react'
          }
        },
      },
    },
  },
})
