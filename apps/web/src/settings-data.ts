export type Loaded<T> = { value: T; error: null } | { value: null; error: string };
