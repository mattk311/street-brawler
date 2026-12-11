plugins {
    id("com.android.application")
}

// Google's published sample AdMob app ID. Only ever used for debug builds.
val testAdMobAppId = "ca-app-pub-3940256099942544~3347511713"
val adMobAppId = (findProperty("admobAppId") as String?)?.trim().orEmpty()

android {
    namespace = "io.github.mattk311.streetbrawler"
    compileSdk = 36

    defaultConfig {
        // Same package as the Google Play listing, so this ships as an update to it.
        applicationId = "io.github.mattk311.streetbrawler"
        minSdk = 24
        targetSdk = 36
        versionCode = (findProperty("appVersionCode") as String).toInt()
        versionName = findProperty("appVersionName") as String
    }

    buildTypes {
        debug {
            manifestPlaceholders["admobAppId"] = adMobAppId.ifEmpty { testAdMobAppId }
        }
        release {
            isMinifyEnabled = false
            manifestPlaceholders["admobAppId"] = adMobAppId
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation("com.google.android.gms:play-services-ads:25.5.0")
    implementation("com.google.android.ump:user-messaging-platform:3.2.0")
}

// Stop a release build that has no real AdMob app ID.
val checkAdMobAppId by tasks.registering {
    val id = adMobAppId
    val testId = testAdMobAppId
    doLast {
        require(Regex("""ca-app-pub-\d+~\d+""").matches(id) && id != testId) {
            "Set admobAppId in android/gradle.properties to your real AdMob app ID before a release build."
        }
    }
}
tasks.matching { it.name == "preReleaseBuild" }.configureEach { dependsOn(checkAdMobAppId) }
