# Street Brawler

A 16-bit-style, River City Ransom-inspired brawler that runs in the browser. Play: https://mattk311.github.io/street-brawler/

The site is an installable web app (PWA): it can open full screen, and a service worker caches the game so you can keep playing offline after the first visit. Privacy policy: https://mattk311.github.io/street-brawler/privacy.html  The online game may show Google ads between maps.

v2: 7 connected maps (Downtown, Riverside Park, Back Alley, Harbor Docks, Neon Mall, Subway, Gang Hideout), a boss on each map, shops, and saved progress.

v3: thrown objects now hit enemies reliably, plus all-new 16-bit style graphics: bigger shaded sprites, parallax backgrounds, and a larger HUD and shop.

v4: double-tap left/right to run (running punch/kick = dash attack), walk into a thug to grab him (punch = knees/headbutt, kick = throw), throw bad guys into other bad guys, pick up the weapons bosses drop (nunchucks, knife, dynamite, bombs, pistol, shotgun), and a much bigger analog-style D-pad.

v5: tasers, pistols and uzis lie around every map (more on later maps). You can grab them — and so can the gang. Armed thugs flash a red "!" (and an aim line for guns) before they attack, and drop the weapon when knocked down or kicked.

v6: Google ads between maps, and regular gang members now vary in height and appearance.

v7: pick a fighter before you start (all-rounder, pro wrestler, cop, or karate expert), fill a RAGE meter for a super move, and watch the gang mix in kicks and wrestling holds.

v8: beat all 7 bosses to unlock secret fighter CAL COMET — eye lasers, super speed, full-screen throws, and a RAGE move that makes the gang explode.

v9: after CAL COMET beats all 7 bosses, a final encounter with three evil aliens begins aboard their mothership. Defeat them for a credits roll (skippable), ending with “Made by Matt Kennedy” and “To be continued...?”.

v10: CAL COMET holds jump to fly (release to land) and fires his eye lasers downward while airborne. After he beats the Titan, the east side of the hideout opens onto that alien fight, and a saved game still remembers it.

v11: those aerial eye lasers shoot down at 45 degrees in the direction he is facing, not straight down.

v12: Cal Comet's punch sends enemies flying. A regular gang member's head pops off like a toy (POP!, a spin, and stars, no blood) and the body lands seeing stars. Bosses and aliens are launched but keep their heads. Zeep, Vex, and Commander Zark are a real fight. After the credits, continuing as Comet rematches the Titan and then the aliens, so a finished save is never a dead end.

v13: Cal Comet's cape no longer covers his legs, so both legs show in every pose. Four fighters can be bought with saved coins from the character select: Nina Knox ($60, slide trip), Moose ($100, clothesline punch), Lila Spark ($80, stunning kick), and Duke Vendo ($120, down+kick spin). Coins you collect stay in a purse shown on the main menu.

v14: Everyone starts slower and hits softer. Coins buy punch, kick, jump, aim, throw, and speed, a level at a time, from the main menu or the game over screen, and the purse still buys Nina, Lila, Moose, and Duke. Those four hit harder than the starters and each has a showy move plus a rage attack. Later bosses have more health. Cal Comet is redrawn as a broad-shouldered hero with a flowing red cape and two legs. Once each map visit, a gang member midway through the fight drops a glowing energy drink that heals about 40% of your life.

v15: Survival mode, on-device leaderboards and a share button, rewarded-ad offers, a short extra gang before each boss, halfway checkpoints, badges, Hard and New Game+ after the Titan, and a winter street you can play from the menu. Map 1 stays the quick easy start and shows the shop fighters when you clear it.

Android app with AdMob: see [android/README.md](android/README.md). The game's ad calls are served by AdMob inside the Android app once the AdMob ad unit IDs are set in `ADMOB_SLOTS` at the top of `index.html`; browsers keep AdSense.
