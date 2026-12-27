'use client';
import { use } from 'react';
import { PlacementPage } from '@/components/learning/path';

export default function Page({ params }: { params: Promise<{ sid: string; id: string }> }) {
  return <PlacementPage {...use(params)} />;
}
