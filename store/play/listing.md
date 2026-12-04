# Google Play listing for Jungle Box

Everything Google Play asks for, ready to paste into the Play Console. Character limits are in brackets.

## Before any of this

Three things only the account owner can do:

1. **Open a Google Play developer account** at https://play.google.com/console/signup. It costs US$25 once, and Google checks your ID.
2. **Make the upload key** and give it to the build, with the three commands in the README. After that the "Android app" workflow publishes `JungleBox.aab`.
3. **Run a closed test.** Google makes every new personal account test with at least 12 people opted in for 14 days in a row before it will let the app go public (https://support.google.com/googleplay/android-developer/answer/14151465). In the Play Console: create the app, upload `JungleBox.aab` to Testing, Closed testing, add 12 Gmail addresses, send them the opt-in link, and wait the two weeks. Then "Apply for production".

An account registered as an organization skips the closed test, but needs a registered business and a D-U-N-S number.

## Store listing

- **App name** [30]: Jungle Box
- **Short description** [80]: Box the animals before they get away. Not the pig!
- **App or game**: Game
- **Category**: Casual
- **Free or paid**: Free
- **Email**: junglebox@aaronmorais.com
- **Website**: https://junglebox.aaronmorais.com
- **Privacy policy**: https://junglebox.aaronmorais.com/privacy.html

### Full description [4000]

Animals are coming down the conveyor belt, and every one of them needs to go in the right box.

Tap and hold an animal, carry it to the box with its face on it, and drop it in. The number on the box is how many more will fit. When a box is full, tap it to ship it and get a new one.

You lose a life if an animal reaches the end of the belt, lands in the wrong box, or gets dropped into a box that's already full. You also lose a life if you box a pig. Pigs don't go in boxes.

• Three levels: Jungle Depot, Twin Lanes and Big Bend
• Gold animals with power-ups: freeze the belt, double your points, grab an extra life
• Fill a box exactly for a Perfect Pack bonus
• Keep a streak going for up to x5 points
• Missions, 16 ranks and 13 hats to unlock
• Play with two thumbs. You'll need them.

No ads. No in-app purchases. No sign-in. Works offline.

Jungle Box is a TapA Studios game. We started it in 2012 and finished it in 2026.

## Graphics

- **App icon** (512 x 512): `web/static/icon-512.png`
- **Feature graphic** (1024 x 500): `store/play/feature-graphic.png`
- **Phone screenshots** (2160 x 1080): the five pictures in `store/play/screenshots/`. They are cut from the pictures the "Android app" workflow takes in an emulator (`ci-screens-android` branch), because Google Play will not take a picture more than twice as wide as it is tall.

## App content (the questionnaires)

- **Privacy policy**: the link above.
- **Ads**: No, the app does not contain ads.
- **App access**: All functionality is available without special access.
- **Content rating**: category Game. No to every question (violence, fear, sexuality, gambling, language, controlled substances, user interaction, sharing location, purchases). That comes out as Everyone / PEGI 3.
- **Target audience**: 13 and over. To "could your store listing unintentionally appeal to children?", answer Yes (cartoon animals). Choosing an under-13 age group instead brings Google's Families policy with it, which is stricter about counting how an app is used.
- **Data safety**: the game counts how it is used (see `web/stats/` and the privacy page), so: collects data Yes, shares data No, encrypted in transit Yes, no way to ask for deletion because nothing is tied to a person. Data types, all collected for Analytics and not required to be tied to an account:
  - Location: Approximate location (worked out from the IP address, which is not kept).
  - App activity: App interactions.
  - App info and performance: Diagnostics.
- **Government apps, financial features, health**: none.
- **News app, COVID-19 apps**: no.

## The build

The "Android app" workflow publishes two files on the `android` release of this repo:

- `JungleBox.apk` installs straight onto a phone, for trying it out.
- `JungleBox.aab` is the signed bundle Google Play wants. It appears once the upload key exists (see the README).
