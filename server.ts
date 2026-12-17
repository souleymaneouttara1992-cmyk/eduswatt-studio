import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createStudioServer } from './server/app.ts';

async function startServer() {
  const port = Number(process.env.PORT || 3000);
  const { app, close } = createStudioServer(process.env.EDUSWATT_DATA_DIR);

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`EduSwatt Studio server listening on http://localhost:${port}`);
  });

  const shutdown = () => {
    close();
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

void startServer();
