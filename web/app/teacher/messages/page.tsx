'use client';
import { Suspense } from 'react';
import { MessagesView } from '@/components/communication';
import { Loading } from '@/components/ui';

export default function TeacherMessagesPage() {
  return (
    <Suspense fallback={<Loading />}>
      <MessagesView />
    </Suspense>
  );
}
