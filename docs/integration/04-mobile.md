# Step 4: mobile

**State: works on localhost** in Expo Go on an Android emulator (API 37). Not tried on a real phone, an iPhone or as an installed APK.

The phone signs in on its own. It does not take over the browser's session, and it keeps its refresh token and device key in the phone's secure storage.

## Run it on the BIONS backend

`npx expo start` uses Firebase unless you say otherwise. In `mobile/bions-mobile/.env.development.local`:

```
EXPO_PUBLIC_BACKEND=api
```

In `mobile/bions-mobile/.env`, the address of the API without `/api/v1`:

| Where the app runs | `EXPO_PUBLIC_API_BASE_URL` | Also needed |
| --- | --- | --- |
| Android emulator | `http://localhost:3000` | The two `adb reverse` commands below. On Android 17 `http://10.0.2.2:3000` does not work: see below |
| Phone on the same Wi-Fi | `http://<IP of this computer>:3000` | The API started with `npm --prefix backend run dev`, and `HOST=0.0.0.0` in `backend/.env` while you test; set it back after. The gateway setup (2b in the [README](README.md#run-everything)) does not work here: its API is open for this computer only. On Android 17, Expo Go also needs the permission for the local network; not tried on a real phone |
| Installed APK | An `https://` address on the internet | A hosted backend |

Then, in `mobile/bions-mobile`:

```powershell
npx expo start -c
```

**On the emulator**, give it a way to this computer. Do this again each time the emulator starts:

```powershell
& "$env:LOCALAPPDATA/Android/Sdk/platform-tools/adb.exe" reverse tcp:3000 tcp:3000
```

```powershell
& "$env:LOCALAPPDATA/Android/Sdk/platform-tools/adb.exe" reverse tcp:8081 tcp:8081
```

```powershell
& "$env:LOCALAPPDATA/Android/Sdk/platform-tools/adb.exe" shell am start -a android.intent.action.VIEW -d exp://127.0.0.1:8081 host.exp.exponent
```

Why not `10.0.2.2`: Android 17 keeps apps away from local network addresses until they have the permission `ACCESS_LOCAL_NETWORK`. Expo Go did not have it, so every request timed out, while the same address answered in the emulator's own shell.

The full walk by hand is in [UJI-ALUR.md](../../mobile/bions-mobile/docs/UJI-ALUR.md) (Indonesian).

## What changed

| Change | Why |
| --- | --- |
| After "this device was removed", the app forgets its old device key | A removed phone could never sign in again: the backend refused the old key every time |
| The message now says that a new code will be asked | It told people to do something that did not help |

**For the reviewer:** the guides say an app must never change a removed device's identity to get around the removal. The app does make a new device key here, but it gets around nothing: the old key and its sessions stay blocked, and the person needs the password and a new code by e-mail, as on any new phone.

## Checks on 27 December 2026

| Check | Result |
| --- | --- |
| Tests | PASS: 248 unit and 33 screen tests |
| Same account, run, cash and orders as in the browser | PASS |
| Lost replies on an order | PASS: found again, no second order |
| An order made on the web, cancelled on the phone | PASS |
| Phone removed on the web | PASS: signed out; the second try asks for a code; signed in again |
| API stopped while the app is open | PASS: "Anda sedang offline", the last data with its time, and "Coba lagi" works |
| Balance hidden again after leaving the app | PASS |
| Two customers after each other on one phone | PASS: each saw only their own balance (Rp101.111.111 and Rp102.222.222), nothing of the other showed while loading, and the balance was hidden again after the switch |
| App closed completely and opened again | PASS: still signed in |
| Server not reachable when the app starts | PASS: "Sesi Anda belum bisa dibuka", with "Coba lagi" |
| **Balance in Android's app switcher** | **FAIL**: when balances are visible, the switcher's picture shows them |
| No private value in the bundle | PASS. It does contain Firebase's public addresses, not the project's key or id |

### The app switcher problem

Balances start hidden, so this only happens after someone taps the eye. The app hides them the moment it goes to the background, but Android takes its picture before the app can redraw. Two ways to fix it, both in native code, so they work only in an installed app:

1. **Hide only the switcher's picture** (`setRecentsScreenshotEnabled(false)`, Android 13 and newer). Screenshots still work. Recommended.
2. **Block all screenshots** (`FLAG_SECURE`). Works on every Android version, but nobody can take a screenshot or record a demo any more.

Do this together with the first APK, so the result can be seen on a phone.

## Open

- A real phone, an iPhone and an APK (`docs/BUILD.md`), including tapping an order notification.
- The features that only the web has, listed in [00-gaps.md](00-gaps.md#mobile).

## Log

- **27 Dec 2026:** the app ran on the real backend next to the web; the device key problem was found and fixed.
- **27 Dec 2026:** switching accounts tried on the emulator (Android 17). Found why `10.0.2.2` does not work there. No change in the app.
