// Browser tab titles: "<page> · LCO & Organization".
export const SITE_NAME = 'LCO & Organization'

export const setDocumentTitle = (page) => {
  document.title = page ? `${page} · ${SITE_NAME}` : SITE_NAME
}
