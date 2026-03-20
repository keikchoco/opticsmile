# OpticSmile Next.js Migration

This workspace was migrated from a PHP monolith to a Next.js App Router project.

## Project Layout

- app/: Next.js routes, dashboard pages, and API handlers.
- lib/: MongoDB, auth, and query utilities.
- components/: reusable UI components.
- legacy/: archived PHP implementation.

## Setup

1. Copy environment template:

	cp .env.example .env.local

2. Update MongoDB values in .env.local.

3. Install dependencies:

	npm install

4. Start development server:

	npm run dev

5. Open http://localhost:3000.

## Migrated Features

- Landing, login, and register pages.
- Cookie-based authentication with role-aware dashboards.
- Patient routes: home, booking, appointments, billing, treatments.
- Dentist routes: home, schedule, treatments.
- Staff routes: home, appointments, patients.
- Admin routes: home, users, branches, services.
- API routes replacing PHP actions:
  - /api/auth/login
  - /api/auth/register
  - /api/auth/logout
  - /api/appointments
  - /api/appointments/[id]
  - /api/branches
  - /api/dentists
  - /api/payments
  - /api/treatments
  - /api/patients

## Notes

- Legacy PHP files are preserved under legacy/ for reference.
- Update AUTH_SECRET in production.
