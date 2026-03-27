
import React, { useEffect, useRef, useState } from 'react';
import { ChatProps, Message, RoomData, User, Reaction } from '../types';
import { 
  encryptMessage, 
  decryptMessage 
} from '../services/cryptoService';
import { STORAGE_KEY_PREFIX, ICONS } from '../constants';
import Header from './Header';
import MessageItem from './MessageItem';

const compressImage = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (e) => {
      const img = new Image();
      img.src = e.target?.result as string;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 600; 
        let width = img.width;
        let height = img.height;
        if (width > MAX_WIDTH) {
            height *= MAX_WIDTH / width;
            width = MAX_WIDTH;
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) { reject("Canvas error"); return; }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.7));
      };
      img.onerror = reject;
    };
    reader.onerror = reject;
  });
};

const ChatRoom: React.FC<ChatProps> = ({ roomCode, cryptoKey, username, onLeave }) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [replyTo, setReplyTo] = useState<Message | undefined>(undefined);
  const [editingMessage, setEditingMessage] = useState<Message | undefined>(undefined);
  const [users, setUsers] = useState<Record<string, User>>({});
  const [isTyping, setIsTyping] = useState(false);
  const [isBlurred, setIsBlurred] = useState(false);
  const [heartbeatActive, setHeartbeatActive] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const [isGhostMode, setIsGhostMode] = useState(false);
  
  const bottomRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mqttClient = useRef<any>(null);
  const isVisible = useRef(true);
  const isTypingRef = useRef(false);
  
  const storageKey = `${STORAGE_KEY_PREFIX}${roomCode}`;
  const userId = useRef(Math.random().toString(36).substr(2, 9)).current;

  // 1. Ghost Mode Auto-Deletion Engine
  useEffect(() => {
    const cleanupInterval = setInterval(() => {
        const now = Date.now();
        setMessages(prev => {
            const remaining = prev.filter(m => !m.expiresAt || m.expiresAt > now);
            if (remaining.length !== prev.length) {
                const raw = localStorage.getItem(storageKey);
                if (raw) {
                    const data = JSON.parse(raw) as RoomData;
                    data.messages = data.messages.filter(m => !m.expiresAt || m.expiresAt > now);
                    localStorage.setItem(storageKey, JSON.stringify(data));
                }
            }
            return remaining;
        });
    }, 1000);
    return () => clearInterval(cleanupInterval);
  }, [storageKey]);

  // 2. Storage Helper with Status Merging
  const saveToStorage = (newMessages: Message[], newUsers?: Record<string, User>) => {
      const raw = localStorage.getItem(storageKey);
      let data: RoomData = raw ? JSON.parse(raw) as RoomData : {
          code: roomCode, encryptedPasswordHash: 'mock', salt: 'mock',
          messages: [], users: {}, created: Date.now(), isNuked: false
      };

      newMessages.forEach(m => {
          const idx = data.messages.findIndex(dm => dm.id === m.id);
          if (idx !== -1) {
             // Only update if the new status is "further" along the chain
             // Added explicit type for indexing and casting to match Message status union
             const statusPriority: Record<string, number> = { 'sent': 1, 'delivered': 2, 'seen': 3 };
             const existingStatus = (data.messages[idx].status || 'sent') as Message['status'];
             if (statusPriority[m.status] > statusPriority[existingStatus]) {
                 data.messages[idx] = { ...data.messages[idx], ...m };
             } else {
                 // Preserve existing higher status but merge other changes (like edits/reactions)
                 data.messages[idx] = { ...data.messages[idx], ...m, status: existingStatus };
             }
          } else {
             data.messages.push(m);
          }
      });
      data.messages.sort((a, b) => a.timestamp - b.timestamp);
      if (newUsers) data.users = { ...data.users, ...newUsers };
      localStorage.setItem(storageKey, JSON.stringify(data));
      return data.messages;
  };

  useEffect(() => {
    const loadStoredMessages = async () => {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const data = JSON.parse(raw) as RoomData;
        const now = Date.now();
        const validStored = data.messages.filter(m => !m.expiresAt || m.expiresAt > now);
        const decrypted = await Promise.all(validStored.map(async (m) => {
          if (m.isDeleted || m.type === 'system') return m;
          const content = await decryptMessage(m.content, cryptoKey);
          return { ...m, content };
        }));
        setMessages(decrypted);
      }
    };
    loadStoredMessages();
  }, [storageKey, cryptoKey]);

  // Visibility tracking
  useEffect(() => {
    const handleVisibilityChange = () => {
        isVisible.current = document.visibilityState === 'visible';
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, []);

  const handleMessageRead = (msgId: string) => {
    setMessages(prev => {
        const msg = prev.find(m => m.id === msgId);
        if (msg && msg.senderId !== userId && msg.status !== 'seen') {
            mqttClient.current?.publish(`puresoul/v1/${roomCode}`, JSON.stringify({ type: 'READ', msgId, userId }));
            
            const raw = localStorage.getItem(storageKey);
            if (raw) {
                const data = JSON.parse(raw) as RoomData;
                const mIdx = data.messages.findIndex(m => m.id === msgId);
                if (mIdx !== -1) {
                    data.messages[mIdx].status = 'seen';
                    localStorage.setItem(storageKey, JSON.stringify(data));
                }
            }
            return prev.map(m => m.id === msgId ? { ...m, status: 'seen' } : m);
        }
        return prev;
    });
  };

  // 3. MQTT Hub
  useEffect(() => {
    if (!window.mqtt) return;
    const topicBase = `puresoul/v1/${roomCode}`;
    const client = window.mqtt.connect('wss://broker.emqx.io:8084/mqtt', {
        clientId: `ps_${userId}_${Math.random().toString(16).slice(2, 6)}`,
        clean: true,
        connectTimeout: 4000,
        reconnectPeriod: 2000,
        will: {
            topic: topicBase,
            payload: JSON.stringify({ type: 'PRESENCE', userId, username, status: 'offline', timestamp: Date.now() }),
            qos: 0,
            retain: false
        }
    });
    mqttClient.current = client;
    
    let presenceInterval: any;

    client.on('connect', () => {
        setIsConnected(true);
        client.subscribe(topicBase);
        client.publish(topicBase, JSON.stringify({ type: 'PRESENCE', userId, username, status: 'online', timestamp: Date.now() }));
        
        presenceInterval = setInterval(() => {
            client.publish(topicBase, JSON.stringify({ type: 'PRESENCE', userId, username, status: isTypingRef.current ? 'typing' : 'online', timestamp: Date.now() }));
        }, 15000);
    });

    client.on('message', async (topic: string, payload: Uint8Array) => {
        try {
            const data = JSON.parse(new TextDecoder().decode(payload)) as any;
            if (data.userId === userId) return;

            if (data.type === 'MSG') {
                const msg: Message = data.payload;
                const content = await decryptMessage(msg.content, cryptoKey);
                const finalMsg: Message = { ...msg, content, status: 'delivered' };
                
                setMessages(prev => {
                    if (prev.find(m => m.id === finalMsg.id)) return prev;
                    setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
                    if (finalMsg.type === 'heartbeat') triggerHeartbeatEffect();
                    return [...prev, finalMsg].sort((a, b) => a.timestamp - b.timestamp);
                });
                saveToStorage([{ ...msg, status: 'delivered' }]);

                // Send Delivery Receipt (ACK)
                client.publish(topicBase, JSON.stringify({ type: 'ACK', msgId: msg.id, userId }));
            }
            else if (data.type === 'ACK') {
                setMessages(prev => prev.map(m => {
                    if (m.id === data.msgId && m.status === 'sent') {
                        return { ...m, status: 'delivered' };
                    }
                    return m;
                }));
                // Persist status update
                const raw = localStorage.getItem(storageKey);
                if (raw) {
                    const roomData = JSON.parse(raw) as RoomData;
                    const mIdx = roomData.messages.findIndex(m => m.id === data.msgId);
                    if (mIdx !== -1 && roomData.messages[mIdx].status === 'sent') {
                        roomData.messages[mIdx].status = 'delivered';
                        localStorage.setItem(storageKey, JSON.stringify(roomData));
                    }
                }
            }
            else if (data.type === 'READ') {
                setMessages(prev => prev.map(m => m.id === data.msgId ? { ...m, status: 'seen' } : m));
                // Persist status update
                const raw = localStorage.getItem(storageKey);
                if (raw) {
                    const roomData = JSON.parse(raw) as RoomData;
                    const mIdx = roomData.messages.findIndex(m => m.id === data.msgId);
                    if (mIdx !== -1) {
                        roomData.messages[mIdx].status = 'seen';
                        localStorage.setItem(storageKey, JSON.stringify(roomData));
                    }
                }
            }
            else if (data.type === 'REACTION') {
                setMessages(prev => prev.map(m => {
                    if (m.id === data.msgId) {
                        const existingIdx = m.reactions.findIndex(r => r.from === data.userId);
                        const newReactions = [...m.reactions];
                        if (existingIdx !== -1) {
                            newReactions[existingIdx] = { emoji: data.emoji, from: data.userId };
                        } else {
                            newReactions.push({ emoji: data.emoji, from: data.userId });
                        }
                        return { ...m, reactions: newReactions };
                    }
                    return m;
                }));
            }
            else if (data.type === 'EDIT') {
                const editedMsg: Message = data.payload;
                const decryptedContent = await decryptMessage(editedMsg.content, cryptoKey);
                setMessages(prev => prev.map(m => m.id === editedMsg.id ? { ...editedMsg, content: decryptedContent } : m));
                saveToStorage([editedMsg]);
            }
            else if (data.type === 'DELETE') {
                setMessages(prev => prev.filter(m => m.id !== data.msgId));
                const raw = localStorage.getItem(storageKey);
                if (raw) {
                  const roomData = JSON.parse(raw) as RoomData;
                  roomData.messages = roomData.messages.filter((m: Message) => m.id !== data.msgId);
                  localStorage.setItem(storageKey, JSON.stringify(roomData));
                }
            }
            else if (data.type === 'PRESENCE') {
                setUsers(prev => ({ ...prev, [data.userId]: { id: data.userId, username: data.username, lastSeen: data.timestamp, isTyping: data.status === 'typing', status: data.status } }));
            }
            else if (data.type === 'NUKE') {
                 localStorage.removeItem(storageKey);
                 onLeave();
            }
        } catch (e) { console.error(e); }
    });

    return () => {
        if (presenceInterval) clearInterval(presenceInterval);
        client.publish(topicBase, JSON.stringify({ type: 'PRESENCE', userId, username, status: 'offline', timestamp: Date.now() }));
        client.end();
    };
  }, [roomCode, cryptoKey, userId, storageKey, username]);

  // 4. Action Handlers
  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!inputValue.trim()) return;
    const content = inputValue.trim();
    
    if (editingMessage) {
        const encrypted = await encryptMessage(content, cryptoKey);
        const updatedMsg: Message = { 
          ...editingMessage, 
          content: encrypted, 
          isEdited: true 
        };
        
        setMessages(prev => prev.map(m => m.id === updatedMsg.id ? { ...updatedMsg, content } : m));
        saveToStorage([updatedMsg]);
        mqttClient.current?.publish(`puresoul/v1/${roomCode}`, JSON.stringify({ type: 'EDIT', payload: updatedMsg, userId }));
        setEditingMessage(undefined);
        setInputValue('');
        return;
    }

    setInputValue('');
    setIsTyping(false);

    const encrypted = await encryptMessage(content, cryptoKey);
    const expiresAt = isGhostMode ? Date.now() + 30000 : undefined;
    
    const newMessage: Message = {
        id: Date.now().toString() + Math.random().toString(36).substr(2, 5),
        senderId: userId, senderName: username, content: encrypted,
        timestamp: Date.now(), status: 'sent', reactions: [], type: 'text',
        expiresAt,
        replyTo: replyTo ? { id: replyTo.id, content: replyTo.content.substring(0, 50), senderName: replyTo.senderName } : undefined
    };

    setMessages(prev => [...prev, { ...newMessage, content }]);
    saveToStorage([newMessage]);
    mqttClient.current?.publish(`puresoul/v1/${roomCode}`, JSON.stringify({ type: 'MSG', payload: newMessage, userId }));
    setReplyTo(undefined);
  };

  const handleReact = (msgId: string, emoji: string) => {
    setMessages(prev => prev.map(m => {
        if (m.id === msgId) {
            const existingIdx = m.reactions.findIndex(r => r.from === userId);
            const newReactions = [...m.reactions];
            if (existingIdx !== -1) {
                newReactions[existingIdx] = { emoji, from: userId };
            } else {
                newReactions.push({ emoji, from: userId });
            }
            return { ...m, reactions: newReactions };
        }
        return m;
    }));

    // Update Storage
    const raw = localStorage.getItem(storageKey);
    if (raw) {
        const roomData = JSON.parse(raw) as RoomData;
        const mIdx = roomData.messages.findIndex(m => m.id === msgId);
        if (mIdx !== -1) {
            const existingIdx = roomData.messages[mIdx].reactions.findIndex(r => r.from === userId);
            if (existingIdx !== -1) {
                roomData.messages[mIdx].reactions[existingIdx] = { emoji, from: userId };
            } else {
                roomData.messages[mIdx].reactions.push({ emoji, from: userId });
            }
            localStorage.setItem(storageKey, JSON.stringify(roomData));
        }
    }

    mqttClient.current?.publish(`puresoul/v1/${roomCode}`, JSON.stringify({ type: 'REACTION', msgId, emoji, userId }));
  };

  const handleEditInit = (msg: Message) => {
    if (msg.senderId !== userId || msg.type !== 'text') return;
    const now = Date.now();
    const fifteenMinutes = 15 * 60 * 1000;
    if (now - msg.timestamp > fifteenMinutes) {
      alert("This message is too old to be edited.");
      return;
    }
    setEditingMessage(msg);
    setInputValue(msg.content);
    setReplyTo(undefined);
  };

  const handleTyping = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInputValue(e.target.value);
    if (!isTyping) {
      setIsTyping(true);
      isTypingRef.current = true;
      mqttClient.current?.publish(`puresoul/v1/${roomCode}`, JSON.stringify({ type: 'PRESENCE', userId, username, status: 'typing', timestamp: Date.now() }));
    }
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      setIsTyping(false);
      isTypingRef.current = false;
      mqttClient.current?.publish(`puresoul/v1/${roomCode}`, JSON.stringify({ type: 'PRESENCE', userId, username, status: 'online', timestamp: Date.now() }));
    }, 2500) as any;
  };

  const handleClearHistory = () => {
    if (window.confirm("Clear history?")) {
      setMessages([]);
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const data = JSON.parse(raw) as RoomData;
        data.messages = [];
        localStorage.setItem(storageKey, JSON.stringify(data));
      }
    }
  };

  const handleSendHeartbeat = async () => {
    triggerHeartbeatEffect();
    const encrypted = await encryptMessage("Soul Touch", cryptoKey);
    const expiresAt = isGhostMode ? Date.now() + 30000 : undefined;
    const newMessage: Message = { id: Date.now().toString() + Math.random().toString(36).substr(2, 5), senderId: userId, senderName: username, content: encrypted, timestamp: Date.now(), status: 'sent', reactions: [], type: 'heartbeat', expiresAt };
    setMessages(prev => [...prev, { ...newMessage, content: "Soul Touch" }]);
    mqttClient.current?.publish(`puresoul/v1/${roomCode}`, JSON.stringify({ type: 'MSG', payload: newMessage, userId }));
    saveToStorage([newMessage]);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const base64 = await compressImage(file);
    const encrypted = await encryptMessage(base64, cryptoKey);
    const expiresAt = isGhostMode ? Date.now() + 30000 : undefined;
    const newMessage: Message = { id: Date.now().toString() + Math.random().toString(36).substr(2, 5), senderId: userId, senderName: username, content: encrypted, timestamp: Date.now(), status: 'sent', reactions: [], type: 'image', expiresAt };
    setMessages(prev => [...prev, { ...newMessage, content: base64 }]);
    mqttClient.current?.publish(`puresoul/v1/${roomCode}`, JSON.stringify({ type: 'MSG', payload: newMessage, userId }));
    saveToStorage([newMessage]);
  };

  const triggerHeartbeatEffect = () => {
    setHeartbeatActive(true);
    setTimeout(() => setHeartbeatActive(false), 1500);
  };

  const filteredMessages = searchTerm 
    ? messages.filter(m => m.content.toLowerCase().includes(searchTerm.toLowerCase()))
    : messages;

  const otherUser = (Object.values(users) as User[]).find(u => u.id !== userId);

  useEffect(() => {
    const handleBlur = () => setIsBlurred(true);
    const handleFocus = () => setIsBlurred(false);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);
    return () => { window.removeEventListener('blur', handleBlur); window.removeEventListener('focus', handleFocus); };
  }, []);

  return (
    <div className={`flex flex-col h-screen relative overflow-hidden transition-all duration-700 ${isGhostMode ? 'bg-slate-950 text-indigo-100' : 'bg-slate-50 text-slate-800'}`}>
        {isBlurred && (
            <div className={`absolute inset-0 z-50 flex flex-col items-center justify-center p-8 text-center backdrop-blur-3xl transition-all duration-500 ${isGhostMode ? 'bg-indigo-950/90' : 'bg-white/95'}`}>
                <div className="relative">
                    <ICONS.Lock size={100} className={`mb-6 animate-pulse ${isGhostMode ? 'text-indigo-400' : 'text-rose-400'}`} />
                    <ICONS.Ghost size={40} className={`absolute -bottom-2 -right-2 animate-bounce ${isGhostMode ? 'text-indigo-300' : 'opacity-0'}`} />
                </div>
                <h2 className={`text-4xl font-serif font-bold mb-4 tracking-tighter ${isGhostMode ? 'text-indigo-200' : 'text-rose-600'}`}>Soul Shielded</h2>
                <p className={`max-w-xs text-lg font-medium opacity-60`}>Screen frozen for your protection.</p>
            </div>
        )}

        {heartbeatActive && (
            <div className="absolute inset-0 z-40 flex items-center justify-center pointer-events-none">
                <div className={`absolute inset-0 animate-pulse ${isGhostMode ? 'bg-indigo-500/10' : 'bg-rose-500/10'}`}></div>
                <ICONS.Heart size={350} className={`animate-ping opacity-40 ${isGhostMode ? 'text-indigo-500 fill-indigo-500' : 'text-rose-500 fill-rose-500'}`} />
            </div>
        )}

        <Header 
            roomCode={roomCode} 
            otherUser={otherUser}
            isConnected={isConnected}
            isGhostMode={isGhostMode}
            onToggleGhost={() => setIsGhostMode(!isGhostMode)}
            onNuke={() => mqttClient.current?.publish(`puresoul/v1/${roomCode}`, JSON.stringify({ type: 'NUKE' })) || onLeave()}
            onLeave={onLeave}
            onClearHistory={handleClearHistory}
        />

        <div className={`mt-16 px-4 py-2 border-b flex items-center gap-2 transition-all duration-500 ${isGhostMode ? 'bg-slate-900/50 border-indigo-900/40' : 'bg-white/50 border-rose-50'}`}>
            <ICONS.Smile size={18} className={isGhostMode ? 'text-indigo-400' : 'text-rose-300'} />
            <input 
              type="text" 
              placeholder="Search spirits..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="bg-transparent border-none text-sm outline-none w-full placeholder-slate-400"
            />
        </div>

        <div className={`flex-1 overflow-y-auto pb-4 px-4 space-y-4 z-10 custom-scrollbar pt-4`}>
            {filteredMessages.length === 0 && !otherUser?.isTyping && (
                <div className={`flex flex-col items-center justify-center h-full opacity-20 transition-all ${isGhostMode ? 'text-indigo-400' : 'text-rose-300'}`}>
                    {isGhostMode ? <ICONS.Ghost size={80} className="mb-4 animate-bounce" /> : <ICONS.Heart size={80} className="mb-4" />}
                    <p className="font-serif italic text-xl tracking-widest">{isGhostMode ? 'Ethereal Space Active' : 'Pure Silence'}</p>
                </div>
            )}
            {filteredMessages.map((msg) => (
                <div key={msg.id} className="relative group">
                  <MessageItem 
                      message={msg} isOwn={msg.senderId === userId}
                      onReply={setReplyTo} onReact={handleReact} onEdit={handleEditInit}
                      isWindowVisible={!isBlurred} onRead={handleMessageRead}
                  />
                  {msg.senderId === userId && (
                    <button 
                      onClick={() => {
                        if(confirm("Delete message for everyone?")) {
                          setMessages(prev => prev.filter(m => m.id !== msg.id));
                          mqttClient.current?.publish(`puresoul/v1/${roomCode}`, JSON.stringify({ type: 'DELETE', msgId: msg.id, userId }));
                        }
                      }}
                      className={`absolute top-1 right-2 opacity-0 group-hover:opacity-100 p-1 transition-all rounded-full ${isGhostMode ? 'text-indigo-400 hover:text-red-400' : 'text-red-300 hover:text-red-500'}`}
                    >
                      <ICONS.Close size={12} />
                    </button>
                  )}
                </div>
            ))}

            {otherUser?.isTyping && (
                <div className="flex justify-start animate-fade-in mb-4">
                    <div className={`px-4 py-2.5 rounded-2xl rounded-tl-none border shadow-sm flex items-center gap-1.5 ${isGhostMode ? 'bg-slate-900 border-indigo-900/50' : 'bg-white border-rose-100'}`}>
                        <div className={`w-1.5 h-1.5 rounded-full animate-bounce ${isGhostMode ? 'bg-indigo-400' : 'bg-rose-400'}`} style={{ animationDelay: '0ms' }}></div>
                        <div className={`w-1.5 h-1.5 rounded-full animate-bounce ${isGhostMode ? 'bg-indigo-400' : 'bg-rose-400'}`} style={{ animationDelay: '150ms' }}></div>
                        <div className={`w-1.5 h-1.5 rounded-full animate-bounce ${isGhostMode ? 'bg-indigo-400' : 'bg-rose-400'}`} style={{ animationDelay: '300ms' }}></div>
                    </div>
                </div>
            )}

            <div ref={bottomRef} />
        </div>

        <div className={`p-4 border-t z-20 transition-all duration-700 ${isGhostMode ? 'bg-slate-900/90 border-indigo-900/50 backdrop-blur-xl shadow-[0_-15px_30px_rgba(0,0,0,0.4)]' : 'bg-white/80 border-rose-100 backdrop-blur-lg shadow-[0_-5px_15px_rgba(0,0,0,0.05)]'}`}>
            {replyTo && (
                <div className={`flex items-center justify-between p-2 mb-2 rounded text-xs animate-slide-up border-l-4 ${isGhostMode ? 'bg-indigo-900/30 border-indigo-400 text-indigo-100' : 'bg-rose-50 border-rose-400 text-slate-500'}`}>
                    <span className="truncate max-w-[200px]">Replying to {replyTo.senderName}: {replyTo.content}</span>
                    <button onClick={() => setReplyTo(undefined)}><ICONS.Close size={14} className={isGhostMode ? 'text-indigo-400' : 'text-rose-400'} /></button>
                </div>
            )}
            {editingMessage && (
                <div className={`flex items-center justify-between p-2 mb-2 rounded text-xs animate-slide-up border-l-4 border-amber-500 ${isGhostMode ? 'bg-amber-900/30 text-amber-100' : 'bg-amber-50 text-amber-700'}`}>
                    <span className="truncate max-w-[200px] font-bold">Reshaping Message...</span>
                    <button onClick={() => { setEditingMessage(undefined); setInputValue(''); }}><ICONS.Close size={14} className="text-amber-400" /></button>
                </div>
            )}
            
            <div className="flex items-center gap-3 relative">
                {isGhostMode && (
                    <div className="absolute -top-10 left-1/2 -translate-x-1/2 px-4 py-1 bg-indigo-500/20 border border-indigo-500/30 rounded-full text-[10px] text-indigo-300 font-bold uppercase tracking-[0.2em] animate-pulse flex items-center gap-2">
                        <ICONS.Ghost size={12} /> Messages Self-Destruct in 30s
                    </div>
                )}
                
                <input type="file" ref={fileInputRef} accept="image/*" className="hidden" onChange={handleImageUpload} />
                <button 
                    onClick={() => fileInputRef.current?.click()} 
                    disabled={!!editingMessage}
                    className={`p-2.5 rounded-full transition-all ${isGhostMode ? 'text-indigo-400 hover:bg-indigo-900/50' : 'text-rose-400 hover:bg-rose-50'}`}
                >
                    <ICONS.Image size={24} />
                </button>
                <button 
                    onClick={handleSendHeartbeat} 
                    disabled={!!editingMessage}
                    className={`p-2.5 rounded-full transition-all ${isGhostMode ? 'text-indigo-400 hover:bg-indigo-900/50' : 'text-rose-400 hover:bg-rose-50'}`}
                >
                    <ICONS.Fingerprint size={24} />
                </button>
                <form onSubmit={handleSend} className="flex-1 flex items-center gap-2">
                    <input 
                        type="text" value={inputValue} 
                        onChange={handleTyping}
                        placeholder={editingMessage ? "Updating thought..." : (isGhostMode ? "Whisper into the void..." : "Share your soul...")}
                        className={`flex-1 border-none rounded-2xl px-5 py-3.5 outline-none transition-all duration-500 ${isGhostMode ? 'bg-slate-800 text-indigo-50 placeholder-indigo-700 focus:ring-2 focus:ring-indigo-500' : 'bg-slate-100 text-slate-800 placeholder-slate-400 focus:ring-2 focus:ring-rose-300'}`}
                    />
                    <button 
                        type="submit" 
                        disabled={!inputValue.trim()} 
                        className={`p-4 text-white rounded-2xl shadow-xl active:scale-90 transition-all ${editingMessage ? 'bg-amber-500' : (isGhostMode ? 'bg-indigo-600 shadow-indigo-950/50' : 'bg-rose-500 shadow-rose-200')}`}
                    >
                        {editingMessage ? <ICONS.Check size={24} /> : <ICONS.Reply size={24} />}
                    </button>
                </form>
            </div>
        </div>
    </div>
  );
};

export default ChatRoom;
