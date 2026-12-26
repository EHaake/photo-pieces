# Photo-Pieces

The site for the photographer's work: photographs, journal entries and
places. `VISION.md` says what it is for, and `CLAUDE.md` how it is built.

The words and photos are not here. Words live in a private content
repository, edited in Obsidian, and photos in private storage. This
repository holds the site, the `pp` command that publishes them, and a few
generated pictures to test with.

    npm ci
    npm run dev               the site on this computer, drafts included
    npm run pp -- setup       point this computer at the content folder
    npm run pp -- check       say what is wrong with the content, if anything
    npm run pp -- publish     check, then publish the words and photos
    npm run pp -- fetch       bring this computer up to date
    sh scripts/verify.sh      every check, as run before a merge

Without a content folder the site shows the test content.

The first site, and how it was decided, is in `archive/`.
