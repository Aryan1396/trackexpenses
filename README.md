<a id="top"></a>
![Tracker — ₹11,496 left from a sample ₹25,000 monthly budget](docs/images/budget.svg)

<div align="center">

**Log cash, card and UPI expenses in one place. See what’s left before your next purchase.**

[See the app](#screens) · [How it works](#flow) · [Run locally](#setup) · [Meet the developer](#author)

[![Android APK](https://img.shields.io/badge/Download_Android_APK-5C3A21?style=for-the-badge&logo=android&logoColor=FFF8EF)](https://github.com/Aryan1396/trackexpenses/raw/HEAD/Tracker.apk)
[![License](https://img.shields.io/badge/License-MIT-F4E4D1?style=for-the-badge&labelColor=635B53)](LICENSE)

</div>

## Why Tracker?

A bank statement misses cash purchases. A payment history tells you what you paid, but leaves you to work out what you can still spend. Tracker brings those purchases into one monthly budget and shows which categories are using it up.

<a id="screens"></a>

## Inside the app

| Monthly budget | Daily spending | Category breakdown |
| :---: | :---: | :---: |
| [![Home showing the remaining budget](docs/images/home.png)](docs/images/home.png) | [![December expense calendar](docs/images/calendar.png)](docs/images/calendar.png) | [![Expenses by category](docs/images/analytics.png)](docs/images/analytics.png) |

<sub>Tap a screen to enlarge. Web previews of the React Native components use sample transactions.</sub>

<a id="flow"></a>

## How a quick entry becomes an expense

Double-shake your phone with the shortcut enabled to open Quick Log. Choose a category or let Tracker check the merchant and note. Entries it can’t classify wait for your review.

```mermaid
flowchart TD
    A["Quick Log"] --> B{"Category selected or matched?"}
    B -->|Yes| C["Save expense"]
    B -->|No| D["Pending review"]
    D -->|Choose category| C
    D -->|Dismiss| E["Leave out of totals"]
    C --> F["Refresh budget, calendar and charts"]
    classDef coffee fill:#5C3A21,color:#FFF8EF,stroke:#5C3A21
    classDef cream fill:#F4F1EC,color:#181411,stroke:#E2DDD4
    classDef sand fill:#F4E4D1,color:#5C3A21,stroke:#EDD0AB
    class A,F coffee
    class C,E cream
    class B,D sand
```

<details>
<summary><b>Try an example · Where does a ₹180 café payment go?</b></summary>

Enter ₹180 with the note `coffee`. If Tracker matches **Food**, it saves the expense and reduces your remaining budget by ₹180. An unfamiliar note with no match stays in **Pending** until you approve or dismiss it.

</details>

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

What would make it easier to track your daily spending?

[![Suggest a feature](https://img.shields.io/badge/Suggest_a_feature-5C3A21?style=for-the-badge&logo=github&logoColor=FFF8EF)](https://github.com/Aryan1396/trackexpenses/issues/new?title=Feature%20request%3A%20)
[![Report a bug](https://img.shields.io/badge/Report_a_bug-F4E4D1?style=for-the-badge)](https://github.com/Aryan1396/trackexpenses/issues/new?title=Bug%3A%20)

[![Last commit](https://img.shields.io/github/last-commit/Aryan1396/trackexpenses?label=Last%20update&color=5C3A21&labelColor=635B53)](https://github.com/Aryan1396/trackexpenses/commits/HEAD/)
[![GitHub stars](https://img.shields.io/github/stars/Aryan1396/trackexpenses?label=Stars&color=5C3A21&labelColor=635B53)](https://github.com/Aryan1396/trackexpenses/stargazers)

[More projects](https://github.com/Aryan1396?tab=repositories) · [Back to top ↑](#top)

</div>
