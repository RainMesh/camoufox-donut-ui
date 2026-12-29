export const FAMILY_MAX_SLOTS = 6
export const FLEET_COLOR_COUNT = 8

export interface FamilyFleetInfo {
  prefix: string
  groupNum: number
  groupKey: string
  slot: number
  isOwner: boolean
  displayName: string
  colorIndex: number
}

const FAMILY_NAME_PATTERN =
  /^([A-Za-z])(\d+)-(\d+)\s*(?:[★☆·•|\-–—:]\s*|\s+)?(.+)$/

/**
 * Detect structured family-fleet profile names such as:
 * - "G1-0 ★ alice" (owner / head of fleet G1)
 * - "G1-1 · bob"   (member #1 of fleet G1)
 * - "G12-2 charlie" (member #2 of fleet G12)
 */
export function parseFamilyFleetName(name: string): FamilyFleetInfo | null {
  const trimmed = name.trim()
  const match = FAMILY_NAME_PATTERN.exec(trimmed)
  if (!match) return null

  const prefix = match[1].toUpperCase()
  const groupNum = Number.parseInt(match[2], 10)
  const slot = Number.parseInt(match[3], 10)
  const displayName = match[4].trim()
  if (!Number.isFinite(groupNum) || !Number.isFinite(slot) || groupNum <= 0 || !displayName) {
    return null
  }

  return {
    prefix,
    groupNum,
    groupKey: `${prefix}${groupNum}`,
    slot,
    isOwner: slot === 0 || trimmed.includes('★'),
    displayName,
    colorIndex: (groupNum - 1) % FLEET_COLOR_COUNT,
  }
}

export function familyScopeKey(groupId: string | null | undefined, fleetGroupKey: string): string {
  return `${groupId ?? ''}::${fleetGroupKey}`
}

/**
 * Count total profiles per (folder group, fleet groupKey) so each owner row
 * can show live occupancy like "3/6" or "4/6".
 */
export function collectFamilyFleetCounts(
  profiles: ReadonlyArray<{ name: string; group?: string | null }>,
): Map<string, number> {
  const counts = new Map<string, number>()
  for (const profile of profiles) {
    const info = parseFamilyFleetName(profile.name)
    if (!info) continue
    const key = familyScopeKey(profile.group, info.groupKey)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return counts
}
