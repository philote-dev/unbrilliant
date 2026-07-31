export type InfraId =
  | "array-skins"
  | "flame"
  | "path"
  | "decay"
  | "mastery-tree"
  | "progress-metrics"
  | "review-flow"
  | "retrieval"
  | "poly"
  | "nav-layouts"

export type MetricGroupId = "a" | "b" | "c" | "d"

export type GalleryNavTarget =
  | { kind: "infra"; id: InfraId }
  | { kind: "metrics"; id: MetricGroupId }
  | { kind: "page"; id: "progress" }
  | { kind: "transit" }
  | { kind: "splash" }

export interface GalleryNavItem {
  label: string
  title: string
  target: GalleryNavTarget
}

export interface GalleryNavGroup {
  title: string
  items: GalleryNavItem[]
}

export const GALLERY_NAV_GROUPS: GalleryNavGroup[] = [
  {
    title: "Progress",
    items: [
      { label: "Dashboard", title: "Progress page", target: { kind: "page", id: "progress" } },
      { label: "Headline stats", title: "Headline stats", target: { kind: "metrics", id: "a" } },
      { label: "Over time", title: "Over time", target: { kind: "metrics", id: "b" } },
      { label: "Motivation", title: "Motivation", target: { kind: "metrics", id: "c" } },
      { label: "Course rollups", title: "Course rollups", target: { kind: "metrics", id: "d" } },
    ],
  },
  {
    title: "Features",
    items: [
      {
        label: "Array skins",
        title: "Array real-world skins (pick one)",
        target: { kind: "infra", id: "array-skins" },
      },
      { label: "Path", title: "Course path layouts", target: { kind: "infra", id: "path" } },
      {
        label: "Poly AI",
        title: "Poly · AI hints + self-explanation checkpoint",
        target: { kind: "infra", id: "poly" },
      },
      {
        label: "Retrieval",
        title: "Spaced-repetition retrieval (Type 1) · live demo",
        target: { kind: "infra", id: "retrieval" },
      },
      {
        label: "Review flow",
        title: "Review flow (spiky POV) · whole user story",
        target: { kind: "infra", id: "review-flow" },
      },
    ],
  },
  {
    title: "User Experience",
    items: [
      {
        label: "Nav layouts",
        title: "Navigation layouts · sidebar vs top bar (prototype)",
        target: { kind: "infra", id: "nav-layouts" },
      },
      { label: "Splash", title: "Splash (load-in)", target: { kind: "splash" } },
      {
        label: "Mastery tree",
        title: "Mastery tree (spiky POV) · design",
        target: { kind: "infra", id: "mastery-tree" },
      },
      {
        label: "Mastery metrics",
        title: "Progress metrics + home cue · design",
        target: { kind: "infra", id: "progress-metrics" },
      },
      {
        label: "Decay",
        title: "Deprogression (spiky POV) · design",
        target: { kind: "infra", id: "decay" },
      },
      { label: "Flame", title: "Flame streak", target: { kind: "infra", id: "flame" } },
      { label: "Metro", title: "Transit · metro skin", target: { kind: "transit" } },
    ],
  },
]
