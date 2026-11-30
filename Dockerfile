# Static build of Dhwani. Speech recognition here is the browser's own (Chrome,
# Edge); the Sarvam/Azure function in api/ runs on Vercel only.
# No build step, no secrets.
FROM nginx:1.27-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY public/ /usr/share/nginx/html/

EXPOSE 80
