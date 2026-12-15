// Avisos al celular. El mensaje trae solo un título corto: nunca notas ni datos personales.
self.addEventListener("push", (event) => {
  let datos = {};
  try { datos = event.data ? event.data.json() : {}; } catch (e) { datos = {}; }
  const titulo = typeof datos.titulo === "string" && datos.titulo ? datos.titulo.slice(0, 100) : "Tenés un aviso nuevo";
  event.waitUntil(self.registration.showNotification("Aulita", { body: titulo, icon: "icon-192.png", badge: "icon-192.png", tag: "aulita-aviso", data: { url: "/" } }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((ws) => {
    for (const w of ws) { if ("focus" in w) return w.focus(); }
    return self.clients.openWindow("/");
  }));
});
