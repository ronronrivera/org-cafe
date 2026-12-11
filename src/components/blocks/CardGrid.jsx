import { useState } from 'react'
import Lightbox from '../Lightbox'

const CardGrid = ({ props = {}, editable = false }) => {
  const cards = Array.isArray(props.cards) ? props.cards : []
  const images = cards.map((c) => c.image).filter(Boolean)
  const [open, setOpen] = useState(null)
  const cols = props.columns || 3
  return (
    <section className="px-8 py-10">
      {props.title && <h2 className="mb-6 text-center text-2xl font-bold text-slate-800 md:text-3xl" style={{ color: props.titleColor || undefined }}>{props.title}</h2>}
      <div className="mx-auto grid max-w-5xl items-start gap-5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {cards.map((card, i) => (
          <div key={i} className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200" style={{ backgroundColor: props.cardBg || undefined }}>
            {card.image && (
              <img
                src={card.image}
                alt=""
                onClick={editable ? undefined : () => setOpen(images.indexOf(card.image))}
                className={'h-40 w-full object-cover' + (editable ? '' : ' cursor-zoom-in')}
                style={{ objectPosition: `center ${card.imgY ?? 50}%` }}
              />
            )}
            <div className="p-4">
              <h3 className="font-semibold text-slate-800" style={{ color: props.cardTitleColor || undefined }}>{card.title || 'Card title'}</h3>
              {card.text && <p className="mt-1 text-sm text-slate-500" style={{ color: props.cardTextColor || undefined }}>{card.text}</p>}
            </div>
          </div>
        ))}
      </div>
      {open !== null && <Lightbox images={images} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />}
    </section>
  )
}

export default CardGrid
