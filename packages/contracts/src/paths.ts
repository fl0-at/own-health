/** Paths of the implemented /api/v1 endpoints. */
export const API_V1_PATHS = {
  authLogin: '/api/v1/auth/login',
  authLogout: '/api/v1/auth/logout',
  authSession: '/api/v1/auth/session',
  healthLive: '/api/v1/health/live',
  healthReady: '/api/v1/health/ready',
} as const;

/** Cache policy sent with every /api/v1 response. */
export const NO_STORE_CACHE_CONTROL = 'private, no-store';
