# CLAUDE.md — Timón
@PLATAFORMA.md

Las bases comunes están en `PLATAFORMA.md` (copia tal cual de la maestra de `Carloswxht/AutonomIA-Lab`; no se cambia aquí). Si este archivo contradice a `PLATAFORMA.md`, gana `PLATAFORMA.md`.

- **Al empezar cada sesión:** comparar la versión de `PLATAFORMA.md` (hoy: **16, 6 dic 2026**; copiada de la maestra el 12 dic) con la maestra. Si la de aquí es más vieja, avisar a Carlos y copiar la maestra tal cual antes de trabajar.
- **Nunca editar `PLATAFORMA.md` aquí.** Lo que afecte a todos los productos se apunta en «Para llevar a las bases».
- **Al terminar cada bloque de trabajo:** actualizar este archivo («Hecho», «Pendiente» y «Dónde lo dejamos»).

## Qué es
- **Timón**: asistente de turnos **por voz** para empresas que trabajan con cuadrantes de turnos. Lema propuesto: **«Timón. Sus turnos, bajo su mando.»**
- **Primer cliente:** una empresa de conserjería con muchos contratos con comunidades de vecinos y muchos cuadros de turnos.
- **Quien la usa: el encargado (70 años, no le gusta el móvil).** Pantalla tipo chat: pulsa un botón grande de micrófono, pregunta en voz alta («¿quién está hoy en Los Remedios por la tarde?») y abajo sale la respuesta en una burbuja con frases normales, más un botón «Escuchar» que la lee en voz alta.
- **Quien la compra: el dueño (50 y pico, perfil premium:** BMW, Mercedes, deportivo). Se le vende: ver desde su móvil quién está en cada comunidad y los huecos de la semana, menos llamadas y errores, e imagen ante las comunidades.
- Prototipo de pantalla aprobado como idea por Carlos: `https://claude.ai/artifact/7Je3koQRDrf47DyAns24aR` (lienzo de diseño; su contenido no se pudo leer desde la sesión: vale la descripción de aquí).
- **Nunca código propio de un cliente:** nombres de comunidades, horarios, colores y opciones de cada empresa salen de la base.

## Nombres (alta del 12 dic 2026)
- Producto **Timón** (en textos, con tilde); en código y base, sin tilde ni mayúsculas: carpeta `timon`, sufijo `_timon`, tipo de negocio `timon` (`comun.negocios.tipo`).
- Dirección: `https://timon.autonomialab.es` (GitHub Pages). Repositorio: `Carloswxht/Timon`.
- **Pendiente de Carlos:** comprobar la marca «Timón» en TMview (clases 9 —software/apps— y 42 —servicios informáticos/SaaS—) antes de publicitarla.

## Principios para el encargado (70 años) — mandan sobre cualquier idea de diseño
- **Una sola pantalla**, sin menús ni ajustes; nada que se pueda romper ni borrar.
- Letra grande (**21–22 px o más**), **Atkinson Hyperlegible** (dentro de la app, RGPD), mucho contraste, botones grandes.
- **Pulsar una vez para hablar y otra para terminar** (no mantener pulsado). Mientras escucha: «Le escucho… Hable tranquilo».
- Enseñar siempre **«Usted dijo: …»** para que vea qué se entendió.
- Respuestas **cortas, en frases, nunca tablas**. Trato de usted.
- ~~Preguntas sugeridas en botones~~: **apagadas por Carlos el 12 dic (v0.3)**: en el panel del micrófono, solo el botón verde, sin pastillas ni texto. Quedan en el código (`MOSTRAR_SUGERENCIAS = false` y `MOSTRAR_ESTADO = false` en `js/app.js`) por si se quieren otra vez.
- **La app se adelanta:** avisa de huecos sin cubrir al abrirla.

## Diseño de la pantalla (Carlos, 12 dic: «este es el prototipo, hazlo así»)
- **Manda el prototipo de Carlos** (captura del 12 dic): fondo claro; cabecera blanca con un círculo azul `#1F4E99` con la «T», «Timón» en negrita y «Hoy, sábado 12 de diciembre» debajo; conversación sobre beige `#F5F1EB`; respuestas en burbujas blancas sin etiqueta, con botón «Escuchar» de contorno azul; «🎙 Usted dijo» en burbuja azul suave `#DCE6F5` a la derecha; **panel del micrófono: solo el botón verde `#1E7B4F` grande y redondo** (Carlos, 12 dic, v0.3: fuera las pastillas de encima y «Pulse y pregunte» de debajo; al escuchar, el botón se pone rojo con un cuadrado y la conversación muestra «Le escucho… Hable tranquilo»). Los avisos (sin voz, sin micrófono) salen como burbuja de Timón. Horas en cifras («de 15:00 a 23:00»), frases como «Hoy por la tarde, en Los Remedios, está …» y «Mañana sábado abre Nervión …, a las 7:00».
- En el prototipo el título era «Turnos»; aquí va «Timón» (nombre del producto). La versión, pequeña arriba a la derecha.
- El aviso de huecos al abrir va en una burbuja ámbar con «Atención».

## Principios para el dueño
- Diseño **premium y sobrio**, como el interior de un coche de gama alta; nada de plantilla genérica de IA (sin degradados de colores, sin emojis, sin tarjetas con borde de color a la izquierda). (La pantalla del encargado sigue el prototipo de Carlos, arriba; la vista del dueño, en la Fase 3, se propone aparte.)
- Su vista: resumen de la semana, quién está en cada comunidad, huecos; gestión del cuadrante.

## Cómo funciona (propuesta del 12 dic, pendiente del «sí» de Carlos)
- **Web de páginas fijas en GitHub Pages, instalable (PWA)**, como los demás productos; el móvil habla con Supabase con la clave publicable. **Nunca `service_role` fuera de Supabase.**
- **Voz a texto:** reconocimiento de voz del navegador (`webkitSpeechRecognition`, Chrome Android, `es-ES`). En iPhone/Safari funciona solo en algunas versiones: plan B, escribir la pregunta o los botones de preguntas sugeridas. **Texto a voz:** `speechSynthesis` del móvil (voz española).
- **Respuestas:** Edge Function `preguntar-timon` (Supabase) que comprueba la cuenta, carga **solo los turnos de ese negocio** (los días que tocan) y llama a la API de Claude. Regla: **nunca inventar**; si no está en el cuadrante, «No lo tengo en el cuadrante». La clave `ANTHROPIC_API_KEY` solo como secreto de Supabase (la pone Carlos a mano).
  - Preguntas simples y frecuentes («¿quién está hoy en X por la tarde?», «¿qué huecos hay?») se pueden contestar sin IA (consulta directa), más rápido y gratis; la IA para entender la pregunta y redactar la respuesta.
  - **Modelo: Claude Haiku 5.5 (`claude-haiku-5-5`)**, elegido por Carlos el 12 dic; si falla en preguntas difíciles con los cuadrantes reales, probar Claude Opus 5.5. Precios de referencia (dic 2026, por millón de tokens, entrada/salida): Claude Haiku 5.5 `claude-haiku-5-5` 0,10 $/0,50 $; Claude Sonnet 5.5 `claude-sonnet-5-5` 2 $/10 $; Claude Opus 5.5 `claude-opus-5-5` 4 $/20 $.
- **Datos (carpeta `timon` de `autonomialab-db`, todo con `negocio_id`):** comunidades (centros de trabajo), trabajadores, turnos (fecha, franja, comunidad, trabajador), ausencias (vacaciones, bajas) y huecos (turno sin cubrir). Tablas cerradas; todo por funciones `public.*_timon` que comprueban usuario, negocio y rol; pruebas con dos negocios. Los cuadrantes reales (Excel, PDF o fotos) los pasa Carlos y se cargan con un archivo SQL en `datos/cambios/`.
- **Roles** (en `timon.personal_timon`): `encargado` (pregunta) y `dueno` (resumen y gestión). Panel de plataforma en `/plataforma/` con la cuenta de plataforma de Carlos, como MultiBar, Gymbro y SueloPro.
- **Opciones futuras, apagadas por defecto** (en `timon.ajustes_timon`): llamar al trabajador con un toque; cambios por voz («cambia a Luis por Pepa el lunes», siempre con confirmación); avisos de huecos al móvil.
- **Datos personales (RGPD):** los turnos llevan nombres de trabajadores (y quizá teléfonos). La empresa cliente es la **responsable**; autonomIA Lab, **encargado del tratamiento** (contrato de encargo antes del primer cliente real). A la API de Claude se manda lo mínimo (nombres y turnos, sin DNI ni datos de salud: una baja médica se guarda como «ausencia», sin motivo). Revisar con el asesor antes de datos reales: base en Frankfurt; la API de Claude procesa fuera de la UE salvo que se configure otra cosa (comprobar opciones de residencia de datos y retención).

## Plan por fases (propuesto el 12 dic; esperar el «sí» de Carlos en cada fase)
- **Fase 0 · Alta:** hecho en el repositorio (bases, notas, `.gitignore`). **DNS hecho el 12 dic** (Carlos: CNAME `timon` → `carloswxht.github.io` en la zona de `autonomialab.es`). **GitHub Pages activado el 12 dic** (Carlos: `main`, `/ (root)`, dominio `timon.autonomialab.es`, «DNS check successful»; primera publicación correcta). Falta: marcar «Enforce HTTPS» cuando GitHub dé el certificado (el micrófono solo funciona con https), TMview (Carlos) y Redirect URL en Supabase.
- **Fase 1 · Prototipo con datos de ejemplo, sin base (hecha en código el 12 dic, v0.1; falta probarla en el móvil de Carlos):** la pantalla del encargado funcionando en el móvil (micrófono, «Usted dijo», burbuja, Escuchar, preguntas sugeridas, aviso de huecos) con un cuadrante inventado en el propio archivo y respuestas calculadas sin IA. Capturas a 390 px.
- **Fase 2 · Base y panel (hecha el 12 dic, v0.5; base aplicada en Supabase con el «sí» de Carlos):** carpeta `timon`, funciones `*_timon`, login de Supabase, panel del dueño con roles, la app lee de la base en cada pregunta, pruebas con dos negocios. **Pendiente de la Fase 2:** Edge Function con Claude (Haiku 5.5) para las preguntas que el motor sin IA no entienda.
- **Fase 3 · Cuadrantes reales** del primer cliente y vista del dueño.
- **Fase 4 · Panel de plataforma**, `marca_correo_timon`, `es_dueno_timon` y registro en las bases.
- **Fase 5 · Antes del primer cliente de pago:** contrato y encargo del tratamiento, precio, plan Pro y copias.

## Cómo está hecho (v0.5)
- Páginas fijas sin frameworks ni build: `index.html`, `css/timon.css`, `js/datos-ejemplo.js` (cuadrante inventado: 5 comunidades de Sevilla, 10 personas, turnos de mañana 7–15, tarde 15–23 y noche 23–7; las fechas salen del día en que se abre: siempre 2 huecos y 3 ausencias en los próximos días), `js/respuestas.js` (entiende la pregunta y contesta sin IA; nunca inventa) y `js/app.js` (pantalla, voz y lectura). `manifest.json`, `sw.js` (primero la red, si no la copia), `icons/` (de `herramientas/iconos.js`), `fuentes/` (Atkinson Hyperlegible 400 y 700, licencia OFL), `CNAME` (`timon.autonomialab.es`) y `.nojekyll`.
- **Base (v0.5, `datos/cambios/2026-12-12-timon-base.sql`):** carpeta `timon` cerrada con `ajustes_timon` (horas de cada franja), `roles_timon` (permisos `preguntar`, `ver_cuadrante`, `editar_cuadrante`, `gestionar_equipo`; por defecto «Encargado» = preguntar + ver y «Solo preguntar»), `miembros_timon` (cuenta de `comun.usuarios` + rol; `es_dueno` puede todo), `comunidades_timon`, `trabajadores_timon` (solo nombre y apodos), `turnos_fijos_timon` (comunidad, franja, días 1–7, persona o vacío = hueco, desde/hasta) y `cambios_timon` (`ausencia` con motivo vacaciones/permiso/ausencia —nunca el médico—, `cubre`, `extra`, `sin_turno`; se anulan, no se borran). Funciones de la web: `yo_timon`, `datos_timon(desde, hasta)` (máx. 93 días), `guardar_comunidad_`, `guardar_trabajador_`, `guardar_turno_fijo_`, `quitar_turno_fijo_`, `guardar_cambio_`, `anular_cambio_`, `cargar_ejemplo_` (solo dueño y empresa vacía), `equipo_`, `guardar_rol_`, `alta_miembro_` (el dueño pone la contraseña inicial), `cambiar_miembro_` (rol o quitar acceso; nunca al dueño ni a uno mismo), `plataforma_alta_empresa_timon` (cuenta de plataforma) y `es_dueno_timon` (solo `service_role`). Ayudas en `privado`: `yo_timon`, `exigir_timon`, `alta_empresa_timon`, `cargar_ejemplo_timon`… Sin DELETE ni DROP.
- **`js/cuadrante.js`:** horario fijo + cambios → el cuadrante de cada día que usa `js/respuestas.js` (mismo formato que el de ejemplo; comprobado: con el ejemplo cargado en la base sale idéntico, 234 de 234 turnos). Orden: fijos → días sin turno → ausencias (dejan hueco) → quién cubre (solo cambia turnos que existen) → extra. Comunidades archivadas no salen. Apodos solos: el nombre sin «Los/El/calle…» y el nombre de pila.
- **App del encargado (v0.5):** entra **una vez** con su correo y contraseña (la sesión se queda en el móvil; letra grande); en cada pregunta lee el cuadrante de la base (de hoy −7 a +21 días), así cuenta el último cambio del panel; sin conexión contesta con lo último leído; si le quitan el acceso, vuelve a la entrada con el aviso. «Ver una demostración» (o `?ejemplo`) usa el cuadrante de ejemplo sin cuenta.
- **Panel (`/panel/`, `css/panel.css`, `js/panel.js`):** pestañas Semana (turnos y huecos de la semana, por día y comunidad), Horario fijo, Cambios, Comunidades, Personas y Equipo (cuentas y roles). Lo que no se puede, no se ve (según permisos), pero quien manda es la base. Formularios en una hoja que sube desde abajo. «He olvidado mi contraseña» con `resetPasswordForEmail` y vuelta a `/panel/?token_hash=…` (`verifyOtp` y contraseña nueva). Librería de Supabase copiada en `js/vendor/` (2.120.0, MIT) y conexión en `js/conexion.js` (solo clave publicable).
- **Voz:** `SpeechRecognition` en `es-ES`, una frase cada vez (`continuous = false`) y vuelve a escuchar sola hasta que se pulsa otra vez o pasa un minuto (en Android, `continuous = true` repite palabras). Sin reconocimiento de voz (o sin permiso de micrófono, o sin conexión): aparece «Escriba su pregunta». Leer: `speechSynthesis`, voz `es-ES`, velocidad 0,92; el botón pasa a «Parar».
- Horas en cifras, como en el prototipo (en la v0.1 iban «de 3 de la tarde a 11 de la noche» porque la Atkinson tacha el cero; Carlos prefirió su prototipo).
- Preguntas que entiende: quién abre / quién cierra (primer y último turno del día en una comunidad o en todas), quién libra (sin turno ese día; «¿libra Luis el lunes?»), quién está (hoy, mañana, pasado, ayer, un día de la semana, «el día 15», ahora, esta mañana/tarde/noche; por comunidad y/o franja), huecos, quién falta (vacaciones/permisos), dónde/cuándo trabaja una persona, la semana o el fin de semana de una comunidad o persona. Lo que no está: «No tengo … en el cuadrante». Teléfonos: «No tengo teléfonos en el cuadrante».

## Cómo se prueba
- Motor: `node pruebas/respuestas.test.js` (acaba en `PRUEBAS_OK`).
- Pantalla: `CAP=<carpeta> node herramientas/prueba-pantalla.js` (sirve el repositorio en el puerto 8765, voz y lectura simuladas, Chromium a 390 px; capturas inicio, escuchando, respuesta, huecos, sin voz y escrito; comprueba letra mínima 21 px y que no hay errores).
- Cuadrante: `node pruebas/cuadrante.test.js` (acaba en `CUADRANTE_OK`).
- Base: `PGHOST=/tmp PGPORT=5433 PGUSER=postgres sh pruebas/base.sh` en un Postgres 16 local (copia mínima de lo común en `pruebas/base-simulada.sql`; dos empresas, permisos, encargado sin poder cambiar, cuenta desactivada, la web sin acceso a tablas; acaba en `BASE_OK`).
- De punta a punta: `herramientas/prueba-panel.js` (Supabase simulado que ejecuta las funciones de verdad en el Postgres local, con el módulo `pg`): el dueño entra, carga el ejemplo, apunta un cambio y da acceso; el encargado entra en la app, pregunta, el dueño apunta otro cambio y la respuesta siguiente ya lo tiene; al recargar sigue dentro; luego se le quita el acceso.
- En el móvil de Carlos: lo que no se puede simular (permiso del micrófono, pitidos de Android al volver a escuchar, voz de lectura).

## Hecho
- 12 dic 2026: **v0.5 (PR #4, fusionado con el «aplica la base y fusiona» de Carlos): panel y base**. Base aplicada en Supabase con `execute_sql` antes de fusionar: 7 tablas con RLS, 23 funciones idénticas a la copia probada (md5 de cada una), la web sin acceso a la carpeta ni a las ayudas, `anon` sin ninguna función. Empresa de prueba «Conserjería de prueba» (`conserjeria-prueba`, negocio 24) con el dueño `carloswxht+timon@gmail.com`; probado en Supabase como esa cuenta (rol Dueño, 2 roles, sin comunidades aún) (lo pidió Carlos: «Haz un panel… Timón los va a leer cada que le pregunten algo»; «Dueño y pon roles»). Pruebas: base con dos empresas `BASE_OK`, cuadrante 18, motor 24, pantalla y panel de punta a punta en Chromium a 390 px sin errores.
- 12 dic 2026: **v0.4** (PR #3, fusionado): al pulsar para terminar, espera la frase que da el móvil (en Android llega al parar). Carlos dijo que «siempre da la misma respuesta»; falta su captura para confirmar que era esto.
- 12 dic 2026: **v0.3**: panel del micrófono solo con el botón verde (pastillas y texto apagados, no borrados). PR #2 fusionado con el «Fusiona» de Carlos. Pruebas del motor (24) y Chromium a 390 px sin errores. Publicación: GitHub Pages activo en `timon.autonomialab.es` (DNS correcto; https pendiente del certificado).
- 12 dic 2026: **v0.2**: pantalla rehecha según el prototipo de Carlos (claro, «T» azul, micrófono verde, pastillas), y preguntas «quién abre», «quién cierra» y «quién libra». 24 pruebas del motor y Chromium a 390 px sin errores.
- 12 dic 2026: **v0.1, prototipo de la Fase 1** (pantalla del encargado con datos de ejemplo, sin base ni IA). Probado con 20 preguntas automáticas y en Chromium a 390 px sin errores.
- 12 dic 2026: alta en el repositorio: `PLATAFORMA.md` v16 copiado tal cual de la maestra, este `CLAUDE.md` y `.gitignore` de secretos.

## Pendiente
- Carlos: poner su contraseña en el panel con «He olvidado mi contraseña» (cuenta `carloswxht+timon@gmail.com`), cargar el ejemplo o sus datos, dar acceso al encargado y probar la app con esa cuenta.
- Carlos: añadir `https://timon.autonomialab.es/**` en Supabase → Authentication → URL Configuration → Redirect URLs (sin esto, el correo de «contraseña nueva» no vuelve al panel).
- Carlos: comprobar la marca en TMview (clases 9 y 42); marcar «Enforce HTTPS» en GitHub Pages cuando salga el certificado y probar en su móvil.
- `marca_correo_timon` (correos con la imagen de cada empresa); mientras, salen con el nombre de la empresa y los colores de autonomIA Lab.
- La franja «ahora» del motor usa 7/15/23 fijos; si una empresa cambia sus horas, pasarle las suyas.
- Alta (pasos de `PLATAFORMA.md`): 4) carpeta `timon` en la base (aplicada el 12 dic); 5) producto contratable en `comun` (lo hace `alta_empresa_timon`); 6) DNS `timon` → `carloswxht.github.io` en DonDominio, GitHub Pages con dominio propio y `https://timon.autonomialab.es/**` en las Redirect URLs de Supabase; 7) `marca_correo_timon` (falta) y `es_dueno_timon` (hecha en el archivo de la base); 8) registrar el producto desde `autonomialab`.

## Para llevar a las bases (desde `autonomialab`)
- **Producto nuevo: Timón** (aún sin funcionar; registrar cuando lo esté). Fila del registro: `Timón (turnos por voz)` | `Timon` | `timon` | `timon.autonomialab.es` | `_timon` | en alta (12 dic): prototipo pendiente.
- Ficha para la web (cuando funcione): **Timón** · para empresas con cuadrantes de turnos (conserjería, limpieza, seguridad) · «Pregunte en voz alta quién está en cada sitio y qué huecos hay: Timón se lo dice y se lo lee.» · `timon.autonomialab.es` · precio sin decidir (no inventarlo).
- Primer producto que usa la API de Claude con datos personales: la regla común podría ser «la clave de la API de IA solo como secreto de Supabase; a la IA, los datos mínimos del negocio que pregunta».

## Dónde lo dejamos (12 dic 2026)
- PR #1 (v0.2), #2 (v0.3) y #3 (v0.4) fusionados en `main` el 12 dic con el «Fusiona» de Carlos. **v0.5 (panel + base, PR #4) aplicada en Supabase y fusionada** el 12 dic; empresa de prueba creada. Ahora: que cargue el ejemplo o sus datos en el panel, pruebe la app con su cuenta y mande los cuadrantes reales.
