/** A server-side read for the page: the value, or a failure the page names in its own words. */
export type Loaded<T> = { value: T; failed: false } | { value: null; failed: true };
