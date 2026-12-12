// Edge Function de Supabase: ingreso de estudiantes (alta, entrar, cambiar PIN, reiniciar PIN).
// Variables: SUPABASE_URL, SUPABASE_ANON_KEY y SUPABASE_SERVICE_ROLE_KEY las pone Supabase.
// Hay que cargar a mano (supabase secrets set): PIN_SECRET (32+ caracteres al azar), EMAIL_DOMINIO, ORIGEN_PERMITIDO.
import { createClient } from "npm:@supabase/supabase-js@2";
import { exigirSecreto } from "./logica.ts";
import { manejar, type Deps } from "./manejador.ts";

const url = Deno.env.get("SUPABASE_URL")!;
const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const sinSesion = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, service, sinSesion);

const deps: Deps = {
  secreto: exigirSecreto(Deno.env.get("PIN_SECRET")),
  dominio: Deno.env.get("EMAIL_DOMINIO") ?? "estudiantes.invalid",
  origenPermitido: Deno.env.get("ORIGEN_PERMITIDO") ?? "*",
  rpc: (nombre, args) => admin.rpc(nombre, args) as never,
  rpcComo: (jwt, nombre, args) =>
    createClient(url, anon, { ...sinSesion, global: { headers: { Authorization: `Bearer ${jwt}` } } }).rpc(nombre, args) as never,
  // El id se fija a mano para que la contraseña y el correo salgan de él.
  crearUsuario: async (id, email, password) => {
    const { error } = await admin.auth.admin.createUser({ id, email, password, email_confirm: true } as never);
    return { error };
  },
  borrarUsuario: async (id) => { await admin.auth.admin.deleteUser(id); },
  cambiarPassword: async (id, password) => {
    const { error } = await admin.auth.admin.updateUserById(id, { password });
    return { error };
  },
  iniciarSesion: async (email, password) => {
    const { data, error } = await createClient(url, anon, sinSesion).auth.signInWithPassword({ email, password });
    if (error || !data.session) return null;
    const { access_token, refresh_token, expires_in } = data.session;
    return { access_token, refresh_token, expires_in };
  },
  usuarioDeToken: async (jwt) => {
    const { data, error } = await admin.auth.getUser(jwt);
    return error || !data.user ? null : data.user.id;
  },
};

Deno.serve((req) => manejar(req, deps));
