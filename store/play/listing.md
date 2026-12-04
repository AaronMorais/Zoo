# Google Play listing for Jungle Box

Everything Google Play asks for, ready to paste into the Play Console once there is a developer account. Character limits are in brackets.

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
- **Phone screenshots**: the "Android app" workflow runs the app in an emulator and saves pictures to the `ci-screens-android` branch.

## App content (the questionnaires)

- **Privacy policy**: the link above.
- **Ads**: No, the app does not contain ads.
- **App access**: All functionality is available without special access.
- **Content rating**: category Game. No to every question (violence, fear, sexuality, gambling, language, controlled substances, user interaction, sharing location, purchases). That comes out as Everyone / PEGI 3.
- **Target audience**: 13 and over. To "could your store listing unintentionally appeal to children?", answer Yes (cartoon animals). Choosing an under-13 age group instead is also allowed, since the app has no ads and collects nothing, but it brings Google's Families policy paperwork with it.
- **Data safety**: Does your app collect or share any of the required user data types? No.
- **Government apps, financial features, health**: none.
- **News app, COVID-19 apps**: no.

## The build

The "Android app" workflow publishes two files on the `android` release of this repo:

- `JungleBox.apk` installs straight onto a phone, for trying it out.
- `JungleBox.aab` is the signed bundle Google Play wants. It appears once the upload key exists (see the README).
