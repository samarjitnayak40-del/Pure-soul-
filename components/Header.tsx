import React, { useState, useEffect } from 'react';
import { ICONS } from '../constants';
import { User } from '../types';

interface HeaderProps {
  roomCode: string;
  otherUser?: User;
  isConnected: boolean;
  isGhostMode: boolean;
  onToggleGhost: () => void;
  onNuke: () => void;
  onLeave: () => void;
  onClearHistory: () => void;
}

const Header: React.FC<HeaderProps> = ({ 
  roomCode, 
  otherUser, 
  isConnected, 
  isGhostMode, 
  onToggleGhost, 
  onNuke, 
  onLeave, 
  onClearHistory 
}) => {
  const [showNukeConfirm, setShowNukeConfirm] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 10000);
    return () => clearInterval(interval);
  }, []);

  const getStatusText = () => {
    if (!otherUser) return <span className="opacity-60">Waiting for soulmate...</span>;
    if (otherUser.status === 'offline') return <span>Offline</span>;
    if (otherUser.isTyping || otherUser.status === 'typing') return <span className="animate-pulse">typing...</span>;
    
    const diff = now - otherUser.lastSeen;
    if (diff < 60000) return <span>Online</span>;
    
    const minutes = Math.floor(diff / 60000);
    if (minutes < 60) return <span>Seen {minutes}m ago</span>;
    return <span>Offline</span>;
  };

  return (
    <div className={`h-16 border-b flex items-center justify-between px-4 shadow-sm z-20 absolute top-0 w-full transition-all duration-500 ${isGhostMode ? 'bg-slate-900/90 border-indigo-900/50 backdrop-blur-xl' : 'bg-white/80 border-rose-100 backdrop-blur-md'}`}>
      <div className="flex items-center gap-3">
        <button onClick={onLeave} className={`p-2 rounded-full transition-colors ${isGhostMode ? 'hover:bg-indigo-900/40 text-indigo-400' : 'hover:bg-rose-100 text-rose-400'}`}>
          <ICONS.Home size={20} />
        </button>
        <div className="flex flex-col">
          <h1 className={`text-lg font-serif font-semibold flex items-center gap-2 transition-colors ${isGhostMode ? 'text-indigo-100' : 'text-rose-900'}`}>
            {roomCode}
            <ICONS.Heart size={14} className={`animate-pulse-slow ${isGhostMode ? 'fill-indigo-500 text-indigo-500' : 'fill-rose-400 text-rose-400'}`} />
            <div 
              className={`w-2 h-2 rounded-full ${isConnected ? 'bg-green-500' : 'bg-rose-300 animate-pulse'}`} 
              title={isConnected ? "Connected Securely" : "Connecting..."}
            />
          </h1>
          <div className={`text-xs font-medium h-4 transition-all duration-300 ${isGhostMode ? 'text-indigo-400/80' : 'text-rose-500'}`}>
            {getStatusText()}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 relative">
        {/* Ghost Mode Toggle */}
        <button 
          onClick={onToggleGhost}
          className={`group flex items-center gap-2 px-3 py-1.5 rounded-full border transition-all duration-300 ${isGhostMode ? 'bg-indigo-500/20 border-indigo-500/50 text-indigo-300 shadow-[0_0_10px_rgba(99,102,241,0.3)]' : 'bg-slate-50 border-slate-200 text-slate-400 hover:border-indigo-200 hover:text-indigo-400'}`}
          title={isGhostMode ? "Ghost Mode Active" : "Go Ghost Mode"}
        >
          <ICONS.Ghost size={16} className={isGhostMode ? 'animate-bounce' : ''} />
          <span className="text-[10px] font-bold uppercase tracking-widest hidden sm:inline">Ghost</span>
        </button>

        {showNukeConfirm ? (
          <div className="flex items-center gap-2 bg-red-50 p-1 pr-3 rounded-full border border-red-100 animate-fade-in">
             <span className="text-xs text-red-500 font-bold pl-2">End Forever?</span>
             <button 
                onClick={onNuke}
                className="bg-red-500 text-white px-3 py-1 rounded-full text-xs font-bold hover:bg-red-600 transition-colors"
             >
               YES
             </button>
             <button 
                onClick={() => setShowNukeConfirm(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
             >
               <ICONS.Close size={14} />
             </button>
          </div>
        ) : (
          <div className="flex items-center gap-1">
             <button 
                onClick={() => setShowMenu(!showMenu)}
                className={`p-2 rounded-full transition-colors ${isGhostMode ? 'hover:bg-indigo-900/40 text-indigo-400' : 'hover:bg-rose-100 text-rose-300'}`}
              >
                <ICONS.Smile size={20} />
              </button>
              <button 
                onClick={() => setShowNukeConfirm(true)}
                className="group p-2 hover:bg-rose-100 rounded-full transition-colors"
                title="Nuke Chat"
              >
                <ICONS.Trash size={20} className={`${isGhostMode ? 'text-indigo-900' : 'text-rose-200'} group-hover:text-red-500 transition-colors`} />
              </button>
          </div>
        )}

        {showMenu && (
            <div className={`absolute right-0 top-12 w-48 rounded-xl shadow-xl border py-2 animate-fade-in z-30 ${isGhostMode ? 'bg-slate-800 border-indigo-900 text-indigo-100' : 'bg-white border-rose-50 text-slate-600'}`}>
                <button 
                    onClick={() => { onClearHistory(); setShowMenu(false); }}
                    className={`w-full text-left px-4 py-2 text-sm flex items-center gap-2 ${isGhostMode ? 'hover:bg-indigo-900/40' : 'hover:bg-rose-50'}`}
                >
                    <ICONS.Trash size={14} className={isGhostMode ? 'text-indigo-400' : 'text-rose-400'} />
                    Clear Local History
                </button>
                <div className={`h-px my-1 mx-2 ${isGhostMode ? 'bg-indigo-900/50' : 'bg-rose-50'}`} />
                <button 
                    className={`w-full text-left px-4 py-2 text-sm flex items-center gap-2 cursor-default ${isGhostMode ? 'text-indigo-500' : 'text-slate-400'}`}
                >
                    <ICONS.Lock size={14} />
                    AES-256 Secured
                </button>
            </div>
        )}
      </div>
    </div>
  );
};

export default Header;