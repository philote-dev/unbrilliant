export type GalleryLessonId =
  | "intro-pages"
  | "sq"
  | "arrays"
  | "linked-lists"
  | "hash-tables"
  | "trees"
  | "heaps"
  | "graphs"

export interface GalleryLesson {
  id: GalleryLessonId
  label: string
  title: string
}

export const GALLERY_LESSONS: GalleryLesson[] = [
  { id: "intro-pages", label: "Intro", title: "Introduction" },
  { id: "sq", label: "Stacks & Queues", title: "Stacks & Queues" },
  { id: "arrays", label: "Arrays", title: "Arrays" },
  { id: "linked-lists", label: "Linked Lists", title: "Linked Lists" },
  { id: "hash-tables", label: "Hash Tables", title: "Hash Tables" },
  { id: "trees", label: "Trees", title: "Trees (BST)" },
  { id: "heaps", label: "Heaps", title: "Heaps" },
  { id: "graphs", label: "Graphs", title: "Graphs" },
]
