// Link validation shared by every link field (builder buttons, nav/footer links,
// Facebook page fields). Only http(s), mailto: and in-page #anchors are allowed,
// so nothing like `javascript:` is ever saved.

/** True for '', '#anchor', '?page=…' (in-site page link), or an http(s)/mailto URL. */
export const isSafeLink = (v) => {
  const s = (v || '').trim()
  if (!s || s.startsWith('#') || s.startsWith('?page=')) return true
  try {
    return ['http:', 'https:', 'mailto:'].includes(new URL(s).protocol)
  } catch {
    return false
  }
}

/** True for '' or an http(s) link on facebook.com / fb.com (any subdomain). */
export const isFacebookLink = (v) => {
  const s = (v || '').trim()
  if (!s) return true
  try {
    const u = new URL(s)
    return ['http:', 'https:'].includes(u.protocol) && /(^|\.)(facebook\.com|fb\.com|fb\.me)$/i.test(u.hostname)
  } catch {
    return false
  }
}

export const LINK_HINT = 'Use a full link starting with https:// (or #section, mailto:).'
export const FB_HINT = 'Use your Facebook page link, e.g. https://facebook.com/yourpage'

/** Href that is safe to render: invalid values become '#'. */
export const safeHref = (v) => (isSafeLink(v) && v ? v.trim() : '#')
