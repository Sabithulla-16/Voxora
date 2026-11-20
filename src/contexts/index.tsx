import React, { createContext, useContext, useState, useEffect } from 'react';
import { UserProfile } from '../types';
import { SecureStorage, SecureSession } from '../services';

interface AuthContextValue {
  user: UserProfile | null;
  isAuthenticated: boolean;
  setUser: (user: UserProfile | null) => void;
  reloadUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  isAuthenticated: false,
  setUser: () => {},
  reloadUser: async () => {},
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);

  const loadUserProfile = async () => {
    try {
      const session = await SecureSession.getSession();
      const [displayName, avatarUri, status] = await Promise.all([
        SecureStorage.getItem('display_name'),
        SecureStorage.getItem('avatar_uri'),
        SecureStorage.getItem('profile_status'),
      ]);

      if (session?.number || displayName) {
        setUser({
          id: session?.number || 'usr_me',
          name: displayName || session?.number || 'Voxora User',
          phoneNumber: session?.number || '',
          avatarUri: avatarUri || undefined,
          status: status || 'Available on Voxora',
          joinedAt: new Date().toISOString(),
        });
      }
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    loadUserProfile();
  }, []);

  return (
    <AuthContext.Provider value={{ user, isAuthenticated: !!user, setUser, reloadUser: loadUserProfile }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
