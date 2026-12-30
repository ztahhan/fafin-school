/** مقالات المدونة المنشورة. المسودات والمجدول قبل موعده لا يصلان إلى هنا */
export interface ArticleCard { slug: string; title: string; excerpt: string; category: string | null; tags: string[]; author: string; coverUrl: string | null; coverAlt: string | null; publishAt: string; updatedAt: string }
export interface Article extends ArticleCard { body: string; seoTitle: string | null; seoDescription: string | null }

const API_URL = process.env.API_URL || 'http://localhost:4000';
export async function getArticles(): Promise<ArticleCard[]> {
  try {
    const r = await fetch(`${API_URL}/api/public/articles`, { next: { revalidate: 60 }, signal: AbortSignal.timeout(5000) });
    return r.ok ? await r.json() : [];
  } catch {
    return [];
  }
}
/** null = لا مقال منشوراً بهذا الرابط. تعطل الخادم خطأ لا «غير موجود»، حتى لا تُحذف الصفحة من نتائج البحث */
export async function getArticle(slug: string): Promise<Article | null> {
  const r = await fetch(`${API_URL}/api/public/articles/${encodeURIComponent(slug)}`, { next: { revalidate: 60 }, signal: AbortSignal.timeout(8000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('articles unavailable');
  return r.json();
}
