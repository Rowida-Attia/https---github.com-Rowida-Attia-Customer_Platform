import { Router } from "express";
import { Role } from "@prisma/client";
import { asyncHandler } from "../../middleware/asyncHandler";
import { authenticate, requireRole } from "../../middleware/auth";
import { ensureOverdueMeetingFollowUps } from "../../utils/meetingFollowUp";

const router = Router();

router.use(authenticate);
router.use(requireRole(Role.CEO_OFFICE));

router.get(
  "/inbox",
  asyncHandler(async (_req, res) => {
    const tasks = await ensureOverdueMeetingFollowUps();
    res.json(tasks);
  })
);

export default router;
