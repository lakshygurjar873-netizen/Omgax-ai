// Reference Gradle dependencies for OMEGAX Android Encrypted Storage (SQLCipher + Room + Keystore)
// Apply inside app/build.gradle.kts

dependencies {
    val roomVersion = "2.7.0"

    implementation("androidx.room:room-runtime:$roomVersion")
    implementation("androidx.room:room-ktx:$roomVersion")
    ksp("androidx.room:room-compiler:$roomVersion")

    // SQLCipher 4.x Android binding (supports Android 16KB page sizes & SupportOpenHelperFactory)
    implementation("net.zetetic:sqlcipher-android:4.6.1@aar")
    implementation("androidx.sqlite:sqlite-ktx:2.4.0")

    // Coroutines for off-main-thread encrypted I/O
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
}
