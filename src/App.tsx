import React, { useEffect, useState } from 'react';
import { useIDEStore } from './store';
import { useOnboardingStore } from './store/onboardingStore';
import { useAuthStore } from './store/authStore';
import { AppShell } from './features/shell/AppShell';
import { LandingPage } from './features/landing/LandingPage';
import { OnboardingFlow } from './features/onboarding/OnboardingFlow';
import { Dashboard } from './features/dashboard/Dashboard';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './lib/firebase';
import { Loader2 } from 'lucide-react';

export default function App() {
  const { projectName, hasStarted, startSession, loadLocalWorkspace } = useIDEStore();
  const { hasCompletedOnboarding } = useOnboardingStore();
  const { user, loading, setUser } = useAuthStore();
  const [restoringWorkspace, setRestoringWorkspace] = useState(
    () =>
      hasStarted &&
      !projectName &&
      typeof window !== 'undefined' &&
      sessionStorage.getItem('float_workspace_mode') === 'local'
  );

  useEffect(() => {
    if (!restoringWorkspace) return;
    loadLocalWorkspace()
      .catch(() => {})
      .finally(() => setRestoringWorkspace(false));
  }, [restoringWorkspace, loadLocalWorkspace]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      (currentUser) => {
        setUser(currentUser);
        if (currentUser && !hasStarted) {
          startSession(); // Auto start session if logged in
        }
      },
      (err) => {
        console.warn('Auth state listener error:', err);
        setUser(null);
      }
    );
    return () => unsubscribe();
  }, [setUser, hasStarted, startSession]);

  if (loading || restoringWorkspace) {
    return (
      <div className="min-h-screen bg-[#0A0A08] flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-[#7C3AED] animate-spin" />
      </div>
    );
  }

  // 1. If session is started and project is loaded, show the IDE
  if (hasStarted && projectName) {
    return <AppShell />;
  }

  // 2. First time visitors or users who haven't started see the landing page
  if (!hasStarted) {
    return <LandingPage />;
  }

  // 3. After login, they see onboarding if incomplete
  if (user && !hasCompletedOnboarding) {
    return <OnboardingFlow />;
  }

  // 4. After onboarding, if they haven't started a specific project, show dashboard
  if (!projectName) {
    return <Dashboard />;
  }

  // 5. Default show the IDE
  return <AppShell />;
}
