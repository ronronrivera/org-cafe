import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowLeft, Save, ExternalLink, Loader2, Type, Heading1, Square, Image as ImageIcon, Film,
  Palette, Copy, ClipboardPaste, CopyPlus, Trash2, Bold, AlignLeft, AlignCenter, AlignRight, Plus,
  Undo2, Redo2, Move, Pen, Circle, Triangle, LayoutGrid, ChevronUp, ChevronDown, GalleryHorizontal, PanelTop,
  PanelBottom, Sparkles, Megaphone, Images, BringToFront, SendToBack, ArrowUp, ArrowDown, Lock, Unlock, X,
} from 'lucide-react'

const COMPONENT_ICONS = { header: PanelTop, hero: Sparkles, text: Type, button: Square, cta: Megaphone, cardgrid: LayoutGrid, gallery: Images, carousel: GalleryHorizontal, footer: PanelBottom }
import CanvasElement from '../components/CanvasElement'
import Block from '../components/blocks/Block'
import ComponentProps from '../components/blocks/ComponentProps'
import ConfirmModal from '../components/ConfirmModal'
import ColorField from '../components/ColorField'
import { getMyOrganization, uploadImage } from '../lib/organizations'
import {
  getPageLayout, savePageLayout, normalizeConfig, seedConfigFromOrg, newElement,
  newPage, newCanvasSection, newComponentSection, newTemplateSection, TEMPLATES, PRESET_COLORS, CANVAS_W, COMPONENTS,
  elHeight, getEmbedUrl, sectionBgParts, SECTION_GAPS, pageName, pageSlug, anchorSlug, orgHeaderProps, orgFooterProps, findBadLinks,
} from '../lib/pageBuilder'
import { slugify } from '../lib/slug'
import { isSafeLink, LINK_HINT } from '../lib/links'

// Measures its children and reports their height (for auto-sizing component sections).
const AutoHeight = ({ onHeight, children }) => {
  const ref = useRef(null)
  const cb = useRef(onHeight)
  cb.current = onHeight
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const report = () => cb.current(el.offsetHeight)
    report()
    const ro = new ResizeObserver(report)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return <div ref={ref}>{children}</div>
}

// Keep an element inside its section (W × H). Images/videos have no stored `h`;
// their height comes from the aspect ratio, so shrink the width if it would
// make them taller than the section. Text has no known height: only y ≥ 0.
const clampEl = (el, W, H) => {
  let w = Math.min(el.w, W)
  const aspectH = typeof el.h === 'number' ? null : elHeight(el)
  if (aspectH != null && aspectH > H && el.content) w = Math.min(w, Math.floor((H * el.w) / aspectH))
  const patch = { ...el, w: Math.max(40, Math.round(w)) }
  patch.x = Math.max(0, Math.min(W - patch.w, Math.round(el.x)))
  const h = typeof el.h === 'number' ? Math.min(el.h, H) : elHeight(patch)
  if (typeof el.h === 'number') patch.h = h
  patch.y = h != null ? Math.max(0, Math.min(H - h, Math.round(el.y))) : Math.max(0, Math.round(el.y))
  return patch
}

const SNAP = 6 // px — distance at which a dragged element snaps to the section's center lines

// Design JSON used to detect unsaved changes. Skips values the builder measures
// by itself (media aspect ratios, auto-fit component heights) — they aren't edits.
const designJson = (cfg) => JSON.stringify(cfg, function (k, v) {
  if (k === 'ratio') return undefined
  if (k === 'height' && this?.kind === 'component') return undefined
  return v
})

// Width a button needs to show its label on one line (label + 18px padding each side).
let measureCtx
const buttonFitWidth = (el) => {
  measureCtx ??= document.createElement('canvas').getContext('2d')
  measureCtx.font = `600 ${el.style?.fontSize || 16}px ${getComputedStyle(document.body).fontFamily}`
  return Math.ceil(measureCtx.measureText(el.content || '').width) + 40
}

const PageBuilder = () => {
  const navigate = useNavigate()
  const dragRef = useRef(null)
  const mainRef = useRef(null)
  const resizeRef = useRef(null)
  const widthRef = useRef(null)
  const drawRef = useRef(null)

  const [org, setOrg] = useState(null)
  const [config, setConfig] = useState(null)
  const [current, setCurrent] = useState(0)
  const [activeSectionId, setActiveSectionId] = useState(null)
  const [selectedId, setSelectedId] = useState(null) // element id
  const [selectedSectionId, setSelectedSectionId] = useState(null) // component section id
  const [clipboard, setClipboard] = useState(null)
  const [menu, setMenu] = useState(null)
  const [tab, setTab] = useState('text')
  const [tool, setTool] = useState('select')
  const [penColor, setPenColor] = useState('#111827')
  const [penWidth, setPenWidth] = useState(4)
  const [drawPreview, setDrawPreview] = useState(null)
  const [guides, setGuides] = useState(null) // center guides while dragging
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [msg, setMsg] = useState(null) // { type, text, details?: string[] }
  const msgTimer = useRef(null)
  const [savedJson, setSavedJson] = useState(null)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [deleteSecId, setDeleteSecId] = useState(null)

  // history
  const historyRef = useRef([])
  const futureRef = useRef([])
  const lastCommitRef = useRef(0)
  const [canUndo, setCanUndo] = useState(false)
  const [canRedo, setCanRedo] = useState(false)

  useEffect(() => {
    let active = true
    ;(async () => {
      const { data: o, error } = await getMyOrganization()
      if (!active) return
      if (error || !o) { setLoadError(error || 'No organization found.'); setLoading(false); return }
      setOrg(o)
      const { config: saved } = await getPageLayout(o.org_id)
      if (!active) return
      const cfg = saved ? normalizeConfig(saved) : seedConfigFromOrg(o)
      setConfig(cfg)
      setSavedJson(designJson(cfg))
      const firstCanvas = cfg.pages[0].sections.find((s) => s.kind === 'canvas')
      setActiveSectionId(firstCanvas?.id ?? cfg.pages[0].sections[0]?.id ?? null)
      setLoading(false)
    })()
    return () => { active = false }
  }, [])

  // ---- unsaved changes ----
  const dirty = useMemo(() => savedJson !== null && config !== null && designJson(config) !== savedJson, [config, savedJson])
  useEffect(() => {
    if (!dirty) return
    const warn = (e) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  const exitBuilder = () => navigate('/dashboard?tab=builder')
  const leave = () => (dirty ? setConfirmLeave(true) : exitBuilder())

  // Status line in the top bar. Errors clear after 6s (longer with a file list);
  // a new message replaces the old one.
  const flash = (m, ms = m?.type === 'error' ? (m.details ? 12000 : 6000) : m?.type === 'info' ? 0 : 2500) => {
    clearTimeout(msgTimer.current)
    setMsg(m)
    if (m && ms) msgTimer.current = setTimeout(() => setMsg(null), ms)
  }

  // ---- history ----
  const snapshot = (coalesce = false) => {
    if (!config) return
    const now = Date.now()
    if (coalesce && now - lastCommitRef.current < 500) return
    const hist = historyRef.current
    if (hist.length && hist[hist.length - 1] === config) return
    lastCommitRef.current = now
    historyRef.current = [...hist, config].slice(-60)
    futureRef.current = []
    setCanUndo(true); setCanRedo(false)
  }
  const undo = () => {
    const hist = historyRef.current
    if (!hist.length) return
    futureRef.current = [...futureRef.current, config]
    historyRef.current = hist.slice(0, -1)
    setConfig(hist[hist.length - 1])
    setSelectedId(null); setSelectedSectionId(null); setMenu(null)
    setCanUndo(historyRef.current.length > 0); setCanRedo(true)
  }
  const redo = () => {
    const fut = futureRef.current
    if (!fut.length) return
    historyRef.current = [...historyRef.current, config]
    futureRef.current = fut.slice(0, -1)
    setConfig(fut[fut.length - 1])
    setSelectedId(null); setSelectedSectionId(null); setMenu(null)
    setCanRedo(futureRef.current.length > 0); setCanUndo(true)
  }

  // ---- element ops (id-based across all canvas sections) ----
  const mapAllElements = (fn) =>
    setConfig((c) => ({
      ...c,
      pages: c.pages.map((p) => ({
        ...p,
        sections: p.sections.map((s) => ({ ...s, elements: fn(s.elements || [], p, s) })),
      })),
    }))
  const updateEl = (id, patch) => { snapshot(true); mapAllElements((els) => els.map((e) => (e.id === id ? { ...e, ...patch } : e))) }
  const updateStyle = (id, patch) => { snapshot(true); mapAllElements((els) => els.map((e) => (e.id === id ? { ...e, style: { ...e.style, ...patch } } : e))) }
  const deleteEl = (id) => { snapshot(); mapAllElements((els) => els.filter((e) => e.id !== id)); setSelectedId((s) => (s === id ? null : s)) }
  // Position/size change that stays inside the section (arrow keys, X/Y/W inputs).
  const moveEl = (id, patch) => { snapshot(true); mapAllElements((els, p, s) => els.map((e) => (e.id === id ? clampEl({ ...e, ...patch }, p.width, s.height) : e))) }
  // Button edits that can change the label's width grow the button to fit on one line.
  const editButton = (id, patch = {}, stylePatch = {}) => {
    snapshot(true)
    mapAllElements((els, p, s) => els.map((e) => {
      if (e.id !== id) return e
      const next = { ...e, ...patch, style: { ...e.style, ...stylePatch } }
      return clampEl({ ...next, w: Math.max(e.w, buttonFitWidth(next)) }, p.width, s.height)
    }))
  }
  // Width/height from the panel; with "Lock ratio" on, the other side follows.
  // Images keep their proportions by default (lock on); with the lock off a typed
  // height is stored as `h` and the picture is cropped to fill the box.
  const isLocked = (el) => el.lockRatio ?? (el.type === 'image' || el.type === 'video')
  const resizeEl = (el, dim, v) => {
    const patch = { [dim]: v }
    const curH = elHeight(el)
    if (isLocked(el) && curH && el.w > 0) {
      if (dim === 'w') { if (typeof el.h === 'number') patch.h = Math.max(24, Math.round((v * el.h) / el.w)) }
      else { patch.w = Math.max(40, Math.round((v * el.w) / curH)); if (typeof el.h !== 'number') delete patch.h }
    }
    moveEl(el.id, patch)
  }
  // Layer order = order in section.elements (later draws on top). dir: 'front' | 'back' | +1 | -1
  const moveLayer = (id, dir) => {
    snapshot()
    mapAllElements((els) => {
      const i = els.findIndex((e) => e.id === id)
      if (i < 0) return els
      const a = [...els]
      const [el] = a.splice(i, 1)
      const j = dir === 'front' ? a.length : dir === 'back' ? 0 : Math.max(0, Math.min(a.length, i + dir))
      a.splice(j, 0, el)
      return a
    })
  }
  // Store an image/video's natural aspect ratio once it loads (no history entry),
  // so its height is known for clamping and center snapping.
  const setMediaRatio = (id, ratio) => {
    if (!(ratio > 0)) return
    setConfig((c) => {
      let changed = false
      const pages = c.pages.map((p) => ({
        ...p,
        sections: p.sections.map((s) => ({
          ...s,
          elements: (s.elements || []).map((e) => {
            if (e.id !== id || Math.abs((e.ratio || 0) - ratio) < 0.001) return e
            changed = true
            return clampEl({ ...e, ratio }, p.width, s.height)
          }),
        })),
      }))
      return changed ? { ...c, pages } : c
    })
  }

  // Center of the part of the section that is visible on screen, nudged 24px
  // down-right past any element already starting there.
  const placeInView = (el, sec, W) => {
    const secRect = document.getElementById(`sec-${sec.id}`)?.getBoundingClientRect()
    const mainRect = mainRef.current?.getBoundingClientRect()
    const w = Math.min(el.w, W)
    const h = elHeight(el) ?? (el.style?.fontSize ? Math.round(el.style.fontSize * 1.4) : 40)
    let x = Math.round(W / 2 - w / 2)
    let y = Math.round(sec.height / 2 - h / 2)
    if (secRect && mainRect) {
      const top = Math.max(secRect.top, mainRect.top)
      const bottom = Math.min(secRect.bottom, mainRect.bottom)
      if (bottom > top) y = Math.round((top + bottom) / 2 - secRect.top - h / 2)
    }
    const taken = (px, py) => (sec.elements || []).some((e) => Math.abs(e.x - px) < 8 && Math.abs(e.y - py) < 8)
    for (let i = 0; i < 20 && taken(x, y); i++) { x += 24; y += 24 }
    return { ...el, x, y }
  }

  // `place`: put a brand-new element in view (duplicate/paste keep their offset).
  const addToSection = (el, place = false) => {
    const p = config.pages[current]
    const sec = p.sections.find((s) => s.id === activeSectionId) || p.sections[0]
    if (!sec) {
      flash({ type: 'error', text: 'Add a section first — use the Sections tab.' })
      setTab('sections')
      return
    }
    if (place) el = placeInView(el, sec, p.width)
    snapshot()
    setConfig((c) => ({
      ...c,
      pages: c.pages.map((pg, pi) => (pi === current ? {
        ...pg,
        sections: pg.sections.map((s) => (s.id === sec.id ? { ...s, elements: [...(s.elements || []), clampEl(el, pg.width, s.height)] } : s)),
      } : pg)),
    }))
    setSelectedId(el.id); setSelectedSectionId(null)
    setTimeout(() => document.getElementById(`el-${el.id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 50)
  }
  const addEl = (type) => addToSection(newElement(type, config.accent), true)
  const addShape = (shape) => addToSection({ ...newElement('shape', config.accent), shape, ...(shape === 'ellipse' ? { w: 160, h: 160 } : {}) }, true)
  const duplicateEl = (id) => {
    const el = config.pages.flatMap((p) => p.sections).flatMap((s) => s.elements || []).find((e) => e.id === id)
    if (el) addToSection({ ...el, id: crypto.randomUUID(), x: el.x + 24, y: el.y + 24 })
  }
  const copyEl = (id) => {
    const el = config.pages.flatMap((p) => p.sections).flatMap((s) => s.elements || []).find((e) => e.id === id)
    if (el) setClipboard(el)
  }
  const pasteEl = () => { if (clipboard) addToSection({ ...clipboard, id: crypto.randomUUID(), x: clipboard.x + 24, y: clipboard.y + 24 }) }

  // ---- section ops ----
  const patchSection = (id, fn) => setConfig((c) => ({ ...c, pages: c.pages.map((p, pi) => (pi === current ? { ...p, sections: p.sections.map((s) => (s.id === id ? fn(s) : s)) } : p)) }))
  const patchSectionBg = (id, patch) => { snapshot(true); patchSection(id, (s) => ({ ...s, background: { ...s.background, ...patch } })) }
  const setSectionHeight = (id, h) => { snapshot(true); patchSection(id, (s) => ({ ...s, height: Math.max(120, h) })) }
  // Auto-fit a component section to its measured content (no history entry).
  const setSectionHeightSilent = (id, h) =>
    setConfig((c) => ({ ...c, pages: c.pages.map((p) => ({ ...p, sections: p.sections.map((s) => (s.id === id && s.kind === 'component' && Math.abs((s.height || 0) - h) > 1 ? { ...s, height: Math.round(h) } : s)) })) }))
  const updateComponentProps = (id, patch) => { snapshot(true); patchSection(id, (s) => ({ ...s, props: { ...s.props, ...patch } })) }
  const addSection = (section) => {
    snapshot()
    setConfig((c) => ({
      ...c,
      pages: c.pages.map((p, pi) => {
        if (pi !== current) return p
        const arr = [...p.sections]
        const footerAt = arr.length && arr[arr.length - 1].component === 'footer' ? arr.length - 1 : arr.length
        const at = section.component === 'header' ? 0 : section.component === 'footer' ? arr.length : footerAt
        arr.splice(at, 0, section)
        return { ...p, sections: arr }
      }),
    }))
    setTimeout(() => document.getElementById(`sec-${section.id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 50)
    setActiveSectionId(section.id)
    if (section.kind === 'component') { setSelectedSectionId(section.id); setSelectedId(null); setTab('design') }
  }
  const deleteSection = (id) => {
    snapshot()
    setConfig((c) => ({ ...c, pages: c.pages.map((p, pi) => (pi === current ? { ...p, sections: p.sections.filter((s) => s.id !== id) } : p)) }))
    setSelectedSectionId((s) => (s === id ? null : s))
    setSelectedId(null)
  }
  const moveSection = (id, dir) => {
    snapshot()
    setConfig((c) => ({
      ...c,
      pages: c.pages.map((p, pi) => {
        if (pi !== current) return p
        const arr = [...p.sections]
        const idx = arr.findIndex((s) => s.id === id)
        const j = idx + dir
        if (idx < 0 || j < 0 || j >= arr.length) return p
        ;[arr[idx], arr[j]] = [arr[j], arr[idx]]
        return { ...p, sections: arr }
      }),
    }))
  }

  // ---- page ops ----
  // Header/footer start filled from the organization, not placeholders.
  const addComponent = (key) => addSection(newComponentSection(key, key === 'header' ? orgHeaderProps(org, config.pages) : key === 'footer' ? orgFooterProps(org) : {}))
  const renamePage = (name) => { snapshot(true); setConfig((c) => ({ ...c, pages: c.pages.map((p, i) => (i === current ? { ...p, name } : p)) })) }
  const addPage = () => { snapshot(); const ni = config.pages.length; setConfig((c) => ({ ...c, pages: [...c.pages, newPage(`Page ${ni + 1}`)] })); setCurrent(ni); setSelectedId(null); setSelectedSectionId(null) }
  const deletePage = () => { if (config.pages.length <= 1) return; snapshot(); setConfig((c) => ({ ...c, pages: c.pages.filter((_, i) => i !== current) })); setSelectedId(null); setCurrent((i) => Math.max(0, i - 1)) }

  // ---- drag (pointer capture) ----
  const onElDown = (e, el, sectionId) => {
    e.stopPropagation()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    snapshot()
    setActiveSectionId(sectionId)
    setSelectedId(el.id); setSelectedSectionId(null); setMenu(null)
    dragRef.current = { id: el.id, srcSection: sectionId, startX: e.clientX, startY: e.clientY, origX: el.x, origY: el.y, pid: e.pointerId }
  }
  const onElMove = (e) => {
    const d = dragRef.current
    if (!d || d.pid !== e.pointerId) return
    let x = Math.round(d.origX + e.clientX - d.startX)
    let y = Math.round(d.origY + e.clientY - d.startY)
    // Snap the element's center to the section's center lines.
    const p = config.pages[current]
    const sec = p.sections.find((s) => s.id === d.srcSection)
    const el = sec?.elements.find((it) => it.id === d.id)
    if (el) {
      const W = p.width; const H = sec.height
      const w = Math.min(el.w, W)
      const h = elHeight(el) ?? document.getElementById(`el-${el.id}`)?.offsetHeight ?? null
      const v = Math.abs(x + w / 2 - W / 2) <= SNAP
      const hz = h != null && Math.abs(y + h / 2 - H / 2) <= SNAP
      if (v) x = Math.round(W / 2 - w / 2)
      if (hz) y = Math.round(H / 2 - h / 2)
      const c = clampEl({ ...el, x, y }, W, H)
      setGuides({ sectionId: sec.id, v, h: hz, x: c.x, y: c.y })
    }
    mapAllElements((els, p, s) => els.map((el) => (el.id === d.id ? clampEl({ ...el, x, y }, p.width, s.height) : el)))
  }
  const onElUp = (e) => {
    const d = dragRef.current
    if (!d || d.pid !== e.pointerId) return
    dragRef.current = null
    setGuides(null)
    // Reassign to whichever canvas section the element was dropped over.
    setConfig((c) => {
      let el
      c.pages.forEach((p) => p.sections.forEach((s) => { const f = (s.elements || []).find((x) => x.id === d.id); if (f) el = f }))
      const srcRect = document.getElementById(`sec-${d.srcSection}`)?.getBoundingClientRect()
      if (!el || !srcRect) return c
      const absTop = srcRect.top + el.y
      const absLeft = srcRect.left + el.x
      let target = null
      let targetRect = null
      c.pages.forEach((p) => p.sections.forEach((s) => {
        const r = document.getElementById(`sec-${s.id}`)?.getBoundingClientRect()
        if (r && absTop >= r.top && absTop <= r.bottom) { target = s; targetRect = r }
      }))
      if (!target || target.id === d.srcSection) return c
      const moved = clampEl({ ...el, x: Math.round(absLeft - targetRect.left), y: Math.round(absTop - targetRect.top) }, targetRect.width, target.height)
      return {
        ...c,
        pages: c.pages.map((p) => ({
          ...p,
          sections: p.sections.map((s) => {
            if (s.id === d.srcSection) return { ...s, elements: (s.elements || []).filter((x) => x.id !== d.id) }
            if (s.id === target.id) return { ...s, elements: [...(s.elements || []), moved] }
            return s
          }),
        })),
      }
    })
  }

  // ---- resize element ----
  const onResizeDown = (e, el, corner, sectionId) => {
    e.stopPropagation()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    snapshot()
    setActiveSectionId(sectionId)
    // Top/bottom handles on an image start from its current (proportional) height.
    const origH = typeof el.h === 'number' ? el.h : (el.type === 'image' || el.type === 'video') && corner.length === 1 && 'ns'.includes(corner) ? elHeight(el) ?? undefined : undefined
    resizeRef.current = { id: el.id, corner, startX: e.clientX, startY: e.clientY, origW: el.w, origX: el.x, origH, origY: el.y, pid: e.pointerId }
  }
  const onResizeMove = (e) => {
    const r = resizeRef.current
    if (!r || r.pid !== e.pointerId) return
    const dx = e.clientX - r.startX
    const dy = e.clientY - r.startY
    mapAllElements((els, p, s) => els.map((el) => {
      if (el.id !== r.id) return el
      const W = p.width; const H = s.height
      let w = r.origW; let x = r.origX
      if (r.corner.includes('e')) w = r.origW + dx
      if (r.corner.includes('w')) { w = r.origW - dx; x = r.origX + dx }
      const patch = {}
      patch.w = Math.min(W, Math.max(40, Math.round(w)))
      patch.x = Math.max(0, Math.min(W - patch.w, Math.round(x)))
      if (typeof r.origH === 'number') {
        let h = r.origH; let y = r.origY
        if (r.corner.includes('s')) h = r.origH + dy
        if (r.corner.includes('n')) { h = r.origH - dy; y = r.origY + dy }
        // Corner drag with "Lock ratio" on, or Shift held, keeps the proportions.
        if (r.corner.length === 2 && (isLocked(el) || e.shiftKey)) {
          h = (patch.w * r.origH) / r.origW
          if (r.corner.includes('n')) y = r.origY + r.origH - h
        }
        patch.h = Math.min(H, Math.max(24, Math.round(h)))
        patch.y = Math.max(0, Math.min(H - patch.h, Math.round(y)))
        return { ...el, ...patch }
      }
      return clampEl({ ...el, ...patch }, W, H)
    }))
  }
  const onResizeUp = (e) => { if (resizeRef.current?.pid === e.pointerId) resizeRef.current = null }

  // ---- page width resize ----
  const maxCanvasWidth = () => Math.max(320, (mainRef.current?.clientWidth || window.innerWidth) - 64)
  const pw = (p) => (Number.isFinite(p?.width) && p.width >= 320 ? p.width : CANVAS_W)
  const onWidthDown = (e) => {
    e.stopPropagation()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    snapshot()
    widthRef.current = { startX: e.clientX, origW: pw(config.pages[current]), pid: e.pointerId }
  }
  const onWidthMove = (e) => {
    const r = widthRef.current
    if (!r || r.pid !== e.pointerId) return
    const w = Math.max(320, Math.min(maxCanvasWidth(), Math.round(r.origW + (e.clientX - r.startX))))
    setConfig((c) => ({ ...c, pages: c.pages.map((p, i) => (i === current ? { ...p, width: w } : p)) }))
  }
  const onWidthUp = (e) => { if (widthRef.current?.pid === e.pointerId) widthRef.current = null }

  const openMenu = (e, el, sectionId) => { e.preventDefault(); setActiveSectionId(sectionId); setSelectedId(el.id); setSelectedSectionId(null); setMenu({ x: e.clientX, y: e.clientY }) }

  // ---- pen / section select ----
  // Pointer capture keeps reporting moves outside the section; keep strokes inside it.
  const clampPt = (d, px, py) => [Math.round(Math.max(0, Math.min(d.W, px))), Math.round(Math.max(0, Math.min(d.H, py)))]
  const onSecDown = (e, section) => {
    setActiveSectionId(section.id)
    if (tool === 'pen') {
      e.stopPropagation()
      e.currentTarget.setPointerCapture?.(e.pointerId)
      const rect = e.currentTarget.getBoundingClientRect()
      drawRef.current = { sectionId: section.id, pid: e.pointerId, W: rect.width, H: rect.height, pts: [] }
      drawRef.current.pts.push(clampPt(drawRef.current, e.clientX - rect.left, e.clientY - rect.top))
      setDrawPreview({ sectionId: section.id, pts: drawRef.current.pts })
    } else {
      // Clicking a section's background selects it (component → show its props).
      setSelectedId(null)
      setMenu(null)
      setSelectedSectionId(section.kind === 'component' ? section.id : null)
    }
  }
  const onSecMove = (e) => {
    const d = drawRef.current
    if (!d || d.pid !== e.pointerId) return
    const rect = document.getElementById(`sec-${d.sectionId}`).getBoundingClientRect()
    d.pts.push(clampPt(d, e.clientX - rect.left, e.clientY - rect.top))
    setDrawPreview({ sectionId: d.sectionId, pts: [...d.pts] })
  }
  const onSecUp = (e) => {
    const d = drawRef.current
    if (!d || d.pid !== e.pointerId) return
    drawRef.current = null; setDrawPreview(null)
    if (d.pts.length < 2) return
    const xs = d.pts.map((p) => p[0]); const ys = d.pts.map((p) => p[1])
    const pad = penWidth
    const x = Math.min(...xs) - pad; const y = Math.min(...ys) - pad
    const w = Math.max(...xs) - Math.min(...xs) + pad * 2; const h = Math.max(...ys) - Math.min(...ys) + pad * 2
    const local = d.pts.map(([px, py]) => [px - x, py - y])
    const el = { id: crypto.randomUUID(), type: 'draw', x, y, w, h, vbW: w, vbH: h, points: local, style: { stroke: penColor, strokeWidth: penWidth } }
    snapshot()
    setConfig((c) => ({ ...c, pages: c.pages.map((p, pi) => (pi === current ? { ...p, sections: p.sections.map((s) => (s.id === d.sectionId ? { ...s, elements: [...s.elements, el] } : s)) } : p)) }))
    // Stay in pen mode for the next stroke (Esc or the Pen button stops it).
  }

  // keyboard
  useEffect(() => {
    const onKey = (e) => {
      const t = e.target.tagName
      if (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT' || e.target.isContentEditable) return
      const mod = e.ctrlKey || e.metaKey
      if (e.key === 'Escape' && tool === 'pen') { setTool('select'); return }
      if (mod && selectedId && (e.code === 'BracketRight' || e.code === 'BracketLeft')) {
        e.preventDefault()
        const up = e.code === 'BracketRight'
        moveLayer(selectedId, e.shiftKey ? (up ? 'front' : 'back') : (up ? 1 : -1))
      }
      else if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo() }
      else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo() }
      else if (mod && e.key.toLowerCase() === 'c') selectedId && copyEl(selectedId)
      else if (mod && e.key.toLowerCase() === 'v') pasteEl()
      else if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); selectedId && duplicateEl(selectedId) }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) { e.preventDefault(); deleteEl(selectedId) }
      else if (selectedId && e.key.startsWith('Arrow')) {
        e.preventDefault()
        const step = e.shiftKey ? 10 : 1
        const el = config.pages.flatMap((p) => p.sections).flatMap((s) => s.elements || []).find((x) => x.id === selectedId)
        if (!el) return
        if (e.key === 'ArrowLeft') moveEl(el.id, { x: el.x - step })
        if (e.key === 'ArrowRight') moveEl(el.id, { x: el.x + step })
        if (e.key === 'ArrowUp') moveEl(el.id, { y: el.y - step })
        if (e.key === 'ArrowDown') moveEl(el.id, { y: el.y + step })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedId, clipboard, config, current, activeSectionId, tool]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (!menu) return; const close = () => setMenu(null); window.addEventListener('click', close); return () => window.removeEventListener('click', close) }, [menu])

  const badLinks = findBadLinks(config ?? { pages: [] })
  const save = async () => {
    if (badLinks.length) { flash({ type: 'error', text: `Fix ${badLinks.length} invalid link${badLinks.length > 1 ? 's' : ''} before saving. ${LINK_HINT}` }); return false }
    setSaving(true); flash(null)
    const json = designJson(config)
    const { error } = await savePageLayout(org.org_id, config)
    setSaving(false)
    flash(error ? { type: 'error', text: error } : { type: 'success', text: 'Design saved.' })
    if (!error) setSavedJson(json)
    return !error
  }

  // Generic image upload → calls cb(url). Used by component prop editors.
  const uploadImageFor = async (file, cb) => {
    if (!file) return
    setUploading(true)
    const { url, error } = await uploadImage(org.org_id, file, 'block')
    setUploading(false)
    if (error) return flash({ type: 'error', text: error })
    cb(url)
  }

  // Several images, one after another (gallery / carousel). At most `max` are
  // uploaded; each file is still checked for type and size by uploadImage.
  const uploadImagesFor = async (files, max, cb) => {
    if (!files?.length) return
    const list = files.slice(0, Math.max(0, max))
    const skipped = files.length - list.length
    const urls = []
    const errors = []
    setUploading(true)
    for (let i = 0; i < list.length; i++) {
      flash({ type: 'info', text: `Uploading ${i + 1} of ${list.length}…` })
      const { url, error } = await uploadImage(org.org_id, list[i], 'block')
      if (error) errors.push(error.includes(list[i].name) ? error : `${list[i].name}: ${error}`)
      else urls.push(url)
    }
    setUploading(false)
    if (urls.length) cb(urls)
    if (skipped) errors.push(`${files.slice(list.length).map((f) => f.name).join(', ')}: skipped — this block is full.`)
    if (errors.length) return flash({ type: 'error', text: `${urls.length} added, ${errors.length} not uploaded:`, details: errors })
    flash({ type: 'success', text: `${urls.length} image${urls.length > 1 ? 's' : ''} added.` })
  }

  const uploadMedia = async (file, kind, targetId) => {
    if (!file) return
    setUploading(true)
    const { url, error } = await uploadImage(org.org_id, file, kind)
    setUploading(false)
    if (error) return flash({ type: 'error', text: error })
    if (kind === 'backdrop') { snapshot(); return setConfig((c) => ({ ...c, background: { type: 'image', image: url, color: c.background?.color } })) }
    if (kind === 'secbg') return patchSectionBg(targetId, { type: 'image', image: url })
    if (kind === 'favicon') { snapshot(); return setConfig((c) => ({ ...c, favicon: url })) }
    if (kind === 'headerlogo') return updateComponentProps(targetId, { logo: url })
    if (kind === 'shapefill') return updateStyle(targetId, { fill: 'image', image: url })
    if (kind === 'carousel') {
      snapshot()
      return setConfig((c) => ({ ...c, pages: c.pages.map((p, pi) => (pi === current ? { ...p, sections: p.sections.map((s) => (s.id === targetId ? { ...s, props: { ...s.props, images: [...(s.props.images || []), url] } } : s)) } : p)) }))
    }
    if (targetId && (kind === 'img' || kind === 'vid')) return updateEl(targetId, { content: url })
    addToSection({ ...newElement(kind === 'vid' ? 'video' : 'image', config.accent), content: url }, true)
  }

  if (loading) return <div className="flex h-screen items-center justify-center gap-2 text-slate-400"><Loader2 className="h-5 w-5 animate-spin" /> Loading builder…</div>
  if (loadError) return (
    <div className="flex h-screen flex-col items-center justify-center gap-4">
      <p className="text-red-600">{loadError}</p>
      <button onClick={() => navigate('/dashboard')} className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white">Back to dashboard</button>
    </div>
  )

  const page = config.pages[current]
  const selected = config.pages.flatMap((p) => p.sections).flatMap((s) => s.elements || []).find((e) => e.id === selectedId)
  const selectedSection = page.sections.find((s) => s.id === selectedSectionId && s.kind === 'component')
  const activeSection = page.sections.find((s) => s.id === activeSectionId)
  const slug = slugify(org.org_name || '')
  const backdrop = config.background ?? { type: 'color', color: '#e2e8f0' }
  const backdropStyle = backdrop.type === 'image' && backdrop.image ? { backgroundImage: `url(${backdrop.image})`, backgroundSize: 'cover', backgroundPosition: 'center' } : { backgroundColor: backdrop.color || '#e2e8f0' }

  const label = 'text-xs font-medium text-slate-500'
  const input = 'w-full rounded-md border border-slate-200 px-2 py-1.5 text-sm text-slate-700 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500'
  const tabBtn = (id) => 'flex flex-1 flex-col items-center gap-1 py-2 text-[11px] font-medium transition ' + (tab === id ? 'text-emerald-700' : 'text-slate-400 hover:text-slate-600')
  const toggleBtn = (on) => 'flex-1 rounded-md border px-2 py-1 text-xs font-medium capitalize ' + (on ? 'border-emerald-600 bg-emerald-50 text-emerald-700' : 'border-slate-200 text-slate-600')

  const resizeHandles = (el, sectionId) => {
    const edges = [
      ['e', { right: -6, top: '50%', transform: 'translateY(-50%)', cursor: 'ew-resize' }],
      ['w', { left: -6, top: '50%', transform: 'translateY(-50%)', cursor: 'ew-resize' }],
      ['n', { top: -6, left: '50%', transform: 'translateX(-50%)', cursor: 'ns-resize' }],
      ['s', { bottom: -6, left: '50%', transform: 'translateX(-50%)', cursor: 'ns-resize' }],
    ]
    const corners = [
      ['nw', { left: -6, top: -6, cursor: 'nwse-resize' }],
      ['ne', { right: -6, top: -6, cursor: 'nesw-resize' }],
      ['sw', { left: -6, bottom: -6, cursor: 'nesw-resize' }],
      ['se', { right: -6, bottom: -6, cursor: 'nwse-resize' }],
    ]
    const handles = ['image', 'video', 'button'].includes(el.type) ? [...corners, ...edges] : [...corners, edges[0], edges[1]]
    return handles.map(([corner, pos]) => (
      <div key={corner} onPointerDown={(e) => onResizeDown(e, el, corner, sectionId)} onPointerMove={onResizeMove} onPointerUp={onResizeUp} className="absolute h-3 w-3 rounded-full border-2 border-blue-500 bg-white" style={{ position: 'absolute', ...pos, touchAction: 'none' }} />
    ))
  }

  const gap = config.sectionGap ?? 16
  // Choices for nav/footer links: other pages and anchored sections of this page.
  const linkTargets = [
    ...config.pages.map((p, i) => ({ label: `Page: ${pageName(p, i)}`, value: `?page=${pageSlug(p, i)}` })),
    ...page.sections.filter((s) => s.anchor).map((s) => ({ label: `Section: #${s.anchor}`, value: `#${s.anchor}` })),
  ]
  const sbg = activeSection?.background ?? { type: 'none' }

  return (
    <div className="flex h-screen flex-col bg-slate-100">
      {/* Top bar */}
      <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2.5">
        <div className="flex items-center gap-3">
          <button onClick={leave} className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100"><ArrowLeft className="h-4 w-4" /> Dashboard</button>
          <span className="text-sm font-semibold text-slate-800">{org.org_name}</span>
        </div>
        <div className="flex items-center gap-2">
          {msg && (
            <div className="relative">
              <span className={'text-sm ' + (msg.type === 'success' ? 'text-emerald-600' : msg.type === 'info' ? 'text-slate-500' : 'text-red-600')}>{msg.text}</span>
              {msg.details && (
                <div className="absolute right-0 top-full z-50 mt-2 w-80 rounded-lg border border-red-200 bg-white p-3 text-xs text-slate-700 shadow-lg">
                  <button onClick={() => flash(null)} className="absolute right-2 top-2 text-slate-400 hover:text-slate-700"><X className="h-4 w-4" /></button>
                  <ul className="list-disc space-y-1 pl-4 pr-4">{msg.details.map((d, i) => <li key={i}>{d}</li>)}</ul>
                </div>
              )}
            </div>
          )}
          {dirty && !saving && <span className="flex items-center gap-1.5 text-xs font-medium text-amber-600"><span className="h-2 w-2 rounded-full bg-amber-500" /> Unsaved changes</span>}
          <button onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)" className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"><Undo2 className="h-4 w-4" /></button>
          <button onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)" className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"><Redo2 className="h-4 w-4" /></button>
          <a href={`/org/${slug}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"><ExternalLink className="h-4 w-4" /> View as public</a>
          <button onClick={save} disabled={saving} title={badLinks.length ? 'Some links are invalid' : 'Save'} className="flex items-center gap-2 rounded-lg bg-emerald-800 px-4 py-1.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save</button>
        </div>
      </header>

      {/* Page strip */}
      <div className="flex items-center gap-2 border-b border-slate-200 bg-white px-4 py-1.5">
        <span className="text-xs font-medium text-slate-400">Pages</span>
        {config.pages.map((p, i) => (
          <button key={p.id} onClick={() => { setCurrent(i); setSelectedId(null); setSelectedSectionId(null); setActiveSectionId(p.sections.find((s) => s.kind === 'canvas')?.id ?? p.sections[0]?.id) }} className={'h-6 max-w-[10rem] truncate rounded px-2 text-xs font-medium transition ' + (i === current ? 'bg-emerald-700 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200')}>{pageName(p, i)}</button>
        ))}
        <button onClick={addPage} title="Add page" className="flex h-6 w-6 items-center justify-center rounded border border-dashed border-slate-300 text-slate-500 hover:bg-slate-50"><Plus className="h-4 w-4" /></button>
        {config.pages.length > 1 && <button onClick={deletePage} className="ml-2 flex items-center gap-1 text-xs font-medium text-red-500 hover:underline"><Trash2 className="h-3.5 w-3.5" /> Delete page</button>}
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* Left: tools */}
        <aside className="flex w-64 shrink-0 flex-col border-r border-slate-200 bg-white">
          <div className="flex border-b border-slate-200">
            <button onClick={() => setTab('text')} className={tabBtn('text')}><Type className="h-4 w-4" /> Text</button>
            <button onClick={() => setTab('elements')} className={tabBtn('elements')}><Square className="h-4 w-4" /> Elements</button>
            <button onClick={() => setTab('sections')} className={tabBtn('sections')}><LayoutGrid className="h-4 w-4" /> Sections</button>
            <button onClick={() => setTab('design')} className={tabBtn('design')}><Palette className="h-4 w-4" /> Design</button>
          </div>
          <div className="flex-1 space-y-2 overflow-y-auto p-3">
            {tab === 'text' && (
              <>
                <button onClick={() => addEl('heading')} className="flex w-full items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-left text-sm font-semibold text-slate-800 hover:bg-slate-50"><Heading1 className="h-4 w-4" /> Add heading</button>
                <button onClick={() => addEl('text')} className="flex w-full items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-left text-sm text-slate-600 hover:bg-slate-50"><Type className="h-4 w-4" /> Add text</button>
                <p className="text-[11px] text-slate-400">Adds to the active section (click a section to make it active).</p>
              </>
            )}
            {tab === 'elements' && (
              <>
                <button onClick={() => addEl('button')} className="flex w-full items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-left text-sm text-slate-600 hover:bg-slate-50"><Square className="h-4 w-4" /> Add button</button>
                <label className="flex w-full cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-left text-sm text-slate-600 hover:bg-slate-50">{uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageIcon className="h-4 w-4" />} Add image / GIF<input type="file" accept="image/*" className="hidden" onChange={(e) => uploadMedia(e.target.files?.[0], 'img')} /></label>
                <label className="flex w-full cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-left text-sm text-slate-600 hover:bg-slate-50">{uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Film className="h-4 w-4" />} Add video<input type="file" accept="video/*" className="hidden" onChange={(e) => uploadMedia(e.target.files?.[0], 'vid')} /></label>
                <button onClick={() => addEl('video')} className="flex w-full items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-left text-xs text-slate-500 hover:bg-slate-50"><Film className="h-4 w-4" /> Add video by URL</button>
                <div>
                  <p className={label}>Shapes</p>
                  <div className="mt-1 grid grid-cols-3 gap-2">
                    <button onClick={() => addShape('rect')} className="flex items-center justify-center rounded-lg border border-slate-200 py-2 text-slate-600 hover:bg-slate-50"><Square className="h-5 w-5" /></button>
                    <button onClick={() => addShape('ellipse')} className="flex items-center justify-center rounded-lg border border-slate-200 py-2 text-slate-600 hover:bg-slate-50"><Circle className="h-5 w-5" /></button>
                    <button onClick={() => addShape('triangle')} className="flex items-center justify-center rounded-lg border border-slate-200 py-2 text-slate-600 hover:bg-slate-50"><Triangle className="h-5 w-5" /></button>
                  </div>
                </div>
                <div className="mt-1 rounded-lg border border-slate-200 p-2">
                  <button onClick={() => setTool((t) => (t === 'pen' ? 'select' : 'pen'))} className={'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm font-medium transition ' + (tool === 'pen' ? 'bg-emerald-700 text-white' : 'text-slate-700 hover:bg-slate-50')}><Pen className="h-4 w-4" /> {tool === 'pen' ? 'Drawing… (click to stop)' : 'Pen / draw'}</button>
                  {tool === 'pen' && <p className="mt-1.5 text-[11px] text-slate-400">Draw as many strokes as you like. Press Esc or click the button to stop.</p>}
                  {tool === 'pen' && (
                    <div className="mt-2 flex items-center gap-3">
                      <label className="flex items-center gap-1.5 text-xs text-slate-500">Color <input type="color" value={penColor} onChange={(e) => setPenColor(e.target.value)} className="h-6 w-6 cursor-pointer rounded border border-slate-300 bg-transparent p-0" /></label>
                      <label className="flex items-center gap-1.5 text-xs text-slate-500">Size <input type="number" min="1" max="40" value={penWidth} onChange={(e) => setPenWidth(Math.max(1, Number(e.target.value) || 1))} className="w-14 rounded-md border border-slate-200 px-2 py-1 text-sm" /></label>
                    </div>
                  )}
                </div>
              </>
            )}
            {tab === 'sections' && (
              <>
                <p className={label}>Add a section to this page</p>
                <button onClick={() => addSection(newCanvasSection())} className="flex w-full items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-slate-50"><LayoutGrid className="h-4 w-4" /> Canvas (freeform)</button>
                {Object.entries(TEMPLATES).map(([key, name]) => {
                  const Icon = COMPONENT_ICONS[key] || LayoutGrid
                  return (
                    <button key={key} onClick={() => addSection(newTemplateSection(key))} className="flex w-full items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-left text-sm text-slate-600 hover:bg-slate-50"><Icon className="h-4 w-4" /> {name}</button>
                  )
                })}
                {Object.entries(COMPONENTS).map(([key, c]) => {
                  const Icon = COMPONENT_ICONS[key] || LayoutGrid
                  return (
                    <button key={key} onClick={() => addComponent(key)} className="flex w-full items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-left text-sm text-slate-600 hover:bg-slate-50"><Icon className="h-4 w-4" /> {c.label}</button>
                  )
                })}
                <p className="pt-2 text-[11px] text-slate-400">Hero &amp; CTA are templates — their text/buttons are editable elements. A header goes to the top and a footer to the bottom; other sections are added above the footer.</p>
              </>
            )}
            {tab === 'design' && (
              <div className="space-y-4">
                {activeSection ? (
                  <div>
                    <p className={label}>{activeSection.kind === 'canvas' ? 'Canvas' : COMPONENTS[activeSection.component]?.label ?? activeSection.component} section background</p>
                    <div className="mt-1 flex gap-2">
                      {(activeSection.kind === 'component' ? ['none', 'color', 'image'] : ['color', 'image']).map((t) => (<button key={t} onClick={() => patchSectionBg(activeSection.id, { type: t })} className={toggleBtn(sbg.type === t)}>{t}</button>))}
                    </div>
                    {sbg.type === 'none' && <p className="mt-2 text-[11px] text-slate-400">Uses the block's own colours. Pick colour or image to paint the whole section.</p>}
                    {sbg.type === 'color' && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        {PRESET_COLORS.map((c) => (<button key={c} onClick={() => patchSectionBg(activeSection.id, { color: c })} style={{ backgroundColor: c }} className={'h-6 w-6 rounded-full border border-slate-200 ' + (sbg.color === c ? 'ring-2 ring-slate-800 ring-offset-1' : '')} />))}
                        <input type="color" value={sbg.color || '#ffffff'} onChange={(e) => patchSectionBg(activeSection.id, { color: e.target.value })} className="h-6 w-6 cursor-pointer rounded-md border border-slate-300 bg-transparent p-0" />
                      </div>
                    )}
                    {sbg.type === 'image' && (
                      <div className="mt-2 space-y-2">
                        {sbg.image && <img src={sbg.image} alt="" className="h-16 w-full rounded-md object-cover" />}
                        <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">{uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageIcon className="h-4 w-4" />}<span className="rounded-md border border-slate-200 px-2 py-1 hover:bg-slate-50">Upload</span><input type="file" accept="image/*" className="hidden" onChange={(e) => uploadMedia(e.target.files?.[0], 'secbg', activeSection.id)} /></label>
                        {sbg.image && (
                          <label className="block text-xs text-slate-500">Darken: {sbg.overlay ?? 0}%
                            <input type="range" min="0" max="80" value={sbg.overlay ?? 0} onChange={(e) => patchSectionBg(activeSection.id, { overlay: Number(e.target.value) })} className="mt-1 w-full accent-emerald-700" />
                          </label>
                        )}
                      </div>
                    )}
                    {sbg.type !== 'none' && (
                      <label className="mt-2 block text-xs text-slate-500">Transparency: {sbg.transparency ?? 0}%
                        <input type="range" min="0" max="100" value={sbg.transparency ?? 0} onChange={(e) => patchSectionBg(activeSection.id, { transparency: Number(e.target.value) })} className="mt-1 w-full accent-emerald-700" />
                        <span className="block text-[11px] text-slate-400">0% = solid. Higher lets the page backdrop show through; text and elements stay solid.</span>
                      </label>
                    )}
                    <label className="mt-3 block">
                      <span className={label}>Anchor name (optional)</span>
                      <input className={input + ' mt-1'} placeholder="e.g. activities" value={activeSection.anchor || ''} onChange={(e) => { snapshot(true); patchSection(activeSection.id, (s) => ({ ...s, anchor: anchorSlug(e.target.value) })) }} />
                      <span className="mt-1 block text-[11px] text-slate-400">{activeSection.anchor ? <>Nav links can point here with <code>#{activeSection.anchor}</code>.</> : 'Lets nav links jump to this section.'}</span>
                    </label>
                    {activeSection.kind === 'canvas'
                      ? <label className="mt-3 block"><span className={label}>Section height (px)</span><input type="number" className={input + ' mt-1'} value={activeSection.height} onChange={(e) => setSectionHeight(activeSection.id, Number(e.target.value) || 120)} /></label>
                      : <p className="mt-3 text-xs text-slate-400">This section's height auto-fits its content.</p>}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">Click a section to edit it.</p>
                )}

                <div>
                  <p className={label}>Space between sections</p>
                  <div className="mt-1 flex gap-2">{SECTION_GAPS.map((g) => (<button key={g} onClick={() => { snapshot(); setConfig((c) => ({ ...c, sectionGap: g })) }} className={toggleBtn(gap === g)}>{g}px</button>))}</div>
                  <p className="mt-1 text-[11px] text-slate-400">0px joins sections seamlessly. Same spacing on the public page.</p>
                </div>

                <label className="block"><span className={label}>Page name</span><input className={input + ' mt-1'} value={page.name ?? ''} placeholder={pageName(page, current)} onChange={(e) => renamePage(e.target.value)} /><span className="mt-1 block text-[11px] text-slate-400">Links to this page: ?page={pageSlug(page, current)}</span></label>
                <label className="block"><span className={label}>Page width (px)</span><input type="number" className={input + ' mt-1'} value={pw(page)} onChange={(e) => { snapshot(true); setConfig((c) => ({ ...c, pages: c.pages.map((p, i) => (i === current ? { ...p, width: Math.max(320, Math.min(maxCanvasWidth(), Number(e.target.value) || 320)) } : p)) })) }} /></label>

                <div className="border-t border-slate-100 pt-3">
                  <p className={label}>Browser tab icon</p>
                  <div className="mt-1.5 flex items-center gap-3">
                    {/* Mock browser tab so the rep sees how the icon reads at 16px. */}
                    <div className="flex min-w-0 flex-1 items-center gap-2 rounded-t-lg border border-b-0 border-slate-200 bg-slate-50 px-2.5 py-1.5">
                      {config.favicon || org.logo
                        ? <img src={config.favicon || org.logo} alt="" className="h-4 w-4 shrink-0 rounded-sm object-cover" />
                        : <img src="/favicon.png?v=3" alt="" className="h-4 w-4 shrink-0" />}
                      <span className="truncate text-[11px] text-slate-600">{org.org_name}</span>
                    </div>
                  </div>
                  <div className="mt-2 flex items-center gap-3">
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">{uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageIcon className="h-4 w-4" />}<span className="rounded-md border border-slate-200 px-2 py-1 hover:bg-slate-50">{config.favicon ? 'Replace icon' : 'Upload icon'}</span><input type="file" accept="image/png,image/svg+xml,image/x-icon,image/vnd.microsoft.icon,image/gif,image/jpeg,image/webp" className="hidden" onChange={(e) => uploadMedia(e.target.files?.[0], 'favicon')} /></label>
                    {config.favicon && <button onClick={() => { snapshot(); setConfig((c) => ({ ...c, favicon: '' })) }} className="text-xs text-red-500 hover:underline">Remove</button>}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">A square image works best (e.g. 64×64 PNG or SVG). {config.favicon ? '' : org.logo ? 'Using your logo until you upload one.' : 'Using the LCO icon until you upload one.'}</p>
                </div>

                <div className="border-t border-slate-100 pt-3">
                  <p className={label}>Backdrop (behind all pages)</p>
                  <div className="mt-1 flex gap-2">{['color', 'image'].map((t) => (<button key={t} onClick={() => { snapshot(true); setConfig((c) => ({ ...c, background: { ...c.background, type: t } })) }} className={toggleBtn(backdrop.type === t)}>{t}</button>))}</div>
                  {backdrop.type === 'color' ? (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {PRESET_COLORS.map((c) => (<button key={c} onClick={() => { snapshot(true); setConfig((cf) => ({ ...cf, background: { ...cf.background, color: c } })) }} style={{ backgroundColor: c }} className={'h-6 w-6 rounded-full border border-slate-200 ' + (backdrop.color === c ? 'ring-2 ring-slate-800 ring-offset-1' : '')} />))}
                      <input type="color" value={backdrop.color || '#e2e8f0'} onChange={(e) => { snapshot(true); setConfig((cf) => ({ ...cf, background: { ...cf.background, color: e.target.value } })) }} className="h-6 w-6 cursor-pointer rounded-md border border-slate-300 bg-transparent p-0" />
                    </div>
                  ) : (
                    <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs text-slate-600">{uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageIcon className="h-4 w-4" />}<span className="rounded-md border border-slate-200 px-2 py-1 hover:bg-slate-50">Upload backdrop</span><input type="file" accept="image/*" className="hidden" onChange={(e) => uploadMedia(e.target.files?.[0], 'backdrop')} /></label>
                  )}
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* Canvas */}
        <main ref={mainRef} className="flex-1 overflow-auto p-8" style={backdropStyle}>
          <div className="flex flex-col items-center" style={{ width: pw(page), marginInline: 'auto', gap }}>
            {page.sections.map((section, si) => {
              const SecIcon = section.kind === 'component' ? COMPONENT_ICONS[section.component] || GalleryHorizontal : LayoutGrid
              const secName = section.kind === 'component' ? COMPONENTS[section.component]?.label ?? section.component : 'Canvas'
              return (
              <div key={section.id} className="relative w-full">
                {/* Section controls sit in a rail left of the page so the sections themselves
                    can touch (Space between sections = 0) exactly as on the public page. */}
                <div className={'absolute right-full top-0 mr-1 flex flex-col items-center gap-0.5 rounded-md border bg-white p-0.5 shadow-sm ' + (section.id === activeSectionId ? 'border-emerald-500' : 'border-slate-200')}>
                  <span title={`${secName} section`} className={'p-0.5 ' + (section.id === activeSectionId ? 'text-emerald-600' : 'text-slate-400')}><SecIcon className="h-4 w-4" /></span>
                  <button onClick={() => moveSection(section.id, -1)} disabled={si === 0} title="Move section up" className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-30"><ChevronUp className="h-4 w-4" /></button>
                  <button onClick={() => moveSection(section.id, 1)} disabled={si === page.sections.length - 1} title="Move section down" className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-30"><ChevronDown className="h-4 w-4" /></button>
                  <button onClick={() => setDeleteSecId(section.id)} title="Delete section" className="p-0.5 text-red-500 hover:text-red-700"><Trash2 className="h-4 w-4" /></button>
                </div>

                <div
                  id={`sec-${section.id}`}
                  onPointerDown={(e) => onSecDown(e, section)}
                  onPointerMove={onSecMove}
                  onPointerUp={onSecUp}
                  className={'relative overflow-hidden ' + (gap > 0 ? 'shadow-xl' : '')}
                  style={{ width: pw(page), ...(section.kind === 'canvas' ? { height: section.height } : {}), outline: section.id === activeSectionId ? '2px solid #10b981' : 'none', outlineOffset: gap > 0 ? 2 : -2, cursor: tool === 'pen' ? 'crosshair' : 'default', ...sectionBgParts(section.background).wrapper }}
                >
                  {sectionBgParts(section.background).layer && <div aria-hidden style={sectionBgParts(section.background).layer} />}
                  {section.kind === 'component' && (
                    <div className="pointer-events-none">
                      <AutoHeight onHeight={(h) => setSectionHeightSilent(section.id, h)}>
                        <Block section={section} editable />
                      </AutoHeight>
                    </div>
                  )}
                  {(section.elements || []).map((el) => (
                    <div
                      key={el.id}
                      id={`el-${el.id}`}
                      onPointerDown={(e) => onElDown(e, el, section.id)}
                      onPointerMove={onElMove}
                      onPointerUp={onElUp}
                      onContextMenu={(e) => openMenu(e, el, section.id)}
                      style={{ position: 'absolute', left: el.x, top: el.y, width: el.w, cursor: 'move', outline: selectedId === el.id ? '2px solid #2563eb' : 'none', outlineOffset: 2, touchAction: 'none', pointerEvents: tool === 'pen' ? 'none' : 'auto' }}
                    >
                      <CanvasElement el={el} editable positioned={false} onMeasure={(r) => setMediaRatio(el.id, r)} />
                      {el.type === 'video' && (
                        <div onPointerDown={(e) => onElDown(e, el, section.id)} onPointerMove={onElMove} onPointerUp={onElUp} title="Drag video" className="absolute -left-3 -top-3 z-10 flex h-7 w-7 cursor-move items-center justify-center rounded-full bg-blue-500 text-white shadow" style={{ touchAction: 'none' }}><Move className="h-4 w-4" /></div>
                      )}
                      {selectedId === el.id && resizeHandles(el, section.id)}
                    </div>
                  ))}
                  {drawPreview && drawPreview.sectionId === section.id && (
                    <svg className="pointer-events-none absolute inset-0" width={pw(page)} height={section.height}><polyline points={drawPreview.pts.map((p) => p.join(',')).join(' ')} fill="none" stroke={penColor} strokeWidth={penWidth} strokeLinecap="round" strokeLinejoin="round" /></svg>
                  )}
                  {guides?.sectionId === section.id && (
                    <>
                      <div className={'pointer-events-none absolute inset-y-0 z-30 border-l border-dashed ' + (guides.v ? 'border-pink-500' : 'border-pink-400/40')} style={{ left: '50%' }} />
                      <div className={'pointer-events-none absolute inset-x-0 z-30 border-t border-dashed ' + (guides.h ? 'border-pink-500' : 'border-pink-400/40')} style={{ top: '50%' }} />
                      <span className="pointer-events-none absolute z-30 rounded bg-slate-900/80 px-1.5 py-0.5 text-[10px] font-medium text-white" style={{ left: guides.x, top: Math.max(0, guides.y - 22) }}>x {guides.x} · y {guides.y}</span>
                    </>
                  )}
                </div>
              </div>
              )
            })}

            <div className="mt-2 h-2 w-16 cursor-ew-resize self-center rounded-full bg-slate-400 hover:bg-slate-500" onPointerDown={onWidthDown} onPointerMove={onWidthMove} onPointerUp={onWidthUp} title="Drag to resize page width" style={{ touchAction: 'none' }} />
          </div>
        </main>

        {/* Right: properties */}
        <aside className="w-64 shrink-0 overflow-y-auto border-l border-slate-200 bg-white p-3">
          {selectedSection ? (
            <ComponentProps
              section={selectedSection}
              update={(patch) => updateComponentProps(selectedSection.id, patch)}
              onUpload={uploadImageFor}
              onUploadMany={uploadImagesFor}
              linkTargets={linkTargets}
              uploading={uploading}
            />
          ) : !selected ? (
            <p className="text-sm text-slate-400">Select an element or component to edit it, or add one from the left.</p>
          ) : (
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{selected.type}</p>
              {(selected.type === 'text' || selected.type === 'heading') && (
                <>
                  <label className="block"><span className={label}>Content</span><textarea rows={3} className={input + ' mt-1 resize-none'} value={selected.content} onChange={(e) => updateEl(selected.id, { content: e.target.value })} /></label>
                  <label className="block"><span className={label}>Font size</span><input type="number" className={input + ' mt-1'} value={selected.style.fontSize} onChange={(e) => updateStyle(selected.id, { fontSize: Number(e.target.value) || 12 })} /></label>
                  {/* Picking a text colour also turns "Hollow letters" off — otherwise the colour is invisible. */}
                  <ColorField label="Text colour" value={selected.style.color} onChange={(c) => updateStyle(selected.id, { color: c, noFill: false })} />
                  {selected.style.noFill && <p className="text-[11px] text-amber-600">“Hollow letters” is on, so only the outline shows. Pick a text colour to fill the letters again.</p>}
                  <div className="flex gap-1">
                    <button onClick={() => updateStyle(selected.id, { bold: !selected.style.bold })} className={'rounded-md border p-1.5 ' + (selected.style.bold ? 'border-emerald-600 bg-emerald-50 text-emerald-700' : 'border-slate-200 text-slate-500')}><Bold className="h-4 w-4" /></button>
                    {[['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight]].map(([a, Icon]) => (<button key={a} onClick={() => updateStyle(selected.id, { align: a })} className={'rounded-md border p-1.5 ' + (selected.style.align === a ? 'border-emerald-600 bg-emerald-50 text-emerald-700' : 'border-slate-200 text-slate-500')}><Icon className="h-4 w-4" /></button>))}
                  </div>
                  {/* Outline keeps light text readable on light backgrounds (and lets you make hollow letters). */}
                  <div className="rounded-md border border-slate-200 p-2">
                    {/* Off by default and kept apart from "Text colour": its colour only paints the letter edges. */}
                    <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
                      <input type="checkbox" className="accent-emerald-700" checked={(selected.style.outlineWidth ?? 0) > 0} onChange={(e) => updateStyle(selected.id, e.target.checked ? { outlineWidth: 2 } : { outlineWidth: 0, noFill: false })} />
                      Outline around the letters
                    </label>
                    {(selected.style.outlineWidth ?? 0) > 0 && (
                      <>
                        <label className="mt-1 block"><span className="text-[11px] text-slate-400">Outline thickness</span><input type="number" min="1" max="12" className={input + ' mt-0.5'} value={selected.style.outlineWidth ?? 0} onChange={(e) => updateStyle(selected.id, { outlineWidth: Math.max(1, Math.min(12, Number(e.target.value) || 1)) })} /></label>
                        <div className="mt-2"><ColorField label="Outline colour (edges only)" value={selected.style.outlineColor || '#000000'} onChange={(c) => updateStyle(selected.id, { outlineColor: c })} /></div>
                        <label className="mt-2 flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" className="accent-emerald-700" checked={!!selected.style.noFill} onChange={(e) => updateStyle(selected.id, { noFill: e.target.checked, outlineWidth: selected.style.outlineWidth || 2 })} /> Hollow letters (outline only)</label>
                      </>
                    )}
                  </div>
                </>
              )}
              {selected.type === 'button' && (
                <>
                  <label className="block"><span className={label}>Label</span><input className={input + ' mt-1'} value={selected.content} onChange={(e) => editButton(selected.id, { content: e.target.value })} /></label>
                  <label className="block">
                    <span className={label}>Link</span>
                    <select className={input + ' mt-1'} value={linkTargets.some((t) => t.value === selected.href) ? selected.href : ''} onChange={(e) => e.target.value && updateEl(selected.id, { href: e.target.value })}>
                      <option value="">Link to a page or section…</option>
                      {linkTargets.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                    </select>
                    <input className={input + ' mt-1' + (isSafeLink(selected.href) ? '' : ' border-red-400')} value={selected.href || ''} onChange={(e) => updateEl(selected.id, { href: e.target.value })} placeholder="https://facebook.com/..." />
                    {!isSafeLink(selected.href) && <span className="mt-1 block text-[11px] text-red-600">{LINK_HINT}</span>}
                  </label>
                  <label className="block"><span className={label}>Font size</span><input type="number" className={input + ' mt-1'} value={selected.style.fontSize} onChange={(e) => editButton(selected.id, {}, { fontSize: Number(e.target.value) || 12 })} /></label>
                  <ColorField label="Text colour" value={selected.style.color} onChange={(c) => updateStyle(selected.id, { color: c })} />
                  <ColorField label="Button colour" value={selected.style.bg} onChange={(c) => updateStyle(selected.id, { bg: c })} />
                  <div className="flex gap-2">
                    <label className="flex-1"><span className={label}>Corner radius</span><input type="number" className={input + ' mt-1'} value={selected.style.radius} onChange={(e) => updateStyle(selected.id, { radius: Number(e.target.value) })} /></label>
                  </div>
                </>
              )}
              {selected.type === 'image' && (
                <>
                  <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-600">{uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageIcon className="h-4 w-4" />}<span className="rounded-md border border-slate-200 px-2 py-1 hover:bg-slate-50">Replace image</span><input type="file" accept="image/*" className="hidden" onChange={(e) => uploadMedia(e.target.files?.[0], 'img', selected.id)} /></label>
                  <label className="block"><span className={label}>Corner radius</span><input type="number" className={input + ' mt-1'} value={selected.style.radius} onChange={(e) => updateStyle(selected.id, { radius: Number(e.target.value) })} /></label>
                </>
              )}
              {selected.type === 'video' && (
                <>
                  <label className="block"><span className={label}>Video URL</span><input className={input + ' mt-1'} value={selected.content} onChange={(e) => updateEl(selected.id, { content: e.target.value })} placeholder="https://youtube.com/watch?v=..." /></label>
                  <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-600">{uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Film className="h-4 w-4" />}<span className="rounded-md border border-slate-200 px-2 py-1 hover:bg-slate-50">Upload video</span><input type="file" accept="video/*" className="hidden" onChange={(e) => uploadMedia(e.target.files?.[0], 'vid', selected.id)} /></label>
                  <label className="block"><span className={label}>Corner radius</span><input type="number" className={input + ' mt-1'} value={selected.style.radius} onChange={(e) => updateStyle(selected.id, { radius: Number(e.target.value) })} /></label>
                  {typeof selected.h === 'number' && !getEmbedUrl(selected.content) && (
                    <div>
                      <p className={label}>Fit in box</p>
                      <div className="mt-1 flex gap-2">{[['cover', 'Fill (crop)'], ['contain', 'Show whole video']].map(([v, n]) => (<button key={v} onClick={() => updateStyle(selected.id, { fit: v })} className={toggleBtn((selected.style.fit || 'cover') === v)}>{n}</button>))}</div>
                    </div>
                  )}
                </>
              )}
              {selected.type === 'shape' && (
                <>
                  <div>
                    <p className={label}>Fill</p>
                    <div className="mt-1 flex gap-2">{[['color', 'Colour'], ['image', 'Image']].map(([t, n]) => (<button key={t} onClick={() => updateStyle(selected.id, { fill: t })} className={toggleBtn((selected.style.fill || 'color') === t)}>{n}</button>))}</div>
                  </div>
                  {selected.style.fill === 'image' && (
                    <div className="space-y-2">
                      {selected.style.image && <div className="h-16 w-full rounded-md bg-cover" style={{ backgroundImage: `url(${selected.style.image})`, backgroundPosition: `${selected.style.imgX ?? 50}% ${selected.style.imgY ?? 50}%` }} />}
                      <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-600">{uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageIcon className="h-4 w-4" />}<span className="rounded-md border border-slate-200 px-2 py-1 hover:bg-slate-50">{selected.style.image ? 'Replace image / GIF' : 'Upload image / GIF'}</span><input type="file" accept="image/*" className="hidden" onChange={(e) => uploadMedia(e.target.files?.[0], 'shapefill', selected.id)} /></label>
                      {selected.style.image && [['imgX', 'Focus left ↔ right'], ['imgY', 'Focus top ↕ bottom']].map(([k, n]) => (
                        <label key={k} className="block text-xs text-slate-500">{n}: {selected.style[k] ?? 50}%
                          <input type="range" min="0" max="100" value={selected.style[k] ?? 50} onChange={(e) => updateStyle(selected.id, { [k]: Number(e.target.value) })} className="mt-1 w-full accent-emerald-700" />
                        </label>
                      ))}
                    </div>
                  )}
                  <ColorField label={selected.style.fill === 'image' ? 'Fallback colour' : 'Colour'} value={selected.style.bg} onChange={(c) => updateStyle(selected.id, { bg: c })} />
                  {selected.shape !== 'triangle' && selected.shape !== 'ellipse' && (<label className="block"><span className={label}>Corner radius</span><input type="number" className={input + ' mt-1'} value={selected.style.radius} onChange={(e) => updateStyle(selected.id, { radius: Number(e.target.value) })} /></label>)}
                </>
              )}
              {selected.type === 'draw' && (
                <>
                  <ColorField label="Stroke colour" value={selected.style.stroke} onChange={(c) => updateStyle(selected.id, { stroke: c })} />
                  <label className="block"><span className={label}>Thickness</span><input type="number" className={input + ' mt-1'} value={selected.style.strokeWidth} onChange={(e) => updateStyle(selected.id, { strokeWidth: Math.max(1, Number(e.target.value) || 1) })} /></label>
                </>
              )}
              {(() => {
                const shownH = elHeight(selected)
                const hasH = shownH != null
                const locked = isLocked(selected)
                return (
                  <>
                    <div className="flex gap-2">
                      <label className="flex-1"><span className={label}>Width</span><input type="number" className={input + ' mt-1'} value={selected.w} onChange={(e) => resizeEl(selected, 'w', Math.max(40, Number(e.target.value) || 40))} /></label>
                      {hasH && <label className="flex-1"><span className={label}>Height</span><input type="number" className={input + ' mt-1'} value={shownH} onChange={(e) => resizeEl(selected, 'h', Math.max(24, Number(e.target.value) || 24))} /></label>}
                      {hasH && selected.type !== 'button' && <button onClick={() => updateEl(selected.id, { lockRatio: !locked })} title={locked ? 'Proportions locked (click to set width and height freely)' : 'Lock proportions (Shift+corner drag also keeps them)'} className={'mt-5 self-start rounded-md border p-1.5 ' + (locked ? 'border-emerald-600 bg-emerald-50 text-emerald-700' : 'border-slate-200 text-slate-500')}>{locked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}</button>}
                    </div>
                    {(selected.type === 'image' || selected.type === 'video') && typeof selected.h === 'number' && (
                      <button onClick={() => updateEl(selected.id, { h: undefined })} className="text-xs font-medium text-emerald-700 hover:underline">Reset to original proportions</button>
                    )}
                    <div className="flex gap-2">
                      <label className="flex-1"><span className={label}>X</span><input type="number" className={input + ' mt-1'} value={selected.x} onChange={(e) => moveEl(selected.id, { x: Number(e.target.value) })} /></label>
                      <label className="flex-1"><span className={label}>Y</span><input type="number" className={input + ' mt-1'} value={selected.y} onChange={(e) => moveEl(selected.id, { y: Number(e.target.value) })} /></label>
                    </div>
                  </>
                )
              })()}
              <div>
                <label className="mb-3 block text-xs font-medium text-slate-500">Opacity: {selected.style?.opacity ?? 100}%
                  <input type="range" min="5" max="100" value={selected.style?.opacity ?? 100} onChange={(e) => updateStyle(selected.id, { opacity: Number(e.target.value) })} className="mt-1 w-full accent-emerald-700" />
                </label>
                <p className={label}>Layer</p>
                <div className="mt-1 grid grid-cols-4 gap-1">
                  {[['back', SendToBack, 'Send to back (Ctrl+Shift+[)'], [-1, ArrowDown, 'Send backward (Ctrl+[)'], [1, ArrowUp, 'Bring forward (Ctrl+])'], ['front', BringToFront, 'Bring to front (Ctrl+Shift+])']].map(([dir, Icon, t]) => (
                    <button key={dir} onClick={() => moveLayer(selected.id, dir)} title={t} className="flex items-center justify-center rounded-md border border-slate-200 py-1.5 text-slate-600 hover:bg-slate-50"><Icon className="h-4 w-4" /></button>
                  ))}
                </div>
              </div>
              <div className="flex gap-2 border-t border-slate-100 pt-3">
                <button onClick={() => duplicateEl(selected.id)} className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-slate-200 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"><CopyPlus className="h-4 w-4" /> Duplicate</button>
                <button onClick={() => deleteEl(selected.id)} className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-red-200 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"><Trash2 className="h-4 w-4" /> Delete</button>
              </div>
            </div>
          )}
        </aside>
      </div>

      {confirmLeave && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onMouseDown={() => setConfirmLeave(false)}>
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-semibold text-slate-800">Save your changes?</h3>
            <p className="mt-1 text-sm text-slate-500">You have unsaved changes to your page. If you leave without saving, they will be lost.</p>
            <div className="mt-6 flex justify-end gap-2">
              <button onClick={() => setConfirmLeave(false)} className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100">Cancel</button>
              <button onClick={exitBuilder} className="rounded-lg border border-red-200 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50">Discard</button>
              <button onClick={async () => { if (await save()) exitBuilder(); else setConfirmLeave(false) }} disabled={saving} className="flex items-center gap-2 rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60">{saving && <Loader2 className="h-4 w-4 animate-spin" />} Save &amp; leave</button>
            </div>
          </div>
        </div>
      )}

      {deleteSecId && (
        <ConfirmModal
          title="Delete this section?"
          message="The section and everything in it will be removed. You can undo with Ctrl+Z."
          confirmLabel="Delete section"
          onConfirm={() => { deleteSection(deleteSecId); setDeleteSecId(null) }}
          onClose={() => setDeleteSecId(null)}
        />
      )}

      {menu && (
        <div className="fixed z-50 w-60 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 text-sm shadow-lg" style={{ left: menu.x, top: menu.y }}>
          <MenuItem icon={CopyPlus} label="Duplicate" hint="Ctrl+D" onClick={() => duplicateEl(selectedId)} />
          <MenuItem icon={Copy} label="Copy" hint="Ctrl+C" onClick={() => copyEl(selectedId)} />
          <MenuItem icon={ClipboardPaste} label="Paste" hint="Ctrl+V" onClick={pasteEl} disabled={!clipboard} />
          <div className="my-1 border-t border-slate-100" />
          <MenuItem icon={BringToFront} label="Bring to front" hint="Ctrl+Shift+]" onClick={() => moveLayer(selectedId, 'front')} />
          <MenuItem icon={ArrowUp} label="Bring forward" hint="Ctrl+]" onClick={() => moveLayer(selectedId, 1)} />
          <MenuItem icon={ArrowDown} label="Send backward" hint="Ctrl+[" onClick={() => moveLayer(selectedId, -1)} />
          <MenuItem icon={SendToBack} label="Send to back" hint="Ctrl+Shift+[" onClick={() => moveLayer(selectedId, 'back')} />
          <div className="my-1 border-t border-slate-100" />
          <MenuItem icon={Trash2} label="Delete" hint="Del" onClick={() => deleteEl(selectedId)} danger />
        </div>
      )}
    </div>
  )
}

const MenuItem = ({ icon: Icon, label, hint, onClick, disabled, danger }) => (
  <button onClick={onClick} disabled={disabled} className={'flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left transition disabled:opacity-40 ' + (danger ? 'text-red-600 hover:bg-red-50' : 'text-slate-700 hover:bg-slate-50')}>
    <span className="flex items-center gap-2"><Icon className="h-4 w-4" /> {label}</span>
    <span className="text-[11px] text-slate-400">{hint}</span>
  </button>
)

export default PageBuilder
