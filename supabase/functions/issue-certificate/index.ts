// Supabase Edge Function : Émission sécurisée de certificats vérifiables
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
      return new Response(JSON.stringify({ error: 'Non authentifié' }), { status: 401, headers: corsHeaders });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) {
      return new Response(JSON.stringify({ error: 'Session invalide' }), { status: 401, headers: corsHeaders });
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const { studentId, courseId, manualOverride } = await req.json();

    const { data: student } = await adminClient.from('students').select('*').eq('id', studentId).single();
    const { data: course } = await adminClient.from('courses').select('*').eq('id', courseId).single();
    const { data: enrollment } = await adminClient
      .from('enrollments')
      .select('*')
      .eq('student_id', studentId)
      .eq('course_id', courseId)
      .single();

    if (!student || !course || !enrollment) {
      return new Response(JSON.stringify({ error: 'Dossier introuvable' }), { status: 404, headers: corsHeaders });
    }

    const { data: actor } = await adminClient.from('profiles').select('*').eq('id', user.id).single();
    const isAdmin = actor && (actor.role_slug === 'super_admin' || actor.role_slug === 'admin');

    if (manualOverride && !isAdmin) {
      return new Response(JSON.stringify({ error: "Validation manuelle réservée à l'administration" }), { status: 403, headers: corsHeaders });
    }

    const balanceClear = Number(enrollment.total_paid) >= Number(enrollment.total_due) - Number(enrollment.discount_amount) - Number(enrollment.scholarship_amount);
    if (!manualOverride && (!enrollment.access_granted || !balanceClear)) {
      return new Response(JSON.stringify({ error: 'Conditions administratives ou financières incomplètes' }), { status: 400, headers: corsHeaders });
    }

    const year = new Date().getFullYear();
    const randomPart = crypto.randomUUID().slice(0, 6).toUpperCase();
    const certificateNumber = `CPA-CERT-${year}-${randomPart}`;
    const verificationHash = crypto.randomUUID().replace(/-/g, '').slice(0, 16).toUpperCase();

    const { data: settings } = await adminClient.from('site_settings').select('certificate_signatory').eq('id', 1).single();

    const { data: cert, error: certErr } = await adminClient
      .from('certificates')
      .insert({
        certificate_number: certificateNumber,
        verification_hash: verificationHash,
        student_id: student.id,
        course_id: course.id,
        student_full_name: `${student.first_name} ${student.last_name}`,
        course_title: course.title,
        duration_label: course.duration_label,
        final_score: course.passing_score,
        authorized_signatory: settings?.certificate_signatory ?? 'Direction Générale CPA',
        issuance_mode: manualOverride ? 'manual' : 'automatic',
        issued_by: actor?.id ?? null,
      })
      .select()
      .single();

    if (certErr) throw certErr;

    await adminClient.from('enrollments').update({ status: 'Diplômé' }).eq('id', enrollment.id);
    await adminClient.from('audit_logs').insert({
      actor_profile_id: actor?.id ?? null,
      actor_email: actor?.email ?? 'system',
      actor_role: actor?.role_slug ?? 'system',
      action: 'CERTIFICATE_ISSUED',
      entity_type: 'certificates',
      entity_id: cert.id,
      details: { certificateNumber, studentId, courseId },
    });

    return new Response(JSON.stringify({ ok: true, certificate: cert }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), { status: 500, headers: corsHeaders });
  }
});
