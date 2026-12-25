# Spec: Foundation

**Status**: Draft, waiting for the product owner's approval. No code is
written until then.
**Depends on**: nothing that ships. It replaces the site built by specs
001–018 and carries parts over from the paused branch
`019-the-image-page-refined`.
**Background**: "Site rebuild: build plan and authoring" (2026-12-24), at
https://claude.ai/artifact/37vMWewt5T3KfFeYkFkSee. This is its phase 1.

## Summary

The first step of the rebuild: a clean site project, a home for the
photographer's words and photos outside it, and one command that
publishes them. At the end he writes a line in Obsidian, drops a photo
beside it, runs the command, and sees both at an address only he can
open. The page is deliberately plain. How the site looks is being settled
in the prototype pieces, and nothing here depends on the answer.

## Goals

How this serves the site's purpose: every later page that draws a visitor
deeper needs to know what each photograph is, when and where it was made,
and what it is related to. This spec builds that knowledge, and makes
adding to it easy enough to do for years.

1. **A clean start.** The old site leaves `main`, and stays available
   whole under an archive tag. The new project has no template, no
   leftover pages and no leftover packages.
2. **Words and photos have their own home.** They live in the Obsidian
   vault. The words are kept in a private content repository, the photos
   in the photographer's own Cloudflare storage. The site's repository
   holds code.
3. **Publishing is one command** from either Mac.
4. **The site knows its photographs.** For every photo: its size and
   shape, capture time, exposure, camera and lens, main colours, place,
   and the piece it belongs to.
5. **A photo's location never gets out.**
6. **A photo can glide from one page into another**, between two real
   pages, on a laptop and a phone.

## Behavior

### The vault

    content/
      journal/<entry>/index.md      an entry, its photos beside it
      photographs/<name>.jpg        a photograph that stands alone
      photographs/_<name>.md        what is written about it
      places/<place>.md
      galleries/<gallery>.md

- The rules from the current site hold: a photo belongs to one entry at
  most, a name starting with an underscore is private, `draft: true`
  hides an entry and its photos, and a field left blank counts as not
  written.
- The content repository refuses image files, so a photo can't be
  committed by accident.

### Publishing

Running the command, in this order:

1. checks everything the site's build would check, and stops with a plain
   message naming the file if something is wrong;
2. stops if a photo carries a location, names it, and offers to remove
   the location from that file;
3. says what will change (new, replaced and removed photos, changed
   text) and asks before removing or replacing a photo;
4. uploads the photos, then the text, and says where to look.

The text records which version of each photo it expects. If the other Mac
has an older copy or none, the command there says so and fetches the right
one. It never overwrites a newer photo silently. A publish that is
interrupted can be run again, and the site keeps its last good version
until a new one builds.

### Times

- A capture time is shown in the time zone of the photo's place, whatever
  zone the camera was set to.
- Each place carries its time zone.
- A photo whose file records no zone, or that has no place, is listed as
  a note with the time as the camera wrote it. A `time:` line in the
  photo's own note settles it. This never stops a publish.

### The test site

- Three plain pages: a list of the published photos, one journal entry,
  and one photograph with everything the site knows about it.
- Clicking a photo carries it from the list or the entry into its own
  page, and the browser's back button carries it back. Where a browser
  can't do this, or the visitor asks for reduced motion, the page simply
  changes.
- The address asks for the photographer's sign-in and is hidden from
  search engines.

## Acceptance criteria

- [ ] The archive tag exists before anything is removed, and the old site
      builds from it
- [ ] The new project builds from a fresh clone, using test content of its
      own, without access to the real content
- [ ] An entry written in Obsidian with a new photo appears on the test
      site after one command, on each of the two Macs
- [ ] A photo published from one Mac can be fetched on the other, and a
      stale copy there is reported, not published
- [ ] Removing or replacing a photo asks first
- [ ] A photo carrying a location is stopped before it is uploaded, and
      the site's build separately fails if any image it produces carries
      one; both are shown to fail on a test photo with a location
- [ ] An image file can't be committed to the content repository
- [ ] A mistake in an entry (missing photo, unknown block, wrong field)
      fails with a message naming the file, and the last good version of
      the site stays up
- [ ] Draft entries and private photos appear nowhere in the built site,
      including its photo index
- [ ] A photo from a camera set to another time zone shows its place's
      local time, checked on real files from the new set
- [ ] A file with no recorded zone is listed as a note and still
      publishes
- [ ] Each photo's page shows its exposure, camera, lens, time, place and
      main colours
- [ ] The photo glides both ways between the real pages in Chrome and
      Safari on a laptop, and in Safari on a phone, with no blank moment;
      reduced motion gets a plain page change
- [ ] The test site can't be opened without signing in

## Not in this spec

- How anything looks: type, colour, layout, the home page
- Studies, the idea block, image blocks beyond a plain photo, and the
  Obsidian plugin. These are spec 021, with the first real piece
- The constellation, lenses, galleries as pages, search, RSS
- The public launch and the domain
- Moving the prototype pieces' stand-in text into the site

## What only the photographer can do

- Approve this spec
- Create the photo storage and the sign-in rule in his Cloudflare account,
  with steps written for him
- Allow Claude to use the new content repository, and store the read key
  for the photos where Claude's sessions can use it
- Run the command once on each Mac

## Decided here, easy to change before approval

- The content repository is private, so drafts and notes to Claude stay
  unseen.
- The test site needs a sign-in, since an unlisted address can still be
  passed on.
- The ten named photographs from the sketches are the first real content.
  The invented pieces and placeholder images stay behind in the archive.
- Pull request #19 is closed unmerged when this work starts. Its branch is
  kept, and the photo rules and tests are taken from it.
- `VISION.md` stays exactly as it is. `DECISIONS.md` and `ROADMAP.md` move
  to an archive folder and short new ones begin.
