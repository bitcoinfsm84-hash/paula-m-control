# Subir Paula M control a GitHub

> Esta guía es **solo GitHub**. Vercel y Supabase quedan para después.

## Antes de empezar

1. Tené Git instalado (`git --version`).
2. Creá un repositorio **vacío** en GitHub:
   - Nombre: `paula-m-control`
   - Visibilidad: **Private** (recomendado)
   - **No** agregues README, `.gitignore` ni licencia (el proyecto ya los tiene).
3. Abrí PowerShell en la carpeta del proyecto:

```powershell
cd "C:\Users\Usuario\Desktop\app de deudas"
```

## 1. Revisar qué se va a subir

```powershell
git status --short
git check-ignore -v .env.local
```

- `.env.local` **debe aparecer como ignorado** (no se sube).
- `public/sw.js` **no** debe estar ignorado. Comprobalo así:

```powershell
git check-ignore -v public/sw.js
```

Si **no** devuelve nada, está bien: el service worker se va a subir.
Si devuelve una regla, ejecutá `git add -f public/sw.js` después del `git add .`.

Las herramientas locales (`public/vista-previa.html`, `ver-en-movil.html`,
`qr-*`, QA) ya están ignoradas y **no** se suben.

## 2. Crear el commit

```powershell
git add .
git diff --cached --stat
git commit -m "fix: carga fluida de la libreta + rediseño y temas"
```

- `git diff --cached --stat` es opcional, para ver el resumen antes de confirmar.
- Si querés excluir documentación interna del commit:

```powershell
git reset .design docs DIAGNOSTICO.md DIAGNOSTICO-FUNCIONAL.md DISENO.md
```

(Los archivos quedan en tu carpeta, solo no entran al commit.)

## 3. Pasar la rama a `main` y conectar GitHub

```powershell
git branch -M main
git remote add origin https://github.com/TU-USUARIO/paula-m-control.git
git push -u origin main
```

Reemplazá `TU-USUARIO` por tu usuario real de GitHub.

Si Git pide credenciales, usá el navegador o un **Personal Access Token** (no la
contraseña de GitHub).

### Si el remoto ya existía

```powershell
git remote set-url origin https://github.com/TU-USUARIO/paula-m-control.git
git push -u origin main
```

### Si el repo de GitHub ya tenía un README

```powershell
git pull --rebase origin main
git push -u origin main
```

## 4. Verificar que quedó bien

```powershell
git status
git log --oneline -3
git ls-files public/sw.js
```

- `git status` debería decir `nothing to commit, working tree clean`.
- `git ls-files public/sw.js` debe mostrar la ruta (si no aparece, el service
  worker no se subió).
- En GitHub deberías ver `src/`, `public/`, `package.json`, etc.

## 5. Si algo sale mal

| Problema | Solución |
|---|---|
| `remote origin already exists` | `git remote set-url origin https://github.com/TU-USUARIO/paula-m-control.git` |
| `failed to push some refs` | `git pull --rebase origin main` y volver a pushear |
| Aparece `.env.local` en `git status` | No lo agregues; verificá `.gitignore` (`git check-ignore -v .env.local`) |
| `public/sw.js` no está en GitHub | `git add -f public/sw.js`, commit y push |
| Pide usuario/contraseña | Usá un PAT de GitHub o el login por navegador |

## 6. Importante

- No subas `.env.local` ni claves privadas.
- El repo puede ser privado; es una app con datos financieros.
- `public/sw.js` es código fuente del service worker: **tiene que estar** en el repo.
- La vista previa y las páginas de QA locales no se publican.
- Después de subir, para probar la app local con el fix:

```powershell
# si tenés un servidor viejo en el puerto 3000, cerralo primero
npm run dev
```

Abrí `http://localhost:3000`.
