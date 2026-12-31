'use client';
import { createContext, ReactNode, useContext } from 'react';

export type Role = 'ADMIN' | 'TEACHER' | 'PARENT';
export interface Me {
  id: string;
  username: string;
  fullName: string;
  role: Role;
  adminRole?: string | null;
  teacherId?: string;
  guardianId?: string;
  mustChangePassword: boolean;
  permissions: string[];
  children: { id: string; fullName: string }[];
  school: { name: string };
  demoMode: boolean;
}

export const SessionContext = createContext<{ me: Me; can: (p: string) => boolean; base: string; update: (part: Partial<Me>) => void } | null>(null);

export function SessionProvider({ me, update, children }: { me: Me; update: (part: Partial<Me>) => void; children: ReactNode }) {
  const base = me.role === 'ADMIN' ? '/admin' : me.role === 'TEACHER' ? '/teacher' : '/parent';
  return <SessionContext.Provider value={{ me, can: (p) => me.permissions.includes(p), base, update }}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const c = useContext(SessionContext);
  if (!c) throw new Error('SessionProvider مفقود');
  return c;
}

export function homeFor(role: Role) {
  return role === 'ADMIN' ? '/admin' : role === 'TEACHER' ? '/teacher' : '/parent';
}
