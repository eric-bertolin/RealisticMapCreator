import { defineConfig } from '@playwright/test';

// Usa o Chrome já instalado e com janela, para medir a placa de vídeo de verdade.
export default defineConfig({
  testDir: 'testes',
  workers: 1,
  timeout: 60_000,
  use: {
    channel: 'chrome', headless: false, baseURL: 'http://localhost:4173',
    viewport: { width: 1920, height: 1080 },
    // Sem isto, o Chrome quase para de desenhar quando outra janela cobre a do teste.
    launchOptions: {
      args: ['--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows',
        '--disable-renderer-backgrounding',
        // `RTX=1 npm run test:tela` mede com a placa de vídeo dedicada. Sem isso, o Chrome escolhe a integrada.
        ...(process.env.RTX ? ['--force_high_performance_gpu'] : [])],
    },
  },
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173',
  },
});
