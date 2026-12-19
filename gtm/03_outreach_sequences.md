# 03 · Outreach sequences (Phase 3)

Version 1 · 17 Dec 2026 · remote-first: WhatsApp and phone, with video demos. Prices approved: 750 MZN per truck per month for the pilot, 1,500 list.

**Rules for every message**
- Send the Portuguese. The English is for English-speaking owners and for your reference.
- Every message is under 90 words. Fill in every [bracket], and add one line that is only true for this company (a route, a truck you saw, a post). Never send a template raw.
- Use Sr. or Sra. and the surname when you have it: the scripts write [Sr./Sra.]. They use the masculine forms for you, the sender (o [Seu nome], engenheiro, fundador, obrigado); change them if they don't fit.
- One person at a time: no broadcast lists, no groups. Stop at the first «não».
- First touches go out Tue–Thu, 8:00–11:00. Follow-ups can go any weekday 8:00–17:00 or Saturday morning. Never on Sunday.

## 0. Video assets

The clips are in `gtm/assets/` (git-ignored). All of them are well under WhatsApp's 16 MB limit.

| File | Length | Use |
|---|---|---|
| `01-margem-e-gasoleo-76s.mp4` | 1:16 | **The default first video**: dashboard, then the fuel checks, then a trip's margin |
| `02-demo-completo-2m49.mp4` | 2:49 | When the prospect asks to see more |
| `03-app-motorista-2m59-vertical.mp4` | 2:59 | The "drivers won't use it" objection; send it to the operations person |
| `04-status-margem-33s.mp4` | 0:33 | WhatsApp Status; a follow-up with something new to show |
| `05-status-inspeccao-20s-vertical.mp4` | 0:20 | WhatsApp Status; the safety and compliance angle |

- **Don't send** `tools/demo-video/output/fleetops-mz-mapa-pt.mp4`. Its simulated positions and fast-forward clock look like live tracking, which FleetOps doesn't sell.
- The videos use fictional data. The fuel price in the demo (~89 MT/L) is older than today's 116. If an owner notices, say: "São dados fictícios. Com os seus números, vê o preço que paga de facto."
- The driver video was recorded in the demo build. In the live system, fuel records count as soon as they arrive (the office can correct them), and proof of delivery has no per-line quantities yet for trips created by the office.
- Still to record: the 60-second founder video ([00](00_pilot_readiness.md), item A2).

## 1. The remote funnel

1. **Permission text** (A1). The prospect answers «sim».
2. **The 76-second video plus one question** (A2). They answer.
3. **A 15-minute WhatsApp video call**: the diagnostic ([04](04_discovery_and_closing.md)), sharing your screen from WhatsApp Desktop. They agree to the Raio-X.
4. **The Raio-X.** They send last month's trips, fuel and expenses (Excel or photos) by WhatsApp, and you load them.
5. **A 30-minute call on their own numbers.** The proposal and agreement summary ([05](05_pilot_agreement.md)) go out within the hour.
6. **Go-live within 7 days**, then the first invoice.

## 2. Sequence A · WhatsApp to an owner (the main one)

| Step | When | What |
|---|---|---|
| A1 | Day 0 | Permission opener |
| A2 | When they say yes | The video and one question |
| A3 | After they answer | Book the 15-minute call |
| A4 | Day 3, if A1 got no reply | A second angle: margin per customer |
| A5 | Day 6 | A 30-second voice note, or a call (Sequence B) |
| A6 | Day 10 | Close the loop |

**A1 · Permission opener**

> Bom dia, [Sr./Sra.] [Apelido]. Sou o [Seu nome], engenheiro. Construí o FleetOps para transportadoras como a [Empresa]: mostra quanto sobra de cada viagem depois do gasóleo, das portagens e das ajudas de custo, e aponta os abastecimentos que não batem certo. Com o gasóleo a 116 MT, cada litro conta. [Linha pessoal.] Posso mandar-lhe um vídeo de 1 minuto?

*EN:* Good morning, [Mr/Ms] [Surname]. I'm [Your name], an engineer. I built FleetOps for transport companies like [Company]: it shows what's left from each trip after diesel, tolls and per diems, and flags fuel fills that don't add up. With diesel at 116 MT, every litre counts. [Personal line.] May I send you a 1-minute video?

Personal lines: «Vi no Facebook os camiões da [Empresa] na rota de Harare.» · «Vi que estão a contratar motoristas de pesados.» · «Vi que fazem combustível para o Malawi.»

**A1 variants by trigger.** These replace the sentence that starts «Construí o FleetOps…»; keep the closing question.
- *Growth:* «Vi que a [Empresa] tem camiões novos, parabéns. Depois dos 10 camiões, o WhatsApp e o Excel já não dizem quanto sobra de cada viagem, e o FleetOps diz.»
- *New contract:* «Vi que a [Empresa] começou a trabalhar com a [Cliente]. Clientes assim pedem prova de entrega com fotos, inspecção antes de cada partida e documentos em dia, e o FleetOps junta tudo isso por viagem.»
- *New manager:* «Parabéns pela nova função na [Empresa]. Com o FleetOps, no primeiro mês já vê a margem de cada viagem e o consumo de cada camião.»

**A2 · The video and one question** (send `01-margem-e-gasoleo-76s.mp4` first)

> Aqui está. Em pouco mais de 1 minuto: o painel, a verificação do gasóleo e a margem de uma viagem Beira–Maputo (dados fictícios). Uma pergunta: depois da subida de Maio, conseguiu subir o frete a todos os clientes?

*EN:* Here it is. In just over a minute: the dashboard, the diesel checks and the margin of a Beira–Maputo trip (fictional data). One question: after May's increase, were you able to raise your rates with every customer?

**A3 · Book the call** (after any answer)

> Obrigado, [Sr./Sra.] [Apelido]. É exactamente aí que o FleetOps ajuda: mostra, cliente a cliente, quanto sobra depois do gasóleo. Proponho 15 minutos por videochamada no WhatsApp: faço-lhe 5 perguntas sobre a frota e mostro no ecrã como ficaria a [Empresa]. Pode ser [amanhã às 10h] ou [quinta às 15h]?

*EN:* Thank you, [Mr/Ms] [Surname]. That's exactly where FleetOps helps: it shows, customer by customer, what's left after diesel. How about 15 minutes on a WhatsApp video call? I'll ask 5 questions about your fleet and show you on screen how [Company] would look. Would [tomorrow at 10] or [Thursday at 3 pm] work?

If they answered «sim, subi», open with: «Óptimo. Então a pergunta é se subiu o suficiente em todos, e isso o FleetOps mostra viagem a viagem.»

**A4 · Day 3, no reply: margin per customer**

> [Sr./Sra.] [Apelido], com o gasóleo 45% mais caro desde Maio, há clientes que hoje pagam menos do que a viagem custa, e no Excel não se vê quais. O FleetOps mostra a margem por cliente, viagem a viagem, para renegociar o frete com números e não com palpites. Posso mandar o vídeo de 1 minuto?

*EN:* [Mr/Ms] [Surname], with diesel 45% dearer since May, some customers now pay less than the trip costs, and Excel won't show you which. FleetOps shows the margin per customer, trip by trip, so you can renegotiate rates with numbers instead of guesses. May I send the 1-minute video?

**A5 · Day 6: a voice note of about 30 seconds** (or call: Sequence B)

> Bom dia, [Sr./Sra.] [Apelido], fala o [Seu nome], do FleetOps. Mandei-lhe uma mensagem esta semana e vou ser rápido. Estou a escolher cinco transportadoras para começar connosco: nós configuramos tudo e, durante três meses, pagam metade do preço. Se quiser ver quanto sobra de cada viagem e para onde vai o gasóleo, responda «vídeo» e eu mando um de um minuto. Obrigado e bom trabalho.

*EN:* Good morning, [Mr/Ms] [Surname], this is [Your name] from FleetOps. I messaged you this week, so I'll be quick. I'm choosing five transport companies to start with us: we set everything up and for three months they pay half price. If you want to see what's left from each trip and where the diesel goes, reply "video" and I'll send a one-minute one. Thanks, and have a good day.

**A6 · Day 10: close the loop**

> [Sr./Sra.] [Apelido], não vou insistir mais. Se um dia quiser ver quanto sobra de cada viagem e para onde vai o gasóleo, basta responder «FleetOps» e eu mando-lhe o vídeo. Das 5 vagas do Programa Frotas Fundadoras restam [N]. Bom trabalho e boas viagens.

*EN:* [Mr/Ms] [Surname], I won't keep insisting. If you ever want to see what's left from each trip and where the diesel goes, just reply "FleetOps" and I'll send you the video. Of the 5 places in the Founding Fleets Program, [N] are left. All the best, and safe trips.

### Quick replies (WhatsApp Business shortcuts)

**/preco**
> No Programa Frotas Fundadoras (5 vagas): 750 MT por camião por mês durante 3 meses, mais IVA, no mínimo 8 camiões. Nós fazemos a configuração e só paga quando a frota estiver a funcionar. Se ao fim do primeiro mês achar que não vale, devolvemos o valor. Depois do piloto: 1 000 MT por camião, garantidos durante 24 meses. O preço normal será 1 500.

**/piloto**
> O Programa Frotas Fundadoras é para 5 transportadoras. Em 7 dias configuramos a sua frota (camiões, motoristas, documentos, clientes) e carregamos o seu último mês. Formamos o escritório e os motoristas por videochamada. Durante 90 dias revemos consigo, de 15 em 15 dias, a margem de cada camião e cliente e o gasóleo, e tem linha directa comigo no WhatsApp. Só paga depois do arranque, e o primeiro mês tem garantia.

**/raiox**
> O Raio-X é gratuito. Envie-me as viagens, os abastecimentos e as despesas do último mês, em Excel ou fotografias. Em 3 dias úteis mostro-lhe, numa videochamada de 30 minutos, a margem de cada camião, rota e cliente, e os abastecimentos que não batem certo. Os seus dados ficam connosco e não são partilhados com ninguém.

**/dados**
> Os dados da [Empresa] pertencem à [Empresa]. Só as pessoas que autorizar os podem ver, e cada empresa só vê os seus: isso é garantido na própria base de dados. Não vendemos nem partilhamos dados. Pode exportar tudo para Excel quando quiser e, se deixar de usar o sistema, os dados continuam disponíveis para consulta.

**/pagamento**
> Pagamento por transferência para [banco · titular Alvor Software · NIB] ou M-Pesa/e-Mola [número]. Emitimos factura com NUIT e IVA. A primeira factura só é emitida no dia do arranque.

**/video** sends `01-margem-e-gasoleo-76s.mp4` with the A2 text.

## 3. Sequence B · Phone call (cold)

**The owner answers (about 45 seconds)**

> Bom dia, falo com [o Sr./a Sra.] [Apelido]? … [Sr./Sra.] [Apelido], é o [Seu nome], do FleetOps. Tem 30 segundos? … Obrigado. Construí um sistema para transportadoras que mostra quanto sobra de cada viagem depois do gasóleo e aponta os abastecimentos que não batem certo. Duas perguntas rápidas: quantos camiões tem hoje? E sabe qual foi o camião que deixou menos margem no mês passado? … [ouvir] … Posso mandar-lhe um vídeo de 1 minuto para o WhatsApp deste número?

**Someone else answers**

> Bom dia, é o [Seu nome], do FleetOps. Queria falar com o responsável pela frota, o dono ou o chefe de operações. A que horas o posso apanhar? … Posso deixar-lhe o meu número? É sobre o custo do gasóleo nas viagens.

| They say | You say |
|---|---|
| «Mande por e-mail.» | «Mando já por WhatsApp, que é mais rápido. É este número?» |
| «Não tenho tempo.» | «Por isso é um vídeo de 1 minuto. Mando, e vê quando puder.» |
| «Já tenho GPS.» | «Óptimo, continue com ele. O GPS diz onde está o camião; o FleetOps diz quanto sobrou da viagem.» |
| «Quanto custa?» | «No programa de arranque, 750 meticais por camião por mês, e só paga quando estiver a funcionar. Mando o vídeo para ver se vale a pena?» |

Call Tue–Thu, 9:30–11:30 and 14:30–16:30.

## 4. Sequence C · Connectors

Commission: one month of the client's pilot fee (750 MZN × trucks, e.g. 11,250 MZN for 15 trucks), paid after the client's first payment. Confirm it in writing in one WhatsApp message.

**C1a · Accountant (contabilista)**

> Bom dia, Dr./Dra. [Apelido]. Sou o [Seu nome], engenheiro. Construí o FleetOps, um sistema para transportadoras em que cada despesa e abastecimento chega com foto do recibo e aprovação, e tudo sai para Excel no fim do mês. Se tem clientes transportadores, imagino que o fecho do mês seja trabalhoso. Posso mostrar-lhe em 15 minutos? Por cada cliente seu que entrar no programa, pagamos uma comissão.

*EN:* Good morning, [Surname]. I'm [Your name], an engineer. I built FleetOps, a system for transport companies where every expense and fuel fill arrives with a receipt photo and an approval, and everything exports to Excel at month end. If you have transport clients, I imagine closing their month is hard work. Can I show you in 15 minutes? We pay a commission for each of your clients who joins the program.

**C1b · Despachante or forwarder**

> Bom dia, [Sr./Sra.] [Apelido]. Sou o [Seu nome], do FleetOps, um sistema para transportadoras: margem por viagem, controlo do gasóleo e prova de entrega com fotos e assinatura. Os transportadores com quem trabalha ganham com isto, e recebe as provas de entrega mais depressa. Conhece dois ou três donos de transportadoras, com 10 ou mais camiões, a quem eu possa ligar da sua parte? Pagamos comissão por cada um que entrar.

*EN:* Good morning, [Mr/Ms] [Surname]. I'm [Your name] from FleetOps, a system for transport companies: margin per trip, diesel control, and proof of delivery with photos and signature. The transporters you work with gain from it, and you get proofs of delivery faster. Do you know two or three owners of transport companies with 10+ trucks I could call on your behalf? We pay a commission for each one who joins.

**C1c · Truck dealer, workshop or tyre dealer.** Use C1b, but replace its second sentence with: «Os seus clientes com frotas ganham com isto: sabem quanto custa cada camião por quilómetro, manutenção incluída.»

**C2 · Day 4**

> [Dr./Sr.] [Apelido], só para não se perder: estou a escolher 5 transportadoras para começar nas próximas semanas, e uma apresentação sua vale mais do que dez mensagens minhas. Se preferir, mando-lhe um vídeo de 1 minuto para reencaminhar aos donos que conhece. Pode ser?

*EN:* [Surname], so this doesn't get lost: I'm choosing 5 transport companies to start in the coming weeks, and one introduction from you is worth more than ten messages from me. If you prefer, I'll send you a 1-minute video to forward to the owners you know. Would that work?

## 5. Sequence D · The transporters' association

**D0 · First, an introduction.** ASTROS publishes no website, phone or leaders ([02](02_prospecting_playbook.md) §6). Send this to CTA's transport *pelouro*, to ACB or ACIS, or to an owner after a good diagnostic call.

> Bom dia, [Sr./Sra.] [Apelido]. Sou o [Seu nome], engenheiro e fundador do FleetOps, um sistema de viagens e custos para transportadoras moçambicanas. Preparei uma apresentação de 15 minutos para os associados da ASTROS: «Margem por viagem depois da subida do gasóleo». Não encontro um contacto público da associação. Pode apresentar-me a alguém da direcção, ou dizer-me a quem devo escrever?

*EN:* Good morning, [Mr/Ms] [Surname]. I'm [Your name], engineer and founder of FleetOps, a trips-and-costs system for Mozambican transport companies. I've prepared a 15-minute talk for ASTROS members: "Margin per trip after the diesel increase". I can't find a public contact for the association. Could you introduce me to someone on its board, or tell me who I should write to?

**D1**

> Bom dia, [Sr./Sra.] [Apelido]. Sou o [Seu nome], engenheiro e fundador do FleetOps, um sistema de viagens e custos feito para transportadoras moçambicanas. Depois da subida do gasóleo, preparei uma apresentação curta, «Margem por viagem depois da subida do gasóleo», com contas práticas para os associados. Posso apresentá-la online, em 15 minutos, numa próxima reunião da [Associação]? Ofereço também um Raio-X gratuito a 3 associados.

*EN:* Good morning, [Mr/Ms] [Surname]. I'm [Your name], engineer and founder of FleetOps, a trips-and-costs system built for Mozambican transport companies. After the diesel increase, I prepared a short talk, "Margin per trip after the diesel increase", with practical numbers for members. Could I present it online, in 15 minutes, at an upcoming [Association] meeting? I'll also offer a free Raio-X to 3 members.

**D2 · Day 7**

> [Sr./Sra.] [Apelido], se for mais fácil, mando-lhe um vídeo de 5 minutos com a apresentação, para partilhar no grupo dos associados. Os 3 Raio-X gratuitos mantêm-se. Pode ser?

*EN:* [Mr/Ms] [Surname], if it's easier, I'll send you a 5-minute video of the talk to share in the members' group. The 3 free Raio-X still stand. Would that work?

## 6. Sequence E · Cold e-mail (3 touches)

For companies with a website and a named manager, which is more common in Maputo and among larger fleets. Send from an address on your own domain (00, item A3).

**E1 · Day 0 · Assunto: A margem da [Empresa] depois de Maio**

> [Sr./Sra.] [Apelido],
> Desde Maio o gasóleo custa mais 45%. O frete subiu o mesmo para todos os seus clientes? No Excel é difícil ver quais deixaram de compensar.
> Construí o FleetOps para isso: margem por viagem, camião, cliente e rota, e verificação automática de cada abastecimento. O motorista regista no telemóvel, mesmo sem rede.
> Tem 15 minutos esta semana para ver como ficaria a [Empresa]? Vídeo de 1 minuto: [link].
> [Nome] · FleetOps MZ · [WhatsApp]

*EN · Subject: [Company]'s margin since May.* Diesel is 45% dearer since May. Did your rates rise as much with every customer? In Excel it's hard to see which ones stopped paying off. I built FleetOps for exactly that: margin per trip, truck, customer and route, plus an automatic check on every fuel fill. Drivers record on their phone, even without signal. Do you have 15 minutes this week to see how [Company] would look? 1-minute video: [link].

**E2 · Day 4 · Assunto: 6,5 litros**

> [Sr./Sra.] [Apelido], uma conta rápida. Um camião que faz 7 000 km por mês a 40 l/100 km gasta 2 800 litros de gasóleo. No programa de arranque, o FleetOps custa 750 MT por camião, o equivalente a 6,5 litros. Se encontrar 7 litros mal contados por camião, paga-se.
> Ofereço um Raio-X gratuito do seu último mês: envie as viagens e os abastecimentos e mostro-lhe o resultado em 30 minutos. Quer?
> [Nome]

*EN · Subject: 6.5 litres.* A quick sum: a truck doing 7,000 km a month at 40 L/100 km burns 2,800 litres of diesel. In the launch program, FleetOps costs 750 MT per truck, the equivalent of 6.5 litres. Find 7 badly counted litres per truck and it pays for itself. I'm offering a free Raio-X of your last month: send me the trips and fuel fills and I'll show you the result in 30 minutes. Interested?

**E3 · Day 9 · Assunto: Fecho por aqui?**

> [Sr./Sra.] [Apelido], não quero encher a sua caixa de correio. Se a margem por viagem e o controlo do gasóleo não são prioridade agora, fico por aqui. Se forem, responda «sim» e marco 15 minutos. Das 5 vagas do programa restam [N].
> Obrigado, [Nome]

*EN · Subject: Shall I stop here?* I don't want to fill your inbox. If margin per trip and diesel control aren't a priority right now, I'll stop here. If they are, reply "yes" and I'll book 15 minutes. Of the program's 5 places, [N] are left.

## 7. Sequence F · LinkedIn

**F1 · Connection note** (no pitch)

> [Sr./Sra.] [Apelido], construo software para transportadoras em Moçambique e sigo de perto o sector rodoviário. Gostava de contar consigo na minha rede.

*EN:* [Mr/Ms] [Surname], I build software for transport companies in Mozambique and follow the road freight sector closely. I'd be glad to have you in my network.

**F2 · After they accept** (value first)

> Obrigado por aceitar, [Sr./Sra.] [Apelido]. Partilho uma conta simples: com o gasóleo a 116 MT, um camião que faz 7 000 km por mês gasta cerca de 325 mil MT só em gasóleo. Um cliente com frete antigo pode estar a deixar a viagem sem margem sem ninguém notar. Se quiser, mando-lhe um vídeo de 1 minuto de como o FleetOps mostra isso, viagem a viagem.

*EN:* Thanks for connecting, [Mr/Ms] [Surname]. A simple sum: with diesel at 116 MT, a truck doing 7,000 km a month spends about 325,000 MT on diesel alone. A customer on an old rate can be leaving a trip with no margin without anyone noticing. If you like, I'll send a 1-minute video of how FleetOps shows that, trip by trip.

**F3 · Day 5**

> [Sr./Sra.] [Apelido], se fizer sentido, faço-lhe um Raio-X gratuito do último mês da [Empresa]: margem por camião, rota e cliente, e os abastecimentos que não batem certo. São 30 minutos por videochamada. Prefere esta semana ou a próxima?

*EN:* [Mr/Ms] [Surname], if it's useful, I'll do a free Raio-X of [Company]'s last month: margin per truck, route and customer, and the fuel fills that don't add up. It's 30 minutes on a video call. This week or next?

## 8. Tier 1 only: a 60-second personalised video

For the 20 best accounts, before A1. In FleetOps, create a company named after theirs, using only the company's name and none of its data. Add three sample trucks and its usual route (e.g. Beira–Harare), and record one trip. Then record your screen and voice for 60 seconds (Windows Snipping Tool, Win+Shift+R).

> Bom dia, [Sr./Sra.] [Apelido]. Criei a [Empresa] no FleetOps só para lhe mostrar como ficaria, com 3 camiões de exemplo e a rota Beira–[Destino]. Aqui está uma viagem: a receita, o gasóleo, as portagens, as ajudas de custo, e o que sobra. Aqui, os abastecimentos que não batem certo. Com os seus números reais, vê isto para cada camião e cada cliente. Se quiser, faço o Raio-X do seu último mês. Responda «sim».

Opener to ask permission: «Bom dia, [Sr./Sra.] [Apelido]. Sou o [Seu nome], engenheiro. Gravei-lhe um vídeo de 1 minuto com a [Empresa] dentro do FleetOps. Posso mandar?»

## 9. Asking pilots for referrals (day 30 and day 75)

> [Sr./Sra.] [Apelido], uma pergunta: conhece dois donos de transportadoras que também estejam a sentir o peso do gasóleo? Se me apresentar e algum entrar no programa, o seu próximo mês é por nossa conta.

Text they can forward:

> [Nome], estou a usar o FleetOps para ver a margem de cada viagem e controlar o gasóleo. O [Seu nome] configura tudo. Vale a pena falar com ele: [número].

## 10. WhatsApp Business setup

- **Profile:** name *FleetOps MZ*; category *Software*; description *«Margem por viagem e controlo do gasóleo para transportadoras. Feito para Moçambique.»*; website, e-mail, business hours (Mon–Fri 8:00–17:00, Sat 8:00–12:00).
- **Catalogue:** one item, *Programa Frotas Fundadoras (5 vagas)*, «a partir de 6 000 MT/mês + IVA», with a screenshot of a trip's margin.
- **Quick replies:** /video, /preco, /piloto, /raiox, /dados, /pagamento (section 2).
- **Labels, one per pipeline stage once a chat exists:** Contactado · Conversa · Diagnóstico · Raio-X · Proposta · Assinado · Pago · Perdido. Use «Novo» for people who write first.
- **Greeting message** (for people who write first): «Olá! Obrigado por contactar o FleetOps MZ. Respondo pessoalmente em menos de 2 horas úteis. Se quiser, escreva «vídeo» e mando-lhe 1 minuto do sistema.»
- **Away message:** «Obrigado pela mensagem. Respondo a partir das 8h do próximo dia útil.»

**Keeping the number safe.** WhatsApp restricts numbers that many people block or report. Keep to at most 25 new conversations a day, write one to one with a personal line, ask permission before sending a video, and stop at the first «não».
