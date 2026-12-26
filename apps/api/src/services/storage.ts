// Supabase Storage, used with the secret key from the server only. The bucket stays
// private: phones get one-time signed upload URLs, assessors get short-lived playback URLs.
import { createClient } from '@supabase/supabase-js'
import type { ClipStorage } from '../ports.ts'

export function supabaseStorage({ url, secretKey, bucket }: { url: string; secretKey: string; bucket: string }): ClipStorage {
  const supabase = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const files = () => supabase.storage.from(bucket)

  return {
    async createUploadUrl(path) {
      // upsert stays off, so a path can be written once: a clip can't be replaced after upload.
      const { data, error } = await files().createSignedUploadUrl(path)
      if (error) throw error
      return data.signedUrl
    },
    async download(path) {
      const { data, error } = await files().download(path)
      if (error) {
        const status = (error as { statusCode?: string | number; status?: number }).statusCode ?? (error as { status?: number }).status
        if (String(status) === '404' || /not found/i.test(error.message)) return null
        throw error
      }
      return new Uint8Array(await data.arrayBuffer())
    },
    async replace(path, bytes, mimeType) {
      const { error } = await files().upload(path, bytes, { contentType: mimeType, upsert: true })
      if (error) throw error
    },
    async remove(path) {
      const { error } = await files().remove([path])
      if (error) throw error
    },
    async createPlaybackUrl(path, ttlSeconds) {
      const { data, error } = await files().createSignedUrl(path, ttlSeconds)
      if (error) throw error
      return data.signedUrl
    },
  }
}
