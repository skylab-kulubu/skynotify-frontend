/**
 * The image on the card of each mail theme, as the mail will show it. The two
 * colours are emails/theme.tsx's (image-surfaces.test.ts holds them to it),
 * written here because importing them would bring the mail's own components,
 * and React's server renderer with them, to every page with the editor.
 */
export const IMAGE_SURFACES = [
  { name: "Açık tema", background: "#ffffff" },
  { name: "Koyu tema", background: "#0a0a0a" },
] as const;
