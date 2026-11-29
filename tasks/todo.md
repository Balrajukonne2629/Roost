# Task List: Roost Release Documentation

## Tasks

- [x] Task 1: Protect Existing Repository State & Audit Git/Docs
  - **Acceptance criteria:** Working tree modifications recorded and preserved; branches, tags, and commits identified.
  - **Verification:** `git status --short` confirms pre-existing files unchanged.

- [x] Task 2: Reconstruct Complete Release Inventory
  - **Acceptance criteria:** Recover all versions (v1.0.0, v2.1.0, v4.0.0, v4.2.0, v5.0.0) with verifiable evidence, tags, commits, dates, and artifact checksums.
  - **Verification:** Inventory documented with sources and status tags (Built, Tagged, Historical record incomplete).

- [x] Task 3: Author Latest Release Record (`docs/releases/v5.0.0.md`)
  - **Acceptance criteria:** Comprehensive, evidence-grounded document covering manual session lifecycle, break accounting, offline sync, Android widgets, desktop/Android artifacts with exact hashes, 259 passed tests, and honest disclosure of unverified device runtime checks.
  - **Verification:** File exists, links validate, no secrets exposed.

- [x] Task 4: Author Historical Release Records (`v4.2.0.md`, `v4.0.0.md`, `v2.1.0.md`, `v1.0.0.md`)
  - **Acceptance criteria:** Each historical release has a dedicated file following standard template, distinguishing verified facts from missing evidence.
  - **Verification:** All 4 historical files created with exact commit and tag citations.

- [x] Task 5: Author Repeatable Release Process (`docs/releases/RELEASE_PROCESS.md`)
  - **Acceptance criteria:** Practical, lightweight guide covering versioning, testing, artifact checksumming, migration review, and documentation updates without publishing conflation.
  - **Verification:** Documented steps match actual repo tooling (`npm test`, Tauri, Capacitor).

- [x] Task 6: Author Release Index (`docs/releases/README.md`)
  - **Acceptance criteria:** Chronological overview (newest first), links to all individual version documents and RELEASE_PROCESS.md, status distinctions.
  - **Verification:** Relative links are verified and work.

- [x] Task 7: Quality Gate & Doubt-Driven Adversarial Audit
  - **Acceptance criteria:** Cross-check claims across documents; check for over-engineering via ponytail-audit; confirm no sensitive data exposed; verify working tree.
  - **Verification:** Audit checklist passes, git status shows only `docs/releases/` and `tasks/` additions.
