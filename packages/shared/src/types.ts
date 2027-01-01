// Types for the checklist JSON and the Gemini analysis (output format v1.1).
// Used by apps/api (TypeScript) and, through JSDoc, by apps/web.

export type Lang = 'en' | 'si' | 'ta'
export type Localized = { en: string; si?: string; ta?: string }

export interface ChecklistCriterion {
  id: string
  text_en: string
  label?: Partial<Record<Lang, string>>
  filmable?: boolean
  prompt?: { show: Localized; why: Localized }
  look_for?: string[]
  suggested_clip_seconds?: number
  evidence?: string
}

export interface ChecklistElement {
  id: string
  title_en: string
  criteria: ChecklistCriterion[]
}

export interface ChecklistUnit {
  id: string
  workbook_module?: number
  title: Localized
  elements: ChecklistElement[]
}

export interface Checklist {
  schema_version: string
  trade: { id: string; name: Localized; nvq_level: number }
  units: ChecklistUnit[]
  [k: string]: unknown
}

/** One criterion, flattened with its unit and element (see flattenCriteria). */
export interface Criterion {
  id: string
  tradeId?: string
  unitId: string
  unitTitle: Localized
  elementId: string
  elementTitle: string
  text: string
  label?: Partial<Record<Lang, string>>
  filmable: boolean
  prompt: { show: Localized; why: Localized } | null
  lookFor: string[]
  seconds: number
  evidence: string
}

export interface Span {
  start: string
  end: string
}

export interface Analysis {
  schema_version: string
  timeline: (Span & { action: string })[]
  quality: {
    lighting: 'ok' | 'poor'
    work_visible: boolean
    audio_clear: boolean
    spoken_code_heard: string | null
    spoken_code_match: boolean
    continuity: 'continuous' | 'cut_suspected'
    usable: boolean
    issues: string[]
  }
  matches: (Span & {
    criterion_id: string
    strength: 'strong' | 'partial'
    confidence: number
    evidence: string
  })[]
  gaps: { criterion_id: string; missing: string }[]
  safety_flags: { start: string; note: string }[]
  /** Attempts in the video to influence the review. Always empty from prompts before v4, which don't ask. */
  manipulation_flags: { start: string; note: string; /** Prompt v5 and later. */ kind?: string }[]
  /** Each look-for point of the requested criterion, one by one. Empty from prompts before v5, which don't ask. */
  point_checks: { point: number; what: string; status: 'seen' | 'said_only' | 'not_shown'; start: string; end: string }[]
  why_explanation: { present: boolean; start?: string; end?: string; summary?: string }
  retake_advice: string
  next_tip: string
  summary: string
}

export type AnalysisMatch = Analysis['matches'][number]
