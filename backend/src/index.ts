import "dotenv/config";
import { createApp } from "./app";
import { ensureOverdueMeetingFollowUps } from "./utils/meetingFollowUp";

const port = process.env.PORT ? Number(process.env.PORT) : 3000;
const app = createApp();
const FOLLOW_UP_INTERVAL_MS = 60_000;

async function runMeetingFollowUpSweep(): Promise<void> {
  try {
    await ensureOverdueMeetingFollowUps();
  } catch (err) {
    console.error("Failed to ensure overdue meeting follow-up tasks", err);
  }
}

app.listen(port, () => {
  console.log(`Customer Platform API listening on http://localhost:${port}`);
  void runMeetingFollowUpSweep();
  setInterval(() => {
    void runMeetingFollowUpSweep();
  }, FOLLOW_UP_INTERVAL_MS);
});
