# Walkthrough - Roost v2.0.2-test Update Compatibility Build

The update compatibility test build for Roost v2.0.2-test has been successfully generated and verified.

## Test Configuration Summary

| Property | Value |
| :--- | :--- |
| **applicationId** | `com.roost.academic` |
| **versionName** | `2.0.2-test` |
| **versionCode** | `202` |
| **Signing Identity** | Permanent Release Key (`roost-release-key.jks`) |

## Verification Results

| Requirement | Result | Details |
| :--- | :--- | :--- |
| **Application ID** | **PASS** | `com.roost.academic` |
| **Version Upgrade** | **PASS** | `2.0.1 (201)` → `2.0.2-test (202)` |
| **Signing Certificate** | **PASS** | SHA-256 match: `31:75:6A...04:F4` |
| **Compatibility Check** | **PASS** | Certificate matches the v2.0.1 release exactly. |

### Generated Artifact
- **APK Path:** [app-release.apk](file:///C:/Roost%20Project/android/app/build/outputs/apk/release/app-release.apk)

> [!NOTE]
> This build is intended for testing the in-place update capability via Firebase App Distribution. It uses the exact same signing identity as the v2.0.1 release currently installed on your device.
