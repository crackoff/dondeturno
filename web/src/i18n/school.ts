// School sign-in, registration and first steps are Spanish only, so the translator is static.
// Import it only from src/school/** and src/admin/welcome/** so the texts stay in those chunks.
import { createT } from './core'
import { schoolEs } from './school.es'

export const schoolT = createT(schoolEs)
