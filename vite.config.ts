import { execSync } from 'node:child_process'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

function readGit(command: string): string {
  try {
    return execSync(command, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return ''
  }
}

function resolveAppBuildInfo() {
  const envSha =
    process.env.WORKERS_CI_COMMIT_SHA ||
    process.env.CF_PAGES_COMMIT_SHA ||
    process.env.GITHUB_SHA ||
    ''
  const commit = readGit('git rev-parse --short=7 HEAD') || envSha.slice(0, 7) || 'dev'
  const commitDate = readGit('git show -s --format=%cs HEAD') || new Date().toISOString().slice(0, 10)
  const version = `${commitDate.replace(/-/g, '.')}+${commit}`
  return {
    version,
    commit,
    commitDate,
    repo: 'pewsheen/bambu-rfid',
  }
}

const appBuild = resolveAppBuildInfo()

export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(appBuild.version),
    __APP_COMMIT__: JSON.stringify(appBuild.commit),
    __APP_COMMIT_DATE__: JSON.stringify(appBuild.commitDate),
    __APP_REPO__: JSON.stringify(appBuild.repo),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/favicon.png'],
      manifest: {
        name: 'Bambu RFID Studio',
        short_name: 'Bambu RFID',
        description: 'Browse Bambu Lab filament RFID tags and write or emulate them via Chameleon Ultra (USB Serial & Bluetooth BLE).',
        theme_color: '#111618',
        background_color: '#f5f6f8',
        display: 'standalone',
        orientation: 'any',
        start_url: './',
        scope: './',
        icons: [
          {
            src: 'icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: 'icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        globPatterns: ['**/*.{js,css,html,ico,png,svg,json,bin}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.(?:googleapis|gstatic)\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts',
              expiration: {
                maxEntries: 12,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
            },
          },
        ],
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
        },
      },
    },
  },
  optimizeDeps: {
    exclude: ['serialport', 'webbluetooth'],
  },
  resolve: {
    alias: {
      // chameleon-ultra.js references Node-only optional adapters in some paths; browser uses Webble/Webserial
      serialport: '/src/lib/emptyModule.ts',
      webbluetooth: '/src/lib/emptyModule.ts',
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
