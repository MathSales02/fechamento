# Fechamento de Vendas

Aplicativo desktop para Windows, 100% offline, para registrar vendas por **fornecedor** e **categoria** e gerar o fechamento diário, mensal ou por período com o **valor a repassar** a cada fornecedor.

## ⬇️ Download

**[Baixar instalador para Windows (Fechamento-de-Vendas-Setup.exe)](https://github.com/MathSales02/fechamento/releases/latest/download/Fechamento-de-Vendas-Setup.exe)**

Windows 10/11, 64 bits. Versões anteriores ficam na página de [Releases](https://github.com/MathSales02/fechamento/releases).

### Como instalar

1. Baixe o arquivo `Fechamento-de-Vendas-Setup.exe` pelo link acima.
2. Abra o arquivo. Se aparecer o aviso **"O Windows protegeu o computador"**, clique em **Mais informações › Executar assim mesmo**. O aviso aparece porque o instalador não tem assinatura digital paga; o aplicativo é seguro e funciona offline.
3. Escolha a pasta de instalação e conclua. Serão criados atalhos na área de trabalho e no menu Iniciar.

### Atualizações automáticas

A partir da versão 1.2, o aplicativo se atualiza sozinho. Ao abrir, e a cada 4 horas, ele verifica se há versão nova no GitHub e a baixa em segundo plano. Quando terminar, aparece o aviso **"Nova versão disponível"** com o botão **Reiniciar e atualizar**. Se ninguém clicar, a atualização é instalada ao fechar o aplicativo.

- Os dados são preservados, e um backup é feito automaticamente antes de cada atualização.
- Sem internet, o aplicativo funciona normalmente e só deixa de verificar atualizações.
- Também dá para verificar manualmente em **Cadastros e backup › Atualizações**.
- Quem tem a versão 1.1.0 precisa instalar a 1.2 manualmente uma vez, pelo link acima. Depois disso, as atualizações chegam sozinhas.

Desinstalar o aplicativo não apaga os dados.

## Funcionalidades

- **Visão geral:** vendido hoje e no mês, itens no histórico e quanto repassar a cada fornecedor no mês.
- **Nova venda e edição:** data, produto, fornecedor, categoria, quantidade, valor unitário, desconto em R$ e observações. Aceita vírgula ("129,90"). Bruto, desconto e líquido são calculados na hora.
- **Lançamentos:** busca, filtro por fornecedor, categoria e período, totais do filtro, paginação, edição e exclusão.
- **Relatórios:** diário, mensal ou por período, opcionalmente de um único fornecedor:
  - repasses por fornecedor (bruto, descontos, a repassar);
  - totais por categoria e por dia;
  - detalhamento item a item;
  - **copiar para WhatsApp**, **salvar PDF** e **exportar CSV** (abre no Excel em português).
- **Cadastros:** adicionar, renomear e ativar/desativar fornecedores e categorias. Cadastros com lançamentos não podem ser excluídos, só desativados, e o histórico é preservado.
- **Backup e restauração:**
  - backup automático diário (mantém os últimos 30);
  - exportar backup manual;
  - restaurar de arquivo ou da lista de backups. Uma cópia de segurança dos dados atuais é feita antes de qualquer restauração.
- **Aparência** (em *Cadastros e backup*):
  - **Sólido:** fundo grafite, sem transparência (padrão);
  - **Imagem:** uma foto sua (JPG ou PNG) atrás do app, com menu lateral, botões e avisos de vidro, e controle de escurecimento para manter a leitura;
  - **Transparente:** usa o material Acrylic do Windows 11 (22H2 ou mais recente) e mostra a área de trabalho desfocada atrás do app.
  Os painéis com números usam um fosco mais denso e o recibo continua sólido. A preferência fica em `aparencia.json` e a imagem em `tela-de-fundo.jpg`, na pasta de dados, fora dos backups de vendas.

## Gestão de Convênios

Módulo independente para acompanhar os check-ins de TotalPass e Wellhub das unidades, num único computador. Não guarda CPF nem valores em dinheiro, e não mistura nada com o fechamento de vendas.

- **Painel de check-ins:**
  - registro rápido;
  - uma coluna por unidade (Arena Gym, Arena CrossFit e Wellhub), com os check-ins do dia aparecendo à medida que são lançados;
  - totais de hoje e do mês, com TotalPass e Wellhub separados;
  - quadro do mês por dia e unidade.
- **Escolha automática da unidade:** no TotalPass, os dias 1 a 15 vão para a Arena Gym e os dias 16 a 31 para a Arena CrossFit. A faixa de dias é editável em *Unidades*, e a unidade pode ser trocada no lançamento.
- **Check-ins:**
  - consulta por dia, mês ou período, unidade, plataforma, origem e situação;
  - editar, cancelar, reativar e excluir (os cancelados continuam no histórico).
- **Duplicidade:**
  - cada check-in tem um identificador único;
  - o app avisa se o mesmo aluno já tem check-in no mesmo dia e unidade;
  - check-ins vindos de integração nunca entram duas vezes (índice único por plataforma e id externo).
- **Unidades:** cadastrar, editar, ativar/desativar, plataforma, faixa de dias e código da academia na plataforma.
- **Integrações:**
  - situação de cada plataforma, histórico de sincronizações e erros;
  - os provedores `TotalPassProvider` e `WellhubProvider` existem, mas ainda **não fazem chamadas**: só serão implementados a partir da documentação oficial de parceiros e com credenciais emitidas pelas plataformas;
  - enquanto isso, o lançamento manual é o caminho;
  - quando houver credenciais, elas ficarão criptografadas pelo Windows (`safeStorage`) num arquivo separado, fora do banco e dos backups.

## Regras de cálculo

- Todos os valores são gravados em **centavos inteiros**, sem erro de arredondamento.
- `bruto = arredondar(quantidade × valor unitário)`; `líquido = bruto − desconto`.
- O desconto não pode ser negativo nem maior que o bruto. Desconto igual ao bruto é permitido (brinde).
- O líquido de cada fornecedor no período é o **valor a repassar**. A soma dos repasses é igual ao total geral.
- Datas usam o **fuso horário local** do computador.

## Desenvolvimento

Requisitos: Node.js 22 LTS. Para gerar o instalador, o build precisa rodar em Windows 10/11.

```bash
npm install        # também compila o SQLite nativo para o Electron
npm run dev        # app em modo desenvolvimento
npm test           # testes automatizados (rodam dentro do runtime do Electron)
npm run typecheck  # verificação de tipos
npm run build      # typecheck + testes + instalador em release/
```

### Publicar uma nova versão

**Basta fazer push no branch principal.** O workflow `Instalador Windows`:

1. define a versão automaticamente: `MAJOR.MINOR` do `package.json` mais o número da execução (ex.: `1.2.7`);
2. roda typecheck e testes, e compila o instalador no Windows;
3. publica uma Release com o `.exe` e o `latest.yml`, que é o arquivo que os aplicativos instalados consultam para saber se há atualização.

Pushes que alteram apenas arquivos `.md` não geram versão. Para uma mudança grande, aumente `MINOR` ou `MAJOR` no `package.json` (ex.: `1.3.0`). Se um push quebrar os testes, nenhuma versão é publicada.

## Estrutura

```
src/
  shared/     tipos, formatação (dinheiro/datas) e montagem do relatório (texto, CSV, HTML/PDF)
  main/       processo principal do Electron (janela, IPC, diálogos)
    db/       migrations, repositório (consultas e validações) e backup/restauração
    convenios/  módulo Gestão de Convênios: repositório, IPC (cv:*), cofre de credenciais
      providers/  contrato CheckinProvider, TotalPassProvider, WellhubProvider
      sync/       motor de sincronização (normaliza, grava sem duplicar, registra histórico)
  preload/    ponte segura entre interface e processo principal
  renderer/   interface React (páginas em pages/, componentes em components/)
    modules/convenios/  telas do módulo Gestão de Convênios
  shared/convenios/     tipos do módulo e a estrutura única de check-in
```

## Dados

- Banco SQLite em `%APPDATA%\fechamento-vendas-local\fechamento-vendas.sqlite`. Vendas e convênios ficam no mesmo arquivo, em tabelas separadas (as do módulo de convênios começam com `cv_`), e entram juntos no mesmo backup.
- Backups em `%APPDATA%\fechamento-vendas-local\backups\`.
- Desinstalar o aplicativo **não** apaga os dados.
- O esquema do banco é versionado (`PRAGMA user_version`). Bancos criados pela versão 1.0.0 são atualizados automaticamente, sem perda de dados.
- Não há servidor nem envio de informações: tudo fica no computador.
