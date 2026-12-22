<!-- LTeX: language=pt-BR -->

# Playwright QA Starter Kit

[![CI](https://github.com/brunoccalmeida/playwright-qa-starter-kit/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/brunoccalmeida/playwright-qa-starter-kit/actions/workflows/ci.yml)
[![Relatório de testes](https://img.shields.io/badge/relat%C3%B3rio%20de%20testes-GitHub%20Pages-blue)](https://brunoccalmeida.github.io/playwright-qa-starter-kit/)
[![Versão do Playwright](https://img.shields.io/github/package-json/dependency-version/brunoccalmeida/playwright-qa-starter-kit/dev/%40playwright%2Ftest)](package.json)
[![Licença: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**[English](README.md)** | **Português (Brasil)**

Kit reaproveitável de Playwright + TypeScript para trabalhos de QA: testes E2E e de API, CI no GitHub Actions e relatório HTML publicado.

O app alvo é o [Restful Booker Platform](https://automationintesting.online), uma demonstração de reservas de hotel feita para testers.

## Visão geral

- **Testes:** 47 de API · 10 E2E, cada E2E no Chromium e no Firefox, contra um ambiente real compartilhado com outros testers
- **Defeitos encontrados e acompanhados:** 11 abertos no app testado, [documentados](docs/KNOWN_ISSUES.md): 10 afirmados por um teste que avisa quando o defeito é corrigido, e 1 condição de corrida entre requisições simultâneas, que um teste só provocaria com carga pesada num ambiente compartilhado, mostrada por uma reprodução controlada e sinalizada no relatório sempre que a suíte a encontra; mais 1 [já corrigido pelo app e detectado pela suíte](docs/KNOWN_ISSUES.md#resolved-issues)
- **Portões de qualidade:** a `main` só aceita pull request que passe em checagem estrita de tipos, lint, testes, auditoria de dependências (OSV-Scanner), varredura de segredos (gitleaks) e auditoria dos workflows (zizmor)
- **Relatório ao vivo:** HTML, republicado a cada merge e toda noite: 📊 **[Ver o relatório de testes mais recente](https://brunoccalmeida.github.io/playwright-qa-starter-kit/)**
- **Reaproveitável:** um [guia passo a passo](docs/ADAPTING.md) (em inglês) leva o kit para o app de um novo cliente
- **Feito com IA, sob os mesmos portões:** construído com um agente de código de IA que não tem atalho para furar o CI, seguindo [regras escritas do projeto](CLAUDE.md): todo teste foi visto falhando antes de valer

## Reaproveite no seu app

O [docs/ADAPTING.md](docs/ADAPTING.md) cobre as decisões a tomar primeiro (repositório privado, ambiente de teste, quem pode ler o relatório), o que substituir e o que continua valendo, as configurações do GitHub que não acompanham o código e como provar que o resultado funciona.

## Desenvolvimento

Requer Node.js (versão em [.node-version](.node-version)).

```sh
npm ci            # instala exatamente as dependências travadas
cp .env.example .env
npm run check     # tipos, lint, formatação e as sentinelas de scripts/
npm run test:api  # testes de API (sem navegador)
npx playwright install chromium firefox
npm run test:e2e  # testes de navegador (Chromium e Firefox)
```

O `npm ci` também instala um hook de pre-commit ([husky](https://typicode.github.io/husky/)) que roda um subconjunto rápido do `npm run check` com o [lint-staged](https://github.com/lint-staged/lint-staged) ([config](lint-staged.config.mjs)): o ESLint e a checagem do Prettier nos arquivos staged, e a checagem de tipos do projeto inteiro (que lê a árvore de trabalho, então um erro de tipo num arquivo fora do stage também barra o commit). Ele só confere, então o commit leva exatamente o que foi staged; corrija com `npm run format` ou à mão e faça o stage de novo. O CI continua rodando o `npm run check` completo, então `git commit --no-verify` pula o hook, mas não o portão.

A configuração vem de variáveis de ambiente ([.env.example](.env.example)), validadas na inicialização por [src/config/env.ts](src/config/env.ts): uma variável ausente ou inválida interrompe a execução com uma mensagem que a nomeia. Variáveis definidas no shell têm precedência sobre o `.env`.

## Testes

| Camada | Onde                     | O que cobre                                                  |
| ------ | ------------------------ | ------------------------------------------------------------ |
| API    | [tests/api/](tests/api/) | Códigos de status, contratos de resposta e regras de negócio |
| E2E    | [tests/e2e/](tests/e2e/) | Jornadas de usuário que precisam de navegador                |

- **Clientes tipados** por recurso ficam em [src/api/](src/api/) e devolvem a resposta crua.
- **`expectJson(response, status, schema)`** afirma o status, o content type JSON e o contrato [zod](https://zod.dev), e devolve o corpo tipado; as falhas mostram a URL e o corpo cru.
- **Fixtures** ([tests/fixtures.ts](tests/fixtures.ts)) dão a cada teste os próprios dados, como um `adminToken` novo e um `room` que ninguém mais reserva. Os quartos são apagados depois do teste: um teste que cria o próprio quarto o registra com `deleteRoomAfterTest(roomName)` antes de criá-lo e chama a função que ela devolve depois que o app confirma o save (um quarto salvo que some num teste que falhou ganha um erro `Environment:` com as causas possíveis), e uma exclusão que falha reprova o teste, salvo quando a causa é o ambiente compartilhado (o quarto já tinha sumido, ou o reset do auth invalidou o token; aí o quarto é apagado com um login novo): isso vira uma anotação `cleanup` no relatório. Reservas e mensagens também são apagadas, achadas de novo pelo nome único do hóspede: o `createBooking` registra a sua reserva, e um teste que reserva ou manda mensagem de outro jeito a registra com `deleteBookingAfterTest(booking)` ou `deleteMessageAfterTest(name)` antes do pedido e chama a função devolvida depois que o app confirma (um item confirmado que não é achado depois do teste ganha uma anotação `cleanup`: um reset o apagou, ou a busca não casa mais com o que o app grava); uma reserva com e-mail e telefone também registra a mensagem que ela cria, que apagar a reserva mantém. Apagar um quarto mantém as reservas dele, por isso cada uma tem o próprio teardown, com login próprio (o reset do auth pode ter invalidado o token do teste). Uma exclusão que falha reprova o teste, salvo se o item já tinha sumido (uma anotação `cleanup`); uma chamada que o reset do auth derruba durante o teardown é refeita com um login novo (também uma anotação `cleanup`). Um teste que falhou e cujo `adminToken` o reset invalidou, sem que o teste tenha feito logout, ganha um erro `Environment:`: a UI API responde a esse token com um `403` ou `500` cru, que não diz isso.
- **Fábricas de dados** ([src/data/factories.ts](src/data/factories.ts)) montam payloads únicos (nomes com sufixo, datas aleatórias no futuro): o app alvo é um ambiente compartilhado, então os testes nunca dependem de dados existentes nem uns dos outros. Nunca afirme que um recurso novo está vazio: o ambiente apaga dados de tempos em tempos e pode entregar a um quarto novo as reservas de um antigo.
- **Page Objects** ([src/pages/](src/pages/)) expõem localizadores voltados ao usuário e ações; quem afirma são os testes. O `goto()` de uma página só retorna quando ela está pronta para uso, não num estado intermediário: uma URL que muda antes de o conteúdo renderizar, ou um formulário que a lista de quartos (carregando acima dele) está prestes a empurrar para baixo. `expectLoaded()` prova a sessão depois de um login pela UI.
- **Sessão de admin:** os testes E2E rodam como convidado; um spec de admin importa `adminTest` ([tests/e2e/fixtures.ts](tests/e2e/fixtures.ts)), e cada teste dele faz login pela API e abre o navegador com o cookie dessa sessão. Não uma sessão salva por execução: o reset do auth no ambiente compartilhado apaga todos os tokens, e uma sessão salva mandaria todo teste de admin seguinte para a tela de login ([#70](https://github.com/brunoccalmeida/playwright-qa-starter-kit/issues/70)).
- **Navegadores:** cada jornada roda no Chromium e no Firefox (projetos `chromium` e `firefox`); cada teste de admin faz o próprio login, em qualquer navegador.
- **Segredos fora do relatório:** o Playwright intitula os passos de digitação com o valor (`Fill "<valor>"`), então senhas são digitadas com `fillSecret` ([src/pages/fill-secret.ts](src/pages/fill-secret.ts)), e o ESLint rejeita passar senha, segredo ou token para `fill` e para os métodos de teclado (em um localizador ou em `page`). A mensagem de um `expect` é o título do passo mesmo quando a asserção passa, então o ESLint também rejeita mensagens montadas a partir de dados; `expectJson` e `expectStatus` só põem o corpo da resposta no erro quando há falha. O call log de uma requisição falha lista todos os headers de requisição e de resposta, então um [reporter de redação](src/reporting/redacting-reporter.ts) mascara todos, exceto uma lista curta de inofensivos, antes de qualquer gravação, e [uma sentinela](scripts/check-report-redaction.ts) reprova o `npm run check` se isso deixar de funcionar. Um teste que falha no meio do login ainda pode imprimir a senha nos detalhes do erro: trate como sensível o relatório de um cliente com credenciais reais.
- **Bugs conhecidos do app** são testes declarados com `test(title, knownIssue('KI-n'), body)` que apontam para [docs/KNOWN_ISSUES.md](docs/KNOWN_ISSUES.md): afirmam o comportamento correto e passam a "falhar" quando o bug é corrigido. O corpo chama `test.fail()` logo antes das asserções que provam o bug, para que uma falha ao preparar o teste (sessão ou quarto apagados pelo ambiente compartilhado) reprove a execução em vez de passar como o bug. Cada um nomeia o erro que é a evidência do bug (`knownIssue('KI-7', /received 500/)`), e uma falha com qualquer outro erro, como um engano no teste ou uma mudança no app, também reprova a execução. No relatório, levam a tag `@known-issue` e uma frase explicando a falha esperada ([tests/known-issues.ts](tests/known-issues.ts)).
- **Contorno de bugs bloqueantes:** quando um bug do app bloqueia uma jornada inteira, o teste de navegador substitui só a chamada quebrada com `page.route` e mantém o resto real; o bug continua acompanhado pelo seu teste `test.fail()`. Exemplo: enquanto `GET /api/room/{id}` devolvia 500 (KI-1), a página de reserva ficava em branco e a jornada de reserva servia esse quarto a partir da lista de quartos. Quando o app corrigiu, os testes `test.fail()` acusaram a correção e o contorno foi removido ([problemas resolvidos](docs/KNOWN_ISSUES.md#resolved-issues)).

## Integração contínua

Todo pull request roda o [workflow de CI](.github/workflows/ci.yml). A `main` é protegida por um ruleset: mudanças só entram por pull request com squash cujo check `ci-passed` esteja verde numa branch atualizada. `ci-passed` é o único check obrigatório; só passa quando todos os outros jobs do workflow passam, então jobs novos entram nos `needs` dele, nunca no ruleset.

**Relatório de testes:** os jobs `api` e `e2e` gravam cada um um blob report, e o job `report` os mescla num único relatório HTML (também em pull requests, como o artefato `github-pages`). O job `deploy` publica o relatório da `main` no [GitHub Pages](https://brunoccalmeida.github.io/playwright-qa-starter-kit/): depois de cada merge e da execução noturna contra o app real (06:23 UTC). Execuções com falha também são publicadas: são o relatório que mais vale ler. Os traces ficam desligados no CI porque guardariam as credenciais; um teste que falha mantém um screenshot.

**Testes flaky:** o CI repete duas vezes um teste que falhou, só para provar no mesmo commit que ele é flaky: um teste que só passa numa repetição ainda reprova a execução (`failOnFlakyTests`, garantido por [uma sentinela](scripts/check-flaky-policy.ts) no `npm run check`). Cada flaky ganha uma issue e a própria correção; a política, do registro à quarentena, está em [docs/FLAKY_TESTS.md](docs/FLAKY_TESTS.md), e como este kit a aplica, em [docs/FLAKY_TESTS_PLAYWRIGHT.md](docs/FLAKY_TESTS_PLAYWRIGHT.md) (ambos em inglês).

Os jobs `api` e `e2e` leem as credenciais de admin dos secrets `ADMIN_USERNAME` e `ADMIN_PASSWORD` do repositório. Defina os dois como secrets de **Actions** e de **Dependabot**: workflows disparados pelo Dependabot só leem secrets do Dependabot.

O Dependabot abre atualizações semanais agrupadas de npm e GitHub Actions ([configuração](.github/dependabot.yml)). Majors do TypeScript ficam ignoradas enquanto o `typescript-eslint` as rejeita como peer dependency; [uma sentinela](scripts/check-dependency-ignores.ts) no `npm run check` reprova assim que isso deixa de ser verdade, para a regra de ignore não sobreviver ao seu motivo.

O job `e2e` roda na imagem oficial de container do Playwright, que traz os navegadores e as bibliotecas do sistema, então nenhuma execução depende de um espelho `apt`. A tag da imagem precisa acompanhar o `@playwright/test`, e o Dependabot não a atualiza: [outra sentinela](scripts/check-playwright-image.ts) reprova o `npm run check` no pull request do Dependabot que sobe o Playwright, até a tag e o digest do workflow serem atualizados nesse mesmo pull request (o comentário do job `e2e` mostra como obter o digest).

O job `audit` roda o [OSV-Scanner](https://google.github.io/osv-scanner/) no `package-lock.json` e reprova qualquer vulnerabilidade conhecida, então um pull request não consegue adicionar nem manter uma. A base OSV inclui os advisories dos alertas do Dependabot, que vigiam a `main` entre os pull requests. Corrija uma dependência transitiva vulnerável com `npm update <pacote>` quando a versão corrigida estiver dentro da faixa que o pacote pai declara. Só quando essa faixa excluir a correção, fixe a versão corrigida em `overrides` no `package.json` e remova a fixação quando a faixa do pai passar a incluí-la: o npm aplica o override à árvore inteira, então uma fixação esquecida mantém o pacote numa versão que depois se torna vulnerável. Só quando não houver correção publicada e o código não for explorável aqui, acrescente uma exceção com prazo ao [`osv-scanner.toml`](osv-scanner.toml) (motivo, no máximo 30 dias, issue de acompanhamento); quando ela expira, o job volta a reprovar.

O job `core-checks` protege o próprio repositório. Ele chama o [`core-checks.yml`](.github/workflows/core-checks.yml), um workflow reutilizável que vem do [automation-template](https://github.com/brunoccalmeida/automation-template) (o `.copier-answers.yml` registra a versão) e é atualizado com `copier update`, não editado aqui:

- `text-encoding` reprova qualquer arquivo de texto versionado que não seja UTF-8, como um arquivo UTF-16 gravado pelo Windows PowerShell 5.1, que o Git guarda como binário e a ferramenta que o lê ignora em silêncio.
- `docs` reprova quando um link relativo num arquivo Markdown versionado não leva a lugar nenhum, ou quando um arquivo de regras que o agente de IA sempre carrega (como o [CLAUDE.md](CLAUDE.md)) chega a 200 linhas. Rode localmente com `sh .github/scripts/check-docs.sh`.
- `secret-scan` roda o [gitleaks](https://github.com/gitleaks/gitleaks) em todo o histórico do commit testado (num pull request, o que a `main` passaria a conter), então um segredo commitado e apagado depois no mesmo pull request ainda reprova. As demais branches ficam com o secret scanning do GitHub, que vigia toda branch atrás de tokens de provedores conhecidos; ative-o (com push protection) numa cópia do kit. Os logs saem mascarados. Um segredo real é primeiro revogado e depois removido; um falso positivo é liberado com um comentário `gitleaks:allow` na linha (a impressão digital no `.gitleaksignore` embute o SHA do commit, então use-a só para um commit que já está na `main`).
- `workflow-audit` roda o [zizmor](https://docs.zizmor.sh) nos workflows e reprova qualquer achado: injeção de template, permissões excessivas, credenciais persistidas e qualquer action não fixada por SHA completo de commit. Um achado só é ignorado em linha, com motivo (`# zizmor: ignore[rule]`).

As duas ferramentas estão fixadas em versões exatas, que o Dependabot não atualiza: o template as sobe.

**Travas do agente de IA:** as regras para o agente de código de IA (Claude Code) ficam em [CLAUDE.md](CLAUDE.md), sobre as [regras do core](.claude/rules/core.md) do template. O [.claude/settings.json](.claude/settings.json), vindo do template, nega ao agente merge com `--admin`, force push e leitura do `.env` (um deny de `Read` também barra a edição), lista as issues e os pull requests abertos e os alertas do Dependabot que nenhuma issue cita no início de cada sessão, e ativa o [plugin `mission`](https://github.com/brunoccalmeida/automation-template/blob/main/plugins/mission/README.md), que fecha cada missão com uma Definition of Done, um revisor independente e auto-merge nativo. Uma execução de testes iniciada pelo agente imprime um caractere por teste e só as falhas por inteiro (o reporter `dot`, garantido por [uma sentinela](scripts/check-agent-output.ts)), porque o agente paga por cada linha que lê; os demais continuam com uma linha por teste. Essas regras casam o texto do comando, então são uma rede de proteção e não uma fronteira de segurança: a fronteira é o ruleset da `main`, que não tem bypass e vale para todos.

As mesmas configurações ligam o plugin `typescript-lsp`, que dá ao Claude Code os erros de tipo de cada arquivo que ele edita, mas não o instalam. Para usá-lo, rode antes o `npm ci` no clone, porque o servidor de linguagem usa o TypeScript do projeto e não inicia sem ele. Depois instale o servidor uma vez por máquina e o plugin uma vez por clone, e rode `/reload-plugins` numa sessão aberta:

```sh
npm install -g typescript-language-server
claude plugin install typescript-lsp@claude-plugins-official --scope project
```

Sem eles, o `/plugin` lista o plugin em Errors e as edições não trazem erros de tipo; o `npm run check` continua pegando esses erros.

## Licença

MIT, veja [LICENSE](LICENSE).
