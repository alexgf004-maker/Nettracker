// Pestaña Instalaciones
import { SEDES, USUARIOS, isAdmin, userArea } from '../config.js';
import { state } from '../state.js';
import { badgeSt } from '../ui.js';
import { calcSt, daysUntil, escapeHtml, fmtDate, today, jsArg } from '../utils.js';
import { heroSeccion } from './componentes.js';
import { botonFirmas } from './firma.js';
import { avisoRemedicionHTML } from './ft.js';
import { descargable } from '../actions/descargas.js';
import { planillaDisponible } from '../actions/planilla.js';

// Datos para la planilla de instalación y retiro: si el código está en la base se completan solos (y se pueden
// corregir); si no, son opcionales: se marcan "Generar planilla" y se escriben a mano
function seccionPlanilla(f) {
  const p = f.planilla || {};
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  let html = '<div class="form-section"><div class="form-section-title">Planilla de instalación y retiro</div>';
  if (f.planillaOrigen) html += `<div class="aviso aviso-verde" style="margin-bottom:10px"><i class="ic ic-check"></i> ${esc(f.caso)} está en la base (${esc(f.planillaOrigen)}): los datos se completaron solos. Revísalos y corrige si hace falta.</div>`;
  else html += `<label class="check-planilla"><input type="checkbox" ${f.conPlanilla ? 'checked' : ''} onchange="setField('conPlanilla', this.checked)"> Generar planilla para esta instalación<small>El código no está en la base: marca si quieres la planilla y llena los datos del usuario.</small></label>`;
  if (f.conPlanilla) {
    const campo = (k, label, ph = '') => `<div class="field"><label>${label}</label><input value="${esc(p[k])}" placeholder="${ph}" oninput="setPlanillaCampo(${jsArg(k)}, this.value)"></div>`;
    html += campo('nombre', 'Nombre del usuario') + '<div class="row">' + campo('nc', 'ID Usuario (NC)') + campo('medidor', 'Código del medidor') + '</div>';
    html += campo('direccion', 'Dirección') + campo('centro', 'Centro MT/BT ó Corte', 'CT o DS');
    html += `<div class="row"><div class="field"><label>Tipo de instalación</label><div class="segmento segmento-ancho">${[['M', 'Monofásico'], ['M2', 'Bifásico'], ['T', 'Trifásico']].map(([k, l]) => `<button type="button" class="${p.tipo === k ? 'active' : ''}" onclick="setPlanillaCampo('tipo', ${jsArg(p.tipo === k ? '' : k)})">${l}</button>`).join('')}</div></div>`;
    html += `<div class="field"><label>Tensión de servicio (V)</label><input inputmode="decimal" placeholder="Ej. 120/240" value="${esc(f.tensionServicio)}" oninput="setField('tensionServicio', this.value)"></div></div>`;
  }
  return html + '</div>';
}

export function renderInstalaciones() {
  let html = '';
  const counts = {
    TODOS: state.records.length,
    ACTIVO: state.records.filter(r => calcSt(r) === 'ACTIVO').length,
    PROXIMO: state.records.filter(r => calcSt(r) === 'PROXIMO').length,
    VENCIDO: state.records.filter(r => calcSt(r) === 'VENCIDO').length,
    RETIRADO: state.records.filter(r => r.retirado).length,
    PROGRAMADO: state.records.filter(r => calcSt(r) === 'PROGRAMADO').length
  };

  // Pre-compute filtered records by instTab for instalaciones
  const instTabFilter = state.instTab === 'cpt_mt' ? 'CPT MT' : state.instTab === 'cpt_bt' ? 'CPT BT' : 'Campos y Servicios';
  const recordsFiltrados = state.records.filter(r => {
    if ((r.areaInstalacion || 'CPT MT') !== instTabFilter) return false;
    if (state.instTab === 'campos' && state.camposFiltro !== 'TODOS') {
      const beneficiaria = r.areaBeneficiaria || (r.creadoPor ? (USUARIOS.find(u=>u.nombre===r.creadoPor)?.area || '') : '');
      if (beneficiaria !== state.camposFiltro) return false;
    }
    return true;
  });
  const countsFiltrados = {
    TODOS: recordsFiltrados.length,
    ACTIVO: recordsFiltrados.filter(r => calcSt(r) === 'ACTIVO').length,
    PROXIMO: recordsFiltrados.filter(r => calcSt(r) === 'PROXIMO').length,
    VENCIDO: recordsFiltrados.filter(r => calcSt(r) === 'VENCIDO').length,
    RETIRADO: recordsFiltrados.filter(r => r.retirado).length,
    PROGRAMADO: recordsFiltrados.filter(r => calcSt(r) === 'PROGRAMADO').length
  };

  if (state.view === 'lista') {
    const filtered = recordsFiltrados.filter(r => {
      if (state.filterStatus !== 'TODOS' && calcSt(r) !== state.filterStatus) return false;
      if (state.search) { const q = state.search.toLowerCase(); return (r.serie||'').toLowerCase().includes(q) || (r.caso||'').toLowerCase().includes(q) || (r.lugar||'').toLowerCase().includes(q); }
      return true;
    });
    // Sub-tabs
    const subTabs = [{key:'cpt_mt',label:'<i class=ic-instalaciones></i> CPT MT'},{key:'cpt_bt',label:'<i class=ic-instalaciones></i> CPT BT'},{key:'campos',label:'<i class=ic-casco></i> Campos y Serv.'}];
    html += '<div style="display:flex;background:var(--white);border-bottom:1px solid var(--border);padding:0 16px">';
    subTabs.forEach(t => {
      const active = state.instTab === t.key;
      html += "<button onclick=\"setInstTab('"+t.key+"')\" style=\"flex:1;padding:12px 4px;border:none;background:none;font-family:var(--font);font-size:12px;font-weight:700;color:"+(active?'var(--primary)':'var(--text3)')+";cursor:pointer;border-bottom:2px solid "+(active?'var(--primary)':'transparent')+";transition:all .15s\">"+t.label+"</button>";
    });
    html += '</div>';
    if (state.instTab === 'campos') {
      html += '<div style="display:flex;gap:6px;padding:8px 16px;background:var(--white);border-bottom:1px solid var(--border)">';
      ['TODOS','CPT MT','CPT BT'].forEach(f => {
        const ac = state.camposFiltro === f;
        html += '<button onclick="setCamposFiltro(\''+f+'\')" style="padding:5px 14px;border-radius:20px;border:1.5px solid '+(ac?'var(--primary)':'var(--border)')+';background:'+(ac?'var(--primary)':'#fff')+';color:'+(ac?'#fff':'var(--text3)')+';font-family:var(--font);font-size:11px;font-weight:700;cursor:pointer">'+(f==='TODOS'?'Todos':f)+'</button>';
      });
      html += '</div>';
    }

    const ua = userArea();
    const miArea = state.records.filter(r => (r.areaInstalacion || 'CPT MT') === ua);
    const nActivos = miArea.filter(r => calcSt(r) === 'ACTIVO').length;
    const nHoy = miArea.filter(r => !r.retirado && r.fechaRetiro === today()).length;
    const nSemana = miArea.filter(r => !r.retirado && daysUntil(r.fechaRetiro) <= 7 && daysUntil(r.fechaRetiro) > 0).length;
    const fecha = new Date().toLocaleDateString('es-SV', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, c => c.toUpperCase());
    html += `<div class="content">${heroSeccion({
      eyebrow: 'Herramientas', titulo: 'Instalaciones', sub: fecha + (nHoy ? ` · <b>hay retiros de ${ua} programados para hoy</b>` : ''),
      kpis: [{ v: nActivos, l: 'Activos ' + ua }, { v: nHoy, l: 'Retiros hoy', alerta: nHoy > 0 }, { v: nSemana, l: 'Retiros esta semana' }],
    })}
        <div class="stats-bar">
          ${['TODOS','ACTIVO','PROXIMO','VENCIDO','RETIRADO'].map(s => `
            <div class="stat-chip ${state.filterStatus===s?'active':''}" onclick="setFilter(${jsArg(s)})" style="color:${s==='TODOS'?'var(--blue)':s==='ACTIVO'?'var(--green)':s==='PROXIMO'?'var(--yellow)':s==='VENCIDO'?'var(--red)':'var(--gray)'}">
              <span class="stat-num">${countsFiltrados[s]??counts[s]}</span>
              <span class="stat-label">${s==='TODOS'?'Total':s==='ACTIVO'?'Activos':s==='VENCIDO'?'Vencidos':s==='PROXIMO'?'Próximos':'Retirados'}</span>
            </div>`).join('')}
        </div>
        <div class="search-wrap"><span class="search-icon"><i class=ic-buscar></i></span>
          <input class="search-input" placeholder="Buscar serie, caso, lugar..." value="${state.search}" oninput="setSearch(this.value)" ${state.search?'data-active="true"':''}>
        </div>`;
    // Descargas en bloque: los equipos de la lista que se ven y se pueden descargar
    state.instDescargables = filtered.filter(descargable).map(r => r.id);
    if (state.instDescargables.length) html += `<button class="b b-g inst-descargas" onclick="abrirDescargaInstalaciones()"><i class="ic ic-descargar"></i> Registrar descargas en bloque (${state.instDescargables.length})</button>`;
    if (filtered.length === 0) {
      html += `<div class="empty"><div class="empty-icon"><i class=ic-antena></i></div>
          <div class="empty-text">${state.records.length === 0 ? 'Sin instalaciones registrados' : 'Sin resultados'}</div>
          ${state.records.length === 0 ? `<button class="btn btn-primary" style="max-width:240px;margin:0 auto" onclick="newInstall()">+ Registrar instalación</button>` : ''}
        </div>`;
    } else {
      html += `<div class="list">`;
      filtered.forEach(r => {
        const st = calcSt(r);
        const stCard = calcSt(r);
        const dias = !r.retirado ? daysUntil(r.fechaRetiro) : null;
        const diasInst = stCard === 'PROGRAMADO' ? daysUntil(r.fechaInstalacion) : null;
        const dc = dias === null ? '' : dias <= 0 ? 'color:var(--red)' : dias <= 3 ? 'color:var(--yellow)' : 'color:var(--text3)';
        const dt = diasInst !== null ? `en ${diasInst}d` : dias === null ? '' : dias === 0 ? 'Hoy' : dias < 0 ? `${Math.abs(dias)}d vencido` : `en ${dias}d`;
        const stripe = stCard==='ACTIVO'?'':stCard==='PROXIMO'?' yellow':stCard==='PROGRAMADO'?' purple':' gray';
        html += `<div onclick="openDetail(${jsArg(r.id)})" style="background:var(--white);border:1px solid var(--border);border-left:3px solid ${stCard==='ACTIVO'?'var(--green)':stCard==='PROXIMO'?'var(--yellow)':stCard==='PROGRAMADO'?'#7c3aed':'var(--border2)'};border-radius:12px;padding:10px 14px;cursor:pointer;box-shadow:var(--shadow);margin-bottom:8px">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:3px">
              <div style="display:flex;align-items:center;gap:6px"><div style="font-family:var(--mono);font-size:14px;font-weight:800;color:var(--text)">${r.serie||'—'}</div>${(()=>{const eq=state.equipos.find(e=>e.id===r.equipoId);return eq&&eq.vineta?'<span style="font-size:10px;color:var(--text3);font-family:var(--mono);background:var(--border2);padding:2px 6px;border-radius:4px"><i class=ic-etiqueta></i>'+eq.vineta+'</span>':''})()}</div>
              ${badgeSt(stCard)}
            </div>
            <div style="font-size:11px;color:var(--text3);margin-bottom:4px">#${r.caso}${r.modelo?' · '+r.modelo:''}</div>
            <div style="display:flex;justify-content:space-between;align-items:center">
              <div style="font-size:12px;color:var(--text2)"><i class=ic-map-pin></i> ${r.lugar||'Sin ubicación'}</div>
              <span style="font-size:10px;color:var(--text3)">${r.areaInstalacion||'CPT MT'}</span>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-top:5px;padding-top:5px;border-top:1px solid var(--border2)">
              <span style="font-size:11px;color:var(--text3)">↩ ${fmtDate(r.fechaRetiro)}</span>
              <span style="font-size:11px;font-weight:700;${dc}">${dt}</span>
            </div>
          </div>`;
      });
      // Legend
        
      html += `</div>`;
    }
    html += `</div>`;
  }

  else if (state.view === 'form') {
    const selEq = state.form.equipoId ? state.equipos.find(e => e.id === state.form.equipoId) : null;
    html += `<div class="content">
        <div class="page-title">${state.editId ? 'Editar instalación' : 'Nueva instalación'}</div>
        <div class="form-section">
          <div class="form-section-title">Equipo</div>
          <div class="field"><label>Seleccionar equipo *</label>
            ${selEq ? `<div class="equipo-preview">
              <div><div style="font-weight:700;font-family:var(--mono)">${selEq.serie}</div><div style="font-size:12px;color:var(--text3)">${selEq.modelo}</div></div>
              <button class="change-btn" onclick="openSelector()">Cambiar</button>
            </div>` : `<button class="btn btn-secondary" style="border-color:#c7d5fd;color:var(--blue);background:var(--blue-light)" onclick="openSelector()"><i class=ic-equipos></i> Elegir del inventario</button>`}
          </div>
        </div>
        <div class="form-section">
          <div class="form-section-title">Caso</div>
          <div class="field"><label>Código de caso / campaña *</label>
            <input placeholder="Ej: CR1D2025201" value="${state.form.caso}" oninput="setField('caso',this.value)" onchange="autocompletarPlanilla()">
          </div>
          <div id="aviso-remedicion">${avisoRemedicionHTML(state.form.caso)}</div>
        </div>
        ${seccionPlanilla(state.form)}
        <div class="form-section">
          <div class="form-section-title">Ubicación</div>
          <div class="loc-toggle">
            <button class="loc-tab ${state.locMode==='gps'?'active':''}" onclick="setLocMode('gps')"><i class=ic-map-pin></i> GPS</button>
            <button class="loc-tab ${state.locMode==='manual'?'active':''}" onclick="setLocMode('manual')"><i class=ic-editar></i> Manual</button>
          </div>
          ${state.locMode === 'gps' ? `
            <div class="field">
              <button class="gps-btn" id="gps-btn" onclick="triggerGPS()"><i class=ic-map-pin></i> Capturar ubicación GPS</button>
              ${state.form.lat ? `<div class="gps-tag"><i class=ic-satelite></i> ${state.form.lat}, ${state.form.lng}</div>` : ''}
            </div>
            <div class="field"><label>Descripción del lugar</label>
              <input placeholder="Ej: Quezaltepeque / Edificio Central" value="${state.form.lugar}" oninput="setField('lugar',this.value)">
            </div>` : `
            <div class="field"><label>Descripción del lugar *</label>
              <input placeholder="Ej: Quezaltepeque / Edificio Central" value="${state.form.lugar}" oninput="setField('lugar',this.value)">
            </div>
            <div class="row">
              <div class="field"><label>Latitud (opcional)</label><input placeholder="13.8333" value="${state.form.lat||''}" oninput="setField('lat',this.value)"></div>
              <div class="field"><label>Longitud (opcional)</label><input placeholder="-89.2833" value="${state.form.lng||''}" oninput="setField('lng',this.value)"></div>
            </div>`}
        </div>
        <div class="form-section">
          <div class="form-section-title">Fechas</div>
          <div class="row">
            <div class="field"><label>Instalaciones</label><input type="date" value="${state.form.fechaInstalacion}" oninput="setField('fechaInstalacion',this.value)"></div>
            <div class="field"><label>Hora de inicio</label><input type="time" value="${state.form.horaInstalacion || ''}" oninput="setField('horaInstalacion',this.value)"></div>
          </div>
          ${state.editId ? '' : '<div class="page-sub" style="margin:-4px 0 10px">La hora de inicio se tomó al abrir este formulario (cuando empezaste la instalación), no al tocar Registrar. Si empezaste antes, cámbiala.</div>'}
          <div class="field"><label>Retiro *</label><input type="date" value="${state.form.fechaRetiro}" oninput="setField('fechaRetiro',this.value)"></div>
        </div>
        <div class="form-section">
          <div class="form-section-title">Área que instala</div>
          <div class="field">
            <div style="display:flex;gap:8px">
              ${['CPT MT','CPT BT','Campos y Servicios'].map(a => {
              const sel = state.form.areaInstalacion === a;
              return '<div onclick="setField(\'areaInstalacion\',\''+a+'\')" style="flex:1;padding:9px 4px;border-radius:10px;border:2px solid '+(sel?'var(--primary)':'var(--border)')+';background:'+(sel?'var(--primary-light)':'#fff')+';text-align:center;cursor:pointer;font-size:11px;font-weight:700;color:'+(sel?'var(--primary)':'var(--text3)')+'">'+a+'</div>';
            }).join('')}
            </div>
          </div>
        </div>
        <div class="form-section">
          <div class="form-section-title">Sede de salida</div>
          <div class="field"><label>¿De qué sede sale el equipo?</label>
            <select oninput="setField('sede',this.value)" style="background-image:url('data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2212%22 height=%2212%22 viewBox=%220 0 12 12%22%3E%3Cpath fill=%2294a3b8%22 d=%22M6 8L1 3h10z%22/%3E%3C/svg%3E');background-repeat:no-repeat;background-position:right 14px center;padding-right:36px;appearance:none">
              ${SEDES.map(s => '<option value="'+s+'" '+(state.form.sede===s?'selected':'')+'>'+s+'</option>').join('')}
            </select>
          </div>
        </div>
        <div class="form-section">
          <div class="form-section-title">Notas</div>
          <div class="field"><textarea placeholder="Observaciones, acceso al sitio, contacto..." oninput="setField('notas',this.value)">${state.form.notas}</textarea></div>
        </div>
        ${state.form.areaInstalacion !== 'Campos y Servicios' ? (() => {
        let eHtml = '<div class="form-section"><div class="form-section-title">Lecturas de energía (instalación)</div>';
        eHtml += '<div style="display:flex;gap:6px;margin-bottom:10px">';
        [['ninguna','Sin lectura'],['una','Una lectura'],['tres','P / R / V']].forEach(([t,l]) => {
          const sel = state.form.energiaTipoInst === t;
          eHtml += '<div onclick="setField(\'energiaTipoInst\',\''+t+'\')" style="flex:1;padding:8px 4px;border-radius:8px;border:2px solid '+(sel?'var(--primary)':'var(--border)')+';background:'+(sel?'var(--primary-light)':'#fff')+';text-align:center;cursor:pointer;font-size:11px;font-weight:700;color:'+(sel?'var(--primary)':'var(--text3)')+'">'+l+'</div>';
        });
        eHtml += '</div>';
        if (state.form.energiaTipoInst==='una') eHtml += '<div class="field"><input type="number" placeholder="Energía (kWh)" value="'+state.form.energiaInstUna+'" oninput="setField(\'energiaInstUna\',this.value)"></div>';
        if (state.form.energiaTipoInst==='tres') {
          eHtml += '<div style="display:flex;gap:8px">';
          [['Punta','energiaInstPunta'],['Resto','energiaInstResto'],['Valle','energiaInstValle']].forEach(([l,k]) => {
            eHtml += '<div style="flex:1"><div style="font-size:10px;font-weight:600;color:var(--text3);margin-bottom:4px">'+l.toUpperCase()+'</div><input type="number" placeholder="kWh" value="'+(state.form[k]||'')+'" oninput="setField(\''+k+'\',this.value)" style="width:100%;padding:8px;border:1.5px solid var(--border);border-radius:8px;font-family:var(--font);font-size:13px;box-sizing:border-box"></div>';
          });
          eHtml += '</div>';
        }
        // X del medidor: la planilla lleva (lectura o P + R + V) × X
        if (state.form.energiaTipoInst !== 'ninguna') eHtml += '<div class="field" style="margin-top:8px"><label>X del medidor</label><input inputmode="decimal" placeholder="1" value="'+(state.form.xMedidor||'')+'" oninput="setField(\'xMedidor\',this.value)"><div class="page-sub" style="margin-top:4px">En la planilla la energía va como '+(state.form.energiaTipoInst==='tres'?'(punta + resto + valle)':'la lectura')+' × X.</div></div>';
        eHtml += '</div>';
        return eHtml;
      })() : ''}
      ${state.form.retirado ? (() => {
        // Instalación ya retirada (solo el administrador la edita): también se corrigen los datos del retiro
        const f = state.form; const tipos = [['ninguna', 'Sin lectura'], ['una', 'Una lectura'], ['tres', 'Punta/resto/valle']];
        let h = '<div class="section-title">Retiro</div><div class="aviso aviso-amarillo"><i class="ic ic-alerta"></i> Esta instalación ya se retiró: al guardar sigue retirada; solo se corrigen sus datos.</div>';
        h += '<div class="row"><div class="field"><label>Retirada el</label><input id="inst-retiro-real" type="date" value="' + (f.fechaRetiroReal || '') + '" oninput="setField(\'fechaRetiroReal\',this.value)"></div>';
        h += '<div class="field"><label>Hora de retiro</label><input type="time" value="' + (f.horaRetiro || '') + '" oninput="setField(\'horaRetiro\',this.value)"></div></div>';
        h += '<div class="field"><label>Energía de retiro</label><div class="dib-lista dib-acciones-prop">' + tipos.map(([t, l]) => '<button class="dib-chip ' + (f.energiaTipoRet === t ? 'activo' : '') + '" onclick="setField(\'energiaTipoRet\',\'' + t + '\')">' + l + '</button>').join('') + '</div></div>';
        if (f.energiaTipoRet === 'una') h += '<div class="field"><input type="number" placeholder="Energía (kWh)" value="' + (f.energiaRetUna || '') + '" oninput="setField(\'energiaRetUna\',this.value)"></div>';
        if (f.energiaTipoRet === 'tres') h += '<div class="row">' + [['energiaRetPunta', 'Punta'], ['energiaRetResto', 'Resto'], ['energiaRetValle', 'Valle']].map(([k, l]) => '<div class="field"><label>' + l + '</label><input type="number" value="' + (f[k] || '') + '" oninput="setField(\'' + k + '\',this.value)"></div>').join('') + '</div>';
        h += '<div class="field"><label>Observaciones del retiro</label><input value="' + escapeHtml(f.descripcionFalla || '') + '" oninput="setField(\'descripcionFalla\',this.value)"></div>';
        return h;
      })() : ''}
        <button class="btn btn-primary" onclick="saveInstall()">${state.editId ? 'Guardar cambios' : 'Registrar instalación'}</button>
      </div>`;
  }

  else if (state.view === 'detalle') {
    const r = state.records.find(x => x.id === state.editId);
    if (!r) { state.view = 'lista'; return null; }
    const st = calcSt(r);
    const dias = !r.retirado ? daysUntil(r.fechaRetiro) : null;
    html += `<div class="content">
        <div class="detail-hero">
          <div style="display:flex;justify-content:space-between;align-items:flex-start">
            <div><div class="detail-serie">${r.serie||'—'}</div><div class="detail-modelo">${r.modelo||''}</div></div>
            ${badgeSt(st)}
          </div>
          ${dias === 0 && !r.retirado ? `<div class="alert-banner alert-yellow" style="margin-top:12px"><i class=ic-campana></i> Este analizador debe retirarse HOY</div>` : ''}
          ${dias !== null && dias < 0 ? `<div class="alert-banner alert-red" style="margin-top:12px"><i class=ic-alerta></i> Vencido: debió retirarse hace ${Math.abs(dias)} día${Math.abs(dias)>1?'s':''}</div>` : ''}
        </div>
        <div class="detail-grid">
          <div class="detail-row"><div class="detail-label">Caso / Campaña</div><div class="detail-value">#${r.caso}</div></div>
          <div class="detail-row"><div class="detail-label">Área</div><div class="detail-value">${r.areaInstalacion||'CPT MT'}</div></div>
          ${r.sede ? `<div class="detail-row"><div class="detail-label">Sede salida</div><div class="detail-value"><i class=ic-fabrica></i> ${r.sede}</div></div>` : ''}
          <div class="detail-row"><div class="detail-label">Lugar</div><div class="detail-value">${r.lugar||'—'}</div></div>
          ${r.lat ? `<div class="detail-row"><div class="detail-label">GPS</div><div class="detail-value">${r.lat}, ${r.lng}</div></div>` : ''}
          <div class="detail-row"><div class="detail-label">Instalaciones</div><div class="detail-value">${fmtDate(r.fechaInstalacion)}</div></div>
          <div class="detail-row"><div class="detail-label">Retiro programado</div><div class="detail-value">${fmtDate(r.fechaRetiro)}${dias!==null?` <span style="font-size:12px;color:${dias<=0?'var(--red)':dias<=3?'var(--yellow)':'var(--text3)'}">(${dias===0?'hoy':dias>0?`en ${dias}d`:`${Math.abs(dias)}d vencido`})</span>`:''}</div></div>
          ${r.fechaRetiroReal ? `<div class="detail-row"><div class="detail-label">Retirado el</div><div class="detail-value">${fmtDate(r.fechaRetiroReal)}</div></div>` : ''}
          ${r.notas ? `<div class="detail-row"><div class="detail-label">Notas</div><div class="detail-value">${r.notas}</div></div>` : ''}
          ${r.horaInstalacion || r.horaRetiro ? `<div class="detail-row"><div class="detail-label">Horas</div><div class="detail-value">${r.horaInstalacion ? 'Instalado ' + r.horaInstalacion : ''}${r.horaInstalacion && r.horaRetiro ? ' · ' : ''}${r.horaRetiro ? 'retirado ' + r.horaRetiro : ''}</div></div>` : ''}
          ${r.tensionServicio ? `<div class="detail-row"><div class="detail-label">Tensión de servicio</div><div class="detail-value">${r.tensionServicio} V</div></div>` : ''}
          ${r.xMedidor ? `<div class="detail-row"><div class="detail-label">X del medidor</div><div class="detail-value" style="font-family:var(--mono)">${r.xMedidor}</div></div>` : ''}
          ${r.energiaInstalacion && r.energiaInstalacion.tipo !== 'ninguna' ? `<div class="detail-row"><div class="detail-label">Energía instalación</div><div class="detail-value" style="font-family:var(--mono)">${r.energiaInstalacion.tipo==='una' ? r.energiaInstalacion.una+' kWh' : 'P:'+r.energiaInstalacion.punta+' R:'+r.energiaInstalacion.resto+' V:'+r.energiaInstalacion.valle+' kWh'}</div></div>` : ''}
          ${r.energiaRetiro && r.energiaRetiro.tipo !== 'ninguna' ? `<div class="detail-row"><div class="detail-label">Energía retiro</div><div class="detail-value" style="font-family:var(--mono)">${r.energiaRetiro.tipo==='una' ? r.energiaRetiro.una+' kWh' : 'P:'+r.energiaRetiro.punta+' R:'+r.energiaRetiro.resto+' V:'+r.energiaRetiro.valle+' kWh'}</div></div>` : ''}
          ${r.creadoPor ? `<div class="detail-row"><div class="detail-label">Registrado por</div><div class="detail-value" style="color:var(--text3);font-size:13px">${r.creadoPor}</div></div>` : ''}
          ${r.editadoPor ? `<div class="detail-row"><div class="detail-label">Editado por</div><div class="detail-value" style="color:var(--text3);font-size:13px">${r.editadoPor} · ${fmtDate(r.fechaEdicion)}</div></div>` : ''}
        </div>
        ${r.descargas && r.descargas.length > 0 ? `
          <div class="section-title" style="margin-top:4px">Descargas parciales (${r.descargas.length})</div>
          <div class="list" style="margin-bottom:16px">
            ${r.descargas.slice().reverse().map(d => `
              <div class="historial-card">
                <div class="historial-row">
                  <div>
                    <div class="historial-lugar"><i class=ic-descargar></i> ${d.tecnico}</div>
                    <div class="historial-caso">${d.notas||'Sin observaciones'}</div>
                    ${d.registradoPor && d.registradoPor !== d.tecnico ? `<div style="font-size:10px;color:var(--text3);margin-top:2px">Registrado por: ${d.registradoPor}</div>` : ''}
                  </div>
                  <div class="historial-fecha">${fmtDate(d.fecha)}</div>
                </div>
              </div>`).join('')}
          </div>` : ''}
        ${planillaDisponible(r) ? `<button class="btn btn-secondary" style="margin-bottom:10px" onclick="abrirPlanilla(${jsArg(r.id)})"><i class="ic ic-imprimir"></i> Planilla de instalación y retiro (PDF)</button>` : ''}
        ${r.lat || !r.retirado ? `
          <div style="display:flex;gap:8px;margin-bottom:10px">
            ${r.lat ? `<a href="https://maps.google.com/?q=${r.lat},${r.lng}" target="_blank" style="flex:1;display:flex;align-items:center;justify-content:center;gap:6px;padding:10px;background:var(--primary-light);border:1px solid var(--primary);border-radius:10px;text-decoration:none;font-size:12px;font-weight:700;color:var(--primary)"><i class=ic-mapa></i> Google Maps</a>` : ''}
            ${!r.retirado ? `<button onclick="addToCalendar(${jsArg(r.id)})" style="flex:1;display:flex;align-items:center;justify-content:center;gap:6px;padding:10px;background:#e8f0fb;border:1px solid #c7d5fd;border-radius:10px;font-family:var(--font);font-size:12px;font-weight:700;color:#1a73e8;cursor:pointer"><i class=ic-calendario></i> Calendar</button>` : ''}
          </div>` : ''}
        ${!r.retirado ? `
          <div style="display:flex;gap:8px;margin-bottom:10px">
            ${isAdmin() ? `<button onclick="editInstall(${jsArg(r.id)})" style="flex:1;padding:11px;background:var(--white);border:1.5px solid var(--border);border-radius:10px;font-family:var(--font);font-size:13px;font-weight:700;color:var(--text2);cursor:pointer"><i class=ic-editar></i> Editar</button>` : ''}
            <button onclick="openDescargaModal(${jsArg(r.id)})" style="flex:1;padding:11px;background:var(--accent-light);border:1.5px solid var(--accent);border-radius:10px;font-family:var(--font);font-size:13px;font-weight:700;color:var(--primary);cursor:pointer"><i class=ic-descargar></i> Descarga</button>
          </div>
          <button class="btn btn-danger" onclick="openRetiroModal(${jsArg(r.id)})">Marcar como retirado</button>
        ` : ''}
        ${r.retirado && isAdmin() ? `<button class="btn btn-secondary" style="margin-bottom:10px" onclick="editInstall(${jsArg(r.id)})"><i class="ic ic-editar"></i> Editar (ya retirada)</button>` : ''}
        ${r.areaInstalacion === 'Campos y Servicios' && r.equipoId ? (r.memoDanio
          ? `<div style="display:flex;gap:8px"><button class="btn" style="flex:2;background:#fef2f2;color:#dc2626;border:1px solid #dc2626" onclick="memoDanio(${jsArg(r.id)})"><i class=ic-archivo></i> Ver memo de equipo dañado</button>${botonFirmas('danio', r.memoDanio, r.id)}<button class="btn" style="flex:1;background:var(--white);color:#dc2626;border:1px solid #dc2626" onclick="editarDanio(${jsArg(r.id)})"><i class=ic-editar></i> Editar</button></div>`
          : `<button class="btn" style="background:#fef2f2;color:#dc2626;border:1px solid #dc2626" onclick="openDanioModal(${jsArg(r.id)})"><i class=ic-archivo-editar></i> Memo de equipo dañado</button>`) : ''}
        ${isAdmin() ? `<div style="text-align:center;margin-top:4px">
          <button onclick="delInstall(${jsArg(r.id)})" style="background:none;border:none;font-family:var(--font);font-size:12px;color:var(--text3);cursor:pointer;padding:6px 12px;text-decoration:underline">Eliminar registro</button>
        </div>` : ''}
      </div>`;
  }
  return html;
}
