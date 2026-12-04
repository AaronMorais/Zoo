# App Store listing for Jungle Box

What the App Store page says. Character limits are in brackets. `listing.json` holds the same text for the script that fills in App Store Connect (`ios/scripts/asc.py listing`, run by the "Store listing" workflow).

## Basics

- **Name** [30]: Jungle Box
- **Fallback name if "Jungle Box" is taken** [30]: Jungle Box: Animal Sort
- **Subtitle** [30]: Box the animals. Not the pig!
- **Bundle ID**: com.aaronmorais.junglebox
- **SKU**: junglebox
- **Primary language**: English (U.S.)
- **Category**: Games. Subcategories: Casual, Family
- **Price**: Free, all countries
- **Age rating**: 4+ (answer "None" to every content question)
- **Copyright**: 2026 TapA Studios

## URLs

- **Privacy policy**: https://junglebox.aaronmorais.com/privacy.html
- **Support**: https://junglebox.aaronmorais.com/support.html
- **Marketing** (optional): https://junglebox.aaronmorais.com

## Promotional text [170]

Penguins, lions, hippos and elephants are coming down the belt. Get each one into its box before it gets away.

## Description [4000]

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

## Keywords [100]

animals,sorting,arcade,conveyor,zoo,penguin,casual,boxes,reflex,jungle,family,fast,highscore,belt

## What's New (version 1.0)

First release.

## App privacy answers

The game counts how it is used (see `web/stats/` and the privacy page). So the
answer to "Do you or your third-party partners collect data from this app?" is
**Yes**, with four kinds of data. For every one of them: used for **Analytics**
only, **not linked** to the user's identity, **not used for tracking**.

- Location: **Coarse Location** (country, region and city worked out from the IP address, which is not kept).
- Usage Data: **Product Interaction** (opened, games started and finished, menus looked at).
- Diagnostics: **Performance Data** (frame rate, slow frames, how the pointer reports).
- Diagnostics: **Other Diagnostic Data** (script errors).

Result on the store page: "Data Not Linked to You", with Location, Usage Data
and Diagnostics. The same four are declared in `ios/JungleBox/PrivacyInfo.xcprivacy`.

Builds up to 25 sent nothing, and "Data Not Collected" was true for them. These
answers have to be in place before a build that counts is sent for review.

## App Review notes

No sign-in or account is needed. The whole game is bundled in the app and works offline. There are no purchases and no ads.

## Screenshots

The five pictures in `store/screenshots/` (2868 x 1320, the 6.9 inch iPhone size), gameplay first. The "Store listing" workflow uploads them in file name order.

They come from the "iOS app" workflow, which plays the game in a simulator and saves the pictures to the `ci-screens` branch as `store-*.png`. To refresh them, copy the new ones over these and run "Store listing" again.
