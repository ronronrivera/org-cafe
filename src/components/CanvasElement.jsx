import { getEmbedUrl, elHeight } from '../lib/pageBuilder'
import { safeHref } from '../lib/links'

// Clip paths for shapes, so a colour or an image fill takes the same outline.
const SHAPE_CLIP = { triangle: 'polygon(50% 0, 100% 100%, 0 100%)' }

// Presentational render of a single canvas element. `editable` strips the live
// link behavior on buttons so clicks select instead of navigate. `onMeasure(ratio)`
// reports an image/video's natural height÷width once it loads (builder only).
const CanvasElement = ({ el, editable = false, positioned = true, onMeasure }) => {
  const s = el.style || {}
  const opacity = s.opacity != null && s.opacity < 100 ? { opacity: s.opacity / 100 } : {} // style.opacity is 0–100 %
  const base = positioned
    ? { position: 'absolute', left: el.x, top: el.y, width: el.w, ...opacity }
    : { position: 'relative', width: '100%', ...opacity }

  if (el.type === 'video') {
    const embed = getEmbedUrl(el.content)
    const height = elHeight(el) // a set `h`, else the video's proportions
    if (!el.content) {
      return (
        <div style={{ ...base, height, borderRadius: s.radius ?? 12 }} className="flex items-center justify-center bg-slate-100 text-xs text-slate-400">
          No video
        </div>
      )
    }
    if (embed) {
      return (
        <iframe
          src={embed}
          title="video"
          style={{ ...base, height, borderRadius: s.radius ?? 12, border: 0 }}
          allow="autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
        />
      )
    }
    return (
      <video
        src={el.content}
        style={{ ...base, height, objectFit: s.fit === 'contain' ? 'contain' : 'cover', background: '#000', borderRadius: s.radius ?? 12 }}
        onLoadedMetadata={onMeasure && ((e) => e.currentTarget.videoWidth && onMeasure(e.currentTarget.videoHeight / e.currentTarget.videoWidth))}
        muted
        loop
        autoPlay
        playsInline
        controls
      />
    )
  }

  if (el.type === 'image') {
    return el.content ? (
      <img
        src={el.content}
        alt=""
        draggable={false}
        onLoad={onMeasure && ((e) => e.currentTarget.naturalWidth && onMeasure(e.currentTarget.naturalHeight / e.currentTarget.naturalWidth))}
        style={{ ...base, height: elHeight(el) ?? 'auto', borderRadius: s.radius ?? 8, objectFit: s.fit === 'contain' ? 'contain' : 'cover', userSelect: 'none' }}
      />
    ) : (
      <div style={{ ...base, height: 160, borderRadius: s.radius ?? 8 }} className="flex items-center justify-center bg-slate-100 text-xs text-slate-400">
        No image
      </div>
    )
  }

  if (el.type === 'button') {
    const hasH = typeof el.h === 'number'
    const style = {
      ...base,
      background: s.bg,
      color: s.color,
      borderRadius: s.radius ?? 10,
      fontSize: s.fontSize,
      fontWeight: 600,
      textDecoration: 'none',
      boxSizing: 'border-box',
      cursor: editable ? 'move' : 'pointer',
      userSelect: 'none',
      whiteSpace: 'nowrap', // the builder grows the width to fit the label
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      ...(hasH
        ? { height: el.h, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 18px' }
        : { display: 'inline-block', textAlign: 'center', padding: '10px 18px' }),
    }
    if (editable) return <div style={style}>{el.content}</div>
    return (
      <a href={safeHref(el.href)} target={el.href?.startsWith('#') || el.href?.startsWith('?') ? undefined : '_blank'} rel="noopener noreferrer" style={style}>
        {el.content}
      </a>
    )
  }

  if (el.type === 'shape') {
    const fill = s.bg || '#059669'
    const img = s.fill === 'image' && s.image
    return (
      <div
        style={{
          ...base,
          height: el.h,
          backgroundColor: fill, // also the fallback while an image fill loads
          ...(img ? { backgroundImage: `url(${s.image})`, backgroundSize: 'cover', backgroundPosition: `${s.imgX ?? 50}% ${s.imgY ?? 50}%` } : {}),
          borderRadius: el.shape === 'ellipse' ? '50%' : el.shape === 'triangle' ? 0 : s.radius ?? 8,
          clipPath: SHAPE_CLIP[el.shape],
        }}
      />
    )
  }

  if (el.type === 'draw') {
    const pts = (el.points || []).map((p) => p.join(',')).join(' ')
    return (
      <svg
        viewBox={`0 0 ${el.vbW || el.w} ${el.vbH || el.h}`}
        preserveAspectRatio="none"
        width={positioned ? el.w : '100%'}
        height={el.h}
        style={{ ...base, height: el.h, display: 'block', overflow: 'visible' }}
      >
        <polyline points={pts} fill="none" stroke={s.stroke || '#111827'} strokeWidth={s.strokeWidth || 4} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )
  }

  // text / heading — optional outline (stroke drawn behind the fill via paint-order,
  // so it doesn't eat into thin letters) and "no fill" for hollow lettering.
  const outline = s.outlineWidth > 0 ? { WebkitTextStroke: `${s.outlineWidth * 2}px ${s.outlineColor || '#000000'}`, paintOrder: 'stroke fill' } : {}
  return (
    <div
      style={{
        ...base,
        ...outline,
        fontSize: s.fontSize,
        color: s.noFill ? 'transparent' : s.color,
        fontWeight: s.bold ? 700 : 400,
        textAlign: s.align || 'left',
        lineHeight: 1.3,
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
        userSelect: 'none',
      }}
    >
      {el.content}
    </div>
  )
}

export default CanvasElement
