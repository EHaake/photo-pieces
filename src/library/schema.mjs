// What each kind of file may say at its top. Astro's collections and the
// publish command both read these, so they can't disagree.
import { z } from 'astro/zod';
import { isZone, parseWrittenTime } from './time.mjs';

const isBlank = (value) =>
  value === null ||
  value === undefined ||
  (typeof value === 'string' && value.trim() === '') ||
  (Array.isArray(value) && value.length === 0);

/**
 * A field left blank counts as not written. Obsidian's panel writes `at:`
 * or `categories: []` for a property nobody filled in.
 */
export function withoutBlankFields(value) {
  if (Array.isArray(value)) return value.map(withoutBlankFields);
  if (value === null || typeof value !== 'object') return value;
  if (Object.getPrototypeOf(value) !== Object.prototype) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, field]) => !isBlank(field))
      .map(([key, field]) => [key, withoutBlankFields(field)]),
  );
}

/**
 * @template {import('astro/zod').z.ZodRawShape} T
 * @param {T} shape
 */
const blankIsUnset = (shape) => z.preprocess(withoutBlankFields, z.object(shape));
const at = z.string().trim().optional();
const label = z.union([z.string(), z.number()]).transform(String).optional();

const shapes = {
  journal: {
    title: z.string(),
    date: z
      .union([z.date(), z.string()])
      .transform((value) => new Date(value))
      .refine((value) => !Number.isNaN(value.valueOf()), {
        message: 'date is written as 2026-06-05',
      }),
    description: z.string().optional(),
    categories: z.array(z.string()).optional(),
    at,
    draft: z.boolean().default(false),
  },
  note: {
    title: z.string().optional(),
    caption: z.string().optional(),
    alt: z.string().optional(),
    at,
    // Local to the photo's place. YAML reads a full timestamp as a Date
    // whose UTC digits are the ones written, which is what we want back.
    time: z
      .union([z.string(), z.date()])
      .transform((value) => (value instanceof Date ? value.toISOString().slice(0, 16) : value))
      .refine((value) => parseWrittenTime(value) !== null, {
        message: 'time is written as 06:40 or 2026-06-05 06:40',
      })
      .optional(),
    draft: z.boolean().default(false),
    camera: label,
    lens: label,
    focalLength: label,
    aperture: label,
    shutter: label,
    iso: label,
  },
  place: {
    title: z.string(),
    description: z.string().optional(),
    timezone: z.string().refine(isZone, {
      message: 'timezone is a name like America/Los_Angeles',
    }),
    draft: z.boolean().default(false),
  },
  gallery: {
    title: z.string(),
    description: z.string().optional(),
    images: z.array(z.string()).min(1),
    draft: z.boolean().default(false),
  },
};

export const schemas = {
  journal: blankIsUnset(shapes.journal),
  note: blankIsUnset(shapes.note),
  place: blankIsUnset(shapes.place),
  gallery: blankIsUnset(shapes.gallery),
};

// Obsidian adds these to a file on its own.
const OBSIDIAN = new Set(['aliases', 'cssclasses', 'tags', 'position']);

/** Fields written that this kind of file has no use for: likely a slip. */
export const unknownFields = (kind, data) =>
  Object.keys(withoutBlankFields(data ?? {})).filter(
    (key) => !(key in shapes[kind]) && !OBSIDIAN.has(key),
  );
