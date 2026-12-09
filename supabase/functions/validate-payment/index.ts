// Supabase Edge Function : Validation sécurisée des paiements côté serveur
// Déploiement : supabase functions deploy validate-payment
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Authentification requise' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: userError } = await userClient.auth.getUser();
    if (userError || !user) {
      return new Response(JSON.stringify({ error: 'Jeton utilisateur invalide' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const { data: actor } = await adminClient
      .from('profiles')
      .select('id, email, role_slug, is_active')
      .eq('id', user.id)
      .single();

    if (!actor || !actor.is_active) {
      return new Response(JSON.stringify({ error: 'Compte inactif' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: hasPerm } = await adminClient.rpc('has_permission', { perm_code: 'payments.validate' });
    if (actor.role_slug !== 'super_admin' && !hasPerm) {
      await adminClient.from('auth_security_events').insert({
        user_email: actor.email,
        profile_id: actor.id,
        event_type: 'unauthorized_access_attempt',
        target_route: '/functions/validate-payment',
      });
      return new Response(JSON.stringify({ error: 'Permission insuffisante' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { paymentId, decision, rejectionReason } = await req.json();
    if (!paymentId || !['Validé', 'Refusé', 'Remboursé'].includes(decision)) {
      return new Response(JSON.stringify({ error: 'Paramètres de validation invalides' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: payment, error: pErr } = await adminClient
      .from('payments')
      .select('*')
      .eq('id', paymentId)
      .single();

    if (pErr || !payment) {
      return new Response(JSON.stringify({ error: 'Paiement introuvable' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { error: updErr } = await adminClient
      .from('payments')
      .update({
        status: decision,
        rejection_reason: decision === 'Refusé' ? rejectionReason ?? 'Justificatif non conforme' : null,
        validated_by: actor.id,
        validated_at: new Date().toISOString(),
      })
      .eq('id', paymentId);

    if (updErr) throw updErr;

    if (decision === 'Validé' && payment.enrollment_id) {
      const { data: enrollment } = await adminClient
        .from('enrollments')
        .select('*')
        .eq('id', payment.enrollment_id)
        .single();

      if (enrollment) {
        const newTotalPaid = Number(enrollment.total_paid || 0) + Number(payment.amount || 0);
        const fullyOrPartiallyCovered = newTotalPaid > 0;
        await adminClient
          .from('enrollments')
          .update({
            total_paid: newTotalPaid,
            status: fullyOrPartiallyCovered ? 'Actif' : enrollment.status,
            access_granted: fullyOrPartiallyCovered,
            validated_by: actor.id,
            validated_at: new Date().toISOString(),
          })
          .eq('id', enrollment.id);

        await adminClient
          .from('students')
          .update({ status: 'Actif' })
          .eq('id', payment.student_id);
      }
    }

    await adminClient.from('audit_logs').insert({
      actor_profile_id: actor.id,
      actor_email: actor.email,
      actor_role: actor.role_slug,
      action: `PAYMENT_${decision.toUpperCase()}`,
      entity_type: 'payments',
      entity_id: paymentId,
      details: { amount: payment.amount, currency: payment.currency, decision, rejectionReason },
    });

    return new Response(JSON.stringify({ ok: true, status: decision }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
