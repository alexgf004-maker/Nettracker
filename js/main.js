// Punto de entrada: registra los handlers globales (window.*) y arranca la app.
import './handlers/general.js';
import './handlers/instalaciones.js';
import './handlers/inventario.js';
import './handlers/validaciones.js';
import './handlers/carga.js';
import './handlers/campanas.js';
import './handlers/dibujo.js';
import './handlers/levantamiento.js';
import './handlers/historial-red.js';
import './handlers/datos-faltan.js';
import './handlers/apoyo.js';
import './handlers/codigos.js';
import './handlers/traer-casos.js';
import './handlers/practica.js'; // al final: envuelve acciones de los otros
import './actions/insignia.js'; // número de pendientes en el ícono de la app instalada
import { initTheme } from './ui.js';
import { iniciarAtras } from './actions/atras.js';
import { iniciarConexion } from './actions/conexion.js';
import { abrirHistorial, buscarHistorial, cerrarHistorial, diaHistorial, iniciarRegistro, restaurarEliminado, verHistorial } from './actions/papelera.js';
import { vigilarVersion } from './actions/version.js';
import { iniciarSoloGraficar } from './actions/solo-graficar.js';
import { iniciarTelefono } from './actions/telefono.js';
import { iniciarAuth } from './actions/auth.js';
import { cerrarAyudaInstalar, iniciarInstalacion, instalarApp } from './actions/instalar.js';
import { recibirArchivos } from './actions/archivos-recibidos.js';
import { instalarArrastrar } from './arrastrar.js';

Object.assign(window, { instalarApp, cerrarAyudaInstalar, abrirHistorial, buscarHistorial, cerrarHistorial, diaHistorial, restaurarEliminado, verHistorial });
iniciarInstalacion(); // aviso de instalación y service worker
iniciarAuth(); // con sesión, arranca la sincronización con la base
initTheme();
iniciarConexion(); // punto y franja de conexión, cambios por enviar y avisos de lo que no se guardó
iniciarSoloGraficar();
iniciarTelefono(); // guarda en el teléfono las mediciones de los casos abiertos
iniciarRegistro(); // quién cambió qué
iniciarAtras(); // botón Atrás, Esc y recargar en la misma pantalla
vigilarVersion();
instalarArrastrar(recibirArchivos); // arrastrar y soltar o pegar archivos en cualquier pantalla
