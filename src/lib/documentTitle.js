// Browser tab titles: "<page> · LCO & Organization".
export const SITE_NAME = 'LCO & Organization'

export const setDocumentTitle = (page) => {
  document.title = page ? `${page} · ${SITE_NAME}` : SITE_NAME
}

export const DEFAULT_FAVICON = '/favicon.png?v=3'

/** Point the tab icon at `href` (or back to the site icon when empty). */
export const setFavicon = (href) => {
  const link = document.querySelector('link[rel="icon"]')
  if (!link) return
  link.removeAttribute('type') // the org's icon may be PNG/ICO, not SVG
  link.href = href || DEFAULT_FAVICON
}
