# MythicShadows Mobile

Aplicación Android React Native con Expo para jugadores de MythicShadows. Consume la API Laravel de MythicShadows y mantiene separada la lógica móvil de la aplicación web.

## Requisitos

- Node.js 22.13 o superior.
- Android Studio y Android SDK para compilar localmente, o una cuenta Expo/EAS para compilar en la nube.
- Un teléfono Android o emulador accesible durante las pruebas.
- La API MythicShadows ejecutándose y accesible desde el teléfono.

## Configurar la API

1. Copia `.env.example` como `.env`.
2. Configura `EXPO_PUBLIC_API_BASE_URL` con la URL base de la API móvil, por ejemplo `http://192.168.1.11:8000/api`.
3. No uses `localhost` desde un teléfono: allí apunta al propio dispositivo.
4. La API debe permitir conexiones desde la red de desarrollo y usar HTTPS en producción.

## Iniciar

```powershell
npm install
npm run start
```

La vista web sirve para revisar pantallas, pero la captura requiere un development build Android y no funciona en Expo Go:

```powershell
npm run web
```

## Funcionalidad del jugador

- Inicio de sesión y restauración segura de sesión.
- Dashboard personal y datos filtrados por jugador.
- Registro de disponibilidad y kills por partida.
- Subida de capturas y consulta del estado del reporte.
- Configuración de capturas periódicas cada 60 segundos.
- Captura autorizada de la pantalla completa del teléfono.
- Pausa automática cuando el teléfono está bloqueado.
- Servicio Android visible mientras la captura está activa.
- Cámara y micrófono solo bajo solicitud explícita del jugador.

Las capturas pueden incluir cualquier aplicación visible, incluido WhatsApp. El servidor las almacena en almacenamiento privado y las asocia al usuario autenticado.

## API móvil

- `GET /mobile/captures/settings`
- `PUT /mobile/captures/settings`
- `POST /mobile/captures`

Antes de iniciar la API, ejecuta la migración de capturas y verifica que el guard de autenticación para tokens esté configurado.

## Compilación Android

La carpeta `android/` se genera con Expo Prebuild. Para compilar localmente se necesita Android SDK:

```powershell
npx expo prebuild --platform android
cd android
.\\gradlew.bat :app:assembleDebug
```

Para un APK remoto:

```powershell
npx eas-cli@latest login
npx eas-cli@latest build --platform android --profile preview
```

La captura mediante `MediaProjection` requiere un development build; Expo Go no incluye este módulo nativo.

## Seguridad y privacidad

- Android solicita autorización explícita para `MediaProjection`.
- Android muestra una notificación mientras el servicio está activo.
- Desactivar la opción detiene el servicio y deja de subir imágenes.
- Las imágenes no deben guardarse dentro de `public/`.
- No incluyas tokens, contraseñas ni URLs privadas en el repositorio.
