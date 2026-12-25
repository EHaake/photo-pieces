# Tasks: Foundation

**Status**: Draft, for sign-off.
**Review**: one per phase. **Pause**: after phase 3, for the photographer's
setup and check. `T2007` is `review: per-task`, since it moves his photos.

## Phase 1: a clean project that knows its photographs

- [ ] **T2001** Clear the tree and archive the old documents. Verify: no
      file of the old `src/` or template remains; `archive/` holds the docs.
- [ ] **T2002** New project, `verify.sh`, CI, generated test content.
      Verify: a fresh clone builds with no outside content.
- [ ] **T2003** Names, schemas, blocks and the library, with their tests.
      Verify: each kind of mistake is reported with its file; each rule
      broken on purpose turns a test red.
- [ ] **T2004** Photo details, place time, colours. Verify: tests, plus the
      67 real files converted and compared with their light.
- [ ] **T2005** Finding and removing locations; the scan of the built site.
      Verify: a photo with a location is caught by each check; after removal
      two readers find none and the decoded pixels are identical.

## Phase 2: publishing

- [ ] **T2006** The sync table as a pure function. Verify: one test per row.
- [ ] **T2007** `pp setup`, `check`, `publish`, `fetch`. Verify: two
      temporary "Macs", a real local git remote and a fake storage server
      run through new, replaced, removed, stale, conflict, interrupted and
      a location, end to end.
- [ ] **T2008** Content repository starter, `fetch-content.mjs`, headers.
      Verify: a build from a cloned content repository and the fake
      storage; a damaged photo fails; a forced image commit is refused.

## Phase 3: pages, and a check on real machines

- [ ] **T2009** The list, an entry, a photograph, `/photos.json`. Verify: a
      build with a draft and private photos contains neither, by name or
      by id.
- [ ] **T2010** The glide. Verify in Chromium: the photo is carried both
      ways, reduced motion gets none, no console errors.
- [ ] **T2011** Setup steps in plain language. Verify: the photographer
      follows them on both Macs.
- [ ] **T2012** The photographer's check: the acceptance criteria that need
      his accounts, his Macs and Safari.
- [ ] **T2013** Close-out: `ROADMAP.md`, `DECISIONS.md`, README, close pull
      request #19 unmerged, confirm the archive tag, final sweep.

## Log

| When | What | By | Notes |
| --- | --- | --- | --- |
| 2026-12-25 | Plan and tasks drafted | the session (Opus 5.6) | The project's own agent definitions aren't installed in cloud sessions |
