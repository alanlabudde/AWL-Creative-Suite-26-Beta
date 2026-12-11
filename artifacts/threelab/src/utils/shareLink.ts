/**
 * Build a shareable URL from a short share code.
 */
export function buildShareUrl(code: string): string {
  const basePath = import.meta.env.BASE_URL.endsWith('/')
    ? import.meta.env.BASE_URL
    : `${import.meta.env.BASE_URL}/`
  return `${window.location.origin}${basePath}s/${code}`
}

export function buildFavoritesShareUrl(code: string): string {
  const basePath = import.meta.env.BASE_URL.endsWith('/')
    ? import.meta.env.BASE_URL
    : `${import.meta.env.BASE_URL}/`
  return `${window.location.origin}${basePath}favorites/${code}`
}

/**
 * Extract a share code from the current URL path if present.
 * Matches /s/{code} pattern.
 */
export function getShareCodeFromUrl(): string | null {
  const basePath = import.meta.env.BASE_URL.replace(/\/$/, '')
  const appPath = window.location.pathname.slice(basePath.length) || '/'
  const match = appPath.match(/^\/s\/([a-z0-9]+)$/i)
  return match ? match[1] : null
}
