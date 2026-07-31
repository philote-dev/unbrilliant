import { describe, expect, it } from "vitest"

import {
  clampSidebarWidth,
  DEFAULT_SIDEBAR_WIDTH,
  sidebarWidthStyle,
} from "./gallerySidebar"

describe("dev gallery sidebar width", () => {
  it("keeps the sidebar within comfortable desktop bounds", () => {
    expect(clampSidebarWidth(120)).toBe(160)
    expect(clampSidebarWidth(180)).toBe(180)
    expect(clampSidebarWidth(320)).toBe(320)
    expect(clampSidebarWidth(520)).toBe(420)
  })

  it("falls back to the default width when stored data is not usable", () => {
    expect(clampSidebarWidth(Number.NaN)).toBe(DEFAULT_SIDEBAR_WIDTH)
  })

  it("locks the flex column to the requested width so it can shrink as well as grow", () => {
    expect(sidebarWidthStyle(320)).toEqual({
      flexBasis: 320,
      maxWidth: 320,
      minWidth: 320,
      width: 320,
    })
  })
})
