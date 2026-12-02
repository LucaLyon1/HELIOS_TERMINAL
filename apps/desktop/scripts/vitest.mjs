// Windows: VS Code terminals start in "c:\" while Vite resolves "C:/". With mixed
// drive casing, vitest loads twice (c:/… and C:/…) and test files see an
// uninitialized copy. Re-launch with the cwd and the vitest entry both normalized.
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'

const upper = p => p.replace(/^[a-z]:/, d => d.toUpperCase())
const cwd = upper(process.cwd())
const bin = upper(createRequire(`${cwd}/`).resolve('vitest/package.json')).replace(/package\.json$/, 'vitest.mjs')
const r = spawnSync(process.execPath, [bin, 'run', ...process.argv.slice(2)], { cwd, stdio: 'inherit' })
process.exit(r.status ?? 1)
