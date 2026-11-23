import { useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { StatusServidor } from '../api';

function taxa(valor: number | null | undefined): string {
  if (valor == null || !Number.isFinite(valor)) return '—';
  if (valor >= 1e9) return `${(valor / 1e9).toFixed(2)} Gbps`;
  if (valor >= 1e6) return `${(valor / 1e6).toFixed(2)} Mbps`;
  if (valor >= 1e3) return `${(valor / 1e3).toFixed(1)} Kbps`;
  return `${Math.round(valor)} bps`;
}
const hora = (timestamp: number) => new Date(timestamp).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

export function TrafegoServidor({ servidor }: { servidor: StatusServidor }) {
  const [escolha, setEscolha] = useState('');
  const interfaces = servidor.trafego_interfaces ?? [];
  const chave = (indice: number) => `${servidor.ip}:${indice}`;
  const ativa = interfaces.find(i => chave(i.if_index) === escolha) ?? interfaces[0];
  const temTaxa = ativa && (ativa.entrada_bps != null || ativa.saida_bps != null);
  return (
    <section aria-label="Tráfego de rede do servidor" className="border-t border-white/[0.07] pt-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-grotesk text-sm font-semibold text-slate-200">Tráfego de rede</h3>
        {ativa && <select aria-label="Interface de rede do servidor" value={chave(ativa.if_index)} onChange={e => setEscolha(e.target.value)} className="min-h-9 max-w-[200px] rounded-lg border border-white/10 bg-deep-900 px-2 text-xs text-slate-200">
          {interfaces.map(i => <option key={i.if_index} value={chave(i.if_index)}>{i.nome}</option>)}
        </select>}
      </div>
      {ativa ? <>
        <div className="mb-3 grid grid-cols-2 gap-3">
          <div><p className="text-xs text-slate-400">Entrada</p><p className="mt-1 font-mono text-lg tabular-nums text-teal-300">{taxa(ativa.entrada_bps)}</p></div>
          <div><p className="text-xs text-slate-400">Saída</p><p className="mt-1 font-mono text-lg tabular-nums text-sky-300">{taxa(ativa.saida_bps)}</p></div>
        </div>
        {temTaxa ? <div className="h-28" role="img" aria-label={`Tráfego de ${ativa.nome}: entrada ${taxa(ativa.entrada_bps)}, saída ${taxa(ativa.saida_bps)}`}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={ativa.historico} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="rgba(128,128,142,0.15)" />
              <XAxis dataKey="timestamp" tickFormatter={hora} minTickGap={70} tick={{ fontSize: 9, fill: 'rgb(var(--slate-400))' }} axisLine={false} tickLine={false} />
              <YAxis hide domain={[0, 'auto']} />
              <Tooltip labelFormatter={v => hora(Number(v))} formatter={(v: number, nome: string) => [taxa(v), nome]} contentStyle={{ background: 'rgb(var(--deep-900))', borderColor: 'rgb(var(--deep-600))', borderRadius: 8, fontSize: 12 }} />
              <Line name="Entrada" dataKey="entrada_bps" stroke="#2dd4bf" strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false} />
              <Line name="Saída" dataKey="saida_bps" stroke="#7dd3fc" strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div> : <p className="py-5 text-xs text-slate-400">Aguardando duas coletas SNMP para calcular o tráfego.</p>}
        <p className="mt-2 text-[10px] text-slate-400">Últimas 30 coletas · taxas da interface selecionada</p>
      </> : <p className="py-4 text-xs text-slate-400">{servidor.atrasada || servidor.status === 'erro' ? 'Tráfego indisponível: aguardando uma nova coleta SNMP.' : 'Nenhuma interface ativa com contadores de tráfego disponível nesta coleta.'}</p>}
    </section>
  );
}
