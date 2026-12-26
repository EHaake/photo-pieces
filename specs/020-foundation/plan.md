# Plan: Foundation

**Status**: Revised after the sign-off review's four blocking findings.
**Written against**: `main` at e0c080b and `019-the-image-page-refined` at
38fe005.

## Shape

One content library, plain Node modules in `src/library/`, does everything
that decides something: which files are photographs, what is wrong with an
entry, what a photo's details are. Two callers use it, the site's build and
the publish command, so "checks everything the build would check" is true
because it is the same code.

    src/library/     content rules, photo details, colours, time, blocks
    src/pages/       three plain pages, the photo index, 404
    tools/pp/        the command: setup, check, publish, fetch
    tools/content/   what a new content repository starts with
    scripts/         verify.sh, check-no-gps.mjs, fetch-content.mjs
    tests/content/   test content, generated photos only
    archive/         the old docs and specs, for reading

## Clearing out

- Everything of the template and of specs 001–018 leaves the tree: `src/`,
  `public/`, the root tests, the Obsidian plugin and vault, the template's
  workflows and issue forms, `LICENSE` (the template's).
- `DECISIONS.md`, `ROADMAP.md`, `AUTHORING.md`, `CHANGELOG.md`,
  `CONTRIBUTING.md`, `README.md`, `design/` and the old specs move to
  `archive/`. Short new `README.md`, `DECISIONS.md` and `ROADMAP.md` begin.
- The archive tag must exist on GitHub before this branch merges. Cloud
  sessions can't push tags (refused, 403), so it is one of the
  photographer's steps. Nothing is lost meanwhile, since `main` is untouched
  until the merge. The old site was built from that commit on 2026-12-25:
  exit 0.
- The plugin that phase 2 needs lives on the 019 branch, which is kept.

## Where the content is

`PP_CONTENT` names the content folder. `src/library/where.mjs` resolves it:
the variable, else the folder in the command's settings file, else
`tests/content`. A deployed build sets `PP_REQUIRE_CONTENT=1`, and then a
missing folder fails rather than publishing test content. The build prints
which content it used.

The folder is outside the project, so `astro.config.mjs` gives Vite an alias
`@content` and allows reading it. A small Vite plugin generates the module
`virtual:photos`, which imports only the photos in `publicIndex()`, and
Astro's own image pipeline makes every size. A plain file glob would import
hidden photos too, and Astro can leave an imported original in the output.
Entries load through Astro's `glob()` loader, given the exact list of
published files so a draft's body never enters the build, with
`deferRender: true`: without it
a failed block is logged and an empty page ships
(withastro/astro#18054).

## The library

- **`names.mjs`**: ids, slugs, private names. An id is
  `<entry>/<name>` or `<name>`, as on the 019 branch, and the page address
  is `/photographs/<id>/`. Ported: `isPrivateRaster`, `privateRole`,
  `lettersOff`, the near-miss rule for places, `withoutBlankFields`.
- **`schema.mjs`**: the frontmatter of an entry, a photo's note, a place and
  a gallery, in `astro/zod`, used by Astro's collections and by the command.
  A place must have a valid `timezone`. An unknown field in a note is
  reported as a note, not an error, because Obsidian adds its own.
- **`blocks.mjs`**: the Markdown step. A plain image becomes a link to its
  photograph's page. Any `::name` or `:::name` fails, naming the file and
  line, since this spec has no blocks. A `:word` in prose stays text.
- **`exif.mjs`**: ported, with one change: capture time is read as the text
  in the file and its recorded offset, never as a `Date`, so the machine's
  own zone can't leak in.
- **`time.mjs`**: turns that into the place's local time with `Intl`. No
  package. Order: the note's `time:` wins and is local to the place (text only, since
  YAML would read a full timestamp as UTC); then
  file time plus offset plus place zone, converted; otherwise the camera's
  time as written, with a note saying what is missing.
- **`colours.mjs`**: five colours with their shares, by k-means in OKLab on
  a 64px copy, seeded by a fixed rule so a build is repeatable.
- **Three location checks.** The reader keeps `gps: false` and an allowlist
  of tags; the command refuses to upload; a scan covers every built image,
  EXIF and XMP, WebP and AVIF included. The build also deletes originals
  that no page uses, and fails if any built file matches a hidden photo's
  fingerprint.
- **`gps.mjs`**: finds a location in EXIF or XMP, and removes it in place
  from a JPEG. Same file length, no re-encoding, image data untouched. Other
  formats are refused with advice to export again without location. It
  reports only that a location is there, never what it is. A place name
  typed into a file's caption fields is not coordinates and isn't treated
  as one; nothing publishes those fields either.
- **`library.mjs`**: `readLibrary(dir)` returns photos, entries, places,
  `problems` and `notes`. `publicIndex()` is the only way pages and
  `/photos.json` get photos, and it drops drafts and private files.

A photo whose entry is a draft is hidden, as is one whose own note says
`draft: true`. A published entry that shows a hidden photo is a problem.

## The command

`npm run pp -- <word>` in this repository, or `pp <word>` after `npm link`.
Settings are in `~/.config/photo-pieces/settings.json`, readable by the
owner only: the content folder, the storage account, bucket and key.

**Storage.** A photo is stored under its own fingerprint,
`photos/<sha256>.<ext>`. An object is therefore never overwritten. The
content repository's `photos.lock.json` maps each path to its fingerprint and is
the record of which version the text expects. Uploading photos before
pushing the text means an interrupted publish leaves the live site alone,
and running it again skips what is already there and intact. The command
never deletes a stored object, so the last good version can always be
rebuilt. The bucket has no public address, since it holds drafts.

**Two Macs.** Each Mac also keeps the fingerprints at its last sync, beside
its settings and outside the vault, so a synced vault folder can't share
them. They are written only after a push or fetch succeeds. Every
combination of three states has one answer, checked in this order:

| This Mac | Record | Last sync | Meaning |
| --- | --- | --- | --- |
| same as record (or both gone) | | any | in sync |
| has it | none | none | new, upload |
| has it | none | same as here | removed on the other Mac, set aside here |
| has it | none | differs | conflict, stop |
| has it | differs | same as record | replaced here, ask |
| has it | differs | same as here | stale, fetch |
| has it | differs | none, or differs from both | conflict, stop |
| gone | has it | none | missing, fetch |
| gone | has it | same as record | removed here, ask |
| gone | has it | differs | removed here, replaced there: ask |

Whatever replaces or removes a file on a Mac first moves the old copy to
`.pp/set-aside/`, and removing a location keeps the original there too.
`plan.mjs` is that table as a pure function.

**Publish**, in order: commit the text locally, bring in the other Mac's
work, stop plainly on a text conflict leaving everything as it was, fetch
stale and missing photos, check the library, check locations (offering to
remove them), show the changes and ask, upload, write `photos.lock.json`, commit,
push. `photos.lock.json` is never merged by hand: on a conflict the incoming one
is taken and the table recomputed.

**Requests** to storage are signed with `aws4fetch`.

**The content repository** starts from `tools/content/`: a `.gitignore` for
every image type, a tracked hooks folder whose pre-commit refuses one added
by force, a short README, and the action that calls the deploy hook. A clone
doesn't switch hooks on, so `pp setup` does, and `pp publish` and the
deployed build both refuse a repository that tracks an image.

## The deployed build

`npm run deploy:build` runs `fetch-content.mjs` (clone the content
repository with a read token, download each photo and check its
fingerprint) and then the build, with `PP_REQUIRE_CONTENT` set by the
command itself. A failure at any step leaves the last
version up. `wrangler.jsonc` keeps static assets only. `public/_headers`
and `robots.txt` keep search engines out, and Cloudflare Access asks for
the sign-in. Access is switched on while the site still shows test content.

## The glide

Browser cross-document view transitions, with one small script and no
router. The photograph's page always names its photo `photo`. On the page
being left, the clicked image gets the name just before leaving. Coming
back, the image that links to the page just left gets it. The photo's page
paints the already loaded small image behind the large one, so there is no
blank moment. The browser may bring a page back from memory instead of loading it, so the
script listens for that too. `prefers-reduced-motion` turns the transition off in CSS.

## Dependencies

| Package | Why |
| --- | --- |
| `astro`, `@astrojs/markdown-remark` | The site; the second runs our Markdown step |
| `remark-directive`, `unist-util-visit` | Reads `::name`, walks the text |
| `exifr` | Photo details, as before |
| `sharp` | Astro's image engine, named because we call it |
| `aws4fetch` | Signs storage requests. One small file, no dependencies, against the AWS SDK's many |
| dev: `vitest`, `typescript`, `@astrojs/check`, `prettier`, `prettier-plugin-astro`, `wrangler` | As before |

## To verify, not assume

1. Astro resolves and optimizes photos in a folder outside the project, from
   both a glob and a relative Markdown path.
2. A thrown Markdown error fails the build with a non-zero exit.
3. The removed location is gone to two readers and the pixels are identical.
4. The glide in Safari. No cloud browser here is Safari, so the
   photographer's check is the evidence.
