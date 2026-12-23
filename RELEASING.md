# Releasing

The version lives in one place logically and four files physically:
`package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` and the
app's entry in `src-tauri/Cargo.lock`. `scripts/version.mjs` keeps them in
step; never edit them by hand.

## Cutting a release

1. Everything you want in the release is merged to `main`.
2. Pick the version (`MAJOR.MINOR.PATCH`, or `X.Y.Z-beta.N` for a prerelease):
   - a bug fix alone: PATCH (`0.1.0` → `0.1.1`)
   - new features, compatible: MINOR (`0.1.1` → `0.2.0`)
   - breaking changes: MAJOR (`0.2.0` → `1.0.0`)
3. On `main`, bump and commit:

   ```bash
   node scripts/version.mjs 0.2.0
   git commit -am "chore(release): v0.2.0"
   ```

4. Tag and push both:

   ```bash
   git tag v0.2.0
   git push origin main --tags
   ```

The tag is the trigger. `Release` (`.github/workflows/release.yml`) builds the
production installers for Windows, Linux and macOS, uploads them to a draft
GitHub Release, and publishes it once every platform finishes:

- Windows: `.msi` and `.exe` (NSIS) installers
- Linux: `.deb`, `.rpm` and `.AppImage`
- macOS: `.dmg` and `.app.tar.gz` for Apple Silicon and Intel

`CI` (`.github/workflows/ci.yml`) runs the frontend and Rust suites on every
pull request and on pushes to `main`.

## Where the notes come from

Each pull request carries a Release notes section (the PR template). Write
what a user of the app would notice there; the release's notes are assembled
from the merged PRs since the previous tag.
