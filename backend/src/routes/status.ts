import { Router } from 'express';
import { pool } from '../db/pool';
import { authMiddleware } from '../middleware/auth';
import { obterSnapshotServidor } from '../services/snmp/servidorSistema';
import { trafegoServidorPersistido } from '../services/snmp/trafegoServidorPersistido';

// Status do sistema para a Home: saúde do backend, do banco e do servidor
// (CPU/memória/disco). O servidor vem da coleta configurada em Configurações
// (obterSnapshotServidor); se nada foi configurado, cai no fallback: a última
// coleta SNMP de recursos de qualquer dispositivo. Leitura por staff.
export function criarStatusRouter() {
  const router = Router();
  router.use(authMiddleware);

  router.get('/', async (_req, res) => {
    const inicio = Date.now();
    let db: { ok: boolean; latenciaMs: number | null } = { ok: false, latenciaMs: null };
    try {
      await pool.query('SELECT 1');
      db = { ok: true, latenciaMs: Date.now() - inicio };
    } catch {
      db = { ok: false, latenciaMs: null };
    }

    let servidor: unknown = obterSnapshotServidor();
    if (!servidor) {
      try {
        const [rows]: any = await pool.query(
          `SELECT d.id, d.nome, host(d.ip) AS ip, c.status,
                  c.cpu_pct, c.cpu_cores,
                  c.memoria_pct, c.memoria_uso_bytes, c.memoria_total_bytes,
                  c.disco_pct, c.disco_uso_bytes, c.disco_total_bytes,
                  c.sys_uptime_ticks, c.ultima_coleta_at,
                  (c.ultima_coleta_at IS NULL
                   OR c.ultima_coleta_at < now() - make_interval(secs => d.intervalo_polling_seg * 2.5)) AS atrasada
             FROM snmp_coleta c
             JOIN dispositivos d ON d.id = c.dispositivo_id
            WHERE c.cpu_pct IS NOT NULL OR c.memoria_pct IS NOT NULL OR c.disco_pct IS NOT NULL
            ORDER BY c.ultima_coleta_at DESC NULLS LAST
            LIMIT 1`
        );
        servidor = rows[0] || null;
        if (rows[0]) {
          rows[0].trafego_interfaces = [];
          if (!rows[0].atrasada) {
            try { rows[0].trafego_interfaces = await trafegoServidorPersistido(Number(rows[0].id)); }
            catch { /* Falha de trafego nao deve esconder CPU/memoria/disco. */ }
          }
        }
      } catch {
        servidor = null;
      }
    }

    res.json({
      backend: { ok: true, uptimeSeg: Math.round(process.uptime()) },
      db,
      servidor,
    });
  });

  return router;
}
