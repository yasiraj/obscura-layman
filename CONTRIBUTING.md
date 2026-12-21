# Contributing

Bug reports, fixes and small improvements are welcome. For a larger change, open an issue first so the approach can be agreed before you write it.

## Set up

Use Node.js 24.

```sh
npm ci
npm run dev
```

The recordings are not in git. The app builds without them, but the browser tests need them. See [Recordings](README.md#recordings).

## Before opening a pull request

```sh
npm run format
npm run build
npm test
```

- `npm run format` rewrites files with Prettier. Commit only the changes related to your work.
- For interface changes, also run `npm run test:browser` if you have desktop Chrome and the recordings. Include a screenshot in the pull request.
- Add or update a test when you change behavior.
- Say what you tested, and what you could not test.

## Scope

- Keep the scenario fictional. Do not add real vessels, people, incidents, live feeds or connections to real equipment.
- The built app must keep working offline from a single HTML file, with no account or server.
- Do not commit recordings, build output, personal data or secrets.
- Only add images, data, fonts or code that may be redistributed. Record their source and license in [docs/credits.txt](docs/credits.txt).

Contributions are made under the project's [MIT License](LICENSE).

Report security problems privately, as described in [SECURITY.md](SECURITY.md).
