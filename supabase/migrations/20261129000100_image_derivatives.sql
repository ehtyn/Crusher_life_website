-- Product photo derivatives. image_urls / photo_override_url now hold the DETAIL image
-- (~1280 px WebP); these hold the matching card THUMBNAIL (~480 px WebP).
-- image_thumb_urls is parallel to image_urls (same length, same order) for rows written
-- by the new sync. Older rows have it empty and keep rendering their existing URLs.
alter table public.products
  add column image_thumb_urls text[] not null default '{}',
  add column photo_override_thumb_url text;
