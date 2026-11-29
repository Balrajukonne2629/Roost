# Roost Release Process & Procedure

This document defines the repeatable, evidence-based release procedure for Roost. It guides development engineers through scoping, verifying, documenting, packaging, and recording a release.

> [!IMPORTANT]
> **Documentation is Not Distribution.**  
> Creating or updating a document in `docs/releases/` records release metadata and intent, but does **not** publish, distribute, or deploy a release. Deployment and distribution must occur only through authorized CI/CD channels or signed production distribution steps.

---

## 1. Release Workflow Overview

```mermaid
flowchart TD
    A["1. Scope & Version Decision (SemVer)"] --> B["2. Review Commits & Changes"]
    B --> C["3. Run Automated Quality Gates"]
    C --> D["4. Execute Builds & Package Binaries"]
    D --> E["5. Compute Hashes & Record Artifacts"]
    E --> F["6. Perform Validation (Desktop / Device)"]
    F --> G["7. Document Release Notes & Update Index"]
    G --> H["8. Tag & Authorize Release"]
```

---

## 2. Step-by-Step Procedure

### Step 1: Establish Version and Scope
1. Follow **Semantic Versioning** (`MAJOR.MINOR.PATCH`):
   - `MAJOR`: Breaking architectural or data changes requiring user migration or incompatible API revisions.
   - `MINOR`: New backward-compatible functionality (e.g. new hubs, widgets, analytics query types).
   - `PATCH`: Backward-compatible bug fixes and internal performance hardenings.
2. Ensure versions align across manifests:
   - Web / Root: `package.json` (`"version"`)
   - Desktop: `src-tauri/tauri.conf.json` (`"version"`) and `src-tauri/Cargo.toml` (`version = "..."`)
   - Android: `android/app/build.gradle` (`versionName` and incremented integer `versionCode`)
   - Fallback constant: `src/lib/version.ts` (`FALLBACK_APP_VERSION`)

### Step 2: Review Commits and Changes
1. Inspect the commit history since the previous release tag:
   ```bash
   git log <previous-tag>..HEAD --oneline
   ```
2. Classify changes into standard categories:
   - **Highlights**: High-level impact summary for users and developers.
   - **Added**: New features and capabilities.
   - **Changed**: Modifications to existing behavior or interfaces.
   - **Fixed**: Bug fixes and reliability repairs.
   - **Technical**: Internal refactoring, dependency updates, or architectural shifts.

### Step 3: Run Automated Quality Gates
Execute local test suites and type checkers. Record the exact number of passed tests:
```bash
# 1. Type Checking
npx tsc --noEmit

# 2. Automated Test Suite
npm test # or node tests/run-tests.js

# 3. Linting
npm run lint
```
> [!NOTE]
> Do not advance to packaging if tests fail. If any test is disabled or skipped, document the rationale in the release record.

### Step 4: Execute Builds & Package Binaries
Build for target platforms and record compile success separately from runtime execution:
1. **Web / Capacitor Bundle:**
   ```bash
   npm run build:capacitor
   ```
2. **Desktop Installer (Windows NSIS / MSI):**
   ```bash
   npm run build:desktop
   ```
3. **Android Release Package (APK & AAB):**
   ```bash
   cd android
   ./gradlew bundleRelease assembleRelease
   cd ..
   ```

### Step 5: Compute Hashes & Record Artifact Metadata
1. Locate compiled binaries in the build output directories:
   - Desktop: `src-tauri/target/release/bundle/nsis/` and `.../msi/`
   - Android: `android/app/build/outputs/apk/release/` and `.../bundle/release/`
2. Calculate cryptographic SHA-256 checksums and file sizes:
   ```powershell
   Get-FileHash -Algorithm SHA256 <path-to-artifact>
   (Get-Item <path-to-artifact>).Length
   ```
3. Record exact filenames, byte counts, and checksums in the release record. Never commit binary build outputs to Git.

### Step 6: Perform Runtime Validation
Distinguish automated build success from genuine runtime verification:
1. **Desktop Verification:**
   - Execute the generated NSIS installer.
   - Confirm in-place upgrade behavior over the prior version.
   - Launch the application, verify core routes, and inspect local storage persistence.
2. **Android Device Verification:**
   - Install APK via ADB onto a physical Android device or emulator:
     ```bash
     adb install android/app/build/outputs/apk/release/app-release.apk
     ```
   - Verify splash screen, theme adaptation, back button handling, and widget placement.
   - If no physical device or emulator is available, **explicitly state** in the release record: *"Android runtime device check: NOT VERIFIED (No physical device available)"*. Do not claim verification that was not performed.

### Step 7: Document Release Notes & Update Index
1. Create a dedicated release document at `docs/releases/v<VERSION>.md` using the standard 15-section template:
   1. Release overview
   2. Release identity and status
   3. Highlights
   4. Added features
   5. Changed behavior
   6. Bug fixes
   7. Technical and architectural changes
   8. Database, data, and synchronization changes
   9. Platform-specific changes
   10. Security and compatibility notes
   11. Verification and testing
   12. Artifacts and integrity information
   13. Known issues and limitations
   14. Upgrade and rollback notes
   15. Evidence and references
2. Update `docs/releases/README.md` to add the new release to the top of the chronological index.
3. Update `EMBEDDED_CHANGELOG` in `src/lib/version.ts` if offline in-app display is desired.

### Step 8: Tagging & Release Authorization
1. Verify no uncommitted changes or sensitive secrets exist in git working tree.
2. Tag the release commit using an annotated tag:
   ```bash
   git tag -a v<VERSION> -m "Release v<VERSION>"
   ```
3. Push the tag through the project's authorized repository workflow:
   ```bash
   git push origin v<VERSION>
   ```

---

## 3. Strict Safety and Security Rules

- **Zero Secret Exposure:** Never record signing passwords, keystore aliases/keys, Supabase service-role secrets, or private environment variables in documentation or logs.
- **Honest Verification Reporting:** Always categorize release state accurately:
  - **Released:** Confirmed deployed or distributed to public users/stores.
  - **Built:** Artifacts compiled and verified locally, but not publicly distributed.
  - **Tagged:** Git release tag exists.
  - **Planned:** Documented roadmap or uncompleted target.
- **Preserve Historical Records:** Old release documents must never be deleted or rewritten to match newer behavior; they document the state at the time of release.
