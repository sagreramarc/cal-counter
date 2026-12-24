plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.sagreramarc.calcounter"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.sagreramarc.calcounter"
        minSdk = 26
        targetSdk = 36
        // En GitHub Actions sube solo con cada compilación, para poder instalar encima.
        versionCode = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()
        versionName = "0.2.$versionCode"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    signingConfigs {
        // Clave de prototipo, pública a propósito: solo sirve para que las
        // actualizaciones se instalen encima. Cámbiala antes de ir a Google Play.
        create("prototype") {
            storeFile = file("prototype.p12")
            storeType = "PKCS12"
            storePassword = "calcounter"
            keyAlias = "calcounter"
            keyPassword = "calcounter"
        }
    }
    buildTypes {
        debug { signingConfig = signingConfigs.getByName("prototype") }
        release { signingConfig = signingConfigs.getByName("prototype"); isMinifyEnabled = false }
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation("androidx.activity:activity-ktx:1.10.1")
    implementation("androidx.core:core-ktx:1.16.0")
    implementation("androidx.work:work-runtime-ktx:2.10.1")
    implementation("androidx.health.connect:connect-client:1.1.0")
    implementation("androidx.credentials:credentials:1.5.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.5.0")
    implementation("com.google.android.libraries.identity.googleid:googleid:1.1.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
    androidTestImplementation("androidx.test:runner:1.6.2")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
}
