<a id="top"></a>
![Tracker — Auto-track payments from UPI alerts and bank SMS](docs/images/budget.svg)

<div align="center">

**Auto-track payments from UPI notifications and bank SMS on Android.**

[How auto-tracking works](#flow) · [See the app](#screens) · [Run locally](#setup) · [Meet the developer](#author)

[![Android APK](https://img.shields.io/badge/Download_Android_APK-5C3A21?style=for-the-badge&logo=android&logoColor=FFF8EF)](https://github.com/Aryan1396/trackexpenses/raw/HEAD/Tracker.apk)
[![License](https://img.shields.io/badge/License-MIT-F4E4D1?style=for-the-badge&labelColor=635B53)](LICENSE)

</div>

Pay for coffee with Google Pay, PhonePe or Paytm. With access enabled, Tracker reads supported payment alerts on your phone, matches the merchant to a category and updates your budget. **No need to type the amount again.**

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

**₹180 for coffee** · When Tracker recognizes the payment as **Food**, your remaining budget drops from **₹11,676 to ₹11,496**. Unmatched payments stay in **Pending** until you approve or dismiss them. Tracker can remember your category choice for future matches.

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

<details>
<summary><b>Where is my data stored?</b></summary>

Tracker saves records on your device in SQLite. Sign in to Google Drive if you want to back up and restore your data.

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
