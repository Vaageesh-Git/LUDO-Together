# Ludo Together

A simple Ludo game for families, made by Vaageesh. It includes a responsive web app, online rooms, pass and play, and native iOS and Android app projects.

## Run locally

Install Node.js 20 or later, then:

```sh
npm start
```

Open http://localhost:3000. No npm install is required for the server. Set `PORT` to change the port. To try a room on another device on the same Wi-Fi, open the computer's LAN address with port 3000 on both devices. Share links from that address.

## Android APK for local testing

Connect the Mac and phone to the same Wi-Fi. Start the server in one terminal with `npm run dev` for the development dice console or `npm start` for normal play.

In another terminal, run these commands from the project folder.

```sh
npm run android:local
cd android
./gradlew :app:assembleDebug
```

The local command selects a Mac network address and writes it into the debug build only. To choose the address yourself, run `npm run android:local -- http://192.168.1.20:3000` with your Mac's address. Rebuild if the address changes.

The APK is at `android/app/build/outputs/apk/debug/app-debug.apk` from the project root. Copy it to the phone and install it. Android may ask you to allow installation from the app you use to open the file.

The first build needs Java 17, Android SDK 35 and an internet connection to download Gradle and build dependencies. Keep the Mac server running while playing.

## Development dice console

Run `npm run dev` and open `http://localhost:3000/?dev=1` in your browser. Expand **Development dice console** to set the relative weight of each face from 0 to 100. The percentages update as you edit. Select a quick preset to give one number a 100% chance or restore equal chances. Select **Save chances** to apply the settings.

The console requires both the development server and the `dev=1` URL parameter. Normal app links and the Android app open without that parameter.

In pass and play, the settings apply on that device. In an online room, the host can change the weights for the room and every player receives the same server generated roll. The console is available only when the server is started in development mode with `npm run dev`. The normal `npm start` command uses equal chances.

Online rolls use Node.js `crypto.randomInt`. Pass and play uses the browser's `crypto.getRandomValues` with rejection sampling to avoid modulo bias. With equal weights, each face has a one in six chance.

Pieces animate along the board one square at a time. Captured pieces return to their starting area with an animation. Dice also animate when rolled. Devices requesting reduced motion skip these animations.

## Play online

1. Deploy this folder to a Node.js hosting service with a public HTTPS address and run `npm start`.
2. Set `PUBLIC_URL` to the public origin, such as `https://ludo.example.com`, if your host needs a canonical share address. Otherwise the app uses the address in the browser.
3. Open the public address, enter a name and select **Create room**. Share the invite link with up to three other people. They enter their names and join. The host selects **Start game**.

A shared link opens the game in the recipient's browser. People using the mobile app can also enter the room code. Online rooms require a running server. Rooms are kept in server memory and end if the server restarts. Run one server instance for this version; multi-instance hosting and durable room storage would require a shared data service.

## iOS

Open `ios/LudoTogether.xcodeproj` in Xcode. The default address is `http://localhost:3000` for the iOS simulator. Start the server locally first. For a physical device or distribution, deploy the server and configure its HTTPS address:

```sh
npm run native:configure -- https://ludo.example.com
```

Choose your Apple development team in Signing & Capabilities, select a device or simulator, and run. The project targets iOS 16 and later. For App Store distribution, use Xcode's archive and distribution workflow with your developer account.

## Android

Open the `android` folder in Android Studio. Install the Android SDK 35 and use a compatible Gradle installation (the project uses Android Gradle Plugin 8.7.3). The default address is `http://10.0.2.2:3000` for the Android emulator. Start the server locally first. For a physical device or release, configure the deployed HTTPS origin using the same command above. Sync the project and run on a device or emulator. For distribution, generate a signed app bundle in Android Studio.

The iOS app uses SwiftUI and WKWebView. The Android app uses Java and Android WebView. Both load the responsive HTML, CSS and JavaScript game and provide the device share sheet. The project does not use React Native. Configure the public URL before making release builds. The configuration command updates both native projects.

Invitations use the website URL with the room code included. On a phone, open the link and tap **Open in Ludo Together** to join in the installed app. Browser joining and manual room codes remain available. After a game ends, players stay in the room and the host can select **Play again**.

## Game rules

Roll a 6 to bring a piece out. Tap a highlighted piece on the board. Landing on an opponent sends it back unless the square is safe. Rolling a 6, capturing, or reaching home gives another roll. An exact roll is needed to reach home. The first player to bring all four pieces home wins.

The game supports two to four players. Each player has 20 seconds to roll and 20 seconds to move after rolling. If time runs out, the turn passes automatically. Pass and play uses the same timer without an online room. After the web app has been opened over HTTPS, its installed web version can also load its saved app shell offline.

In an online game, leaving removes the player's pieces. The remaining players continue if at least two are still playing. With one player left, the game ends and displays a notice. A player who stops responding is removed after about 20 seconds during a game.

The first visit asks for a player name and saves it on the device. The app also saves the room seat on that device. Opening the same room link or reopening the app restores the current board while the server still holds the seat. If the seat has expired or the server has restarted, that seat cannot be restored.

## Project layout

- `server.js`: room service and live updates
- `public/game.js`: shared game rules
- `public/app.js`: board, controls and room interface
- `public/motion.js`: piece movement animations
- `public/dice.js`: weighted dice selection and browser random draws
- `ios/` and `android/`: native app projects
- `scripts/configure-native.js`: public address configuration

Made by Vaageesh.
