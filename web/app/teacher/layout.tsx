import { AppShell } from '@/components/shell';

export default function TeacherLayout({ children }: { children: React.ReactNode }) {
  return <AppShell role="TEACHER">{children}</AppShell>;
}
