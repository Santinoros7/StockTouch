// Aviso flotante no bloqueante (ej: "✓ Pedido enviado", "✓ Stock repuesto").
export default function Toast({ toast, onCerrar }) {
  if (!toast) return null;
  return (
    <div className={`toast toast--${toast.tipo ?? 'ok'}`} role="status" aria-live="polite" onClick={onCerrar}>
      <span>{toast.mensaje}</span>
    </div>
  );
}
