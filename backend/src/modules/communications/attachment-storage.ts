import fs from "fs";
import path from "path";
import crypto from "crypto";
import multer from "multer";

// Mirrors the frontend's accepted-file list (communication-create-modal.ts) so a
// file rejected in the browser is rejected here too if that check is ever bypassed.
const ACCEPTED_EXTENSIONS = new Set([
  ".pdf",
  ".doc",
  ".docx",
  ".xls",
  ".xlsx",
  ".ppt",
  ".pptx",
  ".png",
  ".jpg",
  ".jpeg",
  ".txt",
]);

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const MAX_FILES_PER_UPLOAD = 10;

export const ATTACHMENTS_ROOT = path.join(process.cwd(), "uploads", "communications");

fs.mkdirSync(ATTACHMENTS_ROOT, { recursive: true });

function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot >= 0 ? fileName.slice(dot).toLowerCase() : "";
}

/**
 * Disk name is random, never the client-supplied name, so a crafted file name
 * (path traversal, reserved device names on Windows) can never touch another
 * file on disk. The original name is kept only in the database column shown
 * back to the user.
 */
function storedNameFor(originalName: string): string {
  const ext = extensionOf(originalName);
  return `${crypto.randomUUID()}${ext}`;
}

export const attachmentUpload = multer({
  storage: multer.diskStorage({
    destination: (_req: Express.Request, _file: Express.Multer.File, callback: (error: Error | null, dest: string) => void) =>
      callback(null, ATTACHMENTS_ROOT),
    filename: (_req: Express.Request, file: Express.Multer.File, callback: (error: Error | null, name: string) => void) =>
      callback(null, storedNameFor(file.originalname)),
  }),
  limits: { fileSize: MAX_ATTACHMENT_BYTES, files: MAX_FILES_PER_UPLOAD },
  fileFilter: (_req: Express.Request, file: Express.Multer.File, callback: multer.FileFilterCallback) => {
    if (!ACCEPTED_EXTENSIONS.has(extensionOf(file.originalname))) {
      callback(new Error(`${file.originalname} is not a supported file type.`));
      return;
    }
    callback(null, true);
  },
}).array("files", MAX_FILES_PER_UPLOAD);

export function attachmentPath(storedName: string): string {
  // storedName is always a UUID we generated (see storedNameFor above), so this
  // can never resolve outside ATTACHMENTS_ROOT even if that ever changes.
  return path.join(ATTACHMENTS_ROOT, path.basename(storedName));
}

export function deleteAttachmentFile(storedName: string): void {
  fs.unlink(attachmentPath(storedName), () => {
    // Best-effort: a missing file on disk must not block deleting the DB row.
  });
}
