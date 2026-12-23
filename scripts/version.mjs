#!/usr/bin/env node
// One version, kept in four files: package.json, src-tauri/tauri.conf.json,
// src-tauri/Cargo.toml and src-tauri/Cargo.lock (the app's own package entry).
//
//   node scripts/version.mjs             print the current version
//   node scripts/version.mjs 0.2.0       set it everywhere
//
// Release: bump, commit "chore(release): vX.Y.Z", tag vX.Y.Z, push main and
// the tag. The tag workflow builds the installers and publishes the release.
import { readFileSync, writeFileSync } from 'node:fs'

const files = {
  pkg: 'package.json',
  tauri: 'src-tauri/tauri.conf.json',
  cargo: 'src-tauri/Cargo.toml',
  lock: 'src-tauri/Cargo.lock',
}

const read = (f) => readFileSync(f, 'utf8')

function current() {
  return JSON.parse(read(files.pkg)).version
}

export function setVersion(v) {
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(v)) {
    throw new Error(`not a version: ${v} (expected MAJOR.MINOR.PATCH)`)
  }
  // JSON files: rewrite only the top-level version line.
  const pkg = read(files.pkg).replace(/("version":\s*")[^"]+(")/, `$1${v}$2`)
  writeFileSync(files.pkg, pkg)
  const tauri = read(files.tauri).replace(/("version":\s*")[^"]+(")/, `$1${v}$2`)
  writeFileSync(files.tauri, tauri)
  // Cargo.toml: the [package] version is the first bare `version =` line.
  const cargo = read(files.cargo).replace(/^(version\s*=\s*")[^"]+(")/m, `$1${v}$2`)
  writeFileSync(files.cargo, cargo)
  // Cargo.lock: only the entry for this package (the one right under its name).
  const lock = read(files.lock).replace(
    /(name = "app"\nversion = ")[^"]+(")/, `$1${v}$2`)
  writeFileSync(files.lock, lock)
}

const wanted = process.argv[2]
if (wanted) {
  setVersion(wanted)
  console.log(`version set to ${wanted} in ${Object.values(files).join(', ')}`)
} else {
  console.log(current())
}
