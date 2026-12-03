# Jungle Box

A TapA Studios game. Started in 2012 as a cocos2d and Objective-C iPhone game, finished in 2026.

Sort the animals into their boxes before they get away. Don't box the pig.

Play it in a browser: https://junglebox.aaronmorais.com

## What's in the repo

- `web/` is the game. TypeScript on a canvas, no runtime dependencies.
  - `src/core` holds the rules: belts, rounds, boxes, lives, streaks, power-ups, missions, ranks and save data. No graphics in there, and it is covered by tests.
  - `src/art` is all the artwork, written as SVG. It is a redraw of the 2012 sprites.
  - `src/game` draws the scene and plays sound.
  - `src/app.ts` is the menus, the HUD and the main loop.
  - `static/` has the page, the fonts and the 2012 audio.
- `ios/` is the iPhone app: a small Swift shell that runs the same web bundle in a full-screen web view. It works offline and adds haptics and a save file.
- The 2012 original lives on the `legacy-2014` branch.

## Run it

```
cd web
npm install
npm run dev      # http://localhost:8123
npm test         # rules, missions, save data, and a balance table
npm run check    # type check
```

Useful addresses while developing:

- `?demo=casual&seed=8&ff=40` lets a bot play (novice, casual, good or expert), skipping the first 40 seconds
- `?screen=hats&xp=5000` opens a menu screen with a given amount of XP

## Ship it

**Website.** Every push to `master` that touches `web/` runs the tests and publishes the build to the `gh-pages` branch, which GitHub Pages serves.

**iPhone app.** Every push builds the app for the simulator and saves screenshots to the `ci-screens` branch. To send a build to TestFlight, run the "iOS app" workflow by hand (Actions, iOS app, Run workflow). That needs three repo secrets, the same ones as the other apps:

```
gh secret set ASC_ISSUER_ID -R AaronMorais/zoo
gh secret set ASC_KEY_ID -R AaronMorais/zoo
gh secret set ASC_KEY_P8 -R AaronMorais/zoo < ~/Downloads/AuthKey_XXXXXXXXXX.p8
```

To build on a Mac instead: `sh ios/build-web.sh`, then `cd ios && xcodegen generate` and open `JungleBox.xcodeproj`.

## Credits

Aaron Morais, Anthony Wong, Priscilla Wong, Tony Guo.

The music and the pickup, countdown and game over sounds in `web/static/audio` are the 2012 recordings. Fonts are Fredoka and Rye, both under the SIL Open Font License (texts in `web/static/fonts`).
