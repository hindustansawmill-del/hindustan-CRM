import { createApp } from './_app.mjs';

let cachedApp = null;

export default function handler(req, res) {
  try {
    if (!cachedApp) {
      cachedApp = createApp();
    }
    return cachedApp(req, res);
  } catch (err) {
    console.error('Serverless API boot error:', err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        error: {
          code: 'SERVER_BOOT_ERROR',
          message: err instanceof Error ? err.message : 'Server failed to start',
        },
      })
    );
  }
}
