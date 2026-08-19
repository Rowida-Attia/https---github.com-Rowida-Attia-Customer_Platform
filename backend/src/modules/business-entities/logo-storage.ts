import fs from "fs";
import path from "path";
import crypto from "crypto";
import multer from "multer";

const ACCEPTED_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif"]);
const MAX_LOGO_BYTES = 5 * 1024 * 1024;

export const LOGOS_ROOT = path.join(process.cwd(), "uploads", "logos");

fs.mkdirSync(LOGOS_ROOT, { recursive: true });

function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot >= 0 ? fileName.slice(dot).toLowerCase() : "";
}

function storedNameFor(originalName: string): string {
  const ext = extensionOf(originalName);
  return `${crypto.randomUUID()}${ext}`;
}

export const logoUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, callback) => callback(null, LOGOS_ROOT),
    filename: (_req, file, callback) => callback(null, storedNameFor(file.originalname)),
  }),
  limits: { fileSize: MAX_LOGO_BYTES, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!ACCEPTED_EXTENSIONS.has(extensionOf(file.originalname))) {
      callback(new Error(`${file.originalname} is not a supported image type.`));
      return;
    }
    callback(null, true);
  },
}).single("file");

export function logoPath(storedName: string): string {
  return path.join(LOGOS_ROOT, path.basename(storedName));
}

export function logoMimeType(storedName: string): string {
  switch (extensionOf(storedName)) {
    case ".png":
      return "image/png";
    case ".webp":
      return "image/webp";
    case ".gif":
      return "image/gif";
    default:
      return "image/jpeg";
  }
}

export function deleteLogoFile(storedName: string): void {
  fs.unlink(logoPath(storedName), () => {
    // Best-effort: a missing file on disk must not block clearing the DB field.
  });
}
