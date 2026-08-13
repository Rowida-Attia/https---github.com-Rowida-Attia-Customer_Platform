import fs from "fs";
import path from "path";
import crypto from "crypto";
import multer from "multer";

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

export const TASK_ATTACHMENTS_ROOT = path.join(process.cwd(), "uploads", "tasks");

fs.mkdirSync(TASK_ATTACHMENTS_ROOT, { recursive: true });

function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot >= 0 ? fileName.slice(dot).toLowerCase() : "";
}

function storedNameFor(originalName: string): string {
  const ext = extensionOf(originalName);
  return `${crypto.randomUUID()}${ext}`;
}

export const taskAttachmentUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, callback) => callback(null, TASK_ATTACHMENTS_ROOT),
    filename: (_req, file, callback) => callback(null, storedNameFor(file.originalname)),
  }),
  limits: { fileSize: MAX_ATTACHMENT_BYTES, files: MAX_FILES_PER_UPLOAD },
  fileFilter: (_req, file, callback) => {
    if (!ACCEPTED_EXTENSIONS.has(extensionOf(file.originalname))) {
      callback(new Error(`${file.originalname} is not a supported file type.`));
      return;
    }
    callback(null, true);
  },
}).array("files", MAX_FILES_PER_UPLOAD);

export function taskAttachmentPath(storedName: string): string {
  return path.join(TASK_ATTACHMENTS_ROOT, path.basename(storedName));
}

export function deleteTaskAttachmentFile(storedName: string): void {
  fs.unlink(taskAttachmentPath(storedName), () => {
    // Best-effort
  });
}
