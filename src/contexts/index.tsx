import React, { createContext, useContext, useState, useEffect } from 'react';
import { UserProfile } from '../types';
import { SecureSession } from '../services';
import { settingsRepository } from '../database/repositories/settingsRepository';
import { accountScope } from '../services/accounts/accountScope';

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
      if (!session) {
        setUser(null);
        return;
      }

      const scope = accountScope.getActiveScope();
      if (!scope) {
        setUser(null);
        return;
      }

      const profile = await settingsRepository.getProfile();

      setUser({
        id: session.number || 'usr_me',
        name: profile.displayName || session.number || 'Voxora User',
        phoneNumber: session.number || '',
        avatarUri: profile.avatarUri || undefined,
        status: profile.about || 'Available on Voxora',
        joinedAt: new Date().toISOString(),
        about: profile.about,
        avatarKind: profile.avatarKind,
        avatarValue: profile.avatarValue,
      });
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    loadUserProfile();
    const unsubscribe = settingsRepository.subscribe(() => {
      loadUserProfile();
    });
    return unsubscribe;
  }, []);

  return (
    <AuthContext.Provider value={{ user, isAuthenticated: !!user, setUser, reloadUser: loadUserProfile }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
