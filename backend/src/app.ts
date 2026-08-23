import cors from "cors";
import express from "express";
import authRoutes from "./modules/auth/auth.routes";
import usersRoutes from "./modules/users/users.routes";
import groupsRoutes from "./modules/groups/groups.routes";
import businessEntitiesRoutes from "./modules/business-entities/business-entities.routes";
import businessEntityBriefingRoutes from "./modules/business-entity-briefing/business-entity-briefing.routes";
import businessEntityDataRoutes from "./modules/business-entity-data/business-entity-data.routes";
import tiersRoutes from "./modules/tiers/tiers.routes";
import communicationsRoutes from "./modules/communications/communications.routes";
import dashboardRoutes from "./modules/dashboard/dashboard.routes";
import messageTemplatesRoutes from "./modules/message-templates/message-templates.routes";
import tasksRoutes from "./modules/tasks/tasks.routes";
import scoringCriteriaRoutes from "./modules/scoring-criteria/scoring-criteria.routes";
import dataManagementRoutes from "./modules/data-management/data-management.routes";
import { errorHandler } from "./middleware/errorHandler";

export function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json());

  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));

  app.use("/api/auth", authRoutes);
  app.use("/api/users", usersRoutes);
  app.use("/api/groups", groupsRoutes);
  app.use("/api/business-entities", businessEntitiesRoutes);
  app.use("/api/business-entities", businessEntityBriefingRoutes);
  app.use("/api/business-entity-data", businessEntityDataRoutes);
  app.use("/api/tiers", tiersRoutes);
  app.use("/api/communications", communicationsRoutes);
  app.use("/api/dashboard", dashboardRoutes);
  app.use("/api/message-templates", messageTemplatesRoutes);
  app.use("/api/tasks", tasksRoutes);
  app.use("/api/scoring-criteria", scoringCriteriaRoutes);
  app.use("/api/admin/data", dataManagementRoutes);

  app.use((_req, res) => res.status(404).json({ message: "Not found" }));
  app.use(errorHandler);

  return app;
}
