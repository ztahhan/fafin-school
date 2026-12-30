'use client';
import { canonicalNames, localizeNames, tr, tx } from './i18n';

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string, public details?: Record<string, unknown>) {
    super(message);
  }
}

/** تسأل المستخدم كلمة مروره قبل عملية حساسة. تضبطها PasswordPrompt */
export const passwordPrompt: { ask?: () => Promise<boolean> } = {};

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

async function request<T>(method: Method, path: string, body?: unknown): Promise<T> {
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: body && !isForm ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? (isForm ? (body as FormData) : JSON.stringify(canonicalNames(body))) : undefined,
    });
  } catch {
    throw new ApiError(0, tx('تعذر الاتصال بالخادم. تحقق من الاتصال وحاول مجدداً'));
  }
  if (res.status === 401 && !path.startsWith('/auth/login') && !path.startsWith('/auth/confirm-password')) {
    if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
      window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
    }
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const msg = (data as { message?: string })?.message || tx('حدث خطأ غير متوقع');
    if (res.status === 403 && msg.includes('تغيير كلمة المرور') && typeof window !== 'undefined') {
      window.location.href = '/change-password';
    }
    const code = (data as { code?: string })?.code;
    if (code === 'PASSWORD_REQUIRED' && passwordPrompt.ask && (await passwordPrompt.ask())) return request<T>(method, path, body);
    throw new ApiError(res.status, tr(msg), code, (data as { details?: Record<string, unknown> })?.details);
  }
  return localizeNames(data as T);
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body ?? {}),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, body ?? {}),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, body ?? {}),
  del: <T>(path: string) => request<T>('DELETE', path),
  upload: <T>(file: File, path = '/files') => {
    const fd = new FormData();
    fd.append('file', file);
    return request<T>('POST', path, fd);
  },
};

/** تنزيل ملف (Excel أو مرفق) مع إظهار رسالة الخطأ إن وجدت */
export async function downloadFile(path: string, fallbackName = tx('ملف')) {
  const res = await fetch(`/api${path}`, { credentials: 'same-origin' });
  if (!res.ok) {
    let msg = tx('تعذر تنزيل الملف');
    try {
      msg = (await res.json()).message ?? msg;
    } catch {}
    throw new ApiError(res.status, tr(msg));
  }
  const blob = await res.blob();
  const cd = res.headers.get('Content-Disposition') ?? '';
  const m = /filename\*=UTF-8''([^;]+)/.exec(cd);
  const name = m ? decodeURIComponent(m[1]) : fallbackName;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function qs(params: Record<string, string | number | boolean | undefined | null>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
}
