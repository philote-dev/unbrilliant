import { describe, expect, it } from "vitest"

import { GALLERY_NAV_GROUPS } from "./galleryNav"

describe("dev gallery navigation groups", () => {
  it("separates feature prototypes, user experience, progress, and actual interactions", () => {
    const groups = GALLERY_NAV_GROUPS.map((group) => ({
      title: group.title,
      labels: group.items.map((item) => item.label),
    }))

    expect(groups.map((group) => group.title)).toEqual(["Progress", "Features", "User Experience"])
    expect(groups).toContainEqual({
      title: "Features",
      labels: ["Array skins", "Path", "Poly AI", "Retrieval", "Review flow"],
    })
    expect(groups).toContainEqual({
      title: "User Experience",
      labels: ["Nav layouts", "Splash", "Mastery tree", "Mastery metrics", "Decay", "Flame", "Metro"],
    })
    expect(groups).toContainEqual({
      title: "Progress",
      labels: ["Dashboard", "Headline stats", "Over time", "Motivation", "Course rollups"],
    })
    expect(groups.map((group) => group.title)).not.toContain("Interactions")
    expect(groups.flatMap((group) => group.labels)).not.toContain("Layouts")
    expect(groups.flatMap((group) => group.labels)).not.toContain("Rewire")
    expect(groups.flatMap((group) => group.labels)).not.toContain("Metro prototypes")
  })
})
