# Rust Bot

A Discord bot for the game Rust, with tools for the Marvin voice assistant. It is being built in steps, and this is step 1: getting live data out of Rust+.

## How it works

1. You keep the official Rust+ web app (app.playrust.com) open in Chrome.
2. The extension reads the messages the web app receives and passes them to the bot.
3. The bot keeps the latest state and shows it on a status page.

The extension only reads. It opens no connection to Rust+, sends nothing into the game, and never passes your player token or sign-in to the bot. Live data stops when the web app is closed.

This project is not affiliated with Facepunch. They have not published rules for tools like this, so use it at your own risk.

## Run the bot

You need Node.js 22.18 or newer.

```sh
npm install
cp .env.example .env    # then set RELAY_KEY, as described in the file
npm start
```

Open http://127.0.0.1:8790 and enter the relay key. To see made-up data, run `npm run sample` in a second terminal.

## Install the extension

1. Run `npm run build`.
2. In Chrome, open `chrome://extensions` and turn on Developer mode.
3. Choose **Load unpacked** and pick the `dist/extension` folder.
4. Click the extension, enter the bot address and relay key, and save. Chrome asks for permission to reach that address.
5. Open or refresh the Rust+ web app and pick your server. The extension popup shows what it has received.

If the bot runs on another machine, use an `https://` address. Over plain `http://` the relay key and your team's positions can be read on the network.

## Checks

```sh
npm run typecheck
npm test
npm run test:browser    # needs Chrome and openssl
```

The tests use made-up data and never contact Facepunch.

## Credits

The message format comes from [liamcottle/rustplus.js](https://github.com/liamcottle/rustplus.js) (MIT).
