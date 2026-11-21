# Dashboard SNMP do dispositivo (Cockpit) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ao clicar num equipamento na aba Status da empresa, preencher a área principal (hoje vazia) com um dashboard "Cockpit" profissional do SNMP dele — recursos de servidor (CPU/RAM/disco), tráfego de interfaces e uptime.

**Architecture:** Frontend-first sobre a API SNMP já existente. Um componente novo `DeviceSnmpDashboard` (lazy) renderiza no espaço principal do `EmpresaPainel` quando um equipamento COM SNMP é selecionado. Reusa os endpoints de leitura (`/snmp/dispositivo/:id/estado`, `/interfaces`, `/interfaces/:ifIndex/historico`, `/historico-recursos`) e adiciona 1 endpoint de tráfego total. Equipamento sem SNMP mantém o fluxo atual (drawer/ping).

**Tech Stack:** React 18 + TS + Recharts (já usado), Tailwind (tema uptimeX), Express/pg no backend (role worker), node:test + Playwright e2e.

**Spec:** `docs/superpowers/specs/2026-11-16-dashboard-snmp-dispositivo-design.md` (escopo expandido para incluir CPU/RAM/disco após a trilha paralela de recursos).

## Global Constraints
- **Pré-requisito de execução:** a trilha paralela de **recursos (CPU/RAM/disco)** — `mib.ts`, `collector.ts`, `estado.ts`, `series`/`engine`, `004-snmp.sql`, `api.ts` (`snmpHistoricoRecursos`, `SnmpRecursosAmostra`, `SnmpEstado` com `cpu_pct`/`memoria_pct`/`disco_pct`) e `PainelSnmp.tsx` — precisa estar **commitada e compilando** antes de codar este plano. Caso contrário há risco de clobber em `api.ts`/`routes/snmp.ts`/`PainelSnmp`. Confirmar com o parceiro humano que o Codex/sessão paralela parou.
- Sem mudança de schema nova (as tabelas/colunas já existem: `snmp_coleta` com recursos, `snmp_interface_amostras`, `snmp_recursos_amostras`).
- **Reusar**, não duplicar: formatação de bps/bytes/%, cores de status, `api.*` — importar de `PainelSnmp.tsx`/`api.ts` o que já existe (extrair helpers para um módulo se ficar circular).
- Lazy-load (code-splitting) do dashboard. Tema escuro uptimeX, tipografia forte (sem "cara de IA"), `text-[#fff]` sobre gradiente.
- Leitura por staff (RLS já cobre). "Coletar agora" é operador+.

## Review Focus
- **Equipamento sem dado SNMP ainda** (status `pendente`/`sem_credencial`, 0 interfaces, recursos null): dashboard mostra placeholders claros, nunca quebra. → teste no Task 4 (mock com estado pendente).
- **Equipamento com recursos mas sem interfaces de tráfego** (ex.: servidor só com `lo`): KPIs de CPU/RAM/disco aparecem; gráfico de tráfego some graciosamente. → Task 2 (render condicional) + Task 4.
- **"Total" de tráfego com amostras esparsas/faltando** (interfaces com timestamps iguais por ciclo): soma por timestamp não deve inflar nem deixar buracos. → Task 1 (helper puro testado).
- **Coleta atrasada** (`atrasada=true`): badge "atrasada" no cabeçalho. → Task 2 + Task 4.
- **Muitas interfaces virtuais** (`veth*`,`lo`,`docker0`): filtro "só físicas" por padrão com toggle "mostrar todas". → Task 2 + Task 4.

---

### Task 1: Endpoint de tráfego total + helper de agregação (backend)

**Files:**
- Create: `backend/src/services/snmp/agregacao.ts`
- Create test: `backend/tests/snmp.test.cjs` (adicionar casos; arquivo já existe)
- Modify: `backend/src/routes/snmp.ts` (nova rota `GET /dispositivo/:id/historico-total`)
- Modify: `frontend/src/api.ts` (`snmpHistoricoTotal`)

**Interfaces:**
- Produces (backend): `agregarTrafegoTotal(amostras: {timestamp:string; in_bps:number|null; out_bps:number|null}[]): {timestamp:string; in_bps:number; out_bps:number}[]` — soma por timestamp.
- Produces (rota): `GET /api/snmp/dispositivo/:id/historico-total?minutos=N` → `[{timestamp,in_bps,out_bps}]`.
- Produces (api): `api.snmpHistoricoTotal(id:number, minutos:number): Promise<SnmpAmostra[]>` (reusa o tipo `SnmpAmostra`).

- [ ] **Step 1: Escrever o teste que falha** (em `backend/tests/snmp.test.cjs`)

```js
const { agregarTrafegoTotal } = require('../dist/services/snmp/agregacao.js');
test('agregarTrafegoTotal soma interfaces por timestamp', () => {
  const r = agregarTrafegoTotal([
    { timestamp: 't1', in_bps: 10, out_bps: 1 },
    { timestamp: 't1', in_bps: 20, out_bps: 2 },
    { timestamp: 't2', in_bps: 5,  out_bps: null },
  ]);
  assert.deepEqual(r, [{timestamp:'t1',in_bps:30,out_bps:3},{timestamp:'t2',in_bps:5,out_bps:0}]);
});
```

- [ ] **Step 2: Rodar o teste e confirmar que falha** — `cd backend && npm test` → FAIL (módulo inexistente).
- [ ] **Step 3: Implementar `agregarTrafegoTotal` em `backend/src/services/snmp/agregacao.ts`** — puro: agrupa por `timestamp`, soma `in_bps`/`out_bps` tratando null como 0, preserva ordem de 1ª aparição.
- [ ] **Step 4: Rodar o teste e confirmar PASS** — `cd backend && npm test`.
- [ ] **Step 5: Adicionar a rota** em `routes/snmp.ts`: segue o padrão das rotas existentes (auth, `dispositivoAcessivel`, `minutos` clamp 5..7d); SELECT `"timestamp", in_bps, out_bps FROM snmp_interface_amostras WHERE dispositivo_id=? AND "timestamp">=now()-(?*interval '1 minute') ORDER BY 1` e passa por `agregarTrafegoTotal`. Adicionar `snmpHistoricoTotal` em `api.ts` no mesmo estilo de `snmpHistoricoInterface`.
- [ ] **Step 6: Verificar ao vivo** — `docker compose exec -T backend ...` consultar o device UPTIMEX e conferir que soma > 0 (evidência).
- [ ] **Step 7: Commit** — `git add backend/src/services/snmp/agregacao.ts backend/tests/snmp.test.cjs backend/src/routes/snmp.ts frontend/src/api.ts && git commit -m "feat(snmp): endpoint de tráfego total + agregação testada"`

---

### Task 2: Componente `DeviceSnmpDashboard` (Cockpit, frontend)

**Files:**
- Create: `frontend/src/components/DeviceSnmpDashboard.tsx`
- Test: coberto pelo e2e no Task 4.

**Interfaces:**
- Consumes: `api.snmpEstado` (com `cpu_pct/memoria_pct/memoria_uso_bytes/memoria_total_bytes/disco_pct/...`, `sys_uptime_ticks`, `atrasada`, `status`), `api.snmpInterfaces`, `api.snmpHistoricoTotal` (Task 1), `api.snmpHistoricoInterface`, `api.snmpHistoricoRecursos` (trilha paralela). Reusa helpers de formatação (`formatarBps/formatarBytes/corPercentual/formatarUptime`) — importar de um módulo compartilhado ou replicar enxuto.
- Produces: `export function DeviceSnmpDashboard({ dispositivoId }: { dispositivoId: number })`.

- [ ] **Step 1: Montar o layout Cockpit** — (a) **linha de KPIs**: Uptime · CPU% (cor por faixa) · Memória (uso/total + %) · Disco% · Download total · Upload total · Interfaces ↑/↓ · badge de coleta (`atrasada`→"atrasada"); (b) **gráfico de tráfego** (Recharts Area in/out) com seletor **Total (padrão)** / dropdown de interface; (c) **gráfico de recursos** (CPU/RAM/disco %) reusando `snmpHistoricoRecursos`; (d) **tabela de interfaces** (nome, status up/down, in, out) com filtro "só físicas" (esconde `lo`/`docker0`/`veth*`/sem tráfego) + toggle "mostrar todas".
- [ ] **Step 2: Estados de borda** — `sem_credencial`→hint; `pendente`/0 interfaces/recursos null→placeholders; recursos ausentes→não renderiza o bloco de recursos; tráfego ausente→não renderiza o gráfico de tráfego.
- [ ] **Step 3: Typecheck** — `cd frontend && npx tsc --noEmit` → exit 0.
- [ ] **Step 4: Commit** — `git add frontend/src/components/DeviceSnmpDashboard.tsx && git commit -m "feat(snmp): dashboard Cockpit do dispositivo"`

---

### Task 3: Integrar na aba Status (`EmpresaPainel`)

**Files:**
- Modify: `frontend/src/pages/EmpresaPainel.tsx`

**Interfaces:**
- Consumes: `DeviceSnmpDashboard` (Task 2), o `Dispositivo` (tem `comunidade_snmp_configurada`/`snmp_v3_configurado`/`metodo_monitoramento`).

- [ ] **Step 1: Estado de seleção** — adicionar/reusar `dispositivoSelecionado` na aba Status. Ao clicar num card de equipamento **com SNMP** (`metodo !== 'ping' || comunidade_snmp_configurada || snmp_v3_configurado`), renderizar `<Suspense><DeviceSnmpDashboard dispositivoId=.../></Suspense>` na **área principal** (o espaço vazio). Lista de equipamentos continua como seletor. Equipamento **sem SNMP** → comportamento atual (drawer/ping).
- [ ] **Step 2: Lazy import** — `const DeviceSnmpDashboard = lazy(() => import('../components/DeviceSnmpDashboard').then(m => ({default:m.DeviceSnmpDashboard})))`.
- [ ] **Step 3: Typecheck + build** — `cd frontend && npx tsc --noEmit && npm run build` → exit 0; confirmar chunk lazy separado do dashboard.
- [ ] **Step 4: Commit** — `git add frontend/src/pages/EmpresaPainel.tsx && git commit -m "feat(empresa): dashboard SNMP na área principal ao selecionar o equipamento"`

---

### Task 4: Teste e2e (Playwright, API mockada)

**Files:**
- Create: `frontend/e2e/dashboard-snmp.spec.ts`

- [ ] **Step 1: Escrever o teste** — mock de `**/api/**` com: `auth/me` admin, `empresas`, `dispositivos/empresa/:id` (1 device SNMP), `snmp/dispositivo/:id/estado` (status ok, cpu_pct/memoria/disco, 3 interfaces), `snmp/.../interfaces`, `snmp/.../historico-total`, `snmp/.../historico-recursos`. Navegar `/empresas/:id/status`, clicar no card, e **asserir** que a área principal mostra: KPI de CPU/Memória, o gráfico de tráfego, e a tabela com a interface física (veth escondida por padrão). Seguir o padrão de `testar-ping.spec.ts`/`menu-empresa.spec.ts`.
- [ ] **Step 2: Rodar** — `cd frontend && npx playwright test dashboard-snmp.spec --project=desktop-chromium` → PASS.
- [ ] **Step 3: Commit** — `git add frontend/e2e/dashboard-snmp.spec.ts && git commit -m "test(e2e): dashboard SNMP do dispositivo"`

---

### Task 5: Verificação ao vivo + fechamento

- [ ] **Step 1: Rebuild** — `docker compose up -d --build --force-recreate backend frontend` (com o código de recursos já landed).
- [ ] **Step 2: Verificar no navegador** — abrir a empresa "TESTE SNMP" → clicar no device UPTIMEX → **evidência**: KPIs de CPU/RAM/disco + uptime, gráfico de tráfego, tabela de interfaces (físicas). Screenshot.
- [ ] **Step 3: Grafo + changelog** — `graphify update .`; adicionar entrada no `CHANGELOG` (minor; data real) descrevendo o dashboard; alinhar versões.
- [ ] **Step 4: Commit final** — changelog + bump.

## Self-Review
- **Cobertura do spec:** área principal com dashboard ao clicar (T3) ✓; KPIs uptime/CPU/RAM/disco/tráfego/interfaces (T2) ✓; gráficos tráfego+recursos (T2, reusa recursos da trilha paralela) ✓; filtro de interfaces (T2) ✓; seletor via lista = "páginas" (T3) ✓; não-objetivos (montador/overview da empresa) fora ✓.
- **Granularidade:** cada task tem deliverable testável; T1 tem ciclo TDD puro; T2/T3 verificados por tsc/build + e2e (T4); T5 = evidência ao vivo (verification-before-completion).
- **Consistência de tipos:** `SnmpAmostra` reusado em T1; `SnmpEstado`/`SnmpRecursosAmostra` vêm da trilha paralela (reusar, não redefinir).
- **Review Focus:** os 5 casos têm teste no T2/T4 (pendente, só-recursos, total esparso→T1, atrasada, interfaces virtuais).
- **Proporção:** plano enxuto; corpos de função deixados ao implementador (só assinaturas + testes).
