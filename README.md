# memowrite

## Prerequisites

- [Node.js](https://nodejs.org/) 18+
- [Rust](https://rustup.rs/) (stable)
- macOS: Xcode Command Line Tools (`xcode-select --install`)

## Install

```bash
cd memowrite
npm install
```

## Run (development)

```bash
npm run tauri dev
```

This starts the Vite frontend and opens the native memowrite window.

## Build a release app

```bash
npm run tauri build
```

The macOS `.app` / `.dmg` will be under `src-tauri/target/release/bundle/`.

## Data location

Projects are stored as files under the Tauri app data directory, e.g.:

`~/Library/Application Support/com.twosodium.memowrite/memowrite/`

Each project has:

- `project.json` — chapter metadata, linked objects
- `chapters/*.md` — novel text
- `wiki/{characters,places,events,items,concepts,themes}/*.json`
- `assets/` — attached images

## Markdown extras

| Syntax | Meaning |
|--------|---------|
| `[[Name]]` / `[[Name\|label]]` | Link to a wiki entry (also `[[kind:Name]]`) |
| `[note-{id}]` | Chapter note reference |
| `[[note: …]]` | Legacy inline note |
| `[[cite: …]]` | Inline citation |
| `:::align-center` … `:::` | Text alignment (`left` / `center` / `right` / `justify`) |
| `:::header` … `:::` | Header block |
| `:::footer` … `:::` | Footer block |
