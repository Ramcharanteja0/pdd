# Agent Skills (OpenCode)

This project uses skills installed under `.opencode/skills/` (26 Addy Osmani agent skills).

## Core Rules

- If a task matches a skill, invoke it with the `skill` tool before acting.
- Skills live in `.opencode/skills/<skill-name>/SKILL.md`.
- Follow the skill workflow strictly; do not partially apply it.
- Never skip required steps such as spec, plan, or test when a skill demands them.
- Keep changes small and verifiable; prove correctness with tests/build/runtime evidence before claiming done.

## Stack Context

- Web: React 19 + Vite (`src/`), Supabase, Socket.IO, Leaflet, Recharts.
- Backend: FastAPI (`backend/app/`), migrations in `backend/migrations/`.
- Mobile: Expo/React Native (`mobile/src/`), shares Supabase with web.
- Verification: `npm run lint`, `npm run build`; Mocha suites under `tests/` (no `npm test` script — run `npx mocha tests/functional/<suite>.mjs`).

## Code Conventions

- React 19 JSX with hooks; pages and components are default-export function components.
- Reuse `src/lib/` helpers and `src/context/AuthContext.jsx` instead of duplicating Supabase/auth logic.
- Pages receive `sidebarOpen`/`setSidebarOpen` props and render `Topbar`; icons come from `lucide-react`.
- Keep mobile (`mobile/src/`) and web (`src/`) service changes in sync when they share Supabase tables.

## Boundaries

- Never commit `.env`, `backend/.env`, credentials, or keys; `.env.example` is the only tracked env file.
- Ask before changing database schema or migrations.
- Do not commit unless explicitly asked; leave the working tree intact otherwise.

## Intent → Skill Mapping

- Feature / new functionality → `spec-driven-development`, then `incremental-implementation` and `test-driven-development`
- Planning / breakdown → `planning-and-task-breakdown`
- Bug / failure / unexpected behavior → `debugging-and-error-recovery`
- Code review → `code-review-and-quality`
- Refactoring / simplification → `code-simplification`
- API or interface design → `api-and-interface-design`
- UI work → `frontend-ui-engineering`
- Security / auth / user input → `security-and-hardening`
- Debugging in browser → `browser-testing-with-devtools`
- Accessibility → `accessibility-engineering`
- Performance → `performance-optimization`
- Git / commits → `git-workflow-and-versioning`
- Deploy / CI → `ci-cd-and-automation`, `shipping-and-launch`
- Decisions / migration / docs → `documentation-and-adrs`, `deprecation-and-migration`
- High-stakes or uncertain design → `doubt-driven-development`
- Deciding which skill applies → `using-agent-skills`

## Execution Model

For every request:

1. Determine if any skill applies (even a small chance).
2. Load it with `skill({ name: "<skill-name>" })`.
3. Follow the skill workflow exactly.
4. Only proceed to implementation once required steps are complete.
