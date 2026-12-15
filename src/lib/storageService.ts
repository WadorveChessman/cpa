import { getSupabaseClient, isSupabaseConfigured, parseSupabaseError } from './supabaseClient';
import type { MediaAssetType, VideoProvider } from '../types/cpa';

export type StorageBucketName =
  | 'course-thumbnails'
  | 'instructor-avatars'
  | 'lesson-images'
  | 'course-videos'
  | 'course-documents'
  | 'student-documents'
  | 'certificates';

const PUBLIC_BUCKETS = new Set<StorageBucketName>([
  'course-thumbnails',
  'instructor-avatars',
  'lesson-images',
]);

const BUCKET_MAX_MB: Record<StorageBucketName, number> = {
  'course-thumbnails': 5,
  'instructor-avatars': 5,
  'lesson-images': 10,
  'course-videos': 500,
  'course-documents': 50,
  'student-documents': 15,
  certificates: 10,
};

export function inferAssetTypeFromFile(file: { name: string; type?: string }): MediaAssetType {
  const mime = (file.type || '').toLowerCase();
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (mime.startsWith('video/') || ['mp4', 'webm', 'mov', 'm4v'].includes(ext)) return 'video';
  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].includes(ext)) return 'image';
  if (mime.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a'].includes(ext)) return 'audio';
  if (ext === 'vtt' || ext === 'srt') return 'subtitle';
  if (['pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'txt', 'zip'].includes(ext)) return 'document';
  return 'other';
}

export function extractYouTubeEmbedUrl(rawUrl: string): string | null {
  try {
    const url = new URL(rawUrl.trim());
    const host = url.hostname.toLowerCase();
    let videoId: string | null = null;
    if (host.includes('youtu.be')) {
      videoId = url.pathname.replace(/^\//, '').split('/')[0] || null;
    } else if (host.includes('youtube.com')) {
      if (url.pathname.startsWith('/embed/')) {
        videoId = url.pathname.split('/')[2] || null;
      } else if (url.pathname.startsWith('/shorts/')) {
        videoId = url.pathname.split('/')[2] || null;
      } else {
        videoId = url.searchParams.get('v');
      }
    }
    if (!videoId || !/^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) return null;
    return `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&modestbranding=1`;
  } catch {
    return null;
  }
}

export function extractVimeoEmbedUrl(rawUrl: string): string | null {
  try {
    const url = new URL(rawUrl.trim());
    if (!url.hostname.toLowerCase().includes('vimeo.com')) return null;
    const match = url.pathname.match(/(\d{6,15})/);
    if (!match) return null;
    return `https://player.vimeo.com/video/${match[1]}`;
  } catch {
    return null;
  }
}

export function detectVideoProvider(urlOrPath?: string): VideoProvider | undefined {
  if (!urlOrPath) return undefined;
  const lower = urlOrPath.toLowerCase();
  if (lower.includes('youtube.com') || lower.includes('youtu.be')) return 'youtube';
  if (lower.includes('vimeo.com')) return 'vimeo';
  if (lower.includes('/storage/v1/object/') || !/^https?:\/\//i.test(urlOrPath)) return 'storage';
  return 'external';
}

export interface UploadStorageResult {
  ok: boolean;
  error?: string;
  bucket?: StorageBucketName;
  storagePath?: string;
  publicUrl?: string;
  mimeType?: string;
  fileSizeBytes?: number;
}

export async function uploadAssetToBucket(params: {
  bucket: StorageBucketName;
  file: File;
  folder?: string;
}): Promise<UploadStorageResult> {
  const { bucket, file, folder = 'general' } = params;
  const maxBytes = (BUCKET_MAX_MB[bucket] ?? 25) * 1024 * 1024;
  if (file.size > maxBytes) {
    return {
      ok: false,
      error: `Le fichier dépasse la taille maximale autorisée (${BUCKET_MAX_MB[bucket]} Mo).`,
    };
  }

  const safeName = file.name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .toLowerCase();
  const safeFolder = folder.replace(/[^a-zA-Z0-9/_-]+/g, '-');
  const storagePath = `${safeFolder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeName}`;

  const supabase = getSupabaseClient();
  if (!isSupabaseConfigured || !supabase) {
    // Repli local uniquement si Supabase n'est pas configuré en environnement de test
    const localBlobUrl = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
      ? URL.createObjectURL(file)
      : `/local-asset/${storagePath}`;
    return {
      ok: true,
      bucket,
      storagePath,
      publicUrl: localBlobUrl,
      mimeType: file.type || 'application/octet-stream',
      fileSizeBytes: file.size,
    };
  }

  const { error } = await supabase.storage.from(bucket).upload(storagePath, file, {
    cacheControl: '3600',
    upsert: false,
    contentType: file.type || undefined,
  });

  if (error) {
    const parsed = parseSupabaseError(error, 'Impossible de téléverser le fichier vers Supabase Storage.');
    return { ok: false, error: parsed.userMessage };
  }

  let accessibleUrl: string | undefined;
  if (PUBLIC_BUCKETS.has(bucket)) {
    const { data } = supabase.storage.from(bucket).getPublicUrl(storagePath);
    accessibleUrl = data.publicUrl;
  } else {
    const { data } = await supabase.storage.from(bucket).createSignedUrl(storagePath, 60 * 60);
    accessibleUrl = data?.signedUrl;
  }

  return {
    ok: true,
    bucket,
    storagePath,
    publicUrl: accessibleUrl,
    mimeType: file.type || 'application/octet-stream',
    fileSizeBytes: file.size,
  };
}

export async function getAssetAccessUrl(params: {
  bucket: StorageBucketName;
  storagePath?: string;
  fallbackUrl?: string;
  expiresInSeconds?: number;
}): Promise<string | null> {
  const { bucket, storagePath, fallbackUrl, expiresInSeconds = 3600 } = params;
  const supabase = getSupabaseClient();
  if (!storagePath || !isSupabaseConfigured || !supabase) {
    return fallbackUrl || null;
  }

  if (PUBLIC_BUCKETS.has(bucket)) {
    const { data } = supabase.storage.from(bucket).getPublicUrl(storagePath);
    return data.publicUrl || fallbackUrl || null;
  }

  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(storagePath, expiresInSeconds);

  if (error || !data?.signedUrl) {
    return fallbackUrl || null;
  }
  return data.signedUrl;
}

export async function removeAssetFromBucket(params: {
  bucket: StorageBucketName;
  storagePath: string;
}): Promise<{ ok: boolean; error?: string }> {
  const supabase = getSupabaseClient();
  if (!isSupabaseConfigured || !supabase) {
    return { ok: true };
  }
  const { error } = await supabase.storage.from(params.bucket).remove([params.storagePath]);
  if (error) {
    return { ok: false, error: parseSupabaseError(error).userMessage };
  }
  return { ok: true };
}
