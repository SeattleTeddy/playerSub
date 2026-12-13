- Managing the substitutions of 11 kids for 7 positions was harder than I thought.
- This webapp helps: https://seattleteddy.github.io/playerSub/
- ![image](https://github.com/user-attachments/assets/b89b670b-286b-4a83-99fa-ebe4348173c3)

- [GitHub Repository](https://github.com/SeattleTeddy/playerSub)

## Run PlayerSub

Open `index.html` in a browser. The app needs no build step. Select the starting players, start the game clock, then use each player's button to move them on or off the field. The list puts players with the least playing time first. Select a name to edit it or leave it blank to remove that player.

Games are saved in the current browser. The clock keeps running across reloads until you pause it. Resetting the clock keeps the roster and puts everyone on the bench. Deleting saved data returns to the sample team.

## Run the browser tests

Install Node.js 20 or later and Python 3. From the repository root, run

```sh
npm ci
npx playwright install --only-shell chromium
npm test
```

Playwright starts a temporary Python HTTP server on `127.0.0.1:4173`. Each test gets isolated browser storage and a controlled clock, so a full match can run in seconds. The suite covers substitutions, sorting, roster edits, pauses, reloads, reset controls, storage failures, keyboard focus and narrow screens.

By default the suite runs Chromium at desktop and phone sizes. Use `npm test -- --project=phone` for just the phone layout. To repeat both layouts with WebKit in a POSIX shell, run

```sh
npx playwright install webkit
PLAYWRIGHT_BROWSER=webkit npm test
```

On Linux, add `--with-deps` to the browser install command if system libraries are missing. The GitHub Actions workflow runs both browsers for pull requests and pushes to `main`.
