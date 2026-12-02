/**
 * Load <repo>/.env into the main process (ANTHROPIC_API_KEY, FRED_API_KEY, …).
 * Keys stay in main / Python; the renderer never sees them (CLAUDE rule 2).
 * Import this first. Variables already set in the environment win.
 */
import { resolve } from 'node:path'
import { config } from 'dotenv'
import { app } from 'electron'

// Dev/preview layout: <repo>/apps/desktop is the app path.
config({ path: resolve(app.getAppPath(), '..', '..', '.env'), quiet: true })
