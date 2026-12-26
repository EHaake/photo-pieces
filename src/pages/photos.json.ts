import type { APIRoute } from 'astro';
import { photos } from 'virtual:photos';
import { entryUrl, photoUrl } from '../library/names.mjs';

/** What the site knows about its photographs, for pages that need it all. */
export const GET: APIRoute = () =>
  Response.json(
    photos.map(({ image, note, entry, ...photo }) => ({
      ...photo,
      url: photoUrl(photo.id),
      entry: entry ? entryUrl(entry) : null,
    })),
  );
