// Revisar un memo CPT I que hizo otra persona, antes de firmarlo (idea 1 de la revisión general). Recibe el texto del
// Word o del PDF y devuelve lo que leyó y los hallazgos. Solo señala: nunca corrige ni decide. Funciones puras.
// nivel: 'rojo' (no cuadra), 'amarillo' (confírmalo) o 'texto' (redacción); y lo que sí cuadra, aparte.
import { leerCodigoCPTI } from './memo-bt.js';
import { diasEntre } from './trabajo.js';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const sinTildes = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const mesN = m => { const i = MESES.indexOf(sinTildes(m).toLowerCase().replace('setiembre', 'septiembre')); return i < 0 ? 0 : i + 1; };
const iso = (d, m, a) => (m ? `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : '');
const n = s => Number(String(s).replace(/,/g, ''));
const solo = s => sinTildes(s).toUpperCase().replace(/[^A-Z0-9]/g, '');
const fmt = f => (f ? f.split('-').reverse().join('/') : '');
const pct = v => `${Number(v).toFixed(2)} %`;
const unicos = l => [...new Set(l)];
const frase = (t, i, largo = 0) => { const a = Math.max(0, i - 45); const b = Math.min(t.length, i + largo + 45); return `${a ? '…' : ''}${t.slice(a, b).trim()}${b < t.length ? '…' : ''}`; };

// Texto en una sola línea; el guion que quedó al final del renglón se une con lo que sigue (AL122-\n13.2KV)
export function limpiarTexto(texto) {
  return String(texto || '').replace(/[\u00a0\u2007\u202f]/g, ' ').replace(/[\u2010-\u2012\u2212]/g, '-').replace(/-\s*\n\s*/g, '-').replace(/\s+/g, ' ').trim();
}

// Lo que dice el memo. La portada es hasta "Atentamente" (lo demás son los anexos)
export function leerMemo(texto) {
  const t = limpiarTexto(texto); const corte = t.search(/\bAtentamente\b/i); const portada = corte > 0 ? t.slice(0, corte) : t.slice(0, 5000);
  const uno = (re, s = portada) => { const m = re.exec(s); return m ? (m[1] || m[2] || '').trim() : ''; };
  const fecha = /(\d{1,2}) de ([a-záéíóú]+) del? (?:año )?(20\d{2})/i.exec(portada); const lim = /m[aá]s tardar(?: con fecha| el)?:?\s*(\d{1,2})\s*(?:\/|-| de )\s*([a-záéíóú]+|\d{1,2})\s*(?:\/|-| del? )\s*(20\d{2})/i.exec(t);
  const cpti = /CPT\s*I?\s*-\s*(\d{1,4})\s*-\s*(20\d{2})/i.exec(portada);
  const apertura = portada.split(/\bResumen\b/i)[0]; const resumen = portada.slice(apertura.length).split(/Para (?:solventar|mitigar|corregir|resolver)|Se adjunta/i)[0];
  const recomendaciones = (/Para (?:solventar|mitigar|corregir|resolver)[^:]*?se (?:sugiere|recomienda)\w*\s*:?([\s\S]*?)(?:Se adjunta|Ejecutado por|Dichos trabajos|$)/i.exec(portada) || /se sugiere\w*\s*:([\s\S]*?)(?:Se adjunta|Ejecutado por|Dichos trabajos|$)/i.exec(portada) || [])[1] || '';
  const cierre = /INFORME DE CIERRE|Trabajos de mejora/i.test(portada);
  // Tablas de resultados: totales, inválidos, válidos, FT y FebNoPer
  const tablas = [...t.matchAll(/(\d{2,5}) (\d{1,5}) (\d{2,5}) (\d{1,5}) (\d{1,3}(?:\.\d+)?) ?%/g)].map(m => ({ total: n(m[1]), invalidos: n(m[2]), validos: n(m[3]), ft: n(m[4]), feb: n(m[5]) })).filter(x => x.total - x.invalidos === x.validos && x.ft <= x.validos);
  // Carga: kVA de la unidad, demanda máxima y a qué porcentaje dice que opera
  const cargas = [...portada.matchAll(/unidad de (\d+(?:\.\d+)?) ?KVA((?:(?!unidad de)[\s\S]){0,420}?)operando (?:aproximadamente )?(?:a|al) (?:un )?(\d+(?:\.\d+)?) ?%/gi)].map(m => {
    const max = /m[aá]xima (?:de|total de|registrada de) (\d+(?:\.\d+)?) ?KVA/i.exec(m[2]); const ds = [...portada.slice(0, m.index).matchAll(/DS\s?\d{4,7}/gi)].pop();
    return { ds: ds ? ds[0].replace(/\s/g, '').toUpperCase() : '', kva: n(m[1]), max: max ? n(max[1]) : null, pct: n(m[3]), en: m.index };
  });
  return {
    texto: t, portada, apertura, resumen, recomendaciones, cierre,
    caso: uno(/((?:CR|DA|DF|RE)\s?\d[1-9OND]20\d{2}\d{3})(?!\d)/i, t).replace(/\s/g, '').toUpperCase(),
    codigo: cpti ? `CPT I-${cpti[1].padStart(3, '0')}-${cpti[2]}` : '', anio: cpti ? Number(cpti[2]) : null,
    fecha: fecha ? iso(fecha[1], mesN(fecha[2]), fecha[3]) : '', limite: lim ? iso(lim[1], /^\d/.test(lim[2]) ? Number(lim[2]) : mesN(lim[2]), lim[3]) : '',
    asunto: uno(/Asunto:?\s*(.+?)\s+(?:CR|DA|DF|RE)\d|Asunto:?\s*(.+?)\s+(?:Fecha|En atenci|Se atendi)/i),
    nc: uno(/contrato\s*(?:NC)?\s*:?\s*(\d{6,10})|\bcon NC\s?(\d{6,10})/i), medidor: uno(/medidor\s*:?\s*([A-Z]?\d{4,}[\w-]*)/i),
    nombre: uno(/corresponde a (.+?),? con (?:n[uú]mero|NC)/i), ds: uno(/c[oó]digo\s*:?\s*(DS\s?\d{4,7})/i).replace(/\s/g, '').toUpperCase(), alimentador: uno(/alimentado por\s*(?:el\s*)?(AL\s?\d{2,4}[\w.-]*(?: ?KV)?)/i),
    condicion: /result[oó] (fuera|dentro) de tolerancia/i.exec(apertura)?.[1]?.toLowerCase() || '',
    todosNC: unicos([...t.matchAll(/\bNC\s?:?\s?(\d{6,10})\b/gi)].map(m => m[1])), todosDS: unicos([...t.matchAll(/\bDS\s?(\d{4,7})\b/gi)].map(m => `DS${m[1]}`)),
    febs: [...portada.matchAll(/FEB\s?NO\s?PER(?:MITIDO)? (?:de|es de|del) (\d+(?:\.\d+)?) ?%/gi)].map(m => n(m[1])), tablas, cargas,
  };
}

// Faltas que se repiten en los memos: [lo que dice, cómo va]
const REDACCION = [
  [/\btrasformador(es)?\b/i, 'transformador'], [/\bnuevo transformar\b/i, 'nuevo transformador'], [/\bsobre ?voltajes?\b/i, 'sobrevoltaje', /\bsobre voltaje/i], [/\bse (tomo)\b/i, 'se tomó'], [/\bse (instalo)\b/i, 'se instaló'], [/\bse (registro)\b(?! de)/i, 'se registró'],
  [/\bse (observo)\b/i, 'se observó'], [/\bse (identifico)\b/i, 'se identificó'], [/\bse (comprobo)\b/i, 'se comprobó'], [/\bse (verifico)\b/i, 'se verificó'], [/\bse compraba\b/i, 'se comprueba'], [/\bigual formar\b/i, 'igual forma'],
  [/\bteniendo a consideraci[oó]n\b/i, 'teniendo en consideración'], [/\blimites\b/i, 'límites'], [/\blimite\b/i, 'límite'], [/\btoleracia\b/i, 'tolerancia'], [/\bde si capacidad\b/i, 'de su capacidad'], [/\bestudio variaciones\b/i, 'estudio de variaciones'], [/\b(?:la|de|baja|alta|en) tension\b/i, 'tensión'], [/\bregulacion\b/i, 'regulación'], [/\bmedicion\b/i, 'medición'], [/\bposicion\b/i, 'posición'], [/\bubicacion\b/i, 'ubicación'],
  [/\binspeccion\b/i, 'inspección'], [/\bdistribucion\b/i, 'distribución'], [/\bacometidad\b/i, 'acometida'], [/\bmaxim[oa]\b/i, 'máximo'], [/\bminim[oa]\b/i, 'mínimo'], [/\bl[ií]mite permisibles\b/i, 'límites permisibles'], [/\bde lo que se encontrar[ií]a\b/i, 'con lo que quedaría'],
];

// caso: { codigo, nc, medidor, nombre, alimentador, trafo, febNoPer (%), ft, limite, codigoMemo, codigoCierre } de la app, o null si no está
// duenos: casos que ya tienen en la app el código de este memo (puede ser un solo memo para varios casos)
// archivo: nombre del archivo, que suele llevar el código del memo y el del caso
export function revisarMemoAjeno(m, { caso = null, duenos = [], hoy = '', archivo = '' } = {}) {
  const H = []; const bien = []; const pon = (nivel, titulo, detalle = '', cita = '') => H.push({ nivel, titulo, detalle, cita });
  const { portada: p, texto: t } = m;
  if (t.length < 200) return { hallazgos: [{ nivel: 'rojo', titulo: 'No se pudo leer el texto', detalle: 'Puede ser un PDF escaneado (solo imágenes). Pide el Word o el PDF generado desde Word.', cita: '' }], bien, vacio: true };

  // Datos generales
  for (const [k, que] of [['caso', 'el código del caso'], ['codigo', 'el código CPT I'], ['fecha', 'la fecha'], ['nc', 'el número de contrato (NC)'], ['medidor', 'el medidor'], ['ds', 'el código del transformador (DS)'], ['limite', 'la fecha límite de los trabajos']]) if (!m[k] && !(m.cierre && k === 'limite')) pon('amarillo', `No encontré ${que}`, 'Puede faltar o estar escrito de otra forma.');
  const nCaso = /(?:CR|DA|DF|RE)\d[1-9OND]20\d{5}/i.exec(archivo)?.[0]?.toUpperCase(); if (nCaso && m.caso && nCaso !== m.caso) pon('rojo', 'El caso del memo no es el del nombre del archivo', `El archivo dice ${nCaso} y adentro está ${m.caso}.`);
  const nCod = /I-(\d{1,4})-(20\d{2})/i.exec(archivo); if (nCod && m.codigo && (Number(nCod[1]) !== Number(m.codigo.slice(6, -5)) || Number(nCod[2]) !== m.anio)) pon('rojo', 'El código del memo no es el del nombre del archivo', `El archivo dice CPT I-${nCod[1]}-${nCod[2]} y adentro está ${m.codigo}.`);
  if (m.anio && m.fecha && Number(m.fecha.slice(0, 4)) !== m.anio) pon('rojo', 'El año del código no es el de la fecha', `${m.codigo}, con fecha ${fmt(m.fecha)}.`);
  if (hoy && m.fecha > hoy) pon('amarillo', 'La fecha del memo es futura', fmt(m.fecha));
  if (m.fecha && m.limite) {
    if (m.limite <= m.fecha) pon('rojo', 'La fecha límite es anterior al memo', `Memo del ${fmt(m.fecha)} y trabajos para el ${fmt(m.limite)}.`);
    else if (caso?.limite && m.limite > caso.limite) pon('rojo', 'La fecha límite pasa de los 90 días del caso', `Trabajos para el ${fmt(m.limite)}; el caso vence el ${fmt(caso.limite)}.`);
    else if (caso?.limite && diasEntre(m.limite, caso.limite) < 8) pon('rojo', 'No alcanza para remedir', `Entre los trabajos (${fmt(m.limite)}) y el día 90 (${fmt(caso.limite)}) quedan ${diasEntre(m.limite, caso.limite)} días, y la remedición lleva 8.`);
    else bien.push(caso?.limite ? `La fecha límite (${fmt(m.limite)}) deja tiempo para remedir antes del ${fmt(caso.limite)}` : `La fecha límite (${fmt(m.limite)}) es posterior al memo`);
  }

  // Contra el caso de la app
  if (caso) {
    const igual = [];
    const compara = (que, en, app, ok = solo(en) === solo(app)) => { if (!en || !app) return; if (ok) igual.push(que); else pon('rojo', `${que.charAt(0).toUpperCase()}${que.slice(1)} no es el del caso`, `El memo dice ${en} y en la app está ${app}.`); };
    compara('el NC', m.nc, String(caso.nc || '').replace(/^NC/i, ''));
    compara('el medidor', m.medidor, caso.medidor, (/\d{4,}/.exec(m.medidor)?.[0] || solo(m.medidor)) === (/\d{4,}/.exec(caso.medidor || '')?.[0] || solo(caso.medidor)));
    compara('el usuario', m.nombre, caso.nombre);
    compara('el alimentador', m.alimentador, caso.alimentador, solo(m.alimentador).slice(0, 5) === solo(caso.alimentador).slice(0, 5));
    compara('el transformador', m.ds, /DS\d{4,7}/i.exec(caso.trafo || '')?.[0] || '');
    if (igual.length) bien.push(`Coinciden con el caso: ${igual.map(x => x.replace(/^el /, '')).join(', ')}`);
    if (typeof caso.febNoPer === 'number' && m.febs.length) { if (m.febs.some(f => Math.abs(f - caso.febNoPer) < 0.06)) bien.push(`El FebNoPer del usuario (${pct(caso.febNoPer)}) es el de la app`); else pon('rojo', 'El FebNoPer del usuario no es el de la app', `En la app salió ${pct(caso.febNoPer)} y el memo dice ${m.febs.map(pct).join(', ')}.`); }
    if (m.condicion && typeof caso.ft === 'boolean' && (m.condicion === 'fuera') !== caso.ft) pon('rojo', `El memo dice "${m.condicion} de tolerancia" y el caso salió ${caso.ft ? 'fuera' : 'dentro'}`);
    const suyo = m.cierre ? caso.codigoCierre : caso.codigoMemo; if (suyo && m.codigo && leerCodigoCPTI(suyo)?.n !== leerCodigoCPTI(m.codigo)?.n) pon('amarillo', 'El caso ya tiene otro código de memo en la app', `${suyo}; este dice ${m.codigo}.`);
  }
  if (duenos.length && !duenos.includes(m.caso)) pon('rojo', 'Ese código de memo ya lo tiene otro caso', `${m.codigo} es de ${duenos.join(' y ')}.`);

  // El mismo dato, igual en todo el memo
  const otrosNC = m.nc ? m.todosNC.filter(x => x !== m.nc) : []; if (otrosNC.length) pon('amarillo', 'Aparece otro NC en el memo', `El del usuario es ${m.nc}; también sale ${otrosNC.join(', ')}. ¿Es de un vecino o quedó de otro memo?`);
  const cerca = (a, b) => a.length === b.length && [...a].filter((c, i) => c !== b[i]).length <= 2;
  const dedazo = m.ds ? m.todosDS.filter(x => x !== m.ds && cerca(x, m.ds) && (t.match(new RegExp(x, 'g')) || []).length < 2) : []; if (dedazo.length) pon('amarillo', 'Dos códigos de transformador casi iguales', `${m.ds} y ${dedazo.join(', ')}: puede ser un error al escribirlo.`);
  const casos = unicos([...t.matchAll(/\b(?:CR|DA|DF|RE)(\d[1-9OND]20\d{2}\d{3,4})\b/gi)].map(x => x[1].slice(1).toUpperCase())); if (m.caso && casos.length > 1) pon('amarillo', 'Aparece otro código de caso', `Además de ${m.caso}: ${unicos([...t.matchAll(/\b(?:CR|DA|DF|RE)\d[1-9OND]20\d{2}\d{3,4}\b/gi)].map(x => x[0].toUpperCase())).filter(x => x !== m.caso).join(', ')}.`);
  if (m.ds) {
    const kvas = unicos([...t.matchAll(new RegExp(`${m.ds},?(?: es una| de)? (?:una )?(?:unidad )?(?:de )?(\\d+(?:\\.\\d+)?) ?KVA`, 'gi'))].map(x => n(x[1]))); if (kvas.length > 1) pon('rojo', `El ${m.ds} tiene kVA distintos`, `Dice ${kvas.join(' y ')} KVA en partes distintas.`);
    const taps = unicos([...t.matchAll(new RegExp(`${m.ds},? (?:unidad )?(?:de )?\\d+(?:\\.\\d+)? KVA (?:en|con|de) TAP(?: visible)?(?: en posici[oó]n)? (\\d)\\b`, 'gi'))].map(x => x[1])); if (!m.cierre && taps.length > 1) pon('amarillo', `El TAP actual del ${m.ds} no es el mismo en todo el memo`, `Dice TAP ${taps.join(' y TAP ')}.`);
  }

  // Cuentas
  let cuentas = 0;
  m.tablas.forEach(x => { const real = x.validos ? (x.ft * 100) / x.validos : 0; if (Math.abs(real - x.feb) > 0.06) pon('rojo', 'Un FebNoPer no cuadra con su tabla', `${x.ft} de ${x.validos} registros da ${pct(real)} y la tabla dice ${pct(x.feb)}.`); else cuentas++; });
  if (cuentas) bien.push(cuentas === 1 ? 'El FebNoPer de la tabla está bien calculado' : `Los ${cuentas} FebNoPer de las tablas están bien calculados`);
  const enTabla = f => m.tablas.some(x => Math.abs(x.feb - f) < 0.06); const sueltos = m.tablas.length ? unicos(m.febs.filter(f => !enTabla(f))) : [];
  if (sueltos.length && !/en la fase/i.test(m.resumen)) pon('amarillo', 'Un FebNoPer del resumen no está en ninguna tabla', `${sueltos.map(pct).join(', ')}. En las tablas salen ${unicos(m.tablas.map(x => x.feb)).map(pct).join(', ')}. Si esa tabla está pegada como imagen, revísala a mano.`);
  m.cargas.forEach(c => {
    if (c.max === null) return; const real = (c.max * 100) / c.kva;
    if (Math.abs(real - c.pct) > 1.5) { const kva = [5, 10, 15, 25, 37.5, 50, 75, 100, 112.5, 150, 167, 225, 300, 500].find(k => Math.abs((c.max * 100) / k - c.pct) < 1.5); pon('rojo', `La carga${c.ds ? ` del ${c.ds}` : ''} no cuadra con su kVA`, `${c.max} KVA en una unidad de ${c.kva} KVA es ${pct(real)}, y el memo dice ${pct(c.pct)}.${kva ? ` Ese porcentaje sale con ${kva} KVA: revisa la placa.` : ''}`); } else bien.push(`La carga${c.ds ? ` del ${c.ds}` : ''} (${pct(c.pct)}) cuadra con sus ${c.kva} KVA`);
    if (!m.cierre && c.pct > 100 && !/trasladar|seccionar|repotenci|nuev[ao] (?:unidad|transformador)|intercalar|instalar \w+ de \d/i.test(m.recomendaciones)) pon('rojo', 'Hay sobrecarga y ninguna recomendación de carga', `${c.ds || 'El transformador'} opera a ${pct(c.pct)}: falta un traslado o una repotenciación.`);
  });
  [...m.texto.matchAll(/(aumentar|subir|disminuir|bajar)\s+(?:un |\d )?(?:paso |TAP )*[^[\]]{0,12}\[\s*([+-]?)\s*(\d+(?:\.\d+)?) ?%\s*\]/gi)].forEach(x => { const sube = /aumentar|subir/i.test(x[1]); if (x[2] && sube === (x[2] === '-')) pon('rojo', 'El signo del cambio de TAP está al revés', `Dice "${x[1].toLowerCase()}" con ${x[2] || '+'}${x[3]} %.`, frase(m.texto, x.index, x[0].length)); });

  // Lo que tiene que llevar
  if (!m.cierre && !/FEB\s?NO\s?PER/i.test(m.resumen)) pon('amarillo', 'El resumen no dice el FEBNOPER del usuario', m.condicion === 'fuera' ? 'El usuario está fuera de tolerancia.' : '');
  const rec = m.recomendaciones.replace(/[✓•▪\d.)\s-]+/g, ' ').replace(/notificar al finalizar los trabajos\.?/i, '').trim(); if (!m.cierre && rec.length < 12) pon('rojo', 'No encontré recomendaciones', 'Solo aparece notificar al finalizar, o ninguna.');
  if (!/plano de ubicaci[oó]n/i.test(p) || !/perfil de voltaje/i.test(p)) pon('amarillo', 'La lista de adjuntos está incompleta', 'Falta el perfil de voltaje del cliente o los planos de ubicación.');
  const falta = /\[completar\]|\bX{3,}\b|_{4,}/i.exec(p); if (falta) pon('rojo', 'Quedaron datos sin completar', '', frase(p, falta.index, falta[0].length));

  // Redacción
  const dist = /distancia (?:aproximada )?(?:de )?[^.]{0,25}?del? alimentador|m(?:etros)? (?:aproximadamente )?(?:de distancia )?del alimentador/i.exec(p); if (dist) pon('rojo', 'La distancia se mide al transformador, no al alimentador', '', frase(p, dist.index, dist[0].length));
  REDACCION.forEach(([re, va, exacto]) => { const x = (exacto || re).exec(t); if (x && va) pon('texto', `"${x[0]}" va "${va}"`, '', frase(t, x.index, x[0].length)); });
  const doble = /\b([a-záéíóúñ]{2,}) \1\b/i.exec(p.replace(/\b[A-ZÁÉÍÓÚÑ]{2,}\b/g, '#')); if (doble) pon('texto', `Palabra repetida: "${doble[0]}"`);
  const orden = { rojo: 0, amarillo: 1, texto: 2 }; H.sort((a, b) => orden[a.nivel] - orden[b.nivel]);
  return { hallazgos: H, bien };
}
