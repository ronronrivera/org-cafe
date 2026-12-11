import { PRESET_COLORS } from '../lib/pageBuilder'

// Colour control used by the builder's properties panels: a picker, a HEX box (paste e.g.
// #24B800) and quick swatches (LCO green and gold first).
const SWATCHES = ['#24b800', '#e2c473', '#000000', '#ffffff', ...PRESET_COLORS.filter((c) => c !== '#ffffff')]
const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i
const normHex = (v) => {
  const h = v.trim().replace(/^#/, '').toLowerCase()
  return '#' + (h.length === 3 ? h.split('').map((c) => c + c).join('') : h)
}
const ColorField = ({ label, value, onChange }) => {
  const current = HEX.test(value || '') ? normHex(value) : '#000000'
  const commit = (e) => { if (HEX.test(e.target.value)) onChange(normHex(e.target.value)); else e.target.value = current }
  return (
    <div>
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <div className="mt-1 flex items-center gap-2">
        <input type="color" aria-label={`${label} picker`} className="h-8 w-10 shrink-0 cursor-pointer rounded border border-slate-200 bg-transparent p-0.5" value={current} onChange={(e) => onChange(e.target.value)} />
        {/* key resets the box when the colour changes elsewhere (picker, swatch, undo). */}
        <input
          key={current}
          defaultValue={current.toUpperCase()}
          aria-label={`${label} HEX code`}
          maxLength={7}
          spellCheck={false}
          onChange={(e) => HEX.test(e.target.value) && e.target.value.replace('#', '').length === 6 && onChange(normHex(e.target.value))}
          onBlur={commit}
          onKeyDown={(e) => e.key === 'Enter' && commit(e)}
          className="w-full min-w-0 rounded-md border border-slate-200 px-2 py-1.5 font-mono text-sm uppercase text-slate-700 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
        />
      </div>
      <div className="mt-1.5 flex flex-wrap gap-1">
        {SWATCHES.map((c) => (
          <button key={c} title={c.toUpperCase()} onClick={() => onChange(c)} style={{ backgroundColor: c }} className={'h-5 w-5 rounded-full border border-slate-300 ' + (current === c ? 'ring-2 ring-slate-800 ring-offset-1' : '')} />
        ))}
      </div>
    </div>
  )
}

export default ColorField
