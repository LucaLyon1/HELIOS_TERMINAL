# Decisions

One line each: date · decision · reason.

- 2026-12-01 · Phase 0/1 run without OpenSpec; OpenSpec starts at Phase 2 · user instruction.
- 2026-12-01 · Use npm (not the template's pnpm) for `apps/desktop`; removed `packageManager`, kept the `pnpm.onlyBuiltDependenciesFile` field · pnpm isn't installed and the roadmap DoD uses `npm run dev`; `prebuild.ts` still reads that field.
- 2026-12-01 · Keep the template's renderer layout (`src/renderer/*`, not `src/renderer/src/*` as in STRUCTURE) · avoid fighting the electron-app template; paths are otherwise as documented.
- 2026-12-01 · `electron.vite.config.ts` uppercases the cwd drive letter on Windows · VS Code terminals start in `c:\`, which breaks `vite-tsconfig-paths` resolution (template build fails out of the box).
- 2026-12-01 · `apps/api` pinned to Python 3.12 (`.python-version`) · system default is 3.15, too new for the DuckDB/quant wheel ecosystem.
- 2026-12-01 · `mcp>=1.12,<2` pinned explicitly · `fastapi-mcp` 0.4.0 calls the mcp 1.x `Server` API; mcp 2.x breaks it at import.
- 2026-12-01 · `/health` writes/reads DuckDB `data/terminal.db` (table `_healthcheck`); data dir overridable via `TERMINAL_DATA_DIR` · per user step 2; override keeps tests off the real DB.
- 2026-12-01 · Backend status is owned by the main process (spawn, `/health` polling, 5 s monitor) and pushed to the renderer via preload IPC; the renderer does not call Python in Phase 0 · keeps one source of truth; direct renderer→Python fetches (and CORS) arrive with Phase 1 artifacts.
- 2026-12-01 · Pulse bar shows labels with `—` values and a `MOCK` tag in Phase 0 · DESIGN allows placeholders labelled MOCK; never invent numbers.
- 2026-12-01 · Python sidecar is located at `<app path>/../api` · valid for `npm run dev` / `npm start`; packaged builds (Phase 4) need a bundling decision.
- 2026-12-01 · System 2 LLM behind a small provider interface; Claude (Anthropic API) implemented first, Ollama/OpenAI addable later · user choice.
- 2026-12-01 · Laya (`@receptron/laya`) local router built in Phase 1, with `llm-fallback` when the bundle is missing or disabled · user choice.
- 2026-12-01 · Git repo initialised; the user makes commits themselves · user choice.
- 2026-12-01 · DBnomics API is down globally (confirmed from an outside network); kept as primary per docs. Provider has a probe-first circuit breaker (5 s probe, 5 min open) because the client's built-in retries take ~50 s against a dead host · keeps the app responsive during outages.
- 2026-12-01 · FRED without a key: DBnomics `FRED/<id>` mirror, then FRED's public no-key `fredgraph.csv` · docs allow alternative no-key fallbacks; fredgraph is the official FRED endpoint.
- 2026-12-01 · ECB deposit rate lists FRED `ECBDFR` as its second source (docs' "backup") · lets the policy-rate column work while DBnomics is down.
- 2026-12-01 · Added US Treasury tenors `DGS3MO/1/5/20/30` to the registry · `YieldCurveCard` compares US vs Euro AAA curves but MACRO_SERIES listed only US 2Y/10Y.
- 2026-12-01 · Registry series carry a `direction` (up_good / up_bad / neutral); sentiment = trend × direction, computed in Python · DESIGN §7.1: colour follows sentiment, glyph follows trend, never derived from each other in the renderer.
- 2026-12-01 · DuckDB access: schema created once per process, writes serialised by a process lock, reads concurrent · parallel pulse fetches on a cold start hit DuckDB write-write catalog conflicts.
- 2026-12-01 · Root `.env` loaded by the API via python-dotenv (real env vars win) · keys like FRED_API_KEY must live in the gitignored `.env`, not `.env.example`.
- 2026-12-01 · MCP excludes `get_artifact` and `macro_pulse` · both return raw arrays; the Prepared Data Handle rule keeps arrays away from the LLM.
