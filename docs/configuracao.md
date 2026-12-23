# Configuração

O formatter lê `.exodus.json` no diretório de trabalho. Use `--config caminho.json` para escolher outro arquivo. Estas são as opções padrão.

```json
{
  "dialect": "auto",
  "extensions": ["lua", "luau"],
  "columnWidth": 160,
  "indentWidth": 2,
  "indent": "spaces",
  "quotes": "double",
  "collapse": true,
  "comments": "strip",
  "sections": "auto",
  "mergeLocals": true,
  "organizeConfig": true,
  "configNames": [],
  "native": "auto",
  "nativeMinOps": 200000
}
```

- `dialect` aceita `auto`, `luau`, `lua`, `lua51`, `lua52`, `lua53`, `lua54` e `luajit`. Em `auto`, arquivos `.luau` usam Luau. Nos demais, o formatter tenta Lua 5.4, seguido de Luau.
- `extensions` controla a varredura de pastas. Use `""` para nomes sem extensão ou `"*"` para procurar Lua e Luau em qualquer arquivo. As pastas `.git` e `node_modules` ficam fora da busca.
- `indent` aceita `spaces` e `tabs`. `quotes` aceita `double`, `single` e `auto`. `collapse` controla a compactação de funções simples e guardas curtas.
- `comments: "keep"` conserva explicações no formato `-- [ texto ]`. `sections: "keep"` conserva as seções existentes. Para indicar uma seção com várias palavras, escreva `-- seção: limites da rede`.
- `configNames` acrescenta nomes de tabelas de configuração reconhecidas. Use `mergeLocals: false` para manter declarações separadas e `organizeConfig: false` para desativar a reorganização das configs.
- `native` aceita `auto`, `keep`, `never` e `always`. Em `auto`, o formatter estima o trabalho aritmético de loops numéricos com limites literais e pelo menos 10 mil iterações. `nativeMinOps` ajusta o limiar. O ganho real depende do runtime e da frequência da execução.

## Compilação

`compile` valida os arquivos originais. `--compile` valida a saída formatada. Ambos compilam sem executar o código.

| Dialeto | Executável | Seleção |
| --- | --- | --- |
| Luau | [luau-compile](https://github.com/luau-lang/luau/releases) | `--compiler` ou `LUAU_COMPILE` |
| Lua | luac | `--lua-compiler` ou `LUAC` |
| LuaJIT | luajit | `--lua-compiler` ou `LUAJIT` |

Use o `luac` da versão do projeto. A cobertura de sintaxe do formatter segue o StyLua, que ainda não aceita as classes experimentais de Luau.

## GitHub Action

| Entrada | Padrão | Uso |
| --- | --- | --- |
| `mode` | `check` | Use `write` para gravar os arquivos no checkout. |
| `working-directory` | `.` | Pasta do projeto a partir da raiz do checkout. |
| `config` | `.exodus.json` | Caminho relativo à pasta do projeto. |

A Action procura arquivos nas subpastas, usa as extensões da configuração e termina com sucesso quando não encontra código. Em `check`, falha se houver diferenças. Em `write`, a ação de gravar no checkout e o push são passos distintos. O [exemplo](../examples/format.yml) publica somente se houver mudanças. O branch precisa aceitar pushes do token do workflow.

## API

`formatSource(código, nomeDoArquivo, opções)` retorna o texto. `formatFile(código, nomeDoArquivo, opções)` retorna `{ code, dialect }`. Os dois métodos são assíncronos.
