import { pool } from '../../db/pool';
import type { InterfaceTrafegoServidor } from './trafegoServidor';

/** Reusa as series do dispositivo mostrado no fallback de /status, sob RLS. */
export async function trafegoServidorPersistido(dispositivoId: number): Promise<InterfaceTrafegoServidor[]> {
  const [rows]: any = await pool.query(
    `SELECT i.if_index, COALESCE(NULLIF(i.if_name, ''), i.if_descr, 'Interface ' || i.if_index) AS nome,
            i.if_type AS tipo, i.in_bps AS entrada_bps, i.out_bps AS saida_bps,
            COALESCE(h.historico, '[]'::json) AS historico
       FROM (SELECT * FROM snmp_interfaces WHERE dispositivo_id = ? AND visivel = true
               AND oper_status = 1 AND (if_type IS NULL OR if_type <> 24)
             ORDER BY CASE WHEN if_type = 6 THEN 0 ELSE 1 END, if_index LIMIT 32) i
       LEFT JOIN LATERAL (
         SELECT json_agg(json_build_object(
           'timestamp', EXTRACT(EPOCH FROM a."timestamp" AT TIME ZONE current_setting('TimeZone')) * 1000,
           'entrada_bps', a.in_bps, 'saida_bps', a.out_bps) ORDER BY a."timestamp") AS historico
         FROM (SELECT "timestamp", in_bps, out_bps FROM snmp_interface_amostras
                WHERE dispositivo_id = i.dispositivo_id AND if_index = i.if_index
                ORDER BY "timestamp" DESC LIMIT 30) a
       ) h ON true
      ORDER BY CASE WHEN i.if_type = 6 THEN 0 ELSE 1 END, i.if_index`,
    [dispositivoId]
  );
  return rows;
}
