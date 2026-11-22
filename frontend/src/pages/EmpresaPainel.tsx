import { ResponsiveDialog } from '../components/ResponsiveDialog';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { api, Dispositivo, Empresa, HeartbeatPayload, socket, saudeDispositivo } from '../api';
import { useAuth } from '../auth/AuthContext';
import { useToast } from '../components/Toast';
import { StatusCard } from '../components/StatusCard';
import { EditarDispositivoModal } from '../components/EditarDispositivoModal';
import { TopologyMap } from '../components/TopologyMap';
import { HistoryTimeline } from '../components/HistoryTimeline';
import { DeviceDrawer } from '../components/DeviceDrawer';
import { LinksDedicados } from '../components/LinksDedicados';
import { PingHistoryChart } from '../components/PingHistoryChart';
import { RelatorioEmpresa } from './RelatorioEmpresa';

// Code-splitting: o dashboard SNMP (gráficos de recursos + tráfego) só entra no
// bundle quando um dispositivo com SNMP é aberto na aba Status.
const DeviceSnmpDashboard = lazy(() =>
  import('../components/DeviceSnmpDashboard').then((m) => ({ default: m.DeviceSnmpDashboard }))
);

type Aba = 'status' | 'topologia' | 'links' | 'historico';

/** Dispositivo que coleta SNMP (método snmp/snmp+ping, ou com comunidade/v3 configurados). */
function temSnmp(d: Dispositivo): boolean {
  return d.metodo_monitoramento !== 'ping' || !!d.comunidade_snmp_configurada || !!d.snmp_v3_configurado;
}

function Kpi({ rotulo, valor, tom }: { rotulo: string; valor: string | number; tom?: 'offline' | 'warn' | 'online' }) {
  const cor = tom === 'offline' ? 'text-offline' : tom === 'warn' ? 'text-warn' : tom === 'online' ? 'text-online' : 'text-slate-100';
  return (
    <div className="flex items-baseline gap-2">
      <span className={`stat-number text-lg ${cor}`}>{valor}</span>
      <span className="text-[10px] uppercase tracking-widest text-muted font-mono">{rotulo}</span>
    </div>
  );
}

export function EmpresaPainel({ empresa, aoVoltar, onVerNoMapa, abaInicial, onAbaChange }: { empresa: Empresa; aoVoltar: () => void; onVerNoMapa?: () => void; abaInicial?: Aba; onAbaChange?: (aba: Aba) => void }) {
  const { isAdmin, usuario } = useAuth();
  const toast = useToast();
  // "Testar ping" força um ciclo que muda estado (status/histórico), então só
  // operador+ pode (mesmo gate do backend; visualizador não vê o botão).
  const podeOperar = usuario?.role === 'admin' || usuario?.role === 'operador';
  const [aba, setAbaState] = useState<Aba>(abaInicial ?? 'status');
  function setAba(nova: Aba) {
    setAbaState(nova);
    onAbaChange?.(nova);
  }
  const [dispositivos, setDispositivos] = useState<Dispositivo[]>([]);
  const [formAberto, setFormAberto] = useState(false);
  const [dispositivoEditando, setDispositivoEditando] = useState<Dispositivo | null>(null);
  const [drawerId, setDrawerId] = useState<number | null>(null);
  // Detalhe inline na aba Status: SNMP → dashboard de gráficos; ping-only → telemetria (latência/perda).
  const [detalheId, setDetalheId] = useState<number | null>(null);
  const [relatorioAberto, setRelatorioAberto] = useState(false);
  const [testando, setTestando] = useState(false);

  async function recarregar() {
    const lista = await api.listarDispositivos(empresa.id);
    setDispositivos(lista);
  }

  // Força um ping agora em todos os dispositivos ativos da empresa. Útil quando
  // algum aparece "sem resposta" e o operador quer confirmar se é queda real ou
  // ruído do ciclo. O backend emite os eventos ao vivo (os cards recuperam
  // sozinhos via socket); o recarregar() no fim é só rede de segurança.
  async function testarPing() {
    setTestando(true);
    try {
      const { total, resultados } = await api.verificarEmpresaAgora(empresa.id);
      if (total === 0) {
        toast.info('Nenhum dispositivo ativo pra testar.');
      } else {
        const responderam = resultados.filter((r) => r.online).length;
        if (responderam === total) toast.sucesso(`Ping OK — ${responderam}/${total} responderam.`);
        else toast.erro(`${total - responderam}/${total} sem resposta ao ping.`);
      }
      await recarregar();
    } catch (err: any) {
      toast.erro(err?.message || 'Falha ao testar o ping.');
    } finally {
      setTestando(false);
    }
  }

  useEffect(() => {
    recarregar();
    socket.emit('entrar_empresa', empresa.id);

    // Heartbeats atualizam o estado em memória — sem refetch a cada ciclo de ping,
    // o que mantém o painel fluido mesmo com centenas de dispositivos.
    const aoVivo = (p: HeartbeatPayload) => {
      setDispositivos((prev) =>
        prev.map((d) =>
          d.id === p.dispositivoId
            ? {
                ...d,
                status_atual: (p.statusNovo ?? p.status ?? d.status_atual) as Dispositivo['status_atual'],
                latencia_ms: p.latenciaMs,
                perda_pct: p.perdaPct,
                ultima_verificacao: String(p.timestamp),
              }
            : d
        )
      );
    };
    socket.on('status_mudou', aoVivo);
    socket.on('heartbeat', aoVivo);

    return () => {
      socket.emit('sair_empresa', empresa.id);
      socket.off('status_mudou', aoVivo);
      socket.off('heartbeat', aoVivo);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empresa.id]);

  const resumo = useMemo(() => {
    let online = 0, offline = 0, degradados = 0;
    let somaLat = 0, comLat = 0;
    dispositivos.forEach((d) => {
      const s = saudeDispositivo(d);
      if (s === 'offline') offline++;
      else if (s === 'degradado') { degradados++; online++; }
      else if (s === 'online') online++;
      if (d.latencia_ms !== null && d.status_atual === 'online') {
        somaLat += d.latencia_ms;
        comLat++;
      }
    });
    return {
      online, offline, degradados,
      latMedia: comLat > 0 ? Math.round(somaLat / comLat) : null,
    };
  }, [dispositivos]);

  // Drawer referencia o objeto vivo da lista — heartbeat atualiza o painel aberto também
  const dispositivoDrawer = drawerId !== null ? dispositivos.find((d) => d.id === drawerId) ?? null : null;
  const dispositivoDetalhe = detalheId !== null ? dispositivos.find((d) => d.id === detalheId) ?? null : null;

  const abas: { id: Aba; label: string }[] = [
    { id: 'status', label: 'Status' },
    { id: 'topologia', label: 'Topologia' },
    { id: 'links', label: 'Link Dedicado' },
    { id: 'historico', label: 'Histórico' },
  ];

  return (
    <div className="flex h-full min-w-0 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-3 min-w-0">
          <button onClick={aoVoltar} className="text-muted hover:text-signal-400 text-sm font-mono transition-colors shrink-0">
            ← empresas
          </button>
          <h1 className="font-display text-xl font-semibold text-slate-100 truncate">{empresa.nome}</h1>
        </div>

        <div className="flex items-center gap-5 flex-wrap">
          <Kpi rotulo="online" valor={resumo.online} tom="online" />
          <Kpi rotulo="offline" valor={resumo.offline} tom={resumo.offline > 0 ? 'offline' : undefined} />
          <Kpi rotulo="degradados" valor={resumo.degradados} tom={resumo.degradados > 0 ? 'warn' : undefined} />
          <Kpi rotulo="latência média" valor={resumo.latMedia !== null ? `${resumo.latMedia}ms` : '—'} />
          {aba === 'status' && podeOperar && (
            <button
              onClick={testarPing}
              disabled={testando}
              className="flex items-center gap-1.5 text-sm font-mono px-3 py-1.5 rounded-lg border border-white/10 text-muted hover:text-signal-400 hover:border-signal-500/40 transition-all disabled:opacity-50 disabled:cursor-wait"
              title="Força um ping agora em todos os dispositivos desta empresa"
              aria-label="Testar ping de todos os dispositivos agora"
            >
              <svg
                viewBox="0 0 12 12"
                className={`w-3 h-3 ${testando ? 'animate-spin' : ''}`}
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                aria-hidden
              >
                <path d="M10.5 6a4.5 4.5 0 1 1-1.32-3.18M10.5 1.5V4H8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {testando ? 'Testando…' : 'Testar ping'}
            </button>
          )}
          {aba === 'status' && onVerNoMapa && (
            <button
              onClick={onVerNoMapa}
              className="flex items-center gap-1.5 text-sm font-mono px-3 py-1.5 rounded-lg border border-white/10 text-muted hover:text-signal-400 hover:border-signal-500/40 transition-all"
              title="Ver esta empresa no mapa"
              aria-label="Ver esta empresa no mapa"
            >
              <svg viewBox="0 0 12 12" className="w-3 h-3" fill="currentColor" aria-hidden>
                <path d="M6 0a4 4 0 0 0-4 4c0 2.9 4 8 4 8s4-5.1 4-8a4 4 0 0 0-4-4Zm0 5.5A1.5 1.5 0 1 1 6 2.5a1.5 1.5 0 0 1 0 3Z" />
              </svg>
              Ver no mapa
            </button>
          )}
          {aba === 'status' && isAdmin && (
            <button onClick={(e) => { e.currentTarget.focus(); setFormAberto(true); }} className="btn-primary">
              + Novo dispositivo
            </button>
          )}
        </div>
      </header>

      <nav className="mb-4 flex max-w-full gap-1 overflow-x-auto overscroll-x-contain border-b border-white/[0.07]">
        {abas.map((a) => (
          <button
            key={a.id}
            onClick={() => setAba(a.id)}
            className={`shrink-0 px-4 py-2 text-sm font-display border-b-2 transition-all duration-150 ${
              aba === a.id
                ? 'border-signal-500 text-signal-400'
                : 'border-transparent text-muted hover:text-slate-300'
            }`}
          >
            {a.label}
          </button>
        ))}
      </nav>

      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain pb-4">
        {aba === 'status' && (
          <div className="space-y-4 animate-fade-up">
            <div className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-3">
              {dispositivos.map((d) => (
                <StatusCard
                  key={d.id}
                  d={d}
                  onAbrir={() => setDetalheId(d.id)}
                  onEditar={isAdmin ? () => setDispositivoEditando(d) : undefined}
                />
              ))}
              {dispositivos.length === 0 && (
                <div className="col-span-full glass-panel p-8 text-center">
                  <p className="text-slate-300 font-display">Nenhum dispositivo monitorado ainda.</p>
                  <p className="text-muted text-sm mt-1">
                    {isAdmin ? 'Cadastre o IP público fixo do cliente pra começar o monitoramento.' : 'Peça a um administrador pra cadastrar o primeiro dispositivo.'}
                  </p>
                </div>
              )}
            </div>
            {dispositivoDetalhe && (
              <div className="animate-fade-up">
                <div className="mb-2 flex justify-end">
                  <button
                    onClick={() => setDetalheId(null)}
                    className="font-mono text-[11px] text-muted hover:text-slate-100"
                    aria-label="Fechar detalhe"
                  >
                    ✕ fechar
                  </button>
                </div>
                {temSnmp(dispositivoDetalhe) ? (
                  <Suspense fallback={<div className="h-72 animate-pulse rounded-2xl border border-white/[0.05] bg-white/[0.02]" />}>
                    <DeviceSnmpDashboard dispositivo={dispositivoDetalhe} />
                  </Suspense>
                ) : (
                  <PingHistoryChart deviceId={dispositivoDetalhe.id} title={`Conectividade · ${dispositivoDetalhe.nome}`} />
                )}
              </div>
            )}
          </div>
        )}
        {aba === 'topologia' && (
          <TopologyMap
            empresaId={empresa.id}
            dispositivos={dispositivos}
            podeEditar={isAdmin}
            onAbrirDispositivo={(d) => setDrawerId(d.id)}
          />
        )}
        {aba === 'links' && <LinksDedicados empresaId={empresa.id} podeEditar={isAdmin} />}
        {aba === 'historico' && (
          <div className="h-full space-y-4 overflow-y-auto pb-4 pr-1 animate-fade-up">
            <div className="flex items-center justify-between gap-3">
              <p className="eyebrow">Análise consolidada</p>
              <button onClick={() => setRelatorioAberto(true)} className="btn-primary shrink-0">
                Exportar relatório (PDF/CSV)
              </button>
            </div>
            <PingHistoryChart
              empresaId={empresa.id}
              title={`Disponibilidade consolidada · ${empresa.nome}`}
            />
            <div>
              <p className="eyebrow mb-2">Eventos por dispositivo</p>
              <HistoryTimeline dispositivos={dispositivos} />
            </div>
          </div>
        )}
      </div>

      {dispositivoDrawer && (
        <DeviceDrawer dispositivo={dispositivoDrawer} onClose={() => setDrawerId(null)} />
      )}

      {relatorioAberto && (
        <RelatorioEmpresa empresa={empresa} onClose={() => setRelatorioAberto(false)} />
      )}

      {formAberto && (
        <NovoDispositivoModal
          empresaId={empresa.id}
          onClose={() => setFormAberto(false)}
          onCriado={() => {
            setFormAberto(false);
            recarregar();
          }}
        />
      )}

      {dispositivoEditando && (
        <EditarDispositivoModal
          dispositivo={dispositivoEditando}
          onClose={() => setDispositivoEditando(null)}
          onSalvo={() => {
            setDispositivoEditando(null);
            recarregar();
          }}
        />
      )}
    </div>
  );
}

function NovoDispositivoModal({
  empresaId, onClose, onCriado,
}: {
  empresaId: number; onClose: () => void; onCriado: () => void;
}) {
  const toast = useToast();
  const [nome, setNome] = useState('');
  const [ip, setIp] = useState('');
  const [fabricante, setFabricante] = useState('generico');
  const [metodo, setMetodo] = useState<'snmp' | 'ping' | 'snmp+ping'>('ping');
  const [comunidade, setComunidade] = useState('');
  const [porta, setPorta] = useState(161);
  const [intervalo, setIntervalo] = useState(30);
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    if (!nome.trim() || !ip.trim()) return;
    setSalvando(true);
    try {
      await api.criarDispositivo({
        empresa_id: empresaId, nome, ip, fabricante,
        metodo_monitoramento: metodo,
        ...(metodo !== 'ping' ? { comunidade_snmp: comunidade } : {}),
        porta_snmp: porta, intervalo_polling_seg: intervalo,
      });
      toast.sucesso(`Monitoramento de "${nome}" iniciado`);
      onCriado();
    } catch {
      toast.erro('Não foi possível cadastrar o dispositivo.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <ResponsiveDialog onClose={onClose}>
      <div className="modal-panel modal-scroll-shell hud-corners max-w-md animate-fade-up" role="dialog" aria-modal="true" aria-labelledby="cad-disp-titulo">
        <div className="shrink-0 px-5 sm:px-6 pt-5 sm:pt-6 pb-3">
          <p className="eyebrow mb-1">Novo monitoramento</p>
          <h2 id="cad-disp-titulo" className="font-display font-semibold text-lg text-slate-100">Cadastrar dispositivo</h2>
        </div>
        <div className="modal-scroll-body space-y-3 px-5 sm:px-6 pb-2">
          <Campo label="Nome"><input value={nome} onChange={(e) => setNome(e.target.value)} className="input" placeholder="ex: Cliente ACME — Link principal" maxLength={150} /></Campo>
          <Campo label="IP público fixo"><input value={ip} onChange={(e) => setIp(e.target.value)} className="input" placeholder="200.150.10.1" maxLength={45} /></Campo>
          <Campo label="Fabricante">
            <select value={fabricante} onChange={(e) => setFabricante(e.target.value)} className="input">
              <option value="mikrotik">MikroTik</option>
              <option value="ubiquiti">Ubiquiti</option>
              <option value="cisco">Cisco</option>
              <option value="generico">Genérico / Outro</option>
            </select>
          </Campo>
          <Campo label="Método de monitoramento">
            <select value={metodo} onChange={(e) => setMetodo(e.target.value as any)} className="input">
              <option value="ping">Ping ICMP (recomendado pra clientes)</option>
              <option value="snmp+ping">SNMP + Ping</option>
              <option value="snmp">Somente SNMP</option>
            </select>
          </Campo>
          {metodo !== 'ping' && (
            <>
              <Campo label="Comunidade SNMP"><input type="password" value={comunidade} onChange={(e) => setComunidade(e.target.value)} className="input" maxLength={100} autoComplete="new-password" /></Campo>
              <Campo label="Porta SNMP"><input type="number" value={porta} onChange={(e) => setPorta(Number(e.target.value))} className="input" min={1} max={65535} /></Campo>
            </>
          )}
          <Campo label="Intervalo de verificação (segundos)">
            <input type="number" value={intervalo} onChange={(e) => setIntervalo(Number(e.target.value))} className="input" min={5} />
          </Campo>
        </div>
        <div className="modal-scroll-foot flex justify-end gap-2 px-5 sm:px-6 py-3.5 sm:py-4">
          <button onClick={onClose} className="btn-ghost">Cancelar</button>
          <button onClick={salvar} disabled={salvando} className="btn-primary">
            {salvando ? 'Salvando...' : 'Iniciar monitoramento'}
          </button>
        </div>
      </div>
    </ResponsiveDialog>
  );
}

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="label-field">{label}</span>
      {children}
    </label>
  );
}
