// "Códigos CPT" (propuesta A, elegida por el equipo): los casos que esperan código con el número que les toca, y el libro
// del año. En el celular van en dos pestañas; en la compu, lado a lado. Acciones: actions/libro-codigos.js
import { codigoEscrito, datosLibro, estado, filaDelLibro, puedeSoltar, siguienteDe, sinHacer } from '../actions/libro-codigos.js';
import { buscarEnLibro, juntar, mismoTrafo, sinAnotar, textoFila, textoNumeros, tres } from '../domain/codigos-cpt.js';
import { state } from '../state.js';
import { cuantos, escapeHtml, jsArg } from '../utils.js';

const esc = s => escapeHtml(s ?? ''); const ic = i => `<i class="ic ic-${i}"></i>`;
const dma = f => String(f || '').split('-').reverse().join('/');
const enlace = (t, onclick, clase = '') => `<button type="button" class="eqf-link ${clase}" onclick="${onclick}">${t}</button>`;
const boton = (t, onclick, sec = false, apagado = false) => `<button type="button" class="inst-prim ${sec ? 'sec' : ''}" ${apagado ? 'disabled' : ''} onclick="${onclick}">${t}</button>`;
const datosDe = c => esc([c.nombre, c.ds].filter(Boolean).join(', '));
const grande = (n, anio) => `CPT I-<em>${tres(n)}</em>-${anio}`;
const MAX_SIN_ANOTAR = 12;
// En el celular va seguido del caso ("Sin caso, revisión de…"); en la compu, en su línea y con mayúscula (css)
const seguido = t => (/^[A-ZÁÉÍÓÚÑ][a-záéíóúñ ]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t);

export function renderCodigos() {
  const u = estado(); const d = datosLibro(); const actual = d.anio === d.este; const libro = u.vista === 'libro' || !actual;
  const n = actual ? d.siguiente : Math.max(d.ultimo, d.filas[0]?.n || 0);
  const anios = d.anios.length < 2 ? '' : d.anios.length > 3 ? `<select class="cod-anio" aria-label="Año" onchange="anioCodigos(this.value)">${d.anios.map(a => `<option ${a === d.anio ? 'selected' : ''}>${a}</option>`).join('')}</select>`
    : `<div class="segmento area-sel" role="group" aria-label="Año">${d.anios.map(a => `<button type="button" class="${a === d.anio ? 'active' : ''}" aria-pressed="${a === d.anio}" onclick="anioCodigos(${a})">${a}</button>`).join('')}</div>`;
  const hero = `<div class="hero banda con-n cod-hero"><div class="hero-top"><div><h1 class="hero-titulo">Códigos CPT</h1></div><div class="hero-acciones">${anios}${d.filas.length ? `<button type="button" class="hero-btn cod-pc" onclick="exportarCodigos()">${ic('excel')} Excel</button>` : ''}</div></div>
    <div class="cab-n"><div class="cod-sig"><div><small>${actual ? 'El siguiente' : 'El último'}</small><b>${grande(n, d.anio)}</b></div>${actual ? '<button type="button" class="cod-cambiar" onclick="abrirUltimo()" title="Decir en qué número van">Cambiar</button>' : ''}</div></div></div>`;
  const tabs = !actual ? '' : `<div class="segmento cod-tabs">${[['esperan', `Esperan ${d.esperan.length}`], ['libro', `Libro ${d.filas.length}`]].map(([k, t]) => `<button type="button" class="${(k === 'libro') === libro ? 'active' : ''}" aria-pressed="${(k === 'libro') === libro}" onclick="vistaCodigos('${k}')">${t}</button>`).join('')}</div>`;
  return `<div class="content cod">${hero}${tabs}<div class="cod-cols ${actual ? '' : 'una'} ${libro ? 'ver-libro' : 'ver-esperan'}">${actual ? cajaEsperan(u, d) : ''}${cajaLibro(u, d)}</div></div>`;
}

// ── Los que esperan ──
function cajaEsperan(u, d) {
  const numero = c => { const i = d.memos.findIndex(m => m.includes(c)); return i < 0 ? '' : tres(d.ns[i]); };
  const fila = c => { const n = numero(c); return `<label class="cod-fila"><input type="checkbox" id="cod-${esc(c.key)}" ${u.marcados[c.key] ? 'checked' : ''} onchange="marcarCodigo(${jsArg(c.key)}, this.checked)"><span class="cod-tx"><b>${esc(c.codigo)}</b><small>${datosDe(c)}</small></span><span class="cod-n ${n ? '' : 'no'}">${n || '—'}</span></label>`; };
  const juntas = u.unSolo ? [] : mismoTrafo(d.esperan, u.marcados);
  const junta = g => {
    const si = u.juntos[g.ds]; const quienes = !g.seguidos ? juntar(g.casos.map(c => c.codigo)) : g.casos.length === 2 ? 'Estos dos' : `Estos ${g.casos.length}`;
    return `<div class="cod-junta"><span>${si ? `${quienes} van en un solo memo, el ${numero(g.casos[0])}.` : `${quienes} son del mismo transformador.`}</span>${enlace(si ? 'Separar' : 'Un solo memo', `juntarCodigos(${jsArg(g.ds)}, ${!si})`)}</div>`;
  };
  const grupos = [...new Set(d.esperan.map(c => c.clave))].map(clave => {
    const l = d.esperan.filter(c => c.clave === clave); const todos = l.every(c => u.marcados[c.key]);
    return `<div class="cod-g"><span>${esc(l[0].grupo)}</span>${l.length > 1 ? enlace(todos ? 'Quitar todos' : 'Marcar todos', `marcarGrupoCodigos(${jsArg(clave)}, ${!todos})`) : ''}</div>${l.map(c => fila(c) + juntas.filter(g => g.casos.at(-1) === c).map(junta).join('')).join('')}`;
  }).join('');
  const marcados = d.memos.flat(); const n = d.ns.length;
  const varios = marcados.length > 1 && (u.unSolo || n > 1) ? enlace(u.unSolo ? 'Un memo para cada uno' : `Un solo memo para los ${marcados.length}`, `unSoloMemo(${!u.unSolo})`) : '';
  const uno = marcados.length === 1 ? enlace('Ya tiene código', `abrirAnotar(${jsArg(marcados[0].key)})`) : '';
  return `<section class="eqf-caja cod-esperan"><div class="eqf-t cod-pc"><span>Esperan código<small>${d.esperan.length}</small></span></div>${u.listo ? franjaListo(u.listo) : ''}${vacio(d)}
    ${grupos}
    ${d.esperan.length ? boton(!n ? 'Marca los que llevan memo' : n === 1 ? `Generar el código ${tres(d.ns[0])}` : `Generar ${n} códigos, ${textoNumeros(d.ns)}`, 'generarCodigos()', false, !n) : ''}
    ${marcados.length ? `<div class="cod-links">${varios}${enlace(marcados.length > 1 ? 'No llevan código' : 'No lleva código', 'noLlevanCodigo()')}${uno}</div>` : ''}
    <div class="cod-links">${enlace('Código para un memo sin caso', 'abrirMemoSuelto()')}</div>${otrosCasos(u, d)}</section>`;
}
const franjaListo = l => `<div class="cod-listo" role="status">${ic('check')}<span><b>${textoNumeros(l.ns)}</b>${l.ns.length === 1 ? 'Código dado' : `${l.ns.length} códigos dados`}</span>
    <div>${enlace('Copiar', 'copiarTanda()')}${enlace('Deshacer', 'deshacerCodigos()')}</div><button type="button" class="cod-x" aria-label="Quitar este aviso" onclick="cerrarListo()">${ic('x')}</button></div>`;
// Sin códigos del año en la app: se pregunta si ya van adelante, para no repetirlos
function vacio(d) {
  if (!d.filas.length && !d.ultimo) return `<div class="cft-av azul cod-empieza">${ic('info')}<span>La app empieza ${d.este} en el 001. Si ya dieron códigos este año, ${enlace('di en qué número van', 'abrirUltimo()')} o ${enlace('tráelos del MCI o del Resumen', 'abrirTraer()')}.</span></div>`;
  return d.esperan.length ? '' : '<p class="cft-nota cod-nadie">Ningún caso espera código. Aquí salen los casos FT de Baja Tensión y los reclamos por informar que todavía no lo tienen.</p>';
}
// Los que ya pasaron del memo y la app no sabe su código, y los que no llevan
function otrosCasos(u, d) {
  const fila = (c, lado) => `<div class="cod-fila"><span class="cod-tx"><b>${esc(c.codigo)}</b><small>${datosDe(c)}</small></span>${lado}</div>`;
  const parte = (k, texto, cuerpo) => `<div class="cod-otros"><p><span>${texto}</span>${enlace(u[k] ? 'Ocultar' : 'Ver', `verMasCodigos('${k}')`)}</p>${u[k] ? cuerpo : ''}</div>`;
  const hechos = !d.hechos.length ? '' : parte('verHechos', `${d.hechos.length === 1 ? '1 caso ya tiene su memo y falta anotar su código' : `${d.hechos.length} casos ya tienen su memo y falta anotar su código`}`,
    `${d.hechos.map(c => fila(c, enlace(c.tiene ? `Es el ${esc(c.tiene.slice(6))}` : 'Escribirlo', `abrirAnotar(${jsArg(c.key)}, ${jsArg(c.tiene)})`))).join('')}<div class="cod-links">${enlace('Traerlos del MCI o del Resumen', 'abrirTraer()')}</div>`);
  const no = !d.noLlevan.length ? '' : parte('verNo', `${cuantos(d.noLlevan.length, 'caso no lleva código', 'casos no llevan código')}`, d.noLlevan.map(c => fila(c, enlace('Sí lleva', `siLlevaCodigo(${jsArg(c.key)})`))).join(''));
  return hechos + no;
}

// ── El libro del año ──
function cajaLibro(u, d) {
  const filas = buscarEnLibro(d.filas, u.buscar); const faltan = sinAnotar(d.filas, d.ultimo);
  const fila = f => {
    const { caso, detalle } = textoFila(f); const [a, m, dia] = String(f.fecha).split('-');
    return `<div class="cod-r ${f.anulado ? 'an' : ''}"><button type="button" class="cod-abre" onclick="abrirCodigo(${f.anio}, ${f.n})">${f.codigo}</button><span class="cod-caso">${esc(caso)}<small>${esc(f.anulado || f.asunto || f.que === 'cierre' ? seguido(detalle) : detalle)}</small></span><span class="cod-f">${dia ? `${dia}/${m}${Number(a) === d.anio ? '' : `/${a.slice(2)}`}` : ''}</span><span class="cod-e"><span class="pil ${f.estado.tono}">${f.estado.texto}</span></span><button type="button" class="cod-copia" aria-label="Copiar ${f.codigo}" title="Copiar" onclick="copiarCodigo(${jsArg(f.codigo)})">${ic('copiar')}</button></div>`;
  };
  const cuerpo = !d.filas.length ? `<p class="cft-nota cod-nadie">Todavía no hay códigos de ${d.anio}.</p>` : `<div class="ctl-buscar">${ic('buscar')}<input id="cod-buscar" value="${esc(u.buscar)}" placeholder="Buscar código, caso o usuario" aria-label="Buscar en el libro" oninput="buscarCodigos(this.value)"></div>
    ${filas.length ? `<div class="cod-tabla"><div class="cod-cab" aria-hidden="true"><span>Código</span><span>Caso</span><span>Fecha</span><span>Estado</span></div>${filas.map(fila).join('')}</div>` : `<p class="cft-nota cod-nadie">Nada con ese texto en ${d.anio}.</p>`}`;
  const sin = !faltan.length || u.buscar ? '' : `<p class="cft-nota cod-faltan">${faltan.length > MAX_SIN_ANOTAR ? `Hay ${faltan.length} números que no se sabe a quién se dieron.` : `Sin anotar a quién se ${faltan.length === 1 ? 'dio' : 'dieron'}: ${juntar(faltan.map(tres))}.`}</p>`;
  return `<section class="eqf-caja cod-libro"><div class="eqf-t cod-pc"><span>Libro de ${d.anio}<small>${d.filas.length}</small></span></div>${cuerpo}${sin}
    <div class="cod-links">${enlace('Traer códigos del MCI o del Resumen', 'abrirTraer()')}${d.filas.length ? enlace('Descargar en Excel', 'exportarCodigos()', 'cod-cel') : ''}</div></section>`;
}

// ── Ventanas ──
export function renderHojaCodigo() {
  const h = state.codigos.hoja; const v = { codigo: hojaCodigo, anotar: hojaAnotar, otro: hojaOtro, ultimo: hojaUltimo, traer: hojaTraer }[h.tipo](h);
  if (!v) { if (!h.nuevo) state.codigos.hoja = null; return ''; } // se quitó en otro aparato, o todavía no llega
  h.nuevo = false;
  return `<div class="modal-overlay" onclick="if (event.target === this) cerrarHojaCodigo()"><div class="modal hoja cft cod-hoja" role="dialog" aria-modal="true" aria-label="${v.titulo}"><div class="modal-head"><div class="modal-titulo">${v.titulo}</div><button type="button" class="modal-cerrar" aria-label="Cerrar" onclick="cerrarHojaCodigo()">✕</button></div>${v.cuerpo}</div></div>`;
}
const cajaGrande = (arriba, n, anio, clase = '') => `<div class="cod-grande ${clase}"><small>${arriba}</small><b>${n ? grande(n, anio) : 'CPT I-<em>···</em>-····'}</b></div>`;
const campo = (l, control, nota = '') => `<label class="cft-campo"><span>${l}</span>${control}${nota ? `<small class="cft-nota">${nota}</small>` : ''}</label>`;

function hojaCodigo(h) {
  const f = filaDelLibro(h.anio, h.n); if (!f) return null;
  const a = `${f.anio}, ${f.n}`;
  const varios = f.casos.length > 1; const suelto = !f.casos.length && f.que === 'otro' && !f.anulado; const reservado = f.que === 'memo' && f.casos.some(sinHacer);
  const fila = (t, sub, lado = '') => `<div class="cod-fila"><span class="cod-tx"><b>${t}</b><small>${sub}</small></span>${lado}</div>`;
  const casos = f.casos.map(c => fila(esc(c.codigo), datosDe(c), varios ? `<span class="cod-lado">${enlace('Abrir', `abrirMemoLibro(${jsArg(c.clave)}, ${jsArg(c.id)})`)}${f.cierre ? '' : enlace('Quitar', `sacarDelCodigo(${jsArg(c.key)})`, 'mal')}</span>` : '')).join('')
    + f.otros.map(c => fila(esc(c.codigo), esc([c.nombre, f.anulado ? '' : c.key ? 'Ahora no lleva este código' : 'No está en la app'].filter(Boolean).join(', ')))).join('') + (f.asunto ? fila('Sin caso', esc(f.asunto)) : '');
  const reg = f.reg || {}; const quien = [reg.fecha || reg.por ? `Dado${reg.fecha ? ` el ${dma(reg.fecha)}` : ''}${reg.por ? ` por ${esc(reg.por)}` : ''}` : reg.de ? `Viene del archivo ${esc(reg.de)}` : '', reg.firmado ? `Firmado el ${dma(reg.firmado.fecha)}` : '', f.que === 'cierre' && !f.anulado ? 'Se dio para el cierre del caso, que no lleva código: si no se usó, anúlalo' : ''].filter(Boolean);
  const { esperan } = datosLibro();
  if (h.anula) {
    return { titulo: 'Anular el código', cuerpo: `${cajaGrande(f.estado.texto, f.n, f.anio)}<div class="cft-form">${campo('Motivo', '<input id="cod-motivo" maxlength="120" placeholder="Por ejemplo, se repitió la medición" oninput="setHojaCodigo(\'motivo\', this.value)">', `El número no se vuelve a dar${f.casos.length && f.que !== 'cierre' ? ` y ${f.casos.length === 1 ? 'el caso vuelve' : 'los casos vuelven'} a los que esperan código` : ''}.`)}
      <button type="button" class="inst-prim cod-rojo" onclick="anularCodigo()">Anular el ${tres(f.n)}</button>${boton('No anular', 'anularPide(false)', true)}</div>` };
  }
  const principal = `<div class="cft-par ${f.anulado || suelto && !reg.firmado || f.casos.length === 1 ? '' : 'una'}">${boton(`${ic('copiar')} Copiar`, `copiarCodigo(${jsArg(f.codigo)})`)}${f.anulado ? boton('Recuperar', 'recuperarCodigo()', true) : suelto && !reg.firmado ? boton('Marcar firmado', `firmarMemoSuelto(${a})`, true) : f.casos.length === 1 ? boton(f.casos[0].clave === 'reclamo' || f.casos[0].ft ? 'Abrir el memo' : 'Abrir el caso', `abrirMemoLibro(${jsArg(f.casos[0].clave)}, ${jsArg(f.casos[0].id)})`, true) : ''}</div>`;
  const agregar = f.anulado || f.que === 'cierre' || !esperan.length ? '' : `<select class="cod-agregar" aria-label="Agregar un caso al mismo memo" onchange="agregarAlCodigo(this.value)"><option value="">Agregar un caso al mismo memo…</option>${esperan.map(c => `<option value="${esc(c.key)}">${esc(c.codigo)}, ${datosDe(c)}</option>`).join('')}</select>`;
  const mas = [reservado && enlace('Ya se hizo el memo', 'yaSeHizo()'), puedeSoltar(f) && enlace('Dejar libre el número', 'soltarCodigo()'), !f.anulado && enlace('Anular', 'anularPide(true)', 'mal')].filter(Boolean).join('');
  return { titulo: 'Código de memo', cuerpo: `${cajaGrande(f.estado.texto, f.n, f.anio, f.anulado ? 'an' : '')}${f.anulado ? `<p class="cft-nota">Lo anuló ${esc(f.anulado.por || 'alguien')} el ${dma(f.anulado.fecha)}${f.anulado.motivo ? `: ${esc(f.anulado.motivo)}` : ''}.</p>` : ''}<div>${casos}</div>${quien.length ? `<p class="cft-nota">${quien.join('. ')}.</p>` : ''}${principal}${agregar}${mas ? `<div class="cod-links">${mas}</div>` : ''}` };
}
const entradaNumero = (h, ph) => `<input id="cod-numero" inputmode="text" autocomplete="off" maxlength="20" value="${esc(h.numero)}" placeholder="${ph}" oninput="setNumeroCodigo(this.value)">`;
function hojaAnotar(h) {
  const { esperan, hechos } = datosLibro(); const c = [...esperan, ...hechos].find(x => x.key === h.key); if (!c) return null;
  const x = codigoEscrito(h.numero);
  return { titulo: 'Anotar el código que ya tiene', cuerpo: `${cajaGrande(esc(c.codigo), x?.n, x?.anio)}<div class="cft-form">${campo('Número', entradaNumero(h, '011'), 'Si es de otro año, escríbelo con el año: 127-2026.')}${boton('Guardar', 'guardarAnotado()', false, !x)}</div>` };
}
function hojaOtro(h) {
  const anio = Number(h.fecha.slice(0, 4)); const x = codigoEscrito(h.numero, anio); const n = x?.n || siguienteDe(anio);
  return { titulo: 'Código para un memo sin caso', cuerpo: `${cajaGrande('Se va a dar', n, anio)}<div class="cft-form">${campo('¿De qué es el memo?', `<input id="cod-asunto" maxlength="120" value="${esc(h.asunto)}" placeholder="Por ejemplo, revisión del alimentador" oninput="setHojaCodigo('asunto', this.value)">`)}
    <div class="cft-par">${campo('Fecha del memo', `<input id="cod-fecha" type="date" value="${esc(h.fecha)}" onchange="fechaMemoSuelto(this.value)">`)}${campo('Número', entradaNumero(h, tres(siguienteDe(anio))))}</div><p class="cft-nota">Cambia el número solo si ya lo dieron fuera de la app.</p>${boton('Dar el código', 'guardarMemoSuelto()')}</div>` };
}
function hojaUltimo(h) {
  const { este, filas, ultimo } = datosLibro(); const x = codigoEscrito(h.valor); const va = Math.max(ultimo, filas[0]?.n || 0);
  return { titulo: '¿En qué número van?', cuerpo: `${cajaGrande('El siguiente sería', x ? x.n + 1 : siguienteDe(este), este)}<div class="cft-form">${campo(`Último código que se dio en ${este}`, `<input id="cod-ultimo" inputmode="numeric" autocomplete="off" maxlength="4" value="${esc(h.valor)}" placeholder="${va ? tres(va) : '011'}" oninput="setUltimoCodigo(this.value)">`, 'Para seguir desde ahí si se dieron códigos fuera de la app.')}${boton('Guardar', 'guardarUltimo()', false, !x)}</div>` };
}
function hojaTraer(h) {
  const subir = (t, sec) => `<label class="inst-prim ${sec ? 'sec' : ''} cod-subir">${ic('subir')} ${t}<input type="file" id="cod-archivo" accept=".xlsx,.xls,.xlsm" hidden onchange="leerCodigos(this.files); this.value=''"></label>`;
  if (h.cargando) return { titulo: 'Traer códigos', cuerpo: `<div class="cod-leyendo"><div class="spinner"></div><p>Leyendo ${esc(h.archivo)}…</p></div>` };
  if (!h.plan) return { titulo: 'Traer códigos', cuerpo: `${h.error ? `<div class="cft-av rojo">${ic('alerta')}<span>No se pudo con ${esc(h.archivo)}: ${esc(h.error)}.</span></div>` : ''}<p class="cft-nota">Elige el MCI de Baja Tensión o el Resumen CPT. Se leen todas sus hojas y de cada caso vale el código de la más reciente. Antes de guardar se ve qué trae.</p>${subir('Elegir el Excel')}` };
  const p = h.plan; const nuevos = [...p.poner, ...p.fuera]; const porAnio = [...new Set(nuevos.map(x => x.anio))].sort().map(a => { const l = new Set(nuevos.filter(x => x.anio === a).map(x => x.n)); return `<div class="cod-fila"><span class="cod-tx"><b>${a}</b><small>Hasta el ${tres(Math.max(...l))}</small></span><span class="cod-n">${l.size}</span></div>`; }).join('');
  // El archivo puede ir atrasado: si de él sale el siguiente número, se recuerda decir en cuál van
  const { este, ultimo, filas } = datosLibro(); const va = p.ultimos[este]; const atrasado = nuevos.length && va >= Math.max(ultimo, filas[0]?.n || 0) ? `<p class="cft-nota">Después de traerlos seguiría el ${tres(va + 1)}-${este}. Si ya se dieron más, dilo en Cambiar para no repetirlos.</p>` : '';
  const lista = (t, l, linea) => (l.length ? `<details class="cod-det"><summary>${t}</summary>${l.map(x => `<div>${linea(x)}</div>`).join('')}</details>` : '');
  return { titulo: 'Traer códigos', cuerpo: `<p class="cft-nota">${esc(h.archivo)}</p>${nuevos.length ? `<div>${porAnio}</div>` : `<div class="cft-av verde">${ic('check')}<span>Todo lo del archivo ya está en el libro.</span></div>`}
    <div>${lista(`${cuantos(p.poner.length, 'caso de la app queda', 'casos de la app quedan')} con su código`, p.poner, x => `<b>${esc(x.caso)}</b> ${x.codigo}`)}${lista(`${cuantos(p.distintos.length, 'caso tiene', 'casos tienen')} otro código en la app: no se cambia`, p.distintos, x => `<b>${esc(x.caso)}</b> tiene ${esc(x.tiene)} y el archivo dice ${x.codigo}`)}
    ${lista(`${cuantos(p.raros.length, 'código', 'códigos')} con el año equivocado: no se ${p.raros.length === 1 ? 'trae' : 'traen'}`, p.raros, x => `<b>${esc(x.caso)}</b> dice ${x.codigo}`)}</div>
    ${atrasado}${nuevos.length ? `${boton(`Traer ${cuantos(new Set(nuevos.map(x => x.codigo)).size, 'código', 'códigos')}`, 'guardarTraidos()')}` : ''}${subir('Elegir otro archivo', true)}` };
}
