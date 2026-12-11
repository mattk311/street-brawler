# Street Brawler for Android (AdMob)

This is a small Android app that opens the web game at
https://mattk311.github.io/street-brawler/ in a WebView registered with the Google Mobile Ads SDK.
The game already asks for ads through the Ad Placement API (`adBreak()`). Inside this app those
requests are served by **AdMob**; in a normal browser they stay **AdSense**.

It replaces the Trusted Web Activity build. A Trusted Web Activity runs in Chrome, so the Mobile
Ads SDK can't see it, and Google's setup for AdMob ads in web games covers a WebView only.

## What you fill in

1. **AdMob app ID**: `android/gradle.properties` → `admobAppId=ca-app-pub-…~…`
   (AdMob → Apps → Street Brawler → App settings). Debug builds use Google's test app ID when it
   is empty; release builds stop with an error until it's set.
2. **AdMob ad units**: in AdMob, create one **Interstitial** and one **Rewarded** ad unit for the
   app, then put their IDs in `ADMOB_SLOTS` near the top of `index.html` (and
   `wrestling/index.html` if Ring Brawl should use them too). An empty slot keeps that format on
   AdSense. The AdSense client ID stays in place because Google requires it even inside apps.
3. **Version code**: `appVersionCode` in `gradle.properties` must be higher than the version
   live on Google Play.
4. **Signing**: sign the release bundle with the same upload key as the current Play listing
   (Android Studio → Build → Generate Signed App Bundle). The package name is unchanged:
   `io.github.mattk311.streetbrawler`.

## In the AdMob and Play consoles

- **app-ads.txt**: AdMob checks `https://mattk311.github.io/app-ads.txt` (the developer site on
  the Play listing). It needs the line AdMob shows under Apps → app-ads.txt, with your AdMob
  publisher ID. That file lives in the `mattk311.github.io` repository.
- **Consent**: the app shows Google's consent message (User Messaging Platform) where required.
  Create the message in AdMob → Privacy & messaging, or no form is shown.
- **Play Console**: set "Contains ads" to yes, declare the Advertising ID in the app content
  section, and update the Data safety form to match the privacy policy.

## Build and test

Open the `android` folder in Android Studio and run on a device. To see test ads in the game,
add your device as a test device in AdMob, or temporarily put Google's sample ad unit IDs in
`ADMOB_SLOTS` and remove them again before you merge. `?adtest=1` on the game URL still turns on
the Ad Placement API's own test mode.
