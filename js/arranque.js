// Si el "Cargando…" se queda (sin señal, o no bajaron las librerías de Firebase), dice qué pasa y deja reintentar.
// Va aparte y sin módulos: main.js no llega a ejecutarse si falta alguna librería.
(function () {
  // Ampliar con los dedos: permitido, menos en iPhone, donde quitar el tope hace que la pantalla salte al tocar un campo
  // (ahí el gesto funciona igual)
  if (!/iP(hone|ad|od)/.test(navigator.userAgent)) document.querySelector('meta[name=viewport]').content = 'width=device-width, initial-scale=1.0';
  var desde = 0; var ESPERA = 10000;
  function ayuda() {
    var c = document.querySelector('#app .loading'); if (!c || c.querySelector('.loading-ayuda')) return;
    var d = document.createElement('div'); d.className = 'loading-ayuda';
    d.innerHTML = '<b>No se han podido traer los datos</b><p>Revisa la señal o el internet. La app sigue intentando; si ya tienes conexión, toca Reintentar.</p><button type="button" class="inst-prim">Reintentar</button>';
    d.querySelector('button').onclick = function () { location.reload(); };
    c.appendChild(d);
  }
  window.fallaArranque = ayuda;
  setInterval(function () {
    if (!document.querySelector('#app .loading')) { desde = 0; return; }
    if (!desde) desde = Date.now(); else if (Date.now() - desde > ESPERA) ayuda();
  }, 1000);
})();
