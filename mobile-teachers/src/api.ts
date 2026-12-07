import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';

/**
 * الاتصال بنفس API المنصة الحالية. على الهاتف: العنوان المنشور (أو VITE_API_URL عند البناء).
 * في متصفح التطوير: /api عبر وكيل Vite.
 * الرمز يُحفظ في Preferences (SharedPreferences "CapacitorStorage") ليقرأه عامل الإشعارات الأصلي أيضاً.
 */
export const API_BASE: string = Capacitor.isNativePlatform()
  ? (import.meta.env.VITE_API_URL as string | undefined) || 'https://fafin-school.onrender.com/api'
  : '/api';

const TOKEN_KEY = 'token';
let token: string | null = null;
let onUnauthorized: (() => void) | null = null;

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export async function loadToken() {
  token = (await Preferences.get({ key: TOKEN_KEY })).value;
  await Preferences.set({ key: 'apiBase', value: API_BASE });
  return token;
}
export async function setToken(t: string | null) {
  token = t;
  if (t) await Preferences.set({ key: TOKEN_KEY, value: t });
  else await Preferences.remove({ key: TOKEN_KEY });
}
export function getToken() {
  return token;
}
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

async function request<T>(method: string, path: string, body?: unknown, opts: { auth?: boolean; timeoutMs?: number } = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token && opts.auth !== false) headers.Authorization = `Bearer ${token}`;
  const ctrl = new AbortController();
  // الخادم قد يحتاج قرابة دقيقة ليستيقظ في أول طلب
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 90_000);
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, signal: ctrl.signal });
  } catch {
    throw new ApiError('تعذر الاتصال بالخادم. تحقق من اتصال الإنترنت ثم أعد المحاولة', 0);
  } finally {
    clearTimeout(timer);
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const raw = (data as { message?: string | string[] } | null)?.message;
    const msg = Array.isArray(raw) ? raw.join('، ') : raw || 'حدث خطأ غير متوقع';
    if (res.status === 401 && opts.auth !== false && token) onUnauthorized?.();
    throw new ApiError(msg, res.status);
  }
  return data as T;
}

export const api = {
  get: <T>(p: string) => request<T>('GET', p),
  post: <T>(p: string, b?: unknown) => request<T>('POST', p, b ?? {}),
  put: <T>(p: string, b?: unknown) => request<T>('PUT', p, b ?? {}),
  patch: <T>(p: string, b?: unknown) => request<T>('PATCH', p, b ?? {}),
  del: <T>(p: string) => request<T>('DELETE', p),
  login: (username: string, password: string) =>
    request<{ accessToken: string; user: { id: string; fullName: string; role: string; mustChangePassword: boolean } }>('POST', '/auth/teacher-mobile-login', { username, password }, { auth: false }),
};

/** تنزيل مرفق (واجب/رسالة) ثم فتحه عبر نافذة المشاركة في النظام */
export async function openAttachment(id: string, name: string) {
  if (!Capacitor.isNativePlatform()) {
    const res = await fetch(`${API_BASE}/files/${id}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new ApiError('تعذر تنزيل الملف', res.status);
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return;
  }
  const { Filesystem, Directory } = await import('@capacitor/filesystem');
  const { Share } = await import('@capacitor/share');
  const safe = name.replace(/[\\/:*?"<>|]/g, '_');
  const r = await Filesystem.downloadFile({ url: `${API_BASE}/files/${id}`, path: `attachments/${Date.now()}-${safe}`, directory: Directory.Cache, headers: { Authorization: `Bearer ${token}` }, recursive: true });
  if (!r.path) throw new ApiError('تعذر تنزيل الملف', 0);
  await Share.share({ title: name, files: [r.path] });
}

export interface Uploaded {
  id: string;
  originalName: string;
  size: number;
}

/** رفع مرفق (POST /files، حقل file) — نفس قيود الخادم: الأنواع المسموحة وحد الحجم */
export async function uploadFile(file: File): Promise<Uploaded> {
  const fd = new FormData();
  fd.append('file', file, file.name);
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/files`, { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: fd });
  } catch {
    throw new ApiError('تعذر رفع الملف. تحقق من الاتصال', 0);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const raw = (data as { message?: string | string[] } | null)?.message;
    throw new ApiError(Array.isArray(raw) ? raw.join('، ') : raw || 'تعذر رفع الملف', res.status);
  }
  return data as Uploaded;
}
