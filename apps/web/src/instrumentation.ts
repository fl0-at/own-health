/**
 * Validates the message catalogues once at server start (docs/adr/0012): an invalid
 * English catalogue, or test locales in the container image, stops the server
 * instead of failing on the first request. Other invalid catalogues are logged and
 * not offered.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('./instrumentation-node');
  }
}
