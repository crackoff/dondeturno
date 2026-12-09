// The admin panel is Spanish only, so its translator is static.
// Import it only from src/admin/** so the texts stay in the admin chunk.
import { createT } from './core'
import { adminEs } from './admin.es'

export const adminT = createT(adminEs)
