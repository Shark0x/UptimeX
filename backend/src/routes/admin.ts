import { Router } from 'express';
import { pool } from '../db/pool';
import { authMiddleware, requireRole } from '../middleware/auth';
import { telegramConfigurado } from '../services/telegramService';
import { statusChavesMcp } from '../services/mcpKeyService';
import { salvarConfig, obterConfig } from '../services/configService';
import { erroCredencialSnmp } from '../services/snmp/credenciais';
import { validateBody } from '../middleware/validate';
import { servidorSnmpSchema } from '../validation/schemas';
import {
  configPublicaServidor,
  obterSnapshotServidor,
  coletarServidorAgora,
  reconfigurarServidor,
} from '../services/snmp/servidorSistema';

/**
 * Visão geral do sistema pro painel de administração: números da operação +
 * saúde dos serviços. Só admin.
 */
export const adminRouter = Router();

adminRouter.use(authMiddleware, requireRole('admin'));

adminRouter.get('/overview', async (_req, res) => {
  const [[emp]]: any = await pool.query(`SELECT COUNT(*) AS n FROM empresas`);
  const [[usr]]: any = await pool.query(`SELECT COUNT(*) AS n FROM usuarios WHERE ativo = TRUE`);
  const [[lnk]]: any = await pool.query(`SELECT COUNT(*) AS n FROM links_dedicados`);
  const [disp]: any = await pool.query(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN status_atual = 'offline' THEN 1 ELSE 0 END) AS offline,
      SUM(CASE WHEN status_atual = 'online' AND (latencia_ms >= 150 OR perda_pct >= 2) THEN 1 ELSE 0 END) AS degradados,
      SUM(CASE WHEN status_atual = 'online' AND NOT (COALESCE(latencia_ms,0) >= 150 OR COALESCE(perda_pct,0) >= 2) THEN 1 ELSE 0 END) AS online
    FROM dispositivos WHERE ativo = TRUE
  `);
  const d = disp[0] || {};
  const mcp = await statusChavesMcp();

  res.json({
    empresas: Number(emp.n),
    usuarios: Number(usr.n),
    links_dedicados: Number(lnk.n),
    dispositivos: {
      total: Number(d.total) || 0,
      online: Number(d.online) || 0,
      degradados: Number(d.degradados) || 0,
      offline: Number(d.offline) || 0,
    },
    servicos: {
      banco: true, // se respondeu esta query, o banco está ok
      telegram: telegramConfigurado(),
      mcp: mcp.ativas > 0,
    },
    uptime_segundos: Math.round(process.uptime()),
  });
});

// Log de acesso ao site (quem tentou logar, de onde) — visão de segurança
// no nível do sistema, separada do histórico de mudanças por empresa.
adminRouter.get('/acessos', async (req, res) => {
  const limite = Math.min(Number(req.query.limite) || 200, 1000);
  const [rows] = await pool.query(
    `SELECT id, usuario, acao, ip_origem, pais, regiao, cidade, "timestamp"
     FROM auditoria WHERE acao IN ('login', 'login_falhou')
     ORDER BY "timestamp" DESC LIMIT ?`,
    [limite]
  );
  res.json(rows);
});

// --- SNMP do servidor que roda o uptimeX (alimenta a "Saúde do sistema" na Home) ---

adminRouter.get('/servidor-snmp', async (_req, res) => {
  res.json({ config: configPublicaServidor(), servidor: obterSnapshotServidor() });
});

adminRouter.put('/servidor-snmp', validateBody(servidorSnmpSchema), async (req, res) => {
  const b = req.body || {};
  const versao = b.snmp_versao === 'v3' ? 'v3' : 'v2c';
  const porta = Number(b.porta_snmp) || 161;
  const intervalo = Math.max(10, Number(b.intervalo_polling_seg) || 30);
  const ativo = !!b.ativo;
  const host = String(b.host || '').trim();
  if (ativo && !host) return res.status(400).json({ erro: 'Informe o host/IP do servidor.' });
  if (porta < 1 || porta > 65535) return res.status(400).json({ erro: 'Porta SNMP inválida.' });
  const erroCredencial = erroCredencialSnmp({
    versao,
    comunidade: b.comunidade?.trim() || obterConfig('srv_comunidade'),
    usuario: b.snmp_usuario,
    nivel: b.snmp_nivel || 'authPriv',
    authSenha: b.snmp_auth_senha?.trim() || obterConfig('srv_auth_senha'),
    privSenha: b.snmp_priv_senha?.trim() || obterConfig('srv_priv_senha'),
  });
  if (ativo && erroCredencial) return res.status(400).json({ erro: erroCredencial });

  const entradas: Record<string, string> = {
    srv_ativo: ativo ? '1' : '0',
    srv_nome: String(b.nome || '').trim() || 'Servidor uptimeX',
    srv_host: host,
    srv_porta: String(porta),
    srv_versao: versao,
    srv_usuario: String(b.snmp_usuario || '').trim(),
    srv_nivel: String(b.snmp_nivel || 'authPriv'),
    srv_auth_protocolo: String(b.snmp_auth_protocolo || '').trim(),
    srv_priv_protocolo: String(b.snmp_priv_protocolo || '').trim(),
    srv_intervalo: String(intervalo),
  };
  // Segredos: só sobrescreve quando um novo valor não-vazio é enviado (campo em
  // branco = manter o que já está salvo).
  if (typeof b.comunidade === 'string' && b.comunidade.trim()) entradas.srv_comunidade = b.comunidade.trim();
  if (typeof b.snmp_auth_senha === 'string' && b.snmp_auth_senha.trim()) entradas.srv_auth_senha = b.snmp_auth_senha.trim();
  if (typeof b.snmp_priv_senha === 'string' && b.snmp_priv_senha.trim()) entradas.srv_priv_senha = b.snmp_priv_senha.trim();

  await salvarConfig(entradas);
  const servidor = await coletarServidorAgora();
  reconfigurarServidor();
  res.json({ ok: true, config: configPublicaServidor(), servidor });
});

adminRouter.post('/servidor-snmp/coletar', async (_req, res) => {
  const servidor = await coletarServidorAgora();
  res.json({ ok: true, servidor });
});
