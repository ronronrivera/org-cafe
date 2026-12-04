-- =====================================================================
-- Organization Café — Migration: seed org_categories
-- The three LCO organization categories. Idempotent: category_name is
-- UNIQUE, so re-running this (or running it after a manual insert) is safe.
-- =====================================================================

insert into public.org_categories (category_name)
values
    ('Academics'),
    ('Student Interest'),
    ('Religious Organizations Council')
on conflict (category_name) do nothing;
