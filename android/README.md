# Android app

Build (PowerShell), with JDK 21 and the Android SDK:

    $env:JAVA_HOME='D:\Android\jdk21'; $env:ANDROID_HOME='D:\Android\Sdk'
    .\gradlew.bat assembleDebug

The APK is written to `app/build/outputs/apk/debug/app-debug.apk`.
Do not run Gradle with JDK 26.
