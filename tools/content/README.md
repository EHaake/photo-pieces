# The words of Photo-Pieces

Journal entries, places, galleries and what is written about each
photograph. Open this folder in Obsidian.

    journal/<entry>/index.md      an entry, its photos beside it
    photographs/<name>.jpg        a photograph that stands alone
    photographs/_<name>.md        what is written about it
    places/<place>.md             needs a title and a timezone
    galleries/<gallery>.md

- A name starting with an underscore is private.
- `draft: true` hides an entry and its photos, or one photo.
- `%% a comment %%` never reaches the site.
- Photos are not kept here. `photos.lock.json` says which version of each
  one belongs, and `pp` stores and fetches them.

To publish: `pp publish`. To bring this Mac up to date: `pp fetch`.
