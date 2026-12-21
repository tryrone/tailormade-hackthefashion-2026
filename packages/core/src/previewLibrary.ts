import type { SupabaseClient } from '@supabase/supabase-js';
export type PreviewLibraryCursor = { time: string; key: string };
export type PreviewLibraryItem = {
  key: string;
  source_id: string;
  kind: 'reviewed_3d' | 'generated_2d' | 'request_2d';
  order_id: string | null;
  title: string;
  garment: string;
  created_at: string;
  expires_at: string | null;
};
export type PreviewLibraryPage = {
  items: PreviewLibraryItem[];
  next_cursor: PreviewLibraryCursor | null;
};
export function previewLibraryApi(client: SupabaseClient) {
  return {
    async page(cursor: PreviewLibraryCursor | null = null): Promise<PreviewLibraryPage> {
      const { data, error } = await client.rpc('preview_library_page', { cursor, page_limit: 25 });
      if (error) throw error;
      return data;
    },
    async image(
      id: string,
    ): Promise<{ id: string; status: string; url: string | null; expires_at: string }> {
      const { data, error } = await client.functions.invoke('automatic-image', {
        body: { action: 'status', id },
      });
      if (error) throw error;
      if (
        data.id !== id ||
        data.status !== 'ready' ||
        !data.url ||
        !Number.isFinite(Date.parse(data.expires_at)) ||
        Date.parse(data.expires_at) <= Date.now()
      )
        throw new Error('This preview is unavailable or has expired.');
      return data;
    },
  };
}
