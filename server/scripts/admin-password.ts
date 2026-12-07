/**
 * تنظيف قيمة DEMO_ADMIN_PASSWORD كما قد تُلصق في لوحة الاستضافة:
 * مسافات أو أسطر زائدة، علامات اقتباس، أو بادئة "DEMO_ADMIN_PASSWORD=".
 */
export function readDemoAdminPassword(): { value: string | undefined; cleaned: string[] } {
  const raw = process.env.DEMO_ADMIN_PASSWORD;
  if (raw === undefined) return { value: undefined, cleaned: [] };
  const cleaned: string[] = [];
  let v = raw;
  const trimmed = v.trim();
  if (trimmed !== v) cleaned.push('مسافات/أسطر زائدة');
  v = trimmed;
  if (/^DEMO_ADMIN_PASSWORD\s*=/.test(v)) {
    v = v.replace(/^DEMO_ADMIN_PASSWORD\s*=\s*/, '');
    cleaned.push('بادئة DEMO_ADMIN_PASSWORD=');
  }
  if (/^(['"]).*\1$/.test(v)) {
    v = v.slice(1, -1);
    cleaned.push('علامات اقتباس');
  }
  return { value: v || undefined, cleaned };
}
