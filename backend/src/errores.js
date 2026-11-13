// Errores con código HTTP. El router los convierte en la respuesta correcta:
//   throw new HttpError(404, 'Local inexistente')  →  404 { error: 'Local inexistente' }
// Cualquier otro error (un bug) se responde como 500 sin filtrar detalles internos.
export class HttpError extends Error {
  constructor(status, mensaje) {
    super(mensaje);
    this.status = status;
  }
}

export const pedidoInvalido = (mensaje) => new HttpError(400, mensaje);
export const noEncontrado = (mensaje) => new HttpError(404, mensaje);
