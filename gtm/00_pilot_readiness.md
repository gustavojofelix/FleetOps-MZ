# 00 · Readiness

Version 2 · 17 Dec 2026, rebuilt for remote selling.

These are the things that must be true before we sell, and before a paying fleet puts real data in FleetOps. The delivery items come from the project's own docs: the README's "Not available yet" section, `docs/DEPLOYMENT.md` and `FleetOps Driver/README.md`. If a pilot loses data or locks its owner out, we lose the reference we are paying to earn. And because we sell without meeting anyone, owners will judge whether we are real from what they can check on a phone.

## A · Before the first outreach message (by 4 Jan)

| # | Item | Why | Effort |
|---|---|---|---|
| A1 | WhatsApp Business on a FleetOps number, separate from your personal one: profile, catalogue, quick replies, labels, greeting ([03](03_outreach_sequences.md) §10) | It's the sales channel, the support line the offer promises, and the sender of every message | 1 h |
| A2 | A 60-second founder video, face to camera, in Portuguese: who you are, why you built FleetOps for transporters, that you answer personally, your number | Owners buy from people. Remotely, this video is the handshake | 1 h |
| A3 | A domain, a one-page site (the 76-second video, the program, a WhatsApp button, company name and NUIT) and e-mail on that domain | Owners and connectors will check that you exist before replying. This is for credibility, not SEO | 1 day |
| A4 | Prices in `/platform/plans`; bank and M-Pesa/e-Mola details; an invoice template with NUIT and IVA 16% | Prices and invoicing were approved on 17 Dec | ½ day |
| A5 | PDFs of the one-pager and the agreement ([05](05_pilot_agreement.md)) with company details filled in | «Mande-me uma brochura» needs an answer within the hour | 1 h |
| A6 | WhatsApp-ready video clips | **Done on 17 Dec:** `gtm/assets/` | — |

## B · Before the first Raio-X and before pilot #1 holds real data (by 10 Jan)

| # | Item | Why it matters in a pilot | Effort |
|---|---|---|---|
| B1 | Move the production Supabase project to a paid plan, then restore one backup into a scratch project | The free plan keeps no restorable backups, and it pauses a project after a week without activity | 1 h + the restore test |
| B2 | Create the staging project and push every migration there first | DEPLOYMENT.md says to do this "before the first paying customer". A bad migration on production breaks every pilot at once | ½ day |
| B3 | Make sure production has every migration up to `20261219090000_driver_positions` (`npx supabase migration list`), plus both edge functions, `driver-access` and `driver-push`, with their secrets | Drivers can't sign in without them. `20261219090000_driver_positions.sql` and its test haven't been committed yet | ½ day |
| B4 | Driver app: a signed release build, a way to install it, and Firebase push turned on | Without push, drivers only see alerts while the app is open. A personal Play Console account must run a closed test (12 testers, 14 days) before it can publish to production, and the pilots' drivers can be those testers. Organisation accounts are exempt. A direct APK link sent on WhatsApp works in the meantime | 1–2 days |
| B5 | A written procedure for an office user who gets locked out: you reset the password with a service-role script, within 2 working hours | No e-mail is sent, so "forgot password" can't work. Drivers are covered because the manager resets their PIN | 1 h |
| B6 | An Excel import script that loads trucks, drivers, documents, trips, fuel and expenses into one company, reusing the record shapes in `tools/demo-data` | Every Raio-X and every 7-day setup depends on it. Without it, the Raio-X has to be done in a spreadsheet | 2–3 days |

## C · Before pilot #2

| # | Item | Why | Effort |
|---|---|---|---|
| C1 | Custom SMTP for Supabase Auth, a "forgot password" link and invitation e-mails | Replaces the manual reset in B5 | 1 day |
| C2 | A pilot health query: per company, per week, the trips created, fuel and expense records, drivers signed in and documents loaded | Usage predicts conversion. Read it every Friday | ½ day |
| C3 | A one-page driver quick-start in Portuguese with screenshots, and the plan for training drivers by video call (the champion holds the phone) | Driver adoption is the main risk in a pilot, and you won't be in the yard | ½ day |
| C4 | Have a lawyer review the terms of use, the privacy policy (including consent to location sharing) and the agreement in 05 | The README calls the terms a base text, and five agreements will point to them | external |
| C5 | A 5-minute recorded talk, «Margem por viagem depois da subida do gasóleo», for associations' WhatsApp groups ([03](03_outreach_sequences.md), D2) | One video reaches every member of an association | ½ day |

## D · Useful

| # | Item | Why | Effort |
|---|---|---|---|
| D1 | Read `/platform/errors` every morning while pilots are running | Errors are logged, but nothing alerts you | 5 min a day |
| D2 | Before recording new demo videos, set the demo data's diesel price to today's level (about 116 MT/L) | The current videos show about 89 MT/L, and owners notice prices | 1 h |

## Not for sale until it exists

Stop-by-stop progress in the driver app · invoicing and customer balances · e-mail or SMS notifications · background GPS · integrations (GPS trackers, Primavera, PHC, SAP) · live exchange rates.

When a prospect asks for one of these, answer *«Está no roadmap. Qual destes lhe faz mais falta?»* and write their answer in the tracker. That is the pilots' input to the product.
