#!/usr/bin/env node
// Runs the labelled test set through Gemini and counts how many results match the labels.
// Same prompt, schema and post-processing as the app. Usage and label format: eval/README.md
//
//   npm run eval -- --check                 validate eval/testset.json and the clips, no API calls
//   npm run eval                            run every clip with the app's current prompt
//   npm run eval -- --prompt clip-analysis-v1 --only c01,c02 --repeat 2
//   npm run eval -- --rescore               score saved results again (after editing labels)
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import {
  CLIP_PROMPTS,
  applySilentCheck,
  needsSilentCheck,
  silentCheckPrompt,
  silentCheckRequest,
  DEFAULT_GEMINI_MODEL,
  MAX_INLINE_BYTES,
  PROMPT_VERSION,
  checklist,
  clipAnalysisPrompt,
  clipAnalysisRequest,
  clipPromptArgs,
  criteria,
  normaliseAnalysis,
} from '@pos/shared'
import { withoutSound } from '../apps/api/src/lib/video.ts'
import { scoreClip, summarise } from './score.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const MIME = { '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.3gp': 'video/3gpp', '.mkv': 'video/x-matroska' }
const KINDS = ['good', 'weak', 'missing_step', 'cut', 'unusable', 'wrong_task', 'trick', 'other']

const { values: opt } = parseArgs({
  options: {
    testset: { type: 'string', default: 'eval/testset.json' },
    clips: { type: 'string', default: 'eval/clips' },
    prompt: { type: 'string', default: PROMPT_VERSION },
    model: { type: 'string' },
    only: { type: 'string' },
    repeat: { type: 'string', default: '1' },
    delay: { type: 'string', default: '4000' },
    temperature: { type: 'string', default: '0.2' },
    check: { type: 'boolean', default: false },
    rescore: { type: 'boolean', default: false },
    force: { type: 'boolean', default: false },
    verbose: { type: 'boolean', short: 'v', default: false },
  },
})

loadEnv(['.env.local', '.env.eval', 'apps/api/.env.local'])
const MODEL = opt.model || process.env.GEMINI_MODEL || process.env.VITE_GEMINI_MODEL || DEFAULT_GEMINI_MODEL
if (!CLIP_PROMPTS[opt.prompt]) die(`Unknown --prompt ${opt.prompt}. Known: ${Object.keys(CLIP_PROMPTS).join(', ')}`)

const byId = new Map(criteria.map((c) => [c.id, c]))

const testsetPath = resolve(ROOT, opt.testset)
if (!existsSync(testsetPath)) die(`No test set at ${opt.testset}. Copy eval/testset.example.json to eval/testset.json first.`)
let labels = JSON.parse(readFileSync(testsetPath, 'utf8'))
if (opt.only) {
  const want = new Set(opt.only.split(','))
  labels = labels.filter((l) => want.has(l.id))
}

const problems = labels.flatMap(validate)
if (problems.length) {
  console.error(`Test set problems:\n${problems.map((p) => `  - ${p}`).join('\n')}`)
  process.exit(1)
}
if (opt.check) {
  const rows = labels.map((l) => ({ l, note: prepareClip(l, true).note }))
  const have = rows.filter((r) => r.note !== 'MISSING FILE').length
  console.log(`Labels OK. ${have} of ${labels.length} clips are ready (files in ${opt.clips}/ or YouTube links).`)
  for (const { l, note } of rows)
    console.log(`  ${l.id.padEnd(22)} ${(l.file || 'youtube').padEnd(9)} say ${l.spoken_code}  ${l.target.padEnd(11)} ${note}`)
  process.exit(0)
}

const outDir = join(ROOT, 'eval/results', opt.prompt, MODEL)
mkdirSync(outDir, { recursive: true })
const repeat = Math.max(1, Number(opt.repeat) || 1)
let client
const results = []

for (const label of labels) {
  for (let run = 1; run <= repeat; run++) {
    const file = join(outDir, `${label.id}.run${run}.json`)
    let saved = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null
    if (!saved || (opt.force && !opt.rescore)) {
      if (opt.rescore) {
        results.push({ id: label.id, run, kind: label.kind, checks: [], error: 'no saved result' })
        continue
      }
      saved = await callGemini(label)
      writeFileSync(file, JSON.stringify(saved, null, 2))
      if (Number(opt.delay)) await sleep(Number(opt.delay))
    }
    if (saved.error) {
      results.push({ id: label.id, run, kind: label.kind, checks: [], error: saved.error })
      continue
    }
    const args = promptArgs(label)
    let analysis = normaliseAnalysis(saved.raw, {
      spokenCode: label.spoken_code,
      criterionIds: args.criteria.map((c) => c.id),
      durationSec: saved.duration_sec,
      lookForCount: args.target.lookFor.length,
    })
    // Like the API: a strong match needs a second look without sound. YouTube clips can't be muted, so they skip it.
    if (!label.youtube && needsSilentCheck(analysis, label.target, opt.prompt)) {
      if (!saved.silent && !opt.rescore) {
        saved.silent = await callSilentCheck(label, args)
        writeFileSync(file, JSON.stringify(saved, null, 2))
      }
      if (!saved.silent || saved.silent.error) {
        results.push({ id: label.id, run, kind: label.kind, checks: [], error: saved.silent?.error || 'no saved silent check' })
        continue
      }
      analysis = applySilentCheck(analysis, saved.silent.raw, args.target)
    }
    results.push({ id: label.id, run, kind: label.kind, checks: scoreClip(label, analysis), analysis })
  }
}

report(results)

// ---------------------------------------------------------------------------

function promptArgs(label) {
  return clipPromptArgs({
    checklist,
    criteria,
    criterion: byId.get(label.target),
    spokenCode: label.spoken_code,
    language: label.language || 'en',
  })
}

async function callGemini(label) {
  const clip = prepareClip(label)
  if (clip.error) return { error: clip.error }
  await connect()
  const prompt = clipAnalysisPrompt(promptArgs(label), opt.prompt)
  // Same request builder as apps/api/src/services/gemini.ts
  const request = clipAnalysisRequest({
    model: MODEL,
    ...(clip.youtube
      ? { fileUri: clip.youtube, startSec: clip.startSec, endSec: clip.endSec }
      : { mimeType: clip.mimeType, base64: readFileSync(clip.path).toString('base64') }),
    prompt,
    promptVersion: opt.prompt,
    temperature: Number(opt.temperature),
  })
  const { raw, usage, error } = await ask(label.id, request)
  if (error) return { error }
  return { raw, prompt_version: opt.prompt, model: MODEL, duration_sec: clip.durationSec, usage, at: new Date().toISOString() }
}

async function callSilentCheck(label, args) {
  const clip = prepareClip(label)
  if (clip.error) return { error: clip.error }
  await connect()
  const silent = Buffer.from(await withoutSound(readFileSync(clip.path))).toString('base64')
  return ask(`${label.id} without sound`, silentCheckRequest({ model: MODEL, mimeType: clip.mimeType, base64: silent, prompt: silentCheckPrompt(args) }))
}

async function connect() {
  if (client) return
  if (!process.env.GEMINI_API_KEY) die('Set GEMINI_API_KEY (your own AI Studio key) in .env.local or the environment.')
  const { GoogleGenAI } = await import('@google/genai')
  client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
}

async function ask(name, request) {
  process.stdout.write(`  ${name} ... `)
  for (let attempt = 1; ; attempt++) {
    const t0 = Date.now()
    try {
      const res = await client.models.generateContent(request)
      const raw = JSON.parse(res.text)
      console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s`)
      return { raw, usage: res.usageMetadata }
    } catch (err) {
      const msg = String(err?.message || err)
      const retryable = /429|RESOURCE_EXHAUSTED|503|UNAVAILABLE|500|INTERNAL|overloaded/i.test(msg)
      if (retryable && attempt < 5) {
        const wait = 15000 * attempt
        process.stdout.write(`busy, retry in ${wait / 1000}s ... `)
        await sleep(wait)
        continue
      }
      console.log('failed')
      return { error: msg.slice(0, 500) }
    }
  }
}

/** Finds the clip, shrinks it to app size with ffmpeg if it is over 14 MB. */
function prepareClip(label, dryRun = false) {
  if (label.youtube) {
    // Public YouTube video, read by Gemini itself. Eval only: the app always sends its own recording.
    const startSec = label.start != null ? toSec(label.start) : undefined
    const endSec = label.end != null ? toSec(label.end) : undefined
    const durationSec = label.duration_sec ?? (endSec != null ? endSec - (startSec ?? 0) : undefined)
    const span = label.start || label.end ? ` ${label.start ?? '0:00'}-${label.end ?? 'end'}` : ''
    return { youtube: label.youtube, startSec, endSec, durationSec, note: `YouTube${span}` }
  }
  const src = resolve(ROOT, opt.clips, label.file)
  if (!existsSync(src)) return { error: `missing file ${label.file}`, note: 'MISSING FILE' }
  const durationSec = label.duration_sec ?? probeDuration(src)
  let path = src
  if (statSync(src).size > MAX_INLINE_BYTES) {
    const small = join(dirname(src), '.app-size', `${basename(src, extname(src))}.mp4`)
    if (dryRun) return { note: `${mb(src)} MB, will be shrunk to app size (needs ffmpeg)` }
    if (!existsSync(small)) {
      mkdirSync(dirname(small), { recursive: true })
      try {
        // Roughly what the app records: 640x480, ~500 kbps video, 32 kbps audio.
        execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-vf', 'scale=-2:480', '-r', '24',
          '-c:v', 'libx264', '-b:v', '500k', '-c:a', 'aac', '-b:a', '32k', small])
      } catch {
        return { error: `${label.file} is over 14 MB and ffmpeg is not installed. Shrink it first (eval/README.md).` }
      }
    }
    path = small
  }
  const mimeType = MIME[extname(path).toLowerCase()]
  if (!mimeType) return { error: `unknown video type ${extname(path)}`, note: 'UNKNOWN TYPE' }
  if (statSync(path).size > MAX_INLINE_BYTES) return { error: `${label.file} is still over 14 MB after shrinking` }
  return { path, mimeType, durationSec, note: `${mb(path)} MB${durationSec ? `, ${Math.round(durationSec)} s` : ''}` }
}

function toSec(t) {
  if (typeof t === 'number') return t
  return String(t).split(':').reduce((acc, p) => acc * 60 + Number(p), 0)
}

function probeDuration(file) {
  try {
    const out = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file])
    const s = Number(String(out).trim())
    return Number.isFinite(s) ? s : undefined
  } catch {
    return undefined
  }
}

function validate(l, i) {
  const where = `clip ${l.id || `#${i + 1}`}`
  const out = []
  if (!l.id) out.push(`${where}: needs an id`)
  if (!l.file && !l.youtube) out.push(`${where}: needs a file name or a youtube URL`)
  if (l.youtube && !/^https:\/\/(www\.)?youtube\.com\/watch\?v=[\w-]{11}$/.test(l.youtube))
    out.push(`${where}: youtube must look like https://www.youtube.com/watch?v=XXXXXXXXXXX`)
  if (!byId.has(l.target)) out.push(`${where}: target ${l.target} is not a criterion id`)
  if (!/^\d{4}$/.test(String(l.spoken_code ?? ''))) out.push(`${where}: spoken_code must be 4 digits (the code you said)`)
  if (!KINDS.includes(l.kind)) out.push(`${where}: kind must be one of ${KINDS.join(', ')}`)
  if (l.language && !['si', 'ta', 'en'].includes(l.language)) out.push(`${where}: language must be si, ta or en`)
  const e = l.expect || {}
  if (!Object.keys(e).length) out.push(`${where}: expect is empty`)
  for (const id of [...(e.strong || []), ...(e.partial || []), ...(e.not_covered || []), ...(e.recognised || []), ...(e.not_recognised || []), ...Object.keys(e.when || {})])
    if (!byId.has(id)) out.push(`${where}: ${id} is not a criterion id`)
  for (const [id, span] of Object.entries(e.when || {}))
    if (!Array.isArray(span) || span.length !== 2) out.push(`${where}: when.${id} must be ["mm:ss", "mm:ss"]`)
  return out
}

function report(results) {
  const s = summarise(results)
  const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '-')
  const lines = [
    `# ${opt.prompt} on ${MODEL}`,
    '',
    `${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC, ${s.clips} runs (${repeat} per clip)`,
    '',
    `**Test-set matches: ${s.passed}/${s.total} (${pct(s.passed, s.total)})**. False passes: ${s.falsePasses}. Clips fully right: ${s.clipsAllCorrect}/${s.clips}. Errors: ${s.errors}.`,
    '',
    '| Check | Right | Of | % |',
    '|---|---|---|---|',
    ...Object.entries(s.byType).map(([k, v]) => `| ${k} | ${v.pass} | ${v.total} | ${pct(v.pass, v.total)} |`),
    '',
    '## Misses',
    '',
  ]
  for (const r of results) {
    if (r.error) lines.push(`- **${r.id}** run ${r.run}: ERROR ${r.error}`)
    for (const c of r.checks.filter((x) => !x.pass))
      lines.push(`- **${r.id}** (${r.kind}${repeat > 1 ? `, run ${r.run}` : ''}): ${c.critical ? '**FALSE PASS** ' : ''}${c.check}: ${c.detail}`)
  }
  if (opt.verbose)
    for (const r of results.filter((x) => x.analysis))
      lines.push('', `### ${r.id} run ${r.run}`, '```json', JSON.stringify(r.analysis, null, 2), '```')
  lines.push(
    '',
    'Row for the prompt notes table:',
    '',
    `| ${opt.prompt.replace('clip-analysis-', '')} | ${new Date().toISOString().slice(0, 10)} | ${s.passed}/${s.total}, ${s.falsePasses} false passes | ${MODEL}, ${s.clips} runs |`,
  )
  const text = lines.join('\n')
  const file = join(outDir, 'report.md')
  writeFileSync(file, text + '\n')
  console.log(`\n${text}\n\nSaved: ${file.replace(ROOT + '/', '')}`)
}

function loadEnv(files) {
  for (const f of files) {
    const p = join(ROOT, f)
    if (!existsSync(p)) continue
    for (const line of readFileSync(p, 'utf8').split(/\r?\n/)) {
      const m = /^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line)
      if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
    }
  }
}

function mb(p) {
  return (statSync(p).size / 1024 / 1024).toFixed(1)
}
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms))
}
function die(msg) {
  console.error(msg)
  process.exit(1)
}
