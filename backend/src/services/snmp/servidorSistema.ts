import { coletarSnmp } from './collector';
import { CredencialSnmp, NivelSnmpV3 } from './client';
import { obterConfig } from '../configService';
import { TrafegoServidor, InterfaceTrafegoServidor } from './trafegoServidor';
import { erroCredencialSnmp } from './credenciais';

// Coleta SNMP do PRÓPRIO servidor que roda o uptimeX, configurada na tela de
// Configurações (Admin). A config vive na tabela chave-valor `configuracoes`
// (segredos cifrados via configService); as métricas ficam num snapshot em
// memória que o /api/status lê pra alimentar a "Saúde do sistema" na Home.
// Reusa o mesmo coletor SNMP dos dispositivos — sem poluir a lista de devices.

const K = {
  ativo: 'srv_ativo', nome: 'srv_nome', host: 'srv_host', porta: 'srv_porta', versao: 'srv_versao',
  comunidade: 'srv_comunidade', usuario: 'srv_usuario', nivel: 'srv_nivel',
  authProto: 'srv_auth_protocolo', authSenha: 'srv_auth_senha',
  privProto: 'srv_priv_protocolo', privSenha: 'srv_priv_senha',
  intervalo: 'srv_intervalo',
} as const;

export interface ServidorSnapshot {
  id: number;
  nome: string;
  ip: string | null;
  status: string;
  erro: string | null;
  cpu_pct: number | null;
  cpu_cores: number | null;
  memoria_pct: number | null;
  memoria_uso_bytes: number | null;
  memoria_total_bytes: number | null;
  disco_pct: number | null;
  disco_uso_bytes: number | null;
  disco_total_bytes: number | null;
  sys_uptime_ticks: number | null;
  ultima_coleta_at: string | null;
  atrasada: boolean;
  trafego_interfaces: InterfaceTrafegoServidor[];
}

interface ConfigServidor {
  ativo: boolean;
  nome: string;
  host: string;
  porta: number;
  versao: 'v2c' | 'v3';
  comunidade: string;
  usuario: string;
  nivel: string;
  authProto: string;
  authSenha: string;
  privProto: string;
  privSenha: string;
  intervaloSeg: number;
}

function lerConfig(): ConfigServidor {
  return {
    ativo: obterConfig(K.ativo) === '1',
    nome: obterConfig(K.nome) || 'Servidor uptimeX',
    host: obterConfig(K.host),
    porta: Number(obterConfig(K.porta)) || 161,
    versao: obterConfig(K.versao) === 'v3' ? 'v3' : 'v2c',
    comunidade: obterConfig(K.comunidade),
    usuario: obterConfig(K.usuario),
    nivel: obterConfig(K.nivel) || 'authPriv',
    authProto: obterConfig(K.authProto),
    authSenha: obterConfig(K.authSenha),
    privProto: obterConfig(K.privProto),
    privSenha: obterConfig(K.privSenha),
    intervaloSeg: Math.max(10, Number(obterConfig(K.intervalo)) || 30),
  };
}

function temCredencial(c: ConfigServidor): boolean {
  return c.versao === 'v3' ? !!c.usuario.trim() : !!c.comunidade.trim();
}

// obterConfig já devolve os segredos DECIFRADOS (configService trata as chaves
// secretas), então montamos a credencial direto com os valores em claro.
function construirCredencial(c: ConfigServidor): CredencialSnmp {
  if (c.versao === 'v3') {
    return {
      versao: 'v3',
      usuario: c.usuario || null,
      nivel: (c.nivel as NivelSnmpV3) || 'authPriv',
      authProtocolo: c.authProto || null,
      authSenha: c.authSenha || null,
      privProtocolo: c.privProto || null,
      privSenha: c.privSenha || null,
    };
  }
  return { versao: 'v2c', comunidade: c.comunidade };
}

/** Config sem segredos, para a UI (indica só se cada segredo está definido). */
export function configPublicaServidor() {
  const c = lerConfig();
  return {
    ativo: c.ativo,
    nome: c.nome,
    host: c.host,
    porta_snmp: c.porta,
    snmp_versao: c.versao,
    snmp_usuario: c.usuario,
    snmp_nivel: c.nivel,
    snmp_auth_protocolo: c.authProto,
    snmp_priv_protocolo: c.privProto,
    intervalo_polling_seg: c.intervaloSeg,
    comunidade_definida: !!c.comunidade,
    auth_senha_definida: !!c.authSenha,
    priv_senha_definida: !!c.privSenha,
  };
}

let snapshot: ServidorSnapshot | null = null;
let geracao = 0;
let timer: NodeJS.Timeout | null = null;
const trafego = new TrafegoServidor();
let identidadeHost = '';
let coletaEmCurso: Promise<ServidorSnapshot | null> | null = null;
let ultimaValida: ServidorSnapshot | null = null;

export function obterSnapshotServidor(): ServidorSnapshot | null {
  return snapshot;
}

function vazio(c: ConfigServidor, status: string, erro: string | null, at: string | null): ServidorSnapshot {
  return {
    id: 0, nome: c.nome, ip: c.host || null, status, erro,
    cpu_pct: null, cpu_cores: null, memoria_pct: null, memoria_uso_bytes: null, memoria_total_bytes: null,
    disco_pct: null, disco_uso_bytes: null, disco_total_bytes: null,
    sys_uptime_ticks: null, ultima_coleta_at: at, atrasada: at != null, trafego_interfaces: [],
  };
}

export async function coletarServidorAgora(): Promise<ServidorSnapshot | null> {
  if (coletaEmCurso) return coletaEmCurso;
  coletaEmCurso = executarColeta();
  try { return await coletaEmCurso; } finally { coletaEmCurso = null; }
}

async function executarColeta(): Promise<ServidorSnapshot | null> {
  const c = lerConfig();
  const identidade = JSON.stringify(c);
  if (identidade !== identidadeHost) { trafego.limpar(); ultimaValida = null; identidadeHost = identidade; }
  if (!c.ativo) {
    trafego.limpar();
    snapshot = null;
    return null;
  }
  const agora = new Date().toISOString();
  const erroConfig = !c.host.trim() ? 'Informe o IP do servidor SNMP.' : erroCredencialSnmp(construirCredencial(c));
  if (erroConfig) { snapshot = vazio(c, 'erro', erroConfig, agora); return snapshot; }
  const falha = (erro: string) => ultimaValida
    ? { ...ultimaValida, status: 'erro', erro, atrasada: true, trafego_interfaces: [] }
    : vazio(c, 'erro', erro, agora);
  try {
    const r = await coletarSnmp(c.host.trim(), construirCredencial(c), { porta: c.porta, timeoutMs: 4000, retries: 1 });
    // Uma coleta antiga nao pode publicar dados de um host/config ja trocado.
    if (JSON.stringify(lerConfig()) !== identidade) { trafego.limpar(); snapshot = null; return null; }
    if (!r.alcancavel) {
      trafego.limpar();
      snapshot = falha(r.erro === 'Request timed out' ? 'O agente SNMP nao respondeu. Confira as senhas, protocolos e o acesso UDP 161.' : r.erro ?? 'Sem resposta do servidor.');
    } else {
      snapshot = {
        id: 0, nome: c.nome, ip: c.host.trim(), status: 'ok', erro: null,
        cpu_pct: r.recursos.cpuPct, cpu_cores: r.recursos.cpuCores,
        memoria_pct: r.recursos.memoriaPct, memoria_uso_bytes: r.recursos.memoriaUsoBytes, memoria_total_bytes: r.recursos.memoriaTotalBytes,
        disco_pct: r.recursos.discoPct, disco_uso_bytes: r.recursos.discoUsoBytes, disco_total_bytes: r.recursos.discoTotalBytes,
        sys_uptime_ticks: r.sysUptimeTicks, ultima_coleta_at: agora, atrasada: false,
        trafego_interfaces: trafego.atualizar(r, Date.now()),
      };
      ultimaValida = snapshot;
    }
  } catch (e) {
    trafego.limpar();
    snapshot = falha(e instanceof Error ? e.message : 'Falha na coleta.');
  }
  return snapshot;
}

function agendar(g: number) {
  if (g !== geracao) return;
  const intervalo = Math.max(10, lerConfig().intervaloSeg);
  timer = setTimeout(() => void ciclo(g), intervalo * 1000);
}

async function ciclo(g: number) {
  if (g !== geracao) return;
  await coletarServidorAgora().catch(() => {});
  agendar(g);
}

/** (re)inicia o laço de coleta; coletarJa=false só reprograma o próximo ciclo. */
export function iniciarColetaServidor(coletarJa = true) {
  geracao++;
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  const g = geracao;
  if (coletarJa) void ciclo(g);
  else agendar(g);
}

export function reconfigurarServidor() {
  iniciarColetaServidor(false);
}
