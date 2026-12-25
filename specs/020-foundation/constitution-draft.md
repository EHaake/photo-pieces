# Project rules (draft of the new CLAUDE.md)

> Proposed with spec 020. On approval it replaces `CLAUDE.md` as the
> spec's first commit. Until then the current `CLAUDE.md` is in force.

## Why this site exists

A virtual installation for the photographer's work. `VISION.md` is his
statement and wins over this file. **The test for every decision:** does it
draw the visitor deeper into the work and the way of seeing behind it, or
is it what a blog or a gallery would do by default?

## The site

- **Static.** Astro, TypeScript, no server and no database, on Cloudflare.
- **Plain Markdown, written in Obsidian.** No MDX. Anything special is a
  block (`::name` or `:::name`). A piece opened in Obsidian gives a good
  sense of its layout and flow; only interaction, motion and typography
  may differ.
- **Code here, content elsewhere.** Words live in the content repository,
  photos in object storage. This repository holds only test content.
- **Words we use.** A _piece_ is a photograph, a journal entry or a place.
  "Piece" never appears in an address or a menu. A gallery is a curated
  set and is secondary.
- **The look comes from an approved sketch,** never from a template.

## Blocks and studies

- Blocks are a closed set: how a photo sits on the page. An unknown block
  fails the build.
- A _study_ is an interactive visualization inside a piece, shared or made
  for one piece. All studies use one mechanism and live in `src/studies/`.
- Every study declares what it needs, works by touch and keyboard, has a
  still version, loads only where used, and adds no outside library unless
  its spec names one.
- **The page scrolls normally.** Scrolling moves the page. It never holds the
  page in place while a photo changes.
- A study made for one piece becomes shared when a second piece wants it.

## Photos

- **Location is never read, never uploaded, never published.** Three
  separate checks hold this: the reader, the publish command and a scan of
  the built site. Each has a test that proves it can fail.
- Capture times are shown in the place's time zone.
- A name starting with an underscore is private. Drafts hide their photos.

## Testing

- A mistake in content fails the build, naming the file. It never ships an
  empty or partial page.
- Code that decides something has a test, and the test must be able to fail
  for the reason its name gives.
- Never weaken, skip or delete a test to make it pass. Flag it and ask.
- A task is done when `sh scripts/verify.sh` is green and its actual output
  has been reported.

## Dependencies

Prefer what Astro and the browser already do. A new package is named and
justified in the plan before it is added.

## How work happens

- **Sketch, then spec, then build.** New design work starts as sketches the
  photographer reacts to. The approved sketch is the reference; the spec
  adds only what a sketch can't show.
- **Keep specs broad.** A follow-up on the same surface joins the spec that
  is already changing it.
- **The photographer is the product owner.** He approves specs, tries the
  site at each pause, and decides product questions. He isn't asked for
  technical sign-off.
- **One review at the end of each phase,** plus the plan's sign-off and a
  sweep before merging. A single task gets its own review only where a
  mistake would be expensive to undo.
- **Everything he reads is in plain language.**

The model policy, git conventions, commit rules and collaboration workflow
move unchanged from the current `CLAUDE.md` into `docs/process.md`, which
this file imports so that every session still reads them. Where the two
differ on reviews, this file wins.
