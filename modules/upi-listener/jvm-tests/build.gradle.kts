plugins { kotlin("jvm") version "2.1.0" }
repositories { mavenCentral() }
dependencies {
  implementation("org.json:json:20240303") // same API as Android's org.json
  testImplementation(kotlin("test"))
}
kotlin { jvmToolchain(21) }
// Compile only the Android-free sources from the module.
sourceSets["main"].kotlin.srcDir("../android/src/main/java")
sourceSets["main"].kotlin.include("**/UpiParser.kt", "**/DraftQueue.kt", "**/EncryptingDraftStore.kt")
tasks.test { useJUnitPlatform(); testLogging { events("passed", "failed"); showStandardStreams = true } }
