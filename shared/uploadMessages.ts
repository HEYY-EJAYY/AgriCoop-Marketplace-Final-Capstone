/** Plain-language messages for refused uploads (wrong type or too large). */
export const UPLOAD_TYPE_IMAGE = "Use a JPEG, PNG, or WebP image.";
export const UPLOAD_TYPE_IMAGE_OR_PDF = "Use a JPEG, PNG, or WebP image, or a PDF.";

export function uploadTooLarge(maxBytes: number): string {
  const mb = maxBytes / (1024 * 1024);
  return `That file is too large. Use one that is ${Number.isInteger(mb) ? mb : mb.toFixed(1)} MB or less.`;
}
