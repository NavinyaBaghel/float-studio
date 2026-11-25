import React, { useState } from 'react';
import { useOnboardingStore } from '../../store/onboardingStore';
import { User, Users, Check, Github, Gitlab, Hexagon } from 'lucide-react';
import { cn } from '../../lib/utils';

export function OnboardingFlow() {
  const [step, setStep] = useState(1);
  const { 
    setOnboarded, 
    accountType, setAccountType, 
    role, setRole,
    dataSharing, setDataSharing
  } = useOnboardingStore();

  const handleComplete = () => {
    setOnboarded(true);
  };

  return (
    <div className="min-h-screen bg-[#111111] text-white flex flex-col items-center justify-center font-sans">
      {step === 1 && (
        <div className="max-w-2xl w-full px-6 flex flex-col items-center">
          <h1 className="text-2xl font-semibold mb-8">Set up your Float account</h1>
          
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 w-full mb-8">
            <button 
              onClick={() => setAccountType('personal')}
              className={cn(
                "p-4 rounded-xl border text-left flex flex-col gap-2 transition-all",
                accountType === 'personal' 
                  ? "border-white/20 bg-white/5" 
                  : "border-white/5 bg-transparent hover:border-white/10"
              )}
            >
              <User size={20} className="mb-4" />
              <div className="font-medium text-[15px]">Just for me</div>
              <div className="text-sm text-[#A1A1AA]">Personal usage and individual settings</div>
            </button>
            <button 
              onClick={() => setAccountType('team')}
              className={cn(
                "p-4 rounded-xl border text-left flex flex-col gap-2 transition-all",
                accountType === 'team' 
                  ? "border-white/20 bg-white/5" 
                  : "border-white/5 bg-transparent hover:border-white/10"
              )}
            >
              <Users size={20} className="mb-4" />
              <div className="font-medium text-[15px]">For my team</div>
              <div className="text-sm text-[#A1A1AA]">Collaboration features and shared context</div>
            </button>
          </div>

          <div className="w-full">
            <div className="text-sm mb-4">Which role best describes you?</div>
            <div className="flex flex-wrap gap-2 mb-12">
              {['Software Engineer', 'Designer', 'Product Manager', 'Researcher', 'Data', 'Educator', 'Student', 'Marketer', 'Operations', 'Other...'].map(r => (
                <button
                  key={r}
                  onClick={() => setRole(r)}
                  className={cn(
                    "px-4 py-2 rounded-lg border text-sm transition-colors",
                    role === r 
                      ? "border-white/30 bg-white/10 text-white" 
                      : "border-white/10 bg-transparent text-[#A1A1AA] hover:border-white/20 hover:text-white"
                  )}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div className="w-full flex flex-col gap-4">
            <button 
              onClick={() => setStep(2)}
              className="w-full py-3 bg-[#1E1E1E] hover:bg-[#2A2A2A] text-white rounded-lg font-medium transition-colors border border-white/10"
            >
              Set up Individual Plan
            </button>
            <button 
              onClick={() => setStep(2)}
              className="w-full py-3 text-[#A1A1AA] hover:text-white transition-colors text-sm"
            >
              Maybe Later
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="max-w-md w-full px-6 flex flex-col items-center text-center">
          <div className="w-12 h-12 flex items-center justify-center mb-6">
            <Hexagon size={48} className="text-white fill-white/20" />
          </div>
          <h1 className="text-2xl font-semibold mb-3">Continue with the Start plan</h1>
          <p className="text-[#A1A1AA] text-sm mb-8">Begin using Float with the Start plan. You can cancel at any time.</p>
          
          <button 
            onClick={() => setStep(3)}
            className="w-full py-3 bg-white text-black hover:bg-white/90 rounded-lg font-medium transition-colors mb-4"
          >
            Continue
          </button>
          <button 
            onClick={() => setStep(3)}
            className="w-full py-3 text-[#A1A1AA] hover:text-white transition-colors text-sm mb-16"
          >
            Skip for now
          </button>
          
          <div className="text-xs text-[#A1A1AA] flex flex-col gap-1">
            <span>You're logged in as user@example.com</span>
            <a href="#" className="text-[#3b82f6] hover:underline">Learn more about our plans</a>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="max-w-xl w-full px-6 flex flex-col items-center">
          <h1 className="text-xl font-semibold mb-2">Data Sharing</h1>
          <p className="text-[#A1A1AA] text-sm mb-8 text-center">Help improve Float for everyone</p>
          
          <div className="w-full bg-transparent border border-white/10 rounded-xl p-5 mb-8">
            <div className="flex items-center justify-between mb-4">
              <span className="font-medium">Share Data</span>
              <button 
                onClick={() => setDataSharing(!dataSharing)}
                className={cn(
                  "w-10 h-6 rounded-full relative transition-colors",
                  dataSharing ? "bg-green-500" : "bg-gray-600"
                )}
              >
                <div className={cn(
                  "absolute top-1 left-1 bg-white w-4 h-4 rounded-full transition-transform",
                  dataSharing ? "translate-x-4" : "translate-x-0"
                )} />
              </button>
            </div>
            <p className="text-sm text-[#A1A1AA] leading-relaxed">
              Let Float learn from how you code, chat, and work to make AI better for all users.
              We keep your data private and you can opt out anytime in Settings.
            </p>
          </div>

          <button 
            onClick={() => setStep(4)}
            className="px-12 py-2.5 bg-white text-black hover:bg-white/90 rounded-lg font-medium transition-colors mb-6"
          >
            Continue
          </button>
          
          <div className="text-xs text-[#A1A1AA]">
            Learn more about our <a href="#" className="underline">Privacy Policy</a> and <a href="#" className="underline">Security</a>.
          </div>
        </div>
      )}

      {step === 4 && (
        <div className="max-w-md w-full px-6 flex flex-col items-center">
          <h1 className="text-2xl font-semibold mb-8 text-center">Connect GitHub to finish setup</h1>
          
          <div className="w-full bg-transparent border border-white/10 rounded-xl p-5 mb-8 flex flex-col gap-3">
            <div className="flex items-center gap-3 text-sm text-[#C9D1D9]">
              <Check size={16} className="text-[#A1A1AA]" /> Allow agents to better understand your codebase
            </div>
            <div className="flex items-center gap-3 text-sm text-[#C9D1D9]">
              <Check size={16} className="text-[#A1A1AA]" /> Automatic code review on every PR
            </div>
            <div className="flex items-center gap-3 text-sm text-[#C9D1D9]">
              <Check size={16} className="text-[#A1A1AA]" /> Build cloud-based code automations
            </div>
          </div>

          <button 
            onClick={handleComplete}
            className="w-full py-3 bg-white text-black hover:bg-white/90 rounded-lg font-medium transition-colors flex items-center justify-center gap-2 mb-3"
          >
            <Github size={18} /> Connect GitHub ↗
          </button>
          <button 
            onClick={handleComplete}
            className="w-full py-3 bg-[#1E1E1E] hover:bg-[#2A2A2A] text-white rounded-lg font-medium transition-colors flex items-center justify-center gap-2 border border-white/10 mb-6"
          >
            <Gitlab size={18} /> Connect GitLab ↗
          </button>
          <button 
            onClick={handleComplete}
            className="w-full py-3 text-[#A1A1AA] hover:text-white transition-colors text-sm"
          >
            Maybe later
          </button>
        </div>
      )}
    </div>
  );
}
