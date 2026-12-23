# Uso

Na pasta do formatter, com Node.js 22 ou superior, instale as dependências.

```sh
npm ci --ignore-scripts
```

## Exemplos

```sh
node src/cli.js arquivo.luau
node src/cli.js --write caminho/do/projeto
node src/cli.js --check caminho/do/projeto
node src/cli.js --write script.txt arquivo-sem-extensao
```

Com um arquivo e sem `--write` ou `--check`, o código formatado vai para a saída padrão. `--write` grava as alterações. `--check` retorna 1 se encontrar diferenças.

A busca em pastas inclui `.lua` e `.luau` por padrão. A opção `extensions` define quais extensões entram na busca. [Configuração](configuracao.md)

## Compilação

`compile` valida os arquivos originais. `--compile` valida a saída formatada. Ambos compilam sem executar o código.

| Dialeto | Executável | Seleção |
| --- | --- | --- |
| Luau | [luau-compile](https://github.com/luau-lang/luau/releases) | `--compiler` ou `LUAU_COMPILE` |
| Lua | luac | `--lua-compiler` ou `LUAC` |
| LuaJIT | luajit | `--lua-compiler` ou `LUAJIT` |

Use o `luac` da versão do projeto. A cobertura de sintaxe do formatter segue o StyLua, que ainda não aceita as classes experimentais de Luau.

## API

`formatSource(código, nomeDoArquivo, opções)` retorna o texto. `formatFile(código, nomeDoArquivo, opções)` retorna `{ code, dialect }`. Os dois métodos são assíncronos.
