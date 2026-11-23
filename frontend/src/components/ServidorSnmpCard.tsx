import { useEffect, useState } from 'react';
import { api, ServidorSnmpConfig, ServidorSnmpPayload, ServidorSnmpResposta, StatusServidor } from '../api';
import { useToast } from './Toast';

// Configuração do SNMP do servidor que roda o uptimeX. A coleta alimenta a
// "Saúde do sistema" na Home (CPU / memória / disco / uptime do host).

function fmtBytes(n: number | null | undefined): string {
  if (n == null) return '—';
  const gb = n / 1024 ** 3;
  if (gb >= 1024) return `${(gb / 1024).toFixed(1)} TB`;
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  return `${(n / 1024 ** 2).toFixed(0)} MB`;
}
function fmtTicks(t: number | null | undefined): string {
  if (t == null) return '—';
  const seg = t / 100;
  const d = Math.floor(seg / 86400);
  const h = Math.floor((seg % 86400) / 3600);
  if (d > 0) return `${d}d ${h}h`;
  const m = Math.floor((seg % 3600) / 60);
  return h > 0 ? `${h}h ${m}min` : `${m}min`;
}
function corPct(p: number | null | undefined): string {
  if (p == null) return 'text-muted';
  if (p >= 90) return 'text-offline';
  if (p >= 80) return 'text-warn';
  return 'text-teal-300';
}

function Metrica({ rotulo, pct, detalhe }: { rotulo: string; pct: number | null | undefined; detalhe?: string }) {
  return (
    <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-2">
      <p className="font-mono text-[9px] uppercase tracking-wider text-muted">{rotulo}</p>
      <p className={`font-mono text-lg font-semibold tabular-nums ${corPct(pct)}`}>{pct != null ? `${Math.round(pct)}%` : '—'}</p>
      {detalhe && <p className="font-mono text-[9px] text-muted">{detalhe}</p>}
    </div>
  );
}

export function ServidorSnmpCard() {
  const toast = useToast();
  const [config, setConfig] = useState<ServidorSnmpConfig | null>(null);
  const [servidor, setServidor] = useState<StatusServidor | null>(null);

  const [ativo, setAtivo] = useState(false);
  const [nome, setNome] = useState('Servidor uptimeX');
  const [host, setHost] = useState('');
  const [porta, setPorta] = useState(161);
  const [versao, setVersao] = useState<'v2c' | 'v3'>('v2c');
  const [comunidade, setComunidade] = useState('');
  const [usuario, setUsuario] = useState('');
  const [nivel, setNivel] = useState('authPriv');
  const [authProto, setAuthProto] = useState('sha');
  const [authSenha, setAuthSenha] = useState('');
  const [privProto, setPrivProto] = useState('aes');
  const [privSenha, setPrivSenha] = useState('');
  const [intervalo, setIntervalo] = useState(30);
  const [salvando, setSalvando] = useState(false);
  const [coletando, setColetando] = useState(false);

  function aplicar(r: ServidorSnmpResposta) {
    const c = r.config;
    setConfig(c);
    setServidor(r.servidor);
    setAtivo(c.ativo);
    setNome(c.nome);
    setHost(c.host);
    setPorta(c.porta_snmp);
    setVersao(c.snmp_versao);
    setUsuario(c.snmp_usuario);
    setNivel(c.snmp_nivel || 'authPriv');
    setAuthProto(c.snmp_auth_protocolo || 'sha');
    setPrivProto(c.snmp_priv_protocolo || 'aes');
    setIntervalo(c.intervalo_polling_seg);
    // Segredos nunca voltam do backend — limpa os campos (o placeholder indica se há um salvo).
    setComunidade('');
    setAuthSenha('');
    setPrivSenha('');
  }

  useEffect(() => {
    api.servidorSnmp().then(aplicar).catch(() => {});
  }, []);

  async function salvar() {
    if (ativo && !host.trim()) {
      toast.erro('Informe o host/IP do servidor.');
      return;
    }
    if (ativo && versao === 'v3' && nivel !== 'noAuthNoPriv') {
      if ((authSenha.trim() && authSenha.trim().length < 8) || (!authSenha.trim() && !config?.auth_senha_definida)) {
        toast.erro('Informe a senha de autenticacao do agente SNMPv3 (minimo 8 caracteres).');
        return;
      }
      if (nivel === 'authPriv' && ((privSenha.trim() && privSenha.trim().length < 8) || (!privSenha.trim() && !config?.priv_senha_definida))) {
        toast.erro('Informe a senha de privacidade do agente SNMPv3 (minimo 8 caracteres).');
        return;
      }
    }
    setSalvando(true);
    try {
      const payload: ServidorSnmpPayload = {
        ativo,
        nome: nome.trim() || 'Servidor uptimeX',
        host: host.trim(),
        porta_snmp: porta,
        snmp_versao: versao,
        snmp_usuario: usuario.trim(),
        snmp_nivel: nivel,
        snmp_auth_protocolo: authProto,
        snmp_priv_protocolo: privProto,
        intervalo_polling_seg: intervalo,
      };
      if (comunidade.trim()) payload.comunidade = comunidade.trim();
      if (authSenha.trim()) payload.snmp_auth_senha = authSenha.trim();
      if (privSenha.trim()) payload.snmp_priv_senha = privSenha.trim();
      const r = await api.salvarServidorSnmp(payload);
      aplicar(r);
      toast.sucesso('Servidor SNMP salvo. Coleta reiniciada.');
    } catch (e) {
      toast.erro(e instanceof Error ? e.message : 'Falha ao salvar.');
    } finally {
      setSalvando(false);
    }
  }

  async function coletar() {
    setColetando(true);
    try {
      const r = await api.coletarServidorSnmp();
      setServidor(r.servidor);
      if (r.servidor?.status === 'ok') toast.sucesso('Coleta concluída.');
      else toast.erro(r.servidor?.erro || 'Servidor não respondeu ao SNMP.');
    } catch (e) {
      toast.erro(e instanceof Error ? e.message : 'Falha na coleta.');
    } finally {
      setColetando(false);
    }
  }

  const ok = servidor?.status === 'ok';
  const temSegredoSalvo =
    versao === 'v2c' ? config?.comunidade_definida : config?.auth_senha_definida || config?.priv_senha_definida;

  return (
    <section className="glass-panel hud-corners p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow">Servidor do sistema · SNMP</p>
          <h3 className="mt-1 font-display text-base font-semibold text-slate-100">Monitore o servidor que roda o uptimeX</h3>
          <p className="mt-1 max-w-xl text-xs text-muted">
            Cadastre o SNMP do host; a coleta alimenta a <strong className="text-slate-300">Saúde do sistema</strong> na Home (CPU, memória, disco e uptime).
          </p>
        </div>
        <button onClick={coletar} disabled={coletando || !config?.ativo} className="btn-ghost text-xs disabled:opacity-40">
          {coletando ? 'coletando…' : 'Coletar agora'}
        </button>
      </div>

      {/* Estado atual da coleta */}
      {config?.ativo && (
        <div className="mb-5 rounded-xl border border-white/[0.07] bg-white/[0.015] p-3">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="flex items-center gap-2 font-mono text-[11px] text-slate-200">
              <span className={`inline-flex h-2 w-2 rounded-full ${ok ? 'status-dot-online' : 'bg-offline'}`} />
              {ok ? 'coletando' : servidor?.erro ? 'erro na coleta' : 'aguardando'}
            </span>
            <span className="font-mono text-[10px] text-muted">uptime do host {fmtTicks(servidor?.sys_uptime_ticks)}</span>
          </div>
          {ok ? (
            <div className="grid grid-cols-3 gap-2">
              <Metrica rotulo={`CPU${servidor?.cpu_cores ? ` · ${servidor.cpu_cores}c` : ''}`} pct={servidor?.cpu_pct} />
              <Metrica rotulo="Memória" pct={servidor?.memoria_pct} detalhe={servidor?.memoria_total_bytes ? `${fmtBytes(servidor.memoria_uso_bytes)} / ${fmtBytes(servidor.memoria_total_bytes)}` : undefined} />
              <Metrica rotulo="Disco" pct={servidor?.disco_pct} detalhe={servidor?.disco_total_bytes ? `${fmtBytes(servidor.disco_uso_bytes)} / ${fmtBytes(servidor.disco_total_bytes)}` : undefined} />
            </div>
          ) : (
            <p className="font-mono text-[11px] text-muted">{servidor?.erro || 'Primeira coleta em instantes…'}</p>
          )}
        </div>
      )}

      {/* Formulário */}
      <div className="space-y-4">
        <label className="flex cursor-pointer items-center gap-2.5">
          <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} className="h-4 w-4 accent-signal-500" />
          <span className="text-sm text-slate-200">Coletar SNMP do servidor</span>
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label-field">Nome</label>
            <input value={nome} onChange={(e) => setNome(e.target.value)} className="input" placeholder="Servidor uptimeX" />
          </div>
          <div className="grid grid-cols-[1fr_88px] gap-2">
            <div>
              <label className="label-field">Host / IP</label>
              <input value={host} onChange={(e) => setHost(e.target.value)} className="input" placeholder="10.0.0.1 ou servidor.local" />
            </div>
            <div>
              <label className="label-field">Porta</label>
              <input type="number" value={porta} onChange={(e) => setPorta(Number(e.target.value) || 161)} className="input" />
            </div>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label-field">Versão SNMP</label>
            <select value={versao} onChange={(e) => setVersao(e.target.value as 'v2c' | 'v3')} className="input">
              <option value="v2c">v2c (comunidade)</option>
              <option value="v3">v3 (usuário)</option>
            </select>
          </div>
          <div>
            <label className="label-field">Intervalo de coleta (s)</label>
            <input type="number" min={10} value={intervalo} onChange={(e) => setIntervalo(Math.max(10, Number(e.target.value) || 30))} className="input" />
          </div>
        </div>

        {versao === 'v2c' ? (
          <div>
            <label className="label-field">Comunidade {config?.comunidade_definida && <span className="text-online">· definida</span>}</label>
            <input type="password" value={comunidade} onChange={(e) => setComunidade(e.target.value)} className="input"
              placeholder={config?.comunidade_definida ? '•••••••• (deixe em branco p/ manter)' : 'ex.: public'} autoComplete="off" />
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label-field">Usuário</label>
                <input value={usuario} onChange={(e) => setUsuario(e.target.value)} className="input" autoComplete="off" />
              </div>
              <div>
                <label className="label-field">Nível de segurança</label>
                <select value={nivel} onChange={(e) => setNivel(e.target.value)} className="input">
                  <option value="noAuthNoPriv">noAuthNoPriv</option>
                  <option value="authNoPriv">authNoPriv</option>
                  <option value="authPriv">authPriv</option>
                </select>
              </div>
            </div>
            {nivel !== 'noAuthNoPriv' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label-field">Protocolo auth</label>
                  <select value={authProto} onChange={(e) => setAuthProto(e.target.value)} className="input">
                    {['md5', 'sha', 'sha224', 'sha256', 'sha384', 'sha512'].map((p) => <option key={p} value={p}>{p.toUpperCase()}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label-field">Senha auth {config?.auth_senha_definida && <span className="text-online">· definida</span>}</label>
                  <input type="password" value={authSenha} onChange={(e) => setAuthSenha(e.target.value)} className="input"
                    placeholder={config?.auth_senha_definida ? '•••••••• (branco = manter)' : ''} autoComplete="off" />
                </div>
              </div>
            )}
            {nivel === 'authPriv' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label-field">Protocolo priv</label>
                  <select value={privProto} onChange={(e) => setPrivProto(e.target.value)} className="input">
                    {['des', 'aes', 'aes256b', 'aes256r'].map((p) => <option key={p} value={p}>{p.toUpperCase()}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label-field">Senha priv {config?.priv_senha_definida && <span className="text-online">· definida</span>}</label>
                  <input type="password" value={privSenha} onChange={(e) => setPrivSenha(e.target.value)} className="input"
                    placeholder={config?.priv_senha_definida ? '•••••••• (branco = manter)' : ''} autoComplete="off" />
                </div>
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-between gap-3 border-t border-white/[0.06] pt-4">
          <p className="font-mono text-[10px] text-muted">
            {temSegredoSalvo ? 'Credencial salva (cifrada).' : 'Nenhuma credencial salva ainda.'}
          </p>
          <button onClick={salvar} disabled={salvando} className="btn-primary disabled:opacity-50">
            {salvando ? 'Salvando…' : 'Salvar servidor'}
          </button>
        </div>
      </div>
    </section>
  );
}
