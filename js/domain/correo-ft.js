// Correo de aviso a DELSUR de un caso FT (campaña o reclamo). Función pura.
// Confirmado por el equipo: uno por caso, los destinatarios los pone quien lo envía, lleva la gráfica de voltaje y es el
// mismo para campañas y reclamos (MT y BT). Se manda antes de cualquier estudio: solo es para que estén enterados.
const dmy = iso => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '');
const num = (v, dec = 2) => Number(v).toLocaleString('es-SV', { minimumFractionDigits: dec, maximumFractionDigits: dec });

// d: { tipo: 'campana' | 'reclamo', codigo, campana, area, nombre, nc, direccion, ct, medidor, alimentador, lat, lng,
//      febNoPer (%), desde, hasta ('dd/mm/aaaa'), inicio, limite (ISO), dias, nominal, tol (fracción), firma }
export const ALIMENTADOR_FALTA = '(escribir el alimentador)';
export function correoAvisoFT(d) {
  const bt = d.area === 'CPT BT';
  const feb = d.febNoPer === '' || d.febNoPer == null || Number.isNaN(Number(d.febNoPer)) ? null : Number(d.febNoPer);
  const asunto = [`Caso FT ${d.codigo}`, feb !== null ? `FebNoPer ${num(feb)} %` : '', d.tipo === 'reclamo' ? `Reclamo ${d.area}` : [d.area, d.campana].filter(Boolean).join(' ')]
    .filter(Boolean).join(' · ');
  const quien = d.tipo === 'reclamo' ? `el reclamo ${d.codigo}${d.area ? ` (${d.area})` : ''}` : `el caso ${d.codigo} de la campaña ${[d.area, d.campana].filter(Boolean).join(' de ')}`;
  const l = [];
  l.push('Buenos días:', '');
  l.push(`Les informamos que ${quien} resultó fuera de tolerancia en la medición de regulación de tensión.`, '');
  l.push('Datos del usuario');
  if (d.nombre) l.push(`- Nombre: ${d.nombre}`);
  if (d.nc) l.push(`- NC: ${d.nc}`);
  if (d.direccion) l.push(`- Dirección: ${d.direccion}`);
  const red = [d.ct ? `${bt ? 'CT/DS' : 'CT'}: ${d.ct}` : '', d.medidor ? `Medidor: ${d.medidor}` : ''].filter(Boolean);
  if (red.length) l.push(`- ${red.join(' · ')}`);
  // El alimentador siempre va (pedido del equipo: es un dato importante); si el caso no lo tiene se deja para escribirlo
  l.push(`- Alimentador: ${d.alimentador || ALIMENTADOR_FALTA}`);
  const hayGPS = d.lat !== '' && d.lat != null && d.lng !== '' && d.lng != null;
  if (hayGPS) l.push(`- Ubicación: ${d.lat}, ${d.lng} (https://www.google.com/maps?q=${d.lat},${d.lng})`);
  l.push('', 'Resultado de la medición');
  if (d.desde) l.push(`- Medición del ${d.desde}${d.hasta ? ` al ${d.hasta}` : ''}`);
  if (feb !== null) l.push(`- FebNoPer: ${num(feb)} % (límite 5 %)`);
  if (d.nominal && d.tol) {
    const inf = d.nominal * (1 - d.tol); const sup = d.nominal * (1 + d.tol);
    const dec = d.nominal >= 1000 ? 0 : 1;
    l.push(`- Tensión nominal ${num(d.nominal, 0)} V, banda ±${num(d.tol * 100, 0)} % (${num(inf, dec)} a ${num(sup, dec)} V)`);
  }
  if (d.inicio && d.limite) l.push(`- Plazo: 90 días desde la instalación (${dmy(d.inicio)}), vence el ${dmy(d.limite)}${d.dias != null ? `. Va en el día ${d.dias} de 90` : ''}.`);
  l.push('', 'Se adjunta la gráfica de voltaje.', '', 'Quedamos atentos a cualquier consulta.', '', 'Saludos,');
  if (d.firma) l.push(d.firma);
  return { asunto, texto: l.join('\n') };
}

// Fecha 'dd/mm/aaaa' de un inicio o fin del TXT ("dd/mm/aaaa hh:mm:ss", a veces entre comillas)
export const fechaDelTXT = s => (String(s || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/) || []).slice(1).map((x, i) => (i < 2 ? x.padStart(2, '0') : x)).join('/');
