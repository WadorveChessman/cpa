// Supabase Edge Function : Initialisation sécurisée du premier Super Administrateur
// Exécution unique protégée par secret serveur CPA_BOOTSTRAP_SECRET
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  const bootstrapSecret = Deno.env.get('CPA_BOOTSTRAP_SECRET');
  const providedSecret = req.headers.get('x-cpa-bootstrap-secret');

  if (!bootstrapSecret || providedSecret !== bootstrapSecret) {
    return new Response(JSON.stringify({ error: 'Accès refusé' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const adminClient = createClient(supabaseUrl, serviceRoleKey);

  // Vérifier qu'aucun Super Admin n'existe déjà
  const { count } = await adminClient
    .from('profiles')
    .select('id', { count: 'exact', head: true })
    .eq('role_slug', 'super_admin');

  if ((count ?? 0) > 0) {
    return new Response(
      JSON.stringify({ error: 'Un Super Administrateur existe déjà. Route désactivée.' }),
      { status: 409, headers: { 'Content-Type': 'application/json' } }
    );
  }

  const { email, password, firstName, lastName } = await req.json();
  if (!email || !password || password.length < 12) {
    return new Response(
      JSON.stringify({ error: 'Email valide et mot de passe >= 12 caractères requis.' }),
      { status: 400, headers: { 'Content-Type': 'application/json' } }
    );
  }

  const { data: created, error: authErr } = await adminClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });

  if (authErr || !created.user) {
    return new Response(JSON.stringify({ error: authErr?.message ?? 'Erreur création Auth' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  await adminClient.from('profiles').insert({
    id: created.user.id,
    email,
    first_name: firstName || 'Super',
    last_name: lastName || 'Admin',
    role_slug: 'super_admin',
    is_active: true,
    mfa_enabled: true,
  });

  await adminClient.from('audit_logs').insert({
    actor_profile_id: created.user.id,
    actor_email: email,
    actor_role: 'super_admin',
    action: 'BOOTSTRAP_SUPER_ADMIN',
    entity_type: 'profiles',
    entity_id: created.user.id,
  });

  return new Response(JSON.stringify({ ok: true, id: created.user.id }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
