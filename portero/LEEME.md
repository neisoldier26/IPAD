# Portero de Normativa CP

Servidor (Cloudflare Worker) que entrega la app solo a equipos autorizados por el administrador.

- Cada navegador crea una llave que no se puede exportar; la solicitud de acceso envía la parte pública.
- El administrador autoriza, rechaza o quita el acceso en la app: menú **Accesos**.
- El administrador se reconoce por su permiso de GitHub (puede escribir en el repositorio); ese
  permiso queda en el portero para leer los archivos del repositorio aunque sea privado.
- Los archivos se leen siempre de la rama `main` del repositorio (se actualizan solos).
- `/salud/` queda abierta, como antes.

Publicar: `npx wrangler deploy` desde esta carpeta (requiere un token de Cloudflare con permiso
«Edit Cloudflare Workers» y el espacio KV `ACCESO`).
