import { createClient } from '@supabase/supabase-js'
import { auth } from './firebase'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY
export const BUCKET = import.meta.env.VITE_SUPABASE_BUCKET || 'clips'
export const supabaseConfigured = Boolean(url && anonKey)

// Supabase Third-Party Auth: Supabase trusts the Firebase ID token directly.
// The token needs the custom claim role=authenticated (scripts/set-claims.mjs).
export const supabase = supabaseConfigured
  ? createClient(url, anonKey, {
      accessToken: async () => (await auth.currentUser?.getIdToken(false)) ?? null,
    })
  : null

export async function uploadClip(path, blob, contentType) {
  if (!supabase) throw new Error('Supabase is not configured')
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, {
    contentType,
    upsert: false, // clips are never overwritten
  })
  if (error) throw error
  return path
}

export async function playbackUrl(path, seconds) {
  if (!supabase || !path) return null
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, seconds)
  if (error) throw error
  return data.signedUrl
}
