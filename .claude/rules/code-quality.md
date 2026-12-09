---
paths:
  - "**/*.ts"
  - "**/*.tsx"
  - "**/*.mts"
  - "**/*.js"
  - "**/*.jsx"
  - "**/*.mjs"
---

# Code Quality

- Follow existing codebase patterns. Don't introduce new ones without discussion.
- Prefer simple, boring code over clever code.
- Don't over-engineer. Solve the problem at hand.
- The proxy fetches arbitrary remote URLs, so SSRF and data exposure are live concerns in
  `apps/cache`, not a checkbox — see `BUGS.md`.
