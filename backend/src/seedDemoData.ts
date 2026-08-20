import fs from "fs";
import path from "path";
import {
  MeetingMessageTrigger,
  MessageDepartment,
  MilestoneKind,
  TaskActionType,
  TaskMeetingTiming,
  TaskStatus,
  TaskType,
  type User,
} from "@prisma/client";
import { prisma } from "./lib/prisma";
import { ATTACHMENTS_ROOT, deleteAttachmentFile } from "./modules/communications/attachment-storage";
import { TASK_ATTACHMENTS_ROOT } from "./modules/tasks/task-attachment-storage";

type SeedUser = Pick<User, "id" | "name" | "email" | "role">;

export interface SeedDemoPeople {
  admin: SeedUser;
  ceo: SeedUser;
  ceoOffice: SeedUser;
  cxGroup: SeedUser;
  omar: SeedUser;
  basem: SeedUser;
  sara: SeedUser;
  khalid: SeedUser;
  lama: SeedUser;
  faisal: SeedUser;
  nour: SeedUser;
  yousef: SeedUser;
  reem: SeedUser;
  tariq: SeedUser;
}

interface DemoAttachment {
  id: string;
  fileName: string;
  storedName: string;
  mimeType: string;
  title: string;
  body: string[];
}

interface DemoMinute {
  summary: string;
  decisions?: string | null;
}

interface DemoCommunication {
  id: string;
  type: "MEETING" | "CALL" | "MESSAGE";
  status: "SCHEDULED" | "COMPLETED" | "CANCELLED";
  scheduledAt: Date;
  durationMinutes?: number;
  entityId: string;
  attendeeIndexes: number[];
  participantIds: string[];
  coordinatorId: string;
  meetingMode?: "ONLINE" | "OFFLINE";
  meetingLink?: string;
  location?: string;
  notes?: string | null;
  minute?: DemoMinute;
  attachments?: DemoAttachment[];
  milestone?: { id: string; kind: MilestoneKind; body: string; visibleAt: Date };
}

interface DemoTask {
  id: string;
  type: TaskType;
  actionType?: TaskActionType | null;
  meetingTiming?: TaskMeetingTiming | null;
  department?: MessageDepartment | null;
  title: string;
  description: string;
  status: TaskStatus;
  dueDate: Date;
  assigneeId: string;
  createdById: string;
  communicationId?: string | null;
  businessEntityId: string;
  resolutionDescription?: string | null;
  completedAt?: Date | null;
}

function attendeeId(entityId: string, index: number): string {
  return `seed-attendee-${entityId}-${index}`;
}

const DEPARTMENT_LABELS: Record<MessageDepartment, string> = {
  GOVERNMENT_PRODUCTS: "Government Products",
  INTEGRATED_SOLUTION: "Integrated Solution",
  MARKETING: "Marketing",
  CEO_OFFICE: "CEO Office",
};

const WRITER_DEPARTMENTS: MessageDepartment[] = [
  MessageDepartment.CEO_OFFICE,
  MessageDepartment.MARKETING,
  MessageDepartment.INTEGRATED_SOLUTION,
  MessageDepartment.GOVERNMENT_PRODUCTS,
];

function writerTitle(timing: TaskMeetingTiming, department: MessageDepartment): string {
  const when = timing === TaskMeetingTiming.BEFORE ? "before meeting" : "after meeting";
  return `Message – ${DEPARTMENT_LABELS[department]} (${when})`;
}

function beforeWriterCopy(entityName: string, department: MessageDepartment): string {
  if (department === MessageDepartment.CEO_OFFICE) {
    return `Brief the CEO 24 hours before the ${entityName} meeting: who is in the room, the decision we need, and any relationship risk.`;
  }
  if (department === MessageDepartment.MARKETING) {
    return `Send ${entityName} the pre-read pack the day before — agenda, last-contact note, and the talking points Marketing will hold.`;
  }
  if (department === MessageDepartment.INTEGRATED_SOLUTION) {
    return `Share the technical pre-read with ${entityName} before the meeting: open integrations, blockers, and the option we want endorsed.`;
  }
  return `Circulate the product pack to ${entityName} attendees before the meeting, including live vs blocked services and the ask for this session.`;
}

function afterWriterCopy(entityName: string, department: MessageDepartment): string {
  if (department === MessageDepartment.CEO_OFFICE) {
    return `After the ${entityName} meeting, send the CEO a recap of decisions, owners, and anything that still needs executive cover.`;
  }
  if (department === MessageDepartment.MARKETING) {
    return `After the ${entityName} session, send the thank-you note and agreed next steps to their attendees and the Elm distribution list.`;
  }
  if (department === MessageDepartment.INTEGRATED_SOLUTION) {
    return `After the ${entityName} meeting, issue the technical follow-up: owners, due dates, and which integration moves next.`;
  }
  return `After the ${entityName} meeting, confirm product next steps in writing — what unblocked, what is still gated, and the date we return.`;
}

function pdfEscape(text: string): string {
  return toPdfText(text).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function toPdfText(text: string): string {
  return text
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/[^\t\n\x20-\x7E]/g, "?");
}

function wrapLine(text: string, width = 88): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [""];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > width) {
      if (current) lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/** Builds a one-page, openable PDF with a real title and body — not an empty stub. */
function writeSimplePdf(filePath: string, title: string, paragraphs: string[]): number {
  const lines: string[] = [];
  lines.push(...wrapLine(title, 70));
  lines.push("");
  for (const paragraph of paragraphs) {
    if (!paragraph) {
      lines.push("");
      continue;
    }
    lines.push(...wrapLine(paragraph));
  }

  const ops: string[] = ["BT", "/F1 16 Tf", "72 750 Td", `(${pdfEscape(lines[0] ?? title)}) Tj`];
  ops.push("/F1 11 Tf");
  for (const line of lines.slice(1)) {
    ops.push("0 -16 Td");
    ops.push(`(${pdfEscape(line)}) Tj`);
  }
  ops.push("ET");
  const stream = ops.join("\n");

  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
  ];

  let body = "%PDF-1.4\n";
  const offsets = [0];
  for (const object of objects) {
    offsets.push(Buffer.byteLength(body, "latin1"));
    body += object;
  }
  const xrefOffset = Buffer.byteLength(body, "latin1");
  const xrefLines = ["xref", "0 6", "0000000000 65535 f "];
  for (const offset of offsets.slice(1)) {
    xrefLines.push(`${String(offset).padStart(10, "0")} 00000 n `);
  }
  body += `${xrefLines.join("\n")}\ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, body, "latin1");
  return fs.statSync(filePath).size;
}

function pdfAttachment(
  id: string,
  storedName: string,
  fileName: string,
  title: string,
  body: string[],
): DemoAttachment {
  return { id, storedName, fileName, mimeType: "application/pdf", title, body };
}

/**
 * Demo meetings, calls, messages, minutes, attachments, and tasks.
 * Seed IDs are fixtures: re-running seed refreshes their content so the CEO
 * dashboard always has a full, realistic Upcoming Activities list.
 */
export async function seedDemoEngagements(people: SeedDemoPeople, atHour: (day: number, hour: number, minute?: number) => Date): Promise<void> {
  const {
    admin,
    ceo,
    ceoOffice,
    cxGroup,
    omar,
    basem,
    sara,
    khalid,
    lama,
    faisal,
    nour,
    yousef,
    reem,
    tariq,
  } = people;

  const oldAttachments = await prisma.communicationAttachment.findMany({ select: { storedName: true } });
  for (const file of oldAttachments) deleteAttachmentFile(file.storedName);
  const oldTaskFiles = await prisma.taskAttachment.findMany({ select: { storedName: true } });
  for (const file of oldTaskFiles) {
    const stored = path.join(TASK_ATTACHMENTS_ROOT, path.basename(file.storedName));
    if (fs.existsSync(stored)) fs.unlinkSync(stored);
  }
  await prisma.taskAttachment.deleteMany();
  await prisma.task.deleteMany();
  await prisma.meetingMessage.deleteMany();
  await prisma.meetingMinute.deleteMany();
  await prisma.communicationAttachment.deleteMany();
  await prisma.communication.deleteMany();

  const laterToday = (): Date => {
    const planned = atHour(0, 16, 30);
    if (planned.getTime() > Date.now() + 30 * 60 * 1000) return planned;
    const soon = new Date(Date.now() + 2 * 60 * 60 * 1000);
    soon.setSeconds(0, 0);
    return soon;
  };

  await prisma.meetingMessageTemplate.upsert({
    where: { id: "seed-template-before" },
    update: {
      name: "Before-meeting reminder",
      bodyTemplate:
        "Reminder: the meeting with {{entityName}} is on {{meetingDate}}. Please review the agenda with {{contactPerson}} and confirm attendees.",
      offsetHours: 24,
      isActive: true,
    },
    create: {
      id: "seed-template-before",
      trigger: MeetingMessageTrigger.BEFORE,
      name: "Before-meeting reminder",
      bodyTemplate:
        "Reminder: the meeting with {{entityName}} is on {{meetingDate}}. Please review the agenda with {{contactPerson}} and confirm attendees.",
      offsetHours: 24,
      isActive: true,
    },
  });
  await prisma.meetingMessageTemplate.upsert({
    where: { id: "seed-template-after" },
    update: {
      name: "After-meeting follow-up",
      bodyTemplate:
        "Thank you for meeting with {{entityName}}. Please share minutes, owners, and due dates with {{contactPerson}} within one business day.",
      isActive: true,
    },
    create: {
      id: "seed-template-after",
      trigger: MeetingMessageTrigger.AFTER,
      name: "After-meeting follow-up",
      bodyTemplate:
        "Thank you for meeting with {{entityName}}. Please share minutes, owners, and due dates with {{contactPerson}} within one business day.",
      offsetHours: 0,
      isActive: true,
    },
  });

  const E = {
    sample: "seed-business-entity-1",
    northwind: "seed-business-entity-2",
    blueHorizon: "seed-business-entity-3",
    atlas: "seed-business-entity-4",
    greenValley: "seed-business-entity-5",
    falcon: "seed-business-entity-6",
    silverline: "seed-business-entity-7",
    crescent: "seed-business-entity-8",
    harbor: "seed-business-entity-9",
    meridian: "seed-business-entity-10",
    cedar: "seed-business-entity-11",
  } as const;

  const communications: DemoCommunication[] = [
    {
      id: "seed-communication-1",
      type: "MEETING",
      status: "SCHEDULED",
      scheduledAt: atHour(-1, 10, 0),
      durationMinutes: 60,
      entityId: E.sample,
      attendeeIndexes: [1, 3, 7],
      participantIds: [omar.id, basem.id, ceoOffice.id],
      coordinatorId: omar.id,
      meetingMode: "ONLINE",
      meetingLink: "https://teams.microsoft.com/l/meetup-join/sample-client-kickoff",
      minute: {
        summary:
          "**Kickoff — Sample Client Co. partnership**\n\n- Confirm 2026 account plan and named executive sponsor\n- Walk through Nafath / Yaqeen onboarding sequence\n- Align on weekly steering until go-live\n- Capture open commercial questions for Legal",
      },
      attachments: [
        pdfAttachment(
          "seed-att-sample-agenda",
          "seed-sample-client-meeting-agenda.pdf",
          "Meeting Agenda.pdf",
          "Sample Client Co. — Kickoff Meeting Agenda",
          [
            "Date: yesterday 10:00 AST  |  Duration: 60 minutes  |  Online (Microsoft Teams)",
            "Organizer: Omar (Elm)  |  Coordinator: Omar",
            "",
            "1. Welcome and introductions (5 min)",
            "2. Partnership objectives for 2026 (15 min)",
            "3. Product onboarding: Nafath and Yaqeen (20 min)",
            "4. Steering cadence, owners, and risks (15 min)",
            "5. Next steps and close (5 min)",
            "",
            "Please review the attached requirements before the call so we can leave with a signed working plan.",
          ],
        ),
      ],
    },
    {
      id: "seed-communication-2",
      type: "CALL",
      status: "COMPLETED",
      scheduledAt: atHour(-3, 9, 30),
      durationMinutes: 35,
      entityId: E.northwind,
      attendeeIndexes: [4, 6],
      participantIds: [omar.id, sara.id],
      coordinatorId: omar.id,
      notes:
        "**Purpose:** Discovery call to confirm Northwind Trading's customs-clearance pain points before the commercial proposal.\n\n**Discussion:** Yasir walked through delayed muqeem-linked shipments at Jeddah Islamic Port. Average dwell is 18 hours versus the 6-hour target in the current SLA. IT is ready to pilot E-Auth in September if procurement signs off.\n\n**Outcome:** Elm will send a two-option commercial paper (standard vs. priority desk) by Wednesday. Yasir will nominate a technical counterpart from Northwind IT.",
    },
    {
      id: "seed-communication-3",
      type: "CALL",
      status: "SCHEDULED",
      scheduledAt: atHour(2, 13, 0),
      durationMinutes: 30,
      entityId: E.atlas,
      attendeeIndexes: [1, 4],
      participantIds: [basem.id, sara.id, ceo.id],
      coordinatorId: basem.id,
      notes:
        "**Purpose:** Pre-QBR alignment with Atlas Retail — confirm attendees, blocked-service owners, and the numbers we will put in front of the CEO.\n\n**Agenda for the call:**\n- Confirm Faris (CEO) and Yasir (CTO) for Thursday's review\n- Name an Atlas owner for Absher Business unblocking\n- Agree the YTD revenue slide (12.2M SAR vs 21.4M in 2025)\n- Confirm whether Legal can join the Qiwa onboarding discussion",
    },
    {
      id: "seed-communication-4",
      type: "MEETING",
      status: "SCHEDULED",
      scheduledAt: atHour(5, 11, 0),
      durationMinutes: 90,
      entityId: E.blueHorizon,
      attendeeIndexes: [1, 7, 11],
      participantIds: [admin.id, khalid.id, ceo.id, ceoOffice.id],
      coordinatorId: khalid.id,
      meetingMode: "OFFLINE",
      location: "elm HQ, Riyadh — Meeting Room 3 (Executive floor)",
      minute: {
        summary:
          "**Contract renewal negotiation — Blue Horizon Partners**\n\n- Review 12-month partnership performance versus the original SOW\n- Three commercial options: like-for-like, expanded Integrated Solution bundle, 24-month term with volume discount\n- SLA amendment: incident response from 8 hours to 4 hours for P1\n- Auto-renewal clause and termination for convenience\n- Decision: preferred option to take to Blue Horizon's board",
      },
      attachments: [
        pdfAttachment(
          "seed-att-bluehorizon-terms",
          "seed-blue-horizon-renewal-term-sheet.pdf",
          "Client Proposal.pdf",
          "Blue Horizon Partners — Renewal Term Sheet",
          [
            "Prepared for: Faris Al-Otaibi, Partnership Manager",
            "Prepared by: Khalid, Elm Integrated Solution",
            "",
            "Option A — Like-for-like (12 months): current basket, 4% indexation.",
            "Option B — Expanded bundle (12 months): add Digital Document + national-address APIs, 9% uplift, dedicated CSM.",
            "Option C — 24-month term: Option B scope, 6% uplift, volume band at 8M SAR.",
            "",
            "SLA: P1 response 4 hours, P2 8 hours. Quarterly executive review hosted at Elm HQ.",
            "Legal items: auto-renewal with 90-day notice; termination for convenience after month 12 on Option C only.",
          ],
        ),
      ],
    },
    {
      id: "seed-communication-5",
      type: "CALL",
      status: "COMPLETED",
      scheduledAt: atHour(-6, 15, 30),
      durationMinutes: 22,
      entityId: E.greenValley,
      attendeeIndexes: [8],
      participantIds: [lama.id, cxGroup.id],
      coordinatorId: lama.id,
      notes:
        "**Purpose:** Support escalation follow-up after two failed National Address batch uploads last week.\n\n**Outcome:** Root cause was a stale certificate on Green Valley's SFTP client. Lama walked Reema through renewal. The failed batches were re-queued and cleared the same afternoon. No customer-facing impact after 16:10.\n\n**Next step:** CX Group will send a one-page runbook so Green Valley's night-shift can renew certificates without waiting for Elm.",
    },
    {
      id: "seed-communication-6",
      type: "MESSAGE",
      status: "SCHEDULED",
      scheduledAt: laterToday(),
      entityId: E.falcon,
      attendeeIndexes: [3, 7],
      participantIds: [faisal.id, nour.id, ceoOffice.id],
      coordinatorId: faisal.id,
      notes:
        "**Subject: Q3 SLA amendment — Falcon Logistics peak-season capacity**\n\nDear Bandar,\n\nFollowing last week's operations review, please find the proposed SLA amendment covering the Ramadan and Hajj peak windows.\n\nWe are proposing:\n- Guaranteed same-day clearance for government-priority consignments\n- A dedicated Elm operations desk from 20 Aug to 30 Sep\n- Weekly volume forecasts due each Tuesday at 12:00 AST\n\nPlease confirm by Thursday if Legal can turn this around before the 1 Sep cutover.\n\nKind regards,\nFaisal\nAccount Manager, Elm",
      attachments: [
        pdfAttachment(
          "seed-att-falcon-sla",
          "seed-falcon-logistics-sla-amendment.pdf",
          "Falcon_Logistics_SLA_Amendment.pdf",
          "Falcon Logistics Co. — Q3 Peak-Season SLA Amendment",
          [
            "Parties: Elm Information Security Co. and Falcon Logistics Co.",
            "Coverage window: 20 August – 30 September",
            "",
            "1. Same-day clearance for consignments flagged government-priority before 14:00 AST.",
            "2. Dedicated Elm operations desk (Nour + on-call engineer) 08:00–22:00 AST, 7 days.",
            "3. Falcon to submit weekly volume forecasts by Tuesday 12:00 AST.",
            "4. P1 incidents: 30-minute acknowledgement, 2-hour workaround.",
            "",
            "This amendment sits on top of the master services agreement dated 12 March 2025 and does not change fees outside the peak window.",
          ],
        ),
      ],
    },
    {
      id: "seed-communication-7",
      type: "MEETING",
      status: "CANCELLED",
      scheduledAt: atHour(-2, 14, 0),
      durationMinutes: 45,
      entityId: E.silverline,
      attendeeIndexes: [7],
      participantIds: [yousef.id],
      coordinatorId: yousef.id,
      meetingMode: "ONLINE",
      meetingLink: "https://meet.google.com/silverline-renewal",
      notes:
        "Silverline asked to postpone the renewal discussion — their engagement director is travelling. Yousef will propose three new slots next week.",
      minute: {
        summary:
          "**Renewal discussion — postponed by Silverline Consulting**\n\nClient cancelled the same morning. No minutes taken. Reschedule once Aisha confirms availability.",
      },
    },
    {
      id: "seed-communication-8",
      type: "MEETING",
      status: "SCHEDULED",
      scheduledAt: atHour(10, 9, 0),
      durationMinutes: 120,
      entityId: E.crescent,
      attendeeIndexes: [3, 6, 8],
      participantIds: [omar.id, reem.id, tariq.id],
      coordinatorId: reem.id,
      meetingMode: "OFFLINE",
      location: "Crescent Manufacturing plant, Dammam — Training hall, Gate 2",
      minute: {
        summary:
          "**Onboarding session — new production line, Crescent Manufacturing**\n\n- Site induction and visitor-badge protocol\n- Walk the new line against the National Address + Muqeem integration points\n- Confirm shift-handover contacts for the first 30 days\n- Review the production-line onboarding checklist with Plant Manager Talal\n- Capture any OT/IT network constraints before go-live",
      },
      attachments: [
        pdfAttachment(
          "seed-att-crescent-checklist",
          "seed-crescent-onboarding-checklist.pdf",
          "Crescent_Plant_Onboarding_Checklist.pdf",
          "Crescent Manufacturing — Plant Onboarding Checklist",
          [
            "Site: Dammam plant, Gate 2  |  Date: plant visit 09:00–11:00 AST",
            "Elm attendees: Omar, Reem (coordinator), Tariq",
            "",
            "Before arrival: visitor badges confirmed with security; PPE issued at Gate 2.",
            "On site: walk the new line; verify Muqeem person-status calls from the kiosk; confirm National Address print on dispatch notes.",
            "Handover: name a Crescent shift lead per shift for the first 30 days.",
            "Exit criteria: checklist signed by Plant Manager; open OT/IT items logged with owners.",
          ],
        ),
      ],
    },
    {
      id: "seed-communication-9",
      type: "CALL",
      status: "SCHEDULED",
      scheduledAt: atHour(14, 12, 30),
      durationMinutes: 45,
      entityId: E.harbor,
      attendeeIndexes: [5, 1],
      participantIds: [basem.id, ceo.id],
      coordinatorId: basem.id,
      notes:
        "**Purpose:** Budget review for Harbor Point's next fiscal year — confirm the envelope for Digital Identity expansion and the Q4 executive workshop.\n\n**To cover:**\n- Last year's close versus the 2026 ask\n- Whether Finance will ring-fence the Digital Identity tranche or keep it inside the general IT budget\n- Preferred week in November for the CEO-to-CEO workshop",
    },
    {
      id: "seed-communication-10",
      type: "MESSAGE",
      status: "COMPLETED",
      scheduledAt: atHour(-10, 10, 0),
      entityId: E.meridian,
      attendeeIndexes: [6, 2],
      participantIds: [khalid.id, sara.id],
      coordinatorId: khalid.id,
      notes:
        "**Subject: Meridian Tech — E-Auth integration pack**\n\nHi Salem,\n\nAs promised after Tuesday's working session, here is the integration documentation for E-Auth in your UAT environment:\n- Endpoint list and IP allowlist for your Riyadh DC\n- Certificate exchange steps (valid 12 months)\n- Sample payloads for person-status and document-verify\n- Elm support hours during the 14-day soak\n\nPlease have your IT manager confirm receipt and raise any firewall exceptions before 27 Aug. Sara is copied and will host the go-live checklist call next week.\n\nRegards,\nKhalid",
      attachments: [
        pdfAttachment(
          "seed-att-meridian-reqs",
          "seed-meridian-business-requirements.pdf",
          "Business Requirements.pdf",
          "Meridian Tech Solutions — E-Auth Business Requirements",
          [
            "Document owner: Khalid (Elm)  |  Counterpart: Salem Al-Malki, IT Manager",
            "Environment: Meridian UAT, Riyadh data centre",
            "",
            "BR-1: Person-status lookup under 800 ms at p95 for 50 concurrent calls.",
            "BR-2: Document-verify accepts PDF/A up to 10 MB and returns a signed receipt.",
            "BR-3: Certificate rotation with 30-day overlap; Elm issues the new cert, Meridian installs.",
            "BR-4: Soak period of 14 calendar days with daily error-budget report.",
            "BR-5: Production cutover only after UAT sign-off by Meridian IT and Elm Integrated Solution.",
            "",
            "Out of scope for this release: Absher Business and Qiwa connectors.",
          ],
        ),
      ],
    },
    {
      id: "seed-communication-atlas-review",
      type: "MEETING",
      status: "COMPLETED",
      scheduledAt: atHour(-12, 10, 0),
      durationMinutes: 90,
      entityId: E.atlas,
      attendeeIndexes: [1, 2, 4],
      participantIds: [omar.id, ceo.id, ceoOffice.id],
      coordinatorId: omar.id,
      meetingMode: "OFFLINE",
      location: "Atlas Retail HQ, Riyadh — 18th floor boardroom",
      minute: {
        summary:
          "**Mid-year business review — Atlas Retail Group**\n\nRevenue is tracking at 12.2M SAR YTD (57% of the 21.4M 2025 close). Seven services are live. Digital Document and Absher Business remain blocked in compliance review.\n\n**Decisions**\n- Compliance to finish Digital Document review by 31 Aug, with a named Elm owner (Omar)\n- Atlas CTO to appoint an Absher Business counterpart this week\n- Qiwa onboarding stays on the Q3 plan, gated on Digital Document unblocking\n- CEO Office to join the September expansion workshop for two additional branches",
        decisions:
          "Unblock Digital Document by 31 Aug; name Absher Business owner; confirm Q3 expansion review date.",
      },
      attachments: [
        pdfAttachment(
          "seed-att-atlas-minutes",
          "seed-atlas-meeting-minutes.pdf",
          "Meeting Minutes.pdf",
          "Atlas Retail Group — Mid-Year Review Minutes",
          [
            "Date: 12 days ago  |  Location: Atlas Retail HQ, Riyadh  |  Duration: 90 minutes",
            "Elm: Omar (coordinator), CEO, CEO Office. Atlas: Faris (CEO), Yasir (CTO), Procurement.",
            "",
            "YTD revenue 12.2M SAR vs 21.4M in 2025. Basket: 7 active, 2 blocked, 1 planned (Qiwa).",
            "Blocked: Digital Document and Absher Business, both in compliance review.",
            "",
            "Actions: Omar escalates Digital Document to compliance (due in 3 days).",
            "Omar shares minutes (done). Follow-up commercial workshop in 7 days.",
            "CEO to call Atlas CEO on renewal timing. Ops to be messaged on Absher blockers.",
          ],
        ),
        pdfAttachment(
          "seed-att-atlas-proposal",
          "seed-atlas-client-proposal.pdf",
          "Client Proposal.pdf",
          "Atlas Retail Group — Q3 Expansion Proposal",
          [
            "Prepared for Faris Al-Otaibi, Chief Executive Officer",
            "",
            "Scope: unlock Digital Document and Absher Business, then onboard Qiwa in Q3.",
            "Commercial: no fee change on the current seven services; expansion branches priced on the existing volume band.",
            "Governance: monthly business review continues; quarterly executive touchpoint with Elm CEO.",
            "Ask of Atlas: named compliance counterpart and a decision on the two additional branches by the September workshop.",
          ],
        ),
      ],
      milestone: {
        id: "seed-milestone-atlas-ytd",
        kind: MilestoneKind.ACHIEVEMENT,
        body:
          "Atlas Retail crossed 12.2M SAR YTD — already 57% of last year's close — with seven live services. Flagged to the CEO as a growth account that still needs executive cover on two blocked activations.",
        visibleAt: atHour(-12, 12, 0),
      },
    },
    {
      id: "seed-communication-11",
      type: "MEETING",
      status: "SCHEDULED",
      scheduledAt: atHour(1, 9, 30),
      durationMinutes: 90,
      entityId: E.atlas,
      attendeeIndexes: [1, 2, 5],
      participantIds: [ceo.id, omar.id, ceoOffice.id, sara.id],
      coordinatorId: omar.id,
      meetingMode: "ONLINE",
      meetingLink: "https://teams.microsoft.com/l/meetup-join/atlas-q3-executive-qbr",
      minute: {
        summary:
          "**Q3 Executive Quarterly Business Review — Atlas Retail Group**\n\n- YTD revenue versus 2025 close and the 2026 run-rate\n- Status of Digital Document and Absher Business (blocked in compliance)\n- Qiwa onboarding window and branch-expansion conversation\n- Cadence: keep monthly MBR, confirm the September executive workshop date",
      },
      attachments: [
        pdfAttachment(
          "seed-att-atlas-qbr-agenda",
          "seed-atlas-q3-meeting-agenda.pdf",
          "Meeting Agenda.pdf",
          "Atlas Retail Group — Q3 Executive QBR Agenda",
          [
            "Thursday 09:30–11:00 AST  |  Microsoft Teams  |  Host: Elm CEO",
            "Elm: CEO, Omar (coordinator), CEO Office, Sara. Atlas: Faris (CEO), Yasir (CTO), Finance.",
            "",
            "09:30  Opening and relationship health (CEO)",
            "09:40  YTD commercial pack (Omar)",
            "10:00  Blocked activations — Digital Document & Absher Business",
            "10:25  Qiwa onboarding and two-branch expansion",
            "10:45  Decisions, owners, and close",
            "",
            "Pre-read: mid-year minutes and the Q3 expansion proposal, both attached to the calendar event.",
          ],
        ),
      ],
    },
    {
      id: "seed-communication-12",
      type: "CALL",
      status: "SCHEDULED",
      scheduledAt: atHour(1, 14, 0),
      durationMinutes: 25,
      entityId: E.northwind,
      attendeeIndexes: [4],
      participantIds: [omar.id, sara.id],
      coordinatorId: sara.id,
      notes:
        "**Purpose:** Pricing clarification after the discovery call — walk Yasir through the standard vs. priority-desk options before procurement drafts the RFQ.\n\n**To confirm on the call:** preferred option, target start date, and whether Northwind Legal needs the SLA in Arabic this round.",
    },
    {
      id: "seed-communication-13",
      type: "MESSAGE",
      status: "SCHEDULED",
      scheduledAt: atHour(2, 16, 30),
      entityId: E.harbor,
      attendeeIndexes: [10, 5],
      participantIds: [basem.id, nour.id],
      coordinatorId: basem.id,
      notes:
        "**Subject: Harbor Point — contract redlines on Digital Identity expansion**\n\nDear Nawal,\n\nThank you for sending Finance's comments on the Digital Identity expansion. We have reviewed the redlines with Elm Legal and can accept:\n- Payment terms moving from 30 to 45 days\n- The liability cap at 12 months of fees\n\nWe cannot accept unlimited consequential damages. We propose the standard cap plus a named-data incident rider, which is the same language Atlas and Falcon already signed.\n\nA comparison copy is attached. Happy to jump on a call with your counsel this week if useful.\n\nBest regards,\nBasem",
      attachments: [
        pdfAttachment(
          "seed-att-harbor-redlines",
          "seed-harbor-point-contract-redlines.pdf",
          "Harbor_Point_Contract_Redlines.pdf",
          "Harbor Point Enterprises — Digital Identity Contract Redlines",
          [
            "Elm Legal review of Finance comments received from Nawal Al-Shehri.",
            "",
            "Accepted: payment terms 45 days; liability cap equal to 12 months of fees.",
            "Rejected: unlimited consequential damages.",
            "Counter: standard cap plus named-data incident rider (same form as Atlas Retail and Falcon Logistics).",
            "Governing law and venue unchanged (Kingdom of Saudi Arabia, Riyadh).",
            "",
            "Please return a clean copy if the counter is acceptable, or schedule a counsel call this week.",
          ],
        ),
      ],
    },
    {
      id: "seed-communication-14",
      type: "MEETING",
      status: "SCHEDULED",
      scheduledAt: atHour(3, 10, 0),
      durationMinutes: 75,
      entityId: E.cedar,
      attendeeIndexes: [1, 3, 6],
      participantIds: [tariq.id, reem.id, ceo.id],
      coordinatorId: reem.id,
      meetingMode: "OFFLINE",
      location: "Cedar Ridge Holdings, King Abdullah Financial District — Boardroom B",
      minute: {
        summary:
          "**Executive site visit — Cedar Ridge Holdings**\n\n- Walk the current Digital Identity rollout across eight products in their portfolio\n- Review annual renewal (92%) and payment-commitment score\n- Discuss the next product they want on the basket (Absher Business vs. Qiwa)\n- Confirm whether the CEO should join the October partnership council",
      },
    },
    {
      id: "seed-communication-15",
      type: "MEETING",
      status: "SCHEDULED",
      scheduledAt: atHour(4, 11, 0),
      durationMinutes: 60,
      entityId: E.sample,
      attendeeIndexes: [1, 2, 9],
      participantIds: [omar.id, basem.id, ceo.id],
      coordinatorId: omar.id,
      meetingMode: "ONLINE",
      meetingLink: "https://teams.microsoft.com/l/meetup-join/sample-client-product-expansion",
      minute: {
        summary:
          "**Product expansion workshop — Sample Client Co.**\n\n- Recap kickoff actions and open commercial questions\n- Scope Yaqeen + Digital Document for Q4\n- Data that still needs updating on the account (budget size, satisfaction)\n- Agree a date for the Q3 renewal conversation the account owner already flagged",
      },
      attachments: [
        pdfAttachment(
          "seed-att-sample-requirements",
          "seed-sample-client-business-requirements.pdf",
          "Business Requirements.pdf",
          "Sample Client Co. — Q4 Product Expansion Requirements",
          [
            "Workshop: online, 60 minutes  |  Elm coordinator: Omar",
            "",
            "In scope: Yaqeen person-status and Digital Document issuance for the Riyadh HQ tenant.",
            "Volumes: 12,000 person-status calls / month; 1,800 documents / month in year one.",
            "Integrations: existing Nafath session; no new IdP.",
            "Success: UAT sign-off in October, production in November, first monthly MBR in December.",
            "Open commercial: volume band and whether Digital Document is billed per-document or in the platform fee.",
          ],
        ),
      ],
    },
    {
      id: "seed-communication-16",
      type: "CALL",
      status: "SCHEDULED",
      scheduledAt: atHour(7, 9, 0),
      durationMinutes: 20,
      entityId: E.falcon,
      attendeeIndexes: [3],
      participantIds: [faisal.id, nour.id],
      coordinatorId: nour.id,
      notes:
        "**Purpose:** Peak-season capacity check with Falcon Logistics — confirm the dedicated desk roster and whether Friday volumes will exceed the 1,200-consignment band.\n\n**If yes:** Nour will add a second on-call engineer for the two Hajj weekends.",
    },
    {
      id: "seed-communication-17",
      type: "MESSAGE",
      status: "SCHEDULED",
      scheduledAt: atHour(8, 15, 0),
      entityId: E.meridian,
      attendeeIndexes: [6, 2],
      participantIds: [khalid.id, sara.id],
      coordinatorId: sara.id,
      notes:
        "**Subject: E-Auth go-live checklist — Meridian Tech UAT sign-off**\n\nHi Salem,\n\nThe soak period ends this week. Please confirm the items below so we can book the production cutover:\n- Firewall exceptions for the Riyadh DC allowlist — done / pending\n- Certificate installed in UAT — done / pending\n- p95 person-status under 800 ms in the last 48 hours — attach the report\n- Named on-call from Meridian IT for the first 72 hours after cutover\n\nSara will host a 20-minute checklist call once you reply. If anything is still red we will slip cutover by one week rather than go live with an open P1 risk.\n\nThank you,\nKhalid",
    },
    {
      id: "seed-communication-18",
      type: "MEETING",
      status: "SCHEDULED",
      scheduledAt: atHour(11, 11, 30),
      durationMinutes: 45,
      entityId: E.silverline,
      attendeeIndexes: [7, 1],
      participantIds: [yousef.id, lama.id, ceoOffice.id],
      coordinatorId: yousef.id,
      meetingMode: "ONLINE",
      meetingLink: "https://meet.google.com/silverline-engagement-reset",
      minute: {
        summary:
          "**Engagement reset — Silverline Consulting**\n\n- Recover the cancelled renewal discussion\n- Confirm remaining term, unused professional-services days, and the Q4 workshop they postponed\n- Decide whether to keep the current CSM (Yousef) or dual-run with CX Group for 60 days",
      },
    },
    {
      id: "seed-communication-19",
      type: "MEETING",
      status: "SCHEDULED",
      scheduledAt: atHour(16, 10, 0),
      durationMinutes: 60,
      entityId: E.greenValley,
      attendeeIndexes: [1, 8],
      participantIds: [lama.id, cxGroup.id, ceo.id],
      coordinatorId: lama.id,
      meetingMode: "ONLINE",
      meetingLink: "https://teams.microsoft.com/l/meetup-join/green-valley-renewal",
      minute: {
        summary:
          "**Renewal conversation — Green Valley Suppliers**\n\n- Health: end-user, Tier 3, two products, recent SFTP incident now closed\n- Offer: 12-month renewal with the certificate-runbook included, no fee increase\n- Ask: raise payment commitment and nominate a second technical contact\n- CEO joins for the first 15 minutes as a relationship reset after the escalation",
      },
    },
    {
      id: "seed-communication-20",
      type: "MESSAGE",
      status: "COMPLETED",
      scheduledAt: atHour(-4, 11, 15),
      entityId: E.blueHorizon,
      attendeeIndexes: [7, 11],
      participantIds: [khalid.id, admin.id],
      coordinatorId: khalid.id,
      notes:
        "**Subject: Pre-read for Thursday's renewal negotiation**\n\nDear Faris,\n\nAhead of Thursday's session at Elm HQ I am sharing:\n- The three commercial options we will walk through with your board\n- The proposed SLA amendment (P1 response to 4 hours)\n- Legal's note on auto-renewal and termination for convenience\n\nPlease let us know if anyone from Blue Horizon Finance should join Room 3. Khalid will meet you in reception at 10:45.\n\nRegards,\nKhalid",
      attachments: [
        pdfAttachment(
          "seed-att-bluehorizon-preread",
          "seed-blue-horizon-meeting-agenda.pdf",
          "Meeting Agenda.pdf",
          "Blue Horizon Partners — Renewal Negotiation Agenda",
          [
            "Thursday 11:00–12:30 AST  |  elm HQ, Riyadh, Meeting Room 3",
            "Elm: Admin, Khalid (coordinator), CEO, CEO Office.",
            "",
            "11:00  Performance versus original SOW",
            "11:20  Commercial options A / B / C",
            "11:50  SLA amendment and legal clauses",
            "12:15  Preferred option and board next steps",
          ],
        ),
      ],
    },
    {
      id: "seed-communication-21",
      type: "CALL",
      status: "COMPLETED",
      scheduledAt: atHour(-8, 16, 0),
      durationMinutes: 18,
      entityId: E.cedar,
      attendeeIndexes: [1],
      participantIds: [reem.id, tariq.id],
      coordinatorId: reem.id,
      notes:
        "**Purpose:** Confirm logistics for the Cedar Ridge executive site visit.\n\n**Outcome:** Boardroom B is booked. Visitor parking is B2, spaces 14–16. Their CEO wants the Digital Identity walkthrough first, then the product-basket conversation. Reem will send the attendee list to reception by Monday.",
    },
    {
      id: "seed-communication-22",
      type: "MEETING",
      status: "COMPLETED",
      scheduledAt: atHour(-18, 13, 0),
      durationMinutes: 60,
      entityId: E.harbor,
      attendeeIndexes: [1, 5],
      participantIds: [basem.id, nour.id],
      coordinatorId: basem.id,
      meetingMode: "ONLINE",
      meetingLink: "https://teams.microsoft.com/l/meetup-join/harbor-point-h1-close",
      minute: {
        summary:
          "**H1 close — Harbor Point Enterprises**\n\nClosed the half-year commercial pack. Finance asked for 45-day payment terms on the Digital Identity expansion; Legal to respond in writing. Agreed a CEO-level budget call in two weeks to lock the 2027 envelope.",
      },
    },
  ];

  const entityIds = [...new Set(communications.map((c) => c.entityId))];
  const entities = await prisma.businessEntity.findMany({
    where: { id: { in: entityIds } },
    select: { id: true, name: true, type: true, email: true, phone: true },
  });
  const entityById = new Map(entities.map((entity) => [entity.id, entity]));

  for (const comm of communications) {
    const entity = entityById.get(comm.entityId);
    if (!entity) continue;
    const attendeeIds = comm.attendeeIndexes.map((index) => attendeeId(comm.entityId, index));
    const attendees = await prisma.businessEntityAttendee.findMany({
      where: { id: { in: attendeeIds } },
    });
    const primary = attendees[0];
    const participantIds = [...new Set([comm.coordinatorId, ...comm.participantIds])];

    await prisma.communication.upsert({
      where: { id: comm.id },
      create: {
        id: comm.id,
        type: comm.type,
        status: comm.status,
        scheduledAt: comm.scheduledAt,
        durationMinutes: comm.durationMinutes ?? null,
        businessEntityId: entity.id,
        organization: entity.name,
        businessPartnerType: entity.type,
        contactPerson: primary?.name ?? entity.name,
        position: primary?.position ?? "Business Partner",
        contactEmail: primary?.email ?? entity.email,
        contactPhone: primary?.phone ?? entity.phone,
        notes: comm.notes ?? null,
        meetingMode: comm.meetingMode ?? null,
        meetingLink: comm.meetingLink ?? null,
        location: comm.location ?? null,
        coordinatorId: comm.coordinatorId,
        participants: { connect: participantIds.map((id) => ({ id })) },
        entityAttendees: { connect: attendees.map((row) => ({ id: row.id })) },
      },
      update: {
        type: comm.type,
        status: comm.status,
        scheduledAt: comm.scheduledAt,
        durationMinutes: comm.durationMinutes ?? null,
        businessEntityId: entity.id,
        organization: entity.name,
        businessPartnerType: entity.type,
        contactPerson: primary?.name ?? entity.name,
        position: primary?.position ?? "Business Partner",
        contactEmail: primary?.email ?? entity.email,
        contactPhone: primary?.phone ?? entity.phone,
        notes: comm.notes ?? null,
        meetingMode: comm.meetingMode ?? null,
        meetingLink: comm.meetingLink ?? null,
        location: comm.location ?? null,
        coordinatorId: comm.coordinatorId,
        participants: { set: participantIds.map((id) => ({ id })) },
        entityAttendees: { set: attendees.map((row) => ({ id: row.id })) },
      },
    });

    if (comm.type === "MEETING" && comm.minute) {
      await prisma.meetingMinute.upsert({
        where: { communicationId: comm.id },
        create: {
          communicationId: comm.id,
          summary: comm.minute.summary,
          decisions: comm.minute.decisions ?? null,
          createdById: comm.coordinatorId,
        },
        update: {
          summary: comm.minute.summary,
          decisions: comm.minute.decisions ?? null,
        },
      });
    }

    for (const file of comm.attachments ?? []) {
      const filePath = path.join(ATTACHMENTS_ROOT, file.storedName);
      const sizeBytes = writeSimplePdf(filePath, file.title, file.body);

      await prisma.communicationAttachment.upsert({
        where: { id: file.id },
        create: {
          id: file.id,
          communicationId: comm.id,
          fileName: file.fileName,
          storedName: file.storedName,
          mimeType: file.mimeType,
          sizeBytes,
        },
        update: {
          fileName: file.fileName,
          storedName: file.storedName,
          mimeType: file.mimeType,
          sizeBytes,
        },
      });
    }

    if (comm.milestone) {
      await prisma.meetingMessage.upsert({
        where: { id: comm.milestone.id },
        create: {
          id: comm.milestone.id,
          communicationId: comm.id,
          trigger: MeetingMessageTrigger.MILESTONE,
          milestoneKind: comm.milestone.kind,
          body: comm.milestone.body,
          visibleAt: comm.milestone.visibleAt,
          createdById: ceo.id,
        },
        update: {
          body: comm.milestone.body,
          visibleAt: comm.milestone.visibleAt,
          milestoneKind: comm.milestone.kind,
        },
      });
    }
  }

  const meetingComms = communications.filter((c) => c.type === "MEETING");
  for (const [index, comm] of meetingComms.entries()) {
    const entity = entityById.get(comm.entityId);
    const entityName = entity?.name ?? comm.id;
    const beforeDepartment = WRITER_DEPARTMENTS[index % WRITER_DEPARTMENTS.length];
    const afterDepartment = WRITER_DEPARTMENTS[(index + 1) % WRITER_DEPARTMENTS.length];
    const afterStatus = comm.status === "COMPLETED" ? TaskStatus.DONE : TaskStatus.OPEN;
    const beforeDue = new Date(comm.scheduledAt.getTime() - 24 * 60 * 60 * 1000);
    const afterDue = new Date(comm.scheduledAt.getTime() + 24 * 60 * 60 * 1000);

    await prisma.task.upsert({
      where: { id: `seed-task-writer-before-${comm.id}` },
      create: {
        id: `seed-task-writer-before-${comm.id}`,
        type: TaskType.MEETING_ACTION,
        actionType: TaskActionType.MESSAGE,
        meetingTiming: TaskMeetingTiming.BEFORE,
        department: beforeDepartment,
        title: writerTitle(TaskMeetingTiming.BEFORE, beforeDepartment),
        description: beforeWriterCopy(entityName, beforeDepartment),
        status: comm.status === "CANCELLED" ? TaskStatus.CANCELLED : TaskStatus.OPEN,
        dueDate: beforeDue,
        assigneeId: comm.coordinatorId,
        createdById: admin.id,
        communicationId: comm.id,
        businessEntityId: comm.entityId,
      },
      update: {},
    });
    await prisma.task.upsert({
      where: { id: `seed-task-writer-after-${comm.id}` },
      create: {
        id: `seed-task-writer-after-${comm.id}`,
        type: TaskType.MEETING_ACTION,
        actionType: TaskActionType.MESSAGE,
        meetingTiming: TaskMeetingTiming.AFTER,
        department: afterDepartment,
        title: writerTitle(TaskMeetingTiming.AFTER, afterDepartment),
        description: afterWriterCopy(entityName, afterDepartment),
        status: comm.status === "CANCELLED" ? TaskStatus.CANCELLED : afterStatus,
        dueDate: afterDue,
        assigneeId: comm.coordinatorId,
        createdById: admin.id,
        communicationId: comm.id,
        businessEntityId: comm.entityId,
        completedAt: afterStatus === TaskStatus.DONE ? afterDue : null,
        resolutionDescription:
          afterStatus === TaskStatus.DONE
            ? `Follow-up note sent to ${entityName} attendees; acknowledgements received.`
            : null,
      },
      update: {},
    });
  }

  const meetingsMissingCoordinator = await prisma.communication.findMany({
    where: { type: "MEETING", coordinatorId: null },
    include: { participants: { select: { id: true } } },
  });
  for (const meeting of meetingsMissingCoordinator) {
    const first = meeting.participants[0]?.id;
    if (!first) continue;
    await prisma.communication.update({
      where: { id: meeting.id },
      data: { coordinatorId: first },
    });
  }

  const tasks: DemoTask[] = [
    {
      id: "seed-task-meeting-1a",
      type: TaskType.MEETING_ACTION,
      actionType: TaskActionType.EMAIL,
      title: "Send kickoff deck and agenda",
      description:
        "Share the kickoff presentation, Meeting Agenda.pdf, and proposed 2026 account plan with Sample Client Co. attendees after the Teams session.",
      status: TaskStatus.OPEN,
      dueDate: atHour(2, 17, 0),
      assigneeId: omar.id,
      createdById: admin.id,
      communicationId: "seed-communication-1",
      businessEntityId: E.sample,
    },
    {
      id: "seed-task-meeting-1b",
      type: TaskType.MEETING_ACTION,
      actionType: TaskActionType.FOLLOW_UP,
      title: "Collect stakeholder contact list",
      description: "Confirm decision-makers and the CC list for post-kickoff follow-up, including Legal and the named executive sponsor.",
      status: TaskStatus.IN_PROGRESS,
      dueDate: atHour(3, 12, 0),
      assigneeId: basem.id,
      createdById: admin.id,
      communicationId: "seed-communication-1",
      businessEntityId: E.sample,
    },
    {
      id: "seed-task-meeting-4a",
      type: TaskType.MEETING_ACTION,
      actionType: TaskActionType.OTHER,
      title: "Prepare renewal commercial options",
      description: "Draft three pricing options ahead of the Blue Horizon renewal negotiation, matching the term sheet attached to the meeting.",
      status: TaskStatus.OPEN,
      dueDate: atHour(4, 16, 0),
      assigneeId: khalid.id,
      createdById: admin.id,
      communicationId: "seed-communication-4",
      businessEntityId: E.blueHorizon,
    },
    {
      id: "seed-task-meeting-4b",
      type: TaskType.MEETING_ACTION,
      actionType: TaskActionType.FOLLOW_UP,
      title: "Legal review of renewal clause",
      description: "Have Legal confirm the auto-renewal, 4-hour P1 SLA, and termination-for-convenience language before Thursday.",
      status: TaskStatus.OPEN,
      dueDate: atHour(4, 11, 0),
      assigneeId: admin.id,
      createdById: admin.id,
      communicationId: "seed-communication-4",
      businessEntityId: E.blueHorizon,
    },
    {
      id: "seed-task-meeting-7a",
      type: TaskType.MEETING_ACTION,
      actionType: TaskActionType.CALL,
      title: "Reschedule Silverline renewal call",
      description: "Propose three new slots after the client postponed the renewal discussion. Keep Yousef as CSM unless they ask for CX dual-run.",
      status: TaskStatus.CANCELLED,
      dueDate: atHour(-1, 12, 0),
      assigneeId: yousef.id,
      createdById: admin.id,
      communicationId: "seed-communication-7",
      businessEntityId: E.silverline,
    },
    {
      id: "seed-task-meeting-8a",
      type: TaskType.MEETING_ACTION,
      actionType: TaskActionType.OTHER,
      title: "Prepare plant onboarding checklist",
      description: "Production-line onboarding checklist for the Crescent Manufacturing site visit, including Muqeem kiosk and National Address dispatch notes.",
      status: TaskStatus.OPEN,
      dueDate: atHour(8, 17, 0),
      assigneeId: omar.id,
      createdById: admin.id,
      communicationId: "seed-communication-8",
      businessEntityId: E.crescent,
    },
    {
      id: "seed-task-meeting-8b",
      type: TaskType.MEETING_ACTION,
      actionType: TaskActionType.FOLLOW_UP,
      title: "Confirm site access badges",
      description: "Coordinate visitor badges and PPE for Elm attendees at the Dammam plant (Gate 2) 24 hours before arrival.",
      status: TaskStatus.IN_PROGRESS,
      dueDate: atHour(9, 10, 0),
      assigneeId: reem.id,
      createdById: admin.id,
      communicationId: "seed-communication-8",
      businessEntityId: E.crescent,
    },
    {
      id: "seed-task-meeting-atlas-a",
      type: TaskType.MEETING_ACTION,
      actionType: TaskActionType.FOLLOW_UP,
      title: "Escalate blocked service activations",
      description: "Raise Digital Document and Absher Business blockers with compliance after the mid-year review. Target: Digital Document decision by 31 Aug.",
      status: TaskStatus.OPEN,
      dueDate: atHour(3, 15, 0),
      assigneeId: omar.id,
      createdById: admin.id,
      communicationId: "seed-communication-atlas-review",
      businessEntityId: E.atlas,
    },
    {
      id: "seed-task-meeting-atlas-b",
      type: TaskType.MEETING_ACTION,
      actionType: TaskActionType.EMAIL,
      title: "Share mid-year review minutes",
      description: "Distribute meeting minutes and action owners to Atlas Retail stakeholders, including Faris and Yasir.",
      status: TaskStatus.DONE,
      dueDate: atHour(-10, 17, 0),
      assigneeId: omar.id,
      createdById: admin.id,
      communicationId: "seed-communication-atlas-review",
      businessEntityId: E.atlas,
      completedAt: atHour(-10, 18, 0),
      resolutionDescription:
        "Minutes and the Q3 expansion proposal circulated to Faris, Yasir, and Atlas procurement. Faris acknowledged the 31 Aug Digital Document date in writing.",
    },
    {
      id: "seed-task-meeting-atlas-c",
      type: TaskType.MEETING_ACTION,
      actionType: TaskActionType.MEETING,
      title: "Schedule follow-up commercial workshop",
      description: "Book a working session with Atlas Retail to unlock blocked activations and lock the two-branch expansion conversation.",
      status: TaskStatus.OPEN,
      dueDate: atHour(7, 11, 0),
      assigneeId: omar.id,
      createdById: ceo.id,
      communicationId: "seed-communication-atlas-review",
      businessEntityId: E.atlas,
    },
    {
      id: "seed-task-meeting-atlas-d",
      type: TaskType.MEETING_ACTION,
      actionType: TaskActionType.CALL,
      meetingTiming: TaskMeetingTiming.AFTER,
      title: "Call Atlas CEO on renewal timing",
      description: "Confirm Faris's preferred window for renewal negotiation after the mid-year review and before the Q3 QBR.",
      status: TaskStatus.OPEN,
      dueDate: atHour(2, 14, 0),
      assigneeId: ceoOffice.id,
      createdById: ceo.id,
      communicationId: "seed-communication-atlas-review",
      businessEntityId: E.atlas,
    },
    {
      id: "seed-task-qbr-ceo-brief",
      type: TaskType.MEETING_ACTION,
      actionType: TaskActionType.CALL,
      meetingTiming: TaskMeetingTiming.BEFORE,
      department: MessageDepartment.CEO_OFFICE,
      title: "Brief the CEO before the Atlas QBR",
      description:
        "15-minute pre-brief: YTD 12.2M SAR, two blocked activations, ask for executive cover on Digital Document, and the September workshop date we want Faris to accept.",
      status: TaskStatus.OPEN,
      dueDate: atHour(1, 8, 30),
      assigneeId: ceoOffice.id,
      createdById: admin.id,
      communicationId: "seed-communication-11",
      businessEntityId: E.atlas,
    },
    {
      id: "seed-task-harbor-message",
      type: TaskType.MEETING_ACTION,
      actionType: TaskActionType.MESSAGE,
      department: MessageDepartment.INTEGRATED_SOLUTION,
      title: "Message – Integrated Solution",
      description: "Send the Digital Identity contract redlines to Harbor Point Finance and copy Elm Legal on the consequential-damages counter.",
      status: TaskStatus.IN_PROGRESS,
      dueDate: atHour(2, 16, 0),
      assigneeId: basem.id,
      createdById: admin.id,
      communicationId: "seed-communication-13",
      businessEntityId: E.harbor,
    },
    {
      id: "seed-task-falcon-sender",
      type: TaskType.MEETING_ACTION,
      actionType: TaskActionType.MESSAGE,
      department: MessageDepartment.MARKETING,
      title: "Message – Marketing",
      description: "Marketing to send Falcon Logistics the peak-season SLA amendment and confirm Legal's Thursday deadline in the customer newsletter slot.",
      status: TaskStatus.OPEN,
      dueDate: laterToday(),
      assigneeId: faisal.id,
      createdById: admin.id,
      communicationId: "seed-communication-6",
      businessEntityId: E.falcon,
    },
    {
      id: "seed-task-data-harbor-revenue",
      type: TaskType.DATA_UPDATE,
      title: "Update Harbor Point YTD revenue",
      description:
        "Finance closed H1 with Harbor Point. Enter the new total-revenue figure and refresh the satisfaction score after the budget call so the CEO dashboard is not a quarter behind.",
      status: TaskStatus.OPEN,
      dueDate: atHour(5, 17, 0),
      assigneeId: basem.id,
      createdById: admin.id,
      businessEntityId: E.harbor,
    },
    {
      id: "seed-task-data-crescent-attendees",
      type: TaskType.DATA_UPDATE,
      title: "Refresh Crescent Manufacturing attendee list",
      description:
        "Plant Manager asked for two new shift leads to be added before the Dammam visit. Update the entity attendee list and phone numbers so badges match reception.",
      status: TaskStatus.IN_PROGRESS,
      dueDate: atHour(8, 12, 0),
      assigneeId: reem.id,
      createdById: admin.id,
      businessEntityId: E.crescent,
    },
    {
      id: "seed-task-data-green-valley",
      type: TaskType.DATA_UPDATE,
      title: "Record Green Valley satisfaction after the incident",
      description:
        "After the SFTP certificate incident, capture the new satisfaction score and a short experience note on the entity so the renewal meeting with the CEO is not flying blind.",
      status: TaskStatus.OPEN,
      dueDate: atHour(12, 16, 0),
      assigneeId: lama.id,
      createdById: cxGroup.id,
      businessEntityId: E.greenValley,
    },
    {
      id: "seed-task-data-sample-budget",
      type: TaskType.DATA_UPDATE,
      title: "Confirm Sample Client budget size for Q4 expansion",
      description:
        "Account plan still shows a placeholder budget. Confirm customer budget size and strategic alignment before the product-expansion workshop so scoring does not underrate a Tier 1 account.",
      status: TaskStatus.OPEN,
      dueDate: atHour(3, 17, 0),
      assigneeId: omar.id,
      createdById: admin.id,
      businessEntityId: E.sample,
    },
    {
      id: "seed-task-northwind-proposal",
      type: TaskType.MEETING_ACTION,
      actionType: TaskActionType.EMAIL,
      title: "Send Northwind two-option commercial paper",
      description:
        "After the discovery call: send standard vs. priority-desk options, including the 6-hour dwell target and September E-Auth pilot window, to Yasir and procurement.",
      status: TaskStatus.DONE,
      dueDate: atHour(-1, 17, 0),
      assigneeId: omar.id,
      createdById: admin.id,
      communicationId: "seed-communication-2",
      businessEntityId: E.northwind,
      completedAt: atHour(-1, 16, 20),
      resolutionDescription:
        "Two-option paper sent to Yasir. He nominated Northwind IT's integration lead and asked for the Arabic SLA on the priority-desk option — to be confirmed on tomorrow's pricing call.",
    },
    {
      id: "seed-task-cedar-reception",
      type: TaskType.MEETING_ACTION,
      actionType: TaskActionType.FOLLOW_UP,
      title: "Send Cedar Ridge visitor list to reception",
      description: "Email the Elm attendee list (Tariq, Reem, CEO) and car plates to Cedar Ridge reception so B2 parking 14–16 is reserved.",
      status: TaskStatus.DONE,
      dueDate: atHour(-6, 12, 0),
      assigneeId: reem.id,
      createdById: admin.id,
      communicationId: "seed-communication-21",
      businessEntityId: E.cedar,
      completedAt: atHour(-6, 11, 40),
      resolutionDescription: "Reception confirmed Boardroom B and B2 spaces 14–16. Badge names match the entity attendee list.",
    },
  ];

  for (const task of tasks) {
    await prisma.task.upsert({
      where: { id: task.id },
      create: {
        id: task.id,
        type: task.type,
        actionType: task.actionType ?? null,
        meetingTiming: task.meetingTiming ?? null,
        department: task.department ?? null,
        title: task.title,
        description: task.description,
        status: task.status,
        dueDate: task.dueDate,
        assigneeId: task.assigneeId,
        createdById: task.createdById,
        communicationId: task.communicationId ?? null,
        businessEntityId: task.businessEntityId,
        completedAt: task.completedAt ?? (task.status === TaskStatus.DONE ? task.dueDate : null),
        resolutionDescription: task.resolutionDescription ?? null,
      },
      update: {
        type: task.type,
        actionType: task.actionType ?? null,
        meetingTiming: task.meetingTiming ?? null,
        department: task.department ?? null,
        title: task.title,
        description: task.description,
        status: task.status,
        dueDate: task.dueDate,
        assigneeId: task.assigneeId,
        communicationId: task.communicationId ?? null,
        businessEntityId: task.businessEntityId,
        completedAt: task.completedAt ?? (task.status === TaskStatus.DONE ? task.dueDate : null),
        resolutionDescription: task.resolutionDescription ?? null,
      },
    });
  }

  const proofStoredName = "seed-atlas-minutes-proof.txt";
  const proofPath = path.join(TASK_ATTACHMENTS_ROOT, proofStoredName);
  fs.mkdirSync(TASK_ATTACHMENTS_ROOT, { recursive: true });
  const proofBody =
    "Proof of circulation — Atlas Retail mid-year review\n\nSent to: Faris Al-Otaibi (CEO), Yasir Al-Fahad (CTO), Atlas procurement\nAttachments: Meeting Minutes.pdf, Client Proposal.pdf\nFaris acknowledged the 31 Aug Digital Document date by return email.\n";
  fs.writeFileSync(proofPath, proofBody, "utf8");
  await prisma.taskAttachment.upsert({
    where: { id: "seed-task-attachment-atlas-b" },
    update: {
      fileName: "atlas-minutes-acknowledgement.txt",
      storedName: proofStoredName,
      mimeType: "text/plain",
      sizeBytes: fs.statSync(proofPath).size,
    },
    create: {
      id: "seed-task-attachment-atlas-b",
      taskId: "seed-task-meeting-atlas-b",
      fileName: "atlas-minutes-acknowledgement.txt",
      storedName: proofStoredName,
      mimeType: "text/plain",
      sizeBytes: fs.statSync(proofPath).size,
      uploadedById: omar.id,
    },
  });

  await prisma.task.deleteMany({ where: { id: "seed-task-update-meeting-1" } });
}
