export interface User {
  id: string;
  username: string;
  lastSeen: number;
  isTyping: boolean;
  status?: 'online' | 'offline' | 'typing';
}

export interface Reaction {
  emoji: string;
  from: string; // User ID
}

export interface Message {
  id: string;
  senderId: string;
  senderName: string;
  content: string; // Encrypted string in storage, decrypted in state
  timestamp: number;
  status: 'sent' | 'delivered' | 'seen';
  replyTo?: {
    id: string;
    content: string;
    senderName: string;
  };
  reactions: Reaction[];
  type: 'text' | 'image' | 'system' | 'heartbeat';
  isEdited?: boolean;
  isDeleted?: boolean;
  expiresAt?: number; // Timestamp for Ghost Mode self-destruction
}

export interface RoomData {
  code: string;
  encryptedPasswordHash: string; 
  salt: string; 
  messages: Message[]; 
  users: Record<string, User>;
  created: number;
  isNuked: boolean;
}

export interface AuthProps {
  onJoin: (roomCode: string, key: CryptoKey, username: string) => void;
}

export interface ChatProps {
  roomCode: string;
  cryptoKey: CryptoKey;
  username: string;
  onLeave: () => void;
}

declare global {
  interface Window {
    mqtt: any;
  }
}