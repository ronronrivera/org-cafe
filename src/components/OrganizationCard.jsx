import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Globe, X } from 'lucide-react'
import { accentStyles, categoryBadge } from '../data/sampleOrganizations'
import { slugify } from '../lib/slug'

// lucide-react dropped brand icons, so the Facebook logo is inlined as SVG.
const FacebookIcon = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.69 4.53-4.69 1.31 0 2.68.24 2.68.24v2.97h-1.51c-1.49 0-1.96.93-1.96 1.89v2.25h3.33l-.53 3.49h-2.8V24C19.61 23.1 24 18.1 24 12.07z" />
  </svg>
)

// Description in a fixed-height box so every card in the directory is the same
// size. Line breaks and bullets are kept; longer text steps the font down
// (14px → 11px) until it fits, and anything still left over fades out.
const FIT_SIZES = [14, 13, 12, 11]
const FitDescription = ({ text, title }) => {
  const ref = useRef(null)
  const [size, setSize] = useState(FIT_SIZES[0])
  const [overflow, setOverflow] = useState(false)
  const [open, setOpen] = useState(false)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => {
      let i = 0
      el.style.fontSize = `${FIT_SIZES[0]}px`
      while (el.scrollHeight > el.clientHeight + 1 && i < FIT_SIZES.length - 1) el.style.fontSize = `${FIT_SIZES[++i]}px`
      setSize(FIT_SIZES[i])
      setOverflow(el.scrollHeight > el.clientHeight + 1)
    }
    fit()
    const ro = new ResizeObserver(fit) // card width changes with the grid columns
    ro.observe(el)
    return () => ro.disconnect()
  }, [text])

  return (
    <div className="relative mt-3">
      <p
        ref={ref}
        className="h-32 overflow-hidden whitespace-pre-line break-words leading-relaxed text-slate-500"
        style={{ fontSize: size }}
      >
        {text}
      </p>
      {overflow && (
        <div className="absolute inset-x-0 bottom-0 flex h-10 items-end justify-end bg-gradient-to-t from-white via-white/90 to-transparent">
          <button onClick={() => setOpen(true)} className="text-xs font-semibold text-emerald-700 hover:underline">Read more</button>
        </div>
      )}
      {open && <DescriptionModal title={title} text={text} onClose={() => setOpen(false)} />}
    </div>
  )
}

// Full description, portaled to <body> (cards animate with transforms, which
// would trap a fixed overlay inside the card).
const DescriptionModal = ({ title, text, onClose }) => {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onMouseDown={onClose}>
      <div className="flex max-h-[80vh] w-full max-w-lg flex-col rounded-2xl bg-white shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h3 className="text-lg font-semibold text-slate-800">{title}</h3>
          <button onClick={onClose} aria-label="Close" className="rounded-md p-1.5 text-slate-400 transition hover:bg-slate-100"><X className="h-5 w-5" /></button>
        </div>
        <p className="overflow-y-auto whitespace-pre-line break-words px-6 py-5 text-sm leading-relaxed text-slate-600">{text}</p>
      </div>
    </div>,
    document.body,
  )
}

const OrganizationCard = ({ org, index = 0 }) => {
  const accent = accentStyles[org.accent] ?? accentStyles.emerald
  const badge = categoryBadge[org.category_name] ?? 'bg-slate-100 text-slate-700'
  const initials =
    org.initials || (org.org_name ? org.org_name.slice(0, 2).toUpperCase() : '?')

  return (
    <article
      className="group flex h-full animate-fade-in-up flex-col overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200 transition duration-300 hover:-translate-y-1 hover:shadow-xl"
      style={{ animationDelay: `${index * 80}ms` }}
    >
      {/* Header: real background image if set, else the accent gradient */}
      <div
        className={
          'relative flex h-40 items-center justify-center overflow-hidden ' +
          (org.background_image ? 'bg-slate-200 bg-cover bg-center' : `bg-gradient-to-br ${accent.header}`)
        }
        style={org.background_image ? { backgroundImage: `url(${org.background_image})` } : undefined}
      >
        <span className="pointer-events-none absolute -right-6 -top-6 h-32 w-32 rounded-full bg-white/10" />
        {org.logo ? (
          <img
            src={org.logo}
            alt=""
            className="h-20 w-20 rounded-2xl object-cover shadow-md transition duration-300 group-hover:scale-110"
          />
        ) : (
          <div className={`flex h-20 w-20 items-center justify-center rounded-2xl text-xl font-bold text-white transition duration-300 group-hover:scale-110 ${accent.tile}`}>
            {initials}
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col p-5">
        <h3 className="text-lg font-bold text-slate-800">{org.org_name || 'Organization name'}</h3>
        {org.abbreviation && <p className="text-sm text-slate-400">({org.abbreviation})</p>}

        {org.category_name && (
          <span className={`mt-3 inline-block rounded-full px-3 py-1 text-xs font-semibold ${badge}`}>
            {org.category_name}
          </span>
        )}

        <FitDescription title={org.org_name || 'Organization'} text={org.description || 'Organization description will appear here.'} />

        <div className="mt-auto flex gap-3 pt-5">
          <a
            href={org.fb_page_link}
            target="_blank"
            rel="noopener noreferrer"
            className="flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 sm:text-sm"
          >
            <FacebookIcon className="h-4 w-4 shrink-0 text-[#1877F2]" /> Facebook Page
          </a>
          <a
            href={`/org/${slugify(org.org_name || '')}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-emerald-800 px-4 py-2 text-xs font-medium text-white transition hover:bg-emerald-900 sm:text-sm"
          >
            <Globe className="h-4 w-4 shrink-0" /> Website
          </a>
        </div>
      </div>
    </article>
  )
}

export default OrganizationCard
