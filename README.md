<div align="center">
  <img src="https://raw.githubusercontent.com/Repp35/random-/main/images/Ghost_logo.png" width="160" alt="Ghost Inc.">
  <h1>Exodus Formatter</h1>
  <p>Formatador Lua e Luau · Ghost Inc.</p>
</div>

Formata scripts e módulos no estilo Exodus, com cabeçalho `--!strict`, seções simples e indentação compacta. Agrupa declarações e configurações quando a ordem de avaliação permite.

## Uso

Com Node.js 22 ou superior, na pasta do formatter:

```sh
npm ci --ignore-scripts
node src/cli.js --write caminho/do/projeto
node src/cli.js --check caminho/do/projeto
```

A varredura procura `.lua` e `.luau` por padrão. Arquivos `.txt` e sem extensão também podem ser passados pelo nome. Use `--compile` para validar a saída com `luac` ou `luau-compile`.

## GitHub Actions

Depois do checkout, adicione este passo para conferir a formatação em toda a árvore do repositório:

```yaml
- uses: Repp35/Exodus-formatter@v1.1.0
```

Para formatar e enviar as alterações a cada push na `main`, copie o [workflow de exemplo](examples/format.yml) para `.github/workflows/format.yml`.

[Configuração e opções da Action](docs/configuracao.md) · [Licença MIT](LICENSE)
