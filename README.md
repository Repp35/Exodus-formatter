<div align="center">
  <img src="https://raw.githubusercontent.com/Repp35/random-/main/images/Ghost_logo.png" width="100" alt="Exodus">
  <h1>Exodus Formatter</h1>
  <p>Estilo compacto para scripts e módulos Lua e Luau.</p>
</div>

## Instalação

Requer Node.js 22+. Para usar localmente a partir do repositório:

```sh
git clone https://github.com/Repp35/Exodus-formatter.git
cd Exodus-formatter
npm ci --ignore-scripts
node src/cli.js --help
```

StyLua e os parsers rodam em WebAssembly. O formatador funciona offline após a instalação.

## Uso

```sh
node src/cli.js script.luau
node src/cli.js --write script.txt codigo-sem-extensao
node src/cli.js --write caminho/do/projeto
node src/cli.js --check caminho/do/projeto
node src/cli.js - --stdin-filename auto-spam.lua < entrada.lua
```

Um único arquivo vai para stdout por padrão. Ao percorrer diretórios, a seleção padrão é `.lua` e `.luau`. Um caminho de arquivo explícito é aceito com qualquer extensão quando o conteúdo é um script Lua ou Luau. Para incluir outros arquivos na varredura de diretórios, configure `extensions` como `["lua", "luau", "txt", ""]`, onde `""` inclui arquivos sem extensão. Use `["*"]` para detectar código em qualquer extensão. Arquivos de outros tipos sem código Lua ou Luau são ignorados. Com `--check`, o código de saída é 0 se tudo estiver formatado, 1 se houver diferenças e 2 se houver erro. Com `--write`, a saída de todos os arquivos é preparada antes de gravar.

Por padrão, `.luau` usa Luau e `.lua` tenta Lua 5.4, depois Luau. Use `--dialect luau` para arquivos `.lua` que sempre devem seguir o dialeto Luau, ou escolha `lua51`, `lua52`, `lua53`, `lua54` ou `luajit` conforme o projeto. A cobertura de sintaxe segue a versão do StyLua, que ainda não aceita a sintaxe experimental de classes Luau.

## Estilo

- O cabeçalho começa com `--!strict`, seguido de `--!native` quando selecionado, das outras diretivas existentes e de `-- [[ nome do arquivo ]]`. `auto-spam.lua` vira `auto spam`. Um shebang existente fica na primeira linha para manter a execução direta.
- A indentação usa dois espaços e a quebra de linha tem como referência 160 colunas. Funções simples e guardas curtas cabem em uma linha quando possível. As linhas em branco ficam abaixo do cabeçalho, ao redor do bloco de config quando necessário, acima de seções e acima do `return` final do arquivo. Strings multilinha conservam seu conteúdo.
- Seções podem ficar dentro ou fora de tabelas. `-- ===== Rede / limites =====` vira `-- Rede / limites`. Títulos curtos como `-- rede` e `-- rede/limites` são reconhecidos. Para marcar um título de várias palavras sem depender de uma linha em branco, escreva `-- seção: limites da rede`. Maiúsculas e minúsculas são preservadas.
- Comentários explicativos saem por padrão. Com `--comments keep`, ficam como `-- [ texto ]`. Use esse formato para distinguir explicitamente uma explicação de uma seção.
- Declarações iniciais simples e adjacentes podem virar `local a, b, c`. A organização reconhece múltiplas tabelas de config por nomes como `config`, `uiSettings`, `opts` e pelos nomes adicionados em `configNames`. Configs literais podem ficar após as declarações simples. Ajustes consecutivos como `settings.timeout = 5` após `local settings = {}` podem virar campos da tabela.
- Identificadores, chaves, maiúsculas intencionais e dependências são preservados. A reorganização respeita seções, chamadas, valores computados e outras fronteiras onde mudar a ordem poderia alterar o comportamento. Uma tabela com um nome arbitrário pode ser indicada em `configNames`.

### Native e compilação

`native: "auto"` considera loops numéricos com limites literais, pelo menos 10 mil iterações e carga aritmética estimada a partir de operandos numéricos. O limiar padrão é 200 mil operações estimadas. A análise é estática. O ganho real depende do runtime, da arquitetura e da frequência da execução. Use `keep` para seguir as diretivas escolhidas com medição, `never` para desativar ou `always` para forçar em Luau.

O formatter usa o parser e a verificação de saída do StyLua por padrão. Para validar com o compilador da linguagem, use `compile` no código original ou `format --compile` na saída formatada. Ambos compilam o código sem executar os scripts.

```sh
node src/cli.js compile caminho/do/projeto
node src/cli.js --write --compile script.luau
node src/cli.js compile --dialect lua51 --lua-compiler luac5.1 script.lua
```

| Dialeto | Compilador | Configuração |
| --- | --- | --- |
| Luau | [`luau-compile`](https://github.com/luau-lang/luau/releases) | `--compiler` ou `LUAU_COMPILE` |
| Lua | `luac -p` | `--lua-compiler` ou `LUAC` |
| LuaJIT | `luajit -b` | `--lua-compiler` ou `LUAJIT` |

Para Lua, selecione o binário `luac` da versão do projeto. A compilação é opcional para rodar o formatter.

## Configuração

Crie um `.exodus.json` no diretório de onde você roda o comando ou use `--config arquivo.json`. Os valores abaixo são os padrões:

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

`indent` aceita `spaces` ou `tabs`. `quotes` aceita `double`, `single` ou `auto`. `sections: "keep"` preserva e normaliza seções existentes. `sections: "auto"` também insere títulos para configurações e funções de nível superior sem seção quando há um nome identificável. Desative `mergeLocals` e `organizeConfig` se o projeto quiser só cabeçalho, comentários, espaços e indentação.

A API Node exporta `formatSource(código, nomeDoArquivo, opções)`, que retorna o código formatado, e `formatFile(código, nomeDoArquivo, opções)`, que retorna `{ code, dialect }`.

## Desenvolvimento

```sh
npm test
LUAU_COMPILE=/caminho/para/luau-compile LUAC=/caminho/para/luac npm test
```

[Licença MIT](LICENSE)
