import { useState } from 'react'
import Lightbox from '../Lightbox'

const Gallery = ({ props = {}, editable = false }) => {
  const images = Array.isArray(props.images) ? props.images : []
  const [open, setOpen] = useState(null)
  const cols = props.columns || 3
  const heading = (props.title || props.subtitle) && (
    <div className="mb-6 text-center">
      {props.title && <h2 className="text-2xl font-bold text-slate-800 md:text-3xl" style={{ color: props.titleColor || undefined }}>{props.title}</h2>}
      {props.subtitle && <p className="mt-1 text-slate-500" style={{ color: props.subtitleColor || undefined }}>{props.subtitle}</p>}
    </div>
  )
  if (images.length === 0) {
    return <div className="px-8 py-10 text-center text-sm text-slate-400">{heading}Gallery — add images in the panel</div>
  }
  return (
    <section className="px-8 py-10">
      {heading}
      <div className="mx-auto grid max-w-5xl gap-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {images.map((src, i) => (
          <img
            key={i}
            src={src}
            alt=""
            onClick={editable ? undefined : () => setOpen(i)}
            className={'aspect-square w-full rounded-lg object-cover' + (editable ? '' : ' cursor-zoom-in transition hover:opacity-90')}
          />
        ))}
      </div>
      {open !== null && <Lightbox images={images} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />}
    </section>
  )
}

export default Gallery
