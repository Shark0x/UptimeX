# Página pública /sobre (Quem somos)

Status: implementada, aguardando mídias reais e canal de contato
Data: 2026-11-21
Público: dono ou gestor de provedor (ISP) avaliando o uptimeX — ver `frontend/PRODUCT.md`.

## Rotas e acesso

- `/sobre` e `/quem-somos` → `vista: 'sobre'` em `frontend/src/routing.ts`.
- `App.tsx` renderiza `QuemSomos` antes da checagem de login (página pública).
- Entradas: botão "Quem somos" na tela de login e item no `PerfilMenu`.

## Arquivos

- `frontend/src/pages/QuemSomos.tsx` — página inteira.
- `frontend/src/pages/sobre/dados.ts` — dados fictícios de demonstração (`COR`, `RADAR`, `PINOS`), usados pelo Mapa TV e pelo Centro de Comando.
- `frontend/src/styles/quem-somos.css` — estilos (Sora + IBM Plex Mono, um único acento vermelho `#ff4d5a`).
- `frontend/public/sobre/noc.jpg` — foto gerada de um NOC com a TV de tela verde (chroma).
- `frontend/PRODUCT.md` e `frontend/.impeccable/` — contexto da skill impeccable (critique de 2026-11-22: 22/32).

## Abertura (aprovada pelo usuário)

- Foto do NOC; o Mapa TV (`MockMapaTV`) é projetado na tela verde por homografia (`matrix3d`) a partir dos 4 cantos medidos (`CANTOS`).
- Entrada: TV apagada → linha de atualização desce revelando o mapa → pinos acendem → frase "Toda madrugada, alguém precisa olhar para esta tela." sai do desfoque.
- Scroll (seção de 320vh, palco sticky): a câmera aproxima a foto, a tela "endireita" até cobrir a viewport, e o hero "Sua rede inteira, numa tela só." aparece por cima.
- A foto e a tela só ficam visíveis depois de encaixadas (`.qs-tv.is-pronto`), para o verde nunca aparecer.
- Rejeitados pelo usuário: TV desenhada em CSS, cena 3D (three.js, removido), boot "Olá, NOC." e texto embaralhado.

## Seções seguintes

- `#plataforma` — "A queda chega antes do telefone.": chat de alertas do Telegram (mensagens chegam uma a uma) + lista benefício → termo técnico.
- `#comando` — "O veredito antes do detalhe.": `Quadro` com `/sobre/comando.png` ou réplica `MockComando`.
- `#seguranca` — "Uma central, muitas empresas. Nenhuma enxerga a outra.": diagrama de dois logins de operador, outras empresas censuradas.
- `#quem-somos` — SHARKP e fatos em linguagem simples.
- `#contato` — "Saiba da queda primeiro." com "Falar com a SHARKP" e "Já é cliente? Entrar na central".

## Regras

- Nenhuma prova inventada: todo dado exibido é fictício e marcado "demonstração · dados fictícios".
- Nomes reais de clientes não podem aparecer em mídias.
- Sem legenda pequena acima de título (regra da skill impeccable), exceto no hero da abertura aprovada.

## Pendências

- Canal comercial: preencher `CONTATO_URL` em `QuemSomos.tsx` (WhatsApp, e-mail ou site). Hoje o botão só rola até `#contato`.
- Mídias em `frontend/public/sobre/` (entram sozinhas, sem mudar código):
  - `demo.mp4` — Mapa TV em tela cheia com uma queda acontecendo; 15–20 s em loop, 1920×1080, H.264, sem áudio, até ~8 MB. Toca dentro da TV.
  - `mapa.png` — Mapa TV parado, 1920×1080. Usado se não houver vídeo.
  - `comando.png` — Centro de Comando, 1600×1000 ou maior.
- Opcionais (exigem pequeno ajuste de código): print real de alertas no Telegram, tela de usuários com operador vinculado a empresa, mapa de topologia.
- Captura: navegador em tela cheia (F11), tema escuro, zoom 100%, dados de teste ou nomes borrados.
