import { Api } from "teleproto";

/** Larger image files are shown through their thumbnail instead. */
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
export const MAX_IMAGES = 10;
const IMAGE_MIME = /^image\/(jpeg|png|gif|webp)$/;

/**
 * How a message's media can be shown as an image: the file itself (photos,
 * image files, link previews) or the preview Telegram keeps for videos, GIFs,
 * stickers and documents.
 */
export const imageSource = (
  message: Api.Message,
): { thumb?: number; preview: boolean } | undefined => {
  const media = message.media;
  if (
    media instanceof Api.MessageMediaPhoto &&
    media.photo instanceof Api.Photo
  )
    return { preview: false };
  if (
    media instanceof Api.MessageMediaWebPage &&
    media.webpage instanceof Api.WebPage &&
    media.webpage.photo instanceof Api.Photo &&
    !media.webpage.document
  ) {
    return { preview: false };
  }

  const document =
    media instanceof Api.MessageMediaDocument &&
    media.document instanceof Api.Document
      ? media.document
      : undefined;
  if (!document) return undefined;
  if (
    IMAGE_MIME.test(document.mimeType) &&
    Number(document.size) <= MAX_IMAGE_BYTES
  )
    return { preview: false };

  // Same order teleproto picks thumbnails in: path outlines don't count.
  const thumbs = (document.thumbs ?? []).filter(
    (thumb) => !(thumb instanceof Api.PhotoPathSize),
  );
  return thumbs.length
    ? { thumb: thumbs.length - 1, preview: true }
    : undefined;
};

/** The image type from the file's first bytes, or undefined for anything a model can't see. */
export const sniffImage = (bytes: Buffer): string | undefined => {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return "image/jpeg";
  if (
    bytes
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  )
    return "image/png";
  if (bytes.subarray(0, 4).toString("latin1") === "GIF8") return "image/gif";
  if (
    bytes.subarray(0, 4).toString("latin1") === "RIFF" &&
    bytes.subarray(8, 12).toString("latin1") === "WEBP"
  ) {
    return "image/webp";
  }
  return undefined;
};

export const describeMedia = (message: Api.Message) => {
  if (!message.media) return undefined;
  const kind = message.media.className
    .replace(/^MessageMedia/, "")
    .toLowerCase();
  const file = message.file;
  const image = imageSource(message);
  return {
    kind,
    ...(file?.name && { name: file.name }),
    ...(file?.mimeType && { mimeType: file.mimeType }),
    ...(file?.size !== undefined && { size: Number(file.size) }),
    ...(image && { viewable: image.preview ? "preview" : "image" }),
  };
};
