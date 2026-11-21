# Design — Dashboard SNMP do dispositivo (Cockpit)

Data: 2026-11-16 · Autor: Kevin + Claude · Status: aguardando aprovação

## Intenção e porquê
A página de **Status da empresa** mostra os cards dos equipamentos à esquerda e deixa um **grande espaço vazio** à direita. Agora que a engine SNMP coleta interfaces, tráfego e uptime, queremos usar esse espaço: ao **clicar num equipamento**, aparece ali um **dashboard SNMP profissional** daquele equipamento — para o operador do NOC bater o olho e ver saúde + tráfego na hora. Layout escolhido: **A — Cockpit**.

## Objetivos (goals)
- Selecionar um equipamento na aba Status → renderiza um **dashboard Cockpit** na área principal (o espaço vazio).
- Cockpit = **linha de KPIs** (uptime, download total, upload total, interfaces ↑/↓, status da coleta) + **gráfico grande de tráfego in/out** + **tabela de interfaces**.
- Reaproveitar a API SNMP existente (`snmpEstado`, `snmpInterfaces`, `snmpHistoricoInterface`). KPIs de total in/out somados no front a partir das interfaces.
- Visual alinhado ao tema do uptimeX (escuro, tipografia forte, sem "cara de IA"). Lazy-load (code-splitting).
- A **lista de equipamentos** continua como seletor (as "páginas" quando há vários).

## Não-objetivos (nesta fase)
- Montador de dashboard / escolher métrica + tipo de gráfico (pizza etc.) → **fase C**, depois.
- Overview agregado da empresa inteira → **fase B**, depois.
- Coletar **novos OIDs** (CPU/memória/disco) → trilha do **motor**, separada.

## Anti-objetivos (o que seria falha mesmo "funcionando")
- Quebrar o fluxo atual de ping/drawer dos equipamentos **sem SNMP**.
- Mostrar um cockpit SNMP vazio para equipamento que só tem ping.

## Restrições
- **Frontend-first**: os endpoints SNMP já existem; sem mudança de schema. Total in/out = soma de `in_bps`/`out_bps` das interfaces no front.
- Manter code-splitting (dashboard entra sob demanda).
- Reusar os componentes/estilos já validados do `PainelSnmp` (tabela, formatação de bps, badge de coleta).

## Abordagens consideradas
- **A — Cockpit no espaço vazio (ESCOLHIDA).** Clique no equipamento → dashboard denso na área principal. Reaproveita 100% do que coletamos; menor risco; entrega rápida. ✅
- **B — Overview da empresa + drill-down.** Agrega todos os equipamentos. Mais trabalho (agregação); melhor como fase posterior.
- **C — Montador customizável.** Usuário escolhe métricas + tipo de gráfico. Maior escopo; melhor em cima do A.
Motivo de não irmos de B/C agora: o A entrega valor imediato sobre dados já existentes; B e C empilham por cima depois.

## Como vai ser feito (decidido)
1. **Novo componente `DeviceSnmpDashboard.tsx`** (lazy): a) **KPIs** — Uptime (de `snmpEstado`), Download total + Upload total (soma das interfaces), Interfaces ↑/↓ (contagem), **status da coleta** + aviso "atrasada"; b) **gráfico de tráfego** in/out (Recharts) com seletor: **"Total" (padrão)** ou uma interface específica; c) **tabela de interfaces** (nome, status up/down, in, out) reusando a lógica do `PainelSnmp`.
2. **Integração na aba Status (`EmpresaPainel`)**: ao selecionar um equipamento **com SNMP**, a área principal mostra o `DeviceSnmpDashboard` (hoje vazia). A lista de equipamentos vira o seletor. Equipamento **sem SNMP** → mantém o comportamento atual (drawer/ping), sem cockpit.
3. **Ruído de interfaces**: por padrão esconder `lo`/`docker0`/`veth*` (sem tráfego/virtuais) com um toggle **"mostrar todas"** — o servidor UPTIMEX tem 13 interfaces, a maioria veth.

## Decisões em aberto (minhas chamadas — me corrija)
- **(call) Drawer vs área principal:** na aba Status, clicar no equipamento passa a mostrar o dashboard **na área principal** (não no drawer lateral). O drawer segue existindo nos outros contextos (ex.: Mapa). → *Minha escolha: dashboard na área principal.*
- **(call) Gráfico padrão = "Total"** (soma in/out de todas as interfaces), com dropdown pra escolher uma interface. → *Minha escolha: Total por padrão.*
- **(call) Filtro de interfaces:** esconder virtuais/sem tráfego por padrão, com toggle. → *Minha escolha: sim.*

## O que fica a cargo do builder
Espaçamento/polish final, responsividade (empilhar no mobile), e o critério exato do filtro "só físicas".
