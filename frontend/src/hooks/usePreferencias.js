// Preferencias de usuario persistidas (tema oscuro/claro/auto, escala táctil, animaciones, háptica y PWA install).
import { useCallback, useEffect, useState } from 'react';

const CLAVE_PREFS = 'stocktouch:preferencias';
const DEFECTO = {
  tema: 'oscuro',       // 'oscuro' | 'claro' | 'auto'
  escala: 'normal',     // 'compacto' | 'normal' | 'grande'
  animaciones: true,
  haptica: true,
};

function leerPrefs() {
  try {
    return { ...DEFECTO, ...JSON.parse(localStorage.getItem(CLAVE_PREFS) || '{}') };
  } catch {
    return DEFECTO;
  }
}

function resolverTema(tema) {
  if (tema !== 'auto') return tema;
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches) {
    return 'claro';
  }
  return 'oscuro';
}

export function usePreferencias() {
  const [prefs, setPrefs] = useState(leerPrefs);
  const [eventoInstall, setEventoInstall] = useState(null);
  const [esStandalone, setEsStandalone] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia?.('(display-mode: standalone)').matches || window.navigator?.standalone === true
      : false
  );

  const esIOS =
    typeof navigator !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;

  // Aplica tema, escala y animaciones sobre <html> y actualiza theme-color para Android/iOS
  useEffect(() => {
    const aplicar = () => {
      const temaReal = resolverTema(prefs.tema);
      const html = document.documentElement;
      html.dataset.tema = temaReal;
      html.dataset.escala = prefs.escala;
      html.dataset.animaciones = prefs.animaciones ? 'si' : 'no';

      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', temaReal === 'claro' ? '#f6f3ee' : '#0f1014');
    };
    aplicar();

    try {
      localStorage.setItem(CLAVE_PREFS, JSON.stringify(prefs));
    } catch {
      /* noop */
    }

    if (prefs.tema !== 'auto') return;
    const mq = window.matchMedia?.('(prefers-color-scheme: light)');
    mq?.addEventListener?.('change', aplicar);
    return () => mq?.removeEventListener?.('change', aplicar);
  }, [prefs]);

  // Captura el evento nativo de instalación PWA (Android / Chrome / Edge)
  useEffect(() => {
    const onPrompt = (e) => {
      e.preventDefault();
      setEventoInstall(e);
    };
    const onInstalled = () => {
      setEventoInstall(null);
      setEsStandalone(true);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const actualizar = useCallback((parcial) => {
    setPrefs((prev) => ({ ...prev, ...parcial }));
  }, []);

  const vibrar = useCallback(
    (ms = 12) => {
      if (prefs.haptica && typeof navigator !== 'undefined' && navigator.vibrate) {
        try {
          navigator.vibrate(ms);
        } catch {
          /* noop */
        }
      }
    },
    [prefs.haptica]
  );

  const instalarApp = useCallback(async () => {
    if (!eventoInstall) return false;
    eventoInstall.prompt();
    const res = await eventoInstall.userChoice;
    if (res.outcome === 'accepted') setEventoInstall(null);
    return res.outcome === 'accepted';
  }, [eventoInstall]);

  return {
    prefs,
    actualizar,
    vibrar,
    puedeInstalar: Boolean(eventoInstall),
    instalarApp,
    esIOS,
    esStandalone,
  };
}
