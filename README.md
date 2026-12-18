# Fechamento de Vendas

Aplicativo desktop local para Windows, com lançamentos por fornecedor e categoria, descontos, histórico e relatório copiável para WhatsApp.

## Requisitos
- Windows 10/11
- Node.js LTS instalado para desenvolvimento/build

## Executar em desenvolvimento
```bash
npm install
npm run dev
```

## Gerar instalador Windows
```bash
npm install
npm run build
```
O instalador será criado na pasta `release/`.

## Dados e privacidade
O banco SQLite é criado automaticamente na pasta de dados do aplicativo do usuário (Electron `app.getPath('userData')`). Não há servidor nem envio automático de informações. Use **Cadastros > Exportar backup SQLite** para salvar uma cópia do banco.

## Observações do MVP
- Fornecedores iniciais: Tchu (Dono), João (Acesso Suplementos), Skull (Skull Suplementos).
- Categorias iniciais editáveis por adição: Proteínas, Creatinas, Pré-treinos, Aminoácidos, Vitaminas e minerais, Termogênicos, Acessórios e Outros.
- Desconto é informado em reais por lançamento; o relatório mostra valor bruto, desconto e valor líquido.
- O relatório é copiado para a área de transferência; o usuário escolhe quando enviar pelo WhatsApp.
