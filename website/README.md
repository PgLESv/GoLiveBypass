# Site GoLiveBypass

Frontend Nuxt 3 do GoLiveBypass. O site apresenta a GUI v2, explica a arquitetura
WireGuard por aplicativo e distribui sempre a release estável mais recente.

## Desenvolvimento local

```sh
npm install
npm run dev
```

Abra `http://localhost:3000`.

## Validação estática

```sh
npm run typecheck
npm run generate
npm run preview
```

A saída estática fica em `.output/public`.

## Downloads dinâmicos

Por padrão, os botões usam os links diretos da release do fork, montados em
`data/release.ts` a partir da versão que o commit de release atualiza. O site
precisa ser gerado de novo a cada versão. O fork não publica o cliente macOS, então
esse botão fica indisponível.

A API pública (`bugs.golivebypass.dev`) é do projeto original e serve as releases
dele. Para usar uma API própria (código em `api/`), que resolve a versão atual no
momento do clique, configure o endereço e inclua o domínio do site em `WEBSITE_ORIGINS`:

```sh
NUXT_PUBLIC_RELEASE_API_BASE_URL=http://localhost:8080 npm run dev
```

A hospedagem e o deploy ainda não fazem parte deste projeto.
