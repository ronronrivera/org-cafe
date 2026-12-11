import { useEffect, useRef, useState } from 'react'
import CanvasElement from './CanvasElement'
import Block from './blocks/Block'
import { normalizeConfig, sectionBgParts, pageSlug } from '../lib/pageBuilder'

// Read-only render of a multi-page, multi-section design. All pages are shown
// one after another as one long strip. Canvas sections scale by their page
// width; component blocks flow responsively.
const OrgPageView = ({ config }) => {
  const cfg = normalizeConfig(config)
  const wrapRef = useRef(null)
  const [containerW, setContainerW] = useState(0)

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const update = () => setContainerW(el.clientWidth)
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const backdrop = cfg.background ?? { type: 'color', color: '#e2e8f0' }
  const backdropStyle =
    backdrop.type === 'image' && backdrop.image
      ? { backgroundImage: `url(${backdrop.image})`, backgroundSize: 'cover', backgroundPosition: 'center', backgroundAttachment: 'fixed' }
      : { backgroundColor: backdrop.color || '#e2e8f0' }

  // In-page links scroll smoothly: #anchor → that section, ?page=<slug> → that
  // page in the strip. The address bar gets #anchor so the link can be shared.
  const onClick = (e) => {
    const href = e.target.closest?.('a')?.getAttribute('href')
    if (!href) return
    const id = href.startsWith('#') && href.length > 1 ? decodeURIComponent(href.slice(1))
      : href.startsWith('?page=') ? `page-${href.slice(6)}` : null
    const target = id && document.getElementById(id)
    if (!target) return
    e.preventDefault()
    target.scrollIntoView({ behavior: 'smooth', block: 'start' })
    if (href.startsWith('#')) window.history.replaceState(null, '', href)
  }

  // Opening a shared link like /org/name#activities: scroll there once laid out.
  useEffect(() => {
    if (!containerW || !window.location.hash) return
    const t = setTimeout(() => document.getElementById(decodeURIComponent(window.location.hash.slice(1)))?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300)
    return () => clearTimeout(t)
  }, [containerW > 0]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div ref={wrapRef} onClick={onClick} className="w-full" style={{ paddingTop: 24, paddingBottom: 24, minHeight: '100vh', ...backdropStyle }}>
      {cfg.pages.map((page, pi) => {
        const scale = containerW ? Math.min(1, containerW / page.width) : 1
        const colW = page.width * scale
        return (
          <div key={page.id} id={`page-${pageSlug(page, pi)}`} className="mx-auto" style={{ width: colW, marginTop: pi === 0 ? 0 : cfg.sectionGap }}>
            {page.sections.map((section, si) => {
              const bg = sectionBgParts(section.background)
              return (
              <div key={section.id} id={section.anchor || undefined} style={{ height: section.height * scale, marginTop: si === 0 ? 0 : cfg.sectionGap, scrollMarginTop: 16 }}>
                {/* Every section clips to its box so pen strokes / elements can't spill into the next one. */}
                <div
                  style={{
                    width: page.width,
                    height: section.height,
                    transform: `scale(${scale})`,
                    transformOrigin: 'top left',
                    position: 'relative',
                    overflow: 'hidden',
                    ...bg.wrapper,
                  }}
                >
                  {bg.layer && <div aria-hidden style={bg.layer} />}
                  {section.kind === 'component' && <Block section={section} />}
                  {(section.elements || []).map((el) => (
                    <CanvasElement key={el.id} el={el} />
                  ))}
                </div>
              </div>
              )
            })}
          </div>
        )
      })}
    </div>
  )
}

export default OrgPageView
