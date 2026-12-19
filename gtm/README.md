# FleetOps MZ · Go-to-market: the first 5 paying pilots

Internal working folder, started 17 Dec 2026. **Target: 5 fleets paying for a pilot by 15 Mar 2027** (stretch goal: 28 Feb).
The plan is remote-first: no field visits and no warm network, so everything runs on WhatsApp, the phone and video calls.
`pipeline_tracker.csv` (prospects' names and numbers) and `assets/` (video clips) are git-ignored in `gtm/.gitignore`.

## The plan on one screen

| | |
|---|---|
| **Who** | Owners of for-hire road haulage companies with 10–30 trucks of their own, running on WhatsApp, Excel and paper. Beira–Dondo–Chimoio first, plus fleets that fit in Maputo–Matola, Nacala–Nampula and Tete. |
| **Why now** | Diesel went from 79.88 to 116.25 MZN/L on 7 May 2026 (+45.5%). Every owner now needs to know which trips and customers still leave a margin. |
| **What we sell** | Margin per trip, truck, customer and route · every fuel fill and expense checked · documents that warn before they expire · a driver app that works without coverage. |
| **Offer** | *Frotas Fundadoras*: 5 numbered slots, 90 days at 750 MZN per truck per month + IVA (list 1,500). We set it up remotely in 7 days, **the first invoice goes out at go-live**, the first month is refundable, and the founder price of 1,000 is locked for 24 months. |
| **ROI anchor** | During the pilot it costs the equivalent of ~6.5 litres of diesel per truck per month. |
| **How we reach them** | WhatsApp, asking permission first → a 76-second video → a 15-minute WhatsApp video call → a free Raio-X on their own numbers → proposal. Phone calls, connectors, the transporters' association, LinkedIn and e-mail feed it. |
| **Funnel targets** | 200 accounts listed → 150 contacted → 40 conversations → 15 diagnostic calls → 8 Raio-X → 5 paid. |

Reasoning and details: [01](01_icp_and_messaging.md). Readiness: [00](00_pilot_readiness.md). The list: [02](02_prospecting_playbook.md). Messages: [03](03_outreach_sequences.md). Calls and closing: [04](04_discovery_and_closing.md). One-pager and agreement: [05](05_pilot_agreement.md).

## What selling remotely changes

- **The list comes from public sources, not the road:** the Logistics Cluster transporter list, directories, Google Maps, Facebook and LinkedIn ([02](02_prospecting_playbook.md)). A paid scout in Beira for one day is an option.
- **Trust has to be built without a handshake:** a 60-second founder video, a one-page site, company details and NUIT on every document, the invoice at go-live instead of at signature, and the 30-day refund.
- **"Show their truck, not ours" becomes a 60-second personalised screen video** for the 20 best accounts: their company's name in FleetOps, their route, three sample trucks ([03](03_outreach_sequences.md) §8).
- **Setup, training and reviews happen by video call.** The person in charge holds the phone up for the drivers' training.
- **More volume and more time:** 200 accounts instead of 120, and mid-March instead of the end of February.

## Where the first 5 will come from

Ranked by how fast each one turns into a paid pilot.

1. **WhatsApp to owners, asking permission first, then the 76-second video** ([03](03_outreach_sequences.md), Sequence A). This is the engine.
2. **Phone calls to the same list** (Sequence B). Owners answer their phones, and a 45-second call earns permission to send the video.
3. **Connectors** (Sequence C): accountants who keep transport companies' books, despachantes and forwarders, truck dealers and workshops. One accountant can open five doors. The commission is one month of the client's pilot fee.
4. **The transporters' association** (Sequence D): a 15-minute online talk, *«Margem por viagem depois da subida do gasóleo»*, or a 5-minute video for the members' WhatsApp group, plus 3 free Raio-X.
5. **Freight groups on Facebook and WhatsApp.** Owners who post available trucks have idle capacity, so the margin pain is happening today.
6. **LinkedIn** (Sequence F) for firms in Maputo and Nacala whose managers are on LinkedIn, and for trigger 3 (a new manager).
7. **E-mail** (Sequence E) for companies with a website and a named manager.

## This week (17–23 Dec)

1. Readiness section A ([00](00_pilot_readiness.md)): set up the WhatsApp Business number, record the founder video, get the domain and one-page site, enter the prices in `/platform/plans`.
2. Watch the five clips in `gtm/assets/` once. The default first video is `01-margem-e-gasoleo-76s.mp4`.
3. Verify the 21 Tier 1 accounts in `pipeline_tracker.csv` ([02](02_prospecting_playbook.md) §4 and §6), starting with the 16 on the Beira corridor, and write one personal line for each.
4. **No cold messages to owners between 24 Dec and 4 Jan.** First touches start on 5 Jan. Before Christmas, connectors can get a short message. ASTROS publishes no contact, so ask CTA, ACB or ACIS for an introduction ([02](02_prospecting_playbook.md) §6).

## Calendar

| Week | Dates | Focus | Exit criteria |
|---|---|---|---|
| 0 | 17–23 Dec | Readiness A; verify Tier 1; ask for the ASTROS introduction; message 10 connectors | WhatsApp Business live; founder video recorded |
| 1 | 28 Dec–3 Jan | Readiness B; personalised videos for the top 10; grow the list to 200 | Supabase on a paid plan; driver app installable; ≥ 150 accounts with a number |
| 2 | 4–10 Jan | Launch: 25 first touches a day, plus calls | ≥ 10 conversations; ≥ 3 diagnostic calls |
| 3 | 11–17 Jan | Diagnostic calls; first Raio-X | ≥ 2 Raio-X |
| 4 | 18–24 Jan | Raio-X calls and proposals | **Pilot #1 signed** |
| 5 | 25–31 Jan | Onboard #1 remotely; keep 20 first touches a day | **#1 live and invoiced**; #2 signed |
| 6 | 1–7 Feb | (3 Feb is a holiday.) Second wave of the list | #2 live; #3 signed |
| 7 | 8–14 Feb | #1's day-14 check-in; ask the first pilots for referrals | #3 live |
| 8 | 15–21 Feb | #1's day-30 review gives the first real numbers to use in outreach, with permission | #4 signed |
| 9–11 | 22 Feb–14 Mar | Referrals, the association, a third wave | **#4 and #5 paid by 15 Mar** |

**Kill criteria.** If no pilot is signed by 31 Jan, stop and revisit the ICP, the offer and the price, using what the conversations taught you (01 §11). If fewer than 10% of the first 100 touches become conversations, rewrite A1 and test the trigger variants.

## Weekly rhythm

| Day | Work |
|---|---|
| Mon | List building and research (2 h): verify and personalise 25 accounts; follow-ups |
| Tue–Thu | 8:00–11:00 first touches and follow-ups · 9:30–11:30 calls · 14:00–16:30 diagnostic and Raio-X video calls |
| Fri | Pilot check-ins, the scoreboard, one clip on WhatsApp Status, next week's plan |

Founder time in Jan–Feb: about 60% selling and onboarding, 40% engineering (readiness first, then whatever the pilots ask for).

**Scoreboard, every Friday:** accounts verified (25 a week) · first touches (75–100) · two-way conversations (8–10) · diagnostic calls (3–5) · Raio-X (2) · signed and paid pilots.
**Pilot health, per fleet, every week:** share of trips recorded · drivers active in the app · fuel anomalies reviewed · expenses decided within 48 h.

## Risks

| Risk | Answer |
|---|---|
| Owners don't trust a stranger they've never met | The founder video, the one-page site, NUIT on every document, the invoice at go-live, the 30-day refund |
| WhatsApp restricts the number as spam | One to one only, at most 25 new conversations a day, a personal line in every message, permission before any video, stop at «não» ([03](03_outreach_sequences.md) §10) |
| Public listings are stale | Verify every number before the first touch ([02](02_prospecting_playbook.md) §4); expect a share of dead numbers |
| Driver app not ready in time | Office-only pilot: the web app covers all three pillars when the office records trips, fuel and expenses. Drivers join later |
| A pilot loses data, or a user gets locked out | Readiness B before any real data |
| Selling and building at the same time | The time split above. Build nothing new unless a paying pilot asks for it |

## Files

| File | Phase | Status |
|---|---|---|
| [00_pilot_readiness.md](00_pilot_readiness.md) | Readiness: before outreach, before pilot data, before pilot #2 | v2 |
| [01_icp_and_messaging.md](01_icp_and_messaging.md) | 1 · ICP, triggers, value proposition, offer | v1.1 |
| [02_prospecting_playbook.md](02_prospecting_playbook.md) | 2 · Sources, search strings, research routine, scoring, the seeded list | v1 |
| [03_outreach_sequences.md](03_outreach_sequences.md) | 3 · Sequences A–F, quick replies, WhatsApp Business setup | v1 |
| [04_discovery_and_closing.md](04_discovery_and_closing.md) | 4 · Diagnostic call, Raio-X close, objections, onboarding | v1 |
| [05_pilot_agreement.md](05_pilot_agreement.md) | 4 · One-page presentation and pilot agreement (PT + EN) | v1, lawyer review before first use |
| `pipeline_tracker.csv` | The pipeline: 143 accounts (92 trucking companies, 51 connectors) seeded from public sources on 17 Dec. Git-ignored | v1 |
| `assets/` | 5 WhatsApp-ready clips (git-ignored) | v1 |

Pipeline stages: `listed → verified → contacted → conversation → diagnostic → raio_x → proposal → signed → paid`, or `lost` / `nurture`.

## Market facts used (check before quoting them to an owner)

- Diesel: 79.88 → 116.25 MZN/L on 7 May 2026 (+45.5%) after the Middle East supply shock, with renewed fuel-supply trouble in August. A road-maintenance fuel-tax rise of about 6.36 MZN/L on diesel is planned. I found no later price revision, so confirm the current ARENE price.
- A 30-truck minimum fleet for freight licences is under review, announced in Beira in November 2026. The outcome is unknown.
- IVA standard rate: 16%.

Sources:
[diesel +45.5% (Lusa via Notícias ao Minuto)](https://www.noticiasaominuto.com/mundo/2985431/litro-de-gasoleo-vai-subir-em-mocambique-em-45-5-e-gasolina-em-12-1) ·
[new fuel-crisis wave, Aug 2026](https://www.noticiasaominuto.com/mundo/3032010/governo-de-mocambique-investiga-nova-vaga-de-crise-de-combustiveis) ·
[planned fuel-tax rise (RTP)](https://www.rtp.pt/noticias/economia/mocambique-preve-aumentar-a-taxa-sobre-combustiveis-para-conservar-estradas_n1777299) ·
[road transport regulation review (AllAfrica)](https://allafrica.com/stories/202611260260.html) ·
[30-truck minimum under review (Club of Mozambique)](https://clubofmozambique.com/news/mozambique-government-to-review-30-truck-minimum-requirement-for-transport-licences/) ·
[ASTROS with the CTA (Club of Mozambique)](https://clubofmozambique.com/news/cargo-flow-between-mozambique-and-zambia-cta-seeks-solutions-for-road-hauliers/) ·
[Mozambique Transporter Contact List (Logistics Cluster)](https://lca.logcluster.org/mozambique-48-mozambique-transporter-contact-list) ·
[IVA 16% (PwC)](https://taxsummaries.pwc.com/Mozambique)
