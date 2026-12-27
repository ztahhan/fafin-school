'use client';
import { tr, tx } from '@/lib/i18n';
import { ReactNode } from 'react';
import { Clock, ExternalLink, Target } from 'lucide-react';
import { Activity, AttemptResult, DIFFICULTY, PlayQuestion } from '@/lib/learning';
import { Badge, Card } from '../ui';
import { AudioFile, Listen, RichText } from './content';
import { ActivityPlayer, Assessment, Exercises } from './play';

export interface LessonData {
  title: string; summary: string | null; objectives: string[]; skills: string[]; prerequisites: string[]; content: string | null; videoUrl: string | null;
  difficulty: string; durationMinutes: number; masteryCriteria: string | null; masteryPercent: number; reviewerName?: string | null;
  attachments: { id: string; originalName: string; mimeType: string }[]; activities: Activity[]; exercises: PlayQuestion[]; questions: PlayQuestion[];
}

function Video({ url }: { url: string }) {
  if (/\.(mp4|webm)(\?.*)?$/i.test(url)) return <video controls preload="metadata" src={url} className="w-full rounded-xl" />;
  // موقع خارجي: يفتحه ولي الأمر بنفسه ولا نضمّن مشغّلاً يتتبع الطفل
  return <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 font-semibold text-brand-700 hover:underline"><ExternalLink className="h-4 w-4" /> {tx('شاهد فيديو الدرس مع طفلك (يفتح موقعاً خارجياً)')}</a>;
}
const List = ({ title, items }: { title: string; items: string[] }) => items.length ? <div><h3 className="mb-1 text-sm font-semibold text-slate-800">{title}</h3><ul className="list-disc space-y-1 ps-5 text-sm text-slate-700">{items.map((o) => <li key={o} dir="auto">{o}</li>)}</ul></div> : null;

/** عرض الدرس: يستخدمه الطفل، والمعلم والإدارة للمعاينة */
export function LessonView({ l, quran, age, attemptUrl, onDone, footer }: { l: LessonData; quran: boolean; age: number; attemptUrl?: string; onDone?: (r: AttemptResult) => void; footer?: ReactNode }) {
  // الصوت الآلي للصغار، ولا يقرأ درساً قرآنياً أبداً
  const listen = !quran && age <= 9;
  const images = l.attachments.filter((a) => a.mimeType.startsWith('image/'));
  const audio = l.attachments.filter((a) => a.mimeType.startsWith('audio/'));
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Card>
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
          <Badge color="brand">{DIFFICULTY[l.difficulty]}</Badge>
          <span className="inline-flex items-center gap-1"><Clock className="h-4 w-4" /> {tx('{0} دقيقة تقريباً', l.durationMinutes)}</span>
          <span className="inline-flex items-center gap-1"><Target className="h-4 w-4" /> {tx('الإتقان من {0}%', l.masteryPercent)}</span>
        </div>
        {l.summary && <p dir="auto" className="mt-3 text-slate-700">{l.summary}</p>}
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <List title={tx('سنتعلم')} items={l.objectives} />
          <List title={tx('المهارات')} items={l.skills} />
          <List title={tx('يحتاج قبله إلى')} items={l.prerequisites} />
          {l.masteryCriteria && <List title={tx('متى يكون متقناً؟')} items={[l.masteryCriteria]} />}
        </div>
      </Card>
      <Card title={tx('الدرس')} actions={listen && l.content ? <Listen text={l.content} label={tx('استمع إلى الدرس')} /> : undefined}>
        <div className="space-y-4">
          {images.map((a) => <img key={a.id} src={`/api/files/${a.id}`} alt={a.originalName.replace(/\.\w+$/, '')} className="max-h-96 w-full rounded-xl object-contain" />)}
          {audio.map((a) => <div key={a.id}><p className="mb-1 text-sm text-slate-600">{a.originalName.replace(/\.\w+$/, '')}</p><AudioFile id={a.id} /></div>)}
          {l.videoUrl && <Video url={l.videoUrl} />}
          {l.content && <RichText text={l.content} className={age <= 6 ? 'text-xl' : 'text-lg'} />}
        </div>
      </Card>
      {l.activities.map((a, i) => <Card key={a.id ?? i}><ActivityPlayer a={a} /></Card>)}
      {!!l.exercises.length && <Card title={tx('تمرّن')}><Exercises list={l.exercises} listen={listen} /></Card>}
      {!!l.questions.length && <Card title={tx('ماذا تعلمت؟')}><Assessment questions={l.questions} url={attemptUrl ?? ''} canSubmit={!!attemptUrl} onDone={onDone} listen={listen} /></Card>}
      {l.reviewerName && <p className="text-sm text-slate-600">{tx('راجع هذا الدرس: {0}', tr(l.reviewerName))}</p>}
      {footer}
    </div>
  );
}
