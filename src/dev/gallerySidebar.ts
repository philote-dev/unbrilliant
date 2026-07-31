export const DEFAULT_SIDEBAR_WIDTH = 240
export const MIN_SIDEBAR_WIDTH = 160
export const MAX_SIDEBAR_WIDTH = 420

export function clampSidebarWidth(width: number): number {
  if (!Number.isFinite(width)) return DEFAULT_SIDEBAR_WIDTH
  return Math.max(MIN_SIDEBAR_WIDTH, Math.min(MAX_SIDEBAR_WIDTH, Math.round(width)))
}

export function sidebarWidthStyle(width: number): {
  flexBasis: number
  maxWidth: number
  minWidth: number
  width: number
} {
  const clamped = clampSidebarWidth(width)
  return {
    flexBasis: clamped,
    maxWidth: clamped,
    minWidth: clamped,
    width: clamped,
  }
}
