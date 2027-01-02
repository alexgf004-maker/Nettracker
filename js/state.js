import { emptyEF, emptyForm } from './utils.js';

// Estado global de la app. Todo lo que cambia en pantalla vive aquí;
// después de modificarlo hay que llamar render().
export const state = {
  records: [],
  equipos: [],
  historialAccesorios: [],
  validaciones: [], // { id, nombre, fecha, tipo, usuarios: [{...datos, estado, resultado}] }
  valView: 'lista', // lista | detalle | form
  valCampanaId: null,
  valUsuarioIdx: null,
  valForm: {},
  modoMantenimiento: false,
  valTipoUsuario: 'monofasico',
  calView: false, // show calendar in dashboard
  calYear: new Date().getFullYear(),
  calMonth: new Date().getMonth(), // 0-indexed
  calDiaSeleccionado: null,
  showReporteModal: false,
  reporteMes: new Date().getMonth() + 1,
  reporteAnio: new Date().getFullYear(),
  reporteArea: 'TODOS',
  showValImport: false,
  valImportData: [],
  valTipo: 'monofasico',
  // ── SESSION ──
  sesionUsuario: null, // { nombre }
  login: null, // { nombre, paso: crear|confirmar|pin, pin, pin2, error } mientras se pone el PIN
  menuPerfil: false, // menú del perfil en el encabezado
  tab: 'dashboard',
  showMas: false, // hoja "Más" del menú en celular
  areaFiltro: null, // CPT MT | CPT BT | todas; null = el área del usuario (Inicio y pestañas de Trabajo)
  seguimientoDesde: null, // config/seguimientoDesde: el Inicio ignora lo vencido o retirado antes
  editandoDesde: false,
  campanas: {}, // campanas/{clave} en Firebase: { entrega: { fecha, por } }
  campanaClave: null, // campaña abierta en la pestaña Campañas
  // Precampaña
  showImportListados: false,
  importListados: null, // { archivos, campanas, avisos } antes de guardar
  casosFiltro: 'todos', // todos | completos | faltantes | sin_fecha | marcados
  casosTipo: 'todos', // todos | CR | DA | DF
  casosBusqueda: '', // lo que se busca dentro de la campaña (vale para todas sus pestañas)
  campArchivos: '', // clave de la campaña con la hoja de Archivos abierta
  fechaCampos: '', // clave/n de la Fecha con sus días abiertos ("Cambiar")
  fechaAvisos: '', // clave/n de la Fecha con lo que hay por revisar abierto
  casoEdit: null, // { clave, id }
  campanaVista: 'precampana', // precampana | casos | multiplicadores | fechas | resultados | perturbaciones | mediciones
  multFiltro: 'todos', // todos | listos | por_resolver | no_se_miden
  resultadosFiltro: 'todos', // todos | dentro | ft | fallida | revisar | analizar | campo | instalar | sin_medir
  medFiltro: 'todos', // todos | programada | en_campo | descarga_pendiente | retirada
  multEdit: null, // { clave, id }
  multForm: {},
  ftEdit: null, // { clave, id, tab, vista: traza|datos|bitacora, paso, solucion, registrar, fechas, todas } caso FT abierto
  ftNota: '',
  analisisTXT: null, // vista previa del análisis de los TXT { clave, filas, sinCaso }
  resultadoEdit: null, // { clave, id }
  resultadoForm: {},
  importProgramacion: null, // vista previa del Excel de programación de instalaciones
  importMult: null, // vista previa del Excel de multiplicadores ya hecho
  graficas: null, // { clave, id, datos } gráficas de voltaje y corriente abiertas
  reclamos: {}, // reclamos/{id}: expedientes de reclamo creados a mano
  expedienteId: null, // expediente abierto en la pestaña Reclamos
  expedienteVista: 'recorrido', // recorrido | datos | inspeccion
  minimosReclamo: {}, // { [instalación]: mínimos leídos del TXT } de los análisis que no los traen guardados
  trabajoDT: null, // { id, tid, n, motivo, texto, wo, quien, para, fecha } ventana de un trabajo de un reclamo DT
  expedientePunto: null, // punto adicional abierto en el recorrido
  inspAbiertas: {}, // secciones abiertas de la inspección
  firmaInsp: null, // { id, rol, trazos } mientras se firma la inspección en pantalla (con memo: { base, sub, nombre } si es un memo)
  solicitudAlim: null, // { k, para, de, numero, asunto, texto, solicita, conocidos, anotar, elaboro, reviso, mas } solicitud de un alimentador en Word
  progresoDatos: null, // [llegaron, son] de los nodos que se esperan al entrar
  datosFaltan: null, // rutas de la base que no han llegado a los 8 s de entrar
  datosNegados: null, // rutas que las reglas no dejan leer a esta cuenta
  datosListos: false, // ya llegaron todos los datos de la base al entrar (hasta entonces se ve "Cargando…")
  firmasMemo: null, // { tipo: 'equipos' | 'despacho' | 'danio', id } ventana de firmas de un memo
  corregirCodigo: null, // { id, codigo, dejar: { instId: true }, guardando } corregir el código de un reclamo
  puntoReclamo: null, // { id, n, nombre } agregar un punto de medición al reclamo
  sinAutorizacion: false, // la cuenta no está en autorizados (reglas nuevas): espera al administrador
  cuentasAut: null, // ventana Cuentas autorizadas (administrador): { autorizados, solicitudes } | { cargando } | { error }
  uidSesion: null,
  medicionFuera: null, // { id, n, punto, nombre, serie, retirado, archivos, inicio, fin, retiro } medición hecha fuera de la app
  remLectura: null, // { clave, id, codigo, d } TXT de la remedición leído para su gráfica (Seguimiento FT)
  configMemoBT: null, // config/memoBT: { firmantes, ultimos: { [año]: n } } del memo CPT I
  practica: null, // { vista: equipo|lecciones, persona, leccion, codigo, resp, marcas, intentos, rev, fin, explica } pestaña Práctica
  avancePractica: {}, // practica/{perfil}: avance de cada quien en las lecciones
  bloqueos: {}, // bloqueos/{perfil}/{permiso}: lo que el encargado tiene cerrado a cada compañero
  permisoCerrado: null, // permiso que se quiso usar y está cerrado (ventana que lo explica)
  estudio: null, // { tipo, clave, id, codigo, lecturas, cargando } estudio de varios puntos de BT (Fase 3)
  planillasContr: null, // { clave } ventana Planillas del contratista (Resultados de la campaña)
  correoPaso: null, // { clave, id, k, asunto, texto, datos, firma } correo de un paso del caso FT (domain/correos-caso.js)
  correoFT: null, // { clave, id, codigo, asunto, texto, png, cargando } correo de aviso a DELSUR de un caso FT
  despachoRemediciones: null, // { sel: { [clave~id]: { fecha, retiro, equipo, multiplicador, corrientes } } } (Seguimiento FT); con reclamo: id, solo la de ese reclamo
  casoExterno: null, // formulario de un caso FT que no está en la app
  despachoReclamos: null, // { sel: { [id]: { fecha, usuario, ds } } } despacho de reclamos BT a Campos y Servicios
  nuevoReclamo: null, // { texto, datos } formulario de Nuevo reclamo
  soloGraficar: false, // Graficar sin señal y sin entrar (actions/solo-graficar.js)
  graficar: null, // pestaña Graficar: análisis rápido de un TXT sin guardar
  levantamientos: {}, // levantamientos/{id}: levantamientos de red en campo
  levId: null, // levantamiento abierto
  levCaso: null, // caso desde cuyo estudio se abrió (para volver a él)
  lev: null, // estado de la pantalla del levantamiento (modo, tipo de punto, punto actual…)
  dibujos: {}, // dibujos/{id}: proyectos de Dibujar guardados (nombre, referencia, creado, editado); el contenido en dibujosDatos/{id}
  dibProyectos: null, // Dibujar: null | 'lista' | 'guardar'
  dibujo: null, // pestaña Dibujar: imagen de fondo y dibujo encima (borrador en este navegador)
  analisisReclamo: null, // { id, tab, vista, zoom, ver, sinCortes, evento, params, tension, armonicos } análisis de un reclamo (macros Graficar y Armónicos)
  casoForm: {},
  configCartas: null, // config/cartas: firmante, contacto, contratista y logo
  showConfigCartas: false,
  configCartasForm: {},
  docsModal: null, // { clave, tipo: 'cartas' | 'hojas' }
  docsForm: { fecha: '', periodo: '', excluidos: {} },
  volverA: null, // { tab, campanaClave } para regresar desde el detalle de una instalación
  globalSearch: '',
  showGlobalSearch: false,
  showAlertaRetiros: false,
  mapaFiltro: 'TODOS', // TODOS | CPT MT | CPT BT | Campos y Servicios
  alertaDismissed: false,
  view: 'lista',
  editId: null,
  editEqId: null,
  instTab: 'cpt_mt', // área que instaló: cpt_mt | cpt_bt | campos | todas
  instDia: '', // día elegido en la agenda de retiros: '' (todo) | 'tarde' | una fecha | 'luego'
  instTerminadas: 0, // cuántas instalaciones terminadas se ven
  formPaso: 1, // paso del formulario de instalación (1 a 3)
  camposFiltro: 'TODOS', // TODOS | CPT MT | CPT BT
  search: '',
  showSelector: false,
  showDescargaModal: false,
  showCondicionModal: false,
  showMantModal: false,
  mantEqId: null,
  mantForm: { descripcion: '', accion: '', resultado: 'pendiente', fechaInicio: '', fechaResolucion: '', observaciones: '' },
  condicionEqId: null,
  condicionForm: { condicion: 'bueno', nota: '' },
  showRevisionModal: false, // envío de equipo a revisión
  revisionEqId: null,
  revisionFichaIdx: null, // índice de la ficha cuando se edita un envío ya registrado
  revisionForm: { motivo: '', descripcion: '', fechaIncidente: '' },
  showDanioModal: false, // memo de equipo dañado en campo (Campos y Servicios)
  danioId: null,
  danioEditando: false,
  danioForm: { fechaDanio: '', descripcion: '', condicion: 'detalles', tecnicoCampos: '' },
  memoNuevo: null, // flujo de memo de préstamo/devolución: { tipo, de, a, sel: [ids], nota, busqueda }
  memosEquipos: [], // memosEquipos/{id}: memos generados, para reimprimir
  invVista: 'equipos', // pestaña de Equipos: 'equipos' | 'memos' | 'liberacion' | 'fallos'
  fallosTodos: false, // en Fallos, si se ven también los equipos sin fallos
  invArea: '', // filtro por área dueña ('' = todas)
  ordenar: null, // pantalla Ordenar equipos: { mt: [ids de CPT MT], busqueda }
  claseA: null, // ventana para marcar los equipos clase A: { marcas: { modelo: sí o no } } (actions/clase-a.js)
  asignarFecha: null, // { clave, n, filas: [{ id, serie }] } equipos propuestos para los casos de una Fecha que no tienen (actions/asignar-fecha.js)
  cargaData: [], // preview rows from excel
  cargaView: 'upload', // upload | preview
  cargaSubView: 'historial', // historial (la lista) | despacho (con el detalle) | subir (nuevo) | accesorios
  cargaBusqueda: '',
  cargaMas: {}, // cuántos más se ven de los terminados y los de antes: { terminado, antes }
  cargaColumnas: false, // lista de columnas del Excel abierta (celular)
  despachoDetalle: null, // id of despacho being managed
  accesoriosForm: { de: 'CPT MT', para: 'Campos y Servicios' }, // se llena al abrir la pantalla (handlers/carga.js)
  historialCargas: [],
  cargaAreaOrigen: 'CPT BT',
  showImportModal: false,
  importData: [],
  descargaId: null,
  descargaForm: { tecnico: '', notas: '', medicionOk: null, fallasMedicion: [], descripcionFalla: '' },
  showRetiroModal: false,
  retiroId: null,
  historial: null, // eliminados y cambios (administrador): { vista, dia, buscar, lista }
  inicioAbierto: {}, // tareas abiertas en Inicio: { 'vencido-retiro': true }
  recibidos: null, // archivos soltados en cualquier pantalla que esperan abrirse (actions/archivos-recibidos.js)
  revMemo: null, // revisar un memo: { de, archivo, cargando, error, r }
  agendaDia: '', // día de la agenda en campo ('' = hoy)
  controlEtapa: '', // Control de casos: la etapa abierta en "Mis pendientes" (domain/etapas-control.js), 'todos' o '' (la primera con casos)
  controlGrupos: {}, // Control de casos: los grupos que se abrieron o cerraron a mano ({ clave: true | false })
  datosGuardados: null, // { t }: se está viendo lo guardado en el teléfono (js/data/sync.js) mientras llega lo de la base
  guardadoT: null, // cuándo se guardó en el teléfono por última vez
  errorGuardar: '', // por qué no se pudo guardar en el teléfono
  sesionLocal: false, // se entró con lo guardado; Firebase todavía no reconoce la cuenta
  visita: null, // hoja de visita abierta: { clave, id, cargando, medicion, error } (actions/visitas.js)
  volverVisita: null, // { clave, id }: al volver del expediente o del levantamiento se regresa a su hoja
  telefono: null, // lo guardado para salir: { app, conPin, total, faltan, corriendo } (actions/telefono.js)
  controlVista: 'casos', // Control de casos: casos | penalizados | costo (lo que cuesta esperar) | equipo | avisos | faltan (datos que faltan) | tap (previsto contra medido)
  costoAnotar: false, // en Costo, la lista para anotar la compensación diaria de los que no la tienen
  codigos: null, // libro de códigos CPT: año, pestaña, casos marcados y ventana abierta (actions/libro-codigos.js)
  resumenMes: null, // { mes: 'aaaa-mm', texto } resumen del mes abierto; texto: null = el que redacta la app (actions/resumen-mes.js)
  fneAbierta: '', fneCopiados: null, fneLeido: null, // FNE (actions/fne.js): fila abierta, casos copiados sin confirmar y el archivo leído
  faltan: null, // { dato, tocados, todos } en Datos que faltan (actions/datos-faltan.js)
  avisosTodos: false,
  versionNueva: false, // hay una versión publicada después de la que está abierta
  ultimoRespaldo: undefined, // config/respaldo (solo se lee para el administrador)
  porEnviarAntes: null, // cambios que quedaron sin enviar al cerrar la app: { claves, datos }
  retiroBloque: null, // retirar los que faltan de un despacho: { id, ids, fecha }
  retiroForm: { sinProblema: null, fallas: [], descripcion: '', sede: 'Plantel Central' },
  locMode: 'gps',
  selectorSearch: '',
  escaner: null, // { para: 'decidir' | 'elegir', camara, foto, codigo, equipoId, parecidos, texto } ventana para escanear la viñeta (actions/escaner.js)
  inventarioSearch: '',
  eqDetalleTab: 'general', // filtro del historial: general (todo) | mantenimiento | instalaciones | movimientos
  eqHistTodo: false, // historial de la ficha completo (si no, solo lo último)
  inventarioFiltro: 'TODOS', // TODOS | disponible | instalado | prestado | mant
  invRegistrar: false, // menú del botón Registrar de Equipos
  form: emptyForm(),
  equipoForm: emptyEF(),
  // ── TOAST ──
  toastTimer: null,
};
