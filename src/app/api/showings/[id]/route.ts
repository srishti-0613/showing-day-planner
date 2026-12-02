import { jsonError, UUID_RE } from '@/lib/server/http';
import { supabaseAdmin } from '@/lib/server/supabase';

/** DELETE /api/showings/:id : cancel a showing. */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) return jsonError(404, 'not_found', 'That showing no longer exists.');

  try {
    const { data, error } = await supabaseAdmin().from('showings').delete().eq('id', id).select('id');
    if (error) throw error;
    if (!data || data.length === 0) return jsonError(404, 'not_found', 'That showing no longer exists.');
    return new Response(null, { status: 204 });
  } catch (err) {
    console.error('Deleting showing failed:', err);
    return jsonError(503, 'storage_unavailable', "We couldn't cancel the showing right now. Please try again.");
  }
}
