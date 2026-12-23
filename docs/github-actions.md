# GitHub Actions

Adicione este passo depois do checkout para verificar a formatação do projeto.

```yaml
- uses: Repp35/Exodus-formatter@v1.1.0
```

Para gravar os arquivos formatados no checkout, use `mode: write`.

```yaml
- uses: Repp35/Exodus-formatter@v1.1.0
  with:
    mode: write
```

Para publicar a formatação a cada push na `main`, copie o workflow de exemplo para `.github/workflows/format.yml`. O branch precisa aceitar pushes do token do workflow. [Workflow de exemplo](../examples/format.yml)

## Entradas

| Entrada | Padrão | Uso |
| --- | --- | --- |
| `mode` | `check` | Use `write` para gravar os arquivos no checkout. |
| `working-directory` | `.` | Pasta do projeto a partir da raiz do checkout. |
| `config` | `.exodus.json` | Caminho relativo à pasta do projeto. |

A Action percorre as subpastas nas extensões configuradas e termina com sucesso quando não encontra código. Em `check`, diferenças de formatação fazem o passo falhar.
