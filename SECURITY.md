# Security

## Report a vulnerability

Please do not open a public issue for a security problem. Use GitHub's private vulnerability reporting:

1. Open the [Security tab](https://github.com/yasiraj/obscura-layman/security) of this repository.
2. Choose **Report a vulnerability**.
3. Describe the problem, the steps to reproduce it, and the version or commit you used.

Do not include personal data or a workspace backup that contains private notes.

There is no guaranteed response time.

## Supported versions

Fixes go into the latest release and the default branch. Older releases are not updated.

## What the app does with data

The app has no accounts and no backend. Workspaces are kept in local storage on your device and leave it only when you export a file. Useful reports include:

- a crafted backup file that runs code or bypasses validation
- script injection through notes, names or other text fields
- the Mac app loading remote content or reaching files the user did not choose
- a vulnerable dependency that affects the built app

The Mac download is ad-hoc signed and not notarized. This is a known limitation, explained in the [README](README.md#mac-app).
