import React, { useState } from 'react';
import { signInWithPopup, signInWithEmailAndPassword, createUserWithEmailAndPassword } from 'firebase/auth';
import { auth, googleProvider, githubProvider, gitlabProvider } from '../../lib/firebase';
import { useIDEStore } from '../../store';
import { X, Github, Mail, Chrome, Globe } from 'lucide-react';

export function AuthModal({ onClose }: { onClose: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { startSession } = useIDEStore();

  const handleProviderLogin = async (provider: any) => {
    try {
      setLoading(true);
      setError('');
      await signInWithPopup(auth, provider);
      startSession();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setLoading(true);
      setError('');
      if (isSignUp) {
        await createUserWithEmailAndPassword(auth, email, password);
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
      startSession();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#161B22] border border-[#30363D] rounded-xl shadow-2xl w-full max-w-md overflow-hidden flex flex-col">
        <div className="flex justify-between items-center p-4 border-b border-[#30363D]">
          <h2 className="text-xl font-medium text-white">{isSignUp ? 'Create an account' : 'Sign in to Float'}</h2>
          <button onClick={onClose} className="p-1 text-[#8B949E] hover:text-white rounded-md transition-colors">
            <X size={20} />
          </button>
        </div>
        
        <div className="p-6 flex flex-col gap-4">
          {error && (
            <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-md text-red-400 text-sm">
              {error}
            </div>
          )}

          <div className="flex flex-col gap-3">
            <button 
              onClick={() => handleProviderLogin(googleProvider)}
              disabled={loading}
              className="flex items-center justify-center gap-3 w-full p-3 bg-white text-black hover:bg-gray-100 rounded-md font-medium transition-colors disabled:opacity-50"
            >
              <Chrome size={18} /> Continue with Google
            </button>
            <button 
              onClick={() => handleProviderLogin(githubProvider)}
              disabled={loading}
              className="flex items-center justify-center gap-3 w-full p-3 bg-[#24292F] hover:bg-[#2c3238] text-white rounded-md font-medium transition-colors disabled:opacity-50"
            >
              <Github size={18} /> Continue with GitHub
            </button>
            <button 
              onClick={() => handleProviderLogin(gitlabProvider)}
              disabled={loading}
              className="flex items-center justify-center gap-3 w-full p-3 bg-[#FC6D26] hover:bg-[#e2550c] text-white rounded-md font-medium transition-colors disabled:opacity-50"
            >
              <Globe size={18} /> Continue with GitLab
            </button>
          </div>

          <div className="relative flex items-center py-2">
            <div className="flex-grow border-t border-[#30363D]"></div>
            <span className="flex-shrink-0 mx-4 text-[#8B949E] text-xs">or {isSignUp ? 'sign up' : 'sign in'} with email</span>
            <div className="flex-grow border-t border-[#30363D]"></div>
          </div>

          <form onSubmit={handleEmailAuth} className="flex flex-col gap-4">
            <div>
              <label className="block text-xs font-medium text-[#8B949E] mb-1">Email address</label>
              <input 
                type="email" 
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                disabled={loading}
                className="w-full bg-[#010409] border border-[#30363D] rounded-md p-2.5 text-white text-sm focus:outline-none focus:border-[#7C3AED]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#8B949E] mb-1">Password</label>
              <input 
                type="password" 
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                disabled={loading}
                className="w-full bg-[#010409] border border-[#30363D] rounded-md p-2.5 text-white text-sm focus:outline-none focus:border-[#7C3AED]"
              />
            </div>
            <button 
              type="submit" 
              disabled={loading}
              className="w-full p-2.5 bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-md font-medium transition-colors disabled:opacity-50 flex justify-center items-center gap-2"
            >
              {loading ? 'Please wait...' : (isSignUp ? 'Create account' : 'Sign in')}
            </button>
          </form>

          <div className="text-center mt-2">
            <button 
              onClick={() => setIsSignUp(!isSignUp)}
              className="text-[#7C3AED] hover:text-[#6D28D9] text-sm transition-colors"
            >
              {isSignUp ? 'Already have an account? Sign in' : "Don't have an account? Sign up"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
