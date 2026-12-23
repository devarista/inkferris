<!-- The title becomes the release note line: keep it in conventional-commit form. -->

## What changed

<!-- Two or three sentences, written for someone using the app. -->

## Why

<!-- The problem or request behind it. -->

## Release notes

<!-- What a user of Inkferris would notice. These lines end up in the release. -->
-

## Checklist

- [ ] `npx tsc --noEmit` and `npm test` pass
- [ ] `cargo test` and `cargo clippy -- -D warnings` pass in `src-tauri/`
- [ ] Version untouched (versions change only in a release commit)
