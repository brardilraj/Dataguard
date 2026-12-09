# DataGuard — Transaction Validation Platform

DataGuard is a browser-first transaction CSV validation and data-cleaning platform built with **Next.js 14**, **TypeScript**, **Tailwind CSS**, **PapaParse**, and optional **Google Gemini** AI insights. It runs high-speed rule-based validation directly in the browser and optionally enriches flagged rows with AI anomaly insights.

> **Standalone mode included:** The repository also contains a zero-build static web version ([`index.html`](index.html), [`app.js`](app.js), [`engine.js`](engine.js), [`config.js`](config.js), [`styles.css`](styles.css)) for 100% offline/client-side usage.

---

## Features

- **Drag-and-Drop CSV Parsing** — Powered by PapaParse with a built-in 14-row sample dataset (`Load sample data`) for instant testing.
- **Automatic Column Detection** — Matches common header variants (`order_id`/`txn_id`, `phone`/`mobile`, `country_code`/`cc`, `email`, `amount`/`price`/`total`, `payment_mode`/`method`, `quantity`/`qty`, `name`, `product`, and date columns).
- **Configurable Rule Engine** — Toggleable checks in the sidebar:
  - **Phone Validation**: Strips formatting (`+`, `-`, spaces, parentheses, leading `00`) and validates digit length against editable per-country rules (`IN`, `SG`, `US`, `GB`, `MY`, `AU`, `AE`, `JP`, `CA`, `DE`, `FR`), falling back to 7–15 digits when no country rule matches.
  - **Date Format & Sanity Check**: Validates `YYYY-MM-DD`, `DD-MM-YYYY`, `MM/DD/YYYY`, `DD/MM/YYYY`, `YYYY/MM/DD`, `DD.MM.YYYY`, ISO datetime, and SQL datetime formats, ensuring valid calendar dates between `2000` and `currentYear + 5`.
  - **Email Format**: Validates email structure.
  - **Amount Integrity**: Ensures numeric, non-negative values (flags `0` as a warning).
  - **Quantity Check**: Flags non-positive quantities as warnings.
  - **Null / Empty Field Check**: Flags missing required fields (`orderId`, `email`, `phone`, `name` when present in headers).
  - **Duplicate Order ID Detection**: `Set`-based deduplication across the uploaded file.
  - **Payment Mode Check**: Validates against allowed modes (`cash`, `card`, `upi`, `netbanking`, `wallet`, `cod`, `online`, `credit`, `debit`, `paypal`, `stripe`, `neft`, `rtgs`, `cheque`).
- **AI Anomaly Insights (Optional)** — Sends up to 30 flagged rows (`invalid` / `warn`) to `POST /api/validate` using `gemini-1.5-flash` to surface non-obvious business-logic anomalies. Degrades gracefully if `GEMINI_API_KEY` is not set.
- **Analytics & Logs** — Real-time validation progress, live log stream, Data Quality Score, top error distribution, and row status breakdown (`Valid`, `Invalid`, `Warnings`).
- **Chunked Exports & Reports** — Export cleaned rows, error/warning rows, a summary report CSV, or split valid rows into configurable chunks (`chunk_01.csv`, `chunk_02.csv`, etc.) annotated with `_validation_status`, `_errors`, and `_warnings`.

---

## Tech Stack

- **Framework**: Next.js 14 (App Router), React 18, TypeScript 5
- **Styling**: Tailwind CSS 3, Lucide React icons
- **CSV Processing**: PapaParse
- **AI Integration**: Google Generative AI SDK (`@google/generative-ai`, `gemini-1.5-flash`)

---

## Getting Started

### Prerequisites

- Node.js 18+ and npm

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables (Optional)

To enable Gemini AI insights on flagged rows, copy `.env.example` to `.env.local` and add your API key from [Google AI Studio](https://aistudio.google.com):

```bash
cp .env.example .env.local
```

```env
GEMINI_API_KEY=your_gemini_api_key_here
```

> If `GEMINI_API_KEY` is omitted or left as the placeholder, rule-based validation and CSV exports still work normally.

### 3. Run Locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start the Next.js development server |
| `npm run build` | Build the production application |
| `npm run start` | Start the production server |
| `npm run lint` | Run Next.js linting |

---

## Exports

From the **Download** tab, you can export:

- `validated_clean.csv` — All non-invalid rows (`valid` + `warn`) with `_validation_status`, `_errors`, and `_warnings` columns.
- `validation_errors.csv` — All `invalid` and `warn` rows with issue details.
- `validation_report.csv` — Summary metrics, top 10 error/warning frequencies, and invalid row breakdown.
- `chunk_XX.csv` — Valid/clean rows split into configurable batch sizes (default: `500` rows per file, configurable from `50` to `10,000`).

---

## Project Structure

```text
dataguard/
├── app/
│   ├── api/
│   │   └── validate/
│   │       └── route.ts      # Gemini 1.5 Flash AI analysis endpoint
│   ├── lib/
│   │   ├── chunker.ts        # CSV serialization, chunk splitting, summary report generator
│   │   └── validator.ts      # Column auto-detection & rule-based validation engine
│   ├── globals.css           # Tailwind & theme styles
│   ├── layout.tsx            # Root Next.js layout & metadata
│   └── page.tsx              # Main dashboard UI (upload, rules, results, stats, export)
├── .env.example              # Environment variable template
├── next.config.js            # Next.js configuration
├── package.json              # Dependencies and scripts
├── tailwind.config.js        # Tailwind configuration
├── tsconfig.json             # TypeScript configuration
├── vercel.json               # Vercel deployment settings
├── index.html                # Standalone static HTML app (zero-build)
├── app.js                    # Standalone static UI controller
├── engine.js                 # Standalone static CSV parser & validation engine
├── config.js                 # Standalone static country/date/payment configs
└── styles.css                # Standalone static design system
```

---

## Deployment

### Vercel (Next.js App)

This repository includes a [`vercel.json`](vercel.json) configured for Next.js. Push to GitHub and import the repository in Vercel, adding `GEMINI_API_KEY` in Project Environment Variables if you want AI insights enabled.

### Static / Surge.sh (Standalone Version)

To deploy the zero-build static files directly:

```bash
npx surge . dataguard-validator.surge.sh
```
