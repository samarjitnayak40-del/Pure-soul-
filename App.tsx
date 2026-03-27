import React, { useState } from 'react';
import Login from './components/Login';
import ChatRoom from './components/ChatRoom';

const App: React.FC = () => {
  const [session, setSession] = useState<{
    roomCode: string;
    key: CryptoKey;
    username: string;
  } | null>(null);

  const handleJoin = (roomCode: string, key: CryptoKey, username: string) => {
    setSession({ roomCode, key, username });
  };

  const handleLeave = () => {
    setSession(null);
  };

  return (
    <div className="font-sans text-slate-800">
      {!session ? (
        <Login onJoin={handleJoin} />
      ) : (
        <ChatRoom 
            roomCode={session.roomCode}
            cryptoKey={session.key}
            username={session.username}
            onLeave={handleLeave}
        />
      )}
    </div>
  );
};

export default App;