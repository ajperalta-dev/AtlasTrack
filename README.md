# AtlasTrack

Atlas de viajes en español con React, TypeScript y Tailwind. El mapa 2D se dibuja en Canvas con relieve local. MapLibre GL JS presenta el globo 3D. El almacenamiento local usa IndexedDB y funciona antes de configurar una cuenta.

## Ejecutar y desplegar

Con Node.js 24, ejecuta `npm ci` y `npm run dev`. Para servir la versión de producción, ejecuta `npm run build` y `npm run preview`.

En Vercel, importa este directorio con el preset **Vite**, comando de compilación `npm run build` y salida `dist`. Los archivos del mapa, banderas y el worker del globo se sirven desde el mismo origen.

## Datos de partida

`public/itinerario_2026_detallado.json` es el recorrido de prueba que se carga al iniciar. Incluye 78 paradas en 20 países y 360 días inclusivos desde el 1 de enero hasta el 26 de diciembre de 2026. Los días del 27 al 31 de diciembre quedan sin asignar, según la instrucción de continuidad del calendario. El archivo `public/paises_y_dias_2026_v2.csv` conserva el resumen anterior de 346 días en 19 países. AtlasTrack evita combinar ese resumen con el recorrido detallado para que las estadísticas no dupliquen estancias. Los puntos de rutas compuestas y ubicaciones por definir se marcan como aproximados y se excluyen del cálculo de kilómetros.

El recorrido detallado está disponible en **Mis viajes** al iniciar. Edita cada país desde **Gestionar itinerario**. Las paradas del mismo país se agrupan en la ruta y puedes añadir ciudades dentro de cada país. Cada ciudad conserva sus fechas, su propia estancia y el medio exacto de llegada. Un JSON exportado por AtlasTrack se puede volver a importar, incluidas las experiencias y el contenido multimedia local.

- **JSON** acepta una lista o un objeto con `stops`, `destinos` o `itinerario`. Cada destino puede incluir `country`, `city`, `lat`, `lon`, `arrival`, `departure`, `days`, `mode`, `transportDetail`, `approximateLocation`, `cityUnassigned` y `notes`. También reconoce los nombres españoles de los campos. Las fechas se escriben como AAAA-MM-DD y se cuentan de forma inclusiva. El transporte de cada ciudad describe cómo se llega desde el destino anterior.
- **CSV** acepta comas o punto y coma, cabeceras y campos entrecomillados. El formato resumido usa `País;Días`. Para un destino preciso añade coordenadas, ciudad y fechas.
- **GPX** admite waypoints, puntos de rutas y tracks. Identifica el país mediante los polígonos locales. Los puntos sin marcas temporales comparten un día relativo. Los waypoints pueden incluir un elemento GPX de país para identificar la ciudad. Las paradas que coinciden en un mismo día se reproducen en el orden del archivo.

## Cuenta y nube

Copia `.env.example` a `.env.local` y establece la URL del proyecto y su clave publicable. Ejecuta una vez [el esquema de instalación](supabase/setup.sql) en un proyecto Supabase dedicado. Habilita el acceso por correo y añade el origen local o el dominio público a los destinos de redirección de Auth. En Vercel configura esas mismas variables antes de compilar.

En **Mi espacio**, el enlace de acceso por correo permite guardar una copia de la biblioteca privada y recuperar sus viajes combinándolos por identificador. Las fotografías y los vídeos se suben al bucket privado `atlas-media`. Las políticas de acceso restringen los archivos y la biblioteca a su propietario. La copia en la nube se inicia manualmente.

## Compartir y exportar

Los enlaces contienen una copia del recorrido en el fragmento de la URL y se abren desde el mismo dominio. Para compartir por internet, genera el enlace desde el despliegue público. El enlace omite las notas y el contenido multimedia. Las rutas muy extensas se pueden intercambiar mediante el archivo JSON.

El exportador graba una animación de 12 segundos mediante Canvas y MediaRecorder con las proporciones 16:9, 9:16 y 1:1. El archivo usa un códec disponible en el navegador. Mantén la pestaña visible durante la grabación.

## Verificación

`npm test` comprueba los totales del CSV, distancias, fechas, validaciones e importación. `npm run build` realiza la comprobación de tipos y la compilación. Para las pruebas de interfaz, instala Google Chrome y el motor WebKit de Playwright con `npx playwright install webkit`. Ejecuta `npm run test:browser` con el sitio disponible en `http://127.0.0.1:5174`. La variable `ATLAS_URL` permite cambiar el origen. Con `ATLAS_OFFLINE=1`, las pruebas sirven la carpeta `dist` dentro del propio contexto del navegador.

## Cartografía

La base usa datos de Natural Earth distribuidos por world-atlas, relieve del ejemplo earth-topology de three-globe, el catálogo world-countries y las banderas de flag-icons. Las licencias de las distribuciones están en `public/licenses`. Los créditos y enlaces figuran en [las fuentes cartográficas](public/licenses/fuentes.txt).
