import { useEffect, useRef, useState } from 'react'
import { playbackLinkFor } from './evidence'

// Treat a link as over a little early: its time starts when the server signs it, not when it arrives.
const MARGIN_MS = 5000
const isOver = (link) => Boolean(link) && Date.now() > link.expiresAt - MARGIN_MS

/**
 * A clip's video, played from a link that stops working after a few minutes. When the link runs out
 * while someone is reviewing, this asks for a new one (the server checks their role again) and the
 * video goes on from the same second.
 *
 * Returns { url, seek, videoProps }. url is undefined while loading and null when there is no video.
 */
export function usePlaybackLink(clip, getLink = playbackLinkFor) {
  const [links, setLinks] = useState({}) // docId -> { url, expiresAt } | null
  const ref = useRef(null)
  const at = useRef({ time: 0, playing: false }) // where the video is, kept up to date by its events
  const resume = useRef(null) // where to go on from once a new link has loaded
  const asking = useRef(new Set())
  const id = clip?.docId
  const link = id ? links[id] : undefined

  async function load() {
    if (asking.current.has(id)) return
    asking.current.add(id)
    try {
      const got = await getLink(clip)
      setLinks((l) => ({ ...l, [id]: got && { url: got.url, expiresAt: Date.now() + got.expiresInSec * 1000 } }))
    } catch {
      setLinks((l) => ({ ...l, [id]: null }))
    } finally {
      asking.current.delete(id)
    }
  }

  function renew(from) {
    resume.current = { id, ...from }
    load()
  }

  useEffect(() => {
    at.current = { time: 0, playing: false }
    resume.current = null
    if (id && (!links[id] || isOver(links[id]))) load()
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  function seek(time) {
    const v = ref.current
    if (!v) return
    if (isOver(link)) return renew({ time, playing: true })
    v.currentTime = time
    v.play().catch(() => {})
  }

  const track = (e) => { if (!resume.current) at.current.time = e.currentTarget.currentTime }
  const videoProps = {
    ref,
    src: link?.url,
    onTimeUpdate: track,
    onSeeking: track,
    onPlay: () => { at.current.playing = true },
    onPause: () => { at.current.playing = false },
    // The player asks for the file piece by piece, so an old link shows up here as an error.
    onError: () => { if (isOver(link) && !resume.current) renew({ ...at.current }) },
    onLoadedMetadata: (e) => {
      const from = resume.current
      resume.current = null
      if (from?.id !== id) return
      e.currentTarget.currentTime = from.time
      if (from.playing) e.currentTarget.play().catch(() => {})
    },
  }

  return { url: link === undefined ? undefined : link?.url ?? null, seek, videoProps }
}
