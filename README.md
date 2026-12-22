<a id="top"></a>
![Tracker — Auto-track payments from UPI alerts and bank SMS](docs/images/budget.svg)

<div align="center">

**Auto-track payments. Spot spending habits. Find room to save.**

[How auto-tracking works](#flow) · [Privacy & Google sign-in](#privacy) · [See the app](#screens) · [Run locally](#setup) · [Meet the developer](#author)

[![Android APK](https://img.shields.io/badge/Download_Android_APK-5C3A21?style=for-the-badge&logo=android&logoColor=FFF8EF)](https://github.com/Aryan1396/trackexpenses/raw/HEAD/Tracker.apk)
[![License](https://img.shields.io/badge/License-MIT-F4E4D1?style=for-the-badge&labelColor=635B53)](LICENSE)

</div>

Tracker turns supported UPI notifications and bank debit SMS into expenses on Android. See cash, card and UPI spending in one budget. Add cash or missed payments with Quick Log.

**Where could you spend less?** A ₹180 coffee on 20 workdays adds up to ₹3,600. Use the calendar to spot repeat purchases and the category chart to see their impact. Skipping five of those coffees would free up **₹900 a month**.

<a id="privacy"></a>

## Why sign in with Google?

**Auto-tracking works without a Google account.** Google sign-in lets you back up your records and restore them when you change phones.

| Your choice | Where your records go |
| --- | --- |
| **Use offline without Google** | Tracker stores expenses in SQLite on your phone. Losing the phone or clearing app data can erase your only copy. |
| **Continue with Google** | Tracker can also back up records to its [app-specific folder](https://developers.google.com/workspace/drive/api/guides/appdata) in your Google Drive. |

**What can Tracker read?** With your permission, Tracker checks incoming SMS and notifications on your phone for payment details. Android access can expose unrelated messages and notifications too. You can revoke either permission in Android Settings and log expenses manually.

<details>
<summary><b>What goes into a Google Drive backup?</b></summary>

The backup includes transactions, notes, pending entries, categories, merchant rules and settings. The backup code exports these records as JSON without adding its own encryption. Treat it as sensitive financial data.

```mermaid
flowchart LR
    A["Tracker"] <-->|Read and write| B[("Device SQLite")]
    B -->|Optional backup| C["Your Google Drive"]
    C -->|Restore| B
    style A fill:#5C3A21,color:#FFF8EF,stroke:#5C3A21
    style B fill:#F4F1EC,color:#181411,stroke:#E2DDD4
    style C fill:#F4E4D1,color:#5C3A21,stroke:#EDD0AB
```

[Explore the database](src/db) · [View backup logic](src/services/googleDriveBackup.ts)

</details>

<a id="flow"></a>

## From payment to budget

```mermaid
flowchart TD
    A["UPI notification"] --> C["Detect expense on device"]
    B["Bank debit SMS"] --> C
    C --> D{"Category matched?"}
    D -->|Yes| E["Auto-log expense"]
    D -->|No| F["Pending review"]
    F -->|Approve| G["Save category choice"]
    G --> H["Update budget and charts"]
    E --> H
    classDef coffee fill:#5C3A21,color:#FFF8EF,stroke:#5C3A21
    classDef cream fill:#F4F1EC,color:#181411,stroke:#E2DDD4
    classDef sand fill:#F4E4D1,color:#5C3A21,stroke:#EDD0AB
    class E,H coffee
    class A,B,G cream
    class C,D,F sand
```

When Tracker recognizes a ₹180 coffee purchase, it records **Food** and updates your budget. Unmatched entries wait in **Pending** for approval or dismissal. Tracker can remember your choice next time.

<details>
<summary><b>Enable automatic tracking on Android</b></summary>

- **UPI alerts** · In Notification Access, enable **Tracker Auto-Pay Reader**.
- **Bank messages** · Allow **SMS Auto-Pay Reader** to read debit messages on your device.
- **Cash or missed alerts** · Use Quick Log. With the shortcut enabled, double-shake your phone to open it.

Automatic capture depends on the permissions you grant and the alert format your bank or payment app sends.

</details>

<a id="screens"></a>

## Inside the app

| Monthly budget | Daily spending | Category breakdown |
| :---: | :---: | :---: |
| [![Home showing the remaining budget](docs/images/home.png)](docs/images/home.png) | [![December expense calendar](docs/images/calendar.png)](docs/images/calendar.png) | [![Expenses by category](docs/images/analytics.png)](docs/images/analytics.png) |

<sub>Tap a screen to enlarge. Web previews of the React Native components use sample transactions.</sub>

<a id="setup"></a>

## Run on Android

Built with **React Native, Expo, TypeScript and SQLite**. Install Node.js and the Android SDK, then connect a device or start an emulator.

```sh
git clone https://github.com/Aryan1396/trackexpenses.git
cd trackexpenses
npm ci
npm run android
```

---

<a id="author"></a>
<div align="center">

<a href="https://github.com/Aryan1396"><img src="https://github.com/Aryan1396.png?size=160" width="76" alt="Aryan Patel"></a>

### Built by [Aryan Patel](https://github.com/Aryan1396)

Which payment app should Tracker support next?

[![Suggest a feature](https://img.shields.io/badge/Suggest_a_feature-5C3A21?style=for-the-badge&logo=github&logoColor=FFF8EF)](https://github.com/Aryan1396/trackexpenses/issues/new?title=Feature%20request%3A%20)
[![Report a bug](https://img.shields.io/badge/Report_a_bug-F4E4D1?style=for-the-badge)](https://github.com/Aryan1396/trackexpenses/issues/new?title=Bug%3A%20)

[![Last commit](https://img.shields.io/github/last-commit/Aryan1396/trackexpenses?label=Last%20update&color=5C3A21&labelColor=635B53)](https://github.com/Aryan1396/trackexpenses/commits/HEAD/)
[![GitHub stars](https://img.shields.io/github/stars/Aryan1396/trackexpenses?label=Stars&color=5C3A21&labelColor=635B53)](https://github.com/Aryan1396/trackexpenses/stargazers)

[More projects](https://github.com/Aryan1396?tab=repositories) · [Back to top ↑](#top)

</div>
