-- bluetick: Supabase Storage setup (free plan).
-- The bucket is needed in every setup. With the API (apps/api) phones never talk to Supabase
-- directly: the API uses the secret key, signed upload URLs and signed playback URLs, so the
-- policies below matter only for the browser-only fallback (no VITE_API_URL).
-- Run in Supabase Dashboard > SQL Editor AFTER:
--   1. Authentication > Sign In / Providers > Third-Party Auth > Add Firebase, enter your Firebase project ID.
--   2. Running scripts/set-claims.mjs so every Firebase user has the claim role=authenticated.
-- Replace YOUR_FIREBASE_PROJECT_ID below (3 places).

-- Private bucket, 50 MB max per file (free-plan cap), video only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('clips', 'clips', false, 52428800, array['video/webm', 'video/mp4', 'video/quicktime'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Only tokens issued by OUR Firebase project get in (Supabase recommends this restrictive policy).
create policy "only our firebase project"
on storage.objects as restrictive
to authenticated
using (
  (auth.jwt() ->> 'iss') = 'https://securetoken.google.com/YOUR_FIREBASE_PROJECT_ID'
  and (auth.jwt() ->> 'aud') = 'YOUR_FIREBASE_PROJECT_ID'
)
with check (
  (auth.jwt() ->> 'iss') = 'https://securetoken.google.com/YOUR_FIREBASE_PROJECT_ID'
  and (auth.jwt() ->> 'aud') = 'YOUR_FIREBASE_PROJECT_ID'
);

-- Files live at clips/<firebase uid>/<clipId>.<ext>
create policy "worker uploads own clips"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'clips'
  and (storage.foldername(name))[1] = (auth.jwt() ->> 'sub')
);

-- No update/delete policy on purpose: a clip can't be replaced after upload.

create policy "worker reads own clips, assessor reads all"
on storage.objects for select
to authenticated
using (
  bucket_id = 'clips'
  and (
    (storage.foldername(name))[1] = (auth.jwt() ->> 'sub')
    or (auth.jwt() ->> 'app_role') = 'assessor'
  )
);
