import React, { useState } from 'react';
import { deriveMasterKey } from '../services/cryptoService';
import { AuthProps } from '../types';
import { ICONS, APP_NAME } from '../constants';

const Login: React.FC<AuthProps> = ({ onJoin }) => {
  const [roomCode, setRoomCode] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomCode || !password || !username) {
        setError("Please fill all fields to connect hearts.");
        return;
    }
    
    setIsLoading(true);
    setError('');

    try {
      const salt = roomCode.padEnd(16, '0').substring(0, 16); 
      const masterKey = await deriveMasterKey(password, salt);
      
      setTimeout(() => {
        onJoin(roomCode, masterKey, username);
        setIsLoading(false);
      }, 800);
    } catch (err) {
      setError("Failed to prepare secure channel.");
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-rose-100 via-white to-rose-50 p-4">
      <div className="w-full max-w-md bg-white/60 backdrop-blur-xl p-8 rounded-3xl shadow-2xl border border-white/50 relative overflow-hidden">
        <div className="absolute -top-10 -left-10 w-32 h-32 bg-rose-300 rounded-full mix-blend-multiply filter blur-xl opacity-30 animate-pulse-slow"></div>
        <div className="absolute -bottom-10 -right-10 w-32 h-32 bg-purple-300 rounded-full mix-blend-multiply filter blur-xl opacity-30 animate-pulse-slow" style={{animationDelay: '1s'}}></div>

        <div className="text-center mb-8 relative z-10">
          <div className="inline-block p-3 bg-rose-100 rounded-full mb-4 shadow-inner">
            <ICONS.Heart className="w-8 h-8 text-rose-500 fill-rose-500" />
          </div>
          <h1 className="text-3xl font-serif font-semibold text-slate-800 tracking-wide">{APP_NAME}</h1>
          <p className="text-slate-500 text-sm mt-2 font-sans">End-to-end encrypted intimacy.</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 relative z-10">
            <div className="space-y-1">
                <label className="text-xs font-bold text-slate-400 uppercase tracking-wider ml-2">Room Code</label>
                <div className="relative">
                    <ICONS.Home className="absolute left-3 top-1/2 -translate-y-1/2 text-rose-300 w-5 h-5" />
                    <input 
                        type="text"
                        value={roomCode}
                        onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                        placeholder="SECRET-ROOM"
                        className="w-full bg-white/80 border border-rose-100 rounded-xl py-3 pl-10 pr-4 outline-none focus:ring-2 focus:ring-rose-400 text-slate-700 transition-all placeholder-rose-200"
                    />
                </div>
            </div>

            <div className="space-y-1">
                <label className="text-xs font-bold text-slate-400 uppercase tracking-wider ml-2">Secret Key</label>
                <div className="relative">
                    <ICONS.Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-rose-300 w-5 h-5" />
                    <input 
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full bg-white/80 border border-rose-100 rounded-xl py-3 pl-10 pr-4 outline-none focus:ring-2 focus:ring-rose-400 text-slate-700 transition-all placeholder-rose-200"
                    />
                </div>
            </div>

            <div className="space-y-1">
                <label className="text-xs font-bold text-slate-400 uppercase tracking-wider ml-2">Alias</label>
                <div className="relative">
                    <ICONS.Smile className="absolute left-3 top-1/2 -translate-y-1/2 text-rose-300 w-5 h-5" />
                    <input 
                        type="text"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="Soulmate"
                        className="w-full bg-white/80 border border-rose-100 rounded-xl py-3 pl-10 pr-4 outline-none focus:ring-2 focus:ring-rose-400 text-slate-700 transition-all placeholder-rose-200"
                    />
                </div>
            </div>

            {error && <p className="text-red-400 text-xs text-center font-bold">{error}</p>}

            <button 
                disabled={isLoading}
                type="submit"
                className="w-full bg-gradient-to-r from-rose-400 to-rose-600 text-white font-bold py-3.5 rounded-xl shadow-lg shadow-rose-200 hover:shadow-rose-300 transform hover:-translate-y-0.5 transition-all disabled:opacity-70 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
                {isLoading ? (
                    <svg className="animate-spin h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                ) : (
                    <>Enter Pure Soul <ICONS.Heart size={18} className="fill-white" /></>
                )}
            </button>
        </form>
      </div>
    </div>
  );
};

export default Login;
