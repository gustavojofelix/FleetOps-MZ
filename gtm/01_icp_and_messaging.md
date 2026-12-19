# 01 · ICP & messaging (Phase 1)

Version 1.1 · 17 Dec 2026 · updated for remote selling after your answers (section 12).

**In one paragraph.** We sell first to the **owner of a for-hire road haulage company with 10–30 trucks of its own**, who still runs on WhatsApp, Excel and paper. We start in Beira–Dondo–Chimoio and also take fleets that fit from Maputo, Nacala and Tete. We lead with the question every owner has had since diesel went up 45% in May 2026: *which trips and customers still leave me a margin, and where is my diesel going?* The offer is a paid, done-for-you 90-day pilot called *Frotas Fundadoras*, with 5 numbered slots. It costs about 6.5 litres of diesel per truck per month and is invoiced only once the fleet is running, and we refund the first month if it isn't worth it. Everything happens remotely, on WhatsApp and video calls.

---

## 1. What we are actually selling

Sell only what a pilot fleet can use on day 1.

| Capability | State today | Role in the pitch |
|---|---|---|
| Trips, dispatch board, vehicles, drivers, trailers, customers (web, works on a phone, PT/EN) | Ready | The daily backbone. The owner checks it on their phone |
| Contribution margin per trip, customer, truck and route; cost and revenue per km; a reports library; CSV export and print | Ready | **Pillar 1** |
| Fuel records with 4 automatic checks: litres above tank capacity, odometer going backwards, consumption outside the truck's expected L/100 km, total ≠ litres × price. Consumption per truck; average price per litre by country and currency | Ready | **Pillar 2.** Each fill needs the odometer reading and the full-tank flag |
| Expenses by category (tolls, border fees, per diems, tyres, fines…) approved by the owner, an admin or finance | Ready | **Pillar 2** |
| Documents for trucks, trailers, drivers and trips, with stored files and expiry warnings | Ready | **Pillar 3** |
| Maintenance work orders, notifications, roles, audit trail, MZN/USD/ZAR | Ready | Supporting proof. The audit trail appeals to owners who don't trust their staff |
| Driver app (Android): sign-in with phone number + PIN; trip steps; fuel and expenses with receipt photos; proof of delivery with signature and photos; pre-trip inspection (a safety-critical failure blocks departure); incidents; documents; alerts; works without coverage | Built and connected to the backend. It still needs a signed release build and push setup ([00](00_pilot_readiness.md)) | **Enabler.** The office can record everything itself, so a pilot never depends on drivers adopting the app |
| Driver location | The driver chooses, per trip. About one position every 5 min, only while the app is open; deleted after 90 days | Never sell it as tracking |
| Excel import · invoicing · e-mail · integrations · stop-by-stop progress | Not built yet | Roadmap questions, not promises |

## 2. Why now: Q1 2027 is the window

- **The diesel shock.** Diesel went from 79.88 to 116.25 MZN/L on 7 May 2026 (+45.5%), after a supply crisis with queues in April–May and new trouble in August. A road-maintenance fuel-tax rise of about 6.36 MZN/L on diesel is planned. Freight rates rarely rose by the same amount, so some customers and routes now cost more than they pay. Nobody running on WhatsApp and Excel can say which ones.
- **The regulator is looking at the sector.** The road transport regulation sets a 30-truck minimum fleet for freight licences, and that rule is under review after Sofala's road freight transporters pushed back. The Minister announced the review in Beira in November 2026 and named road safety and digital transformation among four priorities. Expect owners to be thinking about scale, compliance and safety records. *Watch this, but don't lead with it*, because the outcome is unknown.
- **January.** Owners close 2026 and plan 2027, and accountants chase receipts. "How long did it take to close December?" is a question that lands.

## 3. Ideal Customer Profile

### 3.1 Tier A: where the first 5 come from

| Filter | Tier A |
|---|---|
| Business | For-hire road freight with **its own trucks** (not a pure broker) |
| Fleet | **10–30 heavy trucks in service** (accept 8–40): tractor + semi-trailer, rigid trucks, tankers, tippers |
| Base | Beira–Dondo–Chimoio first. Because we sell remotely, fleets that match in Maputo–Matola, Nacala–Nampula and Tete count too |
| Routes | Port of Beira ↔ Chimoio, Tete/Moatize, Maputo, and/or cross-border via Machipanda (Mutare, Harare), Malawi, Zambia, DRC |
| Cargo | Containers, bulk (fertiliser, grain, sugar, coal), fuel, general cargo |
| Ownership | Run by its owner (sócio-gerente), a family or 2–3 partners. The owner is in the yard most days |
| Office | 1–5 people (a dispatcher, a finance clerk); an external accountant |
| Tools today | WhatsApp groups, Excel, paper waybills, perhaps a GPS tracker. **No** fleet or TMS software |
| Drivers | Most have an Android phone with WhatsApp |

**Why 10–30 trucks.** Below about 10, the owner still keeps everything in their head and the fee feels optional. Above about 40 there are ERPs, committees and an IT person. Between 10 and 30, one person decides and the chaos is daily.

### 3.2 Who's in the room

| Role | Part in the deal | What they say | What wins them over | What kills the deal |
|---|---|---|---|---|
| **Dono / sócio-gerente** | Economic buyer. Decides alone or with a partner | "O gasóleo não bate certo." "Só sei como correu o mês quando o contabilista fecha." "Não sei que cliente compensa." | Margin and control without being in the yard all day; seeing the founder's face on video, and a registered company behind the invoice | Complexity; "my drivers won't use it"; fear that their data leaks to competitors or the tax office; vendors who disappear |
| **Chefe de operações / despachante interno** | Champion and daily user | "Passo o dia ao telefone a perguntar onde está o camião." "Os recibos chegam uma semana depois." | The dispatch board, trip status from the driver, fewer calls, a one-click report that makes them look good to the owner | Typing everything twice, on WhatsApp and in FleetOps |
| **Financeiro / contabilista** | Influencer who can block | "Faltam recibos." "Meticais, dólares e rands misturados." "Ajudas de custo sem justificação." | Approvals with receipt photos, expense and fuel reports, CSV, audit trail | One more system to reconcile |
| **The owner's son or daughter, or a new manager** | Hidden champion | "Quero organizar isto." | A visible win within 90 days to present to the owner | Being overruled. Get the owner into the room early |
| **Motorista** | A user, not a buyer, and able to sabotage the pilot | "Vão controlar-me." | Proof of what they spent (no more per-diem disputes), clear instructions, dispatch one tap away, quick approvals. Location only if they agree, deleted after 90 days | Feeling watched or accused |

### 3.3 Tier B: after the first 5

Selling remotely makes fleets that match Tier A in Maputo–Matola, Nacala–Nampula and Tete part of Tier A. These segments wait:

- Contractors to mining, LNG and humanitarian logistics in Tete/Moatize and Cabo Delgado. They have heavy compliance needs and will pay more, but they buy through supplier registrations and safety audits that take months.
- Fleets carrying their own goods: distributors, construction, agribusiness. For them, pitch cost per delivery, not trip margin.
- Large fleets (40+ trucks) on the Ressano Garcia corridor, where South African systems compete hardest.

### 3.4 Not now (anti-ICP)

Fewer than 8 trucks · brokers without trucks · multinational logistics groups with head-office systems · state companies (they buy by tender) · passenger transport · anyone in the middle of an ERP rollout.

### 3.5 Five-question qualification (five yeses = Tier A)

1. **Trucks.** Are 8 or more in service?
2. **Pain.** Is at least one of these true? The owner can't state last month's margin per truck or customer; there's a fuel or expense control problem; the company lost truck-days to paperwork in the last 12 months.
3. **Decision.** Is the owner in the conversation, or will they be within 7 days?
4. **Timing.** Can they start within 30 days?
5. **Money.** When the owner hears "750 MT por camião por mês", do they say "ok" or ask a question, rather than laugh?

## 4. Three buying triggers

| # | Trigger | What you can see | Where to look | Opening line |
|---|---|---|---|---|
| 1 | **The fleet has outgrown WhatsApp**: it passed about 10 trucks, or new trucks or drivers arrived | New trucks in company colours, fresh plates, "precisa-se motoristas de pesados" ads, dealers' delivery photos | Port queues and yards; Facebook pages of companies and truck dealers (Shacman, Sinotruk/Howo, FAW, Scania, Volvo, Mercedes); job posts | "Vi os camiões novos da [Empresa], parabéns. Depois dos 10 camiões, o WhatsApp e o Excel já não dizem quanto sobra de cada viagem." |
| 2 | **A demanding new customer**: mining, LNG contractors, fuel majors, port operators, agricultural exporters, WFP or NGOs | Tender awards, supplier-registration news, posts announcing a contract or a new route | Tender pages in *Notícias* and *Diário de Moçambique*; LinkedIn; company Facebook pages | "Clientes como a [X] pedem prova de entrega com assinatura e fotos, inspecção antes de cada partida e documentos em dia. O FleetOps junta tudo isso por viagem." |
| 3 | **A new person in charge** of operations or finance (the owner's son or daughter, or a new manager), in the role for less than 6 months | LinkedIn "new position"; job ads for a chefe de operações, gestor de frota or contabilista; a new name answering the phone | LinkedIn, job boards, the conversation itself | "Quem chega para organizar uma frota tem 90 dias para mostrar resultados. Com o FleetOps, no primeiro mês já vê a margem de cada viagem e o consumo de cada camião." |

**Timing triggers for the whole market:** any change in the diesel price, and the coming fuel-tax rise (lead every message with it) · January, when owners close the year and plan the next · 3–4 weeks before an owner's peak season (sugar, maize, tobacco, cashew), never during it.

## 5. Value proposition

**One sentence**

> O FleetOps MZ mostra-lhe quanto sobra de cada viagem, de cada camião e de cada cliente, e aponta cada abastecimento e despesa que não bate certo — em 30 dias, sem instalar nada no camião.

*EN:* FleetOps MZ shows you what's left from every trip, truck and customer, and flags every fuel fill and expense that doesn't add up, within 30 days and with nothing to install on the truck.

**The ROI line.** Use it in every first conversation.

> Durante o piloto, o FleetOps custa o equivalente a 6,5 litros de gasóleo por camião por mês.

**The 30-second version, spoken on the phone**

> Sou o [Nome], engenheiro. Construí o FleetOps para transportadoras moçambicanas, a começar pelo Corredor da Beira. Desde Maio o gasóleo está 45% mais caro, e todos os donos fazem a mesma pergunta: que viagens e que clientes ainda deixam margem? O FleetOps junta a receita de cada viagem com o gasóleo, as portagens, as ajudas de custo e as taxas de fronteira, e mostra a margem por viagem, camião, cliente e rota. O motorista regista no telemóvel, com foto do recibo, mesmo sem rede. Estou a escolher 5 transportadoras para começar comigo, e o arranque fica por nossa conta. Posso mandar-lhe um vídeo de 1 minuto pelo WhatsApp?

*EN, for English-speaking owners:* I'm [Name], an engineer. I built FleetOps for Mozambican transporters, starting with the Beira Corridor. Diesel is 45% dearer since May, and every owner asks the same thing: which trips and customers still leave a margin? FleetOps puts each trip's revenue next to its diesel, tolls, per diems and border fees, and shows the margin by trip, truck, customer and route. Drivers record it on their phone with a receipt photo, even without signal. I'm choosing 5 companies to start with me, and we do the setup. Can I send you a 1-minute video on WhatsApp?

**Positioning (internal).** For owners of haulage companies with 10–30 trucks on the Beira Corridor who run on WhatsApp and Excel, FleetOps MZ is the system that shows what every trip, truck, customer and route leaves, and flags the fuel and expense records that don't add up. A GPS tracker tells you where the truck is; FleetOps tells you whether the trip paid. An ERP is built around accounts; FleetOps is built around trips, drivers and borders, in Portuguese, in MT, USD and ZAR, with a driver app that works without coverage.

**One-liners**

| Use | PT | EN |
|---|---|---|
| Against "I already have GPS" | O GPS diz-lhe onde está o camião. O FleetOps diz-lhe quanto sobrou da viagem. | Your GPS tells you where the truck is. FleetOps tells you what the trip left. |
| Diesel | Desde Maio, o gasóleo está 45% mais caro. Os seus fretes acompanharam? | Diesel is up 45% since May. Did your rates keep up? |
| Renegotiation | Renegocie o frete com números, não com palpites. | Renegotiate rates with numbers, not guesses. |
| Driver | O motorista regista na estrada, mesmo sem rede. | The driver records it on the road, even without signal. |
| Paperwork | Nenhum camião parado na fronteira por causa de um documento caducado. | No truck stuck at the border over an expired document. |
| Sign-off (from the demo video) | Cada viagem, cada custo, cada metical. | Every trip, every cost, every metical. |

### Where the value proposition was weak, and what changed

1. **"Gestão de frota" sounds like GPS, and the owner already has one.** Lead with margin and diesel. "Fleet management" is the category, not the pitch.
2. **A free 30-day trial competes with a paid pilot.** Anyone can sign up for free, so the paid pilot has to sell what the trial doesn't give: we set it up, load their data, train their drivers and review their margins with them. Never mention the free trial in outbound.
3. **"Detecta roubo de combustível" is not what the product does.** It flags records that don't add up, and it can't see fuel siphoned between fills. That claim would also turn the drivers against the pilot. Say "cada litro com conta" (every litre accounted for) instead.
4. **"Rastreamento em tempo real" isn't true.** Positions arrive only while the driver app is open, about every 5 minutes, and only if the driver agrees. Present FleetOps as something that works next to the tracker they already have, not as a tracker.
5. **Twenty modules means no message.** Use three pillars and the driver app. Everything else is "também inclui".
6. **"Operations managers at mid-sized logistics firms" (your draft ICP).** In owner-run fleets, operations managers are champions, not buyers. Sell to the owner and recruit the operations manager.
7. **Four cities at once would spread field time too thin**, but selling remotely means there's no travel to spread. Keep Beira-corridor examples in the copy, because that's the product's home, and take Tier A fleets from any corridor.

## 6. Message house

| | Pillar 1 · Margem por viagem | Pillar 2 · Cada litro e cada recibo com conta | Pillar 3 · Papelada e segurança em dia |
|---|---|---|---|
| **Pain, in their words** | "Só sei como correu o mês quando o contabilista fecha." "Não sei que cliente compensa." | "O gasóleo não bate certo." "Despesas sem recibo." "Ajudas de custo inflacionadas." | "Camião parado em Machipanda por causa do seguro." "A carta do motorista caducou e ninguém viu." |
| **What FleetOps does** | Revenue minus recorded direct costs (fuel, tolls and fees, per diems, other) for every trip, grouped by customer, truck or route, with cost and revenue per km | 4 automatic checks on every fill; consumption per truck against the expected figure; expenses with a receipt photo and an approval; average price per litre by country | Expiry warnings for registration, insurance, inspection, road tax, cross-border permit, driving licence and medical certificate; a pre-trip inspection that blocks departure on a safety-critical failure; incidents with photos; the audit trail |
| **What to show** (demo scenario) | A completed Beira → Maputo trip: revenue, direct costs, a 39.3% margin. Then *Agrupar por cliente* | Fuel: average consumption and "abastecimentos que merecem verificação". The expense approval queue | Documents filtered to "a caducar"; one driver's incident history; the inspection in the driver video |
| **Pilot metric** | Share of completed trips with a margin (from 0 to ≥ 90%) | Consumption known for every truck; anomalies reviewed within 7 days; expenses decided within 48 h | Truck-days lost to paperwork (down to 0); departures with an inspection |

**The enabler: the driver app.** The driver signs in with a phone number and PIN (no e-mail), uses it in Portuguese, and it works without coverage, sending when there's signal. Drivers use it to record trip steps, fuel and expenses with a receipt photo, proof of delivery with signature and photos, inspections and incidents, and they carry their documents on the phone. What's in it for them: proof of what they spent, quicker approvals, and dispatch one tap away.

## 7. ROI math

This is illustrative. Always redo it with the prospect's own numbers.

Example fleet: 15 trucks · 7,000 km per truck per month · 40 L/100 km · diesel at 116.25 MZN/L (the price set on 7 May 2026; confirm the current one).

| | Per month |
|---|---|
| Diesel used | 15 × 7,000 × 0.40 = **42,000 L** (2,800 L per truck) |
| Diesel spend | **4,882,500 MZN** (~76,000 USD) |
| Extra cost compared with the April 2026 price (79.88) | **+1,527,540 MZN** |
| FleetOps pilot (750 × 15) | **11,250 MZN**: 97 L for the whole fleet, **6.5 L per truck**, 0.23% of the diesel bill |
| Founder price after the pilot (1,000 × 15) | 15,000 MZN: 8.6 L per truck |
| List price (1,500 × 15) | 22,500 MZN: 12.9 L per truck |

If some of the diesel can't be accounted for (ask the owner what they think; never assert it):

| Unaccounted | MZN per month | Multiple of the pilot fee |
|---|---|---|
| 1% | 48,825 | 4× |
| 3% | 146,475 | 13× |
| 5% | 244,125 | 22× |

Three questions that make the ROI the owner's numbers, not ours:

1. "Quanto lhe custa um dia de um camião parado?" (the paperwork risk)
2. "Depois de Maio, conseguiu subir o frete a todos os clientes? Quanto?" (margin by customer)
3. "Quantos dias leva a fechar as contas das viagens do mês?" (time)

## 8. The offer: *Frotas Fundadoras* (5 slots)

Internally this is the copilot program. Externally it is the **Programa Frotas Fundadoras**: *5 transportadoras que constroem o FleetOps connosco.*

### Price

MZN per truck in service per month, before IVA:

| Trucks | Pilot, 90 days (750) | Founder price afterwards, locked for 24 months (1,000) | List (1,500) |
|---|---|---|---|
| 8 (minimum billed) | 6,000 | 8,000 | 12,000 |
| 10 | 7,500 | 10,000 | 15,000 |
| 15 | 11,250 | 15,000 | 22,500 |
| 20 | 15,000 | 20,000 | 30,000 |
| 30 | 22,500 | 30,000 | 45,000 |

Trailers don't count. Paid monthly in advance from go-live, by bank transfer or M-Pesa/e-Mola, against an invoice with NUIT and IVA. Companies that bill in dollars can pay in USD at the rate of the invoice day.

### Easy

- **We do the setup in 7 days.** The client sends photos of the livretes, insurance and licences, the drivers' phone numbers and last month's Excel on WhatsApp, and we type it all in.
- **Nothing to install** on the truck. Drivers use their own Android phones.
- **A 45-minute video call with the client's drivers** (the person in charge holds the phone) to install the app and do the first trip.
- A one-page agreement in Portuguese.

### Low-risk

- **The client pays only at go-live.** The first invoice goes out when their fleet is set up and the first trip is recorded, not when they sign. When you sell remotely to someone who has never met you, this matters.
- **30-day guarantee.** If after the first month the client thinks it isn't worth it, we refund the first month. No small print.
- Monthly, with nothing that ties the client in after the first month.
- **The data stays the client's.** They can export CSV at any time. If they stop paying, their company becomes read-only: nothing is deleted or held hostage.
- Private by design. Each company sees only its own data, which the database enforces. Every person has a role, and every change goes into the audit trail.

### Exclusive

- **5 numbered slots**, because the founder sets up and reviews every fleet personally. When they're gone, cohort 2 pays more.
- **The founder price is locked for 24 months**: 1,000 MZN instead of 1,500.
- **A direct line to the engineer who built it**, with an answer within 2 working hours and fixes in days.
- **First say on the roadmap**: invoicing? GPS-tracker integration? Excel import?
- A *Frota Fundadora n.º X* certificate (a PDF to print for the office wall) and, if they want, their logo on the site.

### What the client gives in return

1. A named person who records trips every day.
2. At least 80% of trips, fills and expenses recorded in FleetOps from week 2.
3. Drivers on the app: at least 3 in week 1, and half the fleet by day 30.
4. 30 minutes every two weeks. The owner joins the monthly margin review.
5. If it works: a testimonial (named, or with anonymised numbers) and 2 introductions to other transporters. Each one that signs earns them a free month.

### The 90 days (counted from go-live)

| Day | What happens |
|---|---|
| Signature | Agreement signed; kickoff call; we send the data checklist |
| Setup, up to 7 days | Setup; Raio-X of last month as the baseline; training by video call |
| 1 (go-live) | First trip recorded; first invoice |
| 14 | Check-in: share of trips recorded, drivers active |
| 30 | Margin review #1; guarantee decision point |
| 60 | Margin review #2, the first full month of data, which gives the case-study numbers |
| 75 | Conversation about the founder price; ask for referrals |
| 90 | The client moves to the founder plan, or the company becomes read-only and keeps its data |

**Success criteria.** Pick 3 at kickoff and write them into the agreement:
- at least 90% of month-2 trips have a margin
- consumption is known for every truck with 2 or more full fills
- anomalies are reviewed within 7 days
- expenses are decided within 48 h, each with a receipt photo
- zero truck-days are lost to paperwork
- the month's trips are closed within 2 days.

### The ladder into the pilot

1. **The 76-second video** on WhatsApp, sent after the owner says yes to a permission message ([03](03_outreach_sequences.md)).
2. **Diagnóstico de 5 perguntas**: a free 15-minute WhatsApp video call ([04](04_discovery_and_closing.md)). What margin did last month's worst truck leave? Did freight rates follow diesel? What is the fleet's L/100 km? What expires in the next 60 days? How many days does it take to close the month? Three «não sei» answers mean the pain is real.
3. **Raio-X da Margem** (free, Tier A only, at most 8). The owner sends last month's figures on WhatsApp, and we show them in FleetOps in a 30-minute video call. Make the proposal in that call.
4. **Piloto Frotas Fundadoras** (paid from go-live), then the **founder plan** (paid, price locked).

## 9. Claims: what to say and what never to say

| Say | Never say | Why |
|---|---|---|
| margem de contribuição; "quanto sobra da viagem" | lucro | The margin leaves out salaries, depreciation and overheads, and the product itself warns about this |
| "aponta abastecimentos que não batem certo" | "apanha quem rouba gasóleo" | The checks flag records; they don't prove misuse. And the drivers are the users |
| "o motorista partilha a localização durante a viagem, se aceitar" | rastreamento or GPS em tempo real | Location is optional, only while the app is open, about every 5 min |
| "regista sem rede e envia quando há sinal" | "o escritório vê tudo ao segundo" | Sync waits for coverage |
| "exporta para Excel para o contabilista" | "integra com Primavera / PHC / SAP" | There are no integrations |
| "regras automáticas" | inteligência artificial | The assistive features are fixed rules and run offline |
| "cópias de segurança diárias" | (say it only after readiness item B1) | The current plan keeps no restorable backups |
| "a facturação está no roadmap" | "emite facturas aos clientes" | There is no invoicing module |

## 10. Their vocabulary

**Use:** camião, cavalo, semi-reboque, cisterna, basculante · viagem, frete, carga de retorno, viagem em vazio · gasóleo, abastecimento, bomba, cartão de combustível · ajudas de custo, adiantamento, portagens, taxas fronteiriças, despachante · guia, prova de entrega · livrete, seguro, inspecção, licença, carta de condução, atestado médico · dono, patrão, sócio-gerente, chefe de operações.

**Avoid:** solução, plataforma, inovador, transformação digital (one-to-one), IA, dashboard (say *painel*), lucro, KPI.

## 11. Assumptions to test in the first 10 conversations

| # | Assumption | Question that tests it | If it's wrong |
|---|---|---|---|
| A1 | After May, freight rates didn't follow diesel for every customer | "Conseguiu subir o frete a todos os clientes?" | Lead with fuel control and paperwork instead |
| A2 | 750 MZN per truck is a non-issue, and 1,500 is acceptable later | The price reaction in the diagnostic | After 3 price objections from qualified owners, test a list price of 1,000 and a pilot price of 500 |
| A3 | Most drivers have Android and WhatsApp | "Quantos motoristas têm smartphone?" | Run an office-only pilot: the office records, and drivers join later |
| A4 | Owners will share a month of data for a Raio-X | Ask for it at the end of the diagnostic | Do the Raio-X on one week, or show the demo scenario only |
| A5 | Many already pay for a GPS tracker | "Que GPS usa? Está satisfeito?" | GPS-tracker integration moves up the roadmap |
| A6 | An external accountant keeps the books | "Quem fecha as contas?" | The accountant channel is weaker; go through the finance clerk |
| A7 | Owners fear other people seeing their data | Watch for it in conversation | Open the low-risk section with privacy |

## 12. Decisions taken on 17 Dec

1. **Field presence: none.** The plan is rebuilt around WhatsApp video demos, phone calls and video calls ([README](README.md), [03](03_outreach_sequences.md), [04](04_discovery_and_closing.md)).
2. **Warm network: none.** The prospect list is mined from public sources ([02](02_prospecting_playbook.md) and `pipeline_tracker.csv`). Connectors are approached cold, with a commission.
3. **Price and invoicing: approved.** 750 MZN per truck per month for the pilot, 1,500 list, 1,000 founder price locked for 24 months. Alvor Software issues Mozambican invoices with NUIT and IVA 16%.

One change I made for remote selling: **the first invoice goes out at go-live, not at signature** (section 8). An owner who has never met you will say yes more easily when they pay after they see their own fleet running. If you'd rather be paid at signature, change section 8, 03 (/preco, /piloto) and 05 (point 4).
