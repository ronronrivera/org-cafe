// Edge Function: fee-sheet (ADMIN ONLY)
//
// Live read/write access to the LCO fee tracker Google Sheet for the admin
// "Student Payments" tab (SRS §3.5 admin table view). Actions:
//   { action: 'list' }                        → all rows
//   { action: 'add', record }                 → append a payment row
//   { action: 'update', tab, row, original, record } → edit one row (moves it
//                                               to another month tab if the
//                                               collection month changed)
//   { action: 'delete', tab, row, original }  → delete one row
//
// Payments live in one tab per month ("January 2027"), picked by the date of
// collection; see _shared/feeSheet.ts.
//
// Rows have no stable id in the sheet (people sort and insert rows), so an
// update carries the row's values as the admin last saw them; if that row no
// longer matches, the write is refused (409) instead of overwriting whatever
// row now sits at that position.
//
// Local:  supabase functions serve fee-sheet
// Deploy: supabase functions deploy fee-sheet

import { createClient } from 'npm:@supabase/supabase-js@2'
import { cors, json, readSheet, ensureMonthTab, monthTabFor, appendRow, updateRow, deleteRow, normId, MONTHS, FIELDS, type Field } from '../_shared/feeSheet.ts'

const ID_PATTERN = /^\d{2,4}-\d{4,6}$/
// Keep in sync with FEE_RULES in src/lib/fees.js.
const PERSON_PATTERN = /^\p{L}[\p{L} .,'-]{1,79}$/u // names: letters, spaces, . , ' -
const OR_PATTERN = /^\d{1,8}(-\d{1,8})?$/ // e.g. 2526-0001

type Rec = Record<Field, string>

// Validate and normalize a record from the browser. Returns an error string or the clean record.
function clean(input: Partial<Rec> | undefined): Rec | string {
  if (!input) return 'record is required.'
  const rec = {} as Rec
  for (const f of FIELDS) rec[f] = String(input[f] ?? '').trim()
  rec.student_id = normId(rec.student_id)

  // Values are written with USER_ENTERED (so dates become real dates); block
  // anything Sheets would treat as a formula.
  if (FIELDS.some((f) => /^[=+@]/.test(rec[f]))) return 'Values cannot start with =, + or @.'
  if (!ID_PATTERN.test(rec.student_id)) return 'ID Number must look like 000-00000.'
  if (!rec.name) return "Student's name is required."
  if (!PERSON_PATTERN.test(rec.name)) return "Student's name can only contain letters, spaces, and . , ' -"
  if (!rec.received_by) return 'Received by is required.'
  if (!PERSON_PATTERN.test(rec.received_by)) return "Received by can only contain letters, spaces, and . , ' -"
  if (rec.or_number && !OR_PATTERN.test(rec.or_number)) return 'OR Number must look like 2526-0001 (digits, one dash).'
  if (!rec.date) return 'Date of collection is required.'

  // Date inputs send YYYY-MM-DD; store it in the sheet's "19 January 2026" style.
  const iso = rec.date.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (iso) {
    const y = Number(iso[1])
    const d = new Date(Date.UTC(y, Number(iso[2]) - 1, Number(iso[3])))
    if (y < 2000 || d.getTime() > Date.now() + 36 * 3600 * 1000) return 'Date of collection must be a real date, not in the future.'
    rec.date = `${Number(iso[3])} ${MONTHS[Number(iso[2]) - 1]} ${iso[1]}`
  }
  return rec
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return json({ error: 'Missing authorization' }, 401)

  // Verify the caller is an admin (runs is_admin() as that user).
  const caller = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
  })
  const { data: isAdmin, error: adminErr } = await caller.rpc('is_admin')
  if (adminErr) return json({ error: 'Could not verify admin.' }, 500)
  if (!isAdmin) return json({ error: 'Only admins can access fee records.' }, 403)

  let body: { action?: string; tab?: string; row?: number; original?: Partial<Rec>; record?: Partial<Rec> }
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Invalid JSON body.' }, 400)
  }

  try {
    const tracker = await readSheet()
    const where = (r: { tab: string; row: number }) => `${r.tab}, row ${r.row}`

    if (body.action === 'list') return json({ rows: tracker.rows })

    if (body.action === 'add') {
      const rec = clean(body.record)
      if (typeof rec === 'string') return json({ error: rec }, 400)
      const dup = tracker.rows.find((r) => normId(r.student_id) === rec.student_id)
      if (dup) return json({ error: `${rec.student_id} is already recorded (${where(dup)}).` }, 409)
      const month = monthTabFor(rec.date)
      if (!month) return json({ error: 'Date of collection is not a valid date.' }, 400)
      await appendRow(await ensureMonthTab(tracker, month), rec)
      return json({ ok: true, tab: month })
    }

    // Same guard for update and delete: the row at that position must still hold
    // exactly what the admin saw, or we'd touch whichever row moved there.
    const tab = tracker.tabs.find((t) => t.title === body.tab)
    const current = tab?.rows.find((r) => r.row === body.row)
    const unchanged = current && FIELDS.every((f) => current[f] === String(body.original?.[f] ?? '').trim())
    const stale = () => json({ error: 'That row changed in the sheet since you loaded it. Refresh and try again.' }, 409)

    if (body.action === 'delete') {
      if (!tab || !unchanged) return stale()
      await deleteRow(tab, body.row!)
      return json({ ok: true })
    }

    if (body.action === 'update') {
      const rec = clean(body.record)
      if (typeof rec === 'string') return json({ error: rec }, 400)
      if (!tab || !unchanged) return stale()
      const dup = tracker.rows.find((r) => !(r.tab === tab.title && r.row === body.row) && normId(r.student_id) === rec.student_id)
      if (dup) return json({ error: `${rec.student_id} is already recorded (${where(dup)}).` }, 409)
      // Collection month changed → move the payment to that month's tab.
      // (Same month: edit in place, even for rows in the original tab.)
      const newMonth = monthTabFor(rec.date)
      const oldMonth = monthTabFor(current!.date) // null if the sheet holds another date format
      if (newMonth && oldMonth && newMonth !== oldMonth) {
        await appendRow(await ensureMonthTab(tracker, newMonth), rec)
        await deleteRow(tab, body.row!)
        return json({ ok: true, tab: newMonth })
      }
      await updateRow(tab, body.row!, rec)
      return json({ ok: true })
    }

    return json({ error: 'Unknown action.' }, 400)
  } catch (e) {
    console.error(e)
    return json({ error: e instanceof Error ? e.message : 'Fee sheet request failed.' }, 502)
  }
})
