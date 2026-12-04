import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import CanvasElement from './CanvasElement'
import Block from './blocks/Block'
import { normalizeConfig, sectionBgStyle, pageName, pageSlug } from '../lib/pageBuilder'

// Read-only render of a multi-page, multi-section design. One page is shown at a
// time, picked by ?page=<page slug> (default: the first page). Canvas sections
// scale by their page width; component blocks flow responsively.
const OrgPageView = ({ config }) => {
  const cfg = normalizeConfig(config)
  const [params, setParams] = useSearchParams()
  const slugs = cfg.pages.map(pageSlug)
  const pi = Math.max(0, slugs.indexOf(params.get('page')))
  const page = cfg.pages[pi]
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

  // In-site page links (?page=…) switch pages without reloading the site.
  const onClick = (e) => {
    const href = e.target.closest?.('a')?.getAttribute('href')
    if (!href?.startsWith('?page=')) return
    e.preventDefault()
    setParams({ page: href.slice(6) })
    window.scrollTo({ top: 0 })
  }

  // If no nav/footer link reaches the other pages, show a simple page switcher.
  const linkedPages = new Set(
    cfg.pages.flatMap((p) => p.sections.flatMap((s) => (s.props?.links || []).map((l) => l.href))).filter((h) => h?.startsWith('?page=')),
  )
  const showPageBar = cfg.pages.length > 1 && slugs.slice(1).some((sl) => !linkedPages.has(`?page=${sl}`))

  const scale = containerW ? Math.min(1, containerW / page.width) : 1
  const colW = page.width * scale

  return (
    <div ref={wrapRef} onClick={onClick} className="w-full" style={{ paddingTop: 24, paddingBottom: 24, minHeight: '100vh', ...backdropStyle }}>
      {showPageBar && (
        <nav className="mx-auto mb-4 flex flex-wrap justify-center gap-2 px-4">
          {cfg.pages.map((p, i) => (
            <a key={p.id} href={`?page=${slugs[i]}`} className={'rounded-full px-4 py-1.5 text-sm font-medium shadow-sm transition ' + (i === pi ? 'bg-slate-900 text-white' : 'bg-white/90 text-slate-700 hover:bg-white')}>
              {pageName(p, i)}
            </a>
          ))}
        </nav>
      )}
          <div key={page.id} className="mx-auto" style={{ width: colW }}>
            {page.sections.map((section, si) => (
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
                    ...sectionBgStyle(section.background),
                  }}
                >
                  {section.kind === 'component' && <Block section={section} />}
                  {(section.elements || []).map((el) => (
                    <CanvasElement key={el.id} el={el} />
                  ))}
                </div>
              </div>
            ))}
          </div>
    </div>
  )
}

export default OrgPageView
