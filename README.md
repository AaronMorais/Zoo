# Jungle Box

A TapA Studios game. Started in 2012 as a cocos2d and Objective-C iPhone game, finished in 2026.

Sort the animals into their boxes before they get away. Don't box the pig.

https://junglebox.aaronmorais.com is the front page. The live site no longer offers the game in the browser: its `/play/` page only runs as the silent show reel on the front page and sends any other visit back there. The game still plays in a browser locally (see below).

## What's in the repo

- `web/` is the game. TypeScript on a canvas, no runtime dependencies.
  - `src/core` holds the rules: belts, rounds, boxes, lives, streaks, power-ups, missions, ranks and save data. No graphics in there, and it is covered by tests.
  - `src/art` is all the artwork, written as SVG. It is a redraw of the 2012 sprites.
  - `src/game` draws the scene and plays sound.
  - `src/app.ts` is the menus, the HUD and the main loop.
  - `static/` has the game's page, the fonts, the 2012 audio and the 2012 TapA Studios splash.
  - `site/` and `src/landing.ts` are the website's front page, plus the privacy and support pages.
- `ios/` is the iPhone app: a small Swift shell that runs the same web bundle in a full-screen web view. It works offline and adds haptics and a save file.
- `android/` is the Android app: the same idea, a small Java shell around the same web bundle.
- `store/` has the App Store listing (text and pictures), and `store/play/` the same for Google Play.
- The 2012 original lives on the `legacy-2014` branch.

## Run it

```
cd web
npm install
npm run dev      # http://localhost:8123 is the front page, http://localhost:8123/play/ the game
npm test         # rules, missions, save data, and a balance table
npm run check    # type check
```

Useful addresses while developing:

- `play/?demo=casual&seed=8&ff=40` lets a bot play (novice, casual, good, expert or show), skipping the first 40 seconds
- `play/?screen=hats&xp=5000` opens a menu screen with a given amount of XP
- `play/?attract=1` is the silent show reel the front page runs

In the game, five quick taps on the logo open a hidden menu: unlock every level and hat, and show the frame rate.

## Ship it

**Website.** Every push to `master` that touches `web/` runs the tests and publishes the build to the `gh-pages` branch, which GitHub Pages serves.

**iPhone app.** Every push builds the app for the simulator, then plays it there with real touches (`ios/JungleBoxUITests`: start, pause, carry an animal, ship a box) and saves the results and screenshots to the `ci-screens` branch. To send a build to TestFlight, run the "iOS app" workflow by hand (Actions, iOS app, Run workflow). That needs three repo secrets, the same ones as the other apps:

```
gh secret set ASC_ISSUER_ID -R AaronMorais/zoo
gh secret set ASC_KEY_ID -R AaronMorais/zoo
gh secret set ASC_KEY_P8 -R AaronMorais/zoo < ~/Downloads/AuthKey_XXXXXXXXXX.p8
```

To build on a Mac instead: `sh ios/build-web.sh`, then `cd ios && xcodegen generate` and open `JungleBox.xcodeproj`.

**App Store page.** The "Store listing" workflow fills in App Store Connect from `store/listing.json` and `store/screenshots/` (text, category, age rating, price, pictures, build). It never submits anything.

**Android app.** Every push builds `android/` and puts an installable `JungleBox.apk` on the repo's `android` release, then runs it in an emulator and saves pictures to the `ci-screens-android` branch. Google Play wants a signed bundle, which needs an upload key. Make one once, and keep the file somewhere safe:

```
keytool -genkeypair -v -keystore junglebox-upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
base64 -i junglebox-upload.jks | gh secret set ANDROID_KEYSTORE_B64 -R AaronMorais/zoo
gh secret set ANDROID_KEYSTORE_PASSWORD -R AaronMorais/zoo
```

After that the workflow also publishes `JungleBox.aab`, the file to upload in the Play Console. The listing text, the pictures and the steps for Play are in `store/play/`.

## Credits

Aaron Morais, Anthony Wong, Priscilla Wong, Tony Guo.

The music and the pickup, countdown and game over sounds in `web/static/audio` are the 2012 recordings. Fonts are Fredoka and Rye, both under the SIL Open Font License (texts in `web/static/fonts`).
