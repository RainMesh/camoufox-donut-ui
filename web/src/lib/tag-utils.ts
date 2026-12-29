export const EXHAUSTED_TAG_PREFIX = '~'
export const MAX_PROFILE_TAGS = 20
export const MAX_TAG_LENGTH = 32
export const TAG_TONE_COUNT = 10

export interface ParsedTag {
  raw: string
  base: string
  exhausted: boolean
}

export interface TagCatalogEntry {
  base: string
  total: number
  active: number
  exhausted: number
}

export type TagFilterMode = 'include' | 'exclude'

/**
 * Normalize a single user-entered tag to match Camoufox backend `normalize_tags`:
 * NFC-normalized, collapsed single spaces, casefolded, comma-free, max 32 chars.
 */
export function normalizeTagInput(raw: string): string {
  const cleaned = raw
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/,/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
  if (!cleaned) return ''
  return cleaned.slice(0, MAX_TAG_LENGTH)
}

/**
 * Parse a stored tag string into its display base name and exhausted (`~`) state.
 */
export function parseTag(raw: string): ParsedTag {
  const normalized = normalizeTagInput(raw)
  if (normalized.startsWith(EXHAUSTED_TAG_PREFIX) && normalized.length > 1) {
    return {
      raw: normalized,
      base: normalized.slice(1).trim(),
      exhausted: true,
    }
  }
  return {
    raw: normalized,
    base: normalized,
    exhausted: false,
  }
}

/**
 * Split multi-tag input (commas, Chinese commas, slashes, semicolons, or newlines)
 * into deduplicated normalized tags.
 */
export function parseTagInputList(input: string): string[] {
  const parts = input.split(/[,，、;；/\n\r]+/)
  const seen = new Set<string>()
  const result: string[] = []
  for (const part of parts) {
    const normalized = normalizeTagInput(part)
    if (!normalized) continue
    // Ignore bare "~" without a name
    if (normalized === EXHAUSTED_TAG_PREFIX) continue
    if (!seen.has(normalized)) {
      seen.add(normalized)
      result.push(normalized)
    }
  }
  return result
}

/**
 * Build the active or exhausted stored tag string for a base tag name,
 * respecting the backend's 32-character cap.
 */
export function buildStoredTag(baseName: string, exhausted = false): string {
  const base = parseTag(baseName).base
  if (!base) return ''
  if (!exhausted) return base.slice(0, MAX_TAG_LENGTH)
  return `${EXHAUSTED_TAG_PREFIX}${base.slice(0, MAX_TAG_LENGTH - 1)}`
}

/**
 * Toggle between active (`work`) and exhausted (`~work`).
 */
export function toggleTagExhausted(raw: string): string {
  const parsed = parseTag(raw)
  return buildStoredTag(parsed.base, !parsed.exhausted)
}

/**
 * Deterministic palette index (0..TAG_TONE_COUNT-1) for a tag's base name.
 * Active and exhausted variants share the same base hash.
 */
export function getTagToneIndex(tagOrBase: string): number {
  const base = parseTag(tagOrBase).base
  let hash = 2166136261
  for (let i = 0; i < base.length; i += 1) {
    hash ^= base.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0) % TAG_TONE_COUNT
}

export function getTagToneClass(tagOrBase: string): string {
  const parsed = parseTag(tagOrBase)
  if (parsed.exhausted) return 'tag-sticker tag-exhausted'
  return `tag-sticker tag-tone-${getTagToneIndex(parsed.base)}`
}

export function getBaseTagToneClass(baseTag: string): string {
  return `tag-sticker tag-tone-${getTagToneIndex(baseTag)}`
}

/**
 * Find the stored tag on a profile matching a base tag name (either active or `~` exhausted).
 */
export function findProfileTagByBase(
  profileTags: string[] | undefined,
  baseTag: string,
): ParsedTag | null {
  const target = parseTag(baseTag).base
  if (!target || !profileTags?.length) return null
  for (const raw of profileTags) {
    const parsed = parseTag(raw)
    if (parsed.base === target) return parsed
  }
  return null
}

export function profileHasBaseTag(
  profileTags: string[] | undefined,
  baseTag: string,
): boolean {
  return findProfileTagByBase(profileTags, baseTag) !== null
}

/**
 * Check whether a profile matches the selected base tag filters in either:
 * - 'include' mode: profile has ALL selected base tags (active or exhausted)
 * - 'exclude' mode: profile has NONE of the selected base tags (unclaimed / pending)
 */
export function matchesTagFilters(
  profileTags: string[] | undefined,
  selectedTags: string[],
  mode: TagFilterMode = 'include',
): boolean {
  if (selectedTags.length === 0) return true
  const bases = selectedTags.map((tag) => parseTag(tag).base).filter(Boolean)
  if (bases.length === 0) return true
  if (mode === 'exclude') {
    return bases.every((base) => !profileHasBaseTag(profileTags, base))
  }
  return bases.every((base) => profileHasBaseTag(profileTags, base))
}

/**
 * Aggregate all tags across profiles into a unified catalog keyed by base name,
 * sorted by frequency descending then alphabetically.
 */
export function collectTagCatalog(
  profiles: ReadonlyArray<{ tags?: string[] }>,
): TagCatalogEntry[] {
  const map = new Map<string, TagCatalogEntry>()
  for (const profile of profiles) {
    const seenInProfile = new Set<string>()
    for (const raw of profile.tags ?? []) {
      const parsed = parseTag(raw)
      if (!parsed.base || seenInProfile.has(parsed.base)) continue
      seenInProfile.add(parsed.base)
      const entry = map.get(parsed.base) ?? {
        base: parsed.base,
        total: 0,
        active: 0,
        exhausted: 0,
      }
      entry.total += 1
      if (parsed.exhausted) entry.exhausted += 1
      else entry.active += 1
      map.set(parsed.base, entry)
    }
  }
  return [...map.values()].sort(
    (a, b) => b.total - a.total || a.base.localeCompare(b.base),
  )
}
