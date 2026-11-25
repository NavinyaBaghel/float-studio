import { create } from 'zustand';

interface OnboardingState {
  hasCompletedOnboarding: boolean;
  setOnboarded: (val: boolean) => void;
  
  // Onboarding data
  accountType: 'personal' | 'team' | null;
  setAccountType: (type: 'personal' | 'team') => void;
  role: string | null;
  setRole: (role: string) => void;
  dataSharing: boolean;
  setDataSharing: (val: boolean) => void;
}

export const useOnboardingStore = create<OnboardingState>((set) => ({
  hasCompletedOnboarding: false,
  setOnboarded: (val) => set({ hasCompletedOnboarding: val }),
  
  accountType: 'personal',
  setAccountType: (type) => set({ accountType: type }),
  role: null,
  setRole: (role) => set({ role }),
  dataSharing: true,
  setDataSharing: (val) => set({ dataSharing: val })
}));
