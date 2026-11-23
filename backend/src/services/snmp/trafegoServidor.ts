import { ColetaSnmp, LeituraAnteriorInterface, calcularAmostraInterface } from './collector';

export interface PontoTrafegoServidor { timestamp: number; entrada_bps: number | null; saida_bps: number | null }
export interface InterfaceTrafegoServidor {
  if_index: number;
  nome: string;
  tipo: number | null;
  entrada_bps: number | null;
  saida_bps: number | null;
  historico: PontoTrafegoServidor[];
}

/** Estado efemero do host. Nunca soma interfaces (bridge/veth duplicam trafego). */
export class TrafegoServidor {
  private anteriores = new Map<number, { nome: string; largura: number; leitura: LeituraAnteriorInterface; historico: PontoTrafegoServidor[] }>();

  limpar() { this.anteriores.clear(); }

  atualizar(coleta: ColetaSnmp, tempoMs: number): InterfaceTrafegoServidor[] {
    if (!coleta.alcancavel || coleta.sysUptimeTicks == null) { this.limpar(); return []; }
    const novas = new Set<number>();
    const resultado: InterfaceTrafegoServidor[] = [];
    for (const atual of coleta.interfaces) {
      if (atual.ifType === 24 || atual.operStatus !== 1 || (atual.inOctets == null && atual.outOctets == null)) continue;
      const nome = atual.ifName || atual.ifDescr || `Interface ${atual.ifIndex}`;
      const anterior = this.anteriores.get(atual.ifIndex);
      const mesmaBase = anterior && anterior.nome === nome && anterior.largura === atual.larguraOctetos
        && tempoMs > anterior.leitura.tempoMs && tempoMs - anterior.leitura.tempoMs <= 3_600_000
        && coleta.sysUptimeTicks >= anterior.leitura.uptimeTicks;
      const amostra = calcularAmostraInterface(atual, mesmaBase ? anterior.leitura : null, coleta.sysUptimeTicks, tempoMs);
      const historico = [...(mesmaBase ? anterior.historico : []), { timestamp: tempoMs, entrada_bps: amostra.inBps, saida_bps: amostra.outBps }].slice(-30);
      this.anteriores.set(atual.ifIndex, { nome, largura: atual.larguraOctetos, leitura: { ...atual, tempoMs, uptimeTicks: coleta.sysUptimeTicks }, historico });
      novas.add(atual.ifIndex);
      resultado.push({ if_index: atual.ifIndex, nome, tipo: atual.ifType, entrada_bps: amostra.inBps, saida_bps: amostra.outBps, historico });
    }
    for (const indice of this.anteriores.keys()) if (!novas.has(indice)) this.anteriores.delete(indice);
    return resultado.sort((a, b) => Number(b.tipo === 6) - Number(a.tipo === 6) || a.if_index - b.if_index);
  }
}
