// Edge Function de Supabase: manda el aviso al celular cuando se crea una notificación.
// Variables que pone Supabase: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
// Hay que cargar a mano (supabase secrets set): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:tu@correo), WEBHOOK_SECRET.
// Desplegar con --no-verify-jwt: la protege el encabezado x-webhook-secret.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3";
import { manejar, type Deps } from "./manejador.ts";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
webpush.setVapidDetails(Deno.env.get("VAPID_SUBJECT")!, Deno.env.get("VAPID_PUBLIC_KEY")!, Deno.env.get("VAPID_PRIVATE_KEY")!);

const deps: Deps = {
  secretoWebhook: Deno.env.get("WEBHOOK_SECRET") ?? "",
  rpc: (nombre, args) => admin.rpc(nombre, args) as never,
  enviar: async (s, carga) => {
    try {
      const x = await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, carga, { TTL: 3600 });
      return { estado: x.statusCode };
    } catch (e) {
      return { estado: (e as { statusCode?: number }).statusCode ?? 0 };
    }
  },
};
Deno.serve((req) => manejar(req, deps));
