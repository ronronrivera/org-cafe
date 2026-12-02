-- =====================================================================
-- Organization Café — Migration: org-media upload size limit
-- Caps every object in the org-media bucket at 50 MB (the Supabase Free
-- plan's per-file maximum). The app checks the same limit before
-- uploading (src/lib/organizations.js) so users get a clear message.
-- =====================================================================

update storage.buckets
set file_size_limit = 52428800 -- 50 MB
where id = 'org-media';
