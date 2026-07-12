import { getApp, initializeApp, type App } from "firebase-admin/app"
import { getFirestore, type Firestore } from "firebase-admin/firestore"

let db: Firestore | undefined

export function getAdminApp(): App {
  try {
    return getApp()
  } catch {
    return initializeApp()
  }
}

export function getAdminDb(): Firestore {
  if (!db) {
    db = getFirestore(getAdminApp())
  }
  return db
}
