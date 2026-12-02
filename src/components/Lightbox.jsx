import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'

// Full-size image viewer shared by the Gallery, Carousel, and Card grid blocks.
// Portaled to <body>: the public page scales sections with `transform`, which
// would otherwise make `position: fixed` relative to the scaled section.
const Lightbox = ({ images, index, onIndex, onClose }) => {
  const n = images.length
  const go = (d) => onIndex((index + d + n) % n)

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowLeft' && n > 1) onIndex((index - 1 + n) % n)
      else if (e.key === 'ArrowRight' && n > 1) onIndex((index + 1) % n)
    }
    window.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [index, n, onIndex, onClose])

  const btn = 'absolute rounded-full bg-white/10 p-2 text-white transition hover:bg-white/25'
  return createPortal(
    // stopPropagation: portal events still bubble through the React tree, and the
    // Carousel opens this viewer from its own onClick.
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-4 sm:p-12" onClick={(e) => { e.stopPropagation(); onClose() }}>
      <img src={images[index]} alt="" className="max-h-full max-w-full rounded-lg object-contain shadow-2xl" onClick={(e) => e.stopPropagation()} />
      <button onClick={onClose} className={btn + ' right-4 top-4'} aria-label="Close"><X className="h-6 w-6" /></button>
      {n > 1 && (
        <>
          <button onClick={(e) => { e.stopPropagation(); go(-1) }} className={btn + ' left-4 top-1/2 -translate-y-1/2'} aria-label="Previous"><ChevronLeft className="h-7 w-7" /></button>
          <button onClick={(e) => { e.stopPropagation(); go(1) }} className={btn + ' right-4 top-1/2 -translate-y-1/2'} aria-label="Next"><ChevronRight className="h-7 w-7" /></button>
          <span className="absolute bottom-4 left-1/2 -translate-x-1/2 text-sm text-white/70">{index + 1} / {n}</span>
        </>
      )}
    </div>,
    document.body,
  )
}

export default Lightbox
