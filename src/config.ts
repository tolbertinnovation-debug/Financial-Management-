/**
 * Dropbox app key for cloud sync. It is public by design (PKCE sign-in has no secret), so it is
 * safe to commit. Leave empty to hide cloud sync. Can be overridden at build time with
 * VITE_DROPBOX_APP_KEY.
 */
export const DROPBOX_APP_KEY: string = import.meta.env.VITE_DROPBOX_APP_KEY || '';
