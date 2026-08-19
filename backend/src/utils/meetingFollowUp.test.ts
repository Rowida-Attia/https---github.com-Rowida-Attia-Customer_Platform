import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CommunicationStatus } from "@prisma/client";
import {
  isMeetingPastEnd,
  meetingQualifiesForFollowUp,
  meetingsNeedingFollowUp,
  minutesHaveContent,
  meetingEndAt,
} from "./meetingFollowUp";

describe("meetingEndAt / isMeetingPastEnd", () => {
  it("adds duration minutes to the start time", () => {
    const start = new Date("2026-08-13T10:00:00.000Z");
    assert.equal(meetingEndAt(start, 60).toISOString(), "2026-08-13T11:00:00.000Z");
  });

  it("treats a missing duration as ending at start", () => {
    const start = new Date("2026-08-13T10:00:00.000Z");
    const justAfter = new Date("2026-08-13T10:00:01.000Z");
    const atStart = new Date("2026-08-13T10:00:00.000Z");
    assert.equal(isMeetingPastEnd(start, null, atStart), false);
    assert.equal(isMeetingPastEnd(start, null, justAfter), true);
    assert.equal(isMeetingPastEnd(start, undefined, justAfter), true);
  });
});

describe("meetingQualifiesForFollowUp", () => {
  const now = new Date("2026-08-13T12:00:00.000Z");

  it("is true after the scheduled end time", () => {
    assert.equal(
      meetingQualifiesForFollowUp(
        {
          scheduledAt: new Date("2026-08-13T10:00:00.000Z"),
          durationMinutes: 60,
          status: CommunicationStatus.SCHEDULED,
        },
        now
      ),
      true
    );
  });

  it("is false for an upcoming scheduled meeting", () => {
    assert.equal(
      meetingQualifiesForFollowUp(
        {
          scheduledAt: new Date("2026-08-29T06:00:00.000Z"),
          durationMinutes: 15,
          status: CommunicationStatus.SCHEDULED,
        },
        now
      ),
      false
    );
  });

  it("is true when status is completed, even if the slot is still upcoming", () => {
    assert.equal(
      meetingQualifiesForFollowUp(
        {
          scheduledAt: new Date("2026-08-29T06:00:00.000Z"),
          durationMinutes: 15,
          status: CommunicationStatus.COMPLETED,
        },
        now
      ),
      true
    );
  });

  it("is false when the meeting is cancelled", () => {
    assert.equal(
      meetingQualifiesForFollowUp(
        {
          scheduledAt: new Date("2026-08-13T10:00:00.000Z"),
          durationMinutes: 60,
          status: CommunicationStatus.CANCELLED,
        },
        now
      ),
      false
    );
  });
});

describe("meetingsNeedingFollowUp", () => {
  const now = new Date("2026-08-13T12:00:00.000Z");
  const meeting = {
    id: "m1",
    scheduledAt: new Date("2026-08-13T10:00:00.000Z"),
    durationMinutes: 60,
    coordinatorId: "coord-1",
    businessEntityId: "e1",
    status: CommunicationStatus.SCHEDULED,
  };

  it("includes past-end scheduled meetings and completed meetings, not upcoming ones", () => {
    const upcoming = {
      ...meeting,
      id: "m-upcoming",
      scheduledAt: new Date("2026-08-29T06:00:00.000Z"),
      durationMinutes: 15,
    };
    const completed = {
      ...meeting,
      id: "m-done",
      scheduledAt: new Date("2026-08-29T06:00:00.000Z"),
      status: CommunicationStatus.COMPLETED,
    };
    const result = meetingsNeedingFollowUp(
      [meeting, upcoming, completed, { ...meeting, id: "m2", coordinatorId: null }],
      new Set(),
      new Set(),
      now
    );
    assert.deepEqual(
      result.map((m) => m.id),
      ["m1", "m-done"]
    );
    assert.equal(result[0].coordinatorId, "coord-1");
  });

  it("skips a scheduled meeting that already has an open follow-up", () => {
    const result = meetingsNeedingFollowUp([meeting], new Set(["m1"]), new Set(["m1"]), now);
    assert.equal(result.length, 0);
  });

  it("skips a completed meeting that already has any follow-up", () => {
    const completed = { ...meeting, id: "m-done", status: CommunicationStatus.COMPLETED };
    const result = meetingsNeedingFollowUp([completed], new Set(), new Set(["m-done"]), now);
    assert.equal(result.length, 0);
  });

  it("does not create a second follow-up when the communication id is already tracked", () => {
    const result = meetingsNeedingFollowUp(
      [meeting, { ...meeting, id: "m1", businessEntityId: "e2" }],
      new Set(["m1"]),
      new Set(["m1"]),
      now
    );
    assert.equal(result.length, 0);
  });
});

describe("minutesHaveContent", () => {
  it("rejects empty or tag-only HTML", () => {
    assert.equal(minutesHaveContent(""), false);
    assert.equal(minutesHaveContent("<p></p>"), false);
    assert.equal(minutesHaveContent("<p>&nbsp;</p>"), false);
  });

  it("accepts real minutes text", () => {
    assert.equal(minutesHaveContent("<p>Decided to proceed</p>"), true);
  });

  it("is the gate used before marking a meeting COMPLETED", () => {
    assert.equal(minutesHaveContent("<p>  </p>"), false);
    assert.equal(minutesHaveContent("Follow-up: send proposal"), true);
  });
});
