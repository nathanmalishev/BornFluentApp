/**
 * API client for the BornFluent mobile API (docs/MOBILE_API_PLAN.md).
 *
 * All server-dependent features (auth, community, custom stories, listening
 * grading, speaking assessment, optional sync) go through this module. On web
 * the base URL is same-origin (the dev/preview server proxies `/api` to the
 * local mock); on iOS/Android it defaults to the deployed HTTPS API. Point a
 * native build at the local mock with `VITE_API_BASE_URL` at build time.
 */
import { Capacitor } from '@capacitor/core';
import { normalizeLanguage, type LanguageCode } from './languages';
import type { ApiUser, Catalog, CommunityStory, DictionaryData, Story } from './types';

export class ApiError extends Error {
  status: number;
  code: string;
  fields?: Record<string, string[]>;
  constructor(status: number, code: string, message: string, fields?: Record<string, string[]>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export const PRODUCTION_API_BASE_URL = 'https://bornfluent.app';

export function resolveApiBaseUrl(input: {
  envBaseUrl?: string | null;
  native: boolean;
}): string {
  const override = typeof input.envBaseUrl === 'string' ? input.envBaseUrl.trim() : '';
  if (override) return override.replace(/\/+$/, '');
  // Native apps have no proxy/same-origin server: always talk to the deployed
  // API unless a build explicitly overrides it for the local mock.
  if (input.native) return PRODUCTION_API_BASE_URL;
  // Web: same-origin; Vite dev/preview proxies /api to the mock API.
  return '';
}

function defaultBaseUrl(): string {
  const env = (import.meta as any).env || {};
  return resolveApiBaseUrl({
    envBaseUrl: env.VITE_API_BASE_URL,
    native: Capacitor.isNativePlatform(),
  });
}

let apiBaseUrl = defaultBaseUrl();
let apiLanguage: LanguageCode = 'zh';

export function getApiBaseUrl(): string {
  return apiBaseUrl;
}

/** Active study language for `/api/v1` requests (`zh` omits the query param). */
export function setApiLanguage(language: unknown): void {
  apiLanguage = normalizeLanguage(language) ?? 'zh';
}

export function getApiLanguage(): LanguageCode {
  return apiLanguage;
}

/** Test-only override for the API base URL. */
export function setApiBaseUrl(url: string): void {
  apiBaseUrl = url.replace(/\/$/, '');
}

export function mediaUrl(key: string): string {
  const base = getApiBaseUrl();
  // Media file URLs stay key-based (`ru/seed/...`); no language query.
  return `${base}/api/v1/media/${key}`;
}
export function apiUrl(path: string): string {
  return `${getApiBaseUrl()}${path}`;
}

/**
 * Appends `language=<code>` to `/api/v1` paths for non-default study
 * languages (`ru`, `es`, `fr`). Chinese omits the parameter to keep the default
 * contract byte-compatible.
 */
export function withApiLanguage(path: string, language: LanguageCode = apiLanguage): string {
  const lang = normalizeLanguage(language) ?? 'zh';
  if (lang === 'zh') return path;
  if (!path.startsWith('/api/v1/') && path !== '/api/v1') return path;
  if (path.startsWith('/api/v1/media/')) return path;
  const hashIndex = path.indexOf('#');
  const hash = hashIndex >= 0 ? path.slice(hashIndex) : '';
  const withoutHash = hashIndex >= 0 ? path.slice(0, hashIndex) : path;
  const qIndex = withoutHash.indexOf('?');
  const basePath = qIndex >= 0 ? withoutHash.slice(0, qIndex) : withoutHash;
  const existing = qIndex >= 0 ? withoutHash.slice(qIndex + 1) : '';
  const params = new URLSearchParams(existing);
  params.set('language', lang);
  return `${basePath}?${params.toString()}${hash}`;
}

/** Full request URL including the active language query param. */
export function apiRequestUrl(path: string, language: LanguageCode = apiLanguage): string {
  return apiUrl(withApiLanguage(path, language));
}

// ---------------------------------------------------------------------------
// Token storage (in-memory + localStorage mirror for the API layer; the app
// store keeps the authoritative session token in IndexedDB).
// ---------------------------------------------------------------------------
let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
  try {
    if (token) localStorage.setItem('bf:token', token);
    else localStorage.removeItem('bf:token');
  } catch {
    /* ignore */
  }
}

export function getAuthToken(): string | null {
  if (authToken) return authToken;
  try {
    return localStorage.getItem('bf:token');
  } catch {
    return null;
  }
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  auth?: boolean;
  formData?: FormData;
  signal?: AbortSignal;
  language?: LanguageCode;
}

async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, auth = true, formData, signal, language } = opts;
  const headers: Record<string, string> = {};
  if (auth) {
    const token = getAuthToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  let payload: BodyInit | undefined;
  if (formData) {
    payload = formData;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  let res: Response;
  try {
    res = await fetch(apiRequestUrl(path, language), { method, headers, body: payload, signal });
  } catch (err: any) {
    throw new ApiError(0, 'network_error', err?.message || 'Network request failed');
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let json: any = undefined;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    /* non-JSON */
  }
  if (!res.ok) {
    const e = json?.error;
    if (e && typeof e === 'object') {
      throw new ApiError(res.status, e.code || 'error', e.message || res.statusText, e.fields);
    }
    throw new ApiError(res.status, 'error', json?.message || text || res.statusText);
  }
  return json as T;
}

// ---------------------------------------------------------------------------
// Endpoints
// ---------------------------------------------------------------------------
export interface AuthResponse {
  token: string;
  user: ApiUser;
}

export interface SyncState {
  revision: number;
  settings: Record<string, unknown> | null;
  wordProgress: any[];
  tags?: any[];
  categories?: any[];
  storyProgress: any[];
  listeningMisses: any[];
  votes: any[];
}

export interface CustomStoryRequest {
  id: number;
  title: string | null;
  kind: 'prompt' | 'word_list' | 'known_words';
  format: 'story' | 'dialogue';
  prompt: string | null;
  hskLevel: number;
  maxStoryTokens: number;
  creditsCharged: number;
  vocabPreference: 'level' | 'my_words';
  voice: string | null;
  wordList: string[];
  categoryId?: number | null;
  status: 'queued' | 'processing' | 'published' | 'failed';
  error: string | null;
  storyId: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface WordListValidation {
  recognized: string[];
  unrecognized: string[];
  hskLevelHint: {
    suggested?: number | null;
    words?: { word: string; level: number }[];
    message?: string | null;
  };
}

export interface MediaManifestFile {
  key: string;
  bytes?: number;
  sha256?: string;
}

export interface MediaManifest {
  version: string;
  keys: MediaManifestFile[];
}

export interface CustomOptions {
  voices: { id: string; label: string }[];
  maxStoryTokens: { min: number; max: number; default: number };
  creditCostPerToken: number;
}

export const api = {
  // Auth
  register(input: { username: string; password: string; password_confirmation?: string }) {
    return request<AuthResponse>('/api/v1/auth/register', {
      method: 'POST',
      body: input,
      auth: false,
    });
  },
  login(input: { username: string; password: string }) {
    return request<AuthResponse>('/api/v1/auth/login', { method: 'POST', body: input, auth: false });
  },
  logout() {
    return request<void>('/api/v1/auth/session', { method: 'DELETE' });
  },
  me(opts: { language?: LanguageCode } = {}) {
    return request<{ user: ApiUser; settings: Record<string, unknown> | null }>('/api/v1/me', {
      language: opts.language,
    });
  },
  deleteAccount() {
    return request<void>('/api/v1/me', {
      method: 'DELETE',
      body: { confirm: 'DELETE' },
    });
  },

  // Catalog (bundled snapshot is primary; these allow refresh)
  catalog() {
    return request<{ version: string; stories: Story[] }>('/api/v1/catalog', { auth: false });
  },
  dictionary() {
    return request<{ version: string; entries: DictionaryData['entries'] }>('/api/v1/dictionary', {
      auth: false,
    });
  },
  catalogBundled() {
    return request<Catalog>('/api/v1/catalog', { auth: false });
  },

  /**
   * Read-only media manifest (key list + sizes/hashes) used for offline packs.
   * Supports ETag + a client timeout; 304 returns `notModified: true`.
   */
  async mediaManifest(
    opts: { etag?: string | null; timeoutMs?: number; language?: LanguageCode } = {},
  ): Promise<{ manifest: MediaManifest | null; etag: string | null; notModified: boolean }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 8000);
    try {
      const headers: Record<string, string> = {};
      if (opts.etag) headers['If-None-Match'] = opts.etag;
      let res: Response;
      try {
        res = await fetch(apiRequestUrl('/api/v1/media-manifest', opts.language ?? apiLanguage), {
          headers,
          signal: controller.signal,
        });
      } catch (err: any) {
        throw new ApiError(0, 'network_error', err?.message || 'Media manifest request failed');
      }
      if (res.status === 304) {
        return { manifest: null, etag: opts.etag ?? null, notModified: true };
      }
      if (!res.ok) {
        throw new ApiError(res.status, 'error', `Media manifest failed (${res.status})`);
      }
      const json: any = await res.json();
      const keys: MediaManifestFile[] = [];
      if (json && Array.isArray(json.keys)) {
        for (const raw of json.keys) {
          if (!raw || typeof raw.key !== 'string' || raw.key.trim() === '') continue;
          const entry: MediaManifestFile = { key: raw.key };
          if (typeof raw.bytes === 'number' && Number.isFinite(raw.bytes) && raw.bytes >= 0) {
            entry.bytes = raw.bytes;
          }
          if (typeof raw.sha256 === 'string' && raw.sha256 !== '') entry.sha256 = raw.sha256;
          keys.push(entry);
        }
      }
      return {
        manifest: {
          version: typeof json?.version === 'string' ? json.version : '',
          keys,
        },
        etag: res.headers.get('etag'),
        notModified: false,
      };
    } finally {
      clearTimeout(timer);
    }
  },

  // Sync (optional backup/restore)
  getSync(opts: { language?: LanguageCode } = {}) {
    return request<SyncState>('/api/v1/sync', { language: opts.language });
  },
  postSync(payload: Record<string, unknown>, opts: { language?: LanguageCode } = {}) {
    return request<{ revision: number; applied: number; serverState: SyncState }>('/api/v1/sync', {
      method: 'POST',
      body: payload,
      language: opts.language,
    });
  },

  // Community
  communityStories(level?: number | null) {
    const q = level ? `?level=${level}` : '';
    return request<{ stories: CommunityStory[]; liked: CommunityStory[] }>(
      `/api/v1/community/stories${q}`,
    );
  },
  communityLiked(level?: number | null) {
    const q = level ? `?level=${level}` : '';
    return request<{ stories: CommunityStory[] }>(`/api/v1/community/liked${q}`);
  },
  communityLevels() {
    return request<{ levels: { level: number; count: number }[] }>('/api/v1/community/levels', {
      auth: false,
    });
  },
  toggleUpvote(storyId: number) {
    return request<{ upvoted: boolean; upvotes_count: number }>(
      `/api/v1/community/stories/${storyId}/upvote`,
      { method: 'POST' },
    );
  },
  reportStory(storyId: number, reason: string, details?: string) {
    return request<{ reported: boolean }>(
      `/api/v1/community/stories/${storyId}/report`,
      {
        method: 'POST',
        body: { reason, details: details || null },
      },
    );
  },
  deleteCommunityStory(storyId: number) {
    return request<{ deleted: boolean; story_id?: number }>(
      `/api/v1/community/stories/${storyId}`,
      { method: 'DELETE' },
    );
  },
  blockAuthor(username: string) {
    return request<{ blocked: boolean; username: string }>(
      `/api/v1/community/users/${encodeURIComponent(username)}/block`,
      { method: 'POST' },
    );
  },
  unblockAuthor(username: string) {
    return request<{ blocked: boolean; username: string }>(
      `/api/v1/community/users/${encodeURIComponent(username)}/block`,
      { method: 'DELETE' },
    );
  },

  // Custom stories
  async customOptions(): Promise<CustomOptions> {
    const raw = await request<any>('/api/v1/custom/options');
    return {
      voices: raw.voices || [],
      maxStoryTokens: raw.maxStoryTokens ?? raw.max_story_tokens ?? { min: 30, max: 500, default: 90 },
      creditCostPerToken: raw.creditCostPerToken ?? raw.credit_cost_per_token ?? 1,
    };
  },
  validateWordList(text: string) {
    return request<WordListValidation>('/api/v1/custom/word-list/validate', {
      method: 'POST',
      body: { text },
    });
  },
  createCustomRequest(input: Record<string, unknown>) {
    return request<{ request: CustomStoryRequest }>('/api/v1/custom/requests', {
      method: 'POST',
      body: input,
    });
  },
  customRequests(limit = 10) {
    return request<{ requests: CustomStoryRequest[]; credits: number }>(
      `/api/v1/custom/requests?limit=${limit}`,
    );
  },
  customRequest(id: number) {
    return request<{ request: CustomStoryRequest }>(`/api/v1/custom/requests/${id}`);
  },

  // Listening game
  gradeListening(sentenceId: number, answer: string) {
    return request<{ score: number; passed: boolean }>('/api/v1/listening/grade', {
      method: 'POST',
      body: { sentence_id: sentenceId, answer },
    });
  },
  listeningMisses() {
    return request<{ missed_counts: Record<string, number>; focus_sentence_ids: number[] }>(
      '/api/v1/listening/misses',
    );
  },

  // Practice
  practiceConfig() {
    return request<{ enabled: boolean }>('/api/v1/practice/config', { auth: false });
  },
  assessPractice(input: { kind: 'word' | 'sentence'; targetId: number; audio: Blob; filename?: string }) {
    const fd = new FormData();
    fd.append('kind', input.kind);
    fd.append('target_id', String(input.targetId));
    fd.append('audio', input.audio, input.filename || 'recording.webm');
    return request<{ attempt_id: number; result: any }>('/api/v1/practice/assess', {
      method: 'POST',
      formData: fd,
    });
  },
  practiceAttempt(id: number) {
    return request<{ attempt_id: number; result: any }>(`/api/v1/practice/attempts/${id}`);
  },
};

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return 'Something went wrong';
}
