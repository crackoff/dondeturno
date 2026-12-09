// The platform owner UI is English only, so its translator is static.
// Import it only from src/platform/** so the texts stay in the platform chunk.
import { createT } from './core'
import { platformEn } from './platform.en'

export const platformT = createT(platformEn)
