# Entrar con Google en las apps de autonomIA Lab

Hecho primero en Turnos (v0.10.25, 15 dic 2026). Pensado para copiarlo en MultiBar, Gymbro, SueloPro y los productos que vengan.
Cada producto lo hace **en su propia sesión** (regla 3 de las bases); el ajuste de Supabase es común y se hace **una sola vez**.

## 1. Una sola vez para todos (lo hace Carlos, a mano)
Google Cloud y Supabase son comunes: una sola «clave de acceso» de Google sirve para todas las apps, porque todas usan la misma base (`autonomialab-db`).

1. Google Cloud Console (`https://console.cloud.google.com`) → crear el proyecto «autonomIA Lab».
2. «Google Auth Platform» (antes «Pantalla de consentimiento de OAuth») → Branding: nombre «autonomIA Lab», correo de asistencia, logo opcional. Público: **Externo** y **publicar la app** («En producción»). Con los permisos básicos (correo y perfil) Google no pide verificación.
3. «Clientes» → «Crear cliente» → **Aplicación web**. URI de redireccionamiento autorizado: `https://dorunbacwnkwdatfscri.supabase.co/auth/v1/callback`. Copiar el **ID de cliente** y el **secreto**.
4. Supabase → Authentication → Sign In / Providers → **Google** → encender, pegar el ID de cliente y el secreto → Save. **El secreto lo pega Carlos: nunca en un repositorio, ni en el chat.**
5. Las Redirect URLs de Supabase ya admiten cada subdominio (`https://<subdominio>/**`): no hace falta nada más.

Hecho el 15 dic: proyecto «autonomIA Lab» con página principal `https://autonomialab.es`, privacidad `https://autonomialab.es/privacidad/`, condiciones `https://autonomialab.es/aviso-legal/` y dominios autorizados `autonomialab.es` y el de Supabase; sin logo (con logo Google pide verificar la app). **Pendiente desde `autonomialab`:** que la privacidad de autonomialab.es diga que se puede entrar con Google y qué datos se reciben (nombre y correo).

Nota: la ventana de Google dice «Ir a dorunbacwnkwdatfscri.supabase.co». Para que diga «autonomialab.es» hace falta un dominio propio para Supabase (de pago): más adelante.

## 2. En cada app (su sesión)
- Pantalla de entrar: arriba **«Acceder con Google»** (botón blanco con la «G» de colores; es el texto que pide Google) y debajo **«Otro método de ingreso»**, que abre el formulario de siempre con «He olvidado mi contraseña».
- La app pregunta a Supabase si Google está encendido (`GET <URL>/auth/v1/settings` con la clave publicable → `external.google`). Si no lo está o no hay conexión, enseña el formulario de siempre: se puede publicar antes de configurar Google.
- `signInWithOAuth({ provider: 'google', options: { redirectTo: <enlace de la empresa>, queryParams: { prompt: 'select_account' } } })`. Con el flujo «implicit» (el que usan hoy las apps, con `detectSessionInUrl: false`), Google vuelve con `#access_token=…&refresh_token=…`: la app los pasa a `auth.setSession` y limpia la dirección; con `#error=…`, un aviso y la entrada.
- No cambiar `flowType` a `pkce` sin probar antes los correos de contraseña (`verifyOtp` con `token_hash`).
- Interruptor para apagarlo sin borrar (en Turnos, `ENTRAR_GOOGLE` en `js/app.js`).

## 3. Qué pasa con las cuentas (comprobado el 15 dic)
- Supabase **une solo** la cuenta de Google con la que ya existe si el correo es el mismo y está confirmado (todas las cuentas lo están). Misma persona, mismo negocio, mismo rol: no se crea nada en `comun`.
- **Las direcciones con «+» (`nombre+rol@gmail.com`) no sirven con Google:** Google da siempre el Gmail real. Para entrar con Google, el acceso se da con el Gmail real de cada persona; las cuentas con «+» siguen con contraseña.
- Correos que no son de Google: siguen con contraseña.
- Un desconocido que toque Google crea una cuenta vacía en Supabase Auth (no se puede cerrar el registro: Gymbro lo tiene abierto), sin fila en `comun.usuarios`, así que no ve nada: la app le dice que su correo no tiene acceso y cierra la sesión. Revisar de vez en cuando las cuentas de Auth sin `comun.usuarios`.
- Un correo = una cuenta en todo autonomIA Lab: si la misma persona está en dos productos con el mismo Gmail, eso ya lo impide la base (`CORREO_EN_USO`).
