// Shared Google Sheets access for the fee-clearance Edge Functions.
//
// The LCO fee tracker lives in a Google Sheet that stays the source of truth;
// these functions read/write it live through the Sheets API using a Google
// service account (the sheet must be shared with the service account's email
// as Editor). Credentials never reach the browser.
//
// Secrets (supabase secrets set ... / supabase/functions/.env locally):
//   GOOGLE_SERVICE_ACCOUNT_JSON  the full service-account key JSON
//   FEE_SHEET_ID                 spreadsheet id (the long part of its URL)
//   FEE_SHEET_TAB                optional tab name; defaults to the first tab
//   FEE_SHEET_TEMPLATE_TAB       optional tab copied for each new month; defaults
//                                to FEE_SHEET_TAB (see "Sheets API helpers")
//
// Switching from a test sheet to the real LCO sheet = change FEE_SHEET_ID (and
// FEE_SHEET_TAB if needed) and share the real sheet with the same service
// account. Columns are located by their header text, not position.

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

// Field → accepted header spellings (compared lowercased, non-letters stripped).
const HEADERS = {
  date: ['dateofcollection', 'date'],
  or_number: ['ornumber', 'or', 'orno'],
  student_id: ['idnumber', 'studentid', 'idno', 'id'],
  name: ['studentsname', 'studentname', 'name'],
  received_by: ['receivedby'],
} as const
export type Field = keyof typeof HEADERS
export const FIELDS = Object.keys(HEADERS) as Field[]

export type FeeRow = { row: number; tab: string } & Record<Field, string>

const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z]/g, '')
export const normId = (s: unknown) => String(s ?? '').replace(/\s+/g, '')

// ---------------------------------------------------------------------------
// Google OAuth: sign a JWT with the service-account key, exchange for a token.
// ---------------------------------------------------------------------------
let cachedToken: { token: string; exp: number } | null = null

const b64url = (data: ArrayBuffer | string) => {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function getAccessToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  if (cachedToken && cachedToken.exp - 60 > now) return cachedToken.token

  const raw = Deno.env.get('GOOGLE_SERVICE_ACCOUNT_JSON')
  if (!raw) throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON is not set.')
  const { client_email, private_key } = JSON.parse(raw)

  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claims = b64url(
    JSON.stringify({
      iss: client_email,
      scope: 'https://www.googleapis.com/auth/spreadsheets',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    }),
  )
  const pem = private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0))
  const key = await crypto.subtle.importKey(
    'pkcs8',
    der,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${header}.${claims}`))

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${header}.${claims}.${b64url(sig)}`,
    }),
  })
  const body = await res.json()
  if (!res.ok) throw new Error(`Google auth failed: ${body.error_description || body.error}`)
  cachedToken = { token: body.access_token, exp: now + body.expires_in }
  return body.access_token
}

// ---------------------------------------------------------------------------
// Sheets API helpers
//
// One tab per month, named like "January 2027" and chosen by the payment's
// DATE OF COLLECTION (a January payment entered in February still goes to
// January). A missing month tab is created by duplicating the template tab
// (FEE_SHEET_TEMPLATE_TAB, else FEE_SHEET_TAB, else the first tab) and clearing
// its data rows, so every month keeps the LCO's formatting. The template /
// original tab is still read, so data recorded before monthly tabs stays visible.
// ---------------------------------------------------------------------------
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const MONTH_TAB = new RegExp(`^(${MONTHS.join('|')}) \\d{4}$`, 'i')

/** "19 January 2026" (the stored date style) → "January 2026", or null. */
export function monthTabFor(date: string): string | null {
  const m = date.trim().match(/^\d{1,2}\s+([A-Za-z]+)\s+(\d{4})$/)
  const month = m && MONTHS.find((x) => x.toLowerCase() === m[1].toLowerCase())
  return month ? `${month} ${m![2]}` : null
}

const a1 = (title: string) => `'${title.replace(/'/g, "''")}'!`

async function sheets(path: string, init: RequestInit = {}) {
  const id = Deno.env.get('FEE_SHEET_ID')
  if (!id) throw new Error('FEE_SHEET_ID is not set.')
  const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${id}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${await getAccessToken()}`, 'Content-Type': 'application/json' },
  })
  const body = await res.json()
  if (!res.ok) throw new Error(`Google Sheets error: ${body.error?.message ?? res.status}`)
  return body
}

// Column letter for a 0-based index (0 → A, 26 → AA).
const col = (i: number): string => (i < 26 ? '' : col(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26))

type TabInfo = { sheetId: number; title: string }

export type Tab = TabInfo & {
  rows: FeeRow[]
  columns: Record<Field, number> // 0-based column index of each field
  headerRow: number // 1-based sheet row of the header
}

export type Tracker = {
  tabs: Tab[] // every tab holding payments (template/original + month tabs)
  rows: FeeRow[] // all payments across those tabs, each tagged with its tab
  template: Tab
}

async function listTabs(): Promise<TabInfo[]> {
  const { sheets: list = [] } = await sheets('?fields=sheets.properties(sheetId,title)')
  return list.map((t: { properties: TabInfo }) => ({ sheetId: t.properties.sheetId, title: t.properties.title }))
}

// The template/original tab. A configured name that no longer exists (e.g. the
// tab was renamed from "Collections" to "January 2026") falls back to the first
// tab instead of breaking every request; new month tabs are added at the end,
// so the first tab stays the original one.
function templateOf(tabs: TabInfo[]): TabInfo {
  if (!tabs.length) throw new Error('The fee sheet has no tabs.')
  const names = [Deno.env.get('FEE_SHEET_TEMPLATE_TAB'), Deno.env.get('FEE_SHEET_TAB')].filter(Boolean)
  for (const name of names) {
    const t = tabs.find((x) => x.title === name)
    if (t) return t
    console.warn(`Fee sheet tab "${name}" not found; using the first tab ("${tabs[0].title}").`)
  }
  return tabs[0]
}

/** Parse one tab's values. The header row is found by scanning for "ID Number". */
function parseTab(info: TabInfo, values: string[][]): Tab | null {
  const headerIdx = values.findIndex((r) => r.some((c) => (HEADERS.student_id as readonly string[]).includes(norm(c))))
  if (headerIdx === -1) return null
  const header = values[headerIdx].map(norm)
  const columns = {} as Record<Field, number>
  for (const f of FIELDS) {
    const i = header.findIndex((h) => (HEADERS[f] as readonly string[]).includes(h))
    if (i === -1) throw new Error(`Fee sheet tab "${info.title}" is missing the column for "${f}".`)
    columns[f] = i
  }
  const rows: FeeRow[] = []
  values.slice(headerIdx + 1).forEach((r, i) => {
    const rec = { row: headerIdx + 2 + i, tab: info.title } as FeeRow
    for (const f of FIELDS) rec[f] = String(r[columns[f]] ?? '').trim()
    if (rec.student_id || rec.name) rows.push(rec) // skip blank/spacer rows
  })
  return { ...info, rows, columns, headerRow: headerIdx + 1 }
}

/** Read every payment tab: the template/original tab plus all "Month YYYY" tabs. */
export async function readSheet(): Promise<Tracker> {
  const all = await listTabs()
  const tmpl = templateOf(all)
  const targets = [tmpl, ...all.filter((t) => t !== tmpl && MONTH_TAB.test(t.title))]
  const qs = targets.map((t) => `ranges=${encodeURIComponent(`${a1(t.title)}A1:Z`)}`).join('&')
  const { valueRanges = [] } = await sheets(`/values:batchGet?${qs}&valueRenderOption=FORMATTED_VALUE`)

  const tabs: Tab[] = []
  targets.forEach((t, i) => {
    const parsed = parseTab(t, (valueRanges[i]?.values ?? []) as string[][])
    if (parsed) tabs.push(parsed)
    else if (t === tmpl) throw new Error('Could not find the "ID Number" header in the fee sheet.')
  })
  return { tabs, rows: tabs.flatMap((t) => t.rows), template: tabs.find((t) => t.sheetId === tmpl.sheetId)! }
}

/** The tab for a month, creating it from the template (data rows cleared) if missing. */
export async function ensureMonthTab(tracker: Tracker, title: string): Promise<Tab> {
  const found = tracker.tabs.find((t) => t.title.toLowerCase() === title.toLowerCase())
  if (found) return found
  const tmpl = tracker.template
  let sheetId: number
  try {
    const res = await sheets(':batchUpdate', {
      method: 'POST',
      body: JSON.stringify({ requests: [{ duplicateSheet: { sourceSheetId: tmpl.sheetId, newSheetName: title, insertSheetIndex: 9999 } }] }),
    })
    sheetId = res.replies[0].duplicateSheet.properties.sheetId
  } catch (e) {
    // Two payments for a new month at once: the other request created it first.
    const existing = (await listTabs()).find((t) => t.title.toLowerCase() === title.toLowerCase())
    if (!existing) throw e
    return { ...existing, rows: [], columns: tmpl.columns, headerRow: tmpl.headerRow }
  }
  // Keep the template's header and formatting; remove the copied payments.
  await sheets(`/values/${encodeURIComponent(`${a1(title)}A${tmpl.headerRow + 1}:Z`)}:clear`, { method: 'POST', body: '{}' })
  await sortMonthTabs(tmpl.sheetId)
  const tab: Tab = { sheetId, title, rows: [], columns: tmpl.columns, headerRow: tmpl.headerRow }
  tracker.tabs.push(tab)
  return tab
}

// "March 2027" → 202703 for ordering (null for non-month tab names).
const monthKey = (title: string) => {
  const m = title.match(MONTH_TAB)
  if (!m) return null
  return Number(title.slice(-4)) * 100 + MONTHS.findIndex((x) => x.toLowerCase() === m[1].toLowerCase()) + 1
}

/**
 * Put the tabs in calendar order: a non-month template tab first, then every
 * "Month YYYY" tab oldest → newest, then any other tabs in their current order.
 * Runs after a new month tab is created, so a late January entry made after
 * February exists still lands before February.
 */
async function sortMonthTabs(templateId: number) {
  const tabs = await listTabs() // in current sheet order
  const tmpl = tabs.find((t) => t.sheetId === templateId)
  const months = tabs.filter((t) => monthKey(t.title) !== null).sort((a, b) => monthKey(a.title)! - monthKey(b.title)!)
  const lead = tmpl && monthKey(tmpl.title) === null ? [tmpl] : [] // a month-named template sorts with the months
  const rest = tabs.filter((t) => !lead.includes(t) && !months.includes(t))
  const order = [...lead, ...months, ...rest]
  if (order.every((t, i) => t.sheetId === tabs[i].sheetId)) return
  // Applied in sequence, setting each tab's index in turn yields exactly `order`.
  await sheets(':batchUpdate', {
    method: 'POST',
    body: JSON.stringify({
      requests: order.map((t, i) => ({ updateSheetProperties: { properties: { sheetId: t.sheetId, index: i }, fields: 'index' } })),
    }),
  })
}

/** Build a full sheet row (A..last mapped column) from field values. */
function toRowValues(tab: Tab, rec: Record<Field, string>) {
  const width = Math.max(...Object.values(tab.columns)) + 1
  const out: (string | null)[] = Array(width).fill(null)
  for (const f of FIELDS) out[tab.columns[f]] = rec[f]
  return out
}

/** Append a payment row after the last row of a tab's table. */
//
// Sheets gives an inserted row the formatting of the row above it. In a fresh
// month tab that's the header (bold, grey, and a number format that shows the
// date as a serial like 46361), so the new row then gets the formatting of a
// real payment row copied from the template tab.
export async function appendRow(tab: Tab, rec: Record<Field, string>, template: Tab) {
  const lastCol = Math.max(...Object.values(tab.columns))
  const range = `${a1(tab.title)}A${tab.headerRow}:${col(lastCol)}`
  const res = await sheets(
    `/values/${encodeURIComponent(range)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    { method: 'POST', body: JSON.stringify({ values: [toRowValues(tab, rec)] }) },
  )
  const row = Number(String(res.updates?.updatedRange ?? '').match(/(\d+)(?::[A-Z]+\d+)?$/)?.[1])
  if (row) await formatPaymentRow(tab, row, lastCol + 1, template)
}

/** Give `row` of `tab` the look of a payment row (not the header's). */
async function formatPaymentRow(tab: Tab, row: number, width: number, template: Tab) {
  const dest = { sheetId: tab.sheetId, startRowIndex: row - 1, endRowIndex: row, startColumnIndex: 0, endColumnIndex: width }
  const ref = template.rows[0]?.row // first payment row of the template tab
  const requests = ref
    ? [{
        copyPaste: {
          source: { sheetId: template.sheetId, startRowIndex: ref - 1, endRowIndex: ref, startColumnIndex: 0, endColumnIndex: width },
          destination: dest,
          pasteType: 'PASTE_FORMAT',
        },
      }]
    : [
        // Template has no payment rows to copy from: plain row, readable date.
        {
          repeatCell: {
            range: dest,
            cell: { userEnteredFormat: { textFormat: { bold: false }, backgroundColor: { red: 1, green: 1, blue: 1 } } },
            fields: 'userEnteredFormat.textFormat.bold,userEnteredFormat.backgroundColor',
          },
        },
        {
          repeatCell: {
            range: { ...dest, startColumnIndex: tab.columns.date, endColumnIndex: tab.columns.date + 1 },
            cell: { userEnteredFormat: { numberFormat: { type: 'DATE', pattern: 'd mmmm yyyy' } } },
            fields: 'userEnteredFormat.numberFormat',
          },
        },
      ]
  await sheets(':batchUpdate', { method: 'POST', body: JSON.stringify({ requests }) })
}

/** Delete one whole row of a tab (the rows below move up). */
export async function deleteRow(tab: Tab, row: number) {
  await sheets(':batchUpdate', {
    method: 'POST',
    body: JSON.stringify({
      requests: [{ deleteDimension: { range: { sheetId: tab.sheetId, dimension: 'ROWS', startIndex: row - 1, endIndex: row } } }],
    }),
  })
}
