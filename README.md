# Customer Platform

Full-stack Customer Platform implementing the workflow diagram: Business Entity Groups, Business Entities (Partners / Clients / End Users), group-based data maintenance with history + audit, tier configuration, an authorized-user dashboard, and communication (meeting/call) scheduling with status updates.

- `backend/` — Node.js + Express + TypeScript API, Prisma ORM, SQLite database.
- `frontend/` — Angular application.

## Backend setup

```bash
cd backend
npm install
npm run prisma:migrate   # creates dev.db and applies the schema
npm run seed             # creates an admin user + sample data
npm run dev              # starts the API on http://localhost:3000
```

Seeded accounts (see `src/seed.ts`):

| Role   | Email             | Password    |
| ------ | ----------------- | ----------- |
| Admin  | admin@elm.sa      | Admin@123   |
| Member | omar@elm.sa       | Member@123  |
| Member | basem@elm.sa      | Member@123  |

## Frontend setup

```bash
cd frontend
npm install
npm start   # starts the Angular dev server on http://localhost:4200
```

The frontend expects the API at `http://localhost:3000/api` (see `src/environments/environment.ts`).

## Business Entities

### Final Classifications

- **Tier 1 (75–100)** — Strategic partner, direct contact with the CEO
- **Tier 2 (50–74)** — Advanced partner
- **Tier 3 (below 50)** — Emerging partner

## Roles

- **Admin**: manages Business Entity Groups, Business Entities (CRUD + type + group assignment), Tier Configuration, and schedules Communications.
- **Member (assigned group)**: maintains Business Entity data for entities assigned to their group(s); all changes are recorded in a history/audit trail. Members who are "needed people" on a Communication can update its status.
- Both roles can view the Dashboard and Business Entities/Communications lists.
