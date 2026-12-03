# Magic Wormhole for Raycast

![Raycast search for "wormhole" listing the Magic Wormhole commands: Quick Send Finder Selection, Wormhole Transfers, Send Files, Receive Files and Cancel All Transfers](media/raycast-commands.png)

Send and receive files and folders with [Magic Wormhole](https://magic-wormhole.readthedocs.io/) from Raycast.

> [!NOTE]
> This is an independent project. It is not affiliated with, endorsed by or maintained by the [Magic Wormhole](https://github.com/magic-wormhole/magic-wormhole) project or its developers. It only runs the `wormhole` command you install yourself.

Magic Wormhole sends files between two computers. The sender gets a short code such as `7-crossover-clockwork`. The receiver enters that code and the file comes across, encrypted end to end. Neither person needs an account, and the two computers don't need to be on the same network.

This is the Raycast version of the [Send via Magic Wormhole Finder Quick Action](https://github.com/movermeyer/magic_wormhole_macos_quick_action). Instead of a terminal window, the code and the transfer's progress appear in Raycast, and transfers keep going in the background until they finish or give up (see **Give Up After**).

## Install

This extension isn't in the Raycast Store. You install it from a copy of this repository as a development extension, and it stays in Raycast after that, including after restarts.

You need:

- macOS and [Raycast](https://www.raycast.com/)
- Magic Wormhole: `brew install magic-wormhole`
- [Node.js](https://nodejs.org/) 26, the version in [`.nvmrc`](.nvmrc). With [nvm](https://github.com/nvm-sh/nvm), run `nvm install` in this folder.

Then:

```sh
git clone https://github.com/movermeyer/magic_wormhole_raycast.git
cd magic_wormhole_raycast
npm ci
npm run dev
```

Wait for `built extension successfully`, then press Ctrl+C. The commands are now in Raycast: search for **Send Files** or **Wormhole Transfers**.

To update, pull the latest changes and run `npm ci` and `npm run dev` again.

The extension looks for `wormhole` in `/opt/homebrew/bin`, `/usr/local/bin` and `~/.local/bin`. Set **wormhole Path** in the preferences if it's somewhere else.

## Uninstall

1. Run **Cancel All Transfers** if any transfers are still running. Transfers run outside Raycast, so uninstalling doesn't stop them.
2. In Raycast, select any of the extension's commands, open the actions with ⌘K and choose **Uninstall Extension**. You can also do this in Raycast's Settings, under Extensions.

Uninstalling removes the extension and its transfer history. Received files stay in your download folder.

## Commands

| Command                         | What it does                                                                                                                                                                                         |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Send Files**                  | Pick files or folders to send. It starts with whatever is selected in Finder. Shows the code (and copies it), then the transfer's progress.                                                          |
| **Quick Send Finder Selection** | Sends what's selected in Finder without asking anything, copies the code (with several items, one line per item: `name: code`) and opens the transfer's page, or a list of the transfers it started. |
| **Receive Files**               | Enter a code to receive a file, folder or text message. Fills in a code from the clipboard if there is one. The code can also be given as the command's argument, to start straight away.            |
| **Wormhole Transfers**          | Current and past transfers: copy codes, follow progress, cancel, reveal received files, send again.                                                                                                  |
| **Cancel All Transfers**        | Cancel every transfer that's still running, after asking.                                                                                                                                            |

`wormhole send` sends one thing at a time, so when you send several items each gets its own code, as in the Quick Action. A folder is sent as one item.

Transfers run on their own, outside Raycast: you can close Raycast while a sender waits for the receiver, and a notification says when the transfer finishes or gives up.

A send gives up if nobody enters its code within 5 minutes, and a receive if the sender doesn't connect within 5 minutes; change this with **Give Up After**. Once data starts to flow, the transfer runs until it's done, however long that takes. Time spent compressing a folder before the code appears doesn't count.

Received items go to the download folder (`~/Downloads` unless you change it). If something there already has the same name, the new item gets a number, such as `photo 2.jpg`; nothing is replaced.

## Preferences

| Preference       | Default       |                                                                                   |
| ---------------- | ------------- | --------------------------------------------------------------------------------- |
| Download Folder  | `~/Downloads` | Where received items are saved.                                                   |
| Clipboard        | on            | Copy the code as soon as a send starts.                                           |
| Notifications    | on            | Show a notification when a transfer finishes or fails.                            |
| Give Up After    | 5 minutes     | How long to wait for the receiver or sender to connect.                           |
| wormhole Options |               | Options before `send` or `receive`, such as `--relay-url` and `--transit-helper`. |
| Send Options     |               | Options after `send`, such as `--code-length 3`. Not `--verify` or `--text`.      |
| Receive Options  |               | Options after `receive`. Not `--verify` or `--output-file`.                       |
| wormhole Path    |               | Where the `wormhole` program is.                                                  |

The options are split into arguments the way a shell splits them, with quotes and backslashes, but no shell runs them: nothing in them is expanded. For example, to use your own servers, set **wormhole Options** to `--relay-url ws://example.com:4000/v1 --transit-helper tcp:example.com:4001`. The sender and the receiver must use the same mailbox server.

## How it works

Each transfer runs `wormhole` through a small shell script, [`assets/transfer.sh`](assets/transfer.sh), started as a detached process so it doesn't depend on Raycast. The script records `wormhole`'s exit status, moves a received item from a hidden staging folder into the download folder under a free name, and shows the notification. Raycast reads each transfer's state (code, progress, result) back from the files that `wormhole` and the script write to the extension's support folder.

The QR code is the one `wormhole send --qr` prints, read back from its output and drawn as an image, so it is exactly the code `wormhole` makes (`wormhole-transfer:<code>`).

Arguments are passed to `wormhole` as a list, never through a shell command line, and items and codes come after `--`, so file names can't be read as options. File names and messages from the sender, and error messages, are escaped before Raycast shows them.

## Development

You need [Node.js](https://nodejs.org/) 26 (the version in [`.nvmrc`](.nvmrc); Raycast runs extensions on Node.js 26) and [uv](https://docs.astral.sh/uv/), which runs the linters that come as Python packages.

```sh
npm install        # also installs the git hooks
npm run dev        # run the extension in Raycast
npm run check      # every linter, then the unit tests
npm run test:integration  # real transfers, through servers started on 127.0.0.1
```

`npm run dev` and `npm run build` generate `raycast-env.d.ts`, the types for the preferences and command arguments, from `package.json`. Run one of them before `npm run check` in a new clone.

The integration tests start their own Magic Wormhole mailbox server and transit relay, listening on 127.0.0.1 only, and fail if a transfer doesn't go through them: they never use the public servers. `npm run test:integration` runs them with pinned versions of `wormhole` and both servers, from [`tools/wormhole`](tools/wormhole).

The code that runs transfers is in [`src/lib/core`](src/lib/core). It doesn't use the Raycast API, so Node.js runs its tests directly from the TypeScript source with its built-in test runner. [`src/lib/raycast.ts`](src/lib/raycast.ts) connects it to Raycast's preferences and folders.

### Checks

| Check                                                                                                                                                                                                                                             | Command                                 | Runs                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | -------------------- |
| TypeScript, strict                                                                                                                                                                                                                                | `npm run typecheck`                     | pre-commit, CI       |
| ESLint: Raycast's rules, typescript-eslint strict and stylistic (type-checked), [regexp](https://ota-meshi.github.io/eslint-plugin-regexp/) (including slow-regex checks), [security](https://github.com/eslint-community/eslint-plugin-security) | `npm run lint:eslint`                   | pre-commit, CI       |
| Prettier                                                                                                                                                                                                                                          | `npm run lint:format`                   | pre-commit, CI       |
| markdownlint                                                                                                                                                                                                                                      | `npm run lint:markdown`                 | pre-commit, CI       |
| ShellCheck, every check                                                                                                                                                                                                                           | `npm run lint:shell`                    | pre-commit, CI       |
| actionlint and [zizmor](https://docs.zizmor.sh/) for the workflows                                                                                                                                                                                | `npm run lint:actions`                  | pre-commit, CI       |
| lockfile-lint: every package from the npm registry, over HTTPS, with an integrity hash                                                                                                                                                            | `npm run lint:lockfile`                 | pre-commit, CI       |
| Unit tests                                                                                                                                                                                                                                        | `npm test`                              | pre-commit, CI       |
| Integration tests                                                                                                                                                                                                                                 | `npm run test:integration`              | CI                   |
| `npm audit` and `npm audit signatures`                                                                                                                                                                                                            | `npm run audit`                         | pre-push, CI, weekly |
| Raycast build and `ray lint`                                                                                                                                                                                                                      | `npm run build`, `npm run lint:raycast` | pre-push (build), CI |
| CodeQL (`security-extended`) for TypeScript and the workflows                                                                                                                                                                                     |                                         | CI, weekly           |

### Dependencies

Every dependency is pinned to an exact version:

- npm packages in `package.json` (`save-exact` in [`.npmrc`](.npmrc)) and the whole tree in `package-lock.json`.
- The Python-packaged tools in [`tools/`](tools), with hashes. Change a `requirements.in`, then run `npm run tools:compile`.
- GitHub Actions by commit SHA. Node.js in `.nvmrc`, and uv in the workflow.

[Dependabot](.github/dependabot.yml) proposes updates weekly for all of them, a week after each release.

`.npmrc` also makes npm refuse to install with the wrong Node.js version, and fail if any dependency has an install script that isn't listed in `allowScripts` in `package.json`. The only one, esbuild's, is turned off: esbuild works without it.

## License

MIT. See [LICENSE](LICENSE).
