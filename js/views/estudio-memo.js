// Documentos del estudio de BT (paso Memo) y sus fotografías: memo CPT I, informe no procedente y memo de cierre. Son
// borradores editables; el Word se descarga de cada uno. ctx: contextoMemo del estudio.
import { codigoPropuesto, usoDelCodigo } from '../actions/codigos-cpt.js';
import { firmantesMemo, remedicionEstudio, rutaEstudio } from '../actions/estudio.js';
import { cajaPrevisto } from './previsto.js';
import { antesDespues, modeloCierre, revisarCierre, textoFraseCierre, textoTrabajos, trabajosCierre } from '../domain/memo-cierre.js';
import { ASUNTOS_MEMO, asuntoSugerido, CIERRE_NO_PROCEDENTE, CONTENIDO_PUNTO, CONTENIDO_SIMULACION, fechaLimiteSugerida, incluye, incluyeSimulacion, inspeccionSugerida, leerCodigoCPTI, modeloMemo, revisarMemo, textoApertura, textoResumen } from '../domain/memo-bt.js';
import { ROLES_PUNTO } from '../domain/estudio-bt.js';
import { ANEXOS_FOTO, FORMAS_FOTOS, formaSeccion, leyendaSeccion, numerarFotos, seccionesFotos, siguienteMarca } from '../domain/fotos-memo.js';
import { dibujosParaCaso, llevaBdi, llevaPlano } from '../domain/plano-caso.js';
import { hoyLocal } from '../domain/trabajo.js';
import { state } from '../state.js';
import { escapeHtml, jsArg } from '../utils.js';

const esc = s => escapeHtml(s ?? '');
const dma = f => esc(String(f || '').split('-').reverse().join('/'));
const ic = i => `<i class="ic ic-${i}"></i>`;
const opcion = (v, label, sel) => `<option value="${esc(v)}" ${String(sel ?? '') === String(v) ? 'selected' : ''}>${esc(label)}</option>`;
const pil = (c, t) => `<span class="pil ${c}">${t}</span>`;
const boton = (texto, onclick, sec = false) => `<button type="button" class="inst-prim ${sec ? 'sec' : ''}" onclick="${onclick}">${texto}</button>`;
const caja = (titulo, lado, cuerpo, clase = '') => `<section class="eqf-caja ${clase}"><div class="eqf-t"><span>${titulo}</span>${lado}</div>${cuerpo}</section>`;
const aviso = (texto, color) => `<div class="cft-av ${color}">${ic(color === 'verde' ? 'check' : 'alerta')}<span>${texto}</span></div>`;
const campo = (label, control, volver = '') => `<div class="cft-campo"><span>${label}${volver}</span>${control}</div>`;
const texto = (id, filas, valor, onchange, label) => `<textarea id="${id}" rows="${filas}" aria-label="${esc(label)}" onchange="${onchange}">${esc(valor)}</textarea>`;
const revision = (lista, bien) => `<div class="memo-revision">${lista.length ? lista.map(a => aviso(esc(a.texto), a.nivel)).join('') : aviso(bien, 'verde')}</div>`;
const descargar = (nombre, onclick, lista = []) => {
  const rojos = lista.filter(a => a.nivel === 'rojo').length;
  return `${boton(`${ic('descargar')} ${nombre}`, onclick)}${rojos ? `<p class="cft-nota mal">${rojos} ${rojos === 1 ? 'observación' : 'observaciones'} en rojo: revísalas antes de enviarlo</p>` : ''}`;
};
// Un código es de varios casos solo cuando es un mismo memo: si ya lo tiene otro (o está en el libro de códigos), se dice
// ahí mismo. El año es el de la fecha
const avisoCodigo = (codigo, fecha, e) => {
  const uso = usoDelCodigo(codigo, rutaEstudio(e)); const c = leerCodigoCPTI(codigo); const anio = Number(String(fecha).slice(0, 4));
  return [uso && `${esc(uso.texto[0].toUpperCase() + uso.texto.slice(1))}: ${uso.mismo ? 'úsalo solo si es el mismo memo' : 'usa otro'}.`, !c && 'No tiene la forma CPT I-001-2026.', c && c.anio !== anio && `El código es de ${c.anio} y el memo tiene fecha de ${anio}.`].filter(Boolean).map(t => `<small class="mal">${t}</small>`).join('');
};
const codigoDe = (doc, prop, base, poner, fecha, e) => (doc.codigo
  ? campo('Código', `<input id="${base}-codigo" value="${esc(doc.codigo)}" onchange="${poner}('codigo', this.value)">${avisoCodigo(doc.codigo, fecha, e)}`)
  : campo('Correlativo', `<input id="${base}-numero" inputmode="numeric" value="${esc(prop.n)}" onchange="${poner}('numero', this.value)"><small>${esc(prop.codigo)}, se asigna al descargar</small>${avisoCodigo(prop.codigo, fecha, e)}`));
const descargado = doc => (doc.codigo ? pil(doc.apartado ? 'man' : 'dis', `${esc(doc.codigo)}${doc.apartado ? ', falta el Word' : doc.descargado ? `, descargado ${dma(doc.descargado.fecha)}` : ''}`) : '');

// Informe no procedente (formato del informe de MT, pedido del equipo): texto de la inspección, frase de cierre y Word
export function bloqueInformeNP(e, ctx) {
  const inf = ctx.est.informeNP || {}; const u = ctx.puntos.find(p => p.rol === 'usuario' && p.analisis)?.analisis;
  const volver = k => (inf[k] ? `<button type="button" class="eqf-link" onclick="setInformeNP(${jsArg(k)}, '')">Volver al sugerido</button>` : '');
  return caja('Informe no procedente', '', `<div class="cft-form">${u?.dtft === 'FT' ? aviso('La medición del usuario está fuera de tolerancia: este informe es para los reclamos que no proceden.', 'amarillo') : ''}
    <p class="cft-nota">Lleva el formato del informe de MT: portada, generalidades, equipo, la inspección con las fotos, las mediciones del usuario y el DS, las interrupciones como dato, conclusiones y cierre.</p>
    ${campo('Texto de la inspección (una idea por línea; con "-" van como viñetas)', texto('np-inspeccion', 6, inf.inspeccion || inspeccionSugerida(ctx), "setInformeNP('inspeccion', this.value)", 'Texto de la inspección'), volver('inspeccion'))}
    ${campo('Frase de cierre', texto('np-cierre', 4, inf.cierre || CIERRE_NO_PROCEDENTE, "setInformeNP('cierre', this.value)", 'Frase de cierre'), volver('cierre'))}
    ${descargar('Descargar informe no procedente (Word)', 'descargarInformeNoProcedente()')}</div>`, 'est-informe');
}

// ── Memo CPT I ── las recomendaciones se eligen en el paso Solución
export function bloqueMemo(e, ctx) {
  const memo = ctx.est.memo || {}; const fecha = memo.fecha || hoyLocal();
  const usuario = ctx.puntos.find(p => p.rol === 'usuario' && p.analisis)?.analisis;
  const asunto = ASUNTOS_MEMO[memo.asunto] ? memo.asunto : asuntoSugerido({ tipo: ctx.tipo, usuario });
  const prop = codigoPropuesto({ ...memo, fecha });
  const m = modeloMemo(ctx, { fecha, codigoCPTI: memo.codigo || prop.codigo, firmantes: firmantesMemo() }); const rev = revisarMemo(ctx, m);
  const volver = k => (memo.textos?.[k] ? `<button type="button" class="eqf-link" onclick="setMemo('textos/${k}', '')">Volver al sugerido</button>` : '');
  const encabezado = `<div class="cft-form"><div class="cft-par est-tres">
    ${campo('Asunto', `<select id="memo-asunto" onchange="setMemo('asunto', this.value)">${Object.entries(ASUNTOS_MEMO).map(([k, l]) => opcion(k, l, asunto)).join('')}</select>`)}
    ${campo('Fecha del memo', `<input id="memo-fecha" type="date" value="${esc(fecha)}" onchange="setMemo('fecha', this.value)">`)}
    ${campo('Límite de los trabajos', `<input id="memo-limite" type="date" value="${esc(memo.fechaLimite || fechaLimiteSugerida(fecha))}" onchange="setMemo('fechaLimite', this.value)">`)}
    ${codigoDe(memo, prop, 'memo', 'setMemo', fecha, e)}
    ${campo('Alimentador', `<input id="memo-alimentador" value="${esc(memo.alimentador ?? ctx.caso.alimentador)}" placeholder="AL000-23KV" onchange="setMemo('alimentador', this.value)">`)}
    ${campo('Región', `<input id="memo-region" value="${esc(memo.region)}" placeholder="2" onchange="setMemo('region', this.value)">`)}</div>
    <label class="est-marca"><input type="checkbox" ${memo.privada ? 'checked' : ''} onchange="setMemo('privada', this.checked)"><span>La red o el transformador son privados</span></label></div>`;
  const textos = `<div class="cft-form">${campo('Párrafo de apertura', texto('memo-apertura', 6, memo.textos?.apertura || textoApertura(ctx), "setMemo('textos/apertura', this.value)", 'Párrafo de apertura'), volver('apertura'))}
    ${campo('Resumen (un párrafo por línea)', texto('memo-resumen', 9, memo.textos?.resumen || textoResumen(ctx).join('\n'), "setMemo('textos/resumen', this.value)", 'Resumen'), volver('resumen'))}</div>`;
  const firmantes = `<div class="est-firmas">${firmantesMemo().map((f, i) => `<div class="cft-par">${campo(`Firmante ${i + 1}`, `<input id="memo-firmante-${i}" value="${esc(f.nombre)}" placeholder="Nombre" onchange="setFirmanteMemo(${i}, 'nombre', this.value)">`)}${campo('Unidad', `<input id="memo-unidad-${i}" value="${esc(f.unidad)}" onchange="setFirmanteMemo(${i}, 'unidad', this.value)">`)}</div>`).join('')}</div><p class="cft-nota">Se guardan para todos los memos.</p>`;
  return `<div class="est-memo">${revision(rev, 'Revisión de coherencia sin observaciones.')}${caja('Memo CPT I', descargado(memo), encabezado)}${caja('Textos', '', textos)}${planoYBdi(ctx)}${contenidoAnexos(ctx)}${caja('Firmantes', '', firmantes)}${descargar('Descargar memo (Word)', 'descargarMemo()', rev)}</div>`;
}

// Plano y BDI: el dibujo guardado en Dibujar que va en el Word, con lo que se ve y qué lleva
function planoYBdi(ctx) {
  const v = ctx.est.dibujo; const x = ctx.dibujo; const lista = dibujosParaCaso(state.dibujos, ctx.caso); const suyos = lista.filter(d => d.delCaso).slice(0, 3);
  const datos = d => esc([d.referencia, d.editado ? `${dma(d.editado.fecha)}, ${d.editado.por || ''}`.replace(/, $/, '') : ''].filter(Boolean).join(' · '));
  const elegir = texto => (lista.length ? `<div class="pc-otro"><select id="memo-dibujo" aria-label="${texto}" onchange="elegirDibujoCaso(this.value)"><option value="">${texto}</option>${lista.map(d => opcion(d.id, [d.nombre, d.referencia].filter(Boolean).join(', '), '')).join('')}</select></div>` : '');
  if (!v?.id) return caja('Plano y BDI', '', `<p class="cft-nota">El plano (hoy y la propuesta) y la tabla BDI salen del dibujo del caso y van solos en el Word.</p>
    ${suyos.map(d => `<div class="pc-dib"><div><b>${esc(d.nombre)}</b><small>${datos(d)}</small></div>${boton('Usar este', `elegirDibujoCaso(${jsArg(d.id)})`)}</div>`).join('')}
    <div class="pc-acc">${boton(`${ic('plus')} Dibujar el plano`, 'dibujarCaso()', suyos.length > 0)}${elegir(suyos.length ? 'Usar otro dibujo' : 'Usar un dibujo guardado')}</div>`, 'plano-caso');
  const d = state.dibujos?.[v.id]; const chip = (k, on, t) => `<button type="button" class="memo-chip ${on ? 'on' : ''}" aria-pressed="${on}" onclick="setDibujoCaso('${k}', ${!on})">${t}</button>`;
  const cuerpo = !x || x.cargando ? '<p class="cft-nota">Cargando el dibujo…</p>' : x.hoja ? `<button type="button" class="pc-hoja" aria-label="Abrir el plano en Dibujar" onclick="dibujarCaso(${jsArg(v.id)})">${x.hoja.svg.replace('<svg ', '<svg aria-hidden="true" ')}</button>
    <div class="memo-cont-g">${chip('plano', llevaPlano(ctx.est, x), 'Plano')}${x.filas.length ? chip('bdi', llevaBdi(ctx.est, x), `BDI, ${x.filas.length} ${x.filas.length === 1 ? 'fila' : 'filas'}`) : '<span class="pc-sin">Sin BDI: el dibujo no tiene trabajos marcados</span>'}</div>` : aviso(x.falta ? 'Este dibujo ya no está guardado.' : x.error ? 'No se pudo leer el dibujo: revisa la conexión.' : 'El dibujo todavía no tiene red.', 'amarillo');
  return caja('Plano y BDI', '', `<div class="pc-dib"><div><b>${esc(d?.nombre || v.nombre)}</b><small>${d ? datos(d) : ''}</small></div></div>${cuerpo}
    <div class="pc-acc">${d ? boton('Abrir en Dibujar', `dibujarCaso(${jsArg(v.id)})`, true) : ''}${boton('Quitar del memo', "elegirDibujoCaso('')", true)}</div>`, 'plano-caso');
}

// Contenido de los anexos: qué va de cada punto (pedido del equipo); lo que no se marca no sale, ni su texto ni su gráfica
function contenidoAnexos(ctx) {
  const lista = ctx.puntos.filter(p => p.analisis); if (!lista.length) return '';
  const chip = (on, accion, t) => `<button type="button" class="memo-chip ${on ? 'on' : ''}" aria-pressed="${on}" onclick="${accion}">${t}</button>`;
  const puntos = lista.map(p => {
    const items = CONTENIDO_PUNTO.filter(c => !c.soloConDemanda || p.analisis.demanda); const grupos = [...new Set(items.map(c => c.grupo))];
    const nombre = p.rol === 'usuario' ? `Usuario ${ctx.caso.nc ? `NC${String(ctx.caso.nc).replace(/^NC/i, '')}` : ''}` : p.nombre || ROLES_PUNTO[p.rol];
    return `<div class="memo-cont-pt" data-pid="${esc(p.pid)}"><b>${esc(nombre)}</b>${grupos.map(g => `<div class="memo-cont-g"><span>${g}</span>${items.filter(c => c.grupo === g).map(c => chip(incluye(p, c.clave), `setIncluirPunto('${p.pid}', '${c.clave}', ${!incluye(p, c.clave)})`, c.nombre)).join('')}</div>`).join('')}</div>`;
  }).join('');
  return caja('Contenido de los anexos', '', `<p class="cft-nota">Lo que no marques no sale en el memo, ni su texto ni su gráfica.</p><div class="memo-contenido">${puntos}
    <div class="memo-cont-pt"><b>Simulación del cambio de TAP</b><div class="memo-cont-g">${CONTENIDO_SIMULACION.map(c => chip(incluyeSimulacion(ctx.est, c.clave), `setSimulacionMemo('${c.clave}', ${!incluyeSimulacion(ctx.est, c.clave)})`, c.nombre)).join('')}</div></div></div>`);
}

// ── Memo de cierre ── cuando la remedición sale DT: trabajos ejecutados, frase de cierre y Word
export function bloqueCierre(e, ctx) {
  const cierre = ctx.est.cierre || {}; const memo = ctx.est.memo || {}; const rem = remedicionEstudio(e); const fecha = cierre.fecha || hoyLocal();
  const prop = codigoPropuesto({ ...cierre, fecha });
  const m = modeloCierre(ctx, rem, { fecha, codigoCPTI: cierre.codigo || prop.codigo, firmantes: firmantesMemo() }); const rev = revisarCierre(ctx, rem, m);
  const volver = k => (cierre.textos?.[k] ? `<button type="button" class="eqf-link" onclick="setCierre('textos/${k}', '')">Volver al sugerido</button>` : '');
  const remedicion = rem
    ? `<div class="eqf-datos rem-datos"><div><small>Remedición</small><b>${esc(rem.codigo)}</b></div>${rem.fecha ? `<div><small>Fecha</small><b>${dma(rem.fecha)}</b></div>` : ''}<div><small>FebNoPer</small><b>${rem.febNoPer !== null ? `${esc(rem.febNoPer)} %` : 'Sin dato'} ${rem.dt === true ? pil('dis', 'DT') : rem.dt === false ? pil('roj', 'FT') : ''}</b></div></div>`
    : `<p class="cft-nota">Todavía no hay remedición analizada: ${e.tipo === 'reclamo' ? 'analiza la medición RE2 en el expediente' : 'sube su TXT en el seguimiento FT del caso'}.</p>`;
  // Antes y después: lo mismo que lleva la primera hoja de los anexos del Word
  const ad = antesDespues(ctx, rem); const corto = v => esc({ 'FUERA DE TOLERANCIA': 'FT', 'DENTRO DE TOLERANCIA': 'DT' }[v] || v);
  const comparacion = ad ? caja('Antes y después', '', `<div class="est-ancha"><table class="est-val cierre-ad"><thead><tr><th></th><th>Antes</th><th>Después</th><th>Cambio</th></tr></thead><tbody>${ad.filas.map(f => `<tr><td>${esc(f.l)}</td><td class="${f.clave ? (ad.ftAntes ? 'ft mal' : 'dt bien') : ''}">${corto(f.a)}</td><td class="${f.clave ? (ad.ftDespues ? 'ft mal' : 'dt bien') : ''}">${corto(f.b)}</td><td>${esc(f.c)}</td></tr>`).join('')}</tbody></table></div>
    <p class="cft-nota">Va al inicio de los anexos del Word, con los dos perfiles de tensión en la misma escala.</p>`) : '';
  const trabajos = trabajosCierre(cierre).map(t => { const id = jsArg(t.id); const poner = k => `onchange="setTrabajoCierre(${id}, '${k}', this.value)"`; return `<div class="cierre-trabajo">
      <input class="ct-texto" id="ct-${esc(t.id)}-texto" aria-label="Trabajo" value="${esc(t.texto)}" placeholder="Cambio de la unidad…" ${poner('texto')}>
      <input class="ct-wo" id="ct-${esc(t.id)}-wo" aria-label="Orden de trabajo" value="${esc(t.wo)}" placeholder="WO-000000" ${poner('wo')}>
      <input class="ct-fecha" id="ct-${esc(t.id)}-fecha" aria-label="Fecha del trabajo" type="date" value="${esc(t.fecha)}" ${poner('fecha')}>
      <button type="button" class="ct-quitar" title="Quitar trabajo" aria-label="Quitar trabajo" onclick="quitarTrabajoCierre(${id})">${ic('x')}</button></div>`; }).join('');
  const ejecutados = `<div class="cierre-trabajos">${trabajos || '<p class="cft-nota">Agrega los trabajos que se ejecutaron, o trae las recomendaciones del memo CPT I y deja las que se hicieron.</p>'}</div>
    <div class="exped-bot dos">${boton('Traer las recomendaciones del memo CPT I', 'traerRecomendacionesCierre()', true)}${boton('Agregar trabajo', 'agregarTrabajoCierre()', true)}</div>`;
  const datos = `<div class="cft-form">${remedicion}<div class="cft-par est-tres">${campo('Unidad nueva (kVA)', `<input id="cierre-unidad" inputmode="decimal" value="${esc(cierre.unidadNueva)}" onchange="setCierre('unidadNueva', this.value)">`)}
    ${campo('Posición final del TAP', `<input id="cierre-tap" value="${esc(cierre.tapFinal)}" onchange="setCierre('tapFinal', this.value)">`)}
    ${campo('Fecha del memo', `<input id="cierre-fecha" type="date" value="${esc(fecha)}" onchange="setCierre('fecha', this.value)">`)}${codigoDe(cierre, prop, 'cierre', 'setCierre', fecha, e)}</div>${memo.codigo && !cierre.codigo ? `<button type="button" class="eqf-link cierre-mismo" onclick="setCierre('codigo', ${jsArg(memo.codigo)})">Usar el mismo código del primer memo, ${esc(memo.codigo)}</button>` : ''}</div>`;
  const textos = `<div class="cft-form">${campo('Resumen del problema original (un párrafo por línea)', texto('cierre-resumen', 6, cierre.textos?.resumen || m.resumen.join('\n'), "setCierre('textos/resumen', this.value)", 'Resumen del problema original'), volver('resumen'))}
    ${campo('Trabajos ejecutados', texto('cierre-trabajos-texto', 4, cierre.textos?.trabajos || textoTrabajos(cierre).join('\n'), "setCierre('textos/trabajos', this.value)", 'Texto de los trabajos ejecutados'), volver('trabajos'))}
    ${campo('Frase de cierre', texto('cierre-frase', 4, cierre.textos?.frase || textoFraseCierre(rem), "setCierre('textos/frase', this.value)", 'Frase de cierre'), volver('frase'))}
    ${memo.codigo ? '' : '<p class="cft-nota">La apertura, la región y el alimentador se toman del memo CPT I del caso.</p>'}</div>`;
  return `<div class="est-cierre">${revision(rev, 'Revisión sin observaciones.')}${caja('Memo de cierre', descargado(cierre), datos)}${caja('Trabajos ejecutados', '', ejecutados)}${comparacion}${cajaPrevisto(e)}${caja('Textos', '', textos)}${descargar('Descargar memo de cierre (Word)', 'descargarCierre()', rev)}</div>`;
}

// ── Fotografías ── (ficha por punto): secciones con sus fotos, pie, números marcados y leyenda
export function bloqueFotosMemo(e, est) {
  const secs = numerarFotos(seccionesFotos(est.fotos)); const src = e.fotosSrc || {};
  const faltan = ANEXOS_FOTO.filter(ax => !secs.some(x => x.anexo === ax.clave));
  const mini = (t, onclick, { nombre = '', apagado = false, clase = '' } = {}) => `<button type="button" class="eqf-mini ${clase}" ${nombre ? `title="${nombre}" aria-label="${nombre}"` : ''} ${apagado ? 'disabled' : ''} onclick="${onclick}">${t}</button>`;
  let html = caja('Fotografías', '', `<p class="cft-nota">Una sección por punto: transformador, P13, medidor… Van en el memo y en el informe no procedente con la forma que elijas. Para poner un número sobre una foto toca Marcar y luego el lugar.</p>
    ${est.fotosQuitadas && !secs.length ? `<div class="cft-av azul">${ic('info')}<span>Las ${esc(est.fotosQuitadas.n)} fotos se quitaron de la app el ${dma(est.fotosQuitadas.fecha)} al cerrar el caso: van en el Word del memo que se descargó.</span></div>` : ''}
    ${secs.length ? '' : '<p class="cft-nota">Sin fotos, el memo deja el recuadro para pegarlas.</p>'}
    <div class="fs-anexos">${boton(`${ic('plus')} Sección`, 'agregarSeccionFoto()')}${faltan.map(ax => boton(`${ic('plus')} ${ax.titulo}`, `agregarAnexoFoto(${jsArg(ax.clave)})`, true)).join('')}</div>`, 'est-fotos');
  secs.forEach((sec, si) => {
    const sid = jsArg(sec.sid); const ley = leyendaSeccion(sec); const forma = formaSeccion(sec);
    const usados = [...new Set(sec.fotos.flatMap(x => x.marcas.map(m => Number(m.n))))].sort((a, b) => a - b); const nuevo = siguienteMarca(sec); const nSel = e.marcaN || nuevo;
    const fotos = sec.fotos.map((f, fi) => {
      const fid = jsArg(f.fid); const marcando = e.fotoMarcar === f.fid; const chip = (n, t) => `<button type="button" class="lev-chip ${nSel === n ? 'on' : ''}" onclick="elegirNumeroMarca(${n})">${t}</button>`;
      return `<div class="fs-foto ${forma === 'grande2' && fi % 3 === 0 ? 'grande' : ''}" data-fid="${esc(f.fid)}">
        <div class="fs-img ${marcando ? 'marcando' : ''}" onclick="tocarFoto(event, ${fid})">${src[f.fid] ? `<img src="${src[f.fid]}" alt="Foto ${f.numero}">` : '<div class="fs-sin">Cargando…</div>'}
          ${f.marcas.map(m => `<span class="fs-marca" style="left:${m.x * 100}%;top:${m.y * 100}%" ${marcando ? `title="Quitar" onclick="quitarMarca(event, ${fid}, ${jsArg(m.mid)})"` : ''}>${esc(m.n)}</span>`).join('')}</div>
        <label class="fs-pie"><b>${f.numero ? `Foto ${f.numero}` : 'Pie'}</b><input id="pie-${esc(f.fid)}" value="${esc(f.pie || '')}" placeholder="Pie de la foto" onchange="setFoto(${fid}, 'pie', this.value)"></label>
        <div class="fs-acc">${mini(ic('chevron-left'), `moverFoto(${fid}, -1)`, { nombre: 'Antes', apagado: !fi })}${mini(ic('chevron-right'), `moverFoto(${fid}, 1)`, { nombre: 'Después', apagado: fi === sec.fotos.length - 1 })}${mini(marcando ? 'Listo' : 'Marcar', `marcarFoto(${fid})`, { clase: marcando ? 'on' : '' })}${mini('Quitar', `quitarFoto(${fid})`, { clase: 'rojo' })}</div>
        ${marcando ? `<div class="fs-numeros"><span>Número:</span>${usados.map(n => chip(n, n)).join('')}${chip(nuevo, `Nuevo (${nuevo})`)}<small>Toca la foto donde va; toca un número puesto para quitarlo.</small></div>` : ''}</div>`;
    }).join('');
    html += `<section class="eqf-caja fs-sec" data-sid="${esc(sec.sid)}"><div class="fs-sec-cab">
        <input id="fs-t-${esc(sec.sid)}" class="fs-titulo" value="${esc(sec.titulo || '')}" aria-label="Título de la sección" placeholder="Título (Transformador DS104107, Punto P13…)" ${sec.anexo ? 'readonly title="Anexo del memo"' : ''} onchange="setSeccionFoto(${sid}, 'titulo', this.value)">
        <input id="fs-d-${esc(sec.sid)}" class="fs-dato" value="${esc(sec.dato || '')}" aria-label="Dato de la sección" placeholder="Dato a la derecha (P1, 75 kVA, TAP 3)" onchange="setSeccionFoto(${sid}, 'dato', this.value)"></div>
      <textarea id="fs-r-${esc(sec.sid)}" class="fs-resumen" rows="2" aria-label="Resumen de la sección" placeholder="Resumen corto de lo encontrado (opcional)" onchange="setSeccionFoto(${sid}, 'resumen', this.value)">${esc(sec.resumen || '')}</textarea>
      <div class="fs-formas">${Object.entries(FORMAS_FOTOS).map(([k, f]) => `<button type="button" class="fs-forma ${forma === k ? 'on' : ''}" data-forma="${k}" onclick="setSeccionFoto(${sid}, 'forma', ${jsArg(k)})"><span class="fs-ic fs-ic-${k}">${'<i></i>'.repeat({ grande2: 3, una: 1, dos: 2, cuatro: 4, tres: 3 }[k])}</span>${f.nombre}</button>`).join('')}</div>
      <div class="fs-fotos fs-forma-${forma}">${fotos}<label class="fs-subir">${ic('subir')} Agregar fotos<input type="file" accept="image/*" multiple hidden onchange="subirFotos(${sid}, this.files); this.value=''"></label></div>
      ${ley.length ? `<div class="fs-leyenda"><div class="fs-leyenda-t">Leyenda</div>${ley.map(l => `<label><span class="fs-marca fija">${l.n}</span><input id="fs-l-${esc(sec.sid)}-${l.n}" value="${esc(sec.leyenda?.[l.n] || '')}" placeholder="Qué señala el ${l.n}" onchange="setLeyendaFoto(${sid}, ${l.n}, this.value)"></label>`).join('')}</div>` : ''}
      <div class="fs-sec-acc">${mini('Subir', `moverSeccionFoto(${sid}, -1)`, { nombre: 'Subir sección', apagado: !si })}${mini('Bajar', `moverSeccionFoto(${sid}, 1)`, { nombre: 'Bajar sección', apagado: si === secs.length - 1 })}${mini('Quitar sección', `quitarSeccionFoto(${sid})`, { clase: 'rojo' })}</div></section>`;
  });
  return html;
}
