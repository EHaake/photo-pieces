declare module 'virtual:published' {
  export const published: { root: string; entries: string[]; notes: string[] };
}

declare module 'virtual:photos' {
  export interface Photo {
    id: string;
    entry: string | null;
    title: string;
    alt: string;
    caption: string | null;
    width: number;
    height: number;
    time: { local: string; source: 'note' | 'place' | 'camera' } | null;
    exposure: Partial<
      Record<'camera' | 'lens' | 'focalLength' | 'aperture' | 'shutter' | 'iso', string>
    >;
    colours: { hex: string; share: number }[];
    place: { slug: string; title: string } | null;
    note: string | null;
    image: import('astro').ImageMetadata;
  }
  export const photos: Photo[];
}
