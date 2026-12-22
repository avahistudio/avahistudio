# AGORA STUDIO

Studio website. Static HTML/CSS/JS, no build step.

- `projects.js` holds every project (title, location, type, role, text, images). Lists, counts and filters are built from it.
- `img/` holds the renders (WebP), with 800 px copies in `img/s`, 1600 px copies in `img/m` and depth maps for the walk-through in `img/depth`.
- `logo/` holds the Steel Column logo and symbol. Never cut or crop the letters.
- Bump `?v=` in `index.html` after any change, so visitors get the new files.
- `portfolio/` holds the PDF behind the Download portfolio buttons. After replacing it, bump its `?v=` and the size shown in `index.html`.
