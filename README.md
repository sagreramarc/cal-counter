# Cal Counter

Contador de calorías y macronutrientes, al estilo de Fitia o MyFitnessPal. Diseño claro en blanco y negro, con color solo en los datos y los alimentos.
Es un prototipo: una PWA sin proceso de compilación (<https://cal-counter-app.vercel.app>) y una app Android que la envuelve y añade widgets y Health Connect. Los datos se guardan en el dispositivo y, si vinculas una cuenta de Google, también en la nube.

## Funciones

- **Diario** por días con Desayuno, Comida, Merienda y Cena, un anillo de calorías restantes y barras de proteínas, carbohidratos y grasas.
- **Base de alimentos** con unos 150 alimentos comunes en España, con porciones (rebanada, unidad, plato…).
- **Productos de supermercado** de [Open Food Facts](https://world.openfoodfacts.org), gratis y sin clave.
- **Escáner de código de barras** con la cámara. Usa `BarcodeDetector` nativo y, si el navegador no lo tiene (iPhone), ZXing.
- **Escáner de comida con IA**: haces una foto del plato y Gemini identifica cada alimento y estima gramos, calorías y macros. Puedes revisar y ajustar antes de añadir.
- **Describir con IA**: escribes "dos huevos fritos con una tostada" y te lo calcula.
- **Comidas fijas diarias**: eliges un alimento, una cantidad y una comida (p. ej. café con leche en el desayuno) y se añade solo al diario los días de la semana que elijas. Se activan con "Repetir" al añadir un alimento o desde Ajustes.
- **Crear alimentos propios**, recientes y edición o borrado con "deshacer".
- **Objetivos automáticos** con Mifflin-St Jeor según sexo, edad, altura, peso, actividad y objetivo.
- **Cardio**: sesiones con minutos y calorías estimadas (MET), objetivo diario, pasos y, si quieres, las calorías del cardio sumadas al presupuesto del día.
- **Progreso**: calorías de los últimos 7 días, medias, racha y evolución del peso.
- **Agua**, exportar e importar datos y uso sin conexión.

## Nube y cuenta de Google

Al entrar con Google en Ajustes, los datos se suben solos a cada cambio y se bajan al abrir la app, al volver a ella y cada 45 segundos. Sin conexión se sigue apuntando y se sincroniza al volver.

- `js/sync.js` parte los datos en registros pequeños (un alimento, un peso, una sesión…) y solo envía los que cambian, así que dos dispositivos pueden apuntar cosas el mismo día. Si cambian el mismo registro, vale el último que llega.
- `api/` son funciones de Vercel sobre Postgres (Neon). Verifican la credencial de Google y crean la sesión en una cookie que la web no puede leer.
- La clave de Gemini no se sube nunca.
- Variables de entorno: `DATABASE_URL` (la pone Neon) y `GOOGLE_CLIENT_ID` (cliente OAuth de tipo aplicación web). Sin la segunda, la cuenta no aparece.
- Para Android hace falta además un cliente OAuth de tipo Android en el mismo proyecto de Google, con el paquete `com.sagreramarc.calcounter` y la huella SHA-1 de la clave de firma.

```bash
npm install
npm test       # sincronización entre dispositivos con un Postgres en memoria
npm run dev    # http://localhost:5174 con una nube de prueba
```

## App Android

Descarga: [cal-counter.apk](https://github.com/sagreramarc/cal-counter/releases/latest/download/cal-counter.apk) (Android 8 o superior).

- **Dos widgets**: calorías restantes del día y minutos de cardio con los pasos.
- **Samsung Health** a través de Health Connect: pasos y entrenos. En Samsung Health hay que activar la sincronización en Ajustes → Health Connect.
- La interfaz es la web publicada en Vercel, así que los cambios de la web llegan sin actualizar la app. Lo nativo está en `android/`.
- Se compila y se prueba en un emulador con GitHub Actions (`.github/workflows/android.yml`). Cada cambio en `android/` en `main` publica una versión nueva.

> ⚠️ `android/app/prototype.p12` es una clave de firma de prototipo y es pública. Antes de publicar en Google Play hay que crear una privada.

## IA: Gemini (capa gratuita de Google)

1. Crea una clave gratis en <https://aistudio.google.com/apikey>.
2. En la app, ve a **Ajustes → IA · Gemini**, pégala y pulsa **Probar**.

- Modelo por defecto: `gemini-3.5-flash-lite`, rápido y con la cuota gratuita más amplia. En Ajustes puedes cambiar a `gemini-3.5-flash` (más preciso) o escribir cualquier otro modelo.
- La IA **solo se llama cuando pulsas** "Escanear con IA" o "Calcular con Gemini". Nunca funciona en segundo plano.
- La foto se reduce a 1280 px antes de enviarla, así gasta menos tokens y responde más rápido.
- La respuesta llega en JSON estructurado (`responseSchema`), así que no hay que interpretar texto libre.
- La clave se guarda solo en el `localStorage` del dispositivo y no se incluye al exportar los datos.

> ⚠️ En la capa gratuita, Google puede usar los datos enviados para mejorar sus productos. Para una versión pública habría que mover la llamada a un backend propio.

## Ejecutar en local

```bash
python -m http.server 5173
# abre http://localhost:5173
```

La cámara necesita **HTTPS** o `localhost`. Para probarla en el móvil, usa la versión publicada.

## Estructura

```
index.html            Shell de la app
css/styles.css        Tema claro
js/app.js             Vistas: diario, añadir, detalle, IA, progreso, ajustes
js/store.js           Estado, localStorage y cálculo de objetivos
js/foods.js           Base de alimentos y búsqueda sin tildes
js/api.js             Open Food Facts y Gemini
js/scanner.js         Lector de códigos de barras
js/cardio.js          Tipos de cardio, calorías y resumen del día
js/sync.js            Sincronización con la nube
api/                  Servidor: cuenta de Google y sincronización
js/native.js          Puente con la app Android
js/icons.js           Iconos propios en SVG
js/controls.js        Selector propio (sustituye a los desplegables del sistema)
fonts/                Fuente Onest incluida (sin Google Fonts)
android/              App Android: WebView, widgets y Health Connect
sw.js                 Service worker (uso sin conexión)
```

## Próximas mejoras

- Recetas y comidas guardadas
- Micronutrientes (fibra, azúcar, sal)
- Integración con la app del gimnasio
- Backend propio para la IA (proteger la clave y controlar la cuota)

Datos de productos: © Open Food Facts contributors, bajo licencia ODbL.
