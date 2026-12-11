import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Images } from 'lucide-react'
import Lightbox from '../Lightbox'

// A pre-built, configurable component block.
// Props: { images: [url], height, interval, rounded, title, subtitle,
//          fit: 'cover' | 'contain', autoHeight (use the first image's proportions) }.
const Carousel = ({ props = {}, editable = false }) => {
  const images = Array.isArray(props.images) ? props.images : []
  const height = props.height || 360
  const rounded = props.rounded ?? 16
  const interval = props.interval || 3500
  const [i, setI] = useState(0)
  const [open, setOpen] = useState(null)
  const [ratio, setRatio] = useState(null) // first image width ÷ height, for autoHeight
  const fit = props.fit === 'contain' ? 'object-contain' : 'object-cover'
  const box = props.autoHeight && ratio ? { aspectRatio: ratio } : { height }

  useEffect(() => {
    if (editable || images.length < 2 || open !== null) return
    const t = setInterval(() => setI((v) => (v + 1) % images.length), interval)
    return () => clearInterval(t)
  }, [editable, images.length, interval, open])

  const go = (d) => (e) => { e.stopPropagation(); setI((v) => (v + d + images.length) % images.length) }

  const heading = (props.title || props.subtitle) && (
    <div className="px-8 pb-4 pt-8 text-center">
      {props.title && <h2 className="text-2xl font-bold text-slate-800 md:text-3xl" style={{ color: props.titleColor || undefined }}>{props.title}</h2>}
      {props.subtitle && <p className="mt-1 text-slate-500" style={{ color: props.subtitleColor || undefined }}>{props.subtitle}</p>}
    </div>
  )

  if (images.length === 0) {
    return (
      <div>
        {heading}
        <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-sm text-slate-400" style={{ height }}>
          <Images className="h-5 w-5" /> Carousel — add images in the panel
        </div>
      </div>
    )
  }

  return (
    <div>
    {heading}
    <div
      className={'relative overflow-hidden' + (editable ? '' : ' cursor-zoom-in')}
      style={{ ...box, borderRadius: rounded }}
      onClick={editable ? undefined : () => setOpen(i)}
    >
      {images.map((src, idx) => (
        <img
          key={idx}
          src={src}
          alt=""
          onLoad={idx === 0 ? (e) => e.currentTarget.naturalHeight && setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight) : undefined}
          className={'absolute inset-0 h-full w-full transition-opacity duration-700 ' + fit}
          style={{ opacity: idx === i ? 1 : 0 }}
        />
      ))}
      {images.length > 1 && (
        <>
          <button onClick={go(-1)} className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-black/40 p-2 text-white hover:bg-black/60">
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button onClick={go(1)} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-black/40 p-2 text-white hover:bg-black/60">
            <ChevronRight className="h-5 w-5" />
          </button>
          <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1.5">
            {images.map((_, idx) => (
              <span key={idx} className={'h-2 w-2 rounded-full ' + (idx === i ? 'bg-white' : 'bg-white/50')} />
            ))}
          </div>
        </>
      )}
      {open !== null && <Lightbox images={images} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />}
    </div>
    </div>
  )
}

export default Carousel
