# 02 · Prospecting playbook (Phase 2)

Version 1 · 17 Dec 2026 · remote-first.

**The goal is 200 accounts with a verified number: about 160 trucking-company owners and 40 connectors.** `pipeline_tracker.csv` was seeded on 17 Dec from public sources (section 6). This file covers how to grow it to 200, check each account before the first touch, and keep the list clean.

## 1. Sources, ranked by yield

| # | Source | What it gives you | Notes |
|---|---|---|---|
| 1 | WFP Logistics Cluster, *Mozambique Transporter Contact List* | Named transporters, often with a contact person, phone and e-mail | Built for humanitarian logistics, so it leans towards bigger companies. The Center Corridor list was last updated in Sep 2021; parts of the national list date from 2013 |
| 2 | Google Maps | Yards and offices with a phone number, and photos of the trucks | Count the trucks in the photos to estimate the fleet and see what it carries |
| 3 | Facebook pages | Mobile and WhatsApp numbers, truck photos, posts about routes, hiring and new trucks | Most owner-run fleets have a Facebook page before they have a website |
| 4 | Freight groups on Facebook and WhatsApp | Owners posting available trucks or loads | Read the group rules. Message people directly; never post ads |
| 5 | Directories: Cybo, Afrikta, Infobel, Páginas Amarelas, D&B | Names, landlines, addresses | Often out of date, so verify |
| 6 | LinkedIn | Managers' names and roles at larger and Maputo-based fleets | Sales Navigator filters in section 2 |
| 7 | Job ads for heavy-truck drivers | Companies that are growing (trigger 1) | Facebook, job boards |
| 8 | Tenders and news | Contract wins (trigger 2) | *Notícias*, *Diário de Moçambique*, Club of Mozambique |
| 9 | A paid scout in Beira for one day | Names and numbers painted on truck doors at public truck stops | Section 7 |

## 2. Search strings

**Google, then the same words in Google Maps**
- `"transportes" "Lda" Beira camiões`
- `"transporte de carga" Beira OR Dondo OR Chimoio`
- `transportadora Beira "Zimbabwe" OR "Malawi" OR "Zâmbia"`
- `"transporte de combustível" Beira cisternas`
- `"transportes" Tete OR Moatize carga`
- `"transporte de carga" Matola OR Machava camiões`
- `transportadora Nacala OR Nampula carga`
- `site:facebook.com transportes Beira camiões`
- `site:linkedin.com/company transport Beira Mozambique`
- `"motoristas de pesados" Beira OR Chimoio OR Matola` (job ads, trigger 1)

In Google Maps, search «transportes», «transportadora», «trucking» and «logistics» in Beira, Dondo, Chimoio, Tete, Matola, Machava, Nacala and Nampula. Zoom into the industrial areas (Munhava in Beira, Machava in Matola) and open every listing for its number, photos and reviews.

**Facebook.** Search pages for «transportes Beira», «transportadora Chimoio», «camiões Beira», «transportes Matola» and «transportes Nacala», and look for freight groups (section 6 says how to get in). Look for truck photos with the company name, and for posts like «camiões disponíveis», «precisa-se motoristas» and «mais um camião».

**LinkedIn Sales Navigator**
- Geography: Mozambique, then Sofala, Manica, Tete, Maputo, Nampula.
- Industry: Truck Transportation; Transportation, Logistics, Supply Chain and Storage.
- Company headcount: 11–50 and 51–200.
- Seniority: Owner/Partner, CXO, Director.
- Titles: Sócio-Gerente, Director Geral, Director de Operações, Gestor de Frota, Fleet Manager, Operations Manager, Chefe de Operações, Director Financeiro.
- Spotlight: "Changed jobs in the past 90 days" (trigger 3).

**Tenders:** `"concurso" "transporte de carga" Sofala OR Manica OR Tete`, and `"adjudicação" transporte`.

## 3. Reading a Mozambican number

- **Mobile** (WhatsApp works): +258 82/83 (Tmcel), 84/85 (Vodacom), 86/87 (Movitel), followed by 7 digits.
- **Landline** (call, don't WhatsApp): +258 2x. For example 21 is Maputo, 23 is Beira, 25x is Manica and Tete, 26 is Nampula and Nacala.

## 4. The 10-minute account check (before the first touch)

1. **Is it a haulier with its own trucks?** Look for photos of trucks in its colours on Facebook, Maps or its website.
2. **How big?** Count the distinct trucks in the photos, look for «frota de X», and note how many driver ads it posts.
3. **What does it carry, and where?** Tankers, containers or tippers; posts about Harare, Lusaka, Blantyre or Joanesburgo.
4. **Who is the owner?** The website's «Sobre nós», Facebook posts, LinkedIn («Sócio-Gerente», «Director Geral»).
5. **Which number?** Prefer a mobile number shown as WhatsApp (the Facebook WhatsApp button, the Maps listing). Check it in WhatsApp: does the profile show the company's name or logo?
6. **Any trigger?** New trucks, hiring drivers, a new customer or route, a new manager ([01](01_icp_and_messaging.md) §4).
7. **Score it** (section 5), write the personal line, choose the first channel, and set the stage to `verified`.

## 5. Scoring: Tier 1 and Tier 2

| Criterion | Points |
|---|---|
| Fleet of 10–30 trucks | 3 |
| Fleet of 8–9 or 31–40 trucks | 2 |
| Fleet of 41–60 trucks, or unknown | 1 |
| Fewer than 8 trucks, or more than 60 | 0 |
| Hauls with its own trucks | 2 |
| Hauls, but also forwards or brokers | 1 |
| Based in Beira, Dondo or Chimoio | 2 |
| Based in Tete, Nacala, Nampula, Maputo or Matola | 1 |
| Long-haul or cross-border work (heavy on diesel) | 1 |
| A mobile or WhatsApp number found | 2 |
| Only a landline or an e-mail found | 1 |
| A trigger seen | 2 |

The maximum is 12 points.
- **Tier 1 (8 or more):** the personalised video ([03](03_outreach_sequences.md) §8), then A1.
- **Tier 2 (5–7):** A1 with a personal line.
- **Tier 3 (under 5):** contact only after Tiers 1 and 2 have been worked, or move to nurture.

Large groups (multinationals, or more than 60 trucks) are Tier 3 whatever their score, because their sales cycles are long. Forwarders, despachantes, accountants and dealers are **connectors** (tier C in the tracker) and get Sequence C.

The tracker's scores were computed automatically from what the sources showed. Re-score each account during the 10-minute check: a fleet size or a trigger you find can move it up a tier.

## 6. The seeded list (17 Dec)

`pipeline_tracker.csv` holds **143 accounts: 92 trucking companies and 51 connectors**. They come from four research passes over public sources on 17 Dec, and every row has a `source_url`. Rows found in more than one source were merged by name and phone number (191 rows became 143).

| | Accounts | With a mobile | What to do |
|---|---|---|---|
| **Tier 1** | 21: Beira corridor 16 (Beira, Dondo, Chimoio), Tete 4, Maputo 1 | 20 | Verify (§4), then the personalised video ([03](03_outreach_sequences.md) §8) and A1, in id order |
| **Tier 2** | 48: Maputo 19, Cabo Delgado 9, Beira 6, Tete 6, Nacala and Nampula 5, Quelimane 3 | 42 | A1 with a personal line, after Tier 1 |
| **Tier 3** | 23: 16 large groups or fleets over 60 (Lalgy, Grupo Mesquita, J&J, Whelson, Polar, Servir and others), 4 old listings that may be bus companies, and 3 with too little information to score | 14 | Don't pitch. The big groups subcontract, so a few are worth a connector conversation later |
| **Connectors (C)** | 51: 13 forwarders, 10 dealers, 9 accountants, 9 associations, 7 despachantes, 2 terminal and logistics groups, 1 workshop | 31 | Sequence C; associations get Sequence D |

In all, 107 rows have at least one mobile number, 19 only a landline, 2 only an e-mail, and 15 nothing yet (research those first). Numbers are written as `+258 8X XXX XXXX` (mobile) or `+258 23 XXX XXX` (landline), mobiles first.

**Read this before the first touch**

1. **The data is old.** 34 fleet sizes come from the Logistics Cluster's Center Corridor list, last updated in **September 2021**, and 5 from a list dated 2013 (marked «2013-era» in `fleet_est`). Expect changed numbers, sold trucks and a few closed companies. The 10-minute check (§4) isn't optional.
2. **No number is confirmed as WhatsApp.** No source said so, except one company that publishes its WhatsApp numbers. Check each mobile in WhatsApp before A1 (does the profile show the company?) and copy the ones that work into `whatsapp`.
3. **E-mail is a weak channel.** About half of the owners' addresses are Gmail, Yahoo or Hotmail, published as the company contact. That's normal for owner-run firms here. Nine use old provider domains (tdm.co.mz, teledata.mz, tmcel.co.mz) that will probably bounce.
4. **Directory listings go stale.** Páginas Amarelas marks many listings «não verificado» and shows no dates. Their landlines are often dead.
5. **The scores are a first pass.** A script applied §5 to what the sources showed. Only triggers from 2025 or later scored; older ones stay in `signals` for context. An unknown fleet scores 1, so Tier 2 contains companies that will turn out to be Tier 1 once you check them.
6. **Linked companies: contact each once.** The `notes` column flags these:
   - Grupo LTS took over the old Transportes Godiba entry (same landline, same director).
   - TCM and SERMOZ are both Grupo Mesquita (same address).
   - Halwick uses GDC Whelson's e-mail domain.
   - Mozaza Logistics shares a number with IBLTS (the J&J group).
   - TRANSPEFIL's director uses an MPDA address, and MPDA is a Beira forwarder.
7. **Cabo Delgado comes last.** Its 10 rows come from a 2024 directory of small firms with mixed services, so first confirm that they run trucks at all. A Lusa report from August 2025 quoted the province's hauliers as saying about 75% of their vehicles were idle after attacks on the N380.

**Where the next accounts come from.** The goal at the top of this file is 160 owners. That means about 70 more; the connector target is already met.

1. **The Logistics Cluster tables, opened in a normal browser.** The research was often refused (HTTP 403 and 429), so some rows came from search extracts. Open the [Center Corridor list](https://lca.logcluster.org/mozambique-482-mozambique-transporter-contact-list-center-corridor) and the [national list](https://lca.logcluster.org/mozambique-48-mozambique-transporter-contact-list), and add anyone missing. The North Corridor list is mostly forwarders, and the South Corridor has no published list.
2. **Páginas Amarelas by category and city**, for example `paginasamarelas.co.mz/business-category/transportes-de-carga/beira`. The category has about 300 entries (Beira 49, Matola 24, Nampula 15, Tete 10, Chimoio 10, Nacala 9), but many are parts shops or car hire. For connectors, use the `transitarios`, `despachantes-aduaneiros` and `contabilidade-escritorios-e-servicos` categories.
3. **Google Maps and Facebook (§2), not mined yet.** Facebook needs a login, which the research couldn't use. This is where the owner-run fleets of 8–20 trucks and their WhatsApp numbers are. Spend 30 minutes a day on it.
4. **Directories that blocked automated access**: Cybo, Kompass and D&B. Open them in a browser.
5. **Job ads** for «motorista de pesados» on job.co.mz, LinkedIn and Facebook (trigger 1).
6. **Leads seen but not yet checked:** the firms on the Beira forwarders' association board in 2020 (RBG Africa Logistics, LMN Serviços, Datamar); a Shacman dealer and an Auto Sueco (Volvo) branch in Beira, both opened in 2019; and Transcom Sharaf, based in Beira.
7. **The paid scout** (§7).

**Associations, events and freight groups**

- **ASTROS** (Sofala road hauliers, a CTA member) publishes no website, phone or leaders. Ask for an introduction through CTA's transport section (*pelouro*), ACB or ACIS, or through any Tier 1 owner who is a member.
- **FEMATRO**, the national federation of road transporters, has a new president. CTA received the new leadership on [27 Oct 2026](https://cta.org.mz/2026/10/27/cta-recebe-nova-lideranca-da-fematro-e-alinham-prioridades-do-sector-de-transportes/), and the priorities they agreed include fuel costs and fleet financing. It publishes no contact, so go through CTA's transport *pelouro* (it has a row in the tracker).
- **ACIS** (Beira) lists Transportes Carlos Mesquita, Motorcare and Elinka among its members. **ACB** (Beira) is led by the founder of TML, a Beira forwarder that is also in the tracker: one conversation opens two doors.
- **Events, January–April 2027:** none found in Mozambique. Watch the Sofala Investment Conference 2027: CTA and the provincial government [started preparing it on 14 Dec 2026](https://cta.org.mz/2026/12/14/cta-recebe-governador-de-sofala-e-iniciam-preparativos-para-realizacao-da-conferencia-de-investimentos-de-sofala-2027/), with no date yet. Later in the year: [FENA](https://cta.org.mz/2026/12/01/lancada-em-maputo-a-8-a-edicao-da-feira-economica-de-nampula-fena-2027/) in Nampula (18–27 Jun) and [Trans-Log Moz](https://www.translog-moz.com) in Maputo (17–18 Nov).
- **Freight groups:** none could be verified. Search engines don't index Facebook groups, and a SADC load-board blog says Mozambican WhatsApp load groups exist without naming any. Ask the first owners you talk to: «Em que grupos de cargas está?» Join through the group's admin, read the rules, and message people directly. Never post ads.

## 7. Option: a paid scout in Beira for one day

- **Who:** someone you trust in Beira, such as a student or a friend of a friend. Agree a day rate in advance.
- **Where:** public roads and truck stops only: the EN6 from Beira to Dondo, the Inchope junction, the truck parking around Munhava and Manga. **Never** inside the port, at border posts, or in any restricted area.
- **What:** one photo per company of the name and phone number painted on the truck door, and a count of how many of its trucks they see. No faces; number plates aren't needed.
- **Output:** the photos, plus a WhatsApp list in the form «Empresa — telefone — camiões vistos — local».
- **Why:** 30–60 hauliers with mobile numbers in a day, mostly owner-run firms that aren't on any public list.

## 8. Keeping the list clean

- One row per company. Put the decision-maker in `contact_name` and `contact_role`, and keep everyone else in `notes`.
- Never delete `source_url`. It's how you answer «onde arranjou o meu número?» honestly: «Na lista pública de transportadores do Logistics Cluster» or «Na sua página do Facebook».
- Stages: `listed → verified → contacted → conversation → diagnostic → raio_x → proposal → signed → paid`, or `lost` / `nurture`.
- A dead number goes to `lost` with lost_reason «número inválido». A «não» goes to `lost` with the prospect's reason, in their own words.
- Don't buy lists, don't collect people's personal profiles, and never add anyone to a WhatsApp group.
- The CSV is git-ignored, so keep a backup copy somewhere private (a private Google Sheet works).
