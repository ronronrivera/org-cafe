import { supabase } from './supabaseClient'
import { slugify } from './slug'
import { isSafeLink } from './links'

export const PRESET_COLORS = ['#059669', '#0d9488', '#2563eb', '#4f46e5', '#c026d3', '#e11d48', '#ea580c', '#0f172a', '#ffffff']
export const CANVAS_W = 900

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2))

// ---- Component blocks (pre-built, picked from a library; devs add new ones) ----
// Structural / interactive components (their content is configured via props).
// Text-and-button blocks (Hero, CTA) are TEMPLATES instead — see newTemplateSection.
export const COMPONENTS = {
  header: { label: 'Header / Nav', defaults: { title: 'Organization', logo: '', links: [{ label: 'Home', href: '#' }, { label: 'About', href: '#' }], bg: '#0f766e', color: '#ffffff' } },
  cardgrid: { label: 'Card grid', defaults: { title: '', columns: 3, cards: [{ image: '', title: 'Card', text: 'Description' }, { image: '', title: 'Card', text: 'Description' }, { image: '', title: 'Card', text: 'Description' }] } },
  gallery: { label: 'Gallery', defaults: { images: [], columns: 3 } },
  carousel: { label: 'Carousel', defaults: { images: [], height: 360, interval: 3500, rounded: 16 } },
  footer: { label: 'Footer', defaults: { text: '© 2026 Organization', links: [{ label: 'Facebook', href: '#' }], bg: '#0f172a', color: '#e2e8f0' } },
}

// Templates: a canvas section pre-filled with movable/removable/editable elements.
export const TEMPLATES = { hero: 'Hero', cta: 'Call to action' }
export const newTemplateSection = (kind) => {
  const mk = (type, o) => { const b = newElement(type); return { ...b, ...o, style: { ...b.style, ...(o.style || {}) } } }
  if (kind === 'hero') {
    const s = newCanvasSection(380)
    s.background = { type: 'color', color: '#0f766e', image: null }
    s.elements = [
      mk('heading', { x: 150, y: 110, w: 600, content: 'Welcome', style: { fontSize: 48, color: '#ffffff', bold: true, align: 'center' } }),
      mk('text', { x: 200, y: 200, w: 500, content: 'Your organization tagline', style: { fontSize: 18, color: '#ffffff', align: 'center' } }),
      mk('button', { x: 370, y: 260, w: 160, h: 48, content: 'Learn more', href: '#', style: { fontSize: 16, color: '#0f766e', bg: '#ffffff', radius: 10, align: 'center' } }),
    ]
    return s
  }
  if (kind === 'cta') {
    const s = newCanvasSection(200)
    s.background = { type: 'color', color: '#059669', image: null }
    s.elements = [
      mk('heading', { x: 150, y: 48, w: 600, content: 'Ready to join us?', style: { fontSize: 30, color: '#ffffff', bold: true, align: 'center' } }),
      mk('button', { x: 370, y: 115, w: 160, h: 48, content: 'Join now', href: '#', style: { fontSize: 16, color: '#059669', bg: '#ffffff', radius: 10, align: 'center' } }),
    ]
    return s
  }
  return newCanvasSection()
}
// Default box height per component (also the coordinate space for overlay elements).
export const COMPONENT_HEIGHT = { header: 72, hero: 380, text: 220, button: 90, cta: 200, cardgrid: 340, gallery: 340, carousel: 360, footer: 150 }

// Component sections default to no section background (the block paints its own).
const NO_BG = { type: 'none', color: '#ffffff', image: null }

// `props` overrides the defaults (e.g. a header filled from the organization).
export const newComponentSection = (component, props = {}) => ({
  id: uid(),
  kind: 'component',
  component,
  anchor: '',
  props: { ...(COMPONENTS[component]?.defaults ?? {}), ...props },
  height: COMPONENTS[component]?.defaults?.height || COMPONENT_HEIGHT[component] || 300,
  background: { ...NO_BG },
  elements: [], // free elements overlaid on top of the component
})

// A freeform (Canva-style) design section.
export const newCanvasSection = (height = 600) => ({
  id: uid(),
  kind: 'canvas',
  anchor: '', // optional id on the public page, so nav links can point to #anchor
  height,
  background: { type: 'color', color: '#ffffff', image: null },
  elements: [],
})

export const newPage = (name = '') => ({ id: uid(), name, width: CANVAS_W, sections: [newCanvasSection()] })

// Pages are shown one at a time on the public site (/org/<slug>?page=<page slug>).
export const pageName = (p, i) => p?.name?.trim() || (i === 0 ? 'Home' : `Page ${i + 1}`)
export const pageSlug = (p, i) => slugify(pageName(p, i)) || `page-${i + 1}`
export const anchorSlug = (v = '') => slugify(v)

// Header / footer props filled from the organization instead of placeholders.
export const orgHeaderProps = (org = {}, pages = []) => ({
  title: org.org_name || 'Organization',
  logo: org.logo || '',
  links: pages.length > 1 ? pages.map((p, i) => ({ label: pageName(p, i), href: `?page=${pageSlug(p, i)}` })) : [],
})
export const orgFooterProps = (org = {}) => ({
  text: `© ${new Date().getFullYear()} ${org.org_name || 'Organization'}`,
  links: org.fb_page_link ? [{ label: 'Facebook', href: org.fb_page_link }] : [],
})

// Every link in a design that fails isSafeLink (button hrefs, nav/footer links).
export const findBadLinks = (config) => {
  const bad = []
  config.pages.forEach((p) => p.sections.forEach((s) => {
    ;(s.elements || []).forEach((e) => e.type === 'button' && !isSafeLink(e.href) && bad.push(e.href))
    ;(s.props?.links || []).forEach((l) => !isSafeLink(l.href) && bad.push(l.href))
  }))
  return bad
}

export const SECTION_GAPS = [0, 8, 16, 24]

export const defaultConfig = () => ({
  version: 4,
  accent: '#059669',
  sectionGap: 16, // px between stacked sections (same in builder and public view)
  background: { type: 'color', color: '#e2e8f0', image: null }, // backdrop behind the pages
  pages: [
    {
      id: uid(),
      width: CANVAS_W,
      sections: [
        {
          ...newCanvasSection(480),
          elements: [
            { id: uid(), type: 'heading', x: 80, y: 70, w: 620, content: 'Your Organization', style: { fontSize: 46, color: '#0f172a', bold: true, align: 'left' } },
            { id: uid(), type: 'text', x: 80, y: 150, w: 620, content: 'Drag anything anywhere. Add text, buttons, images, and videos.', style: { fontSize: 18, color: '#475569', bold: false, align: 'left' } },
          ],
        },
      ],
    },
  ],
})

export const newElement = (type, accent = '#059669') => {
  const base = { id: uid(), x: 120, y: 120 }
  switch (type) {
    case 'heading':
      return { ...base, type, w: 500, content: 'Heading', style: { fontSize: 36, color: accent, bold: true, align: 'left' } }
    case 'text':
      return { ...base, type, w: 500, content: 'Your text here…', style: { fontSize: 18, color: '#334155', bold: false, align: 'left' } }
    case 'button':
      return { ...base, type, w: 180, h: 46, content: 'Button', href: '', style: { fontSize: 16, color: '#ffffff', bg: accent, radius: 10, align: 'center' } }
    case 'image':
      return { ...base, type, w: 260, content: '', style: { radius: 12 } }
    case 'video':
      return { ...base, type, w: 400, content: '', style: { radius: 12 } } // content = file URL or YouTube link
    case 'shape':
      return { ...base, type, shape: 'rect', w: 160, h: 120, style: { bg: accent, radius: 8 } }
    default:
      return { ...base, type: 'text', w: 400, content: 'Text', style: { fontSize: 18, color: '#334155', bold: false, align: 'left' } }
  }
}

// Rough height of wrapped text (for sizing sections around it): ~0.52em per
// character at this width, line height 1.3 (matching CanvasElement text).
const textHeight = (text, fontSize, width) => {
  const perLine = Math.max(10, Math.floor(width / (fontSize * 0.52)))
  const lines = String(text).split('\n').reduce((n, para) => n + Math.max(1, Math.ceil(para.length / perLine)), 0)
  return Math.ceil(lines * fontSize * 1.3)
}

// The default page every org gets until its rep saves their own design. Built
// from ordinary builder pieces (header block, canvas sections, footer block),
// so every part stays editable. Brand colours: LCO green + gold.
export const seedConfigFromOrg = (org = {}) => {
  const c = defaultConfig()
  const W = CANVAS_W
  const GREEN = '#124e07'
  const GOLD = '#e2c473'
  const name = org.org_name || 'Organization'
  const council = org.org_categories?.category_name || org.category_name
  const mk = (type, o) => { const b = newElement(type); return { ...b, ...o, style: { ...b.style, ...(o.style || {}) } } }

  // Hero: logo, name, council tag, call-to-action buttons — centred vertically.
  const hero = newCanvasSection(400)
  hero.anchor = 'home'
  hero.background = org.background_image
    ? { type: 'image', image: org.background_image, color: GREEN, overlay: 55 }
    : { type: 'color', color: GREEN, image: null }
  const LOGO = 120
  const nameSize = name.length > 28 ? 40 : 52
  const nameH = textHeight(name, nameSize, W - 120)
  const buttons = [
    org.fb_page_link && { content: 'Facebook Page', href: org.fb_page_link, style: { color: GREEN, bg: '#ffffff' } },
    org.join_form_link && { content: 'Join us', href: org.join_form_link, style: { color: GREEN, bg: GOLD } },
  ].filter(Boolean)
  const contentH = (org.logo ? LOGO + 24 : 0) + nameH + 14 + 24 + (buttons.length ? 28 + 50 : 0)
  hero.height = Math.max(340, contentH + 150)
  let y = Math.round((hero.height - contentH) / 2)
  const heroEls = []
  if (!org.background_image) {
    // Soft decorative shapes on the plain green background.
    heroEls.push(mk('shape', { shape: 'ellipse', x: W - 260, y: -120, w: 380, h: 380, style: { bg: GOLD, opacity: 14 } }))
    heroEls.push(mk('shape', { shape: 'ellipse', x: -140, y: hero.height - 190, w: 320, h: 320, style: { bg: '#24b800', opacity: 22 } }))
  }
  if (org.logo) {
    // Fixed square box; "contain" fits any logo shape without cropping it.
    heroEls.push(mk('image', { x: W / 2 - LOGO / 2, y, w: LOGO, h: LOGO, lockRatio: true, content: org.logo, style: { radius: 0, fit: 'contain' } }))
    y += LOGO + 24
  }
  heroEls.push(mk('heading', { x: 60, y, w: W - 120, content: name, style: { fontSize: nameSize, color: '#ffffff', bold: true, align: 'center' } }))
  y += nameH + 14
  heroEls.push(mk('text', { x: 100, y, w: W - 200, content: [council, 'Caraga State University'].filter(Boolean).join('  ·  '), style: { fontSize: 16, color: GOLD, bold: true, align: 'center' } }))
  y += 24 + 28
  const bw = 200, gap = 20
  let bx = W / 2 - (buttons.length * bw + (buttons.length - 1) * gap) / 2
  buttons.forEach((b) => {
    heroEls.push(mk('button', { x: Math.round(bx), y, w: bw, h: 50, content: b.content, href: b.href, style: { fontSize: 16, radius: 999, ...b.style } }))
    bx += bw + gap
  })
  hero.elements = heroEls

  // About: gold accent line, heading, full description (section sized to fit it).
  const about = newCanvasSection(320)
  about.anchor = 'about'
  about.background = { type: 'color', color: '#ffffff', image: null }
  const desc = org.description || `${name} is a recognized student organization at Caraga State University.`
  const descH = textHeight(desc, 17, 760)
  about.elements = [
    mk('shape', { shape: 'rect', x: 70, y: 64, w: 56, h: 5, style: { bg: GOLD, radius: 3 } }),
    mk('heading', { x: 70, y: 84, w: 760, content: 'About us', style: { fontSize: 34, color: GREEN, bold: true, align: 'left' } }),
    mk('text', { x: 70, y: 148, w: 760, content: desc, style: { fontSize: 17, color: '#334155', bold: false, align: 'left' } }),
  ]
  about.height = Math.max(300, 148 + descH + 80)

  const navLinks = [{ label: 'About', href: '#about' }]
  if (org.fb_page_link) navLinks.push({ label: 'Facebook', href: org.fb_page_link })

  c.accent = '#24b800'
  c.sectionGap = 0
  c.background = { type: 'color', color: '#eef2ec', image: null }
  c.pages[0].sections = [
    // Header/footer paint their whole section, so there's no seam between sections.
    { ...newComponentSection('header', { ...orgHeaderProps(org, c.pages), links: navLinks, bg: GREEN, color: '#ffffff' }), background: { type: 'color', color: GREEN, image: null } },
    hero,
    about,
    // Footer content height (the builder re-measures it once a rep opens the page).
    { ...newComponentSection('footer', { ...orgFooterProps(org), bg: '#072c00', color: '#e2e8f0' }), height: org.fb_page_link ? 116 : 84, background: { type: 'color', color: '#072c00', image: null } },
  ]
  return c
}

const normalizeSection = (s) => {
  if (s?.kind === 'component') {
    return {
      id: s.id || uid(),
      kind: 'component',
      component: s.component,
      anchor: s.anchor || '',
      props: { ...(COMPONENTS[s.component]?.defaults ?? {}), ...(s.props ?? {}) },
      height: Number(s.height) || s.props?.height || COMPONENT_HEIGHT[s.component] || 300,
      background: { ...NO_BG, ...(s.background ?? {}) },
      elements: Array.isArray(s.elements) ? s.elements : [],
    }
  }
  return {
    id: s?.id || uid(),
    kind: 'canvas',
    anchor: s?.anchor || '',
    height: Number(s?.height) || 600,
    background: { type: 'color', color: '#ffffff', image: null, ...(s?.background ?? {}) },
    elements: Array.isArray(s?.elements) ? s.elements : [],
  }
}

const normalizePage = (p, fallbackW) => {
  // v4 page (has sections) or migrate a v3 page (has elements) into one canvas section.
  const sections = Array.isArray(p.sections)
    ? p.sections.map(normalizeSection)
    : [normalizeSection({ id: uid(), kind: 'canvas', height: p.height, background: p.background, elements: p.elements })]
  return { id: p.id || uid(), name: p.name || '', width: Number(p.width) || fallbackW || CANVAS_W, sections: sections.length ? sections : [newCanvasSection()] }
}

export const normalizeConfig = (config) => {
  const d = defaultConfig()
  if (!config) return d
  if (Array.isArray(config.pages)) {
    return {
      version: 4,
      accent: config.accent || d.accent,
      sectionGap: Number.isFinite(config.sectionGap) ? config.sectionGap : d.sectionGap,
      favicon: config.favicon || '', // browser tab icon for the public page (falls back to the org logo)
      background: { ...d.background, ...(config.background ?? {}) },
      pages: config.pages.length ? config.pages.map((p) => normalizePage(p, Number(config.width))) : d.pages,
    }
  }
  // very old v2 — single { page, elements } → one page, one canvas section
  if (Array.isArray(config.elements)) {
    return {
      version: 4,
      accent: config.page?.accent || d.accent,
      sectionGap: d.sectionGap,
      background: { ...d.background },
      pages: [normalizePage({ width: config.page?.width, height: config.page?.height, background: config.page?.background, elements: config.elements })],
    }
  }
  return d
}

// CSS for a section background ({ type: 'none' | 'color' | 'image', color, image, overlay }).
// `overlay` (0–80) darkens an image so text on top stays readable.
export const sectionBgStyle = (bg) => {
  if (!bg || bg.type === 'none') return {}
  if (bg.type === 'image' && bg.image) {
    const a = (bg.overlay || 0) / 100
    return {
      backgroundImage: `${a ? `linear-gradient(rgba(0,0,0,${a}), rgba(0,0,0,${a})), ` : ''}url(${bg.image})`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    }
  }
  return { backgroundColor: bg.color || '#ffffff' }
}

// "#0f766e" + transparency 40 → "rgba(15, 118, 110, 0.6)". Used for a block's own
// background colour (Header/Footer/CTA), whose text should stay solid.
export const fadeColor = (hex, transparency = 0) => {
  const t = Math.min(100, Math.max(0, Number(transparency) || 0))
  const h = String(hex || '').replace('#', '')
  if (!t || !/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(h)) return hex
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16))
  return `rgba(${r}, ${g}, ${b}, ${1 - t / 100})`
}

// Section background split for transparency (`bg.transparency`, 0–100). Solid
// backgrounds stay on the section itself; a see-through one is drawn on its
// own layer behind the content (z-index −1 inside an isolated section) so only
// the background fades — not the text, blocks, or elements on top.
export const sectionBgParts = (bg) => {
  const t = Number(bg?.transparency) || 0
  if (!bg || bg.type === 'none' || t <= 0) return { wrapper: sectionBgStyle(bg), layer: null }
  return {
    wrapper: { isolation: 'isolate' },
    layer: { position: 'absolute', inset: 0, zIndex: -1, pointerEvents: 'none', opacity: 1 - Math.min(100, t) / 100, ...sectionBgStyle(bg) },
  }
}

// Rendered height of an element, or null when it depends on the content (text).
// Images/videos keep their aspect via `ratio` (natural height / width), measured on
// load, unless the user set a height (`h`), which crops the media to fill the box.
export const elHeight = (el) => {
  if (typeof el.h === 'number') return el.h
  if (el.type === 'image') return el.ratio ? Math.round(el.w * el.ratio) : el.content ? null : 160
  if (el.type === 'video') return Math.round(el.w * (el.ratio && !getEmbedUrl(el.content) ? el.ratio : 9 / 16))
  return null
}

// Return a YouTube/Vimeo embed URL, or null if `url` is a direct video file.
export const getEmbedUrl = (url = '') => {
  const yt = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([\w-]{11})/)
  if (yt) return `https://www.youtube.com/embed/${yt[1]}`
  const vimeo = url.match(/vimeo\.com\/(\d+)/)
  if (vimeo) return `https://player.vimeo.com/video/${vimeo[1]}`
  return null
}

export async function getPageLayout(orgId) {
  const { data, error } = await supabase.from('page_layouts').select('config').eq('org_id', orgId).maybeSingle()
  if (error) return { config: null, error: error.message }
  return { config: data?.config ?? null, error: null }
}

export async function savePageLayout(orgId, config) {
  const { error } = await supabase.from('page_layouts').upsert({ org_id: orgId, config }, { onConflict: 'org_id' })
  return { error: error?.message ?? null }
}
