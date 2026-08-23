import { Router } from "express";
import multer from "multer";
import { Role } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { asyncHandler } from "../../middleware/asyncHandler";
import { authenticate, requireRole } from "../../middleware/auth";
import { HttpError } from "../../middleware/errorHandler";
import { ENTITIES } from "./entity-registry";
import { buildExportArchive } from "./export.service";
import { parseImportFile, runImport } from "./import.service";

const router = Router();

// Admin-only, no exceptions: this feature must stay fully hidden/inaccessible
// to every other role, so it is hard-gated here in addition to the frontend
// permission matrix (dataManagement module).
router.use(authenticate, requireRole(Role.ADMIN));

const importUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 200 * 1024 * 1024 },
}).single("file");

function parseEntityKeys(raw: unknown): string[] | undefined {
  if (typeof raw !== "string" || !raw.trim()) return undefined;
  const requested = new Set(
    raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  );
  const matched = ENTITIES.filter((e) => requested.has(e.key)).map((e) => e.key);
  return matched.length ? matched : undefined;
}

router.get(
  "/manifest",
  asyncHandler(async (_req, res) => {
    const entities = await Promise.all(
      ENTITIES.map(async (entity) => ({
        key: entity.key,
        label: entity.label,
        count: await entity.count(prisma),
      }))
    );
    res.json({ entities });
  })
);

router.get(
  "/export",
  asyncHandler(async (req, res) => {
    const entityKeys = parseEntityKeys(req.query.entities);
    const buffer = await buildExportArchive(entityKeys);
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="platform-data-export-${stamp}.zip"`);
    res.setHeader("Content-Length", String(buffer.length));
    res.send(buffer);
  })
);

router.post(
  "/import",
  (req, res, next) => {
    importUpload(req, res, (err: unknown) => {
      if (err) return next(new HttpError(400, err instanceof Error ? err.message : "Upload failed"));
      next();
    });
  },
  asyncHandler(async (req, res) => {
    if (!req.file) throw new HttpError(400, "No file uploaded");

    const dryRun = req.query.dryRun === "true";
    const entityKeys = parseEntityKeys(req.query.entities);

    let parsed;
    try {
      parsed = parseImportFile(req.file.buffer, req.file.originalname);
    } catch (err) {
      throw new HttpError(400, err instanceof Error ? err.message : "Could not read the import file");
    }

    const results = await runImport(parsed, { dryRun, entityKeys });
    res.json({ dryRun, results });
  })
);

export default router;
