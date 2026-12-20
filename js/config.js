// Constantes: sedes, técnicos, usuarios y áreas
import { state } from './state.js';

// Ya no hay otra sede: todos los equipos están en Plantel Central (confirmado; antes también Subestación Cucumacayán)
export const SEDES = ['Plantel Central'];
export const SEDE_PLANTEL = 'Plantel Central';
export const SEDE_CUCUMACAYAN_VIEJA = 'Subestación Cucumacayán'; // solo para pasar a Plantel Central lo que quedó guardado así
export const TECNICOS = ['David García', 'Bryan Francia', 'Francisco Chulo', 'Samuel Villalobos'];
export const AREAS = ['CPT DELSUR', 'CPT MT', 'CPT BT', 'Campos y Servicios'];
export const ADMIN = 'David García';
export const isAdmin = () => state.sesionUsuario?.nombre === ADMIN;

export const USUARIOS = [
  { nombre: 'David García', area: 'CPT MT' },
  { nombre: 'Bryan Francia', area: 'CPT MT' },
  { nombre: 'Francisco Chulo', area: 'CPT BT' },
  { nombre: 'Samuel Villalobos', area: 'CPT BT' },
  { nombre: 'Javier Domínguez', area: 'CPT BT' },
];

export const userArea = () => { const u = USUARIOS.find(x => x.nombre === state.sesionUsuario?.nombre); return u?.area || 'CPT MT'; };
// Área que se está viendo: la elegida (CPT MT, CPT BT o 'todas') o, si no se ha elegido, la del usuario
export const areaElegida = () => (['CPT MT', 'CPT BT', 'todas'].includes(state.areaFiltro) ? state.areaFiltro : userArea());
export const userInstTab = () => userArea() === 'CPT BT' ? 'cpt_bt' : 'cpt_mt';

export const CONDICIONES = [
  { key: 'bueno', label: 'Bueno', icon: '<i class=pt-verde></i>', color: 'var(--green)', bg: 'var(--green-light)' },
  { key: 'detalles', label: 'Con detalles', icon: '<i class=pt-amarillo></i>', color: 'var(--yellow)', bg: 'var(--yellow-light)' },
  { key: 'mantenimiento', label: 'En mantenimiento', icon: '<i class=ic-llave></i>', color: '#7c3aed', bg: '#f3f0ff' },
  { key: 'fuera', label: 'Fuera de servicio', icon: '<i class=pt-rojo></i>', color: 'var(--red)', bg: 'var(--red-light)' },
];

// Fallas que se pueden marcar al retirar un equipo de campo.
// Las graves dejan el equipo como "Fuera de servicio"; las demás, "Con detalles".
export const FALLAS_RETIRO = ['Conector con falso', 'Falla batería (solo enciende energizado)', 'LED intermitente', 'No agarra WiFi', 'Tapadera no cierra'];
export const FALLAS_GRAVES = ['No enciende / Sin señales de vida', 'Equipo calcinado / Explosión'];

// Al retirar, el equipo regresa a Plantel Central (única sede; antes Campos y Servicios los regresaba a la Cucumacayán)
export const sedeRetorno = () => SEDE_PLANTEL;
