# Salidas de campo

App web para el móvil que sustituye al Excel con macros `Registro salidas.xlsm`:

- **Nueva visita**: fecha, horas (selector del móvil), itinerario, motivo, personas, vehículo (no / sin conductor / con conductor y tipo) y salida desde centro de trabajo o residencia.
- **Solicitudes Word** sobre tu propia plantilla (`MODELO_COM SERVICIO_DELEGACION DS_…dotx`):
  - `AAAAMMDD_CS.docx`: autorización de comisión de servicio.
  - `AAAAMMDD_PM.docx`: petición al Parque Móvil (solo si pides vehículo).
  - Corrige la dirección del encabezado y del pie con la que pongas en Ajustes.
- **Registro** con estados: Prevista, ¿Se hizo?, Realizada, No realizada (con motivo) y Anulada. Exportable a CSV/Excel.
- **Parte del vehículo**: seleccionas el PDF de la orden de servicio del Parque Móvil y la app rellena hora de inicio y fin reales, kms, itinerario y observaciones (escritas o dictadas), añade tu firma si quieres y los tickets (foto o PDF) como páginas finales. Luego lo compartes por email desde el móvil.
- Funciona **sin conexión** una vez abierta y se puede **instalar** en la pantalla de inicio.

## Privacidad

No hay servidor. Tus datos, la plantilla, las órdenes y los tickets se guardan **solo en el navegador del móvil** (IndexedDB). El repositorio no contiene datos personales ni la plantilla oficial. Usa *Ajustes → Copia de seguridad* para exportar o restaurar los datos (por ejemplo al cambiar de móvil).

## Publicar en GitHub Pages

1. Crea un repositorio en GitHub (por ejemplo `salidas-campo`). En la cuenta gratuita, Pages necesita que sea **público**; no pasa nada, porque el código no contiene datos tuyos.
2. Sube el contenido de esta carpeta a la raíz del repositorio (incluido el archivo oculto `.nojekyll`). Desde la web: *Add file → Upload files* y arrastra todo.
3. En el repositorio: *Settings → Pages → Build and deployment → Source: Deploy from a branch*, rama `main`, carpeta `/ (root)` y *Save*.
4. En uno o dos minutos estará en `https://TU-USUARIO.github.io/salidas-campo/`.
5. Ábrela en el móvil y usa *Añadir a pantalla de inicio* (Chrome: menú ⋮ → *Instalar app*; Safari: compartir → *Añadir a pantalla de inicio*).

### Primer uso

1. *Ajustes*: tus datos, la dirección de la Delegación, el email del Parque Móvil y, si quieres, tu firma.
2. *Ajustes → Plantilla Word*: carga el `.dotx` de la comisión de servicio (una sola vez por dispositivo).
3. *Nueva*: crea la visita y genera la autorización (CS) y, si llevas vehículo, la petición (PM) desde el *Registro*.

### Actualizar la app

Si cambias archivos, sube la nueva versión y cambia `VERSION` en `sw.js` (por ejemplo `salidas-v2`) para que los móviles descarguen la versión nueva.

## Estructura

```
index.html              interfaz
js/app.js               lógica de la app y almacenamiento en el dispositivo
js/motor.js             relleno de la plantilla Word (campos de combinación)
js/parte.js             lectura y relleno de la orden de servicio PDF
js/vendor/              JSZip (MIT), pdf-lib (MIT), PDF.js (Apache-2.0)
sw.js, manifest.webmanifest, icons/   app instalable y sin conexión
```
