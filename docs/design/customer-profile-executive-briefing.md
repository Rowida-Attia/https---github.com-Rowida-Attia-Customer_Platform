# Customer Profile → Executive Briefing

**Status:** Spec (no production code in this pass)  
**Decisions locked:** D1 = in-app product catalog + activations; D2 = owner-maintained narratives (AI draft later)  
**Primary surface:** [`frontend/.../business-entity-detail/`](../../frontend/src/app/features/business-entities/business-entity-detail/)  
**Data model today:** [`backend/prisma/schema.prisma`](../../backend/prisma/schema.prisma)  
**Reference entity:** Atlas Retail Group (Saudi retail client, Tier 1)

---

## Decisions

| ID | Choice | Rationale |
|---|---|---|
| D1 Services | In-app `Product` catalog + `EntityProduct` activations | Brief and signal strip need a real basket count; catalog can later map to an external source |
| D2 Narratives | Owner-maintained structured fields; AI suggest later | Owners already write the PPT; structured fields kill the hand-built slide without LLM risk |
| Mode defaults | ADMIN → Executive; MEMBER → Operator; toggle persists per user | No CEO role exists; closest fit to stated intent |
| Currency | SAR; revenue stored as SAR (full units), displayed compact (e.g. 21.4M) | Matches Saudi enterprise briefings |
| Strategic alignment | Normalize to **0–10** (matches seed); migrate API max from 100 → 10 | Seed uses 2–9; 0–100 was a validator lie |
| Numerals | Western digits (`0–9`) in both EN and AR UI for metrics | Executive scanning; Hijri dates optional beside Gregorian |

---

## 1. Audit table (Step 1)

Trailing dash in the live UI is Unicode em dash `—` from `??` / `||` null coalescing. It means empty, not a trend.

### 1.1 Field triage

| Field | Source today | CEO decision? | Class | Action |
|---|---|---|---|---|
| Entity name | `name` | Yes | **Hero** | Identity rail |
| Type (Partner/Client/End User) | `type` | Soft | **Supporting** | Status chip (semantic, not grey pill) |
| Classification / Tier | Derived from `points` vs `Tier.minScore` | Yes | **Hero** | Status treatment; show band |
| Entity email / phone | `email`, `phone` | No | **Operator-only** | Demote from exec view |
| Total Revenue | Manual `totalRevenue` | Yes if fixed | **Hero** | Needs unit, period, YoY |
| Customer Budget Size | Manual `customerBudgetSize` | Yes | **Supporting** | SAR + as-of |
| Successful Opportunity Rate | Manual 0–100 | Weak bare | **Supporting** | Show `%` + tier avg or cut from strip |
| Points | Manual 0–100 | Indirect | **Operator-only** | Input to tier; hide in exec |
| Strategic Alignment | Manual; scale conflict | Soft | **Supporting** | Rescale 0–10 + target |
| Partnership Duration | Manual months | Soft | **Supporting** | Label months; not a hero KPI |
| Assigned Groups | M2M Group | No | **Operator-only** | Zone 5 |
| Attendees table | `BusinessEntityAttendee` | Partial | **Supporting** | People cards; decision-makers first |
| Freeform `data` blob | `data` | No | **Delete** | Replace with narrative sections |
| History & Audit | `BusinessEntityAudit` | No | **Operator-only** | Zone 5 |
| Communications link | Separate module | Yes as last/next | **Hero** | Surface last + next on profile |

### 1.2 Numbers without meaning (flagged)

| Display | Unit | Period | Benchmark | Trend | Dash meaning |
|---|---|---|---|---|---|
| Total Revenue `88` (live) / seed `320` | Missing (not SAR) | Missing | Missing | History ▾ only | `—` = null |
| Points `80` / `92` | Implied /100 | N/A | Tier bands exist, not shown | Audit only | `—` = null |
| Opportunity Rate `29` / `88` | No `%` on read | Missing | Missing | Audit only | `—` = null |
| Strategic Alignment `9` | Ambiguous (10 vs 100) | N/A | Missing | Audit only | `—` = null |
| Budget Size `400` | Missing | Missing | Missing | Audit only | `—` = null |
| Partnership Duration `36` | Months omitted on read | N/A | Missing | Audit only | `—` = null |

**Rule:** a number with no unit and no comparison is not information. Nothing ships to Executive mode without a metric-definition row (Section 5).

### 1.3 PPT gaps vs system

| PPT concept | Today | Spec treatment |
|---|---|---|
| Photo / logo | Type icon only | Stored: `logoUrl`, primary contact `photoUrl` |
| Account owner | Groups only | Stored: `accountOwnerId` → User |
| Product basket / services | Missing | Stored: Product + EntityProduct |
| Revenue by year / YTD / % of prior | Single scalar | Stored: RevenuePeriod + derived deltas |
| Achievements | Missing | Owner free-text (AR+EN) |
| Challenges & support | Missing | Owner free-text (AR+EN) |
| Growth opportunities | Missing | Owner short bullets (AR+EN) |
| Experience / health | Missing | Derived health + owner verdict override |
| Communication cadence | Comms exist; no policy | Stored cadence + derived adherence |
| Next step | Missing | Stored text; default from next SCHEDULED comm |

### 1.4 Data hygiene

- Group names: unique only. No archive, naming policy, or “test” filter. Live DB shows `test`, `test 1`, `adib` beside real groups.
- Assign UI is an unfiltered `<select>` of all groups.
- Live Atlas metrics diverge from seed with no as-of / source label.
- Roles are ADMIN | MEMBER only.

**Minimum hygiene in build:** archive flag on Group, hide archived from assign, name regex disallow `/^test/i` for non-admin (or warn), show “Updated {relative} · by {name}” on every hero metric.

---

## 2. Information architecture (Step 2)

### Challenge to the starting hypothesis

Keep Zones 0–5. Reorder slightly:

1. Put **Next step** in Zone 0 / Zone 1, not only at the bottom. The PPT wins because the eye lands on “what happens next.” Cadence details stay in Zone 3.
2. **Signal strip max 5**, not 6: Revenue (YTD), YoY progress, Budget, Relationship health, Product basket. Opportunity rate and alignment move to narrative/supporting or operator.
3. **Identity rail is RTL-native:** in Arabic, rail is on the **right** (start); in English, rail on the **right** still (PPT habit) OR flip to start-side via `dir`. Spec: rail always on the **inline-start** side so RTL mirrors correctly.

### Zone map (top → bottom)

```
┌─────────────────────────────────────────────────────────────┐
│ Zone 0  Identity & Status                                    │
│  name · logo · tier · type · owner(+face) · health · last    │
│  contact · next touch · [Generate Brief] · mode toggle       │
├─────────────────────────────────────────────────────────────┤
│ Zone 1  The Verdict (+ Next Step callout)                    │
├─────────────────────────────────────────────────────────────┤
│ Zone 2  Signal strip (≤5 metrics)                            │
├──────────────────────────────┬──────────────────────────────┤
│ Zone 3a Engagement/Services  │ Zone 3b Achievements         │
│ Zone 3c Challenges/Support   │ Zone 3d Growth               │
│ Zone 3e Experience           │ Zone 3f Cadence              │
├─────────────────────────────────────────────────────────────┤
│ Zone 4  Relationships (people, not grid)                     │
├─────────────────────────────────────────────────────────────┤
│ Zone 5  Operator surface (collapsed in Executive mode)       │
│  groups · points · raw fields · audit · edit                 │
└─────────────────────────────────────────────────────────────┘
```

| Zone | Feeds | Empty | Stale (>30d / >90d) |
|---|---|---|---|
| 0 Identity | Entity, User owner, Tier, last/next Communication | Placeholder avatar initials; “No owner assigned” CTA | Amber “Last contact 47d ago”; red >90d |
| 1 Verdict | Template from health + revenue delta + open challenges; owner edit | “Add a one-line read for leadership” + Edit | Banner: “Verdict older than 30 days — confirm or refresh” |
| 2 Signals | RevenuePeriod, budget, health formula, EntityProduct count | Metric empty state with “Enter {metric}” (operators) / “Not reported” (exec) | Stale chip on card; sparkline greyed |
| 3 Narratives | EntityBrief fields + products + cadence policy | Section ghost with teach copy + “Write this for the brief” | “Last reviewed {date}” amber if >30d |
| 4 People | Attendees + last COMPLETED comm per person | “No contacts yet” + Add (operator) | Dim “No contact in 90d” on person |
| 5 Operator | Groups, points, email/phone, audit, raw edit | Existing empties | N/A |

### What we cut and why

| Cut from exec view | Why |
|---|---|
| Bare Points | Tier already answers priority |
| Flat Details dl grid | Lists fields; does not answer “how is this relationship?” |
| Freeform `data` | Unstructured; replaced by EntityBrief |
| Groups list | Access control, not briefing |
| Full audit table | Operator only |
| Dual header actions (Comms + Edit equal weight) | One primary: **Generate Executive Brief**; Comms/Edit secondary |

---

## 3. Visual design direction (Step 3)

### Name: “Briefing Desk”

Not another blue SaaS card stack. The page should feel like a **printed CEO one-pager that happens to be live**: navy identity rail, paper content plane, semantic color only for status.

### Anti-goals

- Generic shadcn/Tailwind dashboard
- Purple gradients, glow, pill soup
- Cream + terracotta + serif brochure look
- Pie charts
- Grey “Tier 1” pills that look like tags

### Tokens

```css
:root {
  /* Ink & paper */
  --ink: #0B1F33;           /* navy — identity, headlines */
  --ink-soft: #243B53;      /* secondary text */
  --paper: #F3F5F7;         /* page bg — cool stone, not cream */
  --surface: #FFFFFF;
  --line: #D9E2EC;

  /* Brand accent — deep teal, not default blue */
  --accent: #0F6E6A;
  --accent-ink: #FFFFFF;

  /* Semantic (meaning only) */
  --pos: #1B7A4E;           /* growing / on track */
  --neg: #B42318;           /* declining / blocked */
  --risk: #B54708;          /* at risk / stale */
  --neutral: #627D98;

  /* Tier status (not grey pills) */
  --tier-1: #0B1F33;        /* solid navy fill, white type */
  --tier-2: #0F6E6A;        /* teal fill */
  --tier-3: #627D98;        /* slate outline */

  /* Type */
  --font-latin: "IBM Plex Sans", system-ui, sans-serif;
  --font-arabic: "IBM Plex Sans Arabic", "IBM Plex Sans", sans-serif;
  --font-mono: "IBM Plex Mono", ui-monospace, monospace;

  /* Type scale */
  --t-display: 2rem / 1.15;      /* 32 — entity name */
  --t-title: 1.25rem / 1.25;     /* 20 — zone titles */
  --t-body: 1rem / 1.5;          /* 16 */
  --t-meta: 0.8125rem / 1.4;     /* 13 — labels, deltas */
  --t-micro: 0.75rem / 1.3;      /* 12 — captions only */

  /* Weight strategy */
  /* Display/name: 600. Zone titles: 600. Body: 400. Meta labels: 500. Numbers: 600 tabular. */

  /* Spacing rhythm: 4-based */
  --s-1: 4px; --s-2: 8px; --s-3: 12px; --s-4: 16px;
  --s-5: 24px; --s-6: 32px; --s-7: 48px;

  /* Radius language: sharp briefing, not soft SaaS */
  --r-sm: 2px;   /* chips */
  --r-md: 4px;   /* cards, inputs */
  --r-lg: 0;     /* rail is flush */

  /* Elevation */
  /* Exec: borders only (1px --line). No drop shadows on content cards. */
  /* Modal/brief overlay: single soft shadow 0 8px 24px rgba(11,31,51,.12) */
}
```

### Density

| Mode | Padding | Card gap | Table/people | Chrome |
|---|---|---|---|---|
| Executive | `--s-5`–`--s-6` | `--s-5` | People as 2-col cards | Generous; hide Zone 5 |
| Operator | `--s-3`–`--s-4` | `--s-3` | Compact table OK | Zone 5 expanded; edit affordances |

### Data-viz rules

- Sparkline: 12-point, 64×20, stroke `--ink` or `--pos`/`--neg` by delta sign. No fill.
- Delta: `↑ 57% YoY` in `--pos` or `↓ 12%` in `--neg`. Always include period.
- Progress-to-target: thin bar under metric, not a donut.
- No pie charts. No chart when a number + arrow is clearer.

### Tier as status

```
Tier 1  → solid navy pill, white type, label "Strategic — CEO track"
Tier 2  → solid teal pill, white type, "Advanced"
Tier 3  → slate outline, "Emerging"
```

### RTL / Arabic (first-class)

| Topic | Rule |
|---|---|
| Layout | `dir="rtl"` on `<html>` or page root; rail on inline-start; accent bars on inline-start of cards |
| Fonts | Arabic UI uses IBM Plex Sans Arabic; Latin names keep Plex Sans |
| Numerals | Western digits for all metrics in both locales |
| Dates | Show Gregorian primary; Hijri secondary in meta (`١٤٤٧/٠٢/١٢` optional via `Intl` islamic-umalqura when AR) |
| Text expansion | Allow ~30% wider labels; zone titles wrap to 2 lines; do not truncate Arabic mid-word |
| Mirror | Mode toggle, breadcrumbs, chevrons, sparklines (time still LTR inside sparkline SVG) |

### Motion (2–3 intentional)

1. Verdict bar: 180ms fade+slide when mode toggles.
2. Signal cards: number count-up once on first paint (400ms, ease-out).
3. Stale pulse: 1 soft opacity pulse on stale chip (respect `prefers-reduced-motion`).

---

## 4. Executive Brief artifact (Step 4)

### One-click output

Primary action **Generate Executive Brief** produces:

1. **Print/PDF one-pager** (CSS `@media print` + optional server PDF later)
2. **Share link** with expiry (default 7 days), mobile-readable, auth via token
3. **Optional schedule:** cron/job “Top N accounts for user X every Sunday 16:00 Asia/Riyadh”

Footer always: `Generated {ISO local} · Source: Customer Platform · Data as of {max metric asOf}`

### Brief layout (matches PPT, improves it)

```
┌────────────┬──────────────────────────────────────────┐
│ IDENTITY   │  ENGAGEMENT (services + financial YTD)   │
│ logo/photo │  ACHIEVEMENTS                            │
│ name/title │  CHALLENGES & SUPPORT                    │
│ tier       │  GROWTH OPPORTUNITIES                    │
│ basket #   │  EXPERIENCE INDICATORS                   │
│ revenue    │  CADENCE                                 │
│ budget     │                                          │
│ NEXT STEP  │                                          │
│ (green)    │                                          │
└────────────┴──────────────────────────────────────────┘
```

- A4 / Letter landscape or portrait one page; default **A4 portrait** for print trays in KSA offices; also offer landscape to match current PPT habit.
- No edit chrome on shared link. Watermark if expired.
- Mobile share view: stack rail above grid; Next Step sticky bottom.

---

## 5. Metric definition table

| Key | Label EN | Label AR | Unit | Formula | Source | Refresh | Benchmark | Good |
|---|---|---|---|---|---|---|---|---|
| revenue_ytd | Revenue YTD | إيرادات السنة حتى تاريخه | SAR | Sum of RevenuePeriod for current Gregorian year | Owner entry or import | On save; show as-of | Prior year total | ≥ 50% of prior-year by mid-year; green if YoY ≥ 0 |
| revenue_yoy | YoY revenue progress | التقدم مقابل العام السابق | % | `revenue_ytd / revenue_prior_year_total × 100` | Derived | On read | 100% = full prior year | Context-dependent; surface “57% of 2025 by June” |
| budget | Customer budget | ميزانية العميل | SAR | `customerBudgetSize` | Owner | On save | Tier median (phase 2) | Non-null; growing vs prior |
| health | Relationship health | صحة العلاقة | Enum | See formula below | Derived + owner override | On read | — | `growing` or `stable` |
| basket | Products in use | سلة المنتجات | count | Count EntityProduct where status=ACTIVE | Catalog | On save | — | ≥1 for Tier 1 |
| opp_rate | Successful opportunity rate | معدل الفرص الناجحة | % | Stored 0–100 | Owner | On save | Tier average (phase 2) | ≥ tier avg |
| alignment | Strategic alignment | التوافق الاستراتيجي | /10 | Stored 0–10 | Owner | On save | Target 7 | ≥7 |
| partnership_months | Partnership duration | مدة الشراكة | months | Stored int | Owner | On save | — | Context only |
| points | Points | النقاط | /100 | Stored int | Owner | On save | Tier thresholds | Drives classification |
| last_contact | Last contact | آخر تواصل | date | Max COMPLETED `scheduledAt` for entity | Communications | On read | — | <30 days |
| next_touch | Next touchpoint | الموعد القادم | date | Min SCHEDULED `scheduledAt` ≥ now | Communications | On read | Cadence policy | Exists within cadence window |

**Health formula (v1):**

```
if open_blocked_products ≥ 1 AND revenue_yoy < 40 → at_risk
else if revenue_yoy ≥ 10 AND last_contact_days ≤ 30 → growing
else if last_contact_days > 90 → at_risk
else → stable
```

Owner may override with `healthOverride` + reason (audited).

---

## 6. Component spec

| Component | Props (essentials) | States |
|---|---|---|
| `ProfileModeToggle` | `mode`, `roleDefault`, `onChange` | loading prefs / saved |
| `IdentityRail` | entity, owner, tier, health, lastContact, nextTouch, basketCount, finance | empty owner, missing logo, stale contact |
| `VerdictBar` | `text`, `source` (auto\|owner), `updatedAt`, `editable` | empty, stale>30d, no-permission |
| `SignalStrip` | `metrics: SignalMetric[]` | loading skeleton, empty metric, error, stale |
| `SignalMetricCard` | label, value, unit, delta, sparkline[], benchmark, asOf | empty, stale, no-permission |
| `NarrativeSection` | kind, title, body, bullets?, updatedAt, editable | empty teach-CTA, stale, error save |
| `ProductBasket` | products[{name, status}] | empty, blocked highlight |
| `PeopleStrip` | people[{name, role, photo, lastContact, isDecisionMaker}] | empty, stale person |
| `OperatorPanel` | groups, points, raw fields, audit | collapsed/expanded, no-permission |
| `TierStatusChip` | tierName, level | unknown tier |
| `StaleChip` | `days` | 30 / 90 thresholds |
| `ExecutiveBriefView` | briefDto, generatedAt, locale, dir | loading, error, expired link |
| `GenerateBriefButton` | entityId | loading, error, success+download |

Shared state contract for data components: `loading | empty | error | stale | no-permission | ready`.

---

## 7. Copy deck (EN / AR)

### Chrome

| Key | EN | AR |
|---|---|---|
| mode.exec | Executive view | عرض تنفيذي |
| mode.ops | Operator view | عرض تشغيلي |
| action.brief | Generate Executive Brief | إنشاء الموجز التنفيذي |
| action.edit_verdict | Edit verdict | تعديل الخلاصة |
| action.comms | Communications | التواصل |
| stale.30 | Updated over 30 days ago | لم يُحدَّث منذ أكثر من 30 يوماً |
| stale.90 | Stale — over 90 days | بيانات قديمة — أكثر من 90 يوماً |

### Empty states (teach + next action)

| Key | EN | AR |
|---|---|---|
| empty.verdict | No leadership read yet. Write one sentence on how this relationship is doing and what happens next. | لا توجد خلاصة للقيادة بعد. اكتب جملة واحدة عن حال العلاقة والخطوة التالية. |
| empty.revenue | Revenue not reported. Add YTD and prior-year totals so the brief can show progress. | الإيرادات غير مُدخلة. أضف إجمالي السنة الحالية والسابقة لإظهار التقدم. |
| empty.products | No products linked. Assign active services so the basket count is real. | لا توجد منتجات مرتبطة. اربط الخدمات النشطة ليصبح عدد السلة دقيقاً. |
| empty.achievements | Capture the win leadership should remember (e.g. “21.4M SAR in 2025”). | سجّل الإنجاز الذي يجب أن تتذكره القيادة. |
| empty.challenges | What is blocked, and what support do you need? | ما العائق، وما الدعم المطلوب؟ |
| empty.growth | List up to three growth moves for the next quarter. | اذكر حتى ثلاث فرص نمو للربع القادم. |
| empty.people | No contacts yet. Add the CEO and procurement owner first. | لا يوجد أشخاص بعد. أضف الرئيس التنفيذي ومسؤول المشتريات أولاً. |
| empty.next_step | No next step. Schedule a touchpoint or write the ask. | لا توجد خطوة تالية. حدد موعد تواصل أو اكتب الطلب. |

### Tooltips (metrics)

| Key | EN | AR |
|---|---|---|
| tip.revenue_ytd | Sum of recorded revenue in the current Gregorian year (SAR). | مجموع الإيرادات المسجّلة في السنة الميلادية الحالية (ر.س). |
| tip.revenue_yoy | YTD as a percent of last year’s full total. | إيرادات السنة حتى تاريخه كنسبة من إجمالي العام السابق. |
| tip.health | Derived from revenue progress, blocked products, and last contact. Owner may override. | تُحسب من تقدّم الإيرادات والمنتجات المعطّلة وآخر تواصل. يمكن للمالك تجاوزها. |
| tip.basket | Count of products with status Active for this entity. | عدد المنتجات بحالة «نشط» لهذا الكيان. |
| tip.tier | From points vs tier thresholds. Tier 1 = strategic, CEO track. | من النقاط مقابل عتبات الفئة. الفئة 1 = مسار استراتيجي. |

### Errors

| Key | EN | AR |
|---|---|---|
| err.load | Couldn’t load this customer profile. Retry. | تعذّر تحميل ملف العميل. أعد المحاولة. |
| err.save_brief | Couldn’t save briefing fields. Your last text is still on screen. | تعذّر حفظ حقول الموجز. نصك ما زال ظاهراً. |
| err.brief_expired | This shared brief has expired. Ask the owner for a new link. | انتهت صلاحية رابط الموجز. اطلب رابطاً جديداً من المالك. |
| err.forbidden | You don’t have permission to edit this profile. | ليس لديك صلاحية تعديل هذا الملف. |

---

## 8. Gap list — minimum schema

```prisma
model Product {
  id          String   @id @default(uuid())
  nameEn      String
  nameAr      String
  code        String   @unique
  active      Boolean  @default(true)
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt
  entities    EntityProduct[]
}

model EntityProduct {
  id               String   @id @default(uuid())
  businessEntityId String
  productId        String
  status           EntityProductStatus // ACTIVE | BLOCKED | PLANNED
  notes            String?
  updatedAt        DateTime @updatedAt
  businessEntity   BusinessEntity @relation(...)
  product          Product @relation(...)
  @@unique([businessEntityId, productId])
}

model RevenuePeriod {
  id               String   @id @default(uuid())
  businessEntityId String
  year             Int      // Gregorian
  amountSar        Float
  isYtd            Boolean  @default(false)
  asOf             DateTime?
  businessEntity   BusinessEntity @relation(...)
  @@unique([businessEntityId, year, isYtd])
}

model EntityBrief {
  id                   String   @id @default(uuid())
  businessEntityId     String   @unique
  verdictEn            String?
  verdictAr            String?
  achievementsEn       String?
  achievementsAr       String?
  challengesEn         String?
  challengesAr         String?
  growthEn             String?  // newline bullets
  growthAr             String?
  experienceEn         String?
  experienceAr         String?
  cadenceEn            String?
  cadenceAr            String?
  nextStepEn           String?
  nextStepAr           String?
  healthOverride       RelationshipHealth? // growing|stable|at_risk
  healthOverrideReason String?
  reviewedAt           DateTime?
  updatedAt            DateTime @updatedAt
  updatedById          String?
  businessEntity       BusinessEntity @relation(...)
}

model BriefShare {
  id               String   @id @default(uuid())
  businessEntityId String
  tokenHash        String   @unique
  expiresAt        DateTime
  createdById      String
  createdAt        DateTime @default(now())
  revokedAt        DateTime?
}

// BusinessEntity additions:
// logoUrl String?
// accountOwnerId String?
// customerBudgetSize stays; document unit SAR
// strategicAlignment max 10
// Group.archivedAt DateTime?
```

**Derived (no table):** relationship health, YoY %, last contact, next touch, basket count, brief PDF payload.

**Also:** user preference `profileViewMode: executive | operator` (localStorage v1; UserPrefs table phase 2).

---

## 9. Build order (each step ships alone)

| Step | Ships | Usable alone? |
|---|---|---|
| **B0** | Metric formatting fix: SAR, %, months; kill bare dashes as “data”; as-of from `updatedAt` | Yes — current page becomes honest |
| **B1** | `EntityBrief` fields + Verdict + narrative sections on detail page (owner edit) | Yes — PPT content lives in DB |
| **B2** | Last/next contact from Communications on Zone 0 | Yes |
| **B3** | Product catalog + basket on profile | Yes |
| **B4** | RevenuePeriod + Signal strip with deltas/sparklines from audit history | Yes |
| **B5** | Mode toggle (exec/operator density + Zone 5 collapse) | Yes |
| **B6** | Generate Brief print/PDF one-pager from live data | Yes — kills hand PPT |
| **B7** | Share link + expiry | Yes |
| **B8** | i18n + RTL (`dir`, AR copy, Plex Arabic) | Yes |
| **B9** | Group hygiene (archive, assign filter) + account owner + logo | Yes |
| **B10** | Scheduled top-N briefs (optional) | Yes |

Do not wait for AI draft. That is post-B6 polish.

---

## 10. Annotated wireframe notes

See interactive mockup: [`customer-profile-mockup.html`](./customer-profile-mockup.html)

Views in the mockup:

1. **Executive (EN)** — Zones 0–4, Zone 5 collapsed  
2. **Operator (EN)** — denser, Zone 5 open, edit affordances  
3. **Arabic RTL** — mirrored rail, AR copy, Western digits  
4. **Executive Brief** — print/share one-pager  
5. **Mobile** — narrow viewport stack  

Realistic data: Atlas Retail Group, Huda Al-Amri (CEO), 21.4M SAR (2025), YTD 12.2M (57% of 2025), basket 7, Tier 1, next step activation support for Digital Document + Nazeer.

---

## 11. File touch list (when implementation starts)

| Area | Files |
|---|---|
| Page shell | `business-entity-detail.{ts,html,scss}` |
| Attendees → people | `business-entity-attendees.*` |
| Models | `business-entity.model.ts`, new brief/product models |
| API | new routes under `backend/src/modules/` + Prisma migration |
| Tokens | `frontend/src/styles.scss` (Briefing Desk tokens) |
| i18n | introduce `assets/i18n/en.json`, `ar.json` (package already has ngx-translate) |

---

## STATUS

**DONE** — Spec + mockup path locked with D1/D2 recommendations.  
Implementation starts when you trigger the build (suggest **B0 → B1 → B6** as the shortest path that kills the hand-built slide).
