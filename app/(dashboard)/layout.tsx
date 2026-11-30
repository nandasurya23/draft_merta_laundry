import React from 'react';
import { getCurrentSession } from '@/lib/auth';
import DashboardShell from './DashboardShell';
import type { UserSession } from './UserContext';

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getCurrentSession();
  const initialUser: UserSession | null = session
    ? {
        id: session.userId,
        name: session.userName,
        role: session.role,
      }
    : null;

  return <DashboardShell initialUser={initialUser}>{children}</DashboardShell>;
}
