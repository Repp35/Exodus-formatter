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
  "optimize": 2,
  "native": "auto",
  "nativeMinOps": 200000
}
```

- `dialect` aceita `auto`, `luau`, `lua`, `lua51`, `lua52`, `lua53`, `lua54` e `luajit`. Em `auto`, arquivos `.luau` usam Luau. Nos demais, o formatter tenta Lua 5.4, seguido de Luau.
- `extensions` controla a varredura de pastas. Use `""` para nomes sem extensão ou `"*"` para procurar Lua e Luau em qualquer arquivo. As pastas `.git` e `node_modules` ficam fora da busca.
- `indent` aceita `spaces` e `tabs`. `quotes` aceita `double`, `single` e `auto`. `collapse` controla a compactação de funções simples e guardas curtas.
- `comments: "keep"` conserva explicações no formato `-- [ texto ]`. `sections: "keep"` conserva as seções existentes. Para indicar uma seção com várias palavras, escreva `-- seção: limites da rede`.
- `configNames` acrescenta nomes de tabelas de configuração reconhecidas. Use `mergeLocals: false` para manter declarações separadas e `organizeConfig: false` para desativar a reorganização das configs.
- `optimize` define o nível de compilação no cabeçalho de arquivos Luau. Aceita `0`, `1` e `2`. Use `null` para preservar a diretiva original. Lua padrão ignora essa diretiva.
- `native` aceita `auto`, `keep`, `never` e `always`. Em `auto`, o formatter estima o trabalho aritmético de loops numéricos com limites literais e pelo menos 10 mil iterações. `nativeMinOps` ajusta o limiar. O ganho real depende do runtime e da frequência da execução.
