# Arogya 2.0 — Integrated AI Healthcare Platform

> **BTech Academic Project** | React + Vite + Supabase + AI

A full-stack, role-based healthcare management platform integrating Hospital Management, Medical Records, and an AI Medical Assistant into one unified website.

---

## Features

| System | Key Features |
|--------|-------------|
| **Hospital Management** | 5 role dashboards, patient registration, appointments, staff management, audit logs |
| **Medical Records** | Visit notes, lab orders, PDF uploads, prescription workflow with approval |
| **AI Medical Assistant** | Chat interface, report summarization, medical Q&A, conversation history |

## Roles

| Role | Access |
|------|--------|
| Admin | Full system access, staff management, audit events |
| Receptionist | Patient registration, appointment booking |
| Doctor | Appointments, clinical notes, prescriptions, lab reports, AI assistant |
| Lab Staff | Lab orders queue, report upload |
| Patient | Own appointments, records, prescriptions (approved only), AI assistant |

---

## Quick Start

### Prerequisites
- Node.js 18+
- A free [Supabase](https://supabase.com) account

### Step 1 — Install and Run Frontend
```bash
cd frontend
npm install
npm run dev
```
Open http://localhost:5173

> The app will run but show login errors until Supabase is configured.

---

## Full Setup (Required for Authentication & Data)

### Step 2 — Create Supabase Project
1. Go to [https://supabase.com](https://supabase.com) and create a new project
2. Copy your **Project URL** and **Anon Key** from Settings → API

### Step 3 — Configure Environment Variables
```bash
cd frontend
copy .env.example .env
```
Edit `frontend/.env`:
```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
VITE_SUPABASE_ANON_KEY=your_anon_key_here
```

### Step 4 — Run Database Migrations
1. Open Supabase Dashboard → **SQL Editor**
2. Paste and run `supabase/migrations/001_init.sql`
3. This creates all 10 tables, RLS policies, indexes, and triggers

### Step 5 — Create Demo Auth Accounts
In Supabase Dashboard → **Authentication → Users → Invite user**, create:

| Email | Password | Role |
|-------|----------|------|
| admin@arogya.demo | Demo@1234 | (set via SQL) |
| doctor@arogya.demo | Demo@1234 | (set via SQL) |
| reception@arogya.demo | Demo@1234 | (set via SQL) |
| lab@arogya.demo | Demo@1234 | (set via SQL) |
| patient@arogya.demo | Demo@1234 | (set via SQL) |

Then run in SQL Editor:
```sql
UPDATE public.profiles SET role='admin', full_name='Admin User' WHERE email='admin@arogya.demo';
UPDATE public.profiles SET role='doctor', full_name='Dr. Priya Sharma', specialization='General Medicine' WHERE email='doctor@arogya.demo';
UPDATE public.profiles SET role='receptionist', full_name='Ravi Kumar' WHERE email='reception@arogya.demo';
UPDATE public.profiles SET role='lab_staff', full_name='Sunita Patel' WHERE email='lab@arogya.demo';
UPDATE public.profiles SET role='patient', full_name='Amit Singh' WHERE email='patient@arogya.demo';
```

Then run `supabase/migrations/002_seed_demo.sql` for synthetic patient data.

### Step 6 — Create Private Storage Bucket
In Supabase Dashboard → **Storage**:
1. Click **New bucket**
2. Name: `medical-reports`
3. Toggle **Public**: OFF (keep it private)
4. Click Create

### Step 7 — Deploy Edge Functions (AI Assistant)

Install Supabase CLI:
```bash
npm install -g supabase
```

Login and link:
```bash
supabase login
supabase link --project-ref YOUR_PROJECT_ID
```

Deploy functions:
```bash
supabase functions deploy ai-assistant
supabase functions deploy summarize-report
```

Set AI API key (choose one):
```bash
# Option A: OpenRouter (recommended — supports Gemini, GPT-4, Claude)
supabase secrets set OPENROUTER_API_KEY=sk-or-your-key-here

# Option B: Google Gemini
supabase secrets set GEMINI_API_KEY=your-gemini-key-here
```

Get OpenRouter key free at: https://openrouter.ai
Get Gemini key free at: https://aistudio.google.com

---

## Project Structure

```
Arogya 2.0/
├── frontend/
│   ├── src/
│   │   ├── components/       # Sidebar, Topbar, LoadingScreen
│   │   ├── hooks/            # useAuth.jsx (AuthContext)
│   │   ├── layouts/          # DashboardLayout.jsx
│   │   ├── pages/
│   │   │   ├── dashboards/   # AdminDashboard, DoctorDashboard, etc.
│   │   │   ├── Login.jsx
│   │   │   ├── Patients.jsx
│   │   │   ├── Appointments.jsx
│   │   │   ├── MedicalRecords.jsx
│   │   │   ├── LabReports.jsx
│   │   │   ├── Prescriptions.jsx
│   │   │   ├── AIAssistant.jsx
│   │   │   └── StaffManagement.jsx
│   │   ├── services/
│   │   │   └── supabaseClient.js
│   │   ├── App.jsx           # Router + protected routes
│   │   └── index.css         # Tailwind + component classes
│   ├── .env.example
│   └── tailwind.config.js
├── supabase/
│   ├── migrations/
│   │   ├── 001_init.sql      # All tables, RLS, triggers
│   │   └── 002_seed_demo.sql # Demo data
│   └── functions/
│       ├── ai-assistant/     # Edge Function: AI chat
│       └── summarize-report/ # Edge Function: PDF summarization
├── .gitignore
└── README.md
```

---

## Security Features

- **Row Level Security (RLS)** on all tables
- **Private Supabase Storage** for medical files (signed URLs, 10min expiry)
- **Server-side AI** — API keys never exposed to frontend
- **Role escalation protection** — only admins can assign admin role
- **Audit logging** for all sensitive operations
- **Input validation** on all forms
- No `.env` committed to git

---

## Tech Stack

- **Frontend**: React 18, Vite, Tailwind CSS v3, React Router v6, Lucide Icons
- **Backend**: Supabase (PostgreSQL, Auth, Storage, Edge Functions)
- **AI**: OpenRouter API or Google Gemini (server-side only)
- **Language**: JavaScript (frontend), TypeScript (Edge Functions)

---

## Demo Credentials (after setup)

| Role | Email | Password |
|------|-------|----------|
| Admin | admin@arogya.demo | Demo@1234 |
| Doctor | doctor@arogya.demo | Demo@1234 |
| Receptionist | reception@arogya.demo | Demo@1234 |
| Lab Staff | lab@arogya.demo | Demo@1234 |
| Patient | patient@arogya.demo | Demo@1234 |

---

*Built as a BTech academic project. Uses synthetic patient data only. Not for clinical use.*
