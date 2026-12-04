import { supabase } from './supabaseClient'
import { slugify } from './slug'

const BUCKET = 'org-media'

/** Categories for the org form (FK target of organizations.category_id). */
export async function listCategories() {
  const { data, error } = await supabase
    .from('org_categories')
    .select('category_id, category_name')
    .order('category_name')
  return { data: data ?? [], error: error?.message ?? null }
}

/** All organizations, newest first, with their category name embedded. */
export async function listOrganizations() {
  const { data, error } = await supabase
    .from('organizations')
    .select(
      'org_id, org_name, description, logo, background_image, fb_page_link, join_form_link, status, category_id, org_categories(category_name)',
    )
    .order('created_at', { ascending: false })
  return { data: data ?? [], error: error?.message ?? null }
}

// Per-file limits. Videos match the org-media bucket's file_size_limit (see
// migration 20260905000014), so the server enforces the same cap.
export const MAX_IMAGE_MB = 10
export const MAX_VIDEO_MB = 50
const VIDEO_TOO_BIG = `Videos must be under ${MAX_VIDEO_MB} MB. For longer videos, upload to YouTube and use "Add video by URL".`

/** Returns a user-facing error if `file` is the wrong type or too large, else null. */
export function checkMediaFile(file) {
  const isVideo = file.type.startsWith('video/')
  if (!isVideo && !file.type.startsWith('image/')) return `"${file.name}" is not an image or video.`
  const mb = file.size / (1024 * 1024)
  if (isVideo && mb > MAX_VIDEO_MB) return VIDEO_TOO_BIG
  if (!isVideo && mb > MAX_IMAGE_MB) return `Images must be under ${MAX_IMAGE_MB} MB ("${file.name}" is ${mb.toFixed(1)} MB).`
  return null
}

/**
 * Upload an image (or video) into the org's folder (RLS storage convention is
 * "<org_id>/..."), returning its public URL.
 */
export async function uploadImage(orgId, file, prefix) {
  const invalid = checkMediaFile(file)
  if (invalid) return { url: null, error: invalid }
  const ext = file.name.includes('.') ? file.name.split('.').pop() : 'png'
  const path = `${orgId}/${prefix}-${Date.now()}.${ext}`
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, { upsert: true })
  if (error) {
    const tooBig = /maximum allowed size|payload too large|413/i.test(`${error.message} ${error.statusCode ?? ''}`)
    if (tooBig) return { url: null, error: file.type.startsWith('video/') ? VIDEO_TOO_BIG : 'That file is too large to upload.' }
    return { url: null, error: error.message }
  }
  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path)
  return { url: data.publicUrl, error: null }
}

/**
 * Public page addresses come from the name (/org/<slug>), so two orgs whose names
 * give the same slug would share one address. Returns an error message or null.
 */
export async function checkOrgNameFree(name, exceptOrgId = null) {
  const slug = slugify(name)
  if (!slug) return 'Organization name must contain letters or numbers.'
  const { data, error } = await supabase.from('organizations').select('org_id, org_name')
  if (error) return error.message
  const clash = (data ?? []).find((o) => o.org_id !== exceptOrgId && slugify(o.org_name) === slug)
  return clash ? `An organization named “${clash.org_name}” already exists. Choose a different name.` : null
}

/**
 * Create an organization, then (if provided) upload logo/background under its
 * folder and patch the row with their URLs. The org_id isn't known until the
 * row exists, which is why images are a second step.
 */
export async function createOrganization({
  org_name,
  description,
  category_id,
  fb_page_link,
  join_form_link,
  logoFile,
  backgroundFile,
}) {
  const taken = await checkOrgNameFree(org_name)
  if (taken) return { data: null, error: taken }
  const { data: org, error } = await supabase
    .from('organizations')
    .insert({
      org_name,
      description: description || null,
      category_id: category_id || null,
      fb_page_link: fb_page_link || null,
      join_form_link: join_form_link || null,
    })
    .select('org_id, org_name, description, logo, background_image, fb_page_link, join_form_link, status, category_id, org_categories(category_name)')
    .single()
  if (error) return { data: null, error: error.message }

  const patch = {}
  if (logoFile) {
    const { url, error: e } = await uploadImage(org.org_id, logoFile, 'logo')
    if (e) return { data: org, error: `Organization created, but logo upload failed: ${e}` }
    patch.logo = url
  }
  if (backgroundFile) {
    const { url, error: e } = await uploadImage(org.org_id, backgroundFile, 'bg')
    if (e) return { data: org, error: `Organization created, but background upload failed: ${e}` }
    patch.background_image = url
  }

  if (Object.keys(patch).length > 0) {
    const { data: updated, error: e } = await supabase
      .from('organizations')
      .update(patch)
      .eq('org_id', org.org_id)
      .select('org_id, org_name, description, logo, background_image, fb_page_link, join_form_link, status, category_id, org_categories(category_name)')
      .single()
    if (e) return { data: { ...org, ...patch }, error: e.message }
    return { data: updated, error: null }
  }

  return { data: org, error: null }
}

/**
 * Delete an organization. Runs via the `delete-org` Edge Function so it can also
 * remove the org_reps' auth.users accounts and storage files (service_role only).
 */
export async function deleteOrganization(orgId) {
  const { error } = await supabase.functions.invoke('delete-org', { body: { org_id: orgId } })
  if (!error) return { error: null }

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
  return { error: message }
}

const ORG_COLUMNS =
  'org_id, org_name, description, logo, background_image, fb_page_link, join_form_link, status, category_id, org_categories(category_name)'

/** The organization the signed-in org_rep manages (resolved via RPC). */
export async function getMyOrganization() {
  const { data: orgId, error: rpcErr } = await supabase.rpc('get_user_org_id')
  if (rpcErr) return { data: null, error: rpcErr.message }
  if (!orgId) return { data: null, error: 'No organization is linked to this account.' }

  const { data, error } = await supabase
    .from('organizations')
    .select(ORG_COLUMNS)
    .eq('org_id', orgId)
    .single()
  return { data, error: error?.message ?? null }
}

/**
 * Update an org's editable fields (+ optional new logo/background). RLS lets an
 * org_rep update only their own org, and admins any org.
 */
export async function updateOrganization(orgId, fields, { logoFile, backgroundFile } = {}) {
  const patch = { ...fields }
  if (patch.org_name !== undefined) {
    const taken = await checkOrgNameFree(patch.org_name, orgId)
    if (taken) return { data: null, error: taken }
  }

  if (logoFile) {
    const { url, error } = await uploadImage(orgId, logoFile, 'logo')
    if (error) return { data: null, error: `Logo upload failed: ${error}` }
    patch.logo = url
  }
  if (backgroundFile) {
    const { url, error } = await uploadImage(orgId, backgroundFile, 'bg')
    if (error) return { data: null, error: `Background upload failed: ${error}` }
    patch.background_image = url
  }

  const { data, error } = await supabase
    .from('organizations')
    .update(patch)
    .eq('org_id', orgId)
    .select(ORG_COLUMNS)
    .single()
  return { data, error: error?.message ?? null }
}
