'use client';
import { LibraryView } from '@/components/library';
import { Textbooks } from '@/components/textbooks';
export default function Page() {
  return <LibraryView top={<Textbooks />} />;
}
