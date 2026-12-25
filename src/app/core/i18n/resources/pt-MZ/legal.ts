// Texto-base das páginas legais. Deve ser revisto por um jurista antes de ser usado com clientes.
export const legal = {
  back: 'Voltar',
  updated: 'Última actualização: {date}',
  links: {
    terms: 'Termos de utilização',
    privacy: 'Política de privacidade',
  },
  accept: {
    prefix: 'Li e aceito os',
    and: 'e a',
    required: 'Para criar a conta é necessário aceitar os termos de utilização e a política de privacidade.',
  },
  terms: {
    title: 'Termos de utilização',
    intro:
      'Estes termos regulam a utilização do FleetOps MZ, uma aplicação de gestão de frotas e operações de transporte disponibilizada por {operator}. Ao criar uma conta ou ao utilizar a aplicação, aceita estes termos.',
    sections: {
      service: {
        title: '1. O serviço',
        body: 'O FleetOps MZ permite registar e acompanhar viaturas, motoristas, semi-reboques, clientes, viagens, combustível, despesas, manutenção e documentos de uma empresa de transporte, e obter indicadores e relatórios a partir desses registos. As posições marcadas no mapa como GPS são partilhadas pelos motoristas a partir do telemóvel, à hora indicada; as restantes são estimadas a partir das viagens e do seu horário. As conversões entre moedas usam as taxas introduzidas pela própria empresa e são indicativas.',
      },
      account: {
        title: '2. Conta e acesso',
        body: 'Cada pessoa utiliza a sua própria conta, com e-mail e palavra-passe. É responsável por manter a palavra-passe em segredo e por tudo o que for feito com a sua conta. O proprietário da empresa decide quem tem acesso e com que perfil, e deve retirar o acesso a quem deixar de precisar dele.',
      },
      customerData: {
        title: '3. Dados da empresa',
        body: 'Os dados que a empresa regista na aplicação pertencem à empresa. {operator} trata esses dados apenas para prestar o serviço, nos termos da política de privacidade. A empresa é responsável pela exactidão do que regista e por ter legitimidade para registar os dados pessoais dos seus motoristas, colaboradores e clientes.',
      },
      subscription: {
        title: '4. Período de teste, planos e pagamento',
        body: 'Cada empresa nova dispõe de um período de teste gratuito. Terminado esse período, a utilização depende de um plano pago, activado depois de confirmado o pagamento. Cada plano tem um limite de viaturas em serviço. Quando o período de teste ou o período pago termina sem renovação, a empresa passa a modo de leitura: continua a consultar e a exportar os seus dados, mas não os pode alterar até renovar. Os planos e preços em vigor são os indicados na aplicação ou comunicados pela nossa equipa.',
      },
      acceptableUse: {
        title: '5. Utilização aceitável',
        body: 'Não é permitido utilizar a aplicação para fins ilícitos, tentar aceder a dados de outras empresas, contornar os limites do plano, perturbar o funcionamento do serviço ou revender o acesso sem autorização escrita.',
      },
      availability: {
        title: '6. Disponibilidade e alterações ao serviço',
        body: 'Procuramos manter a aplicação disponível e segura, mas não garantimos um funcionamento sem interrupções ou sem erros. Podem ocorrer paragens para manutenção. As funcionalidades podem evoluir; alterações que reduzam de forma relevante o serviço contratado são comunicadas com antecedência razoável.',
      },
      liability: {
        title: '7. Responsabilidade',
        body: 'A aplicação é uma ferramenta de apoio à gestão. As decisões operacionais, financeiras e legais continuam a ser da empresa, que deve confirmar os valores e os prazos (por exemplo, validades de documentos e de inspecções) antes de agir com base neles. Na medida permitida pela lei, {operator} não responde por lucros cessantes nem por danos indirectos resultantes da utilização ou da indisponibilidade do serviço.',
      },
      termination: {
        title: '8. Fim da utilização',
        body: 'A empresa pode deixar de utilizar o serviço a qualquer momento e pedir a exportação ou a eliminação dos seus dados. Podemos suspender ou terminar o acesso em caso de violação destes termos ou de falta de pagamento, com aviso prévio sempre que possível.',
      },
      changes: {
        title: '9. Alterações a estes termos',
        body: 'Estes termos podem ser actualizados. A versão em vigor é a publicada nesta página, com a data da última actualização. Alterações relevantes são comunicadas aos proprietários das empresas.',
      },
      law: {
        title: '10. Lei aplicável',
        body: 'Estes termos regem-se pela lei da República de Moçambique. Os litígios que não sejam resolvidos por acordo são submetidos aos tribunais moçambicanos competentes.',
      },
      contact: {
        title: '11. Contacto',
        body: 'Para qualquer questão sobre estes termos, contacte a equipa do FleetOps MZ através dos contactos de apoio que lhe foram indicados.',
      },
    },
  },
  privacy: {
    title: 'Política de privacidade',
    intro: 'Esta política explica que dados pessoais são tratados no FleetOps MZ, para quê e com que garantias. O serviço é disponibilizado por {operator}.',
    sections: {
      roles: {
        title: '1. Quem é responsável pelos dados',
        body: 'A empresa que utiliza a aplicação decide que dados regista sobre os seus motoristas, colaboradores e clientes, e é responsável por esse tratamento. {operator} trata esses dados por conta da empresa, para prestar o serviço. Quanto aos dados da conta de cada utilizador (nome, e-mail), {operator} é responsável pelo tratamento.',
      },
      collected: {
        title: '2. Dados que tratamos',
        body: 'Dados da conta: nome, e-mail e palavra-passe (guardada de forma cifrada, nunca em texto legível). Dados da empresa: identificação e contactos da empresa e dos seus utilizadores e, no registo, a dimensão da frota, as ferramentas que usa, os motivos da mudança e as preferências de plano e de pagamento. Dados operacionais registados pela empresa: motoristas (nome, contactos, carta de condução e respectivas validades), viaturas, clientes, viagens, custos e documentos carregados. Dados registados pelos motoristas na aplicação do motorista: etapas da viagem, despesas e recibos, inspecções, incidentes, fotografias, e o nome e a assinatura de quem recebe uma entrega. Localização: a posição do telemóvel quando o motorista regista uma etapa e o permite e, apenas se o motorista activar a partilha numa viagem, uma posição cerca de cada 5 minutos com a aplicação aberta, entre a partida e a chegada. Se o motorista aceitar notificações, um identificador do telemóvel para as entregar. Registos técnicos: quem alterou cada registo e quando (auditoria) e as falhas ocorridas na aplicação (mensagem do erro, ecrã onde ocorreu, tipo de navegador e utilizador), usadas para corrigir problemas.',
      },
      purposes: {
        title: '3. Para que os usamos',
        body: 'Para autenticar os utilizadores, prestar as funcionalidades da aplicação, gerar notificações e relatórios, manter a segurança e a integridade dos dados, dar apoio e corrigir erros, e gerir a subscrição da empresa. Não vendemos dados pessoais nem os usamos para publicidade.',
      },
      browser: {
        title: '4. Dados guardados no navegador',
        body: 'A aplicação guarda no seu navegador apenas o necessário para funcionar: a sessão iniciada e as suas preferências (língua, tema, moeda de visualização). Não são usados cookies de publicidade nem ferramentas de seguimento de terceiros.',
      },
      processors: {
        title: '5. Quem nos presta serviços',
        body: 'Os dados são alojados em fornecedores de infra-estrutura: Supabase (base de dados, autenticação e ficheiros) e Netlify (alojamento da aplicação). O mapa utiliza imagens do OpenStreetMap, pedidas directamente pelo navegador. As notificações nos telemóveis dos motoristas são entregues pela Google (Firebase Cloud Messaging). Estes fornecedores podem ter servidores fora de Moçambique e estão obrigados a proteger os dados.',
      },
      security: {
        title: '6. Segurança',
        body: 'Cada empresa só acede aos seus próprios dados: a separação é imposta na base de dados e não apenas nos ecrãs. As ligações são cifradas, o acesso depende do perfil de cada utilizador e as alterações ficam registadas. Nenhum sistema é totalmente imune a incidentes; se ocorrer uma violação de dados que afecte a empresa, informamos o seu proprietário sem demora injustificada.',
      },
      retention: {
        title: '7. Durante quanto tempo',
        body: 'Os dados são conservados enquanto a empresa utilizar o serviço. Terminada a utilização, a empresa pode pedir a exportação e a eliminação dos seus dados; cópias de segurança são eliminadas no ciclo normal de rotação. As posições partilhadas são apagadas ao fim de 90 dias. Os registos de erros são eliminados periodicamente. As demonstrações sem registo, com tudo o que nelas for introduzido, são apagadas ao fim de 24 horas.',
      },
      rights: {
        title: '8. Direitos das pessoas',
        body: 'Qualquer pessoa pode pedir para consultar, corrigir ou eliminar os seus dados pessoais. Os motoristas e colaboradores devem dirigir o pedido à empresa onde trabalham, que é quem decide sobre esses dados; ajudamos a empresa a responder. Os utilizadores podem contactar-nos directamente sobre os dados da sua conta.',
      },
      changes: {
        title: '9. Alterações a esta política',
        body: 'Esta política pode ser actualizada. A versão em vigor é a publicada nesta página, com a data da última actualização.',
      },
      contact: {
        title: '10. Contacto',
        body: 'Para questões sobre privacidade ou para exercer os seus direitos, contacte a equipa do FleetOps MZ através dos contactos de apoio que lhe foram indicados.',
      },
    },
  },
};
