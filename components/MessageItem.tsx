
import React, { useState, useEffect, useRef } from 'react';
import { Message, User, Reaction } from '../types';
import { ICONS, EMOJIS } from '../constants';

interface MessageItemProps {
  message: Message;
  isOwn: boolean;
  onReply: (msg: Message) => void;
  onReact: (msgId: string, emoji: string) => void;
  onEdit: (msg: Message) => void;
  isWindowVisible: boolean;
  onRead: (msgId: string) => void;
}

const MessageItem: React.FC<MessageItemProps> = ({ message, isOwn, onReply, onReact, onEdit, isWindowVisible, onRead }) => {
  const [showReactions, setShowReactions] = useState(false);
  const [timeLeft, setTimeLeft] = useState<number | null>(null);
  const itemRef = useRef<HTMLDivElement>(null);
  const [isIntersecting, setIsIntersecting] = useState(false);

  useEffect(() => {
    if (isOwn || message.status === 'seen') return;

    const observer = new IntersectionObserver(
      (entries) => {
        setIsIntersecting(entries[0].isIntersecting);
      },
      { threshold: 0.5 }
    );

    if (itemRef.current) {
      observer.observe(itemRef.current);
    }

    return () => observer.disconnect();
  }, [isOwn, message.status]);

  useEffect(() => {
    if (isIntersecting && isWindowVisible && !isOwn && message.status !== 'seen') {
      onRead(message.id);
    }
  }, [isIntersecting, isWindowVisible, isOwn, message.status, message.id, onRead]);

  useEffect(() => {
    if (!message.expiresAt) return;

    const updateTimer = () => {
        const remaining = Math.max(0, Math.ceil((message.expiresAt! - Date.now()) / 1000));
        setTimeLeft(remaining);
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [message.expiresAt]);

  const timeString = new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const handleDoubleClick = () => {
    if (isOwn && message.type === 'text') {
      onEdit(message);
    } else {
      onReply(message);
    }
  };

  const renderContent = () => {
    if (message.type === 'image') {
      return (
        <div className="rounded-xl overflow-hidden my-1 shadow-md">
            <img 
                src={message.content} 
                alt="Encrypted" 
                className="max-w-full h-auto max-h-[350px] object-cover" 
                loading="lazy"
            />
        </div>
      );
    }
    
    if (message.type === 'heartbeat') {
        return (
            <div className={`flex items-center gap-3 py-2 px-3 font-serif italic ${message.expiresAt ? 'text-indigo-400' : 'text-rose-600'}`}>
                <ICONS.Fingerprint size={24} className="animate-pulse" />
                <span className="tracking-tight">Sent a Soul Touch</span>
            </div>
        );
    }

    return <p className="whitespace-pre-wrap text-[15px] md:text-base leading-relaxed">{message.content}</p>;
  };

  const isGhost = !!message.expiresAt;

  return (
    <div 
        ref={itemRef}
        className={`group flex w-full mb-6 ${isOwn ? 'justify-end' : 'justify-start'} animate-slide-up relative`}
        onMouseLeave={() => setShowReactions(false)}
    >
      <div className={`relative max-w-[80%] md:max-w-[70%] flex flex-col ${isOwn ? 'items-end' : 'items-start'}`}>
        
        {/* Reply Context */}
        {message.replyTo && (
            <div className={`mb-1 text-xs px-3 py-1.5 rounded-t-xl rounded-br-none truncate w-full opacity-60 border-l-2 ${isGhost ? 'bg-indigo-900/30 border-indigo-500 text-indigo-200' : 'bg-rose-50 border-rose-300 text-slate-500'}`}>
                <span className="font-bold mr-1">{message.replyTo.senderName}:</span>
                {message.replyTo.content.startsWith('data:image') ? '📷 Vision' : message.replyTo.content}
            </div>
        )}

        {/* Message Bubble */}
        <div 
            className={`
                relative px-5 py-3 rounded-2xl shadow-lg border transition-all duration-500 select-none
                ${isOwn 
                    ? (isGhost 
                        ? 'bg-gradient-to-br from-indigo-700 to-indigo-900 text-indigo-50 border-indigo-400/30 rounded-tr-none' 
                        : 'bg-gradient-to-br from-rose-500 to-rose-600 text-white border-transparent rounded-tr-none shadow-rose-200/50') 
                    : (isGhost 
                        ? 'bg-slate-900/80 text-indigo-100 border-indigo-900/50 rounded-tl-none backdrop-blur-sm shadow-indigo-950/20' 
                        : 'bg-white text-slate-700 border-rose-100 rounded-tl-none shadow-rose-100/30')
                }
                ${isGhost && timeLeft !== null && timeLeft <= 5 ? 'animate-pulse scale-[0.98] opacity-70' : ''}
            `}
            onDoubleClick={handleDoubleClick}
        >
            {renderContent()}

            {/* Metadata */}
            <div className={`flex items-center justify-end gap-2 mt-2 ${isOwn ? 'opacity-70' : 'opacity-50'}`}>
                {message.isEdited && <span className="text-[10px] italic">(edited)</span>}
                
                {/* Timer Visual */}
                {isGhost && timeLeft !== null && (
                    <div className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-black/20 text-[10px] font-mono font-bold text-indigo-200">
                        <ICONS.Ghost size={10} className="animate-bounce" />
                        {timeLeft}s
                    </div>
                )}

                <span className="text-[10px] font-medium">{timeString}</span>
                {isOwn && (
                    <span className="flex items-center ml-0.5">
                        {message.status === 'seen' ? (
                            <ICONS.DoubleCheck size={14} className={isGhost ? 'text-indigo-300' : 'text-blue-300'} strokeWidth={3} />
                        ) : message.status === 'delivered' ? (
                            <ICONS.DoubleCheck size={14} className="text-white/60" />
                        ) : (
                            <ICONS.Check size={14} className="text-white/40" />
                        )}
                    </span>
                )}
            </div>

            {/* Side Buttons Container */}
            <div className={`absolute top-1/2 -translate-y-1/2 flex gap-1 transition-all duration-300 opacity-0 group-hover:opacity-100 ${isOwn ? '-left-20' : '-right-10'}`}>
                {/* Edit Button (Only own text messages) */}
                {isOwn && message.type === 'text' && (
                    <button 
                        className={`p-1.5 rounded-full shadow-lg transition-all hover:scale-110 active:scale-90 ${isGhost ? 'bg-indigo-800 text-indigo-200' : 'bg-white text-rose-500'}`}
                        onClick={() => onEdit(message)}
                        title="Edit thought"
                    >
                        <ICONS.Edit size={18} />
                    </button>
                )}

                {/* Reaction Trigger */}
                <button 
                    className={`p-1.5 rounded-full shadow-lg transition-all hover:scale-110 active:scale-90 ${isGhost ? 'bg-indigo-800 text-indigo-200' : 'bg-white text-rose-500'}`}
                    onClick={() => setShowReactions(!showReactions)}
                    title="React"
                >
                    <ICONS.Smile size={18} />
                </button>
            </div>
            
            {/* Reaction Picker */}
            {showReactions && (
                <div className={`absolute -top-12 ${isOwn ? 'right-0' : 'left-0'} bg-white rounded-full shadow-2xl border p-1.5 flex gap-2 animate-fade-in z-20`}>
                    {EMOJIS.map(emoji => (
                        <button 
                            key={emoji} 
                            onClick={() => { onReact(message.id, emoji); setShowReactions(false); }}
                            className="hover:scale-150 transition-transform text-xl p-1 active:scale-90"
                        >
                            {emoji}
                        </button>
                    ))}
                </div>
            )}
        </div>

        {/* Attached Reactions */}
        {message.reactions.length > 0 && (
            <div className={`flex gap-1 mt-1 ${isOwn ? 'justify-end' : 'justify-start'}`}>
                {message.reactions.map((r, i) => (
                    <span key={i} className={`text-xs p-1 rounded-full shadow-sm border ${isGhost ? 'bg-indigo-900/50 border-indigo-700' : 'bg-white border-rose-100'}`}>{r.emoji}</span>
                ))}
            </div>
        )}
      </div>
    </div>
  );
};

export default MessageItem;
