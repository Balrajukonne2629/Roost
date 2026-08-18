# Tasks - Update Compatibility Test (Roost v2.0.2-test)

- [x] **Phase 1: Update Versioning**
    - [x] Update `app/build.gradle` to `2.0.2-test` (202)
- [x] **Phase 2: Build**
    - [x] Run Capacitor sync (`npm run build:capacitor`, `npx cap sync android`)
    - [x] Build signed release APK (`./gradlew :app:assembleRelease`)
- [x] **Phase 3: Verify**
    - [x] Verify APK metadata (ID, version)
    - [x] Verify signing certificate SHA-256 matches v2.0.1
    - [x] Report final APK path
