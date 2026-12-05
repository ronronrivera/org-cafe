import { supabase } from './supabaseClient'

// LCO officers who collect fees, shown in the "Received by" dropdown (max 5).
// EXAMPLE NAMES — replace with the real officers. Anyone else can still be
// typed in via "Other".
export const FEE_OFFICERS = ['Maria Santos', 'Juan Dela Cruz', 'Ana Reyes', 'Jose Garcia', 'Liza Mendoza'].slice(0, 5)

// Field checks for the Record payment form. The fee-sheet Edge Function
// enforces the same rules server-side — keep the two in sync.
const PERSON = /^\p{L}[\p{L} .,'-]{1,79}$/u
export const FEE_RULES = {
  student_id: (v) => (/^\d{2,4}-\d{4,6}$/.test(v.trim()) ? null : 'Use the format 000-00000.'),
  or_number: (v) => (!v.trim() || /^\d{1,8}(-\d{1,8})?$/.test(v.trim()) ? null : 'Digits with one dash, e.g. 2526-0001.'),
  name: (v) => (!v.trim() ? "Enter the student's name." : PERSON.test(v.trim()) ? null : "Letters, spaces, and . , ' - only."),
  received_by: (v) => (!v.trim() ? 'Select an officer, or choose Other and type a name.' : PERSON.test(v.trim()) ? null : "Letters, spaces, and . , ' - only."),
  date: (v) => {
    if (!v) return 'Required.'
    const y = Number(v.slice(0, 4))
    return y < 2000 || v > new Date().toLocaleDateString('en-CA') ? 'Must not be in the future.' : null
  },
}

// The LCO fee tracker is a Google Sheet read/written live through two Edge
// Functions (see supabase/functions/_shared/feeSheet.ts):
//   fee-lookup — public; returns only Paid / Not Paid for one student ID
//   fee-sheet  — admin only; list / add / delete rows (no edits, by LCO request)

/** Pull the readable message out of an Edge Function error response. */
async function errorMessage(error) {
  let message = error.message
  try {
    const res = error.context
    if (res && typeof res.clone === 'function') {
      const text = await res.clone().text()
      try {
        message = JSON.parse(text).error || text || message
      } catch {
        message = text || message
      }
    }
  } catch {
    /* ignore */
  }
  return message
}

async function invoke(fn, body) {
  const { data, error } = await supabase.functions.invoke(fn, { body })
  if (error) return { data: null, error: await errorMessage(error) }
  return { data, error: null }
}

/** Public lookup. Resolves to { data: { student_id, status } } on success. */
export const lookupFeeStatus = (studentId) => invoke('fee-lookup', { student_id: studentId?.trim() })

/** Admin: every row of the tracker (all month tabs), each with its `tab` and 1-based sheet `row`. */
export async function listFeeRows() {
  const { data, error } = await invoke('fee-sheet', { action: 'list' })
  return { data: data?.rows ?? [], error }
}

/** Admin: append a payment row. `record` = { date, or_number, student_id, name, received_by }. */
export const addFeeRow = (record) => invoke('fee-sheet', { action: 'add', record })


/** Admin: delete one row; refused if the row no longer matches `original`. */
export const deleteFeeRow = (original) => invoke('fee-sheet', { action: 'delete', tab: original.tab, row: original.row, original })

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']

/** "19 January 2026" → "January 2026" (the month tab it belongs to); '' if unparseable. */
export function monthOf(value = '') {
  const iso = sheetDateToIso(value)
  if (!iso) return ''
  const m = MONTHS[Number(iso.slice(5, 7)) - 1]
  return `${m[0].toUpperCase()}${m.slice(1)} ${iso.slice(0, 4)}`
}

/** "19 January 2026" (the sheet's style) → "2026-01-19" for <input type="date">; '' if unparseable. */
export function sheetDateToIso(value = '') {
  const m = value.trim().match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/)
  if (!m) return ''
  const month = MONTHS.indexOf(m[2].toLowerCase()) + 1
  if (!month) return ''
  return `${m[3]}-${String(month).padStart(2, '0')}-${m[1].padStart(2, '0')}`
}
