# Rep Club Web

Private Home Screen workout log. The browser uses plain HTML, CSS and JavaScript. A per-user Node service serves the app and stores dated snapshots on the Mac. The Swift project is separate. No hosted account, cloud database, remote fonts, analytics, developer signing or automatic third-party requests are required.

## First pairing

1. On the Mac, find `Rep Club.cer` next to this project and AirDrop it to your iPhone. It contains only the public certificate. Never send `server.key` or the TLS folder. On the phone, open Settings > Profile Downloaded, or General > VPN & Device Management. Install the certificate from this Mac and enable it under General > About > Certificate Trust Settings. Check the identity and fingerprint in the setup guide. [Apple certificate guidance](https://support.apple.com/en-us/102390).
2. Connect to the same home Wi-Fi with the Mac awake and your account signed in. In Safari open `https://coreys-macbook-pro.local:8743/`. If there is a privacy warning, stop and verify the address, certificate name, trust switch and clock.
3. Tap Share > Add to Home Screen, turn on Open as Web App and tap Add. Launch from the new Rep Club icon while still connected. Keep using that icon. Safari tabs and separate Home Screen installations can have independent storage.
4. In Finder, double-click `Pair iPhone.command` next to this project. Enter its eight digits in the app. The code works once for 15 minutes. A fresh code replaces the previous one. Pairing a new empty device retrieves the most recent valid Mac copy before starting a new log.
5. Check for **Backed up** on Workout. Tap it to verify the last successful backup time and **Offline files ready**. Check an airplane-mode launch once before relying on the app at the gym.

## Training

Tap a play button for Push, Pull, Chest & Back, Arms or Legs. Tap the name to edit a routine. Quick Start opens the exercise library. Star favorites and use the plus button to add a custom lift. Tap Swap in a workout for a one-off change. Logged sets stay on the original lift. Use pounds per hand for dumbbells and added weight for bodyweight exercises. Log each completed set before leaving.

Tap **Regulars** beside **All** in the exercise picker to find the 16 exercises in your usual rotation. The filter is available in Quick Start, the library, the routine editor and Swap. It respects your pins and hides exercises already selected for a workout. Search for “regulars” in Ranks to see just these lifts.

The rear delt machine fly is listed as **Reverse fly**. The cable wrist curl is listed as **Wrist flexion**. Preacher curls have separate machine, barbell, two-dumbbell and single-arm dumbbell entries. Use the weight of one dumbbell and log single-arm pushdowns with the weight and reps for one arm. The rope overhead extension is separate from the generic cable extension. The new exercises use bodyweight-based game targets.

Profile records sex category, height, bodyweight, optional age and training experience. Log weight on separate dates for the chart. Progress uses actual load divided by your latest weight on or before that session. An asterisk indicates current weight was used because an older measurement was unavailable.

## Goals and XP

The Workout screen shows your level, XP and current focus. Tap your level for a breakdown. Completed workouts earn 50 XP, each new personal record earns 10 XP and each badge earns 50 XP once. You gain a level every 250 XP. Earlier workouts count automatically. Correcting history updates workout and record points. Earned badges stay in the log. Rest days have no penalty.

The heaviest set is your personal best. At the same weight, more reps win. The first session sets a baseline. Each later session can earn one record per lift. Bodyweight lifts compare added weight, then reps. Exercise variations and custom lifts have separate histories.

Open **Goals > Targets** for suggested goals based on your best sets. Aim for one extra rep. At 12 reps the suggestion moves to 8 reps with 5 lb more, or 2.5 lb more per dumbbell. Bodyweight suggestions add one rep. During a workout, **Try** uses the corresponding set from your last session. It waits for all sets at that weight to reach 12 reps before suggesting more weight. Edit the numbers as needed and tap **Log set** to save. Typed but unlogged values can disappear when the app reloads.

Tap a target to override it or choose **New** to add a lift or workout count. Choose 1 rep for a weight-only goal. Both numbers must come from one set. The progress bar uses whichever fraction is lower. A relative goal uses your recorded weight on that date, falling back to your current bodyweight. **Use automatic target** removes the override. The **Progress** graph shows the heaviest logged set per exercise in each finished workout. Unlogged days have no point. Dumbbells use pounds per hand and bodyweight movements show added pounds.

Tap a workout such as **Push** above the graph to see every logged lift from its saved routine and past sessions, including swaps. Workouts with the same name are grouped together. Each exercise keeps its full history across workouts. Exercises without logged sets are listed separately. One session gives each lift a colored dot. The graph connects that lift’s dots as you log more sessions.

Search by exercise, equipment or muscle within the selected workout. Tap a result to focus on it, then use the arrows or swipe its heading to switch. Tap the workout name again to restore the full group. **Edit lifts** lets you choose a subset. Use **All workouts** to search across the whole log and **Compare** to combine up to four individual lifts. Tap a name in the legend to focus on it, or remove a line with its × button. Tap or drag on the graph to inspect a session. Arrow keys move between points.

The date controls filter the displayed sessions. The change beside the latest weight is measured from the first point in that range. Tap **Weight** on a single exercise for other metrics. Expand the session count to see individual sets. **Progress > All lifts** compares two sessions and shows a difference when the weight or reps match.

**Goals > Seasons** lets you choose a name, 1 to 52 weeks, a workout count and optional lift goals. Seasons start when you save them. Select a suggested or personal goal to copy it into that season. Season edits leave your regular targets alone. Only workouts finished during the season count. The recap stays under Past seasons after the deadline or an early finish. **Goals > Badges** shows every unlock condition and your progress. Goals, badges and seasons use the same offline storage and local backups as workouts.

## Optional comparisons

Open **Profile > See ranks** for the original comparisons. Each of the 66 built-in exercises contributes its best score once to the overall rank. Scores and divisions follow the native version. Six lifts use local peer results with age matching when at least 30 results qualify. Eight use published gym standards. The rest use game targets. Matching extra gym age tables in imported native backups still work. This local edition makes no online age downloads. Custom exercises are tracked without a peer ranking.

## Backup and restore

Every confirmed edit is written to IndexedDB before the view advances. A local previous-save copy provides one-step recovery. Pending changes are bundled into the next full snapshot. The app retries after changes, when opened or brought to the foreground, when connectivity returns, and periodically while open with work pending. Automatic backup needs the Mac available on home Wi-Fi. iOS can suspend closed apps. Open Rep Club at home and check **Backed up** before resetting your device, removing the icon or clearing storage.

Use **Profile > Backups & settings** to back up now, view a timestamp, select an older Mac snapshot, undo a local edit, or import/export a Rep Club JSON file. Use **Restore from file** for the Swift app’s exported training log. A restore creates a new revision. Earlier Mac versions remain available. If two devices change the log independently, export a copy of each before choosing which one to keep. There is no silent conflict merge.

Snapshots are private plain JSON in `~/Library/Application Support/Rep Club/Backups`. In Finder press Shift-Command-G and paste that path. The first 14 digits in each name encode the Mac time in milliseconds. Files are created with owner-only permissions. The archive retains versions until you manage them. Use FileVault and a separate local Time Machine disk for additional protection. Files saved in iCloud Drive or another synced folder may be uploaded by that service. Keep exports on a local disk if you want local-only storage.

## Mac service and updating

- The login agent is `~/Library/LaunchAgents/local.repclub.backup.plist`. It runs Node when your Mac account is signed in. Keep the Mac’s local name, port and home subnet stable. The service checks the home IPv4 prefix `192.168.18.`, host, origin and paired credentials. No port forwarding is needed. The shell and art can be fetched by devices on the home subnet. Log access requires pairing.
- The server stores releases, the active link, paired device records, TLS files and Backups separately under `~/Library/Application Support/Rep Club`. Treat this entire directory as private. To revoke access from a lost device, remove the hashed device authorizations in Devices and pair trusted devices again. Preserve Backups and TLS.
- For an update, check that the phone reports **Backed up**. Run `npm test` and `npm run install-local` in this directory with the installed Node 22 and Python 3. The installer stages a separate release, changes the Current link and restarts the login agent. It preserves the original address, certificate, authorization and snapshot directories. The service worker preloads a complete new app cache before activation. Close and reopen the icon at home or use **Update Rep Club** in Backups & settings when offered. The persistent database is separate from the replaceable caches.
- New installs on another Mac need a new trusted certificate and matching local address. The certificate generator uses OpenSSL 3.6, signs overlapping limited-lifetime certificates for the local hostname and discards the issuer’s private key. This installation rotates automatically through the prepared leaf certificates until February 26, 2037. Retain the TLS folder across updates. Check certificate validity before 2037.
- To stop hosting, unload the login agent with `launchctl bootout gui/$(id -u)/local.repclub.backup`. Moving its plist out of LaunchAgents prevents launch at login. Do not remove the backups. Remove the Rep Club profile from the phone if retiring the service.

## Data credits

The included aggregate tables come from [OpenPowerlifting](https://openpowerlifting.gitlab.io/opl-csv/) (OpenIPF ff7206c5, public domain), [CrossFit Athletes](https://www.kaggle.com/datasets/ulrikthygepedersen/crossfit-athletes) by Ulrik Thyge Pedersen and [FitnessVolt strength standards](https://fitnessvolt.com/strength-standards/) using self-reported Symmetric Strength results. The latter two were filtered or reformatted under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The original extraction tools and methodology are in the adjacent RepClub project. The graphics are the original Rep Club artwork.
