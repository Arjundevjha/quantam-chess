---
trigger: always_on
description: Mandatory Anti-AI-Slop Visual and Architecture Standards
---

# Anti-AI-Slop Design & Engineering Guardrails

## 1. Visual Aesthetics & Design Discipline
- **No Neon Cyberpunk Cliches**: Prohibit violet/purple glowing gradients (`#8b5cf6`, `#a855f7`), ambient radial glow blobs, and glowing neon text unless explicitly requested.
- **No Restless Ambient Animations**: Do NOT add continuous infinite `@keyframes` animations (e.g. infinite pulsing cards, bouncing crowns, rotating gears, radar pings). Animations must be purposeful micro-interactions triggered strictly by user hover, focus, or active transitions. Respect `prefers-reduced-motion`.
- **Zero Emoji Icon Hacks**: Never use Unicode emoji characters (`⚛`, `🎮`, `⚡`, `👑`, `♔`) as UI icons, game pieces, or control markers. Always use crisp SVG vector assets with explicit viewBox dimensions.
- **Authentic Domain Metaphors**: Ground specialized concepts in realistic domain language (e.g. Dirac wavefunction notation `|0⟩` / `|1⟩` and interferometer measurement gauges rather than cartoon coin flips or slot-machine mechanics).

## 2. Interaction & Headless Automation Resilience
- **Avoid Blocking Dialogs**: Never use `window.confirm()`, `window.alert()`, or `window.prompt()` for destructive or confirmed user actions. These block automated E2E tests and headless browsers. Use inline two-click state confirmation (e.g., button transforms into `Confirm Resign?` with a 3.5s auto-reset) or custom non-blocking dialogs.

## 3. Directory & Architecture Conventions
- **Canonical Naming Only**: Never create ad-hoc, colloquial, or verbose directory names (e.g., `*-nicer-frontend`, `*-v2`, `standalone`). Always use standard industry conventions: `frontend/` (or `client/`, `web/`) and `backend/` (or `server/`, `api/`).
