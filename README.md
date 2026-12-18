# Fechamento de Vendas

Aplicativo desktop para Windows, 100% offline, para registrar vendas por **fornecedor** e **categoria** e gerar o fechamento diário, mensal ou por período com o **valor a repassar** a cada fornecedor.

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

O instalador também pode ser gerado pelo GitHub Actions: em **Actions › Instalador Windows › Run workflow**, ou ao criar uma tag `v*`. O `.exe` fica nos artefatos da execução.

## Estrutura

```
src/
  shared/     tipos, formatação (dinheiro/datas) e montagem do relatório (texto, CSV, HTML/PDF)
  main/       processo principal do Electron (janela, IPC, diálogos)
    db/       migrations, repositório (consultas e validações) e backup/restauração
  preload/    ponte segura entre interface e processo principal
  renderer/   interface React (páginas em pages/, componentes em components/)
```

## Dados

- Banco SQLite em `%APPDATA%\fechamento-vendas-local\fechamento-vendas.sqlite`.
- Backups em `%APPDATA%\fechamento-vendas-local\backups\`.
- Desinstalar o aplicativo **não** apaga os dados.
- O esquema do banco é versionado (`PRAGMA user_version`). Bancos criados pela versão 1.0.0 são atualizados automaticamente, sem perda de dados.
- Não há servidor nem envio de informações: tudo fica no computador.
