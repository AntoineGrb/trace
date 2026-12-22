import { defineConfig } from '@vite-pwa/assets-generator/config';

// Génère les icônes PNG de public/ à partir de public/favicon.svg :
// `npm run icons -w web`. Les fichiers générés sont commités.
const ACCENT = '#e6ff4c';

export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    transparent: {
      sizes: [64, 192, 512],
      favicons: [[48, 'favicon.ico']],
      padding: 0,
    },
    maskable: {
      sizes: [512],
      padding: 0.3,
      resizeOptions: { background: ACCENT },
    },
    apple: {
      sizes: [180],
      padding: 0.3,
      resizeOptions: { background: ACCENT },
    },
  },
  images: ['public/favicon.svg'],
});
