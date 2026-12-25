# Tasks: Foundation

**Status**: Final, after one review and its fixes.
**Review**: one per phase. **Pause**: after phase 3, for the photographer's
setup and check. `T2007` is `review: per-task`, since it moves his photos.

## Phase 1: a clean project that knows its photographs

- [x] **T2001** Clear the tree and archive the old documents. Verify: no
      file of the old `src/` or template remains; `archive/` holds the docs.
- [ ] **T2002** New project, `verify.sh`, CI, generated test content.
      Verify: a fresh clone builds with no outside content,
      and a build from a temporary folder outside the project works.
- [ ] **T2003** Names, schemas, blocks and the library, with their tests.
      Verify: each kind of mistake is reported with its file; each rule
      broken on purpose turns a test red.
- [ ] **T2004** Photo details, place time, colours. Verify: tests, plus the
      67 real files (never committed) in a table of times to confirm; the
      tests pass with the machine set to a far-off zone and across a
      daylight-saving change.
- [ ] **T2005** Finding and removing locations; the scan of the built site.
      Verify: the reader, the command's check and the built-site scan each have
      a test on a photo with a location; after removal
      two readers find none and the decoded pixels are identical.

## Phase 2: publishing

- [ ] **T2006** The sync table as a pure function. Verify: every combination of the three states is enumerated.
- [ ] **T2007** `pp setup`, `check`, `publish`, `fetch`. Verify: two
      temporary "Macs", a real local git remote and a fake storage server
      run through new, replaced, removed, stale, conflict, interruption at each step and
      a location, end to end.
- [ ] **T2008** Content repository starter, `fetch-content.mjs`, headers.
      Verify: a build from a cloned content repository and the fake
      storage; a damaged photo fails; a forced image commit is refused in
      a fresh clone after setup.

## Phase 3: pages, and a check on real machines

- [ ] **T2009** The list, an entry, a photograph, `/photos.json`. Verify: a
      build with a draft and private photos contains neither, by name,
      id or file fingerprint.
- [ ] **T2010** The glide. Verify in Chromium: the photo is carried both
      ways, reduced motion gets none, no console errors.
- [ ] **T2011** Setup steps in plain language. Verify: the photographer
      follows them on both Macs.
- [ ] **T2012** The photographer's check: the acceptance criteria that need
      his accounts, his Macs and Safari, including that every address
      of the test site asks for sign-in.
- [ ] **T2013** Close-out: `ROADMAP.md`, `DECISIONS.md`, README, close pull
      request #19 unmerged, confirm the archive tag, final sweep.

## Log

| When | What | By | Notes |
| --- | --- | --- | --- |
| 2026-12-25 | Plan and tasks drafted | the session (Opus 5.6) | The project's own agent definitions aren't installed in cloud sessions |
| 2026-12-25 | Sign-off review | Fable, 72k tokens | Four blocking: sync table gaps, hidden photos in the output, the reader's location check unstated, hooks not cloned. All fixed in the plan |
| 2026-12-25 | Sign-off re-review | Fable, 59k tokens | All four resolved, nothing blocking. Note taken: download to a temporary file, then swap |
