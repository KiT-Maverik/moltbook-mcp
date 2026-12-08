/**
 * Moltbook's previously documented avatar endpoint accepts multipart image data.
 * Validate raw bytes before allocating a FormData or contacting the upstream.
 * No file reads, arbitrary URLs, SVG, or automatic format conversion.
 */
export const MAX_AVATAR_BYTES = 1_000_000;
export const MAX_AVATAR_BASE64_CHARS = Math.ceil(MAX_AVATAR_BYTES / 3) * 4;
export const AVATAR_MIME_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'] as const;
export type AvatarMimeType = typeof AVATAR_MIME_TYPES[number];

const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

export function decodeAvatar(imageBase64: string, mimeType: AvatarMimeType): Uint8Array {
  if (!imageBase64 || imageBase64.length > MAX_AVATAR_BASE64_CHARS || !BASE64.test(imageBase64)) {
    throw new Error('Avatar must be canonical base64 of an image no larger than 1 MB');
  }
  const bytes = Buffer.from(imageBase64, 'base64');
  if (bytes.length === 0 || bytes.length > MAX_AVATAR_BYTES || bytes.toString('base64') !== imageBase64) {
    throw new Error('Avatar exceeds 1 MB or has invalid base64 encoding');
  }
  const has = (prefix: number[]) => prefix.every((byte, i) => bytes[i] === byte);
  const isPng = bytes.length >= 24 && has([137, 80, 78, 71, 13, 10, 26, 10]) &&
    bytes.toString('ascii', 12, 16) === 'IHDR';
  const isJpeg = bytes.length >= 4 && has([255, 216, 255]) &&
    bytes[bytes.length - 2] === 255 && bytes[bytes.length - 1] === 217;
  const isGif = bytes.length >= 13 &&
    (bytes.toString('ascii', 0, 6) === 'GIF87a' || bytes.toString('ascii', 0, 6) === 'GIF89a');
  const isWebp = bytes.length >= 16 && bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WEBP' &&
    ['VP8 ', 'VP8L', 'VP8X'].includes(bytes.toString('ascii', 12, 16));
  const valid = ({
    'image/jpeg': isJpeg,
    'image/png': isPng,
    'image/gif': isGif,
    'image/webp': isWebp,
  } satisfies Record<AvatarMimeType, boolean>)[mimeType];
  if (!valid) throw new Error('Avatar MIME type does not match its file signature');
  return new Uint8Array(bytes);
}
