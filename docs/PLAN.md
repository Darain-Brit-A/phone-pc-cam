# Plan

## Decisions
- PC: Windows installer (.exe). Electron, TypeScript, React, packaged with electron-builder (NSIS, per-machine).
- Phone: Android 13+ app in Kotlin with Jetpack Compose and CameraX.
- Native helpers (C++, MSVC, CMake): virtual webcam media source and a bridge process (decoder and Bluetooth relay).
- Recordings stay on the phone. After each recording the PC asks whether to copy it.
- Version 1: live preview, remote controls, quality settings, PC webcam mode.
- Bluetooth carries controls and slow file transfer only.

## Connections
The phone is the server, the PC is the client. All transports use the same TLS 1.3 protocol with pinned certificates.
- Wi-Fi: mDNS discovery (`_phonepccam._tcp`), manual IP as fallback, TCP port 47800.
- USB: bundled adb with `adb forward` (needs USB debugging on the phone). USB tethering as a fallback.
- Bluetooth: RFCOMM, after pairing the phone in Windows settings.

## Webcam
Windows 11 `MFCreateVirtualCamera`, based on smourier/VCamSample (MIT). The installer registers the COM DLL, so it needs admin rights once. Video only.

## Toolchain
- Node and npm, Visual Studio 2022 C++ tools, Windows SDK 10.0.26100.
- JDK 21 to run Gradle (not JDK 26).
- Android SDK: platform-tools, platform 36, build-tools 36.
- CMake 3.28 or newer.

## Milestones (one branch and pull request each)
| # | Branch | Content | Needs the phone |
|---|---|---|---|
| 0 | chore/scaffold | Plan and protocol spec | no |
| 1 | feat/android-skeleton | Android app shell and permissions | yes |
| 2 | feat/desktop-skeleton | Desktop UI and installer | no |
| 3 | spike/virtual-camera | Virtual camera with a test pattern | no |
| 4 | feat/protocol | TypeScript and Kotlin codecs with shared test vectors | no |
| 5 | feat/wifi-pairing | Discovery, QR pairing, pinned TLS, phone simulator | yes |
| 6 | feat/recording-controls | Recording and remote controls | yes |
| 7 | feat/live-preview | Live preview | yes |
| 8 | feat/file-transfer | Copy to PC with resume and hash check | yes |
| 9 | feat/usb-adb | USB connection | yes |
| 10 | feat/webcam-mode | Phone as webcam | yes |
| 11 | feat/bluetooth | Bluetooth connection | yes |
| 12 | chore/release | Polish, signed APK, release | yes |

## Main risks
- The virtual camera: sharing frames with the Windows Frame Server and Zoom support. Fallback: Softcam (DirectShow).
- Some phones cannot record 4K or 60 fps while streaming, and may overheat.
- Android needs the app opened and set to Ready before the PC can use the camera.
- The installer and APK are unsigned by a public authority, so Windows and Android will warn.
