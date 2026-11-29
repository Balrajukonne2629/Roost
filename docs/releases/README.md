# Roost Release History & Archive

Welcome to the authoritative release documentation archive for **Roost** (formerly known during prototype phases as *Hive Academic*). This directory contains the evidence-backed historical records of every recoverable release, build artifact metadata, checksums, and the standard release procedure.

---

## 1. Current Release Status

| Metric | Current Value | Evidence / Context |
| :--- | :--- | :--- |
| **Current Application Version** | **v5.0.0** | Set in `package.json`, `tauri.conf.json`, `Cargo.toml`, `build.gradle`, and `src/lib/version.ts`. |
| **Current Release Status** | **Built & Tagged** | Tag `v5.0` created in Git; Windows NSIS/MSI installers and Android APK/AAB generated on October 14, 2026; physical Android device testing pending. |
| **Automated Test Suite** | **259 / 259 Tests Passing** | Verified via `node tests/run-tests.js` (100% green). |
| **Release Process Guide** | [RELEASE_PROCESS.md](./RELEASE_PROCESS.md) | Standard 8-step protocol for scoping, verifying, and recording releases. |

> [!NOTE]
> In accordance with project documentation standards, release records distinguish **Released** (publicly distributed), **Built** (compiled locally into installable packages), **Tagged** (identified via Git tags), and **Historical Record Incomplete** (reconstructed from commits and audit reports).

---

## 2. Chronological Release Index

| Version | Release / Build Date | Status | Key Highlights | Document |
| :--- | :--- | :--- | :--- | :--- |
| **v5.0.0** | 2026-10-14 | **Built & Tagged** | Manual study-session lifecycle (add/edit/delete), net focus-time accounting, Android Glance widget overhaul, offline UUIDv5 deduplication, 259 passing tests. | [v5.0.0.md](./v5.0.0.md) |
| **v4.2.0** | 2026-08-22 | **Built & Tagged** | Android Glance widgets introduced, dashboard modular blocks, calendar event recurrence engine, timer JWT session expiry auto-refresh. *(Tagged as `v4.2` and `v4.2.1` in Git)*. | [v4.2.0.md](./v4.2.0.md) |
| **v4.0.0** | 2026-08-18 | **Tagged & Built** | Native desktop client integration via Tauri v2, `DESIGN.md` design tokens, `SafeDataMigrationService` with cross-tab locks, timer audio checkpoints. | [v4.0.0.md](./v4.0.0.md) |
| **v2.1.0** | 2026-07-26 | **Built** | First automated test suite harness (`tests/run-tests.js`), Capacitor local notifications, analytics engine foundation, Android hardware back-button controller. *(Untagged in Git)*. | [v2.1.0.md](./v2.1.0.md) |
| **v1.0.0** | 2026-07-25 | **Historical Record Incomplete** | Initial production audit baseline (98/100 score). Repository Pattern, offline sync engine, Universal Search (`Ctrl+K`), timer, team presence. *(Initial Git commit `068c128`)*. | [v1.0.0.md](./v1.0.0.md) |

---

## 3. Discovered Releases & Historical Gaps

A comprehensive audit of repository commits, tags, package manifests, and build outputs revealed five distinct historical milestones. The following notes document historical nuances and gaps in the archive:

1. **v1.0.0 (July 25, 2026):** Reconstructed primarily from formal engineering audit reports in `docs/` (`RELEASE_READINESS_REPORT.md`, `PRODUCTION_READINESS_REPORT.md`, `ANDROID_INTEGRATION_REPORT.md`). The initial commit `068c128` omitted an explicit `"version"` field in `package.json`, but all accompanying documentation designates it as the Roost Academic v1.0 release baseline.
2. **v2.1.0 (July 26, 2026):** Identified via commit message `92e8284` ("new version v_2.1.0") and surviving standalone Windows installers (`Roost_2.1.0_x64-setup.exe` and `Roost_2.1.0_x64_en-US.msi`). No Git release tag was created at that time.
3. **v4.0.0 (August 18, 2026):** Formally tagged with Git annotated tag `v4.0`. Standalone installer binaries were compiled into the local build folder during development, but were overwritten by subsequent builds of v4.2.0 and v5.0.0.
4. **v4.2.0 (August 22, 2026):** Git contains tags `v4.2` and `v4.2.1`, both pointing to commit `fbc7304`. Manifests, Tauri configs, and installer artifacts consistently record the version as `4.2.0`. Commit `eb24f3c` finalized the v4.2.0 release documentation and cleanup.
5. **v5.0.0 (October 14, 2026):** The `v5.0` tag was cut at commit `358570c` (August 23, 2026). Development and stabilization culminated in October 2026 (commit `a85ec25` and working-tree hardening), with finalized Windows and Android release packages compiled on October 14, 2026.

---

## 4. Release Artifact Summary

| Version | Windows NSIS Installer | Windows MSI Package | Android Release APK | Android App Bundle (AAB) |
| :--- | :--- | :--- | :--- | :--- |
| **v5.0.0** | `Roost_5.0.0_x64-setup.exe` (2.6 MB) | `Roost_5.0.0_x64_en-US.msi` (3.6 MB) | `app-release.apk` (8.8 MB) | `app-release.aab` (8.5 MB) |
| **v4.2.0** | `Roost_4.2.0_x64-setup.exe` (2.6 MB) | `Roost_4.2.0_x64_en-US.msi` (3.6 MB) | Not retained | Not retained |
| **v4.0.0** | Overwritten by v4.2.0 | Overwritten by v4.2.0 | Not retained | Not retained |
| **v2.1.0** | `Roost_2.1.0_x64-setup.exe` (2.5 MB) | `Roost_2.1.0_x64_en-US.msi` (3.5 MB) | Not retained | Not retained |
| **v1.0.0** | Web / Nitro SPA output only | N/A | Capacitor setup only | Capacitor setup only |

*For exact SHA-256 checksums and byte counts, refer to individual release documents.*

---

## 5. Architectural References

- [Release Process Guide](./RELEASE_PROCESS.md)
- [System Architecture Specification](../SYSTEM_ARCHITECTURE.md)
- [Database Schema Specification](../DATABASE_SCHEMA.md)
- [Offline Sync Engine Architecture](../OFFLINE_ARCHITECTURE.md)
- [Android Integration Guide](../ANDROID_RELEASE_GUIDE.md)
