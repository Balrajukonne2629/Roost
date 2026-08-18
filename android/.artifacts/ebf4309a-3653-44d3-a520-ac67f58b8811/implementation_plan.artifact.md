# Implementation Plan - Fix Sync Issues (JVM & Configuration)

This plan addresses the sync issues reported in the IDE, primarily the incompatibility between the project's Gradle version and the system's Gradle JVM (Java 25).

## Identified Issues
1. **Incompatible Gradle JVM:** Gradle 8.11.1 does not support Java 25. The IDE sync fails with an "Incompatible Gradle JVM version" error.
2. **Capacitor Sync Warnings:** Some files (like `capacitor.settings.gradle`) are being modified externally, which is expected but can cause IDE prompts.

## Proposed Changes

### 1. Upgrade Gradle Wrapper
#### [MODIFY] [gradle-wrapper.properties](file:///C:/Roost%20Project/android/gradle/wrapper/gradle-wrapper.properties)
- Update `distributionUrl` to **Gradle 9.7.0** to ensure full compatibility with Java 25.

### 2. Update Android Gradle Plugin (AGP)
#### [MODIFY] [build.gradle](file:///C:/Roost%20Project/android/build.gradle)
- Update AGP to **9.3.1** to match the new Gradle version.

### 3. Robust Google Services Application
#### [MODIFY] [app/build.gradle](file:///C:/Roost%20Project/android/app/build.gradle)
- Improve the `google-services.json` check to avoid potential sync issues.
- Update `compileOptions` to use a modern Java version (e.g., VERSION_21 or VERSION_24).

## Verification Plan

### Automated Tests
- Run `./gradlew :app:assembleDebug` from the command line using the new wrapper.
- Run `gradle_sync` in the IDE to verify the error is resolved.

### Manual Verification
- Check if the IDE syncs without the "Incompatible Gradle JVM version" warning.
