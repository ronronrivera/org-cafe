import { Trash2, Plus, Image as ImageIcon, Loader2 } from 'lucide-react'
import { isSafeLink, LINK_HINT } from '../../lib/links'
import ColorField from '../ColorField'

const L = 'text-xs font-medium text-slate-500'
const I = 'w-full rounded-md border border-slate-200 px-2 py-1.5 text-sm text-slate-700 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500'

// Max images per gallery / carousel block.
const MAX_BLOCK_IMAGES = 12

const FileBtn = ({ onUpload, uploading, cb, multiple = false, disabled = false, children = 'Upload' }) => (
  <label className={'flex items-center gap-1.5 text-xs text-slate-600 ' + (disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer')}>
    {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageIcon className="h-4 w-4" />}
    <span className="rounded-md border border-slate-200 px-2 py-1 hover:bg-slate-50">{children}</span>
    <input
      type="file"
      accept="image/*"
      multiple={multiple}
      disabled={disabled || uploading}
      className="hidden"
      onChange={(e) => { const files = [...(e.target.files || [])]; e.target.value = ''; onUpload(multiple ? files : files[0], cb) }}
    />
  </label>
)

// Gallery / carousel image list + multi-file "Add images" button.
const ImageList = ({ images = [], set, onUploadMany, uploading }) => {
  const left = MAX_BLOCK_IMAGES - images.length
  return (
    <>
      <div className="grid grid-cols-3 gap-1.5">{images.map((src, idx) => (<div key={idx} className="relative"><img src={src} alt="" className="h-12 w-full rounded object-cover" /><button onClick={() => set({ images: images.filter((_, k) => k !== idx) })} className="absolute -right-1 -top-1 rounded-full bg-red-500 p-0.5 text-white"><Trash2 className="h-3 w-3" /></button></div>))}</div>
      <FileBtn multiple disabled={left <= 0} onUpload={(files) => onUploadMany(files, left, (urls) => set({ images: [...images, ...urls] }))} uploading={uploading} children="Add images" />
      <p className="text-[11px] text-slate-400">{images.length} / {MAX_BLOCK_IMAGES} images · you can pick several at once</p>
    </>
  )
}

const Color = ColorField

// `targets`: [{ label, value }] — this design's pages (?page=…) and anchored sections (#…).
const Links = ({ links = [], set, targets = [] }) => (
  <div className="space-y-2">
    {links.map((lnk, idx) => {
      const setHref = (href) => set(links.map((x, k) => (k === idx ? { ...x, href } : x)))
      return (
        <div key={idx} className="rounded-md border border-slate-200 p-2">
          <div className="flex items-center gap-1">
            <input className={I} placeholder="Label" value={lnk.label} onChange={(e) => set(links.map((x, k) => (k === idx ? { ...x, label: e.target.value } : x)))} />
            <button onClick={() => set(links.filter((_, k) => k !== idx))} className="p-1 text-red-500 hover:text-red-700"><Trash2 className="h-4 w-4" /></button>
          </div>
          {targets.length > 0 && (
            <select className={I + ' mt-1'} value={targets.some((t) => t.value === lnk.href) ? lnk.href : ''} onChange={(e) => e.target.value && setHref(e.target.value)}>
              <option value="">Link to a page or section…</option>
              {targets.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          )}
          <input className={I + ' mt-1' + (isSafeLink(lnk.href) ? '' : ' border-red-400')} placeholder="https://… or #section" value={lnk.href} onChange={(e) => setHref(e.target.value)} />
          {!isSafeLink(lnk.href) && <p className="mt-1 text-[11px] text-red-600">{LINK_HINT}</p>}
        </div>
      )
    })}
    <button onClick={() => set([...links, { label: 'Link', href: '#' }])} className="flex w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-slate-300 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-50"><Plus className="h-4 w-4" /> Add link</button>
  </div>
)

// See-through block background (text stays solid), e.g. a header over a photo backdrop.
const BgTransparency = ({ p, set }) => (
  <label className="block text-xs text-slate-500">Background transparency: {p.bgTransparency ?? 0}%
    <input type="range" min="0" max="100" value={p.bgTransparency ?? 0} onChange={(e) => set({ bgTransparency: Number(e.target.value) })} className="mt-1 w-full accent-emerald-700" />
  </label>
)

const TitleFields = ({ p, set }) => (
  <>
    <label className="block"><span className={L}>Title (optional)</span><input className={I + ' mt-1'} placeholder="e.g. Photos" value={p.title || ''} onChange={(e) => set({ title: e.target.value })} /></label>
    {p.title && <Color label="Title colour" value={p.titleColor || '#1e293b'} onChange={(v) => set({ titleColor: v })} />}
    <label className="block"><span className={L}>Subtitle (optional)</span><input className={I + ' mt-1'} value={p.subtitle || ''} onChange={(e) => set({ subtitle: e.target.value })} /></label>
    {p.subtitle && <Color label="Subtitle colour" value={p.subtitleColor || '#64748b'} onChange={(v) => set({ subtitleColor: v })} />}
  </>
)

// One editor for every component block. `update(patch)` merges into props;
// `onUpload(file, cb)` uploads an image then calls cb(url).
// `onUploadMany(files, max, cb)` uploads up to `max` images in turn, then calls cb(urls).
const ComponentProps = ({ section, update, onUpload, onUploadMany, uploading, linkTargets = [] }) => {
  const p = section.props
  const set = (patch) => update(patch)

  switch (section.component) {
    case 'header':
      return (
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Header / Nav</p>
          <label className="block"><span className={L}>Title</span><input className={I + ' mt-1'} value={p.title || ''} onChange={(e) => set({ title: e.target.value })} /></label>
          <div><p className={L}>Logo</p><div className="mt-1 flex items-center gap-2">{p.logo && <img src={p.logo} alt="" className="h-8 w-8 rounded object-cover" />}<FileBtn onUpload={onUpload} uploading={uploading} cb={(url) => set({ logo: url })} />{p.logo && <button onClick={() => set({ logo: '' })} className="text-xs text-red-500 hover:underline">Remove</button>}</div></div>
          <div><p className={L}>Nav links</p><div className="mt-1"><Links links={p.links} set={(links) => set({ links })} targets={linkTargets} /></div></div>
          <div className="space-y-3"><Color label="Background" value={p.bg} onChange={(v) => set({ bg: v })} /><BgTransparency p={p} set={set} /><Color label="Text" value={p.color} onChange={(v) => set({ color: v })} /></div>
        </div>
      )
    case 'hero':
      return (
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Hero</p>
          <label className="block"><span className={L}>Heading</span><input className={I + ' mt-1'} value={p.heading} onChange={(e) => set({ heading: e.target.value })} /></label>
          <label className="block"><span className={L}>Subheading</span><textarea rows={2} className={I + ' mt-1 resize-none'} value={p.subheading} onChange={(e) => set({ subheading: e.target.value })} /></label>
          <label className="block"><span className={L}>Button label</span><input className={I + ' mt-1'} value={p.buttonLabel} onChange={(e) => set({ buttonLabel: e.target.value })} /></label>
          <label className="block"><span className={L}>Button link</span><input className={I + ' mt-1'} value={p.buttonHref} onChange={(e) => set({ buttonHref: e.target.value })} /></label>
          <div className="flex gap-2">{['center', 'left'].map((a) => (<button key={a} onClick={() => set({ align: a })} className={'flex-1 rounded-md border px-2 py-1 text-xs font-medium capitalize ' + (p.align === a ? 'border-emerald-600 bg-emerald-50 text-emerald-700' : 'border-slate-200 text-slate-600')}>{a}</button>))}</div>
          <div className="space-y-3"><Color label="Background" value={p.bgColor} onChange={(v) => set({ bgColor: v })} /><Color label="Text" value={p.color} onChange={(v) => set({ color: v })} /></div>
          <div><p className={L}>Background image</p><div className="mt-1 flex items-center gap-2">{p.image && <img src={p.image} alt="" className="h-10 w-16 rounded object-cover" />}<FileBtn onUpload={onUpload} uploading={uploading} cb={(url) => set({ image: url })} />{p.image && <button onClick={() => set({ image: '' })} className="text-xs text-red-500 hover:underline">Remove</button>}</div></div>
          <label className="block"><span className={L}>Height (px)</span><input type="number" className={I + ' mt-1'} value={p.height} onChange={(e) => set({ height: Number(e.target.value) || 200 })} /></label>
        </div>
      )
    case 'text':
      return (
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Text</p>
          <label className="block"><span className={L}>Heading</span><input className={I + ' mt-1'} value={p.heading} onChange={(e) => set({ heading: e.target.value })} /></label>
          <label className="block"><span className={L}>Body</span><textarea rows={5} className={I + ' mt-1 resize-none'} value={p.body} onChange={(e) => set({ body: e.target.value })} /></label>
          <div className="flex gap-2">{['left', 'center', 'right'].map((a) => (<button key={a} onClick={() => set({ align: a })} className={'flex-1 rounded-md border px-2 py-1 text-xs font-medium capitalize ' + (p.align === a ? 'border-emerald-600 bg-emerald-50 text-emerald-700' : 'border-slate-200 text-slate-600')}>{a}</button>))}</div>
          <div className="space-y-3"><Color label="Heading" value={p.color} onChange={(v) => set({ color: v })} /><Color label="Body" value={p.bodyColor} onChange={(v) => set({ bodyColor: v })} /></div>
        </div>
      )
    case 'button':
      return (
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Button</p>
          <label className="block"><span className={L}>Label</span><input className={I + ' mt-1'} value={p.label} onChange={(e) => set({ label: e.target.value })} /></label>
          <label className="block"><span className={L}>Link (URL)</span><input className={I + ' mt-1'} value={p.href} onChange={(e) => set({ href: e.target.value })} placeholder="https://…" /></label>
          <div className="flex gap-2">{['left', 'center', 'right'].map((a) => (<button key={a} onClick={() => set({ align: a })} className={'flex-1 rounded-md border px-2 py-1 text-xs font-medium capitalize ' + (p.align === a ? 'border-emerald-600 bg-emerald-50 text-emerald-700' : 'border-slate-200 text-slate-600')}>{a}</button>))}</div>
          <div className="space-y-3"><Color label="Fill" value={p.bg} onChange={(v) => set({ bg: v })} /><Color label="Text" value={p.color} onChange={(v) => set({ color: v })} /></div>
          <div className="flex gap-2">
            <label className="flex-1"><span className={L}>Font size</span><input type="number" className={I + ' mt-1'} value={p.size} onChange={(e) => set({ size: Number(e.target.value) || 12 })} /></label>
            <label className="flex-1"><span className={L}>Corner radius</span><input type="number" className={I + ' mt-1'} value={p.radius} onChange={(e) => set({ radius: Number(e.target.value) })} /></label>
          </div>
        </div>
      )
    case 'cta':
      return (
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Call to action</p>
          <label className="block"><span className={L}>Text</span><input className={I + ' mt-1'} value={p.text} onChange={(e) => set({ text: e.target.value })} /></label>
          <label className="block"><span className={L}>Button label</span><input className={I + ' mt-1'} value={p.buttonLabel} onChange={(e) => set({ buttonLabel: e.target.value })} /></label>
          <label className="block"><span className={L}>Button link</span><input className={I + ' mt-1'} value={p.buttonHref} onChange={(e) => set({ buttonHref: e.target.value })} /></label>
          <div className="space-y-3"><Color label="Background" value={p.bg} onChange={(v) => set({ bg: v })} /><BgTransparency p={p} set={set} /><Color label="Text" value={p.color} onChange={(v) => set({ color: v })} /></div>
        </div>
      )
    case 'cardgrid':
      return (
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Card grid</p>
          <label className="block"><span className={L}>Title</span><input className={I + ' mt-1'} value={p.title} onChange={(e) => set({ title: e.target.value })} /></label>
          {p.title && <Color label="Title colour" value={p.titleColor || '#1e293b'} onChange={(v) => set({ titleColor: v })} />}
          <div className="space-y-3 rounded-md border border-slate-200 p-2">
            <p className={L}>Card colours</p>
            <Color label="Card background" value={p.cardBg || '#ffffff'} onChange={(v) => set({ cardBg: v })} />
            <Color label="Card title" value={p.cardTitleColor || '#1e293b'} onChange={(v) => set({ cardTitleColor: v })} />
            <Color label="Card text" value={p.cardTextColor || '#64748b'} onChange={(v) => set({ cardTextColor: v })} />
          </div>
          <label className="block"><span className={L}>Columns</span><input type="number" min="1" max="4" className={I + ' mt-1'} value={p.columns} onChange={(e) => set({ columns: Math.max(1, Math.min(4, Number(e.target.value) || 1)) })} /></label>
          <div className="space-y-2">
            {(p.cards || []).map((card, idx) => (
              <div key={idx} className="rounded-md border border-slate-200 p-2">
                <div className="flex items-center justify-between"><span className="text-xs text-slate-400">Card {idx + 1}</span>{p.cards.length > 3 && <button onClick={() => set({ cards: p.cards.filter((_, k) => k !== idx) })} className="text-red-500 hover:text-red-700"><Trash2 className="h-4 w-4" /></button>}</div>
                <input className={I + ' mt-1'} placeholder="Title" value={card.title} onChange={(e) => set({ cards: p.cards.map((c, k) => (k === idx ? { ...c, title: e.target.value } : c)) })} />
                <textarea rows={2} className={I + ' mt-1 resize-none'} placeholder="Text" value={card.text} onChange={(e) => set({ cards: p.cards.map((c, k) => (k === idx ? { ...c, text: e.target.value } : c)) })} />
                <div className="mt-1 flex items-center gap-2">{card.image && <img src={card.image} alt="" className="h-8 w-12 rounded object-cover" style={{ objectPosition: `center ${card.imgY ?? 50}%` }} />}<FileBtn onUpload={onUpload} uploading={uploading} cb={(url) => set({ cards: p.cards.map((c, k) => (k === idx ? { ...c, image: url } : c)) })} children="Image" /></div>
                {card.image && (
                  <label className="mt-1 block text-xs text-slate-500">Image position: {card.imgY ?? 50}%
                    <input type="range" min="0" max="100" value={card.imgY ?? 50} onChange={(e) => set({ cards: p.cards.map((c, k) => (k === idx ? { ...c, imgY: Number(e.target.value) } : c)) })} className="mt-1 w-full accent-emerald-700" />
                  </label>
                )}
              </div>
            ))}
            <button onClick={() => set({ cards: [...(p.cards || []), { image: '', title: 'Card', text: 'Description' }] })} className="flex w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-slate-300 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-50"><Plus className="h-4 w-4" /> Add card</button>
          </div>
        </div>
      )
    case 'gallery':
      return (
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Gallery</p>
          <TitleFields p={p} set={set} />
          <label className="block"><span className={L}>Columns</span><input type="number" min="1" max="5" className={I + ' mt-1'} value={p.columns} onChange={(e) => set({ columns: Math.max(1, Math.min(5, Number(e.target.value) || 1)) })} /></label>
          <ImageList images={p.images} set={set} onUploadMany={onUploadMany} uploading={uploading} />
        </div>
      )
    case 'carousel':
      return (
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Carousel</p>
          <TitleFields p={p} set={set} />
          <ImageList images={p.images} set={set} onUploadMany={onUploadMany} uploading={uploading} />
          <div>
            <p className={L}>Image fit</p>
            <div className="mt-1 flex gap-2">{[['cover', 'Fill'], ['contain', 'Show whole image']].map(([v, n]) => (<button key={v} onClick={() => set({ fit: v })} className={'flex-1 rounded-md border px-2 py-1 text-xs font-medium ' + ((p.fit || 'cover') === v ? 'border-emerald-600 bg-emerald-50 text-emerald-700' : 'border-slate-200 text-slate-600')}>{n}</button>))}</div>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={!!p.autoHeight} onChange={(e) => set({ autoHeight: e.target.checked })} className="accent-emerald-700" /> Auto height (match the first image)</label>
          {!p.autoHeight && <label className="block"><span className={L}>Height</span><input type="number" className={I + ' mt-1'} value={p.height} onChange={(e) => set({ height: Number(e.target.value) || 200 })} /></label>}
          <label className="block"><span className={L}>Auto-rotate (ms)</span><input type="number" className={I + ' mt-1'} value={p.interval} onChange={(e) => set({ interval: Number(e.target.value) || 3500 })} /></label>
          <label className="block"><span className={L}>Corner radius</span><input type="number" className={I + ' mt-1'} value={p.rounded} onChange={(e) => set({ rounded: Number(e.target.value) })} /></label>
        </div>
      )
    case 'footer':
      return (
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Footer</p>
          <label className="block"><span className={L}>Text</span><input className={I + ' mt-1'} value={p.text} onChange={(e) => set({ text: e.target.value })} /></label>
          <div><p className={L}>Links</p><div className="mt-1"><Links links={p.links} set={(links) => set({ links })} targets={linkTargets} /></div></div>
          <div className="space-y-3"><Color label="Background" value={p.bg} onChange={(v) => set({ bg: v })} /><BgTransparency p={p} set={set} /><Color label="Text" value={p.color} onChange={(v) => set({ color: v })} /></div>
        </div>
      )
    default:
      return null
  }
}

export default ComponentProps
