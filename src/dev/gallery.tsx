import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

import "@/gallery.css"
import { ThemeProvider } from "@/lib/theme"
import { Gallery, GalleryFrame } from "./GalleryApp"

/**
 * Dev Gallery entry (served by `npm run gallery`, never a production build input).
 * Renders the full gallery shell, or a single width-controlled frame when the
 * gallery embeds a screen/lesson in an iframe (`gallery.html?frame=...`).
 */
const frame = new URLSearchParams(window.location.search).get("frame")

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      {frame ? <GalleryFrame frameKey={frame} /> : <Gallery />}
    </ThemeProvider>
  </StrictMode>,
)
