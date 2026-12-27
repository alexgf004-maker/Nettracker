# Pruebas automáticas

Recorren la app en un navegador real (Chromium) con **datos de ejemplo** y una **Firebase falsa en memoria**, así que nunca tocan la base de datos real.

Cada prueba verifica lo que se ve en pantalla, lo que se guardaría en Firebase, y que no haya errores de JavaScript.

## Correrlas

Una sola vez:
```
npm install
npx playwright install chromium
```

Cada vez que cambies algo:
```
npm test
```

GitHub también las corre solo en cada pull request y en cada push a `main` (pestaña **Actions**). Si alguna falla, el PR se marca en rojo.

## Archivos

| Archivo | Qué es |
|---|---|
| `app.spec.js` | Las pruebas, agrupadas por área |
| `campanas.spec.js` | Las pestañas de una campaña: Archivos, buscador, contadores, el bloque rojo de los FT y Fechas; que a seis anchos no haya nada encimado ni cortado, y que las etiquetas de estado de toda la app no lleven fondo ni borde |
| `equipos.spec.js` | Clase A, equipos de una Fecha y los que más fallan |
| `apoyo.spec.js`, `escaner.spec.js` | Avisos y resúmenes; escanear la viñeta de un equipo |
| `red.spec.js` | Solicitud de un alimentador en Word |
| `codigos.spec.js` | Libro de códigos CPT I: tandas, un memo para varios casos, anulados, memos sin caso y traerlos de un Excel |
| `archivos.spec.js` | Archivos que se sueltan en cualquier pantalla: qué es cada uno y a dónde va |
| `logo.spec.js` | El logo en la entrada, el encabezado y la hoja de vida; que los íconos guardados sean los del dibujo de hoy |
| `sin-senal.spec.js` | En el teléfono sin señal: datos cifrados, PIN, lo anotado sale solo, cambio de perfil |
| `visitas.spec.js` | Para visitar, hoja de visita y Guardado en este teléfono |
| `graficar-sin-senal.spec.js` | Graficar un TXT sin señal: en el teléfono y, sin entrar, en la compu |
| `sw.spec.js` | El service worker con un sitio de juguete: abre sin servidor y no mezcla versiones |
| `fixture.js` | Datos de ejemplo (instalaciones, equipos, validaciones, despachos) |
| `helpers.js` | `abrirApp()`: abre la app con la Firebase falsa y la fecha fija en 23/09/2026. `abrirCampana()` abre una pestaña de una campaña y `enArchivos()` da una opción de su hoja de Archivos |
| `mock/` | Reemplazo de Firebase que guarda todo en memoria y registra cada escritura |
| `server.js` | Servidor local (`npm run serve` → http://localhost:8000) |

## Agregar una prueba

```js
test('lo que debería pasar', async ({ page }) => {
  app = await abrirApp(page);                  // entra como David García
  await cerrarAlerta(page);
  await app.ejecutar(() => switchTab('inventario'));   // llamar handlers window.*
  await expect(page.locator('#app')).toContainText('SN-100');
  expect(await app.escrituras()).toContainEqual(['remove', 'equipos/e6']);
});
```

Si una prueba necesita otros datos, agrégalos en `fixture.js` o pásalos con `abrirApp(page, { datos })`.
