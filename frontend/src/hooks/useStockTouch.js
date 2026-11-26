// Estado central comercial: multi-sucursal, insumos, KPIs, pedidos, proveedores,
// arqueos persistentes, offline-first y sesión de encargado por PIN en servidor.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ErrorDeRed, guardarToken } from '../api/client.js';
import {
  totalPendientes, encolarCierre, encolarReposicion, sincronizar, leerCache, guardarCache,
  cierresRechazados, descartarRechazados,
} from '../offline/cola.js';

const hoyLocal = () => new Date().toLocaleDateString('en-CA');
const CHEQUEO_MS = 15000;
const CLAVE_BLOQUEO = 'stocktouch:modo-cajero';
const CLAVE_LOCAL_ID = 'stocktouch:local-id';

function leerLocal(clave, defecto) {
  try {
    return localStorage.getItem(clave) ?? defecto;
  } catch {
    return defecto;
  }
}

export function useStockTouch() {
  const cache = useRef(leerCache()).current;
  const [tienda, setTienda] = useState(cache?.tienda ?? null);
  const [autenticado, setAutenticado] = useState(Boolean(cache?.autenticado));
  const [cuotaIA, setCuotaIA] = useState(cache?.cuotaIA ?? null);
  const [catalogoBilling, setCatalogoBilling] = useState(cache?.catalogoBilling ?? null);
  const [compras, setCompras] = useState(cache?.compras ?? []);
  const [locales, setLocales] = useState(cache?.locales ?? (cache?.local ? [cache.local] : []));
  const [localIdActivo, setLocalIdActivo] = useState(() => {
    const guardado = Number(leerLocal(CLAVE_LOCAL_ID, ''));
    return Number.isInteger(guardado) && guardado > 0 ? guardado : cache?.local?.id ?? null;
  });
  const [local, setLocal] = useState(cache?.local ?? null);
  const [insumos, setInsumos] = useState(cache?.insumos ?? []);
  const [resumen, setResumen] = useState(cache?.resumen ?? null);
  const [pedidos, setPedidos] = useState(cache?.pedidos ?? []);
  const [proveedores, setProveedores] = useState(cache?.proveedores ?? []);
  const [cierres, setCierres] = useState(cache?.cierres ?? []);
  const [arqueos, setArqueos] = useState(cache?.arqueos ?? []);
  const [auditoria, setAuditoria] = useState(cache?.auditoria ?? []);
  const [online, setOnline] = useState(true);
  const [pendientes, setPendientes] = useState(totalPendientes());
  const [rechazados, setRechazados] = useState(cierresRechazados());
  const [cargando, setCargando] = useState(!cache);
  const [servidor, setServidor] = useState({ whatsapp: null, ia: null, resetDemo: false, authEstricta: false });
  const [problema, setProblema] = useState(null);
  const [detalleProblema, setDetalleProblema] = useState(null);
  const [toast, setToast] = useState(null);
  const [modoCajero, setModoCajero] = useState(() => leerLocal(CLAVE_BLOQUEO, 'false') === 'true');
  const toastTimer = useRef(null);

  const notificar = useCallback((mensaje, tipo = 'ok') => {
    clearTimeout(toastTimer.current);
    setToast({ mensaje, tipo });
    toastTimer.current = setTimeout(() => setToast(null), 3600);
  }, []);

  const persistirCache = useCallback(
    (parcial) => {
      guardarCache({
        locales: parcial.locales ?? locales,
        local: parcial.local ?? local,
        insumos: parcial.insumos ?? insumos,
        resumen: parcial.resumen ?? resumen,
        pedidos: parcial.pedidos ?? pedidos,
        proveedores: parcial.proveedores ?? proveedores,
        cierres: parcial.cierres ?? cierres,
        arqueos: parcial.arqueos ?? arqueos,
        auditoria: parcial.auditoria ?? auditoria,
      });
    },
    [locales, local, insumos, resumen, pedidos, proveedores, cierres, arqueos, auditoria]
  );

  // Carga unificada en 1 solo request HTTP (bootstrap) con compresión gzip
  const refrescar = useCallback(
    async (overrideLocalId) => {
      try {
        const buscado = overrideLocalId ?? localIdActivo;
        const data = await api.bootstrap(buscado);
        const salud = data.salud;
        setServidor({
          whatsapp: salud.whatsapp,
          ia: salud.ia,
          resetDemo: Boolean(salud.resetDemo),
          authEstricta: Boolean(salud.authEstricta),
        });
        setOnline(true);

        setTienda(data.tienda ?? null);
        setAutenticado(Boolean(data.autenticado));
        setCuotaIA(data.cuotaIA ?? null);
        setCatalogoBilling(data.catalogoBilling ?? null);
        setCompras(data.compras ?? []);

        if (!data.local) {
          setLocales([]);
          setLocal(null);
          setInsumos([]);
          setProblema('sin-locales');
          return;
        }

        setLocales(data.locales);
        setLocal(data.local);
        setLocalIdActivo(data.local.id);
        setInsumos(data.insumos);
        setResumen(data.resumen);
        setPedidos(data.pedidos);
        setProveedores(data.proveedores);
        setCierres(data.cierres);
        setArqueos(data.arqueos);
        setAuditoria(data.auditoria ?? []);
        setProblema(null);
        try {
          localStorage.setItem(CLAVE_LOCAL_ID, String(data.local.id));
        } catch {
          /* noop */
        }
        guardarCache({
          tienda: data.tienda ?? null,
          autenticado: Boolean(data.autenticado),
          cuotaIA: data.cuotaIA ?? null,
          catalogoBilling: data.catalogoBilling ?? null,
          compras: data.compras ?? [],
          locales: data.locales,
          local: data.local,
          insumos: data.insumos,
          resumen: data.resumen,
          pedidos: data.pedidos,
          proveedores: data.proveedores,
          cierres: data.cierres,
          arqueos: data.arqueos,
          auditoria: data.auditoria ?? [],
        });
      } catch (err) {
        if (err instanceof ErrorDeRed) {
          setOnline(false);
          setProblema(leerCache() ? null : 'sin-conexion');
        } else {
          console.error(err);
          setProblema('error');
          setDetalleProblema(err.message);
        }
      } finally {
        setCargando(false);
      }
    },
    [localIdActivo]
  );

  const seleccionarLocal = useCallback(
    async (id) => {
      const numId = Number(id);
      setLocalIdActivo(numId);
      try {
        localStorage.setItem(CLAVE_LOCAL_ID, String(numId));
        sessionStorage.removeItem('stocktouch:borrador-cierre');
      } catch {
        /* noop */
      }
      await refrescar(numId);
      notificar('🏪 Sucursal cambiada');
    },
    [refrescar, notificar]
  );

  const intentarSincronizar = useCallback(async () => {
    if (totalPendientes() === 0) return;
    const enviados = await sincronizar();
    setPendientes(totalPendientes());
    setRechazados(cierresRechazados());
    if (enviados.length) {
      await refrescar();
      notificar(`✓ Se sincronizaron ${enviados.length} ${enviados.length === 1 ? 'registro pendiente' : 'registros pendientes'}`);
    }
  }, [refrescar, notificar]);

  useEffect(() => {
    refrescar().then(intentarSincronizar);
    const alVolver = () => refrescar().then(intentarSincronizar);
    const alCortarse = () => setOnline(false);
    const alVisibilidad = () => {
      if (document.visibilityState === 'visible') refrescar().then(intentarSincronizar);
    };
    window.addEventListener('online', alVolver);
    window.addEventListener('offline', alCortarse);
    document.addEventListener('visibilitychange', alVisibilidad);
    const timer = setInterval(async () => {
      // Ahorra batería y red en tablets cuando la app está en segundo plano
      if (document.visibilityState === 'hidden') return;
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
      document.removeEventListener('visibilitychange', alVisibilidad);
      clearInterval(timer);
      clearTimeout(toastTimer.current);
    };
  }, [refrescar, intentarSincronizar]);

  const cerrarTurno = useCallback(
    async (niveles, { turno = 'noche', responsable = '' } = {}) => {
      if (!local) throw new Error('No hay ningún local cargado');
      const cierre = {
        fecha: hoyLocal(),
        turno,
        responsable,
        items: Object.entries(niveles).map(([insumoId, nivel]) => ({ insumoId: Number(insumoId), nivel })),
      };
      try {
        const res = await api.cerrarTurno(local.id, cierre);
        await refrescar(local.id);
        return { modo: 'online', pedidos: res.pedidos };
      } catch (err) {
        if (!(err instanceof ErrorDeRed)) throw err;
        encolarCierre(local.id, cierre);
        setPendientes(totalPendientes());
        setOnline(false);
        setInsumos((prev) => {
          const actualizados = prev.map((i) =>
            niveles[i.id] !== undefined ? { ...i, ultimoNivel: niveles[i.id] } : i
          );
          persistirCache({ insumos: actualizados });
          return actualizados;
        });
        return { modo: 'offline' };
      }
    },
    [local, refrescar, persistirCache]
  );

  const reponer = useCallback(
    async (insumoId, cantidad) => {
      const objetivo = insumos.find((i) => i.id === insumoId);
      const body = cantidad !== undefined ? { cantidad } : {};
      try {
        const res = await api.reponer(insumoId, body);
        await refrescar();
        notificar(`✓ Stock repuesto: +${res.cantidad} ${objetivo?.unidad ?? ''} de ${objetivo?.nombre ?? 'insumo'}`);
      } catch (err) {
        if (!(err instanceof ErrorDeRed)) throw err;
        const cantEfectiva = cantidad ?? objetivo?.cantidadPedido ?? 0;
        encolarReposicion(insumoId, { fecha: hoyLocal(), insumoNombre: objetivo?.nombre, cantidad });
        setPendientes(totalPendientes());
        setOnline(false);
        setInsumos((prev) => {
          const actualizados = prev.map((i) =>
            i.id === insumoId
              ? { ...i, pedidoPendiente: false, pedidoEstado: null, stockActual: (i.stockActual ?? 0) + cantEfectiva }
              : i
          );
          persistirCache({ insumos: actualizados });
          return actualizados;
        });
        notificar('☁ Reposición guardada en la tablet (se envía al volver el wifi)', 'aviso');
      }
    },
    [refrescar, insumos, notificar, persistirCache]
  );

  const pedirManual = useCallback(
    async (insumoId) => {
      const res = await api.pedirManual(insumoId);
      await refrescar();
      if (res.estado === 'error') notificar(`⚠️ No se pudo enviar el pedido: ${res.detalle}`, 'error');
      else notificar(`📲 Pedido de ${res.insumo} enviado a ${res.proveedor}`);
      return res;
    },
    [refrescar, notificar]
  );

  const reintentarPedido = useCallback(
    async (pedidoId) => {
      const res = await api.reintentarPedido(pedidoId);
      await refrescar();
      if (res.estado === 'error') notificar(`⚠️ Falló el reintento: ${res.detalle}`, 'error');
      else notificar(`✓ Pedido de ${res.insumo} reenviado`);
      return res;
    },
    [refrescar, notificar]
  );

  const confirmarPedido = useCallback(
    async (pedidoId, respuesta) => {
      await api.confirmarPedido(pedidoId, respuesta);
      await refrescar();
      notificar('✅ Pedido marcado como confirmado por el proveedor');
    },
    [refrescar, notificar]
  );

  const guardarArqueo = useCallback(
    async (datos) => {
      if (!local) throw new Error('No hay local cargado');
      await api.guardarArqueo(local.id, datos);
      await refrescar();
      notificar('💾 Arqueo guardado en el historial');
    },
    [local, refrescar, notificar]
  );

  const guardarInsumo = useCallback(
    async (id, datos) => {
      if (!local) throw new Error('No hay local');
      if (id) await api.actualizarInsumo(id, datos);
      else await api.crearInsumo(local.id, datos);
      await refrescar();
      notificar(id ? '✓ Insumo actualizado' : '✓ Insumo agregado');
    },
    [local, refrescar, notificar]
  );

  const borrarInsumo = useCallback(
    async (id) => {
      await api.eliminarInsumo(id);
      await refrescar();
      notificar('✓ Insumo eliminado');
    },
    [refrescar, notificar]
  );

  const guardarProveedor = useCallback(
    async (id, datos) => {
      if (id) await api.actualizarProveedor(id, datos);
      else await api.crearProveedor(datos);
      await refrescar();
      notificar(id ? '✓ Proveedor actualizado' : '✓ Proveedor agregado');
    },
    [refrescar, notificar]
  );

  const borrarProveedor = useCallback(
    async (id) => {
      await api.eliminarProveedor(id);
      await refrescar();
      notificar('✓ Proveedor eliminado');
    },
    [refrescar, notificar]
  );

  const guardarLocal = useCallback(
    async (id, datos) => {
      if (id) {
        await api.actualizarLocal(id, datos);
        await refrescar(id);
        notificar('✓ Sucursal actualizada');
      } else {
        const nuevo = await api.crearLocal(datos);
        await refrescar(nuevo.id);
        notificar(`🏪 Sucursal "${nuevo.nombre}" creada`);
      }
    },
    [refrescar, notificar]
  );

  const exportarCsv = useCallback(
    async (tipo) => {
      if (!local) return;
      try {
        await api.descargarCsv(local.id, tipo);
        notificar(`📥 Reporte CSV de ${tipo} descargado`);
      } catch (err) {
        notificar(`⚠️ ${err.message}`, 'error');
      }
    },
    [local, notificar]
  );

  const descargarBackup = useCallback(async () => {
    try {
      await api.descargarBackup();
      notificar('💾 Respaldo completo JSON descargado');
    } catch (err) {
      notificar(`⚠️ ${err.message}`, 'error');
    }
  }, [notificar]);

  const resetDemo = useCallback(async () => {
    const res = await api.resetDemo();
    try {
      sessionStorage.removeItem('stocktouch:borrador-cierre');
    } catch {
      /* noop */
    }
    await refrescar(res.localId);
    notificar('⟲ Datos de demo restaurados');
  }, [refrescar, notificar]);

  const olvidarRechazados = useCallback(() => {
    descartarRechazados();
    setRechazados([]);
  }, []);

  const bloquearCajero = useCallback(() => {
    setModoCajero(true);
    guardarToken(null);
    try {
      localStorage.setItem(CLAVE_BLOQUEO, 'true');
    } catch {
      /* noop */
    }
    notificar('🔒 Modo cajero activado (solo Cierre)');
  }, [notificar]);

  const validarYDesbloquearPin = useCallback(
    async (pinIngresado) => {
      if (!local) throw new Error('Sin local');
      const res = await api.loginPin(local.id, pinIngresado);
      guardarToken(res.token);
      setModoCajero(false);
      try {
        localStorage.setItem(CLAVE_BLOQUEO, 'false');
      } catch {
        /* noop */
      }
      notificar('🔓 Modo encargado desbloqueado');
      return true;
    },
    [local, notificar]
  );

  const cambiarPin = useCallback(
    async (pinNuevo) => {
      if (!local) throw new Error('Sin local');
      await api.cambiarPin(local.id, { pinNuevo });
      notificar('✓ PIN de encargado actualizado en el servidor');
    },
    [local, notificar]
  );

  const iniciarSesionTienda = useCallback(
    async ({ email, password }) => {
      const res = await api.loginTienda({ email, password });
      guardarToken(res.token);
      setModoCajero(false);
      try {
        localStorage.setItem(CLAVE_BLOQUEO, 'false');
        sessionStorage.removeItem('stocktouch:borrador-cierre');
      } catch {
        /* noop */
      }
      await refrescar(res.localId);
      notificar(`🏪 Bienvenido, ${res.tienda.nombreComercial}`);
      return res;
    },
    [refrescar, notificar]
  );

  const registrarTienda = useCallback(
    async (datos) => {
      const res = await api.registroTienda(datos);
      guardarToken(res.token);
      setModoCajero(false);
      try {
        localStorage.setItem(CLAVE_BLOQUEO, 'false');
        sessionStorage.removeItem('stocktouch:borrador-cierre');
      } catch {
        /* noop */
      }
      await refrescar(res.localId);
      notificar(`🎉 Tienda "${res.tienda.nombreComercial}" creada con 3 créditos IA de bienvenida`);
      return res;
    },
    [refrescar, notificar]
  );

  const cerrarSesionTienda = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      /* noop */
    }
    guardarToken(null);
    await refrescar(null);
    notificar('👋 Sesión de tienda cerrada');
  }, [refrescar, notificar]);

  const comprarPackOPlan = useCallback(
    async (payload) => {
      const res = await api.comprarBilling(payload);
      setCuotaIA(res.cuota);
      await refrescar();
      notificar(`✓ ${res.compra.descripcion} acreditado`);
      return res;
    },
    [refrescar, notificar]
  );

  return {
    tienda, autenticado, cuotaIA, setCuotaIA, catalogoBilling, compras,
    locales, local, seleccionarLocal,
    insumos, resumen, pedidos, proveedores, cierres, arqueos, auditoria,
    online, pendientes, rechazados, cargando,
    servidor, problema, detalleProblema, toast, cerrarToast: () => setToast(null), notificar,
    modoCajero, bloquearCajero, validarYDesbloquearPin, cambiarPin,
    iniciarSesionTienda, registrarTienda, cerrarSesionTienda, comprarPackOPlan,
    cerrarTurno, reponer, pedirManual, reintentarPedido, confirmarPedido,
    guardarArqueo, guardarInsumo, borrarInsumo, guardarProveedor, borrarProveedor,
    guardarLocal, exportarCsv, descargarBackup, resetDemo, refrescar, olvidarRechazados,
  };
}
