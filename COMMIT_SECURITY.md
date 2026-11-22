# Commits seguros

Regra obrigatoria para pessoas e agentes neste projeto:

- Revisar `git status` e o diff preparado antes de cada commit. Adicionar arquivos explicitamente; evitar `git add .`.
- Nunca versionar ambientes reais (`.env`, `.env.local`, `.env.production`), senhas, tokens, chaves privadas, cookies, sessoes, dados de clientes, uploads, dumps ou backups.
- Arquivos `.env.example` devem conter somente nomes de variaveis e valores ficticios. Revisar tambem prints, videos, logs e documentos: eles podem expor dados que o scanner nao reconhece.
- Executar `node scripts/check-commit-secrets.cjs` antes do commit. O hook verifica o conteudo preparado no indice, inclusive arquivos adicionados com `git add -f`, sem imprimir os valores encontrados.
- Nunca usar `--no-verify` nem desativar a protecao para contornar uma deteccao. Corrigir a origem e preparar novamente o arquivo.
- Se houver vazamento anterior, revogar/rotacionar a credencial. Apagar do ultimo arquivo nao remove o historico. Combinar a limpeza do historico antes de reescreve-lo.

## Ativacao em cada clone

Requer Node.js e Git. Executar na raiz:

```sh
git config core.hooksPath .githooks
node scripts/check-commit-secrets.cjs --all
```

Hooks sao locais e precisam ser ativados em cada clone. O scanner e uma camada adicional: nao garante detectar todo segredo nem dados pessoais. Revisao humana continua obrigatoria. Nao enviar dados reais para ferramentas externas de verificacao.
