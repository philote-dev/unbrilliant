import { getAdminDb } from "../src/firebaseAdmin"
import { firestoreHintCache } from "../src/poly/firestoreHintCache"
import { precomputeBoundaryHints } from "../src/poly/precompute"
import { BOUNDARY_SHAPES } from "../src/poly/boundaryShapes"
import { createCompleter } from "../src/modelProvider"
import { resolveProviderSettings, resolveTextModel } from "../src/modelConfig"

const key = process.env.AI_API_KEY
if (!key) throw new Error("AI_API_KEY is required to precompute hints")
const settings = resolveProviderSettings(key, { feature: "hint-precompute" })

precomputeBoundaryHints({
  completer: createCompleter(settings),
  model: resolveTextModel("hint"),
  cache: firestoreHintCache(getAdminDb()),
  shapes: BOUNDARY_SHAPES,
})
  .then((r) => {
    console.log("precompute complete:", r)
    process.exit(0)
  })
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
