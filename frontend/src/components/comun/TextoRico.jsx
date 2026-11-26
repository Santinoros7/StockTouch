// Renderizador elegante y seguro (sin dependencias ni dangerouslySetInnerHTML)
// Convierte Markdown de la IA en tipografía limpia: cero símbolos *, **, # o ` sueltos.
import { Fragment } from 'react';

/** Formatea inline: **negrita**, *cursiva* y `código` sin dejar asteriscos visibles. */
function renderInline(texto) {
  const limpio = String(texto ?? '');
  // Tokens: **negrita**, `código`, *cursiva*
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g;
  const partes = limpio.split(regex);

  return partes.map((parte, idx) => {
    if (!parte) return null;
    if (parte.startsWith('**') && parte.endsWith('**') && parte.length > 4) {
      return <strong key={idx} className="rico__bold">{parte.slice(2, -2)}</strong>;
    }
    if (parte.startsWith('`') && parte.endsWith('`') && parte.length > 2) {
      return <code key={idx} className="rico__code">{parte.slice(1, -1)}</code>;
    }
    if (parte.startsWith('*') && parte.endsWith('*') && parte.length > 2) {
      return <em key={idx}>{parte.slice(1, -1)}</em>;
    }
    // Elimina posibles asteriscos huérfanos residuales
    return <Fragment key={idx}>{parte.replace(/\*{2,}/g, '')}</Fragment>;
  });
}

export default function TextoRico({ texto }) {
  if (!texto) return null;
  const lineas = String(texto).replace(/\r\n/g, '\n').split('\n');
  const bloques = [];
  let listaActual = null; // { tipo: 'ul'|'ol', items: [] }

  const cerrarLista = () => {
    if (listaActual) {
      bloques.push(listaActual);
      listaActual = null;
    }
  };

  for (const lineaCruda of lineas) {
    const linea = lineaCruda.trim();
    if (!linea) {
      cerrarLista();
      continue;
    }

    // Separador horizontal (--- o ***)
    if (/^[-*_]{3,}$/.test(linea)) {
      cerrarLista();
      bloques.push({ tipo: 'hr' });
      continue;
    }

    // Encabezados (#, ##, ###)
    const matchH = linea.match(/^#{1,4}\s+(.+)$/);
    if (matchH) {
      cerrarLista();
      bloques.push({ tipo: 'h', contenido: matchH[1].replace(/\*\*/g, '') });
      continue;
    }

    // Lista con viñetas (*, -, •)
    const matchUl = linea.match(/^(?:[-*•])\s+(.+)$/);
    if (matchUl) {
      if (!listaActual || listaActual.tipo !== 'ul') {
        cerrarLista();
        listaActual = { tipo: 'ul', items: [] };
      }
      listaActual.items.push(matchUl[1]);
      continue;
    }

    // Lista numerada (1. o 1))
    const matchOl = linea.match(/^\d+[.)]\s+(.+)$/);
    if (matchOl) {
      if (!listaActual || listaActual.tipo !== 'ol') {
        cerrarLista();
        listaActual = { tipo: 'ol', items: [] };
      }
      listaActual.items.push(matchOl[1]);
      continue;
    }

    // Título corto en negrita pura en su propia línea (ej: **Propuesta: Combo...**)
    const matchSubtitulo = linea.match(/^\*\*([^*]{3,90})\*\*:?$/);
    if (matchSubtitulo) {
      cerrarLista();
      bloques.push({ tipo: 'h', contenido: matchSubtitulo[1] });
      continue;
    }

    cerrarLista();
    bloques.push({ tipo: 'p', contenido: linea });
  }
  cerrarLista();

  return (
    <div className="texto-rico">
      {bloques.map((b, i) => {
        if (b.tipo === 'hr') return <hr key={i} className="rico__hr" />;
        if (b.tipo === 'h') return <h4 key={i} className="rico__titulo">{renderInline(b.contenido)}</h4>;
        if (b.tipo === 'ul') {
          return (
            <ul key={i} className="rico__lista">
              {b.items.map((item, j) => (
                <li key={j}>{renderInline(item)}</li>
              ))}
            </ul>
          );
        }
        if (b.tipo === 'ol') {
          return (
            <ol key={i} className="rico__lista rico__lista--num">
              {b.items.map((item, j) => (
                <li key={j}>{renderInline(item)}</li>
              ))}
            </ol>
          );
        }
        return <p key={i} className="rico__p">{renderInline(b.contenido)}</p>;
      })}
    </div>
  );
}
