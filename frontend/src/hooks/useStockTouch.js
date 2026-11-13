// Estado central de la app: local, insumos, pedidos, conexión y sincronización.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ErrorDeRed } from '../api/client.js';
import {
  colaPendiente, encolarCierre, sincronizar, leerCache, guardarCache,
  cierresRechazados, descartarRechazados,
} from '../offline/cola.js';

const hoyLocal = () => new Date().toLocaleDateString('en-CA');
const CHEQUEO_MS = 15000;

/**
 * problema:
 *   null            → todo bien
 *   'sin-conexion'  → no llegamos al servidor y no hay nada guardado para mostrar
 *   'sin-locales'   → el servidor anda, pero la base no tiene ningún local cargado
 *   'error'         → el servidor respondió con un error inesperado (ver detalleProblema)
 */
export function useStockTouch() {
  const cache = useRef(leerCache()).current;
  const [local, setLocal] = useState(cache?.local ?? null);
  const [insumos, setInsumos] = useState(cache?.insumos ?? []);
  const [pedidos, setPedidos] = useState(cache?.pedidos ?? []);
  const [online, setOnline] = useState(true);
  const [pendientes, setPendientes] = useState(colaPendiente().length);
  const [rechazados, setRechazados] = useState(cierresRechazados());
  const [cargando, setCargando] = useState(!cache);
  const [servidor, setServidor] = useState({ whatsapp: null, ia: null, resetDemo: false });
  const [problema, setProblema] = useState(null);
  const [detalleProblema, setDetalleProblema] = useState(null);

  const refrescar = useCallback(async () => {
    try {
      const salud = await api.salud();
      setServidor({ whatsapp: salud.whatsapp, ia: salud.ia, resetDemo: Boolean(salud.resetDemo) });
      setOnline(true);

      const [primerLocal] = await api.locales();
      if (!primerLocal) {
        setProblema('sin-locales');
        return;
      }
      const [ins, peds] = await Promise.all([api.insumos(primerLocal.id), api.pedidos(primerLocal.id)]);
      setLocal(primerLocal);
      setInsumos(ins);
      setPedidos(peds);
      setProblema(null);
      guardarCache({ local: primerLocal, insumos: ins, pedidos: peds });
    } catch (err) {
      if (err instanceof ErrorDeRed) {
        setOnline(false);
        // Con datos guardados la app sigue usable offline; sin datos, avisamos
        setProblema(leerCache() ? null : 'sin-conexion');
      } else {
        console.error(err);
        setProblema('error');
        setDetalleProblema(err.message);
      }
    } finally {
      setCargando(false);
    }
  }, []);

  const intentarSincronizar = useCallback(async () => {
    if (colaPendiente().length === 0) return;
    const enviados = await sincronizar();
    setPendientes(colaPendiente().length);
    setRechazados(cierresRechazados());
    if (enviados.length) await refrescar();
  }, [refrescar]);

  // Al abrir + cada 15 s revisamos conexión y mandamos lo pendiente
  useEffect(() => {
    refrescar().then(intentarSincronizar);
    const alVolver = () => refrescar().then(intentarSincronizar);
    const alCortarse = () => setOnline(false);
    window.addEventListener('online', alVolver);
    window.addEventListener('offline', alCortarse);
    const timer = setInterval(async () => {
      try {
        await api.salud();
        setOnline(true);
        await intentarSincronizar();
      } catch {
        setOnline(false);
      }
    }, CHEQUEO_MS);
    return () => {
      window.removeEventListener('online', alVolver);
      window.removeEventListener('offline', alCortarse);
      clearInterval(timer);
    };
  }, [refrescar, intentarSincronizar]);

  /**
   * Cierra el turno. Devuelve:
   *  { modo: 'online', pedidos: [...] }   → se guardó en el servidor
   *  { modo: 'offline' }                  → quedó en la tablet, se envía después
   */
  const cerrarTurno = useCallback(
    async (niveles) => {
      const cierre = {
        fecha: hoyLocal(),
        items: Object.entries(niveles).map(([insumoId, nivel]) => ({ insumoId: Number(insumoId), nivel })),
      };
      try {
        const res = await api.cerrarTurno(local.id, cierre);
        setInsumos(res.insumos);
        setOnline(true);
        const peds = await api.pedidos(local.id);
        setPedidos(peds);
        guardarCache({ local, insumos: res.insumos, pedidos: peds });
        return { modo: 'online', pedidos: res.pedidos };
      } catch (err) {
        if (!(err instanceof ErrorDeRed)) throw err;
        encolarCierre(local.id, cierre);
        setPendientes(colaPendiente().length);
        setOnline(false);
        // Mostramos lo que se tocó aunque no haya servidor (el cálculo real llega al sincronizar)
        setInsumos((prev) => prev.map((i) => (niveles[i.id] !== undefined ? { ...i, ultimoNivel: niveles[i.id] } : i)));
        return { modo: 'offline' };
      }
    },
    [local]
  );

  const reponer = useCallback(
    async (insumoId) => {
      await api.reponer(insumoId);
      await refrescar();
    },
    [refrescar]
  );

  const resetDemo = useCallback(async () => {
    await api.resetDemo();
    await refrescar();
  }, [refrescar]);

  const olvidarRechazados = useCallback(() => {
    descartarRechazados();
    setRechazados([]);
  }, []);

  return {
    local, insumos, pedidos, online, pendientes, rechazados, cargando, servidor, problema, detalleProblema,
    cerrarTurno, reponer, resetDemo, refrescar, olvidarRechazados,
  };
}
