# Live testing on an emulated phone

Runs a checkout against the live game in a phone-emulated Chromium, with no owner involved. It
uses the `run-linux` skill (`~/.agents/skills/run-linux`, repo `jackinabox86/agent-config`), which
owns the browser, the saved game login and the full action list. Linux only (omaserver).

## Steps

```bash
# In the checkout
pnpm install && pnpm run build            # → .output/chrome-mv3/

# In ~/.agents/skills/run-linux. Name the session after the checkout directory.
node scripts/start.mjs /absolute/path/to/checkout --session <name> --device "iPhone 17"
node scripts/act.mjs wait-text apxm-overlay Live --session <name>     # socket is up
node scripts/act.mjs tap 'apxm-overlay nav button:has-text("BASE")' --session <name>
node scripts/act.mjs wait-text 'apxm-overlay main' ago --session <name>   # bases have loaded
node scripts/act.mjs text 'apxm-overlay main' --session <name>
node scripts/act.mjs screenshot /absolute/path.png --session <name>
node scripts/act.mjs console 50 APXM --session <name>
node scripts/close.mjs --session <name>
```

After a rebuild: `node scripts/act.mjs reload-extension --session <name>`. For APXM's startup
diagnostics: `act.mjs open-game 'https://apex.prosperousuniverse.com/?apxm_debug'`.

`apxm-overlay` is APXM; `#container` is the game underneath. To give a base live burn and
production data without changing anything, open a `BS` card that already exists:

```bash
act tap 'apxm-overlay header button:text-is("APEX")'
act tap '#container h2:text-is("Buffer")'
act tap '#container li:has-text("BS ZV-194A")'
act tap 'apxm-overlay button:has-text("Show APXM")'
act tap 'apxm-overlay nav button:has-text("BASE")'
```

(`act` stands for `node scripts/act.mjs ... --session <name>`.) That base's BURN changes from `?`
to a number of days.

## Do not tap

This is the owner's real company. These change it, so stop before them and ask the owner:

- **EXECUTE**, then **ACT**, on BURNACT, REPAIRACT and an agent stage (AGT), and **MARK DONE**:
  buys, transfers and channel posts. **PREVIEW** is safe; it only lists the steps.
- In the game itself: anything that creates, sends, buys, sells, transfers or deletes.

The owner allows **↻** in the header and on base rows. A refresh adds cards to the
owner's Buffer stack and removes them when it ends. Compare the stack before and after a
test, and remove only cards the test made.

## What emulation does not show

The emulated phone is Chromium with a phone's viewport, touch, pointer type and user agent. It
serves the game's real mobile layout, but:

|                   | Emulation                                                                              | Real phone                                                                |
| ----------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Engine            | Chromium                                                                               | iOS Orion: WebKit. Android Firefox: Gecko                                 |
| Build             | Chrome MV3 (`pnpm run build`)                                                          | Firefox MV2 (`build:firefox`)                                             |
| Startup           | Inline proxy refused by CSP; `ws-interceptor.js` and the main-world restorer take over | Inline proxy expected to install                                          |
| Focus             | Off-screen and hidden inputs behave as Chromium does                                   | WebKit refuses focus and key events on them (see `mobile-integration.md`) |
| Keyboard and bars | None; viewport never resizes                                                           | On-screen keyboard and browser bars resize it                             |
| Lifecycle         | Tab stays active                                                                       | Backgrounding suspends the tab and drops the socket                       |
| Install           | Unpacked folder                                                                        | AMO listing or a signed package                                           |

So a pass here covers layout, data, navigation and logic. Before a release, check on a real phone:
first load after install, any step that types into a game form, and returning from the background.
