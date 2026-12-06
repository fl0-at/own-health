/** Paths of the implemented /api/v1 endpoints. */
export const API_V1_PATHS = {
  authLogin: '/api/v1/auth/login',
  authLogout: '/api/v1/auth/logout',
  authSession: '/api/v1/auth/session',
  healthLive: '/api/v1/health/live',
  healthReady: '/api/v1/health/ready',
  trackerOverview: '/api/v1/dashboard/overview',
  trackerDetail: '/api/v1/trackers/{trackerId}/dashboard',
  trackers: '/api/v1/trackers',
  tracker: '/api/v1/trackers/{trackerId}',
  trackerEntries: '/api/v1/trackers/{trackerId}/entries',
  trackerEntry: '/api/v1/trackers/{trackerId}/entries/{id}',
  entries: '/api/v1/entries',
  settings: '/api/v1/settings',
  profile: '/api/v1/profile',
} as const;

/** Cache policy sent with every /api/v1 response. */
export const NO_STORE_CACHE_CONTROL = 'private, no-store';
