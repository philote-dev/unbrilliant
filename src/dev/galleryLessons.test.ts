import { describe, expect, it } from "vitest"

import { GALLERY_LESSONS } from "./galleryLessons"

describe("dev gallery lesson list", () => {
  it("keeps only the current intro lesson and labels it simply", () => {
    const introLessons = GALLERY_LESSONS.filter((lesson) => lesson.id.startsWith("intro"))

    expect(introLessons).toEqual([
      {
        id: "intro-pages",
        label: "Intro",
        title: "Introduction",
      },
    ])
    expect(GALLERY_LESSONS.map((lesson) => lesson.label)).not.toContain("Intro · live")
    expect(GALLERY_LESSONS.map((lesson) => lesson.label)).not.toContain("Intro · reveal (alt)")
  })
})
