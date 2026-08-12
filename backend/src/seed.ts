import "dotenv/config";
import bcrypt from "bcryptjs";
import { BusinessEntityType, Role } from "@prisma/client";
import { prisma } from "./lib/prisma";

async function main() {
  const adminPasswordHash = await bcrypt.hash("Admin@123", 10);
  const memberPasswordHash = await bcrypt.hash("Member@123", 10);

  const admin = await prisma.user.upsert({
    where: { email: "admin@elm.sa" },
    update: {},
    create: {
      email: "admin@elm.sa",
      name: "Admin User",
      role: Role.ADMIN,
      passwordHash: adminPasswordHash,
    },
  });

  const omar = await prisma.user.upsert({
    where: { email: "omar@elm.sa" },
    update: {},
    create: {
      email: "omar@elm.sa",
      name: "Omar",
      role: Role.MEMBER,
      passwordHash: memberPasswordHash,
    },
  });

  const basem = await prisma.user.upsert({
    where: { email: "basem@elm.sa" },
    update: {},
    create: {
      email: "basem@elm.sa",
      name: "Basem",
      role: Role.MEMBER,
      passwordHash: memberPasswordHash,
    },
  });

  const mockMemberDefs = [
    { email: "sara@elm.sa", name: "Sara" },
    { email: "khalid@elm.sa", name: "Khalid" },
    { email: "lama@elm.sa", name: "Lama" },
    { email: "faisal@elm.sa", name: "Faisal" },
    { email: "nour@elm.sa", name: "Nour" },
    { email: "yousef@elm.sa", name: "Yousef" },
    { email: "reem@elm.sa", name: "Reem" },
    { email: "tariq@elm.sa", name: "Tariq" },
  ];

  const mockMembers = await Promise.all(
    mockMemberDefs.map((member) =>
      prisma.user.upsert({
        where: { email: member.email },
        update: {},
        create: {
          email: member.email,
          name: member.name,
          role: Role.MEMBER,
          passwordHash: memberPasswordHash,
        },
      }),
    ),
  );

  const allMembers = [omar, basem, ...mockMembers];

  const group = await prisma.group.upsert({
    where: { name: "Non Gov Customers" },
    update: { members: { connect: allMembers.map((m) => ({ id: m.id })) } },
    create: {
      name: "Non Gov Customers",
      description: "Group for non-government customers",
      members: { connect: allMembers.map((m) => ({ id: m.id })) },
    },
  });

  // Classification is derived from Points: Tier 1 (75-100), Tier 2 (50-74), Tier 3 (below 50).
  // All customer-related numeric fields are kept at 400 or below across the mock dataset.
  const sampleCustomerFields = {
    email: "contact@sampleclient.com",
    phone: "+966 11 234 5678",
    totalRevenue: 250,
    successfulOpportunityRate: 72,
    partnershipDurationMonths: 18,
    strategicAlignment: 8,
    customerBudgetSize: 380,
    points: 85,
    classification: "Tier 1",
  };

  // `update: {}` is intentional: once this entity exists, re-running the seed must never
  // clobber real edits made through the app with these hardcoded demo defaults.
  const entity = await prisma.businessEntity.upsert({
    where: { id: "seed-business-entity-1" },
    update: {},
    create: {
      id: "seed-business-entity-1",
      name: "Sample Client Co.",
      type: BusinessEntityType.CLIENT,
      ...sampleCustomerFields,
      groups: { connect: [{ id: group.id }] },
    },
  });

  await prisma.businessEntityAudit.upsert({
    where: { id: "seed-audit-1" },
    update: {},
    create: {
      id: "seed-audit-1",
      businessEntityId: entity.id,
      action: "CREATE",
      changesJson: JSON.stringify({
        name: entity.name,
        type: entity.type,
        ...sampleCustomerFields,
      }),
      changedById: admin.id,
    },
  });

  function classify(points: number): string {
    if (points >= 75) return "Tier 1";
    if (points >= 50) return "Tier 2";
    return "Tier 3";
  }

  const mockCustomers: {
    id: string;
    name: string;
    type: BusinessEntityType;
    email: string;
    phone: string;
    totalRevenue: number;
    successfulOpportunityRate: number;
    partnershipDurationMonths: number;
    strategicAlignment: number;
    customerBudgetSize: number;
    points: number;
  }[] = [
    {
      id: "seed-business-entity-2",
      name: "Northwind Trading LLC",
      type: BusinessEntityType.CLIENT,
      email: "info@northwindtrading.com",
      phone: "+966 12 345 6701",
      totalRevenue: 180,
      successfulOpportunityRate: 65,
      partnershipDurationMonths: 24,
      strategicAlignment: 6,
      customerBudgetSize: 220,
      points: 78,
    },
    {
      id: "seed-business-entity-3",
      name: "Blue Horizon Partners",
      type: BusinessEntityType.PARTNER,
      email: "contact@bluehorizon.com",
      phone: "+966 12 345 6702",
      totalRevenue: 95,
      successfulOpportunityRate: 40,
      partnershipDurationMonths: 12,
      strategicAlignment: 3,
      customerBudgetSize: 150,
      points: 55,
    },
    {
      id: "seed-business-entity-4",
      name: "Atlas Retail Group",
      type: BusinessEntityType.CLIENT,
      email: "hello@atlasretail.com",
      phone: "+966 12 345 6703",
      totalRevenue: 320,
      successfulOpportunityRate: 88,
      partnershipDurationMonths: 36,
      strategicAlignment: 9,
      customerBudgetSize: 400,
      points: 92,
    },
    {
      id: "seed-business-entity-5",
      name: "Green Valley Suppliers",
      type: BusinessEntityType.END_USER,
      email: "support@greenvalley.com",
      phone: "+966 12 345 6704",
      totalRevenue: 40,
      successfulOpportunityRate: 25,
      partnershipDurationMonths: 6,
      strategicAlignment: 2,
      customerBudgetSize: 60,
      points: 30,
    },
    {
      id: "seed-business-entity-6",
      name: "Falcon Logistics Co.",
      type: BusinessEntityType.PARTNER,
      email: "ops@falconlogistics.com",
      phone: "+966 12 345 6705",
      totalRevenue: 210,
      successfulOpportunityRate: 70,
      partnershipDurationMonths: 18,
      strategicAlignment: 7,
      customerBudgetSize: 250,
      points: 80,
    },
    {
      id: "seed-business-entity-7",
      name: "Silverline Consulting",
      type: BusinessEntityType.CLIENT,
      email: "team@silverlineconsulting.com",
      phone: "+966 12 345 6706",
      totalRevenue: 75,
      successfulOpportunityRate: 55,
      partnershipDurationMonths: 9,
      strategicAlignment: 5,
      customerBudgetSize: 90,
      points: 60,
    },
    {
      id: "seed-business-entity-8",
      name: "Crescent Manufacturing",
      type: BusinessEntityType.END_USER,
      email: "info@crescentmfg.com",
      phone: "+966 12 345 6707",
      totalRevenue: 150,
      successfulOpportunityRate: 45,
      partnershipDurationMonths: 15,
      strategicAlignment: 4,
      customerBudgetSize: 180,
      points: 48,
    },
    {
      id: "seed-business-entity-9",
      name: "Harbor Point Enterprises",
      type: BusinessEntityType.CLIENT,
      email: "contact@harborpoint.com",
      phone: "+966 12 345 6708",
      totalRevenue: 260,
      successfulOpportunityRate: 82,
      partnershipDurationMonths: 30,
      strategicAlignment: 8,
      customerBudgetSize: 300,
      points: 85,
    },
    {
      id: "seed-business-entity-10",
      name: "Meridian Tech Solutions",
      type: BusinessEntityType.PARTNER,
      email: "hello@meridiantech.com",
      phone: "+966 12 345 6709",
      totalRevenue: 60,
      successfulOpportunityRate: 35,
      partnershipDurationMonths: 8,
      strategicAlignment: 3,
      customerBudgetSize: 70,
      points: 42,
    },
    {
      id: "seed-business-entity-11",
      name: "Cedar Ridge Holdings",
      type: BusinessEntityType.END_USER,
      email: "admin@cedarridge.com",
      phone: "+966 12 345 6710",
      totalRevenue: 130,
      successfulOpportunityRate: 60,
      partnershipDurationMonths: 20,
      strategicAlignment: 6,
      customerBudgetSize: 160,
      points: 65,
    },
  ];

  for (const customer of mockCustomers) {
    const { id, name, type, ...fields } = customer;
    const data = { ...fields, classification: classify(fields.points) };
    // `update: {}`: don't reset an already-seeded entity back to these demo defaults on
    // every re-run — that would silently wipe out any edits made through the app.
    const wasCreated = (await prisma.businessEntity.findUnique({ where: { id } })) === null;
    await prisma.businessEntity.upsert({
      where: { id },
      update: {},
      create: { id, name, type, ...data },
    });

    if (wasCreated) {
      await prisma.businessEntityAudit.create({
        data: {
          businessEntityId: id,
          action: "CREATE",
          changesJson: JSON.stringify({ name, type, ...data }),
          changedById: admin.id,
        },
      });
    }
  }

  // Ten attendees for every business entity currently in the database, including ones
  // created through the app. Names rotate through the pool so no entity repeats a name.
  const attendeeNamePool = [
    "Huda Al-Amri",
    "Yasir Al-Fahad",
    "Mona Al-Zahrani",
    "Faris Al-Otaibi",
    "Reema Al-Dossari",
    "Bandar Al-Harbi",
    "Aisha Al-Qahtani",
    "Talal Al-Ghamdi",
    "Nawal Al-Shehri",
    "Salem Al-Malki",
    "Dalal Al-Subaie",
    "Majed Al-Rashidi",
    "Hind Al-Mutairi",
    "Ziyad Al-Anazi",
    "Latifa Al-Juhani",
    "Rakan Al-Balawi",
    "Amal Al-Hazmi",
    "Nasser Al-Yami",
    "Sahar Al-Bishi",
    "Turki Al-Suwailem",
    "Ruba Al-Nasser",
    "Anas Al-Khaldi",
    "Maha Al-Jaber",
    "Waleed Al-Tamimi",
    "Shatha Al-Sanea",
    "Ibrahim Al-Hamdan",
    "Ghada Al-Mansour",
    "Sultan Al-Rowaili",
    "Jumana Al-Faraj",
    "Hatem Al-Duwaish",
  ];

  const attendeePositions = [
    "Chief Executive Officer",
    "Chief Technology Officer",
    "Operations Director",
    "Procurement Manager",
    "Finance Manager",
    "IT Manager",
    "Partnership Manager",
    "Support Lead",
    "Account Manager",
    "Legal Counsel",
    // Appended rather than inserted: the attendee id is derived from this index, so
    // reordering would leave already-seeded rows pointing at the wrong position.
    "Business Partner",
  ];

  const ATTENDEES_PER_ENTITY = attendeePositions.length;

  const allEntities = await prisma.businessEntity.findMany({
    select: { id: true, email: true },
    orderBy: { createdAt: "asc" },
  });

  for (const [entityIndex, businessEntity] of allEntities.entries()) {
    const domain = businessEntity.email?.split("@")[1] || "example.com";

    for (let i = 0; i < ATTENDEES_PER_ENTITY; i++) {
      const name = attendeeNamePool[(entityIndex * ATTENDEES_PER_ENTITY + i) % attendeeNamePool.length];
      const localPart = name.toLowerCase().replace(/[^a-z]+/g, ".");

      // `update: {}`: attendees are editable through the app — a re-run must not overwrite
      // real edits, and the deterministic id keeps re-runs from piling up duplicates.
      await prisma.businessEntityAttendee.upsert({
        where: { id: `seed-attendee-${businessEntity.id}-${i + 1}` },
        update: {},
        create: {
          id: `seed-attendee-${businessEntity.id}-${i + 1}`,
          businessEntityId: businessEntity.id,
          name,
          position: attendeePositions[i],
          email: `${localPart}@${domain}`,
          phone: `+966 55 ${String(entityIndex + 1).padStart(3, "0")} ${String(i + 1).padStart(4, "0")}`,
        },
      });
    }
  }

  // `update: {}`: tier thresholds are editable from the UI — don't
  // reset a customized threshold back to these defaults on every seed re-run.
  await prisma.tier.upsert({
    where: { name: "Tier 1" },
    update: {},
    create: {
      name: "Tier 1",
      level: 1,
      description: "Strategic Partner: direct contact from the CEO",
      minScore: 75,
      maxScore: 100,
    },
  });
  await prisma.tier.upsert({
    where: { name: "Tier 2" },
    update: {},
    create: {
      name: "Tier 2",
      level: 2,
      description: "Advanced Partner",
      minScore: 50,
      maxScore: 74,
    },
  });
  await prisma.tier.upsert({
    where: { name: "Tier 3" },
    update: {},
    create: {
      name: "Tier 3",
      level: 3,
      description: "Emerging Partner",
      minScore: 0,
      maxScore: 49,
    },
  });

  // Scoring criteria: create defaults on first seed only (update: {} preserves admin edits).
  const defaultCriteria = [
    {
      key: "totalRevenue",
      label: "Financial Revenue",
      weight: 45,
      maxValue: 150,
      unit: "Million SAR",
      description: "Total joint revenue from products and projects in the current fiscal year.",
      highThreshold: 150,
      mediumThreshold: 10,
    },
    {
      key: "successfulOpportunityRate",
      label: "Successful Opportunity Rate",
      weight: 20,
      maxValue: 80,
      unit: "%",
      description: "Share of opportunities with this partner that closed successfully.",
      highThreshold: 80,
      mediumThreshold: 40,
    },
    {
      key: "strategicAlignment",
      label: "Strategic Alignment",
      weight: 15,
      maxValue: 8,
      unit: "1–10",
      description: "How closely the customer's business aligns with Elm strategy.",
      highThreshold: 8,
      mediumThreshold: 5,
    },
    {
      key: "partnershipDurationMonths",
      label: "Partnership Duration",
      weight: 15,
      maxValue: 120,
      unit: "Months",
      description: "Months since the first official partnership agreement.",
      highThreshold: 120,
      mediumThreshold: 60,
    },
    {
      key: "customerBudgetSize",
      label: "Customer Budget Size",
      weight: 5,
      maxValue: 300,
      unit: "Million SAR",
      description: "Estimated customer budget available for joint opportunities.",
      highThreshold: 300,
      mediumThreshold: 100,
    },
  ];
  for (const row of defaultCriteria) {
    await prisma.scoringCriterion.upsert({
      where: { key: row.key },
      update: {},
      create: row,
    });
  }

  const DAY_MS = 24 * 60 * 60 * 1000;
  function atHour(dayOffset: number, hour: number, minute = 0): Date {
    const date = new Date(Date.now() + dayOffset * DAY_MS);
    date.setHours(hour, minute, 0, 0);
    return date;
  }

  const [sara, khalid, lama, faisal, nour, yousef, reem, tariq] = mockMembers;

  const mockCommunications: {
    id: string;
    type: "MEETING" | "CALL" | "MESSAGE";
    status: "SCHEDULED" | "COMPLETED" | "CANCELLED";
    scheduledAt: Date;
    organization: string;
    contactPerson: string;
    position: string;
    notes: string;
    participantIds: string[];
    // Meetings only: online ones carry a link, offline ones a location.
    meetingMode?: "ONLINE" | "OFFLINE";
    meetingLink?: string;
    location?: string;
  }[] = [
    {
      id: "seed-communication-1",
      type: "MEETING",
      status: "SCHEDULED",
      scheduledAt: atHour(1, 10, 0),
      organization: "Sample Client Co.",
      contactPerson: "Huda Al-Amri",
      position: "Operations Director",
      meetingMode: "ONLINE",
      meetingLink: "https://teams.microsoft.com/l/meetup-join/sample-client-kickoff",
      notes: "Kickoff meeting with Sample Client Co.",
      participantIds: [omar.id, basem.id],
    },
    {
      id: "seed-communication-2",
      type: "CALL",
      status: "COMPLETED",
      scheduledAt: atHour(-3, 9, 30),
      organization: "Northwind Trading LLC",
      contactPerson: "Yasir Al-Fahad",
      position: "Procurement Manager",
      notes: "Initial discovery call to review requirements.",
      participantIds: [omar.id],
    },
    {
      id: "seed-communication-3",
      type: "CALL",
      status: "SCHEDULED",
      scheduledAt: atHour(2, 13, 0),
      organization: "Atlas Retail Group",
      contactPerson: "Mona Al-Zahrani",
      position: "Head of Purchasing",
      notes: "Quarterly business review.",
      participantIds: [basem.id, sara.id],
    },
    {
      id: "seed-communication-4",
      type: "MEETING",
      status: "SCHEDULED",
      scheduledAt: atHour(5, 11, 0),
      organization: "Blue Horizon Partners",
      contactPerson: "Faris Al-Otaibi",
      position: "Partnership Manager",
      meetingMode: "OFFLINE",
      location: "elm HQ, Riyadh — Meeting Room 3",
      notes: "Contract renewal negotiation.",
      participantIds: [admin.id, khalid.id],
    },
    {
      id: "seed-communication-5",
      type: "CALL",
      status: "COMPLETED",
      scheduledAt: atHour(-6, 15, 30),
      organization: "Green Valley Suppliers",
      contactPerson: "Reema Al-Dossari",
      position: "Support Lead",
      notes: "Support escalation follow-up.",
      participantIds: [lama.id],
    },
    {
      id: "seed-communication-6",
      type: "MESSAGE",
      status: "SCHEDULED",
      scheduledAt: atHour(0, 16, 0),
      organization: "Falcon Logistics Co.",
      contactPerson: "Bandar Al-Harbi",
      position: "Operations Manager",
      notes: "Send updated shipment schedule.",
      participantIds: [faisal.id, nour.id],
    },
    {
      id: "seed-communication-7",
      type: "MEETING",
      status: "CANCELLED",
      scheduledAt: atHour(-2, 14, 0),
      organization: "Silverline Consulting",
      contactPerson: "Aisha Al-Qahtani",
      position: "Engagement Director",
      meetingMode: "ONLINE",
      meetingLink: "https://meet.google.com/silverline-renewal",
      notes: "Renewal discussion postponed by client.",
      participantIds: [yousef.id],
    },
    {
      id: "seed-communication-8",
      type: "MEETING",
      status: "SCHEDULED",
      scheduledAt: atHour(10, 9, 0),
      organization: "Crescent Manufacturing",
      contactPerson: "Talal Al-Ghamdi",
      position: "Plant Manager",
      meetingMode: "OFFLINE",
      location: "Crescent Manufacturing plant, Dammam",
      notes: "Onboarding session for the new production line.",
      participantIds: [omar.id, reem.id, tariq.id],
    },
    {
      id: "seed-communication-9",
      type: "CALL",
      status: "SCHEDULED",
      scheduledAt: atHour(14, 12, 30),
      organization: "Harbor Point Enterprises",
      contactPerson: "Nawal Al-Shehri",
      position: "Finance Manager",
      notes: "Budget review for next fiscal year.",
      participantIds: [basem.id],
    },
    {
      id: "seed-communication-10",
      type: "MESSAGE",
      status: "COMPLETED",
      scheduledAt: atHour(-10, 10, 0),
      organization: "Meridian Tech Solutions",
      contactPerson: "Salem Al-Malki",
      position: "IT Manager",
      notes: "Shared integration documentation.",
      participantIds: [khalid.id, sara.id],
    },
  ];

  // `update: {}`: communications are editable through the app — don't reset their
  // status/notes/schedule back to these demo defaults on every seed re-run.
  for (const { participantIds, ...comm } of mockCommunications) {
    await prisma.communication.upsert({
      where: { id: comm.id },
      update: {},
      create: {
        ...comm,
        participants: { connect: participantIds.map((id) => ({ id })) },
      },
    });
  }

  // Pre-existing mock communications above only set the free-text `organization`
  // snapshot, not the `businessEntityId` foreign key — link the Atlas one so
  // "next touchpoint" on the briefing has something real to show.
  await prisma.communication.update({
    where: { id: "seed-communication-3" },
    data: { businessEntityId: "seed-business-entity-4" },
  });

  // --- Executive Briefing seed data -----------------------------------------
  // Product catalog: real Saudi digital-government/identity services, so the
  // "product basket" on the profile reads as authentic rather than placeholder.
  const productDefs = [
    { code: "nazeer", nameEn: "Nazeer", nameAr: "نظير" },
    { code: "nafath", nameEn: "Nafath", nameAr: "نفاذ" },
    { code: "yaqeen", nameEn: "Yaqeen", nameAr: "يقين" },
    { code: "muqeem", nameEn: "Muqeem", nameAr: "مقيم" },
    { code: "national-address", nameEn: "National Address", nameAr: "العنوان الوطني" },
    { code: "e-auth", nameEn: "E-Auth", nameAr: "التوثيق الإلكتروني" },
    { code: "digital-identity", nameEn: "Digital Identity", nameAr: "الهوية الرقمية" },
    { code: "digital-document", nameEn: "Digital Document", nameAr: "الوثيقة الرقمية" },
    { code: "absher-business", nameEn: "Absher Business", nameAr: "أبشر أعمال" },
    { code: "qiwa", nameEn: "Qiwa", nameAr: "قوى" },
  ];
  const products = await Promise.all(
    productDefs.map((p) =>
      prisma.product.upsert({
        where: { code: p.code },
        update: { nameEn: p.nameEn, nameAr: p.nameAr },
        create: p,
      }),
    ),
  );
  const productByCode = new Map(products.map((p) => [p.code, p]));

  // Atlas Retail Group is the reference entity for the briefing mockup:
  // 7 active + 2 blocked + 1 planned = the "product basket" signal on screen.
  const atlas = await prisma.businessEntity.findUnique({ where: { id: "seed-business-entity-4" } });
  if (atlas) {
    const basket: { code: string; status: "ACTIVE" | "BLOCKED" | "PLANNED" }[] = [
      { code: "nazeer", status: "ACTIVE" },
      { code: "nafath", status: "ACTIVE" },
      { code: "yaqeen", status: "ACTIVE" },
      { code: "muqeem", status: "ACTIVE" },
      { code: "national-address", status: "ACTIVE" },
      { code: "e-auth", status: "ACTIVE" },
      { code: "digital-identity", status: "ACTIVE" },
      { code: "digital-document", status: "BLOCKED" },
      { code: "absher-business", status: "BLOCKED" },
      { code: "qiwa", status: "PLANNED" },
    ];
    for (const item of basket) {
      const product = productByCode.get(item.code)!;
      await prisma.entityProduct.upsert({
        where: { businessEntityId_productId: { businessEntityId: atlas.id, productId: product.id } },
        update: {},
        create: { businessEntityId: atlas.id, productId: product.id, status: item.status },
      });
    }

    // Prior full year total + current-year YTD, matching the mockup's
    // "21.4M SAR (2025)" and "12.2M SAR YTD, 57% of 2025" figures.
    await prisma.revenuePeriod.upsert({
      where: { businessEntityId_year_isYtd: { businessEntityId: atlas.id, year: 2025, isYtd: false } },
      update: {},
      create: { businessEntityId: atlas.id, year: 2025, amountSar: 21_400_000, isYtd: false },
    });
    await prisma.revenuePeriod.upsert({
      where: { businessEntityId_year_isYtd: { businessEntityId: atlas.id, year: 2026, isYtd: true } },
      update: {},
      create: {
        businessEntityId: atlas.id,
        year: 2026,
        amountSar: 12_200_000,
        isYtd: true,
        asOf: atHour(0, 0, 0),
      },
    });

    // Nine more full years (2016–2024) so the "Revenue history" popup has a
    // decade of trend data to show, not just the current + prior year pair.
    const historicalRevenue: { year: number; amountSar: number }[] = [
      { year: 2016, amountSar: 6_100_000 },
      { year: 2017, amountSar: 7_300_000 },
      { year: 2018, amountSar: 8_600_000 },
      { year: 2019, amountSar: 9_900_000 },
      { year: 2020, amountSar: 9_150_000 }, // pandemic-year dip
      { year: 2021, amountSar: 11_400_000 },
      { year: 2022, amountSar: 14_050_000 },
      { year: 2023, amountSar: 16_800_000 },
      { year: 2024, amountSar: 19_200_000 },
    ];
    for (const { year, amountSar } of historicalRevenue) {
      await prisma.revenuePeriod.upsert({
        where: { businessEntityId_year_isYtd: { businessEntityId: atlas.id, year, isYtd: false } },
        update: {},
        create: { businessEntityId: atlas.id, year, amountSar, isYtd: false },
      });
    }

    await prisma.entityBrief.upsert({
      where: { businessEntityId: atlas.id },
      update: {
        verdictEn:
          "Growing — revenue is at 57% of 2025 by mid-year, but two service activations (Digital Document, Absher Business) are blocked and need executive cover.",
        verdictAr:
          "نامٍ — الإيرادات عند 57% من إجمالي 2025 بحلول منتصف العام، لكن تفعيل خدمتين (الوثيقة الرقمية، أبشر أعمال) متوقف ويحتاج غطاءً تنفيذيًا.",
        achievementsEn:
          "Closed 21.4M SAR in 2025 and kept the 2026 run-rate ahead of plan. Expanded from 4 to 7 active services without a relationship reset.",
        achievementsAr:
          "أُغلقت صفقات بقيمة 21.4 مليون ريال في 2025، واستمر معدل 2026 أعلى من الخطة. توسّع من 4 إلى 7 خدمات نشطة دون إعادة ضبط العلاقة.",
        challengesEn:
          "Digital Document and Absher Business activations are stuck in compliance review. Needs an executive escalation to unblock before Q3.",
        challengesAr:
          "تفعيل الوثيقة الرقمية وأبشر أعمال عالق في مراجعة الامتثال. يحتاج تصعيدًا تنفيذيًا لإزالة العائق قبل الربع الثالث.",
        growthEn:
          "Qiwa onboarding planned for Q3.\nExpansion conversation for two additional branches once Digital Document unblocks.",
        growthAr:
          "تخطيط ضم قوى في الربع الثالث.\nمحادثة توسع لفرعين إضافيين بعد فتح الوثيقة الرقمية.",
        cadenceEn: "Monthly business review, quarterly executive touchpoint.",
        cadenceAr: "مراجعة أعمال شهرية، ونقطة تواصل تنفيذية ربع سنوية.",
        nextStepEn: "Unblock Digital Document + Absher Business activation; confirm Q3 expansion review date.",
        nextStepAr: "إلغاء حظر تفعيل الوثيقة الرقمية + أبشر أعمال؛ تأكيد موعد مراجعة التوسع في الربع الثالث.",
      },
      create: {
        businessEntityId: atlas.id,
        verdictEn:
          "Growing — revenue is at 57% of 2025 by mid-year, but two service activations (Digital Document, Absher Business) are blocked and need executive cover.",
        verdictAr:
          "نامٍ — الإيرادات عند 57% من إجمالي 2025 بحلول منتصف العام، لكن تفعيل خدمتين (الوثيقة الرقمية، أبشر أعمال) متوقف ويحتاج غطاءً تنفيذيًا.",
        achievementsEn:
          "Closed 21.4M SAR in 2025 and kept the 2026 run-rate ahead of plan. Expanded from 4 to 7 active services without a relationship reset.",
        achievementsAr:
          "أُغلقت صفقات بقيمة 21.4 مليون ريال في 2025، واستمر معدل 2026 أعلى من الخطة. توسّع من 4 إلى 7 خدمات نشطة دون إعادة ضبط العلاقة.",
        challengesEn:
          "Digital Document and Absher Business activations are stuck in compliance review. Needs an executive escalation to unblock before Q3.",
        challengesAr:
          "تفعيل الوثيقة الرقمية وأبشر أعمال عالق في مراجعة الامتثال. يحتاج تصعيدًا تنفيذيًا لإزالة العائق قبل الربع الثالث.",
        growthEn:
          "Qiwa onboarding planned for Q3.\nExpansion conversation for two additional branches once Digital Document unblocks.",
        growthAr:
          "تخطيط ضم قوى في الربع الثالث.\nمحادثة توسع لفرعين إضافيين بعد فتح الوثيقة الرقمية.",
        cadenceEn: "Monthly business review, quarterly executive touchpoint.",
        cadenceAr: "مراجعة أعمال شهرية، ونقطة تواصل تنفيذية ربع سنوية.",
        nextStepEn: "Unblock Digital Document + Absher Business activation; confirm Q3 expansion review date.",
        nextStepAr: "إلغاء حظر تفعيل الوثيقة الرقمية + أبشر أعمال؛ تأكيد موعد مراجعة التوسع في الربع الثالث.",
        updatedById: admin.id,
        reviewedAt: atHour(-3, 9, 0),
      },
    });

    await prisma.businessEntity.update({
      where: { id: atlas.id },
      data: { accountOwnerId: omar.id },
    });

    // A recently COMPLETED meeting so "last contact" reads as real recency
    // rather than an empty state.
    await prisma.communication.upsert({
      where: { id: "seed-communication-atlas-review" },
      update: {},
      create: {
        id: "seed-communication-atlas-review",
        type: "MEETING",
        status: "COMPLETED",
        scheduledAt: atHour(-12, 10, 0),
        businessEntityId: atlas.id,
        organization: "Atlas Retail Group",
        contactPerson: "Faris Al-Otaibi",
        position: "Chief Executive Officer",
        meetingMode: "OFFLINE",
        location: "Atlas Retail HQ, Riyadh",
        notes: "Mid-year business review — revenue tracking ahead of plan; flagged blocked activations.",
        participants: { connect: [{ id: omar.id }] },
      },
    });
  }

  // Sample Client Co. gets a lighter touch: partial brief, no revenue/products yet,
  // so the profile demonstrates real empty states (not just the fully-populated case).
  await prisma.entityBrief.upsert({
    where: { businessEntityId: entity.id },
    update: {},
    create: {
      businessEntityId: entity.id,
      nextStepEn: "Schedule the Q3 renewal conversation.",
      updatedById: admin.id,
    },
  });

  console.log("Seed complete.");
  console.log(`Attendees: ${ATTENDEES_PER_ENTITY} per business entity across ${allEntities.length} entities.`);
  console.log("Admin login: admin@elm.sa / Admin@123");
  for (const member of allMembers) {
    console.log(`Member login: ${member.email} / Member@123`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
