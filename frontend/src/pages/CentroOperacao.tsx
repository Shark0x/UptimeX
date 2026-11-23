import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, DashboardData, DashboardRange, Empresa, ResumoStatusEmpresa, StatusSistema } from '../api';
import { EmpresaFoto } from '../components/EmpresaFoto';
import { EmpresaContextMenu } from '../components/EmpresaContextMenu';
import { TrafegoServidor } from '../components/TrafegoServidor';
import { combinaBusca } from '../lib/busca';
import { atualizarResumos, resumosEmCache } from '../lib/empresasSnapshot';

/* Centro de Operação (Home) — fusão de "Painel" (histórico) + "Visão Macro" (ao
   vivo) num único palco de vidro com dock lateral (só ícone + tooltip), inspirado
   na referência glassy-dashboard/ATLAS, na paleta/fontes do uptimeX. Inclui a
   saúde do sistema (backend, banco e CPU/mem/disco do servidor via SNMP). */

type ViewId = 'comando' | 'tendencias' | 'frota' | 'incidentes';
type StatusEmpresa = 'offline' | 'degradado' | 'desconhecido' | 'online' | 'vazio';

const COR_OFFLINE = '#FF2B3A';
const COR_WARN = '#FFB224';
const COR_ONLINE = '#2FD771';
const COR_MUTED = '#8e8e99';
const COR_TEAL = '#2dd4bf';

const INTERVALO_FROTA_MS = 15000;
const INTERVALO_DASH_MS = 30000;
const INTERVALO_STATUS_MS = 12000;

// Máximo de avatares na tira de empresas OFF antes do "+N" (resto vai no popover).
const MAX_AVATARES = 6;

// Palco translúcido (deixa as linhas do fundo passarem, só desfocadas); painéis
// mais "frosted" pra o texto/infо ficar calmo em cima — era o pedido do glass.
const STAGE = 'rounded-2xl border border-white/[0.07] bg-deep-950/25 backdrop-blur-md shadow-glass';
const PANEL = 'rounded-2xl border border-white/[0.07] bg-gradient-to-br from-deep-900/85 to-deep-800/55 backdrop-blur-2xl shadow-glass';

function classificar(r: ResumoStatusEmpresa): StatusEmpresa {
  if (Number(r.total) === 0) return 'vazio';
  if (Number(r.offline) > 0) return 'offline';
  if (Number(r.degradados) > 0) return 'degradado';
  if (Number(r.online) > 0) return 'online';
  return 'desconhecido';
}

function tempoDeQueda(inicio: string | null, agora: number): string | null {
  if (!inicio) return null;
  const t = new Date(inicio).getTime();
  if (!Number.isFinite(t)) return null;
  const min = Math.max(0, Math.floor((agora - t) / 60000));
  if (min < 1) return 'caiu agora';
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return min % 60 ? `há ${h}h ${min % 60}min` : `há ${h}h`;
  return `há ${Math.floor(h / 24)}d ${h % 24}h`;
}

function duracao(seg: number | null): string {
  if (seg == null) return '—';
  if (seg < 60) return `${Math.round(seg)}s`;
  const min = Math.floor(seg / 60);
  if (min < 60) return `${min}min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h${min % 60 ? ` ${min % 60}min` : ''}`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

function tempoDesde(iso: string): string {
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min}min`;
  const h = Math.floor(min / 60);
  return h < 24 ? `há ${h}h` : `há ${Math.floor(h / 24)}d`;
}

function diaCurto(iso: string): string {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

function fmtBytes(n: number | null): string {
  if (n == null) return '—';
  const gb = n / 1024 ** 3;
  if (gb >= 1024) return `${(gb / 1024).toFixed(1)} TB`;
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  return `${(n / 1024 ** 2).toFixed(0)} MB`;
}

function fmtUptimeTicks(ticks: number | null): string {
  if (ticks == null) return '—';
  const seg = ticks / 100; // TimeTicks = centésimos de segundo
  const d = Math.floor(seg / 86400);
  const h = Math.floor((seg % 86400) / 3600);
  if (d > 0) return `${d}d ${h}h`;
  const m = Math.floor((seg % 3600) / 60);
  return h > 0 ? `${h}h ${m}min` : `${m}min`;
}

function fmtUptimeSeg(seg: number): string {
  const d = Math.floor(seg / 86400);
  const h = Math.floor((seg % 86400) / 3600);
  const m = Math.floor((seg % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}min`;
  return `${m}min`;
}

// Teal no normal; âmbar quando aperta; vermelho só no crítico (>=90%).
function corPct(pct: number | null): string {
  if (pct == null) return COR_MUTED;
  if (pct >= 90) return COR_OFFLINE;
  if (pct >= 80) return COR_WARN;
  return COR_TEAL;
}

/* ---------- ícones ---------- */
function IcoComando(p: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={p.className} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="2.6" fill="currentColor" stroke="none" />
      <path d="M12 2v2.4M12 19.6V22M2 12h2.4M19.6 12H22" />
    </svg>
  );
}
function IcoTendencias(p: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={p.className} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 16l5-5 4 4 8-9" />
      <path d="M15 6h6v6" />
    </svg>
  );
}
function IcoFrota(p: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={p.className} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="3" y="3" width="7.5" height="7.5" rx="1.6" />
      <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.6" />
      <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.6" />
      <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.6" />
    </svg>
  );
}
function IcoIncidentes(p: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={p.className} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 3.3 21.5 20H2.5L12 3.3z" />
      <path d="M12 10v4.4M12 17.3v.1" />
    </svg>
  );
}
function IcoRefresh(p: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={p.className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M20 7v5h-5" />
      <path d="M4.8 9A8 8 0 0 1 18.7 6L20 7" />
      <path d="M4 17v-5h5" />
      <path d="M19.2 15A8 8 0 0 1 5.3 18L4 17" />
    </svg>
  );
}

const VIEWS: { id: ViewId; rotulo: string; Icone: (p: { className?: string }) => JSX.Element }[] = [
  { id: 'comando', rotulo: 'Comando', Icone: IcoComando },
  { id: 'tendencias', rotulo: 'Tendências', Icone: IcoTendencias },
  { id: 'frota', rotulo: 'Frota', Icone: IcoFrota },
  { id: 'incidentes', rotulo: 'Incidentes', Icone: IcoIncidentes },
];

/* ---------- dock lateral (só ícone, nome no hover) ---------- */
function Tooltip2({ texto }: { texto: string }) {
  return (
    <span className="pointer-events-none absolute left-1/2 top-[calc(100%+8px)] z-50 hidden -translate-x-1/2 whitespace-nowrap rounded-md border border-white/10 bg-deep-900/95 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-200 opacity-0 shadow-glass backdrop-blur-sm transition-all duration-150 group-hover:opacity-100 group-focus-visible:opacity-100 sm:left-[calc(100%+12px)] sm:top-1/2 sm:block sm:-translate-x-1 sm:-translate-y-1/2 sm:group-hover:translate-x-0 sm:group-focus-visible:translate-x-0">
      {texto}
    </span>
  );
}

function DockLateral({
  ativo,
  aoTrocar,
  atualizando,
  aoAtualizar,
}: {
  ativo: ViewId;
  aoTrocar: (v: ViewId) => void;
  atualizando: boolean;
  aoAtualizar: () => void;
}) {
  return (
    <nav
      aria-label="Views do centro de operação"
      className={`${PANEL} mobile-glass-dock sticky top-0 z-30 flex w-full shrink-0 flex-row items-center gap-1 self-stretch overflow-x-auto overscroll-x-contain rounded-2xl p-1.5 sm:w-auto sm:overflow-visible sm:flex-col sm:self-start sm:rounded-[26px] sm:p-2`}
    >
      {/* marca */}
      <span className="hidden sm:mb-0.5 sm:grid sm:h-10 sm:w-10 sm:place-items-center sm:rounded-2xl sm:bg-gradient-to-br sm:from-signal-500 sm:to-accent-600 sm:text-[#fff] sm:shadow-glow-signal" aria-hidden title="uptimeX">
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="currentColor"><path d="M4.5 20 12.3 5.2c.3-.6 1.1-.5 1.3.1L19.5 20H15l-2.6-7-2.3 7H4.5z" /></svg>
      </span>
      <span className="hidden sm:my-1 sm:block sm:h-px sm:w-7 sm:bg-white/10" />

      {VIEWS.map(({ id, rotulo, Icone }) => {
        const atv = ativo === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => aoTrocar(id)}
            aria-current={atv ? 'page' : undefined}
            aria-label={rotulo}
            className={`mobile-glass-tab group relative grid min-h-14 min-w-0 flex-1 content-center gap-1 sm:h-11 sm:min-h-11 place-items-center rounded-2xl border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-400 sm:flex-none sm:w-11 ${
              atv
                ? 'border-white/20 bg-gradient-to-br from-slate-100 to-slate-300 text-deep-950 shadow-[0_6px_18px_rgba(0,0,0,0.4)]'
                : 'border-transparent text-muted hover:bg-white/[0.07] hover:text-slate-100'
            }`}
          >
            <Icone className="h-[19px] w-[19px]" />
            <span className="text-[10px] sm:hidden">{rotulo}</span>
            {atv && (
              <span
                className="absolute left-1/2 top-auto -bottom-0.5 h-1 w-5 -translate-x-1/2 rounded-full bg-signal-500 shadow-glow-signal sm:-left-2 sm:top-1/2 sm:bottom-auto sm:h-5 sm:w-1 sm:translate-x-0 sm:-translate-y-1/2"
                aria-hidden
              />
            )}
            <Tooltip2 texto={rotulo} />
          </button>
        );
      })}

      <span className="mx-0.5 hidden h-7 w-px bg-white/10 sm:mx-0 sm:my-1 sm:block sm:h-px sm:w-7" />
      <button
        type="button"
        onClick={aoAtualizar}
        disabled={atualizando}
        aria-label="Atualizar"
        className="mobile-glass-refresh group relative grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-transparent text-muted transition-all duration-150 hover:bg-white/[0.07] hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-400 disabled:opacity-60"
      >
        <IcoRefresh className={`h-[18px] w-[18px] ${atualizando ? 'animate-spin' : ''}`} />
        <Tooltip2 texto="Atualizar" />
      </button>
    </nav>
  );
}

/* ---------- saúde da frota (veredito + composição + destaques) ---------- */
function PainelFrotaSaude({ online, degradado, offline, semMonitor, offlineEmpresas, agora, aoSelecionar }: { online: number; degradado: number; offline: number; semMonitor: number; offlineEmpresas: ResumoStatusEmpresa[]; agora: number; aoSelecionar: (e: Empresa) => void }) {
  const [popAberto, setPopAberto] = useState(false);
  const popContainerRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!popAberto) return;
    function aoClicarFora(e: PointerEvent) {
      if (popContainerRef.current && !popContainerRef.current.contains(e.target as Node)) setPopAberto(false);
    }
    function aoEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') setPopAberto(false);
    }
    document.addEventListener('pointerdown', aoClicarFora);
    document.addEventListener('keydown', aoEsc);
    return () => {
      document.removeEventListener('pointerdown', aoClicarFora);
      document.removeEventListener('keydown', aoEsc);
    };
  }, [popAberto]);

  const total = online + degradado + offline + semMonitor;
  const base = Math.max(1, total);
  const dispPct = total > 0 ? Math.round((online / total) * 100) : 0;
  const haQueda = offline > 0;
  const verdNum = haQueda ? offline : online;
  const verdWord = haQueda
    ? offline === 1 ? 'empresa\nem queda' : 'empresas\nem queda'
    : online === 1 ? 'empresa\nno ar' : 'empresas\nno ar';
  const corVerd = haQueda ? COR_OFFLINE : COR_TEAL;
  const estados = [
    { c: COR_TEAL, v: online, r: 'no ar' },
    { c: COR_MUTED, v: degradado, r: 'atenção' },
    { c: COR_OFFLINE, v: offline, r: 'em queda' },
    { c: COR_MUTED, v: semMonitor, r: 'sem monitor' },
  ];

  return (
    <section className={`${PANEL} hud-corners p-4 sm:p-5`}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <p className="eyebrow">Saúde da frota</p>
          <div className="mt-2.5 flex items-start gap-3">
            <span className="font-titulo text-[56px] leading-[0.78] tabular-nums" style={{ color: corVerd, textShadow: haQueda ? '0 0 26px rgba(255,43,58,0.4)' : undefined }}>
              {verdNum}
            </span>
            <span className="whitespace-pre-line pt-1 font-titulo text-[20px] leading-[0.92] text-slate-300">{verdWord}</span>
          </div>
        </div>
        <div className="shrink-0 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3.5 py-2 text-right">
          <p className="font-titulo text-[30px] leading-none tabular-nums text-slate-100">
            {dispPct}
            <span className="text-[16px] text-muted">%</span>
          </p>
          <p className="font-mono text-[9px] uppercase tracking-wider text-muted">disponível</p>
        </div>
      </div>

      <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-white/[0.05]" role="img" aria-label="Composição da frota">
        {estados.filter((e) => e.v > 0).map((e) => (
          <span key={e.r} className="block h-full" style={{ width: `${(e.v / base) * 100}%`, background: e.c, boxShadow: e.c === COR_OFFLINE ? '0 0 8px rgba(255,43,58,0.5)' : undefined }} />
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[9px] uppercase tracking-wider text-muted">
        {estados.filter((e) => e.v > 0).map((e) => (
          <span key={e.r} className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 shrink-0 rounded-[3px]" style={{ background: e.c }} />
            <span className="tabular-nums text-slate-300">{e.v}</span> {e.r}
          </span>
        ))}
      </div>

      {offlineEmpresas.length > 0 && (
        <div
          ref={popContainerRef}
          className="relative mt-4"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="eyebrow">Acabaram de cair</p>
            <button
              type="button"
              onClick={() => setPopAberto(true)}
              aria-haspopup="dialog"
              aria-expanded={popAberto}
              aria-label="Ver todas as empresas em queda"
              className="grid h-10 w-10 place-items-center rounded-lg border border-white/10 text-slate-300 transition-colors hover:bg-white/[0.06] hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-400"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" />
              </svg>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {offlineEmpresas.slice(0, MAX_AVATARES).map((e) => (
              <div key={e.id} className="flex min-w-0 items-center gap-1 rounded-xl border border-white/10 bg-deep-900/60 p-1.5">
              <button
                type="button"
                onClick={() => aoSelecionar({ id: e.id, nome: e.nome, foto_url: e.foto_url, endereco: e.endereco })}
                title={`${e.nome} · ${tempoDeQueda(e.offline_desde, agora) ?? 'em queda'}`}
                aria-label={`Abrir ${e.nome}`}
                className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-400"
              >
                <AvatarEmpresa empresa={e} />
                <span className="min-w-0">
                  <span className="block truncate font-grotesk text-xs font-semibold text-slate-100">{e.nome}</span>
                  <span className="mt-0.5 block font-mono text-[10px] text-slate-400">{Number(e.offline)} fora</span>
                </span>
              </button>
              <div className="[&_button]:h-11 [&_button]:w-11">
                <EmpresaContextMenu empresa={e} itens={[{ label: 'Abrir empresa', action: () => aoSelecionar({ id: e.id, nome: e.nome, foto_url: e.foto_url, endereco: e.endereco }) }]} />
              </div>
              </div>
            ))}
            {offlineEmpresas.length > MAX_AVATARES && (
              <button
                type="button"
                onClick={() => setPopAberto(true)}
                aria-label="Ver todas as empresas em queda"
                className="grid h-9 min-w-9 place-items-center rounded-lg border border-white/10 bg-white/[0.03] px-1.5 font-mono text-[11px] text-muted transition-colors hover:bg-white/[0.06] hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-400"
              >
                +{offlineEmpresas.length - MAX_AVATARES}
              </button>
            )}
          </div>

          {popAberto && (
            <div
              role="dialog"
              aria-label="Empresas em queda"
              className="absolute right-0 top-full z-50 mt-2 max-h-80 w-80 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border border-white/15 bg-deep-900 p-2 shadow-2xl animate-fade-in"
            >
              {offlineEmpresas.map((e) => {
                const queda = tempoDeQueda(e.offline_desde, agora);
                return (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => { setPopAberto(false); aoSelecionar({ id: e.id, nome: e.nome, foto_url: e.foto_url, endereco: e.endereco }); }}
                    className="flex w-full items-center gap-2.5 rounded-lg p-2 text-left transition-colors hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-400"
                  >
                    <AvatarEmpresa empresa={e} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-grotesk text-[13px] font-semibold text-slate-100">{e.nome}</span>
                      <span className="mt-0.5 block font-mono text-[10px] text-muted">
                        {Number(e.offline)} fora{queda ? ` · ${queda}` : ''}
                      </span>
                    </span>
                    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M9 18l6-6-6-6" />
                    </svg>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/* ---------- card de métrica ---------- */
function MetricCard({
  rotulo,
  valor,
  caption,
  cor,
  destaque,
}: {
  rotulo: string;
  valor: string | number;
  caption?: string;
  cor?: string;
  destaque?: boolean;
}) {
  return (
    <article
      className={`flex min-h-[92px] flex-col justify-between rounded-2xl border p-3.5 ${
        destaque ? 'border-[rgba(45,212,191,0.42)] text-[#eafff8]' : 'border-white/[0.07] bg-white/[0.025]'
      }`}
      style={
        destaque
          ? { background: 'radial-gradient(ellipse at 8% -24%, rgba(63,160,140,0.6), transparent 66%), linear-gradient(145deg,#166256,#083b33)', boxShadow: 'inset 0 1px 1px rgba(214,252,240,0.3)' }
          : undefined
      }
    >
      <span className={`font-mono text-[9px] uppercase tracking-[0.1em] ${destaque ? 'text-[#c2eee2]' : 'text-muted'}`}>{rotulo}</span>
      <strong className="font-titulo text-[36px] leading-none tabular-nums" style={cor && !destaque ? { color: cor } : undefined}>
        {valor}
      </strong>
      {caption && <span className={`font-mono text-[9px] ${destaque ? 'text-[#cdeee4]' : 'text-muted'}`}>{caption}</span>}
    </article>
  );
}

/* ---------- saúde do sistema (backend + banco + servidor) ---------- */
function StatusChip({ rotulo, ok, detalhe }: { rotulo: string; ok: boolean; detalhe: string }) {
  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-2.5">
      <span className="relative flex h-2.5 w-2.5 shrink-0">
        <span className="absolute inline-flex h-full w-full rounded-full animate-sonar" style={{ background: ok ? 'rgba(47,215,113,0.5)' : 'rgba(255,43,58,0.5)' }} />
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full" style={{ background: ok ? COR_ONLINE : COR_OFFLINE }} />
      </span>
      <div className="min-w-0">
        <p className="font-grotesk text-[12px] font-semibold text-slate-100">{rotulo}</p>
        <p className="truncate font-mono text-[9px] text-muted">{ok ? 'online' : 'offline'} · {detalhe}</p>
      </div>
    </div>
  );
}

function MeterBar({ rotulo, pct, detalhe }: { rotulo: string; pct: number | null; detalhe?: string }) {
  const cor = corPct(pct);
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2 font-mono text-[10px]">
        <span className="uppercase tracking-wider text-muted">{rotulo}</span>
        <span className="tabular-nums">
          <span className="font-semibold" style={{ color: cor }}>{pct != null ? `${pct.toFixed(0)}%` : '—'}</span>
          {detalhe && <span className="text-muted"> · {detalhe}</span>}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-white/[0.06]">
        <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.max(2, Math.min(100, pct ?? 0))}%`, background: cor }} />
      </div>
    </div>
  );
}

function GaugeCpu({ pct, cores }: { pct: number | null; cores: number | null }) {
  const R = 46;
  const C = 2 * Math.PI * R;
  const v = Math.max(0, Math.min(100, pct ?? 0));
  const cor = corPct(pct);
  const arco = (v / 100) * C;
  return (
    <div className="flex flex-col items-center justify-center">
      <div className="relative h-[118px] w-[118px]">
        <svg viewBox="0 0 110 110" className="h-full w-full -rotate-90">
          <circle cx="55" cy="55" r={R} fill="none" stroke="rgb(var(--c-white) / 0.06)" strokeWidth="9" />
          <circle
            cx="55"
            cy="55"
            r={R}
            fill="none"
            stroke={cor}
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={`${arco} ${C - arco}`}
            style={{ transition: 'stroke-dasharray 0.6s ease', filter: cor === COR_OFFLINE ? 'drop-shadow(0 0 5px rgba(255,43,58,0.5))' : undefined }}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          {pct != null ? (
            <span className="font-titulo text-[36px] leading-none tabular-nums" style={{ color: cor }}>
              {Math.round(pct)}
              <span className="text-[15px] text-muted">%</span>
            </span>
          ) : (
            <span className="font-titulo text-[28px] text-muted">—</span>
          )}
        </div>
      </div>
      <p className="mt-1.5 font-mono text-[9px] uppercase tracking-wider text-muted">CPU{cores ? ` · ${cores} núcleos` : ''}</p>
    </div>
  );
}

function PainelSistema({ status }: { status: StatusSistema | null }) {
  const srv = status?.servidor ?? null;
  return (
    <section className={`${PANEL} p-4 sm:p-5`}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="eyebrow">Saúde do sistema</p>
        {srv && <span className="truncate font-mono text-[10px] text-muted">{srv.nome}</span>}
      </div>

      <div className="mb-4 grid grid-cols-2 gap-2.5">
        <StatusChip rotulo="Backend" ok={!!status?.backend.ok} detalhe={status ? `up ${fmtUptimeSeg(status.backend.uptimeSeg)}` : '—'} />
        <StatusChip rotulo="Banco" ok={!!status?.db.ok} detalhe={status?.db.latenciaMs != null ? `${status.db.latenciaMs} ms` : '—'} />
      </div>

      {srv ? (
        <div className="space-y-4">
          {srv.erro && <div role="status" className="rounded-lg border border-amber-400/25 bg-amber-400/[0.06] p-3 text-xs leading-relaxed text-slate-200">
            <p className="font-semibold">Falha na coleta SNMP do servidor</p>
            <p className="mt-1">{srv.erro}</p>
            {srv.cpu_pct != null && <p className="mt-1 text-slate-400">As métricas abaixo são da última coleta válida deste servidor.</p>}
          </div>}
          <div className="grid grid-cols-[118px_1fr] items-center gap-4">
            <GaugeCpu pct={srv.cpu_pct} cores={srv.cpu_cores} />
            <div className="space-y-4">
              <MeterBar rotulo="Memória" pct={srv.memoria_pct} detalhe={srv.memoria_total_bytes ? `${fmtBytes(srv.memoria_uso_bytes)} / ${fmtBytes(srv.memoria_total_bytes)}` : undefined} />
              <MeterBar rotulo="Disco" pct={srv.disco_pct} detalhe={srv.disco_total_bytes ? `${fmtBytes(srv.disco_uso_bytes)} / ${fmtBytes(srv.disco_total_bytes)}` : undefined} />
            </div>
          </div>
          <div className="flex items-center justify-between border-t border-white/[0.06] pt-2.5 font-mono text-[9px] text-muted">
            <span>uptime do host {fmtUptimeTicks(srv.sys_uptime_ticks)}</span>
            <span style={{ color: srv.atrasada ? COR_WARN : COR_ONLINE }}>{srv.atrasada ? 'coleta atrasada' : 'coleta ao vivo'}</span>
          </div>
          <TrafegoServidor servidor={srv} />
        </div>
      ) : (
        <p className="py-5 text-center font-mono text-xs text-muted">Sem telemetria de servidor (SNMP).</p>
      )}
    </section>
  );
}

/* ---------- cabeçalho / período ---------- */
function CabecalhoView({ titulo, descricao, direita }: { titulo: string; descricao: string; direita?: JSX.Element }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="font-titulo text-[30px] leading-[0.9] tracking-tight text-slate-100">{titulo}</h1>
        <p className="mt-1.5 text-xs text-muted">{descricao}</p>
      </div>
      {direita}
    </header>
  );
}

function SeletorPeriodo({ valor, aoMudar }: { valor: DashboardRange; aoMudar: (r: DashboardRange) => void }) {
  const opcoes: { v: DashboardRange; r: string }[] = [
    { v: '7d', r: '7 dias' },
    { v: '30d', r: '30 dias' },
    { v: '90d', r: '90 dias' },
  ];
  return (
    <div className="inline-flex gap-0.5 rounded-full border border-white/10 bg-white/[0.03] p-0.5" role="group" aria-label="Período">
      {opcoes.map((o) => (
        <button
          key={o.v}
          type="button"
          onClick={() => aoMudar(o.v)}
          aria-pressed={valor === o.v}
          className={`rounded-full px-3 py-1.5 font-mono text-[10px] uppercase tracking-wider transition-colors ${
            valor === o.v ? 'bg-slate-100 text-deep-950' : 'text-muted hover:text-slate-200'
          }`}
        >
          {o.r}
        </button>
      ))}
    </div>
  );
}

const tooltipRecharts = {
  background: 'rgba(11,11,15,0.95)',
  border: '1px solid rgba(255,255,255,0.1)',
  borderRadius: 8,
  fontSize: 12,
  fontFamily: 'IBM Plex Mono, monospace',
} as const;

function AvatarEmpresa({ empresa }: { empresa: ResumoStatusEmpresa }) {
  const fallback = (
    <span className="grid h-9 w-9 place-items-center rounded-lg border border-white/10 bg-gradient-to-br from-deep-700 to-deep-900 font-grotesk text-xs font-semibold text-slate-100">
      {(empresa.nome.trim().slice(0, 2) || 'UX').toUpperCase()}
    </span>
  );
  return empresa.foto_url ? (
    <EmpresaFoto empresaId={empresa.id} alt="" className="h-9 w-9 rounded-lg border border-white/10 object-cover" fallback={fallback} />
  ) : (
    fallback
  );
}

/* ======================= VIEW: COMANDO ======================= */
function ViewComando({
  empresas,
  agora,
  status,
  aoSelecionar,
}: {
  empresas: ResumoStatusEmpresa[];
  agora: number;
  status: StatusSistema | null;
  aoSelecionar: (e: Empresa) => void;
}) {
  const classificadas = useMemo(() => empresas.map((e) => ({ e, status: classificar(e) })), [empresas]);
  const resumo = useMemo(() => {
    const b = { online: 0, offline: 0, degradado: 0, semMonitor: 0, dispOffline: 0, dispDegradados: 0 };
    classificadas.forEach(({ e, status }) => {
      if (status === 'offline') b.offline++;
      else if (status === 'degradado') b.degradado++;
      else if (status === 'online') b.online++;
      else b.semMonitor++;
      b.dispOffline += Number(e.offline);
      b.dispDegradados += Number(e.degradados);
    });
    return b;
  }, [classificadas]);

  const offlineRecentes = useMemo(
    () =>
      classificadas
        .filter((i) => i.status === 'offline')
        .sort((a, b) => {
          const ta = a.e.offline_desde ? new Date(a.e.offline_desde).getTime() : 0;
          const tb = b.e.offline_desde ? new Date(b.e.offline_desde).getTime() : 0;
          return tb - ta;
        })
        .map((i) => i.e),
    [classificadas]
  );

  return (
    <div className="space-y-3">
      <div className="grid gap-3 lg:grid-cols-2">
        {/* saúde do sistema (servidor) à esquerda */}
        <PainelSistema status={status} />

        {/* saúde da frota — veredito + composição + empresas OFF à direita */}
        <PainelFrotaSaude
          online={resumo.online}
          degradado={resumo.degradado}
          offline={resumo.offline}
          semMonitor={resumo.semMonitor}
          offlineEmpresas={offlineRecentes}
          agora={agora}
          aoSelecionar={aoSelecionar}
        />
      </div>
    </div>
  );
}

/* ======================= VIEW: FROTA ======================= */
function ViewFrota({
  empresas,
  agora,
  aoSelecionar,
}: {
  empresas: ResumoStatusEmpresa[];
  agora: number;
  aoSelecionar: (e: Empresa) => void;
}) {
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<StatusEmpresa | 'todos'>('todos');
  const classificadas = useMemo(
    () =>
      empresas
        .map((e) => ({ e, status: classificar(e) }))
        .sort((a, b) => {
          const ord: Record<StatusEmpresa, number> = { offline: 0, degradado: 1, desconhecido: 2, vazio: 3, online: 4 };
          return ord[a.status] - ord[b.status] || a.e.nome.localeCompare(b.e.nome, 'pt-BR');
        }),
    [empresas]
  );
  const filtradas = classificadas.filter(({ e, status }) => {
    const okBusca = combinaBusca(`${e.nome} ${e.endereco || ''}`, busca);
    const okFiltro =
      filtro === 'todos' ? true : filtro === 'desconhecido' ? status === 'desconhecido' || status === 'vazio' : status === filtro;
    return okBusca && okFiltro;
  });
  const filtros: { v: StatusEmpresa | 'todos'; r: string }[] = [
    { v: 'todos', r: 'Todas' },
    { v: 'offline', r: 'Queda' },
    { v: 'degradado', r: 'Atenção' },
    { v: 'online', r: 'No ar' },
    { v: 'desconhecido', r: 'Sem sinal' },
  ];

  return (
    <div className="space-y-3">
      <section className={`${PANEL} flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between`}>
        <label className="relative block w-full sm:max-w-xs">
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" strokeLinecap="round" /></svg>
          </span>
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar empresa" className="input min-h-10 pl-10" />
        </label>
        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filtrar por estado">
          {filtros.map((f) => {
            const atv = filtro === f.v;
            return (
              <button
                key={f.v}
                type="button"
                onClick={() => setFiltro(f.v)}
                aria-pressed={atv}
                className={`shrink-0 rounded-lg border px-3 py-1.5 font-mono text-[10px] uppercase tracking-wider transition-colors ${
                  atv ? 'border-signal-500/50 bg-signal-600/15 text-slate-100' : 'border-white/10 text-muted hover:text-slate-200'
                }`}
              >
                {f.r}
              </button>
            );
          })}
        </div>
      </section>

      {filtradas.length === 0 ? (
        <p className={`${PANEL} px-6 py-12 text-center font-mono text-sm text-muted`}>Nenhuma empresa neste recorte.</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filtradas.map(({ e, status }) => {
            const total = Number(e.total);
            const respondendo = Number(e.online) + Number(e.degradados);
            const queda = status === 'offline' ? tempoDeQueda(e.offline_desde, agora) : null;
            const cor = status === 'offline' ? COR_OFFLINE : status === 'degradado' ? COR_WARN : status === 'online' ? COR_ONLINE : COR_MUTED;
            return (
              <button
                key={e.id}
                type="button"
                onClick={() => aoSelecionar({ id: e.id, nome: e.nome, foto_url: e.foto_url, endereco: e.endereco })}
                data-status={status}
                className="macro-company-card group relative overflow-hidden rounded-2xl border border-white/[0.08] p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-400"
              >
                <span className="absolute inset-y-0 left-0 w-1" style={{ background: cor }} />
                <div className="flex items-start gap-3">
                  <AvatarEmpresa empresa={e} />
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate font-grotesk text-[14px] font-semibold text-slate-100">{e.nome}</h3>
                    <p className="mt-0.5 truncate font-mono text-[10px] text-muted">{e.endereco || 'Localização não informada'}</p>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between font-mono text-[10px] tabular-nums">
                  {total > 0 ? (
                    <>
                      <span className="text-muted"><strong className="text-slate-200">{respondendo}</strong>/{total} respondendo</span>
                      <span style={{ color: cor }}>{queda || (status === 'online' ? 'no ar' : status === 'degradado' ? `${Number(e.degradados)} lentos` : status)}</span>
                    </>
                  ) : (
                    <span className="text-muted">Sem monitoramento</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ======================= VIEW: TENDÊNCIAS ======================= */
function ViewTendencias({ dados }: { dados: DashboardData | null }) {
  const serie = dados?.quedasNoTempo ?? [];
  const totalQuedas = serie.reduce((s, q) => s + q.quedas, 0);
  const diasComQueda = serie.filter((q) => q.quedas > 0).length;
  const pior = serie.reduce<{ dia: string; quedas: number } | null>(
    (m, q) => (!m || q.quedas > m.quedas ? { dia: q.dia, quedas: q.quedas } : m),
    null
  );
  const picoEmpresas = serie.reduce((m, q) => Math.max(m, q.empresasAfetadas), 0);
  const mediaDia = serie.length ? totalQuedas / serie.length : 0;

  const quedasEmpresa = (dados?.quedasPorEmpresa ?? []).map((q) => ({
    nome: q.nome.length > 18 ? q.nome.slice(0, 16) + '…' : q.nome,
    nomeCompleto: q.nome,
    quedas: q.quedas,
  }));
  const quedasTempo = serie.map((q) => ({ dia: diaCurto(q.dia), quedas: q.quedas }));
  const afetadasTempo = serie.map((q) => ({ dia: diaCurto(q.dia), empresas: q.empresasAfetadas }));

  return (
    <div className="space-y-3">
      {/* KPIs do período */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <MetricCard rotulo="total de quedas" valor={totalQuedas} caption="no período" />
        <MetricCard rotulo="pior dia" valor={pior ? pior.quedas : 0} cor={COR_OFFLINE} caption={pior && pior.quedas > 0 ? `${diaCurto(pior.dia)} · ${pior.quedas} quedas` : 'sem quedas'} />
        <MetricCard rotulo="média / dia" valor={mediaDia.toFixed(1)} caption={`${diasComQueda} de ${serie.length} dias com queda`} />
        <MetricCard rotulo="pico empresas/dia" valor={picoEmpresas} cor={COR_WARN} caption="afetadas num mesmo dia" />
      </div>

      {/* Dois gráficos lado a lado */}
      <div className="grid gap-3 lg:grid-cols-2">
        <section className={`${PANEL} hud-corners p-5`}>
          <p className="eyebrow">Quedas por empresa</p>
          <h2 className="mb-3 mt-1 font-grotesk font-semibold text-slate-100">Ranking de quedas no período</h2>
          {quedasEmpresa.length === 0 ? (
            <p className="py-12 text-center font-mono text-sm text-muted">Nenhuma queda registrada no período.</p>
          ) : (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={quedasEmpresa} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                <XAxis type="number" tick={{ fontSize: 11, fontFamily: 'IBM Plex Mono', fill: '#94a3b8' }} stroke="#475569" allowDecimals={false} />
                <YAxis type="category" dataKey="nome" width={118} tick={{ fontSize: 10.5, fontFamily: 'IBM Plex Mono', fill: '#cbd5e1' }} stroke="#475569" />
                <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} contentStyle={tooltipRecharts} labelStyle={{ color: '#f4f5f8' }} itemStyle={{ color: '#e9eaf2' }} formatter={(v: number) => [`${v} quedas`, '']} labelFormatter={(_, p) => p?.[0]?.payload?.nomeCompleto ?? ''} />
                <Bar dataKey="quedas" radius={[0, 4, 4, 0]}>
                  {quedasEmpresa.map((_, i) => <Cell key={i} fill={COR_OFFLINE} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </section>

        <section className={`${PANEL} hud-corners p-5`}>
          <p className="eyebrow">Novas quedas por dia</p>
          <h2 className="mb-3 mt-1 font-grotesk font-semibold text-slate-100">Quedas ao longo do tempo</h2>
          {quedasTempo.length === 0 ? (
            <p className="py-12 text-center font-mono text-sm text-muted">Nenhuma queda registrada no período.</p>
          ) : (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={quedasTempo} margin={{ top: 4, right: 8, bottom: 4, left: -16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                <XAxis dataKey="dia" tick={{ fontSize: 10, fontFamily: 'IBM Plex Mono', fill: '#94a3b8' }} stroke="#475569" interval="preserveStartEnd" minTickGap={20} />
                <YAxis tick={{ fontSize: 11, fontFamily: 'IBM Plex Mono', fill: '#94a3b8' }} stroke="#475569" allowDecimals={false} />
                <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} contentStyle={tooltipRecharts} labelStyle={{ color: '#f4f5f8' }} itemStyle={{ color: '#e9eaf2' }} formatter={(v: number) => [`${v} quedas`, '']} />
                <Bar dataKey="quedas" fill={COR_WARN} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </section>
      </div>

      {/* Alcance do impacto — preenche o espaço de baixo */}
      <section className={`${PANEL} p-5`}>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="eyebrow">Alcance do impacto</p>
            <h2 className="mt-1 font-grotesk font-semibold text-slate-100">Empresas afetadas por dia</h2>
          </div>
          <p className="font-mono text-[10px] text-muted">pico de <strong className="text-slate-200">{picoEmpresas}</strong> empresas num mesmo dia</p>
        </div>
        {afetadasTempo.length === 0 ? (
          <p className="py-12 text-center font-mono text-sm text-muted">Nenhuma queda registrada no período.</p>
        ) : (
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={afetadasTempo} margin={{ top: 6, right: 12, bottom: 4, left: -16 }}>
              <defs>
                <linearGradient id="gradAfetadas" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={COR_TEAL} stopOpacity={0.35} />
                  <stop offset="100%" stopColor={COR_TEAL} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
              <XAxis dataKey="dia" tick={{ fontSize: 10, fontFamily: 'IBM Plex Mono', fill: '#94a3b8' }} stroke="#475569" interval="preserveStartEnd" minTickGap={24} />
              <YAxis tick={{ fontSize: 11, fontFamily: 'IBM Plex Mono', fill: '#94a3b8' }} stroke="#475569" allowDecimals={false} />
              <Tooltip cursor={{ stroke: 'rgba(255,255,255,0.14)' }} contentStyle={tooltipRecharts} labelStyle={{ color: '#f4f5f8' }} itemStyle={{ color: '#e9eaf2' }} formatter={(v: number) => [`${v} empresas`, '']} />
              <Area type="monotone" dataKey="empresas" stroke={COR_TEAL} strokeWidth={2} fill="url(#gradAfetadas)" />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </section>
    </div>
  );
}

/* ======================= VIEW: INCIDENTES ======================= */
function ViewIncidentes({ dados, aoSelecionar }: { dados: DashboardData | null; aoSelecionar: (e: Empresa) => void }) {
  const ranking = dados?.rankingUptime ?? [];
  const incidentes = dados?.incidentesRecentes ?? [];
  return (
    <div className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2">
      <section className={`${PANEL} min-w-0 p-3 sm:p-5`}>
        <p className="eyebrow">Menor disponibilidade</p>
        <h2 className="mb-3 mt-1 font-grotesk font-semibold text-slate-100">Ranking de uptime</h2>
        {ranking.length === 0 ? (
          <p className="py-8 text-center font-mono text-sm text-muted">Todas com disponibilidade total no período.</p>
        ) : (
          <ul className="divide-y divide-white/[0.06]">
            {ranking.map((r, i) => (
              <li key={r.empresaId}>
                <button onClick={() => aoSelecionar({ id: r.empresaId, nome: r.nome } as Empresa)} className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded px-1 py-3 sm:gap-3 sm:px-2 text-left transition-colors hover:bg-white/[0.03]">
                  <span className="flex min-w-0 items-start gap-2 sm:items-center sm:gap-3">
                    <span className="w-5 shrink-0 font-mono text-[11px] text-muted tabular-nums">{i + 1}</span>
                    <span title={r.nome} className="min-w-0 line-clamp-2 break-words font-grotesk text-xs leading-5 text-slate-200 sm:line-clamp-1 sm:text-sm">{r.nome}</span>
                  </span>
                  <span className="flex shrink-0 flex-col-reverse items-end gap-0.5 sm:flex-row sm:items-center sm:gap-3">
                    <span className="font-mono text-[11px] text-muted tabular-nums">{duracao(r.downtimeSeg)} fora</span>
                    <span className={`w-16 text-right font-mono text-sm font-semibold tabular-nums ${(r.uptimePct ?? 100) < 90 ? 'text-offline' : (r.uptimePct ?? 100) < 99 ? 'text-warn' : 'text-online'}`}>
                      {r.uptimePct != null ? `${r.uptimePct.toFixed(1)}%` : '—'}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={`${PANEL} min-w-0 p-3 sm:p-5`}>
        <p className="eyebrow">Abertos primeiro</p>
        <h2 className="mb-3 mt-1 font-grotesk font-semibold text-slate-100">Incidentes recentes</h2>
        {incidentes.length === 0 ? (
          <p className="py-8 text-center font-mono text-sm text-muted">Nenhum incidente no período.</p>
        ) : (
          <ul className="divide-y divide-white/[0.06]">
            {incidentes.map((inc, i) => (
              <li key={`${inc.empresaId}-${inc.inicio}-${i}`}>
                <button onClick={() => aoSelecionar({ id: inc.empresaId, nome: inc.empresaNome } as Empresa)} className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded px-1 py-3 sm:gap-3 sm:px-2 text-left transition-colors hover:bg-white/[0.03]">
                  <span className="flex min-w-0 items-start gap-2">
                    <span className="relative mt-1.5 flex h-2 w-2 shrink-0">
                      {inc.emAndamento && <span className="absolute inline-flex h-full w-full rounded-full bg-offline/50 animate-sonar" />}
                      <span className={`relative inline-flex h-2 w-2 rounded-full ${inc.emAndamento ? 'bg-offline' : 'bg-muted'}`} />
                    </span>
                    <span className="min-w-0">
                      <span title={inc.empresaNome} className="block line-clamp-2 break-words font-grotesk text-xs leading-5 text-slate-200 sm:line-clamp-1 sm:text-sm">{inc.empresaNome}</span>
                      <span className="block truncate font-mono text-[11px] text-muted">{inc.dispositivo}</span>
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    {inc.emAndamento ? (
                      <>
                        <span className="block font-mono text-[11px] text-offline">em andamento</span>
                        <span className="block font-mono text-[10px] text-muted tabular-nums">{tempoDesde(inc.inicio)}</span>
                      </>
                    ) : (
                      <>
                        <span className="block font-mono text-[11px] text-muted">encerrado</span>
                        <span className="block font-mono text-[10px] text-muted tabular-nums">{duracao(inc.duracaoSeg)}</span>
                      </>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/* ======================= COMPONENTE PRINCIPAL ======================= */
export function CentroOperacao({ onSelecionar }: { onSelecionar: (e: Empresa) => void }) {
  const [view, setView] = useState<ViewId>('comando');
  const [empresas, setEmpresas] = useState<ResumoStatusEmpresa[]>(() => resumosEmCache() ?? []);
  const [agora, setAgora] = useState(Date.now());
  const [range, setRange] = useState<DashboardRange>('30d');
  const [dash, setDash] = useState<DashboardData | null>(null);
  const [status, setStatus] = useState<StatusSistema | null>(null);
  const [atualizando, setAtualizando] = useState(false);
  const atualizadoEm = useRef(Date.now());

  const carregarFrota = useCallback(async () => {
    setAtualizando(true);
    try {
      const dados = await atualizarResumos();
      setEmpresas(dados);
      atualizadoEm.current = Date.now();
    } catch {
      /* mantém último retrato */
    } finally {
      setAtualizando(false);
    }
  }, []);

  const carregarDash = useCallback(async (r: DashboardRange) => {
    try {
      setDash(await api.dashboard(r));
    } catch {
      /* mantém */
    }
  }, []);

  const carregarStatus = useCallback(async () => {
    try {
      setStatus(await api.status());
    } catch {
      /* mantém */
    }
  }, []);

  useEffect(() => {
    carregarFrota();
    const id = window.setInterval(carregarFrota, INTERVALO_FROTA_MS);
    return () => window.clearInterval(id);
  }, [carregarFrota]);

  useEffect(() => {
    carregarDash(range);
    const id = window.setInterval(() => carregarDash(range), INTERVALO_DASH_MS);
    return () => window.clearInterval(id);
  }, [range, carregarDash]);

  useEffect(() => {
    carregarStatus();
    const id = window.setInterval(carregarStatus, INTERVALO_STATUS_MS);
    return () => window.clearInterval(id);
  }, [carregarStatus]);

  useEffect(() => {
    const id = window.setInterval(() => setAgora(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, []);

  const atualizarTudo = useCallback(() => {
    carregarFrota();
    carregarDash(range);
    carregarStatus();
  }, [carregarFrota, carregarDash, carregarStatus, range]);

  const meta: Record<ViewId, { titulo: string; descricao: string }> = {
    comando: { titulo: 'Centro de Comando', descricao: 'Veredito ao vivo, saúde do sistema e o que precisa de você agora.' },
    tendencias: { titulo: 'Tendências', descricao: 'Quedas por empresa e ao longo do tempo no período escolhido.' },
    frota: { titulo: 'Frota', descricao: 'Todas as empresas, com busca e filtro por estado.' },
    incidentes: { titulo: 'Incidentes', descricao: 'Ranking de disponibilidade e incidentes mais recentes.' },
  };
  const mostraPeriodo = view === 'tendencias' || view === 'incidentes';
  const haQueda = empresas.some((e) => classificar(e) === 'offline');

  // items-start + max-h-full + flex-none/sm:flex-1: o palco adapta a altura ao
  // conteúdo (view curta como Comando → a borda abraça o conteúdo, sem retângulo
  // vazio), mas uma view cheia (Frota/Tendências) cresce até o teto e rola por
  // dentro — a borda só vai até embaixo quando o conteúdo realmente preenche.
  return (
    <main className="flex h-full flex-col items-stretch gap-2 overflow-hidden sm:flex-row sm:items-start sm:gap-3" aria-busy={atualizando}>
      <DockLateral ativo={view} aoTrocar={setView} atualizando={atualizando} aoAtualizar={atualizarTudo} />

      <section className={`${STAGE} min-h-0 min-w-0 w-full max-h-full flex-none overflow-y-auto p-3 sm:w-auto sm:flex-1 sm:p-5 lg:p-6`}>
        <CabecalhoView
          titulo={meta[view].titulo}
          descricao={meta[view].descricao}
          direita={
            mostraPeriodo ? (
              <SeletorPeriodo valor={range} aoMudar={setRange} />
            ) : (
              <span className="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
                <span className="relative flex h-2 w-2">
                  <span className={`absolute inline-flex h-full w-full rounded-full animate-sonar ${haQueda ? 'bg-offline/50' : 'bg-online/40'}`} />
                  <span className={`relative inline-flex h-2 w-2 rounded-full ${haQueda ? 'bg-offline' : 'bg-online'}`} />
                </span>
                ao vivo
              </span>
            )
          }
        />

        {view === 'comando' && <ViewComando empresas={empresas} agora={agora} status={status} aoSelecionar={onSelecionar} />}
        {view === 'tendencias' && <ViewTendencias dados={dash} />}
        {view === 'frota' && <ViewFrota empresas={empresas} agora={agora} aoSelecionar={onSelecionar} />}
        {view === 'incidentes' && <ViewIncidentes dados={dash} aoSelecionar={onSelecionar} />}
      </section>
    </main>
  );
}
