# Dhwani is a static web app: the browser does the speech work, so the
# container only has to serve files. No build step, no secrets.
FROM nginx:1.27-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY public/ /usr/share/nginx/html/

EXPOSE 80
