// Resolved instead of the real entry point by bundlers that target a browser
// or React Native (see the "exports" conditions in package.json).
throw new Error(
  '@ownhealth/database is server-only. It must never be imported from browser or mobile code.',
);

export {};
