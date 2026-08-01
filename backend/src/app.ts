import cors from "cors";
import express from "express";
import authRoutes from "./modules/auth/auth.routes";
import usersRoutes from "./modules/users/users.routes";
import groupsRoutes from "./modules/groups/groups.routes";
import businessEntitiesRoutes from "./modules/business-entities/business-entities.routes";
import businessEntityDataRoutes from "./modules/business-entity-data/business-entity-data.routes";
import tiersRoutes from "./modules/tiers/tiers.routes";
import communicationsRoutes from "./modules/communications/communications.routes";
import dashboardRoutes from "./modules/dashboard/dashboard.routes";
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
  app.use("/api/business-entity-data", businessEntityDataRoutes);
  app.use("/api/tiers", tiersRoutes);
  app.use("/api/communications", communicationsRoutes);
  app.use("/api/dashboard", dashboardRoutes);

  app.use((_req, res) => res.status(404).json({ message: "Not found" }));
  app.use(errorHandler);

  return app;
}
